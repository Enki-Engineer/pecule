#!/usr/bin/env node
// La fiche de Pécule au registre officiel des serveurs MCP (registry.modelcontextprotocol.io) : ce qu'elle porte, ce
// qui y serait publié et — avec `--publier` — l'inscription de la version. C'est la dernière tâche du flux de
// publication ; le script se lance aussi à la main. Ce que dit la fiche et les règles : `src/lib/mcp-registry.ts`.
//
//   node scripts/registre-mcp.mjs [version] [--publier] [--json]
//
// Sans version : celle de package.json. Sans `--publier`, rien n'est écrit : le script lit le registre, lui fait
// contrôler la fiche (sa route de validation) et dit ce qu'il ferait. Avec `--publier`, la version est inscrite si
// le registre ne l'a pas — une version ne s'y inscrit qu'une fois : la redemander n'est pas une erreur — ; une
// préversion n'y va pas. La clé privée se lit dans MCP_REGISTRY_PRIVATE_KEY (64 caractères hexadécimaux) ; elle
// n'est jamais affichée, et elle est comparée à la clé publique que sert le site avant toute demande au registre.
// Code de sortie 1 si la fiche est refusée, si la clé manque ou n'est pas celle du site, ou si le registre ne
// répond pas.
import { readFileSync } from "node:fs";
import {
  MCP_REGISTRY,
  MCP_REGISTRY_KEY_ENV,
  MCP_REGISTRY_NAME,
  proofKey,
  registryEntry,
  registryLogin,
  registryPlan,
  registryProofUrl,
  registrySeed,
  registrySigner,
  registryVersionUrl,
} from "../src/lib/mcp-registry.ts";
import { cleanVersion } from "../src/lib/version.ts";

const argv = process.argv.slice(2);
if (argv.includes("--help") || argv.includes("-h")) {
  console.log(
    [
      "La fiche de Pécule au registre officiel des serveurs MCP.",
      "",
      "  node scripts/registre-mcp.mjs [version] [--publier] [--json]",
      "",
      "  version     la version à inscrire (à défaut, celle de package.json)",
      "  --publier   inscrit la version si le registre ne l'a pas ; sans cette option, rien n'est écrit",
      "  --json      le bilan en JSON",
      "",
      `La clé privée se lit dans ${MCP_REGISTRY_KEY_ENV} ; elle n'est jamais affichée.`,
    ].join("\n"),
  );
  process.exit(0);
}
const unknown = argv.find((a) => a.startsWith("-") && !["--publier", "--json"].includes(a));
if (unknown) {
  console.error(`Option inconnue : ${unknown} (voir --help).`);
  process.exit(1);
}
const publish = argv.includes("--publier");
const json = argv.includes("--json");
const say = (text) => (json ? undefined : console.log(text));

class Failure extends Error {}

/** Une demande, avec un délai ; une lecture qui ne répond pas, ou qui répond par une panne, est refaite une fois. */
async function ask(url, options = {}, retry = !options.method) {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, { ...options, redirect: "error", signal: AbortSignal.timeout(20_000) });
      if (response.status < 500 || !retry || attempt > 0) return { status: response.status, text: await response.text() };
    } catch (error) {
      if (!retry || attempt > 0) throw new Failure(`${new URL(url).host} ne répond pas (${error instanceof Error ? error.message : error}).`);
    }
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
}
const post = (url, body, headers = {}) =>
  ask(url, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json", ...headers }, body: JSON.stringify(body) });
const parse = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};
/** Ce qu'une réponse de refus dit, sans la recopier en entier. */
const refusal = (r) => `${r.status} ${r.text.replace(/\s+/g, " ").slice(0, 400)}`;

/** La version de la fiche que rend le registre à cette adresse ; `null` s'il ne l'a pas. */
async function read(version) {
  const r = await ask(registryVersionUrl(version));
  if (r.status === 404) return null;
  if (r.status !== 200) throw new Failure(`Le registre n'a pas rendu la fiche : ${refusal(r)}`);
  return parse(r.text)?.server?.version ?? null;
}

