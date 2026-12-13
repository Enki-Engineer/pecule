import { describe, expect, it } from "vitest";
import { UNCOUNTED_READS, authCounted } from "./auth-limit.ts";

describe("ce que compte le compteur des routes d'identification", () => {
  it("ne compte pas les deux lectures que fait chaque page en s'ouvrant", () => {
    expect(authCounted("GET", "/me", false)).toBe(false);
    expect(authCounted("GET", "/access", false)).toBe(false);
    expect([...UNCOUNTED_READS]).toEqual(["/me", "/access"]);
  });

  it("les lit comme Express les route : sans égard à la casse ni à une barre finale", () => {
    expect(authCounted("GET", "/me/", false)).toBe(false);
    expect(authCounted("GET", "/Access", false)).toBe(false);
    expect(authCounted("get", "/me", false)).toBe(false);
  });

  it("compte toute autre lecture", () => {
    expect(authCounted("GET", "/users", false)).toBe(true);
    expect(authCounted("GET", "/me/autre", false)).toBe(true);
    expect(authCounted("GET", "/", false)).toBe(true);
  });

  it("compte tout ce qui écrit ou essaie un secret, sur ces chemins comme ailleurs", () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      expect(authCounted(method, "/me", false)).toBe(true);
      expect(authCounted(method, "/access", false)).toBe(true);
    }
    for (const path of ["/password/login", "/window/session", "/window/typed", "/window/code", "/login/verify", "/setup", "/logout"]) expect(authCounted("POST", path, false)).toBe(true);
  });

  it("dans l'appli de bureau, ne compte aucune lecture, et compte tout le reste", () => {
    expect(authCounted("GET", "/users", true)).toBe(false);
    expect(authCounted("GET", "/me", true)).toBe(false);
    expect(authCounted("POST", "/password/login", true)).toBe(true);
    expect(authCounted("DELETE", "/password", true)).toBe(true);
  });
});
