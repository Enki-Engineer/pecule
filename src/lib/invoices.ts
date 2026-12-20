/**
 * Rapprochement facture ↔ opération bancaire. Les cartes à débit différé sont débitées le
 * 1er du mois suivant, mais le libellé garde la date d'achat (« Carte 17 02 26 Amazon… ») :
 * c'est elle qu'on compare à la date de la facture.
 */
import { parseAmount, parseDay } from "./bank-files.ts";

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Date d'achat portée par un libellé de carte (« Carte 17 02 26 … » → 2026-02-17), sinon null. */
export function cardDate(label: string): string | null {
  const m = /^(?:carte|avoir)\s+(\d{2})\s(\d{2})\s(\d{2}|\d{4})\b/i.exec(label.trim());
  if (!m) return null;
  const [, d, mo, y] = m;
  const year = y.length === 2 ? `20${y}` : y;
  const iso = `${year}-${mo}-${d}`;
  return Number.isNaN(Date.parse(`${iso}T12:00:00Z`)) ? null : iso;
}

/** Libellés bancaires et noms commerciaux d'un même marchand → une seule clé. */
const ALIASES: [RegExp, string][] = [
  [/\b(amazon|amzn)\b/, "amazon"],
  [/\bcdiscount\b/, "cdiscount"],
  [/\bleroy ?merlin\b/, "leroy merlin"],
  [/\bfnac\b/, "fnac"],
  [/\bdarty\b/, "darty"],
  [/\bldlc\b/, "ldlc"],
  [/\baliexpress\b/, "aliexpress"],
  [/\b(ui com|ubiquiti)\b/, "ubiquiti"],
  [/\bapple\b/, "apple"],
  [/\bdecathlon\b/, "decathlon"],
  [/\bikea\b/, "ikea"],
  [/\bcastorama\b/, "castorama"],
];

const STOP = new Set(["carte", "avoir", "www", "com", "fr", "sas", "sarl", "eu", "the", "les", "le", "la"]);

/** Clé de marchand : « AMZN Mktp FR », « Amazon EU SARL » → « amazon » ; sinon le premier mot significatif. */
export function merchantKey(name: string): string {
  const n = norm(name);
  for (const [re, key] of ALIASES) if (re.test(n)) return key;
  return n.split(" ").find((w) => w.length >= 3 && !STOP.has(w) && !/\d/.test(w)) ?? n;
}

