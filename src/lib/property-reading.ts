import { partShown, sharePercent, type MemberPart, type PartRight } from "./properties.ts";

/*
 * Ce qu'un assistant lit d'un bien ou d'un crédit qui n'est pas compté en entier pour le membre. Des phrases en
 * français, écrites pour l'IA : elles ne s'affichent nulle part — les mots de l'écran sont ceux de la fiche
 * (`src/client/propertyPart.ts`). Elles disent ce que le patrimoine du membre compte, à côté des chiffres du bien
 * entier : sans elles, la réponse d'un bien ajouté ne disait que « sa valeur compte dans le patrimoine », et la fiche
 * d'un tiers en nue-propriété se lisait avec le cash-flow du bien entier (relevé le 19/12/2026, en saisissant par
 * l'assistant un bien tenu à trois).
 */

/** Un crédit du bien, tel que la fiche le rend : son nom, ce qu'il reste dû, sa mensualité, la part qu'il porte pour le membre. */
export type ReadLoan = { name: string; remaining: number; monthly: number | null; share: number };

/** Ce que la fiche rend d'un bien (`propertyFigures`), réduit à ce que ces phrases lisent ; `rent` : le loyer du bien entier. */
export type ReadFigures = { value: number | null; share: number; right: PartRight; rent: number | null; mine: MemberPart; loans: ReadLoan[] };

type Money = (v: number) => string;

const cents = (v: number) => Math.round(v * 100) / 100;
const RIGHT_WORDS = { pleine: "pleine propriété", nue: "nue-propriété", usufruit: "usufruit" } as const;

/** Ce que le patrimoine du membre compte d'un bien, en une phrase. */
export function propertyCounted(f: Pick<ReadFigures, "value" | "share" | "right" | "mine">, money: Money): string {
  if (f.share <= 0) return "Le membre ne détient aucune part de ce bien : rien n'en est compté dans son patrimoine.";
  if (f.value == null || f.mine.value == null) return "La valeur de ce bien n'est pas renseignée : rien n'en est compté dans le patrimoine.";
  const part = `${sharePercent(f.share)} %`;
  if (f.right.kind === "pleine") return f.share >= 1 ? `Le patrimoine du membre compte ce bien en entier : ${money(f.mine.value)}.` : `Le patrimoine du membre en compte ${money(f.mine.value)} : sa quote-part de ${part} d'un bien de ${money(f.value)}.`;
  const right = `${RIGHT_WORDS[f.right.kind]}, qui vaut ${sharePercent(f.right.rate)} % de la pleine propriété`;
  if (f.share >= 1) return `Le patrimoine du membre en compte ${money(f.mine.value)} : le bien de ${money(f.value)}, détenu en ${right}.`;
  return `Le patrimoine du membre en compte ${money(f.mine.value)} : sa quote-part de ${part} d'un bien de ${money(f.value)} (${money(f.mine.full ?? f.mine.value)} en pleine propriété), détenue en ${right}.`;
}

/** Les crédits du bien comptés pour une part plus grande que le bien lui-même : juste pour qui a emprunté seul, à dire sinon. */
export const heavierLoans = (f: Pick<ReadFigures, "share" | "loans">): ReadLoan[] => (f.share > 0 ? f.loans.filter((l) => l.remaining > 0 && l.share - f.share > 0.00005) : []);

/** La même chose, en une phrase pour l'assistant : à vérifier avec le membre, et par quel outil la part d'un crédit se corrige. null : rien à dire. */
export function heavierNote(f: Pick<ReadFigures, "share" | "loans">): string | null {
  const heavier = heavierLoans(f);
  if (!heavier.length) return null;
  const names = heavier.map((l) => `« ${l.name} » (${sharePercent(l.share)} %)`).join(", ");
  return `À vérifier avec lui : ${names} ${heavier.length > 1 ? "comptent" : "compte"} pour une part plus grande que le bien (${sharePercent(f.share)} %). C'est juste s'il a emprunté seul pour acheter sa part ; pour un prêt pris à plusieurs, la part du crédit se corrige par update_loan.`;
}

/**
 * Comment lire la fiche d'un bien qui n'est pas compté en entier pour le membre : les chiffres de la fiche sont ceux
 * du bien entier, `mine` ce que son patrimoine compte. null quand les deux se confondent — un bien à soi, en pleine
 * propriété, dont les crédits sont dus en entier.
 */
export function propertyReading(f: ReadFigures, money: Money): string | null {
  if (!partShown(f.share, f.loans, f.right.kind)) return null;
  const out = ["value, debt, equity, monthlyLoans, grossYield et monthlyCashflow sont ceux du bien entier, en pleine propriété ; mine est ce qui en revient au membre.", propertyCounted(f, money)];
  if (f.share <= 0) return out.join(" ");
  if (f.mine.debt > 0)
    out.push(`De ses crédits, ${money(f.mine.debt)} de capital restant dû lui sont comptés${f.mine.monthlyLoans > 0 ? `, et ${money(f.mine.monthlyLoans)} de mensualités` : ""} : la part que chaque crédit porte (loans[].share), qui n'est pas toujours celle du bien.`);
  const heavier = heavierNote(f);
  if (heavier) out.push(heavier);
  if (f.right.kind === "nue" && f.rent != null && f.rent > 0) out.push("Nu-propriétaire, il ne touche pas le loyer, qui va à l'usufruitier : ni loyer ni cash-flow ne lui sont comptés (mine.rent et mine.monthlyCashflow sont nuls), et monthlyCashflow n'est pas le sien.");
  else if (f.mine.rent != null && f.mine.monthlyCashflow != null && f.rent != null && f.rent > 0)
    out.push(`Du loyer, ${money(f.mine.rent)} par mois lui reviennent, et ${money(f.mine.monthlyCashflow)} une fois ses charges et ses mensualités retirées (mine.monthlyCashflow).`);
  return out.join(" ");
}

/** Ce que le patrimoine du membre compte d'un crédit, en une phrase. `share` : la part que le crédit porte pour lui. */
export function loanCounted(l: { remaining: number; share: number }, money: Money): string {
  if (l.share <= 0) return "Le membre ne doit aucune part de ce crédit : rien n'en est compté dans ses dettes.";
  if (l.share >= 1) return `Les dettes du membre comptent ce crédit en entier : ${money(l.remaining)} de capital restant dû.`;
  return `Les dettes du membre en comptent ${money(cents(l.remaining * l.share))} : sa part de ${sharePercent(l.share)} % d'un capital restant dû de ${money(l.remaining)}.`;
}
