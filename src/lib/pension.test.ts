import { describe, expect, it } from "vitest";
import {
  PENSION_SCALES,
  adjustmentOf,
  adjustmentText,
  anticipation,
  birthFromFacts,
  birthOf,
  careerByYear,
  estimateLines,
  estimateStale,
  estimateOf,
  generationOf,
  lastSalary,
  pensionAges,
  pensionAt,
  pensionCase,
  pensionLines,
  pointsFromFacts,
  scenarioEstimate,
  type CareerYear,
  type PensionCase,
  type PensionPlan,
  type PensionScales,
} from "./pension.ts";

/** Des barèmes sans plafond ni revalorisation en jeu : le calcul seul. */
const FLAT: PensionScales = { ...PENSION_SCALES, revaluations: {}, ceilings: { 2026: 1_000_000 } };
/** Une carrière au même revenu chaque année. */
const flatCareer = (from: number, to: number, income: number): CareerYear[] => Array.from({ length: to - from + 1 }, (_, i) => ({ year: from + i, income, quarters: 4, points: 0 }));
/** Plus de travail à venir : seul compte ce qui est déjà acquis. */
const stopped = (salary = 0): PensionPlan => ({ salary, growth: 0, ceilingGrowth: 0, stopAge: 50 });
const working = (salary: number, o: Partial<PensionPlan> = {}): PensionPlan => ({ salary, growth: 0, ceilingGrowth: 0, stopAge: null, ...o });

describe("barèmes", () => {
  // Une année qui manque ne lève rien : le calcul prend le dernier plafond, ou un coefficient de 1, et rend un chiffre
  // faux sans un mot. C'est donc la table elle-même qui est contrôlée, à chaque mise à jour annuelle.
  it("portent chaque année, sans trou ni faute de frappe", () => {
    const s = PENSION_SCALES;
    for (let y = s.cappedSince; y <= s.year; y++) {
      expect(s.ceilings[y], `plafond de ${y}`).toBeGreaterThan(0);
      if (y > s.cappedSince) expect(s.ceilings[y], `plafond de ${y}`).toBeGreaterThanOrEqual(s.ceilings[y - 1]);
    }
    const first = Math.min(...Object.keys(s.revaluations).map(Number));
    for (let y = first; y < s.year; y++) {
      expect(s.revaluations[y], `coefficient de ${y}`).toBeGreaterThanOrEqual(1);
      if (y > first) expect(s.revaluations[y], `coefficient de ${y}`).toBeLessThanOrEqual(s.revaluations[y - 1]);
    }
    // L'année des barèmes et celles qui suivent sont déjà dans les euros du résultat.
    expect(s.revaluations[s.year]).toBeUndefined();
  });

  it("rangent les générations dans l'ordre, l'âge légal et la durée requise ne reculant jamais", () => {
    const g = PENSION_SCALES.generations;
    for (let i = 1; i < g.length; i++) {
      expect(g[i].from > g[i - 1].from, g[i].from).toBe(true);
      expect(g[i].legal, g[i].from).toBeGreaterThanOrEqual(g[i - 1].legal);
      expect(g[i].required, g[i].from).toBeGreaterThanOrEqual(g[i - 1].required);
    }
  });
});

describe("âge légal et durée requise", () => {
  it("suit la date de naissance, au mois près", () => {
    const of = (year: number, month: number) => {
      const g = generationOf({ year, month })!;
      return [g.legal / 12, g.required];
    };
    expect(of(1960, 5)).toEqual([62, 167]);
    expect(of(1961, 8)).toEqual([62, 168]);
    expect(of(1961, 9)).toEqual([62.25, 169]);
    expect(of(1962, 12)).toEqual([62.5, 169]);
    expect(of(1965, 3)).toEqual([62.75, 170]);
    expect(of(1965, 4)).toEqual([63, 171]);
    expect(of(1968, 6)).toEqual([63.75, 172]);
    expect(of(1969, 1)).toEqual([64, 172]);
    expect(of(1995, 7)).toEqual([64, 172]);
  });

  it("ne dit rien d'une naissance d'avant les barèmes", () => {
    expect(generationOf({ year: 1957, month: 12 })).toBeNull();
    expect(pensionAges({ year: 1957, month: 12 })).toEqual([]);
  });

  it("propose l'âge légal, puis chaque anniversaire jusqu'à 70 ans", () => {
    expect(pensionAges({ year: 1980, month: 3 })).toEqual([64, 65, 66, 67, 68, 69, 70]);
    expect(pensionAges({ year: 1964, month: 2 })).toEqual([62.75, 63, 64, 65, 66, 67, 68, 69, 70]);
  });
});

