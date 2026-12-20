import { locale, tk } from "./i18n.ts";
import type { Right } from "./property-rights.ts";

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

/**
 * Le bien n'est pas au membre lui-même : une société le détient, dont il a des parts — le bien d'une SCI, les parts
 * d'un fonds. C'est elle la propriétaire : on n'y parle pas d'indivision (`holding`), et ce qu'un propriétaire doit en
 * son nom — la taxe foncière — est dû par elle (`taxCharge`, src/lib/property-tax.ts).
 */
export const heldByCompany = (kind: string | null | undefined): boolean => kind === "sci" || isShares(kind ?? "");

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

/*
 * Ce qu'une part garde. Une part est un nombre entre 0 et 1, gardé à douze décimales (`SHARE_DECIMALS`) : assez pour
 * qu'un tiers d'un bien soit le tiers de sa valeur au centime — à quatre décimales, un tiers valait 0,3333, et le
 * tiers de 300 000 comptait 99 990 au lieu de 100 000 (relevé le 19/12/2026 en saisissant un bien tenu à trois). La
 * part s'affiche toujours à deux décimales de pourcentage (`sharePercent` : « 33,33 % ») ; c'est le compte qui est
 * exact, pas l'affichage qui s'allonge.
 */

/** Décimales gardées d'une part : celles des colonnes `share` (`assets`, `loans`, `asset_shares`, `loan_shares`). */
export const SHARE_DECIMALS = 12;

const kept = (v: number) => Math.round(v * 10 ** SHARE_DECIMALS) / 10 ** SHARE_DECIMALS;

/**
 * Les dénominateurs des fractions qu'un acte écrit et qu'aucun pourcentage ne dit en entier — tiers, sixièmes,
 * septièmes, neuvièmes, onzièmes, douzièmes : une part qui n'en est que l'arrondi est rendue à sa fraction
 * (`exactShare`). Une autre fraction (1/24, 5/18) s'écrit telle quelle à la saisie.
 */
export const EXACT_DENOMINATORS = [3, 6, 7, 9, 11, 12] as const;

/** À partir de combien de décimales une part arrondie se reconnaît : quatre (« 33,33 % »), trois pour un tiers (« 33,3 % »). */
const firstDecimals = (denominator: number) => (denominator === 3 ? 3 : 4);

/** La part a-t-elle exactement `k` décimales au plus ? */
const written = (v: number, k: number) => Math.round(v * 10 ** k) / 10 ** k === v;

/**
 * Une part telle qu'elle arrive — saisie en pourcentage, donnée par un assistant, gardée par un écran d'avant —,
 * rendue à la fraction qu'elle arrondit : 0,3333 (« 33,33 % ») et 0,333 sont un tiers, 0,6667 et 0,6666 deux tiers,
 * 0,1667 un sixième, 0,1429 un septième… L'arrondi comme la troncature sont reconnus, à quatre décimales ou plus
 * (trois pour les tiers). Toute autre part est gardée telle quelle, à douze décimales : « 33 % » reste 0,33.
 */
export function exactShare(v: number): number {
  const share = kept(v);
  for (let k = 3; k < SHARE_DECIMALS; k++) {
    if (!written(share, k)) continue;
    const digits = Math.round(share * 10 ** k);
    for (const d of EXACT_DENOMINATORS) {
      if (k < firstDecimals(d)) continue;
      for (let n = 1; n < d; n++) {
        const scaled = (n * 10 ** k) / d;
        // Une fraction qui tombe juste à cette précision (3/6, 6/12) n'est l'arrondi de rien.
        if (Number.isInteger(scaled)) continue;
        if (digits === Math.round(scaled) || digits === Math.floor(scaled)) return kept(n / d);
      }
    }
    break;
  }
  return share;
}

/**
 * Chaque part arrondie à quatre décimales au plus — ce que la base gardait avant ses douze décimales — et la
 * fraction à laquelle `exactShare` la rend : la liste que la migration applique aux parts déjà enregistrées (un test
 * compare les deux).
 */
export function roundedShares(): [number, number][] {
  const out = new Map<number, number>();
  for (let digits = 1; digits < 10000; digits++) {
    const from = digits / 10000;
    const to = exactShare(from);
    if (to !== from) out.set(from, to);
  }
  return [...out].sort((a, b) => a[0] - b[0]);
}

/**
 * La fraction simple que vaut une part, si elle en est une : 0,333333333333 → [1, 3], 0,03125 → [1, 32]. `max` : le
 * plus grand dénominateur cherché. Rien pour une part qu'aucune fraction de cette taille ne dit.
 */
export function fractionOf(share: number, max = 1000): [number, number] | null {
  for (let d = 2; d <= max; d++) {
    const n = Math.round(share * d);
    if (n > 0 && n < d && Math.abs(share - n / d) < 0.6 / 10 ** SHARE_DECIMALS) return [n, d];
  }
  return null;
}

/**
 * Une part saisie en pourcentage (« 50 », « 12,5 ») ou en fraction, comme l'écrit un acte (« 1/3 », « 2/5 »), ramenée
 * entre 0 et 1 ; null si ce n'en est pas une. Une fraction est gardée entière ; un pourcentage qui n'est que
 * l'arrondi d'une fraction simple (« 33,33 », « 66,67 », « 16,67 ») est pris pour elle (`exactShare`).
 */
