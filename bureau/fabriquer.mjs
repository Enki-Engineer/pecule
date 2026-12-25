#!/usr/bin/env node
// Fabrique l'appli de bureau de Pécule pour Mac (puce Apple) : « Pécule.app », qui embarque Node, un MySQL réduit à
// son serveur, et l'archive prête à l'emploi de la version. Node seul pour ce script ; la machine qui fabrique a
// besoin de pnpm (l'outil de Tauri est une dépendance de développement du dépôt) et de Rust.
//
// Sous Windows (64 bits), il fabrique l'installateur : « Pecule-windows-setup.exe », qui pose la même appli — les
// mêmes pièces, prises pour Windows — dans le dossier du compte, sans droits d'administrateur. C'est aussi le fichier
// que l'appli installée télécharge pour se mettre à jour.
//
// Sous Linux (64 bits, x64), il fabrique une AppImage : « Pecule-linux-x86_64.AppImage », un fichier qui se lance
// tel quel, sans rien installer, et qui porte les mêmes pièces, prises pour Linux, avec ce qu'il faut à sa fenêtre
// (GTK, WebKitGTK, de quoi jouer un son). Elle se fabrique sur Ubuntu, la plus ancienne des versions visées : les
// bibliothèques de la fenêtre sont celles de la machine qui fabrique, et un programme ne tourne pas sur une
// bibliothèque C plus ancienne que celle qui l'a vu naître (`LINUX_GLIBC`, src/lib/desktop.ts).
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
// Sous Linux : Pecule-linux-x86_64.AppImage, son empreinte (SHA256SUMS-linux) et pecule-linux.json — l'appli met
// l'AppImage d'une version plus récente à la place de son propre fichier.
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
//
// Les outils qui font l'AppImage sont épinglés de même (`bureau/outils.json`) : son lanceur, celui qui règle
// l'environnement de l'appli, et l'outil qui la remplit (linuxdeploy), que celui de Tauri irait sinon chercher
// lui-même — dont un qui n'a pas de version et change sans prévenir. Tauri range la coque et ce que sa fenêtre
// charge ; la fabrication pose ensuite les pièces, que personne ne retouche, relit dans chaque programme ce que
// l'AppImage attend du système, et écrit elle-même le fichier (`buildLinux`).
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, closeSync, cpSync, createReadStream, createWriteStream, existsSync, lstatSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, readlinkSync, readSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { debData } from "../src/lib/deb-file.ts";
import { APPIMAGE_GSTREAMER, APPIMAGE_UNUSED, INSTALLER_NSIS, installerNsis, launcherLibDirs, LINUX_GLIBC, LINUX_GRAPHICS, LINUX_SYSTEM_LIBS, machineNsis, VC_RUNTIME, withoutNsis } from "../src/lib/desktop.ts";
import { elfLoaded, elfNeeds, glibcAbove, leavesWith, looseNeeds, systemNeeds } from "../src/lib/elf-file.ts";
import { bmp, readPng, rgbOf, SIDE_ART, sidePanel } from "../src/lib/installer-art.ts";
import { looseImports, peImports } from "../src/lib/pe-file.ts";

const HELP = `Fabrique l'appli de bureau de Pécule : pour Mac (puce Apple) sur un Mac, son installateur pour Windows sur un Windows,
son AppImage pour Linux (x64) sur Ubuntu.

  node bureau/fabriquer.mjs [--sortie dist/bureau] [--preparer] [--sans-construire] [--sans-preparer] [--config <json>]
  node bureau/fabriquer.mjs --signer [--sortie dist/bureau]

  --preparer          pièces, appli et icônes en place, sans compiler la coque (développement)
  --sans-construire   reprend dist/ tel qu'il est, sans relancer « pnpm build »
  --sans-preparer     reprend les pièces, l'appli et les icônes déjà en place
  --config <json>     réglages de Tauri posés par-dessus les siens
  --signer            signe ce qui a été fabriqué pour les mises à jour (TAURI_SIGNING_PRIVATE_KEY), et rien d'autre

Il faut pnpm et Rust (l'outil de Tauri vient avec les dépendances de développement : pnpm install). Sous Linux, de
plus : ce que la coque demande pour se compiler (WebKitGTK, GTK), les greffons de GStreamer que l'AppImage garde, et
« patchelf », « file », « squashfs-tools ».`;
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
/** Sous Linux, les outils qui font l'AppImage, pour cette machine : épinglés comme les pièces. */
const tools = JSON.parse(readFileSync(path.join(here, "outils.json"), "utf8"))[`${process.platform}-${process.arch}`];
// La signature seule se fait n'importe où : elle ne lit que l'archive déjà fabriquée.
if (!argv.includes("--signer") && !pieces) fail(`L'appli de bureau se fabrique sur un Mac à puce Apple, sur un Windows 64 bits ou sur un Linux 64 bits (x64) (ici : ${process.platform} ${process.arch}).`);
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
/** Combien de fois un téléchargement est demandé avant que la fabrication renonce, et la pause d'avant chaque reprise (elle s'allonge). */
const DOWNLOAD_TRIES = 3;
const DOWNLOAD_PAUSE_MS = 5_000;
/**
 * Un fichier épinglé (`pinned` : bureau/pieces.json, ou bureau/outils.json) : celui du cache si son empreinte est la
 * bonne, sinon pris à son adresse.
 */
