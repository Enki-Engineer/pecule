import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveAiConfig, type StoredAiConfig } from "../lib/ai-providers.ts";
import { resolveVoiceConfig, type StoredVoiceConfig, type VoiceService } from "../lib/voice-services.ts";
import { VoiceError, listen, openrouterListen, openrouterSpeech, speak, voices } from "./voice-services.ts";

/*
 * Les services vocaux, contre de faux serveurs qui répondent aux formes de leurs documentations : formulaire avec le
 * fichier pour écouter, demande JSON pour parler (le son en octets, ou en base64 chez Mistral). Aucun vrai service
 * n'est appelé.
 */

type Seen = { method: string; url: string; headers: http.IncomingHttpHeaders; body: Buffer };
type Answer = (req: Seen, n: number) => { status?: number; type?: string; body: string | Buffer };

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

async function fake(answer: Answer): Promise<{ base: string; seen: Seen[] }> {
  const seen: Seen[] = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const got = { method: req.method ?? "", url: req.url ?? "", headers: req.headers, body: Buffer.concat(chunks) };
      seen.push(got);
      const a = answer(got, seen.length);
      res.writeHead(a.status ?? 200, { "Content-Type": a.type ?? "application/json" });
      res.end(a.body);
    });
  });
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return { base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen };
}

const open = (s: string) => (s.startsWith("ok:") ? s.slice(3) : null);
const AI: StoredAiConfig = { connectors: { foundry: { url: "https://ressource-ia-0001.services.ai.azure.com/anthropic", key: "ok:cle-foundry" }, openrouter: { key: "ok:sk-or-essai" }, mistral: { key: "ok:cle-mistral" } } };
const setup = (id: VoiceService, stored: StoredVoiceConfig = {}) => resolveVoiceConfig(stored, resolveAiConfig(AI, {}, open), {}, open).services[id];

/** Champs d'un formulaire envoyé, sans son fichier. */
const fields = (req: Seen) => Object.fromEntries([...req.body.toString("latin1").matchAll(/name="([a-z_]+)"\r\n\r\n([^\r]*)\r\n/g)].map((m) => [m[1], m[2]]));
const fileName = (req: Seen) => /name="file"; filename="([^"]+)"/.exec(req.body.toString("latin1"))?.[1];
const WAV = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WAVEfmt "), Buffer.alloc(120, 1)]);
const MP3 = Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x00]), Buffer.alloc(120, 2)]);
const QUESTION = Buffer.alloc(2000, 7);

