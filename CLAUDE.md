# CLAUDE.md — règles du code de Pécule

Pour qui modifie le code, humain ou agent. Pour installer ou exploiter une instance : `AGENTS.md`.
Organisation du projet : `docs/ARCHITECTURE.md`.

## Socle

Express 5, React 19 + Vite, Tailwind CSS 4, TypeScript, pnpm, Drizzle ORM sur MySQL / MariaDB. Le code, ses
commentaires, les messages de commit et les textes d'origine sont **en français**. Avant d'envoyer quoi que ce soit :

```sh
pnpm lint && pnpm test && pnpm build
```

Ce qui compte est le commit, pas le dossier de travail : un fichier resté hors du commit, ou un changement arrivé
entre-temps sur `main`, ne s'y voit pas. `node scripts/garde-fou.mjs --hook` pose, avant chaque `git push`, le
contrôle qui rejoue dans une copie neuve le commit qui part sur `main` (`scripts/avant-envoi.mjs` : `pnpm lint` et
`pnpm test`, quelques secondes) et refuse l'envoi s'il échoue.

## Règles qui ne se discutent pas

- **Aucune donnée réelle** dans le dépôt : ni nom, ni lieu, ni employeur, ni libellé bancaire, ni montant tiré d'une
  vraie vie. Exemples, tests, consignes de l'IA et captures prennent la famille de la démo (Alex, Camille, Léo ;
  Nantes, Angers). Aucun secret en clair : les réglages sont dans `.env`, les clés saisies dans l'appli sont
  chiffrées en base (`src/server/secret.ts`). Une clé ne passe jamais par l'assistant : un message qui en porte une
  est refusé avant d'être enregistré ou envoyé au fournisseur (`chatSecret`, `src/lib/chat-secrets.ts`), et ce que
  l'assistant apprend d'une connexion est son état, lu sur le serveur (`src/server/bank-link.ts`), jamais son secret.
- **Le code vaut pour un foyer quelconque** : aucun prénom, bien ou banque dans la logique. Les membres sont la table
  `users`, le foyer se décrit par `householdSummary()`.
- **Un chiffre = une définition** : tout agrégat passe par `src/server/stats.ts` et lit la vue `tx_lines`
  (une opération ventilée = ses lignes). L'accueil, l'analyse, les tendances et l'assistant donnent les mêmes valeurs.
  Le jour d'une opération est `tx_lines.date` — le jour d'achat ou le jour d'écriture de la banque, selon le réglage
  du foyer — ; une requête qui lit `transactions` pour un total ou une liste datée prend `statDate()` et
  `STAT_DATE_JOIN`, jamais `transactions.date` seul (réservé aux synchronisations et aux rapprochements).
  Ce qu'une ligne vaut dépend de la vue du membre : `lineKind(comptes)` et `isExpense(comptes)`, jamais `c.kind` seul
  pour un total — un virement entre comptes du foyer qui vient d'un compte hors de la vue, ou qui y part, compte en
  revenu (« Apports de … ») ou en dépense (« Versements à … ») (`src/lib/transfers.ts`, table `transfer_peers`).
- **Toute requête sur les opérations passe par les comptes du membre** (`userAccounts(req)`) : masquer un compte ou le
  sortir des statistiques est un réglage par membre.
- **Une autorisation en cours n'est pas une opération** : ce que la banque a autorisé sans l'avoir encore écrit (un
  achat par carte du jour) vit dans `bank_holds`, jamais dans `transactions` ni dans `tx_lines` — ni catégorie, ni
  statistique, ni budget, ni rapprochement. La lecture de la banque refait la liste de chaque compte qu'elle a lu
  (`saveHolds`, `src/server/holds.ts` ; règles pures `src/lib/holds.ts`) : une autorisation qui n'est plus annoncée
  s'efface, l'achat écrit arrive comme une opération. Elle se lit par les comptes du membre (`memberHolds`) et ne
  compte que là où la banque la compte : dans l'encours d'une carte à débit différé (`deferredCards`, qui dit sa
  part, `held`), et dans la prévision d'un compte courant dont le solde ne la porte pas encore (`counted`). À
  l'écran elle a son encart (`HoldsBox`, `components/Holds.tsx` : pointillé, sablier), jamais une ligne mêlée aux
  opérations. Une facture ne s'y relie pas non plus : celle qu'une autorisation paie — même montant, même marchand,
  la règle du rapprochement (`heldPayments`, `src/lib/invoices.ts`) — le dit (`awaitedInvoices`,
  `src/server/invoices.ts` : « en cours d'autorisation ») et n'est pas comptée « à rapprocher » tant qu'elle attend,
  à l'écran, dans « À traiter » comme pour l'assistant (`TO_MATCH` et `notInvoices`, la seule définition) ; elle est
  reliée quand l'achat est écrit, par le rapprochement de toujours.
- **Le mode démo ne touche jamais la vraie base** : `src/server/demo-context.ts` aiguille chaque requête ; toute route
  qui appelle un service extérieur ou donne un accès s'ajoute à `BLOCKED` (`src/server/demo.ts`) ou se garde par
  `isDemo()`.
- **Rien n'est écrit sans confirmation par l'IA** : les actions de l'assistant attendent « Confirmer » — sa mémoire
  comprise, aucun outil n'écrit hors d'un `writeTool` —, les propositions de l'import massif attendent la validation,
  et tout ce qu'une validation écrit passe par un journal annulable (`src/server/imports/track.ts`). Une confirmation
  montre ce qu'elle écrit : tout texte libre d'une action y figure (`unshownTexts`, `src/server/tools/registry.ts`).
  Ce que Pécule déduit de lui-même se propose de même : un mouvement du journal crypto repéré dans la banque ou à
  une synchronisation attend « Noter » (`src/server/crypto-proposals.ts`). Une mise à jour, elle, apporte d'elle-même
  ce que le référentiel de départ a gagné — catégories, règles, noms revus : ce n'est pas une déduction, ce que le
  foyer a changé reste, et l'écran dit après coup ce qui est arrivé (`updateStarter`, `src/server/starter.ts`).
  Le titre court d'une conversation, écrit par l'IA, n'attend pas de confirmation non plus : il ne nomme que la
  conversation, rien du foyer n'est modifié, et le titre que donne le membre l'emporte toujours (`auto_title`,
  `src/server/assistant-title.ts`).
- **Privé veut dire privé par tous les chemins** : une donnée qui porte `owner_user_id` se lit et s'écrit avec
  `(owner_user_id IS NULL OR owner_user_id = ?)` partout où elle passe — écran, outil de l'assistant, extracteur de
  l'import massif (lecture de l'existant comme écriture), jointure depuis un objet commun. Un extracteur ne retient
  comme propriétaire que « commun » ou le membre qui relit (`ctx.userId`), jamais un autre membre.
- **Un montant vit dans la devise du foyer** : `transactions.amount`, `accounts.balance`, les historiques et tout
  agrégat sont dans la devise du foyer (`householdCurrency()`, `src/server/region.ts`), jamais « en euros ». Ce qu'une
  banque écrit dans une autre devise passe par `fxConverter` (`src/server/fx.ts`) à l'arrivée, qui garde l'original
  (`original_amount`, `original_currency`, `balance_original`). Ni « € » ni « EUR » écrits en dur : `money()` (écran :
  `src/client/format.ts` ; serveur : `src/server/region.ts`). Deux exceptions : les cours (`prices`, en euros, le
  pivot) et le coût de l'IA. Le jour qu'il est se demande à `today()` (fuseau du foyer) ; ce qui est propre à la France
  (calendrier fiscal, fêtes locales) se garde par `isFrance(region().country)`.
- **L'adresse décide de la connexion** : une clé d'accès ne se crée qu'en https sur un nom de domaine, ou sur
  `http://localhost` ; ailleurs, le mot de passe. Ce que permet une adresse se demande à `addressInfo()`
  (`src/lib/address.ts` ; son jumeau `scripts/lib/adresse.mjs` pour les scripts, un test compare), jamais à un test
  du nom d'hôte écrit sur place. La clé d'accès reste proposée d'abord ; un écran qui la demande dit avant le geste
  pourquoi elle ne peut pas servir (`pageBlock`, `withPasskey`, `src/client/access.ts`), et ne laisse jamais la
  personne sans moyen d'entrer. Une route d'identification appelée sans session contrôle d'où vient la demande
  (`fromApp`, `src/server/auth.ts`).
- **Serveur en un seul fichier** (`dist/server.mjs`) : jamais d'`import()` dynamique d'un module local côté serveur
  (le serveur ne retrouverait plus ses migrations). Les paquets de `node_modules` peuvent l'être.

## Textes et langues

Le texte français est la clé (`src/lib/i18n.ts`) : `t("Je t'écoute")`, `t("Connecté : {nom}", { nom })`,
`tn("{n} opération", "{n} opérations", n)`, `t("Mois##menu")` pour un homonyme (ce qui suit `##` ne s'affiche pas),
`tk("…")` pour un texte de module traduit plus tard par `t(variable)`.

- **Tout texte affiché passe par `t()`**, écran et serveur, et ses traductions (anglais, allemand, italien, espagnol)
  sont ajoutées dans le même commit. `pnpm i18n:manquants --json` liste ce qui manque ; on écrit un lot JSON
  (`["français", "anglais", "allemand", "italien", "espagnol"]` par ligne, des couples pour un pluriel), contrôlé par
  `scripts/i18n/verifier-lot.py` et fusionné par `scripts/i18n/ecrire.py`. Un test échoue si une traduction manque,
  ne sert plus ou n'a pas les mêmes variables. Les textes qui ne servent qu'au manuel sont rangés à part par
  `ecrire.py` (`src/i18n/manual/<langue>.ts`, chargé avec le manuel) : rien à faire à la main.
- Côté serveur, `t()` n'est juste que pendant une requête (jamais au chargement d'un module : `tk`). Une tâche de fond
  écrit dans la langue du membre : `runInLang(await memberLang(id), …)`.
- On ne traduit ni « Pécule », ni une valeur comparée ou envoyée au serveur, ni ce que lit l'IA (consignes, outils,
  résultats restent en français ; `languagePrompt()` lui fait répondre dans la langue du membre). Seule exception :
  le manuel, que l'assistant lit dans la langue du membre pour nommer les boutons comme son écran.
- **Le manuel suit l'appli** (`src/lib/manual/`, `/manuel`) : une fonction ajoutée, déplacée ou renommée se reporte
  dans son article, dans le même commit. Le nom d'un bouton, d'un menu ou d'un écran s'y écrit `[[texte passé à t()]]`,
  jamais en toutes lettres : il est rendu dans la langue du membre, et un test échoue s'il n'existe plus.
- Registre familier partout (tu, you, du, tú). Les noms de catégories sont des données : traduits à l'affichage par
  `td(nom)`, jamais dans les comparaisons.

## Base de données

- Schéma par domaine dans `src/server/db/schema/` (clés camelCase, colonnes snake_case). Le SQL écrit à la main
  (`q`, `one`, `exec` de `src/server/db.ts`) sert aux statistiques et aux écritures simples.
- Après une modification du schéma : `pnpm db:generate --name <nom>`, relire la migration, puis
  `pnpm local base && pnpm db:initial` (le schéma de départ d'une installation neuve ; un test vérifie qu'il est à
  jour). Les migrations s'appliquent au démarrage, sous verrou. Une migration ne se modifie plus une fois publiée.
