import { useEffect } from "react";
import clsx from "clsx";
import { homeIconId, LOGO_FONDS, LOGO_THEMES, logoSrc, type LogoId } from "../../lib/logo.ts";
import { SEASONS } from "../../lib/seasons.ts";
import { useAppearance, useLogo, useSeason } from "../theme.ts";
import { shellNote, shellOnLinux, shellOnWindows, useShell } from "../desktop.ts";
import { Card } from "./ui.tsx";
import { Disclosure, Section, SettingRow } from "./SettingsSection.tsx";
import { t } from "../../lib/i18n.ts";

function Choice({ id, label, selected, onSelect }: { id: LogoId; label: string; selected: boolean; onSelect: () => void }) {
  return (
    <button type="button" onClick={onSelect} aria-pressed={selected} className="press flex flex-col items-center gap-1.5 text-center md:w-[68px]">
      <img src={logoSrc(id)} alt="" className={clsx("size-14 rounded-[13px] ring-offset-2 ring-offset-bg", selected ? "ring-2 ring-ink" : "ring-1 ring-line")} />
      <span className={clsx("text-[11.5px] leading-tight", selected ? "font-semibold" : "text-muted")}>{label}</span>
    </button>
  );
}

/** Logo (réglages de l'appareil) : fond du coffre de tous les jours, et icône de l'appli installée — figée à l'installation, sur l'iPhone comme dans le Dock du Mac ; dans l'appli de bureau, celle que sa fenêtre pose. */
export function LogoSettings() {
  const { fond, setFond, home, setHome } = useLogo();
  const season = useSeason();
  const { seasons } = useAppearance();
  const installed = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  // Dans l'appli de bureau, l'icône choisie est celle du Dock — sous Windows, celle de la barre des tâches ; sous
  // Linux, celle de la fenêtre, que le bureau montre où il montre l'icône d'une fenêtre : sa fenêtre la pose dès
  // qu'elle change.
  const shell = useShell();
  const windows = shell && shellOnWindows();
  const linux = shell && shellOnLinux();
  const dock = homeIconId(home, fond);
  useEffect(() => {
    if (shell) shellNote("icone", { id: dock });
  }, [shell, dock]);
  return (
    <Section id="logo" title={t("Logo et icône")} scope="appareil">
      <Card className="divide-y divide-line">
        <SettingRow
          stacked
          label={t("Logo")}
          hint={
            season
              ? t("Le coffre de tous les jours, sur le fond de ton choix. Dans l'appli et dans l'onglet du navigateur, il prend tout seul le décor du thème du moment (en ce moment : {theme}).", { theme: SEASONS[season].label })
              : seasons === "aucun"
                ? t("Le coffre de tous les jours, sur le fond de ton choix. Si tu actives les thèmes de l'année, il prend dans l'appli et dans l'onglet du navigateur le décor du thème du moment.")
                : t("Le coffre de tous les jours, sur le fond de ton choix. Dans l'appli et dans l'onglet du navigateur, il prend tout seul le décor du thème du moment.")
          }
        >
          <div className="grid grid-cols-5 gap-x-2 gap-y-3 md:flex md:flex-wrap">
            {LOGO_FONDS.map((f) => (
              <Choice key={f.id} id={f.id} label={f.label} selected={fond === f.id} onSelect={() => setFond(f.id)} />
            ))}
          </div>
        </SettingRow>
        {/* L'icône de l'appli installée : dix-sept choix, qu'on ne change presque jamais — ils se déplient. */}
        <SettingRow stacked label={shell ? (windows ? t("Icône dans la barre des tâches") : linux ? t("Icône de la fenêtre") : t("Icône dans le Dock")) : t("Icône sur l'écran d'accueil")} hint={home === null ? t("Comme le logo") : SEASONS[home].label}>
          <Disclosure show={t("Choisir une icône")} hide={t("Masquer les icônes")}>
            <div className="grid grid-cols-5 gap-x-2 gap-y-3 md:flex md:flex-wrap">
              <Choice id={fond} label={t("Comme le logo")} selected={home === null} onSelect={() => setHome(null)} />
              {LOGO_THEMES.map((x) => (
                <Choice key={x} id={x} label={SEASONS[x].label} selected={home === x} onSelect={() => setHome(x)} />
              ))}
            </div>
            {shell ? (
              <p className="mt-3 text-xs text-muted">
                {windows
                  ? t("L'icône change dans la barre des tâches tant que Pécule est ouvert ; une fois fermé, il reprend son coffre d'origine.")
                  : linux
                    ? t("L'icône change sur la fenêtre de Pécule tant qu'il est ouvert, là où ton bureau montre l'icône d'une fenêtre ; l'icône de l'appli elle-même garde son coffre d'origine.")
                    : t("L'icône change dans le Dock tant que Pécule est ouvert ; une fois quitté, il y reprend son coffre d'origine.")}
              </p>
            ) : (
              <>
                <p className="mt-3 text-xs text-muted">
                  {t("L'iPhone garde l'icône du jour où Pécule a été ajouté à l'écran d'accueil : elle ne peut pas changer toute seule. Pour en changer, ouvre Pécule dans Safari, choisis l'icône ici, supprime l'ancienne de l'écran d'accueil, puis Partager → « Sur l'écran d'accueil ». Il faudra te reconnecter et réactiver les notifications.")}
                </p>
                <p className="mt-1 text-xs text-muted">{t("Sur Mac, Safari lit l'icône à l'ouverture de la page : après ton choix, recharge la page, puis Fichier → « Ajouter au Dock ». Une icône déjà dans le Dock garde son dessin : supprime-la d'abord.")}</p>
                {installed && <p className="mt-1 text-xs font-medium text-ink">{t("Tu es dans l'appli installée : fais ce choix depuis Safari, c'est lui qui crée l'icône.")}</p>}
              </>
            )}
          </Disclosure>
        </SettingRow>
      </Card>
    </Section>
  );
}
