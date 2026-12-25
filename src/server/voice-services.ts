import { request } from "./ai-http.ts";
import { SPEECH_PRICES, TRANSCRIPTION_PRICES, speechCostUsd, transcriptionCost, type TranscriptionUsage } from "../lib/ai-usage.ts";
import { tk, type Lang } from "../lib/i18n.ts";
import { reason, saidInFrench, type Said } from "../lib/said.ts";
import { VOICES, speechSsml, voicesOf as azureVoices, type VoiceId } from "../lib/voice.ts";
import { audioExtension, audioMime, voiceLanguage, voicesForLang, type VoiceSetup } from "../lib/voice-services.ts";

/*
 * Les services vocaux, un par un : écouter (voix → texte), parler (texte → voix), et dire quelles voix ils ont.
 * Sans dépendance sur la base : le coût est rendu à l'appelant, qui le compte (`voice.ts`), et le tout s'essaie contre
 * un faux serveur (`voice-services.test.ts`).
 *
 * - Microsoft Foundry : la transcription d'un déploiement Azure OpenAI, les voix neuronales d'Azure Speech (la langue
 *   y est imposée par la voix : elle n'est jamais devinée d'après le texte).
 * - OpenRouter et un serveur « compatible OpenAI » : les deux API audio d'OpenAI — un formulaire avec le fichier pour
 *   écouter, une demande JSON qui rend le son pour parler.
 * - Mistral : le même formulaire pour écouter ; pour parler, une demande JSON qui rend le son en base64.
 * Chaque demande part par `request` (`ai-http.ts`) : aucune redirection suivie, connexion à l'adresse qui vient d'être
 * contrôlée, et un serveur de voix à soi ne se joint en clair que sur la machine ou le réseau local — la règle des
 * serveurs de modèles. Les adresses écrites ici (Azure, OpenRouter, Mistral) ne sont pas jugées sur là où leur nom
 * mène : derrière un point d'accès privé, une ressource Azure a une adresse privée.
 */

/**
 * Ce qui a manqué : l'écoute, la parole, ou la liste des voix. `status` : le code rendu par le service, s'il a répondu.
 * `detail` : ce qu'il a écrit, cité tel quel, ou ce que Pécule en dit (`Said`, traduit à l'écran).
 */
export class VoiceError extends Error {
  constructor(
    readonly what: "ecoute" | "parole" | "voix",
    readonly status: number | null,
    readonly detail: string | Said = "",
  ) {
    const text = saidInFrench(detail);
    super(`voix : ${what}${status ? ` (${status})` : ""}${text ? ` — ${text}` : ""}`);
  }
}

/** Où joindre un service à la place de son adresse : pour l'essayer contre un faux serveur. */
export type VoiceTarget = { base: string };

const BASES = { openrouter: "https://openrouter.ai/api/v1", mistral: "https://api.mistral.ai/v1" } as const;
const API_VERSION = "2025-03-01-preview";

function baseOf(s: VoiceSetup, at?: VoiceTarget): string {
  if (at) return at.base;
  if (s.id === "openrouter" || s.id === "mistral") return BASES[s.id];
  if (s.id === "openai-compatible" && s.url) return s.url;
  throw new VoiceError("voix", null, { texte: tk("aucune adresse") });
}

type Reply = { ok: boolean; status: number; retryAfter: number; body: Buffer };

/** Une demande à un service vocal : destination contrôlée, aucune redirection, délai borné. */
async function call(url: string, init: { method?: "GET" | "POST"; headers?: Record<string, string>; body?: Buffer | string }, timeoutMs: number, s: VoiceSetup, at?: VoiceTarget): Promise<Reply> {
  // Un faux serveur d'essai, comme un serveur de voix à soi, est sur la machine ou le réseau local.
  const res = await request(url, { ...init, rule: at || s.id === "openai-compatible" ? "locale" : "fixe", timeoutMs });
  return { ok: res.status >= 200 && res.status < 300, status: res.status, retryAfter: Number(res.headers["retry-after"]), body: res.body };
}

const json = <T>(body: Buffer): T => {
  try {
    return JSON.parse(body.toString("utf8")) as T;
  } catch {
    return {} as T;
  }
};

/** Une liste rendue par un service : une réponse qui n'en est pas une (page d'erreur, corps coupé) est un échec, pas une liste vide. */
function listed<T>(res: { status: number; body: Buffer }): T {
  try {
    const v = JSON.parse(res.body.toString("utf8")) as T;
    if (v && typeof v === "object") return v;
  } catch {
    // Ci-dessous.
  }
  throw new VoiceError("voix", res.status, { texte: tk("réponse illisible") });
}

