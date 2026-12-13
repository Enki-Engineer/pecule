import type { GuideSystem } from "../desktop-guide.ts";
import { tk } from "../i18n.ts";
import type { ManualArticle, ManualBlock } from "../manual.ts";

/*
 * Les articles « L'appli pour … » du manuel : un par système, tous écrits sur un seul plan, et chacun se lit seul —
 * qui a un PC n'a pas à ouvrir l'article du Mac pour comprendre le sien. C'est la règle des guides de l'appli de
 * bureau (src/lib/desktop-guide.ts, docs/guide/appli-<système>.md), tenue ici par la forme : le plan est une liste
 * de points (`DESKTOP_POINTS`), et un article est la fiche d'un système, qui dit chaque point dans ses mots
 * (`DESKTOP_ARTICLES`). Une fiche à qui il manque un point ne compile pas ; un système ajouté aux guides
 * (`GUIDE_SYSTEMS`) sans sa fiche non plus.
 *
 * Ce qui se dit dans les mêmes mots partout est écrit une fois (`DESKTOP_SHARED`) et ne nomme aucun système — de
 * même ce que disent d'une seule voix les systèmes où la barre de menus est dans la fenêtre de l'appli
 * (`DESKTOP_BAR_IN_WINDOW`) ; ce qui n'existe que sur un système se range à la suite du point qui en parle (`own`).
 * Un article ne renvoie pas à celui d'un autre système et ne le nomme pas : ni « la même appli que… », ni « comme
 * sur… », ni « il n'y a pas de… » — un test le refuse, dans les cinq langues.
 */

/** La forme d'un point dans l'article : un paragraphe, un élément de la liste « au quotidien », ou un encadré. */
type PointForm = "text" | "item" | "warning" | "note";

/** Le plan : les points, dans l'ordre, avec leur forme et ce que chacun doit dire. */
export const DESKTOP_POINTS = [
  { id: "installer", as: "text", says: "Par quoi l'appli s'installe, ce que le système dit d'une appli dont il ne connaît pas l'éditeur, et où trouver de quoi vérifier le fichier." },
  { id: "lieu", as: "text", says: "La question du premier lancement : les données sur cet ordinateur, ou l'appli comme fenêtre d'un Pécule en ligne." },
  { id: "changer", as: "text", says: "Le titre de la fenêtre dit où sont les données ; « Changer de Pécule… », où il se trouve, et que rien ne bouge avant le choix." },
  { id: "effacer", as: "text", says: "« Effacer ce Pécule… » : ce qui part, par la corbeille du système, et ce qui n'est pas touché." },
  { id: "seul", as: "text", says: "Tout tourne sur l'ordinateur : ni serveur à tenir, ni commande à lancer." },
  { id: "acces", as: "item", says: "Le mot de passe, et ce qui se passe sans lui." },
  { id: "fermer", as: "item", says: "Ce que fait la fermeture de la fenêtre, ce qui quitte Pécule, et quand il synchronise." },
  { id: "menus", as: "item", says: "La barre de menus : où elle est, ce que porte chaque menu, les raccourcis, ce qui s'y grise." },
  { id: "imprimer", as: "item", says: "« Imprimer… » : l'écran où l'on est, rangé pour la feuille." },
  { id: "deposer", as: "item", says: "Les façons de déposer un document d'où que l'on soit." },
  { id: "zoom", as: "item", says: "La taille de l'affichage : le réglage, le menu, les touches." },
  { id: "fenetre", as: "item", says: "La fenêtre garde sa taille et sa place." },
  { id: "ecran", as: "item", says: "L'appli se rouvre sur l'écran où on l'a quittée." },
  { id: "icone", as: "item", says: "L'icône de l'appli suit le logo choisi : où elle se voit, où elle se règle." },
  { id: "raccourcis", as: "item", says: "Ce que propose un clic droit sur l'icône de l'appli." },
  { id: "pastille", as: "item", says: "La pastille de « À traiter » sur l'icône, et où elle se coupe." },
  { id: "session", as: "item", says: "Ouvrir Pécule avec la session — à la suite de la pastille : le réglage est au même endroit —, et qui tient cette liste." },
  { id: "banque", as: "item", says: "L'accord d'une banque se donne dans une fenêtre à part." },
  { id: "oubli", as: "item", says: "Mot de passe oublié : le menu qui le rend." },
  { id: "maj", as: "item", says: "L'annonce d'une version, ce que fait « Mettre à jour », où poser la question soi-même." },
  { id: "sauvegardes", as: "warning", says: "Les données ne sont que sur cet ordinateur : les sauvegardes, et la copie hors de lui." },
  { id: "notifications", as: "text", says: "Activer les notifications, par où elles arrivent, quand, et où les rétablir dans le système." },
  { id: "desinstaller", as: "note", says: "Désinstaller ne touche pas aux données ; seul « Effacer ce Pécule… » les efface." },
  { id: "enLigne", as: "note", says: "Reliée à un Pécule en ligne : la mise à jour ne touche que l'appli de l'ordinateur." },
  { id: "cle", as: "note", says: "Sur un Pécule en ligne, la clé d'accès passe par le navigateur." },
  { id: "code", as: "note", says: "Sur un Pécule en ligne, entrer avec son téléphone : le QR code de l'appli, l'accord, le code à taper — et ce code en secours du passage par le navigateur." },
  { id: "telephone", as: "note", says: "L'appli ne s'ouvre pas depuis un téléphone ; une sauvegarde se restaure d'une installation à l'autre." },
] as const satisfies readonly { id: string; as: PointForm; says: string }[];

