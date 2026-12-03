import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "../api.ts";
import { ask, ICON_BUTTON } from "./Ask.tsx";
import { Section } from "./SettingsSection.tsx";
import { Card } from "./ui.tsx";
import { t, td, tn } from "../../lib/i18n.ts";

type Rule = { id: number; pattern: string; category_name: string };
/** Ce que la liste montre d'emblée : au-delà, « Voir les n règles » les donne toutes, dans la page. */
const FIRST = 20;

/**
 * Réglages → Classement → « Règles de classement » : les libellés que Pécule classe de lui-même, et la catégorie de
 * chacun. On y cherche un libellé ou une catégorie ; la liste montre vingt règles, puis toutes à la demande — dans
 * la page, sans cadre qui défile dans la page. La corbeille retire une règle, après une question.
 */
export function RulesSettings() {
  const qc = useQueryClient();
  const rules = useQuery({ queryKey: ["rules"], queryFn: () => api<{ rules: Rule[] }>("/rules") });
  const [filter, setFilter] = useState("");
  const [all, setAll] = useState(false);
  const list = rules.data?.rules ?? [];
  const q = filter.trim().toLowerCase();
  const found = q ? list.filter((r) => `${r.pattern} ${r.category_name} ${td(r.category_name)}`.toLowerCase().includes(q)) : list;
  const shown = all ? found : found.slice(0, FIRST);

  async function remove(r: Rule) {
    if (!(await ask(t("Supprimer la règle « {texte} » ? Les opérations déjà classées gardent leur catégorie ; les prochaines ne seront plus classées par elle.", { texte: r.pattern }), { action: t("Supprimer"), danger: true }))) return;
    try {
      await api(`/rules/${r.id}`, { method: "DELETE" });
      await qc.invalidateQueries({ queryKey: ["rules"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Suppression impossible"));
    }
  }

  return (
    <Section id="regles" title={t("Règles de classement ({n})", { n: list.length })} scope="foyer">
      <label className="card mb-2 flex items-center gap-2 px-4 py-2.5">
        <Search size={16} className="text-muted" />
        <input
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setAll(false);
          }}
          placeholder={t("Chercher un libellé ou une catégorie…")}
          aria-label={t("Chercher un libellé ou une catégorie…")}
          className="w-full bg-transparent text-[16px] outline-none placeholder:text-muted"
        />
      </label>
      <Card className="divide-y divide-line">
        {shown.map((r) => (
          <div key={r.id} className="flex items-center justify-between gap-3 py-1 pl-4 pr-1.5 text-sm">
            {/* Côte à côte tant qu'ils tiennent ; sinon la catégorie passe sous le libellé — sur un téléphone, un long
                nom de catégorie ne laissait rien au libellé et poussait la corbeille hors de la carte. */}
            <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3">
              <span className="min-w-0 truncate">{t("« {texte} »", { texte: r.pattern })}</span>
              <span className="min-w-0 truncate text-muted">{td(r.category_name)}</span>
            </div>
            <button type="button" className={ICON_BUTTON} aria-label={t("Supprimer la règle")} title={t("Supprimer la règle")} onClick={() => void remove(r)}>
              <Trash2 size={15} />
            </button>
          </div>
        ))}
        {rules.data && !found.length && <div className="px-4 py-3 text-sm text-muted">{q ? t("Aucune règle ne correspond.") : t("Aucune règle pour l'instant : Pécule en crée une quand tu classes une opération en cochant sa case de règle.")}</div>}
      </Card>
      {found.length > FIRST && (
        <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all} className="press mt-2 px-1 text-[13.5px] font-medium text-accent">
          {all ? t("N'en montrer que vingt") : tn("Voir la règle", "Voir les {n} règles", found.length, { n: found.length })}
        </button>
      )}
    </Section>
  );
}
