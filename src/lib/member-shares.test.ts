import { describe, expect, it } from "vitest";
import { SPLIT_PROBLEMS, fullSplit, memberShareFromText, outsideShare, sameSplit, shareIn, splitForm, splitFromForm, splitProblem, splitText, splitTotal, type NamedShare } from "./member-shares.ts";
import { shareFromPercent } from "./properties.ts";

const ALEX = 1;
const CAMILLE = 2;
const LEO = 3;
const FOYER = [ALEX, CAMILLE, LEO];
const named = (alex: number, camille: number, leo = 0): NamedShare[] => [
  { id: ALEX, name: "Alex", share: alex },
  { id: CAMILLE, name: "Camille", share: camille },
  { id: LEO, name: "Léo", share: leo },
];

describe("la somme des parts et ce qui est hors du foyer", () => {
  it("additionne les parts des membres", () => {
    expect(splitTotal([{ share: 0.6 }, { share: 0.4 }])).toBe(1);
    expect(splitTotal([{ share: 0.25 }, { share: 0.25 }])).toBe(0.5);
    expect(splitTotal([])).toBe(0);
  });

  it("dit ce qui manque pour faire le tout", () => {
    expect(outsideShare([{ share: 0.25 }, { share: 0.25 }])).toBe(0.5);
    expect(outsideShare([{ share: 0.6 }, { share: 0.3 }])).toBe(0.1);
    expect(outsideShare([{ share: 0.6 }, { share: 0.4 }])).toBe(0);
  });

  it("ne prend pas l'arrondi de trois tiers pour la part d'un tiers", () => {
    const tiers = shareFromPercent("1/3")!;
    expect(tiers).toBe(0.333333333333);
    expect(outsideShare([{ share: tiers }, { share: tiers }, { share: tiers }])).toBe(0);
    // Deux tiers à deux : le troisième tiers est bien à quelqu'un d'autre — un tiers, pas 33,34 %.
    expect(outsideShare([{ share: tiers }, { share: tiers }])).toBe(0.3333);
  });

  it("tient pour le tout des parts saisies au centième de pourcentage", () => {
    // Treize parts de 7,69 % font 99,97 % : l'arrondi de chacune, pas une part hors du foyer.
    expect(outsideShare(Array.from({ length: 13 }, () => ({ share: 0.0769 })))).toBe(0);
    expect(outsideShare([{ share: 0.3334 }, { share: 0.3334 }, { share: 0.3332 }])).toBe(0);
  });
});

describe("ce qui empêche d'enregistrer une répartition", () => {
  const of = (alex: number, camille: number) => [
    { userId: ALEX, share: alex },
    { userId: CAMILLE, share: camille },
  ];

  it("laisse passer des parts inégales, une part nulle, et une somme en deçà du tout", () => {
    expect(splitProblem(of(0.6, 0.4), FOYER)).toBeNull();
    expect(splitProblem(of(1, 0), FOYER)).toBeNull();
    expect(splitProblem(of(0.25, 0.25), FOYER)).toBeNull();
    expect(splitProblem([{ userId: LEO, share: 0.1 }], FOYER)).toBeNull();
  });

  it("refuse quelqu'un qui n'est pas du foyer, et un membre nommé deux fois", () => {
    expect(splitProblem([{ userId: 9, share: 0.5 }], FOYER)).toBe("membre");
    expect(splitProblem([...of(0.5, 0.2), { userId: ALEX, share: 0.1 }], FOYER)).toBe("double");
  });

  it("refuse une part hors de 0 à 100 %, ce qui n'est pas un nombre, et une somme qui dépasse le tout", () => {
    expect(splitProblem(of(-0.1, 0.5), FOYER)).toBe("part");
    expect(splitProblem(of(1.2, 0), FOYER)).toBe("part");
    expect(splitProblem(of(Number.NaN, 0.5), FOYER)).toBe("part");
    expect(splitProblem(of(0.6, 0.5), FOYER)).toBe("total");
    expect(splitProblem(of(0.5001, 0.5001), FOYER)).toBe("total");
  });

  it("tient six sixièmes pour le tout, et l'arrondi de six parts de 16,68 % aussi", () => {
    const sixieme = shareFromPercent("1/6")!;
    expect(sixieme).toBe(0.166666666667);
    const six = [1, 2, 3, 4, 5, 6];
    expect(splitTotal(six.map(() => ({ share: sixieme })))).toBe(1);
    expect(splitProblem(six.map((id) => ({ userId: id, share: sixieme })), six)).toBeNull();
    // Des parts qui ne sont l'arrondi d'aucune fraction gardent la marge d'une saisie au centième.
    expect(splitTotal(six.map(() => ({ share: 0.1668 })))).toBe(1.0008);
    expect(splitProblem(six.map((id) => ({ userId: id, share: 0.1668 })), six)).toBe("total");
    expect(splitProblem([1, 2, 3].map((id) => ({ userId: id, share: 0.33335 })), [1, 2, 3])).toBeNull();
  });

  it("refuse une répartition où personne n'a rien", () => {
    expect(splitProblem(of(0, 0), FOYER)).toBe("vide");
    expect(splitProblem([], FOYER)).toBe("vide");
  });

  it("a un texte pour chaque refus", () => {
    for (const p of ["membre", "double", "part", "total", "vide"] as const) expect(SPLIT_PROBLEMS[p]).toBeTruthy();
  });
});

