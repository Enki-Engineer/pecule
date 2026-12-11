#!/usr/bin/env node
// Essai de la mise à jour de l'appli de bureau, de bout en bout et dans sa vraie fenêtre : une appli d'une version
// ancienne cherche une mise à jour, la télécharge, vérifie sa signature, se remplace et se rouvre — avec ses données
// et sa session. Avant cela : une version qui demande un palier, puis une archive abîmée, que l'appli refuse.
//
// Il faut deux fabrications (bureau/fabriquer.mjs, avec la clé de signature) : la version courante, et une ancienne
// qui cherche ses mises à jour sur cette machine :
//   node bureau/fabriquer.mjs --sortie dist/bureau
//   node bureau/fabriquer.mjs --sans-preparer --sortie dist/bureau-ancienne --config \
//     '{"version":"0.9.0","plugins":{"updater":{"endpoints":["http://127.0.0.1:47990/pecule-mac.json"],"dangerousInsecureTransportProtocol":true}}}'
//
//   node bureau/essais/maj.mjs [--ancienne dist/bureau-ancienne] [--nouvelle dist/bureau] [--port 47990]
//
// Sous Windows, la mise à jour est l'installateur de la nouvelle version, que l'appli télécharge, vérifie, puis
// lance : l'essai installe donc l'ancienne version dans le compte, pour de vrai. Il ne se joue que sur une machine
// jetable, à qui on le dit (« --machine-jetable »), refuse un compte qui porte déjà Pécule, et désinstalle en partant.
// « --fabriquer » y fait les deux fabrications à la suite de celle de la version courante, sans la clé de Pécule :
// une clé tirée pour l'essai signe l'installateur déjà fabriqué, l'ancienne version porte sa moitié publique, et la
// moitié privée est détruite aussitôt la signature faite.
//   node bureau/fabriquer.mjs                        la version courante (dist/bureau)
//   node bureau/essais/maj.mjs --fabriquer           dist/bureau-nouvelle (signée pour l'essai) et dist/bureau-ancienne
//   node bureau/essais/maj.mjs --machine-jetable     [--ancienne dist/bureau-ancienne] [--nouvelle dist/bureau-nouvelle]
// « --fabriquer » recompile la coque en 0.9.0 : le programme de target/release n'est plus, ensuite, celui de la
// version courante — ce qui doit s'essayer sur lui s'essaie avant.
//
// Sous Linux, la mise à jour est l'AppImage de la nouvelle version : l'appli la télécharge, vérifie sa signature, la
// met à la place de son propre fichier et se relance sur place. Rien ne s'installe : l'essai travaille sur une copie
// de l'ancienne AppImage, dans un dossier à lui, et ne touche pas au compte. Il y joue aussi les cas où l'appli ne
// peut pas remplacer son fichier — rangée là où le compte n'écrit pas, déplacée pendant qu'elle est ouverte,
// dépliée dans un dossier — : elle le dit, et ne touche à rien. « --fabriquer » y fait les deux fabrications comme
// sous Windows, à la suite de celle de la version courante, sans la clé de Pécule.
//   node bureau/fabriquer.mjs                        la version courante (dist/bureau)
//   node bureau/essais/maj.mjs --fabriquer           dist/bureau-nouvelle (signée pour l'essai) et dist/bureau-ancienne
//   node bureau/essais/maj.mjs                       [--ancienne dist/bureau-ancienne] [--nouvelle dist/bureau-nouvelle]
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { again, forgetApp, recette, sleep, socketOpen, until } from "./lib/coque.mjs";
import { allCommands, bornAt, commandOf, fileVersion, installedApp, LINUX, peculeFound, runningFrom, shortcutFolders, stopFrom, UPDATE_SEARCHED, WINDOWS } from "./lib/systeme.mjs";

const argv = process.argv.slice(2);
const value = (name) => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1] : undefined);
const root = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const stop = (message) => {
  console.error(`✗ ${message}`);
  process.exit(1);
};
/**
 * Ce que l'appli télécharge pour se mettre à jour, ce qui l'annonce, et le nom qu'elle donne à sa machine quand elle
 * cherche sa version — par système (bureau/fabriquer.mjs) ; `start` : ce dont part l'ancienne appli de l'essai.
 */
/** Le processeur de cette machine, comme Linux et la page des versions le nomment. */
const MACHINE = { x64: "x86_64", arm64: "aarch64" }[process.arch];
const KIT = WINDOWS
  ? { archive: "Pecule-windows-setup.exe", manifest: "pecule-windows.json", platform: "windows-x86_64", start: "Pecule-windows-setup.exe", type: "application/octet-stream" }
  : LINUX
    ? { archive: `Pecule-linux-${MACHINE}.AppImage`, manifest: "pecule-linux.json", platform: `linux-${MACHINE}`, start: `Pecule-linux-${MACHINE}.AppImage`, type: "application/octet-stream" }
    : { archive: "Pecule-mac.app.tar.gz", manifest: "pecule-mac.json", platform: "darwin-aarch64", start: "Pecule-mac.zip", type: "application/gzip" };
