import { userAccountsSql } from "./actions.ts";
import { exec, one, q } from "./db.ts";
import { householdDay } from "./region.ts";
import { dateBasis, type DateBasis } from "./stat-dates.ts";
import { addDays } from "../lib/balance.ts";
import { isStatementLabel, linkStatements, type CardPurchase, type StatementLine, type StatementLink } from "../lib/card-statements.ts";

/*
 * Relevés des cartes à débit différé, reliés à leur carte et à leurs achats (règles : src/lib/card-statements.ts).
 * C'est un rapprochement : il lit le jour d'écriture de la banque (`transactions.date`), pas le jour retenu pour les
 * statistiques. Le lien se recalcule à chaque lecture, d'après ce que le membre voit (`A`, ses comptes) ; la seule
 * écriture est le rangement d'un relevé sans catégorie en mouvement entre comptes (`fileCardStatements`).
 */

/** Jours lus avant la période : de quoi reconnaître une carte à ses relevés passés. */
const LOOKBACK_DAYS = 200;
/** … et, pour les achats, de quoi remonter au relevé précédent du plus ancien de ces relevés. */
const PURCHASE_DAYS = LOOKBACK_DAYS + 75;
/** Écart entre le jour d'un relevé et celui qu'un achat porte : le sien, ou le relevé d'après (achat de la veille de l'arrêté). */
const NEXT_STATEMENT_DAYS = 45;

export type StatementCard = { id: string; name: string; /** Faux : la carte est hors des statistiques du membre, ses achats n'y comptent pas. */ counted: boolean };
export type LinkedStatement = StatementLink & { card: StatementCard };

type Loaded = { links: Map<string, LinkedStatement>; purchases: Map<string, CardPurchase> };

async function load(A: string, from: string, to: string): Promise<Loaded> {
  const none: Loaded = { links: new Map(), purchases: new Map() };
  const cards = await q<{ id: string; name: string; excluded: number }>(`SELECT a.id, COALESCE(a.display_name, a.name) AS name, a.excluded FROM ${A} a WHERE a.kind = 'carte'`);
  if (!cards.length) return none;
  const lines = await q<Omit<StatementLine, "internal"> & { category_kind: string | null }>(
    `SELECT t.id, t.account_id AS accountId, DATE_FORMAT(t.date, '%Y-%m-%d') AS date, t.amount, t.label, c.kind AS category_kind
     FROM transactions t JOIN ${A} a ON a.id = t.account_id LEFT JOIN categories c ON c.id = t.category_id
     WHERE a.kind <> 'carte' AND t.status IN ('posted', 'pending') AND t.date BETWEEN DATE_SUB(?, INTERVAL ${LOOKBACK_DAYS} DAY) AND DATE_ADD(?, INTERVAL 5 DAY)
       AND (t.label LIKE 'relev%' OR (c.kind = 'interne' AND t.amount < 0))`,
    [from, to],
  );
  if (!lines.length) return none;
  const rows = await q<CardPurchase>(
    `SELECT t.id, t.account_id AS cardId, DATE_FORMAT(t.date, '%Y-%m-%d') AS date, DATE_FORMAT(t.purchase_date, '%Y-%m-%d') AS purchaseDate, t.amount
     FROM transactions t JOIN ${A} a ON a.id = t.account_id
     WHERE a.kind = 'carte' AND t.status = 'posted' AND t.date BETWEEN DATE_SUB(?, INTERVAL ${PURCHASE_DAYS} DAY) AND DATE_ADD(?, INTERVAL 5 DAY)`,
    [from, to],
  );
  const purchases = rows.map((p) => ({ ...p, amount: Number(p.amount) }));
  const byId = new Map(cards.map((c) => [c.id, { id: c.id, name: c.name, counted: !c.excluded }]));
  const links = new Map<string, LinkedStatement>();
  const done = new Map<StatementLink, LinkedStatement>();
  for (const [id, link] of linkStatements(lines.map((l) => ({ ...l, amount: Number(l.amount), internal: l.category_kind === "interne" })), purchases)) {
    if (!done.has(link)) done.set(link, { ...link, card: byId.get(link.cardId)! });
    links.set(id, done.get(link)!);
  }
  return { links, purchases: new Map(purchases.map((p) => [p.id, p])) };
}

