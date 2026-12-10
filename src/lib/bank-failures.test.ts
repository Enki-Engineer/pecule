import { describe, expect, it } from "vitest";
import { ALERT_AFTER, failureKind, failureLine, FINTA_ALERT_PREFIX, fintaAlert, MAX_TRIES, nextFailures, READ_ALERT_PREFIX, READ_ALERTS, readAlerts, RETRY_AFTER_MINUTES, retried, retryable, type ReadFailure } from "./bank-failures.ts";

const T0 = "2026-03-02T06:00:00.000Z";
const later = (minutes: number) => new Date(Date.parse(T0) + minutes * 60_000).toISOString();
const miss = (label: string, kind: ReadFailure["kind"] = "passagere", code: string | null = "ASPSP_ERROR") => ({ kind, code, message: "Error interacting with ASPSP", label });

describe("failureKind", () => {
  it("lit d'abord le code d'Enable Banking", () => {
    expect(failureKind({ status: 400, code: "ASPSP_ERROR" })).toBe("passagere");
    expect(failureKind({ status: 400, code: "ASPSP_TIMEOUT" })).toBe("passagere");
    expect(failureKind({ status: 400, code: "ASPSP_RATE_LIMIT_EXCEEDED" })).toBe("quota");
    expect(failureKind({ status: 400, code: "EXPIRED_SESSION" })).toBe("accord");
    expect(failureKind({ status: 400, code: "REVOKED_SESSION" })).toBe("accord");
    expect(failureKind({ status: 400, code: "ASPSP_PSU_ACTION_REQUIRED" })).toBe("accord");
    expect(failureKind({ status: 400, code: "WRONG_TRANSACTIONS_PERIOD" })).toBe("autre");
  });

  it("à défaut, le code HTTP", () => {
    expect(failureKind({ status: 429 })).toBe("quota");
    expect(failureKind({ status: 401 })).toBe("accord");
    expect(failureKind({ status: 403 })).toBe("accord");
    expect(failureKind({ status: 408 })).toBe("passagere");
    expect(failureKind({ status: 502 })).toBe("passagere");
    expect(failureKind({ status: 422 })).toBe("autre");
  });

  it("tient une demande restée sans réponse pour une panne passagère", () => {
    expect(failureKind({})).toBe("passagere");
    expect(failureKind({ status: null, code: null })).toBe("passagere");
    expect(failureKind({ status: 0 })).toBe("passagere");
  });
});

describe("nextFailures", () => {
  const known = ["a", "b", "c"];

  it("note un premier échec, et rien pour un compte lu", () => {
    const next = nextFailures({}, { full: true, read: ["a"], failed: { b: miss("Banque · courant •••• 0001") }, known }, T0);
    expect(Object.keys(next)).toEqual(["b"]);
    expect(next.b).toMatchObject({ since: T0, at: T0, tries: 1, total: 1, kind: "passagere", code: "ASPSP_ERROR" });
  });

  it("oublie un compte manqué par un accord puis lu par un autre dans la même lecture", () => {
    expect(nextFailures({}, { full: true, read: ["a", "b"], failed: { b: miss("Banque · courant •••• 0001") }, known }, T0)).toEqual({});
  });

  it("compte un essai de plus à chaque reprise, sans toucher aux comptes qu'elle n'a pas essayés", () => {
    const first = nextFailures({}, { full: true, read: ["a"], failed: { b: miss("B"), c: miss("C", "quota", "ASPSP_RATE_LIMIT_EXCEEDED") }, known }, T0);
    const second = nextFailures(first, { full: false, read: [], failed: { b: miss("B") }, known }, later(60));
    expect(second.b).toMatchObject({ since: T0, at: later(60), tries: 2, total: 2 });
    expect(second.c).toEqual(first.c);
  });

  it("sort de la liste le compte qu'une reprise a lu", () => {
    const first = nextFailures({}, { full: true, read: [], failed: { b: miss("B") }, known }, T0);
    expect(nextFailures(first, { full: false, read: ["b"], failed: {}, known }, later(60))).toEqual({});
  });

  it("repart d'un essai à chaque lecture complète, en gardant le début de la série", () => {
    let f = nextFailures({}, { full: true, read: [], failed: { b: miss("B") }, known }, T0);
    f = nextFailures(f, { full: false, read: [], failed: { b: miss("B") }, known }, later(60));
    f = nextFailures(f, { full: false, read: [], failed: { b: miss("B") }, known }, later(120));
    expect(f.b).toMatchObject({ tries: 3, total: 3 });
    f = nextFailures(f, { full: true, read: [], failed: { b: miss("B") }, known }, later(360));
    expect(f.b).toMatchObject({ since: T0, tries: 1, total: 4 });
  });

  it("oublie un compte que plus aucun accord ne porte", () => {
    const first = nextFailures({}, { full: true, read: [], failed: { b: miss("B") }, known }, T0);
    expect(nextFailures(first, { full: true, read: ["a"], failed: {}, known: ["a"] }, later(360))).toEqual({});
    expect(nextFailures({}, { full: true, read: [], failed: { z: miss("Z") }, known }, T0)).toEqual({});
  });
});

