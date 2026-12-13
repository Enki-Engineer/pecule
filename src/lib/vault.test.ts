import { describe, expect, it } from "vitest";
import {
  BULK_UNTOUCHED,
  KEEP,
  NO_YEAR,
  activeFilters,
  bulkPatch,
  chunks,
  defaultOrder,
  facetChoices,
  facetCounts,
  isVaultYear,
  labelOrder,
  likeWord,
  neighbours,
  pickAll,
  pickRow,
  pickedIn,
  searchWords,
  textLength,
  vaultOrder,
  wordStarts,
  yearChoices,
  type FacetRow,
} from "./vault.ts";

const row = (over: Partial<FacetRow>): FacetRow => ({ domain: "banque", kind: "releve", topic: null, year: "2026", due: false, mine: false, n: 1, ...over });

describe("tri du coffre", () => {
  it("ne lit qu'un tri du coffre, et descend quand le sens n'est pas dit", () => {
    expect(vaultOrder("title", "asc")).toEqual({ key: "title", dir: "asc" });
    expect(vaultOrder("date")).toEqual({ key: "date", dir: "desc" });
    expect(vaultOrder("expires", "n'importe")).toEqual({ key: "expires", dir: "desc" });
    expect(vaultOrder("content_text", "asc")).toBeNull();
    expect(vaultOrder(null)).toBeNull();
  });

  it("sans tri choisi : la pertinence en recherche, l'échéance la plus proche sous « Échéance à venir », sinon le plus récent", () => {
    expect(defaultOrder({ searching: true, due: true })).toBeNull();
    expect(defaultOrder({ searching: false, due: true })).toEqual({ key: "expires", dir: "asc" });
    expect(defaultOrder({ searching: false, due: false })).toEqual({ key: "date", dir: "desc" });
  });

  it("range des clés par leur libellé, sans que l'accent ou la majuscule comptent", () => {
    expect(labelOrder({ pret: "Prêt", acte: "Acte", export: "export", bail: "Bail", autre: "Élément" }, "fr-FR")).toEqual(["acte", "bail", "autre", "export", "pret"]);
  });
});

describe("recherche du coffre", () => {
  it("cherche les mots longs dans le texte et laisse les courts de côté", () => {
    expect(searchWords("contrat de bail")).toEqual({ long: ["contrat", "bail"], short: [] });
    expect(searchWords("l'avis d'impôt 2025")).toEqual({ long: ["avis", "impôt", "2025"], short: [] });
  });

  it("cherche dans les titres une recherche qui n'a que des mots courts", () => {
    expect(searchWords("tf")).toEqual({ long: [], short: ["tf"] });
    expect(searchWords(" ir  24 ")).toEqual({ long: [], short: ["ir", "24"] });
  });

  it("ne garde que huit mots, et rien d'une recherche sans lettre ni chiffre", () => {
    expect(searchWords("un deux trois quatre cinq six sept huit neuf dix onze").long).toHaveLength(8);
    expect(searchWords("?? — !")).toEqual({ long: [], short: [] });
  });

  it("écrit pour ce qu'ils sont les signes réservés d'un mot cherché par LIKE", () => {
    expect(likeWord("tf")).toBe("%tf%");
    expect(likeWord("100%_a\\b")).toBe("%100\\%\\_a\\\\b%");
  });

  it("un mot court se cherche au début d'un mot du titre, pas au milieu", () => {
    const patterns = wordStarts("tf");
    // Ce que « LIKE » ferait de chaque motif, sans la casse.
    const like = (title: string) => patterns.some((p) => new RegExp(`^${p.replace(/[.*+?^${}()|[\]]/g, "\\$&").replace(/\\\\(.)/g, "$1").replace(/(?<!\\)%/g, ".*")}$`, "i").test(title));
    expect(patterns[0]).toBe("tf%");
    for (const title of ["TF 2026 — récapitulatif", "Avis de TF", "L'avis (tf)", "avis_tf_2024.pdf", "Taxe-TF", "« TF »", "d’tf"]) expect(like(title), title).toBe(true);
    for (const title of ["Plateforme de dépôt", "Outfit", "Avis d'impôt"]) expect(like(title), title).toBe(false);
    // Un signe réservé de « LIKE » dans ce qui précède est écrit pour ce qu'il est.
    expect(patterns).toContain("%\\_tf%");
  });

  it("ne tient pour une année que quatre chiffres, ou « sans »", () => {
    expect(isVaultYear("2026")).toBe(true);
    expect(isVaultYear(NO_YEAR)).toBe(true);
    expect(isVaultYear("26")).toBe(false);
    expect(isVaultYear("2026-01")).toBe(false);
    expect(isVaultYear("3026")).toBe(false);
  });
});

