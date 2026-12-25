/*
 * Requêtes vers l'API d'un exchange : en https, vers une adresse écrite dans le code, bornées en durée et en taille.
 * Jamais de nouvel essai automatique (une requête signée porte un numéro d'ordre) et jamais de secret dans une
 * erreur : seuls le code de la réponse et le message de l'exchange en sortent.
 */

import { tk, tn } from "../../lib/i18n.ts";
import { SaidError, type SaidVars } from "../../lib/said.ts";
import { readCapped } from "../net.ts";

const TIMEOUT_MS = 20_000;
const MAX_BYTES = 8_000_000;

/**
 * Lecture d'un exchange qui échoue. `refused` : la clé elle-même est en cause (fausse, expirée, sans le droit). Le
 * texte est une clé de traduction (marquée `tk`), sans point final : l'écran le met entre parenthèses dans sa phrase.
 */
export class ExchangeError extends SaidError {
  constructor(
    texte: string,
    readonly refused = false,
    vars?: SaidVars,
  ) {
    super(texte, vars);
  }
}

/** Ce que l'exchange a répondu, cité tel quel ; à défaut de message, le code de sa réponse. */
export const answered = (service: string, message: string, status: number, refused = false) => new ExchangeError(tk("{service} : {message}"), refused, { service, message: message || `HTTP ${status}` });
/** Il manque une partie de la clé : une source gardée sans elle. */
export const noSecret = (service: string) => new ExchangeError(tk("{service} : clé secrète manquante"), true, { service });
export const noPassphrase = (service: string) => new ExchangeError(tk("{service} : il manque la clé secrète ou la phrase de passe"), true, { service });
/** Note d'une lecture : le nombre de cryptos et de monnaies du compte. */
export const assetCount = (n: number) => tn("{n} actif", "{n} actifs", n);

export type Http = (url: string, init?: { method?: "GET" | "POST"; headers?: Record<string, string>; body?: string }) => Promise<{ status: number; body: unknown }>;

/** Réponse d'un exchange, lue comme du JSON quand c'en est (un refus arrive aussi en JSON, avec son code d'erreur). */
export const request: Http = async (url, init = {}) => {
  let res: Response;
  try {
    res = await fetch(url, { method: init.method ?? "GET", headers: { Accept: "application/json", "User-Agent": "Pecule", ...init.headers }, body: init.body, redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (e) {
    throw new ExchangeError(tk("{service} ne répond pas ({raison})"), false, { service: new URL(url).host, raison: e instanceof Error ? e.name : "?" });
  }
  const raw = await readCapped(res, MAX_BYTES);
  if (!raw) throw new ExchangeError(tk("{service} : {message}"), false, { service: new URL(url).host, message: { texte: tk("réponse trop grande") } });
  let body: unknown = null;
  try {
    body = JSON.parse(raw.toString("utf8"));
  } catch {
    body = null;
  }
  return { status: res.status, body };
};

/** Ce qu'un exchange rend pour un compte : soldes par symbole, et son propre cours en euros quand il le donne. */
export type ExchangeReading = {
  balances: { symbol: string; quantity: number; wallet?: string }[];
  pricesEur: Map<string, number>;
  /** Parties du compte qui n'ont pas pu être lues cette fois (leurs lignes d'avant sont gardées). */
  unread: string[];
  note: string;
};
export type Credentials = { key: string; secret?: string; passphrase?: string };

/** Lit une partie facultative d'un compte : une panne la laisse « non lue » (ses lignes d'avant sont gardées), un refus de la clé remonte. */
export async function optional<T>(unread: string[], wallet: string, read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch (e) {
    if (e instanceof ExchangeError && e.refused) throw e;
    unread.push(`${wallet}:`);
    return null;
  }
}

const record = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
export const obj = record;
export const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.map(record) : []);
export const text = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
