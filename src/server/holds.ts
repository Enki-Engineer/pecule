import { exec, q } from "./db.ts";
import { userAccountsSql } from "./actions.ts";
import { heldTotal, HOLD_FRESH_DAYS, holdIds, ownHolds } from "../lib/holds.ts";

/*
 * Autorisations en cours : ce que la banque a autorisé sans l'avoir encore écrit (un achat par carte du jour). Elles
 * vivent dans leur table (`bank_holds`), jamais dans `transactions` : ni catégorie, ni statistique, ni rapprochement.
 * Chaque lecture de la banque refait la liste des comptes qu'elle a lus ; une autorisation qui n'est plus annoncée
 * s'efface — l'achat vient d'être écrit et arrive comme une opération, ou le commerçant y a renoncé. Elles se lisent
 * par les comptes du membre, comme les opérations.
 */

/** Une autorisation annoncée par la banque, prête à écrire : montant dans la devise du foyer, enseigne écrite comme un libellé. */
export type HoldIn = { key: string; bought: string | null; amount: number; originalAmount: number | null; originalCurrency: string | null; label: string; place: string | null };

/**
 * Un compte lu, et ce que la banque y annonce. `prefix` : le début des identifiants de ce compte chez la source ;
 * `counted` : le solde gardé pour ce compte compte déjà ses autorisations.
 */
export type HeldRead = { accountId: string; prefix: string; card: boolean; counted: boolean; holds: HoldIn[] };

/**
 * Écrit ce que la banque annonce pour les comptes qu'elle vient de lire : leurs autorisations d'avant qui n'y sont
 * plus s'effacent, les autres sont mises à jour. Un compte que la lecture n'a pas atteint n'est pas dans `read` et
 * garde les siennes. Rend le nombre d'autorisations gardées.
 */
export async function saveHolds(read: HeldRead[]): Promise<number> {
  if (!read.length) return 0;
  const ids = read.map((a) => a.accountId);
  // Ce que portent les cartes restées hors de cette lecture : leurs copies sur un compte courant ne sont pas gardées non plus.
  const others = await q<{ bank_ref: string }>(
    `SELECT h.bank_ref FROM bank_holds h JOIN accounts a ON a.id = h.account_id WHERE a.kind = 'carte' AND h.account_id NOT IN (${ids.map(() => "?").join(", ")})`,
    ids,
  );
  let kept = 0;
  for (const a of ownHolds(read, others.map((o) => o.bank_ref))) {
    const rows = holdIds(a.prefix, a.holds.map((h) => h.key));
    await exec(`DELETE FROM bank_holds WHERE account_id = ?${rows.length ? ` AND id NOT IN (${rows.map(() => "?").join(", ")})` : ""}`, [a.accountId, ...rows]);
    for (const [i, h] of a.holds.entries()) {
      await exec(
        `INSERT INTO bank_holds (id, account_id, bank_ref, bought, amount, original_amount, original_currency, label, place, counted, checked_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())
         ON DUPLICATE KEY UPDATE account_id = VALUES(account_id), bank_ref = VALUES(bank_ref), bought = VALUES(bought), amount = VALUES(amount), original_amount = VALUES(original_amount),
           original_currency = VALUES(original_currency), label = VALUES(label), place = VALUES(place), counted = VALUES(counted), checked_at = VALUES(checked_at)`,
        [rows[i], a.accountId, h.key.slice(0, 160), h.bought, h.amount, h.originalAmount, h.originalCurrency, h.label.slice(0, 255), h.place?.slice(0, 120) ?? null, a.counted ? 1 : 0],
      );
      kept++;
    }
  }
  return kept;
}

/** Efface les autorisations des comptes que la source ne lit plus (accord retiré, compte disparu). `accountIds` : ceux qu'elle lit encore. */
export async function pruneHolds(accountIds: string[], origin = "enablebanking"): Promise<void> {
  await exec(`DELETE FROM bank_holds WHERE origin = ?${accountIds.length ? ` AND account_id NOT IN (${accountIds.map(() => "?").join(", ")})` : ""}`, [origin, ...accountIds]);
}

