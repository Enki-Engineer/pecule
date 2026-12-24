#!/usr/bin/env node
// Publier une version sans se marcher dessus : pose l'étiquette « vX.Y.Z » quand la machine Mac de GitHub est libre,
// suit la publication jusqu'au bout, et la redemande si elle n'a pas eu de machine.
//
// Pourquoi : l'appli pour Mac se fabrique et s'essaie sur une machine Mac de GitHub. Quand aucune ne se libère en un
// quart d'heure, GitHub annule la tâche sans l'avoir jouée — deux étiquettes poussées ensemble suffisent (01/12/2026 :
// trois publications à relancer le même après-midi). La demande est refaite d'elle-même, deux fois au plus (par
// `bureau.yml` sur une branche de contrôle, par `publication.yml` pour une version) ; ce script garde ce qui reste :
// attendre son tour, et redemander une publication que trois refus de suite — ou une machine de Windows ou de Linux
// qui n'est pas venue — ont laissée sans rien de joué.
//
//   node scripts/etiquette.mjs                      la version de origin/main : attendre, étiqueter, suivre
//   node scripts/etiquette.mjs --commit <commit>    une version qui n'est plus en tête de la branche
//   node scripts/etiquette.mjs --suivre v1.22.0     une étiquette déjà poussée : la suivre, la redemander au besoin
//   node scripts/etiquette.mjs --controle <nom>     avant d'étiqueter : pousser le commit en cours sur « bureau/<nom> »
//                                                   quand la machine est libre, et lire le bilan des essais de l'appli,
//                                                   sur le Mac, le Windows et le Linux de GitHub
//   node scripts/etiquette.mjs --essai              dire ce qui serait fait, sans rien pousser ni redemander
//
// Options : --attente <minutes> (défaut 60 : le temps laissé aux publications en cours), --json (le bilan en JSON).
// Il faut git et gh (connecté au dépôt). Une étiquette poussée ne se déplace pas : ce script n'en retire aucune, et
// ne redemande une publication que lorsqu'elle n'a pas eu de machine — un essai en échec se lit et se corrige.
import { execFileSync } from "node:child_process";
import { besides, busyRuns, githubRead, GITHUB_TRIES, heldSteps, jobsBilan, LINUX_WORKFLOW, passingFailure, publicationOutcome, recentFailures, refusedMac, tagOf, unserved, WINDOWS_WORKFLOW } from "../src/lib/release-queue.ts";
import { LINUX_FILES, WINDOWS_FILES } from "../src/lib/release-notes.ts";
import { changelogSection } from "../src/lib/version.ts";

const HELP = `Publier une version : poser son étiquette quand la machine Mac de GitHub est libre, suivre, redemander au besoin.

  node scripts/etiquette.mjs [--commit <commit>] [--suivre vX.Y.Z] [--controle <nom>] [--essai] [--attente <minutes>] [--json]

  (sans option)        la version de origin/main : attendre son tour, étiqueter, suivre la publication
  --controle <nom>     ne rien publier : pousser le commit en cours sur la branche « bureau/<nom> » quand la machine
                       est libre, attendre les essais de l'appli (fabriquée sur le Mac, le Windows et le Linux de
                       GitHub)
                       et dire leur bilan ; la branche est retirée ensuite (--garder la laisse)
  --commit <commit>    étiqueter ce commit plutôt que la tête de origin/main
  --suivre vX.Y.Z      ne rien étiqueter : suivre une étiquette déjà poussée, et la redemander si elle n'a pas eu de machine
  --essai              dire ce qui serait fait, sans rien pousser ni redemander
  --attente <minutes>  temps laissé aux publications en cours avant de renoncer (défaut 60)
  --json               le bilan en JSON`;
const argv = process.argv.slice(2);
if (argv.includes("--help") || argv.includes("-h")) {
  console.log(HELP);
  process.exit(0);
}
const KNOWN = ["--commit", "--suivre", "--controle", "--garder", "--essai", "--attente", "--json"];
for (let i = 0; i < argv.length; i++) {
  if (!KNOWN.includes(argv[i])) fail(`Option inconnue : ${argv[i]}\n\n${HELP}`);
  if (["--commit", "--suivre", "--controle", "--attente"].includes(argv[i]) && argv[++i] === undefined) fail(`Option incomplète : ${argv[i - 1]}\n\n${HELP}`);
}
const value = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
const dry = argv.includes("--essai");
const asJson = argv.includes("--json");
const patience = Number(value("--attente") ?? 60) * 60_000;
if (!Number.isFinite(patience) || patience <= 0) fail("--attente demande un nombre de minutes.");

