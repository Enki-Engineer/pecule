import { describe, expect, it } from "vitest";
import { PROPERTY_KIND_IDS, PROPERTY_KIND_INFO, canEarn, defaultShare, earns, isShares, percentOfShare, shareFromPercent } from "./properties.ts";

describe("part d'un bien ou d'un crédit", () => {
  it("se saisit en pourcentage et se garde entre 0 et 1", () => {
    expect(shareFromPercent("50")).toBe(0.5);
    expect(shareFromPercent("33,33 %")).toBe(0.3333);
    expect(shareFromPercent("100")).toBe(1);
    // Ni zéro, ni plus que le tout, ni un texte.
    expect(shareFromPercent("0")).toBeNull();
    expect(shareFromPercent("120")).toBeNull();
    expect(shareFromPercent("la moitié")).toBeNull();
    expect(shareFromPercent("")).toBeNull();
  });

  it("se relit comme elle a été saisie", () => {
    expect(percentOfShare(0.5)).toBe("50");
    expect(percentOfShare(0.3333)).toBe("33,33");
    expect(percentOfShare(1)).toBe("100");
    expect(shareFromPercent(percentOfShare(0.3333))).toBe(0.3333);
  });

  it("propose la moitié pour un bien commun, le tout pour un bien à soi", () => {
    expect(defaultShare(true)).toBe(0.5);
    expect(defaultShare(false)).toBe(1);
  });
});

describe("genres de bien", () => {
  it("range les biens avant les parts, et « autre » à la fin", () => {
    const groups = PROPERTY_KIND_IDS.map((k) => PROPERTY_KIND_INFO[k].group);
    expect(groups.join(" ")).toMatch(/^(bien )+(parts )+autre$/);
    // Les genres déjà en service gardent leur identifiant : une fiche existante ne change pas de genre.
    expect(PROPERTY_KIND_IDS).toEqual(expect.arrayContaining(["residence_principale", "residence_secondaire", "locatif", "sci", "autre"]));
  });

  it("reconnaît les parts : SCPI, OPCI, financement participatif, groupement foncier", () => {
    expect(PROPERTY_KIND_IDS.filter(isShares)).toEqual(["scpi", "opci", "crowdfunding", "groupement"]);
    expect(isShares("locatif")).toBe(false);
    // Le bien que détient une SCI reste un bien : sa fiche garde sa commune, sa surface et sa part en pourcentage.
    expect(isShares("sci")).toBe(false);
    expect(PROPERTY_KIND_INFO.sci.group).toBe("bien");
    // Un genre venu d'un acte lu, inconnu de la liste : ni parts, ni revenu proposé.
    expect(isShares("appartement")).toBe(false);
    expect(canEarn("appartement")).toBe(false);
  });

  it("propose un revenu à ce qui peut en rapporter", () => {
    expect(PROPERTY_KIND_IDS.filter(canEarn)).toEqual(["locatif", "local", "parking", "sci", "scpi", "opci", "crowdfunding", "groupement"]);
  });

  it("montre ce qu'un bien rapporte : un bien loué toujours, un autre dès qu'un revenu est connu", () => {
    expect(earns("locatif", null)).toBe(true);
    expect(earns("scpi", 42.5)).toBe(true);
    expect(earns("scpi", null)).toBe(false);
    expect(earns("sci", 0)).toBe(false);
    // La base rend parfois un décimal écrit en texte.
    expect(earns("parking", "65.00")).toBe(true);
    expect(earns("residence_principale", null)).toBe(false);
    // Un bien détenu en SCI et loué montre son loyer ; une résidence qui fut une location ne montre plus le sien,
    // que sa feuille ne propose pas — ni un genre inconnu, lu dans un acte.
    expect(earns("sci", 900)).toBe(true);
    expect(earns("residence_principale", 850)).toBe(false);
    expect(earns("appartement", 850)).toBe(false);
  });
});
