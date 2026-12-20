import { describe, expect, it } from "vitest";
import { borne, chargeReading, chargeShown, payerChoices, taxCharge, taxPayerOf } from "./property-tax.ts";

describe("taxe foncière à la charge du membre", () => {
  it("par la règle : rien pour un nu-propriétaire, la quote-part sinon", () => {
    expect(taxCharge({ payer: null, share: 1, right: "pleine", held: 1 })).toEqual({ payer: null, rate: 1, basis: "entier" });
    expect(taxCharge({ payer: null, share: 0.5, right: "pleine", held: 1 })).toEqual({ payer: null, rate: 0.5, basis: "part" });
    expect(taxCharge({ payer: null, share: 1 / 3, right: "nue", held: 1 / 3 })).toEqual({ payer: null, rate: 0, basis: "nue" });
    expect(taxCharge({ payer: null, share: 1, right: "usufruit", held: 1 })).toEqual({ payer: null, rate: 1, basis: "usufruit" });
    expect(taxCharge({ payer: null, share: 0.25, right: "usufruit", held: 0.25 }).rate).toBe(0.25);
  });

  it("par le choix du foyer : en entier, pour la quote-part, pas du tout", () => {
    // Un tiers d'un bien à soi seul, payé en entier : toute la taxe.
    expect(taxCharge({ payer: "tout", share: 1 / 3, right: "pleine", held: 1 / 3 })).toEqual({ payer: "tout", rate: 1, basis: "choix-tout" });
    // Un nu-propriétaire qui paie quand même sa part.
    expect(taxCharge({ payer: "part", share: 1 / 3, right: "nue", held: 1 / 3 })).toEqual({ payer: "part", rate: 1 / 3, basis: "choix-part" });
    expect(taxCharge({ payer: "rien", share: 1, right: "pleine", held: 1 })).toEqual({ payer: "rien", rate: 0, basis: "choix-rien" });
  });

  it("un bien commun payé en entier se répartit entre les membres, d'après leurs parts", () => {
    // Deux membres qui détiennent chacun un quart d'un bien : la moitié de la taxe chacun.
    expect(taxCharge({ payer: "tout", share: 0.25, right: "pleine", held: 0.5 }).rate).toBe(0.5);
    // 60 et 40 : chacun selon sa part, et la somme fait la taxe.
    const a = taxCharge({ payer: "tout", share: 0.3, right: "pleine", held: 0.5 }).rate;
    const b = taxCharge({ payer: "tout", share: 0.2, right: "pleine", held: 0.5 }).rate;
    expect(a).toBeCloseTo(0.6, 10);
    expect(a + b).toBeCloseTo(1, 10);
    // Celui qui ne détient rien du bien ne paie rien, quel que soit le choix.
    expect(taxCharge({ payer: "tout", share: 0, right: "pleine", held: 1 }).rate).toBe(0);
    expect(taxCharge({ payer: "tout", share: 0, right: "pleine", held: 0 }).rate).toBe(0);
  });

  it("ce qui n'est pas un choix connu est la règle, et une part folle est bornée", () => {
    expect(taxPayerOf("autre")).toBeNull();
    expect(taxPayerOf(null)).toBeNull();
    expect(taxCharge({ payer: "autre", share: 0.5, right: "pleine", held: 0.5 }).basis).toBe("part");
    expect(taxCharge({ payer: null, share: 4, right: "pleine", held: 4 }).rate).toBe(1);
    expect(taxCharge({ payer: null, share: Number.NaN, right: "pleine", held: 1 }).rate).toBe(0);
  });

  it("ne se dit que là où la taxe n'est pas simplement celle du membre", () => {
    expect(chargeShown(taxCharge({ payer: null, share: 1, right: "pleine", held: 1 }))).toBe(false);
    expect(chargeShown(taxCharge({ payer: null, share: 0.5, right: "pleine", held: 1 }))).toBe(true);
    expect(chargeShown(taxCharge({ payer: null, share: 1, right: "usufruit", held: 1 }))).toBe(true);
    expect(chargeShown(taxCharge({ payer: "tout", share: 1, right: "pleine", held: 1 }))).toBe(true);
    expect(chargeShown(null)).toBe(false);
    expect(chargeShown(undefined)).toBe(false);
  });

  it("le montant à la charge est la part de l'avis, au centime", () => {
    expect(borne(1480, { rate: 1 / 3 })).toBe(493.33);
    expect(borne("1480.00", { rate: 0.5 })).toBe(740);
    expect(borne(1480, { rate: 0 })).toBe(0);
    expect(borne(null, { rate: 1 })).toBeNull();
    expect(borne("", { rate: 1 })).toBeNull();
  });

  it("l'assistant lit une phrase qui dit pourquoi, combien, et par où cela se change", () => {
    const nue = chargeReading(taxCharge({ payer: null, share: 1 / 3, right: "nue", held: 1 / 3 }), { year: 2026, total: "1 480,00 €", mine: "0,00 €" });
    expect(nue).toContain("usufruitier");
    expect(nue).toContain("1 480,00 €");
    expect(nue).toContain("0,00 €");
    expect(nue).toContain("update_property");
    expect(chargeReading(taxCharge({ payer: null, share: 0.5, right: "pleine", held: 1 }))).toContain("50 %");
    expect(chargeReading(taxCharge({ payer: "rien", share: 1, right: "pleine", held: 1 }))).toContain("quelqu'un d'autre");
    // Un bien entier à soi : rien à changer, rien à suggérer.
    expect(chargeReading(taxCharge({ payer: null, share: 1, right: "pleine", held: 1 }))).not.toContain("update_property");
  });

  it("la feuille ne propose que les choix qui changent ce qui est compté, et celui que la fiche porte", () => {
    // Une quote-part en pleine propriété : « pour ma quote-part » est déjà la règle.
    expect(payerChoices({ current: null, share: 1 / 3, right: "pleine", held: 1 / 3 })).toEqual([null, "tout", "rien"]);
    // Une nue-propriété : la règle ne compte rien, « quelqu'un d'autre » ne dirait rien de plus.
    expect(payerChoices({ current: null, share: 1 / 3, right: "nue", held: 1 / 3 })).toEqual([null, "tout", "part"]);
    // Un bien entier à soi : seul « quelqu'un d'autre » change quelque chose.
    expect(payerChoices({ current: null, share: 1, right: "pleine", held: 1 })).toEqual([null, "rien"]);
    // Un bien commun que le foyer détient en entier, moitié chacun : « le foyer, en entier » est déjà la règle.
    expect(payerChoices({ current: null, share: 0.5, right: "pleine", held: 1 })).toEqual([null, "rien"]);
    // Le choix déjà fait reste proposé, même s'il ne change plus rien.
    expect(payerChoices({ current: "part", share: 0.5, right: "pleine", held: 0.5 })).toEqual([null, "tout", "part", "rien"]);
    expect(payerChoices({ current: "ailleurs", share: 1, right: "pleine", held: 1 })).toEqual([null, "rien"]);
  });

  it("un bien qu'une société détient : c'est elle qui paie, quelle que soit la part qu'on a d'elle", () => {
    // Toutes les parts d'une SCI, ou un quart : rien à la charge du membre — la 1.135.0 lui comptait sa part.
    expect(taxCharge({ payer: null, share: 1, right: "pleine", held: 1, company: true })).toEqual({ payer: null, rate: 0, basis: "societe" });
    expect(taxCharge({ payer: null, share: 0.25, right: "pleine", held: 0.25, company: true })).toEqual({ payer: null, rate: 0, basis: "societe" });
    // Des parts démembrées : la société paie toujours.
    expect(taxCharge({ payer: null, share: 0.25, right: "usufruit", held: 0.25, company: true }).basis).toBe("societe");
    expect(taxCharge({ payer: null, share: 0.25, right: "nue", held: 0.25, company: true }).basis).toBe("societe");
    // Le choix du foyer l'emporte, comme ailleurs.
    expect(taxCharge({ payer: "part", share: 0.25, right: "pleine", held: 0.25, company: true })).toEqual({ payer: "part", rate: 0.25, basis: "choix-part" });
    expect(taxCharge({ payer: "tout", share: 0.25, right: "pleine", held: 0.25, company: true })).toEqual({ payer: "tout", rate: 1, basis: "choix-tout" });
    expect(taxCharge({ payer: "rien", share: 1, right: "pleine", held: 1, company: true }).basis).toBe("choix-rien");
    // Sans société, rien ne change.
    expect(taxCharge({ payer: null, share: 0.25, right: "pleine", held: 0.25, company: false })).toEqual({ payer: null, rate: 0.25, basis: "part" });
  });

  it("ce bien-là se dit, se lit et se choisit : même détenu « en entier », la taxe n'est pas celle du membre", () => {
    const whole = taxCharge({ payer: null, share: 1, right: "pleine", held: 1, company: true });
    expect(chargeShown(whole)).toBe(true);
    expect(borne(1480, whole)).toBe(0);
    const read = chargeReading(whole, { year: 2026, total: "1 480,00 €", mine: "0,00 €" });
    expect(read).toContain("société");
    expect(read).toContain("rien n'est à sa charge");
    expect(read).not.toContain("à lui en entier");
    expect(read).toContain("update_property");
    // « Quelqu'un d'autre » ne dirait rien de plus que la règle ; les deux autres choix comptent quelque chose.
    expect(payerChoices({ current: null, share: 1, right: "pleine", held: 1, company: true })).toEqual([null, "tout", "part"]);
    expect(payerChoices({ current: null, share: 0.25, right: "pleine", held: 0.25, company: true })).toEqual([null, "tout", "part"]);
    expect(payerChoices({ current: "rien", share: 0.25, right: "pleine", held: 0.25, company: true })).toEqual([null, "tout", "part", "rien"]);
  });
});
