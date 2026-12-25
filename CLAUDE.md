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
  personne sans moyen d'entrer. **Ce qu'un navigateur sait présenter lui est demandé** (`usePasskeyReach` ; règle pure
  `passkeyReach`, `src/lib/passkey-check.ts`, d'après `getClientCapabilities()`), jamais à son nom : là où il ne lit
  qu'une clé de sécurité — Firefox sous Linux n'a ni l'appareil ni le QR code d'un téléphone (relevé le 11/12/2026
  dans la 153.9 ESR et la 162.0 : le membre dont la clé d'accès est dans son téléphone y recevait la demande
  « appuyez sur votre clé de sécurité », sans rien pour comprendre) —, l'écran le dit avant le geste et dit ce qui
  marche à la place (`KeyOnlyNote` : le mot de passe, à choisir depuis l'appareil qui garde la clé), sur l'écran de
  connexion, sur celui où la clé se crée et dans « Mon accès ». Le bouton de la clé d'accès reste : une clé de
  sécurité, ou un gestionnaire de mots de passe greffé au navigateur, s'en sert. Une capacité que le navigateur ne
  dit pas est inconnue, pas refusée ; un navigateur qui répond « oui » à tout pour ne pas se laisser reconnaître —
  ce que la branche de développement de Firefox fait de sa résistance au pistage, d'après ses sources ; la 162.0,
  réglée ainsi, répond encore « non » (mesuré) — ne reçoit rien, et l'écran n'y peut rien. La fenêtre de l'appli
  de bureau n'affirme rien du navigateur qu'elle ouvre : c'est sa page qui le dit. Une route d'identification
  appelée sans session contrôle d'où vient la demande (`fromApp`, `src/server/auth.ts`).
  **L'adresse de l'installation est celle que le navigateur ouvre** (`APP_URL`), même si un proxy sert Pécule en https
  et le joint en http : le serveur ne la déduit d'aucun en-tête de proxy. Restée en http sur le même nom, la page en
  https ne pouvait rien — la clé d'accès créée était refusée par « Erreur interne », et l'encart renvoyait à l'adresse
  en http, que le proxy ramenait à la même page, lien d'inscription perdu (relevé le 18/12/2026 sur une vraie
  installation). Cet écart a une règle (`addressGap`, `src/lib/address.ts` : « reglage » — même nom, page en https,
  adresse réglée en http sans port — ou « ailleurs ») et se dit partout où il se voit, jamais par un message générique
  : au démarrage, dans le journal (`addressWarning`, son jumeau dans `scripts/lib/adresse.mjs`, que `lien.mjs` reprend
  — un avertissement, le serveur démarre) ; à l'écran, avant tout geste (`AddressNotice` : la ligne à poser, sans lien
  vers l'adresse en http ; « ailleurs » garde son lien, vers la même page — `sameAt` —, pour qu'un lien d'inscription
  y garde son jeton) ; et dans chaque refus du serveur (`settingRefusal`, `src/server/auth.ts`, pour les routes
  d'identification comme pour les écritures d'une session — une route de plus qui contrôle d'où vient la demande
  répond par `wrongAddress`, jamais par un texte écrit sur place). L'écart se lit dans ce que le navigateur écrit —
  l'en-tête `Origin`, l'origine signée d'une réponse de clé d'accès (`responseOrigin`, `src/lib/passkey-check.ts`) —,
  pas dans un en-tête qu'un proxy ajouterait. Une réponse que la bibliothèque des clés d'accès refuse est un refus
  (400, 401), noté au journal avec sa raison, jamais une erreur interne. **Un écran d'entrée ne propose aucun geste
  avant que le serveur ait dit son adresse** (`pageBlock` rend « attente » ; `useEntryAccess`, qui garde la dernière
  réponse quand l'entrée vide ce que l'appareil gardait ; `Waiting`, `pages/Auth.tsx`), et l'écran de connexion laisse
  un recours à qui n'a pas de clé d'accès sur l'appareil (« Pas de clé d'accès sur cet appareil ? », déplié de
  lui-même après un geste resté sans suite).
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
- **Un refus ou une panne que l'écran peut montrer est un texte à dire, jamais une phrase écrite sur place**
  (`src/lib/said.ts`) : `throw new SaidError(tk("{service} illisible ({raison})"), { service, raison })` — le `message`
  de l'erreur est en français, pour le journal et le suivi technique, et `saidOf(e)` la rend, là où on la montre, dans
  la langue de celui qui lit. `t()` traduit trop tôt : levée par une tâche de fond, l'erreur part en français à l'écran ;
  levée pendant une requête, elle part traduite au suivi technique, où une même panne ouvrirait une alerte par langue.
  Une variable peut être elle-même un texte à dire (`reason(e)` : la raison d'une autre erreur). Ce qu'un service ou le
  système répond est cité tel quel, jamais traduit. Une phrase traduite dont la raison restait en français passait tous
  les essais : les refus de dix exchanges, d'une blockchain, de l'IA, d'une sauvegarde étaient dans ce cas (relevé le
  25/12/2026, en corrigeant ceux de Coinbase). Un test lit les sources (`src/server/shown-texts.test.ts`) et refuse les
  formes sous lesquelles un texte en dur arrive à l'écran ; un exchange de plus ajoute ses refus à
  `src/server/refusals.test.ts`.
- **Ce qu'une tâche de fond garde en base pour un membre s'écrit dans la langue de ce membre**, pas dans celle de qui
  l'a lancée (la note d'un portefeuille crypto : `readSource`, `src/server/crypto.ts`) ; ce que plusieurs peuvent lire se
  garde comme un texte à dire, et se rend à la lecture (l'échec d'une sauvegarde : `dit`, `src/server/auto-backup.ts`).
  Une donnée écrite faute de mieux — « (sans libellé) », `NO_LABEL` — se traduit à l'affichage (`shownLabel`).
