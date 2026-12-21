import { z } from "zod";
import { payslipHistory } from "../payslips.ts";
import {
  applyFactPlan,
  budget,
  deleteCommitment,
  deleteProjectionPocket,
  entityFacts,
  listProperties,
  projectionPocket,
  projectionsFor,
  propertyDetail,
  retirement,
  saveCommitment,
  saveProjections,
  saveRetirement,
  setReturnOwner,
  taxes,
  visibleCommitment,
} from "../situation.ts";
import { ToolError, change, day, money, month, field, longDate, r2, readTool, today, writeTool } from "./registry.ts";
import { figuresRead, taxRead } from "./parts.ts";
import { propertyReading } from "../../lib/property-reading.ts";
import { rentalsReading, type RentalUnit } from "../../lib/rental-units.ts";
import { locale, t as tr, td, tk, tn } from "../../lib/i18n.ts";
import { JOINT, returnTotals, taxYears } from "../../lib/taxes.ts";
import { withholdingRate } from "../../lib/payslips.ts";
import { careerPeriodOfMember, deleteCareerPeriod, deleteScenario, estimatedPension, estimatedScenarioPlan, saveEstimatedScenario, savePayslip, saveTaxReturn, scenarioOfMember, updateScenario, type CareerRow, type EstimateInput } from "../situation-edit.ts";
import { LEVIES, LEVY_LABELS, PENSION_SCALES, adjustmentText, birthOf } from "../../lib/pension.ts";
import { ageParts, labelStem, sameFactKey, scenarioName, scenarioNote } from "../../lib/retirement.ts";
import { factText, planFacts } from "../../lib/facts.ts";
import { one, q } from "../db.ts";
import { userAccountsSql } from "../actions.ts";
import { recurringNow } from "../flows.ts";
import { lineLoads, matchBudget, offBudget, type BudgetLine, type RecurringSeries } from "../../lib/recurring.ts";
import { inFrench } from "../../lib/transfers.ts";
import { COMMITMENT_TYPE_IDS, GROUP_NAME_MAX, hasMotif, identityPatch, isCounted, typeLabelOf } from "../../lib/commitments.ts";
import { linkDebit, linkPlan, type LinkRefusal } from "../debit-link.ts";
import { displayLabel } from "../../lib/labels.ts";

/* Situation du foyer : immobilier, budget, impôts, retraite, projections. */

/**
 * Les indicateurs d'un bien, avec leur lecture pour l'assistant quand le bien n'est pas compté en entier pour le
 * membre (`propertyReading`) : la fiche de l'écran, elle, ne la reçoit pas — elle a son encart « Ta part ».
 */
function read<F extends Parameters<typeof figuresRead>[1]>(property: { rent_monthly: number | null }, figures: F): F & { reading?: string } {
  const reading = propertyReading(figuresRead(property, figures), money);
  return reading ? { ...figures, reading } : figures;
}

/** Ce qu'un bien loué par logements en dit à l'assistant, en clair ; rien pour un bien à un seul bail. */
function rentalsRead(units: RentalUnit[]): { rentals_reading?: string } {
  const reading = rentalsReading(units, money);
  return reading ? { rentals_reading: reading } : {};
}

const getProperty = readTool({
  name: "get_property",
  progress: tk("Lecture de la fiche du bien…"),
  description:
    "Biens immobiliers du foyer (résidence principale, biens loués, parts de SCI) : sans property_id, la liste avec valeur, capital restant dû, équité, loyer, rendement brut et cash-flow — ceux du bien entier ; figures.share est la quote-part du membre (moins de 1 : bien commun au foyer ou en indivision ; 0 : un bien commun dont il ne détient rien), figures.memberShares la part de chaque membre quand un bien commun n'est pas détenu pour la même part par chacun (null sinon : figures.share vaut alors pour chaque membre), et figures.mine ce qui lui en revient, ce que compte son patrimoine (sa part de la valeur, du loyer, et de chaque crédit la part que ce crédit porte) ; figures.right est le droit qu'il détient (kind : pleine, nue ou usufruit) et, pour un bien démembré, ce que vaut ce droit en part de la pleine propriété (rate) et d'où vient ce chiffre (basis : main, viager ou duree pour le barème fiscal, eteint) — figures.mine.value le compte, figures.mine.full est la même part en pleine propriété, et un nu-propriétaire ne touche pas le loyer ; figures.reading, quand il est là, dit en clair ce que le patrimoine du membre compte de ce bien et ce qui reste à vérifier avec lui (un crédit compté pour une part plus grande que le bien) : s'y fier, et ne jamais lui attribuer les chiffres du bien entier ; figures.tax dit ce qui est à sa charge dans la taxe foncière du bien (rate : la part, de 0 à 1 ; basis : entier, part = sa quote-part, nue = nu-propriétaire, c'est l'usufruitier qui la doit, usufruit, societe = une société détient le bien (SCI, fonds), c'est elle qui la paie, choix-tout / choix-part / choix-rien = ce que la fiche dit de qui la paie ; payer : ce choix, null pour la règle ; reading : la même chose en clair) ; rentals : les logements ou les chambres loués à part sous le bien — un immeuble, une maison divisée en appartements, une colocation —, chacun avec son id, son loyer, son dépôt de garantie, son bail, et vacant s'il est vide en ce moment ; le loyer du bien (rent_monthly) est alors la somme de ceux qui sont loués, rentals_reading le dit en clair, et il se corrige logement par logement (add_rental_unit, update_rental_unit, delete_rental_unit), jamais sur le bien ; une liste vide : le bien n'a qu'un bail, le sien ; avec property_id, la fiche complète (faits clés, bail, crédits, documents, taxes foncières — total est celui du bien entier, mine ce qui en est à la charge du membre —, engagements, tâches).",
  input: z.object({ property_id: z.string().max(32).optional() }),
  async run({ userId }, { property_id }) {
    if (!property_id) return { properties: (await listProperties(userId)).map((p) => ({ ...p, ...rentalsRead(p.rentals), figures: { ...read(p, p.figures), tax: taxRead(p.figures.tax) } })) };
    const d = await propertyDetail(userId, property_id);
    if (!d) throw new ToolError("Bien introuvable");
    // `d.taxes` est rangé de la plus récente à la plus ancienne : la première est celle que la phrase chiffre.
    return { ...d, ...rentalsRead(d.rentals), figures: { ...read(d.property, d.figures), tax: taxRead(d.figures.tax, d.taxes[0]) } };
  },
});

const getBudget = readTool({
  name: "get_budget",
  progress: tk("Calcul du budget…"),
  description:
    "Budget du foyer : engagements récurrents (frais fixes, crédits, assurances, abonnements, taxes, garde, budgets courants) avec statut, montant mensuel et dernier prélèvement retrouvé (last_seen : son jour et son montant ; total et count disent ce que ce mois-là a porté en tout — un contrat prélevé en deux fois se lit au total du mois, pas à son dernier prélèvement) ; revenus du foyer ; totaux recalculés (charges fixes, revenus, reste à vivre) et dépenses réelles par poste. " +
    "Reste réel (totals.remainingAfterActual, totals.actualMonthly, actualByPoste) : ce qu'il reste par mois une fois retranché ce que le foyer dépense vraiment, sous la comparaison que le membre a choisie à l'écran — remainder.choice : period = 3m (les 3 derniers mois complets), 12m (les 12 derniers, le choix d'origine), annee (les mois complets de l'année en cours ; en janvier, l'année qui vient de finir) ou type (le mois type : le mois médian des 12 derniers, qu'un mois exceptionnel ne déplace pas) ; income = saisis (les revenus saisis au budget) ou reels (ce qui est vraiment entré sur les mêmes mois : salaires, remboursements, primes, apports d'un autre compte). " +
    "remainder.figures[period][income] donne ce reste sous chaque comparaison (remaining, income, spending par mois ; months : les mois comptés — moins que la période n'en demande, asked, quand l'historique est plus court ; previous : les mêmes mois un an plus tôt, nul si l'historique ne les couvre pas) : cite toujours la période et les revenus du chiffre que tu donnes, et celui de remainder.choice d'abord, c'est celui que le membre a sous les yeux. Pour le mois type avec les revenus réels, remaining est le solde médian des mois, pas income moins spending. remainder.bars : les douze derniers mois complets un à un (income : ce qui est entré, spending : ce qui a été dépensé). remainder.byPoste : les dépenses moyennes par poste de chaque période (le mois type ne se découpe pas par poste : lire 12m). Rien n'est écarté du calcul : une dépense exceptionnelle reste comptée, c'est la période qui la pondère. " +
    "fixedByType donne les charges fixes par type d'engagement (credit, assurance, abonnement, taxe, garde, budget) : nombre d'engagements en cours, total par mois et par an — pour « combien me coûtent toutes mes assurances », quels que soient leurs groupes ; c'est le total de la vue « Par type » de l'écran Budget.",
  input: z.object({}),
  run: ({ userId }) => budget(userId),
});


