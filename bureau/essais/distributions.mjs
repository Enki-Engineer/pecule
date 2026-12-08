#!/usr/bin/env node
// Essai du socle de l'appli pour Linux sur des systèmes nus : le superviseur, le Node et le MySQL que l'appli
// embarque (bureau/src-tauri/ressources), joués dans un conteneur de chaque distribution telle que son éditeur la
// publie — rien d'installé en plus, ni « ps », ni les bibliothèques que MySQL attend d'ordinaire du système. C'est
// là que se voit une pièce qui ne se charge pas ailleurs que sur la machine qui l'a préparée : une bibliothèque
// qu'elle y trouvait par chance, une bibliothèque C trop ancienne. Chaque conteneur joue le cycle de vie complet
// (bureau/essais/cycle.mjs) sous un compte ordinaire, avec le Node de l'appli, sans réseau, et ne garde rien.
//
//   node bureau/essais/distributions.mjs [--images debian:12,fedora:latest] [--depot <dossier ou volume>]
//                                        [--plateforme linux/amd64] [--processeurs 4]
//
// Demande Docker, et le dépôt préparé pour Linux : « node bureau/fabriquer.mjs --preparer » sur une machine Linux.
// « --depot » : le dossier du dépôt préparé (d'origine, celui-ci), ou le volume de Docker qui le porte — pour jouer
// l'essai depuis une autre machine que celle qui a préparé. Sur une machine qui n'est pas la cible des pièces (un
// Mac), « --plateforme » dit à Docker laquelle prendre. « --processeurs » borne ce qu'un conteneur prend à la machine.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Les distributions que l'appli vise, de la plus ancienne bibliothèque C à la plus récente : Debian et Ubuntu
// encore suivies, puis celles qui avancent en continu.
const IMAGES = ["ubuntu:22.04", "debian:12", "ubuntu:24.04", "debian:13", "ubuntu:26.04", "fedora:latest", "opensuse/tumbleweed:latest", "archlinux:latest"];
// Par distribution : de quoi tirer son image, puis le cycle de vie — une minute sur une machine ordinaire.
const LIMIT_MS = 10 * 60_000;

const argv = process.argv.slice(2);
if (argv.includes("--help") || argv.includes("-h")) {
  console.log("node bureau/essais/distributions.mjs [--images debian:12,fedora:latest] [--depot <dossier ou volume>] [--plateforme linux/amd64] [--processeurs 4]");
  console.log(`\nJoue le cycle de vie du superviseur, avec les pièces de l'appli pour Linux, dans un conteneur nu de chaque\ndistribution. D'origine : ${IMAGES.join(", ")}.`);
  process.exit(0);
}
const value = (name) => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1] : undefined);
const root = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const depot = value("depot") ?? root;
const platform = value("plateforme");
const cpus = value("processeurs");
const images = (value("images") ?? IMAGES.join(",")).split(",").map((image) => image.trim()).filter(Boolean);
const fail = (message) => {
  console.error(`✗ ${message}`);
  process.exit(1);
};
if (cpus !== undefined && !(Number(cpus) > 0)) fail("--processeurs demande un nombre (4, 1.5).");
if (!images.length || images.some((image) => !/^[a-z0-9][\w./:-]*$/.test(image))) fail("--images demande des noms d'images de Docker, séparés par des virgules.");
if (spawnSync("docker", ["version", "--format", "{{.Server.Version}}"], { encoding: "utf8" }).status !== 0) fail("Docker ne répond pas : cet essai joue chaque distribution dans un conteneur.");
// Un dossier se contrôle d'ici ; un volume, dans le conteneur — le Node de l'appli n'y serait pas, le dire vaut mieux
// qu'un « introuvable » de Docker.
const inside = "/pecule/bureau/src-tauri/ressources";
if (path.isAbsolute(depot) && !existsSync(path.join(depot, "bureau", "src-tauri", "ressources", "node", "bin", "node"))) fail(`${depot} n'est pas préparé pour Linux : node bureau/fabriquer.mjs --preparer (sur une machine Linux).`);

