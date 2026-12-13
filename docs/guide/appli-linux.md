# L'appli pour Linux

Pécule sur votre ordinateur, sans serveur à tenir ni Docker : une appli qui s'ouvre comme les autres, avec sa
propre base. Tout reste sur l'ordinateur. Elle convient à qui veut suivre ses finances depuis **un seul
ordinateur** ; pour ouvrir Pécule aussi sur un téléphone ou depuis une autre machine, il faut une installation sur
un serveur ([Installer Pécule](installation.md)) — et la même appli sait alors s'y relier, comme une simple fenêtre
([Sur cet ordinateur, ou en ligne](#sur-cet-ordinateur-ou-en-ligne)).

| | |
| --- | --- |
| Il faut | un ordinateur **64 bits** (Intel ou AMD), une distribution de 2022 ou plus récente — Ubuntu 22.04, Linux Mint 21, Debian 12, Fedora, Arch et celles qui en viennent —, un bureau (X11 ou Wayland), 600 Mo de disque |
| Elle embarque | Pécule, Node.js, MySQL (son serveur seul) et sa fenêtre web (WebKitGTK) |
| Elle attend de Linux | de quoi dessiner à l'écran, les polices, le son et de quoi ouvrir son fichier — ce que tout bureau installe : [voir plus bas](#ce-que-lappli-attend-de-linux) |
| L'appli | un seul fichier, `Pecule-linux-x86_64.AppImage`, là où vous le rangez — rien ne s'installe |
| Vos données | `~/.local/share/pecule` |
| Elle n'a pas | l'accès depuis le téléphone, la clé d'accès (on y entre par un mot de passe, si l'on en choisit un), les notifications une fois Pécule quitté — fenêtre fermée, elles continuent si vous le gardez ouvert, là où votre bureau le permet (Réglages → Cet appareil) |

## Installer

Téléchargez `Pecule-linux-x86_64.AppImage` sur la [page de la dernière version](https://github.com/Enki-Engineer/pecule/releases/latest).
C'est l'appli entière, en un fichier : **rien ne s'installe**, il ne demande aucun droit d'administrateur. Rangez-le
dans un dossier à vous où il restera — `~/Applications`, par exemple —, donnez-lui le droit de se lancer, puis
lancez-le :

```sh
chmod +x Pecule-linux-x86_64.AppImage
./Pecule-linux-x86_64.AppImage
```

Sans terminal : dans le gestionnaire de fichiers, clic droit sur le fichier → Propriétés → Permissions, cochez ce
qui l'autorise à s'exécuter comme un programme, puis ouvrez-le d'un double clic.

À son premier lancement, Pécule **s'ajoute de lui-même au menu des applications** de votre session, avec son
icône : c'est de là qu'on l'ouvre ensuite. Si vous déplacez ou renommez le fichier, relancez-le une fois depuis sa
nouvelle place : l'entrée du menu le suit. Elle se coupe dans Réglages → Cet appareil, « Pécule dans le menu des
applications » ; Pécule ne touche pas à une entrée du même nom qu'il n'a pas écrite lui-même.

**S'assurer du fichier.** Linux ne dit rien d'un fichier téléchargé : ni avertissement, ni contrôle. Pour vous
assurer qu'il est bien celui que le projet a publié, comparez son empreinte à celle de `SHA256SUMS-linux`, jointe à
la version :

```sh
sha256sum Pecule-linux-x86_64.AppImage
```

Son origine se vérifie aussi par l'attestation de provenance de la version ([Mettre à jour](mise-a-jour.md)).

### Ce que l'appli attend de Linux

Le fichier porte ce qu'il lui faut — sa fenêtre comprise —, sauf ce qui tient à la machine :

- **Un système de 2022 ou plus récent**, sur un processeur Intel ou AMD 64 bits. Le fichier est fabriqué sur
  Ubuntu 22.04, la plus ancienne distribution visée : il s'ouvre sur un système de cet âge ou plus récent, pas sur
  un plus ancien. À chaque version, le fichier entier est essayé sur Ubuntu 24.04 et 26.04 — il l'a été sur
  Ubuntu 22.04 jusqu'à la version 1.115.2 —, et ce qui tourne sans fenêtre — Pécule et sa base — sur Ubuntu 22.04,
  Debian 12 et 13, Fedora, openSUSE Tumbleweed et Arch ; sur une autre distribution, il devrait s'ouvrir de même,
  sans que le projet l'ait vu. Il n'y a pas encore d'appli pour
  les processeurs ARM.
- **De quoi dessiner à l'écran**, qui tient au pilote de la carte graphique : tout bureau l'installe. S'il manque —
  un système installé sans bureau —, l'appli le dit avant d'ouvrir sa fenêtre et nomme les paquets : « libgles2 »
  et « libegl1 » sous Debian, Ubuntu ou Linux Mint, « libglvnd-gles » et « libglvnd-egl » sous Fedora, « libglvnd »
  sous Arch ou Manjaro.
- **De quoi ouvrir son fichier** : une AppImage se monte comme un disque, par FUSE (`fusermount3` ou `fusermount`,
  paquet « fuse3 » ou « fuse »), que les distributions de bureau portent d'origine. S'il manque, le fichier le
  dit, en anglais, et s'arrête (« Cannot mount AppImage, please check your FUSE setup ») : installez ce paquet. Là
  où rien ne se monte, dépliez le fichier une fois, dans un dossier à vous, et lancez l'appli depuis ce dossier :

  ```sh
  ./Pecule-linux-x86_64.AppImage --appimage-extract
  ./squashfs-root/AppRun
  ```

  L'appli marche alors, mais elle ne s'ajoute pas au menu des applications et ne se met pas à jour d'elle-même :
  elle annonce la version suivante, dont le fichier est à déplier de même. L'option `--appimage-extract-and-run`,
  que le fichier propose aussi, n'est pas à conseiller : elle déplie l'appli — 550 Mo — dans le dossier
  temporaire du système, et ne l'en retire pas.
- **Un bureau**, sous X11 ou sous Wayland. Ce que Pécule fait hors de sa fenêtre — ses notifications, son icône
  quand la fenêtre est fermée, sa pastille — passe par les services de ce bureau : chacun n'est proposé que là où
  le bureau a de quoi le faire, et ce guide le dit à chaque fois.

## Sur cet ordinateur, ou en ligne

Au premier lancement, l'appli demande **où vivront vos données** :

- **Sur cet ordinateur** — Pécule et sa base tournent sur l'ordinateur. Les données sont dans son dossier
  (`~/.local/share/pecule`), nulle part ailleurs, et rien ne sort de la machine.
- **Mon Pécule en ligne** — vous avez déjà un Pécule installé sur un serveur : donnez son adresse
  (`pecule.exemple.fr`), l'appli en devient la fenêtre. Elle ne lance alors ni base ni serveur, et ne garde sur
  l'ordinateur que ce que sa fenêtre retient : ce choix, la taille de l'affichage, sa taille, sa place et l'écran où
  elle se rouvre. Les données restent sur le serveur ; ce que vous faites dans l'appli se voit aussitôt dans le
  navigateur et sur le téléphone, puisque c'est le même Pécule.

Il n'y a **ni copie ni synchronisation** entre les deux : une appli montre soit le Pécule de l'ordinateur, soit
celui du serveur. Le titre de la fenêtre dit toujours lequel (« Pécule — sur cet ordinateur », ou « Pécule —
pecule.exemple.fr »). « Changer de Pécule… » — dans le menu Fichier, ou dans Réglages → Cet appareil → « Où sont
tes données » — ouvre l'écran du lieu : un schéma y montre l'appli, et le coffre de Pécule là où il vit — sur cet
ordinateur, ou sur un serveur. Le lien d'aujourd'hui est à l'encre ; en désignant l'autre lieu, on voit en or ce
que ce serait, et une phrase dit ce que devient le Pécule qu'on quitte. Rien ne s'arrête tant qu'un autre Pécule
n'est pas choisi : « Y rester » ramène où l'on était. En passant en ligne, le Pécule de l'ordinateur se met en
pause — il ne lit plus les banques et n'envoie plus d'alertes — et se retrouve tel quel quand on y revient ; celui
du serveur reste sur son serveur. Pour porter vos données de l'un à l'autre : une sauvegarde complète, puis sa
restauration.

**Effacer le Pécule de l'ordinateur** se fait sur cette même question : sous « Reprendre le Pécule de cet
ordinateur », « Effacer ce Pécule… ». Après une question qui dit ce qui part, la base, les réglages, les
sauvegardes gardées sur l'ordinateur et les journaux sont réunis dans un dossier « Pécule effacé le … » et mis à la
**corbeille** de votre bureau ; la fenêtre oublie aussi sa session et ce qu'elle gardait pour s'ouvrir vite. Tant
que la corbeille n'est pas vidée, ce Pécule peut être repris : quittez l'appli, puis remettez le contenu de ce
dossier dans `~/.local/share/pecule`. Là où le système ne saurait que détruire — un dossier de données posé en
mémoire, ou sur un disque qui n'a pas de corbeille —, rien ne part et l'écran dit où le dossier est resté. Un
Pécule en ligne n'est jamais touché. C'est le geste à faire après être passé en ligne pour de bon, si l'on ne veut
plus garder sur l'ordinateur l'ancien Pécule de l'ordinateur.

Reliée à un serveur :

- l'adresse est en **https** ; le http n'est admis que pour un serveur de la maison (`http://192.168.1.20:3000`,
  un nom en `.local`) ;
- on se connecte **avec sa clé d'accès, en passant par le navigateur** : la fenêtre d'une appli ne sait pas
  présenter une clé d'accès. Sur l'écran de connexion, « Se connecter avec le navigateur » ouvre votre navigateur
  sur votre Pécule ; vous vous y connectez comme d'habitude, la page montre le même code court que l'appli, et
  « Ouvrir l'appli » vous y ramène, connecté — le navigateur demande s'il peut ouvrir Pécule. C'est par son
  entrée au menu des applications que le navigateur sait rendre la main à l'appli : gardez-la allumée (Réglages →
  Cet appareil). Pour passer par un autre navigateur que celui qui s'est ouvert, « Copier le lien », sous le code,
  donne l'adresse de votre demande : collez-la dans cet autre navigateur, sur le même ordinateur (serveur en
  1.119.0 au moins). Un Pécule réglé pour n'accepter que les clés d'accès s'ouvre donc aussi dans l'appli. Le mot de
  passe, si vous en avez choisi un, reste proposé, dans le navigateur comme dans l'appli. Il faut un serveur en
  1.73.0 au moins. N'acceptez sur la page d'accord que la connexion que vous venez de lancer vous-même depuis
  l'appli, avec le même code : c'est ce qui écarte une demande venue d'ailleurs ;
