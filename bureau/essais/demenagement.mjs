#!/usr/bin/env node
// Le déménagement de l'appli pour Windows, joué pour de vrai et sans personne devant l'écran.
//
// Les versions 1.111.0 à 1.111.4 s'installaient dans « %LOCALAPPDATA%\Pecule » : c'est aussi le dossier où un autre
// logiciel du même nom range ses données, et un compte peut porter les deux. L'appli s'installe désormais dans
// « %LOCALAPPDATA%\Pecule.org », et l'installateur y déménage la version en place (windows/accroches.nsh, point 7).
//
// L'essai part de ce que les gens ont : la dernière version publiée dans l'ancien dossier — son installateur, pris à
// l'adresse de sa version et contrôlé par son empreinte (WINDOWS_LAST_IN_LEFT_FOLDER, src/lib/desktop.ts). C'est son
// désinstallateur, déjà publié, que le nouvel installateur doit savoir lancer : il ne se refabrique pas. À côté
// d'elle, dans le même dossier, les fichiers d'un voisin — des témoins, relus à l'octet près après chaque geste. Puis
// chaque chemin par lequel la nouvelle version arrive :
//
//   1. sans fenêtre (« /S ») : un outil qui prépare des postes ;
//   2. sans fenêtre, dans un compte où il ne reste de Pécule que le chemin de l'ancien dossier, noté au registre ;
//   3. par ses fenêtres : qui a téléchargé l'installateur et le lance ;
//   4. comme l'appli se met à jour d'elle-même (« /P /R /UPDATE /ARGS … »), l'appli ouverte sur un foyer ;
//   5. et le retour : l'installateur publié, relancé sur la nouvelle version.
//
// À chaque fois : l'appli est dans le nouveau dossier ; l'ancien ne garde que les fichiers du voisin ; ce qui
// désignait l'appli là-bas la suit — ses raccourcis du menu Démarrer et du bureau, ceux qu'on épingle à la barre des
// tâches, sa commande d'ouverture de session, « pecule:// » — ; et un raccourci qui lance autre chose n'est pas touché.
//
// Il installe et désinstalle réellement, et pose des fichiers dans « %LOCALAPPDATA%\Pecule » : il ne se joue que sur
// une machine jetable, et on le lui dit (« --machine-jetable »). Il refuse un compte où un Pécule est installé, qui
// en porte les données, ou qui porte ce dossier — celui d'un vrai voisin —, et retire ce qu'il a posé.
//
//   node bureau/fabriquer.mjs                                       fabrique dist/bureau/Pecule-windows-setup.exe
//   node bureau/essais/demenagement.mjs --machine-jetable [--installateur <Pecule-windows-setup.exe>]
//                                       [--publiee <installateur de la dernière version de l'ancien dossier>]
//                                       [--captures <dossier>] [--garder]
//
// Ce qui n'est pas joué ici : une icône épinglée pour de bon à la barre des tâches — l'essai pose dans son dossier
// la copie que Windows y fait d'un raccourci, sans l'inscrire à la barre — ; la mise à jour lancée par l'appli
// publiée elle-même, qui ne se fie qu'à la clé du projet — l'essai lance le nouvel installateur par la ligne de
// commande qu'elle lui donnerait — ; une version en place qui ne se laisse pas retirer (l'installation se fait alors
// sur place, une fois encore) ; et Windows 10.
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WINDOWS_APP_FOLDER, WINDOWS_LAST_IN_LEFT_FOLDER, WINDOWS_LEFT_FOLDER } from "../../src/lib/desktop.ts";
import { DEFAULT_REPO } from "../../src/lib/version.ts";
import { again, recette, sleep, socketOpen, until } from "./lib/coque.mjs";
import {
  clearToasts,
  fileVersion,
  forgetInstallerMemory,
  forgetLogin,
  forgetTaskLists,
  installedApp,
  installerMemory,
  installerPages,
  loginCommand,
  makeShortcut,
  pageLine,
  peculeFound,
  pinnedFolder,
  runningFrom,
  schemeCommand,
  setLogin,
  shortcutFolders,
  shortcutOf,
  stopFrom,
  taskLists,
  WINDOWS,
} from "./lib/systeme.mjs";

const argv = process.argv.slice(2);
const value = (name) => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1] : undefined);
const root = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const refuse = (message) => {
  console.error(`✗ ${message}`);
  process.exit(1);
};
if (!WINDOWS) refuse("Cet essai joue l'installateur de l'appli pour Windows : il ne se lance que sous Windows.");
const setup = path.resolve(root, value("installateur") ?? "dist/bureau/Pecule-windows-setup.exe");
if (!existsSync(setup)) refuse(`${setup} manque : « node bureau/fabriquer.mjs » le fabrique.`);
if (!argv.includes("--machine-jetable")) refuse("Cet essai installe Pécule dans ce compte, puis le désinstalle, pour de vrai : il ne se joue que sur une machine jetable. Si c'en est une, dis-le : --machine-jetable.");
const found = peculeFound();
if (found.length) refuse(`Ce compte porte déjà Pécule, ou le dossier d'un logiciel du même nom (${found.join(" ; ")}) : l'essai n'y touche pas.`);