const getRecurring = readTool({
  name: "get_recurring",
  progress: tk("Recherche de ce qui revient chaque mois…"),
  description:
    "Ce qui revient chaque mois d'après l'historique des comptes, dans la vue de l'utilisateur : prélèvements, abonnements payés par carte, virements réguliers, salaire, loyers. Pour chaque série : son nom, son montant habituel, son jour dans le mois, le nombre de mois où elle est passée, sa catégorie, son moyen de paiement, et la ligne du budget qui la porte déjà (engagement ou revenu), s'il y en a une. " +
    "À utiliser pour « quels sont mes abonnements », « mes charges fixes », « qu'est-ce qui tombe chaque mois », et pour faire le point au démarrage : une série sans ligne au budget est ce qu'il reste à y inscrire (add_commitment, add_income_source). " +
    "Le rapprochement : le motif de libellé de la ligne d'abord, le montant ensuite. Une série que le motif d'un engagement désigne (celui de son « dernier prélèvement » dans get_budget) est portée par cet engagement quel que soit son montant (matched_by: « motif »), et un engagement peut en porter plusieurs — un contrat prélevé en deux fois sous un seul libellé : line_series dit combien, line_total leur total au mois, gap ce total moins le montant inscrit. " +
    "Les séries qu'aucun motif ne désigne se rapprochent au montant du mois (matched_by: « montant ») : à 15 % près dans la même catégorie (ou quand l'une des deux n'en a pas), au même montant d'une catégorie à l'autre. " +
    "budget_gaps liste les lignes dont le montant inscrit s'écarte du total de leurs séries : la ligne existe, c'est son montant qui est à revoir — propose de l'ajuster (update_commitment), sans le faire de toi-même : un montant peut être arrondi exprès, ou porter une régularisation annuelle que les mensualités ne disent pas. " +
    "« in_budget: null » dit qu'aucune ligne n'y correspond, pas que la dépense est absente du budget : elle peut y figurer sous un autre montant, sans motif de libellé — relis get_budget avant de proposer une ligne qui ferait doublon. " +
    "C'est la reconnaissance qui sert à la prévision des soldes : une opération par mois pendant au moins trois des quatre derniers mois entiers, d'un montant stable. Ce qui revient tous les trimestres ou tous les ans n'y figure pas, ni un foyer qui a moins de trois mois d'historique.",
  input: z.object({}),
  async run({ userId }) {
    const [{ from, current, series }, b, categories] = await Promise.all([recurringNow(userAccountsSql(userId), inFrench), budget(userId), q<{ id: string; name: string }>("SELECT id, name FROM categories")]);
    const categoryName = new Map(categories.map((c) => [c.id, c.name]));
    const lines: BudgetLine[] = [
      ...b.commitments.filter(isCounted).map((c) => ({
        id: c.id,
        label: c.label,
        kind: "depense" as const,
        monthly: c.monthly_equiv,
        category: c.category_id ? (categoryName.get(c.category_id) ?? null) : null,
        ...(hasMotif(c) ? { motif: { label: c.label, label_regex: c.label_regex, match_pattern: c.match_pattern } } : {}),
      })),
      ...b.income.filter((i) => i.monthly != null).map((i) => ({ id: i.id, label: i.label, kind: "revenu" as const, monthly: Number(i.monthly), category: null })),
    ];
    const matched = matchBudget(series, lines);
    const perLine = lineLoads(series, matched);
    const idKey = (kind: "depense" | "revenu") => (kind === "revenu" ? "income_source_id" : "commitment_id");
    const row = (s: RecurringSeries) => {
      const m = matched.get(s.key);
      const line = m?.line;
      const all = m ? perLine.find((c) => c.line === m.line) : undefined;
      return {
        name: s.name,
        monthly: r2(Math.abs(s.amount)),
        day_of_month: s.day,
        months_seen: s.months,
        last_month: s.lastMonth,
        category: s.category,
        payment: s.nature ?? null,
        in_budget:
          line && m
            ? {
                [idKey(s.kind)]: line.id,
                label: line.label,
                monthly: r2(line.monthly),
                matched_by: m.by,
                // Une ligne qui porte plusieurs séries, ou que son motif a désignée : ce que ses séries font ensemble.
                ...(all && (all.series.length > 1 || m.by === "motif") ? { line_series: all.series.length, line_total: all.total, gap: all.gap } : {}),
              }
            : null,
      };
    };
    const expenses = series.filter((s) => s.kind === "depense").map(row);
    const income = series.filter((s) => s.kind === "revenu").map(row);
    const sum = (rows: { monthly: number }[]) => r2(rows.reduce((t, x) => t + x.monthly, 0));
    const gaps = perLine.filter(offBudget).map((c) => ({ [idKey(c.line.kind)]: c.line.id, label: c.line.label, monthly: r2(c.line.monthly), series: c.series.length, series_total: c.total, gap: c.gap, matched_by: c.by }));
    return {
      history_read: { from, to: current },
      expenses,
      income,
      ...(gaps.length ? { budget_gaps: gaps } : {}),
      totals: {
        expenses_monthly: sum(expenses),
        income_monthly: sum(income),
        expenses_not_in_budget: expenses.filter((x) => !x.in_budget).length,
        income_not_in_budget: income.filter((x) => !x.in_budget).length,
        budget_lines: lines.length,
      },
      ...(series.length ? {} : { note: "Aucune série reconnue : il faut au moins trois mois d'historique, avec une opération par mois. Les opérations elles-mêmes se lisent par search_transactions." }),
    };
  },
});

/** Statut d'un engagement dans un texte de confirmation : l'identifiant reste la valeur, on ne traduit qu'à l'affichage. */
const STATUS_LABELS: Record<string, string> = { actif: tk("actif##statut"), a_verifier: tk("a_verifier"), a_completer: tk("a_completer"), resilie: tk("resilie"), non_compte: tk("non_compte") };
const statusLabel = (s: string) => tr(STATUS_LABELS[s] ?? s);
/** Nature d'un engagement dans un texte de confirmation, sous le nom que l'écran Budget lui donne. */
const typeLabel = (s: string) => tr(typeLabelOf(s));
/** Une catégorie dans un texte de confirmation : son nom dans la langue du membre, et son code. */
const categoryText = async (id: string | null) => {
  if (!id) return "—";
  const c = await one<{ name: string }>("SELECT name FROM categories WHERE id = ?", [id]);
  return c ? `${td(c.name)} (${id})` : id;
};

const updateCommitment = writeTool({
  name: "update_commitment",
  description:
    "Met à jour un engagement récurrent du budget (id = champ id de get_budget) : statut (actif, a_verifier, a_completer, resilie, non_compte), montant mensuel ou annuel, date de fin, date de renouvellement, préavis en jours, motif de libellé bancaire (minuscules sans chiffres), notes — et ce qui dit ce qu'il est : intitulé, nature (type), groupe d'affichage, catégorie, fournisseur, date de début. " +
    "Une ligne rangée sous la mauvaise nature se corrige ici, par type : des achats ponctuels notés comme un abonnement deviennent un budget courant (« budget »). Ne pas la retirer pour la recréer : elle garde ainsi son motif, sa forme, ses notes et ses prélèvements. " +
    "Seuls les champs donnés changent. Renommer un engagement relié à ses prélèvements renomme ceux qui portaient son ancien nom.",
  input: z.object({
    commitment_id: z.number().int(),
    label: z.string().trim().min(2).max(160).optional().describe("Nouvel intitulé de la ligne"),
    type: z
      .enum(COMMITMENT_TYPE_IDS)
      .optional()
      .describe("Nature : credit, assurance, abonnement (un contrat ou un abonnement, qui a une échéance), taxe, garde, budget (un budget courant : des achats qui reviennent sans contrat ni échéance — courses, achats ponctuels chez un même marchand)"),
    group_name: z.string().max(GROUP_NAME_MAX).nullable().optional().describe("Groupe d'affichage de l'écran Budget : reprendre tel quel le group_name d'une autre ligne de get_budget pour la ranger avec elle, ou en donner un nouveau ; null : sans groupe"),
    category_id: z.string().max(16).nullable().optional().describe("Code de la catégorie (list_categories) que prennent les prélèvements nommés d'après l'engagement ; null : aucune"),
    provider: z.string().max(120).nullable().optional().describe("Fournisseur ; null : aucun"),
    start_date: day.nullable().optional().describe("Date de début ; null : inconnue"),
    status: z.enum(["actif", "a_verifier", "a_completer", "resilie", "non_compte"]).optional(),
    monthly: z.number().nullable().optional(),
    annual: z.number().nullable().optional(),
    end_date: day.nullable().optional(),
    renewal_date: day.nullable().optional(),
    notice_days: z.number().int().min(0).max(3650).nullable().optional(),
    match_pattern: z.string().max(120).nullable().optional(),
    notes: z.string().max(4000).nullable().optional(),
  }),
  async describe({ userId }, i) {
    const c = await visibleCommitment(userId, i.commitment_id).catch(() => null);
    if (!c) throw new ToolError("Engagement introuvable");
    const d: string[] = [];
    // Ce qui dit ce qu'est l'engagement : montré tel qu'il sera écrit (`identityPatch`), avant → après.
    const id = identityPatch(i);
    if (id.categoryId && !(await one("SELECT id FROM categories WHERE id = ?", [id.categoryId]))) throw new ToolError(`Catégorie inconnue : ${id.categoryId}`);
    if (id.label !== undefined) d.push(change(tr("Intitulé"), c.label, id.label));
    if (id.type !== undefined) d.push(change(tr("Type"), typeLabel(c.type), typeLabel(id.type)));
    if (id.groupName !== undefined) d.push(change(tr("Groupe"), c.group_name ? td(c.group_name) : "—", id.groupName ? td(id.groupName) : "—"));
    if (id.categoryId !== undefined) d.push(change(tr("Catégorie"), await categoryText(c.category_id), await categoryText(id.categoryId)));
    if (id.provider !== undefined) d.push(change(tr("Fournisseur"), c.provider ?? "—", id.provider ?? "—"));
    if (id.startDate !== undefined) d.push(change(tr("Date de début"), c.start_date ?? "—", id.startDate ?? "—"));
    if (id.label !== undefined && id.label !== c.label && c.label_regex) d.push(tr("Les prélèvements nommés d'après lui prennent ce nouveau nom"));
    if (i.status !== undefined) d.push(change(tr("Statut"), statusLabel(c.status), statusLabel(i.status)));
    if (i.monthly !== undefined) d.push(change(tr("Mensuel"), c.monthly != null ? money(Number(c.monthly)) : "—", i.monthly != null ? money(i.monthly) : "—"));
    if (i.annual !== undefined) d.push(change(tr("Annuel"), c.annual != null ? money(Number(c.annual)) : "—", i.annual != null ? money(i.annual) : "—"));
    if (i.end_date !== undefined) d.push(change(tr("Fin"), c.end_date ?? "—", i.end_date ?? "—"));
    if (i.renewal_date !== undefined) d.push(change(tr("Renouvellement"), c.renewal_date ?? "—", i.renewal_date ?? "—"));
    if (i.notice_days !== undefined) d.push(tr("Préavis : {avant} → {apres} jours", { avant: c.notice_days ?? "—", apres: i.notice_days ?? "—" }));
    if (i.match_pattern !== undefined) d.push(change(tr("Motif de libellé"), c.match_pattern ?? "—", i.match_pattern ?? "—"));
    if (i.notes !== undefined) d.push(tr("Notes réécrites"));
    if (!d.length) throw new ToolError("Aucune modification demandée");
    return { label: tr("Modifier l'engagement « {nom} »", { nom: c.label }), details: d };
  },
  async run({ userId }, i) {
    await saveCommitment(userId, i.commitment_id, {
      ...identityPatch(i),
      status: i.status,
      monthly: i.monthly,
      annual: i.annual,
      endDate: i.end_date,
      renewalDate: i.renewal_date,
      noticeDays: i.notice_days,
      matchPattern: i.match_pattern,
      notes: i.notes,
    });
    return "Fait : engagement mis à jour.";
  },
});

