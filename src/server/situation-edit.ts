import { exec, one, q } from "./db.ts";
import { ActionError } from "./actions.ts";
import { region, today } from "./region.ts";
import { applyFactPlan, deleteProjectionPocket, entityFacts, projectionPocket, saveProjections } from "./situation.ts";
import { isFrance } from "../lib/countries.ts";
import { LAST_AGE, PENSION_SCALES, adjustmentText, birthFromFacts, birthOf, birthText, estimateLines, generationOf, lastSalary, maxChildQuarters, pensionCase, scenarioEstimate, DEFAULT_GROWTH, type Estimate, type Levy, type PensionLine } from "../lib/pension.ts";
import { planFacts, type FactPlan } from "../lib/facts.ts";
import { JOINT, returnTotals } from "../lib/taxes.ts";
import { canonicalEmployer, isPeriod, withholdingRate } from "../lib/payslips.ts";
import { careerPeriod, careerYears, isScenario, labelStem, maxQuarters, renamedLabel, sameAge, scenarioLabel, scenarioName, scenarioNote, scenarioOf, situationFacts, type FactLine, type SituationInput } from "../lib/retirement.ts";
import { locale, t as tr } from "../lib/i18n.ts";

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
  /** Nom du scénario auquel la ligne appartient : les lignes d'un même scénario forment sa courbe. */
  scenario?: string | null;
  notes?: string | null;
};

const SIM_COLUMNS: Record<string, string> = { simulatedOn: "simulated_on", label: "label", age: "age", quarters: "quarters", grossMonthly: "gross_monthly", netMonthly: "net_monthly", notes: "notes" };

/** Une estimation de retraite du membre (privée) : ajoutée (`id` null) ou corrigée. Rend son identifiant. */
export async function saveSimulation(userId: number, id: number | null, b: SimulationInput): Promise<number> {
  const current =
    id != null
      ? await one<{ id: number; simulated_on: string; label: string; source: string; scenario: string | null; age: number | null; gross_monthly: number | null; net_monthly: number | null; estimate: string | null }>(
          "SELECT id, simulated_on, label, source, scenario, age, gross_monthly, net_monthly, estimate FROM retirement_simulations WHERE id = ? AND owner_user_id = ?",
          [id, userId],
        )
      : null;
  if (id != null && !current) throw new ActionError(404, tr("Estimation introuvable"));
  const cols = Object.entries(SIM_COLUMNS)
    .filter(([k]) => (b as Record<string, unknown>)[k] !== undefined)
    .map(([k, col]) => [col, (b as Record<string, unknown>)[k]] as [string, unknown]);
  const label = (b.label ?? current?.label ?? "").trim();
  const on = b.simulatedOn ?? (current ? String(current.simulated_on).slice(0, 10) : today());
  if (!label) throw new ActionError(400, tr("Donne un nom à cette estimation."));
  // Officielle ou scénario : ce que dit la feuille ; sinon un nom de scénario donné en fait un scénario ; sinon une
  // ligne qu'on corrige reste ce qu'elle est, et une ligne neuve est une hypothèse du membre.
  const named = scenarioName(b.scenario);
  const kind = b.official !== undefined ? (b.official ? "officielle" : "scenario") : named ? "scenario" : current ? null : "scenario";
  if (kind === "officielle") cols.push(["source", "info-retraite"], ["scenario", null]);
  // Un scénario a toujours un nom : celui qu'on donne, celui que la ligne avait, à défaut le début de son libellé.
  if (kind === "scenario") cols.push(["source", "scenario"], ["scenario", named || (current && isScenario(current) ? scenarioOf(current) : null) || labelStem(label)]);
  // Une ligne que Pécule a estimée et dont on change l'âge ou la pension, brute ou nette — le calcul donne les deux —,
  // devient le chiffre du membre : elle ne garde ni les hypothèses du calcul ni son détail. Changer sa date ou lui
  // ajouter une remarque ne lui retire rien.
  const differs = (given: number | null | undefined, was: number | null) =>
    given !== undefined && (given == null || was == null ? (given == null) !== (was == null) : Math.abs(Number(given) - Number(was)) >= 0.005);
  if (current?.estimate && (kind === "officielle" || differs(b.age, current.age) || differs(b.grossMonthly, current.gross_monthly) || differs(b.netMonthly, current.net_monthly)))
    cols.push(["estimate", null], ["base_pension", null], ["complementary", null], ["adjustment", null]);
  // Une estimation se reconnaît à son jour et à son nom : deux du même nom le même jour se confondraient.
  if (await one("SELECT id FROM retirement_simulations WHERE owner_user_id = ? AND simulated_on = ? AND label = ? AND id <> ?", [userId, on, label, id ?? 0]))
    throw new ActionError(409, tr("Tu as déjà une estimation « {nom} » à cette date : corrige-la, ou donne un autre nom à celle-ci.", { nom: label }));
  if (!current) {
    if (b.netMonthly == null && b.grossMonthly == null) throw new ActionError(400, tr("Indique la pension par mois, brute ou nette."));
    const all: [string, unknown][] = [["owner_user_id", userId], ...cols.filter(([c]) => c !== "simulated_on" && c !== "label"), ["simulated_on", on], ["label", label.slice(0, 160)]];
    return (await exec(`INSERT INTO retirement_simulations (${all.map(([c]) => c).join(", ")}) VALUES (${all.map(() => "?").join(", ")})`, all.map(([, v]) => v))).insertId;
  }
  if (cols.length) await exec(`UPDATE retirement_simulations SET ${cols.map(([c]) => `${c} = ?`).join(", ")} WHERE id = ?`, [...cols.map(([c, v]) => (c === "label" ? label.slice(0, 160) : v)), current.id]);
  return current.id;
}

