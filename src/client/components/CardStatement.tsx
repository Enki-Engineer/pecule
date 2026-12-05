import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, ChevronRight, CreditCard, TriangleAlert, X } from "lucide-react";
import { Link } from "react-router";
import { api, queryClient, useTransactionDetails, type CardStatement, type Transaction, type UpcomingStatement } from "../api.ts";
import { Amount, Card, Sheet, TxAmount } from "./ui.tsx";
import { Tile, TxLogo } from "./Logo.tsx";
import { useCardOutstanding, type CardRow } from "./CardOutstanding.tsx";
import { HoldsBox } from "./Holds.tsx";
import { cn } from "../cn.ts";
import { dateFr, dateLong, dateShort, money } from "../format.ts";
import { cardName } from "../../lib/card-statements.ts";
import { heldTotal } from "../../lib/holds.ts";
import { txTitle } from "../../lib/labels.ts";
import { t as tr, td, tn } from "../../lib/i18n.ts";

/*
 * La carte à débit différé dans « Opérations ». Le relevé déjà prélevé, dans la fiche de sa ligne : ce qu'il prélève
 * (combien d'achats, de quand à quand, dans quelles catégories, lesquels), et pourquoi il ne compte pas dans les
 * dépenses — ses achats y sont déjà, un par un. Dans la fiche d'un achat : le relevé avec lequel il est parti. En tête
 * de la liste : le prochain relevé de chaque carte, avec ses achats en attente — et, à part, ce que la banque a
 * autorisé sans l'avoir encore écrit (components/Holds.tsx). Le serveur fait les liens (src/server/card-statements.ts,
 * src/server/balance.ts) ; ici, rien n'est calculé.
 */

/** Catégories montrées avant « autres ». */
const TOP = 5;
type Categories = CardStatement["categories"];

/** Du premier au dernier jour d'achat, en toutes lettres. */
const span = (s: { from: string | null; to: string | null }) =>
  !s.from || !s.to ? null : s.from === s.to ? tr("le {jour}", { jour: dateLong(s.from) }) : tr("du {debut} au {fin}", { debut: dateLong(s.from), fin: dateLong(s.to) });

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

/** Ligne d'une catégorie choisie, ou d'un de ses achats : fond teinté et filet d'accent, comme une ligne choisie dans un tableau. */
const FOCUSED = "bg-accent-soft shadow-[inset_3px_0_0_var(--color-accent)]";
/** La ligne « autres catégories », choisie comme une catégorie. */
const REST = "autres";
const keyOf = (c: Categories[number]) => c.id ?? "aucune";

/**
 * Ce qu'on avait sous les yeux dans le contenu d'un relevé (catégorie choisie, achats dépliés), gardé le temps de
 * la page : on le retrouve en revenant d'un de ses achats.
 */
const kept = new Map<string, { focus: string | null; open: boolean }>();

