/*
 * Un aplat de la couleur de l'appli (`bg-accent`) et ce que la feuille de style peint dessus. Un thème de l'année
 * pose son dégradé sur tout bouton qui porte cette classe (`:root[data-season] :is(button, a).bg-accent`), le sombre
 * et le style « Néon » y écrivent en foncé (`.bg-accent.text-white`) : ces règles lisent la classe, pas le fond que
 * l'élément a pour de bon. Un élément qui garde `bg-accent` et change de fond ou de couleur de texte par une variante
 * (`md:bg-accent-soft md:text-accent`) reçoit donc le dégradé sous un texte fait pour un autre fond — les filtres
 * choisis du Coffre et des Factures, sur ordinateur, s'écrivaient ainsi dans la couleur de leur propre fond (relevé
 * le 13/12/2026 sous le thème de Noël).
 *
 * Ce qui a deux allures selon la place les écrit à part (`FilterChip`, `components/ui.tsx`) : l'une porte
 * `bg-accent`, l'autre non. Pur.
 */

/** Ce qu'une variante peut écrire sous `text-` sans toucher à la couleur : un corps, un alignement, une césure. */
const NOT_A_COLOR = /^text-(?:\[[\d.]+(?:px|rem|em)\]|xs|sm|base|lg|\d?xl|left|center|right|start|end|justify|balance|pretty|wrap|nowrap|ellipsis|clip)$/;

/** La classe d'un jeton sans ses variantes : « md:hover:bg-card » donne « bg-card » (un deux-points entre crochets n'en est pas un). */
function utilityOf(token: string): { variants: boolean; utility: string } {
  let depth = 0;
  let cut = -1;
  for (let i = 0; i < token.length; i++) {
    const c = token[i];
    if (c === "[" || c === "(") depth++;
    else if (c === "]" || c === ")") depth--;
    else if (c === ":" && depth === 0) cut = i;
  }
  return { variants: cut >= 0, utility: token.slice(cut + 1).replace(/^!/, "") };
}

/**
 * Les classes d'une liste qui repeignent, par une variante, un élément portant `bg-accent` : son fond, ou la couleur
 * de son texte. Vide quand la liste ne porte pas `bg-accent`, ou que rien ne le repeint.
 */
export function accentClash(classes: string): string[] {
  const tokens = classes.split(/\s+/).filter(Boolean);
  if (!tokens.includes("bg-accent")) return [];
  return tokens.filter((token) => {
    const { variants, utility } = utilityOf(token);
    if (!variants) return false;
    return utility.startsWith("bg-") || (utility.startsWith("text-") && !NOT_A_COLOR.test(utility));
  });
}
