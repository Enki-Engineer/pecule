#!/usr/bin/env node
// Contrôle d'avant envoi : le commit qui part sur la branche principale passe-t-il les contrôles *tel qu'il est
// écrit* ? « pnpm lint && pnpm test » dans le dossier de travail ne le dit pas : un fichier oublié dans le commit y
// est encore, et ce que d'autres ont envoyé entre-temps n'y est pas. Le commit est donc ressorti dans une copie
// neuve, à part, et c'est elle qui est contrôlée — quelques secondes.
//
//   node scripts/avant-envoi.mjs            contrôle le commit en cours (HEAD)
//   node scripts/avant-envoi.mjs <commit>   contrôle ce commit
//   git push …                              le contrôle se lance seul, une fois posé : node scripts/garde-fou.mjs --hook
//
// Seul un envoi sur la branche principale est contrôlé (une branche d'essai, une étiquette : rien). Un commit déjà
// contrôlé ne l'est pas deux fois. Pour passer outre, en connaissance de cause : PECULE_SANS_CONTROLE=1 git push …
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { commitsToCheck, lastLines } from "./lib/envoi.mjs";

const argv = process.argv.slice(2);
if (argv.includes("--help") || argv.includes("-h")) {
  console.log(`Contrôle d'avant envoi : le commit qui part sur la branche principale, rejoué dans une copie neuve.

  node scripts/avant-envoi.mjs            contrôle le commit en cours (HEAD)
  node scripts/avant-envoi.mjs <commit>   contrôle ce commit
  node scripts/garde-fou.mjs --hook       le pose avant chaque « git push »

Passer outre, en connaissance de cause : PECULE_SANS_CONTROLE=1 git push …`);
  process.exit(0);
}
if (process.env.PECULE_SANS_CONTROLE === "1") {
  console.log("avant-envoi : contrôle passé outre (PECULE_SANS_CONTROLE=1).");
  process.exit(0);
}

// Git donne à ses contrôles des variables qui désignent le dépôt d'où part l'envoi : la copie neuve a les siennes.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^GIT_(DIR|WORK_TREE|INDEX_FILE|PREFIX|COMMON_DIR)$/.test(name)));
const git = (args, cwd) => execFileSync("git", args, { cwd, env, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).trim();
const top = git(["rev-parse", "--show-toplevel"]);
const common = path.resolve(top, git(["rev-parse", "--git-common-dir"]));

// Lancé par « git push » : ses références arrivent sur l'entrée, et son premier argument est le nom du dépôt distant.
// Lancé à la main : le commit donné, ou celui en cours.
const asked = argv.find((a) => /^[0-9a-f]{7,64}$/.test(a) || a === "HEAD");
const fromPush = !asked && !process.stdin.isTTY;
const commits = fromPush ? commitsToCheck(readFileSync(0, "utf8")) : [git(["rev-parse", asked ?? "HEAD"], top)];
if (!commits.length) process.exit(0);

// Ce qui a déjà été contrôlé (par son contenu : deux commits au même contenu n'en font qu'un).
const doneFile = path.join(common, "pecule-avant-envoi.json");
const done = (() => {
  try {
    return JSON.parse(readFileSync(doneFile, "utf8"));
  } catch {
    return [];
  }
})();

/** Une étape du contrôle, dans la copie neuve ; rend ce qu'elle a dit si elle échoue. */
function step(name, command, args, cwd) {
  const run = spawnSync(command, args, { cwd, env: { ...env, CI: "1", FORCE_COLOR: "0" }, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (run.status === 0) return null;
  return { name, output: lastLines(`${run.stdout ?? ""}\n${run.stderr ?? ""}${run.error ? `\n${run.error.message}` : ""}`) };
}

function check(commit) {
  const tree = git(["rev-parse", `${commit}^{tree}`], top);
  if (done.includes(tree)) return "deja";
  const work = mkdtempSync(path.join(os.tmpdir(), "pecule-avant-envoi-"));
  const copy = path.join(work, "copie");
  try {
    git(["worktree", "add", "--detach", "--quiet", copy, commit], top);
    // Les paquets viennent de la réserve de pnpm, sans réseau ; s'il en manque un, il est téléchargé.
    const failed =
      (step("installation des paquets", "pnpm", ["install", "--frozen-lockfile", "--offline", "--ignore-scripts"], copy) &&
        step("installation des paquets", "pnpm", ["install", "--frozen-lockfile", "--ignore-scripts"], copy)) ||
      step("pnpm lint", "pnpm", ["lint"], copy) ||
      step("pnpm test", "pnpm", ["test"], copy);
    if (!failed) {
      writeFileSync(doneFile, `${JSON.stringify([...done, tree].slice(-50))}\n`);
      done.push(tree);
    }
    return failed;
  } finally {
    try {
      if (existsSync(copy)) git(["worktree", "remove", "--force", copy], top);
    } catch {
      // La copie part avec son dossier, juste après.
    }
    rmSync(work, { recursive: true, force: true });
    try {
      git(["worktree", "prune"], top);
    } catch {
      // Rien à ranger.
    }
  }
}

for (const commit of commits) {
  const started = Date.now();
  const failed = check(commit);
  if (failed === "deja") {
    console.log(`✓ avant-envoi : ${commit.slice(0, 7)} a déjà passé les contrôles`);
    continue;
  }
  if (!failed) {
    console.log(`✓ avant-envoi : ${commit.slice(0, 7)} passe les contrôles dans une copie neuve (${((Date.now() - started) / 1000).toFixed(0)} s)`);
    continue;
  }
  console.error(`✗ avant-envoi : le commit ${commit.slice(0, 7)}, tel qu'il est écrit, ne passe pas « ${failed.name} ».

${failed.output}

Rien n'est parti. Le plus souvent : un fichier resté hors du commit (git status), ou un changement arrivé entre-temps
sur la branche principale. Corrige, puis renvoie. Passer outre, en connaissance de cause :
PECULE_SANS_CONTROLE=1 git push …`);
  process.exit(1);
}
