import { BANK_GUIDE_STEPS, WELCOME_STEPS, bankGuide, type BankGuideStep, type BankScope, type WelcomeStep } from "./onboarding.ts";

/*
 * Une étape jointe à une question posée à l'assistant : « Une question ? » dans la présentation de bienvenue,
 * « Demande à l'assistant » sous le guide « Relier ta banque ». L'écran n'envoie que la référence de l'étape ; ce que
 * l'assistant en apprend est écrit ici, à partir de ce que le serveur sait lire lui-même — jamais de ce que l'écran
 * affirmerait. Règles pures ; le texte est lu par l'IA, il reste en français (la réponse, elle, suit la langue du membre).
 */

export type StepRef = { guide: "bienvenue"; step: WelcomeStep } | { guide: "banque"; scope: BankScope; step: BankGuideStep };

/** Identifiant de l'étape, tel qu'il voyage avec la question (`entity.id`). */
export const stepRefId = (ref: StepRef): string => (ref.guide === "bienvenue" ? `bienvenue:${ref.step}` : `banque:${ref.scope}:${ref.step}`);

/** L'étape désignée par un identifiant reçu de l'écran, ou null s'il n'en désigne aucune. */
export function parseStepRef(id: string): StepRef | null {
  const parts = id.split(":");
  if (parts[0] === "bienvenue" && parts.length === 2) {
    const step = WELCOME_STEPS.find((s) => s === parts[1]);
    return step ? { guide: "bienvenue", step } : null;
  }
  if (parts[0] === "banque" && parts.length === 3) {
    const step = BANK_GUIDE_STEPS.find((s) => s === parts[2]);
    return step && (parts[1] === "foyer" || parts[1] === "moi") ? { guide: "banque", scope: parts[1], step } : null;
  }
  return null;
}

/**
 * Où en est la liaison avec la banque, pour une application (celle du foyer, ou celle du membre) : ce que le serveur
 * sait lire, rien de ce que le membre dit avoir fait chez Enable Banking. Aucune clé n'y figure.
 */
export type BankLink = {
  scope: BankScope;
  keySaved: boolean;
  /** La clé enregistrée ne s'ouvre plus (le secret de l'installation a changé) : elle est à redonner. */
  keyUnreadable: boolean;
  /** Ce qu'Enable Banking dit de l'application ; null tant que la clé ne lui a pas parlé. */
  application: { active: boolean; redirectOk: boolean } | null;
  /** Ce qu'Enable Banking a répondu de travers (clé révoquée, service en panne). */
  error: string | null;
  /** Accords que le membre a donnés à ses banques avec cette application. */
  consents: { bank: string; daysLeft: number }[];
  /** Pécule est servi en https : Enable Banking le demande pour son adresse de retour. */
  https: boolean;
};

/** Les quatre temps du guide, tels que les nomme l'écran en français. */
const BANK_STEP_NAMES: Record<BankGuideStep, [title: string, where: string]> = {
  application: ["Crée ton application", "chez Enable Banking"],
  activation: ["Relie tes comptes à l'application", "chez Enable Banking, avec la banque"],
  cle: ["Donne sa clé à Pécule", "dans Pécule"],
  accord: ["Autorise Pécule à lire tes comptes", "dans Pécule, puis chez la banque"],
};

const stepName = (step: BankGuideStep) => `n° ${BANK_GUIDE_STEPS.indexOf(step) + 1} « ${BANK_STEP_NAMES[step][0]} » (${BANK_STEP_NAMES[step][1]})`;

/** Ce que Pécule sait de la liaison, en une suite de faits. */
export function bankLinkSummary(link: BankLink): string {
  const key = link.keySaved && !link.keyUnreadable;
  const facts: string[] = [];
  if (link.keyUnreadable) facts.push("la clé enregistrée ne s'ouvre plus sur cette installation (son secret a changé, ou une sauvegarde a été restaurée ailleurs) : elle est à redonner à l'étape n° 3");
  else if (key) facts.push("Pécule a la clé de l'application");
  else facts.push("Pécule n'a pas encore la clé de l'application");
  if (!key) facts.push("tant qu'il n'a pas la clé, Pécule ne peut pas lire où en est l'application chez Enable Banking : seul l'utilisateur le sait");
  else if (!link.application) facts.push("Enable Banking n'a pas répondu au sujet de l'application");
  else {
    facts.push(link.application.active ? "Enable Banking indique que l'application est active" : "Enable Banking indique que l'application n'est pas encore active : aucun compte ne lui a été relié par « Activate by linking accounts »");
    if (!link.application.redirectOk) facts.push("l'adresse de retour de Pécule n'est pas déclarée dans l'application (« Allowed redirect URLs ») : la banque ne pourra pas ramener l'utilisateur ici");
  }
  if (link.error) facts.push(`message d'Enable Banking : « ${link.error} »`);
  facts.push(
    link.consents.length
      ? `accords donnés avec cette application : ${link.consents.map((c) => `${c.bank} (${c.daysLeft > 0 ? `encore ${c.daysLeft} jours` : "expiré : à redonner"})`).join(", ")}`
      : "aucun accord donné à une banque avec cette application",
  );
  if (!link.https) facts.push("Pécule est ouvert en http, or Enable Banking demande une adresse en https : la liaison ne peut pas aboutir tant que ce n'est pas réglé (en attendant, un fichier de la banque s'importe sans rien relier)");
  const guide = bankGuide({ keySaved: link.keySaved, keyUnreadable: link.keyUnreadable, application: link.application, consents: link.consents.length, declared: { application: false, activation: false } });
  const next = guide.current
    ? key
      ? `Étape qui reste à faire d'après ces faits : ${stepName(guide.current)}.`
      : "Les deux premières étapes se passent chez Enable Banking : Pécule ne les voit pas tant qu'il n'a pas la clé."
    : "La banque est reliée : les comptes arrivent quelques minutes après le premier accord.";
  return `Ce que Pécule sait lire de la liaison avec ${link.scope === "moi" ? "l'application Enable Banking de l'utilisateur (ses comptes à son seul nom)" : "l'application Enable Banking du foyer"} : ${facts.join(" ; ")}. ${next}`;
}

