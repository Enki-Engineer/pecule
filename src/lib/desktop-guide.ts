/*
 * Le plan des guides de l'appli de bureau (`docs/guide/appli-<système>.md`). Un guide par système, tous écrits sur
 * ce plan : la même fiche en tête, les mêmes sections dans le même ordre, sous les mêmes titres. Et chacun se lit
 * seul : qui a un PC n'a pas à ouvrir le guide du Mac pour comprendre le sien. Un guide ne renvoie donc pas à celui
 * d'un autre système et ne le nomme pas — ce qui vaut pour tous s'écrit dans chacun, dans les mots de son système.
 * Fonctions pures ; le test à côté lit les guides du dépôt.
 */

/**
 * Les systèmes pour lesquels l'appli existe. `name` : ce qui suit « L'appli pour » dans le titre du guide ; `os` : le
 * nom du système ; `words` : les mots qui le désignent, qu'un autre guide n'écrit pas.
 */
export const GUIDE_SYSTEMS = {
  mac: { name: "Mac", os: "macOS", words: ["Mac", "macOS", "Dock"] },
  windows: { name: "Windows", os: "Windows", words: ["Windows", "PC"] },
  linux: { name: "Linux", os: "Linux", words: ["Linux", "AppImage"] },
} as const satisfies Record<string, { name: string; os: string; words: readonly string[] }>;

export type GuideSystem = keyof typeof GUIDE_SYSTEMS;

export const isGuideSystem = (name: string): name is GuideSystem => Object.hasOwn(GUIDE_SYSTEMS, name);

/** Ce que dit le paragraphe d'ouverture, avant la fiche. */
export const GUIDE_INTRO = "Ce qu'est l'appli, pour qui elle est faite, et ce qu'il faut à qui veut aussi Pécule sur un téléphone ou sur une autre machine.";

/** La fiche en tête d'un guide : un tableau à deux colonnes, ces lignes dans cet ordre (`{système}` : le nom du système). */
export const GUIDE_FACTS = ["Il faut", "Elle embarque", "Elle attend de {système}", "L'appli", "Vos données", "Elle n'a pas"] as const;

export type GuidePart = { title: string; says: string };
export type GuideSection = GuidePart & { parts?: readonly GuidePart[] };

/**
 * Les sections d'un guide (« ## »), dans l'ordre. `says` : ce que la section doit dire. `parts` : ses sous-sections
 * (« ### »), imposées elles aussi ; dans une section qui n'en déclare pas, un guide ajoute librement les siennes.
 * Aucun titre ne nomme un système : les mêmes ancres valent d'un guide à l'autre.
 */
export const GUIDE_SECTIONS: readonly GuideSection[] = [
  { title: "Installer", says: "D'où vient l'appli et comment elle se pose ; ce que le système dit d'une appli que son éditeur n'a pas fait signer, et comment s'assurer du fichier ; ce qu'elle attend du système." },
  { title: "Sur cet ordinateur, ou en ligne", says: "La question du premier lancement ; l'appli reliée à un serveur ; « Changer de Pécule… » et « Effacer ce Pécule… » ; la connexion par le navigateur." },
  { title: "Première ouverture", says: "La base créée, le premier membre, le mot de passe, plusieurs membres sur un même compte de l'ordinateur." },
  {
    title: "Au quotidien",
    says: "Ce que l'appli fait de plus qu'une page de Pécule ouverte dans un navigateur.",
    parts: [
      { title: "Fermer la fenêtre, quitter Pécule", says: "Ce que fait la fermeture de la fenêtre, ce qui arrête Pécule, et quand il synchronise." },
      { title: "Les menus et les raccourcis", says: "Où sont les menus, ce qu'ils portent, leurs raccourcis sur le clavier de la personne, ce qui s'y grise." },
      { title: "Imprimer", says: "Ce que « Imprimer… » imprime, et par quel dialogue." },
      { title: "Déposer un document", says: "Les façons de remettre un fichier à l'appli, et où il va." },
      { title: "La fenêtre et l'affichage", says: "La taille de l'affichage, et ce que la fenêtre retient d'un lancement à l'autre." },
      { title: "L'icône de l'appli", says: "Là où le système montre l'appli : son icône, sa pastille, le menu qu'elle porte." },
      { title: "Ouvrir Pécule avec la session", says: "Le réglage, et l'endroit où le système tient cette liste." },
    ],
  },
  { title: "Notifications", says: "Comment les activer, ce que demande le système, quand elles arrivent, où les rétablir." },
  { title: "Relier sa banque", says: "L'adresse de retour à déclarer, la fenêtre où se donne l'accord." },
  { title: "Mot de passe oublié", says: "Le geste, et ce qu'il suppose : avoir la main sur le compte de l'ordinateur." },
  { title: "Sauvegarder", says: "Les trois protections, de la sauvegarde de l'ordinateur à la copie hors de lui ; où une archive se restaure." },
  { title: "Mettre à jour", says: "L'annonce, le bouton, ce que fait l'appli ; reliée à un serveur, ce qui est mis à jour et ce qui ne l'est pas." },
  { title: "Où sont les choses", says: "Le tableau des dossiers et des fichiers ; ce qui écoute, et où." },
  { title: "En cas de souci", says: "Les pannes connues, chacune avec ce qu'il y a à faire." },
  { title: "Désinstaller", says: "Comment retirer l'appli, ce qui reste, comment effacer aussi les données." },
  { title: "Pour qui tient l'appli à la main", says: "Le superviseur lancé seul, la fabrication depuis les sources, les essais." },
];

