import Anthropic from "@anthropic-ai/sdk";
import { AI_PROVIDER_SPEC, LOCAL_SERVERS, OLLAMA_CONTEXT, connectorBase, servedLocally, type AiConnector, type AiModelChoice, type LocalServer, type LocalServerKind } from "../lib/ai-providers.ts";
import { usageModel } from "../lib/ai-usage.ts";
import { tk } from "../lib/i18n.ts";
import { SaidError, saidInFrench, type Said } from "../lib/said.ts";
import { type WireBlock, type WireEvent, type WireParams, type WireReader, type WireReply, WireError, roughInput, roughTokens, schemaOf } from "../lib/ai-wire.ts";
import { chatDropOnce, chatHeal, chatReader, chatRequest, chatTooLong } from "../lib/ai-wire-chat.ts";
import { ollamaHeal, ollamaNoTools, ollamaReader, ollamaRequest, ollamaTooLong } from "../lib/ai-wire-ollama.ts";
import { responsesHeal, responsesReader, responsesRequest } from "../lib/ai-wire-responses.ts";
import { HttpError, HttpRefused, HttpTimeout, jsonOnce, jsonStream, type Destination } from "./ai-http.ts";
import { pdfTextIsolated } from "./pdf-text.ts";
import { opaquePng } from "./png.ts";

/*
 * Client des fournisseurs qui ne parlent pas l'API Messages de Claude : OpenAI (API Responses), OpenRouter et les
 * services « compatibles OpenAI » (Chat Completions), Ollama (son API). Il se présente au reste de Pécule comme le
 * client de Claude — mêmes demandes, mêmes réponses, mêmes erreurs — et traduit dans les deux sens
 * (`src/lib/ai-wire*.ts`). Aucune dépendance sur la base : il s'essaie contre un faux serveur (`ai-wires.test.ts`).
 *
 * Ce qu'il fait de plus que traduire :
 * - toute demande part en flux, même quand l'appelant attend la réponse d'un bloc : un modèle local peut mettre des
 *   minutes à répondre, et seul un flux dit qu'il travaille encore ;
 * - un réglage facultatif que le modèle refuse (effort, plafond, schéma strict…) est retiré et la demande rejouée ;
 *   le retrait n'est retenu pour ce modèle (le temps que le serveur tourne) que si la demande est alors passée ;
 * - une réponse qui ne ressemble pas à celle du service (une page web, une autre API), ou qui s'arrête avant sa fin,
 *   est une erreur : jamais une réponse vide tenue pour bonne ;
 * - un PDF est donné par son texte à qui ne sait pas le lire tel quel (Ollama, les services compatibles) ;
 * - une image PNG à fond transparent part aplatie sur du blanc : un serveur de modèles la verrait noire, et le modèle
 *   inventerait ce qu'il n'y lit pas (`src/server/png.ts`) ;
 * - ce qui tient au réglage plutôt qu'à une panne — fenêtre de contexte trop petite, modèle sans outils, PDF sans
 *   texte — remonte en `AiNotice` : un message que le membre lit, dans sa langue.
 */

/** Ce que Pécule utilise d'une réponse en flux, quel que soit le fournisseur. */
export type AiStream = {
  on(event: "text" | "thinking", listener: (delta: string) => void): AiStream;
  abort(): void;
  finalMessage(): Promise<Anthropic.Message>;
  readonly currentMessage: Anthropic.Message | undefined;
};
type CallOptions = { signal?: AbortSignal };
/** Ce que Pécule utilise d'un client d'IA, quel que soit le fournisseur. */
export type AiClient = {
  messages: {
    create(params: Anthropic.MessageCreateParamsNonStreaming, options?: CallOptions): Promise<Anthropic.Message>;
    stream(params: Anthropic.MessageStreamParams, options?: CallOptions): AiStream;
  };
};

/** Ce qui tient au réglage de l'IA, à dire au membre tel quel : `key` est un texte à traduire, `vars` ses variables. */
export class AiNotice extends Error {
  constructor(
    readonly key: string,
    readonly vars: Record<string, string | number> = {},
  ) {
    super(key);
  }
}

