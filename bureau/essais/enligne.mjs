#!/usr/bin/env node
// Essai de l'appli de bureau ouverte sur un Pécule en ligne, dans sa vraie fenêtre : au premier lancement, la personne
// choisit « Mon Pécule en ligne » et donne l'adresse de son serveur ; l'appli n'en est alors que la fenêtre — elle ne
// lance ni base ni serveur, et ne garde ici que son choix. « Changer de Pécule… » repose la question, sans rien effacer.
//
// Le « serveur en ligne » de l'essai est un Pécule ordinaire (pas une appli de bureau), lancé sur cette machine :
// sa base est celle d'un superviseur à part, son serveur est `dist/server.mjs` tel qu'un hébergeur le lance.
//
//   node bureau/essais/enligne.mjs --appli <binaire de la coque ou Pécule.app> --mysql <dossier de MySQL> [--captures <dossier>]
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { recette, sleep, until } from "./lib/coque.mjs";
import { desktopDatabaseUrls } from "../../src/lib/desktop.ts";
import { parseSettings } from "../../src/lib/settings-file.ts";

const argv = process.argv.slice(2);
const value = (name) => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1] : undefined);
if (argv.includes("--help") || !value("appli") || !(value("mysql") ?? process.env.PECULE_MYSQL)) {
  console.log("node bureau/essais/enligne.mjs --appli <binaire de la coque ou Pécule.app> --mysql <dossier de MySQL> [--captures <dossier>]");
  process.exit(argv.includes("--help") ? 0 : 1);
}
const asked = value("appli");
const binary = asked.endsWith(".app") ? path.join(asked, "Contents", "MacOS", "pecule") : path.resolve(asked);
const bundled = asked.endsWith(".app");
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
const r = recette(socket);

