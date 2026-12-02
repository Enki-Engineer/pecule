/*
 * Relevé d'une carte à débit différé : la ligne que la banque écrit une fois par mois sur le compte prélevé, et les
 * achats qui la composent. Les achats vivent sur le compte de la carte, écrits au jour du prélèvement ; le relevé,
 * lui, est un mouvement entre comptes — ses achats sont déjà comptés un par un.
 *
 * Le jour d'écriture d'un achat ne suffit pas toujours à dire dans quel relevé il est parti. Le jour d'un prélèvement,
 * le flux d'une banque a daté pour quelques heures du mauvais relevé les achats faits la veille de l'arrêté de la
 * carte (relevé le 01/12/2026, corrigé à la lecture du lendemain) ; et un historique repris d'ailleurs peut les avoir
 * datés ainsi pour de bon. Le montant du relevé, lui, ne se discute pas : on part des achats écrits ce jour-là, puis
 * on déplace les dernières journées d'achat — entières, jamais un achat seul — jusqu'à égaler le relevé au centime.
 * Quand tout est daté juste, rien n'est déplacé. Si rien ne tombe juste, le relevé garde les achats de son jour et dit
 * l'écart. Règles pures ; le serveur fournit les lignes et les achats (src/server/card-statements.ts).
 */

import { CARD_STATEMENT } from "./balance.ts";

/** Ligne écrite sur un compte qui n'est pas une carte, candidate au titre de relevé. */
export type StatementLine = { id: string; accountId: string; /** Jour d'écriture. */ date: string; amount: number; label: string; /** Classée en mouvement entre comptes. */ internal: boolean };

/** Achat ou remboursement écrit sur le compte d'une carte. */
export type CardPurchase = { id: string; cardId: string; /** Jour d'écriture de la banque. */ date: string; /** Jour de l'achat, s'il est connu. */ purchaseDate: string | null; amount: number };

export type StatementLink = {
  /** Lignes du relevé : la banque écrit parfois les remboursements à part, le même jour. */
  lineIds: string[];
  accountId: string;
  date: string;
  /** Somme de ces lignes : ce que la carte a fait prélever. */
  total: number;
  cardId: string;
  /** Achats qui composent le relevé. */
  purchaseIds: string[];
  /** Leur somme, et ce qui lui manque pour égaler le relevé (0 : le compte y est). */
  sum: number;
  gap: number;
  /** Achats datés du jour de ce relevé et qu'il ne compte pas : ils partent avec le suivant. */
  laterIds: string[];
};

/** Écart toléré entre le jour du relevé et le jour d'écriture des achats (week-end, jour férié). */
const STATEMENT_DAYS = 5;
/** Journées d'achat qu'on accepte de déplacer de chaque côté d'un arrêté, prises dans ses derniers jours. */
const EDGE_DAYS = 4;
const EDGE_SPAN = 6;
/** Le relevé précédent d'une carte : au plus tant de jours avant. */
const PREVIOUS_DAYS = 70;

