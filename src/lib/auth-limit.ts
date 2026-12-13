/**
 * Ce que compte le compteur des routes d'identification (`limiter`, src/server/auth.ts : soixante demandes par quart
 * d'heure et par adresse). Tout ce qui écrit ou essaie un secret y passe. Les deux lectures que fait chaque page en
 * s'ouvrant — qui est connecté, comment on entre ici — n'y passent pas : elles ne portent rien qu'on puisse deviner,
 * et, comptées, une trentaine d'ouvertures de page fermaient l'identification à tout un foyer derrière la même
 * adresse, membre déjà connecté compris (relevé le 13/12/2026 : l'essai de l'appli de bureau ouverte sur un Pécule
 * en ligne finissait à trois ou quatre demandes du plafond, et une étape de plus le fermait).
 */
export const UNCOUNTED_READS: readonly string[] = ["/me", "/access"];

/**
 * Cette demande compte-t-elle ? `path` est le chemin sous `/api/auth`, tel que le routeur le voit. Dans l'appli de
 * bureau, où tout arrive de la machine elle-même — la fenêtre, le superviseur, n'importe quel autre programme —,
 * aucune lecture ne compte. Le chemin se lit comme Express le route : sans égard à la casse ni à une barre finale.
 */
export function authCounted(method: string, path: string, desktop: boolean): boolean {
  if (method.toUpperCase() !== "GET") return true;
  if (desktop) return false;
  return !UNCOUNTED_READS.includes(path.toLowerCase().replace(/\/+$/, ""));
}
