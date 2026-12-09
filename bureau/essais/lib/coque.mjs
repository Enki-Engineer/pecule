// Parler à la coque de l'appli de bureau lancée en recette (« --recette <socket> ») : une demande par ligne JSON.
// Sous Windows, ce chemin n'est pas un socket : la coque y écrit le port de la machine où elle écoute et le jeton
// qu'une connexion doit lui rendre d'abord (bureau/src-tauri/src/recette.rs).
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Le registre des applis de macOS : c'est lui qui dit à quelle appli va une adresse « pecule://… ». */
const LSREGISTER = "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister";

/**
 * Retire une appli du registre de macOS. Une appli lancée — même par son binaire — s'y inscrit, avec le schéma
 * d'adresse qu'elle déclare : celle d'un essai ou d'une fabrication ne doit pas rester, pour le système, l'appli à
 * qui remettre le retour d'une connexion à la place de l'appli installée. Sans effet ailleurs que sur un Mac.
 */
export function forgetApp(app) {
  if (app.endsWith(".app") && existsSync(LSREGISTER)) spawnSync(LSREGISTER, ["-u", app], { stdio: "ignore" });
}

/**
 * L'appli lancée une seconde fois sur un dossier de données où elle est déjà ouverte — ce que fait Windows quand la
 * personne la rouvre, ou qu'un navigateur ouvre une adresse à son schéma (`bureau/src-tauri/src/instance.rs`). Rend
 * son code de sortie ; `null` si elle ne s'est pas arrêtée d'elle-même dans le délai — elle est alors arrêtée ici.
 */
export function again(binary, args, env, limit = 30_000) {
  return new Promise((resolve) => {
    const second = spawn(binary, args, { env, stdio: "ignore" });
    const timer = setTimeout(() => second.kill("SIGKILL"), limit);
    second.once("error", () => (clearTimeout(timer), resolve(null)));
    second.once("exit", (code, signal) => (clearTimeout(timer), resolve(signal ? null : code)));
  });
}

/**
 * À exécuter dans une page : relève chaque changement d'adresse sans rechargement (`history.pushState`,
 * `replaceState`) et ceux que le navigateur refuse — il en limite le nombre, et un refus laissait la présentation de
 * bienvenue à l'écran. Le relevé est gardé dans `sessionStorage` : il survit au chargement de page par lequel
 * l'écran s'en sort. `SPY_READ` le rend, et l'oublie.
 */
export const SPY = `(() => { if (window.__espion) return 1; window.__espion = true; const note = (refus) => { try { const tout = JSON.parse(sessionStorage.getItem("pecule.espion") || '{"faits":0,"refus":[]}'); if (refus) tout.refus.push(refus); else tout.faits++; sessionStorage.setItem("pecule.espion", JSON.stringify(tout)); } catch {} }; for (const nom of ["pushState", "replaceState"]) { const origine = history[nom].bind(history); history[nom] = (...a) => { try { const rendu = origine(...a); note(null); return rendu; } catch (e) { note([nom, String(e).slice(0, 160), Math.round(performance.now())]); throw e; } }; } return 1; })()`;
export const SPY_READ = `(() => { const lu = JSON.parse(sessionStorage.getItem("pecule.espion") || "null"); sessionStorage.removeItem("pecule.espion"); return lu; })()`;

/**
 * Ce que la fenêtre garde sur l'ordinateur (`fenetre.json`, dans son dossier des données), une fois qu'il dit ce
 * qu'on attend. La coque l'écrit juste après le geste qu'on vient de lui faire faire : l'essai ne le lit pas avant
 * elle. Rend le dernier contenu lu si l'attente n'aboutit pas (le contrôle qui suit le dira), un objet vide tant que
 * le fichier n'existe pas ou ne se lit pas.
 */
export async function keptWhen(data, test = () => true, ms = 5_000) {
  const end = Date.now() + ms;
  for (;;) {
    let last = {};
    try {
      last = JSON.parse(readFileSync(path.join(data, "fenetre.json"), "utf8"));
    } catch {
      /* pas encore écrit */
    }
    if (test(last) || Date.now() > end) return last;
    await sleep(100);
  }
}

