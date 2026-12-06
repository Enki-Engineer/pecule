import { paperSheet, PRINT_EVENT, stacksOneByOne, tallBlock, type Sheet } from "../lib/print.ts";
import { shellOnWindows } from "./desktop.ts";

/*
 * L'écran sur papier : « Imprimer… » de l'appli de bureau (⌘P). Le temps d'une impression, la page prend l'allure
 * du papier (`data-paper`, que lit src/styles/impression.css) : l'écran seul, à la largeur de la feuille, en thème
 * clair et dans le style d'origine, sans décor de saison — la couleur choisie reste. Puis elle retrouve la sienne.
 * Rien n'est écrit dans les réglages de l'appareil. Règles pures : src/lib/print.ts.
 *
 * Seule la fenêtre de l'appli de bureau le demande : elle prévient la page un instant avant d'imprimer, et ce qui se
 * mesure à l'écran a le temps de se mesurer de nouveau. Un navigateur imprime sans prévenir — rangé à cet instant,
 * l'écran ne serait pas mesuré de nouveau, un tableau y perdrait des colonnes : son impression reste ce qu'elle était.
 */

const KEPT = ["theme", "style", "season"] as const;
/** L'allure de l'écran, mise de côté pendant l'impression. */
let aside: Record<(typeof KEPT)[number], string | undefined> | null = null;
/** La feuille pour laquelle l'écran s'est rangé. */
let sheet: Sheet | null = null;
/** L'impression annoncée par la fenêtre n'est pas venue : la page ne reste pas en papier. */
let giveUp: ReturnType<typeof setTimeout> | undefined;
const GIVE_UP_MS = 8000;

/**
 * Prend l'allure du papier, pour cette feuille, ou rend celle de l'écran (`null`). Demandée deux fois, elle garde la
 * feuille de la première : celle à laquelle l'écran s'est déjà rangé.
 */
export function paperLook(to: Sheet | null): void {
  const root = document.documentElement;
  const data = root.dataset;
  if (to && !aside) {
    aside = { theme: data.theme, style: data.style, season: data.season };
    sheet = to;
    data.theme = "light";
    delete data.style;
    delete data.season;
    root.style.setProperty("--paper", `${to.width}px`);
    data.paper = "";
    // La fenêtre de l'appli pour Windows imprime par son dialogue, qui écrirait sur chaque feuille la date, le titre
    // et l'adresse de la page : la feuille de style lui prend ses marges (`@page dialogue`, impression.css).
    if (shellOnWindows()) data.paperDialog = "";
  } else if (!to && aside) {
    for (const name of KEPT) {
      if (aside[name] === undefined) delete data[name];
      else data[name] = aside[name];
    }
    aside = null;
    sheet = null;
    root.style.removeProperty("--paper");
    delete data.paper;
    delete data.paperDialog;
    disarrange();
  }
}

/**
 * Ce qui se décide une fois l'écran rangé, juste avant que l'impression le lise, pour que les feuilles se coupent
 * au bon endroit (`tallBlock`) : un bloc qui tient sur sa feuille y reste d'une pièce, et la feuille se coupe entre
 * les éléments d'un bloc haut — qui devient une suite de blocs s'il les empilait par une grille ou une rangée
 * souple (`stacksOneByOne`). Seuls les blocs hauts sont parcourus.
 */
function arrange(): void {
  const to = sheet;
  const main = document.querySelector<HTMLElement>(".shell-page main");
  if (!to || !main) return;
  const look = (within: HTMLElement) => {
    for (const block of within.children) {
      if (!(block instanceof HTMLElement)) continue;
      const height = block.offsetHeight;
      if (!tallBlock(height, to)) {
        if (height > 0) block.dataset.paperWhole = "";
        continue;
      }
      const style = getComputedStyle(block);
      const room = block.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const boxes = [...block.children].flatMap((el) => (el instanceof HTMLElement && el.offsetHeight > 0 ? [{ top: el.offsetTop, height: el.offsetHeight, width: el.offsetWidth }] : []));
      if (stacksOneByOne(style.display, room, boxes)) {
        block.style.setProperty("--paper-gap", style.rowGap === "normal" ? "0px" : style.rowGap);
        block.dataset.paperFlow = "";
      }
      look(block);
    }
  };
  look(main);
}

/** Retire ce qu'`arrange` a posé. */
function disarrange(): void {
  for (const card of document.querySelectorAll("[data-paper-whole]")) card.removeAttribute("data-paper-whole");
  for (const block of document.querySelectorAll<HTMLElement>("[data-paper-flow]")) {
    block.style.removeProperty("--paper-gap");
    delete block.dataset.paperFlow;
  }
}

/** Suit l'impression que la fenêtre de l'appli de bureau annonce. */
export function followPrinting(): void {
  // La fenêtre prévient un instant avant : l'écran a le temps de se ranger à la largeur de la feuille, et ce qui se
  // mesure se mesure de nouveau.
  window.addEventListener(PRINT_EVENT, (e) => {
    paperLook(paperSheet((e as CustomEvent<unknown>).detail));
    clearTimeout(giveUp);
    giveUp = setTimeout(() => paperLook(null), GIVE_UP_MS);
  });
  // L'impression commence : l'écran est rangé, les feuilles se coupent d'après lui. Sans annonce — un navigateur —,
  // rien ne change.
  window.addEventListener("beforeprint", () => {
    if (!sheet) return;
    clearTimeout(giveUp);
    arrange();
  });
  window.addEventListener("afterprint", () => paperLook(null));
}
