import { tk } from "./i18n.ts";
import type { FactInput } from "./facts.ts";

/**
 * Ce que l'écran Retraite retrouve dans les données : ses chiffres clés parmi les faits (par le début de leur
 * libellé, celui qu'écrit la lecture d'un relevé de carrière), ce qui distingue une estimation officielle d'un
 * scénario que le membre se donne, et les courbes de son graphique — une pour les estimations officielles, une par
 * scénario. Rien ici ne connaît un scénario par son nom : un foyer nomme les siens.
 */
export const RETIREMENT_FACTS = {
  quarters: /^Trimestres enregistrés/i,
  required: /^Trimestres requis/i,
  legalAge: /^Âge légal/i,
  fullAge: /^Âge du taux plein/i,
  earliest: /départ au plus tôt/i,
} as const;

export type RetirementFact = keyof typeof RETIREMENT_FACTS;

/** La valeur du fait attendu, ou null s'il n'est pas enregistré. */
export function retirementFact(facts: readonly { label: string; value: string }[], key: RetirementFact): string | null {
  return facts.find((f) => RETIREMENT_FACTS[key].test(f.label))?.value ?? null;
}

/**
 * Un âge écrit dans un fait, en années : « 64 », « 64 ans », « 62 ans et 9 mois », « 63,5 ». La lecture d'un relevé
 * l'écrit tel qu'il y figure, l'assistant en donne le nombre seul. Null si rien ne s'y lit comme un âge de départ.
 */
export function factAge(value: string | null | undefined): number | null {
  const m = /(\d{1,3}(?:[.,]\d+)?)(?:\D+?(\d{1,2})\s*m\p{L}*)?/iu.exec(value ?? "");
  if (!m) return null;
  const age = Number(m[1].replace(",", ".")) + (m[2] ? Number(m[2]) / 12 : 0);
  return age >= 40 && age <= 90 ? Math.round(age * 100) / 100 : null;
}

/** Années et mois d'un âge de départ : 63,42 ans se lit 63 ans et 5 mois. */
export function ageParts(age: number): { years: number; months: number } {
  const years = Math.floor(age);
  const months = Math.round((age - years) * 12);
  return months === 12 ? { years: years + 1, months: 0 } : { years, months };
}

/** Deux âges qui désignent le même départ, au mois près. */
export const sameAge = (a: number | null | undefined, b: number | null | undefined) => a != null && b != null && Math.abs(Number(a) - Number(b)) < 0.05;

/* ---------- Estimation officielle, ou scénario ---------- */

export type SimKind = { source?: string | null; label: string; scenario?: string | null };

/**
 * Une hypothèse que le membre se donne. Tout le reste est une estimation officielle, d'où qu'elle vienne : recopiée
 * à la main, relevée par l'assistant, ou lue dans un document déposé au coffre.
 */
export const isScenario = (s: { source?: string | null }) => s.source === "scenario";

export const SCENARIO_MAX = 120;
const LABEL_MAX = 160;

/** Le nom d'un scénario tel qu'on le garde : espaces resserrés, 120 signes au plus. */
export const scenarioName = (name: string | null | undefined) => (name ?? "").replace(/\s+/g, " ").trim().slice(0, SCENARIO_MAX).trim();

/** Ce qui sépare, dans un libellé, le nom du scénario du détail de sa ligne : un tiret entouré d'espaces. */
const DASH = /\s+[—–-]\s+/;

/** Le début d'un libellé, avant son premier tiret : « Temps partiel — départ à 62 ans » donne « Temps partiel ». */
export function labelStem(label: string): string {
  return scenarioName(label.split(DASH)[0]) || scenarioName(label);
}

/**
 * Le scénario d'une ligne : le nom qu'elle porte ; pour une ligne enregistrée avant que les scénarios aient un nom,
 * le début de son libellé — celles d'une même hypothèse se retrouvent ensemble. Null pour une estimation officielle.
 */
export function scenarioOf(s: SimKind): string | null {
  if (!isScenario(s)) return null;
  return scenarioName(s.scenario) || labelStem(s.label);
}

/**
 * Le libellé d'une ligne de scénario saisie à la main : le nom du scénario, puis son départ. Deux scénarios comparés
 * au même âge, le même jour, gardent ainsi chacun leur ligne.
 */
export const scenarioLabel = (scenario: string, detail: string) => `${scenario} — ${detail}`.slice(0, LABEL_MAX);

/**
 * Le libellé d'une ligne dont le scénario change de nom : le nom d'avant, en tête, cède sa place au nouveau. Un
 * libellé qui ne commence pas par lui ne change pas.
 */
