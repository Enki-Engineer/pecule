import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Plus, Repeat, Scale, Trash2 } from "lucide-react";
import clsx from "clsx";
import { toast } from "sonner";
import { api } from "../api.ts";
import { Card, Empty, ErrorBox, Field, PageHeader, Segmented, Sheet, Spinner, SheetActions, sheetSubmit } from "../components/ui.tsx";
import { SectionTitle, Stat, StatGrid } from "../components/blocks.tsx";
import { EmptyAction, EmptyState } from "../components/EmptyState.tsx";
import { dateFr, money, moneySymbol, monthWord } from "../format.ts";
import { COMMITMENT_STATUS, COMMITMENT_TYPES, useBudget, type Commitment } from "../api-situation.ts";
import { DataTable, type Column } from "../components/DataTable.tsx";
import { useRoomy } from "../useRoomy.ts";
import { BrandLogo, commitmentIcon } from "../components/Logo.tsx";
import { EnvelopesSection } from "../components/Planning.tsx";
import { RemainderCard, periodWords, remainderHint } from "../components/RealRemainder.tsx";
import { t, td, tn } from "../../lib/i18n.ts";
import { ask } from "../components/Ask.tsx";
import { askAssistant } from "../assistantBus.ts";
import { COMPARABLE_COMMITMENTS } from "../../lib/contracts.ts";
import { COUNTED_STATUS, NO_GROUP, asCommitmentAxis, commitmentSections, sectionKey, type CommitmentAxis, type CommitmentSection } from "../../lib/commitments.ts";
import { tablePeriod } from "../../lib/real-remainder.ts";

/*
 * Budget du foyer : engagements récurrents (frais fixes, contrats, abonnements, taxes, garde,
 * budgets courants) et revenus ; reste à vivre recalculé, comparé aux dépenses réelles — le « Reste réel », sur la
 * période et avec les revenus que le membre choisit (components/RealRemainder.tsx). Les engagements se rangent
 * par groupe ou par type, chaque section avec son total par mois et par an (src/lib/commitments.ts).
 */

const COUNTED = COUNTED_STATUS;
/** Engagements qu'une offre peut remplacer : l'assistant les compare au devis joint. */
const COMPARABLE = new Set<string>(COMPARABLE_COMMITMENTS);

/** Rangement choisi pour les engagements : gardé par l'appareil. */
const AXIS_KEY = "pecule.budget.rangement";
const readAxis = (): CommitmentAxis => asCommitmentAxis(localStorage.getItem(AXIS_KEY));

/** Nom d'une section : le type en toutes lettres, ou le groupe que le foyer a donné. */
const sectionName = (key: string, axis: CommitmentAxis) => (axis === "type" ? (COMMITMENT_TYPES[key] ?? key) : key === NO_GROUP ? t(NO_GROUP) : key);
/**
 * Ce que le mois du dernier prélèvement a porté quand il y en a eu plusieurs — un contrat prélevé en deux fois sous
 * un seul libellé : « 130 € en décembre, en 2 prélèvements ». Nul pour un seul prélèvement, et pour une réponse
 * gardée par l'appareil avant que le serveur ne compte le mois.
 */
const seenMonth = (s: NonNullable<Commitment["last_seen"]>): string | null =>
  (s.count ?? 1) > 1 ? tn("{montant} en {mois}, en {n} prélèvement", "{montant} en {mois}, en {n} prélèvements", s.count ?? 1, { montant: money(-(s.total ?? s.amount)), mois: monthWord(s.date.slice(0, 7)) }) : null;

/** Du plus lourd au plus léger, à l'intérieur d'une section du tableau. */
const heaviest = (c: Commitment) => String(1e6 - c.monthly_equiv).padStart(10, "0");

/**
 * Colonnes du tableau. Celle du rangement choisi reste toujours visible : c'est elle qui trie le tableau en
 * sections, et l'autre laisse la place sur un écran étroit.
 */
