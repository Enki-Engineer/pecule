import { exec, q } from "./db.ts";
import { ActionError, userAccountsSql } from "./actions.ts";
import { nameFromBankHeadlines, nameFromBankLabels } from "./bank-labels.ts";
import { nameDebits } from "./debits.ts";
import { guessCategory } from "./guess.ts";
import { designates, type Motif } from "../lib/commitments.ts";
import { t } from "../lib/i18n.ts";
import { NAME_MAX, byHand, handNamed, nameProblem, nameRestored, writtenName, type NameProblem, type NameWrite } from "../lib/tx-name.ts";

/*
 * Nommer une opération à la main, et reprendre son nom d'origine (règles pures : src/lib/tx-name.ts). Une seule
 * écriture, par où passent l'écran (`PUT /api/transactions/:id/name`), l'assistant et le serveur MCP
 * (`set_transaction_name`) : ce qu'elle ferait se calcule d'abord (`namePlan`) — c'est ce que la confirmation de
 * l'assistant montre —, puis s'applique tel quel (`applyNames`).
 *
 * Tout ou rien, par les comptes du membre : une seule opération inconnue, et rien n'est écrit pour aucune. Le nom
 * donné fait la clé de libellé, comme tout nom : une opération encore sans catégorie prend celle des opérations de ce
 * nom, comme à son arrivée ; une catégorie posée ne change pas.
 */

export type NamedTx = {
  id: string;
  date: string;
  amount: number;
  label: string;
  bank_label: string | null;
  merchant: string | null;
  merchant_source: string | null;
  merchant_before: string | null;
  label_key: string;
  category_id: string | null;
  category_source: string | null;
};

/** Un engagement du budget, nommé si le membre le voit — celui qu'un autre membre garde pour lui ne se nomme pas. */
export type BudgetLine = { id: number; label: string | null };

export type NameStep = {
  tx: NamedTx;
  write: NameWrite;
  /** La catégorie qu'une opération sans catégorie prend avec son nouveau nom. */
  category: { id: string; name: string; source: "regle" | "auto" } | null;
  /** Les engagements du budget qui ne retrouveront plus ce débit sous son nouveau nom, et ceux qui le retrouveront. */
  leaves: BudgetLine[];
  joins: BudgetLine[];
};

export type NamePlan =
  | { ok: false; reason: NameProblem | "introuvable" }
  | {
      ok: true;
      /** Le nom tel qu'il sera écrit ; null : reprendre le nom d'origine. */
      name: string | null;
      steps: NameStep[];
      /** Opérations qui portent déjà ce nom, donné à la main — ou, pour une reprise, dont le nom n'a pas été donné à la main. */
      same: NamedTx[];
    };

const COLUMNS = "t.id, DATE_FORMAT(t.date, '%Y-%m-%d') AS date, t.amount, t.label, t.bank_label, t.merchant, t.merchant_source, t.merchant_before, t.label_key, t.category_id, t.category_source";
/** Les catégories qui font un précédent pour le classement d'office (`guessCategory`, src/server/guess.ts). */
const PRECEDENT = new Set(["reprise", "manuel", "regle"]);
const marks = (list: readonly unknown[]) => list.map(() => "?").join(", ");

/** Ce que nommer ces opérations ferait (`name` null : reprendre leur nom d'origine), sans rien écrire. */
export async function namePlan(userId: number, ids: readonly string[], name: string | null): Promise<NamePlan> {
  const problem = name === null ? null : nameProblem(name);
  if (problem) return { ok: false, reason: problem };
  const wanted = [...new Set(ids)];
  if (!wanted.length) return { ok: false, reason: "introuvable" };
  const rows = (
    await q<NamedTx>(
      `SELECT ${COLUMNS} FROM transactions t JOIN ${userAccountsSql(userId)} a ON a.id = t.account_id
       WHERE t.status IN ('posted', 'pending') AND t.id IN (${marks(wanted)}) ORDER BY t.date DESC, t.id`,
      wanted,
    )
  ).map((r) => ({ ...r, amount: Number(r.amount), label_key: r.label_key ?? "" }));
  if (rows.length !== wanted.length) return { ok: false, reason: "introuvable" };

  const lines = await q<Motif & { id: number; owner_user_id: number | null }>(
    "SELECT id, label, label_regex, match_pattern, owner_user_id FROM commitments WHERE label_regex IS NOT NULL OR (match_pattern IS NOT NULL AND match_pattern <> '')",
  );
  const shown = (c: (typeof lines)[number]): BudgetLine => ({ id: c.id, label: c.owner_user_id === null || c.owner_user_id === userId ? c.label : null });
  const steps: NameStep[] = [];
  const same: NamedTx[] = [];
  for (const tx of rows) {
    const write = name === null ? nameRestored(tx) : handNamed(tx, name);
    if (!write) {
      same.push(tx);
      continue;
    }
    // Le budget ne lit que des débits : un nom ou une clé qui change y fait entrer l'opération, ou l'en fait sortir.
    const mine = (merchant: string | null, labelKey: string) => (tx.amount < 0 ? lines.filter((c) => designates(c, { merchant, labelKey })) : []);
    const before = mine(tx.merchant, tx.label_key);
    const after = mine(write.merchant, write.label_key);
    steps.push({ tx, write, category: null, leaves: before.filter((c) => !after.includes(c)).map(shown), joins: after.filter((c) => !before.includes(c)).map(shown) });
  }

  // Sans catégorie, l'opération prend celle des opérations de son nouveau nom : une règle, sinon le précédent le plus
  // récent — déjà en base, ou nommé dans la même demande.
  const names = new Map<string, string>();
  for (const s of steps) {
    if (s.tx.category_id || !s.write.label_key || s.write.label_key === s.tx.label_key) continue;
    const key = s.write.label_key;
    const peer = steps.filter((o) => o.write.label_key === key && o.tx.category_id && PRECEDENT.has(o.tx.category_source ?? "")).sort((a, b) => b.tx.date.localeCompare(a.tx.date))[0];
    const guess = (await guessCategory(key)) ?? (peer ? { categoryId: peer.tx.category_id!, source: "auto" as const } : null);
    if (!guess) continue;
    if (!names.has(guess.categoryId)) names.set(guess.categoryId, (await q<{ name: string }>("SELECT name FROM categories WHERE id = ?", [guess.categoryId]))[0]?.name ?? guess.categoryId);
    s.category = { id: guess.categoryId, name: names.get(guess.categoryId)!, source: guess.source };
  }
  return { ok: true, name: name === null ? null : writtenName(name), steps, same };
}

