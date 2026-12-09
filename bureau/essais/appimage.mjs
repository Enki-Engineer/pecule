#!/usr/bin/env node
// Essai de l'AppImage de Pécule : le fichier tel qu'il sort de la fabrication, sur une machine Linux qui n'a rien
// installé pour lui — ni GTK, ni WebKitGTK, ni GStreamer. La recette de la fenêtre (fenetre.mjs) et la fenêtre
// ouverte sur un Pécule en ligne (enligne.mjs) se jouent sur lui par « --appli <fichier> » ; cet essai contrôle ce
// qui tient au fichier lui-même.
//
//   node bureau/essais/appimage.mjs --appimage dist/bureau/Pecule-linux-x86_64.AppImage [--sans-graphique] [--garder]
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
//      ne se monte ; les licences de l'appli et la notice de chaque paquet sont dans le dossier déplié.
//
// « --sans-graphique » : seulement ce que l'appli fait sur une machine qui n'a pas de quoi dessiner à l'écran
// (`LINUX_GRAPHICS`) — elle le dit, nomme ce qui manque et s'arrête, sans rien lancer. L'essai échoue si la machine
// porte ces bibliothèques : il ne peut pas se jouer, et ne se saute pas.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { accessSync, closeSync, constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, readlinkSync, readSync, realpathSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { recette, sleep, socketOpen, until } from "./lib/coque.mjs";
import { allCommands, LINUX } from "./lib/systeme.mjs";
import { LINUX_GRAPHICS, LINUX_SYSTEM_LIBS } from "../../src/lib/desktop.ts";

const argv = process.argv.slice(2);
const value = (name) => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1] : undefined);
if (argv.includes("--help") || !value("appimage")) {
  console.log("node bureau/essais/appimage.mjs --appimage <Pecule-linux-x86_64.AppImage> [--sans-graphique] [--garder]");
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

/** Les dossiers où le lanceur d'une AppImage a monté son fichier, tels que le dossier temporaire les nomme. */
const mounts = () => new Set(readdirSync(os.tmpdir(), { encoding: "latin1" }).filter((name) => name.startsWith(".mount_")));

let n = 0;
/**
 * Un lancement comme le premier d'une personne : la question, « Créer mon Pécule ici », la première page. Rend ce
 * que le programme dit de lui, une fois l'appli quittée : d'où il tournait, et ce qu'il laisse.
 */
async function launched(program, what) {
  const dir = path.join(work, `lancement-${++n}`);
  mkdirSync(dir);
  const [socket, data, log] = [path.join(dir, "recette.sock"), path.join(dir, "donnees"), path.join(dir, "sortie.log")];
  const out = openSync(log, "a");
  const t0 = Date.now();
  const before = mounts();
  const shell = spawn(program, ["--recette", socket, "--donnees", data], { env: { ...process.env, PECULE_COQUE_LANGUE: "fr" }, stdio: ["ignore", out, out] });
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
    // Ce que le lanceur a posé pour la coque : le dossier de l'appli. Rien d'autre de son environnement n'est lu.
    const env = Object.fromEntries(readFileSync(`/proc/${shell.pid}/environ`, "latin1").split("\0").filter(Boolean).map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]));
    facts.appdir = env.APPDIR?.replace(/\/+$/, "") ?? null;
    facts.exe = readlinkSync(`/proc/${shell.pid}/exe`, "latin1");
    facts.cwd = readlinkSync(`/proc/${shell.pid}/cwd`, "latin1");
    facts.base = allCommands().some((line) => line.includes(`--datadir=${path.join(data, "base")}`));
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
    const open = await launched(path.join(tree, "AppRun"), "déplié");
    check(!open.error && open.base && open.appdir === tree && open.exe === `${tree}/usr/bin/pecule` && open.cwd === `${tree}/usr` && open.end === 0 && open.left.length === 0 && open.mounts.length === 0, "dépliée, l'appli se lance par son « AppRun », sans rien monter, et se quitte sans rien laisser", told(open));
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
