import { describe, expect, it } from "vitest";
import { expectedIn, lineLoads, matchBudget, offBudget, recurringKey, recurringSeries, seriesKey, type BudgetLine, type RecurringRow, type RecurringSeries } from "./recurring.ts";

const row = (date: string, amount: number, key: string, name = key, kind: "depense" | "revenu" = amount < 0 ? "depense" : "revenu"): RecurringRow => ({ date, amount, key, name, kind, category: null });

const history: RecurringRow[] = [
  // Électricité : chaque mois, le 5, montant stable.
  ...["2026-07", "2026-08", "2026-09", "2026-10", "2026-11"].map((m) => row(`${m}-05`, -70, "energie", "Électricité")),
  // Salaire : chaque mois, fin de mois.
  ...["2026-07", "2026-08", "2026-09", "2026-10"].map((m) => row(`${m}-28`, 2400, "salaire", "Salaire")),
  // Courses : plusieurs fois par mois, ce n'est pas une récurrence mensuelle.
  ...["2026-08", "2026-09", "2026-10"].flatMap((m) => [3, 10, 17, 24].map((d) => row(`${m}-${String(d).padStart(2, "0")}`, -80, "courses"))),
  // Abonnement arrêté en août.
  ...["2026-05", "2026-06", "2026-07", "2026-08"].map((m) => row(`${m}-12`, -9.99, "ancien")),
  // Achat isolé.
  row("2026-10-14", -350, "velo"),
  // Montant trop variable.
  row("2026-08-02", -20, "variable"),
  row("2026-09-02", -95, "variable"),
  row("2026-10-02", -310, "variable"),
];

describe("recurringSeries", () => {
  it("ne garde que ce qui revient une fois par mois, d'un montant stable, et qui vit encore", () => {
    const s = recurringSeries(history, "2026-11");
    expect(s.map((x) => x.name)).toEqual(["Salaire", "Électricité"]);
    expect(s[0]).toMatchObject({ amount: 2400, day: 28, kind: "revenu", lastMonth: "2026-10" });
    expect(s[1]).toMatchObject({ amount: -70, day: 5, kind: "depense", lastMonth: "2026-11" });
  });
});

