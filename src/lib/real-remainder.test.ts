import { describe, expect, it } from "vitest";
import {
  askedMonths,
  balanceOf,
  barMonths,
  barScale,
  comparisons,
  covered,
  DEFAULT_REMAINDER,
  lastComplete,
  monthFlows,
  posteMeans,
  remainder,
  remainderChoice,
  tablePeriod,
  type RemainderData,
} from "./real-remainder.ts";
import { monthsEnding } from "./periods.ts";

/** Un foyer fictif : 2 000 de dépenses par mois, sauf les mois dits ; 3 000 de revenus réels, sauf les mois dits. */
function household(end: string, n: number, spending: Record<string, number> = {}, income: Record<string, number> = {}): RemainderData {
  const months = monthsEnding(end, n);
  return {
    postes: months.flatMap((month) => [
      { month, poste: "Logement", total: 1200 },
      { month, poste: "Alimentation", total: (spending[month] ?? 2000) - 1200 },
    ]),
    incomes: months.map((month) => ({ month, total: income[month] ?? 3000 })),
  };
}

const TODAY = "2026-12-21";
const OLD = "2020-01-01";

describe("le choix du membre", () => {
  it("part de douze mois et des revenus saisis", () => {
    expect(DEFAULT_REMAINDER).toEqual({ period: "12m", income: "saisis" });
    expect(remainderChoice(null)).toEqual(DEFAULT_REMAINDER);
    expect(remainderChoice("12m")).toEqual(DEFAULT_REMAINDER);
  });

  it("ne garde que ce qu'il reconnaît, champ par champ", () => {
    expect(remainderChoice({ period: "type", income: "reels" })).toEqual({ period: "type", income: "reels" });
    expect(remainderChoice({ period: "6m", income: "reels" })).toEqual({ period: "12m", income: "reels" });
    expect(remainderChoice({ period: "3m", income: 1 })).toEqual({ period: "3m", income: "saisis" });
    expect(remainderChoice({ income: "reels" }, { period: "annee", income: "saisis" })).toEqual({ period: "annee", income: "reels" });
  });
});

describe("les mois d'une période", () => {
  it("s'arrêtent au dernier mois complet", () => {
    expect(lastComplete(TODAY)).toBe("2026-11");
    expect(lastComplete("2027-01-01")).toBe("2026-12");
    expect(askedMonths("3m", TODAY)).toEqual(["2026-09", "2026-10", "2026-11"]);
    expect(askedMonths("12m", TODAY)).toEqual(monthsEnding("2026-11", 12));
    expect(askedMonths("type", TODAY)).toEqual(monthsEnding("2026-11", 12));
  });

  it("l'année en cours va de janvier au dernier mois complet, et en janvier c'est l'année qui vient de finir", () => {
    expect(askedMonths("annee", TODAY)).toEqual(monthsEnding("2026-11", 11));
    expect(askedMonths("annee", "2026-02-10")).toEqual(["2026-01"]);
    expect(askedMonths("annee", "2027-01-15")).toEqual(monthsEnding("2026-12", 12));
  });

  it("un mois compte si l'historique commence dans ses premiers jours, ou avant", () => {
    expect(covered("2026-10", "2026-10-01")).toBe(true);
    expect(covered("2026-10", "2026-10-05")).toBe(true);
    expect(covered("2026-10", "2026-10-06")).toBe(false);
    expect(covered("2026-10", "2026-09-17")).toBe(true);
    expect(covered("2026-10", null)).toBe(false);
  });
});

