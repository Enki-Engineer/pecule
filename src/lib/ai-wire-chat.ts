/*
 * API « Chat Completions » : celle d'OpenRouter, de Mistral, de Gemini et de presque tous les services qui se disent
 * « compatibles OpenAI » (LM Studio, Groq, vLLM, llama.cpp…). Pur : la demande à envoyer, et le lecteur de la réponse
 * en flux.
 *
 * Chacun la parle à sa façon (`dialect`) :
 * - « openrouter » : ce qu'OpenRouter ajoute et documente — un PDF joint tel quel (il le fait lire au modèle, ou le
 *   convertit), l'effort de raisonnement, le raisonnement à lui rendre au tour suivant (`reasoning_details`), les
 *   points de cache de Claude, le coût exact de chaque appel (`usage.cost`) ;
 * - « mistral » : l'effort se dit `reasoning_effort`, le décompte arrive de lui-même en fin de flux, la réflexion est
 *   rendue dans le contenu (un morceau « thinking ») et se redonne au tour suivant, le résultat d'un outil porte le
 *   nom de l'outil, et l'identifiant d'un appel fait neuf lettres ou chiffres ;
 * - « gemini » : l'effort se dit `reasoning_effort`, et chaque appel d'outil porte une signature de réflexion
 *   (`extra_content.google.thought_signature`) que Gemini exige de retrouver telle quelle au tour suivant ;
 * - « generic » : le plus petit dénominateur commun. Rien que ce que tout serveur comprend ; un service strict
 *   refuse un champ qu'il ne connaît pas ;
 * - « local » : un serveur de modèles de la machine ou du réseau local (LM Studio, llama.cpp, vLLM chez soi —
 *   `servedLocally`, `src/lib/ai-providers.ts`). Comme « generic », avec une chose en plus pour une lecture de
 *   document (réponse à schéma) et pour l'essai du fournisseur (`withoutThinking`) : la réflexion est coupée, des
 *   deux façons qu'ont ces serveurs de l'entendre — `reasoning_effort` à « none » (llama.cpp) et
 *   `chat_template_kwargs.enable_thinking` à faux (llama.cpp, vLLM). Mesuré le 30/11/2026 sur llama.cpp avec
 *   Qwen 3.5 : une réponse de cinq mots demandait de deux à cinq minutes de réflexion (111 secondes à un essai ; 302
 *   à un autre, coupée à son plafond sans avoir répondu), contre une seconde sans elle. Un service en ligne joint
 *   par la même fiche reste « generic » : rien ne change dans ce qu'il reçoit.
 * Ce qu'un service refuse quand même se retire à la volée (`chatHeal`, appliqué par `src/server/ai-wires.ts`).
 */

import {
  type ReplyParts,
  type WireBlock,
  type WireEvent,
  type WireParams,
  type WireReader,
  type WireStop,
  WireError,
  blocksOf,
  buildReply,
  carried,
  carrier,
  dataUrl,
  effortOf,
  emptyUsage,
  isStrictSchema,
  resultText,
  schemaOf,
  schemaPrompt,
  systemText,
  thinkSplitter,
  toolId,
  toolInput,
  usageFrom,
  withoutThinking,
} from "./ai-wire.ts";

export type ChatDialect = "openrouter" | "mistral" | "gemini" | "generic" | "local";

/**
 * Ce qui a été retiré d'une demande parce que le service l'a refusé : le plafond de la réponse (« max »), le décompte
 * en fin de flux (« usage »), l'effort (« reasoning »), le réglage du gabarit de conversation (« template »), le
 * schéma imposé (« schema », puis tout format : « format »), les points de cache (« cache »).
 */
export type ChatDrop = "max" | "usage" | "reasoning" | "template" | "schema" | "format" | "cache";

/** Sortie réservée au moins : un modèle qui raisonne compte sa réflexion dans ce plafond, et rendrait sinon une réponse vide. */
const MIN_OUTPUT = 16_000;

/**
 * Signature que Gemini accepte à la place de la sienne, pour un appel d'outil qu'il n'a pas écrit lui-même (une
 * conversation commencée chez un autre fournisseur) : sa documentation la donne pour cela. Sans elle, il refuse le tour.
 */
