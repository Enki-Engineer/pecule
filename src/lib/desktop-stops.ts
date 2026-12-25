/*
 * Ce que le superviseur de l'appli de bureau (`scripts/bureau.mjs`) dit à une personne quand Pécule ne démarre pas,
 * s'arrête, ou ne peut pas donner un lien pour entrer — et ce qu'elle peut y faire.
 *
 * Il ne sait pas dans quelle langue on le lit : lancé à la main, il parle français, comme les autres scripts ; lancé
 * par la fenêtre de l'appli, c'est elle qui montre ce qu'il dit, dans la langue du système. Un texte part donc sous
 * son nom et avec ses variables (`told`), à côté de sa phrase française (`toldInFrench`) : la fenêtre, qui embarque
 * ces textes avec les siens (`SHELL_TEXTS`, src/lib/desktop-texts.ts), le rend dans sa langue
 * (`textes::dit`, bureau/src-tauri/src/textes.rs), et garde la phrase française quand elle ne connaît pas ce nom.
 *
 * Node lit ce fichier tel quel dans le superviseur : seulement de la syntaxe TypeScript effaçable, et rien d'importé
 * que l'archive ne porte (`scripts/paquet.mjs` ; un test compare).
 */
import { tk, translate } from "./i18n.ts";

export const STOP_TEXTS = {
  // Le dossier des données
  stopLinkedFolder: tk("{dossier} est un lien vers un autre dossier : Pécule veut le dossier lui-même."),
  fixLinkedFolder: tk("donner le dossier visé (--donnees)"),
  stopNotMine: tk("{dossier} n'appartient pas à ce compte : Pécule n'y écrit pas."),
  stopForeignFolder: tk("{dossier} porte autre chose que des données de Pécule : rien n'y a été touché."),
  fixForeignFolder: tk("donner un dossier vide, ou qui n'existe pas encore (--donnees)"),
  stopLock: tk("Le verrou {fichier} ne se laisse pas prendre."),
  fixLock: tk("retirer ce fichier si Pécule ne tourne pas"),
  stopFolderTaken: tk("Un autre lancement de Pécule a pris ce dossier de données."),
  stopSettingsLost: tk("Le dossier des données porte une base ({base}), mais plus ses réglages ({reglages}) : Pécule ne peut pas l'ouvrir."),
  fixSettingsLost: tk("remettre le fichier des réglages d'une copie du dossier ; à défaut, une sauvegarde complète se restaure dans un dossier de données neuf (--donnees)"),
  // MySQL, ses bibliothèques, son dossier
  stopRuntimeLacking: tk("Il manque à ce Windows des bibliothèques de Microsoft dont la base de Pécule a besoin ({liste})."),
  stopRuntimeOld: tk("Il manque à ce Windows des bibliothèques de Microsoft dont la base de Pécule a besoin, ou elles sont trop anciennes."),
  fixRuntime: tk("installer « Microsoft Visual C++ Redistributable » (x64), que Microsoft donne à {adresse}, puis relancer Pécule"),
  stopMysqlMissing: tk("MySQL est introuvable ({programme})."),
  fixMysqlMissing: tk("donner son dossier : --mysql <dossier qui porte bin/mysqld>"),
  stopMysqlOpen: tk("{dossier} peut être modifié par d'autres comptes de cet ordinateur : Pécule ne lance pas ce MySQL."),
  fixMysqlOpen: tk("le déplier dans un dossier à soi"),
  stopOddLetters: tk("Le dossier {dossier} porte dans son nom une lettre que la base de Pécule ne sait pas lire sur ce Windows."),
  fixOddApp: tk("installer Pécule dans un dossier dont le nom s'écrit avec les lettres de ce Windows"),
  fixOddDataShell: tk("ouvrir Pécule sur un dossier de données dont le nom s'écrit avec les lettres de ce Windows : le guide de l'appli pour Windows dit comment (« Un nom de compte que Windows n'écrit pas »)"),
  fixOddData: tk("donner un dossier dont le nom s'écrit avec les lettres de ce Windows (--donnees, ou la variable PECULE_DONNEES)"),
  stopDriverMissing: tk("Le pilote de la base (mysql2) est introuvable."),
  fixDriverMissing: tk("lancer le superviseur depuis l'archive prête à l'emploi, ou depuis le dépôt installé (pnpm install)"),
  // La base
  stopDatabaseNotCreated: tk("La base n'a pas pu être créée."),
  stopDatabaseNotCreatedWhy: tk("La base n'a pas pu être créée : {raison}."),
  stopDatabaseStopped: tk("La base s'est arrêtée ({raison})."),
  stopDatabaseNotStarting: tk("La base ne démarre pas ({raison})."),
  stopDatabaseSilent: tk("La base ne répond pas après cinq minutes ({raison})."),
  stopPasswordRefused: tk("La base refuse le mot de passe gardé dans les réglages."),
  fixPasswordRefused: tk("le fichier {fichier} n'est pas celui de cette base"),
  exitCode: tk("code {code}"),
  // Le port, puis le serveur
  stopPortUnreadable: tk("Port illisible : {port}"),
  stopPortPecule: tk("Le port {port} de cet ordinateur est déjà pris par un autre Pécule."),
  stopPortOther: tk("Le port {port} de cet ordinateur est déjà pris par un autre programme."),
  fixPort: tk("fermer ce programme, ou choisir un autre port (--port <n>) — ce que cet appareil retient de l'écran (thème, agencement) repartira de zéro"),
  stopNoPort: tk("Aucun port libre entre {premier} et {dernier}."),
  fixNoPort: tk("en donner un : --port <n>"),
  stopNotBuilt: tk("Le serveur de Pécule n'est pas construit ({fichier})."),
  fixNotBuilt: tk("depuis le dépôt : pnpm build"),
  stopServerFalls: tk("Pécule s'arrête sans cesse."),
  stopServerNotStarting: tk("Pécule n'arrive pas à démarrer."),
  stopServerSilent: tk("Pécule ne répond pas après un quart d'heure."),
  fixSeeLog: tk("le détail est dans {journal}"),
  // Un lien pour entrer (« Mot de passe oublié… »)
  linkNotReady: tk("Pécule n'est pas encore prêt."),
  linkSilent: tk("Pécule ne répond pas."),
  linkNoMembers: tk("Les membres du foyer ne se laissent pas lire."),
  linkUnknownMember: tk("Aucun membre ne s'appelle « {nom} »."),
  linkRefused: tk("Le lien n'a pas pu être créé (réponse {statut})."),
  linkFailed: tk("Le lien n'a pas pu être créé : {raison}"),
} as const;

export type StopTextId = keyof typeof STOP_TEXTS;
/** Un texte par son nom, et ses variables — dont l'une peut être elle-même un texte (la raison d'un arrêt). */
export type Told = { id: StopTextId; vars?: Record<string, string | number | Told> };

export const told = (id: StopTextId, vars?: Told["vars"]): Told => (vars ? { id, vars } : { id });

/** La phrase française : pour la ligne de commande, le journal, et une fenêtre qui ne connaîtrait pas ce texte. */
export function toldInFrench({ id, vars }: Told): string {
  const values = Object.entries(vars ?? {}).map(([name, value]) => [name, typeof value === "object" ? toldInFrench(value) : value]);
  return translate("fr", STOP_TEXTS[id], Object.fromEntries(values));
}
