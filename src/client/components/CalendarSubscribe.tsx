import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarCheck, CalendarPlus } from "lucide-react";
import { toast } from "sonner";
import { api, useDemo } from "../api.ts";
import { useDesktop, useShell } from "../desktop.ts";
import { dateFr, timeAgo } from "../format.ts";
import { cn } from "../cn.ts";
import { Card, Sheet, SheetActions, sheetSubmit } from "./ui.tsx";
import { SettingRow, Switch } from "./SettingsSection.tsx";
import { ask } from "./Ask.tsx";
import { feedExpected, webcalUrl } from "../../lib/ical.ts";
import { t } from "../../lib/i18n.ts";

/*
 * L'abonnement d'un agenda à Pécule (src/server/ical.ts) : un lien privé, que Calendrier d'Apple, Google Agenda ou
 * Outlook relisent d'eux-mêmes. Le même bouton et la même fiche là où l'on regarde un calendrier — Analyse →
 * Calendrier, l'écran du mois du téléphone, l'Échéancier —, et le même contenu dans Réglages → Accès extérieurs :
 * ce que l'agenda reçoit (l'échéancier, toujours ; ce qui est attendu sur les comptes, au choix du membre), puis le
 * lien — à créer, tout juste créé (montré une seule fois), ou actif.
 */

type CalendarLink = { link: { created_at: string; last_used_at: string | null } | null; expected?: boolean };
const KEY = ["calendar-link"];

/**
 * L'abonnement du membre. En démo, rien n'est demandé : le lien donnerait un vrai accès, la route est fermée.
 * `fresh` : relu à chaque ouverture — la fiche dit quand un agenda a lu le lien, ce qui change hors de l'appli, et
 * une réponse gardée une minute la laissait dire « pas encore lu » à qui revenait de son agenda.
 */
function useCalendarLink(fresh = false) {
  const demo = useDemo();
  return useQuery({ queryKey: KEY, queryFn: () => api<CalendarLink>("/calendar-link"), enabled: !demo, refetchOnMount: fresh ? "always" : true });
}

const BUTTONS = {
  // À côté des flèches du mois, dans le calendrier de l'Analyse : leur hauteur, leur filet.
  pill: "press inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-card px-4 text-[14px] font-medium text-ink shadow-[inset_0_0_0_1px_var(--color-line)] transition-colors hover:bg-bg",
  // À droite du titre d'un écran, à gauche de « Ajouter » : le bouton second. Sur téléphone, son icône seule.
  header:
    "press flex size-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-card text-[14px] font-semibold text-ink ring-1 ring-line md:size-auto md:rounded-md md:px-3 md:py-1.5 md:text-[13px] md:font-medium",
  // Dans le titre d'une carte, sur téléphone.
  link: "press -my-1 inline-flex shrink-0 items-center gap-1 py-1 text-[13px] font-medium text-accent",
};

/**
 * « S'abonner » : ouvre la fiche de l'abonnement. Abonné, le bouton le dit, et la fiche montre où en est le lien.
 * `look` : sa forme, selon l'endroit où il est posé.
 */
export function CalendarSubscribeButton({ look, className }: { look: keyof typeof BUTTONS; className?: string }) {
  const [open, setOpen] = useState(false);
  const on = !!useCalendarLink().data?.link;
  const label = on ? t("Abonné") : t("S'abonner##agenda");
  const Icon = on ? CalendarCheck : CalendarPlus;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={label}
        title={on ? t("Ton agenda est abonné à Pécule") : t("Recevoir ton échéancier et ce qui est attendu sur tes comptes dans ton agenda")}
        className={cn(BUTTONS[look], className)}
      >
        <Icon size={look === "link" ? 15 : 16} className={cn(look !== "link" && (on ? "text-accent" : "text-muted"))} />
        <span className={cn(look === "header" && "hidden md:inline")}>{label}</span>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t("Pécule dans ton agenda")}>
        <CalendarSubscribePanel sheet />
      </Sheet>
    </>
  );
}

/**
 * Le contenu de l'abonnement : dans la fiche (`sheet` : le bouton qui crée le lien reste au bas de la fiche), ou
 * posé dans une page de réglages.
 */
