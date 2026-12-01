import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, useMe } from "../api.ts";
import { Card } from "./ui.tsx";
import { NameList, Section, SettingRow, Switch } from "./SettingsSection.tsx";
import { CurrencySelect, currencyName } from "./CurrencySelect.tsx";
import { DateBasisSwitch } from "./DateBasisSwitch.tsx";
import { FRENCH_MODULES, MODULES, MODULE_INFO, type ModuleId } from "../../lib/modules.ts";
import { COUNTRIES, isFrance, regionOf, type Region } from "../../lib/countries.ts";
import { locale, t, tn } from "../../lib/i18n.ts";
import { ask } from "./Ask.tsx";

type Household = { members: { id: number; name: string }[]; people: string[]; proInstitutions: string[]; modulesOff: ModuleId[] } & Region;
type CurrencyPreview = { from: string; to: string; transactions: number; accounts: number; since: string | null };

/** Nom d'un pays dans la langue de l'appli. */
export function countryName(code: string): string {
  try {
    return new Intl.DisplayNames([locale()], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Fuseaux horaires connus du navigateur (à défaut, ceux des pays proposés). */
export const timeZones = (): string[] => {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch {
    return [...new Set(Object.values(COUNTRIES).map(([, zone]) => zone))].sort();
  }
};


/**
 * Réglages → Foyer : le pays, la devise et le fuseau, les écrans facultatifs que le foyer garde, et les banques dont
 * les comptes sont professionnels. Tout le foyer lit ces réglages ; seul l'administrateur les change.
 */
export function HouseholdSettings() {
  const qc = useQueryClient();
  const me = useMe();
  const admin = me.data?.user?.admin === true;
  const household = useQuery({ queryKey: ["household"], queryFn: () => api<Household>("/household") });
  const data = household.data;

  const save = useMutation({
    mutationFn: (body: Partial<Pick<Household, "people" | "proInstitutions" | "modulesOff" | "country" | "timeZone">>) => api<Household>("/household", { method: "PUT", json: body }),
    onSuccess: (r) => {
      qc.setQueryData(["household"], r);
      // Le menu suit tout de suite : la liste des écrans retirés voyage avec l'identité.
      void qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("Réglage non enregistré")),
  });

  const off = data?.modulesOff ?? [];
  const select = "max-w-[11.5rem] rounded-md border border-line bg-card px-2 py-1.5 text-sm text-ink disabled:opacity-60 md:max-w-[18rem]";
  const locked = !admin || !data || save.isPending;

  /** Changer de pays : son fuseau habituel suit ; hors de France, les écrans qui lisent des documents français sortent du menu. */
  function changeCountry(country: string) {
    if (!data || country === data.country) return;
    const leavingFrance = isFrance(data.country) && !isFrance(country);
    save.mutate(
      { country, timeZone: regionOf(country).timeZone, ...(leavingFrance ? { modulesOff: [...new Set([...off, ...FRENCH_MODULES])] } : {}) },
      { onSuccess: () => toast.success(leavingFrance ? t("Pays enregistré. Les écrans Impôts et Retraite, qui lisent des documents français, sont retirés : tu peux les remettre plus bas.") : t("Pays enregistré")) },
    );
  }

  /** Changer la devise du foyer : on dit d'abord ce qui sera recalculé, puis on le fait sur confirmation. */
  const [changing, setChanging] = useState(false);
  async function changeCurrency(currency: string) {
    if (!data || currency === data.currency) return;
    setChanging(true);
    try {
      const p = await api<CurrencyPreview>(`/household/currency/${currency}`);
      const what = p.transactions
        ? tn(
            "{n} opération et les soldes seront recalculés d'après la devise de chaque compte, au cours du jour de chaque opération.",
            "{n} opérations et les soldes seront recalculés d'après la devise de chaque compte, au cours du jour de chaque opération.",
            p.transactions,
          )
        : t("Aucune opération n'est encore enregistrée : seul l'affichage change.");
      const question = `${t("Passer la devise du foyer de {avant} à {apres} ?", { avant: currencyName(p.from), apres: currencyName(p.to) })}\n\n${what}\n\n${t("Les montants saisis à la main (budgets, objectifs, placements, biens, crédits, bulletins) gardent leur chiffre : à revoir ensuite.")}`;
      if (!(await ask(question, { action: t("Changer de devise") }))) return;
      const r = await api<Household>("/household/currency", { method: "PUT", json: { currency } });
      qc.setQueryData(["household"], r);
      toast.success(t("Devise du foyer enregistrée"));
      await qc.invalidateQueries();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Réglage non enregistré"));
    } finally {
      setChanging(false);
    }
  }
  const toggle = (m: ModuleId, shown: boolean) => save.mutate({ modulesOff: shown ? off.filter((x) => x !== m) : [...off, m] });

  return (
    <>
      <Section id="pays" title={t("Pays et devise")} scope="foyer">
        <Card className="divide-y divide-line">
          <SettingRow label={t("Pays")}>
            <select value={data?.country ?? "FR"} disabled={locked} onChange={(e) => changeCountry(e.target.value)} aria-label={t("Pays")} className={select}>
              {Object.keys(COUNTRIES)
                .map((code) => ({ code, name: countryName(code) }))
                .sort((a, b) => a.name.localeCompare(b.name, locale()))
                .map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
            </select>
          </SettingRow>
          <SettingRow label={t("Devise du foyer")} hint={t("Celle de tous les totaux, des budgets et du patrimoine.")}>
            {admin && data ? <CurrencySelect value={data.currency} onChange={changeCurrency} className={`${select} ${changing ? "opacity-60" : ""}`} label={t("Devise du foyer")} /> : <span className="text-sm text-muted">{data ? currencyName(data.currency) : "—"}</span>}
          </SettingRow>
          <SettingRow label={t("Fuseau horaire")} hint={t("Il dit quel jour on est : échéances, notifications, résumé du lundi.")}>
            <select value={data?.timeZone ?? "Europe/Paris"} disabled={locked} onChange={(e) => save.mutate({ timeZone: e.target.value }, { onSuccess: () => toast.success(t("Fuseau horaire enregistré")) })} aria-label={t("Fuseau horaire")} className={select}>
              {timeZones().map((zone) => (
                <option key={zone} value={zone}>
                  {zone.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </SettingRow>
          <SettingRow
            wide
            label={t("Achats par carte")}
            hint={t("Le jour où ils comptent, sur tous les écrans : le jour de l'achat, ou le jour où la banque les prélève (le mois suivant pour une carte à débit différé).")}
          >
            <div className="flex md:justify-end">
              <DateBasisSwitch />
            </div>
          </SettingRow>
        </Card>
        <p className="mt-2 px-1 text-xs text-muted">
          {t("Un compte tenu dans une autre devise garde ses montants d'origine ; ils sont convertis au cours de référence de la Banque centrale européenne du jour de chaque opération. Le calendrier fiscal et certaines fêtes ne valent qu'en France.")}
        </p>
      </Section>

      <Section id="ecrans" title={t("Écrans affichés")} scope="foyer">
        <Card className="divide-y divide-line">
          {MODULES.map((m) => (
            <SettingRow key={m} toggle label={t(MODULE_INFO[m].label)} hint={t(MODULE_INFO[m].hint)}>
              <Switch checked={!off.includes(m)} disabled={locked} label={t(MODULE_INFO[m].label)} onChange={(shown) => toggle(m, shown)} />
            </SettingRow>
          ))}
        </Card>
        <p className="mt-2 px-1 text-xs text-muted">
          {t("Un écran retiré sort du menu, de la recherche et des raccourcis pour tout le foyer. Ses données restent en place : le remettre les retrouve telles quelles.")}
          {!admin && ` ${t("Seul l'administrateur du foyer peut changer ces réglages.")}`}
        </p>
      </Section>

      <Section id="banques" title={t("Comptes professionnels")} scope="foyer">
        <Card>
          <SettingRow stacked label={t("Banques des comptes professionnels")} hint={t("Les comptes de ces banques sont rangés à part, masqués et hors statistiques dès leur arrivée.")}>
            <NameList
              values={data?.proInstitutions ?? []}
              readOnly={!admin}
              busy={save.isPending}
              placeholder={t("Nom de la banque")}
              empty={t("Aucune banque pour l'instant.")}
              onChange={(proInstitutions) => save.mutate({ proInstitutions }, { onSuccess: () => toast.success(t("Foyer enregistré")) })}
            />
          </SettingRow>
        </Card>
      </Section>
    </>
  );
}

/**
 * Réglages → Membres : les personnes du foyer qui ne se connectent pas (un enfant). Leurs comptes portent leur prénom
 * et leur sont attribués. Tout le foyer lit ce réglage ; seul l'administrateur le change.
 */
export function PeopleSettings() {
  const qc = useQueryClient();
  const admin = useMe().data?.user?.admin === true;
  const household = useQuery({ queryKey: ["household"], queryFn: () => api<Household>("/household") });
  const save = useMutation({
    mutationFn: (body: Pick<Household, "people">) => api<Household>("/household", { method: "PUT", json: body }),
    onSuccess: (r) => {
      qc.setQueryData(["household"], r);
      toast.success(t("Foyer enregistré"));
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("Réglage non enregistré")),
  });
  return (
    <Section id="personnes" title={t("Personnes sans connexion")} scope="foyer">
      <Card>
        <SettingRow stacked label={t("Prénoms")} hint={t("Un enfant, par exemple : ses comptes portent son prénom et lui sont attribués.")}>
          <NameList values={household.data?.people ?? []} readOnly={!admin} busy={save.isPending} placeholder={t("Prénom")} empty={t("Personne pour l'instant.")} onChange={(people) => save.mutate({ people })} />
        </SettingRow>
      </Card>
    </Section>
  );
}
