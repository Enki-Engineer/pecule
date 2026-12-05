import { exec, one, q } from "./db.ts";
import { userAccountsSql } from "./actions.ts";
import { ebCards } from "./enable-banking.ts";
import { accountHolds, cardHolds, memberHolds, type Hold } from "./holds.ts";
import { cardStatements, purchaseCategories, upcomingPurchases, type StatementDetail } from "./card-statements.ts";
import { dateBasis, type DateBasis } from "./stat-dates.ts";
import { recurringRow } from "./flows.ts";
import { householdDay } from "./region.ts";
import { STAT_DATE_JOIN, statDate } from "./stats.ts";
import { addMonths } from "../lib/periods.ts";
import { expectedIn, recurringSeries } from "../lib/recurring.ts";
import { accountRule, addDays, CARD_STATEMENT, cardDebitTargets, cleanBalanceRule, DEFAULT_BALANCE_RULE, firstLow, lowestPoint, MAX_BALANCE_DAYS, projectBalance, type BalancePoint, type BalanceRule, type CardStatement, type CardTotal, type LowPoint, type Movement } from "../lib/balance.ts";
import { cardName } from "../lib/card-statements.ts";
import type { CardOutstanding } from "../lib/enable-banking.ts";
import { heldTotal } from "../lib/holds.ts";
import { t } from "../lib/i18n.ts";
import { labelKey } from "../lib/labels.ts";

/*
 * Solde bas : la règle de chaque membre (app_kv, « solde:regle:<membre> ») et la prévision de ses comptes.
 * La prévision part du solde connu de chaque compte et y ajoute ce qui est attendu sur ce compte-là : ce qui y revient
 * chaque mois — reconnu dans ses cinq derniers mois, mouvements entre comptes compris (un virement mensuel vers le
 * compte commun compte autant qu'un prélèvement) —, le prélèvement des cartes à débit différé, lu à la banque, et ce
 * que la banque a déjà autorisé sur le compte sans l'avoir écrit (`bank_holds`). Les achats du quotidien ne sont pas
 * devinés : la prévision dit où mènent les engagements connus, pas plus.
 */

const key = (userId: number) => `solde:regle:${userId}`;

/** Règle du membre ; tant qu'il n'a rien réglé : la règle d'origine, au seuil qu'il avait donné à ses appareils. */
export async function balanceRule(userId: number): Promise<BalanceRule> {
  const row = await one<{ value: string }>("SELECT value FROM app_kv WHERE `key` = ?", [key(userId)]);
  if (row) {
    try {
      return cleanBalanceRule(JSON.parse(row.value));
    } catch {
      return DEFAULT_BALANCE_RULE;
    }
  }
  // Avant la règle par membre, le seuil était un réglage de chaque appareil abonné aux notifications.
  const devices = await q<{ prefs: string | null }>("SELECT prefs FROM push_subscriptions WHERE user_id = ?", [userId]);
  const old = devices.map((d) => (d.prefs ? (JSON.parse(d.prefs) as { lowBalance?: number }).lowBalance : undefined)).filter((n): n is number => typeof n === "number" && Number.isFinite(n));
  return old.length ? cleanBalanceRule({ threshold: Math.max(...old) }) : DEFAULT_BALANCE_RULE;
}

