import { exec, one, q } from "./db.ts";
import { userAccountsSql } from "./actions.ts";
import { headlineNames } from "./bank-labels.ts";
import { amountGap, anchoredForm, closest, finder, groupByForm, plainForm, reading, recognizer, type Formed, type Found, type Hit } from "../lib/debit-forms.ts";
import { labelKey } from "../lib/labels.ts";
import { BY_HAND } from "../lib/tx-name.ts";
import { labelShape, natureSql } from "../lib/nature.ts";

/*
 * Prélèvements SEPA : une source ne donne parfois que la référence du créancier (« 4410873 Ech0000012 Prt… »).
 * On regroupe les débits de même forme en séries récurrentes, on relie chaque série à l'engagement
 * du Budget qui lui correspond (catégorie + montant), puis on nomme les opérations d'après lui :
 * « Prêt de la maison » au lieu d'« Opération n° 4410873 ».
 *
 * Une forme se lit dans tout ce que l'opération porte — son libellé, et chaque ligne du libellé entier de la banque —,
 * pour rester la même d'une source à l'autre (src/lib/debit-forms.ts) : une source prend pour libellé la référence du
 * créancier, une autre l'intitulé de la banque, et garde la référence dans une ligne.
 */

type Debit = { id: string; date: string; amount: number; label: string; bank_label: string | null; merchant: string | null; category_id: string | null; category_name: string | null };

export type DebitSeries = {
  key: string;
  shape: string;
  regex: string;
  count: number;
  avgAmount: number;
  lastAmount: number;
  lastDate: string;
  typicalDay: number;
  categoryId: string | null;
  categoryName: string | null;
  commitmentId: number | null;
  name: string | null;
  sampleLabel: string;
};

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Regroupe des débits de même forme : un montant stable = une série ; des montants très différents = une série par montant. */
export function clusterDebits(rows: Debit[]): Debit[][] {
  const amounts = rows.map((r) => -r.amount);
  const med = median(amounts);
  if (amounts.every((a) => Math.abs(a - med) <= med * 0.3)) return [rows];
  const byAmount = new Map<number, Debit[]>();
  for (const r of rows) byAmount.set(Math.round(-r.amount), [...(byAmount.get(Math.round(-r.amount)) ?? []), r]);
  return [...byAmount.values()];
}

