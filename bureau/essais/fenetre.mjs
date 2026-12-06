#!/usr/bin/env node
// La recette de l'appli de bureau, jouée dans sa vraie fenêtre (la WKWebView du Mac, WebView2 sous Windows) et sans
// personne devant l'écran.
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
// --ouverture-reelle (machine jetable seulement : l'appli fabriquée s'inscrit pour de bon à l'ouverture de session, puis s'en retire),
// --panneau-reel (machine jetable seulement : le choix de fichiers du système s'ouvre pour de bon, la coque le referme),
// --seulement <nom>[,<nom>…] (ces scénarios seulement : presque tous demandent « ouverture » et « premier usage »).
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { again, forgetApp, keptWhen, reach, socketOpen, SPY, SPY_READ } from "./lib/coque.mjs";
import { WINDOWS } from "./lib/systeme.mjs";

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
const bundled = asked.endsWith(".app");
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
/**
 * « --ouverture-reelle » : l'appli s'inscrit pour de bon à l'ouverture de session auprès du système, puis s'en retire.
 * Seulement sur une machine jetable, et pour l'appli fabriquée : c'est son paquet que le système inscrit. Sans cela,
 * la coque en recette joue le registre du système et n'y touche pas.
 */
const REAL_LOGIN = argv.includes("--ouverture-reelle") && bundled && !WINDOWS;
/**
 * « --panneau-reel » : une question de la page va pour de bon jusqu'au panneau de choix de fichiers du système, que
 * la coque referme elle-même. Seulement sur une machine jetable : ailleurs, il s'ouvrirait sur l'écran de quelqu'un.
 * Sans cela, la coque en recette note la question et n'ouvre rien.
 */
const REAL_PANEL = argv.includes("--panneau-reel") && !WINDOWS;
if (shots) mkdirSync(shots, { recursive: true });

let failures = 0;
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

