/*
 * L'adresse où Pécule est servi (APP_URL) dit comment on peut s'y connecter. Une clé d'accès ne se crée que dans un
 * contexte que le navigateur juge sûr, et sur un nom : en https avec un nom de domaine, ou sur http://localhost.
 * Ailleurs — une adresse IP, le http du réseau de la maison —, il reste le mot de passe.
 *
 * Les scripts de l'installation, qui tournent avec Node seul, ont la même règle dans `scripts/lib/adresse.mjs`
 * (un test compare les deux).
 */

/**
 * - `https` : servie en https (un serveur, un tunnel) ;
 * - `local` : la machine elle-même, en http (localhost, 127.0.0.1) ;
 * - `reseau` : une machine du réseau de la maison, en http (adresse privée, nom sans domaine, « .local »…) ;
 * - `public` : en http sur une adresse publique — refusée, tout y circulerait en clair sur Internet.
 */
export type AddressKind = "https" | "local" | "reseau" | "public";

export type AddressInfo = {
  kind: AddressKind;
  /** Le nom d'hôte est une adresse IP : aucun navigateur n'y crée de clé d'accès, même en https. */
  ip: boolean;
  /** Une clé d'accès peut-elle se créer à cette adresse ? */
  passkeys: boolean;
};

const LOCAL_SUFFIXES = [".local", ".lan", ".home", ".home.arpa", ".internal", ".intranet", ".localdomain"];

/** Adresse IPv4 écrite en quatre nombres ; `null` sinon. */
function ipv4(host: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return null;
  const parts = m.slice(1).map(Number);
  return parts.every((n) => n <= 255) ? parts : null;
}

/** Adresse IPv4 réservée à un réseau privé (maison, lien local, réseau privé d'un opérateur ou d'un VPN). */
function privateV4([a, b]: number[]): boolean {
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
}

/** Ce que permet une adresse ; `null` si ce n'en est pas une (ni http, ni https). */
export function addressInfo(url: string): AddressInfo | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  // Une adresse IPv6 s'écrit entre crochets dans une URL.
  const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
  const v6 = host.startsWith("[") ? host.slice(1, -1) : null;
  const v4 = ipv4(host);
  const ip = !!v4 || v6 !== null;
  if (parsed.protocol === "https:") return { kind: "https", ip, passkeys: !ip };
  if (host === "localhost" || host.endsWith(".localhost")) return { kind: "local", ip: false, passkeys: true };
  if ((v4 && v4[0] === 127) || v6 === "::1") return { kind: "local", ip: true, passkeys: false };
  const home = v4
    ? privateV4(v4)
    : v6 !== null
      ? /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6)
      : // Un nom sans domaine (« nas », « raspberrypi ») ou d'un domaine réservé aux réseaux privés.
        !host.includes(".") || LOCAL_SUFFIXES.some((s) => host.endsWith(s));
  return { kind: home ? "reseau" : "public", ip, passkeys: false };
}

/**
 * L'écart entre l'adresse où une page est ouverte et celle que l'installation s'est vu donner (APP_URL) :
 * - `null` : c'est la même ;
 * - `reglage` : le même nom, la page en https, l'installation réglée en http sans dire de port. Un proxy sert Pécule
 *   en https et le joint en http, et c'est l'adresse par laquelle le proxy le joint qui a été donnée à Pécule, pas
 *   celle du navigateur (signalé le 18/12/2026 par un foyer installé derrière un proxy https). Renvoyer « à la bonne
 *   adresse » n'y mène nulle part — le proxy, ou le navigateur, ramène en https — : c'est le réglage qui est à
 *   corriger, et l'écran le dit à celui qui a installé ;
 * - `ailleurs` : une autre adresse (127.0.0.1 pour localhost, une adresse IP, le http d'une installation en https,
 *   ou une installation en http qui dit son port : Pécule y répond lui-même) — on y va.
 */
export type AddressGap = "reglage" | "ailleurs";

export function addressGap(page: string, expected: string): AddressGap | null {
  if (page === expected) return null;
  let here: URL;
  let there: URL;
  try {
    here = new URL(page);
    there = new URL(expected);
  } catch {
    return "ailleurs";
  }
  if (here.origin === there.origin) return null;
  const sameName = here.hostname.toLowerCase() === there.hostname.toLowerCase();
  return sameName && here.protocol === "https:" && there.protocol === "http:" && there.port === "" ? "reglage" : "ailleurs";
}

/**
 * La même page, à l'adresse de l'installation : son chemin et sa demande suivent — un lien d'inscription y garde son
 * jeton, la demande de l'appli de bureau sa demande —, et le code d'installation reçu avec le lien du premier
 * démarrage aussi. Renvoyer à la seule racine faisait perdre le lien qu'on venait d'ouvrir.
 */
export function sameAt(address: string, page: { pathname: string; search: string }, code?: string | null): string {
  const path = page.pathname.startsWith("/") ? page.pathname : "/";
  return `${address.replace(/\/+$/, "")}${path}${page.search}${code ? `#code=${encodeURIComponent(code)}` : ""}`;
}

/**
 * Ce que le serveur écrit dans son journal à son démarrage, et la commande « lien » à côté de son lien, quand
 * l'adresse donnée à l'installation est en http sur une adresse publique : presque toujours l'adresse par laquelle
 * un proxy https joint Pécule, donnée à la place de celle du navigateur. `null` : rien à dire. Le démarrage n'est
 * pas refusé : une installation en service ne s'arrête pas sur une mise à jour. Le journal du serveur est en
 * français, comme le reste de ce qu'il y écrit.
 */
export function addressWarning(appUrl: string): string | null {
  const info = addressInfo(appUrl);
  if (info?.kind !== "public") return null;
  const url = new URL(appUrl);
  const wanted = info.ip ? "une adresse en https sur un nom de domaine" : `APP_URL=https://${url.hostname}`;
  return `APP_URL est en http sur une adresse publique (${url.origin}). Si un proxy sert Pécule en https, c'est l'adresse ouverte dans le navigateur qu'il lui faut — ${wanted} —, même si ce proxy le joint en http : sans elle, personne ne se connecte depuis la page en https. Servi pour de bon en http, tout y circulerait en clair sur Internet.`;
}

/**
 * Le nom d'hôte d'une requête (en-tête `Host`, port compris ou non) désigne-t-il la machine elle-même ? Un serveur
 * attaché à la boucle locale (l'appli de bureau) ne répond qu'à ces noms : une page d'un autre site qui ferait
 * pointer son propre nom vers 127.0.0.1 (« DNS rebinding ») arrive avec ce nom-là, et se voit refusée.
 */
export function isLoopbackHost(host: string | undefined): boolean {
  if (!host) return false;
  const name = host.trim().toLowerCase();
  // « [::1]:3000 », « 127.0.0.1:3000 », « localhost » : le port ne compte pas.
  // Une adresse IPv6 s'écrit entre crochets dans un en-tête (« [::1]:3000 »), nue dans un réglage (« ::1 »).
  const bare = name.startsWith("[") ? name.slice(0, name.indexOf("]") + 1) : name === "::1" ? "[::1]" : name.replace(/:\d+$/, "");
  if (bare === "[::1]" || bare === "localhost" || bare.endsWith(".localhost")) return true;
  const v4 = ipv4(bare);
  return !!v4 && v4[0] === 127;
}

