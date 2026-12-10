import { useEffect, useState } from "react";
import { useMe } from "./api.ts";
import { barInWindow, CLOSING_DATASET, CLOSING_EVENT, SHELL_NOTE_SINCE, type ShellClosing, shellAtLeast, shellSystem, shownClosing, shownZoom, ZOOM_DATASET, ZOOM_EVENT } from "../lib/desktop.ts";
import { t } from "../lib/i18n.ts";
import { asDesktopDevice } from "../lib/desktop-push.ts";

/**
 * L'appli de bureau (`src/lib/desktop.ts`) : Pécule tourne sur l'ordinateur de celui qui s'en sert, dans sa propre
 * fenêtre. Il n'y a ni serveur à nommer ni commande à lancer : l'écran y parle de « cet ordinateur » et du menu de
 * l'appli. C'est le serveur qui le dit (`desktop`, dans `/auth/me`).
 */
export const useDesktop = (): boolean => useMe().data?.desktop === true;

/** La fenêtre de l'appli de bureau est là (et pas un navigateur ouvert sur l'appli lancée à la main). */
export const useShell = (): boolean => useMe().data?.shell === true;

/** La fenêtre de l'appli de bureau est celle de Windows : l'écran y parle de la barre des tâches, pas du Dock. À ne lire que si `useShell()`. */
export const shellOnWindows = (): boolean => shellSystem(navigator.userAgent) === "windows";

/**
 * La fenêtre de l'appli de bureau est celle de Linux : l'écran n'y parle ni du Dock ni de la barre des tâches — un
 * bureau de Linux n'a pas toujours l'un ou l'autre —, mais de la fenêtre. Ne choisit que des mots. À ne lire que si
 * `useShell()`.
 */
export const shellOnLinux = (): boolean => shellSystem(navigator.userAgent) === "linux";

/**
 * La barre de menus de l'appli de bureau est dans sa fenêtre — sous Windows, sous Linux — : ses menus sont Fichier,
 * Édition, Affichage, Aller et Aide, ses raccourcis passent par « Ctrl ». Sur Mac, elle est en haut de l'écran, avec
 * un menu « Pécule » et un menu « Présentation ». À ne lire que si `useShell()`.
 */
export const shellBarInWindow = (): boolean => barInWindow(shellSystem(navigator.userAgent));

/**
 * Le menu de l'appli de bureau qui porte « Rechercher une mise à jour… » : le menu « Pécule » de la barre du Mac,
 * le menu « Aide » de la barre d'une fenêtre, qui n'a pas de menu au nom de l'appli (`menus.rs`).
 */
export const updateMenu = (): string => (shellBarInWindow() ? t("Aide") : "Pécule");

/**
 * Demande quelque chose à la fenêtre de l'appli de bureau : la taille de l'affichage, l'icône du Dock, sa mise à jour,
 * les notifications de cet ordinateur (la question du système, une relève, ses réglages), « Changer de Pécule… »
 * (la fenêtre pose alors sa propre question avant de quitter ce Pécule), l'ouverture du navigateur pour s'y connecter
 * (`src/client/window-login.ts`), l'ouverture de l'appli avec la session, ce que fait la fermeture de la fenêtre sous Windows et sous Linux (`useShellClosing`),
 * l'entrée de l'appli dans le menu des applications sous Linux (`useShellMenuEntry`). La page n'a aucune API de la fenêtre ; elle part vers une adresse à elle
 * (« pecule-action://… »), que la fenêtre reconnaît et n'ouvre pas — rien ne bouge à l'écran. À n'appeler que si
 * `useShell()` : un navigateur n'en ferait rien — et que pour le geste de la personne (un bouton, un choix) : ce qui
 * se dit sans elle passe par `shellNote`.
 */
export function shellAction(action: "zoom" | "icone" | "maj" | "notifications" | "changer" | "connexion" | "ouverture" | "fermeture" | "inscription", params: Record<string, string | number> = {}): void {
  window.location.assign(shellAddress(action, params));
}

const shellAddress = (action: string, params: Record<string, string | number>): string =>
  `pecule-action://${action}?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString()}`;

