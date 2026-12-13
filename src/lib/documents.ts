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

export const RECURRENCE_LABELS: Record<string, string> = labels({ mensuel: tk("chaque mois"), trimestriel: tk("chaque trimestre"), annuel: tk("chaque année") });
