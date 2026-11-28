/*
 * Services vocaux : qui écoute (voix → texte) et qui parle (texte → voix) dans le mode vocal de l'assistant.
 * Pur, partagé par le serveur et l'écran des réglages.
 *
 * Le mode vocal tient à deux services autour de l'assistant, distincts de celui qui réfléchit (le fournisseur d'IA,
 * `ai-providers.ts`) : aucun modèle de conversation ne « fait » la voix. Un seul service vocal tient les deux rôles :
 * - « foundry » : la transcription et les voix Azure d'une ressource Microsoft Foundry (ce que Pécule a toujours fait) ;
 * - « openrouter » : ses API de transcription et de lecture, avec les voix de plusieurs éditeurs ;
 * - « mistral » : les modèles Voxtral, par les API de Mistral ;
 * - « openai-compatible » : un serveur qui parle les deux API « audio » d'OpenAI (…/audio/transcriptions,
 *   …/audio/speech), sur la machine ou le réseau local le plus souvent — la voie du tout local.
 * OpenAI lui-même n'y est pas : il retire ses modèles de lecture le 6 janvier 2027 au profit d'une API d'un autre
 * fonctionnement. Ollama non plus : il ne transcrit pas, et sa seule voix parle anglais.
 *
 * Les trois premiers prennent la clé de la fiche du même nom dans « Intelligence artificielle » : une clé ne se
 * saisit qu'à un endroit. Le dernier a son adresse et sa clé à lui (un serveur de voix n'est pas un serveur de modèles).
 *
 * Tant que personne n'a choisi, c'est la ressource Foundry qui écoute et parle si elle est réglée — ce qui valait
 * avant que le service se choisisse : rien ne change pour une installation en place. Un autre service ne sert que
 * choisi par son nom : changer de fournisseur d'IA n'envoie jamais la voix du foyer ailleurs. Et le mode vocal se
 * coupe de même, par un choix : « aucun » — plus rien ne part, chez personne.
 */

import { foundryResource, normalizeOpenAiUrl, type AiConfig, type AiProvider } from "./ai-providers.ts";
import { localized, tk, type Lang } from "./i18n.ts";

export const VOICE_SERVICES = ["foundry", "openrouter", "mistral", "openai-compatible"] as const;
export type VoiceService = (typeof VOICE_SERVICES)[number];
export const isVoiceService = (v: unknown): v is VoiceService => typeof v === "string" && (VOICE_SERVICES as readonly string[]).includes(v);
/** Ce qui se choisit : un service, ou « aucun » — le mode vocal coupé, sans que rien ne parte ailleurs à la place. */
export const VOICE_OFF = "aucun";
export type VoiceChoice = VoiceService | typeof VOICE_OFF;
/**
 * Ce que demande un service. `stt` et `tts` : ses modèles de départ (vide : à saisir ; `tts` null : les voix ne
 * dépendent pas d'un modèle). `own` : il a son adresse et sa clé à lui. `lists` : il donne la liste de ses voix.
 */
export type VoiceServiceSpec = { stt: string; tts: string | null; own?: boolean; lists?: boolean };
export const VOICE_SERVICE_SPEC: Record<VoiceService, VoiceServiceSpec> = {
  // Le déploiement de transcription de départ est celui de l'hébergement (AI_STT_DEPLOYMENT), donné à `resolveVoiceConfig` :
  // celui écrit ici ne vaut que si l'hébergement n'en dit rien.
  foundry: { stt: "gpt-transcribe", tts: null },
  // Modèles de départ : Voxtral, de Mistral, qui a des voix dans les cinq langues de Pécule (catalogue relevé le 28/11/2026).
  openrouter: { stt: "mistralai/voxtral-mini-transcribe-3-0", tts: "mistralai/voxtral-mini-tts-3-0", lists: true },
  mistral: { stt: "voxtral-mini-transcribe-3", tts: "voxtral-mini-tts-3-0", lists: true },
  "openai-compatible": { stt: "", tts: "", own: true },
};

type Field = { label: string; hint: string };
export const VOICE_SERVICE_INFO: Record<VoiceService, { label: string; hint: string; stt: Field; tts: Field | null }> = {
  foundry: localized(
    {
      label: "Microsoft Foundry",
      hint: tk("La transcription et les voix Azure de ta ressource Foundry"),
      stt: localized({ label: tk("Déploiement de transcription"), hint: tk("Le nom du déploiement qui transcrit, dans ta ressource Azure.") }, "label", "hint"),
      tts: null,
    },
    "hint",
  ),
  openrouter: localized(
    {
      label: "OpenRouter",
      hint: tk("Transcription et voix de plusieurs éditeurs, avec ta clé OpenRouter"),
      stt: localized({ label: tk("Modèle de transcription"), hint: tk("Un modèle de transcription du catalogue d'OpenRouter.") }, "label", "hint"),
      tts: localized({ label: tk("Modèle de voix"), hint: tk("Un modèle de lecture du catalogue d'OpenRouter : ses voix sont proposées à chaque appareil.") }, "label", "hint"),
    },
    "hint",
  ),
  mistral: localized(
    {
      label: "Mistral",
      hint: tk("Les modèles Voxtral, avec ta clé Mistral"),
      stt: localized({ label: tk("Modèle de transcription"), hint: tk("Un modèle Voxtral de transcription.") }, "label", "hint"),
      tts: localized({ label: tk("Modèle de voix"), hint: tk("Un modèle Voxtral de lecture : ses voix sont proposées à chaque appareil.") }, "label", "hint"),
    },
    "hint",
  ),
  "openai-compatible": localized(
    {
      label: tk("Compatible OpenAI"),
      hint: tk("Un serveur de transcription et de voix installé chez toi : rien ne part chez un fournisseur"),
      stt: localized({ label: tk("Modèle de transcription"), hint: tk("Tel que ton serveur le nomme.") }, "label", "hint"),
      tts: localized({ label: tk("Modèle de voix"), hint: tk("Tel que ton serveur le nomme.") }, "label", "hint"),
    },
    "label", "hint",
  ),
};

