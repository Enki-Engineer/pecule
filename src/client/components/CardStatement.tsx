import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, ChevronRight, CreditCard, TriangleAlert } from "lucide-react";
import { Link } from "react-router";
import { api, queryClient, useTransactionDetails, type CardStatement, type Transaction } from "../api.ts";
import { Amount, Card, TxAmount } from "./ui.tsx";
import { TxLogo } from "./Logo.tsx";
import { cn } from "../cn.ts";
import { dateFr, dateLong, dateShort, money } from "../format.ts";
import { cardName } from "../txInfo.ts";
import { txTitle } from "../../lib/labels.ts";
import { t as tr, td, tn } from "../../lib/i18n.ts";

/*
 * Le relevé d'une carte à débit différé, dans la fiche d'une opération : ce qu'il prélève (combien d'achats, de quand
 * à quand, dans quelles catégories, lesquels), et pourquoi il ne compte pas dans les dépenses — ses achats y sont
 * déjà, un par un. Dans la fiche d'un achat par carte : le relevé avec lequel il est parti. Le serveur fait le lien
 * (src/server/card-statements.ts) ; ici, rien n'est calculé.
 */

/** Catégories montrées avant « autres ». */
const TOP = 5;

/** Les achats d'un relevé, tels que la liste des opérations les rend : chacun s'ouvre comme une opération. */
const useStatementPurchases = (id: string, enabled: boolean) =>
  useQuery({ queryKey: ["transactions", "statement", id], queryFn: () => api<{ transactions: Transaction[] }>(`/transactions?statement=${encodeURIComponent(id)}&limit=500`), enabled });

/** Du premier au dernier jour d'achat, en toutes lettres. */
const span = (s: CardStatement) => (!s.from || !s.to ? null : s.from === s.to ? tr("le {jour}", { jour: dateLong(s.from) }) : tr("du {debut} au {fin}", { debut: dateLong(s.from), fin: dateLong(s.to) }));

/** Pourquoi le relevé ne compte pas : ses achats comptent déjà, au jour que le foyer a retenu. */
const why = (s: CardStatement) =>
  !s.card?.counted
    ? tr("Cette carte est hors de tes statistiques : ses achats ne comptent pas dans tes dépenses, et ce relevé non plus.")
    : s.basis === "achat"
      ? tr("Ils sont déjà comptés un par un dans tes dépenses, chacun dans sa catégorie, le jour de l'achat. Ce relevé ne fait que les prélever en une fois sur le compte : il ne compte pas une seconde fois.")
      : tr("Ils sont déjà comptés un par un dans tes dépenses, chacun dans sa catégorie, le jour de ce prélèvement. Ce relevé ne fait que les prélever en une fois sur le compte : il ne compte pas une seconde fois.");

const More = () => (
  <Link to="/manuel/carte-debit-differe" className="font-medium text-accent">
    {tr("En savoir plus")}
  </Link>
);

/**
 * Bloc « ce que prélève ce relevé » de la fiche d'un relevé de carte. `onOpen` ouvre un de ses achats ; `onFix`, donné
 * quand le relevé n'est pas rangé en mouvement entre comptes, le range.
 */
