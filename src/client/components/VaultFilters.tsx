import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { Card, Sheet } from "./ui.tsx";
import { ChoiceRow, Pill } from "./OpsFilters.tsx";
import { ContextMenu, useContextMenu } from "./ContextMenu.tsx";
import { cn } from "../cn.ts";
import { DOMAIN_LABELS, KIND_LABELS, TOPIC_LABELS } from "../../lib/documents.ts";
import { NO_YEAR, facetChoices, labelOrder, yearChoices, type Facets, type VaultFilters, type VaultOrder, type VaultSortKey } from "../../lib/vault.ts";
import { activeFirst } from "../../lib/ops-filters.ts";
import { locale, t, tk, tn } from "../../lib/i18n.ts";

/*
 * La barre des filtres du Coffre : une rangée de pastilles, la même sur ordinateur et sur téléphone. Une pastille au
 * repos dit son nom ; celle qui filtre écrit sa valeur, et sa croix la retire. Un choix s'ouvre en menu sous sa
 * pastille sur ordinateur, dans une feuille sur téléphone, et chaque valeur y dit combien de documents elle garde —
 * dans la recherche et les filtres en cours (`facetCounts`, src/lib/vault.ts). Ne sont proposés que les choix qui ont
 * des documents. Là où la liste n'a pas d'en-têtes à cliquer, la dernière pastille choisit le tri. Sur ordinateur les
 * pastilles passent à la ligne, toutes en vue ; sur téléphone la rangée défile de côté, sous le pouce.
 */

/** Ce qu'un choix change dans l'adresse de l'écran : paramètre → valeur, null pour le retirer. */
type Patch = Record<string, string | null>;

/** Les pastilles, dans l'ordre où elles sont proposées ; les six premières portent le nom de leur paramètre dans l'adresse. */
const KEYS = ["domaine", "type", "annee", "nature", "echeance", "prive", "tri"] as const;
type Key = (typeof KEYS)[number];
type Listed = "domaine" | "type" | "nature" | "annee";
type Choice = { value: string; label: string; count: number };

const NONE: Facets = { total: 0, domains: {}, kinds: {}, topics: {}, years: {}, due: 0, mine: 0 };

/** Les tris proposés par la barre, du plus courant au plus rare. */
const SORTS: { order: VaultOrder; label: string }[] = [
  { order: { key: "date", dir: "desc" }, label: tk("Les plus récents") },
  { order: { key: "date", dir: "asc" }, label: tk("Les plus anciens") },
  { order: { key: "title", dir: "asc" }, label: tk("Titre, de A à Z") },
  { order: { key: "kind", dir: "asc" }, label: tk("Par type") },
  { order: { key: "expires", dir: "asc" }, label: tk("Échéance la plus proche") },
];
const same = (a: VaultOrder | null, b: VaultOrder | null) => a?.key === b?.key && a?.dir === b?.dir;

/** Le nom d'un tri : celui de la liste, sinon sa colonne et son sens (un tri choisi par un en-tête du tableau). */
function sortName(order: VaultOrder): string {
  const known = SORTS.find((s) => same(s.order, order));
  if (known) return t(known.label);
  const columns: Record<VaultSortKey, string> = { date: t("Date"), title: t("Document"), kind: t("Type"), domain: t("Domaine"), entity: t("Rattaché à"), expires: t("Échéance") };
  return `${columns[order.key]} ${order.dir === "asc" ? "↑" : "↓"}`;
}

export type VaultSorting = {
  /** Le tri que le membre a choisi ; nul : celui que la liste prend d'elle-même. */
  chosen: VaultOrder | null;
  /** Le tri en vigueur ; nul : la pertinence, pendant une recherche. */
  shown: VaultOrder | null;
  searching: boolean;
  onChange: (order: VaultOrder | null) => void;
};

