import { money, sharePct } from "./format.ts";
import { region } from "./region.ts";
import { isFrance } from "../lib/countries.ts";
import { t } from "../lib/i18n.ts";
import { chargeShown, type TaxCharge } from "../lib/property-tax.ts";

/*
 * La taxe foncière « à ta charge » : ce que la fiche d'un bien et l'écran Impôts en disent, sur téléphone comme sur
 * ordinateur. L'avis porte le montant du bien entier ; ce que le membre en paie tient à sa part et à son droit
 * (`taxCharge`, `src/lib/property-tax.ts`) — rien quand c'est une société qui détient le bien. Les mots sont pour qui
 * n'a jamais entendu « nue-propriété » ni « indivision » : la bulle dit ce que c'est avant de dire ce que Pécule en
 * fait, et comment dire autrement.
 */

/** Une réponse gardée par l'appareil avant que le serveur ne rende `tax` : il n'y a alors rien à dire. */
export const shownCharge = (c: TaxCharge | null | undefined): TaxCharge | null => (chargeShown(c) ? c : null);

/** Pourquoi rien n'est à la charge du membre, en quelques mots. */
const nothing = (c: TaxCharge): string =>
  c.basis === "nue" ? t("l'usufruitier la paie") : c.basis === "societe" ? t("la société la paie") : c.basis === "choix-rien" ? t("quelqu'un d'autre la paie") : t("aucune part à ton nom");

/**
 * « À ta charge », en deux temps : le chiffre — celui de la dernière taxe connue, `last`, à défaut la part —, puis
 * d'où il vient (« 33,33 % de l'avis de 2026 », « l'usufruitier la paie »).
 */
export function chargeHead(c: TaxCharge, last?: { year: number; mine?: number | null } | null): { value: string; note: string } {
  if (c.rate <= 0) return { value: t("Rien##taxe"), note: nothing(c) };
  if (last?.mine != null) return { value: money(last.mine), note: c.rate >= 1 ? t("tout l'avis de {annee}", { annee: last.year }) : t("{part} de l'avis de {annee}", { part: sharePct(c.rate), annee: last.year }) };
  return c.rate >= 1 ? { value: t("En entier##taxe"), note: "" } : { value: sharePct(c.rate), note: t("de chaque avis") };
}

/** La même chose au fil d'une phrase : « 33,33 % », « tout », « rien, l'usufruitier la paie ». */
export function chargeWord(c: TaxCharge): string {
  if (c.rate <= 0) return t("rien, {raison}", { raison: nothing(c) });
  return c.rate >= 1 ? t("tout##taxe") : sharePct(c.rate);
}

/** Où cela se change : le nom du bouton de la fiche, puis celui de la question de sa feuille. */
const where = () => ({ modifier: t("Modifier"), question: t("Qui paie la taxe foncière ?") });

/**
 * Ce qui est compté au membre, et pourquoi, en mots de tous les jours : la situation d'abord — ce qu'est un
 * nu-propriétaire, un usufruitier, une quote-part —, puis ce que Pécule en fait. Ce qui est une règle en France ne se
 * dit comme telle qu'en France ; ailleurs, c'est « le plus souvent ». La feuille d'un bien le montre sous le choix
 * qu'on y fait, la bulle de la fiche y ajoute où le changer.
 */
export function chargeWhy(c: TaxCharge): string {
  const france = isFrance(region().country);
  const part = sharePct(c.rate);
  if (c.basis === "choix-rien") return t("Quelqu'un d'autre paie la taxe foncière de ce bien : Pécule ne t'en compte rien.");
  if (c.basis === "choix-part") return t("Tu paies la taxe foncière pour ta quote-part : Pécule te compte {part} du montant de l'avis.", { part });
  if (c.basis === "choix-tout")
    return c.rate >= 1
      ? t("Tu paies la taxe foncière en entier, quelle que soit ta part du bien : Pécule te compte tout le montant de l'avis.")
      : c.rate > 0
        ? t("Votre foyer paie la taxe foncière en entier. Pécule la répartit entre vous d'après vos parts du bien : {part} pour toi.", { part })
        : t("Votre foyer paie la taxe foncière en entier, mais aucune part du bien n'est à ton nom : Pécule ne t'en compte rien.");
  if (c.basis === "societe") return t("Ce bien n'est pas à toi directement : il appartient à une société dont tu as des parts, et c'est elle qui paie sa taxe foncière. Pécule ne t'en compte rien.");
  if (c.basis === "nue")
    return france
      ? t("Tu es nu-propriétaire : le bien est à toi, mais une autre personne, l'usufruitier, a le droit de l'habiter ou d'en toucher les loyers. En France, c'est elle qui doit la taxe foncière, pas toi : Pécule ne t'en compte rien.")
      : t("Tu es nu-propriétaire : le bien est à toi, mais une autre personne, l'usufruitier, a le droit de l'habiter ou d'en toucher les loyers. C'est le plus souvent elle qui paie la taxe foncière : Pécule ne t'en compte rien.");
  if (c.basis === "usufruit") {
    const said = france
      ? t("Tu es usufruitier : tu as le droit d'habiter le bien ou d'en toucher les loyers. En France, c'est l'usufruitier qui doit la taxe foncière, pas le nu-propriétaire.")
      : t("Tu es usufruitier : tu as le droit d'habiter le bien ou d'en toucher les loyers. C'est le plus souvent l'usufruitier qui paie la taxe foncière, pas le nu-propriétaire.");
    return `${said} ${c.rate >= 1 ? t("Pécule te la compte en entier.") : t("Pécule t'en compte {part}, la part du bien dont tu as l'usufruit.", { part })}`;
  }
  if (c.basis === "part")
    return c.rate > 0
      ? t("L'avis de taxe foncière porte le montant du bien entier. Tu en détiens {part} : Pécule te compte cette part, le reste est aux autres propriétaires.", { part })
      : t("Aucune part de ce bien n'est à ton nom : Pécule ne te compte rien de sa taxe foncière.");
  return t("Le bien est à toi en entier : sa taxe foncière aussi.");
}

/** La bulle de « À ta charge » : ce qui est compté et pourquoi, puis où le dire autrement — ou le changer, si c'est déjà un choix. */
export function chargeTip(c: TaxCharge): string {
  const how = c.payer
    ? t("C'est ce que dit la fiche du bien. Pour le changer : « {modifier} », puis « {question} ».", where())
    : t("Si vous faites autrement, dis-le dans la fiche du bien : « {modifier} », puis « {question} ».", where());
  return `${chargeWhy(c)} ${how}`;
}

/** La bulle de la colonne « À ta charge », sur l'écran Impôts : la règle en général, pour des biens tenus de plusieurs façons. */
export const chargeGuide = (): string =>
  t("L'avis de taxe foncière porte le montant du bien entier. « À ta charge » en retient ce qui te revient : ta quote-part si le bien est à plusieurs, rien si tu n'en as que la nue-propriété ou si une société le détient, tout sinon. La fiche de chaque bien dit pourquoi, et te laisse dire autrement.");

/** Ce qu'une ligne de taxe coûte au membre : sa part quand le serveur la rend, le montant entier sinon. */
export const mineOf = (p: { total: number | null; mine?: number | null; charge?: TaxCharge }): number | null => (p.charge ? (p.mine ?? null) : p.total);

/** Des lignes de taxe disent-elles autre chose que leur montant entier ? C'est ce qui montre la colonne « À ta charge ». */
export const anyCharge = (rows: { charge?: TaxCharge }[]): boolean => rows.some((p) => chargeShown(p.charge));
