import { exec, one, q } from "./db.ts";
import { ActionError } from "./actions.ts";
import { UNITS_MAX, carried, firstUnit, givenBack, leaseTouched, takesUnits, unitNameTaken, type Lease, type RentalUnit } from "../lib/rental-units.ts";
import { t as tr, tk } from "../lib/i18n.ts";

/*
 * Les logements et les chambres loués à part sous un bien (règles pures : src/lib/rental-units.ts). Ils se lisent et
 * s'écrivent par le bien : qui voit le bien voit ses logements, et personne d'autre. Une seule écriture — l'écran,
 * l'assistant et le serveur MCP passent par `saveRentalUnit` et `deleteRentalUnit` —, qui refait aussitôt ce que le
 * bien en porte (`syncRentals`) : son loyer et son dépôt de garantie sont la somme de ceux de ses logements loués.
 */

const own = "(owner_user_id IS NULL OR owner_user_id = ?)";
const COLUMNS = "id, name, surface, rent_monthly, deposit, lease_kind, lease_start, next_rent_revision, vacant";

type UnitRow = Omit<RentalUnit, "vacant"> & { vacant: number; property_id?: string };
type PropertyRow = { id: string; name: string; kind: string } & Lease;

/** Ce qu'une saisie dit d'un logement : ce qui n'est pas dit reste, null efface. */
export type RentalInput = Partial<{
  name: string;
  surface: number | null;
  rentMonthly: number | null;
  deposit: number | null;
  leaseKind: string | null;
  leaseStart: string | null;
  nextRentRevision: string | null;
  vacant: boolean;
}>;

const FIELDS: Record<string, string> = { surface: "surface", rentMonthly: "rent_monthly", deposit: "deposit", leaseKind: "lease_kind", leaseStart: "lease_start", nextRentRevision: "next_rent_revision" };

const unit = (r: UnitRow): RentalUnit => ({
  id: r.id,
  name: r.name,
  surface: r.surface == null ? null : Number(r.surface),
  rent_monthly: r.rent_monthly == null ? null : Number(r.rent_monthly),
  deposit: r.deposit == null ? null : Number(r.deposit),
  lease_kind: r.lease_kind,
  lease_start: r.lease_start,
  next_rent_revision: r.next_rent_revision,
  vacant: Number(r.vacant) === 1,
});

/** Le bien, par la vue du membre — commun, ou à lui — avec ce qu'il porte de sa location. */
const visibleProperty = (userId: number, id: string) =>
  one<PropertyRow>(`SELECT id, name, kind, rent_monthly, deposit, lease_kind, lease_start, next_rent_revision FROM properties WHERE id = ? AND ${own}`, [id, userId]);

/** Les logements d'un bien, dans l'ordre où ils ont été saisis. À n'appeler que pour un bien que le membre voit. */
export async function rentalUnits(propertyId: string): Promise<RentalUnit[]> {
  return (await q<UnitRow>(`SELECT ${COLUMNS} FROM rental_units WHERE property_id = ? ORDER BY id`, [propertyId])).map(unit);
}

/** Les logements de plusieurs biens d'un coup, rangés par bien : la liste des biens les lit en une requête. */
export async function rentalsOf(propertyIds: string[]): Promise<Map<string, RentalUnit[]>> {
  const out = new Map<string, RentalUnit[]>();
  if (!propertyIds.length) return out;
  for (const r of await q<UnitRow & { property_id: string }>(`SELECT property_id, ${COLUMNS} FROM rental_units WHERE property_id IN (?) ORDER BY id`, [propertyIds]))
    out.set(r.property_id, [...(out.get(r.property_id) ?? []), unit(r)]);
  return out;
}

/**
 * Refait ce que le bien porte de ses logements : la somme des loyers et des dépôts de ceux qui sont loués, et aucun
 * bail. Un bien sans logement n'est pas touché. Rend ses logements.
 */
export async function syncRentals(propertyId: string): Promise<RentalUnit[]> {
  const units = await rentalUnits(propertyId);
  if (!units.length) return units;
  const c = carried(units);
  await exec("UPDATE properties SET rent_monthly = ?, deposit = ?, lease_kind = NULL, lease_start = NULL, next_rent_revision = NULL WHERE id = ?", [c.rent_monthly, c.deposit, propertyId]);
  return units;
}

/** Le refus d'une écriture du bien qui voudrait changer son loyer ou son bail alors que ses logements les portent. */
export const LEASE_LOCKED = tk("Ce bien se loue par logements : son loyer, son dépôt de garantie et son bail se corrigent logement par logement.");

/**
 * Ce qu'une écriture du bien a le droit de dire de sa location. Un bien sans logement : tout. Un bien qui en porte :
 * rien d'autre que ce qui est — le loyer est leur somme, et une saisie qui le change est refusée, jamais prise pour
 * être écrasée à la relecture suivante.
 */
export async function leaseLocked(propertyId: string, asked: Partial<Lease>): Promise<boolean> {
  const units = await rentalUnits(propertyId);
  if (!units.length) return false;
  if (leaseTouched(carried(units), asked)) throw new ActionError(409, tr(LEASE_LOCKED));
  return true;
}

