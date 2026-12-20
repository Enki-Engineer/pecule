import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MASK, MAX_FACTS, indexed, redact, remasked } from "./redact.ts";

describe("redact", () => {
  it("masque IBAN, Sécurité sociale, n° fiscal, numéros longs et adresses crypto", () => {
    expect(redact("IBAN FR76 3000 4000 0312 3456 7890 143 ici")).toBe(`IBAN ${MASK} ici`);
    expect(redact("NIR 1 85 07 75 123 456 78.")).toBe(`NIR ${MASK}.`);
    expect(redact("n° fiscal 12 34 567 890 123")).toBe(`n° fiscal ${MASK}`);
    expect(redact("compte 30000000001 SCI")).toBe(`compte ${MASK} SCI`);
    expect(redact("Ledger 0x52908400098527886E0F7030069857D2E4169EE7")).toBe(`Ledger ${MASK}`);
    expect(redact("erd1qqqqqqqqqqqqqpgqd77fnev2sthnczp2lnfx0y5jdycynjfhzzgq6p3rax")).toBe(MASK);
  });

  it("laisse intacts montants, dates, téléphones et années", () => {
    const t = "Loyer 750 € depuis le 18/06/2024, tél. 06 12 34 56 78, TF 2025 = 1 138 €, 330 000 €, années 2024-2025";
    expect(redact(t)).toBe(t);
  });
});

/* Valeurs fictives : l'IBAN d'exemple des documentations, un numéro long tiré au hasard. */
const IBAN = "FR76 3000 4000 0312 3456 7890 143";
const LONG = "40028922110";

describe("indexed", () => {
  it("masque le résumé, la valeur de chaque fait et le texte ; le libellé d'un fait reste", () => {
    const kept = indexed({ summary: `Mandat sur le compte ${IBAN}.`, facts: [{ label: "IBAN du mandat", value: IBAN }, { label: "Mensualité", value: "60 €" }], text: `Titulaire Alex Martin\nIBAN ${IBAN}\nPoint de livraison ${LONG}` }, 1000);
    expect(kept.summary).toBe(`Mandat sur le compte ${MASK}.`);
    expect(JSON.parse(kept.facts!)).toEqual([{ label: "IBAN du mandat", value: MASK }, { label: "Mensualité", value: "60 €" }]);
    expect(kept.text).toBe(`Titulaire Alex Martin\nIBAN ${MASK}\nPoint de livraison ${MASK}`);
  });

  it("rend nul ce qui manque, et ne garde que les premiers faits", () => {
    expect(indexed({}, 100)).toEqual({ summary: null, facts: null, text: null });
    expect(indexed({ summary: null, facts: [], text: null }, 100)).toEqual({ summary: null, facts: null, text: null });
    const many = Array.from({ length: MAX_FACTS + 5 }, (_, i) => ({ label: `Fait ${i}`, value: String(i) }));
    expect(JSON.parse(indexed({ facts: many }, 100).facts!)).toHaveLength(MAX_FACTS);
  });

  it("masque avant de couper : un identifiant à cheval sur la coupe ne reste pas à moitié", () => {
    const text = `Compte ${IBAN} à Nantes`;
    // Coupé d'abord à vingt signes, le texte garderait le début de l'IBAN.
    expect(text.slice(0, 20)).toContain("FR76 3000");
    expect(indexed({ text }, 20).text).toBe(`Compte ${MASK} à Na`);
  });
});