/** Ce que dit chaque étape de la présentation de bienvenue. */
const WELCOME_STEP_NOTES: Record<WelcomeStep, string> = {
  bienvenue: "son accueil : ce qu'est Pécule (il ne fait que lire les comptes, les données restent chez le foyer, chaque membre a sa vue) et le choix de la langue",
  foyer: "son étape « Ton foyer », réservée à l'administrateur : pays, devise et fuseau du foyer, et les écrans facultatifs à garder — tout se revoit dans Réglages → Foyer",
  allure:
    "son étape « À ton goût » : l'allure de l'appli sur cet appareil — le style (Papier, celui d'origine ; Néon : sombre, le menu en dock en bas de la fenêtre ; Carnet : une page de journal, le menu en rubriques en haut), clair, sombre ou comme l'appareil, la couleur des boutons et des liens (le pétrole au départ), la densité de l'affichage sur ordinateur (aérée ou compacte), les thèmes de l'année (fêtes et saisons, aucun au départ) ; le choix s'applique aussitôt, reste propre à chaque appareil et se revoit dans Réglages → Langue et apparence",
  reperes: "son étape « Pour t'y retrouver » : le menu, la recherche, le « ? » d'aide de chaque écran et l'assistant",
  comptes:
    "son étape « Tes comptes », qui demande d'où viendront les opérations : relier sa banque par Enable Banking (lecture seule, gratuit pour un usage personnel), importer un fichier de la banque (OFX, QIF ou CSV, sans IA), déposer ses papiers (relevés en PDF, bulletins de paie, avis d'impôt : lus avec une IA), tenir ses comptes à la main (un compte dont il saisit le solde et les opérations, sans service ni IA — son patrimoine, ses impôts, sa retraite se saisissent de même, chacun sur son écran), ou y revenir plus tard",
  banque: "son étape « Relier ta banque » : le guide Enable Banking en quatre temps (article du manuel : relier-une-banque)",
  ia: "son étape « Brancher une IA » : ce que l'IA ouvre (la lecture des papiers, l'assistant), ce qu'elle coûte, ce qui part chez le fournisseur, et où créer la clé d'API qu'il faut — la fiche de chaque fournisseur donne la marche à suivre et le lien vers sa page ; un abonnement à l'appli Claude, ChatGPT ou Gemini ne remplace pas cette clé, mais certaines formules incluent des crédits d'API, ce que dit la fiche du fournisseur (article du manuel : brancher-ia)",
  pret: "sa dernière étape, qui dit quoi faire ensuite : la visite guidée, classer ses opérations, faire le point avec l'assistant, inviter un autre adulte",
};

/**
 * Le bloc « [Contexte] » d'une question posée depuis une étape. `link` : l'état de la liaison bancaire, quand
 * l'étape s'y rapporte et que le serveur a pu le lire.
 */
export function stepContext(ref: StepRef, link: BankLink | null): string {
  if (ref.guide === "bienvenue") {
    const bank = link && (ref.step === "comptes" || ref.step === "banque") ? ` ${bankLinkSummary(link)}` : "";
    return `[Contexte] L'utilisateur suit la présentation de bienvenue de Pécule (écran /bienvenue, article du manuel : presentation) et pose sa question depuis ${WELCOME_STEP_NOTES[ref.step]}. Il découvre l'appli : réponds simplement, une chose à la fois, sans supposer qu'il connaît déjà les écrans.${bank}`;
  }
  const n = BANK_GUIDE_STEPS.indexOf(ref.step) + 1;
  const [title, where] = BANK_STEP_NAMES[ref.step];
  return (
    `[Contexte] L'utilisateur suit le guide « Relier ta banque » (article du manuel : relier-une-banque) et pose sa question à l'étape n° ${n} sur ${BANK_GUIDE_STEPS.length}, « ${title} » (${where}).` +
    (link ? ` ${bankLinkSummary(link)}` : "") +
    " Pars de ces faits pour dire ce qui bloque et quoi faire, plutôt que de réciter tout le guide."
  );
}
