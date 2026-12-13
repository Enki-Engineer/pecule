import { useState, type ChangeEvent } from "react";
import { Pencil, Trash2 } from "lucide-react";
import clsx from "clsx";
import { useAttachTargets, type AttachTargets } from "../api.ts";
import { Sheet, SheetActions, sheetCancel, sheetSubmit } from "./ui.tsx";
import { AttachGroups } from "./DocumentSheet.tsx";
import { DOMAIN_LABELS, KIND_LABELS, TOPIC_LABELS } from "../../lib/documents.ts";
import { BULK_UNTOUCHED, KEEP, bulkPatch, type BulkForm, type BulkPatch } from "../../lib/vault.ts";
import { t, tn } from "../../lib/i18n.ts";

/*
 * La sélection multiple du coffre : la barre qui dit ce qui est coché et ce qu'on en fait d'un geste, et la feuille
 * qui corrige plusieurs documents à la fois. Ce qu'une sélection est, ce qu'un clic y change et ce que la feuille
 * envoie sont des règles pures (src/lib/vault.ts) ; l'écran du coffre tient l'état (pages/Documents.tsx).
 */

const bulkBtn = "press flex items-center gap-1 rounded-lg px-2 py-1 font-medium disabled:opacity-40";

/**
 * La barre de la sélection. `shown` : ce que la liste affiche ; `more` : elle a une suite qui n'est pas chargée —
 * « tout » ne vaudrait alors que pour ce qu'on voit, et le bouton le dit. `stacked` : là où la place est comptée (un
 * téléphone, une page étroite), les gestes ont leur rangée — la barre a alors toujours deux rangées, quoi qu'elle
 * écrive : elle ne change pas de hauteur sous le doigt quand un compte ou un libellé s'allonge.
 */
export function VaultBulkBar({
  n,
  shown,
  more,
  busy,
  stacked,
  onAll,
  onEdit,
  onRemove,
  onDone,
  className,
}: {
  n: number;
  shown: number;
  more: boolean;
  busy: boolean;
  stacked?: boolean;
  onAll: () => void;
  onEdit: () => void;
  onRemove: () => void;
  onDone: () => void;
  className?: string;
}) {
  const all = shown > 0 && n === shown;
  return (
    <div className={clsx("flex min-h-8 flex-wrap items-center gap-x-3 gap-y-0.5 rounded-lg bg-accent-soft/60 px-3 text-[13.5px]", className)} role="toolbar" aria-label={t("Sélection")} data-bulk>
      <button type="button" disabled={!shown} onClick={onAll} className="press py-1 font-medium text-accent disabled:opacity-40" data-bulk-all>
        {all ? t("Tout désélectionner") : more ? t("Sélectionner les {n} affichés", { n: shown }) : t("Tout sélectionner")}
      </button>
      <span className="min-w-0 flex-1 text-muted" aria-live="polite" data-bulk-count>
        {tn("{n} sélectionné", "{n} sélectionnés", n)}
      </span>
      <div className={clsx("-mx-2 flex flex-wrap items-center", stacked && "basis-full")}>
        <button type="button" disabled={!n || busy} onClick={onEdit} className={clsx(bulkBtn, "text-accent")}>
          <Pencil size={15} aria-hidden /> {t("Modifier")}
        </button>
        <button type="button" disabled={!n || busy} onClick={onRemove} className={clsx(bulkBtn, "text-neg")}>
          <Trash2 size={15} aria-hidden /> {t("Supprimer")}
        </button>
        <button type="button" onClick={onDone} className={clsx(bulkBtn, "text-muted", stacked && "ml-auto")}>
          {t("Terminer")}
        </button>
      </div>
    </div>
  );
}

const DOMAINS = Object.entries(DOMAIN_LABELS);
const KINDS = Object.entries(KIND_LABELS);
const TOPICS = Object.entries(TOPIC_LABELS);

/**
 * La correction de plusieurs documents : chaque champ part de « Ne pas changer », et seul ce qu'on y choisit est
 * envoyé — pour tous. Ni titre, ni date, ni résumé : ils sont propres à chaque document. À monter avec la sélection,
 * pas avec l'écran : ce à quoi rattacher est lu dès qu'on sélectionne, et la feuille s'ouvre avec ses choix.
 */