/* ---------- Configuration ---------- */

type StoredService = { stt?: string; tts?: string; voices?: string[]; url?: string; key?: string };
/** Ce qui est gardé en base (`app_kv`, clé `voice:config`) : la clé d'un serveur de voix y est chiffrée. */
export type StoredVoiceConfig = { service?: string; services?: Partial<Record<VoiceService, StoredService>> };

/** Ce qui manque à un service pour écouter et parler (`cle` : absente, ou enregistrée mais illisible). */
export type VoiceMissing = "cle" | "ressource" | "adresse" | "modeles" | null;

export type VoiceSetup = {
  id: VoiceService;
  stt: string;
  /** Modèle de lecture ; vide pour Foundry, dont les voix ne dépendent pas d'un modèle. */
  tts: string;
  /** Voix saisies à la main (l'emportent sur la liste du service) ; vide : celles du service. */
  voices: string[];
  /** Adresse d'un serveur de voix (« compatible OpenAI ») ; null ailleurs. */
  url: string | null;
  key: string | null;
  /** La fiche d'« Intelligence artificielle » dont vient la clé ; null quand le service a la sienne. */
  keyFrom: AiProvider | null;
  /** Une clé propre au service est enregistrée mais ne se déchiffre plus. */
  keyUnreadable: boolean;
  /** Nom de la ressource Azure (Foundry) ; null ailleurs. */
  resource: string | null;
  missing: VoiceMissing;
  ready: boolean;
};

/**
 * `choice` : ce qui a été choisi — un service par son nom, ou « aucun » —, null tant que personne n'a choisi.
 * `active` : celui qui écoute et parle — le service choisi, même incomplet (le mode vocal est alors coupé : rien ne
 * part ailleurs à sa place) ; sans choix, la ressource Foundry si elle est prête ; personne après « aucun ».
 */
export type VoiceConfig = { choice: VoiceChoice | null; active: VoiceService | null; services: Record<VoiceService, VoiceSetup> };

const cleanList = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string").map((x) => x.trim()).filter(Boolean))].slice(0, 60) : []);
/** Voix saisies en une ligne, séparées par des virgules. */
export const parseVoices = (text: string): string[] => cleanList(text.split(/[,;\n]/));

/**
 * Configuration effective de la voix : ce qui est enregistré, complété par les clés des fiches d'« Intelligence
 * artificielle » (`ai`) et par le déploiement de transcription de l'hébergement (`host.stt` ; vide : l'hébergement
 * ne veut pas de la voix par Foundry, tant qu'un déploiement n'est pas saisi dans les réglages). `open` déchiffre une clé.
 */
export function resolveVoiceConfig(stored: StoredVoiceConfig, ai: AiConfig, host: { stt?: string }, open: (sealed: string) => string | null): VoiceConfig {
  const services = {} as Record<VoiceService, VoiceSetup>;
  for (const id of VOICE_SERVICES) {
    const spec = VOICE_SERVICE_SPEC[id];
    const s = stored.services?.[id] ?? {};
    const stt = s.stt?.trim() || (id === "foundry" && host.stt !== undefined ? host.stt.trim() : spec.stt);
    const tts = spec.tts === null ? "" : s.tts?.trim() || spec.tts;
    const voices = cleanList(s.voices);
    let key: string | null;
    let keyFrom: AiProvider | null = null;
    let url: string | null = null;
    let resource: string | null = null;
    let keyUnreadable = false;
    let missing: VoiceMissing = null;
    if (spec.own) {
      const own = s.key ? open(s.key) : null;
      key = own;
      keyUnreadable = Boolean(s.key) && own === null;
      url = normalizeOpenAiUrl(s.url);
      // Un serveur de voix local n'a pas de liste de voix à donner : il en faut au moins une, avec ses deux modèles.
      // Une clé enregistrée qui ne se lit plus manque : sans elle, la demande partirait sans clé vers un serveur qui en veut une.
      missing = !url ? "adresse" : keyUnreadable ? "cle" : !stt || !tts || !voices.length ? "modeles" : null;
    } else {
      keyFrom = id;
      const c = ai.connectors[id as AiProvider];
      key = c.key;
      if (id === "foundry") {
        resource = foundryResource(c.url);
        missing = !resource ? "ressource" : !key ? "cle" : !stt ? "modeles" : null;
      } else missing = !key ? "cle" : !stt || !tts ? "modeles" : null;
    }
    services[id] = { id, stt, tts, voices, url, key, keyFrom, keyUnreadable, resource, missing, ready: missing === null };
  }
  const choice: VoiceChoice | null = stored.service === VOICE_OFF ? VOICE_OFF : isVoiceService(stored.service) ? stored.service : null;
  // Sans choix : la ressource Foundry si elle est prête, comme avant qu'on puisse choisir. Jamais un autre service.
  const active = choice === VOICE_OFF ? null : (choice ?? (services.foundry.ready ? "foundry" : null));
  return { choice, active, services };
}