- **Le navigateur ne parle pas à la place de Pécule** : « Failed to fetch », « Load failed » changent d'un navigateur et
  d'une langue à l'autre. Une demande au serveur passe par `api()` ; un `fetch` écrit à part finit par
  `.catch(unreachable)` (`src/client/api.ts`), et un son reçu se lit par `decodeSpeech` (`src/client/voice.ts`).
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
- Ni dans ce qu'un moteur dit de lui-même : `information_schema` ne s'écrit pas de la même façon sur l'un et sur
  l'autre. Une colonne dont la valeur par défaut est calculée — une date de création — porte « DEFAULT_GENERATED »
  dans `EXTRA` sur MySQL 8, rien sur MariaDB : la sauvegarde l'a prise pour une colonne calculée et ne l'écrivait
  pas, et une restauration lui donnait l'heure qu'il était (relevé le 10/12/2026 : cinquante-neuf colonnes de dates,
  sur MySQL 8 seulement). Une règle qui lit ces tables est pure, et son essai porte ce que chaque moteur écrit
  (`computedColumn`, `src/server/backup-format.ts`). Ce qu'elle décide se rejoue sur les deux moteurs : les contrôles
  automatiques y téléchargent, relisent et restaurent une sauvegarde, et y cherchent la date des migrations.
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
  `SHA256SUMS`, fabriqués par `scripts/paquet.mjs`), crée la version sur GitHub et avance la branche `stable`.
  **Une version n'est publiée qu'une fois attestée** : la tâche « publication » atteste les pièces dès qu'elles sont
  réunies, envoie l'image par sa seule empreinte, l'atteste, et ne pose qu'ensuite ce qui se voit — les étiquettes
  de l'image (chacune relue au registre : elle doit rendre l'empreinte attestée), la version sur GitHub, la branche
  `stable`. Aucune étape qui publie ne précède une attestation (un test garde l'ordre). Le journal de Sigstore tombe
  parfois en panne : le 11/12/2026, la 1.113.3 est sortie sans une seule attestation, les siennes venant alors après
  la version, et son archive n'en recevra plus. Une panne retient désormais la version, et le flux se redemande tel
  quel (`gh run rerun <flux> --failed`). **Une publication rejouée ne refait pas l'image déjà publiée** : si le
  numéro de la version désigne déjà une image au registre — un passage d'avant s'est arrêté après la pose des
  étiquettes —, elle est reprise telle quelle, ni reconstruite ni attestée une seconde fois, une fois vérifié que
  ce dépôt l'a attestée pour ce commit et cette étiquette (`gh attestation verify`, `--source-ref`,
  `--source-digest` ; sinon la tâche s'arrête). Et l'étape des étiquettes relit ce numéro avant de rien poser :
  s'il désigne une autre image, elle s'arrête — une étiquette publiée ne se déplace pas, au registre non plus (le
  test garde les deux ; les étiquettes flottantes, elles, avancent). **L'archive se refabrique à l'identique**
  (`scripts/paquet.mjs` : ses fichiers portent la date du commit, dans l'ordre de leurs noms, compressés sans
  heure), pour qu'une publication rejouée atteste le fichier déjà publié et non un autre : les contrôles
  automatiques la fabriquent deux fois et comparent ses empreintes — ce qu'on ajoute à l'archive ne porte ni la date
  du jour ni une valeur tirée au sort.
  **Les trois applis de bureau retiennent une version** : sans l'appli pour Mac, sans celle pour Windows ou sans
  celle pour Linux, rien n'est publié — les guides renvoient au fichier de la dernière version, et l'appli y lit
  ses mises à jour : une version sortie sans l'une laisserait ces adresses sans rien au bout. Le flux appelle ceux
  de Windows et de Linux (`bureau-windows.yml`, `bureau-linux.yml`, `publication: true`) : leurs étapes y restent
  souples, pour que le bilan les dise toutes, et c'est la dernière étape de chaque tâche — rien de ce qui peut
  échouer ne la suit ; sous Windows, elle compte l'installateur remis — qui fait échouer la tâche si l'une n'est
  pas passée. Le flux de Windows a deux tâches, jouées en même temps sur deux machines, chacune avec son bilan
  (`WINDOWS_JOBS`, `src/lib/release-queue.ts`) : « socle » — les essais de Pécule sous Windows, le superviseur, le
  premier usage, le serveur MCP, les règles de la coque — et « appli », qui fabrique la coque et son installateur
  puis les essaie sur la même machine, la recette de la fenêtre avant que l'essai des mises à jour recompile la
  coque. C'est elle qui remet l'installateur (`appli-windows`), celui qu'elle a fabriqué et essayé : rien ne passe
  d'une machine à l'autre, aucune tâche n'attend l'autre, et toute étape souple est comptée au bilan de sa tâche (un
  test tient les trois). Une étape de plus se range d'après ce qu'elle demande : la coque livrée ou son
  installateur, dans « appli » ; sinon dans « socle » — et son nom s'ajoute au bilan de sa tâche. Le flux de Linux
  a trois tâches, chacune avec son bilan : le socle, la fabrication du fichier, puis
  l'essai de ce fichier sur chaque système — c'est ce fichier-là, essayé, que la version joint (`appli-linux`),
  et l'essai ne part que s'il est fabriqué : pour une version, la tâche qui fabrique échoue sinon. **Quand GitHub n'a
  pas de machine Mac à donner, la demande est refaite d'elle-même**, deux fois au plus : aucune ne s'est libérée en un
  quart d'heure, et GitHub rend la main sans avoir joué une étape de la tâche. Sur une branche de contrôle, c'est le
  flux du Mac qui la refait (`bureau.yml`) : trois tâches y jouent les mêmes étapes, écrites une fois — « mac », « mac
  (reprise 1) », « mac (reprise 2) » (`MAC_REQUESTS`, `src/lib/release-queue.ts`) —, et une reprise ne part que
  derrière une demande qui n'a rien joué : une tâche qui a eu sa machine le dit à sa première étape (`partie`),
  qu'elle passe ensuite, échoue ou dépasse son délai — un essai en échec ne se rejoue jamais de lui-même, il se lit.
  Trois quarts d'heure d'attente au pire, au lieu d'une publication à redemander en entier. **Pour une version, chaque
  demande de Mac est un appel à part du flux du Mac** (`bureau`, `bureau-2`, `bureau-3`, `publication.yml` ; `seule` :
  une demande par appel, les reprises du flux appelé sautées), et c'est le flux « Publication » qui écrit les
  reprises, sous la même règle (`partie`, que l'appel rend) : **d'un flux appelé dont une demande a été refusée,
  GitHub ne rend aucune sortie à l'appelant** — le résultat de l'appel est « abandoned », une valeur que sa
  documentation ne nomme pas, et ses sorties sont vides —, même quand une reprise jouée dans le même appel a remis
  l'appli. Jusqu'à la 1.143.0 les trois demandes tenaient dans un appel, dont la signature lisait la sortie : la
  1.142.0 est restée sans signature à trois tentatives où une reprise avait fabriqué et essayé l'appli, Windows et
  Linux passés (relevé le 24/12/2026 ; aucune des trente-cinq versions publiées depuis la 1.115.3 n'était passée par
  une reprise). La maquette du 11/12/2026 ne l'avait pas vu : elle annulait sa première demande, et une tâche annulée
  — par quelqu'un, par son délai — rend ses sorties ; seul un vrai refus les retire. **Ce que GitHub fait d'un refus
  se relève devant un vrai refus, pas devant ce qui lui ressemble** : la maquette du 24/12/2026 demande de vraies
  machines Mac, et attend que l'une soit refusée. Ce qu'un appel doit dire à l'appelant ne partage donc jamais son
  appel avec une demande qui peut être refusée. **La publication a trois conditions écrites qui publient, et aucune
  autre** : une demande refusée n'est pas une tâche passée, et GitHub saute ce qui la suit sans condition écrite, même
  quand la reprise a remis l'appli (relevé le 11/12/2026 sur une maquette du flux). La signature, la version et la
  fiche du registre portent donc chacune la leur, épinglée mot pour mot par un test, comme celles des deux reprises :
  chacune exige ce qui la précède — pour le Mac, ce que rend l'un des trois appels (`appli` : vrai seulement si sa
  demande est allée jusqu'à sa dernière étape, l'appli remise), jamais le résultat d'une demande, qui n'est ni «
  success » ni « failure » après un refus ; pour Windows, Linux, la signature et la version, un résultat « success »
  —, aucune ne passe outre un échec (`always()`, ou un « n'a pas échoué » qu'une tâche sautée satisfait), et aucune
  étape n'est écrite « si l'appli pour Windows est là », ni « si l'appli pour Linux est là ». Une condition retirée ou
  mal écrite retient la version, elle ne la laisse pas partir. Un flux dont une demande de Mac a été refusée finit en
  échec dans GitHub (« failure » ; « cancelled » quand la tâche a été annulée à la main), version publiée ou non : ce
  qui est sorti se lit à ses tâches (`publicationOutcome`), et `etiquette.mjs` le dit. **Une étiquette garde le flux
  de son commit** : celles d'avant la 1.143.1 ne sortent que si leur première demande de Mac est servie, et se
  redemandent jusque-là (`gh run rerun <flux> --failed`). Un essai de l'appli pour Windows ou pour Linux qui ne passe
  pas est un échec de la publication, comme sur Mac : `etiquette.mjs` dit quelles étapes l'ont retenue
  (`heldSteps`), on lit le journal ; un essai qui a flanché sans que le code soit en cause se rejoue sur la même
  étiquette (`gh run rerun <flux> --failed` — qui rejoue aussi une demande de Mac refusée : l'appli pour Mac est
  alors refabriquée), sinon le correctif est une nouvelle version ; une publication restée sans machine — trois
  refus pour le Mac, une tâche de Windows ou de Linux annulée avant sa première étape — se redemande d'elle-même
  (`publicationOutcome`). Le journal d'un flux se lit tâche par tâche (`gh run view --job <tâche> --log`) :
  demandé d'un bloc, il ne vient pas dès qu'une tâche n'en a pas — une demande refusée. Une
  version d'avant l'appli pour Windows ou d'avant celle pour Linux, ou celle d'une copie du projet, ne porte pas
  forcément les trois : le tableau des notes ne propose l'appli pour Windows, ou celle pour Linux, que si la
  version la porte (`installBlock`, `WINDOWS_FILES`, `LINUX_FILES`, `src/lib/release-notes.ts`), et le serveur, qui retient ce qu'une version porte
  (`apps`), ne l'annonce ni à la fenêtre d'un système dont elle n'a pas l'appli, ni dans l'appli de bureau de ce
  système (`appCarried`, `src/lib/update-notice.ts`). Sa
  dernière tâche inscrit la version à la fiche de Pécule au registre officiel des serveurs MCP
  (`scripts/registre-mcp.mjs` ; ce que dit la fiche et ses règles : `src/lib/mcp-registry.ts`) : les annuaires y
  lisent le nom et la version de Pécule. Elle ne fait jamais échouer une version publiée, et la clé qui prouve le
  nom « org.pecule/… » n'existe que dans l'environnement « publication » — ni dans le dépôt, ni dans une autre tâche.
  **Le script n'est qu'un lanceur** : le déroulé est une fonction à qui l'on remet ce par quoi elle parle au réseau
  (`registryRun`, `src/lib/mcp-registry-run.ts`), essayée contre un faux registre et un faux site, avec une clé
  tirée au sort à chaque passage — une étape de plus s'y écrit et s'y essaie, jamais dans le script. Il ne compare
  la clé du flux à celle du site que pour s'arrêter tôt sur une vraie erreur : une autre clé, ou plus de clé
  (`proofCheck`). **Un site qui ne répond pas à la machine du flux ne retient pas l'inscription** — c'est le
  registre qui lit la clé, de ses propres serveurs — et l'échec dit sa cause (`failureCause` : Node la range sous
  « fetch failed ») : le 12 et le 13/12/2026, la tâche s'est arrêtée à deux versions sur ces deux seuls mots — trois
  passages de suite pour la 1.118.0 —, devant un site qui répondait à tout le reste ; rejouée plus tard, elle est
  passée, et rien ne disait pourquoi. Une lecture est reprise, une écriture jamais. Une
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
  (`scripts/paquet.mjs`), les sources — et l'appli de bureau (`bureau/`), pour Mac, pour Windows et pour Linux, qui
  est l'archive avec Node et MySQL fournis (`docs/guide/appli-mac.md`, `docs/guide/appli-windows.md`,
  `docs/guide/appli-linux.md` : un guide par système, tous écrits sur le même plan, et chacun se lit seul — voir
  « Le guide de l'appli de bureau », plus bas). Une étape ajoutée à l'installation se
  reporte dans `AGENTS.md` (la marche à suivre des agents IA, lisible par son adresse sans cloner le dépôt),
  `docs/guide/installation.md` et la compétence `skills/pecule/SKILL.md`, recopiée dans `.claude/skills/pecule/` (un
  test compare).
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
  aucune mise à jour : ce qu'elle trouve est noté (seul `maj.mjs` le lui demande, par `PECULE_RECETTE_MAJ`). Son
  écran d'erreur parle dans les mots de l'appli : le titre distingue un démarrage qui n'a pas abouti (« Pécule n'a
  pas pu démarrer ») d'un arrêt en cours de route (« Pécule s'est arrêté » : la coque avait reconnu son serveur), la
  phrase dit ce qui est arrivé et quoi faire, et les lignes de journal que le superviseur joint à son message — ce
  qui suit sa première ligne — restent repliées sous « Détail technique » (`evenement_superviseur`, `main.rs` ;
  `bureau/src-tauri/demarrage/`), jamais montrées d'emblée. « Réessayer » n'y reste jamais sans effet : le
  superviseur qui vient de dire son erreur arrête encore le serveur et la base — deux dixièmes de seconde, ou plus
  d'une minute —, et tant qu'il est là rien ne se lance ; touché à cet instant, le geste est retenu, l'écran dit
  aussitôt que Pécule démarre, et la relance part quand il a rendu la main (`reessayer`, `main.rs` ; l'essai le
  joue avec un faux superviseur qui tarde à s'en aller). Ce qui est retenu l'est par ce superviseur (`relance`, à
  côté de `voulu`), jamais par la coque : cela ne vaut pour aucun autre, et s'en va avec lui si c'est elle qui
  l'arrête. Ce que
  la coque garde sur l'ordinateur s'écrit d'une pièce (`ecrire_prive`, `lieu.rs` : un fichier voisin, puis mis à sa
  place), et un essai qui le relit attend ce qu'il doit y trouver (`keptWhen`, `bureau/essais/lib/coque.mjs`), jamais
  une lecture faite une fois aussitôt le geste. Ce qu'elle retient de plus est une clé de `fenetre.json`, jamais un
  fichier de plus dans le dossier des données, et qui complète ce fichier le relit sous `lieu::ECRITURE` : deux fils
  s'y feraient perdre leur réglage. La fenêtre garde ainsi la taille qu'on lui donne (`taille`, en points, pas en
  pixels : la même d'un écran à l'autre) : écrite une fois le geste fini (`fenetre_changee`, `main.rs` — jamais à
  chaque évènement de taille, il en vient des dizaines par seconde, ni seulement à la sortie, qu'une mise à jour ou
  un installateur ne laissent pas passer), jamais celle d'un plein écran, d'une fenêtre réduite ni, sous Windows,
  agrandie ; elle s'y rouvre (`apparence::ouverture`), jamais bornée à l'écran principal (`ecran_d_ouverture`) : elle
  s'ouvre sur l'écran où l'on travaille, ou sur celui où on l'avait posée, et l'y borner rétrécissait la fenêtre
  agrandie sur un grand écran — c'est macOS qui la ramène à son écran sur Mac, la coque sous Windows. Sous Windows, la
  barre de menus se pose après la création de la fenêtre et prend sa hauteur, et rien ne ramène à l'écran une fenêtre
  qui n'y tient pas : la taille voulue lui est redonnée ensuite, bornée à la place de son écran, barre des tâches
  exclue, et la fenêtre y est ramenée (`tenir_dans_l_ecran`, `main.rs` ; règle pure `apparence::dans_la_zone`) — à la
  première ouverture comme à la taille gardée. Tant qu'on ne l'a pas retaillée, rien n'est retenu. Sa place suit le
  même chemin (`place` : son coin haut gauche, `coin_de`, dans les unités du bureau du système — des points sur Mac,
  des pixels sous Windows, où deux écrans n'ont pas toujours la même échelle : jamais comparée à une taille) : gardée
  une fois la fenêtre posée, et rendue seulement si un écran branché montre encore sa barre de titre
  (`apparence::en_vue`) — une fenêtre rouverte hors de vue ne se rattrape pas ; sans écran à lire, ou l'écran parti,
  le système la pose et la place gardée n'est pas récrite. Une place rendue est un choix : sous Windows, la coque y
  borne la taille de la fenêtre à son écran sans la déplacer (`choisi`). L'écran où l'on quitte est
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
  **La demande de la fenêtre vit dans l'adresse de la page d'accord** (`/ouvrir-appli?…`, `consentPath`) **et n'en
  sort pas** : sans session, cette page montre l'écran de connexion à sa propre adresse (`Login`, `stay`), jamais
  par un renvoi à `/connexion` qui ne garderait la demande que dans la mémoire de l'onglet — copiée de là dans un
  autre navigateur, l'adresse faisait entrer dans le Pécule de ce navigateur, et l'appli attendait un retour qui ne
  viendrait pas (relevé le 13/12/2026 : le navigateur par défaut ne lisait qu'une clé de sécurité, l'autre montrait
  le QR code). « Copier le lien » donne cette adresse (`CopyRequest`, `components/AccessForms.tsx`), dans la fenêtre
  qui attend et dans la note du navigateur qui ne lit qu'une clé de sécurité : le navigateur que l'appli ouvre est
  celui du système, pas toujours celui qui sait présenter la clé du membre.
  **Là où l'écran ne sait pas présenter une clé d'accès, il propose le téléphone** (« Se connecter avec mon
  téléphone », `PhoneLogin`, `components/AccessForms.tsx` : la fenêtre de l'appli, et le navigateur qui ne lit qu'une
  clé de sécurité) : il montre un QR code qui porte l'adresse de la page d'accord (`elsewherePath`), le téléphone
  s'y connecte comme d'habitude et y donne l'accord, et sa page montre un code de huit signes à taper sur l'écran
  qui attend (`typedCodeFrom`, `POST /api/auth/window/typed`). **Le QR code est dessiné par la page**
  (`src/lib/qr.ts`, `components/QrCode.tsx` : noir sur blanc sous tout thème), jamais demandé à un service : il
  porte la demande de connexion. Il ne se propose que là où un téléphone peut joindre l'adresse
  (`reachableElsewhere` : pas à une adresse de la boucle locale) et où le serveur l'admet (`access.codeLogin`).
  Le code tapé n'ouvre que la session de l'écran qui garde la preuve de la demande (`verifier`) : il est lié au
  défi, vaut `TYPED_CODE_SECONDS`, ne sert qu'une fois, se perd au bout de `TYPED_CODE_TRIES` codes faux — l'essai
  se compte d'une écriture avant d'être jugé, et un essai qui n'a pas pu être compté n'est pas jugé —, et tombe si
  la session qui a donné l'accord n'est plus là. Rien n'est interrogé à intervalles : l'écran qui attend ne demande
  rien au serveur avant le code. La page d'accord montre aussi ce code après « Ouvrir l'appli », et la fenêtre qui
  attend a son champ (`TypedCodeForm`) : c'est le secours d'un navigateur qui ne rend pas la main à l'appli.
  **Un chemin d'entrée qui peut se dicter est un réglage de l'administrateur** (`codeLogin`,
  `src/server/passwords.ts` ; Réglages → Membres, `AccessPolicy`) : une clé d'accès ne se donne pas par téléphone, un
  code si, et la page d'accord le dit avant le geste (« Ne le donne à personne »). Son défaut n'ouvre rien à une
  installation qui exige la clé d'accès — admis là où le mot de passe l'est, coupé là où il ne l'est pas tant que
  l'administrateur ne l'a pas admis lui-même, après une question —, et exiger la clé d'accès oublie le choix
  d'avant (`setPasskeysOnly`) ; coupé, le serveur ne rend plus de code, refuse l'échange et retire ceux qui
  attendent. L'appli de bureau qui porte son propre Pécule n'en a pas (`installKind() === "bureau"`).
  **Le compteur des routes d'identification ne compte que ce qui écrit ou essaie un secret** (`limiter`,
  `src/server/auth.ts` : soixante demandes par quart d'heure et par adresse ; règle pure `authCounted`,
  `src/lib/auth-limit.ts`). Les deux lectures que fait chaque page en s'ouvrant — `/me`, `/access` — ne font rien
  deviner, et un foyer n'a souvent qu'une adresse : comptées, une trentaine d'ouvertures de page fermaient
  l'identification à tous, les lectures d'un membre déjà connecté comprises, et l'essai de l'appli de bureau
  ouverte sur un Pécule en ligne finissait à trois ou quatre demandes du plafond (relevé le 13/12/2026). Une
  lecture de plus sous `/api/auth` reste comptée, sauf si chaque page la demande et qu'elle ne porte rien qu'on
  puisse deviner. Un compteur fermé répond dans les mots de l'appli (`tooMany`), jamais par le texte du paquet.
  L'essai en ligne dit ce que son parcours laisse aux deux compteurs (`enligne.mjs`) : une étape de plus s'y
  ajoute en regardant ce reste.
  Changer de Pécule n'efface rien ; le Pécule de
  l'ordinateur ne s'efface que par « Effacer ce Pécule… », sur l'écran de démarrage — une question de la coque qui
  dit ce qui part, jamais le geste d'une page —, et il part à la corbeille, pas au néant. « Changer de Pécule… »
  n'arrête rien et ne passe par aucune fenêtre de question : l'écran du lieu montre par un schéma où l'appli est
  reliée et où elle le serait, dans les mots de l'appli, et le Pécule ouvert le reste tant qu'un autre n'est pas
  choisi. Cet écran montre ses deux choix d'un coup, boutons compris : dans une fenêtre large et basse — un écran de
  1 280 × 720 points n'en laisse que 618 à la page sous Windows —, le schéma passe à gauche des cartes au lieu de les
  pousser sous le bas de la fenêtre (`demarrage.css` ; l'essai de la fenêtre le contrôle).
  Un texte de la coque se déclare dans
  `src/lib/desktop-texts.ts` et se traduit comme les autres (`pnpm exec tsx scripts/bureau-textes.ts` refait son
  fichier ; un test compare). **Le superviseur ne sait pas dans quelle langue on le lit** : ce qui l'arrête et ce qu'il
  refuse est un texte de `STOP_TEXTS` (`src/lib/desktop-stops.ts`), dit par `told("nom", { variables })` — il part en
  français pour la ligne de commande et le journal, et sous son nom pour la fenêtre, qui le rend dans la langue du
  système (`textes::dit`, `bureau/src-tauri/src/textes.rs`) ; jamais une phrase écrite dans `scripts/bureau.mjs` (un test
  le refuse). Une raison de la coque montrée dans une phrase traduite est une `Raison` : `Nous("nom")`, ou `Systeme`
  pour ce que le système répond, cité tel quel. Le titre et les boutons de l'écran d'erreur étaient traduits, et ce
  qui était arrivé restait en français dans toutes les langues (relevé le 25/12/2026) : la recette, jouée en français,
  ne le voyait pas — un de ses scénarios ouvre maintenant l'appli en allemand (« échec dans une autre langue »). Ce que
  macOS ajoute de lui-même à l'appli — « Tout fermer » et la liste des fenêtres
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
- **Le superviseur et la coque valent pour Mac, pour Windows et pour Linux.** Ce qui diffère d'un système à l'autre se garde par
  `process.platform === "win32"` dans le superviseur, par `cfg(windows)` et `cfg(unix)` dans la coque ; les règles
  restent pures, dans `src/lib/desktop.ts`, essayées sur Mac comme les autres. Sous Windows rien ne s'arrête par un
  signal : la base par une requête (`SHUTDOWN`), le serveur par son canal rompu, un superviseur resté par le fichier
  de demande (`bureau.arret`). La base n'a toujours aucun port : un canal nommé, au nom tiré à chaque lancement
  (`pipeName`), que le pilote joint par un flux (`bySocket`, `pipeTarget`, `src/lib/db-connection.ts`), jamais par
  `socketPath` — il y enverrait le mot de passe en clair là où MySQL l'attend chiffré. Un programme lancé l'est sans
  fenêtre (`windowsHide`, `SANS_FENETRE`), un outil du système par son chemin dans `System32`. L'appli n'embarque
  aucune bibliothèque de l'outillage C++ de Microsoft (`VC_RUNTIME`) : la licence de MySQL ne permet de s'appuyer sur
  elles que si elles n'accompagnent pas le programme ; le superviseur contrôle leur présence avant de lancer la base,
  et la fabrication lit dans les fichiers de MySQL qu'il n'attend rien d'autre (`peImports`, `src/lib/pe-file.ts`). Ce
  que MySQL pour Windows ne sait pas faire se contourne ou se dit avant de le lancer, jamais par un arrêt sans un
  mot : il ne lit un chemin que dans la page de codes du système, et un dossier dont le nom en sort — le compte de
  quelqu'un dont le nom s'écrit dans un autre alphabet que son Windows — lui est donné par son nom court
  (`pathForMysql`, `underName`, `src/lib/desktop.ts` ; `forMysql`, `scripts/bureau.mjs`) : tout chemin remis à
  MySQL passe par là — ses données, son journal, son dossier, et son propre programme, lancé par ce nom : l'appli
  s'installe dans le compte, elle aussi —, et ce qui reconnaît une base restée d'un lancement d'avant la cherche
  sous les deux noms. Un
  volume qui ne garde pas de noms courts : le superviseur s'arrête en disant quoi faire, et le guide a sa page. Un essai de l'appli ne suppose pas le Mac : ce qu'il demande au
  système passe par `bureau/essais/lib/systeme.mjs`, et il joint la coque en recette par `reach` (`lib/coque.mjs` : un
  socket sur Mac, un port de la machine et un jeton sous Windows). Un essai ne reconnaît pas un processus à son seul
  numéro : rendu, il est redonné — sous Windows aussitôt, à un programme de la fenêtre de l'appli qui vient de
  s'ouvrir (relevé le 11/12/2026) ; c'est son numéro et l'instant de son lancement (`bornAt`) qui disent que c'est
  encore lui. Une branche `bureau/…` joue les trois flux, « Appli
  de bureau » (Mac), « Appli de bureau (Windows) » et « Appli de bureau (Linux) », et `etiquette.mjs --controle` lit
  le bilan de chacun — tâche par tâche pour Windows et pour Linux (`jobsBilan`), et il y exige que le flux soit
  passé : une tâche restée sans machine n'écrit pas de bilan.
- **L'appli pour Linux est publiée avec chaque version, comme celles du Mac et de Windows : un seul fichier, une
  AppImage (plus bas), pour un ordinateur x64.** Elle se fabrique dans le conteneur du plus ancien système visé
  et s'essaie en entier sur les deux suivants (`bureau-linux.yml`) — ce flux retient la version (« Versions et publication »,
  plus haut) ; ce qui tourne sans fenêtre — le superviseur, Pécule, sa base — s'essaie aussi dans un conteneur nu
  de chaque distribution visée. Son guide (`docs/guide/appli-linux.md`) et son article du manuel sont écrits sur
  le plan commun, et le guide dit sur quoi le fichier entier a été essayé : une distribution ne s'y ajoute que
  mesurée. Ce qui est propre à
  Linux se garde par `process.platform === "linux"` dans le superviseur et dans les essais. **Rien n'y dépend d'un
  outil que toute machine n'a pas** : « ps » et « lsof » manquent sur plus d'une — ce que le superviseur demande
  d'un processus se lit dans `/proc` (`parseLinuxProcess`, `src/lib/desktop.ts` : sa ligne de commande, et l'instant
  de son lancement tel que le noyau le compte, qui ne bouge pas quand l'horloge est remise à l'heure), les essais y
  lisent qui écoute (`procListeners`, `src/lib/proc-net.ts`), et une lecture impossible y est une erreur, jamais
  « rien » : sans « ps », le superviseur ne reconnaissait plus son verrou ; sans « lsof », le contrôle « la base n'a
  aucun port » passait sans avoir regardé (relevés le 08/12/2026). **Un programme embarqué ne se tient pas pour bon
  parce qu'il tourne sur la machine qui fabrique** : elle a peut-être, par chance, la bibliothèque qui manquera
  ailleurs. La fabrication lit dans chaque programme ce qu'il charge, où il le cherche et la bibliothèque C qu'il
  exige (`src/lib/elf-file.ts`), et s'arrête s'il cherche hors de l'appli autre chose que le socle de Linux, ou
  exige plus que `LINUX_GLIBC` ; et le cycle de vie du superviseur se rejoue dans un conteneur nu de chaque
  distribution visée (`bureau/essais/distributions.mjs` : rien d'installé, pas de réseau, un compte ordinaire) —
  une distribution de plus s'y ajoute. Une machine du flux se nomme par sa version (`ubuntu-24.04`), jamais
  « ubuntu-latest » : celle du socle est la plus ancienne que GitHub gardera une fois `ubuntu-22.04` retirée.
- **L'appli pour Linux se donne en un fichier, une AppImage** (`Pecule-linux-x86_64.AppImage`, avec son empreinte,
  `SHA256SUMS-linux` ; `buildLinux`, `bureau/fabriquer.mjs`) : la coque, sa fenêtre — WebKitGTK, GTK et ce qu'ils
  chargent — et les pièces. On lui donne le droit de se lancer, on le lance, rien ne s'installe. **Elle se fabrique
  sur le plus ancien système visé**, dans un conteneur `ubuntu:22.04` (`LINUX_GLIBC`) : une bibliothèque prise sur
  un système plus récent exigerait sa bibliothèque C, et le fichier ne s'ouvrirait pas sur l'ancien — fabriqué là,
  il s'ouvre sur 22.04, 24.04 et 26.04 (relevé le 09/12/2026). C'est d'Ubuntu que viennent les bibliothèques de la
  fenêtre, donc leurs licences : la fabrication rend chaque fichier au paquet qui l'a posé, met dans l'AppImage la
  notice de chacun — l'outil qui la remplit n'en pose qu'une partie —, les nomme dans `LICENCES.txt` avec l'adresse
  de leurs sources, et s'arrête devant un fichier qu'elle ne sait rendre à aucun (`appImageNotice`). **Aucun outil
  n'y est pris « au plus récent »** : le lanceur — les premiers octets du fichier, par quoi il se monte —, `AppRun`
  et `linuxdeploy` sont épinglés par leur empreinte (`bureau/outils.json`) et posés dans un cache fait pour cette
  fabrication, sous le nom que l'outil de Tauri leur donne ; il ne télécharge que ce qu'il n'y trouve pas, et la
  fabrication s'arrête s'il a pris autre chose. Le greffon par lequel il écrirait le fichier est remplacé par une
  marque : c'est la fabrication qui l'écrit — le lanceur épinglé, puis le dossier de l'appli en une image
  (`mksquashfs`) —, parce qu'elle a d'abord à y poser les pièces. **Les pièces vivent hors de ce que l'outil range
  et retouche** (`usr/lib/pecule`, que la coque retrouve par `appimage::pieces`) et y sont posées après son
  passage : il récrit, dans tout programme du dossier qu'il traite, où chercher ses bibliothèques — Node et MySQL
  n'étaient plus ceux de leurs éditeurs. **Ce que le fichier attend du système est une liste, tenue des deux
  côtés** : la fabrication lit dans chaque programme de l'AppImage ce qu'il charge, dans le lanceur les dossiers où
  il le fait chercher (`launcherLibDirs`), et s'arrête si ce qui en sort n'est pas, ni plus ni moins,
  `LINUX_SYSTEM_LIBS` (`systemNeeds`, `src/lib/desktop.ts` : ce qui dessine, les polices, le son — ce qu'une appli
  ne doit pas apporter et que tout bureau installe), si un programme exige plus que `LINUX_GLIBC`, ou si
  l'AppImage porte une copie de ce qui dessine à l'écran, qui répondrait à la place du pilote de la machine. De
  GStreamer, elle ne garde que les greffons dont Pécule se sert (`APPIMAGE_GSTREAMER` : l'outil, laissé faire,
  recopie tous ceux de la machine et ce que chacun charge). **Ce que l'outil y range et dont l'appli ne se sert pas
  en est retiré** (`APPIMAGE_UNUSED`) : la bibliothèque des indicateurs, qu'il pose dès que la coque prend l'option
  « tray-icon » alors que l'icône de Pécule est un objet du bus de session, avec ce qu'elle seule demandait
  (`leavesWith`, `src/lib/elf-file.ts` — jamais une liste de noms écrite à la main : ce qu'un programme resté
  demande reste), les notices de leurs paquets, et les descriptions d'introspection de la machine qui fabrique.
  L'essai contrôle les deux bouts : la coque, son icône posée, n'a pas chargé cette bibliothèque sur une machine
  qui la porte, et l'AppImage ne la porte pas. Puis elle relit le fichier tel qu'il est écrit : ses
  premiers octets sont le lanceur, l'image commence où il dit la chercher, et les pièces qu'on en ressort sont
  celles qui y sont entrées, à l'octet et au droit près. **L'environnement d'une AppImage n'est fait que pour la
  coque** (`bureau/src-tauri/src/appimage.rs` ; règles pures sur des octets — un nom de fichier de Linux n'est pas
  toujours de l'Unicode) : son lanceur fait passer ses bibliothèques devant celles du système et règle GTK, GIO et
  GStreamer sur ses fichiers. Le superviseur, Node et MySQL reçoivent donc l'environnement d'avant elle
  (`environnement`, règle pure `dehors`) — sous celui de l'AppImage, MySQL chargerait les bibliothèques de la
  fenêtre avant les siennes —, et ce qui s'ouvre hors de l'appli, le navigateur, le gestionnaire de fichiers, de
  même, par GIO et depuis le dossier du compte (`ouvrir` : ni « xdg-open », qui n'est pas partout, ni un navigateur
  qui garderait le fichier monté après l'appli). **La coque, elle, ne quitte pas son dossier courant** : WebKit y
  cherche ses programmes par un chemin relatif, que le greffon GTK de l'outil a écrit dans sa bibliothèque. Avant
  tout fil d'exécution, elle retire le thème que l'accroche de GTK impose — la fenêtre suit celui de la session —
  et donne à GStreamer un registre à elle, dans le cache du compte (`preparer`) : celui du compte recevrait des
  greffons rangés à une adresse qui change à chaque lancement, à la place de ceux du système. **Le fichier se lance
  sous n'importe quel nom** : le lanceur nomme le dossier où il le monte d'après les six premiers octets de son
  nom, et sous « Mon Pécule.AppImage » le « é » y est coupé en deux — le chemin n'est plus de l'Unicode, et Node ne
  trouvait plus le superviseur (relevé le 09/12/2026 : l'appli ne démarrait pas). La coque se relance alors
  elle-même, une fois, sous un nom sûr (`relancer_au_besoin`, tout premier geste de `main` ; règle pure
  `lisible`) : même fichier, mêmes arguments, l'environnement d'avant, rien de tenu du premier montage — il
  resterait monté autant que l'appli. **Ce que la fenêtre ouvre en cours de route sans le déclarer se contrôle
  avant de l'ouvrir** : WebKitGTK charge de lui-même la bibliothèque graphique du système (`LINUX_GRAPHICS` ;
  `GRAPHIQUES`, `appimage.rs` — un test compare), qu'un système installé sans bureau n'a pas toujours, et la
  fenêtre restait blanche sans un mot ; la coque dit ce qui manque et les paquets qui le fournissent, dans une
  fenêtre de GTK et sur sa sortie, puis s'arrête (`graphicsMissing`, code de sortie 3) sans rien lancer. Essais :
  `bureau/essais/appimage.mjs` joue ce qui tient au fichier — son empreinte et son lanceur ; lancé tel quel ;
  renommé avec une espace et un accent, puis sous le nom qui coupe l'accent ; déplié et lancé par son « AppRun » —
  et contrôle à chaque fois que l'appli tourne depuis le fichier, dans le dossier que son moteur attend, et ne
  laisse en quittant ni programme ni montage ; puis ce qu'il inscrit dans le compte (plus bas) ; `--sans-graphique` joue l'arrêt expliqué, et échoue sur une machine
  qui porte ces bibliothèques. La recette de la fenêtre et l'essai en ligne se jouent sur le fichier par
  `--appli <fichier>` : ils y contrôlent en plus que le superviseur reçoit l'environnement d'avant l'AppImage, à
  l'octet près, et que le GStreamer que la fenêtre charge est celui de l'AppImage, pas celui du système. **Un essai
  ne lit pas un environnement dans l'encodage qui l'arrange** : « /proc/…/environ » est une suite d'octets, et lue
  comme du latin-1 puis comparée à ce que Node tient en Unicode, toute valeur accentuée passait pour changée
  (relevé le 09/12/2026 — le nom du flux portait un « é ») ; l'essai porte désormais un témoin accentué. Et il ne
  dit que le nom d'une variable, jamais sa valeur : le journal d'un flux est public. Le flux a trois tâches, chacune
  avec son bilan, que `etiquette.mjs --controle` lit toutes (`jobsBilan`, `src/lib/release-queue.ts`) : « socle »
  (ce qui précède, sur la coque compilée) ; « AppImage », la fabrication dans le conteneur, dont le fichier est
  remis aux essais ; « essai », une fois par machine — `ubuntu-24.04`, `ubuntu-26.04` —, sans rien
  y installer pour l'appli sinon de quoi dessiner : l'arrêt sans bibliothèque graphique d'abord (aucune de ces
  machines ne la porte d'origine, et rien de ce qui l'amène ne s'installe avant lui — les greffons de GStreamer du
  système, posés sur 24.04 pour contrôler qu'ils ne passent pas devant ceux de l'appli, l'amènent avec eux : un
  test garde l'ordre), puis l'essai du fichier et la recette, et sur 24.04 l'essai en ligne et la recette sous
  Wayland. Un fichier remis d'une tâche à l'autre perd son droit de se lancer : l'essai le lui rend,
  comme la personne à un fichier téléchargé. **Le plus ancien système visé n'a plus sa machine parmi les essais**,
  depuis la 1.115.3 : celle de GitHub, `ubuntu-22.04`, s'en va le 17/04/2027, et chaque machine de plus est une
  demande qui peut rester sans réponse et retenir une version. Ce qui garde ce système : le fichier y est fabriqué,
  dans son conteneur ; la fabrication refuse ce qui exigerait plus que `LINUX_GLIBC` ; et le socle y joue le
  superviseur, Pécule et sa base dans un conteneur nu (`distributions.mjs`) — un test tient les trois, et refuse
  une machine d'essai plus ancienne que la fabrication. Ce qui n'y est plus joué à chaque version : la fenêtre
  elle-même, ouverte sur ce système du 09/12/2026 à la 1.115.2. Un changement de ce que l'AppImage porte — un
  outil de sa fabrication, une bibliothèque, un greffon — s'y rejoue donc avant l'étiquette, tant que GitHub garde
  cette machine : sa ligne se remet à la matrice des essais le temps d'un contrôle, sur la branche `bureau/…`.
- **L'AppImage s'inscrit elle-même dans le compte, et s'en retire** (`bureau/src-tauri/src/inscription.rs`) : rien
  ne s'installe, donc rien ne la ferait connaître du bureau — ni entrée au menu des applications, ni icône, ni appli
  à qui le navigateur rende une adresse « pecule://… », par quoi l'on entre dans un Pécule en ligne. Lancée depuis
  son fichier (`appimage::fichier`), la coque tient cette inscription à jour à chaque lancement, hors du fil de la fenêtre
  (`tenir`) : l'entrée `pecule.desktop` du compte (« XDG_DATA_HOME », à défaut `~/.local/share`) — celle que
  l'AppImage porte, la seule de son dossier d'applications, où `Exec`, `TryExec` et la marque `X-Pecule-AppImage`
  nomment le fichier (`entree`) —, ses icônes, celles que l'AppImage porte, et l'appli du schéma si personne ne la
  tient. Ce qui est déjà là, tel quel, n'est pas récrit (`poser`) ; le fichier déplacé ou renommé, l'entrée le suit
  au lancement suivant. **Ce que GIO et les bureaux font d'une entrée se relève avant de s'écrire** (relevé le
  09/12/2026 sur Ubuntu 22.04, 24.04 et 26.04, un signe à la fois dans le nom d'un dossier). Écrire l'entrée ne
  suffit pas : GIO ne lit le « MimeType » d'une entrée que dans un index que seul un outil refait
  (« update-desktop-database », qui n'est pas partout) — l'appli du schéma se donne donc à GIO, que la fenêtre
  charge déjà (`set_as_default_for_type`, qui écrit `mimeapps.list`), sur l'entrée lue dans son fichier : GIO
  n'apprend ce qui change dans le compte qu'un instant après, et la bibliothèque de GIO pour Rust ne sait plus lire
  une entrée — la fonction de GIO est appelée telle quelle (`g_desktop_app_info_new_from_filename`). GIO contrôle
  que le programme existe avant d'avoir lu « %% » pour « % », et refuse l'entrée entière : un chemin qui porte un
  « % » passe par « env » (`commande`), et c'est alors `TryExec` seul qui retire du menu l'entrée d'un fichier
  parti. « xdg-open », là où il ne reconnaît pas le bureau, coupe la commande aux espaces sans lire les
  guillemets : un chemin ne s'écrit entre guillemets que si un signe l'exige (`argument`). Et GIO ne sait retirer
  que toutes les associations d'un type à la fois (`reset_type_associations`) : rien n'est retiré quand une autre
  appli tient le schéma. **Ce qui n'est pas à elle n'est pas touché** (`situation`, règle pure) : une entrée du même
  nom qui ne porte pas sa marque, ou ce fichier déjà rangé au menu par un autre outil — une entrée voisine qui le
  lance —, et il n'y a rien à régler (`Etat::Indisponible`) : ni écriture, ni réglage proposé. Le réglage est à
  l'écran, allumé d'origine (« Pécule dans le menu des applications », Réglages → Cet appareil ;
  `useShellMenuEntry`, d'après ce que la fenêtre écrit sur la page, `data-pecule-inscription`) : le geste part par
  `shellAction("inscription")`, le choix est la clé `inscription` de `fenetre.json`
  (`apparence::inscription_voulue`), et l'interrupteur montre ce que le compte porte, jamais le geste qu'on vient de
  faire. **« --desinscrire » est pour qui va supprimer le fichier** : ce que l'appli a posé dans le compte s'en va —
  l'entrée, les icônes et les dossiers qu'elles laissent vides, l'appli du schéma si c'est elle, le registre de
  GStreamer qu'elle tient dans le cache (`appimage::oublier_le_registre`) —, le choix est gardé, les données ne
  sont pas touchées, rien n'est lancé, et la sortie du programme dit ce qui a été fait, dans la langue de la
  session ; un lancement qui porte une adresse « pecule:// » ne désinscrit rien. En recette, rien n'est écrit dans
  le compte ni proposé (`jouee`), sauf si l'essai le demande (`PECULE_INSCRIPTION_REELLE`) dans un compte à lui : il
  donne à l'appli ses dossiers (« XDG_DATA_HOME », « XDG_CONFIG_HOME », « XDG_CACHE_HOME »). Essais : les règles
  pures (`cargo test`) ; l'inscription jouée par GIO dans un compte à l'essai
  (`inscrit_et_retire_l_appli_dans_un_compte_a_l_essai`, mis de côté : `PECULE_COMPTE_A_L_ESSAI`, ses dossiers sous
  le dossier temporaire — la tâche « socle » le joue) ; et sur le fichier (`appimage.mjs`, son cinquième temps ;
  `--inscription` le joue seul) : le premier lancement, l'adresse « pecule://… » que le bureau ouvre et que le
  fichier remet à l'appli ouverte, l'interrupteur, le fichier déplacé — une espace et un accent, puis un « % » —,
  l'entrée qui n'est pas à elle, « --desinscrire », et le lancement à qui l'essai n'a rien demandé. **Ce que le
  bureau tient du compte s'y lit de dehors**, par « gio » (`gio mime`), et c'est par lui qu'une adresse est ouverte
  (`gio open`) — jamais par ce que la coque en dit seule ; sans « gio », l'essai échoue. **En recette, la fenêtre
  range la session du membre dans le dossier de son socket** : un essai qui relance l'appli sur le même Pécule lui
  garde ce dossier, sans quoi la fenêtre relancée n'est plus connectée et l'écran qu'il cherche n'existe pas (relevé
  le 09/12/2026 : l'interrupteur « manquait » au second lancement). Ce qui reste : si une autre appli a pris le
  schéma après Pécule, le retrait laisse son nom parmi celles qui savent l'ouvrir ; « --desinscrire » n'est pas
  coordonné avec une appli ouverte ; l'entrée retirée à la main, il ne retire ni les icônes ni l'association.
- **Sous Linux, une mise à jour est le fichier de la nouvelle version, que l'appli met elle-même à la place du
  sien.** Rien ne s'installe : ce que la fabrication signe pour Linux est l'AppImage, et ce qui l'annonce est
  `pecule-linux.json` (`UPDATES`, `bureau/fabriquer.mjs` ; `LINUX_FILES`) — sous la clé du projet, dans la seule
  tâche « signature » de la publication. **« L'appli tourne depuis son
  fichier » n'a qu'une définition** (`appimage::fichier`) : son dossier (`APPDIR`) est un point de montage que le
  noyau dit tenu par FUSE (`monte_par_fuse`, lu dans « /proc/self/mountinfo »), et `APPIMAGE` nomme un fichier —
  jamais la variable seule : tout programme lancé depuis une AppImage en hérite, et l'appli dépliée dans un dossier,
  lancée d'un terminal qu'une autre AppImage a ouvert, tenait le fichier de celle-ci pour le sien. L'inscription au
  menu passe par la même. **La bibliothèque des mises à jour ne pose pas le fichier** : elle écrirait à l'adresse que
  dit `APPIMAGE` sans regarder d'où l'appli tourne — à défaut à la place du programme lui-même — et récrirait le
  fichier sur place, octet après octet (lu dans ses sources). Elle télécharge et vérifie la signature (`download`),
  et c'est la coque qui pose (`appimage::remplacer`) : ce qui n'est pas une AppImage est refusé
  (`est_une_appimage`), le fichier s'écrit à côté de l'ancien, prend ses droits, et se met à sa place d'une pièce
  — l'appli ouverte tourne toujours depuis l'ancien, que le noyau garde tant qu'il est monté. **Elle sait si elle
  peut le faire avant de rien demander** (`appimage::remplacable`, avant la question et avant d'arrêter la base) :
  son fichier est encore à sa place, dans un dossier où le compte écrit — un fichier d'essai s'y crée, et en repart
  aussitôt. Sinon — dépliée dans un dossier, rangée là où le compte ne pose rien, déplacée ou renommée pendant
  qu'elle est ouverte —, elle dit qu'une version est là et comment la prendre (`updateByHand`, « a-la-main » au
  journal), sans question, sans rien arrêter ni toucher : pas après un téléchargement qui ne mènerait nulle part.
  **Elle se rouvre sur place**, à son dernier instant (`RunEvent::Exit` ; `rouvrir_en_quittant`, `rouvrir`) : le
  programme est remplacé par le nouveau fichier — le même numéro pour le système —, avec l'environnement d'avant
  l'AppImage, les seuls arguments qui disent où elle travaille (`instance::a_garder` : « --recette »,
  « --donnees » ; ni l'adresse « pecule:// » ni les fichiers du lancement d'avant, qui ont déjà servi) et rien de
  tenu de l'ancien fichier, qui se démonte alors de lui-même. Essai : `bureau/essais/maj.mjs`, comme sur les deux
  autres systèmes — une page des versions jouée sur la machine : absente, en panne, un palier, un fichier abîmé que
  la signature ne couvre pas —, sur deux AppImage : l'ancienne (0.9.0), recopiée sous un nom à espace et accent, aux
  droits d'une seule personne, et la nouvelle, signée par une clé tirée pour l'essai (`--fabriquer`, comme sous
  Windows : sa moitié privée est détruite sitôt la signature faite). Il y joue les trois cas « à la main » — le
  dossier fermé en écriture ; le fichier renommé ; l'appli dépliée, avec le fichier d'une autre appli dans
  `APPIMAGE`, qui doit rester intact —, puis la vraie mise à jour : même numéro de programme, depuis le nouveau
  fichier monté ailleurs ; la ligne de commande réduite ; l'ancien montage parti, plus aucun programme dessous ; le
  nom et les droits de l'ancien, rien à côté ; le foyer et la session qui traversent ; et rien de laissé en
  quittant. Un compte « root », à qui aucun dossier n'est fermé, fait échouer l'essai : il ne saute pas le
  contrôle. Dans le flux, la tâche « AppImage » fait les deux versions à la suite de la fabrication et ne remet de
  plus que l'ancienne et l'annonce — la nouvelle est le fichier que les essais ont déjà, et un test garde que le
  flux ne lit aucun secret ; la tâche « essai » joue la mise à jour sur chacune de ses machines. **Un essai long ne se
  joue pas sur une machine qui s'endort** : la veille du Mac fait sauter l'horloge du banc, et tous les délais de
  l'essai tombent d'un coup — le journal du système le dit (`pmset -g log`), et le banc se tient éveillé
  (`caffeinate`) ; relevé le 10/12/2026, où un passage avait semblé montrer une appli figée.
- **La fenêtre sous Linux** (WebKitGTK) n'est ni celle du Mac ni celle de Windows : ce que la coque y fait à même
  GTK vit dans `bureau/src-tauri/src/linux.rs`, sous `cfg(target_os = "linux")`, et se relève sur une vraie fenêtre
  avant d'être supposé. La barre de menus est dans la fenêtre — celle de Windows, `menus::barre_de_fenetre` — et le
  clavier est à la page : **la barre ne porte aucun raccourci de GTK**, qui passerait devant la page, jouerait une
  seconde fois ce qu'elle écoute déjà, et ne reconnaîtrait un chiffre qu'à son signe. La coque lit chaque touche à
  la fenêtre GTK, avant ses menus et avant la page (`linux::touches`), la traduit dans les codes de la barre
  (`menus::touche_de_gdk` : un chiffre s'y reconnaît à sa touche) et joue l'élément par les règles de Windows
  (`raccourcis`, `prise_au_clavier`, `prise_ailleurs`, `ECOUTES_PAR_LA_PAGE`) — un raccourci de plus n'a rien à
  écrire pour Linux ; le clavier de la personne se lit dans celui de GDK (`clavier_de_la_personne`). **Ce qu'une
  touche écrit se demande à GDK pour un état du clavier** (`linux::chiffre_de` : `translate_keyboard_state`, la
  touche seule, puis avec « Maj », dans le groupe de la frappe), **jamais à la liste de ses niveaux**
  (`entries_for_keycode`) : sous Wayland, GDK 3 y rend à chaque niveau le signe du premier — sur un clavier
  français, la touche du « 1 » y disait « & » quatre fois —, la coque n'y trouvait aucun chiffre, et aucun
  raccourci d'un chiffre ne jouait là où le chiffre s'écrit avec « Maj » : « Ctrl+1 » et les autres écrans du menu
  « Aller », dans la 1.112.0 et la 1.113.0 (relevé le 10/12/2026 sur un vrai bureau, KDE Plasma 6 sous Wayland,
  GTK 3.24 ; sous X11 la liste est juste). Les deux recettes de la fenêtre n'avaient que le clavier américain, où
  rien de cela ne se voit : **un essai du clavier se joue aussi sur un clavier qui n'est pas l'américain**, sous
  Wayland — le troisième passage du flux, plus bas. Le raccourci
  s'affiche à droite de son élément, par GTK et dans la langue du système (`afficher_les_raccourcis`) : un
  affichage, rien n'est lié. « Alt » et la lettre d'un menu restent à GTK. WebKitGTK rend à la fenêtre une touche
  dont la page n'a pas voulu : celle que ni la coque ni la page ne prennent repasse par cette écoute, sans effet,
  et la recette la note deux fois (relevé le 08/12/2026). **WebKitGTK retient sans un mot une fenêtre que la page
  demande sans geste** — son réglage d'origine, que la bibliothèque ne touche pas, à l'inverse de la fenêtre du
  Mac — : or c'est par là que la page parle à sa fenêtre (`shellNote`), et rien de ce qu'elle disait en se montant
  n'arrivait — gestes du menu jamais offerts, écrans retirés jamais grisés (relevé le 08/12/2026). La coque le
  permet à chacune de ses fenêtres (`linux::sans_geste`) : toute demande de fenêtre y est lue puis refusée, comme
  ailleurs. Les questions d'une page (`confirm`, `alert`), que WebKitGTK montrerait à sa façon, sont posées par la
  coque (`dialogues.rs` : une fenêtre de question de GTK, aux boutons nommés). À l'écran, le système se lit dans
  l'annonce de la fenêtre (`shellSystem` : « mac », « windows », « linux » ; `SHELL_SYSTEMS`), et ce qui tient à
  la place de la barre de menus — dans la fenêtre, ou en haut de l'écran — se demande à `shellBarInWindow()`
  (`src/client/desktop.ts` ; règle pure `barInWindow`), pas à `shellOnWindows()`, qui ne choisit que les mots de
  Windows. **« Ctrl » et la molette y sont lus par la coque, pas par la page** (`linux::molette`, sur
  `scroll-event` de la vue ; règle pure `apparence::molette`) : WebKitGTK dit un cran en 88 points de la page à
  toute taille de l'affichage, et la page défile si elle ne retient rien (relevé le 08/12/2026, à 75, 100, 125 et
  200 %) — la coque retient le geste avant la page et compte dans l'unité de GDK, où un cran vaut 1 : un cran, un
  palier, et les petits pas d'un pavé tactile s'additionnent, par les seuils de la page (`MOLETTE_PALIER`,
  `MOLETTE_REPOS` : un test les compare à `WHEEL_STEP`, `WHEEL_NOTCH` et `WHEEL_REST_MS`). `shellWheel.ts` et la
  demande « molette » de la page restent propres à Windows. **Un pincement du pavé tactile est retenu avant la vue**
  (`linux::sans_pincement`, dans toutes les fenêtres) : laissée faire, WebKitGTK grossit la page d'elle-même, d'une
  à trois fois, hors des paliers de Pécule (relevé le 09/12/2026 dans la 2.50.6, sous X11 comme sous Wayland : un
  pincement de 1,6 ramenait l'accueil de 1 917 à 1 198 points de large). La vue le lit dans le traitement d'origine
  de ses évènements, joué après ce qu'on lui branche : c'est là qu'il est retenu, et rien d'autre. Un geste fabriqué
  pour un essai se remet à GTK en pas espacés, un par tour de boucle (`linux::pincer`) : d'un geste remis d'un bloc
  WebKitGTK ne retenait rien, et le contrôle passait sans que rien ne soit retenu — un contrôle se voit d'abord
  échouer. **Une fenêtre qui s'ouvre n'a pas encore sa taille** :
  le bureau la pose et la retaille un instant après sa création (relevé le 08/12/2026 sous openbox : 1440 × 900
  demandés, 1438 × 860 rendus) — la taille et la place d'ouverture, celles d'après quoi un geste se reconnaît, se
  notent une fois la fenêtre posée (`linux::ouverture` : `map-event`, puis `apparence::REPOS` ; trois secondes au
  plus), et rien n'est gardé avant (`linux::ouverte`, dans `garder_la_fenetre`) : sans cela, la retouche du bureau
  passait pour celle de la personne. Ce que la coque demande au système ne passe par aucun outil qu'une
  distribution peut ne pas porter : la corbeille est celle de GIO, que la fenêtre charge déjà (`lieu::jeter` : la
  corbeille que les bureaux partagent ; elle refuse un dossier en mémoire, et l'écran dit alors où il est resté),
  un processus se cherche dans « /proc » (`lieu::existe`), jamais par « kill » ni « ps ». Le menu du clic droit est
  celui de WebKitGTK, dont la coque ne garde que ce qui touche au texte, à un lien ou à une image qu'on copie
  (`linux::clic_droit`, sur `context-menu`, avant que le menu se montre) : WebKitGTK ne nomme pas ses éléments, la coque
  écrit le geste de chacun sous le nom que WebView2 lui donne (`nom_du_geste`) et la liste de ce qui reste est celle de
  Windows, plus « Supprimer » (`menus::clic_droit_gtk`). **Ce que le moteur fait déjà de lui-même se relève avant de
  s'écrire** : les boutons du pouce d'une souris mènent à la page d'avant et à celle d'après sans que la coque y soit
  pour rien (relevé le 09/12/2026 — elle allait les jouer une seconde fois). **Le clair ou le sombre de la fenêtre est
  celui que GTK préfère pour l'appli** (« gtk-application-prefer-dark-theme », que règle la bibliothèque de la fenêtre)
  : la barre de menus le prend, et la vue l'annonce à sa page — c'est l'allure de Windows, par les mêmes règles
  (`regler_l_allure`, `apparence::Allure`, clé `allure`) ; la barre de titre, elle, est au bureau. Deux choses y sont
  propres à Linux (relevées le 09/12/2026). La bibliothèque suit le bureau : quand il passe au clair ou au sombre — le
  signal de son portail, que n'importe quel programme de la session peut envoyer —, elle donne ce thème à toute l'appli,
  même si Pécule avait choisi le sien : la coque le redonne à ses fenêtres (`tenir_l_allure`, sur `ThemeChanged` ; «
  allure-reprise » au journal). Et plus d'un bureau dit son sombre par le nom du thème (« Adwaita-dark », « Yaru-dark »
  : c'est ainsi que GNOME y passe les applis de GTK 3), que la préférence de l'appli ne change pas — Pécule en clair y
  gardait une barre de menus sombre au-dessus d'un écran clair : une fenêtre claire prend, pour l'appli seule, le jumeau
  clair du thème de la session, s'il est posé sur l'ordinateur (`linux::theme_de_gtk` ; règle pure
  `apparence::theme_clair`), et toute autre allure rend le thème de la session. **L'impression n'y commence qu'une fois
  le dialogue validé** (`PrintOperation` de WebKitGTK, `impression.rs`) — sur Mac et sous Windows, elle commence quand
  il s'ouvre. La page, prévenue avant comme ailleurs, rend d'elle-même l'allure du papier après huit secondes sans
  nouvelle de l'impression : tant que le dialogue est ouvert, la coque la lui redit (`RAPPEL`), et lui rend son allure
  si on y renonce — sans quoi c'est l'écran avec son menu qui s'imprimait. Le dialogue retient le fil de la fenêtre, et
  avec lui toute demande faite à la bibliothèque : ce que la coque dit alors à la page passe par WebKitGTK lui-même. La
  feuille dite à la page est celle du pays de la session (A4, Letter), aux marges de l'appli. L'essai écrit le PDF par
  l'imprimante « fichier » de GTK, sans dialogue ; sur une machine à lui (`fenetre.mjs --dialogue-reel` : le banc, le
  flux), il ouvre le vrai dialogue, que la coque referme elle-même — validé après dix secondes, puis abandonné.
  **L'icône est celle de la fenêtre** (`linux::icone`) : le logo choisi, coins arrondis, donné à GTK en plusieurs
  tailles (`TAILLES_D_ICONE` : GTK ne remet au serveur d'affichage que ce qui tient dans sa borne, et laisse sans un mot
  ce qui en sort — le logo entier n'y tiendrait pas), que le bureau montre où il montre l'icône d'une fenêtre ; sous
  Wayland, GTK 3 n'a rien pour la dire. L'écran en parle dans ces mots (`shellOnLinux()`, qui ne choisit que des mots :
  ni Dock ni barre des tâches). **WebKitGTK ne dit plus à une page les fichiers d'un glisser** : depuis sa version
  2.50.3 (CVE-2025-13947), la page n'y voit qu'une adresse — jamais « Files », rien à lire —, et le moteur, laissé
  faire, ouvre l'adresse du fichier lâché (relevé le 09/12/2026 sur la 2.50.6, puis lu dans ses sources). La coque prend
  donc le glisser à même GTK, sur la vue de la fenêtre principale (`depot::lache`) : elle lit ce qui est glissé dans ce
  que GTK remet à la vue, dit à la page que la fenêtre tient des fichiers, répond au survol et prend le lâcher — la
  suite est à « Un document déposé d'où qu'on soit », plus bas. Un glisser parti de la page elle-même (un texte, une
  image) reste au moteur, et l'écran du lieu, qui n'est pas une page de Pécule, ne reçoit rien. **Une seule appli
  s'ouvre par dossier de données, comme sous Windows** (`instance.rs`) : aucun bureau de Linux ne ramène de lui-même
  l'appli déjà ouverte, et c'est par la ligne de commande d'un lancement qu'arrivent l'adresse « pecule://… » qu'un
  navigateur rend et les fichiers qu'on fait ouvrir à l'appli — le second programme les remet à la fenêtre ouverte et
  s'arrête, par les règles de Windows (`porte`, `par_adresse`, `Message`). Le verrou du dossier y est celui du noyau sur
  `instance.verrou` (`flock`, par `File::try_lock`) : il tient au fichier ouvert, pas au fichier posé — une appli tuée
  le rend d'elle-même, et un fichier resté là ne retient personne. Il n'est donc ouvert que par la coque : un programme
  qu'elle lance et qui en hériterait le tiendrait après elle — Rust ouvre ses fichiers fermés à l'exécution d'un autre
  programme, et l'essai lit dans « /proc » que seule la coque l'a. Le second lancement ramène la fenêtre réduite
  (`ramener_par`) ; qu'elle passe devant les autres, c'est le bureau qui en décide — et il ne laisse passer que ce
  qui vient d'un geste : lancée depuis le bureau, l'appli reçoit un jeton d'activation (`XDG_ACTIVATION_TOKEN` ;
  `DESKTOP_STARTUP_ID` sous X11), que le second lancement cède au premier avant son message (`instance::jeton_porte` :
  une ligne de plus sur le fil, d'une forme contrôlée — jamais avec « --quitter ») et que la fenêtre donne à GTK
  avant de se présenter (`linux::rappeler`). « --quitter » ferme l'appli ouverte et
  ne rend la main qu'une fois le serveur et la base arrêtés. L'AppImage porte le lanceur du bureau
  (`linux/pecule.desktop` : le schéma « pecule:// », les fichiers qu'on lui fait ouvrir, le jeton d'activation), et
  c'est l'appli qui l'inscrit dans le compte (« L'AppImage s'inscrit elle-même dans le compte », plus haut). **Le micro passe, et la page
  enregistre elle-même là où le moteur n'écrit rien** (relevé le 09/12/2026). La page de Pécule a le micro comme
  ailleurs — la coque ne l'accorde qu'à elle, la fenêtre d'une banque et celle d'un document le refusent — et les sons
  de l'appli sortent par GStreamer. Mais l'enregistreur du moteur (`MediaRecorder`) est celui de GStreamer : WebKitGTK
  n'offre WebM et Ogg qu'à partir de GStreamer 1.24.9, avec son transcodeur (« plugins-bad ») ; en dessous il n'annonce
  que « audio/mp4 », le dit pris en charge et n'en écrit pas un octet (Debian 12 et son GStreamer 1.22, Ubuntu 24.04 et
  son 1.24.2 ; sur Debian 13, le WebM s'enregistre). Le mode vocal ne suppose donc rien de l'appareil, et c'est une
  règle de la page, pour tout appareil : la première phrase d'une conversation est enregistrée par le moteur et par la
  page — les échantillons du micro, lus par un nœud de traitement (`tapeOn`, `src/client/voice.ts`) et rendus en WAV de
  16 kHz (`wavOf`, `src/lib/voice.ts`) —, et celui des deux qui a écrit est gardé pour la suite (`recordedBy`) : le
  moteur dès qu'il écrit, parce qu'il compresse, et la bande de la page est alors mise au repos sans être débranchée —
  rien ne se débranche du micro pendant qu'on l'écoute : sous WebKitGTK, un nœud rebranché sur un micro n'y lit plus que
  du silence — ; la page sinon, sans plus lancer l'enregistreur du moteur ; et si personne n'a rien écrit, la
  conversation s'arrête et l'écran dit pourquoi (`unrecorded`). Un moteur sans nœud de traitement enregistre seul, comme
  avant. Un long silence vide l'enregistrement de la phrase à venir (« timeout », `VoiceGate`, `src/lib/voice.ts`) —
  jamais pendant qu'un son monte : la phrase qui commençait à cet instant y perdait son début. **Le micro se lit voie par voie, jamais par la
  somme de ses voies** (relevé le 10/12/2026). WebKitGTK remet au graphe audio les voies d'un micro une à une, chacune
  par sa file (`AudioSourceProviderGStreamer`, lu dans ses sources, 2.50.6) : la voie qui n'a pas son bloc de 128
  échantillons à l'instant où le graphe le demande reçoit du silence, et garde ce retard jusqu'à la fin de la
  conversation — les deux voies lues à part sur un banc à court de processeur : dix blocs d'écart pris pendant une
  phrase, encore là à la suivante. Un nœud d'une seule voie en reçoit la moyenne, qui s'efface alors par endroits : le
  son de l'essai, 440 Hz, entier au micro, tombait dans le WAV de la page à 0,86 de son niveau pour trois blocs d'écart
  et à un cinquantième pour neuf — la forme du son « troué » relevé sur la machine de GitHub —, et une voix y perd
  des fréquences. La page garde donc chaque voie à part (`MIC_CHANNELS`) : le niveau est celui de la plus forte (une écoute
  par voie, `ears`, `src/client/voice.ts`), la phrase enregistrée celle de la plus forte (`loudest`,
  `src/lib/voice.ts`) — la plus forte, et non la première : un micro branché sur la seconde entrée d'une carte son
  n'écrit que sur la seconde voie, et la moyenne le rendait à mi-niveau. Le moteur ne sait pas ramener un micro à une
  voie (ses réglages de capture ne portent pas `channelCount` : lu dans ses sources, pas essayé). La phrase finie, la
  bande de la page est prise avant d'attendre l'arrêt de l'enregistreur du moteur : laissée tourner pendant cet arrêt,
  elle portait deux secondes de silence de plus à la première phrase. Ce qui reste au moteur, sur une machine à court
  de processeur : il glisse des silences dans ce qu'il remet à la page (29 à 150 ms relevés ; le son reprend où il en
  était, rien n'est perdu) et, très à court, n'en remet pas tout. Un son joué à l'instant où le micro s'ouvre s'y perd le plus souvent : le premier signal « à toi » ne s'est
  entendu que sur deux passages sur neuf, les suivants toujours (l'essai dit ce qu'il trouve, et compte le signal perdu,
  `notYet`). L'essai joue le mode vocal avec un micro et une sortie virtuels (`fenetre.mjs --micro` ; `virtualMic`,
  `bureau/essais/lib/systeme.mjs` : un serveur de son lancé pour lui, donc sur une machine à lui seul) : il parle au
  micro, écoute la sortie, dit lequel des deux a enregistré, et contrôle que la phrase part au serveur — et, quand c'est
  la page, que son WAV porte le son dit, à sa hauteur, à son niveau et pour sa durée — la hauteur d'un vingtième de seconde plein,
  jamais une moyenne sur toute la phrase : les deux vingtièmes qu'elle ne remplit qu'en partie, à son début et à sa
  fin, la tiraient vers le bas, jusqu'à sortir de la marge une fois sur sept (relevé le 09/12/2026). Il écoute
  lui-même son micro le temps de la phrase (`carried`) : devant un WAV qui ne porte pas le son dit, l'essai dit si
  le micro l'a porté — la fenêtre ne l'a pas lu — ou non — l'essai est en cause. Un essai qui ne peut pas poser son
  micro échoue, il ne se saute pas. Le niveau du WAV dit ce que la page a fait des voies du micro — leur somme le
  rend plus bas dès qu'elles se décalent —, et une troisième phrase est dite sur la seule seconde voie
  (`say(ms, { droite: true })`) : elle arrive entière, là où la moyenne des voies la rendait à mi-niveau. Un silence que
  le moteur glisse dans le son n'est pas une perte : l'essai en laisse passer 0,2 s ; un son qui n'y est pas en entier
  est un échec. Devant un micro que la page n'entend pas, il dit ce que le micro a porté et le niveau que la page y a
  lu (celui qu'elle écrit sur son écran, `--voice-level`). Le son de l'essai est remis d'un bloc au serveur de son : joué avec quelques dizaines de
  millisecondes d'avance, il se trouait dès que la machine était chargée, et ces trous se lisaient dans l'enregistrement
  de la page comme un défaut de l'appli — devant un son abîmé, on écoute d'abord la source. L'AppImage porte le GStreamer
  d'Ubuntu 22.04 (1.20), réduit à ce dont Pécule se sert, sans transcodeur : le moteur n'y annonce aucun format à
  enregistrer, et c'est la page qui enregistre, en WAV, sur tout système (relevé le 09/12/2026 sur Ubuntu 22.04, 24.04
  et 26.04). **Sous Wayland, une appli ne sait ni ne décide tout de sa fenêtre** (relevé le 09/12/2026 sous mutter 43 et
  sway 1.7, sans écran ; `linux::sous_wayland`, d'après l'affichage que GDK a pris). Sa place ne se lit pas — la
  bibliothèque rend (0, 0) où qu'elle soit — et ne se choisit pas : `coin_de` n'en rend aucune, rien n'est gardé ni
  rendu, c'est le bureau qui pose la fenêtre. Sa taille se demande à GTK (`linux::taille_de` : sans les ombres ni la
  barre de titre que GTK y dessine lui-même, dans l'unité de la taille qu'on lui donne), sous X11 aussi, jamais à
  `inner_size()` de la bibliothèque, qui compte ces ombres — 1 332 × 949 pour une page de 1 280 points : la taille
  gardée aurait grandi à chaque réouverture. Aucun écran n'y est « principal » : la largeur d'ouverture se prend alors
  sur le plus étroit des écrans lus (`apparence::plus_etroit`) — elle retombait à 1 280 sur un écran de 1 920. Une
  fenêtre réduite n'y est plus dessinée, ne prend pas la taille qu'on lui donne, ne dit pas qu'elle l'est — seul son
  état de fenêtre active tombe — et rien de ce qu'une appli demande ne l'en sort (`present`, `deiconify`, un jeton
  inventé : rien). Rappelée, la fenêtre se présente, avec le jeton du lancement s'il en portait un ; si le bureau ne l'a
  pas rendue active une demi-seconde plus tard, elle est cachée puis montrée de nouveau (`rappeler`) : le bureau la pose
  comme une fenêtre qui s'ouvre, à la taille qu'elle avait. Ce repli ne vaut que pour la fenêtre qu'on vient de
  rappeler, tant qu'elle n'est pas revenue et qu'on ne l'a pas fermée (règle pure `apparence::rappel`) : déjà active,
  elle n'arme rien, et le guet cesse dès que le bureau l'a rendue active, ou qu'elle n'est plus montrée — une attente
  seule agissait sur ce que la fenêtre était devenue entre-temps, et remontrait celle qu'on venait de réduire ; un guet
  qui ne regardait que la fenêtre active remontrait celle qu'on venait de fermer avant que le bureau l'ait rendue
  active (relevé le 10/12/2026 : rappelée par un second lancement, fermée aussitôt, la fenêtre cachée revenait
  seule — GDK tient pour active une fenêtre qu'il vient de montrer, jusqu'à ce que le compositeur dise le
  contraire : le guet ne s'arme pour une fenêtre qui était cachée que si la bibliothèque l'a montrée, et le
  compositeur dite « pas active », avant que le rappel ne passe ; l'essai joue le cas sûr, la fenêtre réduite). La
  fenêtre active se lit dans ce que le bureau dit à GDK (`active`), jamais dans `is_focused()` de
  la bibliothèque, qui ne suit que le clavier — c'est à cela que l'essai y lit une fenêtre réduite ; la fenêtre à qui
  vaut un geste de la barre de menus, elle, ne se lit pas à l'instant du geste : elle se retient (« la fenêtre de
  devant », plus bas). Le thème de la session s'y lit dans les réglages du bureau (GSettings),
  pas dans `settings.ini`. L'essai le sait (`WAYLAND`, `fenetre.mjs`) : il lit une fenêtre réduite à ce qu'elle n'est
  plus active (`tuckedAway`, `inView`), la rappelle par un second lancement, contrôle qu'aucune place n'est gardée, et
  dit ce qu'il n'y joue pas (`notOnWayland` : le glisser que la recette fabrique passe par le serveur X11), compté à la
  fin avec ce qui est laissé de côté. Il se joue dans le compositeur de GNOME, sans écran
  (`bureau/essais/lib/wayland.sh` : mutter, une sortie virtuelle, aucun serveur X11) — sur une sortie plus grande que la
  fenêtre, que mutter agrandirait d'office sinon ; un compositeur en mosaïque (sway) impose sa taille à la fenêtre, et
  ni la taille, ni « réduite », ni le plein écran ne s'y mesurent. Ce qu'un bureau ne fait que sur le geste d'une
  personne — honorer un jeton d'activation — ne s'y mesure pas : l'essai contrôle que le jeton arrive.
  **Sous Wayland, c'est le compositeur qui dit son clavier à l'appli**, et tous ne savent pas en dire un autre que
  l'américain sans écran (relevé le 10/12/2026 : mutter garde l'américain quoi qu'on lui dise, weston n'a pas de
  clavier du tout) : le passage au clavier français se joue dans le compositeur de KDE (`COMPOSITEUR=kwin
  CLAVIER=fr`, `lib/wayland.sh` : KWin sur sa sortie virtuelle, la disposition donnée au compositeur seul — dite
  aussi à la commande, GDK la prendrait sans attendre celle du bureau, et l'essai ne dirait plus rien de ce que le
  bureau annonce). Il ne joue que le menu et ses raccourcis (`--seulement "ouverture,premier usage,menu"`), avec
  `--clavier-francais` : l'essai exige alors que la coque lise ce clavier-là (`FRENCH_KEYS` : « - » sur la touche
  du « 6 », les chiffres avec « Maj ») — un passage qui recevrait l'américain passerait sans rien garder. Et il dit
  ce qu'il n'y juge pas : sous ce compositeur sans écran, « Alt » et la lettre d'un menu ouvrent toujours le
  premier menu, quel que soit le clavier (KWin 5.27 ; sur un vrai Plasma 6, la lettre ouvre son menu) — les deux
  autres passages la jugent. Ce passage s'est vu échouer : avec la coque d'avant le correctif, le raccourci du
  premier écran du menu « Aller » n'ouvre rien.
  **L'essai de la fenêtre dit ce que Linux ne sait pas encore** (`bureau/essais/fenetre.mjs`) : `notYet` pour
  un contrôle, `LINUX_PENDING` pour un scénario entier — ni joués ni comptés bons, dits un à un et comptés à la fin («
  laissé de côté ») ; ce qui est fait pour Linux sort de là dans le même commit. Le flux joue cet essai dans la vraie
  fenêtre, sous un écran virtuel : Xvfb, un bus de session, et un gestionnaire de fenêtres — sans lui, aucune fenêtre
  n'a le clavier ; puis l'essai de la fenêtre ouverte sur un Pécule en ligne (`enligne.mjs`), où le retour du navigateur
  arrive par un second lancement ; puis la recette de la fenêtre une seconde fois, sous Wayland (`lib/wayland.sh`) ;
  puis son menu et ses raccourcis une troisième fois, sous Wayland avec un clavier français.
- **Sous Linux, c'est le bureau qui affiche les notifications** (`notifications.rs`, module `systeme` de Linux) : son
  service du bus de session, « org.freedesktop.Notifications », à qui la coque parle par GIO, que la fenêtre charge déjà
  — aucune bibliothèque de plus. Un bureau ne pose pas de question et ne dit pas à une appli qu'il a coupé ses
  notifications : il a un service, ou il n'en a pas. Elles sont « accordées » si le nom du service a un titulaire ou si
  le bus sait le lancer (`NameHasOwner`, `ListActivatableNames` — plus d'un bureau ne lance le sien qu'à la première
  notification), « indisponibles » sinon : l'écran dit alors que le bureau n'a pas de service de notifications, sans
  rien proposer, et le journal de la coque le note. **Un appel au bus qui attend sa réponse sans retenir la fenêtre part
  du fil de la fenêtre** (`run_on_main_thread`) : la bibliothèque de GIO pour Rust exige que le fil qui appelle tienne
  le contexte principal, et arrêterait le programme depuis un fil de la coque ; seule la question de l'état, bornée à
  une seconde, se pose de n'importe quel fil (`call_sync`). **Ce qu'une notification porte se règle sur ce que le
  service annonce** (`GetCapabilities` ; relevé le 10/12/2026 sur dunst 1.9) : le titre part tel quel — aucun service ne
  le lit comme un balisage — ; le texte, devant un service qui en lit (« body-markup »), part avec ses signes réservés
  écrits autrement (`pour_le_bus`), tel quel sinon ; le geste de qui la touche (« default ») n'est porté que devant un
  service qui sait en rendre (« actions ») — un autre montrerait la notification dans une fenêtre de question — ;
  l'entrée et l'icône de l'appli ne sont nommées que si elle est inscrite dans le compte (`inscription::etat`). **Le
  clic revient par un signal du bus, que tout programme de la session peut émettre** — et que plus d'un bureau dit à
  toute la session, pour les notifications de toutes les applis. La coque n'écoute que celui dont l'émetteur est le
  titulaire du nom du service, et un numéro ne mène qu'à l'écran qu'elle a elle-même gardé pour lui en remettant la
  notification (`Montrees` : bornée, et un numéro n'y sert qu'une fois) — le signal ne dit aucun chemin, et rien n'en
  est lu d'autre qu'un numéro, un geste et un jeton. Le jeton d'activation que le bureau dit juste avant le clic
  (`ActivationToken`), pour le même numéro et d'une forme contrôlée, est donné à la fenêtre comme celui d'un second
  lancement (`ramener_par`) ; puis la notification est retirée du bureau (`CloseNotification` : plus d'un service la
  laisserait à l'écran). Fermer la fenêtre quitte l'appli : plus rien n'arrive ensuite, et l'écran le dit, comme sous
  Windows. Essais : les règles pures et la forme de la demande (`cargo test`) ; en recette rien ne sort sur le bus, sauf
  si l'essai le demande (`PECULE_NOTIFICATIONS_REELLES`), sur une machine à lui (`fenetre.mjs --dialogue-reel`, scénario
  « notifications du bureau »). Il y joue lui-même le service (`bureau/essais/lib/notifications.py`,
  `notificationService` : Python et GIO, rien d'autre) — qui prend le nom du service sur le bus de la session, donc
  jamais sur le bureau de quelqu'un, et ne le dispute pas à un service déjà là — : la machine sans service, puis avec ;
  « Essai », de la page au service ; le texte devant un service qui lit du balisage, puis devant un qui n'en lit pas et
  ne rend aucun geste ; le clic, son jeton, la fenêtre réduite qui revient et la notification retirée ; et ce qui ne
  mène nulle part — un numéro inconnu, une notification déjà touchée, un autre geste, et le même signal émis par un
  autre programme de la session, à chaque programme du bus puis à tous, avec son jeton. Une machine qui porte déjà un
  service de notifications fait échouer l'essai : il ne saute pas le contrôle. Ce contrôle s'est vu échouer : la coque
  compilée sans le filtre sur l'émetteur, le signal de l'autre programme ouvrait l'écran. Ce qui reste : GNOME et KDE ne
  sont que lus dans leurs sources, pas mesurés.
- **Sous Linux, ce que l'appli fait hors de sa fenêtre tient à ses entrées dans le compte et au bus de la session** :
  aucun bureau n'a d'appel pour cela, mais plusieurs lisent les mêmes fichiers et le même signal (relevé le 10/12/2026
  dans leurs sources, et sur Ubuntu 22.04, 24.04 et 26.04). **Les gestes de l'icône** — ce qu'un clic droit sur elle
  propose : le menu du Dock d'un Mac, la liste de raccourcis de Windows — sont les « Actions » de l'entrée
  `pecule.desktop` du compte (`inscription::entree_avec`) : un groupe par geste, sous un identifiant tiré de son nom
  (`identifiant` : « aller:/budget » donne « aller-budget »), au titre anglais d'origine puis dans chaque langue de la
  coque (`liste::gestes` : c'est le bureau qui choisit sa langue, pas l'appli), et dont la commande relance le fichier
  avec « --geste » et le nom du geste — le chemin de la liste de Windows (`Message::Geste` ; un nom ne se joue que s'il
  est celui d'une tâche, `liste::connu`, et si la fenêtre l'offre à cet instant). Rien ne s'y grise : l'entrée ne porte
  que ce que la page du Pécule ouvert a dit savoir faire (`liste::la_page_ecoute`, puis `inscription::porter`, qui ne
  récrit qu'une entrée déjà là, à Pécule, qui lance ce fichier — et seulement si ses gestes changent) ; avant qu'une
  page ait parlé, ceux que l'entrée porte déjà, et tous au premier lancement. L'appli fermée, lancée par un geste, le
  garde pour sa première page de Pécule (`attendre`, trois minutes au plus). **L'ouverture avec la session** est une
  entrée de session du compte (`autostart/pecule.desktop`, sous « XDG_CONFIG_HOME » ; `ouverture.rs`, module `systeme`
  de Linux), pour l'appli lancée depuis son fichier seulement, écrite sur les règles de l'entrée du menu : sa commande
  lance le fichier avec `PAR_LA_SESSION`, `TryExec` — le fichier parti, rien n'est lancé —, et la marque de Pécule. Une
  entrée du même nom que Pécule n'a pas écrite, ou une autre qui lance déjà ce fichier : le réglage ne se propose pas.
  Ce qui lance une entrée de session ne relit pas tout ce qu'une entrée du menu peut écrire — le générateur de systemd
  et « dex » ne s'accordent pas sur un chemin qui porte « % », un guillemet, un accent grave, « $ » ou une barre oblique
  inverse : le réglage ne se propose pas non plus (`entree_de_session`, `PAS_DANS_UN_CHEMIN`). Il n'y a pas d'état « à
  approuver » : un bureau qui coupe une entrée la retire, ou y écrit qu'elle est coupée (`coupee_au_bureau` : « Hidden
  », que tout ce qui lance respecte, ou la clé de GNOME ou de MATE — à celle de GNOME, ni le générateur de systemd ni «
  dex » ne s'arrêtent, c'est mesuré : l'écran la montre coupée parce que c'est ce que la personne a demandé à son
  bureau) ; l'interrupteur se montre alors éteint, et le rallumer récrit l'entrée. Au lancement, l'entrée suit le
  fichier déplacé (`tenir`, `a_reprendre`) — jamais une entrée coupée. **La pastille** est dite au lanceur du bureau
  (`pastille.rs`) : le signal « com.canonical.Unity.LauncherEntry.Update », venu d'Unity, que le dock d'Ubuntu (Dash to
  Dock) et la barre des tâches de Plasma écoutent de tout programme en tenant sur le bus le nom « com.canonical.Unity »
  ; il porte l'adresse de l'appli — le nom de son entrée — et ce que son icône montre (« count », « count-visible »).
  Elle ne se propose donc que là où quelqu'un tient ce nom **et** où l'appli est inscrite au menu des applications
  (`capable`) : la page l'apprend à chaque chargement, et de nouveau quand cela change — un dock qu'on allume, une
  inscription qu'on coupe (`suivre`, chaque minute ; `revoir` ; `TAIRE`, l'inverse d'`apparence::DIRE_PASTILLE`). Le
  signal n'a pas de réponse : la coque sait ce qu'elle a dit, pas ce que le bureau montre. Elle le redit chaque minute —
  un lanceur relancé a tout oublié — et n'a rien à retirer en quittant : il oublie de lui-même ce qu'a dit un programme
  qui quitte le bus. « --desinscrire » retire aussi l'entrée de session, quel que soit le fichier qu'elle lance. Essais
  : les règles pures (`cargo test`) ; dans la recette de la fenêtre, rien n'est écrit dans le compte ni dit sur le bus —
  la coque retient les gestes qu'elle aurait donnés à l'entrée (`{ "liste": true }`), joue elle-même le lanceur (`JOUE`
  ; `{ "lanceur": false }` : il part, puis revient) et le registre de la session ; sur le fichier, dans un compte à
  l'essai (`appimage.mjs`, son cinquième temps ; `PECULE_OUVERTURE_REELLE`, `PECULE_PASTILLE_REELLE`), tout est pour de
  bon et lu de dehors : l'entrée est lue par GIO, comme un bureau la lit, dans deux langues, et un geste est lancé par
  lui (`desktopEntry`, `bureau/essais/lib/entree.py`) ; l'essai joue lui-même le lanceur (`desktopLauncher`,
  `lib/lanceur.py` : il prend son nom sur le bus de la session — sur une machine à l'essai seul, sans le disputer à un
  dock déjà là), reçoit le signal, part et revient. Ces deux aides et le service de notifications de l'essai se lancent
  de la même façon (`busActor`, `lib/systeme.mjs` : Python en « -I », une ligne de JSON par fait). **Le programme qu'une
  aide lance n'hérite pas de la sortie que l'essai lit** (`a_l_ecart`) : l'essai, qui lit cette sortie jusqu'au bout,
  attendrait sa fin — vingt secondes pour un programme de vingt secondes, deux une fois la sortie mise à l'écart (relevé
  le 10/12/2026). Ce qui reste : Dash to Dock et Plasma ne sont que lus dans leurs sources, pas mesurés — ni le banc ni
  le flux n'en portent ; sur un bureau où personne ne tient ce nom, la pastille ne se propose pas.
- **Sous Linux, Pécule ne reste ouvert, fenêtre fermée, que là où le bureau a de quoi montrer son icône** (`zone.rs`,
  module `systeme` de Linux ; les règles sont celles de Windows — `cache`, `geste`, `se_montre`, `offrir`, le menu de
  `menus::du_dock` sous le préfixe `zone:`). L'icône n'y est pas une fenêtre : c'est un objet que l'appli publie sur
  le bus de session (« StatusNotifierItem », par la bibliothèque de la fenêtre et son option `linux-ksni` — écrite en
  Rust, elle ne charge aucune bibliothèque du système), et qu'un programme du bureau, l'hôte d'icônes, montre où il
  veut : la zone des icônes d'un tableau de bord, une extension. L'appli s'annonce au veilleur du bureau
  (`VEILLEUR`), et c'est à lui que la coque demande si un hôte s'est inscrit (`hote_la` : sans rien lancer, une
  seconde au plus). Tous les bureaux n'en ont pas — GNOME n'en a que par une extension —, et un hôte s'en va et
  revient avec le tableau de bord qui le porte. D'où ce qui est propre à Linux. **Le réglage ne se propose que devant
  un hôte** : la coque n'écrit `data-pecule-fermeture` sur la page que là, l'en retire quand l'hôte n'y est plus
  (`TAIRE`), et la page le réapprend chaque minute (`zone::chaque_minute`), sans être rechargée. **Fermer ne cache
  que si l'hôte est là à cet instant** (`garde`) : sinon fermer quitte, le choix allumé ou non. **Une fenêtre cachée
  dont l'hôte est parti revient d'elle-même à l'écran**, une fois l'hôte absent à deux relèves de suite (`ABSENCES`,
  `revient`) — une seule ne dit rien : un tableau de bord qu'on relance manque un instant, puis reprend l'icône.
  **Lancée avec la session**, le choix gardé, l'appli arrive parfois avant le tableau de bord : la fenêtre est créée
  sans être montrée, l'hôte a vingt secondes pour arriver (`ATTENTE_DE_L_HOTE`), et elle se montre s'il ne vient
  pas. L'icône publiée sans hôte ne gêne personne et ne se retire pas : le veilleur qui revient la retrouve, la
  bibliothèque s'y annonce de nouveau d'elle-même. Son image est le logo que la fenêtre porte, en 48 points
  (`apparence::COTE_DE_ZONE`), marqué d'un point rouge quand quelque chose attend (`suivre`, à chaque pastille dite
  par la page) ; son titre est « Pécule », et sa bulle dit combien de choses attendent. Un hôte en est prévenu quoi
  qu'un autre programme ait lu de l'icône entre-temps : la bibliothèque ne l'assure que depuis sa version 0.3.9 —
  avant, une lecture tombée entre le changement et son annonce retenait le signal (signalé à son auteur le
  11/12/2026, corrigé le jour même) —, et l'essai lit l'icône sans attendre ses signaux. **« Fermer la fenêtre »
  (menu « Fichier », Ctrl+W) y fait ce que fait la croix**, comme sous Windows : devant la fenêtre de Pécule, il la
  cache ou quitte, par la même règle — sous Linux, l'élément était offert et ne faisait rien (trouvé le 10/12/2026 :
  un élément ne reste jamais offert sans rien faire). Essais : les règles pures (`cargo test`) ; dans la recette de
  la fenêtre, rien ne sort sur le bus — la coque joue l'icône et l'hôte (`jouee` ; `{ "hote": false }` : il part,
  puis revient ; `{ "relever": true }` joue la minute ; `{ "zone": true }` rend ce que l'icône porte) ; et sur une
  machine à l'essai seul (`fenetre.mjs --dialogue-reel`, scénario « icône du bureau », `PECULE_ZONE_REELLE`), l'appli
  publie la vraie icône et c'est l'essai qui tient le veilleur et l'hôte (`iconHost`, `bureau/essais/lib/hote.py` :
  Python et GIO, par `busActor` — il prend le nom du veilleur sur le bus de la session, sans le disputer à un bureau
  déjà là) : la machine sans veilleur, le veilleur sans hôte, l'hôte qui s'inscrit ; l'icône lue comme un hôte la
  lit — identifiant, titre, image, bulle, menu — ; le point, et les signaux qui en préviennent l'hôte ; le menu
  grisé hors d'une page de Pécule ; le clic et le menu, fenêtre fermée ; l'hôte parti, puis le veilleur parti et
  revenu ; « Quitter Pécule » ; l'ouverture de session. Le scénario dit lui-même « rien n'attend » avant de lire
  l'image : joué à la suite des autres, le foyer de l'essai a déjà de quoi traiter. Ces contrôles se sont vus
  échouer, la coque compilée pour cela : un hôte dit toujours là, une image sans point, un clic sans suite, un
  retour coupé, un menu que rien ne grise, « Fermer la fenêtre » laissé à Windows. Relevé le 10/12/2026 devant
  un vrai hôte — le tableau de bord de Xfce 4.18 et sa zone des icônes, sur Debian 12, sous X11, qui tient lui-même
  le veilleur : l'icône s'y montre, avec sa bulle et son point ; un vrai clic ramène la fenêtre fermée ; un élément
  choisi dans son menu joue son geste ; le tableau de bord quitté, la fenêtre cachée revient, et relancé, il retrouve
  l'icône sans que l'appli ait rien à refaire. Ce qui reste : Plasma et l'extension de GNOME ne sont que lus, dans
  les sources de la bibliothèque de l'icône — ni le banc ni le flux n'en portent ; et sur un bureau sans hôte
  d'icônes, le réglage ne se propose pas : fermer quitte.
- **Sous Linux, la fenêtre de devant ne se demande pas à l'instant du geste : elle se retient.** La barre de menus
  est sur chaque fenêtre — celle d'un document, celle de la banque —, et ce qu'elle fait pour « la fenêtre » — la
  fermer, la recharger, la page d'avant et celle d'après, le plein écran — vaut pour celle où le geste est fait. Or
  rien ne la désigne à cet instant. L'état de fenêtre active que GDK tient du bureau (`active`) était vrai de la
  fenêtre de Pécule et de celle d'un document à la fois (relevé le 10/12/2026 sous openbox, cinq passages sur
  cinq) : une règle qui s'y fie ferme l'une ou l'autre, selon l'ordre d'une table. Et ce que GTK dit d'une fenêtre
  active (`is_active` — c'est aussi le `is_focused()` de la bibliothèque, lu dans ses sources) tombe quand un menu
  de la barre se déroule, puisque le menu prend le clavier à sa fenêtre : c'est raisonné, pas mesuré. La coque note
  donc au fil de l'eau la dernière fenêtre que le bureau a mise devant (`linux::suivre_le_devant`, `DEVANT` : le
  clavier qui entre dans la fenêtre sous X11, l'état de fenêtre active qui s'allume sous Wayland), et un geste de la
  barre vaut pour elle si elle est encore montrée, pour la fenêtre de Pécule sinon (`fenetre_active`, `main.rs` ;
  règle pure `menus::derniere_devant`). Une question de la coque se pose sur cette fenêtre-là aussi
  (`dialogues.rs`). La recette dit de chaque fenêtre si elle est celle-là (`devant`, à côté d'`active`), et l'essai
  contrôle, la fenêtre d'un document ouverte, qu'elle seule l'est, puis que « Fermer la fenêtre » ne ferme qu'elle —
  sous X11 et sous Wayland.
- **Sous Linux, là où le moteur de la fenêtre se passe d'accélération graphique, les écrans changent sans fondu.** Le
  moteur que l'appli porte — le WebKitGTK d'Ubuntu — renonce de lui-même à l'accélération devant le pilote
  propriétaire d'une carte NVIDIA, et tout moteur y renonce si la session le lui dit («
  WEBKIT_DISABLE_COMPOSITING_MODE », « WEBKIT_DISABLE_DMABUF_RENDERER », que plus d'un compte porte pour une telle
  carte). Il ne crée alors pas le tampon où une page serait composée, et coupe la composition accélérée dans ses
  réglages : animations, transformations, WebGL, vidéo, tout tient, rendu sans elle. Mais le fondu entre deux états
  d'une page (`document.startViewTransition`) fait entrer la page en composition accélérée sans rien demander à ces
  réglages, et la fenêtre met à jour un tampon qui n'existe pas : l'appli s'arrêtait, sur un accès à une adresse
  nulle, au premier fondu — la sortie de la connexion (`passage`, `src/client/passage.ts`), puis chaque lien du menu
  et chaque écran du menu « Aller », qui en demandent un (relevé le 11/12/2026 sur un vrai ordinateur, une carte
  NVIDIA sous KDE Plasma 6, dans la 1.112.0 comme dans la 1.113.2 ; puis lu dans les sources du moteur, 2.50.6). Le
  moteur dit lui-même s'il accélère : sa politique d'accélération vaut « jamais » exactement là où ce tampon manque.
  La coque le lit à chaque fenêtre qu'elle crée (`linux::sans_fondu` — celle de Pécule, celle d'un document, celle de
  la banque) et, là seulement, lui coupe ce qui fait le fondu parmi les fonctionnalités qu'il nomme
  (`couper_au_moteur`, règle pure `apparence::est_un_fondu` : la bibliothèque de WebKitGTK pour Rust ne sait pas les
  nommer, les fonctions du moteur sont appelées telles quelles), puis retire de toute façon l'entrée du fondu au début
  de chaque document (`apparence::SANS_FONDU`) : un moteur plus récent ne nomme plus le fondu parmi ce qu'on peut lui
  couper (relevé sur la 2.54.4). **Une page demande si le fondu existe avant de s'en servir** — `passage` et React
  Router le font — : elle change alors d'écran sans lui, et rien d'autre ne change ; là où le moteur accélère, la
  coque ne touche à rien. **Ce qu'une machine d'essai ne porte pas se joue par le réglage qui y mène** : ni le banc ni
  les machines de GitHub n'ont cette carte, et l'appli y passait tous ses essais — `fenetre.mjs --sans-acceleration`
  lance la coque sans accélération, exige que le moteur s'en passe pour de bon (la recette dit ce qu'il fait,
  `acceleree`), que la page ne voie plus le fondu, et que l'appli tienne de l'ouverture aux liens du menu (scénario «
  fondu ») ; sur le fichier, il exige en plus que le moteur porté nomme le fondu et ne le lise plus dans une feuille
  de style — un moteur qui ne le nommerait plus fait échouer ce contrôle, et c'est le jour de relire ce qu'il fait
  sans accélération. Le passage ordinaire contrôle l'inverse : le fondu reste là où le moteur accélère. Le flux le
  joue sur la coque compilée et sur le fichier, sur chacune de ses machines. Ce contrôle s'est vu échouer : la coque
  d'avant, lancée ainsi, s'arrête sur « SIGSEGV » à « Plus tard » ; et une coque compilée pour ne rien couper au
  moteur tient par le seul retrait de l'entrée. Ce qui reste : une page tierce qui se servirait du fondu sans demander
  s'il existe lèverait une erreur dans son script, au lieu de fondre ; et ce qui, hors du fondu, ferait entrer une
  page en composition accélérée n'est pas connu — rien d'autre ne l'a fait dans les essais (animations 3D, «
  will-change », flou d'arrière-plan, canvas, WebGL, vidéo).
