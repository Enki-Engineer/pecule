import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Briefcase, Building2, Calculator, Flag, Landmark, Pencil, Plus, Route, ScrollText, Trash2 } from "lucide-react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { api, useMe } from "../api.ts";
import { useProperties, type Payslip, type Projections, type Retirement, type TaxReturn, type Taxes } from "../api-situation.ts";
import { ask } from "./Ask.tsx";
import { Field, Segmented, Sheet, SheetActions, sheetSubmit } from "./ui.tsx";
import { Choice, DateField, DocumentChoice, Hint, amount, filled, remove, str } from "./WealthAdd.tsx";
import { money, moneySymbol } from "../format.ts";
import { chargeWord, shownCharge } from "../propertyTax.ts";
import { JOINT, returnTotals } from "../../lib/taxes.ts";
import { withholdingRate } from "../../lib/payslips.ts";
import { FACT_INFO, ageParts, careerYears, isScenario, maxQuarters, renamedLabel, scenarioLabel, scenarioName, scenarioNote, scenarioOf, situationOf, type SituationInput } from "../../lib/retirement.ts";
import { isDay, shownUnit } from "../../lib/facts.ts";
import { locale, t, tn } from "../../lib/i18n.ts";
import { region } from "../region.ts";
import { isFrance } from "../../lib/countries.ts";

/*
 * Situation saisie à la main : une année d'impôt, une taxe foncière, une estimation de retraite, la situation
 * officielle et la carrière d'un membre, un bulletin de paie, une poche des projections. Les mêmes feuilles ajoutent,
 * corrigent et retirent. Rien ici ne dépend d'une IA : ce sont les chiffres qu'elle lirait dans un avis, un relevé ou
 * un bulletin, saisis en quelques champs.
 */

const pctText = (v: number | null) => (v == null ? "—" : `${v.toLocaleString(locale(), { maximumFractionDigits: 2 })} %`);
/** Un nombre facultatif : vide (null) ou valable. */
const optional = (v: number | null, min = 0) => v == null || (!Number.isNaN(v) && v >= min);
const today = () => new Date().toLocaleDateString("sv-SE");

