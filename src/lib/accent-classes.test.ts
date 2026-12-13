import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { accentClash } from "./accent-classes.ts";

describe("accentClash", () => {
  it("refuse un aplat de couleur dont une variante change le fond et la couleur du texte", () => {
    // Le filtre choisi du Coffre, tel qu'il était écrit : sur ordinateur, le dégradé d'un thème restait sous `text-accent`.
    expect(accentClash("bg-accent font-medium text-white md:border-accent md:bg-accent-soft md:text-accent")).toEqual(["md:bg-accent-soft", "md:text-accent"]);
    expect(accentClash("bg-accent text-white disabled:bg-line")).toEqual(["disabled:bg-line"]);
    expect(accentClash("press bg-accent text-white md:hover:bg-[color:var(--color-ink)]")).toEqual(["md:hover:bg-[color:var(--color-ink)]"]);
    expect(accentClash("bg-accent text-white page-lg:!text-ink")).toEqual(["page-lg:!text-ink"]);
  });

  it("laisse ce qui ne touche ni au fond ni à la couleur du texte", () => {
    expect(accentClash("press rounded-md bg-accent px-3 py-1.5 text-[14px] font-medium text-white md:text-[13px] disabled:opacity-50")).toEqual([]);
    expect(accentClash("bg-accent text-white md:text-sm md:text-center md:border-accent hover:brightness-95")).toEqual([]);
  });

  it("ne regarde que ce qui porte l'aplat lui-même", () => {
    expect(accentClash("bg-card text-muted md:bg-accent-soft md:text-accent")).toEqual([]);
    expect(accentClash("bg-accent-soft text-accent md:bg-card")).toEqual([]);
    expect(accentClash("md:bg-accent md:text-white")).toEqual([]);
    expect(accentClash("")).toEqual([]);
  });
});

describe("les aplats de couleur de l'écran", () => {
  const files = (readdirSync("src/client", { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f)).map((f) => `src/client/${f.replaceAll("\\", "/")}`);
  // Chaque sorte de guillemets est lue à part : une apostrophe dans un texte ne cache pas la chaîne qui la suit.
  const QUOTES = [/"((?:[^"\\\n]|\\.)*)"/g, /'((?:[^'\\\n]|\\.)*)'/g, /`((?:[^`\\]|\\.)*)`/g];
  const strings = files.flatMap((f) => {
    const source = readFileSync(f, "utf8");
    return QUOTES.flatMap((q) => [...source.matchAll(q)].map((m) => ({ where: `${f}:${source.slice(0, m.index).split("\n").length}`, text: m[1] })));
  });

  it("aucun ne change de fond ni de couleur de texte par une variante", () => {
    // Un thème de l'année peint son dégradé sur tout bouton `bg-accent`, le sombre y écrit en foncé : ce qui a deux
    // allures les écrit à part, comme `FilterChip` (components/ui.tsx).
    const found = strings.flatMap((s) => accentClash(s.text).map((c) => `${s.where} : ${c}`));
    expect(found).toEqual([]);
  });

  it("il y en a bien à lire : la règle ne passe pas faute d'avoir cherché", () => {
    expect(strings.filter((s) => s.text.split(/\s+/).includes("bg-accent")).length).toBeGreaterThan(100);
  });
});
