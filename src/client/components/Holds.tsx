import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Hourglass } from "lucide-react";
import { Link } from "react-router";
import { api, type Hold } from "../api.ts";
import { InfoTip } from "./ui.tsx";
import { BrandLogo } from "./Logo.tsx";
import { cn } from "../cn.ts";
import { dateLong, money, moneyIn } from "../format.ts";
import { cardName } from "../../lib/card-statements.ts";
import { heldTotal } from "../../lib/holds.ts";
import { displayLabel } from "../../lib/labels.ts";
import { t, tn } from "../../lib/i18n.ts";

/*
 * Autorisations en cours : les paiements que la banque a autorisés sans les avoir encore écrits — un achat par carte
 * du jour, d'ordinaire. Ce ne sont pas des opérations : elles n'ont ni catégorie ni fiche, ne comptent pas dans les
 * dépenses, et s'effacent quand la banque écrit l'achat. Elles ont donc leur encart, en pointillé comme tout ce qui
 * est attendu, et leur icône — jamais une ligne mêlée aux opérations. Le serveur les lit (src/server/holds.ts) ; ici,
 * rien n'est calculé que leur somme.
 */

/** Les autorisations en cours des comptes et des cartes du membre. */
export const useHolds = () => useQuery({ queryKey: ["bank", "holds"], queryFn: () => api<{ holds: Hold[] }>("/holds"), staleTime: 10 * 60_000 });

/** Lignes montrées d'emblée ; les suivantes se déplient. */
const FIRST = 3;

/** « aujourd'hui », « hier », sinon le jour en toutes lettres : une autorisation ne date que de quelques jours. */
function boughtDay(day: string): string {
  const today = new Date().toLocaleDateString("sv-SE");
  const yesterday = new Date(Date.now() - 86_400_000).toLocaleDateString("sv-SE");
  return day === today ? t("aujourd'hui") : day === yesterday ? t("hier") : dateLong(day);
}

/** Ce qu'une autorisation dit sous son enseigne : son jour, son lieu, et — hors de la fiche d'une carte — ce qui la porte. */
const hint = (h: Hold, account: boolean) =>
  [h.bought ? boughtDay(h.bought) : null, h.place, account ? (h.card ? cardName(h.account) : h.account) : null, h.original ? moneyIn(h.original.amount, h.original.currency) : null].filter(Boolean).join(" · ");

/**
 * L'encart des autorisations en cours. `account` : dire sous chaque ligne le compte ou la carte qui la porte (faux
 * dans la fiche d'une carte, où toutes sont les siennes). Rien n'est rendu sans autorisation. Posé ailleurs que sur
 * la liste des opérations (la fiche d'une facture que l'une d'elles paie), il prend le titre, la phrase et la bulle
 * de l'endroit (`title`, `note`, `tip`) ; `total` : faux quand la somme est déjà écrite juste au-dessus.
 */
export function HoldsBox({
  holds,
  account = true,
  className,
  title = t("Autorisations en cours"),
  note = t("Pas encore écrites par ta banque : elles deviendront des opérations d'ici quelques jours, et leur montant peut encore changer."),
  tip = t("Ta banque a autorisé ces paiements sans les avoir encore écrits sur ton compte. Tant qu'ils ne le sont pas, Pécule ne les classe pas et ne les compte pas dans tes dépenses ; l'encours d'une carte à débit différé, lui, les comprend déjà."),
  total: summed = true,
}: {
  holds: Hold[];
  account?: boolean;
  className?: string;
  title?: string;
  note?: string;
  tip?: string;
  total?: boolean;
}) {
  const [all, setAll] = useState(false);
  if (!holds.length) return null;
  const total = heldTotal(holds);
  const more = holds.length - FIRST;
  // Une seule ligne de plus ne vaut pas un bouton : elle est montrée.
  const shown = all || more <= 1 ? holds : holds.slice(0, FIRST);
  return (
    <section className={cn("hold-box @container", className)} data-holds>
      {/* Étroit (téléphone) : la phrase passe sous l'icône et prend toute la largeur ; large : elle reste sous le titre. */}
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 pt-3.5 @[36rem]:gap-y-0.5">
        <span className="hold-tile grid size-10 shrink-0 place-items-center rounded-xl text-muted @[36rem]:row-span-2 @[36rem]:self-start" aria-hidden>
          <Hourglass size={18} strokeWidth={2} />
        </span>
        <div className="flex min-w-0 items-center gap-1.5">
          <h3 className="min-w-0 text-[15px] font-semibold leading-snug">{title}</h3>
          <InfoTip text={tip} />
        </div>
        {summed ? (
          <span className="chip chip-dashed tnum text-[14px]" data-holds-total>
            {money(total.amount)}
          </span>
        ) : (
          <span />
        )}
        <p className="col-span-3 text-[12.5px] leading-snug text-muted @[36rem]:col-span-2 @[36rem]:col-start-2">
          {note}{" "}
          <Link to="/manuel/autorisations-en-cours" className="font-medium text-accent">
            {t("En savoir plus")}
          </Link>
        </p>
      </div>
      <ul className="mt-2.5 divide-y divide-line/70 border-t border-dashed border-muted/30">
        {shown.map((h) => (
          <li key={h.id} className="flex items-center gap-3 px-4 py-2.5" data-hold>
            <BrandLogo texts={[h.label]} icon={Hourglass} size="md" tone="neutral" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14.5px] font-medium">{displayLabel(h.label)}</span>
              <span className="block truncate text-xs text-muted">{hint(h, account)}</span>
            </span>
            <span className="tnum shrink-0 text-[14.5px] text-muted">{money(h.amount)}</span>
          </li>
        ))}
      </ul>
      {more > 1 && (
        <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all} className="press flex w-full items-center justify-between border-t border-dashed border-muted/30 px-4 py-2.5 text-left text-[14px] text-muted">
          {all ? t("Réduire la liste") : tn("Voir {n} autre autorisation", "Voir les {n} autres autorisations", more)}
          <ChevronDown size={17} className={cn("transition-transform", all && "rotate-180")} />
        </button>
      )}
    </section>
  );
}

/**
 * En tête de la liste des opérations, sous « À venir » : ce que la banque a autorisé sur les comptes et les cartes du
 * membre et n'a pas encore écrit. C'est la réponse à « je ne vois pas mon achat d'aujourd'hui ».
 */
export function PendingHolds() {
  const holds = useHolds().data?.holds ?? [];
  return <HoldsBox holds={holds} className="mb-4" />;
}
