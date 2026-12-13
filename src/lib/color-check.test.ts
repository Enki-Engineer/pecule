import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { colorBlindGap, colorGap, contrast } from "./color-check.ts";
import { SEASONS } from "./seasons.ts";

/*
 * Le vert et le rouge de l'argent (src/styles/index.css) : ce qui entre, ce qui sort. Lus dans la feuille de style
 * elle-même, en clair et en sombre : une teinte retouchée qui ne se lirait plus, ou qu'un daltonien confondrait
 * avec sa voisine, fait échouer cet essai.
 */

const css = readFileSync(new URL("../styles/index.css", import.meta.url), "utf8");

/** Variables de couleur d'un bloc de la feuille de style (le premier qui commence par `opening`). */
function tokens(opening: string): Record<string, string> {
  const start = css.indexOf(opening);
  if (start < 0) throw new Error(`bloc introuvable : ${opening}`);
  const block = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries([...block.matchAll(/--color-([a-z-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map((m) => [m[1], m[2]]));
}

const MODES = [
  { name: "clair", t: tokens("@theme {") },
  { name: "sombre", t: tokens(':root[data-theme="dark"] {') },
];

describe("mesures d'une couleur", () => {
  it("donne les contrastes connus", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrast("#ffffff", "#ffffff")).toBe(1);
    // Le gris #767676 est le plus clair qui se lise sur du blanc.
    expect(contrast("#767676", "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#777777", "#ffffff")).toBeLessThan(4.5);
  });

  it("dit qu'un vert franc et un rouge carmin se confondent pour un daltonien, pas pour les autres", () => {
    // Le couple d'avant la version 1.76.0 : très distinct à l'œil ordinaire, presque le même sinon.
    expect(colorGap("#04761a", "#bf0f2b")).toBeGreaterThan(25);
    expect(colorBlindGap("#04761a", "#bf0f2b")).toBeLessThan(6);
  });

  it("refuse une couleur mal écrite", () => {
    expect(() => contrast("vert", "#ffffff")).toThrow();
  });
});

describe.each(MODES)("le vert et le rouge de l'argent, en $name", ({ t }) => {
  it("lit toutes ses couleurs dans la feuille de style", () => {
    for (const name of ["bg", "card", "pos", "pos-soft", "pos-ink", "pos-fill", "neg", "neg-soft", "neg-ink", "neg-fill"]) expect(t[name], name).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("se lisent, écrits : sur la carte, sur le papier et sur leur fond pâle", () => {
    for (const tone of ["pos", "neg"]) {
      for (const ground of ["card", "bg", `${tone}-soft`]) expect(contrast(t[tone], t[ground]), `${tone} sur ${ground}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t[`${tone}-ink`], t[`${tone}-soft`]), `${tone}-ink sur son fond`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("se voient, en aplat : sur la carte et sur le papier", () => {
    for (const tone of ["pos-fill", "neg-fill"]) for (const ground of ["card", "bg"]) expect(contrast(t[tone], t[ground]), `${tone} sur ${ground}`).toBeGreaterThanOrEqual(3);
  });

  it("restent distincts côte à côte, pour un daltonien aussi", () => {
    expect(colorGap(t["pos-fill"], t["neg-fill"])).toBeGreaterThanOrEqual(15);
    expect(colorBlindGap(t["pos-fill"], t["neg-fill"])).toBeGreaterThanOrEqual(8);
  });
});

/*
 * La couleur d'origine (le pétrole) et les teintes des familles du menu : lues dans la feuille de style, la première
 * valeur de chaque variable étant celle du clair, la seconde celle du sombre.
 */
const both = (name: string): [string, string] => {
  const found = [...css.matchAll(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})\\s*;`, "gi"))].map((m) => m[1]);
  if (found.length < 2) throw new Error(`variable introuvable en clair et en sombre : --${name}`);
  return [found[0], found[1]];
};
/** Ce qui s'écrit sur un aplat de couleur : du blanc en clair, une encre foncée en sombre (`.bg-accent.text-white`, `.fam-ico`). */
const ON_FILL = ["#ffffff", "#10140f"];

describe.each(MODES.map((m, i) => ({ ...m, i })))("la couleur d'origine et les familles du menu, en $name", ({ t, i }) => {
  it("la couleur d'origine se lit en lien, en pastille pâle et sous le texte d'un bouton", () => {
    for (const ground of ["card", "bg", "accent-soft"]) expect(contrast(t.accent, t[ground]), `accent sur ${ground}`).toBeGreaterThanOrEqual(4.5);
    expect(contrast(ON_FILL[i], t.accent), "texte d'un bouton").toBeGreaterThanOrEqual(4.5);
  });

  it("la couleur d'origine ne se confond pas avec le vert de l'argent : un lien n'est pas un montant", () => {
    // Un pétrole plus vert (#0f5f72, essayé d'abord) n'était qu'à 8,9 du vert écrit.
    expect(colorGap(t.accent, t.pos), "lien et montant écrit").toBeGreaterThanOrEqual(12);
    expect(colorGap(t.accent, t["pos-fill"]), "courbe et aplat vert").toBeGreaterThanOrEqual(15);
  });

  it("chaque famille a une teinte qui se voit sur le papier, et sous son pictogramme quand elle est remplie", () => {
    for (const fam of ["quotidien", "patrimoine", "situation", "documents"]) {
      const tint = both(`fam-${fam}`)[i];
      for (const ground of ["card", "bg"]) expect(contrast(tint, t[ground]), `${fam} sur ${ground}`).toBeGreaterThanOrEqual(3);
      expect(contrast(ON_FILL[i], tint), `pictogramme sur ${fam}`).toBeGreaterThanOrEqual(3);
    }
  });

  it("ni vert ni rouge parmi les familles : ces deux-là sont à l'argent", () => {
    for (const fam of ["quotidien", "patrimoine", "situation", "documents"]) {
      const tint = both(`fam-${fam}`)[i];
      for (const money of ["pos-fill", "neg-fill"]) expect(colorGap(tint, t[money]), `${fam} et ${money}`).toBeGreaterThanOrEqual(15);
    }
  });
});

/*
 * Les thèmes de l'année (`:root[data-season="…"]`) changent le papier, la couleur de l'appli, son fond pâle et le
 * dégradé de ses boutons : chacun passe, en clair et en sombre, les mesures de la couleur d'origine. En sombre, ce
 * que le bloc sombre d'un thème ne redit pas lui vient de son bloc clair, qui passe devant le sombre d'origine.
 */
describe("les thèmes de l'année", () => {
  /** Couleurs d'un bloc de la feuille de style, la seconde teinte du dégradé des boutons comprise (`--theme-btn2`). */
  const vars = (opening: string): Record<string, string> => {
    const start = css.indexOf(opening);
    if (start < 0) throw new Error(`bloc introuvable : ${opening}`);
    return Object.fromEntries([...css.slice(start, css.indexOf("}", start)).matchAll(/--(?:color-)?([a-z0-9-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map((m) => [m[1], m[2]]));
  };
  const themes = Object.keys(SEASONS).flatMap((id) => {
    const light = vars(`:root[data-season="${id}"] {`);
    return [
      { id, mode: "clair", i: 0, t: { ...MODES[0].t, ...light } },
      { id, mode: "sombre", i: 1, t: { ...MODES[1].t, ...light, ...vars(`:root[data-theme="dark"][data-season="${id}"] {`) } },
    ];
  });
  /** Ce qui s'écrit sur le dégradé d'un bouton : du blanc en clair, l'encre que le sombre d'un thème y pose. */
  const onButton = ["#ffffff", css.match(/:root\[data-theme="dark"\]\[data-season\] :is\(button, a\)\.bg-accent\.text-white \{\s*color:\s*(#[0-9a-f]{6})/i)?.[1] ?? ""];

  it("chacun a sa palette, en clair et en sombre", () => {
    expect(themes.length).toBe(2 * Object.keys(SEASONS).length);
    for (const { id, mode, t } of themes) for (const name of ["bg", "card", "accent", "accent-soft", "theme-btn2"]) expect(t[name], `${id}, ${mode} : ${name}`).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("le texte se lit sur son papier et sur sa carte", () => {
    for (const { id, mode, t } of themes)
      for (const tone of ["ink", "muted", "pos", "neg", "warn"]) for (const ground of ["bg", "card"]) expect(contrast(t[tone], t[ground]), `${id}, ${mode} : ${tone} sur ${ground}`).toBeGreaterThanOrEqual(4.5);
  });

  it("sa couleur se lit en lien et en pastille pâle : un filtre choisi, sur ordinateur", () => {
    for (const { id, mode, t } of themes) for (const ground of ["card", "bg", "accent-soft"]) expect(contrast(t.accent, t[ground]), `${id}, ${mode} : accent sur ${ground}`).toBeGreaterThanOrEqual(4.5);
  });

  it("le texte d'un bouton se lit d'un bout à l'autre de son dégradé", () => {
    expect(onButton[1]).toMatch(/^#[0-9a-f]{6}$/i);
    for (const { id, mode, i, t } of themes) for (const end of ["accent", "theme-btn2"]) expect(contrast(onButton[i], t[end]), `${id}, ${mode} : texte d'un bouton sur ${end}`).toBeGreaterThanOrEqual(4.5);
  });
});

/*
 * Le style « Néon » (src/styles/neon.css) a sa propre palette : elle passe les mêmes mesures que celle d'origine.
 */
describe("la palette du style « Néon »", () => {
  const neon = readFileSync(new URL("../styles/neon.css", import.meta.url), "utf8");
  const start = neon.indexOf(':root[data-style="neon"] {');
  const block = neon.slice(start, neon.indexOf("}", start));
  const t = Object.fromEntries([...block.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map((m) => [m[1].replace(/^color-/, ""), m[2]])) as Record<string, string>;
  /** Le texte posé sur un aplat lumineux (`.bg-accent.text-white` dans neon.css). */
  const onGlow = /\.bg-accent\.text-white \{[^}]*?color:\s*(#[0-9a-f]{6})/i.exec(neon)?.[1] ?? "";

  it("lit toutes ses couleurs dans sa feuille de style", () => {
    for (const name of ["bg", "card", "ink", "muted", "accent", "accent-soft", "pos", "pos-soft", "pos-ink", "pos-fill", "neg", "neg-soft", "neg-ink", "neg-fill", "warn", "neon-2"]) expect(t[name], name).toMatch(/^#[0-9a-f]{6}$/i);
    expect(onGlow).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("le texte se lit sur le fond et sur une carte", () => {
    for (const tone of ["ink", "muted", "accent", "pos", "neg", "warn"]) for (const ground of ["bg", "card"]) expect(contrast(t[tone], t[ground]), `${tone} sur ${ground}`).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.accent, t["accent-soft"]), "accent sur son fond pâle").toBeGreaterThanOrEqual(4.5);
    for (const tone of ["pos", "neg"]) {
      expect(contrast(t[tone], t[`${tone}-soft`]), `${tone} sur son fond pâle`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t[`${tone}-ink`], t[`${tone}-soft`]), `${tone}-ink sur son fond`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("le texte d'un bouton se lit d'un bout à l'autre de son aplat lumineux", () => {
    for (const end of ["accent", "neon-2"]) expect(contrast(onGlow, t[end]), `sur ${end}`).toBeGreaterThanOrEqual(4.5);
  });

  it("le vert et le rouge se voient en aplat et restent distincts, pour un daltonien aussi", () => {
    for (const tone of ["pos-fill", "neg-fill"]) for (const ground of ["bg", "card"]) expect(contrast(t[tone], t[ground]), `${tone} sur ${ground}`).toBeGreaterThanOrEqual(3);
    expect(colorGap(t["pos-fill"], t["neg-fill"])).toBeGreaterThanOrEqual(15);
    expect(colorBlindGap(t["pos-fill"], t["neg-fill"])).toBeGreaterThanOrEqual(8);
  });

  it("le cyan ne se confond pas avec le vert de l'argent", () => {
    expect(colorGap(t.accent, t.pos)).toBeGreaterThanOrEqual(12);
    expect(colorGap(t.accent, t["pos-fill"])).toBeGreaterThanOrEqual(15);
  });
});

/*
 * Le style « Carnet » (src/styles/carnet.css) : un papier crème et, en sombre, un fond brun presque noir. Ses deux
 * palettes passent les mêmes mesures que celle d'origine ; les teintes des familles, qu'il ne change pas, se voient
 * encore sur ses fonds.
 */
describe.each([
  { name: "clair", base: ':root[data-style="carnet"] {', accent: ':root[data-style="carnet"]:not([data-accent]) {', i: 0 },
  { name: "sombre", base: ':root[data-style="carnet"][data-theme="dark"] {', accent: ':root[data-style="carnet"][data-theme="dark"]:not([data-accent]) {', i: 1 },
])("la palette du style « Carnet », en $name", ({ base, accent, i }) => {
  const carnet = readFileSync(new URL("../styles/carnet.css", import.meta.url), "utf8");
  const read = (opening: string): Record<string, string> => {
    const start = carnet.indexOf(opening);
    if (start < 0) throw new Error(`bloc introuvable : ${opening}`);
    return Object.fromEntries([...carnet.slice(start, carnet.indexOf("}", start)).matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map((m) => [m[1].replace(/^color-/, ""), m[2]]));
  };
  const t = { ...read(base), ...read(accent) };
  /** Les fonds sur lesquels on lit : la page, ce qui est posé dessus, ce qui est creusé dans une section. */
  const GROUNDS = ["bg", "card", "carnet-inset"];

  it("lit toutes ses couleurs dans sa feuille de style", () => {
    for (const name of ["bg", "card", "ink", "muted", "line", "accent", "accent-soft", "pos", "pos-soft", "pos-ink", "pos-fill", "neg", "neg-soft", "neg-ink", "neg-fill", "warn", "carnet-page", "carnet-lift", "carnet-inset"]) expect(t[name], name).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("ses trois tons de papier sont ceux de la page, de ce qui est posé dessus et de ce qui y est creusé", () => {
    expect(t["carnet-page"]).toBe(t.bg);
    expect(t["carnet-lift"]).toBe(t.card);
    expect(t["carnet-inset"]).not.toBe(t.bg);
  });

  it("le texte se lit sur ses trois tons de papier", () => {
    for (const tone of ["ink", "muted", "accent", "pos", "neg", "warn"]) for (const ground of GROUNDS) expect(contrast(t[tone], t[ground]), `${tone} sur ${ground}`).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.accent, t["accent-soft"]), "accent sur son fond pâle").toBeGreaterThanOrEqual(4.5);
    expect(contrast(ON_FILL[i], t.accent), "texte d'un bouton").toBeGreaterThanOrEqual(4.5);
    for (const tone of ["pos", "neg"]) {
      expect(contrast(t[tone], t[`${tone}-soft`]), `${tone} sur son fond pâle`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t[`${tone}-ink`], t[`${tone}-soft`]), `${tone}-ink sur son fond`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("le vert et le rouge se voient en aplat et restent distincts, pour un daltonien aussi", () => {
    for (const tone of ["pos-fill", "neg-fill"]) for (const ground of GROUNDS) expect(contrast(t[tone], t[ground]), `${tone} sur ${ground}`).toBeGreaterThanOrEqual(3);
    expect(colorGap(t["pos-fill"], t["neg-fill"])).toBeGreaterThanOrEqual(15);
    expect(colorBlindGap(t["pos-fill"], t["neg-fill"])).toBeGreaterThanOrEqual(8);
  });

  it("le bleu d'encre ne se confond pas avec le vert de l'argent", () => {
    expect(colorGap(t.accent, t.pos)).toBeGreaterThanOrEqual(12);
    expect(colorGap(t.accent, t["pos-fill"])).toBeGreaterThanOrEqual(15);
  });

  it("les teintes des familles se voient sur le papier du style, à distance du vert et du rouge", () => {
    for (const fam of ["quotidien", "patrimoine", "situation", "documents"]) {
      const tint = both(`fam-${fam}`)[i];
      for (const ground of ["bg", "card"]) expect(contrast(tint, t[ground]), `${fam} sur ${ground}`).toBeGreaterThanOrEqual(3);
      for (const money of ["pos-fill", "neg-fill"]) expect(colorGap(tint, t[money]), `${fam} et ${money}`).toBeGreaterThanOrEqual(15);
    }
  });
});