const PUBLISHED = WINDOWS_LAST_IN_LEFT_FOLDER;
const version = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).version;
const conf = JSON.parse(readFileSync(path.join(root, "bureau", "src-tauri", "tauri.conf.json"), "utf8"));
const NAME = conf.productName;
/** L'identifiant sous lequel Windows connaît l'appli : celui que l'installateur donne à ses raccourcis. */
const identifier = conf.identifier;
/** Où l'appli va désormais, et le dossier qu'elle a quitté — celui où un voisin range ses données. */
const fresh = path.join(process.env.LOCALAPPDATA, WINDOWS_APP_FOLDER);
const left = path.join(process.env.LOCALAPPDATA, WINDOWS_LEFT_FOLDER);
const [newExe, oldExe] = [path.join(fresh, "pecule.exe"), path.join(left, "pecule.exe")];
/** Les données du foyer, là où l'appli les range quand on ne lui dit rien (lieu.rs) : elles ne déménagent pas. */
const household = path.join(process.env.APPDATA, "Pecule");
const webData = [path.join(process.env.LOCALAPPDATA, identifier), path.join(process.env.APPDATA, identifier)];
/** Ce que porte l'appli installée. */
const PIECES = ["pecule.exe", "node\\node.exe", "mysql\\bin\\mysqld.exe", "appli\\scripts\\bureau.mjs", "appli\\dist\\server.mjs", "LICENCES.txt", "uninstall.exe"];
const work = realpathSync(mkdtempSync(path.join(os.tmpdir(), "pecule-recette-demenagement-")));
const out = path.resolve(value("captures") ?? path.join(work, "images"));
mkdirSync(out, { recursive: true });

let failures = 0;
const check = (ok, what, detail = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "✓" : "✗"} ${what}${!ok && detail ? ` — ${detail}` : ""}`);
};
const note = (what) => console.log(`  (${what})`);
const same = (a, b) => !!a && !!b && path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
const seconds = (since) => `${((Date.now() - since) / 1000).toFixed(0)} s`;
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
/** Lance un programme et rend son code de sortie ; `null` s'il n'a pas fini dans le délai — il est alors arrêté. */
const run = (file, args, limit = 600_000) => again(file, args, process.env, limit);
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const appRuns = (dir) => runningFrom(dir).some((program) => program.toLowerCase().endsWith("\\pecule.exe"));

// ---------- L'installateur de la dernière version publiée dans l'ancien dossier ----------
/** Donné (« --publiee »), ou pris à l'adresse de sa version ; dans les deux cas, il n'est lancé que si c'est bien lui. */
async function publishedInstaller() {
  const given = value("publiee");
  const file = given ? path.resolve(given) : path.join(work, "publiee", PUBLISHED.fichier);
  if (!given) {
    mkdirSync(path.dirname(file));
    const address = `https://github.com/${DEFAULT_REPO}/releases/download/v${PUBLISHED.version}/${PUBLISHED.fichier}`;
    let last = "";
    for (let attempt = 1; attempt <= 3 && !existsSync(file); attempt++) {
      try {
        const answer = await fetch(address, { signal: AbortSignal.timeout(300_000) });
        if (!answer.ok) throw new Error(`réponse ${answer.status}`);
        writeFileSync(file, Buffer.from(await answer.arrayBuffer()));
      } catch (e) {
        last = e instanceof Error ? e.message : String(e);
        await sleep(5_000 * attempt);
      }
    }
    if (!existsSync(file)) throw new Error(`l'installateur de la ${PUBLISHED.version} ne se télécharge pas (${address} : ${last})`);
  } else if (!existsSync(file)) throw new Error(`${file} manque`);
  const bytes = readFileSync(file);
  const sum = sha(bytes);
  if (bytes.length !== PUBLISHED.octets || sum !== PUBLISHED.sha256) throw new Error(`${file} n'est pas l'installateur publié de la ${PUBLISHED.version} (${bytes.length} octets, ${sum}) : il n'est pas lancé`);
  note(`installateur de la ${PUBLISHED.version} : ${given ? "donné" : "téléchargé"}, ${bytes.length} octets, empreinte contrôlée`);
  return file;
}

// ---------- Les fichiers d'un voisin, dans le dossier que l'appli a quitté ----------
/** Des noms qu'aucune version de Pécule ne pose dans son dossier, et des octets tirés pour l'essai. */
const WITNESSES = new Map(
  ["comptes.db", "reglages.json", "journal.log", "sauvegardes\\comptes-2026-11.db"].map((name, rank) => [name, Buffer.concat([Buffer.from(`fichier d'un autre logiciel — essai du déménagement (${name})\n`), Buffer.from(sha(`${Date.now()}-${rank}`), "hex")])]),
);
const sums = new Map([...WITNESSES].map(([name, bytes]) => [name, sha(bytes)]));
/** Tout ce que le dossier porte — fichiers et dossiers —, par son chemin depuis lui. */
const entries = (dir) => {
  try {
    return readdirSync(dir, { recursive: true }).map(String).sort();
  } catch {
    return null;
  }
};
/** Ce que le voisin y range : ses fichiers, et les dossiers qui les portent. */
const NEIGHBOUR = [...new Set([...WITNESSES.keys()].flatMap((name) => (path.dirname(name) === "." ? [name] : [path.dirname(name), name])))].sort();
function layWitnesses() {
  for (const [name, bytes] of WITNESSES) {
    mkdirSync(path.dirname(path.join(left, name)), { recursive: true });
    writeFileSync(path.join(left, name), bytes);
  }
}
/**
 * Ce qui cloche dans le dossier quitté : un fichier du voisin qui manque ou qui a changé ; et — `alone` — tout ce
 * qui s'y trouve de plus, une fois Pécule parti. Vide : tout y est comme le voisin l'a laissé.
 */
