import { describe, expect, it } from "vitest";
import { resolveAiConfig, type StoredAiConfig } from "./ai-providers.ts";
import { VOICE_SERVICES, VOICE_SERVICE_INFO, VOICE_SERVICE_SPEC, audioExtension, audioMime, parseVoices, pickVoice, resolveVoiceConfig, voiceLanguage, voiceStatusOf, voiceToCheck, voicesForLang, type StoredVoiceConfig } from "./voice-services.ts";

const open = (s: string) => (s.startsWith("ok:") ? s.slice(3) : null);
const FOUNDRY = { url: "https://ressource-ia-0001.services.ai.azure.com/anthropic", key: "ok:cle-foundry" };
const voice = (ai: StoredAiConfig, stored: StoredVoiceConfig = {}, host: { stt?: string } = {}) => resolveVoiceConfig(stored, resolveAiConfig(ai, {}, open), host, open);

describe("qui écoute et qui parle", () => {
  it("tant que personne n'a choisi, la ressource Foundry si elle est réglée — comme avant qu'on puisse choisir", () => {
    const ollama = { url: "localhost", model: "modele:4b" };
    expect(voice({ provider: "foundry", connectors: { foundry: FOUNDRY } })).toMatchObject({ choice: null, active: "foundry" });
    expect(voice({ provider: "ollama", connectors: { ollama, foundry: FOUNDRY } }).active).toBe("foundry");
    expect(voice({ provider: "anthropic", connectors: { anthropic: { key: "ok:sk-ant-x" }, foundry: FOUNDRY } }).active).toBe("foundry");
    // Sans elle, personne : le mode vocal est coupé, et l'écran le dit.
    const none = voice({ provider: "ollama", connectors: { ollama } });
    expect(none).toMatchObject({ choice: null, active: null });
    expect(voiceStatusOf(none).enabled).toBe(false);
  });
  it("changer de fournisseur d'IA ne déplace jamais la voix : un autre service ne sert que choisi par son nom", () => {
    // Le fournisseur d'IA sait écouter et parler, sa clé est là : la voix reste à Foundry, ou reste coupée.
    const mistral = { key: "ok:cle" };
    const openrouter = { key: "ok:sk-or-x", model: "editeur/modele" };
    expect(voice({ provider: "mistral", connectors: { mistral, foundry: FOUNDRY } })).toMatchObject({ choice: null, active: "foundry" });
    expect(voice({ provider: "openrouter", connectors: { openrouter, foundry: FOUNDRY } }).active).toBe("foundry");
    const off = voice({ provider: "mistral", connectors: { mistral } });
    expect(off.active).toBeNull();
    // Il est prêt, lui : l'écran peut le proposer.
    expect(off.services.mistral.ready).toBe(true);
    expect(voice({ provider: "openrouter", connectors: { openrouter } }).active).toBeNull();
  });
  it("un service choisi par son nom l'emporte, même quand le fournisseur d'IA en a un", () => {
    const c = voice({ provider: "foundry", connectors: { foundry: FOUNDRY, mistral: { key: "ok:cle" } } }, { service: "mistral" });
    expect(c).toMatchObject({ choice: "mistral", active: "mistral" });
    expect(c.services.mistral).toMatchObject({ ready: true, keyFrom: "mistral", stt: "voxtral-mini-transcribe-3", tts: "voxtral-mini-tts-3-0" });
    // Choisi mais incomplet : il reste choisi, et rien ne parle à sa place.
    const incomplete = voice({ provider: "foundry", connectors: { foundry: FOUNDRY } }, { service: "openrouter" });
    expect(incomplete.active).toBe("openrouter");
    expect(incomplete.services.openrouter).toMatchObject({ ready: false, missing: "cle" });
    expect(voiceStatusOf(incomplete).enabled).toBe(false);
    // Choisi par son nom, il le reste quand le fournisseur d'IA change.
    expect(voice({ provider: "ollama", connectors: { ollama: { url: "localhost", model: "m" }, foundry: FOUNDRY, mistral: { key: "ok:cle" } } }, { service: "mistral" }).active).toBe("mistral");
    expect(voice({}, { service: "ailleurs" }).choice).toBeNull();
    expect(voice({}, { service: "auto" }).choice).toBeNull();
  });
  it("le mode vocal se coupe par un choix, « aucun » : plus personne n'écoute, pas même la ressource Foundry", () => {
    const off = voice({ provider: "foundry", connectors: { foundry: FOUNDRY, mistral: { key: "ok:cle" } } }, { service: "aucun" });
    expect(off).toMatchObject({ choice: "aucun", active: null });
    expect(off.services.foundry.ready).toBe(true);
    expect(voiceStatusOf(off)).toMatchObject({ enabled: false, choice: "aucun" });
    expect(voiceStatusOf(off).services.every((s) => !s.active)).toBe(true);
  });
  it("avant d'enregistrer, le service qui servira est vérifié quand on le choisit ou qu'on le modifie — pas un service en réserve, ni l'arrêt", () => {
    const ai = { provider: "foundry" as const, connectors: { foundry: FOUNDRY, mistral: { key: "ok:cle" } } };
    const local = { url: "localhost:8000", stt: "t", tts: "l", voices: ["v"] };
    // Choisir un service : c'est lui qui est vérifié, complet ou non.
    expect(voiceToCheck(voice(ai, { service: "mistral" }), { choice: "mistral", edited: false })?.id).toBe("mistral");
    expect(voiceToCheck(voice(ai, { service: "openrouter" }), { choice: "openrouter", edited: false })).toMatchObject({ id: "openrouter", missing: "cle" });
    // Modifier celui qui sert, choisi ou pris d'office : vérifié. Le rouvrir sans rien changer : non.
    expect(voiceToCheck(voice(ai, { services: { foundry: { stt: "autre" } } }), { service: "foundry", edited: true })?.id).toBe("foundry");
    expect(voiceToCheck(voice(ai), { service: "foundry", edited: false })).toBeNull();
    // Le rendre incomplet reste une modification à vérifier : elle sera refusée, le mode vocal ne se coupe pas sur une faute de frappe.
    expect(voiceToCheck(voice(ai, { service: "openai-compatible", services: { "openai-compatible": { ...local, url: "" } } }), { service: "openai-compatible", edited: true })).toMatchObject({ missing: "adresse" });
    // Un service en réserve s'enregistre tel quel ; couper le mode vocal n'essaie rien.
    expect(voiceToCheck(voice(ai, { services: { "openai-compatible": local } }), { service: "openai-compatible", edited: true })).toBeNull();
    expect(voiceToCheck(voice(ai, { service: "aucun" }), { choice: "aucun", edited: false })).toBeNull();
    expect(voiceToCheck(voice(ai, { service: "aucun", services: { foundry: { stt: "autre" } } }), { service: "foundry", edited: true })).toBeNull();
  });
  it("Foundry demande une ressource Azure (pas une passerelle), sa clé et un déploiement de transcription", () => {
    expect(voice({ connectors: { foundry: FOUNDRY } }).services.foundry).toMatchObject({ ready: true, resource: "ressource-ia-0001", stt: "gpt-transcribe", tts: "", keyFrom: "foundry" });
    expect(voice({ connectors: { foundry: FOUNDRY } }, {}, { stt: "transcription-du-foyer" }).services.foundry.stt).toBe("transcription-du-foyer");
    expect(voice({ connectors: { foundry: FOUNDRY } }, { services: { foundry: { stt: "autre" } } }, { stt: "transcription-du-foyer" }).services.foundry.stt).toBe("autre");
    expect(voice({ connectors: { foundry: { url: "https://apim.exemple.com/claude/anthropic", key: "ok:k" } } }).services.foundry).toMatchObject({ ready: false, missing: "ressource" });
    expect(voice({ connectors: { foundry: { url: FOUNDRY.url } } }).services.foundry).toMatchObject({ ready: false, missing: "cle" });
  });
  it("un hébergement qui vide AI_STT_DEPLOYMENT ne veut pas de la voix par Foundry, tant qu'un déploiement n'est pas saisi", () => {
    const off = voice({ connectors: { foundry: FOUNDRY } }, {}, { stt: "" });
    expect(off.services.foundry).toMatchObject({ ready: false, missing: "modeles", stt: "" });
    expect(off.active).toBeNull();
    expect(voice({ connectors: { foundry: FOUNDRY } }, { services: { foundry: { stt: "transcription-du-foyer" } } }, { stt: "" })).toMatchObject({ active: "foundry" });
  });
  it("un serveur de voix à soi a son adresse, sa clé facultative, ses deux modèles et au moins une voix", () => {
    const own = (s: object) => voice({}, { services: { "openai-compatible": s } }).services["openai-compatible"];
    expect(own({})).toMatchObject({ ready: false, missing: "adresse", keyFrom: null });
    expect(own({ url: "localhost:8000" })).toMatchObject({ ready: false, missing: "modeles", url: "http://localhost:8000/v1" });
    expect(own({ url: "localhost:8000", stt: "transcription", tts: "lecture" })).toMatchObject({ ready: false, missing: "modeles" });
    expect(own({ url: "localhost:8000", stt: "transcription", tts: "lecture", voices: ["voix-a", " voix-b ", "voix-a", ""] })).toMatchObject({ ready: true, key: null, voices: ["voix-a", "voix-b"] });
    expect(own({ url: "localhost:8000", stt: "t", tts: "l", voices: ["v"], key: "ok:cle-du-serveur" })).toMatchObject({ key: "cle-du-serveur", keyUnreadable: false });
    // Une clé enregistrée qui ne se lit plus manque : la demande ne part pas sans elle.
    expect(own({ url: "localhost:8000", stt: "t", tts: "l", voices: ["v"], key: "illisible" })).toMatchObject({ key: null, keyUnreadable: true, ready: false, missing: "cle" });
  });
  it("l'état envoyé à l'écran ne contient aucune clé", () => {
    const status = voiceStatusOf(voice({ provider: "mistral", connectors: { mistral: { key: "ok:cle-secrete" } } }, { service: "mistral", services: { "openai-compatible": { url: "localhost:8000", stt: "t", tts: "l", voices: ["v"], key: "ok:autre-secret" } } }));
    expect(JSON.stringify(status)).not.toMatch(/cle-secrete|autre-secret/);
    expect(status).toMatchObject({ enabled: true, active: "mistral" });
    expect(status.services.find((s) => s.id === "mistral")).toMatchObject({ keySet: true, active: true });
    expect(status.services.find((s) => s.id === "openai-compatible")).toMatchObject({ keySet: true, active: false, ready: true });
  });
  it("chaque service a sa fiche, et un modèle de voix seulement s'il en a un", () => {
    for (const id of VOICE_SERVICES) {
      expect(VOICE_SERVICE_INFO[id].label, id).toBeTruthy();
      expect(VOICE_SERVICE_INFO[id].tts === null, id).toBe(VOICE_SERVICE_SPEC[id].tts === null);
    }
  });
});

