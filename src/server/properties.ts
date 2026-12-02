import { exec, one, q } from "./db.ts";
import { ActionError } from "./actions.ts";
import { attachLoan, visibleLoan } from "./loans.ts";
import { snapshotWealth } from "./wealth.ts";
import { PROPERTY_KIND_IDS, SHARES_FACTS, isShares } from "../lib/properties.ts";
import { slug } from "../lib/slug.ts";
import { t as tr } from "../lib/i18n.ts";

/*
 * Biens immobiliers saisis à la main : ajouter, corriger, retirer. La valeur d'un bien vit dans le placement qui lui
 * est lié (`properties.asset_id`, catégorie « immobilier ») : c'est lui que compte le patrimoine, avec la part de
 * chacun. Ses crédits sont ceux de `loan_ids` (src/server/loans.ts). La lecture reste dans situation.ts.
 */

const own = "(owner_user_id IS NULL OR owner_user_id = ?)";
const ids = (list: string | null | undefined) => (list ?? "").split(",").map((s) => s.trim()).filter(Boolean);

type PropertyRow = { id: string; owner_user_id: number | null; name: string; kind: string; asset_id: number | null; loan_ids: string | null };
type AssetRow = { id: number; owner_user_id: number | null; name: string; category: string; share: number };

export type PropertyInput = Partial<{
  name: string;
  kind: string;
  city: string | null;
  surface: number | null;
  rooms: number | null;
  acquisitionDate: string | null;
  acquisitionPrice: number | null;
  acquisitionCosts: number | null;
  rentMonthly: number | null;
  chargesMonthly: number | null;
  deposit: number | null;
  leaseKind: string | null;
  leaseStart: string | null;
  nextRentRevision: string | null;
  taxRegime: string | null;
  /** Valeur estimée du bien entier (pas la part). */
  value: number;
  /** Commun au foyer, ou au seul membre qui le saisit. */
  shared: boolean;
  /** Part comptée pour chaque membre qui le voit (1 = en entier). */
  share: number;
  /** Crédits qui financent le bien. */
  loanIds: string[];
  /** À la création : un placement « immobilier » déjà saisi, qui devient la valeur de ce bien au lieu d'en créer un second. */
  assetId: number;
  /** Des parts d'un fonds (SCPI, OPCI…) : la société qui les gère, et leur nombre. Gardés parmi les faits clés de la fiche ; null les retire. */
  manager: string | null;
  units: number | null;
}>;

const COLUMNS: Record<string, string> = {
  kind: "kind",
  city: "city",
  surface: "surface",
  rooms: "rooms",
  acquisitionDate: "acquisition_date",
  acquisitionPrice: "acquisition_price",
  acquisitionCosts: "acquisition_costs",
  rentMonthly: "rent_monthly",
  chargesMonthly: "charges_monthly",
  deposit: "deposit",
  leaseKind: "lease_kind",
  leaseStart: "lease_start",
  nextRentRevision: "next_rent_revision",
  taxRegime: "tax_regime",
};

const visibleProperty = (userId: number, id: string) => one<PropertyRow>(`SELECT id, owner_user_id, name, kind, asset_id, loan_ids FROM properties WHERE id = ? AND ${own}`, [id, userId]);
const linkedTo = (assetId: number, except?: string) => one<{ name: string }>("SELECT name FROM properties WHERE asset_id = ? AND id <> ?", [assetId, except ?? ""]);

function check(b: PropertyInput) {
  if (b.kind !== undefined && !(PROPERTY_KIND_IDS as readonly string[]).includes(b.kind)) throw new ActionError(400, tr("Type de bien inconnu"));
  if (b.share !== undefined && !(b.share > 0 && b.share <= 1)) throw new ActionError(400, tr("La part se donne entre 1 et 100 %."));
  if (b.value !== undefined && !(b.value >= 0)) throw new ActionError(400, tr("Montant invalide"));
}

/** Un placement du même nom chez le même propriétaire : la base n'en veut qu'un (et un second se confondrait à l'écran). */
async function nameTaken(owner: number | null, name: string, except?: number) {
  return !!(await one("SELECT id FROM assets WHERE owner_user_id <=> ? AND name = ? AND id <> ?", [owner, name, except ?? 0]));
}

