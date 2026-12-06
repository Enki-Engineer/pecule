/*
 * L'écran sur papier : ses règles. La page les applique (src/client/print.ts), la feuille de style range
 * (src/styles/impression.css), la fenêtre de l'appli de bureau imprime (bureau/src-tauri/src/impression.rs).
 */

/**
 * L'évènement par lequel la fenêtre de l'appli de bureau prévient la page qu'elle va l'imprimer, un instant avant :
 * il porte la largeur et la hauteur imprimables de la feuille, en points. La page se range alors à la largeur du papier — ce qui se
 * mesure à l'écran (un tableau, un graphique, une rangée de chiffres) se mesure de nouveau —, et c'est cet écran-là
 * que l'impression lit. La coque écrit le même nom (`annonce`, impression.rs ; un test compare).
 */
export const PRINT_EVENT = "pecule-impression";

/**
 * La fenêtre de l'appli pour Mac (WebKit) met en page une impression un quart plus large que la feuille, puis la
 * réduit pour qu'elle y tienne (de 1,25 à 2 fois sa largeur). Une page de cette largeur s'imprime donc sans autre
 * réduction — et c'est la seule largeur qui se coupe proprement d'une feuille à l'autre : relevé le 06/12/2026
 * dans cette fenêtre, une page plus large est bien réduite à la feuille, mais ses coupures restent calculées pour
 * la largeur d'avant ; une ligne se retrouve alors coupée en deux au bas de chaque feuille.
 */
const PAPER_LAYOUT = 1.25;

/** Ce qu'une feuille A4 debout laisse à l'impression, marges de l'appli de bureau ôtées, en points : large, haut. */
const A4_PRINTABLE = [511, 758] as const;

/** En deçà, une feuille ne porte plus un écran ; au-delà, elle n'apporte rien qu'un écran très large n'ait déjà. */
const PAPER_MIN = 480;
const PAPER_MAX = 1200;

/** Une feuille telle que l'écran la prend : sa largeur et sa hauteur de page, en points de l'écran. */
export type Sheet = { width: number; height: number };

const positive = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null);

/**
 * La page que l'écran prend pour une feuille dont `printable` dit la largeur et la hauteur imprimables, en points
 * (511 sur 758 pour une feuille A4 debout et ses marges) : la largeur que l'impression lui donnera, jamais un point
 * de plus — une page qui dépasse est mal coupée —, et la hauteur qui va avec. Sur une feuille A4 debout, 638 points
 * de large : l'écran d'une fenêtre étroite, dont le texte courant s'imprime à un peu plus de huit points. Ce que la
 * fenêtre n'a pas dit, ou mal, vaut cette feuille-là.
 */
export function paperSheet(printable: unknown): Sheet {
  const [w, h] = Array.isArray(printable) ? printable : [];
  const across = positive(w) ?? A4_PRINTABLE[0];
  const ratio = (positive(w) && positive(h) ? positive(h)! / positive(w)! : null) ?? A4_PRINTABLE[1] / A4_PRINTABLE[0];
  const width = Math.min(PAPER_MAX, Math.max(PAPER_MIN, Math.floor(across * PAPER_LAYOUT)));
  return { width, height: Math.round(width * Math.min(3, Math.max(0.3, ratio))) };
}

/**
 * Un bloc est-il haut pour sa feuille — plus des six dixièmes de sa hauteur ? C'est ce qui décide de la façon dont
 * une impression se coupe : un bloc qui n'est pas haut reste d'une pièce (une carte et son titre, une ligne, un
 * groupe et son intitulé), et la feuille se coupe entre les éléments d'un bloc haut — une liste de cent lignes, la
 * suite des cartes d'un écran. Repousser un bloc haut à la feuille suivante laisserait la précédente à moitié vide.
 */
export const tallBlock = (height: number, sheet: Sheet): boolean => height > sheet.height * 0.6;

/** La place d'un élément dans le bloc qui le porte, en points de l'écran. */
export type Box = { top: number; height: number; width: number };

/**
 * Un bloc haut qui empile ses éléments un à un par une grille ou une rangée souple se coupe mal : WebKit ne sait pas
 * couper l'une ni l'autre d'une feuille à la suivante, il les tranche où tombe le bas de la feuille, au milieu d'une
 * ligne (relevé le 06/12/2026). Un tel bloc s'imprime donc comme une suite de blocs ordinaires, avec le même écart.
 * Cela ne vaut que si rien n'y change de place : chaque élément (`boxes`, ceux qui se voient, dans l'ordre) prend
 * toute la largeur utile du bloc (`room`) et commence sous le précédent — une grille de douze colonnes dont chaque
 * carte les prend toutes en est, deux cartes côte à côte n'en sont pas. `display` : ce que le navigateur a calculé.
 */
export function stacksOneByOne(display: string, room: number, boxes: readonly Box[]): boolean {
  if (!/^(inline-)?(grid|flex)$/.test(display) || boxes.length === 0) return false;
  return boxes.every((box, i) => Math.abs(box.width - room) <= 1 && (i === 0 || box.top >= boxes[i - 1].top + boxes[i - 1].height - 1));
}
