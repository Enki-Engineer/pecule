import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canEarn, COMMON_SHARES, defaultShare, earns, EXACT_DENOMINATORS, exactShare, fractionOf, heldByCompany, holding, HOLDING_LABELS, isShares, memberPart, partShown, PROPERTY_KIND_IDS, PROPERTY_KIND_INFO, roundedShares, SHARE_DECIMALS, shareField, shareFromPercent, sharePercent } from "./properties.ts";

describe("part d'un bien ou d'un crédit", () => {
  it("se saisit en pourcentage et se garde entre 0 et 1", () => {
    expect(shareFromPercent("50")).toBe(0.5);
    expect(shareFromPercent("12,5 %")).toBe(0.125);
    expect(shareFromPercent("33 %")).toBe(0.33);
    expect(shareFromPercent("100")).toBe(1);
    // Ni zéro, ni plus que le tout, ni un texte.
    expect(shareFromPercent("0")).toBeNull();
    expect(shareFromPercent("120")).toBeNull();
    expect(shareFromPercent("la moitié")).toBeNull();
    expect(shareFromPercent("")).toBeNull();
  });

  it("se relit comme elle a été saisie", () => {
    expect(shareField(0.5)).toBe("50");
    expect(shareField(0.125)).toBe("12,5");
    expect(shareField(0.33)).toBe("33");
    expect(shareField(1)).toBe("100");
    expect(shareFromPercent(shareField(0.125))).toBe(0.125);
  });

  it("propose la moitié pour un bien commun, le tout pour un bien à soi", () => {
    expect(defaultShare(true)).toBe(0.5);
    expect(defaultShare(false)).toBe(1);
  });
});

describe("genres de bien", () => {
  it("range les biens avant les parts, et « autre » à la fin", () => {
    const groups = PROPERTY_KIND_IDS.map((k) => PROPERTY_KIND_INFO[k].group);
    expect(groups.join(" ")).toMatch(/^(bien )+(parts )+autre$/);
    // Les genres déjà en service gardent leur identifiant : une fiche existante ne change pas de genre.
    expect(PROPERTY_KIND_IDS).toEqual(expect.arrayContaining(["residence_principale", "residence_secondaire", "locatif", "sci", "autre"]));
  });

  it("reconnaît les parts : SCPI, OPCI, financement participatif, groupement foncier", () => {
    expect(PROPERTY_KIND_IDS.filter(isShares)).toEqual(["scpi", "opci", "crowdfunding", "groupement"]);
    expect(isShares("locatif")).toBe(false);
    // Le bien que détient une SCI reste un bien : sa fiche garde sa commune, sa surface et sa part en pourcentage.
    expect(isShares("sci")).toBe(false);
    expect(PROPERTY_KIND_INFO.sci.group).toBe("bien");
    // Un genre venu d'un acte lu, inconnu de la liste : ni parts, ni revenu proposé.
    expect(isShares("appartement")).toBe(false);
    expect(canEarn("appartement")).toBe(false);
  });

  it("propose un revenu à ce qui peut en rapporter", () => {
    expect(PROPERTY_KIND_IDS.filter(canEarn)).toEqual(["locatif", "local", "parking", "sci", "scpi", "opci", "crowdfunding", "groupement"]);
  });

  it("montre ce qu'un bien rapporte : un bien loué toujours, un autre dès qu'un revenu est connu", () => {
    expect(earns("locatif", null)).toBe(true);
    expect(earns("scpi", 42.5)).toBe(true);
    expect(earns("scpi", null)).toBe(false);
    expect(earns("sci", 0)).toBe(false);
    // La base rend parfois un décimal écrit en texte.
    expect(earns("parking", "65.00")).toBe(true);
    expect(earns("residence_principale", null)).toBe(false);
    // Un bien détenu en SCI et loué montre son loyer ; une résidence qui fut une location ne montre plus le sien,
    // que sa feuille ne propose pas — ni un genre inconnu, lu dans un acte.
    expect(earns("sci", 900)).toBe(true);
    expect(earns("residence_principale", 850)).toBe(false);
    expect(earns("appartement", 850)).toBe(false);
  });
});

