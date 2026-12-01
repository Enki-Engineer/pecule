/*
 * Choix de la période (barre du haut sur ordinateur, feuille de l'écran Analyse sur téléphone) : la période où
 * mène une flèche, les années que la grille laisse parcourir, et le déplacement au clavier dans la grille des mois.
 */

import { addMonths, isYearPeriod, shiftPeriod } from "./periods.ts";
import { yearBounds } from "./ops-filters.ts";

/** Mois d'avant toujours proposés, même sans opération : trois ans. */
export const RECENT_MONTHS = 36;

/** Période en cours, au pas de `value` : l'année d'aujourd'hui pour une année entière, sinon le mois d'aujourd'hui. */
export const currentOf = (value: string | null, now: string) => (value && isYearPeriod(value) ? now.slice(0, 4) : now);

/**
 * Où mène une flèche (−1 : avant, +1 : après) ; null si elle ne mène nulle part — on ne va pas dans une période à
 * venir. Sans période choisie (« Toutes les dates »), la flèche d'avant commence par le mois en cours.
 */
export function stepTarget(value: string | null, delta: number, now: string): string | null {
  if (!value) return delta < 0 ? now : null;
  const next = shiftPeriod(value, delta);
  return next <= currentOf(value, now) ? next : null;
}

/**
 * Années que la grille laisse parcourir : de la plus ancienne qui a des opérations — ou d'il y a trois ans, comme
 * les flèches y mènent de toute façon — à l'année en cours. L'année de la période choisie en fait toujours partie.
 */
export function pickerBounds(known: string[], now: string, value: string | null): { min: number; max: number } {
  return yearBounds([...known, addMonths(now, 1 - RECENT_MONTHS)], now, value ?? undefined);
}

/**
 * Case atteinte depuis `from` par une touche fléchée, dans une grille de `cols` colonnes : la première case libre
 * dans cette direction, ou `from` s'il n'y en a pas. `enabled` : les cases qui se choisissent.
 */
export function moveInGrid(from: number, key: string, enabled: boolean[], cols = 3): number {
  const delta = key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 : key === "ArrowUp" ? -cols : key === "ArrowDown" ? cols : 0;
  if (!delta) return from;
  for (let i = from + delta; i >= 0 && i < enabled.length; i += delta) if (enabled[i]) return i;
  return from;
}
