#!/usr/bin/env node
// Fabrique l'appli de bureau de Pécule pour Mac (puce Apple) : « Pécule.app », qui embarque Node, un MySQL réduit à
// son serveur, et l'archive prête à l'emploi de la version. Node seul pour ce script ; la machine qui fabrique a
// besoin de pnpm (l'outil de Tauri est une dépendance de développement du dépôt) et de Rust.
//
// Sous Windows (64 bits), il fabrique l'installateur : « Pecule-windows-setup.exe », qui pose la même appli — les
// mêmes pièces, prises pour Windows — dans le dossier du compte, sans droits d'administrateur. C'est aussi le fichier
// que l'appli installée télécharge pour se mettre à jour.
//
// Sous Linux (64 bits, x64), il s'arrête pour l'instant à la préparation (« --preparer ») : les pièces prises pour
// Linux, l'appli et les icônes en place — de quoi compiler la coque et jouer les essais du superviseur. L'appli
// elle-même ne s'y fabrique pas encore.
//
//   node bureau/fabriquer.mjs [--sortie dist/bureau] [--preparer] [--sans-construire] [--sans-preparer] [--config <json>]
//   node bureau/fabriquer.mjs --signer [--sortie dist/bureau]     signe l'archive de mise à jour déjà fabriquée
//
//   --preparer          s'arrête avant la compilation de la coque : pièces, appli et icônes en place (développement)
//   --sans-construire   reprend dist/ tel qu'il est, sans relancer « pnpm build »
//   --sans-preparer     reprend les pièces, l'appli et les icônes déjà en place (une seconde fabrication, à la suite)
//   --config <json>     réglages de Tauri à poser par-dessus les siens (l'essai des mises à jour s'en sert)
//
// Écrit dans le dossier de sortie : Pecule-mac.zip (l'appli), Pecule-mac.app.tar.gz (la même, pour la mise à jour
// par l'appli), leurs empreintes, pecule-mac.sh (l'installation par une commande) et — si la clé qui signe les mises
// à jour est donnée (TAURI_SIGNING_PRIVATE_KEY : la clé, ou son fichier) — pecule-mac.json, que l'appli lit pour se
// mettre à jour. Sous Windows : Pecule-windows-setup.exe, son empreinte (SHA256SUMS-windows) et pecule-windows.json.
// La clé ne sert qu'à cette dernière étape, que « --signer » joue seule, sur n'importe quel système, pour ce qui a
// été fabriqué : dans un flux automatique, rien de ce qui se télécharge ou se compile ne tourne avec elle.
//
// Les pièces viennent de leurs éditeurs, épinglées par leur empreinte (`bureau/pieces.json`) : une pièce qui ne la
// porte pas n'entre pas dans l'appli. Leurs licences sont jointes ; MySQL est distribué sous GPL version 2, tel que
// son éditeur le publie, sans modification. Sous Windows, il s'appuie sur des bibliothèques de Microsoft que l'appli
// ne porte pas (`VC_RUNTIME`, src/lib/desktop.ts) : la fabrication vérifie qu'il n'attend rien d'autre. Sous Linux,
// il en attend deux du système (libaio, libnuma), que des distributions récentes ne proposent plus sous le nom qu'il
// leur donne : l'appli les porte, prises dans un paquet de Debian épinglé de même (« jointes »), et la fabrication lit
// dans chaque programme embarqué qu'il ne cherche rien d'autre hors de l'appli que le socle de Linux.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, cpSync, createReadStream, createWriteStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { debData } from "../src/lib/deb-file.ts";
import { INSTALLER_NSIS, installerNsis, LINUX_GLIBC, machineNsis, VC_RUNTIME, withoutNsis } from "../src/lib/desktop.ts";
import { elfLoaded, elfNeeds, glibcAbove, looseNeeds } from "../src/lib/elf-file.ts";
import { bmp, readPng, rgbOf, SIDE_ART, sidePanel } from "../src/lib/installer-art.ts";
import { looseImports, peImports } from "../src/lib/pe-file.ts";

