import { describe, expect, it } from "vitest";
import { SWAP_MS, isSwap, siblingKey, stepWay } from "./sheet-steps.ts";

describe("étapes d'une fiche", () => {
  it("avance vers une fiche qui offre un retour, recule vers celle qui n'en offre pas", () => {
    // Un choix, puis sa feuille ; la flèche du titre, puis le choix.
    expect(stepWay({ back: false }, { back: true })).toBe("avant");
    expect(stepWay({ back: true }, { back: false })).toBe("arriere");
  });

  it("avance entre deux fiches de même profondeur", () => {
    expect(stepWay({ back: true }, { back: true })).toBe("avant");
    expect(stepWay({ back: false }, { back: false })).toBe("avant");
  });

  it("ne voit une étape que si la fiche s'ouvre dans le geste qui a fermé l'autre", () => {
    expect(isSwap(1000, 1001)).toBe(true);
    expect(isSwap(1000, 1000 + SWAP_MS - 1)).toBe(true);
    // Fermée, puis rouverte par un autre geste : une arrivée, pas une étape.
    expect(isSwap(1000, 1000 + SWAP_MS)).toBe(false);
    expect(isSwap(1000, 4000)).toBe(false);
    expect(isSwap(null, 4000)).toBe(false);
    expect(isSwap(undefined, 4000)).toBe(false);
  });
});

describe("touches qui mènent à la fiche voisine", () => {
  const key = (k: string, over: Partial<{ modified: boolean; busy: boolean }> = {}) => siblingKey({ key: k, modified: false, busy: false, ...over });

  it("la flèche de gauche mène à celle d'avant, celle de droite à celle d'après", () => {
    expect(key("ArrowLeft")).toBe("prev");
    expect(key("ArrowRight")).toBe("next");
  });

  it("les flèches du haut et du bas restent au défilement de la fiche", () => {
    expect(key("ArrowUp")).toBeNull();
    expect(key("ArrowDown")).toBeNull();
    expect(key("Enter")).toBeNull();
  });

  it("jamais pendant qu'on écrit ou qu'on choisit : la flèche y déplace le curseur", () => {
    expect(key("ArrowLeft", { busy: true })).toBeNull();
    expect(key("ArrowRight", { busy: true })).toBeNull();
  });

  it("jamais avec une touche tenue : ce sont d'autres raccourcis", () => {
    expect(key("ArrowLeft", { modified: true })).toBeNull();
    expect(key("ArrowRight", { modified: true })).toBeNull();
  });
});
