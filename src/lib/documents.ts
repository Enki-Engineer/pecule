/* Libellés du coffre de documents et de l'échéancier (écrans et assistant). */

import { labels, tk } from "./i18n.ts";

export const KIND_LABELS: Record<string, string> = labels({
  avis_impot: tk("Avis d'impôt"),
  taxe_fonciere: tk("Taxe foncière"),
  contrat: tk("Contrat"),
  bail: tk("Bail"),
  acte: tk("Acte"),
  pret: tk("Prêt"),
  assurance: tk("Assurance"),
  releve: tk("Relevé"),
  diagnostic: tk("Diagnostic"),
  fiscal: tk("Fiscal"),
  statuts: tk("Statuts"),
  devis: tk("Devis"),
  facture: tk("Facture"),
  prospectus: tk("Prospectus"),
  bulletin: tk("Bulletin"),
  export: tk("Export"),
  fiche: tk("Fiche"),
  note: tk("Note"),
  autre: tk("Autre"),
});

/** Nature d'un contrat (`TOPICS`, src/lib/contracts.ts) : les étiquettes du coffre. */
export const TOPIC_LABELS: Record<string, string> = labels({
  assurance_auto: tk("Assurance auto"),
  assurance_habitation: tk("Assurance habitation"),
  assurance_emprunteur: tk("Assurance emprunteur"),
  assurance_sante: tk("Mutuelle santé"),
  assurance_autre: tk("Autre assurance"),
  energie: tk("Électricité et gaz"),
  internet: tk("Box internet"),
  mobile: tk("Forfait mobile"),
  vehicule: tk("Location ou crédit auto"),
});

export const DOMAIN_LABELS: Record<string, string> = labels({
  banque: tk("Banque"),
  immobilier: tk("Immobilier"),
  patrimoine: tk("Patrimoine"),
  crypto: tk("Crypto"),
  impots: tk("Impôts"),
  retraite: tk("Retraite"),
  revenus: tk("Revenus"),
  budget: tk("Budget"),
  autre: tk("Autre"),
});

/** Ce à quoi un document se rattache (`entity_type`). */
export const ENTITY_LABELS: Record<string, string> = labels({
  property: tk("Bien"),
  loan: tk("Crédit"),
  asset: tk("Placement"),
  retirement: tk("Retraite"),
  projections: tk("Projections"),
});

/**
 * Ce à quoi un document est rattaché, tel que la liste l'écrit : en court (la commune d'un bien, sinon son nom) et
 * en entier (« Bien · Appartement de Nantes »). Nul sans rattachement, ou rattaché à ce que le membre ne voit pas :
 * jamais un identifiant écrit tel quel.
 */
export function attachedTo(d: { entity_type: string | null; entity_name?: string | null; entity_place?: string | null }): { short: string; full: string } | null {
  if (!d.entity_type) return null;
  const type = ENTITY_LABELS[d.entity_type] as string | undefined;
  if (d.entity_name) return { short: d.entity_place || d.entity_name, full: type ? `${type} · ${d.entity_name}` : d.entity_name };
  // La retraite et les projections sont celles du membre : elles n'ont pas d'autre nom.
  if (type && (d.entity_type === "retirement" || d.entity_type === "projections")) return { short: type, full: type };
  return null;
}

/**
 * L'écran de ce à quoi un document est rattaché : la fiche d'un bien ou d'un crédit, l'écran du patrimoine pour un
 * placement, qui n'a pas de page à lui. Nul sans rattachement, ou pour un genre que Pécule ne connaît pas.
 */
export function entityPath(type: string | null, id: string | null): string | null {
  if (type === "property" && id) return `/immobilier/${encodeURIComponent(id)}`;
  if (type === "loan" && id) return `/credits/${encodeURIComponent(id)}`;
  if (type === "asset") return "/patrimoine";
  if (type === "retirement") return "/retraite";
  if (type === "projections") return "/projections";
  return null;
}

/**
 * Ce à quoi un document se rattache par un choix : un bien, un crédit, un placement, pris dans la liste de ce que le
 * membre voit. La retraite et les projections, que d'anciens documents portent, se lisent mais ne se choisissent pas.
 */
export const ATTACH_TYPES = ["property", "loan", "asset"] as const;
export type AttachType = (typeof ATTACH_TYPES)[number];
export const isAttachType = (type: string): type is AttachType => (ATTACH_TYPES as readonly string[]).includes(type);

/** La valeur d'un choix de rattachement (« property:studio ») ; vide pour « rien ». */
export const attachValue = (type: string | null, id: string | null): string => (type ? `${type}:${id ?? ""}` : "");

/** Ce qu'un choix de rattachement désigne ; nul pour « rien », ou pour une valeur qui n'en est pas un. */
export function attachOf(value: string): { entityType: AttachType; entityId: string } | null {
  const at = value.indexOf(":");
  const type = value.slice(0, Math.max(at, 0));
  const id = value.slice(at + 1);
  return at > 0 && id && isAttachType(type) ? { entityType: type, entityId: id } : null;
}

/**
 * Le poids d'un fichier, dans l'unité qui se lit : des octets, des kilo-octets sans décimale, des méga-octets à une
 * décimale. Compté par 1 024, comme la limite d'un dépôt (« 20 Mo ») ; jamais « 1 024 ko ».
 */
export function fileWeight(bytes: number): { n: number; unit: "o" | "ko" | "Mo" } {
  if (bytes < 1024) return { n: Math.max(0, Math.round(bytes)), unit: "o" };
  const ko = Math.round(bytes / 1024);
  if (ko < 1000) return { n: ko, unit: "ko" };
  return { n: Math.round((bytes / (1024 * 1024)) * 10) / 10, unit: "Mo" };
}

export const RECURRENCE_LABELS: Record<string, string> = labels({ mensuel: tk("chaque mois"), trimestriel: tk("chaque trimestre"), annuel: tk("chaque année") });
