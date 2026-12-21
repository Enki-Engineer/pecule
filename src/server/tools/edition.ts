import { z } from "zod";
import { exec, one, q } from "../db.ts";
import { ActionError, updateAsset } from "../actions.ts";
import { categoryUse, changes, createCategory, deleteCategory, previewCategory, previewCategoryChange, previewPosteRename, renamePosteTo, updateCategory } from "../categories.ts";
import { saveProperty, type RightRow } from "../properties.ts";
import { leaseLocked, rentalUnits } from "../rental-units.ts";
import { carried, leaseTouched, type Lease } from "../../lib/rental-units.ts";
import { rightDetails, rightFields, rightGiven, rightInputs } from "./droits.ts";
import { countedAfter, memberSharesInput, mineIn, splitAsked, splitDetails, taxAfter, taxPayerGiven, taxPayerInput } from "./parts.ts";
import { TAX_PAYER_LABELS, taxPayerOf } from "../../lib/property-tax.ts";
import { assetShareSql, namedSplit, splitOf } from "../member-shares.ts";
import { splitText } from "../../lib/member-shares.ts";
import { applyFactPlan, entityFacts, saveCommitment } from "../situation.ts";
import { today } from "../region.ts";
import { CATEGORY_KIND_INFO, CATEGORY_KINDS, isCategoryKind, removable } from "../../lib/categories.ts";
import { factText, planFacts } from "../../lib/facts.ts";
import { COMMITMENT_TYPE_IDS, GROUP_NAME_MAX } from "../../lib/commitments.ts";
import { exactShare, sharePercent } from "../../lib/properties.ts";
import { EDITED_COLUMNS } from "./edition-columns.ts";
import { ToolError, change as changeLine, day, money, field, writeTool, type Tool } from "./registry.ts";
import { t as tr, td, tn } from "../../lib/i18n.ts";

/*
 * Modifications courantes demandées à l'assistant : valeur, bail et faits clés d'un bien, revenus du foyer
 * (salaire, bonus, loyers), nouvel engagement du budget, référentiel des catégories (renommer,
 * déplacer, créer, retirer, renommer un poste). Toutes soumises à confirmation et tracées dans le journal.
 */

const own = (alias = "") => `(${alias}owner_user_id IS NULL OR ${alias}owner_user_id = ?)`;
const fmt = (v: unknown) => (v == null || v === "" ? "—" : typeof v === "number" ? money(v) : String(v));
const change = (label: string, before: unknown, after: unknown) => changeLine(label, fmt(before), fmt(after));

/* ---------- Biens immobiliers ---------- */

type PropertyRow = { id: string; owner_user_id: number | null; name: string; asset_id: number | null; rent_monthly: number | null; charges_monthly: number | null; deposit: number | null; lease_kind: string | null; lease_start: string | null; next_rent_revision: string | null; tax_regime: string | null; tax_payer: string | null };

/** Un bien n'a pas de notes : ce qu'on veut retenir de lui s'écrit dans ses faits clés, que sa fiche affiche. */
const factInput = z.object({
  key: z.string().trim().min(1).max(60).describe("Identifiant du fait : le fact_key donné par get_property pour un fait existant, un identifiant court sans espace pour un nouveau (« dpe », « assurancePno »)"),
  label: z.string().trim().min(1).max(160).optional().describe("Libellé affiché sur la fiche ; obligatoire pour un nouveau fait, facultatif pour renommer un fait existant"),
  value: z.union([z.string().max(500), z.number()]).nullable().describe("Nouvelle valeur ; null retire le fait de la fiche"),
  unit: z.string().max(24).nullable().optional().describe("Unité (« m² », « par an ») ; sans elle, celle du fait existant est gardée"),
  as_of: day.optional().describe("Date à laquelle la valeur a été relevée (défaut : aujourd'hui)"),
});

