import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { CalendarClock, CalendarPlus, CalendarX, Check, ChevronDown, FileText, Flag, GripVertical, Landmark, MoreHorizontal, Pencil, Plus, Receipt, Repeat, ShieldCheck, Trash2 } from "lucide-react";
import clsx from "clsx";
import { toast } from "sonner";
import { api, type AgendaEntry } from "../api.ts";
import { ActionRow, Amount, Card, Field, Segmented, Sheet, SheetActions, sheetCancel, sheetSubmit } from "./ui.tsx";
import { ask } from "./Ask.tsx";
import { dateFr, dateLong } from "../format.ts";
import { DOMAIN_LABELS, RECURRENCE_LABELS } from "../../lib/documents.ts";
import { byDomain, stepOrder } from "../../lib/task-order.ts";
import { useDragSort } from "../dragSort.ts";
import { t, tn } from "../../lib/i18n.ts";

/*
 * Les lignes de l'échéancier et ce qu'on fait d'une ligne saisie, partagés par la liste et par le calendrier :
 * la pastille qui coche, la ligne, son menu « … » (cocher, dater, modifier, supprimer), le formulaire — et la
 * section « Sans date », qui se remplit d'un champ, se range par domaine, s'ordonne à la main et se traite à
 * plusieurs. Mêmes gestes que « À traiter » (components/Attention.tsx) : la ligne ouvre, « … » propose le reste.
 */

/** Une ligne saisie (tâche ou date à retenir) : elle a son identifiant. */
export type Task = AgendaEntry & { id: number };

/** Ce que l'écran sait faire d'une ligne. */
export type TaskActions = {
  isDone: (e: AgendaEntry) => boolean;
  /** Ouvre la fiche. */
  open: (e: AgendaEntry) => void;
  toggle: (e: AgendaEntry) => void;
  /** Ouvre le menu « … ». */
  menu: (e: AgendaEntry) => void;
  /** Après une écriture : la liste, le tableau de bord et les pastilles du menu repartent du serveur. */
  refresh: () => Promise<unknown>;
};

export const ICONS: Record<AgendaEntry["source"], typeof Flag> = {
  saisie: Flag,
  pret: Landmark,
  garantie: ShieldCheck,
  document: FileText,
  impots: Receipt,
  contrat: Repeat,
};

const failed = (err: unknown) => toast.error(err instanceof Error ? err.message : t("Enregistrement impossible"));

/** Le jour de l'appareil, dans `plus` jours. */
const localDay = (plus = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + plus);
  return d.toLocaleDateString("sv-SE");
};

/* ---------- Pastille, ligne ---------- */

/**
 * Pastille à cocher d'une tâche : la seule façon de la cocher (le reste de la ligne ouvre sa fiche). La coche se
 * dessine au survol et au focus, avant le clic ; le libellé lu par un lecteur d'écran nomme la tâche.
 */
export function CheckDot({ done, title, onToggle, size = "lg" }: { done: boolean; title: string; onToggle: () => void; size?: "lg" | "md" | "sm" }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={done}
      aria-label={done ? t("Remettre à faire : {titre}", { titre: title }) : t("Marquer comme fait : {titre}", { titre: title })}
      title={done ? t("Remettre à faire") : t("Marquer comme fait")}
      className={clsx("group/check grid shrink-0 place-items-center rounded-full", size === "lg" ? "press -m-1 size-10" : size === "md" ? "size-7" : "size-5")}
    >
      <span
        className={clsx(
          "grid place-items-center rounded-full transition-colors",
          size === "lg" ? "size-[22px] border-2" : size === "md" ? "size-[18px] border-2" : "size-[13px] border-[1.5px]",
          done ? "border-accent bg-accent text-white" : "border-muted/70 text-transparent group-hover/check:border-accent group-hover/check:text-accent group-focus-visible/check:border-accent group-focus-visible/check:text-accent",
        )}
      >
        <Check size={size === "lg" ? 13 : size === "md" ? 11 : 8} strokeWidth={3.2} />
      </span>
    </button>
  );
}

/** Le bouton « … » d'une ligne saisie : ce qu'on peut en faire, dans une feuille. */
function MenuDot({ e, onMenu, small }: { e: AgendaEntry; onMenu: () => void; small?: boolean }) {
  const task = e.kind === "tache";
  return (
    <button
      type="button"
      onClick={onMenu}
      aria-haspopup="dialog"
      aria-label={task ? t("Dater, modifier ou supprimer : {titre}", { titre: e.title }) : t("Modifier ou supprimer : {titre}", { titre: e.title })}
      title={task ? t("Dater, modifier ou supprimer") : t("Modifier ou supprimer")}
      className={clsx("press grid shrink-0 place-items-center rounded-full text-muted hover:bg-bg hover:text-ink", small ? "size-7" : "-mr-2 size-10 md:size-9")}
    >
      <MoreHorizontal size={small ? 15 : 17} />
    </button>
  );
}

