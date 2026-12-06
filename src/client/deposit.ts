import { useEffect, useRef, useSyncExternalStore } from "react";
import type { Picked } from "./importer.ts";

/*
 * Le dépôt d'un document d'où qu'on soit : un fichier glissé sur la fenêtre (components/DropAnywhere.tsx), ou choisi
 * par « Déposer un document… » du menu de l'appli de bureau. Les fichiers sont remis au Coffre, qui les prend comme
 * ceux qu'on dépose chez lui ; s'il n'est pas ouvert, ils l'attendent le temps d'y arriver. Règles pures :
 * src/lib/deposit.ts.
 */

/** Les fichiers remis, que le Coffre n'a pas encore pris. */
let waiting: Picked[] | null = null;
/** Un fichier est-il au-dessus de la fenêtre, à prendre par la page ? */
let hovering = false;
/** Les zones de dépôt à l'écran : chacune montre elle-même qu'elle attend le fichier. */
let zones = 0;

const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Remet ces fichiers au Coffre. */
export function handOver(picked: Picked[]): void {
  if (!picked.length) return;
  waiting = picked;
  tell();
}

/** Le Coffre prend ce qu'on lui remet : ce qui l'attendait à son ouverture, puis chaque dépôt. */
export function useHandedOver(take: (picked: Picked[]) => void): void {
  const run = useRef(take);
  run.current = take;
  useEffect(() => {
    const check = () => {
      if (!waiting) return;
      const picked = waiting;
      waiting = null;
      run.current(picked);
    };
    check();
    return subscribe(check);
  }, []);
}

/** Dit qu'un fichier est au-dessus de la fenêtre, à prendre par la page — ou qu'il n'y est plus. */
export function setDropHover(on: boolean): void {
  if (hovering === on) return;
  hovering = on;
  tell();
}
export const useDropHover = (): boolean => useSyncExternalStore(subscribe, () => hovering);

/** Une zone de dépôt à l'écran (celle du Coffre) : elle s'allume elle-même, la page n'a pas à le dire par-dessus. */
export function useDropZone(): void {
  useEffect(() => {
    zones++;
    tell();
    return () => {
      zones--;
      tell();
    };
  }, []);
}
export const useHasDropZone = (): boolean => useSyncExternalStore(subscribe, () => zones > 0);