export async function deleteSimulation(userId: number, id: number) {
  const r = await exec("DELETE FROM retirement_simulations WHERE id = ? AND owner_user_id = ?", [id, userId]);
  if (!r.affectedRows) throw new ActionError(404, tr("Estimation introuvable"));
}

export type ScenarioLine = { id: number; simulated_on: string; label: string; source: string; scenario: string | null; age: number | null; gross_monthly: number | null; net_monthly: number | null; notes: string | null; estimate: string | null };

/**
 * Les scénarios du membre, lignes rangées par âge : `mine`, celles du scénario nommé — par le nom qu'elles portent, ou
 * par le début de leur libellé pour une ligne d'avant les noms (`scenarioOf`, la règle de l'écran) —, et `others`.
 */
async function scenarioLines(userId: number, name: string) {
  const rows = await q<ScenarioLine>("SELECT id, simulated_on, label, source, scenario, age, gross_monthly, net_monthly, notes, estimate FROM retirement_simulations WHERE owner_user_id = ? AND source = 'scenario' ORDER BY age, simulated_on DESC, id", [userId]);
  const wanted = scenarioName(name);
  return { wanted, mine: rows.filter((r) => scenarioOf(r) === wanted), others: rows.filter((r) => scenarioOf(r) !== wanted) };
}

/** Les lignes d'un scénario du membre (privé), ou une erreur s'il n'en a aucun de ce nom. */
export async function scenarioOfMember(userId: number, name: string): Promise<ScenarioLine[]> {
  const { mine } = await scenarioLines(userId, name);
  if (!mine.length) throw new ActionError(404, tr("Scénario introuvable"));
  return mine;
}

/**
 * Un scénario entier du membre : renommé (`to`) — chacune de ses lignes le suit, et son libellé avec elle s'il
 * portait le nom d'avant —, ou son hypothèse récrite sur toutes ses lignes (`notes`). Rend le nombre de lignes.
 */