describe("remasked", () => {
  it("ne rend rien quand le document est déjà masqué, ou n'a rien de sensible", () => {
    expect(remasked({ summary: null, facts: null, text: null })).toBeNull();
    expect(remasked({ summary: "Contrat d'énergie du logement de Nantes.", facts: JSON.stringify([{ label: "Mensualité", value: "60 €" }]), text: "Loyer 750 € depuis le 18/06/2024." })).toBeNull();
    expect(remasked({ summary: `Compte ${MASK}`, facts: JSON.stringify([{ label: "IBAN", value: MASK }]), text: `IBAN ${MASK}` })).toBeNull();
  });

  it("masque ce qui était resté en clair, et laisse le reste tel qu'il est écrit", () => {
    // Des faits écrits avec des espaces : sans valeur à masquer, ils ne sont pas récrits.
    const facts = '[ { "label": "Mensualité", "value": "60 €" } ]';
    expect(remasked({ summary: "Sans rien de sensible.", facts, text: `IBAN ${IBAN}` })).toEqual({ summary: "Sans rien de sensible.", facts, text: `IBAN ${MASK}` });
    const next = remasked({ summary: `Compte ${LONG}`, facts: JSON.stringify([{ label: "IBAN", value: IBAN }, { label: "Formule", value: "Essentielle" }]), text: null });
    expect(next?.summary).toBe(`Compte ${MASK}`);
    expect(JSON.parse(next!.facts!)).toEqual([{ label: "IBAN", value: MASK }, { label: "Formule", value: "Essentielle" }]);
    expect(next?.text).toBeNull();
  });

  it("se rejoue sans rien changer : ce qu'elle rend est déjà masqué", () => {
    const once = remasked({ summary: `Compte ${IBAN}`, facts: JSON.stringify([{ label: "N° fiscal", value: "12 34 567 890 123" }]), text: `Point de livraison ${LONG}` })!;
    expect(remasked(once)).toBeNull();
  });

  it("masque comme un texte des faits qui ne sont pas une liste lisible", () => {
    expect(remasked({ summary: null, facts: `IBAN ${IBAN}`, text: null })?.facts).toBe(`IBAN ${MASK}`);
    expect(remasked({ summary: null, facts: JSON.stringify({ iban: IBAN }), text: null })?.facts).toBe(JSON.stringify({ iban: MASK }));
    // Une entrée qui n'est pas un fait est gardée telle quelle.
    expect(JSON.parse(remasked({ summary: null, facts: JSON.stringify([null, { label: "IBAN", value: IBAN }]), text: null })!.facts!)).toEqual([null, { label: "IBAN", value: MASK }]);
  });
});

describe("ce qui s'écrit au coffre", () => {
  /** Les instructions SQL d'un fichier qui écrivent le résumé, les faits ou le texte d'un document. */
  const writes = (source: string) =>
    [...source.matchAll(/(UPDATE documents SET|INSERT INTO documents \()([^"`]*)/g)].filter(([, verb, rest]) =>
      verb.startsWith("INSERT") ? /\b(summary|facts|content_text)\b/.test(rest.split(")")[0]) : /\b(summary|facts|content_text) = /.test(rest.split(" WHERE ")[0]),
    );

  it("le résumé, les faits et le texte d'un document ne s'écrivent que masqués", () => {
    const files = (readdirSync("src/server", { recursive: true }) as string[]).map((f) => `src/server/${f.replaceAll("\\", "/")}`).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
    expect(files.length).toBeGreaterThan(150);
    const writers = files.filter((f) => writes(readFileSync(f, "utf8")).length);
    // Deux fichiers écrivent ces champs : l'enregistrement d'un document, et le rangement d'un fichier d'un lot.
    expect(writers.sort()).toEqual(["src/server/documents.ts", "src/server/imports/batches.ts"]);
    for (const f of writers) {
      const source = readFileSync(f, "utf8");
      // Chacun met en forme ce qu'il écrit par `indexed` ; la reprise des documents déjà rangés, par `remasked`.
      expect(source, f).toMatch(/\bindexed\(\{/);
    }
    // Trois écritures dans l'enregistrement (document complété, document créé, reprise), une dans les lots.
    expect(writes(readFileSync("src/server/documents.ts", "utf8"))).toHaveLength(3);
    expect(writes(readFileSync("src/server/imports/batches.ts", "utf8"))).toHaveLength(1);
    expect(readFileSync("src/server/documents.ts", "utf8")).toMatch(/\bremasked\(\{/);
  });
});
