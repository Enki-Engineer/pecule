import { describe, expect, it } from "vitest";
import { hasUnreadable, isSealed, reconnectFor, reconnectScreen, reconnectSignature, RECONNECT_KINDS, unreadableSettings, type Unreadable } from "./reconnect.ts";

// Deux valeurs à la forme d'une clé chiffrée : l'une que l'installation ouvre, l'autre non.
const OURS = "v1:aWNp:dGFn:Y2xl";
const THEIRS = "v1:YWlsbGV1cnM=:dGFn:Y2xl";
const open = (sealed: string) => (sealed === OURS ? "clé" : null);

describe("clés illisibles", () => {
  it("reconnaît une valeur chiffrée à sa forme", () => {
    expect(isSealed(OURS)).toBe(true);
    for (const other of ["", "une-cle-en-clair", "v2:a:b:c", "v1:a:b", 12, null]) expect(isSealed(other)).toBe(false);
  });
  it("trouve une clé illisible à n'importe quelle profondeur, et rien quand tout s'ouvre", () => {
    expect(hasUnreadable({ connectors: { foundry: { url: "https://exemple.invalid", key: THEIRS } } }, open)).toBe(true);
    expect(hasUnreadable({ connectors: { foundry: { key: OURS } } }, open)).toBe(false);
    expect(hasUnreadable({ model: "un-modele", key: null }, open)).toBe(false);
    expect(hasUnreadable(undefined, open)).toBe(false);
  });
  it("distingue la clé du foyer de celle d'un membre, et un service de cours de l'autre", () => {
    const found = unreadableSettings(
      {
        "bank:enablebanking": { appId: "app", key: THEIRS, members: { 2: { appId: "sienne", key: THEIRS }, 3: { appId: "autre", key: OURS } } },
        "ai:config": { connectors: { foundry: { key: THEIRS } } },
        "voice:config": { services: { local: { key: OURS } } },
        "services:keys": { coinstats: THEIRS, coingecko: OURS },
        "sauvegarde:destination": { type: "s3", secret: THEIRS },
      },
      open,
    );
    expect(found).toEqual<Unreadable[]>([
      { kind: "banque", owner: null },
      { kind: "banque-perso", owner: 2 },
      { kind: "ia", owner: null },
      { kind: "stockage", owner: null },
      { kind: "coinstats", owner: null },
    ]);
  });
  it("ne dit rien d'un réglage absent ou qui n'a pas la forme attendue", () => {
    expect(unreadableSettings({}, open)).toEqual([]);
    expect(unreadableSettings({ "bank:enablebanking": "abîmé", "services:keys": 4, "ai:config": null }, open)).toEqual([]);
  });
});

describe("qui doit reconnecter quoi", () => {
  const found: Unreadable[] = [
    { kind: "crypto", owner: 2, name: "Portefeuille de Camille" },
    { kind: "crypto", owner: 1, name: "Compte d'Alex" },
    { kind: "banque-perso", owner: 2 },
    { kind: "ia", owner: null },
    { kind: "banque", owner: null },
  ];
  it("l'administrateur voit les clés du foyer et les siennes, dans l'ordre de l'écran", () => {
    expect(reconnectFor(found, { id: 1, admin: true })).toEqual([{ kind: "banque" }, { kind: "ia" }, { kind: "crypto", name: "Compte d'Alex" }]);
  });
  it("un membre ne voit que les siennes — ni celles du foyer, ni celles d'un autre", () => {
    expect(reconnectFor(found, { id: 2, admin: false })).toEqual([{ kind: "banque-perso" }, { kind: "crypto", name: "Portefeuille de Camille" }]);
    expect(reconnectFor(found, { id: 3, admin: false })).toEqual([]);
  });
  it("chaque genre a son écran, et une liste qui change n'a plus la même signature", () => {
    for (const kind of RECONNECT_KINDS) expect(reconnectScreen(kind)).toMatch(/^\/(reglages|patrimoine)\//);
    expect(reconnectScreen("coingecko")).toBe("/reglages/connexions?c=coingecko");
    const mine = reconnectFor(found, { id: 1, admin: true });
    expect(reconnectSignature(mine)).not.toBe(reconnectSignature(mine.slice(1)));
  });
});
