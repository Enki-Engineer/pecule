import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Area, AreaChart, CartesianGrid, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, ArrowDownLeft, CalendarCheck, Clock, CreditCard, Hourglass, Repeat, Settings2, ShieldCheck } from "lucide-react";
import { Card, ErrorBox, PageHeader, Spinner } from "../components/ui.tsx";
import { categoryIcon, LogoImg, Tile } from "../components/Logo.tsx";
import { NoAccounts } from "../components/NoAccounts.tsx";
import { NATURE_ICONS, NATURE_SHORT } from "../natureIcons.ts";
import { useBalanceAlert, type AccountForecast } from "../api-balance.ts";
import { useBrandsVersion } from "../api-brands.ts";
import { dateLong, kMoney, money } from "../format.ts";
import { isDiscreet } from "../discret.ts";
import { cn } from "../cn.ts";
import { brandInitials, brandOf } from "../../lib/brands.ts";
import { movementDays, movementTotals, type BalancePoint, type Movement, type MovementDay } from "../../lib/balance.ts";
import type { Nature } from "../../lib/nature.ts";
import { locale, t, td, tn } from "../../lib/i18n.ts";

/*
 * Soldes à venir : ce que la prévision dit de chaque compte (src/server/balance.ts). Pour chacun : le solde du
 * jour, la courbe du solde prévu avec la ligne de son seuil, ce qu'il manquerait pour rester au-dessus, ce qui sort
 * et ce qui entre en tout, et l'échéancier des mouvements attendus — un jour après l'autre sur un fil, chaque
 * mouvement avec sa marque ou l'icône de sa catégorie, le solde à la fin de chaque jour. Sur un écran large la courbe
 * reste à gauche pendant qu'on lit l'échéancier, et le jour survolé s'y montre. Les comptes signalés viennent en
 * premier ; `?compte=` amène sur un compte (bandeau d'alerte, notification). Le réglage de l'alerte est à un bouton,
 * en haut.
 */

const signed = (n: number, round = false) => `${n > 0 && !isDiscreet() ? "+" : ""}${money(n, round)}`;
const cap = (s: string) => s.charAt(0).toLocaleUpperCase(locale()) + s.slice(1);
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
/** « demain », « dans 3 jours » : écrit par le navigateur dans la langue du membre. */
const inDays = (n: number) => new Intl.RelativeTimeFormat(locale(), { numeric: "auto" }).format(n, "day");
const k = (n: number) => (Math.abs(n) >= 10_000 ? kMoney(n, 0) : Math.abs(n) >= 1000 ? kMoney(n, 1) : money(n, true));
const shortDay = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(locale(), { day: "numeric", month: "short" });
const weekDay = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(locale(), { weekday: "short", day: "numeric", month: "long" });

/** Rang d'un compte dans la page : signalé, puis surveillé, puis écarté. */
const rank = (a: AccountForecast) => (a.watched && a.low ? 0 : a.watched ? 1 : 2);

