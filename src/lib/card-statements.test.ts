import { describe, expect, it } from "vitest";
import { isStatementLabel, linkStatements, statementTail, type CardPurchase, type StatementLine } from "./card-statements.ts";

/** Relevé écrit par la banque sur le compte prélevé (chiffres de carte fictifs). */
const releve = (id: string, date: string, amount: number, tail = "0042", accountId = "courant"): StatementLine => ({ id, accountId, date, amount, label: `Relevé Différé Carte 4970 ${tail}`, internal: true });
let n = 0;
const achat = (cardId: string, date: string, purchaseDate: string | null, amount: number): CardPurchase => ({ id: `a${++n}`, cardId, date, purchaseDate, amount });

describe("relevé d'une carte à débit différé", () => {
  it("reconnaît le libellé d'un relevé et lit les chiffres de la carte", () => {
    expect(isStatementLabel("Relevé Différé Carte 4970 0042")).toBe(true);
    expect(isStatementLabel("RELEVE DIFFERE CARTE 4970********0042")).toBe(true);
    expect(isStatementLabel("Carte 12 03 26 Boulangerie Du Port")).toBe(false);
    expect(statementTail("Relevé différé Carte 4970********0042")).toBe("0042");
    expect(statementTail("Relevé différé")).toBeNull();
  });

  it("relie un relevé aux achats que sa carte a fait écrire ce jour-là", () => {
    const achats = [achat("visa", "2026-04-01", "2026-03-04", -42.5), achat("visa", "2026-04-01", "2026-03-18", -17.3), achat("visa", "2026-05-04", "2026-04-09", -80)];
    const link = linkStatements([releve("r1", "2026-04-01", -59.8)], achats).get("r1")!;
    expect(link.cardId).toBe("visa");
    expect(link.purchaseIds).toEqual([achats[0].id, achats[1].id]);
    expect(link).toMatchObject({ total: -59.8, sum: -59.8, gap: 0, laterIds: [] });
  });

  it("tolère un relevé écrit quelques jours après le jour donné aux achats (week-end)", () => {
    const achats = [achat("visa", "2026-08-01", "2026-07-10", -30)];
    expect(linkStatements([releve("r1", "2026-08-03", -30)], achats).get("r1")?.purchaseIds).toEqual([achats[0].id]);
    expect(linkStatements([releve("r1", "2026-08-10", -30)], achats).get("r1")).toBeUndefined();
  });

  it("déplace les achats de la veille de l'arrêté : ils partent avec le relevé suivant", () => {
    const mars = [achat("visa", "2026-04-01", "2026-03-05", -20), achat("visa", "2026-04-01", "2026-03-26", -7.4), achat("visa", "2026-04-01", "2026-03-26", -12.6)];
    const avril = [achat("visa", "2026-05-04", "2026-04-02", -50), achat("visa", "2026-05-04", "2026-04-28", -9.9)];
    const links = linkStatements([releve("r1", "2026-04-01", -20), releve("r2", "2026-05-04", -70)], [...mars, ...avril]);
    // Le relevé d'avril ne compte pas les deux achats du 26 mars, que la banque date pourtant de ce jour-là…
    expect(links.get("r1")).toMatchObject({ purchaseIds: [mars[0].id], laterIds: [mars[1].id, mars[2].id], gap: 0 });
    // … ils sont dans celui de mai, qui laisse à son tour l'achat du 28 avril au suivant.
    expect(links.get("r2")).toMatchObject({ purchaseIds: [avril[0].id, mars[1].id, mars[2].id], laterIds: [avril[1].id], gap: 0 });
  });

  it("ne déplace jamais un achat sans jour d'achat, ni un achat seul dans sa journée", () => {
    const achats = [achat("visa", "2026-04-01", null, -20), achat("visa", "2026-04-01", "2026-03-26", -7.4), achat("visa", "2026-04-01", "2026-03-26", -12.6)];
    // 27,40 : il faudrait retirer un seul des deux achats du 26 mars.
    expect(linkStatements([releve("r1", "2026-04-01", -27.4)], achats).get("r1")).toBeUndefined();
    // 20,00 : les deux achats du 26 partent ensemble, celui qui n'a pas de jour d'achat reste.
    expect(linkStatements([releve("r1", "2026-04-01", -20)], achats).get("r1")?.purchaseIds).toEqual([achats[0].id]);
  });

  it("réunit les deux lignes d'un relevé : les débits, et les remboursements écrits à part", () => {
    const achats = [achat("visa", "2026-07-01", "2026-06-03", -120), achat("visa", "2026-07-01", "2026-06-12", 35.5), achat("visa", "2026-07-01", "2026-06-20", -64.5)];
    const links = linkStatements([releve("debits", "2026-07-01", -184.5), releve("avoirs", "2026-07-01", 35.5)], achats);
    expect(links.get("debits")).toBe(links.get("avoirs"));
    expect(links.get("debits")).toMatchObject({ lineIds: ["debits", "avoirs"], total: -149, sum: -149, gap: 0 });
    expect(links.get("debits")!.purchaseIds).toHaveLength(3);
  });

  it("ne désigne personne quand deux cartes font le même montant le même jour", () => {
    const achats = [achat("visa-a", "2026-04-01", "2026-03-10", -50), achat("visa-b", "2026-04-01", "2026-03-11", -50)];
    expect(linkStatements([releve("r1", "2026-04-01", -50)], achats).size).toBe(0);
  });

  it("départage deux cartes par celle que le relevé a déjà nommée un autre mois", () => {
    const achats = [achat("visa-a", "2026-03-02", "2026-02-10", -31), achat("visa-a", "2026-04-01", "2026-03-10", -50), achat("visa-b", "2026-04-01", "2026-03-11", -50)];
    const links = linkStatements([releve("mars", "2026-03-02", -31, "0042"), releve("avril", "2026-04-01", -50, "0042")], achats);
    expect(links.get("avril")?.cardId).toBe("visa-a");
  });

  it("garde les achats du jour et dit l'écart quand le montant ne s'explique pas", () => {
    const achats = [achat("visa", "2026-03-02", "2026-02-10", -31), achat("visa", "2026-04-01", "2026-03-10", -50), achat("visa", "2026-04-01", "2026-03-15", -8)];
    const links = linkStatements([releve("mars", "2026-03-02", -31), releve("avril", "2026-04-01", -70.25)], achats);
    expect(links.get("avril")).toMatchObject({ cardId: "visa", sum: -58, gap: -12.25, laterIds: [] });
    // Sans relevé passé pour nommer la carte, un montant inexpliqué ne se relie à rien.
    expect(linkStatements([releve("avril", "2026-04-01", -70.25)], achats).size).toBe(0);
  });

  it("reconnaît un relevé sans son libellé, s'il est rangé en mouvement entre comptes et tombe juste", () => {
    const achats = [achat("visa", "2026-04-01", "2026-03-10", -50), achat("visa", "2026-04-01", "2026-03-27", -8)];
    const ligne = (internal: boolean, amount: number): StatementLine => ({ id: "l1", accountId: "courant", date: "2026-04-02", amount, label: "Prlv Carte Mars", internal });
    expect(linkStatements([ligne(true, -58)], achats).get("l1")?.purchaseIds).toHaveLength(2);
    // Une dépense du même montant n'est pas un relevé, et rien n'est déplacé pour une ligne que la banque ne nomme pas.
    expect(linkStatements([ligne(false, -58)], achats).size).toBe(0);
    expect(linkStatements([ligne(true, -50)], achats).size).toBe(0);
  });

  it("donne le jour d'une carte au relevé nommé, pas au virement du même montant", () => {
    const achats = [achat("visa", "2026-04-01", "2026-03-10", -50)];
    const virement: StatementLine = { id: "v1", accountId: "livret", date: "2026-04-01", amount: -50, label: "Vir Vers Compte Courant", internal: true };
    const links = linkStatements([virement, releve("r1", "2026-04-01", -50)], achats);
    expect(links.get("r1")?.cardId).toBe("visa");
    expect(links.has("v1")).toBe(false);
  });
});
