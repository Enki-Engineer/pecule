/**
 * Clé de libellé : forme normalisée d'un libellé bancaire, stable d'un mois à l'autre
 * (« Carte 11 10 26 Mcdonald S Cb 1234 » → « mcdonald s »). Sert à reconnaître une
 * opération déjà vue pour lui reprendre sa catégorie.
 */
import { fxLine, fxOnly, withoutFx } from "./fx-label.ts";
import { labels, t, td, tk } from "./i18n.ts";

/**
 * Faux noms : ce qu'une source écrit à la place du nom qu'elle ne connaît pas. Ce n'est le nom de personne — ni un
 * titre à l'écran, ni de quoi faire une clé de libellé : toutes les opérations « inconnues » se ressembleraient, et
 * chacune reprendrait la catégorie de la précédente (relevé le 21/12/2026 sur une vraie installation : un salaire, un
 * remboursement et des achats par carte y portaient le même faux nom).
 */
export const NO_NAMES: readonly string[] = ["Inconnu", "Unknown"];

/** Ce qui est gardé à la place d'un libellé que la banque n'a pas écrit : une donnée, en français, traduite à l'affichage (`shownLabel`). */
export const NO_LABEL = tk("(sans libellé)");

/** Pas de nom : rien, ou un faux nom. */
export function noName(name: string | null | undefined): boolean {
  const n = (name ?? "").trim().toLowerCase();
  return !n || NO_NAMES.some((p) => p.toLowerCase() === n);
}

/**
 * La clé d'un libellé — ou du nom de l'opération, s'il en a un vrai. La ligne de change d'un achat en devise n'en fait
 * pas partie : un libellé qui n'est que cette ligne n'a pas de clé (« 30 00 Usd 1 Euro 1 … » donnait « usd euro »,
 * la même pour tous les achats en dollars), et l'opération n'est alors classée d'après aucune autre.
 */
