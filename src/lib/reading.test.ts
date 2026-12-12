import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FLASH_MS, batchLeft, leftAside, lineLeft, lineReading, readingEnded, readingNames, readingOf, readingRatio } from "./reading.ts";

describe("lecture d'un import : où en est un lot", () => {
  it("lit tant qu'un fichier est lu ou attend son tour", () => {
    expect(readingOf({ lecture: 1, attente: 3, a_relire: 2, range: 6 })).toEqual({ phase: "lecture", total: 12, done: 8, reading: 1, waiting: 3, sending: 0 });
    expect(readingOf({ attente: 2 }).phase).toBe("lecture");
  });
  it("est au repos quand le sort de chaque fichier est réglé", () => {
    expect(readingOf({ a_relire: 1, range: 2, doublon: 1, ignore: 1, erreur: 1, valide: 1, ecarte: 1 })).toMatchObject({ phase: "repos", total: 8, done: 8 });
    expect(readingOf({})).toMatchObject({ phase: "repos", total: 0, done: 0 });
  });
  it("ne dit jamais « lecture » pour un fichier qui n'est pas arrivé", () => {
    expect(readingOf({ envoi: 2, range: 1 })).toMatchObject({ phase: "envoi", sending: 2, done: 1, total: 3 });
    // Un fichier lu pendant que d'autres arrivent encore : c'est bien une lecture.
    expect(readingOf({ envoi: 2, lecture: 1 }).phase).toBe("lecture");
  });
  it("est en pause quand un plafond retient ce qui attend, sauf pour une lecture déjà partie", () => {
    expect(readingOf({ attente: 4, range: 1 }, { capped: true }).phase).toBe("pause");
    expect(readingOf({ attente: 4 }, { budgetPaused: true }).phase).toBe("pause");
    expect(readingOf({ attente: 4, lecture: 1 }, { capped: true }).phase).toBe("lecture");
    // Un plafond atteint sans rien qui attende ne met rien en pause.
    expect(readingOf({ range: 3 }, { capped: true }).phase).toBe("repos");
  });
  it("ne compte ni un nombre négatif ni une valeur qui n'en est pas un", () => {
    expect(readingOf({ lecture: -1, attente: Number.NaN, range: 2 })).toMatchObject({ phase: "repos", total: 2, done: 2 });
  });
});

describe("lecture d'un import : la ligne de la liste", () => {
  const line = { status: "ouvert", files: 12, sending: 0, waiting: 3, reading: 1, cost_eur: 0.4, cost_cap_eur: 5 };
  it("dit ce qui reste à lire", () => {
    expect(lineReading(line)).toEqual({ phase: "lecture", total: 12, done: 8, reading: 1, waiting: 3, sending: 0 });
  });
  it("ne lit plus rien dans un lot annulé", () => {
    expect(lineReading({ ...line, status: "annule" })).toMatchObject({ phase: "repos", done: 12, total: 12 });
  });
  it("est en pause au plafond du lot comme à celui du mois", () => {
    expect(lineReading({ ...line, reading: 0, cost_eur: 5 }).phase).toBe("pause");
    expect(lineReading({ ...line, reading: 0 }, true).phase).toBe("pause");
    expect(lineReading({ ...line, reading: 0 }).phase).toBe("lecture");
  });
  it("lit une réponse gardée d'avant, sans les champs ajoutés, comme un lot au repos", () => {
    expect(lineReading({ status: "ouvert", files: 4 })).toMatchObject({ phase: "repos", done: 4, total: 4 });
  });
});