- **La fenêtre sous Windows** (WebView2) ne se comporte pas comme WKWebView, et la coque n'y suppose rien du Mac :
  l'adresse d'une fenêtre qui vient d'être créée est une page vide tant que rien n'est chargé (ce qu'on veut en
  retenir se prend à son premier chargement, `page_chargee`) ; une navigation que le réseau refuse remplace la page
  par une page d'erreur (ce qui ne doit pas s'afficher se refuse dans `on_navigation`, `retour_sans_suite`) ; fermer
  la fenêtre quitte l'appli, puisque rien ne la rappellerait — à moins que la personne ait choisi de garder Pécule
  ouvert, fenêtre fermée (plus bas). « Fini » y est dit de toute navigation, même de celle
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
  suivant. Une taille de l'affichage donnée à WebView2 ne se tient pas pour prise : donnée pendant qu'une page finit
  de se charger, elle est parfois notée sans que la page la prenne (relevé le 06/12/2026) — la coque relit dans la
  page l'échelle qu'elle a vraiment et redonne la taille tant qu'elle n'y est pas, quelques fois au plus
  (`tenir_le_zoom`, `main.rs` ; règle pure `zoom_pris`, `apparence.rs`). Le code propre à Windows ne se compile que
  sur le flux
  « Appli de bureau (Windows) » : ce qui peut y être une règle pure l'est, sous `cfg(any(windows, test))`, et
  s'essaie sur Mac par `cargo test` (les points d'une icône, `apparence.rs` ; le dialogue de l'instance unique,
  `instance.rs`). Une seule appli s'ouvre par dossier de données (`instance.rs`) : Windows remet une adresse
  « pecule://… » en lançant un second programme, qui la passe à la fenêtre ouverte — elle seule garde la demande de
  connexion — et s'arrête ; un second lancement sans adresse ramène de même la fenêtre devant. Le premier se
  reconnaît à un verrou du dossier des données et se joint sur la machine seule, par deux mots tirés au sort que
  seul ce dossier, fermé aux autres comptes, connaît : jamais par un nom qu'un autre compte devinerait (canal nommé,
  socket du dossier temporaire). Son écoute est un port de la machine, que n'importe quel programme de n'importe
  quel compte peut joindre : qui s'y présente sans le mot ne retient personne — chaque arrivée a son fil
  (`A_LA_FOIS` au plus), et un délai pour dire sa ligne entière (`ligne_avant` : une échéance, pas un délai par
  lecture, qu'un programme qui égrène ses octets repousserait sans fin) ; le mot se compare sans s'arrêter à la
  première lettre fausse (`meme_mot`). Un autre compte ne peut pas prendre ce port à la place de l'appli : Windows
  refuse à un compte de se lier à une adresse précise qu'un autre tient déjà. Tout fichier que la coque pose dans le dossier des données s'ajoute à
  `SHELL_ENTRIES` (`src/lib/desktop.ts` : le superviseur refuse un dossier qui porte autre chose) et à ce que
  `mettre_de_cote` laisse en place (`lieu.rs`). À l'écran, ce qui nomme une chose du système — le Dock ou la barre
  des tâches, un menu de l'appli, « ⌘ » ou « Ctrl » — se choisit par `shellOnWindows()` (`src/client/desktop.ts`),
  d'après ce que la fenêtre annonce (`shellSystem`). La barre de titre et la barre de menus sont dans la fenêtre :
  elle prend le clair ou le sombre de Pécule. Elle écrit sur la page l'allure qu'elle porte (`data-pecule-allure`),
  la page dit celle qu'elle veut quand ce n'est pas la même (`src/client/shellTheme.ts`, à la racine de l'appli ;
  `wantedWindowTheme`, `src/lib/desktop.ts`) — le réglage du membre ou le sombre qu'un style impose, jamais le
  clair ou le sombre calculé à l'écran : donner un thème à la fenêtre fixe aussi celui que WebView2 annonce à la
  page, et « auto » ne suivrait plus Windows — ; la coque la donne à ses fenêtres et la garde (`regler_l_allure`,
  `main.rs` ; `allure`, clé de `fenetre.json`, règles pures `apparence::Allure`) : la fenêtre naît avec elle, un
  Pécule sombre ne s'ouvre pas sous une barre claire. Le thème de la page, lui, s'applique à la racine de l'appli
  (`useTheme()`, `src/client/app.tsx`), jamais dans la coquille seule : l'écran de connexion, monté sans elle, ne
  suivait pas le système en « auto », et gardait le thème de la page d'avant — une fenêtre passée au sombre le
  restait jusqu'à l'écran de connexion d'un autre Pécule. « Ctrl » et la molette y changent la taille de l'affichage,
  par les paliers du menu : la fenêtre ne zoome jamais d'elle-même (ni par la molette ni par un pincement — sa
  taille est celle que Pécule garde), la page retient le geste et demande le palier voisin par `shellNote`
  (`src/client/shellWheel.ts` ; règle pure `wheelZoom`, `src/lib/desktop.ts` : un cran de molette, un palier ; les
  petits pas d'un pavé tactile s'additionnent) — un geste de la personne, mais qui se répète par crans rapprochés :
  une navigation à chaque cran chasserait un chargement en cours. WebView2 dit un cran en points de la page, qui
  rapetissent quand l'affichage grandit — 100 à 100 %, 80 à 125 %, 50 à 200 % (relevé le 06/12/2026 à la vraie
  molette : neuf crans sur vingt et un restaient sans effet au-dessus de 100 %) : le pas est ramené à la taille de
  l'affichage avant d'être compté (`wheelPoints`), et l'essai tourne la vraie molette au-dessus de 100 %.