- Rien de propre à un moteur dans la structure : une installation neuve démarre sur MariaDB 10.6 comme sur MySQL 8
  (les contrôles automatiques l'essaient). Une table créée par une migration reçoit le jeu de caractères et la
  collation de Pécule (`withTableOptions`, `src/server/migrate-rules.ts`), jamais ceux du serveur ; un test refuse un
  schéma de départ qui en porterait d'autres.
- Ni dans les requêtes : MySQL 8 refuse ce que MariaDB laisse passer — un `GROUP BY` par un alias qui porte le nom
  d'une colonne prend la colonne (regrouper par position, ou par un alias qui n'est le nom d'aucune colonne). Les
  contrôles automatiques appellent chaque lecture sur les deux moteurs (`scripts/sonde-lectures.mjs`) : une route de
  lecture ajoutée s'inscrit dans `scripts/sonde/lectures.mjs` avec les réglages qui changent sa requête (un test
  compare) ; un outil de lecture y est appelé de lui-même.
- Toute colonne `LONGBLOB` se déclare dans `FILE_TABLES` (`src/server/backup-format.ts`) : la sauvegarde complète en
  dépend (un test compare au schéma).
- Le dossier des sauvegardes du serveur se demande à `backupDir()` (`src/server/archives.ts`), jamais à un chemin
  écrit en dur : il est choisi pour survivre à une mise à jour chez tout hébergeur (`src/server/backup-dir.ts`), sans
  que celui qui installe ait un réglage à faire. Un dossier créé pour des archives l'est par `ensurePrivateDir`.
- Une migration se rejoue sans dégât : un démarrage coupé la reprend (`src/server/migrate-rules.ts`), et une base
  déjà en service est sauvegardée sur le serveur juste avant (`src/server/pre-migration.ts`). Replier d'anciennes
  migrations dans le schéma de départ ne se fait qu'à une version majeure, en portant `pecule.depuis`
  (`package.json`) à la dernière version qui les contenait encore : c'est la version palier que Pécule annonce.

## Versions et publication

- Une version = `version` de `package.json`, sa section `## x.y.z` dans `CHANGELOG.md` (elle devient les notes de la
  version : ce qui change pour le foyer d'abord, puis les migrations et les réglages nouveaux) et le titre du
  commit. Versionnage sémantique : une version majeure pour ce qui demande un geste à celui qui héberge (réglage
  obligatoire, version de Node, migrations repliées).
- Publier : pousser l'étiquette `vX.Y.Z` sur le commit de la version — par `node scripts/etiquette.mjs`, qui la
  pose quand la machine Mac de GitHub est libre, suit la publication et la redemande si elle n'a pas eu de machine
  (deux étiquettes poussées ensemble suffisent à en faire échouer une ; règles dans `src/lib/release-queue.ts`). À
  la main : `git tag v1.22.0 && git push origin v1.22.0`, une publication à la fois.
  `.github/workflows/publication.yml` refuse une étiquette qui n'est pas la version du paquet, publie l'image
  (`ghcr.io/enki-engineer/pecule`), joint à la version ses formats (`compose.yaml`, `pecule.tar.gz`, `pecule.zip`,
  `SHA256SUMS`, fabriqués par `scripts/paquet.mjs`), crée la version sur GitHub et avance la branche `stable`. Sa
  dernière tâche inscrit la version à la fiche de Pécule au registre officiel des serveurs MCP
  (`scripts/registre-mcp.mjs` ; ce que dit la fiche et ses règles : `src/lib/mcp-registry.ts`) : les annuaires y
  lisent le nom et la version de Pécule. Elle ne fait jamais échouer une version publiée, et la clé qui prouve le
  nom « org.pecule/… » n'existe que dans l'environnement « publication » — ni dans le dépôt, ni dans une autre tâche. Une
  étiquette publiée ne se déplace pas : un correctif est une nouvelle version. Dans un flux, une action s'écrit par
  l'empreinte de son commit (version en commentaire, Dependabot la suit), jamais par une étiquette ; le flux de
  publication n'a ni cache partagé, ni jeton laissé dans le dépôt cloné.
- Le serveur ne s'installe jamais lui-même une mise à jour : il annonce la version publiée (`src/server/updates.ts`,
  réservé à l'administrateur, fermé en démo) et affiche la commande de son installation (`src/lib/install.ts` :
  `docker compose pull && docker compose up -d`, ou `scripts/maj.mjs`). La version en service ne se lit que par une
  route d'administration (`GET /api/updates`), jamais par `/api/health`, ouverte à tous. L'accueil annonce une
  version plus récente (`components/UpdateNotice.tsx` ; qui est prévenu, et de quoi : `src/lib/update-notice.ts`) :
  le retard de ce Pécule à l'administrateur seul, avec le chemin vers sa commande ; celui de l'appli de bureau à
  tout membre qui s'en sert, d'après la version que sa fenêtre annonce — et seule cette fenêtre installe, sur
  l'ordinateur de celui qui le demande (`shellAction("maj")`). Ce que lit un membre ordinaire ne dit rien de la
  version en service.
- Un réglage nouveau a une valeur par défaut qui ne change rien pour une installation existante, se décrit dans
  `.env.example` et dans les notes de la version, et s'ajoute à l'environnement du service « pecule » de
  `compose.yaml` (par son seul nom : il est lu dans `.env` s'il y est ; un test compare au schéma).

## Installation

- **Trois formats, une seule façon de faire** : `compose.yaml` seul (Docker), l'archive prête à l'emploi
  (`scripts/paquet.mjs`), les sources — et l'appli pour Mac (`bureau/`), qui est l'archive avec Node et MySQL
  fournis (`docs/guide/appli-mac.md`). Une étape ajoutée à l'installation se reporte dans `AGENTS.md` (la marche à
  suivre des agents IA, lisible par son adresse sans cloner le dépôt), `docs/guide/installation.md` et la compétence
  `skills/pecule/SKILL.md`, recopiée dans `.claude/skills/pecule/` (un test compare).
- **Le paquet npm « create-pecule » n'est que l'installateur** (`scripts/pecule.mjs`, fabriqué par
  `node scripts/paquet.mjs --npm` ; commande `npm create pecule` — npm refuse le nom « pecule », trop proche d'un
  autre paquet) : il télécharge l'archive de la dernière version et contrôle son empreinte, par les mêmes fonctions
  que `maj.mjs` (`scripts/lib/archive.mjs`). Rien de l'appli n'est sur npm, et il ne se republie que lorsqu'il
  change (`npm publish dist/paquet/npm --access public`, que le titulaire du compte npm valide dans son navigateur).
- **Avec Docker, rien à écrire** : les secrets sont tirés par le service « reglages » et gardés dans un volume
  (`src/lib/settings-file.ts`). Ce que donne l'environnement l'emporte ; on ne tire jamais un secret à la
  place d'un secret que l'installation a déjà, et l'environnement n'en remplace aucun en silence (`refusals` : une
  variable du terminal ne se distingue pas d'une ligne de `.env` — le changement se demande par `FORCE_SETTINGS=1`).
- **`dependencies` = ce que le serveur charge en service**, rien d'autre : l'image et l'archive n'installent
  qu'elles. Ce qui ne sert qu'à construire l'écran va dans `devDependencies` (le build refuse un paquet mal rangé).
- **Les scripts de l'installation tournent avec Node seul** (`doctor`, `lien`, `importer` : aucun fichier TypeScript
  importé), lisent les réglages par `scripts/lib/reglages.mjs`, ont un `--help` et un `--json`, et n'affichent
  jamais un secret — sauf le lien du premier démarrage, qui est fait pour être remis.