const HELP = `Fabrique l'appli de bureau de Pécule : pour Mac (puce Apple) sur un Mac, son installateur pour Windows sur un Windows.
Sous Linux (x64), seule la préparation existe pour l'instant : --preparer.

  node bureau/fabriquer.mjs [--sortie dist/bureau] [--preparer] [--sans-construire] [--sans-preparer] [--config <json>]
  node bureau/fabriquer.mjs --signer [--sortie dist/bureau]

  --preparer          pièces, appli et icônes en place, sans compiler la coque (développement)
  --sans-construire   reprend dist/ tel qu'il est, sans relancer « pnpm build »
  --sans-preparer     reprend les pièces, l'appli et les icônes déjà en place
  --config <json>     réglages de Tauri posés par-dessus les siens
  --signer            signe ce qui a été fabriqué pour les mises à jour (TAURI_SIGNING_PRIVATE_KEY), et rien d'autre

Il faut pnpm et Rust (l'outil de Tauri vient avec les dépendances de développement : pnpm install).`;
const argv = process.argv.slice(2);
if (argv.includes("--help") || argv.includes("-h")) {
  console.log(HELP);
  process.exit(0);
}
const fail = (message) => {
  console.error(`✗ ${message}`);
  process.exit(1);
};
for (let i = 0; i < argv.length; i++) {
  if (["--preparer", "--sans-construire", "--sans-preparer", "--signer"].includes(argv[i])) continue;
  if (!["--sortie", "--config"].includes(argv[i]) || argv[++i] === undefined) fail(`Option inconnue ou incomplète : ${argv[i] ?? "--sortie"}\n\n${HELP}`);
}
const WINDOWS = process.platform === "win32";
const LINUX = process.platform === "linux";
const SYSTEM32 = path.join(process.env.SystemRoot || "C:\\Windows", "System32");

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(here);
const tauri = path.join(here, "src-tauri");
const resources = path.join(tauri, "ressources");
const cache = path.join(here, ".pieces");
const out = path.resolve(root, argv.includes("--sortie") ? argv[argv.indexOf("--sortie") + 1] : "dist/bureau");
const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
/** Les pièces de cette machine : celles de son système et de son processeur. */
const pieces = JSON.parse(readFileSync(path.join(here, "pieces.json"), "utf8"))[`${process.platform}-${process.arch}`];
// La signature seule se fait n'importe où : elle ne lit que l'archive déjà fabriquée.
if (!argv.includes("--signer") && !pieces) fail(`L'appli de bureau se fabrique sur un Mac à puce Apple ou sur un Windows 64 bits, et se prépare sur un Linux 64 bits (x64) (ici : ${process.platform} ${process.arch}).`);
if (LINUX && !argv.includes("--signer") && !argv.includes("--preparer")) fail("Sous Linux, la fabrication s'arrête pour l'instant à la préparation : node bureau/fabriquer.mjs --preparer (pièces, appli, icônes). La coque s'y compile et s'y essaie ; l'appli elle-même ne s'y fabrique pas encore.");
const say = (line) => console.log(line);
/**
 * L'outil de Tauri : celui des dépendances de développement du dépôt, à défaut celui de Cargo. Sous Windows, pnpm
 * est un script de commandes, qui abîmerait un argument : l'outil y est lancé par Node, sans intermédiaire.
 */
const tauriJs = path.join(root, "node_modules", "@tauri-apps", "cli", "tauri.js");
const tauriCli = WINDOWS && existsSync(tauriJs) ? [process.execPath, [tauriJs]] : existsSync(path.join(root, "node_modules", ".bin", "tauri")) ? ["pnpm", ["exec", "tauri"]] : ["cargo", ["tauri"]];
const runTauri = (args, options) => run(tauriCli[0], [...tauriCli[1], ...args], options);
/** Le « tar » du système : sous Windows, celui de Windows (il lit aussi un zip), pas celui qu'un autre outil aurait posé devant. */
const TAR = WINDOWS ? path.join(SYSTEM32, "tar.exe") : "tar";
const mo = (octets) => `${(octets / 1_048_576).toFixed(1).replace(".", ",")} Mo`;

function run(command, args, options = {}) {
  const r = spawnSync(command, args, { cwd: root, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...options });
  if (r.error) fail(`${command} est introuvable sur cette machine.`);
  if (r.status !== 0) fail(`${command} ${args.join(" ")} a échoué :\n${`${r.stdout}${r.stderr}`.trim().split("\n").slice(-25).join("\n")}`);
  return r.stdout;
}
const sha256 = (file) =>
  new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    createReadStream(file).on("data", (chunk) => hash.update(chunk)).on("end", () => resolve(hash.digest("hex"))).on("error", reject);
  });
function sizeOf(dir) {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) total += entry.isDirectory() ? sizeOf(path.join(dir, entry.name)) : statSync(path.join(dir, entry.name)).size;
  return total;
}

function dereference(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) {
      const real = realpathSync(full);
      rmSync(full);
      cpSync(real, full, { recursive: true });
    } else if (entry.isDirectory()) dereference(full);
  }
}

// ---------- 1. Les pièces : Node et MySQL, tels que leurs éditeurs les publient ----------
/** Un fichier épinglé (bureau/pieces.json) : celui du cache si son empreinte est la bonne, sinon pris à son adresse. */
async function fetched(p, name) {
  const archive = path.join(cache, path.basename(new URL(p.url).pathname));
  mkdirSync(cache, { recursive: true });
  if (!existsSync(archive) || (await sha256(archive)) !== p.sha256) {
    say(`  téléchargement de ${name} ${p.version}…`);
    const response = await fetch(p.url);
    if (!response.ok || !response.body) fail(`${p.url} : réponse ${response.status}.`);
    await pipeline(Readable.fromWeb(response.body), createWriteStream(`${archive}.partiel`));
    // L'empreinte épinglée dans pieces.json : ce qui ne la porte pas n'entre pas dans l'appli.
    const got = await sha256(`${archive}.partiel`);
    if (got !== p.sha256) {
      rmSync(`${archive}.partiel`, { force: true });
      fail(`${name} ${p.version} : l'empreinte du fichier téléchargé (${got}) n'est pas celle de bureau/pieces.json. Rien n'a été déplié.`);
    }
    cpSync(`${archive}.partiel`, archive);
    rmSync(`${archive}.partiel`, { force: true });
  }
  return archive;
}