export function renamedLabel(label: string, from: string, to: string): string {
  if (!from || !label.startsWith(from)) return label;
  const rest = label.slice(from.length);
  return /^\s+[—–-]\s+/.test(rest) ? `${to}${rest}`.slice(0, LABEL_MAX) : label;
}

/** Les scénarios d'un membre, dans l'ordre de leurs noms : chacun garde son rang, donc sa couleur. */
export function scenarioNames(sims: readonly SimKind[]): string[] {
  const names = new Set<string>();
  for (const s of sims) {
    const name = scenarioOf(s);
    if (name) names.add(name);
  }
  return [...names].sort((a, b) => a.localeCompare(b, "fr", { sensitivity: "base", numeric: true }));
}

/** L'hypothèse d'un scénario : la remarque que portent ses lignes, la première qui en a une. */
export const scenarioNote = (rows: readonly { notes?: string | null }[]) => rows.map((r) => r.notes?.trim()).find((x) => !!x) ?? null;

/* ---------- Le graphique : une courbe officielle, une par scénario ---------- */

export type SimFigures = SimKind & { age?: number | null; gross_monthly?: number | null; net_monthly?: number | null };
export type Measure = "gross" | "net";

const figure = (s: SimFigures, measure: Measure) => {
  const v = measure === "net" ? s.net_monthly : s.gross_monthly;
  return v == null ? null : Number(v);
};

/**
 * Ce que le graphique compare : la pension brute ou la nette, celle que le plus de lignes renseignent — un relevé
 * donne le brut à tous les âges et le net à quelques-uns, une saisie à la main parfois le net seul. À égalité, le brut.
 */
export function chartMeasure(sims: readonly SimFigures[]): Measure {
  const dated = sims.filter((s) => s.age != null);
  return dated.filter((s) => s.net_monthly != null).length > dated.filter((s) => s.gross_monthly != null).length ? "net" : "gross";
}

export const OFFICIAL_SERIES = "officielle";
const SERIES_COLORS = 8;

export type Series = {
  /** Clé de la courbe dans les lignes du graphique. */
  key: string;
  /** Nom du scénario ; null pour les estimations officielles. */
  scenario: string | null;
  /** Rang de sa couleur parmi celles des graphiques (`--series-1` à `--series-8`) : la première aux estimations officielles. */
  color: number;
  /** Elle a de quoi se tracer : au moins une ligne qui donne un âge et la pension que le graphique compare. */
  plotted: boolean;
};

/** La courbe d'une ligne : celle des estimations officielles, ou celle de son scénario. */
export function seriesOf(s: SimKind, all: readonly Series[]): Series | undefined {
  const name = scenarioOf(s);
  return all.find((x) => x.scenario === name);
}

/**
 * Les courbes de l'écran — les estimations officielles d'abord, puis chaque scénario — et les lignes du graphique :
 * une par âge de départ, une valeur par courbe. Quand une courbe compte deux lignes au même âge (deux relevés), la
 * première reçue l'emporte : la lecture les rend de la plus récente à la plus ancienne.
 */
export function retirementChart(sims: readonly SimFigures[]): { measure: Measure; series: Series[]; rows: Record<string, number>[] } {
  const measure = chartMeasure(sims);
  const shown = sims.filter((s) => s.age != null && figure(s, measure) != null);
  const names = [null, ...scenarioNames(sims)];
  const series: Series[] = names
    .map((scenario, i) => ({ key: scenario == null ? OFFICIAL_SERIES : `s${i - 1}`, scenario, color: scenario == null ? 1 : 2 + ((i - 1) % (SERIES_COLORS - 1)), plotted: shown.some((s) => scenarioOf(s) === scenario) }))
    .filter((x) => sims.some((s) => scenarioOf(s) === x.scenario));
  const ages = [...new Set(shown.map((s) => Number(s.age)))].sort((a, b) => a - b);
  const rows = ages.map((age) => {
    const row: Record<string, number> = { age };
    for (const x of series) {
      const line = shown.find((s) => Number(s.age) === age && scenarioOf(s) === x.scenario);
      if (line) row[x.key] = figure(line, measure)!;
    }
    return row;
  });
  return { measure, series, rows };
}

/**
 * L'écart d'une ligne de scénario à l'estimation officielle du même âge : en net si les deux le donnent, en brut
 * sinon. Null quand il n'y a rien à comparer — pas d'estimation officielle à cet âge, ou pas la même mesure.
 */
