import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "../cn.ts";

/**
 * Règle sans hauteur : dit la largeur du bloc où elle est posée, à son arrivée — avant la première image — puis à
 * chaque changement. Pour ce qu'un bloc range d'après sa propre largeur quand le plancher est un texte (des tuiles
 * de chiffres, des cartes qui écrivent trois montants) : mesuré, le choix est le même à tout zoom du navigateur et
 * dans les deux densités. Le seuil d'une requête de conteneur, lui, est déplacé par Safari quand la page est zoomée
 * s'il est écrit en points, et avancé d'un huitième par la densité compacte s'il l'est en rem — alors que le texte,
 * dimensionné en points, ne change pas.
 *
 * Elle se pose dans le bloc, avant ce qu'il range — jamais dans une grille, où elle prendrait une case. On suit la
 * règle, pas le bloc : celui-ci change de hauteur quand il se range autrement, et l'observateur tournerait en rond
 * (« ResizeObserver loop »). Une largeur nulle (écran masqué) ne dit rien : le bloc garde son rangement.
 */
export function WidthRule({ onWidth }: { onWidth: (width: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const tell = useRef(onWidth);
  useLayoutEffect(() => {
    tell.current = onWidth;
  });
  useLayoutEffect(() => {
    const rule = ref.current;
    if (!rule) return;
    const say = (width: number) => {
      if (width > 0) tell.current(width);
    };
    // La largeur au point près, comme une requête de conteneur la verrait (`clientWidth` arrondit).
    say(parseFloat(getComputedStyle(rule).width) || rule.clientWidth);
    const ro = new ResizeObserver(([e]) => say(e.contentRect.width));
    ro.observe(rule);
    return () => ro.disconnect();
  }, []);
  return <div ref={ref} aria-hidden className="h-0" />;
}

/** La classe d'une grille de `n` colonnes (une colonne : rien à écrire, c'est la grille par défaut). */
export const GRID_COLS = ["", "", "grid-cols-2", "grid-cols-3", "grid-cols-4", "grid-cols-5", "grid-cols-6"] as const;

/**
 * Une grille de cartes qui choisit ses colonnes d'après sa largeur mesurée : `cols` dit combien en tiennent dans
 * `width` points, chacune gardant de quoi écrire ce qu'elle porte. Une colonne tant que rien n'est mesuré — la
 * mesure arrive avant la première image.
 */
export function FitGrid({ cols, className, children }: { cols: (width: number) => number; className?: string; children: ReactNode }) {
  const [width, setWidth] = useState<number | null>(null);
  return (
    <div>
      <WidthRule onWidth={setWidth} />
      <div className={cn("grid", className, GRID_COLS[width == null ? 1 : cols(width)])}>{children}</div>
    </div>
  );
}
