/*
 * Enable Banking : règles pures qui traduisent ce que renvoie l'API (comptes, soldes, opérations) dans les
 * termes de Pécule. Vérifiées sur l'API réelle (docs/connecteurs/enable-banking.md). Aucun appel réseau ici.
 */
import { fxOnly } from "./fx-label.ts";
import type { AccountKind } from "./labels.ts";

export type EbAccount = {
  uid: string;
  identification_hash?: string | null;
  identification_hashes?: string[] | null;
  account_id?: { iban?: string | null; other?: { identification?: string | null; scheme_name?: string | null } | null } | null;
  name?: string | null;
  details?: string | null;
  product?: string | null;
  cash_account_type?: string | null;
  currency?: string | null;
  usage?: string | null;
  psu_status?: string | null;
};

export type EbBalance = {
  name?: string | null;
  balance_type: string;
  balance_amount: { amount: string; currency: string };
  reference_date?: string | null;
  last_change_date_time?: string | null;
};

export type EbTransaction = {
  entry_reference?: string | null;
  transaction_amount: { amount: string; currency: string };
  credit_debit_indicator: "DBIT" | "CRDT";
  status: string;
  booking_date?: string | null;
  value_date?: string | null;
  transaction_date?: string | null;
  remittance_information?: string[] | null;
};

/** Nature du compte : carte, épargne, compte courant. */
export function ebAccountKind(a: Pick<EbAccount, "cash_account_type">): AccountKind {
  switch (a.cash_account_type) {
    case "CARD":
      return "carte";
    case "SVGS":
      return "epargne";
    case "CACC":
    case "CASH":
      return "courant";
    default:
      return "autre";
  }
}

/** Carte à débit différé : ses achats ne sont prélevés qu'à date fixe ; entre-temps ils forment son encours. */
export const ebDeferredCard = (a: Pick<EbAccount, "cash_account_type" | "details" | "product">) =>
  a.cash_account_type === "CARD" && (/delayed|deferred/i.test(a.details ?? "") || /diff[ée]r[ée]/i.test(a.product ?? ""));

/** Derniers caractères qui permettent de reconnaître le compte (IBAN ou numéro interne), jamais le numéro entier. */
export function ebAccountTail(a: Pick<EbAccount, "account_id">): string | null {
  const id = (a.account_id?.iban ?? a.account_id?.other?.identification ?? "").replace(/\s+/g, "");
  return id.length >= 4 ? id.slice(-4) : null;
}

const num = (b: EbBalance) => Number(b.balance_amount.amount);
/** Code de devise tel que la banque l'écrit, en majuscules ; null s'il est absent ou mal formé. */
export const isoCurrency = (v: string | null | undefined): string | null => (/^[A-Za-z]{3}$/.test(v ?? "") ? v!.toUpperCase() : null);
const day = (b: EbBalance) => b.reference_date ?? b.last_change_date_time?.slice(0, 10) ?? null;

/**
 * Solde à garder pour un compte. Compte courant : le solde comptable (`CLBD`), à défaut un solde du jour.
 * Carte : son encours (`OTHR`), c'est-à-dire ce qui sera prélevé — un montant négatif.
 */
export function ebBalance(kind: AccountKind, balances: EbBalance[]): { balance: number; date: string | null; currency: string | null } | null {
  const order = kind === "carte" ? ["OTHR", "XPCD", "CLBD"] : ["CLBD", "ITBD", "XPCD", "CLAV", "ITAV", "OTHR"];
  for (const type of order) {
    const b = balances.find((x) => x.balance_type === type);
    if (b && Number.isFinite(num(b))) return { balance: num(b), date: day(b), currency: isoCurrency(b.balance_amount.currency) };
  }
  return null;
}

/** Lignes du libellé telles que la banque les donne, sans ses séparateurs (« ENSEIGNE\VILLE\    FR » → « ENSEIGNE VILLE FR ») ni lignes vides. */
const ebLines = (t: Pick<EbTransaction, "remittance_information">) =>
  (t.remittance_information ?? []).map((l) => l.replace(/\\/g, " ").replace(/\s+/g, " ").trim()).filter(Boolean);

/**
 * Libellé de la banque gardé sur l'opération (`bank_label`) : une ligne par élément — l'intitulé de la banque d'abord
 * (« PRLV SEPA CRÉANCIER »), puis le texte du créancier (« Votre abonnement mobile… ») et les références.
 */
export const ebBankLabel = (t: Pick<EbTransaction, "remittance_information">) => ebLines(t).join("\n").slice(0, 255);

/**
 * Intitulé de l'opération : la première ligne (« PRLV SEPA CRÉANCIER », « CARTE 05/11/26 ENSEIGNE »), la même d'un mois
 * à l'autre, sans les références qui changent. Un virement à l'intitulé générique de la banque (« VIR Virement depuis
 * … ») est complété par la ligne suivante, qui nomme l'autre partie. La ligne de change d'un achat en devise n'est
 * l'intitulé de rien : si la banque l'écrit d'abord, c'est la ligne d'après qui nomme le marchand.
 */
