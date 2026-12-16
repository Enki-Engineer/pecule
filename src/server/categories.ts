import { ActionError, userAccountsSql } from "./actions.ts";
import { exec, one, q, withLock } from "./db.ts";
import { renamePoste } from "./postes.ts";
import { goneCodes, keepRemoved } from "./starter.ts";
import { nextCategoryCode } from "../lib/category-codes.ts";
import { cleanName, DESCRIPTION_MAX, isCategoryKind, joinRank, knownPoste, NAME_MAX, NAME_MIN, nameTaken, NO_USE, posteKind, removable, validName, type CategoryKind, type CategoryUse } from "../lib/categories.ts";
import { STARTER_GROUPS } from "../lib/starter.ts";
import { t, td } from "../lib/i18n.ts";

/*
 * Le référentiel des catégories, tenu par le foyer : créer une catégorie, la corriger (nom, poste, type,
 * description), renommer un poste, retirer une catégorie qui ne porte plus rien. Une seule écriture, par où passent
 * l'écran (Réglages → Classement, et la fiche d'une opération), l'assistant et le serveur MCP : les mêmes contrôles,
 * le même rang, le même code. Règles pures dans `src/lib/categories.ts`.
 *
 * Le référentiel est commun au foyer : tout membre l'écrit, comme il classe. Ce qui porte une catégorie se lit, lui,
 * par la vue du membre — ses comptes, et ce qui est à lui ou commun.
 */

export type CategoryRow = { id: string; name: string; group_name: string | null; poste: string | null; kind: string; sort_order: number; description: string | null };

const referential = () => q<CategoryRow>("SELECT id, name, group_name, poste, kind, sort_order, description FROM categories ORDER BY sort_order, id");

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Une écriture du référentiel à la fois, sous le verrou de sa mise à jour au démarrage (`updateStarter`) : elle
 * décale les mêmes rangs et tire les mêmes codes. Deux membres qui créent une catégorie au même instant passent
 * l'un après l'autre.
 */
async function writing<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const done = await withLock("pecule:depart", async () => ({ value: await fn() }));
    if (done) return done.value;
    await pause(250);
  }
  throw new ActionError(503, t("Les catégories sont en cours de modification : réessaie dans un instant."));
}

/* ---------- Ce qu'une saisie doit porter ---------- */

function nameFor(list: CategoryRow[], typed: string, exceptId?: string): string {
  const name = cleanName(typed);
  if (!validName(name)) throw new ActionError(400, t("Le nom d'une catégorie fait de {min} à {max} signes.", { min: NAME_MIN, max: NAME_MAX }));
  const taken = nameTaken(list, name, exceptId, td);
  if (taken) throw new ActionError(409, t("Une catégorie « {nom} » existe déjà, dans le poste « {poste} ».", { nom: td(taken.name), poste: td(taken.poste ?? taken.name) }));
  return name;
}

function posteFor(list: { poste: string | null }[], typed: string): string {
  const poste = knownPoste(list, typed, td);
  if (!validName(poste)) throw new ActionError(400, t("Le nom d'un poste fait de {min} à {max} signes.", { min: NAME_MIN, max: NAME_MAX }));
  return poste;
}

function descriptionFor(typed: string | null | undefined): string | null {
  const text = typed?.trim() ?? "";
  if (text.length > DESCRIPTION_MAX) throw new ActionError(400, t("Une description fait {max} signes au plus.", { max: DESCRIPTION_MAX }));
  return text || null;
}

function kindFor(kind: unknown): CategoryKind {
  if (!isCategoryKind(kind)) throw new ActionError(400, t("Type de catégorie inconnu"));
  return kind;
}

/** Donne son rang à une catégorie qui rejoint un poste : celles qui suivent se décalent, dans la base et dans la liste lue. */
async function takeRank(list: CategoryRow[], poste: string, kind: string, id?: string): Promise<number> {
  const rank = joinRank(list, poste, kind, id);
  if (id === undefined) await exec("UPDATE categories SET sort_order = sort_order + 1 WHERE sort_order >= ?", [rank]);
  else await exec("UPDATE categories SET sort_order = sort_order + 1 WHERE sort_order >= ? AND id <> ?", [rank, id]);
  for (const c of list) if (c.id !== id && c.sort_order >= rank) c.sort_order++;
  return rank;
}

/* ---------- Créer ---------- */

export type CategoryInput = { name: string; poste: string; kind: string; description?: string | null };

/** Ce que sera une catégorie créée : son code, son nom et son poste tels qu'ils s'enregistrent, et ce que le poste en dit. */
export type NewCategory = { id: string; name: string; poste: string; kind: CategoryKind; description: string | null; newPoste: boolean; posteKind: CategoryKind | null };