describe("écouter", () => {
  it("OpenRouter : un formulaire avec le fichier, le modèle et la langue ; le coût qu'il rend est compté", async () => {
    const f = await fake(() => ({ body: JSON.stringify({ text: " Combien avons-nous dépensé en courses ? ", usage: { seconds: 3, cost: 0.000175 } }) }));
    const heard = await listen(setup("openrouter"), QUESTION, "audio/webm;codecs=opus", "fr", { base: f.base });
    expect(heard).toMatchObject({ text: "Combien avons-nous dépensé en courses ?", model: "mistralai/voxtral-mini-transcribe-3-0", usd: 0.000175 });
    expect(f.seen[0]).toMatchObject({ method: "POST", url: "/audio/transcriptions" });
    expect(f.seen[0].headers.authorization).toBe("Bearer sk-or-essai");
    expect(f.seen[0].headers["content-type"]).toMatch(/^multipart\/form-data/);
    expect(fields(f.seen[0])).toEqual({ language: "fr", model: "mistralai/voxtral-mini-transcribe-3-0" });
    expect(fileName(f.seen[0])).toBe("question.webm");
  });
  it("Mistral : le même formulaire, et un coût estimé d'après la durée qu'il annonce", async () => {
    const f = await fake(() => ({ body: JSON.stringify({ model: "voxtral-mini-transcribe-3", text: "Bonjour", language: "fr", usage: { prompt_audio_seconds: 30, prompt_tokens: 4, completion_tokens: 2, total_tokens: 6 } }) }));
    const heard = await listen(setup("mistral"), QUESTION, "audio/mp4", "fr", { base: f.base });
    expect(heard.text).toBe("Bonjour");
    expect(heard.usd).toBeCloseTo(0.003, 6);
    expect(fields(f.seen[0])).toEqual({ language: "fr", model: "voxtral-mini-transcribe-3" });
    expect(fileName(f.seen[0])).toBe("question.mp4");
    expect(f.seen[0].headers.authorization).toBe("Bearer cle-mistral");
  });
  it("un serveur de voix à soi : sans clé, et sans rien compter", async () => {
    const f = await fake(() => ({ body: JSON.stringify({ text: "Bonjour" }) }));
    const s = setup("openai-compatible", { services: { "openai-compatible": { url: f.base, stt: "transcription-locale", tts: "lecture-locale", voices: ["voix-a"] } } });
    const heard = await listen(s, QUESTION, "audio/webm", "de");
    expect(heard).toMatchObject({ text: "Bonjour", usd: 0, model: "transcription-locale" });
    expect(f.seen[0].url).toBe("/v1/audio/transcriptions");
    expect(f.seen[0].headers.authorization).toBeUndefined();
    expect(fields(f.seen[0])).toEqual({ language: "de", model: "transcription-locale" });
  });
  it("Foundry : la clé de la ressource, la langue, et une seconde tentative quand le quota est atteint", async () => {
    const f = await fake((_req, n) => (n === 1 ? { status: 429, body: "{}" } : { body: JSON.stringify({ text: "Bonjour", usage: { input_tokens: 100, output_tokens: 10, input_token_details: { audio_tokens: 90, text_tokens: 10 } } }) }));
    const heard = await listen(setup("foundry"), QUESTION, "audio/webm", "fr", { base: f.base });
    expect(heard).toMatchObject({ text: "Bonjour", model: "gpt-transcribe", inputTokens: 100, outputTokens: 10 });
    expect(heard.usd).toBeGreaterThan(0);
    expect(f.seen).toHaveLength(2);
    expect(f.seen[1].headers["api-key"]).toBe("cle-foundry");
    expect(fields(f.seen[1])).toEqual({ language: "fr" });
  }, 10_000);
  it("dit ce qui a manqué, sans recopier un corps d'erreur quelconque", async () => {
    const refused = await fake(() => ({ status: 401, body: JSON.stringify({ error: { message: "No auth credentials found" } }) }));
    const e = await listen(setup("openrouter"), QUESTION, "audio/webm", "fr", { base: refused.base }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(VoiceError);
    expect(e).toMatchObject({ what: "ecoute", status: 401, detail: "No auth credentials found" });
    const page = await fake(() => ({ status: 500, type: "text/html", body: "<html>console d'administration</html>" }));
    expect(await listen(setup("openrouter"), QUESTION, "audio/webm", "fr", { base: page.base }).catch((x: unknown) => x)).toMatchObject({ status: 500, detail: "" });
  });
  it("un serveur de voix en clair hors du réseau local n'est pas joint", async () => {
    const s = { ...setup("openai-compatible"), url: "http://8.8.8.8:8000/v1", stt: "t", tts: "l", voices: ["v"] };
    expect(await listen(s, QUESTION, "audio/webm", "fr").catch((x: unknown) => x)).toMatchObject({ what: "ecoute", status: null });
  });
});

describe("parler", () => {
  it("un serveur compatible OpenAI : une demande JSON, le son en retour ; le WAV quand il ne rend pas de MP3", async () => {
    const f = await fake((req) => ((JSON.parse(req.body.toString()) as { response_format: string }).response_format === "mp3" ? { status: 400, body: JSON.stringify({ detail: "response_format mp3 non pris en charge" }) } : { type: "audio/wav", body: WAV }));
    const s = setup("openai-compatible", { services: { "openai-compatible": { url: f.base, stt: "t", tts: "lecture-locale", voices: ["voix-a", "voix-b"] } } });
    const spoken = await speak(s, "Bonjour Alex.", "voix-b");
    expect(spoken).toMatchObject({ mime: "audio/wav", model: "lecture-locale", usd: 0 });
    expect(spoken.audio.equals(WAV)).toBe(true);
    expect(f.seen.map((r) => JSON.parse(r.body.toString()) as object)).toEqual([
      { model: "lecture-locale", input: "Bonjour Alex.", voice: "voix-b", response_format: "mp3" },
      { model: "lecture-locale", input: "Bonjour Alex.", voice: "voix-b", response_format: "wav" },
    ]);
    expect(f.seen[0].url).toBe("/v1/audio/speech");
  });
  it("Mistral : la voix se nomme voice_id, et le son revient en base64", async () => {
    const f = await fake(() => ({ body: JSON.stringify({ audio_data: WAV.toString("base64") }) }));
    const spoken = await speak(setup("mistral"), "Bonjour Alex.", "fr_marie_neutral", { base: f.base });
    expect(spoken.mime).toBe("audio/wav");
    expect(spoken.audio.equals(WAV)).toBe(true);
    expect(spoken.usd).toBeGreaterThan(0);
    expect(JSON.parse(f.seen[0].body.toString())).toEqual({ model: "voxtral-mini-tts-3-0", input: "Bonjour Alex.", voice_id: "fr_marie_neutral", response_format: "wav" });
    expect(f.seen[0].headers.authorization).toBe("Bearer cle-mistral");
    const empty = await fake(() => ({ body: "{}" }));
    expect(await speak(setup("mistral"), "Bonjour.", "fr_marie_neutral", { base: empty.base }).catch((x: unknown) => x)).toMatchObject({ what: "parole" });
  });
  it("OpenRouter : le format que son catalogue annonce pour le modèle", async () => {
    const catalogue = { data: [{ id: "editeur/voix-wav", output_modalities: [{ type: "speech", supported_parameters: { voice: { type: "enum", values: ["Zephyr"] }, response_format: { type: "enum", values: ["pcm", "wav"] } } }] }] };
    const f = await fake((req) => (req.url === "/audio/speech/models" ? { body: JSON.stringify(catalogue) } : { type: "audio/wav", body: WAV }));
    const s = setup("openrouter", { services: { openrouter: { tts: "editeur/voix-wav" } } });
    await speak(s, "Bonjour.", "Zephyr", { base: f.base });
    expect(JSON.parse(f.seen.find((r) => r.url === "/audio/speech")!.body.toString())).toEqual({ model: "editeur/voix-wav", input: "Bonjour.", voice: "Zephyr", response_format: "wav" });
  });
  it("Foundry : une demande SSML dans la langue de la voix, le MP3 en retour", async () => {
    const f = await fake(() => ({ type: "audio/mpeg", body: MP3 }));
    const spoken = await speak(setup("foundry"), "Bonjour <Alex> & Camille.", "vivienne", { base: f.base });
    expect(spoken).toMatchObject({ mime: "audio/mpeg", model: "fr-FR-Vivienne:DragonHDLatestNeural" });
    expect(f.seen[0].headers["ocp-apim-subscription-key"]).toBe("cle-foundry");
    expect(f.seen[0].body.toString()).toContain('xml:lang="fr-FR"');
    expect(f.seen[0].body.toString()).toContain("Bonjour &lt;Alex&gt; &amp; Camille.");
    expect(await speak(setup("foundry"), "Bonjour.", "voix-inconnue", { base: f.base }).catch((x: unknown) => x)).toMatchObject({ what: "parole" });
  });
});

describe("où partent les demandes des services à adresse fixe", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("Foundry et Mistral : leurs adresses, leurs en-têtes, par fetch et sans redirection suivie", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal("fetch", (url: URL, init: RequestInit) => {
      calls.push({ url: String(url), init });
      const u = String(url);
      if (u.includes("/audio/transcriptions")) return Promise.resolve(Response.json({ text: "Bonjour" }));
      if (u.includes("cognitiveservices")) return Promise.resolve(new Response(new Uint8Array(MP3), { headers: { "Content-Type": "audio/mpeg" } }));
      return Promise.resolve(Response.json({ audio_data: WAV.toString("base64") }));
    });
    await listen(setup("foundry"), QUESTION, "audio/webm", "fr");
    await speak(setup("foundry"), "Bonjour.", "vivienne");
    await listen(setup("mistral"), QUESTION, "audio/webm", "fr");
    await speak(setup("mistral"), "Bonjour.", "fr_marie_neutral");
    expect(calls.map((c) => c.url)).toEqual([
      "https://ressource-ia-0001.openai.azure.com/openai/deployments/gpt-transcribe/audio/transcriptions?api-version=2025-03-01-preview",
      "https://ressource-ia-0001.cognitiveservices.azure.com/tts/cognitiveservices/v1",
      "https://api.mistral.ai/v1/audio/transcriptions",
      "https://api.mistral.ai/v1/audio/speech",
    ]);
    expect(calls.every((c) => c.init.redirect === "manual" && c.init.method === "POST")).toBe(true);
    expect(calls[0].init.headers).toMatchObject({ "api-key": "cle-foundry" });
    expect((calls[0].init.headers as Record<string, string>)["Content-Type"]).toMatch(/^multipart\/form-data; boundary=/);
    expect(calls[1].init.headers).toMatchObject({ "Ocp-Apim-Subscription-Key": "cle-foundry", "Content-Type": "application/ssml+xml" });
    expect(calls[2].init.headers).toMatchObject({ Authorization: "Bearer cle-mistral" });
  });
  it("une redirection n'est pas suivie : c'est un échec, la clé ne part pas ailleurs", async () => {
    let n = 0;
    vi.stubGlobal("fetch", () => {
      n++;
      return Promise.resolve(new Response(null, { status: 307, headers: { Location: "https://ailleurs.exemple.com/" } }));
    });
    expect(await speak(setup("mistral"), "Bonjour.", "fr_marie_neutral").catch((x: unknown) => x)).toMatchObject({ what: "parole", status: 307 });
    expect(n).toBe(1);
  });
});