const bearer = (s: VoiceSetup): Record<string, string> => (s.key ? { Authorization: `Bearer ${s.key}` } : {});

/** Ce qu'un service a répondu en erreur, en clair : son message s'il en donne un en JSON, jamais un corps quelconque. */
function detailOf(res: Reply): string {
  try {
    const v = JSON.parse(res.body.toString("utf8")) as { error?: unknown; message?: unknown; detail?: unknown };
    const o = Array.isArray(v) ? (v[0] as typeof v) : v;
    const e = o?.error;
    const m = typeof e === "string" ? e : e && typeof e === "object" ? (e as { message?: unknown }).message : (o?.message ?? o?.detail);
    return (typeof m === "string" ? m : m ? JSON.stringify(m) : "").slice(0, 300);
  } catch {
    return "";
  }
}

/* ---------- Écouter ---------- */

export type Heard = { text: string; model: string; usd: number; inputTokens: number; outputTokens: number };

type Transcript = { text?: string; usage?: (TranscriptionUsage & { cost?: unknown; seconds?: unknown; prompt_audio_seconds?: unknown }) | null };

/** Voix → texte, dans la langue donnée (imposée : jamais devinée). */
export async function listen(s: VoiceSetup, audio: Buffer, mime: string, lang: Lang, at?: VoiceTarget): Promise<Heard> {
  let res: Reply;
  try {
    // Le formulaire, écrit une fois : le fichier, la langue, et le modèle quand il ne se lit pas dans l'adresse.
    const f = new FormData();
    f.set("file", new Blob([new Uint8Array(audio)], { type: mime.split(";")[0] || "audio/webm" }), `question.${audioExtension(mime)}`);
    f.set("language", lang);
    if (s.id !== "foundry") f.set("model", s.stt);
    const written = new Response(f);
    const body = Buffer.from(await written.arrayBuffer());
    const type = { "Content-Type": written.headers.get("content-type") ?? "multipart/form-data" };
    const send = () =>
      s.id === "foundry"
        ? call(at ? `${at.base}/audio/transcriptions` : `https://${s.resource}.openai.azure.com/openai/deployments/${encodeURIComponent(s.stt)}/audio/transcriptions?api-version=${API_VERSION}`, { method: "POST", headers: { "api-key": s.key ?? "", ...type }, body }, 45_000, s, at)
        : call(`${baseOf(s, at)}/audio/transcriptions`, { method: "POST", headers: { ...bearer(s), ...type }, body }, s.id === "openai-compatible" ? 120_000 : 45_000, s, at);
    res = await send();
    // Quota atteint (15 demandes par minute sur un déploiement Foundry, mesuré le 11/11/2026) : une seconde tentative après une courte attente.
    if (res.status === 429) {
      const pause = Math.min(4000, Math.max(1000, res.retryAfter * 1000 || 2000));
      await new Promise((r) => setTimeout(r, pause));
      res = await send();
    }
  } catch (e) {
    if (e instanceof VoiceError) throw e;
    throw new VoiceError("ecoute", null, reason(e));
  }
  if (!res.ok) throw new VoiceError("ecoute", res.status, detailOf(res));
  const out = json<Transcript>(res.body);
  const text = typeof out.text === "string" ? out.text.trim() : "";
  const u = out.usage ?? null;
  // Coût : celui que rend le service (OpenRouter) ; sinon d'après son décompte, ou la durée ; rien pour un serveur à soi.
  const seconds = Number(u?.seconds ?? u?.prompt_audio_seconds);
  const counted = transcriptionCost(u, text);
  const usd =
    s.id === "openai-compatible"
      ? 0
      : typeof u?.cost === "number" && Number.isFinite(u.cost) && u.cost >= 0
        ? u.cost
        : s.id !== "foundry" && Number.isFinite(seconds) && seconds > 0
          ? (seconds / 60) * TRANSCRIPTION_PRICES.minute
          : counted.usd;
  return { text, model: s.stt, usd, inputTokens: counted.inputTokens, outputTokens: counted.outputTokens };
}

/* ---------- Parler ---------- */

export type Spoken = { audio: Buffer; mime: string; model: string; usd: number };

/** Formats que sait rendre un modèle de lecture d'OpenRouter ; ce que le navigateur sait lire d'abord. */
const formatOf = (formats: readonly string[] | undefined) => (!formats?.length || formats.includes("mp3") ? "mp3" : formats.includes("wav") ? "wav" : formats[0]);

