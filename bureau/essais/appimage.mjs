#!/usr/bin/env node
// Essai de l'AppImage de Pécule : le fichier tel qu'il sort de la fabrication, sur une machine Linux qui n'a rien
// installé pour lui — ni GTK, ni WebKitGTK, ni GStreamer. La recette de la fenêtre (fenetre.mjs) et la fenêtre
// ouverte sur un Pécule en ligne (enligne.mjs) se jouent sur lui par « --appli <fichier> » ; cet essai contrôle ce
// qui tient au fichier lui-même.
//
//   node bureau/essais/appimage.mjs --appimage dist/bureau/Pecule-linux-x86_64.AppImage [--sans-graphique | --inscription] [--garder]
//
// Sous un écran (dans le flux : Xvfb, un bus de session, un gestionnaire de fenêtres), sur une machine à l'essai. Le
// fichier doit pouvoir se lancer (« chmod +x ») : téléchargé, il ne garde pas ce droit — la personne le lui rend.
//
//   1. le fichier : l'empreinte publiée à côté de lui (SHA256SUMS-linux) est la sienne, son lanceur dit où commence
//      l'image de l'appli, et ce que l'appli attend du système (`LINUX_SYSTEM_LIBS`) est sur cette machine, ou dit ;
//   2. lancé tel quel : la question du premier lancement, « Créer mon Pécule ici », la première page de Pécule ;
//      l'appli tourne depuis son fichier, monté, dans le dossier courant que son moteur attend ; quittée, elle ne
//      laisse ni programme ni montage ;
//   3. renommé — une espace, un accent, comme on range un fichier téléchargé : le même lancement. Le lanceur nomme
//      le dossier où il monte le fichier d'après les six premiers octets de son nom : sous « Pé cule.AppImage »,
//      l'appli tourne depuis un chemin qui porte l'accent et l'espace ; sous « Mon Pécule.AppImage », le « é » est
//      coupé en deux, le chemin n'est plus de l'Unicode, et l'appli se relance d'elle-même sous un nom sûr ;
//   4. déplié (« --appimage-extract ») et lancé par son « AppRun » : le même lancement, sans rien monter — c'est ainsi
//      qu'on remplace une bibliothèque de l'appli par une autre version (LICENCES.txt), ou qu'on la lance là où rien
//      ne se monte ; les licences de l'appli et la notice de chaque paquet sont dans le dossier déplié ; dépliée,
//      l'appli n'a pas de fichier à elle : dans un compte à l'essai où elle pourrait s'inscrire, elle n'inscrit
//      rien — ni entrée au menu des applications, ni icône, ni appli des adresses « pecule:// » — et Réglages ne
//      propose pas le réglage (ce qu'elle fait d'une mise à jour : `maj.mjs`) ;
//   5. inscrit dans le compte (`bureau/src-tauri/src/inscription.rs`) — un compte à l'essai, dont l'appli reçoit les
//      dossiers (« XDG_DATA_HOME », « XDG_CONFIG_HOME », « XDG_CACHE_HOME ») : au premier lancement, elle y pose son
//      entrée au menu des applications et ses icônes, et devient l'appli des adresses « pecule:// » ; le bureau lui
//      en remet une pour de vrai (« gio open ») ; Réglages → Cet appareil la retire, puis la remet, et le choix est
//      gardé ; le fichier déplacé — une espace et un accent, puis un « % » —, l'entrée le suit ; elle ne touche ni
//      à une entrée qui n'est pas à elle, ni au compte quand l'essai ne le demande pas ; « --desinscrire » retire
//      tout, sauf les données. Il faut « gio », l'outil de GIO par quoi un bureau ouvre une adresse.
//      Et ce que l'appli fait hors de sa fenêtre, par ce compte et par le bus de la session : les gestes de son
//      icône (« Actions » de l'entrée : lus par GIO dans la langue de la session, l'un d'eux lancé par lui et remis
//      à l'appli ouverte, récrits quand la page en nomme d'autres) ; son ouverture avec la session (une entrée de
//      session du compte, posée par l'interrupteur, coupée par un outil du bureau, qui suit le fichier déplacé et ne
//      se propose pas pour un chemin que tous ne liraient pas) ; la pastille de son icône, dite au lanceur du
//      bureau — l'essai en joue un (`lib/lanceur.py` : il prend son nom sur le bus de la session, sur une machine
//      à l'essai seul). Il faut Python et GIO (python3-gi).
//
// « --inscription » : seulement ce dernier point.
//
// « --sans-graphique » : seulement ce que l'appli fait sur une machine qui n'a pas de quoi dessiner à l'écran
// (`LINUX_GRAPHICS`) — elle le dit, nomme ce qui manque et s'arrête, sans rien lancer. L'essai échoue si la machine
// porte ces bibliothèques : il ne peut pas se jouer, et ne se saute pas.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { accessSync, closeSync, constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, readlinkSync, readSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { keptWhen, recette, sleep, socketOpen, until } from "./lib/coque.mjs";
import { allCommands, desktopEntry, desktopLauncher, LINUX } from "./lib/systeme.mjs";
import { defaultDataDir, LINUX_GRAPHICS, LINUX_SYSTEM_LIBS } from "../../src/lib/desktop.ts";

const argv = process.argv.slice(2);
const value = (name) => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1] : undefined);
if (argv.includes("--help") || !value("appimage")) {
  console.log("node bureau/essais/appimage.mjs --appimage <Pecule-linux-x86_64.AppImage> [--sans-graphique | --inscription] [--garder]");
  process.exit(argv.includes("--help") ? 0 : 1);
}
if (!LINUX) {
  console.error("✗ L'AppImage est l'appli pour Linux : cet essai ne se joue que là.");
  process.exit(1);
}
const file = path.resolve(value("appimage"));
if (!existsSync(file)) {
  console.error(`✗ ${file} n'existe pas.`);
  process.exit(1);
}
try {
  accessSync(file, constants.X_OK);
} catch {
  console.error(`✗ ${file} n'a pas le droit de se lancer : « chmod +x » d'abord, comme pour un fichier téléchargé.`);
  process.exit(1);
}
const root = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const tools = JSON.parse(readFileSync(path.join(root, "bureau", "outils.json"), "utf8"))[`${process.platform}-${process.arch}`];
const work = realpathSync(mkdtempSync(path.join(os.tmpdir(), "pecule-essai-appimage-")));
/** Le code par lequel l'appli finit quand la machine n'a pas de quoi dessiner (`appimage::SANS_GRAPHIQUE`). */
const NO_GRAPHICS = 3;