describe("le reste réel", () => {
  it("retranche des revenus saisis la moyenne des dépenses de la période", () => {
    const data = household("2026-11", 24, { "2026-10": 5000 });
    expect(remainder(data, 2500, { period: "3m", income: "saisis" }, TODAY, OLD)).toMatchObject({ asked: 3, income: 2500, spending: 3000, remaining: -500 });
    expect(remainder(data, 2500, { period: "12m", income: "saisis" }, TODAY, OLD)).toMatchObject({ asked: 12, income: 2500, spending: 2250, remaining: 250 });
    expect(remainder(data, 2500, { period: "annee", income: "saisis" }, TODAY, OLD)).toMatchObject({ asked: 11, spending: 2272.73, remaining: 227.27 });
  });

  it("un mois exceptionnel ne déplace pas le mois type", () => {
    const calm = household("2026-11", 24);
    const stormy = household("2026-11", 24, { "2026-10": 9000 });
    const type = { period: "type", income: "saisis" } as const;
    expect(remainder(calm, 2500, type, TODAY, OLD).remaining).toBe(500);
    expect(remainder(stormy, 2500, type, TODAY, OLD)).toMatchObject({ asked: 12, spending: 2000, remaining: 500 });
  });

  it("avec les revenus réels, compare ce qui est entré à ce qui est sorti sur les mêmes mois", () => {
    const data = household("2026-11", 24, { "2026-10": 5000 }, { "2026-10": 6000 });
    expect(remainder(data, 2500, { period: "3m", income: "reels" }, TODAY, OLD)).toMatchObject({ income: 4000, spending: 3000, remaining: 1000 });
    expect(remainder(data, 2500, { period: "12m", income: "reels" }, TODAY, OLD)).toMatchObject({ income: 3250, spending: 2250, remaining: 1000 });
  });

  it("le mois type des revenus réels est le solde médian, pas la différence des médianes", () => {
    // Trois mois : +1 000, −2 000 (grosses dépenses sans rentrée), +3 000 (grosse rentrée sans dépense de plus).
    const data = household("2026-11", 3, { "2026-09": 2000, "2026-10": 5000, "2026-11": 2000 }, { "2026-09": 3000, "2026-10": 3000, "2026-11": 5000 });
    const r = remainder(data, 0, { period: "type", income: "reels" }, TODAY, "2026-09-01");
    expect(r.months).toEqual(["2026-09", "2026-10", "2026-11"]);
    expect(r).toMatchObject({ asked: 12, income: 3000, spending: 2000, remaining: 1000 });
    const skewed = household("2026-11", 3, { "2026-09": 1000, "2026-10": 5000, "2026-11": 3000 }, { "2026-09": 1000, "2026-10": 5000, "2026-11": 4000 });
    // Soldes : 0, 0, +1 000 — médiane 0 ; médianes des revenus et des dépenses : 4 000 et 3 000.
    expect(remainder(skewed, 0, { period: "type", income: "reels" }, TODAY, "2026-09-01")).toMatchObject({ income: 4000, spending: 3000, remaining: 0 });
  });

  it("ne compte que les mois que l'historique couvre", () => {
    const data = household("2026-11", 3, { "2026-09": 400 });
    // L'historique commence le 17 septembre : septembre n'est pas entier.
    const young = remainder(data, 2500, { period: "12m", income: "saisis" }, TODAY, "2026-09-17");
    expect(young.months).toEqual(["2026-10", "2026-11"]);
    expect(young).toMatchObject({ asked: 12, spending: 2000, remaining: 500, previous: null });
    expect(remainder(data, 2500, { period: "annee", income: "saisis" }, TODAY, "2026-09-17")).toMatchObject({ asked: 11, months: ["2026-10", "2026-11"] });
  });

  it("ne dit rien tant qu'aucun mois n'est couvert", () => {
    const none = { months: [], asked: 3, income: null, spending: null, remaining: null, previous: null };
    expect(remainder({ postes: [], incomes: [] }, 2500, { period: "3m", income: "saisis" }, TODAY, null)).toEqual(none);
    expect(remainder(household("2026-12", 1), 2500, { period: "3m", income: "saisis" }, TODAY, "2026-12-03")).toEqual(none);
  });

  it("un mois couvert sans opération compte pour zéro", () => {
    const data: RemainderData = { postes: [{ month: "2026-09", poste: "Logement", total: 900 }], incomes: [] };
    expect(remainder(data, 1000, { period: "3m", income: "saisis" }, TODAY, OLD)).toMatchObject({ spending: 300, remaining: 700 });
    expect(remainder(data, 1000, { period: "3m", income: "reels" }, TODAY, OLD)).toMatchObject({ income: 0, spending: 300, remaining: -300 });
  });

  it("compare aux mêmes mois un an plus tôt, si l'historique les couvre tous", () => {
    const data = household("2026-11", 24, { "2025-10": 2600, "2026-10": 5000 }, { "2025-11": 3600 });
    const saisis = remainder(data, 2500, { period: "3m", income: "saisis" }, TODAY, OLD);
    expect(saisis.previous).toEqual({ income: 2500, spending: 2200, remaining: 300 });
    expect(remainder(data, 2500, { period: "3m", income: "reels" }, TODAY, OLD).previous).toEqual({ income: 3200, spending: 2200, remaining: 1000 });
    // Douze mois : il en faut vingt-quatre.
    expect(remainder(data, 2500, { period: "12m", income: "saisis" }, TODAY, "2024-12-03").previous).toMatchObject({ spending: 2050 });
    expect(remainder(data, 2500, { period: "12m", income: "saisis" }, TODAY, "2024-12-06").previous).toBeNull();
    expect(remainder(data, 2500, { period: "3m", income: "saisis" }, TODAY, "2025-09-09").previous).toBeNull();
  });

  it("rend toutes les comparaisons d'un coup", () => {
    const data = household("2026-11", 24, { "2026-10": 5000 }, { "2026-10": 6000 });
    const all = comparisons(data, 2500, TODAY, OLD);
    expect(Object.keys(all)).toEqual(["3m", "12m", "annee", "type"]);
    expect(all["3m"].saisis.remaining).toBe(-500);
    expect(all["12m"].reels.remaining).toBe(1000);
    expect(all.type.saisis.remaining).toBe(500);
    expect(all.annee.saisis).toEqual(remainder(data, 2500, { period: "annee", income: "saisis" }, TODAY, OLD));
  });
});

