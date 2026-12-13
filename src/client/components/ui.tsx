import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import clsx from "clsx";
import { cn } from "../cn.ts";
import { MobileHeader } from "./MobileShell.tsx";
import { LogoImg, type LogoSize } from "./Logo.tsx";
import { useBankLogoKey, useBrandsVersion } from "../api-brands.ts";
import { brandOf } from "../../lib/brands.ts";
import { Link } from "react-router";
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Info, Plus, X } from "lucide-react";
import { money, moneyIn } from "../format.ts";
import { useMedia } from "../useMedia.ts";
import { isDiscreet } from "../discret.ts";
import { t } from "../../lib/i18n.ts";
import { isSwap, siblingKey, stepWay, type StepWay } from "../../lib/sheet-steps.ts";
import { FITS, nextFit, type Fit } from "../../lib/segmented.ts";
import { PAGE_BAR_MEDIA } from "../../lib/page-room.ts";

export function Card({ className, children, onClick }: { className?: string; children: ReactNode; onClick?: () => void }) {
  return (
    <div className={clsx("card", onClick && "press cursor-pointer", className)} onClick={onClick}>
      {children}
    </div>
  );
}

/** Pastille « i » : la définition d'un chiffre — au survol, au clavier ou au toucher (components/Tooltip.tsx). */
export function InfoTip({ text }: { text: string }) {
  return (
    <span data-tip={text} tabIndex={0} role="note" aria-label={text} className="grid size-4 shrink-0 place-items-center rounded-full text-muted/70 hover:text-ink">
      <Info size={13} />
    </span>
  );
}

export function PageHeader({ title, subtitle, right, sticky }: { title: string; subtitle?: ReactNode; right?: ReactNode; sticky?: ReactNode }) {
  const desktop = useMedia("(min-width: 768px)");
  // iPhone : barre du haut (retour ou menu, titre réduit au défilement) et grand titre ; `sticky` reste sous la barre
  // au défilement (sur ordinateur, la période se choisit dans la barre du haut : rien à garder sous les yeux).
  if (!desktop) return <MobileHeader title={title} subtitle={subtitle} right={right} sticky={sticky} />;
  return (
    <header className="flex items-end justify-between gap-3 pb-5">
      <div className="min-w-0">
        <h1 className="page-title text-[30px] font-semibold leading-tight tracking-[-0.025em]">{title}</h1>
        {subtitle && <div className="mt-0.5 text-[15px] text-muted">{subtitle}</div>}
      </div>
      {right}
    </header>
  );
}

/**
 * Le chemin du retour, au-dessus du titre d'un écran d'ordinateur ouvert depuis un autre (un réglage et son écran
 * de détail, un article du manuel quand son sommaire n'a pas la place d'être à côté). Sur téléphone, c'est la barre
 * du haut qui ramène : rien à poser.
 */
export function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <Link to={to} className="press mb-1 inline-flex items-center gap-1 text-[13px] font-medium text-accent">
      <ChevronLeft size={15} /> {label}
    </Link>
  );
}

/**
 * Le chevron au bout d'une ligne qui ouvre ses opérations, une fiche ou un écran : il dit, sans survol, que la ligne
 * se clique — un nom et un montant seuls se lisent comme un texte. La ligne porte `group` : survolée ou atteinte au
 * clavier, le chevron prend la couleur de l'appli et avance d'un pas. Ce qui se déplie garde son chevron vers le bas.
 */
export function RowChevron({ size = 16, className }: { size?: number; className?: string }) {
  return <ChevronRight size={size} aria-hidden className={cn("shrink-0 text-muted transition-[color,translate] duration-150 group-hover:translate-x-0.5 group-hover:text-accent group-focus-visible:text-accent motion-reduce:transition-none", className)} />;
}

/**
 * La case d'une ligne en sélection multiple (tâches, documents du coffre) : carrée, pour ne pas se confondre avec la
 * pastille ronde qui coche une tâche. Elle ne fait que montrer — c'est la ligne qui porte le geste et son état
 * (`role="checkbox"`, `aria-checked`).
 */
export function PickBox({ on }: { on: boolean }) {
  return (
    <span aria-hidden className={cn("grid size-[22px] shrink-0 place-items-center rounded-md border-2 transition-colors", on ? "border-accent bg-accent text-white" : "border-muted/70 text-transparent")}>
      <Check size={13} strokeWidth={3.2} />
    </span>
  );
}

/**
 * « Ajouter », à droite du titre d'un écran : le même geste, à la même place, sur téléphone et sur ordinateur.
 * `compact` : sur téléphone, le seul « + » — pour un en-tête qui porte déjà un autre choix (Foyer | Moi).
 */