- ou **avec son téléphone, sans passer par le navigateur de l'ordinateur** : sur l'écran de connexion, « Se connecter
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
- **tous les navigateurs ne savent pas lire la clé d'accès gardée dans un téléphone.** Firefox ne lit ici qu'une
  clé de sécurité, celle qu'on branche à l'ordinateur : il demande d'« appuyer sur votre clé de sécurité » et ne
  montre pas le QR code par lequel sert la clé d'un téléphone (relevé dans Firefox 153.9 ESR et 162.0). Un serveur
  en 1.115.4 au moins pose la question au navigateur et le dit sur sa page de connexion, avant le geste : entrez
  alors avec votre mot de passe, dans le navigateur ou dans l'appli. Si vous n'en avez pas, il se choisit depuis
  l'appareil qui garde votre clé d'accès, dans Réglages → Mon accès. Chrome lit la clé d'un téléphone si le
  Bluetooth de l'ordinateur est allumé : il montre le QR code, et un iPhone s'y connecte (relevé le 13/12/2026 dans
  Chrome 159 ; Edge aussi d'après le tableau de [passkeys.dev](https://passkeys.dev/device-support/), non essayé
  ici). C'est le navigateur par défaut que l'appli ouvre, et il n'y a pas à en changer pour autant : « Se
  connecter avec mon téléphone », dans l'appli comme sur la page de connexion de ce navigateur, montre le QR code
  de Pécule, que tout navigateur sait afficher (serveur en 1.121.0 au moins) ; et « Copier le lien », aux mêmes
  endroits, donne l'adresse de votre demande, à coller dans un autre navigateur (serveur en 1.119.0 au moins) ;
