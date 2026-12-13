import { isDiscreet } from "../discret.ts";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { FileText, FolderOpen, Pencil } from "lucide-react";
import { Card, InfoTip } from "./ui.tsx";
import { cn } from "../cn.ts";
import { useMedia } from "../useMedia.ts";
import { useFit } from "../useFit.ts";
import { useTableFit } from "../useTableFit.ts";
import { GRID_COLS, WidthRule } from "./WidthRule.tsx";
import { statCols } from "../../lib/page-room.ts";
import { dateFr } from "../format.ts";
import { KIND_LABELS } from "../../lib/documents.ts";
import { isDay, shownUnit, tied } from "../../lib/facts.ts";
import { HoverPreview } from "./HoverPreview.tsx";
import { locale, t } from "../../lib/i18n.ts";

/* Briques communes des écrans de situation (immobilier, budget, impôts, retraite, projections). */

/**
 * Tuile de chiffre clé. Le chiffre prend le corps que la largeur de la tuile lui donne, et le réduit s'il n'y tient
 * toujours pas (`useFit`) : il ne sort jamais de sa carte.
 */
export function Stat({ label, value, hint, tone, info }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "pos" | "neg"; /** Définition du chiffre, dans une pastille « i ». */ info?: string }) {
  // Le corps du libellé et du chiffre suit la largeur de la tuile, mesurée (`room`, palier de `tileRoom`). La tuile
  // reste un conteneur : sa largeur ne dépend pas de ce qu'elle porte, un chiffre long n'élargit pas la rangée.
  const [figure, head, room] = useFit();
  return (
    <Card className="@container p-4 page-2xl:p-5">
      <div ref={head} className={cn("flex items-center gap-1.5 text-muted", room >= 2 ? "text-[15px]" : "text-[14px]")}>
        <span className="min-w-0 truncate">{label}</span>
        {info && <InfoTip text={info} />}
      </div>
      <div ref={figure} className={cn("figure mt-1.5", room >= 3 ? "text-[28px]" : room >= 1 ? "text-[24px]" : "text-[21px]", !isDiscreet() && tone === "pos" && "text-pos", !isDiscreet() && tone === "neg" && "text-neg")}>{value}</div>
      {hint && <div className="mt-1.5 text-[12.5px] text-muted [overflow-wrap:anywhere]">{hint}</div>}
    </Card>
  );
}

/**
 * Rangée de chiffres clés. Elle se règle sur la place qu'elle a, pas sur la largeur de la fenêtre (le menu et le
 * panneau de l'assistant la réduisent) : ses tuiles vont de front — quatre, ou cinq avec `cols={5}` — tant que chacune
 * garde 160 points, de quoi écrire son chiffre ; sinon par deux. Cinq tuiles passent par trois puis deux, qui se
 * partagent la largeur (`.stat-row-5`, src/styles/index.css). Sa largeur est mesurée (`WidthRule`, règle pure
 * `statCols`), pas demandée à une requête de conteneur : le plancher est un texte — le même à tout zoom du
 * navigateur et dans les deux densités.
 */
export function StatGrid({ children, cols = 4, className = "mb-5" }: { children: ReactNode; cols?: 4 | 5; className?: string }) {
  const [width, setWidth] = useState<number | null>(null);
  const across = width == null ? 2 : statCols(cols, width);
  return (
    <div className={className}>
      <WidthRule onWidth={setWidth} />
      <div className={cols === 5 ? "stat-row-5" : cn("grid gap-3 md:gap-4", GRID_COLS[across])} data-cols={cols === 5 ? across : undefined}>
        {children}
      </div>
    </div>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-1.5 mt-5 flex items-end justify-between px-1">
      <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-ink">{children}</h2>
      {right}
    </div>
  );
}

/** Valeur d'un fait mise en forme : date au format français, unités « date » / « année » non affichées, un nombre lié à son unité. */
export function factValue(value: string, unit?: string | null) {
  if (isDay(value)) return dateFr(value.trim());
  const shown = shownUnit(unit);
  if (!shown) return tied(value);
  if (/^-?\d+(\.\d+)?$/.test(value)) return tied(`${Number(value).toLocaleString(locale(), { maximumFractionDigits: 4 })} ${shown}`);
  return tied(`${value} ${shown}`);
}

/** Faits clés (libellé → valeur), repris d'un autre outil ou saisis. */
export function FactsCard({ facts }: { facts: { label: string; value: string; unit?: string | null; as_of?: string | null }[] }) {
  if (!facts.length) return null;
  return (
    <Card className="divide-y divide-line">
      {facts.map((f, i) => (
        <div key={i} className="flex justify-between gap-4 px-4 py-2 text-sm">
          <span className="text-muted">{f.label}</span>
          <span className="text-right font-medium">{factValue(f.value, f.unit)}</span>
        </div>
      ))}
    </Card>
  );
}

