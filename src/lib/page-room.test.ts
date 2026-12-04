import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONTENT_MIN, PAGE_BAR_MEDIA, PAGE_STEPS, WIDE_PAGE, fitSize, pageSteps, sideMenuRoom, statCols, tileRoom } from "./page-room.ts";

/** Largeur de la page pour une fenêtre : menu de l'appli (228, ou 60 replié), marges (2 × 32), barre de défilement (10), panneau de l'assistant (400). */
const page = (window: number, { rail = false, panel = false } = {}) => window - (rail ? 60 : 228) - 64 - 10 - (panel ? 400 : 0);

describe("menu d'un écran à côté de son contenu", () => {
  const SETTINGS = 236;
  const MANUAL = 264;

  it("le contenu garde au moins la largeur d'un téléphone", () => {
    expect(sideMenuRoom(SETTINGS) - SETTINGS - 32).toBe(CONTENT_MIN);
    expect(CONTENT_MIN).toBeGreaterThanOrEqual(393 - 2 * 16);
  });

  it("une fenêtre de 1024 points garde le menu à côté, comme avant", () => {
    expect(page(1024)).toBeGreaterThanOrEqual(sideMenuRoom(SETTINGS));
    expect(page(1024)).toBeGreaterThanOrEqual(sideMenuRoom(MANUAL));
  });

  it("une fenêtre de 800 ou de 900 points le replie : le contenu n'aurait que 230 ou 330 points", () => {
    expect(page(800)).toBeLessThan(sideMenuRoom(SETTINGS));
    expect(page(900)).toBeLessThan(sideMenuRoom(SETTINGS));
    expect(page(800)).toBeLessThan(sideMenuRoom(MANUAL));
  });

  it("le panneau de l'assistant ouvert dans une fenêtre de 1280 points le replie aussi", () => {
    expect(page(1280, { panel: true })).toBe(578);
    expect(page(1280, { panel: true })).toBeLessThan(sideMenuRoom(SETTINGS));
    expect(page(1440, { panel: true })).toBeGreaterThanOrEqual(sideMenuRoom(SETTINGS));
  });

  it("le menu de l'appli replié rend la place : à 900 points, le menu de l'écran revient à côté", () => {
    expect(page(900, { rail: true })).toBeGreaterThanOrEqual(sideMenuRoom(SETTINGS));
    expect(page(800, { rail: true })).toBeGreaterThanOrEqual(sideMenuRoom(SETTINGS));
  });
});

describe("corps d'un chiffre dans sa tuile", () => {
  it("ne change rien à un chiffre qui tient", () => {
    expect(fitSize(28, 150, 186)).toBe(28);
    expect(fitSize(21, 106, 106)).toBe(21);
  });

  it("réduit à proportion un chiffre trop long, et il tient", () => {
    // « 1 128,59 €/mois » en 28 points demande 203 points dans une tuile qui en a 186.
    const size = fitSize(28, 203, 186);
    expect(size).toBe(25.6);
    expect((203 * size) / 28).toBeLessThanOrEqual(186);
    // Un million sur un téléphone de 320 points : 116 points à écrire dans 106.
    expect(fitSize(21, 116, 106)).toBe(19.1);
  });

  it("s'arrête à un corps qui se lit encore", () => {
    expect(fitSize(21, 400, 100)).toBe(13);
    expect(fitSize(21, 400, 100, 15)).toBe(15);
  });

  it("ne réduit rien dans une tuile sans largeur (écran masqué)", () => {
    expect(fitSize(28, 203, 0)).toBe(28);
  });
});

