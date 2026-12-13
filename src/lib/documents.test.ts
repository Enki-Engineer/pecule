import { describe, expect, it } from "vitest";
import { attachedTo } from "./documents.ts";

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