export type DesktopPoint = (typeof DESKTOP_POINTS)[number]["id"];

/** Ce qui se dit dans les mêmes mots sur tout système : aucun de ces textes n'en nomme un. */
export const DESKTOP_SHARED = {
  acces: tk("Ton accès se protège par un mot de passe, à choisir dans [[Réglages]] → [[Mon accès]] ; sans lui, Pécule s'ouvre sur cet ordinateur sans rien demander."),
  imprimer: tk("« [[Imprimer…]] » imprime l'écran où tu es, et lui seul — sans le menu ni l'assistant —, sur papier ou dans un fichier PDF. L'écran se range un instant à la largeur de la feuille, en clair, puis reprend son allure ; une longue liste se coupe entre deux lignes."),
  fenetre: tk("La fenêtre garde sa taille et l'endroit où tu la poses : à la prochaine ouverture, elle est là où tu l'as laissée, comme tu l'as laissée. Sur un écran plus petit, elle se fait à sa mesure ; si l'écran où elle était n'est plus branché, elle s'ouvre sur celui que tu as."),
  ecran: tk("L'appli se rouvre sur l'écran où tu l'as quittée : le budget si tu y étais, plutôt que le tableau de bord."),
  banque: tk("Quand tu relies ta banque, l'accord se donne dans une fenêtre à part, qui se referme d'elle-même."),
  oubli: tk("Mot de passe oublié : ouvre le menu Aide de l'appli, puis « [[Mot de passe oublié…]] »."),
  enLigne: tk("Reliée à un Pécule en ligne, l'appli est annoncée de même quand elle est en retard sur la version publiée, à chaque membre qui s'en sert : [[Mettre à jour]] ne touche qu'à l'appli de cet ordinateur, qui demande d'abord ton accord — jamais au serveur, que son administrateur met à jour de son côté."),
  cle: tk("Sur un Pécule en ligne, la fenêtre de l'appli ne sait pas présenter une clé d'accès : la connexion passe par ton navigateur. Sur l'écran de connexion, [[Se connecter avec le navigateur]] l'ouvre sur ton Pécule : tu t'y connectes comme d'habitude, tu vérifies que le code affiché est celui que montre l'appli, puis [[Ouvrir l'appli]] te ramène dans l'appli, connecté. Pour passer par un autre navigateur que celui qui s'est ouvert, [[Copier le lien]], sous le code, donne l'adresse de ta demande : colle-la dans cet autre navigateur, sur le même ordinateur. Un mot de passe, si tu en as choisi un, marche aussi, dans le navigateur comme dans l'appli."),
  code: tk("Sur un Pécule en ligne, tu peux aussi entrer sans le navigateur de l'ordinateur : [[Se connecter avec mon téléphone]] montre un QR code dans l'appli. Ton téléphone le scanne, tu t'y connectes comme d'habitude, tu vérifies que le code affiché est celui que montre l'appli, puis [[Donner mon accord]] : le téléphone te montre un autre code, à taper dans l'appli. Il vaut cinq minutes, ne sert qu'une fois et ne se donne à personne — quelqu'un qui te le demande veut entrer à ta place. Si rien ne revient du navigateur après [[Ouvrir l'appli]], sa page te donne un code du même genre, à taper dans l'appli qui attend. L'administrateur de ton Pécule peut couper cette entrée, dans [[Réglages]] → [[Membres]]."),
} satisfies Partial<Record<DesktopPoint, string>>;

/** Les points qu'un système dit dans ses mots : tous ceux qui ne sont pas communs. */
type OwnWords = Exclude<DesktopPoint, keyof typeof DESKTOP_SHARED>;

/**
 * Ce que disent dans les mêmes mots les systèmes où la barre de menus est dans la fenêtre de l'appli : aucun de ces
 * textes n'en nomme un.
 */
