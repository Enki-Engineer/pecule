import { useState } from "react";
import { api } from "../api.ts";
import type { Retirement } from "../api-situation.ts";
import { Field, Sheet, SheetActions, sheetSubmit } from "./ui.tsx";
import { Hint, amount, filled, str } from "./WealthAdd.tsx";
import { Disclosure } from "./SettingsSection.tsx";
import { useSave } from "./SituationAdd.tsx";
import { adjustmentLabel, ageText } from "./RetirementScenarios.tsx";
import { money, moneySymbol } from "../format.ts";
import { scenarioName, scenarioOf } from "../../lib/retirement.ts";
import {
  DEFAULT_GROWTH,
  LAST_AGE,
  PENSION_SCALES,
  birthFromFacts,
  birthOf,
  birthText,
  careerByYear,
  estimateLines,
  generationOf,
  lastSalary,
  pensionCase,
  scenarioEstimate,
  type Estimate,
} from "../../lib/pension.ts";
import { locale, t, tn } from "../../lib/i18n.ts";

/*
 * Un scénario de retraite que Pécule estime : le membre donne ses hypothèses — sa naissance, son salaire à venir,
 * l'âge où il cesse de travailler —, et la page calcule sous ses yeux la pension de chaque âge de départ, d'après sa
 * carrière et sa situation enregistrées (`src/lib/pension.ts`). Le serveur refait ce calcul à l'enregistrement : la
 * feuille n'envoie que les hypothèses, jamais un montant. France, salarié du privé — l'écran ne la propose que là.
 */

const MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));
const monthName = (m: string) => new Date(`2026-${m}-15T12:00:00`).toLocaleDateString(locale(), { month: "long" });
const between = (v: number | null, min: number, max: number): v is number => filled(v) && v >= min && v <= max;
const optionalBetween = (v: number | null, min: number, max: number) => v == null || between(v, min, max);
const whole = (v: number) => Math.round(v).toLocaleString(locale());

/**
 * `name` : le scénario estimé que l'on recalcule — la feuille reprend ses hypothèses et garde son nom ; sans lui, un
 * scénario neuf, à nommer.
 */
