# Sécurité

[Read in English](SECURITY.md)

Pécule garde des données bancaires et des documents personnels. Merci de signaler toute faille **en privé** :
onglet « Security » du dépôt → « Report a vulnerability » (signalement privé de GitHub). N'ouvre pas de ticket
public, et ne joins aucune donnée réelle.

Indique la version (ou le commit), les étapes pour reproduire et l'effet constaté. Le projet est tenu sur du temps
libre : une réponse arrive en général sous une semaine. Seule la dernière version publiée reçoit des correctifs.

## Ce qu'il faut savoir du modèle

- Une installation sert **un foyer dont les membres se font confiance** : les comptes bancaires et leurs opérations sont
  visibles de tous les membres (chacun règle seulement ce qu'il masque). Sont privés, quand ils sont rattachés à un
  membre : bulletins de paie, déclarations d'impôt personnelles, retraite, documents et factures personnels,
  placements, crédits et biens à son nom. Un membre peut choisir de partager ses revenus avec le foyer (Réglages →
  Compte et sécurité) : les autres lisent alors les montants de ses bulletins et ses déclarations personnelles,
  jamais les documents. Ce réglage ne se change qu'à l'écran, par le membre lui-même.
- L'**administrateur** (le premier membre) ajoute les membres, règle le fournisseur d'IA, voit le journal complet et
  peut télécharger la sauvegarde de tout le foyer. « Privé » protège donc un membre des autres membres, pas de
  l'administrateur : la sauvegarde contient tout, et son jeton d'administration lit la vue de chacun (ces lectures
  sont tracées dans le journal).
- Le mode démo est une commodité pour montrer l'appli, pas une barrière de sécurité entre deux personnes : ne prête
  pas un appareil où une session est ouverte.

## Ce qui protège une installation

- **Https sur Internet, toujours.** En http, Pécule ne s'installe que sur la machine elle-même (`localhost`) ou sur
  le réseau de la maison (une adresse privée), où tout circule en clair sur ce réseau.
- **Connexion par clés d'accès (WebAuthn) d'abord.** Un membre peut choisir un **mot de passe** — le seul moyen
  d'entrer là où une clé d'accès ne se crée pas (http du réseau de la maison, adresse IP) : douze caractères au
  moins, gardé en empreinte scrypt, essais freinés par membre (cinq faux de suite ferment sa connexion par mot de
  passe une minute, puis jusqu'à quinze) et par adresse. Sur une installation en https où chacun a sa clé,
  l'administrateur peut **exiger la clé d'accès** : plus aucun mot de passe n'est accepté (Réglages → Membres).
  Connaître un prénom permet de fermer un temps la connexion par mot de passe de ce membre, pas sa clé ;
  `node scripts/lien.mjs --membre <prénom>`, sur le serveur, redonne un accès à qui a perdu le sien.
- **Entrer avec son téléphone, par un code à taper.** Un écran qui ne sait pas présenter une clé d'accès — l'appli
  de bureau reliée à un Pécule en ligne, un navigateur qui ne lit qu'une clé de sécurité — montre un QR code que
  Pécule dessine lui-même ; le membre l'ouvre sur son téléphone, s'y connecte, donne son accord, et tape sur
  l'écran le code de huit signes que le téléphone lui montre. Ce code est lié à la demande de cet écran — il ne
  vaut rien sans la preuve qu'elle garde —, demande l'accord d'une session ouverte, vaut cinq minutes, ne sert
  qu'une fois et se perd au cinquième essai faux ; le serveur n'en garde qu'une empreinte. **Un code peut se
  dicter, pas une clé d'accès** : quelqu'un qui te fait ouvrir le lien de sa propre demande et se fait dire le code
  entre à ta place. La page d'accord le dit : n'accepte que devant un QR code que tu viens de scanner toi-même, sur
  un écran que tu as sous les yeux, et ne donne le code à personne. Cette entrée est admise d'origine là où le mot
  de passe l'est déjà ; là où l'administrateur exige la clé d'accès, elle est coupée tant qu'il ne l'a pas admise
  lui-même, et il peut la couper partout (Réglages → Membres).
- **Les essais sont comptés par adresse.** Soixante demandes d'identification par quart d'heure et par adresse,
  vingt pour ce qui essaie un secret — un mot de passe, un code ; au-delà, le serveur refuse, et le dit. Les deux
  lectures que fait chaque page en s'ouvrant (qui est connecté, comment on entre ici) n'y comptent pas : elles ne
  font rien deviner.
- **`API_TOKEN`** donne tous les droits sur l'API : garde-le hors du dépôt et ne le partage pas. **`SECRET_KEY`**
  chiffre les secrets gardés en base (clé de la banque, clé d'IA, clé des notifications) : le perdre ou le changer
  les rend illisibles. Une installation sans `SECRET_KEY` chiffre avec `API_TOKEN`.
- La **sauvegarde complète** téléchargée ou gardée sur le serveur n'est pas chiffrée : range l'archive comme un
  document sensible. Ce qui part vers un stockage extérieur l'est toujours (format age, destinataire X25519) : le
  serveur ne garde que la clé publique, et ne peut pas relire ce qu'il a envoyé. La clé de récupération n'est montrée
  qu'une fois à l'administrateur.
- L'adresse du **stockage extérieur** est donnée par l'administrateur et peut désigner un appareil du réseau du
  serveur (un NAS) : seul l'administrateur la règle, jamais en mode démo.
- La **restauration depuis l'appli** n'existe que sur une installation sans membre ni donnée, et demande le code
  d'installation (`SETUP_CODE`, à défaut `API_TOKEN`) : une installation en service ne peut pas être écrasée par là.
  Ne restaure que tes propres archives : une sauvegarde est la base tout entière, accès compris (clés d'accès,
  empreintes des mots de passe, jetons d'administration, applications connectées) — restaurer celle d'un tiers lui donne l'installation.
- L'administrateur **coupe d'un coup tous les accès d'un membre** (appareil perdu, départ du foyer) : clés d'accès,
  mot de passe, sessions, lien de calendrier, jetons de dépôt, applications connectées (Réglages → Compte et sécurité).
- Rien de ce que l'assistant écrit ne l'est sans confirmation, **sa mémoire comprise** : un texte venu d'ailleurs
  (libellé d'un virement, document déposé) ne peut pas s'y inscrire seul. Un assistant extérieur connecté par OAuth
  lit en revanche les libellés et les documents tels quels : n'y connecte qu'un assistant auquel tu confies ces
  données, et garde-le en lecture seule si tu n'as pas besoin des actions.
- Chaque version publiée porte une **attestation de provenance** (voir `docs/guide/mise-a-jour.md`) : `SHA256SUMS`,
  téléchargé au même endroit que l'archive, ne protège que d'un téléchargement abîmé. Une version n'est publiée
  qu'une fois attestée (depuis la 1.114.1).
- Les documents envoyés à la lecture partent chez le **fournisseur d'IA que tu as choisi**, et nulle part ailleurs.
- Derrière plus d'un proxy (ou aucun), règle `TRUST_PROXY` : la limite de tentatives de connexion se compte par
  adresse de visiteur. Sans Docker, ferme au pare-feu le port du serveur : seul ton proxy https doit l'atteindre.
- Ne publie pas ton instance sans https — ni derrière un certificat autosigné, que le navigateur refuse pour les
  clés d'accès —, et laisse `X-Robots-Tag` en place : rien ne doit être indexé.

## L'appli de bureau

L'appli de bureau fait tourner Pécule et sa base sur l'ordinateur de celui qui s'en sert. Son modèle n'est pas celui
d'un serveur, et il est le même sur tout ordinateur ; ce qui tient à un système est dit ensuite, [sur Mac](#sur-mac),
[sous Windows](#sous-windows) et [sous Linux](#sous-linux).

- **Le compte de l'ordinateur est la seule frontière.** Les données, la base et les réglages — dont le secret qui
  chiffre les clés gardées en base — sont dans le dossier des données de l'appli, fermé aux autres comptes. Qui
  ouvre la session a tout : verrouille-la, et chiffre le disque. Une sauvegarde de l'ordinateur qui prend ce dossier
  l'emporte entier : protège-la de même.
- **Sur un compte partagé par plusieurs personnes, « privé » ne protège de personne.** Le menu Aide →
  « Mot de passe oublié… » donne à qui tient la fenêtre un accès à n'importe quel membre, administrateur compris —
  c'est l'équivalent de `scripts/lien.mjs` sur un serveur. Un mot de passe n'y arrête qu'un regard de passage. Pour
  des membres qui se cachent des choses : un compte de l'ordinateur chacun, ou une installation sur un serveur.
- **Rien ne sort de la machine.** Le serveur n'écoute que sur `127.0.0.1` et ne répond qu'à ce nom (une page d'un
  autre site qui ferait pointer le sien vers la machine est refusée) ; la base n'a aucun port.
- **Le témoin de session vaut pour tous les ports de `127.0.0.1`** : un navigateur l'enverrait à un autre programme
  qui prendrait le port de Pécule quand il est arrêté. La fenêtre de l'appli ne va à ce port qu'après que son propre
  serveur a prouvé qu'il le tient, et la fenêtre où se donne l'accord d'une banque n'a jamais ce témoin. Sur un
  ordinateur où d'autres comptes sont ouverts en même temps, n'ouvre pas Pécule dans un navigateur ordinaire.
- **Une adresse « pecule:// » peut être écrite par n'importe quel site.** Le retour d'une connexion par le
  navigateur ne vaut que pour la demande que la fenêtre a elle-même lancée.
- **L'appli n'est pas signée par un certificat d'éditeur** : le système ne peut pas dire de qui elle vient.
  Assure-toi du fichier par son empreinte — la façon de faire de ton système est plus bas —, et vérifie au besoin
  l'attestation de provenance de la version. Les mises à jour faites par l'appli sont, elles, **signées** : elle
  refuse ce qui ne porte pas la signature du projet, d'où que cela vienne. Node.js et MySQL y sont ceux de leurs
  éditeurs, épinglés par leur empreinte (`bureau/pieces.json`).
- La page de Pécule ne reçoit aucun pouvoir de l'appli : ni commande, ni accès aux fichiers. L'appli ne fait que
  regarder où la fenêtre veut aller — tout lien extérieur part dans le navigateur.

### Sur Mac

Le guide de l'appli : `docs/guide/appli-mac.md`.

- **Le dossier des données** est `~/Library/Application Support/Pecule`. Le chiffrement du disque s'appelle
  FileVault, et une sauvegarde Time Machine emporte ce dossier.
- **La base** se joint par un socket, dans le dossier des données.
- **L'appli porte une signature « ad hoc »**, sans compte Apple : macOS ne peut pas dire de qui elle vient.
  Installe-la par la commande du guide, qui contrôle son empreinte. Une mise à jour est une archive, que l'appli
  refuse sans la signature du projet. Node.js et MySQL y gardent leur signature d'origine.

### Sous Windows

Le guide de l'appli : `docs/guide/appli-windows.md`.

- **Le dossier des données** est `%APPDATA%\Pecule`, que l'appli ferme aux autres comptes du PC par ses droits. Le
  chiffrement du disque s'appelle BitLocker, ou « chiffrement de l'appareil ».
- **La base** se joint par un canal nommé de la machine, dont le nom est tiré à chaque lancement, et demande son mot
  de passe, gardé dans le dossier des données. L'appli écoute aussi sur `127.0.0.1` pour qu'un second lancement
  lui remette ce que Windows lui confie (le retour d'une connexion par le navigateur, le clic d'une
  notification) : elle n'y répond qu'à qui connaît les deux mots tirés au sort qu'elle garde dans ce même dossier.
- **Le clic d'une notification revient par une adresse « pecule:// »** : il porte un mot tiré à chaque lancement,
  sans lequel la fenêtre revient seulement devant, sans changer d'écran.
- **L'installateur n'est pas signé par un certificat d'éditeur** : Windows (SmartScreen) ne peut pas dire de qui il
  vient, et le dit au premier lancement. Compare son empreinte à `SHA256SUMS-windows`. Il s'installe dans le
  compte, sans droits d'administrateur. Une mise à jour est l'installateur de la version suivante, que l'appli
  refuse sans la signature du projet. Les bibliothèques Visual C++ dont MySQL a besoin sont celles de Windows, que
  Microsoft installe — l'appli ne les porte pas.

### Sous Linux

Le guide de l'appli : `docs/guide/appli-linux.md`.

- **Le dossier des données** est `~/.local/share/pecule` (sous `XDG_DATA_HOME`, s'il est réglé), que l'appli ferme
  aux autres comptes de l'ordinateur par ses droits. Le chiffrement du disque est celui que la distribution propose
  à l'installation (LUKS).
- **La base** se joint par un socket, dans le dossier des données. L'appli écoute aussi sur `127.0.0.1` pour qu'un
  second lancement lui remette ce que le bureau lui confie (le retour d'une connexion par le navigateur, des
  fichiers à déposer, un geste de son icône) : elle n'y répond qu'à qui connaît les deux mots tirés au sort qu'elle
  garde dans ce même dossier.
- **Ce que l'appli dit au bureau passe par le bus de la session** : le texte d'une notification, le nombre de sa
  pastille, son icône quand la fenêtre est fermée. Les programmes de ta session peuvent le lire, comme ce qu'y dit
  toute autre appli. **Le clic d'une notification en revient par un signal** que n'importe lequel d'entre eux peut
  émettre : l'appli n'écoute que celui du service de notifications du bureau, et un numéro ne mène qu'à l'écran
  qu'elle a elle-même gardé pour lui — sinon rien ne bouge.
- **L'appli est un fichier, que rien ne signe pour le système** : Linux ne contrôle pas d'où vient un fichier
  qu'on lance. Compare son empreinte à `SHA256SUMS-linux`. Rien ne s'installe ni ne demande de droits
  d'administrateur ; ce qu'elle pose dans le compte pour que le bureau la connaisse — son entrée au menu des
  applications, ses icônes, son ouverture avec la session — porte sa marque, et elle ne touche pas à ce qui ne la
  porte pas. Une mise à jour est le fichier de la version suivante, que l'appli refuse sans la signature du projet
  avant de le mettre à la place du sien.
- **La fenêtre web est celle que le fichier porte** (WebKitGTK, pris à Ubuntu le jour de la fabrication), pas celle
  du système : ses correctifs de sécurité arrivent avec les versions de Pécule, pas avec les mises à jour de la
  distribution. Elle n'ouvre que Pécule, et la page où une banque demande son accord : garde l'appli à jour.
