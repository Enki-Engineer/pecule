import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, ChevronRight, Files, FolderOpen, FolderUp, ListChecks, Lock, Plus, Search, X } from "lucide-react";
import clsx from "clsx";
import { toast } from "sonner";
import { api, invalidateDocuments, invalidateInvoices, uploadToInbox, useAiReady, useDemo, type DocSummary } from "../api.ts";
import { Card, Empty, ErrorBox, PageHeader, PickBox, Spinner, Tabs, type SheetSiblings } from "../components/ui.tsx";
import { DocumentSheet } from "../components/DocumentSheet.tsx";
import { EmptyState } from "../components/EmptyState.tsx";
import { dateFr } from "../format.ts";
import { DOMAIN_LABELS, KIND_LABELS, TOPIC_LABELS, attachedTo } from "../../lib/documents.ts";
import { BULK_MAX, activeFilters, chunks, defaultOrder, isVaultYear, neighbours, pickAll, pickRow, pickedIn, vaultOrder, type BulkPatch, type Facets, type VaultFilters, type VaultOrder } from "../../lib/vault.ts";
import { Batch } from "./Import.tsx";
import { pickedFiles, startImport, type BatchLine, type Picked, type Progress } from "../importer.ts";
import { flashDrop, importsQuery, watchBatch } from "../reading.ts";
import { ReadGauge, ReadingCard, ReadRing, readingNote, readingText } from "../components/Reading.tsx";
import { lineReading } from "../../lib/reading.ts";
import { useDropHover, useDropZone, useHandedOver } from "../deposit.ts";
import { askAssistant } from "../assistantBus.ts";
import { DataTable, type Column } from "../components/DataTable.tsx";
import { ContextMenu, useContextMenu } from "../components/ContextMenu.tsx";
import { Copy, FileDown, ListTodo, MessageSquare, PanelRight } from "lucide-react";
import { VaultFilterBar } from "../components/VaultFilters.tsx";
import { BulkEditSheet, VaultBulkBar } from "../components/VaultBulk.tsx";
import { ask } from "../components/Ask.tsx";
import { DocIcon } from "../components/DocIcon.tsx";
import { useMedia } from "../useMedia.ts";
import { useRoomy } from "../useRoomy.ts";
import { t, tn } from "../../lib/i18n.ts";

/*
 * Coffre : tous les papiers du foyer au même endroit. On y dépose (un fichier, plusieurs, un dossier entier) ;
 * chaque fichier est rangé, reconnu, lu par l'IA quand Pécule sait le lire, et ses données sont proposées à la
 * relecture (rien n'est écrit dans les écrans avant la validation). La liste de ce que le coffre contient vient
 * d'abord : la grande zone de dépôt n'est là que tant qu'il est vide, ensuite un bouton suffit — et la fenêtre
 * entière prend ce qu'on y glisse. Un lot se relit à la même adresse (« ?lot=… »). Les factures d'achat déposées
 * ici partent dans Factures.
 *
 * La recherche, les filtres et le tri vivent dans l'adresse : la liste se retrouve telle qu'on l'a laissée, et se
 * partage par son lien. C'est le serveur qui cherche, filtre, trie et compte (src/lib/vault.ts) : l'écran n'a
 * jamais qu'une page de la liste.
 */

const PAGE = 60;
const today = () => new Date().toLocaleDateString("sv-SE");

/** Sélection multiple, vue d'une ligne : est-elle cochée, et le geste qui la coche (`range` : « Maj » tenue). */
type RowPick = { has: (id: number) => boolean; toggle: (id: number, range: boolean) => void };

/** La colonne du titre. En sélection multiple, elle porte la case de la ligne : cocher ne déplace aucune colonne. */
const titleColumn = (pick: RowPick | null): Column<DocSummary> => ({
  key: "title",
  header: t("Document"),
  sort: (d) => d.title,
  className: "max-w-0 w-full",
  cell: (d) => (
    <span className="flex min-w-0 items-center gap-2.5">
      {pick && (
        <input
          type="checkbox"
          aria-label={t("Sélectionner « {titre} »", { titre: d.title })}
          checked={pick.has(d.id)}
          // Le clic sur la ligne coche déjà : celui de la case ne remonte pas, il cocherait puis décocherait.
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => pick.toggle(d.id, (e.nativeEvent as MouseEvent).shiftKey)}
          className="size-4 shrink-0 accent-[var(--color-accent)]"
        />
      )}
      <span className="block min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate font-medium" title={d.title}>
            {d.title}
          </span>
          {d.owner_user_id != null && <Lock size={11} className="shrink-0 text-muted" aria-label={t("Privé")} />}
        </span>
        {d.snippet && <span className="block truncate text-[12px] text-muted">{d.snippet}</span>}
      </span>
    </span>
  ),
});

/** Colonnes du coffre (ordinateur). Le tri est celui du serveur : `sort` dit seulement qu'une colonne se trie. */
const DOC_COLUMNS: Column<DocSummary>[] = [
  titleColumn(null),
  { key: "kind", header: t("Type"), width: "150px", sort: (d) => d.kind, cell: (d) => <span className="whitespace-nowrap text-muted">{KIND_LABELS[d.kind] ?? d.kind}</span> },
  { key: "domain", header: t("Domaine"), width: "110px", hideBelow: "lg", sort: (d) => d.domain, cell: (d) => <span className="text-muted">{DOMAIN_LABELS[d.domain] ?? d.domain}</span> },
  {
    key: "entity",
    header: t("Rattaché à"),
    width: "130px",
    hideBelow: "xl",
    sort: (d) => d.entity_name,
    cell: (d) => {
      const to = attachedTo(d);
      return to ? (
        <span className="block truncate text-muted" title={to.full}>
          {to.short}
        </span>
      ) : (
        <span className="text-muted">—</span>
      );
    },
  },
  { key: "date", header: t("Date"), width: "100px", sort: (d) => d.doc_date, cell: (d) => <span className="tnum whitespace-nowrap text-muted">{d.doc_date ? dateFr(d.doc_date) : "—"}</span> },
  {
    key: "expires",
    header: t("Échéance"),
    width: "110px",
    hideBelow: "lg",
    sort: (d) => d.expires_at,
    // Une échéance passée se signale, sans le rouge : il est réservé à l'argent.
    cell: (d) =>
      d.expires_at ? <span className={clsx("tnum whitespace-nowrap", d.expires_at < today() ? "text-warn" : "text-accent")}>{dateFr(d.expires_at)}</span> : <span className="text-muted">—</span>,
  },
];

