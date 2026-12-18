import { addressInfo } from "./address.ts";

/*
 * Pourquoi une clé d'accès ne peut pas servir ici, dit avant le geste et après un refus. Un navigateur ne crée une
 * clé d'accès que dans un contexte qu'il juge sûr, sur un nom (jamais une adresse IP), avec un certificat qu'il
 * reconnaît, et elle ne vaut qu'à l'adresse de l'installation. Quand il refuse, il ne dit presque rien : « opération
 * non autorisée », que l'on ait annulé ou qu'il ait refusé de lui-même. Ces règles font la différence.
 */

/** Ce que l'écran sait de la page avant tout geste. */
export type PageFacts = {
  /** L'adresse ouverte (`location.origin`). */
  origin: string;
  /** Le navigateur juge-t-il ce contexte sûr (`isSecureContext`) ? */
  secure: boolean;
  /** Le navigateur connaît-il les clés d'accès (`PublicKeyCredential`) ? */
  webauthn: boolean;
  /** L'adresse où l'installation est servie, dite par le serveur. */
  expected?: string | null;
  /** L'appli de bureau : on y entre par mot de passe, quoi que sache faire sa fenêtre. */
  desktop?: boolean;
  /** La fenêtre de l'appli de bureau, ouverte sur un Pécule en ligne : elle ne sait pas présenter une clé d'accès. */
  shell?: boolean;
  /** Le serveur n'a pas encore dit son adresse (la lecture de `/api/auth/access` est en cours, ou a échoué). */
  waiting?: boolean;
};

/**
 * Ce qui empêche une clé d'accès de servir sur cette page :
 * - `attente` : le serveur n'a pas encore dit son adresse — rien n'est proposé avant, ni clé d'accès ni mot de
 *   passe : un geste fait à cet instant, sur une page ouverte ailleurs qu'à l'adresse de l'installation, partait
 *   vers un refus que l'écran aurait su annoncer une seconde plus tard ;
 * - `adresse` : la page n'est pas ouverte à l'adresse de l'installation (rien n'y marchera, mot de passe compris) ;
 * - `bureau` : l'appli de bureau, servie sur la machine elle-même (`src/lib/desktop.ts`) ;
 * - `fenetre` : la fenêtre de l'appli de bureau, ouverte sur un Pécule en ligne — le système ne laisse une fenêtre
 *   embarquée présenter une clé d'accès que pour un domaine déclaré par l'appli, ce qu'un serveur quelconque n'est pas ;
 * - `ip` : l'adresse est une adresse IP ;
 * - `http` : le contexte n'est pas sûr (http hors de localhost) ;
 * - `navigateur` : ce navigateur ne connaît pas les clés d'accès.
 */
export type PasskeyBlock = "attente" | "adresse" | "bureau" | "fenetre" | "ip" | "http" | "navigateur";

export function passkeyBlock(page: PageFacts): PasskeyBlock | null {
  if (page.waiting) return "attente";
  if (page.expected && page.expected !== page.origin) return "adresse";
  if (page.desktop) return "bureau";
  if (page.shell) return "fenetre";
  if (addressInfo(page.origin)?.ip) return "ip";
  if (!page.secure) return "http";
  if (!page.webauthn) return "navigateur";
  return null;
}

/**
 * Ce que le navigateur dit savoir faire (`PublicKeyCredential.getClientCapabilities()`, WebAuthn niveau 3). Une
 * capacité absente n'est pas « non » : elle est inconnue. `null` : il n'en dit rien (un navigateur plus ancien).
 */
export type ClientCapabilities = Readonly<Record<string, boolean | undefined>> | null | undefined;

