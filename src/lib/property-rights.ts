import { locale, t, tk, tn } from "./i18n.ts";
import { percentOfShare, shareFromPercent } from "./properties.ts";

/*
 * Le droit détenu sur un bien : la pleine propriété, ou l'un des deux droits d'un bien démembré — la nue-propriété
 * (le bien sans son usage ni ses loyers, jusqu'à la fin de l'usufruit) ou l'usufruit (l'usage et les loyers, sans le
 * bien). Le patrimoine ne compte pas un droit démembré pour la valeur du bien : il compte ce que vaut ce droit, une
 * part de la pleine propriété — celle que donne le barème fiscal français, ou celle que le membre fixe lui-même.
 *
 * Le barème est celui de l'article 669 du code général des impôts, relevé le 18/12/2026 : son I (l'usufruit viager,
 * d'après l'âge de l'usufruitier) sur service-public.gouv.fr et au BOFiP (BOI-ENR-DMTG-10-40-10-50, § 30), son II
 * (l'usufruit à durée fixe) au BOFiP (même page, § 70 : 23 % de la pleine propriété par période de dix ans, sans
 * égard à l'âge, et jamais plus que l'usufruit viager). « Sans fraction », que le texte ne définit pas, est lu ici
 * comme le lisent les notaires : une période entamée compte pour une période entière. C'est un barème fiscal, pas un
 * prix de marché, et il est propre à la France : ailleurs, le membre donne lui-même ce que vaut son droit.
 */

export const RIGHTS = ["pleine", "nue", "usufruit"] as const;
export type Right = (typeof RIGHTS)[number];

/** Leur nom, à traduire au moment de l'afficher (`t(…)`). */
export const RIGHT_LABELS: Record<Right, string> = { pleine: tk("Pleine propriété"), nue: tk("Nue-propriété"), usufruit: tk("Usufruit") };

/** Le droit écrit en base, ramené à l'un des trois : ce qui n'en est pas un est la pleine propriété. */
export const rightOf = (kind: string | null | undefined): Right => ((RIGHTS as readonly string[]).includes(kind ?? "") ? (kind as Right) : "pleine");

/**
 * Article 669, I : ce que vaut l'usufruit viager, en part de la pleine propriété, tant que l'usufruitier a moins de
 * l'âge dit (« moins de 21 ans révolus : 90 % ») ; la nue-propriété vaut le reste.
 */
export const USUFRUCT_SCALE: readonly (readonly [under: number, usufruct: number])[] = [
  [21, 0.9],
  [31, 0.8],
  [41, 0.7],
  [51, 0.6],
  [61, 0.5],
  [71, 0.4],
  [81, 0.3],
  [91, 0.2],
];
/** À partir de 91 ans révolus. */
const USUFRUCT_OLDEST = 0.1;
/** Article 669, II : la part de la pleine propriété que vaut chaque période de dix ans d'un usufruit à durée fixe. */
export const TERM_RATE = 0.23;
const TERM_MONTHS = 120;
/** Un usufruit ne vaut jamais plus que l'usufruit viager le plus long : le plafond d'un usufruit à durée fixe dont on ne sait pas l'usufruitier. */
const USUFRUCT_MOST = USUFRUCT_SCALE[0]![1];

const ymd = (day: string | null | undefined): readonly [number, number, number] | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(day ?? "");
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? [y, mo, d] : null;
};
const rounded = (v: number) => Math.round(v * 10000) / 10000;

/** L'âge révolu, au jour dit, de qui est né à la date dite ; null devant une date qui n'en est pas une, ou une naissance à venir. */
export function ageOn(birth: string | null | undefined, day: string): number | null {
  const b = ymd(birth);
  const d = ymd(day);
  if (!b || !d) return null;
  const age = d[0] - b[0] - (d[1] < b[1] || (d[1] === b[1] && d[2] < b[2]) ? 1 : 0);
  return age >= 0 ? age : null;
}

/** Ce que vaut l'usufruit viager d'un usufruitier de cet âge, en part de la pleine propriété. */
export const lifeUsufruct = (age: number): number => USUFRUCT_SCALE.find(([under]) => age < under)?.[1] ?? USUFRUCT_OLDEST;

/** Le nombre de périodes de dix ans, la dernière comptée dès qu'elle est entamée, entre le jour dit et la fin de l'usufruit ; 0 quand il est éteint. */
export function termPeriods(end: string | null | undefined, day: string): number {
  const e = ymd(end);
  const d = ymd(day);
  if (!e || !d) return 0;
  const months = (e[0] - d[0]) * 12 + (e[1] - d[1]) + (e[2] > d[2] ? 1 : 0);
  return months <= 0 ? 0 : Math.ceil(months / TERM_MONTHS);
}

/** Ce que vaut un usufruit à durée fixe qui a encore ce nombre de périodes devant lui. */
export const termUsufruct = (periods: number): number => rounded(Math.min(TERM_RATE * Math.max(0, periods), USUFRUCT_MOST));