describe("recurringSeries : paiements au montant fixe", () => {
  const debit = (date: string, amount: number, key: string, name: string, category: string | null = "Crédit immobilier", nature = "prelevement"): RecurringRow => ({ date, amount, key, name, kind: "depense", category, nature });
  const MONTHS = ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];

  it("retrouve une mensualité dont le libellé a changé avec la source", () => {
    const rows = [
      ...["2026-07", "2026-08", "2026-09"].map((m) => debit(`${m}-05`, -402.75, "nom:pret studio angers", "Prêt du studio")),
      ...["2026-10", "2026-11"].map((m) => debit(`${m}-05`, -402.75, "forme:05210 n9", "Crédit immobilier · 05210")),
    ];
    const s = recurringSeries(rows, "2026-11");
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ name: "Crédit immobilier · 05210", amount: -402.75, day: 5, lastMonth: "2026-11", months: 5, nature: "prelevement" });
    // Passée en novembre sous son nouveau libellé : attendue seulement en décembre.
    expect(expectedIn(s, rows, ["2026-11", "2026-12"]).map((e) => `${e.month} ${e.amount}`)).toEqual(["2026-12 -402.75"]);
  });

  it("sépare deux contrats du même créancier", () => {
    const rows = MONTHS.slice(0, 4).flatMap((m) => [debit(`${m}-03`, -60, "nom:energie nantaise", "Énergie nantaise", "Énergie"), debit(`${m}-09`, -70, "nom:energie nantaise", "Énergie nantaise", "Énergie")]);
    const s = recurringSeries(rows, "2026-11");
    expect(s.map((x) => [x.name, x.amount, x.day])).toEqual([
      ["Énergie nantaise", -70, 9],
      ["Énergie nantaise", -60, 3],
    ]);
    // Le contrat à 70 € est passé en novembre : il ne reste que l'autre à attendre.
    const november = [...rows, debit("2026-11-09", -70, "nom:energie nantaise", "Énergie nantaise", "Énergie")];
    expect(expectedIn(recurringSeries(november, "2026-11"), november, ["2026-11"]).map((e) => e.amount)).toEqual([-60]);
  });

  it("ne compte pas deux fois une série déjà reconnue à son libellé", () => {
    const rows = MONTHS.map((m) => debit(`${m}-12`, -23.99, "nom:fibre", "Fibre", "Internet"));
    expect(recurringSeries(rows, "2026-11")).toHaveLength(1);
  });

  it("ne prend pas une coïncidence pour une série", () => {
    const card = (date: string, amount: number, key: string) => debit(date, amount, key, key, "Loisirs", "carte");
    // Trois commerces différents au même prix, par carte.
    expect(recurringSeries([card("2026-08-04", -29, "nom:piscine"), card("2026-09-11", -29, "nom:cinema"), card("2026-10-20", -29, "nom:escalade")], "2026-11")).toEqual([]);
    // Même prix et même catégorie, mais pas le même moyen de paiement.
    expect(recurringSeries([debit("2026-08-04", -29, "nom:a", "A", "Loisirs", "prelevement"), debit("2026-09-04", -29, "nom:b", "B", "Loisirs", "virement"), debit("2026-10-04", -29, "nom:c", "C", "Loisirs", "carte")], "2026-11")).toEqual([]);
    // Un petit montant qui revient parmi d'autres achats au même endroit (un café) : pas un engagement.
    const coffee = ["2026-08", "2026-09", "2026-10"].flatMap((m) => [card(`${m}-02`, -1.8, "nom:cafe du port"), card(`${m}-09`, -14.5 - Number(m.slice(5)), "nom:cafe du port"), card(`${m}-20`, -7.2 - Number(m.slice(5)), "nom:cafe du port")]);
    expect(recurringSeries(coffee, "2026-11")).toEqual([]);
    // Un abonnement par carte parmi d'autres achats chez la même enseigne, lui, est reconnu.
    const mixed = ["2026-08", "2026-09", "2026-10"].flatMap((m) => [card(`${m}-02`, -49.5, "nom:couches et cie"), card(`${m}-09`, -12 - Number(m.slice(5)), "nom:couches et cie"), card(`${m}-20`, -30 - 2 * Number(m.slice(5)), "nom:couches et cie")]);
    expect(recurringSeries(mixed, "2026-11").map((x) => x.amount)).toEqual([-49.5]);
  });
});

describe("expectedIn", () => {
  it("attend chaque série une fois par mois, sauf là où elle est déjà passée", () => {
    const s = recurringSeries(history, "2026-11");
    const e = expectedIn(s, history, ["2026-11", "2026-12"]);
    expect(e.map((x) => `${x.month} ${x.name} ${x.amount}`)).toEqual(["2026-11 Salaire 2400", "2026-12 Salaire 2400", "2026-12 Électricité -70"]);
  });
});

describe("recurringKey", () => {
  it("retire le nom du mois, qui change à chaque passage", () => {
    expect(recurringKey("employeur salaire octobre")).toBe("employeur salaire");
    expect(recurringKey("loyer studio novembre")).toBe("loyer studio");
    expect(recurringKey("mai")).toBe("mai");
    expect(recurringKey("librairie du port")).toBe("librairie du port");
  });
});

