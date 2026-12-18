import { describe, expect, it } from "vitest";
import { RIGHTS, RIGHT_LABELS, RIGHT_PROBLEMS, USUFRUCT_SCALE, ageOn, lifeUsufruct, rightOf, rightProblem, rightValue, termPeriods, termUsufruct, formBody, formChanged, formTerms, rightForm, type RightForm } from "./property-rights.ts";

const DAY = "2026-12-18";

describe("l'âge de l'usufruitier", () => {
  it("est l'âge révolu au jour dit", () => {
    expect(ageOn("1956-12-18", DAY)).toBe(70);
    expect(ageOn("1956-12-19", DAY)).toBe(69);
    expect(ageOn("1956-01-02", DAY)).toBe(70);
    expect(ageOn("2026-12-18", DAY)).toBe(0);
  });

  it("ne se lit ni dans une naissance à venir, ni dans ce qui n'est pas une date", () => {
    expect(ageOn("2027-01-01", DAY)).toBeNull();
    expect(ageOn("", DAY)).toBeNull();
    expect(ageOn(null, DAY)).toBeNull();
    expect(ageOn("1956-13-40", DAY)).toBeNull();
    expect(ageOn("dix-huit", DAY)).toBeNull();
  });
});

describe("le barème de l'usufruit viager", () => {
  it("suit l'article 669, I : une tranche de dix ans par dixième", () => {
    expect(lifeUsufruct(0)).toBe(0.9);
    expect(lifeUsufruct(20)).toBe(0.9);
    expect(lifeUsufruct(21)).toBe(0.8);
    expect(lifeUsufruct(30)).toBe(0.8);
    expect(lifeUsufruct(31)).toBe(0.7);
    expect(lifeUsufruct(41)).toBe(0.6);
    expect(lifeUsufruct(51)).toBe(0.5);
    expect(lifeUsufruct(60)).toBe(0.5);
    expect(lifeUsufruct(61)).toBe(0.4);
    expect(lifeUsufruct(70)).toBe(0.4);
    expect(lifeUsufruct(71)).toBe(0.3);
    expect(lifeUsufruct(81)).toBe(0.2);
    expect(lifeUsufruct(90)).toBe(0.2);
    expect(lifeUsufruct(91)).toBe(0.1);
    expect(lifeUsufruct(104)).toBe(0.1);
  });

  it("descend d'un dixième à chaque tranche, sans trou", () => {
    expect(USUFRUCT_SCALE.map(([under]) => under)).toEqual([21, 31, 41, 51, 61, 71, 81, 91]);
    expect(USUFRUCT_SCALE.map(([, part]) => part)).toEqual([0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2]);
  });
});

describe("l'usufruit à durée fixe", () => {
  it("compte les périodes de dix ans, la dernière dès qu'elle est entamée", () => {
    expect(termPeriods("2036-12-18", DAY)).toBe(1);
    expect(termPeriods("2036-12-19", DAY)).toBe(2);
    expect(termPeriods("2026-12-19", DAY)).toBe(1);
    expect(termPeriods("2041-06-30", DAY)).toBe(2);
    expect(termPeriods("2046-12-18", DAY)).toBe(2);
    expect(termPeriods("2047-01-01", DAY)).toBe(3);
  });

  it("n'en compte aucune une fois l'usufruit éteint, ni devant ce qui n'est pas une date", () => {
    expect(termPeriods(DAY, DAY)).toBe(0);
    expect(termPeriods("2020-01-01", DAY)).toBe(0);
    expect(termPeriods("", DAY)).toBe(0);
    expect(termPeriods(null, DAY)).toBe(0);
  });

  it("vaut 23 % par période, sans dépasser le plus long des usufruits viagers", () => {
    expect(termUsufruct(0)).toBe(0);
    expect(termUsufruct(1)).toBe(0.23);
    expect(termUsufruct(2)).toBe(0.46);
    expect(termUsufruct(3)).toBe(0.69);
    expect(termUsufruct(4)).toBe(0.9);
    expect(termUsufruct(9)).toBe(0.9);
  });
});

