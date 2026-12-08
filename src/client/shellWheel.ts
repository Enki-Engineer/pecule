import { useEffect } from "react";
import { shellNote } from "./desktop.ts";
import { isShellAgent, shellSystem, shownZoom, WHEEL_IDLE, wheelPoints, wheelZoom, ZOOM_DATASET } from "../lib/desktop.ts";

/*
 * Sous Windows, « Ctrl » et la molette changent la taille de l'affichage, comme dans toute appli : la fenêtre de
 * l'appli de bureau ne le fait pas d'elle-même (sa taille est celle que Pécule garde, pas celle d'un navigateur),
 * la page lui demande donc un palier de plus ou de moins — celui de « Ctrl++ » et de « Ctrl+- ». C'est le geste de
 * la personne, mais il se répète par crans rapprochés : il part par `shellNote`, jamais par une navigation, qui
 * chasserait à chaque cran un chargement en cours. Rien ailleurs : un navigateur a sa propre taille, le Mac ne
 * connaît pas ce geste, et sous Linux la fenêtre lit la molette elle-même, avant la page (`linux::molette`,
 * bureau/src-tauri/src/linux.rs) — WebKitGTK compte un cran en points qui ne suivent pas la taille de l'affichage.
 */

/** Écoute « Ctrl » et la molette dans la fenêtre de Windows, et demande à la fenêtre le palier voisin. */
export function useShellWheelZoom(): void {
  useEffect(() => {
    if (!isShellAgent(navigator.userAgent) || shellSystem(navigator.userAgent) !== "windows") return;
    let state = WHEEL_IDLE;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      // Un cran se compte à la taille de l'affichage : la page le reçoit en points qui rapetissent quand elle grandit.
      const zoom = shownZoom(document.documentElement.dataset[ZOOM_DATASET]);
      const [next, step] = wheelZoom(state, wheelPoints(event.deltaY, event.deltaMode, zoom), event.timeStamp);
      state = next;
      if (step !== 0) shellNote("molette", { v: step > 0 ? "plus" : "moins" });
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    return () => window.removeEventListener("wheel", onWheel);
  }, []);
}
