import { z } from "zod";
import { deleteRentalUnit, rentalContext, saveRentalUnit, type RentalInput } from "../rental-units.ts";
import { UNITS_MAX, firstUnit, givenBack, rentAfter, rentalTotals, rentalsReading, takesUnits, unitNameTaken, type RentalUnit } from "../../lib/rental-units.ts";
import { ToolError, change, day, field, longDate, money, writeTool, type Tool } from "./registry.ts";
import { locale, t as tr } from "../../lib/i18n.ts";

/*
 * Les logements et les chambres loués à part sous un bien, par l'assistant et le serveur MCP : un immeuble de
 * plusieurs logements, une maison divisée en appartements, une colocation à un bail par chambre. Les trois outils
 * passent par l'écriture de l'écran (`saveRentalUnit`, `deleteRentalUnit`, src/server/rental-units.ts) ; leur
 * confirmation dit le logement, et ce que le loyer du bien — la somme de ceux qui sont loués — devient.
 */

const unitInputs = {
  rent_monthly: z.number().min(0).nullable().optional().describe("Loyer mensuel de ce logement, hors charges ; null : non renseigné"),
  surface: z.number().min(0).max(100_000).nullable().optional().describe("Surface en m²"),
  deposit: z.number().min(0).nullable().optional().describe("Dépôt de garantie tenu pour ce logement"),
  lease_kind: z.string().trim().max(24).nullable().optional().describe("Type de bail (« meublé », « nu », « mobilité », « étudiant »…)"),
  lease_start: day.nullable().optional().describe("Début du bail en cours"),
  next_rent_revision: day.nullable().optional().describe("Prochaine révision du loyer"),
  vacant: z.boolean().optional().describe("true : personne ne le loue en ce moment — son loyer n'est plus compté dans celui du bien, il reste noté pour dire ce que le bien rapporterait tout loué"),
};

type UnitInput = { name?: string; rent_monthly?: number | null; surface?: number | null; deposit?: number | null; lease_kind?: string | null; lease_start?: string | null; next_rent_revision?: string | null; vacant?: boolean };

/** Ce que l'outil a reçu, dans les mots de l'écriture : seul ce qui est dit part. */
const written = (i: UnitInput): RentalInput => ({
  ...(i.name !== undefined && { name: i.name }),
  ...(i.rent_monthly !== undefined && { rentMonthly: i.rent_monthly }),
  ...(i.surface !== undefined && { surface: i.surface }),
  ...(i.deposit !== undefined && { deposit: i.deposit }),
  ...(i.lease_kind !== undefined && { leaseKind: i.lease_kind }),
  ...(i.lease_start !== undefined && { leaseStart: i.lease_start }),
  ...(i.next_rent_revision !== undefined && { nextRentRevision: i.next_rent_revision }),
  ...(i.vacant !== undefined && { vacant: i.vacant }),
});

const plain = (name: string) => name.replace(/^\p{Extended_Pictographic}\s*/u, "");
const amount = (v: number | null) => (v == null ? "—" : money(Number(v)));
const area = (v: number | null) => (v == null ? "—" : `${Number(v).toLocaleString(locale(), { maximumFractionDigits: 2 })} m²`);
const date = (v: string | null) => (v ? longDate(String(v)) : "—");
const taken = (vacant: boolean) => (vacant ? tr("Vacant") : tr("Loué"));

/** Le bien et ses logements, par la vue du membre ; les refus sont écrits pour l'IA. */
async function context(userId: number, propertyId: string) {
  const c = await rentalContext(userId, propertyId);
  if (!c) throw new ToolError("Bien introuvable (les biens et leur id sont dans get_property)");
  return c;
}

const unitOf = (units: RentalUnit[], id: number): RentalUnit => {
  const u = units.find((x) => x.id === id);
  if (!u) throw new ToolError("Logement introuvable sur ce bien (les logements d'un bien et leur id sont dans get_property, sous rentals)");
  return u;
};

/** La ligne « Loyer du bien : avant → après », quand il change. */
const rentLine = (before: number | null, after: number) => (Number(before ?? 0) === after && before != null ? field(tr("Loyer du bien"), money(after)) : change(tr("Loyer du bien"), amount(before), money(after)));

/** Ce que l'outil rend à l'IA une fois l'écriture faite : les logements du bien et son loyer, en clair. */
async function after(userId: number, propertyId: string, done: string): Promise<string> {
  const c = await rentalContext(userId, propertyId);
  const reading = c ? rentalsReading(c.units, money) : null;
  return `${done} ${reading ?? "Ce bien n'a plus de logements loués à part : son loyer et son bail sont de nouveau ceux du bien (update_property)."}`;
}

