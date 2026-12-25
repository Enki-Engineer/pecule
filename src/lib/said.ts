/*
 * Un refus ou une panne que l'écran montre : dit dans la langue du membre, et gardé en français au journal.
 *
 * `t()` traduit tout de suite : une erreur levée sur un texte déjà traduit part traduite au suivi technique, et une
 * erreur levée par une tâche de fond part en français à l'écran. Un texte à dire (`Said`) garde sa clé française et
 * ses variables : `said()` le rend au moment où on le montre, dans la langue de celui qui le lit. Il s'écrit en JSON,
 * et peut donc être gardé en base ; une de ses variables peut être elle-même un texte à dire (la raison d'un échec).
 *
 * Le texte passe toujours par `tk`, qui le fait relever parmi les textes à traduire.
 */

import { currentLang, translate, type Lang } from "./i18n.ts";

export type SaidVars = Record<string, string | number | Said>;
/** Un texte français (la clé de sa traduction) et ses variables. */
export type Said = { texte: string; vars?: SaidVars };

function inLang(lang: Lang, s: Said): string {
  if (!s.vars) return translate(lang, s.texte);
  return translate(lang, s.texte, Object.fromEntries(Object.entries(s.vars).map(([k, v]) => [k, typeof v === "object" ? inLang(lang, v) : v])));
}

/** Le texte dans la langue courante ; un texte venu d'ailleurs (le message d'un service, du système) est cité tel quel. */
export const said = (s: string | Said): string => (typeof s === "string" ? s : inLang(currentLang(), s));
/** Le texte en français : pour le journal, le suivi technique et ce que lit l'IA. */
export const saidInFrench = (s: string | Said): string => (typeof s === "string" ? s : inLang("fr", s));

/** Une erreur que l'écran peut montrer : son `message` est en français, `saidOf` la rend dans la langue courante. */
export class SaidError extends Error {
  readonly said: Said;
  constructor(texte: string, vars?: SaidVars, options?: ErrorOptions) {
    const s: Said = vars ? { texte, vars } : { texte };
    super(saidInFrench(s), options);
    this.said = s;
  }
}

/** Le texte à dire que porte une erreur, s'il y en a un (`SaidError`, ou une erreur d'une bibliothèque à qui on l'a donné). */
export function saidIn(e: unknown): Said | null {
  const s = (e as { said?: Said } | null)?.said;
  return s && typeof s === "object" && typeof s.texte === "string" ? s : null;
}

/** Ce qu'une erreur dit, dans la langue courante ; une erreur qui n'est pas de Pécule garde son message tel quel. */
export function saidOf(e: unknown): string {
  const s = saidIn(e);
  return s ? said(s) : e instanceof Error ? e.message : String(e);
}

/** La raison d'une erreur, à mettre dans un autre texte à dire : traduite avec lui quand elle est de Pécule, citée sinon. */
export const reason = (e: unknown): string | Said => saidIn(e) ?? (e instanceof Error ? e.message : String(e));
