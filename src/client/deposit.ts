import { useEffect, useRef, useSyncExternalStore } from "react";
import type { Picked } from "./importer.ts";
import { heldPicked } from "../lib/deposit.ts";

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

/*
 * Dans l'appli pour Linux, la page ne voit pas les fichiers d'un glisser : le moteur de la fenêtre (WebKitGTK) les
 * cache à toute page depuis sa version 2.50.3 — elle voit passer le survol, sans fichier. La fenêtre, elle, les
 * voit. Elle l'écrit sur la page le temps du glisser (`data-pecule-glisser`, redit par l'évènement
 * `pecule-glisser`) : l'écran dit donc toujours où ils iront. Au lâcher, c'est elle qui prend les fichiers, et elle
 * le dit (`pecule-lacher`, avec leurs chemins depuis ce qui a été lâché) : qui était survolé (`claimDrop`) les lui
 * demande par un choix de fichiers, auquel elle répond sans rien montrer. La page ne reçoit toujours aucune API.
 */
export const SHELL_DRAG_EVENT = "pecule-glisser";
export const SHELL_DROP_EVENT = "pecule-lacher";

/** La fenêtre de l'appli tient-elle les fichiers du glisser en cours ? */
export const shellHoldsFiles = (): boolean => typeof document !== "undefined" && document.documentElement.dataset.peculeGlisser === "fichiers";
export const useShellHoldsFiles = (): boolean => useSyncExternalStore(subscribe, shellHoldsFiles);

type Taker = (picked: Picked[]) => void;
/** Qui prendra les fichiers que la fenêtre tient, s'ils sont lâchés : le dernier à l'avoir dit en étant survolé. */
let taker: Taker | null = null;
/** Qui les prend quand personne ne l'a dit : la coquille, pour le Coffre. Hors d'elle, personne — comme ailleurs. */
let lastResort: Taker | null = null;

/** Une zone survolée dit qu'elle prendra les fichiers que la fenêtre tient. À redire à chaque survol. */
export function claimDrop(take: Taker): void {
  taker = take;
}

/** La coquille prend ce que personne n'a réclamé : les fichiers vont au Coffre. */
export function useDropLastResort(take: Taker): void {
  const run = useRef(take);
  run.current = take;
  useEffect(() => {
    const mine: Taker = (picked) => run.current(picked);
    lastResort = mine;
    return () => {
      if (lastResort === mine) lastResort = null;
    };
  }, []);
}

/**
 * Les fichiers que la fenêtre vient de prendre, demandés par un choix de fichiers auquel elle répond elle-même :
 * rien ne s'ouvre. Appelé pendant l'évènement de la fenêtre, qui vaut le geste d'une personne.
 */
function shellDropped(paths: unknown): Promise<Picked[]> {
  return new Promise((done) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    let over = false;
    const end = (files: File[]) => {
      if (over) return;
      over = true;
      clearTimeout(late);
      done(heldPicked(files, paths));
    };
    input.addEventListener("change", () => end([...(input.files ?? [])]));
    input.addEventListener("cancel", () => end([]));
    // La fenêtre répond aussitôt : sans réponse, rien n'était lâché pour cette page.
    const late = setTimeout(() => end([]), 5_000);
    input.click();
  });
}

if (typeof window !== "undefined") {
  // Le glisser que la fenêtre tient commence ou finit : à sa fin, plus personne n'est survolé.
  window.addEventListener(SHELL_DRAG_EVENT, () => {
    if (!shellHoldsFiles()) {
      taker = null;
      hovering = false;
    }
    tell();
  });
  window.addEventListener(SHELL_DROP_EVENT, (e) => {
    const take = taker ?? lastResort;
    taker = null;
    // Sans personne pour les prendre, ils sont demandés quand même : la fenêtre ne les remettra pas ailleurs.
    void shellDropped((e as CustomEvent<unknown>).detail).then((picked) => {
      if (picked.length) take?.(picked);
    });
  });
}
