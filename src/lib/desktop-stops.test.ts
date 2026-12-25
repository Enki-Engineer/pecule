import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { de } from "../i18n/de.ts";
import { en } from "../i18n/en.ts";
import { es } from "../i18n/es.ts";
import { it as italian } from "../i18n/it.ts";
import { STOP_TEXTS, told, toldInFrench } from "./desktop-stops.ts";
import { SHELL_TEXTS } from "./desktop-texts.ts";
import { registerDict } from "./i18n.ts";

const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const names = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();
const supervisor = read("scripts/bureau.mjs");
/** Chaque texte que le superviseur dit : son nom, et les variables qu'il lui donne. */
const uses = [...supervisor.matchAll(/\btold\("(\w+)"(?:, \{([^}]*)\})?/g)].map((m) => ({ id: m[1]!, vars: (m[2] ?? "").split(/,(?![^(]*\))/).map((v) => v.trim().split(":")[0]!.trim()).filter(Boolean).sort() }));

beforeAll(() => {
  registerDict("en", en);
  registerDict("de", de);
  registerDict("it", italian);
  registerDict("es", es);
});

describe("ce que dit le superviseur de l'appli de bureau", () => {
  it("chaque texte qu'il dit existe et reçoit ses variables, ni plus ni moins ; chaque texte sert", () => {
    expect(uses.length).toBeGreaterThan(40);
    for (const { id, vars } of uses) {
      expect(Object.keys(STOP_TEXTS), id).toContain(id);
      expect(vars, id).toEqual(names(STOP_TEXTS[id as keyof typeof STOP_TEXTS]));
    }
    expect(new Set(uses.map((u) => u.id))).toEqual(new Set(Object.keys(STOP_TEXTS)));
  });

  it("n'écrit aucune phrase sur place : ni un arrêt, ni le refus d'un lien", () => {
    // Une phrase écrite là arriverait telle quelle à l'écran de l'appli, en français dans toutes les langues.
    expect(supervisor).not.toMatch(/new Stop\(\s*["'`]/);
    for (const call of supervisor.matchAll(/new Stop\(([^\n]*)/g)) expect(call[1], call[0]).toMatch(/told\(/);
    expect([...supervisor.matchAll(/\berreur: ([^,}\n]+)/g)].map((m) => m[1])).toEqual(["toldInFrench(what)"]);
  });

  it("la fenêtre embarque chacun de ces textes, sous le même nom", () => {
    for (const [id, text] of Object.entries(STOP_TEXTS)) expect(SHELL_TEXTS[id as keyof typeof STOP_TEXTS], id).toBe(text);
  });

  it("la phrase du journal et de la ligne de commande est en français, variables comprises", () => {
    expect(toldInFrench(told("stopPortOther", { port: 47800 }))).toBe("Le port 47800 de cet ordinateur est déjà pris par un autre programme.");
    expect(toldInFrench(told("stopDatabaseStopped", { raison: told("exitCode", { code: 1 }) }))).toBe("La base s'est arrêtée (code 1).");
    expect(toldInFrench(told("stopDatabaseStopped", { raison: "SIGKILL" }))).toBe("La base s'est arrêtée (SIGKILL).");
    expect(toldInFrench(told("linkSilent"))).toBe("Pécule ne répond pas.");
    // Sans variable, rien de plus n'est écrit sur la ligne que lit la fenêtre.
    expect(JSON.stringify(told("linkSilent"))).toBe('{"id":"linkSilent"}');
  });
});
