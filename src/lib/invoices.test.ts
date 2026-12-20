import { describe, expect, it } from "vitest";
import { paymentQuery, scoreCandidate, splitPlan, type SplitItem } from "./invoices.ts";

const item = (label: string, amount: number | null, category_id: string | null): SplitItem => ({ label, amount, category_id });

describe("l'opération que le membre désigne lui-même", () => {
  it("lit un jour écrit comme l'écran l'écrit, le jour d'abord et avec son année", () => {
    const day = { day: "2026-11-05", amount: null, words: [] };
    expect(paymentQuery("05/11/2026")).toEqual(day);
    expect(paymentQuery("5/11/2026")).toEqual(day);
    expect(paymentQuery("05.11.2026")).toEqual(day);
    expect(paymentQuery("05.11.26")).toEqual(day);
    expect(paymentQuery("2026-11-05")).toEqual(day);
    expect(paymentQuery("  05/11/2026  ")).toEqual(day);
  });

  it("lit un montant sans son signe, dans l'écriture de chaque langue", () => {
    expect(paymentQuery("420")).toEqual({ day: null, amount: 420, words: ["420"] });
    expect(paymentQuery("-420")?.amount).toBe(420);
    expect(paymentQuery("420,00")?.amount).toBe(420);
    expect(paymentQuery("420.5")?.amount).toBe(420.5);
    expect(paymentQuery("1 229,90")?.amount).toBe(1229.9);
    expect(paymentQuery("1.229,90")?.amount).toBe(1229.9);
    expect(paymentQuery("1,229.90")?.amount).toBe(1229.9);
    expect(paymentQuery("1 229,90 €")).toEqual({ day: null, amount: 1229.9, words: ["1 229,90 €"] });
  });

  it("ne prend pas un montant pour un jour, ni l'inverse", () => {
    // Sans année, ce n'est pas un jour : onze euros et cinq centimes… ou cinq et onze.
    expect(paymentQuery("05.11")).toMatchObject({ day: null, amount: 5.11 });
    expect(paymentQuery("2026")).toMatchObject({ day: null, amount: 2026 });
    // Un jour qui n'existe pas n'en est pas un.
    expect(paymentQuery("31/02/2026")?.day).toBeNull();
    // Un jour suivi d'un mot est une recherche de mots.
    expect(paymentQuery("05/11/2026 virement")).toEqual({ day: null, amount: null, words: ["05/11/2026", "virement"] });
  });

  it("cherche des mots sinon, chacun à part", () => {
    expect(paymentQuery("virement  Camille")).toEqual({ day: null, amount: null, words: ["virement", "Camille"] });
    expect(paymentQuery("un deux trois quatre cinq six sept huit")?.words).toHaveLength(6);
    // Zéro n'est le montant d'aucune opération : c'est un texte.
    expect(paymentQuery("0")).toEqual({ day: null, amount: null, words: ["0"] });
  });

  it("ne cherche rien sans saisie", () => {
    expect(paymentQuery("")).toBeNull();
    expect(paymentQuery("   ")).toBeNull();
  });

  it("retrouve ce que le rapprochement ne propose pas : un autre montant, un autre marchand, des mois plus tard", () => {
    // Un téléphone acheté d'occasion à un particulier, avec la facture du premier acheteur.
    const inv = { invoice_date: "2025-03-08", total: 420, merchant: "Téléphones de Nantes" };
    const paid = { id: "v", date: "2026-11-05", amount: -400, label: "Virement Camille Martin" };
    expect(scoreCandidate(inv, paid)).toBeNull();
    expect(paymentQuery("400")?.amount).toBe(-paid.amount);
  });
});

describe("ce que le lien fait de la catégorie de l'opération", () => {
  it("laisse la catégorie que le membre a choisie", () => {
    expect(splitPlan(-400, false, [item("Téléphone", 420, "B1-05")])).toEqual({ kind: "garde", why: "choix" });
    // Même si les articles ne sont pas tous classés : c'est son choix qui est dit.
    expect(splitPlan(-400, false, [item("Téléphone", 420, null)])).toEqual({ kind: "garde", why: "choix" });
  });

  it("ne change rien tant que tous les articles n'ont pas leur catégorie", () => {
    expect(splitPlan(-400, true, [])).toEqual({ kind: "garde", why: "articles" });
    expect(splitPlan(-400, true, [item("Téléphone", 420, null)])).toEqual({ kind: "garde", why: "articles" });
    expect(splitPlan(-400, true, [item("Téléphone", 420, "B1-05"), item("Coque", 20, null)])).toEqual({ kind: "garde", why: "articles" });
  });

  it("donne à l'opération la catégorie de ses articles quand ils n'en ont qu'une", () => {
    expect(splitPlan(-400, true, [item("Téléphone", 420, "B1-05")])).toEqual({ kind: "categorie", category: "B1-05" });
    expect(splitPlan(-400, true, [item("Téléphone", 420, "B1-05"), item("Chargeur", 30, "B1-05")])).toEqual({ kind: "categorie", category: "B1-05" });
  });

  it("ventile le montant de l'opération, pas celui de la facture, la plus grosse ligne d'abord", () => {
    // Facture de 150 payée 75 : chaque catégorie reçoit sa part de ce qui a été payé.
    const plan = splitPlan(-75, true, [item("Câble", 50, "B4-02"), item("Lampe", 60, "B3-01"), item("Ampoule", 40, "B3-01")]);
    expect(plan).toEqual({
      kind: "ventilation",
      category: "B3-01",
      parts: [
        { category: "B3-01", label: "Lampe · Ampoule", amount: -50 },
        { category: "B4-02", label: "Câble", amount: -25 },
      ],
    });
  });

  it("porte l'arrondi sur la plus grosse ligne : la somme est celle de l'opération", () => {
    const plan = splitPlan(-100, true, [item("Un", 10, "B1-01"), item("Deux", 10, "B2-01"), item("Trois", 10, "B3-01")]);
    if (plan.kind !== "ventilation") throw new Error("ventilation attendue");
    expect(plan.parts.map((p) => p.amount)).toEqual([-33.34, -33.33, -33.33]);
    expect(Math.round(plan.parts.reduce((s, p) => s + p.amount, 0) * 100)).toBe(-10000);
  });

  it("compte un avoir comme un article, et ne ventile pas des articles sans montant", () => {
    const plan = splitPlan(60, true, [item("Retour lampe", -40, "B3-01"), item("Retour câble", -20, "B4-02")]);
    expect(plan.kind === "ventilation" && plan.parts.map((p) => p.amount)).toEqual([40, 20]);
    expect(splitPlan(-60, true, [item("Lampe", null, "B3-01"), item("Câble", null, "B4-02")])).toEqual({ kind: "categorie", category: "B3-01" });
  });

  it("coupe le libellé d'une ligne à la place que la base lui donne", () => {
    const plan = splitPlan(-90, true, [item("x".repeat(200), 60, "B3-01"), item("y".repeat(200), 20, "B3-01"), item("Câble", 10, "B4-02")]);
    expect(plan.kind === "ventilation" && plan.parts[0].label).toHaveLength(255);
  });
});
