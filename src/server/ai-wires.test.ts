import http from "node:http";
import type { AddressInfo } from "node:net";
import Anthropic from "@anthropic-ai/sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LOCAL_SERVERS, resolveAiConfig, type AiProvider } from "../lib/ai-providers.ts";
import { HttpError, HttpRefused, HttpTimeout, destination, request } from "./ai-http.ts";
import { AiNotice, findLocalServers, listModels, opaqueImages, ruleOf, wireClient, type WireTiming } from "./ai-wires.ts";
import { encodePng, opaquePng } from "./png.ts";

// Un nom que seule la résolution de Pécule connaît : la connexion ne peut réussir que vers l'adresse contrôlée.
const PINNED = "serveur-epingle.test";
vi.mock("node:dns/promises", async (original) => {
  const real = await original<typeof import("node:dns/promises")>();
  const lookup = (host: string, options: object) => (host === PINNED ? Promise.resolve([{ address: "127.0.0.1", family: 4 }]) : real.lookup(host, options));
  return { ...real, lookup, default: { ...real, lookup } };
});

/*
 * Le client des fournisseurs traduits, contre de faux serveurs qui répondent aux formes de leurs documentations
 * (flux « data: » de Chat Completions et de l'API Responses, lignes JSON d'Ollama). Aucun vrai service n'est appelé.
 */

type Seen = { url: string; headers: http.IncomingHttpHeaders; body: Record<string, unknown> };
type Answer = (req: Seen, n: number) => { status?: number; type?: string; body: string } | "pendu";

const servers: http.Server[] = [];
afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (s) =>
        new Promise((done) => {
          s.closeAllConnections();
          s.close(done);
        }),
    ),
  );
});

/** Un faux fournisseur : rend ce que dit `answer` et garde ce qu'il a reçu. */
async function fake(answer: Answer): Promise<{ base: string; seen: Seen[] }> {
  const seen: Seen[] = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const text = Buffer.concat(chunks).toString("utf8");
      const got = { url: req.url ?? "", headers: req.headers, body: text ? (JSON.parse(text) as Record<string, unknown>) : {} };
      seen.push(got);
      const a = answer(got, seen.length);
      if (a === "pendu") return;
      res.writeHead(a.status ?? 200, { "Content-Type": a.type ?? "application/json" });
      res.end(a.body);
    });
  });
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return { base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen };
}

const sse = (events: unknown[], done = true) => ({ type: "text/event-stream", body: `: en-tête ignoré\n\n${events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("")}${done ? "data: [DONE]\n\n" : ""}` });
const ndjson = (lines: unknown[]) => ({ type: "application/x-ndjson", body: lines.map((l) => `${JSON.stringify(l)}\n`).join("") });
const QUICK: WireTiming = { maxRetries: 1, firstByteMs: 2000, idleMs: 2000 };

function client(provider: AiProvider, base: string, model = "modele-essai", key = "cle-essai") {
  const c = resolveAiConfig({ provider, connectors: { [provider]: { url: base, model, key: "ok" } } }, {}, () => key).connectors[provider];
  return { c, ai: wireClient(c, QUICK, { base, rule: "locale" }) };
}
const ASK = { model: "modele-essai", max_tokens: 200, messages: [{ role: "user" as const, content: "Bonjour" }] };
const SCHEMA = { type: "object", properties: { total: { type: ["number", "null"] } }, required: ["total"], additionalProperties: false };

describe("où une demande a le droit de partir", () => {
  it("un fournisseur en ligne : https, jamais vers la machine ni le réseau privé", async () => {
    await expect(destination(new URL("https://127.0.0.1/v1"), "publique")).rejects.toBeInstanceOf(HttpRefused);
    await expect(destination(new URL("https://169.254.169.254/"), "publique")).rejects.toBeInstanceOf(HttpRefused);
    await expect(destination(new URL("http://192.0.2.10/"), "publique")).rejects.toBeInstanceOf(HttpRefused);
  });
  it("un serveur de modèles : en clair seulement vers la machine ou le réseau local, jamais avec des identifiants", async () => {
    await expect(destination(new URL("http://127.0.0.1:11434"), "locale")).resolves.toMatchObject({ address: "127.0.0.1" });
    await expect(destination(new URL("http://192.168.1.20:11434"), "locale")).resolves.toMatchObject({ address: "192.168.1.20" });
    await expect(destination(new URL("https://192.168.1.20"), "locale")).resolves.toMatchObject({ address: "192.168.1.20" });
    await expect(destination(new URL("http://8.8.8.8:11434"), "locale")).rejects.toMatchObject({ reason: "clair" });
    await expect(destination(new URL("http://100.64.0.5:11434"), "locale")).resolves.toMatchObject({ address: "100.64.0.5" });
    // « Local » au sens strict : ni l'adresse où un hébergeur sert ses métadonnées, ni une plage réservée, ni une IPv6 qui porte une IPv4 publique.
    for (const far of ["http://169.254.169.254/", "http://192.0.78.24:11434", "http://224.0.0.251:11434", "http://[2002:c000:4e18::1]:11434", "http://[::ffff:808:808]:11434", "http://[fd00:ec2::254]/"]) {
      await expect(destination(new URL(far), "locale"), far).rejects.toMatchObject({ reason: "clair" });
    }
    await expect(destination(new URL("http://modele-absent.invalid:11434"), "locale")).rejects.toMatchObject({ reason: "introuvable", host: "modele-absent.invalid" });
    await expect(destination(new URL("http://alex:secret@127.0.0.1:11434"), "locale")).rejects.toBeInstanceOf(HttpRefused);
    await expect(destination(new URL("ftp://127.0.0.1"), "locale")).rejects.toBeInstanceOf(HttpRefused);
  });
});

describe("une adresse écrite dans le code", () => {
  it("https seulement, et là où elle mène n'est pas jugé : derrière un point d'accès privé, un service public a une adresse privée", async () => {
    await expect(destination(new URL("https://127.0.0.1/v1"), "fixe")).resolves.toMatchObject({ address: "127.0.0.1" });
    await expect(destination(new URL("https://10.0.0.4/"), "fixe")).resolves.toMatchObject({ address: "10.0.0.4" });
    await expect(destination(new URL("http://127.0.0.1/v1"), "fixe")).rejects.toMatchObject({ reason: "https" });
    await expect(destination(new URL("https://service-absent.invalid/"), "fixe")).rejects.toMatchObject({ reason: "introuvable" });
  });
});

describe("la règle de chaque fournisseur", () => {
  it("fixe pour une adresse écrite dans le code, locale pour un serveur de modèles, publique pour une adresse saisie", () => {
    for (const p of ["anthropic", "openai", "openrouter", "mistral", "gemini"] as const) expect(ruleOf({ provider: p }), p).toBe("fixe");
    for (const p of ["ollama", "openai-compatible"] as const) expect(ruleOf({ provider: p }), p).toBe("locale");
    for (const p of ["foundry", "compatible"] as const) expect(ruleOf({ provider: p }), p).toBe("publique");
  });
});