/** Ce que le membre a dit de son droit : sa nature, puis de quoi le chiffrer — une part fixée à la main, la naissance de l'usufruitier, la fin de l'usufruit. */
export type RightTerms = { kind: string | null | undefined; manual?: number | null; birth?: string | null; end?: string | null };

/**
 * D'où vient la part comptée : la pleine propriété, la part fixée à la main, le barème viager, le barème d'un
 * usufruit à durée fixe, un usufruit arrivé à sa fin (« eteint » : la nue-propriété est devenue le bien entier,
 * l'usufruit ne vaut plus rien), ou rien pour chiffrer (« inconnu » : le bien est compté en entier, faute de mieux).
 */
export type RightBasis = "pleine" | "main" | "viager" | "duree" | "eteint" | "inconnu";
export type RightValue = { kind: Right; rate: number; basis: RightBasis; age: number | null; periods: number | null };

/**
 * Ce que vaut le droit au jour dit, en part de la pleine propriété (`rate`), et d'où vient ce chiffre. La part fixée
 * à la main l'emporte ; sinon la fin de l'usufruit, s'il en a une — plafonnée à l'usufruit viager quand la naissance
 * de l'usufruitier est connue aussi —, sinon l'âge de l'usufruitier. La règle ne demande pas le pays : c'est la
 * saisie qui ne propose le barème qu'en France (`rightProblem`).
 */
export function rightValue(r: RightTerms, day: string): RightValue {
  const kind = rightOf(r.kind);
  const none = { age: null, periods: null };
  if (kind === "pleine") return { kind, rate: 1, basis: "pleine", ...none };
  if (r.manual != null && r.manual > 0 && r.manual <= 1) return { kind, rate: rounded(Number(r.manual)), basis: "main", ...none };
  const of = (usufruct: number) => rounded(kind === "usufruit" ? usufruct : 1 - usufruct);
  const age = ageOn(r.birth, day);
  if (ymd(r.end)) {
    const periods = termPeriods(r.end, day);
    if (!periods) return { kind, rate: of(0), basis: "eteint", age: null, periods: 0 };
    return { kind, rate: of(Math.min(termUsufruct(periods), age == null ? 1 : lifeUsufruct(age))), basis: "duree", age, periods };
  }
  if (age != null) return { kind, rate: of(lifeUsufruct(age)), basis: "viager", age, periods: null };
  return { kind, rate: 1, basis: "inconnu", ...none };
}

/** Un âge au-delà duquel une naissance est une faute de frappe. */
const OLDEST = 130;

/**
 * Ce qui manque ou cloche dans ce que le membre a dit de son droit, avant de l'enregistrer ; null quand tout y est.
 * `scale` : le barème fiscal peut servir — le foyer vit en France ; sinon seule une part fixée à la main chiffre un
 * droit démembré. « droit » : ce n'est pas l'un des trois ; « valeur » : la part n'est pas entre 0 et 100 % ;
 * « naissance », « fin » : la date n'en est pas une, ou la naissance est à venir ; « manque » : rien pour chiffrer, là
 * où le barème peut servir ; « pourcent » : rien pour chiffrer, là où seule une part fixée à la main le peut.
 */
export type RightProblem = "droit" | "valeur" | "naissance" | "fin" | "manque" | "pourcent";
export function rightProblem(r: RightTerms, o: { scale: boolean; day: string }): RightProblem | null {
  if (!(RIGHTS as readonly string[]).includes(r.kind ?? "")) return "droit";
  if (r.kind === "pleine") return null;
  if (r.manual != null) return r.manual > 0 && r.manual <= 1 ? null : "valeur";
  if (!o.scale) return "pourcent";
  if (r.birth) {
    const age = ageOn(r.birth, o.day);
    if (age == null || age > OLDEST) return "naissance";
  }
  if (r.end && !ymd(r.end)) return "fin";
  return r.birth || r.end ? null : "manque";
}

/** Le refus de l'enregistrement, en mots : à traduire au moment de l'afficher (`t(…)`). */
export const RIGHT_PROBLEMS: Record<RightProblem, string> = {
  droit: tk("Droit inconnu : pleine propriété, nue-propriété ou usufruit."),
  valeur: tk("Ce que vaut ton droit se donne entre 1 et 100 % de la pleine propriété."),
  naissance: tk("La date de naissance de l'usufruitier n'est pas une date passée."),
  fin: tk("La fin de l'usufruit n'est pas une date."),
  manque: tk("Pour une nue-propriété ou un usufruit, indique de quoi chiffrer ton droit : la naissance de l'usufruitier, la fin de l'usufruit, ou ce qu'il vaut en pourcentage."),
  pourcent: tk("Pour une nue-propriété ou un usufruit, indique ce que vaut ton droit, en pourcentage de la pleine propriété."),
};

/*
 * La saisie du droit, dans la feuille d'un bien : sa nature, puis comment le chiffrer — par le barème (« bareme » :
 * un usufruit à vie, d'après la naissance de l'usufruitier, ou jusqu'à une date) ou par une part écrite à la main.
 * Les champs gardent ce qu'on y écrit ; ce qui part au serveur et ce que l'aperçu compte s'en déduisent.
 */
