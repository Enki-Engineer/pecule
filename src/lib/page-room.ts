/**
 * La place d'un écran n'est pas celle de la fenêtre : le menu de l'appli (228 points, 60 replié) et le panneau de
 * l'assistant (400 points) la réduisent. Une fenêtre de 1280 points dont le panneau est ouvert laisse à la page
 * 578 points, moins qu'une fenêtre de 1024 (722) ; une fenêtre de 800 points en laisse 498. Ce qu'un écran range
 * autrement selon la place se décide donc sur la largeur de la page (`usePageRoom`, src/client/shell.ts : la coquille
 * la mesure), ou sur celle de son conteneur (requête de conteneur) — pas sur la largeur de la fenêtre.
 */

/** Largeur d'un contenu posé à côté d'un menu en dessous de laquelle il se lirait moins bien que sur un téléphone. */
export const CONTENT_MIN = 392;

/** Espace entre le menu d'un écran et son contenu (`gap-8`). */
export const SIDE_GAP = 32;

/**
 * Largeur de page que demande la mise en page large d'un écran (`useRoomy`) : ce que laisse, menu ouvert, une
 * fenêtre de 1024 points — 722 points, moins la marge d'une barre de défilement plus épaisse.
 */
export const WIDE_PAGE = 700;

/** Largeur de page à partir de laquelle un écran pose son menu (`menu` points de large) à côté de son contenu. */
export const sideMenuRoom = (menu: number): number => menu + SIDE_GAP + CONTENT_MIN;

/**
 * Corps d'un chiffre pour qu'il tienne dans sa tuile : `size` s'il y tient déjà (`need` ≤ `room`), sinon réduit à
 * proportion, au dixième de point inférieur, jamais sous `min` — en deçà, le chiffre ne se lit plus : mieux vaut
 * qu'il dépasse un peu. Rien à réduire tant que la tuile n'a pas de largeur (écran masqué).
 */
export function fitSize(size: number, need: number, room: number, min = 13): number {
  if (room <= 0 || need <= room) return size;
  return Math.max(min, Math.floor(((size * room) / need) * 10) / 10);
}