const older = path.resolve(root, value("ancienne") ?? "dist/bureau-ancienne");
const newer = path.resolve(root, value("nouvelle") ?? (WINDOWS || LINUX ? "dist/bureau-nouvelle" : "dist/bureau"));
const port = Number(value("port") ?? 47990);
/** Sous Windows, un fichier que seule l'ancienne version de l'essai porte : la mise à jour doit le retirer. */
const MARKER = "ancienne-version.txt";

/**
 * Les deux fabrications de l'essai, sous Windows et sous Linux. La nouvelle version est ce qui est déjà fabriqué
 * (dist/bureau : l'installateur, ou l'AppImage), recopié dans un dossier à lui et signé là ; l'ancienne est la même
 * appli, compilée en 0.9.0, qui cherche ses mises à jour sur cette machine. La clé qui signe est tirée ici, sans mot
 * de passe, dans un dossier temporaire : elle ne signe que ce fichier, ne quitte pas la machine, et sa moitié privée
 * est détruite dès la signature faite. Celle de Pécule n'est jamais là.
 */
function fabricate() {
  if (!WINDOWS && !LINUX) stop("« --fabriquer » fait les deux fabrications de l'essai sous Windows et sous Linux ; sur Mac, elles se font à la main, avec la clé de signature (voir l'en-tête de ce script).");
  const made = path.join(root, "dist", "bureau", KIT.archive);
  if (!existsSync(made)) stop(`${made} manque : « node bureau/fabriquer.mjs » fabrique d'abord la version courante.`);
  const tauri = path.join(root, "bureau", "src-tauri");
  const node = (args, env = {}) => {
    const r = spawnSync(process.execPath, args, { cwd: root, stdio: ["ignore", "inherit", "inherit"], env: { ...process.env, ...env } });
    if (r.status !== 0) stop(`node ${args.slice(0, 2).join(" ")} a échoué.`);
  };
  const keys = mkdtempSync(path.join(os.tmpdir(), "pecule-cle-essai-"));
  try {
    const key = path.join(keys, "cle");
    // Rien de ce que l'outil écrit n'est montré : il nomme ses fichiers, et sans « --write-keys » il écrirait la clé.
    const drawn = spawnSync(process.execPath, [path.join(root, "node_modules", "@tauri-apps", "cli", "tauri.js"), "signer", "generate", "--ci", "--write-keys", key], { cwd: tauri, stdio: "ignore" });
    if (drawn.status !== 0 || !existsSync(`${key}.pub`)) stop("La clé de l'essai n'a pas pu être tirée (tauri signer generate).");
    const pubkey = readFileSync(`${key}.pub`, "utf8").trim();
    // La nouvelle version : dist/bureau, ce que le flux joint à ses pièces, n'est pas touché.
    rmSync(newer, { recursive: true, force: true });
    mkdirSync(newer, { recursive: true });
    cpSync(made, path.join(newer, KIT.archive));
    node(["bureau/fabriquer.mjs", "--signer", "--sortie", newer], { TAURI_SIGNING_PRIVATE_KEY: key, TAURI_SIGNING_PRIVATE_KEY_PASSWORD: "" });
    rmSync(key, { force: true });
    if (!existsSync(path.join(newer, KIT.manifest))) stop(`${KIT.manifest} n'a pas été écrit : ${KIT.archive} n'est pas signé.`);
    // L'ancienne version : elle ne croit que cette clé et cherche ses mises à jour ici.
    const config = {
      version: "0.9.0",
      plugins: { updater: { pubkey, endpoints: [`http://127.0.0.1:${port}/${KIT.manifest}`], dangerousInsecureTransportProtocol: true } },
    };
    if (WINDOWS) {
      // … et porte un fichier de plus, que l'installateur de la nouvelle doit retirer.
      const marker = path.join(tauri, "target", "essai-maj", MARKER);
      mkdirSync(path.dirname(marker), { recursive: true });
      writeFileSync(marker, "Ce fichier n'existe que dans l'ancienne version de l'essai des mises à jour.\n");
      config.bundle = { resources: { [`target/essai-maj/${MARKER}`]: MARKER } };
    }
    rmSync(older, { recursive: true, force: true });
    node(["bureau/fabriquer.mjs", "--sans-preparer", "--sans-construire", "--sortie", older, "--config", JSON.stringify(config)]);
    if (!existsSync(path.join(older, KIT.start))) stop("L'ancienne version n'a pas été fabriquée.");
  } finally {
    rmSync(keys, { recursive: true, force: true });
  }
  console.log(`✓ Prêt pour l'essai des mises à jour : ${path.relative(root, older)} (0.9.0) et ${path.relative(root, newer)} (signée pour l'essai).`);
}
if (argv.includes("--fabriquer")) {
  fabricate();
  process.exit(0);
}