export function CalendarSubscribePanel({ sheet = false }: { sheet?: boolean }) {
  const qc = useQueryClient();
  const demo = useDemo();
  // La fenêtre de l'appli de bureau n'ouvre pas un lien « webcal » : le lien s'y copie, il ne s'y suit pas.
  const shell = useShell();
  const local = useDesktop();
  const q = useCalendarLink(true);
  // Le lien tout juste créé : montré tant que la fiche reste ouverte, jamais redemandé au serveur, qui ne le garde pas.
  const [url, setUrl] = useState<string | null>(null);
  const link = q.data?.link ?? null;
  const expected = feedExpected(q.data?.expected, !!link);

  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: KEY }), qc.invalidateQueries({ queryKey: ["connections"] })]);

  async function setExpected(on: boolean) {
    const before = qc.getQueryData<CalendarLink>(KEY);
    qc.setQueryData<CalendarLink>(KEY, { link, expected: on });
    try {
      qc.setQueryData(KEY, await api<CalendarLink>("/calendar-link", { method: "PUT", json: { expected: on } }));
      if (link) toast.success(t("Ton agenda suivra à sa prochaine lecture."));
    } catch (e) {
      qc.setQueryData(KEY, before);
      toast.error(e instanceof Error ? e.message : t("Enregistrement impossible"));
    }
  }

  async function create() {
    if (link && !(await ask(t("Un nouveau lien remplace l'ancien : les agendas abonnés à l'ancien ne se mettront plus à jour. Continuer ?"), { action: t("Nouveau lien") }))) return;
    try {
      const r = await api<{ url: string }>("/calendar-link", { method: "POST" });
      setUrl(r.url);
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Création impossible"));
    }
  }

  async function revoke() {
    if (!(await ask(t("Couper l'abonnement ? Les agendas abonnés ne recevront plus rien de Pécule."), { action: t("Couper##abonnement"), danger: true }))) return;
    try {
      await api("/calendar-link", { method: "DELETE" });
      setUrl(null);
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Enregistrement impossible"));
    }
  }

  const copy = (text: string) =>
    navigator.clipboard.writeText(text).then(
      () => toast.success(t("Lien copié")),
      () => toast.error(t("Copie impossible : sélectionne le lien et copie-le à la main.")),
    );

  return (
    <>
      <Card className="divide-y divide-line">
        <div className="px-4 py-3 text-sm text-muted">
          {t("Abonne ton agenda (Calendrier sur iPhone et Mac, Google Agenda, Outlook…) à Pécule par un lien privé. Ton agenda le relit de lui-même : Pécule lui demande de le faire toutes les 6 heures.")}
        </div>
        <SettingRow
          label={t("Ton échéancier")}
          hint={t("Tâches, dates à retenir et échéances — mensualités, garanties, documents qui expirent, contrats à renouveler, calendrier fiscal. Un rappel la veille d'une tâche ou d'une échéance, pas d'une date à retenir.")}
        >
          <span className="text-xs text-muted">{t("Toujours##inclus")}</span>
        </SettingRow>
        <SettingRow
          toggle
          label={t("Ce qui est attendu sur tes comptes")}
          hint={t("Les prélèvements, virements et revenus qui reviennent chaque mois, pour le mois en cours et les trois suivants — les étiquettes en pointillé du calendrier du mois. Sans rappel.")}
        >
          <Switch checked={expected} onChange={(on) => void setExpected(on)} disabled={demo || !q.data} label={t("Ce qui est attendu sur tes comptes")} />
        </SettingRow>
        {demo ? (
          <div className="px-4 py-3 text-sm text-muted">{t("En mode démo, le lien d'abonnement ne se crée pas : il donnerait un vrai accès.")}</div>
        ) : url ? (
          <div className="space-y-2 px-4 py-3 text-sm">
            <div className="font-medium text-warn">{t("Copie ce lien maintenant : il ne sera plus affiché.")}</div>
            <div className="select-all break-all rounded-lg bg-bg p-2 font-mono text-[12px]">{url}</div>
            <div className="flex flex-wrap gap-2">
              {!shell && (
                <a href={webcalUrl(url)} className="press rounded-lg bg-accent px-3 py-2 text-[13px] font-semibold text-white">
                  {t("S'abonner sur cet appareil")}
                </a>
              )}
              <button type="button" onClick={() => void copy(url)} className={cn("press rounded-lg px-3 py-2 text-[13px] font-semibold", shell ? "bg-accent text-white" : "bg-card ring-1 ring-line")}>
                {t("Copier le lien")}
              </button>
            </div>
            <div className="text-xs leading-snug text-muted">
              {shell
                ? t("Dans ton agenda, ajoute un calendrier par son adresse (un abonnement par URL) et colle ce lien.")
                : t("Ailleurs (Google Agenda, Outlook, un autre appareil), ajoute un calendrier par son adresse (un abonnement par URL) et colle ce lien.")}
              {local && ` ${t("Ce Pécule vit sur cet ordinateur : seule une appli d'agenda de cet ordinateur peut lire ce lien, quand Pécule est ouvert — pas un agenda en ligne.")}`}
            </div>
          </div>
        ) : link ? (
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-4 py-3 text-sm">
            <span className="min-w-0">
              {t("Abonnement actif depuis le {date}", { date: dateFr(link.created_at.slice(0, 10)) })}
              <span className="text-muted"> · {link.last_used_at ? t("lu {quand}", { quand: timeAgo(link.last_used_at) }) : t("pas encore lu par un agenda")}</span>
            </span>
            <span className="flex shrink-0 gap-3">
              <button type="button" onClick={() => void create()} className="text-[13px] font-medium text-accent">
                {t("Nouveau lien")}
              </button>
              <button type="button" onClick={() => void revoke()} className="text-[13px] font-medium text-neg">
                {t("Couper##abonnement")}
              </button>
            </span>
          </div>
        ) : sheet ? null : (
          <button type="button" onClick={() => void create()} disabled={!q.data} className="press w-full px-4 py-3 text-left text-[15px] font-medium text-accent disabled:opacity-40">
            {t("Créer le lien d'abonnement")}
          </button>
        )}
        <div className="px-4 py-3 text-xs leading-snug text-muted">{t("Le lien est privé : qui l'a peut lire ce calendrier, sans mot de passe. Garde-le pour toi.")}</div>
      </Card>
      {sheet && !demo && !url && !link && (
        <SheetActions>
          <button type="button" onClick={() => void create()} disabled={!q.data} className={sheetSubmit}>
            {t("Créer le lien d'abonnement")}
          </button>
        </SheetActions>
      )}
    </>
  );
}
