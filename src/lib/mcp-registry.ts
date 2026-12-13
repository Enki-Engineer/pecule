/*
 * La fiche de Pécule au registre officiel des serveurs MCP (registry.modelcontextprotocol.io) : ce qu'elle dit, et les
 * règles de sa publication. Les annuaires de serveurs MCP y lisent le nom et la version de Pécule : la fiche suit donc
 * chaque version publiée (`scripts/registre-mcp.mjs`, dernière tâche du flux de publication).
 *
 * Le nom « org.pecule/… » se prouve par le nom de domaine : le site sert la clé publique à
 * `/.well-known/mcp-registry-auth`, et celui qui publie signe l'heure qu'il est avec la clé privée (Ed25519).
 * Protocole relevé le 03/12/2026 dans le code du registre (dépôt modelcontextprotocol/registry :
 * `cmd/publisher/auth/common.go`, `internal/api/handlers/v0/auth/`, `internal/service/registry_service.go`) :
 * l'heure s'écrit à la seconde, en UTC, et n'est acceptée qu'à quinze secondes près ; la signature se donne en
 * hexadécimal ; la clé privée est une graine de 32 octets, écrite en hexadécimal ; une version ne se publie qu'une
 * fois, et un serveur en garde dix mille au plus.
 *
 * Fonctions pures, sans rien demander à Node : la signature passe par `crypto.subtle`, que Node et les navigateurs
 * ont tous deux.
 */
import { DEFAULT_REPO, parseVersion } from "./version.ts";

/** Le registre officiel. */
export const MCP_REGISTRY = "https://registry.modelcontextprotocol.io";
/** Le nom de domaine qui prouve le nom de la fiche : c'est lui qui sert la clé publique. */
export const MCP_REGISTRY_DOMAIN = "pecule.org";
/** Le nom de la fiche : le nom de domaine à l'envers, puis le serveur. */
export const MCP_REGISTRY_NAME = "org.pecule/pecule";
/** La variable d'environnement qui porte la clé privée (un secret de l'environnement « publication » du dépôt). */
export const MCP_REGISTRY_KEY_ENV = "MCP_REGISTRY_PRIVATE_KEY";
/** Le registre refuse une description plus longue. */
export const MCP_REGISTRY_DESCRIPTION_MAX = 100;

/**
 * La fiche d'une version, telle qu'elle est envoyée au registre. Le serveur MCP de Pécule vit dans l'appli que
 * chacun héberge : la fiche le déclare par l'adresse du site, sans paquet à installer ni adresse à joindre (une
 * adresse déclarée devrait répondre à tous).
 */
export function registryEntry(version: string) {
  return {
    $schema: "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json",
    name: MCP_REGISTRY_NAME,
    title: "Pécule",
    description: "MCP server of Pécule, a self-hosted household finance tracker: accounts, budget, net worth, taxes.",
    websiteUrl: `https://${MCP_REGISTRY_DOMAIN}/en/#mcp`,
    repository: { url: `https://github.com/${DEFAULT_REPO}`, source: "github" },
    version,
    icons: [{ src: `https://${MCP_REGISTRY_DOMAIN}/kit/pecule-logo-512.png`, mimeType: "image/png", sizes: ["512x512"] }],
  };
}

/** L'adresse où le registre rend une version de la fiche (« latest » : la plus haute). 404 si elle n'y est pas. */
export const registryVersionUrl = (version: string): string =>
  `${MCP_REGISTRY}/v0.1/servers/${encodeURIComponent(MCP_REGISTRY_NAME)}/versions/${encodeURIComponent(version)}`;

/** L'adresse où le site sert la clé publique. */
export const registryProofUrl = (): string => `https://${MCP_REGISTRY_DOMAIN}/.well-known/mcp-registry-auth`;

/** Ce qu'il y a à faire d'une version, selon que le registre la porte déjà. */
export type RegistryPlan = "publier" | "deja" | "preversion" | "illisible";

/**
 * Une version s'inscrit une fois : la redemander (publication relancée) n'est pas une erreur. Une préversion n'y va
 * pas — la fiche annonce ce qu'un foyer installe.
 */
export function registryPlan(version: string, present: boolean): RegistryPlan {
  const v = parseVersion(version);
  if (!v) return "illisible";
  if (v.pre) return "preversion";
  return present ? "deja" : "publier";
}

/** L'heure au format qu'attend le registre : RFC 3339, à la seconde, en UTC (« 2026-12-03T09:00:00Z »). */
export const registryTimestamp = (date: Date): string => `${date.toISOString().slice(0, 19)}Z`;

/** La clé publique que sert le site (« v=MCPv1; k=ed25519; p=… »), en base64 ; `null` si la preuve est illisible. */
export function proofKey(text: string): string | null {
  const m = /v=MCPv1;\s*k=ed25519;\s*p=([A-Za-z0-9+/=]+)/.exec(text);
  return m ? m[1] : null;
}