const LEASE_COLUMNS: readonly string[] = ["rent_monthly", "deposit", "lease_kind", "lease_start", "next_rent_revision"];
const BY_UNITS = "Ce bien se loue par logements : son loyer, son dépôt de garantie et son bail se corrigent logement par logement (update_rental_unit ; les logements du bien et leur id sont dans get_property, sous rentals), jamais sur le bien — son loyer est la somme de ceux qui sont loués. Ses charges, son régime fiscal et sa valeur se corrigent ici.";
/** Ce que la demande dit du loyer et du bail du bien. */
const leaseAsked = (i: Partial<Lease>): Partial<Lease> => ({ rent_monthly: i.rent_monthly, deposit: i.deposit, lease_kind: i.lease_kind, lease_start: i.lease_start, next_rent_revision: i.next_rent_revision });

const updateProperty = writeTool({
  name: "update_property",
  description:
    "Met à jour un bien immobilier (property_id = id donné par get_property) : valeur estimée (après une estimation ou une simulation ; met à jour le placement lié et le patrimoine), quote-part du membre (share : un bien en indivision, une part corrigée ; pour un bien commun au foyer que les membres ne détiennent pas pour la même part, member_shares : la part de chacun par son prénom, à la place de share — share seul rend la même part à chaque membre), droit détenu (right : pleine propriété, nue-propriété ou usufruit, avec usufruct_birth, usufruct_end ou right_share pour le chiffrer — après une donation, une succession, ou au décès de l'usufruitier, quand la nue-propriété redevient pleine), loyer et charges mensuels, dépôt de garantie, type et début du bail, prochaine révision du loyer (pour un bien à un seul bail : un bien loué par logements — rentals dans get_property — les corrige logement par logement, par update_rental_unit), régime fiscal, qui paie sa taxe foncière (tax_payer, quand ce n'est pas la règle : un indivisaire qui la paie seul, un nu-propriétaire qui en paie sa part, un bien dont quelqu'un d'autre la règle), et ses faits clés (facts : ce que la fiche retient du bien — diagnostic, assurance, copropriété, travaux… ; un fait se corrige, s'ajoute ou se retire).",
  input: z.object({
    property_id: z.string().max(40),
    value: z.number().positive().optional().describe("Nouvelle valeur estimée du bien entier (pas la part)"),
    share: z.number().gt(0).max(1).optional().describe("Nouvelle quote-part comptée pour le membre, entre 0 et 1 (0.5 pour la moitié, 1 en entier ; un tiers en indivision : 0.3333, pris pour un tiers exact) ; la valeur reste celle du bien entier"),
    member_shares: memberSharesInput,
    ...rightInputs,
    rent_monthly: z.number().min(0).nullable().optional().describe("Loyer du bien entier, hors charges : la fiche en tire la part du membre"),
    charges_monthly: z.number().min(0).nullable().optional(),
    deposit: z.number().min(0).nullable().optional(),
    lease_kind: z.string().max(24).nullable().optional(),
    lease_start: day.nullable().optional(),
    next_rent_revision: day.nullable().optional(),
    tax_regime: z.string().max(40).nullable().optional(),
    tax_payer: taxPayerInput,
    facts: z.array(factInput).min(1).max(30).optional(),
  }),
  async describe({ userId }, i) {
    const p = await one<PropertyRow>(`SELECT * FROM properties WHERE id = ? AND ${own()}`, [i.property_id, userId]);
    if (!p) throw new ToolError("Bien introuvable");
    const d: string[] = [];
    if (i.value !== undefined || i.share !== undefined || i.member_shares || rightGiven(i)) {
      // Le placement lié se lit comme la fiche le lit : commun, ou à ce membre ; `share` : la part qui revient au
      // membre, la sienne quand le bien est réparti membre par membre.
      const a = p.asset_id
        ? await one<{ value: number | null; share: number; owner_user_id: number | null } & RightRow>(
            `SELECT a.value, a.owner_user_id, ${assetShareSql("a")} AS share, a.right_kind, a.right_share, a.usufruct_birth, a.usufruct_end FROM assets a WHERE a.id = ? AND (a.owner_user_id IS NULL OR a.owner_user_id = ?)`,
            [userId, p.asset_id, userId],
          )
        : null;
      if (!a) throw new ToolError("Ce bien n'est relié à aucun placement : sa valeur, sa part et le droit détenu ne peuvent pas être modifiés ici");
      const pct = (share: number) => `${sharePercent(share)} %`;
      // La répartition entre les membres : celle d'avant, et celle qui est demandée (refusée ici si elle ne tient pas).
      const before = p.asset_id ? await splitOf("asset", p.asset_id) : null;
      const split = await splitAsked(i, p.owner_user_id);
      // La valeur gardée pour un seul membre sous un bien commun ne se répartit pas : l'écriture le refuserait.
      if (split && a.owner_user_id != null) throw new ToolError("La valeur de ce bien est gardée pour un seul membre : une part par membre ne se donne que pour ce qui est commun au foyer");
      // La part telle qu'elle sera gardée : 0.3333 est un tiers, et la confirmation chiffre un tiers.
      const given = i.share === undefined ? undefined : exactShare(i.share);
      const share = split ? mineIn(split, userId) : (given ?? Number(a?.share ?? 1));
      const value = i.value ?? (a?.value != null ? Number(a.value) : null);
      if (i.value !== undefined) d.push(change(tr("Valeur estimée"), a?.value != null ? Number(a.value) : null, i.value));
      if (split) d.push(changeLine(tr("Répartition entre les membres"), before ? splitText(before) : tr("{part} pour chaque membre", { part: pct(Number(a?.share ?? 1)) }), splitText(await namedSplit(split))), ...(await splitDetails(split, value)));
      else if (given !== undefined && before) d.push(changeLine(tr("Répartition entre les membres"), splitText(before), tr("{part} pour chaque membre", { part: pct(given) })));
      else if (given !== undefined) d.push(changeLine(tr("Quote-part"), pct(Number(a?.share ?? 1)), pct(given)));
      if (!split && share < 1 && value != null) d.push(tr("Votre part ({pct} %) : {montant}", { pct: sharePercent(share), montant: money(value * share) }));
      // Le droit détenu : ce qu'il était et ce qu'il devient (refusé s'il manque de quoi le chiffrer) ; et, pour une
      // nue-propriété ou un usufruit, ce que le patrimoine comptera une fois la valeur ou la quote-part corrigée.
      d.push(...rightDetails(i, { before: a, value, share }));
    }
    // Un bien loué par logements tire d'eux son loyer et son bail : refusé ici, avec l'outil qui les corrige.
    const units = await rentalUnits(p.id);
    if (units.length && leaseTouched(carried(units), leaseAsked(i))) throw new ToolError(BY_UNITS);
    if (i.rent_monthly !== undefined) d.push(change(tr("Loyer mensuel"), p.rent_monthly != null ? Number(p.rent_monthly) : null, i.rent_monthly));
    if (i.charges_monthly !== undefined) d.push(change(tr("Charges mensuelles"), p.charges_monthly != null ? Number(p.charges_monthly) : null, i.charges_monthly));
    if (i.deposit !== undefined) d.push(change(tr("Dépôt de garantie"), p.deposit != null ? Number(p.deposit) : null, i.deposit));
    if (i.lease_kind !== undefined) d.push(change(tr("Bail"), p.lease_kind, i.lease_kind));
    if (i.lease_start !== undefined) d.push(change(tr("Début du bail"), p.lease_start, i.lease_start));
    if (i.next_rent_revision !== undefined) d.push(change(tr("Révision du loyer"), p.next_rent_revision, i.next_rent_revision));
    if (i.tax_regime !== undefined) d.push(change(tr("Régime fiscal"), p.tax_regime, i.tax_regime));
    if (i.tax_payer !== undefined) d.push(changeLine(tr("Taxe foncière payée"), tr(TAX_PAYER_LABELS[taxPayerOf(p.tax_payer) ?? "regle"]), tr(TAX_PAYER_LABELS[i.tax_payer])));
    if (i.facts) {
      const plan = planFacts(await entityFacts(userId, "property", p.id), i.facts, today());
      if (plan.unknown.length) throw new ToolError(`Fait clé inconnu : ${plan.unknown.join(", ")} — pour l'ajouter, donne son libellé (label) ; les faits existants et leur fact_key sont dans get_property`);
      for (const f of plan.set) d.push(changeLine(f.label, f.before ?? "—", factText(f.value, f.unit)));
      for (const f of plan.remove) d.push(tr("Fait clé retiré : {nom}", { nom: f.label }));
    }
    if (!d.length) throw new ToolError("Aucune modification demandée");
    return { label: tr("Modifier le bien « {nom} »", { nom: p.name.replace(/^\p{Extended_Pictographic}\s*/u, "") }), details: d };
  },
  async run({ userId }, i) {
    const p = await one<PropertyRow>(`SELECT * FROM properties WHERE id = ? AND ${own()}`, [i.property_id, userId]);
    if (!p) throw new ToolError("Bien introuvable");
    if (i.value !== undefined && p.asset_id) await updateAsset(userId, p.asset_id, { value: i.value });
    // La quote-part passe par l'écriture de la fiche : c'est elle qui tient le placement lié et refait le patrimoine.
    if ((i.share !== undefined || i.member_shares || rightGiven(i)) && p.asset_id && (await one(`SELECT id FROM assets WHERE id = ? AND ${own()}`, [p.asset_id, userId]))) {
      const split = await splitAsked(i, p.owner_user_id);
      await saveProperty(userId, p.id, { ...(split ? { memberShares: split } : i.share !== undefined && { share: i.share }), ...rightFields(i) });
    }
    // Le loyer et le bail d'un bien loué par logements ne s'écrivent pas ici : `leaseLocked` refuse ce qui les
    // changerait, et ce qui ne fait que les redire n'est pas écrit.
    const byUnits = await leaseLocked(p.id, leaseAsked(i));
    const cols = EDITED_COLUMNS.properties.filter((c) => i[c] !== undefined && !(byUnits && LEASE_COLUMNS.includes(c)));
    if (cols.length) await exec(`UPDATE properties SET ${cols.map((c) => `${c} = ?`).join(", ")} WHERE id = ?`, [...cols.map((c) => i[c]), p.id]);
    if (i.tax_payer !== undefined) await exec("UPDATE properties SET tax_payer = ? WHERE id = ?", [taxPayerGiven(i.tax_payer), p.id]);
    if (i.facts) {
      const plan = planFacts(await entityFacts(userId, "property", p.id), i.facts, today());
      if (plan.unknown.length) throw new ToolError(`Fait clé inconnu : ${plan.unknown.join(", ")}`);
      // Un fait suit le bien : commun si le bien l'est, privé sinon.
      await applyFactPlan(p.owner_user_id, "property", p.id, plan);
    }
    // La taxe foncière n'est redite que si la demande y touche — le choix de qui la paie, la part ou le droit détenu.
    const tax = i.tax_payer !== undefined || i.share !== undefined || i.member_shares || rightGiven(i) ? await taxAfter(userId, p.id) : "";
    return `Fait : bien mis à jour (valeur, patrimoine et indicateurs recalculés). ${await countedAfter(userId, p.id)} ${tax}`.replace(/\s+/g, " ").trim();
  },
});

