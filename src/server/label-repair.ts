import { exec, q } from "./db.ts";
import { guessCategory } from "./guess.ts";
import { fillPurchaseDates } from "./stat-dates.ts";
import { relabelled, type Labelled } from "../lib/label-repair.ts";
import { NO_NAMES } from "../lib/labels.ts";

/*
 * Réparation des libellés et des noms (règle pure : src/lib/label-repair.ts). Une seule passe, rejouée au démarrage
 * et après toute arrivée d'opérations ou de libellés de banque, quelle qu'en soit la source : un faux nom
 * (« Inconnu ») est retiré, la ligne de change d'un achat en devise quitte le libellé, et le marchand que nomme le
 * libellé de la banque y prend sa place. La clé de libellé suit.
 *
 * Ce n'est pas une migration : la règle se lit en TypeScript, et ce qu'elle répare peut revenir — une source qui
 * relit ses opérations, un libellé de banque qui arrive plus tard. Rejouée sur une base déjà réparée, elle n'écrit
 * rien. Aucune catégorie posée n'est touchée ; une opération encore sans catégorie prend celle du marchand que sa
 * nouvelle clé désigne, comme à son arrivée.
 */

export type LabelRepair = {
  /** Opérations dont le faux nom a été retiré. */
  names: number;
  /** Opérations dont le libellé a été récrit (ligne de change retirée, marchand repris du libellé de la banque). */
  labels: number;
  /** Opérations dont la clé de libellé a changé. */
  keys: number;
  /** Opérations sans catégorie classées d'après leur nouvelle clé. */
  categorized: number;
  /** Règles de classement retirées : celles dont le motif n'était qu'un faux nom. */
  rules: number;
};

type Row = Labelled & { id: string };

const PAGE = 500;
/** Le motif qu'un faux nom laissait pour règle (« mémoriser » sur une opération qui le portait) : sa clé d'alors. */
const NO_NAME_KEYS = NO_NAMES.map((n) => n.toLowerCase());
const marks = (list: readonly unknown[]) => list.map(() => "?").join(", ");

export async function repairLabels(): Promise<LabelRepair> {
  const out: LabelRepair = { names: 0, labels: 0, keys: 0, categorized: 0, rules: 0 };
  const keys = new Set<string>();
  // Candidates : un faux nom, ou un libellé qui porte « 1 euro » (les deux écritures de la ligne de change). La règle tranche.
  for (let after = ""; ; ) {
    const rows = await q<Row>(
      `SELECT id, label, merchant, bank_label, label_key FROM transactions
       WHERE id > ? AND (merchant = '' OR LOWER(merchant) IN (${marks(NO_NAME_KEYS)}) OR LOWER(label) LIKE '%1 euro%')
       ORDER BY id LIMIT ${PAGE}`,
      [after, ...NO_NAME_KEYS],
    );
    for (const t of rows) {
      const fix = relabelled(t);
      if (!fix) continue;
      // Seulement si l'opération est encore telle qu'elle a été lue : une écriture arrivée entre-temps n'est pas défaite.
      const done = await exec("UPDATE transactions SET label = ?, merchant = ?, label_key = ? WHERE id = ? AND label = ? AND merchant <=> ?", [fix.label, fix.merchant, fix.label_key, t.id, t.label, t.merchant]);
      if (!done.affectedRows) continue;
      if (fix.merchant !== t.merchant) out.names++;
      if (fix.label !== t.label) out.labels++;
      if (fix.label_key !== (t.label_key ?? "")) {
        out.keys++;
        if (fix.label_key) keys.add(fix.label_key);
      }
    }
    if (rows.length < PAGE) break;
    after = rows[rows.length - 1].id;
  }

  // Une règle dont le motif n'est qu'un faux nom ne désigne aucun marchand : elle classerait ce qui s'appelle ainsi par hasard.
  out.rules = (await exec(`DELETE FROM rules WHERE pattern IN (${marks(NO_NAME_KEYS)})`, NO_NAME_KEYS)).affectedRows;

  if (out.labels) await fillPurchaseDates();
  // Les opérations encore sans catégorie que ces clés désignent, réparées ou arrivées depuis sous le bon libellé.
  if (keys.size) {
    const list = [...keys];
    const pending = await q<{ id: string; label_key: string }>(`SELECT id, label_key FROM transactions WHERE category_id IS NULL AND status <> 'deleted' AND label_key IN (${marks(list)})`, list);
    const guessed = new Map<string, Awaited<ReturnType<typeof guessCategory>>>();
    for (const p of pending) {
      if (!guessed.has(p.label_key)) guessed.set(p.label_key, await guessCategory(p.label_key));
      const g = guessed.get(p.label_key);
      if (!g) continue;
      const done = await exec("UPDATE transactions SET category_id = ?, category_source = ? WHERE id = ? AND category_id IS NULL", [g.categoryId, g.source, p.id]);
      out.categorized += done.affectedRows;
    }
  }
  return out;
}
