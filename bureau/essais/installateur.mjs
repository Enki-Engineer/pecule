#!/usr/bin/env node
// L'installateur de l'appli pour Windows, joué pour de vrai et sans personne devant l'écran : il installe l'appli
// dans le compte, l'ouvre telle qu'elle est installée, la réinstalle par-dessus pendant qu'elle tourne, puis la
// désinstalle pendant qu'elle tourne — et regarde à chaque fois ce que le compte en garde : le dossier de l'appli,
// ses raccourcis, ce que Windows en sait, les données du foyer.
//
// Il installe et désinstalle réellement : il ne se joue que sur une machine jetable, et on le lui dit
// (« --machine-jetable »). Il refuse un compte où un Pécule est installé, ou qui en porte les données : ce qu'il
// crée ne peut alors être pris pour rien d'autre, et il le retire en partant.
//
//   node bureau/fabriquer.mjs                                       fabrique dist/bureau/Pecule-windows-setup.exe
//   node bureau/essais/installateur.mjs --machine-jetable [--installateur <Pecule-windows-setup.exe>] [--garder]
//                                       [--notifications-coupees]
//
// « --notifications-coupees » : pour un compte qui a coupé ses notifications dans Windows (Paramètres → Système →
// Notifications, ou un Windows allégé qui les coupe d'office). L'appli installée doit alors le lire et le dire, et
// aucune notification n'est demandée à Windows.
//
// Ce qui n'est pas joué ici : l'installateur avec ses fenêtres — ses pages, la question posée quand Pécule est
// ouvert (bureau/essais/pages.mjs) ; la mise à jour par l'appli elle-même (bureau/essais/maj.mjs).
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WINDOWS_APP_FOLDER } from "../../src/lib/desktop.ts";
import { again, recette, sleep, socketOpen, until } from "./lib/coque.mjs";
import { clearToasts, cutLogin, fileVersion, forgetInstallerLanguage, forgetLogin, forgetTaskLists, installedApp, installerLanguage, knownApp, loginCommand, loginCut, notificationFacts, openBySystem, peculeFound, programsOf, runningFrom, schemeCommand, shortcutFolders, stopFrom, taskLists, toastsOf, WINDOWS } from "./lib/systeme.mjs";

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
if (found.length) refuse(`Ce compte porte déjà Pécule (${found.join(" ; ")}) : l'essai n'y touche pas.`);

const version = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).version;
/** L'identifiant sous lequel Windows connaît l'appli : celui que l'installateur donne à ses raccourcis. */
const identifier = JSON.parse(readFileSync(path.join(root, "bureau", "src-tauri", "tauri.conf.json"), "utf8")).identifier;
/**
 * Où l'appli doit aller : le dossier du compte, sous un nom sans accent — ni le nom du produit, ni le dossier de ses
 * premières versions, où un autre logiciel du même nom range ses données (bureau/essais/demenagement.mjs).
 */
const expected = path.join(process.env.LOCALAPPDATA, WINDOWS_APP_FOLDER);
const accented = path.join(process.env.LOCALAPPDATA, "Pécule");
/** Les données du foyer, là où l'appli les range quand on ne lui dit rien (lieu.rs). */
const household = path.join(process.env.APPDATA, "Pecule");
/** Ce que la fenêtre garde hors du foyer — sa session, son cache —, là où Windows range les données d'une appli. */
const webData = [path.join(process.env.LOCALAPPDATA, identifier), path.join(process.env.APPDATA, identifier)];
/** Ce que porte l'appli installée. */
const PIECES = ["pecule.exe", "node\\node.exe", "mysql\\bin\\mysqld.exe", "appli\\scripts\\bureau.mjs", "appli\\dist\\server.mjs", "LICENCES.txt", "uninstall.exe"];
const SHORTCUT = "Pécule.lnk";