export async function updateScenario(userId: number, name: string, b: { to?: string; notes?: string | null }): Promise<number> {
  const { wanted: from, mine, others } = await scenarioLines(userId, name);
  if (!mine.length) throw new ActionError(404, tr("Scénario introuvable"));
  const to = b.to !== undefined ? scenarioName(b.to) : from;
  if (!to) throw new ActionError(400, tr("Donne un nom à ce scénario."));
  if (to !== from && others.some((r) => scenarioOf(r) === to)) throw new ActionError(409, tr("Tu as déjà un scénario « {nom} » : choisis un autre nom.", { nom: to }));
  for (const r of mine) {
    // Le libellé suit le nom, sauf s'il prenait celui d'une autre estimation du même jour : il reste alors tel quel.
    const next = renamedLabel(r.label, from, to);
    const taken = next !== r.label && (await one("SELECT id FROM retirement_simulations WHERE owner_user_id = ? AND simulated_on = ? AND label = ? AND id <> ?", [userId, String(r.simulated_on).slice(0, 10), next, r.id]));
    const sets: [string, unknown][] = [["scenario", to], ["label", taken ? r.label : next]];
    if (b.notes !== undefined) sets.push(["notes", b.notes?.trim() || null]);
    await exec(`UPDATE retirement_simulations SET ${sets.map(([c]) => `${c} = ?`).join(", ")} WHERE id = ? AND owner_user_id = ?`, [...sets.map(([, v]) => v), r.id, userId]);
  }
  return mine.length;
}

/** Retire un scénario entier du membre, toutes ses lignes. Rend le nombre de lignes retirées. */
export async function deleteScenario(userId: number, name: string): Promise<number> {
  const mine = await scenarioOfMember(userId, name);
  await exec(`DELETE FROM retirement_simulations WHERE owner_user_id = ? AND id IN (${mine.map(() => "?").join(", ")})`, [userId, ...mine.map((r) => r.id)]);
  return mine.length;
}

/* ---------- Retraite : un scénario que Pécule estime ---------- */

/**
 * Les hypothèses d'une estimation, telles qu'on les demande : ce qui manque se prend dans ce que le membre a déjà —
 * sa naissance dans ses dernières hypothèses ou dans les faits de sa situation, son salaire dans sa carrière.
 */
export type EstimateInput = {
  /** Naissance, AAAA-MM. */
  birth?: string | null;
  /** Salaire brut annuel à venir. */
  salary?: number | null;
  /** Son évolution par an au-delà des prix, et celle du plafond de la Sécurité sociale, en pour cent. */
  growth?: number | null;
  ceilingGrowth?: number | null;
  /** Âge où l'on cesse de travailler, avant le départ. */
  stopAge?: number | null;
  /** Points de la complémentaire acquis, s'ils ne sont ni dans la situation ni dans la carrière. */
  points?: number | null;
  /** Enfants nés ou élevés, et trimestres qu'ils valent au membre, hors de ceux que son relevé compte déjà. */
  children?: number | null;
  childQuarters?: number | null;
  /** D'autres régimes, que Pécule ne calcule pas : ceux de ses trimestres qui en viennent, et leur pension brute par mois. */
  otherQuarters?: number | null;
  otherPensions?: number | null;
  /** Le taux de CSG du foyer, pour le net ; sans lui, le taux normal. */
  levy?: Levy | null;
};

type RetirementData = { career: CareerRow[]; facts: FactLine[]; estimates: { estimate: string | null; simulated_on: string }[] };

const retirementData = async (userId: number): Promise<RetirementData> => {
  const [career, facts, estimates] = await Promise.all([
    q<CareerRow>(`${CAREER_SELECT} WHERE owner_user_id = ? ORDER BY start_year, id`, [userId]),
    entityFacts(userId, "retirement", String(userId)),
    q<{ estimate: string | null; simulated_on: string }>("SELECT estimate, simulated_on FROM retirement_simulations WHERE owner_user_id = ? AND estimate IS NOT NULL", [userId]),
  ]);
  return { career, facts: facts as FactLine[], estimates };
};

