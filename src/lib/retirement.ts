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
