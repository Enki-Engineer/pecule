import { z } from "zod";
import { namedSplit, splitByName, splitTerms } from "../member-shares.ts";
import { propertyFiguresOf } from "../situation.ts";
import { outsideShare, shareIn, type MemberShare } from "../../lib/member-shares.ts";
import { sharePercent } from "../../lib/properties.ts";
import { heavierNote, propertyCounted, type ReadFigures } from "../../lib/property-reading.ts";
import { TAX_PAYERS, borne, chargeReading, chargeShown, type TaxCharge } from "../../lib/property-tax.ts";
import { one } from "../db.ts";
import { money } from "./registry.ts";
import { t as tr } from "../../lib/i18n.ts";

/*
 * Une part par membre, dite par l'assistant : l'entrée que partagent add_property, update_property, add_loan et
 * update_loan, son passage à l'écriture, et ce que la confirmation en montre. Les règles sont celles de l'écran
 * (src/lib/member-shares.ts ; `splitTerms`, src/server/member-shares.ts). Et ce qu'un outil dit, une fois le bien
 * écrit, de ce que le patrimoine du membre en compte (`countedAfter` ; phrases dans src/lib/property-reading.ts).
 */

export const memberSharesInput = z
  .array(z.object({ member: z.string().trim().min(1).max(80).describe("Prénom du membre du foyer"), share: z.number().min(0).max(1).describe("Sa part, entre 0 et 1 (0 : il n'en détient rien)") }))
  .min(1)
  .max(40)
  .optional()
  .describe(
    "Pour ce qui est commun au foyer et que chacun ne détient pas pour la même part : la part de chaque membre, par son prénom — [{member: \"Alex\", share: 0.6}, {member: \"Camille\", share: 0.4}] pour un achat à 60 et 40. Un membre absent de la liste n'en détient rien ; ce qui manque pour faire 1 est à quelqu'un qui n'est pas du foyer (0.25 et 0.25 pour un couple qui possède la moitié d'un bien ; 0.3333 est pris pour un tiers exact). Remplace share : ne donne pas les deux. Sans member_shares, share vaut pour chaque membre",
  );

export type SplitInput = { share?: number; member_shares?: { member: string; share: number }[] };

/**
 * La répartition demandée, contrôlée comme à l'écran ; null si l'assistant n'en dit rien. `owner` : à qui sera
 * l'objet une fois écrit — null s'il est commun au foyer, le seul cas où une répartition se donne.
 */
export async function splitAsked(i: SplitInput, owner: number | null): Promise<MemberShare[] | null> {
  if (!i.member_shares) return null;
  return splitTerms({ share: i.share, memberShares: await splitByName(i.member_shares) }, owner);
}

/**
 * Ce que la confirmation montre d'une répartition : la part de chaque membre — et ce qu'elle vaut, quand on lui
 * donne la valeur entière —, celui qui n'en détient rien, et ce qui est hors du foyer.
 */
export async function splitDetails(split: MemberShare[], value?: number | null): Promise<string[]> {
  const lines = (await namedSplit(split)).map((s) =>
    s.share <= 0
      ? tr("{nom} : aucune part", { nom: s.name })
      : value != null
        ? tr("Part de {nom} ({pct} %) : {montant}", { nom: s.name, pct: sharePercent(s.share), montant: money(value * s.share) })
        : tr("Part de {nom} : {pct} %", { nom: s.name, pct: sharePercent(s.share) }),
  );
  const outside = outsideShare(split);
  return outside > 0 ? [...lines, tr("Hors du foyer : {pct} %", { pct: sharePercent(outside) })] : lines;
}

/**
 * Qui paie la taxe foncière d'un bien, dit par l'assistant : l'entrée que partagent add_property et update_property.
 * « regle » rend la règle (rien n'est gardé) ; les trois autres sont le choix du foyer (`TAX_PAYERS`).
 */
export const taxPayerInput = z
  .enum(["regle", ...TAX_PAYERS])
  .optional()
  .describe(
    "Qui paie la taxe foncière du bien, quand le membre le dit : regle (défaut — rien pour un nu-propriétaire, c'est l'usufruitier qui la doit ; rien pour un bien qu'une société détient, celui d'une SCI ou les parts d'un fonds, c'est elle qui la paie ; sa quote-part sinon), tout (le foyer la paie en entier, même s'il ne détient qu'une part du bien), part (sa quote-part, même en nue-propriété ou pour un bien détenu en société), rien (quelqu'un d'autre la paie). Ne change ni la part ni le droit détenu : seulement ce que get_taxes et la fiche comptent à sa charge",
  );

/** Ce choix, tel que la base le garde : null pour la règle ; undefined quand l'assistant n'en dit rien. */
export const taxPayerGiven = (v: "regle" | (typeof TAX_PAYERS)[number] | undefined): (typeof TAX_PAYERS)[number] | null | undefined => (v === undefined ? undefined : v === "regle" ? null : v);

/**
 * La taxe foncière à la charge du membre, avec sa phrase pour l'assistant (`chargeReading`) ; `last` : la dernière
 * taxe connue du bien, celle que la phrase chiffre.
 */
export const taxRead = (tax: TaxCharge, last?: { year: number; total: number | string | null } | null): TaxCharge & { reading: string } => {
  const mine = last ? borne(last.total, tax) : null;
  return { ...tax, reading: chargeReading(tax, last && mine != null ? { year: Number(last.year), total: money(Number(last.total)), mine: money(mine) } : null) };
};

/** La même phrase, pour un bien qui vient d'être écrit : ce que sa taxe foncière coûte au membre ; vide quand elle est simplement la sienne. */
export async function taxAfter(userId: number, propertyId: string): Promise<string> {
  const d = await propertyFiguresOf(userId, propertyId);
  if (!d || !chargeShown(d.figures.tax)) return "";
  const last = await one<{ year: number; total: number | null }>("SELECT year, total FROM property_taxes WHERE property_id = ? ORDER BY year DESC LIMIT 1", [propertyId]);
  return taxRead(d.figures.tax, last).reading;
}

/** La part qui revient au membre dans la répartition demandée. */
export const mineIn = (split: MemberShare[], userId: number): number => shareIn(split, userId);

/** Les indicateurs d'un bien, tels que la fiche les rend, réduits à ce que lisent les phrases de l'assistant. */
export const figuresRead = (property: { rent_monthly: number | null }, f: Omit<ReadFigures, "rent">): ReadFigures => ({
  value: f.value,
  share: f.share,
  right: f.right,
  rent: property.rent_monthly == null ? null : Number(property.rent_monthly),
  mine: f.mine,
  loans: f.loans,
});

/**
 * Ce que le patrimoine du membre compte d'un bien qui vient d'être écrit — la fin de la réponse d'un outil, pour que
 * l'assistant le dise au lieu de le supposer —, et ce qui reste à vérifier : un crédit compté pour plus que le bien.
 */
export async function countedAfter(userId: number, propertyId: string): Promise<string> {
  const d = await propertyFiguresOf(userId, propertyId);
  if (!d) return "";
  const f = figuresRead(d.property, d.figures);
  return [propertyCounted(f, money), heavierNote(f)].filter(Boolean).join(" ");
}
