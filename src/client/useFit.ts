import { useLayoutEffect, useRef, useState } from "react";
import { fitSize, tileRoom } from "../lib/page-room.ts";

/**
 * Un chiffre qui ne tient pas dans sa tuile réduit son corps jusqu'à y tenir (`fitSize`, src/lib/page-room.ts) : un
 * montant plus long que prévu (« 1 128,59 €/mois »), une tuile étroite. Sans cela il sort de sa carte et passe sous
 * celle d'à côté.
 *
 * `ref` : l'élément du chiffre — un bloc de la largeur de la tuile, dont le corps est donné par ses classes.
 * `watch` : un élément de même largeur dont la hauteur ne dépend pas du chiffre (le libellé de la tuile). C'est lui
 * qu'on suit pour reprendre la mesure quand la tuile change de largeur : le chiffre, dont la hauteur change quand
 * il réduit, ferait tourner l'observateur en rond.
 * `room` : le palier de largeur de la tuile (`tileRoom`), d'après lequel elle choisit le corps de son libellé et de
 * son chiffre. Mesuré, pas demandé à une requête de conteneur : le choix est le même à tout zoom du navigateur et
 * dans les deux densités. Il n'est écrit qu'au rendu suivant, jamais dans le rappel de l'observateur : le libellé,
 * que l'on suit, change de hauteur avec lui.
 */
export function useFit<T extends HTMLElement = HTMLDivElement, W extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T>(null);
  const watch = useRef<W>(null);
  const [room, setRoom] = useState<ReturnType<typeof tileRoom>>(0);
  const fitted = useRef<string | null>(null);
  const fit = useRef(() => {
    const el = ref.current;
    if (!el) return;
    // Le corps voulu par ses classes d'abord (il dépend de la largeur de la tuile), puis ce qu'il en reste.
    el.style.fontSize = "";
    const size = parseFloat(getComputedStyle(el).fontSize);
    const next = fitSize(size, el.scrollWidth, el.clientWidth);
    if (next < size) el.style.fontSize = `${next}px`;
  }).current;

  // Un autre chiffre (données arrivées, mode discret) ou un autre palier (son corps de départ change) : la mesure
  // est à refaire. Avant la première image.
  useLayoutEffect(() => {
    const now = `${room} ${ref.current?.textContent ?? ""}`;
    if (now === fitted.current) return;
    fitted.current = now;
    fit();
  });

  useLayoutEffect(() => {
    const el = watch.current;
    if (!el) return;
    // Une largeur nulle (écran masqué) ne dit rien : la tuile garde son palier.
    const tell = (width: number) => {
      if (width > 0) setRoom(tileRoom(width));
    };
    // Au point près, comme une requête de conteneur la verrait (`clientWidth` arrondit).
    tell(parseFloat(getComputedStyle(el).width) || el.clientWidth);
    const ro = new ResizeObserver(([e]) => {
      tell(e.contentRect.width);
      fit();
    });
    ro.observe(el);
    // La police de l'appli arrive après le premier rendu : le chiffre n'a plus la même largeur.
    document.fonts?.addEventListener?.("loadingdone", fit);
    return () => {
      ro.disconnect();
      document.fonts?.removeEventListener?.("loadingdone", fit);
    };
  }, []);

  return [ref, watch, room] as const;
}