- la taille de l'affichage, l'icône de l'appli et les notifications de l'ordinateur marchent comme avec le Pécule
  de l'ordinateur ; la mise à jour de l'appli (annoncée sur l'accueil, ou par le menu Aide) ne touche pas au
  serveur, qui se met à jour de son côté.

## Première ouverture

L'appli crée sa base (quelques secondes, une seule fois), puis demande votre prénom : vous êtes le premier membre
du foyer, et son administrateur. Elle propose ensuite de **protéger votre accès par un mot de passe**. Sans mot de
passe, Pécule s'ouvre sur cet ordinateur sans rien demander — ce qui convient à un ordinateur que vous êtes seul à
utiliser, avec sa session verrouillée. Le mot de passe se choisit aussi plus tard, dans Réglages → Mon accès.

**Plusieurs membres** partagent la même appli, sur le même compte de l'ordinateur : l'administrateur les ajoute
dans Réglages → Membres, et « Choisir son mot de passe », sur la ligne d'un membre, lui fait choisir le sien
dans la fenêtre. Chacun se connecte ensuite avec son prénom et son mot de passe, après « Se déconnecter ».

## Au quotidien

Ce que l'appli fait de plus qu'une page de Pécule ouverte dans un navigateur : ce qui tient à sa fenêtre, à ses
menus et au bureau de votre session.

### Fermer la fenêtre, quitter Pécule

Fermer la fenêtre quitte l'appli, serveur et base arrêtés avec elle. **Pécule ne synchronise, et n'envoie
d'alertes, que tant qu'il est ouvert** (réduite, sa fenêtre compte pour ouverte).

**Le garder ouvert, fenêtre fermée** : Réglages → Cet appareil → « Garder Pécule ouvert, fenêtre fermée ». Fermer
la fenêtre ne quitte plus : Pécule garde son icône parmi celles que votre bureau montre pour les applis qui
tournent — un clic rouvre la fenêtre ; son menu propose « Ouvrir Pécule », la recherche, une conversation neuve
avec l'assistant, les écrans les plus courants, la synchronisation des banques et « Quitter Pécule » —, la
synchronisation et les notifications continuent. Fenêtre fermée, un écran choisi dans ce menu la ramène, sur cet
écran. **Le réglage n'est proposé que si votre bureau a de quoi montrer cette icône** : la zone des icônes d'un
tableau de bord (Xfce, KDE Plasma, Cinnamon…) ; GNOME n'en a que par une extension. Sans elle, fermer la fenêtre
quitte : une fenêtre cachée y serait perdue. Et si le bureau cesse de montrer ces icônes pendant que la fenêtre
est fermée — un tableau de bord qu'on retire —, elle revient d'elle-même à l'écran.

« Quitter Pécule » (Ctrl+Q), dans le menu Fichier ou dans celui de cette icône, arrête tout, base comprise.
**Une seule appli tourne à la fois** : la rouvrir pendant qu'elle tourne ramène sa fenêtre, même cachée ou
réduite — c'est ensuite votre bureau qui décide de la passer devant les autres.

### Les menus et les raccourcis

**La barre de menus** est dans la fenêtre. « Fichier » crée et lance : « Nouvelle opération… » (Ctrl+N) dans un
compte tenu à la main, « Nouvelle conversation » avec l'assistant (Ctrl+Maj+N), « Déposer un document… » (Ctrl+O),
« Synchroniser les banques » et « Imprimer… » (Ctrl+P) ; puis « Réglages… » (Ctrl+,), « Changer de Pécule… »,
« Fermer la fenêtre » (Ctrl+W) — qui fait ce que fait la croix de la fenêtre où l'on est : devant un document
ouvert dans sa fenêtre, c'est le document qui se ferme, Pécule reste — et « Quitter Pécule » (Ctrl+Q). « Édition »
porte annuler, copier, coller, et « Rechercher… » (Ctrl+K) ; « Affichage », recharger, la taille de l'affichage,
l'assistant, le menu replié, les montants masqués et le plein écran (F11) ; « Aller », les pages précédente et
suivante (Alt+← et Alt+→), puis chaque écran de Pécule, les neuf plus courants de Ctrl+1 à Ctrl+9 ; « Aide », le
manuel (F1), les raccourcis clavier, « Mot de passe oublié… », le dossier des données, les journaux et
« Rechercher une mise à jour… ». Chaque menu s'ouvre aussi par Alt et sa lettre soulignée.

**Ce qui ne mènerait nulle part y est grisé** : un écran que le foyer a retiré (« Écrans affichés », dans les
réglages du foyer), « Nouvelle opération… » tant que le foyer ne tient aucun compte à la main, et tout ce qui est
de Pécule tant que la fenêtre n'est pas sur lui — sur l'écran de démarrage, ou sur celui où l'on choisit son
Pécule. Reliée à un Pécule en ligne plus ancien que l'appli, celle-ci grise de même les gestes que ce Pécule ne
connaît pas encore.

**Les raccourcis sont écrits pour votre clavier et dans votre langue**, dans la barre de menus comme dans le
manuel de Pécule (« Ctrl+K » pour chercher ; « Strg » en allemand). Sur un clavier français, Ctrl+1 à Ctrl+9 se
frappent sur les touches des chiffres, avec ou sans Maj — sauf celle du 6, qui écrit « - » sans Maj : elle réduit
alors l'affichage (c'est Ctrl −, comme le menu l'écrit) et ouvre le sixième écran avec Maj.

**Pécule est une appli, pas une page** : rien n'y cherche dans la page, ne l'enregistre ni n'en montre le code.
Deux touches qu'on frappe d'habitude dans un navigateur y ont leur sens : F5 recharge l'écran, comme Ctrl+R, et
Ctrl+F ouvre la recherche de Pécule, comme Ctrl+K. Les touches « page précédente », « page suivante » et
« actualiser » d'un clavier qui les porte font ce qu'elles disent, et les boutons du pouce d'une souris mènent à
l'écran d'avant et à celui d'après.

**Le clic droit** ne propose que ce qui touche au texte — couper, copier, coller, supprimer, tout sélectionner,
copier un lien ou une image. Ce qui est d'un navigateur (page précédente, recharger, enregistrer sous, inspecter)
n'y est pas : la barre de menus porte ce qui sert.

### Imprimer

« Imprimer… » (Ctrl+P) imprime l'écran où vous êtes, et lui seul — ni le menu, ni la barre du haut, ni
l'assistant, en clair —, par le dialogue d'impression de votre bureau : le choix de l'imprimante, ou « Imprimer
dans un fichier » pour un PDF. L'écran se range pour la feuille de votre pays, debout — A4, ou Letter — tant que le
dialogue est ouvert, puis reprend son allure : tableaux et graphiques sont mesurés pour la feuille, et une longue
liste se coupe entre deux lignes. Le sens couché, choisi dans le dialogue, l'imprime à la même largeur. Les marges
sont celles de l'appli, un centimètre et demi.

### Déposer un document

Un document se dépose d'où que l'on soit : un fichier, plusieurs ou un dossier entier, glissés sur la fenêtre —
quel que soit l'écran —, ou choisis par « Déposer un document… » (Ctrl+O), qui ouvre le choix de fichiers de votre
bureau. Il part au Coffre, qui s'ouvre : Pécule l'y range et le lit comme tout dépôt, et rien n'est écrit sans
validation. L'écran dit où il ira tant qu'on le tient au-dessus de lui. Ce qu'un endroit prend lui-même lui
reste : une pièce jointe pour l'assistant, la clé d'une banque.

Des fichiers ou un dossier remis à l'appli à son lancement partent de même au Coffre — glissés sur son icône, là
où votre bureau le permet, ou nommés dans un terminal (`./Pecule-linux-x86_64.AppImage facture.pdf`) : l'appli
s'ouvre si elle ne l'était pas, ou reçoit les fichiers dans sa fenêtre ouverte, et les prend sans rien demander de
plus. Pécule ne devient pour autant l'appli d'aucun type de fichier : un double clic sur un PDF ouvre toujours ce
qui l'ouvrait.

### La fenêtre et l'affichage

**La taille de l'affichage** se règle dans Réglages → Langue et apparence (de 75 % à 125 %), ou par le menu
Affichage (Ctrl +, Ctrl −, Ctrl 0 pour la taille réelle — sur le pavé numérique aussi), ou par Ctrl et la molette
de la souris : un cran, un palier, les mêmes que ceux du menu. L'appli la retient d'une ouverture à l'autre. Un
pincement sur un pavé tactile ne grossit pas la page : la taille est celle que Pécule garde.

**La fenêtre garde la taille que vous lui donnez**, et sous X11 la place où vous l'avez posée : à la prochaine
ouverture, elle est là où vous l'avez laissée, si un écran branché la montre encore. Sous Wayland, une appli ne
choisit pas où sa fenêtre se pose : c'est le bureau qui la place, à la taille gardée.

**Elle se rouvre sur l'écran où vous l'avez quittée** — le budget si vous y étiez, plutôt que le tableau de bord.
Seule l'adresse de l'écran est retenue, ni le filtre ni la fiche ouverte, et pour chaque Pécule le sien : celui de
l'ordinateur, ou celui d'un serveur.

**La barre de menus prend le clair ou le sombre de Pécule** : le thème choisi dans Réglages → Langue et apparence,
ou celui qu'un style impose ; tant que Pécule suit le système, c'est le thème de votre session qui décide. La
fenêtre garde cette allure d'une ouverture à l'autre. La barre de titre, elle, est dessinée par votre bureau et
suit ses réglages.

**Les écrans se suivent par un court fondu** là où la fenêtre dessine avec l'accélération de la carte graphique.
Là où elle s'en passe — avec une carte NVIDIA sous le pilote de son fabricant, que le moteur de la fenêtre
n'accélère pas, ou quand la session le lui demande —, ils changent d'un coup, sans fondu. Rien d'autre ne diffère.

### L'icône de l'appli

**L'icône de la fenêtre** suit le logo choisi (Réglages → Langue et apparence, « Icône de la fenêtre ») tant que
Pécule est ouvert : votre bureau la montre là où il montre l'icône d'une fenêtre — sa barre des tâches, son
sélecteur de fenêtres. Sous Wayland, une appli ne donne pas d'icône à sa fenêtre : c'est le bureau qui choisit
celle qu'il montre. Au menu des applications, Pécule porte le coffre d'origine.

**Un clic droit sur Pécule, au menu des applications ou dans le lanceur de votre bureau**, mène droit à la
recherche, à une conversation neuve avec l'assistant, aux écrans les plus courants et à la synchronisation des
banques, là où le bureau montre les gestes d'une appli. Ouverte, l'appli fait le geste dans sa fenêtre ; fermée,
elle s'ouvre, puis le fait. Ces gestes sont écrits dans l'entrée de Pécule au menu des applications : ils s'en
vont avec elle.

**L'icône de Pécule porte une pastille** — le nombre de lignes de « À traiter », celles du tableau de bord — là où
le lanceur de votre bureau sait l'afficher : celui d'Ubuntu, la barre des tâches de KDE Plasma. Le réglage n'est
proposé que là, et à l'appli inscrite au menu des applications : Réglages → Cet appareil, « Pastille sur l'icône de
Pécule ». Elle suit ce qui est classé ou réglé et disparaît quand il n'y a plus rien à faire. Fenêtre fermée,
quand Pécule reste ouvert, son icône parmi celles des applis qui tournent porte un point rouge, et sa bulle dit le
nombre.

### Ouvrir Pécule avec la session

Réglages → Cet appareil → « Ouvrir Pécule à l'ouverture de session » lance l'appli quand vous ouvrez votre
session. Le réglage n'est proposé qu'à l'appli lancée depuis son fichier, rangé dans un dossier au nom ordinaire —
un chemin qui porte « % », « $ », un guillemet, un accent grave ou une barre oblique inverse n'est pas relu de la
même façon par tout ce qui lance une session. Si vous gardez Pécule ouvert, fenêtre fermée, il se lance alors sans
montrer sa fenêtre — son icône est là, parmi celles des applis qui tournent ; sinon sa fenêtre s'ouvre, et elle
s'ouvre aussi si le bureau ne montre pas cette icône, ou si Pécule ne démarre pas, pour le dire.

C'est votre bureau qui tient cette liste — « Applications au démarrage », « Démarrage automatique », selon le
bureau — dans le fichier `~/.config/autostart/pecule.desktop`. Si vous y coupez Pécule, l'interrupteur de Pécule
se montre éteint ; le rallumer le rétablit. Le fichier de l'appli déplacé, l'entrée le suit au lancement suivant ;
le fichier supprimé, plus rien n'est lancé.

## Notifications

Réglages → Notifications → « Activer sur cet ordinateur ». Le bureau ne pose pas de question : les alertes de
Pécule — opérations à classer, prélèvement inhabituel, solde bas, échéances… — arrivent aussitôt par le service de
notifications de votre bureau, et un clic ouvre l'écran concerné, là où ce service rend les clics. Les types
d'alerte se choisissent au même endroit, comme sur un téléphone.

Elles arrivent **tant que Pécule est ouvert** — fenêtre fermée aussi, si vous avez choisi de le garder ouvert
(Réglages → Cet appareil). Une fois Pécule quitté, plus rien n'arrive.

Si votre bureau n'a pas de service de notifications — un gestionnaire de fenêtres seul —, l'écran de Pécule le dit
et ne propose rien : installez celui de votre bureau, puis revenez. Si rien n'arrive alors que Pécule est ouvert,
regardez dans les réglages de notifications de votre bureau : un bureau ne dit pas à une appli qu'il a coupé les
siennes, et son mode « Ne pas déranger » les retient sans les afficher.

## Relier sa banque

Comme sur un serveur, par Enable Banking ([le guide](../connecteurs/enable-banking.md)), avec une différence :
l'adresse de retour à déclarer chez Enable Banking est celle que l'appli affiche, de la forme
`https://localhost:<port>/reglages/comptes`. Personne ne sert cette adresse : l'appli la reconnaît au retour de la
banque et reprend la main. L'accord se donne dans une fenêtre à part, dont le titre dit toujours chez qui vous
êtes ; elle se referme d'elle-même.

L'import d'un fichier de la banque (OFX, QIF, CSV), l'assistant et tout le reste marchent comme ailleurs.

## Mot de passe oublié

Menu Aide → « Mot de passe oublié… » : l'appli ouvre l'écran où choisir un nouveau mot de passe (s'il y a plusieurs
membres, elle demande lequel). Il n'y a pas de code à recevoir : avoir la main sur ce compte de l'ordinateur
suffit — voir [ce que cela veut dire pour la sécurité](../../SECURITY.fr.md). Reliée à un Pécule en ligne, l'appli
n'y peut rien : c'est l'administrateur du serveur qui redonne un accès, depuis Réglages → Membres.

## Sauvegarder

Vos données ne sont que sur cet ordinateur. Trois protections, de la plus simple à la plus sûre :

- **Une sauvegarde de l'ordinateur** qui emporte `~/.local/share/pecule` — réglages compris (ils portent le secret
  qui chiffre les clés gardées en base : sans eux, une copie de la base ne suffit pas). C'est un dossier caché de
  votre dossier personnel : vérifiez que votre outil de sauvegarde ne l'écarte pas. À copier de préférence quand
  l'appli est fermée.