describe("retryable", () => {
  const failures = nextFailures({}, { full: true, read: [], failed: { b: miss("B"), q: miss("Q", "quota", "ASPSP_RATE_LIMIT_EXCEEDED"), x: miss("X", "accord", "EXPIRED_SESSION"), o: miss("O", "autre", null) }, known: ["b", "q", "x", "o"] }, T0);

  it("ne reprend qu'une panne passagère, une fois le délai écoulé", () => {
    expect(retryable(failures, Date.parse(later(RETRY_AFTER_MINUTES - 1)))).toEqual([]);
    expect(retryable(failures, Date.parse(later(RETRY_AFTER_MINUTES)))).toEqual(["b"]);
  });

  it("s'arrête quand les essais sont épuisés, jusqu'à la lecture complète suivante", () => {
    let f = failures;
    for (let i = 1; i < MAX_TRIES; i++) f = nextFailures(f, { full: false, read: [], failed: { b: miss("B") }, known: ["b"] }, later(60 * i));
    expect(f.b.tries).toBe(MAX_TRIES);
    expect(retried(f.b)).toBe(false);
    expect(retryable(f, Date.parse(later(600)))).toEqual([]);
    f = nextFailures(f, { full: true, read: [], failed: { b: miss("B") }, known: ["b"] }, later(360));
    expect(retryable(f, Date.parse(later(360 + RETRY_AFTER_MINUTES)))).toEqual(["b"]);
  });
});

describe("readAlerts", () => {
  it("ne dit rien d'une panne passagère tant qu'il reste à la reprendre", () => {
    const f = nextFailures({}, { full: true, read: [], failed: { b: miss("B") }, known: ["b"] }, T0);
    expect(readAlerts(f, T0)).toEqual([]);
  });

  it("la signale quand elle dure, par un message qui ne change pas d'une lecture à l'autre", () => {
    let f: Record<string, ReadFailure> = {};
    const seen: string[] = [];
    for (let i = 0; i < ALERT_AFTER + 2; i++) {
      const now = later(60 * i);
      f = nextFailures(f, { full: i === 0, read: [], failed: { b: miss("Banque · courant •••• 0001") }, known: ["b"] }, now);
      seen.push(...readAlerts(f, now).map((a) => a.message));
    }
    expect(seen.length).toBe(3);
    expect(new Set(seen).size).toBe(1);
    expect(seen[0]).toBe(READ_ALERTS.passagere.message);
    expect(seen[0]).not.toMatch(/\d/);
  });

  it("signale aussitôt un accord refusé, une limite atteinte, un refus à regarder — chacun son alerte", () => {
    const f = nextFailures({}, { full: true, read: [], failed: { q: miss("Q", "quota", "ASPSP_RATE_LIMIT_EXCEEDED"), x: miss("X", "accord", "EXPIRED_SESSION"), o: miss("O", "autre", null), b: miss("B") }, known: ["b", "q", "x", "o"] }, T0);
    const alerts = readAlerts(f, T0);
    expect(alerts.map((a) => a.message)).toEqual([READ_ALERTS.quota.message, READ_ALERTS.accord.message, READ_ALERTS.autre.message]);
    expect(alerts.map((a) => a.level)).toEqual(["alerte", "erreur", "erreur"]);
    expect(alerts.every((a) => a.message.startsWith(READ_ALERT_PREFIX))).toBe(true);
    expect(alerts[1].lines).toEqual([failureLine(f.x)]);
  });

  it("ne redit pas, à une reprise, ce qu'elle n'a pas essayé", () => {
    const first = nextFailures({}, { full: true, read: [], failed: { q: miss("Q", "quota", "ASPSP_RATE_LIMIT_EXCEEDED"), b: miss("B") }, known: ["b", "q"] }, T0);
    const second = nextFailures(first, { full: false, read: ["b"], failed: {}, known: ["b", "q"] }, later(60));
    expect(readAlerts(second, later(60))).toEqual([]);
  });

  it("écrit dans le détail le compte, le code et le début de la série", () => {
    const f = nextFailures({}, { full: true, read: [], failed: { b: miss("Banque · courant •••• 0001") }, known: ["b"] }, T0);
    expect(failureLine(f.b)).toBe("Banque · courant •••• 0001 : ASPSP_ERROR — Error interacting with ASPSP (depuis le 2026-03-02 06:00 UTC, 1 essai)");
  });
});

describe("fintaAlert", () => {
  it("dit quoi faire d'une clé refusée, sans le numéro de la demande", () => {
    const text = fintaAlert({ status: 401, code: "INVALID_API_KEY", path: "/accounts" });
    expect(text.startsWith(FINTA_ALERT_PREFIX)).toBe(true);
    expect(text).toContain("INVALID_API_KEY");
    expect(text).toContain("FINTA_API_KEY");
    expect(text).toContain("débranche Finta");
    expect(text).toBe(fintaAlert({ status: 401, code: "INVALID_API_KEY", path: "/transactions" }));
  });

  it("garde un message stable pour une panne", () => {
    expect(fintaAlert({ status: 503, path: "/accounts" })).toBe("Finta : synchronisation en échec (HTTP 503 sur /accounts).");
    expect(fintaAlert({ message: "fetch failed" })).toBe("Finta : synchronisation en échec (fetch failed).");
  });
});
