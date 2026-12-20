import { describe, expect, it } from "vitest";
import { anchoredForm, finder, formFound, groupByForm, lineForms, ownForm, plainForm, reading, strongest } from "./debit-forms.ts";

// Le même prêt, écrit par deux sources : la référence du créancier pour libellé, puis l'intitulé de la banque.
const LOAN = ownForm("4410873 Ech0000012 Prt20260105");
const before = (rang: string, day: string) => ({ label: `4410873 Ech${rang} Prt${day}` });
const after = (rang: string, day: string) => ({ label: "Prlv Sepa Banque Du Ponant", bank_label: `PRLV SEPA BANQUE DU PONANT\n5500001\n4410873ECH${rang}PRT${day}\nRUM PONANT0000001` });

describe("lineForms", () => {
  it("écrit une ligne comme un libellé : ponctuation en espaces, minuscules", () => {
    expect(lineForms("--512340--4600000000000000000000001")).toEqual(["512340 4600000000000000000000001"]);
    expect(lineForms("PRLV SEPA OUEST-TELECOM")).toEqual(["prlv sepa ouest telecom"]);
  });

  it("coupe aussi une référence écrite d'un bloc, là où une lettre suit un chiffre", () => {
    expect(lineForms("4410873ECH0000012PRT20260105")).toEqual(["4410873ech0000012prt20260105", "4410873 ech0000012 prt20260105"]);
    expect(lineForms("07720N2200000000000001")).toEqual(["07720n2200000000000001", "07720 n2200000000000001"]);
    expect(lineForms("NANTSEPA-0041K7QRSTUV")).toEqual(["nantsepa 0041k7qrstuv", "nantsepa 0041 k7 qrstuv"]);
  });

  it("ne rend rien d'une ligne sans lettre ni chiffre, et borne ce qu'elle lit", () => {
    expect(lineForms(" --- ")).toEqual([]);
    expect(lineForms("a".repeat(5000))[0]).toHaveLength(200);
  });
});

describe("anchoredForm", () => {
  it("demande deux signes écrits en toutes lettres", () => {
    expect(anchoredForm(LOAN)).toBe(true);
    expect(anchoredForm("^512340 +[0-9]{25}$")).toBe(true);
    expect(anchoredForm("^[0-9]{18} +222$")).toBe(true);
    expect(anchoredForm("^prlv +sepa +ouest +telecom$")).toBe(true);
  });

  it("refuse une forme faite seulement de nombres, ou d'une seule lettre", () => {
    expect(anchoredForm("^[0-9]{11}$")).toBe(false);
    expect(anchoredForm("^[0-9]{12} +[0-9]{16}$")).toBe(false);
    expect(anchoredForm("^n[0-9]+$")).toBe(false);
    expect(anchoredForm("^\\d+ +\\w+$")).toBe(false);
  });
});

describe("plainForm", () => {
  it("admet les formes que Pécule écrit d'un libellé", () => {
    for (const label of ["4410873 Ech0000012 Prt20260105", "512340 4600000000000000000000001", "Prlv Sepa Ouest-Telecom", "Nantsepa 0041 K7 Qrstuv", "Abonnement (2/3) *Box+ 12a34 n°7", "440100000000000001 222"])
      expect(plainForm(ownForm(label)), label).toBe(true);
    expect(plainForm("prlv sepa eau de nantes")).toBe(true);
    expect(plainForm("^n[0-9]+ [0-9]{4}\\.pdf$")).toBe(true);
  });

  it("refuse un choix, un joker, un groupe, une classe abrégée ou écrite à la main", () => {
    for (const regex of ["^prlv +sepa +(salle|club)$", "^prlv.*sport$", "^(a+)+$", "^([a-z ]+)+#$", "^\\d+ +abc$", "^[a-z]+ +sport$", "^abc|def$", "^abc?$", "^ab{2,}$", "^a\\1$", "^abc$$"])
      expect(plainForm(regex), regex).toBe(false);
  });

  it("refuse deux suites sans borne qui se disputeraient les mêmes signes", () => {
    expect(plainForm("^[0-9]+[0-9]+ +abc$")).toBe(false);
    expect(plainForm("^ab[0-9]+7$")).toBe(false);
    expect(plainForm("^ab + +cd$")).toBe(false);
    expect(plainForm("^ab +  cd$")).toBe(false);
    // Une suite bornée puis une suite sans borne, ou une espace puis plusieurs, se lisent d'une seule façon.
    expect(plainForm("^[0-9]{4}[0-9]+ +abc$")).toBe(true);
    expect(plainForm("^ab  +cd$")).toBe(true);
  });

  it("une forme refusée n'est jamais jouée : elle ne trouve rien, même là où elle se lirait", () => {
    expect(formFound("^prlv +sepa +(salle|club) +de +sport$", { label: "Prlv Sepa Salle De Sport" })).toBeNull();
    const started = Date.now();
    expect(formFound("^([a-z ]+)+#$", { label: "prlv sepa banque du ponant et de la loire atlantique" })).toBeNull();
    expect(Date.now() - started).toBeLessThan(200);
  });

  it("lit sans égard à la casse, comme la base", () => {
    expect(formFound("^PRLV +SEPA +Ouest +Telecom$", { label: "Prlv Sepa Ouest Telecom" })).toBe("reference");
  });
});