- **Les sauvegardes de Pécule** : Réglages → Sauvegardes. Une archive complète se télécharge à la demande, et
  Pécule peut en écrire une de lui-même, chaque jour ou chaque semaine, quand il est ouvert, dans
  `~/.local/share/pecule/sauvegardes`.
- **La copie hors de l'ordinateur** : chaque sauvegarde automatique part, chiffrée, sur un stockage à vous. C'est
  la seule qui protège de la perte ou de la panne de l'ordinateur.

Une archive de sauvegarde se restaure dans n'importe quelle installation de Pécule — une autre appli de bureau,
quel que soit son système, ou un serveur : à l'écran « Bienvenue dans Pécule » d'une installation neuve, « J'ai
une sauvegarde : la restaurer ». C'est aussi le chemin pour passer d'un serveur à l'appli, ou l'inverse.

## Mettre à jour

L'accueil annonce une version plus récente dès qu'elle est publiée, avec ce qui change : « Mettre à jour »
l'installe, « Plus tard » remet l'annonce à la version suivante. Le même bouton est dans Réglages → Mises à jour, et
le menu Aide → « Rechercher une mise à jour… » pose la question à tout moment. L'appli télécharge le fichier de la
nouvelle version, **vérifie sa signature** — celle du projet, que l'appli connaît —, le met à la place du sien,
sous le même nom et avec les mêmes droits, puis se rouvre ; avant de modifier la base, Pécule en garde lui-même une
sauvegarde complète.

