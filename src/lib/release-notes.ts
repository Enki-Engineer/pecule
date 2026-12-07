import { DEFAULT_REPO, DOCKER_IMAGE } from "./version.ts";

/*
 * Notes d'une version publiée sur GitHub : un tableau « Installer ou mettre à jour », qui rend visibles les formats
 * sous lesquels la version est livrée, puis ce qui change (la section de CHANGELOG.md). Le tableau est encadré de
 * deux repères : l'appli, qui montre ces notes à l'administrateur avec la commande de son installation à lui, ne
 * garde que ce qui change. Fonctions pures, partagées par `scripts/notes-de-version.mjs`, le serveur et les tests.
 */

/** Repères qui encadrent le tableau des formats dans les notes d'une version. */
export const INSTALL_START = "<!-- installer -->";
export const INSTALL_END = "<!-- /installer -->";

/** Pièces jointes d'une version : les mêmes noms d'une version à l'autre (`scripts/paquet.mjs`). */
export const RELEASE_FILES = { compose: "compose.yaml", tar: "pecule.tar.gz", zip: "pecule.zip", sums: "SHA256SUMS" } as const;

/** Pièces jointes de l'appli de bureau pour Mac (`bureau/fabriquer.mjs`) : l'appli, la même pour sa mise à jour, ce qui l'annonce, le script qui l'installe. */
export const MAC_FILES = { app: "Pecule-mac.zip", update: "Pecule-mac.app.tar.gz", manifest: "pecule-mac.json", installer: "pecule-mac.sh", sums: "SHA256SUMS-mac" } as const;

/**
 * Pièces jointes de l'appli de bureau pour Windows (`bureau/fabriquer.mjs`) : son installateur — le même fichier pour
 * installer et pour se mettre à jour —, ce qui l'annonce, son empreinte. Une version n'est publiée que si l'appli a
 * passé ses essais sur la machine Windows du flux de publication : elle les porte donc toujours.
 */
export const WINDOWS_FILES = { setup: "Pecule-windows-setup.exe", manifest: "pecule-windows.json", sums: "SHA256SUMS-windows" } as const;

/**
 * La page que SignPath Foundation demande à un projet dont elle signe les programmes (https://signpath.org/terms) :
 * sous ces mots-là, en anglais, liée depuis la page d'accueil du projet et depuis ses pages de téléchargement et de
 * version. Un test garde ces liens (`signing-policy.test.ts`).
 */
export const SIGNING_POLICY = { term: "Code signing policy", page: "docs/code-signing-policy.md" } as const;

/** L'image Docker d'un dépôt : celle du projet, ou celle d'une copie (`ghcr.io/<propriétaire>/<dépôt>`, en minuscules). */
const imageOf = (repo: string) => (repo === DEFAULT_REPO ? DOCKER_IMAGE : `ghcr.io/${repo.toLowerCase()}`);

/**
 * Le tableau « Installer ou mettre à jour » d'une version, avec les adresses de ses pièces jointes. `windows` : la
 * version porte l'appli pour Windows — ce que le flux de publication dit toujours ; sans quoi (les notes d'une
 * version d'avant elle) le tableau ne la propose pas, plutôt qu'un lien qui ne mène nulle part.
 */
