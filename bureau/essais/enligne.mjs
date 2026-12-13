#!/usr/bin/env node
// Essai de l'appli de bureau ouverte sur un Pécule en ligne, dans sa vraie fenêtre : au premier lancement, la personne
// choisit « Mon Pécule en ligne » et donne l'adresse de son serveur ; l'appli n'en est alors que la fenêtre — elle ne
// lance ni base ni serveur, et ne garde ici que son choix. « Changer de Pécule… » repose la question, sans rien effacer.
//
// Le « serveur en ligne » de l'essai est un Pécule ordinaire (pas une appli de bureau), lancé sur cette machine :
// sa base est celle d'un superviseur à part, son serveur est `dist/server.mjs` tel qu'un hébergeur le lance.
//
//   node bureau/essais/enligne.mjs --appli <binaire de la coque, Pécule.app ou l'AppImage> --mysql <dossier de MySQL> [--captures <dossier>]
//
// --par-le-systeme (avec un « Pécule.app ») : l'appli est ouverte par macOS (`open`), et le retour du navigateur lui
// arrive par son vrai schéma d'adresse (« pecule://… »), que le système lui remet — le seul maillon que la recette
// ne joue pas d'elle-même. À la main, sur un Mac où aucune autre appli Pécule ne déclare ce schéma (une appli
// installée en 1.73.0 ou plus le prendrait pour elle). Dans tous les cas, l'essai retire son appli du registre du
// système en partant.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { again, forgetApp, keptWhen, recette, sleep, socketOpen, SPY, SPY_READ, until } from "./lib/coque.mjs";
import { createHash, randomBytes } from "node:crypto";
import mysql2 from "mysql2/promise";
import { bySocket, LINUX, socketOf, UPDATE_SEARCHED, WINDOWS } from "./lib/systeme.mjs";
import { desktopDatabaseUrls, inheritedEnv } from "../../src/lib/desktop.ts";
import { base64Url, returnLink, shownCode, shownCodeInput } from "../../src/lib/window-login.ts";
import { parseSettings } from "../../src/lib/settings-file.ts";
import { DEFAULT_REPO } from "../../src/lib/version.ts";

const argv = process.argv.slice(2);
const value = (name) => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1] : undefined);
if (argv.includes("--help") || !value("appli") || !(value("mysql") ?? process.env.PECULE_MYSQL)) {
  console.log("node bureau/essais/enligne.mjs --appli <binaire de la coque, Pécule.app ou l'AppImage> --mysql <dossier de MySQL> [--captures <dossier>]");
  process.exit(argv.includes("--help") ? 0 : 1);
}
const asked = value("appli");
const binary = asked.endsWith(".app") ? path.join(asked, "Contents", "MacOS", "pecule") : path.resolve(asked);
/** L'appli fabriquée porte ses pièces : la coque compilée, elle, reçoit celles du dépôt. */
const bundled = asked.endsWith(".app") || asked.endsWith(".AppImage");
const bySystem = argv.includes("--par-le-systeme");
if (bySystem && !asked.endsWith(".app")) {
  console.error("✗ --par-le-systeme demande une appli fabriquée (Pécule.app).");
  process.exit(1);
}
const mysql = path.resolve(value("mysql") ?? process.env.PECULE_MYSQL);
const shots = value("captures");
if (shots) mkdirSync(shots, { recursive: true });
const root = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const work = realpathSync(mkdtempSync(path.join(os.tmpdir(), "pecule-essai-enligne-")));
const remoteData = path.join(work, "serveur");
const data = path.join(work, "donnees");
const socket = path.join(work, "recette.sock");
const PASSWORD = "une phrase de passe pour l'essai";
const PORT_BASE = 47940;
const PORT = 47941;
const remote = `http://127.0.0.1:${PORT}`;

// Le magasin de données de la recette repart de zéro (voir fenetre.mjs).
for (const owner of ["pecule", "org.pecule.bureau"]) rmSync(path.join(os.homedir(), "Library", "WebKit", owner, "WebsiteDataStore", "70656375-6c65-2d72-6563-657474652d31"), { recursive: true, force: true });

/** Une valeur tirée au hasard, écrite pour une adresse : comme la preuve, le numéro de demande ou le code. */
const random = () => base64Url(new Uint8Array(randomBytes(32)));

let failures = 0;
const check = (ok, what, detail = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "✓" : "✗"} ${what}${!ok && detail ? ` — ${detail}` : ""}`);
};

// ---------- Le « serveur en ligne » ----------
// Un superviseur pour sa base (il lance aussi son propre serveur, qu'on n'utilise pas)…
const sup = spawn(process.execPath, [path.join(root, "scripts", "bureau.mjs"), "--mysql", mysql, "--donnees", remoteData, "--port", String(PORT_BASE), "--json", "--attache"], { stdio: ["pipe", "pipe", "inherit"] });
const events = [];
let buffer = "";
sup.stdout.on("data", (chunk) => {
  buffer += chunk;
  let at;
  while ((at = buffer.indexOf("\n")) >= 0) {
    try {
      events.push(JSON.parse(buffer.slice(0, at)));
    } catch {
      // Une ligne qui n'est pas un événement.
    }
    buffer = buffer.slice(at + 1);
  }
});
const supExit = new Promise((resolve) => sup.once("exit", (code) => resolve(code)));
let server = null;
let other = null;
let shell = null;
/** La base du serveur d'essai, et ce qu'il croit de la dernière version publiée (vérifiée à l'instant). */
let base = null;
const publish = (latest) => base.query("REPLACE INTO app_kv (`key`, value) VALUES ('maj:etat', ?)", [JSON.stringify({ repo: DEFAULT_REPO, checkedAt: new Date().toISOString(), etag: null, error: null, latest })]);
const r = recette(socket);

/** Lance la coque ; rien ne lui dit où est Pécule : c'est la personne qui le dira. */
// Les mots de la coque suivent la langue du système : l'essai les lit en français, où qu'il soit joué.
const shellEnv = () => ({ ...process.env, PECULE_COQUE_LANGUE: "fr", ...(bundled ? {} : { PECULE_COQUE_NODE: process.execPath, PECULE_COQUE_MYSQL: mysql, PECULE_COQUE_PECULE: root }) });
async function launch() {
  rmSync(socket, { force: true });
  shell = bySystem
    ? // Ouverte par le système, comme depuis le Dock : c'est à cette appli-là qu'il remettra les adresses à son schéma.
      spawn("/usr/bin/open", ["-n", "-W", "-a", path.resolve(asked), "--env", "PECULE_COQUE_LANGUE=fr", "--args", "--recette", socket, "--donnees", data], { stdio: "ignore" })
    : spawn(binary, ["--recette", socket, "--donnees", data], { env: shellEnv(), stdio: "ignore" });
  shell.exited = new Promise((resolve) => shell.once("exit", (code) => resolve(code)));
  await socketOpen(socket, shell);
}
const quit = async () => {
  await r.ask({ quitter: true }).catch(() => undefined);
  await Promise.race([shell.exited, sleep(30_000)]);
};
let shot = 0;
const capture = async (name) => {
  if (!shots) return;
  await sleep(700);
  await r.ask({ capture: path.join(shots, `${String(++shot).padStart(2, "0")}-${name}.png`), fenetre: "main" }).catch(() => undefined);
};
const windowTitle = async () => (await r.state()).fenetres.find((f) => f.label === "main")?.titre;
/** Emmène la fenêtre sur un écran du serveur, et attend qu'il soit là. Une appli qui finit de s'ouvrir peut reprendre la main une fois : on redemande. */
async function go(pathname, needle) {
  for (let attempt = 1; ; attempt++) {
    await r.js(`(location.assign(${JSON.stringify(`${remote}${pathname}`)}), 1)`);
    try {
      await until(async () => (await r.mainPath()) === pathname && (await r.text()).includes(needle), 15_000, `« ${needle} » n'apparaît pas`);
      return;
    } catch (e) {
      if (attempt >= 3) throw e;
    }
  }
}
/**
 * Touche un bouton jusqu'à ce que son effet se voie. Sur une machine lente, un bouton peut être à l'écran avant d'être
 * prêt : le geste est refait, mais jamais tant que le précédent peut encore aboutir.
 */