describe("retraite de base", () => {
  // Les trois exemples de la fiche de service-public (F21552) : né en 1964, salaire annuel moyen de 38 400 €.
  const born1964 = (quarters: number): PensionCase => ({ birth: { year: 1964, month: 3 }, years: flatCareer(1990, 2020, 38_400), quarters, points: 0, through: 2025 });

  it("donne le taux plein à qui a sa durée", () => {
    const l = pensionAt(born1964(170), stopped(), 67, FLAT)!;
    expect(l.base).toBe(1600);
    expect(l.average).toBe(38_400);
    expect(l.adjustment).toEqual({ kind: "plein", quarters: 0 });
  });

  it("rapporte la durée à la durée requise, au taux plein de 67 ans", () => {
    const l = pensionAt(born1964(158), stopped(), 67, FLAT)!;
    expect(l.base).toBe(1487.06);
    expect(l.rate).toBe(0.5);
    expect(l.adjustment.kind).toBe("plein");
  });

  it("retire au taux les trimestres qui manquent — jusqu'à l'âge du taux plein, pas jusqu'à la durée requise", () => {
    const l = pensionAt(born1964(158), stopped(), 65, FLAT)!;
    expect(l.adjustment).toEqual({ kind: "decote", quarters: 8 });
    expect(l.rate).toBeCloseTo(0.45, 10);
    expect(l.base).toBe(1338.35);
  });

  it("retient la durée manquante quand elle est la plus courte", () => {
    // 168 trimestres pour 170 requis, à 63 ans : deux trimestres manquent, et non les seize qui séparent de 67 ans.
    const l = pensionAt(born1964(168), stopped(), 63, FLAT)!;
    expect(l.adjustment).toEqual({ kind: "decote", quarters: 2 });
    expect(l.base).toBe(Math.round(((38_400 * (0.5 - 2 * 0.00625) * 168) / 170 / 12) * 100) / 100);
  });

  it("compte les trimestres qui séparent du taux plein, vingt au plus", () => {
    const young: PensionCase = { birth: { year: 1960, month: 3 }, years: flatCareer(1990, 2020, 30_000), quarters: 100, points: 0, through: 2025 };
    // 62 ans est passé pour cette naissance : le premier départ possible est celui d'aujourd'hui.
    expect(pensionAt(young, stopped(), 62, FLAT)).toBeNull();
    const l = pensionAt({ ...young, birth: { year: 1964, month: 6 }, through: 2025 }, stopped(), 62.75, FLAT)!;
    expect(l.adjustment).toEqual({ kind: "decote", quarters: 17 });
    expect(anticipation(25)).toBe(anticipation(20));
  });

  it("majore une durée incomplète pour chaque trimestre passé après l'âge du taux plein", () => {
    const c: PensionCase = { birth: { year: 1970, month: 1 }, years: flatCareer(1995, 2020, 30_000), quarters: 115, points: 0, through: 2025 };
    const at = (age: number) => pensionAt(c, stopped(), age, FLAT)!;
    expect([at(67).quarters, at(68).quarters, at(69).quarters, at(70).quarters]).toEqual([115, 127, 138, 150]);
    expect(at(69).base).toBe(Math.round(((30_000 * 0.5 * 138) / 172 / 12) * 100) / 100);
    expect(at(70).adjustment.kind).toBe("plein");
    // La durée majorée ne dépasse pas la durée requise.
    expect(pensionAt({ ...c, quarters: 165 }, stopped(), 70, FLAT)!.quarters).toBe(172);
  });

  it("ajoute une surcote pour les trimestres travaillés après l'âge légal, au-delà de la durée requise", () => {
    // Né en janvier 1970 : l'âge légal tombe en janvier 2034, la pension peut partir le 1er février.
    const c: PensionCase = { birth: { year: 1970, month: 1 }, years: flatCareer(1995, 2025, 30_000), quarters: 160, points: 0, through: 2025 };
    const legal = pensionAt(c, working(30_000), 64, FLAT)!;
    expect(legal.quarters).toBe(192);
    expect(legal.adjustment.kind).toBe("plein");
    expect(legal.base).toBe(1250);
    // Un an de plus : trois trimestres civils entiers après l'âge légal (le premier de 2034 a commencé avant).
    const later = pensionAt(c, working(30_000), 65, FLAT)!;
    expect(later.adjustment).toEqual({ kind: "surcote", quarters: 3 });
    expect(later.base).toBe(1296.88);
  });

  it("ne compte pas de surcote pour des années sans travail", () => {
    const c: PensionCase = { birth: { year: 1970, month: 1 }, years: flatCareer(1995, 2025, 30_000), quarters: 180, points: 0, through: 2025 };
    expect(pensionAt(c, stopped(), 66, FLAT)!.adjustment.kind).toBe("plein");
  });

  it("plafonne et revalorise les salaires, et n'en garde que les vingt-cinq meilleurs", () => {
    const years: CareerYear[] = [
      { year: 2004, income: 40_000, quarters: 4, points: 0 },
      { year: 2005, income: 40_000, quarters: 4, points: 0 },
      { year: 2010, income: 20_000, quarters: 4, points: 0 },
    ];
    const c: PensionCase = { birth: { year: 1970, month: 1 }, years, quarters: 172, points: 0, through: 2025 };
    // 2004 : pas de plafond à appliquer, le relevé le porte déjà ; 2005 : plafonné à 30 192 € ; puis revalorisés.
    expect(pensionAt(c, stopped(), 67)!.average).toBe(Math.round(((40_000 * 1.374 + 30_192 * 1.348 + 20_000 * 1.267) / 3) * 100) / 100);
    const many: PensionCase = { ...c, years: Array.from({ length: 30 }, (_, i) => ({ year: 1975 + i, income: (i + 1) * 1000, quarters: 4, points: 0 })) };
    const kept = Array.from({ length: 30 }, (_, i) => (i + 1) * 1000)
      .sort((a, b) => b - a)
      .slice(0, 25);
    expect(pensionAt(many, stopped(), 67, FLAT)!.average).toBe(kept.reduce((s, v) => s + v, 0) / 25);
  });

  it("ne dépasse pas la moitié du plafond de l'année du départ", () => {
    // Né en mars 1959 : 67 ans en mars 2026, départ le 1er avril 2026.
    const c: PensionCase = { birth: { year: 1959, month: 3 }, years: [{ year: 1990, income: 60_000, quarters: 4, points: 0 }], quarters: 167, points: 0, through: 2025 };
    expect(pensionAt(c, stopped(), 67)!.base).toBe(2002.5);
  });

  it("laisse hors du salaire moyen l'année du départ", () => {
    // Né en janvier 1960 : départ à 67 ans le 1er février 2027 — 2026 compte, le mois de 2027 non.
    const c: PensionCase = { birth: { year: 1960, month: 1 }, years: [{ year: 2025, income: 20_000, quarters: 4, points: 0 }], quarters: 167, points: 0, through: 2025 };
    expect(pensionAt(c, working(40_000), 67, FLAT)!.average).toBe(30_000);
  });

  it("suit l'évolution du salaire et celle du plafond, au-delà des prix", () => {
    // Né en janvier 1962 : départ à 67 ans le 1er février 2029 — 2026, 2027 et 2028 comptent.
    const c: PensionCase = { birth: { year: 1962, month: 1 }, years: [], quarters: 169, points: 0, through: 2025 };
    const flat = pensionAt(c, working(100_000), 67)!;
    expect(flat.average).toBe(48_060);
    const rising = pensionAt(c, working(100_000, { ceilingGrowth: 0.01 }), 67)!;
    expect(rising.average).toBe(Math.round(((48_060 * (1 + 1.01 + 1.01 ** 2)) / 3) * 100) / 100);
    const under = pensionAt(c, working(30_000, { growth: 0.02 }), 67)!;
    expect(under.average).toBe(Math.round(((30_000 * (1 + 1.02 + 1.02 ** 2)) / 3) * 100) / 100);
  });
});