- **Sous Windows, la barre de menus est dans la fenêtre, et le clavier est à la page.** Elle est décrite par
  `menus::barre_de_fenetre` (`bureau/src-tauri/src/menus.rs`) — Fichier, Édition, Affichage, Aller, Aide, rangés
  comme Windows range les siens —, avec les éléments du Mac sous les mêmes identifiants : un élément ajouté au menu
  du Mac y prend sa place, et un essai compare les deux. Chaque titre et chaque élément reçoit sa lettre d'accès
  (`avec_lettres`), et un raccourci s'écrit à la suite du texte dans la langue de la personne (`ecrit`), jamais par
  la bibliothèque des menus. WebView2 ne rend pas à la fenêtre une touche dont la page n'a pas voulu : la coque
  reconnaît ses raccourcis dans ce que WebView2 lui annonce avant la page (`touches_du_menu`, `main.rs` ; règles
  pures `raccourcis` et `prise`) et joue l'élément — sauf ceux que la page écoute déjà (`ECOUTES_PAR_LA_PAGE`), qui
  joueraient deux fois. Un raccourci d'un chiffre se reconnaît à sa touche, pas à son signe (un clavier français
  l'écrit avec Maj) — sauf là où le clavier de la personne pose deux raccourcis sur la même frappe
  (`menus::prise_au_clavier`, d'après `clavier_de_la_personne`, `main.rs`) : sur un clavier français, « - » s'écrit
  par la touche du « 6 », et « Ctrl+- » ouvrait les factures (relevé le 06/12/2026). La frappe va au signe que la
  touche écrit — l'affichage se réduit, comme le menu l'écrit —, et « Ctrl+Maj » avec la touche d'un chiffre, le
  chiffre frappé à la lettre, vaut son raccourci. La lettre d'accès d'un menu est une touche de lettre, « Alt » seule
  tenue (`menus::lettre_d_acces`) : un code de touche n'est pas un signe — « Alt » et un chiffre du pavé numérique,
  par quoi on écrit un signe par son numéro, ouvraient un menu. Ce qui est d'un navigateur ne se montre pas. Ses touches sont coupées dans la fenêtre de
  Pécule (`sans_touches_de_navigateur`, `main.rs` : chercher dans la page, l'enregistrer, l'imprimer telle quelle,
  la recharger) : ce qui a un sens dans l'appli est un élément de la barre, que la coque joue — « Ctrl+P » imprime
  l'écran rangé pour le papier, jamais la page avec son menu ; « Fermer la fenêtre » ferme celle qui est devant,
  puisque la barre est sur chacune (la fenêtre d'un document, celle de la banque), jamais d'office la principale,
  ce qui quitterait Pécule ; quelle fenêtre est devant se demande à Windows (`fenetre_devant`, `main.rs` ; règle pure
  `menus::fenetre_devant` : le premier plan, à défaut la fenêtre active du fil de l'appli), jamais à `is_focused()`
  de Tauri, qui dit sans clavier une fenêtre dont la page l'a pris — c'est-à-dire presque toujours (relevé le
  06/12/2026 : la règle retombait sur la principale, et l'essai qui devait la jouer se taisait faute de fenêtre
  « devant » — un contrôle qui ne peut pas se jouer échoue, il ne se saute pas) ; dans ces autres fenêtres, les
  touches restent à la page — chercher dans un document, l'imprimer —, sauf les raccourcis de ce que leur barre fait
  pour elles seules, que la coque y prend (`touches_d_une_autre_fenetre`, `menus::prise_ailleurs`) : « Fermer la
  fenêtre » ferme celle où il est frappé, « F11 » la met en plein écran et l'en retire —, ou une touche de plus de `raccourcis` (« F5 »
  recharge, « Ctrl+F » ouvre la recherche de Pécule, les touches « page précédente », « page suivante » et
  « actualiser » d'un clavier font ce qu'elles disent) ; une touche qu'on voudrait rendre à la fenêtre s'y ajoute,
  elle ne se rend pas à WebView2. Les boutons du pouce d'une souris ne sont pas des touches : WebView2 les garde. Le menu du clic droit ne garde que ce qui touche
  au texte, à un lien ou à une image qu'on copie (`menus::clic_droit`, une liste de ce qui reste — ce que WebView2
  ajoutera un jour n'y entre pas de lui-même). Mais ce qu'une page sait faire d'un fichier déposé lui est laissé :
  la coque ne remplace pas la cible de dépôt de WebView2 (`disable_drag_drop_handler` ; sans lui, Tauri la prend et
  la page ne reçoit plus rien — le Coffre, l'assistant, la clé d'une banque). **Fermer la fenêtre ne la cache que
  si quelque chose peut la ramener** : la personne l'a choisi (« Garder Pécule ouvert, fenêtre fermée », Réglages →
  Cet appareil ; clé `fermeture` de `fenetre.json`), l'icône de la zone de notification est posée et une barre des
  tâches la montre (`zone.rs`, règle pure `cache`) — sinon fermer quitte, comme toujours. Sans ce choix, aucune
  icône. Le menu de l'icône porte ce que porte le menu du Dock sur Mac (`menus::du_dock`, sous le préfixe `zone:`),
  grisé sous la règle de la barre (`zone::offrir`) : fenêtre fermée, un écran choisi là la ramène. **La liste de
  raccourcis de la barre des tâches** (`liste.rs`) porte les mêmes gestes, en tâches : des raccourcis que Windows
  garde hors du dossier de l'appli et lance lui-même, appli ouverte ou non (« pecule.exe --geste … », `instance.rs` :
  `Message::Geste`). Rien ne s'y grise : elle ne porte que ce que la page du Pécule ouvert a dit savoir faire, et
  un nom reçu par la ligne de commande ne se joue que s'il est celui d'une tâche (`liste::connu` — n'importe quel
  programme du compte peut lancer l'appli avec un autre) et si la fenêtre l'offre à cet instant, par le chemin de
  l'élément de menu du même nom. Elle n'est donnée à Windows que par l'appli installée (`reelle` : en recette, elle
  est seulement retenue) — une liste qu'il refuse lui est redonnée à la page suivante, quelques fois au plus
  (`liste::a_donner`), jamais tenue pour donnée —, et retirée par son désinstallateur — ce que le modèle fait de lui-même, lu dans le
  modèle, et que l'essai de l'installateur contrôle. Ce qui joint l'appli ouverte — un second lancement, le clic d'une notification, « --quitter » — vaut
  fenêtre cachée comme fenêtre ouverte, et un essai le joue. Quittée agrandie, la fenêtre se rouvre agrandie (clé
  `agrandie`), une fois sa taille et sa place d'ouverture notées : ce sont elles qu'elle reprend. **En recette, ce
  qui demande la main d'une personne** — une touche frappée au clavier de la machine, un clic, un fichier tiré sur
  la page — **n'est joué que si l'essai le demande et que la fenêtre de Pécule est devant, sur le bureau que
  l'écran montre** (`clavier`, `recette.rs`) : sur la machine de GitHub, jamais sur l'écran de quelqu'un ; ailleurs,
  l'essai joue l'élément par le chemin de la coque et le dit.
- **L'installateur de Windows ne touche qu'à l'appli, jamais aux données.** Il est fabriqué par Tauri sur son modèle
  NSIS (`bureau/src-tauri/tauri.windows.conf.json`) et pose l'appli dans le compte, sans droits d'administrateur. Le
  NSIS qui le fabrique est celui que l'outil de Tauri épingle et télécharge (`INSTALLER_NSIS`, `src/lib/desktop.ts`),
  jamais celui d'une machine : depuis sa version 2.13, l'outil prend d'abord un NSIS que désigne `NSIS_PATH` ou qu'il
  trouve dans le `PATH` — parmi les machines de GitHub, l'image « windows-2022 » en porte un ; celle du flux,
  « windows-2025 », n'en avait pas le 07/12/2026, et rien ne le promet de la suivante. La fabrication ne lui en
  montre aucun (`withoutNsis`) et relit dans l'installateur fabriqué la version de NSIS qui l'a fait
  (`installerNsis`) : elle s'arrête si ce n'est pas celle-là. **Une version de l'outil de Tauri (`@tauri-apps/cli`)
  refait ce modèle** : elle ne se prend pas avec les autres mises à jour — Dependabot lui ouvre sa demande à part.
  Le modèle se relit d'abord contre les accroches et les textes de Pécule, dans les sources de l'outil
  (`crates/tauri-bundler/src/bundle/windows/nsis/`, à l'étiquette de sa version) ; les essais de l'installateur se
  rejouent ; et l'installateur publié est mis à niveau par le nouveau, puis l'inverse — chacun retire la version en
  place par le désinstallateur de celle-ci, c'est donc un modèle qui lance l'autre. Il
  porte l'icône de Pécule, et son logo sur ses pages d'accueil et de fin (`installerIcon`, `uninstallerIcon`,
  `sidebarImage` ; l'image est fabriquée avec les icônes, règles pures `src/lib/installer-art.ts`) : sans ces
  réglages, NSIS pose les siens. Ses textes sont ceux du modèle, repris dans le dépôt (`windows/langues/`,
  `customLanguageFiles`) pour que la case du désinstallateur dise ce qu'elle retire — la session et le cache de la
  fenêtre, jamais le foyer ; une chaîne que Tauri ajoute à son modèle s'y ajoute, dans les cinq langues (un essai
  compare leurs clés), et un texte n'y lit que ce que le modèle nomme (`$ExistingVersionKind`), jamais un registre
  (« $R4 »), dont le sens tient à l'endroit du modèle qui l'affiche — les mêmes variables dans chaque langue. Cette
  case se coche aussi sans fenêtre (`uninstall.exe /S /DELETEAPPDATA`) : l'essai de l'installateur désinstalle ainsi,
  et contrôle que le foyer reste. Ce qu'il recopie tel quel dans toutes — la mention au pied de ses pages, `copyright` — ne porte
  aucun mot d'une langue. Ce que le modèle ne fait pas vit dans les accroches de Pécule
  (`bureau/src-tauri/windows/accroches.nsh`), et ce qu'il fait se lit dans son modèle avant d'être supposé : le
  dossier de l'appli s'écrit sans accent, comme celui des données (`lieu.rs`), sous un autre nom qu'elles —
  « Pecule.org » (`PECULE_DOSSIER` ; `WINDOWS_APP_FOLDER`, `src/lib/desktop.ts`) ; l'appli ouverte est
  fermée par elle-même avant qu'un fichier soit touché (`pecule.exe --quitter`, par le chemin de l'instance unique :
  serveur et base arrêtés comme par son menu), arrêtée d'office seulement à défaut, et l'installateur attend que ses
  programmes aient rendu leurs fichiers — un programme de plus que l'appli lance s'ajoute à ce qu'il attend ; une
  version en place est retirée par son propre désinstallateur avant que la nouvelle soit posée ; désinstallée pour de
  bon, l'appli retire du centre de notifications ce qu'elle y a laissé (`pecule.exe --oublier-notifications` : leur
  clic ne mènerait plus nulle part) et son inscription à l'ouverture de session, ce qu'une mise à jour ne fait pas.
  « Pour de bon » se décide en un endroit (`PECULE_POUR_DE_BON`) : pas pendant une mise à jour, ni quand
  l'installateur d'une autre version lance ce désinstallateur sur place, avec ses fenêtres et sans « /UPDATE »,
  pour la poser dans l'instant — la page « une autre version est installée » du modèle, le chemin de qui a
  téléchargé un installateur et le lance : un réglage de la personne ne se perd pas en chemin ; lancé par la
  personne, ou sur place sans fenêtre par un outil, il désinstalle. Un désinstallateur déjà publié ne se corrige
  plus : ce qu'il doit garder se décide avant la version qui le porte. Sitôt finie une accroche d'avant — avant
  d'installer, avant de désinstaller —, le modèle demande à Windows si le programme de l'appli tourne encore
  (`CheckIfAppIsRunning`) et s'arrête, ou demande de la fermer, dès qu'il y trouve quelqu'un — or Windows y compte
  encore un instant un lancement à peine fini, et son inventaire des programmes (`InventorySvc`) ouvre ce fichier par
  rafales dans les secondes qui suivent une installation (relevé le 05/12/2026 : la désinstallation s'arrêtait sur
  « Autorisations insuffisantes pour fermer Pécule ») : ces deux accroches retirent d'abord elles-mêmes le
  programme de l'appli, une fois qu'elle est fermée (`PECULE_SANS_PROGRAMME` : un fichier retiré n'est tenu par
  personne, et le modèle allait le retirer ou le remplacer), puis finissent par l'accalmie (`PECULE_LIBRE` :
  personne sur le programme, six fois de suite) pour le cas où il ne s'est pas laissé retirer — l'accalmie seule ne
  dit rien de l'instant d'après : le désinstallateur s'arrêtait encore, une fois sur trois passages le 06/12/2026.
  Ce qui tient à l'état d'un fichier entre une accroche et le modèle se règle par un état qui ne bouge plus, pas par
  une attente. L'appli n'est dite ouverte que d'un programme tenu sans interruption (`PECULE_OUVERTE`), jamais
  d'un seul coup d'œil. L'installation note la langue de l'installateur là où
  son désinstallateur la relit (`NSIS_HOOK_POSTINSTALL`) : NSIS ne l'écrit qu'en quittant la page des fichiers, qu'une
  installation sans fenêtre ne montre pas — désinstallée ensuite par ses fenêtres, l'appli ouvrait d'abord une boîte
  « Installer Language », en anglais. Rien n'y nomme le dossier des données ni n'efface un dossier entier (un essai le
  garde) : le Pécule de l'ordinateur ne s'efface que depuis l'appli. Sous Windows, une mise à jour est l'installateur
  de la nouvelle version, que l'appli lance avant de s'en aller : `download_and_install` n'y revient pas — ce qui doit
  être fait avant d'installer l'est avant de l'appeler, et c'est l'installateur qui rouvre l'appli. Une recherche de
  mise à jour qui n'a rien pu lire ne dit ni « à jour » ni de vérifier sa connexion, sur Mac comme sous Windows : la
  bibliothèque rend toute réponse qui n'est pas celle d'une version — un fichier absent comme une panne du serveur
  qui la porte — autrement qu'un réseau en panne (`ReleaseNotFound`), sans dire son code ; l'appli dit alors qu'elle
  n'a pas pu lire la page de ses versions, rappelle la version qu'on a (`updateNoAnswer`, « sans-reponse » au
  journal), et la recherche se refait plus tard. Les réglages de
  Windows ne portent ni clé ni adresse d'essai : ce que l'appli installée lit pour se mettre à jour est ce que la
  fabrication signe (`pecule-windows.json`), sous la clé du projet, qui reste dans la seule tâche « signature » de la
  publication. L'installateur s'essaie sans fenêtre (`bureau/essais/installateur.mjs`) et avec ses fenêtres
  (`pages.mjs` : chaque page décrite, gardée en image, passée par son bouton par défaut — `lib/pages.ps1`, qui
  reconnaît ses fenêtres à leur programme, jamais à leur titre, et lit un champ de saisie par le message que Windows
  réserve à cela, `Saisie` : le texte d'un champ ne se rend pas autrement à un autre programme) : ce que son modèle ne fait qu'avec elles — ses
  questions, le contrôle de l'appli encore ouverte, la langue de son désinstallateur — ne se voit que là, et une
  accroche changée s'y rejoue. Un essai qui installe pour de vrai (ces deux-là, `demenagement.mjs`, `maj.mjs` sous
  Windows) ne se joue que
  sur une machine jetable, à qui on le dit (`--machine-jetable`), refuse un compte qui porte Pécule ou ses données
  (`peculeFound`) et retire ce qu'il a posé ; l'essai des mises à jour tire sa propre clé (`maj.mjs --fabriquer`), qui
  ne signe que pour lui et ne quitte pas la machine.
- **L'appli pour Windows ne s'installe plus dans « %LOCALAPPDATA%\Pecule »**, le dossier de ses versions 1.111.0 à
  1.111.4 (`WINDOWS_LEFT_FOLDER`) : un autre logiciel du même nom y range ses données, et un compte peut porter les
  deux. Plus rien ne s'y installe — la fenêtre de l'installateur propose le nouveau dossier (`PeculeDossier`), une
  installation sans fenêtre que le registre y ramenait y est redirigée —, et la version qui s'y trouve est retirée par
  son propre désinstallateur, en mode « mise à jour » (`PECULE_QUITTER_L_ANCIEN_DOSSIER`). **Dans un dossier que
  Pécule n'est pas seul à connaître, une accroche ne lance que le désinstallateur que Windows connaît à Pécule** —
  celui de ce dossier, et il y est —, **ne retire que des fichiers nommés un à un, et un dossier seulement s'il est
  vide** (`RMDir` sans « /r ») : un test tient la liste de ce que les accroches retirent, et de ce qu'elles lancent.
  Pécule n'en est dit parti que si son désinstallateur l'a dit et que son programme n'y est plus ; sinon
  l'installation se fait encore sur place, et le déménagement se refera à la version suivante. **Ce qui désigne
  l'appli par le chemin de son programme la suit quand elle change de dossier** (`PECULE_FAIRE_SUIVRE`) : les
  raccourcis du menu Démarrer et du bureau, qu'une mise à jour ne refait pas, ceux de la barre des tâches, que le
  modèle ne refait jamais — corrigés seulement s'ils lancent le programme du dossier quitté, relus et récrits sans
  rien perdre de ce qu'ils portent —, et la commande d'ouverture de session ; ce que l'appli inscrira de plus auprès
  de Windows par ce chemin s'y ajoute. La liste de raccourcis de la barre des tâches part avec la version retirée,
  et l'appli la redonne en s'ouvrant. Un nom de dossier dans le compte se choisit à part de ceux des autres : avant
  d'en prendre un, on cherche qui s'en sert déjà. L'essai (`bureau/essais/demenagement.mjs`) part de l'installateur
  **publié** de la dernière version de l'ancien dossier, pris à l'adresse de sa version et épinglé par son empreinte
  (`WINDOWS_LAST_IN_LEFT_FOLDER`) — c'est son désinstallateur, qui ne se corrige plus, que le nouveau doit savoir
  lancer : il ne se refabrique pas —, posé à côté de fichiers témoins, relus à l'octet près après chaque geste, et
  joue chaque chemin par lequel la nouvelle version arrive : sans fenêtre, par ses fenêtres, comme l'appli se met à
  jour d'elle-même pendant qu'elle tourne, puis le retour de l'installateur publié. `peculeFound` compte l'ancien
  dossier parmi ce qu'un compte porte : celui d'une première version, ou celui d'un vrai voisin — dans les deux cas,
  un essai n'a rien à y faire. Ce qui n'y est pas joué : une icône épinglée pour de bon (l'essai pose dans le dossier
  des raccourcis épinglés la copie que Windows y fait), et une version en place qui ne se laisse pas retirer.
- **Une adresse au schéma de l'appli ne vaut que ce que la coque peut vérifier.** N'importe quel site peut faire ouvrir
  « pecule://… » : le retour d'une connexion n'est rendu à la page que s'il répond à la demande partie d'elle
  (`connexion.rs`), et le clic d'une notification de Windows — qui revient par une telle adresse, faute de revenir à
  l'appli elle-même comme sur Mac — ne mène à son écran que s'il porte le mot tiré à ce lancement et un chemin de Pécule
  (`clic`, `notifications.rs`). Sous Linux, ce clic ne revient pas par une adresse mais par un signal du bus de session,
  que tout programme de la session peut émettre : il n'est écouté que du service de notifications, et ne mène qu'à
  l'écran gardé pour son numéro (« Sous Linux, c'est le bureau qui affiche les notifications », plus haut). Une adresse
  de plus au schéma de l'appli se donne de même de quoi la reconnaître, et son essai joue celle qu'un site écrirait.
  Sous Windows et sous Linux, où l'adresse arrive par la ligne de commande d'un lancement, ce lancement ne fait que la
  remettre (`par_adresse`, `main.rs`) : un programme qui la passerait sans protéger ses guillemets laisserait écrire des
  options à sa suite — il n'arrête rien (« --quitter »), n'oublie rien, ne se laisse pas piloter (« --recette »), et
  dans un dossier nommé à sa suite il ne joint qu'une appli déjà ouverte, sans rien y créer (`instance::joindre`). La
  ligne de commande se lit par `arguments()`, qui ne s'arrête pas sur un argument que Windows ne sait pas écrire en
  Unicode. Sous Windows, les notifications passent par le centre de notifications sous l'identifiant de l'appli, que
  seul l'installateur fait connaître : elles s'essaient donc sur l'appli installée (`installateur.mjs`,
  `PECULE_NOTIFICATIONS_REELLES`), qui se sait installée parce que Windows la range parmi les applis de l'ordinateur
  (`en_paquet`) — jamais d'après le réglage de ses notifications, que Windows Server ne tient pour aucune appli : un
  réglage absent ne coupe rien ; ce qu'une notification dit s'écrit par la règle qui l'échappe (`toast`), jamais par un
  texte collé dans du XML. Cet identifiant, le programme le déclare lui-même à Windows avant sa première fenêtre
  (`declarer_l_appli`, `main.rs`) : la bibliothèque ne le fait pas, et Windows ne rattache alors la fenêtre au raccourci
  de l'appli — à l'icône qu'on épingle à la barre des tâches — que si c'est par lui qu'elle a été lancée ; ouverte avec
  la session, par une mise à jour ou par une adresse « pecule://… », elle y prendrait un second bouton. Un essai relit
  ce que Windows en tient, dans la fenêtre comme dans l'appli installée, et le compare à l'identifiant du raccourci.

## Interface

