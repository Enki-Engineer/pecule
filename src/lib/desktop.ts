/*
 * L'appli de bureau : Pécule sur l'ordinateur de celui qui s'en sert, sans serveur à tenir ni Docker. Elle embarque
 * Node, MySQL et l'archive prête à l'emploi ; un superviseur (`scripts/bureau.mjs`) crée le dossier des données, tire
 * les réglages, lance la base puis le serveur, et les arrête proprement. La fenêtre (la coque) ne fait que l'afficher.
 *
 * Ce qui tient l'ensemble :
 *   - rien ne sort de la machine : le serveur ne s'attache qu'à la boucle locale, et la base n'a aucun port — le
 *     serveur la joint par un socket du dossier des données, que seul le compte de la personne peut ouvrir ; sous
 *     Windows, où MySQL n'a pas de socket, par un canal nommé (`pipeName`) ;
 *   - l'adresse est `http://127.0.0.1:<port>` : pas de clé d'accès à cette adresse (`src/lib/address.ts`), on y entre
 *     par mot de passe ; le port est choisi une fois et gardé, ce que l'appareil retient (thème, agencement) en dépend ;
 *   - la base est réglée pour un foyer, pas pour un serveur : environ 165 Mo de mémoire au lieu de 500.
 *
 * Fonctions pures, partagées par le superviseur et les tests. Node lit ce fichier tel quel dans le superviseur :
 * seulement de la syntaxe TypeScript effaçable.
 */
import { sqlString, type SecretName } from "./settings-file.ts";

/** L'appli de bureau n'écoute que sur la machine elle-même. */
export const DESKTOP_HOST = "127.0.0.1";
/** Port essayé d'abord (sous la plage que le système distribue au hasard) ; s'il est pris, les suivants. */
export const DESKTOP_PORT = 47800;
/** Combien de ports sont essayés à la première ouverture. */
export const DESKTOP_PORT_TRIES = 20;
/** Nom du dossier des données. Sans accent : il entre dans des chemins que lisent MySQL et le système. */
export const DESKTOP_FOLDER = "Pecule";

/** Adresse de l'appli de bureau pour un port. */
export const desktopUrl = (port: number): string => `http://${DESKTOP_HOST}:${port}`;

/**
 * Le premier port essayé dépend du compte : deux comptes du même ordinateur ne retiennent pas le même port le jour
 * où l'autre n'était pas ouvert — le second ne démarrerait plus.
 */
export const firstPort = (uid?: number | null): number => DESKTOP_PORT + (typeof uid === "number" && Number.isInteger(uid) && uid >= 0 ? uid % 50 : 0);

/** Les ports à essayer à la première ouverture, dans l'ordre. */
export const portCandidates = (first: number = DESKTOP_PORT): number[] => Array.from({ length: DESKTOP_PORT_TRIES }, (_, i) => first + i);

export type DataDirContext = {
  platform: string;
  /** Dossier personnel du compte. */
  home: string;
  /** Variables d'environnement utiles : APPDATA (Windows), XDG_DATA_HOME (Linux). */
  env?: Record<string, string | undefined>;
};

/** Dossier des données de l'appli de bureau, là où chaque système range celles des applis. */
export function defaultDataDir(c: DataDirContext): string {
  const join = (...parts: string[]) => parts.join(c.platform === "win32" ? "\\" : "/");
  if (c.platform === "darwin") return join(c.home, "Library", "Application Support", DESKTOP_FOLDER);
  if (c.platform === "win32") return join(c.env?.APPDATA?.trim() || join(c.home, "AppData", "Roaming"), DESKTOP_FOLDER);
  return join(c.env?.XDG_DATA_HOME?.trim() || join(c.home, ".local", "share"), DESKTOP_FOLDER.toLowerCase());
}

/**
 * Ce que la fenêtre de l'appli garde elle-même dans le dossier des données, avant même qu'un Pécule y soit créé :
 * son choix (sur cet ordinateur ou en ligne), la taille de l'affichage, son journal — et, sous Windows, le verrou et
 * l'annonce par lesquels un second lancement retrouve la fenêtre déjà ouverte (`bureau/src-tauri/src/instance.rs`).
 * Reliée à un Pécule en ligne, elle n'y garde que cela.
 */
export const SHELL_ENTRIES: readonly string[] = ["fenetre.json", "journaux", "instance.json", "instance.verrou"];

/**
 * Ce qu'un dossier porte qui n'est ni à Pécule ni à sa fenêtre. On ne s'installe que dans un dossier vide, ou déjà
 * le nôtre (il a ses « reglages ») : `names` est ce qu'il contient.
 */
export function foreignEntries(names: readonly string[]): string[] {
  if (names.includes("reglages")) return [];
  return names.filter((name) => name !== ".DS_Store" && !SHELL_ENTRIES.includes(name));
}

export type DesktopLayout = {
  root: string;
  /** Réglages gardés (secrets, port) : `pecule.env`, fermé. */
  settingsDir: string;
  /** Dossier de données de MySQL. */
  database: string;
  /** Création de la base en cours : renommé en `database` une fois achevée. */
  databaseDraft: string;
  /** Sauvegardes écrites par le serveur. */
  backups: string;
  logs: string;
  /** Ce que l'instance en marche dit d'elle (processus, adresse) : il n'y en a qu'une par dossier de données. */
  lock: string;
  /** Demande d'arrêt déposée par « --arreter » sous Windows, où aucun signal ne prévient un processus. */
  stop: string;
};

/** Ce que porte le dossier des données. */
export function desktopLayout(root: string, sep: "/" | "\\" = "/"): DesktopLayout {
  const at = (name: string) => `${root}${sep}${name}`;
  return { root, settingsDir: at("reglages"), database: at("base"), databaseDraft: at("base.partiel"), backups: at("sauvegardes"), logs: at("journaux"), lock: at("bureau.json"), stop: at("bureau.arret") };
}

/**
 * Longueur que le système accepte pour le chemin d'un socket (104 octets sur macOS, 108 sur Linux, zéro final
 * compris) ; MySQL pose à côté un fichier « .lock », qui en ajoute cinq.
 */
export const SOCKET_PATH_MAX = 96;

export type SocketChoice = {
  path: string;
  /** Dossier à créer, fermé aux autres comptes, quand le socket ne tient pas dans le dossier des données. */
  privateDir: string | null;
};

/**
 * Où MySQL pose son socket : dans le dossier des données, que seul le compte peut ouvrir. Un chemin trop long pour le
 * système (un nom de compte long suffit) : dans un dossier fermé du dossier temporaire, sous un nom tiré du dossier
 * des données (`hash`, donné par l'appelant).
 */
export function chooseSocket(root: string, c: { tmp: string; uid: number | string; hash: string; bytes?: (text: string) => number }): SocketChoice {
  const bytes = c.bytes ?? ((text: string) => new TextEncoder().encode(text).length);
  const inside = `${root}/base.sock`;
  if (bytes(inside) <= SOCKET_PATH_MAX) return { path: inside, privateDir: null };
  const privateDir = `${c.tmp.replace(/\/+$/, "")}/pecule-${c.uid}`;
  return { path: `${privateDir}/${c.hash.slice(0, 12)}.sock`, privateDir };
}

