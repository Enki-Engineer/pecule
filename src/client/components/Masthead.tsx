import { Link, NavLink, useLocation } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Compass } from "lucide-react";
import { api } from "../api.ts";
import { cn } from "../cn.ts";
import { useNav } from "../modules.ts";
import { isOn, menuSignals, type NavCounts, type NavItem } from "../nav.ts";
import { startTour } from "../tour.ts";
import { AppLogo } from "./AppLogo.tsx";
import { locale, t } from "../../lib/i18n.ts";

/*
 * En-tête de rubriques : le menu de l'ordinateur pour un style qui le veut en haut de la page (`nav: "entete"`,
 * src/lib/styles.ts), comme celui d'un journal. Sous la barre du haut : le titre — la date d'un côté, le nom au
 * centre —, qui part avec la page ; puis deux lignes qui restent collées sous la barre. La première porte les
 * rubriques : le tableau de bord, les familles du menu latéral dans le même ordre, puis le manuel, les réglages et
 * la visite guidée. La seconde, les écrans de la rubrique où l'on est — elle garde sa hauteur même vide, pour que le
 * titre d'un écran ne change jamais de place. L'assistant reste dans la barre du haut.
 * Les mêmes repères de visite guidée que le menu latéral (`data-tour`) ; la hauteur des deux lignes collées est
 * `--mast-nav` (styles/index.css), comptée dans `--shell-top`.
 */

/** Le jour qu'il est, en toutes lettres, dans la langue du membre : « Mardi 1 décembre 2026 ». */
function dayLine(): string {
  const day = new Date().toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return day.charAt(0).toLocaleUpperCase(locale()) + day.slice(1);
}

export function Masthead() {
  const nav = useNav();
  const { pathname } = useLocation();
  const counts = useQuery({ queryKey: ["nav-counts"], queryFn: () => api<NavCounts>("/nav-counts"), refetchInterval: 120_000, staleTime: 60_000 });
  const signals = menuSignals(counts.data);
  const count = (it: NavItem) => (it.count ? (signals?.[it.count] ?? 0) : 0);
  const active = nav.find((g) => g.items.some((it) => isOn(it, pathname)));
  const dot = (n: number) => (n > 0 ? <span className="mast-dot" aria-hidden /> : null);
  const foot = [
    { to: "/manuel", label: t("Manuel") },
    { to: "/reglages", label: t("Réglages") },
  ];
  return (
    <>
      <div className="mast-title">
        <span className="mast-ear">{dayLine()}</span>
        <Link to="/" viewTransition className="mast-name">
          <AppLogo small className="size-[2.375rem]" />
          <span>Pécule</span>
        </Link>
        <span className="mast-ear text-right">{t("Le journal du foyer")}</span>
      </div>
      <nav aria-label={t("Menu")} className="mast-nav">
        <div className="mast-rub">
          {nav.map((g) => {
            const first = g.items[0];
            return (
              <Link key={g.id} to={first.to} viewTransition data-tour={g.id} data-fam={g.id} aria-current={g === active ? "true" : undefined} className="mast-it">
                {g.title ?? first.label}
                {/* Une rubrique fermée dit qu'un de ses écrans attend quelque chose ; ouverte, ses écrans le disent eux-mêmes. */}
                {g !== active || g.items.length === 1 ? dot(g.items.reduce((n, it) => n + count(it), 0)) : null}
              </Link>
            );
          })}
          <span className="mast-sep" aria-hidden />
          <span data-tour="pied" className="mast-foot">
            {foot.map((it) => (
              <NavLink key={it.to} to={it.to} viewTransition className="mast-it mast-it-foot">
                {it.label}
                {it.to === "/reglages" ? dot((signals?.alerts ?? 0) + (signals?.update ? 1 : 0)) : null}
              </NavLink>
            ))}
            <button type="button" onClick={(e) => startTour(e.currentTarget)} title={t("Visite guidée")} aria-label={t("Visite guidée")} className="mast-it mast-it-foot">
              <Compass size={15} />
            </button>
          </span>
        </div>
        <div className="mast-sub">
          {active && active.items.length > 1
            ? active.items.map((it) => (
                <NavLink key={it.to} to={it.to} end={it.end} viewTransition className={({ isActive }) => cn("mast-screen", isActive && "mast-screen-on")}>
                  {it.label}
                  {count(it) > 0 && <span className="mast-count">{count(it)}</span>}
                </NavLink>
              ))
            : null}
        </div>
      </nav>
    </>
  );
}
