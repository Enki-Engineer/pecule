import { useMemo } from "react";
import { CartesianGrid, Line, LineChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";
import { Calculator, Pencil, Plus, RefreshCw, Sparkles } from "lucide-react";
import type { Retirement } from "../api-situation.ts";
import { useAiReady } from "../api.ts";
import { askAssistant } from "../assistantBus.ts";
import { RowChevron } from "./ui.tsx";
import { FactsCard } from "./blocks.tsx";
import { AxisTick } from "./StackedBars.tsx";
import { dateFr, money } from "../format.ts";
import { region } from "../region.ts";
import { cn } from "../cn.ts";
import { isFrance } from "../../lib/countries.ts";
import { FACT_INFO, ageParts, factKind, gapToOfficial, isScenario, plainAge, plainQuarters, retirementChart, sameAge, scenarioNote, scenarioOf, seriesOf, situationOf, standardFact, type Measure, type Series } from "../../lib/retirement.ts";
import { LEVY_LABELS, adjustmentOf, estimateStale, scenarioEstimate, type Adjustment, type Estimate } from "../../lib/pension.ts";
import { locale, t, tn } from "../../lib/i18n.ts";

/*
 * Retraite : ce que l'ordinateur et le téléphone montrent de la même façon — le graphique, une courbe pour les
 * estimations officielles et une par scénario du membre, et les cartes de ses scénarios, d'où l'on en ajoute un.
 */

type Sim = Retirement["simulations"][number];
export type RetirementCurves = ReturnType<typeof retirementChart>;

/** Les courbes de l'écran, d'après ses simulations. */
export const useRetirementCurves = (sims: readonly Sim[]): RetirementCurves => useMemo(() => retirementChart(sims), [sims]);

/** Un âge de départ, en clair : « 64 ans », « 63 ans et 5 mois ». */
export function ageText(age: number | null | undefined): string {
  if (age == null) return "—";
  const { years, months } = ageParts(Number(age));
  return months ? tn("{a} ans et {n} mois", "{a} ans et {n} mois", months, { a: years }) : t("{age} ans", { age: years });
}

/** La décote ou la surcote d'une ligne que Pécule a estimée, dans la langue du membre. */
export function adjustmentLabel(a: Adjustment): string {
  if (a.kind === "decote") return tn("Décote : {n} trimestre manquant", "Décote : {n} trimestres manquants", a.quarters);
  return a.kind === "surcote" ? tn("Surcote : {n} trimestre", "Surcote : {n} trimestres", a.quarters) : t("Taux plein");
}
/**
 * La décote ou la surcote qu'une ligne garde : celle que Pécule a écrite se redit dans la langue du membre ; celle d'un
 * document ou de l'assistant, une donnée, reste telle qu'elle a été enregistrée.
 */
export function adjustmentShown(text: string | null | undefined): string | null {
  const a = adjustmentOf(text);
  return a ? adjustmentLabel(a) : text?.trim() || null;
}

type Fact = Retirement["facts"][number];

/**
 * Les faits de la situation, tels que l'écran les montre. Ceux qu'il lit — trimestres, âges, date de départ — se
 * disent dans la langue du membre quand leur libellé est celui de la lecture d'un relevé, et un âge ou un nombre de
 * trimestres seul s'écrit en clair, d'où qu'il vienne — un document, l'assistant, la feuille ; un libellé écrit
 * autrement, et toute autre information, restent tels qu'ils ont été enregistrés.
 */
export function shownFacts(facts: readonly Fact[]): Fact[] {
  const { lines } = situationOf(facts);
  return facts.map((f) => {
    const kind = factKind(f.label);
    if (!kind || lines[kind] !== f) return f;
    const standard = standardFact(f.label);
    const label = !standard ? f.label : standard.on ? t("Trimestres enregistrés au {date}", { date: dateFr(standard.on) }) : t(FACT_INFO[kind].label);
    const age = kind === "legalAge" || kind === "fullAge" ? plainAge(f.value, f.unit) : null;
    if (age != null) return { ...f, label, value: ageText(age), unit: null };
    const quarters = kind === "quarters" || kind === "required" ? plainQuarters(f.value, f.unit) : null;
    return quarters != null ? { ...f, label, value: tn("{n} trimestre", "{n} trimestres", quarters), unit: null } : { ...f, label };
  });
}

/** Le crayon d'un titre de section : il ouvre la feuille de ce que la section montre. */
export function SectionEdit({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className="press grid size-8 shrink-0 place-items-center rounded-full text-accent hover:bg-bg" data-section-edit>
      <Pencil size={14} />
    </button>
  );
}

/** « Ajouter… », au bout d'un titre de section : discret, le bouton de l'écran reste celui de sa barre. */
export function SectionAdd({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="press flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-[13px] font-medium text-accent hover:bg-bg" data-section-add>
      <Plus size={14} /> {label}
    </button>
  );
}

const quietButton = "press flex items-center gap-1.5 self-start rounded-lg px-3 py-2 text-[13.5px] font-medium text-accent ring-1 ring-line hover:bg-bg";

/** Ce qu'une section de la retraite dit tant qu'elle est vide : ce qu'elle montrera, et le geste qui la remplit à la main. */
export function FillInvite({ id, title, children, label, onClick, bare }: { id: string; title?: string; children: React.ReactNode; label: string; onClick: () => void; /** Déjà dans une carte : ni cadre ni titre. */ bare?: boolean }) {
  return (
    <section className={cn("flex min-w-0 flex-col", !bare && "rounded-[var(--radius-card)] border border-dashed border-line p-4")} data-retirement-empty={id}>
      {title && <h3 className="font-semibold">{title}</h3>}
      <p className={cn("text-[13px] leading-relaxed text-muted", title && "mt-1")}>{children}</p>
      <button type="button" onClick={onClick} className={cn(quietButton, "mt-3")}>
        <Plus size={15} /> {label}
      </button>
    </section>
  );
}

/** La situation officielle du membre : ses faits, ou l'invitation à les saisir tant qu'il n'y en a aucun. */
export function SituationFacts({ facts, onEdit, bare }: { facts: readonly Fact[]; onEdit: () => void; bare?: boolean }) {
  if (facts.length) return <FactsCard facts={shownFacts(facts)} />;
  return (
    <FillInvite id="situation" bare={bare} title={bare ? undefined : t("Où en es-tu ?")} label={t("Remplir ma situation")} onClick={onEdit}>
      {t("Tes trimestres enregistrés, ceux qu'il te faut, l'âge légal de ton départ et celui du taux plein : recopie-les de ton relevé de carrière, ils s'affichent ici.")}
    </FillInvite>
  );
}

/** L'invitation à recopier les estimations de sa caisse, tant qu'il n'y en a aucune. */
export function EstimatesInvite({ onAdd }: { onAdd: () => void }) {
  return (
    <FillInvite id="estimations" title={t("Ce que ta caisse t'annonce")} label={t("Ajouter une estimation")} onClick={onAdd}>
      {t("Un âge de départ et la pension qui va avec : recopie les estimations de ton relevé ou du simulateur de ta caisse de retraite, elles tracent ta courbe officielle.")}
    </FillInvite>
  );
}

/** L'invitation à saisir sa carrière, tant qu'elle n'a aucune période. */
export function CareerInvite({ onAdd }: { onAdd: () => void }) {
  return (
    <FillInvite id="carriere" title={t("Ta carrière, année par année")} label={t("Ajouter une période")} onClick={onAdd}>
      {t("L'employeur, le revenu et les trimestres de chaque année, comme sur ton relevé de carrière.")}
    </FillInvite>
  );
}

/** La couleur d'une courbe, parmi celles des graphiques. */
export const seriesColor = (s: Series | undefined) => (s ? `var(--series-${s.color})` : "var(--color-muted)");
/** Le nom d'une courbe : celui de son scénario, ou « Officielle ». */
export const seriesName = (s: Series) => s.scenario ?? t("Officielle");
/** Le titre du graphique dit ce qu'il compare. */
export const chartTitle = (measure: Measure) => (measure === "net" ? t("Pension nette mensuelle selon l'âge de départ") : t("Pension brute mensuelle selon l'âge de départ"));
const perMonth = (measure: Measure) => (measure === "net" ? t("net par mois") : t("brut par mois"));

/** Pension d'une ligne, celle que l'on met en avant : la nette si elle est connue, la brute sinon. */
export const pensionOf = (s: Pick<Sim, "net_monthly" | "gross_monthly">): { value: number; measure: Measure } | null =>
  s.net_monthly != null ? { value: Number(s.net_monthly), measure: "net" } : s.gross_monthly != null ? { value: Number(s.gross_monthly), measure: "gross" } : null;

function CurveTip({ active, payload, label, measure }: Partial<TooltipContentProps<number, string>> & { measure: Measure }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="min-w-48 chart-tip">
      <div className="mb-1 font-medium text-muted">{t("Départ à {age}", { age: ageText(Number(label)) })}</div>
      {payload
        .filter((p) => p.value != null)
        .map((p) => (
          <div key={String(p.dataKey)} className="flex items-center justify-between gap-4">
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="h-0.5 w-3 shrink-0 rounded" style={{ background: p.color }} />
              <span className="truncate">{p.name}</span>
            </span>
            <span className="tnum">{money(Number(p.value), true)}</span>
          </div>
        ))}
      <div className="mt-1 text-muted">{perMonth(measure)}</div>
    </div>
  );
}

