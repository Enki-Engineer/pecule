/*
 * Le référentiel des catégories, tenu à la main : ce qu'une saisie doit porter, où une catégorie se range dans son
 * poste, et ce qui retient une catégorie qu'on voudrait retirer. Règles pures : ce qui lit et écrit la base est dans
 * `src/server/categories.ts`, l'écran dans `src/client/components/CategorySheet.tsx`. L'écran, l'assistant et le
 * serveur MCP passent par les mêmes règles.
 */
import { tk } from "./i18n.ts";

export const CATEGORY_KINDS = ["depense", "revenu", "epargne", "interne"] as const;
export type CategoryKind = (typeof CATEGORY_KINDS)[number];

/** Ce que veut dire chaque type, dit à celui qui choisit : c'est lui qui décide dans quel total la catégorie compte. */
export const CATEGORY_KIND_INFO: Record<CategoryKind, { label: string; hint: string }> = {
  depense: { label: tk("Dépense"), hint: tk("Ce qui sort : courses, loyer, loisirs. Un remboursement classé ici vient en déduction.") },
  revenu: { label: tk("Revenu"), hint: tk("Ce qui entre : salaire, aides, loyers perçus.") },
  epargne: { label: tk("Épargne"), hint: tk("Ce qui est mis de côté : un versement sur un livret ou un placement.") },
  interne: { label: tk("Mouvement interne"), hint: tk("Un virement entre deux comptes du foyer : il ne compte dans aucun total.") },
};

export const isCategoryKind = (kind: unknown): kind is CategoryKind => CATEGORY_KINDS.includes(kind as CategoryKind);

/** Longueur d'un nom de catégorie ou de poste (la colonne en garde 120 signes). */
export const NAME_MIN = 2;
export const NAME_MAX = 120;
export const DESCRIPTION_MAX = 2000;

/** Un nom tel qu'il s'enregistre : sans espaces autour, ni espaces doublées. */
export const cleanName = (name: string) => name.replace(/\s+/g, " ").trim();

/** Un nom vaut d'être enregistré : assez long, pas trop. */
export const validName = (name: string) => {
  const n = cleanName(name).length;
  return n >= NAME_MIN && n <= NAME_MAX;
};

const plain = (x: string) =>
  cleanName(x)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** Deux noms sont le même, aux majuscules et aux accents près : « Épargne » et « epargne ». */
export const sameName = (a: string, b: string) => plain(a) === plain(b);

export type RankedCategory = { id: string; name: string; poste: string | null; kind: string; sort_order: number };
type Ranked = Pick<RankedCategory, "id" | "poste" | "kind" | "sort_order">;

/** Le nom tel qu'il s'affiche : un nom du référentiel se lit dans la langue du membre (`td`). */
type Shown = (name: string) => string;
const asWritten: Shown = (name) => name;

/**
 * La catégorie qui porte déjà ce nom, s'il y en a une — hors celle qu'on corrige (`exceptId`). Un nom ne se donne
 * qu'une fois dans le référentiel : une règle de classement, une ligne du budget et l'assistant désignent une
 * catégorie par lui. `shown` : le nom tel que le membre le lit — on compare au nom d'origine comme à celui-là, pour
 * ne pas créer « Groceries » à côté de la catégorie qu'il voit déjà sous ce nom.
 */
export const nameTaken = <C extends { id: string; name: string }>(all: C[], name: string, exceptId?: string, shown: Shown = asWritten): C | undefined =>
  all.find((c) => c.id !== exceptId && (sameName(c.name, name) || sameName(shown(c.name), name)));

/**
 * Le poste tel que le foyer l'écrit déjà, pour un nom saisi aux majuscules ou aux accents près, ou sous le nom qu'il
 * porte à l'écran (`shown`) ; sinon le nom saisi. Le poste écrit tel quel passe d'abord : un foyer peut tenir un
 * poste « Family » à côté de « Famille », que l'anglais affiche sous le même nom — l'écran, qui envoie le nom exact,
 * désigne le sien.
 */