describe("comptes des filtres du coffre", () => {
  const rows = [
    row({ domain: "immobilier", kind: "bail", topic: null, year: "2025", n: 4 }),
    row({ domain: "immobilier", kind: "assurance", topic: "assurance_habitation", year: "2026", due: true, n: 2 }),
    row({ domain: "banque", kind: "releve", topic: null, year: "2026", n: 10 }),
    row({ domain: "budget", kind: "contrat", topic: "energie", year: null, mine: true, n: 19 }),
  ];

  it("sans filtre, compte tout le coffre", () => {
    const f = facetCounts(rows, {});
    expect(f.total).toBe(35);
    expect(f.domains).toEqual({ immobilier: 6, banque: 10, budget: 19 });
    expect(f.topics).toEqual({ assurance_habitation: 2, energie: 19 });
    expect(f.years).toEqual({ "2025": 4, "2026": 12, [NO_YEAR]: 19 });
    expect(f.due).toBe(2);
    expect(f.mine).toBe(19);
  });

  it("sous un domaine, les natures ne comptent que ses documents — et les autres domaines disent encore ce qu'ils ont", () => {
    const f = facetCounts(rows, { domain: "immobilier" });
    expect(f.total).toBe(6);
    // « Électricité et gaz » n'a rien dans l'immobilier : il n'annonce plus ses dix-neuf documents.
    expect(f.topics).toEqual({ assurance_habitation: 2 });
    expect(f.kinds).toEqual({ bail: 4, assurance: 2 });
    expect(f.domains).toEqual({ immobilier: 6, banque: 10, budget: 19 });
  });

  it("chaque filtre est compté sans lui-même, avec tous les autres", () => {
    const f = facetCounts(rows, { domain: "immobilier", year: "2026" });
    expect(f.total).toBe(2);
    // Les années, dans l'immobilier ; les domaines, en 2026.
    expect(f.years).toEqual({ "2025": 4, "2026": 2 });
    expect(f.domains).toEqual({ immobilier: 2, banque: 10 });
    expect(f.kinds).toEqual({ assurance: 2 });
  });

  it("compte les documents sans date sous « sans », et les deux interrupteurs dans les filtres en cours", () => {
    expect(facetCounts(rows, { year: NO_YEAR }).total).toBe(19);
    const due = facetCounts(rows, { due: true });
    expect(due.total).toBe(2);
    expect(due.due).toBe(2);
    expect(due.mine).toBe(0);
    expect(facetCounts(rows, { mine: true, domain: "banque" })).toMatchObject({ total: 0, mine: 0, due: 0 });
  });

  it("dit quels filtres filtrent", () => {
    expect(activeFilters({})).toEqual([]);
    expect(activeFilters({ domain: "banque", due: true, mine: false, year: "" })).toEqual(["domain", "due"]);
  });
});

describe("choix proposés", () => {
  it("propose les années qui ont des documents, la plus récente d'abord, « sans date » à la fin", () => {
    expect(yearChoices({ "2024": 3, "2026": 1, [NO_YEAR]: 2, "2019": 0 })).toEqual([
      { value: "2026", count: 1 },
      { value: "2024", count: 3 },
      { value: NO_YEAR, count: 2 },
    ]);
  });

  it("garde le choix en cours, même vide", () => {
    expect(yearChoices({ "2026": 1 }, "2020")).toEqual([
      { value: "2026", count: 1 },
      { value: "2020", count: 0 },
    ]);
    expect(facetChoices(["banque", "immobilier", "autre"], { banque: 2 }, "autre")).toEqual([
      { value: "banque", count: 2 },
      { value: "autre", count: 0 },
    ]);
  });

  it("propose « Autre » comme les autres domaines quand il a des documents", () => {
    expect(facetChoices(["banque", "autre"], { autre: 5 })).toEqual([{ value: "autre", count: 5 }]);
  });
});

describe("longueur d'un texte", () => {
  it("n'écrit pas « 0 k » pour un texte court", () => {
    expect(textLength(412)).toEqual({ n: 412, kilo: false });
    expect(textLength(999)).toEqual({ n: 999, kilo: false });
    expect(textLength(1000)).toEqual({ n: 1, kilo: true });
    expect(textLength(12_600)).toEqual({ n: 13, kilo: true });
  });
});

describe("voisins d'un document ouvert", () => {
  const ids = [40, 31, 27, 12];

  it("au milieu de la liste : celui d'avant, celui d'après, et sa place", () => {
    expect(neighbours(ids, 31, false)).toEqual({ at: 1, prev: 40, next: 27 });
  });

  it("le premier n'a pas de précédent, le dernier pas de suivant", () => {
    expect(neighbours(ids, 40, false)).toEqual({ at: 0, prev: null, next: 31 });
    expect(neighbours(ids, 12, false)).toEqual({ at: 3, prev: 27, next: null });
  });

  it("au bout de ce qui est chargé, le suivant est sur la page d'après — s'il y en a une", () => {
    expect(neighbours(ids, 12, true)).toEqual({ at: 3, prev: 27, next: "suite" });
    // Ailleurs qu'au bout, la page d'après ne change rien.
    expect(neighbours(ids, 31, true)).toEqual({ at: 1, prev: 40, next: 27 });
  });

  it("rien pour un document qui n'est pas dans la liste, ni sans document ouvert", () => {
    expect(neighbours(ids, 99, true)).toBeNull();
    expect(neighbours(ids, null, false)).toBeNull();
    expect(neighbours([], 40, false)).toBeNull();
  });

  it("un document seul dans sa liste n'a pas de voisin", () => {
    expect(neighbours([7], 7, false)).toEqual({ at: 0, prev: null, next: null });
  });
});