export function gapToOfficial(row: SimFigures, sims: readonly SimFigures[]): { gap: number; measure: Measure } | null {
  if (!isScenario(row) || row.age == null) return null;
  const official = sims.filter((s) => !isScenario(s) && sameAge(s.age, row.age));
  for (const measure of ["net", "gross"] as const) {
    const mine = figure(row, measure);
    const theirs = official.map((s) => figure(s, measure)).find((v) => v != null);
    if (mine != null && theirs != null) return { gap: Math.round((mine - theirs) * 100) / 100, measure };
  }
  return null;
}

/* ---------- Les chiffres clés de l'en-tête ---------- */

export type SimLine = SimFigures & { simulated_on?: string | null };

/**
 * Ce que l'en-tête dit de la situation officielle : les trimestres, l'âge légal et celui du taux plein lus dans les
 * faits, l'estimation officielle à chacun de ces âges, et le jour du dernier relevé. Un chiffre qui manque reste
 * null : l'écran ne le montre pas, plutôt que d'afficher un « ? ».
 */
export function retirementHeadline<T extends SimLine>(facts: readonly { label: string; value: string }[], sims: readonly T[]) {
  const official = sims.filter((s) => !isScenario(s));
  const whole = (key: RetirementFact) => {
    const v = Number((retirementFact(facts, key) ?? "").replace(",", "."));
    return Number.isFinite(v) && v > 0 ? v : null;
  };
  const legalAge = factAge(retirementFact(facts, "legalAge"));
  const fullAge = factAge(retirementFact(facts, "fullAge"));
  const byAge = [...official].filter((s) => s.age != null).sort((a, b) => Number(a.age) - Number(b.age));
  return {
    quarters: whole("quarters"),
    required: whole("required"),
    legalAge,
    fullAge,
    earliest: retirementFact(facts, "earliest"),
    /** L'estimation à l'âge légal ; sans âge légal connu, la plus précoce des estimations officielles. */
    atLegal: (legalAge != null ? byAge.find((s) => sameAge(s.age, legalAge)) : undefined) ?? (legalAge == null ? byAge[0] : undefined) ?? null,
    atFull: (fullAge != null ? byAge.find((s) => sameAge(s.age, fullAge)) : undefined) ?? null,
    /** Jour du relevé le plus récent. */
    officialOn: official.map((s) => String(s.simulated_on ?? "").slice(0, 10)).filter((x) => !!x).sort().at(-1) ?? null,
  };
}

/* ---------- La situation officielle, saisie à la main ---------- */

/**
 * Les faits que l'écran lit, tels que la lecture d'un relevé les écrit : la clé sous laquelle ils se rangent, et leur
 * libellé. Ce libellé est une donnée, écrite en français quelle que soit la langue du membre — c'est à lui que l'écran
 * reconnaît le fait (`RETIREMENT_FACTS`) ; à l'affichage, il se dit dans la langue du membre (`t(FACT_INFO[…].label)`).
 */
export const FACT_INFO: Record<RetirementFact, { key: string; label: string }> = {
  quarters: { key: "trimestres_enregistres", label: tk("Trimestres enregistrés") },
  required: { key: "trimestres_requis", label: tk("Trimestres requis pour le taux plein") },
  legalAge: { key: "age_legal", label: tk("Âge légal de départ") },
  fullAge: { key: "age_taux_plein", label: tk("Âge du taux plein automatique") },
  earliest: { key: "depart_au_plus_tot", label: tk("Date de départ au plus tôt") },
};

export type FactLine = { fact_key: string; label: string; value: string; unit?: string | null; as_of?: string | null };

/** Lequel des faits que l'écran lit porte ce libellé ; null pour une autre information. */
export function factKind(label: string): RetirementFact | null {
  for (const kind of Object.keys(RETIREMENT_FACTS) as RetirementFact[]) if (RETIREMENT_FACTS[kind].test(label)) return kind;
  return null;
}

/** Un âge tel qu'un relevé l'écrit : « 64 ans », « 62 ans et 9 mois ». C'est une donnée, lue ensuite par `factAge`. */
export function ageValue(age: number): string {
  const { years, months } = ageParts(age);
  return months ? `${years} ans et ${months} mois` : `${years} ans`;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}/;
/** Le jour d'un relevé, comme il s'écrit dans le libellé d'un fait : JJ/MM/AAAA. */
const dayText = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
/** Le libellé des trimestres enregistrés porte le jour où ils sont comptés, comme sur un relevé. */
export const quartersLabel = (on: string) => `${FACT_INFO.quarters.label} au ${dayText(on)}`;

