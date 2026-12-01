import { describe, expect, it } from "vitest";
import { NO_GROUP, asCommitmentAxis, commitmentSections, isCounted, monthlyOf, sectionKey } from "./commitments.ts";

const c = (label: string, type: string, group_name: string | null, amount: { monthly?: number; annual?: number }, status = "actif") => ({ label, type, group_name, status, monthly: amount.monthly ?? null, annual: amount.annual ?? null });

// Le foyer de la démo, en petit : quatre assurances rangées dans quatre groupes.
const list = [
  c("Crédit immobilier", "credit", "Logement", { monthly: 980 }),
  c("Assurance habitation", "assurance", "Logement", { monthly: 27.4 }),
  c("Assurance auto", "assurance", "Transports", { annual: 573.6 }),
  c("Mutuelle santé", "assurance", "Santé", { monthly: 61.9 }),
  c("Assurance du téléphone", "assurance", "Téléphonie", { monthly: 8.99 }),
  c("Forfait mobile", "abonnement", "Téléphonie", { monthly: 15.99 }),
  c("Ancienne assurance", "assurance", "Transports", { monthly: 52 }, "resilie"),
  c("Courses", "budget", null, { monthly: 1100 }),
];

describe("engagements du budget", () => {
  it("ramène un engagement au mois, et ne compte que ceux en cours", () => {
    expect(monthlyOf({ monthly: 12, annual: null })).toBe(12);
    expect(monthlyOf({ monthly: null, annual: 120 })).toBe(10);
    // Le montant mensuel l'emporte ; la base rend parfois un nombre écrit en texte.
    expect(monthlyOf({ monthly: "9.90", annual: "200" })).toBe(9.9);
    expect(monthlyOf({ monthly: null, annual: null })).toBe(0);
    expect(["actif", "a_verifier", "a_completer", "resilie", "non_compte"].filter((status) => isCounted({ status }))).toEqual(["actif", "a_verifier", "a_completer"]);
  });

  it("donne le total de toutes les assurances, d'où qu'elles soient rangées", () => {
    const byType = commitmentSections(list, "type");
    const insurance = byType.find((s) => s.key === "assurance")!;
    // Quatre contrats en cours ; le cinquième, résilié, reste dans la liste sans peser.
    expect(insurance.items).toHaveLength(5);
    expect(insurance.count).toBe(4);
    expect(insurance.monthly).toBe(146.09);
    expect(insurance.annual).toBe(1753.08);
    // La section la plus lourde d'abord.
    expect(byType.map((s) => s.key)).toEqual(["budget", "credit", "assurance", "abonnement"]);
  });

  it("range par groupe, les engagements sans groupe ensemble", () => {
    const byGroup = commitmentSections(list, "groupe");
    expect(byGroup.map((s) => s.key)).toEqual([NO_GROUP, "Logement", "Santé", "Transports", "Téléphonie"]);
    expect(byGroup.find((s) => s.key === "Logement")).toMatchObject({ count: 2, monthly: 1007.4, annual: 12088.8 });
    expect(byGroup.find((s) => s.key === "Transports")).toMatchObject({ count: 1, monthly: 47.8, annual: 573.6 });
    expect(sectionKey({ type: "budget", group_name: "  " }, "groupe")).toBe(NO_GROUP);
  });

  it("garde le même total quel que soit le rangement : celui des charges fixes", () => {
    const total = (axis: "groupe" | "type") => Math.round(commitmentSections(list, axis).reduce((s, x) => s + x.monthly, 0) * 100) / 100;
    expect(total("type")).toBe(total("groupe"));
    expect(total("type")).toBe(2242.08);
    expect(commitmentSections(list, "type").reduce((n, s) => n + s.count, 0)).toBe(7);
  });

  it("retombe sur le rangement par groupe pour une valeur inconnue", () => {
    expect(asCommitmentAxis("type")).toBe("type");
    expect(asCommitmentAxis("groupe")).toBe("groupe");
    expect(asCommitmentAxis(null)).toBe("groupe");
    expect(asCommitmentAxis("autre")).toBe("groupe");
  });
});
