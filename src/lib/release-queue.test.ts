import { describe, expect, it } from "vitest";
import { busyRuns, OWED_MS, publicationOutcome, recentFailures, tagOf } from "./release-queue.ts";

describe("file des publications", () => {
  it("compte ce qui occupe la machine Mac : publications et essais de l'appli, pas les contrôles", () => {
    const runs = [
      { databaseId: 1, name: "Publication", status: "in_progress", headBranch: "v1.80.0" },
      { databaseId: 2, name: "Publication", status: "completed", headBranch: "v1.79.0" },
      { databaseId: 3, name: "Appli de bureau", status: "queued", headBranch: "bureau/essai" },
      { databaseId: 4, name: "Contrôles", status: "in_progress", headBranch: "main" },
    ];
    expect(busyRuns(runs).map((r) => r.databaseId)).toEqual([1, 3]);
    expect(busyRuns(runs.filter((r) => r.status === "completed"))).toEqual([]);
  });

  it("reconnaît une publication qui n'a pas eu de machine : annulée avant sa première étape, rien en échec", () => {
    // La forme relevée le 01/12/2026 : l'étiquette contrôlée, la tâche Mac annulée au bout d'un quart d'heure sans
    // aucune étape, la suite sautée.
    const jobs = [
      { name: "etiquette", conclusion: "success", steps: [{}, {}, {}] },
      { name: "bureau / mac", conclusion: "cancelled", steps: [] },
      { name: "signature", conclusion: "skipped", steps: [] },
      { name: "publication", conclusion: "skipped", steps: [] },
    ];
    expect(publicationOutcome("failure", jobs)).toBe("sans-machine");
    expect(publicationOutcome("cancelled", jobs)).toBe("sans-machine");
  });

  it("ne redemande pas une publication dont un essai a échoué", () => {
    const jobs = [
      { name: "etiquette", conclusion: "success", steps: [{}] },
      { name: "bureau / mac", conclusion: "failure", steps: [{}, {}, {}, {}] },
      { name: "signature", conclusion: "skipped", steps: [] },
    ];
    expect(publicationOutcome("failure", jobs)).toBe("echec");
    // Une tâche arrêtée en cours de route a joué : ce n'est pas une machine qui manquait.
    expect(publicationOutcome("cancelled", [{ name: "bureau / mac", conclusion: "cancelled", steps: [{}, {}] }])).toBe("echec");
    // Annulée faute de machine, mais une autre tâche a échoué : l'échec l'emporte.
    expect(publicationOutcome("failure", [{ name: "etiquette", conclusion: "failure", steps: [{}] }, { name: "bureau / mac", conclusion: "cancelled", steps: [] }])).toBe("echec");
  });

  it("dit publiée une publication passée", () => {
    expect(publicationOutcome("success", [{ name: "publication", conclusion: "success", steps: [{}] }])).toBe("publiee");
  });

  it("retient les publications qui viennent d'échouer : celles qu'un essai de contrôle laisse passer d'abord", () => {
    const now = Date.parse("2026-12-01T22:45:00Z");
    const runs = [
      { databaseId: 1, name: "Publication", status: "completed", conclusion: "failure", updatedAt: "2026-12-01T22:39:10Z" },
      { databaseId: 2, name: "Publication", status: "completed", conclusion: "success", updatedAt: "2026-12-01T22:40:00Z" },
      { databaseId: 3, name: "Publication", status: "completed", conclusion: "failure", updatedAt: "2026-12-01T21:00:00Z" },
      { databaseId: 4, name: "Appli de bureau", status: "completed", conclusion: "failure", updatedAt: "2026-12-01T22:44:00Z" },
      { databaseId: 5, name: "Publication", status: "in_progress", conclusion: null, updatedAt: "2026-12-01T22:44:00Z" },
    ];
    expect(recentFailures(runs, now).map((r) => r.databaseId)).toEqual([1]);
    expect(recentFailures(runs, now + OWED_MS).map((r) => r.databaseId)).toEqual([]);
  });

  it("ne fait une étiquette que d'une version", () => {
    expect(tagOf("1.89.0")).toBe("v1.89.0");
    expect(tagOf("1.89")).toBeNull();
    expect(tagOf("v1.89.0")).toBeNull();
    expect(tagOf("1.89.0-essai")).toBeNull();
  });
});