export function installBlock(version: string, repo: string = DEFAULT_REPO, windows = false): string {
  const tag = `v${version}`;
  const site = `https://github.com/${repo}`;
  const file = (name: string) => `[\`${name}\`](${site}/releases/download/${tag}/${name})`;
  const doc = (name: string) => `${site}/blob/${tag}/docs/guide/${name}.md`;
  return [
    INSTALL_START,
    "## Installer ou mettre à jour",
    "",
    "| Format | Pour qui | Installer | Mettre à jour |",
    "| --- | --- | --- | --- |",
    `| **Docker** | Un ordinateur, un serveur, un NAS : le plus simple | ${file(RELEASE_FILES.compose)}, puis \`docker compose up -d\` | \`docker compose pull && docker compose up -d\` |`,
    // L'installateur npm est celui du projet d'origine : une copie du projet n'annonce que ses propres fichiers.
    `| **Archive prête à l'emploi** | Un hébergement Node.js, sans Docker ni build | ${repo === DEFAULT_REPO ? "\`npm create pecule\`, ou " : ""}${file(RELEASE_FILES.tar)} ou ${file(RELEASE_FILES.zip)} | \`node scripts/maj.mjs\` |`,
    // L'appli de bureau s'installe par une commande : téléchargée par un navigateur, macOS demanderait de l'autoriser à la main.
    `| **Appli pour Mac** | Un Mac à puce Apple, sans serveur ni Docker | dans le Terminal : \`curl -fsSL ${site}/releases/download/${tag}/${MAC_FILES.installer} \\| sh\` | menu Pécule → « Rechercher une mise à jour… » |`,
    // L'installateur se lance d'un double-clic : il pose l'appli dans le compte, sans droits d'administrateur.
    ...(windows ? [`| **Appli pour Windows** | Un PC sous Windows 10 ou 11 (64 bits), sans serveur ni Docker | ${file(WINDOWS_FILES.setup)}, à lancer | menu Aide → « Rechercher une mise à jour… » |`] : []),
    `| **Sources** | Contribuer, construire soi-même | \`git clone -b ${tag} ${site}.git\` | \`node scripts/maj.mjs\` |`,
    "",
    `Image : \`${imageOf(repo)}:${version}\` (amd64 et arm64) · empreintes des fichiers : ${file(RELEASE_FILES.sums)}, ${file(MAC_FILES.sums)}${windows ? `, ${file(WINDOWS_FILES.sums)}` : ""}`,
    "",
    `Pas à pas : [installer](${doc("installation")}) · [installer avec une IA](${doc("installer-avec-une-ia")}) · [mettre à jour](${doc("mise-a-jour")})`,
    "",
    // SignPath Foundation, à qui le projet demande de signer son installateur, veut ces mots sur chaque page de version.
    // Une copie du projet ne les porte pas : la demande, et ce que la page promet, ne valent que pour ce dépôt.
    ...(windows && repo === DEFAULT_REPO ? [`Signature de l'installateur de Windows : [${SIGNING_POLICY.term}](${site}/blob/${tag}/${SIGNING_POLICY.page}) (en anglais)`, ""] : []),
    "## Ce qui change",
    INSTALL_END,
  ].join("\n");
}

/** Les notes complètes d'une version : le tableau des formats, puis ce qui change. */
export const releaseNotes = (version: string, changes: string, repo: string = DEFAULT_REPO, windows = false): string => `${installBlock(version, repo, windows)}\n\n${changes.trim()}\n`;

/** Ce qui change dans une version, sans le tableau des formats : ce que l'appli montre à l'administrateur. */
export function releaseChanges(notes: string): string {
  let out = notes;
  for (;;) {
    const start = out.indexOf(INSTALL_START);
    if (start < 0) break;
    const end = out.indexOf(INSTALL_END, start);
    // Un repère de fin perdu : tout ce qui suit le premier repère est gardé tel quel, plutôt que des notes vides.
    if (end < 0) {
      out = out.slice(0, start) + out.slice(start + INSTALL_START.length);
      break;
    }
    out = out.slice(0, start) + out.slice(end + INSTALL_END.length);
  }
  return out.trim();
}

/** Le paragraphe qui clôt les notes d'une version, pour qui modifie le code : il n'apprend rien au foyer. */
const FOR_CODE = /^Pour qui modifie le code\b/;

/**
 * Ce qu'une version a changé pour le foyer : ses notes sans le paragraphe final « Pour qui modifie le code ». C'est ce
 * que l'appli rappelle à l'administrateur de la version en service (Réglages → Mises à jour).
 */
export function householdChanges(notes: string): string {
  const lines = notes.split(/\r?\n/);
  const at = lines.findIndex((l) => FOR_CODE.test(l.trim()));
  return (at < 0 ? lines : lines.slice(0, at)).join("\n").trim();
}
