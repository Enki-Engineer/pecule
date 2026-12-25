import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/*
 * Un texte montré à un membre se dit dans sa langue. Un refus écrit en dur part en français chez tout le monde, et
 * rien d'autre ne le voit : ni les types, ni le contrôle des dictionnaires, qui ne connaît que ce qui passe par `t`.
 * Cet essai lit les sources et refuse les formes sous lesquelles un tel texte arrive à l'écran.
 */

const files = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
    .map((f) => join(dir, f).replaceAll("\\", "/"));

/** Où une forme se trouve : « fichier : ce qui est écrit », sans les commentaires ni les passages admis. */
function found(list: string[], shape: RegExp, admitted: RegExp = /(?!)/): string[] {
  return list.flatMap((f) => {
    const source = readFileSync(f, "utf8").replace(/^\s*(\/\/|\*|\/\*).*$/gm, "");
    return [...source.matchAll(shape)].map((m) => `${f} : ${source.slice(m.index, m.index + 110).split("\n")[0]}`).filter((hit) => !admitted.test(hit));
  });
}

const server = files("src/server");
const client = files("src/client");

describe("un refus montré à l'écran", () => {
  it("lit bien les sources (sinon les contrôles qui suivent passeraient sans rien garder)", () => {
    expect(server.length).toBeGreaterThan(100);
    expect(client.length).toBeGreaterThan(100);
    expect(found(server, /new ExchangeError\(/g).length).toBeGreaterThan(10);
    expect(found(server, /new ActionError\(/g).length).toBeGreaterThan(100);
  });
  it("porte une clé de traduction : une erreur d'exchange, de blockchain, de sauvegarde passe par tk", () => {
    expect(found(server, /new (ExchangeError|SaidError|ZipError)\(\s*(?!\s|tk\()/g)).toEqual([]);
  });
  it("est traduit quand une route le lève ou le rend", () => {
    expect(found(server, /new (ActionError|EbError)\(\s*\d+,\s*["'`](?!\$\{t\()/g)).toEqual([]);
    // Le protocole MCP et OAuth parle à un programme, pas à un membre.
    expect(found(server, /\.json\(\{ error: ["'`]/g, /^src\/server\/(mcp|oauth)\.ts/)).toEqual([]);
  });
  it("n'est jamais une erreur ordinaire dans la lecture d'un exchange ou d'une blockchain", () => {
    // Admis : ce qui n'arrive que par une faute du code, et le code HTTP, repris dans une phrase traduite.
    const admitted = /chemin non autorisé|new Error\(`HTTP \$\{res\.status\}`\)|clé publique différente|Clé publique introuvable/;
    expect(found(server.filter((f) => /\/(exchanges|chains)\//.test(f)), /new Error\(\s*["'`]/g, admitted)).toEqual([]);
  });
  it("est traduit quand c'est la page qui le dit", () => {
    // Admis : un dessin qui ne se charge pas (rien n'est dit), une faute du code, et la copie, que chaque bouton dit à sa façon.
    const admitted = /^src\/client\/(components\/(ChestLogo|OpsSection)\.tsx|clipboard\.ts) /;
    expect(found(client, /new Error\(\s*["'`]/g, admitted)).toEqual([]);
  });
  it("ne laisse pas le navigateur parler à sa place : un serveur injoignable, un son illisible se disent par Pécule", () => {
    // « Failed to fetch », « Load failed » : chaque demande au serveur passe par `unreachable`, qui le dit dans la langue du membre.
    for (const f of client) {
      const source = readFileSync(f, "utf8");
      const asks = [...source.matchAll(/await fetch\(\s*["'`]\/api/g)].length;
      expect(`${f} : ${[...source.matchAll(/\.catch\(unreachable\)/g)].length}`).toBe(`${f} : ${asks}`);
    }
    expect(found(client, /\.decodeAudioData\(/g, /^src\/client\/voice\.ts /)).toEqual([]);
  });
});