describe("matchBudget", () => {
  const serie = (key: string, amount: number, category: string | null = null): RecurringSeries => ({ key, name: key, kind: amount < 0 ? "depense" : "revenu", category, amount, day: 5, lastMonth: "2026-10", months: 4 });
  const line = (id: number, monthly: number, kind: "depense" | "revenu" = "depense", category: string | null = null): BudgetLine => ({ id, label: `ligne ${id}`, kind, monthly, category });

  it("retrouve la ligne du budget d'une série, à 15 % près et dans le même sens", () => {
    const m = matchBudget([serie("energie", -70), serie("salaire", 2400), serie("box", -39.99)], [line(1, 75), line(2, 2400, "revenu"), line(3, 60)]);
    expect(m.get("energie")?.line.id).toBe(1);
    expect(m.get("salaire")?.line.id).toBe(2);
    // 39,99 contre 60 : trop loin pour être le même engagement.
    expect(m.has("box")).toBe(false);
  });

  it("ne rapproche pas une dépense d'un revenu du même montant", () => {
    expect(matchBudget([serie("loyer", -800)], [line(1, 800, "revenu")]).size).toBe(0);
  });

  it("ne sert chaque ligne qu'une fois : deux abonnements au même prix ne se cachent pas derrière un seul engagement", () => {
    const m = matchBudget([serie("musique", -9.99), serie("video", -9.99)], [line(1, 9.99)]);
    expect(m.size).toBe(1);
  });

  it("donne la ligne à la série la plus proche, celle de même catégorie d'abord", () => {
    const close = matchBudget([serie("a", -52), serie("b", -50)], [line(1, 50)]);
    expect(close.get("b")?.line.id).toBe(1);
    expect(close.has("a")).toBe(false);
    const same = matchBudget([serie("assurance", -30, "Assurances")], [line(1, 30, "depense", "Abonnements"), line(2, 30, "depense", "Assurances")]);
    expect(same.get("assurance")?.line.id).toBe(2);
  });

  it("demande le même montant quand la série et la ligne sont rangées dans deux catégories différentes", () => {
    // 9 % d'écart : assez proche dans la même catégorie, ou quand l'une des deux n'en a pas…
    expect(matchBudget([serie("energie", -72, "Énergie")], [line(1, 66, "depense", "Énergie")]).get("energie")?.line.id).toBe(1);
    expect(matchBudget([serie("energie", -72)], [line(1, 66, "depense", "Énergie")]).get("energie")?.line.id).toBe(1);
    expect(matchBudget([serie("energie", -72, "Énergie")], [line(1, 66)]).get("energie")?.line.id).toBe(1);
    // … mais pas d'une catégorie à l'autre : ce serait l'engagement d'à côté.
    expect(matchBudget([serie("energie", -72, "Énergie")], [line(1, 66, "depense", "Assurances")]).size).toBe(0);
    // Au même montant, c'est la même échéance, rangée autrement au budget.
    expect(matchBudget([serie("pret", -640, "Logement")], [line(1, 640.4, "depense", "Crédits")]).get("pret")?.line.id).toBe(1);
  });

  it("sert d'abord la série de même catégorie, même si une autre tombe plus près du montant", () => {
    // L'engagement est écrit arrondi (20) : il est celui de la salle de sport (21, même catégorie), pas du forfait à 19,99.
    const m = matchBudget([serie("mobile", -19.99, "Téléphonie"), serie("sport", -21, "Loisirs")], [line(1, 20, "depense", "Loisirs")]);
    expect(m.get("sport")?.line.id).toBe(1);
    expect(m.has("mobile")).toBe(false);
  });

  it("ignore une ligne sans montant", () => {
    expect(matchBudget([serie("a", -10)], [line(1, 0)]).size).toBe(0);
  });
});