/**
 * Où ce navigateur sait trouver une clé d'accès :
 * - `partout` : dans l'appareil lui-même, ou dans un téléphone qu'on approche (le QR code) — ou il n'en dit rien, et
 *   l'écran ne suppose rien ;
 * - `cle-de-securite` : ni l'un ni l'autre. De lui-même, il ne lira qu'une clé de sécurité, celle qu'on branche à
 *   l'ordinateur : la clé d'accès gardée dans un téléphone ne peut pas servir ici, et l'écran le dit avant le geste.
 *
 * Relevé le 11/12/2026 : Firefox sous Linux (153.9 ESR et 162.0) répond « non » aux trois — sous Windows et sur Mac,
 * c'est le système qui lui prête le téléphone et l'appareil, et Linux n'a rien de tel (lu dans ses sources) ;
 * Chromium 156 sous Linux, sur une machine sans Bluetooth, répond de même. Un Firefox réglé pour résister au pistage
 * répond encore « non » dans la 162.0 (mesuré) ; sa branche de développement lui fait répondre « oui » aux trois,
 * quoi qu'il sache faire (lu dans ses sources) : là, l'écran ne pourra rien dire.
 */
export type PasskeyReach = "partout" | "cle-de-securite";

export function passkeyReach(capabilities: ClientCapabilities): PasskeyReach {
  if (!capabilities) return "partout";
  const { passkeyPlatformAuthenticator: kept, hybridTransport: phone, userVerifyingPlatformAuthenticator: device } = capabilities;
  return kept === false && phone === false && device !== true ? "cle-de-securite" : "partout";
}

/**
 * Pourquoi le geste a échoué :
 * - `annule` : la personne a fermé la fenêtre du navigateur, ou laissé passer le délai ;
 * - `refus` : le navigateur a refusé aussitôt, sans rien demander ;
 * - `certificat` : il ne fait pas confiance au certificat de l'adresse ;
 * - `adresse` : l'adresse n'est pas un nom valable, ou n'est pas celle de l'installation ;
 * - `existe` : cet appareil a déjà une clé d'accès pour ce membre ;
 * - `appareil` : l'appareil ne sait pas garder de clé d'accès ;
 * - `autre` : autre chose (une réponse du serveur, par exemple) — son message se montre tel quel.
 */
export type PasskeyFailure = "annule" | "refus" | "certificat" | "adresse" | "existe" | "appareil" | "autre";

/** En deçà, personne n'a eu le temps de lire une fenêtre et de la fermer : le navigateur a refusé de lui-même. */
const TOO_FAST_MS = 800;

export function passkeyFailure(error: unknown, elapsedMs: number): PasskeyFailure {
  if (!error || typeof error !== "object") return "autre";
  const { name, message, code } = error as { name?: unknown; message?: unknown; code?: unknown };
  const text = typeof message === "string" ? message : "";
  if (code === "ERROR_INVALID_DOMAIN" || code === "ERROR_INVALID_RP_ID" || name === "SecurityError") return "adresse";
  if (code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED" || name === "InvalidStateError") return "existe";
  if (name === "NotSupportedError" || name === "ConstraintError") return "appareil";
  if (name === "NotAllowedError") {
    if (/certificate/i.test(text)) return "certificat";
    return elapsedMs < TOO_FAST_MS ? "refus" : "annule";
  }
  if (name === "AbortError") return "annule";
  return "autre";
}

/**
 * L'adresse d'où le navigateur dit avoir fait le geste : il l'écrit lui-même dans ce que la clé d'accès signe
 * (`clientDataJSON`, en base64url). `null` : la réponse n'en porte pas, ou ne se lit pas. Le serveur la compare à
 * la sienne avant de vérifier la réponse, pour dire l'écart dans les mots de l'appli — la bibliothèque, elle, lève
 * une erreur que rien ne distinguait d'une panne (« Erreur interne »). Ce n'est qu'une lecture : la vérification
 * reste celle de la bibliothèque.
 */
export function responseOrigin(clientDataJSON: unknown): string | null {
  if (typeof clientDataJSON !== "string" || !clientDataJSON || clientDataJSON.length > 8192) return null;
  try {
    const binary = atob(clientDataJSON.replace(/-/g, "+").replace(/_/g, "/"));
    const data: unknown = JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0))));
    const origin = data && typeof data === "object" ? (data as { origin?: unknown }).origin : null;
    return typeof origin === "string" && origin ? origin : null;
  } catch {
    return null;
  }
}
