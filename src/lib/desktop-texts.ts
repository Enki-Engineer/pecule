import { STOP_TEXTS } from "./desktop-stops.ts";
import { DEFAULT_LANG, LANG_IDS, translate, tk, type Lang } from "./i18n.ts";
import { moduleOfPath } from "./modules.ts";

/*
 * Les mots de la coque de l'appli de bureau (`bureau/src-tauri`) : son menu, son écran de démarrage, ses fenêtres.
 * Elle n'a pas les dictionnaires de l'appli sous la main quand elle s'ouvre — le serveur n'a pas démarré — : ils lui
 * sont donnés dans un fichier, `bureau/src-tauri/textes.json`, fabriqué d'ici par `pnpm exec tsx scripts/bureau-textes.ts`
 * (un test compare). Un texte ajouté ici se traduit comme tout autre texte de Pécule.
 */
export const SHELL_TEXTS = {
  // Menu « Pécule »
  about: tk("À propos de Pécule"),
  update: tk("Rechercher une mise à jour…"),
  settings: tk("Réglages…"),
  services: tk("Services"),
  hide: tk("Masquer Pécule"),
  hideOthers: tk("Masquer les autres"),
  showAll: tk("Tout afficher"),
  quit: tk("Quitter Pécule"),
  // Menu « Fichier » — sous Windows, il tient lieu de menu « Pécule » dans la barre de menus de la fenêtre
  file: tk("Fichier"),
  newOperation: tk("Nouvelle opération…"),
  newConversation: tk("Nouvelle conversation"),
  deposit: tk("Déposer un document…"),
  sync: tk("Synchroniser les banques"),
  print: tk("Imprimer…"),
  // Sous Windows, « Affichage » à la place de « Présentation »
  viewPc: tk("Affichage##menu"),
  // … où un raccourci s'écrit par le nom de ses touches, dans la langue de la personne — les mots de l'écran (`keys`, src/client/keys.ts)
  keyCtrl: tk("Ctrl##touche"),
  keyShift: tk("Maj##touche"),
  // … et, quand Pécule reste ouvert fenêtre fermée, le menu de son icône dans la zone de notification
  openApp: tk("Ouvrir Pécule"),
  // Menu « Édition »
  edit: tk("Édition"),
  undo: tk("Annuler##défaire"),
  redo: tk("Rétablir"),
  cut: tk("Couper"),
  copy: tk("Copier"),
  paste: tk("Coller"),
  selectAll: tk("Tout sélectionner"),
  find: tk("Rechercher…"),
  // Menu « Présentation »
  view: tk("Présentation##menu"),
  reload: tk("Recharger"),
  back: tk("Page précédente"),
  forward: tk("Page suivante"),
  zoomIn: tk("Agrandir"),
  zoomOut: tk("Rétrécir"),
  zoomReset: tk("Taille réelle"),
  fullscreen: tk("Plein écran"),
  assistant: tk("Assistant"),
  assistantFull: tk("Assistant en plein écran"),
  rail: tk("Replier le menu"),
  discreet: tk("Masquer ou afficher les montants"),
  // Menu « Aller » : les écrans de Pécule (`SHELL_SCREENS`)
  go: tk("Aller##menu"),
  goDashboard: tk("Tableau de bord"),
  goOperations: tk("Opérations"),
  goAnalysis: tk("Analyse"),
  goBudget: tk("Budget"),
  goBalances: tk("Soldes à venir"),
  goInvoices: tk("Factures"),
  goWealth: tk("Patrimoine"),
  goProperty: tk("Immobilier"),
  goCrypto: tk("Crypto"),
  goGoals: tk("Objectifs"),
  goProjections: tk("Projections"),
  goIncome: tk("Revenus"),
  goTaxes: tk("Impôts"),
  goRetirement: tk("Retraite"),
  goVault: tk("Coffre"),
  goSchedule: tk("Échéancier"),
  // Menu « Fenêtre »
  window: tk("Fenêtre"),
  minimize: tk("Placer dans le Dock"),
  zoomWindow: tk("Réduire/agrandir"),
  close: tk("Fermer la fenêtre"),
  front: tk("Tout ramener au premier plan"),
  // Menu « Aide »
  help: tk("Aide"),
  manual: tk("Manuel de Pécule"),
  shortcuts: tk("Raccourcis clavier"),
  forgot: tk("Mot de passe oublié…"),
  dataFolder: tk("Ouvrir le dossier des données"),
  logs: tk("Ouvrir les journaux"),
  site: tk("Site de Pécule"),
  // Écran de démarrage
  starting: tk("Pécule démarre…"),
  stepCreate: tk("Création de la base, une seule fois…"),
  stepDatabase: tk("Démarrage de la base…"),
  stepServer: tk("Démarrage de Pécule…"),
  failed: tk("Pécule n'a pas pu démarrer"),
  stopped: tk("Pécule s'est arrêté"),
  retry: tk("Réessayer"),
  technical: tk("Détail technique"),
  // Mise à jour
  upToDate: tk("Pécule est à jour."),
  updateAvailable: tk("Pécule {version} est disponible."),
  updateAsk: tk("L'installer maintenant ? Pécule se ferme le temps de la mise à jour, puis se rouvre."),
  updateInstall: tk("Installer"),
  updateLater: tk("Plus tard"),
  updating: tk("Mise à jour de Pécule…"),
  updateFailed: tk("La mise à jour n'a pas abouti. Pécule reprend avec la version en place."),
  updateUnreachable: tk("La recherche de mise à jour n'a pas abouti : vérifie ta connexion, puis réessaie."),
  // La page des versions a répondu autre chose qu'une version à lire (fichier absent, service en panne) : ce n'est
  // ni « à jour », ni la connexion à vérifier.
  updateNoAnswer: tk("Pécule n'a pas pu lire la page de ses versions pour l'instant : réessaie un peu plus tard. Tu as la version {version}."),
  updateStep: tk("Ta version est trop ancienne pour passer d'un coup à la {version} : installe d'abord la version {palier}. La page de Pécule dit comment."),
  // Sous Linux, l'appli est un fichier, qu'elle remplace elle-même — sauf dépliée dans un dossier, ou rangée là où le
  // compte n'écrit pas : elle dit alors qu'il y a une version, et comment la prendre.
  updateByHand: tk("Pécule {version} est disponible. Ici, l'appli ne peut pas remplacer son fichier elle-même : télécharge la nouvelle version sur pecule.org et mets-la à la place de celle-ci. Tes données ne sont pas touchées."),
  // Questions d'une page (`confirm`), et de la coque
  cancel: tk("Annuler"),
  // Fenêtre de la banque, mot de passe oublié
  bank: tk("Relier ta banque"),
  whichMember: tk("Pour quel membre ?"),
  busy: tk("Pécule n'a pas répondu : réessaie dans un instant."),
  // Où vit Pécule : la question du premier lancement, et « Changer de Pécule… »
  switch: tk("Changer de Pécule…"),
  whereTitle: tk("Où vivront tes données ?"),
  whereHere: tk("sur cet ordinateur"),
  hereTitle: tk("Sur cet ordinateur"),
  hereText: tk("Pécule et sa base tournent ici. Tes données ne sont nulle part ailleurs, et rien ne sort de l'ordinateur."),
  hereStart: tk("Créer mon Pécule ici"),
  hereResume: tk("Reprendre le Pécule de cet ordinateur"),
  onlineTitle: tk("Mon Pécule en ligne"),
  onlineText: tk("Tu as déjà un Pécule installé sur un serveur : l'appli en devient la fenêtre. Tes données restent sur ce serveur — rien n'est copié ni gardé sur cet ordinateur."),
  onlineField: tk("Adresse de ton Pécule : pecule.exemple.fr"),
  onlineOther: tk("Adresse d'un autre Pécule : pecule.exemple.fr"),
  onlineConnect: tk("Me connecter"),
  onlineConnecting: tk("Connexion à {serveur}…"),
  onlineUnreachable: tk("{serveur} ne répond pas : vérifie l'adresse et ta connexion, puis réessaie."),
  onlineNotPecule: tk("{serveur} a répondu, mais ce n'est pas un Pécule : vérifie l'adresse."),
  onlineInsecure: tk("Cette adresse est en http : hors du réseau de la maison, un Pécule ne se joint qu'en https."),
  onlineUnreadable: tk("Cette adresse n'est pas lisible : donne celle de ton Pécule, comme pecule.exemple.fr."),
  // L'écran du lieu, ouvert par « Changer de Pécule… » : un schéma montre où l'appli est reliée, et où elle le
  // serait. Sa légende dit l'état du moment, puis ce que deviendrait chaque lieu qu'on désigne.
  switchWhere: tk("Où veux-tu ouvrir Pécule ?"),
  nowBadge: tk("En ce moment"),
  stay: tk("Y rester"),
  schemaApp: tk("L'appli"),
  schemaHere: tk("Cet ordinateur"),
  schemaServer: tk("Ton serveur"),
  nowHere: tk("En ce moment, l'appli ouvre le Pécule de cet ordinateur. Tout est ici, rien n'en sort."),
  nowOnline: tk("En ce moment, l'appli est la fenêtre de {serveur}. Tes données sont là-bas ; rien n'est gardé ici."),
  ifOnline: tk("Si tu passes en ligne, l'appli devient la fenêtre de ton serveur. Le Pécule de cet ordinateur se met en pause — plus de lecture de tes banques ni d'alertes — et t'attend ici, intact."),
  ifHere: tk("Si tu reviens ici, l'appli rouvre le Pécule de cet ordinateur, tel que tu l'as laissé. Celui de {serveur} ne change pas."),
  ifHereNew: tk("Si tu choisis cet ordinateur, l'appli y crée un Pécule neuf. Celui de {serveur} ne change pas."),
  whereBoth: tk("Pécule peut vivre sur cet ordinateur, ou sur un serveur dont l'appli devient la fenêtre."),
  firstHere: tk("Ici, Pécule et sa base tournent sur cet ordinateur. Rien n'en sort."),
  firstOnline: tk("En ligne, l'appli devient la fenêtre d'un Pécule déjà installé sur un serveur. Rien n'est copié ni gardé ici."),
  // « Effacer ce Pécule… », sur la question du lieu
  hereErase: tk("Effacer ce Pécule…"),
  eraseTitle: tk("Effacer le Pécule de cet ordinateur"),
  eraseAsk: tk("Le Pécule de cet ordinateur part à la corbeille du Mac, avec tout ce qu'il contient : comptes, opérations, documents, réglages et sauvegardes gardées ici. Tant que la corbeille n'est pas vidée, tu peux encore le reprendre. Un Pécule en ligne n'est pas touché."),
  eraseAskPc: tk("Le Pécule de cet ordinateur part à la corbeille de Windows, avec tout ce qu'il contient : comptes, opérations, documents, réglages et sauvegardes gardées ici. Tant que la corbeille n'est pas vidée, tu peux encore le reprendre. Un Pécule en ligne n'est pas touché."),
  eraseAskLinux: tk("Le Pécule de cet ordinateur part à la corbeille, avec tout ce qu'il contient : comptes, opérations, documents, réglages et sauvegardes gardées ici. Tant que la corbeille n'est pas vidée, tu peux encore le reprendre. Un Pécule en ligne n'est pas touché."),
  eraseConfirm: tk("Mettre à la corbeille"),
  erased: tk("Le Pécule de cet ordinateur est dans la corbeille."),
  erasedFolder: tk("Pécule effacé le {date}"),
  eraseRunning: tk("Pécule tourne encore sur cet ordinateur : quitte l'appli, rouvre-la, puis réessaie."),
  eraseFailed: tk("Le Pécule de cet ordinateur n'a pas pu être effacé : rien n'a été touché."),
  eraseKept: tk("Le Pécule de cet ordinateur n'a pas pu aller à la corbeille : il est dans le dossier {dossier}."),
  // La pastille sous Windows : ce qu'un lecteur d'écran en lit sur le bouton de la barre des tâches, et ce que dit
  // l'icône de la zone de notification quand la souris s'y arrête
  toDoCount: tk("À traiter : {n}"),
  // Ouverture de l'appli avec la session
  loginItemFailed: tk("Pécule n'a pas pu régler son ouverture avec la session : {raison}"),
  forgotOnline: tk("Ce Pécule vit sur un serveur : c'est son administrateur qui te redonne un accès, depuis Réglages → Membres."),
  // Sous Linux : l'entrée de l'appli dans le menu des applications du compte (`inscription.rs`). Ce que répond
  // « --desinscrire », sur la sortie du programme, et ce que dit la fenêtre quand le compte refuse l'entrée.
  unregistered: tk("Pécule a retiré ce qu'il avait posé dans ce compte : son entrée au menu des applications, son ouverture avec ta session. Tes données ne sont pas touchées : tu peux supprimer le fichier de l'appli."),
  nothingRegistered: tk("Pécule n'a rien posé dans ce compte, ni au menu des applications ni à l'ouverture de session : rien à retirer."),
  menuEntryFailed: tk("Pécule n'a pas pu régler son entrée dans le menu des applications : {raison}"),
  // … et la raison, quand elle est de Pécule et non du système (`Raison`, bureau/src-tauri/src/textes.rs)
  whyNoProgram: tk("l'appli ne retrouve pas son propre programme"),
  whyNotFromFile: tk("l'appli n'est pas lancée depuis son fichier"),
  whyOtherEntry: tk("le compte porte déjà une entrée qui n'est pas celle de Pécule"),
  whyPathUnwritable: tk("le chemin du fichier de l'appli ne peut pas s'écrire dans cette entrée"),
  whyEntryUnread: tk("le système ne lit pas l'entrée écrite"),
  // Sous Linux, avant toute fenêtre : le système n'a pas les bibliothèques graphiques que la fenêtre lui demande
  // (`appimage::GRAPHIQUES`, bureau/src-tauri/src/appimage.rs). Les paquets sont nommés, jamais une commande à lancer.
  graphicsMissing: tk("Pécule ne peut pas ouvrir sa fenêtre : il manque à cet ordinateur de quoi dessiner à l'écran ({manque}). Installe ce qui le fournit — les paquets « libgles2 » et « libegl1 » sous Debian, Ubuntu ou Linux Mint, « libglvnd-gles » et « libglvnd-egl » sous Fedora, « libglvnd » sous Arch ou Manjaro —, puis rouvre Pécule."),
  // Ce que dit le superviseur quand Pécule ne démarre pas, s'arrête ou ne peut pas donner un lien pour entrer : il
  // l'écrit sous son nom, la coque le rend dans la langue du système (src/lib/desktop-stops.ts).
  ...STOP_TEXTS,
} as const;

