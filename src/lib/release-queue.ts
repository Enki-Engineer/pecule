/*
 * Publier une version sans se marcher dessus (`scripts/etiquette.mjs`). L'appli pour Mac se fabrique et s'essaie sur
 * une machine Mac de GitHub ; quand aucune ne se libère en un quart d'heure, GitHub rend la main (« The job was not
 * acquired by Runner ») : la tâche est « annulée » sans avoir rien joué. Deux étiquettes poussées ensemble suffisent.
 * La demande est alors refaite d'elle-même, deux fois au plus (`MAC_REQUESTS` : par le flux du Mac sur une branche
 * de contrôle, par le flux « Publication » pour une version, un appel du flux du Mac par demande) ; trois refus de
 * suite, et la publication finit sans que rien ne soit en cause. Règles pures : qui occupe la machine, et ce qu'une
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

/** La tâche du flux « Publication » qui crée la version sur GitHub et avance « stable » (`publication.yml`). */
export const PUBLISHING_JOB = "publication";

/**
 * Ce qu'une publication terminée a donné :
 *  - « publiee » : tout est passé — ou la tâche qui crée la version est passée, quoi qu'il soit arrivé à ce qui la
 *    suit sans la retenir (la fiche du registre MCP) ou à ce qui la précède sans l'empêcher (une demande de machine
 *    Mac refusée, dont la reprise a remis l'appli : GitHub dit alors le flux en échec — « failure » après un vrai
 *    refus, relevé le 24/12/2026 ; « cancelled » après une tâche annulée à la main) : la version est là, et la
 *    redemander rejouerait ses tâches sur une version déjà créée ;
 *  - « sans-machine » : rien n'a échoué, mais une tâche a été annulée avant sa première étape — elle n'a pas eu de
 *    machine, celle du Mac (ses trois demandes), de Windows ou de Linux — et la version n'est pas créée. La
 *    redemander suffit. C'est aussi ce que donne une étiquette d'avant la 1.143.1 dont la première demande de Mac
 *    a été refusée : son flux, qui est celui de son commit, ne signe pas ce qu'une reprise a remis — seule une
 *    première demande servie la fait sortir ;
 *  - « echec » : une tâche a joué et n'est pas passée (un essai de l'appli pour Mac, pour Windows ou pour Linux,
 *    une fabrication) : rien n'est publié, il faut lire son journal, et un correctif est une nouvelle version. Une
 *    tâche arrêtée après avoir commencé — par son délai, que GitHub dit « annulée », ou par quelqu'un — a joué : à
 *    côté d'une demande de machine refusée, elle ne fait pas une publication « sans machine ».
 */
export function publicationOutcome(conclusion: string | null, jobs: QueueJob[]): "publiee" | "sans-machine" | "echec" {
  if (conclusion === "success" || jobs.some((j) => j.name === PUBLISHING_JOB && j.conclusion === "success")) return "publiee";
  const failed = jobs.some((j) => j.conclusion === "failure" || j.conclusion === "timed_out" || (j.conclusion === "cancelled" && (j.steps?.length ?? 0) > 0));
  const neverRan = jobs.some((j) => j.conclusion === "cancelled" && (j.steps?.length ?? 0) === 0);
  return !failed && neverRan ? "sans-machine" : "echec";
}

/** Les tâches annulées avant leur première étape : celles qui n'ont pas eu de machine. */
export const unserved = <T extends QueueJob>(jobs: T[]): T[] => jobs.filter((j) => j.conclusion === "cancelled" && (j.steps?.length ?? 0) === 0);

/**
 * Les demandes de machine Mac du flux du Mac, dans leur ordre : la première, puis ses deux reprises, qui ne partent
 * que si la demande d'avant n'a pas eu de machine (`bureau.yml` ; un test compare ces noms aux siens). Sur une
 * branche de contrôle, les trois sont des tâches de ce flux. Pour une version, chaque demande est un appel à part
 * du flux, réduit à sa première tâche (`seule`) : la publication les nomme sous la tâche qui appelle — « bureau /
 * mac », « bureau-2 / mac », « bureau-3 / mac » —, et les reprises du flux appelé y sont sautées. (Jusqu'à la
 * 1.143.0, un seul appel portait les trois : « bureau / mac (reprise 1) ».) Dans tous les cas, une demande de Mac
 * se reconnaît à la fin de son nom.
 */
export const MAC_REQUESTS = ["mac", "mac (reprise 1)", "mac (reprise 2)"] as const;

