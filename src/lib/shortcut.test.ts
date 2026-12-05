import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { appleKeys, keysFor, splitShortcut } from "./shortcut.ts";

const fr = { ctrl: "Ctrl", shift: "Maj", alt: "Alt" };
const de = { ctrl: "Strg", shift: "Umschalt", alt: "Alt" };

describe("raccourcis du clavier", () => {
  it("reconnaît un clavier d'Apple à ce que le navigateur annonce", () => {
    for (const apple of [
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 27_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.1 Mobile/15E148 Safari/604.1",
      "Mozilla/5.0 (iPad; CPU OS 27_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) PeculeBureau/1.102.2",
    ])
      expect(appleKeys(apple), apple).toBe(true);
    for (const other of [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 Edg/141.0.0.0",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 Edg/141.0.0.0 PeculeBureau/1.102.2",
      "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0",
      "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36",
      "",
    ])
      expect(appleKeys(other), other).toBe(false);
  });

  it("garde les signes du Mac sur un clavier d'Apple", () => {
    for (const keys of ["⌘K", "⌘⇧J", "⌘\\", "⌘ ⇧ J", "⌥ ← / ⌥ →"]) expect(keysFor(keys, true, fr)).toBe(keys);
  });

  it("dit ailleurs la même combinaison par le nom de ses touches", () => {
    expect(keysFor("⌘K", false, fr)).toBe("Ctrl+K");
    expect(keysFor("⌘J", false, de)).toBe("Strg+J");
    expect(keysFor("⌘⇧J", false, fr)).toBe("Ctrl+Maj+J");
    expect(keysFor("⌘⇧J", false, de)).toBe("Strg+Umschalt+J");
    expect(keysFor("⌘\\", false, fr)).toBe("Ctrl+\\");
    // Des touches écrites à part le restent : c'est ainsi que la liste des raccourcis les pose.
    expect(keysFor("⌘ K", false, fr)).toBe("Ctrl K");
    expect(keysFor("⌘ ⇧ J", false, fr)).toBe("Ctrl Maj J");
    expect(keysFor("⌥ ← / ⌥ →", false, fr)).toBe("Alt ← / Alt →");
    // Ce qui n'est pas un signe du Mac ne change pas.
    for (const same of ["m", "?", "Échap", "↑ ↓ ou j k"]) expect(keysFor(same, false, fr)).toBe(same);
  });

  it("sépare un texte du raccourci qui le termine, quel que soit le clavier", () => {
    expect(splitShortcut("Rechercher (⌘K)")).toEqual({ label: "Rechercher", keys: "⌘K" });
    expect(splitShortcut("Rechercher (Ctrl+K)")).toEqual({ label: "Rechercher", keys: "Ctrl+K" });
    expect(splitShortcut("Vollbild (Strg+Umschalt+J)")).toEqual({ label: "Vollbild", keys: "Strg+Umschalt+J" });
    expect(splitShortcut("Replier le menu (Ctrl+\\)")).toEqual({ label: "Replier le menu", keys: "Ctrl+\\" });
    expect(splitShortcut("Masquer les montants (M)")).toEqual({ label: "Masquer les montants", keys: "M" });
    expect(splitShortcut("Fermer (Échap)")).toEqual({ label: "Fermer", keys: "Échap" });
    // Une parenthèse qui explique n'est pas un raccourci.
    for (const plain of ["Cocher l'opération (Maj + clic : une plage)", "Synchroniser les banques", "Solde (compte commun)", "Depuis le début (2019)"]) expect(splitShortcut(plain), plain).toBeNull();
  });

  it("aucun texte de l'écran n'écrit un signe du Mac : un raccourci affiché passe par keys()", () => {
    const screen = path.join(import.meta.dirname, "..", "client");
    const sources = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sources(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(dir, e.name)] : []));
    const written = sources(screen).flatMap((file) => [...readFileSync(file, "utf8").matchAll(/\bt[nk]?\(\s*"([^"]*[⌘⌥⇧⌃][^"]*)"/gu)].map((found) => `${path.basename(file)} : ${found[1]}`));
    // Seule exception : le menu de l'appli pour Mac, dit à la fenêtre d'un Mac (l'autre texte est celui de Windows).
    expect(written).toEqual(["Settings.tsx : Tout Pécule en plus petit ou en plus grand, sur cet ordinateur. Aussi par le menu Présentation de l'appli (⌘+ et ⌘−)."]);
  });
});