describe("voix proposées", () => {
  const catalogue = {
    data: [
      { id: "mistralai/voxtral-mini-tts-3-0", output_modalities: [{ type: "speech", supported_parameters: { voice: { type: "enum", values: ["en_paul_neutral", "fr_marie_neutral", "fr_marie_happy", "voice_478"] }, response_format: { type: "enum", values: ["mp3", "pcm"] } } }] },
      { id: "editeur/son-brut", output_modalities: [{ type: "speech", supported_parameters: { voice: { type: "enum", values: ["a"] }, response_format: { type: "enum", values: ["pcm"] } } }] },
    ],
  };
  it("OpenRouter : celles du modèle, dans la langue du membre ; un modèle qui ne rend que du son brut n'est pas proposé", async () => {
    const f = await fake((req) => (req.url.startsWith("/models") ? { body: JSON.stringify({ data: [{ id: "editeur/transcription-a" }, { id: "editeur/transcription-b" }] }) } : { body: JSON.stringify(catalogue) }));
    expect(await voices(setup("openrouter"), "fr", null, { base: f.base })).toEqual([
      { id: "fr_marie_neutral", label: "fr_marie_neutral" },
      { id: "fr_marie_happy", label: "fr_marie_happy" },
    ]);
    expect(await voices(setup("openrouter"), "en", null, { base: f.base })).toEqual([{ id: "en_paul_neutral", label: "en_paul_neutral" }]);
    expect((await openrouterSpeech({ base: f.base })).map((m) => m.id)).toEqual(["mistralai/voxtral-mini-tts-3-0"]);
    expect(await openrouterListen({ base: f.base })).toEqual(["editeur/transcription-a", "editeur/transcription-b"]);
  });
  it("Mistral : celles de sa liste qui parlent la langue, sous leur nom ; à défaut de liste, celles de sa documentation", async () => {
    const f = await fake(() => ({ body: JSON.stringify({ items: [{ id: "id-1", slug: "fr_marie_neutral", name: "Marie", languages: ["fr"] }, { id: "id-2", slug: "gb_jane_neutral", name: "Jane", languages: ["en-GB"] }, { id: "id-3", slug: "voix_du_foyer", name: "Camille", languages: [] }], total: 3 }) }));
    expect(await voices(setup("mistral"), "fr", null, { base: f.base })).toEqual([{ id: "fr_marie_neutral", label: "Marie" }]);
    expect(await voices(setup("mistral"), "en", null, { base: f.base })).toEqual([{ id: "gb_jane_neutral", label: "Jane" }]);
    expect(f.seen[0]).toMatchObject({ method: "GET", url: "/audio/voices" });
    const down = await fake(() => ({ status: 500, body: "{}" }));
    expect(await voices(setup("mistral"), "fr", null, { base: down.base })).toEqual([{ id: "fr_marie_neutral", label: "fr_marie_neutral" }]);
  });
  it("un catalogue illisible est un échec, pas une liste vide", async () => {
    const page = await fake(() => ({ type: "text/html", body: "<html>maintenance</html>" }));
    expect(await openrouterSpeech({ base: page.base }).catch((x: unknown) => x)).toMatchObject({ what: "voix", detail: { texte: "réponse illisible" } });
    expect(await openrouterListen({ base: page.base }).catch((x: unknown) => x)).toBeInstanceOf(VoiceError);
    // Pour qui demande ses voix : aucune d'OpenRouter, celles de sa documentation pour Mistral — et la demande suivante réessaie.
    expect(await voices(setup("openrouter"), "fr", null, { base: page.base })).toEqual([]);
    expect(await voices(setup("mistral"), "fr", null, { base: page.base })).toEqual([{ id: "fr_marie_neutral", label: "fr_marie_neutral" }]);
  });
  it("les voix saisies à la main l'emportent ; Foundry propose ses voix Azure, celle de l'hébergement d'abord", async () => {
    const typed = setup("mistral", { services: { mistral: { voices: ["fr_marie_happy", "en_paul_neutral"] } } });
    expect(await voices(typed, "fr")).toEqual([{ id: "fr_marie_happy", label: "fr_marie_happy" }]);
    const azure = await voices(setup("foundry"), "fr", "remy");
    expect(azure.map((v) => v.id)).toEqual(["remy", "vivienne", "denise", "henri"]);
    expect(azure[0]).toMatchObject({ label: "Rémy" });
    expect((await voices(setup("foundry"), "de")).map((v) => v.id)).toEqual(["seraphina", "florian", "katja", "conrad"]);
    expect(await voices(setup("openai-compatible"), "fr")).toEqual([]);
  });
});
