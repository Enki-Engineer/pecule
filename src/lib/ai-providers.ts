/*
 * Fournisseurs d'IA : qui répond à Pécule (assistant, lecture des factures, des documents et des bulletins).
 * Pur, partagé par le serveur et l'écran des réglages.
 *
 * Le code de Pécule parle l'API Messages de Claude (boucle d'outils, réflexion adaptative, points de cache, sortie
 * structurée, lecture de PDF). Un fournisseur dit par `wire` quelle API il parle, lui :
 * - « messages » : l'API Messages elle-même (Claude, où qu'il soit servi) — rien à traduire ;
 * - « responses » : l'API Responses d'OpenAI ;
 * - « chat » : l'API Chat Completions, celle que presque tous les autres services ont reprise (OpenRouter, Mistral,
 *   Gemini, les serveurs locaux), chacun avec ses particularités (`ChatDialect`, `src/lib/ai-wire-chat.ts`) ;
 * - « ollama » : l'API d'Ollama, la seule par laquelle la fenêtre de contexte se règle à chaque demande.
 * Les trois dernières passent par une traduction (`src/lib/ai-wire*.ts`, `src/server/ai-wires.ts`).
 *
 * Ajouter un fournisseur = une entrée dans AI_PROVIDERS, AI_PROVIDER_SPEC et AI_PROVIDER_INFO ; s'il parle
 * l'API Messages, sa construction dans `buildClient` (src/server/ai.ts) ; sinon, rien de plus tant qu'il parle
 * l'une des API déjà traduites.
 */

import { addressInfo } from "./address.ts";
import { localized, tk } from "./i18n.ts";
import { isLocalAddress } from "./net.ts";

export const AI_PROVIDERS = ["foundry", "anthropic", "compatible", "openai", "openrouter", "mistral", "gemini", "ollama", "openai-compatible"] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];
export const isAiProvider = (v: unknown): v is AiProvider => typeof v === "string" && (AI_PROVIDERS as readonly string[]).includes(v);

export const DEFAULT_AI_PROVIDER: AiProvider = "foundry";
export const DEFAULT_AI_MODEL = "claude-opus-5-5";
/** Modèles Claude proposés à la saisie (le champ reste libre : un déploiement Foundry porte le nom qu'on lui a donné). */
export const AI_MODELS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"];

/** L'API que parle un fournisseur. */
export type AiWire = "messages" | "responses" | "chat" | "ollama";

/**
 * Ce qu'un fournisseur demande et permet.
 * `address` : « fixe » (l'adresse du service est écrite ici), « publique » (saisie, https vers un nom de domaine
 * public), « locale » (saisie, et qui peut être celle de la machine ou du réseau local — en clair seulement là).
 */
export type AiProviderSpec = {
  wire: AiWire;
  /** Sous quel titre il est rangé dans les réglages. */
  family: "claude" | "autres";
  address: "fixe" | "publique" | "locale";
  /** Adresse du service, quand elle est fixe. */
  baseUrl?: string;
  /** Peut répondre sans clé (un serveur de modèles sur la machine ou le réseau local). */
  keyOptional?: boolean;
  /** Modèle pris tant que rien n'est choisi ; vide : il faut en choisir un. */
  defaultModel: string;
  /** Modèles proposés à la saisie, quand le service ne donne pas sa liste. */
  models: string[];
  /** Le service donne la liste de ses modèles : l'écran la propose (`POST /api/ai/models`). */
  lists?: boolean;
  /** Cette liste se lit sans clé (le catalogue public d'OpenRouter). */
  openList?: boolean;
  /** La fenêtre de contexte se règle ici (Ollama). */
  context?: boolean;
};

