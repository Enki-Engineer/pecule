import { exec, one, q } from "./db.ts";
import { ActionError } from "./actions.ts";
import { today } from "./region.ts";
import { deleteProjectionPocket, projectionPocket, saveProjections } from "./situation.ts";
import { JOINT, returnTotals } from "../lib/taxes.ts";
import { canonicalEmployer, isPeriod, withholdingRate } from "../lib/payslips.ts";
import { t as tr } from "../lib/i18n.ts";

/*
 * Situation saisie à la main : une déclaration d'impôt, une taxe foncière, une estimation de retraite, un bulletin
 * de paie, une poche des projections. Ce qu'un document lu par l'IA apporte s'écrit aussi d'ici, champ par champ,
 * dans les mêmes tables : l'écran, l'assistant et les totaux ne font pas la différence. Chaque écriture ne touche
 * que ce que le membre voit — le commun, ou le sien.
 */

const n = (v: unknown) => (v == null ? null : Number(v));

/* ---------- Impôt sur le revenu ---------- */

export type TaxReturnInput = {
  incomeYear: number;
  /** Déclaration personnelle du membre (imposition séparée) ; sinon celle du foyer. */
  personal?: boolean;
  taxableIncome?: number | null;
  rfr?: number | null;
  netTax?: number | null;
  socialLevies?: number | null;
  parts?: number | null;
  /** Tranche marginale, en %. */
  tmi?: number | null;
  notes?: string | null;
};

const TAX_COLUMNS: Record<string, string> = { taxableIncome: "taxable_income", rfr: "rfr", netTax: "net_tax", socialLevies: "social_levies", parts: "parts", tmi: "tmi", notes: "notes" };

/**
 * Enregistre la déclaration d'une année de revenus : créée, ou corrigée champ par champ (un champ absent garde ce
 * qu'il y a). Le total et le taux moyen sont recalculés quand un des chiffres qui les font change ; sinon ceux de
 * l'avis, s'il y en a un, restent.
 */
export async function saveTaxReturn(userId: number, b: TaxReturnInput) {
  const owner = b.personal ? userId : JOINT;
  const existing = await one<{ taxable_income: number | null; net_tax: number | null; social_levies: number | null }>("SELECT taxable_income, net_tax, social_levies FROM tax_returns WHERE income_year = ? AND owner_user_id = ?", [b.incomeYear, owner]);
  const cols = Object.entries(TAX_COLUMNS)
    .filter(([k]) => (b as Record<string, unknown>)[k] !== undefined)
    .map(([k, col]) => [col, (b as Record<string, unknown>)[k]] as [string, unknown]);
  if ([b.netTax, b.socialLevies, b.taxableIncome].some((v) => v !== undefined)) {
    const totals = returnTotals({
      net_tax: b.netTax !== undefined ? b.netTax : n(existing?.net_tax),
      social_levies: b.socialLevies !== undefined ? b.socialLevies : n(existing?.social_levies),
      taxable_income: b.taxableIncome !== undefined ? b.taxableIncome : n(existing?.taxable_income),
    });
    cols.push(["total", totals.total], ["avg_rate", totals.avg_rate]);
  }
  if (!existing) {
    if (b.netTax == null && b.taxableIncome == null) throw new ActionError(400, tr("Indique au moins le revenu imposable ou l'impôt de l'année."));
    // L'avis arrive l'année qui suit celle des revenus.
    const all: [string, unknown][] = [["income_year", b.incomeYear], ["owner_user_id", owner], ["notice_year", b.incomeYear + 1], ...cols];
    await exec(`INSERT INTO tax_returns (${all.map(([c]) => c).join(", ")}) VALUES (${all.map(() => "?").join(", ")})`, all.map(([, v]) => v));
  } else if (cols.length) await exec(`UPDATE tax_returns SET ${cols.map(([c]) => `${c} = ?`).join(", ")} WHERE income_year = ? AND owner_user_id = ?`, [...cols.map(([, v]) => v), b.incomeYear, owner]);
}

/** Retire une déclaration : celle du foyer, ou la sienne — jamais celle d'un autre membre. Les salaires déclarés de l'année partent avec la dernière. */
export async function deleteTaxReturn(userId: number, incomeYear: number, personal: boolean) {
  const owner = personal ? userId : JOINT;
  const r = await exec("DELETE FROM tax_returns WHERE income_year = ? AND owner_user_id = ?", [incomeYear, owner]);
  if (!r.affectedRows) throw new ActionError(404, tr("Déclaration introuvable"));
  if (personal) await exec("DELETE FROM tax_return_salaries WHERE income_year = ? AND user_id = ?", [incomeYear, userId]);
  else if (!(await one("SELECT 1 FROM tax_returns WHERE income_year = ? LIMIT 1", [incomeYear]))) await exec("DELETE FROM tax_return_salaries WHERE income_year = ?", [incomeYear]);
}

/* ---------- Taxe foncière ---------- */

const visibleProperty = (userId: number, id: string) => one<{ id: string }>("SELECT id FROM properties WHERE id = ? AND (owner_user_id IS NULL OR owner_user_id = ?)", [id, userId]);

