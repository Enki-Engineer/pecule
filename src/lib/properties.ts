import { locale, tk } from "./i18n.ts";

/*
 * Biens immobiliers : ce que l'écran et le serveur doivent dire de la même façon.
 */

/**
 * Genres de bien proposés à la saisie, dans l'ordre du choix : les biens que l'on peut désigner — détenus en direct ou
 * par une SCI —, puis l'immobilier détenu par des parts d'un fonds (la « pierre-papier »). Un bien lu dans un acte
 * peut porter un autre genre, gardé tel quel.
 */
export const PROPERTY_KIND_IDS = ["residence_principale", "residence_secondaire", "locatif", "local", "parking", "terrain", "sci", "scpi", "opci", "crowdfunding", "groupement", "autre"] as const;
export type PropertyKind = (typeof PROPERTY_KIND_IDS)[number];

/**
 * Ce qu'un genre de bien change à l'écran. `group` : un bien que l'on peut désigner (« bien » : sa commune, sa
 * surface, sa valeur et la part qu'on en a), ou des parts d'un fonds qui possède de l'immobilier (« parts » : ni
 * commune ni surface, mais un nombre de parts et une société de gestion, et des revenus distribués plutôt qu'un
 * loyer). `income` : il peut rapporter un revenu régulier.
 *
 * « sci » est un bien, pas des parts : il désigne depuis toujours le bien que détient une SCI, décrit comme un autre
 * (sa commune, sa valeur entière) et compté pour la part des parts que l'on a. Un genre déjà en service ne change pas
 * de sens : des fiches le portent.
 */
export type PropertyKindInfo = { label: string; group: "bien" | "parts" | "autre"; income: boolean };
export const PROPERTY_KIND_INFO: Record<PropertyKind, PropertyKindInfo> = {
  residence_principale: { label: tk("Résidence principale"), group: "bien", income: false },
  residence_secondaire: { label: tk("Résidence secondaire"), group: "bien", income: false },
  locatif: { label: tk("Location##bien"), group: "bien", income: true },
  local: { label: tk("Local commercial ou professionnel"), group: "bien", income: true },
  parking: { label: tk("Parking, garage ou cave"), group: "bien", income: true },
  terrain: { label: tk("Terrain"), group: "bien", income: false },
  sci: { label: tk("Bien détenu en SCI"), group: "bien", income: true },
  scpi: { label: tk("Parts de SCPI"), group: "parts", income: true },
  opci: { label: tk("Parts d'OPCI"), group: "parts", income: true },
  crowdfunding: { label: tk("Financement participatif immobilier"), group: "parts", income: true },
  groupement: { label: tk("Groupement foncier (forêt, vigne)"), group: "parts", income: true },
  autre: { label: tk("Autre##bien"), group: "autre", income: false },
};
/** Leur nom, à traduire au moment de l'afficher (`t(…)`). */
export const PROPERTY_KIND_LABELS = Object.fromEntries(PROPERTY_KIND_IDS.map((k) => [k, PROPERTY_KIND_INFO[k].label])) as Record<PropertyKind, string>;

const info = (kind: string): PropertyKindInfo | undefined => PROPERTY_KIND_INFO[kind as PropertyKind];

/** Des parts d'un fonds (SCPI, OPCI, financement participatif, groupement foncier) plutôt qu'un bien que l'on désigne. */
export const isShares = (kind: string): boolean => info(kind)?.group === "parts";

/** Le genre peut rapporter un revenu régulier : la saisie le propose. */
export const canEarn = (kind: string): boolean => info(kind)?.income === true;

/**
 * La fiche montre-t-elle ce que le bien rapporte — ce qu'il laisse chaque mois, son rendement ? Un bien loué,
 * toujours ; un autre genre qui peut rapporter, dès qu'un revenu lui est connu. Jamais un genre auquel la saisie ne
 * propose pas de revenu : la fiche ne montre rien que sa feuille ne sache corriger (une résidence qui fut une
 * location garde son ancien loyer en base, sans plus l'afficher).
 */
export const earns = (kind: string, monthly: number | string | null | undefined): boolean => kind === "locatif" || (canEarn(kind) && monthly != null && Number(monthly) > 0);

/** Faits clés tenus par la saisie d'un bien en parts : leur clé dans la fiche (`facts.fact_key`). */
export const SHARES_FACTS = { manager: "societe-de-gestion", units: "nombre-de-parts" } as const;

/** Part proposée d'office : la moitié pour un bien commun (le cas d'un couple), le tout pour un bien à soi. Elle se corrige à la saisie. */
export const defaultShare = (shared: boolean): number => (shared ? 0.5 : 1);