const deleteCommitmentTool = writeTool({
  name: "delete_commitment",
  description:
    "Retire définitivement un engagement du budget (id = champ id de get_budget) : un doublon, une ligne créée par erreur, un engagement qui n'a jamais existé. " +
    "Pour un contrat qui s'arrête, préférer update_commitment avec le statut « resilie » : la ligne reste avec son historique et ne compte plus. " +
    "Les opérations ne sont pas touchées : celles que l'engagement avait nommées gardent ce nom et leur catégorie, sauf celles qu'un autre engagement reconnaît à leur forme (le doublon qu'on garde), qui prennent le sien.",
  input: z.object({ commitment_id: z.number().int() }),
  async describe({ userId }, i) {
    const c = await visibleCommitment(userId, i.commitment_id).catch(() => null);
    if (!c) throw new ToolError("Engagement introuvable");
    const amount = c.monthly != null ? tr("{montant}/mois", { montant: money(Number(c.monthly)) }) : c.annual != null ? tr("{montant}/an", { montant: money(Number(c.annual)) }) : null;
    return {
      label: tr("Retirer l'engagement « {nom} » du budget", { nom: c.label }),
      details: [[statusLabel(c.status), amount].filter(Boolean).join(" · "), tr("Ses opérations gardent leur nom et leur catégorie"), tr("Suppression définitive")],
    };
  },
  async run({ userId }, i) {
    const c = await deleteCommitment(userId, i.commitment_id);
    return `Fait : engagement n° ${c.id} (« ${c.label} ») retiré du budget. Ses opérations ne sont pas touchées.`;
  },
});

/** Le refus d'une liaison, dit à l'IA : en français, et sans nommer l'engagement que le membre ne voit pas. */
function linkRefused(r: LinkRefusal): ToolError {
  if (r.why === "operation") return new ToolError("Opération introuvable");
  if (r.why === "engagement") return new ToolError("Engagement introuvable");
  if (r.why === "nature") return new ToolError("Seul un prélèvement se relie à un engagement. Un achat par carte ou un virement se retrouve par le motif de libellé de l'engagement (update_commitment, match_pattern).");
  if (r.why === "deja") return new ToolError("Ce prélèvement est déjà relié à cet engagement : rien à faire.");
  if (r.why === "forme") return new ToolError("La forme de ce prélèvement ne se lit pas : il ne peut pas être relié.");
  const other = r.other == null ? "un autre engagement du foyer" : `l'engagement « ${r.other} »`;
  return new ToolError(`Rien n'est relié : ce prélèvement revient à ${other}, de même forme et d'un montant plus proche. Si c'est une erreur, corriger d'abord le montant de l'un des deux (update_commitment), puis relier de nouveau ; si les deux sont le même contrat, l'un est un doublon.`);
}

const linkDebitTool = writeTool({
  name: "link_debit",
  description:
    "Relie un prélèvement à un engagement du budget (transaction_id = id de search_transactions, commitment_id = id de get_budget) — le geste « Nommer ce prélèvement » de l'écran. " +
    "L'engagement apprend la forme de ce prélèvement : tous les prélèvements de même forme prennent son nom, et sa catégorie s'ils n'en ont pas, ce qui remet à jour son dernier prélèvement (last_seen de get_budget) et ce qu'il a coûté. " +
    "À utiliser quand un engagement ne retrouve plus ses prélèvements — last_seen vide ou ancien alors que le prélèvement est passé, parce que la banque ou le créancier l'écrit autrement —, en désignant le prélèvement le plus récent. " +
    "Seulement pour un prélèvement (nature « prelevement ») et un engagement qui existe (add_commitment sinon) ; la forme qu'il portait est remplacée, et ce qu'elle avait nommé garde son nom. Une fois relié, l'engagement retrouve ses opérations par ce nom, plus par son motif de libellé. " +
    "Si un autre engagement de même forme a un montant plus proche, rien n'est écrit : l'outil le dit.",
  input: z.object({ transaction_id: z.string().min(1).max(160), commitment_id: z.number().int() }),
  async describe({ userId }, i) {
    const plan = await linkPlan(userId, i.transaction_id, i.commitment_id);
    if (!plan.ok) throw linkRefused(plan);
    const { tx, commitment: c, named } = plan;
    const details = [field(tr("Prélèvement"), `${longDate(tx.date)} · ${tx.merchant || displayLabel(tx.label)} · ${money(Number(tx.amount))}`)];
    if (plan.before === plan.regex) details.push(field(tr("Forme reconnue (inchangée)"), plan.regex));
    else if (plan.before) details.push(change(tr("Forme reconnue"), plan.before, plan.regex), tr("Ce que l'ancienne forme avait nommé garde son nom"));
    else details.push(field(tr("Forme reconnue"), plan.regex));
    if (plan.from === "voisin")
      details.push(plan.neighbour ? tr("La même forme que l'engagement « {nom} » : entre les deux, le montant le plus proche décide", { nom: plan.neighbour }) : tr("La même forme qu'un autre engagement du foyer : entre les deux, le montant le plus proche décide"));
    if (!named.count) details.push(tr("Aucun prélèvement de tes comptes ne change de nom"));
    else if (named.count === 1) details.push(tr("1 prélèvement prend son nom ({total})", { total: money(named.total) }));
    else details.push(tr("{n} prélèvements prennent son nom, du {debut} au {fin} ({total})", { n: named.count, debut: longDate(named.first!), fin: longDate(named.last!), total: money(named.total) }));
    if (tx.merchant && tx.merchant !== c.label) details.push(tr("Le nom « {nom} » est remplacé", { nom: tx.merchant }));
    if (c.category_id) details.push(tr("Ceux qui n'ont pas de catégorie prennent celle de l'engagement"));
    if (!plan.before && c.match_pattern) details.push(tr("L'engagement retrouvera ses opérations par ce nom, plus par son motif de libellé"));
    return { label: tr("Relier le prélèvement du {date} à l'engagement « {nom} »", { date: longDate(tx.date), nom: c.label }), details };
  },
  async run({ userId }, i) {
    const r = await linkDebit(userId, i.transaction_id, i.commitment_id);
    if (!r.ok) throw linkRefused(r);
    const form = r.before === r.regex ? "sa forme ne change pas" : `forme apprise : ${r.regex}`;
    return `Fait : prélèvement du ${String(r.tx.date).slice(0, 10)} relié à l'engagement n° ${r.commitment.id} (« ${r.commitment.label} ») ; ${r.written} opération(s) nommée(s) ; ${form}. get_budget donne son dernier prélèvement.`;
  },
});

const perimetre = z.enum(["foyer", "moi"]).optional();

