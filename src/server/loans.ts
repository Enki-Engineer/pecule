import { exec, one, q } from "./db.ts";
import { ActionError } from "./actions.ts";
import { snapshotWealth } from "./wealth.ts";
import { snapshotMembers } from "./account-owners.ts";
import { applySplit, memberShare, splitTerms } from "./member-shares.ts";
import type { MemberShare } from "../lib/member-shares.ts";
import { LOAN_LIMITS, buildSchedule } from "../lib/loans.ts";
import { exactShare } from "../lib/properties.ts";
import { slug } from "../lib/slug.ts";
import { t as tr } from "../lib/i18n.ts";

/*
 * Crédits saisis à la main : ajouter, corriger, retirer. L'échéancier d'un tel crédit est calculé d'après son capital,
 * son taux et sa durée (`source = calcul`, src/lib/loans.ts) et recalculé quand ils changent. Celui qu'un tableau
 * d'amortissement a apporté (`source = tableau`) fait foi : on en corrige le nom, la banque, le bien et la part,
 * jamais les montants. Le lien d'un crédit avec son bien vit sur le bien (`properties.loan_ids`) : c'est là que sa
 * fiche lit le capital restant dû.
 */

const own = "(owner_user_id IS NULL OR owner_user_id = ?)";
const ids = (list: string | null | undefined) => (list ?? "").split(",").map((s) => s.trim()).filter(Boolean);

type LoanRow = { id: string; name: string; bank: string; principal: number; rate: number; duration_months: number; start_date: string; owner_user_id: number | null; share: number; source: string };

export type LoanInput = Partial<{
  name: string;
  bank: string;
  principal: number;
  /** Taux nominal annuel, en %. */
  rate: number;
  durationMonths: number;
  /** Jour de la première échéance. */
  startDate: string;
  /** Assurance par mois, comprise dans l'échéance. */
  insurance: number;
  /** Bien financé (null : aucun). */
  propertyId: string | null;
  /** Commun au foyer, ou au seul membre qui le saisit. */
  shared: boolean;
  /** Part comptée pour chaque membre qui le voit (1 = en entier). */
  share: number;
  /** Un crédit commun que chacun ne doit pas pour la même part : la part de chaque membre, à la place de `share`. */
  memberShares: MemberShare[];
}>;

export const visibleLoan = (userId: number, id: string) => one<LoanRow>(`SELECT id, name, bank, principal, rate, duration_months, start_date, owner_user_id, share, source FROM loans WHERE id = ? AND ${own}`, [id, userId]);

/**
 * Rattache un crédit à un bien, ou à aucun : il quitte la fiche des autres biens, et le placement qui porte la
 * valeur du bien suit (c'est lui que lisent les projections). Le nom du bien est recopié sur le crédit, pour
 * l'afficher sans jointure.
 */
export async function attachLoan(userId: number, loanId: string, propertyId: string | null) {
  const properties = await q<{ id: string; name: string; asset_id: number | null; loan_ids: string | null }>(`SELECT id, name, asset_id, loan_ids FROM properties WHERE ${own}`, [userId]);
  const target = propertyId ? properties.find((p) => p.id === propertyId) : null;
  if (propertyId && !target) throw new ActionError(404, tr("Bien introuvable"));
  for (const p of properties) {
    const before = ids(p.loan_ids);
    const after = p === target ? [...new Set([...before, loanId])] : before.filter((x) => x !== loanId);
    if (after.length === before.length && after.every((x, i) => x === before[i])) continue;
    const joined = after.join(",");
    if (joined.length > 255) throw new ActionError(400, tr("Ce bien porte déjà trop de crédits pour en recevoir un de plus."));
    await exec("UPDATE properties SET loan_ids = ? WHERE id = ?", [joined || null, p.id]);
    if (p.asset_id) await exec("UPDATE assets SET loan_ids = ? WHERE id = ?", [joined || null, p.asset_id]);
  }
  await exec("UPDATE loans SET property = ? WHERE id = ?", [target?.name.slice(0, 60) ?? "", loanId]);
}

