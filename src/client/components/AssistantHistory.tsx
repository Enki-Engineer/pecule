import { useEffect, useRef, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, MoreHorizontal, Pencil, Search, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "../api.ts";
import { cn } from "../cn.ts";
import { ActionRow, Sheet } from "./ui.tsx";
import { useMedia } from "../useMedia.ts";
import { SwipeReveal } from "./SwipeReveal.tsx";
import { aiCost, momentLabel } from "../format.ts";
import { groupHistory, markHits, searchWords, type HistoryGroup } from "../../lib/chat-history.ts";
import { t, tk, tn } from "../../lib/i18n.ts";
import { ask } from "./Ask.tsx";
import "../../styles/assistant.css";

/*
 * Historique des conversations de l'assistant : recherche (titres et texte des messages), rangement par ancienneté,
 * épinglées en tête ; chaque conversation se rouvre, se renomme, s'épingle, s'exporte ou se supprime. Sert de colonne
 * en plein écran et de liste à la place de la conversation ailleurs (panneau, téléphone).
 *
 * Une ligne dit, sous son titre, le début de la dernière réponse — ou, pendant une recherche, le passage où elle a
 * trouvé, ses mots surlignés.
 *
 * Les actions d'une ligne : à la souris, une barre d'icônes qui paraît au survol ; au doigt (pas de survol), un seul
 * bouton « ⋯ » qui ouvre la feuille des actions — le titre garde ainsi la largeur de la ligne, quel que soit le
 * nombre d'actions. `page` (téléphone) : la liste tient dans la page, en plus grand, une carte par période, et la
 * ligne a les gestes d'une opération (SwipeReveal) : la glisser vers la gauche révèle épingler et supprimer, la
 * glisser jusqu'au bout l'épingle, un appui long ouvre sa feuille.
 */

/** `excerpt` : début de la dernière réponse ; `match` : passage trouvé par la recherche. Facultatifs : une liste gardée d'une version d'avant ne les porte pas. */
export type ThreadSummary = { id: string; title: string; excerpt?: string; match?: string; pinned: boolean; messages: number; createdAt: string; updatedAt: string; cost: number };

/** Un texte dont les mots cherchés sont surlignés (sans recherche : le texte tel quel). */
function Marked({ text, words }: { text: string; words: readonly string[] }) {
  if (!words.length) return <>{text}</>;
  return (
    <>
      {markHits(text, words).map((part, i) =>
        part.hit ? (
          // Lisible aussi sur la ligne de la conversation ouverte, dont le fond est déjà teinté : un fond plus soutenu, à l'encre.
          <mark key={i} className="rounded-[3px] bg-accent/15 px-0.5 text-ink">
            {part.text}
          </mark>
        ) : (
          part.text
        ),
      )}
    </>
  );
}

const GROUPS: Record<HistoryGroup, string> = {
  pinned: tk("Épinglées"),
  today: tk("Aujourd'hui"),
  yesterday: tk("Hier"),
  week: tk("Cette semaine"),
  month: tk("Ce mois-ci"),
  older: tk("Plus ancien"),
};

const actionButton = "press grid size-7 place-items-center rounded-md text-muted hover:bg-line/60 hover:text-ink";
/** Largeur des deux actions révélées quand on glisse une ligne (téléphone). */
const SWIPE = 152;

function HistoryRow({
  thread,
  current,
  disabled,
  touch,
  page,
  words,
  onOpen,
  onPatch,
  onRemove,
}: {
  thread: ThreadSummary;
  current: boolean;
  disabled?: boolean;
  /** Écran sans survol : les actions sont dans la feuille ouverte par « ⋯ ». */
  touch: boolean;
  page?: boolean;
  /** Mots de la recherche en cours, à surligner. */
  words: readonly string[];
  onOpen: () => void;
  onPatch: (patch: { title?: string; pinned?: boolean }) => Promise<void>;
  onRemove: () => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [menu, setMenu] = useState(false);
  const [title, setTitle] = useState(thread.title);
  // Échap rend le titre d'origine : la perte du focus qui suit ne doit pas l'enregistrer.
  const cancelled = useRef(false);

  if (renaming)
    return (
      <input
        autoFocus
        value={title}
        maxLength={160}
        aria-label={t("Nouveau titre")}
        onChange={(e) => setTitle(e.target.value)}
        onFocus={(e) => e.target.select()}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            // La touche ne doit pas aussi fermer le plein écran.
            e.preventDefault();
            e.stopPropagation();
            cancelled.current = true;
            e.currentTarget.blur();
          }
        }}
        onBlur={() => {
          setRenaming(false);
          if (!cancelled.current && title.trim() !== thread.title) void onPatch({ title: title.trim() });
          cancelled.current = false;
        }}
        // Au doigt, 16 px : en dessous, l'iPhone agrandit toute la page dès qu'on touche le champ.
        className={cn("w-full rounded-lg bg-card outline-none ring-2 ring-inset ring-accent", page ? "px-4 py-3" : "px-2.5 py-2", touch ? "text-[16px]" : "text-[13.5px]")}
      />
    );

  const meta = (
    <>
      {momentLabel(thread.updatedAt)} · {tn("{n} question", "{n} questions", thread.messages, { n: thread.messages })}
      {thread.cost > 0 && ` · ${aiCost(thread.cost)}`}
    </>
  );
  const rename = () => {
    setTitle(thread.title);
    setRenaming(true);
  };

  // Sous le titre : le passage trouvé par la recherche, sinon le début de la dernière réponse.
  const under = (words.length ? thread.match : undefined) ?? thread.excerpt;
  const togglePin = () => void onPatch({ pinned: !thread.pinned });
  const row = (
    <div className={cn("chat-history-row group relative", !page && "rounded-lg", current ? "bg-accent-soft" : !touch && "hover:bg-line/40")}>
      <button
        type="button"
        disabled={disabled}
        onClick={onOpen}
        aria-current={current ? "true" : undefined}
        className={cn("chat-history-open block w-full rounded-lg text-left disabled:opacity-60", page ? "py-3 pl-4" : "py-2 pl-2.5", touch ? "pr-12" : page ? "pr-4" : "pr-2.5")}
      >
        <span className={cn("line-clamp-2 font-medium leading-snug", page ? "text-[15px]" : "text-[13.5px]", current && "text-accent")}>
          {thread.pinned && <Star size={page ? 12 : 11} className="mr-1 inline -translate-y-px fill-current text-accent" aria-label={t("Épinglée")} />}
          <Marked text={thread.title} words={words} />
        </span>
        {under && (
          <span className={cn("chat-history-excerpt line-clamp-1 text-muted", page ? "mt-0.5 text-[13.5px]" : "mt-0.5 text-[12px]")}>
            <Marked text={under} words={words} />
          </span>
        )}
        <span className={cn("block text-muted tnum", page ? "mt-1 text-[12.5px]" : "mt-0.5 text-[11.5px]")}>{meta}</span>
      </button>
      {touch ? (
        <button
          type="button"
          onClick={() => setMenu(true)}
          aria-haspopup="dialog"
          aria-label={t("Actions sur la ligne")}
          className={cn("press absolute top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full text-muted", page ? "right-1.5" : "right-1")}
        >
          <MoreHorizontal size={18} />
        </button>
      ) : (
        <span className={cn("chat-history-actions absolute right-1 top-1 flex rounded-md", current ? "bg-accent-soft" : "bg-card shadow-sm ring-1 ring-line")}>
          <button type="button" className={cn(actionButton, thread.pinned && "text-accent")} title={thread.pinned ? t("Désépingler") : t("Épingler en tête")} aria-label={thread.pinned ? t("Désépingler") : t("Épingler en tête")} aria-pressed={thread.pinned} onClick={togglePin}>
            <Star size={14} className={cn(thread.pinned && "fill-current")} />
          </button>
          <button type="button" className={actionButton} title={t("Renommer")} aria-label={t("Renommer")} onClick={rename}>
            <Pencil size={14} />
          </button>
          {/* La conversation en fichier texte, fabriquée par le serveur dans la langue du membre. */}
          <a className={actionButton} href={`/api/assistant/threads/${thread.id}/export`} download title={t("Exporter en texte")} aria-label={t("Exporter en texte")}>
            <Download size={14} />
          </a>
          <button type="button" className={cn(actionButton, "hover:text-neg")} title={t("Supprimer")} aria-label={t("Supprimer")} onClick={onRemove}>
            <Trash2 size={14} />
          </button>
        </span>
      )}
    </div>
  );

  return (
    <>
      {page && touch ? (
        // Les gestes d'une ligne d'opération : glisser révèle épingler et supprimer, jusqu'au bout épingle, l'appui long ouvre la feuille.
        <SwipeReveal
          width={SWIPE}
          blocked={menu}
          onLongPress={() => setMenu(true)}
          onFull={togglePin}
          actions={(close) => (
            <>
              <button
                type="button"
                onClick={() => {
                  close();
                  togglePin();
                }}
                className="flex flex-1 flex-col items-center justify-center gap-0.5 bg-accent px-1.5 text-[11px] font-semibold text-white"
              >
                <Star size={18} className={cn(thread.pinned && "fill-current")} />
                <span className="line-clamp-2 text-center leading-tight">{thread.pinned ? t("Désépingler") : t("Épingler en tête")}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  close();
                  onRemove();
                }}
                className="flex flex-1 flex-col items-center justify-center gap-0.5 bg-ink/80 px-1.5 text-[11px] font-semibold text-white"
              >
                <Trash2 size={18} />
                {t("Supprimer")}
              </button>
            </>
          )}
        >
          {row}
        </SwipeReveal>
      ) : (
        row
      )}
      {/* Au doigt : les mêmes actions, en toutes lettres, dans une feuille (comme le menu d'une opération). */}
      <Sheet open={menu} onClose={() => setMenu(false)} title={t("Conversation")}>
        {/* Le titre entier : la ligne n'en montre que deux lignes, et l'en-tête d'une feuille une seule. */}
        <p className="-mt-1 text-[15px] font-medium leading-snug">{thread.title}</p>
        <p className="mb-3 mt-1 text-sm text-muted tnum">{meta}</p>
        <div className="card mb-3 divide-y divide-line overflow-hidden">
          <ActionRow
            icon={<Star size={17} className={cn(thread.pinned && "fill-current text-accent")} />}
            label={thread.pinned ? t("Désépingler") : t("Épingler en tête")}
            onClick={() => {
              setMenu(false);
              togglePin();
            }}
          />
          <ActionRow
            icon={<Pencil size={17} />}
            label={t("Renommer")}
            onClick={() => {
              setMenu(false);
              rename();
            }}
          />
          {/* Le lien doit encore être dans la page quand le navigateur lance le téléchargement : la feuille se ferme juste après. */}
          <ActionRow icon={<Download size={17} />} label={t("Exporter en texte")} href={`/api/assistant/threads/${thread.id}/export`} download onClick={() => setTimeout(() => setMenu(false), 0)} />
        </div>
        <div className="card overflow-hidden">
          <ActionRow
            icon={<Trash2 size={17} />}
            label={t("Supprimer")}
            onClick={() => {
              setMenu(false);
              onRemove();
            }}
          />
        </div>
      </Sheet>
    </>
  );
}