/** La case d'une ligne en sélection multiple : carrée, pour ne pas se confondre avec la pastille qui coche. */
function PickBox({ on }: { on: boolean }) {
  return (
    <span className={clsx("grid size-[22px] shrink-0 place-items-center rounded-md border-2 transition-colors", on ? "border-accent bg-accent text-white" : "border-muted/70 text-transparent")}>
      <Check size={13} strokeWidth={3.2} />
    </span>
  );
}

/**
 * Ligne de la liste : la pastille coche, le reste ouvre la fiche, « … » propose ce qu'on peut faire d'une ligne
 * saisie. `grip` : la poignée qui la déplace ; `pick` : sélection multiple, la ligne se choisit au lieu de s'ouvrir ;
 * `bare` : sous le titre de son domaine, la ligne ne le répète pas et montre son intitulé sur deux lignes.
 */
export function AgendaRow({ e, done, onOpen, onToggle, onMenu, grip, pick, bare }: { e: AgendaEntry; done: boolean; onOpen: () => void; onToggle: () => void; onMenu?: () => void; grip?: ReactNode; pick?: { on: boolean; toggle: () => void }; bare?: boolean }) {
  const Icon = ICONS[e.source] ?? CalendarClock;
  const task = e.kind === "tache" && e.id != null;
  const repeat = e.recurrence ? (RECURRENCE_LABELS[e.recurrence] ?? e.recurrence) : null;
  const facts = bare ? [repeat] : [DOMAIN_LABELS[e.domain] ?? e.domain, repeat];
  const sub = [...(e.date && !bare ? [null] : []), ...facts.filter(Boolean)];
  const body = (
    <>
      <span className="block min-w-0 flex-1">
        <span className={clsx("text-[15px] font-medium", bare ? "line-clamp-2 break-words" : "block truncate", done && "text-muted line-through")}>{e.title}</span>
        {(sub.length > 0 || e.notes) && (
          <span className="flex items-center gap-1 truncate text-xs text-muted">
            {e.date && !bare && <span className={clsx(e.overdue && "font-medium text-warn")}>{dateFr(e.date)}</span>}
            {facts.filter(Boolean).map((f, i) => (
              <span key={i}>
                {i > 0 || (e.date && !bare) ? "· " : ""}
                {f}
              </span>
            ))}
            {/* Le début des notes se voit, mais ne fait pas partie du nom du bouton : un lecteur d'écran les lit dans la fiche. */}
            {e.notes && (
              <span className="truncate" aria-hidden>
                {sub.length > 0 ? "· " : ""}
                {e.notes}
              </span>
            )}
          </span>
        )}
      </span>
      {e.amount != null && <Amount value={e.amount} className="shrink-0 text-sm font-semibold" />}
    </>
  );
  if (pick)
    return (
      <div className="flex items-center gap-3 px-4 md:hover:bg-bg/50">
        <button type="button" role="checkbox" aria-checked={pick.on} onClick={pick.toggle} className="press flex min-w-0 flex-1 items-center gap-3 py-3 text-left">
          <PickBox on={pick.on} />
          {body}
        </button>
      </div>
    );
  return (
    <div className="flex items-center gap-3 px-4 md:hover:bg-bg/50">
      {grip}
      {task && <CheckDot done={done} title={e.title} onToggle={onToggle} />}
      <button type="button" onClick={onOpen} className="press flex min-w-0 flex-1 items-center gap-3 py-3 text-left">
        {!task && (
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent-soft text-accent">
            <Icon size={15} />
          </span>
        )}
        {body}
      </button>
      {onMenu && <MenuDot e={e} onMenu={onMenu} />}
    </div>
  );
}

/** Ligne des colonnes du calendrier : pastille, intitulé, puis sa date (si elle en a une) et le début de ses notes. */
export function SideRow({ e, done, onOpen, onToggle, onMenu }: { e: AgendaEntry; done: boolean; onOpen: () => void; onToggle: () => void; onMenu?: () => void }) {
  return (
    <div className="flex items-start">
      {e.kind === "tache" && e.id != null ? <CheckDot size="md" done={done} title={e.title} onToggle={onToggle} /> : <span className="size-7 shrink-0" />}
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 rounded px-1 py-1 text-left text-[13px] hover:bg-bg">
        <span className={clsx("block break-words", done && "text-muted line-through")}>{e.title}</span>
        {(e.date || e.notes) && (
          <span className="block truncate text-[12px] text-muted">
            {e.date && <span className={clsx(e.overdue && "font-medium text-warn")}>{dateFr(e.date)}</span>}
            {e.notes && <span aria-hidden>{`${e.date ? " · " : ""}${e.notes}`}</span>}
          </span>
        )}
      </button>
      {onMenu && e.id != null && <MenuDot small e={e} onMenu={onMenu} />}
    </div>
  );
}

