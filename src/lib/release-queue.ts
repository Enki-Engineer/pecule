/*
 * Publier une version sans se marcher dessus (`scripts/etiquette.mjs`). L'appli pour Mac se fabrique et s'essaie sur
 * une machine Mac de GitHub ; quand aucune ne se libère en un quart d'heure, GitHub rend la main (« The job was not
 * acquired by Runner ») : la tâche est « annulée » sans avoir rien joué, et la publication échoue sans que rien ne
 * soit en cause. Deux étiquettes poussées ensemble suffisent. Règles pures : qui occupe la machine, et ce qu'une
 * publication terminée a donné — pour attendre son tour avant d'étiqueter, et redemander ce qui n'a pas eu de machine.
 */

/** Un flux de GitHub, tel que `gh run list --json` le rend. */
export type QueueRun = { databaseId: number; name: string; status: string; headBranch?: string | null };
/** Une tâche d'un flux terminé (`gh run view --json jobs`). */
export type QueueJob = { name: string; conclusion: string | null; steps?: unknown[] | null };

/** Les flux qui prennent une machine Mac : la publication d'une version, l'essai d'une branche « bureau/… ». */
export const MAC_WORKFLOWS = ["Publication", "Appli de bureau"] as const;

/** Ceux qui ne sont pas finis : tant qu'il y en a, une étiquette de plus attendrait la machine — peut-être en vain. */
export const busyRuns = <T extends QueueRun>(runs: T[]): T[] => runs.filter((r) => (MAC_WORKFLOWS as readonly string[]).includes(r.name) && r.status !== "completed");

/**
 * Ce qu'une publication terminée a donné :
 *  - « publiee » : tout est passé ;
 *  - « sans-machine » : rien n'a échoué, mais une tâche a été annulée avant sa première étape — elle n'a pas eu de
 *    machine. La redemander suffit ;
 *  - « echec » : une tâche a joué et n'est pas passée (un essai, une fabrication) : il faut lire son journal, et un
 *    correctif est une nouvelle version.
 */
export function publicationOutcome(conclusion: string | null, jobs: QueueJob[]): "publiee" | "sans-machine" | "echec" {
  if (conclusion === "success") return "publiee";
  const failed = jobs.some((j) => j.conclusion === "failure" || j.conclusion === "timed_out");
  const neverRan = jobs.some((j) => j.conclusion === "cancelled" && (j.steps?.length ?? 0) === 0);
  return !failed && neverRan ? "sans-machine" : "echec";
}

/** Le temps laissé à une publication restée sans machine pour être redemandée, avant qu'un essai de contrôle passe. */
export const OWED_MS = 30 * 60_000;

/**
 * Les publications qui viennent de finir sans être passées (depuis moins de `OWED_MS`) : si l'une n'a pas eu de
 * machine, elle sera redemandée, et un essai de contrôle la laisse passer d'abord — la publication d'une version
 * compte plus que l'essai d'une branche.
 */
export const recentFailures = <T extends QueueRun & { conclusion?: string | null; updatedAt?: string }>(runs: T[], now: number): T[] =>
  runs.filter((r) => r.name === "Publication" && r.status === "completed" && r.conclusion !== "success" && r.conclusion !== "skipped" && !!r.updatedAt && now - Date.parse(r.updatedAt) < OWED_MS);

/** L'étiquette d'une version (« v1.22.0 »), ou rien si la version n'en est pas une. */
export const tagOf = (version: string): string | null => (/^\d+\.\d+\.\d+$/.test(version) ? `v${version}` : null);
