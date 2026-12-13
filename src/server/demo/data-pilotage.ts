/*
 * Pilotage : retraite d'Alex (simulations et carrière, privées), projections du patrimoine, faits
 * clés des biens, enveloppes mensuelles, objectifs d'épargne et échéancier (une tâche en retard,
 * tâches récurrentes, jalons).
 */
import type * as schema from "../db/schema/index.ts";
import { ASSET_IDS } from "./data-patrimoine.ts";
import { PROPERTY_IDS } from "./data-situation.ts";
import type { Balances } from "./data-simulation.ts";
import type { Scenario } from "./model.ts";
import { type Estimate, PENSION_SCALES, PLAIN_ESTIMATE, type PensionLine, adjustmentText, careerByYear, estimateLines } from "../../lib/pension.ts";
import { careerPeriod, scenarioLabel } from "../../lib/retirement.ts";
import { type DemoUser, type Insert, addDays, addMonths, dateFr, ymd } from "./rng.ts";

/**
 * La carrière d'Alex (38 ans, né en mars) et ce que son relevé en dit : seize années sans trou ni chevauchement, de
 * l'alternance à l'an dernier. Le revenu est celui d'une année, les trimestres et les points sont ceux de la période.
 * Le relevé est daté (`statementOn`) : il compte les trimestres jusqu'à la fin de l'année d'avant. Le document du
 * coffre (data-documents.ts) cite ces nombres-là, et les estimations de l'écran Retraite en partent.
 */
export function demoCareer(s: Scenario) {
  const born = s.TY - 38;
  const statementOn = addMonths(s.T, -4, 14);
  const periods: { from: number; to: number; employer: string; income: number; quarters: number; points: number; notes: string | null }[] = [
    { from: born + 22, to: born + 23, employer: "Groupe Atlantique Distribution", income: 14_800, quarters: 7, points: 110, notes: "Apprentissage (master en alternance)" },
    { from: born + 24, to: born + 27, employer: "Ouest Audit & Conseil", income: 34_500, quarters: 16, points: 540, notes: null },
    { from: born + 28, to: born + 32, employer: "Ligérienne de Services Numériques", income: 46_200, quarters: 20, points: 1_080, notes: null },
    { from: born + 33, to: s.TY - 1, employer: "Nexalia Conseil", income: 66_400, quarters: 20, points: 1_790, notes: "Cadre, temps plein" },
  ];
  // Telle que la règle la lit (`CareerRow`, src/lib/pension.ts).
  const rows = periods.map((p) => ({ period: careerPeriod(p.from, p.to), start_year: p.from, end_year: p.to, income: p.income, quarters: p.quarters, points: p.points }));
  const counted = Number(statementOn.slice(0, 4)) - 1;
  const quarters = Math.round(
    careerByYear(rows)
      .filter((y) => y.year <= counted)
      .reduce((sum, y) => sum + y.quarters, 0),
  );
  // Les points sont ceux du même jour : la règle leur ajoute, comme aux trimestres, ceux des années qui suivent le relevé.
  const points = Math.round(
    careerByYear(rows)
      .filter((y) => y.year <= counted)
      .reduce((sum, y) => sum + y.points, 0),
  );
  return { born, statementOn, periods, rows, quarters, points, salary: periods.at(-1)!.income };
}

