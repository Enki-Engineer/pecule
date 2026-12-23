import { describe, expect, it } from "vitest";
import { historyLabel } from "./bank-history.ts";
import { labelKey } from "./labels.ts";
import { ebAccountKind, ebAccountTail, ebBalance, ebBankLabel, ebBookedBalance, ebCardOutstanding, ebDeferredCard, ebHeadline, ebHold, ebHolding, ebKeyFile, ebLabel, ebTransaction, type EbBalance, type EbTransaction } from "./enable-banking.ts";

const bal = (type: string, amount: string, date = "2026-11-12"): EbBalance => ({ balance_type: type, balance_amount: { amount, currency: "EUR" }, reference_date: date });
const tx = (status: string, amount: string, booking: string | null, purchase: string, label: string, ref = "1234567890"): EbTransaction => ({
  entry_reference: ref,
  transaction_amount: { amount, currency: "EUR" },
  credit_debit_indicator: "DBIT",
  status,
  booking_date: booking,
  value_date: booking,
  transaction_date: purchase,
  remittance_information: [label],
});

describe("comptes Enable Banking", () => {
  it("reconnaît la nature d'un compte et une carte à débit différé", () => {
    expect(ebAccountKind({ cash_account_type: "CACC" })).toBe("courant");
    expect(ebAccountKind({ cash_account_type: "CARD" })).toBe("carte");
    expect(ebAccountKind({ cash_account_type: "SVGS" })).toBe("epargne");
    expect(ebAccountKind({ cash_account_type: "LOAN" })).toBe("autre");
    expect(ebDeferredCard({ cash_account_type: "CARD", details: "delayed_debit", product: "Carte bancaire à débit différé" })).toBe(true);
    expect(ebDeferredCard({ cash_account_type: "CARD", details: null, product: "Carte à débit immédiat" })).toBe(false);
    expect(ebDeferredCard({ cash_account_type: "CACC", details: "delayed_debit", product: null })).toBe(false);
  });
  it("ne garde du numéro que ses quatre derniers caractères", () => {
    expect(ebAccountTail({ account_id: { iban: "FR76 3000 4000 0312 3456 7890 143" } })).toBe("0143");
    expect(ebAccountTail({ account_id: { other: { identification: "4000000001234567", scheme_name: "BANK" } } })).toBe("4567");
    expect(ebAccountTail({ account_id: null })).toBeNull();
  });
  it("lit le lien du client avec le compte", () => {
    expect(ebHolding({ psu_status: "Account holder" })).toBe("seul");
    expect(ebHolding({ psu_status: "Co-account holder" })).toBe("joint");
    expect(ebHolding({ psu_status: "Attorney" })).toBe("mandataire");
    expect(ebHolding({ psu_status: null })).toBeNull();
  });
});

describe("soldes", () => {
  it("prend le solde comptable d'un compte courant et l'encours d'une carte", () => {
    expect(ebBalance("courant", [bal("XPCD", "-330.00"), bal("CLBD", "-332.05")])).toEqual({ balance: -332.05, date: "2026-11-12", currency: "EUR" });
    expect(ebBalance("courant", [bal("XPCD", "12.50")])).toEqual({ balance: 12.5, date: "2026-11-12", currency: "EUR" });
    expect(ebBalance("carte", [bal("XPCD", "-603.09"), bal("OTHR", "-563.69")])).toEqual({ balance: -563.69, date: "2026-11-12", currency: "EUR" });
    expect(ebBalance("courant", [])).toBeNull();
  });
  it("dit si le solde gardé est comptable : il ne compte alors pas les autorisations en cours", () => {
    expect(ebBookedBalance([bal("XPCD", "-330.00"), bal("CLBD", "-332.05")])).toBe(true);
    expect(ebBookedBalance([bal("ITBD", "40.00")])).toBe(true);
    expect(ebBookedBalance([bal("XPCD", "12.50"), bal("CLAV", "12.50")])).toBe(false);
    expect(ebBookedBalance([])).toBe(false);
  });
});

