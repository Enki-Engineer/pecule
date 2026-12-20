/*
 * Engagements du budget : ce qui compte dans les charges fixes, ce qu'un engagement vaut par mois, et les
 * sous-totaux par groupe ou par type (« combien pour toutes mes assurances »). Règles pures, partagées par l'écran
 * Budget, par le calcul du budget côté serveur et par l'assistant : un même total partout.
 */
import { tk } from "./i18n.ts";

/** Statuts comptés dans les charges fixes ; un engagement résilié ou « non compté » reste dans la liste, sans peser. */
export const COUNTED_STATUS: ReadonlySet<string> = new Set(["actif", "a_verifier", "a_completer"]);
export const isCounted = (c: { status: string }): boolean => COUNTED_STATUS.has(c.status);

/** Ce qu'un engagement vaut par mois : son montant mensuel, sinon le douzième de son montant annuel. */
export const monthlyOf = (c: { monthly: number | string | null; annual: number | string | null }): number => (c.monthly != null ? Number(c.monthly) : c.annual != null ? Number(c.annual) / 12 : 0);

/** Sur quoi ranger les engagements : le groupe que le foyer leur donne (Logement, Télécom…) ou leur type (crédit, assurance…). */
export const COMMITMENT_AXES = ["groupe", "type"] as const;
export type CommitmentAxis = (typeof COMMITMENT_AXES)[number];
export const asCommitmentAxis = (v: unknown): CommitmentAxis => (v === "type" ? "type" : "groupe");

/** Nom du groupe de ceux qui n'en ont pas (traduit à l'affichage). */
export const NO_GROUP = tk("Autres");

type Sortable = { type: string; status: string; group_name: string | null; monthly: number | string | null; annual: number | string | null };

/** Section d'un engagement sur un axe : son groupe (`NO_GROUP` s'il n'en a pas) ou son type. */
export const sectionKey = (c: { type: string; group_name: string | null }, axis: CommitmentAxis): string => (axis === "type" ? c.type : c.group_name?.trim() || NO_GROUP);

export type CommitmentSection<T> = {
  key: string;
  /** Tous les engagements de la section, dans l'ordre reçu — ceux qui ne comptent pas compris. */
  items: T[];
  /** Engagements comptés dans les charges fixes. */
  count: number;
  /** Leur total par mois, et le même sur douze mois. */
  monthly: number;
  annual: number;
};

const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Engagements rangés par groupe ou par type, la section la plus lourde d'abord. Les totaux ne comptent que les
 * engagements en cours (`COUNTED_STATUS`) : leur somme est celle des charges fixes.
 */
export function commitmentSections<T extends Sortable>(list: readonly T[], axis: CommitmentAxis): CommitmentSection<T>[] {
  const map = new Map<string, T[]>();
  for (const c of list) {
    const key = sectionKey(c, axis);
    const items = map.get(key);
    if (items) items.push(c);
    else map.set(key, [c]);
  }
  return [...map.entries()]
    .map(([key, items]) => {
      const counted = items.filter(isCounted);
      const monthly = counted.reduce((s, c) => s + monthlyOf(c), 0);
      return { key, items, count: counted.length, monthly: r2(monthly), annual: r2(monthly * 12) };
    })
    .sort((a, b) => b.monthly - a.monthly || a.key.localeCompare(b.key));
}

/* ---------- Les opérations d'un engagement ---------- */

/*
 * Ce par quoi un engagement désigne ses opérations n'a qu'une définition, pour « dernier prélèvement », pour « payé
 * sur douze mois » et pour ce qui revient chaque mois : reconnu dans les prélèvements, ses opérations portent son nom
 * (`label_regex` : le serveur les a nommées d'après lui) ; sinon c'est son motif de libellé, cherché dans la clé de
 * libellé de l'opération. Sans l'un ni l'autre, il ne désigne rien. Côté base : `motifSql`, src/server/situation.ts.
 */

/** Ce qu'il faut d'un engagement pour dire quelles opérations sont les siennes. */
export type Motif = { label: string; label_regex: string | null; match_pattern: string | null };

/** Ce qu'il faut d'une opération : sa clé de libellé, et le nom que la banque ou un engagement lui a donné. */
export type Marked = { labelKey: string; merchant: string | null };

export const hasMotif = (c: Pick<Motif, "label_regex" | "match_pattern">): boolean => !!(c.label_regex || c.match_pattern);

/** Sans accents ni majuscules, comme la base compare deux textes. */
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * Le motif cherché n'importe où dans le texte, comme `LIKE '%motif%'` : « % » y vaut n'importe quelle suite, « _ » un
 * signe, et la barre oblique inverse rend au signe qui la suit son sens ordinaire.
 */
function found(text: string, pattern: string): boolean {
  const plain = (ch: string) => ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const signs = [...pattern];
  let source = "";
  for (let i = 0; i < signs.length; i++) {
    const ch = signs[i];
    if (ch === "\\" && i + 1 < signs.length) source += plain(signs[++i]);
    else source += ch === "%" ? ".*" : ch === "_" ? "." : plain(ch);
  }
  return new RegExp(source, "s").test(text);
}

/** Vrai si l'engagement désigne cette opération. */
export function designates(c: Motif, op: Marked): boolean {
  if (c.label_regex) return op.merchant != null && fold(op.merchant).trimEnd() === fold(c.label).trimEnd();
  return !!c.match_pattern && found(fold(op.labelKey), fold(c.match_pattern));
}

/** Dernier paiement retrouvé d'un engagement, et ce que ce mois-là a porté : son total et le nombre de ses paiements. */
export type Seen = { date: string; amount: number; total: number; count: number };

/**
 * Le dernier paiement parmi les débits qu'un engagement désigne (`rows` : jour et montant, négatif), s'il n'est pas
 * plus ancien que `since`, avec le total de son mois : un contrat prélevé en deux fois — l'électricité et le gaz
 * d'un même fournisseur, sous un seul libellé — se lit au mois, pas à son dernier prélèvement. Le même jour, c'est
 * le plus gros des deux qui est « le dernier ».
 */
export function lastSeen(rows: readonly { date: string; amount: number }[], since: string): Seen | null {
  const last = [...rows].filter((r) => r.date >= since).sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount).at(-1);
  if (!last) return null;
  const month = rows.filter((r) => r.date.slice(0, 7) === last.date.slice(0, 7));
  return { date: last.date, amount: last.amount, total: r2(month.reduce((t, r) => t + r.amount, 0)), count: month.length };
}
