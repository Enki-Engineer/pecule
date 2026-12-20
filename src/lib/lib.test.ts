import { describe, expect, it } from "vitest";
import { classifyAccount, displayLabel, isCodeLabel, labelKey, txTitle } from "./labels.ts";
import { autoMatch, cardDate, heldPayments, labelMatchesMerchant, merchantKey, scoreCandidate } from "./invoices.ts";
import { formatDuration, monthsBetween, summarizeLoan, type ScheduleRow } from "./loans.ts";

describe("labelKey", () => {
  it("retire dates, numéros de carte et références", () => {
    expect(labelKey("Carte 11 10 26 Mcdonald S Cb 1234")).toBe("mcdonald s");
    expect(labelKey("Prlv Sepa Ouest Telecom Ouest")).toBe("ouest telecom ouest");
    expect(labelKey("Carte 01 02 26 Petitsculottes", "Petitsculottes")).toBe("petitsculottes");
  });
  it("donne la même clé pour deux mois différents", () => {
    expect(labelKey("Carte 03 09 26 Boulangerie Paul Cb 1234")).toBe(labelKey("Carte 15 10 26 Boulangerie Paul Cb 9876"));
  });
});

describe("classifyAccount", () => {
  it("reconnaît titulaires et cartes", () => {
    const foyer = { members: ["Alex", "Camille"], others: ["Léo"], proInstitutions: ["Banque du Commerce"] };
    expect(classifyAccount("M MARTIN ALEX OU MME DURAND", null, foyer)).toEqual({ owner: "joint", kind: "courant" });
    expect(classifyAccount("Carte Visa Ultim - MME CAMILLE DURAND", null, foyer)).toEqual({ owner: "camille", kind: "carte" });
    expect(classifyAccount("M MARTIN DURAND LEO", null, foyer)).toEqual({ owner: "léo", kind: "courant" });
    expect(classifyAccount("Livret A ALEX MARTIN", null, foyer)).toEqual({ owner: "alex", kind: "epargne" });
    expect(classifyAccount("M ALEX MARTIN MME CAMILLE DURAND", null, foyer).owner).toBe("joint");
    expect(classifyAccount("Atelier", "Banque du Commerce de l'Ouest", foyer).owner).toBe("pro");
    // Un prénom contenu dans un autre mot ne compte pas ; sans personne reconnue : « autre ».
    expect(classifyAccount("COMPTE ALEXANDRIE", null, foyer).owner).toBe("autre");
    expect(classifyAccount("M MARTIN ALEX").owner).toBe("autre");
  });
});

describe("prêts", () => {
  const row = (rang: number, date: string, principal: number, interest: number, remaining: number): ScheduleRow => ({
    rang, date, payment: principal + interest, principal, interest, insurance: 0, deferred_interest: 0, remaining,
  });
  const schedule = [row(1, "2026-01-10", 100, 10, 900), row(2, "2026-02-10", 100, 9, 800), row(3, "2026-03-10", 800, 8, 0)];

  it("prend le capital restant de la dernière échéance passée", () => {
    const s = summarizeLoan(schedule, 1000, "2026-02-15");
    expect(s.remaining).toBe(800);
    expect(s.progress).toBeCloseTo(0.2);
    expect(s.nextPayment?.rang).toBe(3);
    expect(s.remainingPayments).toBe(1);
    expect(s.totalInterest).toBe(27);
  });
  it("avant la première échéance, tout reste dû", () => {
    expect(summarizeLoan(schedule, 1000, "2025-12-01").remaining).toBe(1000);
  });
  it("formate les durées", () => {
    expect(formatDuration(302)).toBe("25 ans 2 mois");
    // Un compte rond ne dit que ce qui compte.
    expect(formatDuration(300)).toBe("25 ans");
    expect(formatDuration(8)).toBe("8 mois");
    expect(formatDuration(0)).toBe("0 mois");
    expect(monthsBetween("2019-11-09", "2045-01-10")).toBe(302);
  });
});

describe("displayLabel", () => {
  it("allège les libellés de carte", () => {
    expect(displayLabel("Carte 11 10 26 Mcdonald S Cb 1234")).toBe("Mcdonald S");
    expect(displayLabel("Prlv Sepa Ouest Telecom Ouest")).toBe("Ouest Telecom Ouest");
    expect(displayLabel("4410901 Ech0000020 Prt20261012")).toBe("4410901 Ech0000020 Prt20261012");
  });
});