/** Relevés de carte du membre écrits entre deux jours, par ligne : la carte et les achats de chacun. */
export const cardStatements = async (A: string, from: string, to: string) => (await load(A, from, to)).links;

/** Ce qu'une ligne d'opération pourrait être : le relevé d'une carte, écrit sur un compte qui n'en est pas une. */
export const mayBeStatement = (row: { label: string; amount: number; account_kind: string; category_kind: string | null }) =>
  row.account_kind !== "carte" && (isStatementLabel(row.label) || (row.category_kind === "interne" && Number(row.amount) < 0));

type Tx = { id: string; date: string; amount: number; label: string; status: string; account_kind: string; category_kind: string | null };
const txOf = (A: string, id: string) =>
  one<Tx>(
    `SELECT t.id, DATE_FORMAT(t.date, '%Y-%m-%d') AS date, t.amount, t.label, t.status, a.kind AS account_kind, c.kind AS category_kind
     FROM transactions t JOIN ${A} a ON a.id = t.account_id LEFT JOIN categories c ON c.id = t.category_id WHERE t.id = ?`,
    [id],
  );

/** Les achats qui composent un relevé (identifiants) ; vide si la ligne n'est pas un relevé relié à une carte. */
export async function statementPurchases(A: string, txId: string): Promise<string[]> {
  const tx = await txOf(A, txId);
  if (!tx || !mayBeStatement(tx)) return [];
  return (await cardStatements(A, tx.date, tx.date)).get(txId)?.purchaseIds ?? [];
}

export type StatementDetail = {
  /** La carte, quand ses achats sont retrouvés ; null : la banque nomme un relevé, Pécule n'en a pas le détail. */
  card: StatementCard | null;
  date: string;
  /** Ce que la carte a fait prélever (somme des lignes du relevé : `lines` vaut 2 quand les remboursements sont écrits à part). */
  total: number;
  lines: number;
  count: number;
  sum: number;
  /** Ce qui manque aux achats pour égaler le relevé (0 : le compte y est). */
  gap: number;
  /** Achats datés de ce jour et que le relevé ne compte pas. */
  later: number;
  /** Premier et dernier jour d'achat. */
  from: string | null;
  to: string | null;
  /** Les achats par catégorie (une opération ventilée = ses lignes), de la plus lourde à la plus légère. */
  categories: { id: string | null; name: string | null; poste: string | null; kind: string | null; total: number; count: number; ids: string[] }[];
  /** Jour qui compte pour un achat dans les statistiques du foyer. */
  basis: DateBasis;
};

/** Le relevé où un achat est parti. `id` null : il est daté du jour d'un relevé qui ne le compte pas. */
export type InStatement = { id: string | null; date: string; total: number | null; card: string };

/**
 * Ce qu'une opération a à voir avec un relevé de carte : elle en est un (`statement`, avec sa composition), ou c'est
 * un achat parti avec l'un d'eux (`inStatement`). Rien pour toute autre opération.
 */
export async function statementInfo(A: string, txId: string): Promise<{ statement?: StatementDetail; inStatement?: InStatement }> {
  const tx = await txOf(A, txId);
  if (!tx) return {};
  if (tx.account_kind === "carte") {
    if (tx.status !== "posted") return {};
    const { links } = await load(A, addDays(tx.date, -5), addDays(tx.date, NEXT_STATEMENT_DAYS));
    const all = [...new Set(links.values())];
    const mine = all.find((l) => l.purchaseIds.includes(txId));
    if (mine) return { inStatement: { id: mine.lineIds[0], date: mine.date, total: mine.total, card: mine.card.name } };
    const left = all.find((l) => l.laterIds.includes(txId));
    return left ? { inStatement: { id: null, date: left.date, total: null, card: left.card.name } } : {};
  }
  if (!mayBeStatement(tx)) return {};
  const { links, purchases } = await load(A, tx.date, tx.date);
  const link = links.get(txId);
  const basis = await dateBasis();
  if (!link) return isStatementLabel(tx.label) ? { statement: { card: null, date: tx.date, total: Number(tx.amount), lines: 1, count: 0, sum: 0, gap: 0, later: 0, from: null, to: null, categories: [], basis } } : {};
  const bought = link.purchaseIds.map((id) => purchases.get(id)!).map((p) => p.purchaseDate ?? p.date).sort();
  const categories = await purchaseCategories(link.purchaseIds);
  return {
    statement: {
      card: link.card,
      date: link.date,
      total: link.total,
      lines: link.lineIds.length,
      count: link.purchaseIds.length,
      sum: link.sum,
      gap: link.gap,
      later: link.laterIds.length,
      from: bought[0] ?? null,
      to: bought.at(-1) ?? null,
      categories,
      basis,
    },
  };
}

