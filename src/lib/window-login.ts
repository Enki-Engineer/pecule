/*
 * Entrer dans la fenêtre de l'appli de bureau par sa clé d'accès, en passant par le navigateur.
 *
 * Ouverte sur un Pécule en ligne, la fenêtre de l'appli ne sait pas présenter une clé d'accès : le système ne le
 * permet à une fenêtre embarquée que pour un domaine déclaré par l'appli, ce qu'un serveur quelconque n'est pas. Le
 * navigateur, lui, le sait. La connexion y passe donc, comme pour toute appli native (RFC 8252, avec PKCE) :
 *
 * 1. la page de la fenêtre tire une preuve (`verifier`) qu'elle garde pour elle, et n'en donne que l'empreinte (le
 *    défi, `challenge`) avec un numéro de demande (`state`) ;
 * 2. la fenêtre ouvre le navigateur sur le serveur (`WINDOW_LOGIN_PATH`) ; on s'y connecte comme d'habitude, et une
 *    page d'accord dit qui est connecté ;
 * 3. le serveur crée un code à usage unique, lié au membre et au défi, et le navigateur le rend à l'appli par son
 *    schéma d'adresse (`returnLink`) ;
 * 4. la page de la fenêtre échange le code et la preuve contre sa session.
 *
 * Ce que cela tient. Le code seul ne vaut rien : une autre appli de l'ordinateur qui le recevrait n'a pas la preuve.
 * Un lien piégé, reçu d'ailleurs, ne fait rien entrer nulle part : il mène à la page d'accord, et le code qu'il
 * ferait créer partirait vers l'appli de celui qui a cliqué, qui ne l'a pas demandé (`state`) et n'en a pas la preuve.
 * Le code court (`shownCode`), affiché des deux côtés, sert à cela : reconnaître la demande de son appli parmi ce
 * qu'on pourrait recevoir d'ailleurs.
 *
 * Ce que cela ne tient pas, comme pour toute appli qui entre par le navigateur (RFC 8252, § 8.6) : un programme
 * déjà lancé sur l'ordinateur, sous le compte de la personne. Il peut lire le défi et le numéro de demande (ils
 * passent par l'adresse ouverte dans le navigateur), fabriquer une demande au même code court, ou demander cet accord
 * pour lui-même ; si la personne l'accepte, il entre. Le code court n'est pas un secret, et la page d'accord ne
 * peut pas savoir quel programme l'a ouverte : elle dit de n'accepter que ce qu'on vient de demander soi-même.
 */

/** La première version de l'appli de bureau dont la fenêtre sait passer par le navigateur (`shellAtLeast`). */
export const WINDOW_LOGIN_SINCE = "1.73.0";
/** Le schéma d'adresse de l'appli de bureau, déclaré par elle au système : c'est par lui que le navigateur lui rend la main. */
export const WINDOW_LOGIN_SCHEME = "pecule";
/** La page d'accord, ouverte dans le navigateur. */
export const WINDOW_LOGIN_PATH = "/ouvrir-appli";
/** Durée de vie du code rendu à l'appli. */
export const WINDOW_CODE_SECONDS = 120;
/** L'événement par lequel la fenêtre rend à la page ce que le navigateur lui a rendu (son `detail` : « code.numéro de demande »). */
export const WINDOW_LOGIN_EVENT = "pecule-connexion";
/** Combien de temps une demande attend son retour, dans la page comme dans la fenêtre (`ATTENTE`, connexion.rs). */
export const WINDOW_LOGIN_WAIT_MS = 600_000;

/** Une valeur tirée au hasard, écrite pour une adresse : la preuve, le numéro de demande, le code (43 à 128 caractères). */
export const isLoginToken = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{43,128}$/.test(value);

/** Le défi : l'empreinte SHA-256 de la preuve, écrite pour une adresse — 43 caractères, ni plus ni moins. */
export const isLoginChallenge = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);

/** Des octets écrits pour une adresse (base64 sans remplissage, `-` et `_`). */
export function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** L'adresse de la page d'accord, pour une demande : c'est la fenêtre qui la fabrique, sur le serveur qu'elle a reconnu. */
export const consentPath = (challenge: string, state: string): string => `${WINDOW_LOGIN_PATH}?defi=${challenge}&etat=${state}`;

/** L'adresse par laquelle le navigateur rend le code à l'appli. */
export const returnLink = (code: string, state: string): string => `${WINDOW_LOGIN_SCHEME}://connexion?code=${code}&etat=${state}`;

/**
 * Ce que la fenêtre rend à la page au retour du navigateur (« code.numéro de demande ») ; rien si ce n'est pas la
 * forme attendue — la fenêtre reçoit ce que n'importe quel site ou programme lui envoie par son schéma.
 */
export function readReturn(written: unknown): { code: string; state: string } | null {
  if (typeof written !== "string") return null;
  const [code, state, ...rest] = written.split(".");
  return rest.length === 0 && isLoginToken(code) && isLoginToken(state) ? { code, state } : null;
}

/** Les lettres et chiffres du code court : sans ceux qui se confondent à l'écran (0 et O, 1, I et L). */
const SHOWN_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** Ce dont le code court est l'empreinte : le défi, marqué pour cet usage. */
export const shownCodeInput = (challenge: string): string => `pecule-fenetre:${challenge}`;

/**
 * Le code court montré dans la fenêtre de l'appli et sur la page d'accord du navigateur, tiré de l'empreinte SHA-256
 * de `shownCodeInput(défi)` : six signes en deux groupes (« KXT-P42 »). Les deux écrans le calculent chacun de leur
 * côté ; ils ne montrent le même que pour la même demande.
 */
export function shownCode(digest: Uint8Array): string {
  const signs = Array.from(digest.slice(0, 6), (b) => SHOWN_ALPHABET[b % SHOWN_ALPHABET.length]);
  return `${signs.slice(0, 3).join("")}-${signs.slice(3).join("")}`;
}