const say = (text) => (asJson ? process.stderr : process.stdout).write(`${text}\n`);
function fail(text) {
  console.error(`✗ ${text}`);
  process.exit(1);
}
// Le journal d'un flux dépasse le mégaoctet que Node laisse d'origine à la sortie d'une commande : celui du flux de
// Linux, avec ses cinq tâches, en fait près de deux, et sa lecture s'arrêtait sur « ENOBUFS » (relevé le 09/12/2026).
const run = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 256 * 1024 * 1024 }).trim();
const tryRun = (cmd, args) => {
  try {
    return run(cmd, args);
  } catch (e) {
    return fail(`${cmd} ${args.slice(0, 3).join(" ")}… : ${String(e.stderr || e.message).trim().split("\n")[0]}`);
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Le dépôt est celui d'où part l'étiquette.
const remote = tryRun("git", ["remote", "get-url", "origin"]);
const repo = remote.match(/github\.com[:/]([\w.-]+\/[\w.-]+?)(\.git)?$/)?.[1];
if (!repo) fail(`L'adresse du dépôt n'est pas celle d'un dépôt GitHub : ${remote}`);
/** Attend sans rendre la main : les demandes à GitHub se font une à une, d'un seul fil. */
const pause = (ms) => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
// Une panne passagère de GitHub (« HTTP 502 », un délai dépassé) n'est pas une réponse : une lecture se redemande,
// quelques fois, avant que l'outil renonce — un suivi d'une heure ne se perd pas sur une réponse manquée (relevé le
// 09/12/2026). Une demande qui change quelque chose (« run rerun ») ne se refait pas d'elle-même.
// `missing` : ce que rend une lecture dont l'absence ne doit pas arrêter l'outil (le journal d'une tâche) — sans
// lui, un refus de GitHub arrête tout.
const gh = (args, missing) => {
  for (let attempt = 1; ; attempt++) {
    try {
      return run("gh", [...args, "--repo", repo]);
    } catch (e) {
      const said = String(e.stderr || e.message).trim().split("\n")[0];
      if (attempt >= GITHUB_TRIES || !githubRead(args) || !passingFailure(said)) {
        if (missing === undefined) return fail(`gh ${args.slice(0, 3).join(" ")}… : ${said}`);
        say(`… gh ${args.slice(0, 4).join(" ")} : ${said.slice(0, 80)} — je continue sans`);
        return missing;
      }
      say(`… GitHub n'a pas répondu (${said.slice(0, 60)}) : je redemande`);
      pause(attempt * 15_000);
    }
  }
};
const runs = () => JSON.parse(gh(["run", "list", "--limit", "40", "--json", "databaseId,name,status,conclusion,headBranch,updatedAt"]));
const short = (r) => `${r.name} ${r.headBranch ?? ""}`.trim();

/** Les publications qui viennent de rester sans machine : elles seront redemandées. */
const owed = (list) => recentFailures(list, Date.now()).filter((r) => publicationOutcome(r.conclusion, JSON.parse(gh(["run", "view", String(r.databaseId), "--json", "jobs"])).jobs) === "sans-machine");

/**
 * Attend que plus rien n'occupe la machine Mac (hors le flux qu'on suit). `yielding` : un essai de contrôle laisse
 * aussi passer une publication qui vient de rester sans machine, le temps qu'elle soit redemandée.
 */
async function waitTurn(except = null, yielding = false) {
  const deadline = Date.now() + patience;
  let told = "";
  for (;;) {
    const list = runs();
    const busy = [...busyRuns(list), ...(yielding ? owed(list) : [])].filter((r) => r.databaseId !== except);
    if (!busy.length) return;
    const now = busy.map((r) => (r.status === "completed" ? `${short(r)}, à redemander` : short(r))).join(", ");
    if (now !== told) say(`… la machine Mac est prise (${now}) : j'attends`);
    told = now;
    if (Date.now() > deadline) fail(`Toujours occupée après ${Math.round(patience / 60_000)} minutes (${now}). Rien n'a été poussé${except ? " de plus" : ""}.`);
    await sleep(30_000);
  }
}

// ---------- Une branche de contrôle : les essais de l'appli, sans rien publier ----------
if (argv.includes("--controle")) {
  const name = value("--controle");
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) fail(`--controle demande un nom simple (lettres, chiffres, tirets), pas « ${name} ».`);
  const branch = `bureau/${name}`;
  const head = tryRun("git", ["rev-parse", "HEAD"]);
  if (run("git", ["status", "--porcelain"])) fail("Des changements ne sont pas commités : la branche de contrôle n'essaierait pas ce que tu as sous les yeux.");
  await waitTurn(null, true);
  if (dry) {
    say(`(essai) la machine Mac est libre : ${head.slice(0, 7)} serait poussé sur ${branch}.`);
    process.exit(0);
  }
  // Une branche de contrôle ne sert qu'à cela : un essai précédent du même nom est remplacé.
  tryRun("git", ["push", "--quiet", "--force", "origin", `${head}:refs/heads/${branch}`]);
  say(`✓ ${head.slice(0, 7)} poussé sur ${branch}`);
  // La branche lance trois flux : l'appli pour Mac, l'appli pour Windows et l'appli pour Linux, chacun sur ses
  // machines.
  const flows = ["Appli de bureau", WINDOWS_WORKFLOW, LINUX_WORKFLOW];
  const found = {};
  for (let i = 0; i < 20 && flows.some((flow) => !found[flow]); i++) {
    await sleep(6_000);
    const list = JSON.parse(gh(["run", "list", "--limit", "20", "--json", "databaseId,name,status,conclusion,headBranch,headSha"]));
    for (const flow of flows) found[flow] ??= list.find((r) => r.name === flow && r.headBranch === branch && r.headSha === head) ?? null;
  }
  if (!found["Appli de bureau"]) fail(`Aucun flux « Appli de bureau » n'est parti pour ${branch}.`);
  // Le flux Windows est le plus long à jouer : il compile la coque trois fois — pour ses règles, pour la version,
  // puis en 0.9.0 pour l'essai des mises à jour — et installe pour de vrai.
  const until = Date.now() + 100 * 60_000;
  const finished = async (run) => {
    for (;;) {
      const state = JSON.parse(gh(["run", "view", String(run.databaseId), "--json", "status,conclusion,jobs"]));
      if (state.status === "completed") return state;
      if (Date.now() > until) fail(`Les essais de ${branch} ne sont pas finis après une heure quarante (flux ${run.databaseId}).`);
      await sleep(30_000);
    }
  };
  // Sur une branche de contrôle, un essai en échec ne fait pas échouer le flux : le bilan se lit dans son journal.
  // Il se lit tâche par tâche, pour celles qui ont joué : demandé d'un bloc (« gh run view <flux> --log »), le
  // journal ne vient pas du tout dès qu'une tâche n'en a pas — une demande de machine refusée, annulée avant sa
  // première étape (« log not found », relevé le 11/12/2026). Chaque ligne commence de même par le nom de sa tâche.
  const read = async (run) => {
    const state = await finished(run);
    const log = state.jobs.filter((j) => (j.steps ?? []).length).map((j) => gh(["run", "view", "--job", String(j.databaseId), "--log"], "")).join("\n");
    const failures = log.split("\n").filter((l) => /\t\S+ ✗ /.test(l)).map((l) => l.slice(l.indexOf("✗")).slice(0, 200));
    return { state, log, failures, passed: (log.match(/\t\S+ ✓ /g) ?? []).length };
  };
  const mac = await read(found["Appli de bureau"]);
  const bilan = [...mac.log.matchAll(/superviseur : (\w+) · fenêtre : (\w+) · en ligne : (\w+)/g)].at(-1);
  const macGood = !!bilan && bilan.slice(1).every((x) => x === "success") && mac.failures.length === 0;
  // La machine Mac n'est pas toujours venue à la première demande : le flux a refait la sienne (`bureau.yml`).
  const macRefused = refusedMac(mac.state.jobs).length;
  const macAsked = macRefused && bilan ? ` (machine obtenue à la ${macRefused + 1}ᵉ demande)` : "";
  // Les flux de Windows et de Linux ont plusieurs tâches — le socle, et l'appli fabriquée puis essayée ; le socle,
  // la fabrication de l'AppImage, son essai sur chaque système —, qui écrivent chacune leur bilan. Une tâche arrêtée
  // avant de l'écrire, ou restée sans machine, n'y figure pas : elle a empêché le flux de passer, et c'est sa
  // conclusion qui le dit — un bilan où tout passe ne suffit donc pas, il faut que le flux soit passé.
  const several = async (flow, system) => {
    if (!found[flow]) return null;
    const result = await read(found[flow]);
    const steps = jobsBilan(result.log, system);
    const ended = result.state.conclusion === "success";
    return { ...result, steps, ended, good: !!steps?.good && result.failures.length === 0 && ended };
  };
  const windows = await several(WINDOWS_WORKFLOW, "windows");
  const linux = await several(LINUX_WORKFLOW, "linux");
  if (!argv.includes("--garder")) tryRun("git", ["push", "--quiet", "origin", "--delete", branch]);
  const report = (label, run, result, good, told) => {
    if (good) return say(`✓ ${branch}, ${label} : ${told} (${result.passed} contrôles) — flux ${run.databaseId}`);
    say(`✗ ${branch}, ${label} : ${told}`);
    for (const f of result.failures.slice(0, 12)) say(`  ${f}`);
    say(`  le journal : gh run view ${run.databaseId} --repo ${repo} --log`);
  };
  report("Mac", found["Appli de bureau"], mac, macGood, macGood ? `superviseur, fenêtre et en ligne passent${macAsked}` : bilan ? `${bilan[0]}${macAsked}` : publicationOutcome(mac.state.conclusion, mac.state.jobs) === "sans-machine" ? `pas de machine Mac en ${macRefused} demande${macRefused > 1 ? "s" : ""}, un quart d'heure chacune — à relancer` : `flux ${mac.state.conclusion}`);
  // Windows et Linux : des étapes souples, dont le bilan dit chacune.
  const told = (good, bilan, result) => (good ? `ses ${bilan.steps.length} étapes passent` : bilan ? bilan.steps.filter((step) => step.outcome !== "success").map((step) => `${step.name} : ${step.outcome}`).join(" · ") || "des contrôles en échec" : `flux ${result.state.conclusion}, sans bilan`);
  for (const [label, flow, result] of [["Windows", WINDOWS_WORKFLOW, windows], ["Linux", LINUX_WORKFLOW, linux]]) {
    if (!result) {
      say(`✗ ${branch}, ${label} : aucun flux « ${flow} » n'est parti.`);
      continue;
    }
    const stopped = result.state.jobs.filter((j) => j.conclusion !== "success" && j.conclusion !== "skipped").map((j) => `${j.name} : ${j.conclusion}`);
    report(label, found[flow], result, result.good, result.steps?.good && !result.ended ? `flux ${result.state.conclusion} — une tâche s'est arrêtée avant d'écrire son bilan (${stopped.join(", ") || "aucune n'a échoué"})` : told(result.good, result.steps, result));
  }
  const good = macGood && !!windows?.good && !!linux?.good;
  if (asJson)
    console.log(
      JSON.stringify({
        branch,
        commit: head,
        run: found["Appli de bureau"].databaseId,
        state: good ? "passe" : "echec",
        passed: mac.passed,
        failures: mac.failures,
        macRefused,
        windows: windows ? { run: found[WINDOWS_WORKFLOW].databaseId, state: windows.good ? "passe" : "echec", passed: windows.passed, failures: windows.failures } : null,
        linux: linux ? { run: found[LINUX_WORKFLOW].databaseId, state: linux.good ? "passe" : "echec", passed: linux.passed, failures: linux.failures } : null,
      }),
    );
  process.exit(good ? 0 : 1);
}

let tag = value("--suivre");
let commit = null;
if (!tag) {
  // ---------- La version à étiqueter ----------
  tryRun("git", ["fetch", "--quiet", "--tags", "origin"]);
  commit = tryRun("git", ["rev-parse", "--verify", `${value("--commit") ?? "origin/main"}^{commit}`]);
  const version = JSON.parse(tryRun("git", ["show", `${commit}:package.json`])).version;
  tag = tagOf(version);
  if (!tag) fail(`La version de package.json n'en est pas une : ${version}`);
  if (!changelogSection(tryRun("git", ["show", `${commit}:CHANGELOG.md`]), version)) fail(`CHANGELOG.md n'a pas de section « ## ${version} » à ce commit : la publication la refuserait.`);
  // Ce qui part doit être sur la branche principale : une étiquette ne publie pas un commit qui n'y est pas.
  if (tryRun("git", ["merge-base", commit, "origin/main"]) !== commit) fail(`${commit.slice(0, 7)} n'est pas sur origin/main : pousse d'abord la version.`);
  const there = run("git", ["ls-remote", "--tags", "origin", `refs/tags/${tag}`]).split(/\s/)[0];
  if (there && there !== commit) fail(`${tag} existe déjà sur ${there.slice(0, 7)}, pas sur ${commit.slice(0, 7)} : une étiquette ne se déplace pas — un correctif est une nouvelle version.`);
  if (there) say(`${tag} est déjà poussée : je la suis.`);
  else {
    await waitTurn();
    if (dry) {
      say(`(essai) la machine Mac est libre : ${tag} serait posée sur ${commit.slice(0, 7)} et poussée.`);
      if (asJson) console.log(JSON.stringify({ tag, commit, state: "essai" }));
      process.exit(0);
    }
    if (!run("git", ["tag", "--list", tag])) tryRun("git", ["tag", tag, commit]);
    tryRun("git", ["push", "--quiet", "origin", tag]);
    say(`✓ ${tag} poussée (${commit.slice(0, 7)})`);
  }
} else if (!/^v\d+\.\d+\.\d+$/.test(tag)) fail(`--suivre demande une étiquette de version (v1.22.0), pas « ${tag} ».`);

// ---------- Suivre la publication ----------
const findRun = async () => {
  for (let i = 0; i < 20; i++) {
    const found = runs().find((r) => r.name === "Publication" && r.headBranch === tag);
    if (found) return found;
    await sleep(6_000);
  }
  return fail(`Aucun flux « Publication » n'est parti pour ${tag}.`);
};
const publication = await findRun();
const id = publication.databaseId;
const view = () => JSON.parse(gh(["run", "view", String(id), "--json", "status,conclusion,jobs"]));
let retries = 0;
let outcome = "";
let last = null;
// Deux heures : trois demandes de machine Mac refusées ou servies tard, c'est jusqu'à trois quarts d'heure avant que
// l'appli commence à se fabriquer.
const deadline = Date.now() + Math.max(patience, 120 * 60_000);
for (;;) {
  last = view();
  if (last.status !== "completed") {
    if (Date.now() > deadline) fail(`La publication de ${tag} n'est pas finie après deux heures (flux ${id}).`);
    await sleep(30_000);
    continue;
  }
  outcome = publicationOutcome(last.conclusion, last.jobs);
  if (outcome !== "sans-machine" || retries >= 2 || dry) break;
  // Elle n'a pas eu de machine — celle du Mac, que le flux a pourtant demandée trois fois, de Windows ou de Linux :
  // on la redemande, une fois la machine libre, deux fois au plus. (Jamais une version déjà publiée :
  // `publicationOutcome` la dit « publiee ».)
  retries++;
  say(`… ${tag} n'a pas eu de machine (${unserved(last.jobs).map((j) => j.name).join(", ")} : annulée avant sa première étape) : je la redemande (${retries}/2)`);
  await waitTurn(id);
  gh(["run", "rerun", String(id), "--failed"]);
  await sleep(15_000);
}

const jobs = last.jobs.map((j) => `${j.name} : ${j.conclusion ?? j.status}`).join(" · ");
const report = { tag, commit, run: id, state: outcome, retries, jobs: last.jobs.map((j) => ({ name: j.name, conclusion: j.conclusion })) };
if (outcome === "publiee") {
  const latest = JSON.parse(gh(["release", "view", tag, "--json", "tagName,publishedAt,assets"]));
  const stable = run("git", ["ls-remote", "origin", "refs/heads/stable"]).split(/\s/)[0];
  say(`✓ ${tag} est publiée (${latest.assets.length} pièces jointes${retries ? `, après ${retries} relance${retries > 1 ? "s" : ""}` : ""}) ; « stable » est sur ${stable.slice(0, 7)}.`);
  // L'appli pour Windows et l'appli pour Linux retiennent une version, comme celle du Mac : une version publiée les
  // porte. Sans l'une — une version créée à la main, un flux d'avant elle —, le lien des guides vers son fichier ne
  // mène nulle part.
  const windows = latest.assets.some((asset) => asset.name === WINDOWS_FILES.setup);
  if (!windows) say(`  ✗ sans l'appli pour Windows (${WINDOWS_FILES.setup} n'est pas joint) : le lien des guides vers la dernière version ne mène nulle part.`);
  const linux = latest.assets.some((asset) => asset.name === LINUX_FILES.appimage);
  if (!linux) say(`  ✗ sans l'appli pour Linux (${LINUX_FILES.appimage} n'est pas joint) : le lien des guides vers la dernière version ne mène nulle part.`);
  // Une demande de machine Mac refusée, dont la reprise a remis l'appli : GitHub dit le flux en échec, et envoie
  // son mail, alors que tout ce qui a joué est passé.
  const refused = refusedMac(last.jobs);
  if (refused.length) say(`  la machine Mac n'est venue qu'à la ${refused.length + 1}ᵉ demande (${refused.map((j) => j.name).join(", ")} : sans machine en un quart d'heure, rien de joué) : GitHub dit le flux ${id} « ${last.conclusion} », la version est publiée.`);
  // Ce qui n'est pas passé à côté d'elle fait finir le flux en échec sans retenir la version : à lire, pas à redemander.
  const beside = besides(last.jobs);
  if (beside.length) say(`  à côté d'elle, le flux ${id} finit en « ${last.conclusion} » : ${beside.map((j) => `${j.name} : ${j.conclusion}`).join(" · ")} — rien à redemander, la version est publiée.`);
  if (asJson) console.log(JSON.stringify({ ...report, assets: latest.assets.length, windows, linux, stable, macRefused: refused.length, beside: beside.map((j) => j.name) }));
  process.exit(0);
}
if (outcome === "sans-machine") say(`✗ ${tag} n'a toujours pas eu de machine (${unserved(last.jobs).map((j) => j.name).join(", ")})${dry ? " (essai : rien n'a été redemandé)" : ` après ${retries} relances`} : gh run rerun ${id} --failed, plus tard.`);
else {
  const failed = last.jobs.filter((j) => j.conclusion === "failure" || j.conclusion === "timed_out");
  const steps = failed.flatMap((j) => (j.steps ?? []).filter((s) => s.conclusion === "failure").map((s) => `${j.name} → ${s.name}`));
  say(`✗ ${tag} n'est pas publiée : ${steps.join(" ; ") || jobs}`);
  // Sous Windows et sous Linux les étapes sont souples : c'est le bilan, dernière étape de la tâche, qui échoue —
  // et lui qui dit lesquelles (`heldSteps`).
  // (Un journal qui ne se lit pas ne retire rien à ce qui est dit : la ligne manque, voilà tout.)
  const failedLog = () => {
    try {
      return run("gh", ["run", "view", String(id), "--log-failed", "--repo", repo]);
    } catch {
      return "";
    }
  };
  const held = failed.some((j) => /^(?:windows|linux)\b/i.test(j.name)) ? heldSteps(last.jobs, failedLog()) : [];
  for (const { system, steps: missed } of held) say(`  sous ${system} : ${missed.join(" · ")}`);
  say(`  le journal : gh run view ${id} --repo ${repo} --log-failed`);
  say(`  un essai qui a flanché sans que le code soit en cause se rejoue sur la même étiquette : gh run rerun ${id} --repo ${repo} --failed`);
  if (refusedMac(last.jobs).length) say("  (une demande de machine Mac y a été refusée : GitHub la rejouera aussi, et l'appli pour Mac sera fabriquée et essayée de nouveau)");
  say("  sinon, une étiquette ne se déplace pas : le correctif part dans une nouvelle version.");
}
if (asJson) console.log(JSON.stringify(report));
process.exit(1);