export type WireTiming = { maxRetries: number; firstByteMs: number; idleMs: number };
/** Délais d'un service en ligne, et d'un serveur de modèles local (il charge le modèle, puis lit la demande, parfois longuement). */
export const WIRE_TIMING: Record<"ligne" | "locale", WireTiming> = {
  ligne: { maxRetries: 2, firstByteMs: 120_000, idleMs: 300_000 },
  locale: { maxRetries: 1, firstByteMs: 15 * 60_000, idleMs: 10 * 60_000 },
};
export const timingOf = (c: Pick<AiConnector, "provider">): WireTiming => WIRE_TIMING[AI_PROVIDER_SPEC[c.provider].address === "locale" ? "locale" : "ligne"];

/** Texte d'un PDF donné à un modèle qui ne lit pas les PDF, au plus (une quarantaine de pages). */
const MAX_PDF_TEXT = 120_000;

type Kit = {
  url: string;
  headers: Record<string, string>;
  rule: Destination;
  /** Le fournisseur lit un PDF joint tel quel ; sinon c'est son texte qui part. */
  pdf: boolean;
  request(params: WireParams, dropped: ReadonlySet<string>): Record<string, unknown>;
  reader(model: string, json: boolean): WireReader;
  heal(message: string, sent: Record<string, unknown>): string | null;
  /** Ce retrait ne vaut que pour la demande refusée : il n'est pas retenu pour le modèle. */
  once?(message: string, drop: string): boolean;
  /** Un refus qui tient au réglage, à dire au membre ; null sinon. */
  notice(message: string, c: AiConnector): AiNotice | null;
  /** Le service annonce ses refus au milieu d'une réponse commencée en « 200 » (LM Studio) : ils se lisent comme les autres. */
  midStream?: boolean;
};

const TOO_LONG = tk("La demande ne tient pas dans la fenêtre de contexte réglée pour Ollama ({n} jetons) : augmente-la dans Réglages → Intelligence artificielle, ou pose une question plus courte.");
const TOO_LONG_SERVER = tk("La demande ne tient pas dans la fenêtre de contexte avec laquelle le serveur de modèles a chargé « {modele} » : recharge-le avec une fenêtre plus grande ({conseil} jetons au moins pour l'assistant, dont les consignes et les outils en prennent près de {n} à eux seuls), ou pose une question plus courte.");
const NO_TOOLS = tk("Le modèle « {modele} » ne sait pas appeler d'outils : l'assistant en a besoin pour lire tes comptes. Choisis un modèle qui porte la mention « outils ».");
const NO_TEXT = tk("Ce PDF n'a pas de texte à lire (un scan, sans doute), et le modèle choisi ne lit pas les PDF tels quels : dépose-le en photo, ou confie l'IA à un fournisseur qui lit les PDF.");
const UNEXPECTED = tk("Cette adresse ne répond pas comme le service attendu : vérifie-la.");

/** La règle de destination d'un fournisseur : son adresse est écrite dans le code, ou saisie — locale, ou publique. */
export const ruleOf = (c: Pick<AiConnector, "provider">): Destination => {
  const address = AI_PROVIDER_SPEC[c.provider].address;
  return address === "locale" ? "locale" : address === "fixe" ? "fixe" : "publique";
};

/** Où joindre un fournisseur à la place de son adresse : pour l'essayer contre un faux serveur. */
export type WireTarget = { base: string; rule: Destination };