/** Le libellé bancaire désigne-t-il ce marchand ? */
export function labelMatchesMerchant(label: string, merchant: string): boolean {
  const key = merchantKey(merchant);
  if (!key) return false;
  const n = norm(label);
  for (const [re, k] of ALIASES) if (k === key && re.test(n)) return true;
  return new RegExp(`\\b${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(n);
}

const days = (a: string, b: string) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86400_000);

export type MatchInvoice = { invoice_date: string | null; total: number | null; merchant: string };
export type MatchTransaction = { id: string; date: string; amount: number; label: string };
export type Candidate = { id: string; score: number; amount: boolean; merchant: boolean; gap: number };

/**
 * Note une opération candidate pour une facture : montant identique, même marchand, date d'achat
 * proche (la facture suit souvent l'achat : expédition, livraison). null si hors fenêtre.
 */
export function scoreCandidate(inv: MatchInvoice, tx: MatchTransaction): Candidate | null {
  if (!inv.invoice_date) return null;
  const purchase = cardDate(tx.label) ?? tx.date;
  const gap = days(purchase, inv.invoice_date);
  if (gap < -20 || gap > 7) return null;
  const amount = inv.total != null && Math.abs(-tx.amount - inv.total) <= 0.01;
  const merchant = labelMatchesMerchant(tx.label, inv.merchant);
  if (!amount && !merchant) return null;
  const score = (amount ? 60 : 0) + (merchant ? 30 : 0) + Math.max(0, 10 - Math.abs(gap));
  return { id: tx.id, score, amount, merchant, gap };
}

/** Opération à relier sans demander : une seule candidate avec le même montant et le même marchand. */
export function autoMatch(inv: MatchInvoice, txs: MatchTransaction[]): string | null {
  const sure = txs.map((t) => scoreCandidate(inv, t)).filter((c): c is Candidate => !!c && c.amount && c.merchant);
  return sure.length === 1 ? sure[0].id : null;
}

/** Une autorisation en cours, vue par le rapprochement : son enseigne, son montant (négatif), le jour du paiement. */
export type MatchHold = { label: string; amount: number; bought: string | null };

/**
 * Les autorisations en cours qui paient cette facture : même montant, même marchand, paiement proche — ce que le
 * rapprochement exigera de l'opération une fois que la banque l'aura écrite. Rien ne s'y relie : une autorisation
 * n'est pas une opération ; la facture dit seulement qu'elle attend. `today` : le jour retenu pour une autorisation
 * dont la banque ne donne pas le jour.
 */
export function heldPayments<H extends MatchHold>(inv: MatchInvoice, holds: readonly H[], today: string): H[] {
  return holds.filter((h) => {
    const c = scoreCandidate(inv, { id: "", date: h.bought ?? today, amount: h.amount, label: h.label });
    return !!c && c.amount && c.merchant;
  });
}

/* ---------- L'opération que le membre désigne lui-même ---------- */

/**
 * Ce que le membre tape pour retrouver l'opération qui a payé une facture : un jour, un montant, ou des mots.
 * `words` : chacun doit se lire dans le libellé, le marchand ou la note ; un montant se cherche aussi comme un texte
 * (un libellé porte parfois un nombre).
 */
export type PaymentQuery = { day: string | null; amount: number | null; words: string[] };

/** Nombre de mots retenus : au-delà, la saisie n'est plus une recherche. */
const QUERY_WORDS = 6;

/**
 * Lit la saisie. Un jour s'écrit comme l'écran l'écrit, le jour d'abord et avec son année (« 05/11/2026 »,
 * « 05.11.26 », « 2026-11-05 ») ; un montant sans son signe (« 120 », « 120,00 », « 1 229,90 € ») : une dépense et un
 * remboursement se cherchent de la même façon. Sans année, « 05.11 » est un montant. null : rien à chercher.
 */
export function paymentQuery(input: string): PaymentQuery | null {
  const s = input.replace(/\s+/g, " ").trim();
  if (!s) return null;
  const day = /^[\d/.\-' ]+$/.test(s) ? parseDay(s) : null;
  if (day) return { day, amount: null, words: [] };
  const amount = parseAmount(s);
  if (amount) return { day: null, amount: Math.abs(amount), words: [s] };
  return { day: null, amount: null, words: s.split(" ").slice(0, QUERY_WORDS) };
}

/* ---------- Ce que le lien fait de la catégorie de l'opération ---------- */

/** Un article d'une facture reliée, vu par la ventilation ; `category_id` nul : sans catégorie, ou catégorie retirée. */
export type SplitItem = { label: string; amount: number | null; category_id: string | null };

/**
 * Ce que les articles des factures reliées font d'une opération. « garde » : rien ne change — `choix`, sa catégorie
 * n'est pas de celles qu'une facture remplace (le membre l'a choisie) ; `articles`, tous les articles n'ont pas la
 * leur. « categorie » : elle prend celle des articles. « ventilation » : ses lignes, la plus grosse d'abord.
 */
export type SplitPlan =
  | { kind: "garde"; why: "choix" | "articles" }
  | { kind: "categorie"; category: string }
  | { kind: "ventilation"; category: string; parts: { category: string; label: string; amount: number }[] };

const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * La règle de la ventilation, pour l'écriture (`ventilate`, `src/server/invoices.ts`) comme pour ce que l'assistant en
 * dit avant « Confirmer ». C'est le montant de l'opération qui est réparti, au prorata des articles, l'arrondi sur la
 * plus grosse ligne : une facture n'est pas toujours au montant de son paiement (prix négocié, paiement en plusieurs
 * fois, facture d'origine d'un achat d'occasion). `overridable` : la catégorie de l'opération peut céder à une facture.
 */
export function splitPlan(amount: number, overridable: boolean, items: readonly SplitItem[]): SplitPlan {
  if (!overridable) return { kind: "garde", why: "choix" };
  const usable = items.filter((i) => i.category_id);
  if (!usable.length || usable.length < items.length) return { kind: "garde", why: "articles" };
  const byCat = new Map<string, { total: number; labels: string[] }>();
  for (const i of usable) {
    const g = byCat.get(i.category_id!) ?? { total: 0, labels: [] };
    g.total += Math.abs(i.amount ?? 0);
    g.labels.push(i.label);
    byCat.set(i.category_id!, g);
  }
  const groups = [...byCat.entries()].sort((a, b) => b[1].total - a[1].total);
  const sum = groups.reduce((s, [, g]) => s + g.total, 0);
  if (groups.length < 2 || sum <= 0) return { kind: "categorie", category: groups[0][0] };
  const parts = groups.map(([category, g]) => ({ category, label: g.labels.join(" · ").slice(0, 255), amount: cents((amount * g.total) / sum) }));
  parts[0].amount = cents(parts[0].amount + amount - parts.reduce((s, p) => s + p.amount, 0));
  return { kind: "ventilation", category: groups[0][0], parts };
}

/** Garantie légale de conformité (2 ans) à partir de la date d'achat. */
export function legalWarranty(date: string, months = 24): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}
