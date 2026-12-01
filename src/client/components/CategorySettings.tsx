import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { api, useCategories } from "../api.ts";
import { askAssistant } from "../assistantBus.ts";
import { dateFr } from "../format.ts";
import { Card } from "./ui.tsx";
import { Disclosure } from "./SettingsSection.tsx";
import { groupByPoste } from "../../lib/category-groups.ts";
import { t, td, tn } from "../../lib/i18n.ts";

/*
 * Réglages → Classement → « Catégories » : le référentiel du foyer, poste par poste, et ce que la dernière mise à
 * jour de Pécule y a changé d'elle-même (src/lib/starter-update.ts) : catégories ajoutées, noms revus, opérations
 * que les règles des nouvelles catégories ont reclassées. Le reste se demande à l'assistant.
 */

type Update = { at: string; added?: string[]; renamed?: { from: string; to: string }[]; moved?: number };

/** « Il manque une catégorie ? » : au pied d'une liste de catégories, le chemin vers le référentiel du foyer. */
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
  const categories = useCategories();
  const changed = useQuery({ queryKey: ["category-update"], queryFn: () => api<{ update: Update | null }>("/categories/update"), staleTime: 3600_000 });
  const groups = groupByPoste(categories.data?.categories ?? []);
  const update = changed.data?.update ?? null;
  const added = update?.added ?? [];
  const renamed = update?.renamed ?? [];
  const moved = update?.moved ?? 0;

  return (
    <div className="space-y-2">
      <Card className="px-4 py-3">
        <p className="text-sm">{tn("{n} poste : {noms}", "{n} postes : {noms}", groups.length, { n: groups.length, noms: groups.map((g) => td(g.poste)).join(", ") })}</p>
        <div className="mt-2">
          <Disclosure show={t("Voir les catégories de chaque poste")} hide={t("Masquer les catégories")}>
            <div className="divide-y divide-line">
              {groups.map((g) => (
                <div key={g.poste} className="py-2.5 text-sm">
                  <p className="font-medium">{td(g.poste)}</p>
                  <p className="text-muted">{g.list.map((c) => td(c.name)).join(" · ")}</p>
                </div>
              ))}
            </div>
          </Disclosure>
        </div>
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
      <p className="px-1 text-xs text-muted">
        {t("Renommer une catégorie, la déplacer vers un autre poste ou en créer une autre se demande à l'assistant.")}{" "}
        <button type="button" onClick={() => askAssistant(t("Crée une catégorie « … » dans le poste « … »"))} className="font-medium text-accent underline-offset-2 hover:underline">
          {t("Demander à l'assistant")}
        </button>
      </p>
    </div>
  );
}
