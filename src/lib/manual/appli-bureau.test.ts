import { describe, expect, it } from "vitest";
import { de } from "../../i18n/de.ts";
import { en } from "../../i18n/en.ts";
import { es } from "../../i18n/es.ts";
import { it as italien } from "../../i18n/it.ts";
import { de as manualDe } from "../../i18n/manual/de.ts";
import { en as manualEn } from "../../i18n/manual/en.ts";
import { es as manualEs } from "../../i18n/manual/es.ts";
import { it as manualIt } from "../../i18n/manual/it.ts";
import { GUIDE_SYSTEMS, foreignWords, type GuideSystem } from "../desktop-guide.ts";
import { extendDict, registerDict, type Lang } from "../i18n.ts";
import { articleMarkdown, blockTexts, findArticle, manualTargets, manualText } from "../manual.ts";
import { DESKTOP_ARTICLES, DESKTOP_BAR_IN_WINDOW, DESKTOP_POINTS, DESKTOP_SHARED, desktopArticle, type DesktopTexts } from "./appli-bureau.ts";

registerDict("en", en);
extendDict("en", manualEn);
registerDict("de", de);
extendDict("de", manualDe);
registerDict("it", italien);
extendDict("it", manualIt);
registerDict("es", es);
extendDict("es", manualEs);

const LANGUAGES: Lang[] = ["fr", "en", "de", "it", "es"];
const SYSTEMS = Object.keys(GUIDE_SYSTEMS) as GuideSystem[];
const others = (system: GuideSystem) => SYSTEMS.filter((other) => other !== system);

/** Une fiche d'essai : chaque point dit son nom. */
const fiche = (own?: DesktopTexts["own"]): DesktopTexts => ({
  title: "Titre",
  summary: "Résumé",
  points: Object.fromEntries(DESKTOP_POINTS.filter((point) => !(point.id in DESKTOP_SHARED)).map((point) => [point.id, `<${point.id}>`])) as DesktopTexts["points"],
  own,
  words: "mots",
});

describe("le plan des articles « L'appli pour … »", () => {
  it("écrit un article point par point, dans l'ordre du plan, les éléments de liste réunis en une liste", () => {
    const article = desktopArticle("mac", fiche());
    expect(article.id).toBe("appli-mac");
    const said = (id: string) => (id in DESKTOP_SHARED ? DESKTOP_SHARED[id as keyof typeof DESKTOP_SHARED] : `<${id}>`);
    expect(article.body.flatMap(blockTexts)).toEqual(DESKTOP_POINTS.map((point) => said(point.id)));
    // Des paragraphes, une seule liste, l'avertissement, un paragraphe, puis les notes.
    const forms = article.body.map((block) => (typeof block === "string" ? "text" : Object.keys(block)[0]));
    expect(forms).toEqual(["text", "text", "text", "text", "text", "list", "warning", "text", "note", "note", "note", "note", "note"]);
    expect(article.body.flatMap((block) => (typeof block === "object" && "list" in block ? [block.list.length] : []))).toEqual([DESKTOP_POINTS.filter((point) => point.as === "item").length]);
  });

  it("range ce qui est propre à un système à la suite du point qui en parle, sous la même forme", () => {
    const article = desktopArticle("windows", fiche({ fenetre: ["<une barre>"], desinstaller: ["<une note>"] }));
    const list = article.body.flatMap((block) => (typeof block === "object" && "list" in block ? block.list : []));
    expect(list[list.indexOf(DESKTOP_SHARED.fenetre) + 1]).toBe("<une barre>");
    const at = article.body.findIndex((block) => typeof block === "object" && "note" in block && block.note === "<desinstaller>");
    expect(article.body[at + 1]).toEqual({ note: "<une note>" });
  });

  it("pose le réglage de l'ouverture de session à la suite de la pastille, qui dit où il est", () => {
    const ids = DESKTOP_POINTS.map((point) => point.id);
    expect(ids.indexOf("session")).toBe(ids.indexOf("pastille") + 1);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("les articles « L'appli pour … » du manuel", () => {
  it("donne son article à chaque système qui a son guide", () => {
    for (const system of SYSTEMS) {
      const entry = findArticle(`appli-${system}`);
      expect(entry?.article, system).toEqual(desktopArticle(system));
      expect(entry?.article.title).toBe(`L'appli pour ${GUIDE_SYSTEMS[system].name}`);
    }
    expect(Object.keys(DESKTOP_ARTICLES).sort()).toEqual([...SYSTEMS].sort());
  });

  it.each(SYSTEMS)("écrit celui de %s pour qu'il se lise seul : aucun mot d'un autre système, dans aucune langue", (system) => {
    const article = desktopArticle(system);
    const named: string[] = [];
    for (const lang of LANGUAGES) {
      for (const word of foreignWords(articleMarkdown(article, lang), system)) named.push(`${lang} : « ${word} »`);
      // Les mots de recherche s'écrivent en minuscules : on n'y cherche pas l'article d'un autre système.
      const words = manualText(article.words ?? "", lang, false).toLowerCase().split(/\s+/);
      for (const other of others(system)) for (const word of GUIDE_SYSTEMS[other].words) if (words.includes(word.toLowerCase())) named.push(`${lang}, mots de recherche : « ${word} »`);
    }
    expect(named).toEqual([]);
  });

  it.each(SYSTEMS)("ne renvoie pas, dans celui de %s, à l'article d'un autre système", (system) => {
    const targets = desktopArticle(system).body.flatMap(blockTexts).flatMap(manualTargets);
    expect(targets.filter((to) => others(system).some((other) => to.startsWith(`/manuel/appli-${other}`)))).toEqual([]);
  });

  it("ne nomme aucun système dans ce qui se dit dans les mêmes mots sur plus d'un", () => {
    const named = [...Object.values(DESKTOP_SHARED), ...Object.values(DESKTOP_BAR_IN_WINDOW)].flatMap((text) => LANGUAGES.flatMap((lang) => foreignWords(manualText(text, lang, false)).map((word) => `${lang} : « ${word} » dans « ${text.slice(0, 40)}… »`)));
    expect(named).toEqual([]);
  });

  it("reconnaît un article écrit par rapport à un autre système", () => {
    // Les trois formules de l'article d'avant, celui de l'appli pour Windows sorti avec la 1.111.0.
    expect(foreignWords("C'est la même appli que [celle du Mac](/manuel/appli-mac).", "windows")).toEqual(["Mac"]);
    expect(foreignWords("Fermer la fenêtre quitte l'appli : Windows n'a pas de Dock pour la rappeler.", "windows")).toEqual(["Dock"]);
    expect(foreignWords("Ce qui change par rapport à un serveur, et par rapport à l'appli pour Mac.", "windows")).toEqual(["Mac"]);
    // Ni une machine, ni le nom d'un fichier ne sont un système ; et un système se nomme lui-même.
    expect(foreignWords("Rien ne sort de la machine : voir pecule-mac.sh.", "windows")).toEqual([]);
    expect(foreignWords("Dans le Dock, sur ton Mac.", "mac")).toEqual([]);
    expect(foreignWords("Dans le Dock, ou sur ton PC.").sort()).toEqual(["Dock", "PC"]);
    expect(foreignWords("Comme sous Linux, où l'appli est une AppImage.", "windows").sort()).toEqual(["AppImage", "Linux"]);
    expect(foreignWords("Près de l'horloge de Windows.", "linux")).toEqual(["Windows"]);
  });
});