async function fetched(p, name, pinned = "bureau/pieces.json") {
  const archive = path.join(cache, path.basename(new URL(p.url).pathname));
  mkdirSync(cache, { recursive: true });
  if (!existsSync(archive) || (await sha256(archive)) !== p.sha256) {
    say(`  téléchargement de ${name} ${p.version}…`);
    // Une connexion rompue en route n'est pas une réponse : le fichier se redemande, quelques fois (relevé le
    // 09/12/2026 : celle du serveur de MySQL, coupée au milieu du fichier sur une machine de GitHub, arrêtait la
    // fabrication). Une réponse en erreur ne se redemande pas, une empreinte qui n'est pas la bonne non plus.
    for (let attempt = 1; ; attempt++) {
      let response = null;
      let cut = null;
      try {
        response = await fetch(p.url);
        if (response.ok && response.body) await pipeline(Readable.fromWeb(response.body), createWriteStream(`${archive}.partiel`));
      } catch (e) {
        cut = String(e?.cause?.code ?? e?.code ?? e?.message ?? e);
      }
      if (!cut && (!response.ok || !response.body)) fail(`${p.url} : réponse ${response.status}.`);
      if (!cut) break;
      rmSync(`${archive}.partiel`, { force: true });
      if (attempt >= DOWNLOAD_TRIES) fail(`${p.url} : le téléchargement s'est interrompu ${DOWNLOAD_TRIES} fois (${cut}). Rien n'en a été pris.`);
      say(`  … le téléchargement s'est interrompu (${cut}) : je le redemande`);
      await new Promise((resolve) => setTimeout(resolve, attempt * DOWNLOAD_PAUSE_MS));
    }
    // L'empreinte épinglée : ce qui ne la porte pas n'entre pas dans l'appli, et ne la fabrique pas.
    const got = await sha256(`${archive}.partiel`);
    if (got !== p.sha256) {
      rmSync(`${archive}.partiel`, { force: true });
      fail(`${name} ${p.version} : l'empreinte du fichier téléchargé (${got}) n'est pas celle de ${pinned}. Rien n'en a été pris.`);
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
    for (const f of ["dist/server.mjs", "scripts/bureau.mjs", "src/lib/desktop.ts", "src/lib/desktop-stops.ts", "src/lib/i18n.ts", "node_modules/mysql2/package.json", "LICENSE"]) if (!existsSync(path.join(target, f))) fail(`L'archive de Pécule ne porte pas ${f}.`);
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

/** Le fichier de l'appli pour Linux, sous le nom qu'il porte à la page des versions. */
const APPIMAGE = "Pecule-linux-x86_64.AppImage";
/**
 * Ce que l'outil de Tauri prend pour le greffon de linuxdeploy qui écrit l'AppImage (« appimage ») : il n'écrit que
 * sa marque. Le vrai greffon n'a pas de version — il se télécharge tel qu'il est ce jour-là, et va lui-même
 * chercher le lanceur qu'il colle en tête du fichier —, et il écrirait l'AppImage avant que les pièces y soient :
 * la fabrication l'écrit elle-même, avec le lanceur épinglé. linuxdeploy lui demande sa version de greffon, son
 * genre, puis de traiter le dossier de l'appli ; l'outil de Tauri lui dit où il attend le fichier (« OUTPUT »).
 */
const OUTPUT_MARK = "pecule-fabrication";
const NO_OUTPUT = `#!/bin/sh
# Pécule : tient la place du greffon « appimage » de linuxdeploy. L'AppImage est écrite par bureau/fabriquer.mjs.
case "$1" in
  --plugin-api-version) echo 0 ;;
  --plugin-type) echo output ;;
  --appdir | --appdir=*) printf '%s\\n' "${OUTPUT_MARK} $2" > "$OUTPUT" ;;
  *) exit 2 ;;
esac
`;

/** Les fichiers d'un dossier, par leur chemin depuis lui, rangés ; un lien y est dit tel quel, jamais suivi. */
function filesOf(dir, rel = "") {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const name = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) found.push(...filesOf(path.join(dir, entry.name), name));
    else found.push(name);
  }
  return found.sort();
}

/**
 * Ce que l'AppImage ajoute aux licences de l'appli : son lanceur, celui qui règle l'environnement, et les paquets
 * d'Ubuntu dont viennent les fichiers de sa fenêtre. linuxdeploy pose la notice du paquet de chaque bibliothèque
 * qu'il va chercher (« usr/share/doc/<paquet>/copyright »), mais pas de ce que ses greffons recopient d'un bloc — les
 * greffons de GStreamer, les modules de GIO, de GTK et de GdkPixbuf, les schémas de GLib —, dont plus d'un paquet
 * n'a aucune bibliothèque à lui. La fabrication retrouve donc le paquet de chaque fichier par la place qu'il avait
 * sur la machine qui fabrique, complète les notices, et s'arrête devant un programme qu'elle ne sait rendre à aucun
 * paquet : rien n'entre dans l'AppImage sans qu'on sache d'où il vient. `files` : les fichiers de la fenêtre, depuis
 * la racine de l'AppImage ; `programs` : ceux qui sont des programmes ; `own` : ceux qui ne viennent d'aucun paquet ;
 * `gone` : ceux que la fabrication vient d'en retirer — la notice de leur paquet, que linuxdeploy avait posée, part
 * avec eux, à moins que le paquet y garde un fichier.
 */
function appImageNotice(appdir, files, programs, own, machine, system, gone = []) {
  const multi = `${machine}-linux-gnu`;
  const doc = path.join(appdir, "usr", "share", "doc");
  const named = (file) => path.posix.basename(file);
  /** Où un fichier de l'AppImage était sur cette machine : au même chemin, ou sous le dossier des bibliothèques de son processeur. */
  const twins = (file) => (file.startsWith("usr/lib/") ? [`/${file}`, `/usr/lib/${multi}/${file.slice(8)}`, `/lib/${multi}/${file.slice(8)}`] : [`/${file}`]);
  /** Les paquets à qui sont des chemins de cette machine. « dpkg-query -S » finit en erreur dès qu'un seul n'est à personne, et dit les autres : c'est sa sortie qui est lue. */
  const owners = (asked) => {
    const r = spawnSync("dpkg-query", ["-S", ...asked], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, env: { ...process.env, LC_ALL: "C" } });
    if (r.error) fail("dpkg-query est introuvable sur cette machine.");
    const found = new Map();
    for (const line of r.stdout.split("\n")) {
      const said = /^(?!diversion )(.+?): (\/.+)$/.exec(line);
      if (said) found.set(said[2], [...(found.get(said[2]) ?? []), ...said[1].split(", ").map((name) => name.split(":")[0])]);
    }
    return found;
  };
  const carried = files.filter((file) => !file.startsWith("usr/share/doc/"));
  const byPath = owners([...new Set(carried.flatMap(twins))]);
  const from = new Map();
  for (const file of carried) {
    const packages = twins(file).flatMap((twin) => byPath.get(twin) ?? []);
    if (packages.length) from.set(file, packages);
  }
  // Une bibliothèque que le système range dans un dossier à elle (celles de PulseAudio) se cherche par son nom.
  const loose = Object.keys(programs).filter((file) => !from.has(file) && path.posix.dirname(file) === "usr/lib");
  const byName = loose.length ? owners(loose.map((file) => `*/${named(file)}*`)) : new Map();
  for (const file of loose) {
    const packages = [...byName].filter(([twin]) => /^\/(usr\/)?lib\//.test(twin) && (named(twin) === named(file) || named(twin).startsWith(`${named(file)}.`))).flatMap(([, names]) => names);
    if (packages.length) from.set(file, packages);
  }
  const orphans = Object.keys(programs).filter((file) => !from.has(file) && !own.includes(file));
  if (orphans.length) fail(`L'AppImage porte ${orphans.length} programme(s) qui ne viennent d'aucun paquet de cette machine : ${orphans.join(", ")}. Sa notice et ses sources ne peuvent pas être dites.`);

  const still = new Set([...from.values()].flat());
  const left = gone.length ? new Set([...owners([...new Set(gone.flatMap(twins))]).values()].flat()) : new Set();
  for (const name of left) if (!still.has(name)) rmSync(path.join(doc, name), { recursive: true, force: true });
  const names = [...new Set([...(existsSync(doc) ? readdirSync(doc) : []), ...still])].sort();
  const known = run("dpkg-query", ["-W", "-f", "${Package}\t${Version}\t${source:Package}\t${source:Version}\n", ...names])
    .split("\n")
    .filter(Boolean)
    .map((line) => line.split("\t"));
  const packages = names.map((name) => known.find(([binary]) => binary === name) ?? fail(`L'AppImage porte la notice ou des fichiers du paquet ${name}, que cette machine n'a pas.`));
  // La notice de chacun : la sienne — ou, pour un paquet qui renvoie à celle d'un autre, celle d'un paquet fait des
  // mêmes sources.
  const noticeOf = (name) => [path.join(doc, name, "copyright"), `/usr/share/doc/${name}/copyright`].find((file) => existsSync(file));
  let added = 0;
  for (const [name, , source] of packages) {
    if (existsSync(path.join(doc, name, "copyright"))) continue;
    const notice = noticeOf(name) ?? packages.filter(([, , other]) => other === source).map(([sibling]) => noticeOf(sibling)).find(Boolean);
    if (!notice) fail(`Cette machine n'a pas la notice du paquet ${name} (/usr/share/doc/${name}/copyright), dont l'AppImage porte des fichiers.`);
    mkdirSync(path.join(doc, name), { recursive: true });
    cpSync(realpathSync(notice), path.join(doc, name, "copyright"));
    added++;
  }
  const tool = (t) => `${`${t.nom} ${t.version}`.padEnd(26)}${t.licence}\n                  ${t.url}\n                  Ses sources : ${t.sources}.`;
  return {
    count: packages.length,
    added,
    attributed: from.size,
    text: `
Sous Linux, l'appli est une AppImage : un fichier qui porte, outre ce qui précède, de quoi se lancer et ouvrir sa
fenêtre sur un système qui n'a rien installé pour elle. Les chemins qui suivent sont dits depuis sa racine
(« --appimage-extract » la déplie, et l'appli se lance alors par le fichier « AppRun » du dossier déplié) ; ce qui
précède y est sous usr/lib/pecule.

${tool(tools.lanceur)}
${tool(tools.apprun)}

Sa fenêtre s'appuie sur GTK, WebKitGTK, GStreamer et ce qu'ils chargent : des fichiers de ${packages.length} paquets
d'${system}, sous usr/lib et usr/share. Ce sont ceux qu'Ubuntu distribue, à ceci près : l'outil qui remplit
l'AppImage (linuxdeploy, et les greffons que Tauri lui joint) retire des programmes leurs symboles de mise au point,
y récrit le dossier où chacun cherche ses bibliothèques, refait pour l'AppImage les listes de modules de GTK, de GIO
et de GdkPixbuf et celle des schémas de GLib, et récrit dans la bibliothèque de WebKit le chemin de ses programmes
(« /usr » y devient « ././ »). Chaque bibliothèque se remplace par une autre version en remplaçant son fichier dans
le dossier déplié. La notice de chaque paquet, avec sa licence — la LGPL pour GTK, WebKitGTK, GLib et GStreamer —,
est dans usr/share/doc/<paquet>/copyright. Ses sources sont celles du paquet source nommé, à cette version :
https://launchpad.net/ubuntu/+source/<paquet source>/<version>.

${packages.map(([binary, version, source, sourceVersion]) => `${binary} ${version}${source !== binary || sourceVersion !== version ? ` (paquet source : ${source} ${sourceVersion})` : ""}`).join("\n")}
`,
  };
}

/**
 * Sous Linux : la coque, puis l'AppImage. L'outil de Tauri compile la coque et remplit le dossier de l'appli — le
 * programme, son lanceur du bureau, ses icônes, et par linuxdeploy tout ce que sa fenêtre charge —, avec les outils
 * épinglés qu'on lui pose là où il les cherche. La fabrication fait le reste : les pièces, posées après lui (il
 * retoucherait leurs programmes), les licences, les contrôles, et le fichier.
 */
async function buildLinux() {
  say("Coque (Rust, Tauri) et AppImage :");
  if (!tools) fail(`bureau/outils.json n'épingle aucun outil pour ${process.platform} ${process.arch} : l'AppImage ne s'y fabrique pas.`);
  const absent = ["mksquashfs", "unsquashfs", "patchelf", "file", "dpkg-query"].filter((tool) => spawnSync(tool, ["--version"], { stdio: "ignore" }).error);
  if (absent.length) fail(`Il manque à cette machine ${absent.join(", ")} : la fabrication de l'AppImage s'en sert (paquets « squashfs-tools », « patchelf », « file » ; « dpkg-query » est celui d'Ubuntu).`);
  // Les bibliothèques de la fenêtre viennent de cette machine, avec leurs notices et leurs sources : Ubuntu.
  const release = readFileSync("/etc/os-release", "utf8");
  const system = /^PRETTY_NAME="?([^"\n]+)"?$/m.exec(release)?.[1] ?? "ce système";
  if (!/^ID=ubuntu$/m.test(release)) fail(`L'AppImage se fabrique sur Ubuntu (ici : ${system}) : c'est là que sont prises, avec leurs notices et leurs sources, les bibliothèques de sa fenêtre.`);
  const machine = { x64: "x86_64", arm64: "aarch64" }[process.arch];
  const conf = JSON.parse(readFileSync(path.join(tauri, "tauri.conf.json"), "utf8"));
  // L'archive de mise à jour se signe à part : la clé n'entre pas dans cette étape.
  const config = ["--config", JSON.stringify({ bundle: { createUpdaterArtifacts: false } })];
  if (argv.includes("--config")) config.push("--config", argv[argv.indexOf("--config") + 1]);
  const pinned = "bureau/outils.json";
  const [runtime, apprun, linuxdeploy] = [await fetched(tools.lanceur, tools.lanceur.nom, pinned), await fetched(tools.apprun, tools.apprun.nom, pinned), await fetched(tools.linuxdeploy, tools.linuxdeploy.nom, pinned)];
  if (statSync(runtime).size !== tools.lanceur.octets) fail(`Le lanceur de l'AppImage pèse ${statSync(runtime).size} octets, pas les ${tools.lanceur.octets} de ${pinned}.`);
  const made = path.join(tauri, "target", "release", "bundle", "appimage");
  const work = mkdtempSync(path.join(os.tmpdir(), "pecule-appimage-"));
  try {
    // L'outil de Tauri ne télécharge que ce qu'il ne trouve pas dans son cache : il y trouve tout, dans un cache
    // fait pour cette fabrication — les outils épinglés, sous le nom qu'il leur donne, et le greffon de sortie.
    const taken = path.join(work, "cache", "tauri");
    const output = `linuxdeploy-plugin-appimage-${machine}/linuxdeploy-plugin-appimage.AppImage`;
    for (const [under, file] of [[tools.apprun.sous, apprun], [tools.linuxdeploy.sous, linuxdeploy]]) {
      mkdirSync(path.dirname(path.join(taken, under)), { recursive: true });
      cpSync(file, path.join(taken, under));
      chmodSync(path.join(taken, under), 0o755);
    }
    mkdirSync(path.dirname(path.join(taken, output)), { recursive: true });
    writeFileSync(path.join(taken, output), NO_OUTPUT, { mode: 0o755 });
    // De GStreamer, linuxdeploy ne voit que les greffons gardés (`APPIMAGE_GSTREAMER`) : ceux de cette machine,
    // recopiés dans un dossier à part — il prendrait sinon tous ceux qu'elle porte, et ce que chacun charge.
    const installed = `/usr/lib/${machine}-linux-gnu/gstreamer-1.0`;
    const lacking = APPIMAGE_GSTREAMER.filter((plugin) => !existsSync(path.join(installed, plugin)));
    if (lacking.length) fail(`Il manque à cette machine des greffons de GStreamer que l'AppImage garde (${installed} : ${lacking.join(", ")}) — paquets « gstreamer1.0-plugins-base », « gstreamer1.0-plugins-good », « gstreamer1.0-alsa », « gstreamer1.0-pulseaudio ».`);
    const plugins = path.join(work, "gstreamer-1.0");
    mkdirSync(plugins);
    for (const plugin of APPIMAGE_GSTREAMER) cpSync(realpathSync(path.join(installed, plugin)), path.join(plugins, plugin));
    // L'AppImage d'une autre fabrication (une autre version, des réglages d'essai) ne passe pas pour celle-ci.
    rmSync(made, { recursive: true, force: true });
    // « --locked » : les paquets de Rust sont ceux de Cargo.lock, pas plus récents.
    const env = { ...process.env, XDG_CACHE_HOME: path.join(work, "cache"), GSTREAMER_PLUGINS_DIR: plugins };
    runTauri(["build", "--bundles", "appimage", ...config, "--", "--locked"], { cwd: tauri, env, stdio: ["ignore", "inherit", "inherit"], encoding: undefined });

    const dirs = existsSync(made) ? readdirSync(made).filter((f) => f.endsWith(".AppDir")) : [];
    if (dirs.length !== 1) fail(`Le dossier de l'appli n'a pas été fabriqué (${made} : ${dirs.join(", ") || "rien"}).`);
    const appdir = path.join(made, dirs[0]);
    // L'outil de Tauri n'a rien écrit lui-même : là où il attendait l'AppImage, il n'y a que la marque du greffon.
    const outputs = readdirSync(made).filter((f) => f.endsWith(".AppImage"));
    const marked = outputs.length === 1 && statSync(path.join(made, outputs[0])).size < 4096 && readFileSync(path.join(made, outputs[0]), "utf8").startsWith(`${OUTPUT_MARK} `);
    if (!marked) fail(`linuxdeploy n'a pas pris le greffon de sortie de la fabrication (${made} : ${outputs.join(", ") || "aucun fichier"}) : l'AppImage qu'il aurait écrite ne serait ni faite du lanceur épinglé, ni complète.`);
    // La version que porte l'appli : celle du dépôt, sauf réglage d'essai — Tauri l'écrit dans le nom du fichier.
    const version = /_(\d+\.\d+\.\d+[^_]*)_[a-z0-9]+\.AppImage$/.exec(outputs[0])?.[1] ?? "?";
    rmSync(path.join(made, outputs[0]));
    // Et il n'a pris aucun autre outil que ceux qu'on lui a posés — sinon le greffon que Tauri ajoute pour ses
    // propres adresses (« asset:// »), épinglé par lui, dont Pécule ne se sert pas et que l'AppImage ne garde pas.
    const asset = "libgsttauriasset.so";
    const allowed = [tools.apprun.sous, tools.linuxdeploy.sous, output, `gstreamer-1.0/${machine}/${asset}`];
    const more = filesOf(taken).filter((file) => !allowed.includes(file));
    if (more.length) fail(`L'outil de Tauri a pris d'autres outils que ceux de ${pinned} : ${more.join(", ")}. Une version qui en change se relit d'abord (crates/tauri-bundler/src/bundle/linux/appimage), puis s'épingle.`);
    rmSync(path.join(appdir, "usr", "lib", "gstreamer-1.0", asset), { force: true });
    // Le lanceur que linuxdeploy enveloppe de ses accroches est bien celui qu'on lui a donné.
    if ((await sha256(path.join(appdir, "AppRun.wrapped"))) !== tools.apprun.sha256) fail(`Le lanceur de l'appli (AppRun.wrapped) n'est pas celui de ${pinned}.`);

    // Les pièces — Node, MySQL, Pécule, leurs licences — sous les noms que les réglages communs leur donnent, là où
    // la coque les cherche (`appimage::pieces`). Posées maintenant : linuxdeploy récrit, dans tout programme du
    // dossier qu'il traite, où chercher ses bibliothèques — Node et MySQL n'étaient plus ceux de leurs éditeurs.
    const inside = path.join(appdir, "usr", "lib", "pecule");
    if (existsSync(inside) || existsSync(path.join(appdir, "usr", "lib", conf.productName))) fail("L'outil de Tauri a rangé des ressources dans l'AppImage : sous Linux, c'est la fabrication qui pose les pièces (« resources », tauri.linux.conf.json).");
    mkdirSync(inside);
    for (const [from, to] of Object.entries(conf.bundle.resources)) cpSync(path.join(tauri, from), path.join(inside, to), { recursive: true, verbatimSymlinks: true });
    for (const f of ["node/bin/node", "mysql/bin/mysqld", "appli/scripts/bureau.mjs", "appli/node_modules/mysql2/package.json", "LICENCES.txt"]) if (!existsSync(path.join(inside, f))) fail(`L'appli ne porte pas ${f}.`);

    // Ce que la fenêtre porte, lu fichier par fichier — les pièces ont eu leur contrôle (`checkLinuxPrograms`) et
    // ne cherchent rien hors d'elles. Aucun lien ne sort de l'AppImage.
    const shell = `usr/bin/${conf.mainBinaryName}`;
    const readWindow = () => {
      const carried = [];
      const programs = {};
      for (const file of filesOf(appdir)) {
        const full = path.join(appdir, file);
        const stat = lstatSync(full);
        if (stat.isSymbolicLink()) {
          const target = path.resolve(path.dirname(full), readlinkSync(full));
          if (path.isAbsolute(readlinkSync(full)) || !target.startsWith(`${appdir}${path.sep}`) || !existsSync(target)) fail(`Un lien de l'AppImage ne désigne rien en elle : ${file} → ${readlinkSync(full)}.`);
        } else if (!stat.isFile()) fail(`L'AppImage porte autre chose qu'un fichier, un dossier ou un lien : ${file}.`);
        else if (!file.startsWith("usr/lib/pecule/")) {
          carried.push(file);
          const needs = stat.size > 64 ? elfNeeds(readFileSync(full)) : null;
          if (needs) programs[file] = needs;
        }
      }
      return { carried, programs };
    };
    // Ce que l'outil de Tauri a rangé là et dont l'appli ne se sert pas s'en va d'abord (`APPIMAGE_UNUSED`,
    // src/lib/desktop.ts) : la bibliothèque des indicateurs, qu'il pose dès que la coque prend l'option
    // « tray-icon » — l'icône de Pécule est un objet du bus de session, la coque ne la charge jamais —, avec ce
    // qu'elle seule demandait, et les descriptions d'introspection que le greffon GTK recopie d'un bloc. Le lanceur
    // dit lui-même où il fait chercher les bibliothèques.
    const libDirs = launcherLibDirs(readFileSync(path.join(appdir, "AppRun.wrapped"), "latin1"));
    if (!libDirs?.includes("usr/lib")) fail("Le lanceur de l'appli (AppRun.wrapped) ne dit plus où il fait chercher les bibliothèques : la fabrication ne peut pas relire ce que l'AppImage attend du système.");
    const filled = readWindow();
    const named = APPIMAGE_UNUSED.libs.flatMap((lib) => libDirs.map((dir) => `${dir}/${lib}`)).filter((file) => filled.programs[file]);
    const unused = leavesWith(filled.programs, named, libDirs);
    const asked = named.filter((file) => !unused.includes(file));
    if (asked.length) fail(`Un programme de l'AppImage demande ${asked.join(", ")} à son chargement : la bibliothèque des indicateurs ne se retire plus (APPIMAGE_UNUSED, src/lib/desktop.ts ; l'icône de la coque, bureau/src-tauri/src/zone.rs).`);
    const described = filled.carried.filter((file) => APPIMAGE_UNUSED.dirs.some((dir) => file.startsWith(`${dir}/`)));
    const removed = [...unused, ...described];
    for (const file of removed) rmSync(path.join(appdir, file));
    for (const dir of APPIMAGE_UNUSED.dirs) rmSync(path.join(appdir, dir), { recursive: true, force: true });
    // Puis ce qu'elle porte, relu : les liens y sont contrôlés de nouveau, sans ce qui vient de partir.
    const { carried, programs } = readWindow();
    if (!programs[shell]) fail(`L'AppImage ne porte pas la coque (${shell}).`);
    // D'où vient chaque fichier, et la notice de son paquet ; les licences de l'appli le disent.
    const notice = appImageNotice(appdir, carried, programs, [shell, "AppRun.wrapped"], machine, system, removed);
    const licences = readFileSync(path.join(resources, "LICENCES.txt"), "utf8");
    writeFileSync(path.join(inside, "LICENCES.txt"), `${licences}${notice.text}`);

    // Tout se lit par n'importe quel compte : l'AppImage se monte telle qu'elle est écrite, sous le compte de la
    // personne, et un fichier fermé aux autres que son propriétaire y serait illisible.
    let unfolded = 0;
    const walk = (dir) => {
      chmodSync(dir, 0o755);
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.isFile()) {
          const stat = lstatSync(full);
          chmodSync(full, stat.mode & 0o111 ? 0o755 : 0o644);
          unfolded += stat.size;
        }
      }
    };
    walk(appdir);

    // Ce que les programmes de la fenêtre chargent : ce qu'aucun des dossiers du lanceur ne porte est demandé au
    // système, et ce doit être, ni plus ni moins, ce que l'appli dit attendre de lui (`LINUX_SYSTEM_LIBS`).
    const outside = systemNeeds(programs, libDirs);
    const extra = outside.filter((o) => !LINUX_SYSTEM_LIBS.includes(o.lib));
    const gone = LINUX_SYSTEM_LIBS.filter((lib) => !outside.some((o) => o.lib === lib));
    if (extra.length || gone.length)
      fail(
        `Ce que l'AppImage attend du système n'est plus ce que l'appli dit en attendre (LINUX_SYSTEM_LIBS, src/lib/desktop.ts).${extra.length ? `\n  de plus : ${extra.map((o) => `${o.lib} (demandée par ${o.by.slice(0, 3).join(", ")}${o.by.length > 3 ? `, et ${o.by.length - 3} autres` : ""})`).join(" ; ")}` : ""}${gone.length ? `\n  de moins : ${gone.join(", ")}` : ""}`,
      );
    const { glibc, by, machines } = looseNeeds(programs);
    if (machines.length !== 1 || machines[0] !== machine) fail(`Les programmes de l'AppImage sont faits pour ${machines.join(" et ") || "aucun processeur"}, pas pour ${machine} seul.`);
    if (!glibc || glibcAbove(glibc, LINUX_GLIBC)) fail(`${by ?? "Aucun programme"} exige la bibliothèque C ${glibc ?? "d'aucune version"} ; l'appli ne demande pas plus que la ${LINUX_GLIBC} (LINUX_GLIBC, src/lib/desktop.ts) : l'AppImage se fabrique sur le système qui porte celle-là.`);
    // Ce qui dessine à l'écran reste au système : l'AppImage n'en porte aucune copie, qui répondrait à sa place.
    const drawn = LINUX_GRAPHICS.filter((lib) => libDirs.some((dir) => existsSync(path.join(appdir, dir, lib))));
    if (drawn.length) fail(`L'AppImage porte ${drawn.join(", ")} : la bibliothèque graphique est celle du système, avec le pilote de la machine (LINUX_GRAPHICS, src/lib/desktop.ts).`);
    // De GStreamer : les greffons gardés, eux seuls, et le programme qui les lit.
    const kept = readdirSync(path.join(appdir, "usr", "lib", "gstreamer-1.0")).sort();
    if (kept.join(" ") !== [...APPIMAGE_GSTREAMER].sort().join(" ")) fail(`L'AppImage ne porte pas les greffons de GStreamer attendus (APPIMAGE_GSTREAMER, src/lib/desktop.ts) : ${kept.join(", ") || "aucun"}.`);
    // La fenêtre trouve ses programmes : WebKit les lance par un chemin que le greffon GTK de l'outil de Tauri
    // récrit depuis le dossier courant de la coque (« /usr » devient « ././ ») — qui reste donc « usr »
    // (`appimage.rs`).
    const helpers = `lib/${machine}-linux-gnu/webkit2gtk-4.1`;
    for (const f of ["WebKitWebProcess", "WebKitNetworkProcess", "injected-bundle/libwebkit2gtkinjectedbundle.so"]) if (!existsSync(path.join(appdir, "usr", helpers, f))) fail(`L'AppImage ne porte pas usr/${helpers}/${f}.`);
    const webkit = readdirSync(path.join(appdir, "usr", "lib")).filter((f) => /^libwebkit2gtk-4\.1\.so\.\d+$/.test(f));
    if (webkit.length !== 1 || !readFileSync(path.join(appdir, "usr", "lib", webkit[0])).includes(`././/${helpers}`)) fail(`La bibliothèque de WebKit (usr/lib/${webkit.join(", ") || "absente"}) ne cherche pas ses programmes par « ././/${helpers} » : l'outil de Tauri ne la retouche plus comme la coque le suppose (appimage.rs).`);
    for (const f of ["AppRun", "apprun-hooks/linuxdeploy-plugin-gtk.sh", "apprun-hooks/linuxdeploy-plugin-gstreamer.sh", "usr/lib/gstreamer1.0/gstreamer-1.0/gst-plugin-scanner"]) if (!existsSync(path.join(appdir, f))) fail(`L'AppImage ne porte pas ${f}.`);
    // Le lanceur du bureau est celui de Pécule (linux/pecule.desktop), rempli par l'outil : il reçoit les adresses
    // et les fichiers qu'on fait ouvrir à l'appli, et demande au bureau le jeton qui fait passer sa fenêtre devant.
    const entry = readFileSync(path.join(appdir, "usr", "share", "applications", `${conf.productName}.desktop`), "utf8").split("\n");
    for (const line of [`Name=${conf.productName}`, `Exec=${conf.mainBinaryName} %U`, `Icon=${conf.mainBinaryName}`, "StartupNotify=true", `StartupWMClass=${conf.mainBinaryName}`, "MimeType=x-scheme-handler/pecule;"]) if (!entry.includes(line)) fail(`Le lanceur du bureau ne dit pas « ${line} » (usr/share/applications/${conf.productName}.desktop).`);

    // Le fichier : le lanceur épinglé, puis le dossier de l'appli en une image compressée, à tout le monde lisible.
    const image = path.join(work, "image.squashfs");
    run("mksquashfs", [appdir, image, "-all-root", "-noappend", "-comp", "zstd", "-Xcompression-level", "19", "-no-xattrs", "-no-progress"]);
    const file = path.join(made, APPIMAGE);
    cpSync(runtime, file);
    await pipeline(createReadStream(image), createWriteStream(file, { flags: "a" }));
    chmodSync(file, 0o755);
    // Relu tel qu'il est écrit : ses premiers octets sont le lanceur, l'image commence où il finit — là où lui-même
    // dit la chercher —, et les pièces qu'on en ressort sont celles qui y sont entrées, à l'octet et au droit près.
    const head = Buffer.alloc(tools.lanceur.octets + 4);
    const fd = openSync(file, "r");
    try {
      readSync(fd, head, 0, head.length, 0);
    } finally {
      closeSync(fd);
    }
    if (createHash("sha256").update(head.subarray(0, tools.lanceur.octets)).digest("hex") !== tools.lanceur.sha256 || head.subarray(tools.lanceur.octets).toString("latin1") !== "hsqs") fail(`${APPIMAGE} ne commence pas par le lanceur de ${pinned}, suivi de l'image de l'appli.`);
    const offset = run(file, ["--appimage-offset"]).trim();
    if (offset !== String(tools.lanceur.octets)) fail(`Le lanceur de ${APPIMAGE} cherche l'image de l'appli à l'octet ${offset}, pas au ${tools.lanceur.octets} où elle est.`);
    const back = path.join(work, "relu");
    run("unsquashfs", ["-no-progress", "-no-xattrs", "-o", String(tools.lanceur.octets), "-d", back, file, "usr/lib/pecule"]);
    let compared = 0;
    for (const [from, to] of Object.entries(conf.bundle.resources)) {
      const [source, reread] = [path.join(tauri, from), path.join(back, "usr", "lib", "pecule", to)];
      if (to === "LICENCES.txt") {
        if (readFileSync(reread, "utf8") !== `${licences}${notice.text}`) fail(`Les licences relues dans ${APPIMAGE} ne sont pas celles de l'appli, suivies de celles de l'AppImage.`);
        continue;
      }
      const [expected, found] = [filesOf(source), filesOf(reread)];
      if (expected.join("\n") !== found.join("\n")) fail(`${to} : les fichiers relus dans ${APPIMAGE} ne sont pas ceux des pièces (${expected.length} attendus, ${found.length} relus).`);
      for (const name of expected) {
        const [a, b] = [lstatSync(path.join(source, name)), lstatSync(path.join(reread, name))];
        const same = a.isSymbolicLink() || b.isSymbolicLink()
          ? a.isSymbolicLink() && b.isSymbolicLink() && readlinkSync(path.join(source, name)) === readlinkSync(path.join(reread, name))
          : a.size === b.size && Boolean(a.mode & 0o111) === Boolean(b.mode & 0o111) && readFileSync(path.join(source, name)).equals(readFileSync(path.join(reread, name)));
        if (!same) fail(`${to}/${name} : le fichier relu dans ${APPIMAGE} n'est pas celui des pièces.`);
        compared++;
      }
    }
    if (run(path.join(back, "usr", "lib", "pecule", "node", pieces.node.programme), ["--version"]).trim() !== `v${pieces.node.version}`) fail("Le Node relu dans l'AppImage ne se lance pas.");
    say(`  ✓ ${APPIMAGE} (${mo(statSync(file).size)} ; dépliée : ${mo(unfolded)})`);
    say(`  ✓ ${Object.keys(programs).length} programmes de la fenêtre lus : ${outside.length} bibliothèques attendues du système, celles que l'appli annonce ; glibc ${glibc} au plus exigée, ${LINUX_GLIBC} permise`);
    say(`  ✓ ${compared} fichiers des pièces relus dans l'AppImage, identiques ; ${kept.length} greffons de GStreamer`);
    say(`  ✓ ${notice.attributed} fichiers de la fenêtre rendus à ${notice.count} paquets d'${system}, chacun avec sa notice (${notice.added} que linuxdeploy n'avait pas posées)`);
    say(`  ✓ retiré de ce que l'outil de Tauri y avait rangé, et dont l'appli ne se sert pas : ${unused.length ? unused.map((file) => path.posix.basename(file)).join(", ") : "aucune bibliothèque"} ; ${described.length} descriptions d'introspection`);
    return { file, version };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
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
  // Sous Linux, la mise à jour est l'AppImage elle-même : l'appli la met à la place de son fichier.
  { archive: APPIMAGE, manifest: "pecule-linux.json", platform: "linux-x86_64" },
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