function planNew(list: CategoryRow[], input: CategoryInput, gone: string[]): NewCategory {
  const name = nameFor(list, input.name);
  const poste = posteFor(list, input.poste);
  const kind = kindFor(input.kind);
  return { id: nextCategoryCode(list, poste, kind, gone), name, poste, kind, description: descriptionFor(input.description), newPoste: !list.some((c) => c.poste === poste), posteKind: posteKind(list, poste) };
}

/** Ce que `createCategory` écrirait, sans rien écrire : la confirmation de l'assistant le montre. */
export const previewCategory = async (input: CategoryInput): Promise<NewCategory> => planNew(await referential(), input, await goneCodes());

/**
 * Crée une catégorie : à la suite de son poste — ou, dans un poste nouveau, à la suite des catégories du même
 * type —, sous le code qui suit ceux du poste, jamais celui d'une catégorie retirée (`goneCodes`). Un nom ne se
 * donne qu'une fois dans le référentiel.
 */
export async function createCategory(input: CategoryInput): Promise<CategoryRow> {
  return writing(async () => {
    const list = await referential();
    const plan = planNew(list, input, await goneCodes());
    const rank = await takeRank(list, plan.poste, plan.kind);
    await exec("INSERT INTO categories (id, name, group_name, poste, kind, sort_order, description) VALUES (?, ?, ?, ?, ?, ?, ?)", [plan.id, plan.name, STARTER_GROUPS[plan.kind], plan.poste, plan.kind, rank, plan.description]);
    return { id: plan.id, name: plan.name, group_name: STARTER_GROUPS[plan.kind], poste: plan.poste, kind: plan.kind, sort_order: rank, description: plan.description };
  });
}

/* ---------- Corriger ---------- */

export type CategoryPatch = { name?: string; poste?: string; kind?: string; description?: string | null };

/**
 * Ce qu'une correction change vraiment — un champ redonné tel quel n'y figure pas. `newPoste` : le poste d'arrivée
 * n'existait pas ; `lastOfPoste` : elle était la dernière de son poste, qui s'en va avec elle.
 */
export type CategoryChange = { category: CategoryRow; name?: string; poste?: string; kind?: CategoryKind; description?: string | null; newPoste: boolean; lastOfPoste: boolean };

function planChange(list: CategoryRow[], id: string, patch: CategoryPatch): CategoryChange {
  const category = list.find((c) => c.id === id);
  if (!category) throw new ActionError(404, t("Catégorie introuvable"));
  const change: CategoryChange = { category, newPoste: false, lastOfPoste: false };
  if (patch.name !== undefined) {
    const name = nameFor(list, patch.name, id);
    if (name !== category.name) change.name = name;
  }
  if (patch.kind !== undefined) {
    const kind = kindFor(patch.kind);
    if (kind !== category.kind) change.kind = kind;
  }
  if (patch.description !== undefined) {
    const description = descriptionFor(patch.description);
    if (description !== (category.description ?? null)) change.description = description;
  }
  if (patch.poste !== undefined) {
    const poste = posteFor(list, patch.poste);
    if (poste !== category.poste) {
      change.poste = poste;
      change.newPoste = !list.some((c) => c.poste === poste);
      change.lastOfPoste = category.poste !== null && !list.some((c) => c.id !== id && c.poste === category.poste);
    }
  }
  return change;
}

/** Une correction change-t-elle quelque chose ? */
export const changes = (c: CategoryChange) => c.name !== undefined || c.poste !== undefined || c.kind !== undefined || c.description !== undefined;

/** Ce que `updateCategory` écrirait, sans rien écrire. */
export const previewCategoryChange = async (id: string, patch: CategoryPatch): Promise<CategoryChange> => planChange(await referential(), id, patch);

/**
 * Corrige une catégorie. Son code ne change jamais : ses opérations, ses règles et ce qui la désigne la suivent.
 * Déplacée, elle se range à la suite de son nouveau poste ; si elle était la dernière de l'ancien, les enveloppes
 * posées sur lui la suivent, comme quand on renomme un poste.
 */
