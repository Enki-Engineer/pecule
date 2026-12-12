import { describe, expect, it } from "vitest";
import { OFFICIAL_SERIES, ageParts, chartMeasure, factAge, gapToOfficial, isScenario, labelStem, renamedLabel, retirementChart, retirementFact, retirementHeadline, sameAge, scenarioLabel, scenarioName, scenarioNames, scenarioNote, scenarioOf, seriesOf } from "./retirement.ts";

const facts = [
  { label: "Âge légal de départ", value: "64" },
  { label: "Date de départ au plus tôt", value: "2052-04-01" },
  { label: "Âge du taux plein automatique", value: "67" },
  { label: "Trimestres requis pour le taux plein", value: "172" },
  { label: "Trimestres enregistrés au 14/07/2026", value: "68" },
];

describe("retraite : ce que l'écran retrouve dans les faits", () => {
  it("lit ses chiffres clés par le début du libellé", () => {
    expect(retirementFact(facts, "quarters")).toBe("68");
    expect(retirementFact(facts, "required")).toBe("172");
    expect(retirementFact(facts, "legalAge")).toBe("64");
    expect(retirementFact(facts, "fullAge")).toBe("67");
    expect(retirementFact(facts, "earliest")).toBe("2052-04-01");
  });

  it("ne prend pas un fait voisin pour un autre", () => {
    expect(retirementFact([{ label: "Trimestres validés", value: "68" }], "quarters")).toBeNull();
    expect(retirementFact([], "fullAge")).toBeNull();
  });

  it("lit un âge comme le nombre seul que donne l'assistant, ou tel que l'écrit un relevé", () => {
    expect(factAge("64")).toBe(64);
    expect(factAge("64 ans")).toBe(64);
    expect(factAge("67 ans (taux plein automatique)")).toBe(67);
    expect(factAge("62 ans et 9 mois")).toBe(62.75);
    expect(factAge("63,5")).toBe(63.5);
    expect(factAge("63.42")).toBe(63.42);
    expect(factAge("62 Jahre und 6 Monate")).toBe(62.5);
    // Ni une date, ni un texte sans âge, ni rien.
    expect(factAge("2052-04-01")).toBeNull();
    expect(factAge("dès que possible")).toBeNull();
    expect(factAge(null)).toBeNull();
  });

  it("dit un âge en années et en mois, et reconnaît deux âges du même départ", () => {
    expect(ageParts(64)).toEqual({ years: 64, months: 0 });
    expect(ageParts(63.42)).toEqual({ years: 63, months: 5 });
    expect(ageParts(62.75)).toEqual({ years: 62, months: 9 });
    expect(ageParts(63.99)).toEqual({ years: 64, months: 0 });
    expect(sameAge(63.42, 63.4167)).toBe(true);
    expect(sameAge(64, 64.08)).toBe(false);
    expect(sameAge(64, null)).toBe(false);
  });
});