export function Balances() {
  const q = useBalanceAlert();
  const [params] = useSearchParams();
  const wanted = params.get("compte");
  const accounts = useMemo(() => [...(q.data?.accounts ?? [])].sort((a, b) => rank(a) - rank(b)), [q.data]);
  const flagged = accounts.filter((a) => rank(a) === 0).length;
  const settings = (
    <Link to="/reglages/notifications#solde" viewTransition className="press flex shrink-0 items-center gap-2 rounded-full bg-card px-4 py-2.5 text-sm font-semibold text-ink shadow-[0_1px_2px_rgb(20_20_19/0.1)]">
      <Settings2 size={16} /> {t("Régler l'alerte")}
    </Link>
  );
  return (
    <>
      <PageHeader title={t("Soldes à venir")} subtitle={q.data ? tn("Ce qui est attendu sur tes comptes, {n} jour à l'avance", "Ce qui est attendu sur tes comptes, {n} jours à l'avance", q.data.horizon) : undefined} right={settings} />
      {q.error && <ErrorBox error={q.error} />}
      {!q.data ? (
        <Spinner />
      ) : !accounts.length ? (
        <NoAccounts title={t("Aucun compte à suivre pour l'instant")}>{t("Cet écran annonce ce qui est attendu sur tes comptes — prélèvements, salaire, cartes à débit différé — et te prévient avant un solde trop bas. Il lui faut un compte.")}</NoAccounts>
      ) : (
        <div className="space-y-4">
          <Card className={cn("flex items-start gap-3 p-4 text-[14.5px]", flagged ? "text-warn" : "text-pos")}>
            {flagged ? <AlertTriangle size={18} className="mt-0.5 shrink-0" /> : <ShieldCheck size={18} className="mt-0.5 shrink-0" />}
            <span className="font-medium">
              {!q.data.rule.enabled
                ? t("La surveillance des soldes est coupée : aucun compte n'est signalé.")
                : flagged
                  ? tn("{n} compte est sous son seuil, ou y passerait dans les {jours} jours.", "{n} comptes sont sous leur seuil, ou y passeraient dans les {jours} jours.", flagged, { jours: q.data.rule.days })
                  : t("Aucun compte surveillé ne passe sous son seuil dans les {jours} jours.", { jours: q.data.rule.days })}
            </span>
          </Card>
          {accounts.map((a) => (
            <AccountCard key={a.id} a={a} today={q.data.today} focus={a.id === wanted} />
          ))}
          <p className="px-1 text-[12.5px] leading-relaxed text-muted">
            {t(
              "Comment c'est calculé : le solde du jour, puis ce qui est attendu sur ce compte, en entrées comme en sorties — ce qui y revient chaque mois (prélèvements, virements, salaire) et le relevé d'une carte à débit différé. Un prélèvement dont le jour habituel est passé depuis peu est compté dès aujourd'hui. Les achats du quotidien ne sont pas devinés : c'est une estimation, à lire comme « au mieux ».",
            )}
          </p>
        </div>
      )}
    </>
  );
}