/** Sous Linux : l'AppImage, sous le nom qu'elle porte à la page des versions, et son empreinte. */
async function publishLinux({ file, version }) {
  mkdirSync(out, { recursive: true });
  for (const f of [APPIMAGE, `${APPIMAGE}.sig`, "pecule-linux.json", "SHA256SUMS-linux"]) rmSync(path.join(out, f), { force: true });
  cpSync(file, path.join(out, APPIMAGE));
  // Elle se lance telle qu'on la reçoit : le droit de s'exécuter en fait partie.
  chmodSync(path.join(out, APPIMAGE), 0o755);
  writeFileSync(path.join(out, "SHA256SUMS-linux"), `${await sha256(path.join(out, APPIMAGE))}  ${APPIMAGE}\n`);
  say(`✓ Pécule ${version} pour Linux — dans ${path.relative(root, out) || out}`);
  say(`  ${APPIMAGE.padEnd(28)} ${mo(statSync(path.join(out, APPIMAGE)).size)}`);
}

/** La version que porte l'appli fabriquée (celle du dépôt, sauf réglage d'essai). */
const versionOf = (app) => run("plutil", ["-extract", "CFBundleShortVersionString", "raw", path.join(app, "Contents", "Info.plist")]).trim();

// ---------- 5. La signature de ce que l'appli télécharge pour se mettre à jour ----------
/**
 * Signe ce qui a été fabriqué — l'archive du Mac, l'installateur de Windows, l'AppImage de Linux, ou tous ceux que
 * le dossier de sortie réunit — et écrit pour chacun ce que l'appli lit pour savoir si une version plus récente est
 * publiée, où la prendre, et quelle signature elle doit porter (`pecule-mac.json`, `pecule-windows.json`,
 * `pecule-linux.json`). Sans la clé : rien, et l'appli fabriquée ne peut pas servir de mise à jour.
 */
function sign() {
  const key = process.env.TAURI_SIGNING_PRIVATE_KEY?.trim();
  const made = UPDATES.filter((u) => existsSync(path.join(out, u.archive)));
  if (!key) return void say(`  (pas de ${(made.length ? made : UPDATES.filter((u) => u.platform.startsWith(WINDOWS ? "windows" : LINUX ? "linux" : "darwin"))).map((u) => u.manifest).join(" ni de ")} : la clé qui signe les mises à jour, TAURI_SIGNING_PRIVATE_KEY, n'est pas donnée)`);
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
  say(LINUX ? `✓ Prêt pour les essais du socle (node bureau/essais/cycle.mjs --mysql bureau/src-tauri/ressources/mysql) et pour compiler la coque (cargo build --manifest-path bureau/src-tauri/Cargo.toml).` : `✓ Prêt pour compiler la coque (cd bureau/src-tauri && pnpm exec tauri build).`);
  process.exit(0);
}
if (WINDOWS) await publishWindows(buildWindows());
else if (LINUX) await publishLinux(await buildLinux());
else await publish(build());
sign();