describe("formFound", () => {
  it("lit la forme dans le libellé, comme avant", () => {
    expect(formFound(LOAN, before("0000013", "20260205"))).toBe("reference");
    expect(formFound(LOAN, { label: "  4410873 ECH0000013 PRT20260205 " })).toBe("reference");
    expect(formFound(LOAN, { label: "Prlv Sepa Ouest Telecom" })).toBeNull();
  });

  it("la lit dans la référence que la banque garde dans son libellé entier", () => {
    expect(formFound(LOAN, after("0000014", "20260305"))).toBe("reference");
    expect(formFound("^512340 +[0-9]{25}$", { label: "Prlv Sepa Ouest Telecom", bank_label: "PRLV SEPA Ouest Telecom\nOuest HautDebit 1500000001\n--512340--4600000000000000000000002\nRUM 40000001" })).toBe("reference");
    expect(formFound("^07720 +n[0-9]+$", { label: "Prlv Sepa Mobile Atlantique", bank_label: "PRLV SEPA MOBILE ATLANTIQUE\nVotre abonnement mobile\n07720N2200000000000001" })).toBe("reference");
    expect(formFound("^[0-9]{12} +pretlog$", { label: "Prlv Sepa Logement Services", bank_label: "PRLV SEPA LOGEMENT SERVICES\n000030000001PRETLOG\n2600000000000001" })).toBe("reference");
  });

  it("distingue l'intitulé de la banque de la référence du créancier", () => {
    const headline = "^prlv +sepa +banque +du +ponant$";
    // Le libellé est l'intitulé : la forme y désigne le créancier, pas le contrat.
    expect(formFound(headline, after("0000014", "20260305"))).toBe("intitule");
    // Le libellé est la référence, l'intitulé est dans le libellé entier de la banque.
    expect(formFound(headline, { ...before("0000011", "20251205"), bank_label: "PRLV SEPA BANQUE DU PONANT" })).toBe("intitule");
    expect(formFound(LOAN, { ...before("0000011", "20251205"), bank_label: "PRLV SEPA BANQUE DU PONANT" })).toBe("reference");
    // Sans libellé de banque, rien ne dit que le libellé est un intitulé.
    expect(formFound(headline, { label: "Prlv Sepa Banque Du Ponant" })).toBe("reference");
  });

  it("ne cherche pas dans les lignes une forme faite seulement de nombres", () => {
    const client = { label: "Prlv Sepa Eaux De Loire", bank_label: "PRLV SEPA EAUX DE LOIRE\nFacture 26\n44000000001" };
    expect(formFound("^[0-9]{11}$", client)).toBeNull();
    expect(formFound("^[0-9]{11}$", { label: "44000000001" })).toBe("reference");
  });

  it("ne s'arrête pas sur une forme que JavaScript ne sait pas lire", () => {
    expect(formFound("^[[:alpha:]]+(", { label: "abc" })).toBeNull();
    expect(finder("(")(reading({ label: "abc" }))).toBeNull();
  });

  it("ne lit qu'un nombre borné de lignes", () => {
    const long = { label: "Prlv Sepa Banque Du Ponant", bank_label: ["PRLV SEPA BANQUE DU PONANT", ...Array.from({ length: 30 }, () => "TEXTE"), "4410873ECH0000014PRT20260305"].join("\n") };
    expect(formFound(LOAN, long)).toBeNull();
  });
});

