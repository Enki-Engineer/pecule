import type { ItemStatus } from "./imports.ts";

/*
 * Où en est la lecture d'un import : règles pures de ce que l'écran en montre — l'encart en tête du lot, la ligne
 * de l'import dans le Coffre, le message qui dit qu'elle est finie. Un fichier « envoi » n'est pas arrivé : il
 * n'est pas lu, et l'écran ne dit jamais « lecture » pour lui — un envoi interrompu le laisse là sans fin.
 */

/**
 * « lecture » : le serveur lit, ou va lire. « pause » : des fichiers attendent, et rien ne les lira tant qu'un
 * plafond n'est pas relevé. « envoi » : il ne reste que des fichiers qui ne sont pas arrivés. « repos » : plus rien.
 */
export type ReadingPhase = "lecture" | "pause" | "envoi" | "repos";

export type Reading = {
  phase: ReadingPhase;
  /** Tous les fichiers du lot. */
  total: number;
  /** Ceux dont le sort est réglé : lus, rangés, écartés, en erreur. */
  done: number;
  /** Ceux que le serveur lit à cet instant. */
  reading: number;
  /** Ceux qui attendent leur tour. */
  waiting: number;
  /** Ceux qui ne sont pas arrivés. */
  sending: number;
};

export type ReadingFlags = { /** Le plafond du lot est atteint. */ capped?: boolean; /** Le plafond du mois arrête les lectures de fond. */ budgetPaused?: boolean };

const count = (n: unknown): number => {
  const v = Number(n);
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
};

/** Où en est un lot, d'après le compte de ses fichiers par état. */
export function readingOf(counts: Partial<Record<ItemStatus, number>>, flags: ReadingFlags = {}): Reading {
  const sending = count(counts.envoi);
  const waiting = count(counts.attente);
  const reading = count(counts.lecture);
  const total = Object.values(counts).reduce((sum: number, n) => sum + count(n), 0);
  const done = total - sending - waiting - reading;
  // Une lecture déjà partie finit, plafond atteint ou non ; ce qui attend, lui, ne partira pas.
  const phase: ReadingPhase = reading > 0 ? "lecture" : waiting > 0 ? (flags.capped || flags.budgetPaused ? "pause" : "lecture") : sending > 0 ? "envoi" : "repos";
  return { phase, total, done, reading, waiting, sending };
}

/** Ce que la liste des imports dit d'un lot (`GET /imports`). Les champs ajoutés manquent à une réponse gardée d'avant. */
export type ReadingLine = { status: string; files: number; sending?: number; waiting?: number; reading?: number; cost_eur?: number; cost_cap_eur?: number; to_review?: number; failed?: number; noted?: number };

/** Où en est un lot de la liste. Un lot annulé ne lit plus rien. */
export function lineReading(line: ReadingLine, budgetPaused = false): Reading {
  const sending = count(line.sending);
  const waiting = count(line.waiting);
  const reading = count(line.reading);
  const rest = Math.max(0, count(line.files) - sending - waiting - reading);
  if (line.status !== "ouvert") return { phase: "repos", total: count(line.files), done: count(line.files), reading: 0, waiting: 0, sending: 0 };
  const cap = Number(line.cost_cap_eur);
  const capped = Number.isFinite(cap) && Number(line.cost_eur ?? 0) >= cap && waiting > 0;
  return readingOf({ envoi: sending, attente: waiting, lecture: reading, range: rest }, { capped, budgetPaused });
}

/**
 * Ce qu'une lecture finie laisse derrière elle, hors de ce qui est simplement à sa place. L'écran ne dit « tout est
 * à sa place » que si les trois sont à zéro : un document rangé dont rien n'a pu être tiré n'est pas une réussite.
 */
export type ReadingLeft = {
  /** Lus, à relire avant d'entrer dans les écrans. */
  review: number;
  /** Pas lus : une erreur. */
  failed: number;
  /** Rangés au coffre avec une remarque : document non reconnu, ou dont les données n'ont pas pu être tirées. */
  noted: number;
};

/** Ce que laisse un lot, d'après ses fichiers. */
export function batchLeft(counts: Partial<Record<ItemStatus, number>>, items: readonly { status: ItemStatus; error?: string | null }[]): ReadingLeft {
  return { review: count(counts.a_relire), failed: count(counts.erreur), noted: items.filter((i) => i.status === "range" && !!i.error).length };
}

/** Ce que laisse un lot, d'après sa ligne dans la liste des imports (`failed` et `noted` manquent à une réponse gardée d'avant). */
export const lineLeft = (line: Pick<ReadingLine, "to_review" | "failed" | "noted">): ReadingLeft => ({ review: count(line.to_review), failed: count(line.failed), noted: count(line.noted) });

/** Ce qui demande un coup d'œil sans être une relecture : rien n'en est arrivé dans les écrans. */
export const leftAside = (left: ReadingLeft): number => left.failed + left.noted;

/** La part faite, pour une jauge : entre 0 et 1. Un lot vide n'a rien de fait. */
export const readingRatio = (r: Pick<Reading, "done" | "total">): number => (r.total > 0 ? Math.min(1, Math.max(0, r.done / r.total)) : 0);

/**
 * Une lecture qu'on suivait vient-elle de s'arrêter ? Oui quand elle lisait et ne lit plus — finie, ou mise en
 * pause. Un lot qu'on n'a jamais vu lire ne « finit » pas : rien à annoncer.
 */
export const readingEnded = (before: ReadingPhase | undefined, after: ReadingPhase): boolean => before === "lecture" && after !== "lecture";

/** Les noms des fichiers en cours de lecture : le premier, et combien d'autres avec lui. */
export function readingNames(items: readonly { path: string; title?: string | null; status: ItemStatus }[]): { first: string; others: number } | null {
  const now = items.filter((i) => i.status === "lecture");
  if (!now.length) return null;
  const name = (i: { path: string; title?: string | null }) => i.title || (i.path.split("/").pop() ?? i.path);
  return { first: name(now[0]), others: now.length - 1 };
}

/** Le délai avant de montrer une attente : ce qui finit plus vite ne fait pas clignoter l'écran. */
export const NOTE_DELAY_MS = 450;
/** La durée de l'éclat du pourtour, à l'instant où un dépôt est pris (src/styles/lecture.css : la même). */
export const FLASH_MS = 1150;
/** Le rythme auquel l'écran redemande où en est une lecture qu'il suit hors de son lot. */
export const WATCH_EVERY_MS = 4000;