export async function until(test, ms, what) {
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

/**
 * Attend que la coque lancée ait ouvert son socket de recette. Trois secondes d'ordinaire ; bien plus quand la
 * machine d'essai lance pour la première fois le programme qu'elle vient de compiler (relevé le 05/12/2026 sur la
 * machine Windows de GitHub : plus de vingt secondes à un passage sur quatre, et tous les scénarios qui suivaient
 * échouaient sur une coque qui n'était pas encore là). Un lancement lent est dit ; une coque qui s'est arrêtée
 * n'est pas attendue.
 */
export async function socketOpen(socket, shell) {
  const start = Date.now();
  while (!existsSync(socket)) {
    // Arrêtée par un signal, elle n'a pas de code : sans cela, une coque tombée au lancement était attendue une minute et demie.
    if (shell && (shell.exitCode !== null || shell.signalCode !== null)) throw new Error(`la coque s'est arrêtée (${shell.signalCode ? `signal ${shell.signalCode}` : `code ${shell.exitCode}`}) avant d'ouvrir son socket de recette`);
    if (Date.now() - start > 90_000) throw new Error("délai dépassé : la coque n'a pas ouvert son socket de recette");
    await sleep(200);
  }
  const took = Date.now() - start;
  if (took > 15_000) console.log(`  (la coque a mis ${Math.round(took / 1000)} s à ouvrir son socket de recette)`);
}

/** Ouvre une connexion vers la coque : son socket ; sous Windows, son port, où le jeton part en premier. */
export function reach(socket) {
  if (process.platform !== "win32") return net.connect(socket);
  // Tant que la coque n'a pas écrit son fichier, il n'y a personne : l'erreur est celle d'un socket absent.
  const { port, jeton } = JSON.parse(readFileSync(socket, "utf8"));
  const connection = net.connect(port, "127.0.0.1");
  connection.write(`${JSON.stringify({ jeton })}\n`);
  return connection;
}

/** Les gestes de la recette, sur le socket d'une coque. */
export function recette(socket) {
  let sent = 0;
  const ask = (request) =>
    new Promise((resolve, reject) => {
      const id = ++sent;
      let connection;
      try {
        connection = reach(socket);
      } catch (e) {
        return void reject(e);
      }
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
  /** La valeur d'une expression JavaScript, dans une fenêtre de la coque. */
  async function js(expression, fenetre = "main") {
    const r = await ask({ js: `JSON.stringify((() => { try { return { v: ${expression} }; } catch (e) { return { e: String(e) }; } })())`, fenetre });
    if (r.erreur) throw new Error(r.erreur);
    const out = typeof r.valeur === "string" ? JSON.parse(r.valeur) : r.valeur;
    if (out?.e) throw new Error(out.e);
    return out?.v;
  }
  /** La valeur d'une promesse : lancée dans la page, puis relevée. */
  async function jsAsync(body, fenetre = "main") {
    const key = `r${++sent}`;
    await js(`(window.__recette = window.__recette || {}, (async () => { ${body} })().then((v) => (window.__recette.${key} = { v: v === undefined ? null : v }), (e) => (window.__recette.${key} = { e: String(e) })), 1)`, fenetre);
    const out = await until(() => js(`(window.__recette && window.__recette.${key}) || null`, fenetre), 20_000, "la page ne rend pas de résultat");
    if (out.e) throw new Error(out.e);
    return out.v;
  }
  const state = () => ask({ etat: true });
  const text = (fenetre = "main") => js("document.body.innerText", fenetre);
  /** Remplit un champ que React tient : par le mutateur du navigateur, puis l'événement que React écoute. */
  const fill = (placeholder, content) =>
    js(`(() => { const el = [...document.querySelectorAll("input")].find((i) => i.placeholder === ${JSON.stringify(placeholder)}); if (!el) return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, ${JSON.stringify(content)}); el.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
  const click = (label, fenetre = "main") =>
    js(`(() => { const el = [...document.querySelectorAll("button, a")].find((b) => b.innerText.trim() === ${JSON.stringify(label)} && !b.disabled); if (!el) return false; el.click(); return true; })()`, fenetre);
  const waitText = (needle, fenetre = "main") => until(async () => (await text(fenetre)).includes(needle), 20_000, `« ${needle} » n'apparaît pas`);
  /**
   * Touche un bouton jusqu'à ce que son effet se voie. Sur une machine lente, un bouton peut être à l'écran avant
   * d'être prêt : le geste est refait, mais jamais tant que le précédent peut encore aboutir.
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
  const mainPath = async () => {
    const main = (await state()).fenetres.find((f) => f.label === "main");
    return main ? new URL(main.url).pathname : null;
  };
  const waitPath = (test, what) => until(async () => test((await mainPath()) ?? ""), 20_000, what);
  const journal = async (kind) => (await state()).journal.filter((j) => kind in j);
  return { ask, js, jsAsync, state, text, fill, click, press, waitText, mainPath, waitPath, journal };
}