export function Documents() {
  const [params, setParams] = useSearchParams();
  const lot = Number(params.get("lot")) || null;
  const demo = useDemo();
  // Un lot ouvert prend la place de la liste : on le relit, puis on revient au coffre.
  // `key` : passer d'un lot à un autre — par le message qui dit la fin d'une lecture — repart d'un écran neuf.
  if (lot && !demo) return <Batch key={lot} id={lot} onBack={() => setParams({ vue: "imports" }, { replace: true })} />;
  return <Vault />;
}

/** Ce que l'adresse dit des filtres. Une valeur inconnue est écartée : le serveur la refuserait. */
function filtersOf(params: URLSearchParams): VaultFilters {
  const known = (key: string, labels: Record<string, string>) => {
    const value = params.get(key);
    return value && Object.keys(labels).includes(value) ? value : undefined;
  };
  const year = params.get("annee");
  return {
    domain: known("domaine", DOMAIN_LABELS),
    kind: known("type", KIND_LABELS),
    topic: known("nature", TOPIC_LABELS),
    year: year && isVaultYear(year) ? year : undefined,
    due: params.get("echeance") === "1",
    mine: params.get("prive") === "1",
  };
}

/** La recherche et les filtres, tels que le serveur les lit. */
function filterQuery(f: VaultFilters, q: string): string {
  const sp = new URLSearchParams();
  if (q) sp.set("q", q);
  if (f.domain) sp.set("domain", f.domain);
  if (f.kind) sp.set("kind", f.kind);
  if (f.topic) sp.set("topic", f.topic);
  if (f.year) sp.set("year", f.year);
  if (f.due) sp.set("due", "1");
  if (f.mine) sp.set("mine", "1");
  return sp.toString();
}

/** Ce que « Tout effacer » retire de l'adresse : la recherche et chaque filtre — le tri reste. */
const CLEARED = { q: null, domaine: null, type: null, nature: null, annee: null, echeance: null, prive: null };
/** Le serveur ne lit pas une recherche plus longue. */
const SEARCH_MAX = 100;

type DocPage = { documents: DocSummary[]; hasMore: boolean; searched?: "texte" | "titres" | "courts" | null };

