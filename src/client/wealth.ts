import type { Asset, Loan, WealthCategory } from "./api.ts";
import { money, sharePct } from "./format.ts";
import { t } from "../lib/i18n.ts";
import { HOLDING_LABELS, holding } from "../lib/properties.ts";
import { countedText } from "../lib/property-rights.ts";
import { splitText } from "../lib/member-shares.ts";

/**
 * Poches du patrimoine : libellé et couleur fixes (palette des graphiques, validée daltonisme,
 * ordre fixe : une poche garde sa couleur partout, quel que soit le filtre).
 */
export const CATEGORY: Record<WealthCategory, { label: string; color: string }> = {
  immobilier: { label: t("Immobilier"), color: "var(--series-1)" },
  crypto: { label: t("Crypto"), color: "var(--series-2)" },
  placement: { label: t("Placements"), color: "var(--series-3)" },
  epargne: { label: t("Épargne"), color: "var(--series-4)" },
  comptes: { label: t("Comptes"), color: "var(--series-5)" },
  autre: { label: t("Autres"), color: "#9aa5b4" },
};

/** Ordre d'empilement et de lecture (du plus stable au plus liquide). */
export const ORDER: WealthCategory[] = ["immobilier", "crypto", "placement", "epargne", "comptes", "autre"];

/**
 * Comment un placement qui n'est pas compté en entier est détenu, en un mot (« Commun au foyer », « En indivision ») ;
 * rien quand on n'en dit que la part — des parts de SCI, un placement tenu en partie. `several` : le foyer a
 * plusieurs membres ; seul, « commun » ne veut rien dire, et un bien dont on n'a qu'une part est en indivision.
 */
export function heldWord(a: Pick<Asset, "owner_user_id" | "share" | "category" | "property_kind">, several: boolean): string | null {
  const h = holding({ shared: a.owner_user_id == null && several, share: a.share, estate: a.category === "immobilier", kind: a.property_kind });
  return h === "commun" || h === "indivision" ? t(HOLDING_LABELS[h]) : null;
}

/** Le droit détenu, quand ce n'est pas la pleine propriété, et ce qu'il vaut : « Nue-propriété comptée à 60 % » ; rien sinon, ni devant une réponse d'avant le droit. */
export const rightNote = (a: Pick<Asset, "right">): string | null => (a.right && a.right.kind !== "pleine" ? countedText(a.right) : null);

/** Le placement est-il compté pour moins que ce qu'il vaut — une part seulement, ou un droit démembré ? */
export const heldInPart = (a: Pick<Asset, "share" | "right">): boolean => a.share < 1 || rightNote(a) != null;

/**
 * Sous un placement qui n'est pas compté en entier : le droit détenu quand il est démembré, comment il est détenu,
 * la part du membre et ce qu'elle vaut — le montant est toujours celui que compte son patrimoine.
 */
export function heldNote(a: Asset, several: boolean): string {
  const right = rightNote(a);
  const amount = money(a.shareValue, true);
  if (a.share >= 1) return right ? `${right} (${amount})` : "";
  const part = { part: sharePct(a.share), montant: amount };
  const before = [right, heldWord(a, several)].filter(Boolean);
  // Réparti entre les membres sans rien pour celui qui lit : la ligne reste, et le dit.
  if (a.share <= 0) return before.length ? `${before.join(" · ")} · ${partWord(0)}` : t("Aucune part à ton nom");
  return before.length ? `${before.join(" · ")} · ${t("ta part {part} ({montant})", part)}` : t("Ta part {part} ({montant})", part);
}

/** La part du membre, à la suite d'une ligne : « ta part 60 % » ; « aucune part à ton nom » quand une répartition entre les membres ne lui donne rien. */
export const partWord = (share: number): string => (share > 0 ? t("ta part {part}", { part: sharePct(share) }) : t("aucune part à ton nom"));

/**
 * Sous le nom d'un crédit qui n'est pas compté en entier : la part de chaque membre s'il est réparti entre eux
 * (« Alex 60 % · Camille 40 % »), celle du membre sinon ; rien pour un crédit compté en entier, ni devant une réponse
 * d'avant la part.
 */
export const loanPartNote = (l: Pick<Loan, "share" | "memberShares">): string | null => (l.memberShares ? splitText(l.memberShares) : l.share != null && l.share < 1 ? partWord(l.share) : null);
