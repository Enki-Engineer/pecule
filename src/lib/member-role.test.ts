import { describe, expect, it } from "vitest";
import { handOverQuestion, handOverRefusal } from "./member-role.ts";
import { splitQuestion } from "./question.ts";

describe("à qui le rôle d'administrateur se passe", () => {
  const camille = { id: 2, role: "membre", enrolled: true };

  it("à un autre membre qui a de quoi entrer", () => {
    expect(handOverRefusal({ id: 1 }, camille)).toBeNull();
  });

  it("jamais à soi-même", () => {
    expect(handOverRefusal({ id: 1 }, { id: 1, role: "admin", enrolled: true })).toBe("soi");
    expect(handOverRefusal({ id: 2 }, camille)).toBe("soi");
  });

  it("pas à qui le porte déjà", () => {
    expect(handOverRefusal({ id: 1 }, { id: 4, role: "admin", enrolled: true })).toBe("deja");
  });

  it("pas à un membre qui n'a aucun moyen d'entrer : plus personne ne pourrait l'inviter", () => {
    expect(handOverRefusal({ id: 1 }, { ...camille, enrolled: false })).toBe("sans-acces");
  });
});

describe("la question posée avant de passer le rôle", () => {
  it("se découpe en un titre et ce qui change pour l'un et pour l'autre", () => {
    const { title, body } = splitQuestion(handOverQuestion("Camille"));
    expect(title).toBe("Passer ton rôle d'administrateur à Camille ?");
    expect(body).toContain("Camille réglera ce qui est réservé à l'administrateur");
    expect(body).toContain("tu restes membre du foyer");
    expect(body).toContain("il faudra que Camille te rende le rôle");
  });

  it("ne parle des jetons d'administration que s'il y en a, et les compte", () => {
    expect(handOverQuestion("Camille")).not.toContain("jeton");
    expect(handOverQuestion("Camille", 1)).toContain("Le jeton d'administration que tu as créé cesse de fonctionner.");
    expect(handOverQuestion("Camille", 3)).toContain("Les 3 jetons d'administration que tu as créés cessent de fonctionner.");
  });

  it("ne dit ni « il » ni « elle » de la personne : un prénom ne dit pas lequel", () => {
    // « il faudra » est impersonnel : la seule tournure en « il » de la question.
    expect(handOverQuestion("Camille", 2).replace("il faudra", "")).not.toMatch(/(^|[\s'’(])(il|elle|lui-même|elle-même)([\s.,:;)]|$)/i);
  });
});
