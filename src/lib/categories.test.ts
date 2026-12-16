import { describe, expect, it } from "vitest";
import { cleanName, holders, isCategoryKind, joinRank, knownPoste, nameTaken, NO_USE, posteKind, postes, removable, sameName, validName } from "./categories.ts";

const all = [
  { id: "A1", name: "Salaire", poste: "Revenus", kind: "revenu", sort_order: 0 },
  { id: "A2", name: "Aides", poste: "Revenus", kind: "revenu", sort_order: 1 },
  { id: "B3-01", name: "Courses", poste: "Alimentation", kind: "depense", sort_order: 2 },
  { id: "B3-02", name: "Marché", poste: "Alimentation", kind: "depense", sort_order: 3 },
  { id: "B8", name: "Épargne", poste: "Épargne", kind: "epargne", sort_order: 4 },
  { id: "B9-01", name: "Sorties", poste: "Loisirs", kind: "depense", sort_order: 5 },
  { id: "C1", name: "Virement interne", poste: "Mouvements internes", kind: "interne", sort_order: 6 },
];

describe("le nom d'une catégorie", () => {
  it("s'enregistre sans espaces autour ni doublées", () => {
    expect(cleanName("  Cours   de   piano ")).toBe("Cours de piano");
  });
  it("fait deux signes au moins, cent vingt au plus", () => {
    expect(validName("A")).toBe(false);
    expect(validName(" A ")).toBe(false);
    expect(validName("Or")).toBe(true);
    expect(validName("x".repeat(120))).toBe(true);
    expect(validName("x".repeat(121))).toBe(false);
  });
  it("est le même aux majuscules et aux accents près", () => {
    expect(sameName("Épargne", "epargne")).toBe(true);
    expect(sameName("Marché ", "marche")).toBe(true);
    expect(sameName("Marché", "Marchés")).toBe(false);
  });
  it("ne se donne qu'une fois", () => {
    expect(nameTaken(all, "courses")?.id).toBe("B3-01");
    expect(nameTaken(all, "Cours de piano")).toBeUndefined();
  });
  it("reste libre pour la catégorie qui le porte déjà", () => {
    expect(nameTaken(all, "Courses", "B3-01")).toBeUndefined();
    expect(nameTaken(all, "Marché", "B3-01")?.id).toBe("B3-02");
  });
  it("est pris aussi sous le nom que le membre lit dans sa langue", () => {
    const shown = (name: string) => (name === "Courses" ? "Groceries" : name);
    expect(nameTaken(all, "groceries")).toBeUndefined();
    expect(nameTaken(all, "groceries", undefined, shown)?.id).toBe("B3-01");
    expect(nameTaken(all, "Courses", undefined, shown)?.id).toBe("B3-01");
  });
});

describe("le poste d'une catégorie", () => {
  it("reprend le poste tel que le foyer l'écrit déjà", () => {
    expect(knownPoste(all, " alimentation ")).toBe("Alimentation");
    expect(knownPoste(all, "epargne")).toBe("Épargne");
  });
  it("garde le nom saisi d'un poste nouveau, nettoyé", () => {
    expect(knownPoste(all, "  Animaux  de compagnie")).toBe("Animaux de compagnie");
  });
  it("reconnaît un poste au nom que le membre lit dans sa langue", () => {
    expect(knownPoste(all, "Food", (name) => (name === "Alimentation" ? "Food" : name))).toBe("Alimentation");
  });
  it("désigne d'abord le poste écrit tel quel, avant celui qu'une langue affiche sous ce nom", () => {
    const shown = (name: string) => (name === "Alimentation" ? "Food" : name);
    const both = [...all, { poste: "Food" }];
    expect(knownPoste(both, "Food", shown)).toBe("Food");
    expect(knownPoste(both, "food", shown)).toBe("Food");
    expect(knownPoste(both, "Alimentation", shown)).toBe("Alimentation");
    // Écrit aux majuscules près, le poste du foyer passe encore avant celui qu'une langue traduit.
    expect(knownPoste([{ poste: "épargne" }, { poste: "Épargne" }], "Épargne")).toBe("Épargne");
  });
  it("se liste dans l'ordre du référentiel, avec son type et son nombre de catégories", () => {
    expect(postes(all)).toEqual([
      { poste: "Revenus", kind: "revenu", count: 2 },
      { poste: "Alimentation", kind: "depense", count: 2 },
      { poste: "Épargne", kind: "epargne", count: 1 },
      { poste: "Loisirs", kind: "depense", count: 1 },
      { poste: "Mouvements internes", kind: "interne", count: 1 },
    ]);
  });
  it("a le type que portent le plus de ses catégories", () => {
    const mixed = [...all, { id: "B3-03", name: "Tickets restaurant", poste: "Alimentation", kind: "revenu", sort_order: 7 }];
    expect(posteKind(mixed, "Alimentation")).toBe("depense");
    expect(posteKind(all, "Animaux")).toBeNull();
  });
  it("ne tient pour un type que ceux de Pécule", () => {
    expect(isCategoryKind("epargne")).toBe(true);
    expect(isCategoryKind("autre")).toBe(false);
  });
});

describe("le rang d'une catégorie qui rejoint un poste", () => {
  it("vient à la suite de la dernière du poste", () => {
    expect(joinRank(all, "Alimentation", "depense")).toBe(4);
    expect(joinRank(all, "Revenus", "revenu")).toBe(2);
  });
  it("range un poste nouveau à la suite des catégories du même type", () => {
    expect(joinRank(all, "Animaux", "depense")).toBe(6);
    expect(joinRank(all, "Pensions", "revenu")).toBe(2);
  });
  it("va à la fin quand aucune catégorie n'a ce type", () => {
    expect(joinRank(all.filter((c) => c.kind !== "epargne"), "Placements", "epargne")).toBe(7);
    expect(joinRank([], "Revenus", "revenu")).toBe(0);
  });
  it("ne prend pas pour repère la catégorie qu'on déplace", () => {
    // « Sorties » rejoint l'alimentation : après « Marché », pas après elle-même.
    expect(joinRank(all, "Alimentation", "depense", "B9-01")).toBe(4);
    // Seule dans son poste, déplacée dans ce même poste : son rang est celui des autres dépenses.
    expect(joinRank(all, "Loisirs", "depense", "B9-01")).toBe(4);
  });
});

describe("ce qui retient une catégorie", () => {
  it("rien : elle se retire", () => {
    expect(removable(NO_USE)).toBe(true);
    expect(holders(NO_USE)).toEqual([]);
  });
  it("ses règles et les lignes du budget qui classaient ici ne la retiennent pas", () => {
    expect(removable({ ...NO_USE, rules: 3, commitments: 2 })).toBe(true);
  });
  it("une opération, une facture ou une enveloppe la retiennent", () => {
    expect(removable({ ...NO_USE, operations: 1 })).toBe(false);
    expect(removable({ ...NO_USE, aside: 1 })).toBe(false);
    expect(removable({ ...NO_USE, invoices: 1 })).toBe(false);
    expect(removable({ ...NO_USE, envelopes: 1 })).toBe(false);
    expect(holders({ ...NO_USE, envelopes: 1, operations: 4, aside: 2 })).toEqual(["operations", "aside", "envelopes"]);
  });
  it("ce qu'un autre membre garde pour lui la retient aussi", () => {
    expect(removable({ ...NO_USE, elsewhere: true })).toBe(false);
  });
});