export const GEMINI_NO_SIGNATURE = "skip_thought_signature_validator";

/**
 * Ce qu'un tour de l'assistant garde pour son fournisseur (`carrier`) : le raisonnement d'OpenRouter (`details`), ce
 * qui accompagnait chaque appel d'outil (`extra`, par identifiant : la signature de Gemini), la réflexion de Mistral
 * (`think`). `from` : qui l'a rendu — il n'est redonné qu'à lui.
 */
type Kept = { from: ChatDialect; details?: unknown[]; extra?: Record<string, unknown>; think?: string };

/** Ce que ce bloc gardait pour ce fournisseur ; null s'il n'y a rien pour lui (ou si c'est celui d'un autre). */
function keptFor(b: WireBlock, dialect: ChatDialect): Kept | null {
  const k = carried<Kept | unknown[]>(b, "chat");
  if (!k) return null;
  // Avant que les fournisseurs se distinguent, seul OpenRouter gardait quelque chose : la liste de son raisonnement.
  const kept: Kept = Array.isArray(k) ? { from: "openrouter", details: k } : k;
  return kept.from === dialect ? kept : null;
}

/**
 * Identifiant d'appel d'outil au format de Mistral : neuf lettres ou chiffres. Un identifiant venu d'ailleurs (une
 * conversation commencée chez un autre fournisseur) y est ramené, toujours de la même façon : l'appel et son résultat
 * gardent le même.
 */
