import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronRight, FileSearch } from "lucide-react";
import { toast } from "sonner";
import { invalidateDocuments, invalidateInvoices, useDemo } from "../api.ts";
import { cn } from "../cn.ts";
import type { BatchLine, ImportBatch } from "../importer.ts";
import { importsQuery, unwatchBatch, useDropFlash, useWatchedBatches } from "../reading.ts";
import { FLASH_MS, NOTE_DELAY_MS, WATCH_EVERY_MS, batchLeft, leftAside, lineLeft, lineReading, readingEnded, readingNames, readingOf, readingRatio, type Reading, type ReadingPhase } from "../../lib/reading.ts";
import { VAULT_PATH } from "../../lib/deposit.ts";
import { t, tn } from "../../lib/i18n.ts";
import "../../styles/lecture.css";

/*
 * La lecture d'un document, rendue visible. Un dépôt passe par deux temps que l'écran ne disait qu'en petit : l'envoi,
 * puis la lecture par l'IA, qui se fait sur le serveur et dure. Ici : l'éclat du pourtour à l'instant où le dépôt est
 * pris (`DropFlash`), l'encart en tête d'un import pendant sa lecture (`ReadingBanner`), sa carte dans le Coffre
 * (`ReadingCard`), la note posée par-dessus l'écran quand on attend une lecture sur place (`readingNote`), et le
 * message qui dit la fin d'une lecture à qui est parti ailleurs (`ImportWatch`). Allure : src/styles/lecture.css ;
 * règles pures : src/lib/reading.ts.
 */

/** Le pourtour de l'écran s'éclaire une fois : « c'est pris ». Monté une fois, dans la coquille. */
export function DropFlash() {
  const at = useDropFlash();
  const [shown, setShown] = useState(0);
  useEffect(() => {
    // Un éclat d'avant — la coquille remontée après lui — ne se rejoue pas.
    const left = at + FLASH_MS - Date.now();
    if (!at || left <= 0) return;
    setShown(at);
    const timer = setTimeout(() => setShown(0), left + 80);
    return () => {
      clearTimeout(timer);
    };
  }, [at]);
  if (!shown) return null;
  return (
    <div key={shown} className="drop-flash" aria-hidden="true">
      <i />
    </div>
  );
}

/** L'anneau qui tourne : il prend la couleur du texte et la taille qu'on lui donne. */
export function ReadRing({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("read-ring", className)} />;
}

/** L'anneau autour de son signe : Pécule lit ici. */
function ReadingMark({ small }: { small?: boolean }) {
  return (
    <span className={cn("relative grid shrink-0 place-items-center text-accent", small ? "size-9" : "size-12")}>
      <ReadRing className="read-ring-lg absolute inset-0" />
      <FileSearch size={small ? 16 : 20} aria-hidden="true" />
    </span>
  );
}

/** La jauge de ce qui est fait. Sans part à montrer (`ratio` absent), elle va et vient. `live` : la lecture dure. */
export function ReadGauge({ ratio, live, label, className }: { ratio?: number | null; live?: boolean; label: string; className?: string }) {
  const percent = ratio == null ? null : Math.round(Math.min(1, Math.max(0, ratio)) * 100);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent ?? undefined}
      data-live={live && percent != null ? "" : undefined}
      data-indeterminate={percent == null ? "" : undefined}
      className={cn("read-gauge", className)}
    >
      <i style={percent == null ? undefined : { width: `${percent}%` }} />
    </div>
  );
}

/** Ce qu'on lit en ce moment : le nom du fichier, et combien d'autres avec lui — ou la file d'attente. */
function nowReading(batch: ImportBatch): string {
  const names = readingNames(batch.items);
  if (!names) return t("Dans la file d'attente…");
  return names.others > 0 ? tn("En cours : {nom} et {n} autre", "En cours : {nom} et {n} autres", names.others, { nom: names.first, n: names.others }) : t("En cours : {nom}", { nom: names.first });
}

/**
 * L'encart en tête d'un import. Pendant la lecture : l'anneau, ce qui est lu, la jauge, et le rappel qu'on peut
 * partir. Une fois finie — si l'écran l'a vue se faire (`saw`) — : ce qu'elle laisse à relire. Rien pour un import
 * qu'on rouvre au repos, ni pour une lecture en pause, que ses cartes d'alerte disent déjà.
 */