function neighbour({ alone = false } = {}) {
  const wrong = [];
  for (const [name, sum] of sums) {
    const file = path.join(left, name);
    if (!existsSync(file)) wrong.push(`${name} manque`);
    else if (sha(readFileSync(file)) !== sum) wrong.push(`${name} a changé`);
  }
  if (alone) {
    const more = (entries(left) ?? []).filter((name) => !NEIGHBOUR.includes(name));
    if (more.length) wrong.push(`en plus : ${more.slice(0, 10).join(", ")}${more.length > 10 ? ", …" : ""}`);
  }
  return wrong;
}
function liftWitnesses() {
  for (const name of WITNESSES.keys()) rmSync(path.join(left, name), { force: true });
  // Les dossiers ne partent que vides : « rmdir », jamais un effacement de tout ce qu'ils portent.
  for (const dir of [...NEIGHBOUR.filter((name) => !WITNESSES.has(name)).map((name) => path.join(left, name)), left]) {
    try {
      rmdirSync(dir);
    } catch {
      // Il porte autre chose : le bilan de fin le dira.
    }
  }
}

// ---------- Ce qui désigne l'appli dans le compte ----------
const SHORTCUT = `${NAME}.lnk`;
const { menu, desk } = shortcutFolders();
const pinned = pinnedFolder();
/** Les dossiers que l'essai crée pour y poser ses raccourcis épinglés, du plus profond au moins profond. */
const madeDirs = [];
for (let dir = pinned; !existsSync(dir) && path.dirname(dir) !== dir; dir = path.dirname(dir)) madeDirs.push(dir);
const LINKS = {
  menu: path.join(menu, SHORTCUT),
  desk: path.join(desk, SHORTCUT),
  // Épingler, c'est recopier là le raccourci du menu Démarrer : c'est ce que l'essai fait, à l'octet près.
  pin: path.join(pinned, SHORTCUT),
  // Un raccourci épinglé qui nomme aussi l'icône du programme : il doit prendre celle du nouveau.
  iconPin: path.join(pinned, `${NAME} (essai, avec son icône).lnk`),
};
/** Des raccourcis qui lancent autre chose, dans le même dossier : aucun ne doit changer d'un octet. */
const DECOYS = new Map([
  [path.join(pinned, "Bloc-notes (essai).lnk"), path.join(process.env.SystemRoot || "C:\\Windows", "System32", "notepad.exe")],
  [path.join(pinned, "Un autre logiciel du même nom (essai).lnk"), path.join(process.env.LOCALAPPDATA, "Programs", "Pecule", "Pecule.exe")],
  [path.join(pinned, "Un programme du voisin (essai).lnk"), path.join(left, "outil.exe")],
]);
const decoySums = new Map();
/** Les raccourcis épinglés de l'essai : posés une fois l'ancienne version en place, son raccourci du menu Démarrer là. */
function layPins() {
  mkdirSync(pinned, { recursive: true });
  copyFileSync(LINKS.menu, LINKS.pin);
  makeShortcut(LINKS.iconPin, oldExe, { dir: left, icon: `${oldExe},0` });
  for (const [file, target] of DECOYS) {
    if (existsSync(file)) continue;
    makeShortcut(file, target);
    if (existsSync(file)) decoySums.set(file, sha(readFileSync(file)));
  }
}
const liftPins = () => {
  for (const file of [LINKS.pin, LINKS.iconPin]) rmSync(file, { force: true });
};
const decoysChanged = () => [...DECOYS.keys()].filter((file) => !decoySums.has(file) || !existsSync(file) || sha(readFileSync(file)) !== decoySums.get(file)).map((file) => path.basename(file));
/** Un raccourci lance-t-il ce programme, depuis son dossier ? */
const leads = (file, exe) => {
  const link = shortcutOf(file);
  return !!link && same(link.cible, exe) && same(link.dossier, path.dirname(exe));
};
const iconOf = (file) => (shortcutOf(file)?.icone ?? "").toLowerCase();
/** L'identifiant de l'appli, que son raccourci porte : c'est par lui que sa fenêtre rejoint l'icône épinglée. */
const carriesId = (file) => existsSync(file) && readFileSync(file).includes(Buffer.from(identifier, "utf16le"));
const told = (files) => files.map((file) => `${path.basename(file)} → ${JSON.stringify(shortcutOf(file))}`).join(" ; ");
/** Une liste de raccourcis de la barre des tâches nomme-t-elle ce programme ? Lue en UTF-16 aux deux alignements, et dans la page de codes. */
const names = (file, exe) => {
  const bytes = readFileSync(file);
  return [bytes.toString("latin1"), bytes.toString("utf16le"), bytes.subarray(1).toString("utf16le")].some((text) => text.toLowerCase().includes(exe.toLowerCase()));
};

// ---------- Installer, désinstaller ----------
/**
 * La dernière version publiée, posée sans fenêtre : elle va dans le dossier quitté, à côté de ce que le voisin y range.
 * Elle y va comme chez qui l'a installée : dans un compte où aucun installateur de Pécule n'a rien noté. Un
 * installateur retourne là où le précédent a posé l'appli — le chemin reste au registre après une désinstallation
 * ordinaire —, et les essais joués avant celui-ci sur la machine y laissent le nouveau dossier : la version publiée
 * s'y installait, et l'essai s'arrêtait à son premier pas (relevé le 10/12/2026 sur la machine de GitHub).
 */
