import { describe, expect, it } from "vitest";
import { nextCategoryCode } from "./category-codes.ts";

const all = [
  { id: "A1", poste: "Revenus" },
  { id: "A6", poste: "Revenus" },
  { id: "B2-01", poste: "Transports" },
  { id: "B2-04", poste: "Transports" },
  { id: "B7", poste: "Impôts & Taxes" },
  { id: "B12-02", poste: "Divers & Imprévus" },
  { id: "C1", poste: "Mouvements internes" },
  { id: "C2", poste: "Mouvements internes" },
];

describe("code d'une nouvelle catégorie", () => {
  it("prend la suite des codes de son poste", () => {
    expect(nextCategoryCode(all, "Transports", "depense")).toBe("B2-05");
    expect(nextCategoryCode(all, "Revenus", "revenu")).toBe("A7");
    expect(nextCategoryCode(all, "Mouvements internes", "interne")).toBe("C3");
  });
  it("donne un second code au poste qui n'avait qu'une catégorie", () => {
    expect(nextCategoryCode(all, "Impôts & Taxes", "depense")).toBe("B7-02");
  });
  it("ouvre un numéro pour un nouveau poste, selon sa nature", () => {
    expect(nextCategoryCode(all, "Crédits", "depense")).toBe("B13");
    expect(nextCategoryCode(all, "Aides", "revenu")).toBe("A7");
    expect(nextCategoryCode([], "Revenus", "revenu")).toBe("A1");
  });
  it("garde le numéro du poste quand une catégorie y est venue d'un autre", () => {
    // « Courses » (B3-01) déplacée dans les transports : la suivante reste un B2, sans ouvrir un B13.
    const moved = [...all, { id: "B3-01", poste: "Transports" }];
    expect(nextCategoryCode(moved, "Transports", "depense")).toBe("B2-05");
    // Un poste créé par le foyer : son premier code est un numéro, le deuxième et les suivants s'y rangent.
    const own = [...all, { id: "B13", poste: "Animaux" }];
    expect(nextCategoryCode(own, "Animaux", "depense")).toBe("B13-02");
    expect(nextCategoryCode([...own, { id: "B13-02", poste: "Animaux" }], "Animaux", "depense")).toBe("B13-03");
  });
  it("saute un code déjà pris ailleurs", () => {
    expect(nextCategoryCode([...all, { id: "B2-05", poste: "Autre poste" }], "Transports", "depense")).toBe("B2-06");
    // La seconde catégorie d'un poste, passée dans un autre : son code n'est pas donné une seconde fois.
    expect(nextCategoryCode([...all, { id: "B7-02", poste: "Autre poste" }], "Impôts & Taxes", "depense")).toBe("B7-03");
  });
  it("ne redonne jamais le code d'une catégorie retirée", () => {
    // La dernière du poste retirée : la suivante ne reprend pas son code.
    expect(nextCategoryCode(all, "Transports", "depense", ["B2-05"])).toBe("B2-06");
    expect(nextCategoryCode(all, "Transports", "depense", ["B2-05", "B2-06"])).toBe("B2-07");
    expect(nextCategoryCode(all, "Revenus", "revenu", ["A7"])).toBe("A8");
    // La seconde d'un poste qui n'en a plus qu'une, et un poste entier retiré.
    expect(nextCategoryCode(all, "Impôts & Taxes", "depense", ["B7-02"])).toBe("B7-03");
    expect(nextCategoryCode(all, "Crédits", "depense", ["B13", "B13-02"])).toBe("B14");
    // Un code retiré plus bas dans la suite ne change rien : elle continue après le dernier.
    expect(nextCategoryCode(all, "Transports", "depense", ["B2-02"])).toBe("B2-05");
  });
});