function Vault() {
  const roomy = useRoomy();
  const wide = useMedia("(min-width: 768px)");
  const demo = useDemo();
  const [params, setParams] = useSearchParams();
  const patch = useCallback(
    (changes: Record<string, string | null>) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [key, value] of Object.entries(changes)) {
            if (value == null) next.delete(key);
            else next.set(key, value);
          }
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );
  const filters = filtersOf(params);
  const openId = params.get("id") ? Number(params.get("id")) : null;
  const view = params.get("vue") === "imports" && !demo ? "imports" : "documents";
  const ctx = useContextMenu();

  // La recherche est dans l'adresse. Le champ l'écrit une fois la frappe finie, et la suit quand elle change de
  // dehors — un lien, « Tout effacer », la page d'avant : `seen` est celle que le champ a déjà suivie, `sent` celle
  // qu'il vient d'écrire, pour ne pas reprendre à la personne ce qu'elle a frappé pendant que l'adresse changeait.
  const q = (params.get("q") ?? "").trim().slice(0, SEARCH_MAX);
  const [search, setSearch] = useState(q);
  const [seen, setSeen] = useState(q);
  const [sent, setSent] = useState(q);
  if (q !== seen) {
    setSeen(q);
    if (q !== sent) {
      setSent(q);
      setSearch(q);
    }
  }
  useEffect(() => {
    const typed = search.trim();
    if (typed === q) return;
    const timer = setTimeout(() => {
      setSent(typed);
      patch({ q: typed || null });
    }, 300);
    return () => clearTimeout(timer);
  }, [search, q, patch]);

  const searching = q.length > 0;
  const filtering = searching || activeFilters(filters).length > 0;
  // Le tri choisi est dans l'adresse ; sans choix, la liste prend le sien — nul : la pertinence, pendant une recherche.
  const natural = defaultOrder({ searching, due: !!filters.due });
  const chosen = vaultOrder(params.get("tri"), params.get("sens"));
  const order = chosen ?? natural;
  const setOrder = (next: VaultOrder | null) => patch(next && !(next.key === natural?.key && next.dir === natural.dir) ? { tri: next.key, sens: next.dir } : { tri: null, sens: null });
  const clearAll = () => {
    setSearch("");
    patch(CLEARED);
  };

  // Imports déjà faits (hors démo, où l'import d'un lot n'existe pas) : onglet « Imports » et rappel de ce qui reste à relire.
  const batches = useQuery({ ...importsQuery, enabled: !demo });
  const lines = batches.data?.batches ?? [];
  const paused = batches.data?.paused === true;
  // Un import que le serveur lit encore a sa carte en tête du Coffre, et sa lecture est suivie : la liste se relit
  // d'elle-même tant qu'elle dure (`ImportWatch`), et sa fin est dite. Il n'« attend la relecture » qu'une fois lu.
  const readingNow = lines.flatMap((b) => {
    const reading = lineReading(b, paused);
    return reading.phase === "lecture" ? [{ id: b.id, name: b.name, reading }] : [];
  });
  const readingIds = readingNow.map((b) => b.id).join(",");
  useEffect(() => {
    for (const id of readingIds.split(",").filter(Boolean)) watchBatch(Number(id));
  }, [readingIds]);
  const toReview = lines.filter((b) => b.status !== "annule" && Number(b.to_review) > 0 && !readingNow.some((r) => r.id === b.id));

  const query = filterQuery(filters, q);
  const list = useInfiniteQuery({
    // Filtres, recherche, tri : la liste reste affichée pendant le chargement de la suivante (pas de squelette).
    placeholderData: keepPreviousData,
    queryKey: ["documents", "liste", query, chosen?.key ?? null, chosen?.dir ?? null],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => {
      const sp = new URLSearchParams(query);
      sp.set("limit", String(PAGE));
      sp.set("offset", String(pageParam));
      if (chosen) {
        sp.set("sort", chosen.key);
        sp.set("dir", chosen.dir);
      }
      return api<DocPage>(`/documents?${sp}`);
    },
    getNextPageParam: (last, all) => (last.hasMore ? all.length * PAGE : undefined),
  });
  // Le compte de chaque filtre, dans la recherche et les filtres en cours : ce que la liste montrerait.
  const facets = useQuery({ placeholderData: keepPreviousData, queryKey: ["documents", "comptes", query], queryFn: () => api<Facets>(`/documents/facets${query ? `?${query}` : ""}`) });
  const rows = useMemo(() => list.data?.pages.flatMap((p) => p.documents) ?? [], [list.data]);
  // Une recherche de moins de trois lettres ne se fait que dans les titres : l'écran le dit.
  const titlesOnly = searching && list.data?.pages[0]?.searched === "courts";
  // Les années en intertitres n'ont de sens que dans une liste rangée par date.
  const byDate = order?.key === "date";
  const groups = useMemo(() => {
    if (!byDate) return [{ title: searching ? t("Résultats") : null, items: rows }];
    const out: { title: string | null; items: DocSummary[] }[] = [];
    for (const d of rows) {
      const title = d.doc_date?.slice(0, 4) ?? t("Sans date");
      const last = out.at(-1);
      if (last?.title === title) last.items.push(d);
      else out.push({ title, items: [d] });
    }
    return out;
  }, [rows, byDate, searching]);

  const openBatch = (id: number) => setParams({ lot: String(id) });
  const open = (id: number) => patch({ id: String(id) });

  // La fiche ouverte mène au document d'avant et à celui d'après, dans la liste telle qu'elle est filtrée et rangée.
  // Au bout de ce qui est chargé, « suivant » demande la suite de la liste, puis ouvre son premier document.
  const ids = useMemo(() => rows.map((d) => d.id), [rows]);
  const around = neighbours(ids, openId, !!list.hasNextPage);

  // Sélection multiple. `picked` est nul hors du mode ; `anchor` est la dernière ligne touchée, d'où « Maj » étend.
  // Ce qui est coché et n'est plus dans la liste affichée — un filtre posé entre-temps, une recherche — ne compte
  // plus (`sel`) : on n'agit jamais sur ce qu'on ne voit pas.
  const qc = useQueryClient();
  const [picked, setPicked] = useState<ReadonlySet<number> | null>(null);
  const [anchor, setAnchor] = useState<number | null>(null);
  const [bulkEdit, setBulkEdit] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const picking = picked != null;
  const sel = useMemo(() => (picked ? pickedIn(ids, picked) : []), [ids, picked]);
  const pick = (id: number, range = false) => {
    setPicked((p) => pickRow(ids, p ?? new Set(), id, anchor, range));
    setAnchor(id);
  };
  const startPicking = (id?: number) => {
    setPicked(new Set(id == null ? [] : [id]));
    setAnchor(id ?? null);
  };
  const stopPicking = useCallback(() => {
    setPicked(null);
    setAnchor(null);
    setBulkEdit(false);
  }, []);
  const rowPick: RowPick | null = picked ? { has: (id) => picked.has(id), toggle: pick } : null;
  // « Échap » quitte la sélection — sauf devant une fiche, une question ou un menu ouverts, qui la prennent pour
  // eux, et pendant qu'on écrit dans un champ.
  useEffect(() => {
    if (!picking) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) && !(el instanceof HTMLInputElement && el.type === "checkbox")) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return;
      stopPicking();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [picking, stopPicking]);

  /** Le geste groupé, par paquets que le serveur accepte ; chacun vaut pour tous ses documents, ou pour aucun. */
  async function bulk(body: { action: "supprimer" } | { action: "modifier"; patch: BulkPatch }, done: (n: number) => string) {
    const chosen = sel;
    if (!chosen.length || bulkBusy) return;
    setBulkBusy(true);
    try {
      for (const part of chunks(chosen, BULK_MAX)) await api("/documents/bulk", { method: "POST", json: { ids: part, ...body } });
      toast.success(done(chosen.length));
      // La fiche d'un document qui vient de partir n'a plus rien à montrer.
      if (body.action === "supprimer" && openId != null && chosen.includes(openId)) patch({ id: null });
      stopPicking();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("Enregistrement impossible"));
    } finally {
      setBulkBusy(false);
      await invalidateDocuments(qc);
    }
  }
  const editPicked = (changes: BulkPatch) => bulk({ action: "modifier", patch: changes }, (n) => tn("{n} document modifié", "{n} documents modifiés", n));
  async function removePicked() {
    const n = sel.length;
    if (!n || !(await ask(tn("Supprimer {n} document et son fichier ?", "Supprimer {n} documents et leurs fichiers ?", n), { action: t("Supprimer"), danger: true }))) return;
    await bulk({ action: "supprimer" }, (done) => tn("{n} document supprimé", "{n} documents supprimés", done));
  }
  const fetchMore = list.fetchNextPage;
  const moreComing = list.isFetchingNextPage;
  const toNext = around?.next ?? null;
  const goNext = useCallback(async () => {
    if (toNext == null) return;
    if (toNext !== "suite") return patch({ id: String(toNext) });
    if (moreComing) return;
    const more = await fetchMore();
    const all = more.data?.pages.flatMap((p) => p.documents) ?? [];
    const after = all[all.findIndex((d) => d.id === openId) + 1];
    if (after) patch({ id: String(after.id) });
  }, [toNext, moreComing, fetchMore, openId, patch]);
  // Sur téléphone il n'y a qu'un bouton : ce qui se fait est dit par une note, en haut de l'écran.
  const dep = useDeposit({ onBatch: openBatch, onDocument: open }, !wide);
  // Le coffre est vide — pour de bon, pas le temps qu'une liste filtrée laisse la place à l'autre.
  const bare = !filtering && list.isSuccess && !list.isPlaceholderData && rows.length === 0;
  const total = facets.data?.total;
  const toPrev = around?.prev ?? null;
  const siblings: SheetSiblings | null = around
    ? {
        prev: toPrev != null ? () => patch({ id: String(toPrev) }) : null,
        next: toNext != null ? goNext : null,
        prevLabel: t("Document précédent"),
        nextLabel: t("Document suivant"),
        // Le compte vient d'une autre lecture que la liste : il n'est dit que s'il la couvre.
        place: total != null && total > around.at ? { n: around.at + 1, total } : null,
      }
    : null;

  const field = <SearchField value={search} onChange={setSearch} compact={wide} />;
  const bulkBar = (className?: string) => (
    <VaultBulkBar
      n={sel.length}
      shown={ids.length}
      more={!!list.hasNextPage}
      busy={bulkBusy}
      stacked={!roomy}
      onAll={() => setPicked(pickAll(ids, new Set(sel)))}
      onEdit={() => setBulkEdit(true)}
      onRemove={() => void removePicked()}
      onDone={stopPicking}
      className={className}
    />
  );
  // Le compte de la liste, « Tout effacer » et « Sélectionner ». La ligne défile avec la liste, sous la barre
  // collée : collée elle aussi, elle prendrait une ligne de documents à tout le monde, tout le temps. En sélection,
  // la barre des gestes la remplace — dans la barre collée, elle, pour rester en vue. Sur ordinateur les deux ont la
  // même hauteur, écrite dans la même unité : entrer dans la sélection ne déplace aucune ligne, en densité compacte
  // non plus.
  const countLine = (className: string) => (
    <p className={clsx("flex flex-wrap items-center gap-x-3 gap-y-0.5 px-1 text-[13px] text-muted", className)} data-vault="compte">
      {total != null && <span role="status">{tn("{n} document", "{n} documents", total, { n: total })}</span>}
      {titlesOnly && <span>{t("Moins de trois lettres : cherché dans les titres seulement.")}</span>}
      {filtering && (
        <button type="button" onClick={clearAll} className="press font-medium text-accent">
          {t("Tout effacer")}
        </button>
      )}
      {rows.length > 1 && !picking && (
        <button type="button" onClick={() => startPicking()} className="press ml-auto font-medium text-accent" data-vault="selectionner">
          {t("Sélectionner")}
        </button>
      )}
    </p>
  );
  const pills = (className: string) => (
    <VaultFilterBar filters={filters} facets={facets.data} onChange={patch} popover={wide} sort={roomy ? undefined : { chosen, shown: order, searching, onChange: setOrder }} className={className} />
  );

  return (
    <>
      <PageHeader title={t("Coffre")} subtitle={t("Tous tes papiers au même endroit : dépose, Pécule range et lit")} right={wide && bare ? undefined : <DepositButton dep={dep} wide={wide} />} />
      {wide && dep.progress ? <DepositBanner progress={dep.progress} /> : wide && bare ? <DropZone dep={dep} /> : null}
      {readingNow.slice(0, 3).map((b) => (
        <ReadingCard key={b.id} name={b.name} reading={b.reading} onOpen={() => openBatch(b.id)} />
      ))}
      {view === "documents" && <ReviewCard batches={toReview} onOpen={openBatch} onAll={() => patch({ vue: "imports" })} />}
      {lines.length > 0 && (
        <Tabs
          value={view}
          options={[
            { value: "documents", label: t("Documents") },
            { value: "imports", label: t("Imports"), count: lines.length },
          ]}
          onChange={(v) => patch({ vue: v === "imports" ? "imports" : null })}
        />
      )}
      {view === "imports" ? (
        <ImportsList lines={lines} paused={paused} onOpen={openBatch} />
      ) : (
        <div>
          {bare ? null : wide ? (
            // Ordinateur : les pastilles passent à la ligne, toutes en vue — une rangée qui défile de côté ne se devine
            // pas à la souris. À côté d'un tableau, le champ partage leur rangée tant qu'elles y tiennent.
            <StuckBar>
              <div className={roomy ? "min-w-44 max-w-80 flex-1" : "w-full"}>{field}</div>
              {pills("min-w-0 px-px")}
              {/* La barre reste tant qu'on sélectionne, même devant une liste qu'un filtre a vidée : c'est par elle qu'on en sort. */}
              {/* Ses marges rendent l'écart entre deux rangées de la barre collée : elle n'ajoute que sa hauteur, celle du compte. */}
              {picking && bulkBar("-mb-1 -mt-0.5 w-full")}
            </StuckBar>
          ) : (
            <div className="sticky top-[calc(44px+env(safe-area-inset-top))] z-20 -mx-4 bg-bg/90 px-4 pb-2 pt-1 backdrop-blur-xl" data-vault="barre">
              {field}
              {pills("-mx-4 mt-2 px-4 py-0.5")}
              {/* Téléphone : la barre de la sélection reste sous le pouce pendant qu'on défile, et le compte lui laisse la place. */}
              {picking && bulkBar("mt-2 py-0.5")}
            </div>
          )}

          {list.error && <ErrorBox error={list.error} />}
          {rows.length > 0 && !picking && countLine(wide ? "min-h-8" : "mb-2 mt-1")}
          {list.isLoading ? (
            <Spinner />
          ) : rows.length === 0 ? (
            filtering ? (
              <Empty>
                <p>{searching && !activeFilters(filters).length ? t("Aucun document ne contient ces mots.") : t("Aucun document ne passe ces filtres.")}</p>
                {titlesOnly && <p className="mt-1">{t("Moins de trois lettres : cherché dans les titres seulement.")}</p>}
                <button type="button" onClick={clearAll} className="press mt-3 font-medium text-accent">
                  {t("Tout effacer")}
                </button>
              </Empty>
            ) : bare ? (
              <EmptyState icon={FolderOpen} title={t("Le coffre est vide")} docs={t("Pécule lit ce que tu déposes : il le nomme, le range, et te propose ce qu'il y trouve pour tes écrans.")} here help="coffre">
                {wide ? t("Glisse un fichier ou un dossier dans la zone ci-dessus : contrats, avis, bulletins, actes, garanties. Chacun est gardé, rangé par domaine, et se retrouve par ses mots.") : t("Ajoute un PDF ou une photo : contrats, avis, bulletins, actes, garanties. Chacun est gardé, rangé par domaine, et se retrouve par ses mots.")}
              </EmptyState>
            ) : null
          ) : roomy ? (
            <>
              <DataTable
                rows={rows}
                columns={rowPick ? [titleColumn(rowPick), ...DOC_COLUMNS.slice(1)] : DOC_COLUMNS}
                rowKey={(d) => String(d.id)}
                selectedKey={!picking && openId != null ? String(openId) : null}
                // En sélection, un clic coche — « Maj » étend depuis la dernière ligne touchée ; hors d'elle, « ⌘ » ou
                // « Ctrl » y entre par cette ligne, comme dans une liste de fichiers.
                onRowClick={(d, held) => (picking ? pick(d.id, !!held?.shift) : held?.mod ? startPicking(d.id) : open(d.id))}
                rowKeys={!picking}
                // « Maj » et un clic étendraient aussi la sélection du texte de la page.
                rowClassName={picking ? (d) => clsx("select-none", picked.has(d.id) && "bg-accent-soft/60 hover:bg-accent-soft/60") : undefined}
                onContextMenu={(d, e) =>
                  ctx.open(e, [
                    { label: t("Ouvrir la fiche"), icon: <PanelRight size={14} />, onSelect: () => open(d.id) },
                    { label: t("Ouvrir le fichier"), icon: <FileDown size={14} />, disabled: !d.file_mime, onSelect: () => window.open(`/api/documents/${d.id}/file`, "_blank", "noopener") },
                    picked?.has(d.id)
                      ? { label: t("Désélectionner"), icon: <ListTodo size={14} />, onSelect: () => pick(d.id) }
                      : { label: t("Sélectionner"), icon: <ListTodo size={14} />, onSelect: () => (picking ? pick(d.id) : startPicking(d.id)) },
                    "separator",
                    { label: t("Demander à l'assistant"), icon: <MessageSquare size={14} />, onSelect: () => askAssistant(t("Résume-moi le document « {titre} » et ce qu'il implique pour nous.", { titre: d.title })) },
                    { label: t("Copier le titre"), icon: <Copy size={14} />, onSelect: () => navigator.clipboard.writeText(d.title).then(() => toast.success(t("Titre copié"))) },
                  ])
                }
                sort={order}
                onSortChange={(next) => setOrder(next ? vaultOrder(next.key, next.dir) : null)}
                headTop="calc(var(--shell-top) + var(--vault-bar, 3.25rem))"
              />
              <ContextMenu menu={ctx.menu} onClose={ctx.close} />
              {list.hasNextPage && (
                <button type="button" onClick={() => list.fetchNextPage()} disabled={list.isFetchingNextPage} className="mt-3 w-full rounded-md py-2 text-[13px] font-medium text-accent hover:bg-accent-soft">
                  {list.isFetchingNextPage ? t("Chargement…") : t("Afficher plus")}
                </button>
              )}
            </>
          ) : (
            <div className="space-y-4">
              {groups.map((g) => (
                <section key={g.title ?? ""}>
                  {g.title && <h2 className="mb-1.5 px-1 text-sm font-semibold text-muted">{g.title}</h2>}
                  <Card className="divide-y divide-line">
                    {g.items.map((d) => (
                      <DocRow key={d.id} d={d} onClick={() => open(d.id)} onMod={() => startPicking(d.id)} pick={picked ? { on: picked.has(d.id), toggle: (range) => pick(d.id, range) } : undefined} />
                    ))}
                  </Card>
                </section>
              ))}
              {list.hasNextPage && (
                <button type="button" onClick={() => list.fetchNextPage()} disabled={list.isFetchingNextPage} className="press card w-full py-3 font-medium text-accent">
                  {list.isFetchingNextPage ? t("Chargement…") : t("Afficher plus")}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {openId != null && <DocumentSheet id={openId} onClose={() => patch({ id: null })} seed={around ? rows[around.at] : null} around={siblings} />}
      {picking && <BulkEditSheet open={bulkEdit && sel.length > 0} n={sel.length} onClose={() => setBulkEdit(false)} onSave={editPicked} />}
    </>
  );
}

/**
 * La recherche et les filtres, collés sous la barre du haut (ordinateur). Leur hauteur change — les pastilles passent
 * à la ligne dans une fenêtre étroite, dans une autre langue — : elle est écrite en variable sur le bloc qui porte la
 * liste (`--vault-bar`), et l'en-tête du tableau se colle juste dessous. L'observateur suit bien un bloc dont la
 * hauteur change, mais ce qu'il écrit ne déplace qu'un en-tête collé : la taille de rien n'en dépend, il ne peut pas
 * se relancer lui-même.
 */
function StuckBar({ children }: { children: ReactNode }) {
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = bar.current;
    const host = el?.parentElement;
    if (!el || !host) return;
    const write = () => host.style.setProperty("--vault-bar", `${el.offsetHeight}px`);
    write();
    const ro = new ResizeObserver(write);
    ro.observe(el);
    return () => {
      ro.disconnect();
      host.style.removeProperty("--vault-bar");
    };
  }, []);
  return (
    <div ref={bar} className="sticky top-[var(--shell-top)] z-20 flex flex-wrap items-center gap-x-2 gap-y-1.5 bg-bg py-2" data-vault="barre">
      {children}
    </div>
  );
}

/** Le champ de recherche du coffre ; `compact` : dans la rangée des filtres, sur ordinateur. */
function SearchField({ value, onChange, compact }: { value: string; onChange: (value: string) => void; compact: boolean }) {
  return (
    <label className={clsx("card flex items-center gap-2", compact ? "h-9 px-3" : "px-4 py-3")}>
      <Search size={compact ? 15 : 18} className="shrink-0 text-muted" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t("Chercher dans le texte des documents…")}
        maxLength={SEARCH_MAX}
        className={clsx("w-full min-w-0 bg-transparent outline-none placeholder:text-muted", compact ? "text-[13px]" : "text-[16px]")}
        enterKeyHint="search"
      />
      {value && (
        <button type="button" onClick={() => onChange("")} aria-label={t("Effacer")}>
          <X size={compact ? 15 : 18} className="text-muted" />
        </button>
      )}
    </label>
  );
}

/**
 * Ce qui attend la relecture, en une ligne : un seul import, on l'ouvre ; plusieurs, on va à leur liste. Une carte
 * par import repoussait les documents sous le bas de l'écran.
 */
function ReviewCard({ batches, onOpen, onAll }: { batches: BatchLine[]; onOpen: (id: number) => void; onAll: () => void }) {
  if (!batches.length) return null;
  const one = batches.length === 1 ? batches[0] : null;
  const files = batches.reduce((n, b) => n + Number(b.to_review), 0);
  return (
    <button type="button" onClick={() => (one ? onOpen(one.id) : onAll())} className="press card @container mb-3 flex w-full items-center gap-3 px-4 py-3 text-left md:py-2.5" data-vault="a-relire">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-warn/15 text-warn">
        <ListChecks size={16} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] font-medium">{one ? t("Import « {nom} »", { nom: one.name }) : tn("{n} import attend ta relecture", "{n} imports attendent ta relecture", batches.length, { n: batches.length })}</span>
        <span className="block text-xs text-muted">{one ? tn("{n} fichier attend ta relecture", "{n} fichiers attendent ta relecture", files, { n: files }) : tn("{n} fichier à relire", "{n} fichiers à relire", files, { n: files })}</span>
      </span>
      {/* Sur une carte étroite, le chevron suffit : le libellé long coupait le titre. */}
      <span className={clsx("shrink-0 text-[13px] font-medium text-accent", !one && "hidden @[27rem]:inline")}>{one ? t("Relire") : t("Voir les imports")}</span>
      <ChevronRight size={16} className="shrink-0 text-muted" />
    </button>
  );
}

/* ---------- Dépôt ---------- */

type DepositTargets = { onBatch: (id: number) => void; onDocument?: (id: number) => void };

/**
 * Dépôt au coffre, même logique partout. Un lot (plusieurs fichiers, un dossier) ouvre un import : chaque fichier est
 * rangé, lu et proposé à la relecture. Un fichier seul choisi au téléphone (`quick`), ou tout dépôt en démo (où
 * l'import d'un lot n'existe pas), est rangé tout de suite. Monté une fois, par le Coffre : ce qui est déposé
 * ailleurs lui est remis.
 *
 * Un dépôt se voit : le pourtour s'éclaire à l'instant où il est pris, puis ce qui se fait est dit en grand — par
 * l'encart du dépôt sur ordinateur, par une note posée en haut de l'écran sur téléphone (`note`).
 */
function useDeposit({ onBatch, onDocument }: DepositTargets, note = false) {
  const qc = useQueryClient();
  const demo = useDemo();
  const ai = useAiReady(!demo);
  const [progress, setProgress] = useState<Progress | "rangement" | null>(null);

  async function fileNow(file: File) {
    const r = await uploadToInbox(file);
    await Promise.all([invalidateDocuments(qc), invalidateInvoices(qc)]);
    if (r.type === "invoice") toast.success(t("C'est une facture : rangée dans Factures (« {titre} »)", { titre: r.title }));
    else toast.success(r.created ? t("Rangé : « {titre} »", { titre: r.title }) : t("Document déjà dans le coffre"));
    if (r.type === "document") onDocument?.(r.id);
  }

  async function deposit(picked: Picked[], quick = false) {
    if (!picked.length || progress) return;
    flashDrop();
    const now = demo || (quick && picked.length === 1);
    // Un fichier rangé tout de suite est lu pendant qu'on attend : la note le dit. Un lot, lui, n'est ici qu'envoyé —
    // sa lecture a son encart, sur l'écran de l'import.
    const done = note ? readingNote(now ? (ai ? t("Pécule lit ton document…") : t("Pécule range ton document…")) : t("Pécule prend tes fichiers…"), picked.length === 1 ? picked[0].file.name : undefined) : null;
    try {
      if (now) {
        setProgress("rangement");
        for (const p of picked.slice(0, 5)) await fileNow(p.file);
        return;
      }
      const name = picked[0].path.includes("/") ? picked[0].path.split("/")[0] : picked.length === 1 ? picked[0].path : t("Fichiers du {date}", { date: dateFr(new Date().toLocaleDateString("sv-SE")) });
      const batch = await startImport(name, picked, setProgress);
      // La lecture commence sur le serveur : elle est suivie d'où qu'on soit, sa fin sera dite.
      watchBatch(batch.id);
      void qc.invalidateQueries({ queryKey: ["imports"] });
      onBatch(batch.id);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Envoi impossible"));
    } finally {
      done?.();
      setProgress(null);
    }
  }
  // Ce qui est déposé ailleurs — glissé sur la fenêtre, choisi par le menu de l'appli de bureau — arrive ici.
  useHandedOver((picked) => void deposit(picked));
  return { progress, deposit, demo };
}
type Deposit = ReturnType<typeof useDeposit>;

const progressLabel = (p: Progress | "rangement") =>
  p === "rangement" ? t("Rangement…") : p.step === "empreintes" ? t("Préparation des fichiers… {a} sur {b}", { a: p.done, b: p.total }) : t("Envoi… {a} sur {b}", { a: p.done, b: p.total });

/** Ce qu'un téléphone propose de choisir : un document ou sa photo, un export de la banque. */
const PHONE_FILES = "application/pdf,image/*,.txt,.md,.csv,.ofx,.qfx,.qif";

/**
 * Le bouton du dépôt, dans l'en-tête. Sur téléphone, « Ajouter » : une photo ou un PDF est rangé tout de suite,
 * plusieurs fichiers ouvrent un import. Sur ordinateur, « Déposer » propose des fichiers ou un dossier entier — et
 * la fenêtre prend ce qu'on y glisse, d'où qu'on soit.
 */
function DepositButton({ dep, wide }: { dep: Deposit; wide: boolean }) {
  const { progress, deposit, demo } = dep;
  const files = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const menu = useContextMenu();
  const choice = wide && !demo;
  const take = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) void deposit(pickedFiles(e.target.files), !wide);
    e.target.value = "";
  };
  return (
    <>
      <input ref={files} type="file" multiple={!demo} accept={wide ? undefined : PHONE_FILES} className="hidden" onChange={take} />
      {choice && <input ref={folder} type="file" webkitdirectory="" multiple className="hidden" onChange={take} />}
      <button
        type="button"
        disabled={!!progress}
        aria-haspopup={choice ? "menu" : undefined}
        title={choice ? t("Tu peux aussi glisser des fichiers ou un dossier sur la fenêtre") : undefined}
        onClick={(e) =>
          choice
            ? menu.openAt(e.currentTarget, [
                { label: t("Choisir des fichiers"), icon: <Files size={14} />, onSelect: () => files.current?.click() },
                { label: t("Choisir un dossier"), icon: <FolderUp size={14} />, onSelect: () => folder.current?.click() },
              ])
            : files.current?.click()
        }
        className="press flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 text-[14px] font-semibold text-white shadow-[0_1px_2px_color-mix(in_srgb,var(--color-accent)_30%,transparent)] disabled:opacity-50"
        data-vault="deposer"
      >
        {progress ? <span className="size-4 animate-spin rounded-full border-2 border-white border-t-transparent" /> : <Plus size={16} />}
        {progress ? (progress === "rangement" ? t("Rangement…") : t("Envoi…")) : wide ? t("Déposer") : t("Ajouter")}
      </button>
      <ContextMenu menu={menu.menu} onClose={menu.close} />
    </>
  );
}

