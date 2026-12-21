/*
 * « Reste réel » de l'écran Budget : ce qu'il reste par mois une fois retranché ce que le foyer dépense vraiment —
 * et avec quoi on se compare. Calculé sur les trois derniers mois seulement, le chiffre changeait de signe d'un mois
 * à l'autre : un seul gros paiement y pesait pour un tiers, et ce qui ne tombe qu'une fois par an (une taxe, une
 * régularisation) y comptait quatre fois trop le trimestre où il tombait. Et il retranchait des dépenses réelles de
 * revenus saisis, deux bases qui ne se comparent pas : un remboursement, une prime, une vente manquaient d'un côté
 * quand la dépense qu'ils avaient payée était comptée de l'autre (relevé le 21/12/2026 sur un vrai budget).
 *
 * Le membre choisit donc la période — trois mois, douze mois, l'année en cours, ou le « mois type », le mois médian
 * des douze derniers — et les revenus : ceux qu'il a saisis au budget, ou ceux qui sont vraiment entrés sur les
 * mêmes mois. Rien n'est écarté du calcul : une dépense exceptionnelle reste comptée, c'est la période qui la
 * pondère. Règles pures : le serveur calcule chaque comparaison d'après les mêmes lignes (`budget`,
 * src/server/situation.ts), l'écran, le tableau « Dépenses réelles par poste » et l'assistant lisent ces chiffres.
 */

import { addMonths, monthsEnding } from "./periods.ts";

/** Sur quoi le reste réel se calcule : trois mois, douze mois, l'année en cours, ou le mois médian des douze derniers. */
export const REMAINDER_PERIODS = ["3m", "12m", "annee", "type"] as const;
export type RemainderPeriod = (typeof REMAINDER_PERIODS)[number];

/** Les revenus dont on retranche les dépenses : ceux du budget, ou ceux qui sont entrés sur les mêmes mois. */
export const REMAINDER_INCOMES = ["saisis", "reels"] as const;
export type RemainderIncome = (typeof REMAINDER_INCOMES)[number];

export type RemainderChoice = { period: RemainderPeriod; income: RemainderIncome };

/** Tant que le membre n'a rien choisi : douze mois, où ce qui tombe une fois par an compte pour un douzième. */
export const DEFAULT_REMAINDER: RemainderChoice = { period: "12m", income: "saisis" };

const among = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === "string" && (list as readonly string[]).includes(v);

/** Le choix du membre, lu sans confiance : ce qui manque ou ne se reconnaît pas garde la valeur de `base`. */
export function remainderChoice(raw: unknown, base: RemainderChoice = DEFAULT_REMAINDER): RemainderChoice {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return { period: among(REMAINDER_PERIODS, o.period) ? o.period : base.period, income: among(REMAINDER_INCOMES, o.income) ? o.income : base.income };
}

/** Ce que le serveur lit : vingt-quatre mois complets, pour comparer douze mois aux douze d'avant. */
export const HISTORY_MONTHS = 24;
/** Les mois montrés un à un sous le chiffre. */
export const BAR_MONTHS = 12;
/**
 * Un mois est couvert par l'historique si la première opération connue est tombée dans ses premiers jours, ou
 * avant : une banque rend son historique à partir d'un jour quelconque, et le mois où il commence n'est pas entier.
 * Cinq jours : un premier du mois férié suivi d'une fin de semaine ne laisse aucune opération avant le 4.
 */
export const FIRST_DAYS = 5;

/** Dépenses nettes d'un poste pendant un mois (un remboursement classé en dépense vient en déduction). */
export type PosteRow = { month: string; poste: string; total: number };
/** Ce qui est entré pendant un mois. */
export type IncomeRow = { month: string; total: number };
export type RemainderData = { postes: PosteRow[]; incomes: IncomeRow[] };

/** Un mois de la vue du membre : ce qui y est entré, ce qui y a été dépensé. */
export type MonthFlow = { month: string; income: number; spending: number };

const r2 = (n: number) => Math.round(n * 100) / 100;
const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);
const mean = (xs: number[]) => sum(xs) / xs.length;
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

/** Le dernier mois complet : celui d'avant le mois en cours. */
export const lastComplete = (today: string): string => addMonths(today.slice(0, 7), -1);

/**
 * Les mois qu'une période demande, du plus ancien au plus récent. « annee » : les mois complets de l'année du
 * dernier mois complet — en janvier, l'année qui vient de finir, entière. Le mois type se cherche sur douze mois.
 */
export function askedMonths(period: RemainderPeriod, today: string): string[] {
  const last = lastComplete(today);
  if (period === "3m") return monthsEnding(last, 3);
  if (period === "annee") return monthsEnding(last, Number(last.slice(5, 7)));
  return monthsEnding(last, 12);
}

/** Ce mois est-il couvert par l'historique, qui commence au jour `first` ? Sans opération connue : aucun mois. */
export const covered = (month: string, first: string | null): boolean => first != null && first.slice(0, 10) <= `${month}-${String(FIRST_DAYS).padStart(2, "0")}`;

/** Les mois d'une liste, chacun avec ce qui y est entré et ce qui y a été dépensé (zéro pour un mois sans opération). */
export function monthFlows(data: RemainderData, months: string[]): MonthFlow[] {
  const income = new Map<string, number>();
  const spending = new Map<string, number>();
  for (const r of data.incomes) income.set(r.month, (income.get(r.month) ?? 0) + r.total);
  for (const r of data.postes) spending.set(r.month, (spending.get(r.month) ?? 0) + r.total);
  return months.map((month) => ({ month, income: r2(income.get(month) ?? 0), spending: r2(spending.get(month) ?? 0) }));
}

