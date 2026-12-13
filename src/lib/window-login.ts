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
 *
 * Le code à taper. Le navigateur ne rend pas toujours la main à l'appli (son schéma d'adresse n'est pas inscrit, ou
 * une autre appli le tient), et l'accord se donne parfois ailleurs que sur l'ordinateur : sur le téléphone qui garde
 * la clé d'accès, qui a ouvert la page d'accord par le QR code de l'écran de connexion (`elsewherePath`). Avec le
 * code de retour, le serveur crée donc un code de huit signes (`typedCodeFrom`), que la page d'accord montre et que
 * la personne tape sur l'écran d'où la demande est partie ; cet écran l'échange avec sa preuve, comme l'autre.
 *
 * Ce que le code à taper tient. Il est lié au défi : tapé ailleurs que sur l'écran qui garde la preuve, il ne vaut
 * rien, et seul cet écran peut seulement l'essayer. Cinq essais, comptés avant d'être jugés (`TYPED_CODE_TRIES`) ;
 * cinq minutes ; un seul usage ; un seul code par demande — un nouvel accord remplace le précédent ; et il s'en va
 * avec la session qui a donné l'accord, ou avec le code de retour s'il a servi.
 *
 * Ce qu'il ne tient pas : la personne qu'on persuade. Quelqu'un qui connaît l'adresse d'un Pécule peut y ouvrir
 * l'écran de connexion, envoyer à un membre le lien de sa propre demande, et lui demander le code que la page lui
 * montrera après son accord. Il faut deux gestes du membre — donner son accord à une demande qu'il n'a pas faite,
 * puis donner le code à quelqu'un — et la page dit à chacun de ne pas le faire ; c'est le risque d'un code reçu par
 * SMS qu'on se fait dicter, pas celui d'un accord donné d'un seul geste. Une clé d'accès, elle, ne se dicte pas :
 * l'administrateur qui veut s'en tenir là coupe ce chemin (`codeLogin`, `src/server/passwords.ts`).
 */

import { addressInfo } from "./address.ts";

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

/** Durée de vie du code à taper : le temps de le lire sur un écran et de le taper sur l'autre, sans se presser. */
export const TYPED_CODE_SECONDS = 300;
/** Combien de fois un code à taper peut être essayé avant d'être perdu. */
export const TYPED_CODE_TRIES = 5;
/** Le nombre de signes d'un code à taper : deux de plus que le code court, qu'il ne faut pas prendre pour lui. */
const TYPED_LENGTH = 8;

/**
 * L'adresse que porte le QR code de l'écran de connexion : la page d'accord, pour une demande dont l'accord se donne
 * sur un autre appareil. Elle ne porte pas de numéro de demande : rien n'en reviendra par le schéma de l'appli, le
 * code se tape.
 */
export const elsewherePath = (challenge: string): string => `${WINDOW_LOGIN_PATH}?defi=${challenge}&ailleurs=1`;

/**
 * Un autre appareil — le téléphone qui lit le QR code — peut-il joindre cette adresse ? Pas celle de la machine
 * elle-même (`localhost`, la boucle locale) : elle ne désigne rien pour lui, et l'écran ne lui montre pas de QR code.
 */
export function reachableElsewhere(address: string): boolean {
  const info = addressInfo(address);
  return !!info && info.kind !== "local";
}

/**
 * Un code à taper, tiré d'octets pris au hasard : huit signes de l'alphabet du code court. Un octet qui ferait
 * pencher le tirage (248 et au-delà : 256 n'est pas un multiple de 31) est écarté ; rien s'il n'en reste pas huit.
 */
export function typedCodeFrom(random: Uint8Array): string | null {
  const fair = 256 - (256 % SHOWN_ALPHABET.length);
  const signs = Array.from(random).filter((b) => b < fair).slice(0, TYPED_LENGTH);
  return signs.length === TYPED_LENGTH ? signs.map((b) => SHOWN_ALPHABET[b % SHOWN_ALPHABET.length]).join("") : null;
}

/** Les signes du code dans ce qu'on tape : en majuscules, sans rien de ce que l'alphabet n'a pas, huit au plus. */
const typedSigns = (typed: string): string => [...typed.toUpperCase()].filter((c) => SHOWN_ALPHABET.includes(c)).slice(0, TYPED_LENGTH).join("");

/** Un code à taper tel qu'il se montre et se laisse taper : deux groupes de quatre (« KXT4-P42M »), même incomplet. */
export const writtenTyped = (typed: string): string => {
  const signs = typedSigns(typed);
  return signs.length > 4 ? `${signs.slice(0, 4)}-${signs.slice(4)}` : signs;
};

/**
 * Le code que quelqu'un a tapé : ses huit signes, quelles que soient la casse et la ponctuation ; rien s'il en manque,
 * s'il y en a trop, ou si l'un n'est pas de l'alphabet — ni 0, ni O, ni 1, ni I, ni L : aucun code n'en porte.
 */
export function readTyped(typed: unknown): string | null {
  if (typeof typed !== "string" || typed.length > 40) return null;
  const bare = typed.replace(/[\s\-–—._]/g, "").toUpperCase();
  return bare.length === TYPED_LENGTH && typedSigns(bare) === bare ? bare : null;
}

/** Ce sous quoi le serveur range le code à taper d'une demande : il se retrouve par le défi, donc par la preuve. */
export const typedRequestInput = (challenge: string): string => `pecule-saisie:${challenge}`;
/** Ce dont le serveur garde l'empreinte, à la place du code : le code, lié au défi de sa demande. */
export const typedCodeInput = (challenge: string, code: string): string => `pecule-saisie:${challenge}:${code}`;

/** Ce que le serveur garde d'un code à taper : le défi, la session qui a donné l'accord, l'empreinte du code, les essais faits. */
export type TypedRecord = { challenge: string; issuer: string; digest: string; tries: number };

const HEX_DIGEST = /^[0-9a-f]{64}$/;

export const writeTypedRecord = (record: TypedRecord): string => [record.challenge, record.issuer, record.digest, record.tries].join(".");

/** Relit ce qui est gardé ; rien si ce n'en a pas la forme, ou si les essais sont épuisés. */
export function readTypedRecord(written: unknown): TypedRecord | null {
  if (typeof written !== "string") return null;
  const [challenge, issuer, digest, count, ...rest] = written.split(".");
  const tries = /^\d$/.test(count ?? "") ? Number(count) : -1;
  if (rest.length || !isLoginChallenge(challenge) || !HEX_DIGEST.test(issuer ?? "") || !HEX_DIGEST.test(digest ?? "") || tries < 0 || tries >= TYPED_CODE_TRIES) return null;
  return { challenge, issuer, digest, tries };
}

/**
 * Un essai de plus : ce qu'il faut garder à la place — rien si c'était le dernier. L'essai se compte avant d'être
 * jugé : deux essais arrivés ensemble ne valent pas pour un seul.
 */
export const afterTry = (record: TypedRecord): TypedRecord => ({ ...record, tries: record.tries + 1 });
/** Reste-t-il un essai après celui-ci ? */
export const triesLeft = (record: TypedRecord): number => Math.max(0, TYPED_CODE_TRIES - record.tries);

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