for (const f of [path.join(older, KIT.start), path.join(newer, KIT.archive), path.join(newer, KIT.manifest)]) {
  if (!existsSync(f)) stop(`${f} manque : voir l'en-tête de ce script pour les deux fabrications.`);
}
if (WINDOWS) {
  if (!argv.includes("--machine-jetable")) stop("Sous Windows, cet essai installe l'ancienne version de Pécule dans ce compte, pour de vrai, la met à jour, puis la désinstalle : il ne se joue que sur une machine jetable. Si c'en est une, dis-le : --machine-jetable.");
  const found = peculeFound();
  if (found.length) stop(`Ce compte porte déjà Pécule (${found.join(" ; ")}) : l'essai n'y touche pas.`);
}
const manifest = JSON.parse(readFileSync(path.join(newer, KIT.manifest), "utf8"));
const archive = readFileSync(path.join(newer, KIT.archive));

let failures = 0;
const check = (ok, what, detail = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "✓" : "✗"} ${what}${!ok && detail ? ` — ${detail}` : ""}`);
};

// ---------- La page des versions, jouée sur cette machine ----------
/** Ce que la « page des versions » sert : la vraie mise à jour, une archive abîmée, une version qui demande un palier — ou rien pour ce système. */
let served = "vraie";
const releases = http.createServer((req, res) => {
  if (req.url.startsWith(`/${KIT.manifest}`)) {
    // Une version sortie sans l'appli de ce système : sa page n'a pas le fichier que l'appli y cherche.
    if (served === "absente") return void res.writeHead(404).end();
    if (served === "panne") return void res.writeHead(503).end();
    const body = { ...manifest, platforms: { [KIT.platform]: { ...manifest.platforms[KIT.platform], url: `http://127.0.0.1:${port}/${KIT.archive}` } } };
    // L'ancienne appli de l'essai est une 0.9.0 : « depuis » la laisse passer, sauf pour l'essai du palier.
    body.depuis = served === "palier" ? "0.9.5" : "0.1.0";
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(body));
  } else if (req.url.startsWith(`/${KIT.archive}`)) {
    const body = Buffer.from(archive);
    // Un octet changé au milieu : l'archive n'est plus celle que la signature couvre.
    if (served === "abimee") body[Math.floor(body.length / 2)] ^= 0xff;
    res.writeHead(200, { "Content-Type": KIT.type, "Content-Length": body.length }).end(body);
  } else res.writeHead(404).end();
});
await new Promise((resolve) => releases.listen(port, "127.0.0.1", resolve));

// Chemin résolu : le dossier temporaire du Mac passe par un lien, que l'appli et sa mise à jour n'aiment pas.
const work = realpathSync(mkdtempSync(path.join(os.tmpdir(), "pecule-recette-maj-")));
const socket = path.join(work, "recette.sock");
const data = path.join(work, "donnees");
/**
 * L'appli de l'essai. Sur Mac, dépliée dans le dossier de l'essai ; sous Windows, là où son installateur la pose ;
 * sous Linux, son fichier, recopié dans un dossier à lui sous un nom qu'une personne lui donnerait — une espace, un
 * accent : c'est ce fichier-là, sous ce nom-là, que la nouvelle version doit remplacer.
 */
let app = WINDOWS ? null : LINUX ? path.join(work, "appli", "Mon Pécule.AppImage") : path.join(work, "Pécule.app");
const binary = () => (WINDOWS ? path.join(app, "pecule.exe") : LINUX ? app : path.join(app, "Contents", "MacOS", "pecule"));
// En recette, la coque n'installe rien d'elle-même : cet essai, lui, le lui demande (PECULE_RECETTE_MAJ).
const r = recette(socket);
const printOf = (bytes) => createHash("sha256").update(bytes).digest("hex");
/** Sous Linux, l'appli est un fichier : la version en place se reconnaît à son empreinte, l'ancienne ou la nouvelle. */
const PRINTS = LINUX ? new Map([[printOf(readFileSync(path.join(older, KIT.start))), "0.9.0"], [printOf(archive), manifest.version]]) : null;
// Sous Windows, la version qu'un programme porte s'écrit parfois sur quatre nombres : le dernier ne dit rien ici.
const versionOnDisk = () =>
  WINDOWS
    ? fileVersion(binary()).replace(/^(\d+\.\d+\.\d+)\.0$/, "$1")
    : LINUX
      ? existsSync(app) ? PRINTS.get(printOf(readFileSync(app))) ?? "ni l'ancien fichier ni le nouveau" : "aucun fichier"
      : (spawnSync("plutil", ["-extract", "CFBundleShortVersionString", "raw", path.join(app, "Contents", "Info.plist")], { encoding: "utf8" }).stdout ?? "").trim();