const getTaxes = readTool({
  name: "get_taxes",
  progress: tk("Lecture des impôts…"),
  description:
    "Impôts du foyer : impôt sur le revenu par déclaration (revenu imposable, RFR, impôt net, prélèvements sociaux, TMI, taux moyen, parts, crédits), taxes foncières par année et par bien, et documents fiscaux du coffre (avis, fiches d'analyse). " +
    "Une taxe foncière est celle du bien entier, telle que l'avis la porte (`total`) ; `mine` est ce qui en est à la charge de l'utilisateur, et `charge` dit pourquoi (rate : la part, de 0 à 1 ; basis : entier, part = sa quote-part d'un bien détenu à plusieurs, nue = nu-propriétaire, c'est l'usufruitier qui la doit, usufruit, societe = une société détient le bien (SCI, fonds), c'est elle qui la paie, choix-tout / choix-part / choix-rien = ce que la fiche du bien dit de qui la paie) : ne jamais lui attribuer le total d'une taxe qu'il ne paie pas en entier. Dire autrement qui la paie : update_property (tax_payer). " +
    "Une déclaration est commune (`declaration` = « commune » : imposition commune du foyer) ou personnelle (`declaration` = prénom du membre : imposition séparée, avant la vie commune ou dans un couple ni marié ni pacsé) ; une année peut en compter plusieurs. `years` donne le total de chaque année de revenus, toutes déclarations lues confondues. " +
    "`perimetre` : « foyer » (défaut) = la déclaration commune, celles de l'utilisateur et celles des membres qui partagent leurs revenus ; « moi » = la commune et les siennes. `not_shared` nomme les membres dont les déclarations personnelles ne sont pas lues, faute de partage : le dire plutôt que de présenter un total du foyer comme complet. Changer le déclarant d'une déclaration : update_tax_return.",
  input: z.object({ perimetre: perimetre.describe("foyer (défaut) ou moi") }),
  async run({ userId }, i) {
    const d = await taxes(userId, i.perimetre ?? "foyer");
    return {
      scope: d.scope,
      not_shared: d.withheld,
      years: taxYears(d.returns).map(({ returns, ...y }) => ({ ...y, declarations: returns.map((r) => r.owner?.name ?? "commune") })),
      returns: d.returns.map(({ owner, editable: _e, owner_user_id: _o, ...r }) => ({ ...r, declaration: owner?.name ?? "commune" })),
      propertyTaxes: d.propertyTaxes,
      documents: d.documents,
    };
  },
});

const updateTaxReturn = writeTool({
  name: "update_tax_return",
  description:
    "Dit d'une déclaration d'impôt qu'elle est personnelle à l'utilisateur (« personnelle » : imposition séparée — elle ne compte plus comme celle du foyer, et les autres membres ne la voient que s'il partage ses revenus) ou qu'elle est celle du foyer (« commune »). " +
    "`income_year` : année de revenus (get_taxes). Ne vaut que pour la déclaration commune de l'année ou pour la sienne ; refusé si la déclaration porte le salaire d'un autre membre.",
  input: z.object({ income_year: z.number().int().min(1990).max(2100), declaration: z.enum(["personnelle", "commune"]) }),
  async describe({ userId }, i) {
    const d = await taxes(userId, "moi");
    const from = i.declaration === "personnelle" ? JOINT : userId;
    const r = d.returns.find((x) => x.income_year === i.income_year && x.owner_user_id === from);
    if (!r) throw new ToolError(i.declaration === "personnelle" ? `Pas de déclaration commune pour les revenus ${i.income_year} (voir get_taxes)` : `L'utilisateur n'a pas de déclaration personnelle pour les revenus ${i.income_year} (voir get_taxes)`);
    return {
      label: tr("Modifier la déclaration des revenus {annee}", { annee: i.income_year }),
      details: [
        change(tr("Déclaration"), i.declaration === "personnelle" ? tr("Commune##declaration") : tr("Personnelle##declaration"), i.declaration === "personnelle" ? tr("Personnelle##declaration") : tr("Commune##declaration")),
        i.declaration === "personnelle" ? tr("Elle ne compte plus comme celle du foyer : les autres membres ne la voient que si tu partages tes revenus.") : tr("Elle redevient celle du foyer : tous les membres la voient."),
      ],
    };
  },
  async run({ userId }, i) {
    await setReturnOwner(userId, i.income_year, i.declaration === "personnelle");
    return "Fait : déclaration mise à jour.";
  },
});

const getRetirement = readTool({
  name: "get_retirement",
  progress: tk("Lecture de la retraite…"),
  description:
    "Retraite de l'utilisateur connecté (privée) : faits officiels (trimestres validés et requis, points…), simulations par âge de départ (pension brute et nette mensuelle, décote/surcote), carrière enregistrée, documents. " +
    "Chaque simulation est soit une estimation officielle, relevée sur un document de sa caisse de retraite (`scenario` : null), soit la ligne d'un scénario — une hypothèse que l'utilisateur se donne —, dont `scenario` donne le nom : les lignes d'un même nom forment un scénario, une par âge de départ, et `notes` dit son hypothèse. " +
    "Une ligne qui porte `estimate` a été estimée par Pécule (estimate_retirement) : ce champ garde les hypothèses du calcul (naissance, salaire brut annuel, évolutions en pour cent par an, âge d'arrêt d'activité, enfants et trimestres pour enfants, trimestres et pension brute par mois d'autres régimes, taux de prélèvements du net, année des barèmes), et la ligne sa retraite de base (`base_pension`), sa complémentaire (`complementary`), son brut — la pension d'autres régimes comprise —, son net et sa décote ou sa surcote (`adjustment`) — ce n'est jamais un chiffre de sa caisse.",
  input: z.object({}),
  run: ({ userId }) => retirement(userId),
});

const getProjections = readTool({
  name: "get_projections",
  progress: tk("Lecture des projections…"),
  description: "Projections du patrimoine (hors résidence principale) : valeur par poche selon 3 scénarios (prudent, central, favorable) et leurs hypothèses, avec les totaux.",
  input: z.object({}),
  run: ({ userId }) => projectionsFor(userId),
});

const getPayslips = readTool({
  name: "get_payslips",
  progress: tk("Lecture des fiches de paie…"),
  description:
    "Revenus salariaux lus dans les bulletins de paie : par mois (brut, net imposable, impôt prélevé à la source, net payé, primes, employeur) et totaux par année. " +
    "`perimetre` : « moi » (défaut) = les bulletins de l'utilisateur connecté, privés ; « foyer » = les siens et ceux des membres qui partagent leurs revenus avec le foyer (`member` nomme le membre de chaque bulletin, `years[].members` donne la part de chacun). " +
    "`not_shared` nomme les membres dont les revenus ne sont pas lus, faute de partage : le dire plutôt que de présenter un total du foyer comme complet. Le partage se règle par chaque membre, à l'écran seulement (Réglages → Membres, /reglages/membres#partage).",
  input: z.object({ months: z.number().int().min(1).max(240).optional().describe("Nombre de mois détaillés, défaut 24"), perimetre: perimetre.describe("moi (défaut) ou foyer") }),
  async run({ userId }, { months, perimetre: scope }) {
    const h = await payslipHistory(userId, scope ?? "moi");
    const name = new Map(h.members.map((m) => [m.id, m.name]));
    // Les derniers mois, tous membres confondus : un mois du foyer compte un bulletin par membre.
    const periods = new Set([...new Set(h.payslips.map((p) => p.period))].slice(0, months ?? 24));
    return {
      scope: h.scope,
      members: h.members.map((m) => m.name),
      not_shared: h.withheld,
      years: h.years.map((y) => ({ ...y, members: y.members.map(({ user_id, ...m }) => ({ member: name.get(user_id), ...m })) })),
      payslips: h.payslips.filter((p) => periods.has(p.period)).map(({ user_id, ...p }) => ({ member: name.get(user_id), ...p })),
    };
  },
});

/* ---------- Écriture des projections ---------- */

const SCENARIOS = ["prudent", "central", "favorable"] as const;
/** Scénario et portée d'une poche dans un texte de confirmation : les identifiants restent les valeurs, on ne traduit qu'à l'affichage. */
const SCENARIO_LABELS: Record<string, string> = { prudent: tk("prudent"), central: tk("central"), favorable: tk("favorable") };
const scenarioLabel = (sc: string) => tr(SCENARIO_LABELS[sc] ?? sc);
const scopeLabel = (shared: boolean | undefined) => (shared ? tr("commune##poche") : tr("privée##poche"));
const pocketInput = {
  poche: z.string().min(1).max(60).describe("Nom de la poche (ex. « Crypto », « Résidence principale (part 50 %) »)"),
  horizon_year: z.number().int().min(2025).max(2100),
  shared: z.boolean().optional().describe("true = poche commune, visible de tout le foyer (ex. la résidence principale) ; défaut : privée à l'utilisateur"),
};

const setProjection = writeTool({
  name: "set_projection",
  description:
    "Crée ou met à jour une poche des projections de patrimoine : valeur attendue à l'horizon par scénario (prudent, central, favorable) et hypothèses. " +
    "Hypothèse = segments séparés par « · » ou « — », en commençant par « Net au JJ/MM/AAAA : montant » suivi du signe de la devise du foyer (« Net au 01/09/2026 : 100 000 € ») ; les segments identiques d'un scénario à l'autre sont affichés une seule fois. " +
    "Un scénario non fourni n'est pas modifié ; une hypothèse non fournie est gardée.",
  input: z.object({
    ...pocketInput,
    prudent: z.number().optional(),
    central: z.number().optional(),
    favorable: z.number().optional(),
    hypothesis_prudent: z.string().max(2000).optional(),
    hypothesis_central: z.string().max(2000).optional(),
    hypothesis_favorable: z.string().max(2000).optional(),
    as_of: day.optional().describe("Date du point de départ, défaut aujourd'hui"),
  }),
  async describe({ userId }, i) {
    const given = SCENARIOS.filter((sc) => i[sc] !== undefined);
    if (!given.length) throw new ToolError("Indique la valeur d'au moins un scénario (prudent, central, favorable)");
    const orphan = SCENARIOS.find((sc) => i[`hypothesis_${sc}`] !== undefined && i[sc] === undefined);
    if (orphan) throw new ToolError(`Hypothèse fournie sans valeur pour le scénario ${orphan} : donne aussi sa valeur`);
    const before = new Map((await projectionPocket(i.shared ? null : userId, i.horizon_year, i.poche)).map((r) => [r.scenario, r.value]));
    return {
      label: before.size
        ? tr("Mettre à jour la poche « {poche} » des projections {annee} ({portee})", { poche: i.poche, annee: i.horizon_year, portee: scopeLabel(i.shared) })
        : tr("Créer la poche « {poche} » des projections {annee} ({portee})", { poche: i.poche, annee: i.horizon_year, portee: scopeLabel(i.shared) }),
      details: given.map((sc) => {
        const line = before.get(sc) != null ? change(scenarioLabel(sc), money(Number(before.get(sc))), money(i[sc]!)) : field(scenarioLabel(sc), money(i[sc]!));
        return i[`hypothesis_${sc}`] ? `${line} ${tr("(hypothèses mises à jour)")}` : line;
      }),
    };
  },
  async run({ userId }, i) {
    const rows = SCENARIOS.filter((sc) => i[sc] !== undefined).map((sc) => ({ scenario: sc, poche: i.poche, value: i[sc]!, hypothesis: i[`hypothesis_${sc}`] }));
    await saveProjections(i.shared ? null : userId, i.horizon_year, i.as_of ?? today(), rows);
    return `Fait : poche « ${i.poche} » enregistrée (${rows.length} scénario${rows.length > 1 ? "s" : ""}).`;
  },
});