describe("la répartition écrite", () => {
  it("porte une ligne par membre du foyer, à rien pour qui n'est pas nommé", () => {
    expect(fullSplit([{ userId: CAMILLE, share: 0.4 }, { userId: ALEX, share: 0.6 }], FOYER)).toEqual([
      { userId: ALEX, share: 0.6 },
      { userId: CAMILLE, share: 0.4 },
      { userId: LEO, share: 0 },
    ]);
  });

  it("garde un tiers pour un tiers, d'où qu'il vienne", () => {
    for (const given of [1 / 3, 0.3333, 0.333, 0.333333333333]) expect(fullSplit([{ userId: ALEX, share: given }], [ALEX])).toEqual([{ userId: ALEX, share: 0.333333333333 }]);
    expect(fullSplit([{ userId: ALEX, share: 0.6 }, { userId: CAMILLE, share: 0.4 }], [ALEX, CAMILLE])).toEqual([{ userId: ALEX, share: 0.6 }, { userId: CAMILLE, share: 0.4 }]);
  });

  it("rend la part d'un membre, rien pour un absent", () => {
    expect(shareIn(named(0.6, 0.4), CAMILLE)).toBe(0.4);
    expect(shareIn([{ userId: ALEX, share: 0.6 }], CAMILLE)).toBe(0);
  });
});

describe("la répartition en mots", () => {
  it("nomme chacun avec sa part, sans celui qui n'a rien", () => {
    expect(splitText(named(0.6, 0.4))).toBe("Alex 60 % · Camille 40 %");
    expect(splitText(named(1, 0))).toBe("Alex 100 %");
  });

  it("dit à la suite ce qui est hors du foyer", () => {
    expect(splitText(named(0.25, 0.25))).toBe("Alex 25 % · Camille 25 % · hors du foyer 50 %");
  });

  it("ne dit rien hors du foyer pour trois tiers", () => {
    expect(splitText(named(0.333333333333, 0.333333333333, 0.333333333333))).toBe("Alex 33,33 % · Camille 33,33 % · Léo 33,33 %");
    expect(splitText(named(0.3333, 0.3333, 0.3333))).toBe("Alex 33,33 % · Camille 33,33 % · Léo 33,33 %");
    expect(splitText(named(0.333333333333, 0.333333333333))).toBe("Alex 33,33 % · Camille 33,33 % · hors du foyer 33,33 %");
  });
});

describe("la saisie d'une part par membre", () => {
  it("lit un pourcentage, une fraction, et tient un champ vide ou un zéro pour rien", () => {
    expect(memberShareFromText("60")).toBe(0.6);
    expect(memberShareFromText("33,33 %")).toBe(0.333333333333);
    expect(memberShareFromText("1/3")).toBe(0.333333333333);
    expect(memberShareFromText("")).toBe(0);
    expect(memberShareFromText("  ")).toBe(0);
    expect(memberShareFromText("0")).toBe(0);
    expect(memberShareFromText("0,00")).toBe(0);
  });

  it("refuse ce qui n'est pas une part", () => {
    expect(memberShareFromText("120")).toBeNull();
    expect(memberShareFromText("-5")).toBeNull();
    expect(memberShareFromText("moitié")).toBeNull();
    expect(memberShareFromText("1/0")).toBeNull();
  });

  const membres = [{ id: ALEX }, { id: CAMILLE }];

  it("ouvre sur la répartition enregistrée, un champ vide pour qui n'a rien", () => {
    expect(splitForm([...membres, { id: LEO }], named(0.6, 0.4), 0.5)).toEqual({ [ALEX]: "60", [CAMILLE]: "40", [LEO]: "" });
  });

  it("propose à chacun la part qui valait pour tous, tant que la somme tient", () => {
    expect(splitForm(membres, null, 0.5)).toEqual({ [ALEX]: "50", [CAMILLE]: "50" });
    expect(splitForm(membres, null, 0.25)).toEqual({ [ALEX]: "25", [CAMILLE]: "25" });
    // Comptée en entier pour chacun : rien à proposer, deux fois le tout ne se répartit pas.
    expect(splitForm(membres, null, 1)).toEqual({ [ALEX]: "", [CAMILLE]: "" });
    expect(splitForm([...membres, { id: LEO }], null, 0.5)).toEqual({ [ALEX]: "", [CAMILLE]: "", [LEO]: "" });
  });

  it("rend ce que disent les champs, ou rien si l'un d'eux n'est pas une part", () => {
    expect(splitFromForm({ [ALEX]: "60", [CAMILLE]: "" }, membres)).toEqual([
      { userId: ALEX, share: 0.6 },
      { userId: CAMILLE, share: 0 },
    ]);
    expect(splitFromForm({ [ALEX]: "60" }, membres)).toEqual([
      { userId: ALEX, share: 0.6 },
      { userId: CAMILLE, share: 0 },
    ]);
    expect(splitFromForm({ [ALEX]: "60", [CAMILLE]: "beaucoup" }, membres)).toBeNull();
  });

  it("compare deux répartitions, un absent valant rien", () => {
    expect(sameSplit(named(0.6, 0.4), [{ userId: ALEX, share: 0.6 }, { userId: CAMILLE, share: 0.4 }])).toBe(true);
    expect(sameSplit(named(0.6, 0.4), [{ userId: ALEX, share: 0.6 }, { userId: CAMILLE, share: 0.3 }])).toBe(false);
    expect(sameSplit(named(0.6, 0.4), [{ userId: ALEX, share: 0.6 }])).toBe(false);
    expect(sameSplit(null, null)).toBe(true);
    expect(sameSplit(null, named(0.6, 0.4))).toBe(false);
    expect(sameSplit(named(0.6, 0.4), undefined)).toBe(false);
  });
});