- **L'appli de bureau ne change rien pour un serveur** : ce qui lui est propre se garde par
  `installKind() === "bureau"` côté serveur, par `useDesktop()` (ou `access.desktop`) à l'écran — où elle a ses
  mots : « cet ordinateur », jamais « le serveur », ni commande à lancer. La fenêtre n'est qu'une fenêtre : la page
  ne reçoit aucune API de la coque, tout ce qui peut se décider hors d'elle vit dans le superviseur
  (`scripts/bureau.mjs`, règles pures dans `src/lib/desktop.ts`), et chaque comportement de la coque a son essai
  rejouable (`bureau/essais/`) — lancée pour un essai (`--recette`), elle ne sort rien d'elle-même et n'installe
  aucune mise à jour : ce qu'elle trouve est noté (seul `maj.mjs` le lui demande, par `PECULE_RECETTE_MAJ`). Ce que
  la coque garde sur l'ordinateur s'écrit d'une pièce (`ecrire_prive`, `lieu.rs` : un fichier voisin, puis mis à sa
  place), et un essai qui le relit attend ce qu'il doit y trouver (`keptWhen`, `bureau/essais/lib/coque.mjs`), jamais
  une lecture faite une fois aussitôt le geste. Ce qu'elle retient de plus est une clé de `fenetre.json`, jamais un
  fichier de plus dans le dossier des données, et qui complète ce fichier le relit sous `lieu::ECRITURE` : deux fils
  s'y feraient perdre leur réglage. La fenêtre garde ainsi la taille qu'on lui donne (`taille`, en points, pas en
  pixels : la même d'un écran à l'autre) : écrite une fois le geste fini (`fenetre_changee`, `main.rs` — jamais à
  chaque évènement de taille, il en vient des dizaines par seconde, ni seulement à la sortie, qu'une mise à jour ou
  un installateur ne laissent pas passer), jamais celle d'un plein écran, d'une fenêtre réduite ni, sous Windows,
  agrandie ; elle s'y rouvre (`apparence::ouverture`), ramenée à l'écran principal sous Windows, où elle s'ouvre —
  sur Mac, c'est macOS qui la ramène à l'écran où l'on travaille, qui n'est pas toujours le principal : l'y borner
  rétrécissait la fenêtre agrandie sur un grand écran. Sous Windows, la barre de menus se pose après la création de
  la fenêtre et prend sa hauteur : la taille gardée lui est redonnée ensuite. Tant qu'on ne l'a pas retaillée, rien
  n'est retenu. Sa place suit le même chemin (`place` : son coin haut gauche, `coin_de`, dans les unités du bureau
  du système — des points sur Mac, des pixels sous Windows, où deux écrans n'ont pas toujours la même échelle :
  jamais comparée à une taille) : gardée une fois la fenêtre posée, et rendue seulement si un écran branché montre
  encore sa barre de titre (`apparence::en_vue`) — une fenêtre rouverte hors de vue ne se rattrape pas ; sans écran
  à lire, ou l'écran parti, le système la pose et la place gardée n'est pas récrite. L'écran où l'on quitte est
  gardé de même (`ecran` : son chemin seul — ni filtre ni fiche —, et le Pécule pour lequel il vaut, « local » ou
  l'adresse du serveur) : la coque le lit dans l'adresse de sa fenêtre (`garder_l_ecran`, `main.rs`), la page n'a
  rien à en dire ; il est gardé quand la fenêtre se ferme ou passe derrière, en quittant et chaque minute
  (`chaque_minute`), et la fenêtre s'y rouvre par son premier chargement, sans passer par l'accueil — sauf à la
  première ouverture, dont le lien crée le foyer : le superviseur annonce toujours une adresse où ouvrir, et seule
  celle-là passe devant l'écran gardé (`lieu::premiere_page`). Une page hors
  de la coquille de l'appli n'est pas un écran où revenir (`SANS_RETOUR`, `lieu.rs`) : une route ajoutée hors de
  la coquille dans `src/client/app.tsx` s'y ajoute (un test compare). Ce que la fenêtre écrit sur une page de
  Pécule passe par `dire_a_la_page` : à chaque page chargée, et à la page déjà là quand son serveur vient d'être
  reconnu — c'est la première d'un Pécule en ligne. La même appli s'ouvre aussi sur un Pécule en ligne (`bureau/src-tauri/src/lieu.rs`) :
  elle n'en est alors que la fenêtre — ni base ni serveur lancés, ni copie ni synchronisation, et le titre de la
  fenêtre dit toujours où sont les données. Un serveur ne sait qu'il est dans cette fenêtre que parce qu'elle
  s'annonce (`isShellAgent`) : cela ne donne aucun droit. On y entre par sa clé d'accès en passant par le
  navigateur (`src/lib/window-login.ts`) : la preuve ne quitte pas la page de la fenêtre, la coque ne rend à la page
  que le retour de sa propre demande, et le serveur ne crée un code que depuis une session de navigateur, hors démo.
  Changer de Pécule n'efface rien ; le Pécule de
  l'ordinateur ne s'efface que par « Effacer ce Pécule… », sur l'écran de démarrage — une question de la coque qui
  dit ce qui part, jamais le geste d'une page —, et il part à la corbeille, pas au néant. « Changer de Pécule… »
  n'arrête rien et ne passe par aucune fenêtre de question : l'écran du lieu montre par un schéma où l'appli est
  reliée et où elle le serait, dans les mots de l'appli, et le Pécule ouvert le reste tant qu'un autre n'est pas
  choisi. Un texte de la coque se déclare dans
  `src/lib/desktop-texts.ts` et se traduit comme les autres (`pnpm exec tsx scripts/bureau-textes.ts` refait son
  fichier ; un test compare). Ce que macOS ajoute de lui-même à l'appli — « Tout fermer » et la liste des fenêtres
  du menu « Fenêtre », la recherche du menu « Aide » — s'écrit dans une des langues qu'elle déclare
  (`CFBundleLocalizations`, `bureau/src-tauri/Info.plist` : celles de Pécule, le français d'abord, comme le repli de
  la coque ; un test compare, et la fabrication le relit dans l'appli fabriquée) : sans elles, macOS la tient pour
  anglaise. **La barre des menus du Mac est rangée comme macOS range celle d'une appli** — Pécule, Fichier,
  Édition, Présentation, Aller, Fenêtre, Aide —, « Fenêtre » et « Aide » sous les identifiants que macOS reconnaît
  (`WINDOW_SUBMENU_ID`, `HELP_SUBMENU_ID`). Ce qui parle à l'écran n'y vaut que devant une page de Pécule : grisé
  sur l'écran de démarrage et sur celui du lieu, et un écran que le foyer a retiré l'est aussi (`regler_le_menu`,
  `main.rs` ; règle pure `offert`, `menus.rs`). **Un élément n'y reste jamais offert sans rien faire** : un geste
  que toute page de Pécule ne sait pas faire — celle d'un Pécule en ligne plus ancien que l'appli, celle d'un
  foyer qui n'a pas de quoi (« Nouvelle opération… » sans compte tenu à la main) — n'est offert que si la page le
  nomme à la fenêtre (`avec`, dans `shellNote("menu")` ; `SHELL_MENU_NAMED`, `src/lib/desktop.ts`, et
  `QUE_LA_PAGE_NOMME`, `menus.rs` : un test compare). Le menu du Dock (`dock.rs`, clic droit sur l'icône) porte
  les jumeaux de quelques éléments de la barre, sous le préfixe `dock:` : le même geste, le même grisage, et la
  fenêtre fermée revient devant. Le signe d'un raccourci est écrit par macOS pour le clavier de la
  machine (« ⌘& » pour « ⌘1 » sur un clavier français) : un essai contrôle qu'il y en a un, jamais lequel.
- **Le superviseur et la coque valent pour Mac et pour Windows** (portage en cours : le socle, la fenêtre,
  l'installateur et les notifications sont là ; la publication suit). Ce qui diffère d'un système à l'autre se garde
  par `process.platform === "win32"` dans le superviseur, par `cfg(windows)` et `cfg(unix)` dans la coque ; les règles
  restent pures, dans `src/lib/desktop.ts`, essayées sur Mac comme les autres. Sous Windows rien ne s'arrête par un
  signal : la base par une requête (`SHUTDOWN`), le serveur par son canal rompu, un superviseur resté par le fichier
  de demande (`bureau.arret`). La base n'a toujours aucun port : un canal nommé, au nom tiré à chaque lancement
  (`pipeName`), que le pilote joint par un flux (`bySocket`, `pipeTarget`, `src/lib/db-connection.ts`), jamais par
  `socketPath` — il y enverrait le mot de passe en clair là où MySQL l'attend chiffré. Un programme lancé l'est sans
  fenêtre (`windowsHide`, `SANS_FENETRE`), un outil du système par son chemin dans `System32`. L'appli n'embarque
  aucune bibliothèque de l'outillage C++ de Microsoft (`VC_RUNTIME`) : la licence de MySQL ne permet de s'appuyer sur
  elles que si elles n'accompagnent pas le programme ; le superviseur contrôle leur présence avant de lancer la base,
  et la fabrication lit dans les fichiers de MySQL qu'il n'attend rien d'autre (`peImports`, `src/lib/pe-file.ts`). Ce
  que MySQL pour Windows ne sait pas faire se dit avant de le lancer (un dossier dont le nom sort de la page de codes
  du système), jamais par un arrêt sans un mot. Un essai de l'appli ne suppose pas le Mac : ce qu'il demande au
  système passe par `bureau/essais/lib/systeme.mjs`, et il joint la coque en recette par `reach` (`lib/coque.mjs` : un
  socket sur Mac, un port de la machine et un jeton sous Windows). Une branche `bureau/…` joue les deux flux, « Appli
  de bureau » (Mac) et « Appli de bureau (Windows) ».
- **La fenêtre sous Windows** (WebView2) ne se comporte pas comme WKWebView, et la coque n'y suppose rien du Mac :
  l'adresse d'une fenêtre qui vient d'être créée est une page vide tant que rien n'est chargé (ce qu'on veut en
  retenir se prend à son premier chargement, `page_chargee`) ; une navigation que le réseau refuse remplace la page
  par une page d'erreur (ce qui ne doit pas s'afficher se refuse dans `on_navigation`, `retour_sans_suite`) ; fermer
  la fenêtre quitte l'appli, puisque rien ne la rappellerait. « Fini » y est dit de toute navigation, même de celle
  que la coque vient de refuser : seule une page qui a commencé à s'afficher a fini de se charger (`commencee`) —
  sans quoi ce que la page rend à la coque par une adresse refusée lui serait redemandé sans fin. Refuser une
  navigation n'y retient pas sa demande, que WebView2 a pu envoyer au serveur pendant que la coque tranchait
  (relevé le 05/12/2026 : un lien extérieur suivi dans la fenêtre était demandé par elle, avec ses témoins pour cet
  hôte, avant de partir dans le navigateur) : ce que la règle d'une fenêtre refuse est refusé aussi là où partent
  ses demandes de page (`sans_demande_refusee` : la coque y répond elle-même, rien ne va au réseau), et une règle
  de navigation ajoutée à une fenêtre s'y reporte. Une navigation, même refusée, chasse celle que la fenêtre avait
  en cours — dans la fenêtre du Mac aussi : ce que la page dit à la coque sans geste de la personne passe par une
  demande de fenêtre (`window.open` ; voir « Une chose que l'écran demande à la fenêtre », plus bas), et une
  demande de fenêtre se refuse à même WebView2, dans l'appel qui l'annonce (`sans_fenetre_de_plus`), jamais au tour
  suivant. Le code propre à Windows ne se compile que sur le flux
  « Appli de bureau (Windows) » : ce qui peut y être une règle pure l'est, sous `cfg(any(windows, test))`, et
  s'essaie sur Mac par `cargo test` (les points d'une icône, `apparence.rs` ; le dialogue de l'instance unique,
  `instance.rs`). Une seule appli s'ouvre par dossier de données (`instance.rs`) : Windows remet une adresse
  « pecule://… » en lançant un second programme, qui la passe à la fenêtre ouverte — elle seule garde la demande de
  connexion — et s'arrête ; un second lancement sans adresse ramène de même la fenêtre devant. Le premier se
  reconnaît à un verrou du dossier des données et se joint sur la machine seule, par deux mots tirés au sort que
  seul ce dossier, fermé aux autres comptes, connaît : jamais par un nom qu'un autre compte devinerait (canal nommé,
  socket du dossier temporaire). Tout fichier que la coque pose dans le dossier des données s'ajoute à
  `SHELL_ENTRIES` (`src/lib/desktop.ts` : le superviseur refuse un dossier qui porte autre chose) et à ce que
  `mettre_de_cote` laisse en place (`lieu.rs`). À l'écran, ce qui nomme une chose du système — le Dock ou la barre
  des tâches, un menu de l'appli, « ⌘ » ou « Ctrl » — se choisit par `shellOnWindows()` (`src/client/desktop.ts`),
  d'après ce que la fenêtre annonce (`shellSystem`).
- **L'installateur de Windows ne touche qu'à l'appli, jamais aux données.** Il est fabriqué par Tauri sur son
  modèle NSIS (`bureau/src-tauri/tauri.windows.conf.json`) et pose l'appli dans le compte, sans droits
  d'administrateur. Ce que le modèle ne fait pas vit dans les accroches de Pécule
  (`bureau/src-tauri/windows/accroches.nsh`), et ce qu'il fait se lit dans son modèle avant d'être supposé : le
  dossier de l'appli s'écrit sans accent, comme celui des données (`PECULE_DOSSIER`, `lieu.rs`) ; l'appli ouverte
  est fermée par elle-même avant qu'un fichier soit touché (`pecule.exe --quitter`, par le chemin de l'instance
  unique : serveur et base arrêtés comme par son menu), arrêtée d'office seulement à défaut, et l'installateur
  attend que ses programmes aient rendu leurs fichiers — un programme de plus que l'appli lance s'ajoute à ce qu'il
  attend ; une version en place est retirée par son propre désinstallateur avant que la nouvelle soit posée. Rien
  n'y nomme le dossier des données ni n'efface un dossier entier (un essai le garde) : le Pécule de l'ordinateur
  ne s'efface que depuis l'appli. Sous Windows, une mise à jour est l'installateur de la nouvelle version, que
  l'appli lance avant de s'en aller : `download_and_install` n'y revient pas — ce qui doit être fait avant
  d'installer l'est avant de l'appeler, et c'est l'installateur qui rouvre l'appli. Les réglages de Windows ne
  portent ni clé ni adresse d'essai : ce que l'appli installée lit pour se mettre à jour est ce que la fabrication
  signe (`pecule-windows.json`), sous la clé du projet, qui reste dans la seule tâche « signature » de la
  publication. Un essai qui installe pour de vrai (`bureau/essais/installateur.mjs`, `maj.mjs` sous Windows) ne se
  joue que sur une machine jetable, à qui on le dit (`--machine-jetable`), refuse un compte qui porte Pécule ou ses
  données (`peculeFound`) et retire ce qu'il a posé ; l'essai des mises à jour tire sa propre clé
  (`maj.mjs --fabriquer`), qui ne signe que pour lui et ne quitte pas la machine.
- **Une adresse au schéma de l'appli ne vaut que ce que la coque peut vérifier.** N'importe quel site peut faire
  ouvrir « pecule://… » : le retour d'une connexion n'est rendu à la page que s'il répond à la demande partie d'elle
  (`connexion.rs`), et le clic d'une notification de Windows — qui revient par une telle adresse, faute de revenir à
  l'appli elle-même comme sur Mac — ne mène à son écran que s'il porte le mot tiré à ce lancement et un chemin de
  Pécule (`clic`, `notifications.rs`). Une adresse de plus au schéma de l'appli se donne de même de quoi la
  reconnaître, et son essai joue celle qu'un site écrirait. Sous Windows, les notifications passent par le centre de
  notifications sous l'identifiant de l'appli, que seul l'installateur fait connaître : elles s'essaient donc sur
  l'appli installée (`installateur.mjs`, `PECULE_NOTIFICATIONS_REELLES`), qui se sait installée parce que Windows la
  range parmi les applis de l'ordinateur (`en_paquet`) — jamais d'après le réglage de ses notifications, que Windows
  Server ne tient pour aucune appli : un réglage absent ne coupe rien ; ce qu'une notification dit s'écrit par la
  règle qui l'échappe (`toast`), jamais par un texte collé dans du XML.

## Interface

- Un écran passe par `PageHeader` (il porte le titre, le retour et la zone sûre du téléphone ; `sticky` : ce qui
  reste sous la barre au défilement sur téléphone, comme le choix du mois). Ajouter un écran =
  sa route (`src/client/app.tsx`), `ROUTES` (`components/MobileShell.tsx`), `NAV` (`src/client/nav.ts`) et sa page
  d'aide (`HELP_RULES`, `src/lib/manual-help.ts` : le « ? » de la barre du haut y mène ; un test le vérifie). Un
  écran de `NAV` a aussi sa ligne dans `SHELL_SCREENS` (`src/lib/desktop-texts.ts` : le menu « Aller » de l'appli
  pour Mac ; un test compare).
- Mise en page différente sur ordinateur : un composant `…Desktop` choisi par `useMedia("(min-width: 768px)")`
  **après** tous les hooks. Ne jamais définir un composant à l'intérieur d'un autre.
- **La place d'un écran n'est pas celle de la fenêtre** : le menu de l'appli (228 points, 60 replié) et le panneau
  de l'assistant (400 points) la réduisent — une fenêtre de 1280 points, panneau ouvert, ne laisse à la page que
  578 points, moins qu'une fenêtre de 1024 ; une fenêtre de 800 points en laisse 498. La fenêtre (`useMedia`,
  `md:`) ne dit que la coquille, téléphone ou ordinateur ; ce qu'un écran range autrement selon la place se décide
  sur la largeur de la page, que la coquille mesure (`usePageRoom`, `src/client/shell.ts` ; seuils et règles pures
  dans `src/lib/page-room.ts`), ou sur celle de son conteneur (`@container`). Une mise en page large à plusieurs
  colonnes se choisit par `useRoomy()` (`src/client/useRoomy.ts`), pas par `useMedia("(min-width: 1024px)")`. Dans
  une classe, `lg:`, `xl:` et `2xl:` comptent en fenêtre : un écran écrit `page-lg:`, `page-xl:` et `page-2xl:`
  (variantes de `src/styles/index.css` ; seuils dans `PAGE_STEPS` — ce que la page garde, menu ouvert, dans une
  fenêtre de 1024, 1280 et 1536 points). La coquille mesure la page et écrit sur elle les paliers atteints
  (`data-page`, `PageRuler`, `Layout.tsx`), que ces variantes lisent : une largeur mesurée ne dépend ni du
  navigateur ni de son zoom. Seules la coquille et la présentation de bienvenue, qui prend tout l'écran, gardent les
  seuils de fenêtre : un test refuse les autres. Ce n'est pas une requête de conteneur, et c'est voulu : quand la
  page est zoomée, Safari déplace les seuils qu'une telle requête écrit en points (relevé le 03/12/2026 dans
  Safari 27.2 à 75 % : 700 points ne jouaient qu'à 933, 960 qu'à 1280) et laisse justes ceux écrits en rem. Un
  seuil de requête de conteneur s'écrit donc en rem, dans une classe (`@[17rem]:`) comme dans la feuille de style
  (`@container (min-width: 28.125rem)`), jamais en points : un test le refuse. Mais en densité compacte, où la
  racine passe à 14 points, il joue un huitième plus tôt, comme les marges — alors qu'un texte, dimensionné en
  points, ne change pas : une requête de conteneur ne range que ce qui se resserre avec la densité. **Ce dont le
  plancher est un texte se mesure** (des tuiles de front, des cartes qui écrivent trois montants, le corps d'un
  chiffre, les noms du dock) : d'après la largeur de la page pour ce qui tient à elle (`page-xl:` pour la vue du
  mois, `[data-page~="lg"]` pour les douze colonnes du tableau de bord, `usePageFit` pour la rangée de ses
  chiffres clés), d'après celle du bloc sinon (`WidthRule` et `FitGrid`, `components/WidthRule.tsx` — une règle
  sans hauteur posée avant ce qu'elle range ; `StatGrid` et, par `useFit`, le corps de ses tuiles), avec sa règle
  pure à côté (`statCols`, `tileRoom`, `kpiCols`). Le rangement est alors le même à tout zoom et dans les deux
  densités. Aucune unité ne fait les deux (relevé le 04/12/2026, Safari 27.2 à 75 % : dans un conteneur dont la
  largeur vient de la mise en page — tous ceux de l'appli —, seul le rem écrit nu joue juste, les points, `rlh`
  et `calc()` sont déplacés ; dans un conteneur de largeur écrite, c'est l'inverse). Un
  écran qui pose un menu à côté de son contenu (réglages, manuel) ne le fait que si la page a la place des deux
  (`sideMenuRoom(largeur du menu)` : le contenu garde la largeur d'un téléphone) ; sinon il reprend le parcours du
  téléphone — la liste, puis l'écran choisi —, avec `BackLink` (`components/ui.tsx`) au-dessus du titre, puisqu'un
  ordinateur n'a pas la barre de retour. Une rangée de chiffres clés passe par `StatGrid`
  (`components/blocks.tsx` ; `cols={5}` pour cinq), jamais par une grille `md:grid-cols-4` écrite sur place : elle
  se règle sur sa place, qu'elle mesure, et sa dernière rangée n'a pas de trou. Un chiffre mis en avant dans une tuile réduit son
  corps s'il n'y tient pas (`useFit`, `src/client/useFit.ts` — `Stat`, les chiffres clés du tableau de bord et les
  tuiles de la vue du mois sur téléphone le font) : il ne sort jamais de sa carte. Une ligne « libellé, valeur » laisse à la valeur de quoi passer à la ligne
  (`min-w-0`, jamais `shrink-0` sur un texte libre) : un nom, une remarque sont plus longs dans une autre langue ou
  chez un autre foyer que dans la démo.
- **La barre de défilement de la page garde sa place** (`html { overflow-y: scroll }`, `src/styles/index.css`) :
  Safari et l'appli pour Mac (WebKit) retirent ses dix points de la largeur que voit une requête média, ce que
  Chrome et Firefox ne font pas — sans cette place gardée, un seuil dépendrait de la hauteur de la page. Pour la
  même raison, rien de ce qui pose ou retire cette barre ne dépend de la seule largeur de la fenêtre : sur un
  ordinateur elle est réservée à toute largeur (`PAGE_BAR_MEDIA`, `src/lib/page-room.ts` : à partir de 768 points,
  ou une souris sans écran tactile — la feuille de style écrit la même requête, un test compare). Posée d'après la largeur seule,
  elle ôtait à la fenêtre les dix points qui la faisaient poser : dans une fenêtre de 768 à 777 points, l'écran
  passait sans fin de la mise en page du téléphone à celle de l'ordinateur, ou se figeait entre les deux. Elle y
  est dessinée pour `html` et pour `body` (WebKit la prend à `body` d'abord, et ne la refait pas toujours quand
  cela change), et ni une fiche (`Sheet`) ni l'assistant ouvert sur la présentation de bienvenue n'y bloquent le
  défilement de la page. Ce que l'écran fait défiler en lui-même (une liste, une rangée de raccourcis) a
  sa barre fine dessinée à partir de 768 points ; en dessous, dans la fenêtre étroite d'un ordinateur, elle prend
  cette épaisseur et cette teinte par `scrollbar-width` et `scrollbar-color`, jamais par `::-webkit-scrollbar` :
  celui-ci pose une barre pour de bon sous chaque rangée chez qui le système les efface. Un seuil qui doit valoir pour une
  largeur de fenêtre précise en tient compte : le panneau de l'assistant s'ouvre à `PANEL_MEDIA`
  (`src/client/assistantBus.ts`, 1270 points de requête pour une fenêtre de 1280, la plus étroite à laquelle
  l'appli pour Mac s'ouvre d'elle-même — elle prend la largeur que l'écran permet jusqu'à 1440, puis la taille qu'on
  lui a donnée, `apparence::ouverture`),
  écrit en rem comme les seuils de Tailwind — une variante `min-[…px]` est rangée avant `md:` dans la
  feuille de style et perd. Un observateur de taille (`ResizeObserver`) ne suit jamais un élément dont la hauteur
  change quand l'écran se range autrement (la page, une carte) : la coquille mesure la place de la page sur une
  règle sans hauteur, `useFit` suit le libellé de la tuile, pas son chiffre — sans quoi le navigateur signale
  « ResizeObserver loop », et l'appli l'envoie au suivi technique.
- **Un tableau n'est jamais coupé par sa carte.** `DataTable` (`components/DataTable.tsx`) se mesure : quand il ne
  tient pas dans la place qu'il a, il masque ses colonnes secondaires — celles qui portent `hideBelow`, « 2xl »
  d'abord, « lg » en dernier —, puis, si ses colonnes essentielles ne tiennent pas non plus, passe en fiches : une
  par ligne, la première colonne en titre, chaque valeur sous son libellé, toutes les colonnes revenues ; il remonte
  quand la place revient (`useTableFit`, règle pure `src/lib/table-fit.ts`). Rien à régler là où on le pose : une
  colonne sans `hideBelow` est essentielle, le rang des autres dit dans quel ordre elles cèdent. Une cellule de pied
  posée sous une colonne masquable porte sa classe (`col-lg`, `col-xl`, `col-2xl`), jamais `hidden lg:table-cell` :
  elle se masque avec elle. `Table` (`components/blocks.tsx`) suit la même mesure et prend sa forme en cartes. Une
  carte qui coupe sans défiler (`overflow-clip`, `overflow-hidden`) ne porte rien qui puisse être plus large
  qu'elle : ce qui peut l'être se mesure, ou défile (`overflow-x-auto`) — un contrôle qui cherche ce qui déborde
  regarde aussi ce qu'une carte coupe, et ce qui dépasse d'elle sans que sa propre boîte déborde (une rangée trop
  longue pour une carte trop étroite). Dans un tableau, une valeur qui ne doit pas passer à la ligne (une période,
  une date) le dit (`whitespace-nowrap`) : c'est ce qui fait descendre le tableau d'un palier au lieu de la plier.
  En fiches, il n'y a plus d'en-tête à cliquer : le tri se choisit dans la liste posée au-dessus (« Trier par » —
  les colonnes triables, nommées par leur en-tête, qui est donc un texte — et le bouton qui inverse l'ordre ; règles
  pures `cycleSort`, `pickSort`, `flipSort`). C'est le même tri : il est gardé quand le tableau reprend ses colonnes.
- Les onglets d'un écran passent par `Tabs` (`components/ui.tsx`). Quand ils ne tiennent pas sur une ligne, la
  rangée défile de côté sur un téléphone, sous le pouce ; sur un ordinateur — sa coquille, ou une souris dans une
  fenêtre étroite — ils passent à la ligne, tous en vue. Rien à régler là où on les pose.
- Une requête dont la clé change avec un réglage de l'écran porte `placeholderData: keepPreviousData` ; l'écran ne
  montre le squelette qu'au premier chargement.
- Rien ne bouge sous le curseur dans la barre du haut : ce qui s'y montre par moments vit dans sa zone souple, au
  bout du fil d'Ariane, et ne s'affiche que si elle a la place (requête de conteneur : « Aujourd'hui », `PeriodToday`,
  `components/PeriodPicker.tsx`) ; un bouton dont le texte change garde la largeur du plus long (libellés empilés).
  Et elle ne déborde pas : elle mesure ce qu'elle porte et s'en déleste pas à pas (`useBarShed`, `Layout.tsx`), dans
  l'ordre de `BAR_SHEDS` (`src/lib/top-bar.ts`) — ce qu'on ajoute à la barre y prend son rang, ou reste toujours.
- Opérations et Factures forment une section (`components/OpsSection.tsx`) : les deux écrans restent montés, celui
  qu'on quitte est masqué. Ils lisent leur adresse par `useTabParams()` et `useTabState()`, jamais par
  `useSearchParams()` ni `useLocation()` (un écran masqué y lirait l'adresse de l'autre, et tous deux seraient rendus
  à chaque bascule).
- Couleurs : `var(--color-accent)` et les variables `--series-1…8` des graphiques, jamais de couleur en dur. La
  couleur d'origine est un bleu pétrole (`DEFAULT_ACCENT`) : elle porte ce qui s'actionne et ce qui est choisi
  (`bg-accent text-white` : bouton, onglet, jour d'aujourd'hui, jauge) ; l'encre (`--color-ink`) est au texte.
  Elle se tient à distance du vert de l'argent — un essai mesure l'écart. Une famille du menu a sa teinte
  (`--fam-<famille>`, posée par `data-fam`, portée par `.fam-ico`) : elle dit où l'on est, ne change ni avec la
  couleur ni avec un thème, et n'est ni verte ni rouge. Le style (`data-style`, `src/lib/styles.ts`) change la palette
  et la place du menu, jamais un écran : rien ne se décide par `stylePref()` hors de la coquille (`Layout.tsx`), de la
  visite guidée et des commandes de l'apparence.
  Contraste de 4,5 au moins. Pas de script en ligne (la CSP l'interdit). Le vert et le rouge (`--color-pos`,
  `--color-neg`) sont réservés à l'argent : ce qui entre, ce qui sort, ce qui est mis de côté. Ils sont faits pour
  être lus ; un aplat (barre, bloc, pastille d'une légende) prend `--color-pos-fill` ou `--color-neg-fill`, de la
  même teinte et plus clairs. La paire se retouche à deux : un daltonien doit la distinguer côte à côte, et un essai
  le mesure dans la feuille de style (`src/lib/color-check.test.ts`). Un graphique qui oppose ce qui entre à ce qui
  sort prend cette paire ; celui qui ne montre que des dépenses reste à l'encre (un écran tout rouge se lit comme
  une alerte). La couleur choisie dans Réglages peut elle-même être verte : une série posée à côté d'un vert prend
  `--color-ink`, pas l'accent.
- Ce qu'un écran colle sous la barre du haut se place par `--shell-top` (`top-[var(--shell-top)]`,
  `top-[calc(var(--shell-top)+1rem)]`), jamais par 52 px écrits sur place : la hauteur de ce qui est collé en haut de
  la fenêtre dépend de la forme du menu (`src/styles/index.css` ; un essai refuse une hauteur écrite en dur).
