import type { Asset, WealthCategory } from "./api.ts";
import { money, sharePct } from "./format.ts";
import { t } from "../lib/i18n.ts";
import { HOLDING_LABELS, holding } from "../lib/properties.ts";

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

/** Sous un placement qui n'est pas compté en entier : comment il est détenu, la part du membre et ce qu'elle vaut. */
export function heldNote(a: Asset, several: boolean): string {
  const part = { part: sharePct(a.share), montant: money(a.shareValue, true) };
  const word = heldWord(a, several);
  return word ? `${word} · ${t("ta part {part} ({montant})", part)}` : t("Ta part {part} ({montant})", part);
}
