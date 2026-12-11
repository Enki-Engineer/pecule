import { addMonths } from "./periods.ts";

/*
 * Le calendrier qu'un agenda lit par son lien d'abonnement (src/server/ical.ts) : règles pures.
 *
 * Il porte l'échéancier du membre — tâches, dates à retenir, échéances calculées —, et, si le membre l'a voulu, ce
 * qui est attendu sur ses comptes : les prélèvements, les virements et les revenus qui reviennent chaque mois, tels
 * que le calendrier du mois les montre en pointillé. Un attendu n'est qu'une habitude : il n'a pas de rappel, et il
 * quitte l'agenda quand son opération est écrite.
 */

/** Une ligne de l'agenda : un jour entier. */
export type FeedEvent = {
  /** Le même d'une lecture à l'autre : c'est à lui que l'agenda reconnaît la ligne. */
  uid: string;
  /** AAAA-MM-JJ. */
  date: string;
  title: string;
  description?: string;
  url?: string;
  category: string;
  /** Rappel la veille à 9 h, qui dit ce texte ; sans lui, pas de rappel. */
  alarm?: string;
};

export type FeedHead = {
  name: string;
  timeZone: string;
  /** Instant de la lecture, en temps universel : AAAAMMJJTHHMMSSZ. */
  stamp: string;
};

const escapeText = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");
const bytes = (s: string) => new TextEncoder().encode(s).length;
const compact = (date: string) => date.slice(0, 10).replace(/-/g, "");

/** Le lendemain d'un jour (AAAA-MM-JJ). */
export function nextDay(date: string): string {
  const d = new Date(`${date.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** Lignes de 75 octets au plus (RFC 5545), suite précédée d'une espace ; un signe n'est jamais coupé en deux. */
export function foldLine(line: string): string {
  if (bytes(line) <= 75) return line;
  const parts: string[] = [];
  let cur = "";
  for (const ch of line) {
    if (bytes(cur + ch) > (parts.length ? 74 : 75)) {
      parts.push(cur);
      cur = "";
    }
    cur += ch;
  }
  parts.push(cur);
  return parts.join("\r\n ");
}

/** Le texte du calendrier (RFC 5545) : relu par l'agenda toutes les six heures. */
export function feedText(head: FeedHead, events: readonly FeedEvent[]): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Pecule//Echeancier//FR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(head.name)}`,
    `X-WR-TIMEZONE:${head.timeZone}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
    "X-PUBLISHED-TTL:PT6H",
  ];
  for (const e of events) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.uid.replace(/[^A-Za-z0-9:_-]/g, "-")}@pecule`,
      `DTSTAMP:${head.stamp}`,
      `DTSTART;VALUE=DATE:${compact(e.date)}`,
      `DTEND;VALUE=DATE:${compact(nextDay(e.date))}`,
      `SUMMARY:${escapeText(e.title)}`,
      ...(e.description ? [`DESCRIPTION:${escapeText(e.description)}`] : []),
      ...(e.url ? [`URL:${e.url}`] : []),
      `CATEGORIES:${escapeText(e.category)}`,
      "TRANSP:TRANSPARENT",
    );
    // Un jour entier commence à minuit : quinze heures plus tôt, c'est la veille à 9 h.
    if (e.alarm) lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escapeText(e.alarm)}`, "TRIGGER:-PT15H", "END:VALARM");
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

/* ---------- Ce qui est attendu sur les comptes ---------- */

/** Un attendu, tel que les récurrences le donnent (src/lib/recurring.ts). */
export type ExpectedLine = { month: string; day: number; amount: number; key: string };

/** Le jour d'un attendu : son jour habituel, ramené au dernier jour d'un mois plus court (le 31, en février). */
export function expectedDate(month: string, day: number): string {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(Math.min(Math.max(1, Math.round(day)), last)).padStart(2, "0")}`;
}

/** Empreinte courte d'un texte (FNV-1a, deux passes) : de quoi distinguer deux séries, pas de quoi cacher un secret. */
function shortHash(text: string): string {
  const pass = (seed: number) => {
    let h = seed;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16).padStart(8, "0");
  };
  return pass(0x811c9dc5) + pass(0x01234567);
}

/**
 * Identifiant d'un attendu dans l'agenda : propre à sa série et à son mois, et qui ne dit rien du libellé de la
 * banque. Deux contrats d'un même créancier portent le même nom, pas la même clé.
 */
export const expectedUid = (line: Pick<ExpectedLine, "month" | "key">): string => `attendu-${line.month.replace("-", "")}-${shortHash(line.key)}`;

/**
 * Les attendus que l'échéancier ne dit pas déjà : la mensualité d'un crédit y est une échéance, avec son rappel —
 * le prélèvement qui la paie, attendu le même mois pour le même montant au centime, ferait une seconde ligne.
 */
export function withoutInstallments<T extends ExpectedLine>(expected: readonly T[], installments: readonly { date: string; amount: number | null | undefined }[]): T[] {
  const said = new Set(installments.filter((i) => i.amount != null).map((i) => `${i.date.slice(0, 7)}|${Math.round(Math.abs(i.amount!) * 100)}`));
  return expected.filter((e) => !(e.amount < 0 && said.has(`${e.month}|${Math.round(Math.abs(e.amount) * 100)}`)));
}

/** Les mois dont l'agenda reçoit les attendus : le mois en cours et les `ahead` suivants. */
export const expectedMonths = (current: string, ahead: number): string[] => Array.from({ length: ahead + 1 }, (_, i) => addMonths(current, i));

/* ---------- Le choix du membre ---------- */

/**
 * L'agenda reçoit-il les attendus ? Le choix du membre s'il en a fait un. Sinon : oui pour un abonnement qu'il crée
 * — la fiche le lui montre, allumé, avant le lien —, non pour un abonnement d'avant ce choix, qui ne change pas
 * tant que le membre n'y touche pas.
 */
export const feedExpected = (chosen: boolean | null | undefined, hasLink: boolean): boolean => chosen ?? !hasLink;

/** Le lien que les agendas ouvrent d'eux-mêmes : la même adresse, au schéma « webcal ». */
export const webcalUrl = (url: string): string => url.replace(/^https?:/i, "webcal:");
