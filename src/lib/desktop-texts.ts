import { DEFAULT_LANG, LANG_IDS, translate, tk, type Lang } from "./i18n.ts";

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
  hide: tk("Masquer Pécule"),
  hideOthers: tk("Masquer les autres"),
  showAll: tk("Tout afficher"),
  quit: tk("Quitter Pécule"),
  // Sous Windows, la barre de menus de la fenêtre : « Fichier » à la place du menu « Pécule », « Affichage » à celle de « Présentation »
  file: tk("Fichier"),
  viewPc: tk("Affichage##menu"),
  // Menu « Édition »
  edit: tk("Édition"),
  undo: tk("Annuler##défaire"),
  redo: tk("Rétablir"),
  cut: tk("Couper"),
  copy: tk("Copier"),
  paste: tk("Coller"),
  selectAll: tk("Tout sélectionner"),
  // Menu « Présentation »
  view: tk("Présentation##menu"),
  reload: tk("Recharger"),
  back: tk("Page précédente"),
  forward: tk("Page suivante"),
  zoomIn: tk("Agrandir"),
  zoomOut: tk("Rétrécir"),
  zoomReset: tk("Taille réelle"),
  fullscreen: tk("Plein écran"),
  // Menu « Fenêtre »
  window: tk("Fenêtre"),
  minimize: tk("Placer dans le Dock"),
  close: tk("Fermer la fenêtre"),
  // Menu « Aide »
  help: tk("Aide"),
  manual: tk("Manuel de Pécule"),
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
  // Mise à jour
  upToDate: tk("Pécule est à jour."),
  updateAvailable: tk("Pécule {version} est disponible."),
  updateAsk: tk("L'installer maintenant ? Pécule se ferme le temps de la mise à jour, puis se rouvre."),
  updateInstall: tk("Installer"),
  updateLater: tk("Plus tard"),
  updating: tk("Mise à jour de Pécule…"),
  updateFailed: tk("La mise à jour n'a pas abouti. Pécule reprend avec la version en place."),
  updateUnreachable: tk("La recherche de mise à jour n'a pas abouti : vérifie ta connexion, puis réessaie."),
  updateStep: tk("Ta version est trop ancienne pour passer d'un coup à la {version} : installe d'abord la version {palier}. La page de Pécule dit comment."),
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
  eraseConfirm: tk("Mettre à la corbeille"),
  erased: tk("Le Pécule de cet ordinateur est dans la corbeille."),
  erasedFolder: tk("Pécule effacé le {date}"),
  eraseRunning: tk("Pécule tourne encore sur cet ordinateur : quitte l'appli, rouvre-la, puis réessaie."),
  eraseFailed: tk("Le Pécule de cet ordinateur n'a pas pu être effacé : rien n'a été touché."),
  eraseKept: tk("Le Pécule de cet ordinateur n'a pas pu aller à la corbeille : il est dans le dossier {dossier}."),
  forgotOnline: tk("Ce Pécule vit sur un serveur : c'est son administrateur qui te redonne un accès, depuis Réglages → Membres."),
} as const;

export type ShellTextId = keyof typeof SHELL_TEXTS;

/** Les mots de la coque dans une langue. */
export function shellTexts(lang: Lang): Record<ShellTextId, string> {
  return Object.fromEntries(Object.entries(SHELL_TEXTS).map(([id, text]) => [id, translate(lang, text)])) as Record<ShellTextId, string>;
}

/** Le fichier que la coque embarque : chaque langue de Pécule, le français d'abord (il sert de repli). */
export function shellTextsFile(): string {
  const langs = [DEFAULT_LANG, ...LANG_IDS.filter((l) => l !== DEFAULT_LANG)];
  return `${JSON.stringify(Object.fromEntries(langs.map((l) => [l, shellTexts(l)])), null, 2)}\n`;
}
