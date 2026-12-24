import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { besides, busyRuns, flowBilan, githubRead, GITHUB_TRIES, heldSteps, jobsBilan, LINUX_WORKFLOW, MAC_REQUESTS, OWED_MS, passingFailure, publicationOutcome, PUBLISHING_JOB, recentFailures, refusedMac, tagOf, unserved, WINDOWS_JOBS, WINDOWS_WORKFLOW } from "./release-queue.ts";

describe("file des publications", () => {
  it("compte ce qui occupe la machine Mac : publications et essais de l'appli, pas les contrôles", () => {
    const runs = [
      { databaseId: 1, name: "Publication", status: "in_progress", headBranch: "v1.80.0" },
      { databaseId: 2, name: "Publication", status: "completed", headBranch: "v1.79.0" },
      { databaseId: 3, name: "Appli de bureau", status: "queued", headBranch: "bureau/essai" },
      { databaseId: 4, name: "Contrôles", status: "in_progress", headBranch: "main" },
    ];
    expect(busyRuns(runs).map((r) => r.databaseId)).toEqual([1, 3]);
    expect(busyRuns(runs.filter((r) => r.status === "completed"))).toEqual([]);
  });

  it("reconnaît une publication qui n'a pas eu de machine : annulée avant sa première étape, rien en échec", () => {
    // La forme relevée le 01/12/2026 : l'étiquette contrôlée, la tâche Mac annulée au bout d'un quart d'heure sans
    // aucune étape, la suite sautée.
    const jobs = [
      { name: "etiquette", conclusion: "success", steps: [{}, {}, {}] },
      { name: "bureau / mac", conclusion: "cancelled", steps: [] },
      { name: "signature", conclusion: "skipped", steps: [] },
      { name: "publication", conclusion: "skipped", steps: [] },
    ];
    expect(publicationOutcome("failure", jobs)).toBe("sans-machine");
    expect(publicationOutcome("cancelled", jobs)).toBe("sans-machine");
  });

  it("ne redemande pas une publication dont un essai a échoué", () => {
    const jobs = [
      { name: "etiquette", conclusion: "success", steps: [{}] },
      { name: "bureau / mac", conclusion: "failure", steps: [{}, {}, {}, {}] },
      { name: "signature", conclusion: "skipped", steps: [] },
    ];
    expect(publicationOutcome("failure", jobs)).toBe("echec");
    // Une tâche arrêtée en cours de route a joué : ce n'est pas une machine qui manquait.
    expect(publicationOutcome("cancelled", [{ name: "bureau / mac", conclusion: "cancelled", steps: [{}, {}] }])).toBe("echec");
    // Annulée faute de machine, mais une autre tâche a échoué : l'échec l'emporte.
    expect(publicationOutcome("failure", [{ name: "etiquette", conclusion: "failure", steps: [{}] }, { name: "bureau / mac", conclusion: "cancelled", steps: [] }])).toBe("echec");
  });

  it("une demande de machine Mac refusée est refaite par le flux : la version sort par la reprise, et trois refus se redemandent", () => {
    const rest = (done: boolean) => [
      { name: "windows / socle", conclusion: "success", steps: [{}, {}] },
      { name: "windows / appli", conclusion: "success", steps: [{}, {}] },
      { name: "linux / socle", conclusion: "success", steps: [{}, {}] },
      { name: "signature", conclusion: done ? "success" : "skipped", steps: done ? [{}] : [] },
      { name: "publication", conclusion: done ? "success" : "skipped", steps: done ? [{}, {}] : [] },
      { name: "registre", conclusion: done ? "success" : "skipped", steps: done ? [{}] : [] },
    ];
    const refused = (name: string) => ({ name, conclusion: "cancelled", steps: [] });
    const skipped = (name: string) => ({ name, conclusion: "skipped", steps: [] });
    // La forme relevée le 11/12/2026 sur une maquette du flux : la première demande annulée avant sa première étape,
    // sa reprise passée, la suite jouée — et GitHub qui dit le flux « annulé ».
    const second = [refused("bureau / mac"), { name: "bureau / mac (reprise 1)", conclusion: "success", steps: [{}, {}] }, skipped("bureau / mac (reprise 2)"), ...rest(true)];
    expect(publicationOutcome("cancelled", second)).toBe("publiee");
    expect(refusedMac(second).map((j) => j.name)).toEqual(["bureau / mac"]);
    // La demande refusée n'est pas « ce qui n'est pas passé à côté de la version » : rien n'y a été joué.
    expect(besides(second)).toEqual([]);
    expect(besides(second.map((j) => (j.name === "registre" ? { ...j, conclusion: "failure" } : j))).map((j) => j.name)).toEqual(["registre"]);
    // Deux refus, la dernière demande servie.
    const third = [refused("bureau / mac"), refused("bureau / mac (reprise 1)"), { name: "bureau / mac (reprise 2)", conclusion: "success", steps: [{}, {}] }, ...rest(true)];
    expect(publicationOutcome("cancelled", third)).toBe("publiee");
    expect(refusedMac(third).length).toBe(2);
    // Trois refus : rien n'a joué sur Mac, rien n'est publié, la version se redemande.
    const none = [refused("bureau / mac"), refused("bureau / mac (reprise 1)"), refused("bureau / mac (reprise 2)"), ...rest(false)];
    expect(publicationOutcome("cancelled", none)).toBe("sans-machine");
    expect(unserved(none).map((j) => j.name)).toEqual(["bureau / mac", "bureau / mac (reprise 1)", "bureau / mac (reprise 2)"]);
    // La reprise a eu sa machine et un essai n'y passe pas : un échec, à lire — pas une machine qui manquait.
    const failed = [refused("bureau / mac"), { name: "bureau / mac (reprise 1)", conclusion: "failure", steps: [{}, {}, {}] }, skipped("bureau / mac (reprise 2)"), ...rest(false)];
    expect(publicationOutcome("failure", failed)).toBe("echec");
    // La reprise passée, mais l'appli pour Windows retient la version : un échec aussi.
    expect(publicationOutcome("failure", [refused("bureau / mac"), { name: "bureau / mac (reprise 1)", conclusion: "success", steps: [{}, {}] }, ...rest(false).map((j) => (j.name === "windows / appli" ? { ...j, conclusion: "failure" } : j))])).toBe("echec");
    // Une tâche arrêtée par son délai a joué (GitHub la dit « annulée », avec ses étapes) : ni refusée, ni reprise.
    expect(refusedMac([{ name: "bureau / mac", conclusion: "cancelled", steps: [{}, {}, {}] }])).toEqual([]);
    // Et derrière une demande refusée, une reprise arrêtée par son délai n'est pas une machine qui manquait : la
    // redemander rejouerait une heure d'essais sans avoir lu pourquoi ils ne finissent pas.
    const stuck = [refused("bureau / mac"), { name: "bureau / mac (reprise 1)", conclusion: "cancelled", steps: [{}, {}, {}] }, skipped("bureau / mac (reprise 2)"), ...rest(false)];
    expect(publicationOutcome("cancelled", stuck)).toBe("echec");
    // Sur une branche de contrôle, le flux « Appli de bureau » les nomme sans préfixe ; une autre tâche restée sans
    // machine n'est pas une demande de Mac.
    expect(refusedMac([refused("mac"), refused("windows / socle"), refused("registre")]).map((j) => j.name)).toEqual(["mac"]);
  });

  it("depuis la 1.143.1, chaque demande de machine Mac d'une publication est un appel à part : le suivi les lit de même", () => {
    const rest = (done: boolean) => [
      { name: "windows / socle", conclusion: "success", steps: [{}, {}] },
      { name: "windows / appli", conclusion: "success", steps: [{}, {}] },
      { name: "linux / socle", conclusion: "success", steps: [{}, {}] },
      { name: "signature", conclusion: done ? "success" : "skipped", steps: done ? [{}] : [] },
      { name: "publication", conclusion: done ? "success" : "skipped", steps: done ? [{}, {}] : [] },
      { name: "registre", conclusion: done ? "success" : "skipped", steps: done ? [{}] : [] },
    ];
    const refused = (name: string) => ({ name, conclusion: "cancelled", steps: [] });
    const skipped = (name: string) => ({ name, conclusion: "skipped", steps: [] });
    // Un appel d'une seule demande : sa tâche « mac », et ses deux reprises du flux du Mac, sautées (« seule »).
    const call = (job: string, mac: { conclusion: string; steps: unknown[] }) => [{ name: `${job} / mac`, ...mac }, skipped(`${job} / mac (reprise 1)`), skipped(`${job} / mac (reprise 2)`)];
    const served = { conclusion: "success", steps: [{}, {}] };
    const none = { conclusion: "cancelled", steps: [] };
    // La forme relevée le 24/12/2026 : la demande refusée, que GitHub dit « annulée » sans une étape, et le flux
    // fini « failure » — la version publiée par la reprise.
    const second = [...call("bureau", none), ...call("bureau-2", served), skipped("bureau-3"), ...rest(true)];
    expect(publicationOutcome("failure", second)).toBe("publiee");
    expect(refusedMac(second).map((j) => j.name)).toEqual(["bureau / mac"]);
    expect(besides(second)).toEqual([]);
    // Deux refus, la dernière demande servie.
    const third = [...call("bureau", none), ...call("bureau-2", none), ...call("bureau-3", served), ...rest(true)];
    expect(publicationOutcome("failure", third)).toBe("publiee");
    expect(refusedMac(third).map((j) => j.name)).toEqual(["bureau / mac", "bureau-2 / mac"]);
    // Trois refus : rien n'a joué sur Mac, rien n'est publié, la version se redemande.
    const never = [...call("bureau", none), ...call("bureau-2", none), ...call("bureau-3", none), ...rest(false)];
    expect(publicationOutcome("failure", never)).toBe("sans-machine");
    expect(unserved(never).map((j) => j.name)).toEqual(["bureau / mac", "bureau-2 / mac", "bureau-3 / mac"]);
    // La reprise a eu sa machine et un essai n'y passe pas : un échec, à lire — pas une machine qui manquait.
    const failed = [...call("bureau", none), ...call("bureau-2", { conclusion: "failure", steps: [{}, {}, {}] }), skipped("bureau-3"), ...rest(false)];
    expect(publicationOutcome("failure", failed)).toBe("echec");
    // La première demande servie : ni reprise, ni refus.
    const first = [...call("bureau", served), skipped("bureau-2"), skipped("bureau-3"), ...rest(true)];
    expect(publicationOutcome("success", first)).toBe("publiee");
    expect(refusedMac(first)).toEqual([]);
    // Une étiquette d'avant la 1.143.1 garde le flux de son commit : la reprise y remet l'appli sans que la
    // signature parte. Rien n'a échoué, rien n'est publié : elle se redemande — seule une première demande
    // servie la fait sortir.
    const before = [refused("bureau / mac"), { name: "bureau / mac (reprise 1)", ...served }, skipped("bureau / mac (reprise 2)"), ...rest(false)];
    expect(publicationOutcome("failure", before)).toBe("sans-machine");
  });

  it("le flux du Mac écrit ses trois demandes comme le suivi les lit, et une reprise ne part que derrière une demande qui n'a rien joué", () => {
    const flow = readFileSync(new URL("../../.github/workflows/bureau.yml", import.meta.url), "utf8");
    const tasks = flow.slice(flow.indexOf("\njobs:\n") + 6).split(/\n {2}(?=[\w-]+:\n)/).slice(1);
    expect(tasks.map((task) => task.slice(0, task.indexOf(":")))).toEqual(["mac", "mac-2", "mac-3"]);
    // Leur nom dans GitHub : celui de la tâche, ou celui qu'elle se donne.
    expect(tasks.map((task) => /\n {4}name: ([^\n]+)\n/.exec(task)?.[1] ?? task.slice(0, task.indexOf(":")))).toEqual([...MAC_REQUESTS]);
    // Les mêmes étapes, écrites une fois ; la même machine, le même délai, les mêmes sorties.
    expect(tasks[0]).toContain("\n    steps: &essais\n");
    for (const task of tasks.slice(1)) expect(task).toMatch(/\n {4}steps: \*essais(?:\n|$)/);
    expect(flow.match(/&essais|\*essais/g)).toEqual(["&essais", "*essais", "*essais"]);
    for (const task of tasks) {
      expect(task).toContain("\n    runs-on: macos-15\n    timeout-minutes: 60\n    outputs:\n      partie: ${{ steps.machine.outputs.partie }}\n      remise: ${{ steps.remise.outputs.remise }}\n");
    }
    // La première demande part toujours ; une reprise, seulement si la demande d'avant n'a pas joué sa première
    // étape — passée, en échec ou arrêtée par son délai, elle l'a jouée, et rien n'est rejoué de soi-même — ; la
    // seconde reprise, seulement si la première est partie. Un flux qu'on arrête ne redemande rien.
    expect(tasks[0]).not.toMatch(/\n {4}(?:if|needs):/);
    // « seule » : pour une version, la reprise est un autre appel de ce flux, écrit par « Publication ».
    expect(tasks[1]).toContain("\n    needs: mac\n    if: ${{ !cancelled() && inputs.seule != true && needs.mac.outputs.partie != 'true' }}\n");
    expect(tasks[2]).toContain("\n    needs: mac-2\n    if: ${{ !cancelled() && needs.mac-2.result != 'skipped' && needs.mac-2.outputs.partie != 'true' }}\n");
    // « partie » est dit par la première étape, avant tout ce qui peut échouer ; « remise », par la dernière, sans
    // condition, après l'appli remise : elle n'est jouée que si tout ce qui précède est passé.
    const steps = tasks[0]!.slice(tasks[0]!.indexOf("\n    steps: &essais\n")).split(/\n {6}- /).slice(1);
    expect(steps[0]).toContain('id: machine\n        run: echo "partie=true" >> "$GITHUB_OUTPUT"');
    const last = steps.at(-1)!.replace(/\n\n[\s\S]*$/, "");
    expect(last).toBe('name: Appli remise\n        id: remise\n        run: echo "remise=true" >> "$GITHUB_OUTPUT"');
    expect(steps.at(-2)).toContain("name: appli-mac\n");
    // Pour une version, aucun essai n'est souple : une étape n'y passe outre un échec que sur une branche de contrôle.
    const soft = [...tasks[0]!.matchAll(/continue-on-error: ([^\n]+)/g)].map((found) => found[1]);
    expect(soft.length).toBe(3);
    for (const rule of soft) expect(rule).toBe("${{ startsWith(github.ref, 'refs/heads/bureau/') }}");
    // L'outil qui suit une publication lit ces refus, et le journal d'un flux tâche par tâche : d'un bloc, il ne
    // vient pas dès qu'une tâche n'en a pas — une demande refusée.
    const tool = readFileSync(new URL("../../scripts/etiquette.mjs", import.meta.url), "utf8");
    expect(tool).toContain("refusedMac(last.jobs)");
    expect(tool).toContain('gh(["run", "view", "--job", String(j.databaseId), "--log"], "")');
    expect(tool).not.toMatch(/"run", "view", String\(run\.databaseId\), "--log"/);
  });

  it("dit publiée une publication passée", () => {
    expect(publicationOutcome("success", [{ name: "publication", conclusion: "success", steps: [{}] }])).toBe("publiee");
  });

  it("l'appli pour Windows et l'appli pour Linux retiennent une version, comme celle du Mac ; ce qui suit la version créée ne la retient pas", () => {
    const passed = [
      { name: "etiquette", conclusion: "success", steps: [{}] },
      { name: "bureau / mac", conclusion: "success", steps: [{}, {}] },
      { name: "windows / socle", conclusion: "success", steps: [{}, {}] },
      { name: "windows / appli", conclusion: "success", steps: [{}, {}] },
      { name: "linux / socle", conclusion: "success", steps: [{}, {}] },
      { name: "linux / AppImage", conclusion: "success", steps: [{}, {}] },
      { name: "linux / essai (ubuntu-24.04)", conclusion: "success", steps: [{}, {}] },
      { name: "linux / essai (ubuntu-26.04)", conclusion: "success", steps: [{}, {}] },
      { name: "signature", conclusion: "success", steps: [{}] },
      { name: "publication", conclusion: "success", steps: [{}, {}] },
      { name: "registre", conclusion: "success", steps: [{}] },
    ];
    // Un essai de l'appli pour Windows ne passe pas : sa tâche échoue, la signature et la version sont sautées.
    const held = passed.map((j) => (j.name === "windows / appli" ? { ...j, conclusion: "failure" } : ["signature", "publication", "registre"].includes(j.name) ? { ...j, conclusion: "skipped", steps: [] } : j));
    expect(publicationOutcome("failure", held)).toBe("echec");
    // Son socle de même, l'installateur fabriqué, essayé et remis à côté de lui : rien n'est publié.
    expect(publicationOutcome("failure", held.map((j) => (j.name === "windows / socle" ? { ...j, conclusion: "failure" } : j.name === "windows / appli" ? { ...j, conclusion: "success" } : j)))).toBe("echec");
    // Une de ses deux machines n'est pas venue : rien n'a échoué, rien n'est publié — la version se redemande, et
    // seule cette tâche est rejouée.
    for (const name of ["windows / socle", "windows / appli"]) {
      const unservedMachine = held.map((j) => (j.name === name ? { ...j, conclusion: "cancelled", steps: [] } : j.name.startsWith("windows /") ? { ...j, conclusion: "success" } : j));
      expect(publicationOutcome("cancelled", unservedMachine), name).toBe("sans-machine");
      expect(unserved(unservedMachine).map((j) => j.name)).toEqual([name]);
    }
    // … mais pas si l'autre a joué et n'est pas passée : un échec, à lire.
    expect(publicationOutcome("failure", held.map((j) => (j.name === "windows / socle" ? { ...j, conclusion: "cancelled", steps: [] } : j)))).toBe("echec");
    // Les noms sont ceux que le flux de Windows donne à ses tâches, sous celui de la tâche qui l'appelle.
    const windows = readFileSync(new URL("../../.github/workflows/bureau-windows.yml", import.meta.url), "utf8");
    for (const name of WINDOWS_JOBS) expect(windows, name).toContain(`\n    name: ${name}\n`);
    expect([...windows.matchAll(/\n {4}name: ([^\n]+)\n/g)].map((found) => found[1])).toEqual([...WINDOWS_JOBS]);
    expect(readFileSync(new URL("../../.github/workflows/publication.yml", import.meta.url), "utf8")).toMatch(/\n {2}windows:\n {4}needs: etiquette\n/);
    // L'appli pour Linux de même. Son fichier ne passe pas son essai sur un des systèmes : cette tâche échoue à son
    // bilan, la signature et la version sont sautées.
    const after = (j: { name: string; conclusion: string; steps: object[] }) => (["signature", "publication", "registre"].includes(j.name) ? { ...j, conclusion: "skipped", steps: [] } : j);
    const heldByLinux = passed.map((j) => (j.name === "linux / essai (ubuntu-24.04)" ? { ...j, conclusion: "failure" } : after(j)));
    expect(publicationOutcome("failure", heldByLinux)).toBe("echec");
    // Son fichier ne se fabrique pas : la tâche qui fabrique échoue, ses essais sont sautés — un échec, rien à redemander.
    const unbuilt = passed.map((j) => (j.name === "linux / AppImage" ? { ...j, conclusion: "failure" } : j.name.startsWith("linux / essai") ? { ...j, conclusion: "skipped", steps: [] } : after(j)));
    expect(publicationOutcome("failure", unbuilt)).toBe("echec");
    expect(unserved(unbuilt)).toEqual([]);
    // Une de ses machines n'est pas venue : rien n'a échoué, la version se redemande.
    const unservedLinux = passed.map((j) => (j.name === "linux / socle" ? { ...j, conclusion: "cancelled", steps: [] } : after(j)));
    expect(publicationOutcome("cancelled", unservedLinux)).toBe("sans-machine");
    expect(unserved(unservedLinux).map((j) => j.name)).toEqual(["linux / socle"]);
    // Les noms sont ceux que le flux de Linux donne à ses tâches, sous celui de la tâche qui l'appelle.
    const linux = readFileSync(new URL("../../.github/workflows/bureau-linux.yml", import.meta.url), "utf8");
    for (const name of ["socle", "AppImage", "essai (${{ matrix.machine }})"]) expect(linux, name).toContain(`\n    name: ${name}\n`);
    expect(readFileSync(new URL("../../.github/workflows/publication.yml", import.meta.url), "utf8")).toMatch(/\n {2}linux:\n {4}needs: etiquette\n/);
    // La version créée, une tâche d'après elle échoue (la fiche du registre) : elle est publiée, et ne se redemande pas.
    const jobs = passed.map((j) => (j.name === "registre" ? { ...j, conclusion: "failure" } : j));
    expect(publicationOutcome("failure", jobs)).toBe("publiee");
    expect(besides(jobs).map((j) => j.name)).toEqual(["registre"]);
    // La machine de cette tâche n'est pas venue : la version est là quand même, et ne se redemande pas — ses tâches
    // rejoueraient sur une version déjà créée.
    const unservedAfter = passed.map((j) => (j.name === "registre" ? { ...j, conclusion: "cancelled", steps: [] } : j));
    expect(publicationOutcome("cancelled", unservedAfter)).toBe("publiee");
    expect(unserved(unservedAfter).map((j) => j.name)).toEqual(["registre"]);
    // Sans la tâche de publication passée, rien ne change : un échec reste un échec.
    expect(publicationOutcome("failure", jobs.map((j) => (j.name === PUBLISHING_JOB ? { ...j, conclusion: "failure" } : j)))).toBe("echec");
    // Le nom est celui de la tâche dans le flux, qui ne lui en donne pas d'autre.
    const flow = readFileSync(new URL("../../.github/workflows/publication.yml", import.meta.url), "utf8");
    const at = flow.indexOf(`\n  ${PUBLISHING_JOB}:\n`);
    expect(at).toBeGreaterThan(0);
    expect(flow.slice(at, flow.indexOf("\n    steps:", at))).not.toMatch(/\n    name:/);
  });

  it("une version retenue sous Windows ou sous Linux : le bilan de la tâche dit les étapes qui ne sont pas passées", () => {
    const at = "2026-12-10T10:00:00.0000000Z ";
    const log = [
      `windows / appli\tBilan des essais\t${at}windows — préparation : success · fenêtre : failure · en ligne : skipped`,
      `linux / socle\tBilan des essais\t${at}linux — préparation : success · superviseur : failure`,
      `linux / essai (ubuntu-24.04)\tBilan des essais\t${at}BILAN: linux — outillage : success · fichier : success`,
      `linux / essai (ubuntu-24.04)\tBilan des essais\t${at}linux — outillage : success · fichier : failure`,
      `linux / essai (ubuntu-24.04)\tBilan des essais\t${at}##[error]Une étape n'est pas passée sous Linux : la version n'est pas publiée — linux — outillage : success · fichier : failure`,
    ].join("\n");
    const job = (name: string, conclusion: string) => ({ name, conclusion, steps: [{}] });
    const jobs = [job("bureau / mac", "success"), job("windows / socle", "success"), job("windows / appli", "failure"), job("linux / socle", "failure"), job("linux / AppImage", "success"), job("linux / essai (ubuntu-24.04)", "failure"), job("signature", "skipped")];
    expect(heldSteps(jobs, log)).toEqual([
      { system: "Windows", steps: ["fenêtre : failure", "en ligne : skipped"] },
      { system: "Linux", steps: ["socle, superviseur : failure", "essai (ubuntu-24.04), fichier : failure"] },
    ]);
    // Un système dont aucune tâche n'a échoué n'est pas dit, quoi que porte le journal.
    expect(heldSteps(jobs.map((j) => (j.name === "windows / appli" ? job(j.name, "success") : j)), log).map((line) => line.system)).toEqual(["Linux"]);
    // Les deux tâches de Windows ont échoué à leur bilan : chacune dit les siennes, sous son nom.
    const both = `windows / socle\tBilan des essais\t${at}windows — essais de Pécule : success · superviseur : failure\n${log}`;
    expect(heldSteps(jobs.map((j) => (j.name === "windows / socle" ? job(j.name, "failure") : j)), both)[0]).toEqual({ system: "Windows", steps: ["socle, superviseur : failure", "appli, fenêtre : failure", "appli, en ligne : skipped"] });
    expect(heldSteps(jobs.map((j) => (j.name.startsWith("linux /") ? job(j.name, "success") : j)), log).map((line) => line.system)).toEqual(["Windows"]);
    // Une seule tâche de Linux a écrit son bilan : ses étapes gardent leur nom.
    expect(heldSteps([job("linux / AppImage", "failure")], `linux / AppImage\tBilan des essais\t${at}linux — outillage : success · fabrication : failure · versions de l'essai : skipped`)).toEqual([{ system: "Linux", steps: ["fabrication : failure", "versions de l'essai : skipped"] }]);
    // Un journal qui ne se lit pas, une tâche arrêtée avant son bilan, l'échec d'une autre tâche : rien n'est inventé.
    expect(heldSteps(jobs, "")).toEqual([]);
    expect(heldSteps([job("etiquette", "failure")], log)).toEqual([]);
    // Une tâche qui a dépassé son délai compte comme un échec.
    expect(heldSteps([job("linux / socle", "timed_out")], log).map((line) => line.system)).toEqual(["Linux"]);
  });

  it("retient les publications qui viennent d'échouer : celles qu'un essai de contrôle laisse passer d'abord", () => {
    const now = Date.parse("2026-12-01T22:45:00Z");
    const runs = [
      { databaseId: 1, name: "Publication", status: "completed", conclusion: "failure", updatedAt: "2026-12-01T22:39:10Z" },
      { databaseId: 2, name: "Publication", status: "completed", conclusion: "success", updatedAt: "2026-12-01T22:40:00Z" },
      { databaseId: 3, name: "Publication", status: "completed", conclusion: "failure", updatedAt: "2026-12-01T21:00:00Z" },
      { databaseId: 4, name: "Appli de bureau", status: "completed", conclusion: "failure", updatedAt: "2026-12-01T22:44:00Z" },
      { databaseId: 5, name: "Publication", status: "in_progress", conclusion: null, updatedAt: "2026-12-01T22:44:00Z" },
    ];
    expect(recentFailures(runs, now).map((r) => r.databaseId)).toEqual([1]);
    expect(recentFailures(runs, now + OWED_MS).map((r) => r.databaseId)).toEqual([]);
  });

  it("ne fait une étiquette que d'une version", () => {
    expect(tagOf("1.89.0")).toBe("v1.89.0");
    expect(tagOf("1.89")).toBeNull();
    expect(tagOf("v1.89.0")).toBeNull();
    expect(tagOf("1.89.0-essai")).toBeNull();
  });
  it("le flux Windows ne prend pas la machine Mac, et le bilan de ses deux tâches se lit dans son journal", () => {
    expect(busyRuns([{ databaseId: 9, name: WINDOWS_WORKFLOW, status: "in_progress", headBranch: "bureau/essai" }])).toEqual([]);
    const head = "socle\tBilan des essais\t2026-12-05T02:20:00.0000000Z ";
    const passed = `${head}windows — essais de Pécule : success · préparation : success · règles de la coque : success · corbeille : success`;
    expect(flowBilan(`autre ligne\n${passed}\n`, "windows")).toEqual({
      steps: [
        { name: "essais de Pécule", outcome: "success" },
        { name: "préparation", outcome: "success" },
        { name: "règles de la coque", outcome: "success" },
        { name: "corbeille", outcome: "success" },
      ],
      good: true,
    });
    // Une étape en échec, ou sautée parce que celle dont elle dépend n'est pas passée : le bilan n'est pas bon.
    const failed = flowBilan(`${head}windows — préparation : success · fabrication : failure · fenêtre : skipped`, "windows");
    expect(failed?.good).toBe(false);
    expect(failed?.steps.filter((step) => step.outcome !== "success").map((step) => step.name)).toEqual(["fabrication", "fenêtre"]);
    // La dernière ligne compte (le journal la porte deux fois : la variable de l'étape, puis ce qu'elle écrit).
    expect(flowBilan(`${head}windows — fenêtre : failure\n${head}windows — fenêtre : success`, "windows")?.good).toBe(true);
    expect(flowBilan("rien de tel", "windows")).toBeNull();
    // Le flux a deux tâches, jouées en même temps, qui écrivent chacune leur ligne : le bilan est celui des deux,
    // chaque étape dite sous le nom de sa tâche. Lu d'une seule ligne, il n'aurait dit que la dernière tâche — un
    // socle en échec passait alors sans un mot.
    const at = "2026-12-12T09:00:00.0000000Z ";
    const jobs = [
      `socle\tBilan des essais\t${at}BILAN: windows — essais de Pécule : success · superviseur : failure`,
      `socle\tBilan des essais\t${at}windows — essais de Pécule : success · superviseur : failure`,
      `appli\tFabrication (coque, installateur)\t${at}une ligne sans bilan`,
      `appli\tBilan des essais\t${at}windows — préparation : success · fabrication : success · installateur remis : success`,
    ].join("\n");
    expect(flowBilan(jobs, "windows")?.good).toBe(true);
    expect(jobsBilan(jobs, "windows")).toEqual({
      steps: [
        { name: "socle, essais de Pécule", outcome: "success" },
        { name: "socle, superviseur", outcome: "failure" },
        { name: "appli, préparation", outcome: "success" },
        { name: "appli, fabrication", outcome: "success" },
        { name: "appli, installateur remis", outcome: "success" },
      ],
      good: false,
    });
    expect(jobsBilan(jobs.replaceAll("failure", "success"), "windows")?.good).toBe(true);
    expect(jobsBilan(jobs, "linux")).toBeNull();
    // Une tâche restée sans machine n'a rien écrit : le bilan de l'autre, seul, peut être bon — c'est pourquoi
    // l'outil exige aussi que le flux soit passé.
    const alone = jobsBilan(jobs.split("\n").slice(2).join("\n"), "windows");
    expect(alone?.good).toBe(true);
    expect(alone?.steps.map((step) => step.name)).toEqual(["préparation", "fabrication", "installateur remis"]);
    const tool = readFileSync(new URL("../../scripts/etiquette.mjs", import.meta.url), "utf8");
    expect(tool).toContain('const windows = await several(WINDOWS_WORKFLOW, "windows");');
    expect(tool).toContain('const linux = await several(LINUX_WORKFLOW, "linux");');
    expect(tool).toContain("const steps = jobsBilan(result.log, system);");
    expect(tool).toContain('const ended = result.state.conclusion === "success";');
    expect(tool).toContain("good: !!steps?.good && result.failures.length === 0 && ended");
    expect(tool).toContain("const good = macGood && !!windows?.good && !!linux?.good;");
    // Le flux écrit bien cette ligne, sous le nom que le suivi cherche : chacune de ses tâches, à sa dernière étape.
    const flow = readFileSync(new URL("../../.github/workflows/bureau-windows.yml", import.meta.url), "utf8");
    expect(flow.startsWith(`name: ${WINDOWS_WORKFLOW}\n`)).toBe(true);
    const tasks = flow.slice(flow.indexOf("\njobs:\n") + 6).split(/\n {2}(?=\w+:\n)/).slice(1);
    expect(tasks.map((task) => task.slice(0, task.indexOf(":")))).toEqual([...WINDOWS_JOBS]);
    for (const task of tasks) {
      expect(task.trimEnd().split("\n      - name: ").at(-1)!.startsWith("Bilan des essais\n")).toBe(true);
      expect(flowBilan(task.replaceAll(/\$\{\{ steps\.\w+\.outcome \}\}/g, "success"), "windows")?.steps.length).toBeGreaterThanOrEqual(2);
    }
  });
  it("le flux Linux ne prend pas la machine Mac non plus, et son bilan se lit de même, sous son nom", () => {
    expect(busyRuns([{ databaseId: 9, name: LINUX_WORKFLOW, status: "in_progress", headBranch: "bureau/essai" }])).toEqual([]);
    const head = "linux\tBilan des essais\t2026-12-08T21:40:00.0000000Z ";
    const log = `${head}windows — fenêtre : failure\n${head}linux — préparation : success · superviseur : success · premier usage : skipped\n`;
    expect(flowBilan(log, "linux")).toEqual({
      steps: [
        { name: "préparation", outcome: "success" },
        { name: "superviseur", outcome: "success" },
        { name: "premier usage", outcome: "skipped" },
      ],
      good: false,
    });
    // Chaque flux lit sa ligne, jamais celle d'un autre.
    expect(flowBilan(log, "windows")?.steps).toEqual([{ name: "fenêtre", outcome: "failure" }]);
    expect(flowBilan(`${head}linux — préparation : success · règles : success`, "linux")?.good).toBe(true);
    expect(flowBilan(`${head}windows — préparation : success`, "linux")).toBeNull();
    // Le flux a plusieurs tâches, qui écrivent chacune leur ligne : le bilan est celui de toutes, chaque étape dite
    // sous le nom de sa tâche — et la dernière ligne d'une tâche compte, pas celle d'une autre.
    const jobs = [
      "socle\tBilan des essais\t2026-12-09T12:00:00.0000000Z linux — préparation : success · règles de la coque : success",
      "AppImage\tFabrication\t2026-12-09T12:01:00.0000000Z une ligne sans bilan",
      "AppImage\tBilan des essais\t2026-12-09T12:10:00.0000000Z BILAN: linux — fabrication : success",
      "AppImage\tBilan des essais\t2026-12-09T12:10:01.0000000Z linux — fabrication : success",
      "essai (ubuntu-24.04)\tBilan des essais\t2026-12-09T12:20:00.0000000Z linux — fenêtre : failure · en ligne : skipped",
      "essai (ubuntu-26.04)\tBilan des essais\t2026-12-09T12:21:00.0000000Z linux — fenêtre : success",
    ].join("\n");
    expect(jobsBilan(jobs, "linux")).toEqual({
      steps: [
        { name: "socle, préparation", outcome: "success" },
        { name: "socle, règles de la coque", outcome: "success" },
        { name: "AppImage, fabrication", outcome: "success" },
        { name: "essai (ubuntu-24.04), fenêtre", outcome: "failure" },
        { name: "essai (ubuntu-24.04), en ligne", outcome: "skipped" },
        { name: "essai (ubuntu-26.04), fenêtre", outcome: "success" },
      ],
      good: false,
    });
    expect(flowBilan(jobs, "linux")?.steps).toEqual([{ name: "fenêtre", outcome: "success" }]);
    expect(jobsBilan(jobs.replace("failure", "success").replace("skipped", "success"), "linux")?.good).toBe(true);
    // Une seule tâche : ses étapes gardent leur nom ; aucune ligne : rien.
    expect(jobsBilan(`${head}linux — préparation : success · règles : success`, "linux")?.steps.map((step) => step.name)).toEqual(["préparation", "règles"]);
    expect(jobsBilan(jobs, "windows")).toBeNull();
    // Le flux écrit bien cette ligne, sous le nom que le suivi cherche : chacune de ses tâches, à sa dernière étape.
    const flow = readFileSync(new URL("../../.github/workflows/bureau-linux.yml", import.meta.url), "utf8");
    expect(flow.startsWith(`name: ${LINUX_WORKFLOW}\n`)).toBe(true);
    const tasks = flow.slice(flow.indexOf("\njobs:\n") + 6).split(/\n {2}(?=\w+:\n)/).slice(1);
    expect(tasks.map((task) => task.slice(0, task.indexOf(":")))).toEqual(["linux", "appimage", "essais"]);
    for (const task of tasks) {
      expect(task.trimEnd().split("\n      - name: ").at(-1)!.startsWith("Bilan des essais\n")).toBe(true);
      expect(flowBilan(task.replaceAll(/\$\{\{ steps\.\w+\.outcome \}\}/g, "success"), "linux")?.steps.length).toBeGreaterThanOrEqual(2);
    }
    // Une tâche d'essai ne nomme que ce que son système joue : une étape qu'elle saute d'office ne compte pas en échec.
    expect(flowBilan(tasks[2]!.replaceAll(/\$\{\{ steps\.\w+\.outcome \}\}/g, "success"), "linux")?.steps.map((step) => step.name)).toEqual(["outillage", "sans graphique", "bibliothèque graphique", "fichier", "fenêtre", "sans accélération", "mise à jour"]);
    // La tâche qui fabrique dit aussi les deux versions de l'essai des mises à jour : sans elles, la mise à jour ne se joue nulle part.
    expect(flowBilan(tasks[1]!.replaceAll(/\$\{\{ steps\.\w+\.outcome \}\}/g, "success"), "linux")?.steps.map((step) => step.name)).toEqual(["outillage", "fabrication", "versions de l'essai"]);
    expect(tasks[2]).toContain("matrix.complet && format(' · préparation : {0} · en ligne : {1} · Wayland : {2}', steps.preparation.outcome, steps.enligne.outcome, steps.wayland.outcome) || ''");
  });

  it("une panne passagère de GitHub se redemande, un refus se dit", () => {
    // Relevé le 09/12/2026 : le suivi d'un contrôle s'est arrêté sur cette ligne, au bout de vingt-cinq minutes.
    expect(passingFailure("HTTP 502: Server Error (https://api.github.com/repos/exemple/pecule/actions/runs/1/jobs?per_page=100)")).toBe(true);
    expect(passingFailure("HTTP 503: Service Unavailable (https://api.github.com/graphql)")).toBe(true);
    expect(passingFailure('Get "https://api.github.com/repos/exemple/pecule/actions/runs": net/http: TLS handshake timeout')).toBe(true);
    expect(passingFailure('Get "https://api.github.com/graphql": read tcp 192.0.2.1:50000->192.0.2.2:443: read: connection reset by peer')).toBe(true);
    expect(passingFailure('Post "https://api.github.com/graphql": unexpected EOF')).toBe(true);
    // Un refus n'est pas une panne : il ne se redemande pas.
    for (const refus of ["HTTP 401: Bad credentials (https://api.github.com/graphql)", "HTTP 403: Resource not accessible by integration", "HTTP 404: Not Found (https://api.github.com/repos/exemple/pecule/actions/runs/1)", "HTTP 422: Validation Failed", "release not found", "could not find any workflow run with ID 5020"]) expect(passingFailure(refus), refus).toBe(false);
    // Seule une lecture se refait : relancer deux fois une tâche n'est pas la relancer une fois.
    expect(githubRead(["run", "list", "--limit", "40"])).toBe(true);
    expect(githubRead(["run", "view", "1", "--log"])).toBe(true);
    expect(githubRead(["release", "view", "v1.0.0"])).toBe(true);
    expect(githubRead(["run", "rerun", "1", "--failed"])).toBe(false);
    expect(GITHUB_TRIES).toBeGreaterThanOrEqual(3);
    // L'outil passe bien par ces règles pour toutes ses demandes à GitHub.
    const tool = readFileSync(new URL("../../scripts/etiquette.mjs", import.meta.url), "utf8");
    expect(tool).toContain("passingFailure(said)");
    expect(tool).toContain("githubRead(args)");
    expect(tool.match(/run\("gh",/g)?.length).toBe(2);
  });
});
