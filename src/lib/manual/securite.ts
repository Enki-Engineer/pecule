import { tk } from "../i18n.ts";
import type { ManualTheme } from "../manual.ts";

export const securite: ManualTheme = {
  id: "securite",
  title: tk("Sécurité et suivi"),
  hint: tk("Clés d'accès, mot de passe, sauvegarde, mise à jour, accès donnés, journal"),
  articles: [
    {
      id: "cles-d-acces",
      title: tk("Se connecter : clé d'accès ou mot de passe"),
      summary: tk("Face ID, Touch ID ou le code de l'appareil ; un mot de passe là où la clé ne peut pas servir."),
      body: [
        tk("Chaque membre se connecte d'abord avec une clé d'accès, gardée par son appareil et déverrouillée par Face ID, Touch ID ou le code de l'appareil : rien à retenir, et rien à voler sur le serveur."),
        {
          list: [
            tk("Sur l'écran de connexion, touche [[Se connecter]] et valide sur l'appareil."),
            tk("Ta première clé se crée avec le lien d'inscription reçu de l'administrateur."),
            tk("Pas de clé d'accès sur l'appareil que tu as en main ? Sous le bouton, [[Pas de clé d'accès sur cet appareil ?]] dit par où entrer : un lien d'inscription, créé depuis un appareil où tu es déjà connecté ou donné par l'administrateur."),
            tk("Une clé gardée dans un trousseau synchronisé (iCloud, gestionnaire de mots de passe) sert sur tous les appareils qui le partagent."),
          ],
        },
        { tip: tk("Crée une clé sur au moins deux appareils : si l'un est perdu, l'autre te laisse entrer.") },
        tk("Une clé d'accès ne sert qu'à l'adresse de l'installation, en https sur un nom de domaine — ou sur http://localhost, sur la machine elle-même. Sur le réseau de la maison en http, sur une adresse IP, ou sur un appareil qui ne sait pas en garder, Pécule le dit avant que tu essaies et propose un mot de passe."),
        { note: tk("Si l'écran dit que l'adresse de ce Pécule est restée en http dans ses réglages, personne ne peut s'y connecter tant qu'elle n'est pas corrigée, et c'est à la personne qui l'a installé de le faire : derrière un proxy qui le sert en https, Pécule doit recevoir l'adresse ouverte dans le navigateur, même si ce proxy le joint en http.") },
        tk("Un navigateur ne sait pas toujours aller chercher ta clé d'accès là où elle est gardée. Sur un ordinateur, la plupart lisent celle d'un téléphone en montrant un QR code ; d'autres — Firefox sous Linux, par exemple — ne lisent qu'une clé de sécurité, celle qu'on branche à l'ordinateur. Pécule pose la question au navigateur et le dit avant que tu essaies, puis propose [[Se connecter avec mon téléphone]] : il montre son propre QR code, ton téléphone le scanne, tu t'y connectes et tu y donnes ton accord, et le téléphone te montre un code à taper sur l'ordinateur. Ton mot de passe marche aussi ; si tu n'en as pas, il se choisit depuis l'appareil qui garde ta clé, dans [[Réglages]] → [[Mon accès]], avec [[Choisir un mot de passe]]."),
        { warning: tk("Le code que ton téléphone te montre ne se donne à personne : quelqu'un qui te le demande, par message ou au téléphone, veut entrer à ta place. Ne donne ton accord que devant un QR code que tu viens de scanner toi-même, sur un écran que tu as sous les yeux, et si le code court est le même des deux côtés.") },
        {
          list: [
            tk("À l'inscription, touche [[Choisir plutôt un mot de passe]] : douze caractères au moins, une phrase convient très bien."),
            tk("Tu te connectes alors avec ton prénom et lui : [[Se connecter avec un mot de passe]], sur l'écran de connexion."),
            tk("Cinq mots de passe faux de suite ferment la connexion par mot de passe de ce membre une minute, puis de plus en plus longtemps. Sa clé d'accès, s'il en a une, marche toujours."),
          ],
        },
        { warning: tk("En http, le mot de passe et tes données circulent en clair sur le réseau : à garder pour le réseau de la maison. Pour un usage durable, ou hors de chez toi, sers Pécule en https.") },
      ],
      links: [{ to: "/reglages/acces", label: ["Réglages", "Mon accès"] }, { to: "/reglages/membres", label: ["Réglages", "Membres"] }],
      words: tk("mot de passe password passkey connexion login identifiant face id touch id empreinte authentification adresse ip http https réseau local certificat opération annulée clé de sécurité clé usb qr code téléphone firefox linux"),
    },
    {
      id: "appareils",
      title: tk("Ajouter un appareil, en retirer un, se déconnecter"),
      summary: tk("Gérer les clés d'accès, le mot de passe et les sessions ouvertes."),
      body: [
        tk("Tes clés d'accès, ton mot de passe et tes sessions sont dans [[Réglages]] → [[Mon accès]] ; les autres membres, dans [[Réglages]] → [[Membres]]."),
        {
          list: [
            tk("[[Ajouter cet appareil]], sur ta ligne, crée une clé d'accès sur l'appareil que tu utilises."),
            tk("Pour un appareil que tu n'as pas sous la main, [[Lien d'inscription]] donne un lien à y ouvrir, valable sept jours."),
            tk("La corbeille à côté d'une clé la supprime : cet appareil ne pourra plus se connecter. Ta dernière clé ne peut pas être supprimée, sauf si tu as un mot de passe."),
            tk("[[Choisir un mot de passe]], sur ta ligne, t'en donne un ; [[Changer]] redemande l'actuel, et ferme tes autres sessions ; [[Retirer]] le supprime, quand une clé d'accès te laisse entrer."),
            tk("Mot de passe oublié : l'administrateur te donne un [[Lien d'inscription]], qui te laisse en choisir un autre."),
            tk("[[Déconnecter mes autres appareils]] ferme toutes tes autres sessions."),
            tk("[[Se déconnecter]] ferme la session de cet appareil, y arrête les notifications et efface les données qu'il gardait."),
          ],
        },
        { note: tk("Ces gestes ne se font qu'à l'écran, et sont coupés en mode démo. L'administrateur peut supprimer la clé d'un autre membre.") },
        tk("L'administrateur peut activer [[Exiger une clé d'accès de tous les membres]] : plus aucun mot de passe n'est accepté, et ceux qui existent sont effacés. C'est le réglage d'une installation servie en https, où chacun a sa clé."),
        tk("Au même endroit, [[Entrer avec son téléphone, par un code à taper]] admet ou coupe l'entrée par le QR code de Pécule, pour l'écran qui ne sait pas présenter une clé d'accès — l'appli de bureau reliée à un Pécule en ligne, un navigateur qui ne lit qu'une clé de sécurité. Chaque code demande l'accord d'un membre connecté, vaut cinq minutes et ne sert qu'une fois ; cinq codes faux le perdent. L'entrée est admise d'origine là où le mot de passe l'est. Quand la clé d'accès est exigée de tous, elle est coupée tant que l'administrateur ne l'a pas admise lui-même : un code, à la différence d'une clé d'accès, peut se dicter à quelqu'un."),
        tk("Appareil perdu, ou membre qui quitte le foyer : sur la ligne de ce membre, l'administrateur touche [[Couper ses accès]]. Ses clés d'accès, son mot de passe, ses sessions, son lien de calendrier, ses jetons de dépôt, ses applications connectées et les notifications de ses appareils cessent d'un coup. Ses données restent ; un nouveau [[Lien d'inscription]] le fait revenir."),
        tk("Pour un membre qui quitte le foyer pour de bon, [[Retirer du foyer…]] supprime aussi ce qui n'est qu'à lui : voir [Retirer un membre du foyer](/manuel/retirer-membre)."),
      ],
      links: [{ to: "/reglages/acces", label: ["Réglages", "Mon accès"] }, { to: "/reglages/membres", label: ["Réglages", "Membres"] }],
      words: tk("nouvel appareil nouveau téléphone déconnexion appareil perdu volé supprimer une clé session couper les accès révoquer membre parti changer de mot de passe mot de passe oublié"),
    },
    {
      id: "sauvegarde",
      title: tk("Sauvegarder tout Pécule"),
      summary: tk("Une archive de toute la base et de tous les fichiers, à garder en lieu sûr."),
      body: [
        {
          steps: [
            tk("Ouvre [[Réglages]] → [[Sauvegardes]], section [[Sauvegarde complète]]."),
            tk("Touche [[Télécharger la sauvegarde]] et garde Pécule ouvert jusqu'à la fin du téléchargement."),
          ],
        },
        tk("L'archive contient la base entière — opérations, catégories, patrimoine, réglages, conversations avec l'assistant — et tous les fichiers gardés : factures, documents du coffre, logos."),
        { warning: tk("Elle contient les données privées de tous les membres, en clair : range-la dans un endroit sûr.") },
        tk("Pour ne plus avoir à y penser, active [[Écrire une sauvegarde sur le serveur, sans que j'aie à y penser]], section [[Sauvegardes automatiques]] : Pécule en écrit une chaque nuit ou chaque semaine, la relit en entier, et ne garde que les plus récentes. La liste des archives du serveur permet d'en télécharger une ou d'en retirer une ; [[Écrire une sauvegarde maintenant]] en fait une tout de suite."),
        { warning: tk("Ces archives sont sur le même serveur que la base : elles protègent d'une erreur ou d'une mise à jour qui tourne mal, pas de la perte du serveur. Télécharges-en une de temps en temps, et range-la ailleurs.") },
        tk("Si la sauvegarde automatique échoue, ou si aucune sauvegarde n'a été prise depuis un mois, l'administrateur est prévenu par une notification, type [[Sauvegarde automatique en échec, ou aucune sauvegarde depuis un mois]]."),
        tk("Pour qu'une copie parte toute seule ailleurs que sur le serveur, voir [Garder une copie des sauvegardes hors du serveur](/manuel/sauvegarde-hors-serveur)."),
        tk("Une sauvegarde se [restaure](/manuel/restaurer) dans une installation neuve de Pécule. La commande de [mise à jour](/manuel/mise-a-jour) en prend une avant de commencer."),
        { note: tk("Réservé à l'administrateur, à l'écran seulement. Indisponible en mode démo.") },
      ],
      links: [{ to: "/reglages/sauvegardes#sauvegarde", label: ["Réglages", "Sauvegardes"] }],
      words: tk("backup archive exporter mes données export zip copie de sécurité automatique chaque nuit planifiée programmée rotation"),
    },
    {
      id: "sauvegarde-hors-serveur",
      title: tk("Garder une copie des sauvegardes hors du serveur"),
      summary: tk("Une copie chiffrée de chaque sauvegarde automatique, sur un stockage à toi."),
      body: [
        tk("Une sauvegarde gardée sur le même serveur que la base ne protège pas de la perte du serveur. Pécule peut déposer une copie chiffrée de chaque sauvegarde automatique sur un stockage extérieur : compatible S3 (Amazon S3, Backblaze B2, Scaleway, OVH, Cloudflare R2…) ou WebDAV (Nextcloud, kDrive, un NAS…)."),
        {
          steps: [
            tk("Ouvre [[Réglages]] → [[Sauvegardes]], section [[Copie hors du serveur]]."),
            tk("Touche [[Créer la clé de chiffrement]] : Pécule te montre une seule fois ta clé de récupération. Range-la dans ton gestionnaire de mots de passe, coche [[Je l'ai rangée en lieu sûr]], puis touche [[Continuer]]."),
            tk("Choisis [[Compatible S3]] ou WebDAV, donne l'adresse et les identifiants, puis touche [[Essayer et enregistrer]] : Pécule dépose un petit fichier d'essai, le retrouve et le retire avant d'enregistrer quoi que ce soit."),
            tk("Active les sauvegardes automatiques, section [[Sauvegardes automatiques]] : chaque sauvegarde part alors aussi sur ton stockage."),
          ],
        },
        { warning: tk("Sans ta clé de récupération, une copie chiffrée ne peut être relue par personne : ni par toi, ni par Pécule, qui ne la garde pas.") },
        tk("[[Copies gardées sur ce stockage]] règle la conservation : les dernières copies, puis la première de chaque semaine et de chaque mois. Si un envoi échoue, l'archive attend sur le serveur et Pécule réessaie tout seul ; l'administrateur en est prévenu."),
        tk("Pour reprendre une copie, télécharge-la depuis ton stockage, puis [restaure-la](/manuel/restaurer) dans une installation neuve avec ta clé de récupération. Elle se déchiffre aussi sans Pécule, avec l'outil libre « age »."),
        tk("La sauvegarde téléchargée à la main peut être chiffrée de la même façon : coche [[Chiffrer l'archive : elle ne s'ouvrira qu'avec ta clé de récupération]] avant de la télécharger."),
        { note: tk("Réservé à l'administrateur. Indisponible en mode démo.") },
      ],
      links: [{ to: "/reglages/sauvegardes#sauvegardes-dehors", label: ["Réglages", "Sauvegardes"] }],
      words: tk("hors site offsite cloud s3 webdav nextcloud nas backblaze scaleway chiffrement chiffrer age clé de récupération externaliser stockage extérieur copie distante"),
    },
    {
      id: "restaurer",
      title: tk("Restaurer une sauvegarde"),
      summary: tk("Reprendre une sauvegarde complète dans une installation neuve de Pécule."),
      body: [
        tk("Une sauvegarde complète se restaure dans une installation neuve de Pécule — nouveau serveur, changement d'hébergeur, base perdue. Rien ne peut donc être écrasé."),
        {
          steps: [
            tk("Installe Pécule sur le serveur et ouvre le lien du premier démarrage que donne son installation : l'écran [[Bienvenue dans Pécule]] s'affiche tant qu'aucun membre n'existe."),
            tk("Touche [[J'ai une sauvegarde : la restaurer]]. Le lien porte le code d'installation ; si l'écran le demande, la commande affichée sous le champ redonne ce lien."),
            tk("Choisis l'archive sur ton appareil, ou une archive déjà présente sur le serveur, puis touche [[Restaurer cette sauvegarde]]."),
            tk("Garde la page ouverte : Pécule vérifie l'archive, recharge la base et les fichiers, puis redémarre."),
          ],
        },
        tk("Une copie chiffrée (son nom finit par « .age ») demande ta clé de récupération : le champ apparaît quand tu la choisis."),
        tk("À la fin, Pécule dit ce qu'il a retrouvé et ce qu'il reste à faire :"),
        {
          list: [
            tk("Si l'adresse de Pécule a changé, les clés d'accès d'avant ne fonctionnent plus : l'administrateur crée la sienne par le bouton proposé, puis donne un lien d'inscription à chaque membre."),
            tk("Une sauvegarde emporte les clés enregistrées dans l'appli (banque, IA, voix, cours, comptes crypto) fermées : seule l'installation d'origine les ouvre. Reprises ailleurs, elles sont à redonner — Pécule dit lesquelles sous [[À reconnecter]], à l'ouverture et dans [[Réglages]] → [[Comptes et banques]] — et les notifications sont à réactiver sur chaque appareil. Tes comptes, ton historique et les accords donnés aux banques, eux, sont dans la sauvegarde."),
            tk("Les sauvegardes automatiques sont mises en pause sur l'installation restaurée, pour qu'une copie d'essai n'écrive pas à la place de l'installation d'origine : réactive-les dans les réglages quand c'est bien elle qui sert.")
          ],
        },
        { warning: tk("Une archive abîmée, ou faite par une version plus récente de Pécule, est refusée avant que quoi que ce soit soit modifié.") },
        { note: tk("Revenir à une sauvegarde sur une installation déjà en service ne se fait pas dans l'appli : celui qui héberge Pécule la restaure dans une base vide, en ligne de commande.") },
      ],
      words: tk("restauration restore reprendre récupérer nouveau serveur migrer déménager changer d'hébergeur base perdue réinstaller"),
    },
    {
      id: "acces-exterieurs",
      title: tk("Voir et retirer les accès donnés"),
      summary: tk("Banques, applications, jetons, liens : tout ce qui accède à Pécule en ton nom."),
      body: [
        tk("[[Réglages]] → [[Accès extérieurs]] réunit tout ce qui lit Pécule en ton nom. Chaque accès se retire d'un geste."),
        {
          list: [
            tk("Accords donnés aux banques : [[Retirer]], dans le bloc « Enable Banking » de [[Réglages]] → [[Comptes et banques]]."),
            tk("[[Applications connectées]] : les accès accordés à l'appli Claude."),
            tk("Jetons du raccourci iPhone : ils ne permettent que de déposer des fichiers."),
            tk("[[Échéancier dans Calendrier]] : le lien d'abonnement de ton agenda."),
            tk("[[Jetons d'administration]] : tous les droits, au nom de l'administrateur. Révoque celui qui ne sert plus."),
          ],
        },
        { tip: tk("Un jeton ou un lien n'est affiché qu'une fois, à sa création : s'il est perdu, révoque-le et crées-en un autre.") },
      ],
      links: [
        { to: "/reglages/acces-exterieurs", label: ["Réglages", "Accès extérieurs"] },
        { to: "/reglages/connexions?c=banque", label: ["Réglages", "Comptes et banques"] },
      ],
      words: tk("révoquer accès autorisations applications tierces jeton token partage sécurité"),
    },
    {
      id: "mise-a-jour",
      title: tk("Mettre Pécule à jour"),
      summary: tk("Savoir qu'une version est publiée, et l'installer sans risque."),
      body: [
        tk("Pécule ne se met pas à jour tout seul : il prévient l'administrateur, qui lance la mise à jour sur le serveur où Pécule est installé."),
        {
          steps: [
            tk("Ouvre [[Réglages]] → [[Mises à jour]] : tu y lis la version en service et, s'il y en a une plus récente, ce qu'elle apporte. Le menu des réglages signale qu'une version attend."),
            tk("Sur le serveur, dans le dossier de Pécule, lance la commande affichée : elle dépend de la façon dont Pécule est installé (`docker compose pull && docker compose up -d` avec Docker, `node scripts/maj.mjs` sinon)."),
            tk("Elle installe la version et relance Pécule ; une sauvegarde complète est prise avant que la base ne soit modifiée. Pendant le redémarrage, l'appli affiche « Pécule démarre… »."),
          ],
        },
        tk("Une fois par jour, Pécule demande à GitHub si une version plus récente est publiée ; [[Vérifier maintenant]] pose la question tout de suite. L'administrateur peut aussi en être prévenu par une notification, type [[Nouvelle version de Pécule publiée]]."),
        tk("Avant une mise à jour qui change la base, le serveur en garde lui-même une sauvegarde complète : [[Sauvegarde d'avant mise à jour]] dit où se trouve la dernière. Elle sert à revenir en arrière si la mise à jour se passe mal."),
        tk("Après une mise à jour, [[Voir ce que cette version a apporté]], sous la version en service, rappelle ce qu'elle a changé pour le foyer."),
        tk("Quand une version attend, l'accueil et le tableau de bord l'annoncent à l'administrateur : [[Voir ce qu'elle apporte]] déplie ses notes sur place, et [[Voir comment l'installer]] mène à la commande. Sur un autre écran, un message bref le dit une fois, avec le même geste."),
        tk("[[Plus tard]] retire l'annonce de cet appareil jusqu'à la version suivante. Un point la signale toujours sur [[Réglages]], dans le menu de l'appli, puis sur [[Mises à jour]]."),
        { note: tk("Si ta version est très ancienne, Pécule peut demander de passer d'abord par une version intermédiaire : la commande à lancer est alors indiquée à la place.") },
        { note: tk("Réservé à l'administrateur : [[Mises à jour]] n'est au menu des réglages que pour lui, et jamais en mode démo. Rien ne s'installe depuis l'appli ni par l'assistant.") },
        { note: tk("Seule exception : l'appli de bureau, [pour Mac](/manuel/appli-mac), [pour Windows](/manuel/appli-windows) ou [pour Linux](/manuel/appli-linux). Son annonce porte [[Mettre à jour]], et c'est l'appli qui installe sa propre version, sur ton ordinateur.") },
      ],
      links: [{ to: "/reglages/mises-a-jour", label: ["Réglages", "Mises à jour"] }],
      words: tk("update upgrade nouvelle version release nouveautés numéro de version installer la dernière version changelog"),
    },
    {
      id: "suivi-technique",
      title: tk("Alertes techniques, synchronisations et journal"),
      summary: tk("Savoir si tout tourne, et qui a changé quoi."),
      body: [
        tk("[[Réglages]] → [[Suivi technique]] rassemble :"),
        {
          list: [
            tk("[[Alertes]] : les erreurs du serveur, d'une synchronisation ou d'un service de cours, regroupées quand elles se répètent. [[Marquer comme lue]] en retire une. Le menu en porte le nombre."),
            tk("Une alerte de la banque se referme d'elle-même quand ce qu'elle signalait est rentré dans l'ordre : les comptes sont lus de nouveau, ou le connecteur en cause est débranché. Une lecture manquée une fois n'en ouvre pas : Pécule la reprend d'abord."),
            tk("Un écran qui n'a pas pu s'afficher sur l'appareil d'un membre y laisse aussi une alerte, avec l'écran concerné : [[Voir le détail]] donne de quoi chercher (l'erreur, et si l'appareil tournait sur la version en service). L'erreur ne va qu'au serveur de ton installation."),
            tk("[[Synchronisations bancaires]] : les dernières lectures, avec le nombre d'opérations nouvelles et de classements automatiques."),
            tk("[[Journal des modifications]] : qui a changé quoi, depuis l'écran, l'assistant ou une application connectée."),
          ],
        },
        { note: tk("Les alertes sont réservées à l'administrateur ; dans le journal, un membre voit ses propres modifications.") },
        { note: tk("La version de Pécule en service et celle qui est publiée ont leur propre écran, [[Réglages]] → [[Mises à jour]] : voir [Mettre Pécule à jour](/manuel/mise-a-jour).") },
      ],
      links: [{ to: "/reglages/suivi", label: ["Réglages", "Suivi technique"] }],
      words: tk("erreur panne bug synchronisation échouée audit historique des modifications logs"),
    },
    {
      id: "confidentialite",
      title: tk("Où sont mes données"),
      summary: tk("Pécule est hébergé par ton foyer : ce qui sort, et vers qui."),
      body: [
        tk("Tes données sont dans la base de ton installation de Pécule, chez l'hébergeur choisi par ton foyer. Elles ne sont ni vendues, ni partagées, ni utilisées pour de la publicité."),
        {
          list: [
            tk("La banque : un prestataire agréé lit tes comptes avec ton accord, en lecture seule. Pécule ne peut initier aucun paiement."),
            tk("L'IA : si un fournisseur est branché, il reçoit les questions posées à l'assistant et les documents à lire."),
            tk("Les cours : les services de cours de bourse et de cryptomonnaies reçoivent le nom des titres suivis, pas tes montants."),
            tk("Les portefeuilles crypto : l'adresse publique que tu ajoutes est demandée aux services publics qui lisent la blockchain. Ils voient l'adresse, pas ton nom ni le reste de tes comptes."),
            tk("Les exchanges crypto : un compte relié est interrogé par ton installation, avec ta clé en lecture seule, directement chez l'exchange. Rien ne passe par un tiers, et la clé ne permet ni de vendre ni de retirer."),
            tk("Les mises à jour : une fois par jour, le serveur demande à GitHub quelle est la dernière version de Pécule. Aucune donnée du foyer ne part avec la question ; celui qui héberge peut la couper."),
            tk("Les clés saisies dans l'appli sont gardées chiffrées."),
          ],
        },
        tk("Aucun de ces services n'est utilisé sans une décision du foyer. Les pages [Confidentialité](/confidentialite) et [Conditions d'utilisation](/conditions) de ton installation le détaillent."),
      ],
      links: [{ to: "/reglages/connexions", label: ["Réglages", "Comptes et banques"] }],
      words: tk("données personnelles rgpd vie privée hébergement serveur sécurité chiffrement où sont stockées"),
    },
  ],
};
