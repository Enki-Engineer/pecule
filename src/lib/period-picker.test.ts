import { describe, expect, it } from "vitest";
import { currentOf, moveInGrid, pickerBounds, stepTarget } from "./period-picker.ts";

const NOW = "2026-12";

describe("flèches de la période", () => {
  it("recule et avance d'un mois, sans aller dans un mois à venir", () => {
    expect(stepTarget("2026-11", -1, NOW)).toBe("2026-10");
    expect(stepTarget("2026-11", 1, NOW)).toBe("2026-12");
    expect(stepTarget("2026-12", 1, NOW)).toBeNull();
    expect(stepTarget("2026-01", -1, NOW)).toBe("2025-12");
  });

  it("avance d'une année quand la période est une année entière", () => {
    expect(stepTarget("2025", -1, NOW)).toBe("2024");
    expect(stepTarget("2025", 1, NOW)).toBe("2026");
    expect(stepTarget("2026", 1, NOW)).toBeNull();
  });

  it("depuis « Toutes les dates », la flèche d'avant commence par le mois en cours", () => {
    expect(stepTarget(null, -1, NOW)).toBe("2026-12");
    expect(stepTarget(null, 1, NOW)).toBeNull();
  });

  it("la période en cours suit le pas", () => {
    expect(currentOf("2025-03", NOW)).toBe("2026-12");
    expect(currentOf("2025", NOW)).toBe("2026");
    expect(currentOf(null, NOW)).toBe("2026-12");
  });
});

describe("années de la grille", () => {
  it("va de la plus ancienne année qui a des opérations à l'année en cours", () => {
    expect(pickerBounds(["2026-12", "2021-04"], NOW, "2026-12")).toEqual({ min: 2021, max: 2026 });
  });

  it("propose trois ans même sans opération, comme les flèches", () => {
    expect(pickerBounds([], NOW, null)).toEqual({ min: 2024, max: 2026 });
    expect(pickerBounds([], "2026-01", null)).toEqual({ min: 2023, max: 2026 });
  });

  it("garde l'année de la période choisie, même plus ancienne", () => {
    expect(pickerBounds(["2026-12"], NOW, "2019")).toEqual({ min: 2019, max: 2026 });
  });
});

describe("clavier dans la grille des mois", () => {
  const all = Array.from({ length: 12 }, () => true);

  it("se déplace d'une case, ou d'une rangée de trois", () => {
    expect(moveInGrid(4, "ArrowLeft", all)).toBe(3);
    expect(moveInGrid(4, "ArrowRight", all)).toBe(5);
    expect(moveInGrid(4, "ArrowUp", all)).toBe(1);
    expect(moveInGrid(4, "ArrowDown", all)).toBe(7);
  });

  it("reste en place au bord, et pour une autre touche", () => {
    expect(moveInGrid(0, "ArrowLeft", all)).toBe(0);
    expect(moveInGrid(1, "ArrowUp", all)).toBe(1);
    expect(moveInGrid(11, "ArrowRight", all)).toBe(11);
    expect(moveInGrid(10, "ArrowDown", all)).toBe(10);
    expect(moveInGrid(4, "Enter", all)).toBe(4);
  });

  it("saute les mois qui ne se choisissent pas", () => {
    // Mars 2026 est le mois en cours : avril à décembre sont à venir.
    const enabled = all.map((_, i) => i <= 2);
    expect(moveInGrid(2, "ArrowRight", enabled)).toBe(2);
    expect(moveInGrid(1, "ArrowDown", enabled)).toBe(1);
    expect(moveInGrid(2, "ArrowLeft", enabled)).toBe(1);
    // Une case fermée au milieu : on passe par-dessus.
    expect(moveInGrid(0, "ArrowRight", [true, false, true])).toBe(2);
  });
});
