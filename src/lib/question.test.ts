import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { splitQuestion } from "./question.ts";

describe("question posée avant un geste", () => {
  it("sépare la question de ce que le geste change", () => {
    expect(splitQuestion("Couper tous les accès de Camille ? Ses clés d'accès et ses sessions cessent de fonctionner.")).toEqual({
      title: "Couper tous les accès de Camille ?",
      body: "Ses clés d'accès et ses sessions cessent de fonctionner.",
    });
  });

  it("garde une question seule comme titre", () => {
    expect(splitQuestion("Supprimer cette clé d'accès ?")).toEqual({ title: "Supprimer cette clé d'accès ?", body: "" });
  });

  it("garde les lignes de la suite", () => {
    const { title, body } = splitQuestion("Passer la devise du foyer de l'euro au dollar ?\n\n12 opérations seront recalculées.\n\nLes budgets gardent leur chiffre.");
    expect(title).toBe("Passer la devise du foyer de l'euro au dollar ?");
    expect(body).toBe("12 opérations seront recalculées.\n\nLes budgets gardent leur chiffre.");
  });

  it("ne coupe pas sur un point d'interrogation collé à une adresse", () => {
    expect(splitQuestion("Ouvrir /reglages?c=ia sur cet appareil ? Rien n'est envoyé.").title).toBe("Ouvrir /reglages?c=ia sur cet appareil ?");
  });

  it("écarte une question finale qui ne dit rien, et coupe l'affirmation à ses deux-points", () => {
    expect(splitQuestion("Un nouveau lien remplace l'ancien : les agendas abonnés à l'ancien ne se mettront plus à jour. Continuer ?")).toEqual({
      title: "Un nouveau lien remplace l'ancien",
      body: "Les agendas abonnés à l'ancien ne se mettront plus à jour.",
    });
    expect(splitQuestion("A new link replaces the old one: subscribed calendars will stop updating. Continue?")).toEqual({
      title: "A new link replaces the old one",
      body: "Subscribed calendars will stop updating.",
    });
    expect(splitQuestion("Cette archive sera retirée. Continuer ?")).toEqual({ title: "Cette archive sera retirée.", body: "" });
  });

  it("rend le texte entier quand il n'y a pas de question", () => {
    expect(splitQuestion("Cette archive ne pourra pas être retrouvée.")).toEqual({ title: "Cette archive ne pourra pas être retrouvée.", body: "" });
  });

  it("prend la question d'une autre langue, avec ses signes", () => {
    expect(splitQuestion("¿Quitar esta llave de acceso? No podrá volver a entrar.")).toEqual({ title: "¿Quitar esta llave de acceso?", body: "No podrá volver a entrar." });
  });
});

describe("écrans de l'appli", () => {
  it("posent leurs questions par ask(), jamais par la fenêtre du navigateur", () => {
    const files = (readdirSync("src/client", { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f)).map((f) => `src/client/${f.replaceAll("\\", "/")}`);
    expect(files.length).toBeGreaterThan(150);
    // `window.confirm` ne reste qu'à un endroit : le filet de `ask()` quand la feuille n'est pas montée.
    const asks = (f: string) => /(^|[^\w.])(confirm|alert|prompt)\(/.test(readFileSync(f, "utf8"));
    expect(files.filter(asks)).toEqual([]);
    expect(files.filter((f) => /window\.(confirm|alert|prompt)\(/.test(readFileSync(f, "utf8")))).toEqual(["src/client/components/Ask.tsx"]);
  });
});