export function shareFromPercent(text: string): number | null {
  const s = text.replace(/\s|%/g, "").replace(/,/g, ".");
  const fraction = /^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/.exec(s);
  const v = fraction ? (Number(fraction[2]) > 0 ? Number(fraction[1]) / Number(fraction[2]) : Number.NaN) : Number(s) / 100;
  if (!s || !Number.isFinite(v) || v <= 0 || v > 1) return null;
  return fraction ? kept(v) : exactShare(v);
}

/**
 * La part telle que son champ la porte, et telle que `shareFromPercent` la relit à l'identique : un pourcentage
 * quand deux décimales le disent en entier (« 50 », « 12,5 »), sinon sa fraction (« 1/3 », « 1/24 ») — un
 * vingt-quatrième rouvert en « 4,17 » puis enregistré n'aurait plus été un vingt-quatrième —, à défaut le
 * pourcentage entier.
 */
export function shareField(share: number): string {
  const percent = Math.round(share * 10 ** SHARE_DECIMALS) / 10 ** (SHARE_DECIMALS - 2);
  if (!written(percent, 2)) {
    const f = fractionOf(share);
    if (f) return `${f[0]}/${f[1]}`;
  }
  return String(percent).replace(".", ",");
}

/** Une part dite en pourcentage, dans les nombres de la langue en cours et sans son signe : un tiers → « 33,33 ». */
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
  return o.estate && !heldByCompany(o.kind) ? "indivision" : "partie";
}

/** Leur nom, à traduire au moment de l'afficher (`t(…)`) ; « partie » n'en a pas : l'écran ne dit alors que la part. */
export const HOLDING_LABELS: Record<Exclude<Holding, "partie">, string> = { entier: tk("En entier"), commun: tk("Commun au foyer"), indivision: tk("En indivision") };

/** Un crédit du bien, pour ce qui revient au membre : ce qu'il reste dû, sa mensualité, et la part que ce crédit porte. */
export type PartLoan = { remaining: number; monthly: number | null; share?: number | null };

/**
 * Ce qui revient au membre d'un bien : ce que son patrimoine en compte. `full` : ce que vaudrait sa quote-part en
 * pleine propriété — la même que `value`, sauf pour qui n'a que la nue-propriété ou l'usufruit (absent d'une réponse
 * gardée par l'appareil avant que le serveur ne le rende).
 */
export type MemberPart = { value: number | null; full?: number | null; debt: number; equity: number | null; monthlyLoans: number; rent: number | null; monthlyCashflow: number | null };

/** Le droit détenu sur le bien, pour ce qui revient au membre : sa nature, et ce qu'il vaut en part de la pleine propriété (`rightValue`). */
export type PartRight = { kind: Right; rate: number };

const cents = (v: number) => Math.round(v * 100) / 100;

/**
 * Ce qui revient au membre d'un bien : sa quote-part de la valeur, du loyer et des charges, et de chaque crédit la
 * part que ce crédit porte — pas celle du bien : qui a emprunté seul pour acheter son tiers doit tout son crédit.
 * C'est le compte que fait le patrimoine (valeur × part × ce que vaut le droit − restant dû × part du crédit). Un
 * crédit dont la part n'est pas dite — une réponse gardée par l'appareil avant que le serveur ne la rende — prend
 * celle du bien. `right` : le droit détenu, quand ce n'est pas la pleine propriété — la valeur comptée est alors
 * celle de ce droit ; les loyers vont à l'usufruitier, rien n'en revient au nu-propriétaire, qui ne porte pas non
 * plus les charges courantes : ni loyer ni cash-flow ne lui sont comptés, ses crédits restent les siens.
 */
export function memberPart(o: { value: number | null; share: number; rent: number | null; charges: number | null; loans: PartLoan[]; right?: PartRight | null }): MemberPart {
  const of = (l: PartLoan) => l.share ?? o.share;
  const full = o.value == null ? null : cents(o.value * o.share);
  // Comme le patrimoine : la part d'abord, arrondie, puis ce que vaut le droit — le même centime des deux côtés.
  const value = full == null ? null : cents(full * (o.right?.rate ?? 1));
  // La part de chaque crédit est arrondie avant d'être ajoutée : c'est le compte du patrimoine (`computeWealth`), dont la
  // fiche d'un bien à plusieurs crédits s'écartait d'un centime. Les mensualités, elles, s'ajoutent puis s'arrondissent,
  // comme l'écran du patrimoine les ajoute.
  const debt = cents(o.loans.reduce((s, l) => s + cents(l.remaining * of(l)), 0));
  const monthlyLoans = cents(o.loans.reduce((s, l) => s + (l.monthly ?? 0) * of(l), 0));
  const earned = o.right?.kind === "nue" ? null : o.rent;
  return {
    value,
    full,
    debt,
    equity: value == null ? null : cents(value - debt),
    monthlyLoans,
    rent: earned == null ? null : cents(earned * o.share),
    monthlyCashflow: earned == null ? null : cents((earned - (o.charges ?? 0)) * o.share - monthlyLoans),
  };
}

/**
 * La fiche dit-elle « ta part » à côté des chiffres du bien entier ? Dès que le bien, ou un de ses crédits, n'est pas
 * compté en entier — ou que le droit détenu n'est pas la pleine propriété.
 */
export const partShown = (share: number, loans: PartLoan[], right?: Right | null): boolean => share < 1 || loans.some((l) => l.share != null && l.share < 1) || (right != null && right !== "pleine");
