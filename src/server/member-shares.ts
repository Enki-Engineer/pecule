import { z } from "zod";
import { exec, one, q } from "./db.ts";
import { ActionError } from "./actions.ts";
import { listMembers, memberByName } from "./members.ts";
import { SPLIT_PROBLEMS, fullSplit, splitProblem, type MemberShare, type NamedShare } from "../lib/member-shares.ts";
import { t as tr } from "../lib/i18n.ts";

/*
 * Une part par membre, pour un placement ou un crédit commun au foyer (tables `asset_shares` et `loan_shares` ; règles
 * pures dans src/lib/member-shares.ts). Une seule lecture — `assetShareSql`, `loanShareSql` : la part qui revient au
 * membre, que tout ce qui compte un patrimoine prend à la place de la colonne `share` — et une seule écriture
 * (`writeSplit`). Ce qui n'est pas commun n'est jamais réparti : ses lignes, s'il en restait, ne sont pas lues.
 */

export type Split = "asset" | "loan";

const TABLES = { asset: { table: "asset_shares", key: "asset_id", of: "assets" }, loan: { table: "loan_shares", key: "loan_id", of: "loans" } } as const;

/** Ce qu'une route reçoit : la part de chaque membre, par son identifiant. Les règles sont celles de `checkedSplit`. */
export const memberSharesBody = z.array(z.object({ userId: z.number().int().positive(), share: z.number().min(0).max(1) })).min(1).max(40);

/**
 * La part qui revient au membre, en SQL : sa ligne si l'objet est commun et réparti membre par membre (aucune ligne :
 * rien), la part de tous sinon. `alias` : celui de la table lue. Porte un paramètre, le membre.
 */
function shareSql(kind: Split, alias: string): string {
  const { table, key } = TABLES[kind];
  return `(CASE WHEN ${alias}.owner_user_id IS NULL AND EXISTS (SELECT 1 FROM ${table} sx WHERE sx.${key} = ${alias}.id)
            THEN COALESCE((SELECT sm.share FROM ${table} sm WHERE sm.${key} = ${alias}.id AND sm.user_id = ?), 0)
            ELSE ${alias}.share END)`;
}

/** La part d'un placement pour le membre (un paramètre : le membre). */
export const assetShareSql = (alias = "a") => shareSql("asset", alias);

/** La part d'un crédit pour le membre (un paramètre : le membre). */
export const loanShareSql = (alias = "l") => shareSql("loan", alias);

/**
 * La répartition d'un placement ou d'un crédit commun : une ligne par membre du foyer, avec son prénom — un membre
 * arrivé depuis n'a rien. null s'il n'est pas réparti, ou pas commun.
 */
export async function splitOf(kind: Split, id: number | string): Promise<NamedShare[] | null> {
  const { table, key, of } = TABLES[kind];
  const rows = await q<{ id: number; name: string; share: number | null }>(
    `SELECT u.id, u.name, s.share FROM users u JOIN ${of} o ON o.id = ? AND o.owner_user_id IS NULL LEFT JOIN ${table} s ON s.user_id = u.id AND s.${key} = o.id ORDER BY u.id`,
    [id],
  );
  return rows.some((r) => r.share != null) ? rows.map((r) => ({ id: r.id, name: r.name, share: Number(r.share ?? 0) })) : null;
}

/** La part qui revient au membre, telle que le patrimoine la compte ; null si l'objet n'existe pas. */
export async function memberShare(kind: Split, id: number | string, userId: number): Promise<number | null> {
  const { of } = TABLES[kind];
  const row = await one<{ share: number }>(`SELECT ${shareSql(kind, "o")} AS share FROM ${of} o WHERE o.id = ?`, [userId, id]);
  return row ? Number(row.share) : null;
}

/** Une répartition saisie, contrôlée et complétée : une ligne par membre du foyer. Refusée si elle ne tient pas. */
export async function checkedSplit(shares: MemberShare[]): Promise<MemberShare[]> {
  const members = (await listMembers()).map((m) => m.id);
  const problem = splitProblem(shares, members);
  if (problem) throw new ActionError(400, tr(SPLIT_PROBLEMS[problem]));
  return fullSplit(shares, members);
}

