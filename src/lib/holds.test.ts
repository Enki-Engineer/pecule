import { describe, expect, it } from "vitest";
import { heldTotal, holdIds, ownHolds, placeName } from "./holds.ts";

const hold = (key: string, amount = -10) => ({ key, amount });

describe("autorisations en cours", () => {
  it("ne garde pas sur le compte courant la copie d'un achat annoncé sur la carte", () => {
    const kept = ownHolds([
      { accountId: "courant", card: false, holds: [hold("avis-1"), hold("avis-2"), hold("avis-9")] },
      { accountId: "carte", card: true, holds: [hold("avis-1"), hold("avis-2")] },
    ]);
    expect(kept.map((a) => a.holds.map((h) => h.key))).toEqual([["avis-9"], ["avis-1", "avis-2"]]);
  });
  it("reconnaît aussi la copie d'un achat que porte une carte restée hors de cette lecture", () => {
    const kept = ownHolds([{ accountId: "courant", card: false, holds: [hold("avis-1"), hold("avis-3")] }], ["avis-3"]);
    expect(kept[0].holds.map((h) => h.key)).toEqual(["avis-1"]);
  });
  it("garde tout d'un compte sans carte lue : la carte à débit immédiat annonce ses achats sur le compte", () => {
    const kept = ownHolds([{ accountId: "courant", card: false, holds: [hold("avis-1"), hold("avis-2")] }]);
    expect(kept[0].holds).toHaveLength(2);
  });
  it("ne retire rien à une carte, même si deux cartes portaient la même référence", () => {
    const kept = ownHolds([
      { accountId: "carte-a", card: true, holds: [hold("avis-1")] },
      { accountId: "carte-b", card: true, holds: [hold("avis-1")] },
    ]);
    expect(kept.map((a) => a.holds.length)).toEqual([1, 1]);
  });
  it("donne à chaque autorisation un identifiant, même à deux paiements que rien ne distingue", () => {
    expect(holdIds("eb:abc:", ["avis-1", "h0f0f", "h0f0f", "h0f0f"])).toEqual(["eb:abc:avis-1", "eb:abc:h0f0f", "eb:abc:h0f0f#2", "eb:abc:h0f0f#3"]);
    const long = holdIds("eb:abc:", ["x".repeat(300), "x".repeat(300)]);
    expect(long.map((id) => id.length)).toEqual([160, 152]);
    expect(new Set(long).size).toBe(2);
  });
  it("additionne les autorisations au centime", () => {
    expect(heldTotal([hold("a", -12.4), hold("b", -3.1), hold("c", -27.95)])).toEqual({ amount: -43.45, count: 3 });
    expect(heldTotal([])).toEqual({ amount: 0, count: 0 });
  });
  it("écrit le lieu d'un paiement comme un nom de ville", () => {
    expect(placeName("NANTES")).toBe("Nantes");
    expect(placeName(" SAINT-NAZAIRE ")).toBe("Saint-Nazaire");
    expect(placeName("LES SABLES D'OLONNE")).toBe("Les Sables D'Olonne");
  });
});
