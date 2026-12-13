# L'appli pour Mac

Pécule sur votre Mac, sans serveur à tenir ni Docker : une appli qui s'ouvre comme les autres, avec sa propre base.
Tout reste sur l'ordinateur. Elle convient à qui veut suivre ses finances depuis **un seul Mac** ; pour ouvrir
Pécule aussi sur un téléphone ou depuis une autre machine, il faut une installation sur un serveur
([Installer Pécule](installation.md)) — et la même appli sait alors s'y relier, comme une simple fenêtre
([Sur cet ordinateur, ou en ligne](#sur-cet-ordinateur-ou-en-ligne)).

| | |
| --- | --- |
| Il faut | un Mac à **puce Apple** (M1 ou plus récent), macOS 14 ou plus récent, 600 Mo de disque |
| Elle embarque | Pécule, Node.js et MySQL (son serveur seul) |
| Elle attend de macOS | rien à installer : sa fenêtre web est celle du système |
| L'appli | `/Applications/Pécule.app` (à défaut, `~/Applications`) |
| Vos données | `~/Library/Application Support/Pecule` |
| Elle n'a pas | l'accès depuis le téléphone, la clé d'accès (on y entre par un mot de passe, si l'on en choisit un), les notifications une fois l'appli quittée |

## Installer

Dans le Terminal (Applications → Utilitaires) :

```sh
curl -fsSL https://github.com/Enki-Engineer/pecule/releases/latest/download/pecule-mac.sh | sh
```

Le script télécharge l'appli de la dernière version, contrôle son empreinte, la pose dans Applications (à défaut,
dans `~/Applications`) et l'ouvre. Relancé plus tard, il la remplace par la dernière version sans toucher aux
données. `PECULE_VERSION=1.50.0` installe une version précise, `PECULE_DOSSIER=…` choisit le dossier.

**Pourquoi une commande ?** L'appli n'est pas signée par un compte Apple payant. Installée ainsi, elle se lance sans
que macOS ne s'y oppose. Téléchargée par un navigateur (`Pecule-mac.zip`, sur la page de la version), macOS la
refuse au premier lancement : il faut alors l'autoriser dans Réglages Système → Confidentialité et sécurité →
« Ouvrir quand même ». L'appli est la même dans les deux cas ; son empreinte est dans `SHA256SUMS-mac`, et son
origine se vérifie par l'attestation de provenance de la version ([Mettre à jour](mise-a-jour.md)).

## Sur cet ordinateur, ou en ligne

Au premier lancement, l'appli demande **où vivront vos données** :

- **Sur cet ordinateur** — Pécule et sa base tournent sur le Mac. Les données sont dans son dossier
  (`~/Library/Application Support/Pecule`), nulle part ailleurs, et rien ne sort de la machine.
- **Mon Pécule en ligne** — vous avez déjà un Pécule installé sur un serveur : donnez son adresse
  (`pecule.exemple.fr`), l'appli en devient la fenêtre. Elle ne lance alors ni base ni serveur, et ne garde sur le
  Mac que ce que sa fenêtre retient : ce choix, la taille de l'affichage, sa taille, sa place et l'écran où elle se
  rouvre. Les données restent sur le serveur ; ce que vous faites dans l'appli se voit aussitôt dans le navigateur
  et sur le téléphone, puisque c'est le même Pécule.

Il n'y a **ni copie ni synchronisation** entre les deux : une appli montre soit le Pécule de l'ordinateur, soit
celui du serveur. Le titre de la fenêtre dit toujours lequel (« Pécule — sur cet ordinateur », ou « Pécule —
pecule.exemple.fr »). « Changer de Pécule… » — dans le menu Pécule, ou dans Réglages → Cet appareil → « Où sont
tes données » — ouvre l'écran du lieu : un schéma y montre l'appli, et le coffre de Pécule là où il vit — sur cet
ordinateur, ou sur un serveur. Le lien d'aujourd'hui est à l'encre ; en désignant l'autre lieu, on voit en or ce
que ce serait, et une phrase dit ce que devient le Pécule qu'on quitte. Rien ne s'arrête tant qu'un autre Pécule
n'est pas choisi : « Y rester » ramène où l'on était. En passant en ligne, le Pécule de l'ordinateur se met en
pause — il ne lit plus les banques et n'envoie plus d'alertes — et se retrouve tel quel quand on y revient ; celui
du serveur reste sur son serveur. Pour porter vos données de l'un à l'autre : une sauvegarde complète, puis sa
restauration.