describe("trimestres à venir", () => {
  it("compte quatre trimestres par année travaillée, et les trimestres civils écoulés l'année du départ", () => {
    // Né en juin 1970 : départ à 64 ans le 1er juillet 2034 — huit années pleines, puis deux trimestres.
    const c: PensionCase = { birth: { year: 1970, month: 6 }, years: [], quarters: 100, points: 0, through: 2025 };
    expect(pensionAt(c, working(30_000), 64, FLAT)!.quarters).toBe(100 + 8 * 4 + 2);
    expect(pensionAt(c, working(30_000), 65, FLAT)!.quarters).toBe(100 + 9 * 4 + 2);
  });

  it("valide les trimestres d'après le revenu de l'année", () => {
    const c: PensionCase = { birth: { year: 1970, month: 6 }, years: [], quarters: 100, points: 0, through: 2025 };
    // 4 000 € par an : deux trimestres par année, deux fois 1 803 €.
    expect(pensionAt(c, working(4_000), 64, FLAT)!.quarters).toBe(100 + 8 * 2 + 1);
  });

  it("s'arrête avec l'activité — l'année de l'arrêt valide ce que son revenu permet", () => {
    // Arrêt à 60 ans : fin juin 2030. Quatre années pleines, puis six mois de salaire qui valident quatre trimestres.
    const c: PensionCase = { birth: { year: 1970, month: 6 }, years: [], quarters: 100, points: 0, through: 2025 };
    const l = pensionAt(c, working(30_000, { stopAge: 60 }), 64, FLAT)!;
    expect(l.quarters).toBe(100 + 4 * 4 + 4);
    expect(pensionAt(c, working(30_000, { stopAge: 60 }), 66, FLAT)!.quarters).toBe(l.quarters);
  });

  it("ne sait rien d'un départ avant l'âge légal, ni d'un départ déjà passé", () => {
    const c: PensionCase = { birth: { year: 1970, month: 6 }, years: [], quarters: 100, points: 0, through: 2025 };
    expect(pensionAt(c, working(30_000), 63)).toBeNull();
    expect(pensionAt({ ...c, birth: { year: 1958, month: 2 } }, working(30_000), 64)).toBeNull();
    expect(pensionLines({ ...c, birth: { year: 1950, month: 2 } }, working(30_000))).toEqual([]);
  });
});