describe("une demande d'un bloc (les services vocaux)", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("part vers l'adresse qui vient d'être contrôlée, sans seconde résolution du nom", async () => {
    const f = await fake(() => ({ body: "{}" }));
    const port = new URL(f.base).port;
    // Ce nom n'existe pour personne d'autre : sans connexion épinglée, la demande n'arriverait nulle part.
    const res = await request(`http://${PINNED}:${port}/audio/voices`, { rule: "locale", timeoutMs: 2000 });
    expect(res.status).toBe(200);
    expect(f.seen[0].headers.host).toBe(`${PINNED}:${port}`);
  });
  it("vers une adresse écrite dans le code : par fetch, sans rien résoudre ici, sans suivre de redirection", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal("fetch", (url: URL, init: RequestInit) => {
      calls.push({ url: String(url), init });
      return Promise.resolve(new Response("son", { status: 200, headers: { "Content-Type": "audio/mpeg", "Retry-After": "3" } }));
    });
    // Derrière un mandataire, cette machine ne sait pas forcément résoudre le nom : la demande part quand même.
    const res = await request("https://service-absent.invalid/v1/audio/speech", { headers: { Authorization: "Bearer cle-essai" }, body: "Bonjour", rule: "fixe", timeoutMs: 2000 });
    expect(res).toMatchObject({ status: 200, headers: { "content-type": "audio/mpeg", "retry-after": "3" } });
    expect(res.body.toString()).toBe("son");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://service-absent.invalid/v1/audio/speech");
    expect(calls[0].init).toMatchObject({ method: "POST", redirect: "manual", headers: { Authorization: "Bearer cle-essai" } });
    expect(Buffer.from(calls[0].init.body as Uint8Array).toString()).toBe("Bonjour");
    // Jamais en clair, jamais avec des identifiants dans l'adresse, et une réponse démesurée est refusée.
    await expect(request("http://service-absent.invalid/v1", { rule: "fixe", timeoutMs: 2000 })).rejects.toMatchObject({ reason: "https" });
    await expect(request("https://alex:secret@service-absent.invalid/v1", { rule: "fixe", timeoutMs: 2000 })).rejects.toBeInstanceOf(HttpRefused);
    await expect(request("https://service-absent.invalid/v1", { rule: "fixe", timeoutMs: 2000, maxBytes: 2 })).rejects.toBeInstanceOf(HttpError);
    expect(calls).toHaveLength(2);
    vi.stubGlobal("fetch", () => Promise.reject(Object.assign(new TypeError("fetch failed"), { cause: new Error("getaddrinfo ENOTFOUND service-absent.invalid") })));
    await expect(request("https://service-absent.invalid/v1", { rule: "fixe", timeoutMs: 2000 })).rejects.toThrow("ENOTFOUND");
    vi.stubGlobal("fetch", () => Promise.reject(new DOMException("trop long", "TimeoutError")));
    await expect(request("https://service-absent.invalid/v1", { rule: "fixe", timeoutMs: 2000 })).rejects.toBeInstanceOf(HttpTimeout);
  });
  it("rend le code, les en-têtes et les octets, et envoie le corps tel quel", async () => {
    const f = await fake((req) => ({ status: 201, body: JSON.stringify({ recu: req.body }) }));
    const res = await request(`${f.base}/audio/speech`, { headers: { "Content-Type": "application/json", Authorization: "Bearer cle-essai" }, body: JSON.stringify({ input: "Bonjour" }), rule: "locale", timeoutMs: 2000 });
    expect(res.status).toBe(201);
    expect(res.headers["content-type"]).toBe("application/json");
    expect(JSON.parse(res.body.toString())).toEqual({ recu: { input: "Bonjour" } });
    expect(f.seen[0]).toMatchObject({ url: "/audio/speech", headers: { authorization: "Bearer cle-essai" } });
  });
  it("ne suit aucune redirection : la clé et le son ne partent pas ailleurs", async () => {
    const elsewhere = await fake(() => ({ body: "{}" }));
    const moved = http.createServer((_req, res) => res.writeHead(302, { Location: `${elsewhere.base}/audio/voices` }).end());
    servers.push(moved);
    await new Promise<void>((done) => moved.listen(0, "127.0.0.1", done));
    const res = await request(`http://127.0.0.1:${(moved.address() as AddressInfo).port}/audio/voices`, { headers: { Authorization: "Bearer cle-essai" }, rule: "locale", timeoutMs: 2000 });
    expect(res.status).toBe(302);
    expect(elsewhere.seen).toHaveLength(0);
  });
  it("refuse une adresse qui n'y a pas droit, abandonne un service muet et une réponse démesurée", async () => {
    await expect(request("http://8.8.8.8:8000/v1/audio/speech", { rule: "locale", timeoutMs: 2000 })).rejects.toBeInstanceOf(HttpRefused);
    await expect(request("http://127.0.0.1:8000/v1/audio/speech", { rule: "fixe", timeoutMs: 2000 })).rejects.toBeInstanceOf(HttpRefused);
    const mute = await fake(() => "pendu");
    await expect(request(`${mute.base}/audio/speech`, { rule: "locale", timeoutMs: 80 })).rejects.toBeInstanceOf(HttpTimeout);
    const big = await fake(() => ({ type: "audio/wav", body: "x".repeat(5000) }));
    await expect(request(`${big.base}/audio/speech`, { rule: "locale", timeoutMs: 2000, maxBytes: 1000 })).rejects.toBeInstanceOf(HttpError);
  });
});

