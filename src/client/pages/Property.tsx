import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Building2, ChevronRight, Home, Landmark, Pencil, Plus } from "lucide-react";
import { Card, ErrorBox, PageHeader, Spinner } from "../components/ui.tsx";
import { EmptyAction, EmptyState } from "../components/EmptyState.tsx";
import { PropertySheet } from "../components/WealthAdd.tsx";
import { DocList, FactsCard, Progress, SectionTitle, Stat, StatGrid } from "../components/blocks.tsx";
import { FitGrid } from "../components/WidthRule.tsx";
import { dateFr, money } from "../format.ts";
import { useMe } from "../api.ts";
import { COMMITMENT_STATUS, PROPERTY_KINDS, useProperties, useProperty } from "../api-situation.ts";
import { hasPart, partLines, partNote, partOf } from "../propertyPart.ts";
import { shownCharge } from "../propertyTax.ts";
import { ChargeRow } from "../components/TaxCharge.tsx";
import { RentalUnits } from "../components/RentalUnits.tsx";
import { useAssistantEntity } from "../assistantContext.ts";
import { useCrumb } from "../shell.ts";
import { useRoomy } from "../useRoomy.ts";
import { EquityBar, PropertiesDesktop, PropertyDesktop } from "./PropertyDesktop.tsx";
import { locale, t, tn } from "../../lib/i18n.ts";
import { earns, isShares } from "../../lib/properties.ts";

/*
 * Immobilier : un bien = valeur (placement lié), crédits, équité, bail et rendement (location),
 * faits clés, documents, taxes foncières, engagements et tâches. Tout est recalculé.
 */

const pct = (v: number | null) => (v == null ? "—" : `${v.toLocaleString(locale(), { maximumFractionDigits: 1 })} %`);

/** « Ajouter un bien », en haut de l'écran : le même geste sur téléphone et sur ordinateur. */
const addButton = "press flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3 text-[14px] font-semibold text-white shadow-[0_1px_2px_color-mix(in_srgb,var(--color-accent)_30%,transparent)] md:h-auto md:rounded-md md:py-1.5 md:text-[13px] md:font-medium";
/** « Modifier », sur une fiche : un geste discret à côté du titre. */
export const editButton = "press flex h-9 items-center gap-1.5 rounded-lg bg-card px-3 text-[14px] font-medium text-accent ring-1 ring-line md:h-auto md:rounded-md md:py-1.5 md:text-[13px]";

/** Colonnes de la liste des biens : deux quand chaque carte garde 290 points (2 × 290 + 12 = 592). */
const cardCols = (width: number) => (width >= 592 ? 2 : 1);

