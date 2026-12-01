/*
 * Barre du haut (ordinateur) : ce dont elle se déleste quand elle manque de place, et dans quel ordre. Chaque pas
 * retire ce qui se retrouve le plus facilement ailleurs ; la période, Foyer / Moi et le bouton de l'assistant restent.
 */

export const BAR_SHEDS = [
  /** Le mot « Assistant » et le champ de recherche : il reste leurs pictogrammes. */
  "labels",
  /** Le mot « Démo » : il reste son pictogramme, et sa bulle. */
  "demo",
  /** « Mois | Année » : la grille de la période fait la même chose. */
  "unit",
  /** Le calendrier posé devant le nom de la période. */
  "icon",
  /** L'aide de l'écran : le manuel est au menu. */
  "help",
  /** Synchroniser : le tableau de bord le porte en toutes lettres. */
  "sync",
  /** Masquer les montants : la touche M. */
  "eye",
  /** La recherche : ⌘K. */
  "search",
] as const;
export type BarShed = (typeof BAR_SHEDS)[number];

/** Ce qui est retiré au pas `level` (0 : rien ; chaque pas garde ce que les précédents ont retiré). */
export const barShed = (level: number): ReadonlySet<BarShed> => new Set(BAR_SHEDS.slice(0, Math.max(0, level)));