/** Ce que le premier logement reprend du bien, dans les mots d'une saisie ; rien pour ce que le bien ne disait pas. */
const taken = (l: Lease): RentalInput => ({
  ...(l.rent_monthly != null && { rentMonthly: Number(l.rent_monthly) }),
  ...(l.deposit != null && { deposit: Number(l.deposit) }),
  ...(l.lease_kind != null && { leaseKind: l.lease_kind }),
  ...(l.lease_start != null && { leaseStart: String(l.lease_start).slice(0, 10) }),
  ...(l.next_rent_revision != null && { nextRentRevision: String(l.next_rent_revision).slice(0, 10) }),
});

/** Ajoute un logement à un bien (`unitId` null), ou corrige l'un des siens. Rend son identifiant. */
export async function saveRentalUnit(userId: number, propertyId: string, unitId: number | null, input: RentalInput): Promise<number> {
  const p = await visibleProperty(userId, propertyId);
  if (!p) throw new ActionError(404, tr("Bien introuvable"));
  if (!takesUnits(p.kind)) throw new ActionError(400, tr("Ce genre de bien ne se loue pas par logements."));
  const units = await rentalUnits(propertyId);
  const before = unitId == null ? null : units.find((u) => u.id === unitId);
  if (unitId != null && !before) throw new ActionError(404, tr("Logement introuvable"));
  if (!before && units.length >= UNITS_MAX) throw new ActionError(400, tr("Un bien ne porte pas plus de {n} logements.", { n: UNITS_MAX }));
  const name = input.name === undefined ? before?.name : input.name.trim().slice(0, 120);
  if (!name) throw new ActionError(400, tr("Donne un nom à ce logement."));
  if (unitNameTaken(units, name, before?.id)) throw new ActionError(409, tr("Un logement de ce bien porte déjà ce nom."));
  for (const k of ["surface", "rentMonthly", "deposit"] as const) if (input[k] != null && !(input[k] >= 0)) throw new ActionError(400, tr("Montant invalide"));
  // Le premier logement d'un bien reprend ce que le bien disait de sa location, pour ce que la saisie ne dit pas :
  // le loyer et le bail déjà là passent au logement au lieu de s'effacer (`firstUnit`).
  const said = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)) as RentalInput;
  const given = before ? said : { ...taken(firstUnit(p, units.length)), ...said };
  const sets: (readonly [string, unknown])[] = Object.entries(FIELDS)
    .filter(([k]) => (given as Record<string, unknown>)[k] !== undefined)
    .map(([k, col]) => [col, k === "leaseKind" ? (given.leaseKind?.trim().slice(0, 24) || null) : (given as Record<string, unknown>)[k]] as const);
  if (given.vacant !== undefined) sets.push(["vacant", given.vacant ? 1 : 0]);
  let id = before?.id ?? 0;
  if (before) {
    if (name !== before.name) sets.push(["name", name]);
    if (sets.length) await exec(`UPDATE rental_units SET ${sets.map(([c]) => `${c} = ?`).join(", ")}, updated_at = NOW() WHERE id = ? AND property_id = ?`, [...sets.map(([, v]) => v), before.id, propertyId]);
  } else {
    const all = [["property_id", propertyId], ["name", name], ...sets] as (readonly [string, unknown])[];
    const done = await exec(`INSERT INTO rental_units (${all.map(([c]) => c).join(", ")}) VALUES (${all.map(() => "?").join(", ")})`, all.map(([, v]) => v));
    id = Number(done.insertId);
  }
  await syncRentals(propertyId);
  return id;
}

/**
 * Retire un logement. Ceux qui restent refont le loyer du bien ; le dernier retiré lui rend son bail — le bien
 * redevient un bien à un seul loyer, le sien (`givenBack`).
 */
export async function deleteRentalUnit(userId: number, propertyId: string, unitId: number): Promise<void> {
  const p = await visibleProperty(userId, propertyId);
  if (!p) throw new ActionError(404, tr("Bien introuvable"));
  const units = await rentalUnits(propertyId);
  const gone = units.find((u) => u.id === unitId);
  if (!gone) throw new ActionError(404, tr("Logement introuvable"));
  await exec("DELETE FROM rental_units WHERE id = ? AND property_id = ?", [unitId, propertyId]);
  if (units.length > 1) {
    await syncRentals(propertyId);
    return;
  }
  const back = givenBack(gone);
  await exec("UPDATE properties SET rent_monthly = ?, deposit = ?, lease_kind = ?, lease_start = ?, next_rent_revision = ? WHERE id = ?", [back.rent_monthly, back.deposit, back.lease_kind, back.lease_start, back.next_rent_revision, propertyId]);
}

/** Un logement d'un bien que le membre voit, avec le bien et ses autres logements ; null sinon — ce qu'une confirmation relit. */
export async function rentalContext(userId: number, propertyId: string): Promise<{ property: PropertyRow; units: RentalUnit[] } | null> {
  const property = await visibleProperty(userId, propertyId);
  return property ? { property, units: await rentalUnits(propertyId) } : null;
}

/**
 * Remet d'accord un bien et ses logements après une écriture qui ne passe pas par eux — l'annulation d'une validation
 * d'import, qui rend au bien ses valeurs d'avant : le bien encore là reprend la somme de ses logements, et les
 * logements d'un bien qui n'existe plus partent avec lui.
 */
export async function settleRentals(propertyId: string): Promise<void> {
  if (await one("SELECT id FROM properties WHERE id = ?", [propertyId])) await syncRentals(propertyId);
  else await exec("DELETE FROM rental_units WHERE property_id = ?", [propertyId]);
}
