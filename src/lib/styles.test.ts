import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import vm from "node:vm";
import { asStyle, darkFor, DEFAULT_STYLE, styleHasSeasons, styleOf, STYLES } from "./styles.ts";
import { seasonAt } from "./seasons.ts";

describe("styles de l'appli", () => {
  it("garde le style d'origine pour qui n'a rien choisi, ou pour une valeur inconnue", () => {
    expect(DEFAULT_STYLE).toBe("papier");
    for (const v of [null, undefined, "", "inconnu", "Neon"]) expect(asStyle(v)).toBe("papier");
    expect(asStyle("neon")).toBe("neon");
    expect(asStyle("carnet")).toBe("carnet");
  });

  it("le style d'origine ne change rien : menu en colonne, clair ou sombre au choix, thèmes de l'année", () => {
    const papier = styleOf("papier");
    expect(papier.nav).toBe("colonne");
    expect(papier.scheme).toBeNull();
    expect(styleHasSeasons("papier")).toBe(true);
    expect(darkFor("papier", "clair", true)).toBe(false);
    expect(darkFor("papier", "sombre", false)).toBe(true);
    expect(darkFor("papier", "auto", true)).toBe(true);
    expect(darkFor("papier", "auto", false)).toBe(false);
  });

  it("« Néon » met le menu en dock, impose le sombre et laisse les thèmes de l'année de côté", () => {
    expect(styleOf("neon").nav).toBe("dock");
    for (const pref of ["auto", "clair", "sombre"] as const) for (const device of [true, false]) expect(darkFor("neon", pref, device)).toBe(true);
    expect(styleHasSeasons("neon")).toBe(false);
  });

  it("« Carnet » met le menu en en-tête de rubriques, laisse choisir le clair ou le sombre, sans thème de l'année", () => {
    expect(styleOf("carnet").nav).toBe("entete");
    expect(styleOf("carnet").scheme).toBeNull();
    expect(darkFor("carnet", "clair", true)).toBe(false);
    expect(darkFor("carnet", "sombre", false)).toBe(true);
    expect(darkFor("carnet", "auto", true)).toBe(true);
    expect(styleHasSeasons("carnet")).toBe(false);
  });

  it("chaque style a un nom et une phrase qui le dit", () => {
    for (const s of STYLES) {
      expect(s.label.length).toBeGreaterThan(2);
      expect(s.hint.length).toBeGreaterThan(10);
    }
    expect(new Set(STYLES.map((s) => s.id)).size).toBe(STYLES.length);
  });
});

describe("ce qui se colle sous la barre du haut", () => {
  // La hauteur de ce qui est collé en haut de la fenêtre dépend de la forme du menu (`--shell-top`, styles/index.css) :
  // un écran qui écrit 52 px sur place glisserait sous l'en-tête de rubriques.
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${dir}/${e.name}`) : e.name.endsWith(".tsx") ? [`${dir}/${e.name}`] : []));
  it("se place par rapport à --shell-top, jamais par la hauteur de la barre écrite sur place", () => {
    const found = files("src/client").flatMap((f) => [...readFileSync(f, "utf8").matchAll(/top-\[(?:calc\()?(?:52|58|60|68)px[^"\s]*/g)].map((m) => `${f} : ${m[0]}`));
    expect(found).toEqual([]);
  });

  it("la feuille de style donne cette hauteur, et l'en-tête de rubriques l'allonge de ses deux lignes", () => {
    const css = readFileSync("src/styles/index.css", "utf8");
    expect(css).toMatch(/--shell-top:\s*52px;/);
    expect(css).toMatch(/\[data-menu="entete"\]\s*\{\s*--shell-top:\s*calc\(52px \+ var\(--mast-nav\)\);/);
    expect(readFileSync("src/client/components/Layout.tsx", "utf8")).toContain("data-menu={shape}");
  });
});

describe("public/theme-init.js et le style", () => {
  const code = readFileSync("public/theme-init.js", "utf8");
  // Un jour de fête : le thème de l'année s'appliquerait, s'il est activé et que le style le permet.
  const day = new Date(2026, 11, 20, 12);
  class FakeDate extends Date {
    constructor(...a: unknown[]) {
      if (a.length) super(...(a as [number]));
      else super(day.getTime());
    }
  }
  const run = (stored: Record<string, string | null>, deviceDark: boolean) => {
    const root = { dataset: {} as Record<string, string> };
    vm.runInNewContext(code, {
      document: { documentElement: root, querySelector: () => null },
      localStorage: { getItem: (k: string) => stored[k] ?? null },
      window: { matchMedia: () => ({ matches: deviceDark }) },
      // Le script finit par recopier l'icône dans un témoin : sans adresse, il s'arrêterait là et retomberait sur le clair.
      location: { protocol: "https:" },
      Date: FakeDate,
    });
    return root.dataset;
  };

  it("pose le style, le clair ou le sombre et le thème de l'année comme les règles de src/lib/styles.ts", () => {
    for (const stored of [null, "", "papier", "neon", "carnet", "inconnu"]) {
      const style = asStyle(stored);
      for (const pref of ["auto", "clair", "sombre"] as const) {
        for (const deviceDark of [true, false]) {
          const set = run({ "pecule.style": stored, "pecule.theme": pref, "pecule.seasons": "tout" }, deviceDark);
          const label = `${stored} ${pref} ${deviceDark}`;
          expect(set.style ?? null, label).toBe(style === DEFAULT_STYLE ? null : style);
          expect(set.theme, label).toBe(darkFor(style, pref, deviceDark) ? "dark" : "light");
          expect(set.season ?? null, label).toBe(styleHasSeasons(style) ? seasonAt(day, "tout") : null);
        }
      }
    }
  });

  it("connaît tous les styles autres que celui d'origine", () => {
    for (const s of STYLES) if (s.id !== DEFAULT_STYLE) expect(code, s.id).toContain(`${s.id}: {`);
  });
});