export const AI_PROVIDER_SPEC: Record<AiProvider, AiProviderSpec> = {
  foundry: { wire: "messages", family: "claude", address: "publique", defaultModel: DEFAULT_AI_MODEL, models: AI_MODELS },
  anthropic: { wire: "messages", family: "claude", address: "fixe", baseUrl: "https://api.anthropic.com", defaultModel: DEFAULT_AI_MODEL, models: AI_MODELS },
  compatible: { wire: "messages", family: "claude", address: "publique", defaultModel: DEFAULT_AI_MODEL, models: AI_MODELS },
  // Modèles et modèle de départ : ceux que la documentation d'OpenAI conseille (novembre 2026). Le champ reste libre.
  openai: { wire: "responses", family: "autres", address: "fixe", baseUrl: "https://api.openai.com/v1", defaultModel: "gpt-6.2-sol", models: ["gpt-6.2-sol", "gpt-6.2-astra", "gpt-6.1-terra", "gpt-6-luna"] },
  openrouter: { wire: "chat", family: "autres", address: "fixe", baseUrl: "https://openrouter.ai/api/v1", defaultModel: "", models: [], lists: true, openList: true },
  // Modèles de départ : ceux que nomment les documentations de Mistral et de Google (novembre 2026). Le champ reste
  // libre, et la liste du service, lue avec la clé, propose les autres.
  mistral: { wire: "chat", family: "autres", address: "fixe", baseUrl: "https://api.mistral.ai/v1", defaultModel: "mistral-medium-3-5", models: ["mistral-medium-3-5", "mistral-large-4-0", "mistral-small-2603"], lists: true },
  gemini: { wire: "chat", family: "autres", address: "fixe", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", defaultModel: "gemini-4-hydrogen", models: ["gemini-4-hydrogen", "gemini-4-neon", "gemini-3.8-flash"], lists: true },
  ollama: { wire: "ollama", family: "autres", address: "locale", keyOptional: true, defaultModel: "", models: [], lists: true, context: true },
  "openai-compatible": { wire: "chat", family: "autres", address: "locale", keyOptional: true, defaultModel: "", models: [], lists: true },
};

/**
 * Un modèle que le service propose, avec ce qu'il en dit. `tools` : il sait appeler des outils (l'assistant en a
 * besoin) ; `vision` : il lit les images (photos, scans). Absents quand le service ne le dit pas. `remote` : un
 * serveur de modèles local ne fait que le relayer — ses demandes partent en ligne (les modèles « cloud » d'Ollama).
 */
export type AiModelChoice = { id: string; name?: string; note?: string; tools?: boolean; vision?: boolean; size?: number; context?: number; price?: { input: number; output: number }; remote?: boolean };

/**
 * Fenêtre de contexte demandée à Ollama, en jetons : celle de départ, et les bornes de ce qui se saisit. Les consignes
 * et les outils de l'assistant en prennent à eux seuls près de 30 000 (29 600 mesurés le 30/11/2026 sur Qwen 3.5,
 * 25 200 sur Gemma 4) : la valeur de départ laisse de quoi lire les résultats des outils et répondre. `assistant` :
 * ce que prennent ces consignes, que l'écran annonce ; `advised` : la plus petite fenêtre avec laquelle l'assistant
 * a de quoi lire une question, les résultats de ses outils, et répondre. Ces deux nombres valent pour tout serveur
 * de modèles, quelle que soit son API.
 */
export const OLLAMA_CONTEXT = { default: 65_536, min: 4_096, max: 1_048_576, assistant: 30_000, advised: 40_000 };
/** Adresse où Ollama écoute quand rien n'a été changé. */
export const OLLAMA_PORT = 11_434;

type UrlField = { label: string; placeholder: string; hint: string };
export const AI_PROVIDER_INFO: Record<AiProvider, { label: string; hint: string; url: UrlField | null; keyPlaceholder: string; modelLabel: string }> = {
  foundry: localized(
    {
      label: "Microsoft Foundry",
      hint: tk("Claude servi par une ressource Azure AI Foundry"),
      url: localized(
        {
          label: tk("Ressource ou adresse"),
          placeholder: tk("ma-ressource ou https://ma-ressource.services.ai.azure.com/anthropic"),
          hint: tk("Le nom de la ressource Azure suffit. Une passerelle d'entreprise s'écrit avec son adresse complète."),
        },
        "label", "placeholder", "hint",
      ),
      keyPlaceholder: tk("Clé de la ressource"),
      modelLabel: tk("Déploiement"),
    },
    "label", "hint", "keyPlaceholder", "modelLabel",
  ),
  anthropic: localized(
    {
      label: "API Claude (Anthropic)",
      hint: tk("Claude en direct, facturé par Anthropic"),
      url: null,
      keyPlaceholder: "sk-ant-…",
      modelLabel: tk("Modèle"),
    },
    "label", "hint", "keyPlaceholder", "modelLabel",
  ),
  compatible: localized(
    {
      label: tk("Passerelle compatible"),
      hint: tk("Tout service qui expose l'API Messages de Claude à sa propre adresse"),
      url: localized(
        {
          label: tk("Adresse"),
          placeholder: "https://passerelle.exemple.com",
          hint: tk("Adresse de base, sans « /v1/messages ». Le modèle servi doit être un modèle Claude."),
        },
        "label", "placeholder", "hint",
      ),
      keyPlaceholder: tk("Clé ou jeton de la passerelle"),
      modelLabel: tk("Modèle"),
    },
    "label", "hint", "keyPlaceholder", "modelLabel",
  ),
  openai: localized(
    {
      label: "OpenAI",
      hint: tk("Les modèles GPT, facturés par OpenAI"),
      url: null,
      keyPlaceholder: "sk-…",
      modelLabel: tk("Modèle"),
    },
    "hint", "modelLabel",
  ),
  openrouter: localized(
    {
      label: "OpenRouter",
      hint: tk("Des centaines de modèles avec une seule clé, facturés par OpenRouter"),
      url: null,
      keyPlaceholder: "sk-or-…",
      modelLabel: tk("Modèle"),
    },
    "hint", "modelLabel",
  ),
  mistral: localized(
    {
      label: "Mistral",
      hint: tk("Les modèles de Mistral, facturés par Mistral"),
      url: null,
      keyPlaceholder: tk("Clé d'API"),
      modelLabel: tk("Modèle"),
    },
    "hint", "keyPlaceholder", "modelLabel",
  ),
  gemini: localized(
    {
      label: "Google Gemini",
      hint: tk("Les modèles Gemini, facturés par Google"),
      url: null,
      keyPlaceholder: "AIza…",
      modelLabel: tk("Modèle"),
    },
    "hint", "modelLabel",
  ),
  ollama: localized(
    {
      label: "Ollama",
      hint: tk("Des modèles ouverts servis par ta machine ou ton réseau"),
      url: localized(
        {
          label: tk("Adresse"),
          placeholder: "http://localhost:11434",
          hint: tk("Là où Ollama écoute. En http, seulement sur la machine ou le réseau local."),
        },
        "label", "hint",
      ),
      keyPlaceholder: tk("Aucune, le plus souvent"),
      modelLabel: tk("Modèle"),
    },
    "hint", "keyPlaceholder", "modelLabel",
  ),
  "openai-compatible": localized(
    {
      label: tk("Compatible OpenAI"),
      hint: tk("LM Studio, Groq, vLLM… : tout service qui parle l'API « Chat Completions »"),
      url: localized(
        {
          label: tk("Adresse"),
          placeholder: "http://localhost:1234/v1",
          hint: tk("Adresse de base, « /v1 » compris, sans « /chat/completions ». En http, seulement sur la machine ou le réseau local."),
        },
        "label", "hint",
      ),
      keyPlaceholder: tk("Aucune, le plus souvent"),
      modelLabel: tk("Modèle"),
    },
    "label", "hint", "keyPlaceholder", "modelLabel",
  ),
};

/* ---------- Où obtenir une clé ---------- */

/**
 * Ce qu'il faut faire chez un fournisseur avant de remplir sa fiche : `steps`, la marche à suivre telle que sa
 * documentation la donne (les noms de ses menus restent dans la langue de son site) ; `open`, la page où la clé se
 * crée ; `docs`, la page de sa documentation qui l'explique ; `plan`, ce que l'abonnement à son appli grand public
 * ne donne pas — c'est la confusion la plus courante. Les deux dernières étapes — quoi poser dans la fiche, puis le
 * bouton qui essaie le service et le met en service — sont écrites par l'écran, avec les noms de ses champs et de ses
 * boutons (`KeyGuide`, `components/AiSettings.tsx`).
 */
export type AiKeyGuide = { title: string; steps: string[]; open: { url: string; label: string }; docs: string; plan?: string };

/**
 * Relevé dans la documentation de chaque fournisseur le 11/12/2026 : ces pages bougent, et un guide qui n'est plus
 * juste se corrige ici, d'après elle. Une passerelle et un service « compatible » n'en ont pas : c'est celui qui
 * les sert qui donne leur clé.
 */
export const AI_KEY_GUIDES: Partial<Record<AiProvider, AiKeyGuide>> = {
  foundry: {
    title: tk("Obtenir une ressource et sa clé chez Microsoft"),
    steps: [
      tk("Il faut un abonnement Azure payant, avec un moyen de paiement : ni l'essai gratuit ni une offre étudiante ne donnent accès à Claude."),
      tk("Sur le portail Foundry (ai.azure.com), ouvre le catalogue des modèles, choisis un modèle Claude et déploie-le (« Deploy »)."),
      tk("Dans l'onglet « Details » du déploiement, relève le nom de la ressource, celui du déploiement et la clé : ce sont les trois champs de cette fiche."),
    ],
    open: { url: "https://ai.azure.com", label: tk("Ouvrir le portail Foundry") },
    docs: "https://learn.microsoft.com/azure/foundry/foundry-models/how-to/use-foundry-models-claude",
  },
  anthropic: {
    title: tk("Obtenir une clé d'API Claude"),
    steps: [
      tk("Ouvre la console d'Anthropic (platform.claude.com) et connecte-toi, ou crée un compte."),
      tk("Ajoute des crédits dans « Billing » : l'API se paie d'avance, à partir de 5 dollars, et n'a pas d'offre gratuite."),
      tk("Ouvre « API keys », puis « Create key » : donne un nom à la clé et copie-la aussitôt, elle n'est montrée qu'une fois."),
    ],
    open: { url: "https://platform.claude.com/keys/api-keys", label: tk("Ouvrir la console d'Anthropic") },
    docs: "https://platform.claude.com/docs/en/get-api-key",
    plan: tk("Un abonnement à l'appli Claude ne remplace pas cette clé. Les formules Max, Ultra et Team incluent toutefois des crédits d'API chaque mois, sans carte à ajouter : dans les réglages de l'appli Claude, « Billing », puis « API credits » et « Link organization » ; la clé se crée ensuite comme ci-dessus. La formule Pro n'en a pas."),
  },
  openai: {
    title: tk("Obtenir une clé d'API OpenAI"),
    steps: [
      tk("Ouvre la plateforme d'OpenAI (platform.openai.com) et connecte-toi, ou crée un compte : ce n'est pas l'appli ChatGPT."),
      tk("Ajoute des crédits dans « Billing » : l'API se paie d'avance, à partir de 5 dollars. Le rechargement automatique y est allumé d'office : coupe-le si tu veux borner la dépense."),
      tk("Sur la page « API keys », crée une clé et copie-la aussitôt : elle n'est montrée en entier qu'à sa création."),
    ],
    open: { url: "https://platform.openai.com/api-keys", label: tk("Ouvrir la plateforme d'OpenAI") },
    docs: "https://developers.openai.com/api/docs/quickstart",
    plan: tk("Un abonnement à l'appli ChatGPT ne remplace pas cette clé. Les formules Pro et Business incluent toutefois, selon les pays, des crédits d'API chaque mois, sans moyen de paiement à ajouter : dans les réglages de ChatGPT, « Billing » ; la clé se crée ensuite comme ci-dessus. La formule Plus n'en a pas."),
  },
  openrouter: {
    title: tk("Obtenir une clé OpenRouter"),
    steps: [
      tk("Crée un compte sur openrouter.ai."),
      tk("Ajoute des crédits (« Credits ») : les modèles se paient à l'usage. Quelques-uns sont gratuits, pour un petit nombre de demandes par jour."),
      tk("Ouvre la page des clés (« Keys »), crée-en une et copie-la aussitôt."),
    ],
    open: { url: "https://openrouter.ai/keys", label: tk("Ouvrir les clés d'OpenRouter") },
    docs: "https://openrouter.ai/docs/quickstart",
  },
  mistral: {
    title: tk("Obtenir une clé d'API Mistral"),
    steps: [
      tk("Crée un compte sur la console de Mistral (console.mistral.ai) et choisis-y une formule qui donne accès à l'API."),
      tk("Ouvre « API Keys », puis « New key » : donne-lui un nom, et une date d'expiration si tu le souhaites."),
      tk("Copie la clé aussitôt : elle n'est montrée qu'une fois."),
    ],
    open: { url: "https://console.mistral.ai/api-keys", label: tk("Ouvrir la console de Mistral") },
    docs: "https://docs.mistral.ai/getting-started/quickstarts/studio/activate-and-generate-api-key",
  },
  gemini: {
    title: tk("Obtenir une clé d'API Gemini"),
    steps: [
      tk("Ouvre Google AI Studio (aistudio.google.com) avec ton compte Google."),
      tk("Sur la page « API keys », touche « Create API key » et copie la clé."),
      tk("Une clé gratuite suffit pour essayer, sur une partie des modèles et dans certaines limites. Hors de l'Espace économique européen, de la Suisse et du Royaume-Uni, ce que tu envoies avec elle peut être relu et servir à améliorer les produits de Google : pour tes papiers, ajoute alors la facturation (« Set up billing »)."),
    ],
    open: { url: "https://aistudio.google.com/api-keys", label: tk("Ouvrir Google AI Studio") },
    docs: "https://aistudio.google.com/docs/api-key",
    plan: tk("Un abonnement à l'appli Gemini ne remplace pas cette clé. Les formules Google AI Pro et Ultra incluent toutefois des crédits d'API chaque mois : dans AI Studio, « Claim monthly credits », pour une clé dont la facturation est en place."),
  },
  ollama: {
    title: tk("Installer Ollama : aucune clé à créer"),
    steps: [
      tk("Installe Ollama sur la machine qui fera tourner le modèle."),
      tk("Télécharge un modèle qui sait appeler des outils : dans l'appli Ollama, ou par « ollama pull » suivi de son nom dans un terminal."),
    ],
    open: { url: "https://ollama.com/download", label: tk("Télécharger Ollama") },
    docs: "https://docs.ollama.com/quickstart",
  },
};

/**
 * Ce que la fiche attend une fois la clé obtenue — la forme de l'avant-dernière étape du guide, que l'écran écrit :
 * la liste des modèles déjà lue (« liste ») ou l'adresse à écrire pour la lire (« adresse »), pour un serveur de
 * modèles ; les champs que la marche à suivre a fait relever (« champs ») ; la clé seule (« cle ») ; ou la clé et le
 * modèle (« cle-modele »), pour un service qui n'a pas de modèle de départ — sans lui, l'essai ne part pas : il
 * répond « Il manque le modèle ».
 */
export type AiKeyFill = "liste" | "adresse" | "champs" | "cle" | "cle-modele";
export function keyGuideFill(provider: AiProvider, listed: boolean): AiKeyFill {
  const spec = AI_PROVIDER_SPEC[provider];
  if (spec.keyOptional) return listed ? "liste" : "adresse";
  if (spec.address !== "fixe") return "champs";
  return spec.defaultModel ? "cle" : "cle-modele";
}

/* ---------- Adresses ---------- */

/** Nom de ressource Azure nu : lettres, chiffres et tirets. */
const RESOURCE_NAME = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/i;

/**
 * Un hôte vers lequel le serveur accepte d'envoyer une clé et des données : un nom de domaine public.
 * Ni machine locale, ni adresse IP (une adresse saisie dans les réglages ne doit pas permettre de
 * sonder le réseau de l'hébergement).
 */
export function isPublicHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, "");
  if (!h.includes(".") || h.includes(":") || h.startsWith("[")) return false;
  if (/^[\d.]+$/.test(h)) return false;
  return !/(^|\.)(localhost|local|internal|lan|home|test|invalid)$/.test(h);
}