export function ReadingBanner({ batch, saw, onReview }: { batch: ImportBatch; saw: boolean; onReview: () => void }) {
  const r = readingOf(batch.counts, batch);
  const { review, failed, noted } = batchLeft(batch.counts, batch.items);
  if (batch.status === "annule") return null;
  if (r.phase === "lecture") {
    return (
      <section className="doc-feature read-banner rounded-[var(--radius-card)] p-4 md:p-5" data-phase="lecture" data-reading="lecture">
        <div className="flex items-center gap-3.5 md:gap-4">
          <ReadingMark />
          <div className="min-w-0 flex-1">
            <p role="status" className="text-[16px] font-semibold leading-tight md:text-[15px]">
              {batch.ai ? tn("Pécule lit ton document", "Pécule lit tes documents", r.total) : tn("Pécule range ton fichier", "Pécule range tes fichiers", r.total)}
            </p>
            <p className="mt-0.5 truncate text-[13px] text-muted">{nowReading(batch)}</p>
          </div>
          {r.total > 1 && <span className="figure shrink-0 whitespace-nowrap text-[15px] text-accent">{t("{a} sur {b}", { a: r.done, b: r.total })}</span>}
        </div>
        <ReadGauge className="mt-3.5" ratio={r.total > 1 ? readingRatio(r) : null} live label={t("Avancement de la lecture")} />
        <p className="mt-2.5 text-xs leading-snug text-muted">{t("Tu peux aller ailleurs dans Pécule : la lecture continue, et un message te dit quand elle est finie.")}</p>
      </section>
    );
  }
  if (r.phase === "envoi") {
    return (
      <div className="card p-4 text-sm text-muted" data-reading="envoi">
        {tn("{n} fichier n'est pas encore arrivé.", "{n} fichiers ne sont pas encore arrivés.", r.sending, { n: r.sending })} {t("Si l'envoi a été interrompu, dépose-les de nouveau.")}
      </div>
    );
  }
  if (r.phase !== "repos" || !saw) return null;
  const left = [
    review > 0 ? tn("{n} fichier attend ta relecture", "{n} fichiers attendent ta relecture", review, { n: review }) : null,
    failed > 0 ? tn("{n} fichier n'a pas pu être lu", "{n} fichiers n'ont pas pu être lus", failed, { n: failed }) : null,
    // Rangé, mais rien n'en est arrivé dans les écrans : sa ligne dit pourquoi, l'encart ne dit pas que tout va bien.
    noted > 0 ? tn("{n} fichier rangé avec une remarque", "{n} fichiers rangés avec une remarque", noted, { n: noted }) : null,
  ].filter(Boolean);
  return (
    <section className="doc-feature read-banner flex flex-wrap items-center gap-3.5 rounded-[var(--radius-card)] p-4 md:gap-4 md:p-5" data-phase="repos" data-reading="repos">
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-accent text-white">
        <Check size={22} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p role="status" className="text-[16px] font-semibold leading-tight md:text-[15px]">
          {t("Lecture terminée##import")}
        </p>
        <p className="mt-0.5 text-[13px] text-muted">{left.length ? left.join(" · ") : t("Rien à relire : tout est à sa place.")}</p>
      </div>
      {review > 0 && (
        <button type="button" onClick={onReview} className="press shrink-0 rounded-lg bg-accent px-3 py-2 text-[13px] font-semibold text-white md:rounded-md md:py-1.5 md:font-medium">
          {t("Voir ce qui est à relire")}
        </button>
      )}
    </section>
  );
}

/** La carte d'un import en cours de lecture, en tête du Coffre : on y revient d'un geste. */
export function ReadingCard({ name, reading, onOpen }: { name: string; reading: Reading; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="doc-feature read-banner press mb-3 flex w-full items-center gap-3 rounded-[var(--radius-card)] px-4 py-3 text-left md:py-2.5" data-phase="lecture" data-reading="carte">
      <ReadingMark small />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] font-medium">{t("Import « {nom} »", { nom: name })}</span>
        <span className="block text-xs text-muted">{readingText(reading)}</span>
        <ReadGauge className="read-gauge-sm mt-1.5 max-w-xs" ratio={reading.total > 1 ? readingRatio(reading) : null} live label={t("Avancement de la lecture")} />
      </span>
      <span className="shrink-0 text-[13px] font-medium text-accent">{t("Suivre")}</span>
      <ChevronRight size={16} className="shrink-0 text-muted" aria-hidden="true" />
    </button>
  );
}

/** « Lecture en cours · 3 sur 12 » : ce qu'une ligne dit d'un import qui lit. */
export const readingText = (r: Reading): string => (r.total > 1 ? t("Lecture en cours · {a} sur {b}", { a: r.done, b: r.total }) : t("Lecture en cours…"));

/** La note posée par-dessus l'écran : Pécule lit, là, pendant qu'on attend. */
function ReadingNote({ title, detail }: { title: string; detail?: string }) {
  return (
    <div role="status" className="read-note read-banner doc-feature flex w-full items-center gap-3 rounded-2xl px-4 py-3" data-phase="lecture" data-reading="note">
      <ReadingMark small />
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-semibold leading-tight">{title}</span>
        {detail && <span className="mt-0.5 block truncate text-xs text-muted">{detail}</span>}
      </span>
    </div>
  );
}