export function mistralId(id: string): string {
  if (/^[a-zA-Z0-9]{9}$/.test(id)) return id;
  let a = 0x811c9dc5;
  let b = 0x9e3779b9;
  for (let i = 0; i < id.length; i++) {
    a = Math.imul(a ^ id.charCodeAt(i), 0x01000193);
    b = Math.imul(b + id.charCodeAt(i), 0x85ebca6b) ^ (b >>> 13);
  }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`.padEnd(9, "0").slice(0, 9);
}

type Part = { type: "text"; text: string; cache_control?: unknown } | { type: "image_url"; image_url: { url: string } } | { type: "file"; file: { filename: string; file_data: string } };
type Chunked = { type: "thinking"; thinking: { type: "text"; text: string }[] } | { type: "text"; text: string };
type Call = { id: string; type: "function"; function: { name: string; arguments: string }; extra_content?: unknown };
type ChatMessage =
  | { role: "system" | "user"; content: string | Part[] }
  | { role: "assistant"; content: string | null | Chunked[]; tool_calls?: Call[]; reasoning_details?: unknown[] }
  | { role: "tool"; tool_call_id: string; content: string; name?: string };

/** Les parties d'un message du membre ; un seul texte quand il n'y a que du texte (ce que tout serveur comprend). */
function userContent(blocks: WireBlock[], cache: boolean): string | Part[] | null {
  const parts: Part[] = [];
  for (const b of blocks) {
    if (b.type === "text" && b.text) parts.push({ type: "text", text: b.text, ...(cache && b.cache_control ? { cache_control: b.cache_control } : {}) });
    else if (b.type === "image") parts.push({ type: "image_url", image_url: { url: dataUrl(b.source) } });
    else if (b.type === "document") parts.push({ type: "file", file: { filename: b.title || "document.pdf", file_data: dataUrl(b.source) } });
  }
  if (!parts.length) return null;
  return parts.every((p) => p.type === "text" && !p.cache_control) ? parts.map((p) => (p as { text: string }).text).join("\n\n") : parts;
}

/** La demande à envoyer à « …/chat/completions », toujours en flux. */
export function chatRequest(params: WireParams, dialect: ChatDialect, dropped: ReadonlySet<ChatDrop> = new Set()): Record<string, unknown> {
  const or = dialect === "openrouter";
  const mistral = dialect === "mistral";
  const gemini = dialect === "gemini";
  const cache = or && !dropped.has("cache");
  const schema = schemaOf(params);
  const messages: ChatMessage[] = [];
  const callId = (id: string) => (mistral ? mistralId(id) : id);
  /** Nom de l'outil de chaque appel : Mistral le demande avec le résultat. */
  const names = new Map<string, string>();

  // Consignes : avec OpenRouter, les blocs gardent leur point de cache (lu par Claude et Gemini, ignoré des autres).
  const system = params.system;
  // Le schéma est toujours redit dans les consignes : tous les modèles ne suivent pas celui du réglage.
  const extra = schema ? schemaPrompt(schema) : "";
  if (cache && Array.isArray(system) && system.some((b) => b.cache_control)) {
    messages.push({ role: "system", content: [...system.map((b): Part => ({ type: "text", text: b.text, ...(b.cache_control ? { cache_control: b.cache_control } : {}) })), ...(extra ? [{ type: "text", text: extra } as Part] : [])] });
  } else {
    const text = [systemText(system), extra].filter(Boolean).join("\n\n");
    if (text) messages.push({ role: "system", content: text });
  }

  for (const m of params.messages) {
    const blocks = blocksOf(m.content);
    if (m.role === "assistant") {
      const text = blocks.map((b) => (b.type === "text" ? b.text : "")).filter(Boolean).join("\n");
      const kept = blocks.map((b) => keptFor(b, dialect)).find((k) => k !== null) ?? null;
      const calls: Call[] = [];
      for (const b of blocks) {
        if (b.type !== "tool_use") continue;
        names.set(b.id, b.name);
        const with_ = kept?.extra?.[b.id];
        calls.push({ id: callId(b.id), type: "function", function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) }, ...(with_ !== undefined ? { extra_content: with_ } : {}) });
      }
      // Gemini refuse un tour dont le premier appel d'outil n'a pas de signature : un appel venu d'ailleurs reçoit celle
      // que sa documentation prévoit pour ce cas.
      if (gemini && calls.length && calls[0].extra_content === undefined) calls[0].extra_content = { google: { thought_signature: GEMINI_NO_SIGNATURE } };
      if (!text && !calls.length) continue;
      // Mistral relit sa réflexion : elle repart devant le texte, sous la forme où il l'avait rendue.
      const content: string | null | Chunked[] = mistral && kept?.think ? [{ type: "thinking", thinking: [{ type: "text", text: kept.think }] }, ...(text ? [{ type: "text" as const, text }] : [])] : text || null;
      messages.push({ role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}), ...(or && kept?.details ? { reasoning_details: kept.details } : {}) });
      continue;
    }
    // Les résultats d'outils d'abord, chacun dans son message, puis ce que le membre a écrit ou joint.
    for (const b of blocks) {
      if (b.type === "tool_result") messages.push({ role: "tool", ...(mistral ? { name: names.get(b.tool_use_id) ?? "" } : {}), tool_call_id: callId(b.tool_use_id), content: resultText(b.content) || "(vide)" });
    }
    const content = userContent(blocks, cache);
    if (content) messages.push({ role: "user", content });
  }

  const body: Record<string, unknown> = { model: params.model, messages, stream: true };
  if (!dropped.has("max")) body.max_tokens = Math.max(params.max_tokens, MIN_OUTPUT);
  // OpenRouter et Mistral rendent le décompte d'eux-mêmes en fin de flux ; les autres, à la demande.
  if (!or && !mistral && !dropped.has("usage")) body.stream_options = { include_usage: true };
  if (params.tools?.length) body.tools = params.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description ?? "", parameters: t.input_schema } }));
  if (schema && !dropped.has("format")) {
    body.response_format = dropped.has("schema") ? { type: "json_object" } : { type: "json_schema", json_schema: { name: "reponse", strict: isStrictSchema(schema), schema } };
  }
  const effort = effortOf(params);
  if (effort && !dropped.has("reasoning")) {
    if (or) body.reasoning = { effort };
    else if (mistral || gemini) body.reasoning_effort = effort;
  }
  // Un serveur de modèles local : une lecture de document n'a pas besoin de réflexion — sur une machine modeste, elle
  // multiplierait l'attente, et la demande suivante attendrait derrière elle. Un serveur qui ne connaît pas ces
  // réglages les ignore ; celui qui les refuse les voit retirés (`chatHeal`).
  if (dialect === "local" && withoutThinking(params)) {
    if (!dropped.has("reasoning")) body.reasoning_effort = "none";
    if (!dropped.has("template")) body.chat_template_kwargs = { enable_thinking: false };
  }
  // Cache tenu de lui-même par OpenRouter sur la conversation qui s'allonge, pour les fournisseurs qui le demandent.
  if (cache && params.messages.some((m) => Array.isArray(m.content) && m.content.some((b) => "cache_control" in b && b.cache_control))) body.cache_control = { type: "ephemeral" };
  return body;
}

/**
 * Ce qu'il faut retirer d'une demande refusée (réponse 400 ou 422), d'après le message du service ; null si le refus
 * ne porte sur rien de facultatif. `sent` : la demande refusée — on ne retire que ce qu'elle contenait.
 */
export function chatHeal(message: string, sent: Record<string, unknown>): ChatDrop | null {
  const m = message.toLowerCase();
  // Le refus doit nommer le réglage : un message qui parle seulement de « tokens » ou de « schema » (une demande trop
  // longue, un outil mal décrit) ne fait rien retirer.
  if (sent.stream_options && /stream_options|include_usage/.test(m)) return "usage";
  // Un modèle qui ne prend pas cet effort (chez Mistral, certains n'en connaissent que deux) garde alors le sien.
  if (sent.reasoning_effort && /reasoning[_ ]effort/.test(m)) return "reasoning";
  // « none » refusé sans que le réglage soit nommé (« invalid value: 'none'. Supported values are… », « 'none' is not
  // a valid … ») — mais pas un modèle qui s'appellerait ainsi (« the model `none` does not exist »).
  if (sent.reasoning_effort === "none" && /['"`]none['"`]/.test(m) && /support|valid|expected|must be|allowed|unknown|unrecognized/.test(m)) return "reasoning";
  if (sent.chat_template_kwargs && /chat_template_kwargs|enable_thinking/.test(m)) return "template";
  if (sent.reasoning && /\breasoning\b/.test(m) && /unsupported|not supported|unknown|unrecognized|extra|invalid|not permitted|unexpected/.test(m)) return "reasoning";
  if (sent.cache_control && /cache_control/.test(m)) return "cache";
  if (sent.response_format && /response_format|json_schema|json_object|structured output/.test(m)) return (sent.response_format as { type?: string }).type === "json_schema" ? "schema" : "format";
  // Le plafond de la réponse, nommé — ou une demande dite trop longue pour la fenêtre du modèle : certains serveurs y
  // comptent ce plafond (« you requested 45589 tokens (29589 in the messages, 16000 in the completion) »), que Pécule
  // fixe haut. Sans lui, la demande peut tenir ; si elle ne tient toujours pas, le refus suivant ne retire plus rien.
  // Ce retrait-là ne vaut que pour cette demande (`chatDropOnce`).
  if (sent.max_tokens && (/max_tokens|max_completion_tokens/.test(m) || chatTooLong(message))) return "max";
  return null;
}