/** Pendant qu'il prend des fichiers, le Coffre le dit en grand (ordinateur) — et se ramène en vue : on a pu déposer en bas d'une longue liste. */
function DepositBanner({ progress }: { progress: Progress | "rangement" }) {
  const zone = useRef<HTMLElement>(null);
  useEffect(() => {
    zone.current?.scrollIntoView({ block: "nearest" });
  }, []);
  const ratio = progress !== "rangement" && progress.total > 1 ? progress.done / progress.total : null;
  return (
    <section ref={zone} aria-label={t("Déposer des documents")} className="doc-feature read-banner mb-5 flex scroll-mt-[calc(var(--shell-top)+1rem)] items-center gap-4 rounded-xl px-5 py-4" data-phase="lecture" data-reading="depot">
      <span className="relative grid size-12 shrink-0 place-items-center text-accent">
        <ReadRing className="read-ring-lg absolute inset-0" />
        <FolderUp size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold">{t("Pécule prend tes fichiers…")}</p>
        <p role="status" className="mt-0.5 text-[13px] text-muted">
          {progressLabel(progress)}
        </p>
        <ReadGauge className="mt-2.5 max-w-md" ratio={ratio} live label={t("Avancement de l'envoi")} />
      </div>
    </section>
  );
}

/**
 * La grande zone de dépôt (ordinateur), tant que le coffre est vide : on y glisse des fichiers ou un dossier, depuis
 * n'importe où dans la page. Dès qu'il a un document, elle laisse sa place à la liste — le bouton de l'en-tête et la
 * fenêtre entière prennent les dépôts.
 */
