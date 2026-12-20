import { one, q } from "./db.ts";
import { ActionError, userAccountsSql } from "./actions.ts";
import { debitNaming, formHits, nameDebits } from "./debits.ts";
import { visibleCommitment, writeCommitment, type CommitmentRow } from "./situation.ts";
import { formToLearn, type Learned, type Linkable } from "../lib/debit-forms.ts";
import { natureOf } from "../lib/nature.ts";
import { t as tr } from "../lib/i18n.ts";

/*
 * Relier un prélèvement à un engagement du budget — « Nommer ce prélèvement », dans la fiche d'une opération. Une
 * seule écriture, par où passent l'écran, l'assistant et le serveur MCP : l'engagement apprend une forme
 * (`formToLearn`, src/lib/debit-forms.ts), puis la reconnaissance nomme ce qu'il reconnaît (`nameDebits`,
 * src/server/debits.ts).
 *
 * Ce que la liaison ferait se calcule avant d'écrire (`linkPlan`), par la reconnaissance elle-même, jouée à blanc
 * (`debitNaming`, avec la forme à l'essai) : la confirmation de l'assistant dit donc ce qui sera nommé, et la liaison
 * est refusée, sans rien écrire, quand elle ne tiendrait pas — le prélèvement reviendrait à un autre engagement de même
 * forme, dont le montant est plus proche. Relier quand même ne durerait que jusqu'à la reconnaissance suivante.
 */

export type LinkedDebit = { id: string; date: string; label: string; bank_label: string | null; amount: number; merchant: string | null; category_id: string | null };

/**
 * Pourquoi une liaison ne se fait pas : l'opération ou l'engagement est inconnu du membre, l'opération n'est pas un
 * prélèvement, il est déjà relié à cet engagement, sa forme ne se lit pas, ou il revient à un autre engagement —
 * nommé seulement si le membre le voit.
 */
export type LinkRefusal = { ok: false; why: "operation" | "engagement" | "nature" | "deja" | "forme" | "autre"; other?: string | null };

export type LinkPlan = {
  ok: true;
  tx: LinkedDebit;
  commitment: CommitmentRow;
  /** La forme que l'engagement portait, celle qu'il portera, et d'où elle vient. */
  before: string | null;
  regex: string;
  from: Learned<unknown>["from"];
  /** L'engagement dont la forme est reprise (`from` : « voisin »), si le membre le voit. */
  neighbour: string | null;
  /** Les prélèvements des comptes du membre — ceux qu'il n'a pas masqués — qui prendront le nom de l'engagement, et ce qu'ils ont coûté. */
  named: { count: number; total: number; first: string | null; last: string | null };
};

type Known = Linkable & { label: string; owner_user_id: number | null };

const debitOf = (userId: number, id: string) =>
  one<LinkedDebit>(
    `SELECT t.id, t.date, t.label, t.bank_label, t.amount, t.merchant, t.category_id
     FROM transactions t JOIN ${userAccountsSql(userId)} a ON a.id = t.account_id WHERE t.id = ?`,
    [id],
  );

const isDebit = (tx: LinkedDebit) => Number(tx.amount) < 0 && natureOf(tx.label, Number(tx.amount)) === "prelevement";

/** Les engagements du foyer qui portent une forme — tous : c'est entre eux tous que la reconnaissance tranche. */
const formed = (alsoId = 0) => q<Known>("SELECT id, label, label_regex, monthly, annual, owner_user_id FROM commitments WHERE label_regex IS NOT NULL OR id = ?", [alsoId]);