async function writeSchedule(loanId: string, terms: { principal: number; rate: number; months: number; start: string; insurance: number }) {
  const rows = buildSchedule(terms);
  await exec("DELETE FROM loan_schedule WHERE loan_id = ?", [loanId]);
  // Par paquets : un prêt de cinquante ans fait six cents lignes.
  for (let i = 0; i < rows.length; i += 100) {
    const part = rows.slice(i, i + 100);
    await exec(
      `INSERT INTO loan_schedule (loan_id, rang, date, payment, principal, interest, insurance, deferred_interest, remaining) VALUES ${part.map(() => "(?, ?, ?, ?, ?, ?, ?, ?, ?)").join(", ")}`,
      part.flatMap((r) => [loanId, r.rang, r.date, r.payment, r.principal, r.interest, r.insurance, r.deferred_interest, r.remaining]),
    );
  }
  return rows;
}

function checkTerms(t: { principal: number; rate: number; months: number; start: string; insurance: number }) {
  if (!(t.principal > 0)) throw new ActionError(400, tr("Indique le capital emprunté."));
  if (!(t.rate >= 0) || t.rate > LOAN_LIMITS.rate) throw new ActionError(400, tr("Le taux se donne en % par an, entre 0 et {max}.", { max: LOAN_LIMITS.rate }));
  if (!Number.isInteger(t.months) || t.months < 1 || t.months > LOAN_LIMITS.months) throw new ActionError(400, tr("La durée se donne en mois, de 1 à {max}.", { max: LOAN_LIMITS.months }));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t.start)) throw new ActionError(400, tr("Indique le jour de la première échéance."));
  if (!(t.insurance >= 0)) throw new ActionError(400, tr("Montant invalide"));
}

