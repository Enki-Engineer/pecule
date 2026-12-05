import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { RELOAD_EVERY_MS, anotherVersion, canReload, entryOf } from "./reload.ts";

describe("canReload", () => {
  it("recharge une première fois, en ligne", () => {
    expect(canReload(null, 1_000_000, true)).toBe(true);
  });
  it("ne recharge pas hors ligne : la page de secours n'apporterait pas le morceau manquant", () => {
    expect(canReload(null, 1_000_000, false)).toBe(false);
  });
  it("ne recharge pas en boucle quand le rechargement n'a rien arrangé", () => {
    expect(canReload(1_000_000, 1_000_000 + RELOAD_EVERY_MS - 1, true)).toBe(false);
    expect(canReload(1_000_000, 1_000_000 + RELOAD_EVERY_MS, true)).toBe(true);
  });
});

describe("anotherVersion", () => {
  const page = (entry: string) => `<!doctype html><html><head><script src="/theme-init.js"></script><script type="module" crossorigin src="${entry}"></script><link rel="modulepreload" crossorigin href="/assets/app-AAAA1111.js"></head><body><div id="root"></div></body></html>`;

  it("lit le script d'entrée d'une page de Pécule, quel que soit l'ordre de ses attributs", () => {
    expect(entryOf(page("/assets/index-AAAA1111.js"))).toBe("/assets/index-AAAA1111.js");
    expect(entryOf('<script src="/src/client/main.tsx" type="module"></script>')).toBe("/src/client/main.tsx");
    // Ni un script ordinaire, ni un script écrit dans la page.
    expect(entryOf('<script src="/theme-init.js"></script><script type="module">import "./a.js";</script>')).toBeNull();
    expect(entryOf("")).toBeNull();
  });

  it("ne voit une autre version que si la page servie nomme un autre script d'entrée", () => {
    expect(anotherVersion(page("/assets/index-BBBB2222.js"), "/assets/index-AAAA1111.js")).toBe(true);
    expect(anotherVersion(page("/assets/index-AAAA1111.js"), "/assets/index-AAAA1111.js")).toBe(false);
  });

  it("ne dit rien d'une réponse qui n'est pas une page de Pécule, ni d'une page ouverte sans script d'entrée", () => {
    expect(anotherVersion("<html><body>502 Bad Gateway</body></html>", "/assets/index-AAAA1111.js")).toBe(false);
    expect(anotherVersion("", "/assets/index-AAAA1111.js")).toBe(false);
    expect(anotherVersion(page("/assets/index-BBBB2222.js"), null)).toBe(false);
  });

  it("ne recharge la page pour un morceau de code manquant qu'après avoir lu que le serveur sert une autre version", () => {
    const source = readFileSync(new URL("../client/reload.ts", import.meta.url), "utf8");
    // Sa définition n'est pas un appel : il n'est appelé qu'une fois, derrière la question posée au serveur.
    expect([...source.matchAll(/(?<!function )reloadForNewVersion\(\)/g)]).toHaveLength(1);
    expect(source).toMatch(/\(await anotherVersionServed\(\)\.catch\(\(\) => false\)\) && reloadForNewVersion\(\)/);
  });
});
