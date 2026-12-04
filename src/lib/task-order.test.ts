import { describe, expect, it } from "vitest";
import { byDomain, cleanOrder, inOrder, mergeOrder, ORDER_MAX, pruneOrder, stepOrder } from "./task-order.ts";

describe("l'ordre des tâches sans date", () => {
  it("ne garde que des identifiants, chacun une fois", () => {
    expect(cleanOrder([3, 1, 3, "2", -4, 0, 1.5, null, 7])).toEqual([3, 1, 7]);
    expect(cleanOrder("3,1")).toEqual([]);
    expect(cleanOrder(null)).toEqual([]);
    expect(cleanOrder(Array.from({ length: ORDER_MAX + 50 }, (_, i) => i + 1))).toHaveLength(ORDER_MAX);
  });

  it("range ce que le membre a déplacé", () => {
    expect(mergeOrder([1, 2, 3], [3, 1, 2])).toEqual([3, 1, 2]);
  });

  it("laisse à sa place ce que le membre ne voit pas", () => {
    // 9 est la tâche privée d'un autre : elle reste deuxième, quoi que le membre fasse de 1, 2 et 3.
    expect(mergeOrder([1, 9, 2, 3], [3, 2, 1])).toEqual([3, 9, 2, 1]);
    expect(mergeOrder([9, 1, 2], [2, 1])).toEqual([9, 2, 1]);
  });

  it("ne touche pas aux autres groupes quand on en range un seul", () => {
    // 1 et 2 sont d'un domaine, 5 et 6 d'un autre.
    expect(mergeOrder([1, 5, 2, 6], [6, 5])).toEqual([1, 6, 2, 5]);
  });

  it("met à la suite une tâche rangée pour la première fois", () => {
    expect(mergeOrder([], [4, 2, 7])).toEqual([4, 2, 7]);
    expect(mergeOrder([1, 9, 2], [5, 1, 2])).toEqual([5, 9, 1, 2]);
    expect(mergeOrder([1, 2], [2, 1, 8])).toEqual([2, 1, 8]);
  });

  it("garde chaque tâche une seule fois, même si la demande en répète", () => {
    const out = mergeOrder([1, 2, 3, 3], [2, 2, 1]);
    expect(out).toEqual([2, 1, 3]);
    expect(new Set(out).size).toBe(out.length);
  });

  it("oublie ce qui n'est plus une tâche sans date", () => {
    expect(pruneOrder([4, 2, 7, 9], new Set([2, 9, 30]))).toEqual([2, 9]);
  });

  it("montre d'abord ce qui n'a pas encore été rangé, le plus récent en tête, puis l'ordre gardé", () => {
    const tasks = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }, { id: 5 }];
    expect(inOrder(tasks, [4, 2]).map((t) => t.id)).toEqual([5, 3, 1, 4, 2]);
    expect(inOrder(tasks, []).map((t) => t.id)).toEqual([5, 4, 3, 2, 1]);
    // Une place gardée pour une tâche que le membre ne voit pas ne change rien à ce qu'il voit.
    expect(inOrder([{ id: 1 }, { id: 2 }], [2, 9, 1]).map((t) => t.id)).toEqual([2, 1]);
  });

  it("garde ce que l'écran montre quand le membre range un groupe pour la première fois", () => {
    // L'écran montre 5, 3, 1 (rien de rangé) ; le membre passe 1 en tête.
    const order = mergeOrder([], [1, 5, 3]);
    expect(inOrder([{ id: 1 }, { id: 3 }, { id: 5 }], order).map((t) => t.id)).toEqual([1, 5, 3]);
    // Une tâche ajoutée ensuite arrive en tête, sans rien déranger.
    expect(inOrder([{ id: 1 }, { id: 3 }, { id: 5 }, { id: 8 }], order).map((t) => t.id)).toEqual([8, 1, 5, 3]);
  });

  it("range par domaine, dans l'ordre des domaines, sans changer l'ordre d'un groupe", () => {
    const tasks = [
      { id: 1, domain: "autre" },
      { id: 2, domain: "immobilier" },
      { id: 3, domain: "banque" },
      { id: 4, domain: "immobilier" },
      { id: 5, domain: "inconnu" },
    ];
    const groups = byDomain(tasks, ["banque", "immobilier", "autre"]);
    expect(groups.map((g) => g.domain)).toEqual(["banque", "immobilier", "autre", "inconnu"]);
    expect(groups[1].tasks.map((t) => t.id)).toEqual([2, 4]);
    expect(byDomain([], ["banque"])).toEqual([]);
  });

  it("déplace d'un rang au clavier, et s'arrête au bout", () => {
    expect(stepOrder([1, 2, 3], 2, -1)).toEqual([2, 1, 3]);
    expect(stepOrder([1, 2, 3], 2, 1)).toEqual([1, 3, 2]);
    expect(stepOrder([1, 2, 3], 1, -1)).toBeNull();
    expect(stepOrder([1, 2, 3], 3, 1)).toBeNull();
    expect(stepOrder([1, 2, 3], 8, 1)).toBeNull();
  });
});
