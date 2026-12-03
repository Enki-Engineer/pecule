import { useLayoutEffect, useRef, useState } from "react";
import { STACKED, nextTableFit, widerFit, type ColumnRank, type TableFit } from "../lib/table-fit.ts";

/**
 * La place d'un tableau dans sa carte, palier par palier (règle : src/lib/table-fit.ts). Le tableau se mesure après
 * chaque rendu, avant l'image : plus large que sa carte, il descend d'un palier — ses colonnes secondaires masquées
 * rang après rang (`ranks` : ceux qu'il porte), puis les fiches. Il remonte quand la carte retrouve la largeur
 * qu'il demandait.
 *
 * `rule` : une règle sans hauteur à poser dans la carte, de sa largeur — c'est elle qu'on suit, pas la carte, dont
 * la hauteur change quand le tableau passe en fiches (l'observateur tournerait en rond : « ResizeObserver loop »).
 * `table` : le tableau, quand il est rendu comme tel. `shape` : ce qui, changé, rend caduques les largeurs relevées
 * (le nombre de lignes, les colonnes).
 */
export function useTableFit(ranks: readonly ColumnRank[], shape: string) {
  const [fit, setFit] = useState<TableFit>(0);
  // Rendre à nouveau, pour reprendre la mesure au même palier (la carte a rétréci).
  const [, setAgain] = useState(0);
  const rule = useRef<HTMLDivElement>(null);
  const table = useRef<HTMLTableElement>(null);
  // Ce que demandait le tableau à chaque palier où il a débordé : c'est ce qui dit quand y revenir.
  const needs = useRef<(number | undefined)[]>([]);
  const state = useRef({ fit, shape });

  useLayoutEffect(() => {
    const reshaped = state.current.shape !== shape;
    state.current = { fit, shape };
    if (reshaped) {
      needs.current = [];
      if (fit > 0) {
        setFit(0);
        return;
      }
    }
    const el = table.current;
    const room = rule.current?.clientWidth ?? 0;
    // Une carte sans largeur (écran masqué) ne dit rien : la mesure reprendra quand elle en aura une.
    if (!el || room <= 0 || fit >= STACKED) return;
    const spills = el.offsetWidth > room + 1;
    if (spills) needs.current[fit] = el.offsetWidth;
    const next = nextTableFit(fit, spills, ranks);
    if (next !== fit) setFit(next);
  });

  useLayoutEffect(() => {
    const el = rule.current;
    if (!el) return;
    let seen = el.clientWidth;
    const ro = new ResizeObserver(() => {
      const room = el.clientWidth;
      if (room === seen) return;
      const was = seen;
      seen = room;
      const now = state.current.fit;
      // Plus de place : le palier le plus large qui y tient, d'après ce qui a été relevé — sinon rien ne bouge.
      // Moins de place, ou une carte qui n'avait pas encore de largeur : la mesure reprend au palier en cours.
      const wider = room > was && was > 0 ? widerFit(now, room, needs.current) : now;
      if (wider !== now) setFit(wider);
      else if (now < STACKED && (room < was || was <= 0)) setAgain((n) => n + 1);
    });
    ro.observe(el);
    // La police de l'appli arrive après le premier rendu : le tableau n'a plus la même largeur.
    const fonts = () => {
      needs.current = [];
      setFit(0);
      setAgain((n) => n + 1);
    };
    document.fonts?.addEventListener?.("loadingdone", fonts);
    return () => {
      ro.disconnect();
      document.fonts?.removeEventListener?.("loadingdone", fonts);
    };
  }, []);

  return { fit, stacked: fit === STACKED, rule, table };
}
