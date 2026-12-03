import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, BellOff, Bitcoin, CalendarClock, ChevronDown, Clock, FileWarning, ListChecks, MoreHorizontal, Settings2, ShieldCheck, Tags, TrendingDown, Wallet, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { api } from "../api.ts";
import { ActionRow, Card, Sheet } from "./ui.tsx";
import { cn } from "../cn.ts";
import { dateLong, money } from "../format.ts";
import { ATTENTION_INFO, attentionRows, attentionText, groupText, type AttentionFormat, type AttentionItem, type AttentionKind } from "../../lib/attention.ts";
import { t, tn } from "../../lib/i18n.ts";

/*
 * « À traiter » : ce que Pécule signale au membre (src/lib/attention.ts), tel que le serveur le calcule pour lui
 * (GET /attention) — la même liste sur la carte du tableau de bord et dans le bloc de l'accueil du téléphone.
 * Chaque ligne mène à l'écran qui la traite ; son menu la remet à plus tard ou cesse de la signaler, et
 * Réglages → Notifications dit ce qui est signalé.
 */

export type AttentionData = { items: AttentionItem[]; later: number };
type Hidden = AttentionData & { until: string | null };

/**
 * La clé commence par « dashboard » : tout ce qui rafraîchit le tableau de bord après un geste (classer une
 * opération, cocher une tâche, déposer un document) rafraîchit aussi cette liste, et l'appareil la garde pour
 * l'ouverture instantanée (src/client/offline.tsx).
 */
const KEY = ["dashboard", "attention"];
export const SETTINGS = "/reglages/notifications#a-traiter";
export const PREFS_KEY = ["attention-prefs"];

export const useAttention = () => useQuery({ queryKey: KEY, queryFn: () => api<AttentionData>("/attention"), staleTime: 60_000 });

/** Après un réglage : la liste, les pastilles du menu et l'écran des réglages repartent du serveur. */
export const refreshAttention = (qc: QueryClient) => Promise.all([KEY, ["nav-counts"], PREFS_KEY].map((queryKey) => qc.invalidateQueries({ queryKey })));

const ICONS: Record<AttentionKind, LucideIcon> = { solde: TrendingDown, retard: CalendarClock, alertes: AlertTriangle, crypto: Bitcoin, classer: Tags, factures: FileWarning, valeurs: Wallet };
/** Les montants passent par `money()` : le mode discret les masque ici comme ailleurs. */
const FORMAT: AttentionFormat = { money: (n) => money(n, true), date: dateLong };
const LATER = [
  { days: 1, label: () => t("Demain") },
  { days: 7, label: () => t("Dans une semaine") },
  { days: 30, label: () => t("Dans un mois") },
];

/** Ce sur quoi porte le menu : une ligne, ou un genre entier (le titre d'un groupe déplié). */
type Target = { key: string; kind: AttentionKind; text: string; to?: string; name: string };

const targetOf = (item: AttentionItem): Target => ({ key: item.key, kind: item.kind, text: attentionText(item, FORMAT), to: item.to, name: item.low?.name ?? item.stale?.name ?? t(ATTENTION_INFO[item.kind].label) });

function Mark({ kind, small }: { kind: AttentionKind; small?: boolean }) {
  const Icon = ICONS[kind];
  // Ce qui presse prend le ton de l'alerte ; ni vert ni rouge, réservés à l'argent.
  return (
    <span className={cn("grid shrink-0 place-items-center rounded-full", small ? "size-7" : "size-9", ATTENTION_INFO[kind].urgent ? "bg-warn/15 text-warn" : "bg-bg text-ink")}>
      <Icon size={small ? 14 : 16} />
    </span>
  );
}

function MenuButton({ target, onMenu }: { target: Target; onMenu: (t: Target) => void }) {
  return (
    <button
      type="button"
      onClick={() => onMenu(target)}
      aria-haspopup="dialog"
      aria-label={t("Plus tard, ou ne plus signaler : {ligne}", { ligne: target.text })}
      title={t("Plus tard, ou ne plus signaler")}
      className="press grid size-10 shrink-0 place-items-center rounded-full text-muted hover:bg-bg hover:text-ink md:size-9"
    >
      <MoreHorizontal size={17} />
    </button>
  );
}

function Line({ item, onMenu, nested }: { item: AttentionItem; onMenu: (t: Target) => void; nested?: boolean }) {
  const target = targetOf(item);
  return (
    <div className="flex items-center" data-line={item.key}>
      <Link to={item.to} viewTransition className="press flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2 hover:bg-bg">
        {!nested && <Mark kind={item.kind} />}
        <span className={cn("min-w-0 flex-1", nested ? "text-[13.5px]" : "text-sm")}>{target.text}</span>
      </Link>
      <MenuButton target={target} onMenu={onMenu} />
    </div>
  );
}

/** Un genre qui a trop de lignes pour la carte : une ligne qui les compte, et qui se déplie. */
function Group({ kind, items, onMenu }: { kind: AttentionKind; items: AttentionItem[]; onMenu: (t: Target) => void }) {
  const [open, setOpen] = useState(false);
  const text = groupText(kind, items.length);
  return (
    <div data-line={kind}>
      <div className="flex items-center">
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="press flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-bg">
          <Mark kind={kind} />
          <span className="min-w-0 flex-1 text-sm">{text}</span>
          <ChevronDown size={16} className={cn("shrink-0 text-muted transition-transform", open && "rotate-180")} />
        </button>
        <MenuButton target={{ key: kind, kind, text, name: t(ATTENTION_INFO[kind].label) }} onMenu={onMenu} />
      </div>
      {open && (
        <div className="ml-[1.625rem] border-l border-line pl-2">
          {items.map((item) => (
            <Line key={item.key} item={item} onMenu={onMenu} nested />
          ))}
        </div>
      )}
    </div>
  );
}