**Là où elle ne peut pas remplacer son fichier**, l'appli le sait avant de rien télécharger : rangée dans un
dossier où votre compte n'écrit pas, déplacée ou renommée pendant qu'elle est ouverte, ou lancée dépliée. Elle dit
alors qu'une version est là, sans rien arrêter : téléchargez le nouveau fichier et mettez-le à la place de
l'ancien. Vos données ne sont pas touchées.

Chaque version de Pécule porte son appli pour Linux. Si la page des versions ne répond pas au moment où vous posez
la question, « Rechercher une mise à jour… » dit qu'elle n'a pas pu la lire et rappelle la version que vous avez :
rien n'est perdu, la recherche se refait un peu plus tard.

Reliée à un Pécule en ligne, l'appli est annoncée de même quand elle est en retard, à chaque membre qui s'en sert :
la fenêtre dit sa version au serveur, qui connaît la dernière publiée. « Mettre à jour » ne met à jour que l'appli de
cet ordinateur, après votre accord ; le serveur se met à jour de son côté, par son administrateur.

## Où sont les choses

| | |
| --- | --- |
| `Pecule-linux-x86_64.AppImage`, où vous l'avez rangé | l'appli entière : Pécule, Node.js, MySQL, sa fenêtre |
| `~/.local/share/pecule/base` | la base MySQL |
| `~/.local/share/pecule/reglages/pecule.env` | les secrets de l'installation, tirés à la première ouverture — à ne jamais publier |
| `~/.local/share/pecule/sauvegardes` | les sauvegardes écrites par Pécule |
| `~/.local/share/pecule/journaux` | ce que disent l'appli, le serveur et la base (menu Aide → « Ouvrir les journaux ») |
| `~/.local/share/pecule/fenetre.json` | ce que la fenêtre retient : où vivent les données, la taille de l'affichage, la taille et la place de la fenêtre, son allure claire ou sombre, l'écran où elle se rouvre, ce que fait sa fermeture, et si Pécule se tient au menu des applications |
| `~/.local/share/org.pecule.bureau` | la session et le cache de la fenêtre |
| `~/.local/share/applications/pecule.desktop`, `~/.local/share/icons/hicolor/…/apps/pecule.png` | l'entrée de Pécule au menu des applications, et ses icônes |
| `~/.config/autostart/pecule.desktop` | l'ouverture avec la session, si vous l'avez demandée |
| `~/.cache/pecule` | ce que l'appli retient pour jouer ses sons ; se refait seul |