export function ebHeadline(t: Pick<EbTransaction, "remittance_information">): string {
  const all = ebLines(t);
  const said = all.filter((l) => !fxOnly(l));
  const [first = "", second] = said.length ? said : all;
  const generic = /^VIR\s+Virement\s+(de|depuis|vers|pour)\b/i.test(first) && !!second && /\p{L}{2}/u.test(second) && !/\d{4}/.test(second);
  return (generic ? `${first} ${second}` : first).slice(0, 255);
}

/** Libellé entier sur une ligne : sert à reconnaître une opération d'une lecture à l'autre (ne pas en changer la forme). */
export const ebLabel = (t: Pick<EbTransaction, "remittance_information">) =>
  (t.remittance_information ?? [])
    .join(" ")
    .replace(/\\/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 512);

export type EbMapped = {
  /** Référence de l'opération dans son compte (stable), ou null si la banque n'en donne pas. */
  reference: string | null;
  /** Date retenue par Pécule : le jour d'écriture (pour une carte à débit différé, le jour du prélèvement). */
  date: string;
  /** Jour de l'achat ou de l'ordre, quand il diffère du jour d'écriture. */
  purchaseDate: string | null;
  amount: number;
  /** Devise du montant, telle que la banque l'écrit (null si elle ne la donne pas). */
  currency: string | null;
  /** Libellé entier sur une ligne : sert au rapprochement et à la référence de secours, jamais à l'affichage. */
  label: string;
  /** Intitulé de l'opération (première ligne du libellé) : c'est lui que Pécule écrit comme libellé. */
  headline: string;
  /** Libellé de la banque, ligne par ligne (intitulé, texte du créancier, références). */
  bankLabel: string | null;
  /** `pending` : écrite d'avance par la banque (achat d'une carte à débit différé pas encore prélevé). */
  status: "posted" | "pending";
};

/**
 * Une opération de l'API dans les termes de Pécule, ou null si elle n'est pas à garder :
 * rejetée ou annulée, ou **sans date d'écriture** — un achat du jour, que la banque annonce sous une
 * référence provisoire (et recopie sur le compte courant) avant de l'écrire pour de bon. Celui-là n'est pas une
 * opération : c'est une autorisation en cours (`ebHold`), gardée à part.
 */
export function ebTransaction(t: EbTransaction): EbMapped | null {
  if (t.status === "RJCT" || t.status === "CNCL") return null;
  if (!t.booking_date) return null;
  const amount = Number(t.transaction_amount.amount) * (t.credit_debit_indicator === "DBIT" ? -1 : 1);
  if (!Number.isFinite(amount)) return null;
  return {
    reference: t.entry_reference?.trim() || null,
    date: t.booking_date,
    // Jour de l'achat ou de l'ordre : seulement s'il précède l'écriture (une date postérieure n'en est pas un).
    purchaseDate: t.transaction_date && t.transaction_date < t.booking_date ? t.transaction_date : null,
    amount: Math.round(amount * 100) / 100,
    currency: isoCurrency(t.transaction_amount.currency),
    label: ebLabel(t) || "(sans libellé)",
    headline: ebHeadline(t) || "(sans libellé)",
    bankLabel: ebBankLabel(t) || null,
    status: t.status === "BOOK" ? "posted" : "pending",
  };
}

/** Une autorisation en cours, telle que la banque l'annonce : un paiement autorisé, pas encore écrit. */
export type EbHold = {
  /**
   * Référence provisoire de la banque (« avis-… »), ou null si elle n'en donne pas. C'est la même sur la carte et sur
   * le compte où la banque recopie l'annonce ; elle change le jour où l'achat est écrit.
   */
  reference: string | null;
  /** Jour du paiement, quand la banque le donne. */
  bought: string | null;
  amount: number;
  currency: string | null;
  /** Libellé entier sur une ligne : sert à reconnaître l'autorisation d'une lecture à l'autre, jamais à l'affichage. */
  label: string;
  /** L'enseigne, et son lieu quand la banque les sépare (« ENSEIGNE\VILLE\PAYS ») : ce que Pécule montre. */
  name: string;
  place: string | null;
};

/**
 * États d'une opération que la banque annonce sans l'avoir écrite : « autre » (ce que rend une banque française pour
 * un achat par carte du jour), « en attente » — comptée dans son solde instantané — et « retenue sur le compte ».
 * Une opération programmée (`SCHD`) n'en est pas une : rien n'a encore été autorisé.
 */
const HELD = new Set(["OTHR", "PDNG", "HOLD"]);

