#!/usr/bin/env node
// La recette de l'appli de bureau, jouée dans sa vraie fenêtre (la WKWebView du Mac, WebView2 sous Windows, WebKitGTK
// sous Linux) et sans personne devant l'écran.
// La coque est lancée avec « --recette <socket> » : ce script lui envoie ses demandes (JavaScript à exécuter dans la
// page, élément de menu à jouer, état des fenêtres) et contrôle ce qui se passe. Dans ce mode, la coque garde ses
// données web à part, ne dérange pas une appli déjà ouverte, et n'ouvre rien hors d'elle (elle le note).
//
//   node bureau/essais/fenetre.mjs --appli <Pécule.app ou binaire>            l'appli fabriquée, telle qu'elle est livrée
//   node bureau/essais/fenetre.mjs --appli bureau/src-tauri/target/debug/pecule --mysql <dossier de MySQL>
//                                                                             la coque en développement, sur ce dépôt
//   node bureau/essais/fenetre.mjs --appli <binaire de la coque> --ressources bureau/src-tauri/ressources
//                                                                             la coque compilée, sur les pièces préparées
//                                                                             (node bureau/fabriquer.mjs --preparer)
//
// Options : --captures <dossier> (une image de la fenêtre à chaque étape), --garder (laisse le dossier de données),
// --sortie <fichier> (ce que la coque écrit sur ses sorties y est gardé),
// --ouverture-reelle (machine jetable seulement : l'appli fabriquée s'inscrit pour de bon à l'ouverture de session, puis s'en retire),
// --panneau-reel (machine jetable seulement : le choix de fichiers du système s'ouvre pour de bon, la coque le referme),
// --dialogue-reel (sous Linux, machine jetable seulement : les dialogues de GTK s'ouvrent pour de bon — impression,
// choix de fichiers —, la coque les referme ; un glisser y prend la souris de la session, le temps du geste ; ce
// que la fenêtre ouvre hors d'elle part pour de bon, vers une appli que l'essai pose pour ce lancement seul ; et
// l'essai y tient sur le bus de la session le service de notifications et l'hôte d'icônes d'un bureau),
// --micro (sous Linux, machine jetable seulement : l'essai y lance un serveur de son et y pose un micro qui ne mène
// nulle part ; le mode vocal de l'assistant s'y joue pour de vrai),
// --clavier-francais (sous Linux : le bureau de l'essai a reçu un clavier français — lib/wayland.sh, COMPOSITEUR=kwin
// CLAVIER=fr — ; l'essai exige que la coque le lise, et ne juge pas « Alt » et la lettre d'un menu, que ce
// compositeur sans écran ne rend pas : les passages sans cette option les jugent),
// --sans-acceleration (sous Linux : le moteur de la fenêtre est lancé sans accélération graphique, l'état où le met
// le pilote propriétaire d'une carte NVIDIA, qu'aucune machine d'essai ne porte ; l'essai exige qu'il s'en passe,
// et que l'appli tienne là où un fondu entre deux écrans l'arrêtait),
// --seulement <nom>[,<nom>…] (ces scénarios seulement : presque tous demandent « ouverture » et « premier usage »),
// --clavier (sous Windows, sur une machine où personne ne travaille : la fenêtre vient devant, les touches de
// l'essai sont frappées pour de vrai, sa souris clique et dépose un fichier, comme sur la machine des contrôles
// automatiques ; avec --captures, des images de l'écran entier s'ajoutent à celles de la page),
// --sans-pouce (avec --clavier, sur une machine où un outil de la souris donne un autre geste à ses boutons du
// pouce : ils n'y sont pas cliqués — le clic irait à cet outil, pas à Pécule).
import { spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { again, forgetApp, keptWhen, reach, socketOpen, SPY, SPY_READ } from "./lib/coque.mjs";
import { desktopSays, iconHost, LINUX, notificationService, screenShot, UPDATE_SEARCHED, virtualMic, windowIcon, WINDOWS } from "./lib/systeme.mjs";

const argv = process.argv.slice(2);
const value = (name) => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1] : undefined);
const root = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const asked = value("appli");
if (!asked) {
  console.error("✗ --appli <Pécule.app ou binaire de la coque>");
  process.exit(1);
}
/** Le binaire de la coque : celui d'un « .app », ou celui qu'on donne. */
const binary = asked.endsWith(".app") ? path.join(asked, "Contents", "MacOS", "pecule") : path.resolve(asked);
if (!existsSync(binary)) {
  console.error(`✗ ${binary} est introuvable.`);
  process.exit(1);
}
const bundled = asked.endsWith(".app") || asked.endsWith(".AppImage");
/** Les pièces préparées pour l'appli (Node, MySQL, Pécule) : la coque compilée tourne alors sur ce qu'elle embarquera. */
const prepared = value("ressources") ? path.resolve(value("ressources")) : null;
const mysql = prepared ? path.join(prepared, "mysql") : (value("mysql") ?? process.env.PECULE_MYSQL);
if (!bundled && !mysql) {
  console.error("✗ hors d'un « .app », la coque a besoin de --mysql <dossier de MySQL>, ou de --ressources <pièces préparées>.");
  process.exit(1);
}
// Chemin résolu : le dossier temporaire du Mac passe par un lien, que l\'appli et sa mise à jour n\'aiment pas.
const work = realpathSync(mkdtempSync(path.join(os.tmpdir(), "pecule-recette-")));
const data = path.join(work, "donnees");
/** Ce que la fenêtre garde sur cet ordinateur, une fois qu'il dit ce qu'on attend (la coque l'écrit juste après le geste). */
const held = (test) => keptWhen(data, test);
const socket = path.join(work, "recette.sock");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shots = value("captures") ? path.resolve(value("captures")) : null;
/** « --sortie <fichier> » : ce que la coque écrit sur ses sorties y est gardé, lancement après lancement — de quoi lire pourquoi elle ne démarre pas. */
const shellLog = value("sortie") ? path.resolve(value("sortie")) : null;
/**
 * « --ouverture-reelle » : l'appli s'inscrit pour de bon à l'ouverture de session auprès du système, puis s'en retire.
 * Seulement sur une machine jetable, et pour l'appli fabriquée : c'est son paquet que le système inscrit. Sans cela,
 * la coque en recette joue le registre du système et n'y touche pas. Sous Linux, ce registre est un fichier du
 * compte : l'appli s'y inscrit pour de bon dans un compte à l'essai, par l'essai de son fichier (`appimage.mjs`).
 */
const REAL_LOGIN = argv.includes("--ouverture-reelle") && bundled && !WINDOWS && !LINUX;
/**
 * « --panneau-reel » : une question de la page va pour de bon jusqu'au panneau de choix de fichiers du système, que
 * la coque referme elle-même. Seulement sur une machine jetable : ailleurs, il s'ouvrirait sur l'écran de quelqu'un.
 * Sans cela, la coque en recette note la question et n'ouvre rien.
 * Sous Windows, c'est la machine à l'essai seul qui le dit (`REAL_KEYS`) : le dialogue s'y referme par « Échap ».
 */
const REAL_PANEL = argv.includes("--panneau-reel") && !WINDOWS;
/**
 * « --dialogue-reel », sous Linux : le dialogue d'impression de GTK s'ouvre pour de bon, deux fois — validé, puis
 * abandonné —, et la coque le referme elle-même. Seulement sur une machine jetable : ailleurs, il s'ouvrirait sur
 * l'écran de quelqu'un, et une impression partirait dans un fichier. Sans cela, « Imprimer… » n'est que noté.
 * C'est aussi ce qui dit, sous Linux, que la machine est à l'essai seul : le choix de fichiers de GTK s'y ouvre
 * pour de bon (comme par « --panneau-reel »), des fichiers sont glissés sur la fenêtre par un vrai glisser de
 * GTK, qui prend la souris de la session le temps du geste (bureau/src-tauri/src/glisser.rs), et ce que la fenêtre
 * ouvre hors d'elle part pour de bon — vers une appli que l'essai pose pour ce lancement seul, jamais vers le
 * navigateur de la machine (scénario « hors de l'appli »).
 */
const REAL_DIALOG = argv.includes("--dialogue-reel") && LINUX;
/**
 * « --micro », sous Linux, sur une machine à l'essai seul : l'essai y lance un serveur de son (PulseAudio) et y pose
 * un micro et une sortie qui ne mènent nulle part (`virtualMic`, lib/systeme.mjs). Le mode vocal de l'assistant s'y
 * joue alors pour de vrai — le micro donné à la page de Pécule, refusé au site d'une banque, une phrase entendue,
 * enregistrée, et les sons de l'appli. Sans lui, rien n'est demandé au micro de personne.
 */
const MIC = argv.includes("--micro") && LINUX;
// « --clavier-francais » : la machine a demandé à son bureau un clavier français pour la fenêtre (le compositeur de KDE
// sans écran, `CLAVIER=fr`, bureau/essais/lib/wayland.sh). L'essai l'exige alors : un passage qui recevrait le clavier
// américain passerait sans rien garder de ce qu'il est là pour garder.
const FRENCH_KEYS = argv.includes("--clavier-francais") && LINUX;
/**
 * « --sans-acceleration », sous Linux : la coque est lancée avec « WEBKIT_DISABLE_COMPOSITING_MODE=1 », et le moteur
 * de sa fenêtre se passe d'accélération graphique. C'est l'état où le met le pilote propriétaire d'une carte NVIDIA —
 * le moteur que l'appli porte y renonce de lui-même —, et qu'aucune machine d'essai ne porte : le fondu entre deux
 * écrans y arrêtait l'appli (relevé le 11/12/2026 sur un vrai ordinateur, dans la 1.112.0 et la 1.113.2 : dès
 * « Plus tard », puis à chaque lien du menu). L'essai exige alors que le moteur s'en passe pour de bon — un passage
 * où la variable ne ferait plus rien passerait sans rien garder — et joue ce qui fondait (scénario « fondu »).
 */
const NO_GPU = argv.includes("--sans-acceleration") && LINUX;
/**
 * Sous Linux, le bureau où l'essai se joue : Wayland, ou X11. GTK prend Wayland dès qu'un compositeur s'annonce, à
 * moins qu'on lui impose X11 ; la fenêtre dit elle-même ce qu'elle a pris (`affichage`), et l'ouverture contrôle
 * que c'est bien cela. Sous Wayland, une appli ne lit ni ne choisit la place de sa fenêtre, et n'apprend pas qu'elle
 * est réduite : la coque n'y garde aucune place, et l'essai lit une fenêtre réduite à ce qu'elle n'est plus la
 * fenêtre active (`active`). Ce qui ne s'y joue pas est dit là où cela manque, et compté à la fin (`notOnWayland`).
 */
const WAYLAND = LINUX && !!process.env.WAYLAND_DISPLAY && process.env.GDK_BACKEND !== "x11";
/**
 * Les fichiers glissés sur la fenêtre : sans la souris sur Mac ; sous Linux, sur une machine à l'essai seul — et
 * sous X11 : le glisser que la recette fabrique passe par le serveur X11 (bureau/src-tauri/src/glisser.rs).
 */
const DRAGS = (REAL_DIALOG && !WAYLAND) || !(WINDOWS || LINUX);
if (shots) mkdirSync(shots, { recursive: true });
/**
 * Sous Windows, les touches de l'essai sont frappées au clavier de la machine quand elle est à l'essai seul — celle
 * des contrôles automatiques, ou « --clavier » — : la fenêtre de Pécule vient alors devant. Ailleurs, rien n'est
 * frappé ni amené devant : la recette suit le chemin que la coque donne à une touche (bureau/src-tauri/src/recette.rs).
 */
const REAL_KEYS = WINDOWS && (process.env.GITHUB_ACTIONS === "true" || argv.includes("--clavier"));
/** « --sans-pouce » : les boutons du pouce de la souris ne sont pas cliqués (un outil de la machine les détourne). */
const NO_THUMB = argv.includes("--sans-pouce");

/** La barre de menus est dans la fenêtre — sous Windows et sous Linux — ; sur Mac, elle est en haut de l'écran. */
const IN_WINDOW = WINDOWS || LINUX;
const MAC = !IN_WINDOW;
/**
 * Une seule appli par dossier de données (bureau/src-tauri/src/instance.rs) : là où le système ne ramène pas de
 * lui-même l'appli déjà ouverte — sous Windows et sous Linux —, la rouvrir lance un second programme, qui remet au
 * premier ce qu'il porte et s'arrête. Sur Mac, c'est macOS qui ramène l'appli et lui remet adresses et fichiers.
 */
const ONE_PER_FOLDER = WINDOWS || LINUX;

let failures = 0;
/**
 * Ce que la fenêtre de Linux ne sait pas encore faire n'y est pas joué. Chaque contrôle laissé ainsi se dit là où
 * il manque, et la fin de l'essai les compte — rien ne passe pour essayé.
 */
let pending = 0;
const notYet = (what) => (pending++, console.log(`  (sous Linux, pas encore : ${what})`));
/** Ce que l'essai ne sait pas jouer sous Wayland : dit, et compté avec ce qui est laissé de côté. */
const notOnWayland = (what) => (pending++, console.log(`  (sous Wayland, pas joué : ${what})`));
const check = (ok, what, detail = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "✓" : "✗"} ${what}${!ok && detail ? ` — ${detail}` : ""}`);
};
async function until(test, ms, what) {
  const deadline = Date.now() + ms;
  let last;
  while (Date.now() < deadline) {
    try {
      last = await test();
      if (last) return last;
    } catch (e) {
      last = e;
    }
    await sleep(200);
  }
  throw new Error(`délai dépassé : ${what}${last instanceof Error ? ` (${last.message})` : ""}`);
}

// ---------- La coque ----------
// La fenêtre de la recette garde ses données dans un magasin à elle, d'un lancement à l'autre (la session doit
// survivre à un redémarrage). D'une recette à l'autre, il repart de zéro : WebKit y tient aussi ses statistiques de
// prévention du pistage, et, à force de recettes sans personne devant l'écran — redirections d'une fausse banque,
// aucun geste humain —, il finit par y voir un pisteur et efface ce que la page garde (localStorage) en pleine recette.
const RECETTE_STORE = "70656375-6c65-2d72-6563-657474652d31"; // « pecule-recette-1 », l'identifiant donné par la coque
for (const owner of ["pecule", "org.pecule.bureau"]) rmSync(path.join(os.homedir(), "Library", "WebKit", owner, "WebsiteDataStore", RECETTE_STORE), { recursive: true, force: true });

/**
 * Ce que le noyau rend d'un programme est une suite d'octets : lue telle quelle, puis dite en Unicode quand c'en est —
 * comme Node dit l'environnement de l'essai, auquel elle est comparée. Lue autrement, une valeur qui porte un accent
 * passait pour changée (relevé le 09/12/2026 dans un flux dont le nom en portait un : « GITHUB_WORKFLOW »).
 */
const procText = (bytes) => {
  const said = Buffer.from(bytes, "latin1").toString("utf8");
  return Buffer.from(said, "utf8").toString("latin1") === bytes ? said : bytes;
};
/** L'environnement d'un programme, lu dans « /proc » (Linux). */
/** Sous Linux : le nom des bibliothèques des indicateurs (« libayatana-appindicator », « libappindicator ») et de ce qu'elles seules demandent. */
const INDICATORS = /appindicator|ayatana|dbusmenu/;
const procEnviron = (pid) => Object.fromEntries(readFileSync(`/proc/${pid}/environ`, "latin1").split("\0").filter(Boolean).map((line) => [line.slice(0, line.indexOf("=")), procText(line.slice(line.indexOf("=") + 1))]));

let shell = null;
/**
 * Lance la coque ; `env` : ce qui change pour ce lancement (un MySQL introuvable, par exemple) ; `more` : ce que sa
 * commande porte de plus (« --session » : lancée par l'ouverture de session de Windows).
 */
/** Ce que la coque reçoit de l'essai par son environnement : la langue, et où sont Node, MySQL et Pécule. */
function shellEnv(env = {}) {
  const node = prepared ? path.join(prepared, "node", process.platform === "win32" ? "node.exe" : path.join("bin", "node")) : process.execPath;
  const dev = bundled ? {} : { PECULE_COQUE_NODE: node, PECULE_COQUE_MYSQL: path.resolve(mysql), PECULE_COQUE_PECULE: prepared ? path.join(prepared, "pecule") : root };
  // Les mots de la coque suivent la langue du système : la recette les lit en français, où qu'elle soit jouée.
  return { ...process.env, PECULE_COQUE_LANGUE: "fr", ...(REAL_LOGIN ? { PECULE_OUVERTURE_REELLE: "1" } : {}), ...(REAL_PANEL || REAL_DIALOG || REAL_KEYS ? { PECULE_PANNEAU_REEL: "1" } : {}), ...(NO_GPU ? { WEBKIT_DISABLE_COMPOSITING_MODE: "1" } : {}), ...dev, ...env };
}
async function launch(env = {}, more = []) {
  // Une coque restée d'un scénario qui a échoué laisse la place.
  if (shell && shell.exitCode === null) await quit();
  rmSync(socket, { force: true });
  const out = shellLog ? openSync(shellLog, "a") : "ignore";
  shell = spawn(binary, ["--recette", socket, "--donnees", data, ...more], { env: shellEnv(env), stdio: ["ignore", out, out] });
  if (shellLog) closeSync(out);
  // Comment elle a fini — son code, ou le signal qui l'a arrêtée : dit quand elle ne répond plus (`scenario`).
  const launched = shell;
  shell.exited = new Promise((resolve) => shell.once("exit", (code, signal) => ((launched.ended = signal ? `arrêtée par le signal ${signal}` : `sortie avec le code ${code}`), resolve(code))));
  return socketOpen(socket, shell);
}
let sent = 0;
/** Une demande à la coque, et sa réponse. */
function ask(request) {
  return new Promise((resolve, reject) => {
    const id = ++sent;
    // Par le socket de la coque ; sous Windows, par son port (lib/coque.mjs).
    const connection = reach(socket);
    let buffer = "";
    const timer = setTimeout(() => (connection.destroy(), reject(new Error("la coque ne répond pas"))), 25_000);
    connection.on("error", (e) => (clearTimeout(timer), reject(e)));
    connection.on("data", (chunk) => {
      buffer += chunk;
      if (!buffer.includes("\n")) return;
      clearTimeout(timer);
      connection.end();
      resolve(JSON.parse(buffer));
    });
    connection.write(`${JSON.stringify({ id, ...request })}\n`);
  });
}
/** La valeur d'une expression JavaScript, dans une fenêtre de la coque. */
async function js(expression, fenetre = "main") {
  const r = await ask({ js: `JSON.stringify((() => { try { return { v: ${expression} }; } catch (e) { return { e: String(e) }; } })())`, fenetre });
  if (r.erreur) throw new Error(r.erreur);
  const out = typeof r.valeur === "string" ? JSON.parse(r.valeur) : r.valeur;
  if (out?.e) throw new Error(out.e);
  return out?.v;
}
/** La valeur d'une promesse : lancée dans la page, puis relevée. */
async function jsAsync(body, fenetre = "main", ms = 20_000) {
  const key = `r${++sent}`;
  await js(`(window.__recette = window.__recette || {}, (async () => { ${body} })().then((v) => (window.__recette.${key} = { v: v === undefined ? null : v }), (e) => (window.__recette.${key} = { e: String(e) })), 1)`, fenetre);
  const out = await until(() => js(`(window.__recette && window.__recette.${key}) || null`, fenetre), ms, "la page ne rend pas de résultat");
  if (out.e) throw new Error(out.e);
  return out.v;
}
const state = () => ask({ etat: true });
let shot = 0;
/** Une image de la page, rendue par la fenêtre elle-même. */
async function capture(name, fenetre = "main") {
  if (!shots) return;
  await sleep(700);
  const r = await ask({ capture: path.join(shots, `${String(++shot).padStart(2, "0")}-${name}.png`), fenetre });
  if (r.erreur) console.log(`  (capture « ${name} » impossible : ${r.erreur})`);
}
/**
 * Une image de tout l'écran : ce que la barre des tâches, la zone de notification, un menu ouvert montrent pour de
 * bon — ce que l'image de la page ne dit pas. Elle montre tout ce qui est à l'écran : seulement sous Windows, sur
 * une machine que l'essai a pour lui (celle des contrôles automatiques, ou « --clavier »).
 */
async function screenImage(name, wait = 700) {
  if (!shots || !REAL_KEYS) return;
  await sleep(wait);
  if (!screenShot(path.join(shots, `${String(++shot).padStart(2, "0")}-ecran-${name}.png`))) console.log(`  (image de l'écran « ${name} » impossible)`);
}
/** Sous Windows, sur une machine à l'essai seul : referme par « Échap », frappée au clavier, le dialogue venu devant la fenêtre de Pécule. */
async function escapeDialog() {
  let shut = false;
  for (let i = 0; i < 3 && !shut; i++) {
    const r = await ask({ frappe: "Escape", reelle: true });
    await sleep(1_500);
    const k = await ask({ clavier: true });
    shut = r?.chemin === "le clavier de la machine" && k.devant === true && k.autre === null;
  }
  return shut;
}
const windowOf = async (label) => (await state()).fenetres.find((f) => f.label === label);
/**
 * Une fenêtre que le bureau a rangée, puis qui en est revenue. Sous Wayland, le compositeur ne dit pas à une appli
 * que sa fenêtre est réduite : cela se lit à ce qu'elle n'est plus la fenêtre active, puis l'est de nouveau.
 */
const tuckedAway = (f) => (WAYLAND ? f?.active === false : f?.reduite === true);
const inView = (f) => (WAYLAND ? f?.active === true && f?.visible === true : f?.reduite === false);
const mainPath = async () => {
  const main = await windowOf("main");
  return main ? new URL(main.url).pathname : null;
};
const text = (fenetre = "main") => js("document.body.innerText", fenetre);
/** Remplit un champ que React tient : par le mutateur du navigateur, puis l'événement que React écoute. */
const fill = (placeholder, content) =>
  js(`(() => { const el = [...document.querySelectorAll("input")].find((i) => i.placeholder === ${JSON.stringify(placeholder)}); if (!el) return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, ${JSON.stringify(content)}); el.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
const click = (label, fenetre = "main") =>
  js(`(() => { const el = [...document.querySelectorAll("button, a")].find((b) => b.innerText.trim() === ${JSON.stringify(label)} && !b.disabled); if (!el) return false; el.click(); return true; })()`, fenetre);
const waitText = (needle, fenetre = "main") => until(async () => (await text(fenetre)).includes(needle), 20_000, `« ${needle} » n'apparaît pas`);
const waitPath = (test, what) => until(async () => test((await mainPath()) ?? ""), 20_000, what);
/**
 * La page elle-même est à ce chemin, chargée — pas seulement l'adresse que la fenêtre annonce : celle-ci dit la page
 * demandée dès qu'elle part, alors que c'est encore la page d'avant qui répond (relevé le 06/12/2026 dans la fenêtre
 * du Mac, sur une machine lente : une page demandée à cet instant l'était à la page qui s'en allait, et se perdait).
 */
const pageAt = (wanted, what, ms = 30_000) => until(async () => (await mainPath()) === wanted && (await js("location.pathname + ' ' + document.readyState").catch(() => "")) === `${wanted} complete`, ms, what);
/** La fenêtre principale est sur Pécule, page chargée : avant cela, ce qu'on y lance part avec l'écran de démarrage. */
const waitApp = () =>
  until(async () => (await windowOf("main"))?.url.startsWith(origin) && (await js("document.readyState === 'complete' && location.origin")) === origin, 120_000, "la fenêtre ne revient pas sur Pécule");
const journal = async (kind) => (await state()).journal.filter((j) => kind in j);
// La barre des menus telle que le système la tient : celle du Mac (la recette la lit dans `NSApplication.mainMenu`),
// celle de la fenêtre sous Windows (lue dans le menu de la fenêtre) et sous Linux (lue dans la barre que GTK tient).
const bar = () => ask({ barre: true });
const menuOf = (b, title) => b.menus.find((m) => m.titre === title);
const itemOf = (b, menu, title) => menuOf(b, menu)?.elements.find((e) => e.titre === title);
/** Les menus de la barre, dans l'ordre de chaque système : la barre d'une fenêtre n'a ni menu au nom de l'appli ni menu « Fenêtre ». */
const MENUS = IN_WINDOW ? ["Fichier", "Édition", "Affichage", "Aller", "Aide"] : ["Pécule", "Fichier", "Édition", "Présentation", "Aller", "Fenêtre", "Aide"];
/** Le menu qui porte les réglages, et celui qui change l'allure de l'écran. */
const [APP_MENU, VIEW_MENU] = [MENUS[0], IN_WINDOW ? "Affichage" : "Présentation"];
/**
 * Un raccourci. Sur Mac, sous ces modificateurs : son signe dépend du clavier de la machine, seul compte qu'il y en
 * ait un. Sous Windows, c'est la coque qui l'écrit, dans la langue de la recette : tel quel. Sous Linux, GTK
 * l'affiche à sa façon, dans la langue du système : la recette le rend écrit comme sous Windows.
 */
const keyed = (e, signs = "⌘") => !!e && (IN_WINDOW ? e.touche === signs : e.touche.startsWith(signs) && [...e.touche].length === [...signs].length + 1);
/**
 * Ce qui ne vaut que devant une page de Pécule, hors des écrans de « Aller » : grisé hors d'elle. Les gestes de
 * « Fichier » sont ceux que la page nomme à la fenêtre ; « Nouvelle opération… », que le foyer n'a pas toujours,
 * a ses contrôles à part (`fileMenu`).
 */
const PAGE_BOUND = IN_WINDOW
  ? [
      ["Fichier", "Nouvelle conversation", "Ctrl+Maj+N"],
      ["Fichier", "Déposer un document…", "Ctrl+O"],
      ["Fichier", "Synchroniser les banques", ""],
      ["Fichier", "Imprimer…", "Ctrl+P"],
      ["Fichier", "Réglages…", "Ctrl+,"],
      ["Édition", "Rechercher…", "Ctrl+K"],
      ["Affichage", "Assistant", "Ctrl+J"],
      ["Affichage", "Assistant en plein écran", "Ctrl+Maj+J"],
      ["Affichage", "Replier le menu", ""],
      ["Affichage", "Masquer ou afficher les montants", ""],
      ["Aide", "Manuel de Pécule", "F1"],
      ["Aide", "Raccourcis clavier", ""],
    ]
  : [
      ["Pécule", "Réglages…", "⌘"],
      ["Fichier", "Nouvelle conversation", "⇧⌘"],
      ["Fichier", "Déposer un document…", "⌘"],
      ["Fichier", "Synchroniser les banques", ""],
      ["Fichier", "Imprimer…", "⌘"],
      ["Édition", "Rechercher…", "⌘"],
      ["Présentation", "Assistant", "⌘"],
      ["Présentation", "Assistant en plein écran", "⇧⌘"],
      ["Présentation", "Replier le menu", ""],
      ["Présentation", "Masquer ou afficher les montants", ""],
      ["Aide", "Manuel de Pécule", ""],
      ["Aide", "Raccourcis clavier", ""],
    ];
/** Les écrans du menu « Aller » : tout, sauf ses filets et les deux sens de l'historique, qui sont à la coque. */
const screensOf = (b) => (menuOf(b, "Aller")?.elements ?? []).filter((e) => !e.filet && !e.titre.startsWith("Page "));
const greyed = async () => screensOf(await bar()).filter((e) => !e.actif).map((e) => e.titre);

/**
 * La barre des menus — celle du Mac, celle de la fenêtre sous Windows et sous Linux : ce qu'elle porte, ce que ses éléments
 * demandent à l'écran, ses raccourcis frappés au clavier, et ce qui s'y grise. La fenêtre est sur Pécule, session
 * ouverte ; elle y revient, sur l'accueil.
 */
async function menuBar() {
  // Ce que la barre porte. Sur Mac, le signe d'un raccourci dépend du clavier de la machine (macOS écrit « ⌘& » pour
  // « ⌘1 » sur un clavier français) : seul compte qu'il y en ait un. Sous Windows, la coque l'écrit elle-même, par
  // le nom de ses touches dans la langue de la personne ; sous Linux, c'est GTK qui l'affiche.
  // La page nomme à la fenêtre les gestes qu'elle sait faire, en montant sa coquille : jusque-là, « Fichier » les
  // grise.
  const named = async () => {
    const seen = await bar();
    return itemOf(seen, "Fichier", "Nouvelle conversation")?.actif ? seen : null;
  };
  const b = await until(named, 30_000, "la page ne nomme pas ses gestes à la fenêtre").catch(() => bar());
  check(JSON.stringify(b.menus.map((m) => m.titre)) === JSON.stringify(MENUS), WINDOWS ? "la barre de menus de la fenêtre porte cinq menus, rangés comme Windows range les siens" : LINUX ? "la barre de menus de la fenêtre porte cinq menus : Fichier, Édition, Affichage, Aller, Aide" : "la barre des menus porte sept menus, rangés comme macOS range les siens", JSON.stringify(b.menus?.map((m) => m.titre) ?? b));
  if (MAC) {
    // « Fichier » : ce qui crée, la lecture des banques, l'impression, puis la fenêtre qu'on ferme — à la suite de
    // laquelle macOS ajoute de lui-même de quoi les fermer toutes.
    const file = (menuOf(b, "Fichier")?.elements ?? []).map((e) => (e.filet ? "—" : e.titre));
    check(JSON.stringify(file.slice(0, 9)) === JSON.stringify(["Nouvelle opération…", "Nouvelle conversation", "Déposer un document…", "—", "Synchroniser les banques", "—", "Imprimer…", "—", "Fermer la fenêtre"]) && keyed(itemOf(b, "Fichier", "Nouvelle opération…")) && keyed(itemOf(b, "Fichier", "Fermer la fenêtre")), "« Fichier » porte une opération, une conversation, un document à déposer, la lecture des banques, l'impression, puis « Fermer la fenêtre »", JSON.stringify((menuOf(b, "Fichier")?.elements ?? []).map((e) => (e.filet ? "—" : [e.titre, e.touche]))));
    check(!menuOf(b, "Fenêtre")?.elements.some((e) => e.titre === "Fermer la fenêtre"), "… qui n'est plus dans « Fenêtre »", JSON.stringify(menuOf(b, "Fenêtre")?.elements.map((e) => e.titre)));
    check(b.aide === "Aide" && b.fenetres === "Fenêtre" && b.services === true, "macOS reconnaît les menus « Aide » et « Fenêtre » — il y pose sa recherche et la liste des fenêtres — et celui des services", JSON.stringify({ aide: b.aide, fenetres: b.fenetres, services: b.services }));
  } else {
    // « Fichier », dans la barre d'une fenêtre : les mêmes gestes, puis les réglages, ce qui ouvre, ce qui ferme et
    // ce qui quitte.
    const file = (menuOf(b, "Fichier")?.elements ?? []).map((e) => (e.filet ? "—" : e.titre));
    const wanted = ["Nouvelle opération…", "Nouvelle conversation", "Déposer un document…", "—", "Synchroniser les banques", "—", "Imprimer…", "—", "Réglages…", "—", "Changer de Pécule…", "—", "Fermer la fenêtre", "Quitter Pécule"];
    check(JSON.stringify(file) === JSON.stringify(wanted) && keyed(itemOf(b, "Fichier", "Nouvelle opération…"), "Ctrl+N") && keyed(itemOf(b, "Fichier", "Fermer la fenêtre"), "Ctrl+W"), "« Fichier » porte une opération, une conversation, un document à déposer, la lecture des banques, l'impression, les réglages, puis ce qui change de Pécule, ferme la fenêtre et quitte", JSON.stringify((menuOf(b, "Fichier")?.elements ?? []).map((e) => (e.filet ? "—" : [e.titre, e.touche]))));
  }
  const go = menuOf(b, "Aller")?.elements.filter((e) => !e.filet) ?? [];
  const keys = go.map((e) => e.touche).filter(Boolean);
  const goKeys = IN_WINDOW ? JSON.stringify(keys) === JSON.stringify(["Alt+←", "Alt+→", ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `Ctrl+${n}`)]) : go.every((e) => !e.touche || keyed(e));
  check(go.length === 18 && go[0].titre === "Page précédente" && go[2].titre === "Tableau de bord" && go.at(-1).titre === "Échéancier" && keys.length === 11 && goKeys && new Set(keys).size === 11, "« Aller » porte les deux sens de l'historique puis les seize écrans de Pécule, dans l'ordre de son menu, neuf avec leur raccourci", JSON.stringify(go.map((e) => [e.titre, e.touche])));
  check(menuOf(b, "Aller")?.elements.filter((e) => e.filet).length === 5, "… un filet sépare l'historique et chaque famille d'écrans");
  check(go.every((e) => e.actif) && PAGE_BOUND.every(([m, t, k]) => itemOf(b, m, t)?.actif === true && (k ? keyed(itemOf(b, m, t), k) : itemOf(b, m, t)?.touche === "")), "devant Pécule, ses écrans et ses gestes sont offerts, chacun avec son raccourci", JSON.stringify([go.filter((e) => !e.actif).map((e) => e.titre), PAGE_BOUND.map(([m, t]) => [t, itemOf(b, m, t)?.actif, itemOf(b, m, t)?.touche])]));
  if (IN_WINDOW) {
    if (WINDOWS) {
      // L'identifiant d'appli que Windows tient pour le programme : celui que l'installateur écrit sur ses raccourcis.
      const appId = JSON.parse(readFileSync(path.join(root, "bureau", "src-tauri", "tauri.conf.json"), "utf8")).identifier;
      const declared = (await state()).identifiant;
      check(declared === appId, "le programme déclare à Windows l'identifiant de l'appli, celui des raccourcis que l'installateur pose : sa fenêtre et l'icône épinglée n'y font qu'un bouton, d'où qu'elle soit lancée", `${declared} / ${appId}`);
    }
    // Ce qui est à l'appli, là où une fenêtre le range, et les lettres d'accès : « Alt », puis la lettre soulignée.
    const own = [["Fichier", "Changer de Pécule…", ""], ["Fichier", "Quitter Pécule", "Ctrl+Q"], ["Affichage", "Recharger", "Ctrl+R"], ["Affichage", "Taille réelle", "Ctrl+0"], ["Affichage", "Agrandir", "Ctrl+="], ["Affichage", "Rétrécir", "Ctrl+-"], ["Affichage", "Plein écran", "F11"], ["Aide", "Rechercher une mise à jour…", ""], ["Aide", "À propos de Pécule", ""]];
    check(own.every(([m, t, k]) => itemOf(b, m, t)?.actif === true && itemOf(b, m, t)?.touche === k) && ["Annuler", "Rétablir", "Couper", "Copier", "Coller", "Tout sélectionner"].every((t) => itemOf(b, "Édition", t)), "« Fichier » porte ce qui ouvre et ce qui quitte, « Affichage » la taille de l'affichage et le plein écran, « Aide » la mise à jour et l'« À propos »", JSON.stringify(own.map(([m, t]) => [t, itemOf(b, m, t)?.actif, itemOf(b, m, t)?.touche])));
    const letters = b.menus.map((m) => m.lettre);
    const twice = b.menus.filter((m) => ((l) => new Set(l).size !== l.length)(m.elements.filter((e) => !e.filet).map((e) => e.lettre).filter(Boolean))).map((m) => m.titre);
    const none = b.menus.flatMap((m) => m.elements.filter((e) => !e.filet && !e.lettre).map((e) => e.titre));
    check(letters.every(Boolean) && new Set(letters).size === letters.length && twice.length === 0, "chaque menu a sa lettre d'accès, et dans un menu aucune lettre ne sert deux éléments", JSON.stringify({ menus: b.menus.map((m) => [m.titre, m.lettre]), deux_fois: twice }));
    if (none.length) console.log(`  (sans lettre d'accès, toutes celles de leur nom étant prises : ${none.join(", ")})`);
  } else check(menuOf(b, "Fenêtre")?.elements.some((e) => e.titre.startsWith("Pécule")) && itemOf(b, "Pécule", "Services")?.sous_menu === true, "macOS range la fenêtre de Pécule dans « Fenêtre », et le menu de l'appli porte les services du Mac", JSON.stringify(menuOf(b, "Fenêtre")?.elements.map((e) => e.titre)));

  // Ce que le menu demande à l'écran. Une marque posée sur la page ne survit pas à un rechargement : les écrans
  // s'ouvrent sans recharger, comme d'un clic dans le menu de l'appli.
  const screen = () => js("location.pathname");
  const waitScreen = (test, what) => until(async () => test(await screen()), 20_000, what);
  const marked = () => js("window.__essaiMenu === 1");
  await js("(window.__essaiMenu = 1, 1)");
  await ask({ menu: "aller:/budget" });
  await waitScreen((p) => p === "/budget", "« Aller → Budget » n'ouvre pas le budget");
  await ask({ menu: "aller:/patrimoine" });
  await waitScreen((p) => p === "/patrimoine", "« Aller → Patrimoine » n'ouvre pas le patrimoine");
  check(await marked(), "Aller → « Budget », puis « Patrimoine » : chaque écran s'ouvre, sans recharger la page");
  await ask({ menu: "reglages" });
  await waitScreen((p) => p.startsWith("/reglages"), "« Réglages… » n'ouvre pas les réglages");
  await ask({ menu: "precedente" });
  await waitScreen((p) => p === "/patrimoine", "« Page précédente » ne revient pas au patrimoine");
  await ask({ menu: "suivante" });
  await waitScreen((p) => p.startsWith("/reglages"), "« Page suivante » ne retourne pas aux réglages");
  check(await marked(), `${APP_MENU} → « Réglages… » ouvre les réglages ; « Page précédente » et « Page suivante » suivent l'historique de ces écrans`);
  await ask({ menu: "aller:/" });
  await waitScreen((p) => p === "/", "« Aller → Tableau de bord » ne ramène pas à l'accueil");

  const palette = () => js(`!!document.querySelector('[role="dialog"][aria-label="Rechercher"]')`);
  await ask({ menu: "recherche" });
  await until(palette, 15_000, "« Rechercher… » n'ouvre pas la recherche");
  await ask({ menu: "recherche" });
  await sleep(400);
  check(await palette(), "Édition → « Rechercher… » ouvre la recherche, et la laisse ouverte si elle l'est déjà");
  await js(`(document.querySelector('[role="dialog"][aria-label="Rechercher"]').parentElement.click(), 1)`);
  await until(async () => !(await palette()), 10_000, "la recherche ne se referme pas");

  const shortcuts = () => js(`!!document.querySelector('[role="dialog"][aria-label="Raccourcis clavier"]')`);
  await ask({ menu: "raccourcis" });
  await until(shortcuts, 15_000, "« Raccourcis clavier » n'ouvre pas l'aide des raccourcis");
  check(true, "Aide → « Raccourcis clavier » ouvre l'aide des raccourcis");
  await js(`(document.querySelector('[role="dialog"][aria-label="Raccourcis clavier"] button[aria-label="Fermer"]').click(), 1)`);
  await until(async () => !(await shortcuts()), 10_000, "l'aide des raccourcis ne se referme pas");

  const kept = (key) => js(`localStorage.getItem(${JSON.stringify(key)})`);
  await ask({ menu: "montants" });
  await until(async () => (await kept("pecule.discret")) === "1", 10_000, "« Masquer ou afficher les montants » ne masque rien");
  await ask({ menu: "montants" });
  await until(async () => (await kept("pecule.discret")) === null, 10_000, "« Masquer ou afficher les montants » ne remontre rien");
  // Le menu replié se lit à l'écran, pas seulement dans ce que l'appareil garde : le geste suivant part de l'écran
  // rendu, et le réglage est écrit avant lui.
  const folded = () => js(`document.querySelector("[data-menu]").className.includes("grid-cols-[60px_")`);
  const [rail, wasFolded] = [await kept("pecule.menu.replie"), await folded()];
  await ask({ menu: "replier" });
  await until(async () => (await folded()) !== wasFolded && (await kept("pecule.menu.replie")) !== rail, 10_000, "« Replier le menu » ne replie rien");
  await ask({ menu: "replier" });
  await until(async () => (await folded()) === wasFolded && ((await kept("pecule.menu.replie")) ?? "false") === (rail ?? "false"), 10_000, "« Replier le menu » ne le déplie pas");
  check(true, `${VIEW_MENU} → « Masquer ou afficher les montants » et « Replier le menu » font le geste, puis le défont`);

  // L'assistant : à côté de l'écran si la fenêtre en a la place, en plein écran sinon — comme par ses touches.
  const panel = () => js(`getComputedStyle(document.documentElement).getPropertyValue("--assistant-panel").trim()`);
  const full = () => js(`location.pathname === "/assistant" && document.documentElement.style.overflow === "hidden"`);
  // L'assistant a quitté l'écran pour de bon : l'adresse change avant que l'écran soit rendu, et c'est une fois
  // rendu qu'il rend son défilement à la page. Une demande envoyée entre les deux trouverait encore l'écran d'avant
  // — ce qu'une main ne fait pas, et qu'un essai fait sans peine.
  const left = async () => (await screen()) === "/" && (await js("document.documentElement.style.overflow")) !== "hidden";
  const closed = await panel();
  await ask({ menu: "assistant" });
  const opened = await until(async () => ((await full()) ? "plein écran" : (await panel()) !== closed ? "panneau" : null), 15_000, "« Assistant » n'ouvre pas l'assistant");
  await ask({ menu: "assistant" });
  await until(async () => (await left()) && (await panel()) === closed, 15_000, "« Assistant » ne referme pas l'assistant");
  check(true, `${VIEW_MENU} → « Assistant » l'ouvre (${opened}), puis le referme`);
  await ask({ menu: "assistant-plein" });
  await until(full, 15_000, "« Assistant en plein écran » n'ouvre pas l'assistant");
  await ask({ menu: "assistant-plein" });
  await until(left, 20_000, "« Assistant en plein écran » ne rend pas l'écran d'avant");
  check(await marked(), `${VIEW_MENU} → « Assistant en plein écran » l'ouvre, puis rend l'écran d'où l'on venait — toujours sans recharger`);
  // En le quittant, l'assistant reste à portée dans son panneau si la fenêtre en a la place : il est refermé.
  if ((await panel()) !== closed) await ask({ menu: "assistant" });
  await until(async () => (await panel()) === closed, 10_000, "le panneau de l'assistant ne se referme pas");

  // Les raccourcis, frappés au clavier. Sur Mac, la recette fabrique la touche d'un élément, telle que macOS l'écrit
  // pour ce clavier, et la remet à l'appli. La page la reçoit avant le menu : un raccourci qu'elle écoute déjà — la
  // recherche, l'assistant — ne joue qu'une fois, et le journal de la coque dit que le menu ne l'a pas rejoué.
  // Sous Windows, le clavier est à la page, qui ne rend rien à la barre de menus : WebView2 annonce chaque touche à
  // la coque, qui prend celles de la barre et laisse à la page celles qu'elle écoute. Sur une machine à l'essai
  // seul, les touches sont frappées pour de vrai (`REAL_KEYS`), la fenêtre devant ; ailleurs la recette suit le
  // chemin de la coque, et ce que la page écoute n'est pas frappé.
  // Sous Linux, la recette fabrique la touche et la remet à GTK comme l'écran lui remet les siennes : elle passe par
  // la fenêtre, où la coque la lit avant tout le monde, puis par les menus de GTK, puis par la page — sans rien
  // prendre au clavier de la machine.
  let real = false;
  if (REAL_KEYS) {
    const front = await until(async () => ((k) => (k.devant && k.bureau ? k : null))(await ask({ devant: true })), 20_000, "la fenêtre ne vient pas devant").catch((e) => e);
    real = !(front instanceof Error);
    check(real, "la fenêtre de Pécule vient devant, sur le bureau à l'écran : ses touches peuvent être frappées au clavier de la machine", front instanceof Error ? `${front.message} — ${JSON.stringify(await ask({ clavier: true }))}` : "");
    const page = await until(async () => ((await ask({ clavier: true })).page ? true : null), 5_000, "").catch(() => false);
    console.log(`  (clavier : ${JSON.stringify(await ask({ clavier: true }))}${page ? "" : " — la page ne dit pas avoir le clavier"})`);
  }
  const strike = async (menu, title) => {
    const r = await ask(WINDOWS ? { frappe: [menu, title], reelle: real } : { frappe: [menu, title] });
    if (!r?.ok) throw new Error(`le raccourci de « ${title} » n'a pas pu être frappé : ${JSON.stringify(r)}`);
    return r;
  };
  const played = async (id) => (await journal("menu")).filter((j) => j.menu === id).length;
  await ask({ menu: "aller:/budget" });
  await waitScreen((p) => p === "/budget", "le budget ne s'ouvre pas");
  let n = await played("aller:/");
  const first = await strike("Aller", "Tableau de bord");
  await waitScreen((p) => p === "/", "le raccourci de « Tableau de bord » ne l'ouvre pas");
  check((await marked()) && (await played("aller:/")) === n + 1, `le raccourci du premier écran de « Aller », frappé au clavier, l'ouvre sans recharger (touche « ${first.touche} » sur ce clavier, par ${first.chemin})`);
  // Ce que la page écoute ne se frappe que pour de vrai : sous Windows, hors d'une machine à l'essai seul, non.
  const byHand = !WINDOWS || first.chemin === "le clavier de la machine";
  if (REAL_KEYS) check(byHand, "… et c'est bien le clavier de la machine qui l'a frappé", JSON.stringify(first));
  n = await played("reglages");
  await strike(APP_MENU, "Réglages…");
  await waitScreen((p) => p.startsWith("/reglages"), "le raccourci de « Réglages… » ne les ouvre pas");
  await strike("Aller", "Page précédente");
  await waitScreen((p) => p === "/", "le raccourci de « Page précédente » ne revient pas");
  check((await played("reglages")) === n + 1, "ceux de « Réglages… » et de « Page précédente » aussi");
  if (byHand) {
    n = await played("recherche");
    await strike("Édition", "Rechercher…");
    await until(palette, 15_000, "le raccourci de la recherche ne l'ouvre pas");
    await sleep(700);
    check((await palette()) && (await played("recherche")) === n, "le raccourci de la recherche l'ouvre : la page a pris la touche, le menu ne l'a pas rejouée", `menu joué ${(await played("recherche")) - n} fois`);
    await strike("Édition", "Rechercher…");
    const shut = await until(async () => !(await palette()), 10_000, "le raccourci de la recherche ne la referme pas").catch((e) => e);
    check(shut === true && (await played("recherche")) === n, "… frappé de nouveau, il la referme, comme avant ces menus", shut instanceof Error ? shut.message : "");
    if (await palette()) await js(`(document.querySelector('[role="dialog"][aria-label="Rechercher"]').parentElement.click(), 1)`);
    n = await played("assistant");
    await strike(VIEW_MENU, "Assistant");
    await until(async () => (await full()) || (await panel()) !== closed, 15_000, "le raccourci de l'assistant ne l'ouvre pas");
    await sleep(1_000);
    check(((await full()) || (await panel()) !== closed) && (await played("assistant")) === n, "le raccourci de l'assistant l'ouvre et le laisse ouvert : une seule bascule, celle de la page", `menu joué ${(await played("assistant")) - n} fois`);
    await strike(VIEW_MENU, "Assistant");
    await until(async () => (await left()) && (await panel()) === closed, 15_000, "le raccourci de l'assistant ne le referme pas");
    // Dans une fenêtre qui porte sa barre, la coque a vu ces touches avant la page — WebView2 les lui annonce, GTK
    // les donne d'abord à la fenêtre — et les lui a laissées.
    if (IN_WINDOW) {
      const left_ = (await journal("touche")).filter((j) => j.touche[1] === true && [74, 75].includes(j.touche[0]));
      check(left_.length >= 4 && left_.every((j) => j.joue === null && j.ouvre === null), "la coque a vu passer les touches de la recherche et de l'assistant, et les a laissées à la page", JSON.stringify(left_));
    }
  } else console.log("  (pas de touche frappée pour de vrai sur cette machine : la recherche et l'assistant, que la page écoute, ne sont pas joués au clavier)");
  if (IN_WINDOW) await windowKeys(real, { screen, waitScreen, played });

  // Un écran que le foyer retire est grisé dans « Aller » : c'est sa page qui le dit à la fenêtre, à son chargement.
  const household = (modulesOff) =>
    jsAsync(`const r = await fetch("/api/household", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ modulesOff: ${JSON.stringify(modulesOff)} }) }); return r.status`);
  check((await household(["crypto", "retraite"])) === 200, "le foyer retire deux écrans (Crypto, Retraite)");
  await ask({ menu: "recharger" });
  const grey = await until(async () => ((await greyed()).join() === "Crypto,Retraite" ? true : null), 40_000, "les écrans retirés ne sont pas grisés").catch((e) => e);
  check(grey === true, "… ils sont grisés dans « Aller », et eux seuls", grey instanceof Error ? `${grey.message} — grisés : ${JSON.stringify(await greyed())}` : "");
  check((await household([])) === 200, "le foyer les remet");
  await ask({ menu: "recharger" });
  const back = await until(async () => ((await greyed()).length === 0 ? true : null), 40_000, "les écrans remis ne reviennent pas").catch((e) => e);
  check(back === true, "… ils reviennent dans « Aller »", back instanceof Error ? `${back.message} — grisés : ${JSON.stringify(await greyed())}` : "");
  await waitApp();
  // Ce que la coquille dit à la fenêtre en se montant ne passe pas par une navigation.
  check((await said("menu")) > 0, "la page dit ses écrans à la fenêtre par une demande de fenêtre, pas par une navigation", JSON.stringify((await journal("dit")).slice(-6)));
  const told = await saidWhileLeaving("/budget", "pecule-action://menu?sans=crypto", "menu");
  check(told.landed && told.heard >= 1, "une page demandée à l'instant où la coquille parle à la fenêtre s'ouvre quand même, et la fenêtre a lu ce qui lui était dit", JSON.stringify(told));
  const settled = await until(async () => ((await greyed()).length === 0 ? true : null), 40_000, "la page arrivée ne redit pas les écrans du foyer").catch((e) => e);
  check(settled === true, "… puis la page arrivée redit les écrans du foyer : aucun ne reste grisé", settled instanceof Error ? `${settled.message} — grisés : ${JSON.stringify(await greyed())}` : "");
  await waitApp();
}
/**
 * Sous Windows, fermer la fenêtre quitte l'appli — à moins que la personne ait choisi de garder Pécule ouvert : il
 * pose alors son icône dans la zone de notification, près de l'horloge, d'où la fenêtre revient
 * (bureau/src-tauri/src/zone.rs). Le choix est demandé ici comme le fait le réglage de l'écran. Rend la main avec
 * l'appli ouverte, le choix revenu à « quitter ».
 */
async function keptOpen() {
  const zoneNow = () => ask({ zone: true });
  const said = () => js("document.documentElement.dataset.peculeFermeture ?? ''").catch(() => "");
  const shown = async (visible) => until(async () => ((await windowOf("main"))?.visible === visible ? true : null), 15_000, "").catch(() => false);
  const size = async () => (await windowOf("main"))?.taille;
  const before = await held();
  const first = await zoneNow();
  check(first.choisie === false && first.posee === false && (await said()) === "quitter" && !("fermeture" in before), "tant qu'on ne l'a pas choisi, Pécule ne pose aucune icône dans la zone de notification, et la page sait que fermer quitte", JSON.stringify({ first, dit: await said(), fermeture: before.fermeture }));
  // Ce que la page ne peut pas demander : autre chose que l'un des deux choix.
  await js(`(location.assign("pecule-action://fermeture?geste=toujours"), 1)`);
  await sleep(800);
  check((await zoneNow()).posee === false && !("fermeture" in (await held())), "une demande qui n'est pas l'un des deux choix ne change rien", JSON.stringify(await zoneNow()));
  // Le choix, par le réglage de l'écran : Réglages → Cet appareil.
  const toggle = `document.querySelector('button[role="switch"][aria-label="Garder Pécule ouvert, fenêtre fermée"]')`;
  const openSetting = async () => {
    await js(`(location.assign(${JSON.stringify(`${origin}/reglages/appareil`)}), 1)`);
    await waitPath((p) => p === "/reglages/appareil", "les réglages de cet appareil ne s'ouvrent pas");
    await waitApp();
    return until(async () => js(`${toggle}?.getAttribute("aria-checked") ?? null`), 20_000, "").catch(() => null);
  };
  const offered = await openSetting();
  check(offered === "false" && (await text()).includes("L'appli sur cet ordinateur"), "le réglage « Garder Pécule ouvert, fenêtre fermée » est proposé dans Réglages → Cet appareil, sous « L'appli sur cet ordinateur », éteint", String(offered));
  await capture("fenetre-fermee-reglage");
  await js(`(${toggle}?.click(), 1)`);
  const kept = await held((k) => k.fermeture === "garder");
  const zone = await until(async () => { const z = await zoneNow(); return z.posee ? z : null; }, 10_000, "").catch(() => zoneNow());
  const told = await until(async () => ((await said()) === "garder" ? true : null), 10_000, "").catch(() => false);
  const lit = await until(async () => ((await js(`${toggle}?.getAttribute("aria-checked") ?? null`)) === "true" ? true : null), 10_000, "").catch(() => false);
  check(kept.fermeture === "garder" && zone.choisie === true && zone.posee === true && told === true && lit === true, "allumé, le choix est gardé dans le dossier des données, l'icône posée, et l'écran le montre", JSON.stringify({ fermeture: kept.fermeture, zone, dit: await said(), allume: lit }));
  check(kept.zoom === before.zoom && kept.appareil === before.appareil && kept.lieu === before.lieu && JSON.stringify(kept.taille) === JSON.stringify(before.taille), "… à côté de ce que la fenêtre gardait, sans rien en effacer", JSON.stringify(kept));
  console.log(`  (zone de notification : ${JSON.stringify(zone)})`);
  // Fenêtre fermée, le bouton de la barre des tâches n'est plus là pour porter la pastille : ce qu'il y a à
  // traiter se lit sur l'icône — un point rouge, et le nombre dans sa bulle. Dit ici comme la page le dit.
  const badge = () => ask({ pastille: true });
  const say = (n) => js(`(window.open(${JSON.stringify(`pecule-action://pastille?n=${n}`)}), 1)`);
  const marked = (point, bulle) => until(async () => { const z = await zoneNow(); return z.point === point && z.bulle === bulle ? z : null; }, 10_000, "").catch(() => zoneNow());
  await say(7);
  const dotted = await marked(true, "Pécule — À traiter : 7");
  check(dotted.point === true && dotted.bulle === "Pécule — À traiter : 7", "quelque chose attend : l'icône de la zone de notification porte un point, et sa bulle dit combien", JSON.stringify(dotted));
  await say(0);
  const plain = await marked(false, "Pécule");
  check(plain.point === false && plain.bulle === "Pécule", "plus rien n'attend : ni point, ni nombre dans la bulle", JSON.stringify(plain));
  await say(7);
  await marked(true, "Pécule — À traiter : 7");
  const lock = lockOf();
  const stopped = async (code) => code === 0 && !alive(lock.pid) && !alive(lock.mysql) && !alive(lock.server) && !existsSync(path.join(data, "bureau.json"));
  // Quittée agrandie, la fenêtre se rouvre agrandie : elle l'est avant le dernier arrêt, et c'est contrôlé au retour.
  const normal = await size();
  const maximize = async () => (await ask({ agrandir: true }), held((k) => k.agrandie === true).catch(() => null));
  let maximized = null;
  if (zone.barre) {
    const opened = await size();
    const close = async () => (await ask({ fermer: true }), shown(false));
    check((await close()) && alive(lock.pid) && alive(lock.mysql) && alive(lock.server) && (await journal("zone")).some((j) => j.zone === "fenetre-cachee"), "fermer la fenêtre la cache : Pécule tourne toujours, son serveur et sa base aussi", JSON.stringify(await windowOf("main")));
    check((await js("document.visibilityState !== undefined && 1 + 1").catch(() => null)) === 2, "… et sa page répond toujours : les notifications de l'ordinateur continuent d'être relevées");
    await screenImage("fenetre-fermee-icone");
    const givenBefore = (await badge()).barre?.fois ?? 0;
    await ask({ zone: "clic" });
    check((await shown(true)) && sameSizeOf(await size(), opened), "un clic sur l'icône ramène la fenêtre, à la taille qu'elle avait", JSON.stringify({ opened, fenetre: await size() }));
    // Windows a refait le bouton de la barre des tâches, sans la pastille : elle lui est redonnée.
    const regiven = await until(async () => { const b = await badge(); return (b.barre?.fois ?? 0) > givenBefore ? b : null; }, 10_000, "").catch(() => badge());
    check((regiven.barre?.fois ?? 0) > givenBefore && regiven.barre?.ecrit === "7" && regiven.barre?.ok === true, "la fenêtre revenue, sa pastille est redonnée au bouton de la barre des tâches, que Windows a refait sans elle", JSON.stringify({ avant: givenBefore, barre: regiven.barre }));
    await close();
    await ask({ menu: "ouvrir" });
    check(await shown(true), "« Ouvrir Pécule », dans le menu de l'icône, la ramène aussi");
    // Le menu de l'icône porte aussi ce que le menu du Dock porte sur Mac : la recherche, une conversation neuve,
    // les écrans les plus courants, la lecture des banques — offerts devant Pécule, comme dans la barre de menus.
    await js(`(location.assign(${JSON.stringify(`${origin}/`)}), 1)`);
    await waitPath((p) => p === "/", "l'accueil ne s'ouvre pas");
    await waitApp();
    await shellUp();
    const tray = await until(async () => { const m = (await zoneNow()).menu ?? []; return m.length && m.every((e) => e.actif) ? m : null; }, 30_000, "").catch(async () => (await zoneNow()).menu ?? []);
    check(JSON.stringify(tray.map((e) => e.titre)) === JSON.stringify(["Rechercher…", "Nouvelle conversation", "Tableau de bord", "Opérations", "Analyse", "Budget", "Soldes à venir", "Synchroniser les banques"]) && tray.every((e) => e.actif === true), "le menu de l'icône porte la recherche, une conversation, les cinq premiers écrans et la lecture des banques, tous offerts devant Pécule", JSON.stringify(tray));
    await js("(window.__essaiZone = 1, 1)");
    // « Fermer la fenêtre » (Ctrl+W), dans « Fichier » : ce que fait sa croix.
    await ask({ menu: "fermer" });
    check((await shown(false)) && alive(lock.pid) && alive(lock.server), "Fichier → « Fermer la fenêtre » la cache comme sa croix : Pécule tourne toujours", JSON.stringify(await windowOf("main")));
    // Fenêtre fermée, un écran choisi dans le menu de l'icône la ramène, sur cet écran.
    await ask({ menu: "zone:aller:/budget" });
    const there = await until(async () => ((await windowOf("main"))?.visible === true && (await js("location.pathname")) === "/budget" ? true : null), 20_000, "la fenêtre fermée ne revient pas sur le budget").catch((e) => e);
    check(there === true && (await js("window.__essaiZone === 1")) && (await journal("menu")).some((x) => x.menu === "zone:aller:/budget"), "fenêtre fermée, un écran choisi dans le menu de l'icône la ramène, sur cet écran, sans recharger la page — et le journal dit d'où vient le geste", there instanceof Error ? `${there.message} — ${JSON.stringify(await windowOf("main"))}` : JSON.stringify((await journal("menu")).slice(-2)));
    // Fenêtre fermée, une tâche de la liste de raccourcis de la barre des tâches la ramène de même, sur son écran :
    // Windows lance le programme avec le nom du geste, qui le remet à l'appli restée ouverte.
    await close();
    const task = await again(binary, ["--donnees", data, "--geste", "aller:/operations"], shellEnv());
    const brought = await until(async () => ((await windowOf("main"))?.visible === true && (await js("location.pathname")) === "/operations" ? true : null), 20_000, "la fenêtre fermée ne revient pas sur les opérations").catch((e) => e);
    check(task === 0 && brought === true && (await js("window.__essaiZone === 1")) && (await journal("menu")).some((x) => x.menu === "liste:aller:/operations"), "fenêtre fermée, une tâche de la liste de raccourcis la ramène aussi, sur son écran, sans recharger la page", brought instanceof Error ? `${brought.message} — ${JSON.stringify(await windowOf("main"))}` : JSON.stringify({ task, menu: (await journal("menu")).slice(-2) }));
    await close();
    const again2 = await again(binary, ["--donnees", data], shellEnv());
    check(again2 === 0 && (await shown(true)) && lockOf().pid === lock.pid, "l'appli lancée une seconde fois ramène la fenêtre cachée, sans rien lancer d'autre", String(again2));
    // L'installateur d'une mise à jour trouve Pécule dans la zone de notification, fenêtre fermée : il se ferme de même.
    maximized = await maximize();
    await close();
    const t0 = Date.now();
    const code = await again(binary, ["--donnees", data, "--quitter"], shellEnv(), 150_000);
    const ended = await Promise.race([shell.exited, sleep(10_000).then(() => "toujours là")]);
    check((await stopped(code)) && ended === 0, `« --quitter » ferme aussi un Pécule resté ouvert fenêtre fermée : le serveur et la base s'arrêtent (${((Date.now() - t0) / 1000).toFixed(1)} s)`, JSON.stringify({ code, ended }));
  } else {
    // Un bureau sans barre des tâches (celui d'un essai joué à l'écart de l'écran) : l'icône n'est montrée nulle
    // part. Une fenêtre cachée y serait perdue : la fermer quitte, quoi qu'on ait choisi.
    console.log("  (pas de barre des tâches sur ce bureau : l'icône n'est montrée nulle part)");
    maximized = await maximize();
    const t0 = Date.now();
    await ask({ fermer: true });
    const code = await Promise.race([shell.exited, sleep(100_000).then(() => "toujours là")]);
    check(await stopped(code), `sans barre des tâches pour montrer l'icône, fermer la fenêtre quitte quand même : une fenêtre cachée serait perdue (${((Date.now() - t0) / 1000).toFixed(1)} s)`, String(code));
  }
  await launch();
  await until(async () => (await state()).origine, 120_000, "Pécule ne revient pas");
  await waitApp();
  const back = await until(async () => { const z = await zoneNow(); return z.posee ? z : null; }, 15_000, "").catch(() => zoneNow());
  const tellsBack = await until(async () => ((await said()) === "garder" ? true : null), 15_000, "").catch(() => false);
  check(back.choisie === true && back.posee === true && (await windowOf("main"))?.visible === true && tellsBack === true, "à la réouverture, le choix est toujours là : l'icône est posée dès le lancement, la fenêtre ouverte, et la page le sait", JSON.stringify({ back, dit: await said() }));
  const wide = await until(async () => { const w = await windowOf("main"); return w?.agrandie ? w : null; }, 15_000, "").catch(() => windowOf("main"));
  check(maximized?.agrandie === true && wide?.agrandie === true && JSON.stringify((await held()).taille) === JSON.stringify(before.taille), "quittée agrandie, la fenêtre se rouvre agrandie, et la taille gardée reste celle d'avant", JSON.stringify({ gardee: maximized, fenetre: wide, avant: before.taille }));
  // Lancée par l'ouverture de session (« --session »), l'appli qu'on garde ouverte ne montre pas sa fenêtre : elle
  // est là, près de l'horloge, et Pécule tourne. Sans barre des tâches pour montrer son icône, elle s'ouvre. Elle
  // est quittée agrandie : c'est ainsi qu'elle doit revenir, une fois demandée.
  await quit();
  await launch({}, ["--session"]);
  await until(async () => (await state()).origine, 120_000, "Pécule ne revient pas");
  const quiet = await until(async () => { const z = await zoneNow(); return z.posee ? z : null; }, 15_000, "").catch(() => zoneNow());
  if (quiet.barre) {
    const loaded = await until(async () => ((await mainPath()) && (await js("document.readyState").catch(() => "")) === "complete" && (await js("!!document.documentElement.dataset.peculeFermeture").catch(() => false)) ? true : null), 90_000, "").catch(() => false);
    const unseen = await windowOf("main");
    check(unseen?.visible === false && quiet.posee === true && loaded === true && (await journal("zone")).some((j) => j.zone === "ouverture-discrete"), "lancée par l'ouverture de session, l'appli qu'on garde ouverte ne montre pas sa fenêtre : son icône est posée, Pécule tourne, sa page est chargée", JSON.stringify({ fenetre: unseen, zone: quiet, chargee: loaded }));
    // Sa page vit sans être vue : elle dit ce qu'il y a à traiter, que l'icône porte.
    const counted = await until(async () => {
      const n = (await jsAsync(`return (await fetch("/api/attention")).json()`).catch(() => null))?.items?.length;
      const [b, z] = [await badge(), await zoneNow()];
      return n != null && (b.posee ?? null) === (n > 0 ? String(n) : null) && z.point === n > 0 ? { n, z } : null;
    }, 60_000, "").catch(() => null);
    check(counted != null, `… et sans être vue, sa page dit ce qu'il y a à traiter (${counted?.n ?? "?"}) : l'icône ${counted?.n ? "porte son point" : "ne porte rien"}`, JSON.stringify({ badge: await badge(), zone: await zoneNow() }));
    await ask({ zone: "clic" });
    check((await shown(true)) && (await mainPath()) != null, "un clic sur son icône montre la fenêtre, ouverte sur Pécule", JSON.stringify(await windowOf("main")));
    // Quittée agrandie, elle l'est en venant à l'écran, pas avant : agrandir une fenêtre cachée la montrerait.
    const wideAtLast = await until(async () => { const w = await windowOf("main"); return w?.agrandie ? w : null; }, 15_000, "").catch(() => windowOf("main"));
    check(unseen?.agrandie === false && wideAtLast?.agrandie === true && (await journal("agrandie")).some((j) => j.agrandie === "rouverte"), "… et agrandie, comme on l'avait quittée : elle ne l'est qu'en venant à l'écran", JSON.stringify({ cachee: unseen, montree: wideAtLast, notes: await journal("agrandie") }));
  } else {
    check((await windowOf("main"))?.visible === true, "lancée par l'ouverture de session sur un bureau sans barre des tâches, l'appli montre sa fenêtre : rien ne ramènerait une fenêtre jamais montrée", JSON.stringify({ fenetre: await windowOf("main"), zone: quiet }));
  }
  // Rendue à sa taille : celle d'avant, et elle ne se rouvrira plus agrandie.
  await ask({ agrandir: false });
  const smaller = await until(async () => { const w = await windowOf("main"); return w && !w.agrandie && sameSizeOf(w.taille, normal) ? w : null; }, 15_000, "").catch(() => null);
  const unkept = await held((k) => k.agrandie === false).catch(() => null);
  check(smaller != null && unkept?.agrandie === false && JSON.stringify(unkept.taille) === JSON.stringify(before.taille), "rendue à sa taille, elle reprend celle qu'elle avait avant d'être agrandie, et ne se rouvrira plus agrandie", JSON.stringify({ normal, fenetre: await windowOf("main"), gardee: await held() }));
  await waitApp();
  // Revenir à « quitter », par le même réglage : il se montre allumé, et l'éteindre retire l'icône.
  const still = await openSetting();
  check(still === "true", "… et le réglage se montre allumé", String(still));
  await js(`(${toggle}?.click(), 1)`);
  const left = await held((k) => k.fermeture === "quitter");
  const gone = await until(async () => { const z = await zoneNow(); return z.posee ? null : z; }, 10_000, "").catch(() => zoneNow());
  const toldBack = await until(async () => ((await said()) === "quitter" ? true : null), 10_000, "").catch(() => false);
  check(left.fermeture === "quitter" && gone.choisie === false && gone.posee === false && toldBack === true, "éteint, le choix est gardé, l'icône retirée, et la page l'apprend", JSON.stringify({ fermeture: left.fermeture, gone, dit: await said() }));
  await js(`(location.assign(${JSON.stringify(`${origin}/`)}), 1)`);
  await waitPath((p) => p === "/", "l'accueil ne revient pas");
  await waitApp();
}
const sameSizeOf = (a, b) => Array.isArray(a) && Array.isArray(b) && Math.abs(a[0] - b[0]) <= 1 && Math.abs(a[1] - b[1]) <= 1;
/** Le réglage « Garder Pécule ouvert, fenêtre fermée », dans Réglages → Cet appareil : son interrupteur. */
const KEEP_OPEN = `document.querySelector('button[role="switch"][aria-label="Garder Pécule ouvert, fenêtre fermée"]')`;
/** Ce que la fenêtre a écrit sur la page de ce que fait sa fermeture : « garder », « quitter » — ou rien. */
const closingSaid = () => js("document.documentElement.dataset.peculeFermeture ?? ''").catch(() => "");
/** Ouvre Réglages → Cet appareil, et rend l'état de l'interrupteur : « true », « false » — ou rien s'il n'est pas proposé. */
async function keepOpenSetting(ms = 20_000) {
  // La fenêtre est parfois déjà sur cet écran : la page d'avant est marquée, pour ne pas être prise pour celle qui
  // arrive — ce qui suit la lirait pendant qu'elle se recharge, sans corps encore.
  await js(`(window.__essaiAvant = 1, location.assign(${JSON.stringify(`${origin}/reglages/appareil`)}), 1)`);
  await until(async () => ((await js("window.__essaiAvant !== 1 && document.readyState === 'complete' && location.pathname")) === "/reglages/appareil" ? true : null), 60_000, "les réglages de cet appareil ne s'ouvrent pas");
  await waitApp();
  await until(async () => ((await text()).includes("Où sont tes données") ? true : null), 20_000, "les réglages de cet appareil ne s'affichent pas");
  return until(async () => js(`${KEEP_OPEN}?.getAttribute("aria-checked") ?? null`), ms, "").catch(() => null);
}
/**
 * Sous Linux, de même : fermer la fenêtre quitte l'appli — à moins que la personne ait choisi de garder Pécule
 * ouvert, là où le bureau a un hôte d'icônes pour montrer la sienne (bureau/src-tauri/src/zone.rs). L'icône n'y est
 * pas une fenêtre mais un objet du bus de la session, et l'hôte qui la montre s'en va et revient avec le tableau de
 * bord qui le porte : sans lui, le réglage ne se propose pas, fermer quitte, et une fenêtre cachée revient. Ici la
 * coque joue l'icône et l'hôte — rien ne sort sur le bus (le scénario « icône du bureau » le joue pour de bon).
 * Rend la main avec l'appli ouverte, le choix revenu à « quitter ».
 */
async function keptOpenLinux() {
  const zoneNow = () => ask({ zone: true });
  const shown = async (visible) => until(async () => ((await windowOf("main"))?.visible === visible ? true : null), 15_000, "").catch(() => false);
  const size = async () => (await windowOf("main"))?.taille;
  const corner = async () => (await windowOf("main"))?.coin;
  const zoneNotes = async (kind) => (await journal("zone")).filter((j) => j.zone === kind);
  const before = await held();
  const first = await zoneNow();
  check(first.jouee === true && first.barre === true && first.choisie === false && first.posee === false && (await closingSaid()) === "quitter" && !("fermeture" in before), "tant qu'on ne l'a pas choisi, Pécule ne pose aucune icône, et la page sait que fermer quitte", JSON.stringify({ first, dit: await closingSaid(), fermeture: before.fermeture }));
  // Ce que la page ne peut pas demander : autre chose que l'un des deux choix.
  await js(`(location.assign("pecule-action://fermeture?geste=toujours"), 1)`);
  await sleep(800);
  check((await zoneNow()).posee === false && !("fermeture" in (await held())), "une demande qui n'est pas l'un des deux choix ne change rien", JSON.stringify(await zoneNow()));
  // Le choix, par le réglage de l'écran : Réglages → Cet appareil.
  const offered = await keepOpenSetting();
  check(offered === "false" && (await text()).includes("L'appli sur cet ordinateur"), "le réglage « Garder Pécule ouvert, fenêtre fermée » est proposé dans Réglages → Cet appareil, sous « L'appli sur cet ordinateur », éteint", String(offered));
  check(!/horloge|zone de notification|barre des tâches|Dock/.test(await js(`document.getElementById("fenetre-fermee")?.innerText ?? ""`)) && /parmi celles que ton bureau montre/.test(await js(`document.getElementById("fenetre-fermee")?.innerText ?? ""`)), "… dans les mots d'un bureau de Linux : ni horloge, ni zone de notification de Windows", await js(`document.getElementById("fenetre-fermee")?.innerText ?? ""`));
  await capture("fenetre-fermee-reglage");
  // Un bureau qui n'a pas, ou plus, d'hôte d'icônes : la fenêtre retire de la page ce qu'elle y écrivait, et le
  // réglage ne se propose plus — fermer quitterait, quoi qu'on choisisse. L'hôte revenu, il se propose de nouveau.
  const hostNotes = (await zoneNotes("hote")).length;
  await ask({ hote: false });
  const withdrawn = await until(async () => ((await closingSaid()) === "" && (await js(`${KEEP_OPEN} === null`)) ? true : null), 10_000, "").catch(() => false);
  check(withdrawn === true && (await zoneNow()).barre === false && (await zoneNotes("hote")).at(-1)?.la === false, "sans hôte d'icônes sur le bureau, la fenêtre n'écrit plus rien sur la page, et le réglage ne se propose plus", JSON.stringify({ dit: await closingSaid(), zone: await zoneNow(), notes: (await zoneNotes("hote")).slice(hostNotes) }));
  await ask({ hote: true });
  const offeredAgain = await until(async () => ((await closingSaid()) === "quitter" && (await js(`${KEEP_OPEN}?.getAttribute("aria-checked") ?? null`)) === "false" ? true : null), 10_000, "").catch(() => false);
  check(offeredAgain === true && (await zoneNotes("hote")).at(-1)?.la === true, "l'hôte revenu, le réglage se propose de nouveau, sans recharger la page", JSON.stringify({ dit: await closingSaid(), notes: (await zoneNotes("hote")).slice(hostNotes) }));
  await js(`(${KEEP_OPEN}?.click(), 1)`);
  const kept = await held((k) => k.fermeture === "garder");
  const zone = await until(async () => { const z = await zoneNow(); return z.posee ? z : null; }, 10_000, "").catch(() => zoneNow());
  const told = await until(async () => ((await closingSaid()) === "garder" ? true : null), 10_000, "").catch(() => false);
  const lit = await until(async () => ((await js(`${KEEP_OPEN}?.getAttribute("aria-checked") ?? null`)) === "true" ? true : null), 10_000, "").catch(() => false);
  check(kept.fermeture === "garder" && zone.choisie === true && zone.posee === true && told === true && lit === true, "allumé, le choix est gardé dans le dossier des données, l'icône posée, et l'écran le montre", JSON.stringify({ fermeture: kept.fermeture, zone, dit: await closingSaid(), allume: lit }));
  check(kept.zoom === before.zoom && kept.appareil === before.appareil && kept.lieu === before.lieu && JSON.stringify(kept.taille) === JSON.stringify(before.taille), "… à côté de ce que la fenêtre gardait, sans rien en effacer", JSON.stringify(kept));
  console.log(`  (icône du bureau : ${JSON.stringify(zone)})`);
  // Fenêtre fermée, ce qu'il y a à traiter se lit sur l'icône — un point rouge, et le nombre dans sa bulle, qui ne
  // redit pas le nom de l'appli : un hôte l'écrit déjà, c'est le titre de l'icône. Dit ici comme la page le dit.
  const say = (n) => js(`(window.open(${JSON.stringify(`pecule-action://pastille?n=${n}`)}), 1)`);
  const marked = (point, bulle) => until(async () => { const z = await zoneNow(); return z.point === point && z.bulle === bulle ? z : null; }, 10_000, "").catch(() => zoneNow());
  await say(7);
  const dotted = await marked(true, "À traiter : 7");
  check(dotted.point === true && dotted.bulle === "À traiter : 7", "quelque chose attend : l'icône porte un point, et sa bulle dit combien", JSON.stringify(dotted));
  await say(0);
  const plain = await marked(false, "");
  check(plain.point === false && plain.bulle === "", "plus rien n'attend : ni point, ni bulle", JSON.stringify(plain));
  await say(7);
  await marked(true, "À traiter : 7");
  const lock = lockOf();
  const stopped = async (code) => code === 0 && !alive(lock.pid) && !alive(lock.mysql) && !alive(lock.server) && !existsSync(path.join(data, "bureau.json"));
  const opened = await size();
  const [placedAt, placeKept] = [await corner(), (await held()).place];
  const close = async () => (await ask({ fermer: true }), shown(false));
  check((await close()) && alive(lock.pid) && alive(lock.mysql) && alive(lock.server) && (await zoneNotes("fenetre-cachee")).length === 1, "fermer la fenêtre la cache : Pécule tourne toujours, son serveur et sa base aussi", JSON.stringify(await windowOf("main")));
  check((await js("document.visibilityState !== undefined && 1 + 1").catch(() => null)) === 2, "… et sa page répond toujours : les notifications de l'ordinateur continuent d'être relevées");
  await ask({ zone: "clic" });
  check((await shown(true)) && sameSizeOf(await size(), opened), "un clic sur l'icône ramène la fenêtre, à la taille qu'elle avait", JSON.stringify({ opened, fenetre: await size() }));
  // Le bureau pose de nouveau une fenêtre qu'on remontre : sa place est rendue par la coque, et rien n'en est gardé
  // de plus — la personne n'a rien déplacé. Sous Wayland, une appli ne lit ni ne choisit sa place.
  if (!WAYLAND) {
    await sleep(1_500);
    check(sameSizeOf(await corner(), placedAt) && JSON.stringify((await held()).place) === JSON.stringify(placeKept), "… à la place qu'elle avait, sans qu'une place soit gardée pour un geste que personne n'a fait", JSON.stringify({ avant: placedAt, fenetre: await corner(), gardee: (await held()).place, gardeeAvant: placeKept }));
  }
  await close();
  await ask({ menu: "ouvrir" });
  check(await shown(true), "« Ouvrir Pécule », dans le menu de l'icône, la ramène aussi");
  // Le menu de l'icône porte ce que le menu du Dock porte sur Mac : la recherche, une conversation neuve, les
  // écrans les plus courants, la lecture des banques — offerts devant Pécule, comme dans la barre de menus.
  await js(`(location.assign(${JSON.stringify(`${origin}/`)}), 1)`);
  await waitPath((p) => p === "/", "l'accueil ne s'ouvre pas");
  await waitApp();
  await shellUp();
  const tray = await until(async () => { const m = (await zoneNow()).menu ?? []; return m.length && m.every((e) => e.actif) ? m : null; }, 30_000, "").catch(async () => (await zoneNow()).menu ?? []);
  check(JSON.stringify(tray.map((e) => e.titre)) === JSON.stringify(["Rechercher…", "Nouvelle conversation", "Tableau de bord", "Opérations", "Analyse", "Budget", "Soldes à venir", "Synchroniser les banques"]) && tray.every((e) => e.actif === true), "le menu de l'icône porte la recherche, une conversation, les cinq premiers écrans et la lecture des banques, tous offerts devant Pécule", JSON.stringify(tray));
  await js("(window.__essaiZone = 1, 1)");
  // « Fermer la fenêtre » (Ctrl+W), dans « Fichier » : ce que fait sa croix.
  await ask({ menu: "fermer" });
  check((await shown(false)) && alive(lock.pid) && alive(lock.server), "Fichier → « Fermer la fenêtre » la cache comme sa croix : Pécule tourne toujours", JSON.stringify(await windowOf("main")));
  // Fenêtre fermée, un écran choisi dans le menu de l'icône la ramène, sur cet écran.
  await ask({ menu: "zone:aller:/budget" });
  const there = await until(async () => ((await windowOf("main"))?.visible === true && (await js("location.pathname")) === "/budget" ? true : null), 20_000, "la fenêtre fermée ne revient pas sur le budget").catch((e) => e);
  check(there === true && (await js("window.__essaiZone === 1")) && (await journal("menu")).some((x) => x.menu === "zone:aller:/budget"), "fenêtre fermée, un écran choisi dans le menu de l'icône la ramène, sur cet écran, sans recharger la page — et le journal dit d'où vient le geste", there instanceof Error ? `${there.message} — ${JSON.stringify(await windowOf("main"))}` : JSON.stringify((await journal("menu")).slice(-2)));
  // Fenêtre fermée, un geste de l'entrée de l'appli au menu des applications la ramène de même, sur son écran : le
  // bureau lance le fichier avec le nom du geste, qui le remet à l'appli restée ouverte.
  await close();
  const task = await again(binary, ["--donnees", data, "--geste", "aller:/operations"], shellEnv());
  const brought = await until(async () => ((await windowOf("main"))?.visible === true && (await js("location.pathname")) === "/operations" ? true : null), 20_000, "la fenêtre fermée ne revient pas sur les opérations").catch((e) => e);
  check(task === 0 && brought === true && (await js("window.__essaiZone === 1")) && (await journal("menu")).some((x) => x.menu === "liste:aller:/operations"), "fenêtre fermée, un geste de son entrée au menu des applications la ramène aussi, sur son écran, sans recharger la page", brought instanceof Error ? `${brought.message} — ${JSON.stringify(await windowOf("main"))}` : JSON.stringify({ task, menu: (await journal("menu")).slice(-2) }));
  if (WAYLAND) {
    // Rappelée sans que le bureau la rende active — réduite, sous Wayland —, la fenêtre est guettée une
    // demi-seconde, puis cachée et montrée de nouveau (`linux::rappeler`). Fermée entre-temps, elle reste
    // fermée : le guet cesse et le note — il la remontrait, contre le geste qu'on venait de faire. (La pause :
    // le guet d'un rappel d'avant, s'il y en a un, a fini.)
    await sleep(700);
    const [noted, told] = [(await journal("rappel")).length, (await journal("second-lancement")).length];
    await ask({ reduire: true });
    const away = await until(async () => (tuckedAway(await windowOf("main")) ? true : null), 10_000, "").catch(() => false);
    const recalled = await again(binary, ["--donnees", data], shellEnv());
    await until(async () => (await journal("second-lancement")).length === told + 1, 10_000, "").catch(() => false);
    await ask({ fermer: true });
    await sleep(1_500);
    const guet = (await journal("rappel")).slice(noted).map((j) => j.rappel);
    check(away === true && recalled === 0 && (await windowOf("main"))?.visible === false && JSON.stringify(guet) === JSON.stringify(["fermee-depuis"]), "réduite, rappelée par un second lancement puis fermée aussitôt, la fenêtre reste fermée : la coque ne la remontre pas contre ce geste", JSON.stringify({ away, recalled, visible: (await windowOf("main"))?.visible, rappel: guet }));
  }
  await close();
  const again2 = await again(binary, ["--donnees", data], shellEnv());
  check(again2 === 0 && (await shown(true)) && lockOf().pid === lock.pid, "l'appli lancée une seconde fois ramène la fenêtre cachée, sans rien lancer d'autre", String(again2));
  // L'hôte s'en va, fenêtre cachée — un tableau de bord qu'on retire, une extension coupée : plus rien ne la
  // ramènerait. Une relève ne dit rien (un tableau de bord qu'on relance manque un instant) ; à la seconde, la
  // fenêtre revient d'elle-même. (« relever » : ce que la coque fait chaque minute, sans l'attendre.)
  // La fenêtre vient d'être rappelée par un second lancement, et l'essai la ferme aussitôt. Sous Wayland, si le
  // bureau l'avait montrée sans l'avoir encore rendue active quand le rappel est passé, le guet du rappel la
  // laissait revenir seule une demi-seconde plus tard (`apparence::rappel` ; relevé le 10/12/2026, une fois sur
  // des dizaines de passages). Ce qui suit le dirait : la fenêtre ne serait plus cachée.
  await close();
  await ask({ hote: false });
  await ask({ relever: true });
  await sleep(1_500);
  const once = { visible: (await windowOf("main"))?.visible, revenue: (await zoneNotes("revenue")).length };
  await ask({ relever: true });
  const cameBack = await shown(true);
  check(once.visible === false && once.revenue === 0 && cameBack === true && (await zoneNotes("revenue")).at(-1)?.absences === 2, "fenêtre cachée, l'hôte d'icônes parti : elle reste cachée à la première relève, et revient d'elle-même à la seconde", JSON.stringify({ premiere: once, revenue: cameBack, notes: await zoneNotes("revenue"), rappel: (await journal("rappel")).slice(-3) }));
  check((await closingSaid()) === "" && (await zoneNow()).posee === true && (await held()).fermeture === "garder", "… la page n'en dit plus rien, et le choix reste gardé pour le jour où l'hôte revient", JSON.stringify({ dit: await closingSaid(), zone: await zoneNow() }));
  // Sans hôte pour montrer l'icône, fermer la fenêtre quitte, quoi qu'on ait choisi : une fenêtre cachée serait
  // perdue. Par « Fermer la fenêtre », dans « Fichier » : sur la fenêtre principale, ce que fait sa croix.
  const t0 = Date.now();
  await ask({ menu: "fermer" });
  const code = await Promise.race([shell.exited, sleep(100_000).then(() => "toujours là")]);
  check(await stopped(code), `sans hôte pour montrer l'icône, « Fermer la fenêtre » quitte quand même : le serveur et la base s'arrêtent (${((Date.now() - t0) / 1000).toFixed(1)} s)`, String(code));
  // Lancée par l'ouverture de session (« --session »), l'appli qu'on garde ouverte ne montre pas sa fenêtre : son
  // icône est là, et Pécule tourne.
  await launch({}, ["--session"]);
  await until(async () => (await state()).origine, 120_000, "Pécule ne revient pas");
  const quiet = await until(async () => { const z = await zoneNow(); return z.posee ? z : null; }, 15_000, "").catch(() => zoneNow());
  const loaded = await until(async () => ((await mainPath()) && (await js("document.readyState").catch(() => "")) === "complete" && (await js("!!document.documentElement.dataset.peculeFermeture").catch(() => false)) ? true : null), 90_000, "").catch(() => false);
  const unseen = await windowOf("main");
  check(unseen?.visible === false && quiet.posee === true && quiet.barre === true && loaded === true && (await zoneNotes("ouverture-discrete")).at(-1)?.hote === true, "lancée par l'ouverture de session, l'appli qu'on garde ouverte ne montre pas sa fenêtre : son icône est posée, Pécule tourne, sa page est chargée", JSON.stringify({ fenetre: unseen, zone: quiet, chargee: loaded, notes: await zoneNotes("ouverture-discrete") }));
  // Sa page vit sans être vue : elle dit ce qu'il y a à traiter, que l'icône porte.
  const counted = await until(async () => {
    const n = (await jsAsync(`return (await fetch("/api/attention")).json()`).catch(() => null))?.items?.length;
    const z = await zoneNow();
    return n != null && z.point === n > 0 && z.bulle === (n > 0 ? `À traiter : ${n}` : "") ? { n, z } : null;
  }, 60_000, "").catch(() => null);
  check(counted != null, `… et sans être vue, sa page dit ce qu'il y a à traiter (${counted?.n ?? "?"}) : l'icône ${counted?.n ? "porte son point" : "ne porte rien"}`, JSON.stringify(await zoneNow()));
  await ask({ zone: "clic" });
  check((await shown(true)) && (await mainPath()) != null && (await zoneNotes("premiere-vue")).length === 1, "un clic sur son icône montre la fenêtre, ouverte sur Pécule", JSON.stringify(await windowOf("main")));
  // Fenêtre fermée, ce qui ferme l'appli de dehors la trouve quand même : « --quitter » arrête tout.
  const again3 = lockOf();
  await close();
  const t1 = Date.now();
  const asked = await again(binary, ["--donnees", data, "--quitter"], shellEnv(), 150_000);
  const ended = await Promise.race([shell.exited, sleep(10_000).then(() => "toujours là")]);
  check(asked === 0 && ended === 0 && !alive(again3.pid) && !alive(again3.mysql) && !alive(again3.server) && !existsSync(path.join(data, "bureau.json")), `« --quitter » ferme aussi un Pécule resté ouvert fenêtre fermée : le serveur et la base s'arrêtent (${((Date.now() - t1) / 1000).toFixed(1)} s)`, JSON.stringify({ asked, ended }));
  // Une session qui s'ouvre lance souvent l'appli avant le tableau de bord qui porte l'hôte d'icônes : la fenêtre
  // s'ouvre sans être montrée, et lui laisse le temps d'arriver. Il arrive : elle reste où elle est.
  await launch({ PECULE_ZONE_SANS_HOTE: "1" }, ["--session"]);
  await until(async () => (await state()).origine, 120_000, "Pécule ne revient pas");
  const early = await until(async () => ((await zoneNotes("ouverture-discrete")).at(-1) ?? null), 15_000, "").catch(() => null);
  const hiddenEarly = (await windowOf("main"))?.visible;
  await ask({ hote: true });
  const arrived = await until(async () => ((await zoneNotes("hote-arrive")).length ? true : null), 10_000, "").catch(() => false);
  await sleep(2_000);
  check(early?.hote === false && hiddenEarly === false && arrived === true && (await windowOf("main"))?.visible === false && (await zoneNotes("ouverture-montree")).length === 0, "lancée avec la session avant l'hôte d'icônes, la fenêtre s'ouvre sans être montrée et l'attend : l'hôte arrivé, elle reste cachée", JSON.stringify({ early, hiddenEarly, arrived, fenetre: await windowOf("main"), notes: await journal("zone") }));
  await quit();
  // Il n'arrive pas : la fenêtre se montre — rien ne ramènerait une fenêtre qui ne s'est jamais montrée.
  await launch({ PECULE_ZONE_SANS_HOTE: "1" }, ["--session"]);
  await until(async () => (await state()).origine, 120_000, "Pécule ne revient pas");
  const waited = Date.now();
  const hiddenFirst = (await windowOf("main"))?.visible;
  const shownAtLast = await until(async () => ((await zoneNotes("ouverture-montree")).length && (await windowOf("main"))?.visible === true ? true : null), 40_000, "").catch(() => false);
  check(hiddenFirst === false && shownAtLast === true, `lancée avec la session sur un bureau sans hôte d'icônes, la fenêtre l'attend, puis se montre (${((Date.now() - waited) / 1000).toFixed(0)} s) : rien ne ramènerait une fenêtre jamais montrée`, JSON.stringify({ hiddenFirst, shownAtLast, fenetre: await windowOf("main"), notes: await journal("zone") }));
  await waitApp();
  // Revenir à « quitter », par le même réglage : l'hôte revenu, il se montre allumé, et l'éteindre retire l'icône.
  await ask({ hote: true });
  const still = await keepOpenSetting();
  check(still === "true", "… et l'hôte revenu, le réglage se montre allumé", String(still));
  await js(`(${KEEP_OPEN}?.click(), 1)`);
  const left = await held((k) => k.fermeture === "quitter");
  const gone = await until(async () => { const z = await zoneNow(); return z.posee ? null : z; }, 10_000, "").catch(() => zoneNow());
  const toldBack = await until(async () => ((await closingSaid()) === "quitter" ? true : null), 10_000, "").catch(() => false);
  check(left.fermeture === "quitter" && gone.choisie === false && gone.posee === false && toldBack === true, "éteint, le choix est gardé, l'icône retirée, et la page l'apprend", JSON.stringify({ fermeture: left.fermeture, gone, dit: await closingSaid() }));
  await js(`(location.assign(${JSON.stringify(`${origin}/`)}), 1)`);
  await waitPath((p) => p === "/", "l'accueil ne revient pas");
  await waitApp();
}
/**
 * Dans une fenêtre qui porte sa barre de menus — sous Windows, sous Linux —, ce que le clavier fait de plus : « F1 »,
 * la taille de l'affichage, le plein écran, « F5 » et « Ctrl+F », « Alt » puis la lettre d'un menu, le clic droit,
 * et les touches d'un navigateur, qui n'y font rien. `real` : sous Windows, les touches sont frappées au clavier de
 * la machine ; sous Linux, elles suivent toujours le chemin que GTK donne à une touche de la fenêtre.
 */
async function windowKeys(real, { screen, waitScreen, played }) {
  const strike = async (what) => {
    const r = await ask({ frappe: what, reelle: real });
    if (!r?.ok) throw new Error(`« ${[what].flat().at(-1)} » n'a pas pu être frappé : ${JSON.stringify(r)}`);
    return r;
  };
  // « F1 » : le manuel, comme dans toute appli à fenêtre.
  let n = await played("manuel");
  await strike(["Aide", "Manuel de Pécule"]);
  await waitScreen((p) => p.startsWith("/manuel"), "« F1 » n'ouvre pas le manuel");
  check((await played("manuel")) === n + 1, "« F1 » ouvre le manuel");
  await ask({ menu: "aller:/" });
  await waitScreen((p) => p === "/", "l'accueil ne revient pas");
  // La taille de l'affichage : un palier de plus, puis celui d'avant.
  const zoom = async () => (await state()).zoom;
  const z0 = await zoom();
  await strike(["Affichage", "Agrandir"]);
  const up = await until(async () => ((z) => (z > z0 ? z : null))(await zoom()), 10_000, "le raccourci « Agrandir » n'agrandit rien").catch((e) => e);
  await strike(["Affichage", "Rétrécir"]);
  const down = await until(async () => ((await zoom()) === z0 ? true : null), 10_000, "le raccourci « Rétrécir » ne rend pas la taille").catch((e) => e);
  check(typeof up === "number" && down === true, `les raccourcis de la taille de l'affichage l'agrandissent (${z0} → ${up}), puis la rendent`, [up, down].filter((x) => x instanceof Error).map((e) => e.message).join(" ; "));
  // Le clavier de la personne. Là où « - » s'écrit par la touche d'un chiffre — le clavier français, sur celle du
  // « 6 » —, « Ctrl » et cette touche sont « Ctrl+- » : l'affichage se réduit, comme le menu l'écrit, au lieu que
  // l'écran du chiffre s'ouvre ; et « Ctrl+Maj » avec elle, le chiffre frappé à la lettre, ouvre cet écran. Ailleurs,
  // la touche du chiffre ouvre son écran. Joué par le chemin que la coque donne à une touche annoncée, sur la
  // disposition que le système tient sur cette machine.
  const keyboard = await ask({ clavier: true });
  const [minusKey, minusShift] = keyboard.moins ?? [];
  const onDigit = minusKey >= 0x30 && minusKey <= 0x39 && minusShift === false;
  const digit = onDigit ? String.fromCharCode(minusKey) : "6";
  // Le clavier demandé au bureau est bien celui que la coque lit. Sous Wayland, GDK 3 rend à chaque niveau d'une
  // touche le signe du premier : lue par ses niveaux, la touche du « 1 » d'un clavier français ne disait que « & »,
  // et la coque y voyait un clavier sans chiffre sous « Maj » — aucun raccourci d'un chiffre n'y jouait (relevé le
  // 10/12/2026 sous KDE Plasma).
  if (FRENCH_KEYS)
    check(
      onDigit && digit === "6" && keyboard.chiffres_avec_maj === true,
      "le clavier que la coque lit est le français que l'essai a demandé au bureau : les chiffres s'y écrivent avec « Maj », « - » par la touche du « 6 »",
      JSON.stringify({ moins: keyboard.moins ?? null, chiffres_avec_maj: keyboard.chiffres_avec_maj ?? null }),
    );
  const lastKey = async () => (await journal("touche")).at(-1)?.joue ?? null;
  const landed = () => waitScreen((p) => p !== "/", "").then(screen, () => null);
  await ask({ frappe: `Ctrl+${digit}`, reelle: false });
  const plain = await lastKey();
  if (onDigit) {
    const shrunk = await until(async () => ((z) => (z < z0 ? z : null))(await zoom()), 10_000, "la touche qui écrit « - » ne réduit pas l'affichage").catch((e) => e);
    await ask({ frappe: `Ctrl+Shift+${digit}`, reelle: false });
    const shifted = await lastKey();
    const there = await landed();
    check(
      plain === "zoom-moins" && typeof shrunk === "number" && typeof shifted === "string" && shifted === `aller:${there}`,
      `sur ce clavier, « - » s'écrit par la touche du « ${digit} » : « Ctrl » et cette touche réduisent l'affichage (${z0} → ${shrunk}), « Ctrl+Maj » et elle ouvrent l'écran du chiffre (${there})`,
      JSON.stringify({ clavier: keyboard.moins, joue: [plain, shifted], taille: shrunk instanceof Error ? shrunk.message : shrunk, ecran: there }),
    );
    for (let i = 0; i < 12 && (await zoom()) < z0; i++) (await ask({ menu: "zoom-plus" }), await sleep(400));
  } else {
    const there = await landed();
    check(
      typeof plain === "string" && plain === `aller:${there}` && (await zoom()) === z0,
      `sur ce clavier, « - » a sa touche : « Ctrl+${digit} » ouvre l'écran du chiffre (${there}), sans toucher à la taille de l'affichage`,
      JSON.stringify({ clavier: keyboard.moins ?? null, joue: plain, ecran: there, taille: await zoom() }),
    );
  }
  await ask({ menu: "aller:/" });
  await waitScreen((p) => p === "/", "l'accueil ne revient pas");
  await until(async () => ((await zoom()) === z0 ? true : null), 10_000, "la taille de l'affichage ne revient pas");
  // « F11 » : le plein écran, que le système laisse à l'appli ; frappé de nouveau, la fenêtre reprend sa taille.
  const size = async () => (await windowOf("main")).taille;
  const [before, f11] = [await size(), await played("plein-ecran")];
  await strike(["Affichage", "Plein écran"]);
  const fullscreen = await until(async () => ((s) => (s[1] > before[1] + 20 ? s : null))(await size()), 10_000, "« F11 » ne met pas la fenêtre en plein écran").catch((e) => e);
  await strike(["Affichage", "Plein écran"]);
  const restored = await until(async () => ((s) => (Math.abs(s[0] - before[0]) <= 2 && Math.abs(s[1] - before[1]) <= 2 ? true : null))(await size()), 10_000, "« F11 » ne rend pas la fenêtre").catch((e) => e);
  check(Array.isArray(fullscreen) && restored === true && (await played("plein-ecran")) === f11 + 2, "« F11 » met la fenêtre en plein écran, puis la rend à sa taille", JSON.stringify({ avant: before, plein: fullscreen instanceof Error ? fullscreen.message : fullscreen, rendue: restored instanceof Error ? restored.message : await size() }));
  // « F5 » recharge la page, comme dans toute fenêtre qui en montre une : la coque le joue, comme « Ctrl+R ».
  n = await played("recharger");
  await js("(window.__essaiF5 = 1, 1)");
  await strike("F5");
  const reloaded = await until(async () => ((await js("window.__essaiF5 === 1").catch(() => true)) === false ? true : null), 40_000, "« F5 » ne recharge pas la page").catch((e) => e);
  await waitApp();
  await shellUp();
  check(reloaded === true && (await played("recharger")) === n + 1, "« F5 » recharge la page : c'est la coque qui le joue, comme « Ctrl+R »", reloaded instanceof Error ? reloaded.message : `joué ${(await played("recharger")) - n} fois`);
  // « Ctrl+F » ouvre la recherche de Pécule — celle d'un navigateur ne chercherait que dans ce que l'écran montre.
  const palette = () => js(`!!document.querySelector('[role="dialog"][aria-label="Rechercher"]')`);
  n = await played("recherche");
  await strike("Ctrl+F");
  const sought = await until(palette, 15_000, "« Ctrl+F » n'ouvre pas la recherche de Pécule").catch((e) => e);
  const frontAfter = await ask({ clavier: true });
  check(sought === true && (await played("recherche")) === n + 1 && (!real || frontAfter.devant === true), "« Ctrl+F » ouvre la recherche de Pécule, pas celle d'un navigateur : la fenêtre reste devant", sought instanceof Error ? sought.message : JSON.stringify(frontAfter));
  await screenImage("ctrl-f");
  if (await palette()) await js(`(document.querySelector('[role="dialog"][aria-label="Rechercher"]').parentElement.click(), 1)`);
  await until(async () => !(await palette()), 10_000, "la recherche ne se referme pas");
  if (WINDOWS && !real) return void console.log("  (pas de touche frappée pour de vrai sur cette machine : « Alt » et la lettre d'un menu ne sont pas joués)");

  // « Alt » et la lettre d'un menu l'ouvrent ; « Échap » le referme et rend le clavier à la page. Sous Windows,
  // c'est la coque qui l'ouvre, et elle le note ; sous Linux, c'est GTK, par la lettre que porte le titre : la
  // barre dit alors lequel de ses menus est ouvert.
  const letter = menuOf(await bar(), "Aller").lettre;
  const opened = async () => (LINUX ? (await bar()).menus.filter((m) => m.ouvert && m.titre === "Aller").length : (await journal("touche")).filter((j) => j.ouvre === letter).length);
  n = await opened();
  await strike(`Alt+${letter.toUpperCase()}`);
  // Le menu ouvert est bien celui de la lettre : la barre dit lequel, et l'essai l'attend.
  const open = await until(async () => ((await ask({ clavier: true })).menu && (await opened()) === n + 1 ? true : null), 8_000, "le menu ne s'ouvre pas").catch((e) => e);
  const openNow = async () => JSON.stringify({ ouvert: open instanceof Error ? open.message : open, clavier: await ask({ clavier: true }), ouverts: LINUX ? (await bar()).menus.filter((m) => m.ouvert).map((m) => m.titre) : undefined, vues: (await journal("touche")).slice(-3) });
  // Le passage au clavier français se joue sous le compositeur de KDE sans écran, où la lettre d'un menu, frappée
  // par la recette, ouvre toujours le premier de la barre — « Alt+I » y ouvre « Fichier » —, sur un clavier
  // américain comme sur un français (relevé le 10/12/2026, KWin 5.27) : ce bureau d'essai ne dit rien de la lettre
  // d'accès. Elle se juge sous X11 et sous le compositeur de GNOME, les deux autres passages ; sur un vrai Plasma,
  // elle ouvre le bon menu (relevé le même jour, KWin 6.8, clavier français). Ce passage dit ce qu'il a vu.
  if (FRENCH_KEYS) console.log(`  (« Alt » et la lettre d'un menu ne sont pas jugés sous ce compositeur sans écran : ${await openNow()})`);
  else check(open === true, `« Alt » et la lettre d'un menu (« ${letter.toUpperCase()} », pour « Aller ») l'ouvrent`, await openNow());
  await screenImage("menu-aller");
  for (let i = 0; i < 2 && (await ask({ clavier: true })).menu; i++) {
    await strike("Escape").catch(() => undefined);
    await sleep(500);
  }
  const shut = !(await ask({ clavier: true })).menu;
  // Un menu resté ouvert retiendrait la fenêtre : la recette le referme, et l'essai le dit.
  if (!shut) await ask({ "menu-ferme": true });
  await sleep(500);
  const back = await ask({ clavier: true });
  check(shut && back.page === true, "« Échap » le referme, et le clavier revient à la page", JSON.stringify(back));

  // Le menu du clic droit : WebView2, comme WebKitGTK, y met ce qu'un navigateur propose ; la coque n'y laisse que
  // ce qui touche au texte. Un bloc posé par l'essai au milieu de la page : son fond, puis un champ de saisie.
  await rightClicks(strike);

  // Les touches d'un navigateur : la fenêtre ne les laisse plus à WebView2 (`sans_touches_de_navigateur`, main.rs).
  // Aucune n'ouvre plus rien — ni recherche dans la page, ni dialogue, ni fenêtre —, et la page reste là. Sous
  // Linux, WebKitGTK n'en joue aucune de lui-même : c'est contrôlé de même.
  const toFront = async () => void (WINDOWS && (await ask({ devant: true })));
  await ask({ menu: "aller:/budget" });
  await waitScreen((p) => p === "/budget", "le budget ne s'ouvre pas");
  if (WINDOWS) console.log(`  (touches de navigateur : ${JSON.stringify((await journal("touches-de-navigateur")).at(-1) ?? null)})`);
  const loud = [];
  for (const key of ["F3", "Ctrl+G", "F7", "Ctrl+U", "Ctrl+S", "Ctrl+T", "Ctrl+H", "Ctrl+L", "Ctrl+D", "Ctrl+E", "Ctrl+Shift+P", "F12", "Ctrl+Shift+I"]) {
    try {
      await js("(window.__essaiTouche = 1, 1)");
      const before_ = await state();
      const r = await strike(key);
      await sleep(1_200);
      const k = await ask({ clavier: true });
      const after = await state();
      // Une fenêtre venue devant peut retenir la page : elle n'est interrogée que si rien n'est venu.
      const kept = k.devant && !k.menu ? await js("window.__essaiTouche === 1").catch(() => "?") : "?";
      if (k.devant === true && k.menu === false && kept === true && after.fenetres.length === before_.fenetres.length) continue;
      loud.push(key);
      await screenImage(`touche-${key.replace(/\W+/g, "-").toLowerCase()}`, 0);
      console.log(`  (relevé « ${key} », par ${r.chemin} : fenêtres ${before_.fenetres.length} → ${after.fenetres.length}, page ${kept === true ? "gardée" : kept === false ? "rechargée" : "illisible"}, clavier ${JSON.stringify(k)}, noté ${JSON.stringify(after.journal.slice(before_.journal.length))})`);
      if (k.menu) await ask({ "menu-ferme": true });
      // Ce qui s'est ouvert tient à la fenêtre de Pécule : « Échap » le referme.
      if (k.autre?.a_pecule) await strike("Escape").catch(() => undefined);
      await sleep(500);
      if (!(await ask({ clavier: true })).devant) await toFront();
      if (kept !== true) await waitApp().catch(() => undefined);
    } catch (e) {
      loud.push(`${key} (${e.message})`);
    }
  }
  check(loud.length === 0, "les touches d'un navigateur — chercher dans la page, l'enregistrer, en voir le code, ouvrir ses outils — n'ouvrent rien, et la page reste là", loud.join(", "));
  await toFront();
  await ask({ menu: "aller:/" });
  await waitScreen((p) => p === "/", "l'accueil ne revient pas après les touches d'un navigateur");

  // La page d'avant et celle d'après, comme on les demande à une fenêtre sans passer par un menu : les touches d'un
  // clavier qui les porte — la coque les joue, la page ne les reçoit plus —, puis les boutons du pouce d'une
  // souris. Un seul pas chaque fois, et sans recharger la page.
  await ask({ menu: "aller:/operations" });
  await waitScreen((p) => p === "/operations", "les opérations ne s'ouvrent pas");
  await ask({ menu: "aller:/budget" });
  await waitScreen((p) => p === "/budget", "le budget ne s'ouvre pas");
  await js("(window.__essaiPas = 1, 1)");
  const pace = async (act, to) => {
    const r = await act();
    const there = await waitScreen((p) => p === to, "").then(
      () => true,
      () => false,
    );
    // Un pas de trop se verrait ici : la page est la même un instant plus tard.
    await sleep(800);
    return { ok: there && (await screen()) === to && (await js("window.__essaiPas === 1").catch(() => false)) === true, r, ecran: await screen().catch(() => "?") };
  };
  const [backs, forwards] = [await played("precedente"), await played("suivante")];
  const keyBack = await pace(() => strike("BrowserBack").catch((e) => ({ erreur: e.message })), "/operations");
  const keyForward = await pace(() => strike("BrowserForward").catch((e) => ({ erreur: e.message })), "/budget");
  check(
    keyBack.ok && keyForward.ok && (await played("precedente")) === backs + 1 && (await played("suivante")) === forwards + 1,
    "les touches « page précédente » et « page suivante » d'un clavier mènent à l'écran d'avant, puis à celui d'après : la coque les joue, d'un seul pas",
    JSON.stringify({ retour: keyBack, avance: keyForward, vues: (await journal("touche")).slice(-2) }),
  );
  if (!keyForward.ok) {
    await ask({ menu: "aller:/budget" });
    await waitScreen((p) => p === "/budget", "le budget ne s'ouvre pas");
  }
  const thumb = (bouton) => async () => {
    if (!(await ask({ clavier: true })).devant) await toFront();
    return ask({ souris: bouton, sur: [0.5, 0.5] });
  };
  // Les boutons du pouce ne sont à personne dans la coque : WebView2 les joue de lui-même, et WebKitGTK aussi
  // (relevé le 09/12/2026 : les boutons 8 et 9 de GDK mènent d'un pas à la page d'avant et à celle d'après).
  if (NO_THUMB) console.log("  (boutons du pouce de la souris : pas cliqués sur cette machine, --sans-pouce)");
  else {
    const mouseBack = await pace(thumb("precedent"), "/operations");
    const mouseForward = await pace(thumb("suivant"), "/budget");
    console.log(`  (boutons du pouce de la souris : ${JSON.stringify({ retour: mouseBack, avance: mouseForward, joues: [(await played("precedente")) - backs - 1, (await played("suivante")) - forwards - 1] })})`);
    check(mouseBack.ok && mouseForward.ok, "les boutons du pouce d'une souris mènent à l'écran d'avant, puis à celui d'après, d'un seul pas et sans recharger", JSON.stringify({ retour: mouseBack, avance: mouseForward }));
  }
  await toFront();
  await ask({ menu: "aller:/" });
  await waitScreen((p) => p === "/", "l'accueil ne revient pas après la page d'avant et celle d'après");
}
/**
 * Sous Windows, le menu du clic droit : un clic de la souris de la machine sur le fond de la page, puis dans un
 * champ de saisie. `strike` frappe une touche — « Échap » referme le menu resté ouvert.
 */
async function rightClicks(strike) {
  await js(`(() => { const b = document.createElement("div"); b.id = "essai-clic"; b.style.cssText = "position:fixed;left:30%;top:30%;width:40%;height:40%;z-index:2147483647;background:#fff;color:#000"; b.innerHTML = '<input id="essai-champ" value="Camille" style="position:absolute;left:25%;top:50%;width:50%;height:20%;font-size:16px">'; document.body.append(b); return 1; })()`);
  const rightClick = async (sur, name) => {
    const seen = (await journal("clic-droit")).length;
    const r = await ask({ souris: "droit", sur });
    const menu = await until(async () => (await journal("clic-droit"))[seen] ?? null, 6_000, "").catch(() => null);
    await screenImage(name);
    // Un menu ouvert se referme avant la suite. Sous Linux, la recette dit si GTK en montre un : il est là quand
    // il reste de quoi le remplir, et « Échap » le referme.
    await sleep(LINUX ? 800 : 300);
    const shown = LINUX ? (await ask({ clavier: true })).menu : null;
    await strike("Escape").catch(() => undefined);
    await sleep(300);
    const left = LINUX ? (await ask({ clavier: true })).menu : null;
    if (left) await ask({ "menu-ferme": true });
    return { r, menu, ...(LINUX ? { ouvert: shown, reste_ouvert: left } : {}) };
  };
  const browserish = ["back", "forward", "stop", "reload", "saveAs", "print", "share", "inspectElement", "openLink", "openLinkInNewWindow", "saveLinkAs", "searchWeb", "unicode", "inputMethods", "other"];
  const onPage = await rightClick([0.5, 0.36], "clic-droit-fond");
  console.log(`  (clic droit sur le fond de la page : ${JSON.stringify(onPage)})`);
  check(onPage.menu != null && onPage.menu.reste.length === 0 && onPage.menu["clic-droit"].length > 0 && (!LINUX || onPage.ouvert === false), "un clic droit sur le fond de la page n'ouvre pas le menu d'un navigateur : rien de ce que le moteur de la fenêtre y proposait n'est gardé", JSON.stringify(onPage));
  const onField = await rightClick([0.5, 0.56], "clic-droit-champ");
  console.log(`  (clic droit dans un champ de saisie : ${JSON.stringify(onField)})`);
  check(onField.menu != null && onField.menu.reste.some((nom) => nom === "paste" || nom === "selectAll") && !onField.menu.reste.some((nom) => browserish.includes(nom)), "dans un champ de saisie, le menu du clic droit garde ce qui touche au texte, et rien d'un navigateur", JSON.stringify(onField));
  if (LINUX) check(onField.ouvert === true && onField.reste_ouvert === false, "… ce menu s'ouvre pour de bon, et « Échap » le referme", JSON.stringify(onField));
  await js(`(document.getElementById("essai-clic")?.remove(), 1)`);
  const afterClicks = await ask({ clavier: true });
  if (!afterClicks.devant) await ask({ devant: true });
}
/**
 * Sous Linux, « Ctrl » et la molette : c'est la fenêtre qui lit la molette, avant la page (`linux::molette`), dans
 * l'unité de GTK — un cran vaut 1, un pavé tactile annonce de petits pas. La molette est remise à GTK comme l'écran
 * lui remet la sienne, sans passer par la souris de la machine. La fenêtre est sur Réglages → Apparence, à 75 % ;
 * elle y revient.
 */
async function gtkWheelZoom(chosen) {
  const zoomIs = (z, why) => until(async () => ((await state()).zoom === z ? true : null), 10_000, why).catch((e) => e);
  const turned = async () => (await journal("molette")).length;
  // Ce que la page reçoit de la molette, et ce qu'elle en dirait à la fenêtre : rien, « Ctrl » tenu.
  await js(`(window.__essaiMolette = 1, window.__essaiRoues = 0, window.addEventListener("wheel", () => window.__essaiRoues++, { capture: true }), 1)`);
  const seen = () => js("window.__essaiRoues");
  const [told, before, scrolled] = [await said("molette"), await turned(), await js("window.scrollY")];
  const first = await ask({ molette: 1, ctrl: true });
  const up = await zoomIs(0.8, "un cran de molette vers le haut, « Ctrl » tenu, n'agrandit pas l'affichage");
  const shown = await until(async () => ((await chosen()) === "80 %" ? true : null), 10_000, "le réglage ne suit pas la molette").catch((e) => e);
  await ask({ molette: -1, ctrl: true });
  const down = await zoomIs(0.75, "un cran de molette vers le bas, « Ctrl » tenu, ne réduit pas l'affichage");
  check(
    first?.ok === true && up === true && down === true && shown === true && (await turned()) === before + 2 && (await held((k) => k.zoom === 0.75)).zoom === 0.75 && (await js("window.__essaiMolette === 1")),
    "« Ctrl » et la molette : un cran vers le haut agrandit l'affichage d'un palier, un cran vers le bas le réduit — le réglage suit, la taille est gardée, la page n'est pas rechargée",
    JSON.stringify({ first, up: String(up), down: String(down), shown: String(shown), pris: (await turned()) - before, zoom: (await state()).zoom }),
  );
  check((await seen()) === 0 && (await said("molette")) === told && (await js("window.scrollY")) === scrolled, "… c'est la fenêtre qui lit la molette : la page ne la reçoit pas, ne défile pas et ne demande rien", JSON.stringify({ recus: await seen(), dit: (await said("molette")) - told, defile: [scrolled, await js("window.scrollY")] }));
  // Les petits pas d'un pavé tactile — ou d'une souris sous Wayland, qui annonce les siens — s'ajoutent jusqu'à un
  // palier ; sans « Ctrl », la molette est à la page, qui défile, et rien ne change.
  const smallBefore = await turned();
  await ask({ molette: 9, ctrl: true, douce: 0.125 });
  const small = await zoomIs(0.8, "neuf petits pas de molette ne font pas un palier");
  await sleep(600);
  await ask({ molette: -1, ctrl: false });
  const free = await until(async () => ((await seen()) === 1 ? true : null), 5_000, "sans « Ctrl », la molette n'arrive pas à la page").catch((e) => e);
  check(
    small === true && (await turned()) === smallBefore + 1 && free === true && (await state()).zoom === 0.8,
    "… les petits pas d'un pavé tactile s'ajoutent jusqu'à un palier, un seul ; sans « Ctrl », la molette est laissée à la page et la taille ne bouge pas",
    JSON.stringify({ small: String(small), pris: (await turned()) - smallBefore, free: String(free), zoom: (await state()).zoom }),
  );
  // À toute taille de l'affichage, un cran vaut un palier : de 80 % à 125 %, puis retour — là où la page, sous
  // Windows, doit ramener ses points à la taille de l'affichage, GTK compte en crans.
  await sleep(600);
  const [climbed, descended] = [[], []];
  for (const z of [0.9, 1, 1.1, 1.25]) {
    await ask({ molette: 1, ctrl: true });
    climbed.push((await zoomIs(z, `un cran de molette ne mène pas à ${z}`)) === true ? z : (await state()).zoom);
  }
  for (const z of [1.1, 1, 0.9, 0.8, 0.75]) {
    await ask({ molette: -1, ctrl: true });
    descended.push((await zoomIs(z, `un cran de molette ne ramène pas à ${z}`)) === true ? z : (await state()).zoom);
  }
  check(JSON.stringify(climbed) === "[0.9,1,1.1,1.25]" && JSON.stringify(descended) === "[1.1,1,0.9,0.8,0.75]", "… et à toute taille de l'affichage : de 80 % à 125 % puis retour à 75 %, chaque cran de molette vaut un palier", JSON.stringify({ climbed, descended }));
  await until(async () => (await chosen()) === "75 %", 10_000, "le réglage ne suit pas la molette au retour");
  // Deux doigts qui s'écartent sur un pavé tactile : laissée faire, la vue grossit la page d'elle-même, hors des
  // paliers de Pécule et sans que rien n'en soit gardé. La fenêtre ne zoome jamais d'elle-même : le pincement est
  // retenu avant la vue (`linux::sans_pincement`). Le geste est remis à GTK comme un pavé tactile le lui remet.
  const grown = async () => js("[window.visualViewport ? window.visualViewport.scale : 1, window.innerWidth]");
  const [zoomBefore, pageBefore] = [(await state()).zoom, await grown()];
  const apart = await ask({ pincement: 1.6, sur: [0.5, 0.5] });
  await sleep(1_000);
  const pageApart = await grown();
  const closer = await ask({ pincement: 0.6, sur: [0.5, 0.5] });
  await sleep(1_000);
  const pageCloser = await grown();
  check(
    apart?.ok === true && closer?.ok === true && pageBefore[0] === 1 && JSON.stringify(pageApart) === JSON.stringify(pageBefore) && JSON.stringify(pageCloser) === JSON.stringify(pageBefore) && (await state()).zoom === zoomBefore,
    "un pincement du pavé tactile, doigts écartés puis resserrés, ne grossit ni ne réduit la page : la taille de l'affichage reste celle des paliers de Pécule",
    JSON.stringify({ avant: pageBefore, ecartes: pageApart, resserres: pageCloser, taille: (await state()).zoom, geste: [apart, closer] }),
  );
}
/** Ce que la page a dit à la fenêtre par une demande de fenêtre (`shellNote`, la relève rendue) : la coque le note. */
const said = async (what) => (await journal("dit")).filter((x) => x.dit === what).length;
/**
 * Demande une page et, dans le même tour, dit quelque chose à la fenêtre comme la page le fait sans geste de la
 * personne — par une demande de fenêtre (`window.open`). Une navigation, même refusée par la coque, chasserait le
 * chargement demandé : c'est ce que la 1.105.0 faisait au montage de sa coquille, et sa publication s'y est prise.
 * Ici la page doit arriver, rechargée, et la fenêtre avoir lu ce qui lui était dit.
 */
async function saidWhileLeaving(to, address, what) {
  const heard = await said(what);
  await js("(window.__essaiDit = 1, 1)");
  await js(`(location.assign(${JSON.stringify(origin + to)}), window.open(${JSON.stringify(address)}), 1)`);
  const landed = await until(async () => (await js("location.pathname + ' ' + (window.__essaiDit === 1)").catch(() => "")) === `${to} false`, 20_000, "la page demandée ne s'ouvre pas").catch((e) => e);
  return { landed: landed === true, heard: (await said(what)) - heard, page: await js("location.pathname").catch(() => "?") };
}
/**
 * Sous Windows, « Ctrl » et la molette : un cran agrandit ou réduit l'affichage d'un palier, comme « Ctrl++ » et
 * « Ctrl+- ». La page écoute la molette et demande le palier à la fenêtre, sans navigation (src/client/shellWheel.ts).
 * La fenêtre est sur Réglages → Apparence, à 75 % ; elle y revient. Les crans sont ceux que la page recevrait d'une
 * souris ; sur une machine que l'essai a pour lui, la molette de la machine est tournée pour de bon.
 */
async function wheelZoom(chosen) {
  const zoomIs = (z, why) => until(async () => ((await state()).zoom === z ? true : null), 10_000, why).catch((e) => e);
  // Ce que la page recevrait d'une souris : WebView2 compte un cran en points de la page, qui rapetissent quand
  // l'affichage grandit — 100 à 100 %, 133 à 75 %, 80 à 125 %. Les pas sont donnés ici pour un affichage à 100 %.
  const turn = async (steps, ctrl = true) => {
    const zoom = (await state()).zoom;
    return js(`(() => { let kept = 0; for (const d of ${JSON.stringify(steps.map((d) => d / zoom))}) kept += window.dispatchEvent(new WheelEvent("wheel", { deltaY: d, ctrlKey: ${ctrl}, cancelable: true, bubbles: true })) ? 0 : 1; return kept; })()`);
  };
  const told = await said("molette");
  await js("(window.__essaiMolette = 1, 1)");
  // Vers le haut : plus grand. La page retient le cran — un navigateur, lui, changerait sa propre taille.
  const taken = await turn([-100]);
  const up = await zoomIs(0.8, "un cran de molette vers le haut, « Ctrl » tenu, n'agrandit pas l'affichage");
  const shown = await until(async () => ((await chosen()) === "80 %" ? true : null), 10_000, "le réglage ne suit pas la molette").catch((e) => e);
  await turn([100]);
  const down = await zoomIs(0.75, "un cran de molette vers le bas, « Ctrl » tenu, ne réduit pas l'affichage");
  check(
    up === true && down === true && shown === true && taken === 1 && (await said("molette")) === told + 2 && (await held((k) => k.zoom === 0.75)).zoom === 0.75 && (await js("window.__essaiMolette === 1")),
    "« Ctrl » et la molette : un cran vers le haut agrandit l'affichage d'un palier, un cran vers le bas le réduit — la page le demande à la fenêtre sans navigation, le réglage suit, la taille est gardée",
    JSON.stringify({ up: String(up), down: String(down), shown: String(shown), taken, dit: (await said("molette")) - told, zoom: (await state()).zoom }),
  );
  // Les petits pas d'un pavé tactile s'ajoutent jusqu'à un palier ; sans « Ctrl », la molette fait défiler et rien ne change.
  const before = await said("molette");
  await turn(Array(9).fill(-12));
  const small = await zoomIs(0.8, "neuf petits pas de molette ne font pas un palier");
  const free = await turn([-100, -100], false);
  await sleep(800);
  check(
    small === true && (await said("molette")) === before + 1 && free === 0 && (await state()).zoom === 0.8,
    "… les petits pas d'un pavé tactile s'ajoutent jusqu'à un palier, un seul ; sans « Ctrl », la molette est laissée à la page et la taille ne bouge pas",
    JSON.stringify({ small: String(small), dit: (await said("molette")) - before, free, zoom: (await state()).zoom }),
  );
  await turn([100]);
  await zoomIs(0.75, "la taille ne revient pas à 75 %");
  // Dit pendant qu'une page est demandée : la page arrive, et la fenêtre a lu le cran.
  const leaving = await saidWhileLeaving("/reglages/apparence", "pecule-action://molette?v=plus", "molette");
  const stepped = await zoomIs(0.8, "le cran dit pendant qu'une page s'en va n'est pas lu");
  check(leaving.landed && leaving.heard === 1 && stepped === true, "… dit par une demande de fenêtre : une page demandée dans le même tour s'ouvre, et la fenêtre a lu le cran", JSON.stringify(leaving));
  await waitText("Taille de l'affichage");
  await until(async () => (await js("document.documentElement.dataset.peculeZoom ?? ''")) === "80", 15_000, "la fenêtre ne dit pas sa taille à la page");
  if (REAL_KEYS) {
    // La molette de la machine, « Ctrl » tenu, au milieu de la page : c'est WebView2 qui remet le geste à la page.
    await ask({ devant: true });
    const real = await ask({ molette: -1, ctrl: true });
    const realDown = await zoomIs(0.75, "la molette de la machine, « Ctrl » tenu, ne réduit pas l'affichage");
    const again = await ask({ molette: 1, ctrl: true });
    const realUp = await zoomIs(0.8, "la molette de la machine, « Ctrl » tenu, n'agrandit pas l'affichage");
    check(real?.ok === true && again?.ok === true && realDown === true && realUp === true, "sur cette machine, la molette de la souris tournée pour de bon, « Ctrl » tenu, réduit puis agrandit l'affichage d'un palier", JSON.stringify({ real, again, realDown: String(realDown), realUp: String(realUp), zoom: (await state()).zoom }));
    // Au-dessus de 100 %, un cran vaut moins de points pour la page (80 à 125 %) : il reste un palier, dans les deux
    // sens — de 80 % à 125 %, puis retour, la vraie molette tournée cran par cran.
    const climbed = [];
    for (const z of [0.9, 1, 1.1, 1.25]) {
      await ask({ molette: 1, ctrl: true });
      climbed.push((await zoomIs(z, `un cran de la vraie molette ne mène pas à ${z}`)) === true ? z : (await state()).zoom);
      if (climbed.at(-1) !== z) break;
    }
    const descended = [];
    if (climbed.at(-1) === 1.25)
      for (const z of [1.1, 1, 0.9, 0.8]) {
        await ask({ molette: -1, ctrl: true });
        descended.push((await zoomIs(z, `un cran de la vraie molette ne ramène pas à ${z}`)) === true ? z : (await state()).zoom);
        if (descended.at(-1) !== z) break;
      }
    check(JSON.stringify(climbed) === "[0.9,1,1.1,1.25]" && JSON.stringify(descended) === "[1.1,1,0.9,0.8]", "… et à toute taille de l'affichage : de 80 % à 125 % puis retour, chaque cran de la vraie molette vaut un palier", JSON.stringify({ climbed, descended }));
    // La taille revient à 80 %, quoi qu'il soit arrivé.
    for (let i = 0; i < 12 && (await state()).zoom > 0.8; i++) (await ask({ menu: "zoom-moins" }), await sleep(300));
    await zoomIs(0.8, "la taille ne revient pas à 80 %");
  } else console.log("  (la molette de la machine n'est tournée pour de bon que sur une machine que l'essai a pour lui, --clavier)");
  await turn([100]);
  await zoomIs(0.75, "la taille ne revient pas à 75 %");
  await until(async () => (await chosen()) === "75 %", 10_000, "le réglage ne revient pas à 75 %");
}
/** La coquille de Pécule est montée : avant elle, personne dans la page ne retient ce que le menu demande. */
const shellUp = async () => {
  await until(async () => (await js(`document.readyState === "complete" && !!document.querySelector("[data-menu] main")`)) === true, 40_000, "la coquille de Pécule ne s'affiche pas");
  // Ses écoutes sont posées un instant après elle.
  await sleep(800);
};
/**
 * Le menu « Fichier » — celui du Mac, celui de la fenêtre sous Windows et sous Linux : ses gestes — que la page nomme à la
 * fenêtre : celui qu'un foyer n'a pas reste grisé — et « Imprimer… », qui est à la coque. La fenêtre est sur
 * Pécule, session ouverte ; elle y revient, sur l'accueil. Le foyer en garde un compte tenu à la main.
 */
async function fileMenu() {
  const screen = () => js("location.pathname");
  const offered = async (title) => itemOf(await bar(), "Fichier", title)?.actif;
  const marked = () => js("window.__essaiFichier === 1");
  const kept = (key) => js(`localStorage.getItem(${JSON.stringify(key)})`);
  await ask({ menu: "aller:/" });
  await until(async () => (await screen()) === "/", 20_000, "l'accueil ne s'ouvre pas");
  await shellUp();
  await js("(window.__essaiFichier = 1, 1)");
  // Sous Windows, sur une machine à l'essai seul, les touches sont frappées pour de vrai, la fenêtre devant.
  const real = REAL_KEYS && (await ask({ devant: true }))?.devant === true;
  const strike = (title) => ask(WINDOWS ? { frappe: ["Fichier", title], reelle: real } : { frappe: ["Fichier", title] });

  // La lecture des banques : le geste du bouton de la barre du haut, et sa réponse.
  await js(`(window.__essaiLectures = 0, ((lire) => { window.fetch = (...a) => { if (String(a[0]?.url ?? a[0]).includes("/api/sync")) window.__essaiLectures++; return lire(...a); }; })(window.fetch.bind(window)), 1)`);
  const toasts = () => js(`[...document.querySelectorAll("[data-sonner-toast]")].map((x) => x.innerText.trim()).filter(Boolean).join(" | ")`);
  await ask({ menu: "synchroniser" });
  const read = await until(async () => ((await js("window.__essaiLectures")) === 1 && (await toasts()) ? true : null), 40_000, "la page ne lit pas les banques, ou n'en dit rien").catch((e) => e);
  check(read === true && (await marked()), "Fichier → « Synchroniser les banques » : la page lit les banques, une fois, et dit ce qui est arrivé — sans recharger", `${read instanceof Error ? read.message : ""} — demandes : ${await js("window.__essaiLectures")}, message : ${await toasts()}`);

  // Une conversation neuve : l'assistant s'ouvre, à côté de l'écran ou en plein écran selon la place, sans
  // reprendre la conversation que l'appareil gardait.
  const panel = () => js(`getComputedStyle(document.documentElement).getPropertyValue("--assistant-panel").trim()`);
  const full = () => js(`location.pathname === "/assistant" && document.documentElement.style.overflow === "hidden"`);
  const left = async () => (await screen()) === "/" && (await js("document.documentElement.style.overflow")) !== "hidden";
  const closed = await panel();
  await js(`(localStorage.setItem("pecule.assistant.thread", "999999"), 1)`);
  await ask({ menu: "conversation" });
  const opened = await until(async () => ((await full()) ? "plein écran" : (await panel()) !== closed ? "panneau" : null), 20_000, "« Nouvelle conversation » n'ouvre pas l'assistant").catch((e) => e);
  const fresh = await until(async () => ((await kept("pecule.assistant.thread")) === null ? true : null), 10_000, "la conversation gardée est reprise").catch((e) => e);
  check(typeof opened === "string" && fresh === true && (await marked()), `Fichier → « Nouvelle conversation » ouvre l'assistant (${opened}) sur une conversation neuve : celle que l'appareil gardait n'est pas reprise`, [opened, fresh].map(String).join(" · "));
  // L'assistant déjà ouvert, sur une conversation : la demande la quitte pour une neuve.
  await js(`(localStorage.setItem("pecule.assistant.thread", "999999"), 1)`);
  await ask({ menu: "conversation" });
  const again = await until(async () => ((await kept("pecule.assistant.thread")) === null ? true : null), 10_000, "l'assistant ouvert garde sa conversation").catch((e) => e);
  check(again === true && ((await full()) || (await panel()) !== closed), "… et, l'assistant déjà ouvert, elle repart d'une conversation neuve sans le refermer", String(again));
  await ask({ menu: "assistant" });
  await until(async () => (await left()) && (await panel()) === closed, 20_000, "l'assistant ne se referme pas");

  // « Nouvelle opération… » : elle s'écrit dans un compte tenu à la main. Le foyer n'en a pas : la page ne nomme pas
  // ce geste, et la fenêtre le grise plutôt que d'offrir un élément qui ne ferait rien.
  const manual = async () => (await jsAsync(`return (await fetch("/api/accounts")).json()`)).accounts.filter((a) => a.source === "manuel").length;
  check((await manual()) === 0 && (await offered("Nouvelle opération…")) === false, "sans compte tenu à la main, « Nouvelle opération… » est grisée : il n'y aurait rien à saisir", JSON.stringify([await manual(), await offered("Nouvelle opération…")]));
  const made = await jsAsync(`const r = await fetch("/api/bank/accounts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Espèces", kind: "courant", owner: "joint", balance: null }) }); return r.status`);
  // Le compte est créé hors de l'écran : la page l'apprend quand elle relit ses comptes — ici par la lecture des
  // banques, comme elle le fait d'elle-même après une création dans ses réglages. Elle n'a pas à être rechargée :
  // une liste gardée à l'instant sur l'appareil ne serait d'ailleurs pas relue.
  await ask({ menu: "synchroniser" });
  const named = await until(async () => ((await offered("Nouvelle opération…")) === true ? true : null), 40_000, "« Nouvelle opération… » reste grisée").catch((e) => e);
  check(made === 200 && named === true && (await marked()), "un compte tenu à la main arrive, la page relit ses comptes : elle nomme le geste à la fenêtre, et « Nouvelle opération… » est offerte — sans recharger", `${made} · ${named instanceof Error ? named.message : ""}`);
  const sheet = () => js(`!!document.querySelector('[role="dialog"][aria-label="Ajouter une opération"]')`);
  // Le bouton qui ferme une fiche dit sa touche sur ordinateur : « Fermer (Échap) ».
  const shut = async () => {
    await js(`(document.querySelector('[role="dialog"][aria-label="Ajouter une opération"] button[aria-label^="Fermer"]')?.click(), 1)`);
    await until(async () => !(await sheet()), 15_000, "la feuille de saisie ne se referme pas");
  };
  await ask({ menu: "operation" });
  const shown = await until(sheet, 30_000, "la feuille de saisie ne s'ouvre pas").catch((e) => e);
  check(shown === true && (await marked()) && (await screen()) === "/", "Fichier → « Nouvelle opération… » ouvre la feuille de saisie par-dessus l'écran où l'on est, sans recharger", shown instanceof Error ? shown.message : "");
  await capture("nouvelle-operation");
  await shut();
  // Le raccourci, frappé au clavier : au menu seul, la page ne l'écoute pas.
  const typed = await strike("Nouvelle opération…");
  const byKey = await until(sheet, 30_000, "le raccourci de « Nouvelle opération… » n'ouvre rien").catch((e) => e);
  check(typed?.ok === true && byKey === true, `son raccourci, frappé au clavier, l'ouvre aussi (touche « ${typed?.touche} » sur ce clavier, par ${typed?.chemin})`, JSON.stringify(typed));
  await shut();

  // « Imprimer… » : en recette, le dialogue d'impression du système ne s'ouvre pas — la coque note le geste, et la
  // page qu'elle imprimerait.
  const noted = (await journal("imprimer")).length;
  await ask({ menu: "imprimer" });
  await sleep(600);
  const print = await journal("imprimer");
  check(print.length === noted + 1 && print.at(-1)?.imprimer === "/" && (await js("document.documentElement.dataset.paper ?? null")) === null, "Fichier → « Imprimer… » : la coque note la page à imprimer ; en recette, rien ne s'ouvre et l'écran ne change pas", JSON.stringify(print.slice(-2)));
  if (IN_WINDOW) {
    // Sous Windows, WebView2 imprimerait de lui-même la page telle quelle — son menu, sa barre du haut — à
    // « Ctrl+P » : la coque prend la touche, et c'est l'écran rangé pour le papier qu'elle imprime. Sous Linux, la
    // touche est prise de même : elle n'arrive pas à la page.
    const struck = await strike("Imprimer…");
    const taken = await until(async () => ((await journal("imprimer")).length === noted + 2 ? true : null), 10_000, "« Ctrl+P » n'arrive pas à la coque").catch((e) => e);
    await sleep(600);
    const front = await ask({ clavier: true });
    check(struck?.ok === true && taken === true && (!real || (front.devant === true && front.autre === null)) && (await js("document.documentElement.dataset.paper ?? null")) === null, `« Ctrl+P », frappé au clavier, est pris par la coque (par ${struck?.chemin}) : ${WINDOWS ? "le dialogue de WebView2 ne s'ouvre pas de lui-même sur la page telle quelle" : "rien ne s'ouvre, et l'écran ne change pas"}`, JSON.stringify({ struck, taken: String(taken), front }));
    // « Ctrl+Maj+N » : une conversation neuve, par la touche.
    await js(`(localStorage.setItem("pecule.assistant.thread", "999999"), 1)`);
    const talk = await strike("Nouvelle conversation");
    // La conversation gardée est quittée d'abord, l'assistant prend l'écran ensuite : les deux s'attendent.
    const fresh2 = await until(async () => ((await kept("pecule.assistant.thread")) === null ? true : null), 15_000, "le raccourci de « Nouvelle conversation » n'ouvre rien").catch((e) => e);
    const opened2 = await until(async () => ((await full()) ? "plein écran" : (await panel()) !== closed ? "panneau" : null), 20_000, "le raccourci de « Nouvelle conversation » n'ouvre pas l'assistant").catch((e) => e);
    check(talk?.ok === true && fresh2 === true && typeof opened2 === "string", `le raccourci de « Nouvelle conversation », frappé au clavier, ouvre l'assistant (${opened2}) sur une conversation neuve`, JSON.stringify({ talk, fresh: String(fresh2), ouvert: String(opened2) }));
    await ask({ menu: "assistant" });
    await until(async () => (await left()) && (await panel()) === closed, 20_000, "l'assistant ne se referme pas");
  }
  // Le thème de l'écran est celui de la machine tant que rien n'est choisi : clair ici, sombre là.
  const [theme, look] = [await kept("pecule.theme"), await js("document.documentElement.dataset.theme ?? null")];
  // Sous Linux, ce que GTK tient pour l'appli — le sombre qu'elle préfère ou non : c'est lui que la barre de menus
  // prend et que la vue annonce à sa page — et ce que la page en apprend, avant que rien ne soit choisi.
  const gtk = async () => (await ask({ allure: true })).sombre ?? null;
  const announced = () => js(`matchMedia("(prefers-color-scheme: dark)").matches`).catch(() => null);
  const gtkBefore = LINUX ? await gtk() : null;
  // Un message de l'appli encore là quand on imprime — « Tout est à jour », après une lecture des banques — ne
  // s'imprime pas sur l'écran.
  await ask({ menu: "synchroniser" });
  await until(async () => ((await toasts()) ? true : null), 40_000, "la lecture des banques ne dit rien").catch(() => null);
  check((await printed("ecran", false, false, true)) === true, "l'écran s'imprime dans un fichier : prévenue par la fenêtre, la page se range à la largeur de la feuille, en clair, sans le message que l'appli montrait, puis retrouve son allure");
  // Le sens couché choisi dans le dialogue : la page ne l'apprend pas, elle reste rangée pour la feuille debout.
  check((await printed("ecran-couche", false, true)) === true, "une feuille tournée après coup, comme par le dialogue, s'imprime couchée, et la page retrouve son allure");
  // Sous Linux, l'impression ne commence qu'une fois le dialogue validé : c'est le vrai dialogue qui se joue.
  if (REAL_DIALOG) await gtkPrintDialog();
  else if (LINUX) console.log("  (le vrai dialogue d'impression n'est pas ouvert : « --dialogue-reel », sur une machine à l'essai seul)");
  // En thème sombre : le papier reste clair, et l'écran retrouve son thème.
  await js(`(localStorage.setItem("pecule.theme", "sombre"), 1)`);
  await ask({ menu: "recharger" });
  await until(async () => (await js("document.documentElement.dataset.theme").catch(() => null)) === "dark", 40_000, "le thème sombre n'est pas pris");
  await shellUp();
  // Dans une fenêtre qui porte sa barre de menus, sous sa barre de titre : elle prend le sombre de Pécule, que la
  // page lui dit sans geste, le garde pour sa prochaine ouverture, et écrit sur la page l'allure qu'elle porte.
  const worn = () => js("document.documentElement.dataset.peculeAllure ?? null").catch(() => undefined);
  if (IN_WINDOW) {
    const dark = await until(async () => ((await windowOf("main"))?.sombre === true && (await worn()) === "sombre" ? true : null), 20_000, "").catch(() => false);
    const saved = await held((k) => k.allure === "sombre");
    check(dark === true && saved.allure === "sombre" && (await journal("allure")).at(-1)?.allure === "sombre" && (await journal("dit")).some((j) => j.dit === "allure"), `en thème sombre, la fenêtre prend l'allure sombre — ${LINUX ? "sa barre de menus" : "sa barre de titre, sa barre de menus"} —, que la page lui dit sans geste ; elle la garde pour sa prochaine ouverture`, JSON.stringify({ fenetre: (await windowOf("main"))?.sombre, page: await worn(), gardee: saved.allure ?? null, journal: (await journal("allure")).slice(-2) }));
    if (real) await screenImage("allure-sombre", 800);
  }
  if (LINUX) {
    // Sous Linux, l'allure de la fenêtre est le sombre que GTK préfère pour l'appli : sa barre de menus le prend, et
    // la vue l'annonce à sa page.
    const taken = await until(async () => ((await gtk()) === true && (await announced()) === true ? true : null), 10_000, "").catch(() => false);
    check(taken === true, "… c'est le sombre que GTK tient alors pour l'appli — sa barre de menus le prend —, et que la vue annonce à sa page", JSON.stringify({ gtk: await ask({ allure: true }), annonce: await announced() }));
    await capture("allure-sombre");
    // Le bureau passe au clair pendant que Pécule est en sombre : la bibliothèque de la fenêtre donne alors le thème
    // du bureau à toute l'appli. La coque redonne le sien à ses fenêtres.
    const again = (await journal("allure-reprise")).length;
    const told = desktopSays(false);
    const kept = told === null ? await until(async () => ((await journal("allure-reprise")).length > again && (await gtk()) === true && (await announced()) === true ? true : null), 15_000, "").catch(() => false) : false;
    check(kept === true && (await windowOf("main"))?.sombre === true && (await js("document.documentElement.dataset.theme ?? null")) === "dark", "le bureau passe au clair pendant que Pécule est en sombre : la fenêtre garde le sombre que Pécule a choisi", JSON.stringify({ signal: told, reprises: (await journal("allure-reprise")).slice(again), gtk: await ask({ allure: true }), annonce: await announced() }));
  }
  check((await printed("ecran-sombre", true)) === true, "en thème sombre, le papier reste clair et l'écran retrouve son thème");
  await js(theme === null ? `(localStorage.removeItem("pecule.theme"), 1)` : `(localStorage.setItem("pecule.theme", ${JSON.stringify(theme)}), 1)`);
  await ask({ menu: "recharger" });
  await until(async () => (await js("document.documentElement.dataset.theme ?? null").catch(() => undefined)) === look, 40_000, "le thème d'avant n'est pas rendu");
  await waitApp();
  await shellUp();
  if (IN_WINDOW) {
    // Rendue au réglage d'avant — celui du système, tant que rien n'est choisi —, la fenêtre reprend l'allure du système.
    const wanted = theme ?? "auto";
    const back = await until(async () => ((await worn()) === wanted ? true : null), 20_000, "").catch(() => false);
    const saved = await held((k) => k.allure === wanted);
    // Sous Windows, la fenêtre dit elle-même le clair ou le sombre du système ; sous Linux, c'est GTK qui le tient
    // (contrôlé juste après).
    const system = (await windowOf("main"))?.sombre;
    check(back === true && saved.allure === wanted && (LINUX || wanted !== "auto" || system === (look === "dark")), "le thème rendu, la fenêtre reprend l'allure d'avant : celle du système tant que Pécule le suit", JSON.stringify({ page: await worn(), gardee: saved.allure ?? null, fenetre: system, ecran: look }));
  }
  if (LINUX && theme === null) {
    // Pécule suit le système : GTK reprend pour l'appli ce qu'il préférait, et la page suit le bureau quand il change —
    // sans qu'elle ait rien à dire à sa fenêtre, qui porte toujours « celle du système ».
    const rendered = await until(async () => ((await gtk()) === gtkBefore ? true : null), 10_000, "").catch(() => false);
    check(rendered === true && (await announced()) === (look === "dark"), "… et GTK reprend pour l'appli ce qu'il préférait avant que Pécule choisisse", JSON.stringify({ avant: gtkBefore, gtk: await ask({ allure: true }), annonce: await announced(), ecran: look }));
    const asked = (await journal("allure")).length;
    // L'écran passe au sombre avec le bureau, puis au clair avec lui. Ce qu'il montre alors n'est pas toujours ce
    // qu'il montrait au départ : sur un bureau sombre par préférence, il était sombre et passe au clair (relevé le
    // 10/12/2026 sous KDE Plasma, en Breeze sombre : l'essai y attendait qu'il reste sombre, et échouait à tort).
    // Il ne reste sombre que dans une session dont le thème de GTK est sombre par son nom, que ce signal ne change
    // pas : là où GTK ne préférait pas le sombre au départ, c'est ce que l'écran montrait ; ailleurs, le nom le dit.
    const named = process.env.GTK_THEME || (await ask({ allure: true })).theme || "";
    const lightLook = gtkBefore === true ? (/(-dark|:dark)$/i.test(named) ? "dark" : "light") : look;
    const seen = async (dark) => until(async () => ((await gtk()) === dark && (await js("document.documentElement.dataset.theme ?? null")) === (dark ? "dark" : lightLook) ? true : null), 15_000, "").catch(() => false);
    const [toldDark, wentDark] = [desktopSays(true), await seen(true)];
    await capture("allure-du-bureau-sombre");
    const [toldLight, wentLight] = [desktopSays(false), await seen(false)];
    check(toldDark === null && wentDark === true && toldLight === null && wentLight === true && (await worn()) === "auto" && (await journal("allure")).length === asked, "tant que Pécule suit le système, le bureau qui passe au sombre, puis au clair, y fait passer la fenêtre et son écran", JSON.stringify({ signaux: [toldDark, toldLight], sombre: wentDark, clair: wentLight, attendu: lightLook, page: await worn(), gtk: await ask({ allure: true }), ecran: await js("document.documentElement.dataset.theme ?? null") }));
    // Le bureau rendu à ce qu'il disait : la suite de l'essai retrouve l'écran d'avant.
    if (gtkBefore === true) desktopSays(true);
    await until(async () => (await js("document.documentElement.dataset.theme ?? null")) === look, 15_000, "l'écran ne retrouve pas le thème du bureau");
  }
  if (WINDOWS) await depositMenu(real);
  if (real) await printDialog();
}
/**
 * Sous Windows, « Déposer un document… » : la page ouvre son choix de fichiers — ce que la coque lui demande comme
 * le geste d'une personne, ce qu'un navigateur exige pour l'ouvrir (`PAR_UN_GESTE`, menus.rs). En recette, la coque note la
 * demande et ne la joue pas : rien ne s'ouvre sur l'écran de personne. Sur une machine à l'essai seul, l'essai arme
 * le vrai dialogue de Windows : il s'ouvre, par l'élément du menu puis par sa touche, et « Échap » le referme. La
 * fenêtre est sur l'accueil, et y reste.
 */
async function depositMenu(real) {
  const asked = async () => (await journal("choix-de-fichiers")).map((x) => x["choix-de-fichiers"]);
  // Sa propre marque : celle de l'essai d'avant ne survit pas aux rechargements du thème sombre.
  await js("(window.__essaiDeposer = 1, 1)");
  const still = async () => (await js("location.pathname")) === "/" && (await js("window.__essaiDeposer === 1")) === true;
  const before = (await asked()).length;
  await ask({ menu: "depot" });
  const noted = await until(async () => ((await asked()).length === before + 1 ? true : null), 15_000, "la coque ne note pas la demande").catch((e) => e);
  await sleep(1_000);
  const quiet = await ask({ clavier: true });
  check(
    noted === true && (await asked()).at(-1)?.reel === false && (quiet.autre ?? null) === null && (await still()),
    "Fichier → « Déposer un document… » : en recette, la coque note la demande et ne la joue pas — aucun dialogue ne s'ouvre, l'écran ne bouge pas",
    `${noted instanceof Error ? noted.message : JSON.stringify((await asked()).at(-1))} · ${JSON.stringify(quiet)}`,
  );
  if (!real) return void console.log("  (le vrai choix de fichiers de Windows ne s'ouvre que sur une machine que l'essai a pour lui, --clavier)");
  const ways = [
    ["choisi dans le menu", () => ask({ menu: "depot" })],
    ["demandé par sa touche, « Ctrl+O », frappée au clavier", () => ask({ frappe: ["Fichier", "Déposer un document…"], reelle: true })],
  ];
  for (const [how, act] of ways) {
    await ask({ devant: true });
    const armed = await ask({ "panneau-reel": true });
    const done = await act();
    const dialog = armed?.ok ? await until(async () => ((k) => (k.autre ? k : null))(await ask({ clavier: true })), 12_000, "").catch(() => null) : null;
    if (how === ways[0][0]) await screenImage("deposer-dialogue", 1_500);
    const shut = dialog ? await escapeDialog() : false;
    check(
      armed?.ok === true && (await asked()).at(-1)?.reel === true && dialog?.autre?.a_pecule === true && shut,
      `sur cette machine, « Déposer un document… » ${how} ouvre pour de bon le choix de fichiers de Windows, tenu par la fenêtre de Pécule ; « Échap » le referme`,
      JSON.stringify({ armed, done, dialog: dialog ?? (await ask({ clavier: true })), shut, refus: (await journal("geste-refuse")).slice(-1) }),
    );
  }
  check(await still(), "… sans rien choisir : l'écran ne bouge pas, rien n'est pris", String(await js("location.pathname")));
  await ask({ devant: true });
}
/**
 * Sous Linux, sur une machine à l'essai seul (« --dialogue-reel ») : le vrai dialogue d'impression de GTK, ouvert
 * comme par « Imprimer… » hors recette. L'impression n'y commence qu'une fois le dialogue validé : d'ici là, la page
 * garde l'allure du papier parce que la coque la lui redit — sans nouvelle, elle la rendrait d'elle-même au bout de
 * huit secondes (src/client/print.ts), et c'est l'écran avec son menu qui s'imprimerait. Tant qu'il est ouvert, la
 * coque ne répond à rien : c'est elle qui le referme, et l'essai n'attend que des fichiers. Deux passages : dix
 * secondes puis validé, l'imprimante « fichier » choisie d'avance — l'écran s'imprime, rangé ; puis abandonné — la
 * page retrouve son allure sans qu'aucune impression soit partie.
 */
async function gtkPrintDialog() {
  const file = path.join(work, "dialogue.pdf");
  rmSync(file, { force: true });
  // Ce que la page voit passer, et combien de fois elle a rendu l'allure du papier.
  const watch = () =>
    js(
      `(window.__essaiDialogue = { vus: [], rendus: 0 }, window.__essaiDialogueSuivi ??= (["pecule-impression", "beforeprint", "afterprint"].forEach((n) => addEventListener(n, () => window.__essaiDialogue.vus.push({ n, t: Math.round(performance.now()), papier: document.documentElement.dataset.paper ?? null }))), new MutationObserver(() => { if (!("paper" in document.documentElement.dataset)) window.__essaiDialogue.rendus += 1; }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-paper"] }), true), 1)`,
    );
  const back = () => until(async () => ((await js("document.documentElement.dataset.paper ?? null").catch(() => undefined)) === null ? true : null), 30_000, "la page ne retrouve pas son allure").catch((e) => e);
  const [wide, done] = [await js(`document.querySelector(".shell-page")?.clientWidth ?? null`), (await journal("imprime")).length];
  // Validé, après dix secondes : plus que le temps au bout duquel la page renonce.
  await watch();
  const asked = await ask({ "imprimer-dialogue": file, apres: 10_000 });
  await sleep(4_000);
  if (shots && !screenShot(path.join(shots, `${String(++shot).padStart(2, "0")}-ecran-dialogue-impression.png`))) console.log("  (image de l'écran « dialogue d'impression » impossible)");
  const written = await until(() => (existsSync(file) && statSync(file).size > 1_000 ? true : null), 60_000, "aucun fichier n'est écrit").catch((e) => e);
  const over = await back();
  const seen = await js("window.__essaiDialogue");
  const names = seen.vus.map((e) => e.n);
  const [first, started] = [seen.vus[0], seen.vus.find((e) => e.n === "beforeprint")];
  const sheets = written === true ? [...readFileSync(file).toString("latin1").matchAll(/\/MediaBox\s*\[\s*[\d.]+\s+[\d.]+\s+([\d.]+)\s+([\d.]+)\s*\]/g)].map((m) => [Number(m[1]), Number(m[2])]) : [];
  check(
    asked?.ok === true &&
      written === true &&
      readFileSync(file).subarray(0, 5).toString() === "%PDF-" &&
      over === true &&
      // Prévenue, prévenue de nouveau tant que le dialogue est ouvert, puis l'impression, et rien d'autre.
      /^pecule-impression(,pecule-impression){2,},beforeprint,afterprint$/.test(names.join()) &&
      started.t - first.t >= 9_000 &&
      seen.vus.slice(0, -1).every((e) => e.papier === "") &&
      seen.rendus === 1 &&
      (await journal("imprime")).length === done + 1 &&
      (await journal("imprime")).at(-1)?.imprime === true &&
      (await js(`document.querySelector(".shell-page")?.clientWidth ?? null`)) === wide,
    "le vrai dialogue d'impression, validé après dix secondes : la page garde l'allure du papier tant qu'il est ouvert, l'écran s'imprime rangé pour la feuille, et la page retrouve son allure",
    JSON.stringify({ asked, written: String(written), over: String(over), seen, sheets, refus: (await journal("imprimer-refuse")).slice(-1), fin: (await journal("imprime")).slice(-1) }),
  );
  if (written === true) console.log(`  (dialogue validé : ${statSync(file).size} octets, ${sheets.length ? `${sheets.length} feuille(s) de ${sheets[0].join(" × ")} points` : "feuilles non lues dans le fichier"}, ${names.filter((n) => n === "pecule-impression").length} annonces en ${started ? started.t - first.t : "?"} ms)`);
  // Abandonné : aucune impression ne part, et la page retrouve son allure.
  rmSync(file, { force: true });
  await watch();
  const again = await ask({ "imprimer-dialogue": true, apres: 2_500 });
  await sleep(5_000);
  const left = await back();
  const quiet = await js("window.__essaiDialogue");
  check(
    again?.ok === true && left === true && quiet.vus.map((e) => e.n).join() === "pecule-impression,afterprint" && quiet.rendus === 1 && !existsSync(file) && (await journal("imprime")).length === done + 1 && (await js(`document.querySelector(".shell-page")?.clientWidth ?? null`)) === wide,
    "le dialogue d'impression abandonné : aucune impression ne part, et la page retrouve son allure",
    JSON.stringify({ again, left: String(left), quiet, refus: (await journal("imprimer-refuse")).slice(-1), fin: (await journal("imprime")).slice(-1) }),
  );
}
/**
 * Sous Windows, sur une machine à l'essai seul : le vrai dialogue d'impression de WebView2, une fois — ouvert comme
 * par « Imprimer… » hors recette, vu à l'écran, puis refermé par « Échap ». Tant qu'il est ouvert, la page ne répond
 * pas (`window.print()` la retient) : seule la coque est interrogée. La fenêtre est sur l'accueil, devant.
 */
async function printDialog() {
  await js(
    `(window.__essaiDialogue = [], ["pecule-impression", "beforeprint", "afterprint"].forEach((n) => addEventListener(n, () => window.__essaiDialogue.push({ n, papier: document.documentElement.dataset.paper ?? null, large: document.documentElement.style.getPropertyValue("--paper"), bords: document.documentElement.dataset.paperDialog ?? null, feuille: getComputedStyle(document.body).page }), { once: true })), 1)`,
  );
  await ask({ devant: true });
  const asked = await ask({ "imprimer-dialogue": true });
  // Le dialogue est une fenêtre de WebView2 qui tient à celle de Pécule, ou se dessine dans la sienne.
  const dialog = asked?.ok ? await until(async () => ((k) => (k.autre ? k : null))(await ask({ clavier: true })), 12_000, "").catch(() => null) : null;
  await screenImage("imprimer-dialogue", 4_000);
  console.log(`  (dialogue d'impression : demandé ${JSON.stringify(asked)}, devant ${JSON.stringify(dialog ?? (await ask({ clavier: true })))}, refus ${JSON.stringify((await journal("imprimer-refuse")).slice(-1))})`);
  let shut = false;
  for (let i = 0; i < 3 && !shut; i++) {
    const r = await ask({ frappe: "Escape", reelle: true });
    await sleep(1_500);
    const k = await ask({ clavier: true });
    shut = r?.chemin === "le clavier de la machine" && k.devant === true && k.autre === null;
  }
  // La page répond-elle de nouveau ? Sinon le dialogue la retient encore : la fenêtre repart sur l'accueil.
  const answers = (await js("1 + 1").catch(() => null)) === 2;
  if (!answers) {
    await ask({ naviguer: `${origin}/` });
    await waitApp().catch(() => undefined);
  }
  const over = answers ? await until(async () => ((await js("window.__essaiDialogue.length")) === 3 && (await js("document.documentElement.dataset.paper ?? null")) === null ? true : null), 20_000, "la page ne retrouve pas son allure").catch((e) => e) : new Error("la page ne répond plus");
  const seen = answers ? await js("window.__essaiDialogue") : [];
  check(
    asked?.ok === true && shut && over === true && seen.map((e) => e.n).join() === "pecule-impression,beforeprint,afterprint" && seen[1]?.papier === "" && seen[1]?.large === "638px" && seen[2]?.papier === null,
    "le vrai dialogue d'impression s'ouvre sur l'écran rangé pour le papier (une feuille A4 debout) ; « Échap » le referme, et l'écran retrouve son allure",
    JSON.stringify({ asked, dialog, shut, answers, over: String(over), seen }),
  );
  // Le dialogue écrirait sur chaque feuille la date, le titre et l'adresse de la page : la page lui prend les bords
  // de la feuille le temps de l'impression (`@page dialogue`, src/styles/impression.css). Ce que le dialogue montre
  // se lit sur l'image de l'écran.
  check(seen[1]?.bords === "" && seen[1]?.feuille === "dialogue" && seen[2]?.bords === null, "… et la page réclame les bords de la feuille le temps de l'impression : ni date, ni titre, ni adresse écrits par la fenêtre", JSON.stringify(seen));
  await ask({ devant: true });
  await shellUp().catch(() => undefined);
}
/** Le lot que le Coffre montre, d'après l'adresse de la page. */
const lotOf = async () => Number(new URLSearchParams(await js("location.search")).get("lot")) || null;
/** Le lot ouvert par un dépôt, une fois ses fichiers envoyés : leurs chemins, et ceux que l'import n'a pas pris. */
const lotAfter = async (not) => {
  const id = await until(async () => {
    const lot = await lotOf();
    return lot && !not.includes(lot) ? lot : null;
  }, 40_000, "le lot du dépôt ne s'ouvre pas");
  const lot = await until(async () => {
    const seen = await jsAsync(`return (await fetch("/api/imports/${id}")).json()`);
    return Array.isArray(seen.items) && seen.items.length > 0 && seen.items.every((i) => i.status !== "envoi") ? seen : null;
  }, 60_000, "les fichiers du lot ne sont pas envoyés");
  return { id, paths: lot.items.filter((i) => i.status !== "ignore").map((i) => i.path).sort(), left: lot.items.filter((i) => i.status === "ignore").map((i) => i.path) };
};
/**
 * Un document déposé : « Déposer un document… » du menu « Fichier », des fichiers remis à l'appli comme glissés sur
 * son icône du Dock (`{ deposer }`), et des fichiers glissés sur la fenêtre comme depuis le Finder (`{ glisser }` :
 * la vue web reçoit ce que macOS lui en dirait, sans la souris). En recette, le choix de fichiers du système ne
 * s'ouvre jamais : la coque note la question de la page. La fenêtre est sur Pécule, session ouverte ; elle revient
 * à l'accueil, et les lots de l'essai sont annulés.
 * Sous Linux, c'est le même chemin — la coque répond au choix de fichiers de WebKitGTK —, et le glisser est un vrai
 * glisser de GTK, qui porte de vrais fichiers : il prend la souris de la session le temps du geste, et ne se joue
 * donc que sur une machine à l'essai seul (`DRAGS`).
 */
async function deposits() {
  const screen = () => js("location.pathname + location.search");
  const home = async () => {
    await ask({ menu: "aller:/" });
    await until(async () => (await screen()) === "/", 20_000, "l'accueil ne s'ouvre pas");
    await shellUp();
    await js("(window.__essaiDepot = 1, 1)");
  };
  const marked = () => js("window.__essaiDepot === 1");
  const asked = async () => (await journal("choix-de-fichiers")).length;
  const given = async () => (await journal("depot-rendu")).map((x) => x["depot-rendu"]);
  await home();

  // « Déposer un document… » : la page ouvre son choix de fichiers. En recette, la coque le note et n'ouvre rien.
  const before = await asked();
  await ask({ menu: "depot" });
  const first = await until(async () => ((await asked()) === before + 1 ? true : null), 15_000, "la page n'ouvre pas son choix de fichiers").catch((e) => e);
  const question = (await journal("choix-de-fichiers")).at(-1)?.["choix-de-fichiers"];
  check(first === true && question?.plusieurs === true && question?.dossiers === false && (await screen()) === "/" && (await marked()), "Fichier → « Déposer un document… » : la page ouvre son choix de fichiers, pour plusieurs ; en recette rien ne s'ouvre, et l'écran ne bouge pas", `${first instanceof Error ? first.message : ""} ${JSON.stringify(question)}`);
  const typed = await ask({ frappe: ["Fichier", "Déposer un document…"] });
  const second = await until(async () => ((await asked()) === before + 2 ? true : null), 15_000, "le raccourci de « Déposer un document… » ne demande rien").catch((e) => e);
  check(typed?.ok === true && second === true, `son raccourci, frappé au clavier, le demande aussi (touche « ${typed?.touche} » sur ce clavier, par ${typed?.chemin})`, JSON.stringify(typed));

  // La coque est passée devant le choix de fichiers en gardant derrière elle celui du système : sans lui, plus aucun
  // « Choisir des fichiers » de l'appli n'ouvrirait rien.
  check((await journal("panneau")).at(-1)?.panneau === true, "la coque répond au choix de fichiers en gardant derrière elle le panneau du système", JSON.stringify(await journal("panneau")));
  let questions = before + 2;
  if (REAL_PANEL || REAL_DIALOG) {
    // Sur cette machine jetable, une question va pour de bon jusqu'au panneau du système — le chemin de tout choix
    // de fichiers de l'appli —, que la coque referme comme par « Annuler » : la page reprend la main.
    const armed = await ask({ "panneau-reel": true });
    await ask({ menu: "depot" });
    questions += 1;
    const real = await until(async () => (await journal("panneau-reel").catch(() => [])).find((x) => x["panneau-reel"].vu !== undefined)?.["panneau-reel"] ?? null, 60_000, "le panneau du système ne s'est pas ouvert, ou n'a pas été refermé").catch((e) => e);
    const alive = await until(async () => (await js("1 + 1").catch(() => null)) === 2, 30_000, "la page ne répond plus après le panneau").catch((e) => e);
    const asking = (await journal("choix-de-fichiers")).at(-1)?.["choix-de-fichiers"];
    const forced = (await journal("panneau-reel")).some((x) => x["panneau-reel"].secours);
    check(armed?.ok === true && asking?.reel === true && real?.vu === true && real.plusieurs === true && real.dossiers === false && !forced && alive === true, "sur cette machine, le choix de fichiers va pour de bon jusqu'au panneau du système, qui s'ouvre pour plusieurs fichiers ; refermé comme par « Annuler », la page reprend la main", `${JSON.stringify(armed)} · ${JSON.stringify(asking)} · ${real instanceof Error ? real.message : JSON.stringify(real)} · secours ${forced} · ${alive instanceof Error ? alive.message : alive}`);
    check((await screen()) === "/" && (await marked()) && (await asked()) === questions, "… sans rien choisir : l'écran ne bouge pas, rien n'est pris", `${await screen()} · ${await asked()} question(s)`);
  }

  // Des fichiers et un dossier remis à l'appli, comme glissés sur son icône du Dock : la coque demande le geste à la
  // page, et répond à son choix de fichiers par ceux qui ont été remis. Rien d'un fichier ne passe par la coque.
  const dir = path.join(work, "depot");
  const note = (name, content) => {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    writeFileSync(path.join(dir, name), content);
    return path.join(dir, name);
  };
  const one = note("note-seule.txt", "Une note d'essai : rien de réel.\n");
  note("Papiers/a.txt", "La première note du dossier.\n");
  note("Papiers/2026/a.txt", "Une autre note, du même nom, dans un sous-dossier.\n");
  note("Papiers/.DS_Store", "x");
  const rendered = (await given()).length;
  const handed = await ask({ deposer: [one, path.join(dir, "Papiers")] });
  const lot = await lotAfter([]).catch((e) => e);
  check(handed?.fichiers === 3 && JSON.stringify((await given()).slice(rendered)) === "[3]" && JSON.stringify(lot.paths) === JSON.stringify(["a (2).txt", "a.txt", "note-seule.txt"]) && (await marked()), "des fichiers et un dossier remis à l'appli, comme glissés sur son icône : la page les reçoit — ceux du dossier compris, sans son fichier technique, deux du même nom distingués — et ouvre leur lot au Coffre, sans recharger", `${JSON.stringify(handed)} · rendus ${JSON.stringify((await given()).slice(rendered))} · ${lot instanceof Error ? lot.message : JSON.stringify(lot)}`);
  check((await asked()) === questions, "… sans que le choix de fichiers du système soit demandé : la coque a répondu à sa place", `${await asked()} question(s), ${questions} attendue(s)`);
  await capture("depot-lot");

  // Hors d'une page de Pécule — l'écran du lieu —, des fichiers remis attendent : rien n'est demandé à cet écran.
  // De retour devant Pécule, la page dit ce qu'elle sait faire, et ils lui sont remis.
  await ask({ menu: "changer" });
  await until(async () => (await text().catch(() => "")).includes("Y rester"), 30_000, "l'écran du lieu ne s'ouvre pas");
  await sleep(600);
  const waiting = await ask({ deposer: [one] });
  await sleep(2_000);
  check(waiting?.fichiers === 1 && (await given()).length === rendered + 1 && (await asked()) === questions && itemOf(await bar(), "Fichier", "Déposer un document…")?.actif === false, "sur l'écran du lieu, « Déposer un document… » est grisé et des fichiers remis attendent : rien n'est demandé à cet écran", JSON.stringify([waiting, await given(), await asked()]));
  // Un fichier lâché sur cet écran, où rien ne l'attend : la fenêtre ne s'en va pas l'ouvrir à la place de son écran.
  if (DRAGS) {
    const there = (await windowOf("main"))?.url;
    const stray = await ask({ glisser: [one] });
    await sleep(800);
    check(stray?.ok === true && (await windowOf("main"))?.url === there && (await text()).includes("Y rester") && (await given()).length === rendered + 1, "un fichier lâché sur l'écran du lieu n'y fait rien : la fenêtre garde son écran, rien n'est pris", `${JSON.stringify(stray)} · ${(await windowOf("main"))?.url} · refus ${JSON.stringify((await journal("refuse")).slice(-1))}`);
  }
  await press("Y rester", async () => (await windowOf("main"))?.url.startsWith(origin) && !(await text()).includes("Y rester"), "« Y rester » ne ramène pas devant Pécule");
  const late = await lotAfter([lot.id]).catch((e) => e);
  check(JSON.stringify((await given()).slice(rendered)) === "[3,1]" && JSON.stringify(late.paths) === JSON.stringify(["note-seule.txt"]) && (await asked()) === questions, "de retour devant Pécule, la page dit ce qu'elle sait faire et reçoit les fichiers qui l'attendaient : leur lot s'ouvre au Coffre", `rendus ${JSON.stringify((await given()).slice(rendered))} · ${late instanceof Error ? late.message : JSON.stringify(late)}`);

  // Des fichiers glissés sur la fenêtre, comme depuis le Finder : ils arrivent à la page — la coque ne les retient
  // pas —, qui dit où ils iront ; ressortis sans être lâchés, rien n'est pris.
  await home();
  if (!DRAGS) {
    if (WAYLAND && REAL_DIALOG) notOnWayland("des fichiers glissés sur la fenêtre — le glisser que la recette fabrique passe par le serveur X11");
    else console.log("  (des fichiers glissés sur la fenêtre : sous Linux, le glisser prend la souris de la session — « --dialogue-reel », sur une machine à l'essai seul)");
    for (const id of [lot.id, late.id].filter(Boolean)) await jsAsync(`return (await fetch("/api/imports/${id}", { method: "DELETE" })).status`).catch(() => null);
    return;
  }
  // Ce que la page en apprend : le type « Files » que le navigateur annonce — ou, sous Linux, où WebKitGTK ne dit
  // plus les fichiers d'un glisser à une page, la marque que la fenêtre écrit sur elle tant qu'elle les tient.
  await js(`(window.__essaiGlisser = [], ["dragenter", "dragover", "dragleave", "drop"].forEach((type) => addEventListener(type, (e) => window.__essaiGlisser.push([type, [...(e.dataTransfer?.types ?? [])].includes("Files") || document.documentElement.dataset.peculeGlisser === "fichiers", !!document.querySelector(".drop-anywhere"), [...(e.dataTransfer?.types ?? [])].join("|"), e.dataTransfer?.files?.length ?? null]), true)), 1)`);
  const shellHeld = async () => (await journal("glisser-tenu").catch(() => [])).map((x) => x["glisser-tenu"]);
  const [holds, returned] = [(await shellHeld()).length, (await journal("lache-rendu").catch(() => [])).length];
  // Sous Linux, le glisser dure le temps de ses mouvements — près de trois secondes —, sur le fil de la fenêtre :
  // l'image du voile se prend pendant qu'il survole la page, une fois que la fenêtre a dit tenir des fichiers.
  const [hover] = await Promise.all([ask({ glisser: [one], lacher: false }), LINUX ? sleep(1_100).then(() => capture("depot-voile")) : null]);
  const heard = await js("window.__essaiGlisser");
  check(hover?.ok === true && hover.entree > 0 && hover.survols.every((op) => op > 0) && heard.some(([type, files, veil]) => type === "dragover" && files && veil) && !heard.some(([type]) => type === "drop"), "un fichier glissé sur la fenêtre arrive à la page, qui dit où il ira ; la fenêtre l'accepte", `${JSON.stringify(hover)} · ${JSON.stringify(heard.slice(0, 8))}`);
  await capture("depot-survol");
  await sleep(900);
  check((await js(`!!document.querySelector(".drop-anywhere")`)) === false && (await screen()) === "/", "ressorti sans être lâché : l'écran reprend sa place, rien n'est pris", await screen());
  if (LINUX) check(JSON.stringify((await shellHeld()).slice(holds)) === "[1,0]" && hover.fin === false && (await js("document.documentElement.dataset.peculeGlisser ?? null")) === null && (await journal("lache").catch(() => [])).length === 0, "sous Linux, c'est la fenêtre qui tient le fichier le temps du survol et l'écrit sur la page ; ressorti, elle ne tient plus rien et le glisser est abandonné", `${JSON.stringify((await shellHeld()).slice(holds))} · fin ${hover.fin} · ${JSON.stringify(await journal("lache").catch(() => []))}`);
  // Un dossier lâché sur un écran quelconque part au Coffre, ses sous-dossiers gardés.
  const refused = (await journal("refuse")).length;
  const dropped = await ask({ glisser: [path.join(dir, "Papiers")] });
  const third = await lotAfter([lot.id, late.id]).catch((e) => e);
  check(dropped?.fin === true && JSON.stringify(third.paths) === JSON.stringify(["Papiers/2026/a.txt", "Papiers/a.txt"]) && (await marked()), "un dossier lâché sur un écran quelconque part au Coffre avec ses sous-dossiers, sans son fichier technique, et sans recharger la page", `${JSON.stringify(dropped)} · ${third instanceof Error ? third.message : JSON.stringify(third)} · ${JSON.stringify((await js("window.__essaiGlisser").catch(() => [])).slice(-4))}`);
  check((await journal("refuse")).length === refused && (await asked()) === questions, "… sans que la fenêtre ait tenté d'ouvrir le dossier, ni demandé un choix de fichiers", JSON.stringify((await journal("refuse")).slice(refused)));
  if (LINUX) check(JSON.stringify((await journal("lache-rendu")).slice(returned).map((x) => x["lache-rendu"])) === "[2]" && (await journal("lache-remis").catch(() => [])).length === 0 && (await js("document.documentElement.dataset.peculeGlisser ?? null")) === null, "sous Linux, la fenêtre a pris le dossier lâché et rendu ses deux fichiers à la page qui les lui demandait, une fois — sans attendre de les lui remettre autrement", `${JSON.stringify(await journal("lache-rendu").catch(() => []))} · ${JSON.stringify(await journal("lache-remis").catch(() => []))}`);

  // Un fichier lâché sur une zone qui prend les siens — l'assistant, pour une pièce jointe — lui reste : il n'ouvre
  // pas de lot au Coffre.
  const piece = note("piece-jointe.pdf", "%PDF-1.4\n% Un essai : rien de réel.\n");
  await home();
  await ask({ menu: "assistant-plein" });
  await until(() => js(`location.pathname === "/assistant" && document.documentElement.style.overflow === "hidden"`), 15_000, "« Assistant en plein écran » n'ouvre pas l'assistant");
  await sleep(600);
  const joined = await ask({ glisser: [piece] });
  const attached = await until(async () => ((await text()).includes("piece-jointe.pdf") ? true : null), 15_000, "la pièce n'est pas jointe").catch((e) => e);
  await sleep(1_800);
  check(joined?.fin === true && attached === true && (await screen()) === "/assistant" && (await lotOf()) === null && (await asked()) === questions, "un fichier lâché sur l'assistant est pour lui : il devient sa pièce jointe, et aucun lot ne s'ouvre au Coffre", `${JSON.stringify(joined)} · ${attached instanceof Error ? attached.message : attached} · ${await screen()}`);
  await capture("depot-assistant");
  await ask({ menu: "assistant-plein" });

  // Sous Linux, une page qui ne demande rien de ce qu'on lâche sur elle — celle d'un Pécule en ligne plus ancien que
  // l'appli, qui n'entend pas la fenêtre — ne le perd pas : sans réponse, la fenêtre le lui remet par le geste
  // « Déposer un document… », et le fichier arrive au Coffre.
  let unheardLot = null;
  if (LINUX) {
    await home();
    const [handedLate, answered] = [(await journal("lache-remis").catch(() => [])).length, (await given()).length];
    await js(`(window.__essaiSourde = (e) => e.stopImmediatePropagation(), addEventListener("pecule-lacher", window.__essaiSourde, true), 1)`);
    const unheard = await ask({ glisser: [one] });
    const fourth = await lotAfter([lot.id, late.id, third.id].filter(Boolean)).catch((e) => e);
    await js(`(removeEventListener("pecule-lacher", window.__essaiSourde, true), 1)`);
    unheardLot = fourth.id ?? null;
    check(unheard?.fin === true && JSON.stringify(fourth.paths) === JSON.stringify(["note-seule.txt"]) && (await journal("lache-remis").catch(() => [])).length === handedLate + 1 && JSON.stringify((await given()).slice(answered)) === "[1]" && (await asked()) === questions && (await marked()), "sous Linux, une page qui ne demande rien de ce qu'on lâche sur elle le reçoit quand même : sans réponse, la fenêtre le lui remet par « Déposer un document… », et son lot s'ouvre au Coffre", `${JSON.stringify(unheard)} · ${fourth instanceof Error ? fourth.message : JSON.stringify(fourth)} · remis ${JSON.stringify((await journal("lache-remis").catch(() => [])).slice(handedLate))} · rendus ${JSON.stringify((await given()).slice(answered))}`);
  }

  // Les lots de l'essai sont annulés : ce foyer n'en garde rien à relire.
  for (const id of [lot.id, late.id, third.id, unheardLot].filter(Boolean)) await jsAsync(`return (await fetch("/api/imports/${id}", { method: "DELETE" })).status`).catch(() => null);
  await home();
}
/**
 * La page de Pécule imprimée dans un fichier, sans dialogue (`{ imprimer }`) : ce que donne « Imprimer… » quand on
 * y choisit « Enregistrer au format PDF ». La fenêtre prévient la page un instant avant, avec la place que la
 * feuille laisse ; la page prend l'allure du papier — en clair, à la largeur que l'impression lui donnera —, et la
 * rend ensuite, avec le thème qu'elle avait. `dark` : ce thème est le sombre. `toast` : un message de l'appli est à
 * l'écran quand l'impression part — il n'est pas imprimé.
 */
async function printed(name, dark = false, flat = false, toast = false) {
  const file = path.join(work, `${name}.pdf`);
  rmSync(file, { force: true });
  await js(
    `(window.__essaiImpression = [], ["pecule-impression", "beforeprint", "afterprint"].forEach((n) => addEventListener(n, (e) => window.__essaiImpression.push({ n, feuille: e.detail ?? null, papier: document.documentElement.dataset.paper ?? null, theme: document.documentElement.dataset.theme ?? null, large: document.documentElement.style.getPropertyValue("--paper"), page: document.querySelector(".shell-page")?.clientWidth ?? null, messages: document.querySelectorAll("[data-sonner-toast]").length, montres: [...document.querySelectorAll("[data-sonner-toast]")].filter((x) => x.getClientRects().length > 0).length }), { once: true })), 1)`,
  );
  const [wide, was] = [await js(`document.querySelector(".shell-page")?.clientWidth ?? null`), await js("document.documentElement.dataset.theme ?? null")];
  const asked = await ask(flat ? { imprimer: file, couchee: true } : { imprimer: file });
  const done = await until(() => (existsSync(file) && statSync(file).size > 1_000 ? true : null), 60_000, "aucun fichier n'est écrit").catch((e) => e);
  const over = await until(async () => ((await js("window.__essaiImpression.length")) === 3 && (await js("document.documentElement.dataset.paper ?? null")) === null ? true : null), 20_000, "la page ne retrouve pas son allure").catch((e) => e);
  const seen = await js("window.__essaiImpression");
  const [told, before, after] = seen;
  const sheet = Array.isArray(told?.feuille) && told.feuille.length === 2 && told.feuille.every((side) => Number.isFinite(side) && side > 0) ? told.feuille : null;
  // La largeur que l'impression donnera à la page : un quart de plus que ce que la feuille laisse (src/lib/print.ts).
  // Sous Windows, la fenêtre ne dit pas la feuille : la page prend celle d'une feuille A4 debout, 638 points.
  const paper = sheet ? Math.min(1200, Math.max(480, Math.floor(sheet[0] * 1.25))) : WINDOWS && told && told.feuille === null ? 638 : null;
  // Les feuilles du fichier, telles que le PDF les déclare : large, haut.
  const sheets = done === true ? [...readFileSync(file).toString("latin1").matchAll(/\/MediaBox\s*\[\s*[\d.]+\s+[\d.]+\s+([\d.]+)\s+([\d.]+)\s*\]/g)].map((m) => [Number(m[1]), Number(m[2])]) : [];
  const ok =
    asked?.ok === true &&
    done === true &&
    readFileSync(file).subarray(0, 5).toString() === "%PDF-" &&
    over === true &&
    seen.map((e) => e.n).join() === "pecule-impression,beforeprint,afterprint" &&
    paper !== null &&
    [told, before].every((e) => e.papier === "" && e.theme === "light" && e.large === `${paper}px`) &&
    before.page === paper &&
    // Les messages de l'appli ne sont pas sur la feuille ; `toast` : il y en avait bien un à ne pas imprimer.
    before.montres === 0 &&
    (!toast || before.messages > 0) &&
    after.papier === null &&
    after.large === "" &&
    (!dark || was === "dark") &&
    // Tournée après coup : la feuille est couchée, l'écran reste rangé pour la feuille debout qu'on lui a dite.
    (!flat || (WINDOWS ? sheets.every(([l, h]) => l > h) : sheet[0] < sheet[1] && sheets.length > 0 && sheets.every(([l, h]) => l > h))) &&
    // Debout, sous Windows : la feuille A4 que la coque demande à WebView2 — si le fichier dit ses feuilles en clair.
    (!WINDOWS || flat || sheets.every(([l, h]) => l < h && Math.abs(l - 595) <= 2 && Math.abs(h - 842) <= 2)) &&
    after.theme === was &&
    (await js(`document.querySelector(".shell-page")?.clientWidth ?? null`)) === wide;
  if (!ok) console.log(`  (${name} : ${JSON.stringify({ asked, done: String(done), over: String(over), seen, wide, was, sheets, refus: (await journal("imprimer-refuse")).slice(-1), fin: (await journal("imprime")).slice(-1) })})`);
  else console.log(`  (${name} : ${sheet ? `feuille de ${sheet.join(" × ")} points` : "feuille non dite par la fenêtre"}, page de ${paper} points, ${statSync(file).size} octets, ${sheets.length ? `${sheets.length} feuille(s) de ${sheets[0].join(" × ")} points` : "feuilles non lues dans le fichier : leur taille et leur sens ne sont pas contrôlés"})`);
  return ok;
}
/**
 * Le menu du Dock (clic droit sur l'icône) : ce que macOS reçoit de l'appli, et ce qu'un élément choisi fait. La
 * recette le lit là où macOS le demande (`{ "menu-dock": true }`) et choisit un élément par son rang.
 */
async function dockMenu() {
  await ask({ menu: "aller:/" });
  await until(async () => (await js("location.pathname")) === "/", 20_000, "l'accueil ne s'ouvre pas");
  await shellUp();
  const dock = await ask({ "menu-dock": true });
  const titles = (dock.elements ?? []).map((e) => (e.filet ? "—" : e.titre));
  check(JSON.stringify(titles) === JSON.stringify(["Rechercher…", "Nouvelle conversation", "—", "Tableau de bord", "Opérations", "Analyse", "Budget", "Soldes à venir", "—", "Synchroniser les banques"]), "le menu du Dock porte la recherche, une conversation, les cinq premiers écrans et la lecture des banques", JSON.stringify(dock.elements ?? dock));
  check((dock.elements ?? []).filter((e) => !e.filet).every((e) => e.actif === true), "… tous offerts devant Pécule", JSON.stringify(dock.elements?.map((e) => [e.titre, e.actif])));
  await js("(window.__essaiDock = 1, 1)");
  const chosen = await ask({ "menu-dock": titles.indexOf("Budget") });
  const there = await until(async () => ((await js("location.pathname")) === "/budget" ? true : null), 20_000, "« Budget » du Dock n'ouvre pas le budget").catch((e) => e);
  check(chosen?.ok === true && there === true && (await js("window.__essaiDock === 1")) && (await journal("menu")).some((x) => x.menu === "dock:aller:/budget"), "un écran choisi dans le menu du Dock s'ouvre sans recharger la page, et le journal dit d'où vient le geste", JSON.stringify([chosen, String(there), (await journal("menu")).slice(-2)]));
  // Le geste suivant part de l'écran rendu, comme pour une personne.
  await shellUp();
  const palette = () => js(`!!document.querySelector('[role="dialog"][aria-label="Rechercher"]')`);
  await ask({ "menu-dock": titles.indexOf("Rechercher…") });
  const sought = await until(palette, 20_000, "« Rechercher… » du Dock n'ouvre pas la recherche").catch((e) => e);
  check(sought === true, "« Rechercher… » du Dock ouvre la recherche", sought instanceof Error ? `${sought.message} — ${JSON.stringify((await journal("menu")).slice(-3))}` : "");
  if (await palette()) await js(`(document.querySelector('[role="dialog"][aria-label="Rechercher"]').parentElement.click(), 1)`);
  await until(async () => !(await palette()), 10_000, "la recherche ne se referme pas");
  // Fenêtre fermée — l'appli tourne toujours, son icône reste dans le Dock — : un écran choisi là la ramène.
  await ask({ fermer: true });
  await until(async () => (await windowOf("main"))?.visible === false, 15_000, "la fenêtre ne se ferme pas");
  await ask({ "menu-dock": titles.indexOf("Opérations") });
  const back = await until(async () => ((await windowOf("main"))?.visible === true && (await js("location.pathname")) === "/operations" ? true : null), 20_000, "la fenêtre fermée ne revient pas").catch((e) => e);
  check(back === true && (await js("window.__essaiDock === 1")), "fenêtre fermée, un écran choisi dans le menu du Dock la ramène, sur cet écran", back instanceof Error ? `${back.message} — ${JSON.stringify(await windowOf("main"))}` : "");
  await ask({ menu: "aller:/" });
  await until(async () => (await js("location.pathname")) === "/", 20_000, "l'accueil ne s'ouvre pas");
}
/**
 * Touche un bouton jusqu'à ce que son effet se voie. Sur une machine lente, un bouton peut être à l'écran avant
 * d'être prêt (encore grisé, page qui finit de se charger) : le geste est refait, mais jamais tant que le précédent
 * peut encore aboutir.
 */
async function press(label, done, what, ms = 90_000) {
  const deadline = Date.now() + ms;
  const seen = () => Promise.resolve(done()).catch(() => false);
  while (Date.now() < deadline) {
    if (await seen()) return;
    const hit = await click(label).catch(() => false);
    const wait = Date.now() + (hit ? 15_000 : 600);
    while (Date.now() < wait) {
      if (await seen()) return;
      await sleep(250);
    }
  }
  throw new Error(`délai dépassé : ${what}`);
}
const lockOf = () => JSON.parse(readFileSync(path.join(data, "bureau.json"), "utf8"));
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
async function quit() {
  await ask({ quitter: true }).catch(() => undefined);
  await Promise.race([shell.exited, sleep(100_000)]);
}

/**
 * Sous Linux, de quoi lancer l'appli dans une session dont le thème de GTK est sombre par son nom : un thème
 * « Adwaita-dark » — celui que GNOME donne aux applis de GTK 3 quand il passe au sombre, tel que son paquet le
 * fournit : une ligne, qui renvoie au sombre d'Adwaita, dans GTK lui-même — et le réglage qui le nomme, posés dans
 * le dossier de l'essai et trouvés par là où GTK cherche ceux du système — sous X11, son fichier de réglages ; sous
 * Wayland, les réglages du bureau. Rien du compte n'est touché. Rend l'environnement de ce lancement.
 */
function darkNamedSession() {
  const [themes, settings] = [path.join(work, "bureau-sombre", "partage"), path.join(work, "bureau-sombre", "reglages")];
  mkdirSync(path.join(themes, "themes", "Adwaita-dark", "gtk-3.0"), { recursive: true });
  writeFileSync(path.join(themes, "themes", "Adwaita-dark", "gtk-3.0", "gtk.css"), '@import url("resource:///org/gtk/libgtk/theme/Adwaita/gtk-contained-dark.css");\n');
  mkdirSync(path.join(settings, "gtk-3.0"), { recursive: true });
  writeFileSync(path.join(settings, "gtk-3.0", "settings.ini"), "[Settings]\ngtk-theme-name=Adwaita-dark\n");
  const session = { XDG_DATA_DIRS: `${themes}:${process.env.XDG_DATA_DIRS || "/usr/local/share:/usr/share"}`, XDG_CONFIG_DIRS: `${settings}:${process.env.XDG_CONFIG_DIRS || "/etc/xdg"}` };
  if (!WAYLAND) return session;
  // Sous Wayland, GTK ne lit pas le thème dans ce fichier mais dans les réglages du bureau (GSettings, là où GNOME
  // l'écrit) : ils sont donnés à ce lancement par un fichier de l'essai, à la place de ceux du compte.
  const desk = path.join(work, "bureau-sombre", "compte");
  mkdirSync(path.join(desk, "glib-2.0", "settings"), { recursive: true });
  writeFileSync(path.join(desk, "glib-2.0", "settings", "keyfile"), "[org/gnome/desktop/interface]\ngtk-theme='Adwaita-dark'\n");
  return { ...session, GSETTINGS_BACKEND: "keyfile", XDG_CONFIG_HOME: desk };
}

// ---------- Une fausse banque : elle renvoie vers l'adresse de retour, comme Enable Banking ----------
let bankReturn = "";
/**
 * Ce que la fausse banque a reçu : chaque demande, les témoins qu'elle portait — la banque est sur la machine, comme
 * Pécule, et ne doit pourtant pas voir les siens — et ce que le navigateur dit de la demande (page, image, d'où).
 */
const bankSeen = [];
const bank = http.createServer((req, res) => {
  const url = new URL(req.url, "http://banque");
  // Des témoins, seulement leurs noms : leur valeur n'a rien à faire dans le journal d'un essai.
  bankSeen.push({ chemin: url.pathname, temoins: (req.headers.cookie ?? "").split(";").map((c) => c.split("=")[0].trim()).filter(Boolean).join(", "), genre: ["sec-fetch-dest", "sec-fetch-mode", "sec-fetch-site", "sec-purpose"].map((h) => req.headers[h]).filter(Boolean).join(" ") });
  if (url.pathname === "/accord") {
    // L'écran de la banque : un bouton, puis le retour par une redirection du serveur (302), comme la vraie.
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(`<!doctype html><title>Banque d'essai</title><h1>Banque d'essai</h1><a id="ok" href="/valide?mode=${url.searchParams.get("mode") ?? "302"}">Donner mon accord</a>`);
  } else if (url.pathname === "/valide") {
    if (url.searchParams.get("mode") === "js") res.writeHead(200, { "Content-Type": "text/html" }).end(`<!doctype html><script>location.href = ${JSON.stringify(bankReturn)}</script>`);
    else res.writeHead(302, { Location: bankReturn }).end();
  } else res.writeHead(404).end();
});
await new Promise((resolve) => bank.listen(0, "127.0.0.1", resolve));
const bankUrl = `http://127.0.0.1:${bank.address().port}`;

const only = value("seulement")?.split(",").map((x) => x.trim());
/**
 * Les scénarios que la fenêtre de Linux ne passe pas encore : sans « --seulement », ils ne sont pas joués, et la fin
 * de l'essai les compte parmi ce qui est laissé de côté. Nommé par « --seulement », un scénario est joué quand même :
 * c'est ainsi qu'on y travaille. Il sort de cette liste le jour où il passe.
 */
const LINUX_PENDING = [];
const scenario = async (name, run) => {
  if (only && !only.includes(name)) return;
  if (!only && LINUX && LINUX_PENDING.includes(name)) return void notYet(`le scénario « ${name} », en entier`);
  console.log(`\n— ${name}`);
  try {
    await run();
  } catch (e) {
    failures++;
    console.error(`✗ ${e instanceof Error ? e.message.split("\n")[0] : e}`);
    // Ce que la coque sait à cet instant, et ce que la fenêtre montre : de quoi comprendre sans y être.
    const seen = await state().catch(() => null);
    if (seen) console.error(`  fenêtres : ${JSON.stringify(seen.fenetres.map((f) => `${f.label} ${f.url.replace(/jeton=[^&]+/, "jeton=…")}`))} · statut : ${JSON.stringify(seen.statut?.titre)} · journal : ${JSON.stringify(seen.journal.slice(-5)).replace(/jeton=[^&"]+/g, "jeton=…")}`);
    else console.error(`  la coque ne répond plus${shell?.ended ? ` : elle est ${shell.ended}` : ""}`);
    const shown = await text().catch(() => "");
    if (shown) console.error(`  écran : ${shown.replace(/\n+/g, " | ").slice(0, 300)}`);
    await capture(`echec-${name.replace(/[^a-z0-9]+/gi, "-")}`).catch(() => undefined);
  }
};

let origin = "";
/** Le micro et la sortie de son de l'essai (« --micro ») ; rien sans lui. */
let mic = null;
try {
  if (MIC) {
    mic = virtualMic();
    if (mic.raison) throw new Error(`« --micro » : ${mic.raison}`);
  }
  // ---------- 1. Première ouverture ----------
  await scenario("ouverture", async () => {
    const t0 = Date.now();
    await launch();
    // Premier lancement, sur un dossier neuf : l'appli demande où vivront les données, et ne lance rien avant.
    const asked = await until(async () => ((await state()).statut.choix ? (await state()).statut : null), 30_000, "la question du premier lancement n'est pas posée");
    await waitText("Mon Pécule en ligne");
    const question = await text();
    check(asked.titre === "Où vivront tes données ?" && question.includes("Sur cet ordinateur") && question.includes("Créer mon Pécule ici") && question.includes("rien n'est copié ni gardé sur cet ordinateur"), "au premier lancement, l'appli demande où vivront les données : sur cet ordinateur, ou en ligne", question.replace(/\n+/g, " | ").slice(0, 300));
    check(!existsSync(path.join(data, "bureau.json")) && !existsSync(path.join(data, "base")), "rien n'est lancé ni créé tant que la question n'a pas sa réponse");
    await capture("ou-vivront-tes-donnees");
    // Les deux choix se voient d'un coup, boutons compris : dans une fenêtre large et basse — un écran de 1 280 × 720
    // points n'en laisse que 618 à la page sous Windows —, le schéma passe à gauche des cartes au lieu de les pousser
    // sous le bas de la fenêtre (demarrage.css). Une fenêtre basse et étroite défile : rien n'y est contrôlé.
    const inView = async (what) => {
      const fold = await js(`(() => { const b = [...document.querySelectorAll(".lieux a:not([hidden]), .lieux button")].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0); return { vue: [innerWidth, innerHeight], haut: document.documentElement.scrollHeight, bas: Math.round(Math.max(...b.map((r) => r.bottom))), boutons: b.length }; })()`);
      if (fold.vue[0] < 896 && fold.vue[1] < 824) return void console.log(`  (fenêtre basse et étroite, ${fold.vue.join(" × ")} points : l'écran du lieu y défile)`);
      check(fold.boutons >= 2 && fold.bas <= fold.vue[1] && fold.haut <= fold.vue[1] + 1, `${what} (${fold.vue.join(" × ")} points)`, JSON.stringify(fold));
    };
    await inView("les deux choix tiennent dans la fenêtre, boutons compris, sans défiler");
    // Une adresse qui n'en est pas une, puis une adresse en clair hors de la maison : la question revient, avec la raison.
    await js(`(location.assign("pecule-action://choisir?lieu=en-ligne&adresse=" + encodeURIComponent("pas une adresse")), 1)`);
    await waitText("Cette adresse n'est pas lisible");
    await js(`(location.assign("pecule-action://choisir?lieu=en-ligne&adresse=" + encodeURIComponent("http://pecule.exemple.invalid")), 1)`);
    await waitText("Cette adresse est en http");
    check(true, "une adresse illisible, ou en http hors de la maison, est refusée avec sa raison");
    await inView("… et encore avec la raison d'un refus au-dessus du schéma");
    check(await click("Créer mon Pécule ici"), "« Créer mon Pécule ici » se touche");
    await until(async () => (await state()).origine, 180_000, "Pécule n'est pas prêt");
    origin = (await state()).origine.replace(/\/$/, "");
    await waitText("Bienvenue dans Pécule");
    check((await held((k) => k.lieu === "local")).lieu === "local" && (await windowOf("main")).titre === "Pécule — sur cet ordinateur", "le choix est gardé, et le titre de la fenêtre dit où sont les données", (await windowOf("main")).titre);
    check(true, `la fenêtre s'ouvre sur le premier démarrage en ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    check(/^http:\/\/127\.0\.0\.1:\d+$/.test(origin), "Pécule est servi sur la machine seule", origin);
    // La fenêtre s'ouvre à la largeur que l'écran permet : 1 440 points, toute sa largeur s'il en a moins, jamais
    // moins que les 1 280 d'avant (`apparence::ouverture`). La taille de l'affichage est encore celle d'origine.
    const size = await js("({ dedans: window.innerWidth, ecran: window.screen.width })");
    const wanted = Math.min(1440, Math.max(1280, size.ecran));
    // Sur Mac, le système ramène de lui-même à l'écran une fenêtre qui n'y tient pas. Sous Windows, rien ne le fait :
    // la coque la borne à la zone de travail de l'écran — sans la barre des tâches —, cadre de la fenêtre déduit
    // (`apparence::dans_la_zone`), et lui redonne sa hauteur une fois les menus posés.
    const first = await windowOf("main");
    if (LINUX) check(first?.affichage === (WAYLAND ? "wayland" : "x11"), `la fenêtre est celle du bureau où l'essai se joue : ${WAYLAND ? "Wayland" : "X11"}`, String(first?.affichage));
    const [zoneX, zoneY, zoneW, zoneH] = first?.place?.zone ?? [];
    const [frameX, frameY, frameW, frameH] = first?.place?.fenetre ?? [];
    const [pageW, pageH] = first?.taille ?? [];
    const room = WINDOWS && first?.place ? zoneW - (frameW - pageW) : Infinity;
    check(Math.abs(size.dedans - Math.min(wanted, room)) <= 2 || (!WINDOWS && size.ecran < 1280 && size.dedans <= 1280), `la fenêtre s'ouvre à la largeur que l'écran permet (${size.dedans} points sur un écran de ${size.ecran})`, JSON.stringify({ ...size, taille: first?.taille, place: first?.place }));
    if (WINDOWS) {
      const inside = !!first?.place && frameX >= zoneX - 1 && frameY >= zoneY - 1 && frameX + frameW <= zoneX + zoneW + 1 && frameY + frameH <= zoneY + zoneH + 1;
      check(inside, `sous Windows, la fenêtre tient tout entière dans la place de l'écran, barre des tâches exclue (${Math.round(frameW)} × ${Math.round(frameH)} dans ${Math.round(zoneW)} × ${Math.round(zoneH)})`, JSON.stringify(first?.place));
      check(Math.abs(pageH - Math.min(860, zoneH - (frameH - pageH))) <= 1, `… et sa page a la hauteur voulue, menus posés, ou ce que l'écran en laisse (${pageH} points)`, JSON.stringify({ taille: first?.taille, place: first?.place }));
    }
    check((await text()).includes("Code d'installation reçu avec le lien"), "le code d'installation est venu avec le lien : seul le prénom est demandé");
    await capture("premier-demarrage");
    await screenImage("premier-demarrage");
    const facts = await js("({ sur: window.isSecureContext, ipc: typeof window.__TAURI_INTERNALS__, tauri: typeof window.__TAURI__ })");
    check(facts.tauri === "undefined", "la page de Pécule ne reçoit aucune API de la coque", JSON.stringify(facts));
    // Ce que la fenêtre gardait d'une recette précédente ne compte pas.
    await js("(localStorage.clear(), sessionStorage.length)");
  });

  // ---------- 2. Premier usage, dans la vraie fenêtre ----------
  await scenario("premier usage", async () => {
    check(await fill("Ton prénom", "Alex"), "le prénom se saisit");
    await click("Créer le foyer");
    await waitPath((p) => p === "/inscription", "l'écran « Protège ton accès » ne s'ouvre pas");
    await waitText("Protège ton accès");
    await until(async () => (await js(`!!document.querySelector('input[placeholder="Nouveau mot de passe"]')`)), 20_000, "le formulaire du mot de passe n'apparaît pas");
    const body = await text();
    check(body.includes("Dans l'appli de bureau, ton accès se protège par un mot de passe.") && !/adresse IP|clé d'accès/.test(body), "« Protège ton accès » parle de l'appli de bureau", body.replace(/\n+/g, " | ").slice(0, 240));
    await capture("proteger");
    // Ce que la page fait de son adresse jusqu'à la sortie de la présentation est relevé (voir enligne.mjs).
    await js(SPY);
    // Sur une machine lente, le bouton est à l'écran avant d'être prêt : un seul geste s'y perdait, et tout le reste
    // de la recette restait derrière la présentation.
    await press("Plus tard", async () => ((await mainPath()) ?? "").startsWith("/bienvenue"), "la présentation de bienvenue ne s'ouvre pas");
    await waitText("Tes données vivent sur cet ordinateur");
    await capture("presentation");
    await press("Passer", async () => !((await mainPath()) ?? "").startsWith("/bienvenue"), "la présentation ne se ferme pas");
    const spied = await js(SPY_READ).catch(() => null);
    console.log(`  (changements d'adresse de la page jusqu'à la sortie de la présentation : ${spied?.faits ?? "?"}${spied?.refus?.length ? ` — ⚠ refusés par le navigateur : ${JSON.stringify(spied.refus)}` : ""})`);
    await capture("accueil");
    // Un navigateur limite le nombre de changements d'adresse qu'une page fait sans se recharger, puis les refuse :
    // la présentation restait alors à l'écran, bouton grisé. Elle se ferme quand même — par un chargement de page.
    await js(`(location.assign(${JSON.stringify("__ORIGINE__/bienvenue")}.replace("__ORIGINE__", location.origin)), 1)`);
    await waitPath((p) => p.startsWith("/bienvenue"), "la présentation ne se rouvre pas");
    await waitText("Tes données vivent sur cet ordinateur");
    // Sous Windows, la fenêtre (WebView2) ne lève pas d'erreur : au-delà de sa limite — deux cents en dix secondes —,
    // elle laisse tomber tout changement d'adresse, chargement de page compris, sans rien dire. Il n'y a là rien à
    // rattraper, et une page qui n'y arrive pas n'est pas celle de Pécule (trois changements pour sortir de la
    // présentation) : la limite n'y est pas provoquée, la présentation rouverte se ferme, sans plus.
    const refused = WINDOWS ? { faits: 0, refus: null } : await js(`(() => { let faits = 0, refus = null; for (let i = 0; i < 400 && !refus; i++) { try { history.replaceState(history.state, "", location.href); faits++; } catch (e) { refus = String(e); } } return { faits, refus }; })()`);
    if (WINDOWS) console.log("  (sous Windows, le navigateur de la fenêtre ne refuse pas un changement d'adresse par une erreur : la sortie de secours n'est pas jouée)");
    else check(/SecurityError/.test(refused.refus ?? ""), "le navigateur de la fenêtre refuse un changement d'adresse de trop", JSON.stringify(refused));
    // Où est la fenêtre avant le geste, et où sont la page et la fenêtre après : un échec dit ce qu'il a vu.
    const before = (await windowOf("main"))?.url;
    await press("Fermer", async () => !((await mainPath()) ?? "").startsWith("/bienvenue"), "la présentation ne se ferme pas quand le navigateur refuse de changer d'adresse", 30_000);
    const leaving = (await windowOf("main"))?.url;
    await waitApp();
    // La fenêtre dit sa nouvelle adresse dès qu'elle part, et la page qui s'en va répond encore un instant : c'est
    // celle d'arrivée qu'on lit (lue trop tôt, la sortie par un chargement de page passait pour un échec).
    await until(async () => !String(await js("location.pathname").catch(() => "/bienvenue")).startsWith("/bienvenue"), 20_000, "la page reste sur la présentation").catch(() => undefined);
    const closed = await js("location.pathname + location.search");
    check(closed === "/", WINDOWS ? "la présentation rouverte se ferme" : "la présentation se ferme même quand le navigateur refuse de changer d'adresse", `page : ${closed} · fenêtre avant le geste : ${before}, au départ : ${leaving}, à l'arrivée : ${(await windowOf("main"))?.url} · ${JSON.stringify(refused)}`);
    const me = await jsAsync(`return (await fetch("/api/auth/me")).json()`);
    check(me.user?.name === "Alex" && me.desktop === true, "session ouverte dans la fenêtre", JSON.stringify(me).slice(0, 160));
    const eb = await jsAsync(`const r = await fetch("/api/bank/enable-banking"); return r.ok ? (await r.json()).redirectUrl : r.status`);
    check(eb === `https://localhost:${new URL(origin).port}/reglages/comptes`, "l'adresse de retour de la banque est celle que la coque reconnaît (https://localhost)", String(eb));
  });

  // ---------- 2 bis. Sous Linux : le fondu entre deux écrans, là où le moteur s'en passe ----------
  // Pécule change d'écran par un fondu (`document.startViewTransition` : la sortie de la connexion, la présentation,
  // chaque lien du menu). Là où le moteur de la fenêtre se passe d'accélération graphique — le pilote propriétaire
  // d'une carte NVIDIA, un réglage de la session —, ce fondu arrêtait l'appli : la coque le retire alors à ses pages
  // (bureau/src-tauri/src/linux.rs, `sans_fondu`), qui changent d'écran sans lui. « Premier usage » est déjà passé
  // par deux fondus pour arriver ici ; ce scénario dit ce que le moteur fait, contrôle que la page voit le fondu là
  // où il accélère et là seulement, puis suit un lien du menu et un écran du menu « Aller ».
  if (LINUX)
    await scenario("fondu", async () => {
      const main = await windowOf("main");
      check(typeof main?.acceleree === "boolean", "la coque dit si le moteur de sa fenêtre accélère ce qu'il dessine", JSON.stringify(main?.acceleree));
      if (NO_GPU) check(main?.acceleree === false, "le moteur se passe d'accélération, comme l'essai le demande", JSON.stringify(main?.acceleree));
      const seen = await js(`({ entree: "startViewTransition" in document, style: CSS.supports("view-transition-name", "essai") })`);
      const cut = (await journal("sans-fondu")).find((j) => j["sans-fondu"] === "main");
      if (main?.acceleree === false) {
        check(seen.entree === false, "sans accélération, la page ne voit plus le fondu entre deux écrans", JSON.stringify(seen));
        check(!!cut && Array.isArray(cut.moteur), "… et la coque l'a noté pour cette fenêtre", JSON.stringify(cut ?? null));
        console.log(`  (ce que le moteur nomme du fondu, et que la coque lui a coupé : ${cut?.moteur?.join(", ") || "rien"})`);
        // Dans l'appli fabriquée, le moteur est celui qu'elle porte : il nomme le fondu, et ne le lit plus dans une
        // feuille de style — une page tierce n'y fond pas non plus d'un document au suivant. Un moteur qui ne le
        // nommerait plus fait échouer ce contrôle : c'est le jour de relire ce qu'il fait sans accélération.
        if (bundled) check(cut?.moteur?.includes("ViewTransitions") && seen.style === false, "… le moteur que l'appli porte ne fond plus rien de lui-même", JSON.stringify({ moteur: cut?.moteur, ...seen }));
      } else {
        check(seen.entree === true && !cut, "là où le moteur accélère, le fondu reste : la coque n'y touche pas", JSON.stringify({ ...seen, note: cut ?? null }));
      }
      // Un lien du menu (il demande un fondu à chaque écran), puis un écran du menu « Aller », qui en demande un aussi.
      const to = async (go, wanted, what) => {
        await go();
        await pageAt(wanted, `${what} : l'écran ne s'ouvre pas`);
        check(shell?.exitCode === null && (await js("location.pathname")) === wanted, `${what} : l'écran change, et l'appli tient`);
      };
      const link = (href) => js(`(() => { const a = document.querySelector('a[href="${href}"]'); if (!a) return false; a.click(); return true; })()`);
      await to(async () => check(await link("/budget"), "le menu de l'écran porte un lien vers le budget"), "/budget", "un lien du menu");
      await to(() => ask({ menu: "aller:/operations" }), "/operations", "un écran du menu « Aller »");
      await to(async () => check(await link("/"), "… et un lien vers l'accueil"), "/", "le retour à l'accueil");
    });

  // ---------- 3. Menu ----------
  await scenario("menu", async () => {
    // Une marque posée sur la page ne survit pas à un rechargement : le menu demande l'écran à la page, qui l'ouvre
    // comme d'un clic dans l'appli.
    await js("(window.__essaiMenu = 1, 1)");
    await ask({ menu: "manuel" });
    await waitPath((p) => p.startsWith("/manuel"), "« Manuel de Pécule » n'ouvre pas le manuel");
    // La page du manuel finit de s'ouvrir avant le geste suivant, comme pour une personne.
    await until(async () => (await js("document.readyState === 'complete' && location.pathname")) === "/manuel", 30_000, "le manuel ne s'affiche pas");
    check((await js("window.__essaiMenu === 1")) === true, "Aide → « Manuel de Pécule » ouvre le manuel, sans recharger la page");

    await menuBar();
    await fileMenu();
    if (MAC) await dockMenu();
    if (!WINDOWS) await deposits();
    await ask({ menu: "site" });
    await ask({ menu: "donnees" });
    await ask({ menu: "journaux" });
    const j = (await state()).journal;
    check(j.some((x) => x.dehors?.startsWith("https://pecule.org")), "« Site de Pécule » part vers le navigateur");
    check(j.some((x) => x.dossier === data) && j.some((x) => x.dossier === path.join(data, "journaux")), "« Ouvrir le dossier des données » et « Ouvrir les journaux » visent ce dossier", JSON.stringify(j.filter((x) => x.dossier)));
    await ask({ menu: "oubli" });
    await until(async () => (await mainPath()) === "/inscription", 45_000, "« Mot de passe oublié… » n'ouvre pas le lien d'inscription");
    const main = await windowOf("main");
    check(new URL(main.url).searchParams.has("jeton"), "Aide → « Mot de passe oublié… » ouvre le lien d'inscription du membre");
    await waitText("Nouveau mot de passe").catch(() => undefined);
    check(await fill("Nouveau mot de passe", "une phrase de passe pour la recette"), "le nouveau mot de passe se saisit dans la fenêtre");
    await fill("Encore une fois", "une phrase de passe pour la recette");
    await click("Enregistrer mon mot de passe");
    await waitPath((p) => !p.startsWith("/inscription"), "le mot de passe ne s'enregistre pas");
    const access = await jsAsync(`return (await fetch("/api/auth/access")).json()`);
    check(access.hasPassword === true, "mot de passe enregistré");
  });

  // ---------- 3 bis. Sous Windows et sous Linux : l'appli lancée une seconde fois ----------
  // Ni Windows ni Linux n'ont de Dock qui ramène l'appli ouverte : la rouvrir lance un second programme, et c'est
  // aussi par là qu'un navigateur lui remet une adresse à son schéma. Ce second programme retrouve le premier par le
  // dossier des données, lui remet ce qu'il porte et s'arrête, sans rien ouvrir (bureau/src-tauri/src/instance.rs).
  if (ONE_PER_FOLDER)
    await scenario("second lancement", async () => {
      const first = lockOf();
      const told = (await journal("second-lancement")).length;
      const reopened = await again(binary, ["--donnees", data], shellEnv());
      check(reopened === 0, "lancée une seconde fois, l'appli s'arrête d'elle-même", String(reopened));
      await until(async () => (await journal("second-lancement")).length === told + 1, 10_000, "la fenêtre ouverte n'apprend pas le second lancement");
      const kept = lockOf();
      const windows = (await state()).fenetres.filter((f) => f.label === "main");
      check((await journal("second-lancement")).at(-1)["second-lancement"] === false && windows.length === 1 && kept.pid === first.pid && kept.server === first.server && kept.mysql === first.mysql && alive(kept.server), "la fenêtre déjà ouverte reste la seule, sur le même Pécule : rien d'autre n'est lancé", JSON.stringify({ first, kept }));
      let extra = 0;
      if (LINUX) {
        // Rangée par le bureau, la fenêtre en revient : c'est tout ce qu'un second lancement sans rien à remettre
        // a à faire. Qu'elle passe devant les autres, c'est le bureau qui en décide.
        const recalled = (await journal("rappel")).length;
        await ask({ reduire: true });
        const away = await until(async () => (tuckedAway(await windowOf("main")) ? true : null), 10_000, "").catch(() => false);
        const back = await again(binary, ["--donnees", data], shellEnv());
        extra = 1;
        const shown = await until(async () => (inView(await windowOf("main")) ? true : null), 10_000, "").catch(() => false);
        check(away === true && back === 0 && shown === true && (await journal("second-lancement")).length === told + 2 && (await journal("second-lancement")).at(-1).jeton === false, "réduite, la fenêtre revient à l'écran quand on lance l'appli une seconde fois", JSON.stringify({ away, back, shown, fenetre: await windowOf("main") }));
        // Sous Wayland, une appli ne rappelle pas elle-même sa fenêtre réduite, et ce lancement ne portait pas de
        // jeton d'activation : le bureau ne l'a pas rendue active, la coque l'a cachée puis remontrée.
        if (WAYLAND) check((await journal("rappel")).length === recalled + 1 && (await journal("rappel")).at(-1).rappel === "remontree", "… sous Wayland, où le bureau ne rappelle pas une fenêtre sans jeton d'activation, la coque l'a cachée puis montrée de nouveau", JSON.stringify((await journal("rappel")).slice(recalled)));
        // Lancée depuis le bureau, l'appli reçoit un jeton d'activation (XDG_ACTIVATION_TOKEN, ou DESKTOP_STARTUP_ID
        // sous X11) : le second lancement le cède au premier, qui le donne à sa fenêtre avant qu'elle se présente.
        // Celui de l'essai est inventé — aucun bureau ne le reconnaît : on contrôle qu'il arrive, et que la fenêtre
        // revient quand même.
        await ask({ reduire: true });
        const awayAgain = await until(async () => (tuckedAway(await windowOf("main")) ? true : null), 10_000, "").catch(() => false);
        const { XDG_ACTIVATION_TOKEN: _, DESKTOP_STARTUP_ID: __, ...bare } = shellEnv();
        const token = await again(binary, ["--donnees", data], { ...bare, [WAYLAND ? "XDG_ACTIVATION_TOKEN" : "DESKTOP_STARTUP_ID"]: "jeton-d-essai-que-nul-bureau-ne-reconnait" });
        extra = 2;
        const shownAgain = await until(async () => (inView(await windowOf("main")) ? true : null), 10_000, "").catch(() => false);
        check(awayAgain === true && token === 0 && shownAgain === true && (await journal("second-lancement")).length === told + 3 && (await journal("second-lancement")).at(-1).jeton === true, "le jeton d'activation que le bureau remet au second lancement arrive à la fenêtre ouverte, qui revient à l'écran", JSON.stringify({ awayAgain, token, shownAgain, dit: (await journal("second-lancement")).at(-1), fenetre: await windowOf("main") }));
        // Un jeton qui n'en est pas un — des espaces, des signes de commande — n'est pas retenu.
        const wrong = await again(binary, ["--donnees", data], { ...bare, XDG_ACTIVATION_TOKEN: "un jeton\tmal écrit", DESKTOP_STARTUP_ID: "" });
        extra = 3;
        await until(async () => (await journal("second-lancement")).length === told + 4, 10_000, "le lancement au jeton mal écrit n'arrive pas").catch(() => null);
        check(wrong === 0 && (await journal("second-lancement")).length === told + 4 && (await journal("second-lancement")).at(-1).jeton === false, "… et un jeton mal écrit n'est pas retenu", JSON.stringify((await journal("second-lancement")).at(-1)));
      }
      // Une adresse au schéma de l'appli, comme un navigateur la remet : elle arrive à la fenêtre ouverte — qui, sans
      // demande de connexion partie d'elle, n'en fait rien (n'importe quel site peut en proposer une).
      const returns = (await journal("retour")).length;
      const carried = await again(binary, ["--donnees", data, `pecule://connexion?code=${"c".repeat(43)}&etat=${"e".repeat(43)}`], shellEnv());
      await until(async () => (await journal("retour")).length === returns + 1, 10_000, "l'adresse portée par le second lancement n'arrive pas à la fenêtre ouverte");
      check(carried === 0 && (await journal("second-lancement")).at(-1)["second-lancement"] === true && (await journal("retour")).at(-1).retour === "connexion" && (await journal("retour-rendu")).length === 0, "une adresse « pecule:// » portée par un second lancement arrive à la fenêtre ouverte, qui n'en fait rien sans demande en cours", String(carried));
      // Une adresse d'un autre schéma n'est pas remise : seulement le lancement.
      const other = await again(binary, ["--donnees", data, "https://exemple.org/connexion?code=x"], shellEnv());
      await until(async () => (await journal("second-lancement")).length === told + extra + 3, 10_000, "le troisième lancement n'arrive pas");
      check(other === 0 && (await journal("second-lancement")).at(-1)["second-lancement"] === false && (await journal("retour")).length === returns + 1, "une adresse d'un autre schéma n'est pas remise à la fenêtre");
      // Une adresse suivie d'options, comme la remettrait un programme qui ne protège pas ses guillemets : le
      // lancement ne fait que la remettre — il n'arrête pas l'appli ouverte, ne se laisse pas piloter, et n'ouvre
      // ni ne crée rien dans un dossier nommé à sa suite.
      const address = `pecule://connexion?code=${"c".repeat(43)}&etat=${"e".repeat(43)}`;
      const quitting = await again(binary, [address, "--donnees", data, "--quitter"], shellEnv());
      const heard = await until(async () => (await journal("second-lancement")).length === told + extra + 4, 10_000, "").then(
        () => true,
        () => false,
      );
      const elsewhere = mkdtempSync(path.join(os.tmpdir(), "pecule-recette-ailleurs-"));
      const opening = await again(binary, [address, "--donnees", elsewhere, "--recette", path.join(elsewhere, "recette.json")], shellEnv(), 20_000);
      check(
        quitting === 0 && heard && (await journal("second-lancement")).at(-1)["second-lancement"] === true && lockOf().pid === first.pid && alive(first.server) && opening === 0 && readdirSync(elsewhere).length === 0,
        "une adresse « pecule:// » suivie d'options ne fait que se remettre : « --quitter » n'arrête pas l'appli ouverte, et rien ne s'ouvre ni ne s'écrit dans un dossier nommé à sa suite",
        JSON.stringify({ quitting, heard, opening, ailleurs: readdirSync(elsewhere), verrou: lockOf().pid === first.pid }),
      );
      rmSync(elsewhere, { recursive: true, force: true });
      // Le dossier des données ne porte, pour cela, que deux fichiers de la fenêtre — que le superviseur admet.
      check(existsSync(path.join(data, "instance.json")) && existsSync(path.join(data, "instance.verrou")), "la fenêtre tient son verrou et son annonce dans le dossier des données");
      if (LINUX) {
        // Sous Linux, le verrou tient au fichier ouvert, pas au fichier posé : un programme lancé par la coque qui en
        // hériterait — le superviseur, le serveur, la base, un processus du moteur de la fenêtre — le tiendrait
        // encore après elle, et plus aucune appli ne s'ouvrirait sur ce dossier. Seule la coque l'a ouvert : lu dans
        // « /proc », où la coque elle-même doit se retrouver — une lecture qui ne verrait rien ne passe pas.
        const lockFile = realpathSync(path.join(data, "instance.verrou"));
        const opened = (pid) => {
          try {
            return readdirSync(`/proc/${pid}/fd`).some((fd) => {
              try {
                return readlinkSync(`/proc/${pid}/fd/${fd}`) === lockFile;
              } catch {
                return false;
              }
            });
          } catch {
            return false;
          }
        };
        const holders = readdirSync("/proc").filter((name) => /^\d+$/.test(name)).map(Number).filter(opened);
        check(JSON.stringify(holders) === JSON.stringify([shell.pid]), "sous Linux, seule la fenêtre tient le verrou du dossier : aucun programme qu'elle a lancé — superviseur, serveur, base, moteur — ne l'a reçu d'elle, et il s'en ira avec elle", JSON.stringify({ holders, coque: shell.pid, lance: [lockOf().pid, lockOf().server, lockOf().mysql] }));
      }
    });

  // ---------- 4. Liens : la fenêtre de Pécule ne quitte jamais Pécule ----------
  await scenario("liens", async () => {
    // « Dehors », c'est tout ce qui n'est pas l'adresse de Pécule : ici la fausse banque, jamais un vrai site.
    const out = (name) => `${bankUrl}/dehors-${name}`;
    await js(`(window.open(${JSON.stringify(out("ouvert"))}, "_blank", "noopener"), 1)`);
    await js(`(() => { const a = document.createElement("a"); a.href = ${JSON.stringify(out("lien"))}; a.target = "_blank"; a.rel = "noreferrer"; document.body.append(a); a.click(); a.remove(); return 1; })()`);
    // Dans la même fenêtre, une navigation chasse la précédente : chacune attend que la coque ait tranché.
    const settled = async (kind, test) => until(async () => (await journal(kind)).some((x) => test(x[kind])), 10_000, `la coque ne tranche pas (${kind})`).catch(() => undefined);
    await js(`(window.location.assign(${JSON.stringify(out("meme-fenetre"))}), 1)`);
    await settled("dehors", (u) => u === out("meme-fenetre"));
    await js(`(window.location.assign("mailto:alex@exemple.invalid"), 1)`);
    await settled("dehors", (u) => u.startsWith("mailto:"));
    // Un schéma qui lancerait une autre appli du Mac (prise en main à distance, partage réseau) : refusé.
    await js(`(window.location.assign("vnc://exemple.invalid"), 1)`);
    await settled("refuse", (u) => u.startsWith("vnc:"));
    await js(`(window.location.assign("smb://exemple.invalid/partage"), 1)`);
    await settled("refuse", (u) => u.startsWith("smb:"));
    const gone = await until(async () => {
      const seen = (await journal("dehors")).map((x) => x.dehors);
      return ["ouvert", "lien", "meme-fenetre"].every((n) => seen.includes(out(n))) && seen.includes("mailto:alex@exemple.invalid") ? seen : null;
    }, 10_000, "les liens extérieurs ne sont pas rendus au navigateur").catch(async () => null);
    check(!!gone, "un lien extérieur part vers le navigateur : nouvelle fenêtre, même fenêtre ou autre schéma", JSON.stringify((await journal("dehors")).map((x) => x.dehors)));
    // La fenêtre, elle, n'a rien demandé à ces adresses : ni la page, ni rien de ce qu'elle garde pour cet hôte.
    await sleep(500);
    check(!bankSeen.some((d) => d.chemin.startsWith("/dehors-")), "… et la fenêtre de Pécule ne demande rien elle-même à cette adresse", JSON.stringify(bankSeen.filter((d) => d.chemin.startsWith("/dehors-"))));
    await until(async () => (await journal("refuse")).length >= 2, 10_000, "les schémas d'autres applis ne sont pas refusés").catch(() => undefined);
    const refused = (await journal("refuse")).map((x) => x.refuse);
    check(refused.some((u) => u.startsWith("vnc:")) && refused.some((u) => u.startsWith("smb:")) && !(await journal("dehors")).some((x) => /^(vnc|smb):/.test(x.dehors)), "un lien vers une autre appli de l'ordinateur (vnc, smb) est refusé, pas remis au système", JSON.stringify(refused));
    // Les boutons de l'écran de démarrage ne valent rien depuis une page de Pécule.
    await js(`(window.location.assign("pecule-action://reessayer"), 1)`);
    await sleep(500);
    const st = await state();
    check(st.origine === `${origin}/` && alive(lockOf().server), "« Réessayer », appelé depuis une page, ne relance rien");
    check(st.fenetres.find((f) => f.label === "main").url.startsWith(origin) && !st.fenetres.some((f) => f.label === "banque"), "la fenêtre reste sur Pécule, aucune autre ne s'ouvre", JSON.stringify(st.fenetres));
    await js(`(window.open("/api/health", "_blank", "noopener"), 1)`);
    const doc = await until(async () => (await state()).fenetres.find((f) => f.label.startsWith("document-")), 10_000, "un fichier de Pécule ne s'ouvre pas dans une fenêtre de l'appli");
    check(doc.url === `${origin}/api/health`, "un fichier de Pécule s'ouvre dans une fenêtre de l'appli", doc.url);
    await until(async () => (await text(doc.label)).includes('"pret"'), 10_000, "le fichier ne s'affiche pas");
    check(true, "… et s'y affiche");
    if (WINDOWS) {
      // La fenêtre d'un document porte la barre de menus de l'appli : « Fermer la fenêtre » y ferme le document,
      // jamais la fenêtre principale — qui quitterait Pécule derrière lui. La coque le demande à Windows, pas à
      // Tauri, qui dit sans clavier une fenêtre dont la page l'a pris (`selon_tauri`, dit ici pour mémoire).
      const where = (taken) => (taken?.premier_plan ? "au premier plan du bureau" : "active dans le fil de l'appli, ce bureau n'ayant pas de premier plan");
      const taken = await ask({ focus: true, fenetre: doc.label });
      check(taken?.prise === true, `la fenêtre du document passe devant (${where(taken)} ; selon Tauri : ${taken?.selon_tauri})`, JSON.stringify(taken));
      await ask({ menu: "fermer" });
      const gone = await until(async () => ((await state()).fenetres.some((f) => f.label === doc.label) ? null : true), 10_000, "").catch(() => false);
      let main = await windowOf("main");
      check(gone === true && main?.visible === true && main.url.startsWith(origin) && alive(lockOf().pid) && alive(lockOf().server), "Fichier → « Fermer la fenêtre », devant la fenêtre d'un document, ne ferme qu'elle : la fenêtre principale reste, Pécule aussi", JSON.stringify({ gone, main: main?.visible, url: main?.url }));
      // Son raccourci, que la barre de cette fenêtre annonce : frappé dans un document, il le ferme — lui seul. Une
      // autre touche de la barre n'y est pas prise : elle est au document (l'imprimer, y chercher).
      const before = (await state()).fenetres.map((f) => f.label);
      await js(`(window.open("/api/health", "_blank", "noopener"), 1)`);
      const second = await until(async () => (await state()).fenetres.find((f) => f.label.startsWith("document-") && !before.includes(f.label)), 10_000, "un second document ne s'ouvre pas");
      await until(async () => (await text(second.label)).includes('"pret"'), 10_000, "le second document ne s'affiche pas");
      const front = await ask({ focus: true, fenetre: second.label });
      const printed = (await journal("imprimer")).length;
      const other = await ask({ frappe: "Ctrl+P", reelle: false, fenetre: second.label });
      check(other?.prise === false && (await journal("imprimer")).length === printed && (await state()).fenetres.some((f) => f.label === second.label), "dans la fenêtre d'un document, la coque ne prend pas « Ctrl+P » : la touche est au document", JSON.stringify(other));
      // « F11 », que la barre annonce aussi : le plein écran de cette fenêtre-là, d'où la même touche fait revenir.
      const real = REAL_KEYS && front?.premier_plan === true;
      const fullOf = async (label) => (await windowOf(label))?.plein;
      const f11 = await ask({ frappe: "F11", reelle: real, fenetre: second.label });
      const full = await until(async () => ((await fullOf(second.label)) === true ? true : null), 10_000, "").catch(() => false);
      const mainFull = await fullOf("main");
      await ask({ frappe: "F11", reelle: real, fenetre: second.label });
      const back = await until(async () => ((await fullOf(second.label)) === false ? true : null), 10_000, "").catch(() => false);
      check(full === true && back === true && mainFull === false, `« F11 », frappé dans la fenêtre d'un document (${f11?.chemin}), la met en plein écran — elle, pas la fenêtre de Pécule —, puis l'en retire`, JSON.stringify({ f11, full, back, mainFull }));
      const struck = await ask({ frappe: "Ctrl+W", reelle: real, fenetre: second.label });
      const closed = await until(async () => ((await state()).fenetres.some((f) => f.label === second.label) ? null : true), 10_000, "").catch(() => false);
      main = await windowOf("main");
      const said = (await journal("ferme")).some((x) => x.ferme === second.label);
      check(closed === true && said && main?.visible === true && main.url.startsWith(origin) && alive(lockOf().pid) && alive(lockOf().server), `« Ctrl+W », frappé dans la fenêtre d'un document (${struck?.chemin}), ne ferme qu'elle`, JSON.stringify({ front, struck, closed, said, main: main?.visible }));
      if (REAL_KEYS) check(front?.premier_plan === true && struck?.chemin === "le clavier de la machine", "… et c'est bien le clavier de la machine qui l'a frappé, la fenêtre du document au premier plan", JSON.stringify({ front, struck }));
      if ((await state()).fenetres.some((f) => f.label === second.label)) await ask({ fermer: true, fenetre: second.label });
    }
    if (LINUX) {
      // De même sous Linux : la fenêtre d'un document porte la barre de menus de l'appli, et « Fermer la fenêtre » y
      // ferme le document, jamais la fenêtre principale. La coque retient la dernière fenêtre que le bureau a mise
      // devant : ni le clavier de l'instant, que le menu déroulé prend à sa fenêtre, ni l'état de fenêtre active
      // (`active`), que le bureau de cet essai, sous X11, dit vrai des deux à la fois.
      const actives = async () => (await state()).fenetres.map((f) => [f.label, f.devant, f.active]);
      const front = await until(async () => { const all = (await state()).fenetres; return all.find((f) => f.label === doc.label)?.devant === true && all.filter((f) => f.devant === true).length === 1 ? true : null; }, 10_000, "").catch(() => false);
      check(front === true, "la fenêtre du document, qui vient de s'ouvrir, est celle que la coque tient pour devant — elle seule", JSON.stringify(await actives()));
      await ask({ menu: "fermer" });
      const gone = await until(async () => ((await state()).fenetres.some((f) => f.label === doc.label) ? null : true), 10_000, "").catch(() => false);
      let main = await windowOf("main");
      check(gone === true && main?.visible === true && main.url.startsWith(origin) && alive(lockOf().pid) && alive(lockOf().server), "Fichier → « Fermer la fenêtre », devant la fenêtre d'un document, ne ferme qu'elle : la fenêtre principale reste, Pécule aussi", JSON.stringify({ gone, main: main?.visible, url: main?.url, actives: await actives() }));
      // Son raccourci, que la barre de cette fenêtre annonce : frappé dans un document, il le ferme — lui seul. Une
      // autre touche de la barre n'y est pas prise : elle est au document (l'imprimer, y chercher).
      const before = (await state()).fenetres.map((f) => f.label);
      await js(`(window.open("/api/health", "_blank", "noopener"), 1)`);
      const second = await until(async () => (await state()).fenetres.find((f) => f.label.startsWith("document-") && !before.includes(f.label)), 10_000, "un second document ne s'ouvre pas");
      await until(async () => (await text(second.label)).includes('"pret"'), 10_000, "le second document ne s'affiche pas");
      const printed = (await journal("imprimer")).length;
      await ask({ frappe: "Ctrl+P", fenetre: second.label });
      await sleep(500);
      check((await journal("imprimer")).length === printed && (await state()).fenetres.some((f) => f.label === second.label), "dans la fenêtre d'un document, la coque ne prend pas « Ctrl+P » : la touche est au document", JSON.stringify((await journal("imprimer")).slice(printed)));
      // « F11 », que la barre annonce aussi : le plein écran de cette fenêtre-là, d'où la même touche fait revenir.
      const fullOf = async (label) => (await windowOf(label))?.plein;
      await ask({ frappe: "F11", fenetre: second.label });
      const full = await until(async () => ((await fullOf(second.label)) === true ? true : null), 10_000, "").catch(() => false);
      const mainFull = await fullOf("main");
      await ask({ frappe: "F11", fenetre: second.label });
      const back = await until(async () => ((await fullOf(second.label)) === false ? true : null), 10_000, "").catch(() => false);
      check(full === true && back === true && mainFull === false, "« F11 », frappé dans la fenêtre d'un document, la met en plein écran — elle, pas la fenêtre de Pécule —, puis l'en retire", JSON.stringify({ full, back, mainFull }));
      await ask({ frappe: "Ctrl+W", fenetre: second.label });
      const closed = await until(async () => ((await state()).fenetres.some((f) => f.label === second.label) ? null : true), 10_000, "").catch(() => false);
      main = await windowOf("main");
      const said = (await journal("ferme")).some((x) => x.ferme === second.label);
      check(closed === true && said && main?.visible === true && main.url.startsWith(origin) && alive(lockOf().pid) && alive(lockOf().server), "« Ctrl+W », frappé dans la fenêtre d'un document, ne ferme qu'elle", JSON.stringify({ closed, said, main: main?.visible }));
      if ((await state()).fenetres.some((f) => f.label === second.label)) await ask({ fermer: true, fenetre: second.label });
    }
    if ((await state()).fenetres.some((f) => f.label === doc.label)) await ask({ fermer: true, fenetre: doc.label });
  });

  // ---------- 4 bis. Les confirmations des pages : une vraie question, une vraie réponse ----------
  await scenario("confirmations", async () => {
    const yes = await js(`confirm("Supprimer ce document ?")`);
    await ask({ dialogues: false });
    const no = await js(`confirm("Supprimer ce document ?")`);
    await ask({ dialogues: true });
    const asked = await journal("dialogue");
    check(yes === true && no === false, "confirm() rend la réponse donnée : oui, puis non", `${JSON.stringify(yes)} ${JSON.stringify(no)}`);
    check(asked.length === 2 && asked.every((d) => d.dialogue === "Supprimer ce document ?" && d.titre === "Pécule"), "la question est posée par la coque, au nom de Pécule", JSON.stringify(asked));
    check((await js(`(alert("Bien noté"), typeof confirm)`)) === "function" && (await journal("dialogue")).some((d) => d.dialogue === "Bien noté"), "alert() est montré lui aussi");
  });

  // ---------- 5. Banque : l'accord se donne dans sa fenêtre, le retour https revient au serveur local ----------
  for (const mode of ["302", "js"])
    await scenario(`banque (retour par ${mode === "302" ? "redirection du serveur" : "la page"})`, async () => {
      bankReturn = `https://localhost:${new URL(origin).port}/reglages/comptes?code=essai-${mode}&state=inconnu`;
      const before = (await journal("retour")).length;
      // Ce que le serveur rend à l'écran dans l'appli de bureau : l'adresse de la banque, emballée pour la coque.
      await js(`(window.location.assign(${JSON.stringify(`pecule-banque://ouvrir?vers=${encodeURIComponent(`${bankUrl}/accord?mode=${mode}`)}`)}), 1)`);
      // Sous Windows, une fenêtre qui vient de naître est encore sur une page vide : on attend qu'elle dise où elle va.
      const opened = await until(async () => { const w = await windowOf("banque"); return w && w.url !== "about:blank" ? w : null; }, 10_000, "la fenêtre de la banque ne s'ouvre pas");
      check(opened.url.startsWith(bankUrl), "l'accord s'ouvre dans la fenêtre de la banque", opened.url);
      check((await windowOf("main")).url.startsWith(origin), "la fenêtre de Pécule ne quitte pas Pécule");
      await waitText("Banque d'essai", "banque");
      await capture(`banque-${mode}`, "banque");
      await until(async () => (await windowOf("banque"))?.titre.startsWith("127.0.0.1 — "), 10_000, "le titre de la fenêtre ne dit pas chez qui l'on est");
      check(true, "le titre de la fenêtre dit chez qui l'on est");
      // Ce qu'une page de banque piégée tenterait : faire rejouer une adresse de Pécule par la fenêtre qui a la
      // session (ici, la sauvegarde complète), ou lancer une autre appli.
      const downloads = (await journal("telechargement")).length;
      for (const trap of [`${origin}/api/backup`, `https://localhost:${new URL(origin).port}/api/backup`, "vnc://exemple.invalid"]) await js(`(window.location.href = ${JSON.stringify(trap)}, 1)`, "banque");
      await sleep(1200);
      const after = await state();
      check((await journal("retour")).length === before && (await journal("telechargement")).length === downloads && after.fenetres.find((f) => f.label === "main").url.startsWith(origin) && after.fenetres.find((f) => f.label === "banque").url.startsWith(bankUrl), "la fenêtre de la banque ne fait rien rejouer par celle de Pécule, et ne lance aucune appli", JSON.stringify(after.journal.slice(-4)));
      // Le site d'une banque n'a ni micro, ni caméra, ni position : avec un micro sur la machine, sa demande est refusée.
      if (mic) {
        const asked = await jsAsync(`try { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); s.getTracks().forEach((t) => t.stop()); return "donné"; } catch (e) { return e.name; }`, "banque");
        check(asked === "NotAllowedError", "le site d'une banque demande le micro : la fenêtre le lui refuse", String(asked));
      }
      await click("Donner mon accord", "banque");
      await until(async () => (await journal("retour")).length > before, 15_000, "le retour de la banque n'est pas reconnu");
      const back = (await journal("retour")).at(-1).retour;
      check(back === `${origin}/reglages/comptes?code=essai-${mode}&state=inconnu`, "le retour en https://localhost est rendu au serveur local, chemin et code intacts", back);
      await until(async () => !(await windowOf("banque")), 10_000, "la fenêtre de la banque ne se referme pas");
      // Le serveur a reçu le retour : il ne connaît pas cette demande, et ramène aux connexions.
      await waitPath((p) => p === "/reglages/connexions", "le serveur ne reçoit pas le retour");
      check(true, "la fenêtre de la banque se referme, Pécule reprend aux connexions");
      // La fenêtre de la banque n'a jamais eu le témoin de session de Pécule.
      check(!bankSeen.some((d) => d.temoins.includes("pecule_session")), "la banque n'a pas reçu le témoin de session de Pécule", JSON.stringify(bankSeen.filter((d) => d.temoins)));
    });

  // ---------- 6. Téléchargement ----------
  await scenario("téléchargement", async () => {
    // La page revient tout juste de la banque : elle finit de se charger avant le geste, comme pour une personne.
    await waitApp();
    await sleep(500);
    await js(`(() => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["essai de la recette"], { type: "text/plain" })); a.download = "recette.txt"; document.body.append(a); a.click(); a.remove(); return 1; })()`);
    const done = await until(async () => (await journal("telecharge")).at(-1), 15_000, "le téléchargement n'aboutit pas");
    const file = path.join(work, "recette.txt");
    check(done.ok === true && existsSync(file) && readFileSync(file, "utf8") === "essai de la recette", "un fichier fabriqué par la page se télécharge", JSON.stringify(done));
  });

  // ---------- 6 bis. Sous Windows : un fichier déposé dans la fenêtre ----------
  // Tauri y remplace d'office la cible de dépôt de WebView2 par la sienne : la page ne recevrait plus les fichiers
  // qu'on y dépose. La coque la lui laisse. Le fichier est tiré pour de vrai — c'est Windows qui joue le
  // glisser-déposer, souris de la machine au-dessus de la page — : seulement sur une machine que l'essai a pour lui.
  if (WINDOWS)
    await scenario("fichier déposé", async () => {
      if (!REAL_KEYS) return void console.log("  (le dépôt d'un fichier se joue avec la souris de la machine : seulement sur une machine que l'essai a pour lui, --clavier)");
      await js(`(location.assign(${JSON.stringify(`${origin}/documents`)}), 1)`);
      await waitPath((p) => p === "/documents", "le Coffre ne s'ouvre pas");
      await waitApp();
      await sleep(800);
      // Un PDF d'une page vide : un genre de fichier que le Coffre prend.
      const file = path.join(work, "document-depose.pdf");
      writeFileSync(file, "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/MediaBox[0 0 200 200]/Parent 2 0 R>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
      // Ce que la page reçoit, lu avant l'écran : l'entrée, le survol, puis le dépôt et ses fichiers.
      await js(`(window.__depot = { entrees: 0, survols: 0, depot: null }, ["dragenter", "dragover", "drop"].forEach((nom) => window.addEventListener(nom, (e) => { const d = window.__depot; if (nom === "dragenter") d.entrees++; else if (nom === "dragover") d.survols++; else d.depot = { fichiers: [...(e.dataTransfer?.files ?? [])].map((f) => f.name + " (" + f.size + ")"), genres: [...(e.dataTransfer?.types ?? [])] }; }, true)), 1)`);
      const batches = async () => (await jsAsync(`return (await (await fetch("/api/imports")).json()).batches ?? []`)).length;
      const before = await batches();
      let front = await ask({ devant: true });
      for (let turn = 0; turn < 20 && !(front.devant && front.bureau); turn++) {
        await sleep(250);
        front = await ask({ devant: true });
      }
      // Pendant que le fichier est tenu au-dessus de la page (une seconde après le début, pour deux secondes), une
      // image de l'écran : ce que Pécule montre à qui tire un fichier.
      const [dropped] = await Promise.all([ask({ tirer: file }), screenImage("depot-survol", 900)]);
      await sleep(1_500);
      const seen = await js("window.__depot");
      // Le fichier est parti d'une fenêtre que la recette a mise devant, comme on le tire de l'Explorateur : la
      // fenêtre de Pécule reprend le devant ensuite — la suite de l'essai y compte.
      const again = await until(async () => { const f = await ask({ devant: true }); return f.devant && f.bureau ? f : null; }, 5_000, "").catch(() => ask({ devant: true }));
      console.log(`  (dépôt : ${JSON.stringify(dropped)} ; la page : ${JSON.stringify(seen)} ; ensuite, la fenêtre de Pécule est ${again.devant ? "de nouveau devant" : `derrière : ${JSON.stringify(again)}`})`);
      if (!dropped.lache) {
        // Le glisser-déposer de Windows n'a pas pu être joué sur cette machine : rien n'est prouvé, dans un sens ni dans l'autre.
        check(false, "le glisser-déposer de Windows n'a pas pu être joué : le dépôt d'un fichier n'est pas essayé", JSON.stringify(dropped));
        return;
      }
      check(seen.entrees > 0 && seen.survols > 0, "un fichier tiré au-dessus de la fenêtre arrive à la page : elle voit l'entrée et le survol", JSON.stringify(seen));
      check(dropped.ok === true && seen.depot?.fichiers?.[0] === `document-depose.pdf (${statSync(file).size})`, "lâché, il est remis à la page, avec son nom et sa taille", JSON.stringify({ dropped, seen }));
      const taken = await until(async () => ((await batches()) === before + 1 ? true : null), 30_000, "").catch(() => false);
      check(taken === true, "… et le Coffre le prend : un import s'ouvre", `${before} → ${await batches()}`);
      // L'import de l'essai est retiré : la suite retrouve le Coffre comme il était.
      await jsAsync(`const all = (await (await fetch("/api/imports")).json()).batches ?? []; for (const b of all) await fetch("/api/imports/" + b.id, { method: "DELETE" }); return all.length`).catch(() => null);
      check((await mainPath())?.startsWith("/documents") === true || (await mainPath())?.startsWith("/import") === true, "la fenêtre est restée sur Pécule : elle n'est pas partie afficher le fichier", String(await mainPath()));

      // D'où qu'on soit : tiré au-dessus d'un autre écran que le Coffre, le fichier fait dire à l'écran où il ira ;
      // lâché là, il est remis au Coffre, qui s'ouvre et le prend.
      await js(`(location.assign(${JSON.stringify(`${origin}/budget`)}), 1)`);
      await waitPath((p) => p === "/budget", "le budget ne s'ouvre pas");
      await waitApp();
      await sleep(800);
      const other = path.join(work, "document-ailleurs.pdf");
      writeFileSync(other, "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/MediaBox[0 0 300 300]/Parent 2 0 R>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
      // Le voile que l'écran pose pendant le survol, relevé par la page elle-même : il n'est là que le temps du geste.
      await js(`(window.__voile = [], new MutationObserver(() => { const v = document.querySelector(".drop-anywhere"); if (v && !window.__voile.includes(v.innerText)) window.__voile.push(v.innerText); }).observe(document.body, { childList: true, subtree: true }), window.__essaiAilleurs = 1, 1)`);
      const lots = await batches();
      front = await ask({ devant: true });
      for (let turn = 0; turn < 20 && !(front.devant && front.bureau); turn++) {
        await sleep(250);
        front = await ask({ devant: true });
      }
      const [elsewhere] = await Promise.all([ask({ tirer: other }), screenImage("depot-ailleurs", 900)]);
      const veil = await js("window.__voile").catch(() => []);
      await until(async () => { const f = await ask({ devant: true }); return f.devant && f.bureau ? f : null; }, 5_000, "").catch(() => null);
      check(elsewhere.lache === true && veil.some((said) => said.includes("Pécule s'occupe du reste")), "tiré au-dessus d'un autre écran que le Coffre, le fichier fait dire à l'écran où il ira : « Dépose : Pécule s'occupe du reste »", JSON.stringify({ elsewhere, veil }));
      const there = await until(async () => ((await mainPath()) === "/documents" ? true : null), 20_000, "").catch(() => false);
      const kept = await until(async () => ((await batches()) === lots + 1 ? true : null), 30_000, "").catch(() => false);
      check(there === true && kept === true && (await js("window.__essaiAilleurs === 1")) === true, "lâché là, il est remis au Coffre, qui s'ouvre sans recharger la page et le prend : un import s'ouvre", `${await mainPath()} · ${lots} → ${await batches()}`);
      await jsAsync(`const all = (await (await fetch("/api/imports")).json()).batches ?? []; for (const b of all) await fetch("/api/imports/" + b.id, { method: "DELETE" }); return all.length`).catch(() => null);
      await js(`(location.assign(${JSON.stringify(`${origin}/`)}), 1)`);
      await waitPath((p) => p === "/", "l'accueil ne revient pas");
      await waitApp();
    });

  // ---------- 6 ter. Sous Windows : le choix de fichiers de la page, quand c'est la coque qui le demande ----------
  // Un navigateur n'ouvre le choix de fichiers d'une page que sur le geste d'une personne : la coque joue donc
  // cette demande comme un geste (`jouer_comme_un_geste`, main.rs), et c'est ce qui est contrôlé ici. Ce que
  // WebView2 fait d'un script joué tel quel est relevé à côté, sans être contrôlé : le 06/12/2026, sur la machine
  // de GitHub, il ouvrait le dialogue aussi — rien ne le documente, la coque n'en dépend pas. C'est le vrai
  // dialogue de Windows qui s'ouvre : seulement sur une machine que l'essai a pour lui, où il le referme.
  if (WINDOWS)
    await scenario("choix de fichiers", async () => {
      if (!REAL_KEYS) return void console.log("  (le choix de fichiers ouvre un vrai dialogue de Windows : seulement sur une machine que l'essai a pour lui, --clavier)");
      await js(
        `(() => { const c = document.createElement("input"); c.type = "file"; c.id = "essai-choix"; c.hidden = true; window.__choix = []; for (const n of ["cancel", "change"]) c.addEventListener(n, () => window.__choix.push(n)); document.body.append(c); return 1; })()`,
      );
      let front = await ask({ devant: true });
      for (let turn = 0; turn < 20 && !(front.devant && front.bureau); turn++) {
        await sleep(250);
        front = await ask({ devant: true });
      }
      // Plus aucun geste récent : la page ne tient plus rien d'une touche ou d'un clic d'avant.
      await sleep(6_000);
      // Sans geste, d'abord : ce que WebView2 fait d'un script que la coque joue tel quel. Relevé, pas contrôlé.
      await js(`(document.getElementById("essai-choix").click(), 1)`);
      await sleep(2_500);
      const plain = await ask({ clavier: true });
      console.log(`  (choix de fichiers demandé par un script joué tel quel : ${plain.autre ? `un dialogue s'ouvre ${JSON.stringify(plain.autre)}` : "rien ne s'ouvre"})`);
      if (plain.autre) await escapeDialog();
      await js("(window.__choix.length = 0, 1)");
      const asked = await ask({ geste: `document.getElementById("essai-choix").click()` });
      const dialog = asked?.ok ? await until(async () => ((k) => (k.autre ? k : null))(await ask({ clavier: true })), 12_000, "").catch(() => null) : null;
      await screenImage("choix-de-fichiers", 1_500);
      check(
        asked?.ok === true && dialog?.autre?.a_pecule === true,
        "le choix de fichiers de la page s'ouvre quand la coque joue sa demande comme le geste d'une personne : le dialogue de Windows, tenu par la fenêtre de Pécule",
        JSON.stringify({ asked, dialog: dialog ?? (await ask({ clavier: true })), refus: (await journal("geste-refuse")).slice(-1) }),
      );
      const shut = dialog ? await escapeDialog() : false;
      const told = await until(async () => ((t) => (t.length ? t : null))(await js("window.__choix")), 5_000, "").catch(() => []);
      check(shut && told.join() === "cancel", "« Échap » le referme : la page apprend qu'aucun fichier n'a été choisi, et la fenêtre de Pécule reprend le devant", JSON.stringify({ shut, told }));
      await js(`(document.getElementById("essai-choix")?.remove(), delete window.__choix, 1)`);
      await ask({ devant: true });
    });

  // ---------- 6 quater. Sous Windows et sous Linux : des fichiers remis à l'appli ----------
  // Ni Windows ni Linux n'ont d'icône du Dock où lâcher un fichier : on le glisse sur le raccourci de Pécule, ou on
  // le lui fait ouvrir — ce qui lance un second programme, qui porte son chemin. Il le remet à la fenêtre ouverte et
  // s'arrête (instance.rs). Sous Windows, la coque donne alors les fichiers au champ de dépôt de la page, sans
  // dialogue (`remettre_au_champ_de_depot`, main.rs) ; sous Linux, elle demande à la page le geste de « Déposer un
  // document… » et répond à son choix de fichiers par eux, comme sur Mac (depot.rs). Leur lot s'ouvre au Coffre.
  // Rien ici n'est frappé ni cliqué : ce sont de vrais lancements du programme, comme le système les fait.
  if (ONE_PER_FOLDER)
    await scenario("fichiers remis à l'appli", async () => {
      const screen = () => js("location.pathname + location.search");
      const home = async () => {
        await ask({ menu: "aller:/" });
        await until(async () => (await screen()) === "/", 20_000, "l'accueil ne s'ouvre pas");
        await shellUp();
        await js("(window.__essaiRemis = 1, 1)");
      };
      const marked = () => js("window.__essaiRemis === 1");
      const count = async (kind) => (await journal(kind)).length;
      const last = async (kind) => (await journal(kind)).at(-1)?.[kind];
      const given = async () => (await journal("depot-rendu")).map((x) => x["depot-rendu"]);
      const dir = path.join(work, "remis");
      const note = (name, content) => {
        mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
        writeFileSync(path.join(dir, name), content);
        return path.join(dir, name);
      };
      const one = note("note-seule.txt", "Une note d'essai : rien de réel.\n");
      note("Papiers/a.txt", "La première note du dossier.\n");
      note("Papiers/2026/a.txt", "Une autre note, du même nom, dans un sous-dossier.\n");
      // Ce que le système range de lui-même dans un dossier — Windows, ou le gestionnaire de fichiers d'un bureau de
      // Linux : la coque ne le remet pas.
      if (LINUX) {
        note("Papiers/.directory", "[Desktop Entry]\nIcon=folder\n");
        note("Papiers/.hidden", "brouillon.txt\n");
      } else {
        note("Papiers/desktop.ini", "[.ShellClassInfo]\n");
        note("Papiers/Thumbs.db", "x");
      }
      await home();
      if (WINDOWS) check((await js(`document.querySelectorAll('input[type="file"][data-shell="depot"]').length`)) === 1, "la page porte le champ de dépôt que la fenêtre sait remplir, et un seul");
      const [asked, rendered, launches] = [await count("choix-de-fichiers"), (await given()).length, await count("second-lancement")];

      // Un fichier et un dossier glissés sur le raccourci : le programme lancé les remet à la fenêtre ouverte.
      const carried = await again(binary, ["--donnees", data, one, path.join(dir, "Papiers")], shellEnv());
      const lot = await lotAfter([]).catch((e) => e);
      check(
        carried === 0 && (await last("second-lancement")) === "depot" && JSON.stringify((await given()).slice(rendered)) === "[3]" && JSON.stringify(lot.paths) === JSON.stringify(["a (2).txt", "a.txt", "note-seule.txt"]) && (await marked()),
        `un fichier et un dossier remis à l'appli, ${LINUX ? "comme le bureau les lui fait ouvrir" : "comme glissés sur son raccourci"} : le programme lancé les passe à la fenêtre ouverte et s'arrête ; la page les reçoit — ceux du dossier compris, sans ce que ${LINUX ? "le bureau" : "Windows"} y range de lui-même, deux du même nom distingués — et ouvre leur lot au Coffre, sans recharger`,
        `${carried} · ${JSON.stringify(await last("second-lancement"))} · rendus ${JSON.stringify((await given()).slice(rendered))} · ${lot instanceof Error ? lot.message : JSON.stringify(lot)} · ${JSON.stringify((await journal("depot-refuse")).concat(await journal("depot-sans-champ")).slice(-2))}`,
      );
      // Sous Windows, la recette dit quelle autre fenêtre aurait pris le clavier — un dialogue. Sous Linux, la coque
      // répond elle-même au choix de fichiers de la page : une question laissée au dialogue de GTK serait notée.
      const quiet = WINDOWS ? await ask({ clavier: true }) : {};
      const windows = (await state()).fenetres.filter((f) => f.label === "main");
      check(
        (await count("choix-de-fichiers")) === asked && (quiet.autre ?? null) === null && (await count("depot-sans-champ")) === 0 && (await count("depot-refuse")) === 0 && windows.length === 1 && windows[0].visible === true,
        "… sans dialogue : aucun choix de fichiers n'est demandé ni ouvert, et la fenêtre déjà ouverte reste la seule, à l'écran",
        JSON.stringify({ questions: await count("choix-de-fichiers"), quiet, windows: windows.length }),
      );
      await capture("remis-lot");

      // Un lancement qui porte une adresse de l'appli — le retour d'un navigateur, que n'importe quel site peut
      // proposer — ne remet aucun fichier, quoi qu'il porte d'autre.
      const [deposits, returns] = [await count("depot"), await count("retour")];
      const both = await again(binary, ["--donnees", data, `pecule://connexion?code=${"c".repeat(43)}&etat=${"e".repeat(43)}`, one], shellEnv());
      await until(async () => (await count("retour")) === returns + 1, 10_000, "l'adresse portée par le lancement n'arrive pas à la fenêtre ouverte").catch(() => null);
      check(both === 0 && (await last("second-lancement")) === true && (await count("depot")) === deposits && (await given()).length === rendered + 1, "un lancement qui porte une adresse « pecule:// » ne remet aucun fichier, quoi qu'il porte d'autre", JSON.stringify({ both, porte: await last("second-lancement"), depots: await count("depot") }));
      // Un chemin qui n'existe pas, un nom sans son chemin : rien n'est remis, la fenêtre revient seulement devant.
      const none = await again(binary, ["--donnees", data, path.join(dir, "n-existe-pas.pdf"), "note-seule.txt"], shellEnv());
      await until(async () => (await count("second-lancement")) === launches + 3, 10_000, "le troisième lancement n'arrive pas").catch(() => null);
      check(none === 0 && (await last("second-lancement")) === false && (await count("depot")) === deposits, "un chemin qui n'existe pas, ou un nom sans son chemin, n'est pas un fichier remis : la fenêtre revient seulement devant", JSON.stringify({ none, porte: await last("second-lancement"), depots: await count("depot") }));

      // Hors d'une page de Pécule — l'écran du lieu —, des fichiers remis attendent : rien n'est demandé à cet écran.
      // De retour devant Pécule, la page dit ce qu'elle sait faire, et ils lui sont remis.
      await ask({ menu: "changer" });
      await until(async () => (await text().catch(() => "")).includes("Y rester"), 30_000, "l'écran du lieu ne s'ouvre pas");
      await sleep(600);
      const waiting = await again(binary, ["--donnees", data, one], shellEnv());
      await until(async () => (await count("depot")) === deposits + 1, 10_000, "les fichiers remis n'arrivent pas à la fenêtre").catch(() => null);
      await sleep(2_000);
      check(waiting === 0 && (await last("depot")) === 1 && (await given()).length === rendered + 1 && (await count("choix-de-fichiers")) === asked && (await text()).includes("Y rester"), "sur l'écran du lieu, des fichiers remis attendent : rien n'est demandé à cet écran, qui reste", JSON.stringify([waiting, await last("depot"), await given()]));
      await press("Y rester", async () => (await windowOf("main"))?.url.startsWith(origin) && !(await text()).includes("Y rester"), "« Y rester » ne ramène pas devant Pécule");
      const late = await lotAfter([lot.id].filter(Boolean)).catch((e) => e);
      check(JSON.stringify((await given()).slice(rendered)) === "[3,1]" && JSON.stringify(late.paths) === JSON.stringify(["note-seule.txt"]) && (await count("choix-de-fichiers")) === asked, "de retour devant Pécule, la page dit ce qu'elle sait faire et reçoit les fichiers qui l'attendaient : leur lot s'ouvre au Coffre", `rendus ${JSON.stringify((await given()).slice(rendered))} · ${late instanceof Error ? late.message : JSON.stringify(late)}`);

      // Les lots de l'essai sont annulés : ce foyer n'en garde rien à relire.
      for (const id of [lot.id, late.id].filter(Boolean)) await jsAsync(`return (await fetch("/api/imports/${id}", { method: "DELETE" })).status`).catch(() => null);
      await home();
    });

  // ---------- 6 quater. La liste de raccourcis de la barre des tâches (Windows), les gestes de l'icône (Linux) ----------
  // Ce que montre un clic droit sur le bouton de Pécule dans la barre des tâches : des tâches que Windows garde et
  // lance lui-même — le programme, avec le nom du geste (« --geste », liste.rs). Windows ne rend pas la liste qu'il
  // tient, et en recette elle ne lui est pas donnée : l'essai lit ce que la coque lui aurait donné, et joue chaque
  // tâche comme Windows la jouerait, par un vrai lancement du programme. La liste donnée pour de bon, sur l'appli
  // installée, et retirée avec elle : `installateur.mjs`.
  // Sous Linux, ce sont les gestes de l'entrée de l'appli au menu des applications (« Actions ») : le bureau les
  // propose au clic droit sur son icône, et les lance de même. En recette, rien n'est écrit dans le compte : l'essai
  // lit les gestes que la coque aurait donnés à l'entrée, et les joue par un vrai lancement du programme. L'entrée
  // écrite pour de bon, lue et lancée par GIO dans un compte à l'essai : `appimage.mjs`.
  if (WINDOWS || LINUX)
    await scenario("liste de raccourcis", async () => {
      // Qui garde ces tâches et les lance ; Windows les sépare par des filets, une entrée du bureau n'en a pas.
      const keeper = WINDOWS ? "Windows" : "le bureau";
      const RULE = WINDOWS ? ["—"] : [];
      const screen = () => js("location.pathname + location.search");
      const count = async (kind) => (await journal(kind)).length;
      const last = async (kind) => (await journal(kind)).at(-1)?.[kind];
      const played = async (id) => (await journal("menu")).filter((j) => j.menu === id).length;
      const palette = () => js(`!!document.querySelector('[role="dialog"][aria-label="Rechercher"]')`);
      const task = (...more) => again(binary, ["--donnees", data, ...more], shellEnv());
      const listed = () => ask({ liste: true });
      const shape = (l) => JSON.stringify((l.taches ?? []).map((t) => t?.geste ?? "—"));
      const home = async () => {
        await ask({ menu: "aller:/" });
        await until(async () => (await screen()) === "/", 20_000, "l'accueil ne s'ouvre pas");
        await shellUp();
        await js("(window.__essaiListe = 1, 1)");
      };
      const marked = () => js("window.__essaiListe === 1");
      await home();

      const FULL = ["recherche", "conversation", ...RULE, "aller:/", "aller:/operations", "aller:/mois", "aller:/budget", "aller:/soldes", ...RULE, "synchroniser"];
      const TITLES = ["Rechercher…", "Nouvelle conversation", ...RULE, "Tableau de bord", "Opérations", "Analyse", "Budget", "Soldes à venir", ...RULE, "Synchroniser les banques"];
      const list = await until(async () => { const l = await listed(); return shape(l) === JSON.stringify(FULL) ? l : null; }, 20_000, "").catch(() => listed());
      const tasks = (list.taches ?? []).filter(Boolean);
      const quoted = /[ \t"]/.test(data) ? `"${data}"` : data;
      check(
        list.donnee === true && list.reelle === false && (list.refus ?? null) === null && shape(list) === JSON.stringify(FULL) && JSON.stringify((list.taches ?? []).map((t) => t?.titre ?? "—")) === JSON.stringify(TITLES),
        WINDOWS
          ? "la liste de raccourcis porte ce que porte le menu de l'icône — la recherche, une conversation, les cinq premiers écrans, la lecture des banques, sous les mêmes noms — et, en recette, elle n'est pas donnée à Windows"
          : "les gestes de l'icône sont ceux que porte son menu sur les autres systèmes — la recherche, une conversation, les cinq premiers écrans, la lecture des banques, sous les mêmes noms — et, en recette, l'entrée du compte ne les reçoit pas",
        JSON.stringify(list),
      );
      if (WINDOWS) check(tasks.length === 8 && tasks.every((t) => t.arguments === `--donnees ${quoted} --geste ${t.geste}`), "chaque tâche relance le programme sur le même Pécule, avec le nom de son geste", JSON.stringify(tasks.map((t) => t.arguments)));
      // Une entrée du bureau nomme ses gestes par des lettres, des chiffres et des tirets : « aller:/budget » n'en est pas un.
      else check(JSON.stringify(tasks.map((t) => t.identifiant)) === JSON.stringify(["recherche", "conversation", "aller", "aller-operations", "aller-mois", "aller-budget", "aller-soldes", "synchroniser"]), "chaque geste a, pour l'entrée du bureau, un identifiant qu'elle sait écrire, et tous diffèrent", JSON.stringify(tasks.map((t) => t.identifiant)));

      // Une tâche choisie : Windows — le bureau, sous Linux — lance le programme, qui remet le geste à la fenêtre
      // ouverte et s'arrête.
      const launches = await count("second-lancement");
      const went = await task("--geste", "aller:/budget");
      const there = await until(async () => ((await screen()) === "/budget" ? true : null), 20_000, "le budget ne s'ouvre pas").catch((e) => e);
      const windows = (await state()).fenetres.filter((f) => f.label === "main");
      check(
        went === 0 && there === true && (await last("second-lancement")) === "geste" && (await played("liste:aller:/budget")) === 1 && (await marked()) && windows.length === 1 && windows[0].visible === true,
        `une tâche de la liste — un vrai lancement du programme, comme ${keeper} le fait — ouvre son écran dans la fenêtre déjà ouverte, sans recharger la page ; le programme lancé s'arrête, et le journal dit d'où vient le geste`,
        JSON.stringify({ went, there: there instanceof Error ? there.message : there, porte: await last("second-lancement"), menu: (await journal("menu")).slice(-2), fenetres: windows.length }),
      );
      const found = await task("--geste", "recherche");
      const open = await until(async () => ((await palette()) ? true : null), 15_000, "").catch(() => false);
      check(found === 0 && open === true && (await played("liste:recherche")) === 1 && (await screen()) === "/budget", "« Rechercher… », dans la liste, ouvre la recherche de Pécule sur l'écran où l'on est", JSON.stringify({ found, open, menu: (await journal("menu")).slice(-2) }));
      await js(`(document.querySelector('[role="dialog"][aria-label="Rechercher"]')?.parentElement.click(), 1)`);
      await until(async () => !(await palette()), 10_000, "la recherche ne se referme pas").catch(() => null);

      // N'importe quel programme du compte peut lancer l'appli avec un autre nom : seul celui d'une tâche se joue.
      // Ni ce qui quitte, ni un geste d'un autre menu, ni un écran que la liste ne porte pas — la fenêtre revient
      // seulement devant. Et un nom mal écrit n'est pas un nom : un simple lancement.
      const OTHERS = ["quitter", "fermer", "maj", "imprimer", "depot", "aller:/reglages"];
      const [menus, refused] = [await count("menu"), await count("liste-geste")];
      for (const other of OTHERS) await task("--geste", other);
      await until(async () => (await count("liste-geste")) === refused + OTHERS.length, 15_000, "").catch(() => null);
      const notes = (await journal("liste-geste")).slice(refused);
      check(
        shell.exitCode === null && (await count("menu")) === menus && notes.length === OTHERS.length && notes.every((j) => j["liste-geste"] === "inconnu" && !("geste" in j)) && (await screen()) === "/budget" && (await marked()),
        "un nom qui n'est pas celui d'une tâche — « quitter », un geste d'un autre menu, un écran que la liste ne porte pas — ne joue rien : la fenêtre revient seulement devant, l'appli tourne toujours, et le nom reçu n'est pas noté",
        JSON.stringify({ vivante: shell.exitCode === null, menus: (await count("menu")) - menus, notes }),
      );
      const before = await count("second-lancement");
      const bad = await task("--geste", "aller:/budget?x=1");
      await until(async () => (await count("second-lancement")) === before + 1, 10_000, "").catch(() => null);
      check(bad === 0 && (await last("second-lancement")) === false && (await count("liste-geste")) === refused + OTHERS.length, "un nom mal écrit n'est pas un geste : ce lancement ne fait que ramener la fenêtre", JSON.stringify({ bad, porte: await last("second-lancement") }));
      // Un lancement qui porte une adresse de l'appli — le retour d'un navigateur, que n'importe quel site peut
      // proposer — ne joue aucun geste, quoi qu'il porte d'autre.
      const returns = await count("retour");
      const both = await task("--geste", "aller:/operations", `pecule://connexion?code=${"c".repeat(43)}&etat=${"e".repeat(43)}`);
      await until(async () => (await count("retour")) === returns + 1, 10_000, "l'adresse portée par le lancement n'arrive pas à la fenêtre ouverte").catch(() => null);
      check(both === 0 && (await last("second-lancement")) === true && (await played("liste:aller:/operations")) === 0 && (await screen()) === "/budget", "un lancement qui porte une adresse « pecule:// » ne joue aucun geste, quoi qu'il porte d'autre", JSON.stringify({ both, porte: await last("second-lancement"), ecran: await screen() }));
      check((await count("second-lancement")) === launches + 2 + OTHERS.length + 2, "… et chacun de ces lancements est arrivé à la fenêtre ouverte, sans en ouvrir d'autre", `${(await count("second-lancement")) - launches}`);

      // La liste suit ce que la page dit savoir faire. Une page qui ne nomme ni la conversation ni les banques — un
      // Pécule en ligne d'avant ces gestes — : la liste ne les porte plus, et ne garde pas un filet seul en queue.
      const given = await count("liste");
      await js(`(window.open("pecule-action://menu?sans=&avec="), 1)`);
      const LESS = ["recherche", ...RULE, "aller:/", "aller:/operations", "aller:/mois", "aller:/budget", "aller:/soldes"];
      const less = await until(async () => { const l = await listed(); return shape(l) === JSON.stringify(LESS) ? l : null; }, 10_000, "").catch(() => listed());
      check(shape(less) === JSON.stringify(LESS) && (await count("liste")) === given + 1, "une page qui ne nomme ni la conversation ni les banques : la liste est refaite sans elles", `${shape(less)} · refaite ${(await count("liste")) - given} fois`);
      // Hors d'une page de Pécule — l'écran du lieu —, une tâche ne joue rien : la fenêtre revient devant, l'écran reste.
      await ask({ menu: "changer" });
      await until(async () => (await text().catch(() => "")).includes("Y rester"), 30_000, "l'écran du lieu ne s'ouvre pas");
      await sleep(600);
      const away = await task("--geste", "aller:/operations");
      await until(async () => (await last("liste-geste")) === "pas-offert", 10_000, "").catch(() => null);
      await sleep(1_000);
      check(away === 0 && (await last("liste-geste")) === "pas-offert" && (await played("liste:aller:/operations")) === 0 && (await text()).includes("Y rester"), "sur l'écran du lieu, une tâche ne joue rien : la fenêtre revient devant, et cet écran reste", JSON.stringify({ away, note: (await journal("liste-geste")).at(-1) }));
      await press("Y rester", async () => (await windowOf("main"))?.url.startsWith(origin) && !(await text()).includes("Y rester"), "« Y rester » ne ramène pas devant Pécule");
      // De retour devant Pécule, sa page redit ce qu'elle sait faire : la liste retrouve toutes ses tâches.
      const back = await until(async () => { const l = await listed(); return shape(l) === JSON.stringify(FULL) ? l : null; }, 40_000, "").catch(() => listed());
      check(shape(back) === JSON.stringify(FULL) && (await count("liste")) === given + 2, "de retour devant Pécule, sa page redit ce qu'elle sait faire, et la liste retrouve toutes ses tâches — refaite seulement quand elles changent", `${shape(back)} · refaite ${(await count("liste")) - given} fois`);
      await home();
    });

  // ---------- 7. Taille de l'affichage et icône du Dock (sous Windows : de la barre des tâches) ----------
  await scenario("taille de l'affichage et icône du Dock", async () => {
    // Où l'ordinateur montre l'icône de l'appli, et le nom que le réglage lui donne.
    const shelf = WINDOWS
      ? { setting: "Icône dans la barre des tâches", takes: "la barre des tâches prend", into: "dans la barre des tâches", says: "le réglage parle de la barre des tâches, pas du Dock", given: "l'appli donne à sa fenêtre, pour la barre des tâches, une image du logo choisi" }
      : LINUX
        ? { setting: "Icône de la fenêtre", takes: "la fenêtre prend", into: "sur la fenêtre", says: "le réglage parle de la fenêtre, ni du Dock ni de la barre des tâches", given: "l'appli donne à sa fenêtre une image du logo choisi, coins arrondis, à chaque taille qu'un bureau peut demander" }
        : { setting: "Icône dans le Dock", takes: "le Dock prend", into: "dans le Dock", says: "le réglage parle du Dock", given: "l'appli donne au Dock une image du logo choisi" };
    const widths = () => js("({ dedans: window.innerWidth, dehors: window.outerWidth })");
    await js(`(location.assign(${JSON.stringify(`${origin}/reglages/apparence`)}), 1)`);
    await waitPath((p) => p === "/reglages/apparence", "les réglages de l'apparence ne s'ouvrent pas");
    await waitText("Taille de l'affichage");
    // La fenêtre a fini de recevoir cette page : elle lui a dit sa taille. Avant cela, un geste de l'essai arriverait
    // pendant que la page se charge encore — et sous Windows, une taille donnée à ce moment-là n'est pas toujours
    // prise par la page (plus bas).
    await until(async () => (await js("document.documentElement.dataset.peculeZoom ?? ''")) === "100", 15_000, "la fenêtre ne dit pas sa taille à la page");
    // Au chargement, la fenêtre a posé dans le Dock le logo que la page annonce.
    const first = await until(async () => (await journal("icone")).at(-1), 15_000, "le logo de la page n'arrive pas à la fenêtre");
    check(first.icone === "sable" && first.ok === true, `à l'ouverture, ${shelf.takes} le logo choisi dans Pécule`, JSON.stringify(first));
    const before = await widths();
    check(await click("75 %"), "« Taille de l'affichage » propose 75 %");
    await until(async () => (await state()).zoom === 0.75, 10_000, "la fenêtre ne passe pas à 75 %");
    const after = await until(async () => { const w = await widths(); return w.dedans > before.dedans * 1.2 ? w : null; }, 10_000, "la page ne s'élargit pas");
    check(Math.abs(after.dedans / before.dedans - 1 / 0.75) < 0.03, "à 75 %, la page voit une fenêtre plus large d'un tiers", JSON.stringify({ before, after }));
    check((await held((k) => k.zoom === 0.75)).zoom === 0.75, "la taille choisie est gardée dans le dossier des données");
    const chosen = () => js(`[...document.querySelectorAll("button")].filter((b) => / %$/.test(b.innerText.trim()) && b.getAttribute("aria-pressed") === "true").map((b) => b.innerText.trim()).join()`);
    await until(async () => (await chosen()) === "75 %", 10_000, "le réglage ne montre pas la taille en cours");
    check(true, "le réglage montre la taille en cours");
    await capture("taille-75");
    if (WINDOWS) {
      // WebView2 ne prend pas toujours la taille qu'on lui donne : relevé le 06/12/2026, une taille demandée pendant
      // qu'une page finit de se charger était notée par la fenêtre, dite à la page, et la page restait à 100 %. La
      // fenêtre relit donc la taille que la page a vraiment, et la redonne. Ici la recette remet la page à 100 % à
      // l'insu de la coque, puis lui fait relire.
      const given = (await journal("zoom_redonne")).length;
      await ask({ zoom_perdu: 1 });
      await until(async () => Math.abs((await widths()).dedans / before.dedans - 1) < 0.03, 10_000, "la recette ne remet pas la page à 100 %");
      await ask({ zoom_relu: true });
      const back = await until(async () => ((await journal("zoom_redonne")).length > given && Math.abs((await widths()).dedans / after.dedans - 1) < 0.03 ? journal("zoom_redonne") : null), 15_000, "la fenêtre ne redonne pas à la page la taille qu'elle n'a pas prise");
      check((await state()).zoom === 0.75 && back.at(-1).zoom_redonne === 0.75 && back.at(-1).vu === 1, "une taille que la page n'a pas prise lui est redonnée par la fenêtre, qui l'a relue", JSON.stringify(back.slice(given)));
    }
    // Le réglage nomme le menu de l'appli et ses touches comme cette fenêtre les porte : « Présentation » et « ⌘ »
    // sur Mac ; « Affichage », « Ctrl » et la molette dans une fenêtre qui porte sa barre de menus.
    const hint = await text();
    check(IN_WINDOW ? hint.includes("le menu Affichage de l'appli (Ctrl + et Ctrl −), ou par Ctrl et la molette de la souris") && !hint.includes("Présentation") : hint.includes("le menu Présentation de l'appli"), IN_WINDOW ? "le réglage nomme le menu « Affichage », « Ctrl » et la molette : ce que porte la barre de cette fenêtre" : "le réglage nomme le menu « Présentation » de la barre du Mac");
    await ask({ menu: "zoom-plus" });
    await until(async () => (await state()).zoom === 0.8, 10_000, "le menu Présentation n'agrandit plus");
    check((await held((k) => k.zoom === 0.8)).zoom === 0.8, "une taille prise par le menu est gardée elle aussi");
    await until(async () => (await chosen()) === "80 %", 10_000, "le réglage ne suit pas le menu");
    check(true, "le réglage suit le menu Présentation");
    await js(`(location.assign("pecule-action://zoom?niveau=75"), 1)`);
    await until(async () => (await state()).zoom === 0.75, 10_000, "la page ne peut pas redemander 75 %");
    if (WINDOWS) await wheelZoom(chosen);
    if (LINUX) await gtkWheelZoom(chosen);
    // Le logo : celui d'une fête, choisi à l'écran. Les icônes sont repliées (on n'en change presque jamais) : la
    // ligne dit celle qui sert, et se déplie pour en choisir une autre.
    const christmas = `[...document.querySelectorAll("button")].filter((x) => x.innerText.trim() === "Noël").at(-1)`;
    check((await js(`!${christmas}`)) && (await click("Choisir une icône")), `« ${shelf.setting} » replie ses icônes, et les déplie`);
    await until(() => js(`!!${christmas}`), 10_000, "les icônes ne se déplient pas");
    check(await js(`(() => { const b = ${christmas}; if (!b) return false; b.click(); return true; })()`), `« ${shelf.setting} » propose le coffre de Noël`);
    const posed = await until(async () => (await journal("icone")).find((x) => x.icone === "noel"), 15_000, "le logo choisi n'arrive pas à la fenêtre");
    const dock = await state();
    check(posed.ok === true && dock.icone === "noel", `un logo choisi à l'écran passe ${shelf.into}`, JSON.stringify({ posed, icone: dock.icone, journal: dock.journal.filter((x) => "icone" in x), lien: await js(`(document.querySelector('link[rel="apple-touch-icon"]') || {}).href`), garde: await js(`Object.entries(localStorage).filter(([k]) => /logo|icone|home/.test(k)).map(([k, v]) => k + "=" + v).join(",")`) }));
    check((await said("icone")) > 0, "… dit à la fenêtre par une demande de fenêtre, pas par une navigation", JSON.stringify((await journal("dit")).slice(-6)));
    const words = await text();
    check(words.includes(shelf.setting) && words.includes("Icône dans le Dock") === !IN_WINDOW && words.includes("Icône dans la barre des tâches") === WINDOWS, shelf.says);
    await capture("icone-dock");
    // L'image que l'appli donne au Dock : le logo, avec la marge et l'arrondi d'une icône de Mac (1 024 points). Sous
    // Windows, celle que porte la fenêtre — la barre des tâches la lui prend — : le logo d'un bord à l'autre, coins
    // arrondis, à la taille que Windows demande (32 points, davantage sur un écran dense). Sous Linux, celle que
    // porte la fenêtre, relue dans GTK — le bureau la lui prend — : le même logo, la plus grande de ses tailles (256).
    const drawn = path.join(shots ?? work, "icone-donnee-au-dock.png");
    const given = await ask({ dock: drawn });
    const png = given.ok === true ? readFileSync(drawn) : Buffer.alloc(0);
    const side = png.length > 24 && png.subarray(1, 4).toString("latin1") === "PNG" ? png.readUInt32BE(16) : 0;
    check(given.ok === true && (WINDOWS ? png.length > 800 && side >= 32 && side <= 256 : LINUX ? png.length > 5_000 && side === 256 : png.length > 20_000), shelf.given, JSON.stringify({ given, octets: png.length, cote: side }));
    // Sous Linux, sous X11 : ce que le serveur d'affichage tient pour la fenêtre — c'est là que le bureau lit l'icône.
    if (LINUX) {
      const held = windowIcon("pecule");
      if (held === null) console.log("  (l'icône de la fenêtre n'est pas relue dans le serveur d'affichage : ni X11, ni « xprop »)");
      else check(JSON.stringify(held) === JSON.stringify([256, 128, 64, 48, 32, 24, 16]), "… et le serveur d'affichage la tient pour la fenêtre, à chacune de ses tailles", JSON.stringify(held));
    }
    // Une adresse qui n'est pas un logo de Pécule ne va nulle part.
    await js(`(location.assign("pecule-action://icone?id=..%2F..%2Fapi%2Fhealth"), 1)`);
    await sleep(500);
    check((await state()).icone === "noel", "une demande d'icône qui n'est pas un logo est ignorée");
  });

  // ---------- 8. « Mettre à jour », dans les réglages : l'écran le demande à sa fenêtre ----------
  await scenario("bouton « Mettre à jour »", async () => {
    // Le serveur ne connaît pas de version plus récente que celle qu'on essaie : la page reçoit, pour cet essai, une
    // réponse qui en annonce une. La fenêtre, elle, cherchera pour de vrai — et dira ce qu'elle trouve.
    // De même pour l'annonce de l'accueil (celle d'une appli en retard, à la version que la fenêtre annonce) ; et
    // « Vérifier maintenant » ne pose pas la question à GitHub : la page relit ce qu'on vient de lui dire.
    await js(`(() => {
      const real = window.fetch;
      const reply = (body) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
      const latest = { version: "99.0.0", url: "https://exemple.invalid/", notes: "", publishedAt: null };
      window.fetch = async (input, init) => {
        const url = String(typeof input === "string" ? input : input.url);
        if (url.endsWith("/api/updates/notice")) return reply({ notice: { ...latest, app: { current: (/PeculeBureau\\/([0-9.]+)/.exec(navigator.userAgent) || [])[1] || "?" }, server: null } });
        const check = url.endsWith("/api/updates/check");
        if (!check && !url.endsWith("/api/updates")) return real(input, init);
        const d = await (check ? real("/api/updates") : real(input, init)).then((r) => r.json());
        return reply({ ...d, enabled: true, install: "bureau", error: null, state: { kind: "disponible", version: "99.0.0" }, latest });
      };
      return 1;
    })()`);
    await js(`(history.pushState({}, "", "/reglages/mises-a-jour"), dispatchEvent(new PopStateEvent("popstate")), 1)`);
    await waitText("Pécule 99.0.0 est disponible");
    const shown = await text();
    check(shown.includes("Mettre à jour") && shown.includes("Vérifier maintenant"), "une version plus récente : « Mettre à jour » s'affiche à côté de « Vérifier maintenant »", shown.replace(/\n+/g, " | ").slice(0, 300));
    await capture("mettre-a-jour");
    const before = (await journal("maj")).length;
    const builtAt = statSync(binary).mtimeMs;
    check(await click("Mettre à jour"), "le bouton se touche");
    const said = await until(async () => (await journal("maj")).slice(before).find((x) => UPDATE_SEARCHED.includes(x.maj)), 60_000, "la fenêtre ne cherche pas la mise à jour");
    check(true, `la fenêtre cherche la mise à jour sur la page des versions (« ${said.maj} ») : c'est elle qui installe, pas la page`);
    check((await mainPath()) === "/reglages/mises-a-jour", "la page n'a pas bougé");
    // En recette, une version trouvée est notée, jamais installée : l'appli qu'on essaie reste celle qu'on essaie
    // (une coque plus ancienne que la dernière version publiée s'est un jour remplacée elle-même par celle-ci).
    if (said.maj === "disponible") {
      const kept = await until(async () => (await journal("maj")).slice(before).find((x) => x.maj === "non-installee"), 10_000, "une version trouvée en recette n'est pas laissée de côté");
      check(kept.version === said.version, `la version trouvée (${said.version}) est notée, sans être installée`, JSON.stringify(kept));
    }
    await sleep(2000);
    const after = (await journal("maj")).slice(before).map((x) => x.maj);
    check(!after.includes("installee") && !after.includes("echec") && statSync(binary).mtimeMs === builtAt && (await windowOf("main")) != null, "en recette, rien n'est téléchargé ni installé : l'appli essayée n'est pas remplacée", after.join(" · "));
    // L'annonce, sur le tableau de bord : le même geste à portée de main, sans passer par les réglages.
    // « Vérifier maintenant » fait relire l'annonce à la page ; sur cet écran, qui montre déjà la version, aucun
    // message ne s'y ajoute.
    check(await click("Vérifier maintenant"), "« Vérifier maintenant » se touche");
    const noticeCard = `[...document.querySelectorAll("section[data-annonce-maj]")].find((e) => e.offsetParent !== null)`;
    const cardSeen = () => js(`(() => { const c = ${noticeCard}; return c ? { texte: c.innerText, gestes: [...c.querySelectorAll("button, a")].map((b) => b.innerText.trim()) } : null; })()`);
    const cardClick = (label) => js(`(() => { const c = ${noticeCard}; const b = c && [...c.querySelectorAll("button, a")].find((x) => x.innerText.trim() === ${JSON.stringify(label)} && !x.disabled); if (!b) return false; b.click(); return true; })()`);
    await until(async () => (await js(`localStorage.getItem("pecule-maj-dite")`)) === "99.0.0", 20_000, "la page ne relit pas l'annonce après « Vérifier maintenant »");
    check((await js(`[...document.querySelectorAll("[data-sonner-toast]")].filter((e) => e.innerText.includes("est disponible")).length`)) === 0, "sur l'écran des mises à jour, la version est sous les yeux : pas de message en plus");
    await js(`(history.pushState({}, "", "/"), dispatchEvent(new PopStateEvent("popstate")), window.scrollTo(0, 0), 1)`);
    const card = await until(cardSeen, 20_000, "le tableau de bord n'annonce pas la version");
    check(card.texte.includes("Pécule 99.0.0 est disponible") && card.texte.includes("L'appli la télécharge, vérifie sa signature et se rouvre.") && !/serveur|commande/i.test(card.texte), "le tableau de bord annonce la version, dans les mots de l'appli", card.texte.replace(/\n+/g, " | ").slice(0, 300));
    check(card.gestes.join(" | ") === "Voir ce qu'elle apporte | Mettre à jour | Plus tard", "un seul geste à faire : « Mettre à jour »", card.gestes.join(" | "));
    await capture("annonce");
    const again = (await journal("maj")).length;
    check(await cardClick("Mettre à jour"), "« Mettre à jour » se touche, sur l'annonce");
    const told = await until(async () => (await journal("maj")).slice(again).find((x) => UPDATE_SEARCHED.includes(x.maj)), 60_000, "la fenêtre ne cherche pas la mise à jour demandée par l'annonce");
    check((await mainPath()) === "/", `la fenêtre cherche la mise à jour (« ${told.maj} ») : la page n'a pas bougé`);
    await sleep(2000);
    const then = (await journal("maj")).slice(again).map((x) => x.maj);
    check(!then.includes("installee") && !then.includes("echec") && statSync(binary).mtimeMs === builtAt && (await windowOf("main")) != null, "là encore, rien n'est installé en recette", then.join(" · "));
    check(await cardClick("Plus tard"), "« Plus tard » se touche");
    await until(async () => (await cardSeen()) === null, 10_000, "« Plus tard » ne retire pas l'annonce");
    check((await js(`localStorage.getItem("pecule-maj-plus-tard")`)) === "99.0.0", "« Plus tard » la retire de cet ordinateur, jusqu'à la version suivante");
    // La page retrouve ses vraies réponses pour la suite, et l'ordinateur n'a rien retenu de l'annonce.
    await js(`(localStorage.removeItem("pecule-maj-plus-tard"), localStorage.removeItem("pecule-maj-dite"), 1)`);
    await js(`(location.assign(${JSON.stringify(`${origin}/`)}), 1)`);
    await waitApp();
  });

  // ---------- 8 bis. Le micro et le son : le mode vocal de l'assistant ----------
  // Sous Linux, sur une machine qui a le micro de l'essai (« --micro »). Le serveur de l'essai n'a ni IA ni service
  // vocal : la page reçoit, pour ce scénario, une réponse qui dit le mode vocal réglé, et une écoute qui ne comprend
  // rien — ce qui est joué pour de vrai est ce qui tient à la fenêtre : le micro que la coque donne à la page de
  // Pécule, le niveau qu'elle y lit, la phrase enregistrée, et les sons qu'elle joue.
  // L'enregistrement du moteur dépend du système : WebKitGTK n'écrit du WebM que sur GStreamer 1.24.9 ou plus ; en
  // dessous il n'offre que « audio/mp4 », le dit pris en charge et n'en écrit rien (relevé le 09/12/2026 : Debian 12
  // et 13, Ubuntu 24.04). L'appli ne s'y fie donc pas : là où le moteur n'écrit rien, la page enregistre elle-même
  // le micro, en WAV. L'essai dit lequel des deux a enregistré, et contrôle dans les deux cas que la phrase part à
  // l'écoute — et, pour le WAV de la page, qu'il porte bien le son dit au micro.
  if (LINUX)
    await scenario("micro et son", async () => {
      if (!mic) return void console.log("  (le mode vocal n'est pas joué : « --micro », sur une machine à l'essai seul)");
      // La page repart de zéro : ce qu'elle a retenu du mode vocal (« pas réglé ») s'en va avec elle. Et le panneau de
      // l'assistant, s'il était resté ouvert, est fermé le temps du scénario : rouvert avec la page, il demanderait
      // au serveur si le mode vocal est réglé avant que l'essai ait posé sa réponse — et la page garde la première.
      const PANEL = "pecule.assistant.panel";
      const panel = await js(`(() => { const was = localStorage.getItem(${JSON.stringify(PANEL)}); localStorage.setItem(${JSON.stringify(PANEL)}, "0"); return was; })()`);
      // Une page neuve : demander son chargement ne fait que le demander, et la page d'avant répond encore un
      // instant — ce que l'essai y poserait partirait avec elle. Elle est donc marquée, et l'essai attend une page
      // qui ne porte plus la marque.
      const fresh = async (before = "") => {
        await js(`(window.__essaiAvant = 1, ${before}location.assign(${JSON.stringify(`${origin}/`)}), 1)`);
        await until(async () => ((await js("window.__essaiAvant === 1").catch(() => true)) === false ? true : null), 40_000, "la page ne se recharge pas");
        await waitApp();
        await until(async () => (await js(`!!document.querySelector("[data-shell='depot']")`).catch(() => false)) === true, 30_000, "la coquille de l'appli ne revient pas");
      };
      await fresh();
      // L'écoute de l'essai : elle note ce qu'elle reçoit — sa taille, son type, ses premiers octets et, pour un WAV,
      // ce qu'il porte : son débit, sa durée, la durée de ce qui y est fort, l'instant où ce son commence, les
      // silences qui le trouent et sa hauteur. La hauteur est celle du vingtième de seconde médian, parmi ceux qui
      // sont forts : comptée sur toute la durée forte, elle baissait avec les deux vingtièmes que la phrase ne
      // remplit qu'en partie, à son début et à sa fin — 427 Hz pour une seconde et demie de 440 Hz, 419 Hz pour une
      // seconde, et 410 Hz, hors de la marge, quand le son relu faisait 0,98 seconde (relevé le 09/12/2026).
      await js(`(() => {
        const real = window.fetch;
        const reply = (body) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
        const sound = (bytes) => {
          const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
          const rate = view.getUint32(24, true), count = (bytes.length - 44) >> 1, BLOCK = Math.round(rate / 20);
          const loud = [], crossings = [];
          let peak = 0;
          for (let from = 0, nth = 0; from + BLOCK <= count; from += BLOCK, nth++) {
            let sum = 0, crossed = 0, before = 0;
            for (let i = from; i < from + BLOCK; i++) { const v = view.getInt16(44 + i * 2, true) / 32768; sum += v * v; peak = Math.max(peak, Math.abs(v)); if (i > from && (v >= 0) !== (before >= 0)) crossed++; before = v; }
            if (Math.sqrt(sum / BLOCK) > 0.05) { loud.push(nth); crossings.push(crossed); }
          }
          crossings.sort((a, b) => a - b);
          const first = loud[0] ?? 0, last = loud[loud.length - 1] ?? 0;
          // Le détail, pour lire un son troué : du premier son au dernier, les plages fortes (+) et faibles (-),
          // comptées en centièmes de seconde, et les suites de zéros d'un millième de seconde au moins — leur
          // longueur en échantillons, et combien de fois. Des zéros par blocs entiers du moteur (128 échantillons de
          // son débit, 43 à 16 000 Hz pour un moteur à 48 000) : c'est lui qui était à court ; des plages faibles de
          // longueur quelconque : c'est ce qu'il a reçu.
          const FINE = Math.round(rate / 100), fine = [];
          for (let from = 0; from + FINE <= count; from += FINE) {
            let sum = 0;
            for (let i = from; i < from + FINE; i++) sum += (view.getInt16(44 + i * 2, true) / 32768) ** 2;
            fine.push(Math.sqrt(sum / FINE) > 0.05);
          }
          const a = fine.indexOf(true), b = fine.lastIndexOf(true), zeros = {};
          let plages = "";
          for (let i = a, run = 0; a >= 0 && i <= b; i++) { run++; if (i === b || fine[i + 1] !== fine[i]) { plages += run + (fine[i] ? "+" : "-"); run = 0; } }
          for (let i = Math.max(a, 0) * FINE, run = 0; a >= 0 && i < (b + 1) * FINE; i++) { if (view.getInt16(44 + i * 2, true) === 0) run++; else { if (run >= 16) zeros[run] = (zeros[run] || 0) + 1; run = 0; } }
          return { taux: rate, voies: view.getUint16(22, true), bits: view.getUint16(34, true), secondes: Math.round((count / rate) * 100) / 100, fort: loud.length / 20, debut: first / 20, trous: loud.length ? last - first + 1 - loud.length : 0, crete: Math.round(peak * 100) / 100, hertz: loud.length ? crossings[loud.length >> 1] * 10 : 0, plages: plages.slice(0, 600), zeros };
        };
        window.__essaiVoix = [];
        // Le WAV lui-même, gardé pour l'essai, qui le range avec ses images (« --captures ») : un son troué se relit.
        window.__essaiVoixBrut = [];
        const base64 = (bytes) => { let text = ""; for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(text); };
        window.fetch = async (input, init) => {
          const url = String(typeof input === "string" ? input : input.url);
          if (url.endsWith("/api/voice/status")) return reply({ enabled: true, service: "essai", voices: [], voice: null });
          if (url.endsWith("/api/voice/transcribe")) {
            const sent = init && init.body;
            const bytes = sent && sent.arrayBuffer ? new Uint8Array(await sent.arrayBuffer()) : new Uint8Array();
            const tete = String.fromCharCode(...bytes.subarray(0, 4)) + String.fromCharCode(...bytes.subarray(8, 12));
            window.__essaiVoix.push({ octets: bytes.length, type: (sent && sent.type) || "", son: tete === "RIFFWAVE" && bytes.length > 44 ? sound(bytes) : null });
            window.__essaiVoixBrut.push(tete === "RIFFWAVE" ? base64(bytes) : null);
            return reply({ text: "" });
          }
          return real(input, init);
        };
        return 1;
      })()`);
      // L'assistant, en plein écran, par son adresse : la page vient d'arriver, et un geste du menu demandé avant
      // qu'elle l'écoute resterait sans effet.
      await js(`(history.pushState({}, "", "/assistant"), dispatchEvent(new PopStateEvent("popstate")), 1)`);
      await waitPath((p) => p === "/assistant", "l'assistant ne s'ouvre pas");
      const button = `[...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || "").includes("(mode vocal)") && !b.disabled)`;
      await until(async () => (await js(`!!${button}`)) === true, 30_000, "l'assistant ne propose pas le mode vocal");
      check(true, "l'assistant propose le mode vocal : la fenêtre donne à la page de quoi écouter, enregistrer et jouer un son");
      // Ce que le moteur dit savoir enregistrer sur cette machine, parmi ce que le mode vocal demande (src/client/voice.ts) :
      // dit au journal, pour lire d'un système à l'autre ce que la suite trouve.
      const offered = await js(`["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].filter((m) => MediaRecorder.isTypeSupported(m))`);
      console.log(`  (formats d'enregistrement que le moteur dit offrir ici : ${offered.join(", ") || "aucun"})`);
      // Le bouton rond : le micro s'ouvre, l'appli joue son signal « à toi » et écoute.
      const voice = () => js(`(() => { const d = [...document.querySelectorAll('[role="dialog"]')].find((e) => (e.getAttribute("aria-label") || "").startsWith("Mode vocal")); return d ? d.innerText : null; })()`);
      const cue = mic.heard(5_000);
      await js(`(${button}.click(), 1)`);
      const listening = await until(async () => { const v = await voice(); return v && (v.includes("Je t'écoute") || v.includes("Micro coupé")) ? v : null; }, 20_000, "le mode vocal ne s'ouvre pas");
      check(listening.includes("Je t'écoute"), "le micro est donné à la page de Pécule : le mode vocal s'ouvre et écoute", listening.replace(/\n+/g, " | ").slice(0, 200));
      // Son signal « à toi », joué sitôt l'écoute ouverte. Relevé le 09/12/2026 : il se perd le plus souvent — un son
      // joué à l'instant où le micro s'ouvre ne sort pas toujours dans la fenêtre de Linux (posé à 0 ms : rien ; à
      // 300 ms : la moitié ; à une seconde : tout), alors que les sons suivants sortent. Entendu sur deux passages
      // sur huit, banc et machine de GitHub confondus, sans que l'ordre des scénarios l'explique. Le retarder d'un
      // quart de seconde n'y a rien changé. L'essai dit ce qu'il trouve, et compte le signal perdu tant que ce n'est
      // pas réglé.
      const signal = await cue;
      if (signal > 0.01) check(true, `son signal « à toi » s'entend à la sortie de son de la machine (niveau ${signal.toFixed(3)})`);
      else notYet("le signal « à toi » de l'ouverture du mode vocal ne s'entend pas à la sortie de son — les sons suivants, si");
      await capture("mode-vocal");
      // Une phrase : un son de 440 Hz, une seconde et demie au micro, puis le silence. L'appli l'entend, la tient
      // pour finie, et l'envoie à l'écoute ; l'écoute ne comprend rien, et l'appli réécoute. Le micro de l'essai est
      // écouté à côté de la page, le temps de la phrase : ce qu'il a porté (`micro`, en secondes) se lit avec ce que
      // la page en a enregistré.
      const phrase = async (ms, nth, how = {}) => {
        const carried = mic.carried(ms + 1_000);
        const said = mic.say(ms, how);
        // Le niveau que la page lit au micro, tel qu'elle l'écrit sur son écran : devant un micro qu'elle n'entend
        // pas, il dit si elle n'y a rien lu du tout, et le témoin dit si le micro portait le son.
        let top = 0;
        const level = () => js(`(() => { const d = [...document.querySelectorAll('[role="dialog"]')].find((e) => (e.getAttribute("aria-label") || "").startsWith("Mode vocal")); return d ? Number(d.style.getPropertyValue("--voice-level")) || 0 : 0; })()`).catch(() => 0);
        try {
          await until(async () => ((top = Math.max(top, await level())), ((await voice()) ?? "").includes("Je t'entends")), 10_000, "le mode vocal n'entend pas le micro");
        } catch (e) {
          const { secondes, plages } = await carried;
          said.catch(() => undefined);
          throw new Error(`${e.message} — au micro de l'essai : ${secondes} s de son (plages ${plages || "aucune"}) ; le niveau le plus haut que la page y a lu : ${top}`);
        }
        await said;
        const ended = await until(async () => {
          const v = (await voice()) ?? "";
          const sent = await js("window.__essaiVoix");
          return v.includes("rien ne s'enregistre") || (sent.length >= nth && v.includes("Je t'écoute")) ? { v, sent } : null;
        }, 30_000, "la phrase finie, le mode vocal ne dit rien : ni écoute, ni arrêt expliqué");
        const { secondes, plages } = await carried;
        const son = ended.sent[nth - 1]?.son;
        const kept = shots && son ? await js(`window.__essaiVoixBrut[${nth - 1}] ?? null`).catch(() => null) : null;
        if (kept) writeFileSync(path.join(shots, `mode-vocal-phrase-${nth}.wav`), Buffer.from(kept, "base64"));
        console.log(`  (phrase ${nth}, ${ms / 1000} s dite${how.droite ? " sur la seule seconde voie" : ""} — au micro de l'essai : ${secondes} s, plages ${plages || "aucune"} ; dans le WAV de la page : ${son ? JSON.stringify(son) : "pas de WAV"})`);
        return { ...ended, micro: secondes, plages };
      };
      // Ce WAV porte-t-il le son dit — sa hauteur, sa durée à un quart de seconde près, et à son niveau (0,4, à un
      // vingtième près) ? Le niveau dit ce que la page a fait des voies du micro : leur somme le rend plus bas dès
      // qu'elles se décalent (relevé le 10/12/2026 dans la fenêtre de Linux : 0,34 pour trois blocs de 128
      // échantillons d'écart, 0,007 pour neuf — le son, entier au micro, semblait troué), et à moitié quand une
      // seule voie parle. D'une traite, à 0,2 s de silence près : sur une machine à court de processeur, le moteur
      // glisse des silences dans ce qu'il remet à la page, et le son reprend où il en était — rien n'en est perdu
      // (relevé le même jour sur un banc à un seul processeur : 29 à 150 ms d'un coup) ; un son qui n'y est pas en
      // entier, lui, est un échec. La phrase dit alors qui l'a perdu : le micro de l'essai, s'il ne l'a pas porté
      // non plus, ou la fenêtre.
      const carries = (s, ms) => !!s && Math.abs(s.hertz - 440) <= 20 && Math.abs(s.fort - ms / 1000) < 0.25 && s.trous <= 4 && s.crete >= 0.38;
      const lost = (said, ms) => `${said.micro > ms / 1000 - 0.25 ? `le micro de l'essai a porté ce son (${said.micro} s) : c'est la fenêtre qui ne l'a pas lu en entier` : `le micro de l'essai n'a porté que ${said.micro} s de son : c'est l'essai qui est en cause, pas la fenêtre`} — au micro, plages fortes (+) et faibles (-) en centièmes de seconde : ${said.plages || "aucune"}`;
      const sounds = mic.heard(7_000);
      const after = await phrase(1_500, 1);
      check(true, "un son au micro : la page lit son niveau, et entend qu'on lui parle");
      // Les sons de l'appli sortent : « c'est pris », à la fin de la phrase.
      const level = await sounds;
      check(level > 0.01, `les sons de l'appli sortent : celui de la phrase prise s'entend à la sortie de son de la machine (niveau ${level.toFixed(3)})`, String(level));
      const [one] = after.sent;
      if (!one) {
        // Ni le moteur ni la page : l'appli s'arrête en le disant — ce que l'essai n'attend d'aucune machine connue.
        check(false, "la phrase est enregistrée et part à l'écoute", after.v.replace(/\n+/g, " | ").slice(0, 300));
        await capture("mode-vocal-sourd");
      } else {
        const byPage = one.type === "audio/wav";
        if (byPage) {
          // Le moteur n'a rien écrit : la page a lu le micro elle-même. Son WAV est celui d'une transcription (une
          // voie, 16 bits, 16 000 Hz) et porte le son dit — sa hauteur, et sa durée à un quart de seconde près.
          const s = one.son;
          check(after.sent.length === 1 && !!s && s.voies === 1 && s.bits === 16 && s.taux === 16_000, `le moteur de ce système n'enregistre rien : la page enregistre elle-même, et la phrase part à l'écoute en WAV (${one.octets} octets, ${s?.secondes} s)`, JSON.stringify(after.sent));
          check(carries(s, 1_500), `… et ce WAV porte le son dit au micro : ${s?.hertz} Hz pendant ${s?.fort} s, au niveau ${s?.crete}`, `${lost(after, 1_500)} — ${JSON.stringify(s)}`);
        } else check(after.sent.length === 1 && one.octets > 1_000 && one.type.startsWith("audio/"), `le moteur de ce système enregistre : la phrase part à l'écoute (${one.octets} octets, « ${one.type} »)`, JSON.stringify(after.sent));
        check(after.v.includes("Je t'écoute"), "l'écoute n'a rien compris : l'appli réécoute, sans un mot");
        // Une seconde phrase : l'enregistreur retenu à la première sert encore.
        const again = await phrase(1_000, 2);
        const two = again.sent[1];
        check(again.sent.length === 2 && !!two && two.type === one.type && two.octets > 1_000, `une seconde phrase part de même (${two?.octets} octets, « ${two?.type} »)`, JSON.stringify(again.sent));
        if (byPage) check(carries(two?.son, 1_000), `… et son WAV porte le son dit, lui aussi : ${two?.son?.hertz} Hz pendant ${two?.son?.fort} s, au niveau ${two?.son?.crete}`, `${lost(again, 1_000)} — ${JSON.stringify(two?.son)}`);
        if (byPage) {
          // Une troisième, dite sur la seule seconde voie du micro — un micro branché sur la seconde entrée d'une
          // carte son. La page garde la voie qui porte la voix, entière : la moyenne des deux la rendrait à mi-niveau.
          const right = await phrase(1_000, 3, { droite: true });
          const three = right.sent[2];
          check(right.sent.length === 3 && carries(three?.son, 1_000), `une phrase dite sur la seule seconde voie du micro arrive entière : ${three?.son?.hertz} Hz pendant ${three?.son?.fort} s, au niveau ${three?.son?.crete}`, `${lost(right, 1_000)} — ${JSON.stringify(three?.son)}`);
        }
      }
      if (LINUX && bundled) {
        // Ce que la fenêtre a chargé de GStreamer pour écouter et pour jouer vient de l'AppImage, greffons compris :
        // ceux du système, d'une autre version que les siens, ne s'y mêlent pas. Lu dans « /proc » : les fichiers
        // que tiennent les programmes lancés depuis le dossier où elle est montée.
        const mount = procEnviron(shell.pid).APPDIR?.replace(/\/+$/, "");
        const loaded = [
          ...new Set(
            readdirSync("/proc")
              .filter((pid) => /^\d+$/.test(pid))
              .flatMap((pid) => {
                try {
                  if (!mount || !readlinkSync(`/proc/${pid}/exe`).startsWith(`${mount}/`)) return [];
                  return readFileSync(`/proc/${pid}/maps`, "utf8").split("\n").map((line) => line.slice(line.indexOf("/"))).filter((file) => /\/(libgst[^/]*|gstreamer-1\.0\/[^/]+)$/.test(file));
                } catch {
                  return [];
                }
              }),
          ),
        ];
        const plugins = loaded.filter((file) => file.includes("/gstreamer-1.0/"));
        const system = existsSync("/usr/lib/x86_64-linux-gnu/gstreamer-1.0") ? readdirSync("/usr/lib/x86_64-linux-gnu/gstreamer-1.0").filter((file) => file.endsWith(".so")).length : 0;
        check(plugins.length > 0 && loaded.every((file) => file.startsWith(`${mount}/`)), `GStreamer est celui de l'AppImage : les ${loaded.length} bibliothèques et greffons que la fenêtre en a chargés viennent d'elle, aucun du système (qui porte ${system} greffon(s))`, JSON.stringify(loaded.filter((file) => !file.startsWith(`${mount}/`)).slice(0, 12)));
      }
      // Quitter le mode vocal, puis l'assistant : la page retrouve ses vraies réponses pour la suite.
      await js(`(() => { const b = [...document.querySelectorAll("button")].find((x) => x.getAttribute("aria-label") === "Quitter le mode vocal"); if (b) b.click(); return !!b; })()`);
      await until(async () => (await voice()) === null, 10_000, "le mode vocal ne se referme pas");
      await fresh(`${panel === null ? `localStorage.removeItem(${JSON.stringify(PANEL)})` : `localStorage.setItem(${JSON.stringify(PANEL)}, ${JSON.stringify(panel)})`}, `);
    });

  // ---------- 8 ter. Les écrans de réglages, dans la fenêtre ----------
  // (Après « Mettre à jour » : ce scénario-là compte sur la première demande que l'écran fait de sa version.)
  // Chaque écran s'ouvre dans la vraie fenêtre de l'appli, sans déborder ; un interrupteur bascule, un repli se
  // déplie, et une question est posée par une feuille de Pécule — jamais par une fenêtre du Mac.
  await scenario("réglages", async () => {
    const go = async (to, shown) => {
      await js(`(history.pushState({}, "", ${JSON.stringify(to)}), dispatchEvent(new PopStateEvent("popstate")), window.scrollTo(0, 0), 1)`);
      await waitPath((p) => p === to, `${to} ne s'ouvre pas`);
      await waitText(shown);
    };
    await waitApp();
    await js(`(location.assign(${JSON.stringify(`${origin}/reglages/acces`)}), 1)`);
    await waitPath((p) => p === "/reglages/acces", "les réglages ne s'ouvrent pas");
    await waitText("Déconnecter mes autres appareils");
    const SCREENS = [
      ["acces", "Clés d'accès et mot de passe"],
      ["apparence", "Logo et icône"],
      ["notifications", "Activer sur cet ordinateur"],
      ["assistant", "Mode vocal"],
      ["appareil", "Où sont tes données"],
      ["membres", "Membres du foyer"],
      ["foyer", "Écrans affichés"],
      ["classement", "Règles de classement"],
      ["connexions", "Tes comptes et ce qui les alimente"],
      ["ia", "Fournisseur et voix"],
      ["acces-exterieurs", "Ce qui accède à Pécule en ton nom"],
      ["mises-a-jour", "Version en service"],
      ["sauvegardes", "Sauvegardes automatiques"],
      ["suivi", "Journal des modifications"],
    ];
    const wide = [];
    for (const [group, shown] of SCREENS) {
      await go(`/reglages/${group}`, shown);
      const over = await js("document.documentElement.scrollWidth - window.innerWidth");
      if (over > 1) wide.push(`${group} (${over} points)`);
    }
    check(wide.length === 0, `les ${SCREENS.length} écrans de réglages s'ouvrent dans la fenêtre, sans déborder`, wide.join(", "));
    // Un interrupteur : « Ouverture instantanée », gardé par l'appareil — basculé, puis remis.
    await go("/reglages/appareil", "Ouverture instantanée");
    const toggle = `document.querySelector("main [role=switch]")`;
    const was = await js(`${toggle}.getAttribute("aria-checked")`);
    await js(`(${toggle}.click(), 1)`);
    await until(async () => (await js(`${toggle}.getAttribute("aria-checked")`)) !== was, 20_000, "l'interrupteur ne bascule pas");
    await js(`(${toggle}.click(), 1)`);
    await until(async () => (await js(`${toggle}.getAttribute("aria-checked")`)) === was, 20_000, "l'interrupteur ne revient pas");
    check(true, "un interrupteur bascule au toucher, et revient");
    // Ce qui est replié se déplie : un poste du classement montre ses catégories, et de quoi en ajouter une. Le poste
    // n'est touché que replié — touché une seconde fois, il se refermerait.
    await go("/reglages/classement", "Ajouter une catégorie");
    const fold = `document.querySelector("[data-poste] > button[aria-expanded]")`;
    await until(
      async () => {
        const state = await js(`${fold}?.getAttribute("aria-expanded") ?? ""`);
        if (state === "false") await js(`(${fold}.click(), 1)`);
        return state === "true" && (await text()).includes("Ajouter une catégorie à ce poste");
      },
      20_000,
      "un poste du classement ne se déplie pas",
    );
    check(true, "un poste du classement se déplie sur ses catégories");
    await capture("reglages-classement");
    // Une question avant un geste : la feuille de Pécule, et la coque n'a rien eu à montrer.
    await go("/reglages/acces", "Déconnecter mes autres appareils");
    const natives = (await journal("dialogue")).length;
    const asked = () => js(`(() => { const d = document.querySelector("[data-ask] [role=alertdialog]"); return d ? { titre: d.querySelector("h2").innerText.trim(), boutons: [...d.querySelectorAll("button")].map((b) => b.innerText.trim()) } : null; })()`);
    await press("Déconnecter mes autres appareils", async () => !!(await asked()), "la question n'est pas posée");
    const sheet = await asked();
    check(sheet.titre === "Fermer toutes tes autres sessions ?" && sheet.boutons.join(" | ") === "Annuler | Déconnecter mes autres appareils" && (await journal("dialogue")).length === natives, "la question est posée par une feuille de Pécule, pas par une fenêtre du système", JSON.stringify(sheet));
    await capture("reglages-question");
    await press("Annuler", async () => !(await asked()), "la feuille ne se referme pas");
    check(true, "« Annuler » referme la feuille");
    const me = await jsAsync(`return (await fetch("/api/auth/me")).json()`);
    check(me.user?.name === "Alex", "« Annuler » n'a rien coupé : la session est toujours là", JSON.stringify(me).slice(0, 120));
  });

  // ---------- 8 ter. L'appli sur cet ordinateur : la pastille de son icône, son ouverture avec la session ----------
  await scenario("pastille et ouverture de session", async () => {
    await waitApp();
    const settings = async () => {
      await js(`(location.assign(${JSON.stringify(`${origin}/reglages/appareil`)}), 1)`);
      await until(async () => (await mainPath()) === "/reglages/appareil" && (await js("document.readyState")) === "complete" && (await text()).includes("Ouverture instantanée"), 30_000, "les réglages de l'appareil ne s'ouvrent pas");
    };
    await settings();
    const written = (name) => js(`document.documentElement.dataset.${name} ?? null`);
    // --- La pastille : le nombre de lignes de « À traiter », dit par la page, porté par l'icône du Dock — sous
    // Windows, par le bouton de la barre des tâches, où la pastille est une petite icône que la coque dessine ; sous
    // Linux, par le lanceur du bureau — son dock, sa barre des tâches —, à qui la coque dit le nombre.
    const badge = () => ask({ pastille: true });
    const lines = async () => (await jsAsync(`return (await fetch("/api/attention")).json()`)).items.length;
    const label = (n) => (n > 0 ? String(n) : null);
    // Sur Mac, ce que le Dock tient pour de bon. La barre des tâches de Windows, elle, ne rend pas ce qu'elle
    // montre : c'est ce que la coque lui a donné — le nombre jusqu'à 99, « 99+ » au-delà — et que Windows l'a pris,
    // là où une barre des tâches existe. Rien ne lui est donné tant qu'il n'y a jamais rien eu à porter.
    const taskbar = WINDOWS && (await ask({ zone: true })).barre === true;
    const onButton = (n) => (n > 99 ? "99+" : label(n));
    const given = (b, n) => (n === 0 && b.barre == null) || ((b.barre?.ecrit ?? null) === onButton(n) && (b.barre?.ok === true || !taskbar));
    // Le lanceur d'un bureau de Linux ne rend pas non plus ce qu'il montre, et en recette il est joué : c'est ce que
    // la coque lui aurait dit — le nombre, et s'il se montre —, sans que rien parte sur le bus de la session.
    const launcherTold = (b, n) => b.bureau?.jouee === true && b.bureau.lanceur === true && b.bureau.dit?.nombre === n && b.bureau.dit.visible === n > 0 && b.bureau.dit.emis === false;
    const carried = (b, n) => !!b && (b.posee ?? null) === label(n) && (WINDOWS ? given(b, n) : LINUX ? launcherTold(b, n) : (b.dock || null) === label(n));
    const settled = (n, what) => until(async () => (carried(await badge(), n) ? true : null), 30_000, what).catch((e) => e);
    const [icon, ofIcon] = WINDOWS ? ["le bouton de la barre des tâches", "de la barre des tâches"] : LINUX ? ["l'icône de Pécule", "que le lanceur du bureau reçoit"] : ["l'icône du Dock", "du Dock"];
    const badgeSetting = WINDOWS ? "Pastille sur l'icône de la barre des tâches" : LINUX ? "Pastille sur l'icône de Pécule" : "Pastille sur l'icône du Dock";
    const able = await until(async () => (await written("peculePastille")) === "1" && (await text()).includes(badgeSetting), 20_000, "la fenêtre ne dit pas qu'elle porte une pastille").catch((e) => e);
    check(able === true, "la fenêtre dit qu'elle sait porter une pastille, et l'écran en propose le réglage, dans « Cet appareil »", able instanceof Error ? able.message : "");
    const before = await lines();
    const told = await until(async () => ((await said("pastille")) >= 1 ? true : null), 30_000, "la page ne dit pas ce qu'il y a à traiter").catch((e) => e);
    const first = await settled(before, "l'icône ne porte pas ce que la liste compte");
    check(told === true && first === true, `la page dit à la fenêtre ce qu'il y a à traiter (${before} ligne${before > 1 ? "s" : ""}), par une demande de fenêtre : ${icon} ${before ? "le porte" : "ne porte rien"}`, JSON.stringify({ told: String(told), badge: await badge() }));
    // Une tâche en retard : une ligne de plus dans « À traiter », et la pastille suit à la page suivante.
    const task = await jsAsync(`const r = await fetch("/api/agenda", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: "Essai de la pastille", dueDate: "2020-01-15" }) }); return r.json()`);
    try {
      const more = await lines();
      await settings();
      const shown = await settled(more, "la pastille ne suit pas la liste");
      check(more === before + 1 && shown === true, `une ligne de plus dans « À traiter » : la pastille ${ofIcon} dit ${more}`, JSON.stringify({ before, more, badge: await badge() }));
      if (WINDOWS) console.log(`  (pastille — ce que la coque a donné à la barre des tâches : ${JSON.stringify((await badge()).barre)}${taskbar ? "" : " ; pas de barre des tâches sur ce bureau"})`);
      if (LINUX) console.log(`  (pastille — ce que la coque aurait dit au lanceur du bureau : ${JSON.stringify((await badge()).bureau)})`);
      await capture("pastille");
      await screenImage("pastille");
      // Dire le nombre ne retient pas la fenêtre : une page demandée dans le même tour s'ouvre, et la coque a lu.
      const leaving = await saidWhileLeaving("/reglages/appareil", `pecule-action://pastille?n=${more + 6}`, "pastille");
      // La page arrivée redit aussitôt le sien : ce que l'icône a porté entre-temps se lit au journal de la coque.
      const read = await until(async () => ((await journal("pastille")).some((j) => j.pastille === String(more + 6)) ? true : null), 20_000, "la coque ne lit pas le nombre dit").catch((e) => e);
      check(leaving.landed && leaving.heard >= 1 && read === true, "le nombre se dit par une demande de fenêtre : la page demandée au même instant s'ouvre, et l'icône a porté ce qui a été dit", JSON.stringify({ leaving, read: String(read), badge: await badge() }));
      // … puis la page arrivée redit le sien.
      const again = await settled(more, "la page arrivée ne redit pas son nombre");
      check(again === true, "… puis la page arrivée redit le nombre de ses lignes", JSON.stringify(await badge()));
      // Ce qui n'est pas un nombre n'écrit rien sur l'icône.
      for (const odd of ["-1", "1e3", "12abc", ""]) await js(`(window.open(${JSON.stringify(`pecule-action://pastille?n=${odd}`)}), 1)`);
      await sleep(800);
      check(carried(await badge(), more), "ce qui n'est pas un nombre de lignes n'écrit rien sur l'icône", JSON.stringify(await badge()));
      if (WINDOWS) {
        // Seize points de côté : le bouton de la barre des tâches n'a pas la place de l'étiquette du Dock.
        await js(`(window.open("pecule-action://pastille?n=250"), 1)`);
        const many = await settled(250, "le bouton de la barre des tâches n'écrit pas « 99+ »");
        check(many === true && (await badge()).barre?.ecrit === "99+", "au-delà de 99 lignes, le bouton de la barre des tâches écrit « 99+ »", JSON.stringify(await badge()));
        await js(`(window.open(${JSON.stringify(`pecule-action://pastille?n=${more}`)}), 1)`);
        await settled(more, "la pastille ne revient pas au nombre de lignes");
      }
      // Le réglage : coupée, la pastille s'efface ; rallumée, elle revient. Il est gardé par l'appareil.
      const toggle = `document.querySelector("#pastille [role=switch]")`;
      await until(async () => (await js(`${toggle}?.getAttribute("aria-checked") ?? null`)) === "true", 20_000, "l'interrupteur de la pastille n'est pas à l'écran");
      await js(`(${toggle}.click(), 1)`);
      const off = await settled(0, "la pastille ne s'efface pas");
      check(off === true && (await js(`${toggle}.getAttribute("aria-checked")`)) === "false" && (await js(`localStorage.getItem("pecule.pastille")`)) === "0", "l'interrupteur coupe la pastille : l'icône ne porte plus rien, et l'appareil le retient", JSON.stringify(await badge()));
      await settings();
      await sleep(1_500);
      check(carried(await badge(), 0) && (await js(`${toggle}?.getAttribute("aria-checked") ?? null`)) === "false", "… et elle reste coupée à la page suivante", JSON.stringify(await badge()));
      await js(`(${toggle}.click(), 1)`);
      const on = await settled(more, "la pastille ne revient pas");
      check(on === true && (await js(`localStorage.getItem("pecule.pastille")`)) === null, "rallumée, elle revient avec le nombre de lignes", JSON.stringify(await badge()));
      // « relever » joue la minute de la coque : la page reçoit le rythme de la pastille — c'est à ce rythme, et pas
      // au sien, qu'elle relit sa liste quand elle date ; fraîche, elle n'est pas relue.
      await js(`(window.__essaiRythme = 0, window.addEventListener("pecule-pastille", () => window.__essaiRythme++), 1)`);
      const reads = (await said("pastille"));
      await ask({ relever: true });
      const beat = await until(async () => ((await js("window.__essaiRythme")) >= 1 ? true : null), 10_000, "la page ne reçoit pas le rythme de la pastille").catch((e) => e);
      await sleep(800);
      check(beat === true && carried(await badge(), more) && (await said("pastille")) === reads, "chaque minute, la fenêtre redit à la page qu'elle porte une pastille ; une liste fraîche n'est ni relue ni redite", JSON.stringify({ beat: String(beat), badge: await badge() }));
      if (LINUX) {
        // Un lanceur relancé a tout oublié : chaque minute, la coque lui redit ce que l'icône porte.
        const times = (await badge()).bureau.fois;
        await ask({ relever: true });
        const retold = await until(async () => ((await badge()).bureau.fois > times ? true : null), 10_000, "").catch(() => false);
        check(retold === true && carried(await badge(), more), "chaque minute, le lanceur du bureau réapprend ce que l'icône porte : relancé, il a tout oublié", JSON.stringify(await badge()));
        // La coque n'écrit pas de nombre au-delà de 999 ; le lanceur reçoit ce nombre-là — il a sa façon de dire « beaucoup ».
        await js(`(window.open("pecule-action://pastille?n=2500"), 1)`);
        const many = await until(async () => { const b = await badge(); return b.posee === "999+" && launcherTold(b, 999) ? true : null; }, 15_000, "").catch(() => false);
        check(many === true, "au-delà de 999 lignes, la coque tient « 999+ » et dit 999 au lanceur", JSON.stringify(await badge()));
        await js(`(window.open(${JSON.stringify(`pecule-action://pastille?n=${more}`)}), 1)`);
        await settled(more, "la pastille ne revient pas au nombre de lignes");
        // Le lanceur s'en va — un dock qu'on éteint — : plus rien ne porte de pastille. La page l'apprend, cesse de
        // dire ce qu'il y a à traiter, et le réglage n'est plus proposé.
        const [notes, toldBefore] = [(await journal("pastille-lanceur")).length, (await badge()).bureau.fois];
        await ask({ lanceur: false });
        const left = await until(async () => (await written("peculePastille")) === null && !(await text()).includes(badgeSetting) && (await js(`!document.querySelector("#pastille")`)), 15_000, "la page ne cesse pas de proposer la pastille").then(() => true, (e) => e.message);
        const quiet = await said("pastille");
        await settings();
        await sleep(1_500);
        const away = await badge();
        check(
          left === true && (await journal("pastille-lanceur")).slice(notes).map((j) => j["pastille-lanceur"]).join() === "false" && (await written("peculePastille")) === null && !(await text()).includes(badgeSetting) && (await said("pastille")) === quiet && away.bureau.lanceur === false && away.bureau.fois === toldBefore,
          "le lanceur du bureau parti, plus rien ne porte de pastille : la page l'apprend, le réglage n'est plus proposé — à la page suivante non plus —, elle ne dit plus rien, et la coque n'a plus rien dit à personne",
          JSON.stringify({ left, notes: (await journal("pastille-lanceur")).slice(notes), dits: (await said("pastille")) - quiet, badge: away }),
        );
        // Il revient : la page l'apprend à la minute suivante, le réglage revient, et le lanceur apprend aussitôt ce
        // que l'icône porte.
        await ask({ lanceur: true });
        const returned = await until(async () => (await written("peculePastille")) === "1" && (await text()).includes(badgeSetting), 15_000, "la page ne propose pas de nouveau la pastille").then(() => true, (e) => e.message);
        const again = await settled(more, "le lanceur revenu n'apprend pas ce que l'icône porte");
        const backNote = (await journal("pastille-bureau")).at(-1)?.["pastille-bureau"];
        check(
          returned === true && again === true && (await journal("pastille-lanceur")).slice(notes).map((j) => j["pastille-lanceur"]).join() === "false,true" && (await badge()).bureau.fois > toldBefore && backNote?.nombre === more && backNote.visible === true,
          "revenu, il réapprend ce que l'icône porte, et la page propose de nouveau le réglage",
          JSON.stringify({ returned, again: String(again), notes: (await journal("pastille-lanceur")).slice(notes), note: backNote, badge: await badge() }),
        );
      }
    } finally {
      // La tâche de l'essai s'en va : la suite compte sur un Pécule sans rien à traiter de plus.
      if (task?.id) await jsAsync(`return (await fetch("/api/agenda/${Number(task.id)}", { method: "DELETE" })).status`).catch(() => undefined);
    }
    await settings();
    const back = await settled(before, "la pastille ne revient pas à ce qu'elle était");
    check(back === true, "la tâche retirée, la pastille revient à ce qu'elle était", JSON.stringify({ before, badge: await badge() }));

    // --- L'ouverture avec la session : c'est le système qui la tient, l'interrupteur montre ce qu'il en dit.
    const login = `document.querySelector("#ouverture-session [role=switch]")`;
    const loginIs = (state, checked) => until(async () => (await written("peculeOuverture")) === state && (await js(`${login}?.getAttribute("aria-checked") ?? null`)) === checked, 20_000, `l'ouverture avec la session n'est pas « ${state} » à l'écran`).then(() => true, (e) => e);
    const system = await ask({ ouverture: true });
    console.log(`  (ouverture avec la session — ce que la coque en lit : ${JSON.stringify(system)})`);
    if (REAL_LOGIN) {
      // Sur une machine jetable, pour de vrai : l'appli s'inscrit auprès du système, puis se retire.
      check(system.jouee === false && system.etat === "non", "le système dit que l'appli ne s'ouvre pas avec la session, avant toute demande", JSON.stringify(system));
      // La coque interroge le système hors du fil de la fenêtre (`ouverture::dire_a`), puis l'écrit sur la page :
      // l'interrupteur n'est à l'écran qu'ensuite — il s'attend, comme dans le registre joué.
      const offered = await loginIs("non", "false");
      check(offered === true, "… et l'écran le montre : l'interrupteur est là, éteint", String(offered));
      await js(`(${login}.click(), 1)`);
      const registered = await loginIs("oui", "true");
      const after = await ask({ ouverture: true });
      check(registered === true && after.brut === 1, "allumé, l'interrupteur inscrit l'appli auprès du système, qui la tient pour ouverte avec la session", JSON.stringify({ after, refus: (await journal("ouverture-refusee")).at(-1) ?? null }));
      await js(`(${login}.click(), 1)`);
      const removed = await loginIs("non", "false");
      const then = await ask({ ouverture: true });
      check(removed === true && then.etat === "non" && then.brut !== 1, "éteint, il l'en retire", JSON.stringify({ then, refus: (await journal("ouverture-refusee")).at(-1) ?? null }));
      return;
    }
    check(system.jouee === true && (await loginIs("non", "false")) === true && (await text()).includes("Ouvrir Pécule à l'ouverture de session"), "l'écran propose d'ouvrir Pécule avec la session, et montre que le système ne le fait pas");
    const asked = (await journal("ouverture")).length;
    await js(`(${login}.click(), 1)`);
    const yes = await loginIs("oui", "true");
    check(yes === true && (await journal("ouverture")).slice(asked).map((j) => j.ouverture).join() === "oui", "allumé, l'interrupteur le demande à la fenêtre, et montre ce que le système en dit ensuite", String(yes));
    // La personne coupe l'appli dans les réglages du système : l'écran le dit, et y renvoie. Un bureau de Linux
    // n'a pas ce réglage-là : l'ouverture avec la session y est un fichier du compte, là ou non — rien « à approuver ».
    if (!LINUX) {
      await ask({ ouverture: "a-approuver" });
      const cut = await until(async () => (await written("peculeOuverture")) === "a-approuver" && (await js(`!!document.querySelector('[data-ouverture="a-approuver"]')`)), 20_000, "l'écran ne dit pas que l'ouverture est coupée dans les réglages du système").catch((e) => e);
      check(cut === true && (await text()).includes("coupée dans les réglages de cet ordinateur"), "coupée dans les réglages du système, l'ouverture avec la session le dit à l'écran", cut instanceof Error ? cut.message : "");
      await capture("ouverture-de-session");
      await js(`(document.querySelector('[data-ouverture="a-approuver"] button').click(), 1)`);
      const sent = await until(async () => ((await journal("ouverture")).at(-1)?.ouverture === "reglages" ? true : null), 15_000, "le bouton ne demande pas les réglages du système").catch((e) => e);
      check(sent === true, "… et le bouton demande à la fenêtre d'ouvrir les réglages de l'ordinateur", sent instanceof Error ? sent.message : "");
    } else await capture("ouverture-de-session");
    // Coupée là-bas, l'appli est toujours inscrite : l'interrupteur reste allumé, et l'éteindre la retire.
    await js(`(${login}.click(), 1)`);
    const no = await loginIs("non", "false");
    check(no === true && (await journal("ouverture")).at(-1)?.ouverture === "non" && !(await js(`!!document.querySelector('[data-ouverture="a-approuver"]')`)), "éteint, l'interrupteur retire l'appli de l'ouverture de session, et l'écran ne renvoie plus aux réglages du système", String(no));
    // En recette, le registre du système est joué : rien ne lui a été demandé pour de bon.
    check((await journal("ouverture-refusee")).length === 0 && (await ask({ ouverture: true })).jouee === true, "rien n'a été inscrit auprès du vrai système : hors d'une machine jetable, la recette joue son registre");
  });

  // ---------- 9. Notifications de cet ordinateur ----------
  await scenario("notifications", async () => {
    // En recette, la coque n'affiche rien et ne pose pas la question du système : elle note ce qu'elle aurait montré,
    // et « le Mac » répond ce que la recette a réglé.
    await ask({ notifications: "a-demander" });
    await js(`(location.assign(${JSON.stringify(`${origin}/reglages/notifications`)}), 1)`);
    await waitPath((p) => p === "/reglages/notifications", "les réglages des notifications ne s'ouvrent pas");
    await waitText("Activer sur cet ordinateur");
    const told = await js("({ etat: document.documentElement.dataset.peculeNotifications, appareil: document.documentElement.dataset.peculeAppareil })");
    check(told.etat === "a-demander" && /^[0-9a-f]{32}$/.test(told.appareil ?? ""), "la fenêtre dit à la page où en sont les notifications, et sous quel identifiant elle s'inscrit", JSON.stringify(told));
    check((await held((k) => k.appareil === told.appareil)).appareil === told.appareil, "cet identifiant est gardé dans le dossier des données");
    const shown = await text();
    // Sur Mac, la fenêtre fermée ne quitte pas l'appli ; sous Windows et sous Linux, si — l'écran le dit dans chaque cas.
    check(shown.includes("tant que Pécule est ouvert") && shown.includes(MAC ? "fenêtre fermée comprise" : "une fois sa fenêtre fermée") && !shown.includes("pas encore de notifications"), "l'écran dit quand les notifications arrivent", shown.replace(/\n+/g, " | ").slice(-400));
    await capture("notifications");
    // « Activer » : la question du système (ici : accordée), puis l'appli devient un appareil du membre.
    await ask({ dialogues: true });
    // Le bouton est à l'écran avant d'être prêt : grisé tant que la page n'a pas la clé du serveur. Touché à cet
    // instant, il ne répondait pas (relevé le 10/12/2026 sous Linux, où ce scénario se jouait pour la première fois).
    const activated = await until(() => click("Activer sur cet ordinateur"), 20_000, "").catch(() => false);
    check(activated === true, "« Activer sur cet ordinateur » se touche");
    await waitText("Désactiver sur cet ordinateur");
    check((await journal("notifications")).some((x) => x.notifications === "demande" && x.etat === "accordees"), "la question est posée par la fenêtre, pas par la page");
    const devices = await jsAsync(`return (await fetch("/api/push/status", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: "pecule-bureau://" + document.documentElement.dataset.peculeAppareil }) })).json()`);
    check(devices.subscription?.device === "Cet ordinateur (appli Pécule)", "l'appli est inscrite comme un appareil du membre", JSON.stringify(devices).slice(0, 200));
    // « Essai » : le serveur garde la notification, l'appli la relève aussitôt.
    const before = (await journal("notification")).length;
    check(await click("Essai"), "« Essai » se touche");
    const first = await until(async () => (await journal("notification"))[before], 20_000, "l'appli ne relève pas la notification d'essai");
    check(first.notification.titre === "Pécule" && first.notification.vers === "/reglages/notifications", "la notification d'essai arrive à l'appli", JSON.stringify(first));
    // Relevée une fois : une nouvelle relève ne la remontre pas, ni un redémarrage (le numéro est gardé).
    await ask({ relever: true });
    await sleep(1500);
    check((await journal("notification")).length === before + 1, "une notification n'est montrée qu'une fois", JSON.stringify((await state()).journal.filter((x) => "releve" in x || "notification" in x).slice(-8)));
    check((await held((k) => k.notifications_vues === 1)).notifications_vues === 1, "l'appli retient la dernière notification relevée");
    // Le clic sur une notification : la fenêtre revient, sur l'écran dont elle parle — et nulle part ailleurs.
    // (Sous Windows et sous Linux, fermer la fenêtre quitte l'appli : la notification la trouve ouverte, et l'y mène.)
    if (MAC) await ask({ fermer: true });
    await ask({ "notification-ouverte": "/echeancier" });
    await waitPath((p) => p === "/echeancier", "le clic sur une notification n'ouvre pas son écran");
    check((await windowOf("main")).visible === true, MAC ? "le clic sur une notification rouvre la fenêtre sur son écran" : "le clic sur une notification mène la fenêtre à son écran");
    await ask({ "notification-ouverte": "https://exemple.invalid/ailleurs" });
    await sleep(500);
    check((await mainPath()) === "/echeancier" && (await windowOf("main")).url.startsWith(origin), "une notification ne mène jamais hors de Pécule");
    if (WINDOWS) {
      // Sous Windows, le clic revient par une adresse au schéma de l'appli, que Windows ouvre en lançant un second
      // programme (instance.rs) : rejoué ici comme lui. L'adresse porte le mot de ce lancement — la recette le lit
      // dans ce que la coque note, un site ne le connaît pas.
      const where = "/operations?nature=prelevement&mois=2026-11";
      const noted = (await journal("notification")).length;
      await ask({ notification: { title: "Prélèvement <nouveau> & « inhabituel »", body: "Compte commun", url: where } });
      const one = await until(async () => (await journal("notification"))[noted], 10_000, "la notification demandée par la recette n'est pas notée");
      const address = String(one.clic ?? "");
      check(one.notification.vers === where && /^pecule:\/\/ouvrir\?vers=[^&/]+&mot=[0-9a-f]{32}$/.test(address), "une notification de Windows porte l'adresse que son clic fera ouvrir : son écran, et le mot de ce lancement", JSON.stringify(one.notification));
      const opened = (await journal("notification-ouverte")).length;
      const carried = await again(binary, ["--donnees", data, address], shellEnv());
      await until(async () => (await journal("notification-ouverte")).length === opened + 1, 10_000, "le clic sur une notification de Windows n'arrive pas à la fenêtre ouverte");
      await until(async () => (await js("location.pathname + location.search")) === where, 20_000, "le clic sur une notification de Windows n'ouvre pas son écran");
      check(carried === 0 && (await journal("notification-ouverte")).at(-1)["notification-ouverte"] === where && (await state()).fenetres.filter((f) => f.label === "main").length === 1, "le clic sur une notification de Windows mène la fenêtre ouverte à son écran, avec ce que son adresse précise");
      // La même adresse sans le bon mot — ce qu'un site peut écrire — ou vers ailleurs que Pécule : la fenêtre
      // revient devant, et reste où elle est.
      const returns = (await journal("retour")).length;
      const forged = [`pecule://ouvrir?vers=%2Fecheancier&mot=${"0".repeat(32)}`, "pecule://ouvrir?vers=%2Fecheancier", address.replace(/vers=[^&]+/, `vers=${encodeURIComponent("https://exemple.invalid/ailleurs")}`)];
      for (const written of forged) await again(binary, ["--donnees", data, written], shellEnv());
      await until(async () => (await journal("retour")).length === returns + forged.length, 20_000, "les adresses écrites à la main n'arrivent pas à la fenêtre");
      await sleep(500);
      check((await journal("notification-ouverte")).length === opened + 1 && (await js("location.pathname + location.search")) === where && (await journal("retour")).slice(-forged.length).every((x) => x.retour === "ouvrir"), "une adresse « pecule://ouvrir » sans le mot de ce lancement, ou qui mènerait ailleurs, ne change pas l'écran");
    }
    // La relève est rendue à la fenêtre sans geste de la personne : par une demande de fenêtre, sur tout système —
    // et une relève qui tombe à l'instant où une page est demandée ne la fait pas perdre.
    check((await said("notifications")) > 0, "la relève est rendue à la fenêtre par une demande de fenêtre, pas par une navigation", JSON.stringify((await journal("dit")).slice(-6)));
    const rendered = await saidWhileLeaving("/reglages/notifications", `pecule-action://notifications?geste=recues&d=${encodeURIComponent(JSON.stringify({ notifications: [] }))}`, "notifications");
    check(rendered.landed && rendered.heard >= 1, "une relève rendue à l'instant où une page est demandée ne la fait pas perdre", JSON.stringify(rendered));
    // Un autre type d'alerte coupé sur cet ordinateur seulement : c'est un appareil comme un autre.
    if (!rendered.landed) await js(`(location.assign(${JSON.stringify(`${origin}/reglages/notifications`)}), 1)`);
    await waitText("Désactiver sur cet ordinateur");
    const subscribed = () => jsAsync(`return (await fetch("/api/push/status", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: "pecule-bureau://" + document.documentElement.dataset.peculeAppareil }) })).json()`);
    /** Recharge la page, et attend que la page neuve — pas celle d'avant — dise cet état et montre ce texte. */
    const reloaded = async (etat, shows, what) => {
      await js(`(window.__avantRechargement = true, location.reload(), 1)`);
      await until(async () => (await js("!window.__avantRechargement && document.documentElement.dataset.peculeNotifications")) === etat && (await text()).includes(shows), 30_000, what);
    };
    if (LINUX) {
      // Sous Linux, un bureau ne pose pas de question et ne dit pas à une appli qu'il a coupé ses notifications : il
      // a un service pour les afficher, ou il n'en a pas — et l'écran le dit alors, sans rien proposer.
      await ask({ notifications: "indisponibles" });
      await reloaded("indisponibles", "n'a pas de service de notifications", "sans service de notifications, l'écran ne le dit pas");
      const told = await text();
      check(!/(Activer|Désactiver) sur cet ordinateur|Ouvrir les réglages de l'ordinateur|Essai/.test(told), "sans service de notifications, l'écran le dit dans les mots de ce système, et ne propose rien", told.replace(/\n+/g, " | ").slice(-300));
      const silent = (await journal("notification")).length;
      await jsAsync(`return (await fetch("/api/push/test", { method: "POST" })).status`);
      await ask({ relever: true });
      await sleep(1500);
      check((await journal("notification")).length === silent, "sans service de notifications, l'appli ne relève rien");
      // Le service revenu : ce qui attendait arrive, et l'écran retrouve l'appareil.
      await ask({ notifications: "accordees" });
      await ask({ relever: true });
      await until(async () => (await journal("notification")).length === silent + 1, 20_000, "ce qui attendait n'arrive pas une fois le service revenu");
      check(true, "le service revenu, ce qui attendait arrive");
      await reloaded("accordees", "Désactiver sur cet ordinateur", "le service revenu, l'écran ne retrouve pas l'appareil");
      await press("Désactiver sur cet ordinateur", async () => (await text()).includes("Activer sur cet ordinateur"), "l'appareil ne se retire pas");
      check((await subscribed()).subscription === null, "« Désactiver sur cet ordinateur » retire l'appareil");
      return;
    }
    // Notifications refusées dans les réglages du Mac : l'écran y mène.
    await ask({ notifications: "refusees" });
    await js(`(location.reload(), 1)`);
    await waitText("Ouvrir les réglages de l'ordinateur");
    check((await text()).includes(WINDOWS ? "Paramètres → Système → Notifications" : "Réglages Système → Notifications → Pécule"), "refusées : l'écran dit où elles se rétablissent, dans les mots de ce système");
    check(await click("Ouvrir les réglages de l'ordinateur"), "refusées sur l'ordinateur : l'écran propose d'ouvrir ses réglages");
    await until(async () => (await journal("notifications")).some((x) => x.notifications === "reglages"), 5_000, "les réglages du Mac ne sont pas demandés");
    const silent = (await journal("notification")).length;
    await jsAsync(`return (await fetch("/api/push/test", { method: "POST" })).status`);
    await ask({ relever: true });
    await sleep(1500);
    check((await journal("notification")).length === silent, "sans autorisation, l'appli ne relève rien");
    // Rétablies : ce qui attendait arrive, puis « Désactiver » retire l'appareil.
    await ask({ notifications: "accordees" });
    await ask({ relever: true });
    await until(async () => (await journal("notification")).length === silent + 1, 20_000, "ce qui attendait n'arrive pas une fois l'autorisation rétablie");
    check(true, "l'autorisation rétablie, ce qui attendait arrive");
    // La fenêtre regarde un moment ce que répond le Mac après l'ouverture de ses réglages : l'écran suit, sans recharger.
    await until(async () => (await js("document.documentElement.dataset.peculeNotifications")) === "accordees" && (await text()).includes("Désactiver sur cet ordinateur"), 60_000, "l'écran ne suit pas l'autorisation rétablie");
    check(true, "l'écran suit l'autorisation rétablie dans les réglages du Mac, sans recharger");
    await click("Désactiver sur cet ordinateur");
    await waitText("Activer sur cet ordinateur");
    const gone = await jsAsync(`return (await fetch("/api/push/status", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: "pecule-bureau://" + document.documentElement.dataset.peculeAppareil }) })).json()`);
    check(gone.subscription === null, "« Désactiver sur cet ordinateur » retire l'appareil");
    // La question du Mac ne reste que quelques secondes, et vaut alors un refus : l'accord donné après coup — sans
    // rien recharger — est vu par la fenêtre, et l'écran termine l'activation de lui-même.
    await ask({ notifications: "a-demander" });
    // Le texte attendu est déjà à l'écran avant de recharger : on attend la page neuve, pas l'ancienne.
    await js(`(window.__avantRechargement = true, location.reload(), 1)`);
    await until(async () => (await js("!window.__avantRechargement && document.documentElement.dataset.peculeNotifications")) === "a-demander" && (await text()).includes("Activer sur cet ordinateur"), 20_000, "la page rechargée ne propose pas d'activer");
    await ask({ dialogues: false });
    await press("Activer sur cet ordinateur", async () => (await text()).includes("Ouvrir les réglages de l'ordinateur"), "une question laissée sans accord n'est pas dite refusée");
    check((await js("document.documentElement.dataset.peculeNotifications")) === "refusees", "une question restée sans accord est dite refusée à la page");
    await ask({ notifications: "accordees" });
    await until(async () => (await text()).includes("Désactiver sur cet ordinateur"), 60_000, "l'accord donné après coup n'est pas vu par l'écran");
    const late = await jsAsync(`return (await fetch("/api/push/status", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: "pecule-bureau://" + document.documentElement.dataset.peculeAppareil }) })).json()`);
    check(late.subscription?.device === "Cet ordinateur (appli Pécule)" && (await text()).includes("Essai"), "l'accord donné après coup termine l'activation, sans recharger : « Essai » est là", JSON.stringify(late).slice(0, 160));
    await ask({ dialogues: true });
    await press("Désactiver sur cet ordinateur", async () => (await text()).includes("Activer sur cet ordinateur"), "l'appareil ne se retire pas");
  });

  // ---------- 9 bis. Sous Linux, c'est le bureau qui affiche : son service de notifications, sur le bus de session ----------
  // Jusqu'ici la coque notait ce qu'elle aurait montré. Ici elle le remet pour de bon au service de notifications
  // de la session (« PECULE_NOTIFICATIONS_REELLES ») — celui que l'essai joue (lib/notifications.py), qui prend le
  // nom du service sur le bus : sur une machine à l'essai seul, ailleurs il prendrait la place de celui d'un bureau.
  if (LINUX)
    await scenario("notifications du bureau", async () => {
      if (!REAL_DIALOG) return void console.log("  (le service de notifications du bureau n'est joué que sur une machine à l'essai seul : --dialogue-reel)");
      const settings = `${origin}/reglages/notifications`;
      const saidNow = () => js("document.documentElement.dataset.peculeNotifications");
      const reloaded = async (etat, shows, what) => {
        await js(`(window.__avantRechargement = true, location.reload(), 1)`);
        await until(async () => (await js("!window.__avantRechargement && document.documentElement.dataset.peculeNotifications")) === etat && (await text()).includes(shows), 30_000, what);
      };
      await launch({ PECULE_NOTIFICATIONS_REELLES: "1" });
      await until(async () => (await state()).origine, 120_000, "Pécule ne revient pas");
      await waitApp();
      // Sans service : la machine de l'essai n'en a pas, et rien ne sait en lancer un. L'écran le dit, le journal aussi.
      await js(`(location.assign(${JSON.stringify(settings)}), 1)`);
      await until(async () => (await mainPath()) === "/reglages/notifications" && /service de notifications|sur cet ordinateur/.test(await text()), 30_000, "les réglages des notifications ne s'ouvrent pas");
      const none = await saidNow();
      check(none === "indisponibles" && (await text()).includes("n'a pas de service de notifications"), "sans service de notifications sur le bus de la session, la fenêtre le dit à la page, qui ne propose rien", `${none} — cet essai se joue sur une machine sans service de notifications`);
      const logged = () => (existsSync(path.join(data, "journaux", "coque.log")) ? readFileSync(path.join(data, "journaux", "coque.log"), "utf8") : "");
      check(logged().includes("aucun service de notifications sur le bus de session"), "… et le journal de la coque dit pourquoi rien ne s'affichera");
      const service = await notificationService();
      if (service.raison) throw new Error(`le service de notifications de l'essai : ${service.raison}`);
      try {
        // Le service arrivé : l'écran propose d'activer, et l'appli devient un appareil du membre sans question —
        // un bureau de Linux n'en pose pas.
        await reloaded("accordees", "Activer sur cet ordinateur", "un service de notifications arrivé, l'écran ne propose pas d'activer");
        await press("Activer sur cet ordinateur", async () => (await text()).includes("Désactiver sur cet ordinateur"), "l'appli ne devient pas un appareil du membre");
        const mine = await jsAsync(`return (await fetch("/api/push/status", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: "pecule-bureau://" + document.documentElement.dataset.peculeAppareil }) })).json()`);
        check(mine.subscription?.device === "Cet ordinateur (appli Pécule)" && !(await journal("notifications")).some((x) => x.notifications === "demande"), "un service de notifications sur le bus : l'appli devient un appareil du membre, sans qu'aucune question soit posée", JSON.stringify(mine).slice(0, 200));
        // « Essai », de bout en bout : la page le demande au serveur, l'appli le relève, le service du bureau le reçoit.
        const before = service.notified().length;
        await press("Essai", () => service.notified().length > before, "la notification d'essai n'arrive pas au service de notifications du bureau");
        const first = service.notified()[before];
        check(first.appli === "Pécule" && first.titre === "Pécule" && first.remplace === 0 && first.duree === -1 && JSON.stringify(first.gestes) === JSON.stringify(["default", "Ouvrir Pécule"]), "« Essai » arrive au service de notifications du bureau, au nom de Pécule, avec le geste de qui la touche", JSON.stringify(first));
        // En recette, l'appli ne s'inscrit pas au menu du compte : la notification ne nomme aucune entrée.
        check(first.icone === "" && Object.keys(first.indices).length === 0, "sans entrée de l'appli dans le compte, la notification n'en nomme aucune", JSON.stringify(first));
        // Ce que dit une notification ne se lit pas comme une balise : devant un service qui lit du balisage, le
        // texte part avec ses signes réservés écrits autrement ; le titre, lu tel quel partout, part tel quel.
        const where = "/operations?nature=prelevement&mois=2026-11";
        const sent = async (notification) => {
          const count = service.notified().length;
          await ask({ notification });
          return until(() => service.notified()[count], 10_000, "la notification n'arrive pas au service de notifications du bureau");
        };
        const one = await sent({ title: "Prélèvement <nouveau> & « inhabituel »", body: "Compte <b>commun</b> & co", url: where });
        check(one.titre === "Prélèvement <nouveau> & « inhabituel »" && one.texte === "Compte &lt;b&gt;commun&lt;/b&gt; &amp; co", "le titre part tel quel, le texte sans rien qu'un service lirait comme une balise", JSON.stringify(one));
        // Le clic : le service ne dit qu'un numéro — précédé du jeton d'activation que le bureau tire pour ce geste.
        // La fenêtre, réduite, revient, sur l'écran que l'appli avait gardé pour ce numéro, et la notification est retirée.
        await ask({ reduire: true });
        const away = await until(async () => (tuckedAway(await windowOf("main")) ? true : null), 10_000, "").catch(() => false);
        const opened = (await journal("notification-ouverte")).length;
        service.touch(one.numero, { jeton: "jeton-d-essai-que-nul-bureau-ne-reconnait" });
        await until(async () => (await journal("notification-ouverte")).length === opened + 1, 10_000, "le clic sur une notification n'arrive pas à la fenêtre");
        await until(async () => (await js("location.pathname + location.search")) === where, 20_000, "le clic sur une notification n'ouvre pas son écran");
        const back = await until(async () => (inView(await windowOf("main")) ? true : null), 10_000, "").catch(() => false);
        const touched = (await journal("notification-touchee")).at(-1);
        check(away === true && back === true && touched?.["notification-touchee"] === one.numero && touched.jeton === true, "touchée, la notification ramène la fenêtre réduite sur son écran, avec le jeton d'activation que le bureau a dit", JSON.stringify({ away, back, touched, fenetre: await windowOf("main") }));
        const removed = await until(() => service.closed().includes(one.numero), 10_000, "").catch(() => false);
        check(removed === true, "… et l'appli la retire du bureau : plus d'un service la laisserait à l'écran", JSON.stringify(service.closed()));
        // Ce qui ne mène nulle part : un numéro qui n'est pas celui d'une notification de l'appli, celui d'une
        // notification déjà touchée — un numéro ne sert qu'une fois —, un autre geste que celui d'une notification
        // qu'on touche — et le même signal, bon numéro et bon geste, émis par un autre programme de la session que
        // le service, à chaque programme du bus un à un puis à tous.
        const two = await sent({ title: "Échéance demain", body: "", url: "/echeancier" });
        service.touch(4_000_000);
        service.touch(one.numero);
        service.touch(two.numero, { geste: "autre" });
        const strangers = service.stranger(two.numero);
        await sleep(1500);
        check(typeof strangers === "number" && strangers >= 1 && (await journal("notification-ouverte")).length === opened + 1 && (await js("location.pathname + location.search")) === where, "un numéro inconnu, une notification déjà touchée, un autre geste, ou le signal du clic émis par un autre programme que le service ne changent pas l'écran", JSON.stringify({ strangers: strangers instanceof Error ? strangers.message : strangers, ouvertes: (await journal("notification-ouverte")).length - opened }));
        // Le service, lui, est toujours entendu — ici comme GNOME le dit : à toute la session, et sans jeton : celui
        // que l'autre programme a laissé pour ce numéro n'est pas celui du service, et la fenêtre ne le reçoit pas.
        service.touch(two.numero, { aTous: true });
        await until(async () => (await mainPath()) === "/echeancier", 20_000, "le clic dit à toute la session n'ouvre pas son écran");
        check((await journal("notification-touchee")).at(-1).jeton === false, "le clic que le service dit à toute la session mène à son écran — et le jeton de l'autre programme n'a pas été retenu");
        // Un service qui ne lit pas de balisage et ne sait rendre aucun geste : le texte part tel quel, sans geste —
        // une notification qui en porterait s'y montrerait dans une fenêtre de question.
        service.capabilities(["body"]);
        const plain = await sent({ title: "Solde bas", body: "Compte <commun> & co", url: "/soldes" });
        check(plain.texte === "Compte <commun> & co" && plain.gestes.length === 0, "devant un service qui ne lit pas de balisage et ne rend pas de geste, le texte part tel quel, sans geste", JSON.stringify(plain));
        service.capabilities(["actions", "body", "body-markup"]);
        // L'appareil est rendu comme trouvé.
        await js(`(location.assign(${JSON.stringify(settings)}), 1)`);
        await press("Désactiver sur cet ordinateur", async () => (await text()).includes("Activer sur cet ordinateur"), "l'appareil ne se retire pas");
      } finally {
        await service.stop();
      }
      // Le service parti, l'écran le dit de nouveau.
      await reloaded("indisponibles", "n'a pas de service de notifications", "le service de notifications parti, l'écran ne le dit pas");
      check(true, "le service de notifications parti, l'écran le dit de nouveau");
      // La suite se joue comme avant : ce que la coque aurait montré est noté.
      await launch();
      await until(async () => (await state()).origine, 120_000, "Pécule ne revient pas");
      await waitApp();
    });

  // ---------- 10. Fermer la fenêtre ne quitte pas ; quitter arrête tout ; la session revient ----------
  await scenario("fermeture et retour", async () => {
    // La fenêtre garde la taille qu'on lui donne. Tant qu'on n'y a pas touché, rien n'est retenu : elle s'ouvrira
    // comme la première fois, à la largeur que l'écran permet.
    const sameSize = (a, b) => Array.isArray(a) && Array.isArray(b) && Math.abs(a[0] - b[0]) <= 1 && Math.abs(a[1] - b[1]) <= 1;
    const sizeNow = async () => (await windowOf("main"))?.taille;
    const opened = await sizeNow();
    const untouched = await held();
    check(Array.isArray(opened) && !("taille" in untouched), "tant qu'on ne touche pas à la fenêtre, sa taille n'est pas retenue", JSON.stringify({ opened, taille: untouched.taille }));
    // Elle garde aussi sa place : le coin où on la pose en la tirant par sa barre de titre. Il se lit, comme les
    // écrans, dans les unités du bureau du système — des points sur Mac, des pixels sous Windows — : jamais comparé
    // à une taille, qui est toujours en points.
    const samePlace = (a, b) => Array.isArray(a) && Array.isArray(b) && Math.abs(a[0] - b[0]) <= 1 && Math.abs(a[1] - b[1]) <= 1;
    const cornerNow = async () => (await windowOf("main"))?.coin;
    const onScreen = (coin, screens) => Array.isArray(coin) && (screens ?? []).some(([x, y, w, h]) => coin[0] >= x - 16 && coin[0] < x + w && coin[1] >= y - 16 && coin[1] < y + h);
    const cornerOpened = await cornerNow();
    if (WAYLAND) check(cornerOpened == null && !("place" in untouched), "… et sous Wayland, où une appli ne lit pas la place de sa fenêtre, la coque n'en dit aucune", JSON.stringify({ cornerOpened, place: untouched.place }));
    else check(Array.isArray(cornerOpened) && !("place" in untouched), "… ni sa place", JSON.stringify({ cornerOpened, place: untouched.place }));
    // Une taille qui tient sur le plus petit écran des machines d'essai (1 024 × 768 points). Sous Windows, la fenêtre
    // se rouvre bornée à la place de son écran (`tenir_dans_l_ecran`) : là où cette place est plus basse — une
    // télévision réglée à 300 % n'a que 672 points sous sa barre des tâches —, elle se rouvre à ce que l'écran en
    // laisse (`fitted`), et la taille gardée, elle, n'est pas oubliée.
    const chosen = [900, 620];
    const place = (await windowOf("main"))?.place;
    const room = WINDOWS && place && Array.isArray(opened) ? Math.round(place.zone[3] - (place.fenetre[3] - opened[1])) : Infinity;
    const fitted = [chosen[0], Math.min(chosen[1], room)];
    const bounded = fitted[1] < chosen[1];
    // Tirer sur le bord d'une fenêtre, c'est une rafale de tailles : seule la dernière est gardée, le geste fini.
    const told = (await journal("taille")).length;
    let slowest = 0;
    for (const size of [[820, 600], [840, 604], [860, 608], [880, 614], chosen]) {
      const t0 = Date.now();
      await ask({ taille: size });
      await sleep(30);
      slowest = Math.max(slowest, Date.now() - t0);
    }
    const sized = await held((k) => sameSize(k.taille, chosen));
    check(sameSize(sized.taille, chosen) && sameSize(await sizeNow(), chosen), "une taille donnée à la fenêtre est gardée dans le dossier des données", JSON.stringify({ sized, fenetre: await sizeNow() }));
    check(sized.zoom === untouched.zoom && sized.appareil === untouched.appareil && sized.lieu === untouched.lieu && sized.notifications_vues === untouched.notifications_vues, "… à côté de ce qui y était, sans rien en effacer", JSON.stringify(sized));
    await sleep(900);
    const writes = (await journal("taille")).slice(told);
    // Sur une machine qui a traîné entre deux tailles, la rafale n'en était plus une : le compte ne dit rien.
    if (slowest < 300) check(writes.length === 1 && sameSize(writes[0].taille, chosen), "… en une écriture, pas une par changement", JSON.stringify(writes));
    else console.log(`  (rafale trop lente pour compter les écritures : ${slowest} ms entre deux tailles, ${writes.length} écriture(s))`);
    // Une place bien à l'intérieur de l'écran où la fenêtre s'est ouverte : avec la taille choisie, elle y tient sur
    // le plus petit écran des machines d'essai comme sur un grand.
    const screens = (await state()).ecrans ?? [];
    const screen = screens.find((one) => onScreen(cornerOpened, [one])) ?? screens[0];
    const spot = screen ? [screen[0] + Math.round(screen[2] * 0.04), screen[1] + Math.round(screen[3] * 0.04)] : null;
    let corner = null;
    if (WAYLAND) {
      // Sous Wayland, c'est le bureau qui pose la fenêtre : une place qu'on lui demande n'est pas prise, et la
      // coque n'en garde aucune — elle ne lirait que (0, 0), où que la fenêtre soit.
      if (spot) await ask({ place: spot });
      await sleep(1_200);
      check(!("place" in (await held())) && sameSize((await held()).taille, chosen), "sous Wayland, aucune place n'est gardée : c'est le bureau qui pose la fenêtre", JSON.stringify(await held()));
    } else if (!spot) check(false, "la coque ne dit aucun écran : la place de la fenêtre ne peut pas être essayée", JSON.stringify({ screens, cornerOpened }));
    else {
      // La tirer par sa barre de titre, c'est une rafale de places : seule la dernière est gardée, le geste fini.
      for (const step of [4, 3, 2, 1, 0]) {
        await ask({ place: [spot[0] + step * 10, spot[1] + step * 6] });
        await sleep(30);
      }
      corner = await until(async () => (samePlace(await cornerNow(), spot) ? cornerNow() : null), 10_000, "la fenêtre ne va pas où on la pose").catch(() => cornerNow());
      const placed = await held((k) => samePlace(k.place, corner));
      check(samePlace(corner, spot) && samePlace(placed.place, corner), "une place donnée à la fenêtre est gardée dans le dossier des données", JSON.stringify({ spot, corner, placed }));
      check(sameSize(placed.taille, chosen) && placed.zoom === untouched.zoom && placed.appareil === untouched.appareil && placed.lieu === untouched.lieu, "… à côté de sa taille et du reste, sans rien en effacer", JSON.stringify(placed));
    }
    // L'écran où l'on est quand on quitte : la fenêtre s'y rouvrira. Son chemin seul — le filtre du moment ne se
    // garde pas.
    const LEFT = "/echeancier";
    await js(`(location.assign(${JSON.stringify(`${origin}${LEFT}?retard=1`)}), 1)`);
    await pageAt(LEFT, "l'échéancier ne s'ouvre pas");
    if (IN_WINDOW) {
      // Sous Windows et sous Linux, rien ne ramènerait une fenêtre cachée : la fermer quitte l'appli, qui arrête tout.
      const lock = lockOf();
      const t0 = Date.now();
      await ask({ fermer: true });
      const code = await Promise.race([shell.exited, sleep(100_000).then(() => "toujours là")]);
      check(code === 0 && !alive(lock.pid) && !alive(lock.mysql) && !alive(lock.server) && !existsSync(path.join(data, "bureau.json")), `fermer la fenêtre quitte l'appli : le serveur et la base s'arrêtent (${((Date.now() - t0) / 1000).toFixed(1)} s)`, String(code));
    } else {
      await ask({ fermer: true });
      await sleep(600);
      const hidden = await windowOf("main");
      check(hidden && hidden.visible === false && alive(lockOf().mysql), "fermer la fenêtre la cache : Pécule tourne toujours");
      const lock = lockOf();
      const t0 = Date.now();
      await quit();
      check(!alive(lock.pid) && !alive(lock.mysql) && !alive(lock.server) && !existsSync(path.join(data, "bureau.json")), `quitter arrête le serveur et la base (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
    }
    const leftAt = await held((k) => k.ecran?.chemin === LEFT);
    check(leftAt.ecran?.chemin === LEFT && leftAt.ecran?.ou === "local" && sameSize(leftAt.taille, chosen), "en quittant, la fenêtre garde l'écran où elle était — son chemin, pour ce Pécule —, à côté du reste", JSON.stringify(leftAt));
    // Sous Windows et sous Linux, l'appli est relancée comme le fait l'ouverture de session (« --session ») : tant
    // que la personne n'a pas choisi de garder Pécule ouvert, fenêtre fermée, cela ne change rien — la fenêtre s'ouvre.
    await launch({}, IN_WINDOW ? ["--session"] : []);
    await until(async () => (await state()).origine, 120_000, "Pécule ne revient pas");
    await waitApp();
    if (IN_WINDOW) check((await windowOf("main"))?.visible === true && !(await journal("zone")).some((j) => j.zone === "ouverture-discrete") && (await ask({ zone: true })).posee === false, "lancée par l'ouverture de session sans que la personne ait choisi de la garder ouverte, l'appli montre sa fenêtre, comme toujours", JSON.stringify({ fenetre: await windowOf("main"), zone: await ask({ zone: true }) }));
    const me = await until(() => jsAsync(`return (await fetch("/api/auth/me")).json()`, "main", 8_000), 60_000, "la page ne répond pas");
    check(me.user?.name === "Alex", "à la réouverture, la session est toujours là : Pécule s'ouvre sans rien demander", JSON.stringify(me).slice(0, 120));
    const reopened = await until(async () => (await mainPath()) === LEFT && (await text()).includes("Échéancier"), 30_000, "la fenêtre ne se rouvre pas sur l'écran quitté").catch((e) => e);
    check(reopened === true && (await js("location.search")) === "" && (await journal("ecran-rendu")).at(-1)?.["ecran-rendu"] === LEFT, "… sur l'écran où on l'avait quittée, sans le filtre du moment", JSON.stringify({ page: await js("location.pathname + location.search").catch(() => "?"), rendu: (await journal("ecran-rendu")).at(-1) ?? null }));
    // Une page hors de la coquille de l'appli — ici une page publique — n'est pas un écran où revenir : la fenêtre
    // n'en garde rien, et l'écran d'avant reste celui où elle se rouvrirait.
    await js(`(location.assign(${JSON.stringify(`${origin}/confidentialite`)}), 1)`);
    await pageAt("/confidentialite", "la page publique ne s'ouvre pas");
    // (« relever » : ce que la coque fait chaque minute, sans l'attendre — dont garder l'écran où la fenêtre est.)
    await ask({ relever: true });
    await sleep(1_200);
    check((await held()).ecran?.chemin === LEFT && !(await journal("ecran")).some((j) => j.ecran === "/confidentialite"), "une page hors de la coquille de l'appli n'est pas gardée : la fenêtre se rouvrirait sur l'écran d'avant", JSON.stringify((await held()).ecran));
    // Un écran de l'appli l'est, sans attendre qu'on quitte : une extinction ou une mise à jour ne préviennent pas.
    await js(`(location.assign(${JSON.stringify(`${origin}/budget`)}), 1)`);
    await pageAt("/budget", "le budget ne s'ouvre pas");
    await ask({ relever: true });
    const minute = await held((k) => k.ecran?.chemin === "/budget");
    check(minute.ecran?.chemin === "/budget" && sameSize(minute.taille, chosen), "un écran de l'appli est gardé sans attendre qu'on quitte, à côté du reste", JSON.stringify(minute));
    await js(`(location.assign(${JSON.stringify(`${origin}/`)}), 1)`);
    await pageAt("/", "l'accueil ne revient pas");
    const back = await state();
    check(back.zoom === 0.75 && (await until(async () => (await journal("icone")).at(-1), 15_000, "le logo ne revient pas")).icone === "noel", `à la réouverture, la taille de l'affichage et le logo ${WINDOWS ? "de la barre des tâches" : LINUX ? "choisi pour l'icône" : "du Dock"} sont ceux qu'on avait choisis`, JSON.stringify({ zoom: back.zoom, icone: back.icone }));
    check(sameSize(await sizeNow(), fitted), bounded ? `à la réouverture, la fenêtre a la taille qu'on lui avait donnée, bornée à la place de cet écran (${fitted.join(" × ")} points pour ${chosen.join(" × ")})` : "à la réouverture, la fenêtre a la taille qu'on lui avait donnée", JSON.stringify({ fenetre: await sizeNow(), attendue: fitted }));
    if (bounded) check(sameSize((await held()).taille, chosen), "… et la taille gardée n'est pas oubliée : elle reviendra sur un écran qui a la place", JSON.stringify((await held()).taille));
    if (corner) check(samePlace(await cornerNow(), corner), "… et elle est à la place où on l'avait posée", JSON.stringify({ corner, fenetre: await cornerNow(), gardee: (await held()).place }));
    // Réduite, en plein écran ou — sous Windows — agrandie, la fenêtre a la taille de l'écran, ou aucune : ce n'est
    // pas un choix, et la taille gardée reste celle d'avant. Chaque état est joué à part : un échec dit ce qu'il voit
    // et n'empêche pas d'essayer les suivants.
    const stillChosen = async () => (await sleep(1_200), sameSize((await held()).taille, chosen));
    const larger = async () => ((await sizeNow())?.[0] > chosen[0] + 1 ? sizeNow() : null);
    const aside = async (name, enter, leave, entered) => {
      try {
        await ask(enter);
        const seen = entered ? await until(entered, 20_000, "la fenêtre n'y passe pas") : null;
        check(await stillChosen(), `${name}${seen?.length ? ` (${seen.join(" × ")} points)` : ""}, la fenêtre ne change rien à la taille gardée`, JSON.stringify(await held()));
        await (typeof leave === "function" ? leave() : ask(leave));
        await until(async () => sameSize(await sizeNow(), fitted) && inView(await windowOf("main")), 20_000, "la fenêtre ne reprend pas sa taille");
      } catch (e) {
        check(false, `${name} : ${e instanceof Error ? e.message.split("\n")[0] : e}`, JSON.stringify({ fenetre: await sizeNow().catch(() => null), gardee: (await held()).taille }));
      }
    };
    // Sous Wayland, rien de ce qu'une appli demande ne sort sa fenêtre de là où elle est réduite : c'est la personne
    // qui la rappelle — ici en lançant l'appli une seconde fois.
    await aside(WINDOWS ? "réduite dans la barre des tâches" : LINUX ? "réduite" : "réduite dans le Dock", { reduire: true }, WAYLAND ? () => again(binary, ["--donnees", data], shellEnv()) : { reduire: false }, WAYLAND ? async () => (tuckedAway(await windowOf("main")) ? [] : null) : undefined);
    await aside("en plein écran", { menu: "plein-ecran" }, { menu: "plein-ecran" }, larger);
    if (WINDOWS) {
      await aside("agrandie", { agrandir: true }, { agrandir: false }, larger);
      // Agrandie est un choix à part, que la prochaine ouverture reprend (joué plus bas, à la réouverture).
      // La coque garde ce choix une fois la fenêtre immobile : le fichier d'abord, attendu, puis ce qu'elle en a noté.
      const unkept = await held((k) => k.agrandie === false).catch(() => null);
      const notes = await until(async () => { const seen = (await journal("agrandie")).map((j) => j.agrandie); return seen.at(-1) === false ? seen : null; }, 5_000, "").catch(async () => (await journal("agrandie")).map((j) => j.agrandie));
      check(notes.at(-2) === true && notes.at(-1) === false && unkept?.agrandie === false, "agrandie, la fenêtre le retient à part ; rendue à sa taille, elle retient qu'elle ne l'est plus", JSON.stringify({ notes, gardee: await held() }));
    }
    check((await stillChosen()) && sameSize(await sizeNow(), fitted), "revenue à elle, la fenêtre a toujours la taille choisie, et rien d'autre n'a été gardé", JSON.stringify({ gardee: (await held()).taille, fenetre: await sizeNow() }));
    if (corner) {
      const back = await until(async () => samePlace(await cornerNow(), corner), 10_000, "la fenêtre ne revient pas à sa place").catch(() => false);
      check(back === true && samePlace((await held()).place, corner), "… ni d'autre place : elle est revenue où on l'avait posée", JSON.stringify({ corner, fenetre: await cornerNow(), gardee: (await held()).place }));
    }
    // La suite se joue dans la fenêtre du départ.
    await ask({ taille: opened });
    const restored = await until(async () => {
      const now = await sizeNow();
      return !sameSize(now, chosen) && sameSize((await held()).taille, now) ? now : null;
    }, 20_000, "la fenêtre ne reprend pas la taille de son ouverture").catch(() => null);
    check(sameSize(restored, opened), "la fenêtre reprend la taille de son ouverture, pour la suite", JSON.stringify({ opened, restored, fenetre: await sizeNow(), gardee: (await held()).taille }));
    if (corner) {
      await ask({ place: cornerOpened });
      await held((k) => samePlace(k.place, cornerOpened));
    }
    if (!ONE_PER_FOLDER) return void (await quit());
    // Pécule peut rester ouvert fenêtre fermée : dans la zone de notification de Windows ; sous Linux, son icône
    // parmi celles que le bureau montre.
    await (WINDOWS ? keptOpen() : keptOpenLinux());
    // Ce que l'installateur demande avant de toucher aux fichiers de l'appli (« --quitter », src-tauri/windows/accroches.nsh) :
    // qu'elle se ferme d'elle-même, son serveur et sa base arrêtés, et qu'on ne lui rende la main qu'après. Sous
    // Linux, où rien n'installe encore l'appli, la même demande la ferme de la même façon.
    const lock = lockOf();
    const t0 = Date.now();
    let asking = true;
    const asked = again(binary, ["--donnees", data, "--quitter"], shellEnv(), 150_000).finally(() => (asking = false));
    // La fenêtre note la demande, puis s'arrête : on la lit tant qu'elle répond encore.
    let noted = false;
    while (asking && !noted) {
      noted = await journal("second-lancement").then((all) => all.some((j) => j["second-lancement"] === "quitter"), () => false);
      await sleep(100);
    }
    const code = await asked;
    const ended = await Promise.race([shell.exited, sleep(10_000).then(() => "toujours là")]);
    check(code === 0 && ended === 0 && !alive(lock.pid) && !alive(lock.mysql) && !alive(lock.server) && !existsSync(path.join(data, "bureau.json")), `« --quitter » ferme l'appli ouverte, et ne rend la main qu'une fois le serveur et la base arrêtés (${((Date.now() - t0) / 1000).toFixed(1)} s)`, JSON.stringify({ code, ended }));
    check(noted, "… par la demande d'un second lancement, que la fenêtre a notée avant de s'arrêter");
    check((await again(binary, ["--donnees", data, "--quitter"], shellEnv())) === 0, "… et ne fait rien quand l'appli n'est pas ouverte");
  });

  // ---------- 10 (Linux). L'icône de Pécule est un objet du bus de session, que l'hôte d'icônes du bureau montre ----------
  // Jusqu'ici la coque jouait l'icône et l'hôte. Ici elle publie la vraie (« PECULE_ZONE_REELLE »), et c'est l'essai
  // qui tient le veilleur et l'hôte d'icônes de la session (lib/hote.py) — il prend le nom du veilleur sur le bus :
  // sur une machine à l'essai seul, ailleurs il prendrait la place de celui d'un bureau.
  if (LINUX)
    await scenario("icône du bureau", async () => {
      if (!REAL_DIALOG) return void console.log("  (l'hôte d'icônes du bureau n'est joué que sur une machine à l'essai seul : --dialogue-reel)");
      if (shell && shell.exitCode === null) await quit();
      const zoneNow = () => ask({ zone: true });
      const zoneNotes = async (kind) => (await journal("zone")).filter((j) => j.zone === kind);
      const shown = async (visible) => until(async () => ((await windowOf("main"))?.visible === visible ? true : null), 15_000, "").catch(() => false);
      const switchNow = () => js(`${KEEP_OPEN}?.getAttribute("aria-checked") ?? null`);
      const close = async () => (await ask({ fermer: true }), shown(false));
      // Le point que l'appli pose sur son image quand quelque chose attend : rouge, opaque.
      const RED = JSON.stringify([196, 43, 28, 255]);
      await launch({ PECULE_ZONE_REELLE: "1" });
      await until(async () => (await state()).origine, 120_000, "Pécule ne revient pas");
      await waitApp();
      // Sans veilleur : la machine de l'essai n'en a pas. Ni hôte, ni réglage — fermer quitterait.
      const none = await keepOpenSetting(3_000);
      const bare = await zoneNow();
      check(bare.jouee === false && bare.barre === false && bare.posee === false && none === null && (await closingSaid()) === "", "sans veilleur d'icônes sur le bus de la session, la fenêtre n'écrit rien sur la page, et le réglage ne se propose pas", `${JSON.stringify({ zone: bare, reglage: none, dit: await closingSaid() })} — cet essai se joue sur une machine sans hôte d'icônes`);
      const host = await iconHost({ host: false });
      if (host.raison) throw new Error(`l'hôte d'icônes de l'essai : ${host.raison}`);
      try {
        // Un veilleur que nul hôte n'a rejoint — un bureau dont on a retiré la zone des icônes : rien non plus.
        // (« relever » : ce que la coque fait chaque minute, sans l'attendre.)
        await ask({ relever: true });
        await sleep(1_500);
        check((await zoneNow()).barre === false && (await closingSaid()) === "" && (await switchNow()) === null, "un veilleur sans hôte inscrit auprès de lui : rien non plus", JSON.stringify({ zone: await zoneNow(), dit: await closingSaid() }));
        // L'hôte s'inscrit : la page l'apprend à la relève suivante, sans être rechargée.
        await host.hostComesBack();
        await ask({ relever: true });
        const offered = await until(async () => ((await closingSaid()) === "quitter" && (await switchNow()) === "false" ? true : null), 10_000, "").catch(() => false);
        check(offered === true && (await zoneNow()).barre === true && host.registered().length === 0, "un hôte inscrit auprès du veilleur : à la relève suivante le réglage se propose, éteint — et rien n'est encore publié sur le bus", JSON.stringify({ dit: await closingSaid(), reglage: await switchNow(), zone: await zoneNow(), annoncees: host.registered() }));
        // Allumé : l'icône est publiée sur le bus, et s'annonce au veilleur.
        await js(`(${KEEP_OPEN}?.click(), 1)`);
        const announced = await until(() => host.registered().at(-1) ?? null, 15_000, "").catch(() => null);
        const zone = await until(async () => { const z = await zoneNow(); return z.posee ? z : null; }, 10_000, "").catch(() => zoneNow());
        const told = await until(async () => ((await closingSaid()) === "garder" ? true : null), 10_000, "").catch(() => false);
        check(announced != null && /^org\.kde\.StatusNotifierItem-\d+-\d+$/.test(announced.service) && zone.posee === true && zone.jouee === false && told === true && (await held()).fermeture === "garder", "allumé, Pécule publie son icône sur le bus de la session et l'annonce au veilleur du bureau", JSON.stringify({ announced, zone, dit: await closingSaid(), refus: host.refusals() }));
        // Ce que la page dit de « À traiter » à la fenêtre, dit ici comme elle le dit. Joué à la suite des autres
        // scénarios, le foyer de l'essai a déjà de quoi traiter : la page l'a dit en arrivant, et ne le redit que
        // si le nombre change. « Rien n'attend » est donc dit ici, une fois qu'elle a parlé — pas supposé.
        const say = (n) => js(`(window.open(${JSON.stringify("pecule-action://pastille?n=")} + ${n}), 1)`);
        // L'hôte lit les propriétés de l'icône une à une : une lecture prise pendant que l'appli change son image
        // puis sa bulle porte parfois la bulle d'après et l'image d'avant (vu une fois sur les machines de GitHub,
        // sous Wayland ; lu dans la bibliothèque : chaque propriété se lit à part). Un hôte relit à chaque signal ;
        // l'essai attend les deux ensemble — la bulle, et le point ou son absence.
        const dotOf = (r) => JSON.stringify(r?.images?.[0]?.point) === RED;
        const readWhen = (texte, dot) => until(async () => { const r = await host.read(); return r?.bulle?.texte === texte && dotOf(r) === dot ? r : null; }, 10_000, "").catch(() => host.read());
        const spoke = await until(async () => ((await said("pastille")) >= 1 ? true : null), 30_000, "").catch(() => false);
        await say(0);
        // Ce qu'un hôte en lit : son identifiant, son nom, son image, sa bulle, son menu.
        const read = await until(async () => { const r = await host.read(); return r?.menu?.length && r.menu.filter((e) => !e.filet).every((e) => e.actif) && r.bulle?.texte === "" && !dotOf(r) ? r : null; }, 30_000, "").catch(() => host.read());
        const picture = read?.images?.[0];
        check(read?.id === "pecule" && read.titre === "Pécule" && read.etat === "Active" && read.categorie === "ApplicationStatus" && read.menu_au_clic === false && read.nom_d_image === "", "un hôte y lit l'identifiant de l'appli, son nom, et qu'un clic n'y ouvre pas un menu", JSON.stringify({ ...read, menu: undefined, images: undefined }));
        check(read?.images?.length === 1 && JSON.stringify(picture.cotes) === "[48,48]" && picture.entiere === true && JSON.stringify(picture.point) !== RED, "… son image — une seule, 48 points de côté, entière —, sans point tant que rien n'attend", JSON.stringify({ images: read?.images, "la page a parlé": spoke }));
        check(read?.bulle?.titre === "Pécule" && read.bulle.texte === "", "… sa bulle, qui ne dit que son nom", JSON.stringify(read?.bulle));
        const titles = (read?.menu ?? []).filter((e) => e.visible && !e.filet).map((e) => e.titre);
        check(JSON.stringify(titles) === JSON.stringify(["Ouvrir Pécule", "Rechercher…", "Nouvelle conversation", "Tableau de bord", "Opérations", "Analyse", "Budget", "Soldes à venir", "Synchroniser les banques", "Quitter Pécule"]) && read.menu.filter((e) => !e.filet).every((e) => e.actif === true) && read.menu.some((e) => e.filet), "… et son menu : « Ouvrir Pécule », la recherche, une conversation, les cinq premiers écrans, la lecture des banques, « Quitter Pécule » — tous offerts devant Pécule", JSON.stringify(read?.menu));
        // Quelque chose attend : un point rouge sur l'image, le nombre dans la bulle — et l'hôte en est prévenu, sans
        // quoi il montrerait l'image d'avant. (Un instant d'abord : ce que l'hôte a entendu pour « rien n'attend »
        // ne doit pas passer pour ce qu'il entend ici.) L'essai lit l'icône aussitôt, sans attendre ses signaux,
        // comme le ferait un second programme du bureau : jusqu'à sa version 0.3.8, la bibliothèque de l'icône
        // (ksni) tenait pour annoncé ce que quelqu'un avait lu entre le changement et son annonce — elle changeait
        // l'image, rendait son verrou, puis comparait ce qu'elle avait servi en dernier à ce qu'elle tenait —, et
        // « NewIcon » ne partait pas : vu une fois sur les machines de GitHub, sous Wayland, puis mesuré au banc
        // sous un lecteur pressé. Signalé à son auteur le 11/12/2026, corrigé le jour même dans la 0.3.9 : lire
        // une propriété n'y touche plus à ce que l'annonce compare. Ces lectures-ci ne tombent presque jamais
        // dans l'intervalle : c'est la mesure au banc, avant et après, qui a dit que la correction tient.
        await sleep(1_000);
        const heardBefore = host.signals().length;
        const heardSince = () => host.signals().slice(heardBefore).map((s) => s.nom);
        const sevenSaid = say(7);
        const readAtOnce = Array.from({ length: 20 }, () => host.read());
        await sevenSaid;
        await Promise.all(readAtOnce);
        const heard = await until(() => (heardSince().includes("NewIcon") && heardSince().includes("NewToolTip") ? heardSince() : null), 10_000, "").catch(heardSince);
        const dotted = await readWhen("À traiter : 7", true);
        check(dotted?.bulle?.texte === "À traiter : 7" && JSON.stringify(dotted.images?.[0]?.point) === RED && JSON.stringify(dotted.images[0].haut) === JSON.stringify(picture?.haut) && heard.includes("NewIcon") && heard.includes("NewToolTip"), "quelque chose attend : l'image porte un point rouge, la bulle dit combien, et l'hôte en est prévenu", JSON.stringify({ bulle: dotted?.bulle, images: dotted?.images, avant: picture, signaux: heard }));
        await say(0);
        const plain = await readWhen("", false);
        check(plain?.bulle?.texte === "" && JSON.stringify(plain.images?.[0]?.point) === JSON.stringify(picture?.point), "plus rien n'attend : l'image d'avant, et une bulle qui ne dit que le nom", JSON.stringify({ bulle: plain?.bulle, images: plain?.images, avant: picture }));
        // L'icône est posée, son menu lu : la coque les tient elle-même sur le bus. Elle n'a chargé ni la bibliothèque
        // des indicateurs ni celle de leurs menus — que l'AppImage ne porte donc pas (`APPIMAGE_UNUSED`,
        // src/lib/desktop.ts). Lu dans « /proc » : les fichiers que son programme tient en mémoire.
        const mapped = [...new Set(readFileSync(`/proc/${shell.pid}/maps`, "utf8").split("\n").map((line) => line.split(/\s+/).slice(5).join(" ")).filter(Boolean))];
        const indicators = mapped.filter((file) => INDICATORS.test(path.basename(file)));
        check(mapped.some((file) => /libgtk-3\.so/.test(file)) && indicators.length === 0, "l'icône posée, la coque n'a chargé ni la bibliothèque des indicateurs ni celle de leurs menus : son icône est à elle, sur le bus", JSON.stringify({ lus: mapped.length, indicateurs: indicators }));
        // Hors d'une page de Pécule — l'écran du lieu, qui est à la coque — le menu de l'icône ne propose plus que ce
        // qui est à l'appli, et l'hôte le lit ainsi ; de retour devant Pécule, tout y est offert de nouveau.
        const OWN = ["Ouvrir Pécule", "Quitter Pécule"];
        const itemsWhen = async (test) => {
          const items = async () => ((await host.read())?.menu ?? []).filter((e) => !e.filet);
          return until(async () => { const m = await items(); return m.length && test(m) ? m : null; }, 20_000, "").catch(items);
        };
        await ask({ menu: "changer" });
        await until(async () => (await text().catch(() => "")).includes("Y rester"), 30_000, "l'écran du lieu ne s'ouvre pas");
        const greyed = await itemsWhen((m) => m.every((e) => e.actif === OWN.includes(e.titre)));
        check(greyed.length === 10 && greyed.every((e) => e.actif === OWN.includes(e.titre)), "hors d'une page de Pécule, l'hôte lit le menu de l'icône grisé : seuls « Ouvrir Pécule » et « Quitter Pécule » y restent offerts", JSON.stringify(greyed.map((e) => [e.titre, e.actif])));
        await press("Y rester", async () => (await windowOf("main"))?.url.startsWith(origin) && !(await text()).includes("Y rester"), "« Y rester » ne ramène pas devant Pécule");
        await waitApp();
        const back = await itemsWhen((m) => m.every((e) => e.actif));
        const kept = await until(async () => ((await closingSaid()) === "garder" ? true : null), 20_000, "").catch(() => false);
        check(back.length === 10 && back.every((e) => e.actif === true) && kept === true, "de retour devant Pécule, l'hôte y lit tout offert de nouveau", JSON.stringify({ menu: back.map((e) => [e.titre, e.actif]), dit: await closingSaid() }));
        // Fenêtre fermée, un clic sur l'icône — c'est l'hôte qui le remet à l'appli — la ramène.
        const lock = lockOf();
        check((await close()) && alive(lock.pid) && alive(lock.mysql) && alive(lock.server), "fermer la fenêtre la cache : un hôte est là pour montrer l'icône qui la ramène", JSON.stringify(await windowOf("main")));
        const clicks = (await zoneNotes("clic")).length;
        const activated = await host.activate(12, 8);
        check(activated === true && (await shown(true)) && (await zoneNotes("clic")).length === clicks + 1, "un clic sur l'icône, que l'hôte remet à l'appli, ramène la fenêtre", JSON.stringify({ activated, refus: host.refusals(), fenetre: await windowOf("main") }));
        // Son menu, tel que l'hôte le montre : un élément s'y choisit par son numéro, relu à chaque fois.
        const pick = async (title) => {
          const numero = (await host.read())?.menu?.find((e) => e.titre === title)?.numero;
          return numero == null ? false : host.choose(numero);
        };
        await close();
        check((await pick("Ouvrir Pécule")) === true && (await shown(true)), "« Ouvrir Pécule », choisi dans le menu que l'hôte montre, la ramène aussi", JSON.stringify({ refus: host.refusals(), fenetre: await windowOf("main") }));
        await js("(window.__essaiZone = 1, 1)");
        await close();
        const picked = await pick("Budget");
        const there = await until(async () => ((await windowOf("main"))?.visible === true && (await js("location.pathname")) === "/budget" ? true : null), 20_000, "la fenêtre fermée ne revient pas sur le budget").catch((e) => e);
        check(picked === true && there === true && (await js("window.__essaiZone === 1")) && (await journal("menu")).some((x) => x.menu === "zone:aller:/budget"), "fenêtre fermée, un écran choisi dans ce menu la ramène, sur cet écran, sans recharger la page", there instanceof Error ? `${there.message} — ${JSON.stringify({ picked, refus: host.refusals(), fenetre: await windowOf("main") })}` : JSON.stringify({ picked, menu: (await journal("menu")).slice(-2) }));
        // L'hôte s'en va, le veilleur reste — une zone des icônes qu'on retire du tableau de bord : la coque le lit
        // au veilleur à sa relève, et la fenêtre cachée, que plus rien ne ramènerait, revient à la seconde.
        await close();
        await host.hostLeaves();
        await ask({ relever: true });
        await sleep(1_500);
        const once = (await windowOf("main"))?.visible;
        await ask({ relever: true });
        const cameBack = await shown(true);
        check(once === false && cameBack === true && (await zoneNotes("revenue")).at(-1)?.absences === 2 && (await closingSaid()) === "", "l'hôte parti, fenêtre cachée : la coque le lit au veilleur, la fenêtre revient à la seconde relève, et la page n'en dit plus rien", JSON.stringify({ premiere: once, revenue: cameBack, notes: await zoneNotes("revenue"), dit: await closingSaid() }));
        // Le tableau de bord entier s'en va, puis revient — le veilleur rend son nom et le reprend : l'icône
        // s'annonce de nouveau d'elle-même, et la page réapprend le réglage à la relève.
        await host.hostComesBack();
        const known = host.registered().length;
        await host.leave();
        await ask({ relever: true });
        const lost = await until(async () => ((await zoneNow()).barre === false && (await closingSaid()) === "" ? true : null), 10_000, "").catch(() => false);
        await host.comeBack();
        const again = await until(() => (host.registered().length > known ? host.registered().at(-1) : null), 15_000, "").catch(() => null);
        await ask({ relever: true });
        const relearned = await until(async () => ((await closingSaid()) === "garder" ? true : null), 10_000, "").catch(() => false);
        check(lost === true && again != null && again.service === announced?.service && relearned === true && (await host.read())?.id === "pecule", "le veilleur parti puis revenu — un tableau de bord qu'on relance : l'icône s'annonce de nouveau d'elle-même, et le réglage revient", JSON.stringify({ lost, again, relearned, refus: host.refusals() }));
        // « Quitter Pécule », dans ce menu : tout s'arrête, et l'icône quitte le bus.
        const goneBefore = host.gone().length;
        const t0 = Date.now();
        const leaving = await pick("Quitter Pécule");
        const code = await Promise.race([shell.exited, sleep(100_000).then(() => "toujours là")]);
        const left = await until(() => (host.gone().length > goneBefore ? true : null), 10_000, "").catch(() => false);
        check(leaving === true && code === 0 && !alive(lock.pid) && !alive(lock.mysql) && !alive(lock.server) && left === true, `« Quitter Pécule », choisi dans ce menu, arrête tout — le serveur et la base (${((Date.now() - t0) / 1000).toFixed(1)} s) —, et l'icône quitte le bus`, JSON.stringify({ leaving, code, left, parties: host.gone() }));
        // Relancée par l'ouverture de session, le choix gardé : l'icône est publiée dès le lancement, avant toute
        // page, et la fenêtre n'est pas montrée — un clic sur l'icône la montre.
        const before = host.registered().length;
        await launch({ PECULE_ZONE_REELLE: "1" }, ["--session"]);
        await until(async () => (await state()).origine, 120_000, "Pécule ne revient pas");
        const early = await until(() => (host.registered().length > before ? host.registered().at(-1) : null), 15_000, "").catch(() => null);
        const loaded = await until(async () => ((await mainPath()) && (await js("document.readyState").catch(() => "")) === "complete" && (await closingSaid()) === "garder" ? true : null), 90_000, "").catch(() => false);
        const unseen = (await windowOf("main"))?.visible;
        check(early != null && loaded === true && unseen === false && (await zoneNotes("ouverture-discrete")).at(-1)?.hote === true, "relancée par l'ouverture de session, le choix gardé : l'icône est publiée dès le lancement, et la fenêtre n'est pas montrée", JSON.stringify({ early, loaded, unseen, notes: await zoneNotes("ouverture-discrete") }));
        check((await host.activate()) === true && (await shown(true)) && (await zoneNotes("premiere-vue")).length === 1, "… un clic sur l'icône la montre", JSON.stringify({ refus: host.refusals(), fenetre: await windowOf("main") }));
        await waitApp();
        // Éteint : l'icône quitte le bus, l'hôte n'en a plus.
        const still = await keepOpenSetting();
        const goneNow = host.gone().length;
        await js(`(${KEEP_OPEN}?.click(), 1)`);
        const off = await held((k) => k.fermeture === "quitter");
        const withdrawn = await until(() => (host.gone().length > goneNow ? true : null), 10_000, "").catch(() => false);
        check(still === "true" && off.fermeture === "quitter" && withdrawn === true && (await zoneNow()).posee === false && (await host.read()) === null, "éteint, le réglage retire l'icône du bus : l'hôte n'en a plus", JSON.stringify({ still, fermeture: off.fermeture, withdrawn, zone: await zoneNow(), parties: host.gone() }));
      } finally {
        await host.stop();
      }
      // L'hôte de l'essai parti, la suite se joue comme avant : l'icône et l'hôte sont joués.
      await quit();
    });

  // ---------- 10 bis. L'appli fermée, lancée par un document lâché sur son icône ----------
  // Sur Mac : c'est macOS qui lance l'appli et lui remet le fichier, avant sa première page. Cette page est aussi la
  // première du lancement à dire ses écrans : le menu se règle sur le foyer au moment où le dépôt lui est remis.
  if (!WINDOWS)
    await scenario("lancée par un dépôt", async () => {
      if (shell && shell.exitCode === null) await quit();
      // L'écran où l'appli se rouvrirait : il est rendu à la fin, la suite n'en saura rien.
      const kept = (await held()).ecran?.chemin ?? "/";
      const file = path.join(work, "depot-au-lancement", "note-au-lancement.txt");
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, "Une note d'essai, remise à l'appli qui se lance : rien de réel.\n");
      await launch();
      const handed = await ask({ deposer: [file] });
      const early = !(await state()).origine;
      check(handed?.fichiers === 1 && early, "un fichier remis à l'appli qui se lance, avant que Pécule soit prêt, attend sa première page", JSON.stringify({ handed, early }));
      try {
        await until(async () => (await state()).origine, 120_000, "Pécule ne revient pas");
        await waitApp();
        const lot = await lotAfter([]).catch((e) => e);
        // La coque répond : ce qu'elle demande à sa fenêtre pour remettre le dépôt n'a pas retenu sa boucle, à
        // l'instant où le menu se réglait (la 1.110.0 s'y figeait, deux fils s'attendant l'un l'autre).
        const offered = await bar().then((b) => itemOf(b, "Fichier", "Déposer un document…")?.actif ?? null, (e) => e);
        check(offered === true, "la première page dit ce qu'elle sait faire, le menu se règle sur le foyer, et la coque répond toujours", offered instanceof Error ? offered.message : String(offered));
        const given = (await journal("depot-rendu")).map((x) => x["depot-rendu"]);
        check(JSON.stringify(given) === "[1]" && JSON.stringify(lot.paths) === JSON.stringify(["note-au-lancement.txt"]) && (await journal("choix-de-fichiers")).length === 0, "… et reçoit le fichier qui l'attendait depuis le lancement : son lot s'ouvre au Coffre, sans que le choix de fichiers du système soit demandé", `rendus ${JSON.stringify(given)} · ${lot instanceof Error ? lot.message : JSON.stringify(lot)} · questions ${JSON.stringify(await journal("choix-de-fichiers"))}`);
        // Le lot de l'essai est annulé, et la fenêtre rendue à l'écran où elle se serait rouverte.
        if (lot.id) await jsAsync(`return (await fetch("/api/imports/${lot.id}", { method: "DELETE" })).status`).catch(() => null);
        await js(`(location.assign(${JSON.stringify(`${origin}${kept}`)}), 1)`);
        await until(async () => (await js("document.readyState === 'complete' && location.pathname + location.search").catch(() => null)) === kept, 30_000, "l'écran d'avant ne revient pas");
      } finally {
        // Une coque qui ne répond plus ne s'arrêterait pas à la demande : elle est arrêtée d'office — le superviseur,
        // qui la suit, arrête le serveur et la base —, et la suite se joue.
        if (shell.exitCode === null && !(await state().catch(() => null))) {
          const lock = existsSync(path.join(data, "bureau.json")) ? lockOf() : null;
          shell.kill("SIGKILL");
          await Promise.race([shell.exited, sleep(10_000)]);
          if (lock) await until(() => !alive(lock.mysql) && !alive(lock.server), 60_000, "le serveur et la base ne s'arrêtent pas").catch(() => undefined);
          console.error("  (la coque ne répondait plus : arrêtée d'office)");
        }
      }
      await quit();
      check((await held((k) => k.ecran?.chemin === kept)).ecran?.chemin === kept, "l'appli quittée, l'écran où elle se rouvrira est celui d'avant le dépôt", JSON.stringify((await held()).ecran));
    });

  // ---------- 10 bis (Linux). Ce que l'appli lance ne garde rien d'elle ----------
  // Une AppImage donne à son programme un environnement à elle — ses bibliothèques devant celles du système — et son
  // dossier courant. La fenêtre en a besoin ; ce qu'elle lance, non : le superviseur, le serveur et la base tournent
  // dans l'environnement de la personne, et ce qui s'ouvre hors de l'appli — le navigateur, le gestionnaire de
  // fichiers — aussi, depuis le dossier du compte (bureau/src-tauri/src/appimage.rs). Sur une machine à l'essai, le
  // lancement est vrai : l'essai pose, pour ce lancement seul, l'appli à qui vont les adresses du Web et les dossiers
  // — un script qui note ce qu'il reçoit. Jamais le navigateur de la machine.
  if (LINUX && (bundled || REAL_DIALOG))
    await scenario("hors de l'appli", async () => {
      if (shell && shell.exitCode === null) await quit();
      const out = path.join(work, "dehors");
      const got = path.join(out, "recu");
      const script = path.join(out, "recevoir.sh");
      mkdirSync(path.join(out, "config"), { recursive: true });
      mkdirSync(path.join(out, "partage", "applications"), { recursive: true });
      mkdirSync(got, { recursive: true });
      // Ce que l'appli de l'essai note : l'adresse reçue, son dossier courant, son environnement — écrit d'une pièce.
      writeFileSync(script, `#!/bin/sh\n{ printf '%s\\n' "$1"; pwd; env; } > "${got}/$$.partiel" && mv "${got}/$$.partiel" "${got}/$$.txt"\n`, { mode: 0o755 });
      const kinds = ["x-scheme-handler/https", "x-scheme-handler/http", "inode/directory"];
      writeFileSync(path.join(out, "partage", "applications", "pecule-essai.desktop"), `[Desktop Entry]\nType=Application\nName=Essai de Pécule\nExec=${script} %u\nNoDisplay=true\nMimeType=${kinds.join(";")};\n`);
      writeFileSync(path.join(out, "config", "mimeapps.list"), `[Default Applications]\n${kinds.map((kind) => `${kind}=pecule-essai.desktop`).join("\n")}\n`);
      // « PECULE_ESSAI_TEMOIN » : une valeur qui porte un accent et des signes hors du latin, comme le nom d'un dossier
      // ou d'un réseau peut en porter — elle doit arriver telle quelle à ce que l'appli lance.
      const given = shellEnv({ XDG_CONFIG_HOME: path.join(out, "config"), XDG_DATA_HOME: path.join(out, "partage"), PECULE_ESSAI_TEMOIN: "Léo — 12 €", ...(REAL_DIALOG ? { PECULE_DEHORS_REEL: "1" } : {}) });
      await launch(given);
      await until(async () => (await state()).origine, 120_000, "Pécule ne revient pas");
      await waitApp();
      const [text, environ] = [procText, procEnviron];
      const linked = (pid, what) => readlinkSync(`/proc/${pid}/${what}`);
      // L'AppImage est montée dans un dossier que son lanceur dit à son programme : la fenêtre y est, ou elle n'est
      // pas dans une AppImage (la coque compilée, lancée telle quelle : rien n'est alors retiré, rien à contrôler).
      const mount = environ(shell.pid).APPDIR?.replace(/\/+$/, "") || null;
      const inside = !!mount && linked(shell.pid, "exe").startsWith(`${mount}/`);
      check(inside === bundled, bundled ? "l'appli fabriquée tourne depuis son AppImage, montée" : "la coque compilée ne se croit pas dans une AppImage", JSON.stringify({ mount, exe: linked(shell.pid, "exe") }));
      // L'AppImage ne porte que ce dont l'appli se sert : ni la bibliothèque des indicateurs et ce qu'elle seule
      // demandait, que l'outil de Tauri y range et que la fabrication retire (`APPIMAGE_UNUSED`, src/lib/desktop.ts),
      // ni les descriptions d'introspection de la machine qui l'a fabriquée.
      if (inside) {
        const carried = readdirSync(path.join(mount, "usr", "lib")).filter((name) => INDICATORS.test(name));
        const described = existsSync(path.join(mount, "usr", "lib", "girepository-1.0"));
        check(carried.length === 0 && !described && existsSync(path.join(mount, "usr", "lib", "libgtk-3.so.0")), "l'AppImage ne porte ni la bibliothèque des indicateurs ni descriptions d'introspection : rien dans l'appli ne s'en sert", JSON.stringify({ indicateurs: carried, introspection: described }));
      }
      // Ce qui, dans l'environnement d'un programme, vient de l'AppImage : ce que son lanceur pose pour elle seule, et
      // tout ce qui nomme le dossier où elle est montée. Seuls des noms sont rendus, jamais une valeur :
      // l'environnement du serveur porte ses secrets.
      const OF_IMAGE = ["APPDIR", "APPIMAGE", "ARGV0", "OWD", "GTK_THEME", "GTK_PATH", "PYTHONDONTWRITEBYTECODE", "GST_REGISTRY_REUSE_PLUGIN_SCANNER"].filter((name) => !(name in given));
      const fromImage = (env) => Object.entries(env).filter(([name, value]) => OF_IMAGE.includes(name) || (mount && (value === mount || value.includes(`${mount}/`)))).map(([name]) => name);
      // Ce par quoi le lanceur d'une AppImage fait passer ses fichiers devant ceux du système : un programme lancé
      // hors d'elle le retrouve tel que l'essai l'a donné à l'appli — ou ne l'a pas, si l'essai ne l'avait pas.
      const FRONT = ["LD_LIBRARY_PATH", "XDG_DATA_DIRS", "GSETTINGS_SCHEMA_DIR", "GIO_MODULE_DIR", "GDK_PIXBUF_MODULE_FILE", "GTK_DATA_PREFIX", "GTK_EXE_PREFIX", "GTK_IM_MODULE_FILE", "GI_TYPELIB_PATH", "GST_PLUGIN_SYSTEM_PATH_1_0", "GST_PLUGIN_PATH_1_0", "GST_PLUGIN_SCANNER_1_0", "GST_PTP_HELPER_1_0", "GST_REGISTRY_1_0", "PYTHONHOME", "PYTHONPATH", "PERLLIB", "QT_PLUGIN_PATH"];
      const moved = (env, names = FRONT) => names.filter((name) => env[name] !== given[name]);
      if (inside) {
        const lock = lockOf();
        const found = Object.fromEntries([["superviseur", lock.pid], ["serveur", lock.server], ["base", lock.mysql]].map(([name, pid]) => [name, [...fromImage(environ(pid)), ...moved(environ(pid))]]));
        check(Object.values(found).every((odd) => odd.length === 0), "le superviseur, le serveur et la base tournent dans l'environnement d'avant l'AppImage : rien d'elle n'y reste, et ses bibliothèques ne passent devant celles de personne", JSON.stringify(found));
        // Sauf ce qu'un interpréteur de commandes tient lui-même à jour, et qui ne dit rien à un programme.
        const kept = moved(environ(lock.pid), Object.keys(given).filter((name) => !FRONT.includes(name) && !["PWD", "OLDPWD", "SHLVL", "_"].includes(name)));
        check(kept.length === 0, "… et le superviseur reçoit tout le reste tel quel", JSON.stringify(kept));
        const cwd = linked(shell.pid, "cwd");
        check(cwd === `${mount}/usr`, "la fenêtre, elle, garde le dossier courant que l'AppImage lui donne : son moteur y cherche ses programmes", cwd);
      }
      if (!REAL_DIALOG) {
        console.log("  (ce que la fenêtre ouvre hors d'elle n'est lancé pour de bon que sur une machine à l'essai seul : --dialogue-reel)");
      } else {
        const link = `${bankUrl}/dehors-reel`;
        await ask({ menu: "site" });
        await ask({ menu: "donnees" });
        await js(`(window.open(${JSON.stringify(link)}, "_blank", "noopener"), 1)`);
        // Un dossier de l'ordinateur arrive par son chemin : c'est ainsi que GIO remet une adresse « file:// ».
        const wanted = ["https://pecule.org/", data, link];
        const received = () => readdirSync(got).filter((file) => file.endsWith(".txt")).map((file) => readFileSync(path.join(got, file), "latin1").split("\n").map(text));
        const all = await until(() => (received().length >= wanted.length ? received() : null), 30_000, "l'appli de l'essai ne reçoit pas tout").catch(() => received());
        const sent = (await journal("ouvert")).map((x) => `${x.ouvert}${x.erreur ? ` : ${x.erreur}` : ""}`);
        const read = (address) => (address.startsWith("file://") ? fileURLToPath(address) : address).replace(/\/$/, "");
        check(JSON.stringify(all.map((lines) => read(lines[0])).sort()) === JSON.stringify(wanted.map(read).sort()) && JSON.stringify(sent.map(read).sort()) === JSON.stringify(wanted.map(read).sort()), "« Site de Pécule », « Ouvrir le dossier des données » et un lien extérieur partent pour de bon vers l'appli que le compte a choisie pour eux, chacun une fois", JSON.stringify({ recu: all.map((lines) => lines[0]), dit: sent }));
        check(!bankSeen.some((d) => d.chemin === "/dehors-reel"), "… et la fenêtre de Pécule ne demande rien elle-même à cette adresse", JSON.stringify(bankSeen.filter((d) => d.chemin === "/dehors-reel")));
        if (inside) {
          const home = given.HOME && existsSync(given.HOME) ? realpathSync(given.HOME) : "/";
          const from = all.map((lines) => lines[1]);
          check(from.length > 0 && from.every((dir) => dir === home), "ce qui est lancé hors de l'appli naît dans le dossier du compte, pas dans l'AppImage — qu'il tiendrait montée après elle", JSON.stringify({ from, home }));
          // Ce que l'appli de l'essai a reçu : l'environnement donné à Pécule, plus ce que GIO dit à ce qu'il lance.
          const added = ["GIO_LAUNCHED_DESKTOP_FILE", "GIO_LAUNCHED_DESKTOP_FILE_PID", "DESKTOP_STARTUP_ID", "PWD", "OLDPWD", "SHLVL", "_"];
          const odd = all.map((lines) => {
            const env = Object.fromEntries(lines.slice(2).filter((line) => /^[A-Za-z_][A-Za-z0-9_]*=/.test(line)).map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]));
            // Une valeur de plusieurs lignes ne se relit pas dans ce que « env » écrit : elle n'est pas comparée.
            const plain = Object.keys(given).filter((name) => !given[name].includes("\n"));
            return [...fromImage(env), ...moved(env, [...FRONT, ...plain].filter((name) => !added.includes(name))), ...Object.keys(env).filter((name) => !(name in given) && !added.includes(name))];
          });
          check(odd.length > 0 && odd.every((o) => o.length === 0), "… dans l'environnement d'avant l'AppImage : ni ses bibliothèques, ni son thème, ni ses dossiers, et rien d'autre n'y a changé", JSON.stringify(odd));
          const cwd = linked(shell.pid, "cwd");
          check(cwd === `${mount}/usr`, "… et la fenêtre est revenue dans son dossier, où son moteur cherche ses programmes", cwd);
        }
        // Une page s'ouvre encore : le moteur a retrouvé ce qu'il lance.
        await js(`(location.assign(${JSON.stringify(`${origin}/manuel`)}), 1)`);
        const shown = await until(async () => (await js("document.readyState === 'complete' && location.pathname").catch(() => null)) === "/manuel", 30_000, "le manuel ne s'affiche pas").then(() => true, (e) => e.message);
        check(shown === true, "… et une page s'y ouvre toujours", String(shown));
      }
      await quit();
    });

  // ---------- 10 ter. L'appli fermée, lancée par une tâche de sa liste de raccourcis (Windows, Linux) ----------
  // La liste reste au bouton de l'appli épinglée, fermée — comme les gestes de son icône, sous Linux : la tâche lance
  // alors le programme lui-même, et son geste attend la page de Pécule — elle se rouvre d'abord où on l'avait
  // quittée, puis fait le geste.
  if (WINDOWS || LINUX)
    await scenario("lancée par une tâche de la liste de raccourcis", async () => {
      if (shell && shell.exitCode === null) await quit();
      // L'écran où l'appli se rouvrirait : il est rendu à la fin, la suite n'en saura rien.
      const kept = (await held()).ecran?.chemin ?? "/";
      await launch({}, ["--geste", "aller:/budget"]);
      const early = await ask({ liste: true });
      await until(async () => (await state()).origine, 120_000, "Pécule ne revient pas");
      await waitApp();
      const there = await until(async () => ((await js("location.pathname").catch(() => null)) === "/budget" ? true : null), 40_000, "le budget ne s'ouvre pas").catch((e) => e);
      const played = (await journal("menu")).filter((j) => j.menu === "liste:aller:/budget").length;
      const after = await ask({ liste: true });
      check(
        early.attend === true && early.donnee === false && (await journal("liste-attend")).at(-1)?.["liste-attend"] === true && there === true && played === 1 && after.attend === false && (await journal("second-lancement")).length === 0,
        "lancée par une tâche de sa liste de raccourcis, l'appli garde le geste le temps de démarrer, puis le demande à sa page, une fois : l'écran de la tâche s'ouvre",
        JSON.stringify({ early, there: there instanceof Error ? there.message : there, played, attend: after.attend, ecran: await js("location.pathname").catch(() => null) }),
      );
      check(after.donnee === true && (after.taches ?? []).filter(Boolean).length === 8 && (await journal("liste")).length === 1, "… et sa liste est donnée une fois sa première page de Pécule arrivée", JSON.stringify({ taches: (after.taches ?? []).length, fois: (await journal("liste")).length }));
      // La fenêtre est rendue à l'écran où elle se serait rouverte.
      await js(`(location.assign(${JSON.stringify(`${origin}${kept}`)}), 1)`);
      await until(async () => (await js("document.readyState === 'complete' && location.pathname + location.search").catch(() => null)) === kept, 30_000, "l'écran d'avant ne revient pas");
      await quit();
      check((await held((k) => k.ecran?.chemin === kept)).ecran?.chemin === kept, "l'appli quittée, l'écran où elle se rouvrira est celui d'avant la tâche", JSON.stringify((await held()).ecran));
    });

  // ---------- 11. « Changer de Pécule… » depuis les réglages, puis effacer le Pécule de cet ordinateur ----------
  await scenario("changer et effacer", async () => {
    // Une place gardée que plus aucun écran ne montre — celui où vivait la fenêtre a été débranché — n'est pas
    // rendue : la fenêtre s'ouvre où le système la pose, et la place gardée attend que son écran revienne. L'appli
    // est arrêtée : le fichier se complète ici comme elle le ferait.
    const gone = [50_000, 50_000];
    // Sous Windows, la fenêtre naît aussi avec l'allure gardée — ici sombre, comme la laisse un Pécule en thème
    // sombre — : sa barre de titre n'attend pas que la page ait dit la sienne. Sous Linux, elle naît ici claire, dans
    // une session dont le thème de GTK est sombre par son nom — c'est ainsi que GNOME dit son sombre aux applis de
    // GTK 3 : elle prend le jumeau clair de ce thème, que l'essai pose pour elle.
    writeFileSync(path.join(data, "fenetre.json"), `${JSON.stringify({ ...(await held()), place: gone, ...(WINDOWS ? { allure: "sombre" } : LINUX ? { allure: "clair" } : {}) })}\n`);
    const darkDesk = LINUX ? darkNamedSession() : {};
    // Sous Windows et sous Linux, ce lancement porte un fichier, comme si l'appli, fermée, était lancée par un fichier
    // glissé sur son raccourci, ou qu'on lui fait ouvrir : il attend que Pécule ait démarré.
    const atLaunch = path.join(work, "remis-au-lancement.txt");
    if (ONE_PER_FOLDER) writeFileSync(atLaunch, "Une note d'essai, remise au lancement : rien de réel.\n");
    await launch(darkDesk, ONE_PER_FOLDER ? [atLaunch] : []);
    // Lue dès que la fenêtre répond, avant qu'une page de Pécule ait rien pu dire.
    const born = WINDOWS ? { sombre: (await windowOf("main"))?.sombre, dit: (await journal("allure")).length } : LINUX ? { gtk: await ask({ allure: true }), dit: (await journal("allure")).length } : null;
    await until(async () => (await state()).origine, 120_000, "Pécule ne revient pas");
    await waitApp();
    if (LINUX) {
      // Pécule suit ici le système : la page le dit, et la fenêtre rend à GTK le thème de la session.
      const given = await until(async () => ((await js("document.documentElement.dataset.peculeAllure ?? null").catch(() => null)) === "auto" && (await ask({ allure: true })).theme === "Adwaita-dark" ? true : null), 30_000, "").catch(() => false);
      const kept = await held((k) => k.allure === "auto");
      // L'écran suit le thème que la vue lui annonce, un instant après que GTK l'a pris : il s'attend, il ne se lit
      // pas une fois aussitôt (sur une machine lente, il était encore clair — relevé le 09/12/2026).
      const dark = await until(async () => ((await js("document.documentElement.dataset.theme ?? null").catch(() => null)) === "dark" ? true : null), 20_000, "").catch(() => false);
      check(
        born.gtk.sombre === false && born.gtk.theme === "Adwaita" && born.dit === 0 && given === true && kept.allure === "auto" && dark === true,
        "dans une session au thème sombre par son nom, la fenêtre naît avec l'allure gardée, claire ici, avant que la page ait rien dit : elle prend le jumeau clair du thème ; Pécule suivant le système, la page le dit, la fenêtre rend le thème de la session et l'écran passe au sombre",
        JSON.stringify({ born, page: await js("document.documentElement.dataset.peculeAllure ?? null").catch(() => null), gtk: await ask({ allure: true }), gardee: kept.allure ?? null, ecran: await js("document.documentElement.dataset.theme ?? null").catch(() => null) }),
      );
    }
    if (WINDOWS) {
      // Pécule suit ici le système : la page le dit, et la fenêtre rend l'allure à Windows.
      const given = await until(async () => ((await js("document.documentElement.dataset.peculeAllure ?? null").catch(() => null)) === "auto" ? true : null), 30_000, "").catch(() => false);
      const kept = await held((k) => k.allure === "auto");
      check(born.sombre === true && born.dit === 0 && given === true && kept.allure === "auto" && (await journal("allure")).at(-1)?.allure === "auto", "la fenêtre naît avec l'allure gardée, sombre ici, avant que la page ait rien dit ; Pécule suivant le système, la page le dit et la fenêtre rend l'allure à Windows", JSON.stringify({ born, page: await js("document.documentElement.dataset.peculeAllure ?? null").catch(() => null), gardee: kept.allure ?? null, journal: await journal("allure") }));
    }
    if (ONE_PER_FOLDER) {
      const lot = await lotAfter([]).catch((e) => e);
      check(
        JSON.stringify((await journal("depot")).map((x) => x.depot)) === "[1]" && JSON.stringify((await journal("depot-rendu")).map((x) => x["depot-rendu"])) === "[1]" && JSON.stringify(lot.paths) === JSON.stringify(["remis-au-lancement.txt"]) && (await journal("choix-de-fichiers")).length === 0,
        `lancée par un fichier ${LINUX ? "qu'on lui fait ouvrir" : "glissé sur son raccourci"}, l'appli le garde le temps de démarrer, puis le remet à la page : son lot s'ouvre au Coffre, sans dialogue`,
        `${JSON.stringify((await journal("depot")).map((x) => x.depot))} · ${JSON.stringify((await journal("depot-rendu")).map((x) => x["depot-rendu"]))} · ${lot instanceof Error ? lot.message : JSON.stringify(lot)} · ${JSON.stringify((await journal("depot-refuse")).concat(await journal("depot-sans-champ")).slice(-2))}`,
      );
      if (lot.id) await jsAsync(`return (await fetch("/api/imports/${lot.id}", { method: "DELETE" })).status`).catch(() => null);
    }
    {
      const now = await state();
      const main = now.fenetres.find((f) => f.label === "main");
      const coin = main?.coin;
      // Sous Wayland, la fenêtre ne dit pas sa place : c'est le bureau qui l'a posée, et elle est à l'écran s'il la
      // tient pour sa fenêtre active.
      const shown = WAYLAND ? coin == null && inView(main) : Array.isArray(coin) && (now.ecrans ?? []).some(([x, y, w, h]) => coin[0] >= x - 16 && coin[0] < x + w && coin[1] >= y - 16 && coin[1] < y + h);
      await sleep(1_200);
      const kept = (await held()).place;
      check(shown && Array.isArray(kept) && kept[0] === gone[0] && kept[1] === gone[1], WAYLAND ? "sous Wayland, une place gardée — par une session d'avant, sous X11 — n'est ni rendue ni récrite : c'est le bureau qui pose la fenêtre" : "une place gardée que plus aucun écran ne montre n'est pas rendue : la fenêtre s'ouvre à l'écran, et la place gardée n'est pas récrite", JSON.stringify({ coin, ecrans: now.ecrans, kept }));
    }
    // Sur une machine lente, l'appli qui finit de s'ouvrir sur l'accueil reprend la main sur un écran demandé trop
    // tôt : on le redemande, jamais tant que la demande d'avant peut encore aboutir.
    for (let attempt = 1; ; attempt++) {
      await js(`(location.assign(${JSON.stringify(`${origin}/reglages/appareil`)}), 1)`);
      const there = await until(async () => (await mainPath()) === "/reglages/appareil" && (await text()).includes("Où sont tes données"), 20_000, "les réglages ne montrent pas où sont les données").catch((e) => e);
      if (there === true) break;
      if (attempt >= 4) throw there;
    }
    const place = await text();
    check(place.includes("vivent sur cet ordinateur") && (await js(`!!document.querySelector('[data-lieu="ici"]')`)), "les réglages disent où sont les données, dans « Cet appareil »");
    check(place.includes("rien ne bouge tant que tu n'as pas choisi"), "les réglages disent que « Changer de Pécule… » montre d'abord ce que cela change", place.replace(/\n+/g, " | ").slice(-400));
    // L'ancienne adresse de la section y mène encore.
    await js(`(location.assign(${JSON.stringify(`${origin}/reglages/notifications#lieu`)}), 1)`);
    await waitPath((p) => p === "/reglages/appareil", "l'ancienne adresse de « Où sont tes données » n'y mène plus");
    await until(async () => (await text()).includes("Où sont tes données"), 20_000, "la section déplacée ne s'affiche pas");
    check(true, "l'ancienne adresse de la section mène au nouveau groupe");
    await capture("lieu");
    // « Changer de Pécule… » : l'écran du lieu s'ouvre, sans fenêtre de question — et rien ne s'arrête.
    const place_ = async () => (await state()).statut.choix ?? null;
    const drawn = () => js(`({ ici: document.getElementById("lieu-ici").dataset.etat, ligne: document.getElementById("lieu-ligne").dataset.etat, legende: document.getElementById("legende").textContent })`);
    const point = (id, type) => js(`(document.getElementById(${JSON.stringify("__ID__")}).dispatchEvent(new Event(${JSON.stringify("__TYPE__")})), 1)`.replace("__ID__", id).replace("__TYPE__", type));
    const asking = (await journal("dialogue")).length;
    await press("Changer de Pécule…", async () => (await place_())?.courant === "ici" && (await text()).includes("Y rester"), "l'écran du lieu ne s'ouvre pas");
    const where = await text();
    check(where.includes("Où veux-tu ouvrir Pécule ?") && where.includes("En ce moment") && where.includes("Effacer ce Pécule…") && (await journal("dialogue")).length === asking, "« Changer de Pécule… » ouvre l'écran du lieu, qui dit lequel est ouvert en ce moment — sans fenêtre de question", where.replace(/\n+/g, " | ").slice(0, 300));
    check(alive(lockOf().mysql) && (await held((k) => k.lieu === "local")).lieu === "local", "rien ne s'arrête ni ne s'oublie tant qu'un autre Pécule n'est pas choisi");
    // Sur cet écran, qui est à la coque, la barre des menus ne propose rien de ce qui parle à une page de Pécule.
    const offered = async () => {
      const b = await bar();
      return [...screensOf(b), ...PAGE_BOUND.map(([m, t]) => itemOf(b, m, t))].map((e) => e?.actif);
    };
    {
      const off = await until(async () => ((await offered()).every((a) => a === false) ? true : null), 15_000, "les écrans de Pécule restent offerts").catch((e) => e);
      const b = await bar();
      check(off === true && itemOf(b, "Aller", "Page précédente")?.actif === true && itemOf(b, APP_MENU, "Changer de Pécule…")?.actif === true, "hors d'une page de Pécule, la barre des menus grise ses écrans et ses gestes ; ce qui est à l'appli reste offert", off instanceof Error ? `${off.message} — ${JSON.stringify(await offered())}` : "");
      if (!WINDOWS) check(itemOf(b, "Fichier", "Nouvelle opération…")?.actif === false && itemOf(b, "Fichier", "Fermer la fenêtre")?.actif === true, "… « Nouvelle opération… » aussi, que ce foyer avait ; « Fermer la fenêtre » reste", JSON.stringify(menuOf(b, "Fichier")?.elements.map((e) => [e.titre, e.actif])));
      if (MAC) {
        // Le menu du Dock suit la même règle : rien ne s'y choisit qui parlerait à une page de Pécule.
        const dock = await ask({ "menu-dock": true });
        const refused = await ask({ "menu-dock": 0 });
        check((dock.elements ?? []).length > 0 && (dock.elements ?? []).filter((e) => !e.filet).every((e) => e.actif === false) && refused?.ok !== true, "… et le menu du Dock est grisé en entier : un élément grisé ne se choisit pas", JSON.stringify([dock.elements?.map((e) => [e.titre, e.actif]), refused]));
      }
    }
    if (WINDOWS) {
      // Le raccourci d'un élément grisé ne joue pas, comme d'un clic — la coque prend la touche, et n'en fait rien.
      const n = (await journal("menu")).length;
      const struck = await ask({ frappe: ["Aller", "Opérations"], reelle: REAL_KEYS });
      await sleep(1_000);
      check(struck.ok === true && (await journal("menu")).length === n && (await place_())?.courant === "ici", "le raccourci d'un écran grisé ne joue pas : l'écran du lieu reste", JSON.stringify(struck));
    }
    const now = await drawn();
    check(now.ici === "actuel" && now.ligne === "repos" && now.legende.includes("l'appli ouvre le Pécule de cet ordinateur"), "le schéma montre où l'appli est reliée en ce moment", JSON.stringify(now));
    // On désigne l'autre lieu : le schéma montre ce que ce serait, et dit ce que devient le Pécule d'ici.
    await point("carte-ligne", "mouseenter");
    const then = await drawn();
    check(then.ici === "pause" && then.ligne === "projet" && then.legende.includes("se met en pause") && then.legende.includes("intact"), "désigner « en ligne » montre ce que ce serait : l'appli reliée au serveur, le Pécule d'ici en pause, intact", JSON.stringify(then));
    await capture("changer-vers-en-ligne");
    await point("carte-ligne", "mouseleave");
    check((await drawn()).ici === "actuel", "le schéma revient à l'état du moment");
    await capture("changer");
    // « Y rester » : la fenêtre retourne où elle était, le Pécule n'a pas bougé.
    await press("Y rester", async () => (await mainPath()) === "/reglages/appareil", "« Y rester » ne ramène pas à l'écran d'où l'on venait");
    await waitApp();
    const still = await until(() => jsAsync(`return (await fetch("/api/auth/me")).json()`, "main", 8_000), 30_000, "la page ne répond pas");
    check(still.user?.name === "Alex" && alive(lockOf().mysql), "« Y rester » ramène à l'écran d'où l'on venait : même Pécule, même session", JSON.stringify(still).slice(0, 120));
    {
      const on = await until(async () => ((await offered()).every((a) => a === true) ? true : null), 15_000, "les écrans de Pécule restent grisés").catch((e) => e);
      check(on === true, "… et la barre des menus propose de nouveau ses écrans", on instanceof Error ? `${on.message} — ${JSON.stringify(await offered())}` : "");
    }
    // De nouveau sur l'écran du lieu, pour effacer le Pécule de l'ordinateur.
    await until(async () => (await text()).includes("Changer de Pécule…"), 20_000, "les réglages ne reviennent pas");
    await press("Changer de Pécule…", async () => (await place_())?.courant === "ici" && (await text()).includes("Effacer ce Pécule…"), "l'écran du lieu ne se rouvre pas");
    // « Effacer ce Pécule… » : rien ne part sans la question, qui dit ce qui part.
    await ask({ dialogues: false });
    await press("Effacer ce Pécule…", async () => (await journal("dialogue")).some((x) => x.titre === "Effacer le Pécule de cet ordinateur"), "l'effacement ne pose pas sa question");
    const said = (await journal("dialogue")).find((x) => x.titre === "Effacer le Pécule de cet ordinateur");
    // Chaque système nomme sa corbeille ; celle de Linux, que les bureaux partagent, n'a pas de nom à elle.
    check(said.dialogue.includes(WINDOWS ? "part à la corbeille de Windows" : LINUX ? "part à la corbeille, avec" : "part à la corbeille du Mac") && !(LINUX && /Windows|Mac/.test(said.dialogue)) && said.dialogue.includes("sauvegardes") && said.dialogue.includes("tu peux encore le reprendre") && existsSync(path.join(data, "reglages", "pecule.env")) && alive(lockOf().mysql), "la question dit ce qui part et jusqu'à quand il peut être repris, et un refus ne touche à rien", said.dialogue.slice(0, 300));
    await ask({ dialogues: true });
    await press("Effacer ce Pécule…", async () => (await text()).includes("est dans la corbeille"), "le Pécule de l'ordinateur ne part pas à la corbeille");
    const left = readdirSync(data).filter((n) => n !== ".DS_Store").sort();
    const bin = path.join(work, "corbeille");
    const thrown = existsSync(bin) ? readdirSync(bin) : [];
    const erased = thrown.length === 1 ? path.join(bin, thrown[0]) : "";
    // Sous Windows et sous Linux, la fenêtre y tient aussi son verrou et son annonce, tant qu'elle est ouverte.
    const hers = ONE_PER_FOLDER ? ["fenetre.json", "instance.json", "instance.verrou", "journaux"] : ["fenetre.json", "journaux"];
    check(JSON.stringify(left) === JSON.stringify(hers) && JSON.stringify(readdirSync(path.join(data, "journaux"))) === JSON.stringify(["coque.log"]), "le dossier des données ne garde que ce qui est à la fenêtre", JSON.stringify(left));
    check(/^Pécule effacé le \d{4}-\d{2}-\d{2} \d{2}h\d{2}$/.test(thrown[0] ?? "") && existsSync(path.join(erased, "reglages", "pecule.env")) && existsSync(path.join(erased, "base")) && existsSync(path.join(erased, "journaux", "serveur.log")), "le Pécule de l'ordinateur part entier, dans un dossier à son nom", JSON.stringify(thrown));
    const kept = await held((k) => k.zoom === 0.75 && !("lieu" in k));
    check(kept.zoom === 0.75 && /^[0-9a-f]{32}$/.test(kept.appareil ?? "") && !("lieu" in kept) && !("ecran" in kept), "la fenêtre garde sa taille d'affichage et son identifiant, pas le lieu ni l'écran où rouvrir ce Pécule", JSON.stringify(kept));
    const after = await text();
    check(after.includes("Créer mon Pécule ici") && !after.includes("Effacer ce Pécule…"), "l'écran dit ce qui s'est passé, et propose de créer un Pécule ici", after.replace(/\n+/g, " | ").slice(0, 300));
    await capture("efface");
    // Un Pécule neuf se crée dans le même dossier, et la fenêtre a oublié la session de l'ancien.
    // Le geste est refait tant que la question est encore à l'écran : un bouton peut être là avant d'être prêt.
    await until(async () => !(await state()).statut.choix || ((await click("Créer mon Pécule ici")), false), 60_000, "« Créer mon Pécule ici » ne se touche pas");
    // Ses réglages sont neufs : son port peut l'être aussi.
    origin = new URL(await until(async () => (await state()).origine, 180_000, "un Pécule neuf ne se crée pas après l'effacement")).origin;
    await waitApp();
    const fresh = await until(() => jsAsync(`return (await fetch("/api/auth/me")).json()`, "main", 8_000), 60_000, "la page ne répond pas");
    check(!fresh.user && existsSync(path.join(data, "reglages", "pecule.env")), "un Pécule neuf démarre, sans membre ni session de l'ancien", JSON.stringify(fresh).slice(0, 160));
    // La base tuée pendant que Pécule tourne. L'écran dit qu'il s'est arrêté — pas qu'il n'a pas pu démarrer —, ce
    // qui est arrivé en une phrase, et garde les lignes du journal de la base repliées sous « Détail technique ».
    process.kill(lockOf().mysql, "SIGKILL");
    const fallen = await until(async () => ((await state()).statut.erreur ? (await state()).statut : null), 60_000, "une base tuée en service n'est pas dite");
    await waitText("Réessayer");
    await capture("base-arretee");
    let fallenScreen = await text();
    check(
      fallen.titre === "Pécule s'est arrêté" && fallenScreen.includes("Pécule s'est arrêté") && !fallenScreen.includes("n'a pas pu démarrer") && (await journal("erreur")).at(-1)?.erreur === "arret",
      "une base tuée en service : l'écran dit que Pécule s'est arrêté, pas qu'il n'a pas pu démarrer",
      JSON.stringify({ titre: fallen.titre, ecran: fallenScreen.replace(/\n+/g, " | ").slice(0, 160) }),
    );
    const logLine = String(fallen.technique ?? "").split("\n").map((line) => line.trim()).find((line) => line.length > 12) ?? "";
    check(
      /^La base s'est arrêtée/.test(fallen.detail ?? "") && !String(fallen.detail).includes(logLine || "\u0000") && !!logLine && fallenScreen.includes("Détail technique") && !fallenScreen.includes(logLine),
      "… ce qui est arrivé tient en une phrase, et les lignes du journal sont repliées sous « Détail technique »",
      JSON.stringify({ detail: fallen.detail, technique: String(fallen.technique ?? "").slice(0, 120), ecran: fallenScreen.replace(/\n+/g, " | ").slice(0, 200) }),
    );
    await js(`document.querySelector("#technique summary").click()`);
    fallenScreen = await until(async () => ((await text()).includes(logLine) ? text() : null), 5_000, "« Détail technique » ne se déplie pas").catch(() => "");
    const fits = await js(`(() => { const j = document.getElementById("journal").getBoundingClientRect(); return j.width > 0 && j.left >= 0 && j.right <= document.documentElement.clientWidth + 1; })()`);
    check(fallenScreen.includes(logLine) && fits === true, "… dépliées, elles se lisent sans sortir de la fenêtre", fallenScreen.replace(/\n+/g, " | ").slice(0, 200));
    // « Réessayer » : la base repart (elle se répare d'elle-même), Pécule revient.
    await click("Réessayer");
    origin = new URL(await until(async () => (await state()).origine, 180_000, "« Réessayer » ne relance pas Pécule après une base tuée")).origin;
    await waitApp();
    check(!(await state()).statut.erreur && !(await state()).statut.technique, "… « Réessayer » relance Pécule, et l'écran d'erreur ne laisse rien derrière lui", JSON.stringify((await state()).statut).slice(0, 160));
    await quit();
  });

  // ---------- 12. « Réessayer », touché pendant que le superviseur s'en va ----------
  // Le superviseur dit son erreur, puis arrête encore le serveur et la base avant de rendre la main : tant qu'il est
  // là, la coque ne lance rien. Un faux superviseur le joue à coup sûr — il dit une erreur et met six secondes à s'en
  // aller, la première fois — : le bouton touché à cet instant ne reste pas sans effet, la relance attend sa fin.
  await scenario("réessayer sans attendre", async () => {
    const fake = path.join(work, "faux-pecule");
    const tally = path.join(work, "faux-lancements");
    mkdirSync(path.join(fake, "scripts"), { recursive: true });
    writeFileSync(tally, "");
    writeFileSync(
      path.join(fake, "scripts", "bureau.mjs"),
      [
        `import { appendFileSync, readFileSync } from "node:fs";`,
        `appendFileSync(process.env.PECULE_ESSAI_LANCEMENTS, "x");`,
        `const first = readFileSync(process.env.PECULE_ESSAI_LANCEMENTS, "utf8").length === 1;`,
        `// La coque arrête son superviseur en fermant son entrée.`,
        `process.stdin.on("end", () => process.exit(0)).resume();`,
        `const said = JSON.stringify({ etat: "erreur", message: first ? "Essai : le superviseur finit de s'arrêter." : "Essai : relancé, une fois." });`,
        `process.stdout.write(said + "\\n", () => setTimeout(() => process.exit(1), first ? 6000 : 0));`,
        "",
      ].join("\n"),
    );
    const launches = () => readFileSync(tally, "utf8").length;
    await launch({ PECULE_COQUE_PECULE: fake, PECULE_ESSAI_LANCEMENTS: tally });
    await until(async () => ((await state()).statut.erreur ? true : null), 30_000, "l'erreur du superviseur n'est pas dite");
    await waitText("Réessayer");
    const t0 = Date.now();
    await click("Réessayer");
    const deferred = await until(async () => ((await journal("relance")).some((j) => j.relance === "attendue") && !(await state()).statut.erreur ? true : null), 4_000, "la relance n'est pas retenue").catch((e) => e);
    const waiting = await text();
    check(
      deferred === true && launches() === 1 && waiting.includes("Pécule démarre") && !waiting.includes("Réessayer"),
      "touché pendant que le superviseur s'en va, « Réessayer » ne reste pas sans effet : l'écran dit que Pécule démarre, et rien n'est lancé à côté de lui",
      JSON.stringify({ retenue: String(deferred), lancements: launches(), ecran: waiting.replace(/\n+/g, " | ").slice(0, 160) }),
    );
    // Le geste refait pendant l'attente — l'écran n'a plus le bouton : c'est son adresse — ne lance rien de plus.
    await js(`(location.href = "pecule-action://reessayer", 1)`);
    await sleep(500);
    check(launches() === 1, "… refait pendant l'attente, le geste ne lance pas un second superviseur", String(launches()));
    const relaunched = await until(() => (launches() === 2 ? true : null), 30_000, "la relance ne part pas quand le superviseur a rendu la main").catch((e) => e);
    const waited = Date.now() - t0;
    const told = await until(async () => {
      const said = (await state()).statut;
      return said.erreur && String(said.detail).includes("relancé") ? true : null;
    }, 10_000, "l'écran ne dit pas ce que la relance a donné").catch((e) => e);
    await sleep(800);
    check(
      relaunched === true && waited >= 2_000 && told === true && launches() === 2,
      `… et la relance part quand il a rendu la main (${(waited / 1000).toFixed(1)} s après le geste), une seule fois : l'écran dit ce qu'elle a donné`,
      JSON.stringify({ partie: String(relaunched), attente: waited, dite: String(told), lancements: launches() }),
    );
    await quit();
  });

  // ---------- 13. Un démarrage qui échoue se dit à l'écran ----------
  await scenario("échec au démarrage", async () => {
    if (bundled) return void console.log("  (sauté : l'appli livrée porte son MySQL)");
    await launch({ PECULE_COQUE_MYSQL: path.join(work, "pas-de-mysql") });
    const failed = await until(async () => ((await state()).statut.erreur ? (await state()).statut : null), 30_000, "l'échec n'est pas dit");
    await waitText("Réessayer");
    await capture("echec");
    const shown = await text();
    check(failed.detail.includes("MySQL est introuvable") && shown.includes("MySQL est introuvable") && shown.includes("Ouvrir les journaux"), "l'écran de démarrage dit ce qui manque, avec « Réessayer » et « Ouvrir les journaux »", shown.replace(/\n+/g, " | ").slice(0, 200));
    await click("Ouvrir les journaux");
    await until(async () => (await journal("dossier")).length > 0, 5_000, "« Ouvrir les journaux » ne fait rien");
    check(true, "« Ouvrir les journaux » ouvre le dossier des journaux");
    await quit();
    if (WINDOWS) {
      // Lancée par l'ouverture de session, l'appli qu'on garde ouverte ne montre pas sa fenêtre — sauf si Pécule ne
      // démarre pas : personne n'irait chercher son erreur derrière une icône près de l'horloge.
      writeFileSync(path.join(data, "fenetre.json"), `${JSON.stringify({ ...(await held()), fermeture: "garder" })}\n`);
      await launch({ PECULE_COQUE_MYSQL: path.join(work, "pas-de-mysql") }, ["--session"]);
      await until(async () => ((await state()).statut.erreur ? true : null), 30_000, "l'échec n'est pas dit, lancée par l'ouverture de session");
      const seen = await until(async () => ((await windowOf("main"))?.visible ? true : null), 10_000, "").catch(() => false);
      const notes = (await journal("zone")).map((j) => j.zone);
      if (notes.includes("ouverture-discrete")) check(seen === true && notes.includes("erreur-montree"), "ouverte sans montrer sa fenêtre par l'ouverture de session, l'appli qui ne démarre pas la montre : son erreur ne reste pas derrière une icône", JSON.stringify({ fenetre: await windowOf("main"), notes }));
      else check(seen === true, "lancée par l'ouverture de session sur un bureau sans barre des tâches, l'appli qui ne démarre pas montre sa fenêtre d'emblée", JSON.stringify({ fenetre: await windowOf("main"), notes }));
      await quit();
    }
  });

  // ---------- 13 bis. Le même échec, sur un ordinateur qui ne parle pas français ----------
  // Le superviseur écrit en français et donne le nom de ses textes ; c'est la fenêtre qui les dit dans la langue du
  // système. Joué sur l'appli livrée aussi : elle porte les deux, et son superviseur doit trouver ses textes.
  await scenario("échec dans une autre langue", async () => {
    const words = JSON.parse(readFileSync(path.join(root, "bureau", "src-tauri", "textes.json"), "utf8"));
    const nowhere = path.join(work, "pas-de-mysql");
    const program = path.join(nowhere, "bin", WINDOWS ? "mysqld.exe" : "mysqld");
    await launch({ PECULE_COQUE_LANGUE: "de", PECULE_COQUE_MYSQL: nowhere });
    const failed = await until(async () => ((await state()).statut.erreur ? (await state()).statut : null), 30_000, "l'échec n'est pas dit");
    await waitText(words.de.retry);
    await capture("echec-allemand");
    const shown = await text();
    const wanted = `${words.de.stopMysqlMissing.replace("{programme}", program)}\n→ ${words.de.fixMysqlMissing}`;
    check(failed.detail === wanted && shown.includes(words.de.stopMysqlMissing.split("{")[0].trim()) && shown.includes(words.de.fixMysqlMissing), "sur un ordinateur en allemand, l'écran d'erreur dit en allemand ce qui est arrivé et quoi faire", JSON.stringify({ detail: failed.detail, ecran: shown.replace(/\n+/g, " | ").slice(0, 240) }));
    const french = [words.fr.stopMysqlMissing.split("(")[0].trim(), words.fr.fixMysqlMissing.split(":")[0].trim(), words.fr.retry];
    check(french.every((f) => !shown.includes(f)), "… et plus rien n'y reste en français", shown.replace(/\n+/g, " | ").slice(0, 240));
    await quit();
    // « Mot de passe oublié… » : un lien refusé se dit dans la même langue. Un faux superviseur répond comme le vrai
    // (parcours.mjs contrôle ce que celui-ci répond), sans qu'il faille un foyer.
    const fake = path.join(work, "faux-pecule-lien");
    mkdirSync(path.join(fake, "scripts"), { recursive: true });
    writeFileSync(
      path.join(fake, "scripts", "bureau.mjs"),
      [
        `import { createInterface } from "node:readline";`,
        `const lines = createInterface({ input: process.stdin });`,
        `lines.on("line", (line) => {`,
        `  const ask = JSON.parse(line);`,
        `  if (ask.commande === "arreter") process.exit(0);`,
        `  if (ask.commande === "lien") console.log(JSON.stringify({ etat: "reponse", id: ask.id, erreur: "Aucun membre ne s'appelle « Zoé ».", dit: { id: "linkUnknownMember", vars: { nom: ask.membre } } }));`,
        `});`,
        `lines.once("close", () => process.exit(0));`,
        `console.log(JSON.stringify({ etat: "demarrage", etape: "base" }));`,
        "",
      ].join("\n"),
    );
    await launch({ PECULE_COQUE_LANGUE: "de", PECULE_COQUE_PECULE: fake });
    const refusal = words.de.linkUnknownMember.replace("{nom}", "Zoé");
    await until(async () => (await ask({ menu: "membre:Zoé" }), (await journal("dialogue")).length > 0), 15_000, "le refus du lien n'est pas dit").catch(() => undefined);
    const told = (await journal("dialogue")).map((j) => j.dialogue);
    check(told.length > 0 && told.at(-1) === refusal && (await journal("oubli")).at(-1)?.detail === "Aucun membre ne s'appelle « Zoé ».", "… « Mot de passe oublié… » refuse en allemand, et le journal garde la phrase française", JSON.stringify({ told, journal: await journal("oubli") }));
    await quit();
  });

  // ---------- 14. Quitter sitôt ouverte ----------
  // Seulement quand il est demandé (« --seulement ouverture,quitter ») : là où les autres scénarios ne sont pas encore
  // joués, il dit que quitter l'appli arrête tout ce qu'elle a lancé. La recette entière le contrôle au scénario 10.
  if (only)
    await scenario("quitter", async () => {
      const lock = lockOf();
      check(alive(lock.pid) && alive(lock.mysql) && alive(lock.server), "le superviseur, la base et le serveur tournent");
      const t0 = Date.now();
      await quit();
      const gone = await until(() => !alive(lock.pid) && !alive(lock.mysql) && !alive(lock.server), 20_000, "tout n'est pas arrêté").catch(() => false);
      check(gone && !existsSync(path.join(data, "bureau.json")), `quitter arrête le serveur et la base (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
      check(shell.exitCode === 0, "l'appli s'en va d'elle-même", String(shell.exitCode));
    });
} catch (e) {
  failures++;
  console.error(`✗ ${e instanceof Error ? e.message : e}`);
} finally {
  if (shell && shell.exitCode === null) await quit();
  if (shell && shell.exitCode === null) shell.kill("SIGKILL");
  // L'appli de l'essai ne reste pas, pour le système, celle qui répond au schéma d'adresse de Pécule.
  forgetApp(path.resolve(asked));
  bank.close();
  mic?.stop?.();
  if (argv.includes("--garder")) console.log(`\nDossier gardé : ${work}`);
  else rmSync(work, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}
if (pending) console.log(`\n${pending} point(s) laissé(s) de côté — un contrôle, ou un scénario entier : l'appli pour Linux ne les sait pas encore, ou l'essai ne sait pas les jouer sur ce bureau ; ils ne sont pas essayés.`);
console.log(failures ? `\n${failures} contrôle(s) en échec` : pending ? "\nCe qui est joué est bon." : "\nTout est bon.");
process.exit(failures ? 1 : 0);