export const DESKTOP_BAR_IN_WINDOW = {
  changer: tk("Le titre de la fenêtre dit toujours où sont les données : « sur cet ordinateur », ou le nom du serveur. « [[Changer de Pécule…]] », dans le menu [[Fichier]] ou dans [[Réglages]] → [[Cet appareil]], [[Où sont tes données]], ouvre un écran qui montre, par un schéma, où l'appli est reliée en ce moment et où elle le serait. Rien ne bouge tant que tu n'as pas choisi : [[Y rester]] te ramène où tu étais. Si tu passes en ligne, le Pécule de l'ordinateur se met en pause et t'attend, intact ; celui d'un serveur reste sur son serveur. Pour porter tes données de l'un à l'autre, fais une sauvegarde complète puis restaure-la."),
  menus: tk("La barre de menus de la fenêtre mène partout. [[Fichier]] porte ce qui crée et ce qui lance : « [[Nouvelle opération…]] » (Ctrl+N) dans un compte tenu à la main, « [[Nouvelle conversation]] » avec l'assistant (Ctrl+Maj+N), « [[Déposer un document…]] » (Ctrl+O), [[Synchroniser les banques]] et « [[Imprimer…]] » (Ctrl+P) ; puis « [[Réglages…]] » (Ctrl+,) et « [[Fermer la fenêtre]] » (Ctrl+W). [[Aller##menu]] ouvre chaque écran de Pécule, les plus courants par un raccourci, de Ctrl+1 à Ctrl+9 — sur un clavier français, ce sont les touches des chiffres, avec ou sans Maj ; seule celle du 6, qui écrit « - » sans Maj, réduit alors l'affichage (c'est Ctrl −) et demande Maj pour le sixième écran. « [[Rechercher…]] » est dans [[Édition]] ; l'assistant, le menu replié et les montants masqués dans [[Affichage##menu]] ; le manuel (F1) et les [[Raccourcis clavier]] dans [[Aide]]. Chaque menu s'ouvre aussi au clavier, par Alt et sa lettre soulignée. Un écran que ton foyer a retiré y est grisé, comme « [[Nouvelle opération…]] » tant que tu ne tiens aucun compte à la main."),
  zoom: tk("Pour voir tout Pécule en plus petit ou en plus grand : [[Réglages]] → [[Langue et apparence]], [[Taille de l'affichage]], ou le menu Affichage de l'appli (Ctrl + et Ctrl −) ; ou encore, Ctrl enfoncé, la molette de la souris. L'appli retient ton choix d'une ouverture à l'autre."),
} satisfies Partial<Record<OwnWords, string>>;

/** La fiche d'un système : de quoi écrire son article. */
export type DesktopTexts = {
  title: string;
  summary: string;
  /** Chaque point du plan, dans les mots du système. */
  points: Record<OwnWords, string>;
  /** Ce qui n'existe que sur ce système : à la suite du point du plan qui en parle, sous la même forme. */
  own?: Partial<Record<DesktopPoint, string[]>>;
  /** Mots de recherche. */
  words: string;
};

