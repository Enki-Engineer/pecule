import { exec, q } from "./db.ts";

/**
 * Renomme un poste : ses catégories suivent, et les enveloppes posées sur lui, qui le désignent par son nom — celles
 * de chaque membre, privées comprises : sans cela l'enveloppe d'un autre membre resterait sur un poste qui n'existe
 * plus. Rien n'en est lu ni montré : seul le nom du poste qu'elles visent est mis à jour. Une enveloppe reste où
 * elle est si son membre en a déjà une sur le poste d'arrivée (deux postes réunis). Rend ce qui a bougé, pour
 * pouvoir le défaire.
 */
export async function renamePoste(from: string, to: string): Promise<{ categories: string[]; envelopes: number[] }> {
  const categories = (await q<{ id: string }>("SELECT id FROM categories WHERE poste = ?", [from])).map((c) => c.id);
  if (categories.length) await exec("UPDATE categories SET poste = ? WHERE id IN (?)", [to, categories]);
  const rows = await q<{ id: number; ref: string; owner_user_id: number | null }>("SELECT id, ref, owner_user_id FROM envelopes WHERE scope = 'poste' AND ref IN (?)", [[from, to]]);
  const taken = new Set(rows.filter((e) => e.ref === to).map((e) => e.owner_user_id));
  const envelopes = rows.filter((e) => e.ref === from && !taken.has(e.owner_user_id)).map((e) => e.id);
  if (envelopes.length) await exec("UPDATE envelopes SET ref = ? WHERE id IN (?)", [to, envelopes]);
  return { categories, envelopes };
}