const macRequest = (job: QueueJob): boolean => (MAC_REQUESTS as readonly string[]).includes(job.name.split(" / ").at(-1)!);

/**
 * Les demandes de machine Mac restées sans réponse : annulées avant leur première étape. Une, ou deux, et l'appli a
 * quand même été faite par la demande suivante ; trois, et le flux n'a pas eu de Mac du tout.
 */
export const refusedMac = <T extends QueueJob>(jobs: T[]): T[] => unserved(jobs).filter(macRequest);

/**
 * Dans une publication faite, ce qui n'est pas passé à côté d'elle : à dire, sans dire la version en échec. Une
 * demande de machine Mac refusée n'en est pas : rien n'y a été joué, et sa reprise a remis l'appli — elle se dit à
 * part (`refusedMac`).
 */
export const besides = <T extends QueueJob>(jobs: T[]): T[] => {
  const refused: QueueJob[] = refusedMac(jobs);
  return jobs.filter((j) => j.name !== PUBLISHING_JOB && j.conclusion !== null && !["success", "skipped", "neutral"].includes(j.conclusion) && !refused.includes(j));
};

/** Le temps laissé à une publication restée sans machine pour être redemandée, avant qu'un essai de contrôle passe. */
export const OWED_MS = 30 * 60_000;

/**
 * Les publications qui viennent de finir sans être passées (depuis moins de `OWED_MS`) : si l'une n'a pas eu de
 * machine, elle sera redemandée, et un essai de contrôle la laisse passer d'abord — la publication d'une version
 * compte plus que l'essai d'une branche.
 */
export const recentFailures = <T extends QueueRun & { conclusion?: string | null; updatedAt?: string }>(runs: T[], now: number): T[] =>
  runs.filter((r) => r.name === "Publication" && r.status === "completed" && r.conclusion !== "success" && r.conclusion !== "skipped" && !!r.updatedAt && now - Date.parse(r.updatedAt) < OWED_MS);

/**
 * Le flux qui essaie l'appli pour Windows sur une branche « bureau/… », et que la publication appelle pour une
 * version : son socle sur une machine, la fabrication de la coque et de son installateur puis leurs essais sur une
 * autre, en même temps (`WINDOWS_JOBS`). Il ne prend pas de machine Mac.
 */
export const WINDOWS_WORKFLOW = "Appli de bureau (Windows)";

/**
 * Les tâches du flux de Windows, sous les noms qu'il leur donne (`bureau-windows.yml` ; un test compare). La
 * publication les nomme sous la tâche qui appelle ce flux : « windows / socle », « windows / appli ».
 */
export const WINDOWS_JOBS = ["socle", "appli"] as const;

/**
 * Le flux qui essaie l'appli pour Linux sur une branche « bureau/… », et que la publication appelle pour une
 * version : son socle, la fabrication de son AppImage, puis l'essai de ce fichier sur chaque système. Il ne prend pas
 * de machine Mac.
 */
export const LINUX_WORKFLOW = "Appli de bureau (Linux)";

type Bilan = { steps: { name: string; outcome: string }[]; good: boolean };

/**
 * Le bilan qu'une tâche d'un flux de l'appli écrit à sa dernière étape (« windows — essais de Pécule : success ·
 * préparation : success · … »), lu dans son journal : chaque étape et ce qu'elle a donné. `system` : le mot par
 * lequel la ligne commence (« windows », « linux »). Sur une branche de contrôle, une étape en échec ne fait pas
 * échouer le flux : c'est cette ligne qui dit ce qui est passé ; pour une version, c'est l'étape du bilan qui
 * échoue, et cette ligne dit pourquoi. Rien si le journal ne la porte pas. Dans le journal d'un flux entier, c'est
 * la dernière ligne qui est lue, celle d'une seule tâche : le bilan de toutes se demande à `jobsBilan`.
 */
export function flowBilan(log: string, system: "windows" | "linux"): Bilan | null {
  const line = [...log.matchAll(new RegExp(`${system} — ([^·\\n:]+ : [a-z]+(?: · [^·\\n:]+ : [a-z]+)*)`, "g"))].at(-1);
  if (!line) return null;
  const steps = line[1]!.split(" · ").map((part) => {
    const at = part.lastIndexOf(" : ");
    return { name: part.slice(0, at).trim(), outcome: part.slice(at + 3).trim() };
  });
  return { steps, good: steps.every((step) => step.outcome === "success") };
}

