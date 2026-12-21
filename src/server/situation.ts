import { today } from "./region.ts";
import { exec, one, q } from "./db.ts";
import { ActionError, userAccountsSql } from "./actions.ts";
import { lineKind, peerOwner, STAT_DATE_JOIN, STAT_SCOPE, statDate } from "./stats.ts";
import { transferName } from "../lib/transfers.ts";
import { summarizeLoan, type ScheduleRow } from "../lib/loans.ts";
import { heldByCompany, memberPart } from "../lib/properties.ts";
import { rightValue, type Right } from "../lib/property-rights.ts";
import { borne, taxCharge, type TaxCharge } from "../lib/property-tax.ts";
import type { NamedShare } from "../lib/member-shares.ts";
import { assetShareSql, loanShareSql, splitOf } from "./member-shares.ts";
import { rentalUnits, rentalsOf } from "./rental-units.ts";
import type { FactPlan } from "../lib/facts.ts";
import { documentVisible } from "./documents.ts";
import { nameDebits } from "./debits.ts";
import { tk, t as tr } from "../lib/i18n.ts";
import { JOINT, salaryReturn, type ReturnFigures } from "../lib/taxes.ts";
import { audience, type Scope } from "./sharing.ts";
import { COUNTED_STATUS, commitmentSections, hasMotif, lastSeen, monthlyOf, type Motif, type Seen } from "../lib/commitments.ts";
import { shiftDays } from "../lib/contracts.ts";
import { addMonths } from "../lib/periods.ts";
import { barMonths, comparisons, HISTORY_MONTHS, lastComplete, posteMeans, askedMonths, covered, remainderChoice, tablePeriod, type IncomeRow, type PosteRow, type RemainderChoice } from "../lib/real-remainder.ts";
import { labelStem, scenarioLabel, scenarioName, scenarioOf, type SimKind } from "../lib/retirement.ts";

/*
 * Situation du foyer : biens immobiliers, budget (engagements + revenus), impôts, retraite,
 * projections. Les écrans, l'assistant et le serveur MCP lisent ces fonctions (le journal des mouvements crypto
 * est dans crypto-events.ts).
 * Les indicateurs (reste à vivre, équité, rendement…) sont recalculés ici, jamais saisis.
 */

const visible = (userId: number, alias: string) => `(${alias}.owner_user_id IS NULL OR ${alias}.owner_user_id = ${Number(userId)})`;
const n = (v: unknown) => (v == null ? null : Number(v));
const r2 = (v: number) => Math.round(v * 100) / 100;

/* ---------- Faits clés ---------- */

export async function entityFacts(userId: number, entityType: string, entityId: string) {
  return q<{ fact_key: string; label: string; value: string; unit: string | null; as_of: string | null }>(
    `SELECT f.fact_key, f.label, f.value, f.unit, f.as_of FROM facts f WHERE f.entity_type = ? AND f.entity_id = ? AND ${visible(userId, "f")} ORDER BY f.sort_order, f.id`,
    [entityType, entityId],
  );
}

export async function upsertFacts(ownerUserId: number | null, entityType: string, entityId: string, list: { key: string; label: string; value: string; unit?: string | null; asOf?: string | null }[]) {
  let i = 0;
  for (const f of list)
    await exec(
      `INSERT INTO facts (owner_user_id, entity_type, entity_id, fact_key, label, value, unit, as_of, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE label = VALUES(label), value = VALUES(value), unit = VALUES(unit), as_of = VALUES(as_of), sort_order = VALUES(sort_order), owner_user_id = VALUES(owner_user_id)`,
      [ownerUserId, entityType, entityId, f.key.slice(0, 60), f.label.slice(0, 160), String(f.value).slice(0, 500), f.unit ?? null, f.asOf ?? null, i++],
    );
}

/**
 * Écrit les faits clés d'une entité un à un (voir `planFacts`, src/lib/facts.ts) : un fait connu garde sa place dans
 * la fiche, un fait nouveau va à la fin. À la différence de `upsertFacts`, qui réécrit une fiche entière dans l'ordre donné.
 */
export async function applyFactPlan(ownerUserId: number | null, entityType: string, entityId: string, plan: FactPlan) {
  for (const f of plan.remove) await exec("DELETE FROM facts WHERE entity_type = ? AND entity_id = ? AND fact_key = ?", [entityType, entityId, f.key]);
  if (!plan.set.length) return;
  const last = await one<{ n: number | null }>("SELECT MAX(sort_order) AS n FROM facts WHERE entity_type = ? AND entity_id = ?", [entityType, entityId]);
  let next = (last?.n ?? -1) + 1;
  for (const f of plan.set)
    await exec(
      `INSERT INTO facts (owner_user_id, entity_type, entity_id, fact_key, label, value, unit, as_of, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE label = VALUES(label), value = VALUES(value), unit = VALUES(unit), as_of = VALUES(as_of)`,
      [ownerUserId, entityType, entityId, f.key.slice(0, 60), f.label.slice(0, 160), f.value.slice(0, 500), f.unit, f.as_of, f.before === null ? next++ : 0],
    );
}

/* ---------- Biens immobiliers ---------- */

type PropertyRow = {
  id: string;
  owner_user_id: number | null;
  name: string;
  kind: string;
  city: string | null;
  surface: number | null;
  rooms: number | null;
  acquisition_date: string | null;
  acquisition_price: number | null;
  acquisition_costs: number | null;
  rent_monthly: number | null;
  charges_monthly: number | null;
  deposit: number | null;
  lease_kind: string | null;
  lease_start: string | null;
  next_rent_revision: string | null;
  tax_regime: string | null;
  tax_payer: string | null;
  asset_id: number | null;
  loan_ids: string | null;
};

