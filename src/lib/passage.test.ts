import { describe, expect, it, vi } from "vitest";
import { guardedChange, PASSAGE_GUARD_MS } from "./passage.ts";

/** Un délai qu'on fait sonner à la main. */
function clock() {
  let armed: { fn: () => void; ms: number } | null = null;
  return {
    later: (fn: () => void, ms: number) => {
      armed = { fn, ms };
      return () => {
        armed = null;
      };
    },
    ring: () => armed?.fn(),
    armedFor: () => armed?.ms ?? null,
  };
}

describe("changement d'écran d'un passage", () => {
  it("se fait dans le fondu quand le navigateur le lance, et le délai est désarmé", () => {
    const change = vi.fn();
    const time = clock();
    const guarded = guardedChange(change, time.later);
    expect(time.armedFor()).toBe(PASSAGE_GUARD_MS);
    guarded.run();
    expect(change).toHaveBeenCalledTimes(1);
    expect(time.armedFor()).toBeNull();
  });

  it("se fait quand même si le fondu ne démarre jamais (fenêtre qui ne se redessine pas)", () => {
    const change = vi.fn();
    const time = clock();
    guardedChange(change, time.later);
    expect(change).not.toHaveBeenCalled();
    time.ring();
    expect(change).toHaveBeenCalledTimes(1);
  });

  it("ne se fait pas deux fois si le fondu démarre après coup", () => {
    const change = vi.fn();
    const time = clock();
    const guarded = guardedChange(change, time.later);
    time.ring();
    guarded.run();
    expect(change).toHaveBeenCalledTimes(1);
  });
});