function DropZone({ dep }: { dep: Deposit }) {
  const { deposit, demo } = dep;
  const folder = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  // La fenêtre entière reçoit le dépôt, d'où qu'on soit (components/DropAnywhere.tsx) : ici, c'est cette zone qui
  // s'allume, et les fichiers sont remis au Coffre (`useDeposit`).
  const over = useDropHover();
  useDropZone();
  const pick = (list: FileList | null, input: HTMLInputElement | null) => {
    if (list?.length) void deposit(pickedFiles(list));
    if (input) input.value = "";
  };
  return (
    <section
      aria-label={t("Déposer des documents")}
      className={clsx(
        "relative mb-5 flex items-center gap-4 overflow-hidden rounded-xl border-2 border-dashed px-5 py-4 transition-[border-color,background-color,transform] duration-150",
        over ? "scale-[1.005] border-accent bg-accent-soft" : "border-line bg-card/60 hover:border-accent/50",
      )}
    >
      <span className={clsx("grid size-12 shrink-0 place-items-center rounded-xl transition-colors", over ? "bg-accent text-white" : "bg-accent-soft text-accent")}>
        <FolderUp size={22} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold">{over ? t("Dépose : Pécule s'occupe du reste") : demo ? t("Glisse ici un fichier") : t("Glisse ici un dossier ou des fichiers")}</p>
        <p className="mt-0.5 max-w-3xl text-[12.5px] leading-snug text-muted">
          {demo
            ? t("PDF ou photo : le fichier est rangé tout de suite. L'import d'un dossier entier, avec lecture des données, n'est pas proposé en mode démo.")
            : t("PDF, photos, exports de la banque : chaque fichier est rangé, et Pécule lit ceux qu'il reconnaît (bulletins de paie, avis d'impôt, relevés, contrats, factures) pour te proposer leurs données. Rien n'est écrit sans ta validation.")}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap justify-end gap-2">
        <button type="button" onClick={() => files.current?.click()} className="press flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-[13px] font-medium text-white shadow-[0_1px_2px_color-mix(in_srgb,var(--color-accent)_30%,transparent)]">
          <Plus size={15} /> {demo ? t("Choisir un fichier") : t("Choisir des fichiers")}
        </button>
        {!demo && (
          <button type="button" onClick={() => folder.current?.click()} className="press rounded-md border border-line bg-card px-3 py-1.5 text-[13px] font-medium hover:text-accent">
            {t("Choisir un dossier")}
          </button>
        )}
      </div>
      <input ref={folder} type="file" webkitdirectory="" multiple className="hidden" onChange={(e) => pick(e.target.files, e.target)} />
      <input ref={files} type="file" multiple={!demo} className="hidden" onChange={(e) => pick(e.target.files, e.target)} />
    </section>
  );
}