/**
 * Le bilan d'un flux à plusieurs tâches — celui de Windows : le socle, et l'appli fabriquée puis essayée ; celui de
 * Linux : le socle, la fabrication de l'AppImage, puis son essai sur chaque système. Chaque tâche écrit sa ligne à
 * sa dernière étape ; le journal d'un flux (« gh run view --log ») commence chaque ligne par le nom de sa tâche,
 * puis une tabulation : le bilan est celui de toutes, chaque étape dite sous le nom de sa tâche. Une tâche qui n'a
 * pas écrit sa ligne n'y figure pas — arrêtée avant, ou restée sans machine, elle a empêché le flux de passer, et
 * c'est sa conclusion qui le dit (`scripts/etiquette.mjs`) ; sautée faute de ce qu'elle attendait, c'est la ligne
 * de la tâche qui devait le lui fournir.
 */
export function jobsBilan(log: string, system: "windows" | "linux"): Bilan | null {
  const byJob = new Map<string, string[]>();
  for (const line of log.split("\n")) {
    const job = line.includes("\t") ? line.slice(0, line.indexOf("\t")) : "";
    const lines = byJob.get(job);
    if (lines) lines.push(line);
    else byJob.set(job, [line]);
  }
  const told = [...byJob].flatMap(([job, lines]) => {
    const bilan = flowBilan(lines.join("\n"), system);
    return bilan ? [{ job, bilan }] : [];
  });
  if (!told.length) return null;
  const steps = told.flatMap(({ job, bilan }) => bilan.steps.map((step) => ({ name: told.length > 1 && job ? `${job}, ${step.name}` : step.name, outcome: step.outcome })));
  return { steps, good: steps.every((step) => step.outcome === "success") };
}

/**
 * Ce qui a retenu une version sous Windows et sous Linux. Leurs étapes sont souples : la tâche n'échoue qu'à son
 * bilan, sa dernière étape, et c'est lui qui nomme celles qui ne sont pas passées. `jobs` : les tâches de la
 * publication (« windows / socle », « windows / appli », « linux / socle », « linux / essai (ubuntu-24.04) »…) ;
 * `log` : le journal de ses étapes en échec (« gh run view --log-failed »). Une ligne par système dont une tâche a
 * échoué et dont le journal porte le bilan — celui de chaque tâche qui l'a écrit, ses étapes sous son nom quand
 * elles sont plusieurs ; un journal qui ne se lit pas ne retire rien à ce qui est dit par ailleurs.
 */
export function heldSteps(jobs: QueueJob[], log: string): { system: "Windows" | "Linux"; steps: string[] }[] {
  const failed = jobs.filter((j) => j.conclusion === "failure" || j.conclusion === "timed_out");
  const missed = (bilan: Bilan | null): string[] => (bilan?.steps ?? []).filter((step) => step.outcome !== "success").map((step) => `${step.name.replace(/^(?:windows|linux) \/ /, "")} : ${step.outcome}`);
  const told = [
    { system: "Windows" as const, steps: failed.some((j) => /^windows\b/i.test(j.name)) ? missed(jobsBilan(log, "windows")) : [] },
    { system: "Linux" as const, steps: failed.some((j) => /^linux\b/i.test(j.name)) ? missed(jobsBilan(log, "linux")) : [] },
  ];
  return told.filter((line) => line.steps.length > 0);
}

/** L'étiquette d'une version (« v1.22.0 »), ou rien si la version n'en est pas une. */
export const tagOf = (version: string): string | null => (/^\d+\.\d+\.\d+$/.test(version) ? `v${version}` : null);

/** Combien de fois une lecture de GitHub se redemande avant que le suivi renonce. */
export const GITHUB_TRIES = 5;

/**
 * Ce que « gh » dit quand GitHub n'a pas répondu — une erreur de son serveur (« HTTP 502: Server Error »), un délai
 * dépassé, une connexion coupée — est une panne passagère : ce n'est pas une réponse, la lecture se redemande. Un
 * refus (401, 403, 404, 422) n'en est pas une : il se dit tel quel. Ne vaut que pour une lecture (`githubRead`) —
 * une demande qui change quelque chose a peut-être été prise avant la panne.
 */
export const passingFailure = (said: string): boolean => /\bHTTP 5\d\d\b/.test(said) || /\btimeout\b|timed out|connection reset|unexpected EOF/i.test(said);

/** Une demande à « gh » qui ne fait que lire (« run list », « run view », « release view ») : elle se refait sans dégât. */
export const githubRead = (args: readonly string[]): boolean => args[1] === "list" || args[1] === "view";
