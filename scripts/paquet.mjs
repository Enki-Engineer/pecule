#!/usr/bin/env node
// Fabrique ce qu'une version de Pécule publie en pièces jointes : l'archive prête à l'emploi (le serveur construit
// et ses dépendances d'exécution : ni build, ni pnpm sur le serveur), le fichier compose.yaml et leurs empreintes.
//
//   pnpm build && node scripts/paquet.mjs [--sortie dist/paquet]
//   node scripts/paquet.mjs --npm                 le paquet npm seul (aucun build demandé)
//   node scripts/paquet.mjs --dossier             le dossier de l'archive seul (<sortie>/pecule), sans l'archiver
//
// Écrit dans le dossier de sortie :
//   pecule.tar.gz   pecule.zip   compose.yaml   SHA256SUMS   npm/
// `npm/` est le paquet « create-pecule » de npm (« npm create pecule ») : l'installateur seul (`scripts/pecule.mjs`), qui télécharge l'archive de la
// dernière version publiée. Il se publie par « npm publish dist/paquet/npm » — quand l'installateur change, pas à
// chaque version.
// Des noms sans numéro de version : la dernière version publiée se télécharge toujours à la même adresse
// (…/releases/latest/download/pecule.tar.gz), et une version précise à celle de son étiquette.
// Demande pnpm, tar et zip sur la machine qui construit (pas sur celle qui installe) ; « --dossier », que la
// fabrication de l'appli de bureau demande, pnpm seul — c'est ainsi qu'elle se prépare aussi sous Windows.
// Refabriquée depuis le même commit sur la même machine, l'archive est la même, à l'octet : ses fichiers portent la
// date du commit, pas celle de la fabrication, dans un ordre fixé (voir « Archives », plus bas). Une publication
// rejouée atteste ainsi le fichier déjà publié, et les contrôles automatiques la fabriquent deux fois pour le voir.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { DEFAULT_REPO } from "../src/lib/version.ts";

const HELP = `Fabrique les pièces jointes d'une version de Pécule (après « pnpm build »).

  node scripts/paquet.mjs [--sortie dist/paquet] [--npm | --dossier]

  pecule.tar.gz, pecule.zip   l'archive prête à l'emploi : serveur construit, dépendances d'exécution, scripts
  compose.yaml                le fichier Docker Compose de la version
  SHA256SUMS                  l'empreinte de chacun
  npm/                        le paquet npm « create-pecule » : l'installateur, qui télécharge l'archive de la dernière version

  --npm       ne fabrique que le paquet npm (pas besoin de « pnpm build »)
  --dossier   ne fabrique que le dossier de l'archive (<sortie>/pecule), sans l'archiver : l'appli de bureau l'embarque`;
const argv = process.argv.slice(2);
if (argv.includes("--help") || argv.includes("-h")) {
  console.log(HELP);
  process.exit(0);
}
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === "--npm" || argv[i] === "--dossier") continue;
  if (argv[i] !== "--sortie") fail(`Option inconnue : ${argv[i]}\n\n${HELP}`);
  if (argv[++i] === undefined) fail("--sortie attend un dossier.");
}
function fail(message) {
  console.error(`✗ ${message}`);
  process.exit(1);
}

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
process.chdir(root);
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const out = path.resolve(argv.includes("--sortie") ? argv[argv.indexOf("--sortie") + 1] : "dist/paquet");
/** Nom des archives, le même à chaque version (voir plus haut). */
const name = "pecule";
/** Dossier de l'archive : son contenu se déplie dans « pecule/ ». */
const stage = path.join(out, "pecule");

