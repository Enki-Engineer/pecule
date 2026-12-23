import { describe, expect, it } from "vitest";
import { BY_HAND, NAME_MAX, handNamed, nameProblem, nameRestored, writtenName } from "./tx-name.ts";

const tx = (over: Partial<Parameters<typeof handNamed>[0]> = {}) => ({ label: "30 00 Usd 1 Euro 1 100000000", merchant: null, merchant_source: null, merchant_before: null, ...over });

describe("le nom tel qu'il s'écrit", () => {
  it("perd ses espaces du bord et ses suites d'espaces", () => {
    expect(writtenName("  Studio   Lumen \n")).toBe("Studio Lumen");
  });

  it("dit ce qui empêche de l'écrire", () => {
    expect(nameProblem("Studio Lumen")).toBeNull();
    expect(nameProblem("   ")).toBe("vide");
    expect(nameProblem("x".repeat(NAME_MAX))).toBeNull();
    expect(nameProblem("x".repeat(NAME_MAX + 1))).toBe("long");
    expect(nameProblem("Inconnu")).toBe("faux");
    expect(nameProblem(" unknown ")).toBe("faux");
  });
});

describe("nommer à la main", () => {
  it("pose le nom, sa marque et la clé du nom sur une opération que rien ne nomme", () => {
    expect(handNamed(tx(), " Studio  Lumen ")).toEqual({ merchant: "Studio Lumen", merchant_source: BY_HAND, merchant_before: null, label_key: "studio lumen" });
  });

  it("garde le nom d'avant, pour le rendre", () => {
    expect(handNamed(tx({ label: "Carte 05 03 26 Atl Nord Cb 1234", merchant: "Atl Nord" }), "Atelier Nord")).toEqual({
      merchant: "Atelier Nord",
      merchant_source: BY_HAND,
      merchant_before: "Atl Nord",
      label_key: "atelier nord",
    });
  });

  it("ne retient pas un faux nom comme nom d'avant", () => {
    expect(handNamed(tx({ merchant: "Inconnu" }), "Studio Lumen")?.merchant_before).toBeNull();
  });

  it("renommée, garde le nom d'avant le premier nom", () => {
    const first = handNamed(tx({ merchant: "Atl Nord" }), "Atelier")!;
    const second = handNamed({ label: tx().label, ...first }, "Atelier Nord")!;
    expect(second.merchant).toBe("Atelier Nord");
    expect(second.merchant_before).toBe("Atl Nord");
  });

  it("n'écrit rien quand l'opération porte déjà ce nom, donné à la main", () => {
    expect(handNamed(tx({ merchant: "Studio Lumen", merchant_source: BY_HAND }), "Studio Lumen")).toBeNull();
  });

  it("marque le nom qu'une source avait donné, quand le membre le redit", () => {
    expect(handNamed(tx({ merchant: "Studio Lumen" }), "Studio Lumen")).toEqual({ merchant: "Studio Lumen", merchant_source: BY_HAND, merchant_before: "Studio Lumen", label_key: "studio lumen" });
  });

  it("laisse au libellé la clé d'un nom trop court pour en faire une", () => {
    expect(handNamed(tx({ label: "Carte 05 03 26 Atelier Nord Cb 1234" }), "AN")?.label_key).toBe("atelier nord");
  });
});

describe("reprendre le nom d'origine", () => {
  it("rend le nom d'avant et sa clé", () => {
    expect(nameRestored(tx({ label: "Carte 05 03 26 Atl Nord Cb 1234", merchant: "Atelier Nord", merchant_source: BY_HAND, merchant_before: "Atl Nord" }))).toEqual({
      merchant: "Atl Nord",
      merchant_source: null,
      merchant_before: null,
      label_key: "atl nord",
    });
  });

  it("rend une opération sans nom à son libellé — sans clé, s'il n'est que la ligne de change", () => {
    expect(nameRestored(tx({ merchant: "Studio Lumen", merchant_source: BY_HAND }))).toEqual({ merchant: null, merchant_source: null, merchant_before: null, label_key: "" });
    expect(nameRestored(tx({ label: "Carte 05 03 26 Atelier Nord Cb 1234", merchant: "Atelier", merchant_source: BY_HAND }))?.label_key).toBe("atelier nord");
  });

  it("ne touche pas un nom que le membre n'a pas donné", () => {
    expect(nameRestored(tx({ merchant: "Atelier Nord" }))).toBeNull();
  });

  it("défait ce que nommer a fait", () => {
    const before = tx({ label: "Carte 05 03 26 Atl Nord Cb 1234", merchant: "Atl Nord" });
    const named = handNamed(before, "Atelier Nord")!;
    const back = nameRestored({ label: before.label, ...named })!;
    expect(back.merchant).toBe(before.merchant);
    expect(back.label_key).toBe("atl nord");
  });
});