/** Ce que le registre reproche à la fiche, sans rien y écrire ; une liste vide si elle est juste. */
async function issues(entry) {
  const r = await post(`${MCP_REGISTRY}/v0/validate`, entry);
  const body = parse(r.text);
  if (r.status === 200 && body?.valid === true) return [];
  const found = [...(body?.issues ?? []), ...(body?.errors ?? [])].map((i) => [i.location ?? i.path, i.message].filter(Boolean).join(" : ")).filter(Boolean);
  return found.length ? found : [refusal(r)];
}

async function main() {
  const root = new URL("../", import.meta.url);
  const pkg = JSON.parse(readFileSync(new URL("package.json", root), "utf8"));
  const asked = argv.find((a) => !a.startsWith("-"));
  const version = cleanVersion(asked ?? pkg.version);
  if (!version) throw new Failure(`Version illisible : ${asked ?? pkg.version}`);
  const entry = registryEntry(version);

  const latest = await read("latest");
  const present = (await read(version)) !== null;
  const plan = registryPlan(version, present);
  const report = { nom: MCP_REGISTRY_NAME, version, registre: { derniere: latest, presente: present }, plan, publiee: false };
  say(`Fiche ${MCP_REGISTRY_NAME} — au registre : ${latest ?? "aucune version"} ; à inscrire : ${version}.`);

  if (plan === "preversion") say("Préversion : elle ne s'inscrit pas au registre.");
  else if (plan === "deja") say("Le registre porte déjà cette version : rien à faire.");
  if (plan !== "publier") return report;

  const refused = await issues(entry);
  if (refused.length) throw new Failure(`Le registre refuse la fiche :\n${refused.map((line) => `  - ${line}`).join("\n")}`);
  if (!publish) {
    say("La fiche est acceptée par le registre. Rien n'est écrit sans --publier.");
    return report;
  }

  const seed = registrySeed(process.env[MCP_REGISTRY_KEY_ENV]);
  if (!process.env[MCP_REGISTRY_KEY_ENV]) throw new Failure(`La clé privée manque (${MCP_REGISTRY_KEY_ENV}) : la fiche ne peut pas être inscrite.`);
  if (!seed) throw new Failure(`${MCP_REGISTRY_KEY_ENV} n'est pas une clé du registre (64 caractères hexadécimaux attendus).`);
  const signer = await registrySigner(seed);
  // La clé publique que sert le site est celle que le registre ira lire : une clé qui n'est pas la sienne serait
  // refusée — autant le dire ici, sans rien demander au registre.
  const proof = await ask(registryProofUrl());
  const served = proof.status === 200 ? proofKey(proof.text) : null;
  if (!served) throw new Failure(`Le site ne sert pas la clé publique du registre (${registryProofUrl()} : ${proof.status}).`);
  if (served !== signer.publicKey) throw new Failure(`${MCP_REGISTRY_KEY_ENV} n'est pas la clé dont le site sert la clé publique (${registryProofUrl()}).`);

  const login = await post(`${MCP_REGISTRY}/v0/auth/http`, await registryLogin(signer, new Date()));
  const token = login.status === 200 ? parse(login.text)?.registry_token : null;
  if (!token) throw new Failure(`Le registre n'a pas reconnu le domaine : ${refusal(login)}`);

  // Une inscription restée sans réponse peut avoir été faite : le registre le dit.
  let sent;
  try {
    sent = await post(`${MCP_REGISTRY}/v0/publish`, entry, { Authorization: `Bearer ${token}` });
  } catch (error) {
    if ((await read(version)) === null) throw error;
    sent = { status: 200, text: "" };
  }
  if (sent.status !== 200 && sent.status !== 201 && (await read(version)) === null) throw new Failure(`Le registre a refusé l'inscription : ${refusal(sent)}`);
  if ((await read(version)) !== version) throw new Failure("Le registre a répondu, mais ne rend pas la version inscrite.");
  report.publiee = true;
  report.registre = { derniere: await read("latest"), presente: true };
  say(`Version ${version} inscrite. Le registre annonce : ${report.registre.derniere}.`);
  return report;
}

try {
  const report = await main();
  if (json) console.log(JSON.stringify(report, null, 2));
} catch (error) {
  if (!(error instanceof Failure)) throw error;
  if (json) console.log(JSON.stringify({ nom: MCP_REGISTRY_NAME, erreur: error.message }, null, 2));
  else console.error(error.message);
  process.exit(1);
}