**Effacer le Pécule de l'ordinateur** se fait sur cette même question : sous « Reprendre le Pécule de cet
ordinateur », « Effacer ce Pécule… ». Après une question qui dit ce qui part, la base, les réglages, les
sauvegardes gardées sur le Mac et les journaux sont réunis dans un dossier « Pécule effacé le … » et mis à la
**corbeille** ; la fenêtre oublie aussi sa session et ce qu'elle gardait pour s'ouvrir vite. Tant que la corbeille
n'est pas vidée, ce Pécule peut être repris : quittez l'appli, puis remettez le contenu de ce dossier dans
`~/Library/Application Support/Pecule`. Un Pécule en ligne n'est jamais touché. C'est le geste à faire après être
passé en ligne pour de bon, si l'on ne veut plus garder sur le Mac l'ancien Pécule de l'ordinateur.

Reliée à un serveur :

- l'adresse est en **https** ; le http n'est admis que pour un serveur de la maison (`http://192.168.1.20:3000`,
  un nom en `.local`) ;
- on se connecte **avec sa clé d'accès, en passant par le navigateur** : la fenêtre d'une appli ne sait pas
  présenter une clé d'accès — macOS ne le permet que pour un domaine que l'appli a déclaré, ce que votre serveur
  n'est pas —, le navigateur si. Sur l'écran de connexion, « Se connecter avec le navigateur » l'ouvre sur votre
  Pécule ; vous vous y connectez comme d'habitude, la page montre le même code court que l'appli, et « Ouvrir
  l'appli » vous y ramène, connecté. Pour passer par un autre navigateur que celui qui s'est ouvert, « Copier le
  lien », sous le code, donne l'adresse de votre demande : collez-la dans cet autre navigateur, sur le même Mac
  (serveur en 1.119.0 au moins). Un Pécule réglé pour n'accepter que les clés d'accès s'ouvre donc aussi dans
  l'appli. Le mot de passe, si vous en avez choisi un, reste proposé. Il faut une appli et un serveur en 1.73.0 au
  moins. N'acceptez sur la page d'accord que la connexion que vous venez de lancer vous-même depuis l'appli, avec
  le même code : c'est ce qui écarte une demande venue d'ailleurs ;
- ou **avec son téléphone, sans passer par le navigateur du Mac** : sur l'écran de connexion, « Se connecter
  avec mon téléphone » montre un QR code que Pécule dessine lui-même. L'appareil photo du téléphone l'ouvre sur
  votre Pécule ; vous vous y connectez comme d'habitude — par la clé d'accès qu'il garde —, la page montre le même
  code court que l'appli, et « Donner mon accord » fait afficher au téléphone un autre code, de huit signes, à
  taper dans l'appli. Il vaut cinq minutes, ne sert qu'une fois, et ne se donne à personne : quelqu'un qui vous le
  demande, par message ou au téléphone, veut entrer à votre place. Ne donnez votre accord que devant un QR code
  que vous venez de scanner vous-même, sur un écran que vous avez sous les yeux. Le même genre de code dépanne le
  passage par le navigateur : si « Ouvrir l'appli » ne ramène rien, la page du navigateur en montre un, et l'appli
  qui attend a un champ pour lui. Il faut un serveur en 1.121.0 au moins, à une adresse que le téléphone sait
  joindre. L'administrateur du Pécule peut couper cette entrée (Réglages → Membres, « Entrer avec son téléphone,
  par un code à taper ») ; sur un Pécule réglé pour n'accepter que les clés d'accès, elle est coupée tant qu'il ne
  l'a pas admise lui-même ;
