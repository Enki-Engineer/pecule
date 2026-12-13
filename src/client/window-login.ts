import { shellAtLeast } from "../lib/desktop.ts";
import { base64Url, readReturn, shownCode, shownCodeInput, WINDOW_LOGIN_EVENT, WINDOW_LOGIN_SINCE } from "../lib/window-login.ts";
import { sha256Text } from "../lib/sha256.ts";
import { api } from "./api.ts";
import { shellAction } from "./desktop.ts";

/*
 * Entrer dans la fenêtre de l'appli de bureau par sa clé d'accès, en passant par le navigateur
 * (`src/lib/window-login.ts`) — ce que fait la page, des deux côtés : dans la fenêtre, tirer la preuve, demander à
 * la fenêtre d'ouvrir le navigateur, attendre ce qu'il lui rend ; dans le navigateur, montrer le code court.
 */

/** Le code court d'une demande, montré dans la fenêtre et sur la page d'accord. */
export const shownCodeOf = (challenge: string): string => shownCode(sha256Text(shownCodeInput(challenge)));

/** Cette fenêtre peut-elle passer par le navigateur ? Il faut une appli assez récente pour le lui demander. */
export const canWindowLogin = (): boolean => shellAtLeast(navigator.userAgent, WINDOW_LOGIN_SINCE);

/** Une demande partie de cette page. La preuve ne quitte pas la mémoire de la page : ni adresse, ni stockage. */
export type WindowLogin = { verifier: string; state: string; challenge: string; shown: string };

/**
 * Tire une demande, sans rien ouvrir : celle dont l'accord se donnera sur un autre appareil, qui lit le QR code de
 * cet écran (`elsewherePath`) et montre un code à taper ici.
 */
export function newLogin(): WindowLogin {
  const random = () => base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const [verifier, state] = [random(), random()];
  const challenge = base64Url(sha256Text(verifier));
  return { verifier, state, challenge, shown: shownCodeOf(challenge) };
}

/** Tire une demande et fait ouvrir le navigateur par la fenêtre, sur la page d'accord de ce Pécule. */
export function startWindowLogin(): WindowLogin {
  const pending = newLogin();
  openBrowser(pending);
  return pending;
}

/** Rouvre le navigateur pour une demande en cours (il a été fermé, ou n'est pas venu au premier plan). */
export const openBrowser = (pending: Pick<WindowLogin, "challenge" | "state">): void => shellAction("connexion", { defi: pending.challenge, etat: pending.state });

/**
 * Attend ce que le navigateur rend à la fenêtre pour cette demande : `onCode` reçoit le code, à échanger avec la
 * preuve. Ce qui arrive pour une autre demande — ou de nulle part — est ignoré. Rend de quoi cesser d'attendre.
 */
export function awaitReturn(pending: WindowLogin, onCode: (code: string) => void): () => void {
  const listen = (event: Event) => {
    const back = readReturn((event as CustomEvent<unknown>).detail);
    if (back && back.state === pending.state) onCode(back.code);
  };
  window.addEventListener(WINDOW_LOGIN_EVENT, listen);
  return () => window.removeEventListener(WINDOW_LOGIN_EVENT, listen);
}

/**
 * Échange le code qu'un autre écran a montré — la page d'accord, sur le téléphone ou dans le navigateur — et la
 * preuve gardée ici contre la session de cet écran. Un refus dit pourquoi, dans les mots du serveur.
 */
export const enterByTypedCode = (pending: Pick<WindowLogin, "verifier">, typed: string): Promise<unknown> => api("/auth/window/typed", { method: "POST", json: { typed, verifier: pending.verifier } });