describe("strongest", () => {
  it("retient la référence avant l'intitulé", () => {
    const hits = [
      { id: 1, found: "intitule" as const },
      { id: 2, found: "reference" as const },
      { id: 3, found: null },
    ];
    expect(strongest(hits).map((h) => h.id)).toEqual([2]);
    expect(strongest(hits.filter((h) => h.id !== 2)).map((h) => h.id)).toEqual([1]);
    expect(strongest([{ found: null }])).toEqual([]);
  });
});

describe("groupByForm", () => {
  const telecomBefore = { label: "512340 4600000000000000000000001" };
  const telecomAfter = { label: "Prlv Sepa Ouest Telecom", bank_label: "PRLV SEPA Ouest Telecom\n--512340--4600000000000000000000002" };

  it("garde un même contrat dans une seule série d'une source à l'autre", () => {
    const rows = [before("0000011", "20251205"), before("0000012", "20260105"), after("0000013", "20260205"), telecomBefore, telecomAfter];
    const groups = groupByForm(rows);
    expect([...groups.keys()]).toEqual([LOAN, ownForm(telecomBefore.label)]);
    expect(groups.get(LOAN)).toHaveLength(3);
  });

  it("laisse à sa forme un débit dont la référence n'est celle d'aucun autre", () => {
    const alone = { label: "Prlv Sepa Mutuelle De L Ouest", bank_label: "PRLV SEPA MUTUELLE DE L OUEST\nCOTISATION 0000001\nRUM M12" };
    const groups = groupByForm([before("0000011", "20251205"), alone]);
    expect([...groups.keys()]).toEqual([LOAN, ownForm(alone.label)]);
  });

  it("ne réunit pas deux contrats d'un même créancier par son seul intitulé", () => {
    // Deux impôts du même créancier : même intitulé, références de formes différentes.
    const land = { label: "440100000000000001 222", bank_label: "PRLV SEPA TRESOR PUBLIC\n440100000000000001 222" };
    const income = { label: "44000000001", bank_label: "PRLV SEPA TRESOR PUBLIC\n44000000001" };
    const landAfter = { label: "Prlv Sepa Tresor Public", bank_label: "PRLV SEPA TRESOR PUBLIC\n440100000000000001 222\nECH2600000000000001 IMPOT" };
    const incomeAfter = { label: "Prlv Sepa Tresor Public", bank_label: "PRLV SEPA TRESOR PUBLIC\nSOLDE IMPOT\n44000000001" };
    const groups = groupByForm([land, income, landAfter, incomeAfter]);
    expect(groups.get(ownForm(land.label))).toEqual([land, landAfter]);
    expect(groups.get(ownForm(income.label))).toEqual([income]);
    expect(groups.get(ownForm(incomeAfter.label))).toEqual([incomeAfter]);
  });

  it("range d'abord sous la forme d'un engagement, la référence avant l'intitulé", () => {
    const headline = "^prlv +sepa +banque +du +ponant$";
    const rows = [before("0000011", "20251205"), after("0000013", "20260205")];
    // Un engagement relié à l'intitulé, un autre à la référence : la référence l'emporte.
    expect([...groupByForm(rows, [headline, LOAN]).keys()]).toEqual([LOAN]);
    // Relié au seul intitulé, l'ancien débit le rejoint par le libellé entier de la banque.
    const old = { ...before("0000011", "20251205"), bank_label: "PRLV SEPA BANQUE DU PONANT" };
    expect([...groupByForm([old, after("0000013", "20260205")], [headline]).keys()]).toEqual([headline]);
  });

  it("ne change rien quand aucune opération ne porte de libellé de banque", () => {
    const rows = [before("0000011", "20251205"), telecomBefore, { label: "Prlv Sepa Ouest Telecom" }];
    expect([...groupByForm(rows).keys()]).toEqual([LOAN, ownForm(telecomBefore.label), ownForm("Prlv Sepa Ouest Telecom")]);
  });
});
