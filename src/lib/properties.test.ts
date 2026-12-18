import { describe, expect, it } from "vitest";
import { COMMON_SHARES, HOLDING_LABELS, PROPERTY_KIND_IDS, PROPERTY_KIND_INFO, canEarn, defaultShare, earns, holding, isShares, memberPart, partShown, percentOfShare, shareFromPercent, sharePercent } from "./properties.ts";

describe("part d'un bien ou d'un crédit", () => {
  it("se saisit en pourcentage et se garde entre 0 et 1", () => {
    expect(shareFromPercent("50")).toBe(0.5);
    expect(shareFromPercent("33,33 %")).toBe(0.3333);
    expect(shareFromPercent("100")).toBe(1);
    // Ni zéro, ni plus que le tout, ni un texte.
    expect(shareFromPercent("0")).toBeNull();
    expect(shareFromPercent("120")).toBeNull();
    expect(shareFromPercent("la moitié")).toBeNull();
    expect(shareFromPercent("")).toBeNull();
  });

  it("se relit comme elle a été saisie", () => {
    expect(percentOfShare(0.5)).toBe("50");
    expect(percentOfShare(0.3333)).toBe("33,33");
    expect(percentOfShare(1)).toBe("100");
    expect(shareFromPercent(percentOfShare(0.3333))).toBe(0.3333);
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
    expect(shareFromPercent("1/3")).toBe(0.3333);
    expect(shareFromPercent(" 2 / 3 ")).toBe(0.6667);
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
      expect(shareFromPercent(percentOfShare(share!))).toBe(share);
    }
    expect(percentOfShare(shareFromPercent("2/3")!)).toBe("66,67");
  });
});

describe("une part dite en pourcentage", () => {
  it("garde les décimales d'un tiers, dans les nombres du français", () => {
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