const deleteProjection = writeTool({
  name: "delete_projection",
  description: "Supprime une poche des projections de patrimoine (tous ses scénarios) à un horizon donné.",
  input: z.object(pocketInput),
  async describe({ userId }, i) {
    const rows = await projectionPocket(i.shared ? null : userId, i.horizon_year, i.poche);
    if (!rows.length) throw new ToolError(`Aucune poche ${i.shared ? "commune" : "privée"} « ${i.poche} » à l'horizon ${i.horizon_year}`);
    return {
      label: tr("Supprimer la poche « {poche} » des projections {annee} ({portee})", { poche: i.poche, annee: i.horizon_year, portee: scopeLabel(i.shared) }),
      details: rows.map((r) => field(scenarioLabel(r.scenario), r.value == null ? "—" : money(Number(r.value)))),
    };
  },
  async run({ userId }, i) {
    const n = await deleteProjectionPocket(i.shared ? null : userId, i.horizon_year, i.poche);
    return `Fait : ${n} ligne${n > 1 ? "s" : ""} supprimée${n > 1 ? "s" : ""}.`;
  },
});

/* ---------- Écriture de la retraite ---------- */

const amount = z.number().nullable().optional();

/** Un âge de départ dans un texte de confirmation : « 64 ans », « 63 ans et 5 mois ». */
function ageText(age: number | null) {
  if (age == null) return "—";
  const { years, months } = ageParts(Number(age));
  return months ? tn("{a} ans et {n} mois", "{a} ans et {n} mois", months, { a: years }) : tr("{age} ans", { age: years });
}
/** La pension d'une ligne dans un texte de confirmation : la nette si elle est donnée, la brute sinon. */
const pensionText = (net: number | null | undefined, gross: number | null | undefined) =>
  net != null ? tr("{montant} net par mois", { montant: money(Number(net)) }) : gross != null ? tr("{montant} brut par mois", { montant: money(Number(gross)) }) : "—";
/** Les lignes d'un scénario dans un texte de confirmation : son âge de départ, sa pension par mois. */
const scenarioDetails = (rows: { age: number | null; gross_monthly: number | null; net_monthly: number | null }[]) => rows.map((r) => field(ageText(r.age), pensionText(r.net_monthly, r.gross_monthly)));
/** Au-delà, une confirmation compte les lignes au lieu de les écrire une à une (un relevé en porte une dizaine). */
const LINES_SHOWN = 12;

type FactAsked = { key: string; label?: string; value: string | number | null; unit?: string | null };

/**
 * Ce qu'une demande change aux faits clés de la retraite du membre (voir `planFacts`) : un fait du genre d'un fait déjà
 * là — « Trimestres enregistrés », quel que soit le jour que porte son libellé — se range sous sa clé, pour que deux
 * faits ne se disputent pas l'en-tête de l'écran. Sans unité donnée, aucune : « 64 ans » la porte déjà.
 */
async function retirementFactPlan(userId: number, asked: FactAsked[] | undefined, on: string) {
  if (!asked?.length) return null;
  const existing = await entityFacts(userId, "retirement", String(userId));
  const wanted = asked.map((f) => ({ key: sameFactKey(existing, f), label: f.label, value: f.value == null ? null : String(f.value), unit: f.unit ?? null, as_of: on }));
  const plan = planFacts(existing, wanted, today());
  if (plan.unknown.length) throw new ToolError(`Fait clé inconnu : ${plan.unknown.join(", ")} — pour l'ajouter, donne son libellé (label) ; les faits existants et leur fact_key sont dans get_retirement`);
  return plan;
}

type CareerAsked = { period: string; start_year?: number | null; end_year?: number | null; employer?: string | null; income?: number | null; quarters?: number | null; points?: number | null; notes?: string | null };
type CareerLine = { period: string; startYear: number | null; endYear: number | null; employer: string | null; income: number | null; quarters: number | null; points: number | null; notes: string | null };

const careerOf = (r: CareerRow): CareerLine => ({ period: r.period, startYear: r.start_year, endYear: r.end_year, employer: r.employer, income: r.income != null ? Number(r.income) : null, quarters: r.quarters, points: r.points != null ? Number(r.points) : null, notes: r.notes });

/**
 * Les périodes de carrière qu'une demande écrit, complétées par ce que le membre a déjà : un champ absent garde sa
 * valeur, null l'efface — corriger les trimestres d'une année ne lui retire ni son employeur ni son revenu.
 */
async function careerPlan(userId: number, asked: CareerAsked[] | undefined) {
  if (!asked?.length) return [];
  const rows = await q<CareerRow>("SELECT id, period, start_year, end_year, employer, income, quarters, points, notes FROM career_periods WHERE owner_user_id = ?", [userId]);
  const known = new Map(rows.map((r) => [r.period, careerOf(r)]));
  return asked.map((c) => {
    const before = known.get(c.period.trim()) ?? null;
    const keep = <T,>(given: T | null | undefined, old: T | null | undefined): T | null => (given !== undefined ? given : (old ?? null));
    const line: CareerLine = {
      period: c.period.trim(),
      startYear: keep(c.start_year, before?.startYear),
      endYear: keep(c.end_year, before?.endYear),
      employer: keep(c.employer, before?.employer),
      income: keep(c.income, before?.income),
      quarters: keep(c.quarters, before?.quarters),
      points: keep(c.points, before?.points),
      notes: keep(c.notes, before?.notes),
    };
    return { line, before };
  });
}

/** Une période de carrière dans un texte de confirmation : son employeur, son revenu, ses trimestres, ses points. */
function careerText(c: { employer: string | null; income: number | null; quarters: number | null; points: number | null }) {
  const parts = [
    c.employer,
    c.income != null ? tr("{montant} par an", { montant: money(Number(c.income)) }) : null,
    c.quarters != null ? tn("{n} trimestre", "{n} trimestres", c.quarters) : null,
    c.points != null ? field(tr("Points"), Number(c.points).toLocaleString(locale(), { maximumFractionDigits: 2 })) : null,
  ].filter((x): x is string => !!x);
  return parts.join(" · ") || "—";
}