const commitmentColumns = (axis: CommitmentAxis): Column<Commitment>[] => [
  {
    key: "label",
    header: t("Engagement"),
    sort: (c) => c.label,
    className: "max-w-0 w-full",
    cell: (c) => (
      <span className="flex min-w-0 items-center gap-2.5">
        <BrandLogo texts={[c.provider, c.label]} icon={commitmentIcon(c.type)} size="sm" tone="neutral" />
        <span className={clsx("truncate font-medium", !COUNTED.has(c.status) && "text-muted line-through")}>{c.label}</span>
      </span>
    ),
  },
  {
    key: "group",
    header: t("Groupe"),
    width: "180px",
    hideBelow: axis === "type" ? "xl" : undefined,
    // Les engagements sans groupe à la fin.
    sort: (c) => `${sectionKey(c, "groupe") === NO_GROUP ? "~" : sectionKey(c, "groupe")}|${heaviest(c)}`,
    cell: (c) => <span className="block max-w-[170px] truncate whitespace-nowrap text-muted" title={c.group_name ?? undefined}>{c.group_name ?? "—"}</span>,
  },
  {
    key: "type",
    header: t("Type"),
    width: "150px",
    hideBelow: axis === "type" ? undefined : "xl",
    sort: (c) => `${COMMITMENT_TYPES[c.type] ?? c.type}|${heaviest(c)}`,
    cell: (c) => <span className="whitespace-nowrap text-muted">{COMMITMENT_TYPES[c.type] ?? c.type}</span>,
  },
  {
    key: "status",
    header: t("Statut"),
    width: "110px",
    sort: (c) => c.status,
    cell: (c) => <span className={clsx("rounded px-1.5 py-0.5 text-[11.5px]", c.status === "actif" ? "bg-pos/10 text-pos" : c.status.startsWith("a_") ? "bg-warn/10 text-warn" : "bg-bg text-muted")}>{COMMITMENT_STATUS[c.status] ?? c.status}</span>,
  },
  { key: "monthly", header: t("Par mois"), width: "100px", align: "right", sort: (c) => c.monthly_equiv, cell: (c) => <span className="font-semibold">{money(c.monthly_equiv)}</span> },
  {
    key: "seen",
    header: t("Dernier prélèvement"),
    width: "196px",
    hideBelow: "lg",
    sort: (c) => c.last_seen?.date ?? null,
    cell: (c) => {
      if (!c.last_seen) return <span className="text-muted">—</span>;
      // Prélevé en plusieurs fois le même mois : le montant est le total du mois, et « ×2 » dit en combien de fois.
      const month = seenMonth(c.last_seen);
      return (
        // Le vert ne dit que « retrouvé » (la coche) : la date et le montant d'un prélèvement restent à l'encre.
        <span className="inline-flex items-center gap-1 whitespace-nowrap">
          <Check size={12} strokeWidth={2.6} className="shrink-0 text-pos" />
          {dateFr(c.last_seen.date)} · {money(-(month ? (c.last_seen.total ?? c.last_seen.amount) : c.last_seen.amount))}
          {month && (
            <span data-tip={month} tabIndex={0} className="text-muted">
              ×{c.last_seen.count}
            </span>
          )}
        </span>
      );
    },
  },
  { key: "end", header: t("Fin"), width: "100px", hideBelow: "xl", sort: (c) => c.end_date, cell: (c) => <span className="tnum text-muted">{c.end_date ? dateFr(c.end_date) : "—"}</span> },
  {
    key: "recognized",
    header: "",
    width: "28px",
    cell: (c) => (c.label_regex ? <span title={t("Prélèvement reconnu automatiquement dans les opérations")} className="text-accent">●</span> : null),
  },
];