describe("rangée de chiffres clés selon sa largeur mesurée", () => {
  it("quatre tuiles vont de front tant que chacune garde 160 points, sinon par deux", () => {
    // 4 × 160 + 3 × 16 = 688.
    expect([320, 687.9, 688, 978].map((w) => statCols(4, w))).toEqual([2, 2, 4, 4]);
    // Fenêtre de 1024 points : la page garde 722 points ; panneau de l'assistant ouvert dans 1280 : 578.
    expect(statCols(4, page(1024))).toBe(4);
    expect(statCols(4, page(1280, { panel: true }))).toBe(2);
  });

  it("cinq tuiles passent par trois, puis deux", () => {
    // 3 × 160 + 2 × 12 = 504 ; 5 × 160 + 4 × 12 = 848.
    expect([361, 503, 504, 847, 848, 1200].map((w) => statCols(5, w))).toEqual([2, 2, 3, 3, 5, 5]);
  });

  it("une tuile choisit le corps de son libellé et de son chiffre d'après sa largeur utile", () => {
    expect([128, 139.9, 140, 149, 150, 179.9, 180, 260].map(tileRoom)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    // La tuile la plus étroite d'une rangée de front (160 points, moins ses marges de 16) garde son petit corps.
    expect(tileRoom(160 - 2 * 16)).toBe(0);
  });

  it("ces choix sont mesurés, pas demandés à une requête de conteneur", () => {
    // Le plancher est un texte, dimensionné en points : il ne change ni avec le zoom du navigateur ni avec la
    // densité. Un seuil de conteneur écrit en points est déplacé par Safari quand la page est zoomée ; écrit en rem,
    // il joue un huitième plus tôt en densité compacte (quatre tuiles de 144 points dans une page de 620, libellés
    // coupés — relevé le 04/12/2026).
    const blocks = readFileSync("src/client/components/blocks.tsx", "utf8");
    expect(blocks).toMatch(/<WidthRule onWidth=\{setWidth\} \/>/);
    expect(blocks).toContain("statCols(cols, width)");
    expect(blocks).not.toMatch(/@\[[^\]]+\]:grid-cols/);
    const fit = readFileSync("src/client/useFit.ts", "utf8");
    expect(fit).toContain("setRoom(tileRoom(width))");
    const dash = readFileSync("src/client/pages/Dashboard.tsx", "utf8");
    expect(dash).toContain("usePageFit(kpiAcross");
    expect(dash).not.toMatch(/@\[[^\]]+\]:(?:grid-cols|text-)/);
    // La règle de mesure ne suit pas ce qu'elle range : un trait sans hauteur.
    expect(readFileSync("src/client/components/WidthRule.tsx", "utf8")).toMatch(/<div ref=\{ref\} aria-hidden className="h-0" \/>/);
    // Le dock de même : ses noms ne se resserrent pas avec la densité.
    const css = readFileSync("src/styles/index.css", "utf8");
    expect(css).toContain(".dock-wrap[data-named] .dock-label");
    expect(readFileSync("src/client/components/Dock.tsx", "utf8")).toContain("<WidthRule onWidth={(width) => setNamed(width >= NAMED)} />");
    // Cinq tuiles : la feuille de style lit le choix écrit sur la rangée.
    expect(css).toContain('.stat-row-5[data-cols="3"]');
    expect(css).toContain('.stat-row-5[data-cols="5"]');
  });
});

