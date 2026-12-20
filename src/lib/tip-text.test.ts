import { describe, expect, it } from "vitest";
import { tiedMarks } from "./tip-text.ts";

describe("texte d'une infobulle", () => {
  it("tient un guillemet, un signe double et un « % » à leur mot", () => {
    expect(tiedMarks("Dis-le dans la fiche du bien : « Modifier », puis « Qui paie la taxe foncière ? ».")).toBe("Dis-le dans la fiche du bien\u00a0: «\u00a0Modifier\u00a0», puis «\u00a0Qui paie la taxe foncière\u00a0?\u00a0».");
    expect(tiedMarks("Tu en détiens 33,33 % : Pécule te compte cette part.")).toBe("Tu en détiens 33,33\u00a0%\u00a0: Pécule te compte cette part.");
  });

  it("laisse tel quel un texte qui n'en porte pas", () => {
    for (const plain of ["Rechercher", "You hold 33.33% of it: Pécule counts that share.", "Solde (compte commun)", "Rechercher (Ctrl+K)"]) expect(tiedMarks(plain), plain).toBe(plain);
  });
});