describe("complémentaire", () => {
  // Né en décembre 1959 : départ à 67 ans le 1er janvier 2027 — l'année 2026 entière, rien en 2027.
  const c: PensionCase = { birth: { year: 1959, month: 12 }, years: [], quarters: 167, points: 1000, through: 2025 };
  const { value, cost } = PENSION_SCALES.points;

  it("acquiert des points sous le plafond, puis au-delà à un autre taux", () => {
    const under = pensionAt(c, working(30_000), 67)!;
    expect(under.points).toBe(Math.round((1000 + (0.062 * 30_000) / cost) * 100) / 100);
    const over = pensionAt(c, working(60_000), 67)!;
    const points = 1000 + (0.062 * 48_060 + 0.17 * (60_000 - 48_060)) / cost;
    expect(over.points).toBe(Math.round(points * 100) / 100);
    expect(over.complementary).toBe(Math.round(((points * value) / 12) * 100) / 100);
    expect(over.gross).toBe(Math.round((over.base + over.complementary) * 100) / 100);
  });

  it("ne compte plus de points au-delà de huit plafonds", () => {
    const top = pensionAt(c, working(1_000_000), 67)!;
    expect(top.points).toBe(Math.round((1000 + (0.062 * 48_060 + 0.17 * 7 * 48_060) / cost) * 100) / 100);
  });

  it("applique le coefficient des trimestres manquants", () => {
    expect([0, 4, 8, 12, 16, 20].map((n) => Math.round(anticipation(n) * 100) / 100)).toEqual([1, 0.96, 0.92, 0.88, 0.83, 0.78]);
    // Né en 1970, 100 trimestres, départ à 64 ans sans plus travailler : douze trimestres avant 67 ans.
    const early: PensionCase = { birth: { year: 1970, month: 6 }, years: [], quarters: 100, points: 1200, through: 2025 };
    expect(pensionAt(early, stopped(), 64)!.complementary).toBe(Math.round(((1200 * value * 0.88) / 12) * 100) / 100);
    expect(pensionAt(early, stopped(), 67)!.complementary).toBe(Math.round(((1200 * value) / 12) * 100) / 100);
  });
});