/**
 * Ce retrait ne vaut que pour la demande refusée, pas pour le modèle : le plafond de la réponse retiré parce que la
 * demande était trop longue avec lui. Un refus qui nomme le plafond tient au modèle, et se retient comme avant.
 */
export const chatDropOnce = (message: string, drop: string): boolean => drop === "max" && !/max_tokens|max_completion_tokens/i.test(message) && chatTooLong(message);

/**
 * Le service refuse la demande parce qu'elle ne tient pas dans la fenêtre de contexte avec laquelle le modèle est
 * chargé : « request (29589 tokens) exceeds the available context size (8192 tokens) » (llama.cpp, relevé le
 * 30/11/2026), « maximum context length is … tokens » (vLLM, et l'API d'OpenAI), « context_length_exceeded »,
 * « … greater than the context length » (LM Studio, d'après sa documentation). Ne se dit au membre qu'une fois
 * `chatHeal` sans effet : le plafond de la réponse se retire d'abord, et la demande est rejouée sans lui.
 */
export function chatTooLong(message: string): boolean {
  // Un dépassement dit en toutes lettres : un message qui ne fait que nommer la fenêtre de contexte n'en est pas un
  // (« invalid context length setting »). Les deux derniers motifs sont ceux de LM Studio avant sa version 0.4 :
  // « … when context the overflows … Try to load the model with a larger context length ».
  return TOO_LONG.some((re) => re.test(message));
}
const TOO_LONG = [
  /exceed_context_size|context_length_exceeded|maximum context length|tokens to keep/i,
  /exceed(s|ed|ing)? (the |its )?(available |maximum |model'?s? )?context (size|length|window)/i,
  /context (size|length|window) (is |was |has been )?(exceeded|full)/i,
  /(greater|longer|larger|more) than the (model'?s? )?(available |maximum )?context (size|length|window)/i,
  /context (the )?overflows?/i,
  /larger context (size|length|window)/i,
];

type Delta = {
  content?: unknown;
  reasoning?: unknown;
  reasoning_content?: unknown;
  reasoning_details?: unknown;
  tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: unknown }; extra_content?: unknown }[];
};
type Chunk = {
  id?: string;
  error?: { message?: string; code?: unknown } | string;
  choices?: { delta?: Delta; message?: Delta; finish_reason?: string | null; error?: { message?: string; code?: unknown } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: unknown; prompt_tokens_details?: { cached_tokens?: number; cache_write_tokens?: number } | null } | null;
};