function kitOf(c: AiConnector, at?: WireTarget): Kit {
  const spec = AI_PROVIDER_SPEC[c.provider];
  const base = at?.base ?? connectorBase(c);
  if (!base) throw new SaidError(tk("IA non configurée : aucune adresse pour ce fournisseur"));
  const headers: Record<string, string> = c.key ? { Authorization: `Bearer ${c.key}` } : {};
  const rule: Destination = at?.rule ?? ruleOf(c);
  if (spec.wire === "responses") {
    return {
      url: `${base}/responses`,
      headers,
      rule,
      pdf: true,
      request: (p, d) => responsesRequest(p, d as ReadonlySet<never>),
      reader: (model, json) => responsesReader(model, { json }),
      heal: responsesHeal,
      notice: () => null,
    };
  }
  if (spec.wire === "ollama") {
    return {
      url: `${base}/api/chat`,
      headers,
      rule,
      pdf: false,
      request: (p, d) => ollamaRequest(p, { context: c.context }, d as ReadonlySet<never>),
      reader: (model, json) => ollamaReader(model, { json }),
      heal: ollamaHeal,
      notice: (message, k) => (ollamaNoTools(message) ? new AiNotice(NO_TOOLS, { modele: k.model }) : ollamaTooLong(message) ? new AiNotice(TOO_LONG, { n: k.context ?? 0 }) : null),
    };
  }
  // Un service compatible : un serveur de modèles de la machine ou du réseau local a son dialecte, un service en
  // ligne garde le plus petit dénominateur commun.
  const dialect = c.provider === "openrouter" || c.provider === "mistral" || c.provider === "gemini" ? c.provider : servedLocally(c) ? "local" : "generic";
  return {
    url: `${base}/chat/completions`,
    headers,
    rule,
    pdf: dialect === "openrouter",
    request: (p, d) => chatRequest(p, dialect, d as ReadonlySet<never>),
    reader: (model, json) => chatReader(model, { dialect, json }),
    heal: chatHeal,
    once: chatDropOnce,
    // Un serveur de modèles local charge chaque modèle avec une fenêtre qui se règle chez lui, pas ici : le message
    // dit où. Un service en ligne garde son propre message : le membre n'y recharge rien.
    notice: (message, k) => (dialect === "local" && chatTooLong(message) ? new AiNotice(TOO_LONG_SERVER, { modele: k.model, n: OLLAMA_CONTEXT.assistant, conseil: OLLAMA_CONTEXT.advised }) : null),
    midStream: dialect === "local",
  };
}

/**
 * Les images PNG à fond transparent de la demande, aplaties sur du blanc ; la demande telle quelle s'il n'y en a pas.
 * Les autres images, et un PNG que Pécule ne sait pas récrire, partent sans changement. Une image à la fois : la
 * mémoire prise est celle d'une seule.
 */
export async function opaqueImages(params: WireParams): Promise<WireParams> {
  let changed = false;
  const messages: WireParams["messages"] = [];
  for (const m of params.messages) {
    if (!Array.isArray(m.content) || !m.content.some((b) => b.type === "image" && b.source.media_type === "image/png")) {
      messages.push(m);
      continue;
    }
    const content: WireBlock[] = [];
    for (const b of m.content) {
      const png = b.type === "image" && b.source.media_type === "image/png" ? await opaquePng(Buffer.from(b.source.data, "base64")) : null;
      if (png && b.type === "image") {
        changed = true;
        content.push({ ...b, source: { ...b.source, data: png.toString("base64") } });
      } else content.push(b);
    }
    messages.push({ ...m, content });
  }
  return changed ? { ...params, messages } : params;
}

/** Les PDF de la demande, remplacés par leur texte : pour un modèle qui ne les lit pas tels quels. */
async function pdfAsText(params: WireParams): Promise<WireParams> {
  const has = (m: WireParams["messages"][number]) => Array.isArray(m.content) && m.content.some((b) => b.type === "document");
  if (!params.messages.some(has)) return params;
  const messages = await Promise.all(
    params.messages.map(async (m) => {
      if (!has(m)) return m;
      const content = await Promise.all(
        (m.content as WireBlock[]).map(async (b): Promise<WireBlock> => {
          if (b.type !== "document") return b;
          const read = b.source.media_type === "application/pdf" ? await pdfTextIsolated(Buffer.from(b.source.data, "base64")).catch(() => null) : null;
          const text = read?.text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim() ?? "";
          if (text.length < 80) throw new AiNotice(NO_TEXT);
          return { type: "text", text: `Document PDF${read?.totalPages ? ` (${read.totalPages} pages)` : ""}, texte extrait :\n\n${text.slice(0, MAX_PDF_TEXT)}` };
        }),
      );
      return { ...m, content };
    }),
  );
  return { ...params, messages };
}

/**
 * Message d'erreur d'un fournisseur, tiré du corps de sa réponse (chacun a sa forme). Un corps qui n'est pas du JSON
 * n'est pas recopié : une adresse du réseau local qui n'est pas un serveur de modèles ne se lit pas par ses erreurs.
 */