async function piece(name) {
  const p = pieces[name];
  const archive = await fetched(p, name);
  const target = path.join(resources, name);
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  // Seulement les fichiers nommés : du MySQL de 640 Mo, il reste son serveur (76 Mo).
  // « tar » reconnaît de lui-même un zip ou une archive « .tar.xz » (celle du MySQL pour Linux).
  run(TAR, [archive.endsWith(".tar.gz") ? "-xzf" : "-xf", archive, "-C", target, "--strip-components=1", ...p.fichiers.map((f) => `${p.racine}/${f}`)]);
  for (const f of p.fichiers) if (!existsSync(path.join(target, f))) fail(`${name} ${p.version} : ${f} manque dans l'archive de l'éditeur.`);
  // Un lien de l'archive devient le fichier qu'il désigne : l'appli ne porte aucun lien (une copie les perdrait).
  dereference(target);
  if (p.bibliotheques) keepLoaded(name, p, archive, target);
  for (const j of p.jointes ?? []) await join(p, j, target);
  return target;
}

/**
 * Sous Linux : du dossier où le programme cherche ses bibliothèques (`bibliotheques`), l'appli ne garde que celles
 * qu'il charge, de proche en proche — lu dans les fichiers (src/lib/elf-file.ts), pas dans une liste tenue à la
 * main. Le MySQL pour Linux en porte cent dix-huit ; son serveur en charge soixante-huit, le reste sert à des
 * greffons que l'appli n'embarque pas.
 */
