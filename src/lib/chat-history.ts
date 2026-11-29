/*
 * Historique des conversations de l'assistant : rangement par ancienneté (« Aujourd'hui », « Hier »…),
 * les épinglées en tête, et titre d'une conversation. Fonctions pures : le jour est celui de l'appareil.
 */

import { t } from "./i18n.ts";
import { fold, hideOpenMarks, plainMarkdown, type CalloutKind } from "./markdown.ts";

type Spoken = { role: string; text: string };

/** Première question d'une conversation, sur une ligne. */
export const firstQuestion = (display: readonly Spoken[]): string => (display.find((d) => d.role === "user")?.text ?? "").replace(/\s+/g, " ").trim();

/**
 * Titre d'une conversation : celui que le membre lui a donné, sinon le titre court trouvé par l'IA (`auto`), sinon
 * sa première question.
 */
export const threadTitle = (title: string | null, display: readonly Spoken[], auto?: string | null): string =>
  title?.trim() || auto?.trim() || (firstQuestion(display) || t("Conversation")).slice(0, 120);

/* ---------- Titre court, écrit par l'IA ---------- */

/** Au-delà, une première question est trop longue pour se lire d'un coup d'œil dans une liste : l'IA en tire un titre. */
export const SHORT_TITLE = 48;
/** Longueur d'un titre court, au plus. */
const TITLE_MAX = 80;

/**
 * Une conversation attend-elle son titre court ? Pas si le membre l'a nommée, ni si l'IA a déjà rendu le sien
 * (`auto` vide : elle n'a rien trouvé de mieux, on ne redemande pas), ni si sa première question est assez courte
 * pour servir de titre, ni tant que l'assistant n'y a rien répondu.
 */
export function wantsShortTitle(thread: { title: string | null; auto: string | null }, display: readonly Spoken[]): boolean {
  if (thread.title?.trim() || thread.auto != null) return false;
  return firstQuestion(display).length > SHORT_TITLE && display.some((d) => d.role === "assistant" && d.text.trim().length > 0);
}

/**
 * Le titre rendu par l'IA, mis au propre : une ligne, sans guillemets autour ni point à la fin. Rien (`null`) s'il
 * est vide, s'il dépasse quatre-vingts caractères (ce n'est plus un titre) ou s'il n'est pas nettement plus court
 * que la question : il n'apporterait rien, et la question reste alors le titre.
 */