describe("une quote-part écrite en fraction, comme dans un acte", () => {
  it("se lit comme un pourcentage", () => {
    expect(shareFromPercent("1/2")).toBe(0.5);
    expect(shareFromPercent("1/3")).toBe(0.333333333333);
    expect(shareFromPercent(" 2 / 3 ")).toBe(0.666666666667);
    expect(shareFromPercent("3/4")).toBe(0.75);
    expect(shareFromPercent("1/1")).toBe(1);
    expect(shareFromPercent("12,5/100")).toBe(0.125);
  });

  it("n'est pas une part au-delà du tout, ni sans dénominateur", () => {
    expect(shareFromPercent("3/2")).toBeNull();
    expect(shareFromPercent("1/0")).toBeNull();
    expect(shareFromPercent("0/3")).toBeNull();
    expect(shareFromPercent("1/")).toBeNull();
    expect(shareFromPercent("/3")).toBeNull();
    expect(shareFromPercent("1/2/3")).toBeNull();
    expect(shareFromPercent("-1/3")).toBeNull();
  });

  it("celles que l'écran propose sont toutes des parts, et se relisent telles qu'elles sont gardées", () => {
    for (const f of COMMON_SHARES) {
      const share = shareFromPercent(f);
      expect(share).not.toBeNull();
      expect(shareFromPercent(shareField(share!))).toBe(share);
    }
    // Le champ porte la moitié en pourcentage, un tiers en fraction : « 66,67 » ne dirait plus deux tiers.
    expect(COMMON_SHARES.map((f) => shareField(shareFromPercent(f)!))).toEqual(["50", "1/3", "25", "2/3", "75"]);
  });
});

