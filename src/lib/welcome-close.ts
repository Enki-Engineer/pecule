// La fin de la présentation de bienvenue, retenue par l'onglet. L'appli s'ouvre sans attendre le serveur, qui note la
// nouvelle en arrière-plan ; or la présentation s'en va parfois par un chargement de page — sa sortie de secours,
// quand le navigateur refuse le changement d'écran — à l'instant même où la nouvelle part. La page rechargée lisait
// alors son identité avant que le serveur ait noté quoi que ce soit, et renvoyait le membre à la présentation qu'il
// venait de fermer. Ce que la page savait, l'onglet le garde donc (`sessionStorage`) : règles pures, l'écran les
// branche (`src/client/api.ts`).

/**
 * Ce que l'onglet garde ne vaut que le temps de cette course : quelques secondes. Au-delà de deux minutes, on n'en
 * tient plus compte — dans l'appli de bureau, la même fenêtre peut ouvrir un autre Pécule, où un autre membre porte
 * le même identifiant.
 */
export const CLOSE_KEPT_MS = 2 * 60 * 1000;

/** Ce que l'onglet garde : le membre qui a fermé la présentation, et quand. */
export const keptClose = (userId: number, now: number) => `${userId}:${now}`;

/** Le membre que l'onglet a gardé ; rien si ce n'en est pas un, ou si cela date. */
export function closedMember(kept: string | null | undefined, now: number): number | null {
  const found = /^([1-9]\d*):(\d+)$/.exec(kept ?? "");
  if (!found) return null;
  const id = Number(found[1]);
  const age = now - Number(found[2]);
  return Number.isSafeInteger(id) && age >= 0 && age < CLOSE_KEPT_MS ? id : null;
}

type Identity = { user?: { id: number; welcome?: boolean } | null };

/**
 * L'identité lue au serveur, vue par un onglet où `closedFor` a fermé la présentation : elle ne l'y renvoie pas
 * (`me`). `tellAgain` : le serveur dit encore qu'elle l'attend — il n'a pas reçu la nouvelle, ou pas encore : on la
 * lui redit. `known` : il la connaît, l'onglet n'a plus à la garder. Un autre membre n'est pas concerné.
 */
export function afterClose<T extends Identity>(me: T, closedFor: number | null): { me: T; tellAgain: boolean; known: boolean } {
  if (!me.user || closedFor === null || me.user.id !== closedFor) return { me, tellAgain: false, known: false };
  if (!me.user.welcome) return { me, tellAgain: false, known: true };
  return { me: { ...me, user: { ...me.user, welcome: false } }, tellAgain: true, known: false };
}
