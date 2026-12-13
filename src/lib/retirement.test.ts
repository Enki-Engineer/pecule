import { describe, expect, it } from "vitest";
import { planFacts } from "./facts.ts";
import { FACT_INFO, OFFICIAL_SERIES, ageParts, ageValue, careerPeriod, careerYears, chartMeasure, factAge, factDay, factKey, factKind, maxQuarters, quartersLabel, sameFactKey, situationFacts, situationOf, gapToOfficial, isScenario, labelStem, renamedLabel, retirementChart, retirementFact, retirementHeadline, sameAge, scenarioLabel, scenarioName, scenarioNames, scenarioNote, scenarioOf, seriesOf, standardFact, plainAge, plainQuarters } from "./retirement.ts";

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

describe("retraite : la situation saisie à la main", () => {
  // La fiche telle qu'un relevé lu l'a écrite : ses clés, ses libellés, un âge en toutes lettres, et une information de plus.
  const fiche = [
    { fact_key: "trimestres_enregistres", label: "Trimestres enregistrés au 14/07/2026", value: "68", unit: null, as_of: "2026-07-14" },
    { fact_key: "trimestres_requis", label: "Trimestres requis pour le taux plein", value: "172", unit: null, as_of: "2026-07-14" },
    { fact_key: "age_legal", label: "Âge légal de départ", value: "64", unit: "ans", as_of: null },
    { fact_key: "depart_au_plus_tot", label: "Date de départ au plus tôt", value: "2052-04-01", unit: null, as_of: null },
    { fact_key: "points_complementaire", label: "Points Agirc-Arrco", value: "13170", unit: "points", as_of: null },
  ];

  it("reconnaît les faits que l'écran lit, et laisse les autres à part", () => {
    expect(factKind("Trimestres enregistrés au 14/07/2026")).toBe("quarters");
    expect(factKind("Âge du taux plein automatique")).toBe("fullAge");
    expect(factKind("Date de départ au plus tôt")).toBe("earliest");
    expect(factKind("Points Agirc-Arrco")).toBeNull();
    // Chaque libellé de départ est reconnu pour ce qu'il est : l'écran lit ce que la feuille écrit.
    for (const kind of Object.keys(FACT_INFO) as (keyof typeof FACT_INFO)[]) expect(factKind(FACT_INFO[kind].label)).toBe(kind);
    expect(factKind(quartersLabel("2026-12-12"))).toBe("quarters");
  });

  it("lit la fiche pour la feuille : les valeurs, le jour du relevé, les autres informations", () => {
    const s = situationOf(fiche);
    expect(s.known).toEqual({ quarters: 68, required: 172, legalAge: 64, fullAge: null, earliest: "2052-04-01" });
    expect(s.on).toBe("2026-07-14");
    expect(s.others.map((f) => f.fact_key)).toEqual(["points_complementaire"]);
    // Un second fait du même genre n'est pas celui que l'écran lit : il se range avec les autres.
    const twice = situationOf([...fiche, { fact_key: "trimestres_2025", label: "Trimestres enregistrés au 31/12/2025", value: "64" }]);
    expect(twice.known.quarters).toBe(68);
    expect(twice.others.map((f) => f.fact_key)).toEqual(["points_complementaire", "trimestres_2025"]);
    // Sans date, le jour se lit dans le libellé ; une date écrite en toutes lettres n'est pas un jour.
    expect(factDay({ label: "Trimestres enregistrés au 31/12/2025" })).toBe("2025-12-31");
    expect(situationOf([{ fact_key: "x", label: "Date de départ au plus tôt", value: "au printemps 2052" }]).known.earliest).toBeNull();
  });

  it("écrit un âge comme un relevé, et le relit", () => {
    expect(ageValue(64)).toBe("64 ans");
    expect(ageValue(62.75)).toBe("62 ans et 9 mois");
    expect(factAge(ageValue(62.75))).toBe(62.75);
    expect(factAge(ageValue(63 + 5 / 12))).toBe(63.42);
  });

  it("reconnaît un libellé de départ, que l'écran redit dans la langue du membre, et laisse les autres", () => {
    expect(standardFact("Âge légal de départ")).toEqual({ kind: "legalAge", on: null });
    expect(standardFact("Trimestres enregistrés")).toEqual({ kind: "quarters", on: null });
    expect(standardFact(" Trimestres enregistrés  au 14/07/2026 ")).toEqual({ kind: "quarters", on: "2026-07-14" });
    expect(standardFact(quartersLabel("2026-12-01"))).toEqual({ kind: "quarters", on: "2026-12-01" });
    // Écrit autrement : c'est bien le fait que l'écran lit, mais son libellé est gardé.
    expect(standardFact("Âge légal de départ (né en 1990)")).toBeNull();
    expect(standardFact("Trimestres enregistrés fin 2025")).toBeNull();
    expect(standardFact("Points Agirc-Arrco au 14/07/2026")).toBeNull();
  });

  it("lit un âge seul dans une valeur, et rien quand elle dit autre chose", () => {
    expect(plainAge("64 ans")).toBe(64);
    expect(plainAge("62 ans et 9 mois")).toBe(62.75);
    expect(plainAge("64", "ans")).toBe(64);
    expect(plainAge("63,5")).toBe(63.5);
    expect(plainAge("64 ans, sous réserve")).toBeNull();
    expect(plainAge("64", "trimestres")).toBeNull();
    expect(plainAge("inconnu")).toBeNull();
  });

  it("lit un nombre de trimestres seul, d'où qu'il vienne, et rien quand la valeur dit autre chose", () => {
    // Un relevé lu et la feuille écrivent le nombre seul ; l'assistant l'a parfois rangé avec son unité.
    expect(plainQuarters("172")).toBe(172);
    expect(plainQuarters("62", null)).toBe(62);
    expect(plainQuarters("172", "trimestres")).toBe(172);
    expect(plainQuarters("1", "Trimestre")).toBe(1);
    expect(plainQuarters(" 172  trimestres ")).toBe(172);
    expect(plainQuarters("0")).toBe(0);
    // Autre chose qu'un nombre de trimestres : la valeur reste telle qu'elle est écrite.
    expect(plainQuarters("172, dont 8 rachetés")).toBeNull();
    expect(plainQuarters("172", "points")).toBeNull();
    expect(plainQuarters("43 ans")).toBeNull();
    expect(plainQuarters("42,5")).toBeNull();
    expect(plainQuarters("")).toBeNull();
  });

  it("remplit une fiche vide sous les clés et les libellés de la lecture d'un relevé", () => {
    const wanted = situationFacts([], { on: "2026-12-01", quarters: 96, required: 172, legalAge: 64, fullAge: 67, earliest: "2051-04-01" }, "2026-12-12");
    expect(wanted.map((f) => [f.key, f.label, f.value, f.unit])).toEqual([
      ["trimestres_enregistres", "Trimestres enregistrés au 01/12/2026", "96", null],
      ["trimestres_requis", "Trimestres requis pour le taux plein", "172", null],
      ["age_legal", "Âge légal de départ", "64 ans", null],
      ["depart_au_plus_tot", "Date de départ au plus tôt", "2051-04-01", null],
      ["age_taux_plein", "Âge du taux plein automatique", "67 ans", null],
    ]);
    const plan = planFacts([], wanted, "2026-12-12");
    expect(plan.unknown).toEqual([]);
    expect(plan.set.every((f) => f.before === null && f.as_of === "2026-12-01")).toBe(true);
  });

  it("corrige un fait déjà là sous sa clé, sans toucher à ce qui n'est pas donné", () => {
    const ancienne = [{ fact_key: "trim_valides", label: "Trimestres enregistrés au 14/07/2026", value: "68" }, ...fiche.slice(1)];
    const wanted = situationFacts(ancienne, { on: "2026-12-01", quarters: 70, legalAge: 62.75 }, "2026-12-12");
    // La clé d'avant est gardée ; le libellé des trimestres suit le jour du relevé ; l'unité « ans » d'avant s'efface.
    expect(wanted).toEqual([
      { key: "trim_valides", label: "Trimestres enregistrés au 01/12/2026", value: "70", unit: null, as_of: "2026-12-01" },
      { key: "age_legal", label: undefined, value: "62 ans et 9 mois", unit: null, as_of: "2026-12-01" },
    ]);
    const plan = planFacts(ancienne.map((f) => ({ unit: null, as_of: null, ...f })), wanted, "2026-12-12");
    expect(plan.set.map((f) => [f.key, f.label, f.value, f.unit, f.before])).toEqual([
      ["trim_valides", "Trimestres enregistrés au 01/12/2026", "70", null, "68"],
      ["age_legal", "Âge légal de départ", "62 ans et 9 mois", null, "64 ans"],
    ]);
    expect(plan.remove).toEqual([]);
  });

  it("garde le jour du relevé quand on ne le donne pas, et le fait suivre aux trimestres quand il change seul", () => {
    // Sans jour : celui de la fiche, pas aujourd'hui — le libellé des trimestres ne bouge pas.
    expect(situationFacts(fiche, { quarters: 70 }, "2026-12-12")).toEqual([{ key: "trimestres_enregistres", label: "Trimestres enregistrés au 14/07/2026", value: "70", unit: null, as_of: "2026-07-14" }]);
    // Le jour seul : les trimestres gardent leur valeur, leur libellé et leur date suivent.
    expect(situationFacts(fiche, { on: "2026-12-01" }, "2026-12-12")).toEqual([{ key: "trimestres_enregistres", label: "Trimestres enregistrés au 01/12/2026", value: "68", as_of: "2026-12-01" }]);
    // Le même jour redonné : rien à écrire. Une fiche sans trimestres : rien non plus, et aujourd'hui pour le reste.
    expect(situationFacts(fiche, { on: "2026-07-14" }, "2026-12-12")).toEqual([]);
    expect(situationFacts([], { on: "2026-12-01" }, "2026-12-12")).toEqual([]);
    expect(situationFacts([], { required: 172 }, "2026-12-12")[0].as_of).toBe("2026-12-12");
  });

  it("retire un fait vidé, et ne demande rien pour un fait qui n'y était pas", () => {
    const wanted = situationFacts(fiche, { earliest: null, fullAge: null }, "2026-12-12");
    expect(wanted).toEqual([{ key: "depart_au_plus_tot", value: null }]);
    expect(planFacts(fiche, wanted, "2026-12-12").remove).toEqual([{ key: "depart_au_plus_tot", label: "Date de départ au plus tôt" }]);
  });

  it("corrige, retire et ajoute une autre information", () => {
    const wanted = situationFacts(
      fiche,
      { others: [{ key: "points_complementaire", value: " 13200 " }, { label: "  Régime   principal ", value: "Régime général" }, { label: "points agirc-arrco", value: "1" }, { label: "Sans valeur", value: "  " }] },
      "2026-12-12",
    );
    expect(wanted.map((f) => [f.key, f.label, f.value])).toEqual([
      ["points_complementaire", undefined, "13200"],
      ["regime_principal", "Régime principal", "Régime général"],
      // Le nom d'une information déjà là la désigne : elle est corrigée, pas doublée.
      ["points_complementaire", "points agirc-arrco", "1"],
    ]);
    const plan = planFacts(fiche, [{ key: "points_complementaire", value: null }], "2026-12-12");
    expect(plan.remove).toEqual([{ key: "points_complementaire", label: "Points Agirc-Arrco" }]);
    // Une clé inconnue, sans nom : rien à écrire, et la fiche le dit.
    expect(planFacts(fiche, situationFacts(fiche, { others: [{ key: "inconnue", value: "x" }] }, "2026-12-12"), "2026-12-12").unknown).toEqual(["inconnue"]);
  });

  it("tire une clé du nom d'une information, sans prendre celle d'une autre", () => {
    expect(factKey("Points Agirc-Arrco", [])).toBe("points_agirc_arrco");
    expect(factKey("Régime général (salarié)", ["regime_general_salarie"])).toBe("regime_general_salarie_2");
    expect(factKey("€ !", [])).toBe("information");
  });

  it("range un fait du même genre sous la clé de celui qui est déjà là", () => {
    expect(sameFactKey(fiche, { key: "trimestres_2026", label: "Trimestres enregistrés au 01/12/2026" })).toBe("trimestres_enregistres");
    expect(sameFactKey(fiche, { key: "age_taux_plein", label: "Âge du taux plein automatique" })).toBe("age_taux_plein");
    expect(sameFactKey(fiche, { key: "points_complementaire" })).toBe("points_complementaire");
    expect(sameFactKey(fiche, { key: "autre", label: "Régime principal" })).toBe("autre");
  });
});

describe("retraite : la carrière saisie à la main", () => {
  it("nomme une période par son année, ou par ses deux années", () => {
    expect(careerPeriod(2019, 2019)).toBe("2019");
    expect(careerPeriod(2003, 2007)).toBe("2003-2007");
  });

  it("retrouve les années d'une période dans ses colonnes, à défaut dans son nom", () => {
    expect(careerYears({ period: "2003-2007", start_year: 2003, end_year: 2007 })).toEqual({ start: 2003, end: 2007 });
    expect(careerYears({ period: "2019", start_year: null, end_year: null })).toEqual({ start: 2019, end: 2019 });
    expect(careerYears({ period: "2003 – 2007" })).toEqual({ start: 2003, end: 2007 });
    expect(careerYears({ period: "Études", start_year: 2001, end_year: null })).toEqual({ start: 2001, end: 2001 });
    expect(careerYears({ period: "Apprentissage" })).toBeNull();
  });

  it("compte au plus 4 trimestres par année", () => {
    expect(maxQuarters(2019, 2019)).toBe(4);
    expect(maxQuarters(2003, 2007)).toBe(20);
  });
});
