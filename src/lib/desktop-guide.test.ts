import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { GUIDE_SECTIONS, GUIDE_SYSTEMS, guideAnchor, guideFacts, guideFile, guideGaps, guideOutline, guideSkeleton, guideTitle, isGuideSystem, type GuideSystem } from "./desktop-guide.ts";

const systems = Object.keys(GUIDE_SYSTEMS) as GuideSystem[];
const folder = new URL("../../docs/guide/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, folder), "utf8");

describe("le plan des guides de l'appli de bureau", () => {
  it("lit le titre, la fiche et les sections d'un guide", () => {
    const outline = guideOutline(["# L'appli pour Mac", "", "Un paragraphe.", "", "| | |", "| --- | --- |", "| Il faut | un Mac |", "| Vos données | `~/Library` |", "", "## Installer", "", "| Un tableau | plus bas |", "", "### Une précision", "", "## Désinstaller", ""].join("\n"));
    expect(outline).toEqual({ title: "L'appli pour Mac", facts: ["Il faut", "Vos données"], sections: [{ title: "Installer", parts: ["Une précision"] }, { title: "Désinstaller", parts: [] }] });
  });

  it("ne prend pas pour un titre le commentaire d'un bloc de code", () => {
    const outline = guideOutline(["# Guide", "", "## Installer", "", "```sh", "# Ctrl-C arrête tout", "## pas une section", "```", "", "## Désinstaller", ""].join("\n"));
    expect(outline.sections.map((section) => section.title)).toEqual(["Installer", "Désinstaller"]);
  });

  it("donne à un titre l'ancre que GitHub lui donne", () => {
    expect(guideAnchor("Sur cet ordinateur, ou en ligne")).toBe("sur-cet-ordinateur-ou-en-ligne");
    expect(guideAnchor("Pour qui tient l'appli à la main")).toBe("pour-qui-tient-lappli-à-la-main");
    expect(guideAnchor("Fermer la fenêtre, quitter Pécule")).toBe("fermer-la-fenêtre-quitter-pécule");
  });

  it("aucun titre du plan ne nomme un système, et aucun ne se répète", () => {
    const titles = GUIDE_SECTIONS.flatMap((section) => [section.title, ...(section.parts ?? []).map((part) => part.title)]);
    expect(new Set(titles.map(guideAnchor)).size).toBe(titles.length);
    for (const title of titles) for (const system of systems) expect(guideGaps(`${title}\n`, system).filter((gap) => gap.includes("nomme")), title).toEqual([]);
  });

  it("le squelette d'un guide suit le plan, pour chaque système", () => {
    for (const system of systems) {
      const skeleton = guideSkeleton(system);
      expect(guideGaps(skeleton, system), system).toEqual([]);
      expect(skeleton).toContain(`# ${guideTitle(system)}\n`);
      for (const fact of guideFacts(system)) expect(skeleton).toContain(`| ${fact} | … |`);
    }
    expect(guideFacts("mac")).toContain("Elle attend de macOS");
  });

  it("dit ce qui écarte un guide du plan", () => {
    const skeleton = guideSkeleton("windows");
    const gaps = (text: string) => guideGaps(text, "windows");

    expect(gaps(skeleton.replace("# L'appli pour Windows", "# Pécule sur PC"))).toEqual(["Le titre est « Pécule sur PC » : le plan demande « L'appli pour Windows »."]);
    expect(gaps(skeleton.replace("| L'appli | … |\n", ""))[0]).toMatch(/^La fiche en tête porte « Il faut », « Elle embarque », « Elle attend de Windows », « Vos données », « Elle n'a pas » : le plan demande/);
    expect(gaps(skeleton.replace("## Sauvegarder", "## Ce qui diffère d'ailleurs"))).toEqual(["Il manque la section « Sauvegarder ».", "La section « Ce qui diffère d'ailleurs » n'est pas au plan : ce qu'elle dit a sa place dans une section du plan."]);
    const swapped = skeleton.replace("## Notifications", "## §").replace("## Relier sa banque", "## Notifications").replace("## §", "## Relier sa banque");
    expect(gaps(swapped)).toHaveLength(1);
    expect(gaps(swapped)[0]).toMatch(/^Les sections ne sont pas dans l'ordre du plan/);
    expect(gaps(skeleton.replace("### Imprimer", "### L'impression"))[0]).toMatch(/^« Au quotidien » porte .*« L'impression ».* : le plan demande .*« Imprimer »/);
    // Hors de « Au quotidien », un guide ajoute librement ses sous-sections.
    expect(gaps(skeleton.replace("## Sur cet ordinateur", "### Ce que l'appli attend du système\n\n## Sur cet ordinateur"))).toEqual([]);
  });

  it("refuse qu'un guide renvoie à celui d'un autre système, ou le nomme", () => {
    const skeleton = guideSkeleton("windows");
    const line = skeleton.split("\n").length;
    expect(guideGaps(`${skeleton}Comme sur le Mac ([son guide](appli-mac.md)).\n`, "windows")).toEqual([
      `Ligne ${line} : renvoie à appli-mac.md. Un guide se lit seul : ce qui vaut ici s'écrit ici.`,
      `Ligne ${line} : nomme « Mac ». Un guide se lit seul, dans les mots de son système.`,
    ]);
    expect(guideGaps(`${skeleton}Il n'y a pas de Dock pour la rappeler.\n`, "windows")).toHaveLength(1);
    expect(guideGaps(`${guideSkeleton("mac")}Sur un PC, c'est autrement.\n`, "mac")).toHaveLength(1);
    // Un mot n'est pris qu'entier, tel qu'il s'écrit : ni « machine », ni le nom d'un fichier.
    expect(guideGaps(`${skeleton}Rien ne sort de la machine. Voir \`Pecule-mac.zip\` et \`SHA256SUMS-mac\`.\n`, "windows")).toEqual([]);
    expect(guideGaps(`${guideSkeleton("mac")}Le script \`pecule-mac.sh\` et « Ctrl-C ».\n`, "mac")).toEqual([]);
  });
});

describe("les guides du dépôt", () => {
  const files = readdirSync(fileURLToPath(folder)).filter((name) => /^appli-.+\.md$/.test(name));

  it("chaque système a son guide, et chaque guide son système", () => {
    expect(files.sort()).toEqual(systems.map(guideFile).sort());
    for (const file of files) expect(isGuideSystem(file.slice("appli-".length, -".md".length)), file).toBe(true);
  });

  it("chaque guide suit le plan et se lit seul", () => {
    for (const system of systems) expect(guideGaps(read(guideFile(system)), system), guideFile(system)).toEqual([]);
  });

  it("les liens d'un guide mènent quelque part", () => {
    for (const system of systems) {
      const text = read(guideFile(system));
      const outline = guideOutline(text);
      const anchors = new Set([outline.title ?? "", ...outline.sections.flatMap((section) => [section.title, ...section.parts])].map(guideAnchor));
      const targets = [...text.matchAll(/\]\(([^)\s]+)\)/g)].map((match) => match[1]).filter((target) => !/^[a-z]+:/.test(target));
      expect(targets.length, guideFile(system)).toBeGreaterThan(0);
      for (const target of targets) {
        const [path, anchor] = target.split("#");
        if (path) expect(existsSync(new URL(path, folder)), `${guideFile(system)} → ${target}`).toBe(true);
        else expect(anchors.has(decodeURIComponent(anchor)), `${guideFile(system)} → #${anchor}`).toBe(true);
      }
    }
  });
});
