/*
 * La forme d'un prélèvement, d'une source à l'autre.
 *
 * Un engagement du budget reconnaît ses prélèvements à la forme de leur libellé (`labelShape`, `shapeRegex`,
 * src/lib/nature.ts). Or deux sources n'écrivent pas le même libellé pour la même opération. L'une prend pour libellé
 * la référence que le créancier a écrite, coupée en mots (« 4410873 Ech0000012 Prt20260105 ») ; l'autre prend
 * l'intitulé de la banque (« Prlv Sepa Banque Du Ponant ») et garde la référence, d'un bloc, dans une ligne du libellé
 * entier (`bank_label` : « 4410873ECH0000012PRT20260105 »). Une forme apprise sur l'une ne se lisait plus dans
 * l'autre : le foyer qui changeait de source gardait ses engagements, mais plus aucun de leurs prélèvements n'était
 * reconnu — ni nom, ni « dernier prélèvement », et ce qui revient chaque mois repartait de zéro.
 *
 * La forme se cherche donc dans tout ce que l'opération porte : son libellé, et chaque ligne du libellé entier de la
 * banque, lue comme un libellé l'écrirait. Deux précisions la gardent juste :
 *
 * - **la référence passe devant l'intitulé**. L'intitulé de la banque nomme le créancier, la référence le contrat :
 *   un seul créancier prélève parfois plusieurs contrats (deux prêts dans la même banque, deux impôts). Une forme
 *   trouvée dans la référence désigne donc mieux que celle trouvée dans l'intitulé (`Found`, `strongest`) ;
 * - **une forme faite seulement de nombres ne se cherche pas dans les lignes** (`anchoredForm`) : « onze chiffres »
 *   y prendrait le numéro de client de n'importe quel créancier ;
 * - **le serveur ne cherche lui-même que les formes de la famille que Pécule écrit** (`plainForm`). La base borne le
 *   temps qu'elle passe sur une expression, JavaScript non : une expression écrite à la main — un choix, un joker, un
 *   groupe répété — reste cherchée dans le libellé, par la base, comme avant, et nulle part ailleurs.
 *
 * Relier un prélèvement à un engagement, c'est lui faire apprendre une forme (`formToLearn`) : celle du libellé du
 * prélèvement, le plus souvent. Mais quand un autre engagement lit déjà sa forme dans la référence de ce prélèvement
 * — deux prêts dans la même banque, écrits de la même façon —, l'engagement relié prend cette forme-là : sous une
 * forme moins précise il ne passerait jamais devant, sous la même c'est le montant qui départage (`recognizer`).
 */

import { bankHeadline } from "./labels.ts";
import { labelShape, shapeRegex } from "./nature.ts";

/** Ce qu'une opération porte et où une forme peut se lire. */
export type Formed = { label: string; bank_label?: string | null };

/**
 * Où la forme se lit : dans la référence du créancier — le libellé quand il n'est pas l'intitulé de la banque, ou une
 * ligne qui suit cet intitulé —, dans l'intitulé de la banque, ou nulle part.
 */
export type Found = "reference" | "intitule" | null;

/** Lignes lues au plus dans un libellé de banque, et longueur lue de chacune : un fichier hostile ne coûte pas du calcul. */
const MAX_LINES = 12;
const MAX_LINE = 200;

/** Un texte écrit comme un libellé d'opération qu'on compare : la ponctuation en espaces, en minuscules. */
const plain = (s: string) =>
  s
    .slice(0, MAX_LINE)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * Les écritures d'une ligne du libellé de la banque telles qu'un libellé d'opération les porterait : telle quelle, et
 * — pour une référence écrite d'un bloc — coupée là où une lettre suit un chiffre, comme la source qui en faisait son
 * libellé la coupait (« 4410873ECH0000012PRT20260105 » → « 4410873 ech0000012 prt20260105 »).
 */
export function lineForms(line: string): string[] {
  const whole = plain(line);
  if (!whole) return [];
  const cut = whole.replace(/(\p{N})(?=\p{L})/gu, "$1 ");
  return cut === whole ? [whole] : [whole, cut];
}

/**
 * Une forme a-t-elle de quoi être cherchée dans les lignes d'un libellé de banque ? Il lui faut au moins deux signes
 * écrits en toutes lettres — un code de créancier, un mot — : « ^[0-9]{11}$ » n'en a aucun.
 */