/* ---------- Revenus du foyer ---------- */

type IncomeRow = { id: number; person: string; label: string; kind: string; monthly: number | null; annual_gross: number | null; valid_from: string | null; valid_to: string | null; notes: string | null };

const incomeInput = {
  label: z.string().max(160).optional(),
  monthly: z.number().min(0).nullable().optional().describe("Net mensuel compté dans le budget (null pour un versement annuel comme un bonus)"),
  annual_gross: z.number().min(0).nullable().optional().describe("Brut annuel (bonus, salaire annuel brut)"),
  valid_from: day.nullable().optional(),
  valid_to: day.nullable().optional().describe("Fin (revenu arrêté)"),
  notes: z.string().max(4000).nullable().optional(),
};

const updateIncome = writeTool({
  name: "update_income_source",
  description:
    "Met à jour un revenu du foyer (id = champ id des revenus de get_budget) : salaire net mensuel, brut annuel, bonus de l'année, loyer perçu, coupons… ; intitulé, dates, notes. Le reste à vivre et le budget sont recalculés.",
  input: z.object({ income_id: z.number().int(), ...incomeInput }),
  async describe({ userId }, i) {
    const r = await one<IncomeRow>(`SELECT * FROM income_sources WHERE id = ? AND ${own()}`, [i.income_id, userId]);
    if (!r) throw new ToolError("Revenu introuvable");
    const d: string[] = [];
    if (i.label !== undefined) d.push(change(tr("Intitulé"), r.label, i.label));
    if (i.monthly !== undefined) d.push(change(tr("Mensuel net"), r.monthly != null ? Number(r.monthly) : null, i.monthly));
    if (i.annual_gross !== undefined) d.push(change(tr("Brut annuel"), r.annual_gross != null ? Number(r.annual_gross) : null, i.annual_gross));
    if (i.valid_from !== undefined) d.push(change(tr("Depuis"), r.valid_from, i.valid_from));
    if (i.valid_to !== undefined) d.push(change(tr("Jusqu'au"), r.valid_to, i.valid_to));
    if (i.notes !== undefined) d.push(tr("Notes réécrites"));
    if (!d.length) throw new ToolError("Aucune modification demandée");
    return { label: tr("Modifier le revenu « {nom} » ({personne})", { nom: r.label, personne: r.person }), details: d };
  },
  async run({ userId }, i) {
    const r = await one<IncomeRow>(`SELECT * FROM income_sources WHERE id = ? AND ${own()}`, [i.income_id, userId]);
    if (!r) throw new ToolError("Revenu introuvable");
    const cols = EDITED_COLUMNS.income_sources.filter((k) => i[k] !== undefined);
    if (cols.length) await exec(`UPDATE income_sources SET ${cols.map((c) => `${c} = ?`).join(", ")} WHERE id = ?`, [...cols.map((c) => i[c]), r.id]);
    return "Fait : revenu mis à jour.";
  },
});

