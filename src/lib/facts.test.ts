import { describe, expect, it } from "vitest";
import { factText, isDay, planFacts, shownUnit, tied, type Fact } from "./facts.ts";

const existing: Fact[] = [
  { fact_key: "dpe", label: "DPE", value: "E", unit: null, as_of: "2024-03-01" },
  { fact_key: "pno", label: "Assurance du propriétaire", value: "113", unit: "€/an", as_of: "2025-10-27" },
];

describe("planFacts", () => {
  it("change la valeur d'un fait connu en gardant son libellé et son unité", () => {
    const p = planFacts(existing, [{ key: "pno", value: 94.2 }], "2026-11-20");
    expect(p).toEqual({ set: [{ key: "pno", label: "Assurance du propriétaire", value: "94.2", unit: "€/an", as_of: "2026-11-20", before: "113 €/an" }], remove: [], unknown: [] });
  });
  it("ajoute un fait nouveau quand il a un libellé, à la date donnée", () => {
    const p = planFacts(existing, [{ key: "chaudiere", label: "Chaudière remplacée", value: "2026", as_of: "2026-06-02" }], "2026-11-20");
    expect(p.set).toEqual([{ key: "chaudiere", label: "Chaudière remplacée", value: "2026", unit: null, as_of: "2026-06-02", before: null }]);
  });
  it("retire un fait connu quand sa valeur est nulle", () => {
    expect(planFacts(existing, [{ key: "dpe", value: null }], "2026-11-20").remove).toEqual([{ key: "dpe", label: "DPE" }]);
  });
  it("signale ce qu'il ne peut ni créer ni retirer", () => {
    const p = planFacts(existing, [{ key: "inconnu", value: "x" }, { key: "absent", value: null }], "2026-11-20");
    expect(p).toEqual({ set: [], remove: [], unknown: ["inconnu", "absent"] });
  });
  it("renomme un fait, efface son unité, et ne garde que la dernière demande d'une même clé", () => {
    const p = planFacts(existing, [{ key: "pno", value: "1" }, { key: "pno", label: "Assurance PNO", value: "94,20 € par an", unit: null }], "2026-11-20");
    expect(p.set).toEqual([{ key: "pno", label: "Assurance PNO", value: "94,20 € par an", unit: null, as_of: "2026-11-20", before: "113 €/an" }]);
  });
});

describe("factText", () => {
  it("accole l'unité quand il y en a une", () => {
    expect(factText("40.68", "m²")).toBe("40.68 m²");
    expect(factText("C", null)).toBe("C");
  });
});

describe("shownUnit et isDay", () => {
  it("ne montre pas une unité qui ne dit que le genre de la valeur", () => {
    expect(shownUnit("m²")).toBe("m²");
    expect(shownUnit(" €/an ")).toBe("€/an");
    for (const unit of ["date", "Date", "année", "texte", "", "  ", null, undefined]) expect(shownUnit(unit)).toBeNull();
  });

  it("reconnaît un jour à sa forme, et rien d'autre", () => {
    expect(isDay("2051-04-01")).toBe(true);
    expect(isDay(" 2051-04-01 ")).toBe(true);
    expect(isDay("01/04/2051")).toBe(false);
    expect(isDay("2051-04")).toBe(false);
    expect(isDay("2051-04-01 au plus tôt")).toBe(false);
    expect(isDay("")).toBe(false);
  });
});

describe("tied", () => {
  it("lie un nombre à son unité, et laisse une phrase comme elle est", () => {
    expect(tied("96 trimestres")).toBe("96\u00a0trimestres");
    expect(tied("1\u202f250,4 points")).toBe("1\u202f250,4\u00a0points");
    expect(tied("-3.5 %")).toBe("-3.5\u00a0%");
    for (const text of ["62 ans et 9 mois", "170, dont 8 rachetés", "2051", "Taux plein", "E", "", "01/04/2051"]) expect(tied(text)).toBe(text);
  });
});