/**
 * Ce que Pécule estime pour ce membre avec ces hypothèses : une ligne par âge de départ, et les hypothèses retenues.
 * Rien n'est écrit. Le calcul est celui de l'écran (`estimateLines`, `src/lib/pension.ts`) : France, salarié du privé.
 */
export async function estimatedPension(userId: number, b: EstimateInput): Promise<{ estimate: Estimate; lines: PensionLine[]; quarters: number; points: number; through: number }> {
  if (!isFrance(region().country)) throw new ActionError(400, tr("Pécule n'estime une pension que pour un foyer qui vit en France."));
  const d = await retirementData(userId);
  const birth = birthOf(b.birth) ?? birthOf(scenarioEstimate(d.estimates)?.birth) ?? birthFromFacts(d.facts);
  if (!birth) throw new ActionError(400, tr("Indique ton mois et ton année de naissance : ils fixent ton âge légal de départ."));
  if (!generationOf(birth)) throw new ActionError(400, tr("Pécule n'estime pas la pension d'une personne née avant {annee}.", { annee: Number(PENSION_SCALES.generations[0].from.slice(0, 4)) }));
  const start = pensionCase(d, birth, { points: b.points });
  const salary = b.salary ?? lastSalary(start);
  if (salary == null) throw new ActionError(400, tr("Indique ton salaire brut annuel : ta carrière n'en porte aucun."));
  // Ce que le membre n'affine pas ne compte pas : ni enfant, ni autre régime, le taux normal de prélèvements.
  const children = b.children ?? 0;
  const childQuarters = b.childQuarters ?? 0;
  if (childQuarters > maxChildQuarters(children)) throw new ActionError(400, tr("Trop de trimestres pour enfants : {n} au plus par enfant.", { n: PENSION_SCALES.children.quartersEach }));
  const estimate: Estimate = {
    birth: birthText(birth),
    salary,
    growth: b.growth ?? DEFAULT_GROWTH,
    ceilingGrowth: b.ceilingGrowth ?? DEFAULT_GROWTH,
    stopAge: b.stopAge ?? null,
    points: b.points ?? null,
    children,
    childQuarters,
    otherQuarters: b.otherQuarters ?? 0,
    otherPensions: b.otherPensions ?? 0,
    levy: b.levy ?? "normal",
    scales: PENSION_SCALES.year,
  };
  const lines = estimateLines(d, estimate);
  if (!lines.length) throw new ActionError(400, tr("Rien à estimer : le dernier âge de départ que Pécule calcule, {age} ans, est déjà passé.", { age: LAST_AGE }));
  return { estimate, lines, quarters: start.quarters, points: start.points, through: start.through };
}

/**
 * Ce qu'écrirait l'enregistrement d'un scénario que Pécule estime, sans rien écrire : son nom, ses lignes — une par âge
 * de départ —, ses hypothèses, et les lignes qu'il remplace. Le recalculer remplace les lignes que Pécule avait
 * estimées et celles des mêmes âges ; un scénario saisi à la main n'est jamais remplacé — il faut un autre nom.
 */
export async function estimatedScenarioPlan(userId: number, name: string, b: EstimateInput) {
  const { wanted: scenario, mine } = await scenarioLines(userId, name);
  if (!scenario) throw new ActionError(400, tr("Donne un nom à ce scénario."));
  if (mine.length && !mine.some((r) => r.estimate)) throw new ActionError(409, tr("Tu as déjà un scénario « {nom} », saisi à la main : donne un autre nom à celui que Pécule estime.", { nom: scenario }));
  const { estimate, lines } = await estimatedPension(userId, b);
  return { scenario, estimate, lines, replaced: mine.filter((r) => r.estimate || lines.some((l) => sameAge(l.age, r.age))), notes: scenarioNote(mine) };
}

