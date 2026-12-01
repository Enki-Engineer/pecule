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
  onlineConnect: tk("Me connecter"),
  onlineConnecting: tk("Connexion à {serveur}…"),
  onlineUnreachable: tk("{serveur} ne répond pas : vérifie l'adresse et ta connexion, puis réessaie."),
  onlineNotPecule: tk("{serveur} a répondu, mais ce n'est pas un Pécule : vérifie l'adresse."),
  onlineInsecure: tk("Cette adresse est en http : hors du réseau de la maison, un Pécule ne se joint qu'en https."),
  onlineUnreadable: tk("Cette adresse n'est pas lisible : donne celle de ton Pécule, comme pecule.exemple.fr."),
  switchTitle: tk("Changer de Pécule"),
  switchAsk: tk("L'appli reposera la question du premier lancement : sur cet ordinateur, ou en ligne. Rien n'est effacé : le Pécule de cet ordinateur reste dans son dossier, celui d'un serveur reste sur son serveur. C'est aussi là que le Pécule de cet ordinateur peut être effacé, si tu le demandes."),
  switchConfirm: tk("Changer"),
  // « Effacer ce Pécule… », sur la question du lieu
  hereErase: tk("Effacer ce Pécule…"),
  eraseTitle: tk("Effacer le Pécule de cet ordinateur"),
  eraseAsk: tk("Tout ce que ce Pécule garde sur cet ordinateur part à la corbeille : comptes, opérations, documents, réglages, et les sauvegardes gardées ici. Tant que la corbeille n'est pas vidée, il peut encore être repris ; ensuite, il est perdu. Un Pécule en ligne n'est pas touché."),
  eraseConfirm: tk("Mettre à la corbeille"),
  erased: tk("Le Pécule de cet ordinateur est dans la corbeille."),
  erasedFolder: tk("Pécule effacé le {date}"),
  eraseRunning: tk("Pécule tourne encore sur cet ordinateur : quitte l'appli, rouvre-la, puis réessaie."),
  eraseFailed: tk("Le Pécule de cet ordinateur n'a pas pu être effacé : rien n'a été touché."),
  eraseKept: tk("Le Pécule de cet ordinateur n'a pas pu aller à la corbeille : il est dans le dossier {dossier}."),
  forgotOnline: tk("Ce Pécule vit sur un serveur : c'est son administrateur qui te redonne un accès, depuis Réglages → Compte et sécurité."),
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