const addIncome = writeTool({
  name: "add_income_source",
  description: "Ajoute un revenu du foyer (nouveau salaire, prime ponctuelle, loyer, pension…).",
  input: z.object({
    person: z.string().min(2).max(16).describe("Prénom du membre concerné, ou « Foyer »"),
    kind: z.enum(["salaire", "bonus", "loyer", "autre"]),
    ...incomeInput,
    label: z.string().min(2).max(160),
    private: z.boolean().optional().describe("Visible seulement par l'utilisateur connecté"),
  }),
  async describe(_ctx, i) {
    return {
      label: tr("Ajouter le revenu « {nom} » ({personne})", { nom: i.label, personne: i.person }),
      details: [i.monthly != null ? field(tr("Mensuel net"), money(i.monthly)) : null, i.annual_gross != null ? field(tr("Brut annuel"), money(i.annual_gross)) : null, i.valid_from ? tr("Depuis le {date}", { date: i.valid_from }) : null].filter(
        (x): x is string => !!x,
      ),
    };
  },
  async run({ userId }, i) {
    const max = await one<{ m: number | null }>("SELECT MAX(sort_order) AS m FROM income_sources");
    await exec(
      "INSERT INTO income_sources (owner_user_id, person, label, kind, monthly, annual_gross, valid_from, valid_to, notes, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [i.private ? userId : null, i.person, i.label, i.kind, i.monthly ?? null, i.annual_gross ?? null, i.valid_from ?? null, i.valid_to ?? null, i.notes ?? null, (max?.m ?? 0) + 1],
    );
    return "Fait : revenu ajouté.";
  },
});

