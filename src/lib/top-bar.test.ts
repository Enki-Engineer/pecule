import { describe, expect, it } from "vitest";
import { BAR_SHEDS, barShed } from "./top-bar.ts";

describe("barre du haut qui se déleste", () => {
  it("ne retire rien tant qu'elle a la place", () => {
    expect([...barShed(0)]).toEqual([]);
    expect([...barShed(-1)]).toEqual([]);
  });

  it("retire d'abord des mots, puis ce que la grille remplace, puis les boutons", () => {
    expect([...barShed(1)]).toEqual(["labels"]);
    expect([...barShed(2)]).toEqual(["labels", "demo"]);
    expect([...barShed(4)]).toEqual(["labels", "demo", "unit", "icon"]);
    expect(barShed(4).has("help")).toBe(false);
    expect(barShed(5).has("help")).toBe(true);
  });

  it("garde la recherche jusqu'au dernier pas, et ne va pas plus loin", () => {
    expect(barShed(BAR_SHEDS.length - 1).has("search")).toBe(false);
    expect(barShed(BAR_SHEDS.length).has("search")).toBe(true);
    expect(barShed(BAR_SHEDS.length + 3).size).toBe(BAR_SHEDS.length);
  });
});