describe("le tableau par poste", () => {
  it("fait la moyenne de chaque poste sur les mois comptés, du plus lourd au plus léger", () => {
    const data = household("2026-11", 12, { "2026-10": 5000 });
    expect(posteMeans(data.postes, ["2026-09", "2026-10", "2026-11"])).toEqual([
      { poste: "Alimentation", monthly: 1800 },
      { poste: "Logement", monthly: 1200 },
    ]);
    expect(posteMeans(data.postes, [])).toEqual([]);
  });

  it("laisse de côté un poste qui ne pèse rien, et garde celui qu'un remboursement rend négatif", () => {
    const postes = [
      { month: "2026-11", poste: "Santé", total: 40 },
      { month: "2026-10", poste: "Santé", total: -40 },
      { month: "2026-11", poste: "Transports", total: -30 },
    ];
    expect(posteMeans(postes, ["2026-10", "2026-11"])).toEqual([{ poste: "Transports", monthly: -15 }]);
  });

  it("sa somme est la dépense moyenne du reste réel, au centime près", () => {
    const postes = ["Logement", "Alimentation", "Santé"].flatMap((poste, i) => ["2026-09", "2026-10", "2026-11"].map((month, j) => ({ month, poste, total: 100 + i * 33.33 + j * 0.01 })));
    const r = remainder({ postes, incomes: [] }, 1000, { period: "3m", income: "saisis" }, TODAY, OLD);
    const table = posteMeans(postes, r.months);
    expect(r.spending).toBe(Math.round(table.reduce((s, p) => s + p.monthly, 0) * 100) / 100);
    expect(r.remaining).toBe(Math.round((1000 - r.spending!) * 100) / 100);
  });

  it("le mois type ne se découpe pas par poste : le tableau prend ses douze mois", () => {
    expect(tablePeriod("type")).toBe("12m");
    expect(tablePeriod("3m")).toBe("3m");
    expect(tablePeriod("annee")).toBe("annee");
  });
});

describe("les barres", () => {
  it("donnent les douze derniers mois complets que l'historique couvre", () => {
    const data = household("2026-11", 24, { "2026-10": 5000 }, { "2026-10": 6000 });
    const bars = barMonths(data, TODAY, OLD);
    expect(bars.map((b) => b.month)).toEqual(monthsEnding("2026-11", 12));
    expect(bars.at(-2)).toEqual({ month: "2026-10", income: 6000, spending: 5000 });
    expect(barMonths(data, TODAY, "2026-09-17").map((b) => b.month)).toEqual(["2026-10", "2026-11"]);
    expect(barMonths(data, TODAY, null)).toEqual([]);
  });

  it("le solde d'un mois suit les revenus choisis", () => {
    const flow = { month: "2026-10", income: 6000, spending: 5000 };
    expect(balanceOf(flow, 2500, "saisis")).toBe(-2500);
    expect(balanceOf(flow, 2500, "reels")).toBe(1000);
    expect(monthFlows({ postes: [], incomes: [] }, ["2026-10"])).toEqual([{ month: "2026-10", income: 0, spending: 0 }]);
  });

  it("l'échelle place le zéro entre ce qui reste et ce qui manque", () => {
    expect(barScale([300, -100])).toEqual({ zero: 25, unit: 0.25 });
    expect(barScale([200, 400])).toEqual({ zero: 0, unit: 0.25 });
    expect(barScale([-200, -400])).toEqual({ zero: 100, unit: 0.25 });
    expect(barScale([])).toEqual({ zero: 0, unit: 0 });
    expect(barScale([0, 0])).toEqual({ zero: 0, unit: 0 });
    // Le trait du chiffre retenu tient dans le graphique.
    expect(barScale([100], -100)).toEqual({ zero: 50, unit: 0.5 });
  });
});