export type NamesWritten = {
  /** Opérations dont le nom a changé. */
  written: number;
  /** Opérations sans catégorie classées d'après leur nouveau nom. */
  categorized: number;
  /** Remet le nom, sa marque, sa clé — et retire la catégorie que cette écriture avait posée. */
  undo: () => Promise<void>;
};

/** Écrit ce que le plan dit, opération par opération — seulement si elle est encore telle qu'il l'a lue. */
export async function applyNames(plan: Extract<NamePlan, { ok: true }>): Promise<NamesWritten> {
  const done: { step: NameStep; categorized: boolean }[] = [];
  for (const step of plan.steps) {
    const { tx, write } = step;
    const r = await exec("UPDATE transactions SET merchant = ?, merchant_source = ?, merchant_before = ?, label_key = ? WHERE id = ? AND merchant <=> ? AND merchant_source <=> ?", [
      write.merchant,
      write.merchant_source,
      write.merchant_before,
      write.label_key,
      tx.id,
      tx.merchant,
      tx.merchant_source,
    ]);
    if (!r.affectedRows) continue;
    const classed = step.category ? await exec("UPDATE transactions SET category_id = ?, category_source = ? WHERE id = ? AND category_id IS NULL", [step.category.id, step.category.source, tx.id]) : null;
    done.push({ step, categorized: !!classed?.affectedRows });
  }
  // Le nom d'origine repris, ce qui nomme d'office rejoue : un engagement qui reconnaît le prélèvement, un libellé de
  // banque de même forme — ce que la marque retenait depuis que le membre avait donné son nom.
  if (plan.name === null && done.length) {
    await nameDebits().catch((e) => console.error("[noms] prélèvements", e));
    await nameFromBankLabels().catch((e) => console.error("[noms] libellés de la banque", e));
    await nameFromBankHeadlines().catch((e) => console.error("[noms] intitulés", e));
  }
  const undo = async () => {
    for (const { step, categorized } of done) {
      const { tx } = step;
      await exec("UPDATE transactions SET merchant = ?, merchant_source = ?, merchant_before = ?, label_key = ? WHERE id = ?", [tx.merchant, tx.merchant_source, tx.merchant_before, tx.label_key, tx.id]);
      if (categorized) await exec("UPDATE transactions SET category_id = NULL, category_source = NULL WHERE id = ? AND category_id = ? AND category_source = ?", [tx.id, step.category!.id, step.category!.source]);
    }
  };
  return { written: done.length, categorized: done.filter((d) => d.categorized).length, undo };
}

/** Le refus d'un plan, dans les mots de l'écran. */
export function nameRefusal(reason: NameProblem | "introuvable", name: string | null): ActionError {
  if (reason === "introuvable") return new ActionError(404, t("Opération introuvable"));
  if (reason === "vide") return new ActionError(400, t("Nom requis"));
  if (reason === "long") return new ActionError(400, t("Ce nom est trop long : {max} signes au plus.", { max: NAME_MAX }));
  return new ActionError(400, t("« {nom} » ne nomme personne : écris le nom du marchand.", { nom: writtenName(name ?? "") }));
}

/** Ce que la fiche d'une opération dit de son nom : celui qu'elle porte, s'il a été donné à la main, et celui d'avant. */
export type NameState = { merchant: string | null; byHand: boolean; before: string | null };
export const nameState = (t: Pick<NamedTx, "merchant" | "merchant_source" | "merchant_before">): NameState => ({ merchant: t.merchant, byHand: byHand(t), before: byHand(t) ? t.merchant_before : null });
