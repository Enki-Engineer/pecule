#!/usr/bin/env node
// L'installateur de l'appli pour Windows joué avec ses fenêtres, page par page, sans personne devant l'écran : ce
// que voit celui qui double-clique sur « Pecule-windows-setup.exe », puis sur « Désinstaller » dans Windows. Chaque
// page est décrite, gardée en image, et passée par son bouton par défaut (bureau/essais/lib/pages.ps1).
//
// « installateur.mjs » joue les mêmes gestes sans fenêtre (« /S ») : ni ses pages, ni ses questions, ni les
// contrôles que le modèle de l'installateur ne fait qu'avec elles. Les deux défauts relevés le 05/12/2026 ne se
// voyaient que par ici : une désinstallation arrêtée sur « Autorisations insuffisantes pour fermer Pécule », quelques
// secondes après une installation, et un désinstallateur qui demandait d'abord sa langue, en anglais.
//
// Il installe et désinstalle réellement : il ne se joue que sur une machine jetable, et on le lui dit
// (« --machine-jetable »). Il refuse un compte où un Pécule est installé, ou qui en porte les données, et retire ce
// qu'il a posé.
//
//   node bureau/fabriquer.mjs                                 fabrique dist/bureau/Pecule-windows-setup.exe
//   node bureau/essais/pages.mjs --machine-jetable [--installateur <Pecule-windows-setup.exe>] [--captures <dossier>]
//                                [--ancienne <installateur d'une version plus ancienne>]
//
// Avec l'installateur d'une version plus ancienne — celui de l'essai des mises à jour (« maj.mjs --fabriquer »,
// dist/bureau-ancienne), pris d'office s'il est là —, la mise à niveau à la main est jouée aussi : l'ancienne en
// place, la nouvelle posée par ses fenêtres, comme le fait qui a téléchargé son installateur.
//
// Ce qui n'est pas joué ici : un autre dossier choisi sur la page, « Annuler », et l'installateur regardé par
// quelqu'un — son allure se relit sur les images.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WINDOWS_APP_FOLDER } from "../../src/lib/desktop.ts";
import { again, recette, sleep, socketOpen, until } from "./lib/coque.mjs";
import { clearToasts, forgetInstallerLanguage, forgetLogin, installedApp, installerLanguage, installerPages, loginCommand, pageLine, peculeFound, runningFrom, schemeCommand, setLogin, shortcutFolders, stopFrom, toastsOf, WINDOWS } from "./lib/systeme.mjs";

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
/** L'installateur d'une version plus ancienne, pour la mise à niveau par les fenêtres : joué s'il est là. */
const older = path.resolve(root, value("ancienne") ?? "dist/bureau-ancienne/Pecule-windows-setup.exe");
if (!argv.includes("--machine-jetable")) refuse("Cet essai installe Pécule dans ce compte, puis le désinstalle, pour de vrai : il ne se joue que sur une machine jetable. Si c'en est une, dis-le : --machine-jetable.");
const found = peculeFound();
if (found.length) refuse(`Ce compte porte déjà Pécule (${found.join(" ; ")}) : l'essai n'y touche pas.`);

const version = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).version;
const conf = JSON.parse(readFileSync(path.join(root, "bureau", "src-tauri", "tauri.conf.json"), "utf8"));
const windowsConf = JSON.parse(readFileSync(path.join(root, "bureau", "src-tauri", "tauri.windows.conf.json"), "utf8"));
const nsis = windowsConf.bundle.windows.nsis;
/** La mention au pied de chaque page : le modèle la recopie telle quelle, dans les cinq langues. */
const footer = windowsConf.bundle.copyright ?? conf.bundle.copyright;
const NAME = conf.productName;
const identifier = conf.identifier;
const expected = path.join(process.env.LOCALAPPDATA, WINDOWS_APP_FOLDER);
const household = path.join(process.env.APPDATA, "Pecule");
/** Ce que la fenêtre garde hors du foyer — sa session, son cache : ce que vise la case du désinstallateur. */
const webData = [path.join(process.env.LOCALAPPDATA, identifier), path.join(process.env.APPDATA, identifier)];
/** Un témoin posé parmi elles : la case ne se juge pas à ce que la fenêtre a eu le temps d'y écrire. */
const witness = path.join(webData[0], "temoin-de-l-essai.txt");
const lay = () => (mkdirSync(webData[0], { recursive: true }), writeFileSync(witness, "essai de l'installateur\n"));
const SHORTCUT = `${NAME}.lnk`;
const work = realpathSync(mkdtempSync(path.join(os.tmpdir(), "pecule-recette-pages-")));
const out = path.resolve(value("captures") ?? path.join(work, "images"));
mkdirSync(out, { recursive: true });