let notes = 0;
/**
 * Dit qu'une lecture est en cours pendant qu'on l'attend sur place (un document ajouté au téléphone, une facture) :
 * une note en haut de l'écran, qui reste tant que la lecture dure. Elle ne se montre pas pour ce qui finit aussitôt.
 * Rend le geste qui la retire.
 */
export function readingNote(title: string, detail?: string): () => void {
  const id = `lecture-${++notes}`;
  const timer = setTimeout(() => toast.custom(() => <ReadingNote title={title} detail={detail} />, { id, duration: Infinity }), NOTE_DELAY_MS);
  return () => {
    clearTimeout(timer);
    toast.dismiss(id);
  };
}

/** L'import d'une adresse du Coffre (« /documents?lot=… »), si l'on y est. */
const lotAt = (pathname: string, search: string): number | null => (pathname === VAULT_PATH ? Number(new URLSearchParams(search).get("lot")) || null : null);

/**
 * Suit les lectures en cours d'où qu'on soit (`watchBatch`, src/client/reading.ts) : la lecture se fait sur le
 * serveur, et qui a déposé puis est parti ailleurs apprend ici qu'elle est finie, avec le chemin pour relire. Sur
 * l'écran de l'import lui-même, c'est son encart qui le dit. Monté une fois, dans la coquille.
 */
export function ImportWatch() {
  const demo = useDemo();
  const watched = useWatchedBatches();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const on = watched.size > 0 && !demo;
  const list = useQuery({ ...importsQuery, enabled: on, refetchInterval: on ? WATCH_EVERY_MS : false });
  /** Les imports qu'on a vus lire : seuls ceux-là ont une fin à annoncer. */
  const seen = useRef(new Map<number, ReadingPhase>());
  const here = useRef<number | null>(null);
  here.current = lotAt(pathname, search);
  const go = useRef(navigate);
  go.current = navigate;
  const data = list.data;
  const at = list.dataUpdatedAt;

  useEffect(() => {
    if (!on || !data) return;
    let ended = false;
    for (const [id, since] of watched) {
      // Une réponse d'avant le début du suivi ne dit rien de cet import : il n'y était peut-être pas encore.
      if (at < since) continue;
      const line = data.batches.find((b) => b.id === id);
      const now = line ? lineReading(line, data.paused === true).phase : "repos";
      if (now === "lecture") {
        seen.current.set(id, now);
        continue;
      }
      const before = seen.current.get(id);
      seen.current.delete(id);
      unwatchBatch(id);
      // L'écran de cet import, rouvert ensuite, ne montre pas la lecture d'avant : ce qu'on en gardait est oublié
      // s'il n'est pas à l'écran, redemandé s'il y est.
      qc.removeQueries({ queryKey: ["import", id], type: "inactive" });
      void qc.invalidateQueries({ queryKey: ["import", id] });
      if (!line || !readingEnded(before, now)) continue;
      ended = true;
      if (here.current !== id) announce(line, now, () => go.current(`${VAULT_PATH}?lot=${id}`));
    }
    // Ce que la lecture a rangé — documents, factures — se voit aussitôt dans les écrans ouverts.
    if (ended) void Promise.all([invalidateDocuments(qc), invalidateInvoices(qc)]);
  }, [on, data, at, watched, qc]);
  return null;
}

/** Le message de fin d'une lecture, avec le geste qui y ramène. */
function announce(line: BatchLine, phase: ReadingPhase, open: () => void): void {
  const description = t("Import « {nom} »", { nom: line.name });
  const left = lineLeft(line);
  const review = left.review;
  const aside = leftAside(left);
  if (phase === "pause") {
    toast(t("Lecture en pause : un plafond de dépense est atteint"), { description, duration: 12_000, action: { label: t("Ouvrir"), onClick: open } });
  } else if (review > 0) {
    toast.success(tn("Lecture terminée : {n} fichier à relire", "Lecture terminée : {n} fichiers à relire", review, { n: review }), { description, duration: 12_000, action: { label: t("Relire"), onClick: open } });
  } else if (aside > 0) {
    // Rien à relire, mais pas une réussite : des fichiers n'ont pas pu être lus, ou sont rangés sans leurs données.
    toast(tn("Lecture terminée : {n} fichier demande un coup d'œil", "Lecture terminée : {n} fichiers demandent un coup d'œil", aside, { n: aside }), { description, duration: 12_000, action: { label: t("Ouvrir"), onClick: open } });
  } else {
    toast.success(t("Lecture terminée : rien à relire"), { description, duration: 8000, action: { label: t("Ouvrir"), onClick: open } });
  }
}