async function loanSummaries(userId: number, ids: string[]) {
  const out = [];
  for (const id of ids) {
    // Crédits communs ou à ce membre : le crédit privé d'un autre, rattaché à un bien commun, ne lui est pas montré.
    const loan = await one<{ id: string; name: string; principal: number; disbursed: number | null; share: number; end_date: string; rate: number }>(
      `SELECT l.id, l.name, l.principal, l.disbursed, ${loanShareSql("l")} AS share, l.end_date, l.rate FROM loans l WHERE l.id = ? AND (l.owner_user_id IS NULL OR l.owner_user_id = ?)`,
      [userId, id, userId],
    );
    if (!loan) continue;
    const schedule = await q<ScheduleRow>(
      "SELECT rang, date, payment, principal, interest, insurance, deferred_interest, remaining FROM loan_schedule WHERE loan_id = ? ORDER BY rang",
      [id],
    );
    const s = summarizeLoan(schedule, Number(loan.disbursed ?? loan.principal), today());
    // `share` : la part que ce crédit porte pour le membre — la sienne s'il est réparti membre par membre ; elle n'est
    // pas toujours celle du bien qu'il finance.
    out.push({ id: loan.id, name: loan.name, rate: n(loan.rate), endDate: loan.end_date, remaining: s.remaining, monthly: s.currentMonthly, progress: s.progress, share: Number(loan.share) });
  }
  return out;
}

/**
 * Indicateurs d'un bien : valeur (placement lié), capital restant dû, équité, rendement brut (locatif) — ceux du bien
 * entier, en pleine propriété ; `mine` : ce qui en revient au membre, par la règle du patrimoine (`memberPart`) — sa
 * quote-part, et ce que vaut son droit quand il n'a que la nue-propriété ou l'usufruit.
 */
type HeldAsset = { value: number | null; owner_user_id: number | null; share: number; value_date: string | null; right_kind: string; right_share: number | null; usufruct_birth: string | null; usufruct_end: string | null };

/**
 * Ce que le membre détient d'un bien, lu dans le placement qui porte sa valeur : sa quote-part, la répartition entre
 * les membres, le droit détenu et ce qu'il vaut ce jour. Sans placement lié, le bien est tenu pour le sien en entier.
 */
async function heldOf(userId: number, p: Pick<PropertyRow, "asset_id" | "owner_user_id">) {
  // Placement commun ou à ce membre : la valeur du placement privé d'un autre, rattaché à un bien commun, ne lui est pas montrée.
  const asset = p.asset_id
    ? await one<HeldAsset>(
        // `share` : la part qui revient à ce membre — la sienne quand le bien est réparti membre par membre.
        `SELECT a.value, a.owner_user_id, ${assetShareSql("a")} AS share, a.value_date, a.right_kind, a.right_share, a.usufruct_birth, a.usufruct_end FROM assets a WHERE a.id = ? AND (a.owner_user_id IS NULL OR a.owner_user_id = ?)`,
        [userId, p.asset_id, userId],
      )
    : undefined;
  // La répartition entre les membres, quand le bien commun n'est pas compté pour la même part à chacun.
  const memberShares = asset && p.asset_id ? await splitOf("asset", p.asset_id) : null;
  // Le droit détenu — pleine propriété, nue-propriété, usufruit — et ce qu'il vaut ce jour : le compte du patrimoine.
  const terms = { kind: asset?.right_kind, manual: asset?.right_share == null ? null : Number(asset.right_share), birth: asset?.usufruct_birth ?? null, end: asset?.usufruct_end ?? null };
  return { asset, memberShares, terms, right: rightValue(terms, today()), share: asset ? Number(asset.share) : 1, common: (asset ? asset.owner_user_id : p.owner_user_id) == null };
}

/**
 * Ce qui est à la charge du membre dans la taxe foncière d'un bien (`taxCharge`, src/lib/property-tax.ts). Ce que les
 * membres du foyer en détiennent à eux tous ne se demande que si le foyer dit la payer en entier : la taxe d'un bien
 * commun se répartit alors entre eux — d'après leurs parts, ou à parts égales quand la même vaut pour chacun. Le genre
 * du bien dit s'il est à une société (`heldByCompany`) : sans choix du foyer, rien n'est alors à la charge du membre.
 */
async function taxChargeOf(p: Pick<PropertyRow, "tax_payer" | "kind">, h: { share: number; right: { kind: Right }; common: boolean; memberShares: NamedShare[] | null }): Promise<TaxCharge> {
  let held = h.share;
  if (p.tax_payer === "tout" && h.common)
    held = h.memberShares ? h.memberShares.reduce((s, m) => s + m.share, 0) : h.share * Number((await one<{ n: number }>("SELECT COUNT(*) AS n FROM users"))?.n ?? 1);
  return taxCharge({ payer: p.tax_payer, share: h.share, right: h.right.kind, held, company: heldByCompany(p.kind) });
}

