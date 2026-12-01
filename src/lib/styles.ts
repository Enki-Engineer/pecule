import { localized, tk } from "./i18n.ts";
import type { ThemePref } from "./device-settings.ts";

/*
 * Styles de Pécule : l'allure d'ensemble de l'appli sur un appareil. C'est le troisième réglage de l'apparence, à
 * côté de « clair ou sombre » et de la couleur — et le seul qui change aussi la disposition du menu. Un style
 * décide de sa palette, de sa typographie et de ses formes (un bloc `[data-style="…"]`, src/styles/), de la forme
 * du menu sur ordinateur (`nav`), et dit s'il impose le sombre et si les thèmes de l'année s'y appliquent.
 *
 * Ce qui est collé en haut de la fenêtre a une hauteur qui dépend de la forme du menu : `--shell-top`
 * (src/styles/index.css) la donne, et un écran qui colle quelque chose sous la barre du haut la lit.
 *
 * « Papier » est le style d'origine : rien n'est posé pour lui, et rien ne change pour qui ne choisit pas.
 * Même lecture dans public/theme-init.js (appliqué avant le premier rendu) : à modifier aux deux endroits, un
 * essai compare.
 */

/**
 * Forme du menu sur ordinateur : une colonne à gauche, un dock flottant en bas de la fenêtre, ou un en-tête de
 * rubriques en haut de la page — les familles sur une ligne, les écrans de celle où l'on est sur la suivante.
 */
export type NavShape = "colonne" | "dock" | "entete";

export const STYLES = [
  localized({ id: "papier", label: tk("Papier"), hint: tk("Le papier et l'encre, le menu en colonne."), nav: "colonne" as NavShape, scheme: null as "sombre" | null, seasons: true }, "label", "hint"),
  localized({ id: "neon", label: tk("Néon"), hint: tk("Sombre et lumineux, le menu en dock."), nav: "dock" as NavShape, scheme: "sombre" as "sombre" | null, seasons: false }, "label", "hint"),
  localized({ id: "carnet", label: tk("Carnet"), hint: tk("Une page de journal, le menu en rubriques."), nav: "entete" as NavShape, scheme: null as "sombre" | null, seasons: false }, "label", "hint"),
] as const;

export type StyleId = (typeof STYLES)[number]["id"];
export const STYLE_IDS = STYLES.map((s) => s.id) as [StyleId, ...StyleId[]];
export const DEFAULT_STYLE: StyleId = "papier";

/** Style mémorisé, ramené à un style proposé (une valeur inconnue, ou celle d'une version plus récente : celui d'origine). */
export const asStyle = (v: string | null | undefined): StyleId => STYLES.find((s) => s.id === v)?.id ?? DEFAULT_STYLE;

export const styleOf = (id: StyleId) => STYLES.find((s) => s.id === id) ?? STYLES[0];

/** L'appli est-elle sombre ? Un style peut l'imposer ; sinon le réglage du membre, « auto » suivant l'appareil. */
export const darkFor = (style: StyleId, pref: ThemePref, deviceDark: boolean): boolean => styleOf(style).scheme === "sombre" || pref === "sombre" || (pref === "auto" && deviceDark);

/** Les thèmes de l'année (fêtes, saisons) habillent le style d'origine ; un style qui a sa propre allure les laisse de côté. */
export const styleHasSeasons = (style: StyleId): boolean => styleOf(style).seasons;
