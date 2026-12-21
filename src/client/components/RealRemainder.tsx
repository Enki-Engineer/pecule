import { toast } from "sonner";
import { Card, InfoTip, Segmented } from "./ui.tsx";
import { cn } from "../cn.ts";
import { currentMonth, money, monthLabel, monthShort } from "../format.ts";
import { useRemainderChoice, type BudgetRemainder } from "../api-situation.ts";
import { t, tn } from "../../lib/i18n.ts";
import { BAR_MONTHS, balanceOf, barScale, type Compared, type RemainderChoice, type RemainderIncome, type RemainderPeriod } from "../../lib/real-remainder.ts";

/*
 * « Reste réel » de l'écran Budget : avec quoi on se compare, et les douze derniers mois un à un sous le chiffre
 * (règles : src/lib/real-remainder.ts). Le choix — la période, les revenus — est celui du membre, gardé par le
 * serveur : la tuile, cette carte et le tableau « Dépenses réelles par poste » le suivent ensemble.
 */

/** Les mots d'une période, pour dire sur quoi un chiffre est calculé ; le nombre de mois quand l'historique est plus court qu'elle. */
export function periodWords(f: Compared, period: RemainderPeriod): string {
  const n = f.months.length;
  if (period === "type") return n < f.asked ? tn("mois type sur {n} mois", "mois type sur {n} mois", n) : t("mois type");
  if (n < f.asked) return tn("{n} mois d'historique", "{n} mois d'historique", n);
  if (period === "3m") return t("3 derniers mois");
  if (period === "12m") return t("12 derniers mois");
  // En janvier, l'année en cours n'a pas encore de mois complet : c'est celle qui vient de finir.
  const year = f.months.at(-1)!.slice(0, 4);
  return year === currentMonth().slice(0, 4) ? t("depuis janvier") : t("année {annee}", { annee: year });
}

/** Ce que la tuile écrit sous son chiffre : d'où il vient. */
export function remainderHint(f: Compared, choice: RemainderChoice): string {
  if (f.remaining == null) return t("pas encore un mois complet d'historique");
  if (choice.income === "saisis") return t("dépenses réelles {montant}/mois ({periode})", { montant: money(f.spending, true), periode: periodWords(f, choice.period) });
  if (choice.period === "type") return tn("solde médian de {n} mois, revenus réels", "solde médian de {n} mois, revenus réels", f.months.length);
  return t("{entrees} entrés et {sorties} dépensés par mois ({periode})", { entrees: money(f.income, true), sorties: money(f.spending, true), periode: periodWords(f, choice.period) });
}

/** Un écart, avec son signe : « +120 € », « −80 € ». */
const signed = (n: number) => `${n > 0 ? "+" : ""}${money(n, true)}`;

const periods = (): { value: RemainderPeriod; label: string; title: string }[] => [
  { value: "3m", label: t("3 mois"), title: t("Moyenne des trois derniers mois complets : elle réagit vite, mais un seul gros paiement y pèse pour un tiers.") },
  { value: "12m", label: t("12 mois"), title: t("Moyenne des douze derniers mois complets : ce qui ne tombe qu'une fois par an y compte pour un douzième.") },
  { value: "annee", label: t("Depuis janvier"), title: t("Moyenne des mois complets de l'année en cours ; en janvier, celle de l'année qui vient de finir.") },
  { value: "type", label: t("Mois type"), title: t("Le mois médian des douze derniers : autant de mois au-dessus que de mois en dessous. Un mois exceptionnel ne le déplace pas.") },
];

const incomes = (): { value: RemainderIncome; label: string; title: string }[] => [
  { value: "saisis", label: t("Revenus saisis"), title: t("Les revenus mensuels que tu as renseignés dans ce budget : ce sur quoi tu comptes chaque mois.") },
  { value: "reels", label: t("Revenus réels"), title: t("Ce qui est vraiment entré sur les mêmes mois : salaires, remboursements, primes, apports d'un autre compte.") },
];