async function putPublished(file) {
  forgetInstallerMemory();
  const code = await run(file, ["/S"]);
  const app = installedApp();
  if (code !== 0 || !app || !same(app.dossier, left) || app.version !== PUBLISHED.version) throw new Error(`la ${PUBLISHED.version} publiée ne s'installe pas dans ${left} (code ${code}, ${JSON.stringify(app)}) : la suite ne peut pas se jouer`);
  return app;
}
/** Désinstalle sans fenêtre, et attend la fin : le désinstallateur se recopie ailleurs et rend la main aussitôt. */
async function takeOff(dir, args) {
  const code = await run(path.join(dir, "uninstall.exe"), args, 120_000);
  await until(() => !installedApp() && !existsSync(path.join(dir, "pecule.exe")) && !existsSync(path.join(dir, "uninstall.exe")), 300_000, "la désinstallation ne se termine pas");
  // Le dossier part un instant après son dernier fichier — s'il est vide : celui du voisin, lui, reste.
  if (!same(dir, left)) await until(() => !existsSync(dir), 15_000, "").catch(() => undefined);
  return code;
}
/** Joue un programme d'installation avec ses fenêtres, et dit ses pages une à une. */
function play(program, name, options) {
  const said = installerPages(program, path.join(out, name), options);
  console.log(`\n— ${name} : ${said.pages.length} page(s) en ${said.end?.secondes ?? "?"} s`);
  for (const page of said.pages) console.log(`  ${pageLine(page, said.pressed)}`);
  for (const error of said.errors.slice(0, 6)) console.log(`  [pages.ps1] ${error}`);
  return said;
}

// ---------- L'appli, ouverte en recette ----------
const socket = path.join(work, "recette.sock");
const r = recette(socket);
let shell = null;
// L'appli tourne sur ses propres pièces : rien, dans son environnement, ne lui en désigne d'autres. Sa liste de
// raccourcis est donnée pour de bon à Windows, et son ouverture avec la session lue au registre du compte : c'est
// ce que le déménagement doit faire suivre.
const plain = { ...process.env, PECULE_COQUE_LANGUE: "fr", PECULE_LISTE_REELLE: "1", PECULE_OUVERTURE_REELLE: "1" };
for (const name of ["PECULE_COQUE_NODE", "PECULE_COQUE_MYSQL", "PECULE_COQUE_PECULE"]) delete plain[name];
async function launch(exe) {
  rmSync(socket, { force: true });
  // Sans « --donnees » : sur le dossier du compte, comme d'un double clic.
  shell = spawn(exe, ["--recette", socket], { env: plain, stdio: "ignore" });
  shell.exited = new Promise((resolve) => shell.once("exit", (code) => resolve(code)));
  await socketOpen(socket, shell);
}
const lockOf = () => JSON.parse(readFileSync(path.join(household, "bureau.json"), "utf8"));
/** La fenêtre note la demande de se fermer, puis s'arrête : on la lit tant qu'elle répond encore. */
async function notedQuit(ms) {
  const deadline = Date.now() + ms;
  let noted = false;
  while (!noted && shell.exitCode === null && Date.now() < deadline) {
    noted = await r.journal("second-lancement").then((all) => all.some((j) => j["second-lancement"] === "quitter"), () => false);
    await sleep(100);
  }
  return noted;
}
const session = () => until(() => r.jsAsync(`return (await fetch("/api/auth/me")).json()`), 60_000, "la page ne répond pas");
/** La liste de raccourcis que l'appli a donnée à Windows, une fois qu'une page de Pécule a dit ce qu'elle sait faire. */
const listed = () => until(async () => ((await r.ask({ liste: true })).donnee ? taskLists() : null), 60_000, "").then((files) => until(() => (taskLists().length ? taskLists() : null), 20_000, "").catch(() => files), () => []);