function errorMessage(body: string): string {
  let v: unknown;
  try {
    v = JSON.parse(body);
  } catch {
    return "";
  }
  // Gemini rend son erreur dans une liste.
  if (Array.isArray(v)) v = v[0];
  /** Un détail rendu en objet (Mistral : la liste des champs refusés) est gardé écrit, pour qu'on sache lequel. */
  const written = (x: unknown) => (typeof x === "string" ? x : x && typeof x === "object" ? JSON.stringify(x) : "").slice(0, 700);
  const o = v as { error?: unknown; message?: unknown; detail?: unknown } | null;
  const e = o?.error;
  if (typeof e === "string") return e;
  if (e && typeof e === "object") {
    const x = e as { message?: unknown; metadata?: { raw?: unknown } | null };
    // OpenRouter : le message du fournisseur d'origine est dans « metadata.raw ».
    const raw = typeof x.metadata?.raw === "string" ? x.metadata.raw : "";
    return [typeof x.message === "string" ? x.message : "", raw].filter(Boolean).join(" — ").slice(0, 700) || JSON.stringify(e).slice(0, 500);
  }
  return written(o?.message) || written(o?.detail);
}

/** Une erreur du fournisseur : son message, cité tel quel, ou ce que Pécule en dit (`said`, que l'écran traduit). */
function apiError(status: number, message: string | Said): Error {
  const text = saidInFrench(message);
  const e = Anthropic.APIError.generate(status, { message: text }, text, new Headers());
  return typeof message === "string" ? e : Object.assign(e, { said: message });
}
const NO_DETAIL: Said = { texte: tk("réponse sans explication") };

/** L'erreur d'une demande, sous la forme de celles du client de Claude : le reste de Pécule n'en connaît pas d'autres. */
function translate(e: unknown): Error {
  if (e instanceof AiNotice || e instanceof Anthropic.APIError) return e;
  if (e instanceof HttpError) return apiError(e.status, errorMessage(e.body) || (e.said ?? NO_DETAIL));
  if (e instanceof WireError) return apiError(e.status ?? 502, e.message || NO_DETAIL);
  if (e instanceof HttpTimeout) return new Anthropic.APIConnectionTimeoutError();
  if (e instanceof HttpRefused) return new Anthropic.APIConnectionError({ message: e.message, cause: e });
  return new Anthropic.APIConnectionError({ message: e instanceof Error ? e.message : "connexion impossible", cause: e instanceof Error ? e : undefined });
}

const retryable = (e: Error) => (e instanceof Anthropic.APIError && typeof e.status === "number" ? e.status === 408 || e.status === 409 || e.status === 429 || e.status >= 500 : e instanceof Anthropic.APIConnectionError && !(e instanceof Anthropic.APIConnectionTimeoutError) && !(e.cause instanceof HttpRefused));

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });

