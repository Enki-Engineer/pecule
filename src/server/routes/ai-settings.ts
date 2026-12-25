import { Router, type NextFunction, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { ActionError } from "../actions.ts";
import { activeConnector, loadAiConfig, previewConnector, saveConnector, setActiveProvider, type ConnectorPatch } from "../ai-config.ts";
import { connectorError, missingFor, testConnector } from "../ai.ts";
import { saidOf } from "../../lib/said.ts";
import { HttpRefused, destination } from "../ai-http.ts";
import { findLocalServers, listModels } from "../ai-wires.ts";
import { requireAdmin } from "../auth.ts";
import { isDemo } from "../demo-context.ts";
import { env } from "../env.ts";
import { installKind } from "../install.ts";
import { logAudit } from "../journal.ts";
import { AI_PROVIDERS, AI_PROVIDER_SPEC, OLLAMA_CONTEXT, OLLAMA_PORT, aiStatusOf, normalizeAiUrl, seeksLocalServers, type AiProvider } from "../../lib/ai-providers.ts";
import { t } from "../../lib/i18n.ts";
import { VOICE_OFF, VOICE_SERVICES, VOICE_SERVICE_INFO, voiceStatusOf, voiceToCheck, type VoiceService, type VoiceSetup } from "../../lib/voice-services.ts";
import { testVoice } from "../voice.ts";
import { loadVoiceConfig, previewVoice, previewVoiceConfig, saveVoice, setVoiceChoice, voiceAfter, type VoicePatch } from "../voice-config.ts";
import { openrouterListen, openrouterSpeech } from "../voice-services.ts";

/*
 * Réglages → Intelligence artificielle → Intelligence artificielle : choisir qui répond à Pécule, avec son adresse, son modèle et sa clé.
 * Sous /api, pour un membre connecté dans son navigateur ou le jeton d'administration ; interdit en démo
 * (BLOCKED, demo.ts). Une clé n'est jamais renvoyée, ni journalisée : ces routes sont hors de l'audit
 * automatique (qui garde le corps des demandes) et tracent elles-mêmes ce qui a changé.
 */
export const aiSettingsApi = Router();

function member(req: Request, res: Response, next: NextFunction) {
  // Jamais depuis une session de démo : ces réglages vivent dans la vraie base.
  if (isDemo() || req.user?.demo) return res.status(403).json({ error: t("Indisponible en mode démo") });
  if (req.user?.via !== "session" && req.user?.via !== "api") return res.status(403).json({ error: t("Réservé à un membre connecté") });
  next();
}

const limiter = rateLimit({
  windowMs: 60 * 60_000,
  limit: 40,
  keyGenerator: (req) => `ia${req.user?.id ?? 0}`,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  // Fonction : la langue n'est connue qu'au moment de la requête.
  message: () => ({ error: t("Trop de modifications ou d'essais cette heure-ci.") }),
});

const fields = {
  provider: z.enum(AI_PROVIDERS),
  /** Absente = inchangée ; vide = retirer celle des réglages. */
  key: z.string().max(500).optional(),
  url: z.string().trim().max(300).optional(),
  model: z.string().trim().max(120).optional(),
  /** Fenêtre de contexte d'Ollama, en jetons ; null = celle de départ. */
  context: z.number().int().min(OLLAMA_CONTEXT.min).max(OLLAMA_CONTEXT.max).nullable().optional(),
};

/**
 * Une adresse saisie doit être utilisable ; vide = la retirer. Un fournisseur en ligne : https, vers un nom de domaine
 * public. Un serveur de modèles (Ollama, service compatible) : https, ou http vers la machine ou le réseau local —
 * et le nom doit mener quelque part depuis ici.
 */
async function checkUrl(provider: AiProvider, url: string | undefined) {
  const kind = AI_PROVIDER_SPEC[provider].address;
  if (!url || kind === "fixe") return;
  const bad = kind === "locale" ? t("Adresse inutilisable : il faut une adresse en https, ou en http vers la machine ou le réseau local.") : t("Adresse inutilisable : il faut une adresse https vers un nom de domaine public.");
  const normalized = normalizeAiUrl(provider, url);
  if (!normalized) throw new ActionError(400, bad);
  const target = new URL(normalized);
  // Un nom sans point (« ma-ressource ») n'a pas été résolu jusqu'ici pour un fournisseur en ligne : rien ne change pour lui.
  if (kind === "publique" && !target.hostname.includes(".")) return;
  try {
    await destination(target, kind === "locale" ? "locale" : "publique");
  } catch (e) {
    if (!(e instanceof HttpRefused)) throw e;
    // Un serveur de modèles : le refus dit pourquoi (en clair hors du réseau local, nom qui ne mène nulle part — avec
    // Docker, « localhost » et le nom de la machine ne sont pas ceux que voit Pécule).
    throw new ActionError(400, kind === "locale" ? saidOf(e) : bad);
  }
}

/** Le nom de la machine où Pécule tourne, vu de lui : dans un conteneur, « localhost » est le conteneur lui-même. */
const localHost = () => (installKind() === "docker" ? "host.docker.internal" : "localhost");
/** Où un Ollama installé sur la même machine se joint. */
const ollamaUrl = () => `http://${localHost()}:${OLLAMA_PORT}`;

const status = async () => ({ ...aiStatusOf(await loadAiConfig()), ollamaUrl: ollamaUrl() });

aiSettingsApi.get("/ai/config", member, async (_req, res) => {
  res.json(await status());
});

/**
 * Les serveurs de modèles qui répondent sur la machine où Pécule tourne (Ollama, LM Studio), pour proposer leur fiche
 * toute prête à l'administrateur. Rien n'est réglé ici, et rien n'est cherché par un Pécule installé sans Docker à
 * une adresse publique (`seeksLocalServers` : chez un hébergeur mutualisé, « localhost » se partage avec d'autres).
 */
aiSettingsApi.get("/ai/local", member, requireAdmin, async (_req, res) => {
  res.json({ found: seeksLocalServers(installKind(), env.APP_URL) ? await findLocalServers(localHost()) : [] });
});

/** Essaie un fournisseur avec les valeurs saisies (pas encore enregistrées), sinon tel qu'il est configuré. */
/** Une clé déjà enregistrée ne part jamais vers une adresse nouvelle : changer l'adresse demande de ressaisir la clé. */
async function sameAddressOrNewKey(provider: AiProvider, patch: ConnectorPatch) {
  if (patch.url === undefined || !patch.url.trim() || patch.key?.trim()) return;
  const [now, next] = await Promise.all([previewConnector(provider, {}), previewConnector(provider, { url: patch.url })]);
  if (now.url !== next.url && (now.key || now.keyUnreadable)) throw new ActionError(400, t("Changer l'adresse du fournisseur demande de ressaisir sa clé."));
}

/**
 * Les modèles que propose un service (ceux installés dans un Ollama, le catalogue d'OpenRouter, la liste d'un service
 * compatible), avec les valeurs saisies ou telles qu'elles sont enregistrées. Une liste vide n'est pas une erreur.
 */
aiSettingsApi.post("/ai/models", member, requireAdmin, limiter, async (req, res) => {
  const { provider, ...patch } = z.object(fields).parse(req.body);
  await checkUrl(provider, patch.url);
  await sameAddressOrNewKey(provider, patch);
  const connector = await previewConnector(provider, patch);
  try {
    res.json({ models: await listModels(connector) });
  } catch (e) {
    throw new ActionError(502, connectorError(connector, e));
  }
});

aiSettingsApi.post("/ai/test", member, requireAdmin, limiter, async (req, res) => {
  const { provider, ...patch } = z.object(fields).parse(req.body);
  await checkUrl(provider, patch.url);
  await sameAddressOrNewKey(provider, patch);
  res.json(await testConnector(await previewConnector(provider, patch)));
});

/**
 * Enregistre un fournisseur et, avec `activate`, le choisit. Le fournisseur qui répond (ou qui va répondre)
 * est essayé d'abord : rien n'est enregistré si l'essai échoue, pour ne jamais couper l'assistant par une
 * faute de frappe. Un fournisseur en réserve s'enregistre tel quel.
 */
aiSettingsApi.put("/ai/config", member, requireAdmin, limiter, async (req, res) => {
  const { provider, activate, ...patch } = z.object({ ...fields, activate: z.boolean().optional() }).parse(req.body);
  await checkUrl(provider, patch.url);
  await sameAddressOrNewKey(provider, patch);
  await loadAiConfig();
  const live = activate || activeConnector().provider === provider;
  if (live) {
    const next = await previewConnector(provider, patch);
    const missing = missingFor(next);
    if (missing) throw new ActionError(400, missing);
    const test = await testConnector(next);
    if (!test.ok) throw new ActionError(400, t("Rien n'a été changé, l'essai a échoué. {erreur}", { erreur: String(test.error) }));
  }
  // Le service vocal tient peut-être sa clé de cette fiche : il est essayé avec les nouvelles valeurs. Son échec
  // n'empêche rien — l'assistant passe d'abord — mais il se dit tout de suite, plutôt qu'au prochain mot dit au micro.
  // Seulement s'il répondait jusque-là : une ressource qui n'a jamais su transcrire ne s'en plaint pas à chaque clé.
  let voiceNote: string | undefined;
  if (patch.key !== undefined || patch.url !== undefined) {
    const voice = await voiceAfter(await previewConnector(provider, patch));
    const failed = voice ? (voiceMissing(voice.next) ?? (await testVoice(voice.next).then((r) => (r.ok ? null : String(r.error))))) : null;
    if (voice && failed && !voiceMissing(voice.now) && (await testVoice(voice.now)).ok) voiceNote = t("Enregistré, mais le mode vocal ne répond plus avec ces valeurs. {erreur}", { erreur: failed });
  }
  const changed = (Object.keys(patch) as (keyof ConnectorPatch)[]).filter((k) => patch[k] !== undefined);
  if (changed.length) await saveConnector(provider, patch);
  if (activate) await setActiveProvider(provider);
  void logAudit("PUT /api/ai/config", provider, {
    ...(patch.url !== undefined ? { adresse: patch.url || "retirée" } : {}),
    ...(patch.model !== undefined ? { modele: patch.model || "par défaut" } : {}),
    ...(patch.context !== undefined ? { contexte: patch.context ?? "par défaut" } : {}),
    ...(patch.key !== undefined ? { cle: patch.key.trim() ? "remplacée" : "retirée" } : {}),
    ...(activate ? { choisi: true } : {}),
  });
  res.json({ ...(await status()), ...(voiceNote ? { voiceNote } : {}) });
});

/* ---------- Voix : qui écoute et qui parle dans le mode vocal ---------- */

const voiceFields = {
  service: z.enum(VOICE_SERVICES),
  /** Absente = inchangée ; vide = revenir à la valeur de départ. */
  stt: z.string().trim().max(160).optional(),
  tts: z.string().trim().max(160).optional(),
  /** Voix saisies à la main, séparées par des virgules. */
  voices: z.string().max(2000).optional(),
  url: z.string().trim().max(300).optional(),
  key: z.string().max(500).optional(),
};

const voiceStatus = async () => ({ ...voiceStatusOf(await loadVoiceConfig()), provider: (await loadAiConfig()).provider });

/** Ce qui manque à un service vocal pour écouter et parler, en clair. */
function voiceMissing(s: VoiceSetup): string | null {
  if (s.missing === "cle" && !s.keyFrom) return t("La clé enregistrée pour le serveur de voix n'est plus lisible : ressaisis-la, ou retire-la.");
  if (s.missing === "cle") return t("Il manque la clé : elle se saisit dans la fiche « {nom} » d'« Intelligence artificielle ».", { nom: VOICE_SERVICE_INFO[s.id].label });
  if (s.missing === "ressource") return t("Il manque la ressource Microsoft Foundry : son nom et sa clé se saisissent dans « Intelligence artificielle ».");
  if (s.missing === "adresse") return t("Il manque l'adresse du serveur de voix.");
  if (s.missing === "modeles") return t("Il manque le modèle de transcription, le modèle de voix, ou une voix.");
  return null;
}

/** L'adresse d'un serveur de voix suit la règle des serveurs de modèles ; une clé déjà enregistrée ne part pas vers une adresse nouvelle. */
async function checkVoice(service: VoiceService, patch: VoicePatch) {
  if (service !== "openai-compatible" || !patch.url) return;
  await checkUrl("openai-compatible", patch.url);
  // Clé ressaisie, ou retirée dans le même geste : aucune clé d'avant ne part vers la nouvelle adresse.
  if (patch.key !== undefined) return;
  const [now, next] = await Promise.all([previewVoice(service, {}), previewVoice(service, { url: patch.url })]);
  if (now.url !== next.url && (now.key || now.keyUnreadable)) throw new ActionError(400, t("Changer l'adresse du serveur de voix demande de ressaisir sa clé."));
}

aiSettingsApi.get("/ai/voice", member, async (_req, res) => {
  res.json(await voiceStatus());
});

/** Modèles de transcription et de lecture qu'un service propose (le catalogue public d'OpenRouter) ; vide ailleurs. */
aiSettingsApi.get("/ai/voice/catalogue", member, requireAdmin, async (req, res) => {
  const service = z.enum(VOICE_SERVICES).parse(req.query.service);
  if (service !== "openrouter") return res.json({ stt: [], tts: [] });
  const [stt, tts] = await Promise.all([openrouterListen().catch(() => []), openrouterSpeech().catch(() => [])]);
  res.json({ stt, tts: tts.map((m) => m.id) });
});

/** Essaie un service vocal, aller et retour, avec les valeurs saisies (pas encore enregistrées). */
aiSettingsApi.post("/ai/voice/test", member, requireAdmin, limiter, async (req, res) => {
  const { service, ...patch } = z.object(voiceFields).parse(req.body);
  await checkVoice(service, patch);
  const setup = await previewVoice(service, patch);
  const missing = voiceMissing(setup);
  res.json(missing ? { ok: false, error: missing, ms: 0 } : await testVoice(setup));
});

/**
 * Enregistre un service vocal et, avec `choice`, dit lequel écoute et parle — ou « aucun » : le mode vocal est
 * coupé. Comme pour le fournisseur d'IA, celui qui servira est essayé d'abord (`voiceToCheck`) : rien n'est
 * enregistré s'il lui manque un réglage ou si l'essai échoue — le mode vocal ne se coupe pas sur une faute de
 * frappe, seulement par son geste. Un service en réserve s'enregistre tel quel.
 */
aiSettingsApi.put("/ai/voice", member, requireAdmin, limiter, async (req, res) => {
  const { service, choice, ...patch } = z.object({ ...voiceFields, service: z.enum(VOICE_SERVICES).optional(), choice: z.enum([...VOICE_SERVICES, VOICE_OFF]).optional() }).parse(req.body);
  const changed = (Object.keys(patch) as (keyof VoicePatch)[]).filter((k) => patch[k] !== undefined);
  if (service) await checkVoice(service, patch);
  const serving = voiceToCheck(await previewVoiceConfig({ choice, service, patch }), { choice, service, edited: changed.length > 0 });
  if (serving) {
    const missing = voiceMissing(serving);
    if (missing) throw new ActionError(400, missing);
    const test = await testVoice(serving);
    if (!test.ok) throw new ActionError(400, t("Rien n'a été changé, l'essai a échoué. {erreur}", { erreur: String(test.error) }));
  }
  if (service && changed.length) await saveVoice(service, patch);
  if (choice) await setVoiceChoice(choice);
  void logAudit("PUT /api/ai/voice", service ?? choice ?? "", {
    ...(choice ? { choisi: choice } : {}),
    ...(patch.stt !== undefined ? { transcription: patch.stt || "par défaut" } : {}),
    ...(patch.tts !== undefined ? { lecture: patch.tts || "par défaut" } : {}),
    ...(patch.voices !== undefined ? { voix: patch.voices || "celles du service" } : {}),
    ...(patch.url !== undefined ? { adresse: patch.url || "retirée" } : {}),
    ...(patch.key !== undefined ? { cle: patch.key.trim() ? "remplacée" : "retirée" } : {}),
  });
  res.json(await voiceStatus());
});