/* ---------- Ajout et modification d'une ligne saisie ---------- */

export type TaskValues = { kind: "tache" | "jalon"; title: string; date: string; recurrence: string; domain: string; notes: string; priv: boolean };
export const NEW_TASK: TaskValues = { kind: "tache", title: "", date: "", recurrence: "", domain: "autre", notes: "", priv: false };

/** Ce que le serveur attend d'une ligne saisie (une date à retenir ne se répète pas). */
export const taskBody = (v: TaskValues) => ({
  kind: v.kind,
  title: v.title.trim(),
  dueDate: v.date || null,
  recurrence: v.kind === "tache" ? v.recurrence || null : null,
  domain: v.domain,
  notes: v.notes.trim() || null,
  private: v.priv,
});

const valuesOf = (e: AgendaEntry): TaskValues => ({ kind: e.kind === "jalon" ? "jalon" : "tache", title: e.title, date: e.date ?? "", recurrence: e.recurrence ?? "", domain: e.domain, notes: e.notes ?? "", priv: !!e.private });

/** Hauteur de la zone de notes : assez de lignes pour lire une note déjà longue sans la faire défiler (3 au moins, 12 au plus). */
const noteRows = (notes: string) => Math.min(12, Math.max(3, notes.split("\n").reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 55)), 0) + 1));