/** La taxe foncière d'un bien pour une année : créée ou corrigée. `teom` : la part d'ordures ménagères, si elle est connue. */
export async function savePropertyTax(userId: number, b: { year: number; propertyId: string; total: number; teom?: number | null }) {
  if (!(await visibleProperty(userId, b.propertyId))) throw new ActionError(404, tr("Bien introuvable"));
  if (b.teom != null && b.teom > b.total) throw new ActionError(400, tr("La part des ordures ménagères ne peut pas dépasser le total de la taxe."));
  await exec(
    `INSERT INTO property_taxes (year, property_id, total, teom) VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE total = VALUES(total)${b.teom !== undefined ? ", teom = VALUES(teom)" : ""}`,
    [b.year, b.propertyId, b.total, b.teom ?? null],
  );
}

export async function deletePropertyTax(userId: number, year: number, propertyId: string) {
  if (!(await visibleProperty(userId, propertyId))) throw new ActionError(404, tr("Bien introuvable"));
  await exec("DELETE FROM property_taxes WHERE year = ? AND property_id = ?", [year, propertyId]);
}

/* ---------- Retraite ---------- */

export type SimulationInput = {
  /** Jour du relevé ou de l'estimation. */
  simulatedOn?: string;
  label?: string;
  /** Âge de départ, en années. */
  age?: number | null;
  quarters?: number | null;
  grossMonthly?: number | null;
  netMonthly?: number | null;
  /** Chiffre relevé sur une estimation officielle, ou scénario que le membre se donne. */
  official?: boolean;
  notes?: string | null;
};

const SIM_COLUMNS: Record<string, string> = { simulatedOn: "simulated_on", label: "label", age: "age", quarters: "quarters", grossMonthly: "gross_monthly", netMonthly: "net_monthly", notes: "notes" };

/** Une estimation de retraite du membre (privée) : ajoutée (`id` null) ou corrigée. Rend son identifiant. */
export async function saveSimulation(userId: number, id: number | null, b: SimulationInput): Promise<number> {
  const current = id != null ? await one<{ id: number; simulated_on: string; label: string }>("SELECT id, simulated_on, label FROM retirement_simulations WHERE id = ? AND owner_user_id = ?", [id, userId]) : null;
  if (id != null && !current) throw new ActionError(404, tr("Estimation introuvable"));
  const cols = Object.entries(SIM_COLUMNS)
    .filter(([k]) => (b as Record<string, unknown>)[k] !== undefined)
    .map(([k, col]) => [col, (b as Record<string, unknown>)[k]] as [string, unknown]);
  if (b.official !== undefined) cols.push(["source", b.official ? "info-retraite" : "scenario"]);
  const label = (b.label ?? current?.label ?? "").trim();
  const on = b.simulatedOn ?? (current ? String(current.simulated_on).slice(0, 10) : today());
  if (!label) throw new ActionError(400, tr("Donne un nom à cette estimation."));
  // Une estimation se reconnaît à son jour et à son nom : deux du même nom le même jour se confondraient.
  if (await one("SELECT id FROM retirement_simulations WHERE owner_user_id = ? AND simulated_on = ? AND label = ? AND id <> ?", [userId, on, label, id ?? 0]))
    throw new ActionError(409, tr("Tu as déjà une estimation « {nom} » à cette date : corrige-la, ou donne un autre nom à celle-ci.", { nom: label }));
  if (!current) {
    if (b.netMonthly == null && b.grossMonthly == null) throw new ActionError(400, tr("Indique la pension par mois, brute ou nette."));
    const all: [string, unknown][] = [["owner_user_id", userId], ...cols.filter(([c]) => c !== "simulated_on" && c !== "label"), ["simulated_on", on], ["label", label.slice(0, 160)]];
    if (b.official === undefined) all.push(["source", "scenario"]);
    return (await exec(`INSERT INTO retirement_simulations (${all.map(([c]) => c).join(", ")}) VALUES (${all.map(() => "?").join(", ")})`, all.map(([, v]) => v))).insertId;
  }
  if (cols.length) await exec(`UPDATE retirement_simulations SET ${cols.map(([c]) => `${c} = ?`).join(", ")} WHERE id = ?`, [...cols.map(([c, v]) => (c === "label" ? label.slice(0, 160) : v)), current.id]);
  return current.id;
}

export async function deleteSimulation(userId: number, id: number) {
  const r = await exec("DELETE FROM retirement_simulations WHERE id = ? AND owner_user_id = ?", [id, userId]);
  if (!r.affectedRows) throw new ActionError(404, tr("Estimation introuvable"));
}

/* ---------- Bulletins de paie ---------- */

export type PayslipInput = {
  /** Mois du bulletin, « AAAA-MM ». */
  period: string;
  employer: string;
  gross?: number | null;
  netTaxable?: number | null;
  incomeTax?: number | null;
  netPaid?: number | null;
  bonus?: number | null;
  /** Le bulletin qu'on corrige, s'il change de mois ou d'employeur : il est remplacé, pas doublé. */
  previous?: { period: string; employer: string };
};