/** Client d'un fournisseur traduit. `timing` : ses délais et ses reprises (ceux de son genre par défaut). */
export function wireClient(c: AiConnector, timing: WireTiming = timingOf(c), at?: WireTarget): AiClient {
  const kit = kitOf(c, at);
  /** Ce que chaque modèle a refusé, retiré de ses demandes suivantes. */
  const refused = new Map<string, Set<string>>();

  function stream(raw: Anthropic.MessageStreamParams | Anthropic.MessageCreateParamsNonStreaming, options?: CallOptions): AiStream {
    const params = raw as unknown as WireParams;
    const listeners = { text: [] as ((d: string) => void)[], thinking: [] as ((d: string) => void)[] };
    const controller = new AbortController();
    const signal = options?.signal ? AbortSignal.any([controller.signal, options.signal]) : controller.signal;
    let reader: WireReader | null = null;
    let emitted = false;
    const emit = (e: WireEvent) => {
      emitted = true;
      if ("text" in e) for (const l of listeners.text) l(e.text);
      else for (const l of listeners.thinking) l(e.thinking);
    };
    /** Décompte et libellé du modèle : ce que le fournisseur n'a pas compté est estimé, plutôt que compté pour rien. */
    const settle = (reply: WireReply, done: boolean): WireReply => {
      const u = reply.usage;
      if (!u.input_tokens && !u.cache_read_input_tokens && !u.cache_creation_input_tokens) u.input_tokens = roughInput(params);
      if (done && !u.output_tokens) u.output_tokens = roughTokens(reply.content.reduce((n, b) => n + (b.type === "text" ? b.text.length : b.type === "tool_use" ? JSON.stringify(b.input).length : 0), 0));
      u.label = usageModel(c.provider, c.model, servedLocally(c));
      return reply;
    };

    const run = async (): Promise<Anthropic.Message> => {
      const known = refused.get(params.model) ?? new Set<string>();
      // Ce que cette demande a retiré en plus : retenu pour la suite seulement si elle passe alors — sauf ce qui ne
      // tenait qu'à elle (`once`).
      const dropped = new Set(known);
      const own = new Set<string>();
      let retries = 0;
      try {
        const prepared = await opaqueImages(kit.pdf ? params : await pdfAsText(params));
        for (;;) {
          const body = kit.request(prepared, dropped);
          reader = kit.reader(params.model, schemaOf(params) !== null);
          try {
            for await (const chunk of jsonStream(kit.url, { headers: kit.headers, body, signal, rule: kit.rule, firstByteMs: timing.firstByteMs, idleMs: timing.idleMs })) {
              for (const e of reader.push(chunk)) emit(e);
            }
            const state = reader.state();
            if (state === "vide") throw new AiNotice(UNEXPECTED);
            if (state === "coupee") throw new Anthropic.APIConnectionError({ message: "réponse interrompue avant sa fin" });
            const lasting = new Set([...dropped].filter((d) => !own.has(d)));
            if (lasting.size > known.size) refused.set(params.model, lasting);
            return settle(reader.reply(), true) as unknown as Anthropic.Message;
          } catch (cause) {
            if (signal.aborted) throw new Anthropic.APIUserAbortError();
            const e = translate(cause);
            // Rien n'a encore été montré au membre : la demande peut repartir, corrigée ou telle quelle.
            if (!emitted && e instanceof Anthropic.APIError && (e.status === 400 || e.status === 422)) {
              const drop = kit.heal(e.message, body);
              if (drop && !dropped.has(drop)) {
                dropped.add(drop);
                if (kit.once?.(e.message, drop)) own.add(drop);
                continue;
              }
            }
            // Un refus : un code d'erreur du service, ou — chez un serveur qui les annonce ainsi — une erreur dite au
            // milieu d'une réponse commencée en « 200 » : LM Studio dit de cette façon qu'une demande ne tient pas
            // dans sa fenêtre (relevé le 01/12/2026). Ailleurs, une erreur dans le flux reste une panne, reprise.
            const refused = (kit.midStream === true && cause instanceof WireError) || (e instanceof Anthropic.APIError && typeof e.status === "number" && e.status < 500);
            const notice = refused && e instanceof Anthropic.APIError ? kit.notice(e.message, c) : null;
            if (notice) throw notice;
            if (!emitted && retries < timing.maxRetries && retryable(e)) {
              await wait(500 * 4 ** retries++, signal);
              if (signal.aborted) throw new Anthropic.APIUserAbortError();
              continue;
            }
            throw e;
          }
        }
      } catch (e) {
        throw translate(e);
      }
    };

    // Lancée au tour suivant : l'appelant a le temps de poser ses écouteurs, comme avec le client de Claude.
    const done = Promise.resolve().then(run);
    done.catch(() => undefined);
    const self: AiStream = {
      on(event, listener) {
        listeners[event].push(listener);
        return self;
      },
      abort: () => controller.abort(),
      finalMessage: () => done,
      get currentMessage() {
        return reader ? (settle(reader.reply(), false) as unknown as Anthropic.Message) : undefined;
      },
    };
    return self;
  }

  return { messages: { create: (params, options) => stream(params, options).finalMessage(), stream } };
}

/* ---------- Modèles d'un service ---------- */