describe("retraite : estimation officielle, ou scénario", () => {
  it("tient pour officiel tout ce qui n'est pas une hypothèse du membre, d'où qu'il vienne", () => {
    expect(isScenario({ source: "scenario" })).toBe(true);
    expect(isScenario({ source: "info-retraite" })).toBe(false);
    // Ce qu'écrit la lecture d'un document déposé au coffre.
    expect(isScenario({ source: "import" })).toBe(false);
    expect(isScenario({})).toBe(false);
    expect(scenarioOf({ source: "import", label: "Départ à 64 ans", scenario: "Temps partiel" })).toBeNull();
  });

  it("donne à une ligne le nom de son scénario, ou le début de son libellé si elle n'en porte pas", () => {
    expect(scenarioOf({ source: "scenario", label: "Départ à 62 ans", scenario: "Temps partiel dès 58 ans" })).toBe("Temps partiel dès 58 ans");
    expect(scenarioOf({ source: "scenario", label: "Arrêt à 55 ans — départ à 64 ans (136 trimestres)" })).toBe("Arrêt à 55 ans");
    expect(scenarioOf({ source: "scenario", label: "Arrêt à 55 ans - départ à 67 ans", scenario: "  " })).toBe("Arrêt à 55 ans");
    // Sans tiret, le libellé entier : un mot composé n'est pas coupé.
    expect(scenarioOf({ source: "scenario", label: "Mi-temps dès 60 ans" })).toBe("Mi-temps dès 60 ans");
    expect(labelStem("Carrière complète — départ à 65 ans — taux plein")).toBe("Carrière complète");
    expect(scenarioName("  Temps   partiel \n dès 58 ans ")).toBe("Temps partiel dès 58 ans");
    expect(scenarioName("x".repeat(200))).toHaveLength(120);
    expect(scenarioName(null)).toBe("");
  });

  it("écrit le libellé d'une ligne de scénario, et le fait suivre quand le scénario change de nom", () => {
    const label = scenarioLabel("Temps partiel", "Départ à 62 ans");
    expect(label).toBe("Temps partiel — Départ à 62 ans");
    expect(labelStem(label)).toBe("Temps partiel");
    expect(renamedLabel(label, "Temps partiel", "Quatre cinquièmes")).toBe("Quatre cinquièmes — Départ à 62 ans");
    // Un nom qui porte lui-même un tiret reste entier.
    expect(renamedLabel("Temps partiel - 80 % — Départ à 62 ans", "Temps partiel - 80 %", "Quatre cinquièmes")).toBe("Quatre cinquièmes — Départ à 62 ans");
    // Un libellé qui ne commence pas par le nom d'avant ne change pas.
    expect(renamedLabel("Départ à 62 ans", "Temps partiel", "Quatre cinquièmes")).toBe("Départ à 62 ans");
    expect(renamedLabel("Temps partiel à 80 %", "Temps partiel", "Quatre cinquièmes")).toBe("Temps partiel à 80 %");
    expect(scenarioLabel("x".repeat(120), "y".repeat(80))).toHaveLength(160);
  });

  it("range les scénarios par leur nom et retrouve l'hypothèse de chacun", () => {
    const sims = [
      { source: "scenario", label: "a", scenario: "Temps partiel" },
      { source: "info-retraite", label: "Départ à 64 ans" },
      { source: "scenario", label: "Arrêt à 55 ans — départ à 64 ans" },
      { source: "scenario", label: "Arrêt à 55 ans — départ à 67 ans" },
    ];
    expect(scenarioNames(sims)).toEqual(["Arrêt à 55 ans", "Temps partiel"]);
    expect(scenarioNames([{ source: "info-retraite", label: "Départ à 64 ans" }])).toEqual([]);
    expect(scenarioNote([{ notes: null }, { notes: "  " }, { notes: " Salaire stable " }, { notes: "Autre" }])).toBe("Salaire stable");
    expect(scenarioNote([{}])).toBeNull();
  });
});