export async function updateCategory(id: string, patch: CategoryPatch): Promise<CategoryRow> {
  return writing(async () => {
    const list = await referential();
    const change = planChange(list, id, patch);
    const c = change.category;
    const sets: [column: string, value: unknown][] = [];
    if (change.name !== undefined) sets.push(["name", change.name]);
    if (change.kind !== undefined) {
      sets.push(["kind", change.kind]);
      // Le groupe d'affichage suit le type tant que le foyer ne lui en a pas donné un autre.
      if (c.group_name === null || (isCategoryKind(c.kind) && c.group_name === STARTER_GROUPS[c.kind])) sets.push(["group_name", STARTER_GROUPS[change.kind]]);
    }
    if (change.description !== undefined) sets.push(["description", change.description]);
    if (change.poste !== undefined) {
      if (change.lastOfPoste && c.poste !== null) await renamePoste(c.poste, change.poste);
      sets.push(["poste", change.poste], ["sort_order", await takeRank(list, change.poste, change.kind ?? c.kind, c.id)]);
    }
    if (sets.length) await exec(`UPDATE categories SET ${sets.map(([column]) => `${column} = ?`).join(", ")} WHERE id = ?`, [...sets.map(([, value]) => value), c.id]);
    return (await one<CategoryRow>("SELECT id, name, group_name, poste, kind, sort_order, description FROM categories WHERE id = ?", [c.id]))!;
  });
}

/* ---------- Renommer un poste ---------- */

/** Ce que devient un poste qu'on renomme : son nom d'arrivée, et s'il rejoint un poste que le foyer a déjà (`into`). */
export type PosteRename = { from: string; to: string; into: boolean; categories: number };

/**
 * Le poste de départ se reconnaît comme celui d'arrivée : tel que le foyer l'écrit, aux majuscules et aux accents
 * près, ou sous le nom qu'il porte dans la langue du membre — l'écran envoie le nom exact, l'assistant celui qu'on
 * lui a dit.
 */
function planRename(list: CategoryRow[], asked: string, typed: string): PosteRename {
  const from = knownPoste(list, asked, td);
  const mine = list.filter((c) => c.poste === from);
  if (!mine.length) throw new ActionError(404, t("Poste introuvable"));
  const others = list.filter((c) => c.poste !== from);
  const to = posteFor(others, typed);
  return { from, to, into: others.some((c) => c.poste === to), categories: mine.length };
}

/** Ce que `renamePosteTo` ferait, sans rien écrire. */
export const previewPosteRename = async (from: string, to: string): Promise<PosteRename> => planRename(await referential(), from, to);

/**
 * Renomme un poste : ses catégories suivent, et les enveloppes posées sur lui (`renamePoste`). Sous le nom d'un
 * poste que le foyer a déjà, les deux sont réunis — seulement si c'est demandé (`merge`) : à l'écran, après une
 * question. Les catégories venues de l'autre poste se rangent alors à la suite des siennes.
 */
export async function renamePosteTo(from: string, typed: string, merge = false): Promise<PosteRename> {
  return writing(async () => {
    const list = await referential();
    const plan = planRename(list, from, typed);
    if (plan.to === plan.from) return plan;
    if (plan.into && !merge) throw new ActionError(409, t("Le poste « {nom} » existe déjà.", { nom: td(plan.to) }));
    const moved = list.filter((c) => c.poste === plan.from);
    await renamePoste(plan.from, plan.to);
    if (plan.into)
      for (const c of moved) {
        c.sort_order = await takeRank(list, plan.to, c.kind, c.id);
        c.poste = plan.to;
        await exec("UPDATE categories SET sort_order = ? WHERE id = ?", [c.sort_order, c.id]);
      }
    return plan;
  });
}

/* ---------- Ce qui porte une catégorie ---------- */

const mine = (alias: string) => `(${alias}.owner_user_id IS NULL OR ${alias}.owner_user_id = ?)`;

/**
 * Ce qui porte chaque catégorie, vu par un membre (`CategoryUse`) — seules celles qui portent quelque chose y
 * figurent. Les opérations se lisent par ses comptes et par la vue `tx_lines` (une opération ventilée compte par ses
 * lignes) ; les factures et les enveloppes, par ce qui est à lui ou commun. Ce qu'un autre membre garde pour lui
 * n'est ni compté ni décrit : il ne fait que retenir la catégorie (`elsewhere`).
 */