const saveRetirementTool = writeTool({
  name: "save_retirement",
  description:
    "Enregistre la retraite de l'utilisateur (privée) : simulations par âge de départ à une date donnée, carrière année par année, faits clés. " +
    "Deux genres de simulation, à ne jamais confondre. L'estimation officielle : un chiffre relevé tel quel sur un document ou sur le simulateur de sa caisse de retraite — sans `scenario`. " +
    "Le scénario : une hypothèse que l'utilisateur se donne (partir plus tôt, passer à temps partiel, cesser de travailler à tel âge…) — donne `scenario`, un nom court, le même sur chacune de ses lignes (une ligne par âge de départ : elles forment sa courbe à l'écran, à côté de celle des estimations officielles), et l'hypothèse chiffrée dans `notes`. " +
    "Un montant que tu estimes ou calcules toi-même est toujours un scénario, jamais une estimation officielle : dis à l'utilisateur que c'est une approximation, sur quelles hypothèses elle repose, et que seul le simulateur de sa caisse de retraite donne un chiffre qui fait foi. " +
    "Pour un salarié du privé en France, ne calcule pas toi-même la pension d'un scénario : estimate_retirement la calcule d'après sa carrière et les barèmes, et save_retirement_estimate l'enregistre. " +
    "Rejouable : même date et même libellé de simulation, ou même période de carrière = mise à jour. Pour ajouter un âge à un scénario qui existe, reprends son nom tel que le rend get_retirement. " +
    "Carrière : une période déjà là (même `period`) est corrigée champ par champ — un champ absent garde sa valeur, null l'efface ; pour en retirer une, delete_career_period. " +
    "Faits clés : la clé d'un fait déjà là (`fact_key`, dans get_retirement) le corrige — sans `label`, il garde le sien —, `value` null le retire, un fait nouveau exige son libellé. " +
    "L'écran lit les faits dont le libellé commence par « Trimestres enregistrés », « Trimestres requis », « Âge légal », « Âge du taux plein », ou contient « départ au plus tôt » : un âge s'y écrit « 64 ans » ou « 62 ans et 9 mois », une date de départ AAAA-MM-JJ.",
  input: z.object({
    simulated_on: day.describe("Date du relevé ou de la simulation"),
    facts: z
      .array(
        z.object({
          key: z.string().min(1).max(60),
          label: z.string().min(1).max(160).optional().describe("Libellé affiché ; obligatoire pour un fait nouveau"),
          value: z.union([z.string().max(500), z.number()]).nullable().describe("null retire le fait"),
          unit: z.string().max(24).nullable().optional(),
        }),
      )
      .max(60)
      .optional(),
    simulations: z
      .array(
        z.object({
          label: z.string().min(1).max(160).describe("Libellé de la ligne (« Départ à 64 ans »)"),
          age: amount.describe("Âge de départ en années (63,42 = 63 ans et 5 mois)"),
          quarters: z.number().int().nullable().optional(),
          base_pension: amount.describe("Pension de base brute mensuelle"),
          complementary: amount.describe("Complémentaire brute mensuelle"),
          gross_monthly: amount,
          net_monthly: amount.describe("Net mensuel avant impôt"),
          adjustment: z.string().max(120).nullable().optional().describe("Décote, surcote, taux plein…"),
          scenario: z.string().min(1).max(120).nullable().optional().describe("Nom court du scénario (« Temps partiel dès 58 ans ») pour une hypothèse personnelle ; absent ou null = estimation officielle"),
          source: z.enum(["info-retraite", "scenario"]).optional().describe("Inutile si `scenario` est donné. scenario sans nom de scénario : le début du libellé en tient lieu"),
          notes: z.string().max(2000).nullable().optional().describe("Pour un scénario : son hypothèse, en clair (salaire retenu, âge d'arrêt, ce qui est supposé)"),
        }),
      )
      .max(50)
      .optional(),
    career: z
      .array(
        z.object({
          period: z.string().min(1).max(60).describe("Année ou période (ex. « 2019 »)"),
          start_year: z.number().int().nullable().optional(),
          end_year: z.number().int().nullable().optional(),
          employer: z.string().max(160).nullable().optional(),
          income: amount.describe("Revenu annuel soumis à cotisations"),
          quarters: z.number().int().nullable().optional(),
          points: amount,
          notes: z.string().max(2000).nullable().optional(),
        }),
      )
      .max(80)
      .optional(),
  }),
  async describe({ userId }, i) {
    const sims = i.simulations ?? [];
    // Le nom que l'écriture retiendra (`saveRetirement`) : celui qui est donné, à défaut le début du libellé.
    const nameOf = (s: (typeof sims)[number]) => scenarioName(s.scenario) || (s.source === "scenario" ? labelStem(s.label) : "");
    const official = sims.filter((s) => !nameOf(s));
    const scenarios = new Map<string, typeof sims>();
    for (const s of sims) {
      const name = nameOf(s);
      if (name) scenarios.set(name, [...(scenarios.get(name) ?? []), s]);
    }
    // Ce qui est écrit se lit avant « Confirmer » : chaque ligne avec sa pension, chaque scénario sous son nom —
    // celui que l'écran montrera — avec son hypothèse.
    const lines = (rows: typeof sims) => (sims.length <= LINES_SHOWN ? rows.map((s) => field(s.label, pensionText(s.net_monthly, s.gross_monthly))) : []);
    const n = [
      ...[...scenarios].flatMap(([name, rows]) => {
        const note = scenarioNote(rows);
        return [field(tr("Scénario « {nom} »", { nom: name }), tn("{n} âge de départ", "{n} âges de départ", rows.length)), ...(note ? [field(tr("Hypothèse"), note)] : []), ...lines(rows)];
      }),
      official.length ? tn("{n} estimation officielle", "{n} estimations officielles", official.length) : null,
      ...lines(official),
      ...(await careerDetails(userId, i.career)),
      ...(await factDetails(userId, i.facts, i.simulated_on)),
    ].filter((x): x is string => !!x);
    if (!n.length) throw new ToolError("Rien à enregistrer : fournis des simulations, des périodes de carrière ou des faits clés");
    return { label: tr("Enregistrer ta retraite au {date}", { date: longDate(i.simulated_on) }), details: n };
  },
  async run({ userId }, i) {
    // Les faits d'abord : une clé inconnue arrête tout avant que rien ne soit écrit.
    const facts = await retirementFactPlan(userId, i.facts, i.simulated_on);
    const career = await careerPlan(userId, i.career);
    const r = await saveRetirement(userId, {
      simulatedOn: i.simulated_on,
      simulations: (i.simulations ?? []).map((s) => ({ label: s.label, age: s.age, quarters: s.quarters, basePension: s.base_pension, complementary: s.complementary, grossMonthly: s.gross_monthly, netMonthly: s.net_monthly, adjustment: s.adjustment, source: s.source, scenario: s.scenario, notes: s.notes })),
      career: career.map((c) => c.line),
    });
    if (facts) await applyFactPlan(userId, "retirement", String(userId), facts);
    return `Fait : ${r.simulations} simulation(s), ${r.career} période(s) de carrière, ${facts?.set.length ?? 0} fait(s) clé(s) enregistrés${facts?.remove.length ? `, ${facts.remove.length} fait(s) clé(s) retiré(s)` : ""}.`;
  },
});

/** Les périodes de carrière d'une confirmation : chacune avec ce qu'elle portera, et ce qu'elle portait si elle change. */
async function careerDetails(userId: number, asked: CareerAsked[] | undefined): Promise<string[]> {
  const plan = await careerPlan(userId, asked);
  if (!plan.length) return [];
  const count = tn("{n} période de carrière", "{n} périodes de carrière", plan.length);
  if (plan.length > LINES_SHOWN) return [count];
  return [count, ...plan.map(({ line, before }) => (before && careerText(before) !== careerText(line) ? change(line.period, careerText(before), careerText(line)) : field(line.period, careerText(line))))];
}

/** Les faits clés d'une confirmation : la valeur écrite, celle d'avant si elle change, et ceux qui sont retirés. */
async function factDetails(userId: number, asked: FactAsked[] | undefined, on: string): Promise<string[]> {
  const plan = await retirementFactPlan(userId, asked, on);
  if (!plan) return [];
  return [
    ...plan.set.map((f) => (f.before != null && f.before !== factText(f.value, f.unit) ? change(f.label, f.before, factText(f.value, f.unit)) : field(f.label, factText(f.value, f.unit)))),
    ...plan.remove.map((f) => tr("Fait clé retiré : {nom}", { nom: f.label })),
  ];
}

const deleteCareerPeriodTool = writeTool({
  name: "delete_career_period",
  description: "Retire une période de la carrière de l'utilisateur (une année, ou une période de plusieurs années), désignée par son nom tel que le rend get_retirement (`career[].period`). Pour la corriger, c'est save_retirement, avec le même nom de période.",
  input: z.object({ period: z.string().min(1).max(60).describe("Nom de la période (« 2019 », « 2003-2007 »)") }),
  async describe({ userId }, i) {
    const row = await careerPeriodOfMember(userId, i.period);
    return { label: tr("Retirer la période {periode} de ta carrière", { periode: row.period }), details: [careerText(careerOf(row))] };
  },
  async run({ userId }, i) {
    const row = await careerPeriodOfMember(userId, i.period);
    await deleteCareerPeriod(userId, row.id);
    return `Fait : période ${row.period} retirée de la carrière.`;
  },
});

const scenarioInput = z.string().min(1).max(160).describe("Nom du scénario, tel que le rend get_retirement (`scenario`)");

const updateRetirementScenario = writeTool({
  name: "update_retirement_scenario",
  description:
    "Renomme un scénario de retraite de l'utilisateur — toutes ses lignes suivent — ou récrit son hypothèse (`notes`, écrite sur chacune de ses lignes). " +
    "Pour changer un montant ou ajouter un âge de départ, c'est save_retirement, avec le même nom de scénario. Ne touche jamais une estimation officielle.",
  input: z.object({
    scenario: scenarioInput,
    new_name: z.string().min(1).max(120).optional().describe("Nouveau nom, court"),
    notes: z.string().max(2000).nullable().optional().describe("Hypothèse du scénario, en clair ; null l'efface"),
  }),
  async describe({ userId }, i) {
    const rows = await scenarioOfMember(userId, i.scenario);
    const name = scenarioName(i.scenario);
    const to = i.new_name !== undefined ? scenarioName(i.new_name) : name;
    const before = scenarioNote(rows);
    const details = [to !== name ? change(tr("Nom"), name, to) : null, i.notes !== undefined && (i.notes?.trim() || null) !== before ? field(tr("Hypothèse"), i.notes?.trim() || "—") : null].filter((x): x is string => !!x);
    if (!details.length) throw new ToolError("Rien à changer : donne un autre nom (new_name) ou une autre hypothèse (notes)");
    return { label: tr("Modifier le scénario de retraite « {nom} »", { nom: name }), details: [...details, tn("{n} âge de départ", "{n} âges de départ", rows.length)] };
  },
  async run({ userId }, i) {
    const n = await updateScenario(userId, i.scenario, { to: i.new_name, notes: i.notes });
    return `Fait : scénario « ${scenarioName(i.new_name ?? i.scenario)} » mis à jour (${n} ligne${n > 1 ? "s" : ""}).`;
  },
});

const deleteRetirementScenario = writeTool({
  name: "delete_retirement_scenario",
  description: "Retire un scénario de retraite de l'utilisateur, avec toutes ses lignes. Les estimations officielles et les autres scénarios ne sont pas touchés.",
  input: z.object({ scenario: scenarioInput }),
  async describe({ userId }, i) {
    const rows = await scenarioOfMember(userId, i.scenario);
    return { label: tr("Retirer le scénario de retraite « {nom} »", { nom: scenarioName(i.scenario) }), details: scenarioDetails(rows) };
  },
  async run({ userId }, i) {
    const n = await deleteScenario(userId, i.scenario);
    return `Fait : scénario retiré (${n} ligne${n > 1 ? "s" : ""}).`;
  },
});

/* ---------- Un scénario que Pécule estime ---------- */

