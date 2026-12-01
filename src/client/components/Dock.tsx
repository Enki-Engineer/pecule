import { Link, NavLink, useLocation } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, Compass, Settings } from "lucide-react";
import { api } from "../api.ts";
import { cn } from "../cn.ts";
import { useNav } from "../modules.ts";
import { type Counts, type NavItem } from "../nav.ts";
import { startTour } from "../tour.ts";
import { t } from "../../lib/i18n.ts";

/*
 * Dock : le menu de l'ordinateur pour un style qui le veut en bas de la fenêtre (`nav: "dock"`, src/lib/styles.ts).
 * Les mêmes entrées que le menu latéral, dans le même ordre, avec les mêmes teintes de famille : le tableau de
 * bord, puis les familles — celle où l'on est s'ouvre sur ses écrans, les autres tiennent en une entrée qui mène à
 * leur premier écran —, puis le pied (visite guidée, manuel, réglages). L'assistant reste dans la barre du haut.
 * Les noms s'affichent quand la place le permet (styles/index.css, `.dock-label`) ; sinon au survol.
 * Il porte les repères de la visite guidée, comme le menu latéral (`data-tour`).
 */

const itemClass = "dock-it group relative flex shrink-0 flex-col items-center gap-1 rounded-[0.9rem] px-2 py-1.5 text-[12px] font-medium text-ink/75 transition-colors hover:bg-ink/5 hover:text-ink";

/** L'adresse affichée est-elle celle de cette entrée ? Même règle que le menu latéral (`end` : l'adresse exacte). */
const isOn = (it: NavItem, pathname: string) => (it.end ? pathname === it.to : pathname === it.to || pathname.startsWith(`${it.to}/`));

export function Dock() {
  const nav = useNav();
  const { pathname } = useLocation();
  const counts = useQuery({ queryKey: ["nav-counts"], queryFn: () => api<Counts>("/nav-counts"), refetchInterval: 120_000, staleTime: 60_000 });
  const count = (it: NavItem) => (it.count ? (counts.data?.[it.count] ?? 0) : 0);
  const dot = (n: number) => (n > 0 ? <span className="absolute right-1.5 top-1 size-2 rounded-full bg-accent" aria-hidden /> : null);
  const entry = (it: NavItem) => (
    <NavLink key={it.to} to={it.to} end={it.end} viewTransition title={it.label} aria-label={it.label} className={({ isActive }) => cn(itemClass, isActive && "font-semibold text-ink")}>
      {({ isActive }) => (
        <>
          <span className="fam-ico fam-ico-lg" data-on={isActive}>
            <it.icon size={17} strokeWidth={2} />
          </span>
          <span className="dock-label">{it.label}</span>
          {dot(count(it))}
        </>
      )}
    </NavLink>
  );
  return (
    <nav aria-label={t("Menu")} className="dock-wrap pointer-events-none fixed bottom-4 left-0 right-[var(--assistant-panel,0px)] z-40 hidden justify-center px-4 md:flex">
      <div className="dock pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-[1.4rem] bg-card p-1.5 shadow-[0_0_0_1px_var(--color-line),0_18px_40px_-18px_rgb(20_20_19/0.35)]">
        {nav.map((g) => {
          const open = g.items.length > 1 && g.items.some((it) => isOn(it, pathname));
          const First = g.items[0].icon;
          return (
            <div key={g.id} data-tour={g.id} data-fam={g.id} className={cn("flex shrink-0 items-center gap-0.5 rounded-[1.1rem]", open && "dock-open p-0.5")}>
              {g.items.length === 1 || open ? (
                g.items.map(entry)
              ) : (
                // Une famille refermée : son nom, le pictogramme de son premier écran, où elle mène.
                <Link to={g.items[0].to} viewTransition title={g.title} aria-label={g.title} className={itemClass}>
                  <span className="fam-ico fam-ico-lg">
                    <First size={17} strokeWidth={2} />
                  </span>
                  <span className="dock-label">{g.title}</span>
                  {dot(g.items.reduce((n, it) => n + count(it), 0))}
                </Link>
              )}
            </div>
          );
        })}
        <span className="mx-1 h-8 w-px shrink-0 bg-line" aria-hidden />
        <div data-tour="pied" className="flex shrink-0 items-center gap-0.5">
          <button type="button" onClick={(e) => startTour(e.currentTarget)} title={t("Visite guidée")} aria-label={t("Visite guidée")} className={itemClass}>
            <span className="fam-ico fam-ico-lg">
              <Compass size={17} />
            </span>
            <span className="dock-label">{t("Visite guidée")}</span>
          </button>
          <NavLink to="/manuel" viewTransition title={t("Manuel")} aria-label={t("Manuel")} className={({ isActive }) => cn(itemClass, isActive && "font-semibold text-ink")}>
            {({ isActive }) => (
              <>
                <span className="fam-ico fam-ico-lg" data-on={isActive}>
                  <BookOpen size={17} />
                </span>
                <span className="dock-label">{t("Manuel")}</span>
              </>
            )}
          </NavLink>
          <NavLink to="/reglages" viewTransition title={t("Réglages")} aria-label={t("Réglages")} className={({ isActive }) => cn(itemClass, isActive && "font-semibold text-ink")}>
            {({ isActive }) => (
              <>
                <span className="fam-ico fam-ico-lg" data-on={isActive}>
                  <Settings size={17} />
                </span>
                <span className="dock-label">{t("Réglages")}</span>
                {dot(counts.data?.alerts ?? 0)}
              </>
            )}
          </NavLink>
        </div>
      </div>
    </nav>
  );
}
