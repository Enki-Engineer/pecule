import { useLayoutEffect, useRef } from "react";
import { fitSize } from "../lib/page-room.ts";

/**
 * Un chiffre qui ne tient pas dans sa tuile réduit son corps jusqu'à y tenir (`fitSize`, src/lib/page-room.ts) : un
 * montant plus long que prévu (« 1 128,59 €/mois »), une tuile étroite. Sans cela il sort de sa carte et passe sous
 * celle d'à côté.
 *
 * `ref` : l'élément du chiffre — un bloc de la largeur de la tuile, dont le corps est donné par ses classes.
 * `watch` : un élément de même largeur dont la hauteur ne dépend pas du chiffre (le libellé de la tuile). C'est lui
 * qu'on suit pour reprendre la mesure quand la tuile change de largeur : le chiffre, dont la hauteur change quand
 * il réduit, ferait tourner l'observateur en rond.
 */
export function useFit<T extends HTMLElement = HTMLDivElement, W extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T>(null);
  const watch = useRef<W>(null);
  const text = useRef<string | null>(null);
  const fit = useRef(() => {
    const el = ref.current;
    if (!el) return;
    // Le corps voulu par la feuille de style d'abord (il dépend de la largeur de la tuile), puis ce qu'il en reste.
    el.style.fontSize = "";
    const size = parseFloat(getComputedStyle(el).fontSize);
    const next = fitSize(size, el.scrollWidth, el.clientWidth);
    if (next < size) el.style.fontSize = `${next}px`;
  }).current;

  // Un autre chiffre (données arrivées, mode discret) : la mesure est à refaire. Avant la première image.
  useLayoutEffect(() => {
    const now = ref.current?.textContent ?? null;
    if (now === text.current) return;
    text.current = now;
    fit();
  });

  useLayoutEffect(() => {
    const el = watch.current;
    if (!el) return;
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    // La police de l'appli arrive après le premier rendu : le chiffre n'a plus la même largeur.
    document.fonts?.addEventListener?.("loadingdone", fit);
    return () => {
      ro.disconnect();
      document.fonts?.removeEventListener?.("loadingdone", fit);
    };
  }, []);

  return [ref, watch] as const;
}