/** Encore annoncée par une lecture récente de la banque (alias `h`). */
const FRESH = `h.checked_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL ${HOLD_FRESH_DAYS} DAY)`;

export type Hold = {
  id: string;
  accountId: string;
  /** Le compte ou la carte qui la porte, tel que le membre le nomme. */
  account: string;
  card: boolean;
  /** Jour du paiement, quand la banque le donne. */
  bought: string | null;
  amount: number;
  /** L'enseigne, écrite comme le libellé d'une opération ; et son lieu, quand la banque le donne. */
  label: string;
  place: string | null;
  /** Montant tel que la banque l'écrit, pour un compte dans une autre devise que celle du foyer. */
  original: { amount: number; currency: string } | null;
};

type HoldRow = Omit<Hold, "card" | "original"> & { card: number; original_amount: number | null; original_currency: string | null; counted: number };

async function rows(userId: number, where = "", params: unknown[] = []): Promise<HoldRow[]> {
  // Une carte masquée garde son encours à l'écran (masquer retire une ligne de la liste des comptes, pas ce qui sera
  // prélevé) : ses autorisations suivent. Celles d'un compte masqué ne se montrent pas, comme ses opérations.
  return q<HoldRow>(
    `SELECT h.id, h.account_id AS accountId, COALESCE(a.display_name, a.name) AS account, a.kind = 'carte' AS card, DATE_FORMAT(h.bought, '%Y-%m-%d') AS bought,
       h.amount, h.label, h.place, h.original_amount, h.original_currency, h.counted
     FROM bank_holds h JOIN ${userAccountsSql(userId)} a ON a.id = h.account_id
     WHERE ${FRESH} AND (a.kind = 'carte' OR a.hidden = 0)${where ? ` AND ${where}` : ""}
     ORDER BY h.bought IS NULL, h.bought DESC, h.amount, h.id`,
    params,
  );
}

const shown = (r: HoldRow): Hold => ({
  id: r.id,
  accountId: r.accountId,
  account: r.account,
  card: !!r.card,
  bought: r.bought,
  amount: Number(r.amount),
  label: r.label,
  place: r.place,
  original: r.original_amount != null && r.original_currency ? { amount: Number(r.original_amount), currency: r.original_currency } : null,
});

/** Les autorisations en cours des comptes et des cartes du membre, les plus récentes d'abord. `accountId` : celles d'un seul. */
export async function memberHolds(userId: number, accountId?: string): Promise<Hold[]> {
  return (await rows(userId, accountId ? "h.account_id = ?" : "", accountId ? [accountId] : [])).map(shown);
}

/**
 * Ce que les autorisations en cours ajoutent à l'encours de chaque carte du foyer (somme négative, nombre). Par
 * carte, sans les réglages d'un membre : qui lit l'encours ne garde ensuite que ses cartes.
 */
export async function cardHolds(): Promise<Map<string, { amount: number; count: number }>> {
  const list = await q<{ accountId: string; amount: number }>(`SELECT h.account_id AS accountId, h.amount FROM bank_holds h JOIN accounts a ON a.id = h.account_id WHERE a.kind = 'carte' AND ${FRESH}`);
  const by = new Map<string, { amount: number }[]>();
  for (const h of list) by.set(h.accountId, [...(by.get(h.accountId) ?? []), { amount: Number(h.amount) }]);
  return new Map([...by].map(([id, holds]) => [id, heldTotal(holds)]));
}

/**
 * Les autorisations en cours des comptes courants du membre : ce qui en sortira d'un jour à l'autre (prévision des
 * soldes). `counted` : le solde du compte la porte déjà — elle n'est pas à retirer une seconde fois, mais dit
 * toujours qu'un paiement habituel est fait. Celles d'une carte partent avec son relevé, pas ici.
 */
export async function accountHolds(userId: number): Promise<{ accountId: string; bought: string | null; amount: number; label: string; counted: boolean }[]> {
  return (await rows(userId, "a.kind <> 'carte' AND a.hidden = 0 AND a.excluded = 0")).map((r) => ({ accountId: r.accountId, bought: r.bought, amount: Number(r.amount), label: r.label, counted: !!r.counted }));
}
