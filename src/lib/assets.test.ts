import { describe, expect, it } from "vitest";
import { ASSET_KIND_IDS, ASSET_KIND_INFO, assetKindGroups, assetKindsFor, isAssetKind } from "./assets.ts";

describe("types de placement", () => {
  it("tient dans la colonne qui le garde, et range chaque type dans une poche", () => {
    for (const k of ASSET_KIND_IDS) {
      expect(k.length, k).toBeLessThanOrEqual(24);
      expect(["epargne", "placement", "immobilier", "autre"], k).toContain(ASSET_KIND_INFO[k].category);
    }
  });

  it("ne propose les produits français qu'à un foyer qui vit en France", () => {
    const here = assetKindsFor({ france: true, estate: false });
    const abroad = assetKindsFor({ france: false, estate: false });
    expect(here).toEqual(expect.arrayContaining(["livret_a", "pel", "pea", "assurance_vie"]));
    expect(abroad).not.toEqual(expect.arrayContaining(["livret_a"]));
    expect(abroad).toEqual(expect.arrayContaining(["livret", "assurance_vie", "compte_titres", "epargne_retraite"]));
    // Ailleurs, chaque poche garde de quoi saisir.
    expect(assetKindGroups(abroad).map((g) => g.category)).toEqual(["epargne", "placement", "autre"]);
  });

  it("ne propose « Bien immobilier » qu'au foyer qui n'a pas l'écran Immobilier", () => {
    expect(assetKindsFor({ france: true, estate: false })).not.toContain("immobilier");
    expect(assetKindsFor({ france: true, estate: true })).toContain("immobilier");
    expect(assetKindGroups(assetKindsFor({ france: true, estate: true })).map((g) => g.category)).toEqual(["epargne", "placement", "immobilier", "autre"]);
  });

  it("demande le montant versé pour ce dont la valeur bouge, pas pour un livret", () => {
    expect(ASSET_KIND_INFO.assurance_vie.invested).toBe(true);
    expect(ASSET_KIND_INFO.pea.invested).toBe(true);
    expect(ASSET_KIND_INFO.livret_a.invested).toBeUndefined();
  });

  it("reconnaît un type, et rien d'autre", () => {
    expect(isAssetKind("pea")).toBe(true);
    expect(isAssetKind("PEA")).toBe(false);
    expect(isAssetKind(null)).toBe(false);
  });
});