- Le logo est `<AppLogo>` ; sous 40 points (menu, barre du haut, maquette), `<AppLogo small>` : le coffre fermé de
  l'onglet, net en petit, qui porte son arrondi, son filet et son ombre (`.app-mark`) — ne lui donner que sa taille.
- Un chiffre mis en avant porte `.figure` ; un montant étiqueté porte `.chip` et son ton (`.chip-pos`, `.chip-neg`,
  `.chip-solid` pour l'épargne, `.chip-dashed` pour ce qui est attendu). Pas de titre en capitales.
- Un choix entre quelques options côte à côte passe par `Segmented` (`components/ui.tsx`). Aucune option ne sort de
  son bandeau : quand la place manque — une autre langue, la densité compacte, qui resserre la commande sans réduire
  son texte, une fenêtre étroite —, il se serre sur sa ligne, passe ses libellés sur deux lignes, puis empile ses
  options, palier par palier (`nextFit`, `src/lib/segmented.ts`), et reprend ses aises quand la place revient. Rien
  à régler là où on le pose : ni largeur calculée pour le français, ni `whitespace-nowrap` autour ; il se règle sur
  ce qui le contient — deux bandeaux côte à côte se posent donc dans une rangée qui passe à la ligne
  (`flex min-w-0 flex-wrap`), sans quoi c'est la rangée qui sort de sa carte. Ce qui dépend de la place d'une
  commande se décide par une requête de conteneur (`@container`, `@xl:`), pas par la largeur de la fenêtre (`md:`) :
  à côté du menu des réglages, une ligne n'a parfois que la largeur d'un téléphone — `SettingRow wide` pose sa
  commande à droite quand la ligne en a la place, dessous sinon.
- Une ligne qui ouvre ses opérations, une fiche ou un écran le montre avant qu'on la survole : elle porte `group` et
  finit par `RowChevron` (`components/ui.tsx`) — le chevron prend la couleur de l'appli et avance d'un pas sous la
  souris ou au clavier —, et son fond s'éclaire au survol (`hover:bg-bg` sur une carte ; sur un fond déjà teinté,
  `hover:bg-card` et son filet). Un nom et un montant seuls se lisent comme un texte : les catégories d'un poste
  déplié, dans l'Analyse, s'ouvraient sans que rien le dise (un essai les garde). Ce qui se déplie porte, lui, un
  chevron vers le bas.