/* ---------- Engagements du budget ---------- */

const addCommitment = writeTool({
  name: "add_commitment",
  description:
    "Ajoute un engagement récurrent au budget (abonnement, assurance, crédit, taxe, garde, budget courant) : intitulé, type, montant mensuel ou annuel, catégorie, fournisseur, dates.",
  input: z.object({
    label: z.string().min(2).max(160),
    type: z.enum(COMMITMENT_TYPE_IDS),
    group_name: z.string().max(GROUP_NAME_MAX).nullable().optional().describe("Groupe d'affichage (ex. « Logement », « Abonnements »)"),
    monthly: z.number().min(0).nullable().optional(),
    annual: z.number().min(0).nullable().optional(),
    category_id: z.string().max(16).nullable().optional(),
    provider: z.string().max(120).nullable().optional(),
    property_id: z.string().max(40).nullable().optional(),
    start_date: day.nullable().optional(),
    renewal_date: day.nullable().optional(),
    notes: z.string().max(4000).nullable().optional(),
    private: z.boolean().optional(),
  }),
  async describe(_ctx, i) {
    if (i.monthly == null && i.annual == null) throw new ToolError("Indiquer un montant mensuel ou annuel");
    if (i.category_id && !(await one("SELECT id FROM categories WHERE id = ?", [i.category_id]))) throw new ToolError(`Catégorie inconnue : ${i.category_id}`);
    return {
      label: tr("Ajouter l'engagement « {nom} »", { nom: i.label }),
      details: [
        i.monthly != null ? tr("{montant} par mois", { montant: money(i.monthly) }) : tr("{montant} par an", { montant: money(i.annual!) }),
        i.provider ? field(tr("Fournisseur"), i.provider) : null,
        i.group_name ? field(tr("Groupe"), td(i.group_name)) : null,
      ].filter((x): x is string => !!x),
    };
  },
  async run({ userId }, i) {
    await saveCommitment(userId, null, {
      label: i.label,
      type: i.type,
      groupName: i.group_name,
      status: "actif",
      monthly: i.monthly,
      annual: i.annual,
      categoryId: i.category_id,
      provider: i.provider,
      propertyId: i.property_id,
      startDate: i.start_date,
      renewalDate: i.renewal_date,
      notes: i.notes,
      private: i.private,
    });
    return "Fait : engagement ajouté au budget.";
  },
});

