import { Segmented } from "./ui.tsx";
import { cn } from "../cn.ts";
import { useAppearance, useDensity, useStyle, useTheme, type Density } from "../theme.ts";
import { ACCENTS, type SeasonMode } from "../../lib/seasons.ts";
import { STYLES, styleHasSeasons, styleOf } from "../../lib/styles.ts";
import { t } from "../../lib/i18n.ts";

/*
 * L'allure de Pécule sur cet appareil : le style, clair ou sombre, la couleur, la densité (ordinateur), les thèmes
 * de l'année. Les mêmes commandes servent à Réglages → Langue et apparence et à l'étape « À ton goût » de la présentation de
 * bienvenue : ce qu'on choisit à l'une se retrouve à l'autre, et s'applique aussitôt à l'écran qu'on a sous les yeux.
 * Un style peut imposer le sombre, ou laisser de côté les thèmes de l'année (src/lib/styles.ts) : la commande
 * concernée le dit, et garde le choix du membre pour le jour où il change de style.
 */

/**
 * Style de l'appli : son allure d'ensemble et la forme de son menu. Chaque style se montre par une vignette, dessinée
 * à ses couleurs quelles que soient celles de l'écran (styles/index.css, `.style-thumb`).
 */
export function StyleChoice() {
  const [style, setStyle] = useStyle();
  return (
    // Trois vignettes de front quand la place de la commande le permet, pas quand la fenêtre est large.
    <div className="@container">
      <div role="radiogroup" aria-label={t("Style")} className="grid max-w-xl grid-cols-2 gap-2.5 @[24rem]:grid-cols-3">
        {STYLES.map((s) => (
          <button key={s.id} type="button" role="radio" aria-checked={style === s.id} onClick={() => setStyle(s.id)} className={cn("press rounded-2xl bg-card p-2 text-left ring-1", style === s.id ? "ring-2 ring-accent" : "ring-line")}>
            <span className="style-thumb" data-thumb={s.id} data-nav={s.nav} aria-hidden>
              <span className="st-menu" />
              <span className="st-card">
                <span className="st-line" />
              </span>
              <span className="st-card" />
            </span>
            <span className="mt-2 block px-1 text-[14.5px] font-semibold leading-tight">{s.label}</span>
            <span className="block px-1 pb-0.5 text-[12.5px] leading-snug text-muted">{s.hint}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Clair, sombre, ou comme l'appareil. */
export function ThemeChoice() {
  const [theme, setTheme] = useTheme();
  const [style] = useStyle();
  // Un style toujours sombre : la commande le montre, et ne se règle pas tant qu'il est choisi.
  const forced = styleOf(style).scheme === "sombre";
  const why = forced ? t("Le style {nom} est toujours sombre.", { nom: styleOf(style).label }) : undefined;
  return (
    <Segmented
      value={forced ? "sombre" : theme}
      onChange={setTheme}
      options={[
        { value: "auto", label: t("Auto"), disabled: forced, title: why },
        { value: "clair", label: t("Clair"), disabled: forced, title: why },
        { value: "sombre", label: t("Sombre"), title: why },
      ]}
    />
  );
}

/** La couleur de l'appli : boutons, liens, ce qui est choisi. Chaque pastille montre sa teinte en clair et en sombre. */
export function AccentChoice() {
  const { accent, setAccent } = useAppearance();
  return (
    <div className="flex flex-wrap gap-2">
      {ACCENTS.map((a) => (
        <button
          key={a.id}
          type="button"
          onClick={() => setAccent(a.id)}
          aria-pressed={accent === a.id}
          className={cn("press flex items-center gap-2 rounded-full bg-card py-1.5 pl-1.5 pr-3 text-[14px] ring-1", accent === a.id ? "font-semibold ring-2 ring-ink" : "ring-line")}
        >
          <span className="size-6 rounded-full" style={{ background: `linear-gradient(135deg, ${a.light} 50%, ${a.dark} 50%)` }} />
          {a.label}
        </button>
      ))}
    </div>
  );
}

/** Thèmes de l'année : fêtes et saisons, fêtes seulement, ou aucun (le réglage d'origine). */
export function SeasonChoice() {
  const { seasons, setSeasons } = useAppearance();
  const [style] = useStyle();
  // Les thèmes de l'année habillent le style d'origine : avec un autre, le réglage attend.
  const off = !styleHasSeasons(style);
  const why = off ? t("Les thèmes de l'année ne s'appliquent pas au style {nom}.", { nom: styleOf(style).label }) : undefined;
  return (
    <Segmented<SeasonMode>
      value={off ? "aucun" : seasons}
      onChange={setSeasons}
      options={[
        { value: "tout", label: t("Fêtes et saisons"), disabled: off, title: why },
        { value: "fetes", label: t("Fêtes seulement"), disabled: off, title: why },
        { value: "aucun", label: t("Aucun##thème"), title: why },
      ]}
    />
  );
}

/** Densité de l'affichage, sur ordinateur : aérée, ou compacte (marges et lignes resserrées, texte inchangé). */
export function DensityChoice() {
  const [density, setDensity] = useDensity();
  return (
    <Segmented<Density>
      value={density}
      onChange={setDensity}
      options={[
        { value: "aeree", label: t("Aérée") },
        { value: "compacte", label: t("Compacte") },
      ]}
    />
  );
}
