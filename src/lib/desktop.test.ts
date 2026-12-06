import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { addressInfo } from "./address.ts";
import {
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
  isShellAgent,
  SHELL_MENU_SINCE,
  SHELL_NOTE_SINCE,
  shellAtLeast,
  shellMenuCommand,
  shellSystem,
  shellVersion,
  keptPort,
  lacksLibrary,
  mayRestart,
  mysqlArgs,
  mysqlInitArgs,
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
  shownZoom,
  SOCKET_PATH_MAX,
  VC_RUNTIME,
  VC_RUNTIME_URL,
  ZOOM_LEVELS,
} from "./desktop.ts";
import { isVcRuntime } from "./pe-file.ts";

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
    for (const file of [...script.matchAll(/from "\.\.\/src\/lib\/([\w-]+\.ts)"/g)].map((m) => m[1])) expect(paquet, `${file} : à copier dans l'archive`).toContain(`"${file}"`);
  });

  it("n'importe que des règles que Node lit telles quelles (syntaxe effaçable)", () => {
    for (const file of ["src/lib/desktop.ts", "src/lib/settings-file.ts"]) expect(read(file), file).not.toMatch(/^\s*(export\s+)?(enum|namespace)\s/m);
  });
});

describe("fabrication de l'appli", () => {
  type Piece = { version: string; url: string; sha256: string; racine: string; programme: string; fichiers: string[] };
  const platforms = JSON.parse(read("bureau/pieces.json")) as Record<string, Record<string, Piece>>;
  const conf = JSON.parse(read("bureau/src-tauri/tauri.conf.json")) as { identifier: string; app: { withGlobalTauri?: boolean; security: { csp: string; capabilities?: unknown[] } }; bundle: { resources: Record<string, string>; macOS: { signingIdentity: string } }; plugins: { updater: { pubkey: string; endpoints: string[]; dangerousInsecureTransportProtocol?: boolean; requireSignedVersion?: boolean } } };

  it("n'embarque que des pièces prises chez leur éditeur, en https, épinglées par leur empreinte", () => {
    // Une liste par système où l'appli tourne, nommée comme Node nomme la machine qui fabrique.
    expect(Object.keys(platforms).sort()).toEqual(["darwin-arm64", "win32-x64"]);
    const need = Number(/(\d+)/.exec((JSON.parse(read("package.json")) as { engines: { node: string } }).engines.node)?.[1]);
    for (const [platform, pieces] of Object.entries(platforms)) {
      expect(Object.keys(pieces).sort(), platform).toEqual(["mysql", "node"]);
      expect(new URL(pieces.node!.url).origin, platform).toBe("https://nodejs.org");
      expect(new URL(pieces.mysql!.url).origin, platform).toBe("https://cdn.mysql.com");
      for (const [name, p] of Object.entries(pieces)) {
        expect(p.sha256, `${platform} ${name}`).toMatch(/^[0-9a-f]{64}$/);
        expect(p.url, `${platform} ${name}`).toContain(p.version);
        expect(p.url, `${platform} ${name}`).toContain(platform.split("-")[1]!);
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

  it("embarque les mêmes versions sur Mac et sous Windows", () => {
    for (const name of ["node", "mysql"]) expect(platforms["win32-x64"]![name]!.version, name).toBe(platforms["darwin-arm64"]![name]!.version);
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
    expect(signing).toContain("needs: [bureau, windows]");
    expect(publication).toMatch(/\n  publication:\n    needs: \[signature, windows\]\n/);
    expect(publication.replace(signing, "")).not.toContain("TAURI_SIGNING_PRIVATE_KEY");
    expect(read(".github/workflows/bureau.yml")).not.toContain("TAURI_SIGNING_PRIVATE_KEY");
    // Le flux Windows essaie les mises à jour avec une clé tirée pour l'essai (bureau/essais/maj.mjs) : aucun secret.
    expect(read(".github/workflows/bureau-windows.yml")).not.toMatch(/TAURI_SIGNING_PRIVATE_KEY|secrets\./);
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
    expect(french.length).toBeGreaterThanOrEqual(28);
    for (const language of Object.keys(files)) {
      const lines = texts(language);
      // Les mêmes chaînes dans chaque langue — une chaîne absente s'afficherait vide —, chacune dans la sienne.
      expect(lines.map((line) => line[1]), language).toEqual(french);
      expect(lines.every((line) => line[2] === language.toUpperCase()), language).toBe(true);
      expect(lines.every((line) => line[3]!.trim() !== ""), language).toBe(true);
      expect(lines.find((line) => line[1] === "deleteAppData")?.[3], language).toContain("Pécule");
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
    // dans les lettres que connaît le système.
    expect(/!define PECULE_DOSSIER "([^"]+)"/.exec(hooks)?.[1]).toBe("Pecule");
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
    // Désinstallée pour de bon — pas pendant une mise à jour —, l'appli retire ses notifications du centre de
    // notifications : la demande est celle que la coque comprend, et elle part avant que ses fichiers s'en aillent.
    expect(/!macro NSIS_HOOK_PREUNINSTALL\n([\s\S]*?)!macroend/.exec(hooks)?.[1]).toMatch(/PECULE_FERMER\n\s*\$\{If\} \$UpdateMode <> 1\n[\s\S]*--oublier-notifications/);
    expect(read("bureau/src-tauri/src/main.rs")).toContain('a == "--oublier-notifications"');
    // Le modèle demande, sitôt finie une accroche d'avant — avant d'installer, avant de désinstaller —, si le
    // programme de l'appli tourne encore, et s'arrête dès qu'il y trouve quelqu'un — or Windows y compte encore un
    // instant le lancement que l'accroche vient de faire, et un de ses services ouvre ce fichier par rafales après
    // une installation : la désinstallation s'arrêtait. Ces deux accroches finissent donc par l'accalmie, et
    // l'appli n'est dite ouverte que d'un fichier tenu sans interruption.
    const macro = (name: string) => new RegExp(`!macro ${name}[^\\n]*\\n([\\s\\S]*?)!macroend`).exec(hooks)?.[1] ?? "";
    for (const hook of ["NSIS_HOOK_PREINSTALL", "NSIS_HOOK_PREUNINSTALL"]) expect(macro(hook).trimEnd().split("\n").at(-1)?.trim(), hook).toBe("!insertmacro PECULE_LIBRE");
    expect(macro("PECULE_LIBRE")).toContain("RSTRTMGR::RmGetList");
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
    for (const essai of ["bureau/essais/installateur.mjs", "bureau/essais/pages.mjs", "bureau/essais/maj.mjs"]) {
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

  it("lit le système de la fenêtre dans ce qu'elle annonce : Windows, sinon un Mac", () => {
    // Les deux annonces de la coque, telles que ses essais les fixent (bureau/src-tauri/src/apparence.rs).
    expect(shellSystem("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0 PeculeBureau/1.102.0")).toBe("windows");
    expect(shellSystem("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) PeculeBureau/1.102.0")).toBe("mac");
    for (const other of [undefined, null, "", "PeculeBureau/1.102.0 Windows"]) expect(shellSystem(other)).toBe("mac");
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
  });
  it("ne dit rien à la fenêtre par une navigation sans geste de la personne : par une demande de fenêtre", () => {
    // Une navigation, même refusée par la coque, chasse celle que la fenêtre a en cours : dite ainsi au montage de la
    // coquille, la liste des écrans faisait perdre un chargement de page demandé au même instant.
    const page = read("src/client/desktop.ts");
    const note = /export function shellNote\([^]*?\n}\n/.exec(page)?.[0] ?? "";
    expect(note).toContain("shellAtLeast(navigator.userAgent, SHELL_NOTE_SINCE)) window.open(address)");
    // Ce qui se dit au montage d'un écran ou à l'arrivée d'une donnée — les écrans du foyer, le logo choisi — passe
    // par là, et `shellAction` ne sait plus dire les écrans du foyer.
    expect(read("src/client/shellMenu.ts")).toContain('shellNote("menu", { sans: off })');
    expect(read("src/client/shellMenu.ts")).not.toContain("shellAction");
    expect(read("src/client/components/LogoSettings.tsx")).toContain('shellNote("icone", { id: dock })');
    expect(/export function shellAction\(action: ([^,]*),/.exec(page)?.[1]).not.toContain('"menu"');
    // Le menu ne suit les écrans du foyer que dans une fenêtre qui lit une demande de fenêtre.
    expect(shellAtLeast(`PeculeBureau/${SHELL_MENU_SINCE}`, SHELL_NOTE_SINCE)).toBe(true);
    // La coque : elle ne lit ainsi que ce qui se dit sans geste, et la relève des notifications revient de même.
    const shell = read("bureau/src-tauri/src/main.rs");
    expect(shell).toContain('["menu", "icone"].into_iter().find(|nom| adresse.host_str() == Some(nom))');
    expect(shell).toContain("if let Some(quoi) = dit_sans_geste(&url) {");
    expect(read("bureau/src-tauri/src/notifications.rs")).toContain('const RENDRE: &str = "window.open";');
  });

  it("fait emballer le lien de la banque, comme dans l'appli de bureau elle-même", () => {
    const bank = "https://banque.exemple.invalid/accord?x=1";
    expect(bankAuthLink({}, bank)).toBe(bank);
    expect(bankAuthLink({}, bank, { shell: true })).toBe(`pecule-banque://ouvrir?vers=${encodeURIComponent(bank)}`);
    expect(bankAuthLink({ PECULE_BUREAU: "1", PECULE_BUREAU_COQUE: "1" }, bank)).toBe(`pecule-banque://ouvrir?vers=${encodeURIComponent(bank)}`);
  });
});
