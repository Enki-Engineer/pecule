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
  LEVIES,
  LEVY_LABELS,
  PENSION_SCALES,
  birthFromFacts,
  birthOf,
  birthText,
  careerByYear,
  estimateLines,
  generationOf,
  lastSalary,
  maxChildQuarters,
  pensionCase,
  scenarioEstimate,
  type Estimate,
  type Levy,
} from "../../lib/pension.ts";
import { locale, t, tn } from "../../lib/i18n.ts";

/*
 * Un scénario de retraite que Pécule estime : le membre donne ses hypothèses — sa naissance, son salaire à venir,
 * l'âge où il cesse de travailler —, et la page calcule sous ses yeux la pension de chaque âge de départ, d'après sa
 * carrière et sa situation enregistrées (`src/lib/pension.ts`). Le serveur refait ce calcul à l'enregistrement : la
 * feuille n'envoie que les hypothèses, jamais un montant. France, salarié du privé — l'écran ne la propose que là.
 * Ce qui affine le calcul — ses enfants, un autre régime, le taux de ses prélèvements — reste replié, et vide : sans
 * lui, l'estimation est celle d'une personne sans enfant, d'un seul régime, au taux normal.
 */

const MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));
const monthName = (m: string) => new Date(`2026-${m}-15T12:00:00`).toLocaleDateString(locale(), { month: "long" });
const between = (v: number | null, min: number, max: number): v is number => filled(v) && v >= min && v <= max;
const optionalBetween = (v: number | null, min: number, max: number) => v == null || between(v, min, max);
const whole = (v: number) => Math.round(v).toLocaleString(locale());
/** Un nombre entier facultatif : vide vaut zéro. Null quand ce qui est saisi n'en est pas un, ou sort de ses bornes. */
const count = (v: number | null, max: number): number | null => (v == null ? 0 : Number.isInteger(v) && v >= 0 && v <= max ? v : null);
const rate = (v: number) => `${(v * 100).toLocaleString(locale(), { maximumFractionDigits: 1 })} %`;
/** Le revenu fiscal de référence au-delà duquel un taux s'applique, pour ce nombre de parts. */
const levyFrom = (levy: Exclude<Levy, "exonere">, parts: number) => money(PENSION_SCALES.levyFrom[levy].one + (parts - 1) * 2 * PENSION_SCALES.levyFrom[levy].half, true);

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
  const [children, setChildren] = useState(str(first.prior?.children || null));
  const [childQuarters, setChildQuarters] = useState(str(first.prior?.childQuarters || null));
  const [otherPensions, setOtherPensions] = useState(str(first.prior?.otherPensions || null));
  const [otherQuarters, setOtherQuarters] = useState(str(first.prior?.otherQuarters || null));
  const [levy, setLevy] = useState<Levy>(first.prior?.levy ?? "normal");

  const v = { year: amount(year), salary: amount(salary), growth: amount(growth), stop: amount(stop), ceiling: amount(ceiling), points: amount(points), otherPensions: amount(otherPensions) };
  // Ce qui affine : un champ vide ne compte pas.
  const more = { children: count(amount(children), 20), childQuarters: count(amount(childQuarters), 160), otherQuarters: count(amount(otherQuarters), 250), otherPensions: v.otherPensions == null ? 0 : between(v.otherPensions, 0, 100_000) ? v.otherPensions : null };
  const tooMany = more.children != null && more.childQuarters != null && more.childQuarters > maxChildQuarters(more.children);
  const refined = more.children != null && more.childQuarters != null && more.otherQuarters != null && more.otherPensions != null && !tooMany;
  const named = scenarioName(scenario);
  // Le nom d'un scénario saisi à la main n'est pas repris : Pécule ne remplace que ce qu'il a lui-même estimé.
  const same = named ? d.simulations.filter((s) => scenarioOf(s) === named) : [];
  const taken = !name && same.length > 0 && !same.some((s) => s.estimate);
  const replaces = !name && same.some((s) => s.estimate);
  const birth = between(v.year, 1900, new Date().getFullYear()) && Number.isInteger(v.year) ? { year: v.year, month: Number(month) } : null;
  const known = birth ? generationOf(birth) : null;
  const fair = between(v.growth, -5, 10) && between(v.ceiling, -5, 10) && optionalBetween(v.stop, 40, 75) && optionalBetween(v.points, 0, 1e6);
  const estimate: Estimate | null =
    birth && known && between(v.salary, 0, 1e7) && fair && refined
      ? {
          birth: birthText(birth),
          salary: v.salary,
          growth: v.growth as number,
          ceilingGrowth: v.ceiling as number,
          stopAge: v.stop,
          points: v.points,
          children: more.children as number,
          childQuarters: more.childQuarters as number,
          otherQuarters: more.otherQuarters as number,
          otherPensions: more.otherPensions as number,
          levy,
          scales: PENSION_SCALES.year,
        }
      : null;
  const start = birth && known && optionalBetween(v.points, 0, 1e6) ? pensionCase(d, birth, { points: v.points }) : null;
  const lines = estimate ? estimateLines(d, estimate) : [];
  const valid = !!named && !taken && lines.length > 0;

  const save = () => {
    if (!valid || !estimate) return;
    const { scales: _scales, ...hypotheses } = estimate;
    const json = { scenario: named, ...hypotheses };
    void run(() => api("/retirement/scenarios/estimate", { method: "PUT", json }), name ? t("Scénario recalculé") : t("Scénario enregistré"));
  };

  // Pourquoi il n'y a rien à montrer, tant qu'il manque de quoi calculer.
  const missing = !birth
    ? t("Indique ton mois et ton année de naissance : ils fixent ton âge légal de départ.")
    : !known
      ? t("Pécule n'estime pas la pension d'une personne née avant {annee}.", { annee: Number(PENSION_SCALES.generations[0].from.slice(0, 4)) })
      : !filled(v.salary)
        ? t("Indique ton salaire brut annuel : ta carrière n'en porte aucun.")
        : tooMany
          ? t("Trop de trimestres pour enfants : {n} au plus par enfant.", { n: PENSION_SCALES.children.quartersEach })
          : !estimate
            ? t("Une de ces hypothèses ne se lit pas : vérifie les nombres saisis.")
            : !lines.length
              ? t("Rien à estimer : le dernier âge de départ que Pécule calcule, {age} ans, est déjà passé.", { age: LAST_AGE })
              : null;
  // La feuille rouverte sur un scénario affiné montre d'emblée ce qui l'affine.
  const p = first.prior;
  const open = p != null && (p.points != null || p.ceilingGrowth !== DEFAULT_GROWTH || p.children > 0 || p.childQuarters > 0 || p.otherQuarters > 0 || p.otherPensions > 0 || p.levy !== "normal");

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
        <Disclosure show={t("Affiner : enfants, autres régimes, prélèvements")} hide={t("Masquer ce qui affine le calcul")} defaultOpen={open}>
          <div className="space-y-3" data-estimate-more>
            <div className="grid grid-cols-2 gap-2">
              <Field label={t("Enfants nés ou élevés")} value={children} onChange={setChildren} placeholder="0" />
              <Field label={t("Trimestres pour enfants")} value={childQuarters} onChange={setChildQuarters} placeholder="0" />
            </div>
            <Hint>
              {t("À partir de trois enfants, ta retraite de base et ta complémentaire gagnent 10 %. Un enfant vaut aussi jusqu'à {n} trimestres, que ses parents se répartissent en partie : ne compte ici que ceux que ton relevé ne porte pas déjà — il ne les compte d'ordinaire qu'au moment de la retraite.", { n: PENSION_SCALES.children.quartersEach })}
            </Hint>
            <Field label={t("Pension d'autres régimes, brute par mois ({devise})", { devise: moneySymbol() })} value={otherPensions} onChange={setOtherPensions} placeholder="0" />
            <Field label={t("Dont trimestres d'autres régimes")} value={otherQuarters} onChange={setOtherQuarters} placeholder="0" />
            <Hint>
              {t("Fonction publique, indépendants, régimes spéciaux : Pécule ne calcule pas leur pension. Indique celle que leur relevé ou leur simulateur annonce, elle s'ajoute au total ; et, parmi tes trimestres, ceux qui en viennent : ils comptent toujours pour ton taux, mais plus dans la durée de ta retraite de base.")}
            </Hint>
            <label className="card block px-4 py-3">
              <span className="block text-xs text-muted">{t("Prélèvements sociaux")}</span>
              <select value={levy} onChange={(e) => setLevy(e.target.value as Levy)} className="w-full bg-transparent text-[16px] font-medium outline-none" data-estimate-levy>
                {LEVIES.map((l) => (
                  <option key={l} value={l}>
                    {t(LEVY_LABELS[l])} — {rate(PENSION_SCALES.levies[l].all)}
                  </option>
                ))}
              </select>
            </label>
            <Hint>
              {t("Le net retire de ta pension la CSG, la CRDS et la contribution d'autonomie, et 1 % d'assurance maladie sur la complémentaire — pas l'impôt sur le revenu. Leur taux dépend du revenu fiscal de référence de ton foyer, deux ans plus tôt. Pour une part : le taux réduit au-delà de {reduit}, le médian au-delà de {median}, le normal au-delà de {normal}. Pour deux parts : {reduit2}, {median2} et {normal2}. En dessous, rien n'est prélevé.", {
                reduit: levyFrom("reduit", 1),
                median: levyFrom("median", 1),
                normal: levyFrom("normal", 1),
                reduit2: levyFrom("reduit", 2),
                median2: levyFrom("median", 2),
                normal2: levyFrom("normal", 2),
              })}
            </Hint>
            <Field label={t("Plafond de la Sécurité sociale : évolution par an (%)")} value={ceiling} onChange={setCeiling} />
            <Field label={t("Points de retraite complémentaire à ce jour")} value={points} onChange={setPoints} placeholder={start ? whole(start.points) : undefined} />
            <Hint>
              {t("Le plafond de la Sécurité sociale borne le salaire qui compte pour ta retraite de base ; il suit d'ordinaire les salaires, plus vite que les prix. Tes points sont ceux de ton relevé Agirc-Arrco : sans eux, Pécule prend ceux de ta situation officielle, complétés des années de carrière qui suivent leur relevé, à défaut ceux de ta carrière.")}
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
                    <span className="block text-[12px] text-muted [overflow-wrap:anywhere]">
                      {l.other > 0
                        ? t("base {base} · complémentaire {complementaire} · autres régimes {autres}", { base: money(l.base, true), complementaire: money(l.complementary, true), autres: money(l.other, true) })
                        : t("base {base} · complémentaire {complementaire}", { base: money(l.base, true), complementaire: money(l.complementary, true) })}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="tnum block text-[14px] font-semibold" data-estimate-net>{money(l.net, true)}</span>
                    <span className="block text-[11.5px] text-muted">{t("net par mois")}</span>
                    <span className="tnum block text-[11.5px] text-muted" data-estimate-gross>{t("{montant} brut", { montant: money(l.gross, true) })}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <Hint>
          {t("C'est une estimation de Pécule, pas un chiffre de ta caisse : elle refait le calcul du régime général et de l'Agirc-Arrco d'un salarié du privé avec les barèmes de {annee}, dans la monnaie d'aujourd'hui. Le net retire les prélèvements sociaux, pas l'impôt sur le revenu. Elle ne compte ni un départ avant l'âge légal, ni le minimum contributif, et ne calcule pas la pension d'un autre régime. Le simulateur de ta caisse de retraite fait foi.", { annee: PENSION_SCALES.year })}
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