/** Texte → voix. `voice` : une voix que le service propose (`voices`). */
export async function speak(s: VoiceSetup, text: string, voice: string, at?: VoiceTarget): Promise<Spoken> {
  // Lecture comptée au caractère, au tarif d'une voix neuronale : une estimation, sauf pour Foundry dont le tarif est connu.
  const estimate = (text.length * SPEECH_PRICES.neural) / 1_000_000;
  try {
    if (s.id === "foundry") {
      const v = VOICES.find((x) => x.id === voice);
      if (!v) throw new VoiceError("parole", null, { texte: tk("voix inconnue") });
      const res = await call(
        at ? `${at.base}/tts` : `https://${s.resource}.cognitiveservices.azure.com/tts/cognitiveservices/v1`,
        { method: "POST", headers: { "Ocp-Apim-Subscription-Key": s.key ?? "", "Content-Type": "application/ssml+xml", "X-Microsoft-OutputFormat": "audio-24khz-96kbitrate-mono-mp3", "User-Agent": "pecule" }, body: speechSsml(text, v.id as VoiceId) },
        60_000,
        s,
        at,
      );
      if (!res.ok) throw new VoiceError("parole", res.status, detailOf(res));
      return { audio: res.body, mime: "audio/mpeg", model: v.name, usd: speechCostUsd(v.name, text.length) };
    }
    const url = `${baseOf(s, at)}/audio/speech`;
    const headers = { ...bearer(s), "Content-Type": "application/json" };
    if (s.id === "mistral") {
      const res = await call(url, { method: "POST", headers, body: JSON.stringify({ model: s.tts, input: text, voice_id: voice, response_format: "wav" }) }, 60_000, s, at);
      if (!res.ok) throw new VoiceError("parole", res.status, detailOf(res));
      const out = json<{ audio_data?: unknown }>(res.body);
      if (typeof out.audio_data !== "string" || !out.audio_data) throw new VoiceError("parole", null, { texte: tk("aucun son rendu") });
      const audio = Buffer.from(out.audio_data, "base64");
      return { audio, mime: audioMime(audio), model: s.tts, usd: estimate };
    }
    const formats = s.id === "openrouter" ? (await openrouterSpeech(at).catch(() => [])).find((m) => m.id === s.tts)?.formats : undefined;
    const ask = (format: string) => call(url, { method: "POST", headers, body: JSON.stringify({ model: s.tts, input: text, voice, response_format: format }) }, s.id === "openai-compatible" ? 120_000 : 60_000, s, at);
    let res = await ask(formatOf(formats));
    // Un serveur qui ne rend pas de MP3 : le WAV, que tout navigateur lit aussi.
    if ((res.status === 400 || res.status === 422) && formatOf(formats) === "mp3") res = await ask("wav");
    if (!res.ok) throw new VoiceError("parole", res.status, detailOf(res));
    const audio = res.body;
    if (audio.length < 64) throw new VoiceError("parole", null, { texte: tk("aucun son rendu") });
    return { audio, mime: audioMime(audio), model: s.tts, usd: s.id === "openai-compatible" ? 0 : estimate };
  } catch (e) {
    if (e instanceof VoiceError) throw e;
    throw new VoiceError("parole", null, reason(e));
  }
}

/* ---------- Voix proposées ---------- */

const HOUR = 3600_000;
type Cached<T> = { at: number; value: T };

type SpeechModel = { id: string; voices: string[]; formats: string[] };
let orSpeech: Cached<SpeechModel[]> | null = null;
/** Modèles de lecture du catalogue public d'OpenRouter, avec leurs voix et les formats qu'ils rendent (gardé une heure). */
export async function openrouterSpeech(at?: VoiceTarget): Promise<SpeechModel[]> {
  if (!at && orSpeech && Date.now() - orSpeech.at < HOUR) return orSpeech.value;
  const res = await request(`${at?.base ?? BASES.openrouter}/audio/speech/models`, { rule: at ? "locale" : "fixe", timeoutMs: 15_000 });
  if (res.status !== 200) throw new VoiceError("voix", res.status);
  type Listed = { id?: string; output_modalities?: { type?: string; supported_parameters?: { voice?: { values?: unknown[] }; response_format?: { values?: unknown[] } } }[] };
  const body = listed<{ data?: Listed[] } | Listed[]>(res);
  const value = (Array.isArray(body) ? body : (body.data ?? []))
    .filter((m) => typeof m.id === "string")
    .map((m) => {
      const p = m.output_modalities?.find((o) => o.type === "speech")?.supported_parameters;
      const strings = (v: unknown[] | undefined) => (v ?? []).filter((x): x is string => typeof x === "string");
      return { id: m.id!, voices: strings(p?.voice?.values), formats: strings(p?.response_format?.values) };
    })
    // Un modèle qui ne rend que du son brut ne peut pas être lu par le navigateur tel quel.
    .filter((m) => !m.formats.length || m.formats.includes("mp3") || m.formats.includes("wav"));
  // Un catalogue vide n'est pas gardé : il serait resservi une heure, et personne n'aurait de voix.
  if (!at && value.length) orSpeech = { at: Date.now(), value };
  return value;
}