/* ---------- Référentiel des catégories ---------- */

/*
 * Les mêmes écritures que l'écran (Réglages → Classement) : `src/server/categories.ts` contrôle, range et écrit ;
 * l'outil ne fait que dire ce qui va changer.
 */

/** Type d'une catégorie dans un texte de confirmation : l'identifiant reste la valeur, on ne traduit qu'à l'affichage. */
const kindLabel = (kind: string) => (isCategoryKind(kind) ? tr(CATEGORY_KIND_INFO[kind].label) : kind);

const updateCategoryTool = writeTool({
  name: "update_category",
  description:
    "Modifie une catégorie du référentiel (category_id = code) : nouveau nom, poste (groupe) de rattachement — un poste existant, ou un nouveau —, description. Changer le type (depense, revenu, epargne, interne) change les totaux : à ne faire que sur demande explicite. Son code ne change pas : ses opérations la suivent.",
  input: z.object({
    category_id: z.string().max(16),
    name: z.string().min(2).max(120).optional(),
    poste: z.string().min(2).max(120).optional(),
    kind: z.enum(CATEGORY_KINDS).optional(),
    description: z.string().max(2000).nullable().optional(),
  }),
  async describe({ userId }, i) {
    const ch = await previewCategoryChange(i.category_id, i);
    if (!changes(ch)) throw new ToolError("Aucune modification demandée : la catégorie porte déjà ces valeurs");
    const c = ch.category;
    const use = await categoryUse(userId, c.id);
    const d: string[] = [];
    // Le nom actuel se lit dans la langue du membre ; le nouveau nom s'écrit tel qu'il sera enregistré.
    if (ch.name !== undefined) d.push(change(tr("Nom"), td(c.name), ch.name));
    if (ch.poste !== undefined) d.push(change(tr("Poste"), td(c.poste), ch.newPoste ? tr("{poste} (nouveau poste)", { poste: ch.poste }) : td(ch.poste)));
    if (ch.kind !== undefined) d.push(change(tr("Type"), kindLabel(c.kind), kindLabel(ch.kind)), tr("Attention : les totaux (dépenses, revenus, épargne) changent pour toutes ses opérations"));
    if (ch.description !== undefined) d.push(tr("Description réécrite"));
    d.push(tn("{n} opération dans cette catégorie, classement inchangé", "{n} opérations dans cette catégorie, classement inchangé", use.operations + use.aside));
    return { label: tr("Modifier la catégorie {code} « {nom} »", { code: c.id, nom: td(c.name) }), details: d };
  },
  async run(_ctx, i) {
    await updateCategory(i.category_id, i);
    return "Fait : catégorie modifiée.";
  },
});

