import { readFileSync, readdirSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { registerDict, setLangResolver } from "./i18n.ts";
import { groupByOwner, OWNER_ORDER, ownerChoices, ownerLabel, bankHeadline, bankMotif, displayBankLabel, displayLabel, labelKey, NO_LABEL, noName, shownLabel, txTitle } from "./labels.ts";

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

// Données fictives : aucun marchand, montant ni cours réel.
describe("faux nom", () => {
  it("n'est le nom de personne, quelle que soit sa casse", () => {
    for (const name of ["Inconnu", "inconnu", " INCONNU ", "Unknown", "unknown", "", "   ", null, undefined]) expect(noName(name), String(name)).toBe(true);
    for (const name of ["Atelier Nord", "Inconnu Bar", "L'Inconnu", "Unknown Pleasures"]) expect(noName(name), name).toBe(false);
  });

  it("ne fait pas la clé du libellé : la clé reste celle du libellé", () => {
    expect(labelKey("Carte 03 05 26 Atelier Nord Cb 1234", "Inconnu")).toBe("atelier nord");
    expect(labelKey("Vir Sepa Employeur Sa", "Unknown")).toBe("employeur sa");
    // Deux opérations sans rapport ne se ressemblent plus par leur faux nom.
    expect(labelKey("Carte 03 05 26 Atelier Nord", "Inconnu")).not.toBe(labelKey("Vir Sepa Employeur Sa", "Inconnu"));
    // Un vrai nom fait toujours la clé.
    expect(labelKey("Carte 03 05 26 Atl Nrd", "Atelier Nord")).toBe("atelier nord");
  });

  it("n'est pas un titre", () => {
    expect(txTitle({ merchant: "Inconnu", label: "Carte 03 05 26 Atelier Nord Cb 1234", category_name: null })).toBe("Atelier Nord");
    expect(txTitle({ merchant: "unknown", label: "Vir Sepa Employeur Sa", category_name: "Salaire" })).toBe("Virement Employeur Sa");
    expect(txTitle({ merchant: "Inconnu", label: "05210 N2200000000000001", category_name: "Loyer" })).toBe("Loyer · 05210");
  });
});

describe("ligne de change d'un achat en devise", () => {
  const spaced = "30 00 Usd 1 Euro 1 100000000";

  it("ne fait pas de clé : un libellé qui n'est que le change n'en a pas", () => {
    expect(labelKey(spaced)).toBe("");
    expect(labelKey("42 50 Pln 1 Euro 4 250000000")).toBe("");
    // Avec un vrai nom, la clé est celle du nom ; avec un faux, il n'y en a pas.
    expect(labelKey(spaced, "Atelier Nord")).toBe("atelier nord");
    expect(labelKey(spaced, "Inconnu")).toBe("");
  });

  it("ne fait pas partie de la clé d'un libellé qui nomme le marchand, où qu'elle soit", () => {
    const plain = labelKey("Carte 03 05 26 Atelier Nord Cb 1234");
    expect(plain).toBe("atelier nord");
    expect(labelKey(`Carte 03 05 26 Atelier Nord Cb 1234 ${spaced}`)).toBe(plain);
    expect(labelKey(`${spaced} Carte 03 05 26 Atelier Nord`)).toBe(plain);
  });

  it("ne se montre pas dans un libellé affiché", () => {
    expect(displayLabel(`${spaced} Carte 03 05 26 Atelier Nord`)).toBe("Atelier Nord");
    expect(displayLabel(`Carte 03 05 26 Atelier Nord Cb 1234 ${spaced}`)).toBe("Atelier Nord");
    // Seule, elle reste ce qu'on a : le titre de l'opération dit mieux (txTitle).
    expect(displayLabel(spaced)).toBe(spaced);
  });

  it("n'est pas l'intitulé d'un libellé de banque", () => {
    expect(bankHeadline("CARTE 03/05/26 Atelier Nord\n42,50 PLN / 1 euro = 4,250000000")).toBe("CARTE 03/05/26 Atelier Nord");
    expect(bankHeadline("42,50 PLN / 1 euro = 4,250000000\nCARTE 03/05/26 Atelier Nord")).toBe("CARTE 03/05/26 Atelier Nord");
    expect(bankHeadline("CARTE 03/05/26 ATELIER NORD 30,00 USD / 1 euro = 1,100000000")).toBe("CARTE 03/05/26 ATELIER NORD");
    expect(bankHeadline("30,00 USD / 1 euro = 1,100000000 CARTE 03/05/26 ATELIER NORD")).toBe("CARTE 03/05/26 ATELIER NORD");
    // Rien d'autre : la ligne telle quelle, plutôt que rien.
    expect(bankHeadline("30,00 USD / 1 euro = 1,100000000")).toBe("30,00 USD / 1 euro = 1,100000000");
    // Un libellé sans change n'est pas touché.
    expect(bankHeadline("PRLV SEPA EAU DE LA VILLE\nFacture de mai")).toBe("PRLV SEPA EAU DE LA VILLE");
  });

  it("n'est pas le texte du créancier", () => {
    expect(bankMotif("CARTE 03/05/26 Atelier Nord\n42,50 PLN / 1 euro = 4,250000000")).toBeNull();
    expect(bankMotif("PRLV SEPA EAU DE LA VILLE\nFacture de mai")).toBe("Facture de mai");
  });

  it("laisse lire le marchand dans le libellé de la banque, sous ses deux écritures", () => {
    expect(displayBankLabel("CARTE 03/05/26 ATELIER NORD CB*1234\n30,00 USD / 1 euro = 1,100000000")).toBe("Atelier Nord");
    expect(displayBankLabel("Carte 03 05 26 Atelier Nord Cb 1234 30 00 Usd 1 Euro 1 100000000")).toBe("Atelier Nord");
    expect(displayBankLabel("30,00 USD / 1 euro = 1,100000000 CARTE 03/05/26 ATELIER NORD")).toBe("Atelier Nord");
  });

  it("donne pour titre le marchand que nomme la banque, sinon « Achat en devise » et sa devise", () => {
    expect(txTitle({ merchant: null, label: spaced, bank_label: "Carte 03 05 26 Atelier Nord Cb 1234 30 00 Usd 1 Euro 1 100000000", category_name: "Loisirs" })).toBe("Atelier Nord");
    expect(txTitle({ merchant: "Inconnu", label: spaced, bank_label: "CARTE 03/05/26 ATELIER NORD 30,00 USD / 1 euro = 1,100000000", category_name: null })).toBe("Atelier Nord");
    expect(txTitle({ merchant: null, label: spaced, bank_label: null, category_name: "Abonnements" })).toBe("Achat en devise (USD)");
    expect(txTitle({ merchant: "Inconnu", label: "42 50 Pln 1 Euro 4 250000000", category_name: null })).toBe("Achat en devise (PLN)");
    expect(txTitle({ merchant: null, label: spaced, bank_label: "30,00 USD / 1 euro = 1,100000000", category_name: null })).toBe("Achat en devise (USD)");
    // Un vrai nom reste le titre.
    expect(txTitle({ merchant: "Atelier Nord", label: spaced, category_name: null })).toBe("Atelier Nord");
  });
});

describe("une opération sans libellé", () => {
  registerDict("en", { "(sans libellé)": "(no description)" });
  afterEach(() => setLangResolver(() => "fr"));

  it("se garde en français, et se montre dans la langue du membre", () => {
    expect(NO_LABEL).toBe("(sans libellé)");
    expect(txTitle({ merchant: null, label: NO_LABEL, category_name: null })).toBe("(sans libellé)");
    setLangResolver(() => "en");
    expect(shownLabel(NO_LABEL)).toBe("(no description)");
    expect(txTitle({ merchant: null, label: NO_LABEL, category_name: null })).toBe("(no description)");
    // Seul le texte de remplacement est traduit : un vrai libellé reste celui de la banque.
    expect(shownLabel("VIR INST CAMILLE")).toBe(displayLabel("VIR INST CAMILLE"));
  });

  it("prend le nom que donne la banque quand il est arrivé depuis", () => {
    expect(txTitle({ merchant: null, label: NO_LABEL, bank_label: "CARTE 03/05/26 ATELIER NORD CB*1234", category_name: null })).toBe("Atelier Nord");
    expect(txTitle({ merchant: "Camille", label: NO_LABEL, category_name: null })).toBe("Camille");
  });
});
