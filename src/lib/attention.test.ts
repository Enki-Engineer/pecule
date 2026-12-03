import { describe, expect, it } from "vitest";
import {
  ATTENTION_INFO,
  ATTENTION_KINDS,
  DEFAULT_ATTENTION_PREFS,
  ageText,
  attentionItems,
  attentionRows,
  attentionText,
  cleanAttentionPrefs,
  factLines,
  groupText,
  hideLine,
  keyKind,
  laterDay,
  showLine,
  signalCounts,
  type AttentionFacts,
  type AttentionPrefs,
} from "./attention.ts";

const TODAY = "2026-12-03";
const low = (id: string, name: string) => ({ id, name, balance: 320, threshold: 200, low: { date: "2026-12-08", balance: 140, cause: "Loyer" } });
const FACTS: AttentionFacts = {
  solde: [low("c1", "Compte commun")],
  retard: 2,
  alertes: 1,
  crypto: true,
  classer: 12,
  factures: 3,
  valeurs: [
    { id: 4, name: "Livret de Camille", days: 130 },
    { id: 9, name: "Maison d'Angers", days: null },
  ],
};
const prefs = (p: Partial<AttentionPrefs> = {}): AttentionPrefs => ({ ...DEFAULT_ATTENTION_PREFS, ...p });
const keys = (facts: AttentionFacts, p: AttentionPrefs) => attentionItems(facts, p, TODAY).items.map((i) => i.key);
const format = { money: (n: number) => `${n} €`, date: (d: string) => d };

describe("les lignes d'« À traiter »", () => {
  it("suivent l'ordre des genres : ce qui presse d'abord", () => {
    expect(factLines(FACTS).map((i) => i.key)).toEqual(["solde:c1", "retard", "alertes", "crypto", "classer", "factures", "valeurs:4", "valeurs:9"]);
    expect(ATTENTION_KINDS.filter((k) => ATTENTION_INFO[k].urgent)).toEqual(["solde", "retard"]);
  });

  it("ne disent rien de ce qui n'a rien à signaler", () => {
    expect(factLines({ retard: 0, classer: 0, factures: 0, alertes: 0, crypto: false, solde: [], valeurs: [] })).toEqual([]);
    expect(factLines({})).toEqual([]);
  });

  it("mènent chacune à l'écran qui la traite", () => {
    const to = Object.fromEntries(factLines({ ...FACTS, solde: [low("compte/1", "Compte")] }).map((i) => [i.key, i.to]));
    expect(to["solde:compte/1"]).toBe("/soldes?compte=compte%2F1");
    expect(to.retard).toBe("/echeancier?retard=1");
    expect(to.classer).toBe("/tri");
    expect(to.factures).toBe("/factures?filtre=a_rapprocher");
    expect(to["valeurs:4"]).toBe("/patrimoine?placement=4");
  });

  it("se disent dans une phrase", () => {
    const text = Object.fromEntries(factLines(FACTS).map((i) => [i.key, attentionText(i, format)]));
    expect(text["solde:c1"]).toBe("Compte commun passerait à 140 € le 2026-12-08, après Loyer.");
    expect(text.retard).toBe("2 tâches en retard");
    expect(text.classer).toBe("12 opérations à classer");
    expect(text["valeurs:4"]).toBe("Livret de Camille : valeur saisie il y a 4 mois");
    expect(text["valeurs:9"]).toBe("Maison d'Angers : valeur sans date");
    expect(attentionText({ ...factLines({ solde: [{ ...low("c1", "Compte commun"), balance: 150 }] })[0] }, format)).toBe("Compte commun est sous son seuil : 150 €.");
  });

  it("disent un âge en jours, puis en mois, puis en ans", () => {
    expect(ageText(1)).toBe("1 jour");
    expect(ageText(45)).toBe("45 jours");
    expect(ageText(95)).toBe("3 mois");
    expect(ageText(400)).toBe("13 mois");
    expect(ageText(800)).toBe("2 ans");
  });
});

