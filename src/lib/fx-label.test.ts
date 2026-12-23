import { describe, expect, it } from "vitest";
import { fxLine, fxOnly, withoutFx } from "./fx-label.ts";

// Données fictives : aucun marchand, montant ni cours réel.

describe("fxLine", () => {
  it("lit la ligne de change telle que la banque l'écrit", () => {
    expect(fxLine("30,00 USD / 1 euro = 1,100000000")).toEqual({ amount: 30, currency: "USD", rate: 1.1 });
    expect(fxLine("CARTE 03/05/26 ATELIER NORD 42,50 PLN / 1 euro = 4,250000000")).toEqual({ amount: 42.5, currency: "PLN", rate: 4.25 });
    expect(fxLine("270000,00 PYG / 1 euro = 7700,500000000")).toEqual({ amount: 270000, currency: "PYG", rate: 7700.5 });
    expect(fxLine("12.50 chf/1 euro=0.95")).toEqual({ amount: 12.5, currency: "CHF", rate: 0.95 });
  });

  it("la lit telle qu'un libellé la garde, ponctuation en espaces", () => {
    expect(fxLine("30 00 Usd 1 Euro 1 100000000")).toEqual({ amount: 30, currency: "USD", rate: 1.1 });
    expect(fxLine("Carte 03 05 26 Atelier Nord Cb 1234 42 50 Pln 1 Euro 4 250000000")).toEqual({ amount: 42.5, currency: "PLN", rate: 4.25 });
    expect(fxLine("12 00 Usd 1 Euro 1 100000000 Carte 03 05 26 Atelier Nord")).toEqual({ amount: 12, currency: "USD", rate: 1.1 });
  });

  it("la lit sur la seconde ligne d'un libellé de banque", () => {
    expect(fxLine("CARTE 03/05/26 Atelier Nord\n42,50 PLN / 1 euro = 4,250000000")?.currency).toBe("PLN");
  });

  it("ne prend pas un autre texte pour une ligne de change", () => {
    expect(fxLine("Carte 03 05 26 Atelier Nord Cb 1234")).toBeNull();
    expect(fxLine("Prlv Sepa Euro Assurances 30 00")).toBeNull();
    expect(fxLine("Vir Sepa 1 Euro Symbolique")).toBeNull();
    expect(fxLine("12 34 Abc 1 Eurostar 4 250")).toBeNull();
    expect(fxLine("30,00 USD / 1 euro = 0,000")).toBeNull();
    expect(fxLine("")).toBeNull();
    expect(fxLine(null)).toBeNull();
  });
});

describe("withoutFx", () => {
  it("rend ce que le texte dit d'autre, où que soit la ligne de change", () => {
    expect(withoutFx("CARTE 03/05/26 ATELIER NORD 30,00 USD / 1 euro = 1,100000000")).toBe("CARTE 03/05/26 ATELIER NORD");
    expect(withoutFx("30,00 USD / 1 euro = 1,100000000 CARTE 03/05/26 ATELIER NORD")).toBe("CARTE 03/05/26 ATELIER NORD");
    expect(withoutFx("Carte 03 05 26 Atelier Nord Cb 1234 30 00 Usd 1 Euro 1 100000000")).toBe("Carte 03 05 26 Atelier Nord Cb 1234");
    expect(withoutFx("30 00 Usd 1 Euro 1 100000000 Carte 03 05 26 Atelier Nord")).toBe("Carte 03 05 26 Atelier Nord");
  });

  it("ne prend pas au marchand le nombre qui précède le montant", () => {
    expect(withoutFx("CARTE 03/05/26 STUDIO 24 18,00 USD / 1 euro = 1,100000000")).toBe("CARTE 03/05/26 STUDIO 24");
    expect(withoutFx("Carte 03 05 26 Studio 24 18 00 Usd 1 Euro 1 100000000")).toBe("Carte 03 05 26 Studio 24");
  });

  it("retire la ligne qui n'était que le change, et garde les autres telles quelles", () => {
    expect(withoutFx("CARTE 03/05/26 Atelier Nord\n42,50 PLN / 1 euro = 4,250000000")).toBe("CARTE 03/05/26 Atelier Nord");
    expect(withoutFx("42,50 PLN / 1 euro = 4,250000000\nCARTE 03/05/26 Atelier Nord")).toBe("CARTE 03/05/26 Atelier Nord");
    // Entre deux autres lignes : aucune ligne vide ne reste à sa place.
    expect(withoutFx("CARTE 03/05/26 Atelier Nord\n42,50 PLN / 1 euro = 4,250000000\nCommande de mai")).toBe("CARTE 03/05/26 Atelier Nord\nCommande de mai");
    expect(withoutFx("PRLV SEPA EAU DE LA VILLE\nFacture  de mai\nRUM 123")).toBe("PRLV SEPA EAU DE LA VILLE\nFacture  de mai\nRUM 123");
  });

  it("ne rend rien d'un texte qui n'était que le change, et ne touche pas un texte sans change", () => {
    expect(withoutFx("30 00 Usd 1 Euro 1 100000000")).toBe("");
    expect(withoutFx("30,00 USD / 1 euro = 1,100000000")).toBe("");
    expect(withoutFx("Carte 03 05 26 Atelier Nord Cb 1234")).toBe("Carte 03 05 26 Atelier Nord Cb 1234");
    expect(withoutFx(null)).toBe("");
  });
});

describe("fxOnly", () => {
  it("dit qu'un texte n'est que la ligne de change", () => {
    expect(fxOnly("30 00 Usd 1 Euro 1 100000000")).toBe(true);
    expect(fxOnly(" 42,50 PLN / 1 euro = 4,250000000 ")).toBe(true);
  });

  it("dit non dès qu'autre chose y est écrit, ou qu'il n'y a pas de change", () => {
    expect(fxOnly("Carte 03 05 26 Atelier Nord 30 00 Usd 1 Euro 1 100000000")).toBe(false);
    expect(fxOnly("Carte 03 05 26 Atelier Nord")).toBe(false);
    expect(fxOnly("")).toBe(false);
    expect(fxOnly(null)).toBe(false);
  });
});