const estimateInput = {
  birth: month.optional().describe("Mois de naissance, AAAA-MM : il fixe l'âge légal et la durée requise. Sans lui : celui de sa dernière estimation, à défaut celui que disent les faits de sa situation (âge légal et date de départ au plus tôt)"),
  salary: z.number().min(0).max(1e7).optional().describe("Salaire brut annuel à venir, dans la monnaie d'aujourd'hui. Sans lui : celui de la dernière année de sa carrière"),
  growth: z.number().min(-5).max(10).optional().describe("Évolution du salaire par an, au-delà des prix, en pour cent. Défaut 1 ; 0 pour une estimation prudente"),
  ceiling_growth: z.number().min(-5).max(10).optional().describe("Évolution du plafond de la Sécurité sociale par an, au-delà des prix, en pour cent. Défaut 1"),
  stop_age: z.number().min(40).max(75).optional().describe("Âge où il cesse de travailler, avant de prendre sa retraite (plus de salaire, plus de trimestres ni de points ensuite). Sans lui : il travaille jusqu'au départ"),
  points: z.number().min(0).max(1e6).optional().describe("Points Agirc-Arrco acquis à ce jour, s'ils ne sont ni dans les faits de sa situation ni dans sa carrière. Sans eux : ceux de sa situation, complétés des années de carrière qui suivent leur relevé"),
  children: z.number().int().min(0).max(20).optional().describe("Nombre d'enfants nés ou élevés. À partir de trois : 10 % de plus sur la retraite de base, et sur la complémentaire dans la limite d'un plafond. Défaut 0 : demande-le plutôt que de le supposer"),
  child_quarters: z
    .number()
    .int()
    .min(0)
    .max(160)
    .optional()
    .describe("Trimestres que ses enfants lui valent (jusqu'à 8 par enfant, répartis entre les parents), seulement s'ils ne sont pas déjà dans ses trimestres enregistrés — un relevé de carrière ne les compte d'ordinaire pas avant la retraite. Ils retirent aussi une année (un enfant) ou deux (plusieurs) aux meilleures années du salaire annuel moyen. Défaut 0"),
  levy: z.enum(LEVIES).optional().describe("Taux de CSG de son foyer une fois à la retraite, pour le net : « normal » (défaut), « median », « reduit » ou « exonere ». Il dépend du revenu fiscal de référence du foyer et de son nombre de parts : `levy_thresholds`, dans le résultat, donne les seuils"),
  other_pensions: z.number().min(0).max(100_000).optional().describe("Pension brute par mois d'autres régimes, que Pécule ne calcule pas (fonction publique, indépendants, régimes spéciaux), telle que leur relevé ou leur simulateur l'annonce : ajoutée au total, la même à tout âge. Défaut 0"),
  other_quarters: z.number().int().min(0).max(250).optional().describe("Parmi ses trimestres enregistrés, ceux qui viennent de ces autres régimes : ils comptent toujours pour le taux, mais sont retirés de la durée de sa retraite de base. Défaut 0"),
};
type EstimateAsked = { birth?: string; salary?: number; growth?: number; ceiling_growth?: number; stop_age?: number; points?: number; children?: number; child_quarters?: number; levy?: (typeof LEVIES)[number]; other_pensions?: number; other_quarters?: number };
const hypothesesOf = (i: EstimateAsked): EstimateInput => ({
  birth: i.birth,
  salary: i.salary,
  growth: i.growth,
  ceilingGrowth: i.ceiling_growth,
  stopAge: i.stop_age,
  points: i.points,
  children: i.children,
  childQuarters: i.child_quarters,
  otherQuarters: i.other_quarters,
  otherPensions: i.other_pensions,
  levy: i.levy,
});

const ESTIMATE_SCOPE =
  "Estimation de Pécule, jamais un chiffre de la caisse : régime général et Agirc-Arrco d'un salarié du privé, pension par mois dans la monnaie d'aujourd'hui — brute, et nette des prélèvements sociaux (CSG, CRDS, contribution d'autonomie, assurance maladie de la complémentaire) au taux de `levy`, avant l'impôt sur le revenu. " +
  "Les enfants ne comptent que s'ils sont donnés (`children`, `child_quarters`). La pension d'un autre régime (fonction publique, indépendants, régimes spéciaux) n'est pas calculée : elle s'ajoute telle qu'on la donne (`other_pensions`). " +
  "Non comptés : un départ avant l'âge légal (carrière longue, handicap), le minimum contributif, la surcote des parents, les trimestres à venir sans salaire (chômage, maladie), les taux de cotisation propres à une entreprise. " +
  "Seul le simulateur de sa caisse de retraite donne un chiffre qui fait foi.";

const estimateRetirement = readTool({
  name: "estimate_retirement",
  progress: tk("Estimation de la retraite…"),
  description:
    "Estime la pension de retraite de l'utilisateur connecté, par âge de départ — de son âge légal à 70 ans —, d'après sa carrière et les faits de sa situation enregistrés dans Pécule et les barèmes en vigueur : " +
    "retraite de base du régime général (salaire annuel moyen des 25 meilleures années, taux, décote ou surcote, durée d'assurance) et complémentaire Agirc-Arrco (points acquis et à venir, valeur du point). " +
    "France, salarié du privé seulement. Rien n'est enregistré : save_retirement_estimate enregistre le résultat comme un scénario. " +
    "Chaque ligne donne le brut et le net. Trois réglages affinent le calcul, tous facultatifs, à demander à l'utilisateur plutôt qu'à supposer : ses enfants (`children`, `child_quarters`), la pension d'un autre régime, que Pécule ne calcule pas (`other_pensions`, `other_quarters`), et le taux de prélèvements de son foyer (`levy`). " +
    "Sers-t'en pour tout scénario — travailler jusqu'au bout, cesser de travailler à tel âge (`stop_age`), un autre salaire — plutôt que de calculer toi-même, et présente toujours le résultat comme une estimation de Pécule avec ses hypothèses (`hypotheses`) et ses limites (`scope`), jamais comme un chiffre officiel. " +
    "Une hypothèse que tu ne donnes pas prend sa valeur par défaut, elle n'est pas reprise d'un calcul d'avant : pour refaire le calcul d'un scénario déjà estimé, redonne toutes ses hypothèses (get_retirement les rend dans `estimate`). " +
    "Passé l'âge du taux plein automatique, la retraite de base d'une carrière incomplète monte encore sans que l'utilisateur travaille : c'est la règle, pas une erreur — sa durée d'assurance est majorée de 2,5 % par trimestre écoulé depuis cet âge, dans la limite de la durée requise. " +
    "Si la carrière enregistrée est vide ou incomplète, le résultat est sous-estimé : dis-le, et propose de déposer un relevé de carrière au coffre ou de saisir la carrière sur l'écran Retraite.",
  input: z.object(estimateInput),
  async run({ userId }, i) {
    const r = await estimatedPension(userId, hypothesesOf(i));
    return {
      scope: ESTIMATE_SCOPE,
      hypotheses: {
        birth: r.estimate.birth,
        salary: r.estimate.salary,
        growth_pct: r.estimate.growth,
        ceiling_growth_pct: r.estimate.ceilingGrowth,
        stop_age: r.estimate.stopAge,
        children: r.estimate.children,
        child_quarters: r.estimate.childQuarters,
        other_pensions_monthly: r.estimate.otherPensions,
        other_quarters: r.estimate.otherQuarters,
        levy: r.estimate.levy,
        quarters_today: r.quarters,
        points_today: r2(r.points),
        career_counted_through: r.through,
        scales_year: r.estimate.scales,
      },
      // Le revenu fiscal de référence du foyer, deux ans plus tôt, au-delà duquel chaque taux s'applique : pour une
      // part, et ce qu'y ajoute chaque demi-part. En dessous du premier, rien n'est prélevé (« exonere »).
      levy_thresholds: Object.fromEntries(Object.entries(PENSION_SCALES.levyFrom).map(([levy, v]) => [levy, { one_part: v.one, each_half_part: v.half }])),
      lines: r.lines.map((l) => ({
        age: l.age,
        quarters: l.quarters,
        required_quarters: l.required,
        average_salary: l.average,
        rate_pct: r2(l.rate * 100),
        base_monthly: l.base,
        complementary_monthly: l.complementary,
        other_monthly: l.other,
        gross_monthly: l.gross,
        net_monthly: l.net,
        points: l.points,
        adjustment: adjustmentText(l.adjustment),
      })),
    };
  },
});

/** Un mois de naissance dans un texte de confirmation : « mars 1985 ». */
const birthMonth = (text: string) => {
  const b = birthOf(text);
  return b ? new Date(Date.UTC(b.year, b.month - 1, 15)).toLocaleDateString(locale(), { month: "long", year: "numeric", timeZone: "UTC" }) : text;
};