/**
 * Enregistre un scénario que Pécule estime (voir `estimatedScenarioPlan`) : chaque ligne porte le détail du calcul —
 * sa retraite de base, sa complémentaire, son brut, la pension d'un autre régime comprise, et son net — et ses
 * hypothèses, et la remarque du scénario est gardée.
 */
export async function saveEstimatedScenario(userId: number, name: string, b: EstimateInput): Promise<{ scenario: string; lines: PensionLine[]; estimate: Estimate }> {
  const { scenario, estimate, lines, replaced, notes } = await estimatedScenarioPlan(userId, name, b);
  if (replaced.length) await exec(`DELETE FROM retirement_simulations WHERE owner_user_id = ? AND id IN (${replaced.map(() => "?").join(", ")})`, [userId, ...replaced.map((r) => r.id)]);
  const on = today();
  for (const l of lines) {
    const label = scenarioLabel(scenario, tr("Départ à {age} ans", { age: l.age.toLocaleString(locale(), { maximumFractionDigits: 2 }) }));
    await exec(
      `INSERT INTO retirement_simulations (owner_user_id, simulated_on, label, age, quarters, base_pension, complementary, gross_monthly, net_monthly, adjustment, source, scenario, notes, estimate)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'scenario', ?, ?, ?)
       ON DUPLICATE KEY UPDATE age = VALUES(age), quarters = VALUES(quarters), base_pension = VALUES(base_pension), complementary = VALUES(complementary), gross_monthly = VALUES(gross_monthly),
         net_monthly = VALUES(net_monthly), adjustment = VALUES(adjustment), source = 'scenario', scenario = VALUES(scenario), notes = VALUES(notes), estimate = VALUES(estimate)`,
      [userId, on, label, l.age, l.quarters, l.base, l.complementary, l.gross, l.net, adjustmentText(l.adjustment), scenario, notes, JSON.stringify(estimate)],
    );
  }
  return { scenario, lines, estimate };
}

/* ---------- Retraite : la carrière et la situation officielle ---------- */

export type CareerInput = {
  /** Première année de la période ; la seule, pour une année. */
  startYear?: number;
  /** Dernière année ; null ou absente pour une seule année. */
  endYear?: number | null;
  employer?: string | null;
  /** Revenu de la période, par an. */
  income?: number | null;
  quarters?: number | null;
  points?: number | null;
  notes?: string | null;
};

export type CareerRow = { id: number; period: string; start_year: number | null; end_year: number | null; employer: string | null; income: number | null; quarters: number | null; points: number | null; notes: string | null };

const CAREER_SELECT = "SELECT id, period, start_year, end_year, employer, income, quarters, points, notes FROM career_periods";
const CAREER_COLUMNS: Record<string, string> = { employer: "employer", income: "income", quarters: "quarters", points: "points", notes: "notes" };

/**
 * Une période de la carrière du membre (privée) : ajoutée (`id` null) ou corrigée champ par champ. Son nom est fait de
 * ses années — celui qu'un relevé lu lui donne — et ne change que si elles changent. Rend son identifiant.
 */