describe("une part gardée sans perdre un tiers", () => {
  const TIERS = 0.333333333333;

  it("compte le tiers d'un bien pour le tiers de sa valeur, au centime", () => {
    const cents = (v: number) => Math.round(v * 100) / 100;
    expect(cents(300_000 * shareFromPercent("1/3")!)).toBe(100_000);
    expect(cents(300_000 * shareFromPercent("2/3")!)).toBe(200_000);
    expect(cents(1_000_000 * shareFromPercent("1/7")!)).toBe(142_857.14);
    expect(cents(123_456_789 * shareFromPercent("1/3")!)).toBe(41_152_263);
    // À quatre décimales, le même tiers perdait dix unités.
    expect(cents(300_000 * 0.3333)).toBe(99_990);
  });

  it("prend pour sa fraction un pourcentage qui n'en est que l'arrondi, ou la troncature", () => {
    for (const text of ["33,33", "33,33 %", "33,3", "33,333", "33,3333"]) expect(shareFromPercent(text)).toBe(TIERS);
    for (const text of ["66,67", "66,66", "66,7", "66,6"]) expect(shareFromPercent(text)).toBe(0.666666666667);
    expect(shareFromPercent("16,67")).toBe(shareFromPercent("1/6"));
    expect(shareFromPercent("16,66")).toBe(shareFromPercent("1/6"));
    expect(shareFromPercent("14,29")).toBe(shareFromPercent("1/7"));
    expect(shareFromPercent("11,11")).toBe(shareFromPercent("1/9"));
    expect(shareFromPercent("9,09")).toBe(shareFromPercent("1/11"));
    expect(shareFromPercent("8,33")).toBe(shareFromPercent("1/12"));
    expect(shareFromPercent("41,67")).toBe(shareFromPercent("5/12"));
  });

  it("garde telle quelle une part qui n'est l'arrondi d'aucune fraction simple", () => {
    expect(shareFromPercent("33")).toBe(0.33);
    expect(shareFromPercent("33,34")).toBe(0.3334);
    expect(shareFromPercent("33,32")).toBe(0.3332);
    // À une décimale, seul un tiers se reconnaît : « 16,7 » reste 16,7 %.
    expect(shareFromPercent("16,7")).toBe(0.167);
    expect(shareFromPercent("14,3")).toBe(0.143);
    expect(shareFromPercent("12,345")).toBe(0.12345);
    // Une fraction qui n'est pas de la liste se garde entière, écrite en fraction.
    expect(shareFromPercent("1/24")).toBe(0.041666666667);
    expect(shareFromPercent("4,17")).toBe(0.0417);
    expect(shareFromPercent("1/32")).toBe(0.03125);
  });

  it("rend à sa fraction une part qui arrive arrondie — d'un assistant, d'un écran d'avant", () => {
    expect(exactShare(0.3333)).toBe(TIERS);
    expect(exactShare(0.333)).toBe(TIERS);
    expect(exactShare(0.33333)).toBe(TIERS);
    expect(exactShare(1 / 3)).toBe(TIERS);
    expect(exactShare(0.6667)).toBe(0.666666666667);
    expect(exactShare(0.1667)).toBe(0.166666666667);
    expect(exactShare(TIERS)).toBe(TIERS);
    for (const whole of [0, 0.5, 0.25, 0.6, 0.4, 0.125, 0.33, 0.3334, 1]) expect(exactShare(whole)).toBe(whole);
  });

  it("ne confond jamais deux fractions, et ne touche à aucune part qui tombe juste", () => {
    const list = roundedShares();
    // Chaque part reconnue est l'arrondi ou la troncature d'une seule fraction de la liste, à quatre décimales au plus.
    for (const [from, to] of list) {
      const of = EXACT_DENOMINATORS.flatMap((d) => Array.from({ length: d - 1 }, (_, i) => (i + 1) / d)).filter((f) => Math.abs(f - from) < 0.001);
      expect(new Set(of.map((f) => f.toFixed(SHARE_DECIMALS))).size, String(from)).toBe(1);
      expect(to.toFixed(SHARE_DECIMALS)).toBe(of[0].toFixed(SHARE_DECIMALS));
      expect(Math.abs(to - from)).toBeLessThan(0.001);
    }
    expect(list.map(([from]) => from)).toEqual(expect.arrayContaining([0.3333, 0.333, 0.6667, 0.6666, 0.1667, 0.1429, 0.0833, 0.9167]));
    // La moitié, le quart, le huitième, le cinquième : jamais.
    for (const [from] of list) expect([2, 4, 5, 8, 10, 16, 20, 25].some((d) => Number.isInteger(Math.round(from * d * 1e6) / 1e6))).toBe(false);
  });

  it("écrit dans son champ une part que deux décimales ne disent pas, par sa fraction", () => {
    expect(shareField(TIERS)).toBe("1/3");
    expect(shareField(0.666666666667)).toBe("2/3");
    expect(shareField(shareFromPercent("5/12")!)).toBe("5/12");
    expect(shareField(shareFromPercent("1/24")!)).toBe("1/24");
    expect(shareField(0.03125)).toBe("1/32");
    // Une part d'avant, restée à quatre décimales, garde son pourcentage — que la saisie relit comme un tiers.
    expect(shareField(0.3333)).toBe("33,33");
    expect(shareFromPercent(shareField(0.3333))).toBe(TIERS);
    // Ni fraction simple, ni deux décimales : le pourcentage entier.
    expect(shareField(0.12345)).toBe("12,345");
    expect(fractionOf(0.75)).toEqual([3, 4]);
    expect(fractionOf(0.12345)).toBeNull();
  });

  it("relit dans son champ toute part telle qu'elle est gardée", () => {
    for (let d = 2; d <= 48; d++) for (let n = 1; n < d; n++) {
      const share = shareFromPercent(`${n}/${d}`)!;
      expect(shareFromPercent(shareField(share)), `${n}/${d}`).toBe(share);
    }
    for (let digits = 1; digits <= 10000; digits += 7) expect(shareFromPercent(shareField(digits / 10000)), String(digits)).toBe(exactShare(digits / 10000));
  });

  it("la migration rend à leur fraction les parts déjà enregistrées, par la même liste", () => {
    const sql = readFileSync(new URL("../../drizzle/0052_parts_exactes.sql", import.meta.url), "utf8");
    const expected = roundedShares().map(([from, to]) => `WHEN ${from} THEN ${to.toFixed(SHARE_DECIMALS)}`);
    for (const table of ["assets", "loans", "asset_shares", "loan_shares"]) {
      expect(sql).toContain(`ALTER TABLE \`${table}\` MODIFY COLUMN \`share\` decimal(${SHARE_DECIMALS + 1},${SHARE_DECIMALS})`);
      const update = sql.split("--> statement-breakpoint").find((s) => s.includes(`UPDATE \`${table}\` SET`));
      expect(update, table).toBeDefined();
      expect([...update!.matchAll(/WHEN [\d.]+ THEN [\d.]+/g)].map((m) => m[0])).toEqual(expected);
      expect(update).toContain(`WHERE \`share\` IN (${roundedShares().map(([from]) => from).join(", ")})`);
    }
  });
});