describe("lecture d'un import : ce qu'elle laisse", () => {
  it("compte ce qui est à relire, ce qui n'a pas pu être lu, et ce qui est rangé avec une remarque", () => {
    const items = [
      { status: "a_relire" as const, error: null },
      { status: "erreur" as const, error: "Lecture impossible" },
      { status: "range" as const, error: "Les données de ce document n'ont pas pu être lues." },
      { status: "range" as const, error: null },
      { status: "range" as const },
      { status: "ignore" as const, error: "Format non pris en charge" },
    ];
    const left = batchLeft({ a_relire: 1, erreur: 1, range: 3, ignore: 1 }, items);
    expect(left).toEqual({ review: 1, failed: 1, noted: 1 });
    expect(leftAside(left)).toBe(2);
  });
  it("ne laisse rien quand tout est rangé sans remarque", () => {
    const left = batchLeft({ range: 2, valide: 1 }, [{ status: "range", error: null }, { status: "range", error: "" }, { status: "valide", error: null }]);
    expect(left).toEqual({ review: 0, failed: 0, noted: 0 });
    expect(leftAside(left)).toBe(0);
  });
  it("lit la ligne de la liste, et une réponse gardée d'avant sans ses comptes", () => {
    expect(lineLeft({ to_review: 2, failed: 1, noted: 3 })).toEqual({ review: 2, failed: 1, noted: 3 });
    expect(lineLeft({ to_review: 2 })).toEqual({ review: 2, failed: 0, noted: 0 });
    // MySQL rend une somme comme un texte : elle se compte quand même.
    expect(lineLeft({ to_review: "0" as unknown as number, failed: "1" as unknown as number, noted: "2" as unknown as number })).toEqual({ review: 0, failed: 1, noted: 2 });
  });
});

describe("lecture d'un import : la jauge, la fin, les noms", () => {
  it("rend une part entre 0 et 1", () => {
    expect(readingRatio({ done: 3, total: 12 })).toBe(0.25);
    expect(readingRatio({ done: 0, total: 0 })).toBe(0);
    expect(readingRatio({ done: 9, total: 4 })).toBe(1);
  });
  it("n'annonce la fin que d'une lecture qu'on a vue lire", () => {
    expect(readingEnded("lecture", "repos")).toBe(true);
    expect(readingEnded("lecture", "pause")).toBe(true);
    expect(readingEnded("lecture", "envoi")).toBe(true);
    expect(readingEnded("lecture", "lecture")).toBe(false);
    expect(readingEnded(undefined, "repos")).toBe(false);
    expect(readingEnded("pause", "repos")).toBe(false);
    expect(readingEnded("repos", "repos")).toBe(false);
  });
  it("nomme le fichier en cours de lecture, par son titre s'il en a un", () => {
    const items = [
      { path: "Papiers/bulletin-mars.pdf", status: "lecture" as const },
      { path: "Papiers/avis.pdf", title: "Avis d'impôt 2026", status: "lecture" as const },
      { path: "Papiers/bail.pdf", status: "attente" as const },
    ];
    expect(readingNames(items)).toEqual({ first: "bulletin-mars.pdf", others: 1 });
    expect(readingNames(items.slice(1))).toEqual({ first: "Avis d'impôt 2026", others: 0 });
    expect(readingNames(items.slice(2))).toBeNull();
  });
});

describe("lecture d'un import : la feuille de style", () => {
  const css = readFileSync(new URL("../styles/lecture.css", import.meta.url), "utf8");
  it("donne à l'éclat du pourtour la durée que l'écran attend", () => {
    expect(css).toContain(`--flash: ${FLASH_MS}ms;`);
  });
  it("ne prend ni le vert ni le rouge de l'argent, ni une couleur écrite en dur", () => {
    expect(css).not.toMatch(/--color-(pos|neg)/);
    // Les seules couleurs écrites sont celles d'un masque, où seule l'opacité compte.
    const outsideMasks = css.replace(/mask-image:[^;]+;/g, "");
    expect(outsideMasks).not.toMatch(/#[0-9a-f]{3,8}\b|\brgb\(/i);
  });
  it("se tait pour qui a demandé moins d'animations", () => {
    const calm = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    for (const name of [".drop-flash", ".read-ring", ".read-sheen", ".read-banner", ".read-gauge"]) expect(calm, name).toContain(name);
  });
});