describe("retraite : le graphique", () => {
  const sims = [
    { source: "info-retraite", label: "Départ à 64 ans", age: 64, gross_monthly: 2450, net_monthly: 2230 },
    { source: "import", label: "Départ à 67 ans", age: 67, gross_monthly: 2816, net_monthly: null },
    { source: "scenario", scenario: "Temps partiel", label: "Temps partiel — Départ à 64 ans", age: 64, gross_monthly: 2100, net_monthly: 1910 },
    { source: "scenario", scenario: "Temps partiel", label: "Temps partiel — Départ à 67 ans", age: 67, gross_monthly: 2400, net_monthly: null },
    { source: "scenario", label: "Arrêt à 55 ans — départ à 62 ans", age: 62, gross_monthly: 1500, net_monthly: null },
  ];

  it("trace une courbe pour les estimations officielles et une par scénario, quel que soit son nom", () => {
    const c = retirementChart(sims);
    expect(c.measure).toBe("gross");
    expect(c.series.map((x) => [x.key, x.scenario, x.color])).toEqual([
      [OFFICIAL_SERIES, null, 1],
      ["s0", "Arrêt à 55 ans", 2],
      ["s1", "Temps partiel", 3],
    ]);
    expect(c.series.every((x) => x.plotted)).toBe(true);
    expect(c.rows).toEqual([
      { age: 62, s0: 1500 },
      { age: 64, [OFFICIAL_SERIES]: 2450, s1: 2100 },
      { age: 67, [OFFICIAL_SERIES]: 2816, s1: 2400 },
    ]);
    expect(seriesOf(sims[1], c.series)?.key).toBe(OFFICIAL_SERIES);
    expect(seriesOf(sims[4], c.series)?.key).toBe("s0");
  });

  it("compare le net quand c'est lui que les lignes renseignent", () => {
    const net = [
      { source: "info-retraite", label: "a", age: 62, net_monthly: 1480 },
      { source: "info-retraite", label: "b", age: 64, net_monthly: 1630 },
      { source: "scenario", scenario: "Temps partiel", label: "c", age: 62, gross_monthly: 1500, net_monthly: 1350 },
    ];
    expect(chartMeasure(net)).toBe("net");
    const c = retirementChart(net);
    expect(c.rows).toEqual([
      { age: 62, [OFFICIAL_SERIES]: 1480, s0: 1350 },
      { age: 64, [OFFICIAL_SERIES]: 1630 },
    ]);
    expect(chartMeasure([])).toBe("gross");
  });

  it("garde sa couleur à un scénario sans point à tracer, et la plus récente de deux lignes du même âge", () => {
    const c = retirementChart([
      { source: "info-retraite", label: "Relevé de cette année", age: 64, gross_monthly: 2500 },
      { source: "info-retraite", label: "Relevé de l'an dernier", age: 64, gross_monthly: 2400 },
      { source: "scenario", scenario: "Sans âge", label: "x", age: null, gross_monthly: 1800 },
    ]);
    expect(c.rows).toEqual([{ age: 64, [OFFICIAL_SERIES]: 2500 }]);
    expect(c.series.map((x) => [x.scenario, x.plotted])).toEqual([
      [null, true],
      ["Sans âge", false],
    ]);
    // Plus de scénarios que de couleurs : elles reprennent après la huitième, jamais celle des estimations officielles.
    const many = retirementChart(Array.from({ length: 9 }, (_, i) => ({ source: "scenario", scenario: `Scénario ${i + 1}`, label: "x", age: 64, gross_monthly: 1000 + i })));
    expect(many.series.map((x) => x.color)).toEqual([2, 3, 4, 5, 6, 7, 8, 2, 3]);
  });

  it("mesure l'écart d'un scénario à l'estimation officielle du même âge", () => {
    expect(gapToOfficial(sims[2], sims)).toEqual({ gap: -320, measure: "net" });
    // Pas de net des deux côtés : l'écart se lit sur le brut.
    expect(gapToOfficial(sims[3], sims)).toEqual({ gap: -416, measure: "gross" });
    // Aucune estimation officielle à cet âge, ou une estimation officielle elle-même.
    expect(gapToOfficial(sims[4], sims)).toBeNull();
    expect(gapToOfficial(sims[0], sims)).toBeNull();
  });
});

describe("retraite : les chiffres clés de l'en-tête", () => {
  const sims = [
    { source: "scenario", scenario: "Temps partiel", label: "x", age: 64, gross_monthly: 2100, simulated_on: "2026-11-21" },
    { source: "info-retraite", label: "Départ à 64 ans", age: 64, gross_monthly: 2450, simulated_on: "2026-07-14" },
    { source: "import", label: "Départ à 67 ans", age: 67, gross_monthly: 2816, simulated_on: "2026-07-14T00:00:00.000Z" },
  ];

  it("retrouve les estimations de l'âge légal et du taux plein, et le jour du dernier relevé", () => {
    const h = retirementHeadline(facts, sims);
    expect(h).toMatchObject({ quarters: 68, required: 172, legalAge: 64, fullAge: 67, earliest: "2052-04-01", officialOn: "2026-07-14" });
    expect(h.atLegal?.label).toBe("Départ à 64 ans");
    expect(h.atFull?.label).toBe("Départ à 67 ans");
  });

  it("lit les âges tels que les écrit la lecture d'un relevé", () => {
    const h = retirementHeadline([{ label: "Âge légal de départ", value: "64 ans" }, { label: "Âge du taux plein automatique", value: "67 ans" }], sims);
    expect(h.legalAge).toBe(64);
    expect(h.atLegal?.label).toBe("Départ à 64 ans");
    expect(h.atFull?.label).toBe("Départ à 67 ans");
  });

  it("sans fait enregistré, ne retient que la plus précoce des estimations officielles", () => {
    const h = retirementHeadline([], sims);
    expect(h).toMatchObject({ quarters: null, required: null, legalAge: null, fullAge: null, earliest: null });
    expect(h.atLegal?.label).toBe("Départ à 64 ans");
    expect(h.atFull).toBeNull();
    // Des scénarios seuls : rien d'officiel à dire.
    const alone = retirementHeadline([], [sims[0]]);
    expect(alone.atLegal).toBeNull();
    expect(alone.officialOn).toBeNull();
  });
});
