import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { IMPORT_EXTENSIONS, MAX_BATCH_FILES } from "./imports.ts";
import { atVaultList, carriesFiles, DROP_HOVER_MS, type DropEntry, dropGoesTo, droppedFiles, heldPicked, uniquePaths, VAULT_PATH } from "./deposit.ts";

const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");

describe("le dépôt d'un document d'où qu'on soit", () => {
  it("ne prend que ce qui porte des fichiers", () => {
    expect(carriesFiles(["Files"])).toBe(true);
    expect(carriesFiles(["text/uri-list", "Files"])).toBe(true);
    // Un texte, un lien, une carte du tableau de bord que l'on déplace : rien à déposer.
    for (const types of [[], ["text/plain"], ["text/uri-list", "text/html"], ["files"], null, undefined]) expect(carriesFiles(types), JSON.stringify(types)).toBe(false);
  });

  it("laisse à une zone de l'écran le fichier qu'elle a déjà pris, et remet les autres au Coffre", () => {
    expect(dropGoesTo(["Files"], false)).toBe("coffre");
    expect(dropGoesTo(["Files"], true)).toBe("zone");
    expect(dropGoesTo(["text/plain"], false)).toBeNull();
    expect(dropGoesTo(["text/plain"], true)).toBeNull();
  });

  it("attend plus longtemps que le plus lent des navigateurs avant de tenir le fichier pour sorti", () => {
    expect(DROP_HOVER_MS).toBeGreaterThan(350);
    expect(DROP_HOVER_MS).toBeLessThanOrEqual(1000);
  });

  it("ne tient pour la liste du Coffre que l'écran qui prend les fichiers", () => {
    expect(atVaultList("/documents", "")).toBe(true);
    expect(atVaultList("/documents", "?id=12&domaine=logement")).toBe(true);
    expect(atVaultList("/documents", "?vue=imports")).toBe(true);
    // Un lot qu'on relit a pris la place de la liste ; un autre écran n'est pas le Coffre.
    expect(atVaultList("/documents", "?lot=3")).toBe(false);
    expect(atVaultList("/documents/autre", "")).toBe(false);
    expect(atVaultList("/factures", "")).toBe(false);
    // Le lot ouvert remplace bien la liste, hors démonstration seulement — où l'on n'ouvre pas de lot.
    expect(read("src/client/pages/Documents.tsx")).toContain("if (lot && !demo) return <Batch ");
  });

  it("remet les fichiers à l'écran du Coffre, qui ne guette plus la fenêtre de son côté", () => {
    expect(read("src/client/app.tsx")).toContain(`path="${VAULT_PATH.slice(1)}" element={<Documents />}`);
    const coffre = read("src/client/pages/Documents.tsx");
    // Un seul endroit guette la fenêtre : deux le prendraient deux fois, ou pas du tout selon l'ordre.
    expect(coffre).not.toMatch(/addEventListener\("(drop|dragover|dragenter|dragleave)"/);
    expect(coffre).toContain("useHandedOver(");
    expect(coffre).toContain("useDropZone()");
    const coquille = read("src/client/components/Layout.tsx");
    expect(coquille).toContain("<DropAnywhere ");
    expect(coquille).toMatch(/\n    depot: /);
  });

  it("ne retient jamais le fichier qu'une zone de l'écran prend elle-même", () => {
    const partout = read("src/client/components/DropAnywhere.tsx");
    // La fenêtre est écoutée après l'écran : ce qu'une zone a retenu est déjà dit quand l'évènement y arrive.
    expect(partout).toMatch(/window\.addEventListener\("dragover", \w+\)/);
    expect(partout).toMatch(/window\.addEventListener\("drop", \w+\)/);
    expect(partout).not.toMatch(/addEventListener\("(drop|dragover)", \w+, (true|\{)/);
    expect(partout).toContain("dropGoesTo(");
  });

  it("lit un dépôt en entier, dossiers compris, sans le perdre quand une entrée ne se lit pas", async () => {
    const file = (name: string) => new File(["x"], name);
    const leaf = (name: string, readable = true): DropEntry => ({ isFile: true, isDirectory: false, name, file: (ok, ko) => (readable ? ok(file(name)) : ko(new Error("Path does not exist"))) });
    // Un dossier se lit par paquets, jusqu'au paquet vide.
    const folder = (name: string, ...packs: DropEntry[][]): DropEntry => {
      const left = [...packs];
      return { isFile: false, isDirectory: true, name, createReader: () => ({ readEntries: (ok) => ok(left.shift() ?? []) }) };
    };
    const dropped = (entries: (DropEntry | null)[], files: File[]) => {
      let read = false;
      return {
        items: entries.map((entry) => ({ webkitGetAsEntry: () => entry })),
        // Le dépôt ne se lit qu'une fois, pendant son évènement : relu plus tard, il est vide.
        get files() {
          const now = read ? [] : files;
          read = true;
          return now;
        },
      };
    };
    const paths = async (entries: (DropEntry | null)[], files: File[]) => (await droppedFiles(dropped(entries, files))).map((p) => p.path);

    expect(await paths([leaf("a.pdf"), folder("Papiers", [leaf("b.pdf"), folder("2026", [leaf("c.pdf")])], [leaf("d.pdf")])], [file("a.pdf")])).toEqual(["a.pdf", "Papiers/b.pdf", "Papiers/2026/c.pdf", "Papiers/d.pdf"]);
    // Un texte glissé avec le fichier n'est pas une entrée.
    expect(await paths([null, leaf("a.pdf")], [file("a.pdf")])).toEqual(["a.pdf"]);
    // Une entrée qui ne se lit pas : le fichier relevé pendant l'évènement, et les autres quand même.
    expect(await paths([leaf("sans-chemin.pdf", false), leaf("a.pdf")], [file("sans-chemin.pdf"), file("a.pdf")])).toEqual(["sans-chemin.pdf", "a.pdf"]);
    // Un dossier qui cesse de se lire : ce qui en a été lu est gardé.
    const broken: DropEntry = { isFile: false, isDirectory: true, name: "Casse", createReader: () => ({ readEntries: (_, ko) => ko(new Error("illisible")) }) };
    expect(await paths([folder("Papiers", [leaf("b.pdf"), broken])], [])).toEqual(["Papiers/b.pdf"]);
    // Un navigateur qui ne donne pas d'entrées : les fichiers, tels quels.
    expect(await paths([null], [file("a.pdf"), file("b.pdf")])).toEqual(["a.pdf", "b.pdf"]);
    expect(await droppedFiles({ items: [{}], files: [file("a.pdf")] })).toHaveLength(1);
    expect(await paths([], [])).toEqual([]);
  });

  it("l'appli pour Mac accepte sur son icône ce que Pécule sait lire, sans se proposer pour l'ouvrir", () => {
    const plist = read("bureau/src-tauri/Info.plist");
    const types = /<key>CFBundleDocumentTypes<\/key>\s*<array>([\s\S]*?)\n\t<\/array>/.exec(plist)?.[1] ?? "";
    const kinds = types.split("</dict>").filter((kind) => kind.includes("<dict>"));
    expect(kinds).toHaveLength(2);
    // Déposer n'est pas ouvrir : Pécule ne devient l'appli d'aucun fichier, ni dans « Ouvrir avec ».
    for (const kind of kinds) expect(/<key>LSHandlerRank<\/key>\s*<string>(\w+)<\/string>/.exec(kind)?.[1]).toBe("None");
    const listed = (kind: string, key: string) => [...(new RegExp(`<key>${key}</key>\\s*<array>([\\s\\S]*?)</array>`).exec(kind)?.[1] ?? "").matchAll(/<string>([\w.]+)<\/string>/g)].map((m) => m[1]);
    expect(listed(kinds[0]!, "CFBundleTypeExtensions")).toEqual([...IMPORT_EXTENSIONS]);
    expect(listed(kinds[1]!, "LSItemContentTypes")).toEqual(["public.folder"]);
    // Un dossier déposé n'apporte pas plus de fichiers qu'un lot n'en prend.
    expect(/pub const PLAFOND: usize = (\d+);/.exec(read("bureau/src-tauri/src/depot.rs"))?.[1]).toBe(String(MAX_BATCH_FILES));
  });

  it("ne laisse pas deux fichiers du même nom se confondre à l'envoi", () => {
    const paths = (...list: string[]) => uniquePaths(list.map((path) => ({ path }))).map((p) => p.path);
    expect(paths("a.pdf", "b.pdf")).toEqual(["a.pdf", "b.pdf"]);
    expect(paths("bulletin.pdf", "bulletin.pdf", "Bulletin.PDF")).toEqual(["bulletin.pdf", "bulletin (2).pdf", "Bulletin (3).PDF"]);
    // Le nom déjà pris par un autre fichier n'est pas repris.
    expect(paths("a.pdf", "a (2).pdf", "a.pdf")).toEqual(["a.pdf", "a (2).pdf", "a (3).pdf"]);
    // Sous leur dossier, deux fichiers du même nom sont déjà distincts ; sans extension, le rang va à la fin.
    expect(paths("2025/bulletin.pdf", "2026/bulletin.pdf", "note", "note")).toEqual(["2025/bulletin.pdf", "2026/bulletin.pdf", "note", "note (2)"]);
    // Ce qui n'a pas à changer est rendu tel quel.
    const one = { path: "a.pdf", file: 1 };
    expect(uniquePaths([one])[0]).toBe(one);
    expect(read("src/client/components/Layout.tsx")).toContain("handOver(uniquePaths(picked))");
  });

  it("tient pour des fichiers ce que la fenêtre de l'appli dit tenir, quand le moteur ne les dit pas à la page", () => {
    // Dans l'appli pour Linux, la page ne voit du glisser d'un fichier que ces types-là.
    const seen = ["text/uri-list", "text/html"];
    expect(carriesFiles(seen)).toBe(false);
    expect(carriesFiles(seen, true)).toBe(true);
    expect(carriesFiles(null, true)).toBe(true);
    expect(dropGoesTo(seen, false, true)).toBe("coffre");
    expect(dropGoesTo(seen, true, true)).toBe("zone");
    // Sans la fenêtre, rien ne change : un lien glissé n'est pas un fichier.
    expect(dropGoesTo(seen, false, false)).toBeNull();
  });

  it("rend aux fichiers tenus par la fenêtre leurs chemins, et leur nom seul au moindre doute", () => {
    const files = [{ name: "note.txt" }, { name: "a.txt" }, { name: "a.txt" }];
    const paths = (said: unknown, of = files) => heldPicked(of, said).map((one) => one.path);
    expect(paths(["note.txt", "Papiers/2026/a.txt", "Papiers/a.txt"])).toEqual(["note.txt", "Papiers/2026/a.txt", "Papiers/a.txt"]);
    expect(heldPicked(files, ["note.txt", "Papiers/2026/a.txt", "Papiers/a.txt"])[1]!.file).toBe(files[1]);
    const names = ["note.txt", "a.txt", "a.txt"];
    // Pas autant de chemins que de fichiers, un nom qui n'est pas celui du fichier, rien de dit : le nom seul.
    expect(paths(["note.txt", "Papiers/a.txt"])).toEqual(names);
    expect(paths(["note.txt", "Papiers/b.txt", "Papiers/a.txt"])).toEqual(names);
    for (const said of [undefined, null, "note.txt", {}, [1, 2, 3]]) expect(paths(said), JSON.stringify(said)).toEqual(names);
    // Un chemin qui sortirait de ce qui a été lâché n'est jamais retenu — ni pour lui, ni pour les autres.
    for (const bad of ["../a.txt", "/etc/a.txt", "Papiers//a.txt", "Papiers/./a.txt", "Papiers\\a.txt"]) expect(paths(["note.txt", bad, "Papiers/a.txt"]), bad).toEqual(names);
    expect(paths([], [])).toEqual([]);
  });

  it("toute zone qui prend un fichier glissé réclame aussi ceux que la fenêtre tient", () => {
    // Une zone qui retient le dépôt sans les réclamer ne recevrait rien dans l'appli pour Linux — et le fichier
    // lâché sur elle partirait au Coffre.
    const under = (dir: string): string[] => readdirSync(new URL(`../../${dir}`, import.meta.url), { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? under(`${dir}/${entry.name}`) : /\.tsx?$/.test(entry.name) && !entry.name.includes(".test.") ? [`${dir}/${entry.name}`] : []));
    const zones = under("src/client").filter((file) => /\bonDrop=|addEventListener\("drop"/.test(read(file)));
    expect(zones.sort()).toEqual(["src/client/components/BankGuide.tsx", "src/client/components/DropAnywhere.tsx", "src/client/pages/Assistant.tsx"]);
    for (const file of zones) {
      expect(read(file), file).toContain("claimDrop(");
      expect(read(file), file).toContain("shellHoldsFiles()");
    }
    // La coquille prend ce que personne n'a réclamé, et ne lit pas dans le dépôt ce que la fenêtre rendra.
    expect(read("src/client/components/DropAnywhere.tsx")).toContain("useDropLastResort(onFiles)");
    expect(read("src/client/components/DropAnywhere.tsx")).toContain("if (held) return;");
  });

  it("la page et la fenêtre de l'appli se disent le glisser dans les mêmes mots", () => {
    const page = read("src/client/deposit.ts");
    const coque = read("bureau/src-tauri/src/depot.rs");
    const said = (name: string) => new RegExp(`export const ${name} = "([\\w-]+)";`).exec(page)?.[1];
    expect(said("SHELL_DRAG_EVENT")).toBe("pecule-glisser");
    expect(said("SHELL_DROP_EVENT")).toBe("pecule-lacher");
    expect(coque).toContain(`new Event('${said("SHELL_DRAG_EVENT")}')`);
    expect(coque).toContain(`new CustomEvent('${said("SHELL_DROP_EVENT")}',`);
    // La marque que la fenêtre écrit sur la page est celle que la page lit.
    expect(page).toContain(`document.documentElement.dataset.peculeGlisser === "fichiers"`);
    expect(coque).toContain("document.documentElement.dataset.peculeGlisser='fichiers'");
    expect(coque).toContain("delete document.documentElement.dataset.peculeGlisser");
  });
});
