import { careerYears, factDay, situationOf, type FactLine } from "./retirement.ts";
import { tk } from "./i18n.ts";

/*
 * L'estimation d'une pension de retraite, en France, pour un salarié du secteur privé : la retraite de base du régime
 * général et la complémentaire Agirc-Arrco, à chaque âge de départ. C'est une estimation de Pécule, jamais un chiffre
 * officiel : elle refait le calcul des caisses avec les barèmes ci-dessous et les hypothèses que le membre se donne —
 * son salaire à venir, l'âge où il cesse de travailler. Tout s'entend en euros de l'année des barèmes : un salaire
 * « qui monte de 1 % » monte de 1 % de plus que les prix.
 *
 * Ce qui est calculé : l'âge légal et la durée requise d'après la naissance ; le salaire annuel moyen (les vingt-cinq
 * meilleures années, plafonnées, revalorisées) ; le taux, sa décote et sa surcote ; la durée d'assurance rapportée à la
 * durée requise ; les points de la complémentaire et son coefficient d'anticipation ; puis le net, par les prélèvements
 * sociaux au taux que le membre choisit.
 * Ce que le membre peut y ajouter, et qui ne compte pas sans lui : ses enfants — les trimestres qu'ils lui valent, le
 * salaire annuel moyen sur moins d'années, la majoration de 10 % à partir de trois enfants — ; et d'autres régimes, que
 * Pécule ne calcule pas : leur pension est un montant qu'il donne, et ceux de ses trimestres qui en viennent comptent
 * toujours pour le taux, mais plus dans la durée de sa retraite de base.
 * Ce qui n'est pas calculé : un départ avant l'âge légal (carrière longue, handicap, inaptitude), la pension des
 * fonctionnaires, des indépendants et des régimes spéciaux, le minimum contributif, la surcote des parents et la
 * majoration pour enfant à charge, les trimestres rachetés ou assimilés à venir (chômage, maladie), les taux de
 * cotisation propres à une entreprise, les prélèvements d'Alsace-Moselle et d'un non-résident, et l'impôt sur le revenu.
 *
 * Les barèmes se relèvent à la source, jamais de mémoire, et se mettent à jour chaque année (`PENSION_SCALES`) :
 * - âge légal et durée requise par naissance : service-public.gouv.fr, fiches F14043 et F35063 (vérifiées le
 *   01/09/2026 et le 01/01/2026) ;
 * - calcul de la retraite de base, décote, maximum : fiche F21552 (vérifiée le 01/09/2026) ; surcote : fiche F19643
 *   (vérifiée le 01/01/2026) ; durée majorée après l'âge du taux plein : article R351-7 du code de la sécurité sociale ;
 * - revenu qui valide un trimestre (150 heures de Smic) : fiche F1761 (vérifiée le 01/01/2026) ;
 * - coefficients de revalorisation des salaires : circulaire Cnav 2025-29 du 22/12/2025, pour les retraites qui
 *   prennent effet à compter du 01/01/2026 ;
 * - plafond annuel de la Sécurité sociale : les arrêtés de chaque année, d'après les barèmes d'OpenFisca ;
 * - Agirc-Arrco, valeurs du point, taux de calcul des points et coefficients d'anticipation :
 *   reglementation.agirc-arrco.fr (valeur de service au 01/11/2026 : circulaire 2026-3-DT du 21/10/2026) ;
 * - trimestres pour enfants (huit au plus par enfant) et majoration de 10 % de la retraite de base à partir de trois
 *   enfants, surcote comprise : service-public.gouv.fr, fiche F16336 (vérifiée le 14/08/2026) ;
 * - salaire annuel moyen d'un parent qui a des trimestres pour enfants — vingt-quatre années pour un enfant,
 *   vingt-trois pour deux ou plus, pour une retraite qui prend effet à compter du 01/09/2026 : lassuranceretraite.fr,
 *   « Des changements dans le calcul de la retraite des parents » (mise à jour le 15/09/2026). Le décret qu'elle
 *   applique (n° 2026-699 du 29/07/2026) n'a pas été lu : Légifrance n'a pas rendu la page ;
 * - Agirc-Arrco, majoration pour trois enfants ou plus : la fiche « Décrypter : la majoration pour enfants » de
 *   l'Agirc-Arrco (03/2025) ; son plafond au 01/11/2026 : circulaire 2026-4-SG-DRJ du 19/11/2026. La fiche donne
 *   10 % pour les points obtenus depuis 2012, et d'autres taux avant — 5 % de 1999 à 2011, selon la caisse avant
 *   1999 — : Pécule compte 10 % de toute la complémentaire, dans la limite du plafond ; c'est un peu trop pour qui
 *   a des points d'avant 2012 ;
 * - prélèvements sociaux sur une pension de 2026 — CSG, CRDS, Casa, et les revenus au-delà desquels chaque taux
 *   s'applique : service-public.gouv.fr, fiche F2971, et juris-cnracl.retraites.fr, « CSG/CRDS/CASA – Taux et seuils
 *   sur les pensions dues en 2026 », d'après la circulaire Cnav 2025-35 du 23/12/2025 ;
 * - cotisation d'assurance maladie de 1 % sur la complémentaire : info-retraite.fr et ircantec.retraites.fr. Qu'elle
 *   ne soit pas due par qui est au taux réduit ou exonéré de CSG n'a pas été lu mot pour mot dans un texte de 2026 —
 *   la page de l'Urssaf n'a pas répondu — : c'est ce que dit un ancien barème de l'Agirc-Arrco, et ce qui est retenu.
 */

