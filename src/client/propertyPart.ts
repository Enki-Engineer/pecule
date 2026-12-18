import { money, sharePct } from "./format.ts";
import type { Property, PropertyFigures } from "./api-situation.ts";
import { t } from "../lib/i18n.ts";
import { HOLDING_LABELS, earns, holding, isShares, memberPart, partShown, type MemberPart } from "../lib/properties.ts";

/*
 * « Ta part » d'un bien : ce que la liste et la fiche en disent, sur téléphone comme sur ordinateur. Les chiffres
 * d'un bien sont ceux du bien entier ; ce qui revient au membre — ce que compte son patrimoine — se lit à côté.
 */

type Owned = Pick<Property, "owner_user_id" | "kind" | "rent_monthly" | "charges_monthly">;

/** Ce qui revient au membre : rendu par le serveur, ou recalculé d'après une réponse gardée par l'appareil avant qu'il ne le rende. */
export const partOf = (p: Owned, f: PropertyFigures): MemberPart => f.mine ?? memberPart({ value: f.value, share: f.share, rent: p.rent_monthly, charges: p.charges_monthly, loans: f.loans });

/** La fiche dit-elle « ta part » ? */
export const hasPart = (f: PropertyFigures): boolean => partShown(f.share, f.loans);

/** Comment le bien est détenu, en un mot (« En indivision », « Commun au foyer ») ; rien pour des parts tenues en partie. `several` : le foyer a plusieurs membres. */
export function holdingLabel(p: Owned, f: PropertyFigures, several: boolean): string | null {
  const h = holding({ shared: p.owner_user_id == null && several, share: f.share, estate: true, kind: p.kind });
  return h === "partie" ? null : t(HOLDING_LABELS[h]);
}

/** Sous le nom d'un bien qui n'est pas compté en entier : « En indivision · ta part 33,33 % ». */
export function partNote(p: Owned, f: PropertyFigures, several: boolean): string | null {
  if (f.share >= 1) return null;
  return [holdingLabel(p, f, several), t("ta part {part}", { part: sharePct(f.share) })].filter(Boolean).join(" · ");
}

/** Les lignes de « Ta part », sur la fiche : la détention, la quote-part, puis ce qui en revient au membre. */
export function partLines(p: Owned, f: PropertyFigures, several: boolean): { label: string; value: string }[] {
  const mine = partOf(p, f);
  const held = holdingLabel(p, f, several);
  const rental = earns(p.kind, p.rent_monthly);
  return [
    held && { label: t("Détention"), value: held },
    { label: t("Quote-part"), value: sharePct(f.share) },
    { label: t("Valeur"), value: money(mine.value, true) },
    mine.debt > 0 && { label: t("Capital restant dû"), value: money(mine.debt, true) },
    { label: t("Équité"), value: money(mine.equity, true) },
    rental && mine.rent != null && { label: isShares(p.kind) ? t("Revenus") : t("Loyer"), value: t("{montant} / mois", { montant: money(mine.rent) }) },
    rental && mine.monthlyCashflow != null && { label: t("Cash-flow"), value: t("{montant} / mois", { montant: money(mine.monthlyCashflow) }) },
  ].filter((x): x is { label: string; value: string } => !!x);
}