export function labelKey(label: string, merchant?: string | null): string {
  const base = (merchant && !noName(merchant) && merchant.trim().length >= 3 ? merchant : withoutFx(label)) ?? "";
  // Borné d'emblée : un libellé démesuré (fichier hostile) ne doit pas coûter du calcul.
  return base
    .slice(0, 400)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/^(carte|prlv sepa|prlv|vir sepa|vir inst|vir|avoir|retrait dab)\b/g, " ")
    .replace(/\b\d{2}\s\d{2}\s\d{2,4}\b/g, " ") // dates « 11 10 26 »
    .replace(/\bcb\s*\d+\b/g, " ") // « Cb 1234 »
    .replace(/(?<![a-z])[a-z]*\d[a-z\d]*/g, " ") // références contenant des chiffres
    .replace(/[^a-z]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

/** Titulaire d'un compte : « joint » (compte commun), « pro », « autre », ou le prénom d'une personne du foyer en minuscules. */
export type Owner = string;
export type AccountKind = "courant" | "carte" | "epargne" | "autre";

/** Code de titulaire d'une personne du foyer : son prénom en minuscules. */
export const ownerKey = (name: string) => name.trim().toLowerCase().slice(0, 16);

/**
 * Ce qu'il faut savoir du foyer pour attribuer un compte : prénoms des membres (ceux qui se connectent),
 * des autres personnes (un enfant) et banques dont les comptes sont professionnels.
 */
export type Household = { members: string[]; others?: string[]; proInstitutions?: string[] };

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
const names = (list: string[] | undefined, text: string) =>
  (list ?? []).filter((p) => p.trim() && new RegExp(`(^|[^A-Z])${plain(p.trim()).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Z]|$)`).test(text));

/**
 * Déduit le titulaire et la nature d'un compte à partir de son intitulé bancaire : banque professionnelle,
 * sinon le compte d'une personne sans connexion nommée dans l'intitulé, sinon un compte joint (« M X OU MME Y »,
 * ou plusieurs membres nommés), sinon le seul membre nommé, sinon « autre ».
 */
export function classifyAccount(name: string, institution?: string | null, household: Household = { members: [] }): { owner: Owner; kind: AccountKind } {
  const n = plain(name);
  const kind: AccountKind = n.startsWith("CARTE") ? "carte" : /LIVRET|LDD|PEL|CEL|EPARGNE/.test(n) ? "epargne" : "courant";
  if (institution && (household.proInstitutions ?? []).some((p) => p.trim() && plain(institution).includes(plain(p.trim())))) return { owner: "pro", kind };
  const other = names(household.others, n);
  if (other.length) return { owner: ownerKey(other[0]), kind };
  const members = names(household.members, n);
  if (/ (OU|ET) /.test(n) || members.length > 1) return { owner: "joint", kind };
  if (members.length === 1) return { owner: ownerKey(members[0]), kind };
  return { owner: "autre", kind };
}

/** Codes de titulaire réservés : le compte commun, « professionnel », « autres ». Tout autre code est un prénom. */
export const RESERVED_OWNERS: readonly string[] = ["joint", "pro", "autre"];

/**
 * Les titulaires qu'un compte peut recevoir, dans l'ordre où on les propose : le compte commun, chaque membre, chaque
 * autre personne du foyer, puis « professionnel » et « autres ». Un compte garde aussi le titulaire qu'il a déjà,
 * même s'il n'est plus de cette liste — le prénom d'un membre retiré du foyer : c'est à qui le montre de l'y ajouter.
 */
export function ownerChoices(household: { members: string[]; others?: string[] }): Owner[] {
  const people = [...household.members, ...(household.others ?? [])].map(ownerKey).filter((key) => key && !RESERVED_OWNERS.includes(key));
  return [...new Set(["joint", ...people, "pro", "autre"])];
}

/** Libellé d'un titulaire : les codes réservés ont le leur, un prénom est affiché avec ses majuscules (« jean-luc » → « Jean-Luc »). */
export const ownerLabel = (o: string) => OWNER_LABELS[o] || o.replace(/(^|[\s-])(\p{L})/gu, (_m, sep: string, c: string) => sep + c.toUpperCase());

/** Comptes regroupés par titulaire : ordre habituel, puis les autres titulaires (par ordre alphabétique). */
export function groupByOwner<T extends { owner: string }>(list: T[], order: readonly string[]): { owner: string; list: T[] }[] {
  const extra = [...new Set(list.map((a) => a.owner))].filter((o) => !order.includes(o)).sort();
  return [...order.slice(0, -2), ...extra, ...order.slice(-2)].map((o) => ({ owner: o, list: list.filter((a) => a.owner === o) })).filter((g) => g.list.length);
}

// Codes réservés (traduits à la lecture) ; tout autre code est le prénom d'une personne du foyer.
export const OWNER_LABELS: Record<string, string> = labels({
  joint: tk("Compte commun"),
  pro: tk("Professionnel"),
  autre: tk("Autres"),
});
/** Ordre des groupes de comptes : le compte commun, les personnes (ordre alphabétique), puis « autres » et « professionnel ». */
export const OWNER_ORDER: readonly string[] = ["joint", "autre", "pro"];

/** Libellé affiché : sans la date de carte (« Carte 11 10 26 »), le n° de carte ni les préfixes SEPA. */
export function displayLabel(label: string): string {
  const s = (withoutFx(label) || label)
    .replace(/^(Carte|Avoir)\s+\d{2}\s\d{2}\s\d{2,4}\s+/i, "")
    .replace(/^Prlv Sepa\s+/i, "")
    // « Vir Virement depuis … » (intitulé générique de la banque) : un seul « Virement ».
    .replace(/^Vir\s+(?=Virement\s)/i, "")
    .replace(/^Vir(\s+Inst|\s+Sepa)?\s+/i, "Virement ")
    .replace(/\s+Cb\s*\d{4}$/i, "")
    .trim();
  return s || label;
}

/** Le libellé tel que l'écran le montre : raccourci, ou « (sans libellé) » dans la langue du membre. */
export const shownLabel = (label: string): string => (label === NO_LABEL ? t(NO_LABEL) : displayLabel(label));

/** Libellé fait surtout de chiffres (prélèvements de prêts « 05210 N22… », « 06130 … ») : illisible tel quel. */
export function isCodeLabel(label: string): boolean {
  const s = displayLabel(label).replace(/\s+/g, "");
  const digits = (s.match(/\d/g) ?? []).length;
  return s.length > 0 && (/^\d{4,}/.test(s) || digits / s.length > 0.6);
}

/**
 * Intitulé d'un libellé de banque : sa première ligne (les suivantes portent le texte du créancier et les références),
 * sans la ligne de change d'un achat en devise — qu'elle suive le marchand, le précède ou tienne la ligne d'avant.
 */
export const bankHeadline = (label: string): string => withoutFx(label).split("\n")[0].trim() || label.split("\n")[0].trim();

/** Libellé de la banque (en capitales) tel qu'on l'affiche : son intitulé, sans préfixe SEPA ni date de carte. */
export function displayBankLabel(label: string): string {
  const s = bankHeadline(label)
    // « CARTE 05/11/26 … CB*1234 », ou la même ligne gardée ponctuation en espaces (« Carte 05 11 26 … Cb 1234 »).
    .replace(/^(CARTE|AVOIR)\s+\d{2}[/ ]\d{2}[/ ]\d{2,4}\s+/i, "")
    .replace(/\s+CB[* ]?\d{4}$/i, "")
    .replace(/^PRLV SEPA\s+/i, "")
    .replace(/^VIR\s+(?=Virement\s)/i, "")
    .replace(/^VIR(\s+INST|\s+SEPA)?\s+/i, "Virement ")
    .trim();
  const cased = s === s.toUpperCase() || /^Virement [^a-z]+$/.test(s) ? s.toLowerCase().replace(/(^|[\s\-'.(/])\p{L}/gu, (c) => c.toUpperCase()) : s;
  return cased || label;
}

/**
 * Ce que le créancier ou le donneur d'ordre a écrit (« Solde impôt revenus 2025 », « Votre abonnement mobile »),
 * lu dans les lignes qui suivent l'intitulé d'un libellé de banque : sans les références (mandat, numéros de
 * contrat, identifiants), qui ne disent rien à la lecture. Null s'il ne reste aucun mot.
 */
export function bankMotif(label: string | null | undefined): string | null {
  // La ligne de change d'un achat en devise n'est pas un texte du créancier.
  const lines = withoutFx(label)
    .split("\n")
    .slice(1)
    .map((l) => l.trim())
    .filter(Boolean);
  let text = "";
  let previous = "";
  for (const line of lines) {
    if (/^(RUM|R[ée]f\.?|REF)(\s|:|$)/i.test(line)) continue;
    // La banque coupe un texte long en lignes de 40 caractères : un mot coupé se recolle.
    const cut = previous.length >= 40 && /\p{Ll}$/u.test(previous) && /^\p{Ll}/u.test(line);
    text += (text && !cut ? " " : "") + line;
    previous = line;
  }
  const words = text
    .replace(/[-_/()]+/g, " ")
    .split(/\s+/)
    // Un numéro (4 chiffres ou plus dans le mot) est une référence, sauf une année.
    .filter((w) => w && ((w.match(/\d/g) ?? []).length < 4 || /^(19|20)\d{2}$/.test(w)));
  const out = words
    .join(" ")
    .replace(/\s+([:;,.])/g, "$1")
    .replace(/^[\s:;,.*]+|[\s:;,.*]+$/g, "");
  if (!/\p{L}{3}/u.test(out)) return null;
  // Tout en capitales : une seule majuscule, comme une phrase.
  const cased = out === out.toUpperCase() ? out.charAt(0) + out.slice(1).toLowerCase() : out;
  return cased.slice(0, 140);
}

/**
 * Titre d'une opération : son nom, sinon son libellé nettoyé ; pour un libellé codé, le libellé de la banque, sinon la
 * catégorie ou le code. Un faux nom n'est pas un titre. Un achat en devise dont la source n'a transmis que la ligne de
 * change prend le marchand que nomme le libellé de la banque ; à défaut il est dit tel quel, avec sa devise — jamais
 * par les chiffres de son cours.
 */
export function txTitle(tx: { merchant: string | null; label: string; bank_label?: string | null; category_name?: string | null }): string {
  if (tx.merchant && !noName(tx.merchant)) return tx.merchant;
  if (fxOnly(tx.label)) {
    const head = tx.bank_label ? bankHeadline(tx.bank_label) : "";
    return head && !fxOnly(head) ? displayBankLabel(tx.bank_label!) : t("Achat en devise ({devise})", { devise: fxLine(tx.label)!.currency });
  }
  if (tx.label === NO_LABEL && tx.bank_label) return displayBankLabel(tx.bank_label);
  if (!isCodeLabel(tx.label)) return shownLabel(tx.label);
  if (tx.bank_label) return displayBankLabel(tx.bank_label);
  const code = displayLabel(tx.label).split(/\s+/)[0];
  return tx.category_name ? `${td(tx.category_name)} · ${code}` : /^\d+$/.test(code) ? t("Opération n° {code}", { code }) : t("Opération {code}", { code });
}
