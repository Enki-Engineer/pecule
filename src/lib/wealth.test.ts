import { describe, expect, it } from "vitest";
import { accountShare, assetValue, cryptoSeries, historyRangeStart, historyRangeUseful, tipParts, valueCrypto, netBefore } from "./wealth.ts";
import { cumulative, monthTotals } from "./month.ts";

describe("assetValue", () => {
  it("valorise un placement coté : parts × cours + espèces", () => {
    expect(assetValue({ valuation: "cotation", price: 5.1234, quantity: 950, cash: 12.5, value: 4000 })).toEqual({ quoted: true, value: 4879.73 });
  });
  it("garde la valeur saisie sans cours, ou pour un placement manuel", () => {
    expect(assetValue({ valuation: "cotation", price: null, quantity: 950, cash: 0, value: 4000 })).toEqual({ quoted: false, value: 4000 });
    expect(assetValue({ valuation: "manuel", price: 3, quantity: 10, cash: null, value: 8213.16 })).toEqual({ quoted: false, value: 8213.16 });
  });
});

describe("accountShare", () => {
  it("compte commun pour moitié, le sien en entier, celui d'un autre membre exclu", () => {
    expect(accountShare("joint", "alex")).toBe(0.5);
    expect(accountShare("alex", "alex")).toBe(1);
    expect(accountShare("camille", "alex")).toBe(0);
  });
});

describe("valueCrypto", () => {
  const rows = [
    { symbol: "ETH", quantity: "2", manual_value: null, price: "3000", change_24h: "-5", price_at: "2026-11-09 10:00:00" },
    { symbol: "BTC", quantity: 0.1, manual_value: null, price: 80000, change_24h: 10, price_at: "2026-11-09 11:00:00" },
    { symbol: "AUTRES", quantity: 0, manual_value: 500, price: null, change_24h: null, price_at: null },
    { symbol: "XYZ", quantity: 5, manual_value: null, price: null, change_24h: null, price_at: null },
  ];
  const r = valueCrypto(rows);
  it("valeur manuelle prioritaire, quantité × cours sinon, rien sans cours", () => {
    expect(r.positions.map((p) => [p.symbol, p.value])).toEqual([
      ["BTC", 8000],
      ["ETH", 6000],
      ["AUTRES", 500],
      ["XYZ", null],
    ]);
    expect(r.total).toBe(14500);
  });
  it("pondère la variation 24 h par la valeur des seules positions cotées", () => {
    expect(r.change24h).toBeCloseTo((8000 * 10 + 6000 * -5) / 14000, 6);
    expect(r.pricesAt).toBe("2026-11-09 11:00:00");
  });
});

describe("monthTotals / cumulative", () => {
  it("additionne par nature (dépenses et épargne en positif) sans « -0 »", () => {
    const t = monthTotals([
      { kind: "revenu", total: 4050 },
      { kind: "depense", total: -2700 },
      { kind: "depense", total: 13.75 },
      { kind: "epargne", total: -500 },
      { kind: "interne", total: -1000 },
    ]);
    expect(t).toEqual({ revenus: 4050, depenses: 2686.25, epargne: 500 });
    expect(Object.is(monthTotals([]).depenses, -0)).toBe(false);
  });
  it("cumule jour par jour, jours sans opération compris", () => {
    expect(cumulative([{ day: 1, total: 10.4 }, { day: 3, total: 5 }], 4)).toEqual([10, 10, 15, 15]);
  });
});

describe("durées de la courbe d'évolution", () => {
  const DAY = 86_400_000;
  const now = Date.UTC(2026, 10, 13, 12);
  it("fait commencer chaque durée à son nombre de jours, et « tout » au début", () => {
    expect(historyRangeStart("tout", now)).toBe(0);
    expect(historyRangeStart("1m", now)).toBe(now - 31 * DAY);
    expect(historyRangeStart("6m", now)).toBe(now - 183 * DAY);
  });
  it("ne propose une durée que si l'historique remonte plus loin qu'elle", () => {
    const first = now - 82 * DAY; // un historique de 82 jours
    expect(historyRangeUseful("1m", first, now)).toBe(true);
    expect(historyRangeUseful("3m", first, now)).toBe(false);
    expect(historyRangeUseful("6m", first, now)).toBe(false);
    expect(historyRangeUseful("tout", first, now)).toBe(true);
  });
  it("garde « tout » sans aucun point, et refuse le reste", () => {
    expect(historyRangeUseful("tout", null, now)).toBe(true);
    expect(historyRangeUseful("1m", null, now)).toBe(false);
    expect(historyRangeUseful("1m", undefined, now)).toBe(false);
  });
});