describe("rapprochement des factures", () => {
  const tx = (id: string, date: string, amount: number, label: string) => ({ id, date, amount, label });
  it("lit la date d'achat des libellés de carte", () => {
    expect(cardDate("Carte 17 02 26 Amazon Payments 2441535")).toBe("2026-02-17");
    expect(cardDate("Prlv Sepa Orange")).toBeNull();
  });
  it("ramène les variantes d'un marchand à une clé", () => {
    expect(merchantKey("AMZN Mktp FR")).toBe("amazon");
    expect(merchantKey("Amazon EU S.à r.l.")).toBe("amazon");
    expect(merchantKey("LDLC.com")).toBe("ldlc");
    expect(labelMatchesMerchant("Carte 14 04 26 Eu Store Ui Com", "Ubiquiti")).toBe(true);
    expect(labelMatchesMerchant("Carte 15 03 26 Vesia Boulangeri", "Boulanger")).toBe(false);
  });
  it("relie une facture à la seule opération de même montant et même marchand", () => {
    const inv = { invoice_date: "2026-08-27", total: 139.99, merchant: "Cdiscount" };
    const txs = [
      tx("a", "2026-09-01", -139.99, "Carte 27 08 26 Cdiscount 4312335"),
      tx("b", "2026-09-01", -12.33, "Carte 27 08 26 Cdiscount 4312335"),
      tx("c", "2026-09-01", -139.99, "Carte 27 08 26 Fnac"),
    ];
    expect(autoMatch(inv, txs)).toBe("a");
    expect(scoreCandidate(inv, txs[1])?.amount).toBe(false);
  });
  it("ne relie pas en cas d'ambiguïté ou hors fenêtre", () => {
    const inv = { invoice_date: "2026-02-18", total: 65.24, merchant: "Amazon" };
    const dup = [tx("a", "2026-03-02", -65.24, "Carte 18 02 26 Amazon Payments 2441535"), tx("b", "2026-03-02", -65.24, "Carte 18 02 26 Amazon Payments 2441535")];
    expect(autoMatch(inv, dup)).toBeNull();
    expect(scoreCandidate(inv, tx("c", "2026-06-01", -65.24, "Carte 20 05 26 Amazon Payments"))).toBeNull();
  });
  it("reconnaît l'autorisation en cours qui paie une facture : même montant, même marchand, paiement proche", () => {
    const inv = { invoice_date: "2026-11-12", total: 4.8, merchant: "Café du Quai" };
    const hold = (label: string, amount: number, bought: string | null) => ({ label, amount, bought });
    const paid = hold("Cafe Du Quai", -4.8, "2026-11-12");
    const holds = [paid, hold("Cafe Du Quai", -6.2, "2026-11-12"), hold("Boulangerie Du Port", -4.8, "2026-11-12"), hold("Cafe Du Quai", -4.8, "2026-10-01")];
    // Un autre montant, une autre enseigne, un paiement loin de la facture : aucune n'est son paiement.
    expect(heldPayments(inv, holds, "2026-11-13")).toEqual([paid]);
    // La banque ne dit pas le jour : celui d'aujourd'hui est retenu.
    expect(heldPayments(inv, [hold("Cafe Du Quai", -4.8, null)], "2026-11-13")).toHaveLength(1);
    expect(heldPayments(inv, [hold("Cafe Du Quai", -4.8, null)], "2026-12-20")).toHaveLength(0);
    // Sans date ou sans total, une facture n'attend rien.
    expect(heldPayments({ ...inv, invoice_date: null }, holds, "2026-11-13")).toEqual([]);
    expect(heldPayments({ ...inv, total: null }, holds, "2026-11-13")).toEqual([]);
    // Ce que l'autorisation promet : l'achat une fois écrit, sous la même enseigne, est la seule candidate.
    expect(autoMatch(inv, [tx("ecrit", "2026-12-01", -4.8, "Carte 12 11 26 Cafe Du Quai Cb 0001")])).toBe("ecrit");
  });
});

describe("txTitle", () => {
  it("reconnaît les libellés purement codés", () => {
    expect(isCodeLabel("05210 N2200000000000001")).toBe(true);
    expect(isCodeLabel("Prlv Sepa 06130 Ech2026 Prt")).toBe(true);
    expect(isCodeLabel("Carte 17 02 26 Amazon Payments Cb 1234")).toBe(false);
    expect(isCodeLabel("Vir Inst M Martin Alex")).toBe(false);
  });
  it("préfère le marchand, puis le libellé nettoyé, puis la catégorie pour un code", () => {
    expect(txTitle({ merchant: "Amazon", label: "Carte 17 02 26 Amzn Mktp", category_name: null })).toBe("Amazon");
    expect(txTitle({ merchant: null, label: "Carte 17 02 26 Boulanger Cb 1234", category_name: null })).toBe("Boulanger");
    expect(txTitle({ merchant: null, label: "05210 N2200000000000001", category_name: "Loyer / Crédit immobilier" })).toBe("Loyer / Crédit immobilier · 05210");
    expect(txTitle({ merchant: null, label: "05210 N2200000000000001", category_name: null })).toBe("Opération n° 05210");
    expect(txTitle({ merchant: null, label: "Identif0012026 0300000001", category_name: null })).toBe("Opération Identif0012026");
  });
});