describe("ce dont part une estimation", () => {
  const facts = [
    { fact_key: "trimestres_enregistres", label: "Trimestres enregistrés au 14/09/2026", value: "88", as_of: "2026-09-14" },
    { fact_key: "age_legal", label: "Âge légal de départ", value: "64 ans" },
    { fact_key: "depart_au_plus_tot", label: "Date de départ au plus tôt", value: "2046-04-01" },
    { fact_key: "valeur", label: "Valeur du point Agirc-Arrco", value: "1,4587" },
    { fact_key: "autres", label: "Points d'un autre régime complémentaire", value: "12" },
    { fact_key: "points", label: "Points Agirc-Arrco acquis", value: "2 345,67" },
  ];

  it("range la carrière année par année", () => {
    const years = careerByYear([
      { period: "2010-2013", start_year: 2010, end_year: 2013, income: 24_000, quarters: 16, points: 400 },
      { period: "2013", income: "6000.00", quarters: 1, points: null },
      { period: "Stage", income: 900, quarters: 0, points: 0 },
    ]);
    expect(years.map((y) => y.year)).toEqual([2010, 2011, 2012, 2013]);
    expect(years[0]).toEqual({ year: 2010, income: 24_000, quarters: 4, points: 100 });
    expect(years[3]).toEqual({ year: 2013, income: 30_000, quarters: 5, points: 100 });
  });

  it("lit la naissance dans l'âge légal et le jour du départ au plus tôt", () => {
    expect(birthFromFacts(facts)).toEqual({ year: 1982, month: 3 });
    expect(birthFromFacts(facts.slice(0, 2))).toBeNull();
    expect(birthOf("1982-03")).toEqual({ year: 1982, month: 3 });
    expect(birthOf("1982-13")).toBeNull();
    expect(birthOf("mars 1982")).toBeNull();
  });

  it("ne prend pour total des points que celui de l'Agirc-Arrco", () => {
    expect(pointsFromFacts(facts)).toBe(2345.67);
    expect(pointsFromFacts(facts.slice(0, 5))).toBeNull();
  });

  it("part des trimestres du relevé, complétés par les années de carrière qui le suivent", () => {
    const career = [
      { period: "2024", start_year: 2024, end_year: 2024, income: 31_000, quarters: 4, points: 90 },
      { period: "2025", start_year: 2025, end_year: 2025, income: 32_000, quarters: 4, points: 95 },
      { period: "2026", start_year: 2026, end_year: 2026, income: 33_000, quarters: 4, points: 97 },
    ];
    // Un relevé de septembre 2026 compte jusqu'à la fin de 2025 : l'année 2026 de la carrière s'y ajoute.
    const c = pensionCase({ career, facts }, { year: 1982, month: 3 });
    expect([c.quarters, c.through, c.points]).toEqual([92, 2026, 2345.67]);
    expect(lastSalary(c)).toBe(33_000);
    // Un relevé arrêté au 31 décembre compte cette année-là.
    const closed = pensionCase({ career, facts: [{ fact_key: "t", label: "Trimestres enregistrés au 31/12/2026", value: "92" }] }, { year: 1982, month: 3 });
    expect([closed.quarters, closed.through]).toEqual([92, 2026]);
    // Sans relevé : la carrière seule ; sans rien, l'année d'avant les barèmes.
    const bare = pensionCase({ career, facts: [] }, { year: 1982, month: 3 });
    expect([bare.quarters, bare.through, bare.points]).toEqual([12, 2026, 282]);
    expect(pensionCase({ career: [], facts: [] }, { year: 1982, month: 3 }).through).toBe(PENSION_SCALES.year - 1);
    // Les points qu'on donne l'emportent.
    expect(pensionCase({ career, facts }, { year: 1982, month: 3 }, { points: 3000 }).points).toBe(3000);
  });
});

