import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { addressInfo } from "./address.ts";
import {
  barInWindow,
  chooseSocket,
  closedAclArgs,
  defaultDataDir,
  DESKTOP_FLAG,
  DESKTOP_HOST,
  DESKTOP_PORT,
  DESKTOP_SHELL_FLAG,
  bankAuthLink,
  bankReturnOrigin,
  desktopDatabaseUrls,
  desktopLayout,
  desktopServerEnv,
  desktopUrl,
  firstPort,
  foreignEntries,
  hasArgument,
  inheritedEnv,
  INSTALLER_NSIS,
  installerNsis,
  isShellAgent,
  SHELL_MENU_COMMANDS,
  SHELL_MENU_NAMED,
  SHELL_MENU_SINCE,
  SHELL_NOTE_SINCE,
  shellAtLeast,
  BADGE_REFRESH_MS,
  badgeCount,
  badgeStale,
  shellMenuCommand,
  shellMenuGestures,
  SHELL_SYSTEMS,
  shellSystem,
  shellVersion,
  keptPort,
  lacksLibrary,
  launcherLibDirs,
  APPIMAGE_GSTREAMER,
  LINUX_GLIBC,
  LINUX_GRAPHICS,
  LINUX_SYSTEM_LIBS,
  machineNsis,
  mayRestart,
  mysqlArgs,
  mysqlInitArgs,
  pathForMysql,
  parseLinuxProcess,
  parseLock,
  parseSid,
  parseWindowsProcess,
  pipeName,
  pipeOf,
  pipeOfCommand,
  pipePath,
  portCandidates,
  provisionSql,
  RESTART_LIMIT,
  RESTART_WINDOW_MS,
  shownClosing,
  shownWindowTheme,
  underName,
  wantedWindowTheme,
  withoutNsis,
  WHEEL_IDLE,
  WHEEL_NOTCH,
  WHEEL_REST_MS,
  WHEEL_STEP,
  wheelPoints,
  wheelZoom,
  shownZoom,
  SOCKET_PATH_MAX,
  VC_RUNTIME,
  VC_RUNTIME_URL,
  WINDOWS_APP_FOLDER,
  WINDOWS_LAST_IN_LEFT_FOLDER,
  WINDOWS_LEFT_FOLDER,
  ZOOM_LEVELS,
} from "./desktop.ts";
import { isLinuxBase } from "./elf-file.ts";
import { isVcRuntime } from "./pe-file.ts";
import { LINUX_FILES } from "./release-notes.ts";
import { darkFor, styleOf } from "./styles.ts";

const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const paths = { basedir: "/appli/mysql", datadir: "/donnees/base", socket: "/donnees/base.sock", log: "/donnees/journaux/mysql.log" };
const passwords = { DB_PASSWORD: "aa11", DEMO_DB_PASSWORD: "bb22", DB_ROOT_PASSWORD: "cc33" };

describe("adresse de l'appli de bureau", () => {
  it("la machine seule, en http : on y entre par mot de passe, jamais par clé d'accès", () => {
    expect(desktopUrl(DESKTOP_PORT)).toBe("http://127.0.0.1:47800");
    expect(addressInfo(desktopUrl(DESKTOP_PORT))).toEqual({ kind: "local", ip: true, passkeys: false });
  });

  it("essaie des ports sous la plage que le système distribue au hasard", () => {
    const ports = portCandidates();
    expect(ports[0]).toBe(DESKTOP_PORT);
    expect(new Set(ports).size).toBe(ports.length);
    expect(Math.max(...ports)).toBeLessThan(49152);
  });

  it("ne reprend des réglages qu'un port qui en est un", () => {
    expect(keptPort({ PORT: "47803" })).toBe(47803);
    for (const bad of ["", "80", "abc", "70000", "47800.5"]) expect(keptPort({ PORT: bad }), bad).toBeNull();
    expect(keptPort({})).toBeNull();
  });
});

describe("dossier des données", () => {
  it("là où chaque système range les données des applis", () => {
    expect(defaultDataDir({ platform: "darwin", home: "/Users/alex" })).toBe("/Users/alex/Library/Application Support/Pecule");
    expect(defaultDataDir({ platform: "linux", home: "/home/alex" })).toBe("/home/alex/.local/share/pecule");
    expect(defaultDataDir({ platform: "linux", home: "/home/alex", env: { XDG_DATA_HOME: "/data" } })).toBe("/data/pecule");
    expect(defaultDataDir({ platform: "win32", home: "C:\\Users\\alex", env: { APPDATA: "C:\\Users\\alex\\AppData\\Roaming" } })).toBe("C:\\Users\\alex\\AppData\\Roaming\\Pecule");
  });

  it("range réglages, base, sauvegardes et journaux à part", () => {
    const l = desktopLayout("/donnees");
    expect(l).toEqual({ root: "/donnees", settingsDir: "/donnees/reglages", database: "/donnees/base", databaseDraft: "/donnees/base.partiel", backups: "/donnees/sauvegardes", logs: "/donnees/journaux", lock: "/donnees/bureau.json", stop: "/donnees/bureau.arret" });
    // Sous Windows, avec son séparateur.
    expect(desktopLayout("C:\\Users\\alex\\AppData\\Roaming\\Pecule", "\\").database).toBe("C:\\Users\\alex\\AppData\\Roaming\\Pecule\\base");
  });
});

describe("socket de la base", () => {
  const c = { tmp: "/var/folders/ab/T/", uid: 501, hash: "0123456789abcdef0123" };

  it("dans le dossier des données quand le chemin tient", () => {
    expect(chooseSocket("/Users/alex/Library/Application Support/Pecule", c)).toEqual({ path: "/Users/alex/Library/Application Support/Pecule/base.sock", privateDir: null });
  });

  it("dans un dossier fermé du dossier temporaire quand il est trop long pour le système", () => {
    const long = `/Users/${"a".repeat(80)}/Library/Application Support/Pecule`;
    const choice = chooseSocket(long, c);
    expect(choice).toEqual({ path: "/var/folders/ab/T/pecule-501/0123456789ab.sock", privateDir: "/var/folders/ab/T/pecule-501" });
    expect(choice.path.length).toBeLessThanOrEqual(SOCKET_PATH_MAX);
  });

  it("compte en octets : un nom de compte accentué pèse plus que ses lettres", () => {
    const root = `/Users/${"é".repeat(30)}/Library/Application Support/Pecule`;
    expect(`${root}/base.sock`.length).toBeLessThanOrEqual(SOCKET_PATH_MAX);
    expect(chooseSocket(root, c).privateDir).not.toBeNull();
  });
});

describe("canal nommé de la base, sous Windows", () => {
  const name = pipeName("0123456789abcdef0123", "aa11bb22");
  const windows = { basedir: "C:\\appli\\mysql", datadir: "C:\\donnees\\base", socket: pipePath(name), log: "C:\\donnees\\journaux\\mysql.log" };

  it("porte un nom tiré à chaque démarrage, que personne ne peut occuper d'avance", () => {
    expect(name).toBe("pecule-0123456789ab-aa11bb22");
    expect(pipeName("0123456789abcdef0123", "cc33dd44")).not.toBe(name);
    expect(pipePath(name)).toBe("\\\\.\\pipe\\pecule-0123456789ab-aa11bb22");
  });

  it("se distingue d'un socket", () => {
    expect(pipeOf(pipePath(name))).toBe(name);
    expect(pipeOf("/donnees/base.sock")).toBeNull();
    expect(pipeOf("\\\\.\\pipe\\")).toBeNull();
  });

  it("se donne à MySQL par son nom, sans ouvrir de port pour autant", () => {
    const args = mysqlArgs(windows);
    expect(args).toContain(`--socket=${name}`);
    expect(args).toContain("--enable-named-pipe");
    // Un seul processus : sans cela, MySQL pour Windows en lance deux, et celui qu'on a lancé n'est pas la base.
    expect(args).toContain("--no-monitor");
    expect(args).toContain("--skip-networking");
    expect(args.some((a) => /^--(port|bind-address|shared-memory)/.test(a))).toBe(false);
    // Hors de Windows, rien ne change : un socket, et aucun canal demandé.
    expect(mysqlArgs(paths)).not.toContain("--enable-named-pipe");
    expect(mysqlArgs(windows).filter((a) => !/^--(socket|enable-named-pipe|no-monitor|basedir|datadir|lc-messages-dir|log-error|pid-file)/.test(a))).toEqual(mysqlArgs(paths).filter((a) => !/^--(socket|basedir|datadir|lc-messages-dir|log-error|pid-file)/.test(a)));
  });

  it("entre dans l'adresse des deux bases comme un socket", () => {
    const urls = desktopDatabaseUrls(pipePath(name), { DB_PASSWORD: "aa11", DEMO_DB_PASSWORD: "bb22" });
    expect(new URL(urls.DATABASE_URL).searchParams.get("socketPath")).toBe(pipePath(name));
    expect(new URL(urls.DEMO_DATABASE_URL).searchParams.get("socketPath")).toBe(pipePath(name));
  });

  it("se relit sur la ligne de commande d'une base restée seule, pour lui demander de s'arrêter", () => {
    expect(pipeOfCommand(`C:\\appli\\mysql\\bin\\mysqld.exe --no-defaults --basedir=C:\\appli\\mysql --socket=${name} --enable-named-pipe --skip-networking`)).toBe(pipePath(name));
    expect(pipeOfCommand(`"C:\\appli de bureau\\mysql\\bin\\mysqld.exe" --no-defaults "--datadir=C:\\Users\\Alex Martin\\base" --socket=${name}`)).toBe(pipePath(name));
    expect(pipeOfCommand("mysqld --no-defaults --datadir=C:\\d\\base")).toBeNull();
    // Un chemin qui porte « --socket= » en son milieu n'est pas l'argument.
    expect(pipeOfCommand("mysqld --datadir=C:\\d\\x--socket=y")).toBeNull();
  });
});

describe("MySQL embarqué", () => {
  const args = mysqlArgs(paths);

  it("ne lit aucun réglage du système : --no-defaults vient en tête", () => {
    expect(args[0]).toBe("--no-defaults");
    expect(mysqlInitArgs(paths)[0]).toBe("--no-defaults");
  });

  it("n'ouvre aucun port", () => {
    expect(args).toContain("--skip-networking");
    expect(args).toContain("--mysqlx=OFF");
    expect(args).toContain("--socket=/donnees/base.sock");
    expect(args.some((a) => /^--(port|bind-address)/.test(a))).toBe(false);
  });

  it("ne lit ni n'écrit de fichier à la demande d'une requête", () => {
    expect(args).toContain("--secure-file-priv=NULL");
    expect(args).toContain("--local-infile=OFF");
  });

  it("porte le jeu de caractères et la collation de Pécule, et des réglages de foyer", () => {
    for (const a of ["--character-set-server=utf8mb4", "--collation-server=utf8mb4_unicode_ci", "--performance-schema=OFF", "--disable-log-bin", "--innodb-buffer-pool-size=64M"]) expect(args).toContain(a);
  });

  it("crée la base sans jamais écouter : seul le dossier de données change entre création et démarrage", () => {
    const init = mysqlInitArgs({ ...paths, datadir: "/donnees/base.partiel" });
    expect(init).toContain("--initialize-insecure");
    expect(init).toContain("--datadir=/donnees/base.partiel");
    expect(init.some((a) => a.startsWith("--socket") || a.startsWith("--port"))).toBe(false);
  });

  it("sous Windows, va par son nom court dans un dossier que la page de codes du système ne lit pas", () => {
    // Un Windows d'Europe de l'Ouest lit « é », pas « Ł » : le dossier du compte « Łukasz » se donne par son nom court.
    const reads = (text: string) => !/[^\x20-\x7eé]/.test(text);
    const short = (place: string) => (place.startsWith("C:\\Users\\Łukasz") ? place.replace("Łukasz", "UKASZ~1") : null);
    const data = "C:\\Users\\Łukasz\\AppData\\Local\\Pecule";
    expect(pathForMysql("C:\\Users\\Léo\\AppData\\Local\\Pecule", reads, short)).toBe("C:\\Users\\Léo\\AppData\\Local\\Pecule");
    expect(pathForMysql(data, reads, short)).toBe("C:\\Users\\UKASZ~1\\AppData\\Local\\Pecule");
    // Un volume qui ne garde pas de noms courts, ou dont le nom court ne se lit pas mieux : MySQL n'y va pas.
    expect(pathForMysql(data, reads, () => null)).toBeNull();
    expect(pathForMysql(data, reads, (place) => place)).toBeNull();
    expect(pathForMysql("D:\\Ωμέγα\\Pecule", reads, (place) => place.replace("Ωμέγα", "Ωμ~1"))).toBeNull();
    // Ce qui est sous le dossier des données le suit, par le même nom ; rien d'autre ne change — pas même un dossier voisin.
    const as = "C:\\Users\\UKASZ~1\\AppData\\Local\\Pecule";
    expect(underName(`${data}\\base`, data, as, "\\")).toBe(`${as}\\base`);
    expect(underName(`${data}\\journaux\\mysql.log`, data, as, "\\")).toBe(`${as}\\journaux\\mysql.log`);
    expect(underName(data, data, as, "\\")).toBe(as);
    expect(underName(`${data}-autre\\base`, data, as, "\\")).toBe(`${data}-autre\\base`);
    expect(underName("/donnees/base", "/donnees", "/donnees", "/")).toBe("/donnees/base");
    // Le superviseur donne à MySQL le dossier de sa base et son journal par ce nom, à la création comme au démarrage,
    // et reconnaît par lui la base restée d'un lancement tué.
    const supervisor = read("scripts/bureau.mjs");
    expect(supervisor).toContain("mysqlInitArgs({ basedir: mysql.basedir, datadir: forMysql(layout.databaseDraft), log: forMysql(log) })");
    expect(supervisor).toContain("mysqlArgs({ basedir: mysql.basedir, datadir: forMysql(layout.database), socket, log: forMysql(log) })");
    expect(supervisor).toContain("[layout.database, forMysql(layout.database)].some((named) => hasArgument(command, `--datadir=${named}`))");
  });
});

describe("comptes de la base", () => {
  const sql = provisionSql(passwords);

  it("donne son mot de passe à l'administrateur de la base avant tout", () => {
    expect(sql[0]).toBe("ALTER USER 'root'@'localhost' IDENTIFIED BY 'cc33'");
  });

  it("sépare la démo de la vraie base : un compte chacune, sans droit sur l'autre", () => {
    expect(sql).toContain("GRANT ALL PRIVILEGES ON pecule.* TO 'pecule'@'localhost'");
    expect(sql).toContain("GRANT ALL PRIVILEGES ON pecule_demo.* TO 'pecule_demo'@'localhost'");
    expect(sql.filter((s) => s.startsWith("GRANT"))).toHaveLength(2);
    expect(sql.join("\n")).not.toMatch(/\*\.\*|'%'/);
  });

  it("se rejoue sans dégât, et remet toujours le mot de passe des réglages", () => {
    for (const s of sql.filter((x) => x.startsWith("CREATE"))) expect(s).toMatch(/^CREATE (DATABASE|USER) IF NOT EXISTS /);
    expect(sql).toContain("ALTER USER 'pecule'@'localhost' IDENTIFIED BY 'aa11'");
    expect(sql).toContain("ALTER USER 'pecule_demo'@'localhost' IDENTIFIED BY 'bb22'");
  });

  it("écrit un mot de passe comme une chaîne SQL, quoi qu'il contienne", () => {
    expect(provisionSql({ ...passwords, DB_PASSWORD: "a'b\\c" })).toContain("ALTER USER 'pecule'@'localhost' IDENTIFIED BY 'a''b\\\\c'");
  });

  it("joint les deux bases par le socket, le mot de passe encodé dans l'adresse", () => {
    const urls = desktopDatabaseUrls("/donnees/Application Support/base.sock", { DB_PASSWORD: "a/b@c", DEMO_DB_PASSWORD: "bb22" });
    const real = new URL(urls.DATABASE_URL);
    expect(real.pathname).toBe("/pecule");
    expect(decodeURIComponent(real.password)).toBe("a/b@c");
    expect(real.searchParams.get("socketPath")).toBe("/donnees/Application Support/base.sock");
    const demo = new URL(urls.DEMO_DATABASE_URL);
    expect([demo.username, demo.pathname]).toEqual(["pecule_demo", "/pecule_demo"]);
  });
});

