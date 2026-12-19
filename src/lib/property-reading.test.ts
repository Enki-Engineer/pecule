import { describe, expect, it } from "vitest";
import { memberPart, shareFromPercent } from "./properties.ts";
import { heavierLoans, loanCounted, propertyCounted, propertyReading, type ReadFigures, type ReadLoan } from "./property-reading.ts";

const money = (v: number) => `${v.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`.replace(/[\u202f\u00a0]/g, " ");

/** Les chiffres d'un bien, comme la fiche les rend : `mine` par la règle du patrimoine. */
function figures(o: { value: number | null; share: number; rent?: number | null; charges?: number | null; loans?: ReadLoan[]; right?: ReadFigures["right"] }): ReadFigures {
  const right = o.right ?? { kind: "pleine", rate: 1 };
  const loans = o.loans ?? [];
  return { value: o.value, share: o.share, right, rent: o.rent ?? null, loans, mine: memberPart({ value: o.value, share: o.share, rent: o.rent ?? null, charges: o.charges ?? null, loans, right }) };
}

const TIERS = shareFromPercent("1/3")!;

describe("ce que le patrimoine compte d'un bien, dit à l'assistant", () => {
  it("dit le bien entier, la quote-part, et ce que vaut un droit démembré", () => {
    expect(propertyCounted(figures({ value: 300_000, share: 1 }), money)).toBe("Le patrimoine du membre compte ce bien en entier : 300 000,00 €.");
    expect(propertyCounted(figures({ value: 300_000, share: 0.5 }), money)).toBe("Le patrimoine du membre en compte 150 000,00 € : sa quote-part de 50 % d'un bien de 300 000,00 €.");
    // Un tiers est un tiers : 100 000, pas 99 990.
    expect(propertyCounted(figures({ value: 300_000, share: TIERS }), money)).toBe("Le patrimoine du membre en compte 100 000,00 € : sa quote-part de 33,33 % d'un bien de 300 000,00 €.");
    expect(propertyCounted(figures({ value: 300_000, share: TIERS, right: { kind: "nue", rate: 0.6 } }), money)).toBe(
      "Le patrimoine du membre en compte 60 000,00 € : sa quote-part de 33,33 % d'un bien de 300 000,00 € (100 000,00 € en pleine propriété), détenue en nue-propriété, qui vaut 60 % de la pleine propriété.",
    );
    expect(propertyCounted(figures({ value: 300_000, share: 1, right: { kind: "usufruit", rate: 0.4 } }), money)).toBe(
      "Le patrimoine du membre en compte 120 000,00 € : le bien de 300 000,00 €, détenu en usufruit, qui vaut 40 % de la pleine propriété.",
    );
  });

  it("dit ce qui n'est pas compté : aucune part, aucune valeur", () => {
    expect(propertyCounted(figures({ value: 300_000, share: 0 }), money)).toMatch(/aucune part/);
    expect(propertyCounted(figures({ value: null, share: 0.5 }), money)).toMatch(/pas renseignée/);
  });
});

describe("la fiche d'un bien, lue par l'assistant", () => {
  it("n'ajoute rien à un bien compté en entier", () => {
    expect(propertyReading(figures({ value: 300_000, share: 1, rent: 900, loans: [{ name: "Prêt immobilier", remaining: 120_000, monthly: 800, share: 1 }] }), money)).toBeNull();
  });

  it("sépare les chiffres du bien entier de ce qui revient au membre", () => {
    const text = propertyReading(figures({ value: 300_000, share: 0.5, rent: 1_000, charges: 100, loans: [{ name: "Prêt immobilier", remaining: 120_000, monthly: 800, share: 0.5 }] }), money)!;
    expect(text).toMatch(/^value, debt, equity, monthlyLoans, grossYield et monthlyCashflow sont ceux du bien entier/);
    expect(text).toContain("en compte 150 000,00 €");
    expect(text).toContain("60 000,00 € de capital restant dû lui sont comptés, et 400,00 € de mensualités");
    expect(text).toContain("Du loyer, 500,00 € par mois lui reviennent, et 50,00 € une fois ses charges et ses mensualités retirées");
    expect(text).not.toMatch(/À vérifier/);
  });

  it("ne prête ni loyer ni cash-flow à un nu-propriétaire", () => {
    const text = propertyReading(figures({ value: 300_000, share: TIERS, rent: 1_200, right: { kind: "nue", rate: 0.6 } }), money)!;
    expect(text).toContain("en compte 60 000,00 €");
    expect(text).toContain("Nu-propriétaire, il ne touche pas le loyer");
    expect(text).not.toMatch(/Du loyer/);
    // L'usufruitier, lui, le touche.
    expect(propertyReading(figures({ value: 300_000, share: 1, rent: 1_200, right: { kind: "usufruit", rate: 0.4 } }), money)).toContain("Du loyer, 1 200,00 € par mois lui reviennent");
  });

  it("signale un crédit compté pour une part plus grande que le bien", () => {
    const loans = [
      { name: "Prêt immobilier", remaining: 120_000, monthly: 800, share: 1 },
      { name: "Prêt à taux zéro", remaining: 40_000, monthly: 0, share: 0.5 },
      { name: "Prêt soldé", remaining: 0, monthly: null, share: 1 },
    ];
    const f = figures({ value: 300_000, share: 0.5, loans });
    expect(heavierLoans(f).map((l) => l.name)).toEqual(["Prêt immobilier"]);
    const text = propertyReading(f, money)!;
    expect(text).toContain("140 000,00 € de capital restant dû lui sont comptés");
    expect(text).toContain("À vérifier avec lui : « Prêt immobilier » (100 %) compte pour une part plus grande que le bien (50 %)");
    expect(text).toContain("update_loan");
    // Un bien à soi dont un crédit est partagé : rien à signaler, mais la fiche se lit quand même par sa part.
    const own = figures({ value: 300_000, share: 1, loans: [{ name: "Prêt immobilier", remaining: 120_000, monthly: 800, share: 0.5 }] });
    expect(heavierLoans(own)).toEqual([]);
    expect(propertyReading(own, money)).toContain("60 000,00 € de capital restant dû");
  });

  it("s'arrête à « aucune part » pour un bien commun dont le membre ne détient rien", () => {
    const text = propertyReading(figures({ value: 300_000, share: 0, rent: 900, loans: [{ name: "Prêt immobilier", remaining: 120_000, monthly: 800, share: 1 }] }), money)!;
    expect(text).toMatch(/aucune part de ce bien : rien n'en est compté dans son patrimoine\.$/);
  });
});

describe("ce que le patrimoine compte d'un crédit, dit à l'assistant", () => {
  it("dit le crédit entier, la part, ou rien", () => {
    expect(loanCounted({ remaining: 120_000, share: 1 }, money)).toBe("Les dettes du membre comptent ce crédit en entier : 120 000,00 € de capital restant dû.");
    expect(loanCounted({ remaining: 120_000, share: 0.5 }, money)).toBe("Les dettes du membre en comptent 60 000,00 € : sa part de 50 % d'un capital restant dû de 120 000,00 €.");
    expect(loanCounted({ remaining: 120_000, share: TIERS }, money)).toContain("en comptent 40 000,00 €");
    expect(loanCounted({ remaining: 120_000, share: 0 }, money)).toMatch(/aucune part de ce crédit/);
  });
});