/** Une naissance, au mois près : c'est ce qui fixe l'âge légal, la durée requise et le jour d'un départ. */
export type Birth = { year: number; month: number };

/** Ce que la loi fixe pour qui est né à partir de `from` (AAAA-MM) : l'âge légal, en mois, et la durée requise, en trimestres. */
export type Generation = { from: string; legal: number; required: number };

/** Le taux de CSG d'un foyer, qui fixe ses prélèvements sur une pension : normal, médian, réduit, ou exonéré. */
export const LEVIES = ["normal", "median", "reduit", "exonere"] as const;
export type Levy = (typeof LEVIES)[number];

/** Le nom d'un taux, à dire dans la langue du membre. */
export const LEVY_LABELS: Record<Levy, string> = { normal: tk("Taux normal"), median: tk("Taux médian"), reduit: tk("Taux réduit"), exonere: tk("Exonéré de CSG") };

export type PensionScales = {
  /** L'année des barèmes : les montants s'entendent en euros de cette année. */
  year: number;
  generations: readonly Generation[];
  /** Âge du taux plein sans condition de durée, en années. */
  fullAge: number;
  /** Taux plein de la retraite de base. */
  rate: number;
  /** Ce que chaque trimestre manquant retire au taux, et le nombre de trimestres au-delà duquel plus rien n'est retiré. */
  cutPerQuarter: number;
  maxCutQuarters: number;
  /** Ce que chaque trimestre de surcote ajoute à la retraite de base. */
  bonusPerQuarter: number;
  /** Ce que chaque trimestre passé après l'âge du taux plein ajoute à une durée d'assurance incomplète. */
  lateGainPerQuarter: number;
  /** Le nombre de meilleures années du salaire annuel moyen ; pour un parent qui a des trimestres pour enfants : un enfant, puis deux ou plus. */
  bestYears: number;
  bestYearsParent: readonly [number, number];
  /** Plafond annuel de la Sécurité sociale, par année ; un revenu n'est plafonné qu'à partir de `cappedSince`. */
  ceilings: Readonly<Record<number, number>>;
  cappedSince: number;
  /** Coefficient qui ramène le salaire d'une année à sa valeur d'aujourd'hui. */
  revaluations: Readonly<Record<number, number>>;
  /** Le revenu annuel qui valide un trimestre. */
  quarterIncome: number;
  /** La complémentaire : valeur de service et d'achat du point, taux de calcul des points sous le plafond puis au-delà, jusqu'à `span` plafonds. */
  points: { value: number; cost: number; rate1: number; rate2: number; span: number };
  /**
   * Les enfants : les trimestres qu'un enfant vaut au plus ; et, à partir de `bonusFrom` enfants, ce qui s'ajoute à la
   * retraite de base et à la complémentaire — celle-ci dans la limite de `complementaryCap` par an.
   */
  children: { quartersEach: number; bonusFrom: number; bonus: number; complementaryBonus: number; complementaryCap: number };
  /**
   * Les prélèvements sociaux, selon le taux de CSG du foyer : `all` sur toute pension (CSG, CRDS, Casa), `complementary`
   * en plus sur la complémentaire (assurance maladie).
   */
  levies: Readonly<Record<Levy, { all: number; complementary: number }>>;
  /** Le revenu fiscal de référence au-delà duquel un taux s'applique : pour une part, et ce qu'y ajoute chaque demi-part. */
  levyFrom: Readonly<Record<Exclude<Levy, "exonere">, { one: number; half: number }>>;
};