const cents = (n: number) => Math.round(n * 100);
const days = (a: string, b: string) => Math.abs(Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86_400_000;
const total = (list: { amount: number }[]) => list.reduce((s, p) => s + cents(p.amount), 0);

/** Le nom d'une carte tel qu'il se lit après « la carte » : sans le mot que la banque met devant. */
export const cardName = (name: string) => name.replace(/^carte\s+/i, "");

/** Le libellé d'un relevé de carte, tel que la banque l'écrit sur le compte prélevé. */
export const isStatementLabel = (label: string) => CARD_STATEMENT.test(label.trim());

/** Les derniers chiffres de la carte, lus à la fin du libellé d'un relevé (« … Carte 4970 0042 » → « 0042 »). */
export const statementTail = (label: string): string | null => /(\d{4})\D*$/.exec(label)?.[1] ?? null;

type Group = { lines: StatementLine[]; accountId: string; date: string; cents: number; tail: string | null; labelled: boolean };
type Day = { date: string; purchases: CardPurchase[]; cents: number };
type Fit = { cardId: string; day: Day; kept: CardPurchase[]; later: CardPurchase[]; cost: number };

/** Les lignes d'un même relevé : même compte, même jour, même carte nommée (les débits, et les remboursements à part). */
function groupLines(lines: StatementLine[]): Group[] {
  const map = new Map<string, Group>();
  for (const l of lines) {
    const labelled = isStatementLabel(l.label);
    // Sans libellé de relevé, seul un débit rangé en mouvement entre comptes peut en être un.
    if (!labelled && !(l.internal && l.amount < 0)) continue;
    const tail = labelled ? statementTail(l.label) : null;
    const key = tail ? `${l.accountId}|${l.date}|${tail}` : `ligne|${l.id}`;
    const g = map.get(key) ?? { lines: [], accountId: l.accountId, date: l.date, cents: 0, tail, labelled };
    g.lines.push(l);
    g.cents += cents(l.amount);
    map.set(key, g);
  }
  return [...map.values()];
}

/** Les dernières journées d'achat d'un jour d'écriture, de la plus récente à la plus ancienne. */
function lastDays(purchases: CardPurchase[]): CardPurchase[][] {
  const dated = purchases.filter((p) => p.purchaseDate);
  const last = dated.map((p) => p.purchaseDate!).sort().at(-1);
  if (!last) return [];
  const byDay = new Map<string, CardPurchase[]>();
  for (const p of dated) if (days(p.purchaseDate!, last) <= EDGE_SPAN) byDay.set(p.purchaseDate!, [...(byDay.get(p.purchaseDate!) ?? []), p]);
  return [...byDay.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, EDGE_DAYS).map(([, list]) => list);
}

/**
 * Les achats d'une carte qui font le montant d'un relevé : ceux du jour d'écriture le plus proche, moins ses
 * dernières journées d'achat (parties avec le relevé suivant), plus les dernières du relevé précédent. De toutes les
 * façons de tomber juste, celle qui déplace le moins de journées ; deux façons à égalité ne désignent rien.
 */
function fit(g: Group, cardId: string, cardDays: Day[]): Fit | null {
  const day = cardDays.filter((d) => days(d.date, g.date) <= STATEMENT_DAYS).sort((a, b) => days(a.date, g.date) - days(b.date, g.date))[0];
  if (!day) return null;
  const before = cardDays.filter((d) => d.date < day.date && days(d.date, day.date) <= PREVIOUS_DAYS).at(-1);
  const out = lastDays(day.purchases);
  const back = before ? lastDays(before.purchases) : [];
  let best: { i: number; j: number } | null = null;
  let tie = false;
  for (let i = 0; i <= out.length; i++)
    for (let j = 0; j <= back.length; j++) {
      if (day.cents - total(out.slice(0, i).flat()) + total(back.slice(0, j).flat()) !== g.cents) continue;
      if (!best || i + j < best.i + best.j) (best = { i, j }), (tie = false);
      else if (i + j === best.i + best.j) tie = true;
    }
  if (!best || tie) return null;
  const later = out.slice(0, best.i).flat();
  const gone = new Set(later.map((p) => p.id));
  const kept = [...day.purchases.filter((p) => !gone.has(p.id)), ...back.slice(0, best.j).flat()];
  return kept.length ? { cardId, day, kept, later, cost: best.i + best.j } : null;
}

/**
 * Relie chaque relevé à sa carte et à ses achats. Un relevé nommé par la banque se relie à la carte dont les achats
 * font son montant ; une ligne sans ce libellé, seulement si elle est rangée en mouvement entre comptes et qu'elle
 * égale au centime ce qu'une carte a fait écrire ce jour-là. Un montant que deux cartes ou deux lignes se disputent
 * ne désigne personne — sauf si la carte nommée par le relevé a déjà été reconnue un autre mois. Un relevé nommé
 * dont le montant ne s'explique pas garde les achats de son jour, avec l'écart. Rend, par ligne, le relevé auquel
 * elle appartient.
 */
export function linkStatements(lines: StatementLine[], purchases: CardPurchase[]): Map<string, StatementLink> {
  const byCard = new Map<string, Day[]>();
  for (const p of purchases) {
    const list = byCard.get(p.cardId) ?? [];
    let day = list.find((d) => d.date === p.date);
    if (!day) list.push((day = { date: p.date, purchases: [], cents: 0 }));
    day.purchases.push(p);
    day.cents += cents(p.amount);
    byCard.set(p.cardId, list);
  }
  for (const list of byCard.values()) list.sort((a, b) => a.date.localeCompare(b.date));

  const groups = groupLines(lines);
  const fits = new Map<Group, Fit[]>();
  // Une ligne que la banque ne nomme pas relevé ne se relie qu'aux achats de son jour, sans rien déplacer.
  for (const g of groups) fits.set(g, [...byCard].map(([cardId, list]) => fit(g, cardId, list)).filter((f): f is Fit => !!f && (g.labelled || f.cost === 0)));

  // Premier passage : les relevés qu'une seule carte explique. Ils apprennent quelle carte porte quels chiffres.
  const chosen = new Map<Group, Fit>();
  const learned = new Map<string, { cardId: string; date: string }[]>();
  const cheapest = (list: Fit[]) => list.filter((f) => f.cost === Math.min(...list.map((x) => x.cost)));
  for (const g of groups) {
    const best = cheapest(fits.get(g)!);
    if (best.length !== 1) continue;
    chosen.set(g, best[0]);
    if (g.tail) learned.set(g.tail, [...(learned.get(g.tail) ?? []), { cardId: best[0].cardId, date: g.date }]);
  }
  /** La carte reconnue sous ces chiffres, au relevé le plus proche dans le temps (`others` : un autre que lui-même). */
  const known = (g: Group, others = false) =>
    g.tail ? [...(learned.get(g.tail) ?? [])].filter((k) => !others || k.date !== g.date).sort((x, y) => days(x.date, g.date) - days(y.date, g.date))[0]?.cardId : undefined;
  // Second passage : plusieurs cartes font le même montant — celle que le relevé nomme les départage.
  for (const g of groups) {
    if (chosen.has(g)) continue;
    const mine = cheapest(fits.get(g)!).filter((f) => f.cardId === known(g));
    if (mine.length === 1) chosen.set(g, mine[0]);
  }
  // Un même jour d'une carte ne fait qu'un relevé : le relevé nommé l'emporte sur une ligne sans libellé, deux
  // prétendants de même rang s'annulent.
  const claims = new Map<string, Group[]>();
  for (const [g, f] of chosen) claims.set(`${f.cardId}|${f.day.date}`, [...(claims.get(`${f.cardId}|${f.day.date}`) ?? []), g]);
  for (const rivals of claims.values()) {
    if (rivals.length < 2) continue;
    const named = rivals.filter((g) => g.labelled && known(g, true) === chosen.get(g)!.cardId);
    const labelled = rivals.filter((g) => g.labelled);
    const winner = named.length === 1 ? named[0] : labelled.length === 1 ? labelled[0] : null;
    for (const g of rivals) if (g !== winner) chosen.delete(g);
  }

  const out = new Map<string, StatementLink>();
  const taken = new Set([...chosen.values()].map((f) => `${f.cardId}|${f.day.date}`));
  const link = (g: Group, cardId: string, kept: CardPurchase[], later: CardPurchase[]) => {
    const sum = total(kept);
    const l: StatementLink = { lineIds: g.lines.map((x) => x.id), accountId: g.accountId, date: g.date, total: g.cents / 100, cardId, purchaseIds: kept.map((p) => p.id), sum: sum / 100, gap: (g.cents - sum) / 100, laterIds: later.map((p) => p.id) };
    for (const x of g.lines) out.set(x.id, l);
  };
  for (const [g, f] of chosen) link(g, f.cardId, f.kept, f.later);
  // Un relevé nommé que rien n'explique au centime : les achats que sa carte a fait écrire ce jour-là, et l'écart.
  for (const g of groups) {
    if (chosen.has(g) || !g.labelled) continue;
    const cardId = known(g);
    const day = cardId && byCard.get(cardId)!.filter((d) => days(d.date, g.date) <= STATEMENT_DAYS && !taken.has(`${cardId}|${d.date}`)).sort((a, b) => days(a.date, g.date) - days(b.date, g.date))[0];
    if (cardId && day) link(g, cardId, day.purchases, []);
  }
  return out;
}