export function AddButton({ label = t("Ajouter"), onClick, compact }: { label?: string; onClick: () => void; compact?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={cn(
        "press flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-accent text-[14px] font-semibold text-white shadow-[0_1px_2px_color-mix(in_srgb,var(--color-accent)_30%,transparent)] md:h-auto md:rounded-md md:px-3 md:py-1.5 md:text-[13px] md:font-medium",
        compact ? "w-9 justify-center md:w-auto" : "px-3",
      )}
    >
      <Plus size={16} />
      <span className={cn(compact && "hidden md:inline")}>{label}</span>
    </button>
  );
}

export function Amount({ value, className, colored = true, round = false }: { value: number | null; className?: string; colored?: boolean; round?: boolean }) {
  return (
    <span className={clsx("tnum whitespace-nowrap", colored && !isDiscreet() && value != null && value > 0 && "text-pos", className)}>
      {value != null && value > 0 && colored && !isDiscreet() ? "+" : ""}
      {money(value, round)}
    </span>
  );
}

/**
 * Montant d'une opération, avec en dessous son montant d'origine quand le compte n'est pas dans la devise du foyer
 * (« −45,00 $US »). Pour un compte dans la devise du foyer : le montant seul, comme `Amount`.
 */
export function TxAmount({ tx, className, colored = true }: { tx: { amount: number; original_amount?: number | null; original_currency?: string | null }; className?: string; colored?: boolean }) {
  if (tx.original_amount == null || !tx.original_currency) return <Amount value={tx.amount} className={className} colored={colored} />;
  return (
    <span className="flex flex-col items-end">
      <Amount value={tx.amount} className={className} colored={colored} />
      <span className="tnum whitespace-nowrap text-xs font-normal text-muted">{moneyIn(tx.original_amount, tx.original_currency)}</span>
    </span>
  );
}

/** Ce que chaque palier d'un bandeau de choix donne à une option (`FITS`, src/lib/segmented.ts). */
const FIT_OPTION = [
  "flex-1 whitespace-nowrap px-3 md:px-4",
  "flex-auto whitespace-nowrap px-1.5",
  // Un libellé resté sur une ligne garde à son option la hauteur qu'elle a à l'aise.
  "flex min-h-[calc(1.5em+0.75rem)] flex-1 items-center justify-center px-1.5 leading-[1.2] text-balance md:min-h-[calc(1.5em+0.5rem)]",
  "px-3 leading-[1.25] text-balance",
] as const;

/**
 * Choix entre quelques options. Une option peut être indisponible (`disabled`) : elle reste lisible, grisée, et son
 * `title` dit pourquoi au survol (elle garde le focus du clavier : `aria-disabled`, pas l'attribut `disabled`).
 *
 * Aucune option ne sort du bandeau. Tant qu'elles y tiennent à leur aise, rien ne change ; quand la place manque
 * (six tailles dans une ligne de réglage, des libellés plus longs dans une autre langue, la densité compacte qui
 * resserre la commande sans réduire son texte), elles se serrent sur leur ligne, puis leurs libellés passent sur deux
 * lignes dans des options de même largeur, puis elles s'empilent, l'une sous l'autre — et elles reprennent leurs
 * aises dès que la place revient. Le bandeau ne dépasse pas non plus ce qui le contient.
 */
