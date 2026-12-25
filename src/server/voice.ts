import express, { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { env } from "./env.ts";
import { ActionError } from "./actions.ts";
import { requireAuth } from "./auth.ts";
import { aiEnabled, recordCost } from "./ai.ts";
import { assertAiBudget } from "./ai-cost.ts";
import { recordAlert } from "./journal.ts";
import { isDemo } from "./demo-context.ts";
import { isPhantom, speechText } from "../lib/voice.ts";
import { VOICE_OFF, pickVoice, type VoiceSetup } from "../lib/voice-services.ts";
import { activeVoice, voiceConfig } from "./voice-config.ts";
import { VoiceError, listen, speak, voices, type OfferedVoice } from "./voice-services.ts";
import { currentLang, t } from "../lib/i18n.ts";
import { said } from "../lib/said.ts";

/*
 * Mode vocal de l'assistant : voix → texte et texte → voix par le service vocal du foyer (`voice-config.ts` :
 * Microsoft Foundry, OpenRouter, Mistral ou un serveur compatible OpenAI ; réglé dans Réglages → Comptes et
 * connexions, bloc « Voix »). Le raisonnement reste celui de l'assistant, quel que soit son fournisseur : ici,
 * seulement la transcription de la question et la lecture de la réponse (`voice-services.ts`).
 * Rien n'est gardé : ni l'enregistrement, ni l'audio produit.
 *
 * La langue est toujours imposée, jamais devinée : celle de Pécule pour ce membre à l'écoute ; à la lecture, celle de
 * la voix — les voix proposées à un appareil sont celles de sa langue.
 */

const MAX_AUDIO = 8 * 1024 * 1024;

/** Le mode vocal est possible : un fournisseur d'IA répond, et un service vocal est prêt à écouter et à parler. */
export const voiceEnabled = () => aiEnabled() && activeVoice() !== null;

/** Le service vocal en service (les routes ont déjà vérifié voiceEnabled). */
function service(): VoiceSetup {
  const s = activeVoice();
  if (!s) throw new ActionError(503, t("Mode vocal non configuré"));
  return s;
}

/** Voix de départ de l'hébergement (AI_TTS_VOICE) : elle ne vaut que pour Foundry, en français. */
const hostVoice = () => (currentLang() === "fr" ? env.AI_TTS_VOICE : null);

/**
 * Voix proposées à ce membre, dans sa langue ; la première est celle prise d'office. Une liste qui ne se lit pas
 * (service injoignable) est vide : le mode vocal le dira au moment de parler.
 */
export async function offeredVoices(s: VoiceSetup): Promise<OfferedVoice[]> {
  const list = await voices(s, currentLang(), hostVoice()).catch(() => [] as OfferedVoice[]);
  return list.map((v) => ({ ...v, ...(v.hint ? { hint: t(v.hint) } : {}) }));
}

// Messages fixes : des alertes identiques se regroupent ; ce qui varie (code rendu, détail du service) va dans le détail.
const ALERTS = { ecoute: "La transcription a échoué", parole: "La lecture de la réponse a échoué", voix: "Le service vocal ne donne pas ses voix" } as const;

/**
 * Ce qui a manqué au service vocal, dit au membre dans sa langue ; l'alerte technique, elle, reste en français.
 * `quiet` : un essai lancé depuis les réglages — le suivi technique n'en garde rien, et c'est à l'écran que
 * l'administrateur lit ce que le service a répondu (son code, son message : un nom de modèle mal écrit, un port fermé).
 */
export function voiceFailure(e: unknown, quiet = false): ActionError {
  if (!(e instanceof VoiceError)) return new ActionError(502, t("Le mode vocal ne répond pas"));
  if (!quiet) void recordAlert("voix", ALERTS[e.what], e.message);
  const text =
    e.status === 401 || e.status === 403
      ? t("Le service vocal refuse la clé.")
      : e.what === "ecoute"
        ? t("La transcription est indisponible pour l'instant.")
        : e.what === "parole"
          ? t("La voix de l'assistant est indisponible pour l'instant.")
          : t("Le service vocal ne donne pas ses voix.");
  const detail = [e.status, said(e.detail)].filter(Boolean).join(" — ");
  return new ActionError(502, quiet && detail ? `${text} ${t("Détail : {detail}", { detail })}` : text);
}

/** Voix → texte, dans la langue de Pécule pour ce membre. */
export async function transcribe(audio: Buffer, mime: string, s: VoiceSetup = service(), feature = "voix : transcription", quiet = false): Promise<string> {
  const heard = await listen(s, audio, mime, currentLang()).catch((e: unknown) => {
    throw voiceFailure(e, quiet);
  });
  void recordCost(feature, heard.model, heard.usd, { input_tokens: heard.inputTokens, output_tokens: heard.outputTokens });
  // Sur un bruit ou un silence, la transcription invente parfois un générique de sous-titres : rien n'a été dit.
  return isPhantom(heard.text) ? "" : heard.text;
}

/** Texte → voix, par la voix demandée si le service la propose à ce membre, sinon par sa voix de départ. */
export async function say(text: string, wanted?: string | null, s: VoiceSetup = service(), feature = "voix : lecture", quiet = false): Promise<{ audio: Buffer; mime: string; voice: string }> {
  const offered = await offeredVoices(s);
  const voice = pickVoice(
    offered.map((v) => v.id),
    wanted,
  );
  if (!voice) throw new ActionError(503, t("Le service vocal ne donne pas ses voix."));
  const spoken = await speak(s, text, voice).catch((e: unknown) => {
    throw voiceFailure(e, quiet);
  });
  void recordCost(feature, spoken.model, spoken.usd);
  // La voix sous son nom (« Vivienne »), tel que l'appareil le montre.
  return { audio: spoken.audio, mime: spoken.mime, voice: offered.find((v) => v.id === voice)?.label ?? voice };
}

/**
 * Essai d'un service vocal, aller et retour : il dit une courte phrase, puis la réécoute. `heard` : ce qu'il a
 * compris — de quoi juger d'un coup la voix et la transcription.
 */
export async function testVoice(s: VoiceSetup): Promise<{ ok: boolean; error?: string; heard?: string; voice?: string; ms: number }> {
  const started = Date.now();
  try {
    const spoken = await say(t("Bonjour, ici Pécule : le mode vocal fonctionne."), null, s, "voix : essai", true);
    const heard = await transcribe(spoken.audio, spoken.mime, s, "voix : essai", true);
    return { ok: true, heard, voice: spoken.voice, ms: Date.now() - started };
  } catch (e) {
    return { ok: false, error: e instanceof ActionError ? e.message : t("Le mode vocal ne répond pas"), ms: Date.now() - started };
  }
}

/* ---------- Routes (sous /api, membre connecté) ---------- */

export const voiceApi = Router();

const limit = (prefix: string, max: number) =>
  rateLimit({
    windowMs: 60 * 60_000,
    limit: max,
    keyGenerator: (req) => `${prefix}${req.user?.id ?? 0}`,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    // Fonction : la langue n'est connue qu'au moment de la requête.
    message: () => ({ error: t("Trop d'échanges vocaux cette heure-ci.") }),
  });
const limiter = limit("v", 240);
// Une réponse est lue en plusieurs morceaux (phrase par phrase, au fil de son écriture).
const speakLimiter = limit("s", 1200);

// requireAuth route par route : ce routeur est monté sur /api avant les autres et ne doit rien intercepter d'autre.
/**
 * Ce que lit chaque appareil : le mode vocal est-il possible, par quel service, avec quelles voix dans la langue du
 * membre. `off` : il a été coupé exprès — rien n'est alors à régler, et l'assistant ne le rappelle pas.
 */
voiceApi.get("/voice/status", requireAuth, async (_req, res) => {
  const s = !isDemo() && aiEnabled() ? activeVoice() : null;
  if (!s) return res.json({ enabled: false, voices: [], ...(!isDemo() && voiceConfig().choice === VOICE_OFF ? { off: true } : {}) });
  const offered = await offeredVoices(s);
  res.json({ enabled: true, service: s.id, voices: offered, voice: offered[0]?.id ?? null });
});

voiceApi.post("/voice/transcribe", requireAuth, limiter, express.raw({ type: () => true, limit: MAX_AUDIO }), async (req, res) => {
  if (isDemo() || req.user?.demo) throw new ActionError(403, t("Indisponible en mode démo"));
  if (!voiceEnabled()) throw new ActionError(503, t("Mode vocal non configuré"));
  await assertAiBudget();
  if (!Buffer.isBuffer(req.body) || req.body.length < 1000) throw new ActionError(400, t("Enregistrement vide"));
  res.json({ text: await transcribe(req.body, req.get("content-type") ?? "audio/webm") });
});

voiceApi.post("/voice/speak", requireAuth, speakLimiter, express.json({ limit: "50kb" }), async (req, res) => {
  if (isDemo() || req.user?.demo) throw new ActionError(403, t("Indisponible en mode démo"));
  if (!voiceEnabled()) throw new ActionError(503, t("Mode vocal non configuré"));
  await assertAiBudget();
  const { text, voice } = z.object({ text: z.string().min(1).max(8000), voice: z.string().max(160).optional() }).parse(req.body);
  const spoken = speechText(text);
  if (!spoken) throw new ActionError(400, t("Rien à lire"));
  const out = await say(spoken, voice);
  res.status(200).set({ "Content-Type": out.mime, "Cache-Control": "no-store" });
  res.send(out.audio);
});