describe("voix proposées", () => {
  it("devine la langue d'une voix d'après son identifiant", () => {
    expect(voiceLanguage("fr_marie_neutral")).toBe("fr");
    expect(voiceLanguage("gb_jane_neutral")).toBe("en");
    expect(voiceLanguage("fr-FR-Soleil:MAI-Voice-2.1")).toBe("fr");
    expect(voiceLanguage("aura-2-agathe-fr")).toBe("fr");
    expect(voiceLanguage("de-DE-Klaus:MAI-Voice-2")).toBe("de");
    expect(voiceLanguage("es-MX-Valeria:MAI-Voice-2")).toBe("es");
    // Rien ne dit la langue d'une voix qui les parle toutes.
    for (const v of ["george", "Zephyr", "voice_3150", "af_heart", ""]) expect(voiceLanguage(v), v).toBeNull();
  });
  it("propose les voix de la langue, à défaut celles dont on ne sait rien, à défaut toutes", () => {
    const mixed = ["en_paul_neutral", "fr_marie_neutral", "voice_478", "fr_marie_happy", "gb_jane_neutral"];
    expect(voicesForLang(mixed, "fr")).toEqual(["fr_marie_neutral", "fr_marie_happy"]);
    expect(voicesForLang(mixed, "en")).toEqual(["en_paul_neutral", "gb_jane_neutral"]);
    expect(voicesForLang(mixed, "it")).toEqual(["voice_478"]);
    expect(voicesForLang(["en_paul_neutral", "gb_jane_neutral"], "it")).toEqual(["en_paul_neutral", "gb_jane_neutral"]);
    expect(voicesForLang(["george", "sarah", "adam"], "fr", 2)).toEqual(["george", "sarah"]);
    expect(voicesForLang([], "fr")).toEqual([]);
  });
  it("prend la voix demandée si le service la propose, sinon sa première", () => {
    expect(pickVoice(["a", "b"], "b")).toBe("b");
    expect(pickVoice(["a", "b"], "vivienne")).toBe("a");
    expect(pickVoice(["a", "b"], null)).toBe("a");
    expect(pickVoice([], "a")).toBeNull();
  });
  it("lit des voix saisies en une ligne", () => {
    expect(parseVoices("ff_siwis, af_heart ;af_heart\n voix-c")).toEqual(["ff_siwis", "af_heart", "voix-c"]);
    expect(parseVoices("  ")).toEqual([]);
  });
});

describe("formats audio", () => {
  it("nomme l'enregistrement d'après le type que le navigateur annonce", () => {
    expect(audioExtension("audio/webm;codecs=opus")).toBe("webm");
    expect(audioExtension("audio/mp4")).toBe("mp4");
    expect(audioExtension("audio/ogg;codecs=opus")).toBe("ogg");
    expect(audioExtension("audio/mpeg")).toBe("mp3");
    expect(audioExtension("audio/wav")).toBe("wav");
    expect(audioExtension("")).toBe("webm");
  });
  it("reconnaît un son à ses premiers octets", () => {
    const bytes = (s: string) => new TextEncoder().encode(s);
    expect(audioMime(bytes("RIFF____WAVEfmt "))).toBe("audio/wav");
    expect(audioMime(bytes("OggS____________"))).toBe("audio/ogg");
    expect(audioMime(bytes("fLaC____________"))).toBe("audio/flac");
    expect(audioMime(bytes("ID3_____________"))).toBe("audio/mpeg");
    expect(audioMime(new Uint8Array([0xff, 0xfb, 0x90, 0x00]))).toBe("audio/mpeg");
  });
});