export function StatementBlock({ t, onOpen, onFix }: { t: Transaction; onOpen: (purchase: Transaction) => void; onFix?: () => void }) {
  const s = useTransactionDetails(t.id).data?.statement;
  const [open, setOpen] = useState(false);
  const purchases = useStatementPurchases(t.id, open && !!s?.count);
  if (!s) return null;
  if (!s.card)
    return (
      <Card className="mb-3 p-4 text-sm leading-snug text-muted">
        {tr("C'est le prélèvement mensuel d'une carte à débit différé : la banque y regroupe les achats du mois. Pécule ne retrouve pas les achats de cette carte, et ne peut pas dire ce que ce relevé contient.")} <More />
      </Card>
    );
  const top = s.categories.slice(0, s.categories.length > TOP + 1 ? TOP : s.categories.length);
  const rest = s.categories.slice(top.length);
  const max = Math.max(...s.categories.map((c) => Math.abs(c.total)), 0.01);
  // Jour d'achat d'abord : c'est l'ordre dans lequel on se souvient de ses achats.
  const list = [...(purchases.data?.transactions ?? [])].sort((a, b) => (a.purchase_date ?? a.booked_date ?? a.date).localeCompare(b.purchase_date ?? b.booked_date ?? b.date));
  return (
    <section className="mb-3" data-statement>
      {onFix && s.card.counted && (
        <Card className="mb-2 p-4">
          <div className="flex items-start gap-2 text-sm leading-snug">
            <TriangleAlert size={16} className="mt-0.5 shrink-0 text-warn" />
            <p>{tr("Ce relevé n'est pas rangé en mouvement entre comptes : il compte comme une dépense, en plus de ses achats.")}</p>
          </div>
          <button type="button" onClick={onFix} className="press mt-3 w-full rounded-xl bg-accent py-2.5 text-sm font-semibold text-white">
            {tr("Le ranger en mouvement entre comptes")}
          </button>
        </Card>
      )}
      <Card>
        <div className="p-4">
          <div className="text-[12.5px] font-medium text-muted">{tr("Ce que prélève ce relevé")}</div>
          <div className="mt-1 text-[15px] font-semibold">
            {tn("{n} achat par carte", "{n} achats par carte", s.count)}
            {span(s) && <span className="font-normal text-muted"> · {span(s)}</span>}
          </div>
          <p className="mt-2 text-sm leading-snug text-muted">
            {why(s)} <More />
          </p>
          <ul className="mt-3 space-y-1.5 text-[13px] leading-snug">
            {s.gap === 0 ? (
              <li className="flex items-start gap-2 text-muted">
                <Check size={15} className="mt-0.5 shrink-0 text-accent" />
                {tr("Le compte y est : la somme des achats égale le relevé.")}
              </li>
            ) : (
              <li className="flex items-start gap-2">
                <TriangleAlert size={15} className="mt-0.5 shrink-0 text-warn" />
                {tr("Écart de {montant} entre ce relevé et les achats que Pécule connaît de cette carte : un achat manque, ou figure en trop.", { montant: money(Math.abs(s.gap)) })}
              </li>
            )}
            {s.lines > 1 && <li className="pl-[23px] text-muted">{tr("La banque a écrit ce relevé en deux lignes, les remboursements à part : {montant} en tout.", { montant: money(s.total) })}</li>}
            {s.later > 0 && (
              <li className="pl-[23px] text-muted">
                {tn(
                  "{n} achat que la banque date du même jour n'en fait pas partie : fait la veille de l'arrêté de la carte, il part avec le relevé suivant.",
                  "{n} achats que la banque date du même jour n'en font pas partie : faits la veille de l'arrêté de la carte, ils partent avec le relevé suivant.",
                  s.later,
                )}
              </li>
            )}
          </ul>
        </div>
        {s.categories.length > 0 && (
          <div className="border-t border-line px-4 py-3">
            <div className="mb-2 text-[12.5px] font-medium text-muted">{tr("Par catégorie")}</div>
            <ul className="space-y-2">
              {top.map((c) => (
                <li key={c.id ?? "aucune"}>
                  <div className="flex items-baseline justify-between gap-3 text-[13.5px]">
                    <span className={cn("min-w-0 truncate", !c.name && "font-medium text-warn")}>
                      {c.name ? td(c.name) : tr("À classer")}
                      <span className="text-muted"> · {c.count}</span>
                    </span>
                    <Amount value={c.total} className="shrink-0 font-medium" />
                  </div>
                  {/* Des dépenses seules : à l'encre, comme les graphiques qui ne montrent que ce qui sort. */}
                  <div className="mt-1 h-1 overflow-hidden rounded-full bg-line/70">
                    <div className="h-full rounded-full bg-ink/70" style={{ width: `${Math.round((Math.abs(c.total) / max) * 100)}%` }} />
                  </div>
                </li>
              ))}
              {rest.length > 0 && (
                <li className="flex items-baseline justify-between gap-3 text-[13.5px] text-muted">
                  <span>{tn("{n} autre catégorie", "{n} autres catégories", rest.length)}</span>
                  <Amount value={Math.round(rest.reduce((sum, c) => sum + c.total, 0) * 100) / 100} colored={false} className="shrink-0" />
                </li>
              )}
            </ul>
          </div>
        )}
        {s.count > 0 && (
          <div className="border-t border-line">
            <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="press flex w-full items-center justify-between px-4 py-3 text-left text-[15px]">
              {open ? tr("Masquer les achats") : tn("Voir {n} achat", "Voir les {n} achats", s.count)}
              <ChevronDown size={18} className={cn("text-muted transition-transform", open && "rotate-180")} />
            </button>
            {open && (
              <div className="divide-y divide-line border-t border-line">
                {purchases.isPending && <div className="px-4 py-3 text-sm text-muted">{tr("Chargement…")}</div>}
                {list.map((p) => (
                  <button key={p.id} type="button" onClick={() => onOpen(p)} className="press flex w-full items-center gap-3 px-4 py-2.5 text-left">
                    <TxLogo t={p} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-medium">{txTitle(p)}</span>
                      <span className="block truncate text-xs text-muted">
                        {dateShort(p.purchase_date ?? p.booked_date ?? p.date)} ·{" "}
                        {p.split_count ? tr("Ventilée · {n} catégories", { n: p.split_count }) : p.category_name ? td(p.category_name) : <span className="font-medium text-warn">{tr("À classer")}</span>}
                      </span>
                    </span>
                    <TxAmount tx={p} className="shrink-0 text-[14px] font-medium" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </Card>
    </section>
  );
}

/** Dans la fiche d'un achat par carte : le relevé avec lequel il est parti, qui s'ouvre d'un geste. */
export function InStatement({ t, onOpen }: { t: Transaction; onOpen: (statement: Transaction) => void }) {
  const link = useTransactionDetails(t.id).data?.inStatement;
  if (!link) return null;
  if (!link.id)
    return (
      <Card className="mb-3 flex items-start gap-2 p-4 text-sm leading-snug text-muted">
        <CreditCard size={16} className="mt-0.5 shrink-0" />
        <p>
          {tr("La banque date cet achat du {date}, mais le relevé de ce jour-là ne le compte pas : fait la veille de l'arrêté de la carte, il part avec le relevé suivant.", { date: dateFr(link.date) })} <More />
        </p>
      </Card>
    );
  const id = link.id;
  // Un achat de la veille de l'arrêté porte, à la banque, le jour du relevé d'avant : dire d'où vient le lien.
  const booked = (t.booked_date ?? t.date).slice(0, 10);
  const moved = Math.abs(Date.parse(`${booked}T12:00:00Z`) - Date.parse(`${link.date}T12:00:00Z`)) > 5 * 86_400_000;
  // Le relevé s'ouvre comme n'importe quelle opération : la liste le rend par son identifiant.
  const open = async () => {
    const found = await queryClient.fetchQuery({ queryKey: ["transactions", "une", id], queryFn: () => api<{ transactions: Transaction[] }>(`/transactions?id=${encodeURIComponent(id)}`) });
    if (found.transactions[0]) onOpen(found.transactions[0]);
  };
  return (
    <Card className="mb-3">
      <button type="button" onClick={open} className="press flex w-full items-center gap-3 px-4 py-3 text-left">
        <CreditCard size={17} className="shrink-0 text-accent" />
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-medium">{tr("Prélevé le {date} avec le relevé de la carte", { date: dateFr(link.date) })}</span>
          <span className="block truncate text-xs text-muted">
            {cardName(link.card)}
            {link.total != null && ` · ${money(link.total)}`}
          </span>
        </span>
        <ChevronRight size={17} className="shrink-0 text-muted" />
      </button>
      {moved && (
        <p className="border-t border-line px-4 py-2.5 text-xs leading-snug text-muted">
          {tr("La banque date cet achat du {date} : c'est le montant des relevés qui dit avec lequel il est parti.", { date: dateFr(booked) })} <More />
        </p>
      )}
    </Card>
  );
}
