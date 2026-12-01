import { env, sealingSecret } from "./env.ts";
import { aiConfig, loadAiConfig } from "./ai-config.ts";
import { exec, one } from "./db.ts";
import { runReal } from "./demo-context.ts";
import { createSealer } from "./secret.ts";
import { VOICE_SERVICE_SPEC, parseVoices, resolveVoiceConfig, type StoredVoiceConfig, type VoiceChoice, type VoiceConfig, type VoiceService, type VoiceSetup } from "../lib/voice-services.ts";
import { normalizeOpenAiUrl, type AiConnector } from "../lib/ai-providers.ts";

/*
 * Configuration de la voix : le service vocal choisi et, par service, ses modèles, ses voix et — pour un serveur de
 * voix à soi — son adresse et sa clé. Réglée depuis Réglages → Intelligence artificielle (bloc « Voix ») et gardée dans
 * `app_kv` (clé `voice:config`), la clé chiffrée. Les clés des autres services sont celles des fiches
 * d'« Intelligence artificielle » (`ai-config.ts`) ; AI_STT_DEPLOYMENT reste le déploiement de transcription de
 * départ de Foundry : tant que rien n'est enregistré, rien ne change.
 *
 * Toujours lue et écrite dans la vraie base, comme le fournisseur d'IA. Gardée en mémoire et relue au plus une fois
 * par minute en tâche de fond ; ce qui dépend du fournisseur d'IA est recalculé à chaque lecture.
 */

const KEY = "voice:config";
const REFRESH_MS = 60_000;
const sealer = createSealer(sealingSecret);
const host = { stt: env.AI_STT_DEPLOYMENT };

let stored: StoredVoiceConfig = {};
let loadedAt = 0;
let refreshing: Promise<void> | null = null;

// Une clé déchiffrée n'est pas redéchiffrée à chaque lecture de la configuration.
const opened = new Map<string, string | null>();
const open = (sealed: string): string | null => {
  if (!opened.has(sealed)) {
    if (opened.size > 20) opened.clear();
    opened.set(sealed, sealer.open(sealed));
  }
  return opened.get(sealed) ?? null;
};

const resolve = (from: StoredVoiceConfig) => resolveVoiceConfig(from, aiConfig(), host, open);

/** Relit la configuration en base (et celle du fournisseur d'IA, dont elle dépend). */
export async function loadVoiceConfig(): Promise<VoiceConfig> {
  await loadAiConfig();
  const row = await runReal(() => one<{ value: string }>("SELECT value FROM app_kv WHERE `key` = ?", [KEY]));
  let parsed: unknown = {};
  try {
    parsed = row ? JSON.parse(row.value) : {};
  } catch {
    parsed = {};
  }
  stored = parsed && typeof parsed === "object" ? (parsed as StoredVoiceConfig) : {};
  loadedAt = Date.now();
  return resolve(stored);
}

/** Configuration effective (en mémoire). Une lecture en base est lancée en tâche de fond si elle date. */
export function voiceConfig(): VoiceConfig {
  if (Date.now() - loadedAt > REFRESH_MS && !refreshing) {
    loadedAt = Date.now();
    refreshing = loadVoiceConfig()
      .then(() => undefined)
      .catch((e) => console.error("[voix] configuration illisible", e))
      .finally(() => {
        refreshing = null;
      });
  }
  return resolve(stored);
}

/** Le service vocal qui écoute et parle aujourd'hui ; null si aucun n'est prêt. */
export function activeVoice(): VoiceSetup | null {
  const c = voiceConfig();
  const s = c.active ? c.services[c.active] : null;
  return s?.ready ? s : null;
}

/** Une valeur absente garde celle en place ; une valeur vide retire ce qui était enregistré. `voices` : une ligne, séparée par des virgules. */
export type VoicePatch = { stt?: string; tts?: string; voices?: string; url?: string; key?: string };

function patched(service: VoiceService, patch: VoicePatch): StoredVoiceConfig {
  const c = { ...(stored.services?.[service] ?? {}) };
  const spec = VOICE_SERVICE_SPEC[service];
  const text = (field: "stt" | "tts", value: string | undefined) => {
    if (value === undefined) return;
    if (value.trim()) c[field] = value.trim();
    else delete c[field];
  };
  text("stt", patch.stt);
  if (spec.tts !== null) text("tts", patch.tts);
  if (patch.voices !== undefined) {
    const voices = parseVoices(patch.voices);
    if (voices.length) c.voices = voices;
    else delete c.voices;
  }
  if (spec.own) {
    if (patch.url !== undefined) {
      const url = normalizeOpenAiUrl(patch.url);
      if (url) c.url = url;
      else delete c.url;
    }
    if (patch.key !== undefined) {
      if (patch.key.trim()) c.key = sealer.seal(patch.key.trim());
      else delete c.key;
    }
  }
  return { ...stored, services: { ...stored.services, [service]: c } };
}

/** Ce que deviendrait un service avec ces valeurs, sans rien enregistrer (pour l'essayer d'abord). */
export async function previewVoice(service: VoiceService, patch: VoicePatch): Promise<VoiceSetup> {
  await loadVoiceConfig();
  return resolve(patched(service, patch)).services[service];
}

async function write(next: StoredVoiceConfig): Promise<VoiceConfig> {
  await runReal(() => exec("INSERT INTO app_kv (`key`, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [KEY, JSON.stringify(next)]));
  return loadVoiceConfig();
}

/** Enregistre les modèles, les voix, l'adresse ou la clé d'un service (la clé est chiffrée). */
export async function saveVoice(service: VoiceService, patch: VoicePatch): Promise<VoiceConfig> {
  await loadVoiceConfig();
  return write(patched(service, patch));
}

/** Choisit le service vocal, par son nom — ou « aucun » : le mode vocal est coupé. */
export async function setVoiceChoice(choice: VoiceChoice): Promise<VoiceConfig> {
  await loadVoiceConfig();
  return write({ ...stored, service: choice });
}

/**
 * La configuration telle qu'elle serait avec ce choix et ces valeurs, sans rien enregistrer : pour savoir quel
 * service écouterait et parlerait, et l'essayer d'abord.
 */
export async function previewVoiceConfig(change: { choice?: VoiceChoice; service?: VoiceService; patch?: VoicePatch }): Promise<VoiceConfig> {
  await loadVoiceConfig();
  const withPatch = change.service ? patched(change.service, change.patch ?? {}) : stored;
  return resolve(change.choice ? { ...withPatch, service: change.choice } : withPatch);
}

/**
 * Le service vocal en service tel qu'il serait si cette fiche d'« Intelligence artificielle » changeait, quand il
 * tient d'elle sa clé (ou sa ressource) ; null s'il n'en dépend pas, ou si aucun service n'écoute ni ne parle.
 */
export async function voiceAfter(connector: AiConnector): Promise<{ now: VoiceSetup; next: VoiceSetup } | null> {
  const config = await loadVoiceConfig();
  const now = config.active ? config.services[config.active] : null;
  if (!now || now.keyFrom !== connector.provider) return null;
  const ai = aiConfig();
  return { now, next: resolveVoiceConfig(stored, { ...ai, connectors: { ...ai.connectors, [connector.provider]: connector } }, host, open).services[now.id] };
}