/** Le placement qui porte la valeur du bien : créé, ou mis au nom, au propriétaire et à la part du bien. */
async function writeAsset(p: { name: string; owner: number | null; assetId: number | null; loanIds: string[] }, b: { value?: number; share?: number; rename?: boolean; owner?: boolean }): Promise<number | null> {
  if (p.assetId == null) {
    // Sans valeur, rien à compter au patrimoine : le placement naîtra avec elle.
    if (b.value === undefined) return null;
    if (await nameTaken(p.owner, p.name)) throw new ActionError(409, tr("Un placement s'appelle déjà « {nom} » : donne un autre nom à ce bien.", { nom: p.name }));
    const order = Number((await one<{ n: number }>("SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM assets WHERE category = 'immobilier'"))?.n ?? 1);
    const r = await exec("INSERT INTO assets (owner_user_id, name, category, value, value_date, share, loan_ids, sort_order) VALUES (?, ?, 'immobilier', ?, CURDATE(), ?, ?, ?)", [
      p.owner,
      p.name,
      b.value,
      b.share ?? 1,
      p.loanIds.join(",") || null,
      order,
    ]);
    return r.insertId;
  }
  const sets: string[] = [];
  const params: unknown[] = [];
  if (b.value !== undefined) sets.push("value = ?", "value_date = CURDATE()"), params.push(b.value);
  if (b.share !== undefined) sets.push("share = ?"), params.push(b.share);
  if (b.rename || b.owner) {
    if (await nameTaken(p.owner, p.name, p.assetId)) throw new ActionError(409, tr("Un placement s'appelle déjà « {nom} » : donne un autre nom à ce bien.", { nom: p.name }));
    sets.push("name = ?", "owner_user_id = ?"), params.push(p.name, p.owner);
  }
  if (sets.length) await exec(`UPDATE assets SET ${sets.join(", ")} WHERE id = ?`, [...params, p.assetId]);
  return p.assetId;
}

/**
 * La société de gestion et le nombre de parts d'un bien détenu en parts : deux faits clés de sa fiche, que la saisie
 * tient à jour (un fait absent de la saisie reste). La société est aussi l'établissement du placement lié : c'est
 * elle que montre le tableau du patrimoine. `kind` : le genre du bien une fois enregistré, `before` celui qu'il
 * avait — ces deux faits n'ont de sens que pour des parts : un bien qui n'en est pas n'en reçoit pas, et celui qui
 * cesse d'en être (un genre choisi par erreur, puis corrigé) les perd.
 */
async function writeSharesFacts(owner: number | null, id: string, assetId: number | null, input: PropertyInput, kind: string, before?: string) {
  if (!isShares(kind) && !(before != null && isShares(before))) return;
  const b = isShares(kind) ? input : { manager: null, units: null };
  const facts: [string, string, string | number | null | undefined][] = [
    [SHARES_FACTS.manager, tr("Société de gestion"), b.manager === undefined ? undefined : b.manager?.trim() || null],
    [SHARES_FACTS.units, tr("Nombre de parts"), b.units],
  ];
  for (const [key, label, value] of facts) {
    if (value === undefined) continue;
    if (value === null) await exec("DELETE FROM facts WHERE entity_type = 'property' AND entity_id = ? AND fact_key = ?", [id, key]);
    else
      await exec(
        `INSERT INTO facts (owner_user_id, entity_type, entity_id, fact_key, label, value, as_of, sort_order) VALUES (?, 'property', ?, ?, ?, ?, CURDATE(), ?)
         ON DUPLICATE KEY UPDATE value = VALUES(value), as_of = VALUES(as_of), owner_user_id = VALUES(owner_user_id)`,
        [owner, id, key, label, String(value).slice(0, 500), key === SHARES_FACTS.manager ? 0 : 1],
      );
  }
  if (b.manager !== undefined && assetId != null) await exec("UPDATE assets SET institution = ? WHERE id = ?", [b.manager?.trim().slice(0, 255) || null, assetId]);
}

