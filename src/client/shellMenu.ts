import { useEffect, useRef } from "react";
import { SHELL_MENU_EVENT, SHELL_MENU_SINCE, shellAtLeast, shellMenuCommand, shellMenuGestures, type ShellMenuCommand } from "../lib/desktop.ts";
import { shellNote, shellOnWindows, useShell } from "./desktop.ts";
import { useAccounts } from "./api.ts";
import { useModulesOff } from "./modules.ts";
import { tourActive } from "./tour.ts";

/*
 * La barre des menus de l'appli de bureau (bureau/src-tauri/src/main.rs, `menu`) : ce qu'elle demande à l'écran, et
 * ce que l'écran lui dit des écrans du foyer. Règles pures : src/lib/desktop.ts.
 */

/**
 * Fait ce que le menu de l'appli de bureau demande : chaque composant y inscrit les gestes qu'il sait faire, les
 * mêmes que ceux de ses touches. Le geste pris, l'évènement est retenu — c'est ce qui dit à la coque de ne pas ouvrir
 * l'adresse elle-même. Pendant la visite guidée, l'appli est figée : la demande est prise, rien ne bouge.
 */
export function useShellMenu(handlers: Partial<Record<ShellMenuCommand, (path: string) => void>>): void {
  const now = useRef(handlers);
  now.current = handlers;
  useEffect(() => {
    const onMenu = (e: Event) => {
      const asked = shellMenuCommand((e as CustomEvent<unknown>).detail);
      const handler = asked && now.current[asked.name];
      if (!asked || !handler) return;
      e.preventDefault();
      if (!tourActive()) handler(asked.path);
    };
    window.addEventListener(SHELL_MENU_EVENT, onMenu);
    return () => {
      window.removeEventListener(SHELL_MENU_EVENT, onMenu);
    };
  }, []);
}

/**
 * Dit à la fenêtre de l'appli de bureau ce qu'il en est du foyer : les écrans qu'il a retirés (`sans`), que son menu
 * « Aller » grise, et les gestes que la page sait faire chez lui (`avec`, `shellMenuGestures`) — ceux qu'elle ne
 * nomme pas sont grisés : « Nouvelle opération… » sans compte tenu à la main. Sur Mac seulement — la barre de menus
 * de la fenêtre de Windows ne porte ni les uns ni les autres —, et à une fenêtre qui connaît cette demande
 * (`SHELL_MENU_SINCE`). C'est dit au montage de la coquille, puis quand cela change, sans geste de la personne : par
 * `shellNote`, jamais par une navigation.
 */
export function useShellScreens(): void {
  const shell = useShell();
  const on = shell && !shellOnWindows() && shellAtLeast(navigator.userAgent, SHELL_MENU_SINCE);
  const sans = useModulesOff().join(",");
  // Les comptes ne sont demandés que pour ce menu : ailleurs, la coquille n'en a pas besoin.
  const manual = (useAccounts(on).data?.accounts ?? []).some((a) => a.source === "manuel");
  const avec = shellMenuGestures({ manual });
  useEffect(() => {
    if (on) shellNote("menu", { sans, avec });
  }, [on, sans, avec]);
}