let orListen: Cached<string[]> | null = null;
/** Modèles de transcription du catalogue public d'OpenRouter (gardé une heure). */
export async function openrouterListen(at?: VoiceTarget): Promise<string[]> {
  if (!at && orListen && Date.now() - orListen.at < HOUR) return orListen.value;
  const res = await request(`${at?.base ?? BASES.openrouter}/models?output_modalities=transcription`, { rule: at ? "locale" : "fixe", timeoutMs: 15_000 });
  if (res.status !== 200) throw new VoiceError("voix", res.status);
  const body = listed<{ data?: { id?: string }[] }>(res);
  const value = (body.data ?? []).map((m) => m.id).filter((x): x is string => typeof x === "string");
  if (!at && value.length) orListen = { at: Date.now(), value };
  return value;
}

type MistralVoice = { id: string; label: string; languages: string[] };
const mistralCache = new Map<string, Cached<MistralVoice[]>>();
/** Voix que Mistral propose à cette clé : son identifiant (« fr_marie_neutral »), son nom, ses langues (gardé une heure). */
async function mistralVoices(s: VoiceSetup, at?: VoiceTarget): Promise<MistralVoice[]> {
  const cached = mistralCache.get(s.key ?? "");
  if (!at && cached && Date.now() - cached.at < HOUR) return cached.value;
  const res = await call(`${baseOf(s, at)}/audio/voices`, { headers: bearer(s) }, 15_000, s, at);
  if (!res.ok) throw new VoiceError("voix", res.status, detailOf(res));
  type Listed = { id?: unknown; slug?: unknown; name?: unknown; languages?: unknown };
  const body = listed<{ items?: Listed[]; data?: Listed[] } | Listed[]>(res);
  const items = Array.isArray(body) ? body : (body.items ?? body.data ?? []);
  const value = items
    .map((v) => ({ id: typeof v.slug === "string" && v.slug ? v.slug : typeof v.id === "string" ? v.id : "", label: typeof v.name === "string" ? v.name : "", languages: Array.isArray(v.languages) ? v.languages.filter((l): l is string => typeof l === "string") : [] }))
    .filter((v) => v.id);
  if (!at && value.length) {
    if (mistralCache.size > 8) mistralCache.clear();
    mistralCache.set(s.key ?? "", { at: Date.now(), value });
  }
  return value;
}

/** Voix de Mistral que sa documentation nomme, pour le cas où sa liste ne se lit pas. */
const MISTRAL_KNOWN = ["fr_marie_neutral", "gb_jane_neutral", "en_paul_neutral"];

/** Une voix à proposer : son identifiant chez le service, son nom, et ce qui la décrit (un texte à traduire, pour Azure). */
export type OfferedVoice = { id: string; label: string; hint?: string };

/**
 * Les voix à proposer dans une langue, la première étant celle prise d'office. Celles saisies à la main l'emportent ;
 * sinon celles du service. `first` : la voix de départ de l'hébergement (Foundry, en français).
 */
export async function voices(s: VoiceSetup, lang: Lang, first?: string | null, at?: VoiceTarget): Promise<OfferedVoice[]> {
  const plain = (ids: string[]) => voicesForLang(ids, lang).map((id) => ({ id, label: id }));
  if (s.id === "foundry") {
    const list = azureVoices(lang).map((v) => ({ id: v.id as string, label: v.label, hint: v.hint as string }));
    const start = list.findIndex((v) => v.id === first);
    return start > 0 ? [list[start], ...list.filter((_, i) => i !== start)] : list;
  }
  if (s.voices.length) return plain(s.voices);
  if (s.id === "openrouter") return plain((await openrouterSpeech(at).catch(() => [])).find((m) => m.id === s.tts)?.voices ?? []);
  if (s.id === "mistral") {
    const all = await mistralVoices(s, at).catch(() => [] as MistralVoice[]);
    if (!all.length) return plain(MISTRAL_KNOWN);
    // La langue d'une voix : celle que Mistral annonce, à défaut celle de son identifiant.
    const speaks = (v: MistralVoice) => (v.languages.length ? v.languages.some((l) => l.toLowerCase().startsWith(lang)) : voiceLanguage(v.id) === lang);
    const own = all.filter(speaks);
    return (own.length ? own : all).slice(0, 24).map((v) => ({ id: v.id, label: v.label || v.id }));
  }
  return [];
}