/** Lance la coque ; rien ne lui dit où est Pécule : c'est la personne qui le dira. */
async function launch() {
  rmSync(socket, { force: true });
  const dev = bundled ? {} : { PECULE_COQUE_NODE: process.execPath, PECULE_COQUE_MYSQL: mysql, PECULE_COQUE_PECULE: root };
  // Les mots de la coque suivent la langue du système : l'essai les lit en français, où qu'il soit joué.
  shell = spawn(binary, ["--recette", socket, "--donnees", data], { env: { ...process.env, PECULE_COQUE_LANGUE: "fr", ...dev }, stdio: "ignore" });
  shell.exited = new Promise((resolve) => shell.once("exit", (code) => resolve(code)));
  await until(() => existsSync(socket), 20_000, "la coque n'a pas ouvert son socket de recette");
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
const kept = () => JSON.parse(readFileSync(path.join(data, "fenetre.json"), "utf8"));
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
  const lock = JSON.parse(readFileSync(path.join(remoteData, "bureau.json"), "utf8"));
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: "production", PORT: String(PORT), LISTEN_HOST: "127.0.0.1", APP_URL: remote, TRUST_PROXY: "0", BACKUP_DIR: path.join(remoteData, "sauvegardes"), DOTENV_CONFIG_PATH: "/dev/null" };
  for (const name of ["API_TOKEN", "SETUP_CODE", "SYNC_TOKEN", "SECRET_KEY"]) env[name] = settings[name];
  // Le socket de la base, tel que le superviseur l'a choisi (un chemin trop long le fait ranger ailleurs).
  const dbSocket = /--socket=(\S+)/.exec(spawnSync("ps", ["-o", "command=", "-p", String(lock.mysql)], { encoding: "utf8" }).stdout)?.[1] ?? path.join(remoteData, "base.sock");
  Object.assign(env, desktopDatabaseUrls(dbSocket, { DB_PASSWORD: settings.DB_PASSWORD, DEMO_DB_PASSWORD: settings.DEMO_DB_PASSWORD }));
  const said = [];
  server = spawn(process.execPath, [path.join(root, "dist", "server.mjs")], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
  for (const stream of [server.stdout, server.stderr]) stream.on("data", (chunk) => said.push(String(chunk)));
  await until(async () => (await fetch(`${remote}/api/health`).then((x) => x.json()).catch(() => null))?.phase === "pret", 90_000, "le serveur d'essai ne répond pas").catch((e) => {
    console.error(`  le serveur d'essai a dit : ${said.join("").split("\n").filter(Boolean).slice(-6).join(" | ").slice(0, 700)}`);
    throw e;
  });
  const facts = await (await fetch(`${remote}/api/auth/access`)).json();
  check(facts.desktop === undefined && facts.shell === undefined, "le serveur d'essai est un Pécule ordinaire : ni appli de bureau, ni fenêtre, pour un navigateur", JSON.stringify(facts));
  // Un autre site, qui n'est pas un Pécule.
  other = http.createServer((_req, res) => res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end("<!doctype html><title>Autre site</title><p>Un site qui n'est pas un Pécule.</p>"));
  await new Promise((resolve) => other.listen(0, "127.0.0.1", resolve));

  // ---------- 1. Premier lancement : « Mon Pécule en ligne » ----------
  console.log("\n— premier lancement, en ligne");
  await launch();
  await question();
  await capture("question");
  await choose(`http://127.0.0.1:${other.address().port}`);
  const notOne = await until(async () => (await question()).erreur, 40_000, "un site qui n'est pas un Pécule n'est pas refusé");
  check(notOne.includes("ce n'est pas un Pécule"), "une adresse qui répond sans être un Pécule est refusée, et la question revient", notOne);
  check(!existsSync(path.join(data, "fenetre.json")) || kept().lieu === undefined, "rien n'est gardé d'un serveur refusé");
  await choose(remote);
  await until(async () => (await r.journal("reconnu")).length > 0, 40_000, "le serveur n'est pas reconnu pour un Pécule");
  check((await r.state()).origine.replace(/\/$/, "") === remote && (await windowTitle()) === `Pécule — 127.0.0.1:${PORT}`, "la fenêtre s'ouvre sur le serveur donné, et son titre dit où sont les données", await windowTitle());
  check(kept().lieu === "en-ligne" && kept().serveur === `${remote}/`, "le choix est gardé", JSON.stringify(kept()));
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
  await press("Enregistrer mon mot de passe", pathIs((p) => p.startsWith("/bienvenue")), "la présentation de bienvenue ne s'ouvre pas");
  await r.waitText("Bienvenue, Alex.");
  await press(["Passer", "Fermer"], pathIs((p) => !p.startsWith("/bienvenue")), "la présentation ne se ferme pas");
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
  check(kept().zoom === 0.75 && kept().lieu === "en-ligne", "la taille est gardée sur cet ordinateur, à côté du choix");
  const text = await r.text();
  check(text.includes("Icône dans le Dock"), "l'icône du Dock se choisit");
  await go("/reglages/notifications", "Activer sur cet ordinateur");
  await r.ask({ notifications: "a-demander" });
  await r.ask({ dialogues: true });
  await press("Activer sur cet ordinateur", async () => (await r.text()).includes("Désactiver sur cet ordinateur"), "les notifications ne s'activent pas");
  const before = (await r.journal("notification")).length;
  await press("Essai", async () => (await r.journal("notification")).length > before, "la notification d'essai n'arrive pas depuis le serveur");
  const got = (await r.journal("notification"))[before];
  check(got.notification.titre === "Pécule", "les notifications du serveur arrivent à l'appli", JSON.stringify(got));
  await capture("reglages");

  // ---------- 4. À la réouverture : le même Pécule, sans rien redemander ----------
  console.log("\n— réouverture");
  await quit();
  await launch();
  await until(async () => (await r.journal("reconnu")).length > 0, 40_000, "le serveur n'est pas retrouvé à la réouverture");
  const again = await until(() => r.jsAsync(`return (await fetch("/api/auth/me")).json()`, "main", 8_000), 40_000, "la page ne répond pas");
  check(again.user?.name === "Alex" && (await windowTitle()) === `Pécule — 127.0.0.1:${PORT}` && (await r.state()).zoom === 0.75, "à la réouverture : le même serveur, la session, la taille choisie — sans rien redemander", JSON.stringify(again).slice(0, 120));

  // ---------- 5. « Changer de Pécule… » : la question revient, rien n'est effacé ----------
  console.log("\n— changer de Pécule");
  await r.ask({ dialogues: true });
  await r.ask({ menu: "changer" });
  await question();
  check(kept().lieu === undefined && kept().zoom === 0.75, "« Changer de Pécule… » repose la question, et ne garde plus de serveur");
  // Un serveur qui ne répond pas : la question revient avec la raison, au bout du délai.
  await choose("http://127.0.0.1:9");
  const down = await until(async () => (await question()).erreur, 60_000, "un serveur injoignable n'est pas dit");
  check(down.includes("ne répond pas"), "un serveur qui ne répond pas est dit, et la question revient", down);
  // « Sur cet ordinateur », après avoir été en ligne : un Pécule se crée ici, dans le même dossier.
  await press("Créer mon Pécule ici", async () => !(await r.state()).statut.choix, "« Créer mon Pécule ici » ne se touche pas");
  check(true, "« Créer mon Pécule ici » se touche");
  await until(async () => (await r.state()).origine, 180_000, "le Pécule de cet ordinateur ne démarre pas");
  await r.waitText("Bienvenue dans Pécule");
  check((await windowTitle()) === "Pécule — sur cet ordinateur" && kept().lieu === "local" && existsSync(path.join(data, "reglages", "pecule.env")), "un Pécule se crée sur cet ordinateur, dans le dossier où la fenêtre gardait son choix", await windowTitle());
  const local = await r.jsAsync(`return (await fetch("/api/auth/access")).json()`);
  check(local.desktop === true, "… et c'est bien l'appli de bureau qui répond", JSON.stringify(local));
  // Retour en ligne : le Pécule de cet ordinateur s'arrête, ses données restent.
  await r.ask({ menu: "changer" });
  await question();
  check((await question()).ici.bouton === "Reprendre le Pécule de cet ordinateur", "la question propose de reprendre le Pécule de cet ordinateur : rien n'a été effacé");
  await until(() => !existsSync(path.join(data, "bureau.json")), 60_000, "le Pécule de cet ordinateur ne s'arrête pas");
  check(existsSync(path.join(data, "reglages", "pecule.env")) && existsSync(path.join(data, "base")), "le Pécule de cet ordinateur est arrêté, ses données sont toujours là");
  const known = (await r.journal("reconnu")).length;
  await choose(remote);
  await until(async () => (await r.journal("reconnu")).length > known, 40_000, "le retour sur le serveur n'aboutit pas");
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
  server?.kill("SIGTERM");
  other?.close();
  sup.stdin.end();
  await Promise.race([supExit, sleep(90_000)]);
  if (argv.includes("--garder")) console.log(`\nDossier gardé : ${work}`);
  else rmSync(work, { recursive: true, force: true });
}
console.log(failures ? `\n${failures} contrôle(s) en échec` : "\nTout est bon.");
process.exit(failures ? 1 : 0);
