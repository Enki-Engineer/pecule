/*
 * La place d'un tableau d'ordinateur (`DataTable`, src/client/components/DataTable.tsx). Un tableau n'est jamais
 * coupé par sa carte : quand il n'y tient pas, il masque d'abord ses colonnes secondaires — celles que l'écran a
 * déclarées masquables (`hideBelow`), de la moins utile à la plus utile —, puis, s'il ne tient toujours pas avec ses
 * seules colonnes essentielles, il passe en fiches : une par ligne, chaque valeur sous son libellé, comme sur
 * téléphone. La place se juge palier par palier, en partant du tableau entier : c'est la mesure de l'écran qui dit
 * si un palier déborde, et cette règle qui dit quoi essayer ensuite.
 */

/** Les rangs d'une colonne masquable, du premier masqué au dernier (les seuils de fenêtre de `hideBelow`). */
export const COLUMN_RANKS = ["2xl", "xl", "lg"] as const;
export type ColumnRank = (typeof COLUMN_RANKS)[number];

/**
 * Les paliers, du plus large au plus étroit : le tableau entier, sans ses colonnes « 2xl », sans « xl » non plus,
 * ses seules colonnes essentielles, en fiches.
 */
export const TABLE_FITS = ["entier", "sans-2xl", "sans-xl", "essentiel", "fiches"] as const;
export type TableFit = 0 | 1 | 2 | 3 | 4;

/** Le palier des fiches : plus rien n'y déborde, les valeurs y passent à la ligne. */
export const STACKED: TableFit = 4;

/**
 * Le palier à essayer après une mesure. `spills` : au palier en cours, le tableau est plus large que sa carte.
 * `ranks` : les rangs que portent les colonnes du tableau — un palier qui ne masquerait rien est sauté.
 * Ce qui déborde descend d'un palier ; les fiches n'ont plus de suivant. Ce qui tient reste où il est : rien n'oscille.
 */
export function nextTableFit(fit: TableFit, spills: boolean, ranks: readonly ColumnRank[]): TableFit {
  if (!spills || fit >= STACKED) return fit;
  for (let next = fit + 1; next < STACKED; next++) if (ranks.includes(COLUMN_RANKS[next - 1])) return next as TableFit;
  return STACKED;
}

/**
 * Le palier où revenir quand la carte s'élargit : le plus large dont la largeur tient désormais. `needs[p]` : la
 * largeur que demandait le tableau au palier `p`, relevée quand il y débordait — un palier jamais mesuré n'est pas
 * proposé. Tant que la carte n'a pas cette largeur, le tableau reste où il est : on ne reprend pas la mesure à
 * chaque point de largeur gagné ou perdu.
 */
export function widerFit(fit: TableFit, room: number, needs: readonly (number | undefined)[]): TableFit {
  for (let p = 0; p < fit; p++) {
    const need = needs[p];
    if (need != null && need <= room) return p as TableFit;
  }
  return fit;
}