describe("environnement du serveur", () => {
  const settings = { API_TOKEN: "a".repeat(48), SETUP_CODE: "b".repeat(24), SYNC_TOKEN: "c".repeat(48), SECRET_KEY: "d".repeat(64), ...passwords, PORT: "47800" };
  const env = desktopServerEnv({ port: 47800, socket: "/donnees/base.sock", settings, backups: "/donnees/sauvegardes", parent: { PATH: "/usr/bin", HOME: "/Users/alex", DATABASE_URL: "mysql://ailleurs", AI_FOUNDRY_API_KEY: "une-cle-d-un-autre-projet", FINTA_API_KEY: "finta_x", NODE_OPTIONS: "--inspect" } });

  it("n'écoute que sur la machine, à l'adresse de l'appli de bureau", () => {
    expect(env.LISTEN_HOST).toBe(DESKTOP_HOST);
    expect(env.APP_URL).toBe("http://127.0.0.1:47800");
    expect(env.PORT).toBe("47800");
    expect(env.TRUST_PROXY).toBe("0");
    expect(env.NODE_ENV).toBe("production");
    expect(env[DESKTOP_FLAG]).toBe("1");
  });

  it("ne laisse rien entrer du terminal ni d'un fichier .env", () => {
    expect(env.DATABASE_URL).toContain("socketPath=");
    expect(env.AI_FOUNDRY_API_KEY).toBeUndefined();
    expect(env.FINTA_API_KEY).toBeUndefined();
    expect(env.NODE_OPTIONS).toBeUndefined();
    expect(env.DOTENV_CONFIG_PATH).toBe("/dev/null");
    expect(env.PATH).toBe("/usr/bin");
  });

  it("donne au serveur ses secrets, pas le mot de passe de l'administrateur de la base", () => {
    for (const name of ["API_TOKEN", "SETUP_CODE", "SYNC_TOKEN", "SECRET_KEY"] as const) expect(env[name]).toBe(settings[name]);
    expect(env.DB_ROOT_PASSWORD).toBeUndefined();
    expect(Object.values(env).join(" ")).not.toContain("cc33");
    expect(env.BACKUP_DIR).toBe("/donnees/sauvegardes");
  });

  it("ne règle que ce que le serveur lit, ou ce qui le fait reconnaître", () => {
    const source = read("src/server/env.ts");
    const known = [...source.slice(source.indexOf("const schema = z.object({"), source.indexOf("const parsed = schema.safeParse")).matchAll(/^ {2}([A-Z][A-Z0-9_]*):/gm)].map((m) => m[1]);
    const system = ["PATH", "HOME", DESKTOP_FLAG, DESKTOP_SHELL_FLAG, "DOTENV_CONFIG_PATH"];
    for (const name of Object.keys(env)) expect([...known, ...system], name).toContain(name);
  });
});

describe("retour de la banque", () => {
  const app = "http://127.0.0.1:47800";

  it("revient à l'adresse de l'appli partout, sauf dans la fenêtre de l'appli de bureau", () => {
    expect(bankReturnOrigin({}, "https://pecule.exemple.fr")).toBe("https://pecule.exemple.fr");
    expect(bankReturnOrigin({}, "http://localhost:3000")).toBe("http://localhost:3000");
    // Superviseur lancé à la main, Pécule ouvert dans un navigateur : personne n'intercepterait le retour.
    expect(bankReturnOrigin({ [DESKTOP_FLAG]: "1" }, app)).toBe(app);
    // Le drapeau de la coque seul ne vaut rien : un serveur ordinaire ne se laisse pas dérouter par une variable.
    expect(bankReturnOrigin({ [DESKTOP_SHELL_FLAG]: "1" }, "https://pecule.exemple.fr")).toBe("https://pecule.exemple.fr");
    expect(bankReturnOrigin({ [DESKTOP_FLAG]: "1", [DESKTOP_SHELL_FLAG]: "1" }, app)).toBe("https://localhost:47800");
  });

  it("l'accord part dans une fenêtre à part de l'appli de bureau, sans rien changer ailleurs", () => {
    const eb = "https://tilisy.enablebanking.com/auth?x=1&y=é";
    expect(bankAuthLink({}, eb)).toBe(eb);
    expect(bankAuthLink({ [DESKTOP_FLAG]: "1" }, eb)).toBe(eb);
    const wrapped = new URL(bankAuthLink({ [DESKTOP_FLAG]: "1", [DESKTOP_SHELL_FLAG]: "1" }, eb));
    expect(wrapped.protocol).toBe("pecule-banque:");
    expect(wrapped.searchParams.get("vers")).toBe(eb);
  });

  it("le superviseur ne pose le drapeau de la coque que lancé par elle", () => {
    const base = { port: 47800, socket: "/donnees/base.sock", settings: {}, backups: "/donnees/sauvegardes", parent: {} };
    expect(desktopServerEnv(base)[DESKTOP_SHELL_FLAG]).toBeUndefined();
    expect(desktopServerEnv({ ...base, shell: true })[DESKTOP_SHELL_FLAG]).toBe("1");
  });
});

describe("serveur tombé seul", () => {
  it("est relancé, sauf s'il vient de tomber plusieurs fois de suite", () => {
    const now = 1_000_000_000;
    expect(mayRestart([], now)).toBe(true);
    expect(mayRestart(Array.from({ length: RESTART_LIMIT - 1 }, (_, i) => now - i * 1000), now)).toBe(true);
    expect(mayRestart(Array.from({ length: RESTART_LIMIT }, (_, i) => now - i * 1000), now)).toBe(false);
    // D'anciennes chutes ne comptent plus.
    expect(mayRestart(Array.from({ length: RESTART_LIMIT }, () => now - RESTART_WINDOW_MS - 1), now)).toBe(true);
  });
});

describe("verrou de l'instance", () => {
  it("se relit, et rend null pour un fichier vide, abîmé ou d'une autre forme", () => {
    expect(parseLock('{"pid":12,"started":"Thu Nov 26 01:00:00 2026","port":47800,"url":"http://127.0.0.1:47800","since":"2026-11-26T00:00:00.000Z","version":"1.49.0"}')).toEqual({ pid: 12, started: "Thu Nov 26 01:00:00 2026", port: 47800, url: "http://127.0.0.1:47800", since: "2026-11-26T00:00:00.000Z", version: "1.49.0" });
    for (const bad of ["", "{", "null", "[]", '{"pid":"12","port":1,"url":""}', '{"pid":12}']) expect(parseLock(bad), bad).toBeNull();
  });
});

describe("processus du superviseur", () => {
  it("reconnaît un argument entier, pas le début d'un autre", () => {
    const command = "/appli/node /appli/dist/server.mjs --bureau=/donnees/Application Support/Pecule";
    expect(hasArgument(command, "--bureau=/donnees/Application Support/Pecule")).toBe(true);
    expect(hasArgument(`${command}-voisin`, "--bureau=/donnees/Application Support/Pecule")).toBe(false);
    expect(hasArgument("mysqld --datadir=/d/base --socket=/d/base.sock", "--datadir=/d/base")).toBe(true);
    expect(hasArgument("mysqld --datadir=/d/base.partiel --x", "--datadir=/d/base")).toBe(false);
  });

  it("le reconnaît aussi entre les guillemets que Windows met à un argument qui porte une espace", () => {
    const command = '"C:\\appli\\node.exe" C:\\appli\\dist\\server.mjs "--bureau=C:\\Users\\Alex Martin\\AppData\\Roaming\\Pecule"';
    expect(hasArgument(command, "--bureau=C:\\Users\\Alex Martin\\AppData\\Roaming\\Pecule")).toBe(true);
    expect(hasArgument(command.replace('Pecule"', 'Pecule-voisin"'), "--bureau=C:\\Users\\Alex Martin\\AppData\\Roaming\\Pecule")).toBe(false);
    expect(hasArgument('mysqld.exe "--datadir=C:\\Users\\Alex Martin\\base.partiel" --x', "--datadir=C:\\Users\\Alex Martin\\base")).toBe(false);
  });

  it("lit ce que Windows dit d'un processus : son heure de lancement, puis sa ligne de commande", () => {
    expect(parseWindowsProcess("2026-12-04T21:19:28.1871020Z\r\nC:\\appli\\node.exe C:\\appli\\scripts\\bureau.mjs --attache\r\n")).toEqual({ started: "2026-12-04T21:19:28.1871020Z", command: "C:\\appli\\node.exe C:\\appli\\scripts\\bureau.mjs --attache" });
    // Un processus disparu, ou celui d'un autre compte : rien, donc ni le nôtre ni un reste à arrêter.
    expect(parseWindowsProcess("")).toEqual({ started: "", command: "" });
    expect(parseWindowsProcess("2026-12-04T21:19:28.1871020Z\r\n")).toEqual({ started: "2026-12-04T21:19:28.1871020Z", command: "" });
  });

  it("lit ce que Linux dit d'un processus dans /proc : sa ligne de commande, et l'instant de son lancement", () => {
    const boot = "0b9c1f2e-6a4d-4c57-9e1a-3f5d7b8c2a10\n";
    const stat = "48213 (node) S 48100 48213 48100 0 -1 4194304 5120 0 0 0 82 14 0 0 20 0 11 0 7340123 1289400320 21504 18446744073709551615 1 1 0 0 0 0 0 4096 134234626 0 0 0 17 3 0 0 0 0 0";
    expect(parseLinuxProcess("/appli/node/bin/node\0/appli/scripts/bureau.mjs\0--attache\0", stat, boot)).toEqual({ started: "0b9c1f2e-6a4d-4c57-9e1a-3f5d7b8c2a10:7340123", command: "/appli/node/bin/node /appli/scripts/bureau.mjs --attache" });
    // Le nom du programme porte ce qu'il veut, espaces et parenthèses compris : les champs se comptent après la dernière.
    expect(parseLinuxProcess("", stat.replace("(node)", "(Web Content) 1 (2)"), boot).started).toBe("0b9c1f2e-6a4d-4c57-9e1a-3f5d7b8c2a10:7340123");
    // Le même instant d'un autre démarrage de la machine n'est pas le même processus.
    expect(parseLinuxProcess("", stat, "autre\n").started).not.toBe(parseLinuxProcess("", stat, boot).started);
    // Un processus disparu, un fichier coupé : rien, donc ni le nôtre ni un reste à arrêter.
    expect(parseLinuxProcess("", "", boot)).toEqual({ started: "", command: "" });
    expect(parseLinuxProcess("", "48213 (node) S 48100", boot).started).toBe("");
    expect(parseLinuxProcess("", "48213 node S 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 7340123", boot).started).toBe("");
    // Le superviseur lit /proc sous Linux, et « ps » ailleurs.
    expect(read("scripts/bureau.mjs")).toMatch(/LINUX \? seen\(linuxProcess\(pid\), field\)/);
  });

  it("ferme le dossier des données de Windows aux autres comptes de l'ordinateur", () => {
    expect(parseSid('"poste\\alex","S-1-5-21-1111111111-2222222222-3333333333-1001"\r\n')).toBe("S-1-5-21-1111111111-2222222222-3333333333-1001");
    expect(parseSid("")).toBeNull();
    expect(parseSid("whoami : commande introuvable")).toBeNull();
    const args = closedAclArgs("C:\\Users\\alex\\AppData\\Roaming\\Pecule", "S-1-5-21-1-2-3-1001");
    expect(args[0]).toBe("C:\\Users\\alex\\AppData\\Roaming\\Pecule");
    // Plus rien d'hérité, et trois entrées seulement : le compte, le système, les administrateurs.
    expect(args).toContain("/inheritance:r");
    expect(args.filter((a) => a.startsWith("*"))).toEqual(["*S-1-5-21-1-2-3-1001:(OI)(CI)F", "*S-1-5-18:(OI)(CI)F", "*S-1-5-32-544:(OI)(CI)F"]);
    expect(args.some((a) => /S-1-1-0|S-1-5-11|S-1-5-32-545/.test(a))).toBe(false);
  });

  it("donne à chaque compte de l'ordinateur son premier port", () => {
    expect(firstPort(501)).not.toBe(firstPort(502));
    expect(firstPort(undefined)).toBe(DESKTOP_PORT);
    for (const uid of [0, 501, 502, 1000, 65534, 4_000_000_000]) expect(Math.max(...portCandidates(firstPort(uid)))).toBeLessThan(49152);
  });

  it("ne passe à la base et au serveur que ce qu'il faut pour tourner", () => {
    expect(inheritedEnv({ PATH: "/usr/bin", HOME: "/Users/alex", MYSQL_PWD: "x", NODE_OPTIONS: "--inspect", LD_PRELOAD: "x", DYLD_INSERT_LIBRARIES: "x" })).toEqual({ PATH: "/usr/bin", HOME: "/Users/alex" });
    // Sous Windows : le système, le dossier du compte et le dossier temporaire — pas davantage.
    const windows = { SystemRoot: "C:\\Windows", USERPROFILE: "C:\\Users\\alex", APPDATA: "C:\\Users\\alex\\AppData\\Roaming", LOCALAPPDATA: "C:\\Users\\alex\\AppData\\Local", TEMP: "C:\\Temp", TMP: "C:\\Temp" };
    expect(inheritedEnv({ ...windows, MYSQL_PWD: "x", NODE_OPTIONS: "--inspect", MYSQL_HOME: "C:\\x", PSModulePath: "C:\\x" })).toEqual(windows);
  });
});

describe("superviseur", () => {
  const script = read("scripts/bureau.mjs");

  it("est livré avec l'archive, avec les règles qu'il lit", () => {
    const paquet = read("scripts/paquet.mjs");
    expect(paquet).toMatch(/const SCRIPTS = \[[^\]]*"bureau\.mjs"/);
    // Celles qu'il importe, et celles qu'elles importent à leur tour.
    const needed = [...script.matchAll(/from "\.\.\/src\/lib\/([\w-]+\.ts)"/g)].map((m) => m[1]!);
    for (const file of needed) for (const m of read(`src/lib/${file}`).matchAll(/^import .*from "\.\/([\w-]+\.ts)"/gm)) if (!needed.includes(m[1]!)) needed.push(m[1]!);
    expect(needed).toContain("i18n.ts");
    for (const file of needed) expect(paquet, `${file} : à copier dans l'archive`).toContain(`"${file}"`);
  });

  it("n'importe que des règles que Node lit telles quelles (syntaxe effaçable)", () => {
    for (const file of ["src/lib/desktop.ts", "src/lib/desktop-stops.ts", "src/lib/i18n.ts", "src/lib/settings-file.ts"]) expect(read(file), file).not.toMatch(/^\s*(export\s+)?(enum|namespace)\s/m);
    // Celles que la fabrication et les essais de l'appli pour Linux lisent de même, sans rien compiler.
    for (const file of ["src/lib/elf-file.ts", "src/lib/deb-file.ts", "src/lib/proc-net.ts"]) expect(read(file), file).not.toMatch(/^\s*(export\s+)?(enum|namespace)\s/m);
  });
});

