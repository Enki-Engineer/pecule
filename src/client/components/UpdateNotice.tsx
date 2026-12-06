import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { ArrowDownToLine, ChevronDown, ChevronRight, CircleArrowUp, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { shellAction, updateMenu, useDesktop, useShell } from "../desktop.ts";
import { noticeSaid, postponeNotice, sayNotice, useNoticeLater, useUpdateNotice } from "../updateNotice.ts";
import { useMe } from "../api.ts";
import { Card } from "./ui.tsx";
import { mainButton } from "./Connector.tsx";
import { Markdown } from "./Markdown.tsx";
import { cn } from "../cn.ts";
import { NOTICE_GUIDE, noticeActions, noticeOnScreen, noticeShown, type UpdateNotice as Notice } from "../../lib/update-notice.ts";
import { t } from "../../lib/i18n.ts";

/** Là où l'administrateur lit la commande de son installation. */
const GUIDE = `${NOTICE_GUIDE}#nouvelle-version`;
/** Le temps que la fenêtre réponde à la demande : le bouton ne la repose pas deux fois. */
const ASKED_MS = 8000;

const title = (notice: Notice) => t("Pécule {version} est disponible", { version: notice.version });

/** Ce qui est en retard, et ce que le geste fera — dans les mots de l'installation : jamais « le serveur » dans l'appli qui porte son Pécule. */
function words(notice: Notice, shell: boolean, desktop: boolean): string {
  const app = shell ? notice.app : null;
  const { server } = notice;
  if (app && server) return t("L'appli de cet ordinateur est en version {appli}, le serveur en version {serveur} : ils se mettent à jour chacun de leur côté.", { appli: app.current, serveur: server.current });
  if (app)
    return desktop
      ? `${t("Tu utilises la version {version}.", { version: app.current })} ${t("L'appli la télécharge, vérifie sa signature et se rouvre.")}`
      : t("L'appli de cet ordinateur est en version {version}. La mettre à jour ne change rien à ton Pécule, qui vit sur son serveur.", { version: app.current });
  if (!server) return "";
  const how = server.install === "bureau" ? t("Pour l'installer, ouvre le menu {lieu} de l'appli, puis « {menu} ».", { lieu: updateMenu(), menu: t("Rechercher une mise à jour…") }) : t("Elle s'installe sur le serveur, par une commande.");
  return `${t("Tu utilises la version {version}.", { version: server.current })} ${how}`;
}

/**
 * L'annonce d'une version plus récente, sur l'accueil et le tableau de bord : la version, ce qu'elle apporte, et le
 * geste à portée — « Mettre à jour » dans la fenêtre de l'appli de bureau, qui installe ; le chemin vers la commande
 * pour un Pécule tenu sur un serveur, où rien ne s'installe depuis l'écran. « Plus tard » la retire de cet appareil
 * jusqu'à la version suivante. Qui est prévenu, et de quoi : `src/lib/update-notice.ts`.
 */
export function UpdateNotice() {
  const notice = useUpdateNotice();
  const later = useNoticeLater();
  const shell = useShell();
  const desktop = useDesktop();
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const shown = noticeShown(notice, later, shell);
  const version = notice?.version ?? null;
  // La carte vaut annonce : le message bref ne la répète pas sur un autre écran.
  useEffect(() => {
    if (shown && version) sayNotice(version);
  }, [shown, version]);
  useEffect(() => {
    return () => window.clearTimeout(timer.current);
  }, []);
  if (!notice || !shown) return null;
  const actions = noticeActions(notice, shell);
  const installs = actions.includes("installer");
  const install = () => {
    setAsked(true);
    timer.current = window.setTimeout(() => setAsked(false), ASKED_MS);
    shellAction("maj");
  };
  const postpone = () => {
    postponeNotice(notice.version);
    toast.message(installs ? t("Tu la retrouves dans le menu {lieu} de l'appli, « {menu} ».", { lieu: updateMenu(), menu: t("Rechercher une mise à jour…") }) : t("Tu la retrouves dans Réglages → Mises à jour."));
  };
  return (
    <section data-annonce-maj={notice.version} aria-label={title(notice)}>
      <Card className="@container p-4">
        <div className="flex flex-col gap-3 @2xl:flex-row @2xl:items-center @2xl:gap-4">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-accent" aria-hidden>
              <CircleArrowUp size={18} />
            </span>
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold text-ink">{title(notice)}</h2>
              <p className="mt-0.5 text-sm text-muted">{words(notice, shell, desktop)}</p>
              <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="press mt-1.5 inline-flex items-center gap-1 text-[13.5px] font-medium text-accent">
                {open ? t("Masquer ce qu'elle apporte") : t("Voir ce qu'elle apporte")}
                <ChevronDown size={15} className={cn("transition-transform", open && "rotate-180")} />
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 @2xl:shrink-0 @2xl:justify-end">
            {installs && (
              <button type="button" onClick={install} disabled={asked} className={mainButton}>
                <ArrowDownToLine size={15} />
                {t("Mettre à jour")}
              </button>
            )}
            {actions.includes("marche") && (
              <Link to={GUIDE} className={installs ? "press inline-flex items-center gap-1 rounded-xl border border-line px-3 py-2.5 text-sm font-medium text-ink" : cn(mainButton, "gap-1")}>
                {t("Voir comment l'installer")}
                <ChevronRight size={15} />
              </Link>
            )}
            <button type="button" onClick={postpone} className="press rounded-xl px-3 py-2.5 text-sm font-medium text-muted hover:bg-bg hover:text-ink">
              {t("Plus tard")}
            </button>
          </div>
        </div>
        {open && (
          <div className="mt-3 border-t border-line pt-3">
            {notice.notes && (
              <div className="max-h-72 overflow-y-auto rounded-xl border border-line px-3 py-2 text-sm">
                <Markdown text={notice.notes} />
              </div>
            )}
            <a href={notice.url} target="_blank" rel="noreferrer" className={cn("inline-flex items-center gap-1 text-xs font-medium text-accent", notice.notes && "mt-2")}>
              {t("Voir cette version sur GitHub")}
              <ExternalLink size={12} />
            </a>
          </div>
        )}
      </Card>
    </section>
  );
}

/**
 * Le message bref d'une version plus récente, pour qui n'est pas sur l'accueil quand elle arrive : une fois par
 * version et par appareil, avec le même geste que la carte — et rien si la carte l'a déjà dit, ou si la version a été
 * remise à plus tard, ni sur l'écran des mises à jour quand il montre déjà cette version (`noticeOnScreen`). Posé à
 * côté de la coquille : il ne montre rien de lui-même.
 */
export function UpdateWatch() {
  const notice = useUpdateNotice();
  const later = useNoticeLater();
  const shell = useShell();
  const desktop = useDesktop();
  const admin = !!useMe().data?.user?.admin;
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const shown = noticeShown(notice, later, shell);
  useEffect(() => {
    if (!notice || !shown || noticeSaid(notice.version)) return;
    // Sur l'accueil, la carte l'annonce elle-même ; sur l'écran des mises à jour, la version est sous les yeux.
    if (noticeOnScreen(notice, pathname, { admin, desktop })) {
      if (pathname !== "/") sayNotice(notice.version);
      return;
    }
    sayNotice(notice.version);
    const installs = noticeActions(notice, shell)[0] === "installer";
    toast(title(notice), {
      id: "annonce-maj",
      duration: 20_000,
      action: { label: installs ? t("Mettre à jour") : t("Voir comment l'installer"), onClick: () => (installs ? shellAction("maj") : void navigate(GUIDE)) },
    });
  }, [notice, shown, pathname, shell, desktop, admin, navigate]);
  return null;
}