/** `remote_host`, `remote_model` : un modèle « cloud » d'Ollama, que le serveur local relaie vers ollama.com (d'après sa documentation). */
type Listed = { models?: { name?: string; size?: number; capabilities?: string[]; details?: { parameter_size?: string }; remote_host?: string; remote_model?: string }[]; data?: OpenListed[] };
type OpenListed = {
  id?: string;
  name?: string;
  context_length?: number;
  architecture?: { input_modalities?: string[] } | null;
  supported_parameters?: string[];
  pricing?: { prompt?: string; completion?: string } | null;
  /** Mistral : ce que sait faire le modèle, et sa fenêtre de contexte. */
  capabilities?: { completion_chat?: boolean; function_calling?: boolean; vision?: boolean } | null;
  max_context_length?: number;
  /** vLLM : la fenêtre de contexte avec laquelle le modèle est servi. */
  max_model_len?: number;
  /** llama.cpp : la fenêtre avec laquelle le modèle est chargé (pas celle qu'il pourrait avoir), et sa taille. */
  meta?: { n_ctx?: number; size?: number } | null;
};
/** Un modèle de LM Studio, tel que le rend son API à lui (« /api/v1/models », relevé le 01/12/2026 sur la 0.4.29). */
type LmStudioModel = {
  type?: string;
  key?: string;
  size_bytes?: number;
  params_string?: string | null;
  loaded_instances?: { id?: string; config?: { context_length?: number } | null }[] | null;
  capabilities?: { vision?: boolean; trained_for_tool_use?: boolean } | null;
};

/**
 * Les modèles d'un LM Studio, par son API à lui : elle dit ce que l'API d'OpenAI tait — lesquels conversent, s'ils
 * lisent les images, et la fenêtre avec laquelle un modèle est chargé. `base` : l'adresse de base du service
 * (« …/v1 »). null si le service n'est pas un LM Studio, ou ne répond pas.
 */
async function lmStudioModels(base: string, o: { headers: Record<string, string>; rule: Destination; timeoutMs: number }): Promise<LmStudioModel[] | null> {
  if (!/\/v1$/.test(base)) return null;
  const got = (await jsonOnce(`${base.slice(0, -3)}/api/v1/models`, { headers: o.headers, rule: o.rule, firstByteMs: o.timeoutMs, idleMs: o.timeoutMs, signal: AbortSignal.timeout(o.timeoutMs * 2) }).catch(() => null)) as { models?: unknown } | null;
  const models = Array.isArray(got?.models) ? (got.models as LmStudioModel[]) : null;
  return models && models.every((m) => m && typeof m === "object" && typeof m.key === "string" && typeof m.type === "string") ? models : null;
}

/**
 * Ce que LM Studio dit d'un modèle, sous la forme que l'écran attend ; `chat` : il converse (ce n'est pas un modèle
 * d'indexation). `instance` : le chargement dont on veut la fenêtre ; null : le modèle n'est pas chargé sous ce nom.
 */
function lmStudioTraits(m: LmStudioModel, instance: NonNullable<LmStudioModel["loaded_instances"]>[number] | null): { chat: boolean; traits: Omit<AiModelChoice, "id"> } {
  const context = instance?.config?.context_length;
  return {
    chat: m.type === "llm",
    traits: {
      // « Entraîné pour les outils » : sans cela, LM Studio fait quand même appeler des outils au modèle, à sa façon —
      // rien n'est donc affirmé d'un modèle qui ne l'est pas.
      ...(m.capabilities?.trained_for_tool_use === true ? { tools: true } : {}),
      ...(typeof m.capabilities?.vision === "boolean" ? { vision: m.capabilities.vision } : {}),
      ...(typeof m.size_bytes === "number" && m.size_bytes > 0 ? { size: m.size_bytes } : {}),
      ...(m.params_string ? { note: m.params_string } : {}),
      // La fenêtre du chargement, quand le modèle est chargé : celle qu'il pourrait avoir n'est pas celle qu'il a.
      ...(typeof context === "number" && context > 0 ? { context } : {}),
    },
  };
}

/** Modèles d'un catalogue qui ne servent pas à converser : indexation, images, voix, modération. */
const NOT_CHAT = /embed|imagen|veo|tts|speech|transcri|whisper|moderation|ocr|image-|-image|aqa|live|voxtral/i;

const perMillion = (v: unknown): number | null => {
  const n = typeof v === "string" || typeof v === "number" ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 1e9) / 1000 : null;
};