/** Lit une adresse https saisie à la main (schéma facultatif) ; null si elle est inutilisable. */
function parseHttps(input: string): URL | null {
  const s = /^[a-z][a-z0-9+.-]*:\/\//i.test(input) ? input : `https://${input}`;
  let url: URL;
  try {
    url = new URL(s);
  } catch {
    return null;
  }
  // https seulement : une clé ne voyage pas en clair. Pas d'identifiants dans l'adresse.
  if (url.protocol !== "https:" || url.username || url.password || !isPublicHost(url.hostname)) return null;
  return url;
}

/** Chemin sans barre finale, débarrassé de ce que le SDK ajoute lui-même (« /v1/messages »). */
const basePath = (url: URL) => url.pathname.replace(/\/+$/, "").replace(/\/v1(\/messages)?$/i, "");

/**
 * Adresse d'une ressource Foundry, telle que le SDK l'attend : `https://<ressource>.services.ai.azure.com/anthropic`.
 * Accepte le simple nom de la ressource, un hôte nu, ou l'adresse complète copiée du portail Azure
 * (`…/anthropic/v1/messages`). Une passerelle d'entreprise garde son chemin. null = rien d'exploitable.
 */
export function normalizeFoundryUrl(input: string | null | undefined): string | null {
  const s = (input ?? "").trim();
  if (!s) return null;
  if (RESOURCE_NAME.test(s)) return `https://${s.toLowerCase()}.services.ai.azure.com/anthropic`;
  const url = parseHttps(s);
  return url ? `https://${url.host}${basePath(url) || "/anthropic"}` : null;
}

