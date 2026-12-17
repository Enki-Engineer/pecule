import type { PoolConnection } from "mysql2/promise";
import { exec, one, pool, q, withLock } from "./db.ts";
import { moveAccounts, snapshotMembers } from "./account-owners.ts";
import { ActionError } from "./actions.ts";
import { revokeMemberAccess } from "./auth.ts";
import { ebForgetMember, ebMemberLinks } from "./enable-banking.ts";
import { ventilate } from "./invoices.ts";
import { logAudit } from "./journal.ts";
import { accountHousehold } from "./household.ts";
import { forgetMemberLang } from "./lang.ts";
import { deleteLoan } from "./loans.ts";
import { MEMBERS_LOCK, type Member } from "./members.ts";
import { deleteProperty } from "./properties.ts";
import { t } from "../lib/i18n.ts";
import { ownerChoices, ownerKey, RESERVED_OWNERS } from "../lib/labels.ts";
import { columnsOf, isFresh, memberKeys, removalRefusal, type Holder, type RemovalPreview } from "../lib/member-removal.ts";

/*
 * Retirer un membre du foyer (règles pures : src/lib/member-removal.ts). L'administrateur seul, jamais lui-même ni un
 * autre administrateur ; à l'écran seulement — ni l'assistant ni le serveur MCP n'ont ce geste. Un administrateur qui
 * veut quitter le foyer passe d'abord son rôle (src/server/member-role.ts).
 *
 * Ce qui n'est qu'au membre part avec lui, ce qui est commun reste. Trois tables délient d'elles-mêmes ce que le
 * membre gardait privé quand sa ligne disparaît (`documents`, `invoices`, `agenda_items` : `ON DELETE SET NULL`) : un
 * document privé serait devenu commun, lisible par tout le foyer. Le retrait supprime donc lui-même tout ce qui porte
 * son identifiant, avant de retirer le membre. Et rien ne doit rester sous cet identifiant, pas même un réglage : une
 * base restaurée peut le redonner au membre suivant.
 */

type Pair = { table: string; column: string };

/** Une ligne au moins porte l'identifiant du membre dans l'une de ces colonnes. */
async function any(pairs: Pair[], id: number): Promise<boolean> {
  if (!pairs.length) return false;
  const found = pairs.map(({ table, column }) => `EXISTS (SELECT 1 FROM \`${table}\` WHERE \`${column}\` = ?)`).join(" OR ");
  const row = await one<{ x: number }>(`SELECT (${found}) AS x`, pairs.map(() => id));
  return !!row?.x;
}

async function memberOf(id: number): Promise<Member> {
  const member = await one<Member>("SELECT id, name, role FROM users WHERE id = ?", [id]);
  if (!member) throw new ActionError(404, t("Utilisateur introuvable"));
  return member;
}

function refuse(actor: { id: number }, target: Member) {
  const why = removalRefusal(actor, target);
  if (why === "soi") throw new ActionError(400, t("Tu ne peux pas te retirer toi-même du foyer."));
  if (why === "admin") throw new ActionError(400, t("L'administrateur ne se retire pas du foyer."));
}

/**
 * Les titulaires que peuvent recevoir les comptes bancaires d'un membre qui part : ceux du foyer (`ownerChoices`),
 * sans lui-même — les lui laisser est l'autre choix, qui ne passe pas par un code. Chacun dit s'il est un membre :
 * c'est chez un membre seulement qu'un compte pèse dans un patrimoine.
 */
async function holdersFor(target: Member): Promise<Holder[]> {
  const household = await accountHousehold();
  const own = ownerKey(target.name);
  const members = new Set(household.members.map(ownerKey).filter((key) => key !== own && !RESERVED_OWNERS.includes(key)));
  return ownerChoices(household)
    .filter((owner) => owner !== own)
    .map((owner) => ({ owner, member: members.has(owner) }));
}

/**
 * Ce que l'administrateur lit avant le retrait. De ce que le membre garde en privé, il n'apprend qu'une chose : s'il
 * y en a. Ni genre, ni nombre, ni titre.
 */
export async function removalPreview(actor: { id: number }, id: number): Promise<RemovalPreview> {
  const target = await memberOf(id);
  refuse(actor, target);
  const [keepsPrivate, usedAssistant, enrolled, links, accounts, holders] = await Promise.all([
    any(columnsOf("prive"), id),
    any(columnsOf("assistant"), id),
    any(
      [
        { table: "passkeys", column: "user_id" },
        { table: "passwords", column: "user_id" },
      ],
      id,
    ),
    ebMemberLinks(id),
    one<{ n: number }>("SELECT COUNT(*) AS n FROM accounts WHERE owner = ?", [ownerKey(target.name)]),
    holdersFor(target),
  ]);
  return {
    member: { id: target.id, name: target.name },
    fresh: isFresh({ enrolled, keepsPrivate, usedAssistant, consents: links.consents }),
    keepsPrivate,
    consents: links.consents,
    accounts: Number(accounts?.n ?? 0),
    holders,
  };
}

/**
 * Ce que le membre gardait privé et qui tient à un objet commun, défait comme le ferait sa suppression à l'écran :
 * l'opération payée par une de ses factures est de nouveau ventilée sans elle ; un crédit commun adossé à un de ses
 * biens en est détaché, comme un engagement, un document ou une échéance ; un objectif commun qui suivait un de ses
 * placements garde son nom et son montant ; un document commun rangé sous sa retraite ou ses projections n'y est plus.
 */