/**
 * Les modèles qu'un service propose, avec ce qu'il dit de chacun (outils, images, taille, tarif) : ceux installés
 * dans un Ollama, le catalogue d'OpenRouter, la liste d'un service compatible. Vide pour un fournisseur qui n'en
 * donne pas. `timeoutMs` : on n'attend pas une liste comme une réponse.
 */
export async function listModels(c: AiConnector, timeoutMs = 15_000, at?: WireTarget): Promise<AiModelChoice[]> {
  const spec = AI_PROVIDER_SPEC[c.provider];
  const base = at?.base ?? connectorBase(c);
  if (!spec.lists || !base) return [];
  const ollama = spec.wire === "ollama";
  let listed: Listed;
  try {
    listed = ((await jsonOnce(`${base}${ollama ? "/api/tags" : "/models"}`, {
      headers: c.key ? { Authorization: `Bearer ${c.key}` } : {},
      rule: at?.rule ?? ruleOf(c),
      firstByteMs: timeoutMs,
      idleMs: timeoutMs,
      signal: AbortSignal.timeout(timeoutMs * 2),
    })) ?? {}) as Listed;
  } catch (e) {
    throw translate(e);
  }
  if (ollama) {
    return (listed.models ?? [])
      .filter((m) => typeof m.name === "string" && m.name)
      .map((m) => {
        // Un Ollama ancien ne dit pas ce que sait faire un modèle : on ne l'invente pas.
        const caps = Array.isArray(m.capabilities) ? m.capabilities : null;
        return {
          id: m.name!,
          ...(caps ? { tools: caps.includes("tools"), vision: caps.includes("vision") } : {}),
          ...(typeof m.size === "number" ? { size: m.size } : {}),
          ...(m.details?.parameter_size ? { note: m.details.parameter_size } : {}),
          ...(m.remote_host || m.remote_model ? { remote: true } : {}),
        };
      })
      .filter((m) => !/embed/i.test(m.id))
      .sort((a, b) => a.id.localeCompare(b.id));
  }
  // Mistral et Gemini donnent tout leur catalogue : seuls les modèles qui conversent sont proposés.
  const named = c.provider === "mistral" || c.provider === "gemini";
  // Un serveur de modèles local qui se trouve être un LM Studio : son API à lui complète la liste.
  // (Un délai court : un autre serveur compatible répond « introuvable » aussitôt, et la liste ne l'attend pas.)
  const studio = c.provider === "openai-compatible" && servedLocally(c) ? await lmStudioModels(base, { headers: c.key ? { Authorization: `Bearer ${c.key}` } : {}, rule: at?.rule ?? ruleOf(c), timeoutMs: Math.min(timeoutMs, 1_500) }) : null;
  const known = new Map<string, ReturnType<typeof lmStudioTraits>>();
  for (const m of studio ?? []) {
    // Un modèle chargé sous un autre nom (« --identifier ») est listé sous ce nom-là, avec la fenêtre de ce chargement.
    for (const i of m.loaded_instances ?? []) if (typeof i?.id === "string") known.set(i.id, lmStudioTraits(m, i));
    if (!known.has(m.key!)) known.set(m.key!, lmStudioTraits(m, null));
  }
  const seen = new Set<string>();
  return (Array.isArray(listed.data) ? listed.data : [])
    .filter((m) => typeof m.id === "string" && m.id)
    // Un service compatible sert parfois aussi un modèle d'indexation (LM Studio en fournit un d'office) : il ne converse pas.
    .filter((m) => c.provider !== "openai-compatible" || (known.get(m.id!)?.chat ?? !/embed/i.test(m.id!)))
    // Gemini nomme ses modèles « models/… » dans sa liste, et sans ce début dans ses demandes.
    .map((m) => ({ ...m, id: c.provider === "gemini" ? m.id!.replace(/^models\//, "") : m.id! }))
    .filter((m) => !named || (m.capabilities?.completion_chat !== false && !NOT_CHAT.test(m.id)))
    .filter((m) => !seen.has(m.id) && seen.add(m.id))
    .slice(0, 1000)
    .map((m) => {
      const input = perMillion(m.pricing?.prompt);
      const output = perMillion(m.pricing?.completion);
      // La fenêtre que le service donne au modèle : celle du chargement d'abord, quand un serveur de modèles la dit.
      const context = [m.meta?.n_ctx, m.max_model_len, m.context_length, m.max_context_length].find((n) => typeof n === "number" && n > 0) ?? null;
      const size = typeof m.meta?.size === "number" && m.meta.size > 0 ? m.meta.size : null;
      const tools = Array.isArray(m.supported_parameters) ? m.supported_parameters.includes("tools") : typeof m.capabilities?.function_calling === "boolean" ? m.capabilities.function_calling : null;
      const vision = Array.isArray(m.architecture?.input_modalities) ? m.architecture.input_modalities.includes("image") : typeof m.capabilities?.vision === "boolean" ? m.capabilities.vision : null;
      return {
        id: m.id,
        ...(typeof m.name === "string" && m.name !== m.id ? { name: m.name } : {}),
        ...(tools !== null ? { tools } : {}),
        ...(vision !== null ? { vision } : {}),
        ...(size !== null ? { size } : {}),
        ...(context !== null ? { context } : {}),
        ...(input !== null && output !== null ? { price: { input, output } } : {}),
        ...known.get(m.id)?.traits,
      };
    });
}

/* ---------- Serveurs de modèles de la machine ---------- */

/**
 * Les serveurs de modèles qui répondent sur la machine où Pécule tourne (`host` : « localhost », ou le nom de la
 * machine vue d'un conteneur), parmi ceux qu'il sait reconnaître (`LOCAL_SERVERS`). Chacun est interrogé à son port
 * habituel, par la question qui lui est propre — une adresse écrite ici, jamais saisie —, et n'est retenu que si sa
 * réponse a la forme attendue : un autre programme qui écouterait au même port ne passe pas pour lui. Rien n'est
 * réglé : c'est une proposition, que l'administrateur accepte ou non.
 */
export async function findLocalServers(host: string, servers: readonly LocalServerKind[] = LOCAL_SERVERS, timeoutMs = 1_500): Promise<LocalServer[]> {
  const ask = (url: string) => jsonOnce(url, { rule: "locale", firstByteMs: timeoutMs, idleMs: timeoutMs, signal: AbortSignal.timeout(timeoutMs * 2) }).catch(() => null);
  const probe = async (s: LocalServerKind): Promise<LocalServer | null> => {
    const origin = `http://${host}:${s.port}`;
    const server = { id: s.id, provider: s.provider, name: s.name, url: `${origin}${s.path}` };
    if (s.id === "ollama") {
      const tags = (await ask(`${origin}/api/tags`)) as { models?: unknown } | null;
      if (!Array.isArray(tags?.models)) return null;
      // Prêts sur la machine : ni un modèle d'indexation, ni un modèle qu'Ollama ne fait que relayer en ligne.
      const local = (tags.models as { name?: unknown; remote_host?: unknown; remote_model?: unknown }[]).filter((m) => typeof m?.name === "string" && m.name && !/embed/i.test(m.name) && !m.remote_host && !m.remote_model);
      return { ...server, models: local.length };
    }
    const models = await lmStudioModels(server.url, { headers: {}, rule: "locale", timeoutMs });
    return models ? { ...server, models: models.filter((m) => m.type === "llm").length } : null;
  };
  // Chaque question a son délai, résolution du nom comprise (elle n'en a pas d'elle-même) : un nom qui ne répond
  // pas ne retient pas l'écran.
  const late = () => new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs * 2 + 250).unref());
  const found = await Promise.all(servers.map((s) => Promise.race([probe(s).catch(() => null), late()])));
  return found.filter((f): f is LocalServer => f !== null);
}

/** Ce que le service dit du modèle choisi ; null s'il ne le connaît pas ou ne donne pas de liste. */
export async function modelTraits(c: AiConnector): Promise<AiModelChoice | null> {
  const models = await listModels(c, 8_000).catch(() => []);
  const wanted = c.model.toLowerCase();
  return models.find((m) => m.id.toLowerCase() === wanted) ?? models.find((m) => m.id.toLowerCase() === `${wanted}:latest`) ?? null;
}