/**
 * Nom de la ressource Azure d'une adresse Foundry : c'est par lui que le mode vocal rejoint les autres
 * services de la même ressource (transcription, voix) avec la même clé. Une passerelle ne le révèle pas → null.
 */
export function foundryResource(url: string | null | undefined): string | null {
  if (!url) return null;
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
  return /^([a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?)\.(?:services\.ai|openai|cognitiveservices)\.azure\.com$/.exec(host)?.[1] ?? null;
}

/** Adresse de base d'une passerelle compatible (le SDK y ajoute « /v1/messages ») ; null si inutilisable. */
export function normalizeGatewayUrl(input: string | null | undefined): string | null {
  const s = (input ?? "").trim();
  if (!s) return null;
  const url = parseHttps(s);
  return url ? `https://${url.host}${basePath(url)}` : null;
}

/**
 * Un hôte qui a tout l'air d'être sur la machine ou le réseau local, d'après son seul nom : sans point, de suffixe
 * local, ou adresse IP locale. Ne sert qu'à deviner le schéma d'une adresse écrite sans lui : ce qu'une adresse a le
 * droit de recevoir se décide au serveur, d'après ce vers quoi son nom mène (`destination`, `src/server/ai-http.ts`).
 */
export function isLocalHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, "").replace(/^\[|\]$/g, "");
  if (/^[\d.]+$/.test(h) || h.includes(":")) return isLocalAddress(h);
  return !h.includes(".") || /(^|\.)(localhost|local|internal|lan|home|test|invalid)$/.test(h);
}