const addRentalUnit = writeTool({
  name: "add_rental_unit",
  description:
    "Ajoute à un bien un logement ou une chambre loué à part (property_id = id donné par get_property) : un immeuble de plusieurs logements, une maison divisée en appartements, une colocation à un bail par chambre. Chaque logement a son nom, son loyer, son dépôt de garantie et son bail ; le loyer du bien devient la somme de ceux qui sont loués, et ne se corrige plus sur le bien. Le PREMIER logement d'un bien reprend le loyer et le bail que le bien portait, pour ce qui n'est pas donné ici : donne le loyer de chaque logement, pas le total. Les charges restent celles du bien (update_property). Ne vaut que pour un bien que l'on désigne et qui peut se louer (locatif, local, parking, bien d'une SCI), jamais pour des parts d'un fonds. Aucune donnée sur le locataire ne se garde ici.",
  input: z.object({
    property_id: z.string().max(32),
    name: z.string().trim().min(1).max(120).describe("Nom du logement ou de la chambre (« Appartement du rez-de-chaussée », « Chambre 2 »)"),
    ...unitInputs,
  }),
  async describe({ userId }, i) {
    const { property, units } = await context(userId, i.property_id);
    if (!takesUnits(property.kind)) throw new ToolError("Ce genre de bien ne se loue pas par logements (seulement un bien loué, un local, un parking ou le bien d'une SCI)");
    if (units.length >= UNITS_MAX) throw new ToolError(`Un bien ne porte pas plus de ${UNITS_MAX} logements`);
    if (unitNameTaken(units, i.name)) throw new ToolError(`Un logement de ce bien porte déjà le nom « ${i.name} » : corrige-le par update_rental_unit, ou donne un autre nom`);
    // Le premier logement reprend ce que le bien disait de sa location, pour ce qui n'est pas donné (`firstUnit`).
    const base = firstUnit(property, units.length);
    const unit = {
      rent_monthly: i.rent_monthly !== undefined ? i.rent_monthly : base.rent_monthly,
      deposit: i.deposit !== undefined ? i.deposit : base.deposit,
      lease_kind: i.lease_kind !== undefined ? i.lease_kind : base.lease_kind,
      lease_start: i.lease_start !== undefined ? i.lease_start : base.lease_start,
      next_rent_revision: i.next_rent_revision !== undefined ? i.next_rent_revision : base.next_rent_revision,
      vacant: i.vacant ?? false,
    };
    const d: string[] = [field(tr("Logement"), i.name), field(tr("Loyer mensuel"), amount(unit.rent_monthly))];
    if (i.surface != null) d.push(field(tr("Surface"), area(i.surface)));
    if (unit.deposit != null) d.push(field(tr("Dépôt de garantie"), amount(unit.deposit)));
    if (unit.lease_kind) d.push(field(tr("Bail"), unit.lease_kind));
    if (unit.lease_start) d.push(field(tr("Début du bail"), date(unit.lease_start)));
    if (unit.next_rent_revision) d.push(field(tr("Révision du loyer"), date(unit.next_rent_revision)));
    if (unit.vacant) d.push(field(tr("Occupation"), taken(true)));
    if (!units.length && (property.rent_monthly != null || property.lease_kind || property.lease_start)) d.push(tr("Premier logement de ce bien : il reprend le loyer et le bail que le bien portait, sauf ce qui est donné ici."));
    d.push(rentLine(property.rent_monthly == null ? null : Number(property.rent_monthly), rentAfter(units, { id: null, rent_monthly: unit.rent_monthly, vacant: unit.vacant })));
    return { label: tr("Ajouter un logement à « {nom} »", { nom: plain(property.name) }), details: d };
  },
  async run({ userId }, i) {
    const { property_id, ...unit } = i;
    const id = await saveRentalUnit(userId, property_id, null, written(unit));
    return after(userId, property_id, `Fait : logement ajouté (unit_id ${id}).`);
  },
});