/** La même, donnée par les prénoms des membres — ce que dit un assistant. Un prénom inconnu est refusé. */
export async function splitByName(shares: { member: string; share: number }[]): Promise<MemberShare[]> {
  const out: MemberShare[] = [];
  for (const s of shares) out.push({ userId: (await memberByName(s.member)).id, share: s.share });
  return out;
}

/** Les mêmes parts, avec le prénom de chacun : ce qu'une confirmation montre. */
export async function namedSplit(shares: MemberShare[]): Promise<NamedShare[]> {
  const members = await listMembers();
  return shares.map((s) => ({ id: s.userId, name: members.find((m) => m.id === s.userId)?.name ?? "", share: s.share }));
}

/**
 * Écrit la répartition d'un placement ou d'un crédit, ou la retire (`null` : la même part vaut de nouveau pour tous,
 * ou l'objet n'est plus commun). Les lignes sont posées d'une écriture avant que les autres soient retirées : il n'y
 * a pas d'instant où l'objet se lirait sans répartition.
 */
export async function writeSplit(kind: Split, id: number | string, shares: MemberShare[] | null) {
  const { table, key } = TABLES[kind];
  if (!shares?.length) return void (await exec(`DELETE FROM ${table} WHERE ${key} = ?`, [id]));
  await exec(
    `INSERT INTO ${table} (${key}, user_id, share) VALUES ${shares.map(() => "(?, ?, ?)").join(", ")} ON DUPLICATE KEY UPDATE share = VALUES(share)`,
    shares.flatMap((s) => [id, s.userId, s.share]),
  );
  await exec(`DELETE FROM ${table} WHERE ${key} = ? AND user_id NOT IN (${shares.map(() => "?").join(", ")})`, [id, ...shares.map((s) => s.userId)]);
}

/** L'objet est-il réparti membre par membre ? */
export const isSplit = async (kind: Split, id: number | string): Promise<boolean> => !!(await one(`SELECT 1 AS x FROM ${TABLES[kind].table} WHERE ${TABLES[kind].key} = ? LIMIT 1`, [id]));

/**
 * La répartition entre les membres, contrôlée ; null quand la saisie n'en dit rien. Elle ne vaut que pour ce qui est
 * commun au foyer, et remplace la part de tous : les deux ne se donnent pas ensemble.
 */
export async function splitTerms(b: { share?: number; memberShares?: MemberShare[] }, owner: number | null): Promise<MemberShare[] | null> {
  if (!b.memberShares) return null;
  if (b.share !== undefined) throw new ActionError(400, tr("La part se donne pour tous, ou membre par membre : pas les deux."));
  if (owner !== null) throw new ActionError(400, tr("Une part par membre ne se donne que pour ce qui est commun au foyer."));
  return checkedSplit(b.memberShares);
}

/**
 * Ce que la saisie fait de la répartition d'un placement ou d'un crédit, une fois celui-ci écrit : posée (`split`),
 * ou retirée quand il n'est plus commun ou que la même part vaut de nouveau pour tous (`uniform`). `mine` : la part
 * qui revenait au membre avant — celle que garde, faute d'une autre, ce qui devient le sien. Rend vrai si la
 * répartition a changé : le patrimoine de chaque membre est alors à refaire.
 */
export async function applySplit(kind: Split, id: number | string, o: { split: MemberShare[] | null; owner: number | null; uniform: boolean; mine: number | null }): Promise<boolean> {
  if (o.split) return (await writeSplit(kind, id, o.split), true);
  if (!(await isSplit(kind, id)) || (o.owner === null && !o.uniform)) return false;
  // La part de tous n'a plus cours depuis la répartition : sans part redite, elle reprend ce qui revenait au membre.
  if (!o.uniform) await exec(`UPDATE ${TABLES[kind].of} SET share = ? WHERE id = ?`, [o.mine && o.mine > 0 ? o.mine : 1, id]);
  await writeSplit(kind, id, null);
  return true;
}
