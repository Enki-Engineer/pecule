import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CONNEXION } from "../../scripts/lib/base.mjs";
import { DB_CONNECTION, pipeTarget } from "./db-connection.ts";
import { desktopDatabaseUrls, pipeName, pipePath } from "./desktop.ts";

const root = path.resolve(import.meta.dirname, "../..");

/** Les fichiers de code d'un dossier, sans ses essais. */
function sources(dir: string): string[] {
  return readdirSync(path.join(root, dir)).flatMap((name) => {
    const file = path.join(dir, name);
    if (statSync(path.join(root, file)).isDirectory()) return name === "node_modules" ? [] : sources(file);
    return /\.(ts|mjs)$/.test(name) && !/\.test\.ts$/.test(name) ? [file] : [];
  });
}

describe("connexion à la base", () => {
  it("donne au pilote l'accord dont MySQL 8 a besoin sans TLS, dans le serveur comme dans les scripts", () => {
    expect(DB_CONNECTION).toEqual({ allowPublicKeyRetrieval: true });
    expect(CONNEXION).toEqual(DB_CONNECTION);
  });

  it("n'ouvre aucune connexion par une adresse sans ce réglage", () => {
    // Une connexion ouverte sans lui marcherait tant que la base se souvient du mot de passe, puis serait refusée au
    // premier redémarrage de MySQL 8 : le défaut ne se verrait pas à l'essai.
    const opened = [...sources("src/server"), ...sources("scripts")].flatMap((file) =>
      readFileSync(path.join(root, file), "utf8")
        .split("\n")
        .filter((line) => /\b(createPool|createConnection)\(/.test(line))
        .map((line) => ({ file, line: line.trim() })),
    );
    expect(opened.length).toBeGreaterThanOrEqual(8);
    // Par un socket, le pilote n'a rien à demander au serveur ; `bySocket` (le superviseur) donne le socket, ou le
    // canal nommé de Windows avec cet accord.
    const bare = opened.filter(({ line }) => !line.includes("socketPath") && !line.includes("...bySocket(") && !line.includes("...DB_CONNECTION") && !line.includes("...CONNEXION") && !line.includes("...options"));
    expect(bare).toEqual([]);
    // Et les réglages du serveur le portent bien.
    expect(readFileSync(path.join(root, "src/server/db.ts"), "utf8")).toMatch(/const options: PoolOptions = \{\s*\.\.\.DB_CONNECTION,/);
  });

  it("sépare d'une adresse le canal nommé de l'appli de bureau pour Windows", () => {
    const pipe = pipePath(pipeName("0123456789abcdef", "aa11"));
    const urls = desktopDatabaseUrls(pipe, { DB_PASSWORD: "a/b@c d", DEMO_DB_PASSWORD: "bb22" });
    // Le canal à part, et l'adresse sans lui : mot de passe, compte et base n'ont pas bougé.
    expect(pipeTarget(urls.DATABASE_URL)).toEqual({ pipe: "\\\\.\\pipe\\pecule-0123456789ab-aa11", uri: "mysql://pecule:a%2Fb%40c%20d@localhost/pecule" });
    expect(pipeTarget(urls.DEMO_DATABASE_URL)).toEqual({ pipe, uri: "mysql://pecule_demo:bb22@localhost/pecule_demo" });
    // Les autres réglages d'une adresse restent.
    expect(pipeTarget(`${urls.DATABASE_URL}&connectTimeout=4000`)?.uri).toBe("mysql://pecule:a%2Fb%40c%20d@localhost/pecule?connectTimeout=4000");
  });

  it("laisse telle quelle une adresse qui ne désigne pas un canal nommé", () => {
    // Le socket de l'appli pour Mac, une base jointe par le réseau, une adresse illisible.
    expect(pipeTarget(desktopDatabaseUrls("/donnees/Application Support/base.sock", { DB_PASSWORD: "aa11", DEMO_DB_PASSWORD: "bb22" }).DATABASE_URL)).toBeNull();
    expect(pipeTarget("mysql://pecule:aa11@127.0.0.1:3306/pecule")).toBeNull();
    expect(pipeTarget("mysql://pecule:aa11@base/pecule?ssl=%7B%22rejectUnauthorized%22%3Atrue%7D")).toBeNull();
    expect(pipeTarget("pas une adresse")).toBeNull();
  });

  it("ouvre les deux bases du serveur par ce canal quand l'adresse en désigne un", () => {
    const db = readFileSync(path.join(root, "src/server/db.ts"), "utf8");
    expect(db).toMatch(/stream: \(\) => connect\(target\.pipe\)/);
    expect(db.match(/\.\.\.reach\(env\.(DEMO_)?DATABASE_URL\)/g)).toHaveLength(2);
  });
});