describe("matchBudget : le motif de libellé d'abord", () => {
  const MONTHS = ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];
  const debit = (date: string, amount: number, labelKey: string, name: string, category: string | null = null, merchant: string | null = null): RecurringRow => ({ date, amount, key: `forme:${labelKey}`, name, kind: "depense", category, nature: "prelevement", labelKey, merchant });
  const line = (id: number, monthly: number, pattern: string | null, category: string | null = null, label = `ligne ${id}`): BudgetLine => ({ id, label, kind: "depense", monthly, category, ...(pattern ? { motif: { label, label_regex: null, match_pattern: pattern } } : {}) });
  // Un fournisseur prélève l'électricité et le gaz à part, sous le même libellé : deux séries au montant fixe.
  const energy = MONTHS.flatMap((m) => [debit(`${m}-09`, -60, "prlv sepa energie nantaise", "Énergie nantaise", "Énergie"), debit(`${m}-09`, -70, "prlv sepa energie nantaise", "Énergie nantaise", "Énergie")]);

  it("garde sur chaque série ce par quoi une ligne la désigne", () => {
    const s = recurringSeries(energy, "2026-12");
    expect(s.map((x) => x.amount)).toEqual([-70, -60]);
    expect(s[0].marks).toEqual([{ labelKey: "prlv sepa energie nantaise", merchant: null }]);
    // Une opération sans clé de libellé ne se laisse désigner par personne : la série n'a pas de marques.
    const bare = recurringSeries(MONTHS.map((m) => ({ date: `${m}-05`, amount: -30, key: "box", name: "Box", kind: "depense" as const, category: null })), "2026-12");
    expect(bare).toHaveLength(1);
    expect(bare[0].marks).toBeUndefined();
    // Ni celle dont une seule opération n'en a pas : ce qu'on ne sait pas lire d'elle pourrait être d'un autre créancier.
    const half = recurringSeries([...MONTHS.slice(0, 4).map((m) => debit(`${m}-05`, -30, "prlv sepa box du port", "Box du port")), { date: `${MONTHS[4]}-05`, amount: -30, key: "forme:prlv sepa box du port", name: "Box du port", kind: "depense" as const, category: null, nature: "prelevement" }], "2026-12");
    expect(half).toHaveLength(1);
    expect(half[0].marks).toBeUndefined();
  });

  it("range sous une seule ligne les deux prélèvements d'un contrat, et dit que le compte y est", () => {
    const s = recurringSeries(energy, "2026-12");
    const m = matchBudget(s, [line(1, 130, "energie nantaise", "Énergie"), line(2, 60, null, "Énergie")]);
    expect(s.map((x) => [m.get(x.key)?.line.id, m.get(x.key)?.by])).toEqual([
      [1, "motif"],
      [1, "motif"],
    ]);
    const loads = lineLoads(s, m);
    expect(loads).toHaveLength(1);
    expect(loads[0]).toMatchObject({ by: "motif", total: 130, gap: 0 });
    expect(loads[0].series).toHaveLength(2);
    expect(offBudget(loads[0])).toBe(false);
  });

  it("ne prête pas au montant une série que son motif a rangée : l'abonnement d'à côté, au même prix, reste à inscrire", () => {
    const rows = [...energy, ...MONTHS.map((m) => debit(`${m}-15`, -60, "prlv sepa salle de sport", "Salle de sport", "Loisirs"))];
    const s = recurringSeries(rows, "2026-12");
    // La ligne 2 (60, sans motif) n'est ni celle de l'électricité, que son motif a rangée, ni prise deux fois.
    const m = matchBudget(s, [line(1, 130, "energie nantaise", "Énergie"), line(2, 60, null, "Loisirs")]);
    const of = (name: string, amount: number) => m.get(s.find((x) => x.name === name && x.amount === amount)!.key);
    expect(of("Énergie nantaise", -60)).toMatchObject({ line: { id: 1 }, by: "motif" });
    expect(of("Salle de sport", -60)).toMatchObject({ line: { id: 2 }, by: "montant" });
  });

  it("ne prête pas au montant une ligne que son motif a servie : la mutuelle au prix de l'énergie n'est pas au budget", () => {
    const rows = [...energy, ...MONTHS.map((m) => debit(`${m}-20`, -128, "prlv sepa mutuelle du port", "Mutuelle du port"))];
    const s = recurringSeries(rows, "2026-12");
    const m = matchBudget(s, [line(1, 130, "energie nantaise", "Énergie")]);
    expect(m.has(s.find((x) => x.name === "Mutuelle du port")!.key)).toBe(false);
    expect(lineLoads(s, m)[0]).toMatchObject({ total: 130, gap: 0 });
    // Sans motif sur la ligne, c'est elle que le montant désignait — et les deux séries de l'énergie restaient dehors.
    const before = matchBudget(s, [line(1, 130, null, "Énergie")]);
    expect([...before.keys()]).toEqual([s.find((x) => x.name === "Mutuelle du port")!.key]);
  });

  it("rattache à sa ligne une série dont le montant n'est plus celui du budget, et dit l'écart", () => {
    const rows = MONTHS.map((m) => debit(`${m}-01`, -87.4, "carte croquettes du port", "Croquettes du port", "Animaux"));
    const s = recurringSeries(rows, "2026-12");
    const m = matchBudget(s, [line(1, 40, "croquettes du port", "Animaux")]);
    expect(m.get(s[0].key)).toMatchObject({ line: { id: 1 }, by: "motif" });
    const [load] = lineLoads(s, m);
    expect(load).toMatchObject({ total: 87.4, gap: 47.4 });
    expect(offBudget(load)).toBe(true);
    // Au montant seul, elle passait pour absente du budget.
    expect(matchBudget(s, [line(1, 40, null, "Animaux")]).size).toBe(0);
  });

  it("entre deux lignes au même motif, donne la série à celle dont le montant est le plus proche", () => {
    const rows = MONTHS.flatMap((m) => [debit(`${m}-05`, -9.88, "prlv sepa assurance du pret", "Assurance du prêt"), debit(`${m}-06`, -47.5, "prlv sepa assurance du pret", "Assurance du prêt")]);
    const s = recurringSeries(rows, "2026-12");
    const m = matchBudget(s, [line(1, 50, "assurance du pret"), line(2, 10, "assurance du pret")]);
    expect(Object.fromEntries(s.map((x) => [x.amount, m.get(x.key)?.line.id]))).toEqual({ "-47.5": 1, "-9.88": 2 });
  });

  it("laisse au montant ce qu'aucun motif ne désigne, et les lignes qui ne portent encore rien", () => {
    const rows = MONTHS.map((m) => debit(`${m}-12`, -19.99, "prlv sepa forfait mobile", "Forfait mobile", "Téléphonie"));
    const s = recurringSeries(rows, "2026-12");
    // Le motif de la ligne ne dit rien de cette série : elle se rapproche au montant, comme avant.
    const m = matchBudget(s, [line(1, 20, "box internet", "Téléphonie")]);
    expect(m.get(s[0].key)).toMatchObject({ line: { id: 1 }, by: "montant" });
  });

  it("reconnaît les opérations qui portent le nom d'un engagement reconnu dans les prélèvements", () => {
    const rows = MONTHS.map((m) => debit(`${m}-10`, -402.75, "0521012 ech123 prt456", "Prêt du studio", "Crédit immobilier", "Prêt du studio"));
    const s = recurringSeries(rows, "2026-12");
    const named: BudgetLine = { id: 7, label: "Prêt du studio", kind: "depense", monthly: 420, category: "Logement", motif: { label: "Prêt du studio", label_regex: "^[0-9]{7} +ech[0-9]+ +prt[0-9]+$", match_pattern: "pret" } };
    expect(matchBudget(s, [named]).get(s[0].key)).toMatchObject({ line: { id: 7 }, by: "motif" });
    // Le même engagement, ses opérations nommées autrement : son nom ne les désigne plus, et 4 % d'écart entre deux catégories ne suffit pas.
    const renamed = recurringSeries(MONTHS.map((m) => debit(`${m}-10`, -402.75, "prlv sepa pret du studio", "Prêt", "Crédit immobilier", "Banque du port")), "2026-12");
    expect(matchBudget(renamed, [named]).size).toBe(0);
  });

  it("ne suit pas le motif quand une seule opération de la série lui échappe", () => {
    // Deux créanciers au même montant, le même jour ou presque : une série au montant fixe, que le motif de l'un ne désigne pas en entier.
    const rows = MONTHS.flatMap((m, i) => [debit(`${m}-05`, -25, i % 2 ? "prlv sepa mutuelle du port" : "prlv sepa club de voile", i % 2 ? "Mutuelle du port" : "Club de voile", "Santé")]);
    const s = recurringSeries(rows, "2026-12");
    expect(s).toHaveLength(1);
    expect(s[0].marks).toHaveLength(2);
    const m = matchBudget(s, [line(1, 80, "mutuelle du port", "Santé")]);
    expect(m.size).toBe(0);
  });

  it("ne rapproche pas par son motif une dépense d'un revenu", () => {
    const rows = MONTHS.map((m) => debit(`${m}-09`, -60, "prlv sepa energie nantaise", "Énergie nantaise"));
    const s = recurringSeries(rows, "2026-12");
    const income: BudgetLine = { id: 3, label: "Remboursement", kind: "revenu", monthly: 60, category: null, motif: { label: "Remboursement", label_regex: null, match_pattern: "energie nantaise" } };
    expect(matchBudget(s, [income]).size).toBe(0);
  });

  it("ne signale pas un écart de quelques centimes, ni une ligne arrondie", () => {
    const load = (monthly: number, total: number) => ({ line: line(1, monthly, "x"), total, gap: Math.round((total - monthly) * 100) / 100 });
    expect(offBudget(load(130, 130))).toBe(false);
    expect(offBudget(load(20, 19.99))).toBe(false);
    expect(offBudget(load(75, 70))).toBe(false);
    // Sous un euro, même loin en proportion : rien à dire.
    expect(offBudget(load(1.5, 0.79))).toBe(false);
    expect(offBudget(load(40, 87.4))).toBe(true);
    expect(offBudget(load(130, 70))).toBe(true);
  });
});

