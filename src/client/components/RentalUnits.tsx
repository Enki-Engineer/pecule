import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { DoorOpen, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "../api.ts";
import type { PropertyDetail } from "../api-situation.ts";
import { ask } from "./Ask.tsx";
import { Card, Field, InfoTip, RowChevron, Sheet, SheetActions, sheetSubmit } from "./ui.tsx";
import { Switch } from "./SettingsSection.tsx";
import { DateField, Hint, amount, filled, refreshWealth, remove, str } from "./WealthAdd.tsx";
import { dateFr, money } from "../format.ts";
import { cn } from "../cn.ts";
import { locale, t, tn } from "../../lib/i18n.ts";
import { UNITS_MAX, firstUnit, rentAfter, rentalTotals, takesUnits, unitNameTaken, type RentalUnit } from "../../lib/rental-units.ts";

/*
 * Les logements et les chambres loués à part sous un bien : un immeuble de plusieurs logements, une maison divisée en
 * appartements, une colocation à un bail par chambre. La fiche du bien les liste — qui rapporte quoi, lequel est
 * vide —, et chacun s'ajoute, se corrige et se retire à la main, par sa feuille. Le loyer du bien est leur somme :
 * c'est le serveur qui la refait à chaque écriture (src/server/rental-units.ts ; règles pures src/lib/rental-units.ts).
 */

type OwnProperty = PropertyDetail["property"];

/** Ce que la bulle dit de ces logements, à qui n'est pas du métier. */
const about = () =>
  t(
    "Pour un bien loué à plusieurs : un immeuble, une maison divisée en appartements, une colocation où chaque chambre a son bail. Chaque logement ou chambre a son loyer et son bail, et le loyer du bien est la somme de ceux qui sont loués. Un logement vide n'y compte pas : note-le vacant plutôt que de le retirer, il dit ce que le bien rapporterait tout loué.",
  );

/** Ajouter un logement à un bien, ou corriger l'un des siens (`unit`). */
export function RentalUnitSheet({ property, units, unit, onClose }: { property: OwnProperty; units: RentalUnit[]; unit: RentalUnit | null; onClose: () => void }) {
  const qc = useQueryClient();
  // Le premier logement d'un bien reprend ce que le bien disait de sa location ; les suivants partent de rien.
  const base = unit ?? { ...firstUnit(property, units.length), name: "", surface: null, vacant: false };
  const taking = !unit && !units.length && (property.rent_monthly != null || !!property.lease_kind || !!property.lease_start);
  const [name, setName] = useState(base.name);
  const [rent, setRent] = useState(str(base.rent_monthly));
  const [vacant, setVacant] = useState(base.vacant);
  const [kind, setKind] = useState(base.lease_kind ?? "");
  const [start, setStart] = useState(base.lease_start?.slice(0, 10) ?? "");
  const [revision, setRevision] = useState(base.next_rent_revision?.slice(0, 10) ?? "");
  const [deposit, setDeposit] = useState(str(base.deposit));
  const [surface, setSurface] = useState(str(base.surface));
  const [busy, setBusy] = useState(false);

  const numbers = { rentMonthly: amount(rent), deposit: amount(deposit), surface: amount(surface) };
  const taken = !!name.trim() && unitNameTaken(units, name.trim(), unit?.id);
  const valid = !!name.trim() && !taken && Object.values(numbers).every((n) => n == null || (!Number.isNaN(n) && n >= 0));
  // Le loyer du bien une fois ce logement enregistré : la somme des autres, et le sien s'il est loué.
  const after = rentAfter(units, { id: unit?.id ?? null, rent_monthly: filled(numbers.rentMonthly) ? numbers.rentMonthly : null, vacant });

  async function save() {
    if (!valid || busy) return;
    const body = { name: name.trim(), ...numbers, leaseKind: kind.trim() || null, leaseStart: start || null, nextRentRevision: revision || null, vacant };
    setBusy(true);
    try {
      await api(`/properties/${encodeURIComponent(property.id)}/rentals${unit ? `/${unit.id}` : ""}`, { method: unit ? "PATCH" : "POST", json: body });
      await refreshWealth(qc);
      toast.success(unit ? t("Enregistré") : t("Logement ajouté"));
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Enregistrement impossible"));
    } finally {
      setBusy(false);
    }
  }

  async function drop() {
    if (!unit) return;
    const question =
      units.length === 1
        ? t("Retirer « {nom} » ? C'est le dernier logement de ce bien : son loyer et son bail redeviennent ceux du bien.", { nom: unit.name })
        : t("Retirer « {nom} » ? Le loyer du bien est refait avec les logements qui restent. Si son locataire est seulement parti, note-le plutôt vacant.", { nom: unit.name });
    if (!(await ask(question, { action: t("Retirer##patrimoine"), danger: true }))) return;
    try {
      await api(`/properties/${encodeURIComponent(property.id)}/rentals/${unit.id}`, { method: "DELETE" });
      onClose();
      await refreshWealth(qc);
      toast.success(t("Logement retiré"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Retrait impossible##patrimoine"));
    }
  }

  return (
    <Sheet open onClose={onClose} title={unit ? t("Modifier le logement") : t("Ajouter un logement ou une chambre")}>
      <form
        className="space-y-3"
        data-rental-sheet
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {taking && <Hint>{t("Premier logement de ce bien : il reprend le loyer et le bail saisis sur le bien. Garde ce qui vaut pour ce logement, corrige son loyer, puis ajoute les autres.")}</Hint>}
        <Field label={t("Nom du logement ou de la chambre")} value={name} onChange={setName} text placeholder={t("Appartement du rez-de-chaussée, chambre 2…")} />
        {taken && (
          <p role="status" className="px-1 text-[13px] font-medium text-warn" data-rental-problem>
            {t("Un logement de ce bien porte déjà ce nom.")}
          </p>
        )}
        <Field label={t("Loyer par mois, hors charges")} value={rent} onChange={setRent} />
        <div className="card flex items-center justify-between gap-4 px-4 py-3">
          <span className="min-w-0">
            <span className="block text-[15px] font-medium">{t("Vacant en ce moment")}</span>
            <span className="block text-xs leading-relaxed text-muted">{t("Personne ne le loue : son loyer n'est pas compté dans celui du bien, et reste noté pour le jour où il est reloué.")}</span>
          </span>
          <Switch checked={vacant} onChange={setVacant} label={t("Vacant en ce moment")} />
        </div>
        <p className="px-1 text-[13px] font-medium text-ink" data-rental-after>
          {t("Loyer du bien après enregistrement : {montant} / mois", { montant: money(after) })}
        </p>
        <details className="card px-4 py-3" open={!!(kind || start || revision || deposit || surface)}>
          <summary className="cursor-pointer text-sm font-medium text-accent">{t("Le bail, le dépôt et la surface (facultatif)")}</summary>
          <div className="mt-3 space-y-2">
            <Field label={t("Type de bail")} value={kind} onChange={(v) => setKind(v.slice(0, 24))} text placeholder={t("Meublé, vide, étudiant, mobilité…")} />
            <div className="grid grid-cols-2 gap-2">
              <DateField label={t("Début du bail")} value={start} onChange={setStart} />
              <DateField label={t("Prochaine révision du loyer")} value={revision} onChange={setRevision} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label={t("Dépôt de garantie")} value={deposit} onChange={setDeposit} />
              <Field label={t("Surface (m²)")} value={surface} onChange={setSurface} />
            </div>
          </div>
        </details>
        <Hint>{t("Les charges restent celles du bien : elles se saisissent sur sa fiche, par « {modifier} ».", { modifier: t("Modifier") })}</Hint>
        <SheetActions>
          <button type="submit" disabled={!valid || busy} className={sheetSubmit}>
            {unit ? t("Enregistrer") : t("Ajouter")}
          </button>
        </SheetActions>
        {unit && (
          <button type="button" onClick={drop} className={remove}>
            <Trash2 size={15} /> {t("Retirer ce logement")}
          </button>
        )}
      </form>
    </Sheet>
  );
}

/** Ce qu'une ligne dit sous le nom d'un logement : son bail, depuis quand, sa surface. */
const underName = (u: RentalUnit) => [u.lease_kind, u.lease_start && t("depuis le {date}", { date: dateFr(u.lease_start) }), u.surface != null && `${Number(u.surface).toLocaleString(locale(), { maximumFractionDigits: 2 })} m²`].filter(Boolean).join(" · ");

/**
 * Le bloc de la fiche d'un bien. Avec des logements : leur liste, le loyer du bien qui en sort, et de quoi en ajouter
 * un. Sans logement, pour un bien qui peut se louer : une ligne discrète qui dit à quoi cela sert, et ouvre la feuille
 * du premier. `look` : la carte du téléphone, ou le panneau de la fiche sur ordinateur.
 */
export function RentalUnits({ d, look }: { d: PropertyDetail; look: "phone" | "desktop" }) {
  const units = d.rentals ?? [];
  // La feuille ouverte : un logement à corriger, « nouveau », ou rien.
  const [open, setOpen] = useState<RentalUnit | "nouveau" | null>(null);
  if (!takesUnits(d.property.kind)) return null;
  const desktop = look === "desktop";
  const totals = rentalTotals(units);
  const sheet = open && <RentalUnitSheet property={d.property} units={units} unit={open === "nouveau" ? null : open} onClose={() => setOpen(null)} />;
  if (!units.length)
    return (
      <div className={cn("flex items-center gap-1.5 px-1", desktop ? "text-[13px]" : "mt-2 text-sm")} data-rentals="aucun">
        <button type="button" onClick={() => setOpen("nouveau")} className="press inline-flex items-center gap-1.5 text-left font-medium text-accent">
          <DoorOpen size={15} className="shrink-0" /> {t("Loué en plusieurs logements ou chambres ?")}
        </button>
        <InfoTip text={about()} />
        {sheet}
      </div>
    );
  const title = (
    <span className="flex items-center gap-1.5">
      {t("Logements et chambres")}
      <InfoTip text={about()} />
    </span>
  );
  const count = [tn("{n} logement", "{n} logements", totals.count), totals.vacant > 0 && tn("{n} vacant", "{n} vacants", totals.vacant)].filter(Boolean).join(" · ");
  return (
    <div data-rentals={units.length}>
      {!desktop && (
        <div className="mb-1.5 mt-5 flex items-end justify-between gap-3 px-1">
          <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-ink">{title}</h2>
          <span className="text-xs text-muted">{count}</span>
        </div>
      )}
      <Card className={cn(!desktop && "divide-y divide-line")}>
        {desktop && (
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pb-1.5 pt-3.5">
            <h2 className="text-[13px] font-semibold">{title}</h2>
            <div className="text-[12px] text-muted">{count}</div>
          </div>
        )}
        {units.map((u) => (
          <button
            key={u.id}
            type="button"
            onClick={() => setOpen(u)}
            data-rental-unit={u.id}
            className={cn("group press flex w-full items-center justify-between gap-3 px-4 text-left hover:bg-bg", desktop ? "border-t border-line py-2 text-[13px]" : "py-2.5 text-sm")}
          >
            <span className="min-w-0">
              <span className={cn("block font-medium", desktop ? "text-[13.5px]" : "text-[15px]")}>{u.name}</span>
              {underName(u) && <span className="block text-xs text-muted">{underName(u)}</span>}
            </span>
            <span className="flex shrink-0 items-center gap-2">
              <span className="text-right">
                {u.vacant && <span className="chip chip-dashed text-[11.5px]">{t("Vacant")}</span>}
                <span className={cn("tnum block font-semibold", u.vacant && "font-normal text-muted")}>{u.rent_monthly != null ? t("{montant}/mois", { montant: money(u.rent_monthly) }) : "—"}</span>
              </span>
              <RowChevron />
            </span>
          </button>
        ))}
        <div className={cn("flex items-start justify-between gap-4 px-4", desktop ? "border-t border-line py-2 text-[13px]" : "py-2.5 text-sm")} data-rentals-total>
          <span className="text-muted">{t("Loyer du bien")}</span>
          <span className="min-w-0 text-right">
            <span className="tnum font-semibold">{t("{montant} / mois", { montant: money(totals.rent) })}</span>
            {totals.vacant > 0 && <span className="block text-[11.5px] leading-snug text-muted">{t("{montant} / mois si tout était loué", { montant: money(totals.potential) })}</span>}
          </span>
        </div>
        {units.length < UNITS_MAX && (
          <button type="button" onClick={() => setOpen("nouveau")} className={cn("press flex w-full items-center gap-1.5 px-4 text-left font-medium text-accent hover:bg-bg", desktop ? "border-t border-line py-2.5 text-[13px]" : "py-3 text-sm")} data-rental-add>
            <Plus size={15} /> {t("Ajouter un logement ou une chambre")}
          </button>
        )}
      </Card>
      {sheet}
    </div>
  );
}
