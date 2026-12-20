import { describe, expect, it } from "vitest";
import { PROPERTY_KIND_IDS } from "./properties.ts";
import { carried, firstUnit, givenBack, leaseTouched, rentAfter, rentalTotals, rentalsReading, takesUnits, unitNameTaken, type RentalUnit } from "./rental-units.ts";

const unit = (over: Partial<RentalUnit>): RentalUnit => ({ id: 1, name: "Rez-de-chaussée", surface: null, rent_monthly: null, deposit: null, lease_kind: null, lease_start: null, next_rent_revision: null, vacant: false, ...over });
const money = (v: number) => `${v} €`;

// Une maison d'Angers divisée en deux appartements, et une colocation à Nantes : trois chambres, dont une vide.
const house = [unit({ id: 1, name: "Rez-de-chaussée", rent_monthly: 620, deposit: 620, lease_kind: "vide", lease_start: "2024-03-01" }), unit({ id: 2, name: "Étage", rent_monthly: 540.5, deposit: 540 })];
const flatshare = [unit({ id: 1, name: "Chambre 1", rent_monthly: 410 }), unit({ id: 2, name: "Chambre 2", rent_monthly: 395.25 }), unit({ id: 3, name: "Chambre 3", rent_monthly: 430, deposit: 430, vacant: true })];

describe("les logements loués à part sous un bien", () => {
  it("ne se proposent qu'à un bien que l'on désigne et qui peut rapporter un loyer", () => {
    expect(PROPERTY_KIND_IDS.filter(takesUnits)).toEqual(["locatif", "local", "parking", "sci"]);
    expect(takesUnits("appartement")).toBe(false);
  });

  it("comptent le loyer de ceux qui sont loués, et ce que le bien rapporterait tout loué", () => {
    expect(rentalTotals(house)).toEqual({ count: 2, vacant: 0, rent: 1160.5, potential: 1160.5, deposit: 1160 });
    expect(rentalTotals(flatshare)).toEqual({ count: 3, vacant: 1, rent: 805.25, potential: 1235.25, deposit: null });
    expect(rentalTotals([])).toEqual({ count: 0, vacant: 0, rent: 0, potential: 0, deposit: null });
  });

  it("additionnent au centime", () => {
    expect(rentalTotals([unit({ rent_monthly: 0.1 }), unit({ id: 2, rent_monthly: 0.2 })]).rent).toBe(0.3);
  });

  it("donnent au bien leur somme, et aucun bail : chacun a le sien", () => {
    expect(carried(house)).toEqual({ rent_monthly: 1160.5, deposit: 1160, lease_kind: null, lease_start: null, next_rent_revision: null });
    // Tous vides : le bien ne rapporte rien, et ne tient aucun dépôt.
    expect(carried([unit({ rent_monthly: 500, deposit: 500, vacant: true })])).toEqual({ rent_monthly: 0, deposit: null, lease_kind: null, lease_start: null, next_rent_revision: null });
  });

  it("rendent au bien le bail du dernier logement qu'on retire", () => {
    expect(givenBack(house[0])).toEqual({ rent_monthly: 620, deposit: 620, lease_kind: "vide", lease_start: "2024-03-01", next_rent_revision: null });
    expect(givenBack({ ...house[0], vacant: true })).toEqual({ rent_monthly: null, deposit: null, lease_kind: null, lease_start: null, next_rent_revision: null });
  });

  it("font reprendre au premier logement ce que le bien disait de sa location, pas aux suivants", () => {
    const property = { rent_monthly: 560, deposit: 1120, lease_kind: "meublé", lease_start: "2025-04-01", next_rent_revision: "2027-04-01" };
    expect(firstUnit(property, 0)).toEqual(property);
    expect(firstUnit(property, 1)).toEqual({ rent_monthly: null, deposit: null, lease_kind: null, lease_start: null, next_rent_revision: null });
    expect(firstUnit({}, 0)).toEqual({ rent_monthly: null, deposit: null, lease_kind: null, lease_start: null, next_rent_revision: null });
  });

  it("disent le loyer du bien une fois un logement enregistré", () => {
    // Un logement de plus, un logement corrigé, un logement qui se vide.
    expect(rentAfter(house, { id: null, rent_monthly: 300, vacant: false })).toBe(1460.5);
    expect(rentAfter(house, { id: 2, rent_monthly: 600, vacant: false })).toBe(1220);
    expect(rentAfter(house, { id: 2, rent_monthly: 600, vacant: true })).toBe(620);
    expect(rentAfter([], { id: null, rent_monthly: null, vacant: false })).toBe(0);
  });

  it("ne donnent un nom qu'une fois par bien, aux majuscules et aux accents près", () => {
    expect(unitNameTaken(house, "etage")).toBe(true);
    expect(unitNameTaken(house, " Étage ")).toBe(true);
    expect(unitNameTaken(house, "Étage", 2)).toBe(false);
    expect(unitNameTaken(house, "Combles")).toBe(false);
  });

  it("laissent passer une écriture du bien qui redit son loyer, pas celle qui le change", () => {
    const current = carried(house);
    expect(leaseTouched(current, {})).toBe(false);
    expect(leaseTouched(current, { rent_monthly: 1160.5 })).toBe(false);
    expect(leaseTouched(current, { rent_monthly: 1160.5, lease_kind: null, deposit: 1160 })).toBe(false);
    expect(leaseTouched(current, { rent_monthly: 1200 })).toBe(true);
    expect(leaseTouched(current, { rent_monthly: null })).toBe(true);
    expect(leaseTouched(current, { lease_kind: "meublé" })).toBe(true);
    expect(leaseTouched(current, { lease_start: "2024-03-01" })).toBe(true);
    expect(leaseTouched({ ...current, next_rent_revision: "2027-01-01" }, { next_rent_revision: "2027-01-01" })).toBe(false);
  });

  it("se disent à l'assistant en une phrase : qui rapporte quoi, ce qui est vide, et par où corriger", () => {
    expect(rentalsReading([], money)).toBeNull();
    const two = rentalsReading(house, money)!;
    expect(two).toContain("« Rez-de-chaussée » 620 € par mois, « Étage » 540.5 € par mois");
    expect(two).toContain("rent_monthly, 1160.5 € par mois");
    expect(two).not.toContain("tout loué");
    expect(two).toContain("update_rental_unit");
    const three = rentalsReading(flatshare, money)!;
    expect(three).toContain("« Chambre 3 » vide en ce moment");
    expect(three).toContain("tout loué, il rapporterait 1235.25 €");
    expect(rentalsReading([unit({ name: "Studio" })], money)).toContain("« Studio » loué, loyer non renseigné");
  });
});
