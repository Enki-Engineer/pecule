import { toast } from "sonner";
import { Card } from "./ui.tsx";
import { Section, SettingRow, Switch } from "./SettingsSection.tsx";
import { useFun, useSetFun } from "../fun.ts";
import { FUN_UNITS } from "../../lib/fun.ts";
import { SEASONS } from "../../lib/seasons.ts";
import { t } from "../../lib/i18n.ts";

/** Équivalences amusantes : interrupteur du membre (tous ses appareils), avec l'unité du thème affiché en exemple. */
export function FunSettings() {
  const fun = useFun();
  const save = useSetFun();
  const unit = fun.season ? FUN_UNITS[fun.season] : null;
  const sample = fun.season ? fun.themed(100) : null;
  return (
    <Section id="equivalences" title={t("Équivalences amusantes")} scope="moi">
      <Card>
        <SettingRow
          toggle
          label={t("Lire les dépenses autrement")}
          hint={
            <>
              {t("Pendant un thème, dans l'unité du moment — litres de bière à la Saint-Patrick, kilos de bonbons à Halloween — et, toute l'année, en temps de travail d'après tes bulletins de paie. Aucun montant ne change.")}
              {!fun.priced && <> {t("Les unités des thèmes ont un prix fixé en euros : dans une autre devise, seule l'équivalence en temps de travail s'affiche.")}</>}
              {fun.enabled && fun.priced && unit && fun.season && (
                <>
                  {" "}
                  {sample
                    ? t("En ce moment ({theme}) : {unite}, soit 100 € ≈ {equivalent}.", { theme: SEASONS[fun.season].label, unite: `${unit.emoji} ${unit.ref}`, equivalent: sample.text })
                    : t("En ce moment ({theme}) : {unite}.", { theme: SEASONS[fun.season].label, unite: `${unit.emoji} ${unit.ref}` })}
                </>
              )}
            </>
          }
        >
          <Switch
            checked={fun.enabled}
            disabled={!fun.loaded || save.isPending}
            label={t("Équivalences amusantes")}
            onChange={(on) =>
              save.mutate(on, {
                onSuccess: () => toast.success(on ? t("Équivalences activées") : t("Équivalences désactivées")),
                onError: (err) => toast.error(err instanceof Error ? err.message : t("Réglage non enregistré")),
              })
            }
          />
        </SettingRow>
      </Card>
    </Section>
  );
}
