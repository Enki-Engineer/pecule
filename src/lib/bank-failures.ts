/*
 * Lecture de la banque : ce que Pécule fait d'un compte qui n'a pas pu être lu, et d'une source qui refuse sa clé.
 * Règles pures. Une lecture complète a lieu quelques fois par jour (les banques comptent les lectures) : un compte
 * que la banque n'a pas rendu cette fois-là n'attend pas la suivante, il est repris seul aux passages d'après.
 */

/**
 * Pourquoi un compte n'a pas été lu :
 * - « passagere » : la banque, ou le réseau, n'a pas répondu cette fois — cela se reprend ;
 * - « quota » : la banque a atteint sa limite de lectures du jour — rien à reprendre avant la lecture suivante ;
 * - « accord » : l'accord ou la clé ne permet plus de lire — c'est au membre de le redonner ;
 * - « autre » : tout le reste, à regarder (une demande que la banque refuse telle qu'elle est écrite, une erreur de Pécule).
 */
export type ReadFailureKind = "passagere" | "quota" | "accord" | "autre";

/** Ce que Pécule garde d'un compte non lu, jusqu'à la lecture qui réussit. */
export type ReadFailure = {
  /** Premier échec de la série, et dernier essai (dates ISO). */
  since: string;
  at: string;
  /** Essais depuis la dernière lecture complète (elle compte pour un), et depuis le premier échec. */
  tries: number;
  total: number;
  kind: ReadFailureKind;
  /** Code d'erreur d'Enable Banking, s'il en donne un (« ASPSP_ERROR »). */
  code: string | null;
  message: string;
  /** Le compte tel qu'il s'écrit au suivi technique : banque, nature, fin du numéro. */
  label: string;
};

/** Essais d'un compte entre deux lectures complètes : la lecture elle-même, puis deux reprises. */
export const MAX_TRIES = 3;
/** Délai avant de reprendre un compte : le planificateur passe chaque heure, la banque a eu le temps de se remettre. */
export const RETRY_AFTER_MINUTES = 45;
/** Essais manqués d'affilée à partir desquels une panne passagère est signalée : en deçà, elle se reprend sans bruit. */
export const ALERT_AFTER = 3;

const QUOTA = new Set(["ASPSP_RATE_LIMIT_EXCEEDED"]);
const CONSENT = new Set(["EXPIRED_SESSION", "CLOSED_SESSION", "REVOKED_SESSION", "SESSION_DOES_NOT_EXIST", "UNAUTHORIZED_ACCESS", "ASPSP_PSU_ACTION_REQUIRED", "ASPSP_ACCOUNT_NOT_ACCESSIBLE", "ACCOUNT_DOES_NOT_EXIST"]);
const PASSING = new Set(["ASPSP_ERROR", "ASPSP_TIMEOUT"]);

/**
 * Range un refus d'après le code d'Enable Banking, à défaut d'après le code HTTP. `status` absent ou nul : la demande
 * n'a pas eu de réponse (réseau coupé, délai dépassé).
 */
export function failureKind(f: { status?: number | null; code?: string | null }): ReadFailureKind {
  const code = (f.code ?? "").toUpperCase();
  if (QUOTA.has(code)) return "quota";
  if (CONSENT.has(code)) return "accord";
  if (PASSING.has(code)) return "passagere";
  const status = f.status ?? 0;
  if (!status) return "passagere";
  if (status === 429) return "quota";
  if (status === 401 || status === 403) return "accord";
  if (status === 408 || status >= 500) return "passagere";
  return "autre";
}

/** Ce qu'une lecture a donné, compte par compte. `full` : une lecture complète (sinon, une reprise des seuls comptes en échec). */
export type ReadOutcome = {
  full: boolean;
  /** Comptes lus cette fois. */
  read: string[];
  /** Comptes essayés sans succès. */
  failed: Record<string, Pick<ReadFailure, "kind" | "code" | "message" | "label">>;
  /** Comptes que les accords portent encore : ce qui n'y est plus n'est plus à lire. */
  known: string[];
};

/** Les comptes non lus après une lecture : ceux qu'elle a lus sortent, ceux qu'elle a manqués comptent un essai de plus. */
export function nextFailures(previous: Record<string, ReadFailure>, outcome: ReadOutcome, now: string): Record<string, ReadFailure> {
  const known = new Set(outcome.known);
  const read = new Set(outcome.read);
  const next: Record<string, ReadFailure> = {};
  for (const [key, f] of Object.entries(previous)) if (known.has(key) && !read.has(key)) next[key] = f;
  for (const [key, f] of Object.entries(outcome.failed)) {
    if (read.has(key) || !known.has(key)) continue;
    const before = previous[key];
    next[key] = { ...f, since: before?.since ?? now, at: now, tries: outcome.full ? 1 : (before?.tries ?? 0) + 1, total: (before?.total ?? 0) + 1 };
  }
  return next;
}

