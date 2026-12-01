import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, type Me } from "../api.ts";
import { appLang, applyLang } from "../i18n.ts";
import { Card } from "./ui.tsx";
import { Section, SettingRow } from "./SettingsSection.tsx";
import { LANGS, t, type Lang } from "../../lib/i18n.ts";

/**
 * Langue de Pécule (Réglages → Langue et apparence) : choisie par le membre, gardée sur le serveur — elle le suit sur
 * tous ses appareils, dans les réponses de l'assistant et à la voix. L'appli se recharge dans la langue choisie.
 */
export function LanguageSettings() {
  const qc = useQueryClient();
  const current = appLang();
  const [busy, setBusy] = useState<Lang | null>(null);

  async function choose(lang: Lang) {
    if (lang === current || busy) return;
    setBusy(lang);
    try {
      await api("/auth/language", { method: "PUT", json: { language: lang } });
      // L'identité gardée sur l'appareil porte tout de suite la nouvelle langue : pas d'aller-retour au rechargement.
      qc.setQueryData<Me>(["me"], (me) => (me?.user ? { ...me, user: { ...me.user, language: lang } } : me));
      applyLang(lang);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Langue non enregistrée"));
      setBusy(null);
    }
  }

  return (
    <Section id="langue" title={t("Langue")} scope="moi">
      <Card>
        <SettingRow label={t("Langue de Pécule")} hint={t("Les écrans, les réponses de l'assistant et le mode vocal. Ce qui n'est pas encore traduit reste en français.")}>
          <select value={busy ?? current} disabled={busy !== null} onChange={(e) => void choose(e.target.value as Lang)} aria-label={t("Langue de Pécule")} className="rounded-md border border-line bg-card px-2 py-1.5 text-sm text-ink disabled:opacity-60">
            {LANGS.map((l) => (
              <option key={l.id} value={l.id} lang={l.id}>
                {l.label}
              </option>
            ))}
          </select>
        </SettingRow>
      </Card>
    </Section>
  );
}