- Infobulle : un `title` (ou `data-tip`) suffit, la bulle de l'appli le remplace partout (`components/Tooltip.tsx`) ;
  un raccourci écrit entre parenthèses à la fin (« Rechercher (⌘K) ») est rendu comme une touche. Pour expliquer un
  chiffre : une pastille `<span data-tip={…} tabIndex={0}>` (elle s'ouvre aussi au toucher).
- Un raccourci affiché se dit pour le clavier de la personne : le code l'écrit dans les signes du Mac et le passe
  par `keys()` (`src/client/keys.ts` ; règle pure `src/lib/shortcut.ts`) — `t("Rechercher ({touche})", { touche:
  keys("⌘K") })` —, qui rend « ⌘K » sur un appareil d'Apple et « Ctrl+K » ailleurs, le nom des touches dans la
  langue du membre (« Strg », « Umschalt »). Jamais un signe du Mac dans un texte passé à `t()` : un test le refuse.
  L'appli écoute les deux (`metaKey` ou `ctrlKey`).
- Un montant affiché passe par `money()`, `moneyIn()`, `kMoney()`, `unitMoney()` ou `kAxis()` (`src/client/format.ts`) :
  ce sont eux que le mode discret masque. Un montant qui quitte l'écran (question posée à l'assistant) prend
  `plainMoney()`. Un chiffre calculé s'explique par `info` sur `Stat` ou par `<InfoTip>`. Les marges et hauteurs
  restent en rem (classes Tailwind) : c'est ce que la densité « compacte » resserre.
- Un réglage s'écrit avec les briques de `components/SettingsSection.tsx` : `Section` (son titre, et `scope` — la
  pastille qui dit qui il concerne : cet appareil, moi, tout le foyer, l'administrateur), `SettingRow` (un nom, une
  phrase, la commande à droite ; `wide` ou `stacked` pour une commande large), `Switch` pour ce qui s'allume et
  s'éteint (la case à cocher reste pour choisir dans une liste), `NameList` pour une liste de noms, `Disclosure` pour
  ce qui sert rarement. Chaque geste est enregistré aussitôt : pas de bouton « Enregistrer », sauf pour un texte
  qu'on saisit (une clé, une adresse). Les essais de l'appli de bureau passent par ces écrans (chacun s'y ouvre,
  et l'apparence, les notifications, les mises à jour, cet appareil et le retour de la banque y sont joués :
  `bureau/essais/fenetre.mjs`, `enligne.mjs`) : ce qui s'y replie, s'y renomme ou s'y déplace se reporte dans
  l'essai, rejoué sur une branche `bureau/…` avant l'étiquette (`node scripts/etiquette.mjs --controle <nom>` : il
  attend que la machine Mac soit libre et dit le bilan) — une publication échoue sur un essai qui ne suit plus
  l'écran.
- Une fiche — ce qui s'ouvre par-dessus un écran pour montrer, saisir ou corriger — passe par `Sheet`
  (`components/ui.tsx`) : feuille du bas sur téléphone, tiroir à droite sur ordinateur. Une fiche atteinte depuis
  une autre (un choix, puis sa feuille ; une fiche, puis sa correction) reçoit `back` : la flèche de son titre y
  ramène sans rien fermer — jamais un lien « Retour » écrit dans son contenu, et pas de `back` pour une feuille
  ouverte seule. La coquille reconnaît l'étape d'elle-même (`src/lib/sheet-steps.ts`) : le panneau reste, le contenu
  glisse. Le bouton qui valide un formulaire se pose dans `SheetActions`, avec `sheetSubmit` et, à sa gauche,
  `sheetCancel` : il reste à portée au bas de la fiche, aussi long que soit le formulaire ; ce qui retire
  (« Retirer… », après `ask()`) le suit, en fin de feuille.
- Une question avant un geste qui coupe, retire ou efface passe par `ask()` (`components/Ask.tsx` : une feuille de
  Pécule, découpée par `splitQuestion` ; `action` nomme le bouton qui confirme, `danger` un geste qui ne se défait
  pas, `cancel` le bouton qui renonce quand « Annuler » se confondrait avec le geste), jamais par `confirm()`,
  `alert()` ni `prompt()` — dans les réglages comme ailleurs : un test le vérifie pour tout l'écran (`src/client`).