export function EstimateSheet({ d, name, onClose, onBack }: { d: Retirement; name?: string | null; onClose: () => void; /** La feuille vient du choix « Ajouter à ta retraite » : la flèche de son titre y ramène. */ onBack?: () => void }) {
  const { busy, run } = useSave(["retirement"], onClose);
  // Ce dont la feuille part ne bouge pas pendant qu'on la remplit.
  const [first] = useState(() => {
    const prior = name ? scenarioEstimate(d.simulations.filter((s) => scenarioOf(s) === name)) : null;
    return {
      prior,
      birth: birthOf(prior?.birth) ?? birthOf(scenarioEstimate(d.simulations)?.birth) ?? birthFromFacts(d.facts),
      salary: prior?.salary ?? lastSalary({ years: careerByYear(d.career) }),
    };
  });
  const [scenario, setScenario] = useState(name ?? "");
  const [month, setMonth] = useState(first.birth ? String(first.birth.month).padStart(2, "0") : "01");
  const [year, setYear] = useState(first.birth ? String(first.birth.year) : "");
  const [salary, setSalary] = useState(str(first.salary != null ? Math.round(first.salary) : null));
  const [growth, setGrowth] = useState(str(first.prior?.growth ?? DEFAULT_GROWTH));
  const [stop, setStop] = useState(str(first.prior?.stopAge));
  const [ceiling, setCeiling] = useState(str(first.prior?.ceilingGrowth ?? DEFAULT_GROWTH));
  const [points, setPoints] = useState(str(first.prior?.points));

  const v = { year: amount(year), salary: amount(salary), growth: amount(growth), stop: amount(stop), ceiling: amount(ceiling), points: amount(points) };
  const named = scenarioName(scenario);
  // Le nom d'un scénario saisi à la main n'est pas repris : Pécule ne remplace que ce qu'il a lui-même estimé.
  const same = named ? d.simulations.filter((s) => scenarioOf(s) === named) : [];
  const taken = !name && same.length > 0 && !same.some((s) => s.estimate);
  const replaces = !name && same.some((s) => s.estimate);
  const birth = between(v.year, 1900, new Date().getFullYear()) && Number.isInteger(v.year) ? { year: v.year, month: Number(month) } : null;
  const known = birth ? generationOf(birth) : null;
  const fair = between(v.growth, -5, 10) && between(v.ceiling, -5, 10) && optionalBetween(v.stop, 40, 75) && optionalBetween(v.points, 0, 1e6);
  const estimate: Estimate | null =
    birth && known && between(v.salary, 0, 1e7) && fair ? { birth: birthText(birth), salary: v.salary, growth: v.growth as number, ceilingGrowth: v.ceiling as number, stopAge: v.stop, points: v.points, scales: PENSION_SCALES.year } : null;
  const start = birth && known && optionalBetween(v.points, 0, 1e6) ? pensionCase(d, birth, { points: v.points }) : null;
  const lines = estimate ? estimateLines(d, estimate) : [];
  const valid = !!named && !taken && lines.length > 0;

  const save = () => {
    if (!valid || !estimate) return;
    const json = { scenario: named, birth: estimate.birth, salary: estimate.salary, growth: estimate.growth, ceilingGrowth: estimate.ceilingGrowth, stopAge: estimate.stopAge, points: estimate.points };
    void run(() => api("/retirement/scenarios/estimate", { method: "PUT", json }), name ? t("Scénario recalculé") : t("Scénario enregistré"));
  };

  // Pourquoi il n'y a rien à montrer, tant qu'il manque de quoi calculer.
  const missing = !birth
    ? t("Indique ton mois et ton année de naissance : ils fixent ton âge légal de départ.")
    : !known
      ? t("Pécule n'estime pas la pension d'une personne née avant {annee}.", { annee: Number(PENSION_SCALES.generations[0].from.slice(0, 4)) })
      : !filled(v.salary)
        ? t("Indique ton salaire brut annuel : ta carrière n'en porte aucun.")
        : !estimate
          ? t("Une de ces hypothèses ne se lit pas : vérifie les nombres saisis.")
          : !lines.length
            ? t("Rien à estimer : le dernier âge de départ que Pécule calcule, {age} ans, est déjà passé.", { age: LAST_AGE })
            : null;

  return (
    <Sheet open onClose={onClose} back={onBack} title={name ? t("Recalculer le scénario") : t("Estimer un scénario")}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        data-estimate-form
      >
        {name ? (
          <p className="px-1 text-[15px] font-semibold [overflow-wrap:anywhere]">{name}</p>
        ) : (
          <Field label={t("Nom du scénario")} value={scenario} onChange={setScenario} text placeholder={t("Carrière complète")} />
        )}
        {taken && <p className="px-1 text-xs leading-relaxed text-neg" data-estimate-taken>{t("Tu as déjà un scénario « {nom} », saisi à la main : donne un autre nom à celui que Pécule estime.", { nom: named })}</p>}
        {replaces && <Hint>{t("Pécule a déjà estimé un scénario de ce nom : ses lignes seront remplacées par ce calcul.")}</Hint>}
        <div className="grid grid-cols-2 gap-2">
          <label className="card block px-4 py-3">
            <span className="block text-xs text-muted">{t("Mois de naissance")}</span>
            <select value={month} onChange={(e) => setMonth(e.target.value)} className="w-full bg-transparent text-[16px] font-medium capitalize outline-none">
              {MONTHS.map((m) => (
                <option key={m} value={m}>
                  {monthName(m)}
                </option>
              ))}
            </select>
          </label>
          <Field label={t("Année de naissance")} value={year} onChange={setYear} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label={t("Salaire brut annuel ({devise})", { devise: moneySymbol() })} value={salary} onChange={setSalary} />
          <Field label={t("Évolution par an (%)")} value={growth} onChange={setGrowth} />
        </div>
        <Field label={t("Âge où tu cesses de travailler (facultatif)")} value={stop} onChange={setStop} placeholder={t("jusqu'au départ")} />
        <Hint>
          {t("Ton salaire à venir, dans la monnaie d'aujourd'hui, et ce qu'il gagne chaque année de plus que les prix : 1 % est une carrière qui progresse, 0 un salaire qui suit seulement les prix. Si tu comptes t'arrêter avant de prendre ta retraite, indique à quel âge : après lui, plus de trimestres ni de points.")}
        </Hint>
        <Disclosure show={t("Régler d'autres hypothèses")} hide={t("Masquer les autres hypothèses")} defaultOpen={first.prior?.points != null || (first.prior != null && first.prior.ceilingGrowth !== DEFAULT_GROWTH)}>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <Field label={t("Plafond de la Sécurité sociale : évolution par an (%)")} value={ceiling} onChange={setCeiling} />
              <Field label={t("Points de retraite complémentaire à ce jour")} value={points} onChange={setPoints} placeholder={start ? whole(start.points) : undefined} />
            </div>
            <Hint>
              {t("Le plafond de la Sécurité sociale borne le salaire qui compte pour ta retraite de base ; il suit d'ordinaire les salaires, plus vite que les prix. Tes points sont ceux de ton relevé Agirc-Arrco : sans eux, Pécule prend ceux de ta situation officielle, à défaut ceux de ta carrière.")}
            </Hint>
          </div>
        </Disclosure>

        <section className="card p-4" data-estimate-preview>
          <h3 className="text-[13.5px] font-semibold">{t("Ce que Pécule estime")}</h3>
          {start && (
            <p className="mt-0.5 text-xs leading-relaxed text-muted" data-estimate-start>
              {start.years.length
                ? t("D'après ta carrière enregistrée jusqu'en {annee} : {trimestres}, {points} points de retraite complémentaire.", { annee: start.through, trimestres: tn("{n} trimestre", "{n} trimestres", start.quarters), points: whole(start.points) })
                : t("Ta carrière n'est pas enregistrée : Pécule ne compte que les années à venir, et son estimation est trop basse. Saisis d'abord ta carrière, ou dépose ton relevé de carrière au coffre.")}
            </p>
          )}
          {missing ? (
            <p className="mt-2 text-[13px] leading-relaxed text-muted" data-estimate-missing>
              {missing}
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-line border-t border-line">
              {lines.map((l) => (
                <li key={l.age} className="flex items-center gap-2 py-2" data-estimate-line>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-medium">{t("Départ à {age}", { age: ageText(l.age) })}</span>
                    <span className="block text-[12px] text-muted">{adjustmentLabel(l.adjustment)}</span>
                    <span className="block text-[12px] text-muted">{t("base {base} · complémentaire {complementaire}", { base: money(l.base, true), complementaire: money(l.complementary, true) })}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="tnum block text-[14px] font-semibold">{money(l.gross, true)}</span>
                    <span className="block text-[11.5px] text-muted">{t("brut par mois")}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <Hint>
          {t("C'est une estimation de Pécule, pas un chiffre de ta caisse : elle refait le calcul du régime général et de l'Agirc-Arrco d'un salarié du privé avec les barèmes de {annee}, en pension brute et dans la monnaie d'aujourd'hui. Elle ne compte ni un départ avant l'âge légal, ni les autres régimes, ni les majorations pour enfants, ni le passage du brut au net. Le simulateur de ta caisse de retraite fait foi.", { annee: PENSION_SCALES.year })}
        </Hint>
        <SheetActions>
          <button type="submit" disabled={!valid || busy} className={sheetSubmit}>
            {name ? t("Recalculer") : t("Enregistrer le scénario")}
          </button>
        </SheetActions>
      </form>
    </Sheet>
  );
}