export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string; disabled?: boolean; title?: string }[]; onChange: (v: T) => void }) {
  const i = Math.max(0, options.findIndex((o) => o.value === value));
  const track = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  // La place qu'ont les options : à leur aise, serrées sur leur ligne, libellés sur deux lignes, ou empilées. Décidé
  // à la mesure, palier par palier (`nextFit`), avant le premier affichage.
  const [fit, setFit] = useState<Fit>(0);
  const labels = options.map((o) => o.label).join("\n");
  // Ce qui valait à la dernière mesure : les libellés, la largeur du bandeau et celle de ce qui le contient.
  const seen = useRef({ labels, width: -1, room: -1 });
  // La pastille prend la place réelle de l'option choisie : les options n'ont la même largeur que si le
  // bandeau est étiré (iPhone) ; sur ordinateur, « Par poche » est plus large que « Net ».
  useLayoutEffect(() => {
    const el = track.current;
    if (!el) return;
    const buttons = [...el.querySelectorAll<HTMLButtonElement>(":scope > button")];
    // Une option sort-elle du bandeau ? Jugé sur les options seules, pas sur ce que le bandeau pourrait faire
    // défiler (`scrollWidth`) : la pastille, encore à sa place d'avant quand il rétrécit, dépasse un instant — elle
    // ferait serrer des options qui tiennent (la dernière choisie, une fenêtre qu'on réduit). Et sans toucher à la
    // pastille : la masquer le temps de la mesure lui ferait perdre son glissement.
    const spills = () => {
      const edge = el.getBoundingClientRect().right + 0.5;
      return buttons.some((b) => b.getBoundingClientRect().right > edge);
    };
    // D'autres libellés (une autre langue) : la place a changé, un bandeau serré reprend d'abord ses aises.
    const relabeled = seen.current.labels !== labels;
    seen.current.labels = labels;
    const first = nextFit(fit, spills(), relabeled);
    if (first !== fit) {
      setFit(first);
      return;
    }
    const room = () => el.parentElement?.clientWidth ?? 0;
    seen.current.width = el.clientWidth;
    seen.current.room = room();
    const measure = () => {
      const b = buttons[i];
      if (!b) return;
      // Rectangles plutôt qu'offsetLeft/offsetWidth, arrondis à l'entier : la pastille tombe au sous-pixel près.
      const box = el.getBoundingClientRect();
      const r = b.getBoundingClientRect();
      const left = Math.round((r.left - box.left + el.scrollLeft) * 100) / 100;
      const top = Math.round((r.top - box.top + el.scrollTop) * 100) / 100;
      const width = Math.round(r.width * 100) / 100;
      const height = Math.round(r.height * 100) / 100;
      setPill((p) => (p && p.left === left && p.top === top && p.width === width && p.height === height ? p : { left, top, width, height }));
    };
    measure();
    // Largeur du bandeau, de ce qui le contient ou d'un libellé qui change (fenêtre, panneau voisin, police chargée) :
    // ce qui ne tient plus se serre d'un palier ; ce qui était serré reprend la mesure à l'aise dès que la place a bougé.
    const ro = new ResizeObserver(() => {
      const next = nextFit(fit, spills(), el.clientWidth !== seen.current.width || room() !== seen.current.room);
      if (next !== fit) setFit(next);
      else measure();
    });
    ro.observe(el);
    if (el.parentElement) ro.observe(el.parentElement);
    for (const b of buttons) ro.observe(b);
    // La police de l'appli arrive après le premier affichage : des libellés mesurés trop larges se remesurent.
    const retry = () => setFit(nextFit(fit, spills(), true));
    document.fonts?.addEventListener("loadingdone", retry);
    return () => {
      ro.disconnect();
      document.fonts?.removeEventListener("loadingdone", retry);
    };
  }, [i, labels, fit]);
  // Sur deux lignes ou empilé, le bandeau n'est plus une pilule : un arrondi de carte, pour lui et pour sa pastille.
  const round = fit >= 2 ? "rounded-[0.875rem]" : "rounded-full";
  // Empilées, les options se suivent de haut en bas : la pastille se pose aussi en hauteur.
  const piled = fit === 3;
  return (
    <div
      ref={track}
      data-segmented={FITS[fit]}
      className={clsx("relative flex max-w-full bg-line/70 p-0.5", piled && "flex-col", fit >= 2 ? "rounded-2xl overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" : "rounded-full")}
    >
      {/* Pastille qui glisse sous l'option choisie. Posée une fois mesurée (avant le premier affichage) : elle n'arrive donc pas en glissant. */}
      {pill && (
        <span
          aria-hidden
          className={clsx(
            "absolute left-0 bg-card shadow-[0_1px_3px_rgb(20_20_19/0.14)] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)]",
            piled ? "top-0 transition-[transform,width,height]" : "inset-y-0.5 transition-[transform,width]",
            round,
          )}
          style={piled ? { width: pill.width, height: pill.height, transform: `translate(${pill.left}px, ${pill.top}px)` } : { width: pill.width, transform: `translateX(${pill.left}px)` }}
        />
      )}
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => !o.disabled && onChange(o.value)}
          aria-pressed={value === o.value}
          aria-disabled={o.disabled || undefined}
          title={o.title}
          className={clsx(
            "relative z-10 py-1.5 text-[14px] font-semibold transition-colors md:py-1 md:text-[13px] md:font-medium",
            round,
            FIT_OPTION[fit],
            value === o.value ? "text-ink" : o.disabled ? "cursor-not-allowed text-muted/45" : "text-muted",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Fiches ouvertes, dans l'ordre d'ouverture (la dernière est au-dessus). */
const openSheets: object[] = [];

/**
 * La fiche qui vient de se fermer. Quand une autre s'ouvre dans le même geste, ce n'est pas une fermeture suivie
 * d'une ouverture mais une étape : le panneau reste en place et son contenu glisse (`data-step`).
 */
let lastClosed: { at: number; back: boolean; height: number; owner: object } | null = null;

/** Joue le glissement d'une étape sur le contenu de la fiche ; l'attribut s'efface avec l'animation, pour rejouer à la suivante. */
function playStep(root: HTMLElement, way: StepWay) {
  root.removeAttribute("data-step");
  // Relire une mesure oblige le navigateur à voir l'attribut retiré : la même animation repart.
  void root.offsetWidth;
  root.setAttribute("data-step", way);
  window.setTimeout(() => {
    if (root.getAttribute("data-step") === way) root.removeAttribute("data-step");
  }, 320);
}

/**
 * Ce qu'une fiche fait quand son contenu change d'étape. Ouverte à la place d'une autre (un choix, puis sa feuille),
 * elle ne rejoue pas son arrivée : seul le contenu glisse, vers l'avant si elle offre un retour, vers l'arrière
 * sinon. Restée ouverte, elle glisse de même quand son retour apparaît ou disparaît (une fiche, puis sa correction).
 */
function useSheetSteps(open: boolean, back: boolean, root: React.RefObject<HTMLDivElement | null>, panel: React.RefObject<HTMLElement | null>) {
  const hasBack = useRef(back);
  const shown = useRef(false);
  const me = useRef({});
  useLayoutEffect(() => {
    if (!open) return;
    const el = root.current;
    // Une fiche ne se remplace pas elle-même : en développement, React démonte puis remonte chaque composant une fois.
    const swap = lastClosed != null && lastClosed.owner !== me.current && isSwap(lastClosed.at, performance.now()) ? lastClosed : null;
    lastClosed = null;
    if (el && swap) {
      el.setAttribute("data-swapped", "");
      playStep(el, stepWay(swap, { back }));
      // Sur téléphone la feuille change de hauteur avec son contenu : plus haute, elle monte depuis la hauteur d'avant.
      const grown = (panel.current?.offsetHeight ?? 0) - swap.height;
      if (grown > 8 && swap.height > 0 && panel.current?.classList.contains("sheet-panel") && !matchMedia("(prefers-reduced-motion: reduce)").matches)
        panel.current.animate([{ transform: `translateY(${grown}px)` }, { transform: "translateY(0)" }], { duration: 260, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
    }
    shown.current = true;
    return () => {
      shown.current = false;
      lastClosed = { at: performance.now(), back: hasBack.current, height: panel.current?.offsetHeight ?? 0, owner: me.current };
    };
    // L'étape ne se décide qu'à l'ouverture : ce qui change ensuite est suivi par l'effet du dessous.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useLayoutEffect(() => {
    if (shown.current && hasBack.current !== back && root.current) playStep(root.current, stepWay({ back: hasBack.current }, { back }));
    hasBack.current = back;
  }, [back, root]);
}

/**
 * Les voisines d'une fiche dans la liste d'où elle vient : deux flèches à côté de son titre mènent à celle d'avant et
 * à celle d'après sans la fermer — et, sur un clavier, « ← » et « → ». Nul : il n'y en a pas de ce côté. `place` : son
 * rang dans la liste.
 */
export type SheetSiblings = { prev: (() => void) | null; next: (() => void) | null; prevLabel: string; nextLabel: string; place?: { n: number; total: number } | null };

/** Écrit-on, ou choisit-on dans une liste ? Une flèche y déplace le curseur — et une question posée par-dessus attend sa réponse. */
const busyWithKeys = (target: EventTarget | null): boolean =>
  (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) || document.querySelector('[role="alertdialog"]') != null;

function SiblingButtons({ siblings, desktop }: { siblings: SheetSiblings; desktop: boolean }) {
  const button = desktop
    ? "grid size-8 shrink-0 place-items-center rounded-md text-muted hover:bg-line/50 hover:text-ink disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-muted"
    : "press grid size-8 shrink-0 place-items-center rounded-full bg-card text-muted ring-1 ring-line disabled:opacity-40";
  // Sur ordinateur, l'infobulle dit la touche ; un téléphone n'en a pas.
  const named = (label: string, key: string) => (desktop ? `${label} (${key})` : label);
  // Le rang ne se dit que là où le titre garde sa place : sur téléphone, il lui prendrait une ligne.
  const place = desktop ? siblings.place : null;
  return (
    <div className="flex shrink-0 items-center gap-0.5" data-sheet-siblings>
      <button type="button" onClick={siblings.prev ?? undefined} disabled={!siblings.prev} data-sheet-sibling="prev" className={button} aria-label={named(siblings.prevLabel, "←")} title={desktop ? named(siblings.prevLabel, "←") : undefined}>
        <ChevronLeft size={17} />
      </button>
      {place && (
        <span className="tnum min-w-8 px-0.5 text-center text-[12px] text-muted" data-sheet-place title={t("{fait} sur {total}", { fait: place.n, total: place.total })}>
          {place.n}/{place.total}
        </span>
      )}
      <button type="button" onClick={siblings.next ?? undefined} disabled={!siblings.next} data-sheet-sibling="next" className={button} aria-label={named(siblings.nextLabel, "→")} title={desktop ? named(siblings.nextLabel, "→") : undefined}>
        <ChevronRight size={17} />
      </button>
    </div>
  );
}

/** Le filet sous le titre, dès que le contenu a défilé dessous : on sait qu'il en reste au-dessus. */
const markScrolled = (head: HTMLElement | null, top: number) => head?.toggleAttribute("data-scrolled", top > 2);

/**
 * Fiche de détail : feuille qui monte du bas sur l'iPhone, tiroir à droite sur ordinateur (la page
 * reste visible ; clic à côté ou Échap pour fermer ; le panneau de l'assistant reste libre).
 *
 * `back` : la fiche a été atteinte depuis une autre — un choix, une fiche dont elle corrige le contenu — ; la flèche
 * de son titre y ramène, sans rien fermer. Le bouton qui valide un formulaire se pose dans `SheetActions` : il reste
 * à portée au bas de la fiche, aussi long que soit le formulaire.
 *
 * `wrapTitle` : le titre est le nom de ce que la fiche montre — un document — ; il passe à la ligne au lieu d'être
 * coupé. `siblings` : la fiche vient d'une liste, et mène à ses voisines (`SheetSiblings`).
 */
export function Sheet({
  open,
  onClose,
  title,
  back,
  wrapTitle,
  siblings,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  back?: (() => void) | null;
  wrapTitle?: boolean;
  siblings?: SheetSiblings | null;
  children: ReactNode;
}) {
  const desktop = useMedia("(min-width: 768px)");
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const around = useRef(siblings);
  around.current = siblings;
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const head = useRef<HTMLDivElement>(null);
  useSheetSteps(open, !!back, root, panel);
  useEffect(() => {
    if (!open) return;
    // Une fiche peut s'ouvrir par-dessus une autre (opération au-dessus du tiroir de forage) :
    // Échap ne ferme que celle du dessus, et la page reste figée tant qu'il en reste une.
    const me = {};
    openSheets.push(me);
    const onKey = (e: KeyboardEvent) => {
      if (openSheets.at(-1) !== me) return;
      if (e.key === "Escape") return closeRef.current();
      const way = siblingKey({ key: e.key, modified: e.altKey || e.ctrlKey || e.metaKey || e.shiftKey, busy: busyWithKeys(e.target) });
      const go = way && around.current?.[way];
      if (!go) return;
      e.preventDefault();
      go();
    };
    document.addEventListener("keydown", onKey);
    // Là où la barre de défilement de la page est réservée — un ordinateur, quelle que soit la largeur de sa
    // fenêtre —, la page reste défilable derrière la fiche : bloquer le défilement retirait la barre et décalait
    // toute la page de sa largeur (et, dans WebKit, changeait la largeur que voient les requêtes média).
    if (!window.matchMedia(PAGE_BAR_MEDIA).matches) document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      openSheets.splice(openSheets.indexOf(me), 1);
      if (!openSheets.length) document.body.style.overflow = "";
    };
  }, [open, desktop]);
  if (!open) return null;
  // Rendu au niveau du document : au-dessus de la barre supérieure et des transitions d'écran.
  if (desktop)
    return createPortal(
      <div ref={root} className="drawer-overlay fixed inset-y-0 left-0 right-[var(--assistant-panel,0px)] z-50 bg-ink/10" onClick={onClose}>
        <aside
          ref={panel}
          role="dialog"
          aria-label={title}
          className="drawer absolute inset-y-0 right-0 flex w-[min(560px,48vw)] flex-col bg-bg shadow-[-16px_0_40px_-8px_rgb(20_20_19/0.18)]"
          onClick={(e) => e.stopPropagation()}
        >
          <div ref={head} className={cn("sheet-head flex shrink-0 items-center gap-1.5 px-5", wrapTitle ? "min-h-[56px] py-2" : "h-[56px]")}>
            {back && (
              <button type="button" onClick={back} data-sheet-back className="-ml-2 grid size-8 shrink-0 place-items-center rounded-md text-muted hover:bg-line/50 hover:text-ink" aria-label={t("Retour")} title={t("Retour")}>
                <ArrowLeft size={17} />
              </button>
            )}
            <h2 className={cn("sheet-title min-w-0 flex-1 font-semibold tracking-[-0.01em]", wrapTitle ? "line-clamp-2 text-[16px] leading-snug [overflow-wrap:anywhere]" : "truncate text-[17px]")} title={wrapTitle ? title : undefined}>
              {title}
            </h2>
            {siblings && <SiblingButtons siblings={siblings} desktop />}
            <button type="button" onClick={onClose} className="grid size-8 shrink-0 place-items-center rounded-md text-muted hover:bg-line/50 hover:text-ink" aria-label={t("Fermer (Échap)")} title={t("Fermer (Échap)")}>
              <X size={16} />
            </button>
          </div>
          <div className="sheet-body flex-1 overflow-y-auto p-5" onScroll={(e) => markScrolled(head.current, e.currentTarget.scrollTop)}>
            <div className="sheet-step">{children}</div>
          </div>
        </aside>
      </div>,
      document.body,
    );
  return createPortal(
    <MobileSheet title={title} onClose={onClose} back={back} wrapTitle={wrapTitle} siblings={siblings} root={root} panel={panel as React.RefObject<HTMLDivElement | null>}>
      {children}
    </MobileSheet>,
    document.body,
  );
}

/** Feuille du bas (iPhone) : monte à l'ouverture ; on la ferme en la faisant glisser vers le bas. */
function MobileSheet({
  title,
  onClose,
  back,
  wrapTitle,
  siblings,
  root,
  panel,
  children,
}: {
  title?: string;
  onClose: () => void;
  back?: (() => void) | null;
  wrapTitle?: boolean;
  siblings?: SheetSiblings | null;
  root: React.RefObject<HTMLDivElement | null>;
  panel: React.RefObject<HTMLDivElement | null>;
  children: ReactNode;
}) {
  const head = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; t: number; dy: number } | null>(null);
  const [dy, setDy] = useState(0);
  const [closing, setClosing] = useState(false);
  const close = () => {
    setClosing(true);
    setTimeout(onClose, 200);
  };
  const onStart = (e: React.TouchEvent) => {
    // Depuis la poignée ou l'en-tête, ou depuis le contenu quand il est en haut de son défilement.
    if ((panel.current?.scrollTop ?? 0) > 0) return;
    drag.current = { y: e.touches[0].clientY, t: Date.now(), dy: 0 };
  };
  const onMove = (e: React.TouchEvent) => {
    if (!drag.current) return;
    const d = e.touches[0].clientY - drag.current.y;
    drag.current.dy = Math.max(0, d);
    setDy(drag.current.dy);
  };
  const onEnd = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.dy > 120 || (d.dy > 40 && Date.now() - d.t < 220)) close();
    else setDy(0);
  };
  const round = "press grid size-8 shrink-0 place-items-center rounded-full bg-card text-muted ring-1 ring-line";
  return (
    <div
      ref={root}
      className={cn("sheet-overlay fixed inset-0 z-[60] flex items-end justify-center bg-black/35 transition-opacity duration-200", closing && "opacity-0")}
      onClick={close}
    >
      <div
        ref={panel}
        role="dialog"
        aria-label={title}
        className="sheet-panel sheet-body safe-bottom max-h-[90dvh] w-full overflow-y-auto overscroll-contain rounded-t-[20px] bg-bg px-4 pb-4 shadow-[0_-8px_30px_rgb(0_0_0/0.12)]"
        style={{ transform: closing ? "translateY(100%)" : dy ? `translateY(${dy}px)` : undefined, transition: drag.current ? "none" : "transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1)" }}
        onClick={(e) => e.stopPropagation()}
        onTouchStart={onStart}
        onTouchMove={onMove}
        onTouchEnd={onEnd}
        onScroll={(e) => markScrolled(head.current, e.currentTarget.scrollTop)}
      >
        <div ref={head} className="sheet-head sticky top-0 z-10 -mx-4 bg-bg/95 px-4 pb-2 pt-2 backdrop-blur">
          <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-line" aria-hidden />
          <div className="flex items-center gap-2.5">
            {back && (
              <button type="button" onClick={back} data-sheet-back className={round} aria-label={t("Retour")}>
                <ArrowLeft size={17} />
              </button>
            )}
            <h2 className={cn("sheet-title min-w-0 flex-1", wrapTitle ? "line-clamp-3 text-[16px] font-semibold leading-snug [overflow-wrap:anywhere]" : "truncate text-[18px] font-bold")}>{title}</h2>
            {siblings && <SiblingButtons siblings={siblings} desktop={false} />}
            <button type="button" onClick={close} className={round} aria-label={t("Fermer")}>
              <X size={16} />
            </button>
          </div>
        </div>
        <div className="sheet-step">{children}</div>
      </div>
    </div>
  );
}

/**
 * Le bas d'une fiche : le bouton qui valide (et, à côté, celui qui renonce). Il reste collé au bas de la fiche tant
 * que le formulaire dépasse — on n'a pas à le chercher sous les champs — et retrouve sa place à la fin du défilement.
 * Se pose dans le formulaire, à la place du bouton : ce qui suit (un « Retirer… ») reste dessous.
 */
export function SheetActions({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("sheet-actions", className)}>{children}</div>;
}
/** Les boutons d'un bas de fiche, partout les mêmes : celui qui valide, et celui qui renonce — toujours à sa gauche, comme dans une question de Pécule. */
export const sheetSubmit = "press rounded-xl bg-accent py-3.5 font-semibold text-white disabled:opacity-40";
export const sheetCancel = "press rounded-xl bg-card py-3.5 font-semibold text-muted ring-1 ring-line";

/**
 * Une action dans une feuille d'actions (menu d'une ligne, sur téléphone) : icône, libellé, précision éventuelle.
 * `accent` : l'action proposée d'abord. Avec `href`, c'est un lien (`download` : un fichier à télécharger).
 */
export function ActionRow({ icon, label, hint, onClick, accent, href, download }: { icon: ReactNode; label: string; hint?: string; onClick?: () => void; accent?: boolean; href?: string; download?: boolean }) {
  const className = cn("press flex w-full items-center gap-3 px-4 py-3 text-left", accent && "card");
  const body = (
    <>
      <span className={cn("shrink-0", accent ? "text-accent" : "text-muted")}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-[15px]", accent && "font-semibold")}>{label}</span>
        {hint && <span className="block truncate text-xs text-muted">{hint}</span>}
      </span>
    </>
  );
  if (href)
    return (
      <a href={href} download={download} onClick={onClick} className={className}>
        {body}
      </a>
    );
  return (
    <button type="button" onClick={onClick} className={className}>
      {body}
    </button>
  );
}

/**
 * Onglets d'une page (ordinateur et iPhone) ; la valeur vit dans l'adresse (?onglet=…) pour le retour arrière.
 * Quand ils ne tiennent pas sur une ligne : sur téléphone, la rangée défile de côté, sous le pouce ; sur ordinateur —
 * la coquille de l'ordinateur, ou une souris dans une fenêtre étroite —, ils passent à la ligne, tous en vue : une
 * rangée qui défile s'y mène mal à la souris et cache ses derniers onglets.
 */
export function Tabs<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string; count?: number }[]; onChange: (v: T) => void }) {
  return (
    <div className="mb-5 flex gap-1 overflow-x-auto md:flex-wrap md:overflow-visible pointer-fine:flex-wrap pointer-fine:overflow-visible" role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={clsx(
            "flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[14px] font-medium transition-colors",
            value === o.value ? "bg-accent text-white" : "text-muted hover:bg-line/60 hover:text-ink",
          )}
        >
          {o.label}
          {o.count != null && <span className="rounded bg-bg px-1.5 text-[11px] text-muted tabular-nums">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

/**
 * Étiquette de filtre sous une recherche (Coffre, Factures) : on la touche pour ne garder qu'un rangement, on la
 * touche de nouveau pour le rendre. Choisie, elle est un aplat de la couleur de l'appli sur téléphone, une pastille
 * pâle au filet de couleur sur ordinateur.
 *
 * Les deux allures ne partagent aucune classe de couleur, et c'est voulu : un thème de l'année peint son dégradé sur
 * tout bouton qui porte `bg-accent`, et le sombre y écrit en foncé (`.bg-accent.text-white`). Un `bg-accent` gardé
 * sous un `md:bg-accent-soft md:text-accent` laissait donc, sur ordinateur, un texte de la couleur de l'appli sur un
 * dégradé de la même couleur (relevé le 13/12/2026 sous le thème de Noël ; un essai refuse ce mélange).
 */
export function FilterChip({ label, count, active, onClick }: { label: string; count?: number; active: boolean; onClick: () => void }) {
  const wide = useMedia("(min-width: 768px)");
  const shape = wide ? "rounded-md border px-2.5 py-1 text-[12.5px]" : "rounded-full px-3 py-1.5 text-sm shadow-sm";
  const on = wide ? "border-accent bg-accent-soft font-medium text-accent" : "bg-accent font-medium text-white";
  const off = wide ? "border-line bg-card text-muted hover:text-ink" : "bg-card text-muted ring-1 ring-line";
  return (
    <button type="button" onClick={onClick} aria-pressed={active} className={clsx("press flex shrink-0 items-center gap-1", shape, active ? on : off)}>
      {label}
      {count != null && count > 0 && <span className="tnum text-[0.85em] opacity-70">{count}</span>}
      {active && <X size={14} aria-hidden />}
    </button>
  );
}

/** Chargement : squelette de cartes (le contenu prend sa place sans saut). */
export function Spinner({ label = t("Chargement…") }: { label?: string }) {
  return (
    <div className="space-y-3 py-2" role="status" aria-label={label}>
      <div className="skeleton h-28 rounded-[var(--radius-card)]" />
      <div className="grid grid-cols-2 gap-3">
        <div className="skeleton h-20 rounded-[var(--radius-card)]" />
        <div className="skeleton h-20 rounded-[var(--radius-card)]" />
      </div>
      <div className="skeleton h-14 rounded-[var(--radius-card)]" />
      <div className="skeleton h-14 rounded-[var(--radius-card)]" />
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="py-12 text-center text-sm text-muted">{children}</div>;
}

export function ErrorBox({ error }: { error: unknown }) {
  return <div className="card p-4 text-sm text-neg">{error instanceof Error ? error.message : t("Erreur inattendue")}</div>;
}

export function Row({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-4 last:border-0 md:px-4 md:py-2.5">
      <span className="text-[15px] md:text-[13px] md:text-muted">{label}</span>
      <span className="tnum text-right text-[15px] font-medium md:text-[13px]">{value}</span>
    </div>
  );
}

export function ProgressBar({ value, className }: { value: number; className?: string }) {
  return (
    <div className={clsx("h-2.5 overflow-hidden rounded-full bg-line/80", className)}>
      <div className="h-full rounded-full bg-accent" style={{ width: `${Math.round(value * 1000) / 10}%` }} />
    </div>
  );
}

/**
 * Pastille d'une banque : pour une banque reliée, le logo donné par Enable Banking quand il fait mieux que l'icône
 * de son site (le serveur en décide : pas de bonne icône, logo ni trop allongé ni trop pâle) ; sinon l'icône du
 * site de la marque ; sinon ses initiales.
 */
export function BankBadge({ bank, size = "lg" }: { bank: string | null; size?: LogoSize }) {
  useBrandsVersion();
  const bankKey = useBankLogoKey(bank);
  const b = (bank ?? "?").toLowerCase();
  const style = b.includes("caisse")
    ? "bg-[#d0121b] text-white"
    : b.includes("bourso")
      ? "bg-[#0a1f44] text-[#ff3e8a]"
      : b.includes("action")
        ? "bg-[#f4b400] text-[#1b2a4a]"
        : b.includes("populaire")
          ? "bg-[#0b3a85] text-white"
          : "bg-accent-soft text-accent";
  const initials = b.includes("caisse") ? "CE" : b.includes("bourso") ? "B" : b.includes("action") ? "AL" : b.includes("populaire") ? "BP" : (bank ?? "?").slice(0, 2).toUpperCase();
  const brand = brandOf(bank);
  const fallback = <span className={cn("grid shrink-0 place-items-center font-bold", size === "sm" ? "size-7 rounded-md text-[10px]" : size === "md" ? "size-9 rounded-[10px] text-xs" : "size-10 rounded-xl text-sm", style)}>{initials}</span>;
  const site = <LogoImg logoKey={brand?.domain ? `d:${brand.domain}` : null} alt={bank ?? ""} size={size} fallback={fallback} />;
  return bankKey ? <LogoImg logoKey={bankKey} alt={bank ?? ""} size={size} fit="contain" fallback={site} /> : site;
}

/** Petite courbe sans axes (SVG pur, sans Recharts pour garder l'accueil léger). */
export function Sparkline({ values, className }: { values: number[]; className?: string }) {
  if (values.length < 2) return null;
  const w = 300;
  const h = 48;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - 4 - ((v - min) / span) * (h - 8)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={clsx("h-12 w-full", className)} aria-hidden>
      <defs>
        <linearGradient id="spark" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--color-accent)" stopOpacity={0.25} />
          <stop offset="100%" stopColor="var(--color-accent)" stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={`${line} L${w},${h} L0,${h} Z`} fill="url(#spark)" />
      <path d={line} fill="none" stroke="var(--color-accent)" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

/** Champ de saisie en carte (montants par défaut, `text` pour du texte libre). */
export function Field({ label, value, onChange, text, placeholder }: { label: string; value: string; onChange: (v: string) => void; text?: boolean; placeholder?: string }) {
  return (
    <label className="card block px-4 py-3">
      <span className="block text-xs text-muted">{label}</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode={text ? "text" : "decimal"}
        placeholder={placeholder}
        className="tnum w-full bg-transparent text-[17px] font-medium outline-none placeholder:text-muted/60"
      />
    </label>
  );
}