- **Rien de ce qu'un écran montre ne dépend de l'IA seule.** Ce qu'un document apporte (un bien, un crédit, un
  placement) se saisit aussi à la main, en quelques champs, au même endroit ; l'IA accélère, elle ne conditionne
  jamais. Un écran qui n'a encore rien à montrer passe par `EmptyState` (`components/EmptyState.tsx`) : ce qu'il
  montrera, le geste pour le remplir à la main (`EmptyAction`), et — `docs` — le document que Pécule sait lire à
  la place, proposé seulement si le foyer a une IA (`useAiReady`) ; sinon l'écran dit qu'il en faut une, et où la
  brancher (`here` : l'écran est lui-même l'endroit où l'on dépose). Un écran qui vit des comptes, quand le foyer
  n'en a aucun, passe par `NoAccounts` : relier sa banque, importer un fichier, tenir un compte à la main. Le grand
  écran vide ne vaut que pour « rien encore » : une recherche ou un filtre qui ne garde rien dit seulement
  « aucun » (`Empty`). Ce qui s'ajoute à la main se corrige et se retire à la main : un geste qui retire passe par
  `ask()`. La présentation de bienvenue et « Bien démarrer » proposent toujours un chemin sans service ni IA.
- Un `useEffect(() => expr)` qui renvoie une valeur casse l'écran : toujours des accolades.
- Une réponse gardée sur l'appareil (requêtes de `KEEP`, `src/client/offline.tsx`) peut dater de la version d'avant :
  un champ ajouté à l'une d'elles se lit avec un repli (`data.history ?? []`) et se déclare facultatif — sans quoi
  l'écran ne s'ouvre plus chez qui avait l'ancienne réponse. « Recharger », sur l'écran d'erreur, oublie ces données.
- Un morceau de code qui ne se charge pas ne fait recharger la page que si le serveur sert une autre version
  (`loadChunk`, `src/client/reload.ts` ; règle pure `anotherVersion`, `src/lib/reload.ts` : sa page d'entrée nomme un
  autre script). Un chargement coupé n'est pas un morceau disparu : une page demandée pendant qu'un écran charge son
  code coupe ce chargement, la page qui s'en va l'apprend comme un échec, et la recharger alors la retenait sur place
  (relevé le 05/12/2026 : l'accueil chargeait son tableau de bord, la page demandée ne s'ouvrait pas). Un
  rechargement que l'appli décide d'elle-même annule la navigation en cours : il ne part que d'un fait vérifié.

## Étendre Pécule

| Ajouter | Où |
| --- | --- |
| Un outil de l'assistant et du serveur MCP | `src/server/tools/` : nom, description, schéma zod, `run` (et `describe` pour une action) |
| Un type de document lu par l'import massif | `src/server/imports/extractors/` + une ligne dans `EXTRACTORS` ; au besoin `rows` (longue liste lue en plusieurs réponses, corrigeable ligne à ligne), `parts` (plusieurs objets dans un fichier), `shared` (choix reporté aux fichiers du même objet), `overview` (ce que le lot dit d'ensemble) — voir `releve.ts` |
| Une catégorie du référentiel de départ | une ligne dans `STARTER_CATEGORIES` (`src/lib/starter.ts`), à la suite de son poste, avec `added: true` : une installation neuve la reçoit, et un foyer déjà installé aussi, de lui-même, au démarrage qui suit sa mise à jour (`updateStarter`, `src/server/starter.ts` ; règles pures dans `src/lib/starter-update.ts`) — avec ses règles et les opérations qu'elles classent, jamais un classement fait à la main, et l'écran dit ce qui a changé (Réglages → Classement) ; ses noms dans `STARTER_NAMES`, ses règles dans `STARTER_RULES` — et dans `STARTER_RULES_BEFORE` l'ancienne cible d'une règle qu'elle reprend à une autre ; la démo la reprend (`src/server/demo/data-banque.ts`, un test compare). Un code déjà distribué ne change plus de sens et ne se retire pas ; son nom, lui, peut être revu : le nouveau dans `STARTER_CATEGORIES` et `STARTER_NAMES` (celui d'avant y reste), l'ancien dans `STARTER_NAMES_BEFORE` (une catégorie) ou `STARTER_POSTES_BEFORE` (un poste) — un foyer qui porte encore l'ancien nom reçoit le nouveau, jamais celui qui l'a changé lui-même |
| Une marque (logo, reconnaissance d'un libellé) | une ligne dans `src/lib/brands.ts` |
| Un assistant qui se connecte au serveur MCP par OAuth | une ligne dans `src/lib/mcp-clients.ts` : son nom et ses adresses de retour exactes, prises dans le document qu'il publie ou dans sa documentation (un programme de l'ordinateur n'en a pas besoin : il revient par une boucle locale) |
| Un fournisseur d'IA | `AI_PROVIDERS`, `AI_PROVIDER_SPEC` (l'API qu'il parle, s'il a une adresse à saisir et si elle peut être locale, s'il répond sans clé) et `AI_PROVIDER_INFO` (`src/lib/ai-providers.ts`). Tout Pécule écrit ses demandes au format de l'API Messages de Claude : un fournisseur qui la parle se construit dans `buildClient` (`src/server/ai.ts`) ; un fournisseur qui parle Chat Completions, l'API Responses ou celle d'Ollama n'a rien de plus à écrire — sinon ce qu'il fait à sa façon, sous son nom dans `ChatDialect` (`src/lib/ai-wire-chat.ts` : l'effort, le décompte, ce qu'il veut relire au tour suivant), relevé dans sa documentation et essayé sur ses exemples. Une autre API : sa traduction pure dans `src/lib/ai-wire-<api>.ts` (la demande, le lecteur de la réponse en flux, ce qu'un refus fait retirer), essayée sur les exemples de sa documentation, et son branchement dans `kitOf` (`src/server/ai-wires.ts`), essayé contre un faux serveur. Son coût : un tarif dans `MODEL_PRICES`, ou `usageModel` s'il n'en a pas à calculer. Un serveur de modèles de la machine ou du réseau local se reconnaît à `servedLocally` (son adresse seule), jamais à un nom de fournisseur : c'est là que tiennent ses règles — appels comptés pour zéro tant que le foyer n'a pas saisi de tarif, réflexion coupée pour une lecture (dialecte « local » de `ChatDialect`), pas de titre court demandé ; un service en ligne joint par la même fiche ne reçoit rien de plus qu'avant. Ce qu'on dit d'un serveur de modèles se relève sur un vrai (Ollama, `llama-server`), pas seulement dans sa documentation |
| Un serveur de modèles repéré de lui-même sur la machine | une ligne dans `LOCAL_SERVERS` (`src/lib/ai-providers.ts` : sa fiche, son port habituel) et la question qui le reconnaît dans `findLocalServers` (`src/server/ai-wires.ts`) — une adresse écrite dans le code, une réponse dont la forme est contrôlée, relevée sur le vrai serveur. C'est une proposition (« Préparer sa fiche »), jamais un réglage : elle ne se montre que tant qu'aucune IA n'est en service, pour une fiche sans adresse, et rien n'est cherché par un Pécule installé sans Docker à une adresse publique (`seeksLocalServers`). L'écran n'affirme rien de ce serveur que Pécule ne puisse vérifier |
| Un service vocal (qui écoute et qui parle dans le mode vocal) | `VOICE_SERVICES`, `VOICE_SERVICE_SPEC` et `VOICE_SERVICE_INFO` (`src/lib/voice-services.ts` : ses modèles de départ, s'il a son adresse et sa clé à lui ou prend celle de sa fiche d'« Intelligence artificielle ») ; ce qu'il fait dans `listen`, `speak` et `voices` (`src/server/voice-services.ts` : chaque demande par `request`, `src/server/ai-http.ts` — aucune redirection suivie, une adresse saisie contrôlée puis jointe telle que contrôlée —, coût rendu à l'appelant), relevé dans sa documentation et essayé contre un faux serveur. La langue est toujours imposée, jamais devinée ; les voix proposées sont celles de la langue du membre. Hors la ressource Foundry, qui sert d'office comme elle l'a toujours fait, un service ne sert que choisi par son nom, après son essai : rien ne déplace la voix du foyer de lui-même, pas même un changement de fournisseur d'IA |
| Un appel à l'IA d'un nouveau genre, ou le tarif d'un modèle | `recordUsage(nom, …)` après l'appel ; son usage dans `usageKind` et `KIND_GROUP`, le tarif dans `MODEL_PRICES` (`src/lib/ai-usage.ts`) ; son libellé dans `components/AiCost.tsx` |
| Un écran facultatif | `MODULE_INFO` dans `src/lib/modules.ts` |
| Une carte ou un chiffre clé du tableau de bord | `DASH_CARDS` ou `DASH_KPIS` (`src/lib/dashboard.ts` : libellé, largeur d'origine, largeur minimale, et `form` si la carte a deux formes) et son contenu dans `blocks` ou `kpis` (`pages/Dashboard.tsx`) : le mode construction la déplace, l'élargit, la retire et la propose dans « Ajouter ». Une carte dit d'abord l'essentiel — un graphique (`components/RingCard.tsx`, `Sparkline`), quelques lignes — et garde la liste pour sa forme « détail » ; un chiffre clé porte une mini-courbe ou une jauge plutôt qu'une phrase. Un modèle est une ligne de `DASH_TEMPLATES` : dix cartes au plus, rangées pleines (un test le vérifie) |
| Un genre de ligne de « À traiter » | `ATTENTION_KINDS`, à sa place dans l'ordre de ce qui presse, et `ATTENTION_INFO` (`src/lib/attention.ts` : libellé, explication, `urgent` pour le ton de l'alerte, `each` s'il donne une ligne par objet, `admin`, `count` s'il a sa pastille dans le menu) ; sa ligne et son lien dans `factLines`, son texte dans `attentionText` et `groupText` ; son fait dans `attentionFacts` (`src/server/attention.ts` : par les comptes du membre, ou par `(owner_user_id IS NULL OR owner_user_id = ?)`) ; son icône dans `components/Attention.tsx`. L'interrupteur des réglages, le menu de la ligne (plus tard, ne plus signaler) et les outils `get_attention` et `set_attention` le reprennent d'eux-mêmes ; son nom s'ajoute à l'article du manuel (`a-traiter`). La liste se calcule à l'affichage : un genre ne garde rien en base, et ce que le membre coupe n'ôte rien aux écrans — seulement la ligne et la pastille |
| Un bloc de l'accueil du téléphone | `HOME_CARDS` (`src/lib/home-layout.ts`) et son contenu dans `blocks` (`pages/Home.tsx`) : le mode construction le déplace, le retire et le propose dans « Ajouter » ; il entre dans un modèle par `HOME_TEMPLATES` — hors de « Vue d'ensemble », un appareil déjà réglé le reçoit retiré (réglage gardé par l'appareil, `src/lib/card-layout.ts`) |
| Une fête ou un thème | `src/lib/seasons.ts`, recopié dans `public/theme-init.js` (un test compare) |
| Une couleur proposée dans Réglages | `ACCENTS` (`src/lib/seasons.ts`), son bloc `[data-accent="…"]`, clair et sombre (`src/styles/index.css`), et son nom dans `public/theme-init.js` (un test compare) |
| Un style (l'allure d'ensemble de l'appli et la forme de son menu) | une ligne dans `STYLES` (`src/lib/styles.ts` : nom, phrase, `nav` — colonne, dock ou en-tête de rubriques —, s'il impose le sombre, si les thèmes de l'année s'y appliquent), son nom dans `public/theme-init.js` (un test compare), sa feuille `src/styles/<style>.css` — tout sous `:root[data-style="<style>"]`, chargée après `index.css` (`src/client/main.tsx`) —, avec la vignette qui le montre (`.style-thumb[data-thumb="<style>"]`) ; sa palette passe les mesures de `src/lib/color-check.test.ts` (lisibilité, vert et rouge distincts pour un daltonien, couleur à distance du vert). Les écrans ne changent pas : ils lisent leurs couleurs dans les variables. Une autre forme de menu : `NavShape`, son composant à côté de `Dock.tsx` et de `Masthead.tsx`, son choix dans `Layout.tsx`, sa maquette dans la présentation (`DeskMock`), ses repères `data-tour` et la place des bulles dans `tourSteps` ; si elle colle quelque chose en haut de la fenêtre, sa hauteur s'ajoute à `--shell-top` |
| Une famille du menu | son groupe dans `NAV` (`src/client/nav.ts`), sa teinte `--fam-<famille>`, claire et sombre, et sa règle `[data-fam="<famille>"]` (`src/styles/index.css`) ; l'essai `src/lib/color-check.test.ts` mesure qu'elle se voit et qu'elle reste à distance du vert et du rouge |
| Une blockchain lue par une adresse publique | son genre et la forme de ses adresses dans `src/lib/crypto-chains.ts` (`WALLET_KINDS`, `detectWallet`), son lecteur dans `src/server/chains/` (lecture seule, services publics écrits dans le code, sans clé), une ligne dans `READERS` (`src/server/crypto.ts`) ; une chaîne compatible Ethereum : une ligne dans `EVM_CHAINS` et ses nœuds dans `RPC` (`src/server/chains/evm.ts`). Les jetons lus se refabriquent par `node scripts/jetons-crypto.mjs` (jamais retouchés à la main) |
| Un exchange crypto relié par une clé en lecture seule | une ligne dans `EXCHANGES` (`src/lib/crypto-exchanges.ts` : nom, champs de la clé, marche à suivre, ce qui est lu), son client dans `src/server/exchanges/` — liste blanche de chemins de lecture, signature vérifiée par un test contre l'exemple de sa documentation (à défaut, contre une empreinte calculée à part), refus d'une clé qui peut faire plus que lire quand l'exchange dit ses droits, `ExchangeError` (`refused` : la clé est en cause) — et une ligne dans `READERS` (`src/server/exchanges/index.ts`). La clé ne figure jamais dans une erreur, un journal ou une réponse |
| Une appli crypto suivie par ses exports | une ligne dans `FILE_APPS` (`src/lib/crypto-files.ts` : nom, format du fichier, marche à suivre, ce qui est lu), son lecteur pur à côté — un mouvement signé par ligne, une clé qui distingue chaque ligne, les genres de ligne inconnus rendus dans `unknown` plutôt que devinés —, essayé sur des lignes fictives, et une ligne dans `FILE_READERS` (`src/server/crypto.ts`) ; un classeur Excel se lit par `readXlsxRows` (`src/server/xlsx.ts`), sans paquet. Sa marque : une ligne dans `src/lib/brands.ts` |
| Un genre de mouvement du journal crypto | `EVENT_KINDS` et `EVENT_KIND_INFO` (`src/lib/crypto-events.ts` : libellé et explication, traduits) ; la correspondance avec les lignes d'un export dans `moveEventKind` (`src/lib/crypto-files.ts`) |
| Une plateforme crypto reconnue dans un libellé bancaire | une ligne dans `CRYPTO_PLATFORMS` (`src/lib/crypto-moves.ts`) : son nom, et les mots qui la désignent sur un relevé — sa marque, la société qui encaisse pour elle ; elle se propose alors au journal, jamais sans le membre |
| Le registre d'un exchange (date, cours et frais exacts d'un achat ou d'une vente) | son lecteur dans `src/server/exchanges/` — un seul chemin de lecture de plus sur la liste blanche, écritures rendues en `LedgerEntry` (`src/lib/crypto-ledger.ts`), `null` quand la clé n'en a pas le droit, essayé contre l'exemple de sa documentation — et une ligne dans `HISTORY` (`src/server/exchanges/index.ts`) ; le droit à cocher se dit dans son guide (`EXCHANGES`) |
| Une devise (cotée par la BCE) ou un pays | `CURRENCIES` (`src/lib/currencies.ts`), `COUNTRIES` (`src/lib/countries.ts`) |
| Un article du manuel | `src/lib/manual/<thème>.ts` : identifiant, titre, résumé, blocs, écrans à ouvrir, mots de recherche ; l'assistant et la recherche le trouvent seuls |
| Une étape de la présentation de bienvenue | `WELCOME_STEPS` et ses règles (`src/lib/onboarding.ts`), son contenu et son illustration dans `body` et `art` (`pages/Onboarding.tsx`, `components/WelcomeArt.tsx`), sa place sur téléphone dans `ART_PHONE`, son nom dans `stepName` et ce que l'assistant en apprend quand une question lui est posée depuis elle dans `WELCOME_STEP_NOTES` (`src/lib/step-context.ts` : l'écran n'envoie que la référence de l'étape, le serveur écrit le contexte) ; la présentation ne dépend jamais de l'IA — ce qui s'appuie sur elle ne se montre qu'une fois branchée (`useAiReady`) ; un temps du guide « Relier ta banque » : `BANK_GUIDE_STEPS` et `components/BankGuide.tsx` (le guide ne se fie qu'à ce que le serveur sait lire, et à ce que le membre dit avoir fait chez Enable Banking) |
| Une étape de la visite guidée | son identifiant et sa place dans `tourSteps` (`src/lib/tour.ts`), son repère `data-tour` dans la coquille (`components/Layout.tsx`, `MobileShell.tsx` : un test vérifie qu'il existe), son titre et son texte dans `words` (`components/Tour.tsx`) ; la visite ne fait que montrer : elle n'écrit rien et rend l'écran d'où l'on est parti |
| Une option de la mise à jour | `scripts/maj.mjs` (Node seul, sans dépendance) et `docs/guide/mise-a-jour.md` |
| Une commande de l'installation | `scripts/<nom>.mjs` (Node seul, `--help`, `--json`) ; pour qu'elle existe avec Docker et dans l'archive : la ligne `COPY` du `Dockerfile` et `SCRIPTS` de `scripts/paquet.mjs` |
| Une pièce de l'appli de bureau (Node, MySQL) ou sa version | `bureau/pieces.json`, pour chaque système (`darwin-arm64`, `win32-x64`) et à la même version sur tous (un test compare) : adresse chez l'éditeur, empreinte SHA-256 du fichier, fichiers gardés, programme que la fabrication lance pour le contrôler ; puis `node bureau/fabriquer.mjs` et les six essais de `bureau/essais/`. Sous Windows, ce que MySQL attend de Microsoft reste égal à `VC_RUNTIME` (`src/lib/desktop.ts`) : la fabrication s'arrête sinon |
| Une chose que l'écran demande à la fenêtre de l'appli de bureau | son nom dans `shellAction` (`src/client/desktop.ts`, gardé par `useShell()` — et par `shellAtLeast` : l'appli se met à jour à son rythme, une demande nouvelle ne se propose qu'à une fenêtre qui la connaît), son traitement sous « pecule-action » dans `naviguer_principale` (`bureau/src-tauri/src/main.rs` : seulement venue d'une page de Pécule, valeurs contrôlées), son essai dans `bureau/essais/fenetre.mjs` ; la page n'apprend rien de la fenêtre, sinon ce que celle-ci écrit sur elle (`data-pecule-zoom`, `data-pecule-notifications`) et le geste qu'un élément de son menu lui demande (l'évènement `pecule-menu`, qui ne porte qu'un nom de geste ou un chemin de Pécule). `shellAction` est une navigation que la coque refuse : elle ne vaut que pour le geste de la personne (un bouton, un choix). **Ce qui se dit sans elle** — au montage d'un écran, à l'arrivée d'une donnée, au retour d'une demande que la coque a fait jouer à la page — **ne part jamais par une navigation** : même refusée, elle chasse celle que la fenêtre a en cours, sur Mac comme sous Windows, et un chargement de page demandé au même instant ne mène nulle part (relevé le 05/12/2026 dans la fenêtre du Mac : la liste des écrans du foyer, dite ainsi au montage de la coquille, a fait échouer la publication de la 1.105.0). La page demande une fenêtre à cette adresse (`shellNote`, `window.open` ; à une fenêtre d'avant `SHELL_NOTE_SINCE`, la navigation d'avant), que la coque lit et refuse sans rien toucher : son nom s'ajoute à ce qu'elle lit ainsi (`dit_sans_geste`, `main.rs`), la coque le note (« dit »), et son essai demande une page dans le même tour (`saidWhileLeaving`, `fenetre.mjs`) |
| Une chose que l'appli de bureau fait hors de sa fenêtre (la pastille de son icône, son ouverture avec la session) | ce que la coque sait faire, elle l'écrit sur la page de Pécule (`data-pecule-pastille`, `data-pecule-ouverture`, par `dire_a_la_page`) : l'écran ne le propose que là — jamais d'après le système (`shellOnWindows()` ne choisit que les mots) —, dans Réglages → Cet appareil (`ShellComfortSetting`, `pages/Settings.tsx`). Ce que la page dit sans geste part par `shellNote` : la pastille ne porte qu'un nombre, celui des lignes de « À traiter » (`useShellBadge`, `src/client/shellBadge.ts` ; règles pures `badgeCount`, `badgeStale` ; côté coque `apparence::pastille`), et c'est la coque qui donne le rythme auquel la page relit sa liste (`chaque_minute`) — un minuteur de la page est ralenti par le système dès que la fenêtre n'est plus à l'écran ; une page qui arrive la relit toujours, même gardée à l'instant sur l'appareil (« ouverture instantanée » : sans cela, la fenêtre rechargée redit le nombre d'avant). Ce que le système tient lui-même ne se garde pas dans `fenetre.json` : pour l'ouverture avec la session (`bureau/src-tauri/src/ouverture.rs`), la coque écrit ce que le système répond, à chaque page et à chaque retour devant la fenêtre, et l'interrupteur montre cette réponse, jamais le geste qu'on vient de faire. En recette, le registre du système est joué : un essai n'y inscrit l'appli pour de bon que sur une machine jetable, à qui on le dit (`fenetre.mjs --ouverture-reelle`) — jamais sur l'ordinateur de quelqu'un |
| Un élément du menu de l'appli de bureau | son texte dans `SHELL_TEXTS` (`src/lib/desktop-texts.ts`), l'élément dans `menu`, dans le menu où macOS range ce genre de geste, et son geste dans `action_menu` (`bureau/src-tauri/src/main.rs`), son essai dans `bureau/essais/fenetre.mjs` (la recette lit la barre telle que macOS la tient, `{ barre: true }`, et frappe le raccourci d'un élément par la touche qui l'écrit sur le clavier de la machine, `{ frappe: [menu, élément] }`). Un geste qui est à l'écran — ouvrir un écran, la recherche, l'assistant — ne donne aucune API à la page : son nom dans `SHELL_MENU_COMMANDS` (`src/lib/desktop.ts`) et dans `A_LA_PAGE` (`bureau/src-tauri/src/menus.rs` : ce qui se grise hors d'une page de Pécule, ce que la coque fait jouer à la page), et le composant qui sait le faire le retient par `useShellMenu` (`src/client/shellMenu.ts`), sans recharger la page ; personne ne le retient, un écran s'ouvre par son adresse et un geste reste sans effet. Un raccourci que la page écoute déjà n'est qu'annoncé par le menu : elle reçoit la touche d'abord, et la retient (`preventDefault`) — sans quoi le geste jouerait deux fois ; son essai le frappe et lit au journal de la coque que le menu ne l'a pas rejoué. Un écran du menu « Aller » : sa ligne dans `SHELL_SCREENS`, à sa place dans l'ordre de `NAV`, puis `pnpm exec tsx scripts/bureau-textes.ts` (`ecrans.json`) ; un écran facultatif n'y porte pas de raccourci, il se retrouverait grisé. Un geste ajouté au menu après la 1.106.1, ou qui dépend du foyer, s'ajoute aussi à `SHELL_MENU_NAMED` et à `QUE_LA_PAGE_NOMME` : la page le nomme quand elle sait le faire (`shellMenuGestures`, d'après ce qu'elle lit du foyer), la coque le grise sinon — son essai le contrôle grisé, puis offert sans recharger la page. Son jumeau dans le menu du Dock : une ligne dans `menus::du_dock` ; la recette lit ce menu là où macOS le demande et y choisit un élément par son rang (`{ "menu-dock": true }`, `{ "menu-dock": 3 }`) |
| Ce que l'appli de bureau imprime (« Imprimer… », ⌘P) | l'écran où l'on est, et lui seul, rangé pour la feuille. La coque prévient la page un instant avant d'imprimer (`pecule-impression`, `bureau/src-tauri/src/impression.rs` : la place que la feuille laisse, en points) ; la page prend l'allure du papier (`data-paper`, `--paper`, `src/client/print.ts` ; règles pures `src/lib/print.ts`) — thème clair, style d'origine, ni menu ni barre ni assistant —, ce qui se mesure à l'écran se mesure de nouveau, et c'est cet écran-là que l'impression lit ; puis elle rend son allure (`afterprint`, que la coque joue elle-même si l'impression n'a pas pu partir). **Une règle d'impression s'écrit sous `:root[data-paper]`** (`src/styles/impression.css`), jamais sous `@media print` seul (un test le refuse) : rien ne se mesure de nouveau pendant une impression, l'écran et la feuille sont donc rangés par les mêmes règles. La page prend exactement la largeur que WebKit donne à une impression (`paperSheet` : un quart de plus que ce que la feuille laisse, 638 points pour une A4 debout) — plus large, elle est bien réduite à la feuille mais ses coupures tombent au milieu des lignes (relevé le 06/12/2026). WebKit ne coupe ni une grille ni une rangée souple d'une feuille à l'autre : un bloc haut qui empile ses éléments un à un devient une suite de blocs (`data-paper-flow`, règle `stacksOneByOne`), ce qui tient sur une feuille y reste d'une pièce (`data-paper-whole`, règle `tallBlock`), et un écran dont la grille pose côte à côte ce qui doit s'empiler sur le papier a sa règle dans `impression.css` (le tableau de bord, `.dash-grid`). Une couleur en transition s'imprime telle que l'impression la trouve : l'allure du papier coupe transitions et animations. L'impression d'un navigateur, qui ne prévient pas la page, n'est pas touchée. La feuille dite à la page est celle que le système propose avant le dialogue : le sens qu'on y choisit ensuite, la page ne l'apprend pas — l'écran s'imprime à la même largeur, centré, sans s'élargir (relevé le 06/12/2026 ; l'essai le rejoue, `"couchee": true`). Essai : la recette écrit le PDF sans dialogue (`{ "imprimer": fichier }`, `printed`, `bureau/essais/fenetre.mjs`) ; en recette, « Imprimer… » du menu ne fait que noter le geste — le dialogue du système ne s'ouvre jamais pour un essai |
| Un document déposé d'où qu'on soit (glissé sur la fenêtre, remis à l'appli de bureau, « Déposer un document… ») | il va au Coffre, et c'est le Coffre qui le prend. **Une seule écoute de la fenêtre** (`components/DropAnywhere.tsx`, dans la coquille), en phase de remontée : elle ne prend que ce qu'aucune zone de l'écran n'a retenu (`dropGoesTo`, `src/lib/deposit.ts`) — l'assistant garde ses pièces jointes, le guide de la banque sa clé ; une zone qui prend des fichiers retient `dragover` et `drop` (`preventDefault`), sans quoi son fichier partirait aussi au Coffre. Les fichiers sont remis (`handOver`, `src/client/deposit.ts`) à la liste du Coffre (`useHandedOver`, dans `useDeposit`), que la coquille ouvre si l'on n'y est pas (`atVaultList` : un lot qu'on relit en a pris la place), sous des chemins tous différents (`uniquePaths`) ; un écran qui a sa zone de dépôt le dit (`useDropZone`) : elle s'allume à la place du voile. Un dépôt ne se lit que pendant son évènement : tout ce qu'il porte se relève avant la première attente, et une entrée qui ne se lit pas — un fichier sans chemin, glissé depuis une autre appli — ne fait pas perdre le reste (`droppedFiles`). **Dans l'appli de bureau, la coque ne retient pas le glisser** (`disable_drag_drop_handler`, `main.rs`) : la bibliothèque, laissée faire, le garde pour l'appli et la page n'en voit rien — ni la zone du Coffre, ni l'assistant (mesuré le 06/12/2026 dans la fenêtre du Mac). **Un fichier que le système fait ouvrir à l'appli — glissé sur son icône du Dock — n'est que déposé** (`bureau/src-tauri/src/depot.rs`) : rien du fichier ne passe par la coque, et la page ne reçoit aucune API. La coque demande à la page le geste de « Déposer un document… » (`depot`, que la page nomme), la page ouvre son propre choix de fichiers, et la coque répond à la question que WebKit pose alors à l'appli par les fichiers remis — une fois, et seulement si c'est le geste qu'elle vient de demander (`reponse`) ; sinon le panneau du système, comme toujours. Elle n'attend qu'une page qui écoute (`la_page_ecoute`, `la_page_part` : ce qu'elle a retenu d'une page d'avant ne le dit pas), trois minutes au plus. Un dossier remis ainsi arrive par ses fichiers, sans ses sous-dossiers (un choix de fichiers n'en porte pas) ; glissé sur la fenêtre, il les garde. L'`Info.plist` déclare ce qui se dépose sur l'icône (`CFBundleDocumentTypes` : les types de `IMPORT_EXTENSIONS` et un dossier, sous `LSHandlerRank` « None » — Pécule ne devient l'appli d'aucun fichier ; un test compare, la fabrication le relit dans l'appli fabriquée). Essais : `{ "deposer": [...] }` et `{ "glisser": [...] }` de la recette (`deposits`, `bureau/essais/fenetre.mjs`) — le second joue un glisser du système sans la souris (`glisser.rs`, pour la recette seulement : un faux glisser qui porte de vrais fichiers, sur un presse-papiers à lui) ; en recette, le choix de fichiers du système ne s'ouvre jamais, la question de la page est notée (`choix-de-fichiers`) — sauf sur une machine jetable, à qui on le dit (`fenetre.mjs --panneau-reel`) : une question y va pour de bon jusqu'au panneau, que la coque referme comme par « Annuler ». C'est le chemin de tout choix de fichiers de l'appli, puisque la coque est passée devant : elle note à la pose qu'elle a gardé derrière elle la réponse de la bibliothèque (`panneau`), et l'essai le lit sur toute machine. **Aucun verrou n'est tenu pendant qu'on interroge une fenêtre** : hors du fil principal, ce qu'une fenêtre dit d'elle — son adresse (`url()`, donc `fenetre_sur_pecule`), sa taille — est demandé au fil principal, qui ne répond pas s'il attend lui-même ce verrou. La 1.110.0 se figeait ainsi, lancée par un fichier lâché sur son icône : le dépôt était remis à la première page au moment où le menu se réglait sur le foyer — `la_page_sait` interrogeait la fenêtre sous `coque.sans`, que `regler_le_menu` attendait sur le fil principal (pile relevée le 06/12/2026 dans la fenêtre du Mac). La question se pose d'abord, le verrou se prend ensuite (`la_page_sait`, `proposer`) ; l'essai « lancée par un dépôt » (`fenetre.mjs`) remet un fichier à l'appli avant sa première page, comme macOS le fait d'une appli fermée. Plus largement, **un verrou de la coque ne couvre que la lecture ou l'écriture de ce qu'il garde** — jamais un appel qui en prend un autre : deux fils qui les prennent dans l'ordre inverse s'attendent sans fin. Et un verrou pris dans la condition d'un « if let » ou d'un « match » est tenu jusqu'au bout du bloc (édition 2021 de Rust) : la valeur se sort d'abord dans une variable (`let dossier = coque.dossier.lock().unwrap().clone();`), comme pour « inscrit », où le verrou du dossier était tenu pendant que `file_neuve` attendait celui des notifications montrées, qu'une relève tient en attendant celui du dossier (`recues`, `consigner`) |
| Une commande que l'appli affiche à celui qui l'héberge | `src/lib/install.ts` (une par façon d'installer), jamais écrite en dur dans un écran |
| Un objet du patrimoine saisi à la main | sa feuille dans `components/WealthAdd.tsx` (ajouter, corriger, « Retirer » après `ask()`) et son choix dans `AddChoice` ; ses écritures dans `src/server/` (`properties.ts`, `loans.ts` : toujours par `(owner_user_id IS NULL OR owner_user_id = ?)`, « commun » ou le membre qui saisit, puis `snapshotWealth`) ; ses règles pures dans `src/lib/` ; son outil d'ajout pour l'assistant (`src/server/tools/patrimoine.ts`) ; son article du manuel |
| Un type de placement (livret, plan, contrat…) | `ASSET_KIND_IDS` et `ASSET_KIND_INFO` (`src/lib/assets.ts`) : son libellé, sa poche, `france` s'il n'existe qu'en France (il n'est alors proposé qu'à un foyer qui y vit), `named` si son nom se propose tel quel, `invested` si le montant versé vaut d'être demandé ; la feuille, la ligne, la fiche, la route et l'outil `add_asset` le lisent là — rien d'autre à écrire, sinon son nom dans l'article du manuel |
| Un genre de bien immobilier | `PROPERTY_KIND_IDS` et `PROPERTY_KIND_INFO` (`src/lib/properties.ts`) : son libellé, son groupe (« bien » que l'on désigne, détenu en direct ou par une SCI, ou « parts » d'un fonds — la feuille demande alors société de gestion, nombre de parts et revenus distribués, sans commune ni surface) et s'il rapporte (`income`) ; ce qu'un écran dit d'un bien se demande à `isShares`, `canEarn` et `earns`, jamais à un genre écrit sur place. Un genre déjà en service ne change ni d'identifiant ni de sens : des fiches le portent |
| Un écran où « Déposer un document » est la voie la plus rapide | dans un choix : `DocumentChoice` (`components/WealthAdd.tsx`), en tête, avant ce qui se saisit à la main — la carte reste sans IA, pour dire qu'il en faut une et où la brancher ; sur un écran vide : `docs` d'`EmptyState`. Son allure est `.doc-feature` (`src/styles/index.css` : la couleur de l'appli, jamais le vert ni le rouge ; le reflet ne joue qu'à l'arrivée et se tait sous `prefers-reduced-motion`) |
| Ce qu'un écran de situation lit dans un document, saisi à la main (impôts, retraite, bulletins, projections) | sa feuille dans `components/SituationAdd.tsx`, ouverte par `AddButton` en haut de l'écran, par `EmptyAction` sur l'écran vide et par le crayon d'une ligne (`edit` de `Table`, `RowEdit` dans un `DataTable` — où toucher la ligne ouvre aussi la feuille sur téléphone) ; son écriture dans `src/server/situation-edit.ts`, dans la table que remplit le document, sans rien saisir de ce qui se calcule ; sa route dans `src/server/routes/situation.ts` (ce qu'une suppression retire se nomme dans l'adresse, pas dans un corps) ; son outil pour l'assistant (`src/server/tools/situation.ts`) ; son article du manuel |
| Un réglage que l'assistant peut changer | `src/server/tools/reglages.ts` ; s'il est gardé par l'appareil : `DeviceSettings` (`src/lib/device-settings.ts`) et `applyDeviceSettings` (`src/client/deviceSettings.ts`) |

La logique qui peut être pure va dans `src/lib/` avec son test à côté (`*.test.ts`).