function keepLoaded(name, p, archive, target) {
  const work = mkdtempSync(path.join(os.tmpdir(), "pecule-piece-"));
  try {
    run(TAR, ["-xf", archive, "-C", work, "--strip-components=1", `${p.racine}/${p.bibliotheques}`]);
    const programs = {};
    const read = (file, rel) => {
      // Un lien vaut le fichier qu'il désigne : le chargeur ne fait pas la différence.
      const needs = existsSync(file) && statSync(file).isFile() ? elfNeeds(readFileSync(file)) : null;
      if (needs) programs[rel] = needs;
    };
    read(path.join(target, p.programme), p.programme);
    for (const lib of readdirSync(path.join(work, p.bibliotheques))) read(path.join(work, p.bibliotheques, lib), `${p.bibliotheques}/${lib}`);
    if (!programs[p.programme]) fail(`${name} ${p.version} : ${p.programme} n'est pas un programme de Linux.`);
    const loaded = elfLoaded(programs, p.programme).filter((file) => file !== p.programme);
    if (!loaded.length) fail(`${name} ${p.version} : ${p.programme} ne charge rien de ${p.bibliotheques} — l'archive de l'éditeur n'a plus la forme attendue.`);
    mkdirSync(path.join(target, p.bibliotheques), { recursive: true });
    for (const file of loaded) cpSync(realpathSync(path.join(work, file)), path.join(target, file));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/**
 * Sous Linux : une bibliothèque que le programme attend du système et que l'appli porte (`jointes`). Elle vient d'un
 * paquet de Debian, épinglé par son empreinte comme les autres pièces et lu sans outil de Debian
 * (src/lib/deb-file.ts) ; elle est posée, telle quelle, parmi les bibliothèques du programme, sous le nom qu'il lui
 * donne, et sa notice avec elle.
 */
async function join(p, j, target) {
  const deb = await fetched(j, j.nom);
  const data = debData(readFileSync(deb));
  if (!data) fail(`${j.nom} ${j.version} : ${path.basename(deb)} n'est pas un paquet de Debian.`);
  const work = mkdtempSync(path.join(os.tmpdir(), "pecule-jointe-"));
  try {
    writeFileSync(path.join(work, data.name), data.data);
    const files = path.join(work, "fichiers");
    mkdirSync(files);
    run(TAR, ["-xf", path.join(work, data.name), "-C", files, `./${j.fichier}`, `./${j.notice}`]);
    const lib = path.join(files, j.fichier);
    // Elle porte bien le nom sous lequel le programme la demande : posée sous un autre, il ne la trouverait pas.
    const soname = elfNeeds(readFileSync(lib))?.soname;
    if (soname !== j.sous) fail(`${j.nom} ${j.version} : ${j.fichier} se nomme ${soname ?? "sans nom"}, pas ${j.sous}.`);
    cpSync(lib, path.join(target, p.bibliotheques, j.sous));
    mkdirSync(path.join(target, "licences"), { recursive: true });
    cpSync(path.join(files, j.notice), path.join(target, "licences", `${j.nom}.txt`));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/**
 * Sous Linux : ce que les programmes embarqués chargent et exigent, lu dans leurs fichiers. Un programme qui tourne
 * sur la machine qui fabrique ne prouve rien pour une autre — elle a peut-être, par chance, la bibliothèque qui
 * manque. Rien n'est cherché hors de l'appli, sinon le socle de Linux ; tout est fait pour ce processeur ; et aucune
 * pièce n'exige une bibliothèque C plus récente que le plancher (`LINUX_GLIBC`, src/lib/desktop.ts).
 */
function checkLinuxPrograms(dirs) {
  const programs = {};
  const read = (dir, rel) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) read(path.join(dir, entry.name), `${rel}/${entry.name}`);
      else {
        const needs = elfNeeds(readFileSync(path.join(dir, entry.name)));
        if (needs) programs[`${rel}/${entry.name}`] = needs;
      }
    }
  };
  for (const [name, dir] of Object.entries(dirs)) read(dir, name);
  const { missing, glibc, by, machines } = looseNeeds(programs);
  if (missing.length) fail(`${missing.map((m) => `${m.by} cherche ${m.lib}`).join(" ; ")} : ni l'appli ni le socle de Linux ne le fournissent (bureau/pieces.json, « jointes »).`);
  const machine = { x64: "x86_64", arm64: "aarch64" }[process.arch];
  if (machines.length !== 1 || machines[0] !== machine) fail(`Les programmes embarqués sont faits pour ${machines.join(" et ") || "aucun processeur"}, pas pour ${machine} seul.`);
  if (!glibc || glibcAbove(glibc, LINUX_GLIBC)) fail(`${by ?? "Aucun programme"} exige la bibliothèque C ${glibc ?? "d'aucune version"} ; les pièces de l'appli ne demandent pas plus que la ${LINUX_GLIBC} (LINUX_GLIBC, src/lib/desktop.ts).`);
  return { count: Object.keys(programs).length, glibc };
}

/**
 * Sous Windows : ce que les programmes de MySQL chargent, lu dans leurs fichiers. Rien ne manque à côté d'eux, et ils
 * n'attendent de Microsoft que les bibliothèques dont le superviseur contrôle la présence avant de les lancer — sur
 * la machine qui fabrique elles sont là, et un lancement réussi ne prouverait rien pour une autre.
 */
function checkWindowsLibraries(dir) {
  const programs = {};
  for (const name of readdirSync(dir)) {
    const imports = /\.(exe|dll)$/i.test(name) ? peImports(readFileSync(path.join(dir, name))) : null;
    if (imports) programs[name] = imports;
  }
  const { missing, runtime } = looseImports(programs, (dll) => existsSync(path.join(SYSTEM32, dll)));
  if (missing.length) fail(`MySQL cherche ${missing.join(", ")}, qui n'est ni dans bureau/pieces.json ni dans Windows.`);
  if (runtime.join(" ") !== [...VC_RUNTIME].sort().join(" ")) fail(`MySQL attend de Microsoft ${runtime.join(", ") || "aucune bibliothèque"} ; le superviseur contrôle ${VC_RUNTIME.join(", ")} (VC_RUNTIME, src/lib/desktop.ts).`);
}

async function prepareParts() {
  say("Pièces (bureau/pieces.json) :");
  const node = await piece("node");
  const mysql = await piece("mysql");
  // Elles tournent, sur cette machine, telles qu'elles sont dans l'appli.
  const nodeVersion = run(path.join(node, pieces.node.programme), ["--version"]).trim();
  if (nodeVersion !== `v${pieces.node.version}`) fail(`Le Node déplié dit ${nodeVersion}, pas v${pieces.node.version}.`);
  const mysqlVersion = run(path.join(mysql, pieces.mysql.programme), ["--no-defaults", "--version"]).trim();
  if (!mysqlVersion.includes(pieces.mysql.version)) fail(`Le MySQL déplié ne dit pas sa version ${pieces.mysql.version} : ${mysqlVersion}`);
  // Aucune bibliothèque de MySQL ne manque : celles qu'il cherche à côté de lui sont toutes là.
  const linux = LINUX ? checkLinuxPrograms({ node, mysql }) : null;
  const joined = pieces.mysql.jointes ?? [];
  // Le texte de la licence des bibliothèques jointes est celui que MySQL porte déjà dans la sienne.
  if (joined.length && !/GNU LESSER GENERAL PUBLIC LICENSE\s+Version 2\.1, February 1999/.test(readFileSync(path.join(mysql, "LICENSE"), "utf8"))) fail("La licence de MySQL ne porte plus le texte de la LGPL version 2.1 : il faut le joindre à l'appli pour les bibliothèques jointes.");
  if (WINDOWS) checkWindowsLibraries(path.dirname(path.join(mysql, pieces.mysql.programme)));
  else if (!LINUX)
    for (const line of run("otool", ["-L", path.join(mysql, "bin", "mysqld")]).split("\n")) {
      const lib = /^\s+@loader_path\/(\S+)/.exec(line)?.[1];
      if (lib && !existsSync(path.join(mysql, "bin", lib))) fail(`MySQL cherche ${lib}, qui n'est pas dans bureau/pieces.json.`);
    }
  // Le Node de l'appli doit suffire à Pécule.
  const need = Number(/(\d+)/.exec(pkg.engines?.node ?? "")?.[1] ?? 0);
  if (Number(pieces.node.version.split(".")[0]) < need) fail(`Pécule demande Node ${need} ; bureau/pieces.json épingle ${pieces.node.version}.`);
  writeFileSync(
    path.join(resources, "LICENCES.txt"),
    `Pécule ${pkg.version} — appli de bureau. Ce qu'elle embarque, et sous quelle licence.

Pécule            ${pkg.license}                          appli/LICENSE
Node.js ${pieces.node.version.padEnd(10)}licence MIT (et celles de ses composants)   node/LICENSE
                  ${pieces.node.url}
MySQL ${pieces.mysql.version.padEnd(12)}GPL version 2                               mysql/LICENSE
                  ${pieces.mysql.url}

MySQL Community Server est distribué ici tel que son éditeur (Oracle) le publie, sans modification : le serveur
« mysqld » et les bibliothèques qu'il charge. Pécule le lance comme un programme à part et lui parle par un socket.
Ses sources : ${pieces.mysql.sources}.
${
  WINDOWS
    ? `
Sous Windows, MySQL s'appuie sur les bibliothèques Visual C++ de Microsoft (${VC_RUNTIME.join(", ")}). Elles ne
sont pas dans cette appli : ce sont celles de Windows, où Microsoft les installe (« Microsoft Visual C++
Redistributable »).
`
    : ""
}${
  joined.length
    ? `
Sous Linux, MySQL charge ${joined.length} bibliothèques qu'il attend du système (${joined.map((j) => j.sous).join(", ")}). Tous les systèmes ne
les installent pas, et les plus récents ne les proposent plus toutes sous ce nom : l'appli les porte, telles que
Debian 12 les distribue, sans modification, parmi celles de MySQL (mysql/${pieces.mysql.bibliotheques}). Chacune se remplace par une
autre version en remplaçant son fichier.

${joined.map((j) => `${`${j.nom} ${j.version}`.padEnd(18)}${j.licence.padEnd(44)}mysql/licences/${j.nom}.txt\n                  ${j.url}\n                  Ses sources : ${j.sources}.`).join("\n")}

Le texte de la LGPL version 2.1 est dans mysql/LICENSE (« GNU LESSER GENERAL PUBLIC LICENSE, Version 2.1 »).
`
    : ""
}`,
  );
  say(`  ✓ Node ${pieces.node.version} (${mo(sizeOf(node))}), MySQL ${pieces.mysql.version} (${mo(sizeOf(mysql))})`);
  if (linux) say(`  ✓ ${linux.count} programmes lus : rien n'est cherché hors de l'appli et du socle de Linux (glibc ${linux.glibc} au plus exigée, ${LINUX_GLIBC} permise)${joined.length ? ` ; jointes : ${joined.map((j) => `${j.nom} ${j.version}`).join(", ")}` : ""}`);
}

// ---------- 2. Pécule : l'archive prête à l'emploi de cette version ----------
function prepareApp() {
  say("Pécule :");
  // pnpm est un script de commandes sous Windows : il lui faut l'interpréteur, et la commande d'un seul tenant.
  if (argv.includes("--sans-construire")) say("  (dist/ repris tel qu'il est)");
  else if (WINDOWS) run("pnpm build", [], { shell: true });
  else run("pnpm", ["build"]);
  const work = mkdtempSync(path.join(os.tmpdir(), "pecule-bureau-"));
  try {
    // Le dossier de l'archive, tel qu'elle le porte, sans passer par elle.
    run(process.execPath, ["scripts/paquet.mjs", "--sortie", work, "--dossier"]);
    const target = path.join(resources, "pecule");
    rmSync(target, { recursive: true, force: true });
    cpSync(path.join(work, "pecule"), target, { recursive: true });
    for (const f of ["dist/server.mjs", "scripts/bureau.mjs", "src/lib/desktop.ts", "node_modules/mysql2/package.json", "LICENSE"]) if (!existsSync(path.join(target, f))) fail(`L'archive de Pécule ne porte pas ${f}.`);
    say(`  ✓ Pécule ${pkg.version} (${mo(sizeOf(target))})`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

// ---------- 3. Icônes et mots de la coque ----------
function prepareShell() {
  // L'icône de l'appli web va d'un bord à l'autre ; celle d'une appli de Mac laisse une marge autour d'elle.
  const icon = readFileSync(path.join(root, "public", "icons", "icon.svg"), "utf8");
  const inner = /^<svg[^>]*viewBox="0 0 512 512"[^>]*>([\s\S]*)<\/svg>\s*$/.exec(icon)?.[1];
  if (!inner) fail("public/icons/icon.svg n'a plus la forme attendue (viewBox 0 0 512 512).");
  const work = mkdtempSync(path.join(os.tmpdir(), "pecule-icone-"));
  try {
    const padded = path.join(work, "icone.svg");
    writeFileSync(padded, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><g transform="translate(100 100) scale(1.609375)">${inner}</g></svg>\n`);
    runTauri(["icon", padded, "--output", path.join(tauri, "icons")], { cwd: tauri });
    for (const extra of ["android", "ios"]) rmSync(path.join(tauri, "icons", extra), { recursive: true, force: true });
    // Sous Windows, une icône va d'un bord à l'autre : celle de l'appli web telle quelle, coins ronds compris. C'est
    // elle que portent le programme, sa fenêtre et la barre des tâches — et les logos choisis à l'écran y sont
    // dessinés de même (`dessiner`, src-tauri/src/apparence.rs).
    const plain = path.join(work, "windows");
    mkdirSync(plain);
    runTauri(["icon", path.join(root, "public", "icons", "icon.svg"), "--output", plain], { cwd: tauri });
    cpSync(path.join(plain, "icon.ico"), path.join(tauri, "icons", "icon.ico"));
    // L'installateur de Windows montre ce logo sur ses pages d'accueil et de fin, sur la couleur de l'appli — à la
    // place de l'image que NSIS pose d'office (`sidebarImage`, tauri.windows.conf.json ; src/lib/installer-art.ts).
    const side = path.join(work, "installateur");
    mkdirSync(side);
    runTauri(["icon", path.join(root, "public", "icons", "icon.svg"), "--output", side, "--png", String(SIDE_ART.logo)], { cwd: tauri });
    const accent = /--color-accent:\s*(#[0-9a-f]{6})\b/i.exec(readFileSync(path.join(root, "src", "styles", "index.css"), "utf8"))?.[1];
    if (!accent) fail("src/styles/index.css ne dit plus la couleur de l'appli (--color-accent).");
    writeFileSync(path.join(tauri, "icons", "installateur.bmp"), bmp(sidePanel(readPng(readFileSync(path.join(side, `${SIDE_ART.logo}x${SIDE_ART.logo}.png`)), inflateSync), rgbOf(accent))));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  cpSync(path.join(root, "public", "icons", "icon.svg"), path.join(tauri, "demarrage", "logo.svg"));
  say("  ✓ icônes");
}

// ---------- 4. La coque, puis l'appli ----------
function build() {
  say("Coque (Rust, Tauri) :");
  // L'archive de mise à jour se fait ici, et se signe à part (`sign`) : la clé n'entre pas dans cette étape.
  const config = ["--config", JSON.stringify({ bundle: { createUpdaterArtifacts: false } })];
  if (argv.includes("--config")) config.push("--config", argv[argv.indexOf("--config") + 1]);
  // « --locked » : les paquets de Rust sont ceux de Cargo.lock, pas plus récents.
  runTauri(["build", "--bundles", "app", ...config, "--", "--locked"], { cwd: tauri, stdio: ["ignore", "inherit", "inherit"], encoding: undefined });
  const app = path.join(tauri, "target", "release", "bundle", "macos", "Pécule.app");
  if (!existsSync(app)) fail(`${app} n'a pas été fabriquée.`);
  const inside = path.join(app, "Contents", "Resources");
  for (const f of ["node/bin/node", "mysql/bin/mysqld", "appli/scripts/bureau.mjs", "appli/node_modules/mysql2/package.json", "LICENCES.txt"]) if (!existsSync(path.join(inside, f))) fail(`L'appli ne porte pas ${f}.`);
  // Signée sans certificat (« ad hoc ») : sur une puce Apple, rien ne se lance sans signature. Celle de Node et celle
  // de MySQL sont celles de leurs éditeurs.
  run("codesign", ["--verify", "--strict", app]);
  for (const f of ["node/bin/node", "mysql/bin/mysqld"]) run("codesign", ["--verify", path.join(inside, f)]);
  if (run(path.join(inside, "node", "bin", "node"), ["--version"]).trim() !== `v${pieces.node.version}`) fail("Le Node de l'appli ne se lance pas.");
  say(`  ✓ Pécule.app (${mo(sizeOf(app))})`);
  return app;
}

/**
 * Sous Windows : la coque, puis son installateur, que Tauri fabrique sur son modèle NSIS avec les accroches de
 * Pécule (src-tauri/windows/accroches.nsh ; réglages : src-tauri/tauri.windows.conf.json).
 */
function buildWindows() {
  say("Coque (Rust, Tauri) et installateur :");
  const config = ["--config", JSON.stringify({ bundle: { createUpdaterArtifacts: false } })];
  if (argv.includes("--config")) config.push("--config", argv[argv.indexOf("--config") + 1]);
  // L'installateur d'une autre fabrication (une autre version, des réglages d'essai) ne passe pas pour celui-ci.
  const made = path.join(tauri, "target", "release", "bundle", "nsis");
  rmSync(made, { recursive: true, force: true });
  // L'outil de Tauri prend un NSIS de la machine avant le sien : il n'en voit aucun, et télécharge celui qu'il épingle.
  const holds = (dir) => existsSync(path.join(dir, "makensis.exe"));
  const env = withoutNsis(process.env, holds);
  const set = machineNsis(process.env, holds);
  if (set.length) say(`  (NSIS de cette machine, laissé de côté : ${set.join(", ")})`);
  runTauri(["build", "--bundles", "nsis", ...config, "--", "--locked"], { cwd: tauri, env, stdio: ["ignore", "inherit", "inherit"], encoding: undefined });
  const setups = existsSync(made) ? readdirSync(made).filter((f) => f.endsWith("-setup.exe")) : [];
  if (setups.length !== 1) fail(`L'installateur n'a pas été fabriqué (${made} : ${setups.join(", ") || "rien"}).`);
  const setup = path.join(made, setups[0]);
  // Il porte tout : plus petit que ses pièces réunies, il lui en manquerait.
  if (statSync(setup).size < 40 * 1_048_576) fail(`${setups[0]} ne pèse que ${mo(statSync(setup).size)} : il ne porte pas l'appli.`);
  // Il est fait par le NSIS que l'outil de Tauri épingle : celui avec lequel il a été essayé, pas celui d'une machine.
  const nsis = installerNsis(readFileSync(setup).toString("latin1"));
  if (nsis !== INSTALLER_NSIS) fail(`${setups[0]} est fabriqué par ${nsis ? `NSIS ${nsis}` : "un NSIS qui ne dit pas sa version"}, pas par le NSIS ${INSTALLER_NSIS} attendu (INSTALLER_NSIS, src/lib/desktop.ts) : l'outil de Tauri en a pris un autre que celui qu'il épingle, ou en épingle un nouveau.`);
  say(`  ✓ ${setups[0]} (${mo(statSync(setup).size)}, NSIS ${nsis})`);
  return setup;
}

/** Le registre des applis de macOS. */
const LSREGISTER = "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister";
const ZIP = "Pecule-mac.zip";
const UPDATE = "Pecule-mac.app.tar.gz";
const SETUP = "Pecule-windows-setup.exe";
/**
 * Ce que l'appli télécharge pour se mettre à jour, par système : le fichier, ce qui l'annonce, et le nom que
 * l'appli donne à sa machine quand elle cherche sa version.
 */
const UPDATES = [
  { archive: UPDATE, manifest: "pecule-mac.json", platform: "darwin-aarch64" },
  { archive: SETUP, manifest: "pecule-windows.json", platform: "windows-x86_64" },
];

async function publish(app) {
  // L'appli fabriquée déclare à macOS les langues de Pécule (src-tauri/Info.plist) : sans elles, il la tient pour
  // anglaise et écrit en anglais ce qu'il ajoute lui-même à ses menus et à ses fenêtres.
  const plist = path.join(app, "Contents", "Info.plist");
  const declared = JSON.parse(run("plutil", ["-extract", "CFBundleLocalizations", "json", "-o", "-", plist]));
  const region = run("plutil", ["-extract", "CFBundleDevelopmentRegion", "raw", plist]).trim();
  if (!Array.isArray(declared) || declared[0] !== "fr" || declared.length < 5 || region !== "fr") fail(`L'appli fabriquée ne déclare pas ses langues à macOS (langues : ${JSON.stringify(declared)}, langue d'origine : ${region}).`);
  // Elle déclare aussi ce qui se dépose sur son icône du Dock — des fichiers et un dossier —, sans devenir
  // l'appli d'aucun fichier : sous un autre rang que « None », macOS la proposerait dans « Ouvrir avec », et
  // pourrait lui faire ouvrir un PDF d'un double-clic.
  const kinds = JSON.parse(run("plutil", ["-extract", "CFBundleDocumentTypes", "json", "-o", "-", plist]));
  const dropped = Array.isArray(kinds) && kinds.length === 2
    && kinds.every((k) => k.LSHandlerRank === "None" && k.CFBundleTypeRole === "Viewer")
    && Array.isArray(kinds[0].CFBundleTypeExtensions) && kinds[0].CFBundleTypeExtensions.includes("pdf")
    && Array.isArray(kinds[1].LSItemContentTypes) && kinds[1].LSItemContentTypes.includes("public.folder");
  if (!dropped) fail(`L'appli fabriquée ne déclare pas à macOS ce qui se dépose sur son icône, ou s'y déclare l'appli d'un fichier (types : ${JSON.stringify(kinds)}).`);
  mkdirSync(out, { recursive: true });
  for (const f of [ZIP, UPDATE, `${UPDATE}.sig`, "pecule-mac.json", "SHA256SUMS-mac"]) rmSync(path.join(out, f), { force: true });
  // « ditto » garde les signatures et les droits des fichiers, qu'un zip ordinaire abîmerait.
  run("ditto", ["-c", "-k", "--sequesterRsrc", "--keepParent", app, path.join(out, ZIP)]);
  // La même appli, dans la forme que l'appli sait déplier sur elle-même pour se mettre à jour.
  run("tar", ["-czf", path.join(out, UPDATE), "-C", path.dirname(app), path.basename(app)], { env: { ...process.env, COPYFILE_DISABLE: "1" } });
  cpSync(path.join(here, "pecule-mac.sh"), path.join(out, "pecule-mac.sh"));
  const sums = [];
  for (const f of [ZIP, UPDATE, "pecule-mac.sh"]) sums.push(`${await sha256(path.join(out, f))}  ${f}`);
  writeFileSync(path.join(out, "SHA256SUMS-mac"), `${sums.join("\n")}\n`);
  // Le paquet fabriqué n'est pas une appli installée. macOS, qui l'a vu naître, l'a pourtant inscrit à son registre,
  // avec le schéma d'adresse qu'il déclare (« pecule:// ») : il lui remettrait le retour d'une connexion à la place de
  // l'appli installée. Il en est retiré.
  if (existsSync(LSREGISTER)) spawnSync(LSREGISTER, ["-u", app], { stdio: "ignore" });
  say(`✓ Pécule ${versionOf(app)} pour Mac — dans ${path.relative(root, out) || out}`);
  for (const f of [ZIP, UPDATE]) say(`  ${f.padEnd(24)} ${mo(statSync(path.join(out, f)).size)}`);
}

/** Sous Windows : l'installateur, sous le nom qu'il porte à la page des versions, et son empreinte. */
async function publishWindows(setup) {
  mkdirSync(out, { recursive: true });
  for (const f of [SETUP, `${SETUP}.sig`, "pecule-windows.json", "SHA256SUMS-windows"]) rmSync(path.join(out, f), { force: true });
  cpSync(setup, path.join(out, SETUP));
  writeFileSync(path.join(out, "SHA256SUMS-windows"), `${await sha256(path.join(out, SETUP))}  ${SETUP}\n`);
  // La version que porte l'installateur : celle du dépôt, sauf réglage d'essai — Tauri l'écrit dans son nom.
  const version = /_(\d+\.\d+\.\d+[^_]*)_x64-setup\.exe$/.exec(path.basename(setup))?.[1] ?? "?";
  say(`✓ Pécule ${version} pour Windows — dans ${path.relative(root, out) || out}`);
  say(`  ${SETUP.padEnd(24)} ${mo(statSync(path.join(out, SETUP)).size)}`);
}

/** La version que porte l'appli fabriquée (celle du dépôt, sauf réglage d'essai). */
const versionOf = (app) => run("plutil", ["-extract", "CFBundleShortVersionString", "raw", path.join(app, "Contents", "Info.plist")]).trim();

// ---------- 5. La signature de ce que l'appli télécharge pour se mettre à jour ----------
/**
 * Signe ce qui a été fabriqué — l'archive du Mac, l'installateur de Windows, ou les deux si le dossier de sortie les
 * réunit — et écrit pour chacun ce que l'appli lit pour savoir si une version plus récente est publiée, où la
 * prendre, et quelle signature elle doit porter (`pecule-mac.json`, `pecule-windows.json`). Sans la clé : rien, et
 * l'appli fabriquée ne peut pas servir de mise à jour.
 */
function sign() {
  const key = process.env.TAURI_SIGNING_PRIVATE_KEY?.trim();
  const made = UPDATES.filter((u) => existsSync(path.join(out, u.archive)));
  if (!key) return void say(`  (pas de ${(made.length ? made : UPDATES.filter((u) => u.platform.startsWith(WINDOWS ? "windows" : "darwin"))).map((u) => u.manifest).join(" ni de ")} : la clé qui signe les mises à jour, TAURI_SIGNING_PRIVATE_KEY, n'est pas donnée)`);
  if (!made.length) fail(`${UPDATES.map((u) => path.join(out, u.archive)).join(" et ")} manquent : fabrique d'abord l'appli.`);
  // La clé elle-même, ou le chemin de son fichier : jamais sur la ligne de commande, que d'autres comptes liraient.
  const env = { ...process.env, TAURI_SIGNING_PRIVATE_KEY: key };
  if (existsSync(key)) {
    delete env.TAURI_SIGNING_PRIVATE_KEY;
    env.TAURI_SIGNING_PRIVATE_KEY_PATH = key;
  }
  if (env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD !== undefined) env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD = env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD.trim();
  // La version est celle du dépôt ; `depuis` : celle à partir de laquelle on vient droit à elle (plus ancienne, il
  // faut un palier, et l'appli le dit).
  const repo = /github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?$/.exec(pkg.repository?.url ?? pkg.repository ?? "")?.[1] ?? "Enki-Engineer/pecule";
  for (const { archive: name, manifest: announced, platform } of made) {
    const archive = path.join(out, name);
    rmSync(`${archive}.sig`, { force: true });
    // La signature couvre aussi la version : l'appli refuse une archive ancienne qu'on lui annoncerait comme nouvelle.
    runTauri(["signer", "sign", "--app-version", pkg.version, archive], { cwd: tauri, env });
    if (!existsSync(`${archive}.sig`)) fail(`${name} n'a pas été signé.`);
    const manifest = { version: pkg.version, depuis: pkg.pecule?.depuis ?? null, pub_date: new Date().toISOString(), platforms: { [platform]: { url: `https://github.com/${repo}/releases/download/v${pkg.version}/${name}`, signature: readFileSync(`${archive}.sig`, "utf8").trim() } } };
    writeFileSync(path.join(out, announced), `${JSON.stringify(manifest, null, 2)}\n`);
    rmSync(`${archive}.sig`, { force: true });
    say(`  ✓ ${announced} (${name} signé)`);
  }
}

if (argv.includes("--signer")) {
  sign();
  process.exit(0);
}
if (!argv.includes("--sans-preparer")) {
  await prepareParts();
  prepareApp();
  prepareShell();
}
if (argv.includes("--preparer")) {
  // Sous Linux, l'appli ne se fabrique pas encore : la suite, ce sont les essais du socle et ceux de la coque.
  say(LINUX ? `✓ Prêt pour les essais du socle (node bureau/essais/cycle.mjs --mysql bureau/src-tauri/ressources/mysql) et ceux de la coque (cargo test --manifest-path bureau/src-tauri/Cargo.toml).` : `✓ Prêt pour compiler la coque (cd bureau/src-tauri && pnpm exec tauri build).`);
  process.exit(0);
}
if (WINDOWS) await publishWindows(buildWindows());
else await publish(build());
sign();
