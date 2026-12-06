import { exec, one, q } from "./db.ts";
import { balanceForecast } from "./balance.ts";
import { cryptoSyncLate } from "./crypto.ts";
import { isDemo, runReal } from "./demo-context.ts";
import { TO_MATCH, awaitedInvoices, notInvoices } from "./invoices.ts";
import { householdDay } from "./region.ts";
import { STAT_SCOPE } from "./stats.ts";
import { addDays } from "../lib/balance.ts";
import {
  ATTENTION_INFO,
  ATTENTION_KINDS,
  attentionItems,
  cleanAttentionPrefs,
  hideLine,
  keyKind,
  showLine,
  signalCounts,
  type AttentionFacts,
  type AttentionItem,
  type AttentionKind,
  type AttentionPrefs,
  type SignalCounts,
  type StaleDays,
} from "../lib/attention.ts";

/*
 * « À traiter » : ce que Pécule signale à un membre (règles pures et genres de ligne : src/lib/attention.ts).
 * Ce fichier constate les faits — une seule requête par genre, lue par la carte du tableau de bord, le bloc de
 * l'accueil du téléphone, les pastilles du menu et l'assistant — et garde ce que le membre en règle pour lui seul
 * (app_kv, « attention:<membre> »), comme la règle du solde bas ou l'agencement de son tableau de bord.
 *
 * Chaque fait passe par les comptes du membre (`A`, userAccountsSql) ou par `(owner_user_id IS NULL OR
 * owner_user_id = ?)` : une ligne ne dit jamais rien de ce qu'un autre membre garde pour lui.
 */

export type Member = { id: number; admin: boolean };

/** Le membre d'un appel qui n'a pas de requête (un outil de l'assistant). Les membres vivent dans la vraie base ; en démo, personne n'administre. */
export async function memberOf(userId: number): Promise<Member> {
  if (isDemo()) return { id: userId, admin: false };
  const row = await runReal(() => one<{ role: string }>("SELECT role FROM users WHERE id = ?", [userId]));
  return { id: userId, admin: row?.role === "admin" };
}

const key = (userId: number) => `attention:${Number(userId)}`;

/** Réglages du membre ; tant qu'il n'a rien réglé : tout est signalé, une valeur date après trois mois. */
export async function attentionPrefs(userId: number): Promise<AttentionPrefs> {
  const row = await one<{ value: string }>("SELECT value FROM app_kv WHERE `key` = ?", [key(userId)]);
  if (!row) return cleanAttentionPrefs(null);
  try {
    return cleanAttentionPrefs(JSON.parse(row.value));
  } catch {
    return cleanAttentionPrefs(null);
  }
}

