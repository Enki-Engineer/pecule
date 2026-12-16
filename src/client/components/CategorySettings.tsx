import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Pencil, Plus, Search } from "lucide-react";
import { api, useAiReady, useCategories, type Category } from "../api.ts";
import { usageOf, useCategoryUsage } from "../api-categories.ts";
import { askAssistant } from "../assistantBus.ts";
import { cn } from "../cn.ts";
import { dateFr } from "../format.ts";
import { AddButton, Card, RowChevron } from "./ui.tsx";
import { CategorySheet, PosteSheet } from "./CategorySheet.tsx";
import { CATEGORY_KIND_INFO, postes } from "../../lib/categories.ts";
import { groupByPoste, searchGroups, type PosteGroup } from "../../lib/category-groups.ts";
import { t, td, tn } from "../../lib/i18n.ts";

/*
 * Réglages → Classement → « Catégories » : le référentiel du foyer, poste par poste, tenu à la main — ajouter une
 * catégorie, la corriger, la retirer quand plus rien n'y est classé, renommer un poste (`CategorySheet.tsx`) — et ce
 * que la dernière mise à jour de Pécule y a changé d'elle-même (src/lib/starter-update.ts) : catégories ajoutées,
 * noms revus, opérations que les règles des nouvelles catégories ont reclassées. L'assistant sait faire les mêmes
 * gestes ; rien ici ne l'attend.
 */

type Update = { at: string; added?: string[]; renamed?: { from: string; to: string }[]; moved?: number };

/** Ce qui s'ouvre par-dessus la liste : une catégorie à ajouter (dans un poste, au besoin), une à corriger, un poste à renommer. */
type Open = { what: "new"; poste?: string } | { what: "edit"; id: string } | { what: "poste"; poste: string } | null;