describe("opérations", () => {
  it("date un achat prélevé au jour du prélèvement et garde le jour de l'achat", () => {
    expect(ebTransaction(tx("BOOK", "19.32", "2026-11-02", "2026-10-26", "CARTE 26/10/26 BOULANGERIE DU PORT"))).toEqual({
      reference: "1234567890",
      date: "2026-11-02",
      purchaseDate: "2026-10-26",
      amount: -19.32,
      currency: "EUR",
      label: "CARTE 26/10/26 BOULANGERIE DU PORT",
      headline: "CARTE 26/10/26 BOULANGERIE DU PORT",
      bankLabel: "CARTE 26/10/26 BOULANGERIE DU PORT",
      status: "posted",
    });
  });
  it("garde en attente un achat pas encore prélevé, à la date du prochain prélèvement", () => {
    const t = ebTransaction(tx("OTHR", "158.80", "2026-12-01", "2026-11-05", "CARTE 05/11/26 CANTINE"));
    expect(t).toMatchObject({ date: "2026-12-01", purchaseDate: "2026-11-05", amount: -158.8, status: "pending" });
  });
  it("écarte un achat du jour (sans date d'écriture) et une opération rejetée", () => {
    expect(ebTransaction(tx("OTHR", "16.40", null, "2026-11-12", "CAFE DU QUAI\\NANTES\\    FR", "avis-2026-xyz"))).toBeNull();
    expect(ebTransaction(tx("RJCT", "50.00", "2026-11-10", "2026-11-10", "PRLV SEPA SALLE DE SPORT"))).toBeNull();
  });
  it("compte un crédit en positif et nettoie le libellé", () => {
    const credit: EbTransaction = { ...tx("BOOK", "1500.00", "2026-11-03", "2026-11-03", "VIR SEPA NEXALIA CONSEIL"), credit_debit_indicator: "CRDT" };
    expect(ebTransaction(credit)).toMatchObject({ amount: 1500, purchaseDate: null, status: "posted" });
    expect(ebLabel({ remittance_information: ["CAFE DU QUAI\\NANTES\\              FR"] })).toBe("CAFE DU QUAI NANTES FR");
    expect(ebTransaction({ ...credit, remittance_information: [] })?.label).toBe("(sans libellé)");
  });
});

describe("autorisations en cours", () => {
  const today = tx("OTHR", "16.40", null, "2026-11-12", "CAFE DU QUAI\\NANTES\\    FR", "avis-2026-xyz");
  it("lit un achat du jour, sans date d'écriture, comme une autorisation : enseigne, ville, référence provisoire", () => {
    expect(ebHold(today)).toEqual({ reference: "avis-2026-xyz", bought: "2026-11-12", amount: -16.4, currency: "EUR", label: "CAFE DU QUAI NANTES FR", name: "CAFE DU QUAI", place: "NANTES" });
    // Ce n'est pas une opération : les deux lectures ne gardent jamais la même ligne.
    expect(ebTransaction(today)).toBeNull();
  });
  it("garde l'intitulé entier d'une banque qui ne sépare pas l'enseigne de la ville", () => {
    expect(ebHold({ ...today, remittance_information: ["PAIEMENT CARTE LIBRAIRIE DU PORT", "REF 0001"] })).toMatchObject({ name: "PAIEMENT CARTE LIBRAIRIE DU PORT", place: null });
    expect(ebHold({ ...today, remittance_information: ["LIBRAIRIE DU PORT\\44000\\FR"] })).toMatchObject({ name: "LIBRAIRIE DU PORT", place: null });
    expect(ebHold({ ...today, remittance_information: [] })).toMatchObject({ name: "(sans libellé)", place: null, label: "(sans libellé)" });
  });
  it("reconnaît une opération « en attente » ou « retenue », et un remboursement annoncé", () => {
    expect(ebHold({ ...today, status: "PDNG" })?.amount).toBe(-16.4);
    expect(ebHold({ ...today, status: "HOLD" })?.amount).toBe(-16.4);
    expect(ebHold({ ...today, credit_debit_indicator: "CRDT" })?.amount).toBe(16.4);
  });
  it("écarte ce qui n'est pas une autorisation : une opération datée, programmée, rejetée, ou la vérification d'une carte à zéro", () => {
    expect(ebHold(tx("OTHR", "158.80", "2026-12-01", "2026-11-05", "CARTE 05/11/26 CANTINE"))).toBeNull();
    expect(ebHold(tx("BOOK", "19.32", "2026-11-02", "2026-10-26", "CARTE 26/10/26 BOULANGERIE DU PORT"))).toBeNull();
    expect(ebHold(tx("BOOK", "19.32", null, "2026-10-26", "CARTE 26/10/26 BOULANGERIE DU PORT"))).toBeNull();
    expect(ebHold(tx("SCHD", "50.00", null, "2026-11-20", "VIR SEPA LOYER"))).toBeNull();
    expect(ebHold(tx("RJCT", "50.00", null, "2026-11-10", "PRLV SEPA SALLE DE SPORT"))).toBeNull();
    expect(ebHold(tx("OTHR", "0.00", null, "2026-11-12", "PARKING DU CENTRE\\ANGERS\\FR", "avis-0"))).toBeNull();
  });
  it("porte la clé de libellé de l'achat que la banque écrira : un abonnement payé par carte n'est pas attendu deux fois", () => {
    const key = (text: string) => labelKey(historyLabel(text));
    for (const [written, announced] of [
      ["CARTE 12/11/26 CAFE DU QUAI CB*0001", "CAFE DU QUAI\\NANTES\\    FR"],
      ["CARTE 12/11/26 SALLE DE SPORT.COM CB*0001", "SALLE DE SPORT.COM\\ANGERS\\FR"],
    ]) {
      const booked = ebTransaction(tx("BOOK", "16.40", "2026-11-14", "2026-11-12", written))!;
      const held = ebHold(tx("OTHR", "16.40", null, "2026-11-12", announced, "avis-1"))!;
      expect(key(held.name)).toBe(key(booked.headline));
      // La prévision des soldes la lit comme un achat par carte (src/server/balance.ts).
      expect(labelKey(`Carte ${historyLabel(held.name)}`)).toBe(key(booked.headline));
    }
  });
  it("laisse sans jour un paiement dont la banque ne donne pas la date", () => {
    expect(ebHold({ ...today, transaction_date: null })?.bought).toBeNull();
    expect(ebHold({ ...today, entry_reference: "  " })?.reference).toBeNull();
  });
});