export function Budget() {
  const desktop = useRoomy();
  const b = useBudget();
  const [show, setShow] = useState<"actifs" | "tous">("actifs");
  const [axis, setAxis] = useState<CommitmentAxis>(readAxis);
  const [editing, setEditing] = useState<Commitment | "new" | null>(null);
  const d = b.data;
  const pickAxis = (a: CommitmentAxis) => {
    localStorage.setItem(AXIS_KEY, a);
    setAxis(a);
  };

  // Le reste réel sous la comparaison du membre ; une réponse gardée par l'appareil avant ce choix n'en porte pas :
  // l'écran montre alors les totaux qu'elle donne, calculés sur trois mois.
  const rem = d?.remainder;
  const figure = rem?.figures[rem.choice.period][rem.choice.income];
  const remaining = figure ? figure.remaining : (d?.totals.remainingAfterActual ?? null);
  const table = rem ? rem.figures[tablePeriod(rem.choice.period)].saisis : null;
  const tableWords = table && rem ? periodWords(table, tablePeriod(rem.choice.period)) : t("3 derniers mois");

  // Les engagements montrés, rangés par groupe ou par type, chaque section avec ses totaux.
  const sections = useMemo(() => commitmentSections((d?.commitments ?? []).filter((c) => show === "tous" || COUNTED.has(c.status)), axis), [d, show, axis]);
  const columns = useMemo(() => commitmentColumns(axis), [axis]);

  return (
    <>
      <PageHeader
        title={t("Budget")}
        subtitle={t("Charges fixes, revenus et reste à vivre")}
        right={
          <button type="button" onClick={() => setEditing("new")} className="press flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3 text-[14px] font-semibold text-white shadow-[0_1px_2px_color-mix(in_srgb,var(--color-accent)_30%,transparent)] md:h-auto md:rounded-md md:py-1.5 md:text-[13px] md:font-medium">
            <Plus size={16} /> {t("Ajouter")}
          </button>
        }
      />
      {b.error && <ErrorBox error={b.error} />}
      {!d ? (
        <Spinner />
      ) : (
        <>
          <StatGrid>
            <Stat label={t("Revenus du foyer")} info={t("Somme des revenus mensuels nets que tu as renseignés (salaires, loyers…).")} value={money(d.totals.incomeMonthly, true)} hint={t("par mois, nets")} />
            <Stat label={t("Charges fixes")} info={t("Somme, ramenée au mois, de tes engagements en cours : la liste plus bas.")} value={money(d.totals.fixedMonthly, true)} hint={tn("{n} engagement", "{n} engagements", d.commitments.filter((c) => COUNTED.has(c.status)).length)} />
            <Stat label={t("Reste après charges fixes")} info={t("Revenus du foyer moins charges fixes : ce qu'il reste chaque mois pour tout le reste.")} value={money(d.totals.remainingAfterFixed, true)} tone={d.totals.remainingAfterFixed >= 0 ? "pos" : "neg"} />
            <Stat
              label={t("Reste réel")}
              info={t("Revenus du foyer moins ce que tu dépenses vraiment par mois. Juste en dessous, tu choisis sur quelle période le calculer et avec quels revenus.")}
              value={money(remaining, true)}
              tone={remaining == null ? undefined : remaining >= 0 ? "pos" : "neg"}
              hint={figure && rem ? remainderHint(figure, rem.choice) : t("dépenses réelles {montant}/mois ({periode})", { montant: money(d.totals.actualMonthly, true), periode: t("3 derniers mois") })}
            />
          </StatGrid>

          {rem && <RemainderCard remainder={rem} declared={d.totals.incomeMonthly} />}

          <EnvelopesSection />

          {/* Sur téléphone, le rangement a sa ligne sous le titre ; sur ordinateur, les deux choix tiennent à droite du titre. */}
          <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <SectionTitle>{t("Engagements")}</SectionTitle>
            <div className="contents page-lg:flex page-lg:items-center page-lg:gap-2">
              <div className="order-last w-full page-lg:order-none page-lg:w-56">
                <Segmented
                  value={axis}
                  options={[
                    { value: "groupe", label: t("Par groupe"), title: t("Range les engagements par le groupe que tu leur as donné : Logement, Télécom…") },
                    { value: "type", label: t("Par type"), title: t("Range les engagements par type — crédit, assurance, contrat… — avec le total de chacun.") },
                  ]}
                  onChange={pickAxis}
                />
              </div>
              {/* Sur un petit téléphone, ce choix se resserre pour rester à droite du titre. */}
              <div className="max-w-48 grow basis-40 page-lg:w-48 page-lg:grow-0 page-lg:basis-auto">
                <Segmented
                  value={show}
                  options={[
                    { value: "actifs", label: t("En cours") },
                    { value: "tous", label: t("Tous##engagements") },
                  ]}
                  onChange={setShow}
                />
              </div>
            </div>
          </div>
          {/* Pas un seul engagement : l'écran dit à quoi ils servent ; un filtre qui ne garde rien dit seulement « aucun ». */}
          {!sections.length &&
            (d.commitments.length ? (
              <Empty>{t("Aucun engagement.")}</Empty>
            ) : (
              <EmptyState
                icon={Repeat}
                title={t("Aucun engagement pour l'instant")}
                actions={<EmptyAction icon={Plus} label={t("Ajouter un engagement")} onClick={() => setEditing("new")} />}
                docs={t("Un contrat, un échéancier, une offre : Pécule le lit et te propose l'engagement.")}
                help="engagements"
              >
                {t("Loyer, crédit, assurances, abonnements : ce qui revient chaque mois. Saisis-les un à un — un nom, un montant — pour connaître tes charges fixes et ton reste à vivre.")}
              </EmptyState>
            ))}
          {!sections.length ? null : desktop ? (
            <DataTable
              // Changer de rangement retrie le tableau par sa colonne.
              key={axis}
              rows={sections.flatMap((g) => g.items)}
              columns={columns}
              rowKey={(c) => String(c.id)}
              onRowClick={(c) => setEditing(c)}
              initialSort={{ key: axis === "type" ? "type" : "group", dir: "asc" }}
              group={{
                when: axis === "type" ? "type" : "group",
                by: (c) => sectionKey(c, axis),
                band: (key) => <SectionBand name={sectionName(key, axis)} section={sections.find((g) => g.key === key)} />,
              }}
              footer={
                <>
                  <td className="px-3 py-2 text-[12px] text-muted" colSpan={4}>
                    {tn("{n} engagement", "{n} engagements", sections.reduce((n, g) => n + g.items.length, 0))}
                  </td>
                  <td className="tnum px-3 py-2 text-right text-[13px]">{money(sections.reduce((s, g) => s + g.monthly, 0))}</td>
                  <td colSpan={3} />
                </>
              }
            />
          ) : (
          <div className="space-y-4">
            {sections.map((g) => (
              <section key={g.key} data-section={g.key}>
                <div className="mb-1 px-1">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate font-semibold text-muted">{sectionName(g.key, axis)}</span>
                    <span className="tnum shrink-0 font-semibold">{t("{montant}/mois", { montant: money(g.monthly) })}</span>
                  </div>
                  <div className="flex items-baseline justify-between gap-3 text-xs text-muted">
                    <span>{tn("{n} engagement", "{n} engagements", g.count)}</span>
                    <span className="tnum shrink-0">{t("{montant}/an", { montant: money(g.annual, true) })}</span>
                  </div>
                </div>
                <Card className="divide-y divide-line">
                  {g.items.map((c) => (
                    <button key={c.id} type="button" onClick={() => setEditing(c)} className="press flex w-full items-center gap-3 px-4 py-2.5 text-left">
                      <BrandLogo texts={[c.provider, c.label]} icon={commitmentIcon(c.type)} size="md" tone="neutral" />
                      <div className="min-w-0 flex-1">
                        <div className={clsx("truncate text-[15px] font-medium", !COUNTED.has(c.status) && "text-muted line-through")}>{c.label}</div>
                        <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
                          <span>{COMMITMENT_TYPES[c.type] ?? c.type}</span>
                          {c.status !== "actif" && <span className={clsx(c.status.startsWith("a_") && "font-medium text-warn")}>· {COMMITMENT_STATUS[c.status] ?? c.status}</span>}
                          {c.last_seen ? (
                            seenMonth(c.last_seen) ? (
                              // Une phrase qui passe à la ligne sur un téléphone : la coche reste au début de la première.
                              <span className="min-w-0">
                                · <Check size={11} strokeWidth={2.6} className="inline align-[-0.08em] text-pos" /> {seenMonth(c.last_seen)}
                              </span>
                            ) : (
                              <span className="flex items-center gap-0.5">
                                · <Check size={11} strokeWidth={2.6} className="text-pos" /> {t("vu le {date} ({montant})", { date: dateFr(c.last_seen.date).slice(0, 5), montant: money(c.last_seen.amount) })}
                              </span>
                            )
                          ) : null}
                          {c.end_date && <span>· {t("fin {date}", { date: dateFr(c.end_date) })}</span>}
                        </div>
                      </div>
                      <span className="tnum shrink-0 text-right text-sm font-semibold">
                        {c.monthly != null ? `${money(c.monthly)}` : c.annual != null ? t("{montant}/an", { montant: money(c.annual) }) : "—"}
                      </span>
                    </button>
                  ))}
                </Card>
              </section>
            ))}
          </div>
          )}

          <SectionTitle>{t("Revenus du foyer")}</SectionTitle>
          <Card className="divide-y divide-line">
            {d.income.map((i) => (
              <div key={i.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <div className="min-w-0">
                  <div className="truncate text-[15px] font-medium">{i.label}</div>
                  <div className="text-xs text-muted">
                    {i.person}
                    {i.annual_gross != null && ` · ${t("{montant} brut/an", { montant: money(i.annual_gross, true) })}`}
                  </div>
                </div>
                <span className="tnum shrink-0 text-sm font-semibold text-pos">{i.monthly != null ? `${money(i.monthly)}` : "—"}</span>
              </div>
            ))}
            {!d.income.length && <div className="px-4 py-3 text-sm text-muted">{t("Aucun revenu enregistré.")}</div>}
          </Card>

          <SectionTitle>{t("Dépenses réelles par poste")}</SectionTitle>
          <Card className="divide-y divide-line">
            {(rem ? rem.byPoste[tablePeriod(rem.choice.period)] : d.actualByPoste).map((a) => (
              <div key={a.poste} className="flex justify-between px-4 py-2 text-sm">
                <span>{td(a.poste)}</span>
                <span className="tnum font-medium">{t("{montant}/mois", { montant: money(a.monthly) })}</span>
              </div>
            ))}
          </Card>
          <p className="mt-2 px-1 text-xs text-muted" data-poste-note>
            {rem?.choice.period === "type"
              ? t("Le mois type ne se découpe pas par poste : moyenne par mois ({periode}), même définition que l'écran Analyse.", { periode: tableWords })
              : t("Moyenne par mois ({periode}), même définition que l'écran Analyse.", { periode: tableWords })}{" "}
            {t("« Vu le » : dernier prélèvement retrouvé grâce au motif de libellé de l'engagement.")}
          </p>
        </>
      )}
      {editing && <CommitmentSheet c={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

/** Bandeau d'une section du tableau : son nom, ce qu'elle compte, son total par mois et par an. */
function SectionBand({ name, section }: { name: string; section: CommitmentSection<Commitment> | undefined }) {
  return (
    <div className="flex min-h-8 items-center gap-3" data-section={section?.key}>
      <span className="text-[14.5px] font-semibold">{name}</span>
      {section && (
        <>
          <span className="whitespace-nowrap text-[12.5px] text-muted">{tn("{n} engagement", "{n} engagements", section.count)}</span>
          <span className="tnum ml-auto whitespace-nowrap text-[12.5px] text-muted">
            <span className="text-[13px] font-semibold text-ink">{t("{montant}/mois", { montant: money(section.monthly) })}</span>
            {" · "}
            {t("{montant}/an", { montant: money(section.annual, true) })}
          </span>
        </>
      )}
    </div>
  );
}

function CommitmentSheet({ c, onClose }: { c: Commitment | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [label, setLabel] = useState(c?.label ?? "");
  const [group, setGroup] = useState(c?.group_name ?? "");
  const [type, setType] = useState(c?.type ?? "abonnement");
  const [status, setStatus] = useState(c?.status ?? "actif");
  const [monthly, setMonthly] = useState(c?.monthly != null ? String(c.monthly) : "");
  const [annual, setAnnual] = useState(c?.annual != null ? String(c.annual) : "");
  const [pattern, setPattern] = useState(c?.match_pattern ?? "");
  const [regex, setRegex] = useState(c?.label_regex ?? "");
  const [endDate, setEndDate] = useState(c?.end_date ?? "");
  const [renewal, setRenewal] = useState(c?.renewal_date ?? "");
  const [notice, setNotice] = useState(c?.notice_days != null ? String(c.notice_days) : "");
  const [notes, setNotes] = useState(c?.notes ?? "");
  const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));
  const select = "card block w-full px-4 py-3 text-[16px] outline-none";

  async function save() {
    const body = {
      label: label.trim(),
      groupName: group.trim() || null,
      type,
      status,
      monthly: num(monthly),
      annual: num(annual),
      matchPattern: pattern.trim().toLowerCase() || null,
      labelRegex: regex.trim() || null,
      endDate: endDate || null,
      renewalDate: renewal || null,
      noticeDays: notice ? Number(notice) : null,
      notes: notes.trim() || null,
    };
    try {
      await api(c ? `/commitments/${c.id}` : "/commitments", { method: c ? "PATCH" : "POST", json: body });
      await Promise.all(["budget", "agenda"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
      toast.success(t("Enregistré"));
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Enregistrement impossible"));
    }
  }

  async function remove() {
    if (!c || !(await ask(t("Supprimer « {nom} » ?", { nom: c.label }), { action: t("Supprimer"), danger: true }))) return;
    await api(`/commitments/${c.id}`, { method: "DELETE" });
    await qc.invalidateQueries({ queryKey: ["budget"] });
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title={c ? t("Engagement") : t("Nouvel engagement")}>
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (label.trim()) void save();
        }}
      >
        <Field label={t("Intitulé")} value={label} onChange={setLabel} text />
        <Field label={t("Groupe (Logement, Télécom…)")} value={group} onChange={setGroup} text />
        <div className="grid grid-cols-2 gap-2">
          <select value={type} onChange={(e) => setType(e.target.value)} className={select} aria-label={t("Type")}>
            {Object.entries(COMMITMENT_TYPES).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={select} aria-label={t("Statut")}>
            {Object.entries(COMMITMENT_STATUS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label={t("Mensuel ({devise})", { devise: moneySymbol() })} value={monthly} onChange={setMonthly} />
          <Field label={t("Annuel ({devise})", { devise: moneySymbol() })} value={annual} onChange={setAnnual} />
        </div>
        <Field label={t("Motif du libellé bancaire (pour le retrouver)")} value={pattern} onChange={setPattern} text placeholder={t("ex. ornikar")} />
        <Field label={t("Forme du prélèvement SEPA (reconnue automatiquement)")} value={regex} onChange={setRegex} text placeholder={t("ex. ^[0-9]+ pretlog$")} />
        <div className="grid grid-cols-3 gap-2">
          <label className="card block px-3 py-3">
            <span className="block text-xs text-muted">{t("Fin")}</span>
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-full bg-transparent text-[15px] outline-none" />
          </label>
          <label className="card block px-3 py-3">
            <span className="block text-xs text-muted">{t("Renouvellement")}</span>
            <input type="date" value={renewal} onChange={(e) => setRenewal(e.target.value)} className="w-full bg-transparent text-[15px] outline-none" />
          </label>
          <Field label={t("Préavis (j)")} value={notice} onChange={setNotice} />
        </div>
        <label className="card block px-4 py-3">
          <span className="block text-xs text-muted">{t("Notes")}</span>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} className="w-full resize-none bg-transparent text-[15px] outline-none" />
        </label>
        <SheetActions>
          <button type="submit" className={sheetSubmit}>
            {t("Enregistrer")}
          </button>
        </SheetActions>
        {c && COMPARABLE.has(c.type) && COUNTED.has(c.status) && (
          <button
            type="button"
            onClick={() => {
              askAssistant(t("Compare mon engagement n° {id} « {nom} » à l'offre que je te joins et dis-moi laquelle est la plus avantageuse.", { id: c.id, nom: c.label }));
              onClose();
            }}
            title={t("Joins le devis à ta demande (trombone) avant de l'envoyer.")}
            className="press flex w-full items-center justify-center gap-2 rounded-xl bg-accent-soft py-2.5 text-sm font-semibold text-accent"
          >
            <Scale size={16} /> {t("Comparer à une offre")}
          </button>
        )}
        {c && (
          <button type="button" onClick={remove} className="flex w-full items-center justify-center gap-1.5 py-2 text-sm text-neg">
            <Trash2 size={15} /> {t("Supprimer")}
          </button>
        )}
      </form>
    </Sheet>
  );
}