Si votre session range ces dossiers ailleurs (`XDG_DATA_HOME`, `XDG_CONFIG_HOME`, `XDG_CACHE_HOME`), l'appli la
suit.

Rien ne sort de la machine : Pécule n'écoute que sur `127.0.0.1`, et sa base n'a aucun port. Le dossier des données
est fermé aux autres comptes de l'ordinateur. Un assistant installé sur le même ordinateur (Claude Code, Cursor…)
peut se brancher au serveur MCP de Pécule, à l'adresse que donne Réglages → Accès extérieurs, tant que l'appli est
ouverte — l'accord se donne dans le navigateur, où l'on se connecte par son mot de passe : il en faut donc un. Un
assistant en ligne, lui, ne peut pas joindre un Pécule qui ne sort pas de l'ordinateur.

## En cas de souci

- **Le fichier ne se lance pas** : il n'a pas le droit de se lancer (`chmod +x`, ou les propriétés du fichier), ou
  il manque de quoi le monter — voir [Ce que l'appli attend de Linux](#ce-que-lappli-attend-de-linux). Lancé depuis
  un terminal, il dit lequel.
- **L'appli dit qu'il manque de quoi dessiner à l'écran** : installez les paquets qu'elle nomme
  ([Ce que l'appli attend de Linux](#ce-que-lappli-attend-de-linux)), puis rouvrez Pécule.
- **L'appli se ferme d'un coup quand on change d'écran** : c'était le cas des versions 1.112.0 à 1.113.2 sur un
  ordinateur à carte NVIDIA sous le pilote de son fabricant — dès la sortie de l'écran de connexion, ou au premier
  lien du menu. Téléchargez le fichier de la dernière version et mettez-le à la place de l'ancien, sous le même
  nom : vos données ne sont pas dans ce fichier, elles restent où elles sont.
- **L'appli dit qu'elle n'a pas pu démarrer** : l'écran donne la raison et ouvre les journaux. Le plus souvent, un
  autre programme tient son port — le fermer, puis « Réessayer ».
- **L'appli dit que Pécule s'est arrêté** : sa base ou son serveur s'est arrêté pendant que vous vous en serviez.
  L'écran dit lequel et ce qu'il y a à faire ; « Réessayer » relance Pécule, et rien de ce qui était enregistré n'est
  perdu. Les dernières lignes du journal sont repliées sous « Détail technique » : c'est ce qu'il faut joindre si
  vous demandez de l'aide.
- **Pécule n'est pas au menu des applications** : il s'y ajoute quand il est lancé depuis son fichier, pas déplié.
  Regardez Réglages → Cet appareil, « Pécule dans le menu des applications » ; le réglage n'est pas proposé si une
  autre entrée lance déjà ce fichier — celle d'un outil qui range les AppImage, par exemple —, et Pécule la laisse
  alors en place. Certains bureaux ne relisent leur menu qu'après un instant, ou à la session suivante.
- **Le navigateur demande d'appuyer sur une clé de sécurité**, au lieu de montrer un QR code pour le téléphone :
  c'est Firefox, qui ne lit ici qu'une clé de sécurité, celle qu'on branche à l'ordinateur. Fermez sa demande et
  choisissez « Se connecter avec mon téléphone », sur la page du navigateur ou dans l'appli : le QR code est alors
  celui de Pécule, et le téléphone vous montre un code à taper (serveur en 1.121.0 au moins). Ou entrez avec
  votre mot de passe — « Se connecter avec un mot de passe », aux mêmes endroits —, ou ouvrez votre demande dans un
  navigateur qui lit la clé d'un téléphone : « Copier le lien » en donne l'adresse. Si vous n'avez pas de mot de
  passe, choisissez-en un depuis l'appareil qui garde votre clé d'accès : Réglages → Mon accès. Voir
  [Sur cet ordinateur, ou en ligne](#sur-cet-ordinateur-ou-en-ligne).
- **Le navigateur ne rend pas la main à l'appli** après « Se connecter avec le navigateur » : c'est l'entrée de
  Pécule au menu des applications qui le lui permet (Réglages → Cet appareil). Si une autre appli a pris les
  adresses « pecule:// », Pécule ne les lui reprend pas. En attendant, la page du navigateur montre, sous
  « Revenir à l'appli », un code à taper dans l'appli qui attend (serveur en 1.121.0 au moins).
- **Après une sauvegarde restaurée, la banque, l'IA ou les cryptos ne se lisent plus** : c'est attendu. Les clés
  enregistrées dans Pécule sont chiffrées par un secret propre à chaque installation ; une sauvegarde les emporte
  fermées, et seule l'installation d'origine les ouvre. Pécule dit lesquelles redonner sous « À reconnecter », à
  l'ouverture et dans Réglages → Comptes et banques : Enable Banking, le fournisseur d'IA, chaque compte crypto
  (le retirer, puis l'ajouter de nouveau). Les accords donnés aux banques, eux, sont dans la sauvegarde : inutile
  de les redonner. Si le Pécule d'origine reste en service, les deux lisent les mêmes accords, et se partagent le
  nombre de lectures que la banque admet par jour.
- **« Cours non mis à jour »** : la source des cours (CoinGecko, Yahoo Finance) n'a pas répondu — ordinateur hors
  réseau, ou réseau d'entreprise qui la bloque. L'alerte nomme la source et la cause ; les cours reviennent à la
  synchronisation suivante. Sur un réseau d'entreprise qui inspecte le trafic, l'appli se fie aux certificats que
  le système reconnaît, comme un navigateur.
- **Tout arrêter à la main** : fermer la fenêtre suffit — ou « Quitter Pécule », dans le menu Fichier ou dans celui
  de son icône, si vous le gardez ouvert fenêtre fermée. Depuis un terminal, `./Pecule-linux-x86_64.AppImage
  --quitter` ferme l'appli ouverte et ne rend la main qu'une fois le serveur et la base arrêtés. Si un processus
  restait après un plantage, rouvrir l'appli l'arrête d'abord.

## Désinstaller

Rien n'a été installé : il y a un fichier, et ce que Pécule a posé dans votre compte pour que le bureau le
connaisse. Quittez Pécule, puis, depuis un terminal :

```sh
./Pecule-linux-x86_64.AppImage --desinscrire
```

Pécule retire son entrée au menu des applications, ses icônes, son ouverture avec la session et ce qu'il gardait
pour jouer ses sons, dit ce qu'il a fait, et ne lance rien. Supprimez ensuite le fichier. Sans terminal : coupez
« Pécule dans le menu des applications » et « Ouvrir Pécule à l'ouverture de session » dans Réglages → Cet
appareil, quittez, puis supprimez le fichier.

**Vos données restent** dans `~/.local/share/pecule`, et la session de la fenêtre dans
`~/.local/share/org.pecule.bureau`. Supprimer le premier dossier efface le foyer, ses documents et ses sauvegardes
locales : téléchargez d'abord une sauvegarde complète si vous pourriez y revenir. Avant de retirer l'appli,
« Changer de Pécule… » puis « Effacer ce Pécule… » le fait depuis l'appli, en passant par la corbeille.

## Pour qui tient l'appli à la main

L'appli lance un superviseur, `scripts/bureau.mjs`, qui fait tout sauf la fenêtre. Il se lance aussi seul, depuis
l'archive prête à l'emploi ou le dépôt, avec un MySQL 8.4 déplié — Pécule s'ouvre alors dans le navigateur (la
banque ne s'y relie pas : il lui faut la fenêtre de l'appli, ou une adresse en https) :

```sh
node scripts/bureau.mjs --mysql <dossier de MySQL> --ouvrir     # Ctrl-C arrête tout proprement
node scripts/bureau.mjs --etat                                  # tourne-t-il, à quelle adresse ?
node scripts/bureau.mjs --arreter
```

Le fichier s'ouvre aussi sur un autre dossier de données (`--donnees <dossier>`), et se déplie pour qui veut voir
ce qu'il porte (`--appimage-extract`) : les licences de ce qu'il embarque sont dans `LICENCES.txt`, avec l'adresse
de leurs sources.

Fabriquer l'AppImage depuis les sources, sur un Ubuntu 22.04 en 64 bits (Intel ou AMD) : `node bureau/fabriquer.mjs`
(il faut pnpm, Rust et les paquets de développement de GTK et de WebKitGTK) ; ses essais sont dans `bureau/essais/`
— ceux qui écrivent dans le compte, prennent un nom sur le bus de la session ou remplacent un fichier
(`appimage.mjs`, `maj.mjs`, la recette de la fenêtre avec `--dialogue-reel`) ne se jouent que sur une machine
jetable.