async function releaseShared(id: number) {
  const paid = await q<{ transaction_id: string }>("SELECT DISTINCT it.transaction_id FROM invoice_transactions it JOIN invoices i ON i.id = it.invoice_id WHERE i.owner_user_id = ?", [id]);
  await exec("DELETE FROM invoices WHERE owner_user_id = ?", [id]);
  for (const p of paid) await ventilate(p.transaction_id);

  for (const p of await q<{ id: string }>("SELECT id FROM properties WHERE owner_user_id = ?", [id])) await deleteProperty(id, p.id);
  for (const l of await q<{ id: string }>("SELECT id FROM loans WHERE owner_user_id = ?", [id])) await deleteLoan(id, l.id);

  const assets = (await q<{ id: number }>("SELECT id FROM assets WHERE owner_user_id = ?", [id])).map((a) => a.id);
  if (assets.length) {
    await exec("UPDATE goals SET asset_id = NULL WHERE asset_id IN (?)", [assets]);
    // Un bien commun dont la valeur serait portée par un placement privé (reprise d'un autre outil) reste, sans elle.
    await exec("UPDATE properties SET asset_id = NULL WHERE asset_id IN (?)", [assets]);
    for (const table of ["documents", "agenda_items"]) await exec(`UPDATE ${table} SET entity_type = NULL, entity_id = NULL WHERE entity_type = 'asset' AND entity_id IN (?)`, [assets.map(String)]);
    await exec("DELETE FROM assets WHERE owner_user_id = ?", [id]);
  }

  for (const table of ["documents", "agenda_items"])
    await exec(`UPDATE ${table} SET entity_type = NULL, entity_id = NULL WHERE entity_type IN ('retirement', 'projections') AND entity_id = ? AND (owner_user_id IS NULL OR owner_user_id <> ?)`, [String(id), id]);
}

/** Tout ce qui porte l'identifiant du membre, table par table (`MEMBER_COLUMNS`) : ce qui reste en trace n'y est pas. */
async function sweep(run: (sql: string, params: unknown[]) => Promise<unknown>, id: number) {
  for (const { table, column } of columnsOf("prive", "assistant", "suivi", "acces")) await run(`DELETE FROM \`${table}\` WHERE \`${column}\` = ?`, [id]);
  // Sa situation de retraite : des faits rangés sous son identifiant, quel que soit celui qui les a écrits.
  await run("DELETE FROM facts WHERE entity_type = 'retirement' AND entity_id = ?", [String(id)]);
  await run("DELETE FROM app_kv WHERE `key` IN (?)", [memberKeys(id)]);
}

/**
 * Le membre lui-même, d'une pièce : sa ligne est tenue (`FOR UPDATE`) pendant que ce qui porte encore son identifiant
 * est supprimé — une écriture arrivée pendant le retrait comprise —, puis elle part. Ce qui s'y rattache par une clé
 * étrangère ne peut plus s'écrire entre-temps, et rien de privé n'est délié par la base.
 */
async function dropMember(id: number) {
  const conn: PoolConnection = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query("SELECT id FROM users WHERE id = ? FOR UPDATE", [id]);
    await sweep((sql, params) => conn.query(sql, params), id);
    await conn.query("DELETE FROM users WHERE id = ?", [id]);
    await conn.commit();
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }
}

/**
 * Retire un membre. Dans l'ordre : ses accès d'abord — il ne peut plus rien écrire —, ses accords avec une banque,
 * ce qui tient à un objet commun, le gros de ses données, ses comptes bancaires s'ils changent de titulaire, puis
 * lui. Chaque temps se rejoue sans dégât : un retrait coupé en route laisse un membre sans accès, encore dans la
 * liste, et le même geste le finit.
 *
 * `accountsTo` : le titulaire que reçoivent ses comptes bancaires (`holdersFor`) ; sans lui, ils restent à son prénom.
 * Contrôlé avant de rien toucher : un titulaire refusé ne laisse pas un membre à moitié retiré.
 */
export async function removeMember(actor: { id: number }, id: number, opts: { accountsTo?: string | null } = {}): Promise<{ name: string; accounts: number }> {
  const done = await withLock(MEMBERS_LOCK, async () => {
    const target = await memberOf(id);
    refuse(actor, target);
    const to = opts.accountsTo || null;
    if (to && !(await holdersFor(target)).some((h) => h.owner === to)) throw new ActionError(400, t("Titulaire inconnu."));
    await revokeMemberAccess(id);
    await ebForgetMember(id);
    await releaseShared(id);
    // Hors transaction d'abord : des fichiers par centaines ne tiennent pas une transaction ouverte.
    await sweep(exec, id);
    const accounts = to ? await moveAccounts(ownerKey(target.name), to) : 0;
    await dropMember(id);
    forgetMemberLang(id);
    return { name: target.name, accounts };
  });
  if (!done) throw new ActionError(409, t("Un autre changement des membres est en cours : réessaie dans un instant."));
  await logAudit("membre retiré", done.name);
  // Des comptes qui changent de titulaire changent le patrimoine de ceux qui restent : l'instantané du jour suit.
  if (done.accounts) await snapshotMembers();
  return done;
}