describe("encours d'une carte à débit différé", () => {
  const txs = [
    tx("OTHR", "9.20", "2026-12-01", "2026-11-10", "CARTE 10/11/26 LIBRAIRIE", "a"),
    tx("OTHR", "158.80", "2026-12-01", "2026-11-05", "CARTE 05/11/26 CANTINE", "b"),
    tx("OTHR", "16.40", null, "2026-11-12", "CAFE DU QUAI\\NANTES\\ FR", "avis-1"),
    tx("BOOK", "40.00", "2026-11-02", "2026-10-20", "CARTE 20/10/26 FLEURISTE", "c"),
  ];
  it("recoupe le solde de la carte avec ses achats pas encore prélevés", () => {
    expect(ebCardOutstanding([bal("OTHR", "-168.00"), bal("XPCD", "-184.40")], txs)).toEqual({ amount: -168, realtime: -184.4, debitDate: "2026-12-01", count: 2, sum: -168, consistent: true });
  });
  it("signale un solde qui ne correspond pas aux achats", () => {
    expect(ebCardOutstanding([bal("OTHR", "-170.00")], txs)).toMatchObject({ amount: -170, sum: -168, consistent: false, realtime: null });
  });
  it("ne dit rien d'une carte sans encours ni achat en attente", () => {
    expect(ebCardOutstanding([bal("CLBD", "0")], [txs[3]])).toBeNull();
  });
});

describe("libellé en plusieurs lignes", () => {
  const debit = { remittance_information: ["PRLV SEPA ENERGIE DE L'OUEST", "Votre contrat electricite", "00000N1111111111111111", "RUM ABCD012345678"] };
  it("garde chaque ligne pour le libellé de la banque, et l'intitulé seul pour le libellé de l'opération", () => {
    expect(ebBankLabel(debit)).toBe("PRLV SEPA ENERGIE DE L'OUEST\nVotre contrat electricite\n00000N1111111111111111\nRUM ABCD012345678");
    expect(ebHeadline(debit)).toBe("PRLV SEPA ENERGIE DE L'OUEST");
    expect(ebLabel(debit)).toBe("PRLV SEPA ENERGIE DE L'OUEST Votre contrat electricite 00000N1111111111111111 RUM ABCD012345678");
  });
  it("complète un virement à l'intitulé générique par le nom de l'autre partie", () => {
    expect(ebHeadline({ remittance_information: ["VIR Virement depuis Courant", "MARTIN ALEX"] })).toBe("VIR Virement depuis Courant MARTIN ALEX");
    expect(ebHeadline({ remittance_information: ["VIR SEPA CAGNOTTE", "LOYER-12345678", "7654321"] })).toBe("VIR SEPA CAGNOTTE");
    expect(ebHeadline({ remittance_information: [] })).toBe("");
  });
  it("ne prend pour jour d'achat qu'un jour antérieur à l'écriture", () => {
    const t = (booking: string, transaction: string) => ebTransaction({ transaction_amount: { amount: "10.00", currency: "EUR" }, credit_debit_indicator: "DBIT", status: "BOOK", booking_date: booking, transaction_date: transaction, remittance_information: ["CARTE 01/11/26 LIBRAIRIE"] });
    expect(t("2026-11-03", "2026-11-01")?.purchaseDate).toBe("2026-11-01");
    expect(t("2026-11-03", "2026-11-03")?.purchaseDate).toBeNull();
    expect(t("2026-11-03", "2026-11-05")?.purchaseDate).toBeNull();
  });
});