/**
 * Lit l'adresse d'un service qui peut être sur la machine ou le réseau local (Ollama, LM Studio…). Sans schéma :
 * http pour un hôte local (avec `barePort`, le port habituel du service), https pour le reste. null si inutilisable.
 * Une adresse en http écrite en entier est gardée telle quelle : c'est le serveur qui refuse de la joindre si son nom
 * ne mène pas à la machine ou au réseau local (un nom de réseau privé virtuel y mène, et rien ne le dit dans le nom).
 */
function parseOpen(input: string, barePort?: number): URL | null {
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(input);
  let url: URL;
  try {
    url = new URL(hasScheme ? input : `http://${input}`);
    if (!hasScheme) {
      if (!isLocalHost(url.hostname)) url = new URL(`https://${input}`);
      else if (!url.port && barePort) url.port = String(barePort);
    }
  } catch {
    return null;
  }
  if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password || !url.hostname) return null;
  return url;
}

/** Adresse d'un Ollama, sans ce que Pécule ajoute lui-même (« /api/chat ») : `http://localhost:11434`, `https://ollama.com`. */
export function normalizeOllamaUrl(input: string | null | undefined): string | null {
  const s = (input ?? "").trim();
  if (!s) return null;
  const url = parseOpen(s, OLLAMA_PORT);
  // Seule la fin du chemin est retirée : « /ollama/api/chat » garde « /ollama », un chemin qui contient « api » reste entier.
  return url ? `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, "").replace(/\/(api(\/(chat|generate|tags|show|version|ps))?|v1(\/(chat\/completions|models|messages|responses))?)$/i, "")}` : null;
}