export function VaultFilterBar({
  filters,
  facets,
  sort,
  onChange,
  popover,
  className,
}: {
  filters: VaultFilters;
  /** Les comptes de chaque filtre ; absents tant que le serveur n'a pas répondu. */
  facets: Facets | undefined;
  /** Le tri, là où la liste n'a pas d'en-têtes à cliquer. */
  sort?: VaultSorting;
  onChange: (patch: Patch) => void;
  /** Ordinateur : un choix s'ouvre en menu sous sa pastille, et la rangée passe à la ligne. Téléphone : dans une feuille, la rangée défile, et ce qui filtre passe en tête. */
  popover: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState<Listed | "tri" | null>(null);
  const menu = useContextMenu();
  const row = useRef<HTMLDivElement>(null);
  const counts = facets ?? NONE;

  const named = (labels: Record<string, string>) => (c: { value: string; count: number }) => ({ ...c, label: labels[c.value] ?? c.value });
  const lists: Record<Listed, Choice[]> = {
    domaine: facetChoices(Object.keys(DOMAIN_LABELS), counts.domains, filters.domain).map(named(DOMAIN_LABELS)),
    type: facetChoices(labelOrder(KIND_LABELS, locale()), counts.kinds, filters.kind).map(named(KIND_LABELS)),
    nature: facetChoices(Object.keys(TOPIC_LABELS), counts.topics, filters.topic).map(named(TOPIC_LABELS)),
    annee: yearChoices(counts.years, filters.year).map((c) => ({ ...c, label: c.value === NO_YEAR ? t("Sans date") : c.value })),
  };
  const current: Record<Listed, string | undefined> = { domaine: filters.domain, type: filters.kind, nature: filters.topic, annee: filters.year };
  const label = (k: Listed) => lists[k].find((c) => c.value === current[k])?.label ?? current[k] ?? null;

  // Ce que chaque pastille écrit ; null : elle ne filtre pas.
  const values: Record<Key, string | null> = {
    domaine: label("domaine"),
    type: label("type"),
    nature: label("nature"),
    annee: label("annee"),
    echeance: filters.due ? t("Échéance à venir") : null,
    prive: filters.mine ? t("Privés") : null,
    tri: sort?.chosen ? sortName(sort.chosen) : null,
  };
  const names: Record<Key, string> = { domaine: t("Domaine"), type: t("Type"), nature: t("Nature du contrat"), annee: t("Année"), echeance: t("Échéance à venir"), prive: t("Privés"), tri: t("Tri") };
  // Une pastille n'est proposée que si elle a de quoi filtrer — ou si elle filtre déjà (arrivée par un lien).
  const offered: Record<Key, boolean> = {
    domaine: !facets || lists.domaine.length > 0,
    type: !facets || lists.type.length > 0,
    nature: lists.nature.length > 0,
    annee: !facets || lists.annee.length > 0,
    echeance: counts.due > 0 || !!filters.due,
    prive: counts.mine > 0 || !!filters.mine,
    tri: !!sort,
  };
  const shown = KEYS.filter((k) => offered[k]);
  const order = popover ? shown : activeFirst(shown, (k) => values[k] != null);

  // Un filtre posé ou retiré : la rangée revient à son début, là où sont les filtres en cours.
  const orderKey = order.join();
  useEffect(() => {
    row.current?.scrollTo({ left: 0 });
  }, [orderKey]);

  const sorts: { order: VaultOrder | null; label: string }[] = sort ? [...(sort.searching ? [{ order: null, label: t("Pertinence") }] : []), ...SORTS.map((s) => ({ order: s.order, label: t(s.label) }))] : [];
  const tick = <Check size={14} className="text-accent" aria-hidden />;

  const choose = (k: Listed | "tri", el: Element) => {
    if (!popover) return setOpen(k);
    if (k === "tri")
      return menu.openAt(
        el,
        sorts.map((s) => ({ label: s.label, icon: same(s.order, sort!.shown) ? tick : undefined, onSelect: () => sort!.onChange(s.order) })),
      );
    menu.openAt(
      el,
      lists[k].map((c) => ({ label: c.label, hint: String(c.count), icon: c.value === current[k] ? tick : undefined, onSelect: () => onChange({ [k]: c.value === current[k] ? null : c.value }) })),
    );
  };
  const pick = (patch: Patch) => {
    onChange(patch);
    setOpen(null);
  };

  return (
    <>
      <div ref={row} role="group" aria-label={t("Filtres")} className={cn("flex items-center gap-2", popover ? "flex-wrap" : "overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", className)}>
        {order.map((k) =>
          k === "echeance" || k === "prive" ? (
            <Pill key={k} name={names[k]} value={values[k]} onTap={() => onChange({ [k]: values[k] ? null : "1" })} onClear={() => onChange({ [k]: null })} />
          ) : (
            <Pill key={k} name={names[k]} value={values[k]} choice onTap={(e) => choose(k, e.currentTarget)} onClear={() => (k === "tri" ? sort?.onChange(null) : onChange({ [k]: null }))} />
          ),
        )}
      </div>
      <ContextMenu menu={menu.menu} onClose={menu.close} />
      {open && open !== "tri" && (
        <Sheet open onClose={() => setOpen(null)} title={names[open]}>
          <Card className="divide-y divide-line">
            {lists[open].map((c) => (
              <ChoiceRow key={c.value} label={c.label} hint={tn("{n} document", "{n} documents", c.count, { n: c.count })} selected={c.value === current[open]} onClick={() => pick({ [open]: c.value === current[open] ? null : c.value })} />
            ))}
          </Card>
        </Sheet>
      )}
      {open === "tri" && sort && (
        <Sheet open onClose={() => setOpen(null)} title={t("Trier")}>
          <Card className="divide-y divide-line">
            {sorts.map((s) => (
              <ChoiceRow
                key={s.label}
                label={s.label}
                selected={same(s.order, sort.shown)}
                onClick={() => {
                  sort.onChange(s.order);
                  setOpen(null);
                }}
              />
            ))}
          </Card>
        </Sheet>
      )}
    </>
  );
}
