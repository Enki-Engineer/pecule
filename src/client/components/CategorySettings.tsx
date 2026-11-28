import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { PencilLine, Plus, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { api, useCategories } from "../api.ts";
import { askAssistant } from "../assistantBus.ts";
import { undoToast } from "../undo.ts";
import { Card, InfoTip } from "./ui.tsx";
import { groupByPoste } from "../../lib/category-groups.ts";
import { t, td, tn } from "../../lib/i18n.ts";

/*
 * Réglages → Classement → « Catégories » : le référentiel du foyer, poste par poste, et ce que Pécule propose depuis
 * son installation (src/lib/starter-proposals.ts) : des catégories qu'il n'a pas, des noms revus. Rien ne s'écrit
 * sans le geste du membre : chaque ligne dit, avant, ce qu'elle change — le poste rejoint et le nombre d'opérations
 * que ses règles lui amènent, ou le nom remplacé ; « Annuler » défait.
 */

type Proposal = { id: string; name: string; poste: string; newPoste: boolean; rules: number; moves: number };
type Rename = { kind: "categorie"; id: string; from: string; to: string } | { kind: "poste"; from: string; to: string };

/** « Il manque une catégorie ? » : au pied d'une liste de catégories, le chemin vers celles que Pécule propose. */
export function MissingCategory() {
  return (
    <p className="px-1 text-xs text-muted">
      {t("Il manque une catégorie ?")}{" "}
      <Link to="/reglages/classement#categories" className="font-medium text-accent underline-offset-2 hover:underline">
        {t("Voir les catégories du foyer")}
      </Link>
    </p>
  );
}

export function CategorySettings() {
  const qc = useQueryClient();
  const categories = useCategories();
  const proposed = useQuery({ queryKey: ["category-proposals"], queryFn: () => api<{ proposals: Proposal[]; renames?: Rename[] }>("/categories/proposals") });
  const [busy, setBusy] = useState(false);
  const groups = groupByPoste(categories.data?.categories ?? []);
  const proposals = proposed.data?.proposals ?? [];
  const renames = proposed.data?.renames ?? [];

  async function add(p: Proposal) {
    setBusy(true);
    try {
      const r = await api<{ moves: number; undoId?: string }>(`/categories/proposals/${encodeURIComponent(p.id)}`, { method: "POST" });
      // Le référentiel, les règles et, s'il y en a, les opérations reclassées : tous les écrans se relisent.
      await qc.invalidateQueries();
      const nom = td(p.name);
      undoToast(r.moves ? tn("« {nom} » ajoutée · {n} opération reclassée", "« {nom} » ajoutée · {n} opérations reclassées", r.moves, { n: r.moves, nom }) : t("« {nom} » ajoutée", { nom }), r.undoId);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Ajout impossible"));
    } finally {
      setBusy(false);
    }
  }

  async function rename(r: Rename) {
    setBusy(true);
    try {
      const done = await api<{ undoId?: string }>("/categories/renames", { method: "POST", json: r.kind === "categorie" ? { category: r.id } : { poste: r.to } });
      await qc.invalidateQueries();
      undoToast(t("Renommé : « {nom} »", { nom: td(r.to) }), done.undoId);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Renommage impossible"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      {proposals.length > 0 && (
        <Card className="p-4">
          <p className="flex items-center gap-1.5 text-[15px] font-semibold">
            <Sparkles size={15} className="text-accent" /> {t("Catégories proposées")}
          </p>
          <p className="mt-1 text-sm text-muted">{t("Des catégories courantes que ton foyer n'a pas encore. Ajoute celles qui te servent : chacune rejoint son poste, avec ses règles de classement.")}</p>
          <ul className="mt-2 divide-y divide-line">
            {proposals.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium">{td(p.name)}</span>
                  <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
                    <span>{p.newPoste ? t("{poste} (nouveau poste)", { poste: td(p.poste) }) : td(p.poste)}</span>
                    {p.moves > 0 && (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap text-ink">
                        {tn("{n} opération la rejoindra", "{n} opérations la rejoindront", p.moves)}
                        <InfoTip text={t("Les opérations que ses règles reconnaissent : celles qui n'avaient pas de catégorie, et celles qu'une règle de départ avait rangées ailleurs. Un classement fait à la main ne bouge pas.")} />
                      </span>
                    )}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => add(p)}
                  aria-label={t("Ajouter la catégorie « {nom} »", { nom: td(p.name) })}
                  className="press inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold ring-1 ring-line hover:bg-bg disabled:opacity-50"
                >
                  <Plus size={15} /> {t("Ajouter")}
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {renames.length > 0 && (
        <Card className="p-4">
          <p className="flex items-center gap-1.5 text-[15px] font-semibold">
            <PencilLine size={15} className="text-accent" /> {t("Noms revus")}
          </p>
          <p className="mt-1 text-sm text-muted">{t("Des noms plus clairs que ceux de ton installation. Seul le nom change : opérations, règles et enveloppes restent en place.")}</p>
          <ul className="mt-2 divide-y divide-line">
            {renames.map((r) => (
              <li key={r.kind === "categorie" ? r.id : `poste:${r.to}`} className="flex items-center gap-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium">{td(r.to)}</span>
                  <span className="block text-xs text-muted">{r.kind === "poste" ? t("Poste · au lieu de « {nom} »", { nom: td(r.from) }) : t("Au lieu de « {nom} »", { nom: td(r.from) })}</span>
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => rename(r)}
                  aria-label={t("Renommer « {ancien} » en « {nouveau} »", { ancien: td(r.from), nouveau: td(r.to) })}
                  className="press inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold ring-1 ring-line hover:bg-bg disabled:opacity-50"
                >
                  {t("Renommer")}
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card className="max-h-[24rem] divide-y divide-line overflow-y-auto">
        {groups.map((g) => (
          <div key={g.poste} className="px-4 py-2.5 text-sm">
            <p className="font-medium">{td(g.poste)}</p>
            <p className="text-muted">{g.list.map((c) => td(c.name)).join(" · ")}</p>
          </div>
        ))}
      </Card>
      <p className="px-1 text-xs text-muted">
        {t("Renommer une catégorie, la déplacer vers un autre poste ou en créer une autre se demande à l'assistant.")}{" "}
        <button type="button" onClick={() => askAssistant(t("Crée une catégorie « … » dans le poste « … »"))} className="font-medium text-accent underline-offset-2 hover:underline">
          {t("Demander à l'assistant")}
        </button>
      </p>
    </div>
  );
}
