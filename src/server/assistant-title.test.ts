import { beforeEach, describe, expect, it, vi } from "vitest";

/*
 * Le titre court d'une conversation, sans base ni fournisseur : ce qui décide de le demander ou non. Le fournisseur
 * et la base sont remplacés par des doubles ; les règles pures (`wantsShortTitle`, `cleanShortTitle`) ont leurs essais
 * dans `src/lib/chat-history.test.ts`.
 */

const state = vi.hoisted(() => ({ local: false, enabled: true, paused: false, asked: 0, written: [] as unknown[][] }));

vi.mock("./db.ts", () => ({
  exec: (_sql: string, values: unknown[]) => {
    state.written.push(values);
    return Promise.resolve({ affectedRows: 1 });
  },
  q: () => Promise.resolve([]),
}));
vi.mock("./demo-context.ts", () => ({ isDemo: () => false }));
vi.mock("./ai-cost.ts", () => ({ backgroundPaused: () => Promise.resolve(state.paused) }));
vi.mock("./ai.ts", () => ({
  aiEnabled: () => state.enabled,
  aiModel: () => "modele-essai",
  aiServedLocally: () => state.local,
  recordUsage: () => Promise.resolve(0),
  aiClient: () => ({
    messages: {
      create: () => {
        state.asked++;
        return Promise.resolve({ content: [{ type: "text", text: '{"titre":"Courses du mois dernier"}' }], usage: { input_tokens: 400, output_tokens: 8 }, stop_reason: "end_turn" });
      },
    },
  }),
}));

const { titleThread } = await import("./assistant-title.ts");

/** Une conversation qui attend son titre : une première question longue, déjà répondue. */
const display = [
  { role: "user", text: "Combien avons-nous dépensé en courses le mois dernier, et est-ce plus que le mois d'avant ?" },
  { role: "assistant", text: "Tu as dépensé 1 102,43 € en courses en octobre." },
];
let n = 0;
const thread = () => ({ id: `fil-${++n}`, title: null, auto: null });

describe("titre court d'une conversation", () => {
  beforeEach(() => {
    Object.assign(state, { local: false, enabled: true, paused: false, asked: 0, written: [] });
  });
  it("est demandé à un fournisseur en ligne, et gardé", async () => {
    const t = thread();
    await titleThread(1, t, display);
    expect(state.asked).toBe(1);
    expect(state.written).toEqual([["Courses du mois dernier", t.id, 1]]);
  });
  it("n'est pas demandé à un modèle servi sur la machine ou le réseau local : la question reste le titre", async () => {
    state.local = true;
    await titleThread(1, thread(), display);
    expect(state.asked).toBe(0);
    expect(state.written).toEqual([]);
    // De retour chez un fournisseur en ligne, une conversation est titrée comme avant.
    state.local = false;
    await titleThread(1, thread(), display);
    expect(state.asked).toBe(1);
  });
  it("attend aussi quand les lectures de fond sont en pause, ou sans IA", async () => {
    state.paused = true;
    await titleThread(1, thread(), display);
    state.paused = false;
    state.enabled = false;
    await titleThread(1, thread(), display);
    expect(state.asked).toBe(0);
  });
});