/** Un compte que Pécule reprendra de lui-même avant la prochaine lecture complète. */
export const retried = (f: Pick<ReadFailure, "kind" | "tries">) => f.kind === "passagere" && f.tries < MAX_TRIES;

/** Comptes à reprendre maintenant : une panne passagère, des essais encore permis, et le délai écoulé depuis le dernier. */
export function retryable(failures: Record<string, ReadFailure>, now: number): string[] {
  return Object.entries(failures)
    .filter(([, f]) => retried(f) && now - Date.parse(f.at) >= RETRY_AFTER_MINUTES * 60_000)
    .map(([key]) => key);
}

export type ReadAlert = { message: string; level: "erreur" | "alerte"; lines: string[] };

/** Messages du suivi technique. Ils ne portent ni compte ni nombre : une alerte qui se répète se regroupe, au lieu d'en ouvrir une par lecture. */
export const READ_ALERTS: Record<ReadFailureKind, { message: string; level: "erreur" | "alerte" }> = {
  passagere: { message: "Enable Banking : la banque ne répond pas pour certains comptes. Pécule les reprend à chaque lecture, et la première qui réussit rapporte les opérations manquantes.", level: "alerte" },
  quota: { message: "Enable Banking : la banque a atteint sa limite de lectures du jour. La lecture reprendra d'elle-même ; si cela revient, une autre installation lit peut-être les mêmes accords.", level: "alerte" },
  accord: { message: "Enable Banking : un accord ou une clé ne permet plus de lire la banque. Le détail dit lequel ; il se redonne dans Réglages → Comptes et banques.", level: "erreur" },
  autre: { message: "Enable Banking : des comptes n'ont pas pu être lus.", level: "erreur" },
};
/** Début commun de ces messages : ce qui se referme quand tout est lu de nouveau. */
export const READ_ALERT_PREFIX = "Enable Banking : ";

/** Une ligne du détail d'une alerte : le compte, le refus, depuis quand. */
export const failureLine = (f: ReadFailure) => `${f.label} : ${f.code ? `${f.code} — ` : ""}${f.message} (depuis le ${f.since.slice(0, 16).replace("T", " ")} UTC, ${f.total} essai${f.total > 1 ? "s" : ""})`;

/**
 * Ce qu'une lecture fait écrire au suivi technique : rien pour une panne passagère tant qu'il reste à la reprendre,
 * une alerte par genre de refus sinon. Seuls comptent les comptes essayés à cette lecture (`now`).
 */
export function readAlerts(failures: Record<string, ReadFailure>, now: string): ReadAlert[] {
  const tried = Object.values(failures).filter((f) => f.at === now && (f.kind !== "passagere" || f.total >= ALERT_AFTER));
  return (Object.keys(READ_ALERTS) as ReadFailureKind[])
    .map((kind) => ({ ...READ_ALERTS[kind], lines: tried.filter((f) => f.kind === kind).map(failureLine) }))
    .filter((a) => a.lines.length > 0);
}

/* ---------- Finta ---------- */

export const FINTA_ALERT_PREFIX = "Finta : ";

/**
 * Message du suivi technique pour une synchronisation de Finta qui échoue. Le texte de sa réponse porte un numéro de
 * demande, différent à chaque fois : il reste dans le détail de l'alerte, jamais dans son message — sans quoi chaque
 * échec ouvrait la sienne.
 */
export function fintaAlert(e: { status?: number | null; code?: string | null; path?: string | null; message?: string | null }): string {
  if (e.status === 401 || e.status === 403)
    return `${FINTA_ALERT_PREFIX}la clé posée par l'hébergement est refusée${e.code ? ` (${e.code})` : ""}. Remplace-la chez l'hébergeur (variable FINTA_API_KEY), ou débranche Finta dans Réglages → Comptes et banques.`;
  if (e.status) return `${FINTA_ALERT_PREFIX}synchronisation en échec (HTTP ${e.status}${e.code ? ` ${e.code}` : ""}${e.path ? ` sur ${e.path}` : ""}).`;
  return `${FINTA_ALERT_PREFIX}synchronisation en échec (${(e.message ?? "erreur inconnue").slice(0, 200)}).`;
}