export function RemainderCard({ remainder, declared }: { remainder: BudgetRemainder; declared: number }) {
  const save = useRemainderChoice();
  const { choice, bars } = remainder;
  const f = remainder.figures[choice.period][choice.income];
  const pick = (patch: Partial<RemainderChoice>) => save.mutate(patch, { onError: (e) => toast.error(e instanceof Error ? e.message : t("Enregistrement impossible")) });

  const counted = new Set(f.months);
  const values = bars.map((b) => balanceOf(b, declared, choice.income));
  const scale = barScale(values, f.remaining);
  const dimmed = bars.some((b) => !counted.has(b.month));
  const delta = f.remaining != null && f.previous ? Math.round((f.remaining - f.previous.remaining) * 100) / 100 : null;
  // Un historique plus court que douze mois garde les douze places : le mois le plus récent reste à droite, une barre garde sa largeur.
  const blanks = Array.from({ length: Math.max(0, BAR_MONTHS - bars.length) }, (_, i) => i);

  return (
    <Card className="@container mb-5 p-4 page-2xl:p-5">
      <div data-remainder={`${choice.period}:${choice.income}`} className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
        <h2 className="flex min-w-0 items-center gap-1.5 text-[15px] font-semibold">
          <span className="min-w-0">{t("Reste réel, mois par mois")}</span>
          <InfoTip text={t("Ce qu'il reste chaque mois : les revenus moins ce que tu as vraiment dépensé. Rien n'est écarté du calcul — une dépense exceptionnelle reste comptée, c'est la période choisie qui la pondère.")} />
        </h2>
        {/* Deux bandeaux dans une rangée qui passe à la ligne : chacun se règle sur la place qu'il a. */}
        <div className="flex min-w-0 max-w-full flex-wrap gap-2">
          <div className="w-full max-w-[26rem] min-w-0" data-remainder-period>
            <Segmented value={choice.period} options={periods()} onChange={(period) => pick({ period })} />
          </div>
          <div className="w-full max-w-[21rem] min-w-0" data-remainder-income>
            <Segmented value={choice.income} options={incomes()} onChange={(income) => pick({ income })} />
          </div>
        </div>
      </div>

      {bars.length ? (
        <>
          <div className="relative mt-4 h-28" data-remainder-bars>
            <div className="absolute inset-x-0 border-t border-line" style={{ bottom: `${scale.zero}%` }} />
            <div className="absolute inset-0 flex gap-1 @md:gap-1.5">
              {blanks.map((i) => (
                <span key={i} className="min-w-0 flex-1" aria-hidden />
              ))}
              {bars.map((b, i) => {
                const v = values[i];
                // Un mois presque à l'équilibre garde une barre qui se voit.
                const height = v === 0 ? 0 : Math.max(Math.abs(v) * scale.unit, 1.5);
                const tip =
                  choice.income === "reels"
                    ? t("{mois} : {entrees} entrés, {sorties} dépensés, reste {reste}", { mois: monthLabel(b.month), entrees: money(b.income, true), sorties: money(b.spending, true), reste: money(v, true) })
                    : t("{mois} : {sorties} dépensés, reste {reste}", { mois: monthLabel(b.month), sorties: money(b.spending, true), reste: money(v, true) });
                return (
                  <span key={b.month} tabIndex={0} data-tip={tip} data-month={b.month} data-counted={counted.has(b.month) ? "oui" : "non"} className="relative min-w-0 flex-1 rounded-sm outline-none focus-visible:bg-accent-soft">
                    <span
                      className={cn("absolute inset-x-0", v >= 0 ? "rounded-t-sm bg-pos-fill" : "rounded-b-sm bg-neg-fill", !counted.has(b.month) && "opacity-35")}
                      style={v >= 0 ? { bottom: `${scale.zero}%`, height: `${height}%` } : { top: `${100 - scale.zero}%`, height: `${height}%` }}
                    />
                  </span>
                );
              })}
            </div>
            {/* Le chiffre retenu, en travers des mois. */}
            {f.remaining != null && <div data-remainder-mark className="pointer-events-none absolute inset-x-0 border-t border-dashed border-ink/70" style={{ bottom: `${scale.zero + f.remaining * scale.unit}%` }} />}
          </div>
          <div className="mt-1 flex gap-1 text-[11px] text-muted @md:gap-1.5" aria-hidden>
            {blanks.map((i) => (
              <span key={i} className="min-w-0 flex-1" />
            ))}
            {bars.map((b) => (
              <span key={b.month} className={cn("min-w-0 flex-1 truncate text-center", !counted.has(b.month) && "opacity-60")}>
                <span className="@md:hidden">{monthShort(b.month).charAt(0).toUpperCase()}</span>
                <span className="hidden @md:inline">{monthShort(b.month)}</span>
              </span>
            ))}
          </div>
          <p className="mt-3 text-[12.5px] text-muted">
            {t("Une barre par mois : ce qui est resté, ou ce qui a manqué. Le trait en pointillé marque le chiffre retenu.")}
            {dimmed && ` ${t("Les mois estompés ne sont pas comptés.")}`}
          </p>
          {f.remaining != null && (
            <p className="mt-1.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[13px]" data-remainder-before>
              {f.previous && delta != null ? (
                <>
                  <span className="min-w-0">{t("Un an plus tôt, sur les mêmes mois : {montant}", { montant: money(f.previous.remaining, true) })}</span>
                  <span className={cn("chip tnum text-[12.5px]", delta > 0 && "chip-pos", delta < 0 && "chip-neg")}>{signed(delta)}</span>
                  {choice.income === "saisis" && <InfoTip text={t("Avec les revenus saisis, la comparaison garde tes revenus d'aujourd'hui : l'écart est celui de tes dépenses.")} />}
                </>
              ) : (
                <span className="min-w-0 text-muted">{t("Pas encore assez d'historique pour comparer aux mêmes mois un an plus tôt.")}</span>
              )}
            </p>
          )}
        </>
      ) : (
        <p className="mt-3 text-sm text-muted">{t("Il faut un mois complet d'opérations pour calculer ton reste réel.")}</p>
      )}
    </Card>
  );
}