const updateRentalUnit = writeTool({
  name: "update_rental_unit",
  description:
    "Corrige un logement ou une chambre loué à part sous un bien (property_id et unit_id donnés par get_property, sous rentals) : son nom, son loyer, sa surface, son dépôt de garantie, son bail (type, début, prochaine révision), et s'il est vide en ce moment (vacant : true quand le locataire part, false quand il est reloué). Ce qui n'est pas donné reste, null efface. Le loyer du bien est refait aussitôt : la somme de ceux qui sont loués. C'est par là que se corrige le loyer d'un bien loué par logements — update_property le refuse.",
  input: z.object({
    property_id: z.string().max(32),
    unit_id: z.number().int().positive(),
    name: z.string().trim().min(1).max(120).optional().describe("Nouveau nom du logement"),
    ...unitInputs,
  }),
  async describe({ userId }, i) {
    const { property, units } = await context(userId, i.property_id);
    const u = unitOf(units, i.unit_id);
    if (i.name !== undefined && unitNameTaken(units, i.name, u.id)) throw new ToolError(`Un autre logement de ce bien porte déjà le nom « ${i.name} »`);
    const d: string[] = [];
    if (i.name !== undefined && i.name !== u.name) d.push(change(tr("Nom"), u.name, i.name));
    if (i.rent_monthly !== undefined) d.push(change(tr("Loyer mensuel"), amount(u.rent_monthly), amount(i.rent_monthly)));
    if (i.surface !== undefined) d.push(change(tr("Surface"), area(u.surface), area(i.surface)));
    if (i.deposit !== undefined) d.push(change(tr("Dépôt de garantie"), amount(u.deposit), amount(i.deposit)));
    if (i.lease_kind !== undefined) d.push(change(tr("Bail"), u.lease_kind || "—", i.lease_kind || "—"));
    if (i.lease_start !== undefined) d.push(change(tr("Début du bail"), date(u.lease_start), date(i.lease_start)));
    if (i.next_rent_revision !== undefined) d.push(change(tr("Révision du loyer"), date(u.next_rent_revision), date(i.next_rent_revision)));
    if (i.vacant !== undefined && i.vacant !== u.vacant) d.push(change(tr("Occupation"), taken(u.vacant), taken(i.vacant)));
    if (!d.length) throw new ToolError("Aucune modification demandée");
    const rent = rentAfter(units, { id: u.id, rent_monthly: i.rent_monthly !== undefined ? i.rent_monthly : u.rent_monthly, vacant: i.vacant ?? u.vacant });
    if (rent !== rentalTotals(units).rent) d.push(rentLine(rentalTotals(units).rent, rent));
    return { label: tr("Modifier le logement « {logement} » de « {nom} »", { logement: u.name, nom: plain(property.name) }), details: d };
  },
  async run({ userId }, i) {
    const { property_id, unit_id, ...unit } = i;
    await saveRentalUnit(userId, property_id, unit_id, written(unit));
    return after(userId, property_id, "Fait : logement mis à jour.");
  },
});

const deleteRentalUnitTool = writeTool({
  name: "delete_rental_unit",
  description:
    "Retire un logement ou une chambre d'un bien (property_id et unit_id donnés par get_property, sous rentals) : saisi par erreur, ou réuni à un autre. Un logement dont le locataire est parti ne se retire pas : il se note vide (update_rental_unit, vacant : true). Le loyer du bien est refait avec ceux qui restent ; le DERNIER logement retiré rend au bien son loyer, son dépôt de garantie et son bail — le bien redevient un bien à un seul bail.",
  input: z.object({ property_id: z.string().max(32), unit_id: z.number().int().positive() }),
  async describe({ userId }, i) {
    const { property, units } = await context(userId, i.property_id);
    const u = unitOf(units, i.unit_id);
    const d: string[] = [field(tr("Loyer mensuel"), amount(u.rent_monthly))];
    if (u.vacant) d.push(field(tr("Occupation"), taken(true)));
    const rest = units.filter((x) => x.id !== u.id);
    if (rest.length) d.push(rentLine(rentalTotals(units).rent, rentalTotals(rest).rent));
    else {
      const back = givenBack(u);
      d.push(tr("Dernier logement de ce bien : son loyer, son dépôt de garantie et son bail redeviennent ceux du bien."));
      d.push(field(tr("Loyer du bien"), amount(back.rent_monthly)));
    }
    return { label: tr("Retirer le logement « {logement} » de « {nom} »", { logement: u.name, nom: plain(property.name) }), details: d };
  },
  async run({ userId }, i) {
    await deleteRentalUnit(userId, i.property_id, i.unit_id);
    return after(userId, i.property_id, "Fait : logement retiré.");
  },
});

export const logementsTools: Tool[] = [addRentalUnit, updateRentalUnit, deleteRentalUnitTool];
