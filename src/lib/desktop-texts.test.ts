import { readdirSync, readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { de } from "../i18n/de.ts";
import { en } from "../i18n/en.ts";
import { es } from "../i18n/es.ts";
import { it as italian } from "../i18n/it.ts";
import { DEFAULT_LANG, LANG_IDS, registerDict } from "./i18n.ts";
import { NAV } from "../client/nav.ts";
import { SHELL_SCREENS, SHELL_TEXTS, shellScreensFile, shellTexts, shellTextsFile } from "./desktop-texts.ts";

const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");

beforeAll(() => {
  registerDict("en", en);
  registerDict("de", de);
  registerDict("it", italian);
  registerDict("es", es);
});

describe("mots de la coque de l'appli de bureau", () => {
  it("le fichier embarqué par la coque est à jour (pnpm exec tsx scripts/bureau-textes.ts)", () => {
    expect(read("bureau/src-tauri/textes.json")).toBe(shellTextsFile());
  });

  it("le menu « Aller » porte les écrans du menu de l'appli, dans son ordre et par familles", () => {
    expect(read("bureau/src-tauri/ecrans.json")).toBe(shellScreensFile());
    expect(SHELL_SCREENS.map((s) => [s.group, s.to])).toEqual(NAV.flatMap((g) => g.items.map((i) => [g.id, i.to])));
    // Un raccourci ne sert qu'un écran, et un écran que le foyer peut retirer n'en porte pas : il se retrouverait grisé.
    const keys = SHELL_SCREENS.flatMap((s) => (s.key ? [s.key] : []));
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.every((k) => /^[1-9]$/.test(k))).toBe(true);
    const screens = JSON.parse(shellScreensFile()) as { touche: string | null; module: string | null }[];
    expect(screens.filter((s) => s.touche && s.module)).toEqual([]);
  });

  it("chaque texte est traduit dans chaque langue, sans marque d'homonyme", () => {
    for (const lang of LANG_IDS) {
      const texts = shellTexts(lang);
      for (const [id, text] of Object.entries(texts)) {
        expect(text, `${lang} ${id}`).not.toContain("##");
        if (lang !== "fr" && id !== "zoomReset") expect(text.length, `${lang} ${id}`).toBeGreaterThan(0);
      }
    }
    // Une langue étrangère ne rend pas le français : la traduction existe.
    expect(shellTexts("en").quit).not.toBe(shellTexts("fr").quit);
  });

  it("l'appli pour Mac déclare à macOS les langues de Pécule, le français d'abord", () => {
    // Ce que macOS ajoute de lui-même aux menus et aux fenêtres de l'appli s'écrit dans une langue qu'elle déclare.
    const plist = read("bureau/src-tauri/Info.plist");
    const declared = /<key>CFBundleLocalizations<\/key>\s*<array>([\s\S]*?)<\/array>/.exec(plist)?.[1] ?? "";
    expect([...declared.matchAll(/<string>(\w+)<\/string>/g)].map((m) => m[1])).toEqual([DEFAULT_LANG, ...LANG_IDS.filter((l) => l !== DEFAULT_LANG)]);
    expect(/<key>CFBundleDevelopmentRegion<\/key>\s*<string>(\w+)<\/string>/.exec(plist)?.[1]).toBe(DEFAULT_LANG);
  });

  it("la coque ne lit que des textes qui existent", () => {
    for (const file of readdirSync(new URL("../../bureau/src-tauri/src", import.meta.url)).filter((f) => f.endsWith(".rs"))) {
      const shell = read(`bureau/src-tauri/src/${file}`);
      for (const id of [...shell.matchAll(/\b(?:texte|Raison::Nous)\("(\w+)"\)/g)].map((m) => m[1])) expect(Object.keys(SHELL_TEXTS), `${file} ${id}`).toContain(id);
    }
  });
});