/** Des achats par catégorie : les plus lourdes, puis les autres en une ligne. Un clic sur l'une met ses achats en avant. */
function ByCategory({ categories, focus, onPick }: { categories: Categories; focus: string | null; onPick: (key: string) => void }) {
  if (!categories.length) return null;
  const top = categories.slice(0, categories.length > TOP + 1 ? TOP : categories.length);
  const rest = categories.slice(top.length);
  const max = Math.max(...categories.map((c) => Math.abs(c.total)), 0.01);
  const row = (key: string) => ({
    type: "button" as const,
    onClick: () => onPick(key),
    "aria-pressed": focus === key,
    title: focus === key ? tr("Tout afficher") : tr("Voir ses achats"),
    className: cn("press block w-full px-4 py-1.5 text-left", focus === key && FOCUSED),
  });
  return (
    <div className="border-t border-line py-3" data-categories>
      <div className="mb-1 px-4 text-[12.5px] font-medium text-muted">{tr("Par catégorie")}</div>
      <ul>
        {top.map((c) => (
          <li key={keyOf(c)}>
            <button {...row(keyOf(c))}>
              <span className="flex items-baseline justify-between gap-3 text-[13.5px]">
                <span className={cn("min-w-0 truncate", !c.name && "font-medium text-warn")}>
                  {c.name ? td(c.name) : tr("À classer")}
                  <span className="text-muted"> · {c.count}</span>
                </span>
                <Amount value={c.total} className="shrink-0 font-medium" />
              </span>
              {/* Des dépenses seules : à l'encre, comme les graphiques qui ne montrent que ce qui sort. */}
              <span className="mt-1 block h-1 overflow-hidden rounded-full bg-line/70">
                <span className="block h-full rounded-full bg-ink/70" style={{ width: `${Math.round((Math.abs(c.total) / max) * 100)}%` }} />
              </span>
            </button>
          </li>
        ))}
        {rest.length > 0 && (
          <li>
            <button {...row(REST)}>
              <span className="flex items-baseline justify-between gap-3 text-[13.5px] text-muted">
                <span>{tn("{n} autre catégorie", "{n} autres catégories", rest.length)}</span>
                <Amount value={Math.round(rest.reduce((sum, c) => sum + c.total, 0) * 100) / 100} colored={false} className="shrink-0" />
              </span>
            </button>
          </li>
        )}
      </ul>
    </div>
  );
}

/** Bandeau de la catégorie choisie, en tête des achats : son nom, ce qu'elle pèse, et de quoi revoir toute la liste. */
function FocusBar({ name, count, total, onClear }: { name: string; count: number; total: number; onClear: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  // Les achats sont sous les catégories, souvent hors de la vue : le bandeau vient au milieu de la fiche — ses
  // premiers achats dessous, les catégories encore à portée dessus.
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [name]);
  return (
    <div ref={ref} className="flex scroll-mt-16 items-center gap-3 bg-accent-soft px-4 py-2.5 text-sm" data-focus>
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{tr("Dans « {nom} »", { nom: name })}</div>
        <div className="tnum truncate text-xs text-muted">
          {tn("{n} achat", "{n} achats", count)} · {money(total)}
        </div>
      </div>
      <button type="button" onClick={onClear} className="press flex shrink-0 items-center gap-1 text-xs font-medium text-accent">
        <X size={14} /> {tr("Tout afficher")}
      </button>
    </div>
  );
}

/**
 * Le contenu d'un relevé : ses achats par catégorie, puis un à un, tels que la liste des opérations les rend
 * (`path` : le filtre qui les désigne) — chacun s'ouvre comme une opération. Une catégorie choisie met ses achats en
 * avant : ils passent en tête, surlignés, les autres s'effacent. Les achats sont repliés d'abord, sauf `shown`.
 */
