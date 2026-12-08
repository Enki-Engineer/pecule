import { z } from "zod";
import { env } from "./env.ts";
import { exec, one } from "./db.ts";
import { runReal } from "./demo-context.ts";
import { backupDir, listServerBackups, type ServerBackup } from "./pre-migration.ts";
import { installKind } from "./install.ts";
import { NOTES, VERSION } from "./version.ts";
import type { ShellSystem } from "../lib/desktop.ts";
import { updateCommand, versionCommand, type InstallKind } from "../lib/install.ts";
import { householdChanges, releaseChanges } from "../lib/release-notes.ts";
import { appCarried, appSystems, noticeTargets, type UpdateNotice } from "../lib/update-notice.ts";
import { cleanVersion, DOCKER_IMAGE, updateState, type UpdateState } from "../lib/version.ts";

/*
 * Mises à jour : une fois par jour, le serveur demande à GitHub quelle est la dernière version publiée de Pécule et
 * la garde (`app_kv`, clé « maj:etat »). Réglages → Mises à jour l'annonce à l'administrateur, qui reçoit aussi une
 * notification s'il les a activées, et l'accueil la lui annonce (`updateNotice`). Rien n'est installé d'ici : la
 * mise à jour se lance sur le serveur, par la commande que l'appli affiche — celle de son installation
 * (`src/lib/install.ts`, docs/guide/mise-a-jour.md). Seule l'appli de bureau s'installe une version : c'est sa
 * fenêtre qui le fait, sur l'ordinateur de celui qui s'en sert, quand l'écran le lui demande. Une version publiée
 * sans l'appli d'un système (`apps` : une version d'avant l'appli pour Windows, celle d'une copie du projet) n'est pas annoncée à sa fenêtre,
 * ni dans l'appli de bureau de ce système, où Pécule ne se met à jour qu'avec elle.
 *
 * Seule la question part vers GitHub (qui voit, comme tout site, l'adresse IP du serveur) : aucune donnée du foyer,
 * ni l'adresse de l'installation, ni sa version.
 * UPDATE_CHECK=0 ne pose jamais la question ; UPDATE_REPO suit les versions d'une copie du projet.
 */

const KEY = "maj:etat";
/** Une réponse de moins de vingt heures n'est pas redemandée (le serveur peut redémarrer souvent). */
const FRESH = 20 * 3_600_000;
const NOTES_MAX = 20_000;

export type Release = {
  version: string;
  /** Étiquette git de la version (« v1.22.0 »). */
  tag: string;
  url: string;
  /** Notes de version, en Markdown (la section du journal des versions). */
  notes: string;
  publishedAt: string | null;
  /** Plus ancienne version depuis laquelle celle-ci se met à jour directement, si elle le dit. */
  depuis: string | null;
  /**
   * Les systèmes dont cette version porte l'appli de bureau, lus dans ses pièces jointes (`appSystems`) : toutes ne
   * portent pas les deux. Absent d'une réponse gardée par une version d'avant, relue au prochain essai.
   */
  apps?: ShellSystem[];
};

/** Pourquoi le dernier essai a manqué : GitHub n'a pas répondu, a refusé (trop de demandes), ou a répondu autre chose qu'une version. */
export type CheckError = "injoignable" | "refus" | "illisible";

type Stored = { repo: string; checkedAt: string | null; etag: string | null; latest: Release | null; error: CheckError | null };

const empty = (): Stored => ({ repo: env.UPDATE_REPO, checkedAt: null, etag: null, latest: null, error: null });

async function read(): Promise<Stored> {
  const row = await runReal(() => one<{ value: string }>("SELECT value FROM app_kv WHERE `key` = ?", [KEY]));
  try {
    const s = JSON.parse(row?.value ?? "null") as Stored | null;
    // Dépôt suivi changé depuis : ce qui est gardé ne vaut plus.
    return s && s.repo === env.UPDATE_REPO ? { ...empty(), ...s } : empty();
  } catch {
    return empty();
  }
}

