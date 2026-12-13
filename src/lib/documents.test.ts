import { describe, expect, it } from "vitest";
import { ATTACH_TYPES, attachOf, attachValue, attachedTo, entityPath, fileWeight } from "./documents.ts";

describe("ce à quoi un document est rattaché", () => {
  it("un bien se dit par sa commune dans la liste, par son nom en entier", () => {
    expect(attachedTo({ entity_type: "property", entity_name: "Maison de famille", entity_place: "Nantes" })).toEqual({ short: "Nantes", full: "Bien · Maison de famille" });
    expect(attachedTo({ entity_type: "property", entity_name: "Studio", entity_place: null })).toEqual({ short: "Studio", full: "Bien · Studio" });
  });

  it("un crédit et un placement se disent par leur nom", () => {
    expect(attachedTo({ entity_type: "loan", entity_name: "Prêt de la maison" })).toEqual({ short: "Prêt de la maison", full: "Crédit · Prêt de la maison" });
    expect(attachedTo({ entity_type: "asset", entity_name: "Plan d'épargne" })).toEqual({ short: "Plan d'épargne", full: "Placement · Plan d'épargne" });
  });

  it("la retraite et les projections n'ont pas d'autre nom que le leur", () => {
    expect(attachedTo({ entity_type: "retirement" })).toEqual({ short: "Retraite", full: "Retraite" });
    expect(attachedTo({ entity_type: "projections", entity_name: null })).toEqual({ short: "Projections", full: "Projections" });
  });

  it("rien n'est écrit sans rattachement, ni pour un objet que le membre ne voit pas : jamais un identifiant", () => {
    expect(attachedTo({ entity_type: null })).toBeNull();
    // Le serveur ne rend le nom que d'un objet visible du membre : sans nom, la liste n'écrit rien.
    expect(attachedTo({ entity_type: "asset", entity_name: null })).toBeNull();
    expect(attachedTo({ entity_type: "property", entity_name: null, entity_place: null })).toBeNull();
  });

  it("un genre d'objet que la liste ne connaît pas se dit par son nom seul", () => {
    expect(attachedTo({ entity_type: "vehicule", entity_name: "Citadine" })).toEqual({ short: "Citadine", full: "Citadine" });
  });
});

describe("l'écran de ce à quoi un document est rattaché", () => {
  it("un bien et un crédit ont leur fiche, un placement l'écran du patrimoine", () => {
    expect(entityPath("property", "studio")).toBe("/immobilier/studio");
    expect(entityPath("loan", "pret-maison")).toBe("/credits/pret-maison");
    expect(entityPath("asset", "12")).toBe("/patrimoine");
    expect(entityPath("retirement", "3")).toBe("/retraite");
    expect(entityPath("projections", null)).toBe("/projections");
  });

  it("un identifiant ne s'écrit pas tel quel dans une adresse", () => {
    expect(entityPath("property", "a/b?c")).toBe("/immobilier/a%2Fb%3Fc");
  });

  it("rien sans rattachement, sans identifiant pour une fiche, ni pour un genre inconnu", () => {
    expect(entityPath(null, null)).toBeNull();
    expect(entityPath("property", null)).toBeNull();
    expect(entityPath("loan", "")).toBeNull();
    expect(entityPath("vehicule", "1")).toBeNull();
  });
});

describe("choix d'un rattachement", () => {
  it("un choix se relit tel qu'il a été écrit, pour chaque genre qui se choisit", () => {
    for (const type of ATTACH_TYPES) expect(attachOf(attachValue(type, "abc"))).toEqual({ entityType: type, entityId: "abc" });
    // Un identifiant peut porter le signe qui sépare.
    expect(attachOf(attachValue("property", "a:b"))).toEqual({ entityType: "property", entityId: "a:b" });
  });

  it("« rien » est vide, et ne désigne rien", () => {
    expect(attachValue(null, null)).toBe("");
    expect(attachOf("")).toBeNull();
  });

  it("ce qui ne se choisit pas ne se relit pas comme un choix : la retraite, un genre inconnu, un choix sans identifiant", () => {
    // La valeur en place d'un ancien document reste distincte de « rien » : elle n'est pas remplacée sans qu'on y touche.
    expect(attachValue("projections", null)).toBe("projections:");
    expect(attachOf("projections:")).toBeNull();
    expect(attachOf("retirement:3")).toBeNull();
    expect(attachOf("vehicule:1")).toBeNull();
    expect(attachOf("property:")).toBeNull();
    expect(attachOf(":12")).toBeNull();
    expect(attachOf("property")).toBeNull();
  });
});

describe("poids d'un fichier", () => {
  it("des octets, puis des kilo-octets sans décimale, puis des méga-octets à une décimale", () => {
    expect(fileWeight(0)).toEqual({ n: 0, unit: "o" });
    expect(fileWeight(812)).toEqual({ n: 812, unit: "o" });
    expect(fileWeight(1024)).toEqual({ n: 1, unit: "ko" });
    expect(fileWeight(348_000)).toEqual({ n: 340, unit: "ko" });
    expect(fileWeight(1_260_000)).toEqual({ n: 1.2, unit: "Mo" });
  });

  it("compte comme la limite d'un dépôt, et n'écrit jamais « 1 024 ko »", () => {
    expect(fileWeight(20 * 1024 * 1024)).toEqual({ n: 20, unit: "Mo" });
    expect(fileWeight(1024 * 1024 - 1)).toEqual({ n: 1, unit: "Mo" });
    expect(fileWeight(999 * 1024)).toEqual({ n: 999, unit: "ko" });
    expect(fileWeight(1000 * 1024)).toEqual({ n: 1, unit: "Mo" });
  });
});