describe("fabrication de l'appli", () => {
  type Joined = { nom: string; version: string; licence: string; url: string; sha256: string; sources: string; fichier: string; notice: string; sous: string };
  type Piece = { version: string; url: string; sha256: string; racine: string; programme: string; fichiers: string[]; bibliotheques?: string; jointes?: Joined[] };
  const platforms = JSON.parse(read("bureau/pieces.json")) as Record<string, Record<string, Piece>>;
  const conf = JSON.parse(read("bureau/src-tauri/tauri.conf.json")) as { productName: string; identifier: string; app: { withGlobalTauri?: boolean; security: { csp: string; capabilities?: unknown[] } }; bundle: { resources: Record<string, string>; macOS: { signingIdentity: string } }; plugins: { updater: { pubkey: string; endpoints: string[]; dangerousInsecureTransportProtocol?: boolean; requireSignedVersion?: boolean } } };

  it("n'embarque que des pièces prises chez leur éditeur, en https, épinglées par leur empreinte", () => {
    // Une liste par système où l'appli tourne, nommée comme Node nomme la machine qui fabrique.
    expect(Object.keys(platforms).sort()).toEqual(["darwin-arm64", "linux-x64", "win32-x64"]);
    // Le processeur, tel que l'éditeur l'écrit dans le nom de son fichier : MySQL dit « x86_64 » sous Linux.
    const cpu: Record<string, string[]> = { x64: ["x64", "x86_64"], arm64: ["arm64"] };
    const need = Number(/(\d+)/.exec((JSON.parse(read("package.json")) as { engines: { node: string } }).engines.node)?.[1]);
    for (const [platform, pieces] of Object.entries(platforms)) {
      expect(Object.keys(pieces).sort(), platform).toEqual(["mysql", "node"]);
      expect(new URL(pieces.node!.url).origin, platform).toBe("https://nodejs.org");
      expect(new URL(pieces.mysql!.url).origin, platform).toBe("https://cdn.mysql.com");
      for (const [name, p] of Object.entries(pieces)) {
        expect(p.sha256, `${platform} ${name}`).toMatch(/^[0-9a-f]{64}$/);
        expect(p.url, `${platform} ${name}`).toContain(p.version);
        expect(cpu[platform.split("-")[1]!]!.some((word) => path.posix.basename(new URL(p.url).pathname).includes(word)), `${platform} ${name}`).toBe(true);
        expect(path.posix.basename(new URL(p.url).pathname).startsWith(p.racine), `${platform} ${name}`).toBe(true);
        for (const f of p.fichiers) expect(f.startsWith("/") || f.includes("..") || f.includes("\\"), `${platform} ${name} ${f}`).toBe(false);
        // Le programme que la fabrication lance pour le contrôler est de ceux qu'elle garde.
        expect(p.fichiers, `${platform} ${name}`).toContain(p.programme);
      }
      // Le Node de l'appli suffit à Pécule, et MySQL reste une version que Pécule annonce (8 ou plus récent).
      expect(Number(pieces.node!.version.split(".")[0]), platform).toBeGreaterThanOrEqual(need);
      expect(Number(pieces.mysql!.version.split(".")[0]), platform).toBeGreaterThanOrEqual(8);
      expect(pieces.mysql!.programme, platform).toMatch(/^bin\/mysqld(\.exe)?$/);
      expect(pieces.mysql!.fichiers, platform).toContain("LICENSE");
      expect(pieces.node!.fichiers, platform).toContain("LICENSE");
    }
  });

  it("embarque les mêmes versions sur tous les systèmes", () => {
    for (const [platform, pieces] of Object.entries(platforms)) for (const name of ["node", "mysql"]) expect(pieces[name]!.version, `${platform} ${name}`).toBe(platforms["darwin-arm64"]![name]!.version);
  });

  it("sous Linux, porte les bibliothèques que MySQL attend du système, prises chez Debian et épinglées de même", () => {
    // Hors de Linux, un programme ne cherche ses bibliothèques qu'à côté de lui : rien à trier, rien à joindre.
    for (const [platform, pieces] of Object.entries(platforms)) {
      for (const [name, p] of Object.entries(pieces)) {
        const linux = platform.startsWith("linux-") && name === "mysql";
        expect(p.bibliotheques !== undefined, `${platform} ${name}`).toBe(linux);
        expect((p.jointes ?? []).length > 0, `${platform} ${name}`).toBe(linux);
      }
    }
    const simple = (name: string) => /^[\w.+-]+$/.test(name) && !name.startsWith(".");
    const inside = (file: string) => !file.startsWith("/") && !file.includes("..") && !file.includes("\\") && !file.startsWith("./");
    for (const [platform, pieces] of Object.entries(platforms).filter(([platform]) => platform.startsWith("linux-"))) {
      const mysql = pieces.mysql!;
      // Le dossier où `mysqld` cherche ses bibliothèques — son RUNPATH, « $ORIGIN/../lib/private », que la
      // fabrication relit dans le programme (`looseNeeds`) : seules celles qu'il charge y restent.
      expect(mysql.bibliotheques, platform).toBe("lib/private");
      expect(mysql.fichiers.some((f) => f === mysql.bibliotheques), platform).toBe(false);
      const joined = mysql.jointes!;
      expect(joined.map((j) => j.sous).sort(), platform).toEqual(["libaio.so.1", "libnuma.so.1"]);
      expect(new Set(joined.map((j) => j.nom)).size, platform).toBe(joined.length);
      // Le paquet de Debian fait pour ce processeur, tel que Debian le nomme.
      const arch = { x64: "amd64", arm64: "arm64" }[platform.split("-")[1]!];
      for (const j of joined) {
        const where = `${platform} ${j.nom}`;
        // Chez Debian : ses miroirs, ou ses archives le jour où la version en sort — le même fichier, la même empreinte.
        expect(["https://deb.debian.org", "https://archive.debian.org", "https://snapshot.debian.org"], where).toContain(new URL(j.url).origin);
        expect(path.posix.basename(new URL(j.url).pathname), where).toMatch(new RegExp(`^lib[a-z0-9]+_${j.version.replaceAll(".", "\\.")}-[\\w.+~]+_${arch}\\.deb$`));
        expect(j.sha256, where).toMatch(/^[0-9a-f]{64}$/);
        expect(simple(j.nom) && simple(j.sous), where).toBe(true);
        expect(inside(j.fichier) && inside(j.notice), where).toBe(true);
        // Le fichier pris est la bibliothèque elle-même, sous sa version entière, pas le lien qui la désigne.
        expect(path.posix.basename(j.fichier).startsWith(`${j.sous}.`), where).toBe(true);
        expect(j.notice, where).toMatch(/^usr\/share\/doc\/[\w.+-]+\/copyright$/);
        // Une bibliothèque qu'on redistribue le peut : la licence le dit, et ses sources sont indiquées.
        expect(j.licence, where).toMatch(/^LGPL version 2\.1/);
        expect(j.sources, where).toMatch(/https:\/\/snapshot\.debian\.org\//);
      }
    }
    // La fabrication lit ce que chaque programme embarqué exige, et s'arrête au-dessus du plancher des pièces.
    expect(LINUX_GLIBC).toMatch(/^2\.\d+$/);
    for (const used of ["LINUX_GLIBC", "looseNeeds(", "elfLoaded(", "debData("]) expect(read("bureau/fabriquer.mjs"), used).toContain(used);
  });

  it("sous Linux, l'AppImage est faite par des outils épinglés, pris en https", () => {
    type Tool = { nom: string; version: string; url: string; sha256: string; octets: number; sous?: string; licence?: string; sources?: string };
    const tools = JSON.parse(read("bureau/outils.json")) as Record<string, Record<string, Tool>>;
    // Une liste par système où l'appli se fabrique en AppImage, nommée comme Node nomme la machine qui fabrique.
    expect(Object.keys(tools)).toEqual(["linux-x64"]);
    const linux = tools["linux-x64"]!;
    expect(Object.keys(linux).sort()).toEqual(["apprun", "lanceur", "linuxdeploy"]);
    for (const [name, tool] of Object.entries(linux)) {
      expect(new URL(tool.url).origin, name).toBe("https://github.com");
      expect(tool.url, name).toContain(tool.version);
      expect(path.posix.basename(new URL(tool.url).pathname), name).toContain("x86_64");
      expect(tool.sha256, name).toMatch(/^[0-9a-f]{64}$/);
      expect(Number.isInteger(tool.octets) && tool.octets > 0, name).toBe(true);
    }
    // Ce que l'AppImage porte d'eux — son lanceur, et celui qui règle l'environnement de l'appli — dit sa licence
    // et ses sources ; l'outil qui la remplit n'y entre pas.
    for (const name of ["lanceur", "apprun"]) {
      expect(linux[name]!.licence, name).toMatch(/MIT/);
      expect(linux[name]!.sources, name).toMatch(/^https:\/\/github\.com\/AppImage\//);
    }
    expect(linux.linuxdeploy!.licence).toBeUndefined();
    // Les deux que l'outil de Tauri cherche dans son cache y sont posés sous le nom qu'il leur donne : il ne
    // télécharge que ce qu'il n'y trouve pas. Le lanceur, lui, est collé par la fabrication en tête du fichier.
    expect(linux.apprun!.sous).toBe("AppRun-x86_64");
    expect(linux.linuxdeploy!.sous).toBe(`linuxdeploy-${linux.linuxdeploy!.version}-x86_64/linuxdeploy-${linux.linuxdeploy!.version}-x86_64.AppImage`);
    expect(linux.lanceur!.sous).toBeUndefined();
    const build = read("bureau/fabriquer.mjs");
    for (const used of ['"outils.json"', "XDG_CACHE_HOME", "linuxdeploy-plugin-appimage", "mksquashfs", "unsquashfs"]) expect(build, used).toContain(used);
    // Rien de ce qui fabrique ne tourne avec la clé des mises à jour : l'AppImage se signe à part, comme les autres.
    const linuxBuild = /\nasync function buildLinux\(\) \{\n[\s\S]*?\n\}\n/.exec(build)?.[0] ?? "";
    expect(linuxBuild).toContain("const config = [\"--config\", JSON.stringify({ bundle: { createUpdaterArtifacts: false } })];");
    expect(linuxBuild).toContain('runTauri(["build", "--bundles", "appimage", ...config, "--", "--locked"]');
  });

  it("sous Linux, la fabrication relit ce que l'AppImage attend du système, et n'y garde de GStreamer que le son", () => {
    const plain = (list: readonly string[]) => [...list].sort();
    // Ce que l'appli attend du système : des bibliothèques nommées comme un programme les demande, sans doublon,
    // rangées — et rien du socle de Linux, que la fabrication met à part d'elle-même.
    expect(plain(LINUX_SYSTEM_LIBS)).toEqual([...LINUX_SYSTEM_LIBS]);
    expect(new Set(LINUX_SYSTEM_LIBS).size).toBe(LINUX_SYSTEM_LIBS.length);
    for (const lib of LINUX_SYSTEM_LIBS) {
      expect(lib).toMatch(/^lib[\w+-]+\.so\.\d+$/);
      expect(isLinuxBase(lib), lib).toBe(false);
    }
    // Ce que la coque contrôle avant d'ouvrir sa fenêtre est ce que la fabrication refuse de trouver dans l'AppImage.
    const shell = read("bureau/src-tauri/src/appimage.rs");
    const checked = /pub const GRAPHIQUES: \[&str; \d+\] = \[([^\]]*)\];/.exec(shell)?.[1] ?? "";
    expect([...checked.matchAll(/"([^"]+)"/g)].map((m) => m[1])).toEqual([...LINUX_GRAPHICS]);
    expect(read("bureau/src-tauri/src/main.rs")).toContain("appimage::manquantes(&appimage::GRAPHIQUES, appimage::s_ouvre)");
    // Les greffons de GStreamer gardés : des fichiers de greffon, sans doublon — rien de la vidéo.
    expect(new Set(APPIMAGE_GSTREAMER).size).toBe(APPIMAGE_GSTREAMER.length);
    for (const plugin of APPIMAGE_GSTREAMER) expect(plugin).toMatch(/^libgst[a-z0-9]+\.so$/);
    expect(APPIMAGE_GSTREAMER.filter((plugin) => /video|gl\.so|x(v)?image|theora|vp[89x]|matroska|isomp4|v4l|camera/.test(plugin))).toEqual([]);
    for (const needed of ["libgstcoreelements.so", "libgstplayback.so", "libgstautodetect.so", "libgstpulseaudio.so", "libgstalsa.so", "libgstwavparse.so"]) expect(APPIMAGE_GSTREAMER, needed).toContain(needed);
    // Les dossiers où le lanceur fait chercher les bibliothèques se lisent dans le lanceur, tel qu'il les écrit.
    const launcher = "\0PATH=%s/usr/bin/:%s/usr/sbin/:%s\0LD_LIBRARY_PATH=%s/usr/lib/:%s/usr/lib/x86_64-linux-gnu/:%s/lib64/:%s\0PYTHONPATH=%s/usr/share/pyshared/:%s\0";
    expect(launcherLibDirs(launcher)).toEqual(["usr/lib", "usr/lib/x86_64-linux-gnu", "lib64"]);
    expect(launcherLibDirs("\0PATH=%s/usr/bin/:%s\0")).toBeNull();
    // Un lanceur qui ne rendrait pas à l'appli ce qu'il a reçu, ou qui l'écrirait autrement : rien n'est supposé.
    expect(launcherLibDirs("LD_LIBRARY_PATH=%s/usr/lib/")).toBeNull();
    expect(launcherLibDirs("LD_LIBRARY_PATH=/opt/lib:%s")).toBeNull();
    // La fabrication s'en sert.
    const build = read("bureau/fabriquer.mjs");
    for (const used of ["LINUX_SYSTEM_LIBS", "LINUX_GRAPHICS", "APPIMAGE_GSTREAMER", "launcherLibDirs(", "systemNeeds(", "GSTREAMER_PLUGINS_DIR"]) expect(build, used).toContain(used);
  });

  it("sous Linux, le flux fabrique l'AppImage sur le plancher de l'appli et l'essaie sur des machines qui n'ont rien pour elle", () => {
    const flow = read(".github/workflows/bureau-linux.yml");
    const task = (id: string) => new RegExp(`\\n  ${id}:\\n[\\s\\S]*?(?=\\n  \\w+:\\n|$)`).exec(flow)?.[0] ?? "";
    // La fabrication : dans le conteneur du plus ancien système visé — sa bibliothèque C est le plancher de l'appli.
    const made = task("appimage");
    const floor: Record<string, string> = { "22.04": "2.35", "24.04": "2.39" };
    const built = /\n    container: ubuntu:(\d+\.\d+)\n/.exec(made)?.[1] ?? "";
    expect(floor[built]).toBe(LINUX_GLIBC);
    expect(made).toContain("run: node bureau/fabriquer.mjs\n");
    // L'installateur de Rust est contrôlé contre son empreinte avant d'être lancé, à une version nommée.
    expect(made).toMatch(/\n          RUSTUP: \d+\.\d+\.\d+\n          RUSTUP_SHA256: [0-9a-f]{64}\n/);
    const [checked, run] = ['echo "$RUSTUP_SHA256  $RUNNER_TEMP/rustup-init" | sha256sum -c -', '"$RUNNER_TEMP/rustup-init" -y'].map((line) => made.indexOf(line));
    expect(checked).toBeGreaterThan(0);
    expect(run).toBeGreaterThan(checked!);
    // Les deux versions de l'essai des mises à jour se font à la suite, là où est l'outillage. Seules l'ancienne et
    // l'annonce de la nouvelle sont remises de plus : la nouvelle est le fichier que les essais ont déjà.
    const versions = made.indexOf("run: node bureau/essais/maj.mjs --fabriquer\n");
    expect(versions).toBeGreaterThan(made.indexOf("run: node bureau/fabriquer.mjs\n"));
    expect(made).toContain(`\n            dist/bureau-ancienne/Pecule-linux-x86_64.AppImage\n            dist/bureau-nouvelle/${LINUX_FILES.manifest}\n`);
    // Les essais : deux machines au moins, nommées par leur version, aucune plus ancienne que le système de la
    // fabrication, et le fichier contrôlé contre son empreinte avant quoi que ce soit.
    const tried = task("essais");
    const machines = [...tried.matchAll(/\n          - machine: (\S+)/g)].map((m) => m[1]!);
    expect(machines.length).toBeGreaterThanOrEqual(2);
    for (const machine of machines) expect(machine).toMatch(/^ubuntu-\d+\.\d+$/);
    for (const machine of machines) expect(Number(machine.slice("ubuntu-".length)), machine).toBeGreaterThanOrEqual(Number(built));
    // Le système de la fabrication n'a plus sa machine parmi elles depuis la 1.115.3 (celle de GitHub s'en va le
    // 17/04/2027, et chaque machine de plus est une demande qui peut retenir une version) : la fenêtre n'y est plus
    // essayée à chaque version. Ce qui le garde : le fichier y est fabriqué (plus haut), et le socle y joue le
    // superviseur, Pécule et sa base dans un conteneur nu — son image reste dans la liste, et le flux les joue toutes.
    expect(read("bureau/essais/distributions.mjs")).toMatch(new RegExp(`\\nconst IMAGES = \\[[^\\]\\n]*"ubuntu:${built.replace(".", "\\.")}"`));
    expect(task("linux")).toContain("\n        run: node bureau/essais/distributions.mjs\n");
    expect(tried).toContain("sha256sum -c SHA256SUMS-linux");
    // L'arrêt expliqué se joue avant que la machine reçoive de quoi dessiner : après, il ne pourrait plus se jouer.
    // La mise à jour se joue après la recette : la nouvelle version est le fichier qu'on vient d'essayer, recopié à
    // côté de son annonce — c'est lui que la clé de l'essai a signé, pas une fabrication de plus.
    const updated = 'maj.mjs --ancienne "$GITHUB_WORKSPACE/maj/bureau-ancienne" --nouvelle "$GITHUB_WORKSPACE/maj/bureau-nouvelle"';
    const order = ['appimage.mjs --appimage "$FICHIER" --sans-graphique', "--no-install-recommends libgles2\n", 'appimage.mjs --appimage "$FICHIER"\n', 'fenetre.mjs --appli "$FICHIER"', 'cp "$FICHIER" maj/bureau-nouvelle/', updated].map((line) => tried.indexOf(line));
    for (const at of order) expect(at).toBeGreaterThan(0);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // Avant lui, la machine ne reçoit que l'outillage de l'essai : ni la bibliothèque graphique, ni les greffons de
    // GStreamer du système, dont les paquets l'amènent avec eux (relevé le 09/12/2026 sur « ubuntu-24.04 »).
    const before = tried.slice(0, order[0]).split("\n").filter((line) => line.includes("apt-get install"));
    expect(before.length).toBe(1);
    expect(before[0]).not.toMatch(/gstreamer|libgles2/);
    // Rien de ce que l'AppImage porte n'est installé pour elle : ni GTK, ni WebKitGTK — et GStreamer seulement là où
    // l'essai contrôle que celui du système ne passe pas devant le sien.
    const installs = tried.split("\n").filter((line) => line.includes("apt-get install"));
    expect(installs.filter((line) => /libwebkit2gtk|libgtk-3/.test(line))).toEqual([]);
    const sound = installs.filter((line) => line.includes("gstreamer1.0"));
    expect(sound.length).toBe(1);
    expect(sound[0]).toContain('if [ "$COMPLET" = "true" ]; then sudo apt-get install');
  });

  it("sous Windows, n'embarque aucune bibliothèque de l'outillage C++ de Microsoft : le superviseur les attend de Windows", () => {
    for (const p of Object.values(platforms["win32-x64"]!)) for (const f of p.fichiers) expect(isVcRuntime(path.posix.basename(f)), f).toBe(false);
    expect(VC_RUNTIME.length).toBeGreaterThan(0);
    for (const dll of VC_RUNTIME) expect(isVcRuntime(dll), dll).toBe(true);
    expect(new URL(VC_RUNTIME_URL).protocol).toBe("https:");
    // La fabrication compare ce que MySQL demande à cette liste, et le superviseur la contrôle avant de le lancer.
    expect(read("bureau/fabriquer.mjs")).toContain("VC_RUNTIME");
    expect(read("scripts/bureau.mjs")).toMatch(/VC_RUNTIME\.filter\(/);
  });

  it("sous Windows, l'installateur est fabriqué par le NSIS que l'outil de Tauri épingle, jamais par celui d'une machine", () => {
    // L'outil ne voit ni réglage qui désigne un NSIS, ni dossier du PATH qui en porte un — sous le nom que Windows
    // donne à la variable (« Path »), qu'il ne distingue pas de « PATH », et qu'un dossier y soit écrit entre guillemets.
    const holds = (dir: string) => dir === "C:\\Program Files (x86)\\NSIS" || dir === "D:\\outils\\nsis\\Bin";
    const env = {
      Path: 'C:\\Windows\\System32;C:\\Program Files (x86)\\NSIS;"D:\\outils\\nsis\\Bin";C:\\Users\\alex\\.cargo\\bin',
      NSIS_PATH: "C:\\NSIS",
      NsisDir: "C:\\NSIS",
      NSISCONFDIR: "C:\\NSIS",
      SystemRoot: "C:\\Windows",
      VIDE: undefined,
    };
    expect(withoutNsis(env, holds)).toEqual({ Path: "C:\\Windows\\System32;C:\\Users\\alex\\.cargo\\bin", SystemRoot: "C:\\Windows", VIDE: undefined });
    // Ce qu'elle laisse de côté se dit, pour le journal de la fabrication.
    expect(machineNsis(env, holds)).toEqual(["C:\\Program Files (x86)\\NSIS", "D:\\outils\\nsis\\Bin", "NSIS_PATH=C:\\NSIS", "NsisDir=C:\\NSIS", "NSISCONFDIR=C:\\NSIS"]);
    // Rien à retirer : l'environnement est rendu tel quel, dans une copie.
    const plain = { PATH: "C:\\Windows;;C:\\Windows\\System32", TEMP: "C:\\Temp" };
    expect(withoutNsis(plain, () => false)).toEqual(plain);
    expect(withoutNsis(plain, () => false)).not.toBe(plain);
    expect(machineNsis(plain, () => false)).toEqual([]);
    // Un PATH qui porte un dossier vide — deux séparateurs de suite — le garde, sans le prendre pour un dossier.
    expect(withoutNsis(plain, (dir) => dir === "")).toEqual(plain);
    // La version de NSIS se lit dans la fiche qu'il écrit dans tout installateur.
    expect(installerNsis("<description>Nullsoft Install System v3.13</description>")).toBe("3.13");
    expect(installerNsis("MZ… Nullsoft Install System v3.10.1 …")).toBe("3.10.1");
    expect(installerNsis("MZ… rien de NSIS")).toBeNull();
    expect(INSTALLER_NSIS).toMatch(/^\d+\.\d+$/);
    // La fabrication s'en sert : l'outil de Tauri est lancé sans NSIS de la machine, et l'installateur est relu.
    const build = read("bureau/fabriquer.mjs");
    expect(build).toMatch(/const holds = [^\n]*makensis\.exe[^\n]*\n\s*const env = withoutNsis\(process\.env, holds\);/);
    expect(build).toMatch(/runTauri\(\["build", "--bundles", "nsis"[^\n]*\{ cwd: tauri, env, /);
    expect(build).toMatch(/installerNsis\(readFileSync\(setup\)[^\n]*\n\s*if \(nsis !== INSTALLER_NSIS\) fail\(/);
  });

  it("reconnaît le code par lequel Windows dit qu'un programme n'a pas trouvé ses bibliothèques", () => {
    expect(lacksLibrary(3221225781)).toBe(true);
    expect(lacksLibrary(3221225785)).toBe(true);
    for (const code of [0, 1, null, undefined, 3221225477]) expect(lacksLibrary(code), String(code)).toBe(false);
  });

  it("garde l'identité de l'appli : en changer orphelinerait la session et les réglages gardés par la fenêtre", () => {
    expect(conf.identifier).toBe("org.pecule.bureau");
  });

  it("ne donne aucun pouvoir à la page : ni API de Tauri, ni permission déclarée", () => {
    expect(conf.app.withGlobalTauri ?? false).toBe(false);
    expect(conf.app.security.capabilities ?? []).toEqual([]);
    expect(conf.app.security.csp).toContain("default-src 'self'");
    expect(() => read("bureau/src-tauri/capabilities/default.json")).toThrow();
  });

  it("ne cherche ses mises à jour qu'en https, sur la page des versions, signées par la clé du projet", () => {
    expect(conf.plugins.updater.endpoints).toEqual(["https://github.com/Enki-Engineer/pecule/releases/latest/download/pecule-mac.json"]);
    expect(conf.plugins.updater.dangerousInsecureTransportProtocol ?? false).toBe(false);
    expect(conf.plugins.updater.pubkey.length).toBeGreaterThan(80);
    // La signature couvre la version : une archive ancienne annoncée comme nouvelle est refusée.
    expect(conf.plugins.updater.requireSignedVersion).toBe(true);
    expect(read("bureau/fabriquer.mjs")).toContain('"--app-version", pkg.version');
  });

  it("range Node, MySQL et Pécule là où le superviseur et la coque les cherchent", () => {
    expect(conf.bundle.resources).toMatchObject({ "ressources/node": "node", "ressources/mysql": "mysql", "ressources/pecule": "appli" });
    const shell = read("bureau/src-tauri/src/main.rs");
    for (const dir of ['join("node")', 'join("mysql")', 'join("appli")']) expect(shell).toContain(dir);
    // Le superviseur cherche MySQL à côté du dossier de Pécule.
    expect(read("scripts/bureau.mjs")).toContain('path.join(ROOT, "..", "mysql")');
  });

  it("laisse aux pages leurs vraies confirmations : aucune extension ne remplace confirm() par une promesse", () => {
    const cargo = read("bureau/src-tauri/Cargo.toml");
    // tauri-plugin-dialog remplace `window.confirm` par une fonction asynchrone dans chaque page : « if (!confirm(…)) »
    // n'arrêterait plus rien. Les dialogues sont ceux de la coque (src/dialogues.rs).
    expect(cargo).not.toContain("tauri-plugin-dialog");
    // Et pas d'« instance unique » par un socket du dossier temporaire, que tout compte de la machine peut prendre.
    expect(cargo).not.toContain("tauri-plugin-single-instance");
    expect(read("bureau/src-tauri/src/dialogues.rs")).toContain("runJavaScriptConfirmPanelWithMessage");
  });

  it("la clé qui signe les mises à jour ne va que sur une machine qui n'a rien compilé, pour une version", () => {
    const publication = read(".github/workflows/publication.yml");
    const signing = publication.slice(publication.indexOf("\n  signature:"), publication.indexOf("\n  publication:"));
    // Un secret d'environnement ne se lit que d'une étape du flux appelant : la signature n'est pas dans le flux appelé.
    expect(signing).toContain("environment: publication");
    expect(signing).toContain("pnpm install --frozen-lockfile --ignore-scripts");
    // Les trois applis : la clé ne signe que ce qui a passé ses essais, sur le Mac, sous Windows et sous Linux.
    expect(signing).toContain("needs: [bureau, bureau-2, bureau-3, windows, linux]");
    expect(publication).toMatch(/\n  publication:\n(?:\s+#[^\n]*\n)*\s+needs: signature\n/);
    expect(publication.replace(signing, "")).not.toContain("TAURI_SIGNING_PRIVATE_KEY");
    expect(read(".github/workflows/bureau.yml")).not.toContain("TAURI_SIGNING_PRIVATE_KEY");
    // Les flux de Windows et de Linux essaient les mises à jour avec une clé tirée pour l'essai
    // (bureau/essais/maj.mjs) : aucun secret.
    for (const flow of ["bureau-windows.yml", "bureau-linux.yml"]) expect(read(`.github/workflows/${flow}`), flow).not.toMatch(/TAURI_SIGNING_PRIVATE_KEY|secrets\./);
    // Cette clé-là est tirée dans un dossier temporaire, ne signe que la version de l'essai, et sa moitié privée est
    // détruite sitôt la signature faite — avant que l'ancienne version soit fabriquée.
    const trial = read("bureau/essais/maj.mjs");
    const [drawn, signed, gone, older] = ['mkdtempSync(path.join(os.tmpdir(), "pecule-cle-essai-"))', '"--signer", "--sortie", newer]', "rmSync(key, { force: true });", '"--sortie", older,'].map((line) => trial.indexOf(line));
    for (const at of [drawn, signed, gone, older]) expect(at).toBeGreaterThan(0);
    expect([drawn, signed, gone, older]).toEqual([drawn, signed, gone, older].sort((a, b) => a! - b!));
  });

  type LinuxConf = {
    plugins: { updater: { endpoints: string[]; pubkey?: string; dangerousInsecureTransportProtocol?: boolean }; "deep-link": { desktop: { schemes: string[] } } };
    bundle: { targets: string[]; copyright: string; resources: null; linux: { appimage: { bundleMediaFramework: boolean }; deb: { desktopTemplate: string } } };
  };
  const linuxConf = JSON.parse(read("bureau/src-tauri/tauri.linux.conf.json")) as LinuxConf;

  it("sous Linux, l'appli est une AppImage : ses pièces à côté du programme, son lanceur dit ce que le bureau doit savoir", () => {
    expect(linuxConf.bundle.targets).toEqual(["appimage"]);
    // Node, MySQL et Pécule ne passent pas par l'outil de Tauri, qui retoucherait leurs programmes : la fabrication
    // les pose elle-même dans l'AppImage, sous les noms que les réglages communs leur donnent, là où la coque les
    // cherche d'abord.
    expect(linuxConf.bundle.resources).toBeNull();
    const build = read("bureau/fabriquer.mjs");
    expect(build).toContain('path.join(appdir, "usr", "lib", "pecule")');
    expect(build).toContain("conf.bundle.resources");
    const shell = read("bureau/src-tauri/src/appimage.rs");
    expect(shell).toContain('.parent()?.parent()?.join("lib").join("pecule")');
    expect(read("bureau/src-tauri/src/main.rs")).toContain("appimage::pieces().unwrap_or(ressources)");
    // La fenêtre joue un son par GStreamer, que l'AppImage porte : celui du système ne s'accorde pas toujours avec
    // les bibliothèques qu'elle embarque.
    expect(linuxConf.bundle.linux.appimage.bundleMediaFramework).toBe(true);
    // Le schéma d'adresse que le lanceur déclare est celui que la coque attend au retour du navigateur.
    expect(linuxConf.plugins["deep-link"].desktop.schemes).toEqual(["pecule"]);
    // Ce que l'appli lira pour se mettre à jour est ce que la publication annoncera pour Linux — en https, et sous la
    // clé du projet : ces réglages-là ne la remplacent pas.
    expect(linuxConf.plugins.updater.endpoints).toEqual([`https://github.com/Enki-Engineer/pecule/releases/latest/download/${LINUX_FILES.manifest}`]);
    expect(linuxConf.plugins.updater.pubkey).toBeUndefined();
    expect(linuxConf.plugins.updater.dangerousInsecureTransportProtocol).toBeUndefined();
    // La mention de l'appli, comme sous Windows : son nom et sa licence, sans un mot d'aucune langue.
    expect(linuxConf.bundle.copyright).toBe(`Pécule · ${(JSON.parse(read("package.json")) as { license: string }).license.replace(/-only$/, "")}`);
    // Le lanceur est celui de Pécule, pas celui de l'outil : il dit l'appli dans les cinq langues, demande au bureau
    // le jeton par lequel une fenêtre rappelée passe devant (« StartupNotify »), reçoit les adresses et les fichiers
    // qu'on fait ouvrir à l'appli, et nomme la fenêtre comme le programme la nomme.
    expect(linuxConf.bundle.linux.deb.desktopTemplate).toBe("linux/pecule.desktop");
    const entry = read("bureau/src-tauri/linux/pecule.desktop").split("\n");
    for (const line of ["[Desktop Entry]", "Type=Application", "Name={{name}}", "Exec={{exec}}{{exec_arg}}", "Icon={{icon}}", "Terminal=false", "StartupNotify=true", "StartupWMClass={{exec}}", "MimeType={{mime_type}};"]) expect(entry, line).toContain(line);
    expect(entry[0]).toBe("[Desktop Entry]");
    const said = entry.map((line) => /^Comment(?:\[(\w+)\])?=(.+)$/.exec(line)).filter((found) => found !== null);
    expect(said.map((found) => found[1] ?? "en").sort()).toEqual(["de", "en", "es", "fr", "it"]);
    expect(said.every((found) => found[2]!.trim().length > 20)).toBe(true);
    // La fabrication relit ce que l'outil en a fait dans l'AppImage.
    for (const kept of ["StartupNotify=true", "x-scheme-handler/pecule"]) expect(build, kept).toContain(kept);
  });

  it("sous Linux, une mise à jour est le fichier de la nouvelle version, que l'appli met elle-même à la place du sien", () => {
    // Ce qui est signé est l'AppImage, et ce qui l'annonce porte le nom que l'appli demande à la page des versions ;
    // l'essai sert ce même fichier, sous ce même nom.
    expect(read("bureau/fabriquer.mjs")).toContain(`{ archive: APPIMAGE, manifest: "${LINUX_FILES.manifest}", platform: "linux-x86_64" }`);
    expect(read("bureau/essais/maj.mjs")).toContain(`manifest: "${LINUX_FILES.manifest}", platform: \`linux-\${MACHINE}\``);
    const shell = read("bureau/src-tauri/src/main.rs");
    const update = shell.slice(shell.indexOf("\nfn mise_a_jour("), shell.indexOf("\nfn quitter("));
    // Elle sait si elle peut remplacer son fichier avant de demander quoi que ce soit et d'arrêter la base : là où
    // elle ne le peut pas, elle dit qu'une version est là et comment la prendre, sans rien toucher.
    const order = ["let Some(fichier) = appimage::remplacable() else {", 'coque.texte("updateByHand")', "let accepte = accord_donne ||", "arreter_superviseur(&app);", "nouvelle.download(", "appimage::remplacer(fichier, &octets)", "appimage::rouvrir_en_quittant();", "app.restart();"].map((line) => update.indexOf(line));
    for (const at of order) expect(at).toBeGreaterThan(0);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // La bibliothèque ne pose pas le fichier elle-même : elle écrirait à l'adresse que dit « APPIMAGE », sans
    // regarder d'où l'appli tourne. Sous Linux, elle ne fait que télécharger et vérifier la signature.
    expect(update).toMatch(/#\[cfg\(not\(target_os = "linux"\)\)\]\n\s+let installee = nouvelle\.download_and_install\(/);
    // « L'appli tourne depuis son fichier » n'a qu'une définition, que l'inscription au menu partage : le fichier que
    // le lanceur a monté là d'où elle tourne — jamais la variable seule, dont tout programme lancé d'une AppImage
    // hérite.
    const file = read("bureau/src-tauri/src/appimage.rs");
    expect(file).toContain("pub fn fichier() -> Option<&'static Path>");
    expect(file).toContain("monte_par_fuse(");
    for (const other of ["main.rs", "inscription.rs", "instance.rs"]) expect(read(`bureau/src-tauri/src/${other}`), other).not.toContain('"APPIMAGE"');
    // Elle se rouvre sur place, à son dernier instant, avec ce qui dit où elle travaille et rien d'autre.
    expect(shell).toMatch(/\n        RunEvent::Exit => \{\n            arreter_superviseur\(app\);\n(?: +(?:\/\/|#\[).*\n)* +if appimage::a_rouvrir\(\) \{\n +app\.cleanup_before_exit\(\);\n +appimage::rouvrir\(\);\n/);
    expect(file).toContain("crate::instance::a_garder(&arguments)");
  });

  type WindowsConf = {
    plugins: { updater: { endpoints: string[]; pubkey?: string; dangerousInsecureTransportProtocol?: boolean }; "deep-link": { desktop: { schemes: string[] } } };
    bundle: { targets: string[]; copyright: string; windows: { nsis: { installMode: string; installerHooks: string; installerIcon: string; uninstallerIcon: string; sidebarImage: string; languages: string[]; displayLanguageSelector: boolean; customLanguageFiles: Record<string, string> } } };
  };
  const windowsConf = JSON.parse(read("bureau/src-tauri/tauri.windows.conf.json")) as WindowsConf;

  it("sous Windows, s'installe dans le compte, sans droits d'administrateur, et se met à jour par la page des versions", () => {
    expect(windowsConf.bundle.targets).toEqual(["nsis"]);
    expect(windowsConf.bundle.windows.nsis.installMode).toBe("currentUser");
    // L'installateur et le désinstallateur portent l'icône de Pécule, et les pages d'accueil et de fin son logo :
    // sans ces réglages, NSIS pose les siens. La fabrication écrit l'image avec les icônes.
    expect(windowsConf.bundle.windows.nsis.installerIcon).toBe("icons/icon.ico");
    expect(windowsConf.bundle.windows.nsis.uninstallerIcon).toBe("icons/icon.ico");
    expect(windowsConf.bundle.windows.nsis.sidebarImage).toBe("icons/installateur.bmp");
    expect(read("bureau/fabriquer.mjs")).toContain('path.join(tauri, "icons", "installateur.bmp")');
    // Le schéma d'adresse que l'installateur inscrit est celui que la coque attend au retour du navigateur.
    expect(windowsConf.plugins["deep-link"].desktop.schemes).toEqual(["pecule"]);
    expect(read("bureau/src-tauri/src/connexion.rs")).toContain('pub const SCHEMA: &str = "pecule";');
    // Ce que l'appli installée lit pour se mettre à jour est ce que la fabrication signe pour Windows — en https, et
    // sous la clé du projet : ces réglages-là ne la remplacent pas.
    expect(windowsConf.plugins.updater.endpoints).toEqual(["https://github.com/Enki-Engineer/pecule/releases/latest/download/pecule-windows.json"]);
    expect(windowsConf.plugins.updater.pubkey).toBeUndefined();
    expect(windowsConf.plugins.updater.dangerousInsecureTransportProtocol).toBeUndefined();
    expect(read("bureau/fabriquer.mjs")).toContain('manifest: "pecule-windows.json", platform: "windows-x86_64"');
  });

  it("sous Windows, l'installateur parle les cinq langues de Pécule, et sa case de désinstallation dit ce qu'elle retire", () => {
    // Les textes du modèle de Tauri sont repris dans le dépôt : sa case « supprimer les données de l'application » ne
    // retire que la session et le cache de la fenêtre, et le laissait croire du foyer.
    const files = windowsConf.bundle.windows.nsis.customLanguageFiles;
    expect(Object.keys(files)).toEqual(windowsConf.bundle.windows.nsis.languages);
    const texts = (language: string) => [...read(`bureau/src-tauri/${files[language]}`).matchAll(/^LangString (\w+) \$\{LANG_(\w+)\} "(.*)"$/gm)];
    const french = texts("French").map((line) => line[1]);
    /** Ce qu'un texte lit : une variable de l'installateur, une constante du modèle, ou ce que Tauri y écrit. */
    const variables = (text: string) => [...new Set(text.match(/\$[A-Za-z0-9]\w*|\$\{\w+\}|\{\{\w+\}\}/g) ?? [])].sort();
    const MODEL_VARIABLES = ["$ExistingVersionKind", "$Webview2DownloadResult", "$Webview2InstallExitCode", "${PRODUCTNAME}", "${VERSION}", "{{product_name}}"];
    expect(french.length).toBeGreaterThanOrEqual(28);
    for (const language of Object.keys(files)) {
      const lines = texts(language);
      // Les mêmes chaînes dans chaque langue — une chaîne absente s'afficherait vide —, chacune dans la sienne.
      expect(lines.map((line) => line[1]), language).toEqual(french);
      expect(lines.every((line) => line[2] === language.toUpperCase()), language).toBe(true);
      expect(lines.every((line) => line[3]!.trim() !== ""), language).toBe(true);
      expect(lines.find((line) => line[1] === "deleteAppData")?.[3], language).toContain("Pécule");
      // Un texte ne lit que ce que le modèle de Tauri nomme — jamais un registre (« $R4 », « $0 »), dont le sens tient
      // à l'endroit du modèle qui l'affiche —, et les mêmes variables dans chaque langue : une variable oubliée
      // laisserait un trou dans la phrase.
      expect(lines.flatMap((line) => variables(line[3]!)).filter((name) => !MODEL_VARIABLES.includes(name)), language).toEqual([]);
      expect(lines.map((line) => variables(line[3]!)), language).toEqual(texts("French").map((line) => variables(line[3]!)));
    }
    // L'appli ouverte se ferme d'elle-même (« --quitter ») : la question ne parle pas de l'arrêter d'office.
    expect(texts("English").find((line) => line[1] === "appRunningOkKill")?.[3]).toContain("close it");
    // Le pied de chaque page est la mention de l'appli, que le modèle recopie telle quelle dans les cinq langues :
    // sous Windows elle ne porte que le nom et la licence, sans un mot d'aucune langue.
    expect(windowsConf.bundle.copyright).toBe(`Pécule · ${(JSON.parse(read("package.json")) as { license: string }).license.replace(/-only$/, "")}`);
  });

  it("sous Windows, l'installateur ferme l'appli par elle-même, attend ses programmes et ne touche pas aux données", () => {
    expect(windowsConf.bundle.windows.nsis.installerHooks).toBe("windows/accroches.nsh");
    const hooks = read("bureau/src-tauri/windows/accroches.nsh");
    // Le dossier de l'appli s'écrit sans accent, comme celui des données : MySQL pour Windows ne lit un chemin que
    // dans les lettres que connaît le système. Ce n'est plus le même nom que celui des données : voir le test du
    // déménagement, plus bas.
    expect(/!define PECULE_DOSSIER "([^"]+)"/.exec(hooks)?.[1]).toBe(WINDOWS_APP_FOLDER);
    expect(WINDOWS_APP_FOLDER).toMatch(/^[A-Za-z][A-Za-z.]*[A-Za-z]$/);
    expect(read("bureau/src-tauri/src/lieu.rs")).toContain('.join("Pecule")');
    // Ce que l'installateur demande à l'appli ouverte est ce que la coque comprend.
    expect(hooks).toContain("--quitter");
    expect(read("bureau/src-tauri/src/main.rs")).toContain('a == "--quitter"');
    // Les programmes dont il attend la fin sont ceux que l'appli porte, là où elle les range.
    const pieces = platforms["win32-x64"]!;
    expect(hooks).toContain(`$INSTDIR\\${conf.bundle.resources["ressources/node"]}\\${pieces.node!.programme}`);
    expect(hooks).toContain(`$INSTDIR\\${conf.bundle.resources["ressources/mysql"]}\\${pieces.mysql!.programme.replace("/", "\\")}`);
    // La version en place est retirée par son propre désinstallateur, en mode « mise à jour » : il garde les raccourcis.
    expect(hooks).toContain('uninstall.exe" /S /UPDATE _?=$INSTDIR');
    // Désinstallée pour de bon, l'appli retire ses notifications du centre de notifications : la demande est celle
    // que la coque comprend, et elle part avant que ses fichiers s'en aillent. « Pour de bon » : pas pendant une
    // mise à jour, ni quand l'installateur d'une autre version lance ce désinstallateur sur place, avec ses
    // fenêtres, pour la poser dans l'instant (la page « une autre version est installée » du modèle de Tauri, qui
    // ne dit pas « /UPDATE ») — un outil qui le lance sur place sans fenêtre, lui, désinstalle.
    const gone = /!macro PECULE_POUR_DE_BON\n([\s\S]*?)!macroend/.exec(hooks)?.[1] ?? "";
    expect(gone).toMatch(/StrCpy \$R6 1\n\s*\$\{If\} \$UpdateMode = 1\n\s*StrCpy \$R6 0\n\s*\$\{ElseIf\} \$EXEDIR == \$INSTDIR\n\s*\$\{IfNot\} \$\{Silent\}\n\s*StrCpy \$R6 0\n/);
    const leaving = /!macro NSIS_HOOK_PREUNINSTALL\n([\s\S]*?)!macroend/.exec(hooks)?.[1] ?? "";
    expect(leaving).toMatch(/PECULE_FERMER\n\s*Push \$R6\n\s*!insertmacro PECULE_POUR_DE_BON\n\s*\$\{If\} \$R6 = 1\n[\s\S]*--oublier-notifications/);
    expect(read("bureau/src-tauri/src/main.rs")).toContain('a == "--oublier-notifications"');
    // Elle ne reste pas inscrite à l'ouverture de session non plus : la commande que l'appli a écrite au registre du
    // compte s'en va avec elle, et ce que Windows avait retenu de son côté — sous le nom et dans les clés que la
    // coque écrit.
    const login = read("bureau/src-tauri/src/ouverture.rs");
    const defined = (name: string) => new RegExp(`!define ${name} "([^"]+)"`).exec(hooks)?.[1] ?? "";
    expect(login).toContain(`const NOM: PCWSTR = w!("${defined("PECULE_OUVERTURE")}");`);
    expect(login).toContain(`const LANCEMENTS: PCWSTR = w!("${defined("PECULE_LANCEMENTS").replaceAll("\\", "\\\\")}");`);
    expect(login).toContain(`const RETENUS: PCWSTR = w!("${defined("PECULE_RETENUS").replaceAll("\\", "\\\\")}");`);
    expect(defined("PECULE_LANCEMENTS")).toMatch(/\\CurrentVersion\\Run$/);
    // Dans le même cas seulement — pour de bon —, et le registre de l'accroche est rendu au modèle.
    expect(leaving).toMatch(/\$\{If\} \$R6 = 1\n[\s\S]*DeleteRegValue HKCU "\$\{PECULE_LANCEMENTS\}" "\$\{PECULE_OUVERTURE\}"\n\s*DeleteRegValue HKCU "\$\{PECULE_RETENUS\}" "\$\{PECULE_OUVERTURE\}"\n\s*\$\{EndIf\}\n\s*Pop \$R6\n/);
    expect(leaving).not.toMatch(/UpdateMode/);
    // Le modèle demande, sitôt finie une accroche d'avant — avant d'installer, avant de désinstaller —, si le
    // programme de l'appli tourne encore, et s'arrête dès qu'il y trouve quelqu'un — or Windows y compte encore un
    // instant le lancement que l'accroche vient de faire, et un de ses services ouvre ce fichier par rafales après
    // une installation : la désinstallation s'arrêtait. Ces deux accroches finissent donc par l'accalmie, et
    // l'appli n'est dite ouverte que d'un fichier tenu sans interruption.
    const macro = (name: string) => new RegExp(`!macro ${name}[^\\n]*\\n([\\s\\S]*?)!macroend`).exec(hooks)?.[1] ?? "";
    for (const hook of ["NSIS_HOOK_PREINSTALL", "NSIS_HOOK_PREUNINSTALL"]) expect(macro(hook).trimEnd().split("\n").at(-1)?.trim(), hook).toBe("!insertmacro PECULE_LIBRE");
    expect(macro("PECULE_LIBRE")).toContain("RSTRTMGR::RmGetList");
    // Une accalmie ne dit rien de l'instant d'après : la question du modèle, posée d'un coup d'œil, retrouvait
    // parfois le fichier rouvert par un service de Windows, et la désinstallation s'arrêtait sans rien demander.
    // Les deux accroches retirent donc d'abord le programme de l'appli — un fichier retiré n'est tenu par
    // personne —, après tout ce qui le lance, et lui seul : jamais un dossier.
    for (const hook of ["NSIS_HOOK_PREINSTALL", "NSIS_HOOK_PREUNINSTALL"]) {
      const lines = macro(hook).trimEnd().split("\n").map((line) => line.trim());
      expect(lines.at(-2), hook).toBe("!insertmacro PECULE_SANS_PROGRAMME");
      expect(lines.findLastIndex((line) => /ExecWait|PECULE_FERMER/.test(line)), hook).toBeLessThan(lines.length - 2);
    }
    expect(macro("PECULE_SANS_PROGRAMME")).toMatch(/\$\{DoWhile\} \$\{FileExists\} "\$INSTDIR\\\$\{MAINBINARYNAME\}\.exe"\n\s*Delete "\$INSTDIR\\\$\{MAINBINARYNAME\}\.exe"\n/);
    // Deux fichiers seulement sont retirés par ces accroches, nommés un à un : le programme de l'appli, et le
    // désinstallateur de la version qui vient de quitter le dossier des premières versions (plus bas).
    expect([...hooks.matchAll(/^\s*Delete (.*)$/gm)].map(([, what]) => what)).toEqual(['"$INSTDIR\\${MAINBINARYNAME}.exe"', '"$INSTDIR\\uninstall.exe"']);
    expect(macro("PECULE_FERMER")).toMatch(/^\s*(Push \$R\d\s*)+!insertmacro PECULE_OUVERTE \$R4\s*\$\{If\} \$R4 = 1/);
    // Aucune accroche ne lance le programme de l'appli hors de ces deux-là : ce qui le lancerait finirait de même.
    const launchers = [...hooks.matchAll(/!macro (\w+)[^\n]*\n([\s\S]*?)!macroend/g)].filter(([, , body]) => body!.includes("ExecWait '\"$INSTDIR\\${MAINBINARYNAME}.exe\"")).map(([, name]) => name);
    expect(launchers.sort()).toEqual(["NSIS_HOOK_PREUNINSTALL", "PECULE_FERMER"]);
    // La langue de l'installateur est notée là où le désinstallateur du modèle la relit : sans elle — après une
    // installation sans fenêtre, que NSIS ne note pas —, il ouvrait d'abord « Installer Language », en anglais.
    expect(macro("NSIS_HOOK_POSTINSTALL")).toContain('WriteRegStr "${MUI_LANGDLL_REGISTRY_ROOT}" "${MUI_LANGDLL_REGISTRY_KEY}" "${MUI_LANGDLL_REGISTRY_VALUENAME}" $LANGUAGE');
    expect(windowsConf.bundle.windows.nsis.displayLanguageSelector).toBe(false);
    // Rien, dans ces accroches, n'efface un dossier entier ni ne nomme celui des données.
    expect(hooks).not.toMatch(/\$APPDATA|RMDir \/r/);
  });

  it("sous Windows, l'appli quitte le dossier de ses premières versions sans rien y retirer qui ne soit à elle", () => {
    const hooks = read("bureau/src-tauri/windows/accroches.nsh");
    const defined = (name: string) => new RegExp(`!define ${name} "([^"]+)"`).exec(hooks)?.[1] ?? "";
    const macro = (name: string) => new RegExp(`!macro ${name}[^\\n]*\\n([\\s\\S]*?)!macroend`).exec(hooks)?.[1] ?? "";
    // Le dossier quitté est celui des versions 1.111.0 à 1.111.4 : un autre logiciel du même nom y range ses données.
    // Le nouveau n'est ni lui, ni le nom du produit, ni un nom qui ne s'en distingue que par la casse ou un accent.
    expect(defined("PECULE_DOSSIER_QUITTE")).toBe(WINDOWS_LEFT_FOLDER);
    expect(WINDOWS_LEFT_FOLDER).toBe("Pecule");
    const plain = (name: string) => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    expect(plain(WINDOWS_APP_FOLDER)).not.toBe(plain(WINDOWS_LEFT_FOLDER));
    expect(plain(WINDOWS_APP_FOLDER)).not.toBe(plain(conf.productName));
    // La fenêtre de l'installateur propose le nouveau dossier à qui était dans l'ancien, comme à qui n'a rien.
    const proposed = /Function PeculeDossier\n([\s\S]*?)FunctionEnd/.exec(hooks)?.[1] ?? "";
    expect(proposed).toMatch(/^\s*StrCmp \$INSTDIR "\$LOCALAPPDATA\\\$\{PECULE_DOSSIER_QUITTE\}" nouveau\n/);
    expect(proposed).toContain('StrCpy $INSTDIR "$LOCALAPPDATA\\${PECULE_DOSSIER}"');
    // Avant d'installer : le dossier d'abord, le déménagement ensuite, puis ce que l'accroche faisait déjà.
    const before = macro("NSIS_HOOK_PREINSTALL").split("\n").map((line) => line.trim()).filter(Boolean);
    expect(before.slice(0, 3)).toEqual(["!insertmacro PECULE_SANS_ACCENT", "!insertmacro PECULE_QUITTER_L_ANCIEN_DOSSIER", "!insertmacro PECULE_FERMER"]);
    const leaving = macro("PECULE_QUITTER_L_ANCIEN_DOSSIER");
    // Plus rien ne s'installe dans le dossier quitté : une installation qui y allait va dans le nouveau.
    expect(leaving).toMatch(/StrCpy \$R4 "\$LOCALAPPDATA\\\$\{PECULE_DOSSIER_QUITTE\}"\n[\s\S]*\$\{If\} \$INSTDIR == \$R4\n\s*StrCpy \$R5 "\$LOCALAPPDATA\\\$\{PECULE_DOSSIER\}"\n/);
    // Rien n'y est lancé que le désinstallateur que Windows connaît à Pécule : celui de ce dossier, et il y est.
    // Un programme du même nom qu'un autre logiciel y aurait posé n'est pas lancé.
    expect(leaving).toMatch(
      /ReadRegStr \$R6 SHCTX "\$\{UNINSTKEY\}" "UninstallString"\n\s*\$\{If\} \$\{FileExists\} "\$R4\\uninstall\.exe"\n\s*\$\{If\} \$R6 == "\$\\"\$R4\\uninstall\.exe\$\\""\n\s*\$\{OrIf\} \$R6 == "\$R4\\uninstall\.exe"\n\s*StrCpy \$INSTDIR \$R4\n\s*!insertmacro PECULE_FERMER\n\s*ClearErrors\n\s*ExecWait '"\$INSTDIR\\uninstall\.exe" \/S \/UPDATE _\?=\$INSTDIR' \$R6\n/,
    );
    expect([...leaving.matchAll(/^\s*(?:ExecWait|Exec|ExecShell|nsExec::\w+) (.*)$/gm)].map(([, what]) => what)).toEqual(["'\"$INSTDIR\\uninstall.exe\" /S /UPDATE _?=$INSTDIR' $R6"]);
    // Pécule n'en est dit parti que si son désinstallateur l'a dit et que son programme n'y est plus ; sinon
    // l'installation se fait encore sur place, et rien n'est retiré du dossier.
    expect(leaving).toMatch(/\$\{If\} \$R6 <> 0\n\s*\$\{OrIf\} \$\{FileExists\} "\$INSTDIR\\\$\{MAINBINARYNAME\}\.exe"\n\s*StrCpy \$R5 \$R4\n\s*StrCpy \$R6 ""\n\s*\$\{Else\}\n\s*Delete "\$INSTDIR\\uninstall\.exe"\n[\s\S]*?StrCpy \$R6 "parti"\n/);
    // De ce dossier, rien n'est retiré d'autre : son désinstallateur, puis le dossier s'il est vide — « RMDir » sans
    // « /r » ne retire qu'un dossier vide —, et seulement si Pécule en est parti.
    expect([...leaving.matchAll(/^\s*(Delete|RMDir) (.*)$/gm)].map(([, verb, what]) => `${verb} ${what}`)).toEqual(['Delete "$INSTDIR\\uninstall.exe"', 'RMDir "$R7"', 'RMDir "$R4"']);
    expect(leaving).toMatch(/\$\{If\} \$R7 != \$INSTDIR\n\s*RMDir "\$R7"\n\s*\$\{EndIf\}\n\s*\$\{If\} \$R6 == "parti"\n\s*RMDir "\$R4"\n\s*\$\{EndIf\}\n/);
    expect([...hooks.matchAll(/^\s*RMDir (.*)$/gm)].map(([, what]) => what)).toEqual(['"$INSTDIR"', '"$R7"', '"$R4"']);
    // Ce qui désignait l'appli dans le dossier quitté la suit, une fois la nouvelle posée : ses raccourcis — menu
    // Démarrer, bureau, barre des tâches —, relus par la macro du modèle et corrigés seulement s'ils lancent le
    // programme de ce dossier ; et sa commande d'ouverture de session, sous le nom que la coque écrit.
    const after = macro("NSIS_HOOK_POSTINSTALL").trimEnd().split("\n").map((line) => line.trim());
    expect(after.at(-1)).toBe("!insertmacro PECULE_FAIRE_SUIVRE");
    const following = macro("PECULE_FAIRE_SUIVRE");
    expect(following).toMatch(/^\s*\$\{If\} \$INSTDIR != "\$LOCALAPPDATA\\\$\{PECULE_DOSSIER_QUITTE\}"\n/);
    expect(following).toContain('StrCpy $R4 "$LOCALAPPDATA\\${PECULE_DOSSIER_QUITTE}\\${MAINBINARYNAME}.exe"');
    for (const shortcut of ['"$SMPROGRAMS\\${PRODUCTNAME}.lnk"', '"$DESKTOP\\${PRODUCTNAME}.lnk"', '"$QUICKLAUNCH\\User Pinned\\TaskBar\\$R7"']) expect(following, shortcut).toContain(`!insertmacro PECULE_SUIVRE ${shortcut}`);
    const follow = macro("PECULE_SUIVRE");
    expect(follow).toMatch(/!insertmacro IsShortcutTarget "\$\{RACCOURCI\}" "\$R4"\n\s*Pop \$R5\n\s*\$\{If\} \$R5 = 1\n/);
    expect(follow).toContain("${IShellLink::SetPath} $0 '(w \"$INSTDIR\\${MAINBINARYNAME}.exe\")'");
    expect(following).toMatch(/ReadRegStr \$R5 HKCU "\$\{PECULE_LANCEMENTS\}" "\$\{PECULE_OUVERTURE\}"\n[\s\S]*WriteRegStr HKCU "\$\{PECULE_LANCEMENTS\}" "\$\{PECULE_OUVERTURE\}" "\$\\"\$INSTDIR\\\$\{MAINBINARYNAME\}\.exe\$\\"\$R8"\n/);
    expect(following).not.toMatch(/PECULE_RETENUS|Delete|RMDir/);
    // L'essai du déménagement part de l'installateur publié de la dernière version qui s'installait là, contrôlé
    // par son empreinte avant d'être lancé ; les deux autres essais de l'installateur attendent le nouveau dossier.
    expect(WINDOWS_LAST_IN_LEFT_FOLDER.version).toBe("1.111.4");
    expect(WINDOWS_LAST_IN_LEFT_FOLDER.sha256).toMatch(/^[0-9a-f]{64}$/);
    const moving = read("bureau/essais/demenagement.mjs");
    expect(moving).toContain("WINDOWS_LAST_IN_LEFT_FOLDER");
    expect(moving).toMatch(/createHash\("sha256"\)/);
    for (const essai of ["bureau/essais/installateur.mjs", "bureau/essais/pages.mjs", "bureau/essais/demenagement.mjs"]) expect(read(essai), essai).toContain("WINDOWS_APP_FOLDER");
    expect(read("bureau/essais/lib/systeme.mjs")).toMatch(/peculeFound\(\) \{\n\s*const dirs = \[[^\n]*WINDOWS_APP_FOLDER[^\n]*WINDOWS_LEFT_FOLDER/);
    // Le flux Windows le joue et son bilan le compte : une version ne joint pas un installateur qui ne sait pas
    // déménager la version publiée.
    const windows = read(".github/workflows/bureau-windows.yml");
    expect(windows).toContain("run: node bureau/essais/demenagement.mjs --machine-jetable");
    expect(windows).toContain("déménagement : ${{ steps.demenagement.outcome }}");
  });

  it("sous Windows, le clic d'une notification revient par une adresse de l'appli, qui porte le mot de son lancement", () => {
    const notifications = read("bureau/src-tauri/src/notifications.rs");
    // Windows ouvre l'adresse lui-même (« protocol ») : au schéma que l'installateur inscrit, et sous un nom qui
    // n'est pas celui du retour d'une connexion.
    expect(notifications).toContain('activationType="protocol"');
    expect(notifications).toContain('const CLIC: &str = "pecule://ouvrir";');
    expect(notifications).toMatch(/parse_with_params\(CLIC, \[\("vers", vers\), \("mot", mot\(\)\)\]\)/);
    // La coque ne suit une telle adresse que sous Windows, et avant de la prendre pour un retour de connexion.
    const main = read("bureau/src-tauri/src/main.rs");
    const followed = main.indexOf("#[cfg(windows)]\n    if let Some(vers) = notifications::clic(adresse) {");
    expect(followed).toBeGreaterThan(-1);
    expect(followed).toBeLessThan(main.indexOf("connexion::retour(adresse)"));
    // Ce que l'appli demande à Windows pour cela est déclaré, et rien de plus.
    const cargo = read("bureau/src-tauri/Cargo.toml");
    expect(cargo).toMatch(/windows = \{ version = "0\.62", features = \[[^\]]*"Data_Xml_Dom", "UI_Notifications"/);
    // L'identifiant sous lequel elle s'adresse au centre de notifications est celui que l'installateur donne au raccourci.
    expect(notifications).toContain("app.config().identifier");
    expect(conf.identifier).toBe("org.pecule.bureau");
  });

  it("les essais qui installent pour de vrai ne se jouent que sur une machine jetable, où rien de Pécule n'est installé", () => {
    for (const essai of ["bureau/essais/installateur.mjs", "bureau/essais/pages.mjs", "bureau/essais/maj.mjs", "bureau/essais/demenagement.mjs"]) {
      const text = read(essai);
      expect(text, essai).toContain('argv.includes("--machine-jetable")');
      expect(text, essai).toContain("peculeFound()");
    }
  });

  it("l'installateur de Windows est aussi joué avec ses fenêtres, par un script que PowerShell lit sans se tromper", () => {
    // PowerShell 5 lit un fichier sans marque d'ordre en ANSI : hors de ses commentaires, le script reste en ASCII —
    // une lettre accentuée dans une de ses chaînes y deviendrait autre chose, sous Windows seulement.
    const script = read("bureau/essais/lib/pages.ps1");
    expect(script.charCodeAt(0)).not.toBe(0xfeff);
    const code = script.split("\n").filter((line) => !line.trim().startsWith("#"));
    expect(code.filter((line) => [...line].some((letter) => letter.charCodeAt(0) > 127))).toEqual([]);
    // Ses fenêtres se reconnaissent à leur programme, pas à leur titre : « Installer Language » ne porte pas le nom
    // de l'appli, et c'est justement ce que l'essai doit voir.
    expect(script).toContain("~nsu");
    expect(read("bureau/essais/pages.mjs")).toContain("!page.titre.includes(NAME)");
    // Le flux Windows le joue et son bilan le compte : une version ne joint pas un installateur dont les fenêtres
    // ne passent pas.
    const windows = read(".github/workflows/bureau-windows.yml");
    expect(windows).toContain("run: node bureau/essais/pages.mjs --machine-jetable");
    expect(windows).toContain("fenêtres de l'installateur : ${{ steps.pages.outcome }}");
  });

  it("montre au démarrage le logo de l'appli", () => {
    expect(read("bureau/src-tauri/demarrage/logo.svg")).toBe(read("public/icons/icon.svg"));
  });
});

describe("fermeture de la fenêtre, sous Windows", () => {
  it("lit les deux choix que la fenêtre écrit sur la page, et rien d'autre", () => {
    expect(shownClosing("garder")).toBe("garder");
    expect(shownClosing("quitter")).toBe("quitter");
    // Rien d'écrit — le Mac, une fenêtre d'avant ce réglage — : il ne se propose pas.
    for (const wrong of [undefined, "", "Garder", "oui", "true", "garder "]) expect(shownClosing(wrong)).toBeNull();
  });
});

describe("« Ctrl » et la molette, sous Windows", () => {
  it("un cran vaut un palier : vers le haut plus grand, vers le bas plus petit", () => {
    expect(wheelZoom(WHEEL_IDLE, -100, 1_000)).toEqual([{ sum: 0, at: 1_000 }, 1]);
    expect(wheelZoom(WHEEL_IDLE, 100, 1_000)).toEqual([{ sum: 0, at: 1_000 }, -1]);
    // Un cran plus long (une molette réglée pour défiler davantage) reste un palier, pas deux.
    expect(wheelZoom(WHEEL_IDLE, -360, 1_000)).toEqual([{ sum: 0, at: 1_000 }, 1]);
    // Rien de lisible, ou rien de tourné : rien ne change.
    expect(wheelZoom({ sum: -40, at: 900 }, 0, 1_000)).toEqual([{ sum: -40, at: 900 }, 0]);
    expect(wheelZoom({ sum: -40, at: 900 }, Number.NaN, 1_000)).toEqual([{ sum: -40, at: 900 }, 0]);
  });

  it("les petits pas d'un pavé tactile s'ajoutent jusqu'à un palier ; un autre sens ou un silence repartent de rien", () => {
    let state = WHEEL_IDLE;
    const steps: number[] = [];
    for (let i = 0; i < 9; i++) {
      const [next, step] = wheelZoom(state, -12, 1_000 + i * 16);
      state = next;
      steps.push(step);
    }
    // Neuf pas de douze points, un peu plus d'un cran : un palier, un seul — il vient au sixième, et ce qui suit n'en fait pas un second.
    expect(steps).toEqual([0, 0, 0, 0, 0, 1, 0, 0, 0]);
    expect(state.sum).toBe(-36);
    // Le sens change : ce qui était tourné dans l'autre ne se retranche pas, on repart de rien.
    expect(wheelZoom({ sum: -60, at: 1_000 }, 30, 1_010)).toEqual([{ sum: 30, at: 1_010 }, 0]);
    // Un silence : le reste du geste d'avant ne compte plus.
    expect(wheelZoom({ sum: -60, at: 1_000 }, -30, 1_000 + WHEEL_REST_MS + 1)).toEqual([{ sum: -30, at: 1_401 }, 0]);
    expect(wheelZoom({ sum: -60, at: 1_000 }, -30, 1_000 + WHEEL_REST_MS)).toEqual([{ sum: 0, at: 1_400 }, 1]);
  });

  it("un cran vaut un palier à toute taille de l'affichage : la page le reçoit en points qui rapetissent quand elle grandit", () => {
    // Ce que la fenêtre de Windows remet à la page pour un cran de la vraie molette, relevé palier par palier.
    const seen: [number, number][] = [[50, 200], [67, 149.25], [75, 133.33], [80, 125], [90, 111.11], [100, 100], [110, 90.91], [125, 80], [150, 66.67], [175, 57.14], [200, 50]];
    for (const [zoom, delta] of seen) {
      expect(Math.abs(wheelPoints(delta, 0, zoom) - WHEEL_NOTCH)).toBeLessThan(0.5);
      expect(wheelZoom(WHEEL_IDLE, wheelPoints(-delta, 0, zoom), 1_000)[1]).toBe(1);
      expect(wheelZoom(WHEEL_IDLE, wheelPoints(delta, 0, zoom), 1_000)[1]).toBe(-1);
    }
    // Comptés tels quels, ces crans ne faisaient plus un palier quand l'affichage est grand : 50 points à 200 %.
    expect(wheelZoom(WHEEL_IDLE, wheelPoints(-50, 0), 1_000)[1]).toBe(0);
    // Un cran qui suit de près le précédent est encore compté à la taille d'avant — la fenêtre n'a pas fini de dire
    // la nouvelle. Entre deux paliers voisins, l'écart est d'un quart au plus : il reste un palier.
    const steps = [50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200];
    for (let i = 0; i + 1 < steps.length; i++) {
      const [low, high] = [steps[i]!, steps[i + 1]!];
      // La page est déjà plus grande, la fenêtre dit encore la taille d'avant ; puis l'inverse, en redescendant.
      expect(wheelZoom(WHEEL_IDLE, wheelPoints(-(100 * 100) / high, 0, low), 1_000)[1]).toBe(1);
      expect(wheelZoom(WHEEL_IDLE, wheelPoints((100 * 100) / low, 0, high), 1_000)[1]).toBe(-1);
      expect(wheelZoom(WHEEL_IDLE, wheelPoints((100 * 100) / high, 0, low), 1_000)[1]).toBe(-1);
    }
    // Sans taille dite, ou à 100 % : les points tels quels.
    expect(wheelPoints(-100, 0)).toBe(-100);
    expect(wheelPoints(-100, 0, 100)).toBe(-100);
  });

  it("lit ce que la molette a tourné quelle que soit l'unité : trois lignes, ou une page, valent un cran", () => {
    expect(wheelPoints(-100, 0)).toBe(-100);
    expect(wheelPoints(-3, 1)).toBe(-WHEEL_NOTCH);
    expect(wheelPoints(1, 2)).toBe(WHEEL_NOTCH);
  });

  it("sous Linux, c'est la fenêtre qui lit la molette, par la même règle dans l'unité de GDK", () => {
    // Un cran y vaut 1 : la marge d'un palier et le silence qui finit un geste sont ceux de la page sous Windows.
    const coque = read("bureau/src-tauri/src/apparence.rs");
    expect(coque).toContain(`pub const MOLETTE_PALIER: f64 = ${WHEEL_STEP / WHEEL_NOTCH};`);
    expect(coque).toContain(`pub const MOLETTE_REPOS: u64 = ${WHEEL_REST_MS};`);
    // La molette dite par la page reste celle de Windows : la coque de Linux ne l'attend pas.
    const main = read("bureau/src-tauri/src/main.rs");
    expect(main).toMatch(/#\[cfg\(windows\)\]\n\s+\("molette", _, _\) => \{/);
  });

  it("sous Linux, là où le moteur se passe d'accélération, la coque retire le fondu — et le flux joue cet état", () => {
    // La coque se règle sur ce que le moteur dit lui-même, à chaque fenêtre qu'elle crée, et ne touche à rien ailleurs.
    const shell = read("bureau/src-tauri/src/linux.rs");
    expect(shell).toMatch(/pub fn fenetre_prete\(app: &AppHandle, fenetre: &WebviewWindow\) \{\n {4}sans_geste\(fenetre\);\n {4}sans_fondu\(app, fenetre\);\n/);
    expect(shell).toContain("let sans = reglages.hardware_acceleration_policy() == HardwareAccelerationPolicy::Never;");
    expect(shell).toMatch(/if !sans \{\n\s+return;\n\s+\}\n\s+let au_moteur = couper_au_moteur\(&reglages\);/);
    // Les deux retraits : ce que le moteur nomme, et l'entrée du fondu au début de chaque document, dans tout cadre.
    expect(shell).toContain("if apparence::est_un_fondu(&nom) {\n                webkit_settings_set_feature_enabled(tenus, fonction, 0);");
    expect(shell).toContain("UserScript::new(apparence::SANS_FONDU, UserContentInjectedFrames::AllFrames, UserScriptInjectionTime::Start, &[], &[])");
    expect(read("bureau/src-tauri/src/apparence.rs")).toContain('pub const SANS_FONDU: &str = "try { delete Document.prototype.startViewTransition; } catch (_) {}";');
    // La page demande si le fondu existe avant de s'en servir : c'est ce qui la fait changer d'écran sans lui.
    expect(read("src/client/passage.ts")).toContain('!("startViewTransition" in document)');
    // Aucune machine d'essai ne porte la carte qui mène là : l'essai y mène par le réglage que le moteur lit, et
    // exige qu'il s'en passe pour de bon.
    const trial = read("bureau/essais/fenetre.mjs");
    expect(trial).toContain('...(NO_GPU ? { WEBKIT_DISABLE_COMPOSITING_MODE: "1" } : {})');
    expect(trial).toContain('if (NO_GPU) check(main?.acceleree === false,');
    expect(read("bureau/src-tauri/src/recette.rs")).toContain('"acceleree": acceleree() })');
    // Le flux le joue sur la coque compilée et sur le fichier, et chaque bilan le compte.
    const flow = read(".github/workflows/bureau-linux.yml");
    const played = '--seulement "ouverture,premier usage,fondu" --sans-acceleration\n';
    expect(flow).toContain(`--appli bureau/src-tauri/target/debug/pecule --ressources bureau/src-tauri/ressources --captures "$RUNNER_TEMP/captures/fenetre-sans-acceleration" ${played}`);
    expect(flow).toContain(`--appli "$FICHIER" --captures "$RUNNER_TEMP/captures/fenetre-sans-acceleration" ${played}`);
    expect(flow.split(" · sans accélération : ${{ steps.sans_acceleration.outcome }}").length).toBe(3);
  });

  it("n'écoute que dans la fenêtre de Windows, et dit le palier sans navigation", () => {
    const page = read("src/client/shellWheel.ts");
    expect(page).toContain('if (!isShellAgent(navigator.userAgent) || shellSystem(navigator.userAgent) !== "windows") return;');
    expect(page).toContain('shellNote("molette", { v: step > 0 ? "plus" : "moins" })');
    expect(page).not.toContain("shellAction");
    // Sans « Ctrl », la molette fait défiler : la page n'y touche pas.
    expect(page).toContain("if (!event.ctrlKey) return;");
    // Un cran se compte à la taille que la fenêtre a dite à la page.
    expect(page).toContain("wheelPoints(event.deltaY, event.deltaMode, zoom)");
    expect(page).toContain("shownZoom(document.documentElement.dataset[ZOOM_DATASET])");
  });
});

describe("allure de la fenêtre, sous Windows", () => {
  it("lit l'allure que la fenêtre écrit sur la page, et rien d'autre", () => {
    for (const worn of ["auto", "clair", "sombre"] as const) expect(shownWindowTheme(worn)).toBe(worn);
    // Rien d'écrit — le Mac, un navigateur, une fenêtre d'avant — : rien ne lui est demandé.
    for (const wrong of [undefined, "", "dark", "Sombre", "sombre "]) expect(shownWindowTheme(wrong)).toBeNull();
  });
  it("demande à la fenêtre le clair ou le sombre de Pécule, et celle du système quand Pécule le suit", () => {
    expect(wantedWindowTheme(false, "auto")).toBe("auto");
    expect(wantedWindowTheme(false, "clair")).toBe("clair");
    expect(wantedWindowTheme(false, "sombre")).toBe("sombre");
    // Un style qui impose le sombre l'emporte sur le réglage du membre, comme à l'écran (`darkFor`).
    for (const pref of ["auto", "clair", "sombre"] as const) {
      expect(wantedWindowTheme(true, pref)).toBe("sombre");
      for (const deviceDark of [false, true]) {
        const wanted = wantedWindowTheme(styleOf("neon").scheme === "sombre", pref);
        expect(wanted === "sombre", `${pref} ${deviceDark}`).toBe(darkFor("neon", pref, deviceDark));
      }
    }
    // Hors d'un tel style, la fenêtre et l'écran disent la même chose, que l'appareil soit clair ou sombre.
    for (const pref of ["clair", "sombre"] as const) for (const deviceDark of [false, true]) expect(wantedWindowTheme(false, pref) === "sombre").toBe(darkFor("papier", pref, deviceDark));
  });
  it("le dit sans geste, par une demande de fenêtre, et seulement à une fenêtre qui a écrit la sienne", () => {
    const page = read("src/client/shellTheme.ts");
    expect(page).toContain('shellNote("allure", { v: wants })');
    expect(page).toContain("has !== null && has !== wants");
    expect(page).not.toContain("shellAction");
    // À la racine de l'appli : l'écran de connexion et la présentation de bienvenue la disent aussi.
    expect(read("src/client/app.tsx")).toContain("useShellWindowTheme();");
    // Et c'est à la racine que le thème « auto » suit le système : rendue à l'allure du système, la fenêtre fait
    // changer celle que la page lit — l'écran de connexion d'un autre Pécule ne reste pas à celle d'avant. Ni la
    // coquille ni la présentation ne le font plus de leur côté : un écran hors d'elles serait oublié.
    expect(read("src/client/app.tsx")).toMatch(/function App\(\) \{[^}]*\buseTheme\(\);/);
    for (const file of ["src/client/components/Layout.tsx", "src/client/pages/Onboarding.tsx"]) expect(read(file), file).not.toContain("useTheme()");
    // La coque : elle l'écrit sur chaque page de Pécule, la lit parmi ce qui se dit sans geste, et la garde.
    const shell = read("bureau/src-tauri/src/main.rs");
    expect(shell).toContain("let _ = window.eval(ALLURE.lock().unwrap().dire());");
    expect(shell).toContain('("allure", _, _) => {');
    expect(read("bureau/src-tauri/src/apparence.rs")).toContain("dataset.peculeAllure = '{}'; window.dispatchEvent(new Event('pecule-allure'));");
  });
});

describe("taille de l'affichage", () => {
  it("lit ce que la fenêtre a écrit sur la page, et vaut 100 sans cela", () => {
    expect(shownZoom("75")).toBe(75);
    expect(shownZoom("110")).toBe(110);
    expect(shownZoom(undefined)).toBe(100);
    for (const wrong of ["", "grand", "0", "-75", "100000"]) expect(shownZoom(wrong)).toBe(100);
  });
  it("propose la taille réelle parmi ses choix", () => {
    expect(ZOOM_LEVELS).toContain(100);
    expect([...ZOOM_LEVELS]).toEqual([...ZOOM_LEVELS].sort((a, b) => a - b));
  });
});

describe("dossier des données", () => {
  it("accepte un dossier vide, le nôtre, ou qui ne porte que ce que la fenêtre y garde", () => {
    expect(foreignEntries([])).toEqual([]);
    expect(foreignEntries([".DS_Store", "fenetre.json", "journaux"])).toEqual([]);
    // Sous Windows, la fenêtre y pose aussi son verrou et son annonce, avant que le superviseur regarde le dossier.
    expect(foreignEntries(["fenetre.json", "instance.json", "instance.verrou", "journaux"])).toEqual([]);
    expect(foreignEntries(["reglages", "base", "sauvegardes", "notes.txt"])).toEqual([]);
  });
  it("refuse un dossier qui porte autre chose", () => {
    expect(foreignEntries(["fenetre.json", "Photos", "notes.txt"])).toEqual(["Photos", "notes.txt"]);
  });
});

describe("fenêtre de l'appli ouverte sur un Pécule en ligne", () => {
  it("se reconnaît à ce qu'elle annonce, et à rien d'autre", () => {
    expect(isShellAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) PeculeBureau/1.69.0")).toBe(true);
    for (const other of [undefined, null, "", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15", "NonPeculeBureau/1.0", "PeculeBureau"]) expect(isShellAgent(other)).toBe(false);
  });

  it("lit le système de la fenêtre dans ce qu'elle annonce : Windows, Linux, sinon un Mac", () => {
    // Les trois annonces de la coque, telles que ses essais les fixent (bureau/src-tauri/src/apparence.rs).
    expect(shellSystem("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0 PeculeBureau/1.102.0")).toBe("windows");
    expect(shellSystem("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) PeculeBureau/1.102.0")).toBe("mac");
    expect(shellSystem("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko) PeculeBureau/1.102.0")).toBe("linux");
    for (const other of [undefined, null, "", "PeculeBureau/1.102.0 Windows", "PeculeBureau/1.102.0 Linux"]) expect(shellSystem(other)).toBe("mac");
    // L'annonce que la coque écrit est celle que ses essais fixent : les deux fichiers disent la même.
    const coque = read("bureau/src-tauri/src/apparence.rs");
    expect(coque).toContain('"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko) PeculeBureau/1.102.0"');
    // La barre de menus est dans la fenêtre sous Windows et sous Linux : c'est ce qui décide du menu qu'un texte nomme.
    expect(SHELL_SYSTEMS.map((system) => [system, barInWindow(system)])).toEqual([["mac", false], ["windows", true], ["linux", true]]);
  });

  it("lit la version de la fenêtre qui s'annonce, pour ne lui demander que ce qu'elle sait faire", () => {
    const agent = (version: string) => `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) PeculeBureau/${version}`;
    expect(shellVersion(agent("1.73.0"))).toBe("1.73.0");
    for (const other of [undefined, null, "", "Mozilla/5.0 Safari/605.1.15", "PeculeBureau/1.73", "PeculeBureau/1.73.0beta", "NonPeculeBureau/1.73.0"]) expect(shellVersion(other)).toBeNull();
    expect(shellAtLeast(agent("1.73.0"), "1.73.0")).toBe(true);
    expect(shellAtLeast(agent("1.100.2"), "1.73.0")).toBe(true);
    expect(shellAtLeast(agent("2.0.0"), "1.73.0")).toBe(true);
    expect(shellAtLeast(agent("1.72.9"), "1.73.0")).toBe(false);
    expect(shellAtLeast(agent("1.9.0"), "1.73.0")).toBe(false);
    // Un navigateur, ou une version mal écrite : rien n'est demandé à une fenêtre qu'on ne connaît pas.
    expect(shellAtLeast("Mozilla/5.0 Safari/605.1.15", "1.73.0")).toBe(false);
    expect(shellAtLeast(agent("1.73.0"), "1.73")).toBe(false);
  });
  it("lit ce que le menu de l'appli de bureau demande, et rien d'autre", () => {
    expect(shellMenuCommand("recherche")).toEqual({ name: "recherche", path: "" });
    expect(shellMenuCommand("assistant-plein")).toEqual({ name: "assistant-plein", path: "" });
    expect(shellMenuCommand("aller:/budget")).toEqual({ name: "aller", path: "/budget" });
    expect(shellMenuCommand("aller:/reglages/comptes?c=banque#x")).toEqual({ name: "aller", path: "/reglages/comptes?c=banque#x" });
    expect(shellMenuCommand("aller:/")).toEqual({ name: "aller", path: "/" });
    // Seul « aller » porte un chemin, toujours ; et un chemin de Pécule, pas une autre adresse.
    for (const other of ["aller", "aller:", "recherche:/budget", "aller:budget", "aller://ailleurs.exemple", "aller:/\\ailleurs.exemple", "aller:https://ailleurs.exemple", "aller:/a b", "quitter", "", "Recherche"])
      expect(shellMenuCommand(other), other).toBeNull();
    for (const other of [undefined, null, 3, { name: "recherche" }, ["recherche"]]) expect(shellMenuCommand(other)).toBeNull();
    // Les gestes du menu « Fichier » : une opération à saisir, une conversation neuve, la synchronisation, un
    // document à déposer.
    for (const geste of ["operation", "conversation", "synchroniser", "depot"]) expect(shellMenuCommand(geste)).toEqual({ name: geste, path: "" });
    // Imprimer est le geste de la fenêtre : rien n'en est demandé à la page.
    expect(shellMenuCommand("imprimer")).toBeNull();
    // La coque demande à la page les mêmes gestes, plus les deux qu'elle lui dit comme un écran à ouvrir.
    const rules = read("bureau/src-tauri/src/menus.rs");
    const list = (name: string) => [...(new RegExp(`pub const ${name}: \\[&str; \\d+\\] = \\[([^\\]]*)\\];`).exec(rules)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    expect(list("A_LA_PAGE")).toEqual(["reglages", "manuel", ...SHELL_MENU_COMMANDS.filter((c) => c !== "aller")]);
    expect(list("QUE_LA_PAGE_NOMME")).toEqual([...SHELL_MENU_NAMED]);
  });
  it("nomme à la fenêtre les gestes du menu que la page sait faire chez ce foyer", () => {
    expect(shellMenuGestures({ manual: true })).toBe("operation,conversation,synchroniser,depot");
    // Aucun compte tenu à la main : « Nouvelle opération… » ne mènerait nulle part, elle n'est pas nommée.
    expect(shellMenuGestures({ manual: false })).toBe("conversation,synchroniser,depot");
    // Chacun a quelqu'un qui le retient dans la coquille, sans quoi la fenêtre proposerait un élément qui ne fait rien.
    const shell = read("src/client/components/Layout.tsx");
    for (const geste of SHELL_MENU_NAMED) expect(shell, geste).toMatch(new RegExp(`\\n    ${geste}: `));
    // La page d'un Pécule d'avant ces gestes ne nomme rien : la coque n'en offre alors aucun.
    expect(read("bureau/src-tauri/src/main.rs")).toContain('if *ou == coque.origine() { retires.clone() } else { menus::retires("", "", &ecrans) }');
  });
  it("ne dit rien à la fenêtre par une navigation sans geste de la personne : par une demande de fenêtre", () => {
    // Une navigation, même refusée par la coque, chasse celle que la fenêtre a en cours : dite ainsi au montage de la
    // coquille, la liste des écrans faisait perdre un chargement de page demandé au même instant.
    const page = read("src/client/desktop.ts");
    const note = /export function shellNote\([^]*?\n}\n/.exec(page)?.[0] ?? "";
    expect(note).toContain("shellAtLeast(navigator.userAgent, SHELL_NOTE_SINCE)) window.open(address)");
    // Ce qui se dit au montage d'un écran ou à l'arrivée d'une donnée — les écrans du foyer, le logo choisi — passe
    // par là, et `shellAction` ne sait plus dire les écrans du foyer.
    expect(read("src/client/shellMenu.ts")).toContain('shellNote("menu", { sans, avec })');
    expect(read("src/client/shellMenu.ts")).not.toContain("shellAction");
    expect(read("src/client/components/LogoSettings.tsx")).toContain('shellNote("icone", { id: dock })');
    expect(/export function shellAction\(action: ([^,]*),/.exec(page)?.[1]).not.toContain('"menu"');
    // La pastille de l'icône : le nombre de lignes de « À traiter », dit à l'arrivée de la liste.
    expect(read("src/client/shellBadge.ts")).toContain('shellNote("pastille", { n: count })');
    expect(read("src/client/shellBadge.ts")).not.toContain("shellAction");
    expect(/export function shellAction\(action: ([^,]*),/.exec(page)?.[1]).not.toContain('"pastille"');
    // Le menu ne suit les écrans du foyer que dans une fenêtre qui lit une demande de fenêtre.
    expect(shellAtLeast(`PeculeBureau/${SHELL_MENU_SINCE}`, SHELL_NOTE_SINCE)).toBe(true);
    // La coque : elle ne lit ainsi que ce qui se dit sans geste, et la relève des notifications revient de même.
    const shell = read("bureau/src-tauri/src/main.rs");
    expect(shell).toContain('["menu", "icone", "pastille", "allure", "molette"].into_iter().find(|nom| adresse.host_str() == Some(nom))');
    expect(shell).toContain("if let Some(quoi) = dit_sans_geste(&url) {");
    expect(read("bureau/src-tauri/src/notifications.rs")).toContain('const RENDRE: &str = "window.open";');
  });

  it("dit à la fenêtre le nombre de lignes de « À traiter » : zéro si la pastille est coupée, rien tant qu'il n'y a rien à dire", () => {
    expect(badgeCount(true, true, [1, 2, 3])).toBe(3);
    expect(badgeCount(true, true, [])).toBe(0);
    // La liste n'est pas encore arrivée : dire zéro ferait clignoter la pastille à chaque page rechargée.
    expect(badgeCount(true, true, undefined)).toBeNull();
    // Coupée par le membre : elle s'efface, liste arrivée ou non.
    expect(badgeCount(true, false, [1, 2])).toBe(0);
    expect(badgeCount(true, false, undefined)).toBe(0);
    // Une fenêtre qui ne sait pas porter de pastille (un navigateur, une appli d'avant) : rien ne lui est dit.
    expect(badgeCount(false, true, [1])).toBeNull();
    // La fenêtre donne le rythme : la liste est relue quand elle a cinq minutes, pas avant — ni tant qu'elle arrive.
    const readAt = 1_000_000;
    expect(badgeStale(readAt, readAt + BADGE_REFRESH_MS - 1)).toBe(false);
    expect(badgeStale(readAt, readAt + BADGE_REFRESH_MS)).toBe(true);
    expect(badgeStale(undefined, readAt)).toBe(false);
    expect(badgeStale(0, readAt)).toBe(false);
    // Pas par un minuteur de la page : fenêtre fermée, le système les ralentit.
    expect(read("src/client/shellBadge.ts")).not.toContain("refetchInterval");
    // Une page qui arrive relit sa liste, même gardée à l'instant sur l'appareil : recharger rend un nombre à jour.
    expect(read("src/client/shellBadge.ts")).toContain("if (on) void qc.refetchQueries({ queryKey: KEY_ATTENTION }, { cancelRefetch: false });");
    // La page ne dit rien tant que la fenêtre n'a pas écrit qu'elle sait la porter.
    expect(read("src/client/desktop.ts")).toContain('document.documentElement.dataset.peculePastille === "1"');
    expect(read("bureau/src-tauri/src/apparence.rs")).toContain("document.documentElement.dataset.peculePastille = '1'; window.dispatchEvent(new Event('pecule-pastille'));");
  });

  it("ne rouvre la fenêtre que sur un écran de la coquille : les pages hors d'elle ne se gardent pas", () => {
    // Dans `app.tsx`, une route écrite par son chemin entier est hors de la coquille (connexion, pages publiques,
    // présentation de bienvenue) ; celles de la coquille sont relatives.
    const outside = [...read("src/client/app.tsx").matchAll(/<Route\s+path="(\/[^"]*)"/g)].map((m) => m[1]);
    expect(outside).toContain("/connexion");
    expect(outside).toContain("/bienvenue");
    const kept = /pub const SANS_RETOUR: \[&str; \d+\] = \[([^\]]*)\];/.exec(read("bureau/src-tauri/src/lieu.rs"))?.[1] ?? "";
    expect([...kept.matchAll(/"([^"]+)"/g)].map((m) => m[1]).sort()).toEqual(["/api", ...outside].sort());
  });

  it("ne propose l'ouverture avec la session que si la fenêtre dit où en est le système", () => {
    const page = read("src/client/desktop.ts");
    // Les trois mots que la coque écrit, et rien quand le système ne le permet pas.
    expect(page).toContain('const SHELL_LOGINS: readonly ShellLogin[] = ["oui", "non", "a-approuver"];');
    const shell = read("bureau/src-tauri/src/ouverture.rs");
    for (const mot of ["oui", "non", "a-approuver"]) expect(shell).toContain(`Some("${mot}")`);
    expect(shell).toContain('"delete document.documentElement.dataset.peculeOuverture;"');
    // C'est un geste de la personne : une navigation, jamais une demande de fenêtre.
    expect(/export function shellAction\(action: ([^,]*),/.exec(page)?.[1]).toContain('"ouverture"');
    expect(/export function shellNote\(action: ([^,]*),/.exec(page)?.[1]).not.toContain('"ouverture"');
  });

  it("sous Linux, ne propose l'entrée au menu des applications que si la fenêtre dit où en est le compte", () => {
    const page = read("src/client/desktop.ts");
    const shell = read("bureau/src-tauri/src/inscription.rs");
    // Les deux mots que la coque écrit, sous le nom que la page lit, et rien quand il n'y a rien à régler.
    expect(page).toContain('const said = document.documentElement.dataset.peculeInscription;\n  return said === "oui" || said === "non" ? said : null;');
    expect(page).toContain('const SHELL_MENU_ENTRY_EVENT = "pecule-inscription";');
    for (const mot of ["oui", "non"]) expect(shell).toContain(`Some("${mot}")`);
    expect(shell).toContain("document.documentElement.dataset.peculeInscription = '{mot}';");
    expect(shell).toContain('"delete document.documentElement.dataset.peculeInscription;"');
    expect(shell).toContain("window.dispatchEvent(new Event('pecule-inscription'));");
    // C'est un geste de la personne : une navigation, jamais une demande de fenêtre — et la coque n'y lit que ces mots.
    expect(/export function shellAction\(action: ([^,]*),/.exec(page)?.[1]).toContain('"inscription"');
    expect(/export function shellNote\(action: ([^,]*),/.exec(page)?.[1]).not.toContain('"inscription"');
    expect(read("src/client/pages/Settings.tsx")).toContain('shellAction("inscription", { geste: on ? "oui" : "non" })');
    const main = read("bureau/src-tauri/src/main.rs");
    expect(main).toContain('("inscription", _, _) => inscription::demander(&app, &geste),');
    // « --desinscrire » ne se lit pas d'un lancement qui porte une adresse : n'importe quel site peut en faire ouvrir une.
    expect(main).toContain('if !par_adresse && arguments().any(|a| a == "--desinscrire") {');
    // Les essais n'écrivent dans un compte que si on le leur dit, et le flux les joue dans un compte fait pour eux.
    expect(shell).toContain('const REELLE: &str = "PECULE_INSCRIPTION_REELLE";');
    const trial = read("bureau/essais/appimage.mjs");
    expect(trial).toContain('PECULE_INSCRIPTION_REELLE: "1"');
    for (const dossier of ["XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME"]) expect(trial).toContain(`${dossier}: path.join(account, `);
    const flow = read(".github/workflows/bureau-linux.yml");
    expect(flow).toMatch(/\n {10}PECULE_COMPTE_A_L_ESSAI: "1"\n {8}run: \|\n {10}compte="\$\(mktemp -d\)"\n/);
    expect(flow).toContain('XDG_DATA_HOME="$compte/donnees" XDG_CONFIG_HOME="$compte/reglages" cargo test --locked --manifest-path bureau/src-tauri/Cargo.toml -- --ignored inscrit_et_retire\n');
    expect(shell).toContain("fn inscrit_et_retire_l_appli_dans_un_compte_a_l_essai() {");
    // L'essai du fichier lit de dehors ce que le bureau tient du compte : la machine reçoit « gio ».
    expect(flow).toMatch(/apt-get install [^\n]* libglib2\.0-bin\n/);
    expect(trial).toContain('spawnSync("gio", args,');
  });

  it("fait emballer le lien de la banque, comme dans l'appli de bureau elle-même", () => {
    const bank = "https://banque.exemple.invalid/accord?x=1";
    expect(bankAuthLink({}, bank)).toBe(bank);
    expect(bankAuthLink({}, bank, { shell: true })).toBe(`pecule-banque://ouvrir?vers=${encodeURIComponent(bank)}`);
    expect(bankAuthLink({ PECULE_BUREAU: "1", PECULE_BUREAU_COQUE: "1" }, bank)).toBe(`pecule-banque://ouvrir?vers=${encodeURIComponent(bank)}`);
  });
});
