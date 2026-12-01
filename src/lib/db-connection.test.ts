import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CONNEXION } from "../../scripts/lib/base.mjs";
import { DB_CONNECTION } from "./db-connection.ts";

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
    // Par un socket, le pilote n'a rien à demander au serveur.
    const bare = opened.filter(({ line }) => !line.includes("socketPath") && !line.includes("...DB_CONNECTION") && !line.includes("...CONNEXION") && !line.includes("...options"));
    expect(bare).toEqual([]);
    // Et les réglages du serveur le portent bien.
    expect(readFileSync(path.join(root, "src/server/db.ts"), "utf8")).toMatch(/const options: PoolOptions = \{\s*\.\.\.DB_CONNECTION,/);
  });
});
