import { Banknote, Calculator, ClipboardCheck, FileSignature, FileSpreadsheet, FileText, HandCoins, Image, KeyRound, Landmark, ListOrdered, Megaphone, NotebookPen, Receipt, Scale, ShieldCheck, Stamp, StickyNote, type LucideIcon } from "lucide-react";

/*
 * L'icône d'un document du coffre : celle de son type. Dans une liste, toutes les lignes portaient la même feuille ;
 * un bail, un relevé, un avis d'impôt se reconnaissent maintenant avant d'être lus.
 */
const ICONS: Record<string, LucideIcon> = {
  avis_impot: Landmark,
  taxe_fonciere: Landmark,
  fiscal: Landmark,
  contrat: FileSignature,
  bail: KeyRound,
  acte: Stamp,
  statuts: Scale,
  pret: HandCoins,
  assurance: ShieldCheck,
  releve: ListOrdered,
  export: FileSpreadsheet,
  diagnostic: ClipboardCheck,
  devis: Calculator,
  facture: Receipt,
  prospectus: Megaphone,
  bulletin: Banknote,
  fiche: StickyNote,
  note: NotebookPen,
};

/** Icône d'un type de document ; une photo qui n'a pas de type prend celle d'une image. */
export const docIcon = (kind: string, mime?: string | null): LucideIcon => ICONS[kind] ?? (mime?.startsWith("image/") ? Image : FileText);

export function DocIcon({ kind, mime, size = 18 }: { kind: string; mime?: string | null; size?: number }) {
  const Icon = docIcon(kind, mime);
  return (
    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
      <Icon size={size} aria-hidden />
    </span>
  );
}