function Contents({ name, path, count, categories, shown = false, onOpen }: { name: string; path: string; count: number; categories: Categories; shown?: boolean; onOpen: (purchase: Transaction) => void }) {
  const [focus, setFocus] = useState<string | null>(() => kept.get(name)?.focus ?? null);
  const [open, setOpen] = useState(() => kept.get(name)?.open ?? shown);
  useEffect(() => {
    kept.set(name, { focus, open });
  }, [name, focus, open]);
  const purchases = useQuery({ queryKey: ["transactions", name], queryFn: () => api<{ transactions: Transaction[] }>(`/transactions?${path}&limit=500`), enabled: open && count > 0 });
  const rest = categories.slice(categories.length > TOP + 1 ? TOP : categories.length);
  // La catégorie choisie n'existe peut-être plus (un achat reclassé entre-temps) : rien n'est alors mis en avant.
  const chosen = focus === REST ? rest : categories.filter((c) => keyOf(c) === focus);
  const inFocus = chosen.some((c) => c.ids) ? new Set(chosen.flatMap((c) => c.ids ?? [])) : null;
  const pick = (key: string) => {
    setFocus((now) => (now === key ? null : key));
    setOpen(true);
  };
  // Jour d'achat d'abord : c'est l'ordre dans lequel on se souvient de ses achats ; ceux de la catégorie choisie en tête.
  const day = (p: Transaction) => p.purchase_date ?? p.booked_date ?? p.date;
  const list = [...(purchases.data?.transactions ?? [])].sort((a, b) => Number(!!inFocus?.has(b.id)) - Number(!!inFocus?.has(a.id)) || day(a).localeCompare(day(b)));
  return (
    <>
      <ByCategory categories={categories} focus={inFocus ? focus : null} onPick={pick} />
      {count > 0 && (
        <div className="border-t border-line">
          <button
            type="button"
            // Replier la liste rend aussi toutes les catégories : rien ne reste choisi hors de la vue.
            onClick={() => (open ? (setOpen(false), setFocus(null)) : setOpen(true))}
            aria-expanded={open}
            className="press flex w-full items-center justify-between px-4 py-3 text-left text-[15px]"
          >
            {open ? tr("Masquer les achats") : tn("Voir {n} achat", "Voir les {n} achats", count)}
            <ChevronDown size={18} className={cn("text-muted transition-transform", open && "rotate-180")} />
          </button>
          {open && (
            <div className="divide-y divide-line border-t border-line" data-purchases>
              {inFocus && (
                <FocusBar
                  name={focus === REST ? tn("{n} autre catégorie", "{n} autres catégories", rest.length) : chosen[0].name ? (td(chosen[0].name) ?? chosen[0].name) : tr("À classer")}
                  count={inFocus.size}
                  total={Math.round(chosen.reduce((sum, c) => sum + c.total, 0) * 100) / 100}
                  onClear={() => setFocus(null)}
                />
              )}
              {purchases.isPending && <div className="px-4 py-3 text-sm text-muted">{tr("Chargement…")}</div>}
              {list.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onOpen(p)}
                  data-in-focus={inFocus ? inFocus.has(p.id) : undefined}
                  className={cn("press flex w-full items-center gap-3 px-4 py-2.5 text-left", inFocus && (inFocus.has(p.id) ? FOCUSED : "text-muted"))}
                >
                  <span className={cn("flex shrink-0", inFocus && !inFocus.has(p.id) && "opacity-60")}>
                    <TxLogo t={p} size="sm" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-medium">{txTitle(p)}</span>
                    <span className="block truncate text-xs text-muted">
                      {dateShort(day(p))} ·{" "}
                      {p.split_count ? tr("Ventilée · {n} catégories", { n: p.split_count }) : p.category_name ? td(p.category_name) : <span className="font-medium text-warn">{tr("À classer")}</span>}
                    </span>
                  </span>
                  <TxAmount tx={p} colored={!inFocus || inFocus.has(p.id)} className="shrink-0 text-[14px] font-medium" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}

/**
 * Bloc « ce que prélève ce relevé » de la fiche d'un relevé de carte. `onOpen` ouvre un de ses achats ; `onFix`, donné
 * quand le relevé n'est pas rangé en mouvement entre comptes, le range.
 */
export function StatementBlock({ t, onOpen, onFix }: { t: Transaction; onOpen: (purchase: Transaction) => void; onFix?: () => void }) {
  const s = useTransactionDetails(t.id).data?.statement;
  if (!s) return null;
  if (!s.card)
    return (
      <Card className="mb-3 p-4 text-sm leading-snug text-muted">
        {tr("C'est le prélèvement mensuel d'une carte à débit différé : la banque y regroupe les achats du mois. Pécule ne retrouve pas les achats de cette carte, et ne peut pas dire ce que ce relevé contient.")} <More />
      </Card>
    );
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
                  "{n} achat daté de ce jour n'en fait pas partie : fait la veille de l'arrêté de la carte, il part avec le relevé suivant.",
                  "{n} achats datés de ce jour n'en font pas partie : faits la veille de l'arrêté de la carte, ils partent avec le relevé suivant.",
                  s.later,
                )}
              </li>
            )}
          </ul>
        </div>
        <Contents name={`statement:${t.id}`} path={`statement=${encodeURIComponent(t.id)}`} count={s.count} categories={s.categories} onOpen={onOpen} />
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
          {tr("Cet achat est daté du {date}, mais le relevé de ce jour-là ne le compte pas : fait la veille de l'arrêté de la carte, il part avec le relevé suivant.", { date: dateFr(link.date) })} <More />
        </p>
      </Card>
    );
  const id = link.id;
  // Un achat de la veille de l'arrêté peut porter un moment le jour d'un autre relevé : dire d'où vient le lien.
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
          {tr("Cet achat est daté du {date} : c'est le montant des relevés qui dit avec lequel il est parti.", { date: dateFr(booked) })} <More />
        </p>
      )}
    </Card>
  );
}

