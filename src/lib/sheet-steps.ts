/*
 * Les étapes d'une fiche (`Sheet`, src/client/components/ui.tsx). Une fiche qui en remplace une autre dans le même
 * geste — un choix, puis sa feuille ; une fiche, puis sa correction — n'est pas une fermeture suivie d'une ouverture :
 * le panneau reste, le contenu glisse. Ici, ce qui décide de l'étape et de son sens.
 */

export type StepWay = "avant" | "arriere";

/** Délai, en millisecondes, sous lequel une fiche ouverte après une autre la remplace (elles changent dans le même rendu). */
export const SWAP_MS = 80;

/** Deux fiches se suivent-elles dans le même geste ? `closedAt` et `now` : la même horloge, en millisecondes. */
export const isSwap = (closedAt: number | null | undefined, now: number): boolean => closedAt != null && now - closedAt >= 0 && now - closedAt < SWAP_MS;

/**
 * Le sens du glissement. Une fiche qui offre un retour (`back`) est plus profonde que celle qui n'en offre pas : on
 * s'enfonce vers elle, on en revient vers l'arrière. Entre deux fiches de même profondeur, on avance.
 */
export const stepWay = (from: { back: boolean }, to: { back: boolean }): StepWay => (from.back && !to.back ? "arriere" : "avant");

/**
 * La touche qui mène à la fiche voisine — celle d'avant, celle d'après dans la liste d'où la fiche vient : une flèche
 * seule. Jamais pendant qu'on écrit ou qu'on choisit dans une liste (`busy`), où la flèche déplace le curseur, ni
 * avec une touche tenue : « ⌥ ← » change de mois, « ⌘ ← » revient d'une page.
 */
export function siblingKey(e: { key: string; modified: boolean; busy: boolean }): "prev" | "next" | null {
  if (e.modified || e.busy) return null;
  return e.key === "ArrowLeft" ? "prev" : e.key === "ArrowRight" ? "next" : null;
}