const save = (s: Stored) => runReal(() => exec("INSERT INTO app_kv (`key`, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [KEY, JSON.stringify(s)]));

const releaseShape = z.object({
  tag_name: z.string(),
  html_url: z.string().optional(),
  body: z.string().nullish(),
  published_at: z.string().nullish(),
  assets: z.array(z.object({ name: z.string() })).optional(),
});

const headers = { "User-Agent": "Pecule", Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };

/** Ce que la version publiée dit d'elle-même dans son `package.json` : depuis quelle version elle se met à jour directement. */
async function readDepuis(repo: string, tag: string): Promise<string | null> {
  try {
    const r = await fetch(`https://raw.githubusercontent.com/${repo}/${encodeURIComponent(tag)}/package.json`, { headers: { "User-Agent": headers["User-Agent"] }, signal: AbortSignal.timeout(10_000) });
    if (!r.ok) return null;
    return cleanVersion(((await r.json()) as { pecule?: { depuis?: unknown } }).pecule?.depuis as string | undefined);
  } catch {
    return null;
  }
}

/** Interroge GitHub et rend ce qu'il faut garder. Une panne ou un refus garde la dernière réponse connue, avec sa raison. */
async function ask(prev: Stored): Promise<Stored> {
  const repo = env.UPDATE_REPO;
  const now = new Date().toISOString();
  let res: Response;
  try {
    res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      // Une réponse gardée sans ses pièces jointes (version d'avant) est relue en entier, même inchangée.
      headers: { ...headers, ...(prev.etag && prev.latest?.apps ? { "If-None-Match": prev.etag } : {}) },
      signal: AbortSignal.timeout(10_000),
    });
  } catch (e) {
    console.warn(`[mise à jour] GitHub injoignable : ${e instanceof Error ? e.message : String(e)}`);
    return { ...prev, checkedAt: now, error: "injoignable" };
  }
  // Rien n'a changé depuis la dernière réponse.
  if (res.status === 304) return { ...prev, checkedAt: now, error: null };
  // Aucune version publiée, ou dépôt qui n'est pas public.
  if (res.status === 404) return { ...prev, checkedAt: now, etag: null, latest: null, error: null };
  if (!res.ok) {
    console.warn(`[mise à jour] GitHub a répondu ${res.status}`);
    return { ...prev, checkedAt: now, error: "refus" };
  }
  const parsed = releaseShape.safeParse(await res.json().catch(() => null));
  const version = parsed.success ? cleanVersion(parsed.data.tag_name) : null;
  if (!parsed.success || !version) return { ...prev, checkedAt: now, error: "illisible" };
  const tag = parsed.data.tag_name;
  // L'adresse affichée est toujours celle de la version sur GitHub, quoi que dise la réponse.
  const url = `https://github.com/${repo}/releases/tag/${encodeURIComponent(tag)}`;
  const known = prev.latest?.tag === tag ? prev.latest.depuis : null;
  const depuis = known ?? (updateState(VERSION, version).kind === "a-jour" ? null : await readDepuis(repo, tag));
  return {
    repo,
    checkedAt: now,
    etag: res.headers.get("etag"),
    // Le tableau des formats de la version n'est pas gardé : l'écran affiche la commande de cette installation.
    latest: {
      version,
      tag,
      url,
      notes: releaseChanges(parsed.data.body ?? "").slice(0, NOTES_MAX),
      publishedAt: parsed.data.published_at ?? null,
      depuis,
      ...(parsed.data.assets ? { apps: appSystems(parsed.data.assets.map((file) => file.name)) } : {}),
    },
    error: null,
  };
}

let running: Promise<Stored> | null = null;

/**
 * Demande à GitHub la dernière version publiée, au plus une fois toutes les vingt heures (`force` : tout de suite).
 * Sans effet quand la vérification est coupée (UPDATE_CHECK=0).
 */
export function checkUpdates({ force = false } = {}): Promise<Stored> {
  running ??= (async () => {
    const prev = await read();
    if (!env.UPDATE_CHECK) return prev;
    if (!force && prev.checkedAt && Date.now() - Date.parse(prev.checkedAt) < FRESH) return prev;
    const next = await ask(prev);
    await save(next);
    const before = stateOf(prev);
    const after = stateOf(next);
    if (after.kind !== "a-jour" && (before.kind === "a-jour" || before.version !== after.version)) console.log(`[mise à jour] Pécule ${after.version} est publiée (en service : ${VERSION})`);
    return next;
  })().finally(() => {
    running = null;
  });
  return running;
}

export type UpdateStatus = {
  /** Version en service. */
  version: string;
  /** Ce qu'elle a changé pour le foyer (Markdown), inscrit dans le serveur à sa construction ; vide si elle ne le dit pas. */
  notes: string;
  /** La question est posée à GitHub chaque jour (UPDATE_CHECK). */
  enabled: boolean;
  repo: string;
  checkedAt: string | null;
  /** Raison du dernier essai manqué ; `null` s'il a abouti. */
  error: CheckError | null;
  state: UpdateState;
  /** La version plus récente, quand il y en a une. */
  latest: Release | null;
  /** Installation par Docker : la mise à jour passe par l'image publiée. */
  docker: boolean;
  image: string;
  /** Façon dont cette installation est tenue (`src/lib/install.ts`). */
  install: InstallKind;
  /** Commande qui installe la dernière version sur le serveur, pour cette installation ; aucune dans l'appli de bureau, qui la propose elle-même. */
  command: string | null;
  /** Commande qui installe d'abord la version palier, quand il en faut une. */
  commandPalier: string | null;
  /** Sauvegardes écrites par le serveur avant une migration, la plus récente d'abord, et leur dossier. */
  backups: ServerBackup[];
  backupDir: string;
  backupBeforeMigration: boolean;
};