describe("une part dite en pourcentage", () => {
  it("garde les décimales d'un tiers, dans les nombres du français", () => {
    expect(sharePercent(0.333333333333)).toBe("33,33");
    expect(sharePercent(0.666666666667)).toBe("66,67");
    expect(sharePercent(0.3333)).toBe("33,33");
    expect(sharePercent(0.1667)).toBe("16,67");
  });

  it("n'écrit pas de décimales à une part ronde", () => {
    expect(sharePercent(0.5)).toBe("50");
    expect(sharePercent(1)).toBe("100");
    expect(sharePercent(0.125)).toBe("12,5");
  });
});

describe("comment un bien est détenu", () => {
  const estate = { estate: true, shared: false };
  it("en entier dès que la part est le tout, à qui qu'il soit", () => {
    expect(holding({ ...estate, share: 1 })).toBe("entier");
    expect(holding({ estate: true, shared: true, share: 1 })).toBe("entier");
  });

  it("commun au foyer, ou en indivision avec quelqu'un qui n'en est pas", () => {
    expect(holding({ estate: true, shared: true, share: 0.5 })).toBe("commun");
    expect(holding({ ...estate, share: 0.3333 })).toBe("indivision");
    expect(holding({ ...estate, share: 0.5, kind: "residence_principale" })).toBe("indivision");
    expect(holding({ ...estate, share: 0.5, kind: "appartement" })).toBe("indivision");
  });

  it("des parts, ou un placement tenu en partie, ne sont pas une indivision", () => {
    expect(holding({ ...estate, share: 0.3, kind: "sci" })).toBe("partie");
    expect(holding({ ...estate, share: 0.5, kind: "scpi" })).toBe("partie");
    expect(holding({ estate: false, shared: false, share: 0.5 })).toBe("partie");
    // Commun au foyer, des parts restent communes.
    expect(holding({ estate: true, shared: true, share: 0.5, kind: "sci" })).toBe("commun");
  });

  it("un bien qu'une société détient : celui d'une SCI, les parts d'un fonds — et aucun autre", () => {
    for (const kind of PROPERTY_KIND_IDS) expect(heldByCompany(kind)).toBe(kind === "sci" || isShares(kind));
    expect(PROPERTY_KIND_IDS.filter(heldByCompany)).toEqual(["sci", "scpi", "opci", "crowdfunding", "groupement"]);
    expect(heldByCompany(null)).toBe(false);
    expect(heldByCompany("ailleurs")).toBe(false);
  });

  it("chaque détention que l'écran nomme a son nom", () => {
    expect(Object.keys(HOLDING_LABELS).sort()).toEqual(["commun", "entier", "indivision"]);
  });
});

