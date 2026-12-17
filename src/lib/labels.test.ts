import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { groupByOwner, OWNER_ORDER, ownerChoices, ownerLabel, bankHeadline, bankMotif, displayBankLabel, displayLabel } from "./labels.ts";

describe("groupByOwner / ownerLabel", () => {
  it("place les personnes du foyer entre le compte commun et « autre », « pro »", () => {
    const list = [{ owner: "pro" }, { owner: "camille" }, { owner: "joint" }, { owner: "alex" }, { owner: "autre" }];
    expect(groupByOwner(list, OWNER_ORDER).map((g) => g.owner)).toEqual(["joint", "alex", "camille", "autre", "pro"]);
    expect(ownerLabel("alex")).toBe("Alex");
    expect(ownerLabel("jean-luc")).toBe("Jean-Luc");
    expect(ownerLabel("joint")).toBe("Compte commun");
  });
});

describe("libellé de la banque en plusieurs lignes", () => {
  const impots = "PRLV SEPA DIRECTION GENERALE DES FINANCE\nSOLDE IMPOT REVENUS 2025 N DE FACTURE 26\n12345678901\nABCD123E45678901FGH\nRUM AAFR00ZZZ0000001A00B0C000000XYZ0A00";
  const mobile = "PRLV SEPA OPERATEUR MOBILE\nVotre abonnement mobile: 06XXXXX000 (fac\nture: 1234567890)\n00000N1111111111111111\nRUM ABCD000000000000000";
  it("affiche l'intitulé seul", () => {
    expect(bankHeadline(impots)).toBe("PRLV SEPA DIRECTION GENERALE DES FINANCE");
    expect(displayBankLabel(impots)).toBe("Direction Generale Des Finance");
    expect(displayBankLabel("VIR Virement depuis Courant\nMARTIN ALEX")).toBe("Virement depuis Courant");
    expect(displayLabel("Vir Virement Depuis Courant Martin Alex")).toBe("Virement Depuis Courant Martin Alex");
  });
  it("tire le texte du créancier, sans les références", () => {
    expect(bankMotif(impots)).toBe("Solde impot revenus 2025 n de facture 26");
    expect(bankMotif(mobile)).toBe("Votre abonnement mobile: facture");
    expect(bankMotif("PRLV SEPA ENERGIE DE L'OUEST\nPrelevement Energie de l'Ouest Electrici\nte et Gaz-Reference client 1\n00000N1111111111111111\nRUM ABCD012345678")).toBe("Prelevement Energie de l'Ouest Electricite et Gaz Reference client 1");
    expect(bankMotif("VIR SEPA CAGNOTTE\nLOYER-12345678\n7654321\nRéf AA1BCDEFGH2IJKL3MNOP")).toBe("Loyer");
    expect(bankMotif("VIR Virement depuis Courant\nMARTIN ALEX")).toBe("Martin alex");
  });
  it("ne rend rien quand il n'y a que des références, ou une seule ligne", () => {
    expect(bankMotif("PRLV SEPA BANQUE DE L'OUEST\n1234567\n1234567AB0000001CDE20261112\nRUM ABC2000000XY0000001")).toBeNull();
    expect(bankMotif("PRLV SEPA BANQUE DE L'OUEST")).toBeNull();
    expect(bankMotif(null)).toBeNull();
  });
});

describe("à qui un compte peut être", () => {
  it("le compte commun d'abord, puis les membres et les autres personnes du foyer, puis « pro » et « autre »", () => {
    expect(ownerChoices({ members: ["Alex", "Camille"], others: ["Léo"] })).toEqual(["joint", "alex", "camille", "léo", "pro", "autre"]);
  });

  it("ne propose personne deux fois, et jamais une personne sous un nom réservé", () => {
    expect(ownerChoices({ members: ["Alex", "alex", "Autre", "Joint", " "] })).toEqual(["joint", "alex", "pro", "autre"]);
  });

  it("vaut pour un foyer sans autre personne", () => {
    expect(ownerChoices({ members: [] })).toEqual(["joint", "pro", "autre"]);
  });
});

describe("la liste des titulaires", () => {
  it("ne s'écrit qu'ici : ni un écran ni le serveur n'en dressent une autre", () => {
    const files = (readdirSync("src", { recursive: true }) as string[])
      .map((f) => `src/${f.replaceAll("\\", "/")}`)
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && f !== "src/lib/labels.ts");
    expect(files.length).toBeGreaterThan(500);
    // Une liste dressée sur place : le compte commun suivi d'autres titulaires, ou les codes réservés d'affilée. Les
    // cinq qui existaient — deux formulaires, la création d'un compte, deux lectures de l'import — oubliaient les
    // autres personnes du foyer : un enfant ne se choisissait pas à la création d'un compte.
    const own = (f: string) => /"joint",\s*(\.\.\.|"pro"|"autre")/.test(readFileSync(f, "utf8"));
    expect(files.filter(own)).toEqual([]);
  });
});
