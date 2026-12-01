import { tk } from "./i18n.ts";

/*
 * Biens immobiliers : ce que l'écran et le serveur doivent dire de la même façon.
 */

/** Genres de bien proposés à la saisie. « locatif » ouvre le bail, le loyer et le rendement ; un bien lu dans un acte peut en porter un autre, gardé tel quel. */
export const PROPERTY_KIND_IDS = ["residence_principale", "residence_secondaire", "locatif", "sci", "autre"] as const;
export type PropertyKind = (typeof PROPERTY_KIND_IDS)[number];
/** Leur nom, à traduire au moment de l'afficher (`t(…)`). */
export const PROPERTY_KIND_LABELS: Record<PropertyKind, string> = {
  residence_principale: tk("Résidence principale"),
  residence_secondaire: tk("Résidence secondaire"),
  locatif: tk("Location##bien"),
  sci: "SCI",
  autre: tk("Autre##bien"),
};

/** Part proposée d'office : la moitié pour un bien commun (le cas d'un couple), le tout pour un bien à soi. Elle se corrige à la saisie. */
export const defaultShare = (shared: boolean): number => (shared ? 0.5 : 1);

/** Une part saisie en pourcentage (« 50 », « 33,3 ») ramenée entre 0 et 1 ; null si ce n'en est pas une. */
export function shareFromPercent(text: string): number | null {
  const v = Number(text.replace(/\s|%/g, "").replace(",", "."));
  if (!Number.isFinite(v) || v <= 0 || v > 100) return null;
  return Math.round(v * 100) / 10000;
}

/** La part telle qu'on la saisit : « 50 », « 33,33 ». */
export const percentOfShare = (share: number): string => String(Math.round(share * 10000) / 100).replace(".", ",");