export const DESKTOP_ARTICLES: Record<GuideSystem, DesktopTexts> = {
  mac: {
    title: tk("L'appli pour Mac"),
    summary: tk("Pécule sur ton Mac, avec sa propre base : ce qui change par rapport à un Pécule installé sur un serveur."),
    points: {
      installer: tk("L'appli s'installe par une commande à lancer dans le Terminal, qui la télécharge, contrôle son empreinte, la pose dans Applications et l'ouvre. Elle n'est pas signée par un compte Apple payant : téléchargée par un navigateur, elle est refusée par le Mac au premier lancement, et il faut l'autoriser une fois dans ses réglages, à Confidentialité et sécurité. Le guide de l'appli, sur le site du projet, donne la commande et dit comment vérifier que le fichier est bien celui que le projet a publié."),
      lieu: tk("Au premier lancement, l'appli demande où vivront tes données. [[Sur cet ordinateur]] : Pécule et sa base tournent sur ton Mac, et rien n'en sort. [[Mon Pécule en ligne]] : tu donnes l'adresse d'un Pécule déjà installé sur un serveur, et l'appli en devient la fenêtre — tes données restent sur ce serveur, rien n'est copié ni gardé sur l'ordinateur, et il n'y a aucune synchronisation entre les deux."),
      changer: tk("Le titre de la fenêtre dit toujours où sont les données : « sur cet ordinateur », ou le nom du serveur. « [[Changer de Pécule…]] », dans le menu Pécule ou dans [[Réglages]] → [[Cet appareil]], [[Où sont tes données]], ouvre un écran qui montre, par un schéma, où l'appli est reliée en ce moment et où elle le serait. Rien ne bouge tant que tu n'as pas choisi : [[Y rester]] te ramène où tu étais. Si tu passes en ligne, le Pécule de l'ordinateur se met en pause et t'attend, intact ; celui d'un serveur reste sur son serveur. Pour porter tes données de l'un à l'autre, fais une sauvegarde complète puis restaure-la."),
      effacer: tk("Sur cette question, sous [[Reprendre le Pécule de cet ordinateur]], « [[Effacer ce Pécule…]] » met à la corbeille du Mac tout ce que ce Pécule garde sur l'ordinateur : comptes, opérations, documents, réglages, et les sauvegardes gardées ici. Tant que la corbeille n'est pas vidée, il peut encore être repris ; ensuite, il est perdu. Un Pécule en ligne n'est pas touché."),
      seul: tk("Dans l'appli pour Mac, Pécule et sa base tournent sur ton ordinateur : rien ne sort de la machine, et il n'y a ni serveur à tenir ni commande à lancer."),
      fermer: tk("Fermer la fenêtre ne quitte pas l'appli ; « [[Quitter Pécule]] » arrête tout. Pécule ne synchronise que lorsqu'il est ouvert."),
      menus: tk("La barre des menus du Mac, en haut de l'écran, mène partout. [[Fichier]] porte ce qui crée et ce qui lance : « [[Nouvelle opération…]] » (⌘N) dans un compte tenu à la main, « [[Nouvelle conversation]] » avec l'assistant (⇧⌘N), « [[Déposer un document…]] » (⌘O), [[Synchroniser les banques]] et « [[Imprimer…]] » (⌘P). [[Aller##menu]] ouvre chaque écran de Pécule, les plus courants par un raccourci, de ⌘1 à ⌘9 — le menu les écrit pour ton clavier : sur un clavier français, ce sont les touches des chiffres, sans Maj. « [[Réglages…]] » (⌘,) est dans le menu Pécule, « [[Rechercher…]] » dans [[Édition]] ; l'assistant, le menu replié et les montants masqués dans [[Présentation##menu]] ; le manuel et les [[Raccourcis clavier]] dans [[Aide]]. Un écran que ton foyer a retiré y est grisé, comme « [[Nouvelle opération…]] » tant que tu ne tiens aucun compte à la main."),
      deposer: tk("Un document se dépose d'où que tu sois : glisse-le sur la fenêtre de Pécule, ou sur son icône dans le Dock — un fichier, plusieurs, ou un dossier entier. Il part au [[Coffre]], qui s'ouvre : Pécule l'y range et le lit comme tout dépôt, et rien n'est écrit sans ta validation. Glissé sur l'assistant, un fichier reste sa pièce jointe."),
      zoom: tk("Pour voir tout Pécule en plus petit ou en plus grand : [[Réglages]] → [[Langue et apparence]], [[Taille de l'affichage]], ou le menu Présentation de l'appli (⌘+ et ⌘−). L'appli retient ton choix d'une ouverture à l'autre."),
      icone: tk("L'icône de l'appli dans le Dock suit le logo que tu choisis : [[Réglages]] → [[Langue et apparence]], [[Icône dans le Dock]]."),
      raccourcis: tk("Un clic droit sur l'icône de Pécule, dans le Dock, mène droit à la recherche, à une conversation neuve, aux écrans les plus courants et à la synchronisation des banques — fenêtre fermée comprise."),
      pastille: tk("Dans le Dock, l'icône de Pécule porte une pastille : le nombre de lignes de [[À traiter]]. Elle suit ce que tu classes et ce que tu règles, fenêtre fermée comprise, et se coupe dans [[Réglages]] → [[Cet appareil]], [[Pastille sur l'icône du Dock]]."),
      session: tk("Au même endroit, [[Ouvrir Pécule à l'ouverture de session]] lance Pécule quand tu ouvres ta session sur le Mac. C'est le Mac qui tient cette liste : si tu en retires Pécule dans ses réglages, c'est là qu'il se remet."),
      maj: tk("Quand une version plus récente est publiée, l'accueil l'annonce : [[Mettre à jour]] l'installe — l'appli la télécharge, vérifie sa signature et se rouvre. Le même bouton est dans [[Réglages]] → [[Mises à jour]], et le menu Pécule, « [[Rechercher une mise à jour…]] », pose la question à tout moment."),
      sauvegardes: tk("Tes données ne sont que sur ce Mac : active les sauvegardes dans [[Réglages]] → [[Sauvegardes]], et la copie hors de l'ordinateur si tu le peux — c'est la seule qui protège de la perte du Mac."),
      notifications: tk("Les notifications s'activent dans [[Réglages]] → [[Notifications]], [[Activer sur cet ordinateur]] : le Mac demande une fois son accord, puis les alertes arrivent par son centre de notifications, avec les mêmes choix que sur un téléphone. Elles arrivent tant que Pécule est ouvert, fenêtre fermée comprise ; une fois l'appli quittée, plus rien n'arrive. La question du Mac ne reste que quelques secondes, en haut à droite de l'écran, et vaut un refus si elle reste sans réponse : les notifications se rétablissent alors dans les réglages du Mac, à la rubrique Notifications, et l'écran de Pécule termine l'activation de lui-même."),
      desinstaller: tk("Désinstaller l'appli — la mettre à la corbeille — ne touche pas à tes données : elles restent sur le Mac, dans le dossier de ton compte, et une appli réinstallée les retrouve. Seul « [[Effacer ce Pécule…]] » les efface."),
      telephone: tk("L'appli pour Mac ne s'ouvre pas depuis un téléphone : pour cela, il faut un Pécule installé sur un serveur. Une sauvegarde complète se restaure de l'un à l'autre."),
    },
    words: tk("mac macos bureau desktop ordinateur appli de bureau application dock quitter fenêtre mise à jour de l'appli barre des menus menu aller menu fichier imprimer impression papier pdf nouvelle opération nouvelle conversation clic droit menu du dock pastille ouverture de session démarrage lancer au démarrage dernier écran zoom zoomer dézoomer taille de l'affichage plus petit plus grand notifications alertes centre de notifications changer de pécule réinitialiser remise à zéro effacer supprimer corbeille passer en ligne clé d'accès passkey se connecter avec le navigateur"),
  },
  windows: {
    title: tk("L'appli pour Windows"),
    summary: tk("Pécule sur ton PC, avec sa propre base : ce qui change par rapport à un Pécule installé sur un serveur."),
    points: {
      ...DESKTOP_BAR_IN_WINDOW,
      installer: tk("L'appli s'installe par son installateur, dans ton compte Windows et sans droits d'administrateur. Au premier lancement de l'installateur, Windows prévient qu'il n'en connaît pas l'éditeur : il n'est pas signé par un certificat payant. Le guide de l'appli, sur le site du projet, dit comment vérifier que le fichier est bien celui que le projet a publié."),
      lieu: tk("Au premier lancement, l'appli demande où vivront tes données. [[Sur cet ordinateur]] : Pécule et sa base tournent sur ton PC, et rien n'en sort. [[Mon Pécule en ligne]] : tu donnes l'adresse d'un Pécule déjà installé sur un serveur, et l'appli en devient la fenêtre — tes données restent sur ce serveur, rien n'est copié ni gardé sur l'ordinateur, et il n'y a aucune synchronisation entre les deux."),
      effacer: tk("Sur la question du premier lancement, sous [[Reprendre le Pécule de cet ordinateur]], « [[Effacer ce Pécule…]] » met à la corbeille de Windows tout ce que ce Pécule garde sur l'ordinateur : comptes, opérations, documents, réglages, et les sauvegardes gardées ici. Tant que la corbeille n'est pas vidée, il peut encore être repris ; ensuite, il est perdu. Un Pécule en ligne n'est pas touché."),
      seul: tk("Dans l'appli pour Windows, Pécule et sa base tournent sur ton ordinateur : rien ne sort de la machine, et il n'y a ni serveur à tenir ni commande à lancer."),
      fermer: tk("Fermer la fenêtre quitte l'appli et arrête Pécule avec elle. Pour qu'il reste ouvert, fenêtre fermée : [[Réglages]] → [[Cet appareil]], [[Garder Pécule ouvert, fenêtre fermée]]. Pécule garde alors son icône près de l'horloge, dans la zone de notification : un clic sur elle rouvre la fenêtre ; un clic droit ouvre son menu, qui mène droit à la recherche, à une conversation neuve, aux écrans les plus courants et à la synchronisation des banques, et propose « [[Quitter Pécule]] ». Windows range souvent une icône nouvelle sous la flèche qui précède l'horloge : fais glisser celle de Pécule sur la barre des tâches pour la garder en vue. Pécule ne synchronise, et n'envoie d'alertes, que tant qu'il est ouvert — réduite dans la barre des tâches, sa fenêtre l'est encore."),
      deposer: tk("Un document se dépose d'où que tu sois : glisse-le sur la fenêtre de Pécule — un fichier, plusieurs, ou un dossier entier —, ou choisis « [[Déposer un document…]] » dans le menu [[Fichier]]. Si la fenêtre est derrière une autre, amène le fichier sur le bouton de Pécule dans la barre des tâches sans le lâcher : la fenêtre vient devant, et tu le lâches dessus. Tu peux aussi le glisser sur le raccourci de Pécule, sur le Bureau de Windows : Pécule s'ouvre s'il ne l'était pas, et le prend. Il part au [[Coffre]], qui s'ouvre : Pécule l'y range et le lit comme tout dépôt, et rien n'est écrit sans ta validation. Glissé sur l'assistant, un fichier reste sa pièce jointe."),
      icone: tk("L'icône de l'appli dans la barre des tâches suit le logo que tu choisis : [[Réglages]] → [[Langue et apparence]], [[Icône dans la barre des tâches]]."),
      raccourcis: tk("Un clic droit sur le bouton de Pécule, dans la barre des tâches, ouvre sa liste de raccourcis : la recherche, une conversation neuve, les écrans les plus courants et la synchronisation des banques. Si tu y as épinglé Pécule, elle sert aussi quand il est fermé : il s'ouvre, puis fait ce que tu as choisi."),
      pastille: tk("Dans la barre des tâches, l'icône de Pécule porte une pastille : le nombre de lignes de [[À traiter]], jusqu'à 99. Elle suit ce que tu classes et ce que tu règles, et se coupe dans [[Réglages]] → [[Cet appareil]], [[Pastille sur l'icône de la barre des tâches]]. Fenêtre fermée, quand Pécule reste ouvert près de l'horloge, c'est son icône de la zone de notification qui le dit : elle porte un point rouge tant que quelque chose attend."),
      session: tk("Au même endroit, [[Ouvrir Pécule à l'ouverture de session]] lance Pécule quand tu ouvres ta session sur le PC. Si tu le gardes ouvert, fenêtre fermée, il se lance alors sans montrer sa fenêtre : il est là, près de l'horloge. C'est Windows qui tient cette liste : si tu y coupes Pécule — dans ses paramètres, à Applications → Démarrage —, c'est là qu'il se rétablit."),
      maj: tk("Quand une version plus récente est publiée, l'accueil l'annonce : [[Mettre à jour]] l'installe — l'appli télécharge l'installateur de cette version, vérifie sa signature et se ferme ; l'installateur la remplace, puis la rouvre. Le même bouton est dans [[Réglages]] → [[Mises à jour]], et le menu Aide, « [[Rechercher une mise à jour…]] », pose la question à tout moment."),
      sauvegardes: tk("Tes données ne sont que sur ce PC : active les sauvegardes dans [[Réglages]] → [[Sauvegardes]], et la copie hors de l'ordinateur si tu le peux — c'est la seule qui protège de la perte du PC."),
      notifications: tk("Les notifications s'activent dans [[Réglages]] → [[Notifications]], [[Activer sur cet ordinateur]]. Windows ne pose pas de question : les alertes arrivent aussitôt par son centre de notifications, avec les mêmes choix que sur un téléphone, et un clic ouvre l'écran concerné. Elles n'arrivent que tant que Pécule est ouvert : pour les recevoir fenêtre fermée, garde-le ouvert par « [[Garder Pécule ouvert, fenêtre fermée]] ». Si rien n'arrive, elles sont coupées dans les paramètres de Windows, à Système → Notifications : l'écran de Pécule le dit, et tu les y rétablis."),
      desinstaller: tk("Désinstaller l'appli — dans les paramètres de Windows, à Applications — ne touche pas à tes données : elles restent sur le PC, dans le dossier de ton compte, et une appli réinstallée les retrouve. Seul « [[Effacer ce Pécule…]] » les efface."),
      telephone: tk("L'appli pour Windows ne s'ouvre pas depuis un téléphone : pour cela, il faut un Pécule installé sur un serveur. Une sauvegarde complète se restaure de l'un à l'autre."),
    },
    own: {
      fenetre: [tk("La barre de titre et la barre de menus de la fenêtre prennent le clair ou le sombre de Pécule : celui que tu choisis dans [[Réglages]] → [[Langue et apparence]], ou celui de Windows tant que Pécule le suit.")],
    },
    words: tk("windows pc bureau desktop ordinateur appli de bureau application installateur setup exe smartscreen barre des tâches zone de notification horloge barre de menus menu aller menu fichier imprimer impression papier pdf nouvelle opération nouvelle conversation clic droit raccourcis quitter fenêtre fermée garder ouvert pastille point rouge ouverture de session démarrage lancer au démarrage dernier écran mise à jour de l'appli zoom zoomer dézoomer taille de l'affichage plus petit plus grand notifications alertes centre de notifications changer de pécule réinitialiser remise à zéro effacer supprimer corbeille désinstaller passer en ligne clé d'accès passkey se connecter avec le navigateur"),
  },
  linux: {
    title: tk("L'appli pour Linux"),
    summary: tk("Pécule sur ton ordinateur sous Linux, avec sa propre base : ce qui change par rapport à un Pécule installé sur un serveur."),
    points: {
      ...DESKTOP_BAR_IN_WINDOW,
      installer: tk("L'appli tient en un seul fichier, une AppImage : rien ne s'installe. Tu lui donnes le droit de se lancer — dans les propriétés du fichier, ou par « chmod +x » dans un terminal —, puis tu l'ouvres ; à son premier lancement, elle s'ajoute d'elle-même au menu des applications de ta session, d'où tu l'ouvres ensuite. Linux ne dit rien d'un fichier téléchargé, signé ou non : le guide de l'appli, sur le site du projet, dit comment vérifier que le fichier est bien celui que le projet a publié."),
      lieu: tk("Au premier lancement, l'appli demande où vivront tes données. [[Sur cet ordinateur]] : Pécule et sa base tournent sur ton ordinateur, et rien n'en sort. [[Mon Pécule en ligne]] : tu donnes l'adresse d'un Pécule déjà installé sur un serveur, et l'appli en devient la fenêtre — tes données restent sur ce serveur, rien n'est copié ni gardé sur l'ordinateur, et il n'y a aucune synchronisation entre les deux."),
      effacer: tk("Sur la question du premier lancement, sous [[Reprendre le Pécule de cet ordinateur]], « [[Effacer ce Pécule…]] » met à la corbeille de ton bureau tout ce que ce Pécule garde sur l'ordinateur : comptes, opérations, documents, réglages, et les sauvegardes gardées ici. Tant que la corbeille n'est pas vidée, il peut encore être repris ; ensuite, il est perdu. Un Pécule en ligne n'est pas touché."),
      seul: tk("Dans l'appli pour Linux, Pécule et sa base tournent sur ton ordinateur : rien ne sort de la machine, et il n'y a ni serveur à tenir ni commande à lancer."),
      fermer: tk("Fermer la fenêtre quitte l'appli et arrête Pécule avec elle. Là où ton bureau montre les icônes des applis qui tournent — la zone des icônes d'un tableau de bord —, tu peux le garder ouvert, fenêtre fermée : [[Réglages]] → [[Cet appareil]], [[Garder Pécule ouvert, fenêtre fermée]]. Pécule y garde alors son icône : un clic sur elle rouvre la fenêtre ; son menu mène droit à la recherche, à une conversation neuve, aux écrans les plus courants et à la synchronisation des banques, et propose « [[Quitter Pécule]] ». Le réglage n'est proposé que si ton bureau a de quoi montrer cette icône ; s'il cesse de la montrer, la fenêtre fermée revient d'elle-même à l'écran. Pécule ne synchronise, et n'envoie d'alertes, que tant qu'il est ouvert — réduite, sa fenêtre l'est encore."),
      deposer: tk("Un document se dépose d'où que tu sois : glisse-le sur la fenêtre de Pécule — un fichier, plusieurs, ou un dossier entier —, ou choisis « [[Déposer un document…]] » dans le menu [[Fichier]]. Il part au [[Coffre]], qui s'ouvre : Pécule l'y range et le lit comme tout dépôt, et rien n'est écrit sans ta validation. Glissé sur l'assistant, un fichier reste sa pièce jointe."),
      icone: tk("L'icône de la fenêtre de l'appli suit le logo que tu choisis : [[Réglages]] → [[Langue et apparence]], [[Icône de la fenêtre]]. Ton bureau la montre là où il montre l'icône d'une fenêtre ; sous Wayland, c'est lui qui choisit celle qu'il montre."),
      raccourcis: tk("Un clic droit sur Pécule, au menu des applications ou dans le lanceur de ton bureau, mène droit à la recherche, à une conversation neuve, aux écrans les plus courants et à la synchronisation des banques, là où ton bureau montre les gestes d'une appli. Si Pécule est fermé, il s'ouvre, puis fait ce que tu as choisi."),
      pastille: tk("Là où le lanceur de ton bureau sait l'afficher, l'icône de Pécule porte une pastille : le nombre de lignes de [[À traiter]]. Elle suit ce que tu classes et ce que tu règles, et se coupe dans [[Réglages]] → [[Cet appareil]], [[Pastille sur l'icône de Pécule]] — le réglage n'est proposé que là. Fenêtre fermée, quand Pécule reste ouvert, c'est son icône parmi celles des applis qui tournent qui le dit : elle porte un point rouge tant que quelque chose attend."),
      session: tk("Au même endroit, [[Ouvrir Pécule à l'ouverture de session]] lance Pécule quand tu ouvres ta session. Si tu le gardes ouvert, fenêtre fermée, il se lance alors sans montrer sa fenêtre. C'est ton bureau qui tient cette liste, parmi les applications qu'il lance au démarrage : si tu y coupes Pécule, l'interrupteur se montre éteint, et le rallumer le rétablit."),
      maj: tk("Quand une version plus récente est publiée, l'accueil l'annonce : [[Mettre à jour]] l'installe — l'appli télécharge le fichier de cette version, vérifie sa signature, le met à la place du sien et se rouvre. Là où elle ne peut pas remplacer son fichier — rangé dans un dossier où ton compte n'écrit pas —, elle le dit, et c'est toi qui le remplaces. Le même bouton est dans [[Réglages]] → [[Mises à jour]], et le menu Aide, « [[Rechercher une mise à jour…]] », pose la question à tout moment."),
      sauvegardes: tk("Tes données ne sont que sur cet ordinateur : active les sauvegardes dans [[Réglages]] → [[Sauvegardes]], et la copie hors de l'ordinateur si tu le peux — c'est la seule qui protège de la perte de l'ordinateur."),
      notifications: tk("Les notifications s'activent dans [[Réglages]] → [[Notifications]], [[Activer sur cet ordinateur]]. Ton bureau ne pose pas de question : les alertes arrivent aussitôt par son service de notifications, avec les mêmes choix que sur un téléphone, et un clic ouvre l'écran concerné. Elles n'arrivent que tant que Pécule est ouvert : pour les recevoir fenêtre fermée, garde-le ouvert par « [[Garder Pécule ouvert, fenêtre fermée]] », là où ce réglage est proposé. Si ton bureau n'a pas de service de notifications, l'écran de Pécule le dit ; s'il a coupé celles de Pécule, c'est dans ses réglages qu'elles se rétablissent."),
      desinstaller: tk("Rien n'est installé : pour retirer l'appli, coupe [[Pécule dans le menu des applications]] dans [[Réglages]] → [[Cet appareil]], quitte, puis supprime son fichier. Tes données n'en sont pas touchées : elles restent sur l'ordinateur, dans le dossier de ton compte, et l'appli relancée les retrouve. Seul « [[Effacer ce Pécule…]] » les efface."),
      telephone: tk("L'appli pour Linux ne s'ouvre pas depuis un téléphone : pour cela, il faut un Pécule installé sur un serveur. Une sauvegarde complète se restaure de l'un à l'autre."),
    },
    own: {
      fenetre: [tk("Sous Wayland, une appli ne choisit pas où sa fenêtre se pose : elle retrouve sa taille, et c'est ton bureau qui la place."), tk("La barre de menus de la fenêtre prend le clair ou le sombre de Pécule : celui que tu choisis dans [[Réglages]] → [[Langue et apparence]], ou celui de ta session tant que Pécule le suit.")],
      cle: [
        tk("C'est par son entrée au menu des applications que ton navigateur sait rendre la main à l'appli : garde [[Pécule dans le menu des applications]] allumé, dans [[Réglages]] → [[Cet appareil]]."),
        tk("Sous Linux, tous les navigateurs ne savent pas lire la clé d'accès gardée dans un téléphone : Firefox, par exemple, n'y lit qu'une clé de sécurité, celle qu'on branche à l'ordinateur, et ne montre pas de QR code. La page de connexion de ton Pécule le dit avant que tu essaies, et propose [[Se connecter avec mon téléphone]] : c'est alors Pécule qui montre son propre QR code, que tout navigateur sait afficher. Tu peux aussi entrer avec ton mot de passe, dans le navigateur ou dans l'appli, ou copier le lien de ta demande — [[Copier le lien]] — pour l'ouvrir dans un navigateur qui sait lire ta clé. Si tu n'as pas de mot de passe, il se choisit depuis ton téléphone, dans [[Réglages]] → [[Mon accès]]."),
      ],
    },
    words: tk("linux appimage ubuntu debian fedora arch mint gnome kde plasma xfce cinnamon wayland x11 bureau desktop ordinateur appli de bureau application fichier chmod menu des applications lanceur tableau de bord zone de notification boîte à miniatures systray barre de menus menu aller menu fichier imprimer impression papier pdf nouvelle opération nouvelle conversation clic droit quitter fenêtre fermée garder ouvert pastille point rouge ouverture de session démarrage lancer au démarrage dernier écran mise à jour de l'appli zoom zoomer dézoomer taille de l'affichage plus petit plus grand notifications alertes changer de pécule réinitialiser remise à zéro effacer supprimer corbeille désinstaller passer en ligne clé d'accès passkey se connecter avec le navigateur firefox clé de sécurité clé usb qr code téléphone"),
  },
};

