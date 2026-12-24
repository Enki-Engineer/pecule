import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { householdChanges, INSTALL_END, INSTALL_START, installBlock, LINUX_FILES, MAC_FILES, RELEASE_FILES, releaseChanges, releaseNotes, WINDOWS_FILES } from "./release-notes.ts";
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
    expect(publication).toMatch(/\n  publication:\n(?:\s+#[^\n]*\n)*\s+needs: signature\n/);
    // … et elle attend les trois applis : ni signature ni version tant que chacune n'a pas passé ses essais.
    expect(publication).toMatch(/\n  signature:\n(?:\s+#[^\n]*\n)*\s+needs: \[bureau, bureau-2, bureau-3, windows, linux\]\n/);
  });

  it("la publication n'a que trois conditions écrites, et chacune ne dit que ce qui doit être passé", () => {
    const publication = read(".github/workflows/publication.yml");
    const bureau = read(".github/workflows/bureau.yml");
    // Quand GitHub n'a pas de machine Mac à donner, la demande est refaite ; la demande refusée n'est pas une
    // tâche passée, et GitHub saute alors tout ce qui la suit sans condition, même si la reprise a remis l'appli
    // (relevé le 11/12/2026). La signature, la version et la fiche du registre portent donc chacune la leur —
    // celles-ci, mot pour mot, et aucune autre : chacune exige ce qui la précède, une ligne retirée ou mal écrite
    // retient la version au lieu de la laisser partir.
    const conditions = (job: string) => {
      // L'en-tête d'une tâche : de son nom à ses étapes, ou à la tâche suivante pour celle qui appelle un autre flux.
      const at = publication.indexOf(`\n  ${job}:\n`);
      expect(at, job).toBeGreaterThan(0);
      const head = publication.slice(at + 1).split(/\n {4}steps:\n|\n {2}[\w-]+:\n/)[0]!;
      return [...head.matchAll(/\n    if: ([^\n]+)/g)].map((found) => found[1]);
    };
    expect(conditions("signature")).toEqual([
      "${{ !cancelled() && (needs.bureau.outputs.appli == 'true' || needs.bureau-2.outputs.appli == 'true' || needs.bureau-3.outputs.appli == 'true') && needs.windows.result == 'success' && needs.linux.result == 'success' }}",
    ]);
    expect(conditions("publication")).toEqual(["${{ !cancelled() && needs.signature.result == 'success' }}"]);
    expect(conditions("registre")).toEqual(["${{ !cancelled() && needs.publication.result == 'success' }}"]);
    for (const job of ["etiquette", "bureau", "windows", "linux"]) expect(conditions(job), job).toEqual([]);
    // Les deux reprises de la demande de machine Mac : elles ne publient rien, elles redemandent. Chacune ne part
    // que derrière une demande qui est partie et qui n'a pas eu sa machine.
    expect(conditions("bureau-2")).toEqual(["${{ !cancelled() && needs.bureau.result != 'skipped' && needs.bureau.outputs.partie != 'true' }}"]);
    expect(conditions("bureau-3")).toEqual(["${{ !cancelled() && needs.bureau-2.result != 'skipped' && needs.bureau-2.outputs.partie != 'true' }}"]);
    // Rien d'autre dans le flux ne lit ce qu'une tâche a donné : aucune étape n'est écrite « si l'appli pour Mac
    // est là », ni pour Windows, ni pour Linux. Et aucune condition ne passe outre un échec (« always() »,
    // « failure() ») ni ne se contente d'un « n'a pas échoué » (« != 'failure' »), qu'une tâche sautée satisfait.
    expect(publication.match(/needs\.[\w-]+\.[\w.]+/g)).toEqual([
      "needs.bureau.result",
      "needs.bureau.outputs.partie",
      "needs.bureau-2.result",
      "needs.bureau-2.outputs.partie",
      "needs.bureau.outputs.appli",
      "needs.bureau-2.outputs.appli",
      "needs.bureau-3.outputs.appli",
      "needs.windows.result",
      "needs.linux.result",
      "needs.signature.result",
      "needs.publication.result",
    ]);
    expect(publication).not.toMatch(/always\(\)|failure\(\)|!= 'failure'|!= 'cancelled'/);
    // L'appli pour Mac ne se lit pas au résultat d'une demande — celui d'une demande refusée n'est ni « success »
    // ni « failure » (« abandoned », relevé le 24/12/2026) : elle se lit à ce que rend l'appel qui l'a remise, vrai
    // seulement si sa demande est allée jusqu'à sa dernière étape. Le résultat d'une demande ne sert qu'à ne pas
    // redemander de machine derrière une demande qui n'est pas partie.
    expect(publication.match(/needs\.bureau(?:-\d)?\.result[^&}]*/g)).toEqual(["needs.bureau.result != 'skipped' ", "needs.bureau-2.result != 'skipped' "]);
    expect(bureau).toContain("        value: ${{ jobs.mac.outputs.remise == 'true' || jobs.mac-2.outputs.remise == 'true' || jobs.mac-3.outputs.remise == 'true' }}\n");
    expect(bureau).toContain("        value: ${{ jobs.mac.outputs.partie == 'true' || jobs.mac-2.outputs.partie == 'true' || jobs.mac-3.outputs.partie == 'true' }}\n");
  });

  it("pour une version, chaque demande de machine Mac est un appel à part du flux du Mac", () => {
    const publication = read(".github/workflows/publication.yml");
    // D'un flux appelé dont une demande a été refusée, GitHub ne rend aucune sortie (relevé le 24/12/2026 sur une
    // maquette et sur la publication de la 1.142.0) : la demande refusée ne partage donc son appel avec rien. Trois
    // appels, chacun d'une seule demande (« seule »), le deuxième derrière le premier, le troisième derrière le
    // deuxième, et la signature derrière les trois.
    const head = (job: string) => publication.slice(publication.indexOf(`\n  ${job}:\n`) + 1).split(/\n {4}steps:\n|\n {2}[\w-]+:\n/)[0]!;
    const calls = ["bureau", "bureau-2", "bureau-3"];
    for (const job of calls) expect(head(job), job).toContain("\n    uses: ./.github/workflows/bureau.yml\n    with:\n      seule: true\n");
    expect(publication.match(/uses: \.\/\.github\/workflows\/bureau\.yml\n/g)?.length).toBe(calls.length);
    expect(head("bureau")).toContain("\n    needs: etiquette\n");
    expect(head("bureau-2")).toContain("\n    needs: bureau\n");
    expect(head("bureau-3")).toContain("\n    needs: bureau-2\n");
    expect(head("signature")).toContain("\n    needs: [bureau, bureau-2, bureau-3, windows, linux]\n");
  });

  it("l'appli pour Windows n'est proposée que par une version qui la porte", () => {
    const without = installBlock("1.33.0");
    expect(without).not.toContain("Windows");
    const block = installBlock("1.33.0", undefined, { windows: true });
    expect(block).not.toContain("Linux");
    for (const name of [WINDOWS_FILES.setup, WINDOWS_FILES.sums]) expect(block).toContain(`https://github.com/Enki-Engineer/pecule/releases/download/v1.33.0/${name}`);
    const rows = block.split("\n").filter((l) => l.startsWith("|"));
    expect(rows.length).toBe(7);
    const columns = (row: string) => row.split(/(?<!\\)\|/).length;
    for (const row of rows) expect(columns(row), row).toBe(columns(rows[0]));
    expect(releaseNotes("1.33.0", changes, undefined, { windows: true })).toContain(WINDOWS_FILES.setup);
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
    // version, comme celle du Mac. Son flux a deux tâches — le socle, et l'appli fabriquée puis essayée — : pour une
    // version, le bilan de chacune, sa dernière étape, la fait échouer…
    const tasks = windows.slice(windows.indexOf("\njobs:\n") + 6).split(/\n {2}(?=\w+:\n)/).slice(1);
    expect(tasks.map((task) => task.slice(0, task.indexOf(":")))).toEqual(["socle", "appli"]);
    for (const task of tasks) {
      const bilan = task.trimEnd().split("\n      - name: ").at(-1)!;
      expect(bilan.startsWith("Bilan des essais\n        id: bilan\n        if: ${{ always() }}\n")).toBe(true);
      expect(bilan).toContain("PUBLICATION: ${{ inputs.publication == true }}");
      expect(bilan).toMatch(/\*failure\*\|\*cancelled\*\|\*skipped\*\)\n\s+if \[ "\$PUBLICATION" = "true" \]; then echo "::error::[^"]*"; exit 1; fi/);
      // … ses étapes restant souples, pour que le bilan les dise toutes — et il les dit toutes : une étape souple
      // que le bilan ne compterait pas échouerait sans retenir la version. Chacune porte donc son nom, lu au bilan
      // de sa tâche, et rien d'autre n'y passe outre un échec que l'envoi des captures, qui ne dit rien de l'appli.
      expect(task).toContain("      SOUPLE: ${{ startsWith(github.ref, 'refs/heads/bureau/') || inputs.publication == true }}\n");
      const steps = task.slice(task.indexOf("\n    steps:\n")).split(/\n {6}- /).slice(1);
      const soft = steps.filter((step) => step.includes("continue-on-error:"));
      const counted = soft.filter((step) => step.includes("continue-on-error: ${{ env.SOUPLE == 'true' }}\n"));
      expect(soft.filter((step) => !counted.includes(step)).map((step) => /name: ([^\n]+)/.exec(step)?.[1])).toEqual(task.startsWith("appli:") ? ["Captures de la recette"] : []);
      const ids = counted.map((step) => /\n {8}id: (\w+)\n/.exec(step)?.[1]);
      expect(ids.every(Boolean)).toBe(true);
      expect([...bilan.matchAll(/steps\.(\w+)\.outcome/g)].map((found) => found[1]).sort()).toEqual([...ids].sort());
      // Ce qui joue un essai ou fabrique est une de ces étapes : hors d'elles, la tâche ne fait que se préparer.
      const plain = steps.filter((step) => !soft.includes(step) && !step.startsWith("name: Bilan des essais\n"));
      expect(plain.map((step) => /^(?:uses: ([\w/-]+)@|run: (pnpm install --frozen-lockfile)$|name: (Machine et outils)\n)/.exec(step)?.slice(1).find(Boolean))).toEqual(["actions/checkout", "pnpm/action-setup", "actions/setup-node", "pnpm install --frozen-lockfile", "Machine et outils"]);
      // … au lieu de le dire par une sortie que la publication aurait à lire : il n'y a plus rien à oublier de lire.
      expect(task).not.toContain("GITHUB_OUTPUT");
      // Les deux tâches partent ensemble, chacune sur sa machine : aucune n'attend l'autre ni ne lit rien d'elle.
      expect(task).toMatch(/^\w+:\n {4}name: \w+\n {4}runs-on: windows-2025\n/);
      expect(task).not.toMatch(/\n {4}(?:needs|if):/);
      expect(task).not.toContain("download-artifact");
    }
    // L'installateur est remis par la tâche qui l'a fabriqué et essayé, une fois ses essais joués — c'est ce
    // fichier-là que la version joint : rien n'est refabriqué ailleurs, rien ne passe d'une machine à l'autre.
    const [socle, appli] = tasks as [string, string];
    expect(socle).not.toContain("upload-artifact");
    expect(socle).not.toContain("fabriquer.mjs --sans-preparer");
    const order = ["run: node bureau/fabriquer.mjs --sans-preparer\n", "run: node bureau/essais/fenetre.mjs ", "run: node bureau/essais/enligne.mjs ", "run: node bureau/essais/installateur.mjs ", "run: node bureau/essais/maj.mjs --fabriquer\n", "run: node bureau/essais/pages.mjs ", "run: node bureau/essais/maj.mjs --machine-jetable\n", "run: node bureau/essais/demenagement.mjs ", "\n          name: appli-windows\n", "\n      - name: Bilan des essais\n"].map((mark) => appli.indexOf(mark));
    expect(order.every((at) => at > 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // La recette de la fenêtre se joue sur la coque de la version : avant que l'essai des mises à jour la recompile
    // en 0.9.0 (« maj.mjs --fabriquer »), sur la même machine.
    expect(appli).toMatch(/\n          name: appli-windows\n          path: \|\n            dist\/bureau\/Pecule-windows-setup\.exe\n            dist\/bureau\/SHA256SUMS-windows\n/);
    // Ce que le socle joue : ce qui ne demande pas la coque livrée.
    for (const run of ["run: pnpm test\n", "run: node bureau/essais/cycle.mjs ", "run: node bureau/essais/parcours.mjs ", "run: node bureau/essais/mcp.mjs ", "run: cargo test --locked --manifest-path bureau/src-tauri/Cargo.toml\n"]) {
      expect(socle, run).toContain(run);
      expect(appli, run).not.toContain(run);
    }
    expect(publication).toMatch(/uses: \.\/\.github\/workflows\/bureau-windows\.yml\n\s+with:\n\s+publication: true\n/);
    // … et rien de la publication ne part sans elle : la signature attend les trois applis et exige que celle de
    // Windows soit passée, la version attend la signature, et aucune étape n'est écrite « si l'appli pour Windows
    // est là » — son résultat n'est lu qu'une fois, par la condition de la signature.
    const job = (name: string) => publication.slice(publication.indexOf(`\n  ${name}:\n`), publication.indexOf("\n    steps:", publication.indexOf(`\n  ${name}:\n`)));
    expect(job("signature")).toContain("needs: [bureau, bureau-2, bureau-3, windows, linux]");
    expect(job("signature")).toContain("needs.windows.result == 'success'");
    expect(job("publication")).toContain("needs: signature");
    expect(publication.match(/needs\.windows\./g)?.length).toBe(1);
    expect(publication).not.toContain("outputs.passe");
    expect(publication).not.toContain("$WINDOWS");
    expect(publication).toContain('node scripts/notes-de-version.mjs --etiquette "$GITHUB_REF_NAME" --windows --linux > ');
    // Les adresses que les guides donnent pour l'installer sont celles de la dernière version.
    for (const guide of ["README.md", "README.fr.md", "skills/pecule/SKILL.md"]) expect(read(guide), guide).toContain(`/releases/latest/download/${WINDOWS_FILES.setup}`);
  });

  it("l'appli pour Linux n'est proposée que par une version qui la porte", () => {
    expect(installBlock("1.33.0")).not.toContain("Linux");
    const block = installBlock("1.33.0", undefined, { windows: true, linux: true });
    for (const name of [LINUX_FILES.appimage, LINUX_FILES.sums]) expect(block).toContain(`https://github.com/Enki-Engineer/pecule/releases/download/v1.33.0/${name}`);
    // Ce qui l'annonce aux mises à jour est lu par l'appli, pas par la personne : le tableau ne le propose pas.
    expect(block).not.toContain(LINUX_FILES.manifest);
    const rows = block.split("\n").filter((l) => l.startsWith("|"));
    expect(rows.length).toBe(8);
    const columns = (row: string) => row.split(/(?<!\\)\|/).length;
    for (const row of rows) expect(columns(row), row).toBe(columns(rows[0]));
    // Chaque appli a sa ligne, dans l'ordre de leur sortie, et l'une ne tient pas à l'autre.
    expect(rows.map((row) => /^\| \*\*(Appli pour \w+)\*\*/.exec(row)?.[1]).filter(Boolean)).toEqual(["Appli pour Mac", "Appli pour Windows", "Appli pour Linux"]);
    const alone = installBlock("1.33.0", undefined, { linux: true });
    expect(alone).toContain(LINUX_FILES.appimage);
    expect(alone).not.toContain("Windows");
    expect(releaseNotes("1.33.0", changes, undefined, { linux: true })).toContain(LINUX_FILES.appimage);
    expect(releaseNotes("1.33.0", changes, undefined, { windows: true })).not.toContain(LINUX_FILES.appimage);
  });

  it("l'appli pour Linux est jointe sous les noms que l'appli et les notes attendent, et retient la version qui ne passe pas ses essais", () => {
    const publication = read(".github/workflows/publication.yml");
    const linux = read(".github/workflows/bureau-linux.yml");
    const fabriquer = read("bureau/fabriquer.mjs");
    for (const name of Object.values(LINUX_FILES)) {
      expect(publication, `${name} : à joindre à la version`).toContain(`dist/bureau/${name}`);
      expect(fabriquer, `${name} : à fabriquer`).toContain(`"${name}"`);
    }
    // Ce qui annonce la mise à jour est écrit à la signature, dans le flux de publication ; le reste vient du conteneur
    // qui fabrique, remis sous le nom que la signature et la version attendent.
    for (const name of [LINUX_FILES.appimage, LINUX_FILES.sums]) expect(linux, `${name} : à transmettre au flux de publication`).toContain(`dist/bureau/${name}`);
    expect(linux).toMatch(/\n          name: appli-linux\n          path: \|\n            dist\/bureau\/Pecule-linux-x86_64\.AppImage\n            dist\/bureau\/SHA256SUMS-linux\n/);
    for (const artefact of ["appli-linux", "appli-linux-mise-a-jour"]) expect(publication, artefact).toContain(`\n          name: ${artefact}\n`);
    expect(read("bureau/src-tauri/tauri.linux.conf.json")).toContain(`/releases/latest/download/${LINUX_FILES.manifest}`);
    // Les guides renvoient au fichier de la dernière version, et l'appli y lit ses mises à jour : une version sortie
    // sans lui laisserait ces adresses sans rien au bout. L'appli pour Linux retient donc une version, comme les deux
    // autres. Son flux a trois tâches — le socle, la fabrication, l'essai sur chaque système — : pour une version,
    // les étapes de chacune restent souples, et c'est le bilan de chacune, sa dernière étape, qui la fait échouer.
    const tasks = linux.slice(linux.indexOf("\njobs:\n") + 6).split(/\n {2}(?=\w+:\n)/).slice(1);
    expect(tasks.length).toBe(3);
    for (const task of tasks) {
      expect(task).toContain("      SOUPLE: ${{ startsWith(github.ref, 'refs/heads/bureau/') || inputs.publication == true }}\n");
      const bilan = task.trimEnd().split("\n      - name: ").at(-1)!;
      expect(bilan).toContain("PUBLICATION: ${{ inputs.publication == true }}");
      expect(bilan).toMatch(/\*failure\*\|\*cancelled\*\|\*skipped\*\)\n\s+if \[ "\$PUBLICATION" = "true" \]; then echo "::error::[^"]*"; exit 1; fi/);
    }
    expect(linux).not.toContain("GITHUB_OUTPUT");
    expect(linux).toMatch(/\non:\n  workflow_call:\n    inputs:\n(?: {6}#[^\n]*\n)* {6}publication:\n {8}type: boolean\n {8}default: false\n/);
    expect(publication).toMatch(/uses: \.\/\.github\/workflows\/bureau-linux\.yml\n\s+with:\n\s+publication: true\n/);
    // L'essai ne se joue que si le fichier est fabriqué : pour une version, la tâche qui fabrique échoue alors, et
    // l'essai, qui l'attend, ne part pas — rien n'est écrit « si l'appli pour Linux est là » dans la publication :
    // son résultat n'y est lu qu'une fois, par la condition de la signature, qui l'exige passé.
    expect(publication.match(/needs\.linux\./g)).toEqual(["needs.linux."]);
    expect(publication).toContain("needs.linux.result == 'success'");
    expect(publication).not.toContain("$LINUX");
    // Les adresses que les guides donnent pour la prendre sont celles de la dernière version.
    for (const guide of ["README.md", "README.fr.md", "skills/pecule/SKILL.md"]) expect(read(guide), guide).toContain(`/releases/latest/download/${LINUX_FILES.appimage}`);
  });

  it("une copie du projet annonce ses propres adresses", () => {
    const block = installBlock("2.0.0", "Alex/Mon-Pecule");
    expect(block).toContain("https://github.com/Alex/Mon-Pecule/releases/download/v2.0.0/compose.yaml");
    expect(block).toContain("ghcr.io/alex/mon-pecule:2.0.0");
    expect(block).not.toContain("Enki-Engineer");
    // L'installateur npm télécharge les versions du projet d'origine : une copie ne l'annonce pas.
    expect(block).not.toContain("npm create");
  });

  it("une version n'est publiée qu'une fois attestée, et son archive se refabrique à l'identique", () => {
    const publication = read(".github/workflows/publication.yml");
    const job = publication.slice(publication.indexOf("\n  publication:\n"), publication.indexOf("\n  registre:\n"));
    const at = (name: string) => {
      const index = job.indexOf(`\n      - name: ${name}\n`);
      expect(index, name).toBeGreaterThan(0);
      return index;
    };
    const proofs = ["Attestation de provenance des pièces jointes", "Attestation de provenance de l'installateur de Windows", "Attestation de provenance du fichier de Linux", "Attestation de provenance de l'image"].map(at);
    const shown = ["Étiquettes de l'image (une fois attestée)", "Version sur GitHub", "Branche stable"].map(at);
    // Le journal de Sigstore tombe en panne : le 11/12/2026, la 1.113.3 est sortie sans une attestation, les siennes
    // venant après la version. Tout ce qui se voit — étiquettes de l'image, version, branche — suit la dernière.
    expect(Math.max(...proofs)).toBeLessThan(Math.min(...shown));
    expect(shown).toEqual([...shown].sort((a, b) => a - b));
    const before = job.slice(0, Math.max(...proofs));
    for (const published of ["gh release create", "gh release upload", "git push", "imagetools create"]) expect(before, published).not.toContain(published);
    // L'image part sans étiquette, par sa seule empreinte : personne ne la tire avant qu'elle soit attestée.
    const build = job.slice(at("Image Docker (envoyée par son empreinte, sans étiquette)"), at("Attestation de provenance de l'image"));
    expect(build).toContain("push-by-digest=true");
    expect(build).not.toMatch(/\n\s+tags:/);
    expect(build).not.toMatch(/\n\s+push: true/);
    // Ses étiquettes désignent l'empreinte attestée, telle quelle, et chacune est relue au registre.
    const tags = job.slice(shown[0], shown[1]);
    expect(tags).toContain('docker buildx imagetools create "${poser[@]}" "$IMAGE@$EMPREINTE"');
    expect(tags).toContain("EMPREINTE: ${{ steps.deja.outputs.empreinte || steps.image.outputs.digest }}");
    expect(tags).toMatch(/imagetools inspect "\$etiquette"[^\n]*\n\s+\[ "\$lue" = "\$EMPREINTE" \] \|\| \{ echo "::error::/);
    expect(job.slice(proofs[3], shown[0])).toContain("subject-digest: ${{ steps.image.outputs.digest }}");
    // Une publication rejouée après la pose des étiquettes ne refait pas l'image : celle que le numéro de la version
    // désigne déjà est reprise, si ce dépôt l'a attestée pour ce commit et cette étiquette — ni reconstruite, ni
    // attestée une seconde fois. Et le numéro d'une version ne se déplace pas : l'étape des étiquettes le relit
    // avant de rien poser.
    const already = at("Image déjà au registre (une publication rejouée ne la refait pas)");
    const found = job.slice(already, at("Image Docker (envoyée par son empreinte, sans étiquette)"));
    expect(already).toBeGreaterThan(at("Nom de l'image (en minuscules)"));
    expect(found).toContain('imagetools inspect "$numero"');
    expect(found).toContain('gh attestation verify "oci://$IMAGE@$lue" --repo "$GITHUB_REPOSITORY" --source-ref "$GITHUB_REF" --source-digest "$GITHUB_SHA" > /dev/null || { echo "::error::');
    expect(found).toContain('echo "empreinte=$lue" >> "$GITHUB_OUTPUT"');
    expect(build).toContain("if: ${{ steps.deja.outputs.empreinte == '' }}");
    expect(job.slice(proofs[3], shown[0])).toContain("if: ${{ !github.event.repository.private && steps.deja.outputs.empreinte == '' }}");
    const kept = tags.indexOf('[ "$en_place" != "$EMPREINTE" ]; then\n            echo "::error::');
    expect(kept).toBeGreaterThan(0);
    expect(tags.slice(kept, tags.indexOf("imagetools create"))).toMatch(/une étiquette publiée ne se déplace pas[^\n]*\n\s+exit 1\n/);
    expect(tags).toContain('numero="$IMAGE:${GITHUB_REF_NAME#v}"');
    // Une publication rejouée atteste le fichier déjà publié : l'archive porte la date du commit, l'ordre des noms,
    // une compression sans heure — et les contrôles automatiques la fabriquent deux fois pour comparer.
    const paquet = read("scripts/paquet.mjs");
    for (const piece of ["utimesSync(path.join(out, entry), stamp, stamp)", '"--no-recursion", "--null", "-T"', "gzipSync(", 'TZ: "UTC"', '"-@"', "SOURCE_DATE_EPOCH", '"--owner=0", "--group=0", "--numeric-owner"', '"--uid", "0", "--gid", "0"']) expect(paquet, piece).toContain(piece);
    expect(paquet).not.toContain('"-czf"');
    expect(paquet).not.toMatch(/run\("zip", \[[^\]]*"-r"/);
    expect(read(".github/workflows/ci.yml")).toContain('diff dist/paquet/SHA256SUMS "$RUNNER_TEMP/paquet-encore/SHA256SUMS"');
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
