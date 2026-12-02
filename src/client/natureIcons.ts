import { ArrowDownLeft, ArrowLeftRight, Banknote, CreditCard, Landmark, Repeat, Send, Undo2, type LucideIcon } from "lucide-react";
import type { Nature } from "../lib/nature.ts";
import { tk } from "../lib/i18n.ts";

/* La nature d'une opération se reconnaît à son icône : colonne du tableau des opérations, choix du filtre sur téléphone. */
export const NATURE_ICONS: Record<Nature, LucideIcon> = {
  carte: CreditCard,
  prelevement: Repeat,
  virement: Send,
  retrait: Banknote,
  frais: Landmark,
  interne: ArrowLeftRight,
  remboursement: Undo2,
  entree: ArrowDownLeft,
};

/** Nom court d'une nature, au singulier (à rendre par `t()`) : colonne du tableau des opérations, mouvement attendu d'un compte. */
export const NATURE_SHORT: Record<Nature, string> = {
  carte: tk("Carte"),
  prelevement: tk("Prélèvement"),
  virement: tk("Virement"),
  retrait: tk("Espèces"),
  frais: tk("Frais"),
  interne: tk("Interne"),
  remboursement: tk("Remboursement"),
  entree: tk("Entrée##nature"),
};
