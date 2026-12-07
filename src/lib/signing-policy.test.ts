import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { installBlock, SIGNING_POLICY } from "./release-notes.ts";

/*
 * Le projet demande à SignPath Foundation de signer son installateur de Windows. Ses conditions
 * (https://signpath.org/terms) veulent une page « Code signing policy » — sous ces mots —, liée depuis la page
 * d'accueil du projet et depuis ses pages de téléchargement et de version, qui porte une mention à reprendre à la
 * lettre, dit qui écrit, relit et approuve, et ce que le programme envoie hors de la machine. Ces liens tiennent à
 * peu de chose (une ligne d'un tableau, récrite dans cinq langues) : ce test les garde.
 */
const root = new URL("../../", import.meta.url);
const read = (file: string) => readFileSync(new URL(file, root), "utf8");
const page = read(SIGNING_POLICY.page);
/** Le texte d'une page sur une ligne : une phrase attendue à la lettre peut y passer à la ligne. */
const flat = (text: string) => text.replace(/\s+/g, " ");

describe("la politique de signature", () => {
  it("porte la mention que SignPath demande, à la lettre, et ses trois parties", () => {
    expect(page.startsWith(`# ${SIGNING_POLICY.term}\n`)).toBe(true);
    expect(flat(page)).toContain("Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).");
    for (const part of ["Committers and reviewers", "Approvers", "## Privacy"]) expect(page, part).toContain(part);
    // La phrase que leurs conditions proposent, suivie de ce qui y fait exception : rien n'est passé sous silence.
    expect(flat(page)).toContain("This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it, with the exception of");
  });

  it("nomme chaque pièce que l'installateur embarque sans qu'elle soit signée par ce certificat", () => {
    const pieces = JSON.parse(read("bureau/pieces.json")) as Record<string, Record<string, unknown>>;
    const names: Record<string, string> = { node: "Node.js", mysql: "MySQL Community Server" };
    for (const piece of Object.keys(pieces["win32-x64"])) {
      expect(names[piece], `« ${piece} » : une pièce de plus se nomme dans ${SIGNING_POLICY.page}`).toBeTruthy();
      expect(page).toContain(names[piece]);
    }
    expect(page).toContain("(../bureau/pieces.json)");
  });

  it("ne renvoie qu'à des fichiers du dépôt qui existent", () => {
    const folder = new URL(SIGNING_POLICY.page, root);
    const targets = [...page.matchAll(/\]\(([^)]+)\)/g)].map((m) => m[1]).filter((t) => !/^(https?:|mailto:)/.test(t));
    expect(targets.length).toBeGreaterThan(4);
    for (const target of targets) expect(existsSync(new URL(target.split("#")[0], folder)), target).toBe(true);
  });

  it("est liée, sous ses mots, depuis chaque page d'accueil et depuis le guide de l'appli pour Windows", () => {
    const link = `[${SIGNING_POLICY.term}](${SIGNING_POLICY.page})`;
    for (const readme of ["README.md", "README.fr.md", "README.de.md", "README.it.md", "README.es.md"]) expect(read(readme), readme).toContain(link);
    expect(read("docs/guide/appli-windows.md")).toContain(`[${SIGNING_POLICY.term}](../code-signing-policy.md)`);
  });

  it("est liée depuis les notes d'une version qui porte l'appli pour Windows — celles du projet, pas celles d'une copie", () => {
    const link = `[${SIGNING_POLICY.term}](https://github.com/Enki-Engineer/pecule/blob/v1.33.0/${SIGNING_POLICY.page})`;
    expect(installBlock("1.33.0", undefined, true)).toContain(link);
    expect(installBlock("1.33.0")).not.toContain(SIGNING_POLICY.term);
    expect(installBlock("1.33.0", "Alex/Mon-Pecule", true)).not.toContain(SIGNING_POLICY.term);
  });
});
