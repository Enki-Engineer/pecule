import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { asStyle, darkFor, DEFAULT_STYLE, styleHasSeasons, styleOf, STYLES } from "./styles.ts";
import { seasonAt } from "./seasons.ts";

describe("styles de l'appli", () => {
  it("garde le style d'origine pour qui n'a rien choisi, ou pour une valeur inconnue", () => {
    expect(DEFAULT_STYLE).toBe("papier");
    for (const v of [null, undefined, "", "inconnu", "Neon"]) expect(asStyle(v)).toBe("papier");
    expect(asStyle("neon")).toBe("neon");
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

  it("chaque style a un nom et une phrase qui le dit", () => {
    for (const s of STYLES) {
      expect(s.label.length).toBeGreaterThan(2);
      expect(s.hint.length).toBeGreaterThan(10);
    }
    expect(new Set(STYLES.map((s) => s.id)).size).toBe(STYLES.length);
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
    for (const stored of [null, "", "papier", "neon", "inconnu"]) {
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
