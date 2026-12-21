import { describe, expect, it } from "vitest";
import { COMMITMENT_TYPE_IDS, COMMITMENT_TYPE_LABELS, GROUP_NAME_MAX, NO_GROUP, asCommitmentAxis, commitmentSections, designates, hasMotif, identityPatch, isCounted, lastSeen, monthlyOf, sectionKey, typeLabelOf } from "./commitments.ts";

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

describe("les opérations d'un engagement", () => {
  const byPattern = (match_pattern: string | null) => ({ label: "Énergie nantaise — électricité et gaz", label_regex: null, match_pattern });
  const named = { label: "Prêt du studio", label_regex: "^[0-9]{7} +od[0-9]+$", match_pattern: "banque du port" };
  const op = (labelKey: string, merchant: string | null = null) => ({ labelKey, merchant });

  it("désigne par son motif, cherché n'importe où dans la clé de libellé, sans égard aux accents ni aux majuscules", () => {
    expect(designates(byPattern("energie nantaise"), op("prlv sepa energie nantaise 0042"))).toBe(true);
    expect(designates(byPattern("Énergie Nantaise"), op("prlv sepa energie nantaise"))).toBe(true);
    expect(designates(byPattern("energie nantaise"), op("prlv sepa energies de nantes"))).toBe(false);
    // Comme LIKE : « % » vaut n'importe quelle suite, « _ » un signe, et le reste se lit à la lettre.
    expect(designates(byPattern("energie%nantaise"), op("energie verte nantaise"))).toBe(true);
    expect(designates(byPattern("energie_nantaise"), op("energie-nantaise"))).toBe(true);
    expect(designates(byPattern("energie_nantaise"), op("energienantaise"))).toBe(false);
    expect(designates(byPattern("a.b"), op("axb"))).toBe(false);
    expect(designates(byPattern("50\\%"), op("remise 50% fidelite"))).toBe(true);
    expect(designates(byPattern("50\\%"), op("remise 500 fidelite"))).toBe(false);
  });

  it("désigne par son nom, à la place du motif, une fois reconnu dans les prélèvements", () => {
    expect(designates(named, op("0521012 ech123", "Prêt du studio"))).toBe(true);
    expect(designates(named, op("0521012 ech123", "pret du studio "))).toBe(true);
    // Son motif ne compte plus : seules les opérations qui portent son nom sont les siennes.
    expect(designates(named, op("prlv banque du port", "Banque du port"))).toBe(false);
    expect(designates(named, op("prlv banque du port"))).toBe(false);
  });

  it("ne désigne rien sans motif ni nom reconnu", () => {
    expect(designates(byPattern(null), op("prlv sepa energie nantaise"))).toBe(false);
    expect(designates(byPattern(""), op("prlv sepa energie nantaise"))).toBe(false);
    expect(hasMotif(byPattern(null))).toBe(false);
    expect(hasMotif(byPattern("energie"))).toBe(true);
    expect(hasMotif(named)).toBe(true);
  });

  it("rend le dernier prélèvement et ce que son mois a porté en tout", () => {
    // L'électricité et le gaz, prélevés à part le même jour : le mois se lit à 130, pas à son dernier prélèvement.
    const rows = [
      { date: "2026-12-09", amount: -60 },
      { date: "2026-12-09", amount: -70 },
      { date: "2026-11-05", amount: -60 },
      { date: "2026-11-05", amount: -70 },
    ];
    expect(lastSeen(rows, "2026-09-21")).toEqual({ date: "2026-12-09", amount: -70, total: -130, count: 2 });
    // Dans l'ordre où la base les rend, quel qu'il soit : le même jour, « le dernier » est le plus gros.
    expect(lastSeen([...rows].reverse(), "2026-09-21")).toEqual({ date: "2026-12-09", amount: -70, total: -130, count: 2 });
    expect(lastSeen([rows[1], rows[0]], "2026-09-21")).toMatchObject({ amount: -70, count: 2 });
    expect(lastSeen([{ date: "2026-12-01", amount: -87.4 }], "2026-09-21")).toEqual({ date: "2026-12-01", amount: -87.4, total: -87.4, count: 1 });
  });

  it("ne rend rien de plus ancien que la borne, mais compte le mois du dernier en entier", () => {
    expect(lastSeen([{ date: "2026-09-02", amount: -30 }], "2026-09-21")).toBeNull();
    expect(lastSeen([], "2026-09-21")).toBeNull();
    // Le dernier est du 25 septembre, après la borne : son mois compte aussi le prélèvement du 2.
    const rows = [
      { date: "2026-09-25", amount: -12.4 },
      { date: "2026-09-02", amount: -30.1 },
    ];
    expect(lastSeen(rows, "2026-09-21")).toEqual({ date: "2026-09-25", amount: -12.4, total: -42.5, count: 2 });
  });
});

describe("natures d'un engagement", () => {
  it("donne un nom à chaque nature, et montre telle quelle une nature inconnue", () => {
    for (const id of COMMITMENT_TYPE_IDS) expect(COMMITMENT_TYPE_LABELS[id]).toBeTruthy();
    expect(new Set(Object.values(COMMITMENT_TYPE_LABELS)).size).toBe(COMMITMENT_TYPE_IDS.length);
    expect(typeLabelOf("budget")).toBe("Budget courant");
    expect(typeLabelOf("autre chose")).toBe("autre chose");
  });

  it("tient le nom d'un groupe dans sa colonne", () => {
    expect(GROUP_NAME_MAX).toBe(60);
  });
});

describe("identityPatch", () => {
  it("n'écrit que les champs donnés", () => {
    expect(identityPatch({})).toEqual({});
    expect(identityPatch({ type: "budget" })).toEqual({ type: "budget" });
    expect(Object.keys(identityPatch({ label: "Livres numériques", group_name: "Loisirs" }))).toEqual(["label", "groupName"]);
  });

  it("rend chaque champ sous le nom que l'écriture attend", () => {
    expect(identityPatch({ label: "Livres numériques", type: "budget", group_name: "Loisirs", category_id: "B9-01", provider: "Librairie en ligne", start_date: "2026-03-01" })).toEqual({
      label: "Livres numériques",
      type: "budget",
      groupName: "Loisirs",
      categoryId: "B9-01",
      provider: "Librairie en ligne",
      startDate: "2026-03-01",
    });
  });

  it("tient un texte vide ou fait d'espaces pour « rien », et retire les espaces du bord", () => {
    expect(identityPatch({ group_name: "", category_id: "  ", provider: " " })).toEqual({ groupName: null, categoryId: null, provider: null });
    expect(identityPatch({ label: "  Livres numériques ", group_name: " Loisirs " })).toEqual({ label: "Livres numériques", groupName: "Loisirs" });
  });

  it("garde un champ vidé à dessein", () => {
    expect(identityPatch({ group_name: null, category_id: null, provider: null, start_date: null })).toEqual({ groupName: null, categoryId: null, provider: null, startDate: null });
  });
});