/** Enregistre les réglages ; ce qui est déjà revenu de lui-même est oublié au passage. */
async function save(userId: number, prefs: AttentionPrefs): Promise<AttentionPrefs> {
  const next = cleanAttentionPrefs(prefs, householdDay());
  await exec("INSERT INTO app_kv (`key`, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [key(userId), JSON.stringify(next)]);
  return next;
}

/** Allume ou coupe des genres, change l'âge à partir duquel une valeur date ; le reste est gardé. */
export async function saveAttentionPrefs(userId: number, patch: { kinds?: Partial<Record<AttentionKind, boolean>>; staleDays?: StaleDays }): Promise<AttentionPrefs> {
  const current = await attentionPrefs(userId);
  const off = ATTENTION_KINDS.filter((k) => (patch.kinds?.[k] === undefined ? current.off.includes(k) : !patch.kinds[k]));
  return save(userId, { ...current, off, staleDays: patch.staleDays ?? current.staleDays });
}

/** Met une ligne de côté : jusqu'à `until`, ou pour de bon (`null`). */
export const hideAttention = async (userId: number, lineKey: string, until: string | null) => save(userId, hideLine(await attentionPrefs(userId), lineKey, until));

/** Signale de nouveau une ligne mise de côté (ou rallume un genre coupé). */
export const showAttention = async (userId: number, lineKey: string) => save(userId, showLine(await attentionPrefs(userId), lineKey));

const count = async (sql: string, params: unknown[] = []) => Number((await one<{ n: number }>(sql, params))?.n ?? 0);

/**
 * Les faits des genres demandés, pour ce membre. Un genre qu'il n'a pas le droit de lire (les alertes techniques,
 * réservées à l'administrateur) reste absent.
 */
export async function attentionFacts(member: Member, A: string, kinds: readonly AttentionKind[], staleDays: number): Promise<AttentionFacts> {
  const uid = member.id;
  const today = householdDay();
  const wants = (k: AttentionKind) => kinds.includes(k) && (!ATTENTION_INFO[k].admin || member.admin);
  const [solde, retard, alertes, crypto, classer, factures, valeurs] = await Promise.all([
    // Comptes surveillés sous leur seuil, ou qui y passeraient dans le délai de la règle du membre (src/server/balance.ts).
    wants("solde")
      ? balanceForecast(uid).then((f) =>
          f.accounts.filter((a) => a.watched && a.low).map((a) => ({ id: a.id, name: a.name, balance: a.balance, threshold: a.threshold, low: { date: a.low!.date, balance: a.low!.balance, cause: a.low!.cause?.name ?? null } })),
        )
      : undefined,
    wants("retard")
      ? count("SELECT COUNT(*) AS n FROM agenda_items a WHERE (a.owner_user_id IS NULL OR a.owner_user_id = ?) AND a.kind = 'tache' AND a.status = 'a_faire' AND a.due_date < ?", [uid, today])
      : undefined,
    wants("alertes") ? count("SELECT COUNT(*) AS n FROM alerts WHERE resolved_at IS NULL") : undefined,
    // Dit au seul membre qui a des portefeuilles relus par Pécule, jamais pour un foyer qui n'a plus rien à relire.
    wants("crypto") ? cryptoSyncLate(uid).catch(() => false) : undefined,
    wants("classer") ? count(`SELECT COUNT(*) AS n FROM tx_lines t JOIN ${A} a ON a.id = t.account_id WHERE ${STAT_SCOPE} AND t.category_id IS NULL`) : undefined,
    // Sans paiement retrouvé — sauf celles dont le paiement est en cours d'autorisation à la banque : elles attendent, il n'y a rien à faire.
    wants("factures")
      ? awaitedInvoices(uid).then((awaited) => {
          const waiting = notInvoices(awaited.keys());
          return count(`SELECT COUNT(*) AS n FROM invoices i WHERE (i.owner_user_id IS NULL OR i.owner_user_id = ?) AND ${TO_MATCH} AND ${waiting.sql}`, [uid, ...waiting.params]);
        })
      : undefined,
    // Valeurs saisies à la main qui datent : les plus anciennes d'abord, celles qui n'ont pas de date en tête.
    wants("valeurs")
      ? q<{ id: number; name: string; dated: string | null }>(
          `SELECT id, name, DATE_FORMAT(value_date, '%Y-%m-%d') AS dated FROM assets
            WHERE closed = 0 AND valuation = 'manuel' AND (owner_user_id IS NULL OR owner_user_id = ?) AND (value_date IS NULL OR value_date < ?)
            ORDER BY value_date, name LIMIT 50`,
          [uid, addDays(today, -staleDays)],
        ).then((rows) => rows.map((r) => ({ id: Number(r.id), name: r.name, days: r.dated ? Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${r.dated}T12:00:00Z`)) / 86_400_000) : null })))
      : undefined,
  ]);
  return { solde, retard, alertes, crypto, classer, factures, valeurs };
}

/** Ce que le membre voit dans « À traiter », et combien de lignes il a remises à plus tard. */
export async function attention(member: Member, A: string): Promise<{ items: AttentionItem[]; later: number }> {
  const prefs = await attentionPrefs(member.id);
  const facts = await attentionFacts(
    member,
    A,
    ATTENTION_KINDS.filter((k) => !prefs.off.includes(k)),
    prefs.staleDays,
  );
  return attentionItems(facts, prefs, householdDay());
}

/** Les genres qui portent une pastille dans le menu. */
const MENU_KINDS = ATTENTION_KINDS.filter((k) => ATTENTION_INFO[k].count);

/**
 * Les compteurs du menu : `counts`, ce qu'il y a — les écrans s'en servent (le bouton « Classer », l'état des alertes
 * dans Réglages) —, et `signals`, ce que le membre veut qu'on lui signale : les pastilles.
 */
export async function menuCounts(member: Member, A: string): Promise<{ counts: SignalCounts; signals: SignalCounts }> {
  const prefs = await attentionPrefs(member.id);
  const facts = await attentionFacts(member, A, MENU_KINDS, prefs.staleDays);
  const all = attentionItems(facts, cleanAttentionPrefs(null), householdDay()).items;
  return { counts: signalCounts(all), signals: signalCounts(attentionItems(facts, prefs, householdDay()).items) };
}

export type HiddenLine = { key: string; kind: AttentionKind; /** Le compte ou le placement, pour une ligne qui va par objet. */ name: string | null; /** Le jour où elle revient ; `null` : plus signalée. */ until: string | null };

/**
 * Les lignes que le membre a mises de côté, pour les lui montrer dans ses réglages : chacune avec le nom de ce
 * qu'elle désigne. Celle dont l'objet n'existe plus (un placement retiré), ou n'est plus à lui, n'y figure pas.
 */
export async function hiddenLines(member: Member, A: string, prefs: AttentionPrefs): Promise<HiddenLine[]> {
  const today = householdDay();
  const entries = Object.entries(cleanAttentionPrefs(prefs, today).hidden);
  const ids = (kind: AttentionKind) => entries.filter(([k]) => k !== kind && keyKind(k) === kind).map(([k]) => k.slice(kind.length + 1));
  const assetIds = ids("valeurs").map(Number).filter(Number.isInteger);
  const accountIds = ids("solde");
  const [assets, accounts] = await Promise.all([
    assetIds.length
      ? q<{ id: number; name: string }>(`SELECT id, name FROM assets WHERE id IN (${assetIds.map(() => "?").join(", ")}) AND (owner_user_id IS NULL OR owner_user_id = ?)`, [...assetIds, member.id])
      : [],
    accountIds.length ? q<{ id: string; name: string }>(`SELECT a.id, COALESCE(a.display_name, a.name) AS name FROM ${A} a WHERE a.id IN (${accountIds.map(() => "?").join(", ")})`, accountIds) : [],
  ]);
  const names = new Map<string, string>([...assets.map((a) => [`valeurs:${a.id}`, a.name] as const), ...accounts.map((a) => [`solde:${a.id}`, a.name] as const)]);
  const out: HiddenLine[] = [];
  for (const [k, until] of entries) {
    const kind = keyKind(k)!;
    if (ATTENTION_INFO[kind].admin && !member.admin) continue;
    if (k === kind) out.push({ key: k, kind, name: null, until });
    else if (names.has(k)) out.push({ key: k, kind, name: names.get(k)!, until });
  }
  return out.sort((a, b) => ATTENTION_KINDS.indexOf(a.kind) - ATTENTION_KINDS.indexOf(b.kind) || (a.name ?? "").localeCompare(b.name ?? ""));
}
