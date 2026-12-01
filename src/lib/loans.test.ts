import { describe, expect, it } from "vitest";
import { addMonths, buildSchedule, monthlyPayment, summarizeLoan } from "./loans.ts";

const sum = (list: number[]) => Math.round(list.reduce((s, v) => s + v, 0) * 100) / 100;

describe("échéancier calculé d'un crédit saisi à la main", () => {
  it("donne la mensualité d'un prêt amortissable", () => {
    // 200 000 à 1,5 % sur 25 ans : la mensualité que rend n'importe quel simulateur.
    expect(monthlyPayment(200_000, 1.5, 300)).toBe(799.87);
    // Un prêt à taux zéro : le capital divisé par la durée.
    expect(monthlyPayment(12_000, 0, 48)).toBe(250);
    expect(monthlyPayment(0, 2, 120)).toBe(0);
  });

  it("solde le prêt à la dernière échéance, au centime", () => {
    const rows = buildSchedule({ principal: 200_000, rate: 1.5, months: 300, start: "2021-03-05" });
    expect(rows).toHaveLength(300);
    expect(sum(rows.map((r) => r.principal))).toBe(200_000);
    expect(rows.at(-1)!.remaining).toBe(0);
    // Chaque ligne tombe juste, et le capital restant dû ne remonte jamais.
    expect(rows.every((r) => Math.abs(r.principal + r.interest + r.insurance - r.payment) < 0.005)).toBe(true);
    expect(rows.every((r, i) => i === 0 || r.remaining <= rows[i - 1].remaining)).toBe(true);
    // Les premières échéances sont à la mensualité ; la dernière absorbe les arrondis, à quelques euros près.
    expect(rows[0]).toMatchObject({ rang: 1, date: "2021-03-05", payment: 799.87, interest: 250, principal: 549.87, remaining: 199_450.13 });
    expect(Math.abs(rows.at(-1)!.payment - 799.87)).toBeLessThan(5);
    expect(rows.at(-1)!.date).toBe("2046-02-05");
  });

  it("ajoute l'assurance à chaque échéance", () => {
    const rows = buildSchedule({ principal: 92_000, rate: 3.55, months: 240, start: "2022-06-10", insurance: 23 });
    expect(rows[0].insurance).toBe(23);
    expect(rows[0].payment).toBe(Math.round((monthlyPayment(92_000, 3.55, 240) + 23) * 100) / 100);
    expect(sum(rows.map((r) => r.insurance))).toBe(23 * 240);
  });

  it("tient un prêt à taux zéro", () => {
    const rows = buildSchedule({ principal: 10_000, rate: 0, months: 36, start: "2025-01-15" });
    expect(sum(rows.map((r) => r.interest))).toBe(0);
    expect(sum(rows.map((r) => r.principal))).toBe(10_000);
    expect(rows.at(-1)!.remaining).toBe(0);
  });

  it("garde le jour de l'échéance, ramené à la fin du mois quand il n'existe pas", () => {
    expect(addMonths("2024-01-31", 1)).toBe("2024-02-29");
    expect(addMonths("2024-01-31", 2)).toBe("2024-03-31");
    expect(addMonths("2025-11-15", 3)).toBe("2026-02-15");
    expect(buildSchedule({ principal: 3000, rate: 2, months: 3, start: "2025-12-31" }).map((r) => r.date)).toEqual(["2025-12-31", "2026-01-31", "2026-02-28"]);
  });

  it("se lit comme le tableau d'une banque : restant dû, prochaine échéance", () => {
    const rows = buildSchedule({ principal: 200_000, rate: 1.5, months: 300, start: "2021-03-05" });
    const s = summarizeLoan(rows, 200_000, "2021-05-20");
    expect(s.remaining).toBe(rows[2].remaining);
    expect(s.nextPayment?.rang).toBe(4);
    expect(s.currentMonthly).toBe(799.87);
    expect(s.remainingPayments).toBe(297);
    // Avant la première échéance, rien n'est encore remboursé.
    expect(summarizeLoan(rows, 200_000, "2021-01-01").remaining).toBe(200_000);
  });

  it("ne calcule rien d'une saisie vide", () => {
    expect(buildSchedule({ principal: 0, rate: 2, months: 120, start: "2025-01-01" })).toEqual([]);
    expect(buildSchedule({ principal: 1000, rate: 2, months: 0, start: "2025-01-01" })).toEqual([]);
  });
});