async function propertyFigures(userId: number, p: PropertyRow) {
  const held = await heldOf(userId, p);
  const { asset, memberShares, terms, right } = held;
  const loans = await loanSummaries(userId, (p.loan_ids ?? "").split(",").map((s) => s.trim()).filter(Boolean));
  const value = n(asset?.value);
  const debt = r2(loans.reduce((s, l) => s + l.remaining, 0));
  const monthlyLoans = r2(loans.reduce((s, l) => s + (l.monthly ?? 0), 0));
  // Coût d'acquisition = prix + frais (notaire, agence, garantie).
  const cost = p.acquisition_price != null ? Number(p.acquisition_price) + (n(p.acquisition_costs) ?? 0) : null;
  const rent = n(p.rent_monthly);
  const share = asset ? Number(asset.share) : 1;
  return {
    value,
    valueDate: asset?.value_date ?? null,
    share,
    memberShares,
    // `right` : le droit et sa part de la pleine propriété (`rate`), d'où elle vient (`basis`), et ce que le membre en a dit.
    right: { ...right, manual: terms.manual, birth: terms.birth, end: terms.end },
    mine: memberPart({ value, share, rent, charges: n(p.charges_monthly), loans, right }),
    // `tax` : la part de la taxe foncière qui est à la charge du membre, et d'où elle vient (la règle, ou le choix du foyer).
    tax: await taxChargeOf(p, held),
    debt,
    equity: value == null ? null : r2(value - debt),
    monthlyLoans,
    acquisitionTotal: cost,
    grossYield: rent && cost ? r2(((rent * 12) / cost) * 100) : null,
    monthlyCashflow: rent != null ? r2(rent - monthlyLoans - (n(p.charges_monthly) ?? 0)) : null,
    loans,
  };
}

/** Les indicateurs d'un bien seul, sans le reste de sa fiche — ce qu'un outil relit après l'avoir écrit ; null s'il n'est pas visible. */
export async function propertyFiguresOf(userId: number, id: string) {
  const p = await one<PropertyRow>(`SELECT p.* FROM properties p WHERE p.id = ? AND ${visible(userId, "p")}`, [id]);
  return p ? { property: p, figures: await propertyFigures(userId, p) } : null;
}

/** `rentals` : les logements et les chambres loués à part sous le bien, quand il en a — son loyer est alors leur somme. */
export async function listProperties(userId: number) {
  const rows = await q<PropertyRow>(`SELECT p.* FROM properties p WHERE ${visible(userId, "p")} ORDER BY p.sort_order, p.name`);
  const rentals = await rentalsOf(rows.map((p) => p.id));
  return Promise.all(rows.map(async (p) => ({ ...p, figures: await propertyFigures(userId, p), rentals: rentals.get(p.id) ?? [] })));
}

export async function propertyDetail(userId: number, id: string) {
  const p = await one<PropertyRow>(`SELECT p.* FROM properties p WHERE p.id = ? AND ${visible(userId, "p")}`, [id]);
  if (!p) return null;
  const [figures, rentals, facts, documents, taxes, commitments, tasks] = await Promise.all([
    propertyFigures(userId, p),
    rentalUnits(id),
    entityFacts(userId, "property", id),
    q(
      `SELECT d.id, d.title, d.kind, d.doc_date, d.expires_at, d.file_mime FROM documents d WHERE d.entity_type = 'property' AND d.entity_id = ? AND ${documentVisible(userId)}
       ORDER BY d.kind = 'fiche' DESC, d.doc_date DESC`,
      [id],
    ),
    q<{ year: number; total: number | null; teom: number | null; notes: string | null }>("SELECT year, total, teom, notes FROM property_taxes WHERE property_id = ? ORDER BY year DESC", [id]),
    q(`SELECT c.id, c.label, c.type, c.status, c.monthly, c.annual FROM commitments c WHERE c.property_id = ? AND ${visible(userId, "c")} ORDER BY c.status, c.sort_order`, [id]),
    q(
      `SELECT a.id, a.kind, a.title, a.due_date, a.status FROM agenda_items a WHERE a.entity_type = 'property' AND a.entity_id = ? AND ${visible(userId, "a")}
       ORDER BY a.status, a.due_date IS NULL, a.due_date`,
      [id],
    ),
  ]);
  // `mine` : ce qui, de chaque taxe, est à la charge du membre.
  return { property: p, figures, rentals, facts, documents, taxes: taxes.map((x) => ({ ...x, mine: borne(x.total, figures.tax) })), commitments, tasks };
}

/* ---------- Budget ---------- */

export type CommitmentRow = {
  id: number;
  owner_user_id: number | null;
  label: string;
  group_name: string | null;
  type: string;
  status: string;
  monthly: number | null;
  annual: number | null;
  category_id: string | null;
  match_pattern: string | null;
  label_regex: string | null;
  property_id: string | null;
  provider: string | null;
  start_date: string | null;
  end_date: string | null;
  renewal_date: string | null;
  notice_days: number | null;
  notes: string | null;
};

/** Montant mensuel d'un engagement : le mensuel saisi, sinon l'annuel / 12. */
export { monthlyOf };
const COUNTED = COUNTED_STATUS;

/**
 * Les opérations qu'un engagement désigne, en condition sur `transactions` (`alias`) et son paramètre : celles qui
 * portent son nom s'il a été reconnu dans les prélèvements, sinon celles dont la clé de libellé contient son motif.
 * La seule écriture de cette condition — « dernier prélèvement », « payé sur douze mois » ; sa règle pure, pour ce
 * qui revient chaque mois : `designates`, src/lib/commitments.ts. Nul si l'engagement ne désigne rien.
 */
export function motifSql(c: Motif, alias: string): { sql: string; param: string } | null {
  if (c.label_regex) return { sql: `${alias}.merchant = ?`, param: c.label };
  return c.match_pattern ? { sql: `${alias}.label_key LIKE ?`, param: `%${c.match_pattern}%` } : null;
}