export async function saveCareerPeriod(userId: number, id: number | null, b: CareerInput): Promise<number> {
  const current = id != null ? await one<CareerRow>(`${CAREER_SELECT} WHERE id = ? AND owner_user_id = ?`, [id, userId]) : null;
  if (id != null && !current) throw new ActionError(404, tr("Période introuvable"));
  const before = current ? careerYears(current) : null;
  const start = b.startYear ?? before?.start;
  if (start == null) throw new ActionError(400, tr("Indique l'année de cette période."));
  // Sans année de fin donnée : celle d'avant, sauf pour une période d'une seule année, qui suit son année de début.
  const end = b.endYear != null ? b.endYear : b.endYear === null || !before || before.end === before.start ? start : before.end;
  if (end < start) throw new ActionError(400, tr("L'année de fin ne peut pas précéder l'année de début."));
  if (end > Number(today().slice(0, 4))) throw new ActionError(400, tr("Une période de carrière ne va pas au-delà de l'année en cours."));
  const moved = !before || before.start !== start || before.end !== end;
  const quarters = b.quarters !== undefined ? b.quarters : (current?.quarters ?? null);
  // Vérifié seulement quand on touche aux trimestres ou aux années : ce qu'un relevé a écrit se corrige sans cela.
  if ((b.quarters !== undefined || moved) && quarters != null && quarters > maxQuarters(start, end))
    throw new ActionError(400, tr("Une année valide au plus 4 trimestres : {max} pour cette période.", { max: maxQuarters(start, end) }));
  const period = moved ? careerPeriod(start, end) : current!.period;
  if (await one("SELECT id FROM career_periods WHERE owner_user_id = ? AND period = ? AND id <> ?", [userId, period, id ?? 0]))
    throw new ActionError(409, tr("Tu as déjà une période « {nom} » : corrige-la plutôt.", { nom: period }));
  const clean = (k: string, v: unknown) => (typeof v !== "string" ? v : v.trim() ? v.trim().slice(0, k === "employer" ? 160 : 2000) : null);
  const cols = Object.entries(CAREER_COLUMNS)
    .filter(([k]) => (b as Record<string, unknown>)[k] !== undefined)
    .map(([k, col]) => [col, clean(k, (b as Record<string, unknown>)[k])] as [string, unknown]);
  if (moved) cols.push(["period", period], ["start_year", start], ["end_year", end]);
  if (!current) {
    if (!cols.some(([c, v]) => v != null && ["employer", "income", "quarters", "points"].includes(c)))
      throw new ActionError(400, tr("Indique au moins l'employeur, le revenu, les trimestres ou les points de cette période."));
    const all: [string, unknown][] = [["owner_user_id", userId], ...cols];
    return (await exec(`INSERT INTO career_periods (${all.map(([c]) => c).join(", ")}) VALUES (${all.map(() => "?").join(", ")})`, all.map(([, v]) => v))).insertId;
  }
  if (cols.length) await exec(`UPDATE career_periods SET ${cols.map(([c]) => `${c} = ?`).join(", ")} WHERE id = ? AND owner_user_id = ?`, [...cols.map(([, v]) => v), current.id, userId]);
  return current.id;
}

export async function deleteCareerPeriod(userId: number, id: number) {
  const r = await exec("DELETE FROM career_periods WHERE id = ? AND owner_user_id = ?", [id, userId]);
  if (!r.affectedRows) throw new ActionError(404, tr("Période introuvable"));
}

/** La période de la carrière du membre qui porte ce nom (« 2019 », « 2003-2007 »), ou une erreur s'il n'en a pas. */
export async function careerPeriodOfMember(userId: number, period: string): Promise<CareerRow> {
  const row = await one<CareerRow>(`${CAREER_SELECT} WHERE owner_user_id = ? AND period = ?`, [userId, period.trim()]);
  if (!row) throw new ActionError(404, tr("Période introuvable"));
  return row;
}

/** Ce qu'une demande changerait à la situation officielle du membre, sans rien écrire (voir `situationFacts`). */
export async function situationPlan(userId: number, b: SituationInput): Promise<FactPlan> {
  const existing = await entityFacts(userId, "retirement", String(userId));
  return planFacts(existing, situationFacts(existing, b, today()), today());
}

/**
 * La situation officielle du membre (privée), saisie à la main : les faits que l'écran lit — trimestres, âges, date de
 * départ —, écrits sous les clés et les libellés de la lecture d'un relevé, et ses autres informations. Un champ
 * absent ne touche à rien, une valeur nulle retire le fait. Rend ce qui a été écrit et retiré.
 */
export async function saveSituation(userId: number, b: SituationInput): Promise<FactPlan> {
  const plan = await situationPlan(userId, b);
  if (plan.unknown.length) throw new ActionError(404, tr("Information introuvable"));
  await applyFactPlan(userId, "retirement", String(userId), plan);
  return plan;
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