export function Properties() {
  const list = useProperties();
  const rows = list.data?.properties ?? [];
  const [adding, setAdding] = useState(false);
  const desktop = useRoomy();
  const several = useMe().data?.user?.several === true;
  const header = (
    <PageHeader
      title={t("Immobilier")}
      subtitle={t("Valeur, crédits, loyers et documents de chaque bien")}
      right={
        <button type="button" onClick={() => setAdding(true)} className={addButton}>
          <Plus size={16} /> {t("Ajouter un bien")}
        </button>
      }
    />
  );
  const sheet = adding && <PropertySheet onClose={() => setAdding(false)} />;
  if (desktop && rows.length)
    return (
      <>
        {header}
        <PropertiesDesktop rows={rows} />
        {sheet}
      </>
    );
  return (
    <>
      {header}
      {sheet}
      {list.error && <ErrorBox error={list.error} />}
      {list.isLoading ? (
        <Spinner />
      ) : !rows.length ? (
        <EmptyState
          icon={Building2}
          title={t("Aucun bien pour l'instant")}
          actions={<EmptyAction icon={Plus} label={t("Ajouter un bien")} onClick={() => setAdding(true)} />}
          docs={t("Son acte, son compromis ou son bail : Pécule le lit et te propose sa fiche.")}
          help="immobilier"
        >
          {t("Ta résidence, un bien que tu loues, un bien en indivision : donne son nom, sa valeur et ta part. Sa fiche suit ce qu'il vaut, ce qu'il te reste à rembourser et, s'il est loué, ce qu'il rapporte.")}
        </EmptyState>
      ) : (
        // Par deux quand chaque carte garde de quoi écrire ses trois montants (290 points : 592 avec l'écart), d'après
        // la largeur mesurée — la même à tout zoom du navigateur et dans les deux densités.
        <FitGrid cols={cardCols} className="gap-3">
          {rows.map((p) => (
            <Link key={p.id} to={`/immobilier/${p.id}`}>
              <Card className="press p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[17px] font-semibold">{p.name}</div>
                    <div className="text-sm text-muted">
                      {PROPERTY_KINDS[p.kind] ?? p.kind}
                      {p.city && ` · ${p.city}`}
                      {p.surface && ` · ${p.surface} m²`}
                      {(p.rentals?.length ?? 0) > 0 && ` · ${tn("{n} logement", "{n} logements", p.rentals!.length)}`}
                    </div>
                    {partNote(p, p.figures, several) && (
                      <div className="text-xs text-muted" data-part-note>
                        {partNote(p, p.figures, several)}
                      </div>
                    )}
                  </div>
                  <ChevronRight size={18} className="text-muted" />
                </div>
                <EquityBar value={p.figures.value} debt={p.figures.debt} className="mt-4" />
                {/* Trois tiers égaux tant que chaque montant y tient ; un montant plus long (« 560 €/Monat ») prend
                    sa place sur les deux autres au lieu de sortir de la carte. */}
                <div className="mt-4 grid grid-cols-[repeat(3,minmax(max-content,1fr))] gap-2 text-sm">
                  <div>
                    <div className="text-xs text-muted">{t("Valeur")}</div>
                    <div className="tnum font-semibold">{money(p.figures.value, true)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-muted">{t("Restant dû")}</div>
                    <div className="tnum font-semibold">{p.figures.debt ? money(p.figures.debt, true) : "—"}</div>
                  </div>
                  <div>
                    <div className="text-xs text-muted">{p.rent_monthly ? (isShares(p.kind) ? t("Revenus") : t("Loyer")) : t("Équité")}</div>
                    <div className="tnum font-semibold">{p.rent_monthly ? t("{montant}/mois", { montant: money(p.rent_monthly, true) }) : money(p.figures.equity, true)}</div>
                  </div>
                </div>
              </Card>
            </Link>
          ))}
        </FitGrid>
      )}
    </>
  );
}

export function PropertyDetail() {
  const { id = "" } = useParams();
  const q = useProperty(id);
  const d = q.data;
  useAssistantEntity(d ? { type: "bien", id, label: `${t("Bien")} · ${d.property.name}` } : null);
  useCrumb(d?.property.name.replace(/^\p{Extended_Pictographic}\s*/u, ""));
  const desktop = useRoomy();
  const several = useMe().data?.user?.several === true;
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  if (q.error) return <ErrorBox error={q.error} />;
  if (!d) return <Spinner />;
  const sheet = editing && <PropertySheet detail={d} onClose={() => setEditing(false)} onRemoved={() => navigate("/immobilier", { replace: true })} />;
  if (desktop)
    return (
      <>
        <PropertyDesktop d={d} onEdit={() => setEditing(true)} />
        {sheet}
      </>
    );
  const p = d.property;
  const f = d.figures;
  // Des parts d'un fonds (SCPI, OPCI…) rapportent des revenus distribués, pas un loyer : les mots de la fiche suivent.
  const shares = isShares(p.kind);
  const rental = earns(p.kind, p.rent_monthly);
  // Les tuiles disent le bien entier ; ce qui en revient au membre se lit dessous, dès qu'il n'est pas compté en entier.
  const apart = hasPart(f);
  // La taxe foncière est celle du bien entier ; ce qui en est à la charge du membre se dit en tête, dès que ce n'est pas tout.
  // Des parts d'un fonds n'ont pas de taxe foncière à dire, sauf si l'on en a rangé une sous elles.
  const charge = shares && d.taxes.length === 0 ? null : shownCharge(f.tax);
  // Des logements ou des chambres loués à part : le loyer du bien est leur somme.
  const byUnits = (d.rentals?.length ?? 0) > 0;
  return (
    <>
      <PageHeader
        title={p.name}
        subtitle={[PROPERTY_KINDS[p.kind] ?? p.kind, p.city, p.surface && `${p.surface} m²`, p.acquisition_date && t("acquis le {date}", { date: dateFr(p.acquisition_date) })].filter(Boolean).join(" · ")}
        right={
          <button type="button" onClick={() => setEditing(true)} className={editButton}>
            <Pencil size={15} /> {t("Modifier")}
          </button>
        }
      />
      {sheet}
      <StatGrid>
        <Stat label={t("Valeur estimée")} value={money(f.value, true)} hint={f.valueDate ? t("relevé le {date}", { date: dateFr(f.valueDate) }) : undefined} />
        <Stat label={t("Capital restant dû")} value={money(f.debt, true)} hint={f.monthlyLoans ? t("{montant}/mois de crédits", { montant: money(f.monthlyLoans) }) : undefined} />
        <Stat label={t("Équité")} info={t("Valeur estimée moins capital restant dû sur les crédits du bien.")} value={money(f.equity, true)} hint={apart ? t("ta part : {montant}", { montant: money(partOf(p, f).equity, true) }) : undefined} />
        {rental ? (
          <Stat
            label={t("Cash-flow mensuel")}
            value={money(f.monthlyCashflow)}
            tone={(f.monthlyCashflow ?? 0) >= 0 ? "pos" : "neg"}
            hint={`${shares ? t("revenus − crédit") : p.charges_monthly ? t("loyer − crédit − charges") : t("loyer − crédit")} · ${t("rendement brut {taux}", { taux: pct(f.grossYield) })}`}
          />
        ) : (
          <Stat label={t("Coût d'acquisition")} value={money(f.acquisitionTotal, true)} hint={p.acquisition_costs ? t("dont frais {montant}", { montant: money(p.acquisition_costs, true) }) : t("frais compris")} />
        )}
      </StatGrid>
      {f.value != null && f.value > 0 && (
        <Card className="mb-5 hidden p-4 md:block">
          <div className="mb-2 flex items-baseline justify-between text-[13px]">
            <span className="font-semibold">{t("Ce que vaut le bien")}</span>
            <span className="text-muted">{t("valeur {montant}", { montant: money(f.value, true) })}</span>
          </div>
          <EquityBar value={f.value} debt={f.debt} />
          <div className="mt-2 flex flex-wrap gap-x-5 text-[12px]">
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-[var(--series-1)]" /> {t("Équité")} <b className="tnum font-semibold">{money(f.equity, true)}</b>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-line" /> {t("Dû à la banque")} <b className="tnum font-semibold">{money(f.debt ?? 0, true)}</b>
            </span>
          </div>
        </Card>
      )}

      <div className="page-lg:grid page-lg:grid-cols-12 page-lg:gap-x-6">
      <div className="page-lg:col-span-7 page-2xl:col-span-8">
      {apart && (
        <div data-part>
          <SectionTitle>{t("Ta part")}</SectionTitle>
          <FactsCard facts={partLines(p, f, several)} />
        </div>
      )}
      {f.loans.length > 0 && (
        <>
          <SectionTitle>{t("Crédits")}</SectionTitle>
          <Card className="divide-y divide-line">
            {f.loans.map((l) => (
              <Link key={l.id} to={`/credits/${l.id}`} className="press block px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 text-[15px] font-medium">
                    <Landmark size={15} className="text-accent" /> {l.name}
                  </span>
                  <span className="tnum text-sm font-semibold">{money(l.remaining, true)}</span>
                </div>
                <Progress value={l.progress} className="mt-2" />
                <div className="mt-1 flex justify-between text-xs text-muted">
                  <span>{l.monthly ? t("{montant}/mois", { montant: money(l.monthly) }) : "—"}</span>
                  <span>{t("fin {date}", { date: dateFr(l.endDate) })}</span>
                </div>
              </Link>
            ))}
          </Card>
        </>
      )}

      {/* Loué à plusieurs : chaque logement d'abord, puis ce que le bien en porte. */}
      {byUnits && <RentalUnits d={d} look="phone" />}
      {(p.rent_monthly != null || p.lease_kind) && (
        <>
          <SectionTitle>{shares ? t("Revenus distribués") : t("Location")}</SectionTitle>
          <FactsCard
            facts={[
              p.lease_kind && { label: t("Bail"), value: p.lease_kind },
              p.lease_start && { label: t("Début du bail"), value: dateFr(p.lease_start) },
              p.rent_monthly != null && { label: shares ? t("Revenus") : t("Loyer"), value: t("{montant} / mois", { montant: money(p.rent_monthly) }) },
              p.charges_monthly != null && { label: t("Charges"), value: t("{montant} / mois", { montant: money(p.charges_monthly) }) },
              p.deposit != null && { label: t("Dépôt de garantie"), value: money(p.deposit) },
              p.next_rent_revision && { label: t("Prochaine révision du loyer (IRL)"), value: dateFr(p.next_rent_revision) },
              p.tax_regime && { label: t("Régime fiscal"), value: p.tax_regime },
            ].filter((x): x is { label: string; value: string } => !!x)}
          />
        </>
      )}

      {!byUnits && <RentalUnits d={d} look="phone" />}

      {d.facts.length > 0 && (
        <>
          <SectionTitle>{t("Faits clés")}</SectionTitle>
          <FactsCard facts={d.facts} />
        </>
      )}

      <SectionTitle right={<Link to={`/documents`} className="text-sm text-accent">{t("Coffre →")}</Link>}>{t("Documents")}</SectionTitle>
      <DocList docs={d.documents} empty={t("Aucun document rattaché à ce bien.")} />
      </div>
      <div className="page-lg:col-span-5 page-2xl:col-span-4">
      {(d.taxes.length > 0 || charge) && (
        <>
          <SectionTitle right={<Link to="/impots" className="text-sm text-accent">{t("Impôts →")}</Link>}>{t("Taxe foncière")}</SectionTitle>
          <Card className="divide-y divide-line">
            {charge && <ChargeRow charge={charge} last={d.taxes[0]} className="px-4 py-2.5 text-sm" />}
            {d.taxes.map((tax, i) => {
              const prev = d.taxes.find((x) => Number(x.year) === Number(tax.year) - 1);
              const max = Math.max(...d.taxes.map((x) => Number(x.total) || 0), 1);
              return (
                <div key={tax.year} className="px-4 py-2 text-sm">
                  <div className="flex justify-between">
                    <span>{tax.year}</span>
                    <span className="tnum font-medium">
                      {money(tax.total)}
                      {prev && prev.total ? (
                        <span className="ml-1.5 text-[11px] font-normal text-muted">
                          {Number(tax.total) >= Number(prev.total) ? "+" : ""}
                          {pct(((Number(tax.total) - Number(prev.total)) / Number(prev.total)) * 100)}
                        </span>
                      ) : null}
                    </span>
                  </div>
                  <div className="mt-1 hidden h-1 overflow-hidden rounded-full bg-bg md:block">
                    <div className="h-full rounded-full bg-[var(--series-1)]" style={{ width: `${((Number(tax.total) || 0) / max) * 100}%`, opacity: i === 0 ? 1 : 0.6 }} />
                  </div>
                </div>
              );
            })}
          </Card>
        </>
      )}

      {d.commitments.length > 0 && (
        <>
          <SectionTitle right={<Link to="/budget" className="text-sm text-accent">{t("Budget →")}</Link>}>{t("Frais du bien")}</SectionTitle>
          <Card className="divide-y divide-line">
            {d.commitments.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                <span className={c.status === "resilie" ? "text-muted line-through" : ""}>{c.label}</span>
                <span className="tnum shrink-0 font-medium">
                  {c.monthly != null ? t("{montant}/mois", { montant: money(c.monthly) }) : c.annual != null ? t("{montant}/an", { montant: money(c.annual) }) : COMMITMENT_STATUS[c.status]}
                </span>
              </div>
            ))}
          </Card>
        </>
      )}

      {d.tasks.length > 0 && (
        <>
          <SectionTitle right={<Link to="/echeancier" className="text-sm text-accent">{t("Échéancier →")}</Link>}>{t("À faire")}</SectionTitle>
          <Card className="divide-y divide-line">
            {d.tasks.map((task) => (
              <div key={task.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                <span className={task.status === "fait" ? "text-muted line-through" : ""}>{task.title}</span>
                {task.due_date && <span className="shrink-0 text-xs text-muted">{dateFr(task.due_date)}</span>}
              </div>
            ))}
          </Card>
        </>
      )}

      </div>
      </div>

      <Link to="/immobilier" className="mt-6 flex items-center justify-center gap-1.5 py-2 text-sm text-accent">
        <Home size={15} /> {t("Tous les biens")}
      </Link>
    </>
  );
}