/**
 * Dépenses moyennes par mois de chaque poste sur ces mois, du plus lourd au plus léger : le tableau « Dépenses
 * réelles par poste ». Un poste qui ne pèse rien n'y figure pas.
 */
export function posteMeans(postes: PosteRow[], months: string[]): { poste: string; monthly: number }[] {
  if (!months.length) return [];
  const kept = new Set(months);
  const totals = new Map<string, number>();
  for (const r of postes) if (kept.has(r.month)) totals.set(r.poste, (totals.get(r.poste) ?? 0) + r.total);
  return [...totals]
    .map(([poste, total]) => ({ poste, monthly: r2(total / months.length) }))
    .filter((p) => p.monthly !== 0)
    .sort((a, b) => b.monthly - a.monthly || a.poste.localeCompare(b.poste));
}

/** Les mois dont le tableau par poste fait la moyenne : ceux de la période — le mois type ne se découpe pas par poste, ses douze mois. */
export const tablePeriod = (period: RemainderPeriod): Exclude<RemainderPeriod, "type"> => (period === "type" ? "12m" : period);

export type Amounts = { income: number; spending: number; remaining: number };

/**
 * Ce que disent ces mois. En moyenne : les revenus moins les dépenses, les dépenses étant la somme du tableau par
 * poste, au centime près. Pour le mois type : le solde médian des mois — avec des revenus réels, ce n'est pas la
 * différence des deux médianes, un mois de grosses rentrées étant souvent un mois de grosses dépenses.
 */
function over(data: RemainderData, declared: number, choice: RemainderChoice, months: string[]): Amounts {
  const flows = monthFlows(data, months);
  const incomes = flows.map((f) => (choice.income === "reels" ? f.income : declared));
  if (choice.period === "type") {
    return { income: r2(median(incomes)), spending: r2(median(flows.map((f) => f.spending))), remaining: r2(median(flows.map((f, i) => incomes[i] - f.spending))) };
  }
  const income = r2(mean(incomes));
  const spending = r2(sum(posteMeans(data.postes, months).map((p) => p.monthly)));
  return { income, spending, remaining: r2(income - spending) };
}

export type Compared = {
  /** Les mois comptés, du plus ancien au plus récent : ceux de la période que l'historique couvre. */
  months: string[];
  /** Combien de mois la période demandait. */
  asked: number;
  /** Par mois ; nuls tant que l'historique ne couvre aucun mois de la période. */
  income: number | null;
  spending: number | null;
  remaining: number | null;
  /** Les mêmes mois un an plus tôt, si l'historique les couvre tous. Les revenus saisis y sont ceux d'aujourd'hui. */
  previous: Amounts | null;
};

/** Le reste réel sous une comparaison : `declared`, les revenus saisis par mois ; `first`, le jour de la première opération connue. */
export function remainder(data: RemainderData, declared: number, choice: RemainderChoice, today: string, first: string | null): Compared {
  const asked = askedMonths(choice.period, today);
  const months = asked.filter((m) => covered(m, first));
  if (!months.length) return { months, asked: asked.length, income: null, spending: null, remaining: null, previous: null };
  const before = months.map((m) => addMonths(m, -12));
  return { months, asked: asked.length, ...over(data, declared, choice, months), previous: before.every((m) => covered(m, first)) ? over(data, declared, choice, before) : null };
}

export type Comparisons = Record<RemainderPeriod, Record<RemainderIncome, Compared>>;

/** Toutes les comparaisons d'un coup : l'écran change de l'une à l'autre sans rien redemander, l'assistant les lit toutes. */
export function comparisons(data: RemainderData, declared: number, today: string, first: string | null): Comparisons {
  const out = {} as Comparisons;
  for (const period of REMAINDER_PERIODS) {
    out[period] = {} as Record<RemainderIncome, Compared>;
    for (const income of REMAINDER_INCOMES) out[period][income] = remainder(data, declared, { period, income }, today, first);
  }
  return out;
}

/** Les douze derniers mois complets que l'historique couvre, du plus ancien au plus récent : une barre chacun. */
export const barMonths = (data: RemainderData, today: string, first: string | null): MonthFlow[] =>
  monthFlows(
    data,
    monthsEnding(lastComplete(today), BAR_MONTHS).filter((m) => covered(m, first)),
  );

/** Ce qu'un mois a laissé, ou ce qui lui a manqué : ses revenus — saisis, ou réels — moins ses dépenses. */
export const balanceOf = (flow: MonthFlow, declared: number, income: RemainderIncome): number => r2((income === "reels" ? flow.income : declared) - flow.spending);

/**
 * Échelle des barres : où passe le zéro, en centièmes de la hauteur depuis le bas, et ce que vaut une unité de
 * montant, en centièmes aussi. Le trait du chiffre retenu (`mark`) tient dans le graphique comme les barres.
 */
export function barScale(values: number[], mark: number | null = null): { zero: number; unit: number } {
  const all = mark == null ? values : [...values, mark];
  const top = Math.max(0, ...all);
  const bottom = Math.min(0, ...all);
  const span = top - bottom;
  if (!span) return { zero: 0, unit: 0 };
  return { zero: ((0 - bottom) / span) * 100, unit: 100 / span };
}