- Un écran passe par `PageHeader` (il porte le titre, le retour et la zone sûre du téléphone ; `sticky` : ce qui
  reste sous la barre au défilement sur téléphone, comme le choix du mois). Ajouter un écran =
  sa route (`src/client/app.tsx`), `ROUTES` (`components/MobileShell.tsx`), `NAV` (`src/client/nav.ts`) et sa page
  d'aide (`HELP_RULES`, `src/lib/manual-help.ts` : le « ? » de la barre du haut y mène ; un test le vérifie). Un
  écran de `NAV` a aussi sa ligne dans `SHELL_SCREENS` (`src/lib/desktop-texts.ts` : le menu « Aller » de l'appli
  de bureau ; un test compare).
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
  « ResizeObserver loop », et l'appli l'envoie au suivi technique. Un bloc dont la hauteur change ne se suit que si
  ce que l'observateur écrit ne change la taille de rien : la barre du Coffre, dont les pastilles passent à la
  ligne, écrit sa hauteur pour qu'un en-tête collé se place dessous (`StuckBar`, `pages/Documents.tsx`) — une
  place, pas une taille.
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
  **Un élément qui porte `bg-accent` ne change ni de fond ni de couleur de texte par une variante** (`md:`, `hover:`,
  `dark:`) : un thème de l'année peint son dégradé sur tout bouton et tout lien qui porte cette classe, le sombre et
  le style Néon y écrivent en foncé — par la classe, pas par le fond qu'on voit. Sous `md:bg-accent-soft
  md:text-accent`, le dégradé restait et le texte prenait sa couleur : les filtres choisis du Coffre et des Factures
  ne se lisaient plus sur ordinateur, sous tout thème de l'année, ni en sombre sans thème (relevé le 13/12/2026 sous
  le thème de Noël). Deux allures selon la place sont deux jeux de classes, choisis par `useMedia` — c'est ce que
  fait `FilterChip` (`components/ui.tsx`), par où passe une étiquette de filtre sous une recherche —, et un essai lit
  chaque classe de l'écran (`accentClash`, `src/lib/accent-classes.ts`). La palette de chaque thème de l'année est
  mesurée comme celle d'un style, en clair et en sombre (`src/lib/color-check.test.ts`).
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
  chiffre : une pastille `<span data-tip={…} tabIndex={0}>` (elle s'ouvre aussi au toucher). La bulle est étroite :
  elle tient un guillemet, un « ? », un « : » ou un « % » à son mot (`tiedMarks`, `src/lib/tip-text.ts`) — le texte
  passé à `t()` s'écrit avec des espaces ordinaires.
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
  (« Retirer… », après `ask()`) le suit, en fin de feuille. **Une fiche ouverte depuis une liste porte le nom de ce
  qu'elle montre, ses gestes en haut, et mène à ses voisines** — la fiche d'un document
  (`components/DocumentSheet.tsx`) : son titre est celui du document (`wrapTitle` : il passe à la ligne au lieu
  d'être coupé), jamais le nom du genre (« Document ») ; ce qu'on y fait — ouvrir, corriger, retirer — vient avant
  ce qui est long à lire, un aperçu compris : sous lui, il fallait défiler, et la molette y fait défiler le
  fichier. `siblings` lui donne la fiche d'avant et celle d'après, dans la liste telle qu'elle est filtrée et
  rangée (`neighbours`, `src/lib/vault.ts` : « suite » quand la voisine est sur la page que l'écran n'a pas encore
  demandée ; nul pour une fiche ouverte par un lien, hors de la liste) : deux flèches à côté du titre, et au
  clavier « ← » et « → » — une flèche seule, jamais pendant qu'on écrit, qu'on choisit dans une liste ou qu'une
  question attend (`siblingKey`, `src/lib/sheet-steps.ts`). D'une fiche à sa voisine, rien n'est gardé de la
  première — ni une correction ouverte, ni un texte déplié, ni la place du défilement —, et ce que la liste sait
  déjà de la ligne se montre pendant que le détail arrive (`seed`).
- Une question avant un geste qui coupe, retire ou efface passe par `ask()` (`components/Ask.tsx` : une feuille de
  Pécule, découpée par `splitQuestion` ; `action` nomme le bouton qui confirme, `danger` un geste qui ne se défait
  pas, `cancel` le bouton qui renonce quand « Annuler » se confondrait avec le geste), jamais par `confirm()`,
  `alert()` ni `prompt()` — dans les réglages comme ailleurs : un test le vérifie pour tout l'écran (`src/client`).
  Une question longue y tient quand même : son texte défile dans la feuille, ses boutons restent en vue et son
  titre ne sort pas par le haut de l'écran — celle du retrait d'un membre, la plus longue, dépassait un téléphone de
  360 × 640 points en allemand (relevé le 16/12/2026). Une liste s'y écrit une ligne par chose ; ce qui demande
  plus qu'une question — un choix, une saisie, une longue liste — est une fiche, et la question n'en est plus que la
  confirmation, courte : le retrait d'un membre dit ce qui part et ce qui reste, fait choisir à qui vont ses
  comptes et propose une sauvegarde dans une fiche (`RemovalSheet`, `components/RemoveMember.tsx` ; `removalFacts`,
  `removalConfirm`, `src/lib/member-removal.ts`), puis confirme d'une phrase. **Un geste qui ne se défait pas
  propose la sauvegarde là où il se fait** (`useBackupNow`, `src/client/backups.ts` : la dernière, et le bouton qui
  en écrit une sans quitter la fiche), et sa confirmation rappelle qu'il n'y en a pas de récente (`backupAge`) —
  renvoyer à Réglages → Sauvegardes fait quitter le geste, et personne n'y va.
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
  **Ce que l'appareil rend à l'ouverture d'une page est montré, puis toujours relu** (`invalidateQueries`, au retour
  de ces réponses) : il n'écrit ce qu'il garde que deux secondes après un changement, et une page rechargée avant
  rouvrait la réponse d'avant la correction, datée de l'instant — tenue pour fraîche une minute, la liste des biens
  d'avant sous la feuille qu'on venait d'enregistrer (relevé au lot du démembrement, corrigé le 20/12/2026). Un écran
  ne suppose donc jamais qu'une réponse gardée est à jour, et un essai qui recharge la page attend ce qu'il doit y
  trouver, il ne lit pas une fois.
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
| Un type de document lu par l'import massif | `src/server/imports/extractors/` + une ligne dans `EXTRACTORS` ; au besoin `rows` (longue liste lue en plusieurs réponses, corrigeable ligne à ligne), `parts` (plusieurs objets dans un fichier), `shared` (choix reporté aux fichiers du même objet), `overview` (ce que le lot dit d'ensemble) — voir `releve.ts`. **Son schéma ne porte pas plus de seize champs à plusieurs types** (`MAX_UNIONS`, `src/server/imports/registry.ts` ; `num()`, `str()` et `day()` en font chacun un, à toute profondeur) : au-delà, le fournisseur refuse la demande avant d'avoir lu le document — un dix-septième, ajouté à l'extracteur de la retraite dans la 1.116.0, rendait tout document de retraite illisible (relevé le 12/12/2026 devant un vrai fournisseur ; aucun essai ne le voyait). Un test compte ceux de chaque extracteur (`unionCount`) ; un champ de plus qui peut rester vide s'écrit en chaîne simple, vide pour « rien ». **Ce que le document changerait à l'existant (`existing`) se relit à l'ouverture du fichier** (`freshExisting`, `src/server/imports/batches.ts` : à la relecture et dans « Valider ce qui est sûr »), jamais sur la foi de ce qui a été noté à sa lecture — un fichier du même lot validé entre-temps l'a changé ; et un extracteur y dit tout ce que sa validation remplacerait, pas seulement ce qu'elle ajoute : deux estimations de retraite du même jour, aux mêmes libellés, la seconde remplaçait la première sans un mot (relevé le 12/12/2026 sur deux vrais documents). **Ce que la liste d'un lot dit d'un fichier — « sûr », ou ce qu'il changerait — se relit quand un autre fichier du lot est validé ou qu'une validation est annulée** (`refreshOthers` : ceux du même type d'abord, `refreshOrder`, `src/lib/imports.ts` ; deux secondes au plus, le reste se relit à son ouverture ; « Valider ce qui est sûr » le fait une fois, à la fin) : la pastille d'un fichier jamais ouvert datait de sa lecture. Un essai qui contrôle « sûr » pose de vrais contrôles dans la proposition : sans contrôles, `isSafe` rend « non » d'office, et l'essai passe sans rien garder |
| Ce qu'un document garde au coffre — son résumé, ses faits clés, son texte —, ou un chemin de plus qui range un fichier | **ce que le coffre garde d'un document est masqué, et ne se met en forme qu'en un endroit** : `indexed` (`src/lib/redact.ts` — le résumé et le texte par `redact`, la valeur de chaque fait, `MAX_FACTS` faits au plus, le texte masqué avant d'être coupé : coupé d'abord, un identifiant à cheval sur la coupe y resterait à moitié). L'enregistrement d'un fichier déposé y passe (`saveDocument`, `src/server/documents.ts`), le rangement d'un fichier d'un lot aussi (`process`, `src/server/imports/batches.ts`). Les lots écrivaient ces trois champs tels que l'IA et l'extraction les rendaient : l'IBAN d'un mandat de prélèvement restait lisible dans le texte d'un contrat, dans l'extrait d'une recherche et dans ce que lisent l'assistant et le serveur MCP, dont les outils disent ces identifiants masqués (relevé le 20/12/2026 sur une vraie installation, en lisant un contrat rangé par un lot ; aucun essai ne le voyait). Un test lit les sources du serveur (`src/lib/redact.test.ts`) : les fichiers qui écrivent `summary`, `facts` ou `content_text` de `documents` sont ces deux-là, et chacun passe par `indexed` — un chemin de plus s'y inscrit, ou passe par `saveDocument`. **Ce qui a été gardé en clair se reprend par une tâche du démarrage, pas par une migration** — une migration ne sait pas masquer : `remaskBatchDocuments` relit par pages les documents de source « lot », récrit ceux que `remasked` change (règle pure : nul quand il n'y a rien à récrire, et masquer un texte déjà masqué ne le change pas — une reprise coupée repart du début sans dégât, deux serveurs lancés ensemble écrivent la même chose), sans toucher au fichier d'origine ni à la date de dernière modification, et se note faite (`app_kv`, « documents:masquage ») ; un échec ne la note pas, elle se rejoue au démarrage suivant et le dit au suivi technique. La lecture d'un fichier par un extracteur n'est pas masquée : elle se fait sur le fichier, ou sur son texte tel qu'il vient d'être extrait ; seul un document sans texte relu depuis sa fiche — une photo, un long scan — l'est d'après ce que le coffre en a gardé, masqué, pour un dépôt comme pour un lot. Ni le titre d'un document, ni la proposition d'un extracteur ne passent par le masquage : les consignes de lecture interdisent d'y recopier ces identifiants |
| Une catégorie du référentiel de départ | une ligne dans `STARTER_CATEGORIES` (`src/lib/starter.ts`), à la suite de son poste, avec `added: true` : une installation neuve la reçoit, et un foyer déjà installé aussi, de lui-même, au démarrage qui suit sa mise à jour (`updateStarter`, `src/server/starter.ts` ; règles pures dans `src/lib/starter-update.ts`) — avec ses règles et les opérations qu'elles classent, jamais un classement fait à la main, et l'écran dit ce qui a changé (Réglages → Classement) ; ses noms dans `STARTER_NAMES`, sa description, si elle en a une, marquée `tk` — l'écran la montre dans la langue du membre (`td`), l'IA la lit en français, et un test refuse celle qui n'est pas traduite —, ses règles dans `STARTER_RULES` — et dans `STARTER_RULES_BEFORE` l'ancienne cible d'une règle qu'elle reprend à une autre ; la démo la reprend (`src/server/demo/data-banque.ts`, un test compare). Un code déjà distribué ne change plus de sens et ne se retire pas ; son nom, lui, peut être revu : le nouveau dans `STARTER_CATEGORIES` et `STARTER_NAMES` (celui d'avant y reste), l'ancien dans `STARTER_NAMES_BEFORE` (une catégorie) ou `STARTER_POSTES_BEFORE` (un poste) — un foyer qui porte encore l'ancien nom reçoit le nouveau, jamais celui qui l'a changé lui-même. Une catégorie ajoutée que le foyer a retirée ne lui est pas rendue : ce qu'il a retiré est noté (`keepRemoved`, « depart:retirees » dans `app_kv`) et sort de ce qui lui est proposé (`offered`) — un code absent de chez lui ne dit pas, seul, qu'il l'a retiré : une catégorie reçue sous un autre code, parce que le sien était pris, est absente elle aussi |
| Ce que le foyer fait de son référentiel de catégories (créer, corriger, renommer un poste, réunir deux postes, retirer) | **une seule écriture, par où passent l'écran, l'assistant et le serveur MCP** : `src/server/categories.ts` (`createCategory`, `updateCategory`, `renamePosteTo`, `deleteCategory`, chacune avec son aperçu sans écriture — `previewCategory`, `previewCategoryChange`, `previewPosteRename` —, que la confirmation de l'assistant montre), sous le verrou de la mise à jour du référentiel (`writing`, « pecule:depart » : elles décalent les mêmes rangs et tirent les mêmes codes) ; règles pures dans `src/lib/categories.ts`. Un nom ne se donne qu'une fois, sans égard à la casse ni aux accents, et comparé aussi tel qu'il s'affiche dans la langue du membre (`nameTaken`) ; un poste écrit à une majuscule ou un accent près, ou sous le nom qu'il porte dans la langue du membre, rejoint celui du foyer, à créer comme à renommer (`knownPoste` : le poste écrit tel quel passe d'abord — un foyer peut en tenir deux qu'une langue affiche sous le même nom, et l'écran, qui envoie le nom exact, désigne le sien) ; le code d'une catégorie ne change jamais — c'est lui que portent les opérations, les règles, les articles de facture, les enveloppes et les lignes du budget —, et celui d'une catégorie retirée n'est jamais redonné, ni à une catégorie que le foyer crée ni à une catégorie du jeu de départ (`goneCodes`, `keepRemoved`, `src/server/starter.ts` ; `nextCategoryCode(…, gone)`) : la dernière d'un poste retirée, la suivante reprenait son code, et ce qui le citait encore — un « Annuler » en attente, un assistant relié par MCP qui a retenu le référentiel — désignait une autre catégorie sans que rien le dise (relevé le 16/12/2026, par un contrôle ajouté à l'essai). Une route ou un outil de plus n'écrit pas la table `categories` à part : il passe par là. **Retirer ne vaut que pour une catégorie qui ne porte plus rien** (`removable`) : ce qui la porte se lit par la vue du membre (`categoryUses` : ses comptes, ce qui est à lui ou commun — une opération d'un compte qu'il a sorti de ses statistiques est comptée à part, `aside`), et ce qu'un autre membre garde pour lui n'est ni compté ni décrit, il ne fait que la retenir (`elsewhere`) ; l'écran dit ce qui la retient au lieu de proposer le geste (`HeldBy`, `components/CategorySheet.tsx`). Ses règles de classement partent avec elle et une ligne du budget cesse de classer ici — laissées là, elles écriraient son code sur les opérations à venir —, et ce qui garde le code d'une catégorie hors de ces tables ne la fait pas revenir : « Annuler » ne remet pas une opération sur une catégorie retirée (`src/server/undo.ts`), une facture reliée ne reporte pas celle d'un article (`ventilate`, `src/server/invoices.ts`). Ce qui désignera une catégorie par son code, un jour, s'ajoute à `CategoryUse` — ou se détache dans `deleteCategory` —, et à l'essai. À l'écran : la fiche d'une catégorie et celle d'un poste (`CategorySheet`, `PosteSheet`), la liste de Réglages → Classement (`components/CategorySettings.tsx`), et `MissingCategory` sous toute liste où l'on choisit une catégorie — la fiche d'une opération, « À classer » — : elle crée la catégorie sans quitter le geste en cours et la rend à qui l'a demandée (`onCreated`). Un écran de plus où l'on choisit une catégorie la pose |
| Une marque (logo, reconnaissance d'un libellé) | une ligne dans `src/lib/brands.ts` |
| Ce qu'une source écrit à la place d'un nom ou d'un libellé — un faux nom, la ligne de change d'un achat en devise —, ou une source de plus | **ni un faux nom ni une ligne de change ne nomment une opération, et cela n'a qu'une définition** (`noName`, `NO_NAMES`, `src/lib/labels.ts` ; `fxLine`, `withoutFx`, `fxOnly`, `src/lib/fx-label.ts`). Une source écrivait « Inconnu » là où elle ne connaissait pas le nom, et ne transmettait d'un achat en devise que sa ligne de change (« 30,00 USD / 1 euro = 1,10 ») : l'un et l'autre devenaient le titre de l'opération et sa clé de libellé — toutes les opérations « inconnues », tous les achats d'une devise passaient pour un même marchand, prenaient d'office la catégorie du précédent, et le motif d'un engagement du budget ne les retrouvait pas (relevé le 21/12/2026 sur une vraie installation, en corrigeant une ligne du budget ; aucun essai ne le voyait). **Tout ce qui lit un libellé pour y reconnaître quelqu'un passe par ces fonctions** : la clé (`labelKey`), le titre (`txTitle` — un achat que rien ne nomme se dit « Achat en devise » avec sa devise, jamais par les chiffres de son cours), le nom d'un marchand (`merchantName`), le jour d'achat (`cardDay`, `purchaseDay`), le texte du créancier (`bankMotif`), l'intitulé d'un libellé de banque (`bankHeadline`, `ebHeadline`), un libellé d'historique (`historyLabel`). Une clé vide est un état admis : l'opération n'est classée d'après aucune autre (`guessCategory`), et ce qui revient chaque mois la reconnaît à son prix dans sa devise (`seriesKey`, `src/lib/recurring.ts` — sans cela, toutes les opérations sans clé formeraient une seule série). **Ce qui est déjà en base se répare par une passe rejouable, pas par une migration** (`repairLabels`, `src/server/label-repair.ts` ; règles pures `relabelled` et `plainLabel`, `src/lib/label-repair.ts`) — une migration ne lit pas une règle écrite en TypeScript, et ce qu'elle répare peut revenir : au démarrage, après toute lecture de la banque (`afterBankSync`), après l'import de l'export d'une banque, après l'adoption d'un compte par la lecture directe ; rejouée sur une base réparée, elle n'écrit rien. Elle ne devine rien — le marchand n'est repris que du libellé de la banque, quand l'opération en porte un qui le nomme —, **ne touche aucune catégorie posée**, classe les opérations encore sans catégorie que les clés refaites désignent, et retire la règle dont le motif n'était qu'un faux nom. **Une source ne défait pas la réparation** : relue sous sa seule ligne de change, l'opération garde son libellé et sa clé (`bare`, `syncFromFinta`), et un faux nom ne s'écrit par aucun chemin (la lecture d'une source, la reprise d'un historique par le jeton d'administration). Un chemin de plus par où un libellé de banque arrive après l'opération appelle `repairLabels` ; une source de plus écrit son nom par `noName` et sa clé par `labelKey` ; un faux nom de plus s'ajoute à `NO_NAMES`, une écriture de plus de la ligne de change à `fx-label.ts`, avec son essai sur des libellés fictifs. Un essai de la réparation pose l'état d'avant tel que les versions d'avant l'écrivaient — les anciennes clés comprises —, et un essai de l'écran pose une opération que rien n'a encore réparé : l'écran ne montre ni le faux nom ni les chiffres du cours avant que la passe soit passée (`txTitle` s'en garde seul). Ce qui n'est pas fait : un achat en devise que ni la source ni la banque ne nomment reste sans nom tant qu'un membre ne le nomme pas (la ligne suivante), et le libellé que l'assistant lit d'une telle opération porte encore sa ligne de change — ses confirmations, elles, la nomment par `txTitle` |
| Le nom qu'un membre donne à une opération, ou un chemin de plus qui nomme d'office | **un nom donné à la main s'écrit là où tout le monde le lit, porte sa marque, et rien ne le remplace sans le membre** (règles pures `src/lib/tx-name.ts` ; l'écriture, `src/server/tx-names.ts`). Aucun chemin ne laissait un membre corriger le nom d'une opération : ce que ni la source ni la banque ne nomment — un achat payé en devise dont il ne reste que la ligne de change, un libellé fait de codes — restait sans nom, donc sans précédent pour le classer (relevé le 21/12/2026 sur une vraie installation : des achats que la réparation des libellés ne pouvait pas nommer ; demande de Kevin du 23/12/2026 : « l'option « nommer une opération à la main » est tres intéressante et j'aimerais que tu l'integre »). Le nom s'écrit dans `merchant` — le titre (`txTitle`), la recherche, le budget et l'assistant le lisent déjà là —, avec `merchant_source` (`BY_HAND`, « manuel ») et le nom d'avant dans `merchant_before`, retenu une fois (`handNamed` : renommer une opération déjà nommée garde celui d'avant le premier nom ; un faux nom n'est pas un nom d'avant) ; la clé de libellé suit le nom, comme pour tout nom. **Une seule écriture, calculée avant d'écrire** : l'écran (`PUT /api/transactions/:id/name` ; le crayon de la fiche, `RenameButton` et `TxNameForm`, `components/TxName.tsx`), l'assistant et le serveur MCP (`set_transaction_name`, `src/server/tools/banque.ts`) passent par `namePlan` puis `applyNames`. Le plan lit par les comptes du membre, **tout ou rien** — une seule opération inconnue, et rien n'est écrit pour aucune — ; il dit la catégorie qu'une opération sans catégorie prendra avec son nom (une règle, sinon le précédent le plus récent, en base ou nommé dans la même demande ; une catégorie posée ne change pas) et les engagements du budget dont le motif perd ou retrouve le débit (`leaves`, `joins`, par `designates` — celui qu'un autre membre garde pour lui n'est pas nommé). L'écriture ne passe que si l'opération est encore telle que le plan l'a lue, et rend de quoi annuler (`registerUndo`). Un nom vide, trop long (`NAME_MAX`) ou faux (`noName`) est refusé (`nameProblem`), à l'écran avant le geste comme sur le serveur. **La marque tient le nom, par chaque chemin qui nomme d'office** : une source qui relit l'opération n'en récrit ni le nom ni la clé, et ce qu'elle nomme devient le nom d'origine (`syncFromFinta`) ; la reconnaissance des prélèvements passe son tour (`debitNaming`), même quand le nom donné est celui d'un engagement — sauf pour le prélèvement que le membre relie lui-même (`given`), dont `nameDebits` retire la marque : il vient de dire à qui il est — ; la remise à zéro des noms d'engagement le laisse (`resetDebitNames`) ; un nom donné à la main ne sert pas de modèle aux libellés de banque de même forme (`nameFromBankLabels`) ; la réparation des libellés ne retire qu'un faux nom. **Un chemin de plus qui écrit `merchant` de lui-même passe son tour devant cette marque**, ou la retire parce que le membre vient de le demander, et s'ajoute à l'essai. « Reprendre le nom d'origine » (`nameRestored`, `name: null`) rend le nom d'avant, retire la marque et fait rejouer ce qui nomme d'office (`nameDebits`, `nameFromBankLabels`, `nameFromBankHeadlines`). La fiche lit ce que le serveur dit du nom (`name` de `GET /transactions/:id/details` : donné à la main ou non, le nom d'avant, et `budget` — le nom est celui d'un engagement relié à ses prélèvements : le champ dit alors, avant le geste, que le renommer là le détache, et renvoie au budget) ; pour un prélèvement sans nom, le champ renvoie à « Nommer ce prélèvement », qui nomme aussi les suivants ; renommée, la fiche se relit sans se fermer (`useTransactionRow`), et le bandeau dit la ligne du budget qui ne retrouve plus l'opération. Le relevé d'une carte, qui porte le nom de sa carte, ne se renomme pas. Pour l'assistant : une à cinquante opérations par appel, le même nom pour toutes ; la confirmation dit chaque opération avant et après, ce qui sera classé, ce que le budget perd ou retrouve, et que le nom reste ; `search_transactions` et `get_transaction` disent `named_by_hand` (et `name_before`), et les confirmations qui nomment une opération passent par `txTitle` (`txLine`). Un essai de ce nom se méfie de la liaison d'office (`autoLinkCommitments`, jouée après chaque lecture) : un prélèvement sans engagement dont le montant est voisin d'un engagement sans forme se relie tout seul, et prend son nom. Ce qui n'est pas fait : le nom vaut pour l'opération nommée, pas pour les suivantes de même libellé — un prélèvement qui revient se nomme par « Nommer ce prélèvement », un achat qui revient se classe par une règle — ; un engagement qui remplace un nom donné à la main quand le membre relie le prélèvement ne garde pas ce nom à part |
| Un assistant qui se connecte au serveur MCP par OAuth | une ligne dans `src/lib/mcp-clients.ts` : son nom et ses adresses de retour exactes, prises dans le document qu'il publie ou dans sa documentation (un programme de l'ordinateur n'en a pas besoin : il revient par une boucle locale) |
| Un fournisseur d'IA | `AI_PROVIDERS`, `AI_PROVIDER_SPEC` (l'API qu'il parle, s'il a une adresse à saisir et si elle peut être locale, s'il répond sans clé) et `AI_PROVIDER_INFO` (`src/lib/ai-providers.ts`). Où sa clé s'obtient : son guide dans `AI_KEY_GUIDES` — la marche à suivre, la page où la clé se crée, celle de sa documentation, et `plan` si son éditeur vend aussi un abonnement à une appli grand public, que les gens prennent pour une clé —, relevé dans sa documentation, jamais de mémoire, sur son site seul (un test tient la liste des sites, et exige un guide de tout fournisseur dont l'adresse est fixe) ; la fiche s'ouvre dessus, et c'est l'écran qui écrit les deux dernières étapes, avec les noms de ses champs et de ses boutons (`KeyGuide`) : quoi poser dans la fiche — le modèle aussi, pour un fournisseur qui n'en a pas de départ, sans quoi l'essai répond qu'il manque —, puis le bouton qui essaie et met en service, jamais « Tester » seul, qui n'enregistre rien. Tout Pécule écrit ses demandes au format de l'API Messages de Claude : un fournisseur qui la parle se construit dans `buildClient` (`src/server/ai.ts`) ; un fournisseur qui parle Chat Completions, l'API Responses ou celle d'Ollama n'a rien de plus à écrire — sinon ce qu'il fait à sa façon, sous son nom dans `ChatDialect` (`src/lib/ai-wire-chat.ts` : l'effort, le décompte, ce qu'il veut relire au tour suivant), relevé dans sa documentation et essayé sur ses exemples. Une autre API : sa traduction pure dans `src/lib/ai-wire-<api>.ts` (la demande, le lecteur de la réponse en flux, ce qu'un refus fait retirer), essayée sur les exemples de sa documentation, et son branchement dans `kitOf` (`src/server/ai-wires.ts`), essayé contre un faux serveur. Son coût : un tarif dans `MODEL_PRICES`, ou `usageModel` s'il n'en a pas à calculer. Un serveur de modèles de la machine ou du réseau local se reconnaît à `servedLocally` (son adresse seule), jamais à un nom de fournisseur : c'est là que tiennent ses règles — appels comptés pour zéro tant que le foyer n'a pas saisi de tarif, réflexion coupée pour une lecture (dialecte « local » de `ChatDialect`), pas de titre court demandé ; un service en ligne joint par la même fiche ne reçoit rien de plus qu'avant. Ce qu'on dit d'un serveur de modèles se relève sur un vrai (Ollama, `llama-server`), pas seulement dans sa documentation |
| Un serveur de modèles repéré de lui-même sur la machine | une ligne dans `LOCAL_SERVERS` (`src/lib/ai-providers.ts` : sa fiche, son port habituel) et la question qui le reconnaît dans `findLocalServers` (`src/server/ai-wires.ts`) — une adresse écrite dans le code, une réponse dont la forme est contrôlée, relevée sur le vrai serveur. C'est une proposition (« Préparer sa fiche »), jamais un réglage : elle ne se montre que tant qu'aucune IA n'est en service, pour une fiche sans adresse, et rien n'est cherché par un Pécule installé sans Docker à une adresse publique (`seeksLocalServers`). L'écran n'affirme rien de ce serveur que Pécule ne puisse vérifier |
| Un service vocal (qui écoute et qui parle dans le mode vocal) | `VOICE_SERVICES`, `VOICE_SERVICE_SPEC` et `VOICE_SERVICE_INFO` (`src/lib/voice-services.ts` : ses modèles de départ, s'il a son adresse et sa clé à lui ou prend celle de sa fiche d'« Intelligence artificielle ») ; ce qu'il fait dans `listen`, `speak` et `voices` (`src/server/voice-services.ts` : chaque demande par `request`, `src/server/ai-http.ts` — aucune redirection suivie, une adresse saisie contrôlée puis jointe telle que contrôlée —, coût rendu à l'appelant), relevé dans sa documentation et essayé contre un faux serveur. Ce qu'il écoute arrive dans le format de l'appareil — WebM, MP4 ou Ogg quand le moteur enregistre, WAV quand la page enregistre elle-même (`wavOf`, `src/lib/voice.ts`) : il les prend tous, sous le nom que donne `audioExtension`. La langue est toujours imposée, jamais devinée ; les voix proposées sont celles de la langue du membre. Hors la ressource Foundry, qui sert d'office comme elle l'a toujours fait, un service ne sert que choisi par son nom, après son essai : rien ne déplace la voix du foyer de lui-même, pas même un changement de fournisseur d'IA |
| Un appel à l'IA d'un nouveau genre, ou le tarif d'un modèle | `recordUsage(nom, …)` après l'appel ; son usage dans `usageKind` et `KIND_GROUP`, le tarif dans `MODEL_PRICES` (`src/lib/ai-usage.ts`) ; son libellé dans `components/AiCost.tsx` |
| Un écran facultatif | `MODULE_INFO` dans `src/lib/modules.ts` |
| Une carte ou un chiffre clé du tableau de bord | `DASH_CARDS` ou `DASH_KPIS` (`src/lib/dashboard.ts` : libellé, largeur d'origine, largeur minimale, et `form` si la carte a deux formes) et son contenu dans `blocks` ou `kpis` (`pages/Dashboard.tsx`) : le mode construction la déplace, l'élargit, la retire et la propose dans « Ajouter ». Une carte dit d'abord l'essentiel — un graphique (`components/RingCard.tsx`, `Sparkline`), quelques lignes — et garde la liste pour sa forme « détail » ; un chiffre clé porte une mini-courbe ou une jauge plutôt qu'une phrase. Un modèle est une ligne de `DASH_TEMPLATES` : dix cartes au plus, rangées pleines (un test le vérifie) |
| Ce que relier une facture fait de l'opération, ou une façon de plus de trouver l'opération qui l'a payée | **une facture n'est pas toujours celle du paiement** : la facture d'origine d'un achat d'occasion payé à un particulier, un paiement en plusieurs fois, un prix négocié — autre montant, autre date, autre bénéficiaire. Le rapprochement (`scoreCandidate`, `src/lib/invoices.ts`) ne retient qu'un même montant ou un même marchand autour de la date de la facture : il ne propose alors rien, et « rien de proposé » ne veut pas dire « pas payée » (relevé le 20/12/2026 : la fiche d'une facture ne laissait choisir aucune autre opération, son message donnait une date d'historique écrite en dur, et l'assistant avait noté la facture « aucune opération attendue » faute de savoir la relier). Le membre désigne donc l'opération lui-même, et aucun chemin ne lui oppose le montant ni la date : à l'écran, la recherche de la fiche (`PaymentSearch`, `pages/Invoices.tsx` ; `searchPayments`, `src/server/invoices.ts`, par les comptes du membre ; ce qu'il tape se lit par une règle pure, `paymentQuery` — un jour, un montant sans son signe, ou des mots) ; pour l'assistant, `search_transactions` puis `link_invoice`, et ce que rend `find_payment_candidates` sans candidate le lui dit (`NO_CANDIDATE`). **Ce que le lien fait de la catégorie de l'opération n'a qu'une règle, pure** (`splitPlan`) : `ventilate` l'écrit, la confirmation de `link_invoice` la montre avant « Confirmer » (`plannedSplit`, `categoryEffect`) — relier écrit aussi là. Une catégorie que le membre a choisie reste (`OVERRIDABLE`), et c'est le montant de l'opération qui se ventile, jamais celui de la facture. Une règle de plus sur ce report s'écrit dans `splitPlan`, avec son essai, pas dans `ventilate`. Aucun rôle de facture, aucun prix payé ni vendeur gardés à part : le prix, le jour et le bénéficiaire d'un achat sont ceux de l'opération reliée, la garantie celle de la facture |
| Ce qu'un engagement du budget reconnaît de ses opérations — son dernier prélèvement, ce qu'il a coûté, les séries qu'il porte | **ce par quoi un engagement désigne ses opérations n'a qu'une définition** : reconnu dans les prélèvements (`label_regex`), ses opérations portent son nom ; sinon c'est son motif de libellé, cherché dans la clé de libellé de l'opération (`designates`, `src/lib/commitments.ts` ; en condition de requête, `motifSql`, `src/server/situation.ts` — la seule écriture, que prennent `budget()` et `paidFor`). Le rapprochement de ce qui revient chaque mois ne comparait que des montants : un contrat prélevé en deux fois sous un seul libellé — l'électricité et le gaz d'un fournisseur, 60 et 70 pour une ligne de 130 — n'y trouvait pas sa ligne, l'assistant donnait ses deux séries pour absentes du budget ou rangeait l'une sous l'abonnement d'à côté au même prix, et l'écran ne montrait qu'un des deux prélèvements, pas toujours le même (relevé le 20/12/2026 sur une vraie installation, en inscrivant un contrat d'énergie). **Le motif d'abord, le montant ensuite** (`matchBudget`, `src/lib/recurring.ts`) : une série dont toutes les opérations sont désignées par une ligne (`marks`, que `recurringSeries` garde de ses opérations — une seule qui échappe au motif, ou qu'on ne sait pas lire, et la série ne suit pas le motif) est à cette ligne, quel que soit son montant ; une ligne peut en porter plusieurs ; entre plusieurs lignes au même motif, la série va à celle dont le montant est le plus proche. Une série que son motif a rangée ne se rapproche plus au montant, et une ligne servie par son motif n'y sert plus : c'est ce qui empêche l'abonnement d'à côté de se cacher derrière elle. Les lignes proposées sont les engagements en cours (`isCounted`) : un contrat résilié ne porte rien, même au motif d'une ligne en cours. **Ce qu'une ligne porte se dit, au lieu de conclure « hors budget »** (`lineLoads` : ses séries, leur total, l'écart avec son montant ; `offBudget` : l'écart qui vaut d'être signalé, le seuil du rapprochement au montant et au moins 1) : `get_recurring` rend `matched_by`, `line_series`, `line_total`, `gap` et `budget_gaps`, et l'assistant propose de corriger le montant de la ligne, jamais d'en créer une seconde. Le dernier prélèvement se lit avec son mois (`lastSeen` : le total et le nombre de ses paiements ; le même jour, le plus gros est « le dernier » — la base ne les rend dans aucun ordre), au jour retenu par le foyer (`statDate`, `STAT_DATE_JOIN`), et l'écran Budget dit le mois quand il porte plusieurs paiements (`seenMonth`, `pages/Budget.tsx` : la phrase sur téléphone, le total et « ×2 » avec la phrase en bulle sur ordinateur ; `total` et `count` se lisent avec un repli, pour une réponse gardée par l'appareil). Une façon de plus de désigner les opérations d'un engagement s'écrit dans `designates` et dans `motifSql`, ensemble, avec leur essai — jamais dans une requête écrite à part ; un écran ou un outil de plus qui dit ce qu'un engagement a payé prend ces fonctions. Un engagement reconnu dans les prélèvements ne retrouve que les opérations qui portent son nom : ce qui les lui donne est la ligne suivante |
| La forme d'un prélèvement — ce qu'un engagement relié reconnaît de ses opérations, ou une source de plus qui écrit les libellés autrement | **la forme d'un engagement se cherche dans tout ce que l'opération porte, et cette recherche n'a qu'une règle** (`src/lib/debit-forms.ts`). Un engagement relié à ses prélèvements les reconnaît à la forme de leur libellé (`label_regex`, que `shapeRegex` écrit), et le serveur les nomme d'après lui (`nameDebits`, `src/server/debits.ts`). Or deux sources n'écrivent pas le même libellé pour la même opération : l'une prend la référence du créancier, coupée en mots, l'autre l'intitulé de la banque et garde la référence, d'un bloc, dans une ligne du libellé entier (`bank_label`). Une forme apprise sur l'une ne se lisait plus dans l'autre : le foyer qui changeait de source gardait ses engagements, mais plus aucun prélèvement ne leur revenait — plus de nom, un « Dernier prélèvement » figé, des séries coupées en deux, un calendrier qui attendait ce qui était passé (relevé le 20/12/2026 sur une vraie installation, un mois après un changement de connexion bancaire ; aucun essai ne le voyait). La forme se cherche donc dans le libellé et dans chaque ligne du libellé de la banque, lue comme un libellé l'écrirait (`reading`, `finder`, `lineForms` : la ponctuation en espaces, et une référence d'un bloc coupée là où une lettre suit un chiffre). **La référence passe devant l'intitulé** (`Found`, `strongest`) : l'intitulé nomme le créancier, la référence le contrat — deux prêts dans la même banque, deux impôts du même créancier —, et le montant ne départage qu'ensuite (`pickCommitment`) : un essai qui laisse le montant désigner le bon engagement ne garde pas cette règle. **Une forme faite seulement de nombres ne se cherche pas dans les lignes** (`anchoredForm`) : « onze chiffres » y prendrait le numéro de client de n'importe quel créancier. **Le serveur ne joue lui-même que les formes de la famille que Pécule écrit** (`plainForm` : des signes écrits, des espaces, des suites de chiffres, jamais deux suites sans borne qui se disputent les mêmes signes) : la base borne le temps d'une expression, JavaScript non, et ce champ se saisit à la main — une expression hors de cette famille reste cherchée dans le libellé, par la base, et nulle part ailleurs. Ce qui range ou lit des prélèvements par leur forme prend ces fonctions, jamais la forme du seul libellé : les séries (`groupByForm`, dans `debitSeries` — la forme d'un engagement qui s'y lit, sinon celle du même contrat écrit par l'autre source, sinon la sienne ; la clé d'une série est sa forme et son montant), le calendrier des prélèvements (`monthDebits`, `src/server/flows.ts`), la fiche d'un prélèvement (`debitCommitment`, pour « déjà relié à »). **Un nom venu de la banque ne se remplace pas — sauf celui qui n'est que le créancier de son intitulé** (`headlineNames`, `src/server/bank-labels.ts`) : il ne dit rien de plus que le libellé, et le garder laissait l'engagement sans ses prélèvements. **Ce qu'un engagement a nommé le suit** : créé avec sa forme, il nomme aussitôt (`saveCommitment`) ; renommé ou retiré, le nom qu'il quitte est donné à `nameDebits` (`former`), sans quoi rien ne le distinguerait d'un nom de la banque — les opérations passent à l'engagement qui les reconnaît encore, ou gardent ce nom. Une source de plus qui écrit ses libellés autrement : sa façon s'ajoute à `lineForms` ou à `reading`, avec son essai sur des libellés fictifs — jamais dans une requête écrite à part. Ce qui n'est pas fait : un créancier dont la référence change de forme d'un mois à l'autre (son engagement se retrouve par son motif de libellé, une fois sa forme retirée) ; ce qui revient chaque mois sans engagement se range encore par la forme du seul libellé (`recurringSeries`), et l'alerte d'un montant inhabituel de même |
| Ce que relier un prélèvement à un engagement fait — « Nommer ce prélèvement », `link_debit` —, ou un chemin de plus qui relie | **relier n'a qu'une écriture, et ce qu'elle ferait se calcule avant d'écrire** (`linkDebit`, `linkPlan`, `src/server/debit-link.ts`) : l'écran (`POST /transactions/:id/name-debit`), l'assistant et le serveur MCP (`link_debit`, `src/server/tools/situation.ts`) y passent. La fiche d'un prélèvement faisait apprendre à l'engagement la forme du libellé, quoi que les autres engagements en lisent : deux prêts dans la même banque portent le même intitulé, le premier était reconnu par la référence, et le second, relié sous la forme de l'intitulé, ne passait jamais devant lui — la fiche répondait « 0 prélèvement nommé », zéro aussi quand elle nommait, la reconnaissance étant rejouée avant de compter ; un prélèvement que la banque avait nommé gardait ce nom, relié ou non ; et l'assistant n'avait aucun moyen de rendre ses prélèvements à un engagement dont le « Dernier prélèvement » ne bougeait plus (relevé le 20/12/2026 sur une vraie installation, en relisant un budget par le serveur MCP). **La forme apprise est une règle pure** (`formToLearn`, `src/lib/debit-forms.ts`) : celle de l'engagement s'il reconnaît déjà le prélèvement (« deja » : elle ne change pas) ; sinon celle d'un autre engagement qui se lit dans la référence (« voisin » — jamais celle d'un voisin lu dans le seul intitulé, qui nomme le créancier, pas le contrat) ; sinon celle du libellé (« libelle »). **Ce qui sera nommé est dit par la reconnaissance elle-même, jouée à blanc** (`debitNaming`, `src/server/debits.ts`, avec la forme à l'essai — `trial` ; `nameDebits` ne fait que l'appliquer) — jamais par un second calcul : la confirmation de l'assistant en tire son compte, sa période et son total (les prélèvements des comptes que le membre n'a pas masqués), et **une liaison qui ne tiendrait pas est refusée sans rien écrire** — le prélèvement reviendrait à un autre engagement de même forme, au montant plus proche (`recognizer`) : relier quand même ne durerait que jusqu'à la reconnaissance suivante. Le refus nomme cet engagement si le membre le voit, jamais celui qu'un autre membre garde pour lui, et dit quoi corriger ; il a deux écritures du même fait (`refusal` pour l'écran, `linkRefused` en français pour l'IA). **Le prélèvement désigné lève ce qui retenait son nom** (`given`) : le nom que la banque lui avait donné est remplacé, sur lui et sur ceux que cet engagement reconnaît sous ce même nom — le membre vient de dire à qui ils sont ; un autre nom de la banque reste. Où la forme de chaque engagement se lit dans un débit se demande à `formHits` : une forme écrite à la main, hors de la famille que le serveur joue lui-même (`plainForm`), y est demandée à la base, sans quoi la liaison la remplacerait par celle du libellé. Seul un prélèvement se relie (`natureOf`), l'opération se lit par les comptes du membre et l'engagement par sa vue (`visibleCommitment`) : l'inconnu et le privé d'un autre reçoivent le même refus. « Nouvel engagement » passe par les mêmes fonctions (`commitmentFromDebit`), et ce qu'une écriture d'engagement a nommé est rendu par elle (`writeCommitment`), jamais recompté par une seconde reconnaissance. Un essai de la liaison se méfie de la liaison d'office (`autoLinkCommitments`) : elle relie d'elle-même une série sans engagement à un engagement sans forme d'un montant voisin — un foyer d'essai aux montants égaux se relie tout seul, et le contrôle passe sans rien garder. Ce qui n'est pas fait : un engagement ne garde qu'une forme — celle qu'il portait est remplacée, et ce qu'elle avait nommé garde son nom ; un créancier dont la référence change à chaque prélèvement se retrouve par son motif de libellé |
| Un outil de l'assistant qui retire — un engagement du budget, un document du coffre | **retirer n'a qu'une écriture, celle de l'écran**, que l'outil appelle (`deleteCommitment`, `src/server/situation.ts` ; `deleteDocument`, `src/server/documents.ts` ; `delete_commitment`, `src/server/tools/situation.ts` ; `delete_document`, `src/server/tools/documents.ts`) : l'assistant ne savait que passer un engagement à « non compté » et laisser une copie au coffre, et le dire au membre (relevé le 20/12/2026). Sa confirmation nomme ce qui part et dit ce qui reste — les opérations d'un engagement gardent leur nom et leur catégorie, ce que Pécule a lu dans un document reste dans les écrans (rien ne s'efface en cascade d'un document, sinon son fichier) —, et « Suppression définitive » ; ce que le membre ne voit pas reçoit, avant toute confirmation, le refus d'un inconnu, mot pour mot (un essai compare les deux). Sa description dit quand ne pas s'en servir : un contrat qui s'arrête se note « resilie », une facture se retire par `delete_invoice`, et devant deux documents qui se ressemblent les deux se lisent avant de dire lequel est la copie. Par le serveur MCP l'outil écrit aussitôt : ses consignes le rappellent (`INSTRUCTIONS_BASE`, `src/server/mcp.ts`). Un outil de plus qui retire suit ces quatre points, et le manuel dit le geste là où l'écran le fait déjà |
| Une nature d'engagement du budget, ou ce que l'assistant corrige de ce qu'un engagement dit de lui-même | **les natures d'un engagement n'ont qu'une liste** (`COMMITMENT_TYPE_IDS`, `COMMITMENT_TYPE_LABELS`, `src/lib/commitments.ts`) : l'écran Budget (`COMMITMENT_TYPES`, `src/client/api-situation.ts`), sa route (`commitmentBody`, `src/server/routes/situation.ts`) et les deux outils (`add_commitment`, `update_commitment`) la lisent — une nature de plus s'y ajoute, avec son nom et ses traductions, et nulle part ailleurs ; « budget » est un budget courant : des achats qui reviennent sans contrat ni échéance, à ne pas ranger parmi les abonnements. **L'assistant corrige ce que la fiche de l'écran corrige de ce qu'un engagement dit de lui-même** — son intitulé, sa nature, son groupe — **et ce que seul `add_commitment` posait** — sa catégorie, son fournisseur, son début —, par l'écriture de l'écran (`saveCommitment`) : `update_commitment` ne savait changer que le statut, le montant, les dates, le motif et les notes, et une ligne rangée sous la mauvaise nature — des achats ponctuels notés comme un abonnement — ne se corrigeait par lui qu'en la retirant pour la recréer, ce qui lui faisait perdre sa forme et ses prélèvements (relevé le 21/12/2026 sur une vraie installation, en corrigeant un budget par le serveur MCP ; aucun essai ne le voyait). Ce qui est écrit est une règle pure (`identityPatch` : les seuls champs donnés — un champ absent n'est pas touché —, un texte vide ou fait d'espaces valant « rien »), et **la confirmation montre ces valeurs-là**, avant et après, sous les noms de l'écran — la nature par `typeLabelOf`, jamais par son identifiant, la catégorie par son nom et son code ; une catégorie inconnue est refusée avant d'écrire, et renommer un engagement relié à ses prélèvements dit qu'ils prendront le nouveau nom (`saveCommitment` les renomme : `former`). Le nom d'un groupe tient dans sa colonne (`GROUP_NAME_MAX`), pour la route comme pour les outils : `add_commitment` en admettait quatre-vingts signes pour une colonne de soixante, et répondait « Erreur interne » au-delà. Un champ de plus qui se corrige s'ajoute à `CommitmentIdentity`, à `identityPatch`, à la confirmation de l'outil et à son essai. Ce qui n'est pas fait : le bien rattaché et la visibilité (commun ou privé) d'un engagement ne se corrigent pas par l'assistant, et la fiche de l'écran ne montre ni la catégorie, ni le fournisseur, ni le début |
| Ce avec quoi le « Reste réel » du budget se compare, ou une comparaison de plus | **le reste réel n'a qu'un calcul, et le membre choisit avec quoi il se compare** (`src/lib/real-remainder.ts`, règles pures). Il était calculé sur les trois derniers mois complets : un seul gros paiement y pesait pour un tiers, et le chiffre changeait de signe d'un mois à l'autre sans que rien n'ait changé (remarque de Kevin du 21/12/2026 : « trop fluctuant et pas assez parlant »). Une période (`REMAINDER_PERIODS` : trois mois, douze mois, depuis janvier — en janvier, l'année qui vient de finir —, le mois type, médiane des douze derniers) et des revenus (`REMAINDER_INCOMES` : saisis dans le budget, ou réels — ce qui est entré sur les mêmes mois). **Douze mois et revenus saisis d'origine** (`DEFAULT_REMAINDER`). **Rien n'est écarté du calcul** — décision de Kevin : mettre de côté l'exceptionnel le rendrait invisible, c'est la période qui le pondère. **Une seule lecture** (`budget()`, `src/server/situation.ts`) : vingt-quatre mois complets de `tx_lines` par mois, nature (`lineKind` : un virement qui franchit la vue du membre compte) et poste, par les comptes du membre ; ce que le membre choisit ne change pas la requête, et la réponse porte toutes les comparaisons (`remainder.figures`), les douze mois un à un (`bars`) et le tableau par poste de chaque période (`byPoste`) — l'écran change de comparaison sans rien redemander, l'assistant les lit toutes (`get_budget`). **Un mois ne compte que si l'historique le couvre** (`covered` : la première opération connue au 5 du mois au plus tard) : une moyenne sur des mois vides donnerait un reste flatteur ; la période dit alors le nombre de mois comptés (`months`, `asked`), et « un an plus tôt » ne se dit que si les mêmes mois de l'an d'avant sont tous couverts (`previous` — avec les revenus saisis, ceux d'aujourd'hui : l'écart est celui des dépenses). En moyenne, la dépense est la somme du tableau par poste, au centime ; pour le mois type, le reste est le solde médian des mois, pas la différence des deux médianes — et le tableau par poste, qu'une médiane ne découpe pas, garde ses douze mois (`tablePeriod`), ce que sa note dit. Le choix est un réglage du membre, gardé par le serveur (`app_kv`, « reste:<membre> », dans `MEMBER_KEYS` ; `remainderChoiceOf`, `saveRemainderChoice`, `PUT /api/budget/remainder`, schéma strict), relu champ par champ (`remainderChoice` : une valeur gardée illisible rend le choix d'origine) ; les totaux du budget (`totals.actualMonthly`, `totals.remainingAfterActual`) et `actualByPoste` le suivent. À l'écran, la tuile « Reste réel », la carte `RemainderCard` (`components/RealRemainder.tsx` : les deux `Segmented`, douze places de barres — un historique court garde ses places vides à gauche, le mois le plus récent reste à droite —, le trait du chiffre retenu, les mois hors période estompés, la ligne d'un an plus tôt) et le tableau par poste lisent le même choix ; une réponse gardée par l'appareil avant `remainder` montre ses totaux, sans carte. Un essai qui réécrit une réponse du serveur bloque le service worker (`serviceWorkers: "block"`) : sous WebKit, la réponse qu'il sert n'est pas réécrite, et la page reçoit la vraie (relevé le 21/12/2026). Une comparaison de plus : sa valeur dans `REMAINDER_PERIODS` ou `REMAINDER_INCOMES`, sa règle dans `askedMonths` ou `over`, son libellé et sa bulle dans `periods()` ou `incomes()`, ses mots dans `periodWords`, la description de `get_budget`, l'article du manuel — et son essai. Ce qui n'est pas fait : l'assistant lit toutes les comparaisons mais ne change pas celle du membre |
| Un genre de ligne de « À traiter » | `ATTENTION_KINDS`, à sa place dans l'ordre de ce qui presse, et `ATTENTION_INFO` (`src/lib/attention.ts` : libellé, explication, `urgent` pour le ton de l'alerte, `each` s'il donne une ligne par objet, `admin`, `count` s'il a sa pastille dans le menu) ; sa ligne et son lien dans `factLines`, son texte dans `attentionText` et `groupText` ; son fait dans `attentionFacts` (`src/server/attention.ts` : par les comptes du membre, ou par `(owner_user_id IS NULL OR owner_user_id = ?)`) ; son icône dans `components/Attention.tsx`. L'interrupteur des réglages, le menu de la ligne (plus tard, ne plus signaler) et les outils `get_attention` et `set_attention` le reprennent d'eux-mêmes ; son nom s'ajoute à l'article du manuel (`a-traiter`). La liste se calcule à l'affichage : un genre ne garde rien en base, et ce que le membre coupe n'ôte rien aux écrans — seulement la ligne et la pastille |
| Ce qu'un agenda abonné reçoit de plus, ou un écran qui propose de s'y abonner | le genre d'évènement dans `calendar` (`src/server/ical.ts`) : lu par les comptes du membre (`userAccountsSql`) ou par `(owner_user_id IS NULL OR owner_user_id = ?)`, écrit dans sa langue, sous un identifiant qui ne change pas d'une lecture à l'autre (`expectedUid`) — un agenda qui voit changer un identifiant double l'évènement ; ses règles pures et le texte du flux dans `src/lib/ical.ts` (`feedText`), essayés à côté. Ce qui n'était pas dans le flux d'un abonné n'y entre pas de lui-même : c'est un choix du membre, gardé à part (`app_kv`, « ical:<membre> »), éteint pour qui est déjà abonné (`feedExpected`) et montré dans la fiche (`CalendarSubscribePanel`, `components/CalendarSubscribe.tsx`). Un écran qui montre un calendrier pose `CalendarSubscribeButton` (`look` : sa forme), jamais son propre lien : le lien n'est montré qu'une fois, à sa création, et la fenêtre de l'appli de bureau, qui ne suit pas un lien « webcal », le fait copier (`useShell()`). Ce que l'écran dit d'un agenda tiers ne nomme pas ses menus de mémoire. L'article du manuel (`calendrier-abonnement`) dit ce que l'agenda reçoit |
| Un bloc de l'accueil du téléphone | `HOME_CARDS` (`src/lib/home-layout.ts`) et son contenu dans `blocks` (`pages/Home.tsx`) : le mode construction le déplace, le retire et le propose dans « Ajouter » ; il entre dans un modèle par `HOME_TEMPLATES` — hors de « Vue d'ensemble », un appareil déjà réglé le reçoit retiré (réglage gardé par l'appareil, `src/lib/card-layout.ts`) |
| Une fête ou un thème | `src/lib/seasons.ts`, recopié dans `public/theme-init.js` (un test compare) |
| Une couleur proposée dans Réglages | `ACCENTS` (`src/lib/seasons.ts`), son bloc `[data-accent="…"]`, clair et sombre (`src/styles/index.css`), et son nom dans `public/theme-init.js` (un test compare) |
| Un style (l'allure d'ensemble de l'appli et la forme de son menu) | une ligne dans `STYLES` (`src/lib/styles.ts` : nom, phrase, `nav` — colonne, dock ou en-tête de rubriques —, s'il impose le sombre, si les thèmes de l'année s'y appliquent), son nom dans `public/theme-init.js` (un test compare), sa feuille `src/styles/<style>.css` — tout sous `:root[data-style="<style>"]`, chargée après `index.css` (`src/client/main.tsx`) —, avec la vignette qui le montre (`.style-thumb[data-thumb="<style>"]`) ; sa palette passe les mesures de `src/lib/color-check.test.ts` (lisibilité, vert et rouge distincts pour un daltonien, couleur à distance du vert). Les écrans ne changent pas : ils lisent leurs couleurs dans les variables. Une autre forme de menu : `NavShape`, son composant à côté de `Dock.tsx` et de `Masthead.tsx`, son choix dans `Layout.tsx`, sa maquette dans la présentation (`DeskMock`), ses repères `data-tour` et la place des bulles dans `tourSteps` ; si elle colle quelque chose en haut de la fenêtre, sa hauteur s'ajoute à `--shell-top` |
| Une famille du menu | son groupe dans `NAV` (`src/client/nav.ts`), sa teinte `--fam-<famille>`, claire et sombre, et sa règle `[data-fam="<famille>"]` (`src/styles/index.css`) ; l'essai `src/lib/color-check.test.ts` mesure qu'elle se voit et qu'elle reste à distance du vert et du rouge |
| Une blockchain lue par une adresse publique | son genre et la forme de ses adresses dans `src/lib/crypto-chains.ts` (`WALLET_KINDS`, `detectWallet`), son lecteur dans `src/server/chains/` (lecture seule, services publics écrits dans le code, sans clé), une ligne dans `READERS` (`src/server/crypto.ts`) ; une chaîne compatible Ethereum : une ligne dans `EVM_CHAINS` et ses nœuds dans `RPC` (`src/server/chains/evm.ts`). Les jetons lus se refabriquent par `node scripts/jetons-crypto.mjs` (jamais retouchés à la main) |
| Un exchange crypto relié par une clé en lecture seule | une ligne dans `EXCHANGES` (`src/lib/crypto-exchanges.ts` : nom, champs de la clé, marche à suivre, ce qui est lu), son client dans `src/server/exchanges/` — liste blanche de chemins de lecture, signature vérifiée par un test contre l'exemple de sa documentation (à défaut, contre une empreinte calculée à part), refus d'une clé qui peut faire plus que lire quand l'exchange dit ses droits, `ExchangeError` (`refused` : la clé est en cause ; son texte passe par `tk`, sans point final, et ce que l'exchange répond est cité par `answered`, `src/server/exchanges/http.ts`), ses refus ajoutés à `src/server/refusals.test.ts` — et une ligne dans `READERS` (`src/server/exchanges/index.ts`). La clé ne figure jamais dans une erreur, un journal ou une réponse |
| Une appli crypto suivie par ses exports | une ligne dans `FILE_APPS` (`src/lib/crypto-files.ts` : nom, format du fichier, marche à suivre, ce qui est lu), son lecteur pur à côté — un mouvement signé par ligne, une clé qui distingue chaque ligne, les genres de ligne inconnus rendus dans `unknown` plutôt que devinés —, essayé sur des lignes fictives, et une ligne dans `FILE_READERS` (`src/server/crypto.ts`) ; un classeur Excel se lit par `readXlsxRows` (`src/server/xlsx.ts`), sans paquet. Sa marque : une ligne dans `src/lib/brands.ts` |
| Un genre de mouvement du journal crypto | `EVENT_KINDS` et `EVENT_KIND_INFO` (`src/lib/crypto-events.ts` : libellé et explication, traduits) ; la correspondance avec les lignes d'un export dans `moveEventKind` (`src/lib/crypto-files.ts`) |
| Une plateforme crypto reconnue dans un libellé bancaire | une ligne dans `CRYPTO_PLATFORMS` (`src/lib/crypto-moves.ts`) : son nom, et les mots qui la désignent sur un relevé — sa marque, la société qui encaisse pour elle ; elle se propose alors au journal, jamais sans le membre |
| Le registre d'un exchange (date, cours et frais exacts d'un achat ou d'une vente) | son lecteur dans `src/server/exchanges/` — un seul chemin de lecture de plus sur la liste blanche, écritures rendues en `LedgerEntry` (`src/lib/crypto-ledger.ts`), `null` quand la clé n'en a pas le droit, essayé contre l'exemple de sa documentation — et une ligne dans `HISTORY` (`src/server/exchanges/index.ts`) ; le droit à cocher se dit dans son guide (`EXCHANGES`) |
| Une devise (cotée par la BCE) ou un pays | `CURRENCIES` (`src/lib/currencies.ts`), `COUNTRIES` (`src/lib/countries.ts`) |
| Un article du manuel | `src/lib/manual/<thème>.ts` : identifiant, titre, résumé, blocs, écrans à ouvrir, mots de recherche ; l'assistant et la recherche le trouvent seuls |
| Une étape de la présentation de bienvenue | `WELCOME_STEPS` et ses règles (`src/lib/onboarding.ts`), son contenu et son illustration dans `body` et `art` (`pages/Onboarding.tsx`, `components/WelcomeArt.tsx`), sa place sur téléphone dans `ART_PHONE`, son nom dans `stepName` et ce que l'assistant en apprend quand une question lui est posée depuis elle dans `WELCOME_STEP_NOTES` (`src/lib/step-context.ts` : l'écran n'envoie que la référence de l'étape, le serveur écrit le contexte) ; la présentation ne dépend jamais de l'IA — ce qui s'appuie sur elle ne se montre qu'une fois branchée (`useAiReady`) ; un temps du guide « Relier ta banque » : `BANK_GUIDE_STEPS` et `components/BankGuide.tsx` (le guide ne se fie qu'à ce que le serveur sait lire, et à ce que le membre dit avoir fait chez Enable Banking) ; **ce que la présentation écrit dans l'adresse hors d'un geste se garde** : un navigateur limite le nombre de changements d'adresse qu'une page fait sans se recharger, puis lève une erreur — levée dans l'effet qui note l'étape dans l'adresse, elle démontait l'écran entier, bouton de sortie compris (relevé le 23/12/2026 dans la fenêtre de l'appli pour Linux sous Wayland, par l'essai qui épuise cette limite : l'effet est passé juste après). L'étape est aussi gardée sur l'appareil (`keepStep`) : une adresse refusée ne perd rien. La sortie, elle, passe par `passage`, qui va à l'écran suivant par un chargement de page. Un essai qui refuse les changements d'adresse ne refuse que ceux qui portent une adresse : le routeur note son rang dans l'historique à sa création, sans adresse, et le refuser là ne montre qu'une page vide |
| Une étape de la visite guidée | son identifiant et sa place dans `tourSteps` (`src/lib/tour.ts`), son repère `data-tour` dans la coquille (`components/Layout.tsx`, `MobileShell.tsx` : un test vérifie qu'il existe), son titre et son texte dans `words` (`components/Tour.tsx`) ; la visite ne fait que montrer : elle n'écrit rien et rend l'écran d'où l'on est parti |
| Une option de la mise à jour | `scripts/maj.mjs` (Node seul, sans dépendance) et `docs/guide/mise-a-jour.md` |
| Une commande de l'installation | `scripts/<nom>.mjs` (Node seul, `--help`, `--json`) ; pour qu'elle existe avec Docker et dans l'archive : la ligne `COPY` du `Dockerfile` et `SCRIPTS` de `scripts/paquet.mjs` |
| Une pièce de l'appli de bureau (Node, MySQL) ou sa version | `bureau/pieces.json`, pour chaque système (`darwin-arm64`, `win32-x64`, `linux-x64`) et à la même version sur tous (un test compare) : adresse chez l'éditeur, empreinte SHA-256 du fichier, fichiers gardés, programme que la fabrication lance pour le contrôler ; puis `node bureau/fabriquer.mjs` et les essais de `bureau/essais/`. Sous Windows, ce que MySQL attend de Microsoft reste égal à `VC_RUNTIME` (`src/lib/desktop.ts`) : la fabrication s'arrête sinon. Sous Linux, `bibliotheques` nomme le dossier où le programme cherche les siennes — la fabrication n'en garde que celles qu'il charge, lues dans les fichiers — et `jointes` celles qu'il attend du système et que l'appli porte : un paquet de Debian par bibliothèque, à son adresse chez Debian, épinglé par son empreinte, avec le fichier à prendre, le nom sous lequel le programme le demande (`sous`), sa notice, sa licence — elle doit permettre de la redistribuer — et l'adresse de ses sources ; `LICENCES.txt` les reprend. La fabrication s'arrête si un programme cherche encore autre chose hors de l'appli, ou exige une bibliothèque C plus récente que `LINUX_GLIBC` : une version de MySQL qui en demande une de plus se voit là, pas chez quelqu'un |
| Un outil de la fabrication de l'AppImage (son lanceur, `AppRun`, `linuxdeploy`) ou sa version | `bureau/outils.json`, sous `linux-x64` : son adresse chez qui le publie — une version nommée, jamais « continuous » ni « latest » —, l'empreinte SHA-256 du fichier, et le nom sous lequel l'outil de Tauri le cherche dans son cache (`sous` : lu dans les sources de l'outil, à l'étiquette de sa version — une version de `@tauri-apps/cli` peut le changer, et la fabrication s'arrête alors sur ce qu'il a téléchargé de lui-même) ; pour le lanceur, sa taille (`octets`) : l'image de l'appli commence là, et la fabrication le relit dans le fichier écrit. Un test contrôle la forme de chaque ligne. Puis une fabrication, et les essais du fichier sur les machines du flux (branche `bureau/…`) — et, le temps de ce contrôle, sur celle du plus ancien système visé, `ubuntu-22.04`, tant que GitHub la garde : sa ligne se remet à la matrice des essais sur la branche, elle n'y est plus à chaque version |
| Ce que l'AppImage attend du système, ou garde de GStreamer | `LINUX_SYSTEM_LIBS` (`src/lib/desktop.ts`) : la fabrication s'arrête si ce que les programmes de l'AppImage demandent hors d'elle n'est pas cette liste, et dit laquelle est de plus ou de moins — une bibliothèque n'y entre que si tout bureau l'installe et qu'une appli ne doit pas l'apporter (ce qui dessine, les polices, le son) ; sinon elle se porte. Ce que la fenêtre ouvre sans le déclarer : `LINUX_GRAPHICS` et `GRAPHIQUES` (`bureau/src-tauri/src/appimage.rs` ; un test compare), avec les paquets qui le fournissent dans `graphicsMissing`. Un greffon de GStreamer : `APPIMAGE_GSTREAMER`, et le paquet d'Ubuntu qui le porte dans l'outillage du conteneur (`bureau-linux.yml`) — la fabrication s'arrête s'il manque à la machine, et sa notice suit d'elle-même |
| Une version de la bibliothèque de l'appli de bureau (les paquets Rust de Tauri : `tauri`, `wry`, `tao`, `muda`, `tray-icon`, `ksni`) | `bureau/src-tauri/Cargo.lock`. Dependabot l'annonce par une seule demande de fusion par mois, tous paquets confondus (`.github/dependabot.yml` : ce que `Cargo.toml` demande, et la famille de la bibliothèque que seul le verrou nomme). C'est un rappel, pas une montée prête à fusionner : ses contrôles ne compilent pas la coque — les flux de l'appli de bureau ne se jouent que sur une branche `bureau/…` —, et la montée se fait à la main, par ce qui suit ; elle faite, la demande se referme d'elle-même. `cargo update` en nommant toute la famille — `tauri` et `tauri-build` seuls ne déverrouillent rien —, et le verrou ne bouge que de ce qu'on nomme. Les paquets par lesquels la coque parle elle-même au système (`windows`, `webview2-com`, `objc2-…`, `png`, `gtk`, `webkit2gtk`) restent ceux que la bibliothèque prend, aux mêmes versions : une montée qui les change se porte dans `Cargo.toml` du même geste — Dependabot n'en propose donc que les correctifs, jamais une série nouvelle (`ignore`), et un paquet de plus pris ainsi s'y ajoute. Avant tout essai, les sources des deux versions se comparent (le registre de Cargo les garde côte à côte) contre ce que la coque fait à la main, hors de la bibliothèque : ce qu'elle lit des menus tels que le système les tient (`recette.rs`, `dock.rs`), les réglages et les écoutes posés à même WebView2 (`sans_touches_de_navigateur`, `sans_fenetre_de_plus`, `sans_demande_refusee`), les éléments tout faits du menu « Édition », l'icône de la zone de notification (`zone.rs` — sous Linux, l'objet qu'elle publie sur le bus de session par le paquet `ksni`, que seul le verrou nomme : son nom sur le bus, ce qu'un hôte y lit, sa façon de s'annoncer de nouveau au veilleur qui revient, tout ce que l'essai « icône du bureau » contrôle), et le magasin à part d'une fenêtre (`a_part`) — un réglage que la bibliothèque renomme peut garder son sens sur un système et en changer sur l'autre : `profile_identifier`, sur Mac le magasin de toujours, ferait sous Windows un profil ailleurs que le dossier où la fenêtre de la banque range ses témoins. Puis `cargo test`, les essais de la fenêtre sur Mac et sur un PC, ceux de l'installateur, et une branche `bureau/…` ; la version publiée, une appli de la version d'avant se met à jour vers elle par son bouton, foyer et session gardés. Une montée change aussi le rythme de la boucle de la fenêtre : un essai qui gagnait une course de peu peut la perdre. Un échec nouveau se rejoue donc plusieurs fois, et contre la coque d'avant compilée à part (les trois fichiers repris de `main`, `CARGO_TARGET_DIR` à lui), avant d'être dit de la bibliothèque — à la 2.13, les deux échecs apparus étaient deux courses d'avant elle (l'interrupteur de l'ouverture de session touché avant que la coque l'ait écrit ; « Réessayer » touché pendant l'arrêt du superviseur) |
| Une chose que l'écran demande à la fenêtre de l'appli de bureau | son nom dans `shellAction` (`src/client/desktop.ts`, gardé par `useShell()` — et par `shellAtLeast` : l'appli se met à jour à son rythme, une demande nouvelle ne se propose qu'à une fenêtre qui la connaît), son traitement sous « pecule-action » dans `naviguer_principale` (`bureau/src-tauri/src/main.rs` : seulement venue d'une page de Pécule, valeurs contrôlées), son essai dans `bureau/essais/fenetre.mjs` ; la page n'apprend rien de la fenêtre, sinon ce que celle-ci écrit sur elle (`data-pecule-zoom`, `data-pecule-notifications`) et le geste qu'un élément de son menu lui demande (l'évènement `pecule-menu`, qui ne porte qu'un nom de geste ou un chemin de Pécule). `shellAction` est une navigation que la coque refuse : elle ne vaut que pour le geste de la personne (un bouton, un choix). **Ce qui se dit sans elle** — au montage d'un écran, à l'arrivée d'une donnée, au retour d'une demande que la coque a fait jouer à la page — **ne part jamais par une navigation** : même refusée, elle chasse celle que la fenêtre a en cours, sur Mac comme sous Windows, et un chargement de page demandé au même instant ne mène nulle part (relevé le 05/12/2026 dans la fenêtre du Mac : la liste des écrans du foyer, dite ainsi au montage de la coquille, a fait échouer la publication de la 1.105.0). La page demande une fenêtre à cette adresse (`shellNote`, `window.open` ; à une fenêtre d'avant `SHELL_NOTE_SINCE`, la navigation d'avant), que la coque lit et refuse sans rien toucher : son nom s'ajoute à ce qu'elle lit ainsi (`dit_sans_geste`, `main.rs`), la coque le note (« dit »), et son essai demande une page dans le même tour (`saidWhileLeaving`, `fenetre.mjs`) |
| Une chose que l'appli de bureau fait hors de sa fenêtre (la pastille de son icône, son ouverture avec la session) | ce que la coque sait faire, elle l'écrit sur la page de Pécule (`data-pecule-pastille`, `data-pecule-ouverture`, par `dire_a_la_page`) : l'écran ne le propose que là — jamais d'après le système (`shellOnWindows()` ne choisit que les mots) —, dans Réglages → Cet appareil (`ShellComfortSetting`, `pages/Settings.tsx`). Ce que la page dit sans geste part par `shellNote` : la pastille ne porte qu'un nombre, celui des lignes de « À traiter » (`useShellBadge`, `src/client/shellBadge.ts` ; règles pures `badgeCount`, `badgeStale` ; côté coque `apparence::pastille`), et c'est la coque qui donne le rythme auquel la page relit sa liste (`chaque_minute`) — un minuteur de la page est ralenti par le système dès que la fenêtre n'est plus à l'écran ; une page qui arrive la relit toujours, même gardée à l'instant sur l'appareil (« ouverture instantanée » : sans cela, la fenêtre rechargée redit le nombre d'avant). Ce que le système tient lui-même ne se garde pas dans `fenetre.json` : pour l'ouverture avec la session (`bureau/src-tauri/src/ouverture.rs`), la coque écrit ce que le système répond, à chaque page et à chaque retour devant la fenêtre, et l'interrupteur montre cette réponse, jamais le geste qu'on vient de faire. En recette, le registre du système est joué : un essai n'y inscrit l'appli pour de bon que sur une machine jetable, à qui on le dit (`fenetre.mjs --ouverture-reelle` ; sous Windows, où seule l'appli installée s'inscrit, `installateur.mjs`) — jamais sur l'ordinateur de quelqu'un ; sous Linux, où seule l'appli lancée depuis son fichier s'inscrit, c'est l'essai du fichier qui le fait, dans un compte à lui (`appimage.mjs`). Sous Windows, ce que le système ne sait pas montrer d'un mot se dessine par une règle pure, essayée sur Mac : la pastille est une icône posée sur le bouton de la barre des tâches (`apparence::points_de_pastille` — et `cargo test regarder_les_pastilles -- --ignored` l'écrit en image, pour la regarder avant de la changer), redonnée chaque minute et au retour de la fenêtre puisque Windows l'oublie avec le bouton, et portée par l'icône de la zone de notification, d'un point, quand la fenêtre est fermée (`zone::suivre`) ; la barre des tâches ne rend pas ce qu'elle montre : la recette dit ce que la coque lui a donné et ce que Windows a répondu, jamais plus. L'ouverture avec la session y est une commande au registre du compte (`ouverture.rs`, module `systeme` de Windows), qui porte `PAR_LA_SESSION` — lancée ainsi, l'appli gardée ouverte, fenêtre fermée, ne montre pas sa fenêtre (`zone::discrete`) — ; ce que l'appli inscrit auprès de Windows, son désinstallateur le retire (`accroches.nsh` ; un test compare les noms), et `peculeFound` le compte parmi ce qu'un compte porte de Pécule. Sous Linux, l'entrée de l'appli au menu des applications suit ce chemin : la coque écrit sur la page où en est le compte (`data-pecule-inscription`), l'interrupteur le montre (`useShellMenuEntry`), et ce qu'elle a inscrit se retire par lui ou par « --desinscrire » (« L'AppImage s'inscrit elle-même dans le compte », plus haut). La pastille et l'ouverture avec la session y suivent ce chemin aussi, l'une dite au lanceur du bureau, l'autre par une entrée de session du compte (« Sous Linux, ce que l'appli fait hors de sa fenêtre… », plus haut) ; et « Garder Pécule ouvert, fenêtre fermée », que la coque n'écrit sur la page (`data-pecule-fermeture`) que devant un hôte d'icônes, et qu'elle en retire quand il s'en va (« Sous Linux, Pécule ne reste ouvert, fenêtre fermée… », plus haut) |
| Un élément du menu de l'appli de bureau | son texte dans `SHELL_TEXTS` (`src/lib/desktop-texts.ts`), l'élément dans `menu`, dans le menu où macOS range ce genre de geste, et son geste dans `action_menu` (`bureau/src-tauri/src/main.rs`), son essai dans `bureau/essais/fenetre.mjs` (la recette lit la barre telle que macOS la tient, `{ barre: true }`, et frappe le raccourci d'un élément par la touche qui l'écrit sur le clavier de la machine, `{ frappe: [menu, élément] }`). Un geste qui est à l'écran — ouvrir un écran, la recherche, l'assistant — ne donne aucune API à la page : son nom dans `SHELL_MENU_COMMANDS` (`src/lib/desktop.ts`) et dans `A_LA_PAGE` (`bureau/src-tauri/src/menus.rs` : ce qui se grise hors d'une page de Pécule, ce que la coque fait jouer à la page), et le composant qui sait le faire le retient par `useShellMenu` (`src/client/shellMenu.ts`), sans recharger la page ; personne ne le retient, un écran s'ouvre par son adresse et un geste reste sans effet. Un raccourci que la page écoute déjà n'est qu'annoncé par le menu : elle reçoit la touche d'abord, et la retient (`preventDefault`) — sans quoi le geste jouerait deux fois ; son essai le frappe et lit au journal de la coque que le menu ne l'a pas rejoué. Un écran du menu « Aller » : sa ligne dans `SHELL_SCREENS`, à sa place dans l'ordre de `NAV`, puis `pnpm exec tsx scripts/bureau-textes.ts` (`ecrans.json`) ; un écran facultatif n'y porte pas de raccourci, il se retrouverait grisé. Un geste ajouté au menu après la 1.106.1, ou qui dépend du foyer, s'ajoute aussi à `SHELL_MENU_NAMED` et à `QUE_LA_PAGE_NOMME` : la page le nomme quand elle sait le faire (`shellMenuGestures`, d'après ce qu'elle lit du foyer), la coque le grise sinon — son essai le contrôle grisé, puis offert sans recharger la page. Son jumeau dans le menu du Dock : une ligne dans `menus::du_dock` ; la recette lit ce menu là où macOS le demande et y choisit un élément par son rang (`{ "menu-dock": true }`, `{ "menu-dock": 3 }`). Sous Windows, cette ligne entre d'elle-même dans le menu de l'icône de la zone de notification (`zone.rs`) et dans la liste de raccourcis de la barre des tâches (`liste.rs`) : les essais qui les lisent en nomment chaque élément (`fenetre.mjs`), et ce qui s'y ajoute doit pouvoir se jouer appli fermée — une tâche de la liste la lance. Sous Linux, elle entre de même dans les gestes de l'entrée de l'appli au menu des applications (`liste::gestes`), avec son titre dans chaque langue de la coque : l'essai du fichier les nomme un à un (`GESTURES`, `appimage.mjs`) — et dans le menu de l'icône de Pécule resté ouvert, fenêtre fermée (`zone.rs`), que l'essai de la fenêtre lit sur le bus de session, comme un hôte d'icônes le lit (scénario « icône du bureau »). Sous Windows, l'élément se range aussi dans `menus::barre_de_fenetre` (`menus.rs`), dans le menu où Windows range ce genre de geste, sous le même identifiant ; son raccourci, s'il en a un, est joué par la coque — ou laissé à la page, par `ECOUTES_PAR_LA_PAGE`, si elle l'écoute déjà —, et son essai le frappe au clavier de la machine là où il y en a un (`windowsKeys`, `fenetre.mjs`) |
| Ce que l'appli de bureau imprime (« Imprimer… », ⌘P) | l'écran où l'on est, et lui seul, rangé pour la feuille. La coque prévient la page un instant avant d'imprimer (`pecule-impression`, `bureau/src-tauri/src/impression.rs` : la place que la feuille laisse, en points) ; la page prend l'allure du papier (`data-paper`, `--paper`, `src/client/print.ts` ; règles pures `src/lib/print.ts`) — thème clair, style d'origine, ni menu ni barre ni assistant —, ce qui se mesure à l'écran se mesure de nouveau, et c'est cet écran-là que l'impression lit ; puis elle rend son allure (`afterprint`, que la coque joue elle-même si l'impression n'a pas pu partir). **Une règle d'impression s'écrit sous `:root[data-paper]`** (`src/styles/impression.css`), jamais sous `@media print` seul (un test le refuse) : rien ne se mesure de nouveau pendant une impression, l'écran et la feuille sont donc rangés par les mêmes règles. La page prend exactement la largeur que WebKit donne à une impression (`paperSheet` : un quart de plus que ce que la feuille laisse, 638 points pour une A4 debout) — plus large, elle est bien réduite à la feuille mais ses coupures tombent au milieu des lignes (relevé le 06/12/2026). WebKit ne coupe ni une grille ni une rangée souple d'une feuille à l'autre : un bloc haut qui empile ses éléments un à un devient une suite de blocs (`data-paper-flow`, règle `stacksOneByOne`), ce qui tient sur une feuille y reste d'une pièce (`data-paper-whole`, règle `tallBlock`), et un écran dont la grille pose côte à côte ce qui doit s'empiler sur le papier a sa règle dans `impression.css` (le tableau de bord, `.dash-grid`). Une couleur en transition s'imprime telle que l'impression la trouve : l'allure du papier coupe transitions et animations. L'impression d'un navigateur, qui ne prévient pas la page, n'est pas touchée. La feuille dite à la page est celle que le système propose avant le dialogue : le sens qu'on y choisit ensuite, la page ne l'apprend pas — l'écran s'imprime à la même largeur, centré, sans s'élargir (relevé le 06/12/2026 ; l'essai le rejoue, `"couchee": true`). Essai : la recette écrit le PDF sans dialogue (`{ "imprimer": fichier }`, `printed`, `bureau/essais/fenetre.mjs`) ; en recette, « Imprimer… » du menu ne fait que noter le geste — le dialogue du système ne s'ouvre jamais pour un essai. Ce qui est posé par-dessus l'écran ne s'imprime pas — une fiche, une bulle, et un message de l'appli resté là (« Tout est à jour »), qui vit à la racine : il s'imprimait sur le titre de l'écran (relevé le 09/12/2026 ; l'essai imprime avec un message à l'écran). Sous Windows, la fenêtre n'apprend la feuille que dans son dialogue, une fois ouvert : elle n'en dit rien à la page, qui prend celle d'une feuille A4 debout (`paperSheet(null)`) ; le dialogue est celui de WebView2, que la page ouvre elle-même une fois rangée (`window.print()`), et l'essai écrit le PDF par WebView2 (`PrintToPdf`, sur cette feuille-là). Ce dialogue écrirait sur chaque feuille la date, le titre et l'adresse de la page, comme un navigateur : le temps de l'impression, la page réclame les bords de la feuille (`data-paper-dialog`, `@page dialogue`, `src/styles/impression.css` : les marges de l'appli, une boîte de marge vide en haut et en bas) — pour cette fenêtre seule, l'impression du Mac et celle d'un navigateur n'en savent rien. Sur une machine à lui seul, l'essai ouvre aussi le vrai dialogue, une fois, et le referme (`{ "imprimer-dialogue": true }`, `printDialog`) |
| Un document déposé d'où qu'on soit (glissé sur la fenêtre, remis à l'appli de bureau, « Déposer un document… ») | il va au Coffre, et c'est le Coffre qui le prend. **Une seule écoute de la fenêtre** (`components/DropAnywhere.tsx`, dans la coquille), en phase de remontée : elle ne prend que ce qu'aucune zone de l'écran n'a retenu (`dropGoesTo`, `src/lib/deposit.ts`) — l'assistant garde ses pièces jointes, le guide de la banque sa clé ; une zone qui prend des fichiers retient `dragover` et `drop` (`preventDefault`), sans quoi son fichier partirait aussi au Coffre. Les fichiers sont remis (`handOver`, `src/client/deposit.ts`) à la liste du Coffre (`useHandedOver`, dans `useDeposit`), que la coquille ouvre si l'on n'y est pas (`atVaultList` : un lot qu'on relit en a pris la place), sous des chemins tous différents (`uniquePaths`) ; un écran qui a sa zone de dépôt le dit (`useDropZone`) : elle s'allume à la place du voile. Un dépôt ne se lit que pendant son évènement : tout ce qu'il porte se relève avant la première attente, et une entrée qui ne se lit pas — un fichier sans chemin, glissé depuis une autre appli — ne fait pas perdre le reste (`droppedFiles`). **Dans l'appli de bureau, la coque ne retient pas le glisser** (`disable_drag_drop_handler`, `main.rs`) : la bibliothèque, laissée faire, le garde pour l'appli et la page n'en voit rien — ni la zone du Coffre, ni l'assistant (mesuré le 06/12/2026 dans la fenêtre du Mac). **Un fichier que le système fait ouvrir à l'appli — glissé sur son icône du Dock — n'est que déposé** (`bureau/src-tauri/src/depot.rs`) : rien du fichier ne passe par la coque, et la page ne reçoit aucune API. La coque demande à la page le geste de « Déposer un document… » (`depot`, que la page nomme), la page ouvre son propre choix de fichiers, et la coque répond à la question que WebKit pose alors à l'appli par les fichiers remis — une fois, et seulement si c'est le geste qu'elle vient de demander (`reponse`) ; sinon le panneau du système, comme toujours. Elle n'attend qu'une page qui écoute (`la_page_ecoute`, `la_page_part` : ce qu'elle a retenu d'une page d'avant ne le dit pas), trois minutes au plus. Un dossier remis ainsi arrive par ses fichiers, sans ses sous-dossiers (un choix de fichiers n'en porte pas) ; glissé sur la fenêtre, il les garde. L'`Info.plist` déclare ce qui se dépose sur l'icône (`CFBundleDocumentTypes` : les types de `IMPORT_EXTENSIONS` et un dossier, sous `LSHandlerRank` « None » — Pécule ne devient l'appli d'aucun fichier ; un test compare, la fabrication le relit dans l'appli fabriquée). Essais : `{ "deposer": [...] }` et `{ "glisser": [...] }` de la recette (`deposits`, `bureau/essais/fenetre.mjs`) — le second joue un glisser du système sans la souris (`glisser.rs`, pour la recette seulement : un faux glisser qui porte de vrais fichiers, sur un presse-papiers à lui) ; en recette, le choix de fichiers du système ne s'ouvre jamais, la question de la page est notée (`choix-de-fichiers`) — sauf sur une machine jetable, à qui on le dit (`fenetre.mjs --panneau-reel`) : une question y va pour de bon jusqu'au panneau, que la coque referme comme par « Annuler ». C'est le chemin de tout choix de fichiers de l'appli, puisque la coque est passée devant : elle note à la pose qu'elle a gardé derrière elle la réponse de la bibliothèque (`panneau`), et l'essai le lit sur toute machine. **Aucun verrou n'est tenu pendant qu'on interroge une fenêtre** : hors du fil principal, ce qu'une fenêtre dit d'elle — son adresse (`url()`, donc `fenetre_sur_pecule`), sa taille — est demandé au fil principal, qui ne répond pas s'il attend lui-même ce verrou. La 1.110.0 se figeait ainsi, lancée par un fichier lâché sur son icône : le dépôt était remis à la première page au moment où le menu se réglait sur le foyer — `la_page_sait` interrogeait la fenêtre sous `coque.sans`, que `regler_le_menu` attendait sur le fil principal (pile relevée le 06/12/2026 dans la fenêtre du Mac). La question se pose d'abord, le verrou se prend ensuite (`la_page_sait`, `proposer`) ; l'essai « lancée par un dépôt » (`fenetre.mjs`) remet un fichier à l'appli avant sa première page, comme macOS le fait d'une appli fermée. Plus largement, **un verrou de la coque ne couvre que la lecture ou l'écriture de ce qu'il garde** — jamais un appel qui en prend un autre : deux fils qui les prennent dans l'ordre inverse s'attendent sans fin. Et un verrou pris dans la condition d'un « if let » ou d'un « match » est tenu jusqu'au bout du bloc (édition 2021 de Rust) : la valeur se sort d'abord dans une variable (`let dossier = coque.dossier.lock().unwrap().clone();`), comme pour « inscrit », où le verrou du dossier était tenu pendant que `file_neuve` attendait celui des notifications montrées, qu'une relève tient en attendant celui du dossier (`recues`, `consigner`) **Sous Windows**, la coque ne passe pas devant le choix de fichiers de WebView2, qu'un navigateur n'ouvre que sur le geste d'une personne : un geste du menu qui ouvre le choix de fichiers s'inscrit dans `PAR_UN_GESTE` (`menus.rs`) et lui est demandé comme un geste (`jouer_comme_un_geste`, `main.rs` : `Runtime.evaluate`, `userGesture`) — sans compter sur ce que WebView2 laisse passer (relevé le 06/12/2026 : il l'ouvre aussi pour un script joué tel quel, ce que rien ne documente). En recette, cette demande est notée (`choix-de-fichiers`) et n'est pas jouée — aucun dialogue ne s'ouvre sur l'écran de quelqu'un —, sauf armée par l'essai sur une machine à lui (`REAL_KEYS`, `{ "panneau-reel": true }`), où il referme le dialogue par « Échap ». Le fichier tiré pour de vrai sur la page y est la demande `{ "tirer": … }` de la recette (`DoDragDrop`). Des fichiers remis à l'appli y arrivent par la ligne de commande d'un lancement — glissés sur son raccourci, ou qu'on lui fait ouvrir (`fichiers_portes`, `porte`, `instance.rs` : des chemins entiers de choses qui existent ; une option qui porte une valeur s'ajoute à `AVEC_VALEUR`, un test compare ; **un lancement qui porte une adresse « pecule:// » ne remet aucun fichier** — n'importe quel site peut en faire ouvrir une). Le premier programme les garde, un second les passe à la fenêtre ouverte (`Message::Depot`) et s'arrête. La coque ne répond pas au choix de fichiers de la page : elle donne les fichiers au champ de dépôt de la page, qui porte un repère (`data-shell="depot"`, `components/Layout.tsx`), par le protocole de mise au point de WebView2 (`remettre_au_champ_de_depot`, `main.rs` : `DOM.setFileInputFiles`), sans dialogue — la page ne reçoit toujours aucune API, elle les lit comme ceux qu'on y aurait choisis ; sans ce champ (un Pécule en ligne d'avant lui), elle ouvre son choix de fichiers. Essai : « fichiers remis à l'appli » (`fenetre.mjs`), par de vrais lancements du programme, sans rien frapper ni cliquer. **Sous Linux**, la coque répond au choix de fichiers d'une page comme sur Mac (`run-file-chooser`, `depot::pour_les_pages` : « Déposer un document… », les fichiers remis ; en recette la question est notée, et le vrai panneau ne s'ouvre que sur une machine à l'essai — `fenetre.mjs --dialogue-reel` —, où la coque le referme). Des fichiers qu'on fait ouvrir à l'appli y arrivent par la ligne de commande d'un lancement, comme sous Windows (`porte`, `Message::Depot` — et jamais d'un lancement qui porte une adresse « pecule:// ») : le premier programme les garde, un second les passe à la fenêtre ouverte et s'arrête, et la coque les remet à la page par ce même geste. Le glisser, lui, n'arrive plus à la page (« La fenêtre sous Linux », plus haut) : la coque écrit sur la page que la fenêtre tient des fichiers (`data-pecule-glisser`, évènement `pecule-glisser` — ni noms ni nombre), et **toute zone qui prend un fichier glissé le réclame aussi quand c'est la fenêtre qui le tient** : à son survol, `shellHoldsFiles()` puis `claimDrop(…)` (`src/client/deposit.ts`), à côté de son `preventDefault` — un test lit chaque fichier de l'écran qui écoute un dépôt et refuse celui qui ne le fait pas : sa zone ne recevrait rien, et son fichier partirait au Coffre. Ce qu'aucune zone ne réclame va au Coffre (`useDropLastResort`, `DropAnywhere.tsx`). La page ne reçoit toujours aucune API : au lâcher, la coque lui dit le chemin de chaque fichier depuis ce qui a été lâché (`pecule-lacher` ; règle pure `chemins_dits`, `depot.rs`), la page demande les fichiers par un choix de fichiers à elle, et la coque y répond par eux, une fois (`lache::reponse`) — un dossier garde ses sous-dossiers, et la page ne retient les chemins dits que s'ils nomment bien les fichiers reçus (`heldPicked`, `src/lib/deposit.ts`). Une page qui ne demande rien dans la seconde et demie — un Pécule en ligne plus ancien que l'appli — les reçoit au Coffre par le geste « Déposer un document… », sans leurs sous-dossiers. Essai : le `{ "glisser": … }` de la recette y est un vrai glisser de GTK, parti d'une fenêtre de la coque (`glisser.rs`) — sous X11, et sur une machine à l'essai seulement (`DRAGS`), parce que GTK tient la souris de la session le temps d'un glisser. GDK garde en file un mouvement de souris fabriqué jusqu'à l'image suivante de sa fenêtre, ou jusqu'à l'évènement qui le suit : chaque mouvement remis y est suivi d'un évènement vide, sans quoi le glisser a un temps de retard — le fichier « ressorti » était lâché sur la page (relevé le 09/12/2026) |
| Le guide de l'appli de bureau, ou celui d'un système de plus | `docs/guide/appli-<système>.md`, un par système, tous écrits sur un seul plan (`GUIDE_SECTIONS`, `src/lib/desktop-guide.ts`) : la même fiche en tête (`GUIDE_FACTS`), les mêmes sections dans le même ordre sous les mêmes titres, et sous « Au quotidien » les mêmes sous-sections. Aucun titre ne nomme un système : les ancres sont les mêmes d'un guide à l'autre. **Chaque guide se lit seul** — qui a un PC n'a pas à ouvrir le guide du Mac pour comprendre le sien : un guide ne renvoie pas à celui d'un autre système et ne le nomme pas (`GUIDE_SYSTEMS`, `words`), jamais une section « ce qui diffère de… » ni un « comme sur… ». Ce qui vaut pour tous s'écrit donc dans chacun, dans les mots de son système, et ce qui change pour tous se reporte dans chacun, dans le même commit ; ce qui est propre à un système a sa place dans la section du plan qui en parle, au besoin dans une sous-section à lui (hors de « Au quotidien », elles sont libres). Un système de plus : sa ligne dans `GUIDE_SYSTEMS`, puis son guide, parti du squelette que rend `guideSkeleton` — chaque section y est suivie de ce qu'elle doit dire. Un test lit chaque guide (`guideGaps` : titre, fiche, sections, renvois, mots d'un autre système) et suit ses liens |
| L'article du manuel sur l'appli de bureau, ou celui d'un système de plus | `src/lib/manual/appli-bureau.ts` : un article par système (`appli-<système>`), tous écrits d'après un seul plan — `DESKTOP_POINTS`, chaque point avec sa forme (paragraphe, élément de la liste, encadré) et ce qu'il doit dire. Les textes d'un système sont sa fiche dans `DESKTOP_ARTICLES` : une fiche à qui il manque un point ne compile pas, un système de `GUIDE_SYSTEMS` sans fiche non plus. Ce qui se dit dans les mêmes mots partout s'écrit une fois dans `DESKTOP_SHARED` et ne nomme aucun système — de même ce que disent d'une seule voix les systèmes où la barre de menus est dans la fenêtre (`DESKTOP_BAR_IN_WINDOW`, que leurs fiches reprennent) ; ce qui n'existe que sur un système se range à la suite du point qui en parle (`own`). **Comme son guide, l'article se lit seul** : il ne nomme pas un autre système et ne renvoie pas à son article — ni « la même appli que… », ni « comme sur… », ni « il n'y a pas de… » (`foreignWords`, `src/lib/desktop-guide.ts` ; un test le lit dans les cinq langues, mots de recherche compris). Un point de plus : sa ligne dans `DESKTOP_POINTS`, puis son texte dans chaque fiche, dans le même commit. Ailleurs — un autre article du manuel, un README, la compétence d'installation —, ce qui diffère d'un système à l'autre s'écrit en une phrase par système (« Dans l'appli pour Mac… », « Dans l'appli pour Windows… », « Dans l'appli pour Linux… »), chacune complète sans l'autre — ou d'un mot qui vaut pour toutes, « l'appli de bureau », quand rien n'y diffère ; la page de sécurité (`SECURITY.fr.md`, `SECURITY.md`) dit sous « L'appli de bureau » ce qui vaut pour toutes, puis sous « Sur Mac », « Sous Windows » et « Sous Linux » ce qui est propre à chacune |
| Une commande que l'appli affiche à celui qui l'héberge | `src/lib/install.ts` (une par façon d'installer), jamais écrite en dur dans un écran |
| Un objet du patrimoine saisi à la main | sa feuille dans `components/WealthAdd.tsx` (ajouter, corriger, « Retirer » après `ask()`) et son choix dans `AddChoice` ; ses écritures dans `src/server/` (`properties.ts`, `loans.ts` : toujours par `(owner_user_id IS NULL OR owner_user_id = ?)`, « commun » ou le membre qui saisit, puis `snapshotWealth` — **le placement lié à un bien compris** : celui qu'un autre membre garde privé sous un bien commun, ce que l'écran ne crée pas mais qu'une reprise de données peut porter, ne se lisait pas et s'écrivait quand même — sa valeur, sa part, son nom — depuis la feuille du bien, et partait avec lui (relevé le 18/12/2026, en écrivant le droit détenu) ; il ne s'écrit, ne se renomme ni ne se retire plus de là (`hidden`, `saveProperty` ; `deleteProperty`), et le refus ne dit rien de ce qu'il porte) ; ses règles pures dans `src/lib/` ; son outil d'ajout pour l'assistant (`src/server/tools/patrimoine.ts`) ; son article du manuel |
| Un type de placement (livret, plan, contrat…) | `ASSET_KIND_IDS` et `ASSET_KIND_INFO` (`src/lib/assets.ts`) : son libellé, sa poche, `france` s'il n'existe qu'en France (il n'est alors proposé qu'à un foyer qui y vit), `named` si son nom se propose tel quel, `invested` si le montant versé vaut d'être demandé ; la feuille, la ligne, la fiche, la route et l'outil `add_asset` le lisent là — rien d'autre à écrire, sinon son nom dans l'article du manuel |
| Ce à quoi un document du coffre se rattache | `ATTACH_TYPES` (`src/lib/documents.ts` : ce qui se choisit — un bien, un crédit, un placement), sa table dans `ATTACH_TABLES` et sa liste dans `attachTargets` (`src/server/documents.ts` : ce que le membre voit, par `(owner_user_id IS NULL OR owner_user_id = ?)` ; `GET /api/documents/targets`), son nom dans `entityNames` et `attachedTo`, son écran dans `entityPath`, son groupe dans `AttachSelect` (`components/DocumentSheet.tsx`). **Un rattachement ne s'écrit jamais tel qu'il arrive** : la correction d'un document, à l'écran comme par l'assistant, passe par `attachmentOf`, qui ne rend qu'un objet que le membre voit — un identifiant pris tel quel rattacherait le document à l'objet privé d'un autre membre, ou à rien, et ce qui est inconnu ou hors de sa vue reçoit le même refus — et dit son nom : c'est lui que la confirmation de l'assistant montre, avant et après, jamais un genre et un identifiant. La fiche n'envoie le rattachement que si le choix a changé : un document rattaché à ce que la liste ne propose pas (la retraite, les projections, que d'anciens documents portent) le garde quand on corrige autre chose. Seule la reprise par le jeton d'administration (`documentsAdmin`) écrit encore ce qu'on lui donne |
| Un genre de bien immobilier | `PROPERTY_KIND_IDS` et `PROPERTY_KIND_INFO` (`src/lib/properties.ts`) : son libellé, son groupe (« bien » que l'on désigne, détenu en direct ou par une SCI, ou « parts » d'un fonds — la feuille demande alors société de gestion, nombre de parts et revenus distribués, sans commune ni surface) et s'il rapporte (`income`) ; ce qu'un écran dit d'un bien se demande à `isShares`, `canEarn` et `earns`, jamais à un genre écrit sur place. Un genre déjà en service ne change ni d'identifiant ni de sens : des fiches le portent |
| Ce qu'un écran dit de la part d'un bien — l'indivision, un bien commun, un crédit pris seul | **les chiffres d'un bien sont ceux du bien entier ; ce qui revient au membre se lit à côté, et se calcule en un seul endroit.** La quote-part du membre est la part du placement lié (`assets.share`), celle d'un crédit est la sienne (`loans.share`) — ou, pour un bien ou un crédit commun réparti membre par membre, sa ligne (« La part de chaque membre… », plus bas) : un crédit pris seul sur un bien détenu à plusieurs pèse en entier chez celui qui l'a pris — appliquer la part du bien à tous ses crédits donnait une équité fausse, que le patrimoine ne confirmait pas (relevé le 18/12/2026, en répondant à un utilisateur qui ne trouvait pas l'indivision). Ce qui revient au membre est une règle pure (`memberPart`, `src/lib/properties.ts` : sa part de la valeur, chaque crédit pour sa propre part, sa part du loyer et des charges moins ses mensualités), que le serveur rend avec le bien (`figures.mine`, `propertyFigures`, `src/server/situation.ts`) et que l'écran relit (`partOf`, `src/client/propertyPart.ts` — recalculée si la réponse gardée par l'appareil date d'avant) ; un essai contrôle que la somme de ces parts est le patrimoine net de `computeWealth`. Comment un bien est détenu se demande à `holding` — « en entier », « commun » (un bien commun dans un foyer de plusieurs membres), « indivision » (un bien à soi dont on n'a qu'une part ; un bien commun dans un foyer d'une seule personne), « partie » (une SCI, des parts d'un fonds : une part, pas une indivision) —, jamais à `owner_user_id` ou à `share` lus sur place : le patrimoine disait « Bien commun » d'une part privée, et des parts de SCI. Le patrimoine le lit par le genre du bien (`property_kind`, rendu avec chaque placement par la vue du membre : un placement commun dont la fiche est à un autre membre n'en dit rien). Une part s'écrit par `sharePct` (écran) ou `sharePercent` (serveur, outils de l'assistant) : deux décimales, dans les nombres de la langue — un tiers est 33,33 %, pas 33 %. **C'est l'affichage qui est arrondi, jamais le compte** : une part est gardée à douze décimales (`SHARE_DECIMALS`, les quatre colonnes `share` — `assets`, `loans`, `asset_shares`, `loan_shares`) — à quatre, un tiers valait 0,3333, le tiers d'un bien de 300 000 comptait 99 990 au lieu de 100 000, et trois tiers ne faisaient pas le tout (relevé le 19/12/2026 en saisissant un bien tenu à trois). **Toute part qui s'écrit passe par `exactShare`** (`saveProperty`, `saveLoan`, la répartition par membre — `fullSplit` —, les confirmations de l'assistant, la reprise par le jeton d'administration) : ce qui n'est que l'arrondi ou la troncature d'une fraction qu'aucun pourcentage ne dit en entier — les dénominateurs d'`EXACT_DENOMINATORS` : 0,3333 et 0,333, 0,6667 et 0,6666, 0,1667, 0,1429… — est rendu à cette fraction, et toute autre part est gardée telle quelle (« 33 % » reste 0,33). À la saisie, `shareFromPercent` prend un pourcentage ou une fraction (« 1/3 », gardée entière quel que soit son dénominateur) ; le champ d'une feuille reçoit sa part par `shareField`, jamais par un pourcentage arrondi écrit sur place : un pourcentage quand deux décimales le disent en entier, sinon la fraction — une part rouverte puis enregistrée sans y toucher ne change pas. La migration qui a élargi les colonnes a rendu à leur fraction les parts gardées jusque-là arrondies : sa liste est celle de `roundedShares`, et un test compare les deux — une migration ne se modifie plus, la règle non plus pour ces valeurs-là. La part d'un droit fixée à la main (`assets.right_share`) reste à quatre décimales : c'est une estimation, pas une fraction d'acte. La feuille (`OwnerFields`, `components/WealthAdd.tsx`) demande « En entier » ou « En indivision » pour un bien à soi, propose les fractions courantes (`COMMON_SHARES`) et donne au champ le clavier entier — celui des chiffres n'a pas la barre d'une fraction. Un écran de plus qui montre un bien ou sa valeur prend ces fonctions ; ce qui s'ajoute à ce qui revient au membre s'ajoute à `memberPart`, et à l'essai |
| Le droit détenu sur un bien — la nue-propriété, l'usufruit —, ou son barème | **le patrimoine ne compte pas un droit démembré pour la valeur du bien, mais pour ce que vaut ce droit — et ce chiffre n'a qu'une définition.** Le droit est sur le placement lié au bien (`assets.right_kind` : « pleine », « nue », « usufruit » ; `right_share`, la part fixée à la main ; `usufruct_birth`, `usufruct_end`), à côté de sa quote-part : les deux se combinent (un tiers de la nue-propriété). Ce qu'il vaut est une règle pure (`rightValue`, `src/lib/property-rights.ts`), calculée au jour où on la lit — jamais gardée : l'âge de l'usufruitier change de palier tout seul — : la part fixée à la main l'emporte ; sinon la fin de l'usufruit (un usufruit à durée fixe : `TERM_RATE` par période de dix ans qui reste, la dernière comptée dès qu'elle est entamée, jamais plus que l'usufruit viager quand la naissance est connue) ; sinon l'âge de l'usufruitier (`USUFRUCT_SCALE`) ; un usufruit arrivé à sa fin ne vaut plus rien et la nue-propriété vaut le bien (« eteint ») ; rien pour chiffrer, le bien est compté en entier (« inconnu »), ce que la saisie ne laisse pas arriver. **Le barème est une donnée relevée à sa source** — l'article 669 du code général des impôts, lu le 18/12/2026 sur service-public.gouv.fr et au BOFiP (BOI-ENR-DMTG-10-40-10-50, § 30 et § 70), l'en-tête du fichier le dit —, jamais écrite de mémoire, et il est propre à la France : il ne se propose qu'à un foyer qui y vit (`rightProblem`, `scale` — à la saisie, à l'écran comme sur le serveur et pour l'assistant ; la lecture, elle, ne demande pas le pays), ailleurs le membre écrit ce que vaut son droit. Ce que le texte ne définit pas se dit comme une lecture : « sans fraction » y est lu comme le lisent les notaires. `computeWealth` rend pour chaque placement `right`, `shareValue` (valeur × quote-part × ce que vaut le droit : ce que le patrimoine compte) et `fullShareValue` (la même part en pleine propriété) ; `memberPart` fait le même compte, au même centime — la part d'abord, arrondie, puis ce que vaut le droit : arrondi d'un seul coup, le patrimoine s'écartait de la fiche d'un centime —, et ne rend ni loyer ni cash-flow à un nu-propriétaire — les loyers sont à l'usufruitier —, dont les crédits restent les siens. Les chiffres d'un bien restent ceux du bien entier ; l'écran dit le droit par les fonctions de la part (`partNote`, `partLines`, `src/client/propertyPart.ts` ; `rightNote`, `heldNote`, `heldInPart`, `src/client/wealth.ts` ; les mots viennent de `countedText`, `basisText`, `rightText`), et une réponse gardée par l'appareil avant le droit se lit sans lui. **La feuille tient sa saisie par des règles pures** (`RightFields`, `components/WealthAdd.tsx` ; `rightForm`, `formTerms`, `formBody`, `formChanged`) : la voie choisie efface l'autre — une part fixée à la main l'emporterait sur le barème, la fin d'un usufruit sur l'âge —, et un droit que l'on n'a pas touché n'est ni jugé ni renvoyé : une fiche corrigée ailleurs garde le sien, même chiffré autrement que la feuille ne sait l'écrire (les deux dates à la fois, par l'assistant). Côté serveur, tout passe par `rightTerms` (`src/server/properties.ts` : ce que la demande dit, posé sur ce que le placement gardait par la vue du membre) puis `writeAsset` ; un droit démembré ne se pose pas sur un bien sans valeur. L'assistant a les mêmes champs (`rightInputs`, `rightFields`, `rightDetails`, `src/server/tools/droits.ts`) : sa confirmation dit le droit d'avant, celui d'après et ce que le patrimoine comptera. L'extracteur d'un acte ne lit ni le droit ni la quote-part dans des champs — son schéma est au bord du plafond des champs à plusieurs types, et une lecture de plus s'essaie devant un vrai fournisseur — : il les note parmi les faits de la fiche, et le membre les saisit. Un barème d'un autre pays : sa règle à côté, gardée par le pays, et son essai sur les exemples de sa source |
| La part de chaque membre sur un bien ou un crédit commun — 60 et 40, rien pour l'un, une part hors du foyer | **un objet commun compte la même part pour chacun (`assets.share`, `loans.share`), ou une part par membre — et la part d'un membre ne se lit qu'en un endroit.** La répartition est une table à côté de l'objet (`asset_shares`, `loan_shares` : une ligne par membre, sa part) ; un objet commun qui en porte une est « réparti » : la part de chacun est sa ligne — pas de ligne, rien —, et la colonne `share` n'est plus lue ; sans ligne, `share` vaut pour tous. Ce qui n'est pas commun n'est jamais réparti — pas même la valeur qu'un membre garde pour lui sous un bien commun : la répartition y est refusée (`saveProperty`, et la confirmation de l'assistant), et des lignes restées sous un placement privé ne sont lues par aucun chemin. **Tout ce qui compte un patrimoine prend la part par `assetShareSql` ou `loanShareSql`** (`src/server/member-shares.ts` : un fragment de requête, un paramètre — le membre), jamais `a.share` ni `l.share` lus sur place : `computeWealth`, `propertyFigures`, la fiche d'un crédit, les instantanés du patrimoine, les outils. Les règles sont pures (`src/lib/member-shares.ts` : `splitProblem` — un membre inconnu, deux lignes pour le même, une part hors de 0 à 100 %, un total qui dépasse le tout, personne qui n'a rien —, `fullSplit`, `outsideShare`, `splitText`, et la saisie de la feuille, `splitForm`, `splitFromForm`, `sameSplit`) : la somme ne dépasse pas 100 % à une poussière d'arrondi près — trois tiers font 99,99 % —, et ce qui manque est « hors du foyer », dit tel quel. **Une seule écriture** (`splitTerms`, puis `applySplit` → `writeSplit`) : une ligne est posée pour chaque membre du foyer à cet instant, zéro pour qui n'est pas nommé — un membre arrivé depuis n'a rien, jusqu'à la correction suivante — ; la part de tous et la part par membre ne se donnent pas ensemble ; donner une part pour tous, ou rendre l'objet privé, retire les lignes (privé sans part dite : il garde la part que le membre avait) ; `share` n'est pas touchée tant que l'objet est réparti. Une répartition qui change refait le relevé de patrimoine du jour de chaque membre (`snapshotMembers`), pas seulement de celui qui saisit. Les routes prennent des identifiants (`memberShares`), les outils de l'assistant des prénoms (`member_shares`, `splitByName`, `src/server/tools/parts.ts`), et la confirmation dit la répartition d'avant, celle d'après et ce que chacun comptera. Le serveur rend la répartition avec l'objet (`memberShares`, à côté de `share`, qui reste la part du membre qui lit) : l'écran la dit par `splitText` (« Parts des membres » sur la fiche, `partLines` ; sous le nom d'un crédit, `loanPartNote`) et dit « aucune part à ton nom » à qui n'a rien (`partWord`) — la ligne reste. La feuille (`OwnerFields`, `useSplit`, `SplitFields`, `components/WealthAdd.tsx`) ne propose le choix que pour ce qui est commun, dans un foyer de plusieurs membres, et dit ce qui empêche d'enregistrer. Le droit détenu sur un bien réparti reste le même pour tous. Un placement qui n'est pas un bien garde la part de tous : sa feuille n'a pas ce choix. Deux tables de plus désignent un membre : elles sont dans `MEMBER_COLUMNS`, et partent avec lui. Un écran, une route ou un outil de plus qui compte la part d'un membre prend ces fonctions, et s'ajoute à l'essai |
| Ce que l'assistant lit ou écrit d'un bien ou d'un crédit | **un outil qui lit ou écrit un bien ou un crédit dit ce qui est compté pour le membre, pas les seuls chiffres du bien entier.** L'assistant recevait la valeur, le loyer et la trésorerie du bien entier à côté d'une part qui n'a pas de loyer, et la réponse d'un ajout ne disait pas ce que le patrimoine en retenait (relevé le 19/12/2026, en saisissant par le serveur MCP un tiers en nue-propriété). Les phrases sont une règle pure, écrites en français pour l'IA (`src/lib/property-reading.ts` : `propertyReading` — la part, le droit, ce que le patrimoine compte, ce qui reste dû pour le membre, et rien quand le bien est compté en entier —, `loanCounted`), d'après ce que le serveur calcule déjà (`figures.mine`, `propertyFiguresOf`, `src/server/situation.ts`) — jamais un second calcul. `get_property` et `get_loan` les rendent (`reading`) ; `add_property`, `update_property`, `add_loan` et `update_loan` les ajoutent à leur réponse (`countedAfter`, `src/server/tools/parts.ts`). **Un crédit compté pour une part plus grande que le bien qu'il finance est signalé comme à vérifier** (`heavierLoans`, `heavierNote`) : c'est juste pour un prêt pris seul sur un bien détenu à plusieurs, faux pour un prêt pris à plusieurs laissé en entier — la part d'un crédit ne suit pas celle de son bien, et rien ne le disait. La note est une question à poser au membre, jamais une correction faite d'office. **Un crédit se corrige par `update_loan`** (`src/server/tools/patrimoine.ts`), par l'écriture de l'écran (`saveLoan`) : son nom, sa banque, le bien financé — que le membre doit voir —, sa visibilité, sa part ou sa répartition par membre, toujours ; ses conditions (capital, taux, durée, première échéance, assurance) seulement s'il est saisi à la main (`source` « calcul ») — l'échéancier venu du tableau de la banque se remplace par un nouveau tableau, et l'outil le refuse dans sa confirmation comme à l'écriture (`FROM_BANK`). Sa confirmation dit chaque champ avant et après, ce qui reste dû et la part de chacun. Un outil de plus qui lit ou écrit un bien ou un crédit prend ces fonctions ; ce que le compte du membre gagne s'ajoute à `propertyReading`, et à son essai |
| Ce qu'une taxe foncière coûte au membre, ou qui la paie | **l'avis porte le montant du bien entier, et c'est lui qu'on garde (`property_taxes.total`) ; ce qui en est à la charge du membre se calcule à la lecture, jamais à la saisie.** La règle est pure (`taxCharge`, `src/lib/property-tax.ts`) : rien pour un nu-propriétaire — c'est l'usufruitier qui la doit —, rien pour un bien qu'une société détient (`heldByCompany`, `src/lib/properties.ts` : le bien d'une SCI, les parts d'un fonds — c'est elle la propriétaire, et la 1.135.0 comptait à l'associé sa part des parts : l'assistant lisait « à sa charge en entier » d'un bien dont la société paie l'avis, relevé le 20/12/2026 sur une vraie installation), la quote-part sinon ; relevée le 20/12/2026 au BOFiP (BOI-IF-TFB-10-20-20, qui cite l'article 1400, II du code général des impôts) et sur service-public.gouv.fr (fiche F263, pour l'indivision : chacun sa part, sans solidarité) — Légifrance n'a pas pu être lu ce jour-là, et l'en-tête du fichier le dit. Ce qui est une règle en France ne se dit comme telle qu'à un foyer qui y vit (`isFrance`) ; ailleurs, l'écran dit « le plus souvent ». **Le foyer peut dire autrement, et ce choix est celui du bien, pas d'un membre** (`properties.tax_payer` : « tout », « part », « rien » ; nul : la règle) : il dit l'arrangement entre ceux qui détiennent le bien dans Pécule et les autres propriétaires, et ce qui en revient à chaque membre s'en déduit — un bien commun payé « en entier » se répartit entre les membres d'après leurs parts (`held`, `taxChargeOf`, `src/server/situation.ts` : la somme de la répartition, ou la part de tous fois le nombre de membres). Le serveur rend la part avec le bien (`figures.tax` : `rate`, `basis`, `payer`), le montant avec chaque taxe (`taxes[].mine` sur la fiche ; `mine` et `charge` sur chaque ligne de `/taxes`) — par `borne`, la seule multiplication. À l'écran (`src/client/propertyTax.ts`, `components/TaxCharge.tsx`) : la ligne « À ta charge » en tête de la taxe foncière d'une fiche (`ChargeRow` — montrée même sans taxe saisie, pour dire la règle), la colonne « À ta charge » de l'écran Impôts (`ChargeCell`, qui n'existe que si une taxe ne revient pas en entier au membre, `anyCharge`), et **la bulle qui l'explique à qui n'est pas du métier** (`chargeWhy`, `chargeTip` : ce qu'est un nu-propriétaire, un usufruitier, une quote-part, avant ce que Pécule en fait, puis où le changer — demande de Kevin du 20/12/2026 : « compréhensible par tous y compris les non expert »). Rien ne se dit d'un bien entier à soi payé selon la règle (`chargeShown`) : pour lui, l'écran ne change pas. La feuille d'un bien pose la question « Qui paie la taxe foncière ? » là seulement où la taxe ne revient pas d'office au membre en entier — un bien détenu en SCI compris, même tenu « en entier » ; pour des parts d'un fonds, seulement si une taxe foncière a été rangée sous elles —, et ne propose que les choix qui changent ce qui est compté (`payerChoices`) — avec, sous le choix, ce qu'il compte (`chargeWhy`) ; celle d'une taxe rappelle que le montant à saisir est celui de l'avis. L'assistant lit la même chose (`figures.tax.reading`, `chargeReading` ; `get_taxes` rend `mine` et `charge`) et écrit le choix par `add_property` et `update_property` (`tax_payer` ; « regle » le retire), dont la confirmation dit le choix d'avant et celui d'après. Une réponse gardée par l'appareil avant ces champs ne dit rien de la charge (`shownCharge`), et la taxe y vaut pour son montant entier (`mineOf`). Ce qui n'est pas fait : le loyer qu'un autre propriétaire garde pour lui — `memberPart` compte toujours la quote-part du loyer |
| Un bien loué par logements — un immeuble, une maison divisée en appartements, une colocation à un bail par chambre | **un bien qui porte des logements tire d'eux son loyer, et rien d'autre ne l'écrit.** Un bien n'avait qu'un loyer et qu'un bail : deux logements s'y écrivaient en un total, sans dire lequel rapporte quoi ni lequel est vide (demande de Kevin du 20/12/2026 : « gérer les colocations (plusieurs bail pour un logement ou des chambre) ou bien les immeuble qui sont composer de plusieurs logement »). Les logements sont une table à côté du bien (`rental_units` : un nom, une surface, un loyer, un dépôt de garantie, un bail, son début, sa prochaine révision, « vacant »), et **le bien porte leur somme** : `properties.rent_monthly` et `deposit` sont le loyer et le dépôt de ceux qui sont loués, ses colonnes de bail sont vides — chaque logement a le sien (`carried`, `src/lib/rental-units.ts` ; `syncRentals`, `src/server/rental-units.ts`). Tout ce qui lisait le loyer d'un bien — sa fiche, son rendement, `memberPart`, les outils de l'assistant, le patrimoine — reste donc juste sans rien savoir des logements, et un bien sans logement se saisit comme avant. **Une seule écriture**, par où passent l'écran, l'assistant et le serveur MCP (`saveRentalUnit`, `deleteRentalUnit`) : par la vue du membre sur le bien — qui voit le bien voit ses logements, personne d'autre, et un bien caché reçoit le refus d'un bien inconnu — ; un nom ne se donne qu'une fois par bien, aux majuscules et aux accents près (`unitNameTaken`) ; `UNITS_MAX` logements au plus ; seul un genre qui se désigne et peut rapporter en porte (`takesUnits` : jamais des parts d'un fonds), et un bien qui en porte ne change pas pour un genre qui n'en prend pas. **Le premier logement reprend ce que le bien disait de sa location** (`firstUnit`, pour ce que la saisie ne dit pas : le loyer déjà saisi n'est ni perdu ni compté deux fois, et la feuille s'ouvre dessus) ; **le dernier retiré le lui rend** (`givenBack` : le bien redevient un bien à un seul bail ; vide, il ne rend aucun loyer). Un logement vacant garde son loyer — celui qu'il rapporterait — et ne compte pas : l'écran dit le loyer du bien et, à côté, ce qu'il serait tout loué (`rentalTotals`). **Le loyer et le bail d'un bien à logements ne s'écrivent plus par le bien** (`leaseLocked`, `LEASE_LOCKED` ; règle pure `leaseTouched` : une écriture qui redit ce qui est passe, une autre est refusée — jamais prise pour être écrasée à la relecture suivante) : `saveProperty`, donc la feuille du bien, qui ne montre plus ces champs, `update_property`, dont le refus nomme l'outil du logement, et la lecture d'un document, dont la proposition ne porte plus ces champs pour un tel bien (`existing` et `apply`, `src/server/imports/extractors/bien.ts`). Ce qui écrit un bien sans passer par là remet d'accord le bien et ses logements : la reprise par le jeton d'administration (`syncRentals`), l'annulation d'une validation d'import (`settleRentals`, `src/server/imports/track.ts` : le bien encore là reprend la somme de ses logements, ceux d'un bien qui n'existe plus partent avec lui), et `deleteProperty`, qui les retire. Les charges restent celles du bien, en une ligne : ce que le propriétaire paie ne se partage pas par bail. **Aucune donnée sur le locataire** : ni nom, ni coordonnées — un logement se nomme par ce qu'il est (« Rez-de-chaussée », « Chambre 2 »). Le serveur rend les logements avec le bien (`rentals`, lus en une requête pour la liste, `rentalsOf`) ; une réponse gardée par l'appareil avant eux se lit sans (`rentals ?? []`). À l'écran (`components/RentalUnits.tsx`) : sur la fiche d'un bien qui peut en porter, le bloc « Loué en plusieurs logements » — une invitation et sa bulle tant qu'il n'y en a pas, puis une ligne par logement, la pastille « Vacant », le total et le bouton d'ajout — et la feuille d'un logement (`RentalUnitSheet` : le nom et le loyer d'abord, le bail, le dépôt et la surface repliés, ce que le loyer du bien deviendra dit avant d'enregistrer — `rentAfter` —, « Retirer ce logement » après `ask()`). L'assistant a trois outils (`add_rental_unit`, `update_rental_unit`, `delete_rental_unit`, `src/server/tools/logements.ts`), dont la confirmation dit le logement, ce qui change et le loyer du bien avant et après ; `get_property` rend `rentals` et une phrase écrite pour l'IA (`rentals_reading`, `rentalsReading`). Ce qui n'est pas fait : un bail lu dans un document ne remplit pas un logement — il se saisit — ; aucune échéance n'est rappelée pour la révision d'un loyer ; le loyer qu'un autre propriétaire garde pour lui ne se dit toujours pas. Un champ de plus sur un logement : sa colonne, `RentalInput`, `rentalBody` (la route), la feuille, les trois outils — et `Lease` s'il est de ceux que le bien portait |
| Un écran où « Déposer un document » est la voie la plus rapide | dans un choix : `DocumentChoice` (`components/WealthAdd.tsx`), en tête, avant ce qui se saisit à la main — la carte reste sans IA, pour dire qu'il en faut une et où la brancher ; sur un écran vide : `docs` d'`EmptyState`. Son allure est `.doc-feature` (`src/styles/index.css` : la couleur de l'appli, jamais le vert ni le rouge ; le reflet ne joue qu'à l'arrivée et se tait sous `prefers-reduced-motion`) |
| Un geste qui fait lire un fichier (un dépôt, une facture ajoutée, « Extraire les données vers mes écrans ») | **une lecture se voit tant qu'elle dure**, jamais par un mot écrit en petit parmi d'autres (demande du 12/12/2026 : « rien ne se passe », alors que « Import en cours » était écrit). À l'instant où le dépôt est pris : `flashDrop()` (`src/client/reading.ts`) — le pourtour de l'écran s'éclaire une fois, un peu plus d'une seconde (`FLASH_MS`, `src/lib/reading.ts` ; la feuille `src/styles/lecture.css` écrit la même durée, un test compare), posé une fois dans la coquille (`DropFlash`). Ce n'est pas un état : un pourtour qui tourne tant que ça dure est au mode vocal, où l'on ne fait que cela ; une lecture dure des minutes et se suit ailleurs. Un fichier lu pendant qu'on attend — une facture, un document ajouté depuis le téléphone — tient une note en haut de l'écran : `readingNote(titre, nom du fichier)` (`components/Reading.tsx`), qui rend de quoi la retirer, à appeler dans un `finally` ; elle ne se montre qu'après `NOTE_DELAY_MS`, pour ne pas clignoter sur un fichier rangé dans l'instant. Un lot lu sur le serveur se fait suivre (`watchBatch(id)`) : l'écran de l'import porte l'encart (`ReadingBanner` : l'anneau, le fichier en cours, la jauge « 3 sur 12 », le rappel qu'on peut partir, puis ce qui reste à relire — seulement si l'écran a vu la lecture se faire), le Coffre sa carte (`ReadingCard`) et sa ligne dans « Imports », et la coquille dit la fin à qui est ailleurs (`ImportWatch` : un message, « Relire », et la réponse gardée du lot oubliée — rouvert, son écran ne montre pas la lecture d'avant). Ce qu'est une lecture — en cours, en pause, des fichiers pas encore arrivés, au repos — n'a qu'une définition, pure (`readingOf`, `lineReading`, `readingEnded`, `src/lib/reading.ts`), d'après les mêmes comptes pour l'écran du lot et pour la liste (`GET /imports` : `sending`, `waiting`, `reading`, `paused`, lus avec un repli) ; des fichiers qui n'arrivent pas ne sont pas une lecture : l'écran le dit calmement, sans anneau. **La fin d'une lecture ne dit pas plus qu'il n'est arrivé** : ce qu'elle laisse se compte en un endroit (`batchLeft` pour un lot, `lineLeft` pour sa ligne dans la liste — `failed`, `noted` —, `leftAside`) — à relire, pas lu, ou rangé avec une remarque (un document non reconnu, ou dont rien n'a pu être tiré : il est au coffre, rien n'en est arrivé dans les écrans) —, et « tout est à sa place » comme le ton d'une réussite ne valent que si rien n'est laissé (relevé le 12/12/2026 sur une capture : après « Extraire les données vers mes écrans », l'encart l'écrivait au-dessus d'une ligne qui disait que les données n'avaient pas pu être lues). Seul ce qui est lu à cet instant s'anime (`.read-sheen`, `ReadRing`) : une ligne qui attend reste calme. L'allure suit `.doc-feature` : les teintes de l'appli, ni vert ni rouge, et tout se fige sous `prefers-reduced-motion` (un test lit la feuille de style). Sans IA, les mots changent — « range », pas « lit » (`useAiReady`) |
| Un filtre, un tri ou une colonne de la liste du Coffre | **la liste arrive par pages : rien de ce qui la range ne se fait à l'écran.** Triée dans le navigateur, elle ne rangeait que les soixante documents chargés, et la recherche y perdait son classement par pertinence ; comptés là, ses filtres disaient un nombre qui ne tenait pas compte des autres (relevé le 13/12/2026, en relisant l'écran). Un tri : sa clé dans `VAULT_SORTS` (`src/lib/vault.ts` ; `vaultOrder` le lit dans l'adresse, `defaultOrder` dit celui d'une liste que personne n'a triée — la pertinence pendant une recherche, l'échéance la plus proche sous « Échéance à venir », le plus récent sinon) et sa clause dans `orderSql` (`src/server/documents.ts` : sans date ou sans échéance en dernier, et toujours départagée par l'identifiant, sans quoi deux pages se recouvrent) ; son libellé dans `VaultSorting` (`components/VaultFilters.tsx`), et sa colonne du tableau porte la même clé (`sort`, `onSortChange` de `DataTable` : le tableau ne trie alors rien lui-même). Un filtre : son champ dans `VaultFilters` et `activeFilters`, sa clause dans `filterSql`, son paramètre dans le schéma de la route (`vaultFilters`, `src/server/routes/documents.ts`) et dans l'adresse de l'écran (`filtersOf`, `filterQuery`, `pages/Documents.tsx` — recherche, filtres et tri y sont gardés), sa pastille dans `VaultFilterBar`. Son compte vient d'une seconde lecture (`documentFacets`, `GET /documents/facets` : une ligne par combinaison de ce que les filtres distinguent, regroupée par position) et d'une règle pure (`facetCounts`), qui compte chaque filtre dans les autres filtres en cours ; une pastille qui n'a rien à proposer ne se montre pas (`facetChoices`). La recherche (`searchSql`) : le plein texte, rangé par pertinence ; à défaut de résultat, les titres et les résumés ; sous `SEARCH_MIN` lettres, que l'index ne connaît pas, les titres seuls, au début d'un mot (`wordStarts` — cherchée comme un morceau de mot, une lettre rendait presque tout le coffre), et l'écran le dit (`searched`). Les deux lectures sont dans la sonde (`scripts/sonde/lectures.mjs`), avec chaque tri et chaque filtre. À l'écran, la barre reste collée sous la barre du haut : sur ordinateur ses pastilles passent à la ligne, toutes en vue — une rangée qui défile de côté ne se devine pas à la souris, et le menu d'une pastille se ferme à tout défilement —, et l'en-tête du tableau se colle sous elle (`StuckBar`, `--vault-bar`) ; sur téléphone la rangée défile, ce qui filtre en tête. Un choix s'ouvre en menu sous sa pastille (`openAt`, `components/ContextMenu.tsx` : un second clic sur le bouton le referme), en feuille sur téléphone. Le dépôt est un bouton de l'en-tête (`DepositButton`) dès que le coffre n'est pas vide — la grande zone ne vaut que pour « rien encore » —, et les imports à relire tiennent en une ligne (`ReviewCard`) : ce qui est en tête de l'écran ne pousse pas les documents hors de la première vue |
| Un geste sur plusieurs documents du Coffre, ou une liste de plus où des lignes se cochent | **la sélection est un mode, pas une colonne de plus** : hors de lui, la liste est celle de toujours. Ce qu'un clic y change est une règle pure (`pickRow` — « Maj » étend depuis la dernière ligne touchée, sans rien décocher —, `pickAll`, `src/lib/vault.ts`), et **un geste ne vaut que pour ce qu'on a sous les yeux** (`pickedIn` : un document coché qu'un filtre ou une recherche fait sortir de la liste n'est plus compté ; « tout » ne coche que les lignes chargées, et le bouton le dit quand la liste a une suite). Dans un `DataTable`, la case est celle du navigateur, dans la première colonne (`titleColumn`, `pages/Documents.tsx`) — son clic ne remonte pas à la ligne, qui cocherait puis décocherait — ; `onRowClick(row, held)` dit les touches tenues (`shift`, `mod`), et `rowKeys={false}` retire au tableau ses flèches et son « Entrée » le temps de la sélection : ils ouvriraient une fiche. Dans une liste de lignes à toucher, la case est `PickBox` (`components/ui.tsx`), dans la place de l'icône : la ligne garde sa hauteur. **Entrer dans la sélection ne déplace rien** : sur ordinateur, la barre (`VaultBulkBar`, `components/VaultBulk.tsx`) prend la place de la ligne du compte, à sa hauteur — la même, écrite dans la même unité (`min-h-8`), et ses marges rendent l'écart de la rangée qu'elle ajoute : la densité compacte resserre les deux ensemble. **Elle seule est dans la barre collée**, pour rester en vue pendant qu'on défile ; hors de la sélection, le compte défile avec la liste — collé pour garder sa place à la barre, il prenait en permanence une ligne de documents à tout le monde, pour un geste rare (relevé le 13/12/2026 : l'essai de la liste, rejoué, voyait le premier document six points plus bas) ; là où la place est comptée (`stacked` : un téléphone, une page étroite), elle a deux rangées, toujours — et elle ne change jamais de hauteur selon ce qu'elle écrit : un compte court, pas une phrase d'aide. « Échap » quitte la sélection, sauf dans un champ ou devant une fiche, une question ou un menu, qui la prennent pour eux. La correction groupée (`BulkEditSheet`) part, pour chaque champ, de « Ne pas changer » (`KEEP`), et n'envoie que ce qui est choisi (`bulkPatch`) ; elle est montée avec la sélection, pour que ce qu'elle propose soit lu avant qu'on l'ouvre — un champ arrivé après coup décale les autres sous le doigt. Côté serveur (`bulkDocuments`, `POST /api/documents/bulk`) : **tout ou rien**, par la vue du membre (`documentVisible`) — un document caché et un document qui n'existe pas reçoivent le même refus, et rien n'est écrit pour aucun — ; le rattachement passe par `attachmentOf`, comme dans la fiche ; le schéma est strict et ne porte que ce qui se donne à plusieurs documents (type, domaine, nature, rattachement, visibilité) : un champ de plus s'y ajoute, dans `BulkPatch`, dans la feuille et dans la route, jamais le titre, les dates ni le résumé, propres à chacun. Une demande porte `BULK_MAX` documents au plus : l'écran en envoie plusieurs à la suite (`chunks`). Ce qui retire passe par `ask()`, qui dit combien. L'assistant n'a pas ce geste : ses corrections restent une à une, chacune après « Confirmer » |
| Ce qu'un écran de situation lit dans un document, saisi à la main (impôts, retraite, bulletins, projections) | sa feuille dans `components/SituationAdd.tsx`, ouverte par `AddButton` en haut de l'écran, par `EmptyAction` sur l'écran vide et par le crayon d'une ligne (`edit` de `Table`, `RowEdit` dans un `DataTable` — où toucher la ligne ouvre aussi la feuille sur téléphone) ; son écriture dans `src/server/situation-edit.ts`, dans la table que remplit le document, sans rien saisir de ce qui se calcule ; sa route dans `src/server/routes/situation.ts` (ce qu'une suppression retire se nomme dans l'adresse, pas dans un corps) ; son outil pour l'assistant (`src/server/tools/situation.ts`) ; son article du manuel |
| Ce qu'un écran dit d'une estimation de retraite, ou d'un scénario | une ligne de `retirement_simulations` est une estimation officielle ou la ligne d'un scénario, et cela se demande à `isScenario` (`src/lib/retirement.ts`), jamais à un libellé reconnu sur place : un scénario est ce que le membre nomme (colonne `scenario` ; `scenarioOf` rend le nom d'une ligne d'avant elle, tiré de son libellé), aucun nom n'est écrit dans le code — l'écran n'en connaissait que trois, écrits en dur, et rangeait tout autre sous l'un d'eux ou ne lui donnait pas de courbe (relevé le 12/12/2026). Ses courbes sont une règle pure (`retirementChart` : une série pour les estimations officielles, une par scénario), l'écart d'une ligne avec l'estimation officielle du même âge aussi (`gapToOfficial`). Il s'ajoute, se renomme et se retire par les trois chemins, pour chaque membre (`owner_user_id`) : à la main (`components/RetirementScenarios.tsx`, `ScenarioSheet` ; `updateScenario`, `deleteScenario`, `src/server/situation-edit.ts`), par l'assistant (`save_retirement` avec `scenario`, `update_retirement_scenario`, `delete_retirement_scenario`), par un document relu (le champ « Scénario » de l'extracteur, vide pour une estimation officielle). La pension d'un scénario est le chiffre que le membre saisit, ou une estimation de Pécule — sa ligne porte alors ses hypothèses (`estimate`), et c'est à elles qu'on la reconnaît (`estimateOf`), jamais à un libellé : voir « Ce que Pécule estime d'une pension », plus bas |
| Ce qu'un membre saisit de sa retraite à la main : sa situation officielle, sa carrière | tout ce que l'écran Retraite montre se saisit sans IA, par « Ajouter » (`RetirementChoice`, `components/SituationAdd.tsx` : une estimation, un scénario, la situation, une période de carrière) ou par le crayon de chaque section (`SectionEdit`, `SectionAdd`, `components/RetirementScenarios.tsx`) ; une section vide invite à la remplir (`FillInvite`), elle ne disparaît pas. **La situation officielle est une fiche de faits** (`facts`, `entity_type` « retirement », privés) que l'écran reconnaît à leur libellé (`RETIREMENT_FACTS`, `factKind`) : ce que la feuille écrit est une règle pure (`situationFacts`, `src/lib/retirement.ts`) — un fait déjà là garde sa clé et le libellé qu'un document lui a donné, un fait nouveau prend la clé et le libellé de la lecture d'un relevé (`FACT_INFO`), un âge s'écrit comme sur un relevé (`ageValue` : « 62 ans et 9 mois », jamais un nombre à virgule), un champ vidé retire le fait, un champ qu'on ne touche pas n'est pas envoyé —, et elle passe par le plan des faits (`planFacts`), comme un document relu. Un libellé est une donnée, écrite en français : il se redit dans la langue du membre à l'affichage seulement s'il est, tel quel, celui de la lecture d'un relevé (`standardFact`). Un fait de plus que l'écran lit : sa ligne dans `RETIREMENT_FACTS` et dans `FACT_INFO`, son champ dans `SituationSheet`, et la démo le porte (un test compare). **Une période de carrière** (`career_periods`) se nomme par son année ou ses deux années (`careerPeriod` ; `careerYears` relit celles d'une ligne d'avant, dans son nom), une seule par nom et par membre, quatre trimestres au plus par année (`maxQuarters`), aucune année à venir : `saveCareerPeriod` et `deleteCareerPeriod` (`src/server/situation-edit.ts`), par l'identifiant de la ligne et pour le membre seul. L'assistant a les mêmes gestes (`save_retirement` — une période champ par champ : absent garde, nul efface ; un fait par sa clé —, `delete_career_period`), et sa confirmation dit chaque fait écrit ou retiré. **Un fait se montre de la même façon d'où qu'il vienne** : un relevé lu et la feuille écrivent un nombre de trimestres seul, l'assistant l'écrit parfois avec son unité — l'écran dit « 96 trimestres » dans les deux cas (`plainQuarters`, comme `plainAge` pour un âge ; `shownFacts`), et un nombre ne quitte pas son unité au bout d'une ligne (`tied`, `src/lib/facts.ts`). Une autre information dont la valeur est un jour se corrige dans un champ de date (`isDay`), et l'unité qui ne dit que le genre de la valeur — « date », « année », « texte » — ne s'écrit ni à côté d'elle ni dans le nom de son champ (`shownUnit`). Pécule ne compte pas les trimestres passés et ne calcule aucune estimation officielle : ce sont les chiffres de la caisse, recopiés ou lus ; il n'estime que la pension d'un scénario (ligne suivante), d'après cette carrière et cette situation |
| Ce que Pécule estime d'une pension, ou ses barèmes | **une règle pure, pour la France et un salarié du secteur privé** (`src/lib/pension.ts` : la retraite de base du régime général et la complémentaire Agirc-Arrco, à chaque âge de départ de l'âge légal à `LAST_AGE` — `pensionCase`, ce que le calcul retient de la carrière et de la situation du membre ; `pensionAt` et `pensionLines`, la pension d'un âge et de tous). Elle se garde par `isFrance(region().country)`, à l'écran comme sur le serveur : ailleurs rien n'est proposé, et la route comme les outils refusent. **Les barèmes sont une donnée datée** (`PENSION_SCALES` : l'âge légal et la durée requise par génération, les plafonds de la Sécurité sociale, les coefficients de revalorisation, le revenu qui valide un trimestre, la valeur et le prix du point, ce que valent les enfants — leurs trimestres, les meilleures années d'un parent, les majorations et le plafond de celle de la complémentaire —, les taux des prélèvements sociaux et les revenus qui les fixent) : ils se relèvent à la source, jamais de mémoire — l'en-tête du fichier nomme chaque source et le jour où elle a été lue —, et se mettent à jour chaque année, le plafond, les coefficients, le revenu d'un trimestre, les taux et les seuils des prélèvements en janvier, la valeur du point et le plafond de la majoration de la complémentaire en novembre ; ce qui n'a pas pu être lu mot pour mot à sa source y est dit tel quel, jamais tu ; `year` dit l'année des euros du résultat, et un essai refuse des barèmes dont une année manque. **Ce qu'un scénario estimé garde, ce sont ses hypothèses, pas la preuve de son calcul** (`Estimate`, colonne `estimate` de chacune de ses lignes, en JSON : la naissance, le salaire à venir, ce qu'il gagne par an, ce que gagne le plafond, l'âge où l'on cesse de travailler, les points donnés, les enfants et leurs trimestres, la pension et les trimestres d'autres régimes, le taux de prélèvements, l'année des barèmes) — une estimation d'avant une hypothèse se relit avec sa valeur d'origine (`PLAIN_ESTIMATE`, `estimateOf`), et une hypothèse qu'on ne donne ni à la route ni à l'outil prend cette valeur : elle n'est pas reprise du calcul d'avant — ; la ligne reste une ligne de scénario (`source` « scenario ») et suit toutes ses règles. **Le serveur refait le calcul** (`estimatedPension`, `estimatedScenarioPlan`, `saveEstimatedScenario`, `src/server/situation-edit.ts` ; `PUT /retirement/scenarios/estimate`) d'après ce que le membre a enregistré : l'écran n'envoie que des hypothèses, jamais un montant, et son aperçu (`EstimateSheet`, `components/RetirementEstimate.tsx`) joue la même règle dans la page, sans rien demander au serveur. Un scénario estimé se remplace d'une pièce par son recalcul ; un scénario saisi à la main n'est jamais remplacé — il faut un autre nom —, et une ligne estimée dont le membre corrige l'âge, le brut ou le net perd ses hypothèses : elle devient son chiffre et sort du calcul. `estimateStale` dit qu'un scénario est à recalculer — la carrière, la situation ou les barèmes ont changé depuis, ou la ligne n'a pas le net que le calcul donne : une estimation d'avant le net l'est d'office —, et sa carte le signale, sans rien refaire d'elle-même. La décote ou la surcote d'une ligne s'écrit en français d'une seule façon, comme une donnée (`adjustmentText`), et se redit dans la langue du membre (`adjustmentOf`). L'assistant a les deux gestes, par les mêmes fonctions : `estimate_retirement`, qui lit et n'écrit rien, et `save_retirement_estimate`, qui écrit après « Confirmer » et dit dans sa confirmation les hypothèses retenues, chaque ligne posée et le nombre de lignes remplacées. **Le résultat est brut et net, et l'écran, le manuel et l'outil disent ce qui n'est pas compté** : un départ avant l'âge légal, le calcul de la pension d'un fonctionnaire, d'un indépendant ou d'un régime spécial, le minimum contributif, la surcote des parents, les trimestres à venir sans salaire, l'impôt sur le revenu — ce qu'on ajoute au calcul se retire de ces trois textes dans le même commit. Le net retire les prélèvements sociaux au taux de CSG du foyer (`LEVIES`, `LEVY_LABELS` ; `levies`, et `levyFrom` pour les revenus que la feuille rappelle), le taux normal tant que le membre ne dit rien : Pécule ne devine pas ce taux d'après ce qu'il sait du foyer — il tient au revenu fiscal de l'année du départ, pas à celui d'aujourd'hui. L'écran dit le net d'abord, le brut dessous. **Ce qui affine le calcul est facultatif, replié et vide** (« Affiner : enfants, autres régimes, prélèvements », `refinements`) : sans lui, l'estimation est celle d'une personne sans enfant, d'un seul régime, au taux normal — une hypothèse de plus s'y range, avec sa valeur d'origine dans `PLAIN_ESTIMATE`, jamais parmi les champs obligatoires. Les enfants ajoutent leurs trimestres (`maxChildQuarters` : la route refuse au-delà), raccourcissent le salaire annuel moyen (`bestYearsParent`) et, à partir de trois, majorent la base et la complémentaire. **Un autre régime ne se calcule pas, il se donne** : sa pension est un montant du membre, ajouté tel quel à chaque âge, et `otherQuarters` dit, **parmi** les trimestres acquis, ceux qui en viennent — un relevé compte tous régimes confondus : les ajouter les compterait deux fois — ; ils comptent pour le taux, la décote et la surcote, et sortent de la durée à laquelle la retraite de base se rapporte. **Les points d'un fait valent pour son jour** (`factDay`, à défaut le jour du relevé) : `pensionCase` y ajoute ceux des années de carrière qui suivent — ceux qu'elles portent, à défaut ceux que leur salaire donne aux barèmes d'aujourd'hui —, et `pointsThrough` retient jusqu'où ils sont comptés, pour qu'aucune année ne les donne deux fois. **La retraite de la démo est calculée par cette règle** (`demoCareer`, `src/server/demo/data-pilotage.ts` : une carrière sans trou ni chevauchement, des estimations officielles à revenus constants, un scénario estimé, un scénario saisi à la main ; le relevé du coffre cite les mêmes trimestres et les mêmes points) : écrite à la main, elle portait des périodes qui se chevauchaient et quatre fois trop de points, et « Estimer un scénario » y rendait le double de ses estimations officielles (relevé le 13/12/2026, avant la première version qui porte le calcul). Un test la refabrique à deux saisons : son scénario estimé n'y est jamais « à recalculer ». Ce que la règle rend se confronte, hors du dépôt, aux estimations d'une vraie caisse avant d'être changé — aucun chiffre réel dans ses essais |
| Un connecteur dont la clé est posée par l'hébergement (une variable d'environnement) | son nom dans `SWITCHES` (`src/server/service-keys.ts`) : l'administrateur le débranche et le rebranche dans l'appli (`switchService`, `PUT /connections/switch/:service`) — la variable n'est ni lue ni changée d'ici, Pécule cesse seulement de s'en servir, et ce qui a déjà été lu reste. Ce qui demande si le connecteur sert le demande à `serviceKey()` ou à `fintaEnabled()`, jamais à `env` ; son bloc de Réglages → Comptes et banques porte « Débrancher » et « Rebrancher » (`useConnectorSwitch`, `components/ConnectionsSettings.tsx`), après `ask()` ; débranché, ce que ses échecs avaient signalé au suivi technique se referme |
| Une alerte du suivi technique | `recordAlert(source, message, détail)` (`src/server/journal.ts`). **Le message ne change pas d'une fois à l'autre** : ni compte, ni nombre, ni numéro de demande — ils vont dans le détail —, sans quoi chaque occurrence ouvre la sienne au lieu de se regrouper (relevé le 10/12/2026 : une alerte par lecture de la banque, une par échec de Finta). Ce qui peut rentrer dans l'ordre de soi-même referme son alerte (`resolveAlerts`, par le début de son message), au lieu d'attendre la main de l'administrateur. Pour une lecture de la banque, les règles sont pures (`src/lib/bank-failures.ts`) : le genre du refus se lit dans le code d'erreur d'Enable Banking (`failureKind`), une panne passagère est reprise avant d'être signalée (`retryable`, `ALERT_AFTER`), et un genre de refus a son message (`READ_ALERTS`) |
| Une table ou un réglage qui désigne un membre | **ce qu'il devient quand le membre est retiré du foyer se décide en l'ajoutant.** Une colonne `user_id` ou `owner_user_id`, ou toute colonne qui porte une clé étrangère vers `users` : sa ligne dans `MEMBER_COLUMNS` (`src/lib/member-removal.ts`), avec son sort — « acces », « suivi », « assistant » ou « prive » : supprimée avec lui ; « garde » : une trace qui reste sans son identifiant (le journal, le coût de l'IA), et la colonne porte alors `ON DELETE SET NULL`. Un réglage gardé sous son identifiant dans `app_kv` : son préfixe dans `MEMBER_KEYS`. Un test compare les deux listes au schéma et au code (`src/server/member-columns.test.ts`), et refuse une colonne qui délierait d'elle-même une donnée privée sans être de celles que le retrait supprime — `documents`, `invoices` et `agenda_items` portent `ON DELETE SET NULL` : laissée à la base, la suppression du membre rendrait commun ce qu'il gardait privé (relevé le 16/12/2026, en écrivant le retrait). Le retrait (`removeMember`, `src/server/member-removal.ts`) supprime donc lui-même tout ce qui porte l'identifiant, puis le membre ; rien ne doit rester sous cet identifiant, pas même un réglage — une base restaurée peut le redonner au membre suivant. Ce qui désigne un membre autrement — son identifiant écrit dans un JSON (l'état d'Enable Banking : `ebForgetMember`), un `entity_id` (sa retraite, ses projections) — se défait dans `removeMember` ou `releaseShared`, et s'ajoute à l'essai. Ce qui tient à un objet commun se défait par la suppression que l'écran fait déjà (`deleteProperty`, `deleteLoan`, `ventilate`), jamais par une requête écrite à part. L'aperçu (`removalPreview`) ne dit de ce qui est privé que s'il y en a : ni genre, ni nombre, ni titre — l'administrateur n'apprend rien par là qu'il ne puisse lire ailleurs. Les comptes bancaires ne désignent pas un membre par son identifiant mais par son prénom (`accounts.owner`) : ils restent, avec leurs opérations, au titulaire que l'administrateur choisit dans la fiche du retrait (`?comptes=`, `moveAccounts`) — à son prénom s'il ne choisit rien —, et ce titulaire est contrôlé avant que rien ne soit touché : un retrait refusé pour un titulaire inconnu n'a coupé aucun accès |
| Le titulaire d'un compte, ou un endroit de plus où il se choisit | `accounts.owner` est un code : « joint », « pro », « autre », ou le prénom en minuscules d'une personne du foyer (`ownerKey`, `src/lib/labels.ts`). C'est lui qui dit dans quel patrimoine un compte pèse (`accountShare` : le sien en entier, un compte commun pour moitié chez chaque membre, rien ailleurs) et ce que garde la vue « Moi » ; tout se lit à la demande, rien d'autre n'est à récrire quand il change. **Ce qu'un compte peut recevoir n'a qu'une liste** (`ownerChoices` : le compte commun, chaque membre, chaque autre personne du foyer, « professionnel », « autres » ; `allowedOwners`, `src/server/account-owners.ts`), et **il ne s'écrit que par `setAccountOwner` ou `moveAccounts`**, qui refont le relevé de patrimoine du jour de chaque membre (`snapshotMembers`) — `PATCH /api/accounts/:id` (`owner`), le retrait d'un membre. Un compte garde le titulaire qu'il a, même s'il n'est plus de la liste — le prénom d'un membre retiré : l'écran l'ajoute à ses choix (`AccountEditor`, `components/AccountList.tsx`), et le serveur ne refuse pas celui qu'il porte déjà. Tous ne pèsent pas pareil : seul un membre a un patrimoine (`Holder.member`, `accountsFate`, `src/lib/member-removal.ts` — un compte donné à un enfant, ou laissé au prénom d'un membre parti, reste compté dans le foyer et dans le patrimoine d'aucun membre), et l'écran dit ce que le choix change avant le geste (`accountsNote`). Comme le nom affiché, c'est un réglage du foyer, que tout membre change ; l'assistant ne l'a pas (`update_account`). **À sa création, un compte reçoit un titulaire de la même liste** — une autre personne du foyer comprise : le serveur la demande à `allowedOwners` (`createManualAccount`, `src/server/bank-files.ts` : le compte tenu à la main et celui qu'un fichier de la banque crée) et la donne en choix à la relecture d'un import (`ownerOptions`, pour l'export d'une banque et pour un relevé ; à la validation, un titulaire qui n'est plus du foyer retombe sur le compte commun), l'écran à `useOwnerChoices` (`src/client/owners.ts` : la fiche d'un compte ; `useNewAccountOwners` pour un formulaire de création, qui propose ce qui ne tient à personne en attendant le foyer). Cinq endroits écrivaient chacun leur liste, sans les autres personnes du foyer (relevé le 17/12/2026) : un écran ou un extracteur de plus où un titulaire se choisit prend ces fonctions, et un test refuse une liste écrite sur place (`src/lib/labels.test.ts`, qui lit les sources) |
| Ce qui est réservé à l'administrateur, ou ce que Pécule range « chez l'administrateur » | **le rôle se lit à chaque demande** (`users.role` ; `req.user.admin`, `requireAdmin`, `adminMember()`), jamais gardé ailleurs : il se passe d'un membre à l'autre (`handOverAdmin`, `src/server/member-role.ts` ; règles pures `src/lib/member-role.ts` ; `POST /api/household/members/:id/admin`), sous le verrou des membres (`MEMBERS_LOCK`, celui du retrait), les deux lignes changées d'une pièce — le foyer n'a jamais deux administrateurs par ce geste, ni aucun. Il ne se passe que depuis une session, par celui qui le porte (ni jeton d'administration, ni assistant, ni serveur MCP ; fermé en démo), à un membre qui a de quoi entrer (`handOverRefusal`), et les jetons d'administration de l'ancien sont révoqués : ils ne valent rien sans le rôle, et se réveilleraient s'il lui était rendu. **Ce qui est à un membre ne se demande pas à `adminMember()`** : les portefeuilles CoinStats allaient « à l'administrateur », et le rôle passé, la synchronisation suivante les aurait écrits chez le nouveau, ceux de l'ancien restant chez lui en double (lu dans le code en écrivant le passage du rôle, le 17/12/2026 ; pas joué devant le vrai service) — ils vont au membre qui les porte déjà, à l'administrateur seulement quand personne n'en porte (`ownerId`, `src/server/crypto.ts`). Ce qu'on range d'office chez l'administrateur, un jour, se demande de même : qui le porte déjà, d'abord. À l'écran, tous les membres voient qui est l'administrateur (« Administrateur », Réglages → Membres), et le geste n'est montré qu'à lui (`HandOverAdmin`) |
| Un réglage que l'assistant peut changer | `src/server/tools/reglages.ts` ; s'il est gardé par l'appareil : `DeviceSettings` (`src/lib/device-settings.ts`) et `applyDeviceSettings` (`src/client/deviceSettings.ts`) |

La logique qui peut être pure va dans `src/lib/` avec son test à côté (`*.test.ts`).
