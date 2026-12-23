import { describe, expect, it } from "vitest";
import { plainLabel, relabelled, type Labelled } from "./label-repair.ts";

// Données fictives : aucun marchand, montant ni cours réel.
const op = (label: string, merchant: string | null = null, bank_label: string | null = null, label_key: string | null = null): Labelled => ({ label, merchant, bank_label, label_key });
const FX = "30 00 Usd 1 Euro 1 100000000";

describe("plainLabel", () => {
  it("retire la ligne de change d'un libellé qui nomme le marchand", () => {
    expect(plainLabel(`${FX} Carte 03 05 26 Atelier Nord`, null)).toBe("Carte 03 05 26 Atelier Nord");
    expect(plainLabel(`Carte 03 05 26 Atelier Nord Cb 1234 ${FX}`, null)).toBe("Carte 03 05 26 Atelier Nord Cb 1234");
  });

  it("prend le marchand dans le libellé de la banque quand le libellé n'est que le change", () => {
    expect(plainLabel(FX, "CARTE 03/05/26 ATELIER NORD 30,00 USD / 1 euro = 1,100000000")).toBe("Carte 03 05 26 Atelier Nord");
    expect(plainLabel(FX, "CARTE 03/05/26 Atelier Nord CB*1234\n30,00 USD / 1 euro = 1,100000000")).toBe("Carte 03 05 26 Atelier Nord Cb 1234");
    expect(plainLabel(FX, "Carte 03 05 26 Atelier Nord Cb 1234 30 00 Usd 1 Euro 1 100000000")).toBe("Carte 03 05 26 Atelier Nord Cb 1234");
    expect(plainLabel(FX, "30,00 USD / 1 euro = 1,100000000 CARTE 03/05/26 ATELIER NORD")).toBe("Carte 03 05 26 Atelier Nord");
  });

  it("ne devine rien : sans libellé de banque qui nomme quelqu'un, le libellé reste", () => {
    expect(plainLabel(FX, null)).toBe(FX);
    expect(plainLabel(FX, "")).toBe(FX);
    expect(plainLabel(FX, "30,00 USD / 1 euro = 1,100000000")).toBe(FX);
  });

  it("ne touche pas un libellé sans ligne de change", () => {
    expect(plainLabel("Carte 03 05 26 Atelier Nord Cb 1234", "CARTE 03/05/26 AUTRE CHOSE")).toBe("Carte 03 05 26 Atelier Nord Cb 1234");
    expect(plainLabel("Prlv Sepa Eau De La Ville", null)).toBe("Prlv Sepa Eau De La Ville");
  });
});

describe("relabelled", () => {
  it("retire un faux nom et rend à l'opération la clé de son libellé", () => {
    expect(relabelled(op("Carte 03 05 26 Atelier Nord Cb 1234", "Inconnu", null, "inconnu"))).toEqual({ label: "Carte 03 05 26 Atelier Nord Cb 1234", merchant: null, label_key: "atelier nord" });
    expect(relabelled(op("Vir Sepa Employeur Sa", "Unknown", null, "unknown"))).toEqual({ label: "Vir Sepa Employeur Sa", merchant: null, label_key: "employeur sa" });
  });

  it("répare un achat en devise d'après le libellé de la banque, faux nom compris", () => {
    expect(relabelled(op(FX, "Inconnu", "Carte 03 05 26 Atelier Nord Cb 1234 30 00 Usd 1 Euro 1 100000000", "inconnu"))).toEqual({ label: "Carte 03 05 26 Atelier Nord Cb 1234", merchant: null, label_key: "atelier nord" });
    expect(relabelled(op(FX, null, "CARTE 03/05/26 ATELIER NORD 30,00 USD / 1 euro = 1,100000000", "usd euro"))).toEqual({ label: "Carte 03 05 26 Atelier Nord", merchant: null, label_key: "atelier nord" });
    expect(relabelled(op(`${FX} Carte 03 05 26 Atelier Nord`, null, null, "usd euro carte atelier nord"))).toEqual({ label: "Carte 03 05 26 Atelier Nord", merchant: null, label_key: "atelier nord" });
  });

  it("laisse sans clé l'achat en devise que rien ne nomme, et garde le vrai nom d'un autre", () => {
    expect(relabelled(op(FX, null, null, "usd euro"))).toEqual({ label: FX, merchant: null, label_key: "" });
    expect(relabelled(op(FX, "Inconnu", null, "inconnu"))).toEqual({ label: FX, merchant: null, label_key: "" });
    // Nommé pour de bon : rien à changer.
    expect(relabelled(op(FX, "Atelier Nord", null, "atelier nord"))).toBeNull();
    // Nommé pour de bon, et la banque nomme le marchand : le libellé est réparé, le nom et sa clé restent.
    expect(relabelled(op(FX, "Atelier Nord", "CARTE 03/05/26 ATL NRD 30,00 USD / 1 euro = 1,100000000", "atelier nord"))).toEqual({ label: "Carte 03 05 26 Atl Nrd", merchant: "Atelier Nord", label_key: "atelier nord" });
  });

  it("ne rend rien pour une opération qui n'a aucun des deux défauts", () => {
    expect(relabelled(op("Carte 03 05 26 Atelier Nord Cb 1234", null, "CARTE 03/05/26 ATELIER NORD CB*1234", "atelier nord"))).toBeNull();
    expect(relabelled(op("Prlv Sepa Eau De La Ville", "Eau de la ville", null, "eau de la ville"))).toBeNull();
  });

  it("rejouée sur ce qu'elle rend, ne change plus rien", () => {
    const cases = [op(FX, "Inconnu", "Carte 03 05 26 Atelier Nord Cb 1234 30 00 Usd 1 Euro 1 100000000", "inconnu"), op(FX, null, null, "usd euro"), op(`${FX} Carte 03 05 26 Atelier Nord`, "Unknown", null, "unknown"), op("Vir Sepa Employeur Sa", "Inconnu", null, "inconnu")];
    for (const c of cases) {
      const once = relabelled(c)!;
      expect(once, c.label).not.toBeNull();
      expect(relabelled({ ...once, bank_label: c.bank_label }), c.label).toBeNull();
    }
  });
});
