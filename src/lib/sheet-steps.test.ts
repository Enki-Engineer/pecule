import { describe, expect, it } from "vitest";
import { SWAP_MS, isSwap, stepWay } from "./sheet-steps.ts";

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
