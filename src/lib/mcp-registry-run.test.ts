import { describe, expect, it } from "vitest";
import { createPublicKey, verify } from "node:crypto";
import { REGISTRY_RETRY_WAITS, RegistryFailure, registryRun, type RegistryReport } from "./mcp-registry-run.ts";
import { MCP_REGISTRY, MCP_REGISTRY_DOMAIN, MCP_REGISTRY_KEY_ENV, registryProofUrl, registrySeed, registrySigner } from "./mcp-registry.ts";

// Une graine tirée au sort à chaque passage : aucune clé, même d'essai, n'est écrite dans le dépôt.
const randomSeed = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
const publicOf = async (seed: string) => (await registrySigner(registrySeed(seed)!)).publicKey;

// Les refus du réseau tels que Node les lève (relevés le 12/12/2026) : « fetch failed », la raison dans `cause`.
// Les adresses sont celles que la documentation réserve aux exemples.
const refusedConnection = () =>
  new TypeError("fetch failed", { cause: Object.assign(new Error("connect ECONNREFUSED 203.0.113.7:443"), { code: "ECONNREFUSED", address: "203.0.113.7", port: 443 }) });

type Site = "bonne" | "autre" | "refuse" | "panne" | "404" | "page";
type World = {
  /** Les versions que le registre porte, la dernière en fin de liste. */
  versions: string[];
  site: Site;
  /** Le registre ne répond pas du tout. */
  registryDown?: boolean;
  /** Les lectures du registre qui échouent avant qu'il réponde. */
  registryHiccups?: number;
  /** Le registre ne reconnaît pas le domaine, quoi qu'on lui signe. */
  domainRefused?: boolean;
  /** L'inscription est faite, mais sa réponse se perd. */
  publishLost?: boolean;
};

/** Un faux registre et un faux site : ce que le script leur demande, dans l'ordre, et ce qu'il a dit. */
async function play(world: World, version: string, o: { publish: boolean; key?: string | null }) {
  const seed = randomSeed();
  const served = world.site === "autre" ? await publicOf(randomSeed()) : await publicOf(seed);
  const calls: string[] = [];
  const waits: number[] = [];
  const said: string[] = [];
  const versions = [...world.versions];
  let hiccups = world.registryHiccups ?? 0;
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

  const fetch = async (url: string, init: RequestInit = {}): Promise<Response> => {
    const method = init.method ?? "GET";
    calls.push(`${method} ${url}`);
    // Aucune redirection n'est suivie, et chaque demande a son délai.
    expect(init.redirect).toBe("error");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    if (url === registryProofUrl()) {
      if (world.site === "refuse") throw refusedConnection();
      if (world.site === "panne") return new Response("Service Unavailable", { status: 503 });
      if (world.site === "404") return new Response("Not Found", { status: 404 });
      if (world.site === "page") return new Response("<html>Pécule</html>", { status: 200 });
      return new Response(`v=MCPv1; k=ed25519; p=${served}\n`, { status: 200 });
    }
    if (!url.startsWith(`${MCP_REGISTRY}/`)) throw new Error(`Adresse inattendue : ${url}`);
    if (world.registryDown) throw refusedConnection();
    if (method === "GET") {
      if (hiccups-- > 0) throw refusedConnection();
      const wanted = decodeURIComponent(url.slice(url.lastIndexOf("/") + 1));
      const found = wanted === "latest" ? versions.at(-1) : versions.find((v) => v === wanted);
      return found ? json(200, { server: { version: found } }) : json(404, { title: "Not Found" });
    }
    const body = JSON.parse(String(init.body)) as Record<string, string>;
    if (url === `${MCP_REGISTRY}/v0/validate`) return json(200, { valid: true });
    if (url === `${MCP_REGISTRY}/v0/auth/http`) {
      // Le registre vérifie l'heure signée avec la clé publique qu'il lit sur le site, de ses propres serveurs.
      const spki = Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(served, "base64")]);
      const key = createPublicKey({ key: spki, format: "der", type: "spki" });
      const signed = body.domain === MCP_REGISTRY_DOMAIN && verify(null, Buffer.from(body.timestamp), key, Buffer.from(body.signed_timestamp, "hex"));
      return signed && !world.domainRefused ? json(200, { registry_token: "jeton-d-essai" }) : json(401, { detail: "signature verification failed" });
    }
    if (url === `${MCP_REGISTRY}/v0/publish`) {
      if (new Headers(init.headers).get("Authorization") !== "Bearer jeton-d-essai") return json(401, { detail: "unauthorized" });
      versions.push(body.version);
      if (world.publishLost) throw refusedConnection();
      return json(200, { server: { version: body.version } });
    }
    throw new Error(`Route inattendue : ${url}`);
  };

  let report: RegistryReport | null = null;
  let failure: RegistryFailure | null = null;
  try {
    report = await registryRun(
      version,
      { publish: o.publish, key: o.key === undefined ? seed : o.key },
      { fetch, wait: async (ms) => void waits.push(ms), say: (text) => void said.push(text), now: () => new Date("2026-12-12T22:00:00Z") },
    );
  } catch (error) {
    if (!(error instanceof RegistryFailure)) throw error;
    failure = error;
  }
  const wrote = calls.filter((c) => c.startsWith("POST") && !c.endsWith("/v0/validate"));
  // La clé privée ne paraît nulle part : ni dans ce qui est dit, ni dans une erreur, ni dans une adresse.
  for (const text of [...said, failure?.message ?? "", ...calls, JSON.stringify(report)]) expect(text).not.toContain(seed);
  return { report, failure, calls, waits, said, versions, wrote, proofReads: calls.filter((c) => c === `GET ${registryProofUrl()}`).length };
}