export function AssistantHistory({
  current,
  disabled,
  onOpen,
  onRemoved,
  onRenamed,
  className,
  page,
}: {
  /** Conversation ouverte (mise en avant dans la liste). */
  current?: string;
  /** Une réponse s'écrit : on ne change pas de conversation. */
  disabled?: boolean;
  onOpen: (id: string) => void;
  onRemoved: (id: string) => void;
  onRenamed: (id: string) => void;
  className?: string;
  /** Téléphone : la liste tient dans la page, à la place de la conversation — en plus grand, une carte par période. */
  page?: boolean;
}) {
  const qc = useQueryClient();
  // Pas de survol (téléphone, tablette) : les actions d'une ligne passent par sa feuille.
  const touch = useMedia("(hover: none)");
  const [search, setSearch] = useState("");
  // La recherche part quand la frappe s'arrête.
  const [term, setTerm] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setTerm(search.trim()), 250);
    return () => {
      clearTimeout(id);
    };
  }, [search]);
  const list = useQuery({
    queryKey: ["assistant-threads", term],
    queryFn: () => api<{ threads: ThreadSummary[]; titling?: boolean }>(`/assistant/threads?limit=100${term ? `&q=${encodeURIComponent(term)}` : ""}`),
    placeholderData: keepPreviousData,
    staleTime: 10_000,
    // Des conversations reçoivent leur titre court en ce moment (reprise d'un historique d'avant) : la liste se relit.
    refetchInterval: (query) => (query.state.data?.titling ? 4000 : false),
  });
  const threads = list.data?.threads ?? [];
  const words = searchWords(term);

  async function patch(thread: ThreadSummary, body: { title?: string; pinned?: boolean }) {
    try {
      await api(`/assistant/threads/${thread.id}`, { method: "PATCH", json: body });
      await qc.invalidateQueries({ queryKey: ["assistant-threads"] });
      if (body.title !== undefined) onRenamed(thread.id);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Modification impossible"));
    }
  }

  async function remove(thread: ThreadSummary) {
    // La conversation ouverte ne se supprime pas pendant qu'une réponse s'y écrit (elle serait recréée à la fin).
    if (disabled && thread.id === current) return void toast.error(t("Attends la fin de la réponse pour supprimer cette conversation."));
    if (!(await ask(t("Supprimer la conversation « {titre} » ? Elle ne pourra pas être retrouvée.", { titre: thread.title }), { action: t("Supprimer"), danger: true }))) return;
    try {
      await api(`/assistant/threads/${thread.id}`, { method: "DELETE" });
      await qc.invalidateQueries({ queryKey: ["assistant-threads"] });
      onRemoved(thread.id);
      toast.success(t("Conversation supprimée"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Suppression impossible"));
    }
  }

  return (
    <div className={cn("flex min-h-0 flex-col gap-2", className)}>
      <label className={cn("focus-frame flex items-center gap-2 bg-card ring-1 ring-line", page ? "rounded-xl px-3.5 py-2.5" : "rounded-lg px-2.5 py-2")}>
        <Search size={page ? 16 : 14} className="shrink-0 text-muted" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t("Rechercher…")}
          aria-label={t("Rechercher dans mes conversations…")}
          autoComplete="off"
          // Au doigt, 16 px : en dessous, l'iPhone agrandit toute la page dès qu'on touche le champ.
          className={cn("min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted", touch ? "text-[16px]" : "text-[13.5px]")}
        />
      </label>
      <div className={cn("-mx-1 min-h-0 flex-1 space-y-0.5 overflow-y-auto px-1 pb-2 transition-opacity", list.isPlaceholderData && "opacity-60")}>
        {list.isPending && <div className="skeleton h-14 rounded-lg" />}
        {list.isError && <p className="px-2 py-3 text-[13px] text-muted">{t("Historique indisponible")}</p>}
        {list.data && threads.length === 0 && <p className="px-2 py-3 text-[13px] text-muted">{term ? t("Aucune conversation ne correspond.") : t("Tes conversations apparaîtront ici.")}</p>}
        {groupHistory(threads).map((g) => (
          <div key={g.group}>
            <div className={cn("font-medium text-muted", page ? "px-1.5 pb-1.5 pt-4 text-[13px]" : "px-2.5 pb-1 pt-3 text-[12.5px]")}>{t(GROUPS[g.group])}</div>
            <div className={page ? "card divide-y divide-line overflow-hidden" : "space-y-0.5"}>
              {g.threads.map((h) => (
                <HistoryRow key={h.id} thread={h} current={h.id === current} disabled={disabled} touch={touch} page={page} words={words} onOpen={() => onOpen(h.id)} onPatch={(body) => patch(h, body)} onRemove={() => void remove(h)} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