/**
 * Ce qu'un enregistrement doit vérifier avant d'écrire, d'après la configuration qu'il donnerait (`next`) : le
 * service qui écoutera et parlera, quand on le choisit ou qu'on le modifie — il doit être complet et réussir son
 * essai. null : rien à vérifier (un service en réserve s'enregistre tel quel ; couper le mode vocal n'essaie rien).
 */
export function voiceToCheck(next: VoiceConfig, change: { choice?: VoiceChoice; service?: VoiceService; edited: boolean }): VoiceSetup | null {
  const serving = next.active ? next.services[next.active] : null;
  if (!serving) return null;
  return change.choice !== undefined || (change.service === serving.id && change.edited) ? serving : null;
}

/** Ce que l'écran des réglages reçoit : jamais une clé. */
export type VoiceSetupStatus = Omit<VoiceSetup, "key"> & { keySet: boolean; active: boolean };
export type VoiceStatus = { choice: VoiceChoice | null; active: VoiceService | null; enabled: boolean; services: VoiceSetupStatus[] };

export function voiceStatusOf(config: VoiceConfig): VoiceStatus {
  return {
    choice: config.choice,
    active: config.active,
    enabled: config.active !== null && config.services[config.active].ready,
    services: VOICE_SERVICES.map((id) => {
      const { key, ...rest } = config.services[id];
      return { ...rest, keySet: Boolean(key), active: config.active === id };
    }),
  };
}

/* ---------- Voix ---------- */

/** Une voix proposée à un appareil : son identifiant chez le service, et ce qui s'affiche. */
export type VoiceOption = { id: string; label: string; hint?: string };

const LANG_CODES: Record<string, Lang> = { fr: "fr", en: "en", gb: "en", us: "en", uk: "en", au: "en", de: "de", it: "it", es: "es", mx: "es" };

/**
 * Langue d'une voix, devinée d'après son identifiant : les services la mettent en tête (« fr_marie_neutral »,
 * « fr-FR-Soleil:… ») ou en queue (« aura-2-agathe-fr »). null quand rien ne la dit (une voix qui parle toutes les langues).
 */
export function voiceLanguage(id: string): Lang | null {
  const parts = id.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  if (parts.length < 2) return null;
  return LANG_CODES[parts[0]] ?? LANG_CODES[parts.at(-1)!] ?? null;
}

/**
 * Les voix à proposer dans une langue : celles qui la parlent d'après leur identifiant ; à défaut, celles dont on ne
 * sait rien (elles parlent souvent toutes les langues) ; à défaut, toutes. Jamais plus de `max`.
 */
export function voicesForLang(ids: readonly string[], lang: Lang, max = 24): string[] {
  const own = ids.filter((v) => voiceLanguage(v) === lang);
  const any = ids.filter((v) => voiceLanguage(v) === null);
  return (own.length ? own : any.length ? any : [...ids]).slice(0, max);
}

/** La voix demandée si le service la propose, sinon la première : jamais une voix qu'il ne connaît pas. */
export const pickVoice = (offered: readonly string[], wanted?: string | null): string | null => (wanted && offered.includes(wanted) ? wanted : (offered[0] ?? null));

/** Extension d'un enregistrement, d'après le type que le navigateur annonce : c'est par elle qu'un service reconnaît le format. */
export function audioExtension(mime: string): string {
  const m = mime.toLowerCase();
  if (/webm/.test(m)) return "webm";
  if (/mp4|m4a|aac/.test(m)) return "mp4";
  if (/ogg|opus/.test(m)) return "ogg";
  if (/wav/.test(m)) return "wav";
  if (/mpeg|mp3/.test(m)) return "mp3";
  if (/flac/.test(m)) return "flac";
  return "webm";
}

/** Type d'un son rendu par un service, d'après ses premiers octets : un service ne l'annonce pas toujours. */
export function audioMime(bytes: Uint8Array): string {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WAVE") return "audio/wav";
  if (ascii(0, 4) === "OggS") return "audio/ogg";
  if (ascii(0, 4) === "fLaC") return "audio/flac";
  return "audio/mpeg";
}