/** Imports déjà faits : un lot se rouvre pour relire, valider ou annuler ce qu'il a apporté. */
function ImportsList({ lines, paused, onOpen }: { lines: BatchLine[]; paused: boolean; onOpen: (id: number) => void }) {
  if (!lines.length) return <Empty>{t("Aucun import pour l'instant.")}</Empty>;
  return (
    <>
      <Card className="divide-y divide-line">
        {lines.map((b) => {
          const reading = lineReading(b, paused);
          return (
            <button key={b.id} type="button" onClick={() => onOpen(b.id)} className={clsx("press flex w-full items-center gap-3 px-4 py-3 text-left md:py-2.5", reading.phase === "lecture" && "read-sheen")}>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium md:text-[14px]">{b.name}</span>
                <span className="block text-xs text-muted">
                  {dateFr(b.created_at.slice(0, 10))} · {tn("{n} fichier", "{n} fichiers", Number(b.files), { n: Number(b.files) })}
                  {b.status === "annule" ? ` · ${t("annulé")}` : Number(b.to_review) > 0 ? ` · ${t("{n} à relire", { n: Number(b.to_review) })}` : ""}
                  {reading.phase === "pause" && ` · ${t("lecture en pause")}`}
                </span>
                {reading.phase === "lecture" && (
                  <span className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-accent">
                    <ReadRing className="size-3" /> {readingText(reading)}
                  </span>
                )}
              </span>
              <ChevronRight size={17} className="shrink-0 text-muted" />
            </button>
          );
        })}
      </Card>
      <p className="mt-3 px-1 text-xs text-muted">
        {t("Chaque fichier est rangé au coffre. Ceux que Pécule sait lire donnent une proposition, que tu relis avant qu'elle ne soit écrite dans tes écrans ; tout import peut être annulé. La lecture passe par ton fournisseur d'IA : le coût est estimé avant, mesuré ensuite, et plafonné par lot.")}
      </p>
    </>
  );
}