/** Un poste et ses catégories : replié, il les nomme sur une ligne ; déplié, chacune ouvre sa fiche. */
function PosteBlock({ group, open, onToggle, onOpen }: { group: PosteGroup<Category>; open: boolean; onToggle: () => void; onOpen: (o: Open) => void }) {
  const usage = useCategoryUsage().data?.usage;
  // Un vrai poste se renomme et reçoit des catégories ; une catégorie restée sans poste n'a que sa fiche.
  const real = group.list.every((c) => c.poste === group.poste);
  const kind = postes(group.list)[0]?.kind;
  return (
    <div data-poste={group.poste}>
      <button type="button" onClick={onToggle} aria-expanded={open} className="press flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-bg">
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-medium">{td(group.poste)}</span>
          {!open && <span className="block truncate text-xs text-muted">{group.list.map((c) => td(c.name)).join(" · ")}</span>}
        </span>
        <span className="shrink-0 text-xs text-muted">{tn("{n} catégorie", "{n} catégories", group.list.length)}</span>
        <ChevronDown size={16} aria-hidden className={cn("shrink-0 text-muted transition-transform motion-reduce:transition-none", open && "rotate-180")} />
      </button>
      {open && (
        <div className="border-t border-line bg-bg/40 pb-1">
          <ul className="divide-y divide-line">
            {group.list.map((c) => {
              const use = usageOf(usage, c.id);
              const carried = use.operations + use.aside;
              return (
                <li key={c.id}>
                  <button type="button" onClick={() => onOpen({ what: "edit", id: c.id })} className="group press flex w-full items-center gap-3 py-2.5 pl-6 pr-4 text-left hover:bg-card" data-category={c.id}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px]">{td(c.name)}</span>
                      {c.description && <span className="block truncate text-xs text-muted">{td(c.description)}</span>}
                    </span>
                    <span className="shrink-0 text-right text-xs text-muted">
                      {kind && c.kind !== kind && <span className="block">{t(CATEGORY_KIND_INFO[c.kind].label)}</span>}
                      {usage && <span className="tnum block">{carried ? tn("{n} opération", "{n} opérations", carried) : t("aucune opération")}</span>}
                    </span>
                    <RowChevron />
                  </button>
                </li>
              );
            })}
          </ul>
          {real && (
            <div className="flex flex-wrap gap-x-5 gap-y-1 border-t border-line py-2.5 pl-6 pr-4 text-[13px] font-medium text-accent">
              <button type="button" onClick={() => onOpen({ what: "new", poste: group.poste })} className="press inline-flex items-center gap-1 underline-offset-2 hover:underline">
                <Plus size={14} aria-hidden /> {t("Ajouter une catégorie à ce poste")}
              </button>
              <button type="button" onClick={() => onOpen({ what: "poste", poste: group.poste })} className="press inline-flex items-center gap-1 underline-offset-2 hover:underline">
                <Pencil size={13} aria-hidden /> {t("Renommer le poste")}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function CategorySettings() {
  const categories = useCategories();
  const ai = useAiReady();
  const changed = useQuery({ queryKey: ["category-update"], queryFn: () => api<{ update: Update | null }>("/categories/update"), staleTime: 3600_000 });
  const [filter, setFilter] = useState("");
  const [unfolded, setUnfolded] = useState<string[]>([]);
  const [open, setOpen] = useState<Open>(null);
  const all = categories.data?.categories ?? [];
  const groups = searchGroups(groupByPoste(all), filter, td);
  const editing = open?.what === "edit" ? all.find((c) => c.id === open.id) : undefined;
  const update = changed.data?.update ?? null;
  const added = update?.added ?? [];
  const renamed = update?.renamed ?? [];
  const moved = update?.moved ?? 0;
  const toggle = (poste: string) => setUnfolded((list) => (list.includes(poste) ? list.filter((p) => p !== poste) : [...list, poste]));

  return (
    <div className="space-y-2">
      <Card className="p-4">
        <p className="text-sm">{t("Tes opérations se rangent dans des catégories, réunies en postes. Ajoute celles qui te manquent, renomme-les, déplace-les d'un poste à l'autre : c'est le classement de ton foyer.")}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <AddButton label={t("Ajouter une catégorie")} onClick={() => setOpen({ what: "new" })} />
          <label className="flex min-w-0 flex-1 basis-48 items-center gap-2 rounded-lg bg-bg px-3 py-2 ring-1 ring-line">
            <Search size={15} aria-hidden className="shrink-0 text-muted" />
            <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t("Chercher une catégorie…")} aria-label={t("Chercher une catégorie…")} className="w-full min-w-0 bg-transparent text-[16px] outline-none placeholder:text-muted md:text-[14px]" />
          </label>
        </div>
      </Card>
      <Card className="divide-y divide-line overflow-clip">
        {groups.map((g) => (
          <PosteBlock key={g.poste} group={g} open={!!filter.trim() || unfolded.includes(g.poste)} onToggle={() => toggle(g.poste)} onOpen={setOpen} />
        ))}
        {groups.length === 0 && all.length > 0 && <p className="px-4 py-3 text-sm text-muted">{t("Aucune catégorie ne correspond.")}</p>}
      </Card>
      {update && (added.length > 0 || renamed.length > 0) && (
        <Card className="p-4 text-sm">
          <p className="font-medium">{t("Ce que la mise à jour du {date} a changé", { date: dateFr(update.at) })}</p>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-muted">
            {added.length > 0 && <li>{tn("{n} catégorie ajoutée : {noms}", "{n} catégories ajoutées : {noms}", added.length, { n: added.length, noms: added.map((name) => td(name)).join(", ") })}</li>}
            {renamed.length > 0 && <li>{tn("{n} nom revu : {noms}", "{n} noms revus : {noms}", renamed.length, { n: renamed.length, noms: renamed.map((r) => td(r.to)).join(", ") })}</li>}
            {moved > 0 && <li>{tn("{n} opération a rejoint une nouvelle catégorie, reconnue par ses règles", "{n} opérations ont rejoint une nouvelle catégorie, reconnues par ses règles", moved)}</li>}
          </ul>
          <p className="mt-2 text-xs text-muted">{t("Un nom que tu avais changé et un classement fait à la main n'ont pas bougé.")}</p>
        </Card>
      )}
      {ai && (
        <p className="px-1 text-xs text-muted">
          {t("L'assistant sait aussi le faire, si tu préfères le lui dire en une phrase.")}{" "}
          <button type="button" onClick={() => askAssistant(t("Crée une catégorie « … » dans le poste « … »"))} className="font-medium text-accent underline-offset-2 hover:underline">
            {t("Demander à l'assistant")}
          </button>
        </p>
      )}
      {open?.what === "new" && <CategorySheet key={`new:${open.poste ?? ""}`} poste={open.poste} suggest={groups.length === 0 ? filter : undefined} onClose={() => setOpen(null)} />}
      {editing && <CategorySheet key={editing.id} category={editing} onClose={() => setOpen(null)} />}
      {open?.what === "poste" && <PosteSheet key={open.poste} poste={open.poste} onClose={() => setOpen(null)} />}
    </div>
  );
}
