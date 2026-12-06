import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { householdChanges, INSTALL_END, INSTALL_START, installBlock, MAC_FILES, RELEASE_FILES, releaseChanges, releaseNotes, WINDOWS_FILES } from "./release-notes.ts";
import { changelogSection } from "./version.ts";

const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");

const changes = "- **Docker en une commande.** Le fichier `compose.yaml` suffit.\n- Deuxième point.";

describe("notes d'une version", () => {
  it("commencent par les formats, avec l'adresse de chaque pièce jointe de la version", () => {
    const block = installBlock("1.33.0");
    for (const name of Object.values(RELEASE_FILES)) expect(block).toContain(`https://github.com/Enki-Engineer/pecule/releases/download/v1.33.0/${name}`);
    expect(block).toContain("ghcr.io/enki-engineer/pecule:1.33.0");
    expect(block).toContain("git clone -b v1.33.0 https://github.com/Enki-Engineer/pecule.git");
    expect(block).toContain("`npm create pecule`, ou ");
    // Les guides sont ceux de la version, pas ceux du travail en cours.
    expect(block).toContain("https://github.com/Enki-Engineer/pecule/blob/v1.33.0/docs/guide/installation.md");
    expect(block.startsWith(INSTALL_START)).toBe(true);
    expect(block.endsWith(INSTALL_END)).toBe(true);
    // Un tableau Markdown : chaque ligne a le même nombre de colonnes.
    const rows = block.split("\n").filter((l) => l.startsWith("|"));
    expect(rows.length).toBe(6);
    // Une barre échappée (« \| », dans une commande) n'est pas une séparation de colonnes.
    const columns = (row: string) => row.split(/(?<!\\)\|/).length;
    for (const row of rows) expect(columns(row), row).toBe(columns(rows[0]));
    // L'appli de bureau s'installe par le script de la version, et ses empreintes sont annoncées.
    expect(block).toContain(`curl -fsSL https://github.com/Enki-Engineer/pecule/releases/download/v1.33.0/${MAC_FILES.installer} \\| sh`);
    expect(block).toContain(`releases/download/v1.33.0/${MAC_FILES.sums}`);
  });

  it("l'appli de bureau est jointe à la version sous les noms que l'appli, son script et les notes attendent", () => {
    const publication = read(".github/workflows/publication.yml");
    const bureau = read(".github/workflows/bureau.yml");
    const fabriquer = read("bureau/fabriquer.mjs");
    const installer = read("bureau/pecule-mac.sh");
    for (const name of Object.values(MAC_FILES)) {
      expect(publication, `${name} : à joindre à la version`).toContain(`dist/bureau/${name}`);
      // Ce qui annonce la mise à jour est écrit à la signature, dans le flux de publication lui-même.
      if (name !== MAC_FILES.manifest) expect(bureau, `${name} : à transmettre au flux de publication`).toContain(`dist/bureau/${name}`);
      expect(fabriquer, `${name} : à fabriquer`).toContain(`"${name}"`);
    }
    // Le script d'installation prend l'appli et ses empreintes sous ces noms ; l'appli cherche ses mises à jour sous celui-ci.
    for (const name of [MAC_FILES.app, MAC_FILES.sums]) expect(installer).toContain(name);
    expect(read("bureau/src-tauri/tauri.conf.json")).toContain(`/releases/latest/download/${MAC_FILES.manifest}`);
    // La version n'est créée qu'une fois l'appli fabriquée : une version publiée ne reçoit plus de pièce jointe.
    expect(publication).toMatch(/\n  publication:\n\s+needs: signature\n/);
    // … et elle attend les deux applis, sans condition écrite qui la ferait partir sans l'une : ni signature ni
    // version tant que chacune n'a pas passé ses essais.
    expect(publication).toMatch(/\n  signature:\n(?:\s+#[^\n]*\n)*\s+needs: \[bureau, windows\]\n/);
    expect(publication).not.toContain("needs.bureau.result");
    expect(publication).not.toContain("needs.signature.result");
  });

  it("l'appli pour Windows n'est proposée que par une version qui la porte", () => {
    const without = installBlock("1.33.0");
    expect(without).not.toContain("Windows");
    const block = installBlock("1.33.0", undefined, true);
    for (const name of [WINDOWS_FILES.setup, WINDOWS_FILES.sums]) expect(block).toContain(`https://github.com/Enki-Engineer/pecule/releases/download/v1.33.0/${name}`);
    const rows = block.split("\n").filter((l) => l.startsWith("|"));
    expect(rows.length).toBe(7);
    const columns = (row: string) => row.split(/(?<!\\)\|/).length;
    for (const row of rows) expect(columns(row), row).toBe(columns(rows[0]));
    expect(releaseNotes("1.33.0", changes, undefined, true)).toContain(WINDOWS_FILES.setup);
    expect(releaseNotes("1.33.0", changes)).not.toContain(WINDOWS_FILES.setup);
  });

  it("l'appli pour Windows est jointe sous les noms que l'appli et les notes attendent, et retient la version qui ne passe pas ses essais", () => {
    const publication = read(".github/workflows/publication.yml");
    const windows = read(".github/workflows/bureau-windows.yml");
    const fabriquer = read("bureau/fabriquer.mjs");
    for (const name of Object.values(WINDOWS_FILES)) {
      expect(publication, `${name} : à joindre à la version`).toContain(`dist/bureau/${name}`);
      expect(fabriquer, `${name} : à fabriquer`).toContain(`"${name}"`);
    }
    // Ce qui annonce la mise à jour est écrit à la signature, dans le flux de publication ; le reste vient de la machine Windows.
    for (const name of [WINDOWS_FILES.setup, WINDOWS_FILES.sums]) expect(windows, `${name} : à transmettre au flux de publication`).toContain(`dist/bureau/${name}`);
    expect(read("bureau/src-tauri/tauri.windows.conf.json")).toContain(`/releases/latest/download/${WINDOWS_FILES.manifest}`);
    // Les guides renvoient à l'installateur de la dernière version, et l'appli installée y lit ses mises à jour : une
    // version sortie sans lui laisserait ces adresses sans rien au bout. L'appli pour Windows retient donc une
    // version, comme celle du Mac — pour une version, le bilan du flux Windows fait échouer sa tâche…
    expect(windows).toContain("PUBLICATION: ${{ inputs.publication == true }}");
    expect(windows).toMatch(/\*failure\*\|\*cancelled\*\|\*skipped\*\)\n\s+if \[ "\$PUBLICATION" = "true" \]; then echo "::error::[^"]*"; exit 1; fi/);
    // … au lieu de le dire par une sortie que la publication aurait à lire : il n'y a plus rien à oublier de lire.
    expect(windows).not.toContain("GITHUB_OUTPUT");
    // … ses étapes restant souples, pour que le bilan les dise toutes…
    expect(windows).toContain("SOUPLE: ${{ startsWith(github.ref, 'refs/heads/bureau/') || inputs.publication == true }}");
    expect(publication).toMatch(/uses: \.\/\.github\/workflows\/bureau-windows\.yml\n\s+with:\n\s+publication: true\n/);
    // … et rien de la publication ne part sans elle : la signature attend les deux applis, sans condition qui la
    // laisserait passer, la version attend la signature, et aucune étape n'est écrite « si l'appli pour Windows est là ».
    const job = (name: string) => publication.slice(publication.indexOf(`\n  ${name}:\n`), publication.indexOf("\n    steps:", publication.indexOf(`\n  ${name}:\n`)));
    expect(job("signature")).toContain("needs: [bureau, windows]");
    expect(job("signature")).not.toMatch(/\n    if:/);
    expect(job("publication")).toContain("needs: signature");
    expect(job("publication")).not.toMatch(/\n    if:/);
    expect(publication).not.toContain("outputs.passe");
    expect(publication).not.toContain("$WINDOWS");
    expect(publication).toContain('node scripts/notes-de-version.mjs --etiquette "$GITHUB_REF_NAME" --windows');
    // Les adresses que les guides donnent pour l'installer sont celles de la dernière version.
    for (const guide of ["README.md", "README.fr.md", "skills/pecule/SKILL.md"]) expect(read(guide), guide).toContain(`/releases/latest/download/${WINDOWS_FILES.setup}`);
  });

  it("une copie du projet annonce ses propres adresses", () => {
    const block = installBlock("2.0.0", "Alex/Mon-Pecule");
    expect(block).toContain("https://github.com/Alex/Mon-Pecule/releases/download/v2.0.0/compose.yaml");
    expect(block).toContain("ghcr.io/alex/mon-pecule:2.0.0");
    expect(block).not.toContain("Enki-Engineer");
    // L'installateur npm télécharge les versions du projet d'origine : une copie ne l'annonce pas.
    expect(block).not.toContain("npm create");
  });

  it("l'appli n'en garde que ce qui change", () => {
    const notes = releaseNotes("1.33.0", changes);
    expect(notes.startsWith(INSTALL_START)).toBe(true);
    expect(notes).toContain("## Ce qui change");
    expect(releaseChanges(notes)).toBe(changes);
    // Des notes écrites à la main, ou d'avant ce tableau, sont gardées telles quelles.
    expect(releaseChanges(`  ${changes}\n`)).toBe(changes);
    expect(releaseChanges("")).toBe("");
  });

  it("un repère de fin perdu ne vide pas les notes", () => {
    const broken = `${INSTALL_START}\ntableau\n\n${changes}`;
    expect(releaseChanges(broken)).toContain("Deuxième point.");
    expect(releaseChanges(broken)).not.toContain(INSTALL_START);
  });
});

describe("ce qu'une version a changé pour le foyer", () => {
  it("laisse de côté le paragraphe écrit pour qui modifie le code", () => {
    const notes = "Les mises à jour ont leur écran.\n\n- **Réglages → Mises à jour.** Trois blocs.\n\nPour qui modifie le code : groupe `mises-a-jour`\n(`pages/Settings.tsx`).";
    expect(householdChanges(notes)).toBe("Les mises à jour ont leur écran.\n\n- **Réglages → Mises à jour.** Trois blocs.");
  });

  it("rend les notes entières quand elles n'ont pas ce paragraphe", () => {
    expect(householdChanges("Une seule ligne.\n")).toBe("Une seule ligne.");
    expect(householdChanges("")).toBe("");
  });

  it("vaut pour la version en cours du journal des versions", () => {
    const version = JSON.parse(read("package.json")).version as string;
    const section = changelogSection(read("CHANGELOG.md"), version);
    expect(section).toBeTruthy();
    const kept = householdChanges(section!);
    expect(kept.length).toBeGreaterThan(40);
    expect(kept).not.toMatch(/Pour qui modifie le code/);
  });
});