/**
 * Adresse de base d'un service compatible OpenAI, « /v1 » compris (Pécule y ajoute « /chat/completions ») :
 * `http://localhost:1234/v1`, `https://api.mistral.ai/v1`. Une adresse sans chemin reçoit « /v1 ».
 */
export function normalizeOpenAiUrl(input: string | null | undefined): string | null {
  const s = (input ?? "").trim();
  if (!s) return null;
  const url = parseOpen(s);
  if (!url) return null;
  const path = url.pathname.replace(/\/+$/, "").replace(/\/(chat\/completions|completions|models|responses)$/i, "");
  return `${url.protocol}//${url.host}${path || "/v1"}`;
}

/** Adresse d'un fournisseur sous sa forme enregistrée ; null si vide, inutilisable, ou si le fournisseur n'en a pas. */
export function normalizeAiUrl(provider: AiProvider, input: string | null | undefined): string | null {
  if (provider === "foundry") return normalizeFoundryUrl(input);
  if (provider === "compatible") return normalizeGatewayUrl(input);
  if (provider === "ollama") return normalizeOllamaUrl(input);
  if (provider === "openai-compatible") return normalizeOpenAiUrl(input);
  return null;
}

/**
 * Les serveurs de modèles que Pécule sait repérer de lui-même sur la machine où il tourne : la fiche qui les joint,
 * le port où ils écoutent quand rien n'a été changé, et ce que Pécule ajoute à leur adresse. Ajouter un serveur =
 * une ligne ici, et la question qui le reconnaît dans `findLocalServers` (`src/server/ai-wires.ts`).
 */
export type LocalServerKind = { id: "ollama" | "lmstudio"; provider: AiProvider; name: string; port: number; path: string };
export const LOCAL_SERVERS: readonly LocalServerKind[] = [
  { id: "ollama", provider: "ollama", name: "Ollama", port: OLLAMA_PORT, path: "" },
  { id: "lmstudio", provider: "openai-compatible", name: "LM Studio", port: 1234, path: "/v1" },
];
/** Un serveur de modèles trouvé sur la machine : son adresse telle qu'elle se saisirait, et ses modèles prêts à converser. */
export type LocalServer = { id: LocalServerKind["id"]; provider: AiProvider; name: string; url: string; models: number };

