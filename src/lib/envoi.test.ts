import { describe, expect, it } from "vitest";
import { BRANCHE_PRINCIPALE, commitsToCheck, lastLines } from "../../scripts/lib/envoi.mjs";

const A = "a".repeat(40);
const B = "b".repeat(40);
const NONE = "0".repeat(40);

describe("contrôle d'avant envoi", () => {
  it("ne retient que ce qui part sur la branche principale", () => {
    expect(commitsToCheck(`HEAD ${A} ${BRANCHE_PRINCIPALE} ${B}\n`)).toEqual([A]);
    expect(commitsToCheck(`refs/heads/essai ${A} refs/heads/bureau/essai ${NONE}\n`)).toEqual([]);
    expect(commitsToCheck(`refs/tags/v1.2.3 ${A} refs/tags/v1.2.3 ${NONE}\n`)).toEqual([]);
  });
  it("ne contrôle ni une suppression, ni deux fois le même commit, ni une ligne illisible", () => {
    expect(commitsToCheck(`(delete) ${NONE} ${BRANCHE_PRINCIPALE} ${A}\n`)).toEqual([]);
    expect(commitsToCheck(`HEAD ${A} ${BRANCHE_PRINCIPALE} ${B}\nHEAD ${A} ${BRANCHE_PRINCIPALE} ${B}\n`)).toEqual([A]);
    expect(commitsToCheck("\n  \nn'importe quoi\n")).toEqual([]);
    expect(commitsToCheck(`HEAD $(rm) ${BRANCHE_PRINCIPALE} ${B}\n`)).toEqual([]);
  });
  it("ne garde que la fin de ce qu'a dit une commande, sans ses couleurs", () => {
    const said = Array.from({ length: 60 }, (_, i) => `\u001b[31mligne ${i + 1}\u001b[39m`).join("\n");
    const kept = lastLines(said, 3).split("\n");
    expect(kept).toEqual(["ligne 58", "ligne 59", "ligne 60"]);
  });
});
