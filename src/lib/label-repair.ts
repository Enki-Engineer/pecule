/*
 * Ce que Pécule répare de lui-même dans le libellé et le nom d'une opération, d'où qu'elle vienne. Deux défauts
 * relevés le 21/12/2026 sur une vraie installation, tous deux d'une source qui ne transmet pas ce que la banque écrit :
 * - un faux nom (« Inconnu ») posé comme le nom de l'opération : il devenait son titre et sa clé de libellé ;
 * - la ligne de change d'un achat en devise prise pour son libellé, à la place du marchand : tous les achats d'une
 *   même devise portaient la même clé, donc la même catégorie d'office, et le motif d'un engagement du budget ne
 *   les retrouvait pas.
 * La réparation ne devine rien : le marchand n'est repris que du libellé de la banque, quand l'opération en porte un
 * qui le nomme. Sinon l'opération reste sans nom ni clé — elle n'est alors classée d'après aucune autre.
 * Règle pure ; son application : src/server/label-repair.ts.
 */
import { historyLabel } from "./bank-history.ts";
import { fxLine, fxOnly, withoutFx } from "./fx-label.ts";
import { bankHeadline, labelKey, noName } from "./labels.ts";

export type Labelled = { label: string; merchant: string | null; bank_label: string | null; label_key: string | null };
export type Relabelled = { label: string; merchant: string | null; label_key: string };

/** Le libellé d'une opération sans sa ligne de change ; le marchand que nomme la banque quand il ne reste rien. */
export function plainLabel(label: string, bankLabel: string | null | undefined): string {
  if (!fxLine(label)) return label;
  const rest = withoutFx(label).replace(/\s+/g, " ").trim();
  if (/[\p{L}\p{N}]/u.test(rest)) return rest;
  const head = bankLabel ? bankHeadline(bankLabel) : "";
  return head && !fxOnly(head) ? historyLabel(head).slice(0, 512) : label;
}

/**
 * Ce que l'opération devrait porter — son libellé, son nom, sa clé —, ou null si elle le porte déjà. Rejouée sur ce
 * qu'elle rend, elle ne change plus rien.
 */
export function relabelled(t: Labelled): Relabelled | null {
  const merchant = noName(t.merchant) ? null : t.merchant;
  const label = plainLabel(t.label, t.bank_label);
  const label_key = labelKey(label, merchant);
  return label === t.label && merchant === t.merchant && label_key === (t.label_key ?? "") ? null : { label, merchant, label_key };
}