/** Séries de prélèvements des 13 derniers mois (vue du membre), les plus lourdes d'abord. */
export async function debitSeries(userId: number): Promise<DebitSeries[]> {
  const rows = await q<Debit>(
    `SELECT t.id, t.date, t.amount, t.label, t.bank_label, t.merchant, t.category_id, c.name AS category_name
     FROM transactions t JOIN ${userAccountsSql(userId)} a ON a.id = t.account_id LEFT JOIN categories c ON c.id = t.category_id
     WHERE t.status IN ('posted', 'pending') AND a.excluded = 0 AND t.amount < 0 AND ${natureSql("t")} = 'prelevement'
       AND t.date >= DATE_SUB(CURDATE(), INTERVAL 13 MONTH)
     ORDER BY t.date`,
  );
  const commitments = await q<{ id: number; label: string; label_regex: string | null; monthly: number | null; annual: number | null }>(
    // Engagements communs ou à ce membre : l'engagement privé d'un autre ne nomme pas sa série.
    "SELECT id, label, label_regex, monthly, annual FROM commitments WHERE label_regex IS NOT NULL AND (owner_user_id IS NULL OR owner_user_id = ?)",
    [userId],
  );
  // Par forme, la même d'une source à l'autre : celle d'un engagement qui se lit dans le débit, sinon celle de son contrat.
  const byForm = groupByForm(rows, commitments.map((c) => c.label_regex!));
  const out: DebitSeries[] = [];
  for (const [regex, list] of byForm)
    for (const cluster of clusterDebits(list)) {
      const amounts = cluster.map((r) => -r.amount);
      const last = cluster[cluster.length - 1];
      const cats = new Map<string, number>();
      for (const r of cluster) if (r.category_id) cats.set(r.category_id, (cats.get(r.category_id) ?? 0) + 1);
      const categoryId = [...cats.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
      const shape = labelShape(last.label);
      const avg = amounts.reduce((s, a) => s + a, 0) / amounts.length;
      const linked = closest(
        commitments.filter((c) => c.label_regex === regex),
        avg,
      );
      out.push({
        // La forme, pas celle du dernier libellé : deux séries d'un même créancier peuvent finir sur le même intitulé.
        key: `${regex}|${Math.round(median(amounts))}`,
        shape,
        regex,
        count: cluster.length,
        avgAmount: r2(avg),
        lastAmount: r2(-last.amount),
        lastDate: last.date,
        typicalDay: Math.round(median(cluster.map((r) => Number(r.date.slice(8, 10))))),
        categoryId,
        categoryName: cluster.find((r) => r.category_id === categoryId)?.category_name ?? null,
        commitmentId: linked?.id ?? null,
        name: linked?.label ?? (last.merchant || null),
        sampleLabel: last.label,
      });
    }
  return out.sort((a, b) => b.avgAmount * b.count - a.avgAmount * a.count);
}

/**
 * Relie automatiquement les séries de prélèvements aux engagements sans motif : catégorie compatible
 * et montant proche du mensuel ou de l'annuel. Attribution globale, l'écart le plus faible d'abord
 * (un 9,90 € exact passe avant un 11 €). Série récurrente : écart ≤ 15 % ; prélèvement annuel vu
 * une seule fois : écart ≤ 2 %. Ne touche jamais un motif déjà posé.
 */
export async function autoLinkCommitments(userId: number): Promise<number> {
  const series = (await debitSeries(userId)).filter((s) => !s.commitmentId);
  const commitments = await q<{ id: number; category_id: string | null; monthly: number | null; annual: number | null }>(
    "SELECT id, category_id, monthly, annual FROM commitments WHERE status IN ('actif', 'a_verifier', 'a_completer') AND label_regex IS NULL",
  );
  const pairs: { s: DebitSeries; c: (typeof commitments)[number]; gap: number }[] = [];
  for (const s of series)
    for (const c of commitments) {
      const compatible = s.categoryId ? c.category_id === s.categoryId : true;
      if (!compatible) continue;
      const gap = amountGap(c, s.avgAmount);
      const limit = s.count >= 2 ? 0.15 : 0.02;
      if (gap <= limit) pairs.push({ s, c, gap });
    }
  pairs.sort((a, b) => a.gap - b.gap);
  const usedSeries = new Set<string>();
  const usedCommitments = new Set<number>();
  let linked = 0;
  for (const p of pairs) {
    if (usedSeries.has(p.s.key) || usedCommitments.has(p.c.id)) continue;
    usedSeries.add(p.s.key);
    usedCommitments.add(p.c.id);
    await exec("UPDATE commitments SET label_regex = ? WHERE id = ? AND label_regex IS NULL", [p.s.regex, p.c.id]);
    linked++;
  }
  return linked;
}

type Named = { id: string; date: string; account_id: string; label: string; bank_label: string | null; amount: number; merchant: string | null; merchant_source: string | null; category_id: string | null };
type Linked = { id: number; label: string; label_regex: string; category_id: string | null; monthly: number | null; annual: number | null };

/** Ce qu'on dit à la reconnaissance, en plus des engagements tels qu'ils sont écrits. */
export type NamingOptions = {
  /** Les noms qu'un engagement vient de quitter (renommé, retiré) : ses opérations les portent encore. */
  former?: readonly string[];
  /**
   * Le prélèvement que le membre vient de relier à un engagement : le nom qu'il portait, même donné par la banque,
   * ne retient plus les opérations que cet engagement reconnaît — le membre vient de dire à qui elles sont.
   */
  given?: { commitmentId: number; merchant: string | null };
  /** Une forme essayée sans être écrite : l'engagement est lu comme s'il la portait (l'aperçu d'une liaison). */
  trial?: { commitmentId: number; regex: string };
};

export type Naming = {
  /** Les opérations qui changent de nom (ou reçoivent la catégorie qui leur manque), et l'engagement qui les leur donne. */
  renamed: { t: Named; c: Linked }[];
  /** L'engagement qui reconnaît chaque opération où une forme se lit, qu'elle change de nom ou non. */
  picks: Map<string, Linked>;
};

/**
 * Ce que la reconnaissance ferait, sans rien écrire : pour chaque opération où la forme d'un engagement se lit,
 * l'engagement qui la reconnaît, et celles qui changeraient de nom. La forme d'un engagement se cherche dans le
 * libellé de l'opération — par la base, pour tout débit — et dans les lignes du libellé entier de la banque, pour un
 * prélèvement : la référence du créancier y reste quand la source n'en fait plus son libellé. Entre plusieurs
 * engagements qui s'y lisent, la référence passe devant l'intitulé de la banque, puis le montant le plus proche
 * (`recognizer`).
 *
 * Un nom de marchand venu de la banque n'est jamais remplacé — sauf celui qui n'est que le créancier de son intitulé
 * (`headlineNames`) : il ne dit rien de plus que le libellé, et le garder laissait l'engagement sans ses
 * prélèvements —, et sauf celui du prélèvement que le membre relie lui-même (`given`). Un nom que le membre a donné à
 * la main ne se remplace pas non plus, hors ce même geste.
 */
export async function debitNaming(o: NamingOptions = {}): Promise<Naming> {
  const rows = await q<Omit<Linked, "label_regex"> & { label_regex: string | null }>(
    "SELECT id, label, label_regex, category_id, monthly, annual FROM commitments WHERE label_regex IS NOT NULL OR id = ?",
    [o.trial?.commitmentId ?? 0],
  );
  const commitments = rows.map((c) => (c.id === o.trial?.commitmentId ? { ...c, label_regex: o.trial.regex } : c)).filter((c): c is Linked => !!c.label_regex);
  const out: Naming = { renamed: [], picks: new Map() };
  if (!commitments.length) return out;
  const ours = new Set([...commitments.map((c) => c.label), ...(o.former ?? [])]);
  const byRegex = new Map<string, Linked[]>();
  for (const c of commitments) byRegex.set(c.label_regex, [...(byRegex.get(c.label_regex) ?? []), c]);
  const seen = new Map<string, { t: Named; hits: Map<number, Hit<Linked>> }>();
  const note = (t: Named, list: Linked[], found: Found) => {
    const entry = seen.get(t.id) ?? { t, hits: new Map<number, Hit<Linked>>() };
    // Une forme déjà lue dans le libellé n'est pas notée une seconde fois pour ses lignes.
    for (const c of list) if (!entry.hits.has(c.id)) entry.hits.set(c.id, { c, found });
    seen.set(t.id, entry);
  };
  const columns = "t.id, t.date, t.account_id, t.label, t.bank_label, t.amount, t.merchant, t.merchant_source, t.category_id";
  for (const [regex, list] of byRegex) {
    // Un motif que la base refuse (admis à la saisie par une ancienne version) n'empêche pas de nommer les autres.
    const txs = await q<Named>(`SELECT ${columns} FROM transactions t WHERE t.amount < 0 AND LOWER(TRIM(t.label)) REGEXP ?`, [regex]).catch((e) => {
      console.error("[prélèvements] motif de libellé refusé par la base", e);
      return [];
    });
    for (const t of txs) note(t, list, reading(t).headline ? "intitule" : "reference");
  }
  const inLines = [...byRegex].filter(([regex]) => anchoredForm(regex)).map(([regex, list]) => ({ list, find: finder(regex) }));
  if (inLines.length) {
    const lined = await q<Named>(`SELECT ${columns} FROM transactions t WHERE t.amount < 0 AND t.bank_label IS NOT NULL AND ${natureSql("t")} = 'prelevement'`);
    for (const t of lined) {
      const r = reading(t);
      for (const f of inLines) {
        const found = f.find(r);
        if (found) note(t, f.list, found);
      }
    }
  }
  for (const { t, hits } of seen.values()) {
    const c = recognizer([...hits.values()], -t.amount)!;
    out.picks.set(t.id, c);
    const said = !!o.given && c.id === o.given.commitmentId && t.merchant === o.given.merchant;
    // Un nom donné à la main (src/server/tx-names.ts) ne se remplace pas, fût-il celui d'un engagement — sauf celui du
    // prélèvement que le membre relie lui-même : il vient de dire à qui il est.
    if (t.merchant_source === BY_HAND && !said) continue;
    if (t.merchant && !said && !ours.has(t.merchant) && !headlineNames(t.bank_label).includes(t.merchant)) continue;
    if (t.merchant === c.label && (t.category_id || !c.category_id)) continue;
    out.renamed.push({ t, c });
  }
  return out;
}

/**
 * Nomme les opérations d'après les engagements (`debitNaming`) : nom affiché, clé de libellé recalculée, et catégorie
 * de l'engagement si l'opération n'en a pas. `former` : les noms qu'un engagement vient de quitter (renommé, retiré)
 * — ses opérations les portent encore, et passent à l'engagement qui les reconnaît. `given` : le prélèvement que le
 * membre vient de relier lui-même.
 */
export async function nameDebits(former: readonly string[] = [], given?: NamingOptions["given"]): Promise<number> {
  const { renamed } = await debitNaming({ former, given });
  for (const { t, c } of renamed) {
    // Le nom de l'engagement n'est pas un nom donné à la main : la marque du prélèvement que le membre a relié s'en va.
    await exec("UPDATE transactions SET merchant = ?, merchant_source = NULL, merchant_before = NULL, label_key = ? WHERE id = ?", [c.label, labelKey(t.label, c.label), t.id]);
    if (!t.category_id && c.category_id) await exec("UPDATE transactions SET category_id = ?, category_source = 'regle' WHERE id = ? AND category_id IS NULL", [c.category_id, t.id]);
  }
  return renamed.length;
}

/**
 * Où la forme de chaque engagement se lit dans un débit. Une forme écrite à la main, hors de la famille que le serveur
 * joue lui-même (`plainForm`), est demandée à la base, qui borne son temps : elle ne se lit alors que dans le libellé.
 */
export async function formHits<T extends { label_regex: string | null }>(tx: Formed, commitments: readonly T[]): Promise<Hit<T>[]> {
  const r = reading(tx);
  const out: Hit<T>[] = [];
  for (const c of commitments) {
    if (!c.label_regex) continue;
    let found = finder(c.label_regex)(r);
    if (!found && !plainForm(c.label_regex)) {
      const read = await one<{ m: number | null }>("SELECT LOWER(TRIM(?)) REGEXP ? AS m", [tx.label, c.label_regex]).catch(() => null);
      if (read?.m) found = r.headline ? "intitule" : "reference";
    }
    out.push({ c, found });
  }
  return out;
}

/**
 * L'engagement dont la forme se lit dans ce débit, pour ce membre (les siens et les communs) : la référence avant
 * l'intitulé de la banque, le montant le plus proche entre plusieurs. Nul si aucun ne s'y lit.
 */
export async function debitCommitment(userId: number, tx: Formed & { amount: number }): Promise<{ id: number; label: string } | null> {
  const commitments = await q<{ id: number; label: string; label_regex: string; monthly: number | null; annual: number | null }>(
    "SELECT id, label, label_regex, monthly, annual FROM commitments WHERE label_regex IS NOT NULL AND (owner_user_id IS NULL OR owner_user_id = ?)",
    [userId],
  );
  const c = recognizer(await formHits(tx, commitments), Math.abs(Number(tx.amount)));
  return c ? { id: c.id, label: c.label } : null;
}

/** Après une synchro ou un changement d'engagement : liaison automatique puis noms. */
export async function refreshDebitNames(): Promise<{ linked: number; named: number }> {
  const first = await one<{ id: number }>("SELECT id FROM users ORDER BY id LIMIT 1");
  const linked = first ? await autoLinkCommitments(first.id) : 0;
  return { linked, named: await nameDebits() };
}

/**
 * Annule les noms et catégories posés d'après les engagements (et les motifs reconnus
 * automatiquement), pour repartir d'une reconnaissance corrigée. Les catégories choisies à la
 * main ne sont jamais touchées.
 */
export async function resetDebitNames(): Promise<{ categories: number; names: number }> {
  const commitments = await q<{ label: string; category_id: string | null }>("SELECT label, category_id FROM commitments");
  let categories = 0;
  let names = 0;
  for (const c of commitments) {
    if (c.category_id) {
      const r = await exec("UPDATE transactions SET category_id = NULL, category_source = NULL WHERE merchant = ? AND category_source = 'regle' AND category_id = ?", [c.label, c.category_id]);
      categories += r.affectedRows;
    }
    // Le nom qu'un membre a donné lui-même n'est pas posé d'après un engagement, même s'il s'écrit comme lui.
    const txs = await q<{ id: string; label: string }>("SELECT id, label FROM transactions WHERE merchant = ? AND merchant_source IS NULL", [c.label]);
    for (const t of txs) {
      await exec("UPDATE transactions SET merchant = NULL, label_key = ? WHERE id = ?", [labelKey(t.label, null), t.id]);
      names++;
    }
  }
  await exec("UPDATE commitments SET label_regex = NULL");
  return { categories, names };
}