describe("lignes de l'infobulle par poche", () => {
  const POCHES = ["immobilier", "crypto", "placement", "epargne", "comptes", "autre"] as const;
  it("rend une ligne par poche, de la plus haute de l'empilement à la plus basse", () => {
    const payload = [
      { dataKey: "immobilier", value: 250000 },
      { dataKey: "epargne", value: "8200.5" },
      { dataKey: "comptes", value: 3100 },
    ];
    expect(tipParts(payload, POCHES)).toEqual([
      { key: "comptes", value: 3100 },
      { key: "epargne", value: 8200.5 },
      { key: "immobilier", value: 250000 },
    ]);
  });
  it("laisse de côté la série du net, restée de la courbe d'avant", () => {
    // L'infobulle ouverte sur « Net » est rendue une fois avec cette série quand on passe à « Par poche ».
    expect(tipParts([{ dataKey: "net", value: 142000 }], POCHES)).toEqual([]);
    expect(tipParts([{ dataKey: "net", value: 142000 }, { dataKey: "crypto", value: 900 }], POCHES)).toEqual([{ key: "crypto", value: 900 }]);
  });
  it("ne prend ni une série sans nom, ni le nom d'une propriété héritée, et compte zéro sans valeur", () => {
    expect(tipParts([{ value: 5 }, { dataKey: () => 1, value: 5 }, { dataKey: "toString", value: 5 }, { dataKey: "constructor", value: 5 }], POCHES)).toEqual([]);
    expect(tipParts([{ dataKey: "autre" }, { dataKey: "crypto", value: [1, 2] }], POCHES)).toEqual([
      { key: "crypto", value: 0 },
      { key: "autre", value: 0 },
    ]);
    expect(tipParts([], POCHES)).toEqual([]);
  });
});

describe("netBefore", () => {
  const now = Date.parse("2026-11-16T09:00:00Z");
  const history = [
    { date: "2026-09-01", net: 100 },
    { date: "2026-10-10", net: 140 },
    { date: "2026-10-20", net: "150.5" },
    { date: "2026-11-15", net: 180 },
  ];

  it("rend le dernier relevé à la date voulue ou avant", () => {
    expect(netBefore(history, 30, now)).toBe(140);
    expect(netBefore(history, 7, now)).toBe(150.5);
  });

  it("à défaut de relevé assez ancien, prend le plus ancien ; sans historique, rien", () => {
    expect(netBefore(history, 400, now)).toBe(100);
    expect(netBefore([], 30, now)).toBeNull();
  });
});

describe("cryptoSeries", () => {
  const snapshots = [
    { date: "2026-03-01", breakdown: null },
    { date: "2026-03-02", breakdown: { comptes: 1200, crypto: 800 } },
    { date: "2026-03-03T00:00:00.000Z", breakdown: { comptes: 1250, crypto: 830.5 } },
    { date: "2026-03-04", breakdown: { comptes: 1250, crypto: 790 } },
  ];

  it("rend la poche crypto de chaque instantané et finit sur la valeur à l'instant", () => {
    expect(cryptoSeries(snapshots, "2026-03-04", 812.346)).toEqual([
      { date: "2026-03-02", value: 800 },
      { date: "2026-03-03", value: 830.5 },
      { date: "2026-03-04", value: 812.35 },
    ]);
    // Pas encore d'instantané aujourd'hui : le point du jour s'ajoute.
    expect(cryptoSeries(snapshots, "2026-03-05", 900).at(-1)).toEqual({ date: "2026-03-05", value: 900 });
  });

  it("ne trace rien pour un foyer sans crypto", () => {
    expect(cryptoSeries([{ date: "2026-03-02", breakdown: { comptes: 1200, crypto: 0 } }], "2026-03-04", 0)).toEqual([]);
    expect(cryptoSeries([], "2026-03-04", 0)).toEqual([]);
    // Tout vendu : la courbe retombe à zéro, elle ne disparaît pas.
    expect(cryptoSeries(snapshots, "2026-03-05", 0).at(-1)).toEqual({ date: "2026-03-05", value: 0 });
  });
});
