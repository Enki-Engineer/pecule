import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, Check, Copy, MessageSquare, MoreHorizontal, PanelRight, Shapes, Store, Tag } from "lucide-react";
import { toast } from "sonner";
import { api, queryClient, useSuggestions, type Transaction } from "../api.ts";
import { ActionRow, Sheet } from "./ui.tsx";
import { SwipeReveal } from "./SwipeReveal.tsx";
import { undoToast } from "../undo.ts";
import { askAssistant } from "../assistantBus.ts";
import { txTitle } from "../../lib/labels.ts";
import { operationEntity } from "../txInfo.ts";
import { merchantName, NATURE_LABELS, natureOf } from "../../lib/nature.ts";
import { dateFr, money, monthLabel, plainMoney } from "../format.ts";
import { t as tr, td, tk } from "../../lib/i18n.ts";

/*
 * Ligne d'opération (iPhone) avec gestes (SwipeReveal) : balayer vers la gauche révèle « Classer dans [suggestion] »
 * et « Plus » (balayage complet = classer tout de suite) ; appui long = menu d'actions — les mêmes que le clic droit
 * d'une ligne sur ordinateur : ouvrir, filtrer la liste sur ce que porte la ligne, demander à l'assistant, copier.
 */

const REVEAL = 168;

export function SwipeTxRow({
  t,
  children,
  onOpen,
  onSearch,
  onFilter,
}: {
  t: Transaction;
  children: ReactNode;
  onOpen: () => void;
  onSearch: (q: string) => void;
  /** Filtrer la liste : paramètre de l'adresse → valeur, null pour le retirer. */
  onFilter: (patch: Record<string, string | null>) => void;
}) {
  // La ligne est ouverte sur ses actions (balayage) : de quoi demander sa suggestion de classement.
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const sg = useSuggestions(open || menu ? t.id : null);
  const first = sg.data?.suggestions[0];
  const nature = natureOf(t.label, Number(t.amount));

  async function classify(categoryId: string, name: string) {
    try {
      const r = await api<{ undoId?: string }>(`/transactions/${encodeURIComponent(t.id)}`, { method: "PATCH", json: { categoryId } });
      undoToast(tr("Classée dans « {nom} »", { nom: td(name) }), r.undoId);
      void queryClient.invalidateQueries();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tr("Classement impossible"));
    }
  }

  return (
    <>
      <SwipeReveal
        width={REVEAL}
        blocked={menu}
        onOpenChange={setOpen}
        onLongPress={() => setMenu(true)}
        // Balayage complet = classer tout de suite, s'il y a une suggestion ; sinon la ligne reste ouverte.
        onFull={() => (first ? void classify(first.categoryId, first.name) : false)}
        actions={(close) => (
          <>
            <button
              type="button"
              onClick={() => {
                if (!first) return;
                close();
                void classify(first.categoryId, first.name);
              }}
              className="flex flex-1 flex-col items-center justify-center gap-0.5 bg-accent px-2 text-[11px] font-semibold text-white"
            >
              <Check size={18} />
              <span className="line-clamp-2 text-center leading-tight">{first ? td(first.name) : sg.isLoading ? "…" : tr("Classer")}</span>
            </button>
            <button type="button" onClick={() => (close(), setMenu(true))} className="flex w-16 flex-col items-center justify-center gap-0.5 bg-ink/80 text-[11px] font-semibold text-white">
              <MoreHorizontal size={18} />
              {tr("Plus")}
            </button>
          </>
        )}
      >
        {children}
      </SwipeReveal>
      {menu &&
        createPortal(
          <Sheet open onClose={() => setMenu(false)} title={txTitle(t)}>
            <p className="-mt-1 mb-3 text-sm text-muted">
              {dateFr(t.date)} · {money(Number(t.amount))} · {td(t.category_name ?? tk("À classer"))}
            </p>
            {(sg.data?.suggestions.length ?? 0) > 0 && (
              <div className="mb-3 grid gap-2">
                {sg.data!.suggestions.map((s) => (
                  <ActionRow key={s.categoryId} icon={<Check size={17} />} label={tr("Classer dans « {nom} »", { nom: td(s.name) })} hint={s.reason} onClick={() => (setMenu(false), classify(s.categoryId, s.name))} accent />
                ))}
              </div>
            )}
            <div className="card mb-3 overflow-hidden">
              <ActionRow icon={<PanelRight size={17} />} label={tr("Ouvrir la fiche")} onClick={() => (setMenu(false), onOpen())} />
            </div>
            {/* Filtrer la liste sur ce que porte la ligne : son marchand, sa catégorie, sa nature, son mois. */}
            <div className="card mb-3 divide-y divide-line overflow-hidden">
              <ActionRow icon={<Store size={17} />} label={tr("Opérations « {nom} »", { nom: merchantName(t.label, t.merchant).slice(0, 30) })} onClick={() => (setMenu(false), onSearch(merchantName(t.label, t.merchant)))} />
              {t.category_id && <ActionRow icon={<Tag size={17} />} label={tr("Catégorie : {nom}", { nom: td(t.category_name) ?? "—" })} onClick={() => (setMenu(false), onFilter({ categorie: t.category_id, poste: null }))} />}
              <ActionRow icon={<Shapes size={17} />} label={tr("Nature : {nom}", { nom: NATURE_LABELS[nature] })} onClick={() => (setMenu(false), onFilter({ nature }))} />
              <ActionRow icon={<CalendarDays size={17} />} label={tr("Mois : {mois}", { mois: monthLabel(t.date.slice(0, 7)) })} onClick={() => (setMenu(false), onFilter({ mois: t.date.slice(0, 7) }))} />
            </div>
            <div className="card divide-y divide-line overflow-hidden">
              <ActionRow
                icon={<MessageSquare size={17} />}
                label={tr("Demander à l'assistant")}
                onClick={() => (setMenu(false), askAssistant(tr("Que peux-tu me dire sur l'opération « {titre} » du {date} ({montant}) ?", { titre: txTitle(t), date: dateFr(t.date), montant: plainMoney(Number(t.amount)) }), operationEntity(t)))}
              />
              <ActionRow icon={<Copy size={17} />} label={tr("Copier le libellé")} onClick={() => (setMenu(false), void navigator.clipboard.writeText(t.label).then(() => toast.success(tr("Libellé copié"))))} />
            </div>
          </Sheet>,
          document.body,
        )}
    </>
  );
}
