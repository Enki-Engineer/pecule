import { z } from "zod";
import { today } from "../region.ts";
import { rightTerms, type PropertyInput, type RightRow } from "../properties.ts";
import { RIGHTS, RIGHT_LABELS, rightOf, rightText, rightValue } from "../../lib/property-rights.ts";
import { day, field, money } from "./registry.ts";
import { t as tr } from "../../lib/i18n.ts";

/*
 * Le droit détenu sur un bien — pleine propriété, nue-propriété, usufruit —, dit par l'assistant : les entrées que
 * partagent add_property et update_property, leur passage à l'écriture de la fiche, et ce que la confirmation en
 * montre. Les règles sont celles de l'écran (src/lib/property-rights.ts ; `rightTerms`, src/server/properties.ts).
 */

export const rightInputs = {
  right: z
    .enum(RIGHTS)
    .optional()
    .describe(
      "Droit détenu sur le bien : pleine (pleine propriété, par défaut), nue (nue-propriété : le bien sans son usage ni ses loyers, tant que dure l'usufruit de quelqu'un d'autre — après une donation, une succession) ou usufruit (l'usage et les loyers, sans le bien). value reste la valeur du bien entier en pleine propriété : le patrimoine compte ce que vaut le droit. Pour nue ou usufruit, donner de quoi le chiffrer : usufruct_birth, usufruct_end ou right_share",
    ),
  usufruct_birth: day.nullable().optional().describe("Usufruit viager : date de naissance de l'usufruitier (celle du membre s'il a lui-même l'usufruit). Pécule en tire ce que vaut le droit par le barème fiscal français (article 669 du CGI), qui change avec l'âge. Seulement pour un foyer qui vit en France"),
  usufruct_end: day.nullable().optional().describe("Usufruit à durée fixe : le jour où il s'éteint (23 % de la pleine propriété par période de dix ans restante). Seulement pour un foyer qui vit en France"),
  right_share: z
    .number()
    .gt(0)
    .max(1)
    .nullable()
    .optional()
    .describe("Ce que vaut le droit du membre, en part de la pleine propriété (0.6 pour 60 %), quand il le fixe lui-même — d'après un acte, une estimation : l'emporte sur le barème. null revient au barème. Hors de France, seule façon de chiffrer"),
};

export type RightInput = { right?: (typeof RIGHTS)[number]; usufruct_birth?: string | null; usufruct_end?: string | null; right_share?: number | null };

/** L'assistant parle-t-il du droit détenu ? */
export const rightGiven = (i: RightInput): boolean => i.right !== undefined || i.usufruct_birth !== undefined || i.usufruct_end !== undefined || i.right_share !== undefined;

/** Vers l'écriture de la fiche : ce qui n'est pas dit n'est pas envoyé. */
export function rightFields(i: RightInput): Pick<PropertyInput, "right" | "rightShare" | "usufructBirth" | "usufructEnd"> {
  return {
    ...(i.right !== undefined && { right: i.right }),
    ...(i.right_share !== undefined && { rightShare: i.right_share }),
    ...(i.usufruct_birth !== undefined && { usufructBirth: i.usufruct_birth }),
    ...(i.usufruct_end !== undefined && { usufructEnd: i.usufruct_end }),
  };
}

const kept = (row: RightRow | null | undefined) => ({ kind: rightOf(row?.right_kind), manual: row?.right_share == null ? null : Number(row.right_share), birth: row?.usufruct_birth ?? null, end: row?.usufruct_end ?? null });
/** Un droit, en mots : « Pleine propriété », ou « Nue-propriété comptée à 60 % (barème fiscal, usufruitier de 70 ans) ». */
const said = (terms: Parameters<typeof rightValue>[0]) => rightText(rightValue(terms, today()), terms.end) || tr(RIGHT_LABELS[rightOf(terms.kind)]);

/**
 * Ce que la confirmation montre du droit détenu : s'il est demandé, le droit et ce qu'il vaut une fois la demande
 * posée sur ce que le placement gardait (refusée ici s'il manque de quoi le chiffrer) ; puis, pour un droit démembré
 * — demandé, ou déjà là quand on corrige la valeur ou la quote-part —, ce que le patrimoine comptera. `before` : le
 * placement d'un bien que l'on corrige ; `value`, `share` : la valeur du bien entier et la quote-part après la demande.
 */
export function rightDetails(i: RightInput, o: { before?: RightRow | null; value: number | null; share: number }): string[] {
  const asked = rightTerms(rightFields(i), o.before);
  const terms = asked ?? kept(o.before);
  const v = rightValue(terms, today());
  const lines: string[] = [];
  if (asked) lines.push(o.before === undefined ? field(tr("Droit détenu"), said(asked)) : tr("{libelle} : {avant} → {apres}", { libelle: tr("Droit détenu"), avant: said(kept(o.before)), apres: said(asked) }));
  if (v.kind !== "pleine" && o.value != null) lines.push(field(tr("Compté dans le patrimoine"), money(o.value * o.share * v.rate)));
  return lines;
}