/**
 * Ce que vaut la clé que le site sert, devant celle qui va signer : « bonne », « autre » (le site en sert une
 * différente), « absente » (le site répond, et ne sert pas de clé), « muette » (le site n'a rien rendu à cette
 * machine : pas de réponse, une panne, un refus). Seules « autre » et « absente » retiennent l'inscription — le
 * registre les refuserait, autant le dire avant lui. Un site muet ne la retient pas : le registre lit la clé de ses
 * propres serveurs, et c'est sa réponse qui compte. Le 12 et le 13/12/2026, la machine du flux n'a pas joint le site
 * à deux versions — trois passages de suite en vingt minutes pour l'une —, alors qu'il répondait ailleurs : la tâche
 * s'y est arrêtée chaque fois, et n'est passée que rejouée plus tard.
 */
export type ProofCheck = "bonne" | "autre" | "absente" | "muette";

export function proofCheck(answer: { status: number; text: string } | null, publicKey: string): ProofCheck {
  if (!answer) return "muette";
  if (answer.status === 404 || answer.status === 410) return "absente";
  if (answer.status !== 200) return "muette";
  const served = proofKey(answer.text);
  if (!served) return "absente";
  return served === publicKey ? "bonne" : "autre";
}

type Thrown = { name?: unknown; message?: unknown; code?: unknown; address?: unknown; port?: unknown; cause?: unknown; errors?: unknown };
const asThrown = (e: unknown): Thrown | null => (e && typeof e === "object" ? (e as Thrown) : null);
const word = (v: unknown): string => (typeof v === "string" || typeof v === "number" ? String(v) : "");

/**
 * Ce qu'une demande restée sans réponse dit de sa cause. `fetch` ne dit que « fetch failed » : la raison est dans
 * `cause` — un code du système (« ECONNREFUSED », « ENOTFOUND »), celui de la bibliothèque de Node
 * (« UND_ERR_CONNECT_TIMEOUT »), ou une erreur par adresse quand le nom en a plusieurs. Sans elle, une connexion
 * refusée, un nom introuvable et un délai dépassé s'écrivent pareil, et rien ne se conclut du journal (relevé les 12
 * et 13/12/2026 : quatre échecs, la même phrase). Une adresse et un port sont ceux d'un service public, jamais un secret.
 */
export function failureCause(error: unknown): string {
  const said = word(asThrown(error)?.message) || word(error) || "erreur inconnue";
  const reasons: string[] = [];
  const add = (text: string) => {
    if (text && !reasons.includes(text)) reasons.push(text);
  };
  const tell = (e: Thrown) => {
    const code = word(e.code);
    const at = word(e.address) ? ` ${word(e.address)}${word(e.port) ? `:${word(e.port)}` : ""}` : "";
    const message = word(e.message);
    // Le message d'une erreur du système répète son code : le code et l'adresse suffisent.
    if (code) add(at || !message || message.includes(code) ? `${code}${at}` : `${code} : ${message}`);
    else if (message && message !== said) add(message);
  };
  let cause = asThrown(asThrown(error)?.cause);
  for (let depth = 0; cause && depth < 3; depth++) {
    const many = Array.isArray(cause.errors) ? cause.errors.map(asThrown).filter((e): e is Thrown => !!e) : [];
    if (many.length) many.forEach(tell);
    else tell(cause);
    cause = asThrown(cause.cause);
  }
  return (reasons.length ? `${said} — ${reasons.join(", ")}` : said).replace(/\s+/g, " ").slice(0, 400);
}

const HEX = "0123456789abcdef";
const toHex = (bytes: Uint8Array): string => Array.from(bytes, (b) => HEX[b >> 4] + HEX[b & 15]).join("");

/** La graine de la clé privée : 64 caractères hexadécimaux, rien d'autre ; `null` sinon. */
export function registrySeed(text: string | null | undefined): Uint8Array | null {
  const hex = (text ?? "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(hex)) return null;
  return Uint8Array.from({ length: 32 }, (_, i) => parseInt(hex.slice(2 * i, 2 * i + 2), 16));
}

// L'en-tête d'une clé privée Ed25519 au format PKCS#8 (RFC 8410) ; la graine la suit.
const PKCS8_ED25519 = [0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20];

export type RegistrySigner = {
  /** La clé publique, en base64 : celle que le site doit servir. */
  publicKey: string;
  /** La signature d'un texte, en hexadécimal. */
  sign: (text: string) => Promise<string>;
};

/** Ce qui signe au nom du domaine, à partir de la graine de la clé privée. */
export async function registrySigner(seed: Uint8Array): Promise<RegistrySigner> {
  const key = await crypto.subtle.importKey("pkcs8", Uint8Array.from([...PKCS8_ED25519, ...seed]), { name: "Ed25519" }, true, ["sign"]);
  // La clé publique n'est rendue que sous cette forme (base64 « pour adresse », sans remplissage).
  const { x } = await crypto.subtle.exportKey("jwk", key);
  const standard = (x ?? "").replace(/-/g, "+").replace(/_/g, "/");
  return {
    publicKey: standard + "=".repeat((4 - (standard.length % 4)) % 4),
    sign: async (text) => toHex(new Uint8Array(await crypto.subtle.sign("Ed25519", key, new TextEncoder().encode(text)))),
  };
}

/** Ce qu'on échange contre un jeton du registre : le domaine, l'heure, et l'heure signée. */
export async function registryLogin(signer: RegistrySigner, now: Date) {
  const timestamp = registryTimestamp(now);
  return { domain: MCP_REGISTRY_DOMAIN, timestamp, signed_timestamp: await signer.sign(timestamp) };
}