describe("fichier de la clé d'une application", () => {
  // De fausses clés, pour la forme du fichier seulement. (L'armure est assemblée ici : écrite d'un bloc, elle
  // serait prise pour un secret par les outils qui en cherchent.)
  const armor = (label: string, body: string) => `-----BEGIN ${label}-----\n${body}\n-----END ${label}-----`;
  const pem = armor("PRIVATE KEY", `${"AAAA".repeat(8)}\n${"BBBB".repeat(5)}`);
  it("lit l'identifiant dans le nom du fichier et la clé dans son texte", () => {
    expect(ebKeyFile("0A1B2C3D-1111-2222-3333-444455556666.pem", `${pem}\n`)).toEqual({ appId: "0a1b2c3d-1111-2222-3333-444455556666", key: pem, kind: "cle" });
    // Téléchargé deux fois : le navigateur ajoute « (1) » au nom.
    expect(ebKeyFile("0a1b2c3d-1111-2222-3333-444455556666 (1).pem", pem).appId).toBe("0a1b2c3d-1111-2222-3333-444455556666");
  });
  it("accepte une clé générée à la main, sans identifiant dans le nom", () => {
    const rsa = armor("RSA PRIVATE KEY", "CCCC".repeat(4));
    expect(ebKeyFile("private.key", `Bag Attributes\n${rsa}\n`)).toEqual({ appId: null, key: rsa, kind: "cle" });
  });
  it("reconnaît le certificat public donné à la place de la clé", () => {
    expect(ebKeyFile("public.crt", "-----BEGIN CERTIFICATE-----\nMIIF\n-----END CERTIFICATE-----")).toEqual({ appId: null, key: null, kind: "certificat" });
    expect(ebKeyFile("notes.txt", "rien à voir")).toEqual({ appId: null, key: null, kind: "inconnu" });
    // Une clé coupée (fichier abîmé) n'en est pas une.
    expect(ebKeyFile("cle.pem", "-----BEGIN PRIVATE KEY-----\nMIIE").kind).toBe("inconnu");
  });
});

describe("intitulé d'un achat en devise", () => {
  it("garde la ligne du marchand, que la ligne de change la suive ou la précède", () => {
    expect(ebHeadline({ remittance_information: ["CARTE 03/05/26 Atelier Nord", "42,50 PLN / 1 euro = 4,250000000"] })).toBe("CARTE 03/05/26 Atelier Nord");
    expect(ebHeadline({ remittance_information: ["42,50 PLN / 1 euro = 4,250000000", "CARTE 03/05/26 Atelier Nord"] })).toBe("CARTE 03/05/26 Atelier Nord");
    // Rien d'autre que le change : la ligne telle quelle.
    expect(ebHeadline({ remittance_information: ["42,50 PLN / 1 euro = 4,250000000"] })).toBe("42,50 PLN / 1 euro = 4,250000000");
  });

  it("donne à l'achat la clé de son marchand, la même qu'un achat en euros", () => {
    const key = (lines: string[]) => labelKey(historyLabel(ebHeadline({ remittance_information: lines })));
    expect(key(["CARTE 03/05/26 Atelier Nord", "42,50 PLN / 1 euro = 4,250000000"])).toBe("atelier nord");
    expect(key(["CARTE 03/05/26 ATELIER NORD 30,00 USD / 1 euro = 1,100000000"])).toBe("atelier nord");
    expect(key(["30,00 USD / 1 euro = 1,100000000 CARTE 03/05/26 ATELIER NORD"])).toBe("atelier nord");
    expect(key(["CARTE 12/05/26 ATELIER NORD"])).toBe("atelier nord");
  });
});