describe("colonnes d'un écran selon la place de la page", () => {
  it("là où la fenêtre suffisait, rien ne change", () => {
    // Menu ouvert, une fenêtre de 1024, 1280 ou 1536 points donne encore la mise en page qu'elle donnait…
    expect(page(1024)).toBeGreaterThanOrEqual(PAGE_STEPS.lg);
    expect(page(1280)).toBeGreaterThanOrEqual(PAGE_STEPS.xl);
    expect(page(1536)).toBeGreaterThanOrEqual(PAGE_STEPS["2xl"]);
    // … avec la marge d'une barre de défilement plus épaisse, pas davantage.
    for (const [step, window] of [["lg", 1024], ["xl", 1280], ["2xl", 1536]] as const) {
      expect(page(window) - PAGE_STEPS[step]).toBeGreaterThanOrEqual(15);
      expect(page(window) - PAGE_STEPS[step]).toBeLessThanOrEqual(40);
    }
    expect(PAGE_STEPS.lg).toBe(WIDE_PAGE);
  });

  it("panneau de l'assistant ouvert, l'écran reprend la mise en page faite pour la largeur qui lui reste", () => {
    // 1280 points, panneau ouvert : 578 points de page — ni les deux colonnes de 1280, ni même celles de 1024.
    expect(page(1280, { panel: true })).toBeLessThan(PAGE_STEPS.lg);
    expect(page(1440, { panel: true })).toBeGreaterThanOrEqual(PAGE_STEPS.lg);
    expect(page(1440, { panel: true })).toBeLessThan(PAGE_STEPS.xl);
    expect(page(1680, { panel: true })).toBeGreaterThanOrEqual(PAGE_STEPS.xl);
    expect(page(1680, { panel: true })).toBeLessThan(PAGE_STEPS["2xl"]);
    expect(page(1920, { panel: true })).toBeGreaterThanOrEqual(PAGE_STEPS["2xl"]);
  });

  it("le menu de l'appli replié rend la place", () => {
    expect(page(1100, { rail: true })).toBeGreaterThanOrEqual(PAGE_STEPS.xl);
    expect(page(1100)).toBeLessThan(PAGE_STEPS.xl);
  });

  it("les paliers d'une page : ceux que sa largeur atteint, dans l'ordre", () => {
    expect(pageSteps(498)).toBe("");
    expect(pageSteps(699.9)).toBe("");
    expect(pageSteps(700)).toBe("lg");
    expect(pageSteps(page(1024))).toBe("lg");
    expect(pageSteps(959.9)).toBe("lg");
    expect(pageSteps(page(1280))).toBe("lg xl");
    expect(pageSteps(page(1536))).toBe("lg xl 2xl");
    // Panneau de l'assistant ouvert dans une fenêtre de 1280 points : la mise en page d'une fenêtre étroite.
    expect(pageSteps(page(1280, { panel: true }))).toBe("");
    // Une fenêtre de 1317 points (Safari, zoom de page à 75 %) : ses deux colonnes, comme avant — une requête de
    // conteneur ne les y donnait qu'à partir de 1280 points de page.
    expect(pageSteps(1016)).toBe("lg xl");
  });

  it("la feuille de style lit ces paliers sur la page, où la coquille les écrit", () => {
    const css = readFileSync("src/styles/index.css", "utf8");
    for (const step of Object.keys(PAGE_STEPS)) expect(css).toContain(`@custom-variant page-${step} (&:where([data-page~="${step}"] *));`);
    // Pas par une requête de conteneur : Safari en déplace les seuils quand la page est zoomée.
    expect(css).not.toMatch(/@container page\b/);
    const shell = readFileSync("src/client/components/Layout.tsx", "utf8");
    expect(shell).toContain("page.dataset.page = steps");
    expect(shell).toContain("const steps = pageSteps(width);");
    // La règle est posée avant l'écran : elle écrit les paliers avant que l'écran ne se mesure.
    expect(shell).toMatch(/<PageRuler \/>\s*<div key=\{screenKey\(pathname\)\} ref=\{pageRef\} className="page-enter">/);
  });

  it("la barre de défilement de la page ne dépend pas de la seule largeur de la fenêtre", () => {
    // WebKit ne compte pas la barre dans la largeur que voit une requête média : une barre posée d'après cette
    // largeur se retire elle-même (fenêtre de 768 à 777 points), et l'écran change de mise en page sans fin, ou se
    // fige entre celle du téléphone et celle de l'ordinateur.
    const css = readFileSync("src/styles/index.css", "utf8");
    const rule = /html \{\s*scrollbar-gutter: stable;\s*overflow-y: scroll;\s*\}/g;
    expect(css.match(rule)).toHaveLength(1);
    const at = css.search(rule);
    const media = css.slice(0, at).match(/@media ([^{]+) \{[^{}]*$/)?.[1];
    expect(media).toBe(PAGE_BAR_MEDIA);
    // Un ordinateur : une souris, pas d'écran tactile — rien qui tienne à la largeur, donc à la barre.
    expect(media).toContain("(hover: hover) and (pointer: fine) and (not (any-pointer: coarse))");
    // La barre de la page a la même épaisseur des deux côtés du seuil : elle est dessinée dans la même requête.
    const block = css.slice(at, css.indexOf("\n}\n", at));
    // Pour `html` et pour `body` : WebKit la prend à `body` d'abord, et ne la refait pas toujours quand cela change.
    expect(block).toMatch(/html::-webkit-scrollbar,\s*body::-webkit-scrollbar \{\s*width: 10px;/);
    expect(block).toMatch(/html::-webkit-scrollbar-thumb,\s*body::-webkit-scrollbar-thumb \{/);
    // Sous 768 points, sur un ordinateur, ce que l'écran fait défiler en lui-même prend une barre fine à la teinte
    // de l'appli par les propriétés standard, qui laissent s'effacer les barres d'un système qui les efface —
    // `::-webkit-scrollbar` les poserait pour de bon. Ni `html` ni `body` : la barre de la page reste celle du bloc
    // du dessus. Dans la couche de base : une rangée qui masque sa barre la garde masquée.
    const narrow = css.match(/@layer base \{\s*@media \(max-width: 767\.98px\) and \(hover: hover\) and \(pointer: fine\) and \(not \(any-pointer: coarse\)\) \{\s*body \* \{\s*scrollbar-width: thin;\s*scrollbar-color: var\(--color-line\) transparent;\s*\}/);
    expect(narrow).not.toBeNull();
    // La règle des barres dessinées, elle, n'existe qu'une fois, à partir de 768 points.
    expect(css.match(/\n\s*::-webkit-scrollbar \{/g)).toHaveLength(1);
    expect(css.slice(0, css.search(/\n\s*::-webkit-scrollbar \{/)).match(/@media ([^{]+) \{(?:[^{}]|\{[^{}]*\})*$/)?.[1]).toBe("(min-width: 768px)");
    // Une fiche n'y bloque pas le défilement : la barre de la page ne s'en va pas.
    const sheet = readFileSync("src/client/components/ui.tsx", "utf8");
    expect(sheet).toContain('if (!window.matchMedia(PAGE_BAR_MEDIA).matches) document.body.style.overflow = "hidden";');
    // Ni l'assistant ouvert sur la présentation de bienvenue.
    expect(readFileSync("src/client/pages/Onboarding.tsx", "utf8")).toContain("if (asking === null || window.matchMedia(PAGE_BAR_MEDIA).matches) return;");
  });

  it("aucun écran ne range ses colonnes d'après la fenêtre", () => {
    // `lg:`, `xl:`, `2xl:` comptent en fenêtre : ils restent à la coquille (barre du haut, menu) et à la présentation
    // de bienvenue, qui prend tout l'écran. Un écran écrit `page-lg:`, `page-xl:`, `page-2xl:` ; ce qui dépend de la
    // place d'une carte s'écrit par une requête de conteneur (`@container`).
    const WINDOW = ["src/client/components/Layout.tsx", "src/client/pages/Onboarding.tsx"];
    const files = (readdirSync("src/client", { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f)).map((f) => `src/client/${f.replaceAll("\\", "/")}`).filter((f) => !WINDOW.includes(f));
    const found = files.flatMap((f) => [...readFileSync(f, "utf8").matchAll(/(?<![\w@:\-[/])(?:max-)?(?:lg|xl|2xl):[a-z[!-][^\s"'`]*/g)].map((m) => `${f} : ${m[0]}`));
    expect(found).toEqual([]);
  });

  it("aucun seuil de requête de conteneur n'est écrit en points", () => {
    // Quand la page est zoomée, Safari déplace le seuil qu'une requête de conteneur écrit en points (à 75 % : 700
    // points ne jouent qu'à 933, 960 qu'à 1280) et laisse juste celui qui est écrit en rem. Dans une classe :
    // `@[17rem]:` ; dans la feuille de style : `@container (min-width: 28.125rem)`.
    const screens = (readdirSync("src/client", { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f)).map((f) => `src/client/${f.replaceAll("\\", "/")}`);
    const inClasses = screens.flatMap((f) => [...readFileSync(f, "utf8").matchAll(/@(?:min-|max-)?\[[^\]\s]*\dpx[^\]\s]*\]:[^\s"'`]*/g)].map((m) => `${f} : ${m[0]}`));
    const sheets = readdirSync("src/styles").filter((f) => f.endsWith(".css")).map((f) => `src/styles/${f}`);
    const rules = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const inRules = sheets.flatMap((f) => [...rules(f).matchAll(/@container[^{;]*\dpx[^{;]*/g)].map((m) => `${f} : ${m[0].trim()}`));
    expect([...inClasses, ...inRules]).toEqual([]);
    // Il y en a bien à garder : la règle ne passe pas faute d'avoir cherché.
    expect(screens.some((f) => /@\[[\d.]+rem\]:/.test(readFileSync(f, "utf8")))).toBe(true);
    expect(sheets.some((f) => /@container \(min-width: [\d.]+rem\)/.test(rules(f)))).toBe(true);
  });

  it("ce qui tient à la page lit le palier mesuré, pas une requête de conteneur", () => {
    // Les douze colonnes du tableau de bord (700 points de page) et les deux colonnes de la vue du mois (960) : le
    // palier que la coquille écrit, le même à tout zoom et dans les deux densités — un seuil en rem, lui, joue un
    // huitième plus tôt en densité compacte.
    const css = readFileSync("src/styles/index.css", "utf8");
    expect(css).toMatch(/:where\(\[data-page~="lg"\]\) \.dash-cell \{\s*flex-basis: calc\(\(100% \+ 1rem\) \* var\(--w\) \/ 12/);
    expect(readFileSync("src/client/pages/Month.tsx", "utf8")).toContain("page-xl:grid-cols-12");
    expect(readFileSync("src/client/pages/Analysis.tsx", "utf8")).toContain("page-lg:grid-cols-2");
  });
});