// Données fictives : aucun marchand, montant ni cours réel.
describe("seriesKey", () => {
  const op = (label: string, merchant: string | null = null, label_key = "", amount = -14) => ({ label, merchant, label_key, amount });

  it("garde la forme du libellé pour un prélèvement sans nom, la clé du marchand sinon", () => {
    expect(seriesKey(op("05210 N2200000000000001"))).toBe("forme:05210 n9");
    expect(seriesKey(op("Carte 03 05 26 Atelier Nord Cb 1234", null, "atelier nord"))).toBe("nom:atelier nord");
    expect(seriesKey(op("Prlv Sepa Eau De La Ville", "Eau de la ville", "eau de la ville"))).toBe("nom:eau de la ville");
  });

  it("regroupe par son prix en devise l'achat que rien ne nomme", () => {
    const june = seriesKey(op("42 50 Pln 1 Euro 4 250000000"));
    expect(june).toBe("devise:PLN|42.50");
    // Le cours change d'un mois à l'autre, pas le prix.
    expect(seriesKey(op("42 50 Pln 1 Euro 4 310000000", null, "", -9.86))).toBe(june);
    expect(seriesKey(op("42 50 Pln 1 Euro 4 250000000", "Inconnu", "inconnu"))).toBe(june);
    // Un autre prix, une autre devise : une autre série — ce ne sont pas « les achats sans clé ».
    expect(seriesKey(op("30 00 Usd 1 Euro 1 100000000"))).toBe("devise:USD|30.00");
    expect(seriesKey(op("12 00 Usd 1 Euro 1 100000000"))).not.toBe(seriesKey(op("30 00 Usd 1 Euro 1 100000000")));
  });

  it("laisse au nom l'achat en devise qui en a un vrai, et au libellé celui que la banque a permis de réparer", () => {
    expect(seriesKey(op("42 50 Pln 1 Euro 4 250000000", "Studio Lumen", "studio lumen"))).toBe("nom:studio lumen");
    expect(seriesKey(op("Carte 05 05 26 Studio Lumen", null, "studio lumen"))).toBe("nom:studio lumen");
  });

  it("fait une série de trois mois d'un abonnement payé en devise, sans y mêler un autre achat sans clé", () => {
    const row = (date: string, label: string, amount: number): RecurringRow => ({ date, amount, key: seriesKey({ label, merchant: null, label_key: "", amount }), name: "Achat en devise", kind: "depense", category: "Abonnements" });
    const rows = [row("2026-03-09", "42 50 Pln 1 Euro 4 210000000", -10.1), row("2026-04-09", "42 50 Pln 1 Euro 4 250000000", -10), row("2026-05-11", "42 50 Pln 1 Euro 4 230000000", -10.05), row("2026-04-20", "30 00 Usd 1 Euro 1 100000000", -27.27)];
    const series = recurringSeries(rows, "2026-06");
    expect(series.map((s) => [s.key.replace(/^-\|/, ""), s.months])).toEqual([["devise:PLN|42.50", 3]]);
  });
});