/** Le menu d'une ligne : l'ouvrir, se la faire redire plus tard, ne plus la signaler. */
function LineMenu({ target, onClose }: { target: Target | null; onClose: () => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const hide = useMutation({
    mutationFn: (v: { key: string; days: number | null }) => api<Hidden>("/attention/hidden", { method: "POST", json: v }),
    onSuccess: ({ until, ...data }, v) => {
      qc.setQueryData(KEY, data);
      void refreshAttention(qc);
      const undo = () =>
        api(`/attention/hidden/${encodeURIComponent(v.key)}`, { method: "DELETE" })
          .then(() => refreshAttention(qc))
          .catch((e) => toast.error(e instanceof Error ? e.message : t("Annulation impossible##retour en arrière")));
      toast.success(until ? t("Remis au {date}.", { date: dateLong(until) }) : t("Ce ne sera plus signalé. Tu peux le rétablir dans Réglages."), { duration: 6000, action: { label: t("Annuler##retour en arrière"), onClick: () => void undo() } });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("Enregistrement impossible")),
  });
  // La feuille garde sa ligne le temps de se refermer.
  const last = useRef<Target | null>(null);
  if (target) last.current = target;
  const shown = target ?? last.current;
  const put = (days: number | null) => {
    if (!target) return;
    onClose();
    hide.mutate({ key: target.key, days });
  };
  return (
    <Sheet open={!!target} onClose={onClose} title={t("À traiter")}>
      {shown && (
        <>
          {/* La ligne entière : la carte peut la couper, et l'en-tête d'une feuille n'a qu'une ligne. */}
          <p className="-mt-1 text-[15px] font-medium leading-snug">{shown.text}</p>
          <p className="mb-3 mt-1 text-sm text-muted">{t(ATTENTION_INFO[shown.kind].hint)}</p>
          {shown.to && (
            <div className="card mb-4 overflow-hidden">
              <ActionRow
                accent
                icon={<ArrowRight size={17} />}
                label={t("Ouvrir")}
                onClick={() => {
                  onClose();
                  void navigate(shown.to!);
                }}
              />
            </div>
          )}
          <p className="mb-1.5 px-1 text-[13px] font-medium text-muted">{t("Me le redire")}</p>
          <div className="card mb-4 divide-y divide-line overflow-hidden">
            {LATER.map((l) => (
              <ActionRow key={l.days} icon={<Clock size={17} />} label={l.label()} onClick={() => put(l.days)} />
            ))}
          </div>
          <div className="card overflow-hidden">
            <ActionRow icon={<BellOff size={17} />} label={t("Ne plus signaler")} hint={shown.name} onClick={() => put(null)} />
          </div>
          <Link to={SETTINGS} onClick={onClose} className="press mt-4 flex items-center justify-center gap-1.5 text-[13.5px] font-medium text-accent">
            <Settings2 size={15} /> {t("Régler ce qui est signalé")}
          </Link>
        </>
      )}
    </Sheet>
  );
}

/** Les lignes, puis ce qui a été remis à plus tard. Rien si la liste est vide. */
function Lines({ data }: { data: AttentionData }) {
  const [menu, setMenu] = useState<Target | null>(null);
  const items = data.items ?? [];
  return (
    <>
      <div className="space-y-1">
        {attentionRows(items).map((row) => (row.type === "group" ? <Group key={row.kind} kind={row.kind} items={row.items} onMenu={setMenu} /> : <Line key={row.item.key} item={row.item} onMenu={setMenu} />))}
      </div>
      {data.later > 0 && (
        <Link to={SETTINGS} className={cn("press block px-2 text-xs text-muted hover:text-ink", items.length > 0 && "mt-2")}>
          {tn("{n} ligne remise à plus tard", "{n} lignes remises à plus tard", data.later)}
        </Link>
      )}
      <LineMenu target={menu} onClose={() => setMenu(null)} />
    </>
  );
}

/** La carte du tableau de bord (ordinateur) : toujours là, et dit quand il n'y a rien à faire. */
export function AttentionCard({ className }: { className?: string }) {
  const { data } = useAttention();
  return (
    <Card className={cn("p-5", className)}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-semibold">{t("À traiter")}</h2>
        <Link to={SETTINGS} title={t("Régler ce qui est signalé")} aria-label={t("Régler ce qui est signalé")} className="press -my-1 -mr-1.5 grid size-8 place-items-center rounded-full text-muted hover:bg-bg hover:text-ink">
          <Settings2 size={16} />
        </Link>
      </div>
      {data && !(data.items ?? []).length && (
        // Ni vert ni rouge : ces deux couleurs sont à l'argent.
        <div className={cn("flex items-center gap-2 text-sm text-muted", data.later > 0 && "mb-2")}>
          <ShieldCheck size={18} className="text-accent" /> {t("Tout est à jour.")}
        </div>
      )}
      {data && <Lines data={data} />}
    </Card>
  );
}

/** Le bloc de l'accueil du téléphone : il ne se montre que s'il a quelque chose à dire. */
export function AttentionBlock() {
  const { data } = useAttention();
  if (!data || !(data.items ?? []).length) return null;
  return (
    <Card className="p-4 pr-2.5">
      <div className="mb-1.5 flex items-center gap-2 font-semibold">
        <ListChecks size={18} className="text-accent" /> {t("À traiter")}
      </div>
      <div className="-ml-2">
        <Lines data={data} />
      </div>
    </Card>
  );
}