export const PENSION_SCALES: PensionScales = {
  year: 2026,
  generations: [
    { from: "1958-01", legal: 62 * 12, required: 167 },
    { from: "1961-01", legal: 62 * 12, required: 168 },
    { from: "1961-09", legal: 62 * 12 + 3, required: 169 },
    { from: "1962-01", legal: 62 * 12 + 6, required: 169 },
    { from: "1963-01", legal: 62 * 12 + 9, required: 170 },
    { from: "1965-04", legal: 63 * 12, required: 171 },
    { from: "1966-01", legal: 63 * 12 + 3, required: 172 },
    { from: "1967-01", legal: 63 * 12 + 6, required: 172 },
    { from: "1968-01", legal: 63 * 12 + 9, required: 172 },
    { from: "1969-01", legal: 64 * 12, required: 172 },
  ],
  fullAge: 67,
  rate: 0.5,
  cutPerQuarter: 0.00625,
  maxCutQuarters: 20,
  bonusPerQuarter: 0.0125,
  lateGainPerQuarter: 0.025,
  bestYears: 25,
  bestYearsParent: [24, 23],
  cappedSince: 2005,
  // prettier-ignore
  ceilings: {
    2005: 30192, 2006: 31068, 2007: 32184, 2008: 33276, 2009: 34308, 2010: 34620, 2011: 35352, 2012: 36372,
    2013: 37032, 2014: 37548, 2015: 38040, 2016: 38616, 2017: 39228, 2018: 39732, 2019: 40524, 2020: 41136,
    2021: 41136, 2022: 41136, 2023: 43992, 2024: 46368, 2025: 47100, 2026: 48060,
  },
  // prettier-ignore
  revaluations: {
    1960: 27.287, 1961: 23.726, 1962: 20.453, 1963: 18.255, 1964: 16.442, 1965: 15.381, 1966: 14.534, 1967: 13.759,
    1968: 12.683, 1969: 10.995, 1970: 9.988, 1971: 8.958, 1972: 8.073, 1973: 7.459, 1974: 6.576, 1975: 5.535,
    1976: 4.702, 1977: 4.056, 1978: 3.647, 1979: 3.325, 1980: 2.924, 1981: 2.58, 1982: 2.304, 1983: 2.173,
    1984: 2.06, 1985: 1.974, 1986: 1.93, 1987: 1.858, 1988: 1.816, 1989: 1.751, 1990: 1.704, 1991: 1.677,
    1992: 1.623, 1993: 1.623, 1994: 1.595, 1995: 1.577, 1996: 1.538, 1997: 1.522, 1998: 1.505, 1999: 1.487,
    2000: 1.48, 2001: 1.449, 2002: 1.418, 2003: 1.395, 2004: 1.374, 2005: 1.348, 2006: 1.324, 2007: 1.302,
    2008: 1.29, 2009: 1.279, 2010: 1.267, 2011: 1.256, 2012: 1.231, 2013: 1.205, 2014: 1.191, 2015: 1.191,
    2016: 1.19, 2017: 1.19, 2018: 1.181, 2019: 1.164, 2020: 1.153, 2021: 1.149, 2022: 1.137, 2023: 1.085,
    2024: 1.031, 2025: 1.009,
  },
  quarterIncome: 1803,
  points: { value: 1.4587, cost: 20.1877, rate1: 0.062, rate2: 0.17, span: 8 },
  children: { quartersEach: 8, bonusFrom: 3, bonus: 0.1, complementaryBonus: 0.1, complementaryCap: 2400.55 },
  // CSG 8,3 %, 6,6 % ou 3,8 % ; CRDS 0,5 % ; Casa 0,3 % aux taux normal et médian.
  levies: {
    normal: { all: 0.091, complementary: 0.01 },
    median: { all: 0.074, complementary: 0.01 },
    reduit: { all: 0.043, complementary: 0 },
    exonere: { all: 0, complementary: 0 },
  },
  levyFrom: { reduit: { one: 13048, half: 3484 }, median: { one: 17057, half: 4555 }, normal: { one: 26472, half: 7066 } },
};

/** Le dernier âge de départ que Pécule estime. */
export const LAST_AGE = 70;

const round2 = (v: number) => Math.round(v * 100) / 100;
/** L'entier supérieur, sans se laisser tromper par un reste de virgule flottante (125 × 1,2 = 150, pas 151). */
const up = (v: number) => Math.ceil(Math.round(v * 1e6) / 1e6);
const down = (v: number) => Math.floor(Math.round(v * 1e6) / 1e6);
const ageMonths = (age: number) => Math.round(age * 12);
/** Le rang d'un mois dans le temps : douze par année. */
const monthIndex = (year: number, month: number) => year * 12 + (month - 1);

/** Une naissance écrite « AAAA-MM », ou null si elle ne se lit pas ainsi. */
export function birthOf(text: string | null | undefined): Birth | null {
  const m = /^(\d{4})-(\d{2})/.exec(text ?? "");
  if (!m) return null;
  const birth = { year: Number(m[1]), month: Number(m[2]) };
  return birth.month >= 1 && birth.month <= 12 ? birth : null;
}
export const birthText = (b: Birth) => `${b.year}-${String(b.month).padStart(2, "0")}`;

/** Ce que la loi fixe pour cette naissance ; null si elle précède la première génération des barèmes. */
export function generationOf(birth: Birth, scales: PensionScales = PENSION_SCALES): Generation | null {
  const key = birthText(birth);
  return [...scales.generations].reverse().find((g) => g.from <= key) ?? null;
}

/**
 * Le mois où commence une pension prise à cet âge : le premier du mois qui suit l'anniversaire — c'est ainsi qu'une
 * caisse fixe un départ. Rendu par son rang (`monthIndex`).
 */