/** Jusqu'où un paiement compte encore comme « le dernier » d'un engagement. */
const SEEN_DAYS = 90;

/** Avec quoi le « Reste réel » d'un membre se compare : `app_kv`, « reste:<membre> » (règles : src/lib/real-remainder.ts). */
const remainderKey = (userId: number) => `reste:${Number(userId)}`;

/** Le choix du membre — la période et les revenus ; celui d'origine tant qu'il n'a rien choisi. */
export async function remainderChoiceOf(userId: number): Promise<RemainderChoice> {
  const row = await one<{ value: string }>("SELECT value FROM app_kv WHERE `key` = ?", [remainderKey(userId)]);
  if (!row) return remainderChoice(null);
  try {
    return remainderChoice(JSON.parse(row.value));
  } catch {
    return remainderChoice(null);
  }
}

/** Change le choix du membre : ce qui n'est pas donné garde sa valeur. C'est un réglage d'affichage, rien du foyer n'est modifié. */
export async function saveRemainderChoice(userId: number, patch: Partial<RemainderChoice>): Promise<RemainderChoice> {
  const next = remainderChoice(patch, await remainderChoiceOf(userId));
  await exec("INSERT INTO app_kv (`key`, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [remainderKey(userId), JSON.stringify(next)]);
  return next;
}

/**
 * Budget du foyer : engagements récurrents (frais fixes, contrats, abonnements) et revenus,
 * reste à vivre recalculé, dépenses et revenus réels des mois complets pour comparer — le « Reste réel », sous la
 * comparaison que le membre a choisie et sous toutes les autres (`remainder`, règles : src/lib/real-remainder.ts) —,
 * et dernier prélèvement retrouvé pour chaque engagement qui a un motif de libellé — avec ce que son mois a porté
 * en tout, pour un contrat prélevé en plusieurs fois (`lastSeen`).
 */
export async function budget(userId: number) {
  const commitments = await q<CommitmentRow>(`SELECT c.* FROM commitments c WHERE ${visible(userId, "c")} ORDER BY c.sort_order, c.group_name, c.label`);
  const income = await q<{ id: number; person: string; label: string; kind: string; monthly: number | null; annual_gross: number | null; notes: string | null; valid_to: string | null }>(
    `SELECT i.id, i.person, i.label, i.kind, i.monthly, i.annual_gross, i.notes, i.valid_to FROM income_sources i WHERE ${visible(userId, "i")}
     AND (i.valid_to IS NULL OR i.valid_to >= CURDATE()) ORDER BY i.sort_order, i.id`,
  );
  const A = userAccountsSql(userId);
  // Dernier débit que chaque engagement en cours désigne (90 derniers jours), et le total de son mois : lu depuis le
  // premier jour du mois où ces 90 jours commencent, au jour retenu par le foyer (achat ou écriture).
  const since = shiftDays(today(), -SEEN_DAYS);
  const seen = new Map<number, Seen>();
  for (const c of commitments.filter((c) => hasMotif(c) && COUNTED.has(c.status))) {
    const motif = motifSql(c, "t")!;
    const rows = await q<{ date: string; amount: number }>(
      `SELECT DATE_FORMAT(${statDate("t")}, '%Y-%m-%d') AS date, t.amount FROM transactions t JOIN ${A} a ON a.id = t.account_id ${STAT_DATE_JOIN}
       WHERE t.status IN ('posted', 'pending') AND t.amount < 0 AND ${motif.sql} AND ${statDate("t")} >= ?
       ORDER BY 1 DESC LIMIT 400`,
      [motif.param, `${since.slice(0, 7)}-01`],
    );
    const last = lastSeen(
      rows.map((r) => ({ date: r.date, amount: Number(r.amount) })),
      since,
    );
    if (last) seen.set(c.id, last);
  }
  // Dépenses et revenus réels des vingt-quatre derniers mois complets, mois par mois : les dépenses par poste — un
  // versement vers un compte hors de la vue du membre fait son propre poste (src/lib/transfers.ts) —, les revenus
  // en un total. Une seule lecture pour toutes les comparaisons : ce que le membre choisit ne change pas la requête.
  const day = today();
  const last = lastComplete(day);
  const flows = await q<{ ym: string; line_kind: string; poste: string | null; peer: string | null; total: number }>(
    `SELECT DATE_FORMAT(t.date, '%Y-%m') AS ym, ${lineKind(A)} AS line_kind, c.poste, ${peerOwner(A)} AS peer, ROUND(SUM(t.amount), 2) AS total
     FROM tx_lines t JOIN ${A} a ON a.id = t.account_id LEFT JOIN categories c ON c.id = t.category_id
     WHERE ${STAT_SCOPE} AND t.date >= ? AND t.date < ?
     GROUP BY 1, 2, 3, 4`,
    [`${addMonths(last, 1 - HISTORY_MONTHS)}-01`, `${addMonths(last, 1)}-01`],
  );
  // Le jour où l'historique du membre commence : un mois qu'il ne couvre pas ne compte dans aucune moyenne.
  const first = (await one<{ first: string | null }>(`SELECT DATE_FORMAT(MIN(t.date), '%Y-%m-%d') AS first FROM tx_lines t JOIN ${A} a ON a.id = t.account_id WHERE ${STAT_SCOPE}`))?.first ?? null;
  const postes: PosteRow[] = flows.filter((r) => r.line_kind === "depense").map((r) => ({ month: r.ym, poste: r.peer ? transferName("verse", r.peer, tr) : (r.poste ?? tk("À classer")), total: -Number(r.total) }));
  const incomes: IncomeRow[] = flows.filter((r) => r.line_kind === "revenu").map((r) => ({ month: r.ym, total: Number(r.total) }));
  const data = { postes, incomes };
  const counted = commitments.filter((c) => COUNTED.has(c.status));
  const fixedMonthly = r2(counted.reduce((s, c) => s + monthlyOf(c), 0));
  const incomeMonthly = r2(income.reduce((s, i) => s + (i.monthly != null ? Number(i.monthly) : 0), 0));
  // Le reste réel : sous chaque comparaison, et sous celle du membre pour ce qui en est tiré (totaux, tableau par poste).
  const choice = await remainderChoiceOf(userId);
  const figures = comparisons(data, incomeMonthly, day, first);
  const chosen = figures[choice.period][choice.income];
  const tableOf = (period: "3m" | "12m" | "annee") => posteMeans(postes, askedMonths(period, day).filter((m) => covered(m, first)));
  const byPoste = { "3m": tableOf("3m"), "12m": tableOf("12m"), annee: tableOf("annee") };
  const actualMonthly = chosen.spending ?? 0;
  return {
    commitments: commitments.map((c) => ({ ...c, monthly_equiv: r2(monthlyOf(c)), last_seen: seen.get(c.id) ?? null })),
    income,
    actualByPoste: byPoste[tablePeriod(choice.period)],
    // Avec quoi le membre se compare, les douze derniers mois un à un, chaque comparaison et le tableau par poste de chaque période.
    remainder: { choice, first, bars: barMonths(data, day, first), figures, byPoste },
    // Charges fixes par type d'engagement (crédit, assurance, contrat…) : le total de toutes les assurances, où qu'elles soient rangées.
    fixedByType: commitmentSections(commitments, "type").map((x) => ({ type: x.key, count: x.count, monthly: x.monthly, annual: x.annual })),
    totals: {
      fixedMonthly,
      incomeMonthly,
      remainingAfterFixed: r2(incomeMonthly - fixedMonthly),
      actualMonthly,
      remainingAfterActual: chosen.remaining ?? incomeMonthly,
    },
  };
}

export type CommitmentPatch = Partial<{
  label: string;
  groupName: string | null;
  type: string;
  status: string;
  monthly: number | null;
  annual: number | null;
  categoryId: string | null;
  matchPattern: string | null;
  labelRegex: string | null;
  propertyId: string | null;
  provider: string | null;
  startDate: string | null;
  endDate: string | null;
  renewalDate: string | null;
  noticeDays: number | null;
  notes: string | null;
  private: boolean;
}>;

const COMMITMENT_COLS: Record<string, string> = {
  label: "label",
  groupName: "group_name",
  type: "type",
  status: "status",
  monthly: "monthly",
  annual: "annual",
  categoryId: "category_id",
  matchPattern: "match_pattern",
  labelRegex: "label_regex",
  propertyId: "property_id",
  provider: "provider",
  startDate: "start_date",
  endDate: "end_date",
  renewalDate: "renewal_date",
  noticeDays: "notice_days",
  notes: "notes",
};

export async function visibleCommitment(userId: number, id: number) {
  const c = await one<CommitmentRow>(`SELECT c.* FROM commitments c WHERE c.id = ? AND ${visible(userId, "c")}`, [id]);
  if (!c) throw new ActionError(404, tr("Engagement introuvable"));
  return c;
}

/**
 * Écrit un engagement — créé (`id` nul) ou corrigé — et rend, avec son identifiant, le nombre de prélèvements que
 * l'écriture a nommés. `given` : le nom que portait le prélèvement d'où vient sa forme (`linkDebit`,
 * src/server/debit-link.ts) — ce nom-là ne retient plus les prélèvements que l'engagement reconnaît.
 */
export async function writeCommitment(userId: number, id: number | null, b: CommitmentPatch & { source?: string; sourceRef?: string | null }, given?: { merchant: string | null }): Promise<{ id: number; named: number }> {
  const cols = Object.entries(COMMITMENT_COLS)
    .filter(([k]) => (b as Record<string, unknown>)[k] !== undefined)
    .map(([k, col]) => [col, (b as Record<string, unknown>)[k]] as const);
  if (b.private !== undefined) cols.push(["owner_user_id", b.private ? userId : null] as const);
  // Le motif est exécuté par la base, dont les expressions ne sont pas celles de JavaScript : il lui est soumis avant
  // d'être écrit (un motif qu'elle refuse ferait échouer chaque enregistrement suivant).
  if (b.labelRegex) {
    const accepted = await one("SELECT '' REGEXP ? AS ok", [b.labelRegex]).then(
      () => true,
      () => false,
    );
    if (!accepted) throw new ActionError(400, tr("Ce motif de libellé n'est pas une expression valide."));
  }
  if (id == null) {
    if (!b.label) throw new ActionError(400, tr("Intitulé requis"));
    const all = [...cols, ["source", b.source ?? "manuel"] as const, ["source_ref", b.sourceRef ?? null] as const];
    const r = await exec(
      `INSERT INTO commitments (${all.map(([c]) => c).join(", ")}) VALUES (${all.map(() => "?").join(", ")})
       ON DUPLICATE KEY UPDATE ${cols.map(([c]) => `${c} = VALUES(${c})`).join(", ")}`,
      all.map(([, v]) => v),
    );
    // Créé avec la forme de ses prélèvements, il les nomme aussitôt : sans cela, ni nom ni « dernier prélèvement »
    // avant la synchronisation suivante.
    const named = b.labelRegex ? await nameDebits([], given && { commitmentId: r.insertId, merchant: given.merchant }) : 0;
    return { id: r.insertId, named };
  }
  const before = await visibleCommitment(userId, id);
  if (cols.length) await exec(`UPDATE commitments SET ${cols.map(([c]) => `${c} = ?`).join(", ")} WHERE id = ?`, [...cols.map(([, v]) => v), id]);
  // Nouveau motif de libellé ou nouveau nom : les prélèvements concernés sont renommés — ceux qui portent le nom
  // d'avant compris, que rien ne distinguerait sinon d'un nom venu de la banque.
  const renames = b.labelRegex !== undefined || b.label !== undefined;
  const named = renames ? await nameDebits(b.label !== undefined && b.label !== before.label ? [before.label] : [], given && { commitmentId: id, merchant: given.merchant }) : 0;
  return { id, named };
}

/** Écrit un engagement et rend son identifiant (`writeCommitment`). */
export const saveCommitment = async (userId: number, id: number | null, b: CommitmentPatch & { source?: string; sourceRef?: string | null }) => (await writeCommitment(userId, id, b)).id;

/**
 * Retire un engagement du budget — la seule écriture, pour l'écran, l'assistant et le serveur MCP. Ses opérations ne
 * sont pas touchées : elles gardent le nom et la catégorie qu'il leur avait donnés. Seules celles qu'un autre
 * engagement reconnaît à leur forme (un doublon qu'on retire) passent à lui.
 */
export async function deleteCommitment(userId: number, id: number) {
  const c = await visibleCommitment(userId, id);
  await exec("DELETE FROM commitments WHERE id = ?", [id]);
  if (c.label_regex) await nameDebits([c.label]);
  return c;
}

/* ---------- Impôts ---------- */

export type TaxReturnRow = ReturnFigures & {
  notice_year: number | null;
  parts: number | null;
  situation: string | null;
  other_income: number | null;
  decote: number | null;
  credits: number | null;
  credits_detail: string | null;
  notes: string | null;
  document_id: number | null;
};

type PropertyTaxRow = {
  year: number;
  property_id: string;
  property_name: string | null;
  base: number | null;
  contributions: number | null;
  teom: number | null;
  fees: number | null;
  total: number | null;
  notes: string | null;
  document_id: number | null;
  asset_id: number | null;
  tax_payer: string | null;
  kind: string;
  owner_user_id: number | null;
};

/**
 * Impôts lus par un membre. Vue « foyer » : la déclaration commune de chaque année, ses déclarations personnelles
 * et celles des membres qui partagent leurs revenus (src/server/sharing.ts). Vue « moi » : la commune et les
 * siennes. Les taxes foncières et les documents ne dépendent pas du périmètre : chaque taxe est celle du bien entier,
 * avec ce qui en est à la charge du membre qui lit (`mine`, et `charge` : la part et d'où elle vient).
 */
export async function taxes(userId: number, scope: Scope = "foyer") {
  const who = await audience(userId, scope);
  const owners = [JOINT, ...who.shown.map((m) => m.id)];
  const [rows, keys, salaries, taxRows, documents] = await Promise.all([
    // L'avis n'est donné à ouvrir que si le membre peut le lire au coffre.
    q<TaxReturnRow & { doc_visible: number }>(
      `SELECT r.*, (d.id IS NOT NULL AND ${documentVisible(userId)}) AS doc_visible FROM tax_returns r LEFT JOIN documents d ON d.id = r.document_id
       WHERE r.owner_user_id IN (${owners.map(() => "?").join(", ")}) ORDER BY r.income_year DESC, r.owner_user_id`,
      owners,
    ),
    // Toutes les déclarations, même celles qu'il ne voit pas : elles disent sur laquelle figure le salaire d'un membre.
    q<{ income_year: number; owner_user_id: number }>("SELECT income_year, owner_user_id FROM tax_returns"),
    q<{ income_year: number; user_id: number; name: string; amount: number }>(
      "SELECT s.income_year, s.user_id, u.name, s.amount FROM tax_return_salaries s JOIN users u ON u.id = s.user_id ORDER BY s.user_id",
    ),
    q<PropertyTaxRow>(
      `SELECT t.year, t.property_id, p.name AS property_name, t.base, t.contributions, t.teom, t.fees, t.total, t.notes, t.document_id, p.asset_id, p.tax_payer, p.kind, p.owner_user_id
       FROM property_taxes t JOIN properties p ON p.id = t.property_id WHERE p.owner_user_id IS NULL OR p.owner_user_id = ? ORDER BY t.year DESC, t.property_id`,
      [userId],
    ),
    q(
      `SELECT d.id, d.title, d.kind, d.doc_date FROM documents d WHERE d.domain = 'impots' AND ${documentVisible(userId)} ORDER BY d.kind = 'fiche' DESC, d.doc_date DESC LIMIT 60`,
    ),
  ]);
  // Ce qui est à la charge du membre se lit une fois par bien, puis se pose sur chacune de ses années.
  const charges = new Map<string, TaxCharge>();
  for (const t of taxRows) if (!charges.has(t.property_id)) charges.set(t.property_id, await taxChargeOf(t, await heldOf(userId, t)));
  const propertyTaxes = taxRows.map(({ asset_id: _a, tax_payer: _p, kind: _k, owner_user_id: _o, ...t }) => {
    const charge = charges.get(t.property_id)!;
    return { ...t, mine: borne(t.total, charge), charge };
  });
  const ownersOf = (year: number) => keys.filter((k) => k.income_year === year).map((k) => k.owner_user_id);
  const returns = rows.map(({ doc_visible, ...r }) => {
    const owner = r.owner_user_id === JOINT ? null : (who.shown.find((m) => m.id === r.owner_user_id) ?? null);
    return {
      ...r,
      document_id: doc_visible ? r.document_id : null,
      /** Déclarant : null pour la déclaration commune du foyer. */
      owner: owner && { id: owner.id, name: owner.name },
      /** Le membre peut dire si c'est la déclaration commune ou la sienne. */
      editable: who.several && (r.owner_user_id === JOINT || r.owner_user_id === userId),
      // Salaires déclarés sur cette déclaration, dans l'ordre des membres.
      salaries: salaries.filter((s) => s.income_year === r.income_year && salaryReturn(s.user_id, ownersOf(r.income_year)) === r.owner_user_id).map(({ user_id, name, amount }) => ({ user_id, name, amount })),
    };
  });
  return { scope, several: who.several, sharing: who.sharing, withheld: scope === "foyer" ? who.withheld.map((m) => m.name) : [], returns, propertyTaxes, documents };
}

/**
 * Dit d'une déclaration qu'elle est celle du membre (`personal`) ou celle du foyer. Refusé si la place est prise
 * (une déclaration commune et une par membre au plus par année), ou si la déclaration porte le salaire d'un autre
 * membre : c'est alors une imposition commune.
 */
export async function setReturnOwner(userId: number, incomeYear: number, personal: boolean) {
  const [from, to] = personal ? [JOINT, userId] : [userId, JOINT];
  if (!(await one("SELECT 1 FROM tax_returns WHERE income_year = ? AND owner_user_id = ?", [incomeYear, from]))) throw new ActionError(404, tr("Déclaration introuvable"));
  if (await one("SELECT 1 FROM tax_returns WHERE income_year = ? AND owner_user_id = ?", [incomeYear, to]))
    throw new ActionError(409, personal ? tr("Tu as déjà une déclaration personnelle pour les revenus {annee}.", { annee: incomeYear }) : tr("Le foyer a déjà une déclaration commune pour les revenus {annee}.", { annee: incomeYear }));
  if (personal) {
    const owners = (await q<{ owner_user_id: number }>("SELECT owner_user_id FROM tax_returns WHERE income_year = ?", [incomeYear])).map((r) => r.owner_user_id);
    const others = (await q<{ user_id: number; name: string }>("SELECT s.user_id, u.name FROM tax_return_salaries s JOIN users u ON u.id = s.user_id WHERE s.income_year = ? AND s.user_id <> ? ORDER BY s.user_id", [incomeYear, userId])).filter(
      (s) => salaryReturn(s.user_id, owners) === JOINT,
    );
    if (others.length) throw new ActionError(409, tr("Cette déclaration porte aussi les salaires de {noms} : c'est une déclaration commune.", { noms: others.map((o) => o.name).join(", ") }));
  }
  await exec("UPDATE tax_returns SET owner_user_id = ? WHERE income_year = ? AND owner_user_id = ?", [to, incomeYear, from]);
}

/* ---------- Retraite ---------- */

export async function retirement(userId: number) {
  const [lines, career, facts, documents] = await Promise.all([
    q<SimKind & Record<string, unknown>>("SELECT * FROM retirement_simulations WHERE owner_user_id = ? ORDER BY simulated_on DESC, age", [userId]),
    q("SELECT * FROM career_periods WHERE owner_user_id = ? ORDER BY start_year, id", [userId]),
    entityFacts(userId, "retirement", String(userId)),
    q(`SELECT d.id, d.title, d.kind, d.doc_date FROM documents d WHERE d.domain = 'retraite' AND ${documentVisible(userId)} ORDER BY d.kind = 'fiche' DESC, d.doc_date DESC`),
  ]);
  // `scenario` : le nom du scénario d'une hypothèse du membre — celui qu'elle porte, ou pour une ligne d'avant les noms
  // le début de son libellé ; null pour une estimation officielle. L'écran et l'assistant lisent le même.
  const simulations = lines.map((s) => ({ ...s, scenario: scenarioOf(s) }));
  return { simulations, career, facts, documents };
}

/* ---------- Projections ---------- */

export async function projectionsFor(userId: number) {
  // `shared` : poche commune au foyer (elle se corrige et se retire comme telle).
  const rows = await q<{ scenario: string; horizon_year: number; poche: string; value: number | null; hypothesis: string | null; as_of: string | null; shared: number }>(
    `SELECT p.scenario, p.horizon_year, p.poche, p.value, p.hypothesis, p.as_of, p.owner_user_id IS NULL AS shared FROM projections p WHERE ${visible(userId, "p")} ORDER BY p.horizon_year, p.poche, FIELD(p.scenario, 'prudent', 'central', 'favorable')`,
  );
  const totals: Record<string, number> = {};
  for (const r of rows) totals[r.scenario] = r2((totals[r.scenario] ?? 0) + Number(r.value ?? 0));
  const documents = await q(`SELECT d.id, d.title FROM documents d WHERE d.entity_type = 'projections' AND ${documentVisible(userId)}`);
  return { rows, totals, documents };
}

export type ProjectionRow = { scenario: string; poche: string; value: number | null; /** undefined = garder l'hypothèse en place */ hypothesis?: string | null };

/**
 * Enregistre des lignes de projection d'un membre (null = poche commune). Une ligne par membre, scénario, horizon et poche :
 * recherche explicite, car l'index unique ne dédoublonne pas les lignes communes (membre NULL), et une poche du même nom
 * chez un autre membre ne doit jamais être écrasée.
 */
export async function saveProjections(ownerUserId: number | null, horizonYear: number, asOf: string | null, rows: ProjectionRow[]) {
  for (const r of rows) {
    const existing = await one<{ id: number }>("SELECT id FROM projections WHERE owner_user_id <=> ? AND scenario = ? AND horizon_year = ? AND poche = ?", [ownerUserId, r.scenario, horizonYear, r.poche]);
    if (!existing)
      await exec("INSERT INTO projections (owner_user_id, scenario, horizon_year, poche, value, hypothesis, as_of) VALUES (?, ?, ?, ?, ?, ?, ?)", [ownerUserId, r.scenario, horizonYear, r.poche, r.value, r.hypothesis ?? null, asOf]);
    else if (r.hypothesis === undefined) await exec("UPDATE projections SET value = ?, as_of = ? WHERE id = ?", [r.value, asOf, existing.id]);
    else await exec("UPDATE projections SET value = ?, hypothesis = ?, as_of = ? WHERE id = ?", [r.value, r.hypothesis, asOf, existing.id]);
  }
}

/** Lignes d'une poche d'un membre (null = commune) à un horizon donné. */
export const projectionPocket = (ownerUserId: number | null, horizonYear: number, poche: string) =>
  q<{ scenario: string; value: number | null }>("SELECT scenario, value FROM projections WHERE owner_user_id <=> ? AND horizon_year = ? AND poche = ?", [ownerUserId, horizonYear, poche]);

export async function deleteProjectionPocket(ownerUserId: number | null, horizonYear: number, poche: string) {
  return (await exec("DELETE FROM projections WHERE owner_user_id <=> ? AND horizon_year = ? AND poche = ?", [ownerUserId, horizonYear, poche])).affectedRows;
}

/* ---------- Écriture de la retraite ---------- */

export type RetirementInput = {
  simulatedOn: string;
  facts?: { key: string; label: string; value: string; unit?: string | null; asOf?: string | null }[];
  simulations: {
    label: string;
    age?: number | null;
    quarters?: number | null;
    basePension?: number | null;
    complementary?: number | null;
    grossMonthly?: number | null;
    netMonthly?: number | null;
    adjustment?: string | null;
    source?: string;
    /** Nom du scénario, pour une hypothèse du membre ; sans lui, une estimation officielle. */
    scenario?: string | null;
    notes?: string | null;
  }[];
  career: { period: string; startYear?: number | null; endYear?: number | null; employer?: string | null; income?: number | null; quarters?: number | null; points?: number | null; notes?: string | null }[];
};

/** Retraite d'un membre (privée) : simulations à une date, carrière année par année, faits clés. Rejouable (mêmes clés = mise à jour). */
export async function saveRetirement(ownerUserId: number, b: RetirementInput) {
  for (const s of b.simulations) {
    // Un scénario porte un nom : celui qu'on lui donne, à défaut le début de son libellé. Son libellé commence par ce
    // nom — une estimation se reconnaît à son jour et à son libellé, et deux scénarios comparés au même âge le même
    // jour, ou un scénario et l'estimation officielle, s'écraseraient sous un libellé commun (« Départ à 64 ans »).
    // Une ligne récrite ici n'est plus celle que Pécule avait estimée : elle perd les hypothèses de son calcul.
    const scenario = scenarioName(s.scenario) || (s.source === "scenario" ? labelStem(s.label) : "");
    const label = scenario && !s.label.startsWith(scenario) ? scenarioLabel(scenario, s.label) : s.label;
    await exec(
      `INSERT INTO retirement_simulations (owner_user_id, simulated_on, label, age, quarters, base_pension, complementary, gross_monthly, net_monthly, adjustment, source, scenario, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE age = VALUES(age), quarters = VALUES(quarters), base_pension = VALUES(base_pension), complementary = VALUES(complementary),
         gross_monthly = VALUES(gross_monthly), net_monthly = VALUES(net_monthly), adjustment = VALUES(adjustment), source = VALUES(source), scenario = VALUES(scenario), notes = VALUES(notes), estimate = NULL`,
      [ownerUserId, b.simulatedOn, label, s.age ?? null, s.quarters ?? null, s.basePension ?? null, s.complementary ?? null, s.grossMonthly ?? null, s.netMonthly ?? null, s.adjustment ?? null, scenario ? "scenario" : (s.source ?? "info-retraite"), scenario || null, s.notes ?? null],
    );
  }
  for (const c of b.career)
    await exec(
      `INSERT INTO career_periods (owner_user_id, period, start_year, end_year, employer, income, quarters, points, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE start_year = VALUES(start_year), end_year = VALUES(end_year), employer = VALUES(employer), income = VALUES(income),
         quarters = VALUES(quarters), points = VALUES(points), notes = VALUES(notes)`,
      [ownerUserId, c.period, c.startYear ?? null, c.endYear ?? null, c.employer ?? null, c.income ?? null, c.quarters ?? null, c.points ?? null, c.notes ?? null],
    );
  if (b.facts?.length) await upsertFacts(ownerUserId, "retirement", String(ownerUserId), b.facts.map((f) => ({ ...f, asOf: f.asOf ?? b.simulatedOn })));
  return { simulations: b.simulations.length, career: b.career.length };
}
