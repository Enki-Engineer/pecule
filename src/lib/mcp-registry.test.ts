import { describe, expect, it } from "vitest";
import { createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  MCP_REGISTRY_DESCRIPTION_MAX,
  MCP_REGISTRY_DOMAIN,
  MCP_REGISTRY_KEY_ENV,
  MCP_REGISTRY_NAME,
  proofKey,
  registryEntry,
  registryLogin,
  registryPlan,
  registrySeed,
  registrySigner,
  registryTimestamp,
  registryVersionUrl,
} from "./mcp-registry.ts";
import { DEFAULT_REPO } from "./version.ts";

const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");

// Le premier exemple de la RFC 8032 (§ 7.1) : une graine, sa clé publique, et la signature du message vide. La graine
// est publique — c'est celle de la norme — et ces valeurs s'écrivent en morceaux : d'un seul tenant, un détecteur de
// secrets les prendrait pour des clés.
const RFC_SEED = ["9d61b19deffd5a60ba844af492ec2cc4", "4449c5697b326919703bac031cae7f60"].join("");
const RFC_PUBLIC = ["d75a980182b10ab7d54bfed3c964073a", "0ee172f3daa62325af021a68f707511a"].join("");
const RFC_SIGNATURE = [
  "e5564300c360ac729086e2cc806e828a",
  "84877f1eb8e5d974d873e06522490155",
  "5fb8821590a33bacc61e39701cf9b46b",
  "d25bf5f0595bbe24655141438e7a100b",
].join("");

