import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COLUMN_RANKS, STACKED, cycleSort, flipSort, nextTableFit, pickSort, widerFit, type ColumnRank, type TableFit } from "./table-fit.ts";

/**
 * Un tableau fictif : la largeur qu'il demande à chaque palier, et celle de sa carte. Rejoue ce que fait l'écran —
 * mesurer, changer de palier, mesurer encore — jusqu'à ce que plus rien ne bouge, et rend avec le palier les
 * largeurs relevées en chemin. En fiches, rien ne déborde.
 */
function settle(need: [number, number, number, number], room: number, ranks: readonly ColumnRank[] = COLUMN_RANKS, from: TableFit = 0, needs: (number | undefined)[] = []) {
  let fit = from;
  let steps = 0;
  for (;;) {
    const width = fit < STACKED ? need[fit as 0 | 1 | 2 | 3] : 0;
    const spills = width > room;
    if (spills) needs[fit] = width;
    const next = nextTableFit(fit, spills, ranks);
    if (next === fit) return { fit, steps, needs };
    fit = next;
    if (++steps > 10) throw new Error("le tableau oscille");
  }
}

/** La carte change de largeur : le palier où revenir d'après ce qui a été relevé, puis la mesure reprend de là. */
function resize(need: [number, number, number, number], room: number, from: { fit: TableFit; needs: (number | undefined)[] }, ranks: readonly ColumnRank[] = COLUMN_RANKS) {
  return settle(need, room, ranks, widerFit(from.fit, room, from.needs), from.needs);
}

describe("la place d'un tableau d'ordinateur", () => {
  // Les actifs du patrimoine : 907 points avec toutes ses colonnes, 821 sans celles du rang « 2xl », 735 sans « xl »,
  // 554 avec ses quatre colonnes essentielles.
  const assets: [number, number, number, number] = [907, 821, 735, 554];

  it("ne touche à rien tant que le tableau tient dans sa carte", () => {
    expect(settle(assets, 907)).toMatchObject({ fit: 0, steps: 0 });
    expect(settle(assets, 1200)).toMatchObject({ fit: 0, steps: 0 });
  });

  it("masque les colonnes secondaires, de la moins utile à la plus utile", () => {
    expect(settle(assets, 900).fit).toBe(1);
    expect(settle(assets, 800).fit).toBe(2);
    expect(settle(assets, 578).fit).toBe(3);
  });

  it("passe en fiches quand les colonnes essentielles ne tiennent pas non plus", () => {
    expect(settle(assets, 498).fit).toBe(STACKED);
    expect(settle(assets, 232).fit).toBe(STACKED);
  });

  it("saute un palier qui ne masquerait rien", () => {
    // Un tableau sans colonne masquable : en fiches du premier coup.
    expect(settle([634, 634, 634, 634], 498, [])).toMatchObject({ fit: STACKED, steps: 1 });
    // Des colonnes « lg » seulement : droit aux colonnes essentielles.
    expect(settle([747, 747, 747, 548], 578, ["lg"])).toMatchObject({ fit: 3, steps: 1 });
    expect(nextTableFit(0, true, ["xl"])).toBe(2);
    expect(nextTableFit(2, true, ["xl"])).toBe(STACKED);
  });

  it("reste où il est quand il tient : rien n'oscille", () => {
    expect(settle(assets, 1200, COLUMN_RANKS, 3)).toMatchObject({ fit: 3, steps: 0 });
    expect(settle(assets, 1200, COLUMN_RANKS, STACKED)).toMatchObject({ fit: STACKED, steps: 0 });
    expect(nextTableFit(STACKED, true, COLUMN_RANKS)).toBe(STACKED);
  });

  it("revient au palier le plus large qui tient quand la carte s'élargit", () => {
    const narrow = settle(assets, 498);
    expect(narrow.fit).toBe(STACKED);
    expect(resize(assets, 560, narrow).fit).toBe(3);
    expect(resize(assets, 800, narrow).fit).toBe(2);
    expect(resize(assets, 1200, narrow).fit).toBe(0);
  });

  it("ne reprend pas la mesure tant que la carte n'a pas la largeur relevée", () => {
    const narrow = settle(assets, 498);
    expect(widerFit(narrow.fit, 520, narrow.needs)).toBe(STACKED);
    expect(widerFit(narrow.fit, 553, narrow.needs)).toBe(STACKED);
    expect(widerFit(narrow.fit, 554, narrow.needs)).toBe(3);
    // Un palier jamais mesuré n'est pas proposé.
    expect(widerFit(3, 2000, [])).toBe(3);
  });

  it("redescend si le tableau a grossi depuis la mesure", () => {
    // Revenu au tableau entier sur la foi d'une ancienne mesure, il déborde : la mesure reprend de là.
    const stale = { fit: STACKED as TableFit, needs: [600, 580, 560, 500] };
    expect(resize(assets, 700, stale).fit).toBe(STACKED - 1);
  });
});

