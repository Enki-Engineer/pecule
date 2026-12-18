import { money, sharePct } from "./format.ts";
import type { Property, PropertyFigures } from "./api-situation.ts";
import { t } from "../lib/i18n.ts";
import { HOLDING_LABELS, earns, holding, isShares, memberPart, partShown, type MemberPart } from "../lib/properties.ts";
import { RIGHT_LABELS, basisText, countedText } from "../lib/property-rights.ts";
import { splitText } from "../lib/member-shares.ts";
import { partWord } from "./wealth.ts";

/*
 * « Ta part » d'un bien : ce que la liste et la fiche en disent, sur téléphone comme sur ordinateur. Les chiffres
 * d'un bien sont ceux du bien entier ; ce qui revient au membre — ce que compte son patrimoine — se lit à côté.
 */

type Owned = Pick<Property, "owner_user_id" | "kind" | "rent_monthly" | "charges_monthly">;

/** Ce qui revient au membre : rendu par le serveur, ou recalculé d'après une réponse gardée par l'appareil avant qu'il ne le rende. */
export const partOf = (p: Owned, f: PropertyFigures): MemberPart => f.mine ?? memberPart({ value: f.value, share: f.share, rent: p.rent_monthly, charges: p.charges_monthly, loans: f.loans, right: f.right });

/** Le bien est-il démembré pour le membre — il n'en a que la nue-propriété ou l'usufruit ? */
export const dismembered = (f: PropertyFigures): boolean => f.right != null && f.right.kind !== "pleine";

/** La fiche dit-elle « ta part » ? */
export const hasPart = (f: PropertyFigures): boolean => partShown(f.share, f.loans, f.right?.kind);

/** Comment le bien est détenu, en un mot (« En indivision », « Commun au foyer ») ; rien pour des parts tenues en partie. `several` : le foyer a plusieurs membres. */
export function holdingLabel(p: Owned, f: PropertyFigures, several: boolean): string | null {
  const h = holding({ shared: p.owner_user_id == null && several, share: f.share, estate: true, kind: p.kind });
  return h === "partie" ? null : t(HOLDING_LABELS[h]);
}

/**
 * Sous le nom d'un bien qui n'est pas compté pour sa valeur entière : « En indivision · ta part 33,33 % », et pour un
 * bien démembré le droit détenu et ce qu'il vaut, d'abord — « Nue-propriété comptée à 60 % · En indivision · ta part
 * 33,33 % ». Un bien réparti entre les membres sans rien pour celui qui lit le dit : « aucune part à ton nom ».
 */
export function partNote(p: Owned, f: PropertyFigures, several: boolean): string | null {
  const right = f.right && dismembered(f) ? countedText(f.right) : null;
  const held = f.share < 1 ? [holdingLabel(p, f, several), partWord(f.share)] : [];
  return [right, ...held].filter(Boolean).join(" · ") || null;
}

/**
 * Les lignes de « Ta part », sur la fiche : la détention, la quote-part — et la part de chaque membre, pour un bien
 * que le foyer a réparti entre eux —, le droit détenu quand ce n'est pas la pleine propriété — ce qu'il vaut, d'où
 * vient ce chiffre —, puis ce qui en revient au membre. Pour un droit démembré, la
 * valeur comptée est celle du droit ; celle de la même part en pleine propriété se lit dessous.
 */
export function partLines(p: Owned, f: PropertyFigures, several: boolean): { label: string; value: string }[] {
  const mine = partOf(p, f);
  const held = holdingLabel(p, f, several);
  const rental = earns(p.kind, p.rent_monthly);
  const right = f.right && dismembered(f) ? f.right : null;
  return [
    held && { label: t("Détention"), value: held },
    { label: t("Quote-part"), value: sharePct(f.share) },
    f.memberShares && { label: t("Parts des membres"), value: splitText(f.memberShares) },
    right && { label: t("Droit détenu"), value: t(RIGHT_LABELS[right.kind]) },
    right && { label: t("Ce que vaut ce droit"), value: t("{part} de la pleine propriété ({origine})", { part: sharePct(right.rate), origine: basisText(right, right.end) }) },
    { label: right ? t("Valeur comptée") : t("Valeur"), value: money(mine.value, true) },
    right && mine.full != null && { label: right.kind === "nue" ? t("À terme, en pleine propriété") : t("En pleine propriété"), value: money(mine.full, true) },
    mine.debt > 0 && { label: t("Capital restant dû"), value: money(mine.debt, true) },
    { label: t("Équité"), value: money(mine.equity, true) },
    rental && right?.kind === "nue" && { label: isShares(p.kind) ? t("Revenus") : t("Loyer"), value: t("À l'usufruitier") },
    rental && mine.rent != null && { label: isShares(p.kind) ? t("Revenus") : t("Loyer"), value: t("{montant} / mois", { montant: money(mine.rent) }) },
    rental && mine.monthlyCashflow != null && { label: t("Cash-flow"), value: t("{montant} / mois", { montant: money(mine.monthlyCashflow) }) },
  ].filter((x): x is { label: string; value: string } => !!x);
}