const saveRetirementEstimate = writeTool({
  name: "save_retirement_estimate",
  description:
    "Enregistre un scénario de retraite que Pécule estime (voir estimate_retirement, mêmes hypothèses) sous un nom court : une ligne par âge de départ, avec sa retraite de base, sa complémentaire, son brut, son net, sa décote ou sa surcote, et les hypothèses du calcul — l'écran le montre comme une « estimation de Pécule » et sait le recalculer. " +
    "Reprendre le nom d'un scénario que Pécule a déjà estimé le recalcule : ses lignes sont remplacées, avec les hypothèses que tu donnes ici — celles que tu ne redonnes pas reprennent leur valeur par défaut. Le nom d'un scénario saisi à la main est refusé : donne-en un autre. Ne touche jamais une estimation officielle.",
  input: z.object({ scenario: z.string().min(1).max(120).describe("Nom court du scénario (« Carrière complète », « Arrêt à 58 ans »)"), ...estimateInput }),
  async describe({ userId }, i) {
    const p = await estimatedScenarioPlan(userId, i.scenario, hypothesesOf(i));
    const e = p.estimate;
    return {
      label: tr("Enregistrer le scénario de retraite « {nom} », estimé par Pécule", { nom: p.scenario }),
      details: [
        field(tr("Naissance"), birthMonth(e.birth)),
        field(tr("Salaire brut annuel"), money(e.salary)),
        field(tr("Évolution du salaire par an, au-delà des prix"), pctText(e.growth)),
        field(tr("Évolution du plafond de la Sécurité sociale par an, au-delà des prix"), pctText(e.ceilingGrowth)),
        e.stopAge != null ? field(tr("Arrêt d'activité"), ageText(e.stopAge)) : null,
        e.points != null ? field(tr("Points de retraite complémentaire à ce jour"), e.points.toLocaleString(locale(), { maximumFractionDigits: 2 })) : null,
        e.children ? field(tr("Enfants nés ou élevés"), String(e.children)) : null,
        e.childQuarters ? field(tr("Trimestres pour enfants"), String(e.childQuarters)) : null,
        e.otherPensions ? field(tr("Pension d'autres régimes"), pensionText(null, e.otherPensions)) : null,
        e.otherQuarters ? field(tr("Trimestres d'autres régimes"), String(e.otherQuarters)) : null,
        field(tr("Prélèvements sociaux"), tr(LEVY_LABELS[e.levy])),
        ...p.lines.map((l) => field(ageText(l.age), `${pensionText(l.net, null)} · ${pensionText(null, l.gross)}`)),
        p.replaced.length ? tn("Remplace {n} ligne de ce scénario", "Remplace {n} lignes de ce scénario", p.replaced.length) : null,
        tr("Estimation de Pécule d'après ta carrière et les barèmes de {annee} : ce n'est pas un chiffre de ta caisse de retraite.", { annee: e.scales }),
      ].filter((x): x is string => !!x),
    };
  },
  async run({ userId }, i) {
    const r = await saveEstimatedScenario(userId, i.scenario, hypothesesOf(i));
    return `Fait : scénario « ${r.scenario} » estimé par Pécule et enregistré (${r.lines.length} âge${r.lines.length > 1 ? "s" : ""} de départ, de ${r.lines[0].age} à ${r.lines.at(-1)!.age} ans). À présenter comme une estimation, pas comme un chiffre officiel.`;
  },
});

/* ---------- Saisie à la main : une année d'impôt, un bulletin de paie ---------- */

const euros = z.number().min(0).max(1e10).nullable().optional();
const pctText = (v: number) => `${v.toLocaleString(locale(), { maximumFractionDigits: 2 })} %`;

const saveTaxReturnTool = writeTool({
  name: "save_tax_return",
  description:
    "Enregistre les chiffres d'une déclaration d'impôt sur le revenu que l'utilisateur dicte ou recopie de son avis, sans document : année de revenus, revenu imposable, revenu fiscal de référence, impôt net, prélèvements sociaux, nombre de parts, tranche marginale. " +
    "Crée la déclaration de l'année ou corrige celle qui existe : un chiffre non fourni garde sa valeur, null l'efface. Le total (impôt net + prélèvements sociaux) et le taux moyen sont recalculés. " +
    "`declaration` : « commune » (défaut : celle du foyer) ou « personnelle » (celle de l'utilisateur seul, imposition séparée). S'il a l'avis, il peut aussi le déposer au coffre.",
  input: z.object({
    income_year: z.number().int().min(1990).max(2100).describe("Année des revenus (l'avis arrive l'année suivante)"),
    declaration: z.enum(["commune", "personnelle"]).optional(),
    taxable_income: euros.describe("Revenu net imposable"),
    rfr: euros.describe("Revenu fiscal de référence"),
    net_tax: euros.describe("Impôt sur le revenu net"),
    social_levies: euros.describe("Prélèvements sociaux"),
    parts: z.number().min(0.5).max(20).nullable().optional(),
    tmi: z.number().min(0).max(100).nullable().optional().describe("Tranche marginale d'imposition, en %"),
  }),
  async describe({ userId }, i) {
    const personal = i.declaration === "personnelle";
    const d = await taxes(userId, "moi");
    const r = d.returns.find((x) => x.income_year === i.income_year && x.owner_user_id === (personal ? userId : JOINT));
    const lines: [string, number | null | undefined, number | null | undefined, boolean][] = [
      [tr("Revenu imposable"), r?.taxable_income, i.taxable_income, true],
      [tr("Revenu fiscal de référence"), r?.rfr, i.rfr, true],
      [tr("Impôt net"), r?.net_tax, i.net_tax, true],
      [tr("Prélèvements sociaux"), r?.social_levies, i.social_levies, true],
      [tr("Parts##fiscales"), r?.parts, i.parts, false],
      [tr("Tranche marginale"), r?.tmi, i.tmi, false],
    ];
    const show = (v: number | null | undefined, euro: boolean) => (v == null ? "—" : euro ? money(Number(v)) : String(Number(v)));
    const details = lines.filter(([, , after]) => after !== undefined).map(([label, before, after, euro]) => (r ? change(label, show(before, euro), show(after, euro)) : field(label, show(after, euro))));
    if (!details.length) throw new ToolError("Aucun chiffre fourni : donne au moins le revenu imposable ou l'impôt net");
    if (!r && i.net_tax == null && i.taxable_income == null) throw new ToolError("Pour une nouvelle année, donne au moins le revenu imposable ou l'impôt net");
    const totals = returnTotals({
      net_tax: i.net_tax !== undefined ? i.net_tax : (r?.net_tax ?? null),
      social_levies: i.social_levies !== undefined ? i.social_levies : (r?.social_levies ?? null),
      taxable_income: i.taxable_income !== undefined ? i.taxable_income : (r?.taxable_income ?? null),
    });
    if (totals.total != null) details.push(field(tr("Total"), money(totals.total)));
    if (totals.avg_rate != null) details.push(field(tr("Taux moyen"), pctText(totals.avg_rate)));
    if (d.several) details.push(field(tr("Déclaration"), personal ? tr("Personnelle##declaration") : tr("Commune##declaration")));
    return { label: r ? tr("Modifier la déclaration des revenus {annee}", { annee: i.income_year }) : tr("Ajouter les revenus {annee} aux impôts", { annee: i.income_year }), details };
  },
  async run({ userId }, i) {
    await saveTaxReturn(userId, { incomeYear: i.income_year, personal: i.declaration === "personnelle", taxableIncome: i.taxable_income, rfr: i.rfr, netTax: i.net_tax, socialLevies: i.social_levies, parts: i.parts, tmi: i.tmi });
    return "Fait : déclaration enregistrée (total et taux moyen recalculés).";
  },
});

const savePayslipTool = writeTool({
  name: "save_payslip",
  description:
    "Enregistre un bulletin de paie de l'utilisateur (privé) qu'il dicte ou recopie, sans document : mois, employeur, brut, net imposable, impôt prélevé à la source, net payé, primes. " +
    "Même mois et même employeur = le bulletin est corrigé (tous ses montants sont réécrits : redonne ceux qui ne changent pas, lus par get_payslips). Un seul montant suffit. S'il a ses bulletins, il peut aussi les déposer au coffre.",
  input: z.object({
    period: z.string().regex(/^\d{4}-\d{2}$/, "mois AAAA-MM attendu").describe("Mois du bulletin, AAAA-MM"),
    employer: z.string().trim().min(1).max(120),
    gross: euros.describe("Salaire brut"),
    net_taxable: euros.describe("Net imposable"),
    income_tax: euros.describe("Impôt prélevé à la source"),
    net_paid: euros.describe("Net payé"),
    bonus: euros.describe("Primes comprises dans le brut"),
  }),
  async describe(_ctx, i) {
    const amounts: [string, number | null | undefined][] = [
      [tr("Brut"), i.gross],
      [tr("Net imposable"), i.net_taxable],
      [tr("Impôt prélevé"), i.income_tax],
      [tr("Net payé"), i.net_paid],
      [tr("Primes"), i.bonus],
    ];
    const details = amounts.filter(([, v]) => v != null).map(([label, v]) => field(label, money(v!)));
    if ([i.gross, i.net_taxable, i.net_paid].every((v) => v == null)) throw new ToolError("Donne au moins un montant : le brut, le net imposable ou le net payé");
    const rate = withholdingRate(i.income_tax, i.net_taxable);
    if (rate != null) details.push(field(tr("Prélèvement à la source"), pctText(rate)));
    return { label: tr("Enregistrer le bulletin de {mois} · {employeur}", { mois: new Date(`${i.period}-15T12:00:00Z`).toLocaleDateString(locale(), { month: "long", year: "numeric", timeZone: "UTC" }), employeur: i.employer }), details };
  },
  async run({ userId }, i) {
    const r = await savePayslip(userId, { period: i.period, employer: i.employer, gross: i.gross, netTaxable: i.net_taxable, incomeTax: i.income_tax, netPaid: i.net_paid, bonus: i.bonus });
    return `Fait : bulletin de ${r.period} enregistré (employeur : ${r.employer}).`;
  },
});

export const situationTools = [getPayslips, getProperty, getBudget, getRecurring, getTaxes, updateTaxReturn, saveTaxReturnTool, savePayslipTool, getRetirement, getProjections, updateCommitment, deleteCommitmentTool, linkDebitTool, setProjection, deleteProjection, saveRetirementTool, updateRetirementScenario, deleteRetirementScenario, deleteCareerPeriodTool, estimateRetirement, saveRetirementEstimate];