async function press(label, done, what, ms = 60_000) {
  const deadline = Date.now() + ms;
  const seen = () => done().catch(() => false);
  // Un bouton peut changer de nom entre deux gestes (« Passer » devient « Fermer » une fois la présentation vue).
  const labels = Array.isArray(label) ? label : [label];
  const touch = async () => {
    for (const one of labels) if (await r.click(one).catch(() => false)) return true;
    return false;
  };
  while (Date.now() < deadline) {
    if (await seen()) return;
    const hit = await touch();
    const wait = Date.now() + (hit ? 12_000 : 600);
    while (Date.now() < wait) {
      if (await seen()) return;
      await sleep(250);
    }
  }
  throw new Error(`délai dépassé : ${what}`);
}
const pathIs = (test) => async () => test((await r.mainPath()) ?? "");
/** Ce que la fenêtre garde sur cet ordinateur, une fois qu'il dit ce qu'on attend (la coque l'écrit juste après le geste). */
const kept = (test) => keptWhen(data, test);
const choose = (address) => r.js(`(location.assign("pecule-action://choisir?lieu=en-ligne&adresse=" + encodeURIComponent(${JSON.stringify(address)})), 1)`);
/** La question du lieu, une fois posée par la coque et affichée par son écran de démarrage. */
const question = async () => {
  const asked = await until(async () => ((await r.state()).statut.choix ? (await r.state()).statut.choix : null), 40_000, "la question du lieu n'est pas posée");
  await until(async () => (await r.js(`!!document.getElementById("en-ligne-formulaire") && !document.getElementById("choix").hidden`)) === true, 30_000, "l'écran de démarrage ne montre pas la question");
  return asked;
};

