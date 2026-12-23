/*
 * Le nom qu'un membre donne lui-même à une opération. Une source ne transmet pas toujours le marchand — un achat payé
 * dans une autre devise dont il ne reste que la ligne de change, un libellé fait de codes —, et la réparation des
 * libellés ne devine rien : ce que personne n'écrit, le membre le dit (relevé le 21/12/2026 sur une vraie
 * installation : des achats en devise que ni la source ni la banque ne nommaient).
 *
 * Le nom donné à la main prend la place du nom affiché (`merchant`), porte sa marque (`merchant_source`) et garde à
 * côté le nom d'avant (`merchant_before`) : « Reprendre le nom d'origine » le rend. La clé de libellé suit le nom,
 * comme pour tout nom. Règles pures ; leur écriture : src/server/tx-names.ts.
 */
import { labelKey, noName } from "./labels.ts";

/** La marque d'un nom donné à la main (`transactions.merchant_source`). */
export const BY_HAND = "manuel";
/** Longueur d'un nom donné à la main : celle d'un titre qui tient sur une ligne de la liste. */
export const NAME_MAX = 80;

/** Le nom tel qu'il s'écrit : sans espaces au bord, une seule espace entre deux mots. */
export const writtenName = (name: string): string => name.replace(/\s+/g, " ").trim();

/** Ce qui empêche d'écrire un nom : rien d'écrit, trop long, ou un faux nom (« Inconnu ») qui ne nomme personne. */
export type NameProblem = "vide" | "long" | "faux";
export function nameProblem(name: string): NameProblem | null {
  const n = writtenName(name);
  if (!n) return "vide";
  if (n.length > NAME_MAX) return "long";
  return noName(n) ? "faux" : null;
}

/** Ce qu'une opération porte de son nom. */
export type Named = { label: string; merchant: string | null; merchant_source: string | null; merchant_before: string | null; label_key?: string | null };
/** Ce qu'une écriture du nom pose sur l'opération. */
export type NameWrite = { merchant: string | null; merchant_source: typeof BY_HAND | null; merchant_before: string | null; label_key: string };

export const byHand = (t: Pick<Named, "merchant_source">): boolean => t.merchant_source === BY_HAND;

/**
 * Ce que nommer à la main écrit, ou null si l'opération porte déjà ce nom, donné à la main. Le nom d'avant n'est
 * retenu qu'une fois : renommer une opération déjà nommée à la main garde celui d'avant le premier nom — c'est lui,
 * « le nom d'origine ». Un faux nom n'est pas un nom d'avant.
 */
export function handNamed(t: Named, name: string): NameWrite | null {
  const merchant = writtenName(name);
  if (byHand(t) && t.merchant === merchant) return null;
  const before = byHand(t) ? t.merchant_before : noName(t.merchant) ? null : t.merchant;
  return { merchant, merchant_source: BY_HAND, merchant_before: before, label_key: labelKey(t.label, merchant) };
}

/** Ce que reprendre le nom d'origine écrit, ou null si le nom n'a pas été donné à la main. */
export function nameRestored(t: Named): NameWrite | null {
  if (!byHand(t)) return null;
  const merchant = noName(t.merchant_before) ? null : t.merchant_before;
  return { merchant, merchant_source: null, merchant_before: null, label_key: labelKey(t.label, merchant) };
}