describe("ce qui revient au membre d'un bien", () => {
  it("sa quote-part de la valeur, du loyer et des charges", () => {
    const m = memberPart({ value: 300_000, share: 0.3333, rent: 900, charges: 90, loans: [] });
    expect(m).toEqual({ value: 99_990, full: 99_990, debt: 0, equity: 99_990, monthlyLoans: 0, rent: 299.97, monthlyCashflow: 269.97 });
  });

  it("de chaque crédit, la part que ce crédit porte — pas celle du bien", () => {
    // Un tiers du bien, acheté par un crédit pris seul : tout le crédit est dû.
    const m = memberPart({ value: 300_000, share: 0.3333, rent: null, charges: null, loans: [{ remaining: 60_000, monthly: 500, share: 1 }] });
    expect(m.debt).toBe(60_000);
    expect(m.equity).toBe(39_990);
    expect(m.monthlyLoans).toBe(500);
    expect(m.rent).toBeNull();
    expect(m.monthlyCashflow).toBeNull();
  });

  it("un bien et son crédit pris à deux : la moitié de tout", () => {
    const m = memberPart({ value: 350_000, share: 0.5, rent: 0, charges: null, loans: [{ remaining: 180_000, monthly: 1_100, share: 0.5 }] });
    expect(m).toEqual({ value: 175_000, full: 175_000, debt: 90_000, equity: 85_000, monthlyLoans: 550, rent: 0, monthlyCashflow: -550 });
  });

  it("la dette est la somme des parts de chaque crédit, chacune arrondie : le compte du patrimoine, au centime", () => {
    // Trois crédits pour moitié : 500,01 + 1 000,01 + 1 500,01. Arrondie d'un bloc, la somme rendait 3 000,02 — un
    // centime de moins que le patrimoine, qui arrondit la part de chaque crédit.
    const m = memberPart({ value: null, share: 0.5, rent: null, charges: null, loans: [1000.01, 2000.01, 3000.01].map((remaining) => ({ remaining, monthly: null, share: 0.5 })) });
    expect(m.debt).toBe(3000.03);
  });

  it("un crédit dont la part n'est pas dite prend celle du bien", () => {
    const m = memberPart({ value: 200_000, share: 0.5, rent: null, charges: null, loans: [{ remaining: 100_000, monthly: 800 }] });
    expect(m.debt).toBe(50_000);
    expect(m.monthlyLoans).toBe(400);
  });

  it("en nue-propriété : la valeur du droit, celle de la pleine propriété à côté, et aucun loyer", () => {
    // Un tiers en indivision, nue-propriété comptée à 60 % : le loyer va à l'usufruitier, le crédit reste dû.
    const m = memberPart({ value: 300_000, share: 0.3333, rent: 900, charges: 90, loans: [{ remaining: 20_000, monthly: 200, share: 1 }], right: { kind: "nue", rate: 0.6 } });
    expect(m).toEqual({ value: 59_994, full: 99_990, debt: 20_000, equity: 39_994, monthlyLoans: 200, rent: null, monthlyCashflow: null });
  });

  it("en usufruit : la valeur du droit, et le loyer", () => {
    const m = memberPart({ value: 200_000, share: 1, rent: 800, charges: 100, loans: [], right: { kind: "usufruit", rate: 0.4 } });
    expect(m).toEqual({ value: 80_000, full: 200_000, debt: 0, equity: 80_000, monthlyLoans: 0, rent: 800, monthlyCashflow: 700 });
  });

  it("en pleine propriété, dite ou non : rien ne change", () => {
    const sans = memberPart({ value: 200_000, share: 0.5, rent: 800, charges: 100, loans: [] });
    expect(memberPart({ value: 200_000, share: 0.5, rent: 800, charges: 100, loans: [], right: { kind: "pleine", rate: 1 } })).toEqual(sans);
    expect(memberPart({ value: 200_000, share: 0.5, rent: 800, charges: 100, loans: [], right: null })).toEqual(sans);
  });

  it("un usufruit éteint ne vaut plus rien, et la nue-propriété vaut le bien", () => {
    expect(memberPart({ value: 200_000, share: 1, rent: null, charges: null, loans: [], right: { kind: "usufruit", rate: 0 } }).value).toBe(0);
    expect(memberPart({ value: 200_000, share: 1, rent: null, charges: null, loans: [], right: { kind: "nue", rate: 1 } }).value).toBe(200_000);
  });

  it("sans valeur connue, ni valeur ni équité", () => {
    const m = memberPart({ value: null, share: 0.5, rent: null, charges: null, loans: [{ remaining: 10_000, monthly: null, share: 1 }] });
    expect(m.value).toBeNull();
    expect(m.equity).toBeNull();
    expect(m.debt).toBe(10_000);
  });

  it("se dit dès que le bien, ou un de ses crédits, n'est pas compté en entier", () => {
    expect(partShown(1, [])).toBe(false);
    expect(partShown(1, [{ remaining: 1, monthly: null, share: 1 }])).toBe(false);
    expect(partShown(0.5, [])).toBe(true);
    expect(partShown(1, [{ remaining: 1, monthly: null, share: 0.5 }])).toBe(true);
    // Un droit démembré se dit aussi, même pour un bien à soi en entier.
    expect(partShown(1, [], "nue")).toBe(true);
    expect(partShown(1, [], "usufruit")).toBe(true);
    expect(partShown(1, [], "pleine")).toBe(false);
    // Une part qui n'est pas dite ne fait rien montrer.
    expect(partShown(1, [{ remaining: 1, monthly: null }])).toBe(false);
  });
});