type Detail = Record<string, unknown> & { type?: string; index?: number };
/** Réunit les morceaux d'un raisonnement rendu en flux : même rang et même genre, les textes se suivent. */
function mergeDetails(all: Detail[], more: unknown): void {
  if (!Array.isArray(more)) return;
  for (const d of more as Detail[]) {
    if (!d || typeof d !== "object") continue;
    const last = all.at(-1);
    if (last && last.type === d.type && (last.index ?? 0) === (d.index ?? 0)) {
      for (const [k, v] of Object.entries(d)) {
        if ((k === "text" || k === "summary" || k === "data") && typeof v === "string") last[k] = (typeof last[k] === "string" ? (last[k] as string) : "") + v;
        else if (v != null) last[k] = v;
      }
    } else all.push({ ...d });
  }
}

/** Texte d'un morceau « thinking » de Mistral : une liste de textes, ou un texte. */
function thinkingText(v: unknown): string {
  if (typeof v === "string") return v;
  return Array.isArray(v) ? v.map((x) => (x && typeof x === "object" && typeof (x as { text?: unknown }).text === "string" ? (x as { text: string }).text : "")).join("") : "";
}

const STOPS: Record<string, WireStop> = { length: "max_tokens", content_filter: "refusal" };

/** Lecteur d'une réponse en flux (un objet par ligne « data: ») ; lit aussi une réponse rendue d'un bloc. */
export function chatReader(model: string, opts: { dialect: ChatDialect; json: boolean }): WireReader {
  const split = thinkSplitter();
  let text = "";
  let think = "";
  let id = "";
  let finish = "";
  let seen = false;
  let usage = emptyUsage();
  const calls: { id: string; name: string; args: string; extra?: unknown }[] = [];
  const byIndex = new Map<number, number>();
  const details: Detail[] = [];

  const fail = (e: { message?: string; code?: unknown } | string): never => {
    const message = typeof e === "string" ? e : (e.message ?? "erreur du fournisseur");
    const code = typeof e === "string" ? null : typeof e.code === "number" ? e.code : null;
    throw new WireError(message, code);
  };

  return {
    push(raw) {
      const chunk = raw as Chunk;
      const out: WireEvent[] = [];
      if (!chunk || typeof chunk !== "object") return out;
      if (chunk.error) fail(chunk.error);
      if (chunk.id) id = chunk.id;
      if (chunk.usage) {
        const u = chunk.usage;
        usage = usageFrom(u.prompt_tokens, u.completion_tokens, u.prompt_tokens_details?.cached_tokens, u.prompt_tokens_details?.cache_write_tokens);
        // OpenRouter rend le coût de l'appel, en dollars : c'est lui qui est compté, pas une estimation.
        if (opts.dialect === "openrouter" && typeof u.cost === "number" && Number.isFinite(u.cost) && u.cost >= 0) usage.cost_usd = u.cost;
      }
      if (Array.isArray(chunk.choices) || chunk.usage) seen = true;
      const choice = chunk.choices?.[0];
      if (!choice) return out;
      if (choice.error) fail(choice.error);
      const d = choice.delta ?? choice.message;
      if (d) {
        const thought = typeof d.reasoning === "string" ? d.reasoning : typeof d.reasoning_content === "string" ? d.reasoning_content : "";
        if (thought) out.push({ thinking: thought });
        mergeDetails(details, d.reasoning_details);
        if (Array.isArray(d.reasoning_details) && d.reasoning_details.length && !thought) out.push({ thinking: "" });
        if (typeof d.content === "string" && d.content) {
          for (const e of split.push(d.content)) {
            if ("text" in e) text += e.text;
            out.push(e);
          }
        } else if (Array.isArray(d.content)) {
          // Mistral : le contenu arrive en morceaux tant que le modèle réfléchit — sa réflexion, puis le début du texte.
          for (const part of d.content as { type?: string; text?: unknown; thinking?: unknown }[]) {
            if (part?.type === "thinking") {
              const t = thinkingText(part.thinking);
              think += t;
              if (t) out.push({ thinking: t });
            } else if (part?.type === "text" && typeof part.text === "string" && part.text) {
              text += part.text;
              out.push({ text: part.text });
            }
          }
        }
        for (const c of d.tool_calls ?? []) {
          // Un appel arrive en morceaux, rangés par leur rang. Sans rang (un serveur qui rend l'appel d'un bloc), un
          // identifiant ou un nom ouvre un nouvel appel ; un même rang repris avec un autre identifiant aussi.
          let at: number;
          if (typeof c.index === "number") {
            const known = byIndex.get(c.index);
            at = known === undefined || (c.id && calls[known].id && calls[known].id !== c.id) ? calls.length : known;
            byIndex.set(c.index, at);
          } else if (c.id && calls.some((k) => k.id === c.id)) at = calls.findIndex((k) => k.id === c.id);
          else at = c.id || c.function?.name || !calls.length ? calls.length : calls.length - 1;
          const call = (calls[at] ??= { id: "", name: "", args: "" });
          if (c.id) call.id = c.id;
          if (c.function?.name) call.name = c.function.name;
          const a = c.function?.arguments;
          if (typeof a === "string") call.args += a;
          else if (a && typeof a === "object") call.args = JSON.stringify(a);
          // Ce qui accompagne l'appel (la signature de réflexion de Gemini) est gardé tel quel.
          if (c.extra_content !== undefined && c.extra_content !== null) call.extra = c.extra_content;
        }
      }
      if (choice.finish_reason) finish = choice.finish_reason;
      return out;
    },
    reply() {
      for (const e of split.flush()) if ("text" in e) text += e.text;
      const made = calls.filter((c) => c.name).map((c) => ({ id: toolId(c.id), name: c.name, input: toolInput(c.args), extra: c.extra }));
      const extra = Object.fromEntries(made.filter((c) => c.extra !== undefined).map((c) => [c.id, c.extra]));
      const from = opts.dialect;
      // Ce que le fournisseur relira : le raisonnement et les signatures qui vont avec un appel d'outil (c'est entre
      // l'appel et son résultat qu'il les demande) ; la réflexion de Mistral, à chaque tour.
      const kept: Kept | null =
        from === "openrouter" && made.length && (details.length || Object.keys(extra).length)
          ? { from, ...(details.length ? { details } : {}), ...(Object.keys(extra).length ? { extra } : {}) }
          : from === "gemini" && Object.keys(extra).length
            ? { from, extra }
            : from === "mistral" && think
              ? { from, think }
              : null;
      const parts: ReplyParts = {
        model,
        id,
        text,
        calls: made.map(({ id: callId, name, input }) => ({ id: callId, name, input })),
        stop: STOPS[finish] ?? "end_turn",
        usage,
        keep: kept ? carrier("chat", kept) : null,
        json: opts.json,
      };
      return buildReply(parts);
    },
    // Tous les services ne marquent pas la fin de leur réponse : une réponse commencée est tenue pour finie.
    state: () => (seen ? "finie" : "vide"),
  };
}