/** Liste de documents du coffre, vers leur fiche. */
export function DocList({ docs, empty }: { docs: { id: number; title: string; kind: string; doc_date: string | null }[]; empty?: string }) {
  if (!docs.length) return empty ? <div className="px-1 text-sm text-muted">{empty}</div> : null;
  return (
    <Card className="divide-y divide-line">
      {docs.map((d) => (
        <HoverPreview key={d.id} target={{ kind: "document", id: d.id }} className="block">
        <Link to={`/documents?id=${d.id}`} className="press flex items-center gap-3 px-4 py-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent">{d.kind === "fiche" ? <FolderOpen size={15} /> : <FileText size={15} />}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px]">{d.title}</span>
            <span className="block text-xs text-muted">
              {KIND_LABELS[d.kind] ?? d.kind}
              {d.doc_date && ` · ${dateFr(d.doc_date)}`}
            </span>
          </span>
        </Link>
        </HoverPreview>
      ))}
    </Card>
  );
}

/** Barre de progression simple (0..1). */
export function Progress({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cn("h-1.5 overflow-hidden rounded-full bg-line", className)}>
      <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </div>
  );
}

/** Une case du tableau compact sur téléphone : la moitié de la ligne (l'écart entre deux cases déduit), ou la ligne entière. */
const PAIR = "min-w-[calc(50%-0.5rem-0.5px)] max-w-full grow";

/**
 * Tableau compact : vrai tableau sur ordinateur ; sur iPhone, une carte par ligne (première colonne
 * en titre, dernière valeur forte à droite, les autres en libellé / valeur, deux par ligne) — plus de
 * défilement horizontal. Sur ordinateur aussi, quand le tableau ne tient pas dans sa carte (fenêtre étroite,
 * panneau de l'assistant ouvert, colonne d'un écran) : il se mesure et prend la forme des cartes, puis redevient
 * tableau quand la place revient (`useTableFit`).
 *
 * `edit` : ce qu'ouvre une ligne que le membre peut corriger (rien pour celles qu'il ne peut pas) — un crayon à
 * droite de son titre en cartes, en fin de ligne en tableau.
 */
export function Table({ head, rows, align, edit }: { head: string[]; rows: ReactNode[][]; align?: ("left" | "right")[]; edit?: (row: number) => (() => void) | undefined }) {
  const desktop = useMedia("(min-width: 768px)");
  const { stacked, rule, table } = useTableFit([], `${rows.length}|${head.length}`);
  const pencil = (i: number) => {
    const open = edit?.(i);
    return open ? (
      <button type="button" onClick={open} aria-label={t("Modifier")} title={t("Modifier")} className="press grid size-8 shrink-0 place-items-center rounded-full text-accent ring-1 ring-line md:size-7 md:ring-0 md:hover:bg-bg">
        <Pencil size={14} />
      </button>
    ) : null;
  };
  if (!desktop || stacked)
    return (
      <div className="min-w-0">
        <div ref={rule} aria-hidden className="h-0" />
        <Card className="divide-y divide-line">
          {rows.map((r, i) => (
            <div key={i} className="px-4 py-3">
              <div className="flex items-center justify-between gap-3 text-[15px] font-semibold">
                <span className="min-w-0 flex-1">{r[0]}</span>
                {pencil(i)}
              </div>
              {/* Deux par ligne tant que le libellé et sa valeur tiennent dans une moitié ; une valeur plus longue — un
                  employeur, une remarque — prend sa ligne, et passe sur deux lignes s'il le faut, au lieu d'écraser son
                  libellé ou de passer sous sa voisine. Un montant ne se coupe pas : c'est son libellé qui cède. */}
              <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
                {r.slice(1).map((c, j) =>
                  head[j + 1] ? (
                    <div key={j} className={cn(PAIR, "flex justify-between gap-2")}>
                      <span className="min-w-0 text-muted">{head[j + 1]}</span>
                      <span className="tnum min-w-[min-content] shrink-[100] text-right">{c}</span>
                    </div>
                  ) : (
                    <div key={j} className={cn(PAIR, "text-right")}>
                      {c}
                    </div>
                  ),
                )}
              </div>
            </div>
          ))}
        </Card>
      </div>
    );
  return (
    <div className="min-w-0">
      <div ref={rule} aria-hidden className="h-0" />
      <Card className="overflow-x-auto">
        <table ref={table} className="w-full min-w-[520px] text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-muted">
              {head.map((h, i) => (
                <th key={i} className={cn("px-3 py-2 font-medium", (align?.[i] ?? (i ? "right" : "left")) === "right" ? "text-right" : "text-left")}>
                  {h}
                </th>
              ))}
              {edit && <th className="w-10" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r, i) => (
              <tr key={i}>
                {r.map((c, j) => (
                  <td key={j} className={cn("tnum px-3 py-2", (align?.[j] ?? (j ? "right" : "left")) === "right" ? "text-right" : "text-left")}>
                    {c}
                  </td>
                ))}
                {edit && <td className="px-1.5 py-1 text-right">{pencil(i)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