let failures = 0;
const check = (ok, what, detail = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "✓" : "✗"} ${what}${!ok && detail ? ` — ${detail}` : ""}`);
};
const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
const seconds = (since) => `${((Date.now() - since) / 1000).toFixed(0)} s`;
/** Lance un programme et rend son code de sortie ; `null` s'il n'a pas fini dans le délai — il est alors arrêté. */
const run = (file, args, limit) => again(file, args, process.env, limit);
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
/** Ce qui reste dans un dossier, dit en quelques noms. */
const leftIn = (dir) => {
  try {
    return readdirSync(dir, { recursive: true }).slice(0, 12).join(", ") || "un dossier vide";
  } catch {
    return "";
  }
};
const shortcuts = () => {
  const { menu, desk } = shortcutFolders();
  return { menu: existsSync(path.join(menu, SHORTCUT)), desk: existsSync(path.join(desk, SHORTCUT)) };
};

// ---------- L'appli installée, ouverte en recette ----------
const work = realpathSync(mkdtempSync(path.join(os.tmpdir(), "pecule-recette-installateur-")));
const socket = path.join(work, "recette.sock");
const r = recette(socket);
let shell = null;
// L'appli installée tourne sur ses propres pièces : rien, dans son environnement, ne lui en désigne d'autres. Ses
// notifications, elles, sont de vraies notifications de Windows — c'est l'appli installée qu'il connaît, et c'est
// ici seulement qu'elles peuvent s'essayer (en recette, la coque ne fait d'ordinaire que les noter). De même son
// ouverture avec la session : elle s'inscrit pour de bon au registre de ce compte — celui d'une machine jetable. Et
// sa liste de raccourcis, que Windows range sous son identifiant : donnée pour de bon, elle aussi.
const plain = { ...process.env, PECULE_COQUE_LANGUE: "fr", PECULE_NOTIFICATIONS_REELLES: "1", PECULE_OUVERTURE_REELLE: "1", PECULE_LISTE_REELLE: "1" };
for (const name of ["PECULE_COQUE_NODE", "PECULE_COQUE_MYSQL", "PECULE_COQUE_PECULE"]) delete plain[name];
/** `more` : ce que la commande porte de plus (« --session » : comme la lance l'ouverture de session). */
async function launch(exe, more = []) {
  rmSync(socket, { force: true });
  // Sans « --donnees » : sur le dossier du compte, comme d'un double clic.
  shell = spawn(exe, ["--recette", socket, ...more], { env: plain, stdio: "ignore" });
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

let dir = expected;
try {
  // ---------- 1. L'installation, sans fenêtre ----------
  // Ce à quoi l'appli se reconnaît installée — Windows la range, sous son identifiant, parmi les applis de
  // l'ordinateur — ne vaut que si Windows répond non pour ce qui ne l'est pas : avant l'installation, et pour un
  // identifiant que rien ne porte.
  const unknown = [knownApp(identifier), knownApp(`${identifier}.essai-${Date.now()}`)];
  check(unknown.every((said) => said !== true), "avant l'installation, Windows ne range aucune appli sous l'identifiant de Pécule, ni sous un identifiant que rien ne porte", unknown.join(" ; "));
  // Une installation d'avant a pu laisser sa langue dans le registre : retirée, pour que celle-ci la note.
  forgetInstallerLanguage();
  let t0 = Date.now();
  const installed = await run(setup, ["/S"], 600_000);
  const app = installedApp();
  check(installed === 0 && !!app, `l'installateur, lancé sans fenêtre, installe l'appli (${seconds(t0)})`, `code ${installed}, ${JSON.stringify(app)}`);
  if (!app) throw new Error("l'appli n'est pas installée : la suite ne peut pas se jouer");
  dir = app.dossier;
  const exe = path.join(dir, "pecule.exe");
  check(same(dir, expected) && !existsSync(accented), `… dans le dossier du compte, sous un nom sans accent : « ${WINDOWS_APP_FOLDER} », pas le nom du produit`, `${dir}${existsSync(accented) ? ` ; ${accented} existe` : ""}`);
  const missing = PIECES.filter((piece) => !existsSync(path.join(dir, piece)));
  check(missing.length === 0, "l'appli installée porte ses pièces : la fenêtre, Node, MySQL, Pécule, les licences et son désinstallateur", `manquent : ${missing.join(", ")}`);
  check(app.nom === "Pécule" && app.version === version && fileVersion(exe).startsWith(version), `Windows la connaît sous son nom, avec son accent, et à sa version (${version})`, `${JSON.stringify(app)} ; programme : ${fileVersion(exe)}`);
  check(schemeCommand() === `"${exe}" "%1"`, "une adresse « pecule://… » est remise à l'appli installée", schemeCommand());
  check(shortcuts().menu && shortcuts().desk, "elle a son raccourci dans le menu Démarrer et sur le bureau", JSON.stringify(shortcuts()));
  const ranged = await until(() => knownApp(identifier) === true, 60_000, "").catch(() => false);
  check(ranged, "… et Windows la range, sous son identifiant, parmi les applis de l'ordinateur : c'est à cela qu'elle se sait installée", String(knownApp(identifier)));
  check(runningFrom(dir).length === 0, "installée sans fenêtre, elle n'est pas lancée", runningFrom(dir).join(", "));
  check(/^\d+$/.test(installerLanguage()), "… et elle a noté la langue de son installation : son désinstallateur, lancé par ses fenêtres, ne la demandera pas", installerLanguage() || "rien de noté");

  // ---------- 2. L'appli installée s'ouvre, sur ses pièces et sur le dossier du compte ----------
  t0 = Date.now();
  await launch(exe);
  await until(async () => (await r.state()).statut.choix, 60_000, "la question du premier lancement n'est pas posée");
  await r.waitText("Mon Pécule en ligne");
  await r.press("Créer mon Pécule ici", async () => !(await r.state()).statut.choix, "le choix « sur cet ordinateur » ne se fait pas");
  await until(async () => (await r.state()).origine, 300_000, "Pécule n'est pas prêt");
  await r.waitText("Bienvenue dans Pécule");
  check(true, `l'appli installée s'ouvre et lance Pécule (${seconds(t0)})`);
  // Lancée ici par son programme, pas par son raccourci : Windows ne la rattache à l'icône du menu Démarrer — et à
  // celle qu'on épingle à la barre des tâches — que si elle déclare elle-même l'identifiant que ce raccourci porte.
  const declared = (await r.state()).identifiant;
  check(declared === identifier && knownApp(identifier) === true, "… sous l'identifiant de son raccourci du menu Démarrer, qu'elle déclare à Windows : lancée sans passer par lui, elle n'a pas un second bouton dans la barre des tâches", `${declared} / ${identifier}`);
  const running = runningFrom(dir).map((program) => path.relative(dir, program).toLowerCase());
  // Ce que Windows dit des programmes que le verrou du dossier nomme : leur chemin, et la ligne qui les a lancés.
  const told = programsOf([shell.pid, lockOf().pid, lockOf().mysql, lockOf().server]);
  check(["pecule.exe", "node\\node.exe", "mysql\\bin\\mysqld.exe"].every((program) => running.includes(program)), "… sur ses propres pièces : sa fenêtre, son Node, son MySQL", `${running.join(", ")} ; ${JSON.stringify(told)}`);
  // La fenêtre désigne ses pièces au superviseur, et lui à la base, par leur chemin courant (« C:\… ») : pas par la
  // forme longue que Tauri rend pour le dossier de l'appli (« \\?\C:\… »), que tout programme ne lit pas.
  const long = told.filter((program) => `${program.chemin} ${program.commande}`.includes("\\\\?\\"));
  check(told.length === 4 && long.length === 0, "… désignées par leur chemin courant, pas par sa forme longue", JSON.stringify(long.length ? long : told.map((program) => program.nom)));
  check(existsSync(path.join(household, "bureau.json")) && existsSync(path.join(household, "base")) && !existsSync(path.join(dir, "base")), "les données du foyer vont dans le dossier du compte (AppData\\Roaming\\Pecule), hors du dossier de l'appli", leftIn(household));
  await r.js("(localStorage.clear(), 1)");
  await r.fill("Ton prénom", "Alex");
  await r.press("Créer le foyer", async () => (await r.mainPath()) === "/inscription", "le foyer ne se crée pas");
  await r.press("Plus tard", async () => ((await r.mainPath()) ?? "").startsWith("/bienvenue"), "la présentation de bienvenue ne s'ouvre pas");
  check((await session()).user?.name === "Alex", "un foyer s'y crée");

  // ---------- 3. Une adresse au schéma de l'appli, ouverte par Windows ----------
  // C'est ainsi qu'un navigateur rend la main après une connexion par clé d'accès : Windows lance le programme
  // inscrit pour « pecule:// », qui remet l'adresse à la fenêtre ouverte et s'arrête (instance.rs).
  const returns = (await r.journal("retour")).length;
  openBySystem(`pecule://connexion?code=${"c".repeat(43)}&etat=${"e".repeat(43)}`);
  await until(async () => (await r.journal("retour")).length === returns + 1, 60_000, "l'adresse ouverte par Windows n'arrive pas à l'appli");
  const carried = (await r.journal("second-lancement")).at(-1)?.["second-lancement"];
  const windows = (await r.state()).fenetres.filter((f) => f.label === "main").length;
  check(carried === true && (await r.journal("retour")).at(-1).retour === "connexion" && windows === 1, "une adresse « pecule://… » ouverte par Windows arrive à l'appli installée, dans sa fenêtre déjà ouverte", JSON.stringify({ carried, windows }));

  // ---------- 3 bis. Ses notifications passent par le centre de notifications de Windows ----------
  // Windows connaît l'appli par le raccourci que l'installateur a posé, sous l'identifiant de l'appli : il ne pose pas
  // de question, garde ce qu'elle lui remet, et rend le clic en ouvrant l'adresse que porte la notification.
  // Un membre tout juste créé est tenu à la présentation de bienvenue : on la passe pour ouvrir un écran de réglages.
  await r.press("Passer", async () => !((await r.mainPath()) ?? "").startsWith("/bienvenue"), "la présentation de bienvenue ne se ferme pas");
  // « Passer » rend l'écran aussitôt et le note au serveur de son côté : on attend que ce soit noté avant de charger
  // une page, qui sinon ramènerait à la présentation.
  await until(async () => (await session()).user?.welcome === false, 30_000, "la présentation passée n'est pas retenue par le serveur");
  // L'adresse de Pécule finit par une barre : la garder ferait « //reglages/… », un chemin que l'écran ne connaît pas
  // et renvoie à l'accueil — relevé le 05/12/2026, trois passages durant.
  const origin = (await r.state()).origine.replace(/\/$/, "");
  await r.js(`(location.assign(${JSON.stringify(`${origin}/reglages/notifications`)}), 1)`);
  await r.waitPath((p) => p === "/reglages/notifications", "les réglages des notifications ne s'ouvrent pas");
  const allowed = await until(() => r.js("document.documentElement.dataset.peculeNotifications ?? null"), 30_000, "la fenêtre ne dit pas où en sont les notifications");
  const said = () => (existsSync(path.join(household, "journaux", "coque.log")) ? readFileSync(path.join(household, "journaux", "coque.log"), "utf8").split("\n").filter((line) => line.includes("[notifications]")) : []);
  // Un compte qui a coupé ses notifications dans Windows : l'appli installée lit ce réglage — celui que Windows
  // Server ne tient pas — et dit à l'écran où elles se rétablissent. Rien n'est demandé à Windows.
  const cutOff = argv.includes("--notifications-coupees");
  if (cutOff) {
    check(allowed === "refusees", "les notifications du compte sont coupées dans Windows : l'appli installée le lit, et les dit refusées", `${allowed} — journal de la coque : ${said().slice(-3).join(" | ") || "rien"}`);
    const told = await until(async () => ((await r.text()).includes("Ouvrir les réglages de l'ordinateur") ? r.text() : null), 30_000, "l'écran ne propose pas d'ouvrir les réglages de l'ordinateur").catch(() => "");
    check(told.includes("Paramètres → Système → Notifications") && !told.includes("Activer sur cet ordinateur"), "… et l'écran dit où elles se rétablissent, dans les mots de Windows, sans proposer de les activer ici", told.replace(/\s+/g, " ").slice(0, 300));
  }
  // Le diagnostic montre lui-même une notification : il n'est demandé que si le contrôle échoue.
  const facts = allowed === "accordees" || cutOff ? [] : notificationFacts(identifier);
  if (!cutOff) check(allowed === "accordees", "Windows connaît l'appli installée et permet ses notifications, sans poser de question", `${allowed} — ${facts.join(" | ")} — journal de la coque : ${said().slice(-3).join(" | ") || "rien"}`);
  // Windows Server ne tient de réglage de notifications pour aucune appli : l'appli s'en tient alors à ce que Windows
  // la connaît, et le note à son journal. Le bilan dit lequel des deux cas cette machine a joué.
  const unset = said().find((line) => line.includes("ne tient pas de réglage"));
  if (allowed === "accordees") console.log(`  (${unset ? "cette machine ne tient pas de réglage de notifications pour l'appli : permises parce que Windows la connaît et que rien ne les coupe" : "réglage de notifications rendu par Windows : activées"})`);
  // Ce que l'appli a laissé au centre de notifications : une mise à jour le garde, une désinstallation le retire.
  let toasted = 0;
  if (allowed === "accordees" && !cutOff) {
    await r.waitText("Activer sur cet ordinateur");
    await r.press("Activer sur cet ordinateur", async () => (await r.text()).includes("Désactiver sur cet ordinateur"), "l'appli ne devient pas un appareil du membre");
    // « Essai » : le serveur garde la notification, l'appli la relève et la remet à Windows.
    let noted = (await r.journal("notification")).length;
    const before = toastsOf(identifier).length;
    await r.press("Essai", async () => (await r.journal("notification")).length > noted, "l'appli ne relève pas la notification d'essai");
    const shown = await until(() => (toastsOf(identifier).length > before ? toastsOf(identifier) : null), 30_000, "Windows ne garde pas la notification").catch(() => toastsOf(identifier));
    check(shown.length > before && shown.some((toast) => toast.includes("ToastGeneric") && toast.includes("Pécule")), "la notification d'essai arrive au centre de notifications de Windows, sous le nom de l'appli", `${before} avant, ${shown.length} après`);
    // Une notification dont le titre et le chemin portent ce qui casserait un texte mal écrit, puis son clic : Windows
    // ouvre l'adresse qu'elle porte, comme il ouvre le retour d'une connexion.
    const where = "/operations?nature=prelevement&mois=2026-11";
    const mark = `essai-${Date.now()}`;
    noted = (await r.journal("notification")).length;
    await r.ask({ notification: { title: `Prélèvement <${mark}> & « inhabituel »`, body: "Compte commun", url: where } });
    const one = await until(async () => (await r.journal("notification"))[noted], 10_000, "la notification demandée par la recette n'est pas notée");
    const kept = await until(() => toastsOf(identifier).find((toast) => toast.includes(mark)) ?? null, 30_000, "Windows ne garde pas la notification").catch(() => "");
    check(kept.includes(`&lt;${mark}&gt; &amp; « inhabituel »`) && kept.includes('activationType="protocol"'), "un titre qui porte des signes réservés est remis tel quel, sans casser la notification", kept.replace(/mot=[0-9a-f]+/g, "mot=…").slice(0, 300));
    const refused = existsSync(path.join(household, "journaux", "coque.log")) ? readFileSync(path.join(household, "journaux", "coque.log"), "utf8").split("\n").filter((line) => line.includes("n'a pas affiché")) : ["pas de journal de la coque"];
    check(refused.length === 0, "… et Windows n'en a refusé aucune", refused.slice(-2).join(" | "));
    const opened = (await r.journal("notification-ouverte")).length;
    openBySystem(String(one.clic));
    await until(async () => (await r.journal("notification-ouverte")).length === opened + 1, 60_000, "l'adresse d'une notification, ouverte par Windows, n'arrive pas à l'appli");
    await until(async () => (await r.js("location.pathname + location.search")) === where, 30_000, "le clic sur une notification n'ouvre pas son écran");
    check((await r.state()).fenetres.filter((f) => f.label === "main").length === 1, "son clic — l'adresse qu'elle porte, ouverte par Windows — mène la fenêtre ouverte à son écran, adresse intacte");
    toasted = toastsOf(identifier).length;
  }

  // ---------- 3 ter. Elle s'ouvre avec la session, si on le lui demande ----------
  // C'est l'appli installée qui s'inscrit, au registre du compte ; Windows y lance sa commande à chaque ouverture de
  // session, et la personne peut l'y couper sans passer par Pécule (Paramètres → Applications → Démarrage).
  const openSettings = async () => {
    await r.js(`(location.assign(${JSON.stringify(`${origin}/reglages/appareil`)}), 1)`);
    await r.waitPath((p) => p === "/reglages/appareil", "les réglages de cet appareil ne s'ouvrent pas");
  };
  const login = `document.querySelector("#ouverture-session [role=switch]")`;
  const loginIs = (state, checked) => until(async () => (await r.js("document.documentElement.dataset.peculeOuverture ?? null")) === state && (await r.js(`${login}?.getAttribute("aria-checked") ?? null`)) === checked, 30_000, `l'ouverture avec la session n'est pas « ${state} » à l'écran`).then(() => true, (e) => e.message);
  await openSettings();
  const offered = await loginIs("non", "false");
  const read = await r.ask({ ouverture: true });
  check(offered === true && read.jouee === false && read.brut === 0 && loginCommand() === "", "l'appli installée propose de s'ouvrir avec la session, et lit au registre de Windows qu'elle ne l'est pas", JSON.stringify({ offered, read, commande: loginCommand() }));
  await r.js(`(${login}.click(), 1)`);
  const registered = await loginIs("oui", "true");
  check(registered === true && loginCommand() === `"${exe}" --session` && loginCut() === "", "allumé, l'interrupteur inscrit sa commande au registre du compte : le programme installé, et ce qui lui dit d'où vient le lancement", JSON.stringify({ registered, commande: loginCommand(), refus: (await r.journal("ouverture-refusee")).at(-1) ?? null }));
  // La personne coupe Pécule dans les réglages de Windows : la note qu'ils écrivent. L'appli le lit à la page suivante.
  const cutNote = cutLogin();
  if (cutNote !== "ok") console.log(`  (la note de Windows n'a pas pu être écrite : ${cutNote})`);
  await openSettings();
  const cut = await until(async () => (await r.js("document.documentElement.dataset.peculeOuverture ?? null")) === "a-approuver" && (await r.js(`!!document.querySelector('[data-ouverture="a-approuver"]')`)), 30_000, "").then(() => true, () => false);
  check(cut && (await r.ask({ ouverture: true })).brut === 2 && (await r.text()).includes("coupée dans les réglages de cet ordinateur"), "coupée dans les réglages de Windows, l'ouverture avec la session le dit à l'écran, qui renvoie là-bas", JSON.stringify({ note: cutNote, retenu: loginCut(), lu: await r.ask({ ouverture: true }) }));
  // Éteinte ici, sa commande quitte le registre, et ce que Windows avait retenu avec elle : rallumée, elle repart de neuf.
  await r.js(`(${login}.click(), 1)`);
  const removed = await loginIs("non", "false");
  check(removed === true && loginCommand() === "" && loginCut() === "", "éteint, l'interrupteur retire sa commande du registre, et ce que Windows en avait retenu", JSON.stringify({ removed, commande: loginCommand(), retenu: loginCut() }));
  await r.js(`(${login}.click(), 1)`);
  const again2 = await loginIs("oui", "true");
  check(again2 === true && loginCommand() === `"${exe}" --session` && (await r.journal("ouverture-refusee")).length === 0, "rallumé, il l'y remet : c'est ainsi inscrite qu'elle est réinstallée, puis désinstallée", JSON.stringify({ again2, commande: loginCommand() }));

  // ---------- 3 quater. Sa liste de raccourcis, dans la barre des tâches ----------
  // Ce que montre un clic droit sur le bouton de Pécule. Windows la range sous l'identifiant de l'appli, hors de son
  // dossier : c'est l'appli installée qui la lui donne (liste.rs), et ici seulement qu'elle s'essaie pour de bon.
  // Windows ne la rend pas : l'essai lit le fichier où il la garde, et joue une tâche par la ligne de commande
  // qu'elle porte, comme Windows la lancerait. La liste telle qu'il la dessine n'est pas regardée.
  const listed = await until(async () => { const l = await r.ask({ liste: true }); return l.donnee ? l : null; }, 30_000, "").catch(() => r.ask({ liste: true }));
  const tasks = (listed.taches ?? []).filter(Boolean);
  check(listed.donnee === true && listed.reelle === true && (listed.refus ?? null) === null && tasks.length === 8 && tasks.every((t) => t.arguments === `--geste ${t.geste}`), "l'appli installée donne à Windows sa liste de raccourcis — la recherche, une conversation, cinq écrans, les banques —, et Windows l'accepte", JSON.stringify(listed));
  const stored = await until(() => (taskLists().length ? taskLists() : null), 20_000, "").catch(() => []);
  check(stored.length === 1, "… et Windows la garde, pour la barre des tâches : chaque tâche y lance le programme installé avec le nom de son geste", stored.map((file) => path.basename(file)).join(", ") || "aucun fichier de liste ne porte les tâches de Pécule");
  const budget = tasks.find((t) => t.geste === "aller:/budget");
  const playedBefore = (await r.journal("menu")).filter((j) => j.menu === "liste:aller:/budget").length;
  const went = budget ? await again(exe, budget.arguments.split(" "), plain) : "pas de tâche";
  const there = await until(async () => ((await r.js("location.pathname")) === "/budget" ? true : null), 30_000, "").catch(() => false);
  check(
    went === 0 && there === true && (await r.journal("menu")).filter((j) => j.menu === "liste:aller:/budget").length === playedBefore + 1 && (await r.state()).fenetres.filter((f) => f.label === "main").length === 1,
    "une tâche lancée par sa ligne de commande, comme Windows la lance, ouvre son écran dans la fenêtre de l'appli installée",
    JSON.stringify({ went, there, porte: (await r.journal("second-lancement")).at(-1) ?? null, ecran: await r.js("location.pathname").catch(() => null) }),
  );

  // ---------- 4. Réinstallée par-dessus, pendant qu'elle tourne ----------
  // L'installateur lui demande de se fermer (« --quitter », windows/accroches.nsh) et attend que ses programmes
  // aient rendu leurs fichiers ; la version en place est retirée par son propre désinstallateur, puis reposée.
  let lock = lockOf();
  t0 = Date.now();
  const pending = run(setup, ["/S"], 600_000);
  let noted = await notedQuit(300_000);
  const reinstalled = await pending;
  let ended = await Promise.race([shell.exited, sleep(10_000).then(() => "toujours là")]);
  check(reinstalled === 0 && noted && ended === 0, `réinstallée pendant que l'appli tourne : l'installateur lui demande de se fermer, elle le note et s'arrête d'elle-même (${seconds(t0)})`, JSON.stringify({ reinstalled, noted, ended }));
  check(!alive(lock.pid) && !alive(lock.mysql) && !alive(lock.server) && !existsSync(path.join(household, "bureau.json")), "… son serveur et sa base arrêtés par elle, avant qu'un fichier soit touché", JSON.stringify(lock));
  const after = installedApp();
  const gone = PIECES.filter((piece) => !existsSync(path.join(dir, piece)));
  check(!!after && same(after.dossier, dir) && after.version === version && gone.length === 0 && schemeCommand() === `"${exe}" "%1"` && shortcuts().menu && shortcuts().desk, "l'appli est de nouveau en place, au même endroit, avec ses pièces, son schéma d'adresse et ses raccourcis", `${JSON.stringify(after)} ; manquent : ${gone.join(", ")} ; ${JSON.stringify(shortcuts())}`);
  check(runningFrom(dir).length === 0, "… et n'est pas relancée : personne ne l'a demandé", runningFrom(dir).join(", "));
  if (toasted) check(toastsOf(identifier).length === toasted, "… et ses notifications sont restées au centre de notifications : une version remise en place ne les retire pas", `${toastsOf(identifier).length} pour ${toasted}`);
  if (stored.length) check(taskLists().length === stored.length, "… sa liste de raccourcis aussi, dans la barre des tâches", `${taskLists().length} pour ${stored.length}`);
  // … et elle est toujours inscrite à l'ouverture de session. Elle est rouverte par cette commande, telle que
  // Windows la lancerait : le programme, puis ce qui suit.
  const kept = loginCommand();
  const [, program = "", flags = ""] = /^"([^"]+)"\s*(.*)$/.exec(kept) ?? [];
  check(same(program, exe) && flags === "--session", "… et elle est toujours inscrite à l'ouverture de session : une version remise en place garde ce réglage", kept);
  await launch(program || exe, flags ? flags.split(" ") : []);
  await until(async () => (await r.state()).origine, 300_000, "Pécule ne revient pas après la réinstallation");
  check((await session()).user?.name === "Alex", "rouverte, elle retrouve le foyer et la session : les données n'ont pas été touchées");
  check((await r.state()).fenetres.find((f) => f.label === "main")?.visible === true, "lancée par la commande de l'ouverture de session, elle montre sa fenêtre : personne n'a choisi de la garder ouverte, fenêtre fermée");
  check((await r.state()).identifiant === identifier, "… et elle déclare le même identifiant que son raccourci : ouverte avec la session, sa fenêtre rejoint l'icône épinglée à la barre des tâches", String((await r.state()).identifiant));

  // ---------- 5. Désinstallée pendant qu'elle tourne ----------
  lock = lockOf();
  t0 = Date.now();
  // Sans fenêtre, le désinstallateur efface « les données de l'application » quand on le lui demande
  // (« /DELETEAPPDATA » : la case de sa fenêtre, cochée d'avance — un outil qui prépare des postes le fait). Ce sont
  // celles de la fenêtre, jamais le foyer. Un témoin y est posé : en recette, la fenêtre range les siennes ailleurs.
  for (const where of webData) {
    mkdirSync(where, { recursive: true });
    writeFileSync(path.join(where, "temoin-de-l-essai.txt"), "essai de l'installateur\n");
  }
  // Le désinstallateur se recopie ailleurs et rend la main aussitôt : c'est sa copie qui travaille.
  const started = await run(path.join(dir, "uninstall.exe"), ["/S", "/DELETEAPPDATA"], 120_000);
  noted = await notedQuit(300_000);
  ended = await Promise.race([shell.exited, sleep(120_000).then(() => "toujours là")]);
  await until(() => !installedApp() && !existsSync(exe), 300_000, "la désinstallation ne se termine pas");
  await until(() => !existsSync(dir), 30_000, "le dossier de l'appli reste").catch(() => undefined);
  check(noted && ended === 0 && !alive(lock.pid) && !alive(lock.mysql) && !alive(lock.server) && !existsSync(path.join(household, "bureau.json")), `désinstallée pendant qu'elle tourne : elle se ferme d'abord d'elle-même, serveur et base arrêtés (${seconds(t0)})`, JSON.stringify({ started, noted, ended, lock }));
  check(!existsSync(dir), "le dossier de l'appli est retiré, sans rien y laisser", leftIn(dir));
  check(!installedApp() && schemeCommand() === "" && !shortcuts().menu && !shortcuts().desk, "Windows ne la connaît plus : ni dans ses applications, ni pour « pecule:// », ni par un raccourci", `${JSON.stringify(installedApp())} ; ${schemeCommand()} ; ${JSON.stringify(shortcuts())}`);
  const forgotten = await until(() => knownApp(identifier) !== true, 60_000, "").catch(() => false);
  check(forgotten, "… ni parmi les applis de l'ordinateur, où elle était rangée sous son identifiant", String(knownApp(identifier)));
  if (toasted) check(toastsOf(identifier).length === 0, "… et elle a retiré ses notifications du centre de notifications : leur clic ne mènerait plus nulle part", `${toastsOf(identifier).length} sur ${toasted}`);
  // Sa liste de raccourcis part avec elle : le désinstallateur retire ce que la barre des tâches gardait sous son
  // identifiant. Ses tâches lanceraient un programme qui n'est plus là.
  const unlisted = await until(() => taskLists().length === 0, 30_000, "").catch(() => false);
  check(unlisted === true, "… et sa liste de raccourcis a quitté la barre des tâches", taskLists().map((file) => path.basename(file)).join(", "));
  check(loginCommand() === "" && loginCut() === "", "… et elle n'est plus inscrite à l'ouverture de session : Windows ne lancera pas un programme qui n'est plus là", JSON.stringify({ commande: loginCommand(), retenu: loginCut() }));
  const cleared = await until(() => webData.every((where) => !existsSync(where)), 30_000, "").catch(() => false);
  check(cleared === true, "à qui lui demande d'effacer « les données de l'application », le désinstallateur retire ce que la fenêtre gardait hors du foyer : sa session et son cache", webData.filter((where) => existsSync(where)).join(", "));
  check(existsSync(path.join(household, "base")) && existsSync(path.join(household, "fenetre.json")), "… et les données du foyer restent : désinstaller l'appli n'efface jamais le Pécule de l'ordinateur", leftIn(household));
} catch (e) {
  failures++;
  console.error(`✗ ${e instanceof Error ? e.message.split("\n")[0] : e}`);
  // Ce que la coque a noté, pour comprendre.
  const seen = await r.state().catch(() => null);
  if (seen) console.error(`  page ${JSON.stringify(await r.mainPath().catch(() => null))}, statut ${JSON.stringify(seen.statut?.titre)}, journal : ${JSON.stringify(seen.journal).slice(0, 1500)}`);
  else console.error("  la coque ne répond pas");
} finally {
  // L'essai ne laisse rien de lui : l'appli fermée, désinstallée si elle l'est encore, et le foyer qu'il a créé retiré.
  if (shell && shell.exitCode === null) {
    await r.ask({ quitter: true }).catch(() => undefined);
    await Promise.race([shell.exited, sleep(30_000)]);
  }
  const left = installedApp();
  for (const where of new Set([dir, left?.dossier].filter(Boolean))) stopFrom(where);
  if (left && existsSync(path.join(left.dossier, "uninstall.exe"))) {
    await run(path.join(left.dossier, "uninstall.exe"), ["/S"], 120_000);
    await until(() => !installedApp(), 300_000, "la désinstallation de fin d'essai ne se termine pas").catch(() => undefined);
  }
  if (argv.includes("--garder")) console.log(`Gardés : ${work} et ${household}`);
  else {
    for (const created of [household, ...webData, work]) rmSync(created, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
    // Ce qu'un essai arrêté en chemin aurait laissé de l'ouverture de session.
    forgetLogin();
    // Les notifications de l'essai restent au centre de notifications de Windows, même l'appli désinstallée : il les
    // retire aussi (relevé le 05/12/2026 sur un Windows 11 de bureau, deux notifications restées après l'essai).
    clearToasts(identifier);
    // Ni sa liste de raccourcis, si la désinstallation n'est pas allée au bout.
    forgetTaskLists();
    const remains = [...peculeFound(), ...(toastsOf(identifier).length ? [`${toastsOf(identifier).length} notification(s) au centre de notifications`] : [])];
    check(remains.length === 0, "l'essai ne laisse rien de Pécule dans ce compte, ni au centre de notifications", remains.join(" ; "));
  }
}
console.log(failures ? `\n${failures} contrôle(s) en échec` : "\nTout est bon.");
process.exit(failures ? 1 : 0);
