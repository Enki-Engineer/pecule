import { Segmented } from "./ui.tsx";
import { cn } from "../cn.ts";
import { useAppearance, useDensity, useTheme, type Density } from "../theme.ts";
import { ACCENTS, type SeasonMode } from "../../lib/seasons.ts";
import { t } from "../../lib/i18n.ts";

/*
 * L'allure de Pécule sur cet appareil : clair ou sombre, la couleur, la densité (ordinateur), les thèmes de l'année.
 * Les mêmes commandes servent à Réglages → Apparence et à l'étape « À ton goût » de la présentation de bienvenue :
 * ce qu'on choisit à l'une se retrouve à l'autre, et s'applique aussitôt à l'écran qu'on a sous les yeux.
 */

/** Clair, sombre, ou comme l'appareil. */
export function ThemeChoice() {
  const [theme, setTheme] = useTheme();
  return (
    <Segmented
      value={theme}
      onChange={setTheme}
      options={[
        { value: "auto", label: t("Auto") },
        { value: "clair", label: t("Clair") },
        { value: "sombre", label: t("Sombre") },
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
  return (
    <Segmented<SeasonMode>
      value={seasons}
      onChange={setSeasons}
      options={[
        { value: "tout", label: t("Fêtes et saisons") },
        { value: "fetes", label: t("Fêtes seulement") },
        { value: "aucun", label: t("Aucun##thème") },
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