// Le compte du conteneur : un compte ordinaire, que chaque distribution connaît par ce fichier — MySQL refuse
// l'administrateur, et un compte sans nom n'en est un sur aucun vrai système.
const work = mkdtempSync(path.join(os.tmpdir(), "pecule-distributions-"));
writeFileSync(path.join(work, "passwd"), "root:x:0:0:root:/root:/bin/sh\nessai:x:1000:1000:Essai:/tmp/maison:/bin/sh\n");
writeFileSync(path.join(work, "group"), "root:x:0:\nessai:x:1000:\n");
// Ce que le conteneur joue : dire le système et sa bibliothèque C, tels que le Node de l'appli les voit, puis le cycle.
const told = 'const fs = require("node:fs"); const name = /^PRETTY_NAME="?([^"\\n]*)/m.exec(fs.readFileSync("/etc/os-release", "utf8"))?.[1] ?? "système sans nom"; console.log(`système : ${name} · glibc ${process.report.getReport().header.glibcVersionRuntime} · ${process.arch}`); for (const tool of ["ps", "lsof"]) console.log(`${tool} : ${["/usr/bin", "/bin", "/usr/sbin"].some((dir) => fs.existsSync(`${dir}/${tool}`)) ? "présent" : "absent"}`);';
const script = `mkdir -p /tmp/maison && ${inside}/node/bin/node -e '${told.replaceAll("'", "'\\''")}' && exec ${inside}/node/bin/node /pecule/bureau/essais/cycle.mjs --mysql ${inside}/mysql`;

let failed = 0;
try {
  for (const [i, image] of images.entries()) {
    console.log(`\n— ${image} —`);
    const name = `pecule-essai-distribution-${process.pid}-${i}`;
    const pull = spawnSync("docker", ["pull", "--quiet", ...(platform ? ["--platform", platform] : []), image], { encoding: "utf8", timeout: LIMIT_MS });
    if (pull.status !== 0) {
      failed++;
      console.log(`✗ ${image} : l'image ne se laisse pas prendre — ${(pull.stderr ?? "").trim().split("\n").at(-1) ?? ""}`);
      continue;
    }
    const started = Date.now();
    // Sans réseau : rien ne s'installe en route, et le serveur n'écoute que dans son conteneur.
    const run = spawnSync(
      "docker",
      ["run", "--rm", "--init", "--name", name, "--network", "none", ...(platform ? ["--platform", platform] : []), ...(cpus ? ["--cpus", String(Number(cpus))] : []), "--user", "1000:1000", "--env", "HOME=/tmp/maison", "--volume", `${path.join(work, "passwd")}:/etc/passwd:ro`, "--volume", `${path.join(work, "group")}:/etc/group:ro`, "--volume", `${depot}:/pecule:ro`, image, "sh", "-c", script],
      { encoding: "utf8", timeout: LIMIT_MS, maxBuffer: 16 * 1024 * 1024 },
    );
    // Un conteneur resté là après son délai : il ne survit pas à l'essai.
    if (run.status === null) spawnSync("docker", ["rm", "--force", name], { stdio: "ignore" });
    const out = `${run.stdout ?? ""}${run.stderr ?? ""}`.trimEnd();
    if (out) console.log(out);
    const passed = (out.match(/^✓ /gm) ?? []).length;
    const good = run.status === 0 && passed > 0 && !/^✗ /m.test(out);
    if (!good) failed++;
    console.log(`${good ? "✓" : "✗"} ${image} : ${good ? `le cycle de vie passe (${passed} contrôles, ${Math.round((Date.now() - started) / 1000)} s)` : run.status === null ? "délai dépassé" : `le cycle de vie ne passe pas (code ${run.status})`}`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
console.log(failed ? `\n${failed} distribution(s) en échec sur ${images.length}` : `\nTout est bon : ${images.length} distributions.`);
process.exit(failed ? 1 : 0);