/**
 * Des achats par catégorie (une opération ventilée = ses lignes), de la plus lourde à la plus légère. `ids` : les
 * achats de chaque catégorie — un achat ventilé figure dans chacune des siennes.
 */
export async function purchaseCategories(ids: string[]): Promise<StatementDetail["categories"]> {
  if (!ids.length) return [];
  const lines = await q<{ id: string | null; name: string | null; poste: string | null; kind: string | null; tx: string; amount: number }>(
    `SELECT c.id, c.name, c.poste, c.kind, l.id AS tx, l.amount FROM tx_lines l LEFT JOIN categories c ON c.id = l.category_id
     WHERE l.id IN (${ids.map(() => "?").join(",")})`,
    ids,
  );
  const by = new Map<string, { id: string | null; name: string | null; poste: string | null; kind: string | null; cents: number; ids: Set<string> }>();
  for (const l of lines) {
    const c = by.get(l.id ?? "") ?? { id: l.id, name: l.name, poste: l.poste, kind: l.kind, cents: 0, ids: new Set<string>() };
    c.cents += Math.round(Number(l.amount) * 100);
    c.ids.add(l.tx);
    by.set(l.id ?? "", c);
  }
  return [...by.values()]
    .sort((a, b) => a.cents - b.cents || (a.id ?? "").localeCompare(b.id ?? ""))
    .map(({ cents, ids: txs, ...c }) => ({ ...c, total: cents / 100, count: txs.size, ids: [...txs] }));
}

/** Les achats d'une carte pas encore prélevés (identifiants, jour d'achat) : ceux de son prochain relevé. */
export async function upcomingPurchases(A: string, cardId: string): Promise<{ id: string; bought: string }[]> {
  return q<{ id: string; bought: string }>(
    `SELECT t.id, DATE_FORMAT(COALESCE(t.purchase_date, t.date), '%Y-%m-%d') AS bought FROM transactions t JOIN ${A} a ON a.id = t.account_id
     WHERE a.kind = 'carte' AND t.account_id = ? AND t.status = 'pending' AND t.date >= ? ORDER BY bought, t.id`,
    [cardId, householdDay()],
  );
}

/**
 * Range en mouvement entre comptes les relevés de carte laissés sans catégorie (ou classés par ressemblance) dont
 * Pécule retrouve les achats au centime : ils sont comptés un par un, le relevé compterait une seconde fois. Un relevé
 * dont les achats ne sont pas connus n'est pas touché — il est peut-être leur seule trace —, ni un relevé classé
 * exprès. Rejoué après chaque arrivée d'opérations ; rend le nombre de relevés rangés.
 */
export async function fileCardStatements(): Promise<number> {
  const todo = (
    await q<{ id: string; date: string; label: string }>(
      `SELECT t.id, DATE_FORMAT(t.date, '%Y-%m-%d') AS date, t.label FROM transactions t JOIN accounts a ON a.id = t.account_id
       WHERE a.kind <> 'carte' AND t.status = 'posted' AND t.label LIKE 'relev%' AND (t.category_id IS NULL OR t.category_source = 'auto')`,
    )
  ).filter((t) => isStatementLabel(t.label));
  if (!todo.length) return 0;
  const internal = await one<{ id: string }>("SELECT id FROM categories WHERE kind = 'interne' ORDER BY sort_order, id LIMIT 1");
  if (!internal) return 0;
  const days = todo.map((t) => t.date).sort();
  // Les comptes du foyer, sans les réglages d'un membre : le rangement vaut pour tous.
  const links = await cardStatements(userAccountsSql(0), days[0], days.at(-1)!);
  let filed = 0;
  for (const t of todo) {
    if (links.get(t.id)?.gap !== 0) continue;
    const done = await exec("UPDATE transactions SET category_id = ?, category_source = 'regle' WHERE id = ? AND (category_id IS NULL OR category_source = 'auto')", [internal.id, t.id]);
    filed += done.affectedRows;
  }
  return filed;
}
