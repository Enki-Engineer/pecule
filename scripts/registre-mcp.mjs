#!/usr/bin/env node
// La fiche de Pécule au registre officiel des serveurs MCP (registry.modelcontextprotocol.io) : ce qu'elle porte, ce
// qui y serait publié et — avec `--publier` — l'inscription de la version. C'est la dernière tâche du flux de
// publication ; le script se lance aussi à la main. Ce que dit la fiche et les règles : `src/lib/mcp-registry.ts` ;
// le déroulé, pas à pas : `src/lib/mcp-registry-run.ts`, essayé sans réseau.
//
//   node scripts/registre-mcp.mjs [version] [--publier] [--json]
//
// Sans version : celle de package.json. Sans `--publier`, rien n'est écrit : le script lit le registre, lui fait
// contrôler la fiche (sa route de validation) et dit ce qu'il ferait. Avec `--publier`, la version est inscrite si
// le registre ne l'a pas — une version ne s'y inscrit qu'une fois : la redemander n'est pas une erreur — ; une
// préversion n'y va pas. La clé privée se lit dans MCP_REGISTRY_PRIVATE_KEY (64 caractères hexadécimaux) ; elle
// n'est jamais affichée, et elle est comparée à la clé publique que sert le site avant toute demande au registre.
// Un site qui sert une autre clé, ou qui n'en sert plus, arrête l'inscription ; un site qui ne répond pas à cette
// machine ne l'arrête pas — le registre lit la clé de ses propres serveurs, c'est sa réponse qui compte —, et le
// script dit alors pourquoi il n'a pas pu comparer. Une demande restée sans réponse dit sa cause (le code du
// réseau, l'adresse), pas seulement « fetch failed ».
// Code de sortie 1 si la fiche est refusée, si la clé manque ou n'est pas celle du site, ou si le registre ne
// répond pas.
import { readFileSync } from "node:fs";
import { RegistryFailure, registryRun } from "../src/lib/mcp-registry-run.ts";
import { MCP_REGISTRY_KEY_ENV, MCP_REGISTRY_NAME } from "../src/lib/mcp-registry.ts";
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
const json = argv.includes("--json");

try {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const asked = argv.find((a) => !a.startsWith("-"));
  const version = cleanVersion(asked ?? pkg.version);
  if (!version) throw new RegistryFailure(`Version illisible : ${asked ?? pkg.version}`);
  const report = await registryRun(
    version,
    { publish: argv.includes("--publier"), key: process.env[MCP_REGISTRY_KEY_ENV] },
    {
      fetch,
      wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      say: (text) => (json ? undefined : console.log(text)),
      now: () => new Date(),
    },
  );
  if (json) console.log(JSON.stringify(report, null, 2));
} catch (error) {
  if (!(error instanceof RegistryFailure)) throw error;
  if (json) console.log(JSON.stringify({ nom: MCP_REGISTRY_NAME, erreur: error.message }, null, 2));
  else console.error(error.message);
  process.exit(1);
}
