import { useEffect, useRef } from "react";
import { SHELL_MENU_EVENT, SHELL_MENU_SINCE, shellAtLeast, shellMenuCommand, type ShellMenuCommand } from "../lib/desktop.ts";
import { shellNote, shellOnWindows, useShell } from "./desktop.ts";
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
 * Dit à la fenêtre de l'appli de bureau les écrans que le foyer a retirés : son menu « Aller » les grise. Sur Mac
 * seulement — la barre de menus de la fenêtre de Windows ne porte pas les écrans —, et à une fenêtre qui connaît
 * cette demande (`SHELL_MENU_SINCE`). C'est dit au montage de la coquille, sans geste de la personne : par
 * `shellNote`, jamais par une navigation.
 */
export function useShellScreens(): void {
  const shell = useShell();
  const off = useModulesOff().join(",");
  useEffect(() => {
    if (shell && !shellOnWindows() && shellAtLeast(navigator.userAgent, SHELL_MENU_SINCE)) shellNote("menu", { sans: off });
  }, [shell, off]);
}