const createCategoryTool = writeTool({
  name: "create_category",
  description:
    "Crée une catégorie dans le référentiel (ex. « Formation » dans Loisirs ou un nouveau poste) : nom, poste, type. Le code est attribué automatiquement à la suite de son poste. Vérifier d'abord qu'une catégorie proche n'existe pas (list_categories) : un nom ne se donne qu'une fois.",
  input: z.object({
    name: z.string().min(2).max(120),
    poste: z.string().min(2).max(120),
    kind: z.enum(CATEGORY_KINDS),
    description: z.string().max(2000).optional(),
  }),
  async describe(_ctx, i) {
    const plan = await previewCategory(i);
    return {
      label: tr("Créer la catégorie « {nom} » ({code})", { nom: plan.name, code: plan.id }),
      details: [
        plan.newPoste ? tr("Poste : {poste} (nouveau poste)", { poste: plan.poste }) : field(tr("Poste"), td(plan.poste)),
        field(tr("Type"), kindLabel(plan.kind)),
        ...(plan.posteKind !== null && plan.posteKind !== plan.kind ? [tr("Attention : les autres catégories du poste sont de type {type}", { type: kindLabel(plan.posteKind) })] : []),
      ],
    };
  },
  async run(_ctx, i) {
    const c = await createCategory(i);
    return `Fait : catégorie ${c.id} « ${c.name} » créée.`;
  },
});