const BLOCK: Record<Exclude<PointForm, "item">, (text: string) => ManualBlock> = {
  text: (text) => text,
  warning: (text) => ({ warning: text }),
  note: (text) => ({ note: text }),
};

/** L'article d'un système, écrit d'après le plan : ses points dans l'ordre, les éléments de liste réunis en une liste. */
export function desktopArticle(system: GuideSystem, texts: DesktopTexts = DESKTOP_ARTICLES[system]): ManualArticle {
  const body: ManualBlock[] = [];
  let list: string[] | null = null;
  for (const point of DESKTOP_POINTS) {
    const said = point.id in DESKTOP_SHARED ? DESKTOP_SHARED[point.id as keyof typeof DESKTOP_SHARED] : texts.points[point.id as OwnWords];
    for (const text of [said, ...(texts.own?.[point.id] ?? [])]) {
      if (point.as === "item") {
        if (!list) body.push({ list: (list = []) });
        list.push(text);
      } else {
        list = null;
        body.push(BLOCK[point.as](text));
      }
    }
  }
  return {
    id: `appli-${system}`,
    title: texts.title,
    summary: texts.summary,
    body,
    links: [
      { to: "/reglages/acces", label: ["Réglages", "Mon accès"] },
      { to: "/reglages/sauvegardes", label: ["Réglages", "Sauvegardes"] },
      { to: "/reglages/appareil#lieu", label: ["Réglages", "Cet appareil"] },
    ],
    words: texts.words,
  };
}

/** Les articles de l'appli de bureau, un par système. */
export const desktopArticles = (): ManualArticle[] => (Object.keys(DESKTOP_ARTICLES) as GuideSystem[]).map((system) => desktopArticle(system));
