import { describe, expect, it } from "vitest";
import { defaultShare, percentOfShare, shareFromPercent } from "./properties.ts";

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
