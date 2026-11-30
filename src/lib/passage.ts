/*
 * Le changement d'écran d'un passage (`src/client/passage.ts`). Le navigateur ne lance le fondu qu'au prochain dessin
 * de la fenêtre, et le changement d'écran était porté par lui : un fondu qui ne démarre pas, et la présentation de
 * bienvenue restait à l'écran, bouton grisé (vu une fois sur une machine de contrôle, dans la fenêtre de l'appli de
 * bureau). Règle pure : le changement se fait une seule fois, dans le fondu s'il démarre, sinon au bout d'un court
 * délai — il ne dépend plus de lui.
 */

/** Ce qu'on laisse au navigateur pour lancer le fondu, avant de changer d'écran sans lui. */
export const PASSAGE_GUARD_MS = 400;

/**
 * Prépare un changement d'écran qui ne dépend pas du fondu. `later(fn, ms)` arme un délai et rend de quoi le
 * désarmer. `run` est à appeler par le fondu quand il démarre : le changement a lieu là, ou — s'il a déjà eu lieu
 * faute de fondu — n'a pas lieu une seconde fois.
 */
export function guardedChange(change: () => void, later: (fn: () => void, ms: number) => () => void): { run: () => void } {
  let changed = false;
  const once = () => {
    if (changed) return;
    changed = true;
    change();
  };
  const disarm = later(once, PASSAGE_GUARD_MS);
  return {
    run: () => {
      disarm();
      once();
    },
  };
}