export function anchoredForm(regex: string): boolean {
  const literal = regex
    .replace(/\\[dDwWsSbB]/g, "") // classes abrégées
    .replace(/\\(.)/g, "$1") // un signe protégé est un signe écrit
    .replace(/\[[^\]]*\]/g, "") // classes
    .replace(/\{[0-9,]*\}/g, ""); // répétitions
  return (literal.match(/[\p{L}\p{N}]/gu) ?? []).length >= 2;
}

/** Un morceau de forme simple : une suite de chiffres, une espace ou plusieurs, un signe protégé, un signe écrit. */
const PLAIN_TOKEN = /\[0-9\](?:\+|\{[0-9]{1,3}\})?| \+?|\\[^\p{L}\p{N}]|[^.*+?^${}()|\[\]\\]/uy;

/**
 * Une forme que le serveur peut chercher lui-même : de la famille de celles que Pécule écrit (`shapeRegex`) — des
 * signes écrits, des espaces, des suites de chiffres, entre « ^ » et « $ » ou non —, où chaque signe du texte n'a
 * qu'une façon d'être lu : ni choix, ni joker, ni groupe, et jamais deux suites sans borne qui se disputeraient les
 * mêmes signes (« [0-9]+ » suivi d'un chiffre, «  + » suivi d'une espace). Son temps de recherche est alors à la
 * mesure du texte, quoi qu'on y ait écrit.
 */
export function plainForm(regex: string): boolean {
  let body = regex.startsWith("^") ? regex.slice(1) : regex;
  if (body.endsWith("$") && !body.endsWith("\\$")) body = body.slice(0, -1);
  let open: "chiffres" | "espaces" | null = null;
  for (let i = 0; i < body.length; ) {
    PLAIN_TOKEN.lastIndex = i;
    const token = PLAIN_TOKEN.exec(body)?.[0];
    if (!token) return false;
    const digit = token.startsWith("[0-9]") || /^\p{N}$/u.test(token);
    if ((open === "chiffres" && digit) || (open === "espaces" && token.startsWith(" "))) return false;
    open = token === "[0-9]+" ? "chiffres" : token === " +" ? "espaces" : null;
    i += token.length;
  }
  return true;
}

/** Ce qu'on lit d'une opération, préparé une fois quand on y cherche plusieurs formes. */
export type Reading = { text: string; headline: boolean; lines: string[][] };

export function reading(op: Formed): Reading {
  const text = op.label.trim().toLowerCase();
  const raw = (op.bank_label ?? "").split("\n", MAX_LINES).map((l) => l.trim());
  const lines = raw.filter(Boolean).map(lineForms);
  // Le libellé est l'intitulé de la banque quand il s'écrit comme sa première ligne.
  const headline = !!op.bank_label && plain(bankHeadline(op.bank_label)) === plain(op.label);
  return { text, headline, lines };
}

/**
 * Cherche une forme dans ce qu'une opération porte. Rend une fonction : la forme n'est compilée qu'une fois. Une
 * forme hors de la famille simple (`plainForm`), ou que JavaScript ne sait pas lire, ne trouve rien, sans rien
 * arrêter : elle n'est jamais jouée ici.
 */
export function finder(regex: string): (r: Reading) => Found {
  if (!plainForm(regex)) return () => null;
  let re: RegExp;
  try {
    // Sans égard à la casse, comme la base lit ces formes.
    re = new RegExp(regex, "i");
  } catch {
    return () => null;
  }
  const inLines = anchoredForm(regex);
  return (r) => {
    if (re.test(r.text)) return r.headline ? "intitule" : "reference";
    if (!inLines) return null;
    // Les lignes qui suivent l'intitulé d'abord : c'est là qu'est la référence.
    for (let i = 1; i < r.lines.length; i++) if (r.lines[i].some((f) => re.test(f))) return "reference";
    return r.lines[0]?.some((f) => re.test(f)) ? "intitule" : null;
  };
}

/** La forme se lit-elle dans cette opération, et où ? */
export const formFound = (regex: string, op: Formed): Found => finder(regex)(reading(op));

/** Parmi des formes trouvées, celles qui désignent le mieux : dans la référence d'abord, dans l'intitulé sinon. */
export function strongest<T extends { found: Found }>(hits: T[]): T[] {
  const refs = hits.filter((h) => h.found === "reference");
  return refs.length ? refs : hits.filter((h) => h.found === "intitule");
}

/** Ce qu'un engagement dit de son montant : par mois, par an. */
export type Priced = { monthly: number | null; annual: number | null };

