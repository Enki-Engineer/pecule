import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { paperSheet, PRINT_EVENT, stacksOneByOne, tallBlock } from "./print.ts";

const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");

describe("l'écran sur papier", () => {
  it("prend pour une feuille la largeur que l'impression lui donnera, jamais un point de plus", () => {
    // Une feuille A4 debout, marges de l'appli de bureau ôtées : un quart de plus que sa largeur imprimable.
    expect(paperSheet([511, 758])).toEqual({ width: 638, height: 946 });
    // Couchée : l'écran d'une fenêtre large, sur une feuille moins haute.
    expect(paperSheet([758, 511])).toEqual({ width: 947, height: 638 });
    // Une feuille au format « lettre » des États-Unis.
    expect(paperSheet([528, 708])).toEqual({ width: 660, height: 885 });
    // Une largeur qui ne tombe pas juste est arrondie par le bas : une page plus large que la feuille se coupe mal.
    expect(paperSheet([511.9, 758]).width).toBe(639);
    expect(paperSheet([511.1, 758]).width).toBe(638);
  });

  it("garde une feuille sur laquelle un écran tient, quoi que dise la fenêtre", () => {
    // Trop étroite, trop large : l'écran garde une largeur qu'il sait prendre, et la forme de la feuille.
    expect(paperSheet([100, 150])).toEqual({ width: 480, height: 720 });
    expect(paperSheet([5000, 2500])).toEqual({ width: 1200, height: 600 });
    // Une forme qui n'est pas celle d'une feuille est ramenée à ce qu'une feuille peut être.
    expect(paperSheet([500, 1]).height).toBe(Math.round(625 * 0.3));
    expect(paperSheet([500, 90000]).height).toBe(625 * 3);
  });

  it("prend une feuille A4 debout quand la fenêtre n'a rien dit, ou rien de lisible", () => {
    const a4 = paperSheet([511, 758]);
    for (const dit of [null, undefined, "511,758", 511, {}, [], [0, 0], [-511, 758], [Number.NaN, 758], [Number.POSITIVE_INFINITY, 758], ["511", "758"]]) {
      expect(paperSheet(dit), JSON.stringify(dit)).toEqual(a4);
    }
    // La largeur seule est lisible : elle est prise, avec la forme d'une feuille A4.
    expect(paperSheet([758, null])).toEqual({ width: 947, height: Math.round((947 * 758) / 511) });
  });

  it("tient pour feuille par défaut une feuille A4 aux marges que pose l'appli de bureau", () => {
    const coque = read("bureau/src-tauri/src/impression.rs");
    const marge = Number(coque.match(/const MARGE: f64 = ([\d.]+);/)?.[1]);
    expect(marge).toBeGreaterThan(0);
    // Une feuille A4 : 595,28 points sur 841,89.
    expect(paperSheet(null)).toEqual(paperSheet([Math.round(595.28 - 2 * marge), Math.round(841.89 - 2 * marge)]));
  });

  it("ne tient pour haut qu'un bloc qui passe les six dixièmes de sa feuille", () => {
    const feuille = { width: 638, height: 946 };
    expect(tallBlock(0, feuille)).toBe(false);
    expect(tallBlock(567, feuille)).toBe(false);
    expect(tallBlock(568, feuille)).toBe(true);
    expect(tallBlock(4000, feuille)).toBe(true);
  });

  it("ne met en suite de blocs qu'une grille ou une rangée souple qui empile ses éléments un à un", () => {
    const pile = [
      { top: 0, height: 200, width: 600 },
      { top: 216, height: 300, width: 600 },
      { top: 532, height: 120, width: 600 },
    ];
    for (const display of ["grid", "flex", "inline-grid", "inline-flex"]) expect(stacksOneByOne(display, 600, pile), display).toBe(true);
    // Un bloc ordinaire se coupe déjà bien ; un tableau n'est pas touché.
    for (const display of ["block", "table", "flow-root", "contents", "none", ""]) expect(stacksOneByOne(display, 600, pile), display).toBe(false);
    // Une grille de douze colonnes dont chaque carte les prend toutes : au point près.
    expect(stacksOneByOne("grid", 600.6, pile)).toBe(true);
    // Deux cartes côte à côte : rien n'y change de place.
    expect(stacksOneByOne("grid", 600, [{ top: 0, height: 200, width: 292 }, { top: 0, height: 200, width: 292 }])).toBe(false);
    expect(stacksOneByOne("flex", 600, [{ top: 0, height: 200, width: 600 }, { top: 0, height: 200, width: 600 }])).toBe(false);
    // Un élément moins large que le bloc : centré ou calé d'un côté, il bougerait.
    expect(stacksOneByOne("flex", 600, [pile[0], { top: 216, height: 40, width: 180 }])).toBe(false);
    // Rien à empiler.
    expect(stacksOneByOne("grid", 600, [])).toBe(false);
    expect(stacksOneByOne("flex", 600, [pile[0]])).toBe(true);
  });

  it("porte le nom de l'évènement par lequel la fenêtre de l'appli de bureau prévient la page", () => {
    const coque = read("bureau/src-tauri/src/impression.rs");
    expect(coque).toContain(`new CustomEvent('${PRINT_EVENT}',`);
    // Sans cela la page reste en papier : la coque lui dit qu'elle renonce par l'évènement du navigateur.
    expect(coque).toContain("new Event('afterprint')");
    const page = read("src/client/print.ts");
    for (const ecoute of ["PRINT_EVENT", '"beforeprint"', '"afterprint"']) expect(page, ecoute).toContain(`window.addEventListener(${ecoute},`);
  });

  it("ne change rien à l'impression d'un navigateur, qui ne prévient pas", () => {
    // Seule l'annonce de la fenêtre fait prendre l'allure du papier : `beforeprint` ne range que l'écran déjà rangé.
    const page = read("src/client/print.ts");
    expect(page.match(/paperLook\(paperSheet\(/g)).toHaveLength(1);
    const avant = page.slice(page.indexOf('window.addEventListener("beforeprint"'), page.indexOf('window.addEventListener("afterprint"'));
    expect(avant).toContain("if (!sheet) return;");
    expect(avant).not.toContain("paperLook(");
  });
});

describe("la feuille de style de l'écran sur papier", () => {
  const feuille = read("src/styles/impression.css").replace(/\/\*[\s\S]*?\*\//g, "");

  it("ne range rien hors de l'allure du papier : l'écran et la feuille suivent les mêmes règles", () => {
    // Chaque sélecteur part de `:root[data-paper]` — une règle sous `@media print` seul rangerait le papier
    // autrement que l'écran qui vient d'être mesuré.
    // Une virgule sépare deux sélecteurs, sauf entre les parenthèses d'un `:is(…)`.
    const selecteurs = [...feuille.matchAll(/(^|[{}])\s*([^{}@]+?)\s*\{/g)].flatMap((regle) => regle[2].split(/,(?![^()]*\))/).map((s) => s.trim()));
    expect(selecteurs.length).toBeGreaterThan(10);
    for (const selecteur of selecteurs) expect(selecteur, selecteur).toMatch(/^:root\[data-paper\]/);
  });

  it("s'appuie sur des repères que l'appli porte, et se charge après la feuille de l'appli", () => {
    const coquille = read("src/client/components/Layout.tsx");
    expect(coquille).toContain("data-menu={");
    expect(coquille).toMatch(/className="shell-page[ "]/);
    expect(coquille).toMatch(/"main-content[ "]/);
    const tableau = read("src/client/pages/Dashboard.tsx");
    expect(tableau).toContain('className="dash-grid"');
    expect(tableau).toMatch(/"dash-cell[ "]/);
    for (const repere of ["[data-menu]", ".shell-page", ".main-content", ".dash-grid", ".dash-cell", "[data-paper-whole]", "[data-paper-flow]", "var(--paper)", "var(--paper-gap"]) {
      expect(feuille, repere).toContain(repere);
    }
    // Ce que la page pose pour elle, et rien que la feuille ne lise.
    const page = read("src/client/print.ts");
    for (const pose of ['"--paper"', '"--paper-gap"', "data.paper", "dataset.paperWhole", "dataset.paperFlow", '".shell-page main"']) expect(page, pose).toContain(pose);
    const entree = read("src/client/main.tsx");
    expect(entree.indexOf('import "../styles/impression.css";')).toBeGreaterThan(entree.indexOf('import "../styles/index.css";'));
    expect(entree).toContain("followPrinting();");
  });
});