const lastUpdate = async () => (await r.journal("maj")).at(-1);
// ---------- Ce que l'essai lit du système, sous Linux : dans « /proc », en octets ----------
/** Les arguments d'un programme, un à un ; aucun s'il n'existe plus. */
const argsOf = (pid) => {
  try {
    return readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0").slice(0, -1);
  } catch {
    return [];
  }
};
/** Le dossier de l'appli que le lanceur a dit à ce programme (« APPDIR ») ; rien d'autre de son environnement n'est lu. */
const appdirOf = (pid) => {
  try {
    return readFileSync(`/proc/${pid}/environ`, "latin1").split("\0").find((line) => line.startsWith("APPDIR="))?.slice("APPDIR=".length).replace(/\/+$/, "") ?? null;
  } catch {
    return null;
  }
};
/** Le fichier d'où tourne un programme, tel que le noyau le dit. */
const programOf = (pid) => {
  try {
    return readlinkSync(`/proc/${pid}/exe`, "latin1");
  } catch {
    return "";
  }
};
const numbers = () => readdirSync("/proc").filter((name) => /^\d+$/.test(name)).map(Number);
/** Les programmes qui tournent depuis ce dossier. */
const programsUnder = (dir) => numbers().filter((pid) => programOf(pid).startsWith(`${dir}/`));
/** Ceux que cet essai a lancés, ou qu'ils ont lancés : leur ligne de commande nomme son dossier. */
const mine = () => numbers().filter((pid) => pid !== process.pid && commandOf(pid).includes(work));
/** Les dossiers où le lanceur d'une AppImage a monté son fichier, tels que le dossier temporaire les nomme. */
const mounts = () => new Set(readdirSync(os.tmpdir(), { encoding: "latin1" }).filter((name) => name.startsWith(".mount_")));
const mountsBefore = LINUX ? mounts() : null;
/** La base de Pécule tourne-t-elle sur ce dossier de données ? */
const baseRuns = () => allCommands().some((line) => line.includes(`--datadir=${path.join(data, "base")}`));
/** Un argument de plus au lancement, qui ne dit pas où l'appli travaille : rouverte après sa mise à jour, elle ne le porte plus. */
const EXTRA = LINUX ? ["--session"] : [];
// L'appli tourne sur ses propres pièces : rien, dans son environnement, ne lui en désigne d'autres.
const plain = { ...process.env, PECULE_COQUE_LANGUE: "fr", PECULE_RECETTE_MAJ: "installer" };
for (const name of ["PECULE_COQUE_NODE", "PECULE_COQUE_MYSQL", "PECULE_COQUE_PECULE"]) delete plain[name];
const session = (ms, what) => until(() => r.jsAsync(`return (await fetch("/api/auth/me")).json()`), ms, what);
const shortcuts = () => {
  const { menu, desk } = shortcutFolders();
  return existsSync(path.join(menu, "Pécule.lnk")) && existsSync(path.join(desk, "Pécule.lnk"));
};

let shell = null;
function launch() {
  rmSync(socket, { force: true });
  shell = spawn(binary(), ["--recette", socket, "--donnees", data, ...EXTRA], { env: plain, stdio: "ignore" });
  return socketOpen(socket, shell);
}
/**
 * Sous Linux : l'appli cherche une mise à jour là où elle ne peut pas remplacer son fichier. Rend ce qu'elle en dit
 * — « à la main », attendu ; ou ce qu'elle a fait à la place, que le contrôle dira — et, sous `questions`, ce
 * qu'elle a demandé en chemin : rien, puisqu'il n'y a rien à accepter.
 */
async function withoutFile(pilot, what) {
  const [before, asked] = [(await pilot.journal("maj")).length, (await pilot.journal("dialogue")).length];
  await pilot.ask({ menu: "maj" });
  const note = await until(async () => (await pilot.journal("maj")).slice(before).find((j) => ["a-la-main", "installee", "echec"].includes(j.maj)) ?? null, 240_000, `${what} : l'appli ne dit rien de la version qu'elle a trouvée`);
  // Ce qu'elle dit est montré dans une fenêtre du système, notée un instant après : tout ce qui est noté d'autre est une question.
  const shown = await until(async () => { const all = (await pilot.journal("dialogue")).slice(asked); return all.some((d) => d.dialogue === note.texte) ? all : null; }, 10_000, "").catch(() => null);
  return { ...note, questions: shown ? shown.filter((d) => d.dialogue !== note.texte).map((d) => d.dialogue) : ["(ce que l'appli dit n'a pas été montré)"] };
}
/**
 * L'appli revient-elle d'elle-même dans la nouvelle version ? Sur Mac, elle se remplace et se rouvre. Sous Windows,
 * elle s'en va en lançant l'installateur, qui la rouvre quand il a fini — avec les mêmes arguments, donc sur le
 * même socket de recette. Si l'installateur a fini (Windows connaît la nouvelle version) et que rien ne revient,
 * c'est dit, sans attendre le délai entier. Sous Linux, elle met le nouveau fichier à la place du sien et s'y
 * relance sur place : le même programme, sur le même socket.
 */
