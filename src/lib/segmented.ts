/*
 * La place qu'ont les options d'un bandeau de choix (`Segmented`, src/client/components/ui.tsx). Aucune ne sort du
 * bandeau : quand elles n'y tiennent pas à leur aise, elles se serrent sur leur ligne, puis leurs libellés passent
 * sur deux lignes, puis elles s'empilent, l'une sous l'autre. La place se juge toujours palier par palier, en partant
 * de l'aise : c'est la mesure de l'écran qui dit si un palier déborde, et cette règle qui dit quoi essayer ensuite.
 */

/** Les paliers, du plus aéré au plus serré : à l'aise, serré sur une ligne, libellés sur deux lignes, options empilées. */
export const FITS = ["aise", "serre", "lignes", "pile"] as const;
export type Fit = 0 | 1 | 2 | 3;

/**
 * Le palier à essayer après une mesure. `spills` : au palier en cours, des options sortent du bandeau. `moved` : la
 * place a changé depuis la dernière mesure (fenêtre, panneau voisin, autres libellés, police chargée).
 * Ce qui déborde se serre d'un palier — le dernier n'a plus de suivant : empilées, les options tiennent dans toute
 * largeur où tient leur mot le plus long (en deçà, le bandeau défile plutôt que de déborder). Un bandeau
 * serré dont la place a bougé reprend la mesure à l'aise ; sinon il reste où il est, et rien n'oscille.
 */
export function nextFit(fit: Fit, spills: boolean, moved = false): Fit {
  if (spills && fit < 3) return (fit + 1) as Fit;
  if (moved && fit > 0) return 0;
  return fit;
}
