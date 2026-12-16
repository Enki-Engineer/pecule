/*
 * Code d'une nouvelle catégorie : la suite des codes de son poste (B9-05, A7…), ou un nouveau numéro pour un
 * nouveau poste (B13). La lettre dit la nature : A = revenus, B = dépenses et épargne, C = mouvements internes.
 *
 * Un code ne change pas de sens : celui d'une catégorie que le foyer a retirée (`gone`) n'est jamais redonné. Ce
 * qui le citait encore — une annulation en attente, un assistant qui a retenu le référentiel — désignerait sinon
 * une autre catégorie sans que rien le dise.
 */

export type CodedCategory = { id: string; poste: string | null };

export function nextCategoryCode(all: CodedCategory[], poste: string, kind: string, gone: readonly string[] = []): string {
  const siblings = all.filter((c) => c.poste === poste).map((c) => c.id);
  const ids = new Set([...all.map((c) => c.id), ...gone]);
  const sub = siblings.map((x) => /^([A-Z]\d+)-(\d+)$/.exec(x)).filter(Boolean) as RegExpExecArray[];
  // Le numéro que portent le plus de catégories du poste : celle qu'on y a déplacée garde son code d'origine, et
  // ne doit pas faire ouvrir un nouveau numéro à la suivante. À égalité, le premier rencontré.
  const prefix = sub.map((m) => m[1]).reduce<string | null>((best, x, _i, list) => (best === null || list.filter((y) => y === x).length > list.filter((y) => y === best).length ? x : best), null);
  if (prefix !== null) {
    let n = Math.max(...sub.filter((m) => m[1] === prefix).map((m) => Number(m[2]))) + 1;
    while (ids.has(`${prefix}-${String(n).padStart(2, "0")}`)) n++;
    return `${prefix}-${String(n).padStart(2, "0")}`;
  }
  const single = siblings.map((x) => /^([A-Z])(\d+)$/.exec(x)).filter(Boolean) as RegExpExecArray[];
  if (single.length === 1 && siblings.length === 1) {
    let n = 2;
    while (ids.has(`${siblings[0]}-${String(n).padStart(2, "0")}`)) n++;
    return `${siblings[0]}-${String(n).padStart(2, "0")}`;
  }
  const letter = single[0]?.[1] ?? (kind === "revenu" ? "A" : kind === "interne" ? "C" : "B");
  const nums = all
    .map((c) => new RegExp(`^${letter}(\\d+)`).exec(c.id))
    .filter(Boolean)
    .map((m) => Number(m![1]));
  let n = (nums.length ? Math.max(...nums) : 0) + 1;
  while (ids.has(`${letter}${n}`)) n++;
  return `${letter}${n}`;
}