/** Le système de cet ordinateur, pour l'appli de bureau qui porte son Pécule. */
const hostSystem = (): ShellSystem => (process.platform === "win32" ? "windows" : process.platform === "linux" ? "linux" : "mac");

/**
 * Où en est cette installation. Dans l'appli de bureau, Pécule ne se met à jour qu'avec elle : une version publiée
 * sans l'appli de cet ordinateur n'y est pas une mise à jour — ni annoncée, ni proposée, ni notifiée.
 */
function stateOf(s: Stored): UpdateState {
  if (!env.UPDATE_CHECK) return { kind: "a-jour" };
  if (installKind() === "bureau" && !appCarried(s.latest?.apps, hostSystem())) return { kind: "a-jour" };
  return updateState(VERSION, s.latest?.version, s.latest?.depuis);
}

/** Une version plus récente est-elle publiée ? Lecture de ce qui est gardé, rien d'autre (menu, notification). */
export const updateAvailable = async (): Promise<UpdateState> => stateOf(await read());

/**
 * Ce que l'accueil annonce à ce membre, d'après la dernière réponse gardée (aucun appel à l'extérieur) : une version
 * plus récente que ce Pécule — pour l'administrateur —, ou que l'appli de bureau dont la fenêtre fait la demande
 * (`shell` : la version qu'elle annonce) — pour tout membre, c'est son ordinateur. Règles : `src/lib/update-notice.ts`.
 * Un membre ordinaire n'y lit rien du serveur : la version publiée et ses notes sont publiques, la sienne vient de lui.
 */
export async function updateNotice(who: { admin: boolean; shell: string | null; system: ShellSystem }): Promise<UpdateNotice | null> {
  if (!env.UPDATE_CHECK) return null;
  const { latest } = await read();
  const install = installKind();
  // L'appli qui porte son Pécule est celle de cet ordinateur ; ailleurs, la fenêtre dit son système en s'annonçant.
  const appFiles = appCarried(latest?.apps, install === "bureau" ? hostSystem() : who.system);
  const found = noticeTargets({ latest: latest?.version, server: VERSION, install, admin: who.admin, shell: who.shell, appFiles });
  return found && latest ? { ...found, notes: latest.notes, url: latest.url, publishedAt: latest.publishedAt } : null;
}

/** Où en est cette installation, d'après la dernière réponse gardée (aucun appel à l'extérieur). */
export async function updateStatus(): Promise<UpdateStatus> {
  const s = await read();
  const state = stateOf(s);
  const kind = installKind();
  return {
    version: VERSION,
    notes: householdChanges(NOTES).slice(0, NOTES_MAX),
    enabled: env.UPDATE_CHECK,
    repo: env.UPDATE_REPO,
    checkedAt: env.UPDATE_CHECK ? s.checkedAt : null,
    error: env.UPDATE_CHECK ? s.error : null,
    state,
    latest: state.kind === "a-jour" ? null : s.latest,
    docker: kind === "docker",
    install: kind,
    image: DOCKER_IMAGE,
    command: updateCommand(kind),
    commandPalier: state.kind === "palier" ? versionCommand(kind, state.palier) : null,
    backups: listServerBackups(),
    backupDir: backupDir(),
    backupBeforeMigration: env.BACKUP_BEFORE_MIGRATION,
  };
}

let scheduled = false;

/** Une vérification peu après le démarrage, puis toutes les six heures (elle ne part vraiment qu'une fois par jour). */
export function scheduleUpdateCheck(ready: () => boolean = () => true) {
  if (scheduled || !env.UPDATE_CHECK) return;
  scheduled = true;
  // Jamais pendant une maintenance (restauration d'une sauvegarde) : rien ne s'écrit alors dans la base.
  const run = () => void (ready() && checkUpdates().catch((e) => console.error("[mise à jour] vérification en échec", e)));
  setTimeout(run, 90_000).unref();
  setInterval(run, 6 * 3_600_000).unref();
}