async function reopened() {
  const deadline = Date.now() + 600_000;
  let installedAt = 0;
  while (Date.now() < deadline) {
    if ((await r.state().catch(() => null))?.version === manifest.version) return true;
    if (WINDOWS) {
      if (!installedAt && installedApp()?.version === manifest.version) installedAt = Date.now();
      if (installedAt && Date.now() - installedAt > 150_000) return false;
    }
    await sleep(WINDOWS ? 1000 : 200);
  }
  throw new Error("délai dépassé : l'appli ne revient pas dans la nouvelle version, et rien ne dit qu'elle est installée");
}

try {
  if (WINDOWS) {
    const code = await again(path.join(older, KIT.start), ["/S"], process.env, 600_000);
    app = installedApp()?.dossier ?? null;
    if (code !== 0 || !app) throw new Error(`l'ancienne version ne s'installe pas (code ${code})`);
  } else if (LINUX) {
    mkdirSync(path.dirname(app));
    copyFileSync(path.join(older, KIT.start), app);
    // Les droits que la personne a donnés à son fichier, et à elle seule : la nouvelle version doit les reprendre.
    chmodSync(app, 0o700);
  } else spawnSync("ditto", ["-x", "-k", path.join(older, KIT.start), work]);
  check(versionOnDisk() === "0.9.0", "l'appli de départ est l'ancienne (0.9.0)", versionOnDisk());
  if (WINDOWS) check(existsSync(path.join(app, MARKER)) && shortcuts(), "… installée dans le compte, avec ses raccourcis et un fichier que la nouvelle version n'a plus", `${MARKER} : ${existsSync(path.join(app, MARKER))} ; raccourcis : ${shortcuts()}`);
  await launch();
  // Dossier neuf : l'appli demande d'abord où vivront les données.
  await until(async () => (await r.state()).statut.choix, 60_000, "la question du premier lancement n'est pas posée");
  await until(async () => (await r.js(`!!document.getElementById("ici-bouton") && !document.getElementById("choix").hidden`)) === true, 30_000, "l'écran de démarrage ne montre pas la question");
  await r.js(`(location.assign("pecule-action://choisir?lieu=ici"), 1)`);
  await until(async () => (await r.state()).origine, 300_000, "Pécule n'est pas prêt");
  check((await r.state()).version === "0.9.0", "elle se dit en 0.9.0");

  // Un foyer et une session, pour voir qu'ils traversent la mise à jour.
  await r.waitText("Bienvenue dans Pécule");
  await r.js("(localStorage.clear(), 1)");
  await r.fill("Ton prénom", "Alex");
  await r.press("Créer le foyer", async () => (await r.mainPath()) === "/inscription", "le foyer ne se crée pas");
  await r.press("Plus tard", async () => ((await r.mainPath()) ?? "").startsWith("/bienvenue"), "la présentation ne s'ouvre pas");

  // ---------- 0. Une page des versions qui répond autre chose qu'une version : ni « à jour », ni la connexion ----------
  // Un fichier absent (la dernière version n'a rien pour cette appli), puis un service en panne : la recherche n'a
  // rien pu lire, elle le dit — sans prétendre que Pécule est à jour, ni renvoyer à une connexion qui marche.
  for (const [answer, what] of [["absente", "un fichier absent"], ["panne", "un service en panne"]]) {
    served = answer;
    const before = (await r.journal("maj")).length;
    await r.ask({ menu: "maj" });
    const said = await until(async () => { const notes = (await r.journal("maj")).slice(before).filter((j) => UPDATE_SEARCHED.includes(j.maj)); return notes.at(-1) ?? null; }, 30_000, `${what} à la page des versions ne fait rien dire`);
    check(
      said.maj === "sans-reponse" && /versions/.test(said.texte) && !/connexion|à jour\./.test(said.texte) && said.texte.includes("0.9.0") && versionOnDisk() === "0.9.0",
      `${what} à la page des versions : l'appli dit qu'elle n'a pas pu la lire, sans parler de connexion ni se dire à jour, et rien ne s'installe`,
      `${said.maj} : ${said.texte}`,
    );
  }
  let said;

  // ---------- 1. Une version qui demande un palier : rien ne s'installe ----------
  served = "palier";
  await r.ask({ menu: "maj" });
  said = await until(async () => ((await lastUpdate())?.maj === "palier" ? lastUpdate() : null), 30_000, "le palier n'est pas dit");
  check(said.texte.includes(manifest.version) && said.texte.includes("0.9.5") && versionOnDisk() === "0.9.0", "une version qui demande un palier : l'appli le dit et ne s'installe pas", said.texte);

  // ---------- 2. Une archive abîmée : la signature ne la couvre pas, l'appli la refuse et reprend ----------
  served = "abimee";
  await r.ask({ menu: "maj" });
  said = await until(async () => ((await lastUpdate())?.maj === "echec" ? lastUpdate() : null), 180_000, "l'archive abîmée n'est pas refusée");
  check(versionOnDisk() === "0.9.0", "une archive abîmée est refusée : l'appli en place n'est pas touchée", (await r.journal("maj")).map((j) => j.detail ?? j.maj).join(" | "));
  await until(async () => (await r.state()).origine, 120_000, "Pécule ne reprend pas après une mise à jour refusée");
  const still = await session(30_000, "la page ne reprend pas");
  check(still.user?.name === "Alex", "… et Pécule reprend, session comprise");

  // ---------- 2 bis. Sous Linux : là où l'appli ne peut pas remplacer son fichier, elle le dit et ne touche à rien ----------
  if (LINUX) {
    served = "vraie";
    const folder = path.dirname(app);
    const untouched = async () => versionOnDisk() === "0.9.0" && readdirSync(folder).length === 1 && !!(await r.state()).origine && baseRuns();
    const byHand = (note) => note.maj === "a-la-main" && note.texte.includes(manifest.version) && note.texte.includes("pecule.org") && note.questions.length === 0;
    const told = (note) => `${note.maj} : ${note.texte ?? note.detail ?? ""} ; questions posées : ${note.questions.join(" | ") || "aucune"} ; fichier en place : ${versionOnDisk()} ; dossier : ${readdirSync(folder).join(", ")} ; base : ${baseRuns()}`;

    // Rangée dans un dossier où le compte n'écrit pas : la question n'est même pas posée, la base n'est pas arrêtée.
    if (process.getuid() === 0) check(false, "rangée dans un dossier où le compte n'écrit pas, l'appli dit comment prendre la nouvelle version", "l'essai tourne sous le compte « root », à qui aucun dossier n'est fermé : ce contrôle ne peut pas s'y jouer");
    else {
      chmodSync(folder, 0o555);
      try {
        said = await withoutFile(r, "dans un dossier où le compte n'écrit pas");
      } finally {
        chmodSync(folder, 0o755);
      }
      check(byHand(said) && (await untouched()), "rangée dans un dossier où le compte n'écrit pas, l'appli dit qu'une version est là et comment la prendre : ni question, ni base arrêtée, ni fichier touché", told(said));
    }

    // Son fichier renommé pendant qu'elle est ouverte : il n'est plus là où elle le remplacerait.
    const elsewhere = path.join(folder, "Rangé autrement.AppImage");
    renameSync(app, elsewhere);
    try {
      said = await withoutFile(r, "son fichier renommé pendant qu'elle est ouverte");
    } finally {
      renameSync(elsewhere, app);
    }
    check(byHand(said) && (await untouched()), "son fichier renommé pendant qu'elle est ouverte, de même : rien n'est écrit à l'ancien nom", told(said));

    // Dépliée dans un dossier, et lancée d'un terminal qu'une autre AppImage a ouvert : elle hérite du fichier de
    // celle-ci (« APPIMAGE »), qui n'est pas le sien — elle ne le remplace pas, ni son propre programme.
    const loose = path.join(work, "depliee");
    mkdirSync(loose);
    const unfolded = spawnSync(app, ["--appimage-extract"], { cwd: loose, stdio: "ignore", timeout: 600_000 });
    const run = path.join(loose, "squashfs-root", "AppRun");
    if (unfolded.status !== 0 || !existsSync(run)) throw new Error(`l'AppImage ne se déplie pas (« --appimage-extract » : ${unfolded.error?.message ?? `code ${unfolded.status}`})`);
    const program = path.join(loose, "squashfs-root", "usr", "bin", "pecule");
    const programBefore = printOf(readFileSync(program));
    const DECOY = "Le fichier d'une autre appli : l'essai des mises à jour de Pécule contrôle qu'il n'est pas touché.\n";
    const decoy = path.join(work, "Une autre appli.AppImage");
    writeFileSync(decoy, DECOY, { mode: 0o755 });
    const [socket2, data2] = [path.join(loose, "recette.sock"), path.join(loose, "donnees")];
    const other = spawn(run, ["--recette", socket2, "--donnees", data2], { env: { ...plain, APPIMAGE: decoy }, stdio: "ignore" });
    const gone = new Promise((resolve) => other.once("exit", resolve));
    try {
      await socketOpen(socket2, other);
      const r2 = recette(socket2);
      await until(async () => (await r2.state()).statut.choix, 60_000, "l'appli dépliée ne pose pas la question du premier lancement");
      const heard = await withoutFile(r2, "dépliée dans un dossier");
      const intact = readFileSync(decoy, "utf8") === DECOY && printOf(readFileSync(program)) === programBefore && (await r2.state()).version === "0.9.0";
      check(byHand(heard) && intact, "dépliée dans un dossier, avec le fichier d'une autre appli reçu en héritage (« APPIMAGE ») : elle dit comment prendre la nouvelle version, et ne remplace ni ce fichier ni son propre programme", `${heard.maj} : ${heard.texte ?? heard.detail ?? ""} ; questions posées : ${heard.questions.join(" | ") || "aucune"} ; fichier de l'autre appli intact : ${readFileSync(decoy, "utf8") === DECOY} ; programme intact : ${printOf(readFileSync(program)) === programBefore}`);
      await r2.ask({ quitter: true }).catch(() => undefined);
      await Promise.race([gone, sleep(60_000)]);
    } finally {
      if (other.exitCode === null && other.signalCode === null) other.kill("SIGKILL");
    }
    check((await untouched()) && (await session(30_000, "la page ne répond plus")).user?.name === "Alex", "… et pendant tout cela, le Pécule ouvert est resté ouvert, session comprise");
  }

  // ---------- 3. La vraie mise à jour ----------
  served = "vraie";
  // L'appli d'avant : son numéro, et l'instant de son lancement — son numéro seul peut être redonné à un autre.
  const [before, bornBefore] = [shell.pid, bornAt(shell.pid)];
  // Sous Linux : d'où tourne l'appli avant sa mise à jour, et ce que sa ligne de commande porte.
  const [mountedBefore, argsBefore] = LINUX ? [appdirOf(before), argsOf(before)] : [null, []];
  const t0 = Date.now();
  // Par le bouton « Mettre à jour » des réglages, cette fois : la page le demande à sa fenêtre, sans seconde question.
  await r.ask({ dialogues: false });
  await r.js(`(location.assign("pecule-action://maj"), 1)`);
  // L'appli se remplace et se rouvre : son socket revient, avec la nouvelle version.
  const back = await reopened();
  check(back, `l'appli s'est mise à jour et rouverte en ${manifest.version} (${((Date.now() - t0) / 1000).toFixed(0)} s)`, "la nouvelle version est installée, mais l'installateur n'a pas rouvert l'appli");
  // Rouverte ici si elle ne l'a pas été : la suite dit ce que vaut la version installée.
  if (!back) await launch();
  check(versionOnDisk() === manifest.version, "l'appli en place est la nouvelle", versionOnDisk());
  if (WINDOWS) {
    const known = installedApp();
    check(known?.version === manifest.version && known.dossier.toLowerCase() === app.toLowerCase() && shortcuts(), "Windows la connaît à sa nouvelle version, au même endroit, et ses raccourcis sont restés", `${JSON.stringify(known)} ; raccourcis : ${shortcuts()}`);
    check(!existsSync(path.join(app, MARKER)), "ce que l'ancienne version avait posé, et que la nouvelle n'a plus, est retiré");
  } else if (LINUX) {
    // Elle s'est relancée sur place : le même programme pour le système, depuis le nouveau fichier, monté ailleurs.
    const [mountedAfter, from] = [appdirOf(before), programOf(before)];
    check(
      !!mountedBefore && !!mountedAfter && mountedAfter !== mountedBefore && from.startsWith(`${mountedAfter}/`),
      "elle s'est relancée sur place — le même programme pour le système —, depuis le nouveau fichier, que son lanceur a monté ailleurs",
      `avant : ${mountedBefore} ; après : ${mountedAfter} ; programme : ${from || "aucun, sous ce numéro"}`,
    );
    // Rouverte, elle ne porte que ce qui dit où elle travaille : le reste de sa ligne de commande a déjà servi.
    check(
      argsBefore.includes(EXTRA[0]) && JSON.stringify(argsOf(before).slice(1)) === JSON.stringify(["--recette", socket, "--donnees", data]),
      "… avec ce qui dit où elle travaille, et rien d'autre de sa ligne de commande",
      `avant : ${argsBefore.slice(1).join(" ")} ; après : ${argsOf(before).slice(1).join(" ")}`,
    );
    // L'ancien fichier n'a plus de nom, mais il reste monté tant qu'un programme le tient : plus aucun ne le doit.
    const freed = await until(() => !mounts().has(path.basename(mountedBefore ?? "")) && programsUnder(mountedBefore ?? "").length === 0, 30_000, "").then(() => true, () => false);
    check(freed, "l'ancien fichier n'est plus monté, et plus aucun programme n'en tourne", `monté : ${mounts().has(path.basename(mountedBefore ?? ""))} ; programmes : ${programsUnder(mountedBefore ?? "").map((pid) => `${pid} ${programOf(pid)}`).join(", ")}`);
    const rights = (statSync(app).mode & 0o777).toString(8);
    check(rights === "700" && readdirSync(path.dirname(app)).join(" | ") === path.basename(app), "le nouveau fichier porte le nom et les droits de l'ancien, et rien ne reste à côté de lui", `droits : ${rights} ; dossier : ${readdirSync(path.dirname(app)).join(" | ")}`);
  } else check(spawnSync("codesign", ["--verify", "--strict", app]).status === 0, "sa signature est intacte");
  await until(async () => (await r.state()).origine, 300_000, "Pécule ne redémarre pas après la mise à jour");
  const after = await session(60_000, "la page ne répond pas après la mise à jour");
  check(after.user?.name === "Alex", "le foyer et la session ont traversé la mise à jour", JSON.stringify(after).slice(0, 120));
  // Sous Linux, c'est le même programme, relancé sur place : ce qui précède dit qu'il ne tient plus rien de l'ancien.
  // Elle est partie si plus aucun processus ne porte son numéro, ou si celui qui le porte a été lancé à un autre
  // instant : le système l'a redonné. Sans l'instant relevé avant, rien ne se décide — le contrôle échoue.
  if (!LINUX) check(!!bornBefore && bornAt(before) !== bornBefore, "l'ancienne appli n'est plus là", `lancée : ${bornBefore || "instant non relevé"} ; sous son numéro : ${bornAt(before)} ${commandOf(before).slice(0, 200)}`);

  // ---------- 4. La nouvelle appli cherche à son tour : sur la vraie page des versions, cette fois ----------
  // Si la page porte une version plus récente que celle de l'essai — une branche en retard sur la dernière
  // publication —, l'appli la trouve : la question est refusée, rien de vrai ne s'installe ici.
  await r.ask({ dialogues: false });
  await r.ask({ menu: "maj" });
  said = await until(async () => (UPDATE_SEARCHED.includes((await lastUpdate())?.maj) ? lastUpdate() : null), 60_000, "la nouvelle appli ne dit rien de sa recherche");
  check(true, `une nouvelle recherche, sur la page des versions de GitHub, répond sans rien casser (« ${said.maj} »)`);
} catch (e) {
  failures++;
  console.error(`✗ ${e instanceof Error ? e.message.split("\n")[0] : e}`);
  // Ce que la coque a noté, pour comprendre.
  const seen = await r.state().catch(() => null);
  if (seen) console.error(`  version ${seen.version}, statut ${JSON.stringify(seen.statut?.titre)}, journal : ${JSON.stringify(seen.journal).slice(0, 1500)}`);
  else console.error("  la coque ne répond plus");
} finally {
  await r.ask({ quitter: true }).catch(() => undefined);
  if (WINDOWS) {
    // L'essai ne laisse rien de lui : l'appli fermée, puis désinstallée — sous Windows, il l'avait installée.
    if (app) {
      await until(() => runningFrom(app).length === 0, 90_000, "l'appli ne se ferme pas").catch(() => undefined);
      stopFrom(app);
    }
    const left = installedApp();
    if (left && existsSync(path.join(left.dossier, "uninstall.exe"))) {
      await again(path.join(left.dossier, "uninstall.exe"), ["/S"], process.env, 120_000);
      await until(() => !installedApp() && !existsSync(left.dossier), 300_000, "la désinstallation de fin d'essai ne se termine pas").catch(() => undefined);
    }
  } else if (LINUX) {
    // L'essai ne laisse rien de lui, ni programme ni fichier monté — sans « pkill », que toute machine n'a pas : ce
    // qu'il a lancé se reconnaît à son dossier, dans « /proc ».
    await until(() => mine().length === 0, 100_000, "").catch(() => undefined);
    const stayed = mine().map((pid) => `${pid} ${commandOf(pid).slice(0, 120)}`);
    for (const pid of mine()) {
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        // Parti entre-temps.
      }
    }
    const mounted = await until(() => [...mounts()].every((name) => mountsBefore.has(name)), 30_000, "").then(() => [], () => [...mounts()].filter((name) => !mountsBefore.has(name)));
    check(stayed.length === 0 && mounted.length === 0, "quittée, l'appli ne laisse ni programme ni fichier monté", `programmes : ${stayed.join(" ; ") || "aucun"} ; montages : ${mounted.join(", ") || "aucun"}`);
    // Un dossier resté fermé en écriture (un essai coupé au mauvais instant) ne se retirerait pas.
    if (existsSync(path.dirname(app))) chmodSync(path.dirname(app), 0o755);
  } else {
    await sleep(4000);
    spawnSync("pkill", ["-f", `${app}/Contents/MacOS/pecule`]);
    // L'appli de l'essai ne reste pas, pour le système, celle qui répond au schéma d'adresse de Pécule.
    forgetApp(app);
  }
  releases.closeAllConnections();
  releases.close();
  if (argv.includes("--garder")) console.log(`Dossier gardé : ${work}`);
  else rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  if (WINDOWS) {
    const remains = peculeFound();
    check(remains.length === 0, "l'essai ne laisse rien de Pécule dans ce compte", remains.join(" ; "));
  }
}
console.log(failures ? `\n${failures} contrôle(s) en échec` : "\nTout est bon.");
process.exit(failures ? 1 : 0);
