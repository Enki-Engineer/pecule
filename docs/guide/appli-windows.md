# L'appli pour Windows

Pécule sur votre PC, sans serveur à tenir ni Docker : une appli qui s'ouvre comme les autres, avec sa propre base.
Tout reste sur l'ordinateur. Elle convient à qui veut suivre ses finances depuis **un seul PC** ; pour ouvrir
Pécule aussi sur un téléphone ou depuis une autre machine, il faut une installation sur un serveur
([Installer Pécule](installation.md)) — et la même appli sait alors s'y relier, comme une simple fenêtre
([Sur cet ordinateur, ou en ligne](#sur-cet-ordinateur-ou-en-ligne)).

C'est la même appli que [celle du Mac](appli-mac.md) : mêmes écrans, mêmes réglages. Ce guide dit ce qui est
propre à Windows.

| | |
| --- | --- |
| Il faut | Windows 11 ou Windows 10, **64 bits** (Intel ou AMD), 600 Mo de disque |
| Elle embarque | Pécule, Node.js et MySQL (son serveur seul) |
| Elle attend de Windows | sa fenêtre web (WebView2, celle d'Edge) et les bibliothèques Visual C++ de Microsoft — presque toujours déjà là : [voir plus bas](#ce-que-lappli-attend-de-windows) |
| L'appli | `%LOCALAPPDATA%\Pecule` (dans votre compte, sans droits d'administrateur) |
| Vos données | `%APPDATA%\Pecule` |
| Elle n'a pas | l'accès depuis le téléphone, la clé d'accès (on y entre par un mot de passe, si l'on en choisit un), les notifications une fois la fenêtre fermée |

## Installer

Téléchargez `Pecule-windows-setup.exe` sur la [page de la dernière version](https://github.com/Enki-Engineer/pecule/releases/latest)
et lancez-le. Il installe Pécule **dans votre compte**, sans demander de droits d'administrateur, pose un raccourci
dans le menu Démarrer et sur le bureau, puis propose d'ouvrir l'appli. Relancé plus tard — le même fichier, ou
celui d'une version plus récente —, il remplace l'appli sans toucher aux données.

**« Windows a protégé votre ordinateur »** : l'installateur n'est pas signé par un certificat d'éditeur payant, et
Windows (SmartScreen) le dit au premier lancement. « Informations complémentaires », puis « Exécuter quand même ».
Pour vous assurer que le fichier est bien celui que le projet a publié, comparez son empreinte à celle de
`SHA256SUMS-windows`, jointe à la version :

```powershell
Get-FileHash .\Pecule-windows-setup.exe -Algorithm SHA256
```

Son origine se vérifie aussi par l'attestation de provenance de la version ([Mettre à jour](mise-a-jour.md)).

Pour installer sans aucune fenêtre (un script, un poste que l'on prépare) : `Pecule-windows-setup.exe /S`.

### Ce que l'appli attend de Windows

- **WebView2**, la fenêtre web d'Edge : Windows 11 la porte d'origine. Si elle manque (un Windows 10 ancien),
  l'installateur la télécharge chez Microsoft.
- **Les bibliothèques Visual C++ de Microsoft** (`vcruntime140.dll`, `vcruntime140_1.dll`, `msvcp140.dll`), dont la
  base MySQL a besoin. La plupart des PC les ont déjà — bien des logiciels les installent. L'appli ne les porte pas :
  la licence de MySQL ne permet de s'appuyer sur une bibliothèque du système que si elle n'accompagne pas le
  programme. Si elles manquent, l'appli le dit au démarrage, avec l'adresse où Microsoft les donne :
  [`vc_redist.x64.exe`](https://aka.ms/vs/17/release/vc_redist.x64.exe) (« Microsoft Visual C++ Redistributable »,
  x64). Une fois installées, rouvrez Pécule.

## Sur cet ordinateur, ou en ligne

Au premier lancement, l'appli demande **où vivront vos données** :

- **Sur cet ordinateur** — Pécule et sa base tournent sur le PC. Les données sont dans son dossier
  (`%APPDATA%\Pecule`), nulle part ailleurs, et rien ne sort de la machine.
- **Mon Pécule en ligne** — vous avez déjà un Pécule installé sur un serveur : donnez son adresse
  (`pecule.exemple.fr`), l'appli en devient la fenêtre. Elle ne lance alors ni base ni serveur, et ne garde sur le
  PC que ce choix et la taille de l'affichage. Les données restent sur le serveur.

Il n'y a **ni copie ni synchronisation** entre les deux, et le titre de la fenêtre dit toujours lequel est ouvert.
« Changer de Pécule… » — dans le menu Fichier, ou dans Réglages → Cet appareil → « Où sont tes données » — ouvre
l'écran du lieu, comme sur le Mac ([son guide](appli-mac.md#sur-cet-ordinateur-ou-en-ligne) le décrit en entier).

**Effacer le Pécule de l'ordinateur** se fait sur cette même question : « Effacer ce Pécule… » réunit la base, les
réglages, les sauvegardes gardées sur le PC et les journaux dans un dossier « Pécule effacé le … » et le met à la
**corbeille de Windows**. Tant qu'elle n'est pas vidée, ce Pécule peut être repris : quittez l'appli, puis remettez
le contenu de ce dossier dans `%APPDATA%\Pecule`. Là où Windows ne saurait que détruire — un dossier de données
posé sur un disque du réseau, qui n'a pas de corbeille —, rien ne part et l'écran le dit.

Reliée à un serveur, on se connecte **avec sa clé d'accès, en passant par le navigateur** : sur l'écran de
connexion, « Se connecter avec le navigateur » l'ouvre sur votre Pécule ; vous vous y connectez comme d'habitude,
la page montre le même code court que l'appli, et « Ouvrir l'appli » vous y ramène, connecté — le navigateur
demande s'il peut ouvrir Pécule. Le mot de passe, si vous en avez choisi un, reste proposé.

## Ce qui diffère du Mac

- **Fermer la fenêtre quitte l'appli**, serveur et base arrêtés avec elle : il n'y a pas de Dock pour la rappeler.
  **Pécule ne synchronise, et n'envoie d'alertes, que lorsque sa fenêtre est ouverte** (réduite dans la barre des
  tâches, elle compte pour ouverte).
- **Une seule appli à la fois** : la rouvrir pendant qu'elle tourne ramène sa fenêtre devant.
- **Les menus** sont dans la fenêtre, rangés comme Windows range les siens : « Fichier » porte « Changer de
  Pécule… » et « Quitter Pécule » (Ctrl+Q), « Affichage » la taille de l'affichage et le plein écran (F11), « Aide » le
  manuel, « Mot de passe oublié… », le dossier des données, les journaux et « Rechercher une mise à jour… ».
- **La taille de l'affichage** : Réglages → Langue et apparence (de 75 % à 125 %), ou le menu Affichage
  (Ctrl +, Ctrl −, Ctrl 0 pour la taille réelle).
- **La taille et la place de la fenêtre** sont gardées d'un lancement à l'autre, comme sur Mac : elle se rouvre là où
  vous l'avez laissée, si un écran branché la montre encore. Sa taille ne dépasse jamais la place de l'écran, barre
  des tâches exclue : sur un petit écran, elle prend ce qu'il laisse, sans oublier la taille choisie. Une fenêtre
  fermée agrandie se rouvre en fenêtre, à sa taille et à sa place d'avant — celles d'une fenêtre agrandie ne sont pas
  retenues.
- **L'icône de la barre des tâches** suit le logo choisi (Réglages → Langue et apparence) tant que Pécule est
  ouvert ; une fois l'appli fermée, le raccourci montre de nouveau le coffre d'origine.
- **Les raccourcis** sont ceux du manuel, avec Ctrl à la place de ⌘ et Alt à la place de ⌥ : l'appli les écrit
  pour votre clavier (« Ctrl+K » pour chercher).

## Notifications

Réglages → Notifications → « Activer sur cet ordinateur ». Windows ne pose pas de question : les alertes de Pécule
— opérations à classer, prélèvement inhabituel, solde bas, échéances… — arrivent aussitôt par le centre de
notifications, et un clic ouvre l'écran concerné. Les types d'alerte se choisissent au même endroit.

Elles arrivent **tant que la fenêtre est ouverte**. Si rien n'arrive, les notifications de Pécule sont coupées
dans Windows : Paramètres → Système → Notifications — en haut de la page pour toutes les applis, ou à la ligne
« Pécule » ; l'écran de Pécule le dit et y renvoie. Le mode « Ne pas déranger » de Windows les retient dans le
centre de notifications sans les afficher.

## Relier sa banque

Comme sur le Mac, par Enable Banking ([le guide](../connecteurs/enable-banking.md)) : l'adresse de retour à déclarer
est celle que l'appli affiche, de la forme `https://localhost:<port>/reglages/comptes`. L'accord se donne dans une
fenêtre à part, dont le titre dit toujours chez qui vous êtes ; elle se referme d'elle-même.

## Mot de passe oublié

Menu Aide → « Mot de passe oublié… » : l'appli ouvre l'écran où choisir un nouveau mot de passe. Il n'y a pas de
code à recevoir : avoir la main sur ce compte Windows suffit — voir
[ce que cela veut dire pour la sécurité](../../SECURITY.fr.md).

## Sauvegarder

Vos données ne sont que sur ce PC. Trois protections, de la plus simple à la plus sûre :

- **Une sauvegarde du PC** qui emporte `%APPDATA%\Pecule` — réglages compris (ils portent le secret qui chiffre
  les clés gardées en base). L'Historique des fichiers de Windows ne prend pas ce dossier de lui-même : il faut le
  lui ajouter. À copier de préférence quand l'appli est fermée.
- **Les sauvegardes de Pécule** : Réglages → Sauvegardes. Une archive complète se télécharge à la demande, et
  Pécule peut en écrire une de lui-même, chaque jour ou chaque semaine, quand il est ouvert, dans
  `%APPDATA%\Pecule\sauvegardes`.
- **La copie hors de l'ordinateur** : chaque sauvegarde automatique part, chiffrée, sur un stockage à vous. C'est
  la seule qui protège de la perte ou de la panne du PC.

Une archive de sauvegarde se restaure dans n'importe quelle installation de Pécule — une autre appli, pour
Windows ou pour Mac, ou un serveur : à l'écran « Bienvenue dans Pécule » d'une installation neuve, « J'ai une
sauvegarde : la restaurer ».

## Mettre à jour

L'accueil annonce une version plus récente dès qu'elle est publiée, avec ce qui change : « Mettre à jour »
l'installe. Le même bouton est dans Réglages → Mises à jour, et le menu Aide → « Rechercher une mise à jour… »
pose la question à tout moment. L'appli télécharge l'installateur de la nouvelle version, **vérifie sa signature**
— celle du projet, que l'appli connaît —, se ferme, et l'installateur la remplace puis la rouvre. Avant de
modifier la base, Pécule en garde lui-même une sauvegarde complète.

Une version de Pécule peut être publiée sans l'appli pour Windows, quand celle-ci n'a pas passé tous ses essais :
elle ne vous est alors pas annoncée, et l'appli attend la version suivante qui la porte.

Reliée à un Pécule en ligne, « Mettre à jour » ne met à jour que l'appli de cet ordinateur, après votre accord ;
le serveur se met à jour de son côté, par son administrateur.

## Où sont les choses

| | |
| --- | --- |
| `%LOCALAPPDATA%\Pecule` | l'appli : `pecule.exe`, Node.js, MySQL, le désinstallateur |
| `%APPDATA%\Pecule\base` | la base MySQL |
| `%APPDATA%\Pecule\reglages\pecule.env` | les secrets de l'installation, tirés à la première ouverture — à ne jamais publier |
| `%APPDATA%\Pecule\sauvegardes` | les sauvegardes écrites par Pécule |
| `%APPDATA%\Pecule\journaux` | ce que disent l'appli, le serveur et la base (menu Aide → « Ouvrir les journaux ») |
| `%APPDATA%\Pecule\fenetre.json` | ce que la fenêtre retient : où vivent les données, la taille de l'affichage, la taille et la place de la fenêtre |

Les deux dossiers s'écrivent « Pecule », sans accent : MySQL ne lit un chemin que dans les lettres que connaît le
système. Pour la même raison, un compte Windows dont le nom porte une lettre hors de l'alphabet du système ne peut
pas héberger la base : l'appli le dit avant de la lancer.

Rien ne sort de la machine : Pécule n'écoute que sur `127.0.0.1`, et sa base n'a aucun port — elle se joint par un
canal de Windows dont le nom est tiré à chaque lancement. Le dossier des données est fermé aux autres comptes du
PC. Un assistant installé sur le même PC (Claude Code, Cursor…) peut se brancher au serveur MCP de Pécule, à
l'adresse que donne Réglages → Accès extérieurs, tant que l'appli est ouverte.

## En cas de souci

- **L'appli dit qu'elle n'a pas pu démarrer** : l'écran donne la raison et ouvre les journaux. Le plus souvent, un
  autre programme tient son port — le fermer, puis « Réessayer » —, ou il manque les
  [bibliothèques Visual C++](#ce-que-lappli-attend-de-windows).
- **L'antivirus retient l'installateur ou l'appli** : un programme récent et peu répandu est parfois mis de côté
  le temps d'une analyse. Vérifiez l'empreinte du fichier (plus haut), puis autorisez-le.
- **Après une sauvegarde restaurée, la banque, l'IA ou les cryptos ne se lisent plus** : c'est attendu, comme
  sur le Mac — les clés enregistrées sont chiffrées par un secret propre à chaque installation. Pécule dit
  lesquelles redonner sous « À reconnecter ».
- **L'installateur ou le désinstallateur dit qu'il ne peut pas fermer Pécule, alors qu'il est fermé** : réessayez
  dans quelques secondes. Juste après une installation, Windows inventorie le nouveau programme et tient un instant
  son fichier ; l'installateur l'attend, mais peut tomber dessus.
- **Tout arrêter à la main** : fermer la fenêtre suffit. Si un processus restait après un plantage, rouvrir
  l'appli l'arrête d'abord.

## Désinstaller

Paramètres → Applications → Applications installées → Pécule → Désinstaller. L'appli, ses raccourcis et son
inscription auprès de Windows sont retirés, et ses notifications quittent le centre de notifications. **Vos données
restent** dans `%APPDATA%\Pecule` — la case que propose le désinstallateur, « Effacer aussi la session et le cache de
la fenêtre », ne retire que cela, jamais le foyer. Supprimer ce dossier efface le foyer, ses documents et ses
sauvegardes locales : téléchargez d'abord une sauvegarde complète si vous pourriez y revenir. Avant de retirer
l'appli, « Changer de Pécule… » puis « Effacer ce Pécule… » le fait depuis l'appli, en passant par la corbeille.

## Pour qui tient l'appli à la main

L'appli lance un superviseur, `scripts/bureau.mjs`, qui fait tout sauf la fenêtre — le même que sur le Mac ([son
guide](appli-mac.md#pour-qui-tient-lappli-à-la-main)). Fabriquer l'installateur depuis les sources, sur un Windows 64
bits : `node bureau/fabriquer.mjs` (il faut pnpm, Rust et l'outillage C++ de Microsoft) ; ses essais sont dans
`bureau/essais/` — ceux qui installent pour de vrai (`installateur.mjs`, `pages.mjs`, qui joue l'installateur avec ses
fenêtres, et `maj.mjs`) ne se jouent que sur une machine jetable.