describe("service compatible OpenAI (Chat Completions)", () => {
  it("envoie la clé, lit le flux et rend une réponse au format de Claude", async () => {
    const f = await fake(() =>
      sse([{ id: "c1", choices: [{ delta: { content: "Bonjour " } }] }, { choices: [{ delta: { content: "Alex" }, finish_reason: "stop" }] }, { choices: [], usage: { prompt_tokens: 12, completion_tokens: 4 } }]),
    );
    const { ai } = client("openai-compatible", f.base);
    const stream = ai.messages.stream(ASK);
    const text: string[] = [];
    stream.on("text", (d) => text.push(d));
    const reply = await stream.finalMessage();
    expect(text).toEqual(["Bonjour ", "Alex"]);
    // Le faux serveur est sur la machine : son modèle est compté comme local, pour rien.
    expect(reply).toMatchObject({ role: "assistant", stop_reason: "end_turn", content: [{ type: "text", text: "Bonjour Alex" }], usage: { input_tokens: 12, output_tokens: 4, label: "local/modele-essai" } });
    expect(f.seen[0].url).toBe("/chat/completions");
    expect(f.seen[0].headers.authorization).toBe("Bearer cle-essai");
    expect(f.seen[0].body).toMatchObject({ model: "modele-essai", stream: true, messages: [{ role: "user", content: "Bonjour" }] });
  });
  it("compte pour rien un modèle servi sur la machine ou le réseau local, et garde son tarif à un service en ligne", async () => {
    const f = await fake(() => sse([{ choices: [{ delta: { content: "ok" }, finish_reason: "stop" }] }, { choices: [], usage: { prompt_tokens: 30_000, completion_tokens: 400 } }]));
    const at = (url: string) => {
      const c = resolveAiConfig({ connectors: { "openai-compatible": { url, model: "modele-essai" } } }, {}, () => null).connectors["openai-compatible"];
      return wireClient(c, QUICK, { base: f.base, rule: "locale" }).messages.create(ASK);
    };
    for (const url of ["http://localhost:1234/v1", "http://192.168.1.20:8080/v1", "https://modeles.lan/v1"]) expect((await at(url)).usage, url).toMatchObject({ label: "local/modele-essai" });
    // La même fiche vers un service en ligne : le nom du modèle, à son tarif (saisi, ou estimé).
    expect((await at("https://api.exemple.com/v1")).usage).toMatchObject({ label: "modele-essai" });
  });
  it("coupe la réflexion pour une lecture de document, et retire ce réglage à un service qui le refuse", async () => {
    const strict = await fake((req) =>
      "chat_template_kwargs" in req.body
        ? { status: 400, body: JSON.stringify({ error: { message: "Unrecognized request argument supplied: chat_template_kwargs", type: "invalid_request_error" } }) }
        : "reasoning_effort" in req.body
          ? { status: 400, body: JSON.stringify({ error: { message: "Invalid value: 'none'. Supported values are: 'low', 'medium', and 'high'.", type: "invalid_request_error" } }) }
          : sse([{ choices: [{ delta: { content: '{"total":613}' }, finish_reason: "stop" }] }]),
    );
    const { ai } = client("openai-compatible", strict.base);
    const read = { ...ASK, output_config: { format: { type: "json_schema" as const, schema: SCHEMA } } };
    await expect(ai.messages.create(read)).resolves.toMatchObject({ content: [{ type: "text", text: '{"total":613}' }] });
    await ai.messages.create(read);
    expect(strict.seen[0].body).toMatchObject({ reasoning_effort: "none", chat_template_kwargs: { enable_thinking: false } });
    // Un réglage retiré à chaque refus, puis plus jamais redemandé à ce modèle.
    expect(strict.seen.map((x) => ["reasoning_effort" in x.body, "chat_template_kwargs" in x.body])).toEqual([[true, true], [true, false], [false, false], [false, false]]);
    // Une conversation ne dit rien de la réflexion : le modèle garde la sienne.
    const open = await fake(() => sse([{ choices: [{ delta: { content: "ok" }, finish_reason: "stop" }] }]));
    await client("openai-compatible", open.base).ai.messages.create(ASK);
    expect(open.seen[0].body).not.toHaveProperty("reasoning_effort");
    expect(open.seen[0].body).not.toHaveProperty("chat_template_kwargs");
    // Un service en ligne joint par la même fiche (son adresse le dit) ne reçoit aucun de ces réglages, même pour une lecture.
    const online = resolveAiConfig({ connectors: { "openai-compatible": { url: "https://api.exemple.com/v1", model: "modele-essai" } } }, {}, () => null).connectors["openai-compatible"];
    await wireClient(online, QUICK, { base: open.base, rule: "locale" }).messages.create(read);
    expect(open.seen[1].body).toHaveProperty("response_format");
    expect(open.seen[1].body).not.toHaveProperty("reasoning_effort");
    expect(open.seen[1].body).not.toHaveProperty("chat_template_kwargs");
  });
  it("dit au membre qu'un serveur de modèles a chargé le sien avec une fenêtre trop petite", async () => {
    // La réponse de llama.cpp, relevée le 30/11/2026 sur un serveur chargé avec 8 192 jetons.
    const small = await fake(() => ({ status: 400, body: JSON.stringify({ error: { code: 400, message: "request (29589 tokens) exceeds the available context size (8192 tokens), try increasing it", type: "exceed_context_size_error", n_prompt_tokens: 29589, n_ctx: 8192 } }) }));
    const e = await client("openai-compatible", small.base).ai.messages.create(ASK).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(AiNotice);
    expect((e as AiNotice).key).toContain("fenêtre de contexte");
    expect((e as AiNotice).vars).toEqual({ modele: "modele-essai", n: 30_000, conseil: 40_000 });
    // Rejouée une fois, sans le plafond de la réponse que certains serveurs comptent dans la demande ; pas davantage.
    expect(small.seen.map((x) => "max_tokens" in x.body)).toEqual([true, false]);
    // Une demande qui tient sans ce plafond passe, sans rien dire au membre.
    const counted = await fake((req) =>
      "max_tokens" in req.body
        ? { status: 400, body: JSON.stringify({ error: { message: "This model's maximum context length is 32768 tokens. However, you requested 45589 tokens (29589 in the messages, 16000 in the completion).", type: "invalid_request_error" } }) }
        : sse([{ choices: [{ delta: { content: "ok" }, finish_reason: "stop" }] }]),
    );
    const fits = client("openai-compatible", counted.base).ai;
    await expect(fits.messages.create(ASK)).resolves.toMatchObject({ content: [{ type: "text", text: "ok" }] });
    // Ce retrait ne tenait qu'à cette demande : la suivante repart avec son plafond, au lieu de le perdre pour de bon.
    await fits.messages.create(ASK);
    expect(counted.seen.map((x) => "max_tokens" in x.body)).toEqual([true, false, true, false]);
    // Un service en ligne garde son propre message : le membre n'y recharge rien.
    const online = resolveAiConfig({ connectors: { "openai-compatible": { url: "https://api.exemple.com/v1", model: "modele-essai" } } }, {}, () => null).connectors["openai-compatible"];
    const refused = await wireClient(online, QUICK, { base: small.base, rule: "locale" }).messages.create(ASK).catch((x: unknown) => x);
    expect(refused).toBeInstanceOf(Anthropic.BadRequestError);
    expect((refused as Error).message).toContain("exceeds the available context size");
    // Un refus qui nomme le plafond le fait retirer de même ; si la demande ne tient toujours pas, le message.
    const vllm = await fake((req) =>
      "max_tokens" in req.body
        ? { status: 400, body: JSON.stringify({ error: { message: "'max_tokens' is too large: 16000. This model's maximum context length is 32768 tokens and your request has 29589 input tokens.", type: "BadRequestError" } }) }
        : { status: 400, body: JSON.stringify({ error: { message: "This model's maximum context length is 32768 tokens. However, your request has 40112 input tokens.", type: "BadRequestError" } }) },
    );
    expect(await client("openai-compatible", vllm.base).ai.messages.create(ASK).catch((x: unknown) => x)).toBeInstanceOf(AiNotice);
    expect(vllm.seen.map((x) => "max_tokens" in x.body)).toEqual([true, false]);
  });
  it("dit de même une fenêtre trop petite que LM Studio annonce au milieu d'une réponse commencée", async () => {
    // La réponse de LM Studio 0.4.29, relevée le 01/12/2026 sur un modèle chargé avec 8 192 jetons : un code « 200 »,
    // puis un événement d'erreur qui cite celle de son moteur.
    const engine = 'Engine protocol predict request returned 400: {"error":{"code":400,"message":"request (29602 tokens) exceeds the available context size (8192 tokens), try increasing it","type":"exceed_context_size_error","n_prompt_tokens":29602,"n_ctx":8192}}';
    const studio = await fake(() => ({ type: "text/event-stream", body: `event: error\ndata: ${JSON.stringify({ error: { message: engine }, message: engine })}\n\n` }));
    const e = await client("openai-compatible", studio.base, "qwen3.5-4b").ai.messages.create(ASK).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(AiNotice);
    expect((e as AiNotice).vars).toEqual({ modele: "qwen3.5-4b", n: 30_000, conseil: 40_000 });
    // Ni reprise, ni rejeu : la demande ne tiendrait pas mieux.
    expect(studio.seen).toHaveLength(1);
    // Une autre erreur annoncée au milieu d'une réponse reste une panne du service, reprise une fois.
    const broken = await fake(() => ({ type: "text/event-stream", body: `event: error\ndata: ${JSON.stringify({ error: { message: "Model unloaded." } })}\n\n` }));
    const other = await client("openai-compatible", broken.base).ai.messages.create(ASK).catch((x: unknown) => x);
    expect(other).toBeInstanceOf(Anthropic.APIError);
    expect(other).not.toBeInstanceOf(AiNotice);
    expect(broken.seen).toHaveLength(2);
    // Un service en ligne qui l'annoncerait ainsi garde son message, comme une panne : rien n'est dit de « recharger ».
    const online = resolveAiConfig({ connectors: { "openai-compatible": { url: "https://api.exemple.com/v1", model: "modele-essai" } } }, {}, () => null).connectors["openai-compatible"];
    const kept = await wireClient(online, { ...QUICK, maxRetries: 0 }, { base: studio.base, rule: "locale" }).messages.create(ASK).catch((x: unknown) => x);
    expect(kept).toBeInstanceOf(Anthropic.APIError);
    expect(kept).toMatchObject({ status: 502 });
    expect((kept as Error).message).toContain("exceeds the available context size");
  });
  it("aplatit sur du blanc une image PNG à fond transparent, et elle seule", async () => {
    const f = await fake(() => sse([{ choices: [{ delta: { content: "ok" }, finish_reason: "stop" }] }]));
    // Du noir sur fond transparent ; une image opaque ; un JPEG (ses octets ne sont pas lus).
    const clear = encodePng(2, 1, 4, Uint8Array.from([0, 0, 0, 255, 0, 0, 0, 0])).toString("base64");
    const solid = encodePng(1, 1, 3, Uint8Array.from([10, 20, 30])).toString("base64");
    const image = (media_type: string, data: string) => ({ type: "image" as const, source: { type: "base64" as const, media_type: media_type as "image/png", data } });
    const messages = [{ role: "user" as const, content: [image("image/png", clear), image("image/png", solid), image("image/jpeg", "/9j/4AAQ"), { type: "text" as const, text: "Lis ces images." }] }];
    await client("openai-compatible", f.base).ai.messages.create({ ...ASK, messages });
    const sent = (f.seen[0].body.messages as { content: { type: string; image_url?: { url: string } }[] }[])[0].content.filter((p) => p.type === "image_url").map((p) => p.image_url!.url);
    expect(sent[0]).toBe(`data:image/png;base64,${(await opaquePng(Buffer.from(clear, "base64")))!.toString("base64")}`);
    expect(sent[0]).not.toContain(clear);
    expect(sent.slice(1)).toEqual([`data:image/png;base64,${solid}`, "data:image/jpeg;base64,/9j/4AAQ"]);
    // Sans image à récrire, la demande est rendue telle quelle (le même objet).
    const plain = { ...ASK, messages: [{ role: "user" as const, content: [image("image/png", solid), { type: "text" as const, text: "Lis." }] }] };
    expect(await opaqueImages(plain as never)).toBe(plain);
    expect(await opaqueImages(ASK as never)).toBe(ASK);
  });
  it("retire un réglage que le service refuse, rejoue la demande, et s'en souvient", async () => {
    const f = await fake((req) =>
      "max_tokens" in req.body
        ? { status: 400, body: JSON.stringify({ error: { message: "Unsupported parameter: 'max_tokens' is not supported with this model.", type: "invalid_request_error" } }) }
        : sse([{ choices: [{ delta: { content: "ok" }, finish_reason: "stop" }] }]),
    );
    const { ai } = client("openai-compatible", f.base);
    await expect(ai.messages.create(ASK)).resolves.toMatchObject({ content: [{ type: "text", text: "ok" }] });
    await ai.messages.create(ASK);
    expect(f.seen.map((s) => "max_tokens" in s.body)).toEqual([true, false, false]);
  });
  it("reprend après une panne passagère, et rend l'erreur du fournisseur quand elle dure", async () => {
    const flaky = await fake((_req, n) => (n === 1 ? { status: 503, body: "surcharge" } : sse([{ choices: [{ delta: { content: "ok" }, finish_reason: "stop" }] }])));
    await expect(client("openai-compatible", flaky.base).ai.messages.create(ASK)).resolves.toMatchObject({ content: [{ type: "text", text: "ok" }] });
    expect(flaky.seen).toHaveLength(2);
    const refused = await fake(() => ({ status: 401, body: JSON.stringify({ error: { message: "Incorrect API key provided", code: "invalid_api_key" } }) }));
    const e = await client("openai-compatible", refused.base).ai.messages.create(ASK).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(Anthropic.AuthenticationError);
    expect((e as Error).message).toContain("Incorrect API key provided");
    expect(refused.seen).toHaveLength(1);
  });
  it("lit une réponse rendue sans flux, compte ce qui n'a pas été compté, et nettoie le JSON demandé", async () => {
    const f = await fake(() => ({ body: JSON.stringify({ choices: [{ message: { role: "assistant", content: 'Voici : {"total": 3.6}' }, finish_reason: "stop" }] }) }));
    const reply = await client("openai-compatible", f.base).ai.messages.create({ ...ASK, output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } } } as never);
    expect(reply.content).toEqual([{ type: "text", text: '{"total": 3.6}', citations: null }]);
    expect(reply.usage.input_tokens).toBeGreaterThan(0);
    expect(reply.usage.output_tokens).toBeGreaterThan(0);
    expect(f.seen[0].body).toMatchObject({ response_format: { type: "json_schema" } });
  });
  it("une adresse qui répond autre chose que le service n'est pas une réponse vide réussie", async () => {
    const page = await fake(() => ({ type: "text/html", body: "<!doctype html><html><body>Bienvenue</body></html>" }));
    await expect(client("openai-compatible", page.base).ai.messages.create(ASK)).rejects.toBeInstanceOf(AiNotice);
    const other = await fake(() => ({ body: JSON.stringify({ status: "ok", version: "1.0" }) }));
    await expect(client("openai-compatible", other.base).ai.messages.create(ASK)).rejects.toBeInstanceOf(AiNotice);
    // Une erreur dont le corps n'est pas du JSON n'est pas recopiée.
    const wall = await fake(() => ({ status: 403, type: "text/html", body: "<html>console d'administration : accès refusé</html>" }));
    const e = await client("openai-compatible", wall.base).ai.messages.create(ASK).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(Anthropic.PermissionDeniedError);
    expect((e as Error).message).not.toContain("administration");
  });
  it("lit un flux « data: » même annoncé comme du texte", async () => {
    const f = await fake(() => ({ ...sse([{ choices: [{ delta: { content: "ok" }, finish_reason: "stop" }] }]), type: "text/plain" }));
    await expect(client("openai-compatible", f.base).ai.messages.create(ASK)).resolves.toMatchObject({ content: [{ type: "text", text: "ok" }] });
  });
  it("ne retient un retrait que s'il a fait passer la demande", async () => {
    // Le service refuse tout : retirer le plafond n'y change rien, la demande suivante le renvoie donc.
    const f = await fake(() => ({ status: 400, body: JSON.stringify({ error: { message: "max_tokens: valeur refusée" } }) }));
    const { ai } = client("openai-compatible", f.base);
    await expect(ai.messages.create(ASK)).rejects.toBeInstanceOf(Anthropic.BadRequestError);
    await expect(ai.messages.create(ASK)).rejects.toBeInstanceOf(Anthropic.BadRequestError);
    expect(f.seen.map((s) => "max_tokens" in s.body)).toEqual([true, false, true, false]);
  });
  it("s'arrête à la demande, et abandonne un service qui ne répond pas", async () => {
    const slow = await fake(() => "pendu");
    const stream = client("openai-compatible", slow.base).ai.messages.stream(ASK);
    setTimeout(() => stream.abort(), 50);
    await expect(stream.finalMessage()).rejects.toBeInstanceOf(Anthropic.APIUserAbortError);
    const mute = await fake(() => "pendu");
    const c = resolveAiConfig({ connectors: { "openai-compatible": { url: mute.base, model: "m" } } }, {}, () => null).connectors["openai-compatible"];
    await expect(wireClient(c, { maxRetries: 0, firstByteMs: 80, idleMs: 80 }, { base: mute.base, rule: "locale" }).messages.create(ASK)).rejects.toBeInstanceOf(Anthropic.APIConnectionTimeoutError);
  });
  it("donne la liste des modèles du service", async () => {
    const f = await fake(() => ({ body: JSON.stringify({ object: "list", data: [{ id: "modele-a" }, { id: "modele-b", name: "Modèle B", context_length: 128000, architecture: { input_modalities: ["text", "image"] }, supported_parameters: ["tools"], pricing: { prompt: "0.000002", completion: "0.00001" } }] }) }));
    const c = resolveAiConfig({ connectors: { "openai-compatible": { url: `${f.base}/v1`, model: "modele-a" } } }, {}, () => null).connectors["openai-compatible"];
    expect(await listModels(c)).toEqual([{ id: "modele-a" }, { id: "modele-b", name: "Modèle B", tools: true, vision: true, context: 128000, price: { input: 2, output: 10 } }]);
    expect(f.seen[0].url).toBe("/v1/models");
  });
  it("lit la fenêtre avec laquelle un serveur de modèles a chargé le sien", async () => {
    // llama.cpp, relevé le 30/11/2026 : la fenêtre du chargement (« n_ctx »), pas celle que le modèle pourrait avoir.
    const llama = await fake(() => ({ body: JSON.stringify({ object: "list", data: [{ id: "modele.gguf", object: "model", owned_by: "llamacpp", meta: { vocab_type: 2, n_vocab: 248320, n_ctx: 8192, n_ctx_train: 262144, n_embd: 2560, n_params: 4205751296, size: 3021123584 } }] }) }));
    const at = (base: string) => resolveAiConfig({ connectors: { "openai-compatible": { url: `${base}/v1`, model: "m" } } }, {}, () => null).connectors["openai-compatible"];
    expect(await listModels(at(llama.base))).toEqual([{ id: "modele.gguf", size: 3021123584, context: 8192 }]);
    // vLLM dit la sienne par « max_model_len » ; un modèle encore en chargement n'a pas de « meta ».
    const vllm = await fake(() => ({ body: JSON.stringify({ object: "list", data: [{ id: "modele-servi", object: "model", owned_by: "vllm", max_model_len: 32768 }, { id: "en-chargement", meta: null }] }) }));
    expect(await listModels(at(vllm.base))).toEqual([{ id: "modele-servi", context: 32768 }, { id: "en-chargement" }]);
  });
  it("complète la liste d'un LM Studio par son API à lui, et n'y propose pas son modèle d'indexation", async () => {
    // Les deux réponses de LM Studio 0.4.29, relevées le 01/12/2026 : sa liste « compatible OpenAI » ne dit que des noms.
    const open = { object: "list", data: [{ id: "qwen3.5-4b", object: "model", owned_by: "organization_owner" }, { id: "text-embedding-nomic-embed-text-v1.5", object: "model", owned_by: "organization_owner" }] };
    const llm = { type: "llm", publisher: "ggml-org", key: "qwen3.5-4b", display_name: "Qwen3.5 4B", architecture: "qwen35", quantization: { name: "Q4_K_M", bits_per_weight: 4 }, size_bytes: 3398986144, params_string: "4.2B", loaded_instances: [] as object[], max_context_length: 262144, format: "gguf", capabilities: { vision: true, trained_for_tool_use: true, reasoning: { allowed_options: ["off", "on"], default: "on" } }, description: null };
    const embedding = { type: "embedding", publisher: "nomic-ai", key: "text-embedding-nomic-embed-text-v1.5", display_name: "Nomic Embed Text v1.5", quantization: { name: "Q4_K_M", bits_per_weight: 4 }, size_bytes: 84106624, params_string: null, loaded_instances: [], max_context_length: 2048, format: "gguf" };
    let loaded: object[] = [];
    const studio = await fake((req) => (req.url === "/api/v1/models" ? { body: JSON.stringify({ models: [{ ...llm, loaded_instances: loaded }, embedding] }) } : { body: JSON.stringify(open) }));
    const at = (base: string, model = "qwen3.5-4b") => resolveAiConfig({ connectors: { "openai-compatible": { url: `${base}/v1`, model } } }, {}, () => null).connectors["openai-compatible"];
    // Pas encore chargé : ce qu'il sait faire et sa taille, pas de fenêtre — celle qu'il pourrait avoir n'est pas celle qu'il aura.
    expect(await listModels(at(studio.base))).toEqual([{ id: "qwen3.5-4b", tools: true, vision: true, size: 3398986144, note: "4.2B" }]);
    expect(studio.seen.map((s) => s.url)).toEqual(["/v1/models", "/api/v1/models"]);
    // Chargé : la fenêtre du chargement (8 192 jetons tant qu'on ne la règle pas).
    loaded = [{ id: "qwen3.5-4b", config: { context_length: 8192, eval_batch_size: 512, parallel: 4 } }];
    expect(await listModels(at(studio.base))).toEqual([{ id: "qwen3.5-4b", tools: true, vision: true, size: 3398986144, note: "4.2B", context: 8192 }]);
    // Chargé deux fois, sous deux noms et avec deux fenêtres : chaque nom porte la sienne.
    loaded = [{ id: "qwen3.5-4b", config: { context_length: 8192 } }, { id: "qwen-assistant", config: { context_length: 40192 } }];
    const twice = await fake((req) => (req.url === "/api/v1/models" ? { body: JSON.stringify({ models: [{ ...llm, loaded_instances: loaded }] }) } : { body: JSON.stringify({ data: [{ id: "qwen3.5-4b" }, { id: "qwen-assistant" }] }) }));
    expect((await listModels(at(twice.base))).map((m) => [m.id, m.context])).toEqual([["qwen3.5-4b", 8192], ["qwen-assistant", 40192]]);
    // Chargé seulement sous un autre nom : son nom d'origine n'a pas de fenêtre, il n'est pas chargé sous celui-là.
    loaded = [{ id: "qwen-assistant", config: { context_length: 40192 } }];
    const renamed = await fake((req) => (req.url === "/api/v1/models" ? { body: JSON.stringify({ models: [{ ...llm, loaded_instances: loaded }] }) } : { body: JSON.stringify({ data: [{ id: "qwen3.5-4b" }, { id: "qwen-assistant" }] }) }));
    expect((await listModels(at(renamed.base))).map((m) => [m.id, m.context])).toEqual([["qwen3.5-4b", undefined], ["qwen-assistant", 40192]]);
    // Un modèle qui n'est pas « entraîné pour les outils » en appelle quand même, à la façon de LM Studio : rien n'est affirmé.
    const plain = await fake((req) => (req.url === "/api/v1/models" ? { body: JSON.stringify({ models: [{ ...llm, capabilities: { vision: false, trained_for_tool_use: false } }] }) } : { body: JSON.stringify({ data: [open.data[0]] }) }));
    expect(await listModels(at(plain.base))).toEqual([{ id: "qwen3.5-4b", vision: false, size: 3398986144, note: "4.2B" }]);
    // Un autre serveur compatible (pas d'API de LM Studio) : la liste telle quelle, sans le modèle d'indexation reconnu à son nom.
    const other = await fake((req) => (req.url === "/v1/models" ? { body: JSON.stringify({ data: [{ id: "modele-a" }, { id: "bge-embedding-m3" }] }) } : { status: 404, body: JSON.stringify({ error: "Unexpected endpoint" }) }));
    expect(await listModels(at(other.base, "modele-a"))).toEqual([{ id: "modele-a" }]);
    // Un service en ligne joint par la même fiche n'est pas interrogé sur l'API de LM Studio.
    const online = resolveAiConfig({ connectors: { "openai-compatible": { url: "https://api.exemple.com/v1", model: "m" } } }, {}, () => null).connectors["openai-compatible"];
    const before = other.seen.length;
    await listModels(online, 2000, { base: `${other.base}/v1`, rule: "locale" });
    expect(other.seen.slice(before).map((s) => s.url)).toEqual(["/v1/models"]);
  });
});

