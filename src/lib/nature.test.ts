import { describe, expect, it } from "vitest";
import { labelShape, merchantName, natureOf, natureSql, shapeRegex } from "./nature.ts";

describe("natureOf", () => {
  it("reconnaît les natures des débits", () => {
    expect(natureOf("Carte 11 10 26 Mcdonald S Cb 1234", -11.6)).toBe("carte");
    expect(natureOf("45 00 Pln 1 Euro 4 200000001", -10.5)).toBe("carte");
    expect(natureOf("4400001 Ech0000001 Prt20260612", -615.4)).toBe("prelevement");
    expect(natureOf("640200 4600000000000000000000001", -210)).toBe("prelevement");
    expect(natureOf("000050000001 Pretlog", -128.3)).toBe("prelevement");
    expect(natureOf("Prlv Sepa Ouest Telecom", -9.9)).toBe("prelevement");
    expect(natureOf("Vir Inst Camille Durand", -510)).toBe("virement");
    expect(natureOf("Réf Sct300000000000000000000001", -5000)).toBe("virement");
    expect(natureOf("M Martin Alex Ou Mme Durand", -1500)).toBe("virement");
    expect(natureOf("P000002 Martin Durand Charges Lots", -1250.4)).toBe("virement");
    expect(natureOf("Relevé Différé Carte 4000 1305", -980.5)).toBe("interne");
    expect(natureOf("Retrait Dab 12 10 26 Nantes", -40)).toBe("retrait");
  });
  it("reconnaît les crédits", () => {
    expect(natureOf("Avoir 12 10 26 Amazon", 19.99)).toBe("remboursement");
    expect(natureOf("Identif0012026 06 05", 2150)).toBe("entree");
    expect(natureOf("Relevé Différé Carte 4000 1305", 99.8)).toBe("interne");
  });
  it("produit une expression SQL", () => {
    expect(natureSql()).toContain("REGEXP '^carte '");
  });
});

describe("labelShape / shapeRegex", () => {
  it("donne la même forme aux prélèvements d'un même créancier", () => {
    expect(labelShape("4400001 Ech0000001 Prt20260612")).toBe(labelShape("4410901 Ech0000020 Prt20261012"));
    expect(labelShape("640220 46500000000000000000001")).toBe(labelShape("640220 46400000000000000000002"));
  });
  it("distingue des créanciers différents", () => {
    const fibre = new RegExp(shapeRegex(labelShape("512340 46300000000000000000003")));
    expect(fibre.test("512340 46300000000000000000003")).toBe(true);
    expect(fibre.test("640220 46500000000000000000001")).toBe(false);
    expect(fibre.test("690500000000000004 222")).toBe(false);
    const energie = new RegExp(shapeRegex(labelShape("05210 N2200000000000001")));
    expect(energie.test("05210 n2200000000000002")).toBe(true);
    expect(energie.test("07720 n2200000000000003")).toBe(false);
  });
  it("garde les mots tels quels", () => {
    const re = new RegExp(shapeRegex(labelShape("000050000001 Pretlog")));
    expect(re.test("000050000002 pretlog")).toBe(true);
    expect(re.test("carte 11 10 26 pretlog")).toBe(false);
  });
});

describe("merchantName", () => {
  it("nettoie un libellé de carte", () => {
    expect(merchantName("Carte 11 10 26 Mcdonald S Cb 1234")).toBe("Mcdonald S");
    expect(merchantName("Carte 10 10 26 Curabet Mireille")).toBe("Curabet Mireille");
    expect(merchantName("Carte 01 11 26 Amazon Payments", "Amazon")).toBe("Amazon");
  });
});

describe("merchantName, faux nom et ligne de change", () => {
  it("ne prend pas un faux nom pour un marchand", () => {
    expect(merchantName("Carte 03 05 26 Atelier Nord Cb 1234", "Inconnu")).toBe("Atelier Nord");
    expect(merchantName("Carte 03 05 26 Atelier Nord Cb 1234", "Unknown")).toBe("Atelier Nord");
    expect(merchantName("Carte 03 05 26 Atl Nrd", "Atelier Nord")).toBe("Atelier Nord");
  });

  it("ne garde pas la ligne de change dans le nom", () => {
    expect(merchantName("30 00 Usd 1 Euro 1 100000000 Carte 03 05 26 Atelier Nord")).toBe("Atelier Nord");
    expect(merchantName("Carte 03 05 26 Atelier Nord Cb 1234 30 00 Usd 1 Euro 1 100000000")).toBe("Atelier Nord");
  });

  it("garde la nature d'un achat par carte avant et après la réparation de son libellé", () => {
    expect(natureOf("30 00 Usd 1 Euro 1 100000000", -27.27)).toBe("carte");
    expect(natureOf("Carte 03 05 26 Atelier Nord", -27.27)).toBe("carte");
  });
});