describe("les réglages du membre", () => {
  it("un genre coupé ne donne plus de ligne", () => {
    expect(keys(FACTS, prefs({ off: ["classer", "valeurs"] }))).toEqual(["solde:c1", "retard", "alertes", "crypto", "factures"]);
  });

  it("une ligne remise à plus tard revient le jour dit", () => {
    const p = prefs({ hidden: { classer: "2026-12-10", "valeurs:4": "2026-12-04" } });
    expect(attentionItems(FACTS, p, TODAY)).toMatchObject({ later: 2 });
    expect(keys(FACTS, p)).not.toContain("classer");
    expect(attentionItems(FACTS, p, "2026-12-04").items.map((i) => i.key)).toContain("valeurs:4");
    expect(attentionItems(FACTS, p, "2026-12-10")).toMatchObject({ later: 0 });
  });

  it("une ligne mise de côté pour de bon ne revient pas, et ne compte pas parmi celles qui reviendront", () => {
    const p = prefs({ hidden: { "valeurs:9": null } });
    expect(keys(FACTS, p)).not.toContain("valeurs:9");
    expect(keys(FACTS, p)).toContain("valeurs:4");
    expect(attentionItems(FACTS, p, "2030-01-01")).toMatchObject({ later: 0 });
  });

  it("un genre remis à plus tard emporte toutes ses lignes", () => {
    const p = prefs({ hidden: { valeurs: "2026-12-10" } });
    expect(keys(FACTS, p)).toEqual(["solde:c1", "retard", "alertes", "crypto", "classer", "factures"]);
    expect(attentionItems(FACTS, p, TODAY).later).toBe(2);
  });

  it("« Ne plus signaler » sur un genre entier le coupe : le même réglage que son interrupteur", () => {
    const p = hideLine(prefs({ hidden: { factures: "2026-12-10" } }), "factures", null);
    expect(p).toEqual({ off: ["factures"], staleDays: 90, hidden: {} });
    expect(showLine(p, "factures")).toEqual(DEFAULT_ATTENTION_PREFS);
  });

  it("met de côté une ligne, puis la signale de nouveau", () => {
    const p = hideLine(hideLine(prefs(), "valeurs:4", null), "solde:c1", "2026-12-04");
    expect(p.hidden).toEqual({ "valeurs:4": null, "solde:c1": "2026-12-04" });
    expect(showLine(p, "valeurs:4").hidden).toEqual({ "solde:c1": "2026-12-04" });
    expect(hideLine(prefs(), "n'importe quoi", null)).toEqual(prefs());
  });

  it("se relisent quoi qu'on leur donne", () => {
    expect(cleanAttentionPrefs(null)).toEqual(DEFAULT_ATTENTION_PREFS);
    expect(cleanAttentionPrefs({ off: ["valeurs", "inconnu", "classer", "classer"], staleDays: 45, hidden: { "valeurs:4": null, "classer:3": null, zz: null, retard: "demain", factures: "2026-12-10" } })).toEqual({
      off: ["classer", "valeurs"],
      staleDays: 90,
      hidden: { "valeurs:4": null, factures: "2026-12-10" },
    });
    expect(cleanAttentionPrefs({ staleDays: 365 }).staleDays).toBe(365);
  });

  it("oublient, relus un jour donné, ce qui est déjà revenu", () => {
    const raw = { hidden: { classer: "2026-12-03", factures: "2026-12-04", "valeurs:4": null } };
    expect(cleanAttentionPrefs(raw, TODAY).hidden).toEqual({ factures: "2026-12-04", "valeurs:4": null });
  });

  it("une clé désigne un genre, ou l'objet d'un genre qui va par objet", () => {
    expect(keyKind("classer")).toBe("classer");
    expect(keyKind("valeurs:12")).toBe("valeurs");
    expect(keyKind("solde:compte:1")).toBe("solde");
    for (const k of ["classer:3", "valeurs:", "autre", "", 3, null, "x".repeat(200)]) expect(keyKind(k)).toBeNull();
  });

  it("une ligne se remet à demain, à une semaine, à un mois", () => {
    expect(laterDay(TODAY, 1)).toBe("2026-12-04");
    expect(laterDay(TODAY, 7)).toBe("2026-12-10");
    expect(laterDay(TODAY, 30)).toBe("2027-01-02");
  });
});

describe("le menu et l'écran", () => {
  it("les pastilles du menu comptent ce que le membre voit", () => {
    expect(signalCounts(attentionItems(FACTS, prefs(), TODAY).items)).toEqual({ uncategorized: 12, invoicesToMatch: 3, tasksOverdue: 2, alerts: 1, lowBalance: 1 });
    expect(signalCounts(attentionItems(FACTS, prefs({ off: ["factures"], hidden: { classer: "2026-12-10", "solde:c1": null } }), TODAY).items)).toEqual({ uncategorized: 0, invoicesToMatch: 0, tasksOverdue: 2, alerts: 1, lowBalance: 0 });
  });

  it("un genre qui a trois lignes ou plus se range sous un titre", () => {
    const three = { valeurs: [1, 2, 3].map((id) => ({ id, name: `Placement ${id}`, days: 200 })), classer: 4 };
    const rows = attentionRows(factLines(three));
    expect(rows.map((r) => (r.type === "group" ? `${r.kind} × ${r.items.length}` : r.item.key))).toEqual(["classer", "valeurs × 3"]);
    expect(groupText("valeurs", 3)).toBe("3 valeurs à mettre à jour");
    expect(groupText("solde", 1)).toBe("1 compte au solde bas");
    expect(attentionRows(factLines(FACTS)).every((r) => r.type === "line")).toBe(true);
  });
});