const startOf = (birth: Birth, months: number) => monthIndex(birth.year, birth.month) + months + 1;

/**
 * La naissance que disent les faits de la situation, quand ils portent l'âge légal et le jour du départ au plus tôt :
 * ce jour est le premier du mois qui suit l'anniversaire de l'âge légal.
 */
export function birthFromFacts(facts: readonly FactLine[]): Birth | null {
  const { known } = situationOf(facts);
  if (known.legalAge == null || !known.earliest) return null;
  const day = birthOf(known.earliest);
  if (!day) return null;
  const index = monthIndex(day.year, day.month) - 1 - ageMonths(known.legalAge);
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/* ---------- Ce que le membre a déjà : sa carrière, ses trimestres, ses points ---------- */

type CareerRow = { period: string; start_year?: number | null; end_year?: number | null; income?: number | string | null; quarters?: number | string | null; points?: number | string | null };
export type CareerYear = { year: number; income: number; quarters: number; points: number };

/**
 * La carrière, année par année. Une période de plusieurs années porte un revenu annuel, et le total de ses trimestres
 * et de ses points : ils sont répartis sur ses années. Deux périodes de la même année s'additionnent.
 */
export function careerByYear(career: readonly CareerRow[]): CareerYear[] {
  const years = new Map<number, CareerYear>();
  for (const c of career) {
    const span = careerYears(c);
    if (!span) continue;
    const count = span.end - span.start + 1;
    for (let year = span.start; year <= span.end; year++) {
      const line = years.get(year) ?? { year, income: 0, quarters: 0, points: 0 };
      line.income += Number(c.income ?? 0) || 0;
      line.quarters += (Number(c.quarters ?? 0) || 0) / count;
      line.points += (Number(c.points ?? 0) || 0) / count;
      years.set(year, line);
    }
  }
  return [...years.values()].sort((a, b) => a.year - b.year);
}

/** Un nombre écrit comme sur un relevé : « 1 962,26 », « 1962.26 ». */
function writtenNumber(text: string): number | null {
  const m = /\d[\d\s  ]*(?:[.,]\d+)?/.exec(text);
  if (!m) return null;
  const v = Number(m[0].replace(/[\s  ]/g, "").replace(",", "."));
  return Number.isFinite(v) ? v : null;
}

/**
 * Le total des points Agirc-Arrco, si un fait de la situation le dit (« Points Agirc-Arrco acquis ») — ni la valeur
 * du point, ni les points d'un autre régime.
 */
const pointsFact = (facts: readonly FactLine[]) => facts.find((x) => /points?/i.test(x.label) && /agirc|arrco/i.test(x.label) && !/valeur/i.test(x.label));
export function pointsFromFacts(facts: readonly FactLine[]): number | null {
  const f = pointsFact(facts);
  return f ? writtenNumber(f.value) : null;
}

/** Les points qu'un salaire d'une année donne : sous le plafond, puis au-delà, jusqu'à `span` plafonds. */
function pointsOf(income: number, ceiling: number, scales: PensionScales): number {
  const { rate1, rate2, span, cost } = scales.points;
  return (rate1 * Math.min(income, ceiling) + rate2 * Math.max(0, Math.min(income, span * ceiling) - ceiling)) / cost;
}

/** L'année à la fin de laquelle compte un relevé de ce jour : la sienne s'il est du 31 décembre, celle d'avant sinon. */
const countedOn = (day: string | null): number | null => (day ? (day.slice(5, 10) === "12-31" ? Number(day.slice(0, 4)) : Number(day.slice(0, 4)) - 1) : null);

export type PensionCase = {
  birth: Birth;
  years: CareerYear[];
  /** Trimestres et points acquis à la fin de l'année `through`. */
  quarters: number;
  points: number;
  through: number;
  /** L'année à la fin de laquelle les points sont comptés, quand un relevé les donne plus loin que `through`. */
  pointsThrough?: number;
};

/**
 * Ce d'où part une estimation. Les trimestres sont ceux que dit le relevé, complétés par les années de carrière
 * qui le suivent — un relevé daté en cours d'année compte jusqu'à la fin de l'année d'avant — ; sans relevé, ceux de
 * la carrière. Les points sont ceux qu'on donne ; à défaut ceux d'un fait de la situation, complétés de même : le
 * fait vaut pour son jour — à défaut celui du relevé —, et les années de carrière qui le suivent y ajoutent leurs
 * points, ou ceux que leur salaire donne aux barèmes d'aujourd'hui si elles n'en portent pas (un peu moins qu'en vrai :
 * le point s'achetait moins cher) ; à défaut ceux de la carrière. Un relevé de points vieux de trois ans ne fait plus
 * perdre trois années de points.
 */
export function pensionCase(d: { career: readonly CareerRow[]; facts: readonly FactLine[] }, birth: Birth, o: { points?: number | null; scales?: PensionScales } = {}): PensionCase {
  const scales = o.scales ?? PENSION_SCALES;
  const years = careerByYear(d.career);
  const lastYear = years.filter((y) => y.income > 0 || y.quarters > 0).at(-1)?.year ?? null;
  const { known, on } = situationOf(d.facts);
  let quarters = years.reduce((sum, y) => sum + y.quarters, 0);
  let through = lastYear ?? scales.year - 1;
  if (known.quarters != null) {
    const counted = countedOn(on) ?? lastYear ?? scales.year - 1;
    quarters = known.quarters + years.filter((y) => y.year > counted).reduce((sum, y) => sum + y.quarters, 0);
    through = Math.max(counted, lastYear ?? counted);
  }
  const fact = o.points == null ? pointsFact(d.facts) : undefined;
  const said = fact ? writtenNumber(fact.value) : null;
  let points = o.points ?? years.reduce((sum, y) => sum + y.points, 0);
  let pointsThrough = through;
  if (fact && said != null) {
    const counted = countedOn(factDay(fact) ?? on) ?? through;
    const since = years.filter((y) => y.year > counted && y.year <= through);
    points = said + since.reduce((sum, y) => sum + (y.points > 0 ? y.points : pointsOf(y.income, scales.ceilings[y.year] ?? scales.ceilings[scales.year], scales)), 0);
    pointsThrough = Math.max(counted, through);
  }
  return { birth, years, quarters: Math.round(quarters), points: round2(points), through, ...(pointsThrough > through ? { pointsThrough } : {}) };
}

/* ---------- Les hypothèses, et le calcul ---------- */

export type PensionPlan = {
  /** Salaire brut annuel à venir, en euros d'aujourd'hui. */
  salary: number;
  /** Son évolution par an, au-delà des prix (0,01 pour 1 %). */
  growth: number;
  /** L'évolution du plafond de la Sécurité sociale par an, au-delà des prix. */
  ceilingGrowth: number;
  /** L'âge où l'on cesse de travailler, s'il précède le départ ; null : jusqu'au départ. */
  stopAge: number | null;
  /** Les enfants nés ou élevés, et les trimestres qu'ils valent au membre — ceux que son relevé ne compte pas déjà. */
  children?: number;
  childQuarters?: number;
  /**
   * D'autres régimes, que Pécule ne calcule pas. `otherQuarters` : parmi les trimestres acquis, ceux qui en viennent —
   * un relevé compte les trimestres tous régimes confondus ; ils comptent pour le taux, pas dans la durée du régime
   * général. `otherPensions` : leur pension brute par mois, telle qu'on la donne.
   */
  otherQuarters?: number;
  otherPensions?: number;
  /** Le taux de CSG du foyer ; sans lui, le taux normal. */
  levy?: Levy;
};

export type Adjustment = { kind: "decote" | "surcote" | "plein"; quarters: number };

export type PensionLine = {
  age: number;
  /** Durée d'assurance retenue au départ, tous régimes — majorée passé l'âge du taux plein —, et durée requise, en trimestres. */
  quarters: number;
  required: number;
  /** Salaire annuel moyen, taux de la retraite de base. */
  average: number;
  rate: number;
  /** Par mois, bruts : la retraite de base, la complémentaire, la pension d'autres régimes, leur somme. */
  base: number;
  complementary: number;
  other: number;
  gross: number;
  /** Par mois, après les prélèvements sociaux, avant l'impôt sur le revenu. */
  net: number;
  points: number;
  adjustment: Adjustment;
};

/** Le plafond d'une année : celui des barèmes, puis celui de leur dernière année porté par l'hypothèse. */
function ceilingOf(year: number, plan: PensionPlan, scales: PensionScales): number {
  const last = scales.ceilings[scales.year];
  return year > scales.year ? last * (1 + plan.ceilingGrowth) ** (year - scales.year) : (scales.ceilings[year] ?? last);
}

/** Les trimestres pour enfants qu'on peut compter au plus. */
export const maxChildQuarters = (children: number, scales: PensionScales = PENSION_SCALES): number => Math.max(0, Math.floor(children)) * scales.children.quartersEach;

const whole = (v: number | undefined) => (v != null && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

/** Ce que le membre ajoute au calcul, ramené à ce qui se compte : rien de négatif, pas plus de trimestres que ses enfants n'en valent. */
function refinements(plan: PensionPlan, scales: PensionScales) {
  const children = whole(plan.children);
  return {
    children,
    childQuarters: Math.min(whole(plan.childQuarters), maxChildQuarters(children, scales)),
    otherQuarters: whole(plan.otherQuarters),
    otherPensions: plan.otherPensions != null && Number.isFinite(plan.otherPensions) && plan.otherPensions > 0 ? plan.otherPensions : 0,
    levy: scales.levies[plan.levy ?? "normal"] ?? scales.levies.normal,
  };
}

/** Le coefficient de la complémentaire pour qui part avec des trimestres manquants. */
export function anticipation(missing: number): number {
  if (missing <= 0) return 1;
  return missing <= 12 ? 1 - 0.01 * missing : 0.88 - 0.0125 * (Math.min(missing, 20) - 12);
}

/**
 * Les années à venir, jusqu'au départ : ce qu'elles ajoutent de trimestres et de points, ce qu'elles donnent au
 * salaire annuel moyen (l'année du départ n'y compte pas), et les trimestres travaillés après l'âge légal.
 */
function ahead(c: PensionCase, plan: PensionPlan, start: number, legalStart: number, scales: PensionScales) {
  const from = (c.through + 1) * 12;
  const stop = plan.stopAge != null ? Math.min(start, startOf(c.birth, ageMonths(plan.stopAge))) : start;
  const lastYear = Math.floor(start / 12);
  let quarters = 0;
  let points = 0;
  let afterLegal = 0;
  const wages: number[] = [];
  for (let year = c.through + 1; year <= lastYear; year++) {
    const open = year * 12;
    const worked = Math.min(open + 12, stop) - Math.max(open, from);
    if (worked <= 0) continue;
    const income = (plan.salary * (1 + plan.growth) ** Math.max(0, year - scales.year) * worked) / 12;
    const ceiling = (ceilingOf(year, plan, scales) * worked) / 12;
    // Une année vaut quatre trimestres au plus ; celle du départ, les trimestres civils écoulés avant lui.
    const most = year === lastYear ? down((start - open) / 3) : 4;
    const got = Math.min(most, down(income / scales.quarterIncome));
    quarters += got;
    afterLegal += Math.max(0, Math.min(got, down((Math.min(open + 12, stop) - Math.max(open, from, legalStart)) / 3)));
    // Une année que le relevé des points compte déjà n'en donne pas une seconde fois.
    if (year > (c.pointsThrough ?? c.through)) points += pointsOf(income, ceiling, scales);
    if (year < lastYear) wages.push(Math.min(income, ceiling));
  }
  return { quarters, points, afterLegal, wages };
}

/**
 * La pension à cet âge de départ. Null quand Pécule ne sait pas l'estimer : une naissance d'avant ses barèmes, un
 * départ avant l'âge légal, ou un départ déjà passé.
 */
export function pensionAt(c: PensionCase, plan: PensionPlan, age: number, scales: PensionScales = PENSION_SCALES): PensionLine | null {
  const generation = generationOf(c.birth, scales);
  const months = ageMonths(age);
  if (!generation || months < generation.legal) return null;
  const start = startOf(c.birth, months);
  const departure = Math.floor(start / 12);
  if (departure <= c.through) return null;
  const legalStart = startOf(c.birth, generation.legal);
  const future = ahead(c, plan, start, legalStart, scales);
  const more = refinements(plan, scales);

  // Le salaire annuel moyen : les meilleures années, plafonnées puis revalorisées ; les années à venir sont déjà en
  // euros d'aujourd'hui. Un parent qui a des trimestres pour enfants en compte une ou deux de moins.
  const past = c.years
    .filter((y) => y.year <= c.through && y.year < departure && y.income > 0)
    .map((y) => (y.year >= scales.cappedSince ? Math.min(y.income, ceilingOf(y.year, plan, scales)) : y.income) * (scales.revaluations[y.year] ?? 1));
  const kept = more.childQuarters > 0 ? scales.bestYearsParent[more.children > 1 ? 1 : 0] : scales.bestYears;
  const best = [...past, ...future.wages].sort((a, b) => b - a).slice(0, kept);
  const average = best.length ? best.reduce((sum, v) => sum + v, 0) / best.length : 0;

  const { required } = generation;
  // La durée tous régimes — celle du relevé, les trimestres pour enfants et ceux à venir — fixe le taux ; la retraite
  // de base ne se rapporte qu'à la durée au régime général : la même, sans les trimestres acquis dans d'autres régimes.
  const all = c.quarters + more.childQuarters + future.quarters;
  const quarters = all - Math.min(more.otherQuarters, c.quarters);
  const fullMonths = scales.fullAge * 12;
  // Les trimestres qui manquent : à la durée requise, ou à l'âge du taux plein — le plus petit des deux compte.
  const missing = Math.max(0, Math.min(required - all, up((fullMonths - months) / 3), scales.maxCutQuarters));
  // Passé l'âge du taux plein, une durée incomplète est majorée pour chaque trimestre écoulé depuis.
  const late = months > fullMonths && all < required ? down((months - fullMonths) / 3) : 0;
  const counted = late ? Math.min(required, up(quarters * (1 + scales.lateGainPerQuarter * late))) : quarters;
  // La surcote : les trimestres travaillés après l'âge légal, au-delà de la durée requise.
  const pastAfterLegal = c.years.filter((y) => y.year <= c.through).reduce((sum, y) => sum + Math.max(0, Math.min(y.quarters, down((y.year * 12 + 12 - Math.max(y.year * 12, legalStart)) / 3))), 0);
  const bonus = Math.max(0, Math.min(all - required, down(pastAfterLegal) + future.afterLegal));

  const rate = scales.rate - scales.cutPerQuarter * missing;
  const most = scales.rate * ceilingOf(departure, plan, scales);
  // À partir de trois enfants, la retraite de base gagne 10 %, surcote comprise et au-delà de son maximum ; la
  // complémentaire aussi, dans la limite d'un plafond annuel.
  const parent = more.children >= scales.children.bonusFrom;
  const base = round2((Math.min(average * rate * Math.min(1, counted / required), most) * (1 + scales.bonusPerQuarter * bonus) * (parent ? 1 + scales.children.bonus : 1)) / 12);
  const points = c.points + future.points;
  const own = points * scales.points.value * anticipation(missing);
  const complementary = round2((own + (parent ? Math.min(own * scales.children.complementaryBonus, scales.children.complementaryCap) : 0)) / 12);
  // La pension d'autres régimes est celle que le membre donne : la même à chaque âge, sans majoration.
  const other = round2(more.otherPensions);
  const { levy } = more;
  return {
    age,
    quarters: all + counted - quarters,
    required,
    average: round2(average),
    rate,
    base,
    complementary,
    other,
    gross: round2(base + complementary + other),
    net: round2((base + other) * (1 - levy.all) + complementary * (1 - levy.all - levy.complementary)),
    points: round2(points),
    adjustment: missing > 0 ? { kind: "decote", quarters: missing } : bonus > 0 ? { kind: "surcote", quarters: bonus } : { kind: "plein", quarters: 0 },
  };
}

/** Les âges de départ que Pécule estime : l'âge légal, puis chaque anniversaire jusqu'à `LAST_AGE`. */
export function pensionAges(birth: Birth, scales: PensionScales = PENSION_SCALES): number[] {
  const generation = generationOf(birth, scales);
  if (!generation) return [];
  const legal = generation.legal / 12;
  const ages = [Math.round(legal * 100) / 100];
  for (let age = Math.floor(legal) + 1; age <= LAST_AGE; age++) ages.push(age);
  return ages;
}

/** La pension à chaque âge de départ ; vide quand Pécule ne sait pas l'estimer. */
export function pensionLines(c: PensionCase, plan: PensionPlan, scales: PensionScales = PENSION_SCALES): PensionLine[] {
  return pensionAges(c.birth, scales)
    .map((age) => pensionAt(c, plan, age, scales))
    .filter((l): l is PensionLine => !!l);
}

/** Le salaire dont part une estimation : celui de la dernière année de carrière qui en porte un. */
export const lastSalary = (c: Pick<PensionCase, "years">): number | null => c.years.filter((y) => y.income > 0).at(-1)?.income ?? null;

/* ---------- Ce qu'une estimation garde avec ses lignes ---------- */

/**
 * Les hypothèses d'un scénario estimé par Pécule, gardées avec chacune de ses lignes : c'est à elles qu'on reconnaît
 * une estimation de Pécule, et c'est d'elles que repart « Recalculer ». Les taux y sont en pour cent.
 */
export type Estimate = {
  /** Naissance, AAAA-MM. */
  birth: string;
  salary: number;
  growth: number;
  ceilingGrowth: number;
  stopAge: number | null;
  /** Points de la complémentaire retenus au départ du calcul ; null : ceux de la situation ou de la carrière. */
  points: number | null;
  /** Les enfants, et les trimestres qu'ils valent au membre ; 0 : ils ne comptent pas. */
  children: number;
  childQuarters: number;
  /** D'autres régimes : ceux des trimestres acquis qui en viennent, et leur pension brute par mois ; 0 : il n'y en a pas. */
  otherQuarters: number;
  otherPensions: number;
  /** Le taux de CSG du foyer, pour le net. */
  levy: Levy;
  /** L'année des barèmes du calcul. */
  scales: number;
};

/** Ce qu'une estimation porte quand le membre n'a rien affiné : ni enfant, ni autre régime, le taux normal de prélèvements. */
export const PLAIN_ESTIMATE = { children: 0, childQuarters: 0, otherQuarters: 0, otherPensions: 0, levy: "normal" } as const satisfies Partial<Estimate>;

/** Les hypothèses par défaut : le salaire et le plafond montent de 1 % par an de plus que les prix. */
export const DEFAULT_GROWTH = 1;

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Les hypothèses gardées avec une ligne, relues ; null si la ligne n'est pas une estimation de Pécule. */
export function estimateOf(text: string | null | undefined): Estimate | null {
  if (!text) return null;
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return null;
  }
  if (!v || typeof v !== "object") return null;
  const e = v as Partial<Estimate>;
  if (!birthOf(e.birth) || !finite(e.salary) || !finite(e.growth) || !finite(e.ceilingGrowth) || !finite(e.scales)) return null;
  // Une estimation d'avant ces hypothèses ne les porte pas : elle se relit sans enfant ni autre régime, au taux normal.
  const some = (x: unknown) => (finite(x) && x > 0 ? x : 0);
  return {
    birth: e.birth!,
    salary: e.salary,
    growth: e.growth,
    ceilingGrowth: e.ceilingGrowth,
    stopAge: finite(e.stopAge) ? e.stopAge : null,
    points: finite(e.points) ? e.points : null,
    children: Math.floor(some(e.children)),
    childQuarters: Math.floor(some(e.childQuarters)),
    otherQuarters: Math.floor(some(e.otherQuarters)),
    otherPensions: some(e.otherPensions),
    levy: LEVIES.includes(e.levy as Levy) ? (e.levy as Levy) : "normal",
    scales: e.scales,
  };
}

/** Les hypothèses d'un scénario : celles de sa ligne estimée la plus récente. */
export function scenarioEstimate(rows: readonly { estimate?: string | null; simulated_on?: string | null }[]): Estimate | null {
  const sorted = [...rows].filter((r) => !!r.estimate).sort((a, b) => String(b.simulated_on ?? "").localeCompare(String(a.simulated_on ?? "")));
  for (const r of sorted) {
    const e = estimateOf(r.estimate);
    if (e) return e;
  }
  return null;
}

export const planOf = (e: Estimate): PensionPlan => ({
  salary: e.salary,
  growth: e.growth / 100,
  ceilingGrowth: e.ceilingGrowth / 100,
  stopAge: e.stopAge,
  children: e.children,
  childQuarters: e.childQuarters,
  otherQuarters: e.otherQuarters,
  otherPensions: e.otherPensions,
  levy: e.levy,
});

/** Les lignes d'une estimation, d'après ce que le membre a enregistré et ses hypothèses. */
export function estimateLines(d: { career: readonly CareerRow[]; facts: readonly FactLine[] }, e: Estimate, scales: PensionScales = PENSION_SCALES): PensionLine[] {
  const birth = birthOf(e.birth);
  return birth ? pensionLines(pensionCase(d, birth, { points: e.points, scales }), planOf(e), scales) : [];
}

/**
 * Vrai quand les lignes qu'un scénario garde de son estimation ne sont plus celles que le calcul donnerait : la
 * carrière ou la situation du membre ont changé depuis, ou les barèmes ont été mis à jour — ou le calcul lui-même : une
 * ligne estimée avant que Pécule ne donne le net n'en porte pas. C'est ce qui invite à « Recalculer ». Une ligne que
 * le membre a corrigée à la main n'est plus une estimation, et n'y compte pas.
 */
export function estimateStale(
  rows: readonly { estimate?: string | null; simulated_on?: string | null; age?: number | string | null; gross_monthly?: number | string | null; net_monthly?: number | string | null }[],
  d: { career: readonly CareerRow[]; facts: readonly FactLine[] },
  scales: PensionScales = PENSION_SCALES,
): boolean {
  const e = scenarioEstimate(rows);
  if (!e) return false;
  const lines = estimateLines(d, e, scales);
  const kept = rows.filter((r) => !!r.estimate && r.age != null);
  return kept.some((r) => {
    const now = lines.find((l) => Math.abs(l.age - Number(r.age)) < 0.05);
    return !now || Math.abs(now.gross - Number(r.gross_monthly ?? 0)) >= 0.01 || r.net_monthly == null || Math.abs(now.net - Number(r.net_monthly)) >= 0.01;
  });
}

/* ---------- La décote ou la surcote d'une ligne, telle qu'elle est gardée ---------- */

/**
 * La décote ou la surcote d'une ligne estimée, écrite en français comme une donnée — ce qu'un document écrirait — ;
 * l'écran la redit dans la langue du membre quand elle a cette forme (`adjustmentOf`).
 */
export function adjustmentText(a: Adjustment): string {
  if (a.kind === "decote") return `Décote : ${a.quarters} trimestre${a.quarters > 1 ? "s" : ""} manquant${a.quarters > 1 ? "s" : ""}`;
  if (a.kind === "surcote") return `Surcote : ${a.quarters} trimestre${a.quarters > 1 ? "s" : ""}`;
  return "Taux plein";
}

export function adjustmentOf(text: string | null | undefined): Adjustment | null {
  const v = (text ?? "").replace(/\s+/g, " ").trim();
  if (v === "Taux plein") return { kind: "plein", quarters: 0 };
  const cut = /^Décote : (\d{1,2}) trimestres? manquants?$/.exec(v);
  if (cut) return { kind: "decote", quarters: Number(cut[1]) };
  const bonus = /^Surcote : (\d{1,3}) trimestres?$/.exec(v);
  return bonus ? { kind: "surcote", quarters: Number(bonus[1]) } : null;
}