export function useSave(keys: string[], onClose: () => void) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const refresh = () => Promise.all(keys.map((k) => qc.invalidateQueries({ queryKey: [k] })));
  const run = async (work: () => Promise<unknown>, done: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await work();
      await refresh();
      toast.success(done);
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Enregistrement impossible"));
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

/** Le crayon d'une ligne de tableau : il ouvre sa feuille sans choisir la ligne. */
export function RowEdit({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-label={t("Modifier")}
      title={t("Modifier")}
      className="press inline-grid size-7 place-items-center rounded-full text-accent hover:bg-bg"
    >
      <Pencil size={14} />
    </button>
  );
}

/* ---------- Impôt sur le revenu ---------- */

/** Le membre peut-il corriger cette déclaration ? Celle du foyer, ou la sienne — jamais celle d'un autre. */
export const ownReturn = (r: TaxReturn, me: number | undefined) => r.owner_user_id === JOINT || r.owner_user_id === me;

/** Une année de revenus : ajoutée, ou corrigée (`r`). */
export function TaxReturnSheet({ r, several, onClose, onBack }: { r?: TaxReturn | null; several: boolean; onClose: () => void; /** La feuille vient du choix « Ajouter aux impôts » : la flèche de son titre y ramène. */ onBack?: () => void }) {
  const { busy, run } = useSave(["taxes"], onClose);
  const [year, setYear] = useState(r ? String(r.income_year) : String(new Date().getFullYear() - 1));
  const [personal, setPersonal] = useState(r ? r.owner_user_id !== JOINT : false);
  const [taxable, setTaxable] = useState(str(r?.taxable_income));
  const [rfr, setRfr] = useState(str(r?.rfr));
  const [net, setNet] = useState(str(r?.net_tax));
  const [levies, setLevies] = useState(str(r?.social_levies));
  const [parts, setParts] = useState(str(r?.parts));
  const [tmi, setTmi] = useState(str(r?.tmi));

  const y = Number(year);
  const v = { taxableIncome: amount(taxable), rfr: amount(rfr), netTax: amount(net), socialLevies: amount(levies), parts: amount(parts), tmi: amount(tmi) };
  const yearOk = Number.isInteger(y) && y >= 1990 && y <= new Date().getFullYear();
  const valid = yearOk && Object.values(v).every((x) => optional(x)) && (filled(v.taxableIncome) || filled(v.netTax)) && (v.parts == null || v.parts >= 0.5) && (v.tmi == null || v.tmi <= 100);
  const totals = returnTotals({ net_tax: v.netTax, social_levies: v.socialLevies, taxable_income: v.taxableIncome });

  const save = () => {
    if (!valid) return;
    // À la correction, seuls les chiffres changés partent : le total et le taux de l'avis restent si rien ne les touche.
    const before: Record<string, number | null> = r ? { taxableIncome: r.taxable_income, rfr: r.rfr, netTax: r.net_tax, socialLevies: r.social_levies, parts: r.parts, tmi: r.tmi } : {};
    const changed = Object.fromEntries(Object.entries(v).filter(([k, x]) => !r || (x ?? null) !== (before[k] == null ? null : Number(before[k]))));
    void run(() => api("/taxes/returns", { method: "POST", json: { incomeYear: y, personal, ...changed } }), r ? t("Enregistré") : t("Année ajoutée"));
  };
  const drop = async () => {
    if (!r) return;
    if (!(await ask(t("Retirer les revenus {annee} ? Les chiffres de cette déclaration sont retirés ; son avis, s'il est au coffre, y reste.", { annee: r.income_year }), { action: t("Retirer##patrimoine"), danger: true }))) return;
    void run(() => api(`/taxes/returns/${r.income_year}?personal=${r.owner_user_id === JOINT ? 0 : 1}`, { method: "DELETE" }), t("Année retirée"));
  };

  return (
    <Sheet open onClose={onClose} back={onBack} title={r ? t("Revenus {annee}", { annee: r.income_year }) : t("Ajouter une année d'impôt")}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        {!r && <Field label={t("Année des revenus")} value={year} onChange={setYear} />}
        {!r && several && (
          <Segmented
            value={personal ? "moi" : "foyer"}
            onChange={(x) => setPersonal(x === "moi")}
            options={[
              { value: "foyer", label: t("Déclaration du foyer") },
              { value: "moi", label: t("La mienne seule") },
            ]}
          />
        )}
        <div className="grid grid-cols-2 gap-2">
          <Field label={t("Revenu imposable")} value={taxable} onChange={setTaxable} />
          <Field label={t("Revenu fiscal de référence")} value={rfr} onChange={setRfr} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label={t("Impôt sur le revenu, net")} value={net} onChange={setNet} />
          <Field label={t("Prélèvements sociaux")} value={levies} onChange={setLevies} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label={t("Nombre de parts")} value={parts} onChange={setParts} />
          <Field label={t("Tranche marginale (%)")} value={tmi} onChange={setTmi} />
        </div>
        {totals.total != null && (
          <div className="card flex items-baseline justify-between gap-3 px-4 py-3 text-sm" data-tax-total>
            <span className="text-muted">{totals.avg_rate != null ? t("Total · taux moyen {taux}", { taux: pctText(totals.avg_rate) }) : t("Total")}</span>
            <span className="tnum text-[17px] font-semibold">{money(totals.total)}</span>
          </div>
        )}
        <Hint>{t("Ces chiffres figurent sur ton avis d'impôt, en {devise}. Le revenu imposable ou l'impôt suffit pour commencer ; le reste se complète plus tard.", { devise: moneySymbol() })}</Hint>
        <SheetActions>
          <button type="submit" disabled={!valid || busy} className={sheetSubmit}>
            {r ? t("Enregistrer") : t("Ajouter")}
          </button>
        </SheetActions>
        {r && (
          <button type="button" onClick={drop} className={remove}>
            <Trash2 size={15} /> {t("Retirer cette année")}
          </button>
        )}
      </form>
    </Sheet>
  );
}

/* ---------- Taxe foncière ---------- */

type PropertyTax = Taxes["propertyTaxes"][number];

/** La taxe foncière d'un bien pour une année : ajoutée, ou corrigée (`tax`). */
export function PropertyTaxSheet({ tax, onClose, onBack }: { tax?: PropertyTax | null; onClose: () => void; onBack?: () => void }) {
  const { busy, run } = useSave(["taxes", "property"], onClose);
  const properties = useProperties().data?.properties ?? [];
  const [year, setYear] = useState(String(tax?.year ?? new Date().getFullYear()));
  const [property, setProperty] = useState<string | null>(tax?.property_id ?? null);
  const [total, setTotal] = useState(str(tax?.total));
  const [teom, setTeom] = useState(str(tax?.teom));
  // Le premier bien de la liste, dès qu'elle est là ; un choix fait entre-temps l'emporte.
  const chosen = property ?? properties[0]?.id ?? "";
  const y = Number(year);
  const v = { total: amount(total), teom: amount(teom) };
  const valid = Number.isInteger(y) && y >= 1990 && y <= new Date().getFullYear() + 1 && !!chosen && filled(v.total) && v.total >= 0 && optional(v.teom) && (v.teom == null || v.teom <= v.total);
  // Le montant à saisir est celui de l'avis, pour le bien entier : là où il ne revient pas tout au membre, la feuille le rappelle.
  const charge = shownCharge(tax?.charge ?? properties.find((p) => p.id === chosen)?.figures.tax);

  const save = () => {
    if (valid) void run(() => api("/taxes/property", { method: "POST", json: { year: y, propertyId: chosen, total: v.total, teom: v.teom } }), tax ? t("Enregistré") : t("Taxe foncière ajoutée"));
  };
  const drop = async () => {
    if (!tax) return;
    if (!(await ask(t("Retirer la taxe foncière {annee} de « {bien} » ?", { annee: tax.year, bien: tax.property_name ?? tax.property_id }), { action: t("Retirer##patrimoine"), danger: true }))) return;
    void run(() => api(`/taxes/property/${tax.year}/${encodeURIComponent(tax.property_id)}`, { method: "DELETE" }), t("Taxe foncière retirée"));
  };

  return (
    <Sheet open onClose={onClose} back={onBack} title={tax ? t("Taxe foncière {annee}", { annee: tax.year }) : t("Ajouter une taxe foncière")}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        {!tax && (
          <>
            <label className="card block px-4 py-3">
              <span className="block text-xs text-muted">{t("Bien")}</span>
              <select value={chosen} onChange={(e) => setProperty(e.target.value)} className="w-full bg-transparent text-[16px] font-medium outline-none">
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <Field label={t("Année")} value={year} onChange={setYear} />
          </>
        )}
        <Field label={t("Montant de la taxe ({devise})", { devise: moneySymbol() })} value={total} onChange={setTotal} />
        {charge && <Hint>{t("Saisis le montant de l'avis, pour le bien entier. Pécule en retient ce qui est à ta charge : {part}.", { part: chargeWord(charge) })}</Hint>}
        <Field label={t("dont ordures ménagères (facultatif)")} value={teom} onChange={setTeom} />
        <SheetActions>
          <button type="submit" disabled={!valid || busy} className={sheetSubmit}>
            {tax ? t("Enregistrer") : t("Ajouter")}
          </button>
        </SheetActions>
        {tax && (
          <button type="button" onClick={drop} className={remove}>
            <Trash2 size={15} /> {t("Retirer cette taxe")}
          </button>
        )}
      </form>
    </Sheet>
  );
}

/** « Ajouter », sur Impôts, quand le foyer a un bien : une année d'impôt sur le revenu, ou une taxe foncière. */
export function TaxChoice({ onPick, onClose }: { onPick: (k: "declaration" | "fonciere") => void; onClose: () => void }) {
  return (
    <Sheet open onClose={onClose} title={t("Ajouter aux impôts")}>
      <div className="space-y-2">
        <Choice id="declaration" icon={Landmark} title={t("Une année d'impôt sur le revenu")} hint={t("Les chiffres de ton avis : revenu imposable, impôt, prélèvements sociaux.")} onClick={() => onPick("declaration")} />
        <Choice id="fonciere" icon={Building2} title={t("Une taxe foncière")} hint={t("Le montant payé pour un de tes biens, une année.")} onClick={() => onPick("fonciere")} />
      </div>
    </Sheet>
  );
}

/* ---------- Retraite ---------- */

type Simulation = Retirement["simulations"][number];

/** Le libellé qu'une ligne prend d'elle-même : son âge de départ. */
const departure = (age: number | null) => (filled(age) ? t("Départ à {age} ans", { age: age.toLocaleString(locale(), { maximumFractionDigits: 2 }) }) : t("Estimation"));

/**
 * Une estimation de retraite : relevée sur un document officiel, ou ligne d'un scénario qu'on se donne — un scénario
 * a un nom, une hypothèse, et une ligne par âge de départ. Ajoutée, ou corrigée (`sim`). `start` : la feuille s'ouvre
 * sur un scénario — à nommer, ou celui auquel on ajoute un âge. `scenarios` : ceux du membre, proposés à la saisie.
 */
export function RetirementSheet({ sim, start, scenarios = [], onClose, onBack }: { sim?: Simulation | null; start?: { scenario: string; notes?: string | null } | null; scenarios?: string[]; onClose: () => void; /** La feuille vient du choix « Ajouter à ta retraite » : la flèche de son titre y ramène. */ onBack?: () => void }) {
  const { busy, run } = useSave(["retirement"], onClose);
  const was = sim ? scenarioOf(sim) : null;
  const [official, setOfficial] = useState(sim ? !isScenario(sim) : !start);
  const [label, setLabel] = useState(sim && !isScenario(sim) ? sim.label : "");
  const [scenario, setScenario] = useState(was ?? start?.scenario ?? "");
  const [note, setNote] = useState((sim && isScenario(sim) ? sim.notes : start?.notes) ?? "");
  const [age, setAge] = useState(str(sim?.age != null ? Number(sim.age) : null));
  const [quarters, setQuarters] = useState(str(sim?.quarters));
  const [gross, setGross] = useState(str(sim?.gross_monthly != null ? Number(sim.gross_monthly) : null));
  const [net, setNet] = useState(str(sim?.net_monthly != null ? Number(sim.net_monthly) : null));
  const [on, setOn] = useState(sim?.simulated_on?.slice(0, 10) ?? today());

  const v = { age: amount(age), quarters: amount(quarters), grossMonthly: amount(gross), netMonthly: amount(net) };
  const named = scenarioName(scenario);
  const valid =
    !!on && optional(v.age, 40) && (v.age == null || v.age <= 90) && optional(v.quarters) && (v.quarters == null || Number.isInteger(v.quarters)) && optional(v.grossMonthly) && optional(v.netMonthly) && (filled(v.grossMonthly) || filled(v.netMonthly)) && (official || !!named);
  // Sans nom saisi, une estimation officielle porte son âge de départ.
  const officialName = label.trim() || departure(v.age);
  // Une ligne de scénario porte le nom du scénario, puis son départ ; un libellé écrit autrement (par l'assistant, par
  // un document) est gardé, et suit seulement le nom du scénario s'il change.
  const custom = !!sim && !!was && sim.label !== scenarioLabel(was, departure(sim.age != null ? Number(sim.age) : null));
  const scenarioLine = custom ? renamedLabel(sim.label, was, named) : scenarioLabel(named, departure(v.age));
  const others = scenarios.filter((x) => x !== named);

  const save = () => {
    if (!valid) return;
    const json = official ? { ...v, label: officialName, simulatedOn: on, official: true } : { ...v, label: scenarioLine, simulatedOn: on, official: false, scenario: named, notes: note.trim() || null };
    void run(() => api(sim ? `/retirement/simulations/${sim.id}` : "/retirement/simulations", { method: sim ? "PATCH" : "POST", json }), sim ? t("Enregistré") : official ? t("Estimation ajoutée") : t("Scénario enregistré"));
  };
  const drop = async () => {
    if (!sim) return;
    if (!(await ask(t("Retirer l'estimation « {nom} » ?", { nom: sim.label }), { action: t("Retirer##patrimoine"), danger: true }))) return;
    void run(() => api(`/retirement/simulations/${sim.id}`, { method: "DELETE" }), t("Estimation retirée"));
  };

  return (
    <Sheet open onClose={onClose} back={onBack} title={sim ? t("Modifier l'estimation") : start ? (start.scenario ? t("Ajouter un âge de départ") : t("Ajouter un scénario")) : t("Ajouter une estimation")}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Segmented
          value={official ? "officielle" : "scenario"}
          onChange={(x) => setOfficial(x === "officielle")}
          options={[
            { value: "officielle", label: t("Estimation officielle"), title: t("Un chiffre recopié du relevé ou du simulateur de ta caisse de retraite.") },
            { value: "scenario", label: t("Mon scénario"), title: t("Une hypothèse que tu te donnes : partir plus tôt, travailler à temps partiel…") },
          ]}
        />
        {!official && (
          <>
            <Field label={t("Nom du scénario")} value={scenario} onChange={setScenario} text placeholder={t("Temps partiel dès 58 ans")} />
            {others.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 px-1" data-scenario-names>
                <span className="text-xs text-muted">{t("Tes scénarios :")}</span>
                {others.map((x) => (
                  <button key={x} type="button" onClick={() => setScenario(x)} className="press max-w-full truncate rounded-full bg-card px-2.5 py-1 text-[12px] font-medium text-accent ring-1 ring-line">
                    {x}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Field label={t("Âge de départ")} value={age} onChange={setAge} />
          <Field label={t("Trimestres")} value={quarters} onChange={setQuarters} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label={t("Pension brute par mois")} value={gross} onChange={setGross} />
          <Field label={t("Pension nette par mois")} value={net} onChange={setNet} />
        </div>
        {official ? (
          <Field label={t("Nom (facultatif)")} value={label} onChange={setLabel} text placeholder={officialName} />
        ) : (
          <label className="card block px-4 py-3">
            <span className="block text-xs text-muted">{t("Hypothèse (facultatif)")}</span>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={2000} placeholder={t("Ce que tu supposes : l'âge où tu t'arrêtes, ton salaire d'ici là…")} className="w-full resize-none bg-transparent text-[15px] outline-none placeholder:text-muted/60" />
          </label>
        )}
        <DateField label={official ? t("Date du relevé") : t("Date de l'estimation")} value={on} onChange={setOn} />
        <Hint>
          {official
            ? t("Recopie une ligne de ton relevé : un âge de départ et la pension qui va avec. Ajoute une estimation par âge pour les comparer.")
            : sim?.estimate
              ? t("Cette ligne est une estimation de Pécule. Si tu changes son âge ou sa pension, elle devient ton chiffre : elle perd le détail du calcul et « Recalculer » ne la remplace plus, sauf au même âge.")
              : isFrance(region().country)
                ? t("Un scénario se range à part des chiffres officiels et a sa courbe : ajoute une ligne par âge de départ, sous le même nom. Indique la pension que te donne un simulateur — celui de ta caisse de retraite sait jouer une hypothèse —, ou ta propre estimation. Pour un salarié du privé, Pécule sait aussi la calculer : « Estimer un scénario », sur l'écran Retraite.")
                : t("Un scénario se range à part des chiffres officiels et a sa courbe : ajoute une ligne par âge de départ, sous le même nom. Pécule ne calcule pas la pension : indique celle que te donne un simulateur — celui de ta caisse de retraite sait jouer une hypothèse —, ou ta propre estimation.")}
        </Hint>
        <SheetActions>
          <button type="submit" disabled={!valid || busy} className={sheetSubmit}>
            {sim ? t("Enregistrer") : t("Ajouter")}
          </button>
        </SheetActions>
        {sim && (
          <button type="button" onClick={drop} className={remove}>
            <Trash2 size={15} /> {t("Retirer cette estimation")}
          </button>
        )}
      </form>
    </Sheet>
  );
}

/** Un scénario entier : son nom, que toutes ses lignes suivent, et son hypothèse ; ou le retirer, avec toutes ses lignes. */
export function ScenarioSheet({ name, rows, onClose }: { name: string; rows: Simulation[]; onClose: () => void }) {
  const { busy, run } = useSave(["retirement"], onClose);
  const before = scenarioNote(rows) ?? "";
  const [to, setTo] = useState(name);
  const [note, setNote] = useState(before);
  const named = scenarioName(to);
  const renamed = named !== name;
  const rewritten = note.trim() !== before;
  const valid = !!named && (renamed || rewritten);

  const save = () => {
    if (valid) void run(() => api("/retirement/scenarios", { method: "PATCH", json: { name, ...(renamed ? { to: named } : {}), ...(rewritten ? { notes: note.trim() || null } : {}) } }), t("Enregistré"));
  };
  const drop = async () => {
    const question = `${t("Retirer le scénario « {nom} » ?", { nom: name })} ${tn("Son âge de départ est retiré avec lui ; tes estimations officielles restent.", "Ses {n} âges de départ sont retirés avec lui ; tes estimations officielles restent.", rows.length)}`;
    if (!(await ask(question, { action: t("Retirer##patrimoine"), danger: true }))) return;
    void run(() => api(`/retirement/scenarios?name=${encodeURIComponent(name)}`, { method: "DELETE" }), t("Scénario retiré"));
  };

  return (
    <Sheet open onClose={onClose} title={t("Modifier le scénario")}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field label={t("Nom du scénario")} value={to} onChange={setTo} text />
        <label className="card block px-4 py-3">
          <span className="block text-xs text-muted">{t("Hypothèse (facultatif)")}</span>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={4} maxLength={2000} placeholder={t("Ce que tu supposes : l'âge où tu t'arrêtes, ton salaire d'ici là…")} className="w-full resize-none bg-transparent text-[15px] outline-none placeholder:text-muted/60" />
        </label>
        <Hint>{tn("Le nom et l'hypothèse valent pour ce scénario entier, son âge de départ compris. Une pension se corrige en touchant sa ligne.", "Le nom et l'hypothèse valent pour ce scénario entier, ses {n} âges de départ compris. Une pension se corrige en touchant sa ligne.", rows.length)}</Hint>
        <SheetActions>
          <button type="submit" disabled={!valid || busy} className={sheetSubmit}>
            {t("Enregistrer")}
          </button>
        </SheetActions>
        <button type="button" onClick={drop} className={remove}>
          <Trash2 size={15} /> {t("Retirer ce scénario")}
        </button>
      </form>
    </Sheet>
  );
}

/* ---------- Retraite : la situation officielle et la carrière ---------- */

type Fact = Retirement["facts"][number];
type Career = Retirement["career"][number];

const whole = (v: number | null, min: number, max: number) => v == null || (Number.isInteger(v) && v >= min && v <= max);

/** Un âge en années et en mois : « 62 ans et 9 mois » se saisit 62, puis 9. */
function AgeField({ label, years, months, onYears, onMonths }: { label: string; years: string; months: string; onYears: (v: string) => void; onMonths: (v: string) => void }) {
  return (
    <div className="card px-4 py-3">
      <span className="block text-xs text-muted">{label}</span>
      <div className="flex items-baseline gap-2">
        <input value={years} onChange={(e) => onYears(e.target.value)} inputMode="numeric" aria-label={t("{libelle} : années", { libelle: label })} placeholder="—" className="tnum w-12 bg-transparent text-[17px] font-medium outline-none placeholder:text-muted/60" />
        <span className="text-sm text-muted">{t("ans##âge")}</span>
        <input value={months} onChange={(e) => onMonths(e.target.value)} inputMode="numeric" aria-label={t("{libelle} : mois", { libelle: label })} placeholder="0" className="tnum ml-2 w-9 bg-transparent text-[17px] font-medium outline-none placeholder:text-muted/60" />
        <span className="text-sm text-muted">{t("mois##âge")}</span>
      </div>
    </div>
  );
}

/** L'âge saisi, en années : vide (null), valable, ou NaN quand il ne se lit pas comme un âge de départ. */
function ageOf(years: string, months: string): number | null {
  const y = amount(years);
  const m = amount(months) ?? 0;
  if (y == null) return months.trim() ? Number.NaN : null;
  if (!Number.isInteger(y) || y < 40 || y > 90 || !Number.isInteger(m) || m < 0 || m > 11) return Number.NaN;
  return Math.round((y + m / 12) * 100) / 100;
}
const sameNumber = (a: number | null, b: number | null) => (a == null || b == null ? a === b : Math.abs(a - b) < 0.005);

/**
 * La situation officielle du membre : ce que dit son relevé de carrière — trimestres, âges, date de départ — et les
 * autres informations de la fiche, qu'un document ou l'assistant y ont mises. Un champ vidé retire le fait ; seul ce
 * qui a changé est envoyé.
 */
export function SituationSheet({ facts, onClose, onBack }: { facts: Fact[]; onClose: () => void; onBack?: () => void }) {
  const { busy, run } = useSave(["retirement"], onClose);
  const [{ known, on: day, others }] = useState(() => situationOf(facts));
  const legal = known.legalAge != null ? ageParts(known.legalAge) : null;
  const full = known.fullAge != null ? ageParts(known.fullAge) : null;
  const [quarters, setQuarters] = useState(str(known.quarters));
  const [required, setRequired] = useState(str(known.required));
  const [legalYears, setLegalYears] = useState(str(legal?.years));
  const [legalMonths, setLegalMonths] = useState(legal?.months ? String(legal.months) : "");
  const [fullYears, setFullYears] = useState(str(full?.years));
  const [fullMonths, setFullMonths] = useState(full?.months ? String(full.months) : "");
  const [earliest, setEarliest] = useState(known.earliest ?? "");
  const firstDay = day ?? today();
  const [on, setOn] = useState(firstDay);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(others.map((f) => [f.fact_key, f.value])));
  const [added, setAdded] = useState<{ label: string; value: string }[]>([]);

  const v = { quarters: amount(quarters), required: amount(required), legalAge: ageOf(legalYears, legalMonths), fullAge: ageOf(fullYears, fullMonths), earliest: earliest || null };
  const valid = !!on && whole(v.quarters, 0, 400) && whole(v.required, 1, 400) && !Number.isNaN(v.legalAge) && !Number.isNaN(v.fullAge);
  // Seul ce qui a changé part : un fait qu'on n'a pas touché garde ce qu'un document y a écrit.
  const json: SituationInput = {};
  if (!sameNumber(v.quarters, known.quarters)) json.quarters = v.quarters;
  if (!sameNumber(v.required, known.required)) json.required = v.required;
  if (!sameNumber(v.legalAge, known.legalAge)) json.legalAge = v.legalAge;
  if (!sameNumber(v.fullAge, known.fullAge)) json.fullAge = v.fullAge;
  if (v.earliest !== known.earliest) json.earliest = v.earliest;
  const changed = others.filter((f) => (values[f.fact_key] ?? "").trim() !== f.value.trim()).map((f) => ({ key: f.fact_key, value: (values[f.fact_key] ?? "").trim() || null }));
  const fresh = added.map((a) => ({ label: a.label.trim(), value: a.value.trim() })).filter((a) => a.label && a.value);
  if (changed.length || fresh.length) json.others = [...changed, ...fresh];
  // Le jour du relevé suit les trimestres qu'on saisit ; changé seul, il les redate.
  if (on !== firstDay || json.quarters != null) json.on = on;
  const half = added.some((a) => !!a.label.trim() !== !!a.value.trim());
  const dirty = Object.keys(json).length > 0;

  const save = () => {
    if (valid && dirty && !half) void run(() => api("/retirement/facts", { method: "PUT", json }), t("Enregistré"));
  };

  return (
    <Sheet open onClose={onClose} back={onBack} title={t("Ma situation officielle")}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        data-situation-form
      >
        <div className="grid grid-cols-2 gap-2">
          <Field label={t(FACT_INFO.quarters.label)} value={quarters} onChange={setQuarters} />
          <Field label={t("Trimestres requis")} value={required} onChange={setRequired} />
        </div>
        <AgeField label={t(FACT_INFO.legalAge.label)} years={legalYears} months={legalMonths} onYears={setLegalYears} onMonths={setLegalMonths} />
        <AgeField label={t(FACT_INFO.fullAge.label)} years={fullYears} months={fullMonths} onYears={setFullYears} onMonths={setFullMonths} />
        <DateField label={t(FACT_INFO.earliest.label)} value={earliest} onChange={setEarliest} />
        <DateField label={t("Date du relevé")} value={on} onChange={setOn} />
        {(others.length > 0 || added.length > 0) && <div className="px-1 pt-2 text-[13px] font-medium text-muted">{t("Autres informations")}</div>}
        {others.map((f) => {
          const set = (x: string) => setValues((all) => ({ ...all, [f.fact_key]: x }));
          const unit = shownUnit(f.unit);
          // Une information qui est un jour se corrige dans un champ de date, pas en recopiant « AAAA-MM-JJ ».
          return isDay(f.value) ? (
            <DateField key={f.fact_key} label={f.label} value={values[f.fact_key] ?? ""} onChange={set} />
          ) : (
            <Field key={f.fact_key} label={unit ? `${f.label} (${unit})` : f.label} value={values[f.fact_key] ?? ""} onChange={set} text />
          );
        })}
        {others.length > 0 && <p className="px-1 text-[12px] text-muted">{t("Vide une valeur pour retirer l'information.")}</p>}
        {added.map((a, i) => (
          <div key={i} className="grid grid-cols-2 gap-2" data-situation-added>
            <Field label={t("Nom de l'information")} value={a.label} onChange={(x) => setAdded((all) => all.map((o, j) => (j === i ? { ...o, label: x } : o)))} text placeholder={t("Points de retraite complémentaire")} />
            <Field label={t("Valeur")} value={a.value} onChange={(x) => setAdded((all) => all.map((o, j) => (j === i ? { ...o, value: x } : o)))} text />
          </div>
        ))}
        <button type="button" onClick={() => setAdded((all) => [...all, { label: "", value: "" }])} className="press flex items-center gap-1.5 rounded-md px-1 py-1 text-[13px] font-medium text-accent" data-situation-add>
          <Plus size={14} /> {t("Ajouter une information")}
        </button>
        <Hint>{t("Recopie ce que dit ton relevé de carrière ou ton compte retraite : ce sont les chiffres de ta caisse, Pécule ne les calcule pas. Laisse vide ce que tu ne connais pas.")}</Hint>
        <SheetActions>
          <button type="submit" disabled={!valid || !dirty || half || busy} className={sheetSubmit}>
            {t("Enregistrer")}
          </button>
        </SheetActions>
      </form>
    </Sheet>
  );
}

/** Une période de la carrière : une année, ou plusieurs d'affilée. Ajoutée, ou corrigée (`period`). */
export function CareerSheet({ period, onClose, onBack }: { period?: Career | null; onClose: () => void; onBack?: () => void }) {
  const { busy, run } = useSave(["retirement"], onClose);
  const [years] = useState(() => (period ? careerYears(period) : null));
  const [start, setStart] = useState(str(years?.start));
  const [end, setEnd] = useState(years && years.end > years.start ? String(years.end) : "");
  const [employer, setEmployer] = useState(period?.employer ?? "");
  const [income, setIncome] = useState(str(period?.income != null ? Number(period.income) : null));
  const [quarters, setQuarters] = useState(str(period?.quarters));
  const [points, setPoints] = useState(str(period?.points != null ? Number(period.points) : null));
  const [notes, setNotes] = useState(period?.notes ?? "");

  const now = new Date().getFullYear();
  const v = { start: amount(start), end: amount(end), income: amount(income), quarters: amount(quarters), points: amount(points) };
  const from = filled(v.start) && Number.isInteger(v.start) && v.start >= 1930 && v.start <= now ? v.start : null;
  const to = from == null ? null : v.end == null ? from : Number.isInteger(v.end) && v.end >= from && v.end <= now ? v.end : null;
  const most = from != null && to != null ? maxQuarters(from, to) : 0;
  const valid = from != null && to != null && optional(v.income) && whole(v.quarters, 0, most) && optional(v.points) && (!!period || !!employer.trim() || filled(v.income) || filled(v.quarters) || filled(v.points));

  const save = () => {
    if (!valid) return;
    const json = { startYear: from, endYear: to, employer: employer.trim() || null, income: v.income, quarters: v.quarters, points: v.points, notes: notes.trim() || null };
    void run(() => api(period ? `/retirement/career/${period.id}` : "/retirement/career", { method: period ? "PATCH" : "POST", json }), period ? t("Enregistré") : t("Période ajoutée"));
  };
  const drop = async () => {
    if (!period) return;
    if (!(await ask(t("Retirer la période {periode} de ta carrière ?", { periode: period.period }), { action: t("Retirer##patrimoine"), danger: true }))) return;
    void run(() => api(`/retirement/career/${period.id}`, { method: "DELETE" }), t("Période retirée"));
  };

  return (
    <Sheet open onClose={onClose} back={onBack} title={period ? t("Modifier la période {periode}", { periode: period.period }) : t("Ajouter une période de carrière")}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        data-career-form
      >
        <div className="grid grid-cols-2 gap-2">
          <Field label={t("Année")} value={start} onChange={setStart} />
          <Field label={t("Jusqu'en (facultatif)")} value={end} onChange={setEnd} />
        </div>
        <Field label={t("Employeur ou régime")} value={employer} onChange={setEmployer} text />
        <div className="grid grid-cols-2 gap-2">
          <Field label={t("Revenu annuel ({devise})", { devise: moneySymbol() })} value={income} onChange={setIncome} />
          <Field label={t("Trimestres")} value={quarters} onChange={setQuarters} />
        </div>
        <Field label={t("Points (facultatif)")} value={points} onChange={setPoints} />
        <label className="card block px-4 py-3">
          <span className="block text-xs text-muted">{t("Remarque (facultatif)")}</span>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={2000} className="w-full resize-none bg-transparent text-[15px] outline-none placeholder:text-muted/60" />
        </label>
        <Hint>{t("Recopie une ligne de ton relevé de carrière : l'année, ce que tu as gagné, les trimestres validés — 4 au plus par année. Pour plusieurs années d'affilée au même endroit, indique la dernière dans « Jusqu'en ».")}</Hint>
        <SheetActions>
          <button type="submit" disabled={!valid || busy} className={sheetSubmit}>
            {period ? t("Enregistrer") : t("Ajouter")}
          </button>
        </SheetActions>
        {period && (
          <button type="button" onClick={drop} className={remove}>
            <Trash2 size={15} /> {t("Retirer cette période")}
          </button>
        )}
      </form>
    </Sheet>
  );
}

export type RetirementKind = "estimation" | "scenario" | "estime" | "situation" | "carriere";

/** « Ajouter », sur Retraite : un document que Pécule lit, ou ce qu'il apporterait, saisi à la main. */
export function RetirementChoice({ onPick, onClose }: { onPick: (k: RetirementKind) => void; onClose: () => void }) {
  const navigate = useNavigate();
  const go = (to: string) => {
    onClose();
    navigate(to, { viewTransition: true });
  };
  return (
    <Sheet open onClose={onClose} title={t("Ajouter à ta retraite")}>
      <DocumentChoice hint={t("Relevé de carrière, estimation de retraite : Pécule le lit et remplit tout à ta place. Tu n'as plus qu'à relire.")} onGo={go} />
      <div className="mb-2 mt-5 px-1 text-[13px] font-medium text-muted">{t("Ou saisis-le toi-même")}</div>
      <div className="space-y-2">
        <Choice id="estimation" icon={ScrollText} title={t("Une estimation officielle")} hint={t("Un âge de départ et la pension qui va avec, recopiés du relevé ou du simulateur de ta caisse de retraite.")} onClick={() => onPick("estimation")} />
        {/* Le calcul est celui des régimes français : il ne se propose qu'à un foyer qui vit en France. */}
        {isFrance(region().country) && (
          <Choice id="estime" icon={Calculator} title={t("Un scénario que Pécule estime")} hint={t("Ta pension à chaque âge de départ, calculée d'après ta carrière et tes hypothèses : ton salaire à venir, l'âge où tu t'arrêtes.")} onClick={() => onPick("estime")} />
        )}
        <Choice id="scenario" icon={Route} title={t("Un scénario")} hint={t("Une hypothèse que tu te donnes : partir plus tôt, travailler à temps partiel…")} onClick={() => onPick("scenario")} />
        <Choice id="situation" icon={Flag} title={t("Ma situation officielle")} hint={t("Où tu en es : tes trimestres, l'âge légal de ton départ, celui du taux plein.")} onClick={() => onPick("situation")} />
        <Choice id="carriere" icon={Briefcase} title={t("Une période de carrière")} hint={t("Une année ou plusieurs : l'employeur, le revenu, les trimestres, les points.")} onClick={() => onPick("carriere")} />
      </div>
    </Sheet>
  );
}

/* ---------- Bulletin de paie ---------- */

const MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));
const monthName = (m: string) => new Date(`2026-${m}-15T12:00:00`).toLocaleDateString(locale(), { month: "long" });

/** Un bulletin de paie du membre : ajouté, ou corrigé (`slip`). `employers` : ceux qu'il a déjà, proposés à la saisie. */
export function PayslipSheet({ slip, employers, onClose }: { slip?: Payslip | null; employers: string[]; onClose: () => void }) {
  const { busy, run } = useSave(["payslips"], onClose);
  const now = new Date();
  const [month, setMonth] = useState(slip?.period.slice(5, 7) ?? String(now.getMonth() + 1).padStart(2, "0"));
  const [year, setYear] = useState(slip?.period.slice(0, 4) ?? String(now.getFullYear()));
  const [employer, setEmployer] = useState(slip?.employer ?? employers[0] ?? "");
  const [gross, setGross] = useState(str(slip?.gross));
  const [taxable, setTaxable] = useState(str(slip?.net_taxable));
  const [tax, setTax] = useState(str(slip?.income_tax));
  const [paid, setPaid] = useState(str(slip?.net_paid));
  const [bonus, setBonus] = useState(str(slip?.bonus));

  const y = Number(year);
  const v = { gross: amount(gross), netTaxable: amount(taxable), incomeTax: amount(tax), netPaid: amount(paid), bonus: amount(bonus) };
  const valid = Number.isInteger(y) && y >= 1990 && y <= now.getFullYear() + 1 && !!employer.trim() && Object.values(v).every((x) => optional(x)) && (filled(v.gross) || filled(v.netTaxable) || filled(v.netPaid));
  const rate = withholdingRate(v.incomeTax, v.netTaxable);
  const period = `${year}-${month}`;

  const save = () => {
    if (valid) void run(() => api("/payslips", { method: "POST", json: { period, employer: employer.trim(), ...v, ...(slip ? { previous: { period: slip.period, employer: slip.employer } } : {}) } }), slip ? t("Enregistré") : t("Bulletin ajouté"));
  };
  const drop = async () => {
    if (!slip) return;
    if (!(await ask(t("Retirer le bulletin de {mois} ? Ses montants sont retirés ; son document, s'il est au coffre, y reste.", { mois: `${monthName(slip.period.slice(5, 7))} ${slip.period.slice(0, 4)}` }), { action: t("Retirer##patrimoine"), danger: true }))) return;
    void run(() => api(`/payslips?period=${encodeURIComponent(slip.period)}&employer=${encodeURIComponent(slip.employer)}`, { method: "DELETE" }), t("Bulletin retiré"));
  };

  return (
    <Sheet open onClose={onClose} title={slip ? t("Modifier le bulletin") : t("Ajouter un bulletin")}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="grid grid-cols-2 gap-2">
          <label className="card block px-4 py-3">
            <span className="block text-xs text-muted">{t("Mois")}</span>
            <select value={month} onChange={(e) => setMonth(e.target.value)} className="w-full bg-transparent text-[16px] font-medium capitalize outline-none">
              {MONTHS.map((m) => (
                <option key={m} value={m}>
                  {monthName(m)}
                </option>
              ))}
            </select>
          </label>
          <Field label={t("Année")} value={year} onChange={setYear} />
        </div>
        <label className="card block px-4 py-3">
          <span className="block text-xs text-muted">{t("Employeur")}</span>
          <input value={employer} onChange={(e) => setEmployer(e.target.value)} list="employeurs" className="w-full bg-transparent text-[17px] font-medium outline-none" />
          <datalist id="employeurs">
            {employers.map((e) => (
              <option key={e} value={e} />
            ))}
          </datalist>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <Field label={t("Brut")} value={gross} onChange={setGross} />
          <Field label={t("Net imposable")} value={taxable} onChange={setTaxable} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label={t("Impôt prélevé")} value={tax} onChange={setTax} />
          <Field label={t("Net payé")} value={paid} onChange={setPaid} />
        </div>
        <Field label={t("dont primes (facultatif)")} value={bonus} onChange={setBonus} />
        <Hint>{rate != null ? t("Prélèvement à la source : {taux} du net imposable. Un seul montant suffit ; les autres se complètent plus tard.", { taux: pctText(rate) }) : t("Un seul montant suffit pour commencer — le net payé, par exemple ; les autres se complètent plus tard.")}</Hint>
        <SheetActions>
          <button type="submit" disabled={!valid || busy} className={sheetSubmit}>
            {slip ? t("Enregistrer") : t("Ajouter")}
          </button>
        </SheetActions>
        {slip && (
          <button type="button" onClick={drop} className={remove}>
            <Trash2 size={15} /> {t("Retirer ce bulletin")}
          </button>
        )}
      </form>
    </Sheet>
  );
}

/* ---------- Projections ---------- */

export type Pocket = { poche: string; shared: boolean; prudent: number | null; central: number | null; favorable: number | null; hypothesis: string | null };

/**
 * Une poche telle que la feuille la corrige, d'après les lignes de l'écran. Ses hypothèses n'y figurent que si les
 * trois scénarios portent la même : écrites par scénario (par l'assistant), elles restent en place.
 */
export function pocketOf(rows: Projections["rows"], poche: string): Pocket {
  const mine = rows.filter((r) => r.poche === poche);
  const value = (scenario: string) => {
    const v = mine.find((r) => r.scenario === scenario)?.value;
    return v == null ? null : Number(v);
  };
  const notes = [...new Set(mine.map((r) => r.hypothesis ?? ""))];
  return { poche, shared: !!mine[0]?.shared, prudent: value("prudent"), central: value("central"), favorable: value("favorable"), hypothesis: notes.length === 1 && notes[0] ? notes[0] : null };
}

/** Une poche des projections : ses trois scénarios à l'horizon de l'écran. Ajoutée, ou corrigée (`pocket`). */
export function ProjectionSheet({ pocket, horizon, onClose }: { pocket?: Pocket | null; /** L'horizon déjà retenu par les autres poches ; sans lui, la feuille le demande. */ horizon?: number; onClose: () => void }) {
  const { busy, run } = useSave(["projections"], onClose);
  const several = useMe().data?.user?.several === true;
  const [name, setName] = useState(pocket?.poche ?? "");
  const [year, setYear] = useState(String(horizon ?? new Date().getFullYear() + 5));
  const [shared, setShared] = useState(pocket?.shared ?? false);
  const [prudent, setPrudent] = useState(str(pocket?.prudent));
  const [central, setCentral] = useState(str(pocket?.central));
  const [favorable, setFavorable] = useState(str(pocket?.favorable));
  const [hypothesis, setHypothesis] = useState(pocket?.hypothesis ?? "");

  const y = Number(year);
  const v = { prudent: amount(prudent), central: amount(central), favorable: amount(favorable) };
  const numbers = filled(v.prudent) && filled(v.central) && filled(v.favorable);
  const ordered = numbers && v.prudent! <= v.central! && v.central! <= v.favorable!;
  const valid = !!name.trim() && Number.isInteger(y) && y >= new Date().getFullYear() && y <= 2100 && ordered;

  const save = () => {
    if (!valid) return;
    const body: Record<string, unknown> = { poche: name.trim(), horizonYear: y, shared, ...v };
    // Les hypothèses ne partent que si elles ont été écrites ou changées : celles de l'assistant, par scénario, restent sinon.
    if (hypothesis.trim() !== (pocket?.hypothesis ?? "")) body.hypothesis = hypothesis.trim() || null;
    if (pocket) body.previous = { poche: pocket.poche, shared: pocket.shared };
    void run(() => api("/projections", { method: "POST", json: body }), pocket ? t("Enregistré") : t("Poche ajoutée"));
  };
  const drop = async () => {
    if (!pocket) return;
    if (!(await ask(t("Retirer la poche « {nom} » des projections ? Ses trois scénarios et leurs hypothèses sont retirés.", { nom: pocket.poche }), { action: t("Retirer##patrimoine"), danger: true }))) return;
    void run(() => api(`/projections?poche=${encodeURIComponent(pocket.poche)}&horizon=${y}&shared=${pocket.shared ? 1 : 0}`, { method: "DELETE" }), t("Poche retirée"));
  };

  return (
    <Sheet open onClose={onClose} title={pocket ? t("Modifier la poche") : t("Ajouter une poche")}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field label={t("Nom de la poche")} value={name} onChange={setName} text placeholder={t("Épargne, immobilier, PEA…")} />
        {horizon == null && <Field label={t("Horizon (année)")} value={year} onChange={setYear} />}
        {several && (
          <Segmented
            value={shared ? "commun" : "moi"}
            onChange={(x) => setShared(x === "commun")}
            options={[
              { value: "commun", label: t("Commun au foyer") },
              { value: "moi", label: t("À moi seul") },
            ]}
          />
        )}
        <Field label={t("Scénario prudent ({devise})", { devise: moneySymbol() })} value={prudent} onChange={setPrudent} />
        <Field label={t("Scénario central ({devise})", { devise: moneySymbol() })} value={central} onChange={setCentral} />
        <Field label={t("Scénario favorable ({devise})", { devise: moneySymbol() })} value={favorable} onChange={setFavorable} />
        {numbers && !ordered && <p className="px-1 text-xs text-neg">{t("Le scénario prudent ne dépasse pas le central, ni le central le favorable.")}</p>}
        <label className="card block px-4 py-3">
          <span className="block text-xs text-muted">{t("Hypothèses (facultatif)")}</span>
          <textarea value={hypothesis} onChange={(e) => setHypothesis(e.target.value)} rows={3} placeholder={t("Ce sur quoi tu comptes : versements, rendement, prix…")} className="w-full resize-none bg-transparent text-[15px] outline-none placeholder:text-muted/60" />
        </label>
        <Hint>{t("Ce que vaudra cette poche à l'horizon {annee}, selon que les choses tournent moins bien, comme prévu, ou mieux.", { annee: Number.isInteger(y) ? y : "" })}</Hint>
        <SheetActions>
          <button type="submit" disabled={!valid || busy} className={sheetSubmit}>
            {pocket ? t("Enregistrer") : t("Ajouter")}
          </button>
        </SheetActions>
        {pocket && (
          <button type="button" onClick={drop} className={remove}>
            <Trash2 size={15} /> {t("Retirer cette poche")}
          </button>
        )}
      </form>
    </Sheet>
  );
}
