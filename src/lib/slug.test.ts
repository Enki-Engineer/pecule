import { describe, expect, it } from "vitest";
import { slug } from "./slug.ts";

describe("identifiant tiré d'un nom", () => {
  it("retire les accents, la casse et la ponctuation", () => {
    expect(slug("Studio d'Angers")).toBe("studio-d-angers");
    expect(slug("  Résidence principale (Nantes)  ")).toBe("residence-principale-nan");
    expect(slug("Crédit Agricole", 14)).toBe("credit-agricol");
  });

  it("ne rend rien pour un nom sans lettre ni chiffre : à l'appelant de prévoir un repli", () => {
    expect(slug("—")).toBe("");
    expect(slug("🏡")).toBe("");
  });
});
