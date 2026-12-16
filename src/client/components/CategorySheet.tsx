import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useCategories, type Category } from "../api.ts";
import { createCategory, refreshAll, refreshCategories, removeCategory, renamePoste, updateCategory, usageOf, useCategoryUsage, type CategoryInput } from "../api-categories.ts";
import { ask } from "./Ask.tsx";
import { Field, Segmented, Sheet, SheetActions, sheetCancel, sheetSubmit } from "./ui.tsx";
import { CATEGORY_KIND_INFO, CATEGORY_KINDS, cleanName, DESCRIPTION_MAX, holders, isCategoryKind, knownPoste, nameTaken, postes, removable, validName, type CategoryKind, type CategoryUse } from "../../lib/categories.ts";
import { t, td, tn } from "../../lib/i18n.ts";

/*
 * Le référentiel des catégories, tenu à la main : la fiche d'une catégorie — l'ajouter, la corriger (nom, poste,
 * type, description), la retirer quand plus rien n'y est classé —, celle d'un poste qu'on renomme, et le lien
 * « Il manque une catégorie ? » posé au pied d'une liste de choix, qui ouvre la fiche sur place. Rien ici ne dépend
 * de l'IA ; l'assistant fait les mêmes écritures (`src/server/categories.ts`, règles pures `src/lib/categories.ts`).
 */

/** Dans la liste des postes : « un poste de plus », dont le nom se saisit dessous. Trop court pour être un nom de poste. */
const NEW_POSTE = "+";

const failed = (e: unknown, fallback: string) => toast.error(e instanceof Error ? e.message : fallback);

/** Ce qui retient une catégorie qu'on voudrait retirer, dit ligne par ligne — et où aller le reclasser. */
function HeldBy({ id, use }: { id: string; use: CategoryUse }) {
  const held = holders(use);
  return (
    <div className="rounded-xl bg-card px-4 py-3 text-sm ring-1 ring-line" data-held>
      <p className="font-medium">{t("Elle ne peut pas être retirée tant qu'elle sert :")}</p>
      <ul className="mt-1.5 list-disc space-y-1 pl-5 text-muted">
        {held.includes("operations") && (
          <li>
            {tn("{n} opération y est classée", "{n} opérations y sont classées", use.operations)}
            {" · "}
            <Link to={`/operations?categorie=${encodeURIComponent(id)}`} className="font-medium text-accent underline-offset-2 hover:underline">
              {t("Voir ses opérations")}
            </Link>
          </li>
        )}
        {held.includes("aside") && <li>{tn("{n} opération d'un compte sorti de tes statistiques y est classée", "{n} opérations de comptes sortis de tes statistiques y sont classées", use.aside)}</li>}
        {held.includes("invoices") && <li>{tn("{n} facture a un article classé ici", "{n} factures ont un article classé ici", use.invoices)}</li>}
        {held.includes("envelopes") && <li>{tn("{n} enveloppe du budget porte sur elle", "{n} enveloppes du budget portent sur elle", use.envelopes)}</li>}
        {use.elsewhere && <li>{t("un autre membre du foyer s'en sert pour quelque chose qu'il garde pour lui")}</li>}
      </ul>
      <p className="mt-2 text-xs text-muted">{t("Classe ailleurs ce qui la porte : elle se retirera ensuite d'ici.")}</p>
    </div>
  );
}

/**
 * La fiche d'une catégorie. `category` : celle qu'on corrige — sans elle, on en ajoute une. `suggest` : le nom
 * proposé (ce qu'on cherchait quand elle a manqué) ; `poste` : le poste proposé. `onSaved` : la catégorie ajoutée,
 * pour la choisir aussitôt là d'où l'on vient.
 */
