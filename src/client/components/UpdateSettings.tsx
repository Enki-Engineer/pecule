import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { ArrowDownToLine, ChevronRight, ExternalLink, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { api } from "../api.ts";
import { shellAction, updateMenu, useShell } from "../desktop.ts";
import { Card } from "./ui.tsx";
import { Markdown } from "./Markdown.tsx";
import { ServerCommand } from "./ServerCommand.tsx";
import { Disclosure, Section } from "./SettingsSection.tsx";
import { cn } from "../cn.ts";
import { timeAgo } from "../format.ts";
import { locale, t } from "../../lib/i18n.ts";
import type { UpdateState } from "../../lib/version.ts";

type Status = {
  version: string;
  /** Ce que la version en service a changé (Markdown). Facultatif : un serveur d'avant ne le dit pas. */
  notes?: string;
  enabled: boolean;
  repo: string;
  checkedAt: string | null;
  error: "injoignable" | "refus" | "illisible" | null;
  state: UpdateState;
  latest: { version: string; url: string; notes: string; publishedAt: string | null } | null;
  docker: boolean;
  /** Façon dont l'installation est tenue ; « bureau » : l'appli de bureau, qui installe elle-même la mise à jour. */
  install?: "docker" | "node" | "bureau";
  /** Commande qui installe la dernière version, pour cette installation ; celle de la version palier quand il en faut une. */
  command?: string;
  commandPalier?: string | null;
  backups: { name: string; octets: number; at: number }[];
  backupDir: string;
  backupBeforeMigration: boolean;
};

const day = (at: number | string) => new Date(at).toLocaleDateString(locale(), { day: "2-digit", month: "2-digit", year: "numeric" });
const hour = (at: number) => new Date(at).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
const mo = (octets: number) => t("{n} Mo", { n: Math.max(1, Math.round(octets / 1_048_576)).toLocaleString(locale()) });

/**
 * Réglages → Mises à jour (administrateur seulement) : la version de Pécule en service, celle qui est publiée si
 * elle est plus récente, avec ce qu'elle apporte et la commande qui l'installe, et la sauvegarde que le serveur garde
 * avant de modifier la base. Rien ne s'installe depuis l'appli : la mise à jour se lance sur le serveur.
 */
export function UpdateSettings() {
  const qc = useQueryClient();
  const status = useQuery({ queryKey: ["updates"], queryFn: () => api<Status>("/updates"), staleTime: 60_000 });
  const check = useMutation({
    mutationFn: () => api<Status>("/updates/check", { method: "POST" }),
    onSuccess: (d) => {
      qc.setQueryData(["updates"], d);
      void qc.invalidateQueries({ queryKey: ["nav-counts"] });
      void qc.invalidateQueries({ queryKey: ["update-notice"] });
      if (d.error) toast.error(t("GitHub n'a pas répondu : réessaie plus tard."));
      else if (d.state.kind === "a-jour") toast.success(t("Pécule est à jour"));
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("Vérification impossible")),
  });
  // Dans la fenêtre de l'appli de bureau, c'est elle qui installe : l'écran le lui demande.
  const shell = useShell();
  const d = status.data;
  if (!d) return null;
  const newer = d.state.kind === "a-jour" ? null : d.state;
  const installable = shell && d.install === "bureau" && newer?.kind === "disponible";
  const last = d.backups[0];

  return (
    <>
      <Section id="version" title={t("Version en service")} scope="admin">
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <div>
              <div className="figure text-xl font-semibold text-ink">{`Pécule ${d.version}`}</div>
              <p className="mt-0.5 text-sm text-muted">
                {!d.enabled
                  ? t("La recherche de nouvelles versions est coupée sur ce serveur.")
                  : newer
                    ? t("Une version plus récente est publiée.")
                    : d.error
                      ? t("La dernière vérification n'a pas abouti : GitHub n'a pas répondu.")
                      : d.checkedAt
                        ? t("À jour. Dernière vérification {quand}.", { quand: timeAgo(d.checkedAt) })
                        : t("Pas encore vérifié : Pécule regarde une fois par jour si une version plus récente est publiée.")}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {d.enabled && (
                <button type="button" onClick={() => check.mutate()} disabled={check.isPending} className={cn("press inline-flex items-center gap-2 rounded-xl border border-line px-3 py-2 text-sm font-medium text-ink", check.isPending && "opacity-60")}>
                  <RefreshCw size={15} className={cn(check.isPending && "animate-spin")} />
                  {check.isPending ? t("Vérification…") : t("Vérifier maintenant")}
                </button>
              )}
              {installable && (
                <button type="button" onClick={() => shellAction("maj")} className="press inline-flex items-center gap-2 rounded-xl bg-accent px-3 py-2 text-sm font-semibold text-white">
                  <ArrowDownToLine size={15} />
                  {t("Mettre à jour")}
                </button>
              )}
            </div>
          </div>
          {/* Ce que la version en service a apporté : on ne le lisait qu'avant de l'installer. */}
          {d.notes && (
            <div className="mt-3 border-t border-line pt-3">
              <Disclosure show={t("Voir ce que cette version a apporté")} hide={t("Masquer ce que cette version a apporté")}>
                <div className="rounded-xl border border-line px-3 py-2 text-sm">
                  <Markdown text={d.notes} />
                </div>
              </Disclosure>
            </div>
          )}
        </Card>
      </Section>

      {newer && (
        <Section id="nouvelle-version" title={t("Pécule {version} est disponible", { version: newer.version })}>
          <Card className="p-4">
            {d.latest?.publishedAt && <p className="text-xs text-muted">{t("publiée le {date}", { date: day(d.latest.publishedAt) })}</p>}
            {d.latest?.notes && (
              <div className="mt-2 max-h-72 overflow-y-auto rounded-xl border border-line px-3 py-2 text-sm">
                <Markdown text={d.latest.notes} />
              </div>
            )}
            {d.install === "bureau" ? (
              <p className="mt-3 text-sm">
                {newer.kind === "palier"
                  ? t("Ta version est trop ancienne pour y passer d'un coup : installe d'abord la version {palier} (sa page, sur GitHub, dit comment), puis reviens ici.", { palier: newer.palier })
                  : installable
                    ? t("« {bouton} », ci-dessus, l'installe ; le menu {lieu} de l'appli le fait aussi, par « {menu} ».", { bouton: t("Mettre à jour"), lieu: updateMenu(), menu: t("Rechercher une mise à jour…") })
                    : t("Pour l'installer, ouvre le menu {lieu} de l'appli, puis « {menu} ».", { lieu: updateMenu(), menu: t("Rechercher une mise à jour…") })}
              </p>
            ) : newer.kind === "palier" ? (
              <>
                <p className="mt-3 text-sm">
                  {t("Ta version est trop ancienne pour y passer d'un coup : installe d'abord la version {palier}, puis relance la mise à jour. Sur le serveur, dans le dossier de Pécule :", { palier: newer.palier })}
                </p>
                <ServerCommand text={d.commandPalier ?? `node scripts/maj.mjs --version ${newer.palier}`} />
              </>
            ) : (
              <>
                <p className="mt-3 text-sm">{t("Pour l'installer, lance cette commande sur le serveur, dans le dossier de Pécule :")}</p>
                {/* Un écran plus récent que le serveur, le temps d'une mise en ligne : la commande d'avant. */}
                <ServerCommand text={d.command ?? "node scripts/maj.mjs"} />
              </>
            )}
            <p className="mt-2 text-xs text-muted">
              {d.install === "bureau"
                ? t("L'appli télécharge la version, vérifie sa signature, puis redémarre ; avant de modifier la base, Pécule en garde lui-même une sauvegarde complète.")
                : d.docker
                  ? t("Elle récupère la nouvelle version et relance Pécule ; avant de modifier la base, le serveur en garde lui-même une sauvegarde complète. Rien ne s'installe depuis l'appli.")
                  : t("Elle télécharge une sauvegarde complète, installe la version, attend que Pécule ait redémarré et contrôle le résultat. Rien ne s'installe depuis l'appli.")}{" "}
              {d.latest && (
                <a href={d.latest.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-accent">
                  {t("Voir cette version sur GitHub")}
                  <ExternalLink size={12} />
                </a>
              )}
            </p>
          </Card>
        </Section>
      )}

      <Section id="sauvegarde-avant" title={t("Sauvegarde d'avant mise à jour")} scope="admin">
        <Card className="p-4 text-sm">
          <p>
            {!d.backupBeforeMigration
              ? t("La sauvegarde automatique d'avant mise à jour est coupée sur ce serveur : fais-en une toi-même avant chaque mise à jour.")
              : last
                ? d.install === "bureau"
                  ? t("Avant une mise à jour qui change la base, Pécule en garde une sauvegarde complète. La dernière : le {date} à {heure} ({taille}), dans {dossier}.", { date: day(last.at), heure: hour(last.at), taille: mo(last.octets), dossier: d.backupDir })
                  : t("Avant une mise à jour qui change la base, le serveur en garde une sauvegarde complète. La dernière : le {date} à {heure} ({taille}), dans {dossier}.", { date: day(last.at), heure: hour(last.at), taille: mo(last.octets), dossier: d.backupDir })
                : d.install === "bureau"
                  ? t("Avant une mise à jour qui change la base, Pécule en garde une sauvegarde complète, dans {dossier}. Aucune pour l'instant.", { dossier: d.backupDir })
                  : t("Avant une mise à jour qui change la base, le serveur en garde une sauvegarde complète, dans {dossier}. Aucune pour l'instant.", { dossier: d.backupDir })}
          </p>
          <Link to="/reglages/sauvegardes#sauvegardes-automatiques" className="press mt-3 inline-flex items-center gap-1 font-medium text-accent">
            {t("Voir les sauvegardes")}
            <ChevronRight size={15} />
          </Link>
        </Card>
      </Section>
    </>
  );
}