/** Ce que relier ce prélèvement à cet engagement ferait, sans rien écrire — ou pourquoi cela ne se fait pas. */
export async function linkPlan(userId: number, txId: string, commitmentId: number): Promise<LinkPlan | LinkRefusal> {
  const tx = await debitOf(userId, txId);
  if (!tx) return { ok: false, why: "operation" };
  const commitment = await visibleCommitment(userId, commitmentId).catch(() => null);
  if (!commitment) return { ok: false, why: "engagement" };
  if (!isDebit(tx)) return { ok: false, why: "nature" };
  const all = await formed(commitmentId);
  const learned = formToLearn(tx, commitment, await formHits(tx, all));
  const naming = await debitNaming({ given: { commitmentId, merchant: tx.merchant }, trial: { commitmentId, regex: learned.regex } });
  const pick = naming.picks.get(tx.id);
  if (!pick) return { ok: false, why: "forme" };
  const seen = (c: Known | undefined) => (c && (c.owner_user_id == null || c.owner_user_id === userId) ? c.label : null);
  if (pick.id !== commitmentId) return { ok: false, why: "autre", other: seen(all.find((c) => c.id === pick.id)) };
  const mine = naming.renamed.filter((r) => r.c.id === commitmentId);
  if (learned.from === "deja" && !mine.length) return { ok: false, why: "deja" };
  // Ce que la confirmation compte : les prélèvements des comptes que le membre n'a pas masqués.
  const accounts = new Set((await q<{ id: string }>(`SELECT a.id FROM ${userAccountsSql(userId)} a WHERE a.hidden = 0`)).map((a) => a.id));
  const shown = mine.filter((r) => accounts.has(r.t.account_id));
  const days = shown.map((r) => String(r.t.date).slice(0, 10)).sort();
  return {
    ok: true,
    tx,
    commitment,
    before: commitment.label_regex,
    regex: learned.regex,
    from: learned.from,
    neighbour: learned.from === "voisin" ? seen(learned.neighbour) : null,
    named: { count: shown.length, total: Math.round(shown.reduce((s, r) => s - Number(r.t.amount), 0) * 100) / 100, first: days[0] ?? null, last: days[days.length - 1] ?? null },
  };
}

/**
 * Relie le prélèvement à l'engagement : écrit la forme apprise si elle change, puis nomme. Rend le plan suivi et le
 * nombre d'opérations nommées (`written` — toutes celles du foyer, comme la reconnaissance), ou le refus.
 */
export async function linkDebit(userId: number, txId: string, commitmentId: number): Promise<(LinkPlan & { written: number }) | LinkRefusal> {
  const plan = await linkPlan(userId, txId, commitmentId);
  if (!plan.ok) return plan;
  const given = { merchant: plan.tx.merchant };
  const written = plan.regex !== plan.before ? (await writeCommitment(userId, commitmentId, { labelRegex: plan.regex }, given)).named : await nameDebits([], { commitmentId, ...given });
  return { ...plan, written };
}

/**
 * Crée un engagement d'après un prélèvement et le lui relie (« Nouvel engagement », dans la fiche) : son montant est
 * celui du prélèvement, sa catégorie la sienne, sa forme celle que la liaison apprendrait.
 */
export async function commitmentFromDebit(userId: number, txId: string, b: { label: string; type: string; groupName: string | null }): Promise<{ id: number; named: number; regex: string }> {
  const tx = await debitOf(userId, txId);
  if (!tx) throw new ActionError(404, tr("Opération introuvable"));
  if (!isDebit(tx)) throw refusal({ ok: false, why: "nature" });
  const { regex } = formToLearn(tx, { id: 0, label_regex: null }, await formHits(tx, await formed()));
  const made = await writeCommitment(
    userId,
    null,
    { label: b.label, type: b.type, status: "actif", monthly: Math.abs(Number(tx.amount)), categoryId: tx.category_id, labelRegex: regex, groupName: b.groupName },
    { merchant: tx.merchant },
  );
  return { ...made, regex };
}

/** Le refus d'une liaison, dans les mots de l'écran. */
export function refusal(r: LinkRefusal): ActionError {
  if (r.why === "operation") return new ActionError(404, tr("Opération introuvable"));
  if (r.why === "engagement") return new ActionError(404, tr("Engagement introuvable"));
  if (r.why === "nature") return new ActionError(400, tr("Seul un prélèvement se relie à un engagement."));
  if (r.why === "deja") return new ActionError(409, tr("Ce prélèvement est déjà relié à cet engagement."));
  if (r.why === "forme") return new ActionError(409, tr("Pécule ne sait pas lire la forme de ce prélèvement."));
  if (r.other == null) return new ActionError(409, tr("Ce prélèvement revient à un autre engagement du foyer, de même forme et d'un montant plus proche."));
  return new ActionError(409, tr("Ce prélèvement revient à l'engagement « {nom} », de même forme et d'un montant plus proche. Corrige le montant de l'un des deux, puis relie de nouveau.", { nom: r.other }));
}
