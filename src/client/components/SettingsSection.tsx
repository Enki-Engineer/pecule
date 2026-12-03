import { createContext, useContext, useState, type ReactNode } from "react";
import { ChevronDown, X } from "lucide-react";
import { cn } from "../cn.ts";
import { t, tk } from "../../lib/i18n.ts";

/*
 * Les briques d'un écran de réglages : une section (un titre, et la pastille qui dit qui le réglage concerne), une
 * ligne (un nom, une phrase, la commande à droite) et un interrupteur. Dans un bloc dépliable (Connexions), le bloc
 * porte déjà le titre.
 */

/** Qui un réglage concerne : l'appareil qu'on utilise, le membre connecté, tout le foyer — ou l'administrateur seul. */
export type Scope = "appareil" | "moi" | "foyer" | "admin";
const SCOPES: Record<Scope, string> = { appareil: tk("Cet appareil"), moi: tk("Moi"), foyer: tk("Tout le foyer"), admin: tk("Administrateur") };

export function ScopeChip({ scope }: { scope: Scope }) {
  return (
    <span data-scope={scope} className="shrink-0 whitespace-nowrap rounded-full bg-line/70 px-2 py-[3px] text-[11.5px] font-semibold leading-none text-muted">
      {t(SCOPES[scope])}
    </span>
  );
}

const Bare = createContext(false);

/** Rend les sections qu'il contient sans leur titre (le bloc qui les accueille l'affiche déjà). */
export function BareSections({ children }: { children: ReactNode }) {
  return <Bare.Provider value={true}>{children}</Bare.Provider>;
}

export function Section({ id, title, scope, children }: { id: string; title: string; scope?: Scope; children: ReactNode }) {
  const bare = useContext(Bare);
  if (bare) return <div id={id}>{children}</div>;
  return (
    <section id={id} className="scroll-mt-20">
      <div className="mb-2 flex items-center gap-2 px-1">
        <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
        {scope && <ScopeChip scope={scope} />}
      </div>
      {children}
    </section>
  );
}

/**
 * Une ligne de réglage, dans une carte : son nom, une phrase qui dit ce qu'il fait, et sa commande à droite.
 * `stacked` : la commande passe dessous (une rangée de choix trop large pour tenir à droite). `wide` : une commande
 * large (trois choix côte à côte) — à droite quand la ligne en a la place, dessous sinon (téléphone, fenêtre
 * étroite). `toggle` : toute la ligne est l'étiquette de son interrupteur.
 */
export function SettingRow({ label, hint, children, stacked = false, wide = false, toggle = false, id }: { label: ReactNode; hint?: ReactNode; children?: ReactNode; stacked?: boolean; wide?: boolean; toggle?: boolean; id?: string }) {
  const text = (
    <span className="min-w-0 flex-1">
      <span className="block text-[15px] font-medium">{label}</span>
      {hint && <span className="mt-0.5 block text-xs leading-snug text-muted">{hint}</span>}
    </span>
  );
  if (stacked)
    return (
      <div id={id} className="scroll-mt-20 px-4 py-3">
        {text}
        <div className="mt-2.5">{children}</div>
      </div>
    );
  // La commande large se pose à droite quand la ligne elle-même en a la place, pas quand la fenêtre est large :
  // dans une fenêtre d'ordinateur étroite, à côté du menu des réglages, la ligne n'a que la largeur d'un téléphone.
  if (wide)
    return (
      <div id={id} className="@container scroll-mt-20 px-4 py-3">
        <div className="flex flex-col gap-2.5 @xl:flex-row @xl:items-center @xl:justify-between @xl:gap-4">
          {text}
          <div className="@xl:w-[21rem] @xl:shrink-0">{children}</div>
        </div>
      </div>
    );
  const Tag = toggle ? "label" : "div";
  return (
    <Tag id={id} className={cn("flex scroll-mt-20 items-center justify-between gap-4 px-4 py-3", toggle && "cursor-pointer")}>
      {text}
      {children && <span className="shrink-0">{children}</span>}
    </Tag>
  );
}

/** Interrupteur : ce qui s'allume et s'éteint. La case à cocher reste pour choisir dans une liste. */
export function Switch({ checked, onChange, disabled = false, label }: { checked: boolean; onChange: (on: boolean) => void; disabled?: boolean; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn("relative inline-flex h-[26px] w-[44px] shrink-0 items-center rounded-full p-[3px] transition-colors disabled:opacity-60", checked ? "bg-accent" : "bg-muted/40")}
    >
      <span className={cn("size-5 rounded-full bg-card shadow-[0_1px_2px_rgb(0_0_0/0.3)] transition-transform", checked && "translate-x-[18px]")} />
    </button>
  );
}

/** Ce qui sert rarement se replie derrière un lien : il s'ouvre sur place, et dit qu'il est ouvert. */
export function Disclosure({ show, hide, children, defaultOpen = false }: { show: string; hide: string; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="press inline-flex items-center gap-1 text-[13.5px] font-medium text-accent">
        {open ? hide : show}
        <ChevronDown size={15} className={cn("transition-transform", open && "rotate-180")} />
      </button>
      {open && <div className="mt-3">{children}</div>}
    </>
  );
}

/**
 * Une liste de noms (les personnes sans connexion, les banques des comptes professionnels) : chaque nom dans sa
 * pastille, qu'on retire d'un geste, et un champ pour en ajouter un. Chaque geste est enregistré aussitôt.
 * `readOnly` : la liste se lit sans se changer (un membre qui n'est pas l'administrateur).
 */
export function NameList({ values, onChange, placeholder, empty, readOnly = false, busy = false }: { values: string[]; onChange: (next: string[]) => void; placeholder: string; empty: string; readOnly?: boolean; busy?: boolean }) {
  const [name, setName] = useState("");
  const add = () => {
    const next = name.trim();
    if (!next) return;
    setName("");
    if (!values.some((v) => v.toLocaleLowerCase() === next.toLocaleLowerCase())) onChange([...values, next]);
  };
  return (
    <div>
      {values.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {values.map((v) => (
            <li key={v} className={cn("inline-flex items-center gap-1 rounded-full bg-line/70 py-1 pl-3 text-sm font-medium", readOnly ? "pr-3" : "pr-1")}>
              {v}
              {!readOnly && (
                <button type="button" disabled={busy} onClick={() => onChange(values.filter((x) => x !== v))} aria-label={t("Retirer {nom}", { nom: v })} title={t("Retirer {nom}", { nom: v })} className="press grid size-7 place-items-center rounded-full text-muted hover:bg-card hover:text-ink disabled:opacity-50">
                  <X size={14} />
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">{empty}</p>
      )}
      {!readOnly && (
        <form
          className="mt-3 flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={placeholder} aria-label={placeholder} maxLength={60} className="h-10 min-w-0 flex-1 rounded-lg bg-bg px-3 text-[16px] ring-1 ring-line md:text-[14px]" />
          <button type="submit" disabled={busy || !name.trim()} className="press h-10 shrink-0 rounded-lg bg-accent px-4 text-sm font-semibold text-white disabled:opacity-50">
            {t("Ajouter")}
          </button>
        </form>
      )}
    </div>
  );
}