describe("ce qu'une estimation garde", () => {
  const estimate = { birth: "1982-03", salary: 42_000, growth: 1, ceilingGrowth: 1, stopAge: null, points: null, scales: 2026 };

  it("relit ses hypothèses, et rien d'une ligne qui n'en porte pas", () => {
    expect(estimateOf(JSON.stringify(estimate))).toEqual(estimate);
    expect(estimateOf(JSON.stringify({ ...estimate, stopAge: 58, points: 1500 }))).toMatchObject({ stopAge: 58, points: 1500 });
    for (const bad of [null, "", "{", "[]", JSON.stringify({ ...estimate, birth: "1982" }), JSON.stringify({ ...estimate, salary: "42000" })]) expect(estimateOf(bad)).toBeNull();
  });

  it("prend pour un scénario les hypothèses de sa ligne estimée la plus récente", () => {
    const rows = [
      { simulated_on: "2026-10-01", estimate: JSON.stringify(estimate) },
      { simulated_on: "2026-12-01", estimate: JSON.stringify({ ...estimate, salary: 45_000 }) },
      { simulated_on: "2026-12-05", estimate: null },
    ];
    expect(scenarioEstimate(rows)?.salary).toBe(45_000);
    expect(scenarioEstimate([{ simulated_on: "2026-12-05", estimate: null }])).toBeNull();
  });

  it("donne une ligne par âge de départ, d'après la carrière et les hypothèses", () => {
    const career = [{ period: "2000-2025", start_year: 2000, end_year: 2025, income: 36_000, quarters: 104, points: 2600 }];
    const lines = estimateLines({ career, facts: [] }, estimate);
    expect(lines.map((l) => l.age)).toEqual([64, 65, 66, 67, 68, 69, 70]);
    expect(lines.every((l) => l.gross === Math.round((l.base + l.complementary) * 100) / 100)).toBe(true);
    // Chaque année de plus rapporte davantage.
    for (let i = 1; i < lines.length; i++) expect(lines[i].gross).toBeGreaterThan(lines[i - 1].gross);
    // Cesser de travailler plus tôt rapporte moins, à tout âge.
    const early = estimateLines({ career, facts: [] }, { ...estimate, stopAge: 55 });
    for (let i = 0; i < lines.length; i++) expect(early[i].gross).toBeLessThan(lines[i].gross);
    expect(estimateLines({ career, facts: [] }, { ...estimate, birth: "?" })).toEqual([]);
  });

  it("dit qu'un scénario est à recalculer quand sa carrière ou ses barèmes ont changé, pas avant", () => {
    const career = [{ period: "2000-2025", start_year: 2000, end_year: 2025, income: 36_000, quarters: 104, points: 2600 }];
    const kept = estimateLines({ career, facts: [] }, estimate).map((l) => ({ estimate: JSON.stringify(estimate), simulated_on: "2026-12-01", age: l.age, gross_monthly: String(l.gross) }));
    expect(estimateStale(kept, { career, facts: [] })).toBe(false);
    // Une année de carrière corrigée, un barème revu : les lignes gardées ne sont plus celles du calcul.
    expect(estimateStale(kept, { career: [{ ...career[0], income: 39_000 }], facts: [] })).toBe(true);
    expect(estimateStale(kept, { career, facts: [] }, { ...PENSION_SCALES, points: { ...PENSION_SCALES.points, value: 1.5 } })).toBe(true);
    // Une ligne corrigée à la main n'est plus une estimation : elle ne fait rien dire.
    expect(estimateStale([...kept, { estimate: null, simulated_on: "2026-12-02", age: 62, gross_monthly: 1 }], { career, facts: [] })).toBe(false);
    // Un âge que le calcul ne rend plus : à recalculer.
    expect(estimateStale([{ ...kept[0], age: 71 }], { career, facts: [] })).toBe(true);
    expect(estimateStale([{ estimate: null, age: 64, gross_monthly: 1500 }], { career, facts: [] })).toBe(false);
  });

  it("écrit la décote ou la surcote d'une ligne, et la relit", () => {
    for (const a of [
      { kind: "decote", quarters: 1 },
      { kind: "decote", quarters: 12 },
      { kind: "surcote", quarters: 1 },
      { kind: "surcote", quarters: 7 },
      { kind: "plein", quarters: 0 },
    ] as const)
      expect(adjustmentOf(adjustmentText(a))).toEqual(a);
    expect(adjustmentText({ kind: "decote", quarters: 12 })).toBe("Décote : 12 trimestres manquants");
    expect(adjustmentText({ kind: "surcote", quarters: 1 })).toBe("Surcote : 1 trimestre");
    // Ce qu'un document a écrit autrement reste tel quel.
    expect(adjustmentOf("décote 7,5 % base")).toBeNull();
    expect(adjustmentOf(null)).toBeNull();
  });
});