let failures = 0;
const check = (ok, what, detail = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "✓" : "✗"} ${what}${!ok && detail ? ` — ${detail}` : ""}`);
};

/** Les bibliothèques que le chargeur de cette machine connaît. Une lecture impossible est une erreur, jamais « aucune ». */
function systemLibs() {
  for (const tool of ["/sbin/ldconfig", "/usr/sbin/ldconfig", "ldconfig"]) {
    const r = spawnSync(tool, ["-p"], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
    if (!r.error && r.status === 0) return new Set(r.stdout.split("\n").map((line) => line.trim().split(" ")[0]).filter(Boolean));
  }
  throw new Error("« ldconfig -p » ne répond pas : ce que cette machine porte ne peut pas être lu");
}

/** Un chemin tel que le noyau le donne, lu octet par octet : dit en clair s'il est de l'Unicode, sinon avec ses octets. */
const said = (bytes) => (Buffer.from(bytes, "latin1").toString("utf8").includes("\ufffd") ? `${bytes.replace(/[^\x20-\x7e]/g, (c) => `\\x${c.charCodeAt(0).toString(16)}`)} (pas de l'Unicode)` : Buffer.from(bytes, "latin1").toString("utf8"));
/** Les processus dont le programme est sous ce dossier (octets lus tels quels). */
const runningFrom = (dir) =>
  readdirSync("/proc")
    .filter((name) => /^\d+$/.test(name))
    .flatMap((pid) => {
      try {
        const exe = readlinkSync(`/proc/${pid}/exe`, "latin1");
        return exe.startsWith(`${dir}/`) ? [`${pid} ${said(exe)}`] : [];
      } catch {
        return [];
      }
    });

/** Le dossier de l'appli que le lanceur a dit à ce programme (« APPDIR »), en octets ; rien d'autre de son environnement n'est lu. */
const appdirOf = (pid) =>
  readFileSync(`/proc/${pid}/environ`, "latin1")
    .split("\0")
    .find((line) => line.startsWith("APPDIR="))
    ?.slice("APPDIR=".length)
    .replace(/\/+$/, "") ?? null;
/** Un fichier du compte, s'il est là. */
const readOr = (name) => (existsSync(name) ? readFileSync(name, "utf8") : null);
/** L'entrée de Pécule dans le compte de la machine : l'essai n'y touche pas, et le contrôle à la fin. */
const ownEntry = path.join(process.env.XDG_DATA_HOME?.startsWith("/") ? process.env.XDG_DATA_HOME : path.join(os.homedir(), ".local", "share"), "applications", "pecule.desktop");
const ownBefore = readOr(ownEntry);

/** Les dossiers où le lanceur d'une AppImage a monté son fichier, tels que le dossier temporaire les nomme. */
const mounts = () => new Set(readdirSync(os.tmpdir(), { encoding: "latin1" }).filter((name) => name.startsWith(".mount_")));

let n = 0;
/**
 * Un lancement comme le premier d'une personne : la question, « Créer mon Pécule ici », la première page. Rend ce
 * que le programme dit de lui, une fois l'appli quittée : d'où il tournait, et ce qu'il laisse. `env` : ce que le
 * lancement reçoit de plus — les dossiers d'un compte à l'essai, et de quoi s'y inscrire pour de bon.
 */
async function launched(program, what, env = {}) {
  const dir = path.join(work, `lancement-${++n}`);
  mkdirSync(dir);
  const [socket, data, log] = [path.join(dir, "recette.sock"), path.join(dir, "donnees"), path.join(dir, "sortie.log")];
  const out = openSync(log, "a");
  const t0 = Date.now();
  const before = mounts();
  const shell = spawn(program, ["--recette", socket, "--donnees", data], { env: { ...process.env, PECULE_COQUE_LANGUE: "fr", ...env }, stdio: ["ignore", out, out] });
  closeSync(out);
  const exited = new Promise((resolve) => shell.once("exit", (code, signal) => resolve(signal ?? code)));
  const facts = { what };
  try {
    await socketOpen(socket, shell);
    const r = recette(socket);
    await until(async () => (await r.state()).statut.choix, 60_000, "la question du premier lancement n'est pas posée");
    await r.waitText("Mon Pécule en ligne");
    if (!(await r.click("Créer mon Pécule ici"))) throw new Error("« Créer mon Pécule ici » ne se touche pas");
    facts.origin = await until(async () => (await r.state()).origine, 180_000, "Pécule n'est pas prêt");
    await r.waitText("Bienvenue dans Pécule");
    facts.seconds = ((Date.now() - t0) / 1000).toFixed(1);
    // Ce que le lanceur a posé pour la coque : le dossier de l'appli.
    facts.appdir = appdirOf(shell.pid);
    facts.exe = readlinkSync(`/proc/${shell.pid}/exe`, "latin1");
    facts.cwd = readlinkSync(`/proc/${shell.pid}/cwd`, "latin1");
    facts.base = allCommands().some((line) => line.includes(`--datadir=${path.join(data, "base")}`));
    // Ce que la coque lit de son inscription dans le compte, et ce qu'elle en a écrit sur la page de Pécule.
    facts.account = await r.ask({ inscription: true }).catch((e) => ({ erreur: String(e instanceof Error ? e.message : e).slice(0, 160) }));
    facts.offered = await r.js("document.documentElement.dataset.peculeInscription ?? null").catch(() => "illisible");
    await r.ask({ quitter: true }).catch(() => undefined);
    facts.end = await Promise.race([exited, sleep(100_000).then(() => "toujours là")]);
  } catch (e) {
    facts.error = e instanceof Error ? e.message.split("\n")[0] : String(e);
    facts.end = await Promise.race([exited, sleep(3_000).then(() => "toujours là")]);
  }
  if (facts.end === "toujours là") shell.kill("SIGKILL");
  // Quittée, elle ne laisse rien : ni la base, ni le superviseur, ni un programme resté dans son dossier.
  facts.left = await until(async () => allCommands().filter((line) => line.includes(data)).length === 0 && (!facts.appdir || runningFrom(facts.appdir).length === 0), 30_000, "").then(
    () => [],
    () => [...allCommands().filter((line) => line.includes(data)).map((line) => line.slice(0, 160)), ...(facts.appdir ? runningFrom(facts.appdir) : [])],
  );
  // … ni son fichier monté : le montage s'en va avec le dernier programme qui le tenait.
  facts.mounts = await until(() => [...mounts()].every((name) => before.has(name)), 20_000, "").then(
    () => [],
    () => [...mounts()].filter((name) => !before.has(name)).map(said),
  );
  if (facts.error) console.log(`  ${what} — ce que le programme a écrit (fin) :\n${readFileSync(log, "latin1").split("\n").slice(-30).map((line) => `    ${line.slice(0, 300)}`).join("\n")}`);
  return facts;
}
const told = (facts) => JSON.stringify({ ...facts, appdir: facts.appdir && said(facts.appdir), exe: facts.exe && said(facts.exe), cwd: facts.cwd && said(facts.cwd) });

/**
 * 5. Ce que l'AppImage inscrit dans le compte, et son retrait. Dans un compte à l'essai : l'appli y reçoit ses
 * dossiers, et la recette n'y écrit pour de bon que parce que l'essai le demande (`PECULE_INSCRIPTION_REELLE` ; de
 * même pour son ouverture avec la session, `PECULE_OUVERTURE_REELLE`, et pour ce qu'elle dit au lanceur du bureau,
 * `PECULE_PASTILLE_REELLE`). Ce que le bureau tient du compte est lu de dehors, par « gio » et par GIO
 * (`desktopEntry`) : c'est par eux aussi qu'une adresse est ouverte, un geste lancé.
 */
async function registered() {
  const account = path.join(work, "compte");
  const xdg = { XDG_DATA_HOME: path.join(account, "donnees"), XDG_CONFIG_HOME: path.join(account, "reglages"), XDG_CACHE_HOME: path.join(account, "cache") };
  for (const dir of Object.values(xdg)) mkdirSync(dir, { recursive: true });
  // Ce qu'une session de ce compte donne à un programme : c'est d'elle que le bureau lance l'appli.
  const session = { ...process.env, PECULE_COQUE_LANGUE: "fr", ...xdg };
  const armed = { ...session, PECULE_INSCRIPTION_REELLE: "1", PECULE_OUVERTURE_REELLE: "1", PECULE_PASTILLE_REELLE: "1" };
  // Le dossier des données de l'appli dans ce compte : celui d'un lancement qui n'en nomme aucun — celui du bureau.
  const data = defaultDataDir({ platform: process.platform, home: os.homedir(), env: xdg });
  const entry = path.join(xdg.XDG_DATA_HOME, "applications", "pecule.desktop");
  const mimeapps = path.join(xdg.XDG_CONFIG_HOME, "mimeapps.list");
  const icons = path.join(xdg.XDG_DATA_HOME, "icons");
  /** L'entrée par laquelle la session du compte lance l'appli à son ouverture. */
  const loginEntry = path.join(xdg.XDG_CONFIG_HOME, "autostart", "pecule.desktop");

  const gio = (args, env) => {
    const r = spawnSync("gio", args, { env, encoding: "utf8", timeout: 30_000 });
    if (r.error) throw new Error(`« gio » ne se lance pas (${r.error.code ?? r.error.message}) : ce que le bureau tient de ce compte ne peut pas être lu`);
    return `${r.stdout ?? ""}${r.stderr ?? ""}`.trim();
  };
  /** Ce qu'un autre programme de la session lit de l'appli des adresses « pecule://… ». */
  const schemeSaid = () => gio(["mime", "x-scheme-handler/pecule"], { ...session, LC_ALL: "C" });
  /** Cette appli, par le nom de son entrée ; rien si le compte n'en a pas. */
  const handler = () => /: (\S+\.desktop)$/.exec(schemeSaid().split("\n")[0] ?? "")?.[1] ?? null;
  const keyOf = (content, name) => content?.split("\n").find((line) => line.startsWith(`${name}=`))?.slice(name.length + 1) ?? null;
  /** Ce qu'une entrée dit du fichier : ce qu'elle lance, ce dont elle contrôle la présence, de quel fichier elle est. */
  const points = (content) => JSON.stringify({ lance: keyOf(content, "Exec"), essaie: keyOf(content, "TryExec"), marque: keyOf(content, "X-Pecule-AppImage") });
  const pointsFor = (lance, program) => JSON.stringify({ lance, essaie: program, marque: program });
  /** Le reste d'une entrée, hors de ses gestes : son nom, sa phrase dans chaque langue, son icône, ce qu'elle sait ouvrir. */
  const rest = (content) => (content ?? "").split(/^\[Desktop Action /m)[0].split("\n").filter((line) => line.trim() && !/^(Exec|TryExec|Actions|X-Pecule-AppImage)=/.test(line));
  /** Les gestes de l'icône : leur identifiant dans l'entrée, le nom que la coque leur donne, leur titre en français. */
  const GESTURES = [
    ["recherche", "recherche", "Rechercher…"],
    ["conversation", "conversation", "Nouvelle conversation"],
    ["aller", "aller:/", "Tableau de bord"],
    ["aller-operations", "aller:/operations", "Opérations"],
    ["aller-mois", "aller:/mois", "Analyse"],
    ["aller-budget", "aller:/budget", "Budget"],
    ["aller-soldes", "aller:/soldes", "Soldes à venir"],
    ["synchroniser", "synchroniser", "Synchroniser les banques"],
  ];
  /** Ceux d'une page qui ne nomme ni la conversation ni les banques. */
  const FEWER = GESTURES.filter(([, name]) => !["conversation", "synchroniser"].includes(name));
  /** Les gestes d'une entrée, tels qu'elle les écrit : ceux qu'elle nomme, puis l'identifiant et la commande de chacun. */
  const actions = (content) => JSON.stringify({ nommes: keyOf(content, "Actions"), gestes: (content ?? "").split(/^\[Desktop Action /m).slice(1).map((group) => ({ id: group.slice(0, group.indexOf("]")), lance: keyOf(group, "Exec") })) });
  const actionsFor = (lance, kept = GESTURES) => JSON.stringify({ nommes: `${kept.map(([id]) => id).join(";")};`, gestes: kept.map(([id, name]) => ({ id, lance: `${lance} --geste ${name}` })) });
  /** L'entrée du compte, lue comme un bureau la lit — par GIO —, dans une langue de session. */
  const read = (lang) => desktopEntry(entry, { ...session, LANGUAGE: lang });
  /** Les icônes de Pécule sous un dossier d'icônes, par leur chemin sous lui. */
  const iconsUnder = (root) => (existsSync(path.join(root, "hicolor")) ? readdirSync(path.join(root, "hicolor")).map((size) => path.join("hicolor", size, "apps", "pecule.png")).filter((icon) => existsSync(path.join(root, icon))) : []);

  const sessions = [];
  const stores = [];
  /** Le lanceur du bureau que l'essai joue, le temps de la pastille. */
  let dock = null;
  /**
   * L'appli lancée en recette sur un dossier de données, dans l'environnement donné. En recette, la fenêtre range ce
   * que ses pages retiennent — la session du membre — dans le dossier du socket : il est le même d'un lancement à
   * l'autre pour un même dossier de données, sans quoi la fenêtre relancée ne serait plus connectée.
   */
  async function opened(program, env, dir, what) {
    if (!stores.includes(dir)) stores.push(dir);
    const at = path.join(work, `recette-${stores.indexOf(dir) + 1}`);
    mkdirSync(at, { recursive: true });
    const [socket, log] = [path.join(at, `recette-${++n}.sock`), path.join(at, `sortie-${n}.log`)];
    const out = openSync(log, "a");
    const shell = spawn(program, ["--recette", socket, "--donnees", dir], { env, stdio: ["ignore", out, out] });
    closeSync(out);
    const one = { shell, what, log, data: dir, r: recette(socket), exited: new Promise((resolve) => shell.once("exit", (code, signal) => resolve(signal ?? code))) };
    sessions.push(one);
    await socketOpen(socket, shell);
    return one;
  }
  /** Quitte l'appli ; dit comment elle finit et ce qu'elle laisse. */
  async function closed(one) {
    await one.r.ask({ quitter: true }).catch(() => undefined);
    const end = await Promise.race([one.exited, sleep(100_000).then(() => "toujours là")]);
    if (end === "toujours là") one.shell.kill("SIGKILL");
    const mine = () => allCommands().filter((line) => line.includes(one.data));
    const left = await until(() => mine().length === 0, 30_000, "").then(
      () => [],
      () => mine().map((line) => line.slice(0, 160)),
    );
    return { end, left };
  }
  const quit = async (one) => {
    const ended = await closed(one);
    check(ended.end === 0 && ended.left.length === 0, `quittée (${one.what}), l'appli finit sans erreur et ne laisse aucun programme`, JSON.stringify(ended));
  };
  const ready = async (one) => (await until(async () => (await one.r.state()).origine, 180_000, "Pécule n'est pas prêt")).replace(/\/$/, "");
  const asked = (one) => until(async () => (await one.r.state()).statut.choix, 60_000, "la question du premier lancement n'est pas posée");
  /** Ce que la coque a fait de son inscription à ce lancement : ce qu'elle voulait, où en était le compte, où il en est. */
  const held = async (one) => (await until(async () => (await one.r.journal("inscription-tenue")).at(-1) ?? null, 30_000, "la coque ne dit pas ce qu'elle a fait de son inscription"))["inscription-tenue"];
  const seen = (one) => one.r.ask({ inscription: true });
  const onPecule = (one, origin) => until(async () => (await one.r.js("document.readyState === 'complete' && location.origin")) === origin, 120_000, "la fenêtre ne s'ouvre pas sur Pécule");
  /** Ce que la fenêtre a écrit sur la page de Pécule. */
  const written = (one) => one.r.js("document.documentElement.dataset.peculeInscription ?? null").catch(() => null);
  const writtenIs = (one, wanted) =>
    until(async () => (await written(one)) === wanted, 20_000, "").then(
      () => true,
      () => false,
    );
  const toggle = `document.querySelector('button[role="switch"][aria-label="Pécule dans le menu des applications"]')`;
  const lit = (one) => one.r.js(`${toggle}?.getAttribute("aria-checked") ?? null`);
  const litIs = (one, wanted) =>
    until(async () => (await lit(one)) === wanted, 20_000, "").then(
      () => true,
      () => false,
    );
  /** Réglages → Cet appareil ; rend l'état de l'interrupteur, ou rien s'il n'y est pas. */
  async function setting(one, origin) {
    // La fenêtre se rouvre sur l'écran où on l'a quittée — souvent celui-ci : la page d'avant est marquée, pour ne
    // pas être prise pour celle qui arrive. Sans cela l'interrupteur était lu sur la page d'avant, et la suite sur
    // une page en plein rechargement, sans corps encore (vu une fois sur les machines de GitHub, le 10/12/2026).
    await one.r.js(`(window.__essaiAvant = 1, location.assign(${JSON.stringify(`${origin}/reglages/appareil`)}), 1)`);
    await until(async () => ((await one.r.js("window.__essaiAvant !== 1 && document.readyState === 'complete' && location.pathname")) === "/reglages/appareil" ? true : null), 60_000, "les réglages de cet appareil ne s'ouvrent pas");
    return until(() => lit(one), 30_000, "").catch(() => null);
  }
  /**
   * Le bureau ouvre une adresse « pecule://… » : GIO lance ce que dit l'entrée du compte — le fichier, sans dossier
   * de données nommé —, et ce lancement remet l'adresse à l'appli ouverte, puis s'en va.
   */
  async function handed(one, address) {
    const before = (await one.r.journal("second-lancement")).length;
    const said = gio(["open", address], session);
    const arrived = await until(async () => (await one.r.journal("second-lancement")).slice(before).some((j) => j["second-lancement"] === true), 90_000, "").then(
      () => true,
      () => false,
    );
    const gone = await until(() => !allCommands().some((line) => line.includes(address)), 30_000, "").then(
      () => true,
      () => false,
    );
    return { arrived, gone, recu: (await one.r.journal("retour")).at(-1)?.retour ?? null, dit: said.slice(0, 200) };
  }

  try {
    // ----- Le premier lancement, dans un compte qui ne connaît pas l'appli -----
    const app = path.join(work, "applis", "Pecule.AppImage");
    mkdirSync(path.dirname(app));
    copyFileSync(file, app);
    const one = await opened(app, armed, data, "premier lancement");
    await asked(one);
    const first = await held(one);
    check(first.voulue === true && first.avant === "non" && first.apres === "oui", "au premier lancement, l'appli s'inscrit d'elle-même dans le compte, qui ne la connaissait pas", JSON.stringify(first));
    const posed = readOr(entry);
    check(points(posed) === pointsFor(`${app} %U`, app), "son entrée au menu des applications lance ce fichier, lui remet les adresses qu'on lui fait ouvrir, et dit de quel fichier elle est", points(posed));
    // L'entrée que l'AppImage porte, lue là où le lanceur l'a montée.
    const share = path.join(Buffer.from(appdirOf(one.shell.pid) ?? "", "latin1").toString("utf8"), "usr", "share");
    const carried = existsSync(path.join(share, "applications")) ? readdirSync(path.join(share, "applications")).filter((name) => name.endsWith(".desktop")) : [];
    const model = carried.length === 1 ? readFileSync(path.join(share, "applications", carried[0]), "utf8") : "";
    check(model !== "" && JSON.stringify(rest(posed)) === JSON.stringify(rest(model)) && rest(model).includes("Icon=pecule") && rest(model).includes("MimeType=x-scheme-handler/pecule;"), "… et pour le reste, c'est l'entrée que l'AppImage porte : son nom, sa phrase dans chaque langue, son icône, le schéma « pecule:// »", JSON.stringify({ portees: carried, posee: rest(posed).slice(0, 3) }));
    // Ses gestes : ce que le bureau propose au clic droit sur son icône. Avant qu'une page de Pécule ait dit ce
    // qu'elle sait faire, tous.
    check(actions(posed) === actionsFor(app), "elle porte les gestes de l'icône — la recherche, une conversation, les cinq premiers écrans, la lecture des banques —, chacun relançant ce fichier avec le nom de son geste", actions(posed));
    const [inFrench, inEnglish] = [read("fr"), read("en")];
    check(
      inFrench.lue === true && inFrench.commande === `${app} %U` && JSON.stringify(inFrench.gestes) === JSON.stringify(GESTURES.map(([id, , nom]) => ({ id, nom }))) && inEnglish.gestes?.length === GESTURES.length && inEnglish.gestes[0].nom === "Search…",
      "GIO, par quoi un bureau lit une entrée, y trouve ces gestes, nommés dans la langue de la session",
      JSON.stringify({ fr: inFrench, en: inEnglish.gestes?.slice(0, 2) ?? inEnglish }),
    );
    const carriedIcons = iconsUnder(path.join(share, "icons"));
    check(carriedIcons.length > 0 && iconsUnder(icons).length === carriedIcons.length && carriedIcons.every((icon) => existsSync(path.join(icons, icon)) && readFileSync(path.join(icons, icon)).equals(readFileSync(path.join(share, "icons", icon)))), `ses icônes sont dans le compte : celles que l'AppImage porte (${carriedIcons.length})`, JSON.stringify({ portees: carriedIcons, posees: iconsUnder(icons) }));
    const told = await seen(one);
    check(told.jouee === false && told.etat === "oui" && told.fichier === app && told.entree === entry && JSON.stringify(told.gestes) === JSON.stringify(GESTURES.map(([, name]) => name)) && told.schema === "pecule.desktop" && (readOr(mimeapps) ?? "").includes("x-scheme-handler/pecule=pecule.desktop"), "elle est l'appli des adresses « pecule:// » : GIO le dit à la coque, et le compte le garde (mimeapps.list)", JSON.stringify({ told, mimeapps: readOr(mimeapps) }));
    check(handler() === "pecule.desktop", "… et un autre programme de la session le lit de même (« gio mime »)", schemeSaid().slice(0, 200));
    await one.r.waitText("Mon Pécule en ligne");
    if (!(await one.r.click("Créer mon Pécule ici"))) throw new Error("« Créer mon Pécule ici » ne se touche pas");
    const origin = await ready(one);
    await one.r.waitText("Bienvenue dans Pécule");
    check(await writtenIs(one, "oui"), "la page de Pécule apprend de sa fenêtre que l'appli est inscrite", String(await written(one)));
    const back = await handed(one, "pecule://essai/inscrite");
    check(back.arrived && back.gone && back.recu === "essai", "le bureau ouvre une adresse « pecule://… » (« gio open ») : l'entrée lance le fichier, qui la remet à l'appli ouverte et s'en va", JSON.stringify(back));

    // ----- Réglages → Cet appareil : l'interrupteur la retire -----
    if (!(await one.r.fill("Ton prénom", "Alex"))) throw new Error("le prénom ne se saisit pas");
    await one.r.click("Créer le foyer");
    await one.r.waitPath((p) => p === "/inscription", "l'écran « Protège ton accès » ne s'ouvre pas");
    await one.r.press("Plus tard", async () => ((await one.r.mainPath()) ?? "").startsWith("/bienvenue"), "la présentation de bienvenue ne s'ouvre pas");
    await one.r.press("Passer", async () => !((await one.r.mainPath()) ?? "").startsWith("/bienvenue"), "la présentation ne se ferme pas");

    // ----- Les gestes de l'icône -----
    // La page de Pécule dit ce qu'elle sait faire : l'entrée portait déjà ces gestes, elle n'est pas récrite.
    const spoke = await until(async () => (await one.r.journal("inscription-gestes")).length >= 1, 60_000, "").then(
      () => true,
      () => false,
    );
    check(spoke && readOr(entry) === posed && (await one.r.ask({ liste: true })).reelle === true, "la page de Pécule dit ce qu'elle sait faire : ce sont les gestes que l'entrée du compte porte déjà, elle n'est pas récrite", JSON.stringify({ notes: await one.r.journal("inscription-gestes"), liste: await one.r.ask({ liste: true }) }));
    // Le bureau en lance un : GIO lit la commande du geste dans l'entrée et lance le fichier — sans dossier de
    // données nommé, celui du compte —, qui remet le geste à l'appli ouverte et s'en va.
    const launches = (await one.r.journal("second-lancement")).length;
    const byDesktop = desktopEntry(entry, { ...session, LANGUAGE: "fr" }, { launch: "aller-operations" });
    const went = await until(async () => (await one.r.mainPath()) === "/operations", 90_000, "").then(
      () => true,
      () => false,
    );
    const carriedBy = (await one.r.journal("second-lancement")).slice(launches).map((j) => j["second-lancement"]);
    check(
      byDesktop.lance === "aller-operations" && went && carriedBy.join() === "geste" && (await one.r.journal("menu")).filter((j) => j.menu === "liste:aller:/operations").length === 1,
      "le bureau lance un geste de l'icône (GIO) : l'entrée relance le fichier, qui remet le geste à l'appli ouverte — l'écran des opérations s'y ouvre",
      JSON.stringify({ byDesktop, went, carriedBy, menu: (await one.r.journal("menu")).slice(-2), ecran: await one.r.mainPath() }),
    );
    // Une page qui ne nomme ni la conversation ni les banques — un Pécule en ligne d'avant ces gestes — : l'entrée
    // est récrite sans eux, et l'appli n'a pas cessé d'être inscrite.
    const rewrites = (await one.r.journal("inscription-gestes")).length;
    await one.r.js(`(window.open("pecule-action://menu?sans=&avec="), 1)`);
    const rewritten = await until(() => actions(readOr(entry)) === actionsFor(app, FEWER), 20_000, "").then(
      () => true,
      () => false,
    );
    // La coque note ce qu'elle a fait de l'entrée une fois qu'elle l'a récrite.
    const noted = await until(async () => (await one.r.journal("inscription-gestes"))[rewrites]?.["inscription-gestes"] ?? null, 20_000, "").catch(() => null);
    const fewer = read("fr");
    check(
      rewritten && noted?.avant === "oui" && noted.apres === "oui" && points(readOr(entry)) === pointsFor(`${app} %U`, app) && JSON.stringify(rest(readOr(entry))) === JSON.stringify(rest(posed)) && JSON.stringify(fewer.gestes?.map((g) => g.id)) === JSON.stringify(FEWER.map(([id]) => id)) && (await written(one)) === "oui" && handler() === "pecule.desktop",
      "une page qui ne nomme ni la conversation ni les banques : l'entrée est récrite sans ces gestes — GIO ne les lit plus —, pour le reste elle n'a pas changé, et l'appli reste inscrite",
      JSON.stringify({ rewritten, noted, entree: actions(readOr(entry)), lus: fewer.gestes?.map((g) => g.id) ?? fewer, dit: await written(one) }),
    );

    const offered = await setting(one, origin);
    check(offered === "true" && (await one.r.text()).includes("L'appli sur cet ordinateur"), "Réglages → Cet appareil propose « Pécule dans le menu des applications », allumé", String(offered));
    // La page rechargée redit ce qu'elle sait faire : l'entrée retrouve tous ses gestes.
    const full = await until(() => actions(readOr(entry)) === actionsFor(app), 30_000, "").then(
      () => true,
      () => false,
    );
    check(full && readOr(entry) === posed, "la page suivante redit ce qu'elle sait faire, et l'entrée retrouve tous ses gestes — celle du premier lancement, à l'octet près", actions(readOr(entry)));

    // ----- L'ouverture avec la session : une entrée de session du compte -----
    const login = `document.querySelector("#ouverture-session [role=switch]")`;
    const loginIs = (shown, state, checked) =>
      until(async () => (await shown.r.js("document.documentElement.dataset.peculeOuverture ?? null")) === state && (await shown.r.js(`${login}?.getAttribute("aria-checked") ?? null`)) === checked, 20_000, "").then(
        () => true,
        () => false,
      );
    const loginSaid = (shown) => shown.r.ask({ ouverture: true });
    const unset = await loginSaid(one);
    check(unset.jouee === false && unset.etat === "non" && unset.brut === 0 && (await loginIs(one, "non", "false")) && !existsSync(loginEntry), "rien ne lance l'appli à l'ouverture de session de ce compte, et l'écran le montre : l'interrupteur est là, éteint", JSON.stringify(unset));
    await one.r.js(`(${login}?.click(), 1)`);
    const loginLit = await loginIs(one, "oui", "true");
    const loginPosed = readOr(loginEntry);
    const loginRead = desktopEntry(loginEntry, session);
    check(
      loginLit && (await loginSaid(one)).brut === 1 && points(loginPosed) === pointsFor(`${app} --session`, app) && !/^Hidden=/m.test(loginPosed ?? "") && loginRead.lue === true && loginRead.commande === `${app} --session`,
      "allumé, il pose dans le compte une entrée de session — elle lance ce fichier, en disant que c'est la session qui l'ouvre —, que GIO lit, et l'écran montre ce que le compte porte",
      JSON.stringify({ loginLit, dit: await loginSaid(one), entree: points(loginPosed), lue: loginRead, refus: (await one.r.journal("ouverture-refusee")).at(-1) ?? null }),
    );
    // Un outil du bureau la coupe sans la retirer (« Hidden », la façon de la spécification) : l'écran le montre à
    // la page suivante, et la rallumer récrit l'entrée telle que Pécule l'écrit.
    writeFileSync(loginEntry, `${loginPosed}Hidden=true\n`);
    await setting(one, origin);
    const loginCut = (await loginIs(one, "non", "false")) && (await loginSaid(one)).brut === 0;
    await one.r.js(`(${login}?.click(), 1)`);
    const loginBack = await loginIs(one, "oui", "true");
    check(loginCut && loginBack && readOr(loginEntry) === loginPosed, "coupée par un outil du bureau (« Hidden »), l'ouverture avec la session se montre éteinte ; rallumée, son entrée est récrite telle que Pécule l'écrit", JSON.stringify({ loginCut, loginBack, entree: readOr(loginEntry) }));

    // ----- La pastille de l'icône : le lanceur du bureau la porte, s'il y en a un -----
    // Une ligne dans « À traiter » : une tâche en retard.
    await one.r.jsAsync(`const r = await fetch("/api/agenda", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: "Essai de la pastille", dueDate: "2020-01-15" }) }); return r.status`);
    const lines = (await one.r.jsAsync(`return (await fetch("/api/attention")).json()`)).items.length;
    const BADGE = "Pastille sur l'icône de Pécule";
    const badgeAble = () => one.r.js("document.documentElement.dataset.peculePastille ?? null");
    const badgeOffered = (yes) =>
      until(async () => ((await badgeAble()) === "1") === yes && (await one.r.text()).includes(BADGE) === yes, 20_000, "").then(
        () => true,
        () => false,
      );
    const noDock = (await one.r.ask({ pastille: true })).bureau;
    check(lines >= 1 && noDock?.jouee === false && noDock.lanceur === false && noDock.dit === null && (await badgeOffered(false)), "sans lanceur sur le bus de la session pour la porter, la pastille de l'icône n'est pas proposée, et la coque ne dit rien à personne", JSON.stringify({ lines, noDock }));
    dock = await desktopLauncher();
    if (dock.raison) throw new Error(`le lanceur de l'essai ne démarre pas : ${dock.raison}`);
    const lastUpdate = () => dock.updates().at(-1) ?? null;
    const carries = (update, n) => update?.appli === "application://pecule.desktop" && update.porte?.count === n && update.porte["count-visible"] === n > 0;
    // Un lanceur arrive — un dock qu'on allume : la coque le remarque à la minute suivante, que « relever » joue.
    await one.r.ask({ relever: true });
    const arrived = await badgeOffered(true);
    const shown = await until(() => carries(lastUpdate(), lines), 30_000, "").then(
      () => true,
      () => false,
    );
    check(
      arrived && shown && dock.updates().every((update) => update.appli === "application://pecule.desktop" && update.objet === "/com/canonical/unity/launcherentry/pecule" && update.de === dock.updates()[0].de),
      `un lanceur arrive : la page l'apprend, le réglage se propose, et le lanceur reçoit de l'appli — nommée par son entrée — le nombre de lignes de « À traiter » (${lines}), à montrer`,
      JSON.stringify({ arrived, shown, recus: dock.updates() }),
    );
    // Il s'en va, puis revient : relancé, un lanceur a tout oublié, et réapprend ce que l'icône porte.
    const leftBus = await dock.leave();
    const saidBefore = (await one.r.ask({ pastille: true })).bureau.fois;
    await one.r.ask({ relever: true });
    const withdrawn = await badgeOffered(false);
    // Le lanceur de l'essai n'écoute plus : c'est la coque qui dit si elle a encore parlé à quelqu'un.
    const silent = (await one.r.ask({ pastille: true })).bureau.fois === saidBefore;
    const heard = dock.updates().length;
    const backOnBus = await dock.comeBack();
    await one.r.ask({ relever: true });
    const offeredAgain = await badgeOffered(true);
    const retold = await until(() => dock.updates().length > heard && carries(lastUpdate(), lines), 30_000, "").then(
      () => true,
      () => false,
    );
    check(leftBus && withdrawn && silent && backOnBus && offeredAgain && retold, "le lanceur parti, la pastille n'est plus proposée et la coque ne dit plus rien ; revenu, il réapprend ce que l'icône porte, et le réglage revient", JSON.stringify({ leftBus, withdrawn, silent, backOnBus, offeredAgain, retold, recus: dock.updates().slice(heard) }));

    await one.r.js(`(${toggle}?.click(), 1)`);
    const cut = (await writtenIs(one, "non")) && (await litIs(one, "false"));
    const choice = await keptWhen(data, (k) => k.inscription === "non");
    const after = await seen(one);
    check(cut && !existsSync(entry) && after.etat === "non" && after.schema === null && handler() === null, "éteint, l'appli se retire du compte — plus d'entrée, plus personne pour les adresses « pecule:// » —, et l'écran le montre", JSON.stringify({ entree: existsSync(entry), dit: await written(one), after, schema: schemeSaid().slice(0, 120) }));
    const sizes = existsSync(path.join(icons, "hicolor")) ? readdirSync(path.join(icons, "hicolor")) : null;
    check(iconsUnder(icons).length === 0 && sizes?.length === 0 && !(readOr(mimeapps) ?? "").includes("pecule.desktop"), "… ni icônes, ni dossier vide laissé derrière elles, ni son nom dans ce que le compte garde de ses applis par défaut", JSON.stringify({ tailles: sizes, mimeapps: readOr(mimeapps) }));
    check(choice.inscription === "non" && choice.lieu === "local", "le choix est gardé dans le dossier des données, à côté de ce que la fenêtre y gardait", JSON.stringify(choice));
    // Sans son entrée, aucun lanceur ne saurait de quelle icône on parle : la pastille n'est plus proposée. L'entrée
    // de session, elle, est un autre réglage : elle reste.
    check((await badgeOffered(false)) && readOr(loginEntry) === loginPosed && (await loginIs(one, "oui", "true")), "retirée du menu des applications, l'appli n'a plus d'icône où porter une pastille — le réglage n'est plus proposé — ; son ouverture avec la session, un autre réglage, n'a pas bougé", JSON.stringify({ pastille: await badgeAble(), bureau: (await one.r.ask({ pastille: true })).bureau, session: existsSync(loginEntry) }));
    const sender = dock.updates()[0]?.de ?? null;
    await quit(one);
    // Quittée, l'appli quitte le bus : c'est là qu'un lanceur oublie ce qu'elle lui a dit. Elle n'a rien à retirer.
    const forgotten = await until(() => sender !== null && dock.gone().includes(sender), 20_000, "").then(
      () => true,
      () => false,
    );
    check(forgotten, "quittée, l'appli quitte le bus de la session : le lanceur n'a plus personne derrière ce qu'il montrait", JSON.stringify({ sender, partis: dock.gone() }));
    await dock.stop();

    // ----- Relancée : le choix tient, et l'interrupteur la remet -----
    const two = await opened(app, armed, data, "inscription coupée");
    const origin2 = await ready(two);
    const second = await held(two);
    check(second.voulue === false && second.avant === "non" && second.apres === "non" && !existsSync(entry), "coupée, l'inscription ne revient pas au lancement suivant", JSON.stringify(second));
    check(readOr(loginEntry) === loginPosed && (await two.r.journal("ouverture-tenue")).length === 0, "l'entrée de session, qui lance toujours ce fichier, n'est pas récrite", JSON.stringify(await two.r.journal("ouverture-tenue")));
    await onPecule(two, origin2);
    const dark = await setting(two, origin2);
    await two.r.js(`(${toggle}?.click(), 1)`);
    const relit = (await writtenIs(two, "oui")) && (await litIs(two, "true"));
    const again = await keptWhen(data, (k) => k.inscription === "oui");
    check(dark === "false" && relit && again.inscription === "oui" && points(readOr(entry)) === pointsFor(`${app} %U`, app) && iconsUnder(icons).length === carriedIcons.length && handler() === "pecule.desktop", "rallumé, l'interrupteur la remet — son entrée, ses icônes, les adresses « pecule:// » —, et ce choix-là est gardé aussi", JSON.stringify({ eteint: dark, dit: await written(two), choix: again.inscription, entree: points(readOr(entry)), icones: iconsUnder(icons).length, schema: handler() }));
    await quit(two);

    // ----- Le fichier déplacé : l'entrée le suit -----
    const spaced = path.join(work, "Mes applis", "Pécule 2.AppImage");
    mkdirSync(path.dirname(spaced));
    renameSync(app, spaced);
    const three = await opened(spaced, armed, data, "déplacée");
    const origin3 = await ready(three);
    const third = await held(three);
    check(third.avant === "non" && third.apres === "oui" && points(readOr(entry)) === pointsFor(`"${spaced}" %U`, spaced), "le fichier déplacé et renommé — une espace, un accent —, l'entrée le suit au lancement suivant, son chemin entre guillemets", JSON.stringify({ third, entree: points(readOr(entry)) }));
    const followed = await until(async () => (await three.r.journal("ouverture-tenue")).length === 1, 20_000, "").then(
      () => true,
      () => false,
    );
    const loginMoved = desktopEntry(loginEntry, session);
    check(followed && points(readOr(loginEntry)) === pointsFor(`"${spaced}" --session`, spaced) && loginMoved.lue === true && (await loginSaid(three)).brut === 1, "… et l'entrée de session de même : c'est toujours ce fichier que la session ouvrira", JSON.stringify({ followed, entree: points(readOr(loginEntry)), lue: loginMoved }));
    check(actions(readOr(entry)) === actionsFor(`"${spaced}"`), "… comme chacun des gestes de l'icône", actions(readOr(entry)));
    await onPecule(three, origin3);
    const quoted = await handed(three, "pecule://essai/deplacee");
    check(quoted.arrived && quoted.gone && handler() === "pecule.desktop", "… et le bureau lui remet une adresse « pecule://… » comme avant", JSON.stringify(quoted));
    await quit(three);
    // Un « % » dans le chemin : GIO refuse l'entrée qui le lance elle-même, elle passe par « env ».
    const percent = path.join(work, "100 % à moi", "Pecule.AppImage");
    mkdirSync(path.dirname(percent));
    renameSync(spaced, percent);
    const four = await opened(percent, armed, data, "sous un dossier à « % »");
    const origin4 = await ready(four);
    const fourth = await held(four);
    check(fourth.avant === "non" && fourth.apres === "oui" && points(readOr(entry)) === pointsFor(`env "${percent.replaceAll("%", "%%")}" %U`, percent), "sous un dossier dont le nom porte un « % », l'entrée lance le fichier par « env »", JSON.stringify({ fourth, entree: points(readOr(entry)) }));
    await onPecule(four, origin4);
    const detour = await handed(four, "pecule://essai/pour-cent");
    check(detour.arrived && detour.gone && handler() === "pecule.desktop", "… et le bureau lui remet une adresse « pecule://… » de même", JSON.stringify(detour));
    check(actions(readOr(entry)) === actionsFor(`env "${percent.replaceAll("%", "%%")}"`) && read("fr").gestes?.length === GESTURES.length, "… ses gestes passent par « env » eux aussi, et GIO les lit", actions(readOr(entry)));
    // Ce qui lance une entrée de session ne relit pas tous de la même façon un chemin qui porte un « % » : l'appli
    // ne propose pas de s'ouvrir avec la session depuis ce dossier, et ne touche pas à l'entrée du compte.
    const loginBefore = readOr(loginEntry);
    await setting(four, origin4);
    const unoffered = await loginSaid(four);
    check(
      unoffered.etat === null && unoffered.brut === null && (await four.r.js("document.documentElement.dataset.peculeOuverture ?? null")) === null && !(await four.r.text()).includes("Ouvrir Pécule à l'ouverture de session") && readOr(loginEntry) === loginBefore && (await four.r.journal("ouverture-tenue")).length === 0,
      "depuis un dossier dont le nom porte un « % », l'ouverture avec la session ne se propose pas, et l'entrée de session du compte n'est pas touchée",
      JSON.stringify({ unoffered, intacte: readOr(loginEntry) === loginBefore, tenue: await four.r.journal("ouverture-tenue") }),
    );
    await quit(four);

    // ----- Ce qui n'est pas à elle -----
    const ours = readFileSync(entry);
    const foreign = "[Desktop Entry]\nType=Application\nName=Pécule, rangé à la main\nExec=/opt/ailleurs/pecule %U\n";
    writeFileSync(entry, foreign);
    const five = await opened(percent, armed, path.join(work, "autre-dossier"), "devant une entrée qui n'est pas à elle");
    await asked(five);
    const fifth = await held(five);
    check(fifth.voulue === true && fifth.avant === null && fifth.apres === null && readOr(entry) === foreign && (await seen(five)).etat === null, "une entrée du même nom, que Pécule n'a pas écrite, n'est pas touchée : il n'y a rien à régler", JSON.stringify(fifth));
    rmSync(entry);
    const neighbour = path.join(path.dirname(entry), "appimagekit-pecule.desktop");
    writeFileSync(neighbour, `[Desktop Entry]\nType=Application\nName=Pécule\nExec="${percent.replaceAll("%", "%%")}" %U\n`);
    const beside = await seen(five);
    rmSync(neighbour);
    const alone = await seen(five);
    check(beside.etat === null && !existsSync(entry) && alone.etat === "non", "ce fichier déjà rangé au menu par un autre outil, sous un autre nom : rien à régler non plus — et son entrée partie, l'inscription se propose de nouveau", JSON.stringify({ rangee: beside.etat, seule: alone.etat }));
    await quit(five);
    writeFileSync(entry, ours);

    // ----- « --desinscrire », pour qui va supprimer le fichier -----
    // Le registre de GStreamer que l'appli tient dans le cache du compte : en recette il est ailleurs, il est posé ici.
    const registry = path.join(xdg.XDG_CACHE_HOME, "pecule", "gstreamer.bin");
    mkdirSync(path.dirname(registry), { recursive: true });
    writeFileSync(registry, "registre");
    // Hors recette, la coque parle la langue de la session.
    const french = { ...session, LC_ALL: "fr_FR.UTF-8", LANG: "fr_FR.UTF-8" };
    const un = spawnSync(percent, ["--desinscrire"], { env: french, encoding: "utf8", timeout: 120_000 });
    const kept = await keptWhen(data, (k) => k.inscription === "non");
    check(un.status === 0 && (un.stdout ?? "").includes("Pécule a retiré ce qu'il avait posé dans ce compte") && !existsSync(entry) && iconsUnder(icons).length === 0 && !(readOr(mimeapps) ?? "").includes("pecule.desktop") && handler() === null, "« --desinscrire » retire l'appli du compte — son entrée et ses gestes, ses icônes, les adresses « pecule:// » — et le dit", JSON.stringify({ fin: un.signal ?? un.status, dit: `${un.stdout ?? ""}${un.stderr ?? ""}`.slice(0, 300), entree: existsSync(entry), icones: iconsUnder(icons), schema: schemeSaid().slice(0, 120) }));
    check(loginBefore !== null && !existsSync(loginEntry), "… avec son entrée de session, quel que soit le fichier qu'elle lançait", JSON.stringify({ avant: points(loginBefore), reste: existsSync(loginEntry) }));
    check(!existsSync(path.dirname(registry)), "… avec le registre que l'appli tenait dans le cache du compte, et son dossier", JSON.stringify(existsSync(path.dirname(registry)) ? readdirSync(path.dirname(registry)) : []));
    check(kept.inscription === "non" && kept.lieu === "local" && existsSync(path.join(data, "base")) && !existsSync(path.join(data, "bureau.json")) && !allCommands().some((line) => line.includes(data)), "… sans toucher aux données ni rien lancer ; le choix est gardé pour les lancements suivants", JSON.stringify(kept));
    const twice = spawnSync(percent, ["--desinscrire"], { env: french, encoding: "utf8", timeout: 120_000 });
    check(twice.status === 0 && (twice.stdout ?? "").includes("rien à retirer") && !existsSync(entry), "une seconde fois, elle dit qu'il n'y a rien à retirer", `${twice.stdout ?? ""}${twice.stderr ?? ""}`.slice(0, 300));

    // ----- Sans que l'essai le demande -----
    const six = await opened(percent, session, path.join(work, "sans-le-demander"), "sans que l'essai le demande");
    await asked(six);
    // La coque tient son inscription hors du fil de la fenêtre : la question posée, elle a eu le temps de le faire.
    await sleep(1_500);
    const plain = await seen(six);
    check(plain.jouee === true && plain.etat === null && !existsSync(entry) && !existsSync(loginEntry) && iconsUnder(icons).length === 0 && (await six.r.journal("inscription-tenue")).length === 0 && (await six.r.journal("ouverture-tenue")).length === 0, "en recette, sans que l'essai le demande, l'appli n'écrit rien dans le compte et n'y propose rien", JSON.stringify(plain));
    await quit(six);
    check(readOr(ownEntry) === ownBefore, "le compte de la machine n'a pas été touché par l'essai", ownEntry);
  } finally {
    // Une appli restée d'un scénario qui a échoué est arrêtée, et ce qu'elle a lancé a le temps de s'en aller.
    const still = sessions.filter((one) => one.shell.exitCode === null && one.shell.signalCode === null);
    for (const one of still) {
      console.log(`  ${one.what} — ce que le programme a écrit (fin) :\n${readFileSync(one.log, "latin1").split("\n").slice(-20).map((line) => `    ${line.slice(0, 300)}`).join("\n")}`);
      one.shell.kill("SIGKILL");
    }
    if (still.length) await until(() => !allCommands().some((line) => line.includes(account) || line.includes(path.join(work, "autre-dossier")) || line.includes(path.join(work, "sans-le-demander"))), 30_000, "").catch(() => undefined);
    await dock?.stop?.();
  }
}

try {
  const libs = systemLibs();
  const absent = LINUX_GRAPHICS.filter((lib) => !libs.has(lib));

  if (argv.includes("--sans-graphique")) {
    // ---------- Sans de quoi dessiner à l'écran ----------
    if (!absent.length) throw new Error(`cette machine porte de quoi dessiner à l'écran (${LINUX_GRAPHICS.join(", ")}) : « --sans-graphique » ne peut pas s'y jouer`);
    const [socket, data] = [path.join(work, "recette.sock"), path.join(work, "donnees")];
    const r = spawnSync(file, ["--recette", socket, "--donnees", data], { env: { ...process.env, PECULE_COQUE_LANGUE: "fr" }, encoding: "utf8", timeout: 120_000 });
    const written = `${r.stdout ?? ""}${r.stderr ?? ""}`;
    check(r.status === NO_GRAPHICS, `sans ${absent.join(" ni ")}, l'appli s'arrête d'elle-même (code ${NO_GRAPHICS})`, `fin : ${r.signal ?? r.status}`);
    check(written.includes("de quoi dessiner à l'écran") && absent.every((lib) => written.includes(lib)) && LINUX_GRAPHICS.filter((lib) => libs.has(lib)).every((lib) => !written.includes(lib)), "… en disant ce qui manque à l'ordinateur, par son nom, et rien de ce qu'il a", written.slice(0, 600));
    check(written.includes("libgles2") && written.includes("libglvnd"), "… et quel paquet l'apporte, pour les distributions qu'elle nomme", written.slice(0, 600));
    check(!existsSync(socket) && !existsSync(path.join(data, "bureau.json")) && !existsSync(path.join(data, "base")), "… sans avoir rien lancé ni créé", JSON.stringify(existsSync(data) ? readdirSync(data) : []));
  } else if (argv.includes("--inscription")) {
    if (absent.length) throw new Error(`cette machine n'a pas de quoi dessiner à l'écran (${absent.join(", ")}) : l'appli ne s'y ouvre pas — « --sans-graphique » joue ce cas`);
    await registered();
  } else {
    // ---------- 1. Le fichier ----------
    const sums = path.join(path.dirname(file), "SHA256SUMS-linux");
    const hash = createHash("sha256").update(readFileSync(file)).digest("hex");
    check(existsSync(sums) && readFileSync(sums, "utf8").split("\n").some((line) => line === `${hash}  ${path.basename(file)}`), "l'empreinte publiée à côté du fichier est la sienne (SHA256SUMS-linux)", existsSync(sums) ? readFileSync(sums, "utf8").trim() : "pas de SHA256SUMS-linux");
    // Son lanceur est celui que la fabrication épingle, et l'image de l'appli commence où il finit — là où lui-même
    // dit la chercher.
    const head = Buffer.alloc(tools.lanceur.octets + 4);
    const fd = openSync(file, "r");
    readSync(fd, head, 0, head.length, 0);
    closeSync(fd);
    const offset = spawnSync(file, ["--appimage-offset"], { encoding: "utf8", timeout: 30_000 }).stdout?.trim();
    check(createHash("sha256").update(head.subarray(0, tools.lanceur.octets)).digest("hex") === tools.lanceur.sha256 && head.subarray(tools.lanceur.octets).toString("latin1") === "hsqs" && offset === String(tools.lanceur.octets), "son lanceur est celui que la fabrication épingle (bureau/outils.json), et il dit où commence l'image de l'appli", `« --appimage-offset » : ${offset}`);
    if (absent.length) throw new Error(`cette machine n'a pas de quoi dessiner à l'écran (${absent.join(", ")}) : l'appli ne s'y ouvre pas — « --sans-graphique » joue ce cas`);
    const lacking = LINUX_SYSTEM_LIBS.filter((lib) => !libs.has(lib));
    console.log(lacking.length ? `  (de ce que l'appli attend du système, cette machine n'a pas : ${lacking.join(", ")})` : `  (cette machine porte les ${LINUX_SYSTEM_LIBS.length} bibliothèques que l'appli attend du système)`);

    // ---------- 2. Lancé tel quel ----------
    const mounted = (facts) => !!facts.appdir && facts.exe === `${facts.appdir}/usr/bin/pecule` && facts.cwd === `${facts.appdir}/usr`;
    const plain = await launched(file, "tel quel");
    check(!plain.error && plain.base, `l'AppImage se lance : la fenêtre s'ouvre sur Pécule, sa base en marche (${plain.seconds} s)`, told(plain));
    check(mounted(plain) && /\/\.mount_[^/]+$/.test(plain.appdir), "l'appli tourne depuis son fichier, monté, dans le dossier courant que son moteur attend", told(plain));
    check(plain.end === 0 && plain.left.length === 0, "quittée, elle finit sans erreur et ne laisse aucun programme", told(plain));
    check(plain.mounts.length === 0, "… ni son fichier monté", plain.mounts.join(", "));

    // ---------- 3. Renommé ----------
    // Le lanceur nomme le dossier où il monte le fichier d'après les six premiers octets de son nom.
    const quit = (facts) => !facts.error && facts.base && mounted(facts) && facts.end === 0 && facts.left.length === 0 && facts.mounts.length === 0;
    // Six octets qui gardent l'accent et l'espace : l'appli tourne depuis un chemin qui les porte.
    const spaced = path.join(work, "Pé cule.AppImage");
    copyFileSync(file, spaced);
    const kept = await launched(spaced, "renommé, le nom gardé");
    check(quit(kept) && /\/\.mount_Pé cu[^/]{6}$/.test(said(kept.appdir ?? "")), "renommé « Pé cule.AppImage », le fichier se lance de même, depuis un dossier qui porte l'accent et l'espace, et l'appli se quitte sans rien laisser", told(kept));
    rmSync(spaced, { force: true });
    // Six octets qui coupent le « é » en deux : le chemin du premier montage n'est pas de l'Unicode, que Node ne
    // sait pas lire. L'appli s'est relancée sous un nom sûr — le même programme, remplacé sur place —, et le premier
    // montage est parti avec lui.
    const cut = path.join(work, "Mon Pécule.AppImage");
    copyFileSync(file, cut);
    const again = await launched(cut, "renommé, le nom coupé");
    check(quit(again) && /\/\.mount_Pecule[^/]{6}$/.test(said(again.appdir ?? "")), "renommé « Mon Pécule.AppImage » — un accent coupé en deux par le lanceur —, l'appli se relance d'elle-même sous un nom sûr, s'ouvre de même, et ne laisse aucun des deux montages", told(again));
    rmSync(cut, { force: true });

    // ---------- 4. Déplié ----------
    const unfolded = path.join(work, "deplie");
    mkdirSync(unfolded);
    const extract = spawnSync(file, ["--appimage-extract"], { cwd: unfolded, stdio: "ignore", timeout: 300_000 });
    const tree = path.join(unfolded, "squashfs-root");
    check(extract.status === 0 && existsSync(path.join(tree, "AppRun")), "« --appimage-extract » déplie l'appli dans un dossier", `fin : ${extract.signal ?? extract.status}`);
    const licences = existsSync(path.join(tree, "usr", "lib", "pecule", "LICENCES.txt")) ? readFileSync(path.join(tree, "usr", "lib", "pecule", "LICENCES.txt"), "utf8") : "";
    const doc = path.join(tree, "usr", "share", "doc");
    const packages = existsSync(doc) ? readdirSync(doc) : [];
    const named = packages.filter((name) => new RegExp(`^${name.replace(/[.+]/g, "\\$&")} \\S`, "m").test(licences));
    check(licences.includes("MySQL") && licences.includes("AppImage") && licences.includes("usr/share/doc/<paquet>/copyright"), "le dossier déplié porte les licences de l'appli, qui disent ce que l'AppImage ajoute et où sont les notices", licences.slice(0, 200));
    check(packages.length > 50 && packages.every((name) => existsSync(path.join(doc, name, "copyright"))) && named.length === packages.length, `… et la notice de chacun des ${packages.length} paquets dont viennent les fichiers de sa fenêtre, tous nommés avec leur version`, JSON.stringify({ sansNotice: packages.filter((name) => !existsSync(path.join(doc, name, "copyright"))), nonNommes: packages.filter((name) => !named.includes(name)) }));
    // Lancée dans un compte à l'essai, où l'essai la laisse s'inscrire pour de bon — comme au point 5, où le
    // fichier monté pose là son entrée dès son premier lancement.
    const bare = path.join(work, "compte-deplie");
    const bareXdg = { XDG_DATA_HOME: path.join(bare, "donnees"), XDG_CONFIG_HOME: path.join(bare, "reglages"), XDG_CACHE_HOME: path.join(bare, "cache") };
    for (const dir of Object.values(bareXdg)) mkdirSync(dir, { recursive: true });
    const open = await launched(path.join(tree, "AppRun"), "déplié", { ...bareXdg, PECULE_INSCRIPTION_REELLE: "1" });
    check(!open.error && open.base && open.appdir === tree && open.exe === `${tree}/usr/bin/pecule` && open.cwd === `${tree}/usr` && open.end === 0 && open.left.length === 0 && open.mounts.length === 0, "dépliée, l'appli se lance par son « AppRun », sans rien monter, et se quitte sans rien laisser", told(open));
    // Dépliée, l'appli n'a pas de fichier à elle (`appimage::fichier`) : rien à inscrire, rien à régler.
    const posed = [path.join(bareXdg.XDG_DATA_HOME, "applications", "pecule.desktop"), path.join(bareXdg.XDG_DATA_HOME, "icons"), path.join(bareXdg.XDG_CONFIG_HOME, "mimeapps.list"), path.join(bareXdg.XDG_CONFIG_HOME, "autostart", "pecule.desktop")].filter((at) => existsSync(at));
    check(
      !open.error && open.account?.jouee === false && open.account.etat === null && open.account.fichier === null && open.account.entree === null && open.offered === null && posed.length === 0,
      "… et sans rien inscrire dans le compte, où l'essai la laissait faire : ni entrée au menu des applications, ni icône, ni appli des adresses « pecule:// », et la page ne reçoit pas de réglage à proposer",
      JSON.stringify({ compte: open.account ?? null, page: open.offered ?? null, pose: posed.map((at) => path.relative(bare, at)) }),
    );

    // ---------- 5. Inscrit dans le compte ----------
    await registered();
  }
} catch (e) {
  failures++;
  console.error(`✗ ${e instanceof Error ? e.message.split("\n")[0] : e}`);
} finally {
  if (argv.includes("--garder")) console.log(`\nDossier gardé : ${work}`);
  else rmSync(work, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}
console.log(failures ? `\n${failures} contrôle(s) en échec` : "\nTout est bon.");
process.exit(failures ? 1 : 0);
