import { describe, expect, it } from "vitest";
import { expectedDate, expectedMonths, expectedUid, feedExpected, feedText, foldLine, nextDay, webcalUrl, withoutInstallments, type FeedEvent } from "./ical.ts";

const head = { name: "Pécule — échéancier", timeZone: "Europe/Paris", stamp: "20261211T101500Z" };
const lines = (text: string) => text.split("\r\n");
/** Les lignes dépliées : une suite commence par une espace (RFC 5545). */
const unfolded = (text: string) => text.replace(/\r\n /g, "").split("\r\n");

describe("feedText", () => {
  const task: FeedEvent = { uid: "item:12", date: "2026-12-31", title: "☐ Résilier l'assurance ; avant le 31, sans faute", description: "Préavis : 30 jours\nhttps://pecule.exemple/budget", url: "https://pecule.exemple/budget", category: "budget", alarm: "Résilier l'assurance" };

  it("écrit un calendrier qu'un agenda sait lire", () => {
    const text = feedText(head, [task]);
    expect(text.endsWith("END:VCALENDAR\r\n")).toBe(true);
    const l = unfolded(text);
    expect(l.slice(0, 3)).toEqual(["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Pecule//Echeancier//FR"]);
    expect(l).toContain("X-WR-CALNAME:Pécule — échéancier");
    expect(l).toContain("X-WR-TIMEZONE:Europe/Paris");
    expect(l).toContain("REFRESH-INTERVAL;VALUE=DURATION:PT6H");
    // Un jour entier : du jour dit au lendemain.
    expect(l).toContain("DTSTART;VALUE=DATE:20261231");
    expect(l).toContain("DTEND;VALUE=DATE:20270101");
    expect(l).toContain("UID:item:12@pecule");
    expect(l).toContain("DTSTAMP:20261211T101500Z");
    // Virgule, point-virgule et retour à la ligne sont écrits autrement dans un texte.
    expect(l).toContain("SUMMARY:☐ Résilier l'assurance \\; avant le 31\\, sans faute");
    expect(l).toContain("DESCRIPTION:Préavis : 30 jours\\nhttps://pecule.exemple/budget");
    expect(l).toContain("URL:https://pecule.exemple/budget");
    expect(l).toContain("CATEGORIES:budget");
  });

  it("ne pose un rappel que là où on le demande", () => {
    const quiet: FeedEvent = { uid: "attendu-202701-abc", date: "2027-01-05", title: "Attendu · Électricité", category: "attendu" };
    const text = unfolded(feedText(head, [task, quiet]));
    expect(text.filter((x) => x === "BEGIN:VALARM")).toHaveLength(1);
    expect(text.filter((x) => x === "BEGIN:VEVENT")).toHaveLength(2);
    expect(text.filter((x) => x === "END:VEVENT")).toHaveLength(2);
    // Le rappel : la veille à 9 h, pour un jour entier qui commence à minuit ; il dit son texte, pas le titre de la ligne.
    expect(text).toContain("TRIGGER:-PT15H");
    expect(text[text.indexOf("BEGIN:VALARM") + 2]).toBe("DESCRIPTION:Résilier l'assurance");
    // Ni description ni adresse quand il n'y en a pas.
    const from = text.indexOf("UID:attendu-202701-abc@pecule");
    expect(text.slice(from, text.indexOf("END:VEVENT", from)).some((x) => x.startsWith("DESCRIPTION") || x.startsWith("URL"))).toBe(false);
  });

  it("ne laisse dans un identifiant que ce qu'un agenda accepte partout", () => {
    expect(unfolded(feedText(head, [{ ...task, uid: "pret:crédit maison:2027-01-05" }]))).toContain("UID:pret:cr-dit-maison:2027-01-05@pecule");
  });

  it("rend un calendrier vide quand il n'y a rien", () => {
    expect(lines(feedText(head, [])).filter(Boolean).at(-1)).toBe("END:VCALENDAR");
    expect(feedText(head, [])).not.toContain("VEVENT");
  });
});

describe("foldLine", () => {
  const size = (s: string) => new TextEncoder().encode(s).length;

  it("laisse une ligne courte telle quelle", () => {
    expect(foldLine("SUMMARY:Loyer")).toBe("SUMMARY:Loyer");
  });

  it("coupe à 75 octets, sans couper un signe en deux", () => {
    const line = `SUMMARY:${"Échéance réglée à l'étude — ".repeat(8)}`;
    const parts = foldLine(line).split("\r\n");
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(size(p)).toBeLessThanOrEqual(75);
    // Une suite commence par une espace, qui n'est pas du texte : la ligne se retrouve entière.
    expect(parts.slice(1).every((p) => p.startsWith(" "))).toBe(true);
    expect(parts.map((p, i) => (i ? p.slice(1) : p)).join("")).toBe(line);
  });

  it("garde entier un signe de plusieurs octets posé sur la coupure", () => {
    const line = `SUMMARY:${"a".repeat(66)}🏡 maison`;
    expect(foldLine(line).split("\r\n").map((p, i) => (i ? p.slice(1) : p)).join("")).toBe(line);
  });
});