export function cleanShortTitle(raw: string, question: string): string | null {
  let title = raw.replace(/\s+/g, " ").trim();
  title = title.replace(/^(?:titre|title|titel|titolo|título)\s*:\s*/i, "");
  title = title.replace(/^[«»"“”„'‘’\s]+|[«»"“”„'‘’\s.。]+$/g, "");
  if (title.length < 3 || title.length > TITLE_MAX || title.length > question.replace(/\s+/g, " ").trim().length * 0.8) return null;
  return title;
}

/* ---------- Extraits : sous le titre, et là où la recherche a trouvé ---------- */

/** Un texte coupé à `max` caractères sur un mot, suivi de « … ». */
function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.!?–—-]+$/, "")}…`;
}

/** Un message sur une ligne, sans ses marques de mise en forme ni les puces de ses listes. */
const oneLine = (text: string): string =>
  plainMarkdown(hideOpenMarks(text))
    .replace(/^\s*(?:[-*•]|\d+[.)])\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Ce qu'une ligne de l'historique dit d'une conversation sous son titre : le début de la dernière réponse de
 * l'assistant. Rien tant qu'il n'a pas répondu (la question, elle, est déjà dans le titre).
 */
export function threadExcerpt(display: readonly Spoken[], max = 140): string {
  const last = display.findLast((d) => d.role === "assistant" && d.text.trim().length > 0);
  return last ? clip(oneLine(last.text), max) : "";
}

/** Les mots d'une recherche, comme elle les compare : sans accents ni casse, huit au plus. */
export const searchWords = (search: string): string[] => fold(search).split(/\s+/).filter(Boolean).slice(0, 8);

/**
 * Un texte plié caractère par caractère (sans accents ni casse), avec la place de chaque caractère plié dans
 * l'original : ce qui est trouvé dans le texte plié se retrouve ainsi dans le texte tel qu'il est écrit.
 */
function foldMap(text: string): { folded: string; at: number[] } {
  let folded = "";
  const at: number[] = [];
  let i = 0;
  for (const ch of text) {
    const f = fold(ch);
    for (let k = 0; k < f.length; k++) at.push(i);
    folded += f;
    i += ch.length;
  }
  return { folded, at };
}

/** Passages d'un texte qui portent un des mots cherchés : [début, fin[ dans le texte d'origine, réunis s'ils se touchent. */
function hitRanges(text: string, words: readonly string[]): [number, number][] {
  const { folded, at } = foldMap(text);
  const found: [number, number][] = [];
  for (const w of words) {
    if (!w) continue;
    for (let i = folded.indexOf(w); i !== -1; i = folded.indexOf(w, i + w.length)) found.push([at[i], i + w.length < at.length ? at[i + w.length] : text.length]);
  }
  found.sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const r of found) {
    const last = out.at(-1);
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else out.push([r[0], r[1]]);
  }
  return out;
}

/**
 * Le passage d'une conversation où la recherche a trouvé : le premier message qui porte un de ses mots, pris
 * quelques mots avant. Rien (`null`) si aucun message ne le porte — le titre seul répondait.
 */
export function searchExcerpt(display: readonly Spoken[], words: readonly string[], max = 140): string | null {
  for (const d of display) {
    if (d.role !== "user" && d.role !== "assistant") continue;
    const line = oneLine(d.text);
    const hit = hitRanges(line, words)[0];
    if (!hit) continue;
    // Quelques mots avant le passage, pour le situer ; jamais au milieu d'un mot.
    let start = Math.max(0, hit[0] - 36);
    if (start > 0) {
      const space = line.indexOf(" ", start);
      start = space !== -1 && space < hit[0] ? space + 1 : hit[0];
      // Pas de ponctuation orpheline en tête (« : 412 € » après « Ce mois-ci »).
      while (start < hit[0] && /[\s:;,.!?–—-]/.test(line[start])) start++;
    }
    return `${start > 0 ? "…" : ""}${clip(line.slice(start), max)}`;
  }
  return null;
}

/** Un texte découpé en morceaux, ceux qui portent un mot cherché marqués : l'écran les surligne. */
export function markHits(text: string, words: readonly string[]): { text: string; hit: boolean }[] {
  const out: { text: string; hit: boolean }[] = [];
  let from = 0;
  for (const [a, b] of hitRanges(text, words)) {
    if (a > from) out.push({ text: text.slice(from, a), hit: false });
    out.push({ text: text.slice(a, b), hit: true });
    from = b;
  }
  if (from < text.length || !out.length) out.push({ text: text.slice(from), hit: false });
  return out;
}

export type HistoryGroup = "pinned" | "today" | "yesterday" | "week" | "month" | "older";

const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** Groupe d'une conversation d'après sa dernière activité (date ISO). */
export function historyGroup(updatedAt: string, pinned: boolean, now: Date = new Date()): HistoryGroup {
  if (pinned) return "pinned";
  const days = Math.round((dayStart(now) - dayStart(new Date(updatedAt))) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return "week";
  if (days < 31) return "month";
  return "older";
}

/** Conversations regroupées, dans l'ordre reçu (épinglées puis plus récentes d'abord). */
export function groupHistory<T extends { updatedAt: string; pinned: boolean }>(threads: T[], now: Date = new Date()): { group: HistoryGroup; threads: T[] }[] {
  const out: { group: HistoryGroup; threads: T[] }[] = [];
  for (const t of threads) {
    const group = historyGroup(t.updatedAt, t.pinned, now);
    const last = out.at(-1);
    if (last?.group === group) last.threads.push(t);
    else out.push({ group, threads: [t] });
  }
  return out;
}

/* ---------- Export d'une conversation en texte ---------- */

export type ExportItem = {
  role: "user" | "assistant" | "action";
  text: string;
  details?: string[];
  /** `pending` : une action proposée, que le membre n'a encore ni confirmée ni refusée. */
  status?: "done" | "declined" | "error" | "expired" | "pending";
  attachments?: { name: string }[];
  context?: string;
  charts?: { title?: string }[];
  at?: string;
  stopped?: boolean;
};

/** Les mots de l'export, dans la langue du membre (le serveur les donne par `t()`). */
export type ExportWords = {
  header: string;
  you: string;
  assistant: string;
  action: string;
  about: (label: string) => string;
  attachment: (name: string) => string;
  chart: (title: string) => string;
  /** Intitulé d'un encadré d'une réponse (« Attention », « Conseil »…). */
  callout: (kind: CalloutKind) => string;
  stopped: string;
  status: Record<NonNullable<ExportItem["status"]>, string>;
};

/**
 * Une conversation avec l'assistant en texte brut, à garder ou à transmettre : qui parle, quand, ce qui a été dit,
 * les actions proposées et ce qu'elles sont devenues. Une réponse y perd sa mise en forme — gras, couleurs,
 * surlignage, encadrés réduits à leur intitulé —, comme par « Copier » ; un lien vers un écran y garde son adresse
 * entière (`origin` : l'adresse de l'appli) ; un graphique n'y laisse que son titre.
 */
export function conversationText(title: string, items: readonly ExportItem[], words: ExportWords, moment: (iso: string) => string, origin?: string): string {
  const out = [title, words.header, ""];
  for (const m of items) {
    const who = m.role === "user" ? words.you : m.role === "assistant" ? words.assistant : words.action;
    out.push(`— ${who}${m.at ? ` · ${moment(m.at)}` : ""}${m.role === "action" && m.status ? ` · ${words.status[m.status]}` : ""}`);
    if (m.context) out.push(words.about(m.context));
    // Une réponse arrêtée peut finir sur une marque ouverte (« {+12 ») : elle ne s'écrit pas en clair.
    const text = m.role === "assistant" ? plainMarkdown(m.stopped ? hideOpenMarks(m.text) : m.text, { label: words.callout, origin }) : m.text.trim();
    if (text) out.push(text);
    for (const d of m.details ?? []) out.push(`  · ${d}`);
    for (const a of m.attachments ?? []) out.push(words.attachment(a.name));
    for (const c of m.charts ?? []) out.push(words.chart(c.title?.trim() || "—"));
    if (m.stopped) out.push(words.stopped);
    out.push("");
  }
  return `${out.join("\n").trimEnd()}\n`;
}

/** Nom du fichier d'export : le titre réduit à des lettres simples, et le jour. */
export function exportFileName(title: string, day: string): string {
  const slug = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return `pecule-conversation-${slug || "sans-titre"}-${day}.txt`;
}