/**
 * Un bulletin de paie du membre (privé), saisi à la main : créé, ou corrigé — un bulletin lu dans un document garde
 * son document. Le nom de l'employeur est ramené à celui que le membre a déjà, écrit autrement.
 */
export async function savePayslip(userId: number, b: PayslipInput) {
  if (!isPeriod(b.period)) throw new ActionError(400, tr("Indique le mois du bulletin."));
  const name = b.employer.trim();
  if (!name) throw new ActionError(400, tr("Indique l'employeur."));
  if ([b.gross, b.netTaxable, b.netPaid].every((v) => v == null)) throw new ActionError(400, tr("Indique au moins un montant : le brut, le net imposable ou le net payé."));
  const known = await q<{ employer: string }>("SELECT DISTINCT employer FROM payslips WHERE owner_user_id = ? ORDER BY employer", [userId]);
  const employer = canonicalEmployer(name, known.map((k) => k.employer));
  const moved = b.previous && (b.previous.period !== b.period || b.previous.employer !== employer);
  if (moved && (await one("SELECT id FROM payslips WHERE owner_user_id = ? AND employer = ? AND period = ?", [userId, employer, b.period])))
    throw new ActionError(409, tr("Tu as déjà un bulletin de {employeur} pour ce mois.", { employeur: employer }));
  // Corrigé jusque dans son mois ou son employeur : la ligne garde son document et change de clé.
  if (moved) await exec("UPDATE payslips SET employer = ?, period = ? WHERE owner_user_id = ? AND employer = ? AND period = ?", [employer, b.period, userId, b.previous!.employer, b.previous!.period]);
  await exec(
    `INSERT INTO payslips (owner_user_id, employer, period, gross, net_taxable, income_tax, tax_rate, net_paid, bonus) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE gross = VALUES(gross), net_taxable = VALUES(net_taxable), income_tax = VALUES(income_tax), tax_rate = VALUES(tax_rate), net_paid = VALUES(net_paid), bonus = VALUES(bonus)`,
    [userId, employer, b.period, b.gross ?? null, b.netTaxable ?? null, b.incomeTax ?? null, withholdingRate(b.incomeTax, b.netTaxable), b.netPaid ?? null, b.bonus ?? null],
  );
  return { period: b.period, employer };
}

/** Retire un bulletin du membre. Son document, s'il en a un, reste au coffre. */
export async function deletePayslip(userId: number, period: string, employer: string) {
  const r = await exec("DELETE FROM payslips WHERE owner_user_id = ? AND employer = ? AND period = ?", [userId, employer, period]);
  if (!r.affectedRows) throw new ActionError(404, tr("Bulletin introuvable"));
}

/* ---------- Projections ---------- */

export type PocketInput = {
  poche: string;
  horizonYear: number;
  /** Poche commune au foyer ; sinon propre au membre. */
  shared?: boolean;
  prudent: number;
  central: number;
  favorable: number;
  /** Ce sur quoi reposent les trois valeurs ; absente : celles en place restent. */
  hypothesis?: string | null;
  /** La poche qu'on corrige, si elle change de nom ou de portée : elle est remplacée, pas doublée. */
  previous?: { poche: string; shared: boolean };
};

/** Une poche des projections, saisie à la main : ses trois scénarios à un horizon. */
export async function savePocket(userId: number, b: PocketInput) {
  const poche = b.poche.trim().slice(0, 60);
  if (!poche) throw new ActionError(400, tr("Donne un nom à cette poche."));
  if (!(b.prudent <= b.central && b.central <= b.favorable)) throw new ActionError(400, tr("Le scénario prudent ne dépasse pas le central, ni le central le favorable."));
  const owner = b.shared ? null : userId;
  const moved = b.previous && (b.previous.poche !== poche || b.previous.shared !== !!b.shared);
  if (moved) {
    if ((await projectionPocket(owner, b.horizonYear, poche)).length) throw new ActionError(409, tr("Une poche « {nom} » existe déjà à cet horizon.", { nom: poche }));
    // Elle garde ses hypothèses en changeant de nom ou de portée.
    await exec("UPDATE projections SET poche = ?, owner_user_id = ? WHERE owner_user_id <=> ? AND horizon_year = ? AND poche = ?", [poche, owner, b.previous!.shared ? null : userId, b.horizonYear, b.previous!.poche]);
  }
  const hypothesis = b.hypothesis === undefined ? undefined : b.hypothesis?.trim() || null;
  await saveProjections(owner, b.horizonYear, today(), (["prudent", "central", "favorable"] as const).map((scenario) => ({ scenario, poche, value: b[scenario], ...(hypothesis !== undefined ? { hypothesis } : {}) })));
}

export async function deletePocket(userId: number, b: { poche: string; horizonYear: number; shared?: boolean }) {
  if (!(await deleteProjectionPocket(b.shared ? null : userId, b.horizonYear, b.poche))) throw new ActionError(404, tr("Poche introuvable"));
}