export function buildPilotage(s: Scenario, [ua, uc]: readonly [DemoUser, DemoUser], final: Balances) {
  const career = demoCareer(s);
  const { born, statementOn: simulatedOn } = career;
  // Mêmes libellés que ceux qu'écrit la lecture d'un relevé de carrière : l'écran Retraite les retrouve par leur début.
  const situation: [key: string, label: string, value: string, unit?: string][] = [
    ["age_legal", "Âge légal de départ", "64", "ans"],
    ["depart_au_plus_tot", "Date de départ au plus tôt", ymd(born + 64, 4, 1)],
    ["age_taux_plein", "Âge du taux plein automatique", "67", "ans"],
    ["trimestres_requis", "Trimestres requis pour le taux plein", "172"],
    ["trimestres_enregistres", `Trimestres enregistrés au ${dateFr(simulatedOn)}`, String(career.quarters)],
    ["points_complementaire", "Points Agirc-Arrco", String(career.points), "points"],
  ];

  /*
   * Les pensions de la démo sont celles que la règle de Pécule calcule pour cette carrière (src/lib/pension.ts) : un
   * visiteur qui touche « Estimer un scénario » ou « Recalculer » retrouve des chiffres du même ordre. Les estimations
   * officielles supposent un salaire constant ; « Carrière complète » est une estimation de Pécule, gardée avec ses
   * hypothèses comme le serveur l'écrit ; « Arrêt à 55 ans » est posé comme un scénario saisi à la main.
   */
  const known = { career: career.rows, facts: situation.map(([fact_key, label, value, unit]) => ({ fact_key, label, value, unit: unit ?? null, as_of: null })) };
  const hypotheses = (o: Partial<Estimate> = {}): Estimate => ({ birth: `${born}-03`, salary: career.salary, growth: 0, ceilingGrowth: 0, stopAge: null, points: null, ...PLAIN_ESTIMATE, scales: PENSION_SCALES.year, ...o });
  const at = (e: Estimate, ages: readonly number[]) => estimateLines(known, e).filter((l) => ages.includes(l.age));
  // Une ligne recopiée d'un relevé ou d'un simulateur : des euros ronds, et un net.
  const copied = (label: string, l: PensionLine, notes: string) => {
    const base = Math.round(l.base);
    const complementary = Math.round(l.complementary);
    return {
      ownerUserId: ua.id,
      simulatedOn,
      label,
      age: l.age,
      quarters: l.quarters,
      basePension: base,
      complementary,
      grossMonthly: base + complementary,
      netMonthly: Math.round(l.net),
      adjustment: adjustmentText(l.adjustment),
      source: "info-retraite",
      notes,
    };
  };
  const OFFICIAL: Record<number, string> = { 64: "Départ à l'âge légal (64 ans)", 65: "Départ au taux plein (65 ans)", 67: "Départ à 67 ans (taux plein automatique)" };
  const AGES = [64, 65, 67];
  const EARLY = "Hypothèse : arrêt de toute activité à 55 ans, sans trimestre ni point acquis ensuite";
  const complete = hypotheses({ growth: 1, ceilingGrowth: 1 });
  const retirementSimulations: Insert<typeof schema.retirementSimulations>[] = [
    ...at(hypotheses(), AGES).map((l) => copied(OFFICIAL[l.age], l, "Projection à revenus constants")),
    ...estimateLines(known, complete).map((l) => ({
      ownerUserId: ua.id,
      simulatedOn,
      label: scenarioLabel("Carrière complète", `Départ à ${l.age} ans`),
      age: l.age,
      quarters: l.quarters,
      basePension: l.base,
      complementary: l.complementary,
      grossMonthly: l.gross,
      netMonthly: l.net,
      adjustment: adjustmentText(l.adjustment),
      source: "scenario",
      scenario: "Carrière complète",
      notes: null,
      estimate: JSON.stringify(complete),
    })),
    ...at(hypotheses({ stopAge: 55 }), AGES).map((l) => ({ ...copied(scenarioLabel("Arrêt à 55 ans", `Départ à ${l.age} ans`), l, EARLY), source: "scenario", scenario: "Arrêt à 55 ans" })),
  ];

  const careerPeriods: Insert<typeof schema.careerPeriods>[] = career.periods.map((p) => ({
    ownerUserId: ua.id,
    period: careerPeriod(p.from, p.to),
    startYear: p.from,
    endYear: p.to,
    employer: p.employer,
    income: p.income,
    quarters: p.quarters,
    points: p.points,
    notes: p.notes,
  }));

  const asOf = addMonths(s.T, -1, 15);
  const projections: Insert<typeof schema.projections>[] = [];
  const HYP: Record<string, string> = {
    prudent: "Immobilier +0,5 %/an, placements +3 %/an, épargne de 600 €/mois",
    central: "Immobilier +1,5 %/an, placements +5 %/an, épargne de 900 €/mois",
    favorable: "Immobilier +2,5 %/an, placements +7 %/an, épargne de 1 200 €/mois",
  };
  const VALUES: Record<string, [number, number, number][]> = {
    // horizon +5 ans, puis +10 ans : immobilier net, placements financiers, épargne disponible
    prudent: [[300_000, 75_000, 35_000], [420_000, 130_000, 40_000]],
    central: [[330_000, 95_000, 45_000], [470_000, 185_000, 55_000]],
    favorable: [[360_000, 120_000, 55_000], [520_000, 250_000, 70_000]],
  };
  for (const scenario of ["prudent", "central", "favorable"])
    [5, 10].forEach((h, i) =>
      ["Immobilier net", "Placements financiers", "Épargne disponible"].forEach((poche, j) =>
        projections.push({ ownerUserId: null, scenario, horizonYear: s.TY + h, poche, value: VALUES[scenario][i][j], hypothesis: HYP[scenario], asOf }),
      ),
    );

  const fact = (owner: number | null, entityType: string, entityId: string, list: [key: string, label: string, value: string, unit?: string][]) =>
    list.map(([factKey, label, value, unit], sortOrder) => ({ ownerUserId: owner, entityType, entityId, factKey, label, value, unit: unit ?? null, asOf: null, sortOrder }));
  const facts: Insert<typeof schema.facts>[] = [
    ...fact(null, "property", PROPERTY_IDS.rp, [
      ["adresse", "Adresse", "14 allée des Hérons, 44300 Nantes"],
      ["lots", "Lots", "Appartement 4 pièces, cave et place de parking"],
      ["construction", "Année de construction", "2009"],
      ["dpe", "Classe énergie", "C (142 kWh/m²/an)"],
      ["syndic", "Syndic", "Syndic Atlantique Gestion"],
    ]),
    ...fact(ua.id, "property", PROPERTY_IDS.studio, [
      ["adresse", "Adresse", "8 rue des Ardoisiers, 49100 Angers"],
      ["locataire", "Locataire", `Lucie Garnier, depuis le ${dateFr(s.leaseStart)}`],
      ["gestion", "Gestion", "En direct, sans agence"],
      ["dpe", "Classe énergie", "D (198 kWh/m²/an)"],
    ]),
    ...fact(ua.id, "retirement", String(ua.id), situation),
  ];

  const envelopes: Insert<typeof schema.envelopes>[] = [
    { ownerUserId: null, scope: "poste", ref: "Alimentation", monthly: 1250, alertPct: 80, sortOrder: 0 },
    { ownerUserId: null, scope: "poste", ref: "Loisirs & Vacances", monthly: 450, alertPct: 80, sortOrder: 1 },
    { ownerUserId: null, scope: "categorie", ref: "B3-04", monthly: 220, alertPct: 85, sortOrder: 2 },
    { ownerUserId: uc.id, scope: "categorie", ref: "B12-04", monthly: 120, alertPct: 80, sortOrder: 3 },
  ];

  const japan = addMonths(s.T, 17, 1);
  const goals: Insert<typeof schema.goals>[] = [
    { ownerUserId: null, name: "Voyage au Japon", emoji: "🗾", target: 7_000, targetDate: japan, currentManual: 2_350, notes: "Deux semaines en famille au printemps : vols, pass ferroviaire, hébergements" },
    { ownerUserId: null, name: "Matelas de sécurité", emoji: "🛟", target: 30_000, currentManual: Math.floor((final.livret + final.ldds) / 10) * 10, notes: "Six mois de dépenses, sur le Livret A et le LDDS" },
    { ownerUserId: null, name: "Études de Léo", emoji: "🎓", target: 30_000, targetDate: ymd(s.TY + 12, 9, 1), assetId: ASSET_IDS.av, notes: `Assurance-vie de ${uc.name} fléchée sur les études` },
  ];

  const nextFirst = addMonths(`${s.T.slice(0, 7)}-01`, 1, 1);
  const declared = s.T >= ymd(s.TY, 5, 28) ? s.TY : s.TY - 1;
  const agendaItems: Insert<typeof schema.agendaItems>[] = [
    { ownerUserId: null, kind: "tache", title: "Envoyer l'attestation d'assurance habitation au syndic", dueDate: addDays(s.T, -12), domain: "immobilier", entityType: "property", entityId: PROPERTY_IDS.rp, notes: "Demandée par Syndic Atlantique Gestion pour le dossier de l'assemblée générale" },
    { ownerUserId: ua.id, kind: "tache", title: "Régulariser les charges du studio avec la locataire", dueDate: addDays(s.T, 18), domain: "immobilier", entityType: "property", entityId: PROPERTY_IDS.studio, amount: 86.4 },
    { ownerUserId: null, kind: "tache", title: "Comparer les offres d'assurance auto avant l'échéance", dueDate: addDays(s.T, 7), domain: "budget", notes: `Échéance du contrat le ${dateFr(s.carInsuranceRenewal)}, préavis d'un mois` },
    { ownerUserId: null, kind: "tache", title: "Passer en revue les opérations à classer", dueDate: nextFirst, domain: "banque", recurrence: "mensuel" },
    { ownerUserId: ua.id, kind: "tache", title: "Réviser le loyer du studio (IRL)", dueDate: addDays(s.nextRevision, -15), domain: "immobilier", entityType: "property", entityId: PROPERTY_IDS.studio, recurrence: "annuel" },
    { ownerUserId: null, kind: "tache", title: "Déclarer les revenus de l'année", dueDate: ymd(declared, 5, 28), domain: "impots", status: "fait", doneAt: `${ymd(declared, 5, 20)} 21:14:00` },
    { ownerUserId: null, kind: "jalon", title: "Léo entre au CE1", dueDate: s.TM >= 9 ? ymd(s.TY + 1, 9, 1) : ymd(s.TY, 9, 1), domain: "autre" },
    { ownerUserId: null, kind: "jalon", title: "Départ au Japon (objectif)", dueDate: japan, domain: "budget" },
  ];

  return { retirementSimulations, careerPeriods, projections, facts, envelopes, goals, agendaItems };
}
