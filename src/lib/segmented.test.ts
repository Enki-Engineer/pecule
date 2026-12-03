import { describe, expect, it } from "vitest";
import { FITS, nextFit, type Fit } from "./segmented.ts";

/**
 * Un bandeau fictif : la largeur que demandent ses options à chaque palier, et celle qu'il a. Rejoue ce que fait
 * l'écran — mesurer, changer de palier, mesurer encore — jusqu'à ce que plus rien ne bouge.
 */
function settle(need: [number, number, number, number], room: number, from: Fit = 0, moved = false): { fit: Fit; steps: number } {
  let fit = from;
  let steps = 0;
  for (let first = true; ; first = false) {
    const next = nextFit(fit, need[fit] > room, first && moved);
    if (next === fit) return { fit, steps };
    fit = next;
    if (++steps > 10) throw new Error("le bandeau oscille");
  }
}

describe("la place des options d'un bandeau de choix", () => {
  // Six tailles d'affichage dans une ligne de réglage : 380 points à l'aise, 260 serrées, 200 sur deux lignes, 60
  // empilées (le mot le plus long).
  const sizes: [number, number, number, number] = [380, 260, 200, 60];

  it("ne touche à rien tant que les options tiennent à leur aise", () => {
    expect(settle(sizes, 380)).toEqual({ fit: 0, steps: 0 });
    expect(settle(sizes, 600)).toEqual({ fit: 0, steps: 0 });
  });

  it("serre les options sur leur ligne quand la place manque", () => {
    expect(settle(sizes, 332).fit).toBe(1);
    expect(settle(sizes, 290).fit).toBe(1);
    expect(FITS[settle(sizes, 290).fit]).toBe("serre");
  });

  it("passe les libellés sur deux lignes quand la ligne serrée ne suffit pas", () => {
    expect(settle(sizes, 250)).toEqual({ fit: 2, steps: 2 });
    expect(FITS[2]).toBe("lignes");
  });

  it("empile les options quand deux lignes ne suffisent pas", () => {
    expect(settle(sizes, 198)).toEqual({ fit: 3, steps: 3 });
    expect(settle(sizes, 60).fit).toBe(3);
    expect(FITS[3]).toBe("pile");
  });

  it("s'arrête au dernier palier, même s'il déborde encore (le bandeau défile alors)", () => {
    expect(settle(sizes, 40)).toEqual({ fit: 3, steps: 3 });
    expect(nextFit(3, true)).toBe(3);
    expect(nextFit(3, true, true)).toBe(0);
  });

  it("reprend ses aises dès que la place revient", () => {
    expect(settle(sizes, 400, 1, true).fit).toBe(0);
    expect(settle(sizes, 400, 2, true).fit).toBe(0);
    expect(settle(sizes, 400, 3, true).fit).toBe(0);
    expect(settle(sizes, 300, 2, true).fit).toBe(1);
    expect(settle(sizes, 220, 3, true).fit).toBe(2);
  });

  it("ne bouge pas tant que la place n'a pas changé", () => {
    expect(nextFit(1, false)).toBe(1);
    expect(nextFit(2, false)).toBe(2);
    expect(nextFit(3, false)).toBe(3);
    // Serré dans un bandeau qui épouse son contenu : sa largeur a changé avec le palier, pas la place qu'on lui laisse.
    expect(settle(sizes, 290, 1, false)).toEqual({ fit: 1, steps: 0 });
  });

  it("retombe sur le même palier quand la place a bougé sans suffire", () => {
    expect(settle(sizes, 280, 1, true).fit).toBe(1);
    expect(settle(sizes, 240, 2, true).fit).toBe(2);
    expect(settle(sizes, 240, 1, true).fit).toBe(2);
    expect(settle(sizes, 150, 3, true).fit).toBe(3);
  });

  it("n'oscille jamais, d'où qu'on parte", () => {
    for (const from of [0, 1, 2, 3] as Fit[])
      for (const moved of [false, true])
        for (let room = 30; room <= 420; room += 10) {
          const { fit, steps } = settle(sizes, room, from, moved);
          expect(steps).toBeLessThanOrEqual(4);
          // Arrivé là, une nouvelle mesure sans changement de place ne déplace plus rien.
          expect(nextFit(fit, sizes[fit] > room)).toBe(fit);
        }
  });
});
