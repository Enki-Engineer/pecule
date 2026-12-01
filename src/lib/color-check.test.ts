import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { colorBlindGap, colorGap, contrast } from "./color-check.ts";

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