let shell = null;
/** Lance la coque ; `env` : ce qui change pour ce lancement (un MySQL introuvable, par exemple). */
/** Ce que la coque reçoit de l'essai par son environnement : la langue, et où sont Node, MySQL et Pécule. */
function shellEnv(env = {}) {
  const node = prepared ? path.join(prepared, "node", process.platform === "win32" ? "node.exe" : path.join("bin", "node")) : process.execPath;
  const dev = bundled ? {} : { PECULE_COQUE_NODE: node, PECULE_COQUE_MYSQL: path.resolve(mysql), PECULE_COQUE_PECULE: prepared ? path.join(prepared, "pecule") : root };
  // Les mots de la coque suivent la langue du système : la recette les lit en français, où qu'elle soit jouée.
  return { ...process.env, PECULE_COQUE_LANGUE: "fr", ...(REAL_LOGIN ? { PECULE_OUVERTURE_REELLE: "1" } : {}), ...(REAL_PANEL ? { PECULE_PANNEAU_REEL: "1" } : {}), ...dev, ...env };
}
async function launch(env = {}) {
  // Une coque restée d'un scénario qui a échoué laisse la place.
  if (shell && shell.exitCode === null) await quit();
  rmSync(socket, { force: true });
  shell = spawn(binary, ["--recette", socket, "--donnees", data], { env: shellEnv(env), stdio: "ignore" });
  shell.exited = new Promise((resolve) => shell.once("exit", (code) => resolve(code)));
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
const windowOf = async (label) => (await state()).fenetres.find((f) => f.label === label);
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
/** La fenêtre principale est sur Pécule, page chargée : avant cela, ce qu'on y lance part avec l'écran de démarrage. */
const waitApp = () =>
  until(async () => (await windowOf("main"))?.url.startsWith(origin) && (await js("document.readyState === 'complete' && location.origin")) === origin, 120_000, "la fenêtre ne revient pas sur Pécule");
const journal = async (kind) => (await state()).journal.filter((j) => kind in j);
// La barre des menus du Mac, telle que macOS la tient (la recette la lit dans `NSApplication.mainMenu`).
const bar = () => ask({ barre: true });
const menuOf = (b, title) => b.menus.find((m) => m.titre === title);
const itemOf = (b, menu, title) => menuOf(b, menu)?.elements.find((e) => e.titre === title);
/** Un raccourci, sous ces modificateurs. Son signe dépend du clavier de la machine : seul compte qu'il y en ait un. */
const keyed = (e, signs = "⌘") => !!e && e.touche.startsWith(signs) && [...e.touche].length === [...signs].length + 1;
/**
 * Ce qui ne vaut que devant une page de Pécule, hors des écrans de « Aller » : grisé hors d'elle. Les gestes de
 * « Fichier » sont ceux que la page nomme à la fenêtre ; « Nouvelle opération… », que le foyer n'a pas toujours,
 * a ses contrôles à part (`fileMenu`).
 */
const PAGE_BOUND = [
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
 * La barre des menus du Mac : ce qu'elle porte, ce que ses éléments demandent à l'écran, ses raccourcis frappés au
 * clavier, et ce qui s'y grise. La fenêtre est sur Pécule, session ouverte ; elle y revient, sur l'accueil.
 */
async function menuBar() {
  // La barre des menus du Mac : ce qu'elle porte. Le signe d'un raccourci dépend du clavier de la machine (macOS
  // écrit « ⌘& » pour « ⌘1 » sur un clavier français) : seul compte qu'il y en ait un.
  // La page nomme à la fenêtre les gestes qu'elle sait faire, en montant sa coquille : jusque-là, « Fichier » les grise.
  const b = await until(async () => {
    const seen = await bar();
    return itemOf(seen, "Fichier", "Nouvelle conversation")?.actif ? seen : null;
  }, 30_000, "la page ne nomme pas ses gestes à la fenêtre").catch(() => bar());
  check(JSON.stringify(b.menus.map((m) => m.titre)) === JSON.stringify(["Pécule", "Fichier", "Édition", "Présentation", "Aller", "Fenêtre", "Aide"]), "la barre des menus porte sept menus, rangés comme macOS range les siens", JSON.stringify(b.menus?.map((m) => m.titre) ?? b));
  // « Fichier » : ce qui crée, la lecture des banques, l'impression, puis la fenêtre qu'on ferme — à la suite de
  // laquelle macOS ajoute de lui-même de quoi les fermer toutes.
  const file = (menuOf(b, "Fichier")?.elements ?? []).map((e) => (e.filet ? "—" : e.titre));
  check(JSON.stringify(file.slice(0, 9)) === JSON.stringify(["Nouvelle opération…", "Nouvelle conversation", "Déposer un document…", "—", "Synchroniser les banques", "—", "Imprimer…", "—", "Fermer la fenêtre"]) && keyed(itemOf(b, "Fichier", "Nouvelle opération…")) && keyed(itemOf(b, "Fichier", "Fermer la fenêtre")), "« Fichier » porte une opération, une conversation, un document à déposer, la lecture des banques, l'impression, puis « Fermer la fenêtre »", JSON.stringify((menuOf(b, "Fichier")?.elements ?? []).map((e) => (e.filet ? "—" : [e.titre, e.touche]))));
  check(!menuOf(b, "Fenêtre")?.elements.some((e) => e.titre === "Fermer la fenêtre"), "… qui n'est plus dans « Fenêtre »", JSON.stringify(menuOf(b, "Fenêtre")?.elements.map((e) => e.titre)));
  check(b.aide === "Aide" && b.fenetres === "Fenêtre" && b.services === true, "macOS reconnaît les menus « Aide » et « Fenêtre » — il y pose sa recherche et la liste des fenêtres — et celui des services", JSON.stringify({ aide: b.aide, fenetres: b.fenetres, services: b.services }));
  const go = menuOf(b, "Aller")?.elements.filter((e) => !e.filet) ?? [];
  const keys = go.map((e) => e.touche).filter(Boolean);
  check(go.length === 18 && go[0].titre === "Page précédente" && go[2].titre === "Tableau de bord" && go.at(-1).titre === "Échéancier" && keys.length === 11 && go.every((e) => !e.touche || keyed(e)) && new Set(keys).size === 11, "« Aller » porte les deux sens de l'historique puis les seize écrans de Pécule, dans l'ordre de son menu, neuf avec leur raccourci", JSON.stringify(go.map((e) => [e.titre, e.touche])));
  check(menuOf(b, "Aller")?.elements.filter((e) => e.filet).length === 5, "… un filet sépare l'historique et chaque famille d'écrans");
  check(go.every((e) => e.actif) && PAGE_BOUND.every(([m, t, k]) => itemOf(b, m, t)?.actif === true && (k ? keyed(itemOf(b, m, t), k) : itemOf(b, m, t)?.touche === "")), "devant Pécule, ses écrans et ses gestes sont offerts, chacun avec son raccourci", JSON.stringify([go.filter((e) => !e.actif).map((e) => e.titre), PAGE_BOUND.map(([m, t]) => [t, itemOf(b, m, t)?.actif, itemOf(b, m, t)?.touche])]));
  check(menuOf(b, "Fenêtre")?.elements.some((e) => e.titre.startsWith("Pécule")) && itemOf(b, "Pécule", "Services")?.sous_menu === true, "macOS range la fenêtre de Pécule dans « Fenêtre », et le menu de l'appli porte les services du Mac", JSON.stringify(menuOf(b, "Fenêtre")?.elements.map((e) => e.titre)));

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
  check(await marked(), "Pécule → « Réglages… » ouvre les réglages ; « Page précédente » et « Page suivante » suivent l'historique de ces écrans");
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
  check(true, "Présentation → « Masquer ou afficher les montants » et « Replier le menu » font le geste, puis le défont");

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
  check(true, `Présentation → « Assistant » l'ouvre (${opened}), puis le referme`);
  await ask({ menu: "assistant-plein" });
  await until(full, 15_000, "« Assistant en plein écran » n'ouvre pas l'assistant");
  await ask({ menu: "assistant-plein" });
  await until(left, 20_000, "« Assistant en plein écran » ne rend pas l'écran d'avant");
  check(await marked(), "Présentation → « Assistant en plein écran » l'ouvre, puis rend l'écran d'où l'on venait — toujours sans recharger");
  // En le quittant, l'assistant reste à portée dans son panneau si la fenêtre en a la place : il est refermé.
  if ((await panel()) !== closed) await ask({ menu: "assistant" });
  await until(async () => (await panel()) === closed, 10_000, "le panneau de l'assistant ne se referme pas");

  // Les raccourcis, frappés au clavier : la recette fabrique la touche d'un élément, telle que macOS l'écrit pour
  // ce clavier, et la remet à l'appli. La page la reçoit avant le menu : un raccourci qu'elle écoute déjà — la
  // recherche, l'assistant — ne joue qu'une fois, et le journal de la coque dit que le menu ne l'a pas rejoué.
  const strike = async (menu, title) => {
    const r = await ask({ frappe: [menu, title] });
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
  n = await played("reglages");
  await strike("Pécule", "Réglages…");
  await waitScreen((p) => p.startsWith("/reglages"), "le raccourci de « Réglages… » ne les ouvre pas");
  await strike("Aller", "Page précédente");
  await waitScreen((p) => p === "/", "le raccourci de « Page précédente » ne revient pas");
  check((await played("reglages")) === n + 1, "ceux de « Réglages… » et de « Page précédente » aussi");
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
  await strike("Présentation", "Assistant");
  await until(async () => (await full()) || (await panel()) !== closed, 15_000, "le raccourci de l'assistant ne l'ouvre pas");
  await sleep(1_000);
  check(((await full()) || (await panel()) !== closed) && (await played("assistant")) === n, "le raccourci de l'assistant l'ouvre et le laisse ouvert : une seule bascule, celle de la page", `menu joué ${(await played("assistant")) - n} fois`);
  await strike("Présentation", "Assistant");
  await until(async () => (await left()) && (await panel()) === closed, 15_000, "le raccourci de l'assistant ne le referme pas");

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
/** La coquille de Pécule est montée : avant elle, personne dans la page ne retient ce que le menu demande. */
const shellUp = async () => {
  await until(async () => (await js(`document.readyState === "complete" && !!document.querySelector("[data-menu] main")`)) === true, 40_000, "la coquille de Pécule ne s'affiche pas");
  // Ses écoutes sont posées un instant après elle.
  await sleep(800);
};
/**
 * Le menu « Fichier » du Mac : ses gestes — que la page nomme à la fenêtre : celui qu'un foyer n'a pas reste grisé —
 * et « Imprimer… », qui est à la coque. La fenêtre est sur Pécule, session ouverte ; elle y revient, sur l'accueil.
 * Le foyer en garde un compte tenu à la main.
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
  const typed = await ask({ frappe: ["Fichier", "Nouvelle opération…"] });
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
  // Le thème de l'écran est celui de la machine tant que rien n'est choisi : clair ici, sombre là.
  const [theme, look] = [await kept("pecule.theme"), await js("document.documentElement.dataset.theme ?? null")];
  check((await printed("ecran")) === true, "l'écran s'imprime dans un fichier : prévenue par la fenêtre, la page se range à la largeur de la feuille, en clair, puis retrouve son allure");
  // Le sens couché choisi dans le dialogue : la page ne l'apprend pas, elle reste rangée pour la feuille debout.
  check((await printed("ecran-couche", false, true)) === true, "une feuille tournée après coup, comme par le dialogue, s'imprime couchée, et la page retrouve son allure");
  // En thème sombre : le papier reste clair, et l'écran retrouve son thème.
  await js(`(localStorage.setItem("pecule.theme", "sombre"), 1)`);
  await ask({ menu: "recharger" });
  await until(async () => (await js("document.documentElement.dataset.theme").catch(() => null)) === "dark", 40_000, "le thème sombre n'est pas pris");
  await shellUp();
  check((await printed("ecran-sombre", true)) === true, "en thème sombre, le papier reste clair et l'écran retrouve son thème");
  await js(theme === null ? `(localStorage.removeItem("pecule.theme"), 1)` : `(localStorage.setItem("pecule.theme", ${JSON.stringify(theme)}), 1)`);
  await ask({ menu: "recharger" });
  await until(async () => (await js("document.documentElement.dataset.theme ?? null").catch(() => undefined)) === look, 40_000, "le thème d'avant n'est pas rendu");
  await waitApp();
  await shellUp();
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
  if (REAL_PANEL) {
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
  const there = (await windowOf("main"))?.url;
  const stray = await ask({ glisser: [one] });
  await sleep(800);
  check(stray?.ok === true && (await windowOf("main"))?.url === there && (await text()).includes("Y rester") && (await given()).length === rendered + 1, "un fichier lâché sur l'écran du lieu n'y fait rien : la fenêtre garde son écran, rien n'est pris", `${JSON.stringify(stray)} · ${(await windowOf("main"))?.url} · refus ${JSON.stringify((await journal("refuse")).slice(-1))}`);
  await press("Y rester", async () => (await windowOf("main"))?.url.startsWith(origin) && !(await text()).includes("Y rester"), "« Y rester » ne ramène pas devant Pécule");
  const late = await lotAfter([lot.id]).catch((e) => e);
  check(JSON.stringify((await given()).slice(rendered)) === "[3,1]" && JSON.stringify(late.paths) === JSON.stringify(["note-seule.txt"]) && (await asked()) === questions, "de retour devant Pécule, la page dit ce qu'elle sait faire et reçoit les fichiers qui l'attendaient : leur lot s'ouvre au Coffre", `rendus ${JSON.stringify((await given()).slice(rendered))} · ${late instanceof Error ? late.message : JSON.stringify(late)}`);

  // Des fichiers glissés sur la fenêtre, comme depuis le Finder : ils arrivent à la page — la coque ne les retient
  // pas —, qui dit où ils iront ; ressortis sans être lâchés, rien n'est pris.
  await home();
  await js(`(window.__essaiGlisser = [], ["dragover", "drop"].forEach((type) => addEventListener(type, (e) => window.__essaiGlisser.push([type, [...(e.dataTransfer?.types ?? [])].includes("Files"), !!document.querySelector(".drop-anywhere")]), true)), 1)`);
  const hover = await ask({ glisser: [one], lacher: false });
  const heard = await js("window.__essaiGlisser");
  check(hover?.ok === true && hover.entree > 0 && hover.survols.every((op) => op > 0) && heard.some(([type, files, veil]) => type === "dragover" && files && veil) && !heard.some(([type]) => type === "drop"), "un fichier glissé sur la fenêtre arrive à la page, qui dit où il ira ; la fenêtre l'accepte", `${JSON.stringify(hover)} · ${JSON.stringify(heard.slice(0, 6))}`);
  await capture("depot-survol");
  await sleep(900);
  check((await js(`!!document.querySelector(".drop-anywhere")`)) === false && (await screen()) === "/", "ressorti sans être lâché : l'écran reprend sa place, rien n'est pris", await screen());
  // Un dossier lâché sur un écran quelconque part au Coffre, ses sous-dossiers gardés.
  const refused = (await journal("refuse")).length;
  const dropped = await ask({ glisser: [path.join(dir, "Papiers")] });
  const third = await lotAfter([lot.id, late.id]).catch((e) => e);
  check(dropped?.fin === true && JSON.stringify(third.paths) === JSON.stringify(["Papiers/2026/a.txt", "Papiers/a.txt"]) && (await marked()), "un dossier lâché sur un écran quelconque part au Coffre avec ses sous-dossiers, sans son fichier technique, et sans recharger la page", `${JSON.stringify(dropped)} · ${third instanceof Error ? third.message : JSON.stringify(third)}`);
  check((await journal("refuse")).length === refused && (await asked()) === questions, "… sans que la fenêtre ait tenté d'ouvrir le dossier, ni demandé un choix de fichiers", JSON.stringify((await journal("refuse")).slice(refused)));

  // Les lots de l'essai sont annulés : ce foyer n'en garde rien à relire.
  for (const id of [lot.id, late.id, third.id].filter(Boolean)) await jsAsync(`return (await fetch("/api/imports/${id}", { method: "DELETE" })).status`).catch(() => null);
  await home();
}
/**
 * La page de Pécule imprimée dans un fichier, sans dialogue (`{ imprimer }`) : ce que donne « Imprimer… » quand on
 * y choisit « Enregistrer au format PDF ». La fenêtre prévient la page un instant avant, avec la place que la
 * feuille laisse ; la page prend l'allure du papier — en clair, à la largeur que l'impression lui donnera —, et la
 * rend ensuite, avec le thème qu'elle avait. `dark` : ce thème est le sombre.
 */
async function printed(name, dark = false, flat = false) {
  const file = path.join(work, `${name}.pdf`);
  rmSync(file, { force: true });
  await js(
    `(window.__essaiImpression = [], ["pecule-impression", "beforeprint", "afterprint"].forEach((n) => addEventListener(n, (e) => window.__essaiImpression.push({ n, feuille: e.detail ?? null, papier: document.documentElement.dataset.paper ?? null, theme: document.documentElement.dataset.theme ?? null, large: document.documentElement.style.getPropertyValue("--paper"), page: document.querySelector(".shell-page")?.clientWidth ?? null }), { once: true })), 1)`,
  );
  const [wide, was] = [await js(`document.querySelector(".shell-page")?.clientWidth ?? null`), await js("document.documentElement.dataset.theme ?? null")];
  const asked = await ask(flat ? { imprimer: file, couchee: true } : { imprimer: file });
  const done = await until(() => (existsSync(file) && statSync(file).size > 1_000 ? true : null), 60_000, "aucun fichier n'est écrit").catch((e) => e);
  const over = await until(async () => ((await js("window.__essaiImpression.length")) === 3 && (await js("document.documentElement.dataset.paper ?? null")) === null ? true : null), 20_000, "la page ne retrouve pas son allure").catch((e) => e);
  const seen = await js("window.__essaiImpression");
  const [told, before, after] = seen;
  const sheet = Array.isArray(told?.feuille) && told.feuille.length === 2 && told.feuille.every((side) => Number.isFinite(side) && side > 0) ? told.feuille : null;
  // La largeur que l'impression donnera à la page : un quart de plus que ce que la feuille laisse (src/lib/print.ts).
  const paper = sheet ? Math.min(1200, Math.max(480, Math.floor(sheet[0] * 1.25))) : null;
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
    after.papier === null &&
    after.large === "" &&
    (!dark || was === "dark") &&
    // Tournée après coup : la feuille est couchée, l'écran reste rangé pour la feuille debout qu'on lui a dite.
    (!flat || (sheet[0] < sheet[1] && sheets.length > 0 && sheets.every(([l, h]) => l > h))) &&
    after.theme === was &&
    (await js(`document.querySelector(".shell-page")?.clientWidth ?? null`)) === wide;
  if (!ok) console.log(`  (${name} : ${JSON.stringify({ asked, done: String(done), over: String(over), seen, wide, was, sheets, refus: (await journal("imprimer-refuse")).slice(-1) })})`);
  else console.log(`  (${name} : feuille de ${sheet.join(" × ")} points, page de ${paper} points, ${statSync(file).size} octets${flat ? `, feuilles du fichier de ${sheets[0].join(" × ")} points` : ""})`);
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
const scenario = async (name, run) => {
  if (only && !only.includes(name)) return;
  console.log(`\n— ${name}`);
  try {
    await run();
  } catch (e) {
    failures++;
    console.error(`✗ ${e instanceof Error ? e.message.split("\n")[0] : e}`);
    // Ce que la coque sait à cet instant, et ce que la fenêtre montre : de quoi comprendre sans y être.
    const seen = await state().catch(() => null);
    if (seen) console.error(`  fenêtres : ${JSON.stringify(seen.fenetres.map((f) => `${f.label} ${f.url.replace(/jeton=[^&]+/, "jeton=…")}`))} · statut : ${JSON.stringify(seen.statut?.titre)} · journal : ${JSON.stringify(seen.journal.slice(-5)).replace(/jeton=[^&"]+/g, "jeton=…")}`);
    else console.error("  la coque ne répond plus");
    const shown = await text().catch(() => "");
    if (shown) console.error(`  écran : ${shown.replace(/\n+/g, " | ").slice(0, 300)}`);
    await capture(`echec-${name.replace(/[^a-z0-9]+/gi, "-")}`).catch(() => undefined);
  }
};

let origin = "";
try {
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
    // Une adresse qui n'en est pas une, puis une adresse en clair hors de la maison : la question revient, avec la raison.
    await js(`(location.assign("pecule-action://choisir?lieu=en-ligne&adresse=" + encodeURIComponent("pas une adresse")), 1)`);
    await waitText("Cette adresse n'est pas lisible");
    await js(`(location.assign("pecule-action://choisir?lieu=en-ligne&adresse=" + encodeURIComponent("http://pecule.exemple.invalid")), 1)`);
    await waitText("Cette adresse est en http");
    check(true, "une adresse illisible, ou en http hors de la maison, est refusée avec sa raison");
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
    check(Math.abs(size.dedans - wanted) <= 2 || (size.ecran < 1280 && size.dedans <= 1280), `la fenêtre s'ouvre à la largeur que l'écran permet (${size.dedans} points sur un écran de ${size.ecran})`, JSON.stringify(size));
    check((await text()).includes("Code d'installation reçu avec le lien"), "le code d'installation est venu avec le lien : seul le prénom est demandé");
    await capture("premier-demarrage");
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

    if (!WINDOWS) {
      await menuBar();
      await fileMenu();
      await dockMenu();
      await deposits();
    }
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

  // ---------- 3 bis. Sous Windows : l'appli lancée une seconde fois ----------
  // Windows n'a pas de Dock qui ramène l'appli ouverte : la rouvrir lance un second programme, et c'est aussi par
  // là qu'un navigateur lui remet une adresse à son schéma. Ce second programme retrouve le premier par le dossier
  // des données, lui remet ce qu'il porte et s'arrête, sans rien ouvrir (bureau/src-tauri/src/instance.rs).
  if (WINDOWS)
    await scenario("second lancement", async () => {
      const first = lockOf();
      const told = (await journal("second-lancement")).length;
      const reopened = await again(binary, ["--donnees", data], shellEnv());
      check(reopened === 0, "lancée une seconde fois, l'appli s'arrête d'elle-même", String(reopened));
      await until(async () => (await journal("second-lancement")).length === told + 1, 10_000, "la fenêtre ouverte n'apprend pas le second lancement");
      const kept = lockOf();
      const windows = (await state()).fenetres.filter((f) => f.label === "main");
      check((await journal("second-lancement")).at(-1)["second-lancement"] === false && windows.length === 1 && kept.pid === first.pid && kept.server === first.server && kept.mysql === first.mysql && alive(kept.server), "la fenêtre déjà ouverte reste la seule, sur le même Pécule : rien d'autre n'est lancé", JSON.stringify({ first, kept }));
      // Une adresse au schéma de l'appli, comme un navigateur la remet : elle arrive à la fenêtre ouverte — qui, sans
      // demande de connexion partie d'elle, n'en fait rien (n'importe quel site peut en proposer une).
      const returns = (await journal("retour")).length;
      const carried = await again(binary, ["--donnees", data, `pecule://connexion?code=${"c".repeat(43)}&etat=${"e".repeat(43)}`], shellEnv());
      await until(async () => (await journal("retour")).length === returns + 1, 10_000, "l'adresse portée par le second lancement n'arrive pas à la fenêtre ouverte");
      check(carried === 0 && (await journal("second-lancement")).at(-1)["second-lancement"] === true && (await journal("retour")).at(-1).retour === "connexion" && (await journal("retour-rendu")).length === 0, "une adresse « pecule:// » portée par un second lancement arrive à la fenêtre ouverte, qui n'en fait rien sans demande en cours", String(carried));
      // Une adresse d'un autre schéma n'est pas remise : seulement le lancement.
      const other = await again(binary, ["--donnees", data, "https://exemple.org/connexion?code=x"], shellEnv());
      await until(async () => (await journal("second-lancement")).length === told + 3, 10_000, "le troisième lancement n'arrive pas");
      check(other === 0 && (await journal("second-lancement")).at(-1)["second-lancement"] === false && (await journal("retour")).length === returns + 1, "une adresse d'un autre schéma n'est pas remise à la fenêtre");
      // Le dossier des données ne porte, pour cela, que deux fichiers de la fenêtre — que le superviseur admet.
      check(existsSync(path.join(data, "instance.json")) && existsSync(path.join(data, "instance.verrou")), "la fenêtre tient son verrou et son annonce dans le dossier des données");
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
    await ask({ fermer: true, fenetre: doc.label });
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

  // ---------- 7. Taille de l'affichage et icône du Dock (sous Windows : de la barre des tâches) ----------
  await scenario("taille de l'affichage et icône du Dock", async () => {
    // Où l'ordinateur montre l'icône de l'appli, et le nom que le réglage lui donne.
    const shelf = WINDOWS
      ? { setting: "Icône dans la barre des tâches", takes: "la barre des tâches prend", into: "dans la barre des tâches", says: "le réglage parle de la barre des tâches, pas du Dock", given: "l'appli donne à sa fenêtre, pour la barre des tâches, une image du logo choisi" }
      : { setting: "Icône dans le Dock", takes: "le Dock prend", into: "dans le Dock", says: "le réglage parle du Dock", given: "l'appli donne au Dock une image du logo choisi" };
    const widths = () => js("({ dedans: window.innerWidth, dehors: window.outerWidth })");
    await js(`(location.assign(${JSON.stringify(`${origin}/reglages/apparence`)}), 1)`);
    await waitPath((p) => p === "/reglages/apparence", "les réglages de l'apparence ne s'ouvrent pas");
    await waitText("Taille de l'affichage");
    // La fenêtre a fini de recevoir cette page : elle lui a dit sa taille. Avant cela, un geste de l'essai arriverait
    // pendant que la page se charge encore — relevé le 05/12/2026 sous Windows, une fois sur six : la taille choisie
    // était notée par la fenêtre, et la page restait à 100 %.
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
    await ask({ menu: "zoom-plus" });
    await until(async () => (await state()).zoom === 0.8, 10_000, "le menu Présentation n'agrandit plus");
    check((await held((k) => k.zoom === 0.8)).zoom === 0.8, "une taille prise par le menu est gardée elle aussi");
    await until(async () => (await chosen()) === "80 %", 10_000, "le réglage ne suit pas le menu");
    check(true, "le réglage suit le menu Présentation");
    await js(`(location.assign("pecule-action://zoom?niveau=75"), 1)`);
    await until(async () => (await state()).zoom === 0.75, 10_000, "la page ne peut pas redemander 75 %");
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
    check(words.includes(shelf.setting) && words.includes("Icône dans le Dock") === !WINDOWS, shelf.says);
    await capture("icone-dock");
    // L'image que l'appli donne au Dock : le logo, avec la marge et l'arrondi d'une icône de Mac (1 024 points). Sous
    // Windows, celle que porte la fenêtre — la barre des tâches la lui prend — : le logo d'un bord à l'autre, coins
    // arrondis, à la taille que Windows demande (32 points, davantage sur un écran dense).
    const drawn = path.join(shots ?? work, "icone-donnee-au-dock.png");
    const given = await ask({ dock: drawn });
    const png = given.ok === true ? readFileSync(drawn) : Buffer.alloc(0);
    const side = png.length > 24 && png.subarray(1, 4).toString("latin1") === "PNG" ? png.readUInt32BE(16) : 0;
    check(given.ok === true && (WINDOWS ? png.length > 800 && side >= 32 && side <= 256 : png.length > 20_000), shelf.given, JSON.stringify({ given, octets: png.length, cote: side }));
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
    const said = await until(async () => (await journal("maj")).slice(before).find((x) => ["a-jour", "injoignable", "disponible", "palier"].includes(x.maj)), 60_000, "la fenêtre ne cherche pas la mise à jour");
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
    const told = await until(async () => (await journal("maj")).slice(again).find((x) => ["a-jour", "injoignable", "disponible", "palier"].includes(x.maj)), 60_000, "la fenêtre ne cherche pas la mise à jour demandée par l'annonce");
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

  // ---------- 8 bis. Les écrans de réglages, dans la fenêtre ----------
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
    // Ce qui sert rarement se déplie.
    await go("/reglages/classement", "Voir les catégories de chaque poste");
    await press("Voir les catégories de chaque poste", async () => (await text()).includes("Masquer les catégories"), "les catégories de chaque poste ne se déplient pas");
    check(true, "les catégories de chaque poste se déplient");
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
    if (WINDOWS) {
      // Sous Windows, la fenêtre ne porte pas encore de pastille et ne s'inscrit pas à l'ouverture de session : elle
      // n'en écrit rien sur la page, qui ne propose ni l'un ni l'autre.
      await sleep(1_500);
      check((await written("peculePastille")) === null && (await written("peculeOuverture")) === null && !(await text()).includes("L'appli sur cet ordinateur"), "sous Windows, la fenêtre n'en dit rien et l'écran ne propose ni pastille ni ouverture avec la session");
      return;
    }
    // --- La pastille : le nombre de lignes de « À traiter », dit par la page, porté par l'icône du Dock.
    const badge = () => ask({ pastille: true });
    const lines = async () => (await jsAsync(`return (await fetch("/api/attention")).json()`)).items.length;
    const label = (n) => (n > 0 ? String(n) : null);
    const carried = (b, n) => !!b && (b.posee ?? null) === label(n) && (b.dock || null) === label(n);
    const settled = (n, what) => until(async () => (carried(await badge(), n) ? true : null), 30_000, what).catch((e) => e);
    const able = await until(async () => (await written("peculePastille")) === "1" && (await text()).includes("Pastille sur l'icône du Dock"), 20_000, "la fenêtre ne dit pas qu'elle porte une pastille").catch((e) => e);
    check(able === true, "la fenêtre dit qu'elle sait porter une pastille, et l'écran en propose le réglage, dans « Cet appareil »", able instanceof Error ? able.message : "");
    const before = await lines();
    const told = await until(async () => ((await said("pastille")) >= 1 ? true : null), 30_000, "la page ne dit pas ce qu'il y a à traiter").catch((e) => e);
    const first = await settled(before, "l'icône ne porte pas ce que la liste compte");
    check(told === true && first === true, `la page dit à la fenêtre ce qu'il y a à traiter (${before} ligne${before > 1 ? "s" : ""}), par une demande de fenêtre : l'icône du Dock ${before ? "le porte" : "ne porte rien"}`, JSON.stringify({ told: String(told), badge: await badge() }));
    // Une tâche en retard : une ligne de plus dans « À traiter », et la pastille suit à la page suivante.
    const task = await jsAsync(`const r = await fetch("/api/agenda", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: "Essai de la pastille", dueDate: "2020-01-15" }) }); return r.json()`);
    try {
      const more = await lines();
      await settings();
      const shown = await settled(more, "la pastille ne suit pas la liste");
      check(more === before + 1 && shown === true, `une ligne de plus dans « À traiter » : la pastille du Dock dit ${more}`, JSON.stringify({ before, more, badge: await badge() }));
      await capture("pastille");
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
    // La personne coupe l'appli dans les réglages du système : l'écran le dit, et y renvoie.
    await ask({ ouverture: "a-approuver" });
    const cut = await until(async () => (await written("peculeOuverture")) === "a-approuver" && (await js(`!!document.querySelector('[data-ouverture="a-approuver"]')`)), 20_000, "l'écran ne dit pas que l'ouverture est coupée dans les réglages du système").catch((e) => e);
    check(cut === true && (await text()).includes("coupée dans les réglages de cet ordinateur"), "coupée dans les réglages du système, l'ouverture avec la session le dit à l'écran", cut instanceof Error ? cut.message : "");
    await capture("ouverture-de-session");
    await js(`(document.querySelector('[data-ouverture="a-approuver"] button').click(), 1)`);
    const sent = await until(async () => ((await journal("ouverture")).at(-1)?.ouverture === "reglages" ? true : null), 15_000, "le bouton ne demande pas les réglages du système").catch((e) => e);
    check(sent === true, "… et le bouton demande à la fenêtre d'ouvrir les réglages de l'ordinateur", sent instanceof Error ? sent.message : "");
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
    // Sur Mac, la fenêtre fermée ne quitte pas l'appli ; sous Windows, si — l'écran le dit dans chaque cas.
    check(shown.includes("tant que Pécule est ouvert") && shown.includes(WINDOWS ? "une fois sa fenêtre fermée" : "fenêtre fermée comprise") && !shown.includes("pas encore de notifications"), "l'écran dit quand les notifications arrivent", shown.replace(/\n+/g, " | ").slice(-400));
    await capture("notifications");
    // « Activer » : la question du système (ici : accordée), puis l'appli devient un appareil du membre.
    await ask({ dialogues: true });
    check(await click("Activer sur cet ordinateur"), "« Activer sur cet ordinateur » se touche");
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
    // (Sous Windows, fermer la fenêtre quitte l'appli : la notification la trouve ouverte, et l'y mène.)
    if (!WINDOWS) await ask({ fermer: true });
    await ask({ "notification-ouverte": "/echeancier" });
    await waitPath((p) => p === "/echeancier", "le clic sur une notification n'ouvre pas son écran");
    check((await windowOf("main")).visible === true, WINDOWS ? "le clic sur une notification mène la fenêtre à son écran" : "le clic sur une notification rouvre la fenêtre sur son écran");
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
    check(Array.isArray(cornerOpened) && !("place" in untouched), "… ni sa place", JSON.stringify({ cornerOpened, place: untouched.place }));
    // Une taille qui tient sur le plus petit écran des machines d'essai (1 024 × 768 points).
    const chosen = [900, 620];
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
    if (!spot) check(false, "la coque ne dit aucun écran : la place de la fenêtre ne peut pas être essayée", JSON.stringify({ screens, cornerOpened }));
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
    await until(async () => (await mainPath()) === LEFT && (await js("document.readyState")) === "complete", 30_000, "l'échéancier ne s'ouvre pas");
    if (WINDOWS) {
      // Sous Windows, rien ne ramènerait une fenêtre cachée : la fermer quitte l'appli, qui arrête tout.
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
    await launch();
    await until(async () => (await state()).origine, 120_000, "Pécule ne revient pas");
    await waitApp();
    const me = await until(() => jsAsync(`return (await fetch("/api/auth/me")).json()`, "main", 8_000), 60_000, "la page ne répond pas");
    check(me.user?.name === "Alex", "à la réouverture, la session est toujours là : Pécule s'ouvre sans rien demander", JSON.stringify(me).slice(0, 120));
    const reopened = await until(async () => (await mainPath()) === LEFT && (await text()).includes("Échéancier"), 30_000, "la fenêtre ne se rouvre pas sur l'écran quitté").catch((e) => e);
    check(reopened === true && (await js("location.search")) === "" && (await journal("ecran-rendu")).at(-1)?.["ecran-rendu"] === LEFT, "… sur l'écran où on l'avait quittée, sans le filtre du moment", JSON.stringify({ page: await js("location.pathname + location.search").catch(() => "?"), rendu: (await journal("ecran-rendu")).at(-1) ?? null }));
    // Une page hors de la coquille de l'appli — ici une page publique — n'est pas un écran où revenir : la fenêtre
    // n'en garde rien, et l'écran d'avant reste celui où elle se rouvrirait.
    await js(`(location.assign(${JSON.stringify(`${origin}/confidentialite`)}), 1)`);
    await until(async () => (await mainPath()) === "/confidentialite" && (await js("document.readyState")) === "complete", 30_000, "la page publique ne s'ouvre pas");
    // (« relever » : ce que la coque fait chaque minute, sans l'attendre — dont garder l'écran où la fenêtre est.)
    await ask({ relever: true });
    await sleep(1_200);
    check((await held()).ecran?.chemin === LEFT && !(await journal("ecran")).some((j) => j.ecran === "/confidentialite"), "une page hors de la coquille de l'appli n'est pas gardée : la fenêtre se rouvrirait sur l'écran d'avant", JSON.stringify((await held()).ecran));
    // Un écran de l'appli l'est, sans attendre qu'on quitte : une extinction ou une mise à jour ne préviennent pas.
    await js(`(location.assign(${JSON.stringify(`${origin}/budget`)}), 1)`);
    await until(async () => (await mainPath()) === "/budget" && (await js("document.readyState")) === "complete", 30_000, "le budget ne s'ouvre pas");
    await ask({ relever: true });
    const minute = await held((k) => k.ecran?.chemin === "/budget");
    check(minute.ecran?.chemin === "/budget" && sameSize(minute.taille, chosen), "un écran de l'appli est gardé sans attendre qu'on quitte, à côté du reste", JSON.stringify(minute));
    await js(`(location.assign(${JSON.stringify(`${origin}/`)}), 1)`);
    await until(async () => (await mainPath()) === "/" && (await js("document.readyState")) === "complete", 30_000, "l'accueil ne revient pas");
    const back = await state();
    check(back.zoom === 0.75 && (await until(async () => (await journal("icone")).at(-1), 15_000, "le logo ne revient pas")).icone === "noel", `à la réouverture, la taille de l'affichage et le logo ${WINDOWS ? "de la barre des tâches" : "du Dock"} sont ceux qu'on avait choisis`, JSON.stringify({ zoom: back.zoom, icone: back.icone }));
    check(sameSize(await sizeNow(), chosen), "à la réouverture, la fenêtre a la taille qu'on lui avait donnée", JSON.stringify(await sizeNow()));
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
        check(await stillChosen(), `${name}${seen ? ` (${seen.join(" × ")} points)` : ""}, la fenêtre ne change rien à la taille gardée`, JSON.stringify(await held()));
        await ask(leave);
        await until(async () => sameSize(await sizeNow(), chosen), 20_000, "la fenêtre ne reprend pas sa taille");
      } catch (e) {
        check(false, `${name} : ${e instanceof Error ? e.message.split("\n")[0] : e}`, JSON.stringify({ fenetre: await sizeNow().catch(() => null), gardee: (await held()).taille }));
      }
    };
    await aside(`réduite dans ${WINDOWS ? "la barre des tâches" : "le Dock"}`, { reduire: true }, { reduire: false });
    await aside("en plein écran", { menu: "plein-ecran" }, { menu: "plein-ecran" }, larger);
    if (WINDOWS) await aside("agrandie", { agrandir: true }, { agrandir: false }, larger);
    check((await stillChosen()) && sameSize(await sizeNow(), chosen), "revenue à elle, la fenêtre a toujours la taille choisie, et rien d'autre n'a été gardé", JSON.stringify({ gardee: (await held()).taille, fenetre: await sizeNow() }));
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
    if (!WINDOWS) return void (await quit());
    // Ce que l'installateur demande avant de toucher aux fichiers de l'appli (« --quitter », src-tauri/windows/accroches.nsh) :
    // qu'elle se ferme d'elle-même, son serveur et sa base arrêtés, et qu'on ne lui rende la main qu'après.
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

  // ---------- 11. « Changer de Pécule… » depuis les réglages, puis effacer le Pécule de cet ordinateur ----------
  await scenario("changer et effacer", async () => {
    // Une place gardée que plus aucun écran ne montre — celui où vivait la fenêtre a été débranché — n'est pas
    // rendue : la fenêtre s'ouvre où le système la pose, et la place gardée attend que son écran revienne. L'appli
    // est arrêtée : le fichier se complète ici comme elle le ferait.
    const gone = [50_000, 50_000];
    writeFileSync(path.join(data, "fenetre.json"), `${JSON.stringify({ ...(await held()), place: gone })}\n`);
    await launch();
    await until(async () => (await state()).origine, 120_000, "Pécule ne revient pas");
    await waitApp();
    {
      const now = await state();
      const coin = now.fenetres.find((f) => f.label === "main")?.coin;
      const shown = Array.isArray(coin) && (now.ecrans ?? []).some(([x, y, w, h]) => coin[0] >= x - 16 && coin[0] < x + w && coin[1] >= y - 16 && coin[1] < y + h);
      await sleep(1_200);
      const kept = (await held()).place;
      check(shown && Array.isArray(kept) && kept[0] === gone[0] && kept[1] === gone[1], "une place gardée que plus aucun écran ne montre n'est pas rendue : la fenêtre s'ouvre à l'écran, et la place gardée n'est pas récrite", JSON.stringify({ coin, ecrans: now.ecrans, kept }));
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
    if (!WINDOWS) {
      const off = await until(async () => ((await offered()).every((a) => a === false) ? true : null), 15_000, "les écrans de Pécule restent offerts").catch((e) => e);
      const b = await bar();
      check(off === true && itemOf(b, "Aller", "Page précédente")?.actif === true && itemOf(b, "Pécule", "Changer de Pécule…")?.actif === true, "hors d'une page de Pécule, la barre des menus grise ses écrans et ses gestes ; ce qui est à l'appli reste offert", off instanceof Error ? `${off.message} — ${JSON.stringify(await offered())}` : "");
      check(itemOf(b, "Fichier", "Nouvelle opération…")?.actif === false && itemOf(b, "Fichier", "Fermer la fenêtre")?.actif === true, "… « Nouvelle opération… » aussi, que ce foyer avait ; « Fermer la fenêtre » reste", JSON.stringify(menuOf(b, "Fichier")?.elements.map((e) => [e.titre, e.actif])));
      // Le menu du Dock suit la même règle : rien ne s'y choisit qui parlerait à une page de Pécule.
      const dock = await ask({ "menu-dock": true });
      const refused = await ask({ "menu-dock": 0 });
      check((dock.elements ?? []).length > 0 && (dock.elements ?? []).filter((e) => !e.filet).every((e) => e.actif === false) && refused?.ok !== true, "… et le menu du Dock est grisé en entier : un élément grisé ne se choisit pas", JSON.stringify([dock.elements?.map((e) => [e.titre, e.actif]), refused]));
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
    if (!WINDOWS) {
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
    check(said.dialogue.includes(WINDOWS ? "part à la corbeille de Windows" : "part à la corbeille du Mac") && said.dialogue.includes("sauvegardes") && said.dialogue.includes("tu peux encore le reprendre") && existsSync(path.join(data, "reglages", "pecule.env")) && alive(lockOf().mysql), "la question dit ce qui part et jusqu'à quand il peut être repris, et un refus ne touche à rien", said.dialogue.slice(0, 300));
    await ask({ dialogues: true });
    await press("Effacer ce Pécule…", async () => (await text()).includes("est dans la corbeille"), "le Pécule de l'ordinateur ne part pas à la corbeille");
    const left = readdirSync(data).filter((n) => n !== ".DS_Store").sort();
    const bin = path.join(work, "corbeille");
    const thrown = existsSync(bin) ? readdirSync(bin) : [];
    const erased = thrown.length === 1 ? path.join(bin, thrown[0]) : "";
    // Sous Windows, la fenêtre y tient aussi son verrou et son annonce, tant qu'elle est ouverte.
    const hers = WINDOWS ? ["fenetre.json", "instance.json", "instance.verrou", "journaux"] : ["fenetre.json", "journaux"];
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
    await quit();
  });

  // ---------- 12. Un démarrage qui échoue se dit à l'écran ----------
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
  });

  // ---------- 13. Quitter sitôt ouverte ----------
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
  if (argv.includes("--garder")) console.log(`\nDossier gardé : ${work}`);
  else rmSync(work, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}
console.log(failures ? `\n${failures} contrôle(s) en échec` : "\nTout est bon.");
process.exit(failures ? 1 : 0);
