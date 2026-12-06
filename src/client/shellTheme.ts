import { useEffect } from "react";
import { shellNote } from "./desktop.ts";
import { stylePref, themePref } from "./theme.ts";
import { shownWindowTheme, wantedWindowTheme, WINDOW_THEME_DATASET, WINDOW_THEME_EVENT } from "../lib/desktop.ts";
import { styleOf } from "../lib/styles.ts";

/*
 * Sous Windows, la barre de titre et la barre de menus de l'appli de bureau sont dans sa fenêtre : la page lui dit
 * le clair ou le sombre de Pécule — le thème choisi sur cet appareil, ou celui qu'un style impose —, et la fenêtre
 * le prend ; « auto » lui rend l'allure du système, que Pécule suit alors lui-même. La fenêtre écrit sur la page
 * l'allure qu'elle porte : rien ne lui est dit tant que c'est la bonne, ni là où elle n'écrit rien (le Mac, un
 * navigateur). Sans geste de la personne : par `shellNote`, jamais par une navigation.
 */

const worn = () => shownWindowTheme(document.documentElement.dataset[WINDOW_THEME_DATASET]);
const wanted = () => wantedWindowTheme(styleOf(stylePref()).scheme === "sombre", themePref());

/** Dit à la fenêtre de l'appli de bureau l'allure de Pécule, à l'arrivée de la page et à chaque changement du thème ou du style. */
export function useShellWindowTheme(): void {
  useEffect(() => {
    const tell = () => {
      const [has, wants] = [worn(), wanted()];
      if (has !== null && has !== wants) shellNote("allure", { v: wants });
    };
    // La fenêtre a pu écrire son allure avant cet effet ; sinon elle prévient quand elle l'écrit.
    tell();
    const events = [WINDOW_THEME_EVENT, "pecule-theme", "pecule-style"];
    for (const name of events) window.addEventListener(name, tell);
    return () => {
      for (const name of events) window.removeEventListener(name, tell);
    };
  }, []);
}