/**
 * Une ligne de la liste, là où elle n'est pas un tableau : l'icône de son type, son titre en entier sur deux lignes
 * — les titres du coffre sont longs —, et son échéance écrite, pas une icône seule.
 */
/**
 * La ligne d'un document, là où le tableau n'a pas sa place. `pick` : sélection multiple — la ligne se coche au lieu
 * de s'ouvrir, et sa case prend la place de l'icône : le texte ne bouge pas.
 */
function DocRow({ d, onClick, onMod, pick }: { d: DocSummary; onClick: () => void; onMod: () => void; pick?: { on: boolean; toggle: (range: boolean) => void } }) {
  const expired = d.expires_at != null && d.expires_at < today();
  return (
    <button
      type="button"
      role={pick ? "checkbox" : undefined}
      aria-checked={pick ? pick.on : undefined}
      // Hors de la sélection, « ⌘ » ou « Ctrl » y entre par cette ligne, comme dans le tableau.
      onClick={(e) => (pick ? pick.toggle(e.shiftKey) : e.metaKey || e.ctrlKey ? onMod() : onClick())}
      className={clsx("press flex w-full items-start gap-3 px-4 py-3 text-left", pick?.on && "bg-accent-soft/60")}
    >
      {pick ? (
        // La case tient dans la place de l'icône (40 points) : la ligne garde sa hauteur et son retrait.
        <span className="grid size-10 shrink-0 place-items-center">
          <PickBox on={pick.on} />
        </span>
      ) : (
        <DocIcon kind={d.kind} mime={d.file_mime} />
      )}
      <div className="min-w-0 flex-1">
        <div className="line-clamp-2 text-[15px] font-medium leading-snug">{d.title}</div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-1 text-xs text-muted">
          {/* Le point suit ce qu'il sépare : une précision passée à la ligne ne commence pas par lui. */}
          <span>{KIND_LABELS[d.kind] ?? d.kind} ·</span>
          <span>
            {(d.topic && TOPIC_LABELS[d.topic]) || (DOMAIN_LABELS[d.domain] ?? d.domain)}
            {d.doc_date && " ·"}
          </span>
          {d.doc_date && <span>{dateFr(d.doc_date)}</span>}
          {d.owner_user_id != null && <Lock size={11} className="shrink-0" aria-label={t("Privé")} />}
        </div>
        {d.expires_at && (
          <div className={clsx("mt-0.5 flex items-center gap-1 text-xs", expired ? "text-warn" : "text-accent")}>
            <CalendarClock size={12} className="shrink-0" aria-hidden />
            {expired ? t("Échu depuis le {date}", { date: dateFr(d.expires_at) }) : t("Échéance le {date}", { date: dateFr(d.expires_at) })}
          </div>
        )}
        {d.snippet && <div className="mt-0.5 line-clamp-2 text-xs text-muted">{d.snippet}</div>}
      </div>
    </button>
  );
}