/**
 * La pension selon l'âge de départ : une courbe pour les estimations officielles, une par scénario. L'axe compte en
 * années — un départ à 63 ans et 5 mois se place entre 63 et 64. `onPick` : toucher un âge choisit son estimation.
 * `narrow` : sur un téléphone, l'axe n'écrit que le nombre d'années — « 64 ans » sous chaque graduation s'y chevauchait,
 * et le graphique en perdait une.
 */
export function RetirementChart({ chart, sims, legalAge, picked, onPick, height = "h-64", narrow }: { chart: RetirementCurves; sims: readonly Sim[]; legalAge?: number | null; picked?: Sim | null; onPick?: (s: Sim | null) => void; height?: string; narrow?: boolean }) {
  const { measure, series, rows } = chart;
  const drawn = series.filter((s) => s.plotted);
  const ages = rows.map((r) => r.age);
  const from = Math.floor(Math.min(...ages));
  const to = Math.ceil(Math.max(...ages));
  // Une graduation par année ; au-delà d'une douzaine, une sur deux.
  const step = to - from > 12 ? 2 : 1;
  const ticks = Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
  const years = (a: string | number) => (narrow ? String(a) : t("{age} ans", { age: a }));
  const pickedSeries = picked ? seriesOf(picked, series) : undefined;
  const pickedValue = picked ? (measure === "net" ? picked.net_monthly : picked.gross_monthly) : null;
  if (!rows.length) return null;
  return (
    <div data-retirement-chart>
      <div className={height}>
        <ResponsiveContainer>
          <LineChart
            data={rows}
            margin={{ left: narrow ? 0 : 4, right: narrow ? 8 : 22, top: 8, bottom: 0 }}
            onClick={
              onPick
                ? (s) => {
                    const row = rows[Number(s?.activeIndex)];
                    if (!row) return;
                    const there = sims.filter((x) => sameAge(x.age, row.age));
                    onPick(there.find((x) => !isScenario(x)) ?? there[0] ?? null);
                  }
                : undefined
            }
            style={onPick ? { cursor: "pointer" } : undefined}
          >
            <CartesianGrid vertical={false} stroke="var(--color-line)" />
            <XAxis
              dataKey="age"
              type="number"
              domain={[from - 0.5, to + 0.5]}
              ticks={ticks}
              allowDecimals={false}
              tickLine={false}
              axisLine={false}
              interval={narrow ? 0 : undefined}
              tick={<AxisTick selected={picked?.age != null ? String(Number(picked.age)) : null} format={years} />}
              tickFormatter={years}
            />
            <YAxis width={narrow ? 52 : 60} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--color-muted)" }} tickFormatter={(v: number) => money(v, true)} domain={["auto", "auto"]} />
            <Tooltip content={<CurveTip measure={measure} />} cursor={{ stroke: "var(--color-muted)", strokeDasharray: "3 3" }} />
            {legalAge != null && legalAge >= from - 0.5 && legalAge <= to + 0.5 && (
              <ReferenceLine x={legalAge} stroke="var(--color-muted)" strokeDasharray="3 3" label={{ value: t("âge légal"), position: "insideTopLeft", fill: "var(--color-muted)", fontSize: 11 }} />
            )}
            {/* Estimation choisie : trait plein à son âge et point plein sur sa courbe. */}
            {picked?.age != null && <ReferenceLine x={Number(picked.age)} stroke="var(--color-ink)" strokeWidth={1.5} />}
            {drawn.map((s) => (
              <Line key={s.key} type="monotone" dataKey={s.key} name={seriesName(s)} stroke={seriesColor(s)} strokeWidth={s.scenario == null ? 2.5 : 2} dot={{ r: 4, strokeWidth: 2, fill: "var(--color-card)" }} activeDot={{ r: 5 }} connectNulls isAnimationActive={false} />
            ))}
            {picked?.age != null && pickedValue != null && <ReferenceDot x={Number(picked.age)} y={Number(pickedValue)} r={6.5} fill={seriesColor(pickedSeries)} stroke="var(--color-card)" strokeWidth={2} zIndex={900} />}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px]" data-retirement-legend>
        {drawn.map((s) => (
          <span key={s.key} className="flex min-w-0 items-center gap-1.5">
            <span className="h-0.5 w-3 shrink-0 rounded" style={{ background: seriesColor(s) }} />
            <span className="min-w-0 [overflow-wrap:anywhere]">{seriesName(s)}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** L'écart d'une ligne de scénario à l'estimation officielle du même âge, en une phrase ; rien s'il n'y a pas de quoi comparer. */
function gapText(row: Sim, sims: readonly Sim[]): string | null {
  const g = gapToOfficial(row, sims);
  if (!g || !g.gap) return null;
  const montant = money(Math.abs(g.gap), true);
  return g.gap > 0 ? t("{montant} de plus que l'estimation officielle", { montant }) : t("{montant} de moins que l'estimation officielle", { montant });
}

/** Ce que la carrière et la situation du membre disent au calcul d'une estimation. */
type EstimateData = Pick<Retirement, "career" | "facts">;

const pctText = (v: number) => `${v.toLocaleString(locale(), { maximumFractionDigits: 2 })} %`;

/** Les hypothèses d'un scénario que Pécule a estimé, relues dans ses lignes et dites dans la langue du membre. */
function EstimateFacts({ estimate }: { estimate: Estimate }) {
  const facts: [string, string][] = [
    [t("Salaire brut annuel"), money(estimate.salary, true)],
    [t("Évolution par an"), pctText(estimate.growth)],
    ...(estimate.stopAge != null ? ([[t("Arrêt d'activité"), ageText(estimate.stopAge)]] as [string, string][]) : []),
    // Ce que le membre a affiné, et rien de ce qu'il a laissé tel quel.
    ...(estimate.children > 0 ? ([[t("Enfants"), String(estimate.children)]] as [string, string][]) : []),
    ...(estimate.childQuarters > 0 ? ([[t("Trimestres pour enfants"), String(estimate.childQuarters)]] as [string, string][]) : []),
    ...(estimate.otherPensions > 0 ? ([[t("Pension d'autres régimes"), money(estimate.otherPensions, true)]] as [string, string][]) : []),
    ...(estimate.otherQuarters > 0 ? ([[t("Trimestres d'autres régimes"), String(estimate.otherQuarters)]] as [string, string][]) : []),
    ...(estimate.levy !== "normal" ? ([[t("Prélèvements sociaux"), t(LEVY_LABELS[estimate.levy])]] as [string, string][]) : []),
    [t("Barèmes"), String(estimate.scales)],
  ];
  return (
    <div className="mt-1.5" data-scenario-estimate>
      <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11.5px] font-medium text-accent">
        <Calculator size={12} /> {t("Estimation de Pécule")}
      </span>
      <dl className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] leading-relaxed text-muted">
        {facts.map(([label, value]) => (
          <div key={label} className="flex min-w-0 gap-1">
            <dt>{label}</dt>
            <dd className="tnum font-medium text-ink">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function ScenarioCard({ series, rows, sims, data, onAddAge, onEdit, onEditLine, onRecalc }: { series: Series; rows: Sim[]; sims: readonly Sim[]; data?: EstimateData; onAddAge: () => void; onEdit: () => void; onEditLine: (s: Sim) => void; /** Rouvre la feuille de l'estimation sur ses hypothèses ; absent là où Pécule n'estime pas. */ onRecalc?: () => void }) {
  const note = scenarioNote(rows);
  const estimate = scenarioEstimate(rows);
  // La carrière corrigée, un barème revu, un calcul qui donne désormais le net : les lignes gardées ne sont plus
  // celles que le calcul donnerait.
  const stale = !!estimate && !!data && !!onRecalc && estimateStale(rows, data);
  return (
    <section className="card flex min-w-0 flex-col p-4" data-scenario={series.scenario}>
      <div className="flex items-start gap-2">
        <span className="mt-[7px] size-2.5 shrink-0 rounded-sm" style={{ background: seriesColor(series) }} />
        <h3 className="min-w-0 flex-1 font-semibold [overflow-wrap:anywhere]">{series.scenario}</h3>
        <button type="button" onClick={onEdit} aria-label={t("Modifier le scénario")} title={t("Modifier le scénario")} className="press -mr-1 -mt-0.5 grid size-8 shrink-0 place-items-center rounded-full text-accent hover:bg-bg">
          <Pencil size={14} />
        </button>
      </div>
      {estimate && <EstimateFacts estimate={estimate} />}
      {note && <p className="mt-1 text-[12.5px] leading-relaxed text-muted [overflow-wrap:anywhere]">{note}</p>}
      <ul className="mt-2 divide-y divide-line border-t border-line">
        {rows.map((r) => {
          const p = pensionOf(r);
          const gap = gapText(r, sims);
          const adjustment = adjustmentShown(r.adjustment);
          return (
            <li key={r.id}>
              <button type="button" onClick={() => onEditLine(r)} className="group flex w-full items-center gap-2 py-2 text-left hover:bg-bg" data-scenario-line>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] font-medium">{t("Départ à {age}", { age: ageText(r.age) })}</span>
                  {adjustment && <span className="block text-[12px] text-muted [overflow-wrap:anywhere]">{adjustment}</span>}
                  {gap && <span className="block text-[12px] text-muted">{gap}</span>}
                </span>
                <span className="shrink-0 text-right">
                  <span className="tnum block text-[14px] font-semibold">{p ? money(p.value, true) : "—"}</span>
                  {p && <span className="block text-[11.5px] text-muted">{perMonth(p.measure)}</span>}
                  {/* Une ligne qui donne les deux : le net d'abord, le brut à côté — c'est lui que dit un relevé. */}
                  {p?.measure === "net" && r.gross_monthly != null && (
                    <span className="tnum block text-[11.5px] text-muted" data-scenario-gross>
                      {t("{montant} brut", { montant: money(Number(r.gross_monthly), true) })}
                    </span>
                  )}
                </span>
                <RowChevron />
              </button>
            </li>
          );
        })}
      </ul>
      {stale && (
        <p className="mt-2 text-[12.5px] leading-relaxed text-muted" data-scenario-stale>
          {t("Ta carrière, ta situation, les barèmes ou le calcul de Pécule ont changé depuis cette estimation : recalcule-la pour la mettre à jour.")}
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        <button type="button" onClick={onAddAge} className="press flex items-center gap-1.5 rounded-md py-1 text-[13px] font-medium text-accent" data-scenario-add-age>
          <Plus size={14} /> {t("Ajouter un âge de départ")}
        </button>
        {estimate && onRecalc && (
          <button type="button" onClick={onRecalc} className="press flex items-center gap-1.5 rounded-md py-1 text-[13px] font-medium text-accent" data-scenario-recalc>
            <RefreshCw size={13} /> {t("Recalculer")}
          </button>
        )}
      </div>
    </section>
  );
}

/**
 * Les scénarios du membre, une carte chacun — son nom, son hypothèse, sa pension à chaque âge de départ et l'écart à
 * l'estimation officielle —, puis l'invitation à en poser un autre : à la main, toujours ; avec l'assistant quand le
 * foyer a une IA.
 */
export function ScenarioCards({ chart, sims, data, onNew, onEstimate, onAddAge, onEdit, onEditLine }: { chart: RetirementCurves; sims: readonly Sim[]; /** La carrière et la situation du membre : ce d'où part une estimation de Pécule. */ data?: EstimateData; onNew: () => void; /** Ouvre la feuille de l'estimation : pour un scénario neuf, ou pour recalculer celui qu'on nomme. */ onEstimate: (scenario?: string) => void; onAddAge: (scenario: string) => void; onEdit: (scenario: string) => void; onEditLine: (s: Sim) => void }) {
  const ai = useAiReady();
  // Le calcul est celui des régimes français : il ne se propose qu'à un foyer qui vit en France.
  const estimates = isFrance(region().country);
  const scenarios = chart.series.filter((s) => s.scenario != null);
  const byAge = (name: string) => sims.filter((s) => scenarioOf(s) === name).sort((a, b) => Number(a.age ?? 0) - Number(b.age ?? 0) || String(b.simulated_on).localeCompare(String(a.simulated_on)));
  return (
    <div className="grid gap-3 page-lg:grid-cols-2 page-2xl:grid-cols-3" data-scenarios>
      {scenarios.map((s) => (
        <ScenarioCard key={s.key} series={s} rows={byAge(s.scenario!)} sims={sims} data={data} onAddAge={() => onAddAge(s.scenario!)} onEdit={() => onEdit(s.scenario!)} onEditLine={onEditLine} onRecalc={estimates ? () => onEstimate(s.scenario!) : undefined} />
      ))}
      <section className={cn("flex min-w-0 flex-col rounded-[var(--radius-card)] border border-dashed border-line p-4", !scenarios.length && "page-lg:col-span-2")} data-scenario-new>
        <h3 className="font-semibold">{scenarios.length ? t("Un autre scénario ?") : t("Et si tu partais plus tôt, ou autrement ?")}</h3>
        <p className="mt-1 text-[13px] leading-relaxed text-muted">
          {t("Un scénario est une hypothèse que tu te donnes — partir plus tôt, passer à temps partiel, cesser de travailler à tel âge — avec la pension que tu en attends à chaque âge de départ. Il a son nom et sa courbe, à côté de celle des estimations officielles.")}
          {estimates && <> {t("Pécule sait l'estimer d'après ta carrière, pour un salarié du privé ; tu peux aussi saisir les chiffres d'un simulateur.")}</>}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {estimates ? (
            <>
              <button type="button" onClick={() => onEstimate()} className="press flex items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-[13.5px] font-semibold text-white" data-scenario-estimate-new>
                <Calculator size={15} /> {t("Estimer un scénario")}
              </button>
              <button type="button" onClick={onNew} className="press flex items-center gap-1.5 rounded-lg px-3 py-2 text-[13.5px] font-medium text-accent ring-1 ring-line hover:bg-bg" data-scenario-add>
                <Plus size={15} /> {t("Ajouter un scénario")}
              </button>
            </>
          ) : (
            <button type="button" onClick={onNew} className="press flex items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-[13.5px] font-semibold text-white" data-scenario-add>
              <Plus size={15} /> {t("Ajouter un scénario")}
            </button>
          )}
          {ai && (
            <button
              type="button"
              onClick={() => askAssistant(t("Aide-moi à construire un scénario de retraite : pose-moi les questions qu'il faut sur mon hypothèse, estime la pension aux âges de départ qui comptent, puis propose-moi de l'enregistrer sous un nom."))}
              className="press flex items-center gap-1.5 rounded-lg px-3 py-2 text-[13.5px] font-medium text-accent ring-1 ring-line hover:bg-bg"
              data-scenario-ask
            >
              <Sparkles size={14} /> {t("Le construire avec l'assistant")}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