describe("fiche au registre des serveurs MCP", () => {
  it("porte le nom que prouve le domaine, et tient dans ce que le registre accepte", () => {
    const entry = registryEntry("1.97.0");
    // Le nom est le domaine à l'envers : c'est ce que la clé du site donne le droit de publier.
    expect(MCP_REGISTRY_NAME.startsWith(`${MCP_REGISTRY_DOMAIN.split(".").reverse().join(".")}/`)).toBe(true);
    expect(entry.name).toBe(MCP_REGISTRY_NAME);
    expect(entry.title).toBe("Pécule");
    expect(entry.version).toBe("1.97.0");
    expect(entry.description.length).toBeLessThanOrEqual(MCP_REGISTRY_DESCRIPTION_MAX);
    expect(entry.repository.url).toBe(`https://github.com/${DEFAULT_REPO}`);
    expect(new URL(entry.websiteUrl).host).toBe(MCP_REGISTRY_DOMAIN);
    for (const icon of entry.icons) expect(new URL(icon.src).host).toBe(MCP_REGISTRY_DOMAIN);
    // Un serveur que chacun héberge : ni paquet à installer, ni adresse que tous devraient pouvoir joindre.
    expect(entry).not.toHaveProperty("packages");
    expect(entry).not.toHaveProperty("remotes");
  });

  it("une version s'inscrit une fois, et une préversion jamais", () => {
    expect(registryPlan("1.97.0", false)).toBe("publier");
    expect(registryPlan("v1.97.0", false)).toBe("publier");
    // Une publication relancée redemande la même version : ce n'est pas une erreur.
    expect(registryPlan("1.97.0", true)).toBe("deja");
    expect(registryPlan("2.0.0-rc.1", false)).toBe("preversion");
    expect(registryPlan("2.0.0-rc.1", true)).toBe("preversion");
    expect(registryPlan("dernière", false)).toBe("illisible");
    expect(registryPlan("1.97", false)).toBe("illisible");
  });

  it("demande une version par son adresse, la barre du nom échappée", () => {
    expect(registryVersionUrl("1.97.0")).toBe("https://registry.modelcontextprotocol.io/v0.1/servers/org.pecule%2Fpecule/versions/1.97.0");
    expect(registryVersionUrl("latest").endsWith("/versions/latest")).toBe(true);
  });

  it("écrit l'heure à la seconde, en UTC", () => {
    expect(registryTimestamp(new Date("2026-12-03T09:00:00.789Z"))).toBe("2026-12-03T09:00:00Z");
    expect(registryTimestamp(new Date("2026-12-03T10:30:15+01:00"))).toBe("2026-12-03T09:30:15Z");
  });

  it("lit la clé publique que sert le site", () => {
    expect(proofKey("v=MCPv1; k=ed25519; p=AbCd+/09AbCd+/09AbCd+/09AbCd+/09AbCd+/09AbQ=\n")).toBe("AbCd+/09AbCd+/09AbCd+/09AbCd+/09AbCd+/09AbQ=");
    expect(proofKey("v=MCPv1;k=ed25519;p=AAAA")).toBe("AAAA");
    // Une autre sorte de clé, ou une page d'erreur, n'est pas une preuve.
    expect(proofKey("v=MCPv1; k=ecdsap384; p=AAAA")).toBeNull();
    expect(proofKey("<html>Not Found</html>")).toBeNull();
    expect(proofKey("")).toBeNull();
  });

  it("ne prend pour clé privée que 64 caractères hexadécimaux", () => {
    expect(registrySeed(RFC_SEED)?.length).toBe(32);
    expect(registrySeed(` ${RFC_SEED.toUpperCase()}\n`)?.[0]).toBe(0x9d);
    expect(registrySeed(RFC_SEED.slice(1))).toBeNull();
    expect(registrySeed(`${RFC_SEED}00`)).toBeNull();
    expect(registrySeed(`${RFC_SEED.slice(0, 63)}g`)).toBeNull();
    expect(registrySeed("")).toBeNull();
    expect(registrySeed(undefined)).toBeNull();
  });

  it("signe comme la norme (RFC 8032, premier exemple)", async () => {
    const signer = await registrySigner(registrySeed(RFC_SEED)!);
    expect(Buffer.from(signer.publicKey, "base64").toString("hex")).toBe(RFC_PUBLIC);
    expect(await signer.sign("")).toBe(RFC_SIGNATURE);
  });

  it("prouve le domaine par l'heure signée, que la clé publique du site vérifie", async () => {
    const signer = await registrySigner(registrySeed(RFC_SEED)!);
    const login = await registryLogin(signer, new Date("2026-12-03T09:00:00.789Z"));
    expect(login.domain).toBe(MCP_REGISTRY_DOMAIN);
    expect(login.timestamp).toBe("2026-12-03T09:00:00Z");
    expect(login.signed_timestamp).toMatch(/^[0-9a-f]{128}$/);
    // Vérifiée à part, par Node, avec la seule clé publique — comme le fera le registre avec celle du site.
    const spki = Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(signer.publicKey, "base64")]);
    const publicKey = createPublicKey({ key: spki, format: "der", type: "spki" });
    expect(verify(null, Buffer.from(login.timestamp), publicKey, Buffer.from(login.signed_timestamp, "hex"))).toBe(true);
    expect(verify(null, Buffer.from("2026-12-03T09:00:01Z"), publicKey, Buffer.from(login.signed_timestamp, "hex"))).toBe(false);
  });

  it("s'inscrit après la publication, sans pouvoir la faire échouer, et sa clé ne va que là", () => {
    const publication = read(".github/workflows/publication.yml");
    const start = publication.indexOf("\n  registre:");
    expect(start).toBeGreaterThan(publication.indexOf("\n  publication:"));
    const job = publication.slice(start);
    // Une version publiée l'est, que le registre réponde ou non : la tâche vient après, et son échec ne compte pas.
    expect(job).toMatch(/\n  registre:\n    needs: publication\n/);
    expect(job).toContain("continue-on-error: true");
    // La clé est un secret de l'environnement que seules les étiquettes de version peuvent demander.
    expect(job).toContain("environment: publication");
    expect(job).toContain(`${MCP_REGISTRY_KEY_ENV}: \${{ secrets.${MCP_REGISTRY_KEY_ENV} }}`);
    expect(publication.slice(0, start)).not.toContain(MCP_REGISTRY_KEY_ENV);
    expect(read(".github/workflows/bureau.yml")).not.toContain(MCP_REGISTRY_KEY_ENV);
    // La machine qui tient la clé n'installe aucun paquet et ne garde pas le jeton du flux : Node suffit au script.
    expect(job).toContain("node scripts/registre-mcp.mjs --publier");
    expect(job).toContain("persist-credentials: false");
    expect(job).not.toMatch(/pnpm|npm (ci|install)/);
    expect(read("scripts/registre-mcp.mjs")).toContain("process.env[MCP_REGISTRY_KEY_ENV]");
  });
});