describe("ce que la feuille de style et les écrans doivent garder", () => {
  const css = readFileSync("src/styles/index.css", "utf8");
  const screens = (readdirSync("src/client", { recursive: true }) as string[]).filter((f) => f.endsWith(".tsx")).map((f) => `src/client/${f.replaceAll("\\", "/")}`);

  it("chaque rang de colonne a sa classe, que son palier masque", () => {
    const table = readFileSync("src/client/components/DataTable.tsx", "utf8");
    for (const rank of COLUMN_RANKS) {
      expect(table).toContain(`"col-${rank}"`);
      expect(css).toMatch(new RegExp(`\\.col-${rank}\\s*\\{\\s*display:\\s*table-cell;`));
    }
    // Un palier masque son rang et ceux d'avant : « 2xl », puis « xl », puis « lg ».
    expect(css).toContain('.data-table[data-fit="1"] .col-2xl,');
    expect(css).toContain('.data-table[data-fit="2"] :is(.col-2xl, .col-xl),');
    expect(css).toContain('.data-table[data-fit="3"] :is(.col-2xl, .col-xl, .col-lg) {');
    expect(css).toContain(`.data-table[data-fit="${STACKED}"] > table,`);
  });

  it("aucune cellule ne se masque d'après la seule fenêtre : elle resterait quand sa colonne cède", () => {
    // Une cellule de pied sous une colonne masquable porte la classe de son rang (`col-lg`…), pas `hidden lg:table-cell`.
    const found = screens.flatMap((f) => [...readFileSync(f, "utf8").matchAll(/hidden (?:\w+:)?table-cell|\b(?:sm|md|lg|xl|2xl):table-cell/g)].map((m) => `${f} : ${m[0]}`));
    expect(found).toEqual([]);
  });

  it("en fiches, le tri se choisit au-dessus : une colonne s'y nomme par son en-tête, qui est un texte", () => {
    const table = readFileSync("src/client/components/DataTable.tsx", "utf8");
    expect(table).toContain("stacked && choices.length > 0");
    expect(table).toContain("pickSort(s, e.target.value)");
    expect(table).toContain("setSort(flipSort)");
    // Un en-tête écrit en balises ne pourrait pas être proposé dans la liste : la colonne ne se trierait plus en fiches.
    const found = screens.flatMap((f) => [...readFileSync(f, "utf8").matchAll(/\bheader:\s*[<(]/g)].map((m) => `${f} : ${m[0]}`));
    expect(found).toEqual([]);
  });

  it("les onglets d'un écran passent à la ligne sur ordinateur, et défilent sur téléphone", () => {
    const ui = readFileSync("src/client/components/ui.tsx", "utf8");
    const tabs = /className="([^"]*)" role="tablist"/.exec(ui)?.[1].split(" ") ?? [];
    expect(tabs).toEqual(expect.arrayContaining(["overflow-x-auto", "md:flex-wrap", "md:overflow-visible", "pointer-fine:flex-wrap", "pointer-fine:overflow-visible"]));
  });

  it("le tableau porte sa règle de mesure, et sa carte peut rétrécir", () => {
    const table = readFileSync("src/client/components/DataTable.tsx", "utf8");
    expect(table).toContain('className="card data-table min-w-0 overflow-clip"');
    expect(table).toContain("<div ref={rule} aria-hidden");
  });
});

describe("le tri d'un tableau", () => {
  it("un clic sur un en-tête : du plus grand au plus petit, l'inverse, puis l'ordre de l'écran", () => {
    const one = cycleSort(null, "valeur");
    expect(one).toEqual({ key: "valeur", dir: "desc" });
    const two = cycleSort(one, "valeur");
    expect(two).toEqual({ key: "valeur", dir: "asc" });
    expect(cycleSort(two, "valeur")).toBeNull();
    // Une autre colonne repart du plus grand.
    expect(cycleSort(two, "part")).toEqual({ key: "part", dir: "desc" });
  });

  it("en fiches, la liste choisit la colonne : du plus grand au plus petit, comme un premier clic", () => {
    expect(pickSort(null, "valeur")).toEqual({ key: "valeur", dir: "desc" });
    expect(pickSort({ key: "part", dir: "asc" }, "valeur")).toEqual({ key: "valeur", dir: "desc" });
    // La colonne déjà retenue garde son sens ; « Sans tri » rend l'ordre de l'écran.
    expect(pickSort({ key: "valeur", dir: "asc" }, "valeur")).toEqual({ key: "valeur", dir: "asc" });
    expect(pickSort({ key: "valeur", dir: "asc" }, "")).toBeNull();
  });

  it("le bouton inverse le sens ; rien à inverser dans l'ordre de l'écran", () => {
    expect(flipSort({ key: "valeur", dir: "desc" })).toEqual({ key: "valeur", dir: "asc" });
    expect(flipSort({ key: "valeur", dir: "asc" })).toEqual({ key: "valeur", dir: "desc" });
    expect(flipSort(null)).toBeNull();
  });

  it("le tableau propose ce tri au-dessus de ses fiches, où il n'y a plus d'en-tête à cliquer", () => {
    const table = readFileSync("src/client/components/DataTable.tsx", "utf8");
    expect(table).toContain("stacked && choices.length > 0 && rows.length > 1");
    expect(table).toContain("setSort((s) => pickSort(s, e.target.value))");
    expect(table).toContain("onClick={() => setSort(flipSort)}");
  });
});