/**
 * Ce qui attend le prochain prélèvement d'une carte, sous son nom : « le 04/01/2027 · 5 achats en attente · compte »
 * (le jour d'abord : c'est lui qui reste quand la ligne est coupée). Les achats que la banque n'a encore qu'autorisés
 * sont comptés, et dits à part.
 */
const upcomingHint = (c: CardRow) =>
  [
    c.outstanding.debitDate ? tr("le {jour}", { jour: dateFr(c.outstanding.debitDate) }) : null,
    c.outstanding.count ? tn("{n} achat en attente", "{n} achats en attente", c.outstanding.count) : null,
    c.outstanding.held?.count ? tr("dont {n} en cours d'autorisation", { n: c.outstanding.held.count }) : null,
    c.debitAccountName,
  ]
    .filter(Boolean)
    .join(" · ");

/**
 * En tête de la liste des opérations : le prochain relevé de chaque carte à débit différé — ce qui sera prélevé, quand,
 * sur quel compte. Un clic ouvre ses achats en attente. La fiche ouverte est tenue par l'écran (`open`, `onToggle`) :
 * `onOpen` y ouvre un achat comme une opération, d'où l'on revient à la fiche par la flèche de son titre.
 */
export function UpcomingStatements({ open, onToggle, onOpen }: { open: string | null; onToggle: (cardId: string | null) => void; onOpen: (purchase: Transaction, cardId: string) => void }) {
  const cards = (useCardOutstanding().data?.cards ?? []).filter((c) => c.outstanding.amount < 0);
  if (!cards.length) return null;
  return (
    <section className="mb-4" data-upcoming>
      <h3 className="mb-1.5 px-1 text-sm font-semibold text-muted">{tr("À venir")}</h3>
      <Card className="divide-y divide-line overflow-hidden">
        {cards.map((c) => (
          <button key={c.accountId} type="button" onClick={() => onToggle(c.accountId)} className="press flex w-full items-center gap-3 px-4 py-3 text-left">
            <Tile>
              <CreditCard size={18} strokeWidth={2} />
            </Tile>
            <span className="min-w-0 flex-1">
              {/* Sous « À venir », le même titre qu'un relevé passé : le nom de la carte tient avant la coupe. */}
              <span className="block truncate text-[15px]">
                {tr("Relevé##carte")} · {cardName(c.name)}
              </span>
              <span className="block truncate text-xs text-muted">{upcomingHint(c)}</span>
            </span>
            <span className="chip chip-dashed tnum shrink-0 text-[14px]">{money(c.outstanding.amount)}</span>
          </button>
        ))}
      </Card>
      {open && <UpcomingSheet cardId={open} onClose={() => onToggle(null)} onOpen={(p) => onOpen(p, open)} />}
    </section>
  );
}