function AccountCard({ a, today, focus }: { a: AccountForecast; today: string; focus: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  // Arrivée depuis un bandeau ou une notification : le compte demandé vient sous les yeux.
  useEffect(() => {
    if (focus) ref.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [focus]);
  // Le jour que l'échéancier désigne (survol) : il se montre sur la courbe.
  const [hot, setHot] = useState<string | null>(null);
  const days = useMemo(() => movementDays(a.balance, a.movements, today), [a, today]);
  const byDay = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);
  const totals = useMemo(() => movementTotals(a.movements), [a]);
  const under = a.balance < a.threshold;
  const flagged = a.watched && !!a.low;
  const shortfall = a.min && a.min.balance < a.threshold ? a.threshold - a.min.balance : 0;
  // Le point de la courbe : le plus bas des jours à venir, quand il est sous le solde du jour.
  const lowest = a.min && a.min.balance < a.balance ? a.min : null;
  const end = a.points.at(-1);
  const hotPoint = hot ? a.points.find((p) => p.date === hot) : undefined;
  return (
    <div ref={ref} className="scroll-mt-20" data-forecast={a.id}>
      <Card className={cn("@container p-5", focus && "sel-swap")}>
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <div className="min-w-0">
            <h2 className="truncate text-[19px] font-semibold tracking-[-0.01em]">{a.name}</h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[12.5px]">
              {!a.watched ? (
                <span className="chip">{t("non surveillé")}</span>
              ) : (
                <>
                  <span className="chip tnum">{t("seuil à {montant}", { montant: money(a.threshold, true) })}</span>
                  {flagged ? (
                    <span className="chip chip-warn">
                      <AlertTriangle size={12} />
                      {under ? t("sous le seuil") : t("{montant} le {date}", { montant: money(a.low!.balance, true), date: dateLong(a.low!.date) })}
                    </span>
                  ) : (
                    <span className="chip chip-pos">{t("au-dessus du seuil")}</span>
                  )}
                </>
              )}
            </div>
          </div>
          <div className="text-right">
            <div className="text-[13px] text-muted">{t("Aujourd'hui")}</div>
            <div className={cn("figure text-[28px]", a.balance < 0 && "text-neg")}>{money(a.balance)}</div>
          </div>
        </div>

        {a.watched && shortfall > 0 && (
          <div className="mt-4 flex items-start gap-2 rounded-xl bg-warn/10 px-3 py-2 text-[13.5px] font-medium text-warn">
            <AlertTriangle size={16} className="mt-px shrink-0" />
            <span>
              {a.low?.cause && !under ? t("Passerait à {montant} le {date}, après {cause}.", { montant: money(a.low.balance, true), date: dateLong(a.low.date), cause: a.low.cause.name }) + " " : ""}
              {t("Pour rester au-dessus du seuil, il manquerait {montant} au plus bas, le {date}.", { montant: money(shortfall, true), date: dateLong(a.min!.date) })}
            </span>
          </div>
        )}

        {/* Écran large : la courbe à gauche, qui reste sous les yeux, l'échéancier à droite. Sinon l'une sous l'autre. */}
        <div className="mt-4 grid gap-x-8 gap-y-5 @3xl:grid-cols-[minmax(0,11fr)_minmax(0,10fr)]">
          <div className="min-w-0 @3xl:sticky @3xl:top-[calc(var(--shell-top)+1rem)] @3xl:self-start">
            <div className="h-44 @3xl:h-56">
              <ResponsiveContainer>
                <AreaChart data={a.points} margin={{ left: 0, right: 12, top: 8, bottom: 0 }}>
                  <defs>
                    <linearGradient id={`solde-${a.id}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--color-accent)" stopOpacity={0.22} />
                      <stop offset="100%" stopColor="var(--color-accent)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="var(--color-line)" />
                  <XAxis dataKey="date" tickLine={false} axisLine={false} interval={6} tickFormatter={shortDay} />
                  <YAxis tickLine={false} axisLine={false} width={58} tickFormatter={k} domain={[(min: number) => Math.min(min, a.watched ? a.threshold : min), "auto"]} />
                  <Tooltip content={({ active, payload }) => <CurveTip active={active} point={payload?.[0]?.payload as BalancePoint | undefined} byDay={byDay} />} cursor={{ stroke: "var(--color-muted)", strokeDasharray: "3 3" }} />
                  {a.watched && <ReferenceLine y={a.threshold} stroke="var(--color-warn)" strokeDasharray="5 4" strokeWidth={1.5} />}
                  {hotPoint && <ReferenceLine x={hotPoint.date} stroke="var(--color-accent)" strokeOpacity={0.45} />}
                  <Area type="stepAfter" dataKey="balance" stroke="var(--color-accent)" strokeWidth={2.25} fill={`url(#solde-${a.id})`} isAnimationActive={false} />
                  {lowest && <ReferenceDot x={lowest.date} y={lowest.balance} r={5} fill={flagged ? "var(--color-warn)" : "var(--color-accent)"} stroke="var(--color-card)" strokeWidth={2} />}
                  {hotPoint && hotPoint.date !== lowest?.date && <ReferenceDot x={hotPoint.date} y={hotPoint.balance} r={4.5} fill="var(--color-card)" stroke="var(--color-accent)" strokeWidth={2.25} />}
                </AreaChart>
              </ResponsiveContainer>
            </div>
            {a.watched && <div className="mt-1 text-[12px] text-muted">{t("En pointillé : le seuil. Le point : le plus bas des jours à venir.")}</div>}
            {!!days.length && end && <Totals a={a} totals={totals} end={end} />}
          </div>
          <Schedule a={a} days={days} today={today} lowest={lowest} hot={hot} onHot={setHot} />
        </div>
      </Card>
    </div>
  );
}

/** Ce qui sort, ce qui entre, et où cela mène : le solde au dernier jour de la prévision. */
function Totals({ a, totals, end }: { a: AccountForecast; totals: { out: number; in: number }; end: BalancePoint }) {
  const tile = "rounded-xl bg-bg px-3 py-2";
  const label = "text-[12px] text-muted";
  const value = "figure mt-0.5 text-[17px]";
  return (
    <dl className="mt-4 grid grid-cols-2 gap-2 @md:grid-cols-3" data-totals>
      <div className={tile}>
        <dt className={label}>{t("Sorties")}</dt>
        <dd className={value}>{money(totals.out, true)}</dd>
      </div>
      <div className={tile}>
        <dt className={label}>{t("Entrées")}</dt>
        <dd className={cn(value, totals.in > 0 && !isDiscreet() && "text-pos")}>{signed(totals.in, true)}</dd>
      </div>
      {/* Écran étroit : le solde d'arrivée tient la largeur, sous les deux autres, comme le résultat d'un calcul. */}
      <div className={cn(tile, "col-span-2 flex items-baseline justify-between gap-3 @md:col-span-1 @md:block")}>
        <dt className={label}>{t("Solde le {date}", { date: shortDay(end.date) })}</dt>
        <dd className={cn(value, a.watched && end.balance < a.threshold ? "text-warn" : end.balance < 0 && "text-neg")}>{money(end.balance, true)}</dd>
      </div>
    </dl>
  );
}

/** L'échéancier d'un compte : ses mouvements attendus, un jour après l'autre sur un fil, le solde à la fin de chaque jour. */
function Schedule({ a, days, today, lowest, hot, onHot }: { a: AccountForecast; days: MovementDay[]; today: string; lowest: BalancePoint | null; hot: string | null; onHot: (date: string | null) => void }) {
  return (
    <section className="min-w-0" data-schedule>
      <div className="mb-2.5 flex items-baseline justify-between gap-3">
        <h3 className="text-[15px] font-semibold">{t("Mouvements attendus")}</h3>
        {!!days.length && <span className="text-[12.5px] text-muted">{t("Solde après")}</span>}
      </div>
      {days.length ? (
        <ol>
          {days.map((d, i) => (
            <DayGroup key={d.date} d={d} today={today} last={i === days.length - 1} low={a.watched && d.after < a.threshold} lowest={lowest?.date === d.date} hot={hot === d.date} onHot={onHot} />
          ))}
        </ol>
      ) : (
        <div className="flex items-center gap-3 rounded-xl bg-bg px-3 py-3 text-[14px] text-muted">
          <CalendarCheck size={18} className="shrink-0" />
          {t("Rien d'attendu sur ce compte d'ici là.")}
        </div>
      )}
    </section>
  );
}

/** Un jour de l'échéancier : sa pastille sur le fil, son nom, le solde une fois le jour passé, et ses mouvements. */
function DayGroup({
  d,
  today,
  last,
  low,
  lowest,
  hot,
  onHot,
}: {
  d: MovementDay;
  today: string;
  last: boolean;
  /** Compte surveillé, sous son seuil ce jour-là. */
  low: boolean;
  /** Le plus bas des jours à venir : le point de la courbe. */
  lowest: boolean;
  hot: boolean;
  onHot: (date: string | null) => void;
}) {
  const n = daysBetween(today, d.date);
  // Le survol ne vaut que pour une souris : sous un doigt, le jour resterait désigné après le toucher.
  return (
    <li className="relative pb-4 pl-5 last:pb-0 @md:pl-6" data-day={d.date} onPointerEnter={(e) => e.pointerType === "mouse" && onHot(d.date)} onPointerLeave={() => onHot(null)}>
      {!last && <span aria-hidden className="absolute bottom-[-0.125rem] left-[0.3125rem] top-[1.1875rem] w-px bg-line" />}
      <span
        aria-hidden={!lowest}
        title={lowest ? t("Le plus bas des jours à venir") : undefined}
        className={cn("absolute left-0 top-[0.3125rem] size-[0.6875rem] rounded-full border-2", low ? "border-warn" : "border-accent", lowest ? (low ? "bg-warn" : "bg-accent") : "bg-card")}
      />
      <div className="flex items-baseline justify-between gap-3">
        <div className="min-w-0 truncate text-[13.5px]">
          <span className="font-semibold">{n === 0 ? t("Aujourd'hui") : cap(weekDay(d.date))}</span>
          {/* Sur un très petit écran, le jour seul : le délai se lit sur la courbe. */}
          <span className="hidden text-muted @[17rem]:inline"> · {n === 0 ? weekDay(d.date) : inDays(n)}</span>
        </div>
        <span className={cn("tnum shrink-0 text-[14px] font-semibold", low && "text-warn")} aria-label={`${t("Solde après")} : ${money(d.after, true)}`}>
          {money(d.after, true)}
        </span>
      </div>
      <ul className={cn("mt-1.5 divide-y rounded-xl px-2.5 transition-shadow duration-150 @md:px-3", low ? "divide-warn/15 bg-warn/10" : "divide-line bg-bg", hot && "shadow-[inset_0_0_0_1px_var(--color-accent)]")}>
        {d.movements.map((m, i) => (
          <MovementRow key={i} m={m} />
        ))}
      </ul>
    </li>
  );
}

/** Le moyen de paiement ne se dit que s'il apprend quelque chose : « Frais bancaires · Frais » ou « Salaire · Entrée » se répètent. */
const SAID_NATURES: readonly string[] = ["carte", "prelevement", "virement"];

/**
 * Ce qu'un mouvement attendu dit de lui sous son nom : son retard, ce que prélève un relevé de carte, sinon sa
 * catégorie — et son moyen de paiement (`more`), que l'écran ne montre que s'il a la place.
 */
function movementHint(m: Movement): { text: string; more?: string } {
  if (m.late) return { text: t("en retard, attendu d'un jour à l'autre") };
  // Le nom dit déjà « Relevé de la carte… » : ce qu'il prélève passe d'abord.
  if (m.source === "carte") return m.count ? { text: tn("{n} achat en attente", "{n} achats en attente", m.count), more: t("Carte à débit différé") } : { text: t("Carte à débit différé") };
  // Ce que la banque a autorisé sur le compte sans l'avoir écrit : compté dès aujourd'hui, l'écriture suit.
  if (m.source === "autorisation") return { text: tn("{n} paiement autorisé, pas encore écrit", "{n} paiements autorisés, pas encore écrits", m.count ?? 1) };
  const nature = m.kind !== "interne" && m.nature && SAID_NATURES.includes(m.nature) ? t(NATURE_SHORT[m.nature as Nature]) : undefined;
  return m.category ? { text: td(m.category), more: nature } : { text: nature ?? "" };
}

function MovementRow({ m }: { m: Movement }) {
  const hint = movementHint(m);
  return (
    <li className="flex items-center gap-3 py-2.5">
      <MovementLogo m={m} />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-3 text-[14.5px] font-medium leading-snug [overflow-wrap:anywhere] @md:line-clamp-2">{m.name}</span>
        {hint.text && (
          <span className="mt-0.5 flex items-start gap-1 text-[12px] leading-snug text-muted">
            {m.late && <Clock size={12} className="mt-0.5 shrink-0 text-warn" />}
            {/* Un retard se lit en entier ; une catégorie trop longue se coupe. */}
            <span className={m.late ? "min-w-0" : "truncate"}>
              {hint.text}
              {hint.more && <span className="hidden @md:inline"> · {hint.more}</span>}
            </span>
          </span>
        )}
      </span>
      <span className={cn("tnum shrink-0 text-[14.5px] font-semibold", m.amount > 0 && !isDiscreet() && "text-pos")}>{signed(m.amount)}</span>
    </li>
  );
}

/** La marque d'un mouvement attendu quand son nom en porte une ; sinon l'icône de sa catégorie, ou de son moyen de paiement. */
function MovementLogo({ m }: { m: Movement }) {
  useBrandsVersion();
  const Icon =
    m.source === "carte" ? CreditCard : m.source === "autorisation" ? Hourglass : m.category ? categoryIcon(m.poste, m.category, m.kind) : m.nature && m.nature in NATURE_ICONS ? NATURE_ICONS[m.nature as Nature] : m.amount > 0 ? ArrowDownLeft : Repeat;
  // Un relevé de carte, des autorisations ou un mouvement entre comptes du foyer n'ont pas de marque : leur nom peut en citer une sans que ce soit elle.
  const brand = m.source !== "recurrence" || m.kind === "interne" ? null : brandOf(m.name);
  // Sur le fond d'un jour, la pastille prend celui de la carte : elle s'en détache comme un logo.
  const fallback = (
    <Tile size="md" tone={brand?.custom ? "accent" : m.amount > 0 ? "pos" : "neutral"} className={brand?.custom || m.amount > 0 ? "bg-card" : "bg-card text-ink"}>
      {brand?.custom ? brandInitials(brand.name) : <Icon size={17} strokeWidth={2} />}
    </Tile>
  );
  return <LogoImg logoKey={brand?.domain ? `d:${brand.domain}` : null} alt={brand?.name ?? ""} size="md" fallback={fallback} />;
}

function CurveTip({ active, point: p, byDay }: { active?: boolean; point: BalancePoint | undefined; byDay: Map<string, MovementDay> }) {
  if (!active || !p) return null;
  // Ce qui est attendu ce jour-là : la raison de la marche.
  const list = byDay.get(p.date)?.movements ?? [];
  return (
    <div className="chart-tip max-w-64">
      <div className="text-muted">{cap(weekDay(p.date))}</div>
      <div className="tnum mt-0.5 text-[14px] font-semibold">{money(p.balance)}</div>
      {!!list.length && (
        <div className="mt-1.5 space-y-0.5 border-t border-line pt-1.5">
          {list.slice(0, 4).map((m, i) => (
            <div key={i} className="flex items-baseline justify-between gap-4">
              <span className="truncate">{m.name}</span>
              <span className={cn("tnum shrink-0 font-medium", m.amount > 0 && !isDiscreet() && "text-pos")}>{signed(m.amount)}</span>
            </div>
          ))}
          {list.length > 4 && <div className="text-muted">{tn("… et {n} autre", "… et {n} autres", list.length - 4)}</div>}
        </div>
      )}
    </div>
  );
}