export type ShellTextId = keyof typeof SHELL_TEXTS;

/**
 * Les écrans du menu « Aller » de l'appli de bureau, dans l'ordre du menu de l'appli (`NAV`, src/client/nav.ts : un
 * test compare) : le texte de la coque qui nomme l'écran, son adresse, sa famille — un filet sépare deux familles —
 * et, pour les écrans de tous les jours, le chiffre de son raccourci (« ⌘1 »). La coque les lit dans un fichier,
 * `bureau/src-tauri/ecrans.json`, fabriqué d'ici avec ses textes : un écran ajouté au menu de l'appli s'ajoute ici.
 */
export const SHELL_SCREENS: readonly { text: ShellTextId; to: string; group: string; key?: string }[] = [
  { text: "goDashboard", to: "/", group: "accueil", key: "1" },
  { text: "goOperations", to: "/operations", group: "quotidien", key: "2" },
  { text: "goAnalysis", to: "/mois", group: "quotidien", key: "3" },
  { text: "goBudget", to: "/budget", group: "quotidien", key: "4" },
  { text: "goBalances", to: "/soldes", group: "quotidien", key: "5" },
  { text: "goInvoices", to: "/factures", group: "quotidien", key: "6" },
  { text: "goWealth", to: "/patrimoine", group: "patrimoine", key: "7" },
  { text: "goProperty", to: "/immobilier", group: "patrimoine" },
  { text: "goCrypto", to: "/patrimoine/crypto", group: "patrimoine" },
  { text: "goGoals", to: "/objectifs", group: "patrimoine" },
  { text: "goProjections", to: "/projections", group: "patrimoine" },
  { text: "goIncome", to: "/revenus", group: "situation" },
  { text: "goTaxes", to: "/impots", group: "situation" },
  { text: "goRetirement", to: "/retraite", group: "situation" },
  { text: "goVault", to: "/documents", group: "documents", key: "8" },
  { text: "goSchedule", to: "/echeancier", group: "documents", key: "9" },
];

/**
 * Le fichier des écrans que la coque embarque. `module` : l'écran facultatif dont l'adresse dépend — le menu grise
 * celui que le foyer a retiré, que l'écran lui nomme (`shellAction("menu")`).
 */
export function shellScreensFile(): string {
  const screens = SHELL_SCREENS.map((s) => ({ texte: s.text, vers: s.to, famille: s.group, touche: s.key ?? null, module: moduleOfPath(s.to) }));
  return `${JSON.stringify(screens, null, 2)}\n`;
}

/** Les mots de la coque dans une langue. */
export function shellTexts(lang: Lang): Record<ShellTextId, string> {
  return Object.fromEntries(Object.entries(SHELL_TEXTS).map(([id, text]) => [id, translate(lang, text)])) as Record<ShellTextId, string>;
}

/** Le fichier que la coque embarque : chaque langue de Pécule, le français d'abord (il sert de repli). */
export function shellTextsFile(): string {
  const langs = [DEFAULT_LANG, ...LANG_IDS.filter((l) => l !== DEFAULT_LANG)];
  return `${JSON.stringify(Object.fromEntries(langs.map((l) => [l, shellTexts(l)])), null, 2)}\n`;
}