export async function categoryUses(userId: number): Promise<Map<string, CategoryUse>> {
  const out = new Map<string, CategoryUse>();
  const at = (id: string) => {
    let use = out.get(id);
    if (!use) out.set(id, (use = { ...NO_USE }));
    return use;
  };
  const lines = await q<{ category: string; listed: number; aside: number; lost: number }>(
    `SELECT l.category_id AS category,
            COUNT(DISTINCT CASE WHEN a.excluded = 0 THEN l.id END) AS listed,
            COUNT(DISTINCT CASE WHEN a.excluded <> 0 THEN l.id END) AS aside,
            COUNT(DISTINCT CASE WHEN a.id IS NULL THEN l.id END) AS lost
     FROM tx_lines l LEFT JOIN ${userAccountsSql(userId)} a ON a.id = l.account_id
     WHERE l.category_id IS NOT NULL GROUP BY l.category_id`,
  );
  for (const r of lines) {
    const use = at(r.category);
    use.operations = Number(r.listed);
    use.aside = Number(r.aside);
    if (Number(r.lost) > 0) use.elsewhere = true;
  }
  for (const r of await q<{ category: string; n: number }>("SELECT r.category_id AS category, COUNT(*) AS n FROM rules r GROUP BY r.category_id")) at(r.category).rules = Number(r.n);
  for (const r of await q<{ category: string; n: number }>(`SELECT c.category_id AS category, COUNT(*) AS n FROM commitments c WHERE c.category_id IS NOT NULL AND ${mine("c")} GROUP BY c.category_id`, [userId]))
    at(r.category).commitments = Number(r.n);
  const invoices = await q<{ category: string; seen: number; hidden: number }>(
    `SELECT ii.category_id AS category,
            COUNT(DISTINCT CASE WHEN ${mine("i")} THEN i.id END) AS seen,
            COUNT(DISTINCT CASE WHEN ${mine("i")} THEN NULL ELSE i.id END) AS hidden
     FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id
     WHERE ii.category_id IS NOT NULL GROUP BY ii.category_id`,
    [userId, userId],
  );
  for (const r of invoices) {
    const use = at(r.category);
    use.invoices = Number(r.seen);
    if (Number(r.hidden) > 0) use.elsewhere = true;
  }
  // Une enveloppe désigne une catégorie par son code, ou un poste par son nom : elle retient alors la dernière
  // catégorie de ce poste, sans laquelle elle ne viserait plus rien.
  const envelopes = await q<{ scope: string; ref: string; seen: number; hidden: number }>(
    `SELECT e.scope, e.ref, SUM(CASE WHEN ${mine("e")} THEN 1 ELSE 0 END) AS seen, SUM(CASE WHEN ${mine("e")} THEN 0 ELSE 1 END) AS hidden
     FROM envelopes e GROUP BY e.scope, e.ref`,
    [userId, userId],
  );
  const byPoste = new Map<string, string[]>();
  for (const c of await q<{ id: string; poste: string | null }>("SELECT id, poste FROM categories")) if (c.poste !== null) byPoste.set(c.poste, [...(byPoste.get(c.poste) ?? []), c.id]);
  for (const e of envelopes) {
    const alone = e.scope === "poste" ? byPoste.get(e.ref) : undefined;
    const id = e.scope === "categorie" ? e.ref : alone?.length === 1 ? alone[0] : null;
    if (id === null) continue;
    const use = at(id);
    use.envelopes += Number(e.seen);
    if (Number(e.hidden) > 0) use.elsewhere = true;
  }
  return out;
}

/** Ce qui porte une catégorie, vu par un membre. */
export const categoryUse = async (userId: number, id: string): Promise<CategoryUse> => (await categoryUses(userId)).get(id) ?? NO_USE;

/* ---------- Retirer ---------- */

/**
 * Retire une catégorie qui ne porte plus rien : ni opération, ni article de facture, ni enveloppe, chez aucun
 * membre (`removable`) — sinon elle reste, et l'écran dit ce qui la retient. Ses règles de classement partent avec
 * elle, et une ligne du budget qui classait ses prélèvements ici cesse de le faire : sans opération à elle, l'une et
 * l'autre ne désignaient plus rien, et laissées là elles écriraient son code sur les opérations à venir. Son code
 * est noté : il n'est plus donné à une autre. Une catégorie venue d'une mise à jour du jeu de départ est notée
 * retirée : la suivante ne la rend pas.
 */
export async function deleteCategory(userId: number, id: string): Promise<{ id: string; name: string; rules: number; commitments: number }> {
  return writing(async () => {
    const c = await one<CategoryRow>("SELECT id, name, group_name, poste, kind, sort_order, description FROM categories WHERE id = ?", [id]);
    if (!c) throw new ActionError(404, t("Catégorie introuvable"));
    // La vue des lignes ne dit pas la catégorie que garde une opération ventilée : relue ici, dans tout le foyer.
    const held = !removable(await categoryUse(userId, id)) || !!(await one("SELECT 1 AS x FROM transactions WHERE category_id = ? LIMIT 1", [id]));
    if (held) throw new ActionError(409, t("La catégorie « {nom} » sert encore : elle ne peut pas être retirée.", { nom: td(c.name) }));
    const rules = (await exec("DELETE FROM rules WHERE category_id = ?", [id])).affectedRows;
    const commitments = (await exec("UPDATE commitments SET category_id = NULL WHERE category_id = ?", [id])).affectedRows;
    // Noté avant d'être retiré : un arrêt entre les deux laisse un code noté pour rien, jamais un code à redonner.
    await keepRemoved(id);
    await exec("DELETE FROM categories WHERE id = ?", [id]);
    return { id, name: c.name, rules, commitments };
  });
}