const deleteCategoryTool = writeTool({
  name: "delete_category",
  description:
    "Retire une catégorie du référentiel (category_id = code), seulement si plus rien n'y est classé : ni opération, ni article de facture, ni enveloppe du budget. Sinon l'outil dit ce qui la retient : reclasser d'abord ses opérations (search_transactions avec category_id, puis categorize_transactions). Ses règles de classement partent avec elle.",
  input: z.object({ category_id: z.string().max(16) }),
  async describe({ userId }, i) {
    const c = await one<{ id: string; name: string; poste: string | null }>("SELECT id, name, poste FROM categories WHERE id = ?", [i.category_id]);
    if (!c) throw new ToolError(`Catégorie inconnue : ${i.category_id}`);
    const use = await categoryUse(userId, c.id);
    if (!removable(use)) {
      const held = [
        use.operations ? `${use.operations} opération(s)` : null,
        use.aside ? `${use.aside} opération(s) d'un compte hors des statistiques du membre` : null,
        use.invoices ? `${use.invoices} facture(s) dont un article y est classé` : null,
        use.envelopes ? `${use.envelopes} enveloppe(s) du budget` : null,
        use.elsewhere ? "ce qu'un autre membre du foyer garde pour lui (une facture ou une enveloppe privée)" : null,
      ].filter((x): x is string => !!x);
      throw new ToolError(`La catégorie ${c.id} « ${c.name} » sert encore et ne peut pas être retirée : ${held.join(" ; ")}. Reclasser ou retirer d'abord ce qui la porte.`);
    }
    return {
      label: tr("Retirer la catégorie {code} « {nom} »", { code: c.id, nom: td(c.name) }),
      details: [
        ...(c.poste ? [field(tr("Poste"), td(c.poste))] : []),
        tr("Plus rien n'y est classé."),
        ...(use.rules ? [tn("Sa règle de classement part avec elle.", "Ses {n} règles de classement partent avec elle.", use.rules)] : []),
        ...(use.commitments ? [tn("{n} ligne du budget ne classera plus ses prélèvements ici.", "{n} lignes du budget ne classeront plus leurs prélèvements ici.", use.commitments)] : []),
      ],
    };
  },
  async run({ userId }, i) {
    const r = await deleteCategory(userId, i.category_id);
    return `Fait : catégorie ${r.id} « ${r.name} » retirée${r.rules ? `, avec ${r.rules} règle(s) de classement` : ""}.`;
  },
});

const renamePosteTool = writeTool({
  name: "rename_poste",
  description:
    "Renomme un poste (groupe de catégories, ex. « Divers & Imprévus ») : toutes ses catégories suivent, et les enveloppes posées sur lui. Sous le nom d'un poste qui existe déjà, les deux postes sont réunis : la confirmation le dit.",
  input: z.object({ from: z.string().min(2).max(120), to: z.string().min(2).max(120) }),
  async describe(ctx, i) {
    const plan = await previewPosteRename(i.from, i.to).catch((e: unknown) => {
      throw e instanceof ActionError && e.status === 404 ? new ToolError(`Poste inconnu : « ${i.from} »`) : e;
    });
    if (plan.to === plan.from) throw new ToolError("Aucune modification demandée : le poste porte déjà ce nom");
    const cats = await q<{ id: string; name: string }>("SELECT id, name FROM categories WHERE poste = ? ORDER BY sort_order, id", [plan.from]);
    // Seules les enveloppes que le membre voit sont annoncées : celles d'un autre suivent sans être montrées.
    const envelope = await one("SELECT 1 AS x FROM envelopes WHERE scope = 'poste' AND ref = ? AND (owner_user_id IS NULL OR owner_user_id = ?) LIMIT 1", [plan.from, ctx.userId]);
    return {
      label: plan.into ? tr("Réunir le poste « {ancien} » au poste « {nouveau} »", { ancien: td(plan.from), nouveau: td(plan.to) }) : tr("Renommer le poste « {ancien} » en « {nouveau} »", { ancien: td(plan.from), nouveau: plan.to }),
      details: [
        ...(plan.into ? [tr("Le poste « {nouveau} » existe déjà : ses catégories et celles-ci n'en feront plus qu'un", { nouveau: td(plan.to) })] : []),
        ...cats.slice(0, 8).map((c) => `${c.id} · ${td(c.name)}`),
        ...(envelope ? [tr("L'enveloppe posée sur ce poste le suit")] : []),
      ],
    };
  },
  async run(_ctx, i) {
    const r = await renamePosteTo(i.from, i.to, true);
    return `Fait : ${r.categories} catégorie(s) rattachée(s) au poste « ${r.to} ».`;
  },
});

export const editionTools: Tool[] = [updateProperty, updateIncome, addIncome, addCommitment, updateCategoryTool, createCategoryTool, deleteCategoryTool, renamePosteTool];