describe("sélection multiple", () => {
  const ids = [10, 20, 30, 40, 50];
  const set = (...list: number[]) => new Set(list);

  it("un clic coche sa ligne, un second la décoche, sans toucher aux autres", () => {
    expect([...pickRow(ids, set(10), 30)]).toEqual([10, 30]);
    expect([...pickRow(ids, set(10, 30), 30)]).toEqual([10]);
  });

  it("avec « Maj », tout ce qui sépare la ligne du clic d'avant est coché, dans un sens comme dans l'autre", () => {
    expect([...pickRow(ids, set(20), 40, 20, true)].sort()).toEqual([20, 30, 40]);
    expect([...pickRow(ids, set(40), 10, 40, true)].sort()).toEqual([10, 20, 30, 40]);
  });

  it("« Maj » ne décoche rien : la ligne déjà cochée le reste, et ce qui était coché ailleurs aussi", () => {
    expect([...pickRow(ids, set(50, 30), 30, 20, true)].sort()).toEqual([20, 30, 50]);
  });

  it("« Maj » sans clic d'avant, ou dont la ligne n'est plus là, ne coche que la ligne", () => {
    expect([...pickRow(ids, set(), 30, null, true)]).toEqual([30]);
    expect([...pickRow(ids, set(10), 30, 99, true)].sort()).toEqual([10, 30]);
  });

  it("ne compte que ce qui est dans la liste affichée, dans son ordre", () => {
    expect(pickedIn(ids, set(50, 99, 20))).toEqual([20, 50]);
    expect(pickedIn([], set(20))).toEqual([]);
  });

  it("« Tout sélectionner » coche les lignes affichées, et les décoche si elles le sont toutes", () => {
    expect([...pickAll(ids, set(20))]).toEqual(ids);
    expect([...pickAll(ids, set(...ids))]).toEqual([]);
    // Une sélection qui porte aussi un document sorti de la liste : les lignes affichées sont toutes cochées.
    expect([...pickAll(ids, set(...ids, 99))]).toEqual([]);
    expect([...pickAll([], set())]).toEqual([]);
  });

  it("coupe une longue sélection en demandes, sans rien perdre ni rien doubler", () => {
    expect(chunks([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunks([1, 2], 200)).toEqual([[1, 2]]);
    expect(chunks([], 200)).toEqual([]);
  });
});

describe("correction groupée", () => {
  it("rien n'est choisi : rien à enregistrer", () => {
    expect(bulkPatch(BULK_UNTOUCHED)).toBeNull();
  });

  it("n'envoie que les champs choisis", () => {
    expect(bulkPatch({ ...BULK_UNTOUCHED, domain: "immobilier" })).toEqual({ domain: "immobilier" });
    expect(bulkPatch({ ...BULK_UNTOUCHED, kind: "facture", shared: "prive" })).toEqual({ kind: "facture", private: true });
    expect(bulkPatch({ ...BULK_UNTOUCHED, shared: "commun" })).toEqual({ private: false });
  });

  it("« Aucune » retire la nature, « Rien » détache : ce n'est pas « Ne pas changer »", () => {
    expect(bulkPatch({ ...BULK_UNTOUCHED, topic: "" })).toEqual({ topic: null });
    expect(bulkPatch({ ...BULK_UNTOUCHED, attach: "" })).toEqual({ entityType: null, entityId: null });
    expect(bulkPatch({ ...BULK_UNTOUCHED, topic: "energie" })).toEqual({ topic: "energie" });
  });

  it("un rattachement part avec son genre et son identifiant — un identifiant peut porter « : »", () => {
    expect(bulkPatch({ ...BULK_UNTOUCHED, attach: "property:studio" })).toEqual({ entityType: "property", entityId: "studio" });
    expect(bulkPatch({ ...BULK_UNTOUCHED, attach: "loan:pret:2" })).toEqual({ entityType: "loan", entityId: "pret:2" });
  });

  it("un choix qui n'est pas un rattachement connu n'est pas envoyé : il ne détache rien par erreur", () => {
    expect(bulkPatch({ ...BULK_UNTOUCHED, attach: "retirement:3" })).toBeNull();
    expect(bulkPatch({ ...BULK_UNTOUCHED, attach: "n'importe quoi", domain: "banque" })).toEqual({ domain: "banque" });
  });

  it("le choix qui garde n'est la valeur d'aucun champ", () => {
    expect(KEEP).not.toBe("");
    expect(KEEP.includes(":")).toBe(false);
  });
});