/** Écart relatif entre un débit et un engagement (le plus petit, au mois ou à l'année) ; sans montant, l'infini. */
export function amountGap(c: Priced, amount: number): number {
  const gaps = [c.monthly, c.annual].filter((v): v is number => v != null && Number(v) > 0).map((v) => Math.abs(Number(v) - amount) / Number(v));
  return gaps.length ? Math.min(...gaps) : Infinity;
}

/** Parmi des engagements qui se disputent un débit, celui dont le montant est le plus proche ; à égalité, le premier. */
export function closest<T extends Priced>(list: readonly T[], amount: number): T | undefined {
  if (list.length <= 1) return list[0];
  return [...list].sort((a, b) => amountGap(a, amount) - amountGap(b, amount))[0];
}

/** Un engagement, et où sa forme se lit dans un débit. */
export type Hit<T> = { c: T; found: Found };

/** L'engagement qui reconnaît un débit : la référence avant l'intitulé, puis le montant le plus proche. */
export const recognizer = <T extends Priced>(hits: readonly Hit<T>[], amount: number): T | undefined =>
  closest(
    strongest([...hits]).map((h) => h.c),
    amount,
  );

/** La forme du libellé d'une opération, en expression. */
export const ownForm = (label: string) => shapeRegex(labelShape(label));

/** Un engagement tel que la liaison le lit : sa forme, s'il en a une, et son montant. */
export type Linkable = Priced & { id: number; label_regex: string | null };

/**
 * D'où vient la forme qu'un engagement apprend : il reconnaît déjà le prélèvement (`deja` : elle ne change pas),
 * elle est celle d'un autre engagement qui s'y lit dans la référence (`voisin`), ou celle du libellé (`libelle`).
 */
export type Learned<T> = { regex: string; from: "deja" } | { regex: string; from: "voisin"; neighbour: T } | { regex: string; from: "libelle" };

/**
 * La forme qu'un engagement apprend du prélèvement qu'on lui relie. `hits` : chaque engagement qui porte une forme —
 * celui qu'on relie compris —, et où elle se lit dans ce prélèvement.
 */
export function formToLearn<T extends Linkable>(tx: { label: string; amount: number }, target: { id: number; label_regex: string | null }, hits: readonly Hit<T>[]): Learned<T> {
  const amount = Math.abs(Number(tx.amount));
  if (target.label_regex && recognizer(hits, amount)?.id === target.id) return { regex: target.label_regex, from: "deja" };
  const neighbour = closest(
    hits.filter((h) => h.c.id !== target.id && h.found === "reference" && h.c.label_regex).map((h) => h.c),
    amount,
  );
  if (neighbour) return { regex: neighbour.label_regex!, from: "voisin", neighbour };
  return { regex: ownForm(tx.label), from: "libelle" };
}

/**
 * Range des débits par forme, la même d'une source à l'autre. Un débit va, dans l'ordre :
 * - à la forme d'un engagement qui s'y lit (`forms`, celles des engagements — la référence avant l'intitulé) ;
 * - sinon, si son libellé n'est que l'intitulé de la banque, à la forme du libellé d'autres débits qui se lit dans sa
 *   référence : ce sont les prélèvements du même contrat, écrits par l'autre source ;
 * - sinon à la forme de son propre libellé.
 * Rend, par forme, ses débits dans l'ordre où ils sont venus.
 */
export function groupByForm<T extends Formed>(rows: T[], forms: readonly string[] = []): Map<string, T[]> {
  const read = rows.map((r) => ({ row: r, reading: reading(r), own: ownForm(r.label) }));
  const known = [...new Set(forms)].map((regex) => ({ regex, find: finder(regex) }));
  // Les formes qui sont une référence : le libellé de débits dont le libellé n'est pas l'intitulé de la banque.
  const references = [...new Set(read.filter((r) => !r.reading.headline).map((r) => r.own))].filter(anchoredForm).map((regex) => ({ regex, find: finder(regex) }));
  const out = new Map<string, T[]>();
  for (const r of read) {
    const hits = strongest(known.map((k) => ({ regex: k.regex, found: k.find(r.reading) })));
    const other = hits.length || !r.reading.headline ? undefined : references.find((k) => k.find(r.reading) === "reference");
    const key = hits[0]?.regex ?? other?.regex ?? r.own;
    out.set(key, [...(out.get(key) ?? []), r.row]);
  }
  return out;
}