/** Change une partie de la règle (le reste est gardé) ; `accounts` fusionne compte par compte. */
export async function saveBalanceRule(userId: number, patch: Partial<Omit<BalanceRule, "accounts">> & { accounts?: BalanceRule["accounts"] }): Promise<BalanceRule> {
  const current = await balanceRule(userId);
  const accounts = { ...current.accounts };
  for (const [id, a] of Object.entries(patch.accounts ?? {})) accounts[id] = { ...accounts[id], ...a };
  const next = cleanBalanceRule({ ...current, ...patch, accounts }, current);
  await exec("INSERT INTO app_kv (`key`, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [key(userId), JSON.stringify(next)]);
  return next;
}

export type AccountForecast = {
  id: string;
  name: string;
  kind: string;
  balance: number;
  watched: boolean;
  threshold: number;
  /** Premier jour sous le seuil dans le délai de prévenance de la règle (aujourd'hui compris) ; null : rien à signaler. */
  low: LowPoint | null;
  /** Point le plus bas des `horizon` jours à venir. */
  min: BalancePoint | null;
  points: BalancePoint[];
  movements: Movement[];
};

type TxRow = { account_id: string; date: string; amount: number; label: string; merchant: string | null; bank_label: string | null; label_key: string; category: string | null; poste: string | null; category_kind: string | null };

/** Un prélèvement en retard de plus que cela n'est plus attendu : la série s'est sans doute arrêtée. */
const LATE_DAYS = 5;

/** Prévision des comptes du membre (comptes visibles, comptés dans ses statistiques, hors cartes) sur `horizon` jours. */
export async function balanceForecast(userId: number, horizon = MAX_BALANCE_DAYS): Promise<{ rule: BalanceRule; today: string; horizon: number; accounts: AccountForecast[] }> {
  const rule = await balanceRule(userId);
  const today = householdDay();
  const current = today.slice(0, 7);
  const A = userAccountsSql(userId);
  const accounts = await q<{ id: string; name: string; kind: string; balance: number }>(
    `SELECT acc.id, COALESCE(acc.display_name, acc.name) AS name, acc.kind, acc.balance FROM ${A} a JOIN accounts acc ON acc.id = a.id
     WHERE a.excluded = 0 AND a.hidden = 0 AND a.kind <> 'carte' AND acc.balance IS NOT NULL ORDER BY acc.sort_order, acc.name`,
  );
  if (!accounts.length) return { rule, today, horizon, accounts: [] };
  const rows = await q<TxRow>(
    `SELECT t.account_id, DATE_FORMAT(${statDate("t")}, '%Y-%m-%d') AS date, t.amount, t.label, t.merchant, t.bank_label, t.label_key, c.name AS category, c.poste, c.kind AS category_kind
     FROM transactions t JOIN ${A} a ON a.id = t.account_id ${STAT_DATE_JOIN} LEFT JOIN categories c ON c.id = t.category_id
     WHERE t.status IN ('posted', 'pending') AND a.excluded = 0 AND a.hidden = 0 AND a.kind <> 'carte' AND ${statDate("t")} >= ?`,
    [`${addMonths(current, -5)}-01`],
  );
  const cards = await cardDebits(A, today, horizon);
  const unwritten = await accountHolds(userId);
  const months = [current, addMonths(current, 1), addMonths(current, 2)];
  const end = addDays(today, horizon);
  // Ce qu'une catégorie dit d'un mouvement attendu : de quoi le montrer comme une opération (icône, poste).
  const categories = new Map(rows.filter((r) => r.category).map((r) => [r.category!, { poste: r.poste, kind: r.category_kind }]));

  return {
    rule,
    today,
    horizon,
    accounts: accounts.map((acc) => {
      const own = rows
        // Le relevé d'une carte à débit différé change de montant chaque mois : c'est son encours, lu à la banque, qui le donne.
        .filter((r) => r.account_id === acc.id && !CARD_STATEMENT.test(r.label))
        .map((r) => recurringRow({ ...r, amount: Number(r.amount), kind: Number(r.amount) < 0 ? "depense" : "revenu" }));
      // Ce que la banque a autorisé sur ce compte sans l'avoir écrit (une carte à débit immédiat) : son solde ne le compte
      // pas encore, et l'écriture suit d'un jour à l'autre — une sortie d'aujourd'hui, en une ligne.
      const here = unwritten.filter((h) => h.accountId === acc.id);
      // Ce que le solde du compte porte déjà n'en est pas retiré une seconde fois.
      const held = heldTotal(here.filter((h) => !h.counted));
      // Un abonnement payé par carte que la banque vient d'autoriser est passé pour ce mois : sa série ne l'attend plus
      // (reconnu à son enseigne, écrite comme le sera l'achat — au mieux : la banque peut la couper en l'écrivant).
      const authorized = here.map((h) => recurringRow({ date: h.bought ?? today, amount: h.amount, label: `Carte ${h.label}`, merchant: null, bank_label: null, label_key: labelKey(h.label), category: null, kind: h.amount < 0 ? "depense" : "revenu" }));
      const expected: Movement[] = expectedIn(recurringSeries(own, current), [...own, ...authorized], months)
        .map((e) => ({ date: `${e.month}-${String(e.day).padStart(2, "0")}`, amount: e.amount, name: e.name, source: "recurrence" as const, category: e.category, poste: categories.get(e.category ?? "")?.poste ?? null, kind: categories.get(e.category ?? "")?.kind ?? null, nature: e.nature }))
        // En retard : une sortie reste attendue quelques jours (elle peut tomber d'un moment à l'autre) ; une entrée
        // qui n'est pas arrivée n'est pas comptée — on ne prévoit pas avec de l'argent qui manque.
        .filter((m) => (m.date >= today ? m.date <= end : m.amount < 0 && m.date >= addDays(today, -LATE_DAYS)))
        .map((m) => (m.date < today ? { ...m, late: true } : m));
      const authorizations: Movement[] = held.count && held.amount ? [{ date: today, amount: held.amount, name: t("Autorisations en cours"), source: "autorisation", count: held.count }] : [];
      const movements = [...expected, ...authorizations, ...cards.filter((c) => c.accountId === acc.id).map((c) => c.movement)].sort((a, b) => a.date.localeCompare(b.date) || a.amount - b.amount);
      const { watched, threshold } = accountRule(rule, acc.id);
      const balance = Number(acc.balance);
      const points = projectBalance(balance, movements, today, horizon);
      return { id: acc.id, name: acc.name, kind: acc.kind, balance, watched, threshold, low: watched ? firstLow(points.slice(0, rule.days + 1), movements, threshold) : null, min: lowestPoint(points), points, movements };
    }),
  };
}

/**
 * Le compte sur lequel chaque carte à débit différé est prélevée, d'après ses relevés des quatre derniers mois
 * (`cardDebitTargets`, src/lib/balance.ts). Une carte que rien ne désigne n'a pas de compte : son encours n'est alors
 * compté sur aucun. C'est un rapprochement : il lit le jour d'écriture de la banque, pas le jour retenu pour les
 * statistiques.
 */
export async function cardDebitAccounts(A: string, today: string, cards: { accountId: string; tail: string | null }[]): Promise<Map<string, string>> {
  if (!cards.length) return new Map();
  const statements = await q<CardStatement>(
    `SELECT t.account_id, DATE_FORMAT(t.date, '%Y-%m-%d') AS date, t.amount, t.label FROM transactions t JOIN ${A} a ON a.id = t.account_id
     WHERE a.kind <> 'carte' AND t.amount < 0 AND t.label LIKE 'relev%' AND t.date >= DATE_SUB(?, INTERVAL 4 MONTH) ORDER BY t.date DESC`,
    [today],
  );
  if (!statements.length) return new Map();
  const totals = await q<CardTotal>(
    `SELECT t.account_id, DATE_FORMAT(t.date, '%Y-%m-%d') AS date, ROUND(SUM(t.amount), 2) AS total FROM transactions t JOIN ${A} a ON a.id = t.account_id
     WHERE a.kind = 'carte' AND t.status = 'posted' AND t.date >= DATE_SUB(?, INTERVAL 4 MONTH) AND t.date <= ?
     GROUP BY t.account_id, DATE_FORMAT(t.date, '%Y-%m-%d') ORDER BY date DESC`,
    [today, today],
  );
  const targets = cardDebitTargets(cards, statements.map((s) => ({ ...s, amount: Number(s.amount) })), totals.map((x) => ({ ...x, total: Number(x.total) })));
  // Il arrive que les achats écrits un jour n'égalent pas le relevé de ce jour (achats de la veille de l'arrêté datés
  // de travers le jour du prélèvement, historique repris d'ailleurs). Le rapprochement des relevés retrouve leur carte
  // quand même (src/lib/card-statements.ts) : son dernier relevé relié désigne le compte.
  if (cards.some((c) => !targets.has(c.accountId))) {
    const since = addDays(today, -125);
    const recent = [...new Set((await cardStatements(A, since, today)).values())].filter((l) => l.date >= since).sort((x, y) => y.date.localeCompare(x.date));
    for (const c of cards) {
      const last = targets.has(c.accountId) ? undefined : recent.find((l) => l.cardId === c.accountId);
      if (last) targets.set(c.accountId, last.accountId);
    }
  }
  return targets;
}

/**
 * Une carte à débit différé et son encours. `held` : la part que la banque a autorisée sans l'avoir encore écrite —
 * comprise dans `amount` et dans `count`, comme dans l'encours que montre la banque ; `sum` et `consistent` ne parlent
 * que des achats écrits.
 */
export type DeferredCard = { accountId: string; name: string; tail: string | null; outstanding: CardOutstanding & { at: string; held?: { amount: number; count: number } } };

/**
 * Cartes à débit différé du foyer et leur encours — ce qui sera prélevé à la prochaine échéance. Lu à la banque
 * quand une connexion le donne (Enable Banking) ; sinon fait des achats en attente écrits sur le compte de la carte
 * (une source qui annonce les achats sans donner l'encours, la démo). S'y ajoutent les autorisations en cours de la
 * carte : des achats faits, que la banque écrira d'un jour à l'autre. Le nom est celui du compte, tel que le foyer l'a
 * nommé.
 */
export async function deferredCards(): Promise<DeferredCard[]> {
  const today = householdDay();
  const read = await ebCards();
  const names = new Map((await q<{ id: string; name: string }>("SELECT id, COALESCE(display_name, name) AS name FROM accounts WHERE kind = 'carte'")).map((a) => [a.id, a.name]));
  const pending = await q<{ accountId: string; debitDate: string; total: number; n: number }>(
    `SELECT t.account_id AS accountId, DATE_FORMAT(MIN(t.date), '%Y-%m-%d') AS debitDate, ROUND(SUM(t.amount), 2) AS total, COUNT(*) AS n
     FROM transactions t JOIN accounts a ON a.id = t.account_id WHERE a.kind = 'carte' AND t.status = 'pending' AND t.date >= ? GROUP BY t.account_id`,
    [today],
  );
  const held = await cardHolds();
  const known = new Set(read.map((c) => c.accountId));
  const at = new Date().toISOString();
  const written: DeferredCard[] = [
    ...read.map((c) => ({ ...c, name: names.get(c.accountId) ?? c.name })),
    ...pending
      .filter((p) => !known.has(p.accountId))
      .map((p) => ({ accountId: p.accountId, name: names.get(p.accountId) ?? "", tail: null, outstanding: { amount: Number(p.total), realtime: null, debitDate: p.debitDate, count: Number(p.n), sum: Number(p.total), consistent: true, at } })),
  ];
  // Une carte dont rien n'est encore écrit depuis son dernier relevé, mais qui a des autorisations : elle a un encours.
  const listed = new Set(written.map((c) => c.accountId));
  const fresh: DeferredCard[] = [...held.keys()]
    .filter((id) => !listed.has(id) && names.has(id))
    .map((id) => ({ accountId: id, name: names.get(id)!, tail: null, outstanding: { amount: 0, realtime: null, debitDate: null, count: 0, sum: 0, consistent: true, at } }));
  return [...written, ...fresh].map((c) => {
    const h = held.get(c.accountId);
    return h ? { ...c, outstanding: { ...c.outstanding, amount: Math.round((c.outstanding.amount + h.amount) * 100) / 100, count: c.outstanding.count + h.count, held: h } } : c;
  });
}

/** Encours des cartes à débit différé du membre, chacune avec le compte qui sera prélevé (tableau de bord, accueil, opérations). */
export async function cardsWithAccounts(userId: number) {
  const A = userAccountsSql(userId);
  const mine = new Map((await q<{ id: string; name: string }>(`SELECT a.id, COALESCE(a.display_name, a.name) AS name FROM ${A} a`)).map((a) => [a.id, a.name]));
  const cards = (await deferredCards()).filter((c) => mine.has(c.accountId));
  const targets = await cardDebitAccounts(A, householdDay(), cards);
  return cards.map((c) => ({ ...c, debitAccountId: targets.get(c.accountId) ?? null, debitAccountName: mine.get(targets.get(c.accountId) ?? "") ?? null }));
}

export type UpcomingStatement = {
  card: { id: string; name: string; /** Faux : la carte est hors des statistiques du membre. */ counted: boolean };
  /** Jour du prochain prélèvement, et ce qu'il prélèvera (l'encours, négatif) — autorisations en cours comprises. */
  date: string | null;
  amount: number;
  /** Les autorisations en cours de la carte : des achats faits, que la banque n'a pas encore écrits. Ni classés, ni comptés ci-dessous. */
  holds: Hold[];
  /** Achats en attente connus de Pécule, premier et dernier jour d'achat. */
  count: number;
  from: string | null;
  to: string | null;
  /** Le compte qui sera prélevé, quand un relevé passé le désigne. */
  account: { id: string; name: string } | null;
  categories: StatementDetail["categories"];
  basis: DateBasis;
};

/** Le prochain relevé d'une carte à débit différé du membre : son encours, ses achats en attente par catégorie. Null si la carte n'en a pas. */
export async function upcomingStatement(userId: number, cardId: string): Promise<UpcomingStatement | null> {
  const card = (await cardsWithAccounts(userId)).find((c) => c.accountId === cardId);
  if (!card) return null;
  const A = userAccountsSql(userId);
  const purchases = await upcomingPurchases(A, cardId);
  const seen = await one<{ excluded: number }>(`SELECT a.excluded FROM ${A} a WHERE a.id = ?`, [cardId]);
  return {
    card: { id: cardId, name: card.name, counted: !seen?.excluded },
    date: card.outstanding.debitDate,
    amount: card.outstanding.amount,
    holds: await memberHolds(userId, cardId),
    count: purchases.length,
    from: purchases[0]?.bought ?? null,
    to: purchases.at(-1)?.bought ?? null,
    account: card.debitAccountId && card.debitAccountName ? { id: card.debitAccountId, name: card.debitAccountName } : null,
    categories: await purchaseCategories(purchases.map((p) => p.id)),
    basis: await dateBasis(),
  };
}

/**
 * Prélèvements à venir des cartes à débit différé, chacun sur le compte qui a reçu le dernier relevé de cette carte.
 * Sans relevé passé pour désigner le compte, l'encours n'est pas compté : mieux vaut une prévision qui ne dit rien
 * qu'une prévision sur le mauvais compte.
 */
async function cardDebits(A: string, today: string, horizon: number): Promise<{ accountId: string; movement: Movement }[]> {
  const mine = new Set((await q<{ id: string }>(`SELECT a.id FROM ${A} a WHERE a.kind = 'carte'`)).map((r) => r.id));
  const cards = (await deferredCards()).filter((c) => mine.has(c.accountId) && c.outstanding.amount < 0 && c.outstanding.debitDate && c.outstanding.debitDate >= today && c.outstanding.debitDate <= addDays(today, horizon));
  if (!cards.length) return [];
  const targets = await cardDebitAccounts(A, today, cards);
  return cards
    .filter((c) => targets.has(c.accountId))
    .map((c) => ({ accountId: targets.get(c.accountId)!, movement: { date: c.outstanding.debitDate!, amount: c.outstanding.amount, name: t("Relevé de la carte {nom}", { nom: cardName(c.name) }), source: "carte" as const, count: c.outstanding.count } }));
}