/** Là où Windows range ses canaux nommés. */
export const PIPE_PREFIX = "\\\\.\\pipe\\";

/**
 * Sous Windows, MySQL n'a pas de socket : la base est jointe par un canal nommé — toujours aucun port. Tout compte de
 * l'ordinateur peut s'y présenter : c'est le mot de passe de la base qui la garde. Le nom est tiré à chaque démarrage
 * (`random`) : personne ne peut l'occuper d'avance pour se faire passer pour la base ; `hash`, tiré du dossier des
 * données, dit seulement à qui il est.
 */
export const pipeName = (hash: string, random: string): string => `pecule-${hash.slice(0, 12)}-${random}`;

/** Le chemin par lequel un programme joint ce canal. */
export const pipePath = (name: string): string => `${PIPE_PREFIX}${name}`;

/** Le nom du canal que désigne ce chemin ; `null` si c'est un socket. */
export const pipeOf = (socket: string): string | null => (socket.startsWith(PIPE_PREFIX) && socket.length > PIPE_PREFIX.length ? socket.slice(PIPE_PREFIX.length) : null);

export type MysqlPaths = {
  /** Dossier de MySQL (celui qui porte `bin/mysqld`). */
  basedir: string;
  datadir: string;
  /** Chemin du socket ; sous Windows, celui du canal nommé (`pipePath`). */
  socket: string;
  /** Journal des erreurs de MySQL. */
  log: string;
};

/** Ce que tout lancement de `mysqld` reçoit : aucun fichier de réglages du système n'est lu (`--no-defaults`, en tête). */
const mysqlCommon = (p: Pick<MysqlPaths, "basedir" | "datadir" | "log">): string[] => ["--no-defaults", `--basedir=${p.basedir}`, `--datadir=${p.datadir}`, `--lc-messages-dir=${p.basedir}/share`, `--log-error=${p.log}`];

/** Crée un dossier de données neuf. L'administrateur de la base naît sans mot de passe : il en reçoit un au premier démarrage, et rien n'écoute d'ici là. */
export const mysqlInitArgs = (p: Pick<MysqlPaths, "basedir" | "datadir" | "log">): string[] => [...mysqlCommon(p), "--initialize-insecure"];

/**
 * Lance la base de l'appli de bureau : aucun port (socket seul), et des réglages de foyer — sans eux, MySQL se
 * prépare à servir des centaines de connexions et prend un demi-gigaoctet.
 */
export function mysqlArgs(p: MysqlPaths): string[] {
  const pipe = pipeOf(p.socket);
  return [
    ...mysqlCommon(p),
    // Un canal nommé se donne à MySQL par son nom seul, et se demande : il n'en ouvre pas de lui-même. Sous Windows,
    // MySQL se dédouble aussi (un processus en surveille un second, pour sa commande RESTART) : un seul ici — celui
    // qu'on lance est la base, c'est lui qu'on reconnaît et qu'on arrête.
    ...(pipe ? [`--socket=${pipe}`, "--enable-named-pipe", "--no-monitor"] : [`--socket=${p.socket}`]),
    `--pid-file=${p.datadir}/mysqld.pid`,
    // Aucun port : ni celui de MySQL, ni celui de son protocole X.
    "--skip-networking",
    "--mysqlx=OFF",
    "--skip-name-resolve",
    // Aucun fichier lu ni écrit sur le disque à la demande d'une requête.
    "--secure-file-priv=NULL",
    "--local-infile=OFF",
    "--character-set-server=utf8mb4",
    "--collation-server=utf8mb4_unicode_ci",
    // Mémoire : sans les tables de mesure, avec un tampon et un journal à la taille d'un foyer.
    "--performance-schema=OFF",
    "--innodb-buffer-pool-size=64M",
    "--innodb-log-buffer-size=8M",
    "--innodb-redo-log-capacity=32M",
    "--key-buffer-size=16K",
    "--max-connections=30",
    "--table-open-cache=400",
    "--table-definition-cache=400",
    "--thread-cache-size=4",
    "--tmp-table-size=16M",
    "--max-heap-table-size=16M",
    // Le journal binaire sert à la réplication : ici, il ne ferait que remplir le disque.
    "--disable-log-bin",
  ];
}

/**
 * Le chemin qu'on donne à MySQL pour Windows. Il ne lit un chemin que dans les lettres de la page de codes du système :
 * le dossier d'un compte dont le nom s'écrit dans un autre alphabet que celui de son Windows lui échappe, et il
 * s'arrête sans un mot. Windows garde, sur la plupart des volumes, un nom court à côté du vrai
 * (« C:\Users\UKASZ~1 ») : il mène au même dossier, et ne porte que des lettres que toute page de codes connaît.
 * `reads` : ce chemin se lit-il tel quel ? `short` : son nom court, s'il en a un. Rien : MySQL ne peut pas y aller —
 * le volume ne garde pas de noms courts —, et c'est au superviseur de le dire avant de le lancer.
 */
export function pathForMysql(place: string, reads: (text: string) => boolean, short: (place: string) => string | null): string | null {
  if (reads(place)) return place;
  const other = short(place);
  return other && other !== place && reads(other) ? other : null;
}

/** Un chemin placé sous `root`, redit sous `as` — le même dossier, par un autre nom ; ailleurs, il ne change pas. */
export const underName = (place: string, root: string, as: string, sep: string): string => (place === root ? as : place.startsWith(root + sep) ? as + place.slice(root.length) : place);

/** Les mots de passe de la base de l'appli de bureau : les mêmes secrets que le conteneur MariaDB de `compose.yaml`. */
export type DatabasePasswords = Record<Extract<SecretName, "DB_PASSWORD" | "DEMO_DB_PASSWORD" | "DB_ROOT_PASSWORD">, string>;

/**
 * Ce que le superviseur joue à chaque démarrage, en administrateur de la base : son mot de passe, les deux bases et
 * leurs comptes. Tout se rejoue sans dégât — un premier démarrage coupé en route se termine au suivant, et un mot de
 * passe est toujours celui des réglages gardés. La démo a son propre compte : une session de démo ne peut pas lire la
 * vraie base, même par une erreur du code.
 */
