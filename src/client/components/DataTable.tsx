import { Fragment, useMemo, useState, type ReactNode, type KeyboardEvent } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import { cn } from "../cn.ts";
import { locale, t } from "../../lib/i18n.ts";
import { COLUMN_RANKS, cycleSort, flipSort, pickSort, type TableSort } from "../../lib/table-fit.ts";
import { useTableFit } from "../useTableFit.ts";

/*
 * Tableau de données (ordinateur) : colonnes triables, en-tête collant sous la barre supérieure,
 * survol de ligne, ligne sélectionnée, navigation ↑ ↓ et Entrée, pied de tableau (totaux), bandeaux de groupe
 * (une année et ses chiffres).
 *
 * Il n'est jamais coupé par sa carte. Ses colonnes secondaires (`hideBelow`) se masquent sous une largeur de
 * fenêtre, comme avant ; et quand il ne tient pas pour autant dans la place qu'il a — le menu de l'appli, le panneau
 * de l'assistant, une colonne de l'écran la réduisent —, il se mesure et descend d'un palier (`nextTableFit`,
 * src/lib/table-fit.ts) : sans ses colonnes « 2xl », puis « xl », puis « lg », enfin en fiches — une par ligne, la
 * première colonne en titre, chaque valeur sous son libellé, toutes les colonnes revenues. Il remonte quand la
 * place revient. Là où il tenait, rien ne change. Les paliers sont des règles de la feuille de style (`.data-table`,
 * `data-fit`, src/styles/index.css) : une cellule de pied posée sous une colonne masquable porte la même classe
 * qu'elle (`col-lg`, `col-xl`, `col-2xl`) et se masque avec elle.
 *
 * En fiches, il n'y a plus d'en-tête à cliquer : le tri se choisit dans une liste posée au-dessus — les colonnes
 * triables dont l'en-tête est un texte, et « Sans tri », l'ordre que l'écran donne à ses lignes (le troisième clic
 * sur un en-tête) —, avec le bouton qui inverse l'ordre. C'est le même tri : il est gardé quand le tableau reprend
 * ses colonnes, et un tableau qui s'ouvre trié (`initialSort`) le dit dans la liste.
 *
 * Un tableau qui ne tient qu'une page de sa liste ne la trie pas lui-même : il rangerait les lignes chargées, pas la
 * liste. L'écran lui donne alors le tri (`sort`) et reçoit celui qu'on demande (`onSortChange`) : c'est le serveur
 * qui range, et les lignes sont montrées dans l'ordre où elles arrivent.
 */

export type Column<T> = {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /**
   * Valeur de tri (absente : colonne non triable). Quand l'écran tient le tri (`onSortChange`), elle dit seulement
   * que la colonne se trie.
   */
  sort?: (row: T) => string | number | null | undefined;
  align?: "left" | "right" | "center";
  width?: string;
  className?: string;
  /**
   * Colonne secondaire : masquée sous cette largeur de fenêtre, et la première à céder quand le tableau ne tient pas
   * dans sa carte (« 2xl » d'abord, « lg » en dernier). Sans rang, la colonne est essentielle : elle reste.
   */
  hideBelow?: "lg" | "xl" | "2xl";
};

const HIDE = { lg: "col-lg", xl: "col-xl", "2xl": "col-2xl" } as const;

/** Les touches tenues pendant le clic sur une ligne. */
export type RowClickKeys = { shift: boolean; mod: boolean };