describe("ce que vaut le droit détenu", () => {
  it("vaut le bien entier en pleine propriété, quoi qu'il reste d'une saisie d'avant", () => {
    expect(rightValue({ kind: "pleine", manual: 0.4, birth: "1956-01-02", end: "2040-01-01" }, DAY)).toEqual({ kind: "pleine", rate: 1, basis: "pleine", age: null, periods: null });
    expect(rightValue({ kind: null }, DAY).rate).toBe(1);
    expect(rightValue({ kind: "bail" }, DAY).kind).toBe("pleine");
  });

  it("suit l'âge de l'usufruitier : la nue-propriété vaut ce que l'usufruit ne vaut pas", () => {
    expect(rightValue({ kind: "nue", birth: "1956-01-02" }, DAY)).toEqual({ kind: "nue", rate: 0.6, basis: "viager", age: 70, periods: null });
    expect(rightValue({ kind: "usufruit", birth: "1956-01-02" }, DAY)).toEqual({ kind: "usufruit", rate: 0.4, basis: "viager", age: 70, periods: null });
    // Le jour de ses 71 ans, l'usufruit perd un dixième.
    expect(rightValue({ kind: "nue", birth: "1955-12-18" }, DAY).rate).toBe(0.7);
    expect(rightValue({ kind: "nue", birth: "1955-12-19" }, DAY).rate).toBe(0.6);
  });

  it("suit la fin d'un usufruit à durée fixe", () => {
    expect(rightValue({ kind: "nue", end: "2041-06-30" }, DAY)).toEqual({ kind: "nue", rate: 0.54, basis: "duree", age: null, periods: 2 });
    expect(rightValue({ kind: "usufruit", end: "2041-06-30" }, DAY).rate).toBe(0.46);
    expect(rightValue({ kind: "usufruit", end: "2031-01-01" }, DAY).rate).toBe(0.23);
  });

  it("plafonne l'usufruit à durée fixe à l'usufruit viager, quand l'usufruitier est connu", () => {
    // 92 ans : l'usufruit viager vaut 10 %, moins que les 46 % de deux périodes.
    expect(rightValue({ kind: "usufruit", end: "2041-06-30", birth: "1934-03-01" }, DAY)).toEqual({ kind: "usufruit", rate: 0.1, basis: "duree", age: 92, periods: 2 });
    expect(rightValue({ kind: "nue", end: "2041-06-30", birth: "1934-03-01" }, DAY).rate).toBe(0.9);
    // 40 ans : l'usufruit viager vaut 70 %, plus que les 46 % — la durée l'emporte.
    expect(rightValue({ kind: "usufruit", end: "2041-06-30", birth: "1986-03-01" }, DAY).rate).toBe(0.46);
  });

  it("rend le bien entier au nu-propriétaire, et rien à l'usufruitier, une fois l'usufruit éteint", () => {
    expect(rightValue({ kind: "nue", end: "2026-12-18" }, DAY)).toEqual({ kind: "nue", rate: 1, basis: "eteint", age: null, periods: 0 });
    expect(rightValue({ kind: "usufruit", end: "2020-01-01" }, DAY)).toEqual({ kind: "usufruit", rate: 0, basis: "eteint", age: null, periods: 0 });
  });

  it("prend d'abord la part fixée à la main", () => {
    expect(rightValue({ kind: "nue", manual: 0.65, birth: "1956-01-02", end: "2041-06-30" }, DAY)).toEqual({ kind: "nue", rate: 0.65, basis: "main", age: null, periods: null });
    expect(rightValue({ kind: "usufruit", manual: 1 }, DAY).rate).toBe(1);
    // Une part hors de ses bornes n'en est pas une : le barème reprend.
    expect(rightValue({ kind: "nue", manual: 0, birth: "1956-01-02" }, DAY).basis).toBe("viager");
    expect(rightValue({ kind: "nue", manual: 1.2, birth: "1956-01-02" }, DAY).basis).toBe("viager");
  });

  it("compte le bien entier, faute de mieux, quand rien ne chiffre le droit", () => {
    expect(rightValue({ kind: "nue" }, DAY)).toEqual({ kind: "nue", rate: 1, basis: "inconnu", age: null, periods: null });
    expect(rightValue({ kind: "usufruit", birth: "2030-01-01" }, DAY).basis).toBe("inconnu");
  });
});