export function knownPoste(all: { poste: string | null }[], poste: string, shown: Shown = asWritten): string {
  const typed = cleanName(poste);
  const held = all.flatMap((c) => (c.poste === null ? [] : [c.poste]));
  return held.find((p) => p === typed) ?? held.find((p) => sameName(p, typed)) ?? held.find((p) => sameName(shown(p), typed)) ?? typed;
}

/** Le type le plus porté d'une liste ; à égalité, le premier rencontré. */
function mostCarried(kinds: string[]): CategoryKind {
  let best: CategoryKind = "depense";
  let most = 0;
  for (const k of kinds) {
    if (!isCategoryKind(k)) continue;
    const n = kinds.filter((x) => x === k).length;
    if (n > most) (best = k), (most = n);
  }
  return best;
}

/** Les postes du référentiel, dans son ordre, avec le type que portent le plus de leurs catégories. */
export function postes(all: Ranked[]): { poste: string; kind: CategoryKind; count: number }[] {
  const out: { poste: string; kinds: string[] }[] = [];
  for (const c of [...all].sort((a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id))) {
    if (c.poste === null) continue;
    const g = out.find((x) => x.poste === c.poste);
    if (g) g.kinds.push(c.kind);
    else out.push({ poste: c.poste, kinds: [c.kind] });
  }
  return out.map((g) => ({ poste: g.poste, kind: mostCarried(g.kinds), count: g.kinds.length }));
}

/** Le type d'un poste que le foyer a déjà (celui de ses catégories) ; null pour un poste nouveau. */
export const posteKind = (all: Ranked[], poste: string): CategoryKind | null => postes(all).find((p) => p.poste === poste)?.kind ?? null;

/**
 * Rang d'une catégorie qui rejoint un poste — créée, ou venue d'un autre : à la suite de la dernière du poste ;
 * dans un poste nouveau, à la suite de la dernière catégorie du même type (un poste de dépenses se range avec les
 * dépenses) ; à défaut, à la fin du référentiel. Celles qui suivent se décalent d'un rang : une liste lue dans
 * l'ordre du référentiel garde ainsi chaque poste d'un seul tenant. `exceptId` : la catégorie qu'on déplace ne se
 * sert pas de repère.
 */
export function joinRank(all: Ranked[], poste: string, kind: string, exceptId?: string): number {
  const others = all.filter((c) => c.id !== exceptId);
  const after = (list: Ranked[]) => (list.length ? Math.max(...list.map((c) => c.sort_order)) + 1 : null);
  return after(others.filter((c) => c.poste === poste)) ?? after(others.filter((c) => c.kind === kind)) ?? after(others) ?? 0;
}

/**
 * Ce qui porte une catégorie, vu par un membre. `operations` : celles que la liste des opérations lui montre quand
 * il la filtre sur cette catégorie (une opération ventilée compte par ses lignes) ; `aside` : celles d'un compte
 * qu'il a sorti de ses statistiques, que cette liste ne montre qu'en choisissant le compte. `invoices` : les
 * factures dont un article y est classé ; `envelopes` : les enveloppes du budget posées sur elle, ou sur son poste
 * quand elle en est la dernière catégorie. `rules` et `commitments` ne la retiennent pas : ses règles de classement
 * partent avec elle, et une ligne du budget qui classait ses prélèvements ici cesse de le faire. `elsewhere` :
 * quelque chose la porte encore hors de ce que ce membre voit — la facture ou l'enveloppe privées d'un autre
 * membre —, sans dire quoi ni combien.
 */
export type CategoryUse = { operations: number; aside: number; rules: number; invoices: number; commitments: number; envelopes: number; elsewhere: boolean };
export const NO_USE: CategoryUse = { operations: 0, aside: 0, rules: 0, invoices: 0, commitments: 0, envelopes: 0, elsewhere: false };

/** Ce qui retient une catégorie, dans l'ordre où l'écran le dit. */
export const HOLDERS = ["operations", "aside", "invoices", "envelopes"] as const;
export type Holder = (typeof HOLDERS)[number];
export const holders = (use: CategoryUse): Holder[] => HOLDERS.filter((h) => use[h] > 0);

/** Une catégorie se retire quand plus rien n'y est classé, chez aucun membre. */
export const removable = (use: CategoryUse) => holders(use).length === 0 && !use.elsewhere;