export type RightForm = { kind: Right; by: "bareme" | "main"; term: "vie" | "date"; birth: string; end: string; manual: string };

/** Ce que la fiche d'un bien sait de son droit : sa nature et ce que le membre a donné pour le chiffrer. */
export type HeldTerms = { kind: Right; manual: number | null; birth: string | null; end: string | null };

/**
 * La saisie de départ : celle du bien que l'on corrige, la pleine propriété pour un bien neuf. `scale` : le barème
 * peut servir (le foyer vit en France) — sinon la part s'écrit à la main, la seule voie.
 */
export function rightForm(held: HeldTerms | null | undefined, scale: boolean): RightForm {
  const manual = held?.manual != null && held.manual > 0 ? percentOfShare(held.manual) : "";
  return {
    kind: rightOf(held?.kind),
    by: !scale || manual ? "main" : "bareme",
    term: held?.end ? "date" : "vie",
    birth: held?.birth?.slice(0, 10) ?? "",
    end: held?.end?.slice(0, 10) ?? "",
    manual,
  };
}

/** Ce que la saisie dit du droit, pour la règle : seul ce que la voie choisie montre compte. Une part mal écrite vaut 0, que la règle refuse ; un champ vide ne dit rien. */
export function formTerms(f: RightForm, scale: boolean): Required<RightTerms> {
  if (f.kind === "pleine") return { kind: f.kind, manual: null, birth: null, end: null };
  if (!scale || f.by === "main") return { kind: f.kind, manual: f.manual.trim() ? (shareFromPercent(f.manual) ?? 0) : null, birth: null, end: null };
  return { kind: f.kind, manual: null, birth: f.term === "vie" ? f.birth || null : null, end: f.term === "date" ? f.end || null : null };
}

/**
 * Ce que la feuille envoie au serveur. La voie choisie efface l'autre : une part fixée à la main l'emporterait sur le
 * barème, la fin d'un usufruit sur l'âge de l'usufruitier. Les dates d'un droit chiffré à la main ne sont pas
 * renvoyées : le bien garde celles qu'il avait, pour qui reviendrait au barème.
 */
export function formBody(f: RightForm, scale: boolean): { right: Right; rightShare?: number | null; usufructBirth?: string | null; usufructEnd?: string | null } {
  const r = formTerms(f, scale);
  if (f.kind === "pleine") return { right: f.kind };
  if (!scale || f.by === "main") return { right: f.kind, rightShare: r.manual };
  return { right: f.kind, rightShare: null, usufructBirth: r.birth, usufructEnd: r.end };
}

/** La saisie a-t-elle changé le droit que le bien portait ? Sinon rien n'en est renvoyé. */
export function formChanged(f: RightForm, held: HeldTerms | null | undefined, scale: boolean): boolean {
  const a = formTerms(f, scale);
  const b = formTerms(rightForm(held, scale), scale);
  return a.kind !== b.kind || a.manual !== b.manual || a.birth !== b.birth || a.end !== b.end;
}

/** Une part de la pleine propriété, dite en pourcentage dans les nombres de la langue en cours : 0,6 → « 60 % ». */
const percent = (rate: number): string => `${(Math.round(rate * 10000) / 100).toLocaleString(locale(), { maximumFractionDigits: 2 })} %`;

/**
 * D'où vient la part comptée, en mots : « barème fiscal, usufruitier de 70 ans », « barème fiscal, usufruit jusqu'en
 * 2041 », « fixé à la main ». Rien pour la pleine propriété. `end` : la fin de l'usufruit, quand il en a une.
 */
export function basisText(v: RightValue, end?: string | null): string {
  if (v.basis === "main") return t("fixé à la main");
  if (v.basis === "viager") return tn("barème fiscal, usufruitier de {n} an", "barème fiscal, usufruitier de {n} ans", v.age ?? 0);
  if (v.basis === "duree") return t("barème fiscal, usufruit jusqu'en {annee}", { annee: (end ?? "").slice(0, 4) });
  if (v.basis === "eteint") return t("usufruit éteint");
  if (v.basis === "inconnu") return t("rien pour le chiffrer");
  return "";
}

/** Le droit et ce qu'il vaut, en une phrase : « Nue-propriété comptée à 60 % » ; rien pour la pleine propriété. */
export function countedText(v: Pick<RightValue, "kind" | "rate">): string {
  if (v.kind === "nue") return t("Nue-propriété comptée à {part}", { part: percent(v.rate) });
  if (v.kind === "usufruit") return t("Usufruit compté à {part}", { part: percent(v.rate) });
  return "";
}

/** La même, avec d'où vient le chiffre : « Nue-propriété comptée à 60 % (barème fiscal, usufruitier de 70 ans) ». */
export function rightText(v: RightValue, end?: string | null): string {
  const counted = countedText(v);
  const basis = basisText(v, end);
  return counted && basis ? `${counted} (${basis})` : counted;
}