describe("ce que la saisie d'un droit refuse", () => {
  const fr = { scale: true, day: DAY };
  const ailleurs = { scale: false, day: DAY };

  it("laisse passer la pleine propriété, et un droit chiffré", () => {
    expect(rightProblem({ kind: "pleine" }, fr)).toBeNull();
    expect(rightProblem({ kind: "pleine" }, ailleurs)).toBeNull();
    expect(rightProblem({ kind: "nue", birth: "1956-01-02" }, fr)).toBeNull();
    expect(rightProblem({ kind: "usufruit", end: "2041-06-30" }, fr)).toBeNull();
    expect(rightProblem({ kind: "nue", end: "2020-01-01" }, fr)).toBeNull();
    expect(rightProblem({ kind: "nue", manual: 0.6 }, fr)).toBeNull();
    expect(rightProblem({ kind: "nue", manual: 0.6 }, ailleurs)).toBeNull();
  });

  it("refuse un droit qui n'en est pas un", () => {
    expect(rightProblem({ kind: "bail" }, fr)).toBe("droit");
    expect(rightProblem({ kind: null }, fr)).toBe("droit");
  });

  it("refuse une part hors de ses bornes", () => {
    expect(rightProblem({ kind: "nue", manual: 0 }, fr)).toBe("valeur");
    expect(rightProblem({ kind: "nue", manual: 1.01 }, fr)).toBe("valeur");
    expect(rightProblem({ kind: "usufruit", manual: -0.2 }, ailleurs)).toBe("valeur");
  });

  it("refuse une naissance à venir, une naissance d'un autre siècle et une date qui n'en est pas une", () => {
    expect(rightProblem({ kind: "nue", birth: "2030-01-01" }, fr)).toBe("naissance");
    expect(rightProblem({ kind: "nue", birth: "1856-01-01" }, fr)).toBe("naissance");
    expect(rightProblem({ kind: "nue", birth: "hier" }, fr)).toBe("naissance");
    expect(rightProblem({ kind: "nue", end: "bientôt" }, fr)).toBe("fin");
  });

  it("demande de quoi chiffrer un droit démembré", () => {
    expect(rightProblem({ kind: "nue" }, fr)).toBe("manque");
    expect(rightProblem({ kind: "usufruit", birth: "", end: null }, fr)).toBe("manque");
  });

  it("ne propose le barème qu'en France : ailleurs, une part fixée à la main", () => {
    expect(rightProblem({ kind: "nue", birth: "1956-01-02" }, ailleurs)).toBe("pourcent");
    expect(rightProblem({ kind: "usufruit", end: "2041-06-30" }, ailleurs)).toBe("pourcent");
    expect(rightProblem({ kind: "nue" }, ailleurs)).toBe("pourcent");
  });

  it("a un mot pour chaque droit et pour chaque refus", () => {
    for (const r of RIGHTS) expect(RIGHT_LABELS[r]).toBeTruthy();
    for (const p of ["droit", "valeur", "naissance", "fin", "manque", "pourcent"] as const) expect(RIGHT_PROBLEMS[p]).toBeTruthy();
    expect(rightOf("nue")).toBe("nue");
    expect(rightOf("")).toBe("pleine");
  });
});