export function DataTable<T>({
  rows,
  columns,
  rowKey,
  onRowClick,
  rowKeys = true,
  selectedKey,
  initialSort = null,
  sort: given,
  onSortChange,
  headTop,
  empty = t("Aucune ligne."),
  footer,
  rowClassName,
  onContextMenu,
  group,
}: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  /**
   * La ligne cliquée, et les touches tenues pendant le clic (« Maj » ; « ⌘ » ou « Ctrl ») — un écran qui coche ses
   * lignes s'en sert. `held` est absent quand la ligne est atteinte au clavier (↑ ↓).
   */
  onRowClick?: (row: T, held?: RowClickKeys) => void;
  /**
   * ↑ ↓ mènent à la ligne voisine, par `onRowClick`. À couper (`false`) quand un clic ne fait pas qu'ouvrir la
   * ligne — un écran qui coche ses lignes : une flèche y cocherait, ou ramènerait en haut du tableau.
   */
  rowKeys?: boolean;
  selectedKey?: string | null;
  initialSort?: TableSort;
  /** Le tri que l'écran tient, quand la liste est triée ailleurs (par le serveur) ; avec `onSortChange`. */
  sort?: TableSort;
  /** Le tri demandé — un en-tête cliqué, la liste « Trier par » : les lignes ne sont alors plus triées ici. */
  onSortChange?: (sort: TableSort) => void;
  /** Où l'en-tête se colle, quand l'écran colle déjà quelque chose sous la barre du haut (une longueur CSS). */
  headTop?: string;
  empty?: ReactNode;
  footer?: ReactNode;
  rowClassName?: (row: T) => string | undefined;
  onContextMenu?: (row: T, e: React.MouseEvent) => void;
  /**
   * Bandeaux entre les lignes : un par groupe (une année, un mois), avec ce que `band` y écrit. Ils ne s'affichent
   * que tant que le tableau est trié par la colonne `when` — trié autrement, les groupes se mêleraient.
   */
  group?: { when: string; by: (row: T) => string; band: (key: string) => ReactNode };
}) {
  const [own, setOwn] = useState<TableSort>(initialSort);
  const held = onSortChange !== undefined;
  const sort = held ? (given ?? null) : own;
  const setSort = (next: (sort: TableSort) => TableSort) => (held ? onSortChange(next(sort)) : setOwn(next));
  const sorted = useMemo(() => {
    if (held || !sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sort) return rows;
    const val = col.sort;
    return [...rows].sort((a, b) => {
      const x = val(a);
      const y = val(b);
      if (x == null && y == null) return 0;
      if (x == null) return 1;
      if (y == null) return -1;
      const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), locale(), { numeric: true });
      return sort.dir === "asc" ? c : -c;
    });
  }, [rows, sort, columns, held]);

  const toggle = (c: Column<T>) => {
    if (!c.sort) return;
    setSort((s) => cycleSort(s, c.key));
  };
  // Ce que la liste du tri propose en fiches : une colonne triable s'y nomme par son en-tête, s'il est un texte.
  const choices = columns.filter((c) => c.sort && typeof c.header === "string" && c.header);

  // La place du tableau : palier par palier, à la mesure, avant la première image. D'autres colonnes, un autre
  // nombre de lignes : la mesure reprend.
  const ranks = COLUMN_RANKS.filter((r) => columns.some((c) => c.hideBelow === r));
  const { fit, stacked, rule, table } = useTableFit(ranks, `${rows.length}|${columns.map((c) => `${c.key}:${c.hideBelow ?? ""}`).join(",")}`);

  const onKey = (e: KeyboardEvent<HTMLTableElement>) => {
    if (!onRowClick || !rowKeys || !sorted.length || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
    e.preventDefault();
    const i = sorted.findIndex((r) => rowKey(r) === selectedKey);
    const next = sorted[Math.min(sorted.length - 1, Math.max(0, i + (e.key === "ArrowDown" ? 1 : -1)))];
    onRowClick(next);
    document.querySelector(`[data-row="${CSS.escape(rowKey(next))}"]`)?.scrollIntoView({ block: "nearest" });
  };

  return (
    <div className="card data-table min-w-0 overflow-clip" data-fit={fit || undefined}>
      <div ref={rule} aria-hidden className="h-0" />
      {stacked && choices.length > 0 && rows.length > 1 && (
        <div className="flex items-center gap-2 border-b border-line px-3.5 py-2 text-[13px]">
          <label className="flex min-w-0 flex-1 items-center gap-2">
            <span className="whitespace-nowrap text-muted">{t("Trier par")}</span>
            <select value={choices.some((c) => c.key === sort?.key) ? sort!.key : ""} onChange={(e) => setSort((s) => pickSort(s, e.target.value))} className="h-8 min-w-0 flex-1 rounded-lg bg-bg px-2 text-[13px] font-medium ring-1 ring-line">
              <option value="">{t("Sans tri")}</option>
              {choices.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.header}
                </option>
              ))}
            </select>
          </label>
          <button type="button" disabled={!sort} onClick={() => setSort(flipSort)} title={t("Inverser l'ordre")} aria-label={t("Inverser l'ordre")} className="press grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-bg hover:text-ink disabled:opacity-40">
            {sort?.dir === "asc" ? <ArrowUp size={15} /> : <ArrowDown size={15} />}
          </button>
        </div>
      )}
      <table ref={table} className="w-full border-collapse text-[13px]" tabIndex={onRowClick && rowKeys ? 0 : undefined} onKeyDown={onKey}>
        <thead className="sticky top-[var(--shell-top)] z-10 bg-card" style={headTop ? { top: headTop } : undefined}>
          <tr className="border-b border-line">
            {columns.map((c) => (
              <th
                key={c.key}
                style={c.width ? { width: c.width } : undefined}
                className={cn(
                  "h-9 select-none whitespace-nowrap px-3 text-[12.5px] font-medium text-muted",
                  c.align === "right" ? "text-right" : c.align === "center" ? "text-center" : "text-left",
                  c.hideBelow && HIDE[c.hideBelow],
                  c.sort && "cursor-pointer hover:text-ink",
                )}
                onClick={() => toggle(c)}
                aria-sort={sort?.key === c.key ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
              >
                <span className={cn("inline-flex items-center gap-1", c.align === "right" && "flex-row-reverse")}>
                  {c.header || <span className="sr-only">{c.key}</span>}
                  {c.sort &&
                    (sort?.key === c.key ? (
                      sort.dir === "asc" ? <ArrowUp size={11} /> : <ArrowDown size={11} />
                    ) : (
                      <ChevronsUpDown size={11} className="opacity-40" />
                    ))}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r, i) => {
            const key = rowKey(r);
            const selected = key === selectedKey;
            const band = group && sort?.key === group.when && (i === 0 || group.by(sorted[i - 1]) !== group.by(r)) ? group.by(r) : null;
            return (
              <Fragment key={key}>
                {band != null && (
                  <tr data-band className="border-b border-line bg-bg/60">
                    <td colSpan={columns.length} className="px-3 py-1.5">
                      {group!.band(band)}
                    </td>
                  </tr>
                )}
              <tr
                data-row={key}
                data-selected={selected || undefined}
                onClick={(e) => onRowClick?.(r, { shift: e.shiftKey, mod: e.metaKey || e.ctrlKey })}
                onContextMenu={onContextMenu ? (e) => onContextMenu(r, e) : undefined}
                className={cn(
                  "border-b border-line last:border-0",
                  onRowClick && "cursor-pointer",
                  // Ligne choisie : fond teinté et filet d'accent à gauche (visible même dans un long tableau).
                  selected ? "bg-accent-soft [&>td:first-child]:shadow-[inset_3px_0_0_var(--color-accent)]" : "hover:bg-bg",
                  rowClassName?.(r),
                )}
              >
                {columns.map((c) => {
                  const value = c.cell(r);
                  return (
                    <td
                      key={c.key}
                      // Une case sans rien (pas de remarque, pas de document) : en fiches, elle ne prend pas de ligne.
                      data-empty={value == null || value === "" || value === false || undefined}
                      className={cn("h-10 px-3", c.align === "right" ? "tnum text-right" : c.align === "center" ? "text-center" : "", c.hideBelow && HIDE[c.hideBelow], c.className)}
                    >
                      {/* En fiches, chaque valeur porte son libellé ; la première colonne est le titre de la fiche. */}
                      {stacked && c !== columns[0] && <span className="dt-label">{c.header}</span>}
                      {value}
                    </td>
                  );
                })}
              </tr>
              </Fragment>
            );
          })}
          {!sorted.length && (
            <tr data-band>
              <td colSpan={columns.length} className="px-3 py-10 text-center text-muted">
                {empty}
              </td>
            </tr>
          )}
        </tbody>
        {footer && (
          <tfoot>
            <tr className="border-t border-line bg-bg/60 font-medium">{footer}</tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