- la taille de l'affichage, l'icône de l'appli et les notifications de l'ordinateur marchent comme avec le Pécule
  de l'ordinateur ; la mise à jour de l'appli (annoncée sur l'accueil, ou par le menu Pécule) ne touche pas au
  serveur, qui se met à jour de son côté.

## Première ouverture

L'appli crée sa base (quelques secondes, une seule fois), puis demande votre prénom : vous êtes le premier membre
du foyer, et son administrateur. Elle propose ensuite de **protéger votre accès par un mot de passe**. Sans mot de
passe, Pécule s'ouvre sur cet ordinateur sans rien demander — ce qui convient à un Mac que vous êtes seul à
utiliser, avec sa session verrouillée. Le mot de passe se choisit aussi plus tard, dans Réglages → Mon accès.

**Plusieurs membres** partagent la même appli, sur le même compte du Mac : l'administrateur les ajoute dans
Réglages → Membres, et « Choisir son mot de passe », sur la ligne d'un membre, lui fait choisir le sien
dans la fenêtre. Chacun se connecte ensuite avec son prénom et son mot de passe, après « Se déconnecter ».

## Au quotidien

Ce que l'appli fait de plus qu'une page de Pécule ouverte dans un navigateur : ce qui tient à sa fenêtre, à ses
menus et à macOS.

### Fermer la fenêtre, quitter Pécule

Fermer la fenêtre ne quitte pas l'appli : elle reste dans le Dock et continue de synchroniser ; un clic sur son
icône ramène la fenêtre. « Quitter Pécule » (⌘Q) arrête tout, base comprise. **Pécule ne synchronise, et n'envoie
d'alertes, que tant qu'il est ouvert.**

### Les menus et les raccourcis

**La barre des menus** porte tout Pécule, rangé comme macOS range les menus d'une appli. « Fichier » crée et
lance : « Nouvelle opération… » (⌘N) dans un compte tenu à la main, « Nouvelle conversation » avec l'assistant
(⇧⌘N), « Déposer un document… » (⌘O), « Synchroniser les banques » et « Imprimer… » (⌘P). « Aller » ouvre chaque
écran, les plus courants par un raccourci, de ⌘1 à ⌘9 — macOS écrit ces raccourcis pour votre clavier : sur un
clavier français, ce sont les touches des chiffres sans Maj, et le menu affiche « ⌘& » pour la première.
« Réglages… » (⌘,) est dans le menu Pécule, « Rechercher… » (⌘K) dans Édition ; l'assistant (⌘J), le menu replié
et les montants masqués dans Présentation ; le manuel et les raccourcis clavier dans Aide, où le champ de
recherche de macOS retrouve aussi n'importe quel élément des menus.

**Ce qui ne mènerait nulle part y est grisé** : un écran que le foyer a retiré (« Écrans affichés », dans les
réglages du foyer), « Nouvelle opération… » tant que le foyer ne tient aucun compte à la main, et tout ce qui est
de Pécule tant que la fenêtre n'est pas sur lui — sur l'écran de démarrage, ou sur celui où l'on choisit son
Pécule. Reliée à un Pécule en ligne plus ancien que l'appli, celle-ci grise de même les gestes que ce Pécule ne
connaît pas encore.

### Imprimer

« Imprimer… » (⌘P) imprime l'écran où vous êtes, et lui seul — ni le menu, ni la barre du haut, ni l'assistant —,
par le dialogue de macOS : sur papier, ou en PDF. L'écran se range un instant à la largeur de la feuille, en
clair, puis reprend son allure : tableaux et graphiques sont mesurés pour la feuille, et une longue liste se coupe
entre deux lignes. Une fiche ouverte par-dessus l'écran n'est pas imprimée. L'écran est rangé pour la feuille que
le Mac propose, avant que le dialogue s'ouvre : le sens couché choisi dans le dialogue ne l'élargit pas.

### Déposer un document

Un document se dépose d'où que l'on soit : glissé sur la fenêtre de Pécule, quel que soit l'écran, ou sur son
icône dans le Dock — un fichier, plusieurs, ou un dossier entier —, ou choisi par « Déposer un document… » (⌘O).
Il part au Coffre, qui s'ouvre : Pécule l'y range et le lit comme tout dépôt, et rien n'est écrit sans validation.
Un fichier glissé sur l'assistant reste sa pièce jointe. Pécule ne devient pour autant l'appli d'aucun type de
fichier : il n'apparaît ni dans « Ouvrir avec », ni comme appli par défaut. Un dossier glissé sur la fenêtre garde
ses sous-dossiers ; glissé sur l'icône, il arrive par ses fichiers seuls. Des fichiers déposés sur l'icône avant
que Pécule soit ouvert et la session reconnue l'attendent quelques minutes.

### La fenêtre et l'affichage

**La taille de l'affichage** se règle dans Réglages → Langue et apparence (de 75 % à 125 %), ou par le menu
Présentation (⌘+, ⌘−, ⌘0 pour la taille réelle) : l'appli la retient d'une ouverture à l'autre.

**La fenêtre garde la taille et la place que vous lui donnez** : à la prochaine ouverture, elle est là où vous
l'avez laissée, comme vous l'avez laissée — sur le même écran, si vous en avez plusieurs. La première fois, elle
prend la largeur que l'écran permet (1 440 points au plus), là où macOS la pose. Une taille choisie sur un grand
écran est ramenée à l'écran du moment s'il est plus petit, et revient quand le grand écran revient. Si l'écran où
était la fenêtre n'est plus branché, elle s'ouvre sur celui qui reste, et retrouve sa place quand il revient — tant
que vous ne l'avez pas déplacée entre-temps. Le plein écran n'est pas retenu : l'appli se rouvre en fenêtre, à la
taille et à la place qu'elle avait avant.

**Elle se rouvre sur l'écran où vous l'avez quittée** — le budget si vous y étiez, plutôt que le tableau de bord.
Seule l'adresse de l'écran est retenue, ni le filtre ni la fiche ouverte, et pour chaque Pécule le sien : celui de
l'ordinateur, ou celui d'un serveur.

### L'icône de l'appli

**L'icône du Dock** se choisit dans Réglages → Langue et apparence, « Icône dans le Dock » : elle change aussitôt
et reste tant que Pécule est ouvert ; une fois l'appli quittée, le Dock montre de nouveau le coffre d'origine
(macOS ne laisse pas une appli changer son icône au repos).

**L'icône du Dock porte une pastille** : le nombre de lignes de « À traiter », celles du tableau de bord. Elle suit
ce qui est classé ou réglé, fenêtre fermée comprise, et disparaît quand il n'y a plus rien à faire. Elle se coupe
dans Réglages → Cet appareil, « Pastille sur l'icône du Dock ».

**Le menu du Dock** (clic droit sur l'icône de Pécule) mène droit à la recherche, à une conversation neuve, aux
cinq premiers écrans et à la synchronisation des banques ; fenêtre fermée, elle revient sur ce qu'on a choisi.

### Ouvrir Pécule avec la session

Réglages → Cet appareil → « Ouvrir Pécule à l'ouverture de session » lance l'appli quand vous ouvrez votre
session. C'est macOS qui tient cette liste (Réglages Système → Général → Ouverture) : si vous y retirez Pécule,
c'est là qu'il se remet — l'écran de Pécule le dit et y renvoie.

## Notifications

Réglages → Notifications → « Activer sur cet ordinateur ». macOS demande une fois son accord (« Pécule
souhaite vous envoyer des notifications ») ; ensuite les alertes de Pécule — opérations à classer, prélèvement
inhabituel, solde bas, échéances… — arrivent par le centre de notifications du Mac, et un clic ouvre l'écran
concerné. Les types d'alerte se choisissent au même endroit, comme sur un téléphone.

Elles arrivent **tant que l'appli tourne**, fenêtre fermée comprise (elle reste dans le Dock). Une fois l'appli
quittée, plus rien n'arrive : réveiller une appli fermée passe par le service de notifications d'Apple, réservé aux
applis de son programme payant.

La question de macOS ne reste que **quelques secondes** en haut à droite de l'écran, et une question restée sans
réponse vaut un refus. L'accord peut encore être donné après coup — dans le centre de notifications, ou dans
Réglages Système → Notifications → Pécule, que le bouton « Ouvrir les réglages de l'ordinateur » ouvre : l'écran
de Pécule le voit dans les secondes qui suivent, ou au retour sur sa fenêtre, et termine l'activation de lui-même.

## Relier sa banque

Comme sur un serveur, par Enable Banking ([le guide](../connecteurs/enable-banking.md)), avec une différence :
l'adresse de retour à déclarer chez Enable Banking est celle que l'appli affiche, de la forme
`https://localhost:<port>/reglages/comptes`. Personne ne sert cette adresse : l'appli la reconnaît au retour de la
banque et reprend la main. L'accord se donne dans une fenêtre à part, dont le titre dit toujours chez qui vous
êtes ; elle se referme d'elle-même.

L'import d'un fichier de la banque (OFX, QIF, CSV), l'assistant et tout le reste marchent comme ailleurs.

## Mot de passe oublié

Menu Aide → « Mot de passe oublié… » : l'appli ouvre l'écran où choisir un nouveau mot de passe (s'il y a plusieurs
membres, elle demande lequel). Il n'y a pas de code à recevoir : avoir la main sur ce Mac suffit — voir
[ce que cela veut dire pour la sécurité](../../SECURITY.fr.md). Reliée à un Pécule en ligne, l'appli n'y peut
rien : c'est l'administrateur du serveur qui redonne un accès, depuis Réglages → Membres.

## Sauvegarder

Vos données ne sont que sur ce Mac. Trois protections, de la plus simple à la plus sûre :

- **Time Machine**, ou toute sauvegarde du Mac, qui emporte `~/Library/Application Support/Pecule` — réglages
  compris (ils portent le secret qui chiffre les clés gardées en base : sans eux, une copie de la base ne suffit
  pas). À copier de préférence quand l'appli est quittée.
- **Les sauvegardes de Pécule** : Réglages → Sauvegardes. Une archive complète se télécharge
  à la demande, et Pécule peut en écrire une de lui-même, chaque jour ou chaque semaine, quand il est ouvert, dans
  `~/Library/Application Support/Pecule/sauvegardes`.
- **La copie hors de l'ordinateur** : chaque sauvegarde automatique part, chiffrée, sur un stockage à vous. C'est
  la seule qui protège de la perte ou de la panne du Mac.

Une archive de sauvegarde se restaure dans n'importe quelle installation de Pécule — une autre appli de bureau,
quel que soit son système, ou un serveur : à l'écran « Bienvenue dans Pécule » d'une installation neuve, « J'ai
une sauvegarde : la restaurer ». C'est aussi le chemin pour passer d'un serveur à l'appli, ou l'inverse.

## Mettre à jour

L'accueil annonce une version plus récente dès qu'elle est publiée, avec ce qui change : « Mettre à jour »
l'installe, « Plus tard » remet l'annonce à la version suivante. Le même bouton est dans Réglages → Mises à jour, et
le menu Pécule → « Rechercher une mise à jour… » pose la question à tout moment. L'appli télécharge la version,
**vérifie sa signature** — celle du projet, que l'appli connaît —, se remplace et se rouvre ; avant de modifier la
base, Pécule en garde lui-même une sauvegarde complète.

Chaque version de Pécule porte son appli pour Mac : une version n'est publiée que si l'appli a passé ses essais. Si
la page des versions ne répond pas au moment où vous posez la question, « Rechercher une mise à jour… » dit
qu'elle n'a pas pu la lire et rappelle la version que vous avez : rien n'est perdu, la recherche se refait un peu
plus tard.

Reliée à un Pécule en ligne, l'appli est annoncée de même quand elle est en retard, à chaque membre qui s'en sert :
la fenêtre dit sa version au serveur, qui connaît la dernière publiée. « Mettre à jour » ne met à jour que l'appli de
cet ordinateur, après votre accord ; le serveur se met à jour de son côté, par son administrateur.

## Où sont les choses

| | |
| --- | --- |
| `/Applications/Pécule.app` | l'appli, avec Node.js et MySQL |
| `~/Library/Application Support/Pecule/base` | la base MySQL |
| `…/Pecule/reglages/pecule.env` | les secrets de l'installation, tirés à la première ouverture — à ne jamais publier |
| `…/Pecule/sauvegardes` | les sauvegardes écrites par Pécule |
| `…/Pecule/journaux` | ce que disent l'appli, le serveur et la base, chaque ligne à son heure (menu Aide → « Ouvrir les journaux ») ; `coque.log` : ce que le Mac a répondu pour les notifications |
| `…/Pecule/fenetre.json` | ce que la fenêtre retient : où vivent les données, la taille de l'affichage, la taille et la place de la fenêtre, l'écran où elle se rouvre |

Rien ne sort de la machine : Pécule n'écoute que sur `127.0.0.1`, et sa base n'a aucun port. Un assistant installé
sur le même Mac (Claude Code, Cursor…) peut se brancher au serveur MCP de Pécule, à l'adresse que donne Réglages →
Accès extérieurs, tant que l'appli est ouverte — l'accord se donne dans le navigateur, où l'on se connecte par
son mot de passe : il en faut donc un. Un assistant en ligne, lui, ne peut pas joindre un Pécule qui ne sort pas
du Mac.

## En cas de souci

- **L'appli dit qu'elle n'a pas pu démarrer** : l'écran donne la raison et ouvre les journaux. Le plus souvent, un
  autre programme tient son port : le fermer, puis « Réessayer ».
- **L'appli dit que Pécule s'est arrêté** : sa base ou son serveur s'est arrêté pendant que vous vous en serviez.
  L'écran dit lequel et ce qu'il y a à faire ; « Réessayer » relance Pécule, et rien de ce qui était enregistré n'est
  perdu. Les dernières lignes du journal sont repliées sous « Détail technique » : c'est ce qu'il faut joindre si
  vous demandez de l'aide.
- **« Pécule » est endommagé, ou ne peut pas être ouvert** : l'appli a été téléchargée par un navigateur. Réglages
  Système → Confidentialité et sécurité → « Ouvrir quand même », ou réinstaller par
  [la commande d'installation](#installer).
- **Après une sauvegarde restaurée, la banque, l'IA ou les cryptos ne se lisent plus** : c'est attendu. Les clés
  enregistrées dans Pécule sont chiffrées par un secret propre à chaque installation ; une sauvegarde les emporte
  fermées, et seule l'installation d'origine les ouvre. Pécule dit lesquelles redonner sous « À reconnecter », à
  l'ouverture et dans Réglages → Comptes et banques : Enable Banking, le fournisseur d'IA, chaque compte crypto
  (le retirer, puis l'ajouter de nouveau). Les accords donnés aux banques, eux, sont dans la sauvegarde : inutile
  de les redonner. Si le Pécule d'origine reste en service,
  les deux lisent les mêmes accords, et se partagent le nombre de lectures que la banque admet par jour.
- **« Cours non mis à jour »** : la source des cours (CoinGecko, Yahoo Finance) n'a pas répondu — ordinateur hors
  réseau, ou réseau d'entreprise qui la bloque. L'alerte nomme la source et la cause ; les cours reviennent à la
  synchronisation suivante. Sur un réseau d'entreprise qui inspecte le trafic, l'appli se fie aux certificats que
  le Mac reconnaît (Trousseau), comme un navigateur.
- **Tout arrêter à la main** : quitter l'appli suffit. Si un processus restait après un plantage, rouvrir l'appli
  l'arrête d'abord.

## Désinstaller

Mettre l'appli à la corbeille. Vos données restent dans `~/Library/Application Support/Pecule` : les supprimer
efface le foyer, ses documents et ses sauvegardes locales — téléchargez d'abord une sauvegarde complète si vous
pourriez y revenir. Avant de retirer l'appli, « Changer de Pécule… » puis « Effacer ce Pécule… » fait la même
chose depuis l'appli, en passant par la corbeille.

## Pour qui tient l'appli à la main

L'appli lance un superviseur, `scripts/bureau.mjs`, qui fait tout sauf la fenêtre. Il se lance aussi seul, depuis
l'archive prête à l'emploi ou le dépôt, avec un MySQL 8.4 déplié — Pécule s'ouvre alors dans le navigateur (la
banque ne s'y relie pas : il lui faut la fenêtre de l'appli, ou une adresse en https) :

```sh
node scripts/bureau.mjs --mysql <dossier de MySQL> --ouvrir     # Ctrl-C arrête tout proprement
node scripts/bureau.mjs --etat                                  # tourne-t-il, à quelle adresse ?
node scripts/bureau.mjs --arreter
```

Fabriquer l'appli depuis les sources : `node bureau/fabriquer.mjs` (il faut pnpm et Rust) ; ses essais sont dans
`bureau/essais/`.