describe("nextDay", () => {
  it("passe la fin d'un mois, d'une année, et le 29 février", () => {
    expect(nextDay("2026-12-11")).toBe("2026-12-12");
    expect(nextDay("2026-12-31")).toBe("2027-01-01");
    expect(nextDay("2028-02-28")).toBe("2028-02-29");
    expect(nextDay("2027-02-28")).toBe("2027-03-01");
  });
});

describe("expectedDate", () => {
  it("garde le jour habituel", () => {
    expect(expectedDate("2027-01", 5)).toBe("2027-01-05");
    expect(expectedDate("2027-01", 31)).toBe("2027-01-31");
  });

  it("ramène au dernier jour d'un mois plus court", () => {
    expect(expectedDate("2027-02", 31)).toBe("2027-02-28");
    expect(expectedDate("2028-02", 30)).toBe("2028-02-29");
    expect(expectedDate("2027-04", 31)).toBe("2027-04-30");
  });

  it("ne sort jamais du mois", () => {
    expect(expectedDate("2027-03", 0)).toBe("2027-03-01");
    expect(expectedDate("2027-03", 45)).toBe("2027-03-31");
  });
});

describe("expectedUid", () => {
  it("reste le même d'une lecture à l'autre", () => {
    expect(expectedUid({ month: "2027-01", key: "-|nom:energie nantaise" })).toBe(expectedUid({ month: "2027-01", key: "-|nom:energie nantaise" }));
  });

  it("distingue deux mois, et deux séries du même créancier", () => {
    const uids = [
      expectedUid({ month: "2027-01", key: "-|nom:energie nantaise" }),
      expectedUid({ month: "2027-02", key: "-|nom:energie nantaise" }),
      expectedUid({ month: "2027-01", key: "-|fixe:6000:energie" }),
      expectedUid({ month: "2027-01", key: "-|fixe:7000:energie" }),
      expectedUid({ month: "2027-01", key: "+|nom:energie nantaise" }),
    ];
    expect(new Set(uids).size).toBe(uids.length);
  });

  it("ne dit rien du libellé de la banque", () => {
    const uid = expectedUid({ month: "2027-01", key: "-|nom:energie nantaise" });
    expect(uid).toMatch(/^attendu-202701-[0-9a-f]{16}$/);
    expect(uid).not.toContain("energie");
  });
});

describe("withoutInstallments", () => {
  const debit = { month: "2027-01", day: 5, amount: -384.58, key: "-|fixe:38458" };
  const power = { month: "2027-01", day: 9, amount: -70, key: "-|nom:energie" };
  const pay = { month: "2027-01", day: 28, amount: 384.58, key: "+|nom:salaire" };

  it("retire le prélèvement que la mensualité d'un crédit dit déjà", () => {
    expect(withoutInstallments([debit, power, pay], [{ date: "2027-01-05", amount: -384.58 }])).toEqual([power, pay]);
  });

  it("le garde un autre mois, ou pour un autre montant", () => {
    expect(withoutInstallments([debit], [{ date: "2027-02-05", amount: -384.58 }])).toEqual([debit]);
    expect(withoutInstallments([debit], [{ date: "2027-01-05", amount: -398.2 }])).toEqual([debit]);
  });

  it("ne retire jamais une entrée, ni rien quand la mensualité n'a pas de montant", () => {
    expect(withoutInstallments([pay], [{ date: "2027-01-05", amount: -384.58 }])).toEqual([pay]);
    expect(withoutInstallments([debit], [{ date: "2027-01-05", amount: null }])).toEqual([debit]);
  });

  it("compare au centime, pas au flottant", () => {
    expect(withoutInstallments([{ ...debit, amount: -(0.1 + 0.2) }], [{ date: "2027-01-05", amount: -0.3 }])).toEqual([]);
  });
});

describe("expectedMonths", () => {
  it("donne le mois en cours et les suivants, d'une année sur l'autre", () => {
    expect(expectedMonths("2026-11", 3)).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
    expect(expectedMonths("2026-12", 0)).toEqual(["2026-12"]);
  });
});

describe("feedExpected", () => {
  it("suit le choix du membre", () => {
    expect(feedExpected(true, true)).toBe(true);
    expect(feedExpected(false, false)).toBe(false);
  });

  it("sans choix : allumé pour un abonnement à créer, éteint pour un abonnement d'avant", () => {
    expect(feedExpected(null, false)).toBe(true);
    expect(feedExpected(undefined, true)).toBe(false);
  });
});

describe("webcalUrl", () => {
  it("garde l'adresse et change son schéma", () => {
    expect(webcalUrl("https://pecule.exemple/ical/cal_abc.ics")).toBe("webcal://pecule.exemple/ical/cal_abc.ics");
    expect(webcalUrl("http://127.0.0.1:47800/ical/cal_abc.ics")).toBe("webcal://127.0.0.1:47800/ical/cal_abc.ics");
  });
});
