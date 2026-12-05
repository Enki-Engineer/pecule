/*
 * Nouvelle version déployée pendant que l'appli est ouverte : les morceaux de code chargés à la demande (écrans,
 * graphiques) de la version en mémoire n'existent plus sur le serveur. L'écran demandé ne peut alors s'afficher
 * qu'après un rechargement de la page, qui repart sur la nouvelle version au même endroit.
 *
 * Mais un morceau de code qui ne se charge pas n'est pas toujours un morceau disparu : une page demandée pendant qu'un
 * écran charge le sien (un lien suivi, l'accord d'une banque, une adresse ouverte par le menu de l'appli de bureau)
 * coupe ce chargement, et la page qui s'en va l'apprend comme un échec. La recharger alors la retenait sur place : la
 * page demandée ne s'ouvrait pas (relevé le 05/12/2026 dans la fenêtre de l'appli pour Mac, sur l'accueil qui
 * chargeait son tableau de bord). On ne recharge donc que si le serveur sert bien une autre version que celle de la
 * page — il le dit par sa page d'entrée, dont le script change de nom à chaque version.
 */

/** Délai pendant lequel on ne recharge pas une seconde fois : si le rechargement n'a rien arrangé, on n'insiste pas. */
export const RELOAD_EVERY_MS = 60_000;

/** Peut-on recharger la page pour retrouver un morceau de code manquant ? Pas hors ligne, ni en boucle. */
export const canReload = (lastAttempt: number | null, now: number, online: boolean) => online && (lastAttempt == null || now - lastAttempt >= RELOAD_EVERY_MS);

/**
 * Ce qu'on laisse à une page qui s'en va pour partir, avant de montrer l'erreur d'un morceau de code qui ne s'est pas
 * chargé : si l'échec vient de son départ, elle n'est plus là pour l'afficher, ni pour l'envoyer au suivi technique.
 */
export const LEAVING_GRACE_MS = 1500;

/** Le script d'entrée que nomme une page de Pécule (son premier `<script type="module" src="…">`), ou rien. */
export function entryOf(html: string): string | null {
  for (const [tag] of html.matchAll(/<script\b[^>]*>/gi)) {
    const src = /\ssrc="([^"]+)"/i.exec(tag)?.[1];
    if (src && /\stype="module"/i.test(tag)) return src;
  }
  return null;
}

/**
 * Le serveur sert-il une autre version que celle qui tourne ? `served` : la page d'entrée qu'il rend maintenant ;
 * `running` : le script d'entrée de la page ouverte. Une réponse qui n'est pas une page de Pécule (page d'erreur,
 * portail d'un réseau) ne dit rien : faux.
 */
export function anotherVersion(served: string, running: string | null): boolean {
  const now = entryOf(served);
  return !!running && !!now && now !== running;
}