export function provisionSql(p: DatabasePasswords): string[] {
  const account = (user: string, database: string, password: string) => [
    `CREATE DATABASE IF NOT EXISTS ${database} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    `CREATE USER IF NOT EXISTS '${user}'@'localhost' IDENTIFIED BY ${sqlString(password)}`,
    `ALTER USER '${user}'@'localhost' IDENTIFIED BY ${sqlString(password)}`,
    `GRANT ALL PRIVILEGES ON ${database}.* TO '${user}'@'localhost'`,
  ];
  return [`ALTER USER 'root'@'localhost' IDENTIFIED BY ${sqlString(p.DB_ROOT_PASSWORD)}`, ...account("pecule", "pecule", p.DB_PASSWORD), ...account("pecule_demo", "pecule_demo", p.DEMO_DB_PASSWORD)];
}

/** Adresse d'une base jointe par socket (ou par canal nommé, `src/lib/db-connection.ts`), telle que la lit le serveur. */
const socketUrl = (user: string, password: string, database: string, socket: string) => `mysql://${user}:${encodeURIComponent(password)}@localhost/${database}?socketPath=${encodeURIComponent(socket)}`;

/** Adresses des deux bases de l'appli de bureau (la base, celle de la démo). */
export function desktopDatabaseUrls(socket: string, p: Pick<DatabasePasswords, "DB_PASSWORD" | "DEMO_DB_PASSWORD">): { DATABASE_URL: string; DEMO_DATABASE_URL: string } {
  return { DATABASE_URL: socketUrl("pecule", p.DB_PASSWORD, "pecule", socket), DEMO_DATABASE_URL: socketUrl("pecule_demo", p.DEMO_DB_PASSWORD, "pecule_demo", socket) };
}

/** Ce qui dit au serveur qu'il tourne dans l'appli de bureau (`src/server/install.ts`). */
export const DESKTOP_FLAG = "PECULE_BUREAU";

/**
 * Ce qui dit au serveur que la fenêtre de l'appli (la coque) est là. Elle seule sait rendre au serveur le retour d'une
 * banque : Enable Banking exige une adresse de retour en https, que l'appli de bureau n'a pas. L'adresse déclarée chez
 * lui est alors `https://localhost:<port>/…` — personne ne la sert : la coque la reconnaît avant que la fenêtre n'y
 * aille, et rend le même chemin au serveur local. Sans la coque (superviseur lancé à la main, Pécule ouvert dans un
 * navigateur), ce retour n'arriverait nulle part : l'adresse reste celle de l'appli, en http, et l'écran dit qu'il
 * faut du https.
 */
export const DESKTOP_SHELL_FLAG = "PECULE_BUREAU_COQUE";

/** Adresse que la banque rappelle dans l'appli de bureau : jamais servie, reconnue par la coque. */
export const desktopReturnOrigin = (port: number | string): string => `https://localhost:${port}`;

/**
 * D'où la banque revient : l'adresse de l'appli partout, sauf dans la fenêtre de l'appli de bureau. `env` : ce que le
 * serveur a reçu ; `appUrl` : son adresse.
 */
export function bankReturnOrigin(env: Record<string, string | undefined>, appUrl: string): string {
  const url = new URL(appUrl);
  return env[DESKTOP_FLAG] === "1" && env[DESKTOP_SHELL_FLAG] === "1" && url.port ? desktopReturnOrigin(url.port) : url.origin;
}

/** Ce que la coque reconnaît pour ouvrir l'accord d'une banque dans sa propre fenêtre. */
export const SHELL_BANK_SCHEME = "pecule-banque";

/**
 * Ce par quoi la fenêtre de l'appli de bureau s'annonce à un Pécule en ligne (dans son « User-Agent ») : le serveur
 * n'est pas sur l'ordinateur, il ne peut pas le savoir autrement. N'importe qui peut l'écrire : cela ne donne aucun
 * droit, seulement les mots et les réglages qui vont avec la fenêtre.
 */
export const SHELL_AGENT = "PeculeBureau";
export const isShellAgent = (userAgent: string | undefined | null): boolean => typeof userAgent === "string" && new RegExp(`(?:^|\\s)${SHELL_AGENT}/\\d`).test(userAgent);

/**
 * Le système de la fenêtre de l'appli de bureau, lu dans ce qu'elle annonce (`annonce`,
 * bureau/src-tauri/src/apparence.rs) : l'écran y nomme ce que chaque ordinateur appelle à sa façon — le Dock d'un Mac,
 * la barre des tâches de Windows, et sous Linux, où chaque bureau a ses mots, rien qui soit d'un bureau plutôt que d'un
 * autre. Ce qui n'est ni Windows ni Linux est un Mac : c'est l'annonce de toujours, celle des fenêtres d'avant.
 */
export type ShellSystem = "mac" | "windows" | "linux";
export const SHELL_SYSTEMS = ["mac", "windows", "linux"] as const satisfies readonly ShellSystem[];
export const shellSystem = (userAgent: string | undefined | null): ShellSystem => {
  if (typeof userAgent !== "string") return "mac";
  return /\(Windows NT /.test(userAgent) ? "windows" : /\(X11; Linux /.test(userAgent) ? "linux" : "mac";
};

/**
 * La barre de menus de l'appli est-elle dans sa fenêtre ? Sous Windows et sous Linux (`menus::barre_de_fenetre`,
 * bureau/src-tauri/src/menus.rs) : cinq menus — Fichier, Édition, Affichage, Aller, Aide —, des raccourcis par
 * « Ctrl », et « Ctrl » et la molette pour la taille de l'affichage. Sur Mac, elle est en haut de l'écran, avec un
 * menu au nom de l'appli et un menu « Présentation ».
 */
export const barInWindow = (system: ShellSystem): boolean => system !== "mac";

/** La version de l'appli de bureau qui s'annonce (« 1.73.0 ») ; rien si ce n'est pas elle. */
export function shellVersion(userAgent: string | undefined | null): string | null {
  const found = typeof userAgent === "string" ? new RegExp(`(?:^|\\s)${SHELL_AGENT}/(\\d+\\.\\d+\\.\\d+)(?:\\s|$)`).exec(userAgent) : null;
  return found ? found[1]! : null;
}

/**
 * La fenêtre qui s'annonce est-elle au moins de cette version ? Ce que l'écran demande à la fenêtre (`shellAction`)
 * n'existe que depuis une version donnée de l'appli, qui se met à jour à son rythme, pas à celui du serveur.
 */
export function shellAtLeast(userAgent: string | undefined | null, version: string): boolean {
  const shown = shellVersion(userAgent)?.split(".").map(Number);
  const wanted = version.split(".").map(Number);
  if (!shown || wanted.length !== 3 || wanted.some(Number.isNaN)) return false;
  for (let i = 0; i < 3; i++) if (shown[i]! !== wanted[i]!) return shown[i]! > wanted[i]!;
  return true;
}

/**
 * Ce que la barre des menus de l'appli de bureau demande à l'écran : ouvrir un écran, la recherche, l'assistant…
 * La coque le dit à la page par un évènement, comme elle lui dit la taille de l'affichage : la page n'y gagne aucun
 * droit, rien qu'elle ne fasse déjà d'un clic ou d'une touche. Le composant qui sait faire le geste retient
 * l'évènement (`preventDefault`, `useShellMenu`) ; pour une demande que personne n'a prise — la page d'un Pécule
 * d'avant ce menu, un écran sans coquille —, la coque fait ce qu'elle peut seule : ouvrir l'adresse.
 */
export const SHELL_MENU_EVENT = "pecule-menu";
export const SHELL_MENU_COMMANDS = ["aller", "recherche", "assistant", "assistant-plein", "replier", "montants", "raccourcis", "operation", "conversation", "synchroniser", "depot"] as const;
export type ShellMenuCommand = (typeof SHELL_MENU_COMMANDS)[number];

/**
 * Les gestes du menu qui ne s'offrent que si la page les nomme (`shellNote("menu", { avec })`, à côté des écrans que
 * le foyer a retirés, `sans`) : l'appli de bureau se met à jour à son rythme et le serveur au sien — un Pécule en
 * ligne d'avant ces gestes n'en nomme aucun, et la fenêtre les grise au lieu de proposer un élément qui ne ferait
 * rien. La coque tient la même liste (`QUE_LA_PAGE_NOMME`, bureau/src-tauri/src/menus.rs ; un test compare).
 */
export const SHELL_MENU_NAMED = ["operation", "conversation", "synchroniser", "depot"] as const satisfies readonly ShellMenuCommand[];

/**
 * Ceux que la page nomme à cet instant : tous ceux qu'elle sait faire, sauf ce qui ne mènerait nulle part chez ce
 * foyer — « Nouvelle opération… » quand aucun de ses comptes n'est tenu à la main (`manual` : il en a un ; tant
 * qu'on ne le sait pas, il n'en a pas).
 */
export function shellMenuGestures(facts: { manual: boolean }): string {
  return SHELL_MENU_NAMED.filter((geste) => geste !== "operation" || facts.manual).join(",");
}

/**
 * La première version de l'appli de bureau dont le menu suit les écrans du foyer (`shellAtLeast`) : l'écran lui dit
 * ceux que le foyer a retirés, et le menu « Aller » les grise. (La 1.105.0, qui le lui disait par une navigation, n'a
 * pas été publiée : voir `SHELL_NOTE_SINCE`.)
 */
export const SHELL_MENU_SINCE = "1.106.1";

/**
 * La première version de l'appli de bureau qui lit ce que la page lui dit par une demande de fenêtre (`window.open`,
 * refusée après lecture) : c'est par là que passe ce qui est dit sans geste de la personne — au montage d'un écran,
 * à l'arrivée d'une donnée (`shellNote`, src/client/desktop.ts). Une navigation, même refusée par la coque, chasse
 * celle que la fenêtre a en cours : dite ainsi au montage de la coquille, la liste des écrans faisait perdre un
 * chargement de page demandé au même instant (relevé le 05/12/2026 dans la fenêtre du Mac, comme la veille dans
 * celle de Windows). Une fenêtre plus ancienne ouvrirait une telle demande dans le navigateur : elle garde la
 * navigation.
 */
export const SHELL_NOTE_SINCE = "1.106.1";

/**
 * Ce que la page dit à la fenêtre pour la pastille de son icône (`src/client/shellBadge.ts`) : le nombre de lignes de
 * « À traiter ». Zéro quand le membre a coupé la pastille ; rien tant qu'il n'y a rien à dire — la fenêtre ne sait
 * pas porter de pastille, ou la liste n'est pas encore arrivée (dire zéro en attendant ferait clignoter la pastille
 * à chaque page rechargée).
 */
export function badgeCount(able: boolean, wanted: boolean, lines: readonly unknown[] | undefined): number | null {
  if (!able) return null;
  if (!wanted) return 0;
  return lines ? lines.length : null;
}

/** L'âge à partir duquel la liste de « À traiter » est relue pour la pastille, quand la fenêtre donne le rythme. */
export const BADGE_REFRESH_MS = 5 * 60_000;

/** La liste lue à `updatedAt` date-t-elle ? Jamais lue : elle arrive, il n'y a rien à redemander. */
export const badgeStale = (updatedAt: number | undefined, now: number): boolean => !!updatedAt && now - updatedAt >= BADGE_REFRESH_MS;

/** Un chemin de Pécule et rien d'autre : ni une autre adresse, ni ce qu'un navigateur lirait comme telle (« //hôte »). */
const ownPath = (path: string): boolean => /^\/(?![/\\])[^\s\\]*$/.test(path);

/** Lit ce que le menu demande — « recherche », « aller:/budget ». Rien si la demande n'est pas de celles-là. */
export function shellMenuCommand(detail: unknown): { name: ShellMenuCommand; path: string } | null {
  if (typeof detail !== "string") return null;
  const cut = detail.indexOf(":");
  const [name, path] = cut < 0 ? [detail, ""] : [detail.slice(0, cut), detail.slice(cut + 1)];
  const known = SHELL_MENU_COMMANDS.find((c) => c === name);
  // Seul « aller » porte un chemin, et il en porte toujours un.
  if (!known || (known === "aller") !== (path !== "") || (path !== "" && !ownPath(path))) return null;
  return { name: known, path };
}

/**
 * L'adresse où l'écran part donner l'accord chez la banque. Partout, celle de la banque. Dans la fenêtre de l'appli
 * de bureau, la même, emballée : la coque ne laisse jamais la fenêtre de Pécule quitter Pécule — tout autre lien
 * extérieur part dans le navigateur —, et ouvre celle-ci dans une fenêtre à part, qui se referme au retour.
 */
export function bankAuthLink(env: Record<string, string | undefined>, url: string, opts: { shell?: boolean } = {}): string {
  // `shell` : la demande vient de la fenêtre de l'appli, ouverte sur un Pécule en ligne.
  const window = (env[DESKTOP_FLAG] === "1" && env[DESKTOP_SHELL_FLAG] === "1") || opts.shell === true;
  return window ? `${SHELL_BANK_SCHEME}://ouvrir?vers=${encodeURIComponent(url)}` : url;
}

/** Secrets que le serveur reçoit (les mots de passe de la base ne lui arrivent que dans l'adresse de ses deux bases). */
const SERVER_SETTINGS = ["API_TOKEN", "SETUP_CODE", "SYNC_TOKEN", "SECRET_KEY"] as const;

export type ServerEnvContext = {
  port: number;
  socket: string;
  /** Les réglages gardés (secrets). */
  settings: Record<string, string | undefined>;
  backups: string;
  /** Ce que le superviseur a lui-même reçu : seul ce qu'il faut à un processus pour tourner en est repris. */
  parent: Record<string, string | undefined>;
  /** Lancé par la fenêtre de l'appli (la coque) : elle rendra au serveur le retour de la banque. */
  shell?: boolean;
};

/**
 * Variables que tout processus reprend de son parent ; rien d'autre ne passe. La seconde ligne est celle de Windows :
 * sans elles, un programme n'y trouve ni son dossier temporaire, ni le dossier du compte, ni le système lui-même.
 */
const INHERITED = [
  ...["PATH", "HOME", "USER", "LOGNAME", "TMPDIR", "LANG", "LC_ALL", "TZ"],
  ...["SystemRoot", "SystemDrive", "windir", "ComSpec", "PATHEXT", "APPDATA", "LOCALAPPDATA", "ProgramData", "USERPROFILE", "USERNAME", "TEMP", "TMP"],
];

/** L'environnement réduit d'un processus lancé par le superviseur (la base, le serveur) : ce qu'il lui faut pour tourner, rien du terminal. */
export function inheritedEnv(parent: Record<string, string | undefined>): Record<string, string> {
  const env: Record<string, string> = {};
  for (const name of INHERITED) if (parent[name]) env[name] = parent[name]!;
  return env;
}

/**
 * L'environnement du serveur de l'appli de bureau, complet et fermé : ni les variables du terminal, ni un fichier
 * `.env` qui traînerait là où il est lancé n'y ajoutent rien — une clé d'un autre projet n'entre pas dans cette
 * installation, et sa base ne peut pas être détournée.
 */
export function desktopServerEnv(c: ServerEnvContext): Record<string, string> {
  const env = inheritedEnv(c.parent);
  for (const name of SERVER_SETTINGS) if (c.settings[name]) env[name] = c.settings[name]!;
  return {
    ...env,
    NODE_ENV: "production",
    PORT: String(c.port),
    LISTEN_HOST: DESKTOP_HOST,
    APP_URL: desktopUrl(c.port),
    ...desktopDatabaseUrls(c.socket, { DB_PASSWORD: c.settings.DB_PASSWORD ?? "", DEMO_DB_PASSWORD: c.settings.DEMO_DB_PASSWORD ?? "" }),
    // Personne entre la fenêtre et le serveur.
    TRUST_PROXY: "0",
    BACKUP_DIR: c.backups,
    [DESKTOP_FLAG]: "1",
    ...(c.shell ? { [DESKTOP_SHELL_FLAG]: "1" } : {}),
    // Aucun fichier `.env` du dossier courant n'est lu.
    DOTENV_CONFIG_PATH: c.backups.startsWith("/") ? "/dev/null" : "NUL",
  };
}

/** Combien de fois le serveur est relancé après un arrêt inattendu, et sur quelle durée. */
export const RESTART_LIMIT = 5;
export const RESTART_WINDOW_MS = 10 * 60_000;

/** Le serveur s'est arrêté seul : le relancer, ou renoncer s'il vient déjà de tomber plusieurs fois ? `falls` : les heures de ses arrêts. */
export function mayRestart(falls: number[], now: number): boolean {
  return falls.filter((at) => now - at < RESTART_WINDOW_MS).length < RESTART_LIMIT;
}

/** Ce que le superviseur écrit de lui pendant qu'il tourne (fichier `bureau.json` du dossier des données). */
export type DesktopLock = {
  pid: number;
  /** Heure de lancement du superviseur, telle que la dit le système : un autre processus qui reprendrait son numéro n'est pas lui. */
  started: string;
  port: number;
  url: string;
  since: string;
  version: string;
};

/** Lit ce fichier ; `null` s'il est absent, abîmé ou d'une autre forme. */
export function parseLock(text: string): DesktopLock | null {
  try {
    const v = JSON.parse(text) as Partial<DesktopLock> | null;
    if (!v || !Number.isInteger(v.pid) || !Number.isInteger(v.port) || typeof v.url !== "string") return null;
    return { pid: v.pid!, started: typeof v.started === "string" ? v.started : "", port: v.port!, url: v.url, since: typeof v.since === "string" ? v.since : "", version: typeof v.version === "string" ? v.version : "" };
  } catch {
    return null;
  }
}

/**
 * La ligne de commande d'un processus porte-t-elle cet argument, en entier ? « --bureau=/donnees » ne reconnaît pas
 * « --bureau=/donnees-voisin » : c'est à cela qu'on reconnaît la base et le serveur d'un dossier de données. Windows
 * met entre guillemets un argument qui porte une espace : le guillemet le termine alors.
 */
export const hasArgument = (command: string, argument: string): boolean => command.endsWith(argument) || command.includes(`${argument} `) || command.includes(`${argument}"`);

/**
 * Ce que Windows dit d'un processus, tel que le superviseur le lui demande : sur la première ligne son heure de
 * lancement, sur les suivantes sa ligne de commande. Rien de lisible (il n'existe plus, il est à un autre compte) :
 * deux textes vides.
 */
export function parseWindowsProcess(output: string): { started: string; command: string } {
  const [started = "", ...rest] = output.split(/\r?\n/);
  return { started: started.trim(), command: rest.join(" ").trim() };
}

/**
 * Ce que Linux dit d'un processus, lu dans « /proc/<numéro> » — il y est sur tout Linux, alors que « ps » manque sur
 * plus d'une machine, et sans lui le superviseur ne reconnaissait plus son propre verrou. `cmdline` : sa ligne de
 * commande, ses arguments séparés par un octet nul, écrits ici à la suite comme « ps » les écrit. `stat` : son
 * vingt-deuxième champ dit quand il a été lancé, en tics d'horloge depuis le démarrage de la machine — compté après
 * la dernière parenthèse, le nom du programme pouvant porter des espaces et des parenthèses. Cet instant ne bouge
 * pas de la vie du processus (l'heure qu'en tire « ps » suit, elle, l'horloge de la machine, et change quand on la
 * remet à l'heure) ; `boot`, le numéro de ce démarrage de la machine, le distingue du même instant d'un autre
 * démarrage. Rien de lisible (le processus n'existe plus) : deux textes vides.
 */
export function parseLinuxProcess(cmdline: string, stat: string, boot: string): { started: string; command: string } {
  const ticks = stat.includes(")") ? (stat.slice(stat.lastIndexOf(")") + 1).trim().split(/\s+/)[19] ?? "") : "";
  return { started: /^\d+$/.test(ticks) ? `${boot.trim()}:${ticks}` : "", command: cmdline.split("\0").filter(Boolean).join(" ").trim() };
}

/** Le canal nommé d'une base, lu sur sa ligne de commande (`--socket=…`) : c'est par lui qu'on lui demande de s'arrêter. */
export function pipeOfCommand(command: string): string | null {
  const found = /(?:^|[\s"])--socket=([^\s"]+)/.exec(command);
  return found ? pipePath(found[1]!) : null;
}

/** L'identifiant du compte (« S-1-5-21-… ») dans ce que répond `whoami /user /fo csv /nh` ; `null` s'il n'y est pas. */
export function parseSid(output: string): string | null {
  return /"(S-1-[0-9-]+)"\s*$/.exec(output.trim())?.[1] ?? null;
}

/**
 * Ce qui ferme un dossier de Windows aux autres comptes (`icacls`) : il n'hérite plus rien du dossier qui le porte,
 * et seuls y entrent le compte, le système et les administrateurs de l'ordinateur — ce qu'il contient en hérite.
 */
export const closedAclArgs = (dir: string, sid: string): string[] => [dir, "/inheritance:r", "/grant:r", `*${sid}:(OI)(CI)F`, "*S-1-5-18:(OI)(CI)F", "*S-1-5-32-544:(OI)(CI)F", "/q"];

/**
 * Ce que le MySQL pour Windows attend de Windows : les bibliothèques de l'outillage C++ de Microsoft (« Visual C++
 * Redistributable »). L'appli ne les porte pas — la licence de MySQL ne permet de s'appuyer sur elles que si elles
 * n'accompagnent pas le programme (src/lib/pe-file.ts) — ; Microsoft les installe dans Windows, où presque tout
 * ordinateur les a déjà. La fabrication vérifie que MySQL n'en demande pas d'autre (bureau/fabriquer.mjs).
 */
export const VC_RUNTIME: readonly string[] = ["msvcp140.dll", "vcruntime140.dll", "vcruntime140_1.dll"];

/** L'adresse où Microsoft les donne. */
export const VC_RUNTIME_URL = "https://aka.ms/vs/17/release/vc_redist.x64.exe";

/**
 * Le code par lequel Windows dit qu'un programme n'a pas pu se charger : une bibliothèque introuvable, ou qui n'a
 * pas ce qu'il y cherche (trop ancienne). Le programme n'a alors rien écrit, pas même son journal.
 */
export const lacksLibrary = (code: number | null | undefined): boolean => code === 0xc0000135 || code === 0xc0000139;

/**
 * La bibliothèque C (glibc) la plus récente qu'une pièce de l'appli pour Linux a le droit d'exiger : celle
 * d'Ubuntu 22.04, la plus ancienne des distributions encore suivies que l'appli vise. Un programme fait pour une
 * glibc plus récente ne se charge pas sur une plus ancienne, et ne le dit que là : la fabrication lit donc dans
 * chaque programme embarqué — Node, MySQL, ses bibliothèques et celles qui lui sont jointes — la version qu'il exige
 * (`looseNeeds`, src/lib/elf-file.ts) et s'arrête au-dessus de celle-ci (bureau/fabriquer.mjs). Ce n'est que le
 * plancher des pièces : celui de l'appli entière tient aussi à la machine où sa coque est compilée.
 */
export const LINUX_GLIBC = "2.35";

/**
 * Ce que l'appli pour Linux attend du système qui la lance, socle de Linux mis à part (`isLinuxBase`,
 * src/lib/elf-file.ts) : les bibliothèques que ses programmes demandent et que l'AppImage ne porte pas. Ce sont
 * celles qu'une appli ne doit pas apporter avec elle — ce qui dessine à l'écran tient au pilote de la carte
 * graphique de la machine, les polices et le son à ses réglages —, que tout bureau de Linux installe, et que l'outil
 * qui remplit l'AppImage laisse donc au système (la liste du projet AppImage). La fabrication relit dans chaque
 * programme de l'AppImage ce qu'il demande et où le lanceur le fait chercher (`systemNeeds`), et s'arrête si le
 * compte n'est pas exactement celui-ci (bureau/fabriquer.mjs) : une bibliothèque de plus qui sortirait de l'AppImage
 * — une version de WebKitGTK qui en demande une nouvelle — se voit là, pas chez quelqu'un. Le guide les nommera.
 */
export const LINUX_SYSTEM_LIBS: readonly string[] = [
  "libEGL.so.1",
  "libGL.so.1",
  "libX11-xcb.so.1",
  "libX11.so.6",
  "libasound.so.2",
  "libcom_err.so.2",
  "libdrm.so.2",
  "libexpat.so.1",
  "libfontconfig.so.1",
  "libfreetype.so.6",
  "libfribidi.so.0",
  "libgbm.so.1",
  "libgmp.so.10",
  "libgpg-error.so.0",
  "libharfbuzz.so.0",
  "libwayland-client.so.0",
  "libxcb.so.1",
  "libz.so.1",
];

/**
 * Ce que la fenêtre de l'appli pour Linux charge en cours de route pour dessiner, sans le demander à son
 * chargement — aucun programme ne le déclare, `LINUX_SYSTEM_LIBS` ne peut donc pas le dire : WebKitGTK ouvre
 * lui-même la bibliothèque graphique du système. Un système installé sans bureau ne l'a pas toujours, et la fenêtre
 * s'y arrêtait sans un mot : la coque regarde avant d'ouvrir sa fenêtre si elles se chargent (`GRAPHIQUES`,
 * bureau/src-tauri/src/appimage.rs — un test compare), et dit sinon ce qu'il faut installer. L'AppImage n'en porte
 * aucune : celle qu'elle porterait répondrait à la place de celle du système, sans le pilote de la machine.
 */
export const LINUX_GRAPHICS: readonly string[] = ["libGLESv2.so.2", "libEGL.so.1"];

/**
 * Ce que l'outil de Tauri range dans l'AppImage et dont l'appli ne se sert pas : la fabrication le retire
 * (bureau/fabriquer.mjs). `libs` : la bibliothèque des indicateurs, sous l'un ou l'autre de ses noms — il l'y pose
 * dès que la coque prend l'option « tray-icon » (crates/tauri-cli/src/interface/rust.rs, relu à la version 2.13.0),
 * et linuxdeploy va chercher ce qu'elle demande. L'icône de Pécule est un objet du bus de session (« linux-ksni »,
 * bureau/src-tauri/src/zone.rs) : la coque ne charge jamais cette bibliothèque, et avec elle part ce qu'elle seule
 * demandait (`leavesWith`, src/lib/elf-file.ts). `dirs` : les descriptions d'introspection de la machine qui
 * fabrique, que le greffon GTK de linuxdeploy recopie d'un bloc — elles servent aux programmes écrits en Python ou
 * en JavaScript de GNOME ; rien dans l'appli n'en lit une.
 */
export const APPIMAGE_UNUSED: { readonly libs: readonly string[]; readonly dirs: readonly string[] } = {
  libs: ["libayatana-appindicator3.so.1", "libappindicator3.so.1"],
  dirs: ["usr/lib/girepository-1.0"],
};

/**
 * Ce que l'AppImage garde de GStreamer, par quoi la fenêtre de Linux joue et écoute un son : les greffons de ce
 * dont Pécule se sert — lire un son (WAV, MP3, Ogg, Opus, FLAC), le mettre en forme, le jouer et ouvrir le micro par
 * le serveur de son du bureau (PulseAudio, ou PipeWire qui parle comme lui) ou par ALSA. L'outil de Tauri, laissé
 * faire, y recopie tous les greffons de la machine qui fabrique — la vidéo, les caméras, les écrans, le réseau —,
 * avec les bibliothèques que chacun demande : des dizaines de mégaoctets dont l'appli ne joue rien, et autant de
 * licences à suivre. La fabrication ne lui montre que ceux-ci (bureau/fabriquer.mjs) et s'arrête si l'un manque à
 * la machine. Le moteur n'y trouve pas de quoi enregistrer lui-même : la page enregistre alors la voix
 * (src/client/voice.ts).
 */
export const APPIMAGE_GSTREAMER: readonly string[] = [
  // Le cœur (paquet « libgstreamer1.0-0 »).
  "libgstcoreelements.so",
  // « gstreamer1.0-plugins-base ».
  "libgstapp.so",
  "libgstaudioconvert.so",
  "libgstaudiomixer.so",
  "libgstaudiorate.so",
  "libgstaudioresample.so",
  "libgstgio.so",
  "libgstogg.so",
  "libgstopus.so",
  "libgstpbtypes.so",
  "libgstplayback.so",
  "libgstrawparse.so",
  "libgsttypefindfunctions.so",
  "libgstvolume.so",
  "libgstvorbis.so",
  // « gstreamer1.0-alsa ».
  "libgstalsa.so",
  // « gstreamer1.0-plugins-good ».
  "libgstapetag.so",
  "libgstaudiofx.so",
  "libgstaudioparsers.so",
  "libgstautodetect.so",
  "libgstflac.so",
  "libgsticydemux.so",
  "libgstid3demux.so",
  "libgstinterleave.so",
  "libgstmpg123.so",
  "libgstwavparse.so",
  // « gstreamer1.0-pulseaudio ».
  "libgstpulseaudio.so",
];

/**
 * Les dossiers d'une AppImage où son lanceur fait chercher les bibliothèques, lus dans le lanceur lui-même
 * (« AppRun », en texte) : il les écrit dans le « LD_LIBRARY_PATH » qu'il donne à l'appli, chacun sous la racine de
 * l'AppImage (« %s/usr/lib/ »), et finit par celui qu'il a reçu. Rendus depuis cette racine (« usr/lib ») ; `null`
 * si le lanceur ne l'écrit pas ainsi — la fabrication ne suppose alors rien.
 */
export function launcherLibDirs(launcher: string): string[] | null {
  const found = /LD_LIBRARY_PATH=((?:%s\/[\w./-]+:)+)%s(?![\w/])/.exec(launcher)?.[1];
  if (!found) return null;
  return found.split(":").filter(Boolean).map((dir) => dir.replace(/^%s\//, "").replace(/\/+$/, ""));
}

/**
 * Le NSIS qui fabrique l'installateur de Windows : celui que l'outil de Tauri épingle, télécharge et contrôle par
 * son empreinte. Depuis sa version 2.13.0, cet outil prend d'abord un NSIS qu'il trouve sur la machine — celui que
 * désigne `NSIS_PATH`, puis un « makensis » du `PATH` — et ne retombe sur le sien qu'à défaut : sur une machine qui
 * en porte un, l'installateur publié ne serait plus fabriqué par le NSIS avec lequel il a été essayé. Parmi les
 * machines de GitHub, l'image « windows-2022 » a le sien ; celle que prend le flux, « windows-2025 », n'en avait pas
 * le 07/12/2026, et rien ne le promet de la suivante. La fabrication ne montre donc à l'outil aucun NSIS de la
 * machine (`withoutNsis`, et `machineNsis` pour dire ce qu'elle écarte), et relit dans l'installateur fabriqué la
 * version qui l'a fait (`installerNsis`) : elle s'arrête si ce n'est pas celle-ci.
 * Quand Tauri épingle un autre NSIS, cette version change avec lui, une fois l'installateur rejoué.
 */
export const INSTALLER_NSIS = "3.13";

/**
 * Le dossier de l'appli pour Windows, sous `%LOCALAPPDATA%`, et celui qu'elle a quitté. Ses versions 1.111.0 à
 * 1.111.4 s'installaient dans « Pecule » : c'est aussi là qu'un autre logiciel du même nom range ses données, et un
 * compte peut porter les deux. Plus rien ne s'y installe ; la version qui s'y trouve est déménagée par
 * l'installateur de la suivante (`bureau/src-tauri/windows/accroches.nsh`, qui porte les mêmes noms — un test
 * compare), sans qu'aucun fichier qui n'est pas à Pécule y soit retiré. Le dossier des données du foyer, lui, n'a
 * pas bougé : « Pecule », sous `%APPDATA%` (`lieu.rs`).
 */
export const WINDOWS_APP_FOLDER = "Pecule.org";
export const WINDOWS_LEFT_FOLDER = "Pecule";

/**
 * La dernière version publiée qui s'installait dans le dossier quitté : son installateur, tel qu'il est joint à sa
 * version sur GitHub. L'essai du déménagement (`bureau/essais/demenagement.mjs`) part de lui — c'est son
 * désinstallateur, déjà publié, que le nouvel installateur doit savoir lancer — et ne le lance qu'après avoir
 * contrôlé son empreinte.
 */
export const WINDOWS_LAST_IN_LEFT_FOLDER = {
  version: "1.111.4",
  fichier: "Pecule-windows-setup.exe",
  octets: 51_935_530,
  sha256: "6ba8f8ddb60995587aff1da36def6f68b016166c99817f9b1b3c46aaad3a3041",
} as const;

/** Ce qui désigne un NSIS à l'outil de Tauri ou à NSIS lui-même, hors du `PATH`. */
const NSIS_SETTINGS = ["NSIS_PATH", "NSISDIR", "NSISCONFDIR"];
/** Un dossier du `PATH`, tel qu'il se lit : sans les guillemets qu'on y écrit parfois. */
const pathDir = (entry: string): string => entry.trim().replace(/^"(.*)"$/, "$1");

/**
 * Ce qui, dans l'environnement d'une machine, désignerait un NSIS à l'outil de Tauri : un réglage, ou un dossier du
 * `PATH` qui en porte un (`holds` : ce dossier porte-t-il « makensis » ?). Windows ne distingue pas la casse d'un nom
 * de variable : « Path » est le `PATH`.
 */
export function machineNsis(env: Record<string, string | undefined>, holds: (dir: string) => boolean, separator = ";"): string[] {
  const found: string[] = [];
  for (const [name, value] of Object.entries(env)) {
    if (value === undefined) continue;
    const key = name.toUpperCase();
    if (NSIS_SETTINGS.includes(key)) found.push(`${name}=${value}`);
    else if (key === "PATH") found.push(...value.split(separator).map(pathDir).filter((dir) => dir !== "" && holds(dir)));
  }
  return found;
}

/** L'environnement remis à l'outil de Tauri pour fabriquer l'installateur : celui de la machine, sans rien de cela. */
export function withoutNsis(env: Record<string, string | undefined>, holds: (dir: string) => boolean, separator = ";"): Record<string, string | undefined> {
  const kept: Record<string, string | undefined> = {};
  for (const [name, value] of Object.entries(env)) {
    const key = name.toUpperCase();
    if (NSIS_SETTINGS.includes(key)) continue;
    if (key !== "PATH" || value === undefined) kept[name] = value;
    else kept[name] = value.split(separator).filter((entry) => pathDir(entry) === "" || !holds(pathDir(entry))).join(separator);
  }
  return kept;
}

/**
 * La version du NSIS qui a fabriqué un installateur, lue dans la fiche que NSIS écrit dans tout programme qu'il
 * fabrique (« Nullsoft Install System v3.13 ») ; `null` si ces octets, lus comme du texte, n'en portent pas.
 */
export const installerNsis = (text: string): string | null => /Nullsoft Install System v(\d+(?:\.\d+)+)/.exec(text)?.[1] ?? null;

/** Le port gardé dans les réglages ; `null` s'il n'y en a pas, ou s'il n'est pas un port. */
export function keptPort(settings: Record<string, string | undefined>): number | null {
  const n = Number((settings.PORT ?? "").trim());
  return Number.isInteger(n) && n >= 1024 && n <= 65535 ? n : null;
}

// ---------- Taille de l'affichage ----------

/** Tailles d'affichage proposées dans les réglages de l'appli de bureau, en pour cent. */
export const ZOOM_LEVELS = [75, 80, 90, 100, 110, 125] as const;
/** La fenêtre écrit la taille en cours sur la page (`data-pecule-zoom`, en pour cent) et le dit par cet événement. */
export const ZOOM_DATASET = "peculeZoom";
export const ZOOM_EVENT = "pecule-zoom";

/** La taille que la fenêtre a écrite sur la page ; 100 si elle n'a rien dit, ou rien de lisible. */
export function shownZoom(written: string | undefined): number {
  const value = Number(written);
  return Number.isFinite(value) && value >= 25 && value <= 400 ? Math.round(value) : 100;
}

// ---------- « Ctrl » et la molette, sous Windows ----------

/** Ce qu'un cran d'une souris tourne, en points, quand l'affichage est à 100 % ; un pavé tactile y vient par petits pas. */
export const WHEEL_NOTCH = 100;
/**
 * Ce qu'il faut de molette pour un palier : un cran, à peu de chose près. La page ramène ce qu'elle reçoit à la taille
 * que la fenêtre lui a dite, et cette taille retarde d'un instant sur un cran qui suit de près le précédent — deux
 * paliers voisins diffèrent d'un quart au plus : sans cette marge, le second de deux crans rapprochés serait perdu.
 */
export const WHEEL_STEP = 70;
/** Passé ce silence, en millisecondes, un geste de molette est fini : ce qui restait du précédent ne compte plus. */
export const WHEEL_REST_MS = 400;

/** Où en est le geste : ce que la molette a tourné depuis le dernier palier, et l'instant de son dernier mouvement. */
export type WheelZoom = { sum: number; at: number };
export const WHEEL_IDLE: WheelZoom = { sum: 0, at: 0 };

/**
 * Ce qu'un évènement de molette a tourné, en points d'un affichage à 100 %, quelle que soit l'unité que le navigateur
 * lui donne (points, lignes, pages). WebView2 compte en points de la page, qui rapetissent quand l'affichage grandit :
 * un cran y vaut 100 à 100 %, 80 à 125 %, 50 à 200 %, et 133 à 75 % (relevé le 06/12/2026 dans la fenêtre de Windows,
 * la vraie molette tournée à chaque palier) — comptés tels quels, un cran ne faisait plus un palier au-dessus de
 * 100 %. `zoom` est la taille de l'affichage que la fenêtre a dite à la page, en pour cent.
 */
export const wheelPoints = (delta: number, mode: number, zoom = 100): number => (mode === 1 ? (delta * WHEEL_NOTCH) / 3 : mode === 2 ? delta * WHEEL_NOTCH : (delta * zoom) / 100);

/**
 * « Ctrl » et la molette, dans la fenêtre de Windows : la taille de l'affichage monte ou descend d'un palier par cran,
 * comme par « Ctrl++ » et « Ctrl+- » — vers le haut, plus grand. Rend l'état d'après et le palier à demander à la
 * fenêtre (1 : plus grand, -1 : plus petit, 0 : rien encore). Un cran vaut un palier, si long soit-il ; les petits pas
 * d'un pavé tactile s'ajoutent jusqu'à en faire un ; un geste repris dans l'autre sens, ou après un silence, repart de
 * rien.
 */
export function wheelZoom(state: WheelZoom, delta: number, at: number): [WheelZoom, -1 | 0 | 1] {
  if (!Number.isFinite(delta) || delta === 0) return [state, 0];
  const fresh = at - state.at > WHEEL_REST_MS || Math.sign(state.sum) === -Math.sign(delta);
  const sum = (fresh ? 0 : state.sum) + delta;
  if (Math.abs(sum) < WHEEL_STEP) return [{ sum, at }, 0];
  return [{ sum: 0, at }, sum < 0 ? 1 : -1];
}

// ---------- Fermeture de la fenêtre, sous Windows ----------

/**
 * Sous Windows et sous Linux, fermer la fenêtre de l'appli quitte Pécule — à moins que la personne ait choisi de le
 * garder ouvert, son icône dans la zone de notification de Windows, près de l'horloge, ou parmi celles que montre un
 * bureau de Linux (`bureau/src-tauri/src/zone.rs`). La fenêtre écrit sur la page ce qu'il en est
 * (`data-pecule-fermeture`) et le dit par cet événement. Là où le choix n'existe pas — le Mac, où le Dock tient ce
 * rôle, une fenêtre d'avant ce réglage, un bureau de Linux sans hôte d'icônes — elle n'écrit rien, ou retire ce
 * qu'elle avait écrit, par le même événement : le réglage ne s'y propose pas.
 */
export const CLOSING_DATASET = "peculeFermeture";
export const CLOSING_EVENT = "pecule-fermeture";
export type ShellClosing = "quitter" | "garder";

/** Ce que la fenêtre a écrit sur la page pour la fermeture ; rien si elle n'a rien dit, ou rien de lisible. */
export function shownClosing(written: string | undefined): ShellClosing | null {
  return written === "quitter" || written === "garder" ? written : null;
}

/**
 * Sous Windows, l'allure que la fenêtre de l'appli porte — celle du système, claire ou sombre. Sa barre de titre et
 * sa barre de menus sont dans la fenêtre : claires au-dessus d'un Pécule sombre, elles jurent. La fenêtre écrit donc
 * sur la page l'allure qu'elle porte (`data-pecule-allure`) et prévient quand elle change ; la page lui dit celle
 * qu'elle veut quand ce n'est pas la même (`src/client/shellTheme.ts`). Là où la fenêtre n'écrit rien — le Mac, dont
 * la barre des menus est hors de la fenêtre, ou une fenêtre d'avant —, rien ne lui est demandé.
 */
export const WINDOW_THEME_DATASET = "peculeAllure";
export const WINDOW_THEME_EVENT = "pecule-allure";
export type WindowTheme = "auto" | "clair" | "sombre";

/** Ce que la fenêtre a écrit sur la page pour son allure ; rien si elle n'a rien dit, ou rien de lisible. */
export function shownWindowTheme(written: string | undefined): WindowTheme | null {
  return written === "auto" || written === "clair" || written === "sombre" ? written : null;
}

/**
 * L'allure que la page demande à sa fenêtre : sombre quand le style de l'appli l'impose ou que le membre l'a choisi,
 * claire quand il l'a choisie, sinon celle du système — que Pécule suit alors lui-même (`darkFor`, src/lib/styles.ts).
 */
export function wantedWindowTheme(styleDark: boolean, pref: WindowTheme): WindowTheme {
  return styleDark ? "sombre" : pref;
}