try {
  const ready = await until(() => events.find((e) => e.etat === "pret" || e.etat === "erreur"), 180_000, "la base du serveur d'essai ne démarre pas");
  if (ready.etat !== "pret") throw new Error(`la base du serveur d'essai n'a pas démarré : ${ready.message}`);
  // … et un serveur ordinaire sur cette base : ni appli de bureau, ni fenêtre annoncée par son environnement.
  const settings = parseSettings(readFileSync(path.join(remoteData, "reglages", "pecule.env"), "utf8"));
  // Ce qu'il faut à un processus pour tourner sur ce système (sous Windows, bien plus que « PATH »), rien du terminal.
  const env = { ...inheritedEnv(process.env), NODE_ENV: "production", PORT: String(PORT), LISTEN_HOST: "127.0.0.1", APP_URL: remote, TRUST_PROXY: "0", BACKUP_DIR: path.join(remoteData, "sauvegardes"), DOTENV_CONFIG_PATH: os.devNull };
  for (const name of ["API_TOKEN", "SETUP_CODE", "SYNC_TOKEN", "SECRET_KEY"]) env[name] = settings[name];
  // Par où joindre la base, tel que le superviseur l'a choisi et noté : un socket (un chemin trop long le fait
  // ranger ailleurs) ; sous Windows, un canal nommé.
  const dbSocket = socketOf(remoteData);
  Object.assign(env, desktopDatabaseUrls(dbSocket, { DB_PASSWORD: settings.DB_PASSWORD, DEMO_DB_PASSWORD: settings.DEMO_DB_PASSWORD }));
  const said = [];
  server = spawn(process.execPath, [path.join(root, "dist", "server.mjs")], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
  for (const stream of [server.stdout, server.stderr]) stream.on("data", (chunk) => said.push(String(chunk)));
  await until(async () => (await fetch(`${remote}/api/health`).then((x) => x.json()).catch(() => null))?.phase === "pret", 90_000, "le serveur d'essai ne répond pas").catch((e) => {
    console.error(`  le serveur d'essai a dit : ${said.join("").split("\n").filter(Boolean).slice(-6).join(" | ").slice(0, 700)}`);
    throw e;
  });
  // Le serveur d'essai tient la question des versions pour posée à l'instant : il ne la posera pas à GitHub pendant
  // l'essai (il la pose de lui-même une minute et demie après son démarrage), et ce qu'on lui fait croire plus bas
  // d'une version publiée ne sera pas remplacé en chemin.
  base = await mysql2.createConnection({ ...bySocket(dbSocket), user: "pecule", password: settings.DB_PASSWORD, database: "pecule" });
  await publish(null);
  const facts = await (await fetch(`${remote}/api/auth/access`)).json();
  check(facts.desktop === undefined && facts.shell === undefined, "le serveur d'essai est un Pécule ordinaire : ni appli de bureau, ni fenêtre, pour un navigateur", JSON.stringify(facts));
  // Un autre site, qui n'est pas un Pécule.
  other = http.createServer((_req, res) => res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end("<!doctype html><title>Autre site</title><p>Un site qui n'est pas un Pécule.</p>"));
  await new Promise((resolve) => other.listen(0, "127.0.0.1", resolve));

  // ---------- 0. « --par-le-systeme » : l'appli ouverte par une adresse à son schéma ----------
  if (bySystem) {
    console.log("\n— ouverte par une adresse « pecule:// »");
    // N'importe quel site peut proposer une telle adresse, appli fermée : elle arrive alors avant que la coque soit
    // en place. L'appli démarre comme d'habitude, et n'en fait rien.
    rmSync(socket, { force: true });
    shell = spawn("/usr/bin/open", ["-n", "-W", "-a", path.resolve(asked), returnLink(random(), random()), "--env", "PECULE_COQUE_LANGUE=fr", "--args", "--recette", socket, "--donnees", data], { stdio: "ignore" });
    shell.exited = new Promise((resolve) => shell.once("exit", (code) => resolve(code)));
    await until(() => existsSync(socket), 30_000, "ouverte par une adresse à son schéma, l'appli ne démarre pas");
    await question();
    check((await r.journal("retour")).length <= 1 && (await r.journal("retour-rendu")).length === 0, "ouverte par une adresse à son schéma, l'appli démarre comme d'habitude et n'en fait rien");
    await quit();
  }

  // ---------- 1. Premier lancement : « Mon Pécule en ligne » ----------
  console.log("\n— premier lancement, en ligne");
  await launch();
  await question();
  await capture("question");
  await choose(`http://127.0.0.1:${other.address().port}`);
  const notOne = await until(async () => (await question()).erreur, 40_000, "un site qui n'est pas un Pécule n'est pas refusé");
  check(notOne.includes("ce n'est pas un Pécule"), "une adresse qui répond sans être un Pécule est refusée, et la question revient", notOne);
  check(!existsSync(path.join(data, "fenetre.json")) || (await kept()).lieu === undefined, "rien n'est gardé d'un serveur refusé");
  await choose(remote);
  await until(async () => (await r.journal("reconnu")).length > 0, 40_000, "le serveur n'est pas reconnu pour un Pécule");
  check((await r.state()).origine.replace(/\/$/, "") === remote && (await windowTitle()) === `Pécule — 127.0.0.1:${PORT}`, "la fenêtre s'ouvre sur le serveur donné, et son titre dit où sont les données", await windowTitle());
  const chosen = await kept((k) => k.lieu === "en-ligne" && k.serveur === `${remote}/`);
  check(chosen.lieu === "en-ligne" && chosen.serveur === `${remote}/`, "le choix est gardé", JSON.stringify(chosen));
  check(!existsSync(path.join(data, "bureau.json")) && !existsSync(path.join(data, "base")) && !existsSync(path.join(data, "reglages")), "rien n'est lancé ni créé sur cet ordinateur : ni base, ni serveur, ni réglages");
  await r.waitText("Bienvenue dans Pécule");
  const seen = await r.jsAsync(`return { acces: await (await fetch("/api/auth/access")).json(), agent: navigator.userAgent }`);
  check(seen.acces.shell === true && seen.acces.desktop === undefined && /PeculeBureau\/\d/.test(seen.agent), "le serveur reconnaît la fenêtre de l'appli à ce qu'elle annonce", JSON.stringify(seen));

  // ---------- 2. Premier membre, mot de passe ----------
  console.log("\n— foyer et connexion");
  await r.ask({ naviguer: `${remote}/#code=${settings.SETUP_CODE}` });
  await until(async () => (await r.text()).includes("Code d'installation reçu avec le lien"), 20_000, "le lien du premier démarrage n'est pas lu");
  check(await r.fill("Ton prénom", "Alex"), "le prénom se saisit");
  await press("Créer le foyer", pathIs((p) => p === "/inscription"), "l'écran « Protège ton accès » ne s'ouvre pas");
  await until(async () => await r.js(`!!document.querySelector('input[placeholder="Nouveau mot de passe"]')`), 20_000, "le formulaire du mot de passe n'apparaît pas");
  const protect = await r.text();
  check(protect.includes("La fenêtre de l'appli ne sait pas présenter une clé d'accès") && !protect.includes("adresse IP"), "« Protège ton accès » dit pourquoi la clé d'accès ne peut pas servir dans la fenêtre", protect.replace(/\n+/g, " | ").slice(0, 300));
  await capture("proteger");
  await r.fill("Nouveau mot de passe", PASSWORD);
  await r.fill("Encore une fois", PASSWORD);
  // La présentation qui ne se ferme pas a arrêté deux publications, toujours ici : on relève ce que la page fait de
  // son adresse jusqu'à la sortie, pour le dire si cela se reproduit.
  await r.js(SPY);
  await press("Enregistrer mon mot de passe", pathIs((p) => p.startsWith("/bienvenue")), "la présentation de bienvenue ne s'ouvre pas");
  await r.waitText("Bienvenue, Alex.");
  await press(["Passer", "Fermer"], pathIs((p) => !p.startsWith("/bienvenue")), "la présentation ne se ferme pas");
  const spied = await r.js(SPY_READ).catch(() => null);
  console.log(`  (changements d'adresse de la page jusqu'à la sortie de la présentation : ${spied?.faits ?? "?"}${spied?.refus?.length ? ` — ⚠ refusés par le navigateur : ${JSON.stringify(spied.refus)}` : ""})`);
  // L'appli finit de s'ouvrir sur l'accueil avant qu'on l'emmène ailleurs.
  await until(async () => (await r.js("document.readyState")) === "complete", 30_000, "l'accueil ne finit pas de se charger");
  await sleep(800);
  const me = await until(() => r.jsAsync(`return (await fetch("/api/auth/me")).json()`), 30_000, "la page ne répond pas");
  check(me.user?.name === "Alex" && me.shell === true && me.desktop !== true, "session ouverte sur le serveur, dans la fenêtre de l'appli", JSON.stringify(me).slice(0, 200));

  // ---------- 3. Ce que la fenêtre apporte, en ligne aussi ----------
  console.log("\n— réglages de la fenêtre");
  await go("/reglages/apparence", "Taille de l'affichage");
  await press("75 %", async () => (await r.state()).zoom === 0.75, "la fenêtre ne passe pas à 75 %");
  check(true, "la taille de l'affichage se règle");
  const sized = await kept((k) => k.zoom === 0.75 && k.lieu === "en-ligne");
  check(sized.zoom === 0.75 && sized.lieu === "en-ligne", "la taille est gardée sur cet ordinateur, à côté du choix", JSON.stringify(sized));
  const text = await r.text();
  check(text.includes(WINDOWS ? "Icône dans la barre des tâches" : LINUX ? "Icône de la fenêtre" : "Icône dans le Dock"), WINDOWS ? "l'icône de la barre des tâches se choisit" : LINUX ? "l'icône de la fenêtre se choisit" : "l'icône du Dock se choisit");
  await go("/reglages/notifications", "Activer sur cet ordinateur");
  await r.ask({ notifications: "a-demander" });
  await r.ask({ dialogues: true });
  await press("Activer sur cet ordinateur", async () => (await r.text()).includes("Désactiver sur cet ordinateur"), "les notifications ne s'activent pas");
  const before = (await r.journal("notification")).length;
  await press("Essai", async () => (await r.journal("notification")).length > before, "la notification d'essai n'arrive pas depuis le serveur");
  const got = (await r.journal("notification"))[before];
  check(got.notification.titre === "Pécule", "les notifications du serveur arrivent à l'appli", JSON.stringify(got));
  await capture("reglages");

  // ---------- 3 bis. Une version plus récente est publiée : l'accueil l'annonce, à portée de main ----------
  // Reliée à un Pécule en ligne, l'appli n'apprenait rien de sa propre version : c'est le serveur qui la lit, dans ce
  // que la fenêtre annonce, et qui dit à la page ce qui est en retard. « Mettre à jour » le demande à la fenêtre.
  console.log("\n— annonce d'une version plus récente");
  const status = await r.jsAsync(`return (await fetch("/api/updates")).json()`);
  const shellVersion = /PeculeBureau\/(\d+\.\d+\.\d+)/.exec(seen.agent)?.[1];
  check(status.repo === DEFAULT_REPO && status.state?.kind === "a-jour", "avant : le serveur d'essai ne connaît aucune version plus récente", JSON.stringify({ repo: status.repo, state: status.state }));
  const noticeCard = `[...document.querySelectorAll("section[data-annonce-maj]")].find((e) => e.offsetParent !== null)`;
  const cardSeen = () => r.js(`(() => { const c = ${noticeCard}; return c ? { version: c.dataset.annonceMaj, texte: c.innerText, gestes: [...c.querySelectorAll("button, a")].map((b) => b.innerText.trim()) } : null; })()`);
  const cardClick = (label) => r.js(`(() => { const c = ${noticeCard}; const b = c && [...c.querySelectorAll("button, a")].find((x) => x.innerText.trim() === ${JSON.stringify(label)} && !x.disabled); if (!b) return false; b.click(); return true; })()`);
  try {
    // Le serveur apprend qu'une version 99.0.0 est publiée.
    const published = { version: "99.0.0", tag: "v99.0.0", url: "https://exemple.invalid/", notes: "- Une annonce, pour l'essai.", publishedAt: null, depuis: null };
    await publish(published);
    if (LINUX) {
      // L'appli pour Linux est venue après les autres : une version qui ne dit pas la porter — toutes celles
      // d'aujourd'hui — n'est pas annoncée à sa fenêtre, qui n'aurait rien à y installer (`appCarried`). Le retard du
      // serveur, lui, est dit à l'administrateur.
      const without = (await r.jsAsync(`return (await fetch("/api/updates/notice")).json()`)).notice;
      check(without?.version === "99.0.0" && without.app === null && without.server?.current === status.version, "une version qui ne porte pas l'appli pour Linux n'est pas annoncée à sa fenêtre : seul le retard du serveur est dit", JSON.stringify(without));
      await publish({ ...published, apps: ["mac", "windows", "linux"] });
    }
    const told = (await r.jsAsync(`return (await fetch("/api/updates/notice")).json()`)).notice;
    check(told?.version === "99.0.0" && !!shellVersion && told.app?.current === shellVersion, "le serveur lit la version de l'appli dans ce que sa fenêtre annonce, et la dit en retard", JSON.stringify({ told, shellVersion }));
    // Le serveur de l'essai est lancé par Node ; joué dans un conteneur, il s'y reconnaît (src/server/install.ts).
    const hosted = existsSync("/.dockerenv") ? "docker" : "node";
    check(told?.server?.current === status.version && told.server.install === hosted, "à l'administrateur, il dit aussi que le serveur est en retard, et comment il est installé", JSON.stringify(told?.server));
    // Un navigateur sur le même serveur, sans session : rien n'est dit de la version de personne.
    check((await fetch(`${remote}/api/updates/notice`)).status === 401, "sans session, l'annonce n'est pas lue");
    await go("/", "Pécule 99.0.0 est disponible");
    const card = await until(cardSeen, 20_000, "l'accueil n'annonce pas la version");
    check(card.version === "99.0.0" && card.texte.includes(`L'appli de cet ordinateur est en version ${shellVersion}, le serveur en version ${status.version}`), "l'accueil annonce la version, et dit ce qui est en retard", card.texte.replace(/\n+/g, " | ").slice(0, 300));
    check(card.gestes.join(" | ") === "Voir ce qu'elle apporte | Mettre à jour | Voir comment l'installer | Plus tard", "ses gestes : « Mettre à jour » pour l'appli, le chemin de la commande pour le serveur, « Plus tard »", card.gestes.join(" | "));
    await capture("annonce");
    const searches = (await r.journal("maj")).length;
    check(await cardClick("Mettre à jour"), "« Mettre à jour » se touche");
    const found = await until(async () => (await r.journal("maj")).slice(searches).find((x) => UPDATE_SEARCHED.includes(x.maj)), 60_000, "la fenêtre ne cherche pas la mise à jour");
    check(true, `la fenêtre cherche la mise à jour sur la page des versions (« ${found.maj} ») : c'est elle qui installe, pas la page ni le serveur`);
    await sleep(1500);
    const noted = (await r.journal("maj")).slice(searches).map((x) => x.maj);
    check(!noted.includes("installee") && !noted.includes("echec") && (await r.mainPath()) === "/", "en recette, rien n'est installé, et la page n'a pas bougé", noted.join(" · "));
    check(await cardClick("Plus tard"), "« Plus tard » se touche");
    await until(async () => (await cardSeen()) === null, 10_000, "« Plus tard » ne retire pas l'annonce");
    check((await r.js(`localStorage.getItem("pecule-maj-plus-tard")`)) === "99.0.0" && (await r.text()).includes(`Tu la retrouves dans le menu ${WINDOWS || LINUX ? "Aide" : "Pécule"} de l'appli`), `« Plus tard » la retire de cet ordinateur jusqu'à la version suivante, et dit où la retrouver : le menu « ${WINDOWS || LINUX ? "Aide" : "Pécule"} », celui de cette fenêtre`);
  } finally {
    // La suite retrouve un serveur qui ne connaît aucune version plus récente, et un appareil qui n'a rien retenu.
    await publish(null).catch(() => undefined);
    await r.js(`(localStorage.removeItem("pecule-maj-plus-tard"), localStorage.removeItem("pecule-maj-dite"), 1)`).catch(() => undefined);
  }

  // ---------- 4. Se connecter avec le navigateur : la clé d'accès ne se présente pas dans la fenêtre ----------
  console.log("\n— connexion par le navigateur");
  // Le navigateur de l'essai : des demandes faites au serveur avec sa propre session, comme le ferait Safari.
  const browser = { cookie: "" };
  const post = async (pathname, json, cookie = browser.cookie) => {
    const reply = await fetch(`${remote}/api${pathname}`, { method: "POST", headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(json) });
    return { status: reply.status, body: await reply.json().catch(() => ({})), cookie: (reply.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).find((c) => c.startsWith("pecule_session=")) ?? "" };
  };
  const sha256 = (text) => new Uint8Array(createHash("sha256").update(text).digest());
  /** Une demande dont l'essai tient la preuve : pour éprouver le serveur sans passer par la fenêtre. */
  const ownRequest = () => {
    const verifier = random();
    return { verifier, challenge: base64Url(sha256(verifier)) };
  };
  await r.jsAsync(`return (await fetch("/api/auth/logout", { method: "POST" })).status`);
  await go("/connexion", "Se connecter avec le navigateur");
  const offered = await r.text();
  check(offered.includes("la connexion passe par ton navigateur") && !offered.includes("ton navigateur si") && offered.includes("Se connecter avec un mot de passe"), "l'écran de connexion de la fenêtre propose le navigateur d'abord, le mot de passe au choix — sans rien affirmer de ce que ce navigateur sait présenter", offered.replace(/\n+/g, " | ").slice(0, 300));
  // « Se connecter avec mon téléphone » montre un QR code qui porte l'adresse du serveur. Celui de l'essai est joint
  // par la boucle locale, qu'aucun téléphone ne joint : l'écran ne le propose pas.
  check(!offered.includes("Se connecter avec mon téléphone"), "devant un serveur que seul cet ordinateur joint, l'écran de connexion ne propose pas le QR code du téléphone");
  await capture("connexion");
  /** Touche « Se connecter avec le navigateur » et rend la demande que la fenêtre fait ouvrir dans le navigateur. */
  const askBrowser = async () => {
    const before = (await r.journal("dehors")).length;
    await press("Se connecter avec le navigateur", async () => (await r.journal("dehors")).length > before, "la fenêtre n'ouvre pas le navigateur");
    const opened = new URL((await r.journal("dehors")).at(-1).dehors);
    await r.waitText("Le navigateur doit afficher ce code");
    return { opened, challenge: opened.searchParams.get("defi") ?? "", state: opened.searchParams.get("etat") ?? "", shown: await r.js(`document.querySelector("[data-code-court]")?.textContent ?? ""`) };
  };
  // Le navigateur ne sait pas toujours présenter la clé d'accès de la personne (Firefox sous Linux ne lit qu'une clé
  // de sécurité) : c'est devant cette attente qu'elle revient, et le mot de passe y reste à portée — le choisir
  // renonce à la demande en cours, et l'on revient au navigateur par le même lien.
  await askBrowser();
  check((await r.text()).includes("Se connecter avec un mot de passe"), "pendant qu'elle attend le navigateur, la fenêtre propose toujours le mot de passe");
  await press("Se connecter avec un mot de passe", async () => await r.js(`!!document.querySelector('input[type="password"]')`), "le formulaire du mot de passe ne s'ouvre pas depuis l'attente");
  check(!(await r.text()).includes("Le navigateur doit afficher ce code"), "le mot de passe choisi, la fenêtre n'attend plus le navigateur");
  await press("Se connecter avec le navigateur", async () => (await r.text()).includes("la connexion passe par ton navigateur"), "la fenêtre ne revient pas à la connexion par le navigateur");
  const first = await askBrowser();
  check(first.opened.origin === remote && first.opened.pathname === "/ouvrir-appli" && /^[A-Za-z0-9_-]{43}$/.test(first.challenge) && /^[A-Za-z0-9_-]{43}$/.test(first.state), "la fenêtre ouvre le navigateur sur la page d'accord du serveur reconnu, avec le défi et le numéro de sa demande — pas la preuve", first.opened.href);
  check(first.shown === shownCode(sha256(shownCodeInput(first.challenge))) && /^[A-Z2-9]{3}-[A-Z2-9]{3}$/.test(first.shown), "la fenêtre montre le code court de sa demande, que la page d'accord montrera aussi", first.shown);
  await capture("connexion-attente");
  // Le navigateur que la fenêtre ouvre est celui du système, pas toujours celui qui sait présenter la clé d'accès
  // de la personne : « Copier le lien » donne l'adresse de la demande, à ouvrir dans un autre. Le presse-papiers de la
  // machine n'est pas touché : l'essai retient ce que la page lui aurait écrit.
  const outings = (await r.journal("dehors")).length;
  await r.js(`(navigator.clipboard.writeText = (texte) => ((window.__copie = texte), Promise.resolve()), 1)`);
  await press("Copier le lien", async () => (await r.js(`window.__copie ?? ""`)) !== "", "« Copier le lien » ne copie rien pendant que la fenêtre attend le navigateur");
  const copied = await r.js(`window.__copie ?? ""`);
  check(copied === first.opened.href, "pendant qu'elle attend, « Copier le lien » donne l'adresse même que la fenêtre a fait ouvrir : la demande, à ouvrir dans un autre navigateur", String(copied).slice(0, 80));
  check((await r.journal("dehors")).length === outings && (await r.text()).includes("Le navigateur doit afficher ce code") && (await r.js(`document.querySelector("[data-code-court]")?.textContent ?? ""`)) === first.shown, "… sans rouvrir le navigateur ni changer de demande");
  // Le serveur ne crée un code que pour un membre connecté dans son navigateur.
  const anonymous = await post("/auth/window/code", { challenge: first.challenge }, "");
  check(anonymous.status === 401, "sans session dans le navigateur, le serveur ne crée aucun code", JSON.stringify(anonymous));
  const signedIn = await post("/auth/password/login", { name: "Alex", password: PASSWORD }, "");
  browser.cookie = signedIn.cookie;
  check(signedIn.status === 200 && !!browser.cookie, "le navigateur de l'essai se connecte au serveur", JSON.stringify(signedIn.body));
  check((await post("/auth/window/code", { challenge: "pas un défi" })).status === 400, "un défi qui n'en est pas un est refusé");
  // Ce qui arrive par le schéma de l'appli sans être le retour de sa demande ne touche pas la page.
  const strangers = (await r.journal("retour-rendu")).length;
  await r.ask({ ouvrir: returnLink(random(), random()) });
  await r.ask({ ouvrir: `pecule://connexion?code=${random()}%27%3Balert(1)&etat=${first.state}` });
  await r.ask({ ouvrir: `https://exemple.invalid/connexion?code=${random()}&etat=${first.state}` });
  await sleep(600);
  check((await r.journal("retour-rendu")).length === strangers && (await r.text()).includes("Le navigateur doit afficher ce code"), "une adresse au schéma de l'appli qui n'est pas le retour de sa demande ne touche pas la page");
  // Le bon numéro de demande, mais un code que le serveur n'a jamais donné : la page l'essaie, le serveur le refuse.
  await r.ask({ ouvrir: returnLink(random(), first.state) });
  await r.waitText("Cette connexion n'est plus valable");
  check((await r.jsAsync(`return (await fetch("/api/auth/me")).json()`)).user === null, "un code inconnu du serveur n'ouvre rien, et l'écran le dit");
  // Le navigateur ne rend pas toujours la main à l'appli — une autre appli a pris le schéma, un navigateur ne le suit
  // pas. Sa page montre alors un code à taper, et la fenêtre qui attend a un champ pour lui. Rien n'y passe par la
  // coque : c'est la page qui l'échange, avec la preuve qu'elle garde.
  const byHand = await askBrowser();
  const handed = await post("/auth/window/code", { challenge: byHand.challenge });
  check(handed.status === 200 && /^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(handed.body.typed ?? ""), "avec le code de retour, le serveur donne à la page du navigateur un code à taper, de huit signes", JSON.stringify(Object.keys(handed.body)));
  check((await r.text()).includes("Rien ne revient du navigateur ?"), "pendant qu'elle attend, la fenêtre a un champ pour le code que montre la page du navigateur");
  const returned = (await r.journal("retour-rendu")).length;
  check(await r.fill("ABCD-2345", String(handed.body.typed).replace(/.$/, (sign) => (sign === "A" ? "B" : "A"))), "le code se saisit dans la fenêtre qui attend");
  await press("Entrer", async () => (await r.text()).includes("Ce n'est pas ce code"), "un code faux n'est pas dit faux");
  check((await r.jsAsync(`return (await fetch("/api/auth/me")).json()`)).user === null && (await r.text()).includes("Il te reste 4 essais"), "un code faux n'ouvre rien, et l'écran dit combien d'essais il reste");
  await r.fill("ABCD-2345", handed.body.typed);
  await press("Entrer", async () => (await r.jsAsync(`return (await fetch("/api/auth/me")).json()`, "main", 8_000)).user?.name === "Alex", "le code tapé n'ouvre pas la session de la fenêtre");
  check((await r.journal("retour-rendu")).length === returned, "le code tapé fait entrer le membre qui a donné son accord, sans rien demander à la coque");
  await until(async () => !((await r.mainPath()) ?? "").startsWith("/connexion"), 30_000, "la fenêtre reste sur l'écran de connexion");
  await r.jsAsync(`return (await fetch("/api/auth/logout", { method: "POST" })).status`);
  await go("/connexion", "Se connecter avec le navigateur");
  // Le parcours entier : la fenêtre demande, le membre accepte dans son navigateur, l'appli reçoit le code.
  const second = await askBrowser();
  check(second.challenge !== first.challenge && second.state !== first.state && second.shown !== first.shown, "chaque demande tire sa preuve, son numéro et son code court");
  const granted = await post("/auth/window/code", { challenge: second.challenge });
  check(granted.status === 200 && /^[A-Za-z0-9_-]{43}$/.test(granted.body.code ?? ""), "le membre connecté dans son navigateur fait créer un code pour la demande de sa fenêtre", JSON.stringify(granted).slice(0, 160));
  // Le code seul ne vaut rien : sans la preuve que garde la page, un autre programme n'en fait rien — et il est perdu.
  const stolen = await post("/auth/window/code", { challenge: second.challenge });
  check((await post("/auth/window/session", { code: stolen.body.code, verifier: random() }, "")).status === 401, "un code présenté sans la preuve de la fenêtre est refusé");
  // Le retour : par la recette, ou — « --par-le-systeme » — par macOS, qui remet l'adresse à l'appli qui a déclaré le schéma.
  // Sous Windows et sous Linux, le système la remet en lançant l'appli une seconde fois, l'adresse en argument : ce
  // second programme la passe à la fenêtre ouverte, qui garde la demande, et s'arrête (bureau/src-tauri/src/instance.rs).
  if (bySystem) check(spawnSync("/usr/bin/open", [returnLink(granted.body.code, second.state)]).status === 0, "macOS connaît une appli pour le schéma « pecule:// »");
  else if (WINDOWS || LINUX) check((await again(binary, ["--donnees", data, returnLink(granted.body.code, second.state)], shellEnv())) === 0, "lancée une seconde fois avec l'adresse de retour, l'appli la remet à la fenêtre ouverte et s'arrête");
  else await r.ask({ ouvrir: returnLink(granted.body.code, second.state) });
  const entered = await until(async () => {
    const me = await r.jsAsync(`return (await fetch("/api/auth/me")).json()`, "main", 8_000);
    return me.user?.name === "Alex" ? me : null;
  }, 40_000, "le retour du navigateur n'ouvre pas la session de la fenêtre");
  check(entered.shell === true && (await r.journal("retour-rendu")).length === strangers + 2, "le retour du navigateur ouvre la session de la fenêtre, pour le membre qui a donné son accord", JSON.stringify(entered).slice(0, 160));
  await until(async () => !((await r.mainPath()) ?? "").startsWith("/connexion"), 30_000, "la fenêtre reste sur l'écran de connexion");
  check((await post("/auth/window/session", { code: granted.body.code, verifier: random() }, "")).status === 401, "un code ne sert qu'une fois");
  // Ce que le serveur refuse, éprouvé avec une demande dont l'essai tient la preuve.
  const own = ownRequest();
  const good = await post("/auth/window/code", { challenge: own.challenge });
  const exchanged = await post("/auth/window/session", { code: good.body.code, verifier: own.verifier }, "");
  check(exchanged.status === 200 && !!exchanged.cookie && exchanged.cookie !== browser.cookie, "avec la preuve, le code s'échange contre une session à part de celle du navigateur", JSON.stringify(exchanged).slice(0, 120));
  check((await post("/auth/window/session", { code: good.body.code, verifier: own.verifier }, "")).status === 401, "… et pas une seconde fois, même avec la preuve");
  const burned = ownRequest();
  const toBurn = await post("/auth/window/code", { challenge: burned.challenge });
  await post("/auth/window/session", { code: toBurn.body.code, verifier: random() }, "");
  check((await post("/auth/window/session", { code: toBurn.body.code, verifier: burned.verifier }, "")).status === 401, "un code essayé avec une mauvaise preuve est perdu : la bonne ne le rattrape pas");
  const closed = ownRequest();
  const orphan = await post("/auth/window/code", { challenge: closed.challenge });
  await post("/auth/logout", {});
  check((await post("/auth/window/session", { code: orphan.body.code, verifier: closed.verifier }, "")).status === 401, "la session du navigateur fermée, le code qu'elle avait fait créer ne vaut plus rien");
  const elsewhere = await fetch(`${remote}/api/auth/window/session`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://exemple.invalid" }, body: JSON.stringify({ code: random(), verifier: random() }) });
  check(elsewhere.status === 403, "une page d'un autre site ne peut pas demander l'échange");
  // Le serveur compte les demandes d'identification d'une même adresse — soixante par quart d'heure, vingt pour ce
  // qui essaie un secret —, et la fenêtre comme le navigateur de l'essai n'en ont qu'une. Les lectures que fait
  // chaque page en s'ouvrant n'y comptent pas : comptées, cet essai finissait à trois ou quatre demandes du plafond,
  // et une étape de plus fermait l'identification avant sa fin. Une dernière demande, refusée, rend ce qui reste aux
  // deux compteurs, dans l'ordre où elle les passe.
  const spent = await fetch(`${remote}/api/auth/window/session`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: random(), verifier: random() }) });
  const [leftAll, leftSecrets] = [...(spent.headers.get("ratelimit") ?? "").matchAll(/r=(\d+)/g)].map((found) => Number(found[1]));
  check(spent.status === 401 && leftAll >= 15 && leftSecrets >= 3, `tout ce parcours tient, avec de la marge, dans ce que le serveur accepte d'une même adresse en un quart d'heure (il lui reste ${leftAll} demandes sur soixante, ${leftSecrets} essais d'un secret sur vingt)`, `état ${spent.status}`);

  // ---------- 5. À la réouverture : le même Pécule, sans rien redemander ----------
  console.log("\n— réouverture");
  // L'écran où l'on quitte est gardé pour ce serveur : la fenêtre s'y rouvrira, sans passer par l'accueil.
  const LEFT = "/echeancier";
  await go(LEFT, "Échéancier");
  await quit();
  const leftAt = await kept((k) => k.ecran?.chemin === LEFT);
  check(leftAt.ecran?.chemin === LEFT && leftAt.ecran?.ou === `${remote}/` && leftAt.lieu === "en-ligne", "en quittant, la fenêtre garde l'écran où elle était, pour ce serveur", JSON.stringify(leftAt));
  await launch();
  await until(async () => (await r.journal("reconnu")).length > 0, 40_000, "le serveur n'est pas retrouvé à la réouverture");
  const reopened = await until(() => r.jsAsync(`return (await fetch("/api/auth/me")).json()`, "main", 8_000), 40_000, "la page ne répond pas");
  check(reopened.user?.name === "Alex" && (await windowTitle()) === `Pécule — 127.0.0.1:${PORT}` && (await r.state()).zoom === 0.75, "à la réouverture : le même serveur, la session, la taille choisie — sans rien redemander", JSON.stringify(reopened).slice(0, 120));
  const sameScreen = await until(async () => (await r.mainPath()) === LEFT && (await r.text()).includes("Échéancier"), 30_000, "la fenêtre ne se rouvre pas sur l'écran quitté").catch((e) => e);
  check(sameScreen === true && (await r.journal("ecran-rendu")).at(-1)?.["ecran-rendu"] === LEFT, "… et la fenêtre se rouvre sur l'écran où on l'avait quittée", JSON.stringify({ page: await r.mainPath().catch(() => "?"), rendu: (await r.journal("ecran-rendu")).at(-1) ?? null }));

  // ---------- 6. « Changer de Pécule… » : la question revient, rien n'est effacé ----------
  console.log("\n— changer de Pécule");
  // « Changer de Pécule… » ouvre l'écran du lieu, sans fenêtre de question : la fenêtre reste reliée au serveur
  // tant qu'un autre Pécule n'est pas choisi, et le schéma dit où elle est reliée.
  const drawn = () => r.js(`({ ici: document.getElementById("lieu-ici").dataset.etat, ligne: document.getElementById("lieu-ligne").dataset.etat, legende: document.getElementById("legende").textContent, serveur: document.getElementById("schema-ligne").textContent })`);
  const asking = (await r.journal("dialogue")).length;
  await r.ask({ menu: "changer" });
  const online = await question();
  await r.waitText("Y rester");
  const still = await kept((k) => k.lieu === "en-ligne" && k.zoom === 0.75);
  check(online.courant === "en-ligne" && still.lieu === "en-ligne" && still.zoom === 0.75 && (await r.journal("dialogue")).length === asking, "« Changer de Pécule… » ouvre l'écran du lieu sans rien quitter : le serveur reste retenu", JSON.stringify({ courant: online.courant, garde: still.lieu }));
  const linked = await drawn();
  check(linked.ligne === "actuel" && linked.ici === "repos" && linked.serveur === `127.0.0.1:${PORT}` && linked.legende.includes(`l'appli est la fenêtre de 127.0.0.1:${PORT}`), "en ligne, le schéma montre l'appli reliée à ce serveur, nommé", JSON.stringify(linked));
  await r.js(`(document.getElementById("carte-ici").dispatchEvent(new Event("mouseenter")), 1)`);
  const preview = await drawn();
  check(preview.ici === "projet" && preview.ligne === "pause" && preview.legende.includes("crée un Pécule neuf") && preview.legende.includes("ne change pas"), "désigner cet ordinateur montre ce que ce serait, et dit que le serveur ne change pas", JSON.stringify(preview));
  await capture("changer-en-ligne");
  await r.js(`(document.getElementById("carte-ici").dispatchEvent(new Event("mouseleave")), 1)`);
  // « Y rester » : retour au serveur, toujours connecté.
  await press("Y rester", async () => ((await r.state()).fenetres.find((f) => f.label === "main")?.url ?? "").startsWith(remote), "« Y rester » ne ramène pas au serveur");
  const stayed = await until(() => r.jsAsync(`return (await fetch("/api/auth/me")).json()`, "main", 8_000), 40_000, "la page ne répond pas");
  check(stayed.user?.name === "Alex" && (await windowTitle()) === `Pécule — 127.0.0.1:${PORT}`, "« Y rester » ramène au serveur, la session est toujours là", JSON.stringify(stayed).slice(0, 120));
  await r.ask({ menu: "changer" });
  await question();
  // Un serveur qui ne répond pas : la question revient avec la raison, au bout du délai.
  await choose("http://127.0.0.1:9");
  const down = await until(async () => (await question()).erreur, 60_000, "un serveur injoignable n'est pas dit");
  check(down.includes("ne répond pas") && (await question()).courant === null, "un serveur qui ne répond pas est dit, et la question revient — la fenêtre n'est plus reliée à rien", down);
  // « Sur cet ordinateur », après avoir été en ligne : un Pécule se crée ici, dans le même dossier.
  await press("Créer mon Pécule ici", async () => !(await r.state()).statut.choix, "« Créer mon Pécule ici » ne se touche pas");
  check(true, "« Créer mon Pécule ici » se touche");
  await until(async () => (await r.state()).origine, 180_000, "le Pécule de cet ordinateur ne démarre pas");
  await r.waitText("Bienvenue dans Pécule");
  check((await windowTitle()) === "Pécule — sur cet ordinateur" && (await kept((k) => k.lieu === "local")).lieu === "local" && existsSync(path.join(data, "reglages", "pecule.env")), "un Pécule se crée sur cet ordinateur, dans le dossier où la fenêtre gardait son choix", await windowTitle());
  const local = await r.jsAsync(`return (await fetch("/api/auth/access")).json()`);
  check(local.desktop === true, "… et c'est bien l'appli de bureau qui répond", JSON.stringify(local));
  const noKey = await r.jsAsync(`return (await fetch("/api/auth/window/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: "${"a".repeat(43)}", verifier: "${"b".repeat(43)}" }) })).status`);
  check(noKey === 401, "le Pécule de cet ordinateur n'a pas de connexion par le navigateur");
  // Retour en ligne : le Pécule de cet ordinateur s'arrête, ses données restent.
  await r.ask({ menu: "changer" });
  const here = await question();
  await r.waitText("Y rester");
  check(here.courant === "ici" && existsSync(path.join(data, "bureau.json")) && (await drawn()).ici === "actuel", "depuis le Pécule de cet ordinateur, l'écran du lieu le dit ouvert — et il tourne toujours");
  const known = (await r.journal("reconnu")).length;
  await choose(remote);
  await until(async () => (await r.journal("reconnu")).length > known, 60_000, "le retour sur le serveur n'aboutit pas");
  // Le Pécule de cet ordinateur s'est mis en pause : arrêté proprement, ses données toujours là.
  check(!existsSync(path.join(data, "bureau.json")) && existsSync(path.join(data, "reglages", "pecule.env")) && existsSync(path.join(data, "base")) && (await kept((k) => k.lieu === "en-ligne")).lieu === "en-ligne", "en passant en ligne, le Pécule de cet ordinateur s'arrête et garde tout");
  const back = await until(() => r.jsAsync(`return (await fetch("/api/auth/me")).json()`, "main", 8_000), 40_000, "la page ne répond pas");
  check(back.user?.name === "Alex" && back.desktop !== true, "de retour en ligne, la session du serveur est toujours là", JSON.stringify(back).slice(0, 120));
  await quit();
} catch (e) {
  failures++;
  console.error(`✗ ${e instanceof Error ? e.message.split("\n")[0] : e}`);
  const seen = await r.state().catch(() => null);
  if (seen) console.error(`  fenêtres : ${JSON.stringify(seen.fenetres.map((f) => `${f.label} ${f.url}`))} · statut : ${JSON.stringify(seen.statut?.titre)} · journal : ${JSON.stringify(seen.journal.slice(-6))}`);
  console.error(`  écran : ${(await r.text().catch(() => "")).replace(/\n+/g, " | ").slice(0, 300)}`);
  await capture("echec");
} finally {
  if (shell && shell.exitCode === null) await quit();
  if (shell && shell.exitCode === null) shell.kill("SIGKILL");
  // L'appli de l'essai ne reste pas, pour le système, celle qui répond au schéma « pecule:// ».
  forgetApp(path.resolve(asked));
  await base?.end().catch(() => undefined);
  server?.kill("SIGTERM");
  other?.close();
  sup.stdin.end();
  await Promise.race([supExit, sleep(90_000)]);
  if (argv.includes("--garder")) console.log(`\nDossier gardé : ${work}`);
  else rmSync(work, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}
console.log(failures ? `\n${failures} contrôle(s) en échec` : "\nTout est bon.");
process.exit(failures ? 1 : 0);