describe("serveurs de modèles de la machine", () => {
  const port = (base: string) => Number(new URL(base).port);
  const [OLLAMA, STUDIO] = LOCAL_SERVERS;
  it("repère un Ollama et un LM Studio qui répondent, avec leur adresse et leurs modèles prêts à converser", async () => {
    // Deux modèles sur la machine ; un modèle d'indexation et un modèle qu'Ollama ne fait que relayer en ligne ne comptent pas.
    const tags = [{ name: "qwen3.5:4b" }, { name: "gemma4:e4b" }, { name: "nomic-embed-text:latest" }, { name: "modele:cloud", remote_model: "modele", remote_host: "https://ollama.com:443" }];
    const ollama = await fake((req) => (req.url === "/api/tags" ? { body: JSON.stringify({ models: tags }) } : { status: 404, body: "{}" }));
    const studio = await fake((req) => (req.url === "/api/v1/models" ? { body: JSON.stringify({ models: [{ type: "llm", key: "qwen3.5-4b" }, { type: "embedding", key: "text-embedding-nomic-embed-text-v1.5" }] }) } : { status: 404, body: "{}" }));
    const found = await findLocalServers("127.0.0.1", [{ ...OLLAMA, port: port(ollama.base) }, { ...STUDIO, port: port(studio.base) }], 800);
    expect(found).toEqual([
      { id: "ollama", provider: "ollama", name: "Ollama", url: ollama.base, models: 2 },
      { id: "lmstudio", provider: "openai-compatible", name: "LM Studio", url: `${studio.base}/v1`, models: 1 },
    ]);
    // Une question par serveur, sans clé ni rien du foyer.
    expect(ollama.seen.map((s) => [s.url, s.headers.authorization, Object.keys(s.body).length])).toEqual([["/api/tags", undefined, 0]]);
    expect(studio.seen.map((s) => [s.url, s.headers.authorization, Object.keys(s.body).length])).toEqual([["/api/v1/models", undefined, 0]]);
  });
  it("un Ollama sans modèle est trouvé quand même ; un autre programme au même port ne passe pas pour lui", async () => {
    const empty = await fake(() => ({ body: JSON.stringify({ models: [] }) }));
    expect(await findLocalServers("127.0.0.1", [{ ...OLLAMA, port: port(empty.base) }], 800)).toEqual([{ id: "ollama", provider: "ollama", name: "Ollama", url: empty.base, models: 0 }]);
    // Une page web, une autre API, une liste qui n'a pas la forme de celle de LM Studio.
    const page = await fake(() => ({ type: "text/html", body: "<!doctype html><title>Autre chose</title>" }));
    const api = await fake(() => ({ body: JSON.stringify({ ok: true }) }));
    const lookalike = await fake(() => ({ body: JSON.stringify({ models: [{ name: "pas-un-modele-de-lm-studio" }] }) }));
    for (const other of [page, api]) expect(await findLocalServers("127.0.0.1", [{ ...OLLAMA, port: port(other.base) }, { ...STUDIO, port: port(other.base) }], 800)).toEqual([]);
    expect(await findLocalServers("127.0.0.1", [{ ...STUDIO, port: port(lookalike.base) }], 800)).toEqual([]);
  });
  it("ne trouve rien quand rien n'écoute, quand le serveur se tait, ou hors de la machine et du réseau local", async () => {
    // Un port que personne n'écoute : celui d'un faux serveur déjà refermé.
    const closed = await fake(() => ({ body: "{}" }));
    const free = port(closed.base);
    await new Promise((done) => servers.splice(servers.length - 1, 1)[0].close(done));
    expect(await findLocalServers("127.0.0.1", [{ ...OLLAMA, port: free }, { ...STUDIO, port: free }], 300)).toEqual([]);
    const mute = await fake(() => "pendu");
    const started = Date.now();
    expect(await findLocalServers("127.0.0.1", [{ ...OLLAMA, port: port(mute.base) }], 150)).toEqual([]);
    expect(Date.now() - started).toBeLessThan(1500);
    // En clair, Pécule ne joint que la machine ou le réseau local : vers une adresse publique, aucune connexion n'est tentée.
    const tried = vi.spyOn(http, "request");
    try {
      expect(await findLocalServers("192.0.2.10", LOCAL_SERVERS, 150)).toEqual([]);
      expect(tried).not.toHaveBeenCalled();
      // (La même recherche vers la machine, elle, tente bien ses connexions : l'essai voit la différence.)
      await findLocalServers("127.0.0.1", [{ ...OLLAMA, port: free }], 150);
      expect(tried).toHaveBeenCalledTimes(1);
    } finally {
      tried.mockRestore();
    }
  });
});

