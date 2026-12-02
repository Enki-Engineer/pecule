import { tk } from "./i18n.ts";

/*
 * Placements saisis à la main : ce qu'ils sont. Un type dit la poche du patrimoine où il se range, ce qu'il vaut de
 * demander (le montant versé, pour en suivre la plus-value) et, pour un produit qui porte un nom que tout le monde
 * connaît, le nom proposé d'office. Le type est gardé (`assets.kind`) ; la poche en découle.
 */

export type AssetCategory = "epargne" | "placement" | "immobilier" | "autre";

/** Types proposés à la saisie, dans l'ordre du choix : l'épargne, les placements, le reste. */
export const ASSET_KIND_IDS = [
  "livret_a",
  "ldds",
  "lep",
  "livret_jeune",
  "pel",
  "cel",
  "livret",
  "compte_a_terme",
  "assurance_vie",
  "pea",
  "compte_titres",
  "epargne_retraite",
  "epargne_salariale",
  "obligations",
  "non_cote",
  "or",
  "immobilier",
  "vehicule",
  "objets",
  "pret_accorde",
  "autre",
] as const;
export type AssetKind = (typeof ASSET_KIND_IDS)[number];

/**
 * `category` : la poche. `france` : un produit d'épargne propre à la France, proposé aux seuls foyers qui y vivent.
 * `named` : son nom se propose tel quel (« Livret A »). `invested` : le montant versé vaut d'être demandé (un
 * placement dont la valeur bouge). `estate` : un bien immobilier sans fiche — proposé seulement au foyer qui a retiré
 * l'écran Immobilier, les autres passent par « Un bien immobilier ».
 */
export type AssetKindInfo = { label: string; category: AssetCategory; france?: boolean; named?: boolean; invested?: boolean; estate?: boolean };
export const ASSET_KIND_INFO: Record<AssetKind, AssetKindInfo> = {
  livret_a: { label: tk("Livret A"), category: "epargne", france: true, named: true },
  ldds: { label: tk("LDDS"), category: "epargne", france: true, named: true },
  lep: { label: tk("LEP"), category: "epargne", france: true, named: true },
  livret_jeune: { label: tk("Livret jeune"), category: "epargne", france: true, named: true },
  pel: { label: tk("PEL"), category: "epargne", france: true, named: true },
  cel: { label: tk("CEL"), category: "epargne", france: true, named: true },
  livret: { label: tk("Livret ou compte d'épargne"), category: "epargne" },
  compte_a_terme: { label: tk("Compte à terme"), category: "epargne", named: true },
  assurance_vie: { label: tk("Assurance vie"), category: "placement", named: true, invested: true },
  pea: { label: tk("PEA"), category: "placement", france: true, named: true, invested: true },
  compte_titres: { label: tk("Compte-titres"), category: "placement", named: true, invested: true },
  epargne_retraite: { label: tk("Épargne retraite (PER…)"), category: "placement", invested: true },
  epargne_salariale: { label: tk("Épargne salariale (PEE…)"), category: "placement", invested: true },
  obligations: { label: tk("Obligations, prêts participatifs"), category: "placement", invested: true },
  non_cote: { label: tk("Parts d'entreprise, non coté"), category: "placement", invested: true },
  or: { label: tk("Or, métaux précieux"), category: "placement", invested: true },
  immobilier: { label: tk("Bien immobilier"), category: "immobilier", estate: true, invested: true },
  vehicule: { label: tk("Véhicule"), category: "autre" },
  objets: { label: tk("Objets de valeur"), category: "autre" },
  pret_accorde: { label: tk("Argent prêté à un proche"), category: "autre" },
  autre: { label: tk("Autre##placement"), category: "autre" },
};

export const isAssetKind = (value: unknown): value is AssetKind => typeof value === "string" && (ASSET_KIND_IDS as readonly string[]).includes(value);

/**
 * Types proposés à un foyer : les produits propres à la France pour qui y vit, et « Bien immobilier » seulement si
 * le foyer n'a pas l'écran Immobilier (`estate`).
 */
export const assetKindsFor = (opts: { france: boolean; estate: boolean }): AssetKind[] =>
  ASSET_KIND_IDS.filter((k) => {
    const i = ASSET_KIND_INFO[k];
    return (opts.france || !i.france) && (opts.estate || !i.estate);
  });

/** Les mêmes, rangés par poche pour le choix (une poche sans type n'y figure pas). */
export function assetKindGroups(kinds: readonly AssetKind[]): { category: AssetCategory; kinds: AssetKind[] }[] {
  const order: AssetCategory[] = ["epargne", "placement", "immobilier", "autre"];
  return order.map((category) => ({ category, kinds: kinds.filter((k) => ASSET_KIND_INFO[k].category === category) })).filter((g) => g.kinds.length);
}