let dir = left;
try {
  const published = await publishedInstaller();

  // ---------- 0. Le point de départ : la dernière version publiée, à côté des fichiers d'un voisin ----------
  layWitnesses();
  let t0 = Date.now();
  let app = await putPublished(published);
  check(neighbour().length === 0, `la ${PUBLISHED.version}, telle qu'elle est publiée, s'installe dans « ${WINDOWS_LEFT_FOLDER} », à côté de ce qu'un autre logiciel y range (${seconds(t0)})`, neighbour().join(" ; "));
  layPins();
  setLogin(`"${oldExe}" --session`);
  const links = [LINKS.menu, LINKS.desk, LINKS.pin, LINKS.iconPin];
  check(
    links.every((file) => leads(file, oldExe)) && carriesId(LINKS.pin) && iconOf(LINKS.iconPin) === `${oldExe},0`.toLowerCase() && schemeCommand() === `"${oldExe}" "%1"` && loginCommand() === `"${oldExe}" --session`,
    "avant : ses raccourcis — menu Démarrer, bureau, barre des tâches —, « pecule:// » et sa commande d'ouverture de session désignent le programme de ce dossier",
    `${told(links)} ; ${schemeCommand()} ; ${loginCommand()}`,
  );
  check(decoySums.size === DECOYS.size && decoysChanged().length === 0, "… et trois raccourcis épinglés lancent autre chose : un programme de Windows, un autre logiciel du même nom, un programme du voisin", told([...DECOYS.keys()]));

  // ---------- 1. La nouvelle version, sans fenêtre ----------
  t0 = Date.now();
  let code = await run(setup, ["/S"]);
  app = installedApp();
  check(code === 0 && !!app && same(app.dossier, fresh) && app.version === version, `la nouvelle version (${version}), lancée sans fenêtre, déménage l'appli dans « ${WINDOWS_APP_FOLDER} » (${seconds(t0)})`, `code ${code}, ${JSON.stringify(app)}`);
  if (!app) throw new Error("l'appli n'est plus installée : la suite ne peut pas se jouer");
  dir = app.dossier;
  let missing = PIECES.filter((piece) => !existsSync(path.join(fresh, piece)));
  check(missing.length === 0 && fileVersion(newExe).startsWith(version), "… avec ses pièces : la fenêtre, Node, MySQL, Pécule, les licences et son désinstallateur", `manquent : ${missing.join(", ")} ; programme : ${fileVersion(newExe)}`);
  check(neighbour({ alone: true }).length === 0, "le dossier quitté ne garde que ce que le voisin y rangeait, à l'octet près : Pécule en a retiré ses fichiers, et rien d'autre", neighbour({ alone: true }).join(" ; "));
  check(leads(LINKS.menu, newExe) && leads(LINKS.desk, newExe), "ses raccourcis du menu Démarrer et du bureau lancent le programme du nouveau dossier", told([LINKS.menu, LINKS.desk]));
  check(leads(LINKS.pin, newExe) && carriesId(LINKS.pin), "le raccourci épinglé à la barre des tâches l'a suivie, sans perdre l'identifiant par lequel sa fenêtre le rejoint", told([LINKS.pin]));
  check(leads(LINKS.iconPin, newExe) && iconOf(LINKS.iconPin) === `${newExe},0`.toLowerCase(), "… et celui qui nommait l'icône de l'ancien programme prend celle du nouveau", told([LINKS.iconPin]));
  check(decoysChanged().length === 0, "les raccourcis qui lancent autre chose n'ont pas changé d'un octet", decoysChanged().join(", "));
  check(schemeCommand() === `"${newExe}" "%1"` && loginCommand() === `"${newExe}" --session`, "« pecule:// » et l'ouverture de session désignent le nouveau programme, ce qui suit la commande gardé tel quel", `${schemeCommand()} ; ${loginCommand()}`);
  check(runningFrom(left).length === 0 && runningFrom(fresh).length === 0, "installée sans fenêtre, elle n'est pas lancée", [...runningFrom(left), ...runningFrom(fresh)].join(", "));
  code = await takeOff(fresh, ["/S", "/DELETEAPPDATA"]);
  check(code === 0 && !installedApp() && !existsSync(fresh) && neighbour({ alone: true }).length === 0 && loginCommand() === "", "désinstallée de là, elle ne laisse rien — et le dossier du voisin n'a pas bougé", `code ${code} ; ${JSON.stringify(installedApp())} ; ${existsSync(fresh) ? `${fresh} reste` : ""} ; ${neighbour({ alone: true }).join(" ; ")} ; ${loginCommand()}`);
  liftPins();

  // ---------- 2. Il ne reste de Pécule que le chemin du dossier quitté, noté au registre ----------
  // Une désinstallation ordinaire garde ce que l'installateur a noté pour la fois suivante : relancé sans fenêtre,
  // il retournerait dans ce dossier — où il n'y a plus que les fichiers du voisin.
  await putPublished(published);
  await takeOff(left, ["/S"]);
  check(!installedApp() && !existsSync(oldExe) && same(installerMemory(), left) && neighbour({ alone: true }).length === 0, `la ${PUBLISHED.version} désinstallée sans cocher sa case : il n'en reste que le chemin du dossier quitté, au registre — et les fichiers du voisin`, `${JSON.stringify(installedApp())} ; noté : ${installerMemory() || "rien"} ; ${neighbour({ alone: true }).join(" ; ")}`);
  code = await run(setup, ["/S"]);
  app = installedApp();
  check(code === 0 && !!app && same(app.dossier, fresh) && app.version === version && neighbour({ alone: true }).length === 0, "la nouvelle version, lancée sans fenêtre, n'y retourne pas : elle s'installe dans le nouveau dossier, et rien n'est posé chez le voisin", `code ${code}, ${JSON.stringify(app)} ; ${neighbour({ alone: true }).join(" ; ")}`);
  if (app) {
    dir = app.dossier;
    await takeOff(app.dossier, ["/S", "/DELETEAPPDATA"]);
  }

  // ---------- 3. La nouvelle version, par ses fenêtres ----------
  // Qui a téléchargé l'installateur et le lance : sa page « une autre version est installée » retire l'ancienne par
  // son propre désinstallateur, avec ses fenêtres, puis la nouvelle est posée — dans le dossier que sa page propose.
  await putPublished(published);
  layPins();
  setLogin(`"${oldExe}" --session`);
  const said = play(setup, "demenagement", { limit: 300 });
  app = installedApp();
  const strangers = said.pages.filter((page) => !page.titre.includes(NAME)).map((page) => `« ${page.titre.trim()} »`);
  const through = said.pages.length > 0 && said.end?.sorti === true && said.end.code === 0 && said.end.restes.length === 0;
  check(through && strangers.length === 0 && !!app && same(app.dossier, fresh) && app.version === version, "la nouvelle version, posée par ses fenêtres, va au bout et déménage l'appli", `${JSON.stringify(said.end ?? said.errors.slice(0, 3))} ; ${strangers.join(", ")} ; ${JSON.stringify(app)}`);
  if (!app) throw new Error("l'appli n'est plus installée : la suite ne peut pas se jouer");
  dir = app.dossier;
  // Deux programmes montrent un dossier : l'installateur, où il posera l'appli ; et le désinstallateur publié, qu'il
  // lance, d'où il la retire — le dossier quitté, et c'est juste. Chaque champ se lit donc avec le programme de sa
  // page : pris tous ensemble, ils faisaient dire à l'installateur le dossier que nomme le désinstallateur (relevé
  // le 10/12/2026 sur la machine de GitHub, images des deux pages à l'appui).
  const fields = said.pages.flatMap((page) => page.elements.filter((e) => e.genre === "Edit").map((e) => ({ programme: String(page.programme), texte: e.texte })));
  const read = fields.map((field) => `${field.programme} : ${field.texte}`).join(" | ") || "rien de lu";
  const own = (field) => field.programme.toLowerCase() === path.basename(setup).toLowerCase();
  const uninstaller = (field) => /^uninstall(\.exe)?$/i.test(field.programme);
  const proposed = fields.filter(own);
  check(proposed.length > 0 && proposed.every((field) => same(field.texte, fresh)), "… sa page du dossier propose le nouveau, jamais celui qu'elle quitte", read);
  const programs = [...new Set(said.pages.map((page) => page.programme))];
  check(programs.some((name) => /^uninstall(\.exe)?$/i.test(name)), "… après avoir retiré l'ancienne par son désinstallateur publié, lancé avec ses fenêtres", programs.join(", "));
  const removed = fields.filter(uninstaller);
  check(removed.length > 0 && removed.every((field) => same(field.texte, left)) && fields.every((field) => own(field) || uninstaller(field)), "… et ce désinstallateur dit, sur sa page, d'où il la retire : le dossier quitté — aucune autre page ne nomme un dossier", read);
  check(neighbour({ alone: true }).length === 0, "le dossier quitté ne garde que les fichiers du voisin", neighbour({ alone: true }).join(" ; "));
  check(leads(LINKS.menu, newExe) && leads(LINKS.desk, newExe), "ses raccourcis du menu Démarrer et du bureau lancent le nouveau programme", told([LINKS.menu, LINKS.desk]));
  // Le désinstallateur publié, lancé ainsi, retire lui-même ce que la personne avait épinglé : ce qui en reste doit
  // lancer le nouveau programme.
  const stayed = [LINKS.pin, LINKS.iconPin].filter((file) => existsSync(file));
  check(stayed.every((file) => leads(file, newExe)), "aucun raccourci épinglé ne lance plus le programme du dossier quitté", told(stayed));
  note(`${stayed.length} raccourci(s) épinglé(s) sur 2 sont restés après le désinstallateur de la ${PUBLISHED.version}`);
  check(decoysChanged().length === 0, "… et ceux qui lancent autre chose n'ont pas changé d'un octet", decoysChanged().join(", "));
  check(schemeCommand() === `"${newExe}" "%1"` && loginCommand() === `"${newExe}" --session`, "« pecule:// » et l'ouverture de session désignent le nouveau programme : remplacée par ses fenêtres, l'appli garde ce réglage", `${schemeCommand()} ; ${loginCommand()}`);
  // « Fermer », sur la dernière page, lance l'appli quand sa case est cochée — elle l'est d'office.
  if (await until(() => appRuns(fresh), 20_000, "").then(() => true, () => false)) {
    code = await run(newExe, ["--quitter"], 150_000);
    check(code === 0 && !appRuns(fresh) && !appRuns(left), "l'appli que la dernière page a lancée l'est depuis le nouveau dossier, et se ferme quand on le lui demande", `code ${code} ; ${[...runningFrom(fresh), ...runningFrom(left)].join(", ")}`);
  } else note("la dernière page n'a pas lancé l'appli");
  await takeOff(fresh, ["/S", "/DELETEAPPDATA"]);
  liftPins();
  // Lancée par la dernière page, la nouvelle version a posé son dossier de données, vide de tout foyer : la version
  // publiée, qui suit, part d'un compte où elle n'a jamais été ouverte — elle n'a pas à relire ce qu'écrit une
  // version plus récente qu'elle.
  await sleep(1_500);
  rmSync(household, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });

  // ---------- 4. Comme l'appli se met à jour d'elle-même, ouverte sur un foyer ----------
  await putPublished(published);
  layPins();
  setLogin(`"${oldExe}" --session`);
  t0 = Date.now();
  await launch(oldExe);
  await until(async () => (await r.state()).statut.choix, 60_000, "la question du premier lancement n'est pas posée");
  await r.waitText("Mon Pécule en ligne");
  await r.press("Créer mon Pécule ici", async () => !(await r.state()).statut.choix, "le choix « sur cet ordinateur » ne se fait pas");
  await until(async () => (await r.state()).origine, 300_000, "Pécule n'est pas prêt");
  await r.waitText("Bienvenue dans Pécule");
  await r.js("(localStorage.clear(), 1)");
  await r.fill("Ton prénom", "Alex");
  await r.press("Créer le foyer", async () => (await r.mainPath()) === "/inscription", "le foyer ne se crée pas");
  await r.press("Plus tard", async () => ((await r.mainPath()) ?? "").startsWith("/bienvenue"), "la présentation de bienvenue ne s'ouvre pas");
  await r.press("Passer", async () => !((await r.mainPath()) ?? "").startsWith("/bienvenue"), "la présentation de bienvenue ne se ferme pas");
  await until(async () => (await session()).user?.welcome === false, 30_000, "la présentation passée n'est pas retenue par le serveur");
  const origin = (await r.state()).origine.replace(/\/$/, "");
  await r.js(`(location.assign(${JSON.stringify(`${origin}/reglages/appareil`)}), 1)`);
  await r.waitPath((p) => p === "/reglages/appareil", "les réglages de cet appareil ne s'ouvrent pas");
  check((await session()).user?.name === "Alex" && (await r.state()).version === PUBLISHED.version, `la ${PUBLISHED.version} publiée s'ouvre depuis le dossier quitté, et un foyer s'y crée (${seconds(t0)})`, String((await r.state()).version));
  const before = await listed();
  check(before.length === 1 && names(before[0], oldExe), "avant : la liste de raccourcis qu'elle donne à la barre des tâches lance le programme du dossier quitté", before.map((file) => path.basename(file)).join(", ") || "aucune liste donnée");
  const registered = await r.ask({ ouverture: true });
  check(registered.jouee === false && registered.etat === "oui", "… et elle se lit inscrite à l'ouverture de session, par la commande qui désigne ce programme", JSON.stringify(registered));

  // La ligne de commande que l'appli donne à l'installateur qu'elle a téléchargé : sans question, en mode « mise à
  // jour » — qui garde les raccourcis —, et de quoi la rouvrir avec ses arguments.
  const lock = lockOf();
  t0 = Date.now();
  const updating = again(setup, ["/P", "/R", "/UPDATE", "/ARGS", "--recette", socket], plain, 600_000);
  const noted = await notedQuit(300_000);
  const ended = await Promise.race([shell.exited, sleep(300_000).then(() => "toujours là")]);
  code = await updating;
  app = installedApp();
  check(code === 0 && noted && ended === 0, `mise à jour comme l'appli le fait d'elle-même, pendant qu'elle tourne : l'installateur lui demande de se fermer, là où elle est, et elle s'arrête d'elle-même (${seconds(t0)})`, JSON.stringify({ code, noted, ended }));
  check(!alive(lock.pid) && !alive(lock.mysql) && !alive(lock.server), "… son serveur et sa base arrêtés par elle, avant qu'un fichier soit touché", JSON.stringify(lock));
  check(!!app && same(app.dossier, fresh) && app.version === version, `l'appli est dans « ${WINDOWS_APP_FOLDER} », à sa nouvelle version`, JSON.stringify(app));
  if (!app) throw new Error("l'appli n'est plus installée : la suite ne peut pas se jouer");
  dir = app.dossier;
  missing = PIECES.filter((piece) => !existsSync(path.join(fresh, piece)));
  check(missing.length === 0, "… avec ses pièces", `manquent : ${missing.join(", ")}`);
  check(neighbour({ alone: true }).length === 0, "le dossier quitté ne garde que les fichiers du voisin, à l'octet près", neighbour({ alone: true }).join(" ; "));
  // Une mise à jour ne refait aucun raccourci : ceux du menu Démarrer et du bureau sont ceux d'avant, corrigés.
  check(links.every((file) => leads(file, newExe)) && carriesId(LINKS.menu) && carriesId(LINKS.pin) && iconOf(LINKS.iconPin) === `${newExe},0`.toLowerCase(), "ses raccourcis, qu'une mise à jour ne refait pas, l'ont suivie : menu Démarrer, bureau, barre des tâches — avec l'identifiant de l'appli", told(links));
  check(decoysChanged().length === 0, "les raccourcis qui lancent autre chose n'ont pas changé d'un octet", decoysChanged().join(", "));
  check(schemeCommand() === `"${newExe}" "%1"` && loginCommand() === `"${newExe}" --session`, "« pecule:// » et l'ouverture de session désignent le nouveau programme", `${schemeCommand()} ; ${loginCommand()}`);
  check(taskLists().every((file) => !names(file, oldExe)), "la barre des tâches ne garde aucune liste dont une tâche lance le programme du dossier quitté", taskLists().map((file) => path.basename(file)).join(", "));
  // L'installateur rouvre l'appli avec ses arguments : sur le même socket de recette, depuis le nouveau dossier.
  const back = await until(async () => ((await r.state().catch(() => null))?.version === version ? true : null), 180_000, "").catch(() => false);
  check(back === true, "l'installateur a rouvert l'appli, dans sa nouvelle version", "la nouvelle version est installée, mais rien n'est revenu sur le socket de recette");
  if (!back) await launch(newExe);
  await until(async () => (await r.state()).origine, 300_000, "Pécule ne redémarre pas après le déménagement");
  const running = runningFrom(fresh).map((program) => path.relative(fresh, program).toLowerCase());
  check(["pecule.exe", "node\\node.exe", "mysql\\bin\\mysqld.exe"].every((program) => running.includes(program)) && runningFrom(left).length === 0, "… depuis le nouveau dossier, sur ses pièces : plus rien ne tourne depuis l'ancien", `${running.join(", ")} ; ancien : ${runningFrom(left).join(", ")}`);
  check((await session()).user?.name === "Alex", "le foyer et la session ont traversé le déménagement : les données, elles, n'ont pas bougé");
  check((await r.state()).identifiant === identifier, "… et elle déclare le même identifiant que ses raccourcis : sa fenêtre rejoint l'icône épinglée", String((await r.state()).identifiant));

  // Rouverte par l'essai, comme d'un double clic : elle se reconnaît inscrite à l'ouverture de session, et redonne
  // à la barre des tâches sa liste de raccourcis — vers le nouveau programme.
  await r.ask({ quitter: true }).catch(() => undefined);
  if (shell && shell.exitCode === null) await Promise.race([shell.exited, sleep(120_000)]);
  await until(() => runningFrom(fresh).length === 0, 150_000, "l'appli rouverte par l'installateur ne se ferme pas");
  await launch(newExe);
  await until(async () => (await r.state()).origine, 300_000, "Pécule ne redémarre pas");
  check((await session()).user?.name === "Alex", "rouverte depuis le nouveau dossier, elle retrouve le foyer et la session");
  const after = await r.ask({ ouverture: true });
  check(after.jouee === false && after.etat === "oui", "… se lit toujours inscrite à l'ouverture de session : la commande que Windows garde est la sienne", `${JSON.stringify(after)} ; ${loginCommand()}`);
  await r.js(`(location.assign(${JSON.stringify(`${(await r.state()).origine.replace(/\/$/, "")}/reglages/appareil`)}), 1)`);
  const given = await listed();
  check(given.length === 1 && names(given[0], newExe) && !names(given[0], oldExe), "… et redonne à la barre des tâches sa liste de raccourcis, dont chaque tâche lance le nouveau programme", given.map((file) => path.basename(file)).join(", ") || "aucune liste donnée");
  await r.ask({ quitter: true }).catch(() => undefined);
  await Promise.race([shell.exited, sleep(120_000)]);
  await until(() => runningFrom(fresh).length === 0, 150_000, "l'appli ne se ferme pas");

  // ---------- 5. Le retour : l'installateur publié, relancé sur la nouvelle version ----------
  // Chacun retire la version en place par le désinstallateur de celle-ci : ici, l'ancien modèle lance le nouveau.
  t0 = Date.now();
  code = await run(published, ["/S"]);
  app = installedApp();
  check(code === 0 && !!app && same(app.dossier, fresh) && app.version === PUBLISHED.version && !existsSync(oldExe) && neighbour({ alone: true }).length === 0, `la ${PUBLISHED.version} publiée, relancée sur la nouvelle, la remplace là où elle est : elle ne retourne pas dans le dossier quitté (${seconds(t0)})`, `code ${code}, ${JSON.stringify(app)} ; ${neighbour({ alone: true }).join(" ; ")}`);
  check(links.every((file) => leads(file, newExe)) && loginCommand() === `"${newExe}" --session`, "… et ses raccourcis comme sa commande d'ouverture de session désignent toujours le programme du nouveau dossier", `${told(links)} ; ${loginCommand()}`);
  code = await run(setup, ["/S"]);
  app = installedApp();
  check(code === 0 && !!app && same(app.dossier, fresh) && app.version === version && neighbour({ alone: true }).length === 0, "… puis la nouvelle version revient par-dessus, au même endroit", `code ${code}, ${JSON.stringify(app)}`);
  if (app) await takeOff(app.dossier, ["/S", "/DELETEAPPDATA"]);
  check(!installedApp() && !existsSync(fresh) && neighbour({ alone: true }).length === 0 && existsSync(path.join(household, "base")), "désinstallée pour finir : le dossier de l'appli est parti, celui du voisin est tel qu'il l'a laissé, et le foyer reste", `${JSON.stringify(installedApp())} ; ${existsSync(fresh) ? `${fresh} reste` : ""} ; ${neighbour({ alone: true }).join(" ; ")}`);
} catch (e) {
  failures++;
  console.error(`✗ ${e instanceof Error ? e.message.split("\n")[0] : e}`);
  // Ce que la coque a noté, pour comprendre.
  const seen = await r.state().catch(() => null);
  if (seen) console.error(`  version ${seen.version}, page ${JSON.stringify(await r.mainPath().catch(() => null))}, statut ${JSON.stringify(seen.statut?.titre)}, journal : ${JSON.stringify(seen.journal).slice(0, 1500)}`);
  console.error(`  installée : ${JSON.stringify(installedApp())} ; dossier quitté : ${(entries(left) ?? []).slice(0, 14).join(", ") || "absent"}`);
} finally {
  // L'essai ne laisse rien de lui : l'appli fermée, désinstallée si elle l'est encore, le foyer qu'il a créé retiré,
  // puis ses raccourcis et les fichiers du voisin — eux seuls, un à un.
  await r.ask({ quitter: true }).catch(() => undefined);
  if (shell && shell.exitCode === null) await Promise.race([shell.exited, sleep(30_000)]);
  await until(() => runningFrom(fresh).length === 0 && runningFrom(left).length === 0, 60_000, "").catch(() => undefined);
  const stays = installedApp();
  for (const where of new Set([dir, fresh, left, stays?.dossier].filter(Boolean))) stopFrom(where);
  if (stays && existsSync(path.join(stays.dossier, "uninstall.exe"))) {
    await run(path.join(stays.dossier, "uninstall.exe"), ["/S"], 120_000);
    await until(() => !installedApp() && !existsSync(path.join(stays.dossier, "uninstall.exe")), 300_000, "la désinstallation de fin d'essai ne se termine pas").catch(() => undefined);
  }
  await sleep(1_500);
  if (argv.includes("--garder")) console.log(`Gardés : ${work}, ${household} et ${left}`);
  else {
    for (const created of [household, ...webData, work]) {
      try {
        rmSync(created, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
      } catch (e) {
        note(`pas retiré : ${created} — ${e instanceof Error ? e.message.split("\n")[0] : e}`);
      }
    }
    forgetLogin();
    forgetTaskLists();
    forgetInstallerMemory();
    clearToasts(identifier);
    liftPins();
    for (const file of DECOYS.keys()) if (decoySums.has(file)) rmSync(file, { force: true });
    for (const made of madeDirs) {
      try {
        rmdirSync(made);
      } catch {
        // Quelqu'un d'autre y a posé quelque chose : il reste.
      }
    }
    const strays = neighbour({ alone: true }).filter((line) => line.startsWith("en plus"));
    liftWitnesses();
    const remains = [...peculeFound(), ...strays.map((line) => `dans ${left}, ${line}`)];
    check(remains.length === 0, "l'essai ne laisse rien dans ce compte : ni Pécule, ni ses raccourcis, ni les fichiers du voisin qu'il avait posés", [...new Set(remains)].join(" ; "));
  }
  if (value("captures")) console.log(`Images des pages : ${out}`);
}
console.log(failures ? `\n${failures} contrôle(s) en échec` : "\nTout est bon.");
process.exit(failures ? 1 : 0);