/** Quand les achats en attente compteront, et où ils seront prélevés. */
const whyUpcoming = (s: UpcomingStatement) => {
  if (!s.card.counted) return tr("Cette carte est hors de tes statistiques : ses achats ne comptent pas dans tes dépenses, et ce relevé non plus.");
  const where = { date: s.date ? dateFr(s.date) : "—", compte: s.account?.name ?? tr("ton compte##prélevé") };
  return s.basis === "achat"
    ? tr("Ces achats sont déjà comptés un par un dans tes dépenses, chacun dans sa catégorie, le jour de l'achat. Le {date}, la banque les prélèvera en une fois sur {compte} : ce relevé ne comptera pas une seconde fois.", where)
    : tr("Ces achats compteront dans tes dépenses le {date}, jour du prélèvement, chacun dans sa catégorie. Ce jour-là, la banque les prélèvera en une fois sur {compte} : le relevé lui-même ne comptera pas.", where);
};

/**
 * Fiche du prochain relevé d'une carte : ce qu'il prélèvera, ce que la banque n'a encore qu'autorisé — à part, dans son
 * encart —, puis ses achats en attente par catégorie et un à un.
 */
function UpcomingSheet({ cardId, onClose, onOpen }: { cardId: string; onClose: () => void; onOpen: (purchase: Transaction) => void }) {
  // Sous la clé du détail d'une opération : la répartition suit le classement d'un de ses achats.
  const detail = useQuery({ queryKey: ["transaction-details", "prochain", cardId], queryFn: () => api<UpcomingStatement>(`/cards/${encodeURIComponent(cardId)}/upcoming`) });
  const s = detail.data;
  const holds = s?.holds ?? [];
  const held = heldTotal(holds);
  return (
    <Sheet open onClose={onClose} title={tr("Prochain relevé")}>
      {!s ? (
        <div className="px-1 text-sm text-muted">{tr("Chargement…")}</div>
      ) : (
        <div data-upcoming-sheet>
          <Card className="mb-3 p-4">
            <div className="text-[15px] font-semibold">{tr("Relevé de la carte {nom}", { nom: cardName(s.card.name) })}</div>
            <div className="mt-3 flex items-end justify-between gap-3">
              <div className="text-sm text-muted">
                {s.date ? tr("sera prélevé le {date}", { date: dateFr(s.date) }) : tr("À venir")}
                {s.account && <div className="text-xs">{s.account.name}</div>}
              </div>
              <span className="chip chip-dashed tnum text-lg font-bold">{money(s.amount)}</span>
            </div>
            {held.count > 0 && (
              <p className="mt-2 text-right text-xs leading-snug text-muted" data-held>
                {tn("dont {montant} que ta banque a autorisé sans l'avoir encore écrit ({n} achat)", "dont {montant} que ta banque a autorisés sans les avoir encore écrits ({n} achats)", held.count, { montant: money(held.amount) })}
              </p>
            )}
          </Card>
          <HoldsBox holds={holds} account={false} className="mb-3" />
          <Card>
            <div className="p-4">
              <div className="text-[12.5px] font-medium text-muted">{tr("Ce que prélèvera ce relevé")}</div>
              <div className="mt-1 text-[15px] font-semibold">
                {tn("{n} achat par carte", "{n} achats par carte", s.count)}
                {span(s) && <span className="font-normal text-muted"> · {span(s)}</span>}
              </div>
              <p className="mt-2 text-sm leading-snug text-muted">
                {whyUpcoming(s)} <More />
              </p>
              <p className="mt-2 text-[13px] leading-snug text-muted">{tr("Son montant peut encore changer : chaque achat fait d'ici l'arrêté de la carte s'y ajoute.")}</p>
            </div>
            <Contents name={`upcoming:${cardId}`} path={`upcoming=${encodeURIComponent(cardId)}`} count={s.count} categories={s.categories} shown onOpen={onOpen} />
          </Card>
        </div>
      )}
    </Sheet>
  );
}
