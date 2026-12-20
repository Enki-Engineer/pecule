import { InfoTip } from "./ui.tsx";
import { cn } from "../cn.ts";
import { money } from "../format.ts";
import { chargeHead, chargeTip, shownCharge } from "../propertyTax.ts";
import { t } from "../../lib/i18n.ts";
import type { TaxCharge } from "../../lib/property-tax.ts";

/**
 * « À ta charge », en tête de la taxe foncière d'un bien : ce que le membre en paie — le montant de la dernière
 * taxe connue, à défaut sa part —, d'où cela vient, et la bulle qui l'explique à qui n'est pas du métier. La même
 * ligne sur téléphone et sur ordinateur ; `className` lui donne les marges de la carte qui la porte.
 */
export function ChargeRow({ charge, last, className }: { charge: TaxCharge; last?: { year: number; mine?: number | null } | null; className?: string }) {
  const head = chargeHead(charge, last);
  return (
    <div data-charge={charge.basis} className={cn("flex items-start justify-between gap-4", className)}>
      <span className="flex shrink-0 items-center gap-1.5 text-muted">
        {t("À ta charge")}
        <InfoTip text={chargeTip(charge)} />
      </span>
      <span className="min-w-0 text-right">
        <span className="tnum font-semibold">{head.value}</span>
        {head.note && <span className="block text-[11.5px] leading-snug text-muted">{head.note}</span>}
      </span>
    </div>
  );
}

/**
 * La cellule « À ta charge » d'une ligne de taxe, sur l'écran Impôts : ce que le membre en paie, et la bulle qui dit
 * pourquoi quand ce n'est pas le montant de l'avis. Un bien entier à soi y montre le montant entier, sans bulle.
 */
export function ChargeCell({ tax }: { tax: { total: number | null; mine?: number | null; charge?: TaxCharge } }) {
  const c = shownCharge(tax.charge);
  // Sans bulle, la place de la pastille reste : les montants de la colonne s'alignent d'une ligne à l'autre.
  if (!c)
    return (
      <span className="inline-flex items-center justify-end gap-1.5">
        <span className="tnum">{money(tax.total)}</span>
        <span className="size-4 shrink-0" aria-hidden />
      </span>
    );
  return (
    <span data-charge={c.basis} className="inline-flex items-center justify-end gap-1.5">
      <span className="tnum">{c.rate <= 0 ? t("Rien##taxe") : money(tax.mine ?? null)}</span>
      <InfoTip text={chargeTip(c)} />
    </span>
  );
}