/** Ajoute un crédit saisi à la main (`id` null), ou corrige un crédit existant. Rend son identifiant. */
export async function saveLoan(userId: number, id: string | null, input: LoanInput): Promise<string> {
  const loan = id ? await visibleLoan(userId, id) : null;
  if (id && !loan) throw new ActionError(404, tr("Crédit introuvable"));
  if (input.share !== undefined && !(input.share > 0 && input.share <= 1)) throw new ActionError(400, tr("La part se donne entre 1 et 100 %."));
  // Une part se garde comme une part : 0,3333, d'où qu'il vienne, est un tiers (`exactShare`).
  const b = input.share === undefined ? input : { ...input, share: exactShare(input.share) };
  const touchesTerms = [b.principal, b.rate, b.durationMonths, b.startDate, b.insurance].some((v) => v !== undefined);

  if (!loan) {
    if (!b.name?.trim()) throw new ActionError(400, tr("Donne un nom à ce crédit."));
    const terms = { principal: Number(b.principal), rate: Number(b.rate), months: Number(b.durationMonths), start: b.startDate ?? "", insurance: Number(b.insurance ?? 0) };
    checkTerms(terms);
    const bank = b.bank?.trim() ?? "";
    const owner = b.shared ? null : userId;
    const split = await splitTerms(b, owner);
    // Identifiant lisible et stable : la banque et le nom, sans collision avec un crédit existant (même privé à un autre membre).
    const base = [slug(bank, 14), slug(b.name, 14)].filter(Boolean).join("-") || "credit";
    let newId = base;
    for (let i = 2; await one("SELECT id FROM loans WHERE id = ?", [newId]); i++) newId = `${base.slice(0, 28)}-${i}`;
    const order = Number((await one<{ n: number }>("SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM loans"))?.n ?? 1);
    const rows = buildSchedule(terms);
    await exec(
      `INSERT INTO loans (id, name, property, bank, reference, type, principal, disbursed, rate, duration_months, start_date, end_date, notes, sort_order, owner_user_id, share, source)
       VALUES (?, ?, '', ?, NULL, 'Amortissable', ?, NULL, ?, ?, ?, ?, NULL, ?, ?, ?, 'calcul')`,
      [newId, b.name.trim().slice(0, 120), bank.slice(0, 120), terms.principal, terms.rate, terms.months, terms.start, rows.at(-1)!.date, order, owner, b.share ?? 1],
    );
    await writeSchedule(newId, terms);
    const resplit = await applySplit("loan", newId, { split, owner, uniform: b.share !== undefined, mine: null });
    if (b.propertyId) await attachLoan(userId, newId, b.propertyId);
    await (resplit ? snapshotMembers() : snapshotWealth(userId));
    return newId;
  }

  if (touchesTerms && loan.source !== "calcul") throw new ActionError(400, tr("L'échéancier de ce crédit vient du tableau de ta banque : il se remplace en déposant un nouveau tableau, pas à la main."));
  const owner = b.shared === undefined ? loan.owner_user_id : b.shared ? null : userId;
  const split = await splitTerms(b, owner);
  // Ce qui revenait au membre : la part que garde, faute d'une autre, un crédit qui cesse d'être réparti.
  const mine = await memberShare("loan", loan.id, userId);
  const sets: string[] = [];
  const params: unknown[] = [];
  if (b.name !== undefined) {
    if (!b.name.trim()) throw new ActionError(400, tr("Donne un nom à ce crédit."));
    sets.push("name = ?"), params.push(b.name.trim().slice(0, 120));
  }
  if (b.bank !== undefined) sets.push("bank = ?"), params.push(b.bank.trim().slice(0, 120));
  if (b.shared !== undefined) sets.push("owner_user_id = ?"), params.push(b.shared ? null : userId);
  if (b.share !== undefined) sets.push("share = ?"), params.push(b.share);
  if (touchesTerms) {
    // L'assurance n'est pas sur le crédit : elle se relit sur sa première échéance.
    const first = await one<{ insurance: number }>("SELECT insurance FROM loan_schedule WHERE loan_id = ? ORDER BY rang LIMIT 1", [loan.id]);
    const terms = {
      principal: Number(b.principal ?? loan.principal),
      rate: Number(b.rate ?? loan.rate),
      months: Number(b.durationMonths ?? loan.duration_months),
      start: b.startDate ?? String(loan.start_date).slice(0, 10),
      insurance: Number(b.insurance ?? first?.insurance ?? 0),
    };
    checkTerms(terms);
    const rows = await writeSchedule(loan.id, terms);
    sets.push("principal = ?", "rate = ?", "duration_months = ?", "start_date = ?", "end_date = ?");
    params.push(terms.principal, terms.rate, terms.months, terms.start, rows.at(-1)!.date);
  }
  if (sets.length) await exec(`UPDATE loans SET ${sets.join(", ")} WHERE id = ?`, [...params, loan.id]);
  const resplit = await applySplit("loan", loan.id, { split, owner, uniform: b.share !== undefined, mine });
  if (b.propertyId !== undefined) await attachLoan(userId, loan.id, b.propertyId);
  await (resplit ? snapshotMembers() : snapshotWealth(userId));
  return loan.id;
}

/** Retire un crédit et son échéancier. Le bien qu'il finançait reste ; ses documents et ses échéances d'agenda sont détachés, pas supprimés. */
export async function deleteLoan(userId: number, id: string) {
  const loan = await visibleLoan(userId, id);
  if (!loan) throw new ActionError(404, tr("Crédit introuvable"));
  await attachLoan(userId, id, null);
  // Un placement peut porter le crédit sans passer par un bien (reprise d'un autre outil).
  for (const a of await q<{ id: number; loan_ids: string }>("SELECT id, loan_ids FROM assets WHERE loan_ids IS NOT NULL AND FIND_IN_SET(?, loan_ids)", [id]))
    await exec("UPDATE assets SET loan_ids = ? WHERE id = ?", [ids(a.loan_ids).filter((x) => x !== id).join(",") || null, a.id]);
  await exec("UPDATE documents SET entity_type = NULL, entity_id = NULL WHERE entity_type = 'loan' AND entity_id = ?", [id]);
  await exec("UPDATE agenda_items SET entity_type = NULL, entity_id = NULL WHERE entity_type = 'loan' AND entity_id = ?", [id]);
  await exec("DELETE FROM loans WHERE id = ?", [id]);
  await snapshotWealth(userId);
}
