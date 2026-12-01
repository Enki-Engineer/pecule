import { tn } from "./i18n.ts";

export type ScheduleRow = {
  rang: number;
  date: string; // YYYY-MM-DD
  payment: number;
  principal: number;
  interest: number;
  insurance: number;
  deferred_interest: number;
  remaining: number;
};

export type LoanSummary = {
  remaining: number;
  repaidPrincipal: number;
  progress: number; // 0..1
  totalInterest: number;
  totalInsurance: number;
  totalCost: number;
  paidInterest: number;
  nextPayment: ScheduleRow | null;
  lastPayment: ScheduleRow | null;
  remainingPayments: number;
  currentMonthly: number | null;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Résume un échéancier à une date donnée : le capital restant dû est celui de la
 * dernière échéance passée (le tableau de la banque fait foi, pas un recalcul).
 */
export function summarizeLoan(schedule: ScheduleRow[], base: number, today: string): LoanSummary {
  const rows = [...schedule].sort((a, b) => a.rang - b.rang);
  const past = rows.filter((r) => r.date <= today);
  const future = rows.filter((r) => r.date > today);
  const last = past.at(-1) ?? null;
  const remaining = last ? last.remaining : base;
  const sum = (list: ScheduleRow[], key: keyof ScheduleRow) => round2(list.reduce((s, r) => s + Number(r[key]), 0));
  const totalInterest = sum(rows, "interest");
  const totalInsurance = sum(rows, "insurance");
  const nextPayment = future[0] ?? null;
  return {
    remaining,
    repaidPrincipal: round2(base - remaining),
    progress: base > 0 ? Math.min(1, Math.max(0, (base - remaining) / base)) : 0,
    totalInterest,
    totalInsurance,
    totalCost: round2(totalInterest + totalInsurance),
    paidInterest: sum(past, "interest"),
    nextPayment,
    lastPayment: last,
    remainingPayments: future.filter((r) => r.payment > 0).length,
    currentMonthly: nextPayment ? nextPayment.payment : null,
  };
}

/** « 25 ans 2 mois » à partir d'un nombre de mois ; un compte rond ne dit que ce qui compte (« 25 ans », « 8 mois »). */
export function formatDuration(months: number): string {
  const y = Math.floor(months / 12);
  const m = months % 12;
  // Deux morceaux traduits séparément : « 25 ans » et « 2 mois » (le mot « mois » ne varie pas en français).
  return [y > 0 ? tn("{n} an", "{n} ans", y) : "", m > 0 || y === 0 ? tn("{n} mois##durée", "{n} mois##durée", m) : ""].filter(Boolean).join(" ");
}

/** Nombre de mois entre deux dates YYYY-MM-DD (mois entamés non comptés). */
export function monthsBetween(start: string, end: string): number {
  const [ys, ms, ds] = start.split("-").map(Number);
  const [ye, me, de] = end.split("-").map(Number);
  return (ye - ys) * 12 + (me - ms) - (de < ds ? 1 : 0);
}

/** Jour décalé d'un nombre de mois ; un jour qui n'existe pas dans le mois d'arrivée (le 31, le 30 en février) devient son dernier jour. */
export function addMonths(day: string, months: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}

/** Ce qu'on sait d'un prêt quand on le saisit à la main. `rate` : taux nominal annuel en % ; `start` : jour de la première échéance ; `insurance` : assurance par mois. */
export type LoanTerms = { principal: number; rate: number; months: number; start: string; insurance?: number };

/** Bornes d'une saisie : au-delà, c'est une faute de frappe (un taux écrit sans virgule, une durée en années). */
export const LOAN_LIMITS = { months: 600, rate: 30 } as const;

/** Mensualité constante d'un prêt amortissable, hors assurance. */
export function monthlyPayment(principal: number, rate: number, months: number): number {
  if (!(principal > 0) || !(months >= 1)) return 0;
  const i = rate / 100 / 12;
  return round2(i > 0 ? (principal * i) / (1 - (1 + i) ** -months) : principal / months);
}

/**
 * Échéancier d'un prêt amortissable à mensualités constantes, calculé d'après le capital, le taux et la durée :
 * ce que Pécule écrit pour un crédit saisi à la main, faute du tableau de la banque. Chaque ligne tombe juste
 * (échéance = capital + intérêts + assurance) et la dernière solde le prêt, au centime. Le tableau de la banque
 * peut en différer de quelques euros (première échéance au prorata, arrondis, assurance sur le capital restant dû).
 */
export function buildSchedule({ principal, rate, months, start, insurance = 0 }: LoanTerms): ScheduleRow[] {
  const n = Math.floor(months);
  if (!(principal > 0) || !(n >= 1)) return [];
  const i = rate / 100 / 12;
  const payment = monthlyPayment(principal, rate, n);
  const rows: ScheduleRow[] = [];
  let remaining = round2(principal);
  for (let rang = 1; rang <= n; rang++) {
    const interest = round2(remaining * i);
    // La dernière échéance rembourse ce qui reste : c'est elle qui absorbe les arrondis.
    const capital = rang === n ? remaining : Math.min(remaining, round2(payment - interest));
    remaining = round2(remaining - capital);
    rows.push({ rang, date: addMonths(start, rang - 1), payment: round2(capital + interest + insurance), principal: capital, interest, insurance: round2(insurance), deferred_interest: 0, remaining });
  }
  return rows;
}
