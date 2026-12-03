import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, useMe } from "../api.ts";
import { Card, Segmented, Spinner } from "./ui.tsx";
import { SettingRow, Switch } from "./SettingsSection.tsx";
import { PREFS_KEY, refreshAttention } from "./Attention.tsx";
import { dateLong } from "../format.ts";
import { ATTENTION_INFO, ATTENTION_KINDS, STALE_DAYS, type AttentionKind, type StaleDays } from "../../lib/attention.ts";
import { t, tk } from "../../lib/i18n.ts";

/*
 * Réglages → Notifications → À traiter : ce que Pécule signale au membre, pour lui seul et sur tous ses appareils
 * (src/lib/attention.ts). Un interrupteur par genre de ligne, l'âge à partir duquel une valeur saisie à la main
 * date, et les lignes mises de côté depuis « À traiter », à signaler de nouveau d'un geste. Chaque geste est
 * enregistré aussitôt.
 */

type Hidden = { key: string; kind: AttentionKind; name: string | null; until: string | null };
type Prefs = { off: AttentionKind[]; staleDays: StaleDays; hidden: Hidden[] };

const AGES: Record<StaleDays, string> = { 30: tk("1 mois"), 90: tk("3 mois"), 180: tk("6 mois"), 365: tk("1 an") };

export function AttentionSettings() {
  const qc = useQueryClient();
  const admin = useMe().data?.user?.admin === true;
  const prefs = useQuery({ queryKey: PREFS_KEY, queryFn: () => api<Prefs>("/attention/prefs") });
  const done = (data: Prefs) => {
    qc.setQueryData(PREFS_KEY, data);
    void refreshAttention(qc);
  };
  const failed = (e: unknown) => toast.error(e instanceof Error ? e.message : t("Enregistrement impossible"));
  const save = useMutation({
    mutationFn: (patch: { kinds?: Partial<Record<AttentionKind, boolean>>; staleDays?: StaleDays }) => api<Prefs>("/attention/prefs", { method: "PUT", json: patch }),
    onSuccess: done,
    onError: failed,
  });
  const restore = useMutation({
    mutationFn: (key: string) => api<Prefs>(`/attention/hidden/${encodeURIComponent(key)}`, { method: "DELETE" }),
    onSuccess: done,
    onError: failed,
  });

  if (!prefs.data) return prefs.isError ? null : <Spinner />;
  const { off, staleDays, hidden = [] } = prefs.data;
  // Les alertes techniques ne se lisent que par l'administrateur : lui seul en a la ligne, donc l'interrupteur.
  const kinds = ATTENTION_KINDS.filter((k) => !ATTENTION_INFO[k].admin || admin);
  return (
    <div className="space-y-3">
      <p className="px-1 text-sm text-muted">{t("Ce que tu coupes ici ne s'affiche plus dans « À traiter », ni en pastille dans le menu. Les écrans, eux, ne changent pas.")}</p>
      <Card className="divide-y divide-line">
        {kinds.map((k) => (
          <div key={k} data-kind={k}>
            <SettingRow toggle label={t(ATTENTION_INFO[k].label)} hint={t(ATTENTION_INFO[k].hint)}>
              <Switch checked={!off.includes(k)} disabled={save.isPending} label={t(ATTENTION_INFO[k].label)} onChange={(on) => save.mutate({ kinds: { [k]: on } })} />
            </SettingRow>
            {k === "valeurs" && !off.includes(k) && (
              <SettingRow wide label={t("Une valeur date après")} hint={t("Passé cet âge, une valeur saisie à la main est à mettre à jour.")}>
                <Segmented value={String(staleDays)} options={STALE_DAYS.map((d) => ({ value: String(d), label: t(AGES[d]) }))} onChange={(v) => save.mutate({ staleDays: Number(v) as StaleDays })} />
              </SettingRow>
            )}
          </div>
        ))}
      </Card>
      {hidden.length > 0 && (
        <div id="mises-de-cote">
          <h3 className="mb-1.5 mt-4 px-1 text-[13.5px] font-semibold text-ink">{t("Lignes mises de côté")}</h3>
          <Card className="divide-y divide-line">
            {hidden.map((h) => (
              <div key={h.key} data-hidden={h.key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-4 py-3">
                <span className="min-w-0 flex-1 basis-40">
                  <span className="block text-[15px] font-medium">{h.name ?? t(ATTENTION_INFO[h.kind].label)}</span>
                  <span className="mt-0.5 block text-xs leading-snug text-muted">
                    {h.name ? `${t(ATTENTION_INFO[h.kind].label)} · ` : ""}
                    {h.until ? t("revient le {date}", { date: dateLong(h.until) }) : t("n'est plus signalée")}
                  </span>
                </span>
                <button type="button" disabled={restore.isPending} onClick={() => restore.mutate(h.key)} className="press rounded-lg bg-bg px-3 py-1.5 text-[13.5px] font-medium text-accent ring-1 ring-line disabled:opacity-50">
                  {t("Signaler de nouveau")}
                </button>
              </div>
            ))}
          </Card>
        </div>
      )}
    </div>
  );
}