/** Le nom du fichier d'un guide, dans `docs/guide/`. */
export const guideFile = (system: string) => `appli-${system}.md`;

/** Le titre d'un guide et les lignes de sa fiche, pour un système. */
export const guideTitle = (system: GuideSystem) => `L'appli pour ${GUIDE_SYSTEMS[system].name}`;
export const guideFacts = (system: GuideSystem) => GUIDE_FACTS.map((fact) => fact.replace("{système}", GUIDE_SYSTEMS[system].os));

/** L'ancre que GitHub donne à un titre : en minuscules, sans ponctuation, un tiret par espace. */
export const guideAnchor = (title: string) =>
  title
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");

export type GuideOutline = {
  /** Le titre du guide (« # »), s'il en a un. */
  title: string | null;
  /** La première colonne de la fiche : le tableau posé avant la première section. */
  facts: string[];
  /** Les sections (« ## ») et leurs sous-sections (« ### »), dans l'ordre du texte. */
  sections: { title: string; parts: string[] }[];
};

/** Les lignes d'un texte, sans celles de ses blocs de code : un « # » y est un commentaire, pas un titre. */
function proseLines(markdown: string): { text: string; line: number }[] {
  const lines: { text: string; line: number }[] = [];
  let fenced = false;
  markdown.split("\n").forEach((text, index) => {
    if (/^\s*```/.test(text)) fenced = !fenced;
    else if (!fenced) lines.push({ text, line: index + 1 });
  });
  return lines;
}

/** Ce qu'un guide porte de titres, et les lignes de sa fiche. */
export function guideOutline(markdown: string): GuideOutline {
  const outline: GuideOutline = { title: null, facts: [], sections: [] };
  for (const { text } of proseLines(markdown)) {
    const heading = /^(#{1,3})\s+(.+?)\s*$/.exec(text);
    if (heading) {
      const [, level, title] = heading;
      if (level === "#") outline.title ??= title;
      else if (level === "##") outline.sections.push({ title, parts: [] });
      else outline.sections.at(-1)?.parts.push(title);
      continue;
    }
    // La fiche : un tableau avant la première section. Ni sa ligne d'en-tête, vide, ni son filet ne sont des lignes.
    if (outline.sections.length === 0 && text.trimStart().startsWith("|")) {
      const first = text.split("|")[1]?.trim() ?? "";
      if (first && !/^:?-+:?$/.test(first)) outline.facts.push(first);
    }
  }
  return outline;
}

const quoted = (titles: readonly string[]) => (titles.length ? titles.map((title) => `« ${title} »`).join(", ") : "rien");
const same = (found: readonly string[], wanted: readonly string[]) => found.length === wanted.length && found.every((title, index) => title === wanted[index]);

/** Un mot entier, tel qu'il s'écrit : « Mac » n'est ni dans « machine », ni dans `pecule-mac.sh`. */
const wholeWord = (word: string) => new RegExp(`(?<![\\p{L}\\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "u");

/**
 * Les mots d'un autre système qu'emploie un texte écrit pour `system` — sans système : un texte écrit pour tous,
 * qui n'en nomme aucun. Rien quand le texte se lit seul. Vaut pour un guide comme pour un article du manuel
 * (src/lib/manual/appli-bureau.ts), et dans toute langue : ces mots ne se traduisent pas.
 */
export function foreignWords(text: string, system?: GuideSystem): string[] {
  const own: readonly string[] = system ? GUIDE_SYSTEMS[system].words : [];
  const found = new Set<string>();
  for (const other of Object.keys(GUIDE_SYSTEMS) as GuideSystem[]) {
    if (other === system) continue;
    // Le mot d'un autre système peut être aussi un mot de celui-ci (aucun aujourd'hui) : il lui reste permis.
    for (const word of GUIDE_SYSTEMS[other].words) if (!own.includes(word) && wholeWord(word).test(text)) found.add(word);
  }
  return [...found];
}

/**
 * Ce qui écarte un guide du plan, une phrase par écart ; rien quand il le suit. Sont contrôlés : le titre, la fiche,
 * les sections et leur ordre, les sous-sections que le plan impose, et que le guide se lise seul — ni renvoi au
 * guide d'un autre système, ni mot qui le désigne.
 */
export function guideGaps(markdown: string, system: GuideSystem): string[] {
  const gaps: string[] = [];
  const outline = guideOutline(markdown);

  if (outline.title !== guideTitle(system)) gaps.push(`Le titre est « ${outline.title ?? ""} » : le plan demande « ${guideTitle(system)} ».`);

  const facts = guideFacts(system);
  if (!same(outline.facts, facts)) gaps.push(`La fiche en tête porte ${quoted(outline.facts)} : le plan demande ${quoted(facts)}, dans cet ordre.`);

  const wanted = GUIDE_SECTIONS.map((section) => section.title);
  const found = outline.sections.map((section) => section.title);
  if (!same(found, wanted)) {
    const missing = wanted.filter((title) => !found.includes(title));
    const extra = found.filter((title) => !wanted.includes(title));
    if (missing.length) gaps.push(`Il manque ${missing.length > 1 ? "les sections" : "la section"} ${quoted(missing)}.`);
    if (extra.length) gaps.push(`${extra.length > 1 ? "Les sections" : "La section"} ${quoted(extra)} ${extra.length > 1 ? "ne sont" : "n'est"} pas au plan : ce qu'${extra.length > 1 ? "elles disent" : "elle dit"} a sa place dans une section du plan.`);
    if (!missing.length && !extra.length) gaps.push(`Les sections ne sont pas dans l'ordre du plan : ${quoted(wanted)}.`);
  }

  for (const section of GUIDE_SECTIONS) {
    const written = outline.sections.find((candidate) => candidate.title === section.title);
    if (!section.parts || !written) continue;
    const parts = section.parts.map((part) => part.title);
    if (!same(written.parts, parts)) gaps.push(`« ${section.title} » porte ${quoted(written.parts)} : le plan demande ${quoted(parts)}, dans cet ordre.`);
  }

  // Un guide se lit seul.
  const others = (Object.keys(GUIDE_SYSTEMS) as GuideSystem[]).filter((other) => other !== system);
  markdown.split("\n").forEach((text, index) => {
    for (const other of others) if (text.includes(guideFile(other))) gaps.push(`Ligne ${index + 1} : renvoie à ${guideFile(other)}. Un guide se lit seul : ce qui vaut ici s'écrit ici.`);
    for (const word of foreignWords(text, system)) gaps.push(`Ligne ${index + 1} : nomme « ${word} ». Un guide se lit seul, dans les mots de son système.`);
  });

  return gaps;
}

/**
 * Le squelette d'un guide : le plan écrit pour un système, chaque section suivie de ce qu'elle doit dire. C'est de
 * là que part le guide d'un système de plus — une ligne dans `GUIDE_SYSTEMS`, puis ce texte à remplir.
 */
export function guideSkeleton(system: GuideSystem): string {
  const note = (says: string) => `<!-- ${says} -->`;
  const lines = [`# ${guideTitle(system)}`, "", note(GUIDE_INTRO), "", "| | |", "| --- | --- |", ...guideFacts(system).map((fact) => `| ${fact} | … |`)];
  for (const section of GUIDE_SECTIONS) {
    lines.push("", `## ${section.title}`, "", note(section.says));
    for (const part of section.parts ?? []) lines.push("", `### ${part.title}`, "", note(part.says));
  }
  return `${lines.join("\n")}\n`;
}