/**
 * Pécule cherche-t-il de lui-même un serveur de modèles sur la machine où il tourne ? Là où cette machine a toutes les
 * chances d'être celle du foyer : l'appli de bureau, Docker (la machine qui porte le conteneur, quelle que soit
 * l'adresse où Pécule est servi), ou un Pécule servi à une adresse de la machine ou du réseau local — en http, ou en
 * https sous un nom ou une adresse qui n'existent que là. Installé sans Docker à une adresse publique, il ne cherche
 * pas : chez un hébergeur mutualisé, « localhost » est une machine partagée avec d'autres, et ce qui y répond n'est
 * pas au foyer. Ce n'est qu'une présomption : Pécule sait qu'un serveur répond, pas à qui il est.
 */
export function seeksLocalServers(install: "bureau" | "docker" | "node", appUrl: string): boolean {
  if (install !== "node") return true;
  const kind = addressInfo(appUrl)?.kind;
  if (kind === "local" || kind === "reseau") return true;
  if (kind !== "https") return false;
  try {
    return isLocalHost(new URL(appUrl).hostname);
  } catch {
    return false;
  }
}

/**
 * La fenêtre avec laquelle un serveur de modèles local a chargé le sien est trop petite pour l'assistant (LM Studio
 * et llama.cpp n'en donnent que quelques milliers de jetons tant qu'on ne la règle pas). Ne se dit que d'un serveur
 * local, où elle se règle : un service en ligne a la sienne, et le membre n'y recharge rien.
 */
export const crampedForAssistant = (c: Pick<AiConnector, "provider" | "url">, context: number | null | undefined): boolean => servedLocally(c) && typeof context === "number" && context > 0 && context < OLLAMA_CONTEXT.advised;

/**
 * La demande minuscule qui essaie un fournisseur. Un fournisseur traduit s'y entend dire de ne pas réfléchir
 * (`withoutThinking`, `src/lib/ai-wire.ts`) : un modèle local passerait de longues secondes sur « ping ». Rien de tel
 * pour Claude, dont la demande reste celle qu'elle a toujours été.
 */
export function pingRequest(c: Pick<AiConnector, "provider" | "model">): { model: string; max_tokens: number; messages: { role: "user"; content: string }[]; thinking?: { type: "disabled" } } {
  const ping = { model: c.model, max_tokens: 16, messages: [{ role: "user" as const, content: "ping" }] };
  return AI_PROVIDER_SPEC[c.provider].wire === "messages" ? ping : { ...ping, thinking: { type: "disabled" } };
}

/** Fenêtre de contexte saisie, ramenée dans ses bornes ; null si ce n'est pas un nombre. */
export function cleanContext(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(OLLAMA_CONTEXT.max, Math.max(OLLAMA_CONTEXT.min, Math.round(n))) : null;
}

/* ---------- Configuration ---------- */

/** Ce qui est gardé en base (`app_kv`, clé `ai:config`) : les clés d'accès y sont chiffrées. */
export type StoredAiConfig = {
  provider?: string;
  connectors?: Partial<Record<AiProvider, { url?: string; model?: string; key?: string; context?: number }>>;
};

/** Valeurs de départ posées par l'hébergement (variables d'environnement) : elles ne valent que pour Foundry. */
export type AiDefaults = { foundryResource?: string; foundryKey?: string; model?: string };

/** D'où vient une valeur : saisie dans les réglages, ou posée par l'hébergement. */
export type AiSource = "reglages" | "hebergement" | null;

export type AiConnector = {
  provider: AiProvider;
  /** Adresse saisie (ou posée par l'hébergement) ; null pour un service à adresse fixe. */
  url: string | null;
  urlSource: AiSource;
  /** Modèle (ou déploiement) ; vide tant qu'aucun n'est choisi, pour un fournisseur qui n'en propose pas un d'office. */
  model: string;
  key: string | null;
  keySource: AiSource;
  /** Une clé est enregistrée mais ne se déchiffre plus (secret du serveur changé) : à ressaisir. */
  keyUnreadable: boolean;
  /** Fenêtre de contexte demandée, en jetons (Ollama) ; null ailleurs. */
  context: number | null;
  /** Tout ce qu'il faut pour appeler : un modèle, une clé si le fournisseur en demande une, une adresse s'il n'en a pas de fixe. */
  ready: boolean;
};