/**
 * Une part saisie en pourcentage (« 50 », « 33,3 ») ou en fraction, comme l'écrit un acte (« 1/3 », « 2/5 »), ramenée
 * entre 0 et 1 ; null si ce n'en est pas une. La base garde quatre décimales : un tiers y vaut 0,3333.
 */
export function shareFromPercent(text: string): number | null {
  const s = text.replace(/\s|%/g, "").replace(/,/g, ".");
  const fraction = /^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/.exec(s);
  const v = fraction ? (Number(fraction[2]) > 0 ? (Number(fraction[1]) / Number(fraction[2])) * 100 : Number.NaN) : Number(s);
  if (!Number.isFinite(v) || v <= 0 || v > 100) return null;
  return Math.round(v * 100) / 10000;
}

/** La part telle qu'on la saisit : « 50 », « 33,33 ». */
export const percentOfShare = (share: number): string => String(Math.round(share * 10000) / 100).replace(".", ",");

/** Une part dite en pourcentage, dans les nombres de la langue en cours et sans son signe : 0,3333 → « 33,33 ». */
export const sharePercent = (share: number): string => (Math.round(share * 10000) / 100).toLocaleString(locale(), { maximumFractionDigits: 2 });

/** Les quotes-parts qu'un acte écrit le plus souvent, proposées d'un geste sous le champ : le clavier des chiffres d'un téléphone n'a pas de « / ». */
export const COMMON_SHARES = ["1/2", "1/3", "1/4", "2/3", "3/4"] as const;

/**
 * Comment un bien ou un placement est détenu, d'après à qui il est, la part comptée et son genre : « entier », en
 * indivision avec quelqu'un qui n'est pas du foyer, commun au foyer, ou « partie » — des parts (SCI, SCPI…) ou un
 * placement dont on ne tient qu'une part, pour lesquels on ne parle pas d'indivision. `shared` : commun, dans un foyer
 * de plusieurs membres ; `estate` : de l'immobilier ; `kind` : le genre du bien, s'il a sa fiche.
 */
export type Holding = "entier" | "commun" | "indivision" | "partie";
export function holding(o: { shared: boolean; share: number; estate: boolean; kind?: string | null }): Holding {
  if (o.share >= 1) return "entier";
  if (o.shared) return "commun";
  return o.estate && o.kind !== "sci" && !isShares(o.kind ?? "") ? "indivision" : "partie";
}

/** Leur nom, à traduire au moment de l'afficher (`t(…)`) ; « partie » n'en a pas : l'écran ne dit alors que la part. */
export const HOLDING_LABELS: Record<Exclude<Holding, "partie">, string> = { entier: tk("En entier"), commun: tk("Commun au foyer"), indivision: tk("En indivision") };

/** Un crédit du bien, pour ce qui revient au membre : ce qu'il reste dû, sa mensualité, et la part que ce crédit porte. */
export type PartLoan = { remaining: number; monthly: number | null; share?: number | null };

/** Ce qui revient au membre d'un bien : ce que son patrimoine en compte. */
export type MemberPart = { value: number | null; debt: number; equity: number | null; monthlyLoans: number; rent: number | null; monthlyCashflow: number | null };

const cents = (v: number) => Math.round(v * 100) / 100;

/**
 * Ce qui revient au membre d'un bien : sa quote-part de la valeur, du loyer et des charges, et de chaque crédit la
 * part que ce crédit porte — pas celle du bien : qui a emprunté seul pour acheter son tiers doit tout son crédit.
 * C'est le compte que fait le patrimoine (valeur × part − restant dû × part du crédit). Un crédit dont la part n'est
 * pas dite — une réponse gardée par l'appareil avant que le serveur ne la rende — prend celle du bien.
 */
export function memberPart(o: { value: number | null; share: number; rent: number | null; charges: number | null; loans: PartLoan[] }): MemberPart {
  const of = (l: PartLoan) => l.share ?? o.share;
  const value = o.value == null ? null : cents(o.value * o.share);
  const debt = cents(o.loans.reduce((s, l) => s + l.remaining * of(l), 0));
  const monthlyLoans = cents(o.loans.reduce((s, l) => s + (l.monthly ?? 0) * of(l), 0));
  const rent = o.rent == null ? null : cents(o.rent * o.share);
  return {
    value,
    debt,
    equity: value == null ? null : cents(value - debt),
    monthlyLoans,
    rent,
    monthlyCashflow: o.rent == null ? null : cents((o.rent - (o.charges ?? 0)) * o.share - monthlyLoans),
  };
}

/** La fiche dit-elle « ta part » à côté des chiffres du bien entier ? Dès que le bien, ou un de ses crédits, n'est pas compté en entier. */
export const partShown = (share: number, loans: PartLoan[]): boolean => share < 1 || loans.some((l) => l.share != null && l.share < 1);