describe("inscription au registre des serveurs MCP", () => {
  it("inscrit la version quand le site sert la clé qui signe", async () => {
    const r = await play({ versions: ["1.118.0"], site: "bonne" }, "1.119.0", { publish: true });
    expect(r.failure).toBeNull();
    expect(r.report).toMatchObject({ version: "1.119.0", plan: "publier", publiee: true, cle: "bonne", registre: { derniere: "1.119.0", presente: true } });
    expect(r.versions).toEqual(["1.118.0", "1.119.0"]);
    // La clé du site est relue avant toute demande d'identification au registre.
    expect(r.calls.indexOf(`GET ${registryProofUrl()}`)).toBeLessThan(r.calls.indexOf(`POST ${MCP_REGISTRY}/v0/auth/http`));
    expect(r.wrote).toEqual([`POST ${MCP_REGISTRY}/v0/auth/http`, `POST ${MCP_REGISTRY}/v0/publish`]);
    expect(r.waits).toEqual([]);
  });

  it("n'écrit rien sans --publier, et ne demande rien au site", async () => {
    const r = await play({ versions: ["1.118.0"], site: "bonne" }, "1.119.0", { publish: false });
    expect(r.report).toMatchObject({ plan: "publier", publiee: false });
    expect(r.report).not.toHaveProperty("cle");
    expect(r.wrote).toEqual([]);
    expect(r.proofReads).toBe(0);
    expect(r.versions).toEqual(["1.118.0"]);
  });

  it("ne redemande pas une version déjà inscrite, et n'inscrit pas une préversion", async () => {
    const again = await play({ versions: ["1.118.0", "1.119.0"], site: "bonne" }, "1.119.0", { publish: true });
    expect(again.report).toMatchObject({ plan: "deja", publiee: false, registre: { derniere: "1.119.0", presente: true } });
    expect(again.calls).toHaveLength(2);
    const pre = await play({ versions: ["1.118.0"], site: "bonne" }, "2.0.0-rc.1", { publish: true });
    expect(pre.report).toMatchObject({ plan: "preversion", publiee: false });
    expect(pre.calls.filter((c) => c.startsWith("POST"))).toEqual([]);
  });

  it("un site qui ne répond pas à cette machine ne retient pas l'inscription, et sa cause est dite", async () => {
    const r = await play({ versions: ["1.118.0"], site: "refuse" }, "1.119.0", { publish: true });
    expect(r.failure).toBeNull();
    expect(r.report).toMatchObject({ publiee: true, cle: "muette" });
    expect(r.versions).toContain("1.119.0");
    // La lecture est reprise, avec ses attentes, avant d'être tenue pour muette.
    expect(r.proofReads).toBe(1 + REGISTRY_RETRY_WAITS.length);
    expect(r.waits).toEqual(REGISTRY_RETRY_WAITS);
    const told = r.said.find((line) => line.includes("n'a pas rendu sa clé publique"));
    expect(told).toContain(`${MCP_REGISTRY_DOMAIN} ne répond pas (fetch failed — ECONNREFUSED 203.0.113.7:443)`);
    expect(told).toContain("l'inscription continue");
  });

  it("un site en panne ne la retient pas non plus", async () => {
    const r = await play({ versions: [], site: "panne" }, "1.119.0", { publish: true });
    expect(r.report).toMatchObject({ publiee: true, cle: "muette", registre: { derniere: "1.119.0" } });
    expect(r.proofReads).toBe(1 + REGISTRY_RETRY_WAITS.length);
    expect(r.said.find((line) => line.includes("n'a pas rendu sa clé publique"))).toContain(`${registryProofUrl()} : 503`);
  });

  it("s'arrête, sans rien demander au registre, si le site sert une autre clé", async () => {
    const r = await play({ versions: ["1.118.0"], site: "autre" }, "1.119.0", { publish: true });
    expect(r.failure?.message).toContain(`${MCP_REGISTRY_KEY_ENV} n'est pas la clé dont le site sert la clé publique`);
    expect(r.wrote).toEqual([]);
    expect(r.versions).toEqual(["1.118.0"]);
  });

  it("s'arrête de même si le site répond et ne sert plus de clé", async () => {
    for (const site of ["404", "page"] as const) {
      const r = await play({ versions: ["1.118.0"], site }, "1.119.0", { publish: true });
      expect(r.failure?.message).toContain("Le site ne sert pas la clé publique du registre");
      expect(r.wrote).toEqual([]);
      // Une réponse nette ne se redemande pas.
      expect(r.proofReads).toBe(1);
    }
  });

  it("dit les deux quand le site était muet et que le registre refuse le domaine", async () => {
    const r = await play({ versions: ["1.118.0"], site: "refuse", domainRefused: true }, "1.119.0", { publish: true });
    expect(r.failure?.message).toContain("Le registre n'a pas reconnu le domaine : 401");
    expect(r.failure?.message).toContain("le site n'avait pas rendu sa clé à cette machine non plus");
    expect(r.failure?.message).toContain("ECONNREFUSED 203.0.113.7:443");
    expect(r.versions).toEqual(["1.118.0"]);
  });

  it("refuse une clé absente ou mal écrite avant de rien demander au site", async () => {
    const none = await play({ versions: [], site: "bonne" }, "1.119.0", { publish: true, key: "" });
    expect(none.failure?.message).toContain(`La clé privée manque (${MCP_REGISTRY_KEY_ENV})`);
    const odd = await play({ versions: [], site: "bonne" }, "1.119.0", { publish: true, key: "pas-une-cle" });
    expect(odd.failure?.message).toContain("64 caractères hexadécimaux attendus");
    expect(odd.failure?.message).not.toContain("pas-une-cle");
    for (const r of [none, odd]) {
      expect(r.proofReads).toBe(0);
      expect(r.wrote).toEqual([]);
    }
  });

  it("dit pourquoi le registre ne répond pas, après ses reprises", async () => {
    const r = await play({ versions: [], site: "bonne", registryDown: true }, "1.119.0", { publish: true });
    expect(r.failure?.message).toBe("registry.modelcontextprotocol.io ne répond pas (fetch failed — ECONNREFUSED 203.0.113.7:443).");
    expect(r.calls).toHaveLength(1 + REGISTRY_RETRY_WAITS.length);
    expect(r.waits).toEqual(REGISTRY_RETRY_WAITS);
  });

  it("reprend une lecture qui a flanché, et tient pour faite une inscription dont la réponse s'est perdue", async () => {
    const hiccup = await play({ versions: ["1.118.0"], site: "bonne", registryHiccups: 2 }, "1.119.0", { publish: true });
    expect(hiccup.report).toMatchObject({ publiee: true });
    expect(hiccup.waits).toEqual(REGISTRY_RETRY_WAITS);
    const lost = await play({ versions: ["1.118.0"], site: "bonne", publishLost: true }, "1.119.0", { publish: true });
    expect(lost.failure).toBeNull();
    expect(lost.report).toMatchObject({ publiee: true, registre: { derniere: "1.119.0" } });
    // Une écriture ne se rejoue jamais d'elle-même.
    expect(lost.calls.filter((c) => c === `POST ${MCP_REGISTRY}/v0/publish`)).toHaveLength(1);
  });
});
