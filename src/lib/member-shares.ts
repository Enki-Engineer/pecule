import { t, tk } from "./i18n.ts";
import { exactShare, shareField, shareFromPercent, sharePercent } from "./properties.ts";

/*
 * Une part par membre : un bien ou un crédit commun au foyer que chacun ne détient pas pour la même part — 60 et 40
 * pour un couple —, ou dont un membre ne détient rien. Règles pures ; la lecture et l'écriture sont dans
 * src/server/member-shares.ts.
 *
 * Sans cette répartition, ce qui est commun compte la même part pour chaque membre (`share`). Avec elle, chacun a la
 * sienne, un membre qu'elle ne nomme pas n'a rien, et ce qui manque pour faire le tout est à quelqu'un qui n'est pas
 * du foyer.
 */

/** La part d'un membre, entre 0 (il n'en détient rien) et 1 (le tout). */
export type MemberShare = { userId: number; share: number };

/** La même, avec le prénom de qui la détient : ce que la fiche montre et ce que la feuille corrige. */
export type NamedShare = { id: number; name: string; share: number };

/** Une somme de parts se juge au centième de pourcentage, celui qu'on saisit et qu'on affiche. */
const r4 = (v: number) => Math.round(v * 10000) / 10000;

/**
 * Ce que l'arrondi de chaque part saisie en pourcentage peut faire perdre ou gagner à leur somme : trois fois
 * « 33,33 » font 99,99, six fois « 16,67 » 100,02. En deçà, la somme est tenue pour le tout.
 */
const dust = (count: number) => 0.00005 * count + 1e-9;

/** La somme des parts des membres. */
export const splitTotal = (shares: { share: number }[]): number => r4(shares.reduce((s, x) => s + x.share, 0));

/** Ce qui manque pour faire le tout : la part de quelqu'un qui n'est pas du foyer ; 0 quand les membres ont tout. */
export function outsideShare(shares: { share: number }[]): number {
  const rest = r4(1 - splitTotal(shares));
  return rest <= dust(shares.length) ? 0 : rest;
}

export type SplitProblem = "membre" | "double" | "part" | "total" | "vide";

/** Ce que l'écran et le serveur en disent, à traduire au moment de l'afficher (`t(…)`). */
export const SPLIT_PROBLEMS: Record<SplitProblem, string> = {
  membre: tk("Une part est donnée à quelqu'un qui n'est pas membre de ce foyer."),
  double: tk("Un membre ne reçoit qu'une part."),
  part: tk("La part de chaque membre se donne entre 0 et 100 %."),
  total: tk("Les parts des membres dépassent 100 %."),
  vide: tk("Donne une part à un membre au moins."),
};

/** Ce qui empêche d'enregistrer une répartition ; null si elle tient. `members` : les membres du foyer. */
export function splitProblem(shares: MemberShare[], members: number[]): SplitProblem | null {
  if (shares.some((s) => !members.includes(s.userId))) return "membre";
  if (new Set(shares.map((s) => s.userId)).size !== shares.length) return "double";
  if (shares.some((s) => !(s.share >= 0 && s.share <= 1))) return "part";
  if (splitTotal(shares) - 1 > dust(shares.length)) return "total";
  if (!shares.some((s) => s.share > 0)) return "vide";
  return null;
}

/**
 * Une ligne par membre du foyer, dans leur ordre : celui que la répartition ne nomme pas n'a rien, et c'est écrit.
 * Sans cela, le dernier membre nommé parti, plus rien ne dirait que le bien était réparti. Chaque part est gardée
 * comme une part se garde (`exactShare`) : 0,3333, donné par un assistant, y est un tiers.
 */
export const fullSplit = (shares: MemberShare[], members: number[]): MemberShare[] => members.map((id) => ({ userId: id, share: exactShare(shares.find((s) => s.userId === id)?.share ?? 0) }));

/** La part d'un membre dans une répartition ; rien s'il n'y figure pas. */
export const shareIn = (shares: MemberShare[] | NamedShare[], userId: number): number => {
  for (const s of shares) if (("userId" in s ? s.userId : s.id) === userId) return s.share;
  return 0;
};

/**
 * La répartition en mots, pour une fiche ou une confirmation : « Alex 60 % · Camille 40 % », et ce qui est hors du
 * foyer à la suite. Un membre qui n'en détient rien n'y est pas nommé.
 */
export function splitText(shares: NamedShare[]): string {
  const held = shares.filter((s) => s.share > 0).map((s) => `${s.name} ${sharePercent(s.share)} %`);
  const outside = outsideShare(shares);
  return [...held, outside > 0 ? t("hors du foyer {part}", { part: `${sharePercent(outside)} %` }) : null].filter(Boolean).join(" · ");
}

/* ---------- La saisie, à l'écran ---------- */

/** Ce que chaque membre a dans son champ, par son identifiant : un pourcentage, une fraction, ou rien. */
export type SplitForm = Record<number, string>;

/**
 * Une part saisie pour un membre, en pourcentage ou en fraction (`shareFromPercent`) ; un champ vide ou un zéro : il
 * n'en détient rien. null : ce n'est pas une part.
 */
export function memberShareFromText(text: string): number | null {
  const s = text.replace(/\s|%/g, "");
  if (!s || /^0+(?:[.,]0*)?$/.test(s)) return 0;
  return shareFromPercent(s);
}

/**
 * Les champs de la feuille : la répartition enregistrée, ou — elle n'existe pas encore — la part proposée à chacun
 * (`each`, celle qui valait pour tous), tant que leur somme tient dans le tout.
 */
export function splitForm(members: { id: number }[], shares: NamedShare[] | null | undefined, each: number): SplitForm {
  const fits = each * members.length <= 1 + dust(members.length);
  return Object.fromEntries(members.map((m) => [m.id, shares ? (shareIn(shares, m.id) > 0 ? shareField(shareIn(shares, m.id)) : "") : fits ? shareField(each) : ""]));
}

/** La répartition que disent les champs ; null si l'un d'eux n'est pas une part. */
export function splitFromForm(form: SplitForm, members: { id: number }[]): MemberShare[] | null {
  const out: MemberShare[] = [];
  for (const m of members) {
    const share = memberShareFromText(form[m.id] ?? "");
    if (share == null) return null;
    out.push({ userId: m.id, share });
  }
  return out;
}

/** Deux répartitions disent-elles la même chose ? Un membre absent de l'une y vaut rien. */
export function sameSplit(a: MemberShare[] | NamedShare[] | null | undefined, b: MemberShare[] | NamedShare[] | null | undefined): boolean {
  if (!a || !b) return !a && !b;
  const ids = new Set([...a, ...b].map((s) => ("userId" in s ? s.userId : s.id)));
  return [...ids].every((id) => shareIn(a, id) === shareIn(b, id));
}