/** Ajoute un bien saisi à la main (`id` null), ou corrige un bien existant. Rend son identifiant. */
export async function saveProperty(userId: number, id: string | null, b: PropertyInput): Promise<string> {
  check(b);
  const cols = Object.entries(COLUMNS)
    .filter(([k]) => (b as Record<string, unknown>)[k] !== undefined)
    .map(([k, col]) => [col, (b as Record<string, unknown>)[k]] as const);
  // Les crédits rattachés sont ceux que le membre voit : jamais celui, privé, d'un autre.
  const loanIds = b.loanIds ? [...new Set(b.loanIds)] : undefined;
  for (const l of loanIds ?? []) if (!(await visibleLoan(userId, l))) throw new ActionError(404, tr("Crédit introuvable"));

  if (id == null) {
    const name = b.name?.trim().slice(0, 160);
    if (!name) throw new ActionError(400, tr("Donne un nom au nouveau bien."));
    if (b.value === undefined) throw new ActionError(400, tr("Indique la valeur estimée du bien."));
    const owner = b.shared ? null : userId;
    let assetId: number | null = null;
    if (b.assetId != null) {
      const a = await one<AssetRow>(`SELECT id, owner_user_id, name, category, share FROM assets WHERE id = ? AND closed = 0 AND ${own}`, [b.assetId, userId]);
      if (!a || a.category !== "immobilier") throw new ActionError(404, tr("Placement introuvable"));
      const other = await linkedTo(a.id);
      if (other) throw new ActionError(409, tr("Ce placement est déjà la valeur du bien « {nom} ».", { nom: other.name }));
      assetId = a.id;
    }
    const base = slug(name) || "bien";
    let newId = base;
    for (let i = 2; await one("SELECT id FROM properties WHERE id = ?", [newId]); i++) newId = `${base}-${i}`;
    assetId = await writeAsset({ name, owner, assetId, loanIds: loanIds ?? [] }, { value: b.value, share: b.share ?? 1, rename: assetId != null, owner: assetId != null });
    const order = Number((await one<{ n: number }>("SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM properties"))?.n ?? 1);
    const all = [["id", newId], ["owner_user_id", owner], ["name", name], ...(cols.some(([c]) => c === "kind") ? [] : [["kind", "residence_principale"]]), ...cols, ["asset_id", assetId], ["sort_order", order]] as (readonly [string, unknown])[];
    await exec(`INSERT INTO properties (${all.map(([c]) => c).join(", ")}) VALUES (${all.map(() => "?").join(", ")})`, all.map(([, v]) => v));
    for (const l of loanIds ?? []) await attachLoan(userId, l, newId);
    await writeSharesFacts(owner, newId, assetId, b, b.kind ?? "residence_principale");
    await snapshotWealth(userId);
    return newId;
  }

  const p = await visibleProperty(userId, id);
  if (!p) throw new ActionError(404, tr("Bien introuvable"));
  const name = b.name !== undefined ? b.name.trim().slice(0, 160) : p.name;
  if (!name) throw new ActionError(400, tr("Donne un nom au nouveau bien."));
  const owner = b.shared === undefined ? p.owner_user_id : b.shared ? null : userId;
  const renamed = name !== p.name;
  const moved = owner !== p.owner_user_id;
  const assetId = await writeAsset({ name, owner, assetId: p.asset_id, loanIds: ids(p.loan_ids) }, { value: b.value, share: b.share, rename: renamed, owner: moved });
  const sets = [...cols];
  if (renamed) sets.push(["name", name] as const);
  if (moved) sets.push(["owner_user_id", owner] as const);
  if (assetId !== p.asset_id) sets.push(["asset_id", assetId] as const);
  if (sets.length) await exec(`UPDATE properties SET ${sets.map(([c]) => `${c} = ?`).join(", ")} WHERE id = ?`, [...sets.map(([, v]) => v), id]);
  // Le bien change de mains avec ses faits clés : privés s'il le devient, communs sinon.
  if (moved) await exec("UPDATE facts SET owner_user_id = ? WHERE entity_type = 'property' AND entity_id = ?", [owner, id]);
  if (loanIds) {
    const before = ids(p.loan_ids);
    for (const l of before.filter((x) => !loanIds.includes(x))) await attachLoan(userId, l, null);
    for (const l of loanIds.filter((x) => !before.includes(x))) await attachLoan(userId, l, id);
  }
  // Le nom du bien est recopié sur ses crédits : il les suit.
  if (renamed) for (const l of loanIds ?? ids(p.loan_ids)) await exec("UPDATE loans SET property = ? WHERE id = ?", [name.slice(0, 60), l]);
  await writeSharesFacts(owner, id, assetId, b, b.kind ?? p.kind, p.kind);
  await snapshotWealth(userId);
  return id;
}

/**
 * Retire un bien : sa fiche, ses faits clés, ses taxes foncières et le placement qui portait sa valeur. Ses crédits
 * restent (ils sont toujours dus), ses documents, ses engagements et ses échéances aussi, détachés du bien.
 */
export async function deleteProperty(userId: number, id: string) {
  const p = await visibleProperty(userId, id);
  if (!p) throw new ActionError(404, tr("Bien introuvable"));
  for (const l of ids(p.loan_ids)) await exec("UPDATE loans SET property = '' WHERE id = ?", [l]);
  await exec("DELETE FROM facts WHERE entity_type = 'property' AND entity_id = ?", [id]);
  await exec("DELETE FROM property_taxes WHERE property_id = ?", [id]);
  await exec("UPDATE commitments SET property_id = NULL WHERE property_id = ?", [id]);
  await exec("UPDATE documents SET entity_type = NULL, entity_id = NULL WHERE entity_type = 'property' AND entity_id = ?", [id]);
  await exec("UPDATE agenda_items SET entity_type = NULL, entity_id = NULL WHERE entity_type = 'property' AND entity_id = ?", [id]);
  if (p.asset_id) {
    await exec("UPDATE goals SET asset_id = NULL WHERE asset_id = ?", [p.asset_id]);
    await exec("DELETE FROM assets WHERE id = ?", [p.asset_id]);
  }
  await exec("DELETE FROM properties WHERE id = ?", [id]);
  await snapshotWealth(userId);
}

/** Les placements « immobilier » du membre qui ne sont la valeur d'aucun bien : ce qu'un bien saisi peut reprendre. */
export async function looseEstateAssets(userId: number) {
  return q<{ id: number; name: string; value: number | null; share: number }>(
    `SELECT a.id, a.name, a.value, a.share FROM assets a WHERE a.category = 'immobilier' AND a.closed = 0 AND (a.owner_user_id IS NULL OR a.owner_user_id = ?)
       AND NOT EXISTS (SELECT 1 FROM properties p WHERE p.asset_id = a.id) ORDER BY a.sort_order, a.name`,
    [userId],
  );
}