export function CategorySheet({ category, suggest, poste: startPoste, onClose, onSaved }: { category?: Category | null; suggest?: string; poste?: string; onClose: () => void; onSaved?: (c: Category) => void }) {
  const qc = useQueryClient();
  const all = useCategories().data?.categories ?? [];
  const usage = useCategoryUsage(!!category);
  const list = postes(all);
  const [name, setName] = useState(category ? td(category.name) : cleanName(suggest ?? ""));
  const [poste, setPoste] = useState(category?.poste ?? startPoste ?? (list.length ? "" : NEW_POSTE));
  const [typedPoste, setTypedPoste] = useState("");
  const [kind, setKind] = useState<CategoryKind>(category && isCategoryKind(category.kind) ? category.kind : (list.find((p) => p.poste === startPoste)?.kind ?? "depense"));
  // Tant qu'on n'a pas choisi le type soi-même, une catégorie nouvelle prend celui du poste qu'on lui donne.
  const [kindChosen, setKindChosen] = useState(false);
  // La description d'une catégorie de départ se montre dans la langue du membre, comme son nom : elle n'est renvoyée que changée.
  const [description, setDescription] = useState(td(category?.description) ?? "");
  const [busy, setBusy] = useState(false);

  const typed = cleanName(name);
  const target = poste === NEW_POSTE ? cleanName(typedPoste) : poste;
  const taken = validName(typed) ? nameTaken(all, typed, category?.id, td) : undefined;
  const there = list.find((p) => p.poste === poste);
  // Un poste dont les autres catégories sont d'un autre type : permis, mais dit — on s'y trompe vite.
  const odd = there && there.kind !== kind && !(category?.poste === poste && there.count === 1) ? there : null;
  const text = description.trim() || null;

  const patch: Partial<CategoryInput> = {};
  if (category) {
    if (typed !== td(category.name)) patch.name = typed;
    if (target && target !== category.poste) patch.poste = target;
    if (kind !== category.kind) patch.kind = kind;
    if (text !== (td(category.description) || null)) patch.description = text;
  }
  const changed = !category || Object.keys(patch).length > 0;
  const ready = validName(typed) && !taken && (poste === NEW_POSTE ? validName(target) : !!target || (!!category && category.poste === null)) && changed && !busy;
  const use = category ? usageOf(usage.data?.usage, category.id) : null;
  const carried = use ? use.operations + use.aside : 0;

  function choosePoste(value: string) {
    setPoste(value);
    const chosen = list.find((p) => p.poste === value);
    if (!category && !kindChosen && chosen) setKind(chosen.kind);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    try {
      if (category) {
        await updateCategory(category.id, patch);
        await refreshAll(qc);
        toast.success(t("Catégorie enregistrée"));
        onClose();
      } else {
        const { category: made } = await createCategory({ name: typed, poste: target, kind, description: text });
        await refreshCategories(qc);
        toast.success(t("Catégorie « {nom} » ajoutée", { nom: td(made.name) }));
        onClose();
        onSaved?.(made);
      }
    } catch (err) {
      failed(err, t("Enregistrement impossible"));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!category || !use) return;
    const says = [
      t("Retirer la catégorie « {nom} » ? Plus rien n'y est classé : elle quittera les listes de choix.", { nom: td(category.name) }),
      use.rules ? tn("Sa règle de classement part avec elle.", "Ses {n} règles de classement partent avec elle.", use.rules) : null,
      use.commitments ? tn("{n} ligne du budget ne classera plus ses prélèvements ici.", "{n} lignes du budget ne classeront plus leurs prélèvements ici.", use.commitments) : null,
    ].filter((x): x is string => !!x);
    if (!(await ask(says.join(" "), { action: t("Retirer##catégorie"), danger: true }))) return;
    setBusy(true);
    try {
      await removeCategory(category.id);
      await refreshAll(qc);
      toast.success(t("Catégorie « {nom} » retirée", { nom: td(category.name) }));
      onClose();
    } catch (err) {
      // Ce qui la retient a pu changer depuis l'ouverture de la fiche : on relit, et la fiche dit quoi.
      void qc.invalidateQueries({ queryKey: ["category-usage"] });
      failed(err, t("Suppression impossible"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open onClose={onClose} title={category ? td(category.name) : t("Nouvelle catégorie")} wrapTitle>
      <form onSubmit={submit} className="space-y-3" data-category-form>
        <Field label={t("Nom de la catégorie")} value={name} onChange={setName} text placeholder={t("Ex. : Cantine")} />
        {taken && (
          <p className="px-1 text-xs text-warn" role="status">
            {t("Une catégorie « {nom} » existe déjà, dans le poste « {poste} ».", { nom: td(taken.name), poste: td(taken.poste ?? taken.name) })}
          </p>
        )}
        <label className="card block px-4 py-3">
          <span className="block text-xs text-muted">{t("Poste")}</span>
          <select value={poste} onChange={(e) => choosePoste(e.target.value)} className="w-full bg-transparent text-[17px] font-medium outline-none">
            {poste === "" && <option value="">{t("Choisir…")}</option>}
            {list.map((p) => (
              <option key={p.poste} value={p.poste}>
                {td(p.poste)}
              </option>
            ))}
            <option value={NEW_POSTE}>{t("Nouveau poste…")}</option>
          </select>
        </label>
        {poste === NEW_POSTE && <Field label={t("Nom du nouveau poste")} value={typedPoste} onChange={setTypedPoste} text placeholder={t("Ex. : Mariage")} />}
        <p className="px-1 text-xs leading-snug text-muted">{t("Un poste réunit des catégories voisines : c'est lui que montrent l'analyse et le budget.")}</p>
        <div>
          <div className="mb-1.5 px-1 text-xs text-muted">{t("Type")}</div>
          <Segmented<CategoryKind>
            value={kind}
            onChange={(k) => {
              setKind(k);
              setKindChosen(true);
            }}
            options={CATEGORY_KINDS.map((k) => ({ value: k, label: t(CATEGORY_KIND_INFO[k].label) }))}
          />
          <p className="mt-1.5 px-1 text-xs leading-snug text-muted">{t(CATEGORY_KIND_INFO[kind].hint)}</p>
          {odd && (
            <p className="mt-1 px-1 text-xs leading-snug text-warn" role="status">
              {t("Les autres catégories du poste « {poste} » sont de type « {type} ».", { poste: td(odd.poste), type: t(CATEGORY_KIND_INFO[odd.kind].label) })}
            </p>
          )}
          {category && kind !== category.kind && carried > 0 && (
            <p className="mt-1 px-1 text-xs leading-snug text-warn" role="status">
              {tn("Son opération comptera désormais comme « {type} » dans tous les totaux.", "Ses {n} opérations compteront désormais comme « {type} » dans tous les totaux.", carried, { type: t(CATEGORY_KIND_INFO[kind].label) })}
            </p>
          )}
        </div>
        <label className="card block px-4 py-3">
          <span className="block text-xs text-muted">{t("Description (facultative)")}</span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={DESCRIPTION_MAX}
            rows={2}
            placeholder={t("Ce qui va dans cette catégorie, en quelques mots")}
            className="w-full resize-none bg-transparent text-[15px] outline-none placeholder:text-muted/60"
          />
        </label>
        <p className="px-1 text-xs leading-snug text-muted">{t("Un aide-mémoire pour le foyer. Si une IA est branchée, elle la lit aussi pour classer.")}</p>
        <SheetActions>
          <button type="button" onClick={onClose} className={sheetCancel}>
            {t("Annuler")}
          </button>
          <button type="submit" disabled={!ready} className={sheetSubmit}>
            {busy ? t("Enregistrement…") : category ? t("Enregistrer") : t("Ajouter")}
          </button>
        </SheetActions>
        {/* Ce qui retire suit les boutons, en fin de feuille — ou, à sa place, ce qui retient la catégorie. */}
        {category && use && usage.data && removable(use) && (
          <button type="button" onClick={remove} disabled={busy} className="flex w-full items-center justify-center gap-1.5 py-2 text-sm text-neg disabled:opacity-50">
            <Trash2 size={15} /> {t("Retirer la catégorie…")}
          </button>
        )}
        {category && use && usage.data && !removable(use) && <HeldBy id={category.id} use={use} />}
      </form>
    </Sheet>
  );
}

/** Renommer un poste : ses catégories le suivent. Sous le nom d'un poste que le foyer a déjà, les deux sont réunis — après une question. */
export function PosteSheet({ poste, onClose }: { poste: string; onClose: () => void }) {
  const qc = useQueryClient();
  const all = useCategories().data?.categories ?? [];
  const [name, setName] = useState(td(poste));
  const [busy, setBusy] = useState(false);
  const typed = cleanName(name);
  const others = all.filter((c) => c.poste !== poste);
  const target = knownPoste(others, typed, td);
  const into = others.some((c) => c.poste === target);
  const ready = validName(typed) && typed !== td(poste) && !busy;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    if (into && !(await ask(t("Réunir « {ancien} » et « {nouveau} » ? Le poste « {nouveau} » existe déjà : leurs catégories n'en feront plus qu'un, sous ce nom.", { ancien: td(poste), nouveau: td(target) }), { action: t("Réunir") }))) return;
    setBusy(true);
    try {
      await renamePoste(poste, typed, into);
      await refreshAll(qc);
      toast.success(into ? t("Postes réunis") : t("Poste renommé"));
      onClose();
    } catch (err) {
      failed(err, t("Enregistrement impossible"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open onClose={onClose} title={t("Renommer le poste")}>
      <form onSubmit={submit} className="space-y-3" data-poste-form>
        <Field label={t("Nom du poste")} value={name} onChange={setName} text />
        <p className="px-1 text-xs leading-snug text-muted">{t("Ses catégories le suivent, et les enveloppes du budget posées sur lui aussi.")}</p>
        <SheetActions>
          <button type="button" onClick={onClose} className={sheetCancel}>
            {t("Annuler")}
          </button>
          <button type="submit" disabled={!ready} className={sheetSubmit}>
            {busy ? t("Enregistrement…") : t("Renommer")}
          </button>
        </SheetActions>
      </form>
    </Sheet>
  );
}

/**
 * « Il manque une catégorie ? » : au pied d'une liste de choix, de quoi l'ajouter sans quitter ce qu'on classait.
 * `suggest` : ce qu'on cherchait — il devient le nom proposé ; `onCreated` : la catégorie ajoutée, à choisir aussitôt.
 */
export function MissingCategory({ suggest, onCreated }: { suggest?: string; onCreated?: (c: Category) => void }) {
  const [open, setOpen] = useState(false);
  const wanted = cleanName(suggest ?? "");
  return (
    <>
      {/* Le lien a la hauteur d'un doigt : c'est par lui qu'on ajoute une catégorie sans quitter ce qu'on classait. */}
      <p className="flex flex-wrap items-center gap-x-1.5 px-1 text-[13px] text-muted">
        <span>{t("Il manque une catégorie ?")}</span>
        <button type="button" onClick={() => setOpen(true)} className="press -my-1 inline-flex min-h-8 min-w-0 items-center gap-1 text-left font-medium text-accent underline-offset-2 hover:underline" data-missing-category>
          <Plus size={14} aria-hidden className="shrink-0" />
          <span className="min-w-0 [overflow-wrap:anywhere]">{validName(wanted) ? t("Créer « {nom} »", { nom: wanted }) : t("En créer une")}</span>
        </button>
      </p>
      {open && <CategorySheet suggest={wanted} onClose={() => setOpen(false)} onSaved={onCreated} />}
    </>
  );
}