/**
 * Dit quelque chose à la fenêtre de l'appli de bureau sans geste de la personne — au montage d'un écran, quand une
 * donnée arrive : l'icône choisie, les écrans que le foyer a retirés (`src/client/shellMenu.ts`), le nombre de lignes
 * de « À traiter » pour la pastille de l'icône (`src/client/shellBadge.ts`), le clair ou le sombre de Pécule pour la
 * fenêtre de Windows (`src/client/shellTheme.ts`), un cran de « Ctrl » et de la molette (`src/client/shellWheel.ts`). Jamais par une
 * navigation : même refusée par la fenêtre, elle chasse celle qui est en cours, et un chargement de page demandé au
 * même instant ne mènerait nulle part. La page demande une fenêtre à cette adresse (`window.open`), que la coque lit
 * et n'ouvre pas — ce qui ne touche à rien de ce que fait la fenêtre. Une fenêtre d'avant `SHELL_NOTE_SINCE` ne lit
 * pas une telle demande : elle garde la navigation.
 */
export function shellNote(action: "icone" | "menu" | "pastille" | "allure" | "molette", params: Record<string, string | number> = {}): void {
  const address = shellAddress(action, params);
  if (shellAtLeast(navigator.userAgent, SHELL_NOTE_SINCE)) window.open(address);
  else window.location.assign(address);
}

/** Où la fenêtre écrit la taille de l'affichage en cours, et l'événement par lequel elle dit qu'elle a changé. */
const zoomNow = (): number => shownZoom(document.documentElement.dataset[ZOOM_DATASET]);

/** La taille de l'affichage en cours dans la fenêtre de l'appli de bureau, en pour cent ; elle suit le menu de l'appli. */
export function useZoom(): number {
  const [zoom, setZoom] = useState(zoomNow);
  useEffect(() => {
    const onZoom = () => setZoom(zoomNow());
    window.addEventListener(ZOOM_EVENT, onZoom);
    return () => window.removeEventListener(ZOOM_EVENT, onZoom);
  }, []);
  return zoom;
}

/**
 * Une clé enregistrée que Pécule ne sait plus lire. Sur un serveur, c'est son secret qui a changé ; dans l'appli de
 * bureau, la clé vient d'une sauvegarde faite ailleurs, restaurée ici.
 */
export const unreadableKeyText = (desktop: boolean): string =>
  desktop
    ? t("La clé enregistrée n'est plus lisible (elle vient d'une sauvegarde faite sur une autre installation) : saisis-la de nouveau.")
    : t("La clé enregistrée n'est plus lisible (le secret du serveur a changé) : saisis-la de nouveau.");

/** Ce que l'ordinateur dit des notifications de l'appli ; la fenêtre l'écrit sur la page (`data-pecule-notifications`). */
export type ShellNotifications = "a-demander" | "accordees" | "refusees" | "indisponibles";
const SHELL_NOTIFICATIONS: readonly ShellNotifications[] = ["a-demander", "accordees", "refusees", "indisponibles"];
export const SHELL_NOTIFICATIONS_EVENT = "pecule-notifications";

/** Où en sont les notifications sur cet ordinateur, et l'identifiant sous lequel l'appli s'y inscrit ; rien tant que la fenêtre ne l'a pas dit. */
export function shellNotificationsNow(): { state: ShellNotifications | null; device: string | null } {
  const data = document.documentElement.dataset;
  const state = SHELL_NOTIFICATIONS.find((s) => s === data.peculeNotifications) ?? null;
  return { state, device: asDesktopDevice(data.peculeAppareil) };
}

/** Les notifications de cet ordinateur, telles que la fenêtre de l'appli les annonce ; suit ses changements. */
export function useShellNotifications(): { state: ShellNotifications | null; device: string | null } {
  const [now, setNow] = useState(shellNotificationsNow);
  useEffect(() => {
    const onChange = () => setNow(shellNotificationsNow());
    window.addEventListener(SHELL_NOTIFICATIONS_EVENT, onChange);
    return () => window.removeEventListener(SHELL_NOTIFICATIONS_EVENT, onChange);
  }, []);
  return now;
}

/**
 * Sous Windows et sous Linux, ce que fait la fermeture de la fenêtre de l'appli — quitter Pécule, ou le garder ouvert,
 * son icône dans la zone de notification ou parmi celles que le bureau montre —, tel que la fenêtre l'annonce ; suit
 * ses changements. Rien là où le choix n'existe pas (le Mac, un navigateur, une fenêtre d'avant ce réglage, un bureau
 * de Linux qui n'a pas, ou plus, de quoi montrer cette icône : la fenêtre retire alors ce qu'elle avait écrit) : il ne
 * s'y propose pas.
 */