const run = (cmd, args, cwd, options = {}) => {
  const r = spawnSync(cmd, args, { cwd, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8", ...options });
  if (r.error) fail(`${cmd} est introuvable sur cette machine.`);
  if (r.status !== 0) fail(`${cmd} ${args.join(" ")} a échoué :\n${(r.stderr || r.stdout).trim().split("\n").slice(-12).join("\n")}`);
  return r.stdout;
};

/**
 * La date que portent les fichiers de l'archive : celle du commit, pour qu'une archive refabriquée soit la même.
 * `SOURCE_DATE_EPOCH` (des secondes) l'emporte ; sans elle ni dépôt git, `null` : les dates restent celles du jour.
 */
function archiveDate() {
  const fixed = process.env.SOURCE_DATE_EPOCH ?? "";
  const git = /^\d+$/.test(fixed) ? null : spawnSync("git", ["log", "-1", "--format=%ct"], { cwd: root, stdio: ["ignore", "pipe", "ignore"], encoding: "utf8" });
  const seconds = Number(git ? (git.status === 0 ? git.stdout.trim() : NaN) : fixed);
  return Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : null;
}

if ([root, path.dirname(root)].includes(out) || root.startsWith(`${out}${path.sep}`)) fail(`--sortie ${out} : le dossier de sortie ne peut pas être le dépôt ni l'un de ses parents.`);

// ---------- Le paquet npm : l'installateur seul ----------
/**
 * Le paquet « create-pecule » de npm (la commande « npm create pecule » ; npm refuse le nom « pecule », trop proche
 * d'un autre paquet) ne porte pas l'appli : seulement `scripts/pecule.mjs`, qui télécharge l'archive de la
 * dernière version publiée sur GitHub et contrôle son empreinte. Une seule source pour l'appli, rien d'elle sur npm,
 * et un paquet qui n'a pas à être republié à chaque version.
 */
const NPM_NAME = "create-pecule";
function npmPackage() {
  const dir = path.join(out, "npm");
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(path.join(dir, "scripts", "lib"), { recursive: true });
  cpSync("scripts/pecule.mjs", path.join(dir, "scripts", "pecule.mjs"));
  cpSync("scripts/lib/archive.mjs", path.join(dir, "scripts", "lib", "archive.mjs"));
  cpSync("npm/README.md", path.join(dir, "README.md"));
  cpSync("LICENSE", path.join(dir, "LICENSE"));
  const manifest = {
    name: NPM_NAME,
    version: pkg.version,
    description: `Self-hosted household finance tracker (installer). ${pkg.description}`,
    license: pkg.license,
    type: "module",
    bin: { [NPM_NAME]: "scripts/pecule.mjs" },
    files: ["scripts"],
    engines: pkg.engines,
    repository: { type: "git", url: `git+https://github.com/${DEFAULT_REPO}.git` },
    homepage: `https://github.com/${DEFAULT_REPO}#readme`,
    bugs: { url: `https://github.com/${DEFAULT_REPO}/issues` },
    keywords: ["finance", "budget", "personal-finance", "household", "self-hosted", "banking", "foyer", "auto-heberge"],
  };
  writeFileSync(path.join(dir, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return dir;
}
if (argv.includes("--npm")) {
  console.log(`✓ Pécule ${pkg.version} — paquet npm dans ${path.relative(root, npmPackage())}`);
  process.exit(0);
}

// ---------- Le serveur construit ----------
if (!existsSync("dist/server.mjs") || !existsSync("dist/client/index.html")) fail("dist/ n'est pas construit : lance d'abord « pnpm build ».");
// La version inscrite dans le serveur est celle du paquet (un build resté d'une version précédente serait livré sous un faux nom).
if (!readFileSync("dist/server.mjs", "utf8").includes(JSON.stringify(pkg.version))) fail(`dist/server.mjs n'est pas la version ${pkg.version} : relance « pnpm build ».`);

// Seulement ce que cette commande écrit : jamais le dossier de sortie tout entier, qui peut porter autre chose.
const OUTPUTS = [`${name}.tar.gz`, `${name}.zip`, "compose.yaml", "SHA256SUMS"];
rmSync(stage, { recursive: true, force: true });
for (const file of OUTPUTS) rmSync(path.join(out, file), { force: true });
mkdirSync(path.join(stage, "dist"), { recursive: true });
for (const entry of ["server.mjs", "server.mjs.map", "client", "drizzle", "migrations"]) if (existsSync(path.join("dist", entry))) cpSync(path.join("dist", entry), path.join(stage, "dist", entry), { recursive: true });

// ---------- Scripts, guides, ce qu'un agent lit en ouvrant le dossier ----------
/** Scripts de l'installation : sans dépendance, ils tournent avec Node seul. */
const SCRIPTS = ["setup.mjs", "doctor.mjs", "lien.mjs", "maj.mjs", "importer.mjs", "bureau.mjs"];
mkdirSync(path.join(stage, "scripts"), { recursive: true });
for (const file of SCRIPTS) cpSync(path.join("scripts", file), path.join(stage, "scripts", file));
cpSync("scripts/lib", path.join(stage, "scripts", "lib"), { recursive: true, filter: (src) => !/\.d\.mts$/.test(src) });
// Règles pures que lisent ces scripts (Node efface leurs types à la volée).
mkdirSync(path.join(stage, "src", "lib"), { recursive: true });
for (const file of ["version.ts", "settings-file.ts", "desktop.ts", "desktop-stops.ts", "i18n.ts"]) cpSync(path.join("src", "lib", file), path.join(stage, "src", "lib", file));
for (const file of ["AGENTS.md", "LICENSE", ".env.example", "CHANGELOG.md"]) cpSync(file, path.join(stage, file));
// Les guides, sans les images du dépôt.
for (const dir of ["docs/guide", "docs/connecteurs"]) cpSync(dir, path.join(stage, dir), { recursive: true, filter: (src) => statSync(src).isDirectory() || src.endsWith(".md") });

// ---------- package.json de l'archive : ce qu'il faut pour tourner, rien pour construire ----------
const manifest = {
  name: pkg.name,
  private: true,
  version: pkg.version,
  type: pkg.type,
  description: pkg.description,
  engines: pkg.engines,
  pecule: pkg.pecule,
  scripts: { start: "node dist/server.mjs", setup: "node scripts/setup.mjs", doctor: "node scripts/doctor.mjs", lien: "node scripts/lien.mjs", maj: "node scripts/maj.mjs", importer: "node scripts/importer.mjs" },
  dependencies: pkg.dependencies,
  license: pkg.license,
};

// ---------- Dépendances d'exécution, à plat et sans lien symbolique ----------
// pnpm les installe d'après le fichier de verrouillage du dépôt (mêmes versions qu'en développement et que dans
// l'image), avec le vrai package.json, que le manifeste de l'archive remplace ensuite.
for (const file of ["package.json", "pnpm-lock.yaml"]) cpSync(file, path.join(stage, file));
writeFileSync(path.join(stage, "pnpm-workspace.yaml"), `${readFileSync("pnpm-workspace.yaml", "utf8").trimEnd()}\n# Archive : dépendances à plat, comme npm (aucun lien symbolique, un zip les porte sans dégât).\nnodeLinker: hoisted\n`);
// pnpm est un script de commandes sous Windows : il lui faut l'interpréteur, et la commande d'un seul tenant.
const install = ["install", "--prod", "--frozen-lockfile", "--ignore-scripts", "--prefer-offline"];
if (process.platform === "win32") run(`pnpm ${install.join(" ")}`, [], stage, { shell: true });
else run("pnpm", install, stage);
for (const leftover of ["pnpm-lock.yaml", "pnpm-workspace.yaml", "node_modules/.bin", "node_modules/.pnpm", "node_modules/.modules.yaml", "node_modules/.pnpm-workspace-state-v1.json", "node_modules/@types"]) rmSync(path.join(stage, leftover), { recursive: true, force: true });
writeFileSync(path.join(stage, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);

// Jamais chargés par le serveur : déclarations de types et cartes des sources des paquets (la moitié de leur poids).
let pruned = 0;
const walk = (dir, visit) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, visit);
    else visit(full, entry);
  }
};
walk(path.join(stage, "node_modules"), (file) => {
  if (!/\.d\.[cm]?ts$|\.map$/.test(file)) return;
  pruned += lstatSync(file).size;
  rmSync(file);
});

// ---------- Contrôles ----------
// Chaque dépendance du manifeste se résout depuis l'archive, et rien n'y est un lien symbolique.
const resolver = createRequire(path.join(stage, "package.json"));
for (const dep of Object.keys(manifest.dependencies)) {
  if (!existsSync(path.join(stage, "node_modules", dep, "package.json"))) fail(`${dep} manque dans les dépendances de l'archive.`);
  try {
    resolver.resolve(`${dep}/package.json`);
  } catch {
    // Un paquet qui ne publie pas son package.json par ses « exports » : sa présence, contrôlée plus haut, suffit.
  }
}
const links = [];
walk(stage, (file, entry) => {
  if (entry.isSymbolicLink()) links.push(path.relative(stage, file));
});
if (links.length) fail(`L'archive contient des liens symboliques (un zip ne les porte pas partout) : ${links.slice(0, 5).join(", ")}`);

// ---------- Mode d'emploi posé dans l'archive ----------
writeFileSync(
  path.join(stage, "LISEZ-MOI.txt"),
  `Pécule ${pkg.version} — archive prête à l'emploi (English below)

Le serveur est déjà construit, avec ses dépendances : il ne faut que Node.js ${pkg.engines.node.replace(">=", "").split(".")[0]} ou plus récent, et une base MySQL 8 ou
MariaDB 10.6 (ou plus récente), vide. Aucun build, aucun gestionnaire de paquets.

  1. node scripts/setup.mjs --base "mysql://utilisateur:motdepasse@127.0.0.1:3306/pecule" --url https://pecule.exemple.fr
       écrit le fichier .env (secrets tirés au hasard) et affiche le lien du premier démarrage
       essai sur sa propre machine : sans --url, l'adresse est http://localhost:3000
  2. node dist/server.mjs
       le serveur crée la base au premier démarrage (hébergeur : fichier d'entrée dist/server.mjs, aucun build)
  3. node scripts/lien.mjs
       redonne le lien à ouvrir pour créer le premier membre du foyer

Contrôler : node scripts/doctor.mjs        Mettre à jour : node scripts/maj.mjs
Guides : docs/guide/installation.md, docs/guide/mise-a-jour.md — un agent IA lit AGENTS.md.
Avec Docker, plus simple : le fichier compose.yaml de la même version suffit (docs/guide/installation.md).

---

Pécule ${pkg.version} — ready-to-run archive

The server is already built, with its dependencies: all you need is Node.js ${pkg.engines.node.replace(">=", "").split(".")[0]} or later and an empty MySQL 8 or
MariaDB 10.6+ database. No build, no package manager.

  1. node scripts/setup.mjs --base "mysql://user:password@127.0.0.1:3306/pecule" --url https://pecule.example.com
  2. node dist/server.mjs
  3. node scripts/lien.mjs        prints the link to open to create the first household member

Check: node scripts/doctor.mjs        Update: node scripts/maj.mjs
The guides are in French (docs/guide/); an AI agent reads AGENTS.md and can do the installation for you.
`,
);

// ---------- Le dossier seul : ce que l'appli de bureau embarque ----------
if (argv.includes("--dossier")) {
  console.log(`✓ Pécule ${pkg.version} — dossier de l'archive dans ${path.relative(root, stage) || stage}`);
  process.exit(0);
}

// ---------- Archives, compose.yaml, empreintes ----------
// Deux fabrications du même commit rendent les mêmes fichiers (les contrôles automatiques le mesurent) : ce qui
// changeait d'une archive à l'autre était autour d'eux — leurs dates, celles de la fabrication ; leur ordre, celui où
// le système rend un dossier ; et l'heure que la compression écrit dans son en-tête. Les trois sont fixés ici : la
// date est celle du commit (`SOURCE_DATE_EPOCH` l'emporte, comme partout où l'on refabrique à l'identique), l'ordre
// est celui des noms, et la compression est faite par Node, qui n'écrit pas d'heure. Hors d'un dépôt git et sans
// cette variable, rien n'est daté : l'archive se fabrique comme avant, et ne se refait pas à l'octet.
const stamp = archiveDate();
const entries = ["pecule"];
const list = (dir, under) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const at = `${under}/${entry.name}`;
    entries.push(at);
    if (entry.isDirectory()) list(path.join(dir, entry.name), at);
  }
};
list(stage, "pecule");
entries.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
// Les deux outils lisent une liste : un nom qui porterait un saut de ligne la fausserait.
const odd = entries.find((entry) => /[\n\r\0]/.test(entry));
if (odd) fail(`Un fichier de l'archive porte un saut de ligne dans son nom : ${JSON.stringify(odd)}`);
if (stamp) for (const entry of entries) utimesSync(path.join(out, entry), stamp, stamp);
// tar : la liste telle quelle (ni parcours, ni ordre du système), puis la compression sans heure. GNU tar et celui
// de macOS lisent tous deux « --no-recursion », « --null » et « -T ». Ni le compte ni le groupe de la machine qui
// fabrique n'y entrent — celui d'une machine de GitHub change d'une image à l'autre —, ce que les deux outils
// n'écrivent pas de la même façon ; et sur Mac, pas de fichier « ._ » pour les attributs étendus.
const names = path.join(out, ".pecule-noms");
writeFileSync(names, `${entries.join("\0")}\0`);
const nobody = /GNU tar/.test(run("tar", ["--version"], out)) ? ["--owner=0", "--group=0", "--numeric-owner"] : ["--uid", "0", "--gid", "0", "--uname", "", "--gname", ""];
run("tar", ["-cf", `${name}.tar`, ...nobody, "--no-recursion", "--null", "-T", names], out, { env: { ...process.env, COPYFILE_DISABLE: "1" } });
writeFileSync(path.join(out, `${name}.tar.gz`), gzipSync(readFileSync(path.join(out, `${name}.tar`))));
for (const file of [names, path.join(out, `${name}.tar`)]) rmSync(file, { force: true });
// zip : les mêmes noms dans le même ordre ; il écrit ses dates à l'heure locale, donc en UTC ici. « -X » en retire
// ce qui tient à la machine (comptes, dates à la seconde).
run("zip", ["-q", "-X", `${name}.zip`, "-@"], out, { input: `${entries.join("\n")}\n`, stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, TZ: "UTC" } });
cpSync("compose.yaml", path.join(out, "compose.yaml"));
const files = OUTPUTS.filter((file) => file !== "SHA256SUMS");
const sums = files.map((file) => `${createHash("sha256").update(readFileSync(path.join(out, file))).digest("hex")}  ${file}`);
writeFileSync(path.join(out, "SHA256SUMS"), `${sums.join("\n")}\n`);

const mo = (octets) => `${(octets / 1_048_576).toFixed(1).replace(".", ",")} Mo`;
let unpacked = 0;
walk(stage, (file) => (unpacked += lstatSync(file).size));
rmSync(stage, { recursive: true, force: true });
npmPackage();
console.log(`✓ Pécule ${pkg.version} — pièces jointes dans ${path.relative(root, out) || out}`);
for (const file of files) console.log(`  ${file.padEnd(name.length + 8)} ${mo(statSync(path.join(out, file)).size)}`);
console.log(`  SHA256SUMS\n  npm/           le paquet npm (l'installateur seul)\n  (archive dépliée : ${mo(unpacked)} ; ${mo(pruned)} de types et de cartes des sources retirés des dépendances)`);