let failures = 0;
const check = (ok, what, detail = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "✓" : "✗"} ${what}${!ok && detail ? ` — ${detail}` : ""}`);
};
const note = (what) => console.log(`  (${what})`);
const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
const run = (file, args, limit) => again(file, args, process.env, limit);
const leftIn = (dir) => {
  try {
    return readdirSync(dir).slice(0, 12).join(", ") || "un dossier vide";
  } catch {
    return "absent";
  }
};
const shortcuts = () => {
  const { menu, desk } = shortcutFolders();
  return { menu: existsSync(path.join(menu, SHORTCUT)), desk: existsSync(path.join(desk, SHORTCUT)) };
};
const appRuns = (dir) => runningFrom(dir).some((program) => program.toLowerCase().endsWith("\\pecule.exe"));
const kept = () => existsSync(path.join(household, "base")) && existsSync(path.join(household, "fenetre.json"));

// ---------- Les mots de l'installateur, tels que le dépôt les écrit ----------
// NSIS note la langue de l'installateur par son numéro (1036 : le français) ; ses textes sont ceux du dépôt
// (windows/langues/, « customLanguageFiles »). Ce que montre une page se compare donc à ce que le dépôt écrit.
const LANGUAGES = { 1036: "French", 1033: "English", 1031: "German", 1040: "Italian", 1034: "Spanish" };
const flat = (text) => text.replace(/\s+/g, " ").trim();
function wordsOf(number) {
  const file = nsis.customLanguageFiles?.[LANGUAGES[number]];
  if (!file) return null;
  const said = {};
  for (const [, key, text] of readFileSync(path.join(root, "bureau", "src-tauri", file), "utf8").matchAll(/^LangString (\w+) \$\{LANG_\w+\} "(.*)"$/gm)) {
    said[key] = flat(text.replaceAll("$\\r", "").replaceAll("$\\n", "\n").replaceAll('$\\"', '"').replaceAll("{{product_name}}", NAME).replaceAll("${PRODUCTNAME}", NAME).replaceAll("${VERSION}", version));
  }
  return said;
}

/** Joue un programme d'installation avec ses fenêtres, et dit ses pages une à une. */
function play(program, name, options) {
  const said = installerPages(program, path.join(out, name), options);
  console.log(`\n— ${name} : ${said.pages.length} page(s) en ${said.end?.secondes ?? "?"} s`);
  for (const page of said.pages) console.log(`  ${pageLine(page, said.pressed)}`);
  for (const error of said.errors.slice(0, 6)) console.log(`  [pages.ps1] ${error}`);
  return said;
}
/** Allé au bout : des pages, le programme sorti sans erreur, aucune fenêtre qu'il ait fallu arrêter. */
const through = (said) => said.pages.length > 0 && said.end?.sorti === true && said.end.code === 0 && said.end.restes.length === 0;
const ending = (said) => JSON.stringify(said.end ?? said.errors.slice(0, 3));
/** Les fenêtres qui ne portent pas le nom de l'appli : « Installer Language », une boîte venue d'ailleurs. */
const strangers = (said) => said.pages.filter((page) => !page.titre.includes(NAME)).map((page) => `« ${page.titre.trim()} »`);
const texts = (said) => said.pages.flatMap((page) => page.elements.map((e) => e.texte));

const socket = path.join(work, "recette.sock");
const r = recette(socket);
let shell = null;
let dir = expected;
try {
  // ---------- 1. L'installateur, ses pages une à une ----------
  forgetInstallerLanguage();
  let said = play(setup, "installer");
  let app = installedApp();
  check(through(said) && !!app, "l'installateur, joué avec ses fenêtres, installe l'appli", `${ending(said)} ; ${JSON.stringify(app)}`);
  if (!app) throw new Error("l'appli n'est pas installée");
  dir = app.dossier;
  const exe = path.join(dir, "pecule.exe");
  check(strangers(said).length === 0, "… chacune de ses fenêtres porte le nom de l'appli", strangers(said).join(", "));
  check(texts(said).some((text) => text.trim() === footer), `… et le pied de ses pages, la mention que le dépôt lui donne, sans un mot d'une langue (« ${footer} »)`, texts(said).filter((text) => text.includes(NAME)).slice(0, 4).join(" | "));
  check(same(dir, expected) && app.version === version, `… dans le dossier du compte, sous un nom sans accent, à sa version (${version})`, JSON.stringify(app));
  check(shortcuts().menu && shortcuts().desk && schemeCommand() === `"${exe}" "%1"`, "… avec ses raccourcis du menu Démarrer et du bureau, et « pecule:// » remis à l'appli", `${JSON.stringify(shortcuts())} ; ${schemeCommand()}`);
  const language = Number(installerLanguage());
  const words = wordsOf(language);
  check(!!words, "il a pris une des cinq langues de Pécule, et l'a notée pour son désinstallateur", `langue notée : ${installerLanguage() || "aucune"}`);
  if (words) note(`langue de l'installateur : ${LANGUAGES[language]}`);
  // « Fermer », sur la dernière page, lance l'appli quand sa case est cochée — elle l'est d'office.
  const launched = await until(() => appRuns(dir), 20_000, "").then(() => true, () => false);
  note(launched ? "la dernière page a lancé l'appli" : "la dernière page n'a pas lancé l'appli");
  if (launched) {
    const code = await run(exe, ["--quitter"], 150_000);
    check(code === 0 && !appRuns(dir), "l'appli lancée par la dernière page se ferme quand on le lui demande", `code ${code} ; ${runningFrom(dir).join(", ")}`);
  }

  // ---------- 2. Un foyer, pour que l'appli ait des données ----------
  const plain = { ...process.env, PECULE_COQUE_LANGUE: "fr" };
  for (const name of ["PECULE_COQUE_NODE", "PECULE_COQUE_MYSQL", "PECULE_COQUE_PECULE"]) delete plain[name];
  shell = spawn(exe, ["--recette", socket], { env: plain, stdio: "ignore" });
  shell.exited = new Promise((resolve) => shell.once("exit", (code) => resolve(code)));
  await socketOpen(socket, shell);
  await until(async () => (await r.state()).statut.choix, 60_000, "la question du premier lancement n'est pas posée");
  await r.press("Créer mon Pécule ici", async () => !(await r.state()).statut.choix, "le choix « sur cet ordinateur » ne se fait pas");
  await until(async () => (await r.state()).origine, 300_000, "Pécule n'est pas prêt");
  await r.waitText("Bienvenue dans Pécule");
  await r.js("(localStorage.clear(), 1)");
  await r.fill("Ton prénom", "Alex");
  await r.press("Créer le foyer", async () => (await r.mainPath()) === "/inscription", "le foyer ne se crée pas");
  check(existsSync(path.join(household, "base")), "l'appli installée par ses fenêtres s'ouvre, et un foyer s'y crée", leftIn(household));

  // ---------- 3. L'installateur relancé pendant que l'appli est ouverte ----------
  said = play(setup, "reinstaller");
  const ended = await Promise.race([shell.exited, sleep(20_000).then(() => "toujours là")]);
  app = installedApp();
  check(through(said) && strangers(said).length === 0 && !!app, "relancé pendant que l'appli est ouverte, l'installateur va au bout et la remet en place", `${ending(said)} ; ${strangers(said).join(", ")} ; ${JSON.stringify(app)}`);
  check(ended === 0, "… l'appli s'est fermée d'elle-même, sans être arrêtée d'office", `fin de l'appli : ${ended}`);
  if (words) check(texts(said).includes(words.appRunningOkKill), "… après l'avoir demandé, dans les mots du dépôt", `attendu : ${words.appRunningOkKill}`);
  const relaunched = await until(() => appRuns(dir), 20_000, "").then(() => true, () => false);
  note(relaunched ? "la dernière page a relancé l'appli" : "la dernière page n'a pas relancé l'appli");
  if (relaunched) {
    const code = await run(exe, ["--quitter"], 150_000);
    check(code === 0 && !appRuns(dir), "… et l'appli relancée se ferme quand on le lui demande", `code ${code}`);
  }
  check(kept(), "les données du foyer n'ont pas bougé", leftIn(household));

  // ---------- 4. Le désinstallateur, sa case cochée ----------
  lay();
  said = play(path.join(dir, "uninstall.exe"), "desinstaller", { tick: words?.deleteAppData ?? NAME, limit: 120 });
  await until(() => !installedApp() && !existsSync(dir), 60_000, "").catch(() => undefined);
  check(through(said) && strangers(said).length === 0, "le désinstallateur, joué avec ses fenêtres, va au bout", `${ending(said)} ; ${strangers(said).join(", ")}`);
  check(!installedApp() && !existsSync(dir) && schemeCommand() === "" && !shortcuts().menu && !shortcuts().desk, "… plus d'appli, de raccourci ni de « pecule:// »", `${JSON.stringify(installedApp())} ; ${leftIn(dir)} ; ${schemeCommand()} ; ${JSON.stringify(shortcuts())}`);
  const ticked = said.ticked.filter((box) => box.cochee);
  check(ticked.length === 1 && (!words || ticked[0].case === words.deleteAppData), "sa case dit ce qu'elle retire — la session et le cache de la fenêtre —, dans les mots du dépôt, et se coche", JSON.stringify(said.ticked));
  check(webData.every((where) => !existsSync(where)), "case cochée, la session et le cache de la fenêtre sont retirés", webData.filter((where) => existsSync(where)).join(", "));
  check(kept(), "… et les données du foyer restent : elle ne vise pas le Pécule de l'ordinateur", leftIn(household));
  check(installerLanguage() === "", "… ce que l'installateur avait noté de lui dans le registre est retiré avec", installerLanguage());

  // ---------- 5. Installée sans fenêtre, désinstallée aussitôt par ses fenêtres ----------
  // Rien n'a noté de langue pour une appli installée sans fenêtre, sinon l'accroche de Pécule : sans elle, le
  // désinstallateur ouvrait d'abord « Installer Language ». Et dans les secondes qui suivent une installation,
  // Windows inventorie le nouveau programme et tient son fichier par rafales : la désinstallation s'y arrêtait.
  const silent = await run(setup, ["/S"], 600_000);
  app = installedApp();
  check(silent === 0 && !!app && /^\d+$/.test(installerLanguage()), "installée sans fenêtre, l'appli a noté la langue de son installation", `code ${silent} ; langue notée : ${installerLanguage() || "aucune"}`);
  if (!app) throw new Error("l'appli n'est pas installée");
  dir = app.dossier;
  lay();
  said = play(path.join(dir, "uninstall.exe"), "desinstaller-aussitot", { limit: 120 });
  await until(() => !installedApp() && !existsSync(dir), 60_000, "").catch(() => undefined);
  check(strangers(said).length === 0, "désinstallée aussitôt par ses fenêtres, elle ne demande pas sa langue", strangers(said).join(", "));
  check(through(said) && !installedApp() && !existsSync(dir), "… et va au bout : rien ne l'arrête sur une appli fermée", `${ending(said)} ; ${JSON.stringify(installedApp())} ; ${leftIn(dir)}`);
  check(existsSync(witness) && kept(), "… case laissée vide, la session et le cache de la fenêtre restent, comme les données du foyer", `${leftIn(webData[0])} ; ${leftIn(household)}`);

  // ---------- 6. Une version plus ancienne en place, la nouvelle posée par ses fenêtres ----------
  // Qui télécharge l'installateur d'une version plus récente et le lance voit d'abord la page « une autre version
  // est installée », dont le choix d'office retire l'ancienne par son propre désinstallateur — lancé sur place, avec
  // ses fenêtres, sans « /UPDATE ». Ce que la personne avait réglé ne se perd pas en chemin : l'appli reste inscrite
  // à l'ouverture de session (accroches.nsh, PECULE_POUR_DE_BON). L'ancienne version est celle de l'essai des mises
  // à jour : la même appli, en 0.9.0, avec le même désinstallateur.
  if (!existsSync(older)) note(`la mise à niveau par les fenêtres n'est pas jouée : ${older} manque — « node bureau/essais/maj.mjs --fabriquer » le fabrique`);
  else {
    const first = await run(older, ["/S"], 600_000);
    app = installedApp();
    check(first === 0 && !!app && app.version !== version, "une version plus ancienne est en place", `code ${first} ; ${JSON.stringify(app)}`);
    if (!app) throw new Error("l'ancienne version n'est pas installée");
    dir = app.dossier;
    const program = path.join(dir, "pecule.exe");
    const from = app.version;
    setLogin(`"${program}" --session`);
    check(loginCommand() === `"${program}" --session`, "… inscrite à l'ouverture de session, comme l'appli s'y inscrit quand on le lui demande", loginCommand());
    said = play(setup, "mettre-a-niveau", { limit: 300 });
    app = installedApp();
    check(through(said) && strangers(said).length === 0 && app?.version === version && same(app.dossier, dir), `la nouvelle version (${version}), posée par ses fenêtres sur la ${from}, va au bout et la remplace au même endroit`, `${ending(said)} ; ${strangers(said).join(", ")} ; ${JSON.stringify(app)}`);
    // Sa deuxième page dit ce qui est en place, dans les mots du dépôt : le modèle y écrit ce qu'il a trouvé — une
    // version plus ancienne — par la variable que le texte nomme (« $ExistingVersionKind »), jamais par un registre.
    const told = words ? flat(words.olderOrUnknownVersionInstalled.replaceAll("$ExistingVersionKind", words.older)) : "";
    check(!words || texts(said).some((text) => flat(text) === told), "… sa page « une autre version est installée » dit laquelle, dans les mots du dépôt, sans rien laisser d'une variable", `attendu : ${told} — lu : ${texts(said).filter((text) => text.length > 80).slice(0, 3).join(" | ")}`);
    const programs = [...new Set(said.pages.map((page) => page.programme))];
    check(programs.some((name) => /^uninstall(\.exe)?$/i.test(name)), "… après avoir retiré l'ancienne par son désinstallateur, lancé sur place avec ses fenêtres : le choix d'office de la page « une autre version est installée »", programs.join(", "));
    check(loginCommand() === `"${program}" --session`, "… et l'appli reste inscrite à l'ouverture de session : remplacée par une autre version, elle garde ce réglage", loginCommand() || "plus de commande");
    if (await until(() => appRuns(dir), 20_000, "").then(() => true, () => false)) {
      const code = await run(program, ["--quitter"], 150_000);
      check(code === 0 && !appRuns(dir), "l'appli que la dernière page a relancée se ferme quand on le lui demande", `code ${code}`);
    }
    const gone = await run(path.join(dir, "uninstall.exe"), ["/S"], 120_000);
    await until(() => !installedApp() && !existsSync(dir), 60_000, "").catch(() => undefined);
    check(gone === 0 && !installedApp() && loginCommand() === "", "désinstallée pour de bon, elle n'est plus inscrite à l'ouverture de session", `code ${gone} ; ${JSON.stringify(installedApp())} ; ${loginCommand()}`);
  }
} catch (e) {
  failures++;
  console.error(`✗ ${e instanceof Error ? e.message.split("\n")[0] : e}`);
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
  await sleep(1_500);
  for (const created of [household, ...webData, work]) {
    try {
      rmSync(created, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
    } catch (e) {
      note(`pas retiré : ${created} — ${e instanceof Error ? e.message.split("\n")[0] : e}`);
    }
  }
  // Ce qu'un essai arrêté en chemin aurait laissé de l'ouverture de session.
  forgetLogin();
  clearToasts(identifier);
  const remains = [...peculeFound(), ...(toastsOf(identifier).length ? [`${toastsOf(identifier).length} notification(s) au centre de notifications`] : [])];
  check(remains.length === 0, "l'essai ne laisse rien de Pécule dans ce compte", remains.join(" ; "));
  if (value("captures")) console.log(`Images des pages : ${out}`);
}
console.log(failures ? `\n${failures} contrôle(s) en échec` : "\nTout est bon.");
process.exit(failures ? 1 : 0);