describe("OpenRouter", () => {
  it("compte le coût que rend OpenRouter, sous son nom", async () => {
    const f = await fake(() => sse([{ choices: [{ delta: { content: "ok" }, finish_reason: "stop" }] }, { choices: [], usage: { prompt_tokens: 100, completion_tokens: 5, cost: 0.00042 } }]));
    const reply = await client("openrouter", f.base, "editeur/modele").ai.messages.create({ ...ASK, model: "editeur/modele", output_config: { effort: "low" } } as never);
    expect(reply.usage).toMatchObject({ input_tokens: 100, output_tokens: 5, cost_usd: 0.00042, label: "openrouter/editeur/modele" });
    expect(f.seen[0].body).toMatchObject({ reasoning: { effort: "low" } });
    expect(f.seen[0].body).not.toHaveProperty("stream_options");
  });
});

describe("Mistral et Gemini", () => {
  it("Mistral : un effort que le modèle ne prend pas est retiré d'après le détail du refus, et la clé refusée se dit", async () => {
    const f = await fake((req) =>
      "reasoning_effort" in req.body
        ? { status: 422, body: JSON.stringify({ object: "error", message: { detail: [{ type: "enum", loc: ["body", "reasoning_effort"], msg: "Input should be 'none' or 'high'" }] } }) }
        : sse([{ choices: [{ delta: { content: "ok" }, finish_reason: "stop" }], usage: { prompt_tokens: 9, completion_tokens: 1 } }]),
    );
    const reply = await client("mistral", f.base, "mistral-essai").ai.messages.create({ ...ASK, model: "mistral-essai", output_config: { effort: "low" } } as never);
    expect(reply).toMatchObject({ content: [{ type: "text", text: "ok" }], usage: { input_tokens: 9, output_tokens: 1, label: "mistral-essai" } });
    expect(f.seen.map((s) => s.body.reasoning_effort)).toEqual(["low", undefined]);
    expect(f.seen[0].body).not.toHaveProperty("stream_options");
    const refused = await fake(() => ({ status: 401, body: JSON.stringify({ detail: "Invalid API Key" }) }));
    const e = await client("mistral", refused.base).ai.messages.create(ASK).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(Anthropic.AuthenticationError);
    expect((e as Error).message).toContain("Invalid API Key");
  });
  it("Mistral : ne propose que les modèles qui conversent, avec ce qu'ils savent faire", async () => {
    const f = await fake(() => ({
      body: JSON.stringify({
        object: "list",
        data: [
          { id: "mistral-essai-grand", capabilities: { completion_chat: true, function_calling: true, vision: true }, max_context_length: 256000 },
          { id: "mistral-essai-petit", capabilities: { completion_chat: true, function_calling: true, vision: false }, max_context_length: 131072 },
          { id: "mistral-embed", capabilities: { completion_chat: false, function_calling: false, vision: false } },
          { id: "mistral-ocr-latest", capabilities: { completion_chat: false } },
          { id: "mistral-essai-grand", capabilities: { completion_chat: true, function_calling: true, vision: true } },
        ],
      }),
    }));
    expect(await listModels(client("mistral", f.base).c, 2000, { base: f.base, rule: "locale" })).toEqual([
      { id: "mistral-essai-grand", tools: true, vision: true, context: 256000 },
      { id: "mistral-essai-petit", tools: true, vision: false, context: 131072 },
    ]);
    expect(f.seen[0].url).toBe("/models");
    expect(f.seen[0].headers.authorization).toBe("Bearer cle-essai");
  });
  it("Gemini : les modèles de sa liste perdent leur début « models/ », et seuls ceux qui conversent sont proposés", async () => {
    const f = await fake(() => ({ body: JSON.stringify({ object: "list", data: [{ id: "models/gemini-essai-rapide", object: "model" }, { id: "models/gemini-embedding-essai" }, { id: "models/gemini-essai-flash-image" }, { id: "models/gemini-essai-live" }] }) }));
    expect(await listModels(client("gemini", f.base).c, 2000, { base: f.base, rule: "locale" })).toEqual([{ id: "gemini-essai-rapide" }]);
  });
  it("Gemini : une mauvaise clé, rendue comme une mauvaise demande dans une liste, garde son message", async () => {
    const f = await fake(() => ({ status: 400, body: JSON.stringify([{ error: { code: 400, message: "Please pass a valid API key", status: "INVALID_ARGUMENT" } }]) }));
    const e = await client("gemini", f.base, "gemini-essai").ai.messages.create({ ...ASK, model: "gemini-essai" }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(Anthropic.BadRequestError);
    expect((e as Error).message).toContain("Please pass a valid API key");
    expect(f.seen[0].body).toMatchObject({ stream_options: { include_usage: true } });
  });
  it("Gemini : la signature d'un appel d'outil fait l'aller et retour", async () => {
    const call = { id: "function-call-1", type: "function", function: { name: "get_overview", arguments: "{}" }, extra_content: { google: { thought_signature: "<Signature A>" } } };
    const f = await fake((_req, n) => (n === 1 ? sse([{ choices: [{ delta: { tool_calls: [call] }, finish_reason: "tool_calls" }] }]) : sse([{ choices: [{ delta: { content: "Voilà." }, finish_reason: "stop" }] }])));
    const { ai } = client("gemini", f.base, "gemini-essai");
    const tools = [{ name: "get_overview", description: "Vue d'ensemble", input_schema: { type: "object" as const, properties: {} } }];
    const first = await ai.messages.create({ ...ASK, model: "gemini-essai", tools });
    expect(first.stop_reason).toBe("tool_use");
    await ai.messages.create({ ...ASK, model: "gemini-essai", tools, messages: [...ASK.messages, { role: "assistant", content: first.content as never }, { role: "user", content: [{ type: "tool_result", tool_use_id: "function-call-1", content: "{}" }] }] });
    const replayed = (f.seen[1].body.messages as { role: string; tool_calls?: unknown[] }[]).find((m) => m.role === "assistant");
    expect(replayed?.tool_calls).toEqual([call]);
  });
});

describe("OpenAI (API Responses)", () => {
  it("parle l'API Responses et rend l'appel d'outil au format de Claude", async () => {
    const call = { type: "function_call", id: "fc_1", call_id: "call_7", name: "get_overview", arguments: '{"mois":"2026-10"}' };
    const f = await fake(() =>
      sse(
        [
          { type: "response.created", response: { id: "resp_1" } },
          { type: "response.output_item.done", output_index: 0, item: call },
          { type: "response.completed", response: { id: "resp_1", status: "completed", output: [call], usage: { input_tokens: 900, output_tokens: 40, input_tokens_details: { cached_tokens: 600 } } } },
        ],
        false,
      ),
    );
    const { ai } = client("openai", f.base, "gpt-essai");
    const reply = await ai.messages.create({ ...ASK, model: "gpt-essai", tools: [{ name: "get_overview", description: "Vue d'ensemble", input_schema: { type: "object", properties: {} } }] });
    expect(reply).toMatchObject({ stop_reason: "tool_use", content: [{ type: "tool_use", id: "call_7", name: "get_overview", input: { mois: "2026-10" } }], usage: { input_tokens: 300, cache_read_input_tokens: 600, label: "gpt-essai" } });
    expect(f.seen[0].url).toBe("/responses");
    expect(f.seen[0].body).toMatchObject({ store: false, stream: true, tools: [{ type: "function", name: "get_overview", strict: false }] });
  });
  it("rend l'échec annoncé au milieu d'une réponse comme une erreur du fournisseur", async () => {
    const f = await fake(() => sse([{ type: "response.failed", response: { error: { code: "server_error", message: "Panne chez le fournisseur" } } }], false));
    const e = await wireClient(client("openai", f.base).c, { ...QUICK, maxRetries: 0 }, { base: f.base, rule: "locale" }).messages.create(ASK).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(Anthropic.InternalServerError);
    expect((e as Error).message).toContain("Panne chez le fournisseur");
  });
});

describe("Ollama", () => {
  const done = { message: { role: "assistant", content: "" }, done: true, done_reason: "stop", prompt_eval_count: 20, eval_count: 6 };
  it("règle la fenêtre de contexte, lit les lignes du flux et ne compte rien à l'appel", async () => {
    const f = await fake(() => ndjson([{ message: { role: "assistant", content: "Bonjour" }, done: false }, done]));
    const c = resolveAiConfig({ connectors: { ollama: { url: f.base, model: "modele:4b", context: 16384 } } }, {}, () => null).connectors.ollama;
    const reply = await wireClient(c, QUICK).messages.create({ ...ASK, model: "modele:4b" });
    expect(reply).toMatchObject({ content: [{ type: "text", text: "Bonjour" }], usage: { input_tokens: 20, output_tokens: 6, label: "ollama/modele:4b" } });
    expect(f.seen[0].url).toBe("/api/chat");
    expect(f.seen[0].headers.authorization).toBeUndefined();
    expect(f.seen[0].body).toMatchObject({ options: { num_ctx: 16384, num_predict: 200 }, truncate: false, stream: true });
  });
  it("un flux qui s'arrête sans son dernier morceau est une erreur, pas une réponse", async () => {
    const f = await fake(() => ndjson([{ message: { role: "assistant", content: "Bonj" }, done: false }]));
    const c = resolveAiConfig({ connectors: { ollama: { url: f.base, model: "modele:4b" } } }, {}, () => null).connectors.ollama;
    await expect(wireClient(c, { ...QUICK, maxRetries: 0 }).messages.create(ASK)).rejects.toBeInstanceOf(Anthropic.APIConnectionError);
  });
  it("dit au membre ce qui tient au réglage : contexte trop petit, modèle sans outils", async () => {
    const small = await fake(() => ({ status: 400, body: JSON.stringify({ error: "request (6014 tokens) exceeds the available context size (4096 tokens), try increasing it" }) }));
    const c = resolveAiConfig({ connectors: { ollama: { url: small.base, model: "modele:4b", context: 4096 } } }, {}, () => null).connectors.ollama;
    const e = await wireClient(c, QUICK).messages.create(ASK).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(AiNotice);
    expect((e as AiNotice).vars).toEqual({ n: 4096 });
    const noTools = await fake(() => ({ status: 400, body: JSON.stringify({ error: "registry.ollama.ai/library/modele:4b does not support tools" }) }));
    const c2 = resolveAiConfig({ connectors: { ollama: { url: noTools.base, model: "modele:4b" } } }, {}, () => null).connectors.ollama;
    const e2 = await wireClient(c2, QUICK).messages.create(ASK).catch((x: unknown) => x);
    expect((e2 as AiNotice).vars).toEqual({ modele: "modele:4b" });
  });
  it("garde pour une panne une erreur annoncée au milieu de la réponse, même si elle parle de longueur", async () => {
    // Une erreur de lecture d'Ollama, pas une fenêtre trop petite : reprise une fois, puis rendue telle quelle.
    const broken = await fake(() => ndjson([{ error: "error reading llm response: bufio.Scanner: token too long" }]));
    const c = resolveAiConfig({ connectors: { ollama: { url: broken.base, model: "modele:4b" } } }, {}, () => null).connectors.ollama;
    const e = await wireClient(c, QUICK).messages.create(ASK).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(Anthropic.APIError);
    expect(e).not.toBeInstanceOf(AiNotice);
    expect(broken.seen).toHaveLength(2);
  });
  it("signale un modèle qu'Ollama ne fait que relayer en ligne", async () => {
    const f = await fake(() => ({ body: JSON.stringify({ models: [{ name: "qwen3.5:4b", capabilities: ["completion", "tools"] }, { name: "modele:cloud", capabilities: ["completion", "tools"], remote_model: "modele", remote_host: "https://ollama.com:443" }] }) }));
    const c = resolveAiConfig({ connectors: { ollama: { url: f.base, model: "qwen3.5:4b" } } }, {}, () => null).connectors.ollama;
    expect(await listModels(c)).toEqual([{ id: "modele:cloud", tools: true, vision: false, remote: true }, { id: "qwen3.5:4b", tools: true, vision: false }]);
  });
  it("liste les modèles installés avec ce qu'ils savent faire, sans ceux qui ne servent qu'à indexer", async () => {
    const f = await fake(() => ({
      body: JSON.stringify({
        models: [
          { name: "modele-vision:4b", size: 3_300_000_000, capabilities: ["completion", "vision"], details: { parameter_size: "3.9B" } },
          { name: "modele-outils:4b", size: 2_500_000_000, capabilities: ["completion", "tools", "thinking"], details: { parameter_size: "4.0B" } },
          { name: "nomic-embed-text:latest", size: 270_000_000, capabilities: ["embedding"] },
          { name: "ancien:7b", size: 4_000_000_000 },
        ],
      }),
    }));
    const c = resolveAiConfig({ connectors: { ollama: { url: f.base, model: "modele-outils:4b" } } }, {}, () => null).connectors.ollama;
    expect(await listModels(c)).toEqual([
      { id: "ancien:7b", size: 4_000_000_000 },
      { id: "modele-outils:4b", tools: true, vision: false, size: 2_500_000_000, note: "4.0B" },
      { id: "modele-vision:4b", tools: false, vision: true, size: 3_300_000_000, note: "3.9B" },
    ]);
    expect(f.seen[0].url).toBe("/api/tags");
  });
  it("refuse de joindre en clair une adresse qui n'est pas locale", async () => {
    const c = resolveAiConfig({ connectors: { ollama: { url: "https://ollama.exemple.com", model: "modele:4b" } } }, {}, () => null).connectors.ollama;
    const e = await wireClient({ ...c, url: "http://8.8.8.8:11434" }, { ...QUICK, maxRetries: 0 }).messages.create(ASK).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(Anthropic.APIConnectionError);
    expect((e as Error).cause).toMatchObject({ reason: "clair" });
  });
});
