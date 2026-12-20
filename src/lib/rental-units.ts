import { canEarn, isShares } from "./properties.ts";
import { sameName } from "./categories.ts";

/*
 * Les logements et les chambres loués à part sous un bien : un immeuble de plusieurs logements, une maison divisée en
 * appartements, une colocation à un bail par chambre. Un bien n'avait qu'un loyer et qu'un bail : deux logements s'y
 * écrivaient en un total, sans dire lequel rapporte quoi ni lequel est vide (demande du 20/12/2026 : « gérer
 * les colocations (plusieurs bail pour un logement ou des chambre) ou bien les immeuble qui sont composer de plusieurs
 * logement »).
 *
 * Un bien qui porte des logements tire d'eux son loyer : `rent_monthly` et `deposit` du bien sont la somme de ceux
 * qui sont loués (`carried`), et tout ce qui lit le loyer d'un bien — sa fiche, son rendement, ce qui en revient au
 * membre, les outils de l'assistant — reste juste sans rien savoir des logements. Un bien sans logement se saisit
 * comme avant. Les charges restent celles du bien : une ligne, ce que le propriétaire paie.
 */

/** Un logement ou une chambre, tel que la base le garde ; `vacant` : personne ne le loue en ce moment. */
export type RentalUnit = {
  id: number;
  name: string;
  surface: number | null;
  rent_monthly: number | null;
  deposit: number | null;
  lease_kind: string | null;
  lease_start: string | null;
  next_rent_revision: string | null;
  vacant: boolean;
};

/** Ce qu'un bien porte de sa location : son loyer, son dépôt de garantie, son bail. */
export type Lease = Pick<RentalUnit, "rent_monthly" | "deposit" | "lease_kind" | "lease_start" | "next_rent_revision">;

/** Un bien ne porte pas plus de logements que cela : un immeuble, pas un parc. */
export const UNITS_MAX = 40;

/** Le genre se loue par logements : un bien que l'on désigne et qui peut rapporter un loyer — jamais des parts d'un fonds. */
export const takesUnits = (kind: string): boolean => canEarn(kind) && !isShares(kind);

const cents = (v: number) => Math.round(v * 100) / 100;
const sum = (values: (number | null)[]) => cents(values.reduce<number>((total, v) => total + (Number(v) || 0), 0));

/**
 * Les comptes d'un bien loué par logements. `rent` : ce que rapportent ceux qui sont loués ; `potential` : ce que le
 * bien rapporterait tout loué ; `deposit` : les dépôts de garantie tenus, null si aucun n'est renseigné.
 */
export type RentalTotals = { count: number; vacant: number; rent: number; potential: number; deposit: number | null };

export function rentalTotals(units: Pick<RentalUnit, "rent_monthly" | "deposit" | "vacant">[]): RentalTotals {
  const taken = units.filter((u) => !u.vacant);
  return {
    count: units.length,
    vacant: units.length - taken.length,
    rent: sum(taken.map((u) => u.rent_monthly)),
    potential: sum(units.map((u) => u.rent_monthly)),
    deposit: taken.some((u) => u.deposit != null) ? sum(taken.map((u) => u.deposit)) : null,
  };
}

/**
 * Ce que le bien porte quand il a des logements : la somme des loyers et des dépôts de ceux qui sont loués, et aucun
 * bail — chaque logement a le sien.
 */
export function carried(units: Pick<RentalUnit, "rent_monthly" | "deposit" | "vacant">[]): Lease {
  const totals = rentalTotals(units);
  return { rent_monthly: totals.rent, deposit: totals.deposit, lease_kind: null, lease_start: null, next_rent_revision: null };
}

/**
 * Ce que le dernier logement rend au bien quand on le retire : le bien redevient un bien à un seul bail, le sien. Vide,
 * il ne rend rien — le bien n'a plus de loyer.
 */
export function givenBack(last: Pick<RentalUnit, keyof Lease | "vacant">): Lease {
  if (last.vacant) return { rent_monthly: null, deposit: null, lease_kind: null, lease_start: null, next_rent_revision: null };
  return { rent_monthly: last.rent_monthly, deposit: last.deposit, lease_kind: last.lease_kind, lease_start: last.lease_start, next_rent_revision: last.next_rent_revision };
}

/**
 * Le premier logement d'un bien qui n'en avait pas reprend ce que le bien disait de sa location : la feuille s'ouvre
 * dessus, pour que le loyer déjà saisi ne soit pas perdu ni compté deux fois. Les suivants partent de rien.
 */
export function firstUnit(property: Partial<Lease>, existing: number): Lease {
  if (existing > 0) return { rent_monthly: null, deposit: null, lease_kind: null, lease_start: null, next_rent_revision: null };
  return {
    rent_monthly: property.rent_monthly ?? null,
    deposit: property.deposit ?? null,
    lease_kind: property.lease_kind ?? null,
    lease_start: property.lease_start ?? null,
    next_rent_revision: property.next_rent_revision ?? null,
  };
}

/** Le loyer du bien une fois ce logement enregistré : la somme des autres, et le sien s'il est loué. */
export function rentAfter(units: Pick<RentalUnit, "id" | "rent_monthly" | "deposit" | "vacant">[], edited: { id: number | null; rent_monthly: number | null; vacant: boolean }): number {
  const others = units.filter((u) => u.id !== edited.id);
  return rentalTotals([...others, { rent_monthly: edited.rent_monthly, deposit: null, vacant: edited.vacant }]).rent;
}

/** Un logement du bien porte déjà ce nom, aux majuscules et aux accents près. */
export const unitNameTaken = (units: Pick<RentalUnit, "id" | "name">[], name: string, except?: number | null): boolean => units.some((u) => u.id !== except && sameName(u.name, name));

/** Le loyer ou le bail qu'une écriture du bien voudrait changer, alors que ses logements les portent : rien à écrire si elle redit ce qui est. */
export function leaseTouched(current: Lease, asked: Partial<Lease>): boolean {
  const same = (a: unknown, b: unknown) => (a == null && b == null) || (typeof a === "number" || typeof b === "number" ? Number(a) === Number(b) : String(a ?? "").slice(0, 10) === String(b ?? "").slice(0, 10));
  return (Object.keys(asked) as (keyof Lease)[]).some((k) => asked[k] !== undefined && !same(asked[k], current[k]));
}

/**
 * Ce qu'un assistant lit d'un bien loué par logements, en une phrase écrite pour l'IA (elle ne s'affiche nulle
 * part) : qui rapporte quoi, ce qui est vide, et par où le loyer se corrige. null : le bien n'a pas de logements.
 */
export function rentalsReading(units: Pick<RentalUnit, "name" | "rent_monthly" | "deposit" | "vacant">[], money: (v: number) => string): string | null {
  if (!units.length) return null;
  const totals = rentalTotals(units);
  const each = units.map((u) => `« ${u.name} » ${u.vacant ? "vide en ce moment" : u.rent_monthly != null ? `${money(u.rent_monthly)} par mois` : "loué, loyer non renseigné"}`);
  const out = [
    `Ce bien se loue par logements (rentals), chacun avec son bail : ${each.join(", ")}.`,
    `Son loyer (rent_monthly, ${money(totals.rent)} par mois) est la somme de ceux qui sont loués${totals.vacant > 0 ? ` ; tout loué, il rapporterait ${money(totals.potential)}` : ""}.`,
    "Le loyer, le dépôt de garantie et le bail se corrigent logement par logement (update_rental_unit), jamais sur le bien ; les charges restent celles du bien.",
  ];
  return out.join(" ");
}