export function BulkEditSheet({ open, n, onClose, onSave }: { open: boolean; n: number; onClose: () => void; onSave: (patch: BulkPatch) => Promise<unknown> }) {
  const targets = useAttachTargets();
  return (
    <Sheet open={open} onClose={onClose} title={tn("Modifier {n} document", "Modifier {n} documents", n)}>
      {/* Monté à l'ouverture : la feuille repart chaque fois de « Ne pas changer ». */}
      <BulkEditForm n={n} targets={targets.data} onClose={onClose} onSave={onSave} />
    </Sheet>
  );
}

function BulkEditForm({ n, targets, onClose, onSave }: { n: number; targets: AttachTargets | undefined; onClose: () => void; onSave: (patch: BulkPatch) => Promise<unknown> }) {
  const [form, setForm] = useState<BulkForm>(BULK_UNTOUCHED);
  const [busy, setBusy] = useState(false);
  const { properties = [], loans = [], assets = [] } = targets ?? {};
  // Rien à quoi rattacher : le foyer n'a ni bien, ni crédit, ni placement — le choix ne se montre pas. Tant que la
  // liste n'est pas lue, il garde sa place, comme dans la fiche d'un document : un champ qui arrive décale les autres.
  const canAttach = !targets || properties.length + loans.length + assets.length > 0;
  const patch = bulkPatch(form);
  const set = (key: keyof BulkForm) => (e: ChangeEvent<HTMLSelectElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const select = "card block w-full px-4 py-3 text-[16px] outline-none";
  const keep = <option value={KEEP}>{t("Ne pas changer")}</option>;
  return (
    <form
      className="space-y-2"
      data-bulk-edit
      onSubmit={async (e) => {
        e.preventDefault();
        if (!patch || busy) return;
        setBusy(true);
        try {
          await onSave(patch);
        } finally {
          setBusy(false);
        }
      }}
    >
      <p className="px-1 pb-1 text-sm text-muted">{t("Ce que tu choisis ici vaut pour tous les documents sélectionnés. Leur titre, leurs dates et leur résumé ne changent pas.")}</p>
      <label className="block">
        <span className="px-1 text-xs text-muted">{t("Type")}</span>
        <select value={form.kind} onChange={set("kind")} aria-label={t("Type de document")} className={select}>
          {keep}
          {KINDS.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="px-1 text-xs text-muted">{t("Domaine")}</span>
        <select value={form.domain} onChange={set("domain")} aria-label={t("Domaine")} className={select}>
          {keep}
          {DOMAINS.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="px-1 text-xs text-muted">{t("Nature du contrat")}</span>
        <select value={form.topic} onChange={set("topic")} aria-label={t("Nature du contrat")} className={select}>
          {keep}
          <option value="">{t("Aucune##nature du contrat")}</option>
          {TOPICS.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </label>
      {canAttach && (
        <label className="block">
          <span className="px-1 text-xs text-muted">{t("Rattaché à")}</span>
          <select value={form.attach} onChange={set("attach")} aria-label={t("Rattaché à")} className={select}>
            {keep}
            <option value="">{t("Rien##rattachement")}</option>
            <AttachGroups targets={targets} />
          </select>
        </label>
      )}
      <label className="block">
        <span className="px-1 text-xs text-muted">{t("Visibilité")}</span>
        <select value={form.shared} onChange={set("shared")} aria-label={t("Visibilité")} className={select}>
          {keep}
          <option value="commun">{t("Visible par tout le foyer")}</option>
          <option value="prive">{t("Visible par moi seul")}</option>
        </select>
      </label>
      <SheetActions>
        <button type="button" onClick={onClose} className={sheetCancel}>
          {t("Annuler")}
        </button>
        <button type="submit" disabled={!patch || busy} className={sheetSubmit}>
          {tn("Modifier {n} document", "Modifier {n} documents", n)}
        </button>
      </SheetActions>
    </form>
  );
}