/**
 * Une opération de l'API lue comme une autorisation en cours, ou null si elle n'en est pas une : il faut qu'elle
 * n'ait **pas de date d'écriture** — avec une date, c'est une opération (`ebTransaction`) — et un montant : une
 * banque annonce aussi à zéro la simple vérification d'une carte.
 */
export function ebHold(t: EbTransaction): EbHold | null {
  if (t.booking_date || !HELD.has(t.status)) return null;
  const amount = Math.round(Number(t.transaction_amount.amount) * (t.credit_debit_indicator === "DBIT" ? -1 : 1) * 100) / 100;
  if (!Number.isFinite(amount) || amount === 0) return null;
  // « ENSEIGNE\VILLE\PAYS » : l'enseigne d'abord, puis la ville ; le pays n'est pas gardé.
  const parts = (t.remittance_information?.[0] ?? "")
    .split("\\")
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const split = parts.length > 1 && /\p{L}{2}/u.test(parts[0]);
  return {
    reference: t.entry_reference?.trim() || null,
    bought: /^\d{4}-\d{2}-\d{2}$/.test(t.transaction_date ?? "") ? t.transaction_date! : null,
    amount,
    currency: isoCurrency(t.transaction_amount.currency),
    label: ebLabel(t) || "(sans libellé)",
    name: ((split ? parts[0] : ebHeadline(t)) || "(sans libellé)").slice(0, 255),
    place: split && /\p{L}{2}/u.test(parts[1]) ? parts[1].slice(0, 120) : null,
  };
}

/**
 * Le solde gardé pour un compte courant est-il un solde comptable (`CLBD`, `ITBD`) ? Un solde comptable ne compte
 * pas ce que la banque n'a pas encore écrit : ses autorisations en cours restent à en déduire. Un solde « attendu »
 * ou « disponible », pris à défaut, les compte déjà.
 */
export const ebBookedBalance = (balances: EbBalance[]): boolean => balances.some((b) => (b.balance_type === "CLBD" || b.balance_type === "ITBD") && Number.isFinite(num(b)));

export type CardOutstanding = {
  /** Ce qui sera prélevé à la prochaine échéance (négatif), d'après le solde de la carte. */
  amount: number;
  /** Le même avec les achats du jour, quand la banque le donne. */
  realtime: number | null;
  /** Date du prochain prélèvement. */
  debitDate: string | null;
  /** Achats pas encore prélevés, et leur somme : elle doit égaler `amount`. */
  count: number;
  sum: number;
  /** Le solde et la somme des achats disent la même chose, au centime. */
  consistent: boolean;
};

/** Encours d'une carte à débit différé : son solde, recoupé avec ses achats pas encore prélevés. */
export function ebCardOutstanding(balances: EbBalance[], transactions: EbTransaction[]): CardOutstanding | null {
  const other = balances.find((b) => b.balance_type === "OTHR");
  const pending = transactions.map(ebTransaction).filter((t): t is EbMapped => t?.status === "pending");
  if (!other && !pending.length) return null;
  const sum = Math.round(pending.reduce((a, t) => a + t.amount, 0) * 100) / 100;
  const amount = other ? num(other) : sum;
  const realtime = balances.find((b) => b.balance_type === "XPCD");
  return {
    amount,
    realtime: realtime ? num(realtime) : null,
    debitDate: pending.map((t) => t.date).sort()[0] ?? null,
    count: pending.length,
    sum,
    consistent: Math.abs(amount - sum) < 0.005,
  };
}

/** Titulaire d'après le lien du client avec le compte, quand la banque le dit : seul titulaire, cotitulaire, mandataire. */
export function ebHolding(a: Pick<EbAccount, "psu_status">): "seul" | "joint" | "mandataire" | null {
  const s = (a.psu_status ?? "").toLowerCase();
  if (!s) return null;
  if (s.startsWith("co-")) return "joint";
  if (s.includes("attorney")) return "mandataire";
  if (s.includes("holder")) return "seul";
  return null;
}

/**
 * Fichier de la clé d'une application. La console d'Enable Banking le fait télécharger sous le nom de l'identifiant
 * de l'application (« <identifiant>.pem ») : on lit l'identifiant dans le nom du fichier, s'il y est, et la clé privée
 * dans son texte. `kind` dit ce qu'est le fichier quand ce n'est pas une clé privée : le certificat public (celui
 * qu'on donne à Enable Banking), ou autre chose.
 */
export function ebKeyFile(name: string, text: string): { appId: string | null; key: string | null; kind: "cle" | "certificat" | "inconnu" } {
  const appId = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.exec(name)?.[0].toLowerCase() ?? null;
  const key = /-----BEGIN ([A-Z ]*)PRIVATE KEY-----[\s\S]+?-----END \1PRIVATE KEY-----/.exec(text)?.[0] ?? null;
  return { appId, key, kind: key ? "cle" : /-----BEGIN CERTIFICATE-----/.test(text) ? "certificat" : "inconnu" };
}