export type AiConfig = { provider: AiProvider; connectors: Record<AiProvider, AiConnector> };

/**
 * Configuration effective : ce qui est enregistré dans les réglages, complété par les valeurs de
 * l'hébergement pour Foundry. `open` déchiffre une clé (null si illisible).
 */
export function resolveAiConfig(stored: StoredAiConfig, defaults: AiDefaults, open: (sealed: string) => string | null): AiConfig {
  const connectors = {} as Record<AiProvider, AiConnector>;
  for (const provider of AI_PROVIDERS) {
    const spec = AI_PROVIDER_SPEC[provider];
    const s = stored.connectors?.[provider] ?? {};
    const fromHost = provider === "foundry";
    const savedKey = s.key ? open(s.key) : null;
    const hostKey = fromHost ? defaults.foundryKey || null : null;
    const savedUrl = normalizeAiUrl(provider, s.url);
    const hostUrl = fromHost ? normalizeFoundryUrl(defaults.foundryResource) : null;
    const key = savedKey ?? hostKey;
    const url = savedUrl ?? hostUrl;
    const model = s.model?.trim() || (fromHost && defaults.model) || spec.defaultModel;
    connectors[provider] = {
      provider,
      url,
      urlSource: savedUrl ? "reglages" : hostUrl ? "hebergement" : null,
      model,
      key,
      keySource: savedKey ? "reglages" : hostKey ? "hebergement" : null,
      keyUnreadable: Boolean(s.key) && savedKey === null,
      context: spec.context ? (cleanContext(s.context) ?? OLLAMA_CONTEXT.default) : null,
      ready: Boolean(model) && (Boolean(key) || spec.keyOptional === true) && (spec.address === "fixe" || Boolean(url)),
    };
  }
  return { provider: isAiProvider(stored.provider) ? stored.provider : DEFAULT_AI_PROVIDER, connectors };
}

/** Adresse de base à laquelle Pécule appelle un fournisseur : celle du service, ou celle des réglages. */
export const connectorBase = (c: Pick<AiConnector, "provider" | "url">): string | null => AI_PROVIDER_SPEC[c.provider].baseUrl ?? c.url;

/**
 * Le modèle est servi sur la machine ou le réseau local (Ollama, LM Studio, llama.cpp…), d'après la seule adresse du
 * serveur de modèles : en http — Pécule ne joint en clair que la machine ou le réseau local (`destination`,
 * `src/server/ai-http.ts`) — ou vers un hôte au nom local. Ce qui en découle : ses appels sont comptés pour zéro tant
 * que le foyer n'a pas saisi de tarif (`usageModel`, `priceOf`) ; la réflexion lui est coupée pour une lecture de
 * document, et une fenêtre de contexte trop petite se dit au membre (dialecte « local », `src/lib/ai-wire-chat.ts`) ;
 * le titre court d'une conversation ne lui est pas demandé (`src/server/assistant-title.ts`) : il ne fait le plus
 * souvent qu'une chose à la fois.
 *
 * L'adresse ne dit pas tout, et c'est le foyer qui a le dernier mot dans Réglages → Coût de l'IA : un relais
 * installé chez soi vers un service payant (LiteLLM…) est pris pour un serveur local tant que son tarif n'est pas
 * saisi ; un serveur de la maison joint en https par un nom public (un réseau privé virtuel, un domaine à soi) est
 * pris pour un service en ligne, au tarif estimé tant qu'un tarif de zéro n'est pas saisi.
 */
export function servedLocally(c: Pick<AiConnector, "provider" | "url">): boolean {
  if (AI_PROVIDER_SPEC[c.provider].address !== "locale" || !c.url) return false;
  try {
    const url = new URL(c.url);
    return url.protocol === "http:" || isLocalHost(url.hostname);
  } catch {
    return false;
  }
}

/** Ce que l'écran des réglages reçoit : jamais une clé, seulement si elle existe et d'où elle vient. */
export type AiConnectorStatus = Omit<AiConnector, "key"> & { id: AiProvider; active: boolean; keySet: boolean };
export type AiStatus = { provider: AiProvider; enabled: boolean; connectors: AiConnectorStatus[] };

export function aiStatusOf(config: AiConfig): AiStatus {
  return {
    provider: config.provider,
    enabled: config.connectors[config.provider].ready,
    connectors: AI_PROVIDERS.map((id) => {
      const { key, ...rest } = config.connectors[id];
      return { ...rest, id, active: id === config.provider, keySet: Boolean(key) };
    }),
  };
}
