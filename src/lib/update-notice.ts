/*
 * L'annonce d'une version plus récente, à l'écran : ce que Pécule dit à celui qui l'ouvre, et à qui. Fonctions pures,
 * partagées par le serveur, l'écran et les tests.
 *
 * Deux choses peuvent être en retard sur la dernière version publiée, et elles ne se mettent pas à jour par le même
 * geste :
 *   - l'appli de bureau dont la fenêtre affiche la page — elle dit sa version en s'annonçant (`shellVersion`,
 *     src/lib/desktop.ts). C'est l'ordinateur de celui qui s'en sert : tout membre l'apprend, et « Mettre à jour » le
 *     demande à la fenêtre, qui installe ;
 *   - ce Pécule lui-même, là où il est installé — dit à l'administrateur seulement (la version en service n'a pas à
 *     être lue par un autre), et rien ne s'installe d'ici : l'annonce mène à la commande de son installation.
 * Dans l'appli de bureau qui porte son propre Pécule, les deux n'en font qu'une : la fenêtre installe l'ensemble.
 */
import { SHELL_SYSTEMS, type ShellSystem } from "./desktop.ts";
import type { InstallKind } from "./install.ts";
import { LINUX_FILES, MAC_FILES, WINDOWS_FILES } from "./release-notes.ts";
import { cleanVersion, updateState } from "./version.ts";

/** Ce que l'appli de bureau de chaque système lit pour se mettre à jour : une version ne la sert que si elle le porte. */
const APP_MANIFEST: Record<ShellSystem, string> = { mac: MAC_FILES.manifest, windows: WINDOWS_FILES.manifest, linux: LINUX_FILES.manifest };

/**
 * Les systèmes dont une version publiée porte l'appli de bureau, d'après les noms de ses pièces jointes. Les deux
 * applis retiennent une version : celles d'aujourd'hui les portent toutes deux. Celles d'avant l'appli pour Windows,
 * une version créée à la main ou celle d'une copie du projet ne portent pas forcément l'une ou l'autre.
 */
export const appSystems = (files: readonly string[]): ShellSystem[] => SHELL_SYSTEMS.filter((system) => files.includes(APP_MANIFEST[system]));

/**
 * L'appli de ce système peut-elle passer à la version publiée ? `systems` : ce que le serveur en a retenu. Rien — une
 * réponse gardée d'avant qu'il le retienne — vaut oui, comme avant, pour les applis qui existaient alors : celle du
 * Mac et celle de Windows. L'appli pour Linux est venue après : aucune version ne la porte sans le dire.
 */
export const appCarried = (systems: readonly ShellSystem[] | null | undefined, system: ShellSystem): boolean => (systems ? systems.includes(system) : system !== "linux");

export type UpdateNotice = {
  /** La dernière version publiée. */
  version: string;
  /** Ce qu'elle apporte (Markdown) ; vide si elle ne le dit pas. */
  notes: string;
  /** Sa page, chez qui la publie. */
  url: string;
  publishedAt: string | null;
  /** L'appli de bureau qui affiche la page est en retard : la version qu'elle annonce. */
  app: { current: string } | null;
  /** Ce Pécule est en retard : sa version en service, et la façon dont il est installé. Administrateur seulement. */
  server: { current: string; install: InstallKind } | null;
};

export type NoticeFacts = {
  /** Dernière version publiée connue du serveur ; rien s'il n'en connaît pas (ou ne pose pas la question). */
  latest: string | null | undefined;
  /** Version de Pécule en service. */
  server: string;
  install: InstallKind;
  /** Le membre est-il l'administrateur ? */
  admin: boolean;
  /** Version de l'appli de bureau qui s'annonce, quand la demande vient de sa fenêtre. */
  shell: string | null;
  /**
   * La version publiée porte-t-elle l'appli de bureau du système de cette fenêtre — ou, dans l'appli qui porte son
   * Pécule, de cet ordinateur (`appCarried`) ? Sans elle, la fenêtre n'aurait rien à installer. Non dit : oui.
   */
  appFiles?: boolean;
};

/** Ce qui est en retard sur la dernière version publiée, pour ce membre et depuis cette fenêtre ; `null` : rien à annoncer. */
export function noticeTargets(f: NoticeFacts): Pick<UpdateNotice, "version" | "app" | "server"> | null {
  const version = cleanVersion(f.latest);
  if (!version) return null;
  const behind = (current: string) => updateState(current, version).kind !== "a-jour";
  // Une version publiée sans l'appli de ce système n'est pas une mise à jour pour elle : « Mettre à jour » ne trouverait rien.
  const files = f.appFiles !== false;
  const app = f.shell && files && behind(f.shell) ? { current: f.shell } : null;
  // L'appli de bureau qui porte son Pécule l'installe avec elle : une seule chose à mettre à jour, par sa fenêtre —
  // et rien à annoncer, même sans la fenêtre, tant que la version ne porte pas l'appli.
  const withApp = f.install === "bureau" && (app !== null || !files);
  const server = f.admin && !withApp && behind(f.server) ? { current: f.server, install: f.install } : null;
  return app || server ? { version, app, server } : null;
}

/** Ce que la carte propose, dans l'ordre : le geste que la fenêtre sait faire, puis le chemin vers la commande. */
export type NoticeAction = "installer" | "marche";

/**
 * Les gestes d'une annonce. `shell` : la fenêtre de l'appli de bureau est là — sans elle, une appli en retard ne se
 * met pas à jour depuis la page (un navigateur ouvert sur le Pécule de l'ordinateur) : il reste le chemin des réglages.
 */
export function noticeActions(notice: Pick<UpdateNotice, "app" | "server">, shell: boolean): NoticeAction[] {
  const out: NoticeAction[] = [];
  if (notice.app && shell) out.push("installer");
  if (notice.server) out.push("marche");
  return out;
}

/** L'écran où l'administrateur lit la version publiée, ses notes et la commande de son installation. */
export const NOTICE_GUIDE = "/reglages/mises-a-jour";

/**
 * L'écran montre-t-il déjà cette version ? L'accueil, par sa carte ; l'écran des mises à jour, pour l'administrateur,
 * quand c'est ce Pécule qui est en retard — ou, dans l'appli de bureau qui porte son Pécule, l'appli elle-même, qui
 * s'y met à jour. Le message bref ne s'y ajoute pas. Reliée à un Pécule en ligne tenu à jour, l'appli en retard n'est
 * dite nulle part sur cet écran : le message y garde son rôle.
 */
export function noticeOnScreen(notice: Pick<UpdateNotice, "app" | "server">, pathname: string, who: { admin: boolean; desktop: boolean }): boolean {
  if (pathname === "/") return true;
  return pathname.startsWith(NOTICE_GUIDE) && who.admin && (notice.server !== null || who.desktop);
}

/** Où l'annonce d'une version est retenue sur l'appareil : remise à plus tard, et déjà dite une fois. */
export const NOTICE_LATER_KEY = "pecule-maj-plus-tard";
export const NOTICE_SAID_KEY = "pecule-maj-dite";

/**
 * L'annonce se montre-t-elle ? Pas si cette version a été remise à plus tard sur cet appareil : elle revient à la
 * version suivante. Ni sans geste à proposer.
 */
export const noticeShown = (notice: Pick<UpdateNotice, "version" | "app" | "server"> | null, later: string | null, shell: boolean): boolean =>
  notice !== null && later !== notice.version && noticeActions(notice, shell).length > 0;