/** Champs d'une ligne saisie, les mêmes à l'ajout et à la modification. */
export function TaskForm({ initial, submitLabel, onSubmit, onCancel }: { initial: TaskValues; submitLabel: string; onSubmit: (v: TaskValues) => Promise<void>; onCancel?: () => void }) {
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof TaskValues>(k: K, value: TaskValues[K]) => setV((p) => ({ ...p, [k]: value }));
  const select = "card block w-full px-4 py-3 text-[16px] outline-none";
  // Une date à retenir sans date ne se verrait nulle part.
  const undated = v.kind === "jalon" && !v.date;
  return (
    <form
      className="space-y-2"
      onSubmit={async (ev) => {
        ev.preventDefault();
        if (!v.title.trim() || busy || undated) return;
        setBusy(true);
        try {
          await onSubmit(v);
        } catch (err) {
          failed(err);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Segmented
        value={v.kind}
        options={[
          { value: "tache", label: t("Tâche à faire") },
          { value: "jalon", label: t("Date à retenir") },
        ]}
        onChange={(k) => set("kind", k)}
      />
      <Field label={t("Intitulé")} value={v.title} onChange={(x) => set("title", x)} text />
      <div className="grid grid-cols-2 gap-2">
        <label className="card block px-4 py-3">
          <span className="block text-xs text-muted">{t("Date")}</span>
          <input type="date" value={v.date} onChange={(ev) => set("date", ev.target.value)} className="w-full bg-transparent text-[16px] outline-none" />
        </label>
        <label className="block">
          <select value={v.kind === "jalon" ? "" : v.recurrence} onChange={(ev) => set("recurrence", ev.target.value)} className={clsx(select, "h-full")} disabled={v.kind === "jalon"} aria-label={t("Récurrence")}>
            <option value="">{t("Une fois")}</option>
            <option value="mensuel">{t("Chaque mois")}</option>
            <option value="trimestriel">{t("Chaque trimestre")}</option>
            <option value="annuel">{t("Chaque année")}</option>
          </select>
        </label>
      </div>
      {v.kind === "tache" && v.recurrence && !v.date && <p className="px-1 text-xs text-muted">{t("Sans date, elle reviendra à compter du jour où tu la coches.")}</p>}
      {undated && <p className="px-1 text-xs text-muted">{t("Une date à retenir a besoin de sa date.")}</p>}
      <select value={v.domain} onChange={(ev) => set("domain", ev.target.value)} className={select} aria-label={t("Domaine")}>
        {Object.entries(DOMAIN_LABELS).map(([k, l]) => (
          <option key={k} value={k}>
            {l}
          </option>
        ))}
      </select>
      <label className="card block px-4 py-3">
        <span className="block text-xs text-muted">{t("Notes")}</span>
        <textarea value={v.notes} onChange={(ev) => set("notes", ev.target.value)} rows={noteRows(v.notes)} className="w-full resize-none bg-transparent text-[15px] outline-none" />
      </label>
      <label className="card flex items-center justify-between px-4 py-3 text-[15px]">
        {t("Visible par moi seul")}
        <input type="checkbox" checked={v.priv} onChange={(ev) => set("priv", ev.target.checked)} className="size-5 accent-[var(--color-accent)]" />
      </label>
      <SheetActions>
        {onCancel && (
          <button type="button" onClick={onCancel} className={sheetCancel}>
            {t("Annuler")}
          </button>
        )}
        <button type="submit" disabled={busy || undated} className={sheetSubmit}>
          {submitLabel}
        </button>
      </SheetActions>
    </form>
  );
}

/** Le formulaire d'une ligne saisie déjà là : atteint depuis sa fiche ou depuis son menu, il y ramène. */
export function EditTask({ e, onBack, onSaved }: { e: AgendaEntry; onBack: () => void; onSaved: () => Promise<unknown> }) {
  return (
    <TaskForm
      initial={valuesOf(e)}
      submitLabel={t("Enregistrer")}
      onCancel={onBack}
      onSubmit={async (v) => {
        await api(`/agenda/${e.id}`, { method: "PATCH", json: taskBody(v) });
        await onSaved();
        toast.success(t("Enregistré"));
        onBack();
      }}
    />
  );
}

/* ---------- Donner une date ---------- */

const SOON = [
  { days: 1, label: () => t("Demain") },
  { days: 7, label: () => t("Dans une semaine") },
  { days: 30, label: () => t("Dans un mois") },
];

/** Choisir un jour : trois raccourcis, un jour au calendrier, et — si la ligne en a un — le retirer. */
function DateChoice({ current, onPick }: { current?: string | null; onPick: (date: string | null) => void }) {
  const [other, setOther] = useState("");
  return (
    <>
      <div className="card mb-2 divide-y divide-line overflow-hidden">
        {SOON.map((s) => (
          <ActionRow key={s.days} icon={<CalendarClock size={17} />} label={s.label()} hint={dateLong(localDay(s.days))} onClick={() => onPick(localDay(s.days))} />
        ))}
      </div>
      <form
        className="card flex items-center gap-3 px-4 py-2.5"
        onSubmit={(ev) => {
          ev.preventDefault();
          if (other) onPick(other);
        }}
      >
        <label className="block min-w-0 flex-1">
          <span className="block text-xs text-muted">{t("Un autre jour")}</span>
          <input type="date" value={other} onChange={(ev) => setOther(ev.target.value)} className="w-full bg-transparent text-[16px] outline-none" />
        </label>
        <button type="submit" disabled={!other} className="press shrink-0 rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-white disabled:opacity-40">
          {t("Choisir")}
        </button>
      </form>
      {current && (
        <div className="card mt-2 overflow-hidden">
          <ActionRow icon={<CalendarX size={17} />} label={t("Retirer la date")} onClick={() => onPick(null)} />
        </div>
      )}
    </>
  );
}

/* ---------- Menu d'une ligne saisie ---------- */

/**
 * Le menu « … » d'une ligne saisie : la cocher, lui donner une date d'un geste, la modifier, la supprimer. Une date
 * donnée s'annule depuis le message qui la confirme ; « Modifier » ouvre le formulaire, d'où la flèche ramène ici.
 */
export function TaskMenu({ e, done, onClose, onOpen, onToggle, onRemove, onSaved }: { e: AgendaEntry | null; done: boolean; onClose: () => void; onOpen: (e: AgendaEntry) => void; onToggle: (e: AgendaEntry) => void; onRemove: (e: AgendaEntry) => void; onSaved: () => Promise<unknown> }) {
  const [editing, setEditing] = useState(false);
  // La feuille garde sa ligne le temps de se refermer.
  const last = useRef<AgendaEntry | null>(null);
  if (e) last.current = e;
  const shown = e ?? last.current;
  useEffect(() => {
    if (!e) setEditing(false);
  }, [e]);
  if (!shown) return null;
  const task = shown.kind === "tache";

  async function setDate(date: string | null) {
    const { id, date: before } = shown!;
    onClose();
    const put = (dueDate: string | null) => api(`/agenda/${id}`, { method: "PATCH", json: { dueDate } }).then(onSaved);
    try {
      await put(date);
      toast.success(date ? t("Tâche datée au {date}.", { date: dateLong(date) }) : t("Date retirée."), { duration: 6000, action: { label: t("Annuler##retour en arrière"), onClick: () => void put(before).catch(failed) } });
    } catch (err) {
      failed(err);
    }
  }

  if (editing)
    return (
      <Sheet open={!!e} onClose={onClose} back={() => setEditing(false)} title={t("Modifier")}>
        <EditTask key={shown.key} e={shown} onBack={() => setEditing(false)} onSaved={onSaved} />
      </Sheet>
    );
  const facts = [DOMAIN_LABELS[shown.domain] ?? shown.domain, shown.date ? dateLong(shown.date) : t("Sans date"), shown.recurrence ? (RECURRENCE_LABELS[shown.recurrence] ?? shown.recurrence) : null].filter(Boolean);
  return (
    <Sheet open={!!e} onClose={onClose} title={task ? t("Tâche à faire") : t("Date à retenir")}>
      {/* L'intitulé entier : la liste peut le couper, et l'en-tête d'une feuille n'a qu'une ligne. */}
      <p className={clsx("-mt-1 break-words text-[15px] font-medium leading-snug", done && "text-muted line-through")}>{shown.title}</p>
      <p className="mb-3 mt-1 text-sm text-muted">{facts.join(" · ")}</p>
      {task && (
        <div className="card mb-4 overflow-hidden">
          <ActionRow
            accent
            icon={<Check size={17} />}
            label={done ? t("Remettre à faire") : t("Marquer comme fait")}
            onClick={() => {
              onClose();
              onToggle(shown);
            }}
          />
        </div>
      )}
      {task && !done && (
        <div className="mb-4">
          <p className="mb-1.5 px-1 text-[13px] font-medium text-muted">{shown.date ? t("Changer la date") : t("Lui donner une date")}</p>
          <DateChoice current={shown.date} onPick={(d) => void setDate(d)} />
        </div>
      )}
      <div className="card divide-y divide-line overflow-hidden">
        <ActionRow icon={<Pencil size={17} />} label={t("Modifier")} onClick={() => setEditing(true)} />
        <ActionRow
          icon={<FileText size={17} />}
          label={t("Voir la fiche")}
          onClick={() => {
            onClose();
            onOpen(shown);
          }}
        />
      </div>
      <button
        type="button"
        onClick={() => {
          onClose();
          onRemove(shown);
        }}
        className="mt-4 flex w-full items-center justify-center gap-1.5 py-2 text-sm text-neg"
      >
        <Trash2 size={15} /> {t("Supprimer")}
      </button>
    </Sheet>
  );
}

/* ---------- Ajout rapide ---------- */

/** Un champ, Entrée : une tâche sans date de plus. Le champ garde la main, pour en écrire plusieurs à la suite. */
export function QuickAdd({ onAdded, compact }: { onAdded: () => Promise<unknown>; compact?: boolean }) {
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const text = title.trim();
    if (!text || busy) return;
    setBusy(true);
    try {
      await api("/agenda", { method: "POST", json: { kind: "tache", title: text } });
      setTitle("");
      await onAdded();
    } catch (err) {
      failed(err);
    } finally {
      setBusy(false);
      input.current?.focus();
    }
  }
  return (
    <form onSubmit={submit} className={clsx("flex items-center gap-2", compact ? "mb-1 rounded-lg bg-bg px-2" : "px-4 py-1.5")}>
      <Plus size={compact ? 15 : 18} className={clsx("shrink-0 text-muted", !compact && "mx-0.5")} aria-hidden />
      <input
        ref={input}
        value={title}
        onChange={(ev) => setTitle(ev.target.value)}
        maxLength={255}
        enterKeyHint="done"
        placeholder={t("Ajouter une tâche…")}
        aria-label={t("Ajouter une tâche sans date")}
        className={clsx("min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted", compact ? "py-1.5 text-[13px]" : "py-2 text-[16px] md:text-[15px]")}
      />
      {title.trim() && (
        <button type="submit" disabled={busy} className={clsx("press shrink-0 rounded-lg bg-accent font-semibold text-white disabled:opacity-40", compact ? "px-2 py-1 text-[12px]" : "px-3 py-1.5 text-[13px]")}>
          {t("Ajouter")}
        </button>
      )}
    </form>
  );
}

/* ---------- Groupes par domaine ---------- */

/** Les tâches sans domaine particulier d'abord, sans titre, sous le champ où on les écrit ; puis un groupe par domaine. */
const GROUP_ORDER = ["autre", ...Object.keys(DOMAIN_LABELS).filter((d) => d !== "autre")];
const LOOSE = "autre";

/** Les groupes repliés, gardés par l'appareil. */
const FOLD_KEY = "pecule-echeancier-replie";
const readFolded = (): string[] => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(FOLD_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};
let folded = readFolded();
const foldListeners = new Set<() => void>();
const subscribeFold = (l: () => void) => {
  foldListeners.add(l);
  return () => {
    foldListeners.delete(l);
  };
};
const useFolded = () => useSyncExternalStore(subscribeFold, () => folded);
function toggleFold(domain: string) {
  folded = folded.includes(domain) ? folded.filter((d) => d !== domain) : [...folded, domain];
  try {
    localStorage.setItem(FOLD_KEY, JSON.stringify(folded));
  } catch {
    // Stockage refusé (navigation privée) : le groupe se replie quand même, le temps de la visite.
  }
  for (const l of foldListeners) l();
}

/** Le titre d'un groupe : son domaine, son nombre de tâches, et le pli. */
function GroupHead({ domain, count, open, small, children }: { domain: string; count: number; open: boolean; small?: boolean; children?: ReactNode }) {
  return (
    <div className={clsx("flex items-center gap-2", small ? "mt-2" : "bg-bg/50 px-4 py-1.5")} data-group={domain}>
      <button type="button" onClick={() => toggleFold(domain)} aria-expanded={open} className={clsx("flex min-w-0 flex-1 items-center gap-1.5 py-1 text-left font-semibold", small ? "text-[12.5px]" : "text-[13px]")}>
        <ChevronDown size={14} className={clsx("shrink-0 text-muted transition-transform", !open && "-rotate-90")} />
        <span className="min-w-0 truncate">{DOMAIN_LABELS[domain] ?? domain}</span>
        <span className="tnum shrink-0 font-normal text-muted">{count}</span>
      </button>
      {children}
    </div>
  );
}

const sameIds = (a: readonly number[], b: readonly number[]) => a.length === b.length && [...a].sort((x, y) => x - y).join() === [...b].sort((x, y) => x - y).join();

/**
 * Un groupe de la section « Sans date » : ses tâches, dans l'ordre choisi à la main. La poignée d'une ligne la
 * déplace dans son groupe — à la souris, au doigt, ou aux flèches du clavier ; l'ordre est gardé quand on la lâche.
 */
function TaskGroup({ domain, tasks, actions, picked, onPick, onPickGroup }: { domain: string; tasks: Task[]; actions: TaskActions; /** Sélection multiple en cours : ce qui est choisi. */ picked: ReadonlySet<number> | null; onPick: (id: number) => void; onPickGroup: (ids: number[], on: boolean) => void }) {
  const zone = useRef<HTMLDivElement>(null);
  const kept = tasks.map((x) => x.id);
  // L'ordre en cours de déplacement, tant que le serveur ne l'a pas rendu ; oublié si la liste a changé entre-temps.
  const [draft, setDraft] = useState<number[] | null>(null);
  const order = draft && sameIds(draft, kept) ? draft : kept;
  const byId = new Map(tasks.map((x) => [x.id, x]));
  const state = useRef({ order, kept });
  state.current = { order, kept };
  const refresh = actions.refresh;

  async function save(next: number[]) {
    if (next.join() === state.current.kept.join()) return setDraft(null);
    try {
      await api("/agenda/order", { method: "PUT", json: { ids: next } });
      await refresh();
    } catch (err) {
      failed(err);
    } finally {
      setDraft(null);
    }
  }
  const signature = order.join("|");
  const sort = useDragSort({ ids: order.map(String), signature, zone, onReorder: (ids) => setDraft(ids.map(Number)) });
  // Au clavier, la poignée garde la main : quand l'ordre change, la ligne qui la porte peut être retirée puis
  // reposée dans la page, et le navigateur lui ôte alors le focus — la flèche suivante ne déplacerait plus rien.
  const held = useRef<number | null>(null);
  useLayoutEffect(() => {
    const id = held.current;
    if (id == null) return;
    held.current = null;
    zone.current?.querySelector<HTMLElement>(`[data-task="${id}"] [data-grip]`)?.focus();
  }, [signature]);
  const moving = useRef(false);
  useEffect(() => {
    if (sort.dragging) moving.current = true;
    else if (moving.current) {
      moving.current = false;
      void save(state.current.order);
    }
    // `save` lit l'état courant par `state` : l'effet ne suit que le début et la fin du déplacement.
  }, [sort.dragging]);

  const foldedNow = useFolded();
  const named = domain !== LOOSE;
  const open = !named || picked != null || !foldedNow.includes(domain);
  const all = picked != null && kept.every((id) => picked.has(id));
  return (
    <div data-domain={domain}>
      {named && (
        <GroupHead domain={domain} count={tasks.length} open={open}>
          {picked && (
            <button type="button" onClick={() => onPickGroup(kept, !all)} className="shrink-0 py-1 text-[12.5px] font-medium text-accent">
              {all ? t("Aucune##tâche") : t("Toutes##tâches")}
            </button>
          )}
        </GroupHead>
      )}
      {open && (
        <div ref={zone} className="divide-y divide-line">
          {order.map((id, at) => {
            const e = byId.get(id)!;
            return (
              <div key={id} ref={sort.register(String(id))} className={clsx("task-drag", sort.dragging === String(id) && "opacity-30")} data-task={id}>
                <AgendaRow
                  bare
                  e={e}
                  done={actions.isDone(e)}
                  onOpen={() => actions.open(e)}
                  onToggle={() => actions.toggle(e)}
                  onMenu={() => actions.menu(e)}
                  pick={picked ? { on: picked.has(id), toggle: () => onPick(id) } : undefined}
                  grip={
                    order.length > 1 ? (
                      <button
                        type="button"
                        data-grip
                        onPointerDown={(ev) => sort.start(String(id), ev)}
                        onKeyDown={(ev) => {
                          const next = ev.key === "ArrowUp" ? stepOrder(order, id, -1) : ev.key === "ArrowDown" ? stepOrder(order, id, 1) : null;
                          if (!next) return;
                          ev.preventDefault();
                          sort.snapshot();
                          held.current = id;
                          setDraft(next);
                          void save(next);
                        }}
                        aria-label={t("Déplacer « {nom} » (flèches du clavier)", { nom: e.title })}
                        title={t("Glisser pour déplacer")}
                        className="-ml-3 -mr-2.5 grid h-10 w-6 shrink-0 cursor-grab touch-none place-items-center rounded text-muted/50 hover:text-ink focus-visible:text-ink"
                        data-rank={at}
                      >
                        <GripVertical size={15} />
                      </button>
                    ) : (
                      // Seule de son groupe, une tâche n'a rien à déplacer : la place de la poignée reste, les pastilles s'alignent.
                      <span className="-ml-3 -mr-2.5 w-6 shrink-0" />
                    )
                  }
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ---------- Sélection multiple ---------- */

const bulkBtn = "press flex items-center gap-1 rounded-lg px-2 py-1.5 font-medium disabled:opacity-40";

/** La barre de la sélection : ce qui est choisi, et ce qu'on en fait d'un geste. */
function BulkBar({ n, total, onAll, onDone, onDate, onRemove }: { n: number; total: number; onAll: () => void; onDone: () => void; onDate: () => void; onRemove: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-accent-soft/60 px-4 py-1.5 text-[13.5px]" data-bulk>
      <button type="button" onClick={onAll} className="py-1.5 font-medium text-accent">
        {n === total ? t("Tout désélectionner") : t("Tout sélectionner")}
      </button>
      <span className="min-w-0 flex-1 text-muted" aria-live="polite">
        {n ? tn("{n} sélectionnée", "{n} sélectionnées", n) : t("Touche les tâches à choisir.")}
      </span>
      <div className="-mx-2 flex flex-wrap items-center">
        <button type="button" disabled={!n} onClick={onDone} className={clsx(bulkBtn, "text-accent")}>
          <Check size={15} /> {t("Fait")}
        </button>
        <button type="button" disabled={!n} onClick={onDate} className={clsx(bulkBtn, "text-accent")}>
          <CalendarPlus size={15} /> {t("Dater")}
        </button>
        <button type="button" disabled={!n} onClick={onRemove} className={clsx(bulkBtn, "text-neg")}>
          <Trash2 size={15} /> {t("Supprimer")}
        </button>
      </div>
    </div>
  );
}

/* ---------- Section « Sans date » ---------- */

/**
 * « Sans date », dans la liste : un champ pour ajouter, les tâches rangées par domaine dans l'ordre choisi à la
 * main, et « Sélectionner » pour en cocher, dater ou supprimer plusieurs d'un geste. Toujours là, même vide : c'est
 * par son champ qu'on note une tâche au vol.
 */
export function UndatedList({ tasks, actions }: { tasks: Task[]; actions: TaskActions }) {
  const [picked, setPicked] = useState<ReadonlySet<number> | null>(null);
  const [dating, setDating] = useState(false);
  const groups = byDomain(tasks, GROUP_ORDER);
  // Ce qui est choisi et n'est plus dans la liste (coché ailleurs, supprimé) ne compte plus.
  const chosen = picked ? tasks.filter((x) => picked.has(x.id)).map((x) => x.id) : [];
  const refresh = actions.refresh;

  const pick = (id: number) =>
    setPicked((p) => {
      const next = new Set(p ?? []);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const pickGroup = (ids: number[], on: boolean) =>
    setPicked((p) => {
      const next = new Set(p ?? []);
      for (const id of ids) if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const bulk = (ids: number[], body: { action: "fait" | "a_faire" | "supprimer" } | { action: "dater"; dueDate: string | null }) => api("/agenda/bulk", { method: "POST", json: { ids, ...body } }).then(refresh);
  const undo = (ids: number[], body: { action: "a_faire" } | { action: "dater"; dueDate: null }) => ({ label: t("Annuler##retour en arrière"), onClick: () => void bulk(ids, body).catch(failed) });

  async function markDone() {
    const ids = chosen;
    try {
      await bulk(ids, { action: "fait" });
      setPicked(null);
      toast.success(tn("{n} tâche cochée", "{n} tâches cochées", ids.length), { duration: 8000, action: undo(ids, { action: "a_faire" }) });
    } catch (err) {
      failed(err);
    }
  }
  async function setDate(date: string | null) {
    const ids = chosen;
    setDating(false);
    if (!date) return;
    try {
      await bulk(ids, { action: "dater", dueDate: date });
      setPicked(null);
      toast.success(tn("{n} tâche datée au {date}", "{n} tâches datées au {date}", ids.length, { date: dateLong(date) }), { duration: 8000, action: undo(ids, { action: "dater", dueDate: null }) });
    } catch (err) {
      failed(err);
    }
  }
  async function remove() {
    const ids = chosen;
    if (!(await ask(tn("Supprimer {n} tâche ?", "Supprimer {n} tâches ?", ids.length), { action: t("Supprimer"), danger: true }))) return;
    try {
      await bulk(ids, { action: "supprimer" });
      setPicked(null);
      toast.success(tn("{n} tâche supprimée", "{n} tâches supprimées", ids.length));
    } catch (err) {
      failed(err);
    }
  }

  const bar = <BulkBar n={chosen.length} total={tasks.length} onAll={() => setPicked(chosen.length === tasks.length ? new Set() : new Set(tasks.map((x) => x.id)))} onDone={() => void markDone()} onDate={() => setDating(true)} onRemove={() => void remove()} />;
  return (
    <section data-section="sans-date">
      <div className="mb-1.5 flex items-center justify-between gap-3 px-1">
        <h2 className="text-sm font-semibold text-muted">{tasks.length ? t("Sans date ({n})", { n: tasks.length }) : t("Sans date")}</h2>
        {tasks.length > 1 && (
          <button type="button" onClick={() => setPicked(picked ? null : new Set())} aria-pressed={!!picked} className="shrink-0 text-[13px] font-medium text-accent">
            {picked ? t("Terminer") : t("Sélectionner")}
          </button>
        )}
      </div>
      {/* La carte coupe à ses coins arrondis les fonds de la barre et des titres de groupe ; rien n'y est plus large qu'elle. */}
      <Card className="divide-y divide-line overflow-clip">
        {picked ? bar : <QuickAdd onAdded={refresh} />}
        {groups.map((g) => (
          <TaskGroup key={g.domain} domain={g.domain} tasks={g.tasks} actions={actions} picked={picked} onPick={pick} onPickGroup={pickGroup} />
        ))}
        {/* Une longue liste : la barre se retrouve aussi en bas, là où la sélection s'achève. */}
        {picked && tasks.length > 8 && bar}
      </Card>
      <Sheet open={dating} onClose={() => setDating(false)} title={t("Donner une date")}>
        <p className="mb-3 text-sm text-muted">{tn("{n} tâche choisie", "{n} tâches choisies", chosen.length)}</p>
        <DateChoice onPick={(d) => void setDate(d)} />
      </Sheet>
    </section>
  );
}

/** Un groupe de la colonne du calendrier : ses lignes, sous son titre qui se replie. */
function SideGroup({ domain, tasks, actions }: { domain: string; tasks: Task[]; actions: TaskActions }) {
  const foldedNow = useFolded();
  const named = domain !== LOOSE;
  const open = !named || !foldedNow.includes(domain);
  return (
    <div data-domain={domain}>
      {named && <GroupHead small domain={domain} count={tasks.length} open={open} />}
      {open && tasks.map((e) => <SideRow key={e.key} e={e} done={actions.isDone(e)} onOpen={() => actions.open(e)} onToggle={() => actions.toggle(e)} onMenu={() => actions.menu(e)} />)}
    </div>
  );
}

/**
 * « Sans date », dans la colonne du calendrier : le champ d'ajout et les tâches par domaine, dans l'ordre choisi
 * dans la liste. On y coche, on y ouvre le menu d'une ligne ; ranger et sélectionner se font dans la liste.
 */
export function UndatedSide({ tasks, actions }: { tasks: Task[]; actions: TaskActions }) {
  return (
    <Card className="p-4">
      <div className="mb-2 text-[13px] font-semibold">{tasks.length ? t("Sans date ({n})", { n: tasks.length }) : t("Sans date")}</div>
      <QuickAdd compact onAdded={actions.refresh} />
      {byDomain(tasks, GROUP_ORDER).map((g) => (
        <SideGroup key={g.domain} domain={g.domain} tasks={g.tasks} actions={actions} />
      ))}
    </Card>
  );
}
