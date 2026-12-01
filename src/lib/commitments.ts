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