describe("la saisie du droit, dans la feuille d'un bien", () => {
  it("part de la pleine propriété pour un bien neuf", () => {
    expect(rightForm(null, true)).toEqual({ kind: "pleine", by: "bareme", term: "vie", birth: "", end: "", manual: "" });
    expect(rightForm(undefined, false).by).toBe("main");
    expect(formBody(rightForm(null, true), true)).toEqual({ right: "pleine" });
  });

  it("reprend ce que le bien portait : une naissance, une fin, une part fixée à la main", () => {
    expect(rightForm({ kind: "nue", manual: null, birth: "1956-01-02", end: null }, true)).toMatchObject({ kind: "nue", by: "bareme", term: "vie", birth: "1956-01-02" });
    expect(rightForm({ kind: "usufruit", manual: null, birth: null, end: "2041-06-30" }, true)).toMatchObject({ kind: "usufruit", by: "bareme", term: "date", end: "2041-06-30" });
    expect(rightForm({ kind: "nue", manual: 0.625, birth: "1956-01-02", end: null }, true)).toMatchObject({ by: "main", manual: "62,5", birth: "1956-01-02" });
  });

  it("n'envoie que la voie choisie, et efface l'autre", () => {
    const vie: RightForm = { kind: "nue", by: "bareme", term: "vie", birth: "1956-01-02", end: "2041-06-30", manual: "60" };
    expect(formBody(vie, true)).toEqual({ right: "nue", rightShare: null, usufructBirth: "1956-01-02", usufructEnd: null });
    expect(formBody({ ...vie, term: "date" }, true)).toEqual({ right: "nue", rightShare: null, usufructBirth: null, usufructEnd: "2041-06-30" });
    // À la main : les dates que le bien gardait ne sont pas renvoyées.
    expect(formBody({ ...vie, by: "main" }, true)).toEqual({ right: "nue", rightShare: 0.6 });
    // Hors de France, la part à la main est la seule voie, quoi que la saisie garde du barème.
    expect(formBody(vie, false)).toEqual({ right: "nue", rightShare: 0.6 });
  });

  it("lit une part écrite en pourcentage ou en fraction, et refuse ce qui n'en est pas une", () => {
    const main: RightForm = { kind: "usufruit", by: "main", term: "vie", birth: "", end: "", manual: "2/5" };
    expect(formTerms(main, true).manual).toBe(0.4);
    expect(rightProblem(formTerms({ ...main, manual: "beaucoup" }, true), { scale: true, day: DAY })).toBe("valeur");
    expect(rightProblem(formTerms({ ...main, manual: "" }, true), { scale: true, day: DAY })).toBe("manque");
    expect(rightProblem(formTerms({ ...main, manual: "" }, false), { scale: false, day: DAY })).toBe("pourcent");
  });

  it("ne dit changé que ce qui l'est : une fiche que l'on corrige ailleurs ne renvoie rien de son droit", () => {
    const held = { kind: "nue" as const, manual: null, birth: "1956-01-02", end: null };
    expect(formChanged(rightForm(held, true), held, true)).toBe(false);
    expect(formChanged({ ...rightForm(held, true), birth: "1957-01-02" }, held, true)).toBe(true);
    expect(formChanged({ ...rightForm(held, true), kind: "usufruit" }, held, true)).toBe(true);
    expect(formChanged({ ...rightForm(held, true), by: "main", manual: "55" }, held, true)).toBe(true);
    // Un droit chiffré par ses deux dates — par l'assistant — reste tel quel tant qu'on n'y touche pas.
    const both = { kind: "nue" as const, manual: null, birth: "1956-01-02", end: "2041-06-30" };
    expect(formChanged(rightForm(both, true), both, true)).toBe(false);
    // Un foyer parti de France garde le droit qu'il avait chiffré au barème : rien à corriger tant qu'il n'y touche pas.
    expect(formChanged(rightForm(held, false), held, false)).toBe(false);
    expect(formChanged(rightForm(null, true), null, true)).toBe(false);
  });
});
