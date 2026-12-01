import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "../cn.ts";
import { monthName } from "../format.ts";
import { yearGrid } from "../../lib/ops-filters.ts";
import { moveInGrid, pickerBounds } from "../../lib/period-picker.ts";
import { t } from "../../lib/i18n.ts";

/**
 * Choix d'une période sur une grille : une année qu'on feuillette, « Toute l'année », ses douze mois — la même sur
 * ordinateur (menu de la barre du haut) et sur téléphone (`touch` : feuille de l'écran Analyse, cases à la taille du
 * doigt). Le mois d'aujourd'hui est cerclé, un mois à venir ne se choisit pas, un mois sans opération est estompé.
 * `allDates` : « Toutes les dates » en tête (Opérations) ; `value` vaut alors null.
 */
export function PeriodGrid({ value, now, known, onPick, allDates = false, touch = false }: { value: string | null; now: string; known: string[] | undefined; onPick: (period: string | null) => void; allDates?: boolean; touch?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const [year, setYear] = useState(Number((value ?? now).slice(0, 4)));
  // La période a changé pendant que la grille est ouverte (flèches de la barre, ⌥← / ⌥→) : la grille suit.
  useEffect(() => {
    if (value) setYear(Number(value.slice(0, 4)));
  }, [value]);
  const bounds = pickerBounds(known ?? [], now, value);
  const counts = useMemo(() => (known ? new Map(known.map((m) => [m, 1])) : null), [known]);
  const grid = yearGrid(year, counts, now);
  const yearOn = value === String(year);
  // Au clavier, l'ouverture mène à la période choisie (à défaut, au mois d'aujourd'hui) ; au doigt, rien à cibler.
  useEffect(() => {
    if (touch) return;
    const cell = root.current?.querySelector<HTMLElement>('[aria-pressed="true"]') ?? root.current?.querySelector<HTMLElement>("[data-today]");
    cell?.focus({ preventScroll: true });
  }, [touch]);
  const onKey = (e: React.KeyboardEvent) => {
    const from = Number((e.target as HTMLElement).dataset.cell ?? -1);
    if (from < 0 || !e.key.startsWith("Arrow") || e.altKey) return;
    e.preventDefault();
    const to = moveInGrid(from, e.key, grid.map((m) => m.month <= now));
    root.current?.querySelector<HTMLElement>(`[data-cell="${to}"]`)?.focus();
  };
  const step = touch ? "press card grid size-10 place-items-center disabled:opacity-30" : "grid size-7 place-items-center rounded-full text-ink hover:bg-bg disabled:pointer-events-none disabled:opacity-30";

  return (
    <div ref={root}>
      {allDates && (
        <>
          <button
            type="button"
            onClick={() => onPick(null)}
            aria-pressed={!value}
            className={cn("flex w-full items-center justify-between gap-3 text-left", touch ? "press card px-4 py-3 text-[15px]" : "rounded-md px-2.5 py-1.5 hover:bg-bg", !value && "font-semibold")}
          >
            {t("Toutes les dates")}
            {!value && <Check size={touch ? 18 : 15} className="shrink-0 text-accent" aria-hidden />}
          </button>
          <div className={cn(touch ? "h-4" : "my-2 h-px bg-line")} />
        </>
      )}

      <div className={cn("flex items-center justify-between gap-3", touch ? "mb-3" : "mb-2")}>
        <button type="button" onClick={() => setYear(year - 1)} disabled={year <= bounds.min} aria-label={t("Année précédente")} className={step}>
          <ChevronLeft size={touch ? 18 : 16} aria-hidden />
        </button>
        <div className={cn("tnum font-semibold", touch ? "text-[17px]" : "text-[14px]")} aria-live="polite">
          {year}
        </div>
        <button type="button" onClick={() => setYear(year + 1)} disabled={year >= bounds.max} aria-label={t("Année suivante")} className={step}>
          <ChevronRight size={touch ? 18 : 16} aria-hidden />
        </button>
      </div>

      <button
        type="button"
        onClick={() => onPick(String(year))}
        aria-pressed={yearOn}
        className={cn(
          "mb-2 w-full font-medium",
          touch ? "press rounded-xl px-4 py-3 text-left text-[15px]" : "h-9 rounded-md px-2.5",
          yearOn ? "bg-accent text-white" : touch ? "bg-card ring-1 ring-line" : "shadow-[inset_0_0_0_1px_var(--color-line)] hover:bg-bg",
        )}
      >
        {t("Toute l'année {annee}", { annee: year })}
      </button>

      <div className={cn("grid grid-cols-3", touch ? "gap-2" : "gap-1")} onKeyDown={onKey}>
        {grid.map((m, i) => {
          const on = value === m.month;
          const today = m.month === now;
          return (
            <button
              key={m.month}
              type="button"
              data-cell={i}
              data-today={today || undefined}
              onClick={() => onPick(m.month)}
              disabled={m.month > now}
              aria-pressed={on}
              aria-current={today ? "date" : undefined}
              className={cn(
                "truncate px-1 disabled:pointer-events-none disabled:opacity-30",
                touch ? "press min-h-12 rounded-xl text-[15px] font-medium" : "h-9 rounded-md",
                on
                  ? "bg-accent font-medium text-white"
                  : [
                      touch ? "bg-card ring-1 ring-line" : "hover:bg-bg",
                      // Une année entière : ses mois sont dans la période, sans être le choix lui-même.
                      yearOn && "bg-accent-soft hover:bg-accent-soft",
                      today ? cn("font-semibold text-accent", touch ? "ring-2 ring-accent" : "shadow-[inset_0_0_0_1.5px_var(--color-accent)]") : m.empty && "text-muted",
                    ],
              )}
            >
              {monthName(m.month)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