/** Le jour qu'un fait dit de lui-même : sa date, à défaut celle que porte son libellé (« … au 31/12/2025 »). */
export function factDay(f: { label: string; as_of?: string | null }): string | null {
  if (f.as_of && ISO_DAY.test(String(f.as_of))) return String(f.as_of).slice(0, 10);
  const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(f.label);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

/**
 * Le fait porte-t-il, tel quel, le libellé de la lecture d'un relevé ? Lui seul se redit dans la langue du membre à
 * l'affichage ; un libellé écrit autrement — par un document, par l'assistant — est gardé comme il est. `on` : le jour
 * que porte le libellé des trimestres.
 */
export function standardFact(label: string): { kind: RetirementFact; on: string | null } | null {
  const text = label.replace(/\s+/g, " ").trim();
  for (const kind of Object.keys(FACT_INFO) as RetirementFact[]) if (text === FACT_INFO[kind].label) return { kind, on: null };
  const m = /^(.+) au (\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  return m && m[1] === FACT_INFO.quarters.label ? { kind: "quarters", on: `${m[4]}-${m[3]}-${m[2]}` } : null;
}

/**
 * L'âge d'un fait dont la valeur ne dit rien d'autre : « 64 », « 64 ans », « 62 ans et 9 mois ». Null si elle porte
 * autre chose (« 64 ans, sous réserve ») : elle se montre alors telle qu'elle est écrite.
 */
export function plainAge(value: string, unit?: string | null): number | null {
  const age = factAge(value);
  if (age == null) return null;
  const text = value.replace(/\s+/g, " ").trim();
  return text === ageValue(age) || (/^\d+(?:[.,]\d+)?$/.test(text) && (!unit || unit === "ans")) ? age : null;
}

/**
 * Le nombre de trimestres d'un fait dont la valeur ne dit rien d'autre : « 172 », « 172 trimestres ». Null si elle
 * porte autre chose (« 172, dont 8 rachetés ») : elle se montre alors telle qu'elle est écrite. Un relevé lu écrit le
 * nombre seul, l'assistant l'a parfois rangé avec son unité, la feuille l'écrit sans : à l'écran, les trois se disent
 * de la même façon — un fait corrigé à la main s'affichait « 62 » à côté d'un « 172 trimestres » (relevé le 12/12/2026).
 */
export function plainQuarters(value: string, unit?: string | null): number | null {
  const m = /^(\d{1,3})(?: trimestres?)?$/i.exec(value.replace(/\s+/g, " ").trim());
  return m && (!unit?.trim() || /^trimestres?$/i.test(unit.trim())) ? Number(m[1]) : null;
}

export type Situation = { quarters: number | null; required: number | null; legalAge: number | null; fullAge: number | null; /** Jour, AAAA-MM-JJ. */ earliest: string | null };

/**
 * Ce que porte la fiche de la situation : la valeur de chacun des faits que l'écran lit — le premier de son genre,
 * comme pour l'en-tête —, le jour du relevé, et les autres informations, celles qu'un document ou l'assistant ont
 * ajoutées. Un second fait du même genre en fait partie : il se corrige et se retire comme elles.
 */
export function situationOf(facts: readonly FactLine[]): { known: Situation; on: string | null; lines: Partial<Record<RetirementFact, FactLine>>; others: FactLine[] } {
  const lines: Partial<Record<RetirementFact, FactLine>> = {};
  const others: FactLine[] = [];
  for (const f of facts) {
    const kind = factKind(f.label);
    if (kind && !lines[kind]) lines[kind] = f;
    else others.push(f);
  }
  const whole = (f: FactLine | undefined) => {
    const v = Number((f?.value ?? "").replace(",", "."));
    return f && f.value.trim() !== "" && Number.isFinite(v) && v >= 0 ? v : null;
  };
  const earliest = lines.earliest && ISO_DAY.test(lines.earliest.value) ? lines.earliest.value.slice(0, 10) : null;
  return {
    known: { quarters: whole(lines.quarters), required: whole(lines.required), legalAge: factAge(lines.legalAge?.value), fullAge: factAge(lines.fullAge?.value), earliest },
    on: lines.quarters ? factDay(lines.quarters) : null,
    lines,
    others,
  };
}

/**
 * Ce que la feuille de la situation demande : un champ absent ne touche à rien, une valeur nulle retire le fait.
 * `others` : les autres informations de la fiche — une valeur corrigée ou retirée, par sa clé ; une nouvelle, par son nom.
 */
export type SituationInput = Partial<Situation> & {
  /** Jour du relevé : celui auquel les trimestres sont comptés. */
  on?: string;
  others?: { key?: string; label?: string; value: string | null }[];
};

/** La clé d'une information ajoutée à la main, tirée de son nom : « Points Agirc-Arrco » donne « points_agirc_arrco ». */
export function factKey(label: string, taken: readonly string[]): string {
  const base = label.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 50) || "information";
  let key = base;
  for (let i = 2; taken.includes(key); i++) key = `${base}_${i}`;
  return key;
}

/**
 * La clé sous laquelle écrire un fait : celle du fait du même genre déjà dans la fiche — un relevé et l'assistant ne
 * rangent pas toujours « Trimestres enregistrés » sous la même, et deux faits du même genre se disputeraient l'en-tête.
 */
export function sameFactKey(existing: readonly FactLine[], f: { key: string; label?: string | null }): string {
  const kind = f.label ? factKind(f.label) : null;
  return (kind && situationOf(existing).lines[kind]?.fact_key) || f.key;
}

/**
 * La demande de la feuille, dans les mots de la fiche (voir `planFacts`, src/lib/facts.ts). Un fait déjà là garde sa
 * clé et son libellé — ceux qu'un document lui a donnés — ; un fait nouveau prend ceux de la lecture d'un relevé, pour
 * que l'écran le reconnaisse. Un âge et un nombre de trimestres s'écrivent sans unité : elle est dans la valeur.
 * Tout ce qui est écrit porte le jour du relevé.
 */
export function situationFacts(existing: readonly FactLine[], b: SituationInput, today: string): FactInput[] {
  const { lines, on: before } = situationOf(existing);
  // Le jour du relevé : celui qu'on donne, à défaut celui que la fiche porte déjà, à défaut aujourd'hui.
  const on = b.on ?? before ?? today;
  const out: FactInput[] = [];
  const known = (kind: RetirementFact, value: string | null | undefined, label?: string) => {
    if (value === undefined) return;
    const old = lines[kind];
    if (value === null) {
      if (old) out.push({ key: old.fact_key, value: null });
    } else out.push({ key: old?.fact_key ?? FACT_INFO[kind].key, label: label ?? (old ? undefined : FACT_INFO[kind].label), value, unit: null, as_of: on });
  };
  const text = <T,>(v: T | null | undefined, write: (v: T) => string): string | null | undefined => (v == null ? (v as null | undefined) : write(v));
  known("quarters", text(b.quarters, String), quartersLabel(on));
  // Le jour seul a changé : les trimestres déjà là le suivent, leur valeur reste.
  if (b.quarters === undefined && b.on !== undefined && b.on !== before && lines.quarters) out.push({ key: lines.quarters.fact_key, label: quartersLabel(on), value: lines.quarters.value, as_of: on });
  known("required", text(b.required, String));
  known("legalAge", text(b.legalAge, ageValue));
  known("earliest", text(b.earliest, (d) => d.slice(0, 10)));
  known("fullAge", text(b.fullAge, ageValue));
  const taken = [...existing.map((f) => f.fact_key), ...out.map((f) => f.key)];
  for (const o of b.others ?? []) {
    const value = o.value?.trim() || null;
    if (o.key) {
      out.push({ key: o.key, value, as_of: on });
      continue;
    }
    const label = o.label?.replace(/\s+/g, " ").trim();
    if (!label || value == null) continue;
    const key = existing.find((f) => f.label.toLowerCase() === label.toLowerCase())?.fact_key ?? factKey(label, taken);
    taken.push(key);
    out.push({ key, label, value, as_of: on });
  }
  return out;
}

/* ---------- La carrière, saisie à la main ---------- */

/** Le nom d'une période de carrière : son année, ou ses deux années. */
export const careerPeriod = (start: number, end: number) => (end > start ? `${start}-${end}` : String(start));

/** Les années d'une période : celles qu'elle porte, à défaut celles de son nom (« 2019 », « 2003-2007 »). */
export function careerYears(c: { period: string; start_year?: number | null; end_year?: number | null }): { start: number; end: number } | null {
  const named = /^\s*((?:19|20)\d{2})(?:\s*[-–—/]\s*((?:19|20)\d{2}))?\s*$/.exec(c.period);
  const start = c.start_year ?? (named ? Number(named[1]) : null);
  if (start == null) return null;
  const end = c.end_year ?? (named?.[2] ? Number(named[2]) : start);
  return { start, end: Math.max(start, end) };
}

/** Une année valide au plus 4 trimestres : ce qu'une période peut en compter. */
export const maxQuarters = (start: number, end: number) => 4 * (end - start + 1);
