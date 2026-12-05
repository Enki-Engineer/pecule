import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { CalendarCheck, CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "../cn.ts";
import { useMonth } from "../api.ts";
import { currentPeriodMonth, monthOfPeriod, usePeriod } from "../shell.ts";
import { monthLabel, periodLabel } from "../format.ts";
import { isYearPeriod, monthsOfPeriod, PERIOD_RE } from "../../lib/periods.ts";
import { currentOf, stepTarget } from "../../lib/period-picker.ts";
import { PeriodGrid } from "./PeriodGrid.tsx";
import { keys } from "../keys.ts";
import { t } from "../../lib/i18n.ts";

/** La période de l'écran — la période globale sur Analyse, le filtre « mois » de l'adresse sur Opérations (null : « Toutes les dates ») — et de quoi la changer. */
function usePeriodValue(operations: boolean) {
  const [global, setGlobal] = usePeriod();
  const [params, setParams] = useSearchParams();
  const raw = operations ? params.get("mois") : global;
  const value = raw && PERIOD_RE.test(raw) ? raw : null;
  const now = currentPeriodMonth();
  const set = (p: string | null) => {
    if (!operations) return p && setGlobal(p);
    const next = new URLSearchParams(params);
    if (p) next.set("mois", p);
    else next.delete("mois");
    setParams(next, { replace: true });
  };
  return { value, now, year: value ? isYearPeriod(value) : false, current: currentOf(value, now), set };
}

/**
 * « Aujourd'hui » : ramène à la période en cours, et ne se montre que si l'on s'en est écarté. Il vit dans la zone
 * souple de la barre, au bout du fil d'Ariane (son parent en est le conteneur, `TopBar`) : il y apparaît sans rien
 * pousser — le fil d'Ariane lui garde sa place —, réduit à son pictogramme si elle est courte, et s'efface si elle
 * manque : la grille cercle toujours le mois d'aujourd'hui.
 */
export function PeriodToday({ operations }: { operations: boolean }) {
  const { value, year, current, set } = usePeriodValue(operations);
  if (!value || value === current) return null;
  return (
    <button
      type="button"
      onClick={() => set(current)}
      title={year ? t("Revenir à l'année en cours") : t("Revenir au mois en cours")}
      aria-label={t("Aujourd'hui")}
      className="ml-auto hidden h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-[12.5px] font-medium text-accent hover:bg-accent-soft @min-[2.5rem]:flex"
    >
      <CalendarCheck size={15} /> <span className="hidden @min-[11.5rem]:inline">{t("Aujourd'hui")}</span>
    </button>
  );
}

/**
 * Période (barre du haut, ordinateur). Sur Analyse : la période globale (partagée entre les écrans), un mois ou une
 * année entière. Sur Opérations : le filtre « mois » de l'adresse (un mois, une année, ou « Toutes les dates »).
 * « Mois | Année » choisit le pas ; les flèches et ⌥← / ⌥→ avancent d'un pas ; le nom de la période ouvre la grille
 * (`PeriodGrid`) où en choisir une autre. Quand la barre manque de place, elle retire `unit` (« Mois | Année » : la
 * grille le fait aussi) puis `icon` (le calendrier du nom) — `src/lib/top-bar.ts`.
 *
 * Rien ne bouge sous le curseur : le nom de la période garde la largeur du plus long qu'il puisse porter, d'un mois
 * à l'autre comme d'un mois à une année, et « Aujourd'hui » (`PeriodToday`) se pose hors de ce groupe.
 */
export function PeriodPicker({ operations, unit = true, icon = true }: { operations: boolean; unit?: boolean; icon?: boolean }) {
  const { value, now, year, set } = usePeriodValue(operations);
  // Mois qui portent des opérations : la grille estompe les autres, et remonte jusqu'à la plus ancienne année.
  const known = useMonth(now).data?.months;
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  const setUnit = (toYear: boolean) => {
    if (value && toYear === year) return;
    set(toYear ? (value ?? now).slice(0, 4) : value ? monthOfPeriod(value) : now);
  };
  const step = (delta: number) => {
    const next = stepTarget(value, delta, now);
    if (next) set(next);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
      e.preventDefault();
      step(e.key === "ArrowLeft" ? -1 : 1);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  });
  // La grille se ferme au clic ailleurs, à Échap (qui rend la main au bouton) et en changeant d'écran.
  useEffect(() => {
    setOpen(false);
  }, [operations]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open]);
  const pick = (p: string | null) => {
    set(p);
    setOpen(false);
    trigger.current?.focus();
  };

  // Tout ce que le bouton peut afficher, empilé sans se voir : sa largeur est celle du plus long, et ne change plus.
  const sizers = [...monthsOfPeriod((value ?? now).slice(0, 4)).map(monthLabel), ...(operations ? [t("Toutes les dates")] : [])];
  const arrow = "grid size-7 shrink-0 place-items-center rounded-full text-ink hover:bg-bg disabled:pointer-events-none disabled:opacity-30";
  const frame = "flex h-8 items-center rounded-full bg-card p-0.5 text-[13px] shadow-[0_1px_2px_rgb(20_20_19/0.08)]";
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      {unit && (
        <div className={cn(frame, "text-[12.5px] font-medium")} role="group" aria-label={t("Pas de la période")}>
          {([false, true] as const).map((y) => (
            <button
              key={String(y)}
              type="button"
              onClick={() => setUnit(y)}
              aria-pressed={!!value && year === y}
              title={y ? t("Une année entière") : t("Un mois")}
              className={cn("h-full rounded-full px-2.5", value && year === y ? "bg-accent text-white" : "text-muted hover:text-ink")}
            >
              {y ? t("Année") : t("Mois##pas")}
            </button>
          ))}
        </div>
      )}
      <div
        ref={wrap}
        className={cn(frame, "relative")}
        // Le clavier a quitté la grille pour un autre endroit de l'écran : elle se ferme. (Safari ne donne pas le
        // focus à un bouton cliqué : sans cible connue, on ne conclut rien.)
        onBlur={(e) => {
          if (e.relatedTarget instanceof Node && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
        }}
      >
        <button type="button" onClick={() => step(-1)} className={arrow} aria-label={year ? t("Année précédente") : t("Mois précédent")} title={year ? t("Année précédente ({touche})", { touche: keys("⌥←") }) : t("Mois précédent ({touche})", { touche: keys("⌥←") })}>
          <ChevronLeft size={16} strokeWidth={2.25} aria-hidden />
        </button>
        <button
          ref={trigger}
          type="button"
          onClick={() => setOpen(!open)}
          aria-haspopup="dialog"
          aria-expanded={open}
          title={open ? undefined : t("Choisir la période")}
          className={cn("flex h-full items-center gap-1.5 rounded-full px-2 font-medium hover:bg-bg", open && "bg-bg")}
        >
          {icon && <CalendarDays size={14} className="shrink-0 text-muted" aria-hidden />}
          <span className="tnum grid justify-items-center whitespace-nowrap">
            {sizers.map((s) => (
              <span key={s} aria-hidden className="invisible col-start-1 row-start-1">
                {s}
              </span>
            ))}
            <span className="col-start-1 row-start-1">{value ? periodLabel(value) : t("Toutes les dates")}</span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => step(1)}
          disabled={!stepTarget(value, 1, now)}
          className={arrow}
          aria-label={year ? t("Année suivante") : t("Mois suivant")}
          title={year ? t("Année suivante ({touche})", { touche: keys("⌥→") }) : t("Mois suivant ({touche})", { touche: keys("⌥→") })}
        >
          <ChevronRight size={16} strokeWidth={2.25} aria-hidden />
        </button>
        {open && (
          <div role="dialog" aria-label={t("Choisir la période")} className="absolute left-1/2 top-full z-10 mt-2 w-72 -translate-x-1/2 rounded-xl border border-line bg-card p-3 text-[13px] font-normal shadow-lg">
            <PeriodGrid value={value} now={now} known={known} onPick={pick} allDates={operations} />
          </div>
        )}
      </div>
    </div>
  );
}