export function useShellClosing(): ShellClosing | null {
  const read = () => shownClosing(document.documentElement.dataset[CLOSING_DATASET]);
  const [now, setNow] = useState(read);
  useEffect(() => {
    const onChange = () => setNow(read());
    // La fenêtre a pu l'écrire entre le premier rendu et cet effet.
    onChange();
    window.addEventListener(CLOSING_EVENT, onChange);
    return () => window.removeEventListener(CLOSING_EVENT, onChange);
  }, []);
  return now;
}

/**
 * L'ouverture de l'appli avec la session de l'ordinateur, telle que le système la tient : la fenêtre l'écrit sur la
 * page (`data-pecule-ouverture`). « a-approuver » : l'appli s'y est inscrite, mais la personne l'a coupée dans les
 * réglages du système — c'est là qu'elle se rétablit. Rien tant que la fenêtre ne l'a pas dit : elle ne sait pas le
 * faire, ou le système ne le permet pas — le réglage ne se propose pas.
 */
export type ShellLogin = "oui" | "non" | "a-approuver";
const SHELL_LOGINS: readonly ShellLogin[] = ["oui", "non", "a-approuver"];
const SHELL_LOGIN_EVENT = "pecule-ouverture";
const shellLoginNow = (): ShellLogin | null => SHELL_LOGINS.find((s) => s === document.documentElement.dataset.peculeOuverture) ?? null;

/** Où en est l'ouverture de l'appli avec la session ; suit ce que la fenêtre en écrit. */
export function useShellLogin(): ShellLogin | null {
  const [now, setNow] = useState(shellLoginNow);
  useEffect(() => {
    const onChange = () => setNow(shellLoginNow());
    // La fenêtre a pu l'écrire entre le premier rendu et cet effet.
    onChange();
    window.addEventListener(SHELL_LOGIN_EVENT, onChange);
    return () => window.removeEventListener(SHELL_LOGIN_EVENT, onChange);
  }, []);
  return now;
}

/**
 * Sous Linux, l'appli se lance depuis son fichier, sans rien installer, et s'inscrit d'elle-même dans le menu des
 * applications du compte (`bureau/src-tauri/src/inscription.rs`) : la fenêtre écrit sur la page où en est cette
 * inscription (`data-pecule-inscription`). Rien tant qu'elle ne l'a pas dit — un autre système, une appli qui n'est
 * pas lancée depuis son fichier, une entrée du compte qui n'est pas à elle : le réglage ne se propose pas.
 */
export type ShellMenuEntry = "oui" | "non";
const SHELL_MENU_ENTRY_EVENT = "pecule-inscription";
const shellMenuEntryNow = (): ShellMenuEntry | null => {
  const said = document.documentElement.dataset.peculeInscription;
  return said === "oui" || said === "non" ? said : null;
};

/** Où en est l'inscription de l'appli au menu des applications ; suit ce que la fenêtre en écrit. */
export function useShellMenuEntry(): ShellMenuEntry | null {
  const [now, setNow] = useState(shellMenuEntryNow);
  useEffect(() => {
    const onChange = () => setNow(shellMenuEntryNow());
    // La fenêtre a pu l'écrire entre le premier rendu et cet effet.
    onChange();
    window.addEventListener(SHELL_MENU_ENTRY_EVENT, onChange);
    return () => window.removeEventListener(SHELL_MENU_ENTRY_EVENT, onChange);
  }, []);
  return now;
}

/**
 * L'icône de l'appli sait-elle porter une pastille (celle du Dock, sur Mac) ? La fenêtre l'écrit sur la page
 * (`data-pecule-pastille`) : c'est ce qui fait dire à la page ce qu'il y a à traiter, et proposer le réglage. Elle le
 * redit chaque minute, par le même évènement : c'est le rythme auquel la page relit sa liste (`useShellBadge`).
 */
export const SHELL_BADGE_EVENT = "pecule-pastille";
export const shellBadgeAble = (): boolean => document.documentElement.dataset.peculePastille === "1";

export function useShellBadgeAble(): boolean {
  const [able, setAble] = useState(shellBadgeAble);
  useEffect(() => {
    const onChange = () => setAble(shellBadgeAble());
    onChange();
    window.addEventListener(SHELL_BADGE_EVENT, onChange);
    return () => window.removeEventListener(SHELL_BADGE_EVENT, onChange);
  }, []);
  return able;
}
