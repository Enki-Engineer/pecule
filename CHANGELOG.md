# Journal des versions

Les versions suivent le [versionnage sémantique](https://semver.org/lang/fr/). Avant toute mise à jour : une
sauvegarde complète (`pnpm sauvegarde`). Les migrations de la base s'appliquent seules au démarrage.

## 1.143.5

Une version d'entretien : les paquets dont Pécule se sert sont mis à jour, ainsi que la bibliothèque de ses applis de
bureau. Aucune migration, aucun réglage nouveau ; rien ne change dans ce que Pécule fait.

- **À l'écran, presque rien.** L'icône du Bitcoin est redessinée, et les flèches écrites dans un texte (« → ») sont
  dans la police de Pécule au lieu de celle de l'appareil. Les polices (Fontsource 6) gardent les mêmes dessins, les
  mêmes largeurs et les mêmes chiffres alignés.
- **Sur le serveur**, quatre montées comptent : la lecture des PDF (`unpdf` 3.1, qui libère la mémoire d'un fichier
  illisible), les en-têtes de sécurité (`helmet` 9 : les mêmes qu'avant, au caractère près), le pilote de la base
  (`mysql2` 3.27) et les clés d'accès (SimpleWebAuthn 14.2 : des contrôles plus stricts à la création d'une clé ; les
  clés déjà créées servent comme avant). Le client de l'IA (`@anthropic-ai/sdk` 1.25) lit les réponses à l'identique.
- **Dans les applis de bureau**, Tauri passe de la 2.13.0 à la 2.13.1, avec l'outil qui les fabrique. La fenêtre et la
  page (`tao`, `wry`) gardent leur version : les nouvelles étaient trop jeunes. Son verrou compte vingt-cinq
  paquets de moins.

Pour qui aide au projet : TypeScript passe à la 7.1, Vite à la 8.4.6. Fabriquer l'appli pour Linux ne demande plus de
télécharger un greffon de GStreamer chez GitHub : l'outil de Tauri le porte.

## 1.143.4

La suite de la 1.143.3, pour les applis de bureau d'un ordinateur qui n'est pas en français. Aucune migration, aucun
réglage nouveau ; rien ne change dans un navigateur, ni en français.

- **Quand Pécule ne démarre pas, l'appli le dit dans la langue de l'ordinateur.** Le titre et les boutons de son
  écran d'erreur étaient traduits, mais pas l'essentiel — ce qui est arrivé et quoi faire : un port déjà pris, une
  base arrêtée, des réglages perdus, une bibliothèque de Microsoft absente, un dossier qui ne convient pas. Tout est
  maintenant en anglais, en allemand, en italien ou en espagnol, selon le système.
- **« Mot de passe oublié… » aussi** : quand le lien ne peut pas être créé, l'appli dit pourquoi dans cette langue.
- **Sous Windows et sous Linux, la raison d'un réglage refusé est traduite** : l'ouverture avec la session, et
  « Pécule dans le menu des applications ».

Les lignes de journal repliées sous « Détail technique », et ce que le système répond lui-même, restent tels quels.

## 1.143.3

Un correctif pour qui lit Pécule dans une autre langue que le français. Aucune migration, aucun réglage nouveau pour
qui héberge ; en français, presque rien ne change.

- **Le refus d'un exchange se lit dans la langue du membre.** Quand Kraken, Binance, Bitpanda, Bitvavo, OKX, Bybit,
  KuCoin, Bitget, Bitfinex ou Crypto.com n'accepte pas une clé, la phrase était traduite mais sa raison — « cette clé
  peut faire plus que lire… », « clé secrète manquante » — restait en français. Elle suit maintenant la langue du
  membre, comme celle de Coinbase depuis la 1.143.2. Ce que l'exchange répond lui-même est toujours cité tel quel.
- **Les mêmes textes restés en français ailleurs sont traduits.** Une blockchain qui ne répond pas, une adresse de
  portefeuille mal formée, ce qu'un fournisseur d'IA ou un service vocal refuse, un document qui n'a pas pu être lu,
  une sauvegarde ou une restauration en échec, un fichier de banque ou un bulletin refusé, « (sans libellé) » pour une
  opération que la banque n'a pas nommée, « Connecté : … » dans le menu du téléphone.
- **La note d'un portefeuille crypto est dans la langue de son propriétaire**, même quand la synchronisation est
  lancée par un autre membre ou d'elle-même. Celles déjà écrites sont refaites à la lecture suivante.
- **Un serveur injoignable se dit clairement.** L'écran montrait le message du navigateur, souvent en anglais
  (« Failed to fetch », « Load failed ») : il dit maintenant que Pécule ne répond pas, et quoi faire. De même pour un
  son que l'appareil ne sait pas lire et pour des notifications que le navigateur n'active pas.

Le suivi technique et les journaux du serveur restent en français, comme avant.

## 1.143.2

Un correctif pour relier un compte Coinbase. Aucune migration, aucun réglage nouveau pour qui héberge. Un compte
Coinbase déjà relié continue comme avant, sans rien refaire.

- **Une clé Coinbase Ed25519 se relie.** C'est le type de clé que le portail de Coinbase propose maintenant d'office,
  et Pécule la refusait : « clé privée illisible », en demandant des lignes BEGIN et END qu'elle n'a pas. Le guide
  disait aussi qu'elle n'ouvre pas les comptes Coinbase, comme une page de la documentation de Coinbase. Essayée sur
  un vrai compte, elle les ouvre. Pécule lit désormais les deux types, Ed25519 et ECDSA, avec le même contrôle : une
  clé qui peut vendre ou transférer est refusée.
- **Le guide suit le portail d'aujourd'hui.** Il dit de garder l'algorithme proposé, quoi écrire sous « IP
  allowlist » — que Coinbase demande désormais de remplir ou d'écarter —, et nomme les deux valeurs à copier comme
  le portail les nomme, « API key ID » et « Secret ».
- **Un refus de Coinbase se comprend mieux.** Quand Coinbase refuse sans dire pourquoi, l'écran rappelle qu'une clé
  peut être limitée à des adresses IP. Ce que Pécule dit lui-même d'une clé Coinbase est traduit dans les cinq
  langues.
- **L'assistant refuse aussi cette clé.** Un message qui porte une clé privée n'est ni envoyé ni enregistré ; la
  forme que donnent Coinbase et Kraken — 88 signes d'un seul tenant — n'était pas reconnue, elle l'est.

Le défaut a été signalé sur le dépôt (n° 21).

## 1.143.1

Une version pour la publication de Pécule elle-même : rien ne change à l'écran, ni dans un navigateur, ni dans les
applis de bureau. Aucun réglage nouveau pour qui héberge. Elle porte la 1.142.0 et la 1.143.0, que le défaut corrigé
ici a empêchées de sortir : qui met à jour depuis la 1.141.0 reçoit avec elle leurs changements — décrits plus bas,
sous leur numéro — et la migration de la 1.143.0, appliquée seule au démarrage.

- **Une version sort quand la machine Mac de GitHub n'est venue qu'à la deuxième ou à la troisième demande.** Depuis
  la 1.115.3, une demande de machine Mac que GitHub refuse est refaite d'elle-même, jusqu'à deux fois. La reprise
  fabriquait bien l'appli pour Mac et lui faisait passer tous ses essais — mais la version ne sortait pas : de la
  tâche dont une demande a été refusée, GitHub ne transmet rien à la suite du flux, pas même ce que la reprise y a
  ajouté, et la signature, qui attendait de lire que l'appli était là, était sautée sans une erreur. Aucune des
  trente-cinq versions publiées depuis n'était passée par une reprise : l'appli pour Mac y avait toujours été faite
  par la première demande. Celle de la 1.142.0 a été refusée à chacune de ses cinq tentatives, et trois fois la
  version est restée sans suite avec ses trois applis prêtes. Chaque demande est maintenant jouée à part : celle qui a
  été refusée n'emporte plus rien avec elle, et la suite lit ce que dit celle qui a remis l'appli. Ce qui retient une
  version ne change pas : sans l'une de ses trois applis, fabriquée et essayée, elle ne sort pas, et un essai qui
  échoue ne se rejoue jamais de lui-même. Sur GitHub, le flux d'une publication passée par là s'affiche en échec alors
  que la version est sortie : c'est la demande refusée qui le fait dire.
- **Une dépendance mise à jour** : es-toolkit 1.54.0, que seule la bibliothèque des graphiques utilise — le correctif
  d'un avis de sécurité (GHSA-mc5p-3gj7-h877) sur une fonction que Pécule n'appelle pas.

## 1.143.0

Une migration, appliquée seule au démarrage : deux colonnes de plus sur les opérations, vides au départ. Aucun
réglage nouveau pour qui héberge.

- **Une opération se nomme à la main.** Dans la fiche d'une opération, le crayon « Renommer », à côté du titre,
  ouvre un champ : le nom que tu écris devient le titre de l'opération partout — la liste, la recherche, le tableau
  de bord, le budget, ce que lit l'assistant. C'est fait pour ce que ni la source ni la banque ne nomment — un
  achat payé dans une autre devise dont il ne reste que la ligne de change, un libellé fait de codes — et pour un
  nom imprécis. Un champ vide ne s'enregistre pas ; un faux nom (« Inconnu ») non plus, et l'écran dit pourquoi.
- **Ce nom reste.** Ni une lecture de la banque, ni la réparation des libellés, ni un engagement du budget, ni un
  nom appris d'un libellé de banque de même forme ne le remplacent ensuite. Seul le prélèvement que tu relies
  toi-même à un engagement (« Nommer ce prélèvement ») prend le nom de cet engagement : tu viens de dire à qui il
  est.
- **« Reprendre le nom d'origine »** le défait : l'opération retrouve le nom qu'elle portait avant — celui de la
  source, s'il y en avait un —, et ce qui nomme d'office rejoue pour elle. Le bandeau qui suit chaque geste
  propose « Annuler ».
- **Le nom classe, comme tout nom.** Une opération encore sans catégorie prend celle des opérations de ce nom —
  une règle, sinon le précédent le plus récent. Une catégorie déjà posée ne change pas.
- **L'écran dit ce que le nom change pour le budget.** Renommer un prélèvement qui porte le nom de son engagement
  le détache de cet engagement : le champ le dit avant le geste, et renvoie au budget pour changer ce nom partout.
  Quand le motif d'une ligne du budget ne retrouve plus l'opération sous son nouveau nom, le bandeau le dit et
  nomme la ligne — sans nommer celle qu'un autre membre garde pour lui.
- **L'assistant sait le faire.** Un outil de plus pour lui et pour le serveur MCP, `set_transaction_name` : une à
  cinquante opérations reçoivent le même nom, ou reprennent leur nom d'origine. Dans l'appli rien n'est écrit avant
  « Confirmer », qui dit chaque opération avant et après, celles qui seront classées et dans quelle catégorie, et
  les lignes du budget qui les perdent ou les retrouvent. Une seule opération inconnue, et rien n'est écrit pour
  aucune. La recherche et le détail d'une opération disent quand son nom a été donné à la main (`named_by_hand`,
  `name_before`).
- **Les confirmations de l'assistant nomment une opération comme l'écran.** Classer ou annoter un achat en devise
  que rien ne nomme disait encore les chiffres de son cours : elles disent « Achat en devise », ou le marchand que
  nomme le libellé de la banque.
- **La présentation de bienvenue tient quand le navigateur refuse d'écrire son adresse.** Un navigateur limite le
  nombre de changements d'adresse qu'une page fait sans se recharger. Refusée au moment où la présentation notait
  son étape dans l'adresse, l'écriture démontait l'écran entier : « Cet écran n'a pas pu s'afficher », sans bouton
  pour en sortir. Vu une fois, dans la fenêtre de l'appli pour Linux, par un essai qui épuise cette limite exprès ;
  l'étape est gardée sur l'appareil, l'adresse reste alors celle d'avant.

À savoir :

- La migration `0055_nom_a_la_main` ajoute `merchant_source` (« manuel » quand un membre a donné le nom) et
  `merchant_before` (le nom d'avant) à `transactions`. Aucune opération n'est récrite.
- Le nom donné s'écrit dans `merchant`, et fait la clé de libellé (`label_key`) : les règles, le classement
  d'office, le motif d'un engagement et ce qui revient chaque mois le lisent comme tout nom.
- `PUT /api/transactions/:id/name` (`{ "name": "…" }`, ou `null` pour reprendre le nom d'origine) ;
  `GET /api/transactions/:id/details` rend `name` (le nom, s'il a été donné à la main, celui d'avant).
- Un outil de plus, que sa description et les consignes nomment : un assistant déjà relié par MCP ne le voit
  qu'après avoir relu la liste des outils.
- Ce qui n'est pas fait : le nom vaut pour l'opération nommée, pas pour les suivantes de même libellé — un
  prélèvement qui revient se nomme par « Nommer ce prélèvement », un achat qui revient par une règle de classement.

## 1.142.0

Aucune migration, aucun réglage nouveau pour qui héberge. Au démarrage qui suit la mise à jour, Pécule relit ses
opérations et répare ce qui suit ; le journal du serveur dit combien.

- **Un achat payé dans une autre devise porte le nom de son marchand.** Sur un compte tenu dans la devise du foyer,
  la banque écrit à côté du marchand ce que l'achat a coûté dans sa devise et le cours appliqué (« 30,00 USD /
  1 euro = 1,10 »). Une source ne transmettait que cette ligne : elle devenait le libellé de l'opération, son titre
  à l'écran et sa clé de classement. Tous les achats d'une même devise passaient alors pour le même marchand,
  prenaient d'office la catégorie du précédent, et le motif d'une ligne du budget ne les retrouvait pas. Cette
  ligne n'est plus ni un libellé, ni un titre, ni une clé. Quand l'opération porte le libellé de la banque — lu en
  direct, ou apporté par son export —, le marchand qu'il nomme prend la place de la ligne de change, et le jour
  de l'achat est lu avec lui.
- **Sans marchand connu, l'opération le dit** : « Achat en devise (USD) », au lieu des chiffres de son cours. Elle
  n'est plus classée d'après les autres achats de la devise. Un abonnement payé en devise reste reconnu dans ce
  qui revient chaque mois, par son prix dans sa devise.
- **« Inconnu » n'est plus un nom.** Une source écrivait ce mot à la place du nom qu'elle ne connaissait pas : il
  devenait le titre de l'opération, et toutes les opérations « inconnues » — un salaire, un remboursement, un
  achat — partageaient une même clé, donc une même catégorie d'office. Il ne s'écrit plus, ne s'affiche plus et ne
  classe plus rien.
- **Ce qui est déjà là est réparé**, au démarrage puis après chaque lecture de la banque et chaque import de son
  export : le faux nom est retiré, la ligne de change quitte le libellé, la clé de classement est refaite. Aucune
  catégorie déjà posée ne change. Une opération restée sans catégorie prend celle du marchand qu'elle vient de
  retrouver, comme à son arrivée. Une règle de classement dont le motif n'était que « inconnu » est retirée.
- **La fiche d'une facture nomme l'opération reliée comme la liste des opérations**, au lieu de son libellé brut.

À savoir :

- Des opérations changent de libellé (`label`), de nom (`merchant`) et de clé (`label_key`) à ce démarrage. Le
  journal l'écrit : « [libellés] N faux nom(s) retiré(s), N libellé(s) réparé(s), N clé(s) refaite(s), N
  opération(s) classée(s), N règle(s) retirée(s) ». Rejouée, la réparation n'écrit rien.
- Un achat réparé retrouve son jour d'achat (`purchase_date`) : dans un foyer qui compte ses achats par carte au
  jour de l'achat, il passe du mois de son prélèvement au mois de l'achat.
- Un achat en devise que ni la source ni la banque ne nomment garde sa ligne de change pour libellé, avec une clé
  vide : il s'affiche « Achat en devise », n'est classé d'après aucun autre, et ne sert de précédent à aucun
  autre. Le nommer à la main n'est pas encore possible.
- Les règles dont le motif est « inconnu » ou « unknown » sont supprimées.
- Relue par une source qui n'en donne que la ligne de change, une opération réparée garde son libellé et sa clé.

## 1.141.0

Aucune migration, aucun réglage nouveau pour qui héberge.

- **Le « Reste réel » du budget se compare à ce que tu choisis.** Il était calculé sur les trois derniers mois
  complets : un seul gros paiement — une taxe, des travaux — y pesait pour un tiers, et le chiffre pouvait changer
  de signe d'un mois à l'autre sans que rien n'ait changé dans la vie du foyer. Sous les chiffres clés de l'écran
  Budget, la carte « Reste réel, mois par mois » propose quatre périodes : « 3 mois », « 12 mois », « Depuis
  janvier » et « Mois type » — le mois médian des douze derniers, qu'un mois exceptionnel ne déplace pas. **Douze
  mois au départ.**
- **Revenus saisis ou revenus réels** : le reste se calcule avec les revenus que tu as renseignés dans le budget,
  ou avec ce qui est vraiment entré sur les mêmes mois — primes, remboursements et apports d'un autre compte
  compris.
- **Les douze derniers mois, un à un, sous le chiffre** : une barre par mois — ce qui est resté, ou ce qui a
  manqué —, le trait du chiffre retenu en travers, les mois hors de la période estompés. Une ligne dit ce que
  valait le même calcul un an plus tôt, sur les mêmes mois, et l'écart.
- **Rien n'est écarté du calcul** : une dépense exceptionnelle reste comptée, c'est la période choisie qui la
  pondère.
- **Le tableau « Dépenses réelles par poste » suit la période choisie**, et sa note le dit ; sous « Mois type »,
  qui ne se découpe pas par poste, il garde la moyenne des douze mois.
- **Un mois ne compte que si l'historique le couvre** — la première opération connue date du 5 du mois au plus
  tard. Un foyer qui a moins de mois que la période n'en demande lit « 4 mois d'historique » sous son chiffre, au
  lieu d'une moyenne flattée par des mois vides ; et la comparaison à l'an dernier ne se dit que si les mêmes mois
  de l'an d'avant sont tous couverts.
- **Le choix est le tien** : gardé avec ton compte, il te suit d'un appareil à l'autre, et chaque membre a le
  sien.
- **L'assistant lit la même chose** : `get_budget` rend le reste réel sous ta comparaison et sous toutes les
  autres, les douze mois un à un et le tableau par poste de chaque période ; il cite la période quand il donne le
  chiffre.

À savoir :

- `GET /api/budget` rend `remainder` (`choice`, `first`, `bars`, `figures`, `byPoste`).
  `totals.actualMonthly`, `totals.remainingAfterActual` et `actualByPoste` suivent désormais la comparaison du
  membre : douze mois et revenus saisis tant qu'il n'a rien choisi, au lieu de trois mois. `PUT
  /api/budget/remainder` garde son choix (`period`, `income`).
- Une clé de plus dans `app_kv` par membre qui choisit (« reste:<membre> ») ; elle part avec un membre retiré du
  foyer.
- Aucun outil nouveau : la description de `get_budget` change. L'assistant lit toutes les comparaisons, il ne
  change pas celle du membre.
- La lecture du budget porte sur vingt-quatre mois d'opérations au lieu de trois, en une requête groupée par mois.
- Avec les revenus saisis, le reste d'« il y a un an » garde les revenus d'aujourd'hui : l'écart est celui des
  dépenses.
- Avec les revenus réels, le « Mois type » est le solde médian des mois, pas la différence entre le revenu médian
  et la dépense médiane : un mois de grosses rentrées est souvent un mois de grosses dépenses.

## 1.140.0

Aucune migration, aucun réglage nouveau pour qui héberge.

- **L'assistant sait corriger ce qu'une ligne du budget dit d'elle-même** : son intitulé, son type, son groupe — ce
  que la fiche d'un engagement corrige déjà à l'écran —, et sa catégorie, son fournisseur, sa date de début, que
  rien ne permettait de corriger une fois l'engagement créé. « Les livres numériques ne sont pas un abonnement,
  range-les en budget courant » : il montre chaque champ, avant et après, sous les noms de l'écran, et tu confirmes.
  Jusqu'ici il ne savait changer que le statut, le montant, les dates, le motif et les notes : une ligne rangée sous
  le mauvais type ne se corrigeait par lui qu'en la retirant pour la recréer, ce qui lui faisait perdre sa forme et
  ses prélèvements.
- **Seuls les champs donnés changent**, et la ligne garde le reste : son statut, son montant, son motif, sa forme,
  ses notes, ses prélèvements. Un texte vide vide le champ. Une catégorie inconnue est refusée avant toute écriture.
- **Renommer un engagement relié à ses prélèvements le dit** : la confirmation annonce que les prélèvements nommés
  d'après lui prendront le nouveau nom — ce que l'écran faisait déjà sans le dire.
- **Corrigé : `add_commitment` répondait « Erreur interne » à un nom de groupe de 61 à 80 signes.** L'outil en
  admettait quatre-vingts pour une colonne de soixante. Il refuse maintenant au-delà de soixante, par un message
  lisible, comme la fiche de l'écran.

À savoir :

- Aucun outil nouveau : `update_commitment` reçoit six champs de plus, tous facultatifs — `label`, `type`,
  `group_name`, `category_id`, `provider`, `start_date` — ; sa description change. Un assistant déjà relié par MCP
  les voit après avoir relu la liste des outils.
- Les natures d'un engagement (crédit, assurance, contrat et abonnement, taxe et impôt, garde et école, budget
  courant) ont désormais une seule liste, que l'écran, sa route et les deux outils lisent : rien ne change à
  l'écran.
- Ce qui ne se corrige toujours pas par l'assistant : le bien auquel un engagement est rattaché, et sa visibilité
  (commun ou privé).

## 1.139.0

Aucune migration, aucun réglage nouveau pour qui héberge.

- **L'assistant sait relier un prélèvement à un engagement du budget** — le geste « Nommer ce prélèvement » de la
  fiche d'une opération, « Engagement existant ». Dis-lui quel prélèvement relier à quel engagement : il montre la
  forme que l'engagement va apprendre, combien de prélèvements prendront son nom, sur quelle période et pour quel
  total, le nom de la banque qui sera remplacé, et tu confirmes. C'est le geste qui manquait quand un engagement ne
  retrouve plus ses prélèvements — son « Dernier prélèvement » ne bouge plus alors qu'il est passé, parce que le
  créancier ou la banque l'écrit autrement.
- **Relier tient maintenant quand deux engagements se ressemblent.** Deux prêts dans la même banque portent le même
  intitulé (« Prlv Sepa Banque Du Ponant ») et ne se distinguent que par leur référence. Relié depuis sa fiche, le
  second prêt apprenait la forme de l'intitulé : le premier, reconnu par la référence, gardait tous les
  prélèvements, et rien n'était nommé. L'engagement qu'on relie prend maintenant la forme de la référence, comme
  son voisin, et le montant le plus proche dit auquel revient chaque prélèvement. « Nouvel engagement », dans la
  même fiche, fait de même.
- **Un prélèvement que la banque a déjà nommé prend le nom de l'engagement auquel tu le relies**, avec ceux de même
  forme qui portaient ce nom : tu viens de dire à qui ils sont. Les autres noms donnés par la banque restent.
- **Pécule ne relie rien quand la liaison ne tiendrait pas**, et dit pourquoi : le prélèvement reviendrait à un autre
  engagement de même forme, dont le montant est plus proche — il le nomme, et il suffit de corriger le montant de
  l'un des deux, puis de relier de nouveau. Avant, la fiche répondait « 0 prélèvement nommé » sans un mot de plus.
  Un prélèvement déjà relié à cet engagement est dit tel.
- **Le message qui suit le geste compte juste** : « 3 prélèvements nommés » dit ce que la liaison vient de nommer.
  Il disait le plus souvent zéro, la reconnaissance étant rejouée une seconde fois avant de compter.

À savoir :

- Un outil de plus pour l'assistant et le serveur MCP : `link_debit` (un prélèvement, un engagement). Dans l'appli,
  rien n'est écrit avant « Confirmer » ; par le serveur MCP, il écrit aussitôt, comme ses autres actions. Une
  opération ou un engagement que le membre ne voit pas reçoit le refus d'un inconnu ; la confirmation ne compte que
  les prélèvements des comptes que le membre n'a pas masqués, et un engagement privé d'un autre membre qui
  l'emporterait n'est pas nommé. Un assistant déjà relié par MCP ne le voit qu'après avoir relu la liste des outils.
- Un engagement ne garde qu'une forme : celle qu'il portait est remplacée, et ce qu'elle avait nommé garde son nom —
  donc reste compté à l'engagement, qui retrouve ses opérations par ce nom. Un engagement qui n'avait qu'un « Motif
  du libellé bancaire » retrouve ensuite ses opérations par ce nom, plus par son motif ; la confirmation le dit.
- Seul un prélèvement se relie par ce geste : un achat par carte ou un virement se retrouve par le motif de libellé
  de l'engagement, comme avant.
- `POST /api/transactions/:id/name-debit` répond 400 pour une opération qui n'est pas un prélèvement, et 409, sans
  rien écrire, pour un prélèvement déjà relié à cet engagement, dont la forme ne se lit pas, ou qui reviendrait à un
  autre engagement ; `named` est le nombre d'opérations que la liaison a nommées.
- Les exemples de libellés, de références et de montants des essais et des commentaires du code sont des exemples
  fictifs, comme celui du champ « Forme du prélèvement SEPA ».

## 1.138.0

Aucune migration, aucun réglage nouveau pour qui héberge.

- **Un engagement garde ses prélèvements quand la banque change sa façon d'écrire.** Un engagement relié à ses
  prélèvements — par « Nommer ce prélèvement », ou reconnu d'office — les retrouve à la forme de leur libellé. Or
  deux connexions à la même banque n'écrivent pas le même libellé pour la même opération : l'une prend la référence
  du créancier (« 4410873 Ech0000012 Prt20260105 »), l'autre l'intitulé de la banque (« Prlv Sepa Banque Du
  Ponant ») et garde la référence dans le détail. Le foyer qui changeait de connexion gardait ses engagements, mais
  plus aucun prélèvement ne leur revenait : plus de nom, un « Dernier prélèvement » figé au mois du changement, des
  séries coupées en deux dans ce qui revient chaque mois, et un calendrier des prélèvements qui attendait encore ce
  qui était déjà passé. Pécule cherche maintenant la forme dans le libellé de l'opération et dans chaque ligne du
  libellé de la banque.
- **La référence passe devant l'intitulé.** L'intitulé de la banque nomme le créancier, la référence nomme le
  contrat : deux prêts dans la même banque, deux impôts du même Trésor public. Un prélèvement va à l'engagement
  dont la forme se lit dans sa référence, avant celui qui ne se lit que dans l'intitulé ; entre deux engagements de
  même forme, c'est le montant le plus proche, comme avant.
- **Un engagement nomme ses prélèvements dès qu'il est créé**, sans attendre la synchronisation suivante. Renommé,
  il renomme les opérations qui portaient son ancien nom. Retiré, il laisse à l'engagement qui les reconnaît encore
  — le doublon qu'on garde — les opérations qu'il avait nommées.
- **L'assistant sait retirer un engagement du budget** : un doublon, une ligne créée par erreur. Il dit lequel, et tu
  confirmes ; ses opérations gardent leur nom et leur catégorie. Pour un contrat qui s'arrête, le statut « Résilié »
  reste le bon geste : la ligne garde son historique.
- **L'assistant sait supprimer un document du coffre** : une copie, un fichier déposé par erreur. Il dit lequel, et
  tu confirmes ; le fichier part avec lui, et ce que Pécule y avait lu reste dans tes écrans.

À savoir :

- À la première reconnaissance qui suit la mise à jour — la synchronisation suivante, ou la correction d'un
  engagement —, des opérations changent de nom : celles que la nouvelle écriture de la banque avait laissées sans
  nom, ou sous le seul nom du créancier de l'intitulé, prennent le nom de leur engagement, et sa catégorie si elles
  n'en avaient pas. Un nom donné par la banque qui dit autre chose que l'intitulé n'est jamais remplacé, une
  catégorie déjà posée non plus.
- Une forme faite seulement de nombres (« onze chiffres ») ne se cherche pas dans les lignes du libellé de la
  banque : elle y prendrait le numéro de client de n'importe quel créancier. Une forme écrite à la main hors de
  celles que Pécule écrit — un choix, un joker, un groupe — reste cherchée dans le libellé seul, par la base, comme
  avant : le serveur ne joue lui-même que des formes dont le temps de recherche est borné.
- Ce que cette version ne répare pas : un créancier dont la référence change de forme d'un mois à l'autre. Son
  engagement se retrouve par son « Motif du libellé bancaire » une fois le champ « Forme du prélèvement SEPA » vidé
  (Budget, la fiche de l'engagement), ou en le reliant de nouveau depuis un prélèvement récent (« Nommer ce
  prélèvement », « Engagement existant »).
- Deux outils de plus pour l'assistant et le serveur MCP : `delete_commitment` et `delete_document`. Dans l'appli,
  rien n'est retiré avant « Confirmer » ; par le serveur MCP, ils écrivent aussitôt, comme ses autres actions, et
  ne se défont pas. Un engagement ou un document que le membre ne voit pas reçoit le refus d'un inconnu. Un
  assistant déjà relié par MCP ne les voit qu'après avoir relu la liste des outils.
- `GET /api/transactions/:id/debit-shape` : `commitment` est l'engagement dont la forme se lit dans le prélèvement —
  son libellé ou la référence que la banque garde à côté —, plus seulement celui dont la forme est celle du libellé.
  `GET /api/analysis/debit-series` : la clé d'une série (`key`) est sa forme et son montant, plus le libellé de son
  dernier prélèvement.

## 1.137.0

Aucune migration, aucun réglage nouveau pour qui héberge.

- **Un contrat prélevé en plusieurs fois reste un seul engagement.** Un fournisseur qui prélève l'électricité et le
  gaz à part — 60 € et 70 € le même jour, sous le même libellé — s'inscrit au budget en une ligne de 130 €. Pécule
  ne savait pas la lire ainsi. Sur l'écran Budget, la ligne disait « vu le 09/12 (−70 €) » : un seul des deux
  prélèvements, et pas toujours le même. Et l'assistant, qui rapprochait ce qui revient chaque mois des lignes du
  budget par leur seul montant, ne trouvait à 130 € ni la série de 60 ni celle de 70 : il les donnait pour
  absentes du budget, ou rangeait l'une sous l'abonnement d'à côté qui coûte 60 € par hasard.
- **L'écran Budget dit ce que le mois a porté.** Sur téléphone : « 130,00 € en décembre, en 2 prélèvements ». Sur
  ordinateur, la colonne « Dernier prélèvement » donne le jour du dernier, le total du mois et « ×2 », avec la
  phrase entière en bulle. Un engagement prélevé une seule fois dans le mois se lit comme avant.
- **Le motif de libellé d'abord, le montant ensuite.** Ce qui désigne les opérations d'un engagement est son
  « Motif du libellé bancaire » — ou le nom qu'il a donné à ses prélèvements. C'était déjà la définition de
  « Dernier prélèvement » et de ce qu'un contrat a coûté sur douze mois ; c'est maintenant aussi celle du
  rapprochement de ce qui revient chaque mois. Une série que le motif d'une ligne désigne appartient à cette
  ligne, quel que soit son montant, et une ligne peut en porter plusieurs. Les séries qu'aucun motif ne désigne se
  rapprochent au montant, comme avant.
- **L'assistant dit l'écart au lieu de conclure « hors budget ».** Une ligne inscrite à 40 € dont les paiements
  font 87,40 € par mois : il lit que la ligne existe, que son montant est à revoir, et propose de la corriger —
  jamais d'en créer une seconde. Dans l'appli, rien n'est corrigé sans « Confirmer » : un montant peut être arrondi
  exprès, ou porter une régularisation annuelle que les mensualités ne disent pas.

À savoir :

- `GET /api/budget` : `last_seen` porte, à côté de `date` et `amount`, `total` et `count` — ce que le mois du
  dernier prélèvement a porté en tout. Le même jour, « le dernier » est le plus gros des deux. Le jour est celui
  que le foyer a retenu pour ses statistiques (achat ou écriture de la banque) : un achat par carte à débit
  différé y est daté de l'achat si le foyer l'a choisi, plus du relevé à venir.
- `get_recurring` (assistant et serveur MCP) : `in_budget` dit `matched_by` (« motif » ou « montant ») et, pour
  une ligne désignée par son motif ou qui porte plusieurs séries, `line_series`, `line_total` et `gap` ;
  `budget_gaps` liste les lignes dont le montant s'écarte de plus de 15 % — et d'au moins 1 — du total de leurs
  séries. `get_budget` rend `total` et `count`. Aucun outil nouveau ; les descriptions changent : un assistant déjà
  relié par MCP les relit à sa prochaine connexion.
- Un engagement « Résilié » ou « Non compté » ne porte aucune série, même au motif d'une ligne en cours.
- Plusieurs lignes au même motif (deux contrats d'un même créancier, inscrits à part) : chaque série va à celle
  dont le montant est le plus proche du sien.
- Ce que cette version ne change pas : un engagement relié à ses prélèvements par leur forme (« Nommer ce
  prélèvement ») ne reconnaît que les opérations qui portent son nom. Si la banque se met à écrire ces
  prélèvements autrement — après un changement de source —, ils ne sont plus nommés : l'engagement ne les
  retrouve plus par son nom, et leur série se rapproche au montant, comme avant.

## 1.136.2

Aucune migration, aucun réglage nouveau pour qui héberge.

- **Corrigé : un document rangé par un import massif garde, lui aussi, ses identifiants masqués.** Le texte qu'un
  document garde pour la recherche et pour l'assistant ne porte ni IBAN, ni numéro de Sécurité sociale, ni numéro
  fiscal, ni long numéro de compte ou de contrat : ils y sont remplacés par « [masqué] », et le fichier d'origine
  reste intact dans le coffre. C'était vrai d'un fichier déposé seul, à l'écran ou par l'assistant. Ce ne l'était
  pas d'un fichier rangé par un lot (Documents → Coffre, « Imports », ou `scripts/importer.mjs`) : son résumé, ses
  faits clés et son texte étaient gardés tels quels. L'IBAN d'un mandat de prélèvement se lisait dans le texte d'un
  contrat, dans l'extrait d'une recherche, et l'assistant comme le serveur MCP le recevaient en lisant le document
  — alors que leurs outils disent ces identifiants masqués. Un lot masque maintenant ce qu'il range, par la même
  règle qu'un dépôt.
- **Les documents déjà rangés par un lot sont masqués d'eux-mêmes**, au premier démarrage de cette version : leur
  résumé, leurs faits clés et leur texte, une fois. Le fichier d'origine n'est pas touché, ni la date de dernière
  modification du document ; ce qui n'avait rien de sensible n'est pas récrit, et les documents déposés autrement
  étaient déjà masqués.

À savoir : après la mise à jour, un document rangé par un lot ne se retrouve plus en cherchant son numéro de
contrat ou de compte entier (onze chiffres ou plus) — comme les autres documents. Le fichier d'origine porte
toujours ces numéros : il s'ouvre depuis la fiche du document. La lecture d'un fichier par un lot se fait toujours
sur le fichier lui-même. Relu plus tard depuis sa fiche (« Extraire les données vers mes écrans »), un document
sans texte — une photo, un long scan — l'est d'après le texte que Pécule en a gardé, donc masqué : c'était déjà le
cas d'une photo déposée seule.

## 1.136.1

Aucune migration, aucun réglage nouveau pour qui héberge.

- **Corrigé : la taxe foncière d'un bien détenu en SCI n'est plus comptée « à ta charge ».** Depuis la 1.135.0, la
  fiche d'un bien et l'écran Impôts disent ce qu'une taxe foncière te coûte, d'après ta part du bien. Mais un
  « Bien détenu en SCI » n'est pas à toi directement : c'est la société qui en est propriétaire, et c'est elle qui
  paie l'avis. Pécule te comptait pourtant ta part des parts — toute la taxe, pour qui tient la SCI en entier —, et
  l'assistant lisait « la taxe foncière est à sa charge ». Pour un bien détenu en SCI, comme pour des parts de
  SCPI, d'OPCI, de financement participatif ou de groupement foncier, « À ta charge » dit maintenant « Rien — la
  société la paie », et la bulle l'explique.
- **Tu préfères compter ta part ?** La feuille d'un bien détenu en SCI (« Modifier ») pose la question « Qui paie
  la taxe foncière ? » : « Moi, pour ma quote-part » compte ta part de l'avis, « Moi, en entier » tout l'avis.
  Un choix déjà fait sur la fiche reste tel quel.
- **L'assistant et le serveur MCP lisent la même chose** : `get_property` et `get_taxes` disent que la société
  paie (`charge.basis` : `societe`), et `tax_payer` le change comme ailleurs.

À savoir : le chiffre « Taxes foncières » de l'écran Impôts baisse pour un foyer qui avait rangé une taxe foncière
sous un bien détenu en SCI sans dire qui la paie — elle n'y est plus comptée à sa charge. Le montant de l'avis,
lui, ne change pas.

## 1.136.0

Une migration (`0054_logements` : une table de plus, vide — aucun bien ne change par elle). Aucun réglage nouveau
pour qui héberge.

- **Un bien loué à plusieurs se saisit logement par logement.** Un immeuble de plusieurs logements, une maison
  divisée en appartements, une colocation où chaque chambre a son bail : jusqu'ici un bien n'avait qu'un loyer et
  qu'un bail, et tout s'y écrivait en un total. Sur la fiche d'un bien qui se loue, « Loué en plusieurs logements
  ou chambres ? » ouvre la feuille du premier — elle reprend le loyer et le bail déjà saisis sur le bien, rien
  n'est perdu ni compté deux fois —, puis « Ajouter un logement ou une chambre » ajoute les suivants. Chacun a son
  nom, son loyer, son type de bail, sa date de début, sa prochaine révision, son dépôt de garantie et sa surface.
- **Le loyer du bien devient la somme de ses logements loués.** Il ne se saisit plus sur le bien — la feuille du
  bien ne le demande plus, et dit où il se corrige —, et tout ce qui le lisait le suit sans rien changer : le
  rendement, ce que le bien laisse chaque mois, « Ta part », le patrimoine. La feuille d'un logement dit, avant
  d'enregistrer, ce que le loyer du bien deviendra.
- **Un logement vide se note « Vacant en ce moment »** plutôt que de se retirer : son loyer sort de celui du bien,
  et la fiche dit à côté ce que le bien rapporterait tout loué. « Retirer ce logement » est pour une saisie faite
  par erreur ; le dernier logement retiré rend au bien son loyer et son bail.
- **L'assistant tient aussi les logements** : « la maison d'Angers est louée en deux appartements, 620 au
  rez-de-chaussée et 580 à l'étage », « le locataire de la chambre 2 est parti ». Rien n'est écrit avant
  « Confirmer », qui dit le logement, ce qui change et le loyer du bien avant et après. Le serveur MCP a trois
  outils de plus (`add_rental_unit`, `update_rental_unit`, `delete_rental_unit`), et `get_property` rend les
  logements d'un bien.
- À savoir : les charges restent celles du bien, en une ligne — ce que tu paies pour lui. Pécule ne garde rien du
  locataire : un logement se nomme par ce qu'il est (« Rez-de-chaussée », « Chambre 2 »). Un bail déposé au
  coffre, lu par l'IA, complète toujours la fiche du bien, mais pour un bien loué par logements son loyer et son
  bail se saisissent sur le logement concerné : le document ne dit pas duquel il parle. Un bien porte quarante
  logements au plus. Des parts de SCI ou de SCPI ne se louent pas par logements.

## 1.135.0

Une migration (`0053_taxe_a_charge` : une colonne de plus sur les biens, vide d'origine — rien ne change pour un
bien qu'on ne touche pas). Aucun réglage nouveau pour qui héberge.

- **La taxe foncière « à ta charge ».** L'avis de taxe foncière porte le montant du bien entier, et c'est lui que
  Pécule garde. Mais pour un bien détenu à plusieurs, ou dont on n'a que la nue-propriété, ce n'est pas ce qu'on
  paie. La fiche d'un bien dit maintenant, en tête de sa taxe foncière, ce qui en est à ta charge : ta quote-part
  d'un bien en indivision (« 400 € — 33,33 % de l'avis de 2026 »), rien pour un bien dont tu n'as que la
  nue-propriété — c'est l'usufruitier qui la doit —, la part dont tu as l'usufruit sinon. L'écran Impôts a la même
  colonne, à côté du total de chaque avis, et son chiffre « Taxes foncières » dit ce qui t'en revient. Un bien à
  toi en entier ne change pas : rien ne s'y ajoute.
- **Une bulle l'explique, sans jargon.** À côté de « À ta charge », la pastille « i » dit en quelques phrases ce
  qu'est un nu-propriétaire, un usufruitier ou une quote-part, ce que Pécule en retient, et où dire autrement.
- **« Qui paie la taxe foncière ? »** Quand la règle n'est pas ce qui se fait chez toi — un parent usufruitier qui
  laisse la taxe à ses enfants, un frère qui la paie pour tous, un nu-propriétaire qui la règle quand même —, la
  feuille du bien (« Modifier ») laisse le dire : en entier, pour sa quote-part, ou quelqu'un d'autre. Elle ne pose
  la question que pour un bien qui n'est pas à toi en entier, ne propose que les choix qui changent quelque chose,
  et dit sous le choix ce qu'il compte. Pour un bien commun, le choix vaut pour le foyer, et ce qui en revient à
  chacun suit ses parts.
- **La feuille d'une taxe foncière rappelle quoi saisir** : le montant de l'avis, pour le bien entier — Pécule en
  retient ce qui est à ta charge.
- **L'assistant le sait aussi.** Il dit ce qu'une taxe foncière te coûte et pourquoi, et note qui la paie : « la
  taxe foncière de la maison de Nantes, c'est ma sœur qui la paie ». Rien n'est écrit avant « Confirmer ». Le
  serveur MCP a le même champ (`tax_payer`, sur `add_property` et `update_property`).
- **Corrigé : un centime d'écart entre la fiche d'un bien et le patrimoine.** La dette d'un bien financé par
  plusieurs crédits comptés pour une part était, sur sa fiche, l'arrondi de leur somme, et dans le patrimoine la
  somme de leurs arrondis. La fiche dit maintenant la dette que le patrimoine compte.
- **Corrigé : une page rechargée aussitôt après une correction montrait les chiffres d'avant.** Pour s'ouvrir sans
  attendre, l'appli garde sur l'appareil ses dernières listes, et ne les y écrit que deux secondes après un
  changement : une page rechargée avant rouvrait la liste d'avant la correction — les biens, le patrimoine, les
  comptes — et s'y fiait jusqu'à une minute. Ce que l'appareil rend est maintenant montré, puis toujours relu.
- Dans une infobulle, un guillemet, un « ? » ou un « % » ne reste plus seul au bout ou au début d'une ligne.
- À savoir : la règle est celle de la France — l'usufruitier doit la taxe foncière, et en indivision chacun la doit
  pour sa part — ; ailleurs, l'écran la dit comme un usage (« le plus souvent »), et le choix de la fiche fait foi.
  « À ta charge » est ce qui te revient à toi, dans la vue « Foyer » comme dans la vue « Moi ». C'est une lecture :
  ni le budget ni le patrimoine n'en sont changés. Les loyers ne changent pas non plus : ta fiche compte toujours
  ta quote-part du loyer — un loyer qu'un autre propriétaire garde pour lui ne se dit pas encore.

## 1.134.0

Aucune migration, aucun réglage nouveau pour qui héberge.

- **Une facture se relie à l'opération qui l'a payée, même quand rien ne se ressemble.** Un objet acheté d'occasion
  à un particulier, dont on garde la facture d'origine du premier acheteur : le virement est plus tardif, d'un autre
  montant, à un autre nom. Pécule ne propose que les opérations qui ressemblent à la facture — même montant ou même
  marchand, autour de sa date — et ne proposait donc rien ; la fiche d'une facture ne laissait pas en choisir une
  autre. Sous « Opérations reliées », un champ cherche maintenant parmi toutes tes
  opérations, par un mot du libellé ou de ta note, par le montant payé (« 120 », « 120,00 ») ou par le jour du
  paiement (« 05/11/2026 ») ; toucher l'opération relie la facture. Il en va de même d'un paiement en plusieurs fois
  ou d'un prix négocié. Le prix et le jour de ton achat restent ceux de l'opération ; la facture garde sa date et
  son prix d'origine, et la garantie affichée est la sienne.
- **Ta catégorie reste.** La catégorie des articles d'une facture ne se reporte sur l'opération reliée que si tu ne
  l'as pas classée toi-même : c'était déjà la règle, l'écran et le manuel ne le disaient pas — et l'on pouvait croire
  qu'un virement classé à la main changerait de catégorie en recevant sa facture. La fiche le dit, et l'assistant
  aussi : sa confirmation, avant « Confirmer », dit ce que deviendra la catégorie de l'opération — inchangée,
  remplacée par celle des articles, ou ventilée, avec le montant de chaque ligne.
- **L'assistant ne conclut plus qu'une facture « n'a pas été payée » parce que rien ne lui ressemble.** Il demande
  quelle opération l'a payée, la retrouve et propose de la relier, sans que le montant ni la date aient à
  correspondre. Jusqu'ici, il ne savait proposer que de noter la facture « aucune opération attendue ». Le serveur
  MCP reçoit les mêmes consignes.
- **Une facture reliée n'est plus notée « aucune opération attendue ».** La relier à la main décoche la case d'elle-même.
- Le message « Aucune opération proche (avant janvier 2026, Pécule n'a pas l'historique) » donnait une date qui
  n'était vraie pour aucun autre foyer, et fausse dès que l'historique remonte plus loin : il dit maintenant ce que
  Pécule a cherché.
- Ce que l'assistant lisait de la suppression d'une facture était inexact — l'opération ne « retrouve » pas un
  classement d'avant, elle garde la catégorie qu'elle porte : corrigé.

## 1.133.0

Une migration (`0052_parts_exactes` : les parts d'un bien et d'un crédit gardent douze décimales au lieu de quatre,
et celles qui n'étaient que l'arrondi d'un tiers, d'un sixième, d'un septième, d'un neuvième, d'un onzième ou d'un
douzième sont rendues à leur fraction). Aucun réglage nouveau pour qui héberge.

- **Un tiers est un tiers, au centime.** Une part gardait quatre décimales : un tiers valait 33,33 %, et le tiers
  d'un bien de 300 000 comptait 99 990 au lieu de 100 000 dans le patrimoine — dix de moins, et trois tiers ne
  faisaient pas le tout. Une part est maintenant exacte : « 1/3 », « 33,33 » ou « 33,3 » saisis dans la feuille
  d'un bien ou d'un crédit comptent un tiers exact, de même deux tiers, un sixième, un septième, un neuvième, un
  onzième, un douzième et leurs multiples. Toute autre fraction s'écrit telle quelle (« 1/24 », « 5/18 »). Les
  parts déjà enregistrées sont corrigées par la mise à jour : le patrimoine d'un foyer qui détient un tiers d'un
  bien change de quelques euros, vers le chiffre juste. L'écran dit toujours la part à deux décimales (« 33,33 % »).
- **La feuille rouvre une part comme elle est comptée** : « 1/3 » pour un tiers, « 50 » pour une moitié, « 12,5 »
  pour un huitième. Les raccourcis d'un tiers et de deux tiers écrivent la fraction dans le champ.
- **L'assistant corrige un crédit.** « Le prêt de la maison de Nantes est à nous deux, compte-le pour moitié à
  chacun », « rattache le prêt travaux à l'appartement d'Angers » : il change le nom d'un crédit, sa banque, le
  bien qu'il finance, sa part, le rend commun au foyer ou le répartit membre par membre — et, pour un crédit saisi
  à la main, son capital, son taux, sa durée, sa première échéance et son assurance. Rien n'est écrit avant
  « Confirmer », qui dit ce qui change, ce qui reste dû et la part de chacun. L'échéancier venu du tableau de la
  banque ne se corrige pas ainsi : il se remplace en déposant le nouveau tableau. Le serveur MCP a le même geste
  (`update_loan`). Jusqu'ici, un crédit ne se corrigeait qu'à l'écran.
- **L'assistant dit ce qui est compté pour toi.** Quand il lit un bien ou un crédit, ou vient d'en écrire un, sa
  réponse dit la part retenue et ce qu'elle vaut — « compté pour un tiers en nue-propriété : 60 000 dans ton
  patrimoine » —, plutôt que les seuls chiffres du bien entier. Et il signale un crédit compté pour une part plus
  grande que le bien qu'il finance — un prêt en entier à côté d'une moitié de maison : c'est juste pour un prêt
  pris seul, à corriger pour un prêt pris à plusieurs.
- **Le manuel dit où trouver sa quote-part** (« Suivre un bien immobilier ») : elle est dans l'acte — l'achat, la
  donation, l'attestation de propriété après une succession — ; en France, l'avis de taxe foncière dit l'indivision
  sans dire la part, et le service de la publicité foncière renseigne qui détient quoi et délivre la copie d'un
  acte. Il rappelle aussi qu'un prêt pris à plusieurs porte sa propre part, sur la fiche du crédit.
- À savoir : la part d'un droit fixée à la main (« ce que vaut ma nue-propriété : 60 % ») garde ses quatre
  décimales — c'est une estimation, pas une fraction d'acte. Une part saisie exprès à « 33 % » reste 33 %. Les
  relevés de patrimoine des jours passés ne sont pas refaits : la courbe prend le chiffre juste à partir du jour
  de la mise à jour.

## 1.132.0

Une migration (`0051_parts_par_membre` : deux tables de plus, la part de chaque membre sur un placement et sur un
crédit communs). Aucun réglage nouveau pour qui héberge.

- **Un bien commun n'est plus forcément à parts égales : une part par membre.** Dans la feuille d'un bien « Commun
  au foyer » (Immobilier → « Ajouter un bien », ou « Modifier »), on choisit « La même part pour chacun », comme
  avant, ou « Une part par membre » : un champ par membre, en pourcentage ou en fraction — 60 et 40, deux tiers et
  un tiers. Un champ laissé vide : ce membre n'en détient rien. Ce qui manque pour faire 100 % est à quelqu'un qui
  n'est pas du foyer, et la feuille le dit (« Alex 50 % · Camille 25 % · hors du foyer 25 % »). Elle refuse des
  parts qui dépassent 100 %, et dit pourquoi avant d'enregistrer.
- **Chacun voit sa part dans son patrimoine.** La fiche du bien donne ta quote-part, ce qu'elle vaut, et rappelle
  les parts de tous (« Parts des membres ») ; la liste et le patrimoine disent « ta part 60 % ». Un membre à qui la
  répartition ne donne rien garde la ligne, qui le dit : « aucune part à ton nom ». Les chiffres du bien restent
  ceux du bien entier.
- **Un crédit commun se répartit de même**, à part du bien qu'il finance : 70 et 30, ou tout pour l'un. Chacun voit
  sa part de ce qui reste à rembourser, et la fiche du crédit dit la part de chacun sous son nom.
- **L'assistant connaît la part de chacun** : « la maison de Nantes est à Alex pour 60 % et à Camille pour 40 % ».
  Il ajoute un bien ou un crédit réparti et corrige la répartition d'un bien après « Confirmer » — la confirmation
  dit la répartition d'avant, celle d'après et ce que chacun comptera —, et lit la part de chacun avec le bien ou
  le crédit. Le serveur MCP a les mêmes gestes.
- Le manuel (« Suivre un bien immobilier », « Suivre un crédit ») dit comment répartir ; on le trouve en cherchant
  « parts inégales » ou « répartition ».
- À savoir : rien ne change pour un bien ou un crédit déjà saisi — il garde la même part pour chacun tant qu'on ne
  choisit pas « Une part par membre ». Un membre ajouté au foyer après une répartition n'y a rien, jusqu'à ce
  qu'on la corrige ; la part d'un membre retiré du foyer n'est plus comptée par personne, et se lit « hors du
  foyer ». Le droit détenu (nue-propriété, usufruit) d'un bien réparti reste le même pour tous. Un
  placement qui n'est pas un bien — un livret, une assurance-vie communs — garde la même part pour chacun.

## 1.131.0

Une migration (`0050_demembrement` : quatre colonnes de plus sur les placements — le droit détenu, ce qu'il vaut
quand il est fixé à la main, la naissance de l'usufruitier, la fin de l'usufruit). Aucun réglage nouveau pour qui
héberge.

- **Un bien démembré se saisit : nue-propriété ou usufruit.** Dans la feuille d'un bien (Immobilier → « Ajouter un
  bien », ou « Modifier »), sous la détention, on choisit « Pleine propriété », « Nue-propriété » ou « Usufruit ».
  Pour un bien reçu par donation ou par succession dont un parent garde l'usage, c'est « Nue-propriété ». Le droit
  se combine avec l'indivision : un tiers de la nue-propriété se saisit par sa quote-part et par son droit.
- **Ton patrimoine compte ce que vaut ce droit, pas la valeur du bien.** En France, le barème fiscal le chiffre
  (article 669 du code général des impôts) : pour un usufruit à vie, tu donnes la date de naissance de
  l'usufruitier — à 70 ans, l'usufruit vaut 40 % du bien et la nue-propriété 60 % —, et Pécule refait le compte
  de lui-même quand l'âge change de palier ; pour un usufruit à durée fixe, tu donnes sa date de fin (23 % par
  période de dix ans qui reste), et à cette date la nue-propriété vaut le bien entier. « À la main » te laisse
  écrire le pourcentage de ton acte ou de ton notaire, en pourcentage ou en fraction ; hors de France, c'est la
  seule voie. La feuille dit le résultat avant d'enregistrer.
- **La fiche et le patrimoine le disent.** Sous le nom du bien : « Nue-propriété comptée à 60 % · En indivision ·
  ta part 33,33 % ». L'encart « Ta part » de la fiche donne le droit détenu, ce qu'il vaut et d'où vient ce
  chiffre, la valeur comptée, et à côté ce que vaudra ta part en pleine propriété, à la fin de l'usufruit. En
  nue-propriété, le loyer revient à l'usufruitier : la fiche ne t'en compte pas. Les chiffres du bien restent ceux
  du bien entier.
- **L'assistant connaît le droit détenu** : il ajoute un bien en nue-propriété ou en usufruit et corrige le droit
  d'un bien après « Confirmer » — la confirmation dit le droit d'avant, celui d'après et ce que ton patrimoine
  comptera —, et lit ce droit avec chaque bien. Le serveur MCP a les mêmes gestes.
- **La valeur qu'un autre membre garde pour lui ne se change plus depuis un bien commun.** Un bien commun dont la
  valeur est rangée chez un seul membre — ce que l'écran ne fait pas, mais qu'une reprise de données peut porter —
  ne montrait pas cette valeur aux autres, et leur feuille l'écrivait pourtant. Elle est maintenant refusée, avec
  la part et le droit détenu (« La valeur de ce bien est gardée par un autre membre du foyer… ») ; renommer le bien
  ne renomme plus ce placement, et retirer le bien le laisse à qui il est.
- Le manuel (« Suivre un bien immobilier ») dit comment saisir un démembrement ; on le trouve en cherchant
  « nue-propriété », « usufruit », « démembrement » ou « donation ».
- À savoir : le barème fiscal est celui des donations et des successions, pas un prix de marché ; « sans
  fraction », que la loi ne définit pas, est lu comme le lisent les notaires — une période de dix ans entamée
  compte en entier. Pécule ne lit pas encore le droit ni la quote-part dans un acte déposé : ils se saisissent.
- Ce qui suit : une part différente pour chaque membre sur un bien commun (60/40).

## 1.130.0

Aucune migration, aucun réglage nouveau pour qui héberge.

- **Un bien en indivision se dit et se saisit comme tel.** Dans la feuille d'un bien (Immobilier → « Ajouter un
  bien », ou « Modifier »), un bien qui est à toi se déclare « En entier » ou « En indivision » ; en indivision,
  la feuille demande ta quote-part, celle de l'acte : en pourcentage, par une des fractions courantes (1/2, 1/3,
  1/4, 2/3, 3/4, d'un geste) ou par une fraction écrite (« 1/6 »). Jusqu'ici la part se donnait dans un champ
  « Ta part (%) », sans que le mot « indivision » soit écrit nulle part : on ne la trouvait pas. À plusieurs dans
  le foyer, on choisit d'abord « À moi seul » ; un bien « Commun au foyer » garde la part comptée pour chacun, et
  son aide dit quoi saisir quand il est aussi en indivision avec quelqu'un qui n'est pas du foyer.
- **Le patrimoine et la liste des biens disent comment un bien est détenu** : « En indivision · ta part 33,33 % »
  ou « Commun au foyer · ta part 50 % », sous son nom. Le patrimoine écrivait « Bien commun » pour toute part,
  même celle d'un bien qui n'est qu'à toi, et pour des parts de SCI. Une part s'écrit avec ses décimales : un
  tiers est 33,33 %, plus 33 %.
- **La fiche d'un bien dit ce qui te revient.** Ses chiffres restent ceux du bien entier ; un encart « Ta part »
  donne à côté ta quote-part, ce qu'elle vaut, ta part du capital restant dû, ton équité et, pour un bien loué, ta
  part du loyer et ce qu'elle te laisse chaque mois. Chaque crédit y compte pour sa propre part : un crédit que tu
  as pris seul sur un bien détenu à plusieurs pèse en entier chez toi — la fiche lui appliquait la part du bien,
  et son équité n'était pas celle que comptait ton patrimoine. La somme de ces parts est ton patrimoine net.
- **L'assistant connaît la quote-part** : il ajoute un bien en indivision, corrige la quote-part d'un bien
  (« nous sommes quatre, pas trois ») après « Confirmer » — la confirmation dit la part d'avant, celle d'après et
  ce qu'elle vaudra —, et lit ce qui te revient de chaque bien. Le serveur MCP a les mêmes gestes.
- Le manuel (« Immobilier ») dit comment saisir une indivision ; on le trouve en cherchant « indivision »,
  « quote-part », « succession » ou « acheté à plusieurs ».
- Ce qui n'y est pas encore, et qui suit : un bien dont tu n'as que la nue-propriété ou l'usufruit, et une part
  différente pour chaque membre sur un bien commun (60/40).

## 1.129.1

Aucune migration, aucun réglage nouveau pour qui héberge.

- **Derrière un proxy en https, Pécule dit quand son adresse est restée en http.** `APP_URL` est l'adresse ouverte
  dans le navigateur, même si le proxy joint Pécule en http. Réglée en http alors que la page s'ouvre en https,
  personne ne pouvait entrer : la clé d'accès créée était refusée par « Erreur interne », et l'écran renvoyait à
  l'adresse en http, que le proxy ramenait à la même page. L'écran le dit maintenant avant tout geste — sur la page de
  connexion, sur un lien d'inscription, sur le lien du premier démarrage —, avec la ligne à poser
  (`APP_URL=https://…`) : il ne propose plus de créer un foyer ni une clé d'accès qui seraient refusés. Et un refus du
  serveur dit ce réglage, dans la langue de l'écran, à la place d'« Erreur interne ».
- **Le serveur le dit aussi dans son journal** : au démarrage, une ligne `[adresse]` quand `APP_URL` est en http sur
  une adresse publique — il démarre quand même, c'est un avertissement —, et de nouveau quand une demande arrive de la
  page en https. La commande « lien » le rappelle à côté du lien qu'elle donne (`warning`, avec `--json`).
- **Une page ouverte à une autre adresse garde son lien.** « Ouvrir … » mène à la même page, à l'adresse de
  l'installation : un lien d'inscription y garde son jeton. Il menait à l'accueil, et le lien était à rouvrir.
- **L'écran de connexion laisse un recours.** « Pas de clé d'accès sur cet appareil ? » dit par où entrer : un lien
  d'inscription, créé depuis un appareil déjà connecté (Réglages, « Mon accès ») ou donné par l'administrateur, et la
  commande « lien » de l'installation si personne ne peut plus entrer. Il se déplie de lui-même après un geste resté
  sans suite.
- L'écran d'entrée attend que le serveur ait dit son adresse avant de proposer quoi que ce soit. S'il ne répond pas,
  l'écran le dit, avec « Réessayer ».
- Une clé d'accès que le serveur refuse, à sa création ou à la connexion, donne « Clé d'accès refusée » ou « Connexion
  refusée » : la raison est au journal du serveur (`[acces]`), et plus aucune alerte « Erreur interne » n'est ouverte
  au suivi technique pour cela.
- Guide d'installation, `AGENTS.md`, `.env.example` et `compose.yaml` : `APP_URL` derrière un proxy, et la ligne de
  dépannage.

## 1.129.0

Aucune migration, aucun réglage nouveau pour qui héberge.

- **Un compte que tu crées peut aller à une autre personne du foyer dès sa création.** Les personnes sans
  connexion que le foyer déclare (Réglages → Membres : un enfant, par exemple) se proposent maintenant comme
  titulaire partout où un compte se crée : « Créer un compte à la main », « Nouveau compte… » à l'import d'un
  fichier de la banque, et la relecture d'un export de banque ou d'un relevé dans l'import de documents. Jusqu'ici
  ces listes ne proposaient que le compte commun, un membre, « Professionnel » ou « Autres » : le livret d'un
  enfant se créait sous un autre nom, puis se corrigeait par « Titulaire », dans Réglages → Comptes et banques.
- **La liste est la même partout**, celle de « Titulaire » : le compte commun, chaque membre, chaque autre
  personne du foyer, « Professionnel », « Autres ». Elle suit le foyer : une personne retirée de la liste n'est
  plus proposée, et les comptes qu'elle porte déjà la gardent.
- En italien, le champ « Compte » de ces écrans se lit « Conto », et non plus « Account ».

## 1.128.0

Aucune migration, aucun réglage nouveau pour qui héberge.

- **Le rôle d'administrateur se passe.** Jusqu'ici, le premier membre créé restait l'administrateur pour toujours :
  il ne pouvait ni se faire remplacer, ni être retiré du foyer. Dans Réglages → Membres, sous le prénom d'un autre
  membre, « Passer mon rôle d'administrateur… » le lui donne, après une question qui dit ce qui change : le nouveau
  règle aussitôt ce qui est réservé à l'administrateur, l'ancien reste membre du foyer avec ses données et ses
  accès, et les jetons d'administration qu'il avait créés cessent de fonctionner. Le geste n'est proposé que pour
  un membre qui peut entrer dans Pécule — une clé d'accès ou un mot de passe —, depuis l'appli seulement, par
  l'administrateur lui-même. Pour revenir en arrière, le nouveau rend le rôle par le même geste.
- **L'administrateur se reconnaît** : dans Réglages → Membres, son prénom porte la mention « Administrateur », que
  tous les membres voient.
- **Au retrait d'un membre, tu choisis à qui vont ses comptes bancaires.** Le retrait passe maintenant par une
  fiche, qui dit ce qui est supprimé et ce qui reste, puis fait choisir le titulaire des comptes qui portent son
  prénom : ils restent à son prénom, comme avant, ou vont à un membre — ils comptent alors dans son patrimoine et
  dans sa vue « Moi » —, au compte commun, ou sous « Professionnel » ou « Autres ». La fiche dit ce que chaque choix
  change. Un membre qui n'a encore rien dans Pécule part toujours d'une simple question.
- **Le titulaire d'un compte se change à la main.** Dans Réglages → Comptes et banques, un compte déplié porte
  « Titulaire », sous « Nom affiché » : à qui il est, pour tout le foyer. Pécule le déduit de l'intitulé quand le
  compte arrive ; c'est là qu'une erreur se corrige, ou qu'un compte resté au prénom d'un membre retiré change de
  main.
- **La sauvegarde se propose dans le geste.** La fiche du retrait dit de quand date la dernière sauvegarde et
  porte « Écrire une sauvegarde maintenant » : Pécule l'écrit avec les autres, sans quitter la fiche. Et la
  question qui confirme le retrait rappelle qu'il n'y en a aucune, ou que la dernière a plus d'un jour.
- Les portefeuilles crypto reliés par CoinStats restent au membre qui les a reliés quand le rôle d'administrateur
  change de main.
- Le manuel a un article de plus, « Passer le rôle d'administrateur », et ceux du retrait d'un membre et des
  réglages d'un compte sont à jour.

## 1.127.0

Aucune migration, aucun réglage nouveau pour qui héberge.

- **Un membre se retire du foyer.** Jusqu'ici, l'administrateur pouvait ajouter un membre et couper ses accès, mais
  rien ne le retirait : un proche ajouté par erreur, ou parti, restait dans la liste. Dans Réglages → Membres, sous
  le prénom d'un autre membre, « Retirer du foyer… » le retire, après une question qui dit ce qui part et ce qui
  reste. Réservé à l'administrateur, à l'écran seulement ; il ne se retire pas lui-même.
- **Ce qui n'est qu'au membre est supprimé** : ses accès — clés d'accès, mot de passe, appareils, applications
  connectées, lien de calendrier —, ses réglages, ses conversations avec l'assistant, et tout ce qu'il gardait en
  privé — documents, factures, bulletins, retraite, patrimoine, budget. Rien de privé ne devient commun, et rien
  n'en est montré à l'administrateur : la question dit seulement s'il y en a.
- **Ce qui est commun reste**, ses comptes bancaires compris, avec leurs opérations, toujours à son prénom. Ce qui
  tenait à un objet à lui est défait comme si l'on avait supprimé cet objet à l'écran : un crédit commun adossé à
  son bien en est détaché, un document commun rangé sous son bien ou sa retraite reste au coffre sans ce rangement,
  l'opération qu'une de ses factures payait n'est plus ventilée par elle.
- **Ses accords avec une banque sont retirés**, et signalés à Enable Banking : Pécule cesse de lire ces comptes par
  ces accords, un autre membre relie de nouveau la banque pour continuer. Ce qui a déjà été lu reste.
- **Ce geste ne se défait pas** : la question le dit, et seule une sauvegarde faite avant permet de revenir en
  arrière. Un retrait coupé en route — une panne — laisse un membre sans accès, encore dans la liste : le même
  geste le finit.
- « Couper ses accès » retire aussi la file des notifications gardée pour les appareils du membre, qui restait en
  base.
- **Une question longue ne sort plus de l'écran.** La feuille par laquelle Pécule pose une question avant un geste
  qui retire ou efface gardait tout son texte d'un bloc : sur un petit téléphone, une question longue dépassait le
  haut de l'écran et son titre était coupé. Son texte défile maintenant dans la feuille, et ses deux boutons
  restent en vue.
- Le manuel a son article, « Retirer un membre du foyer ».

## 1.126.0

Aucune migration, aucun réglage nouveau pour qui héberge.

- **Les catégories se tiennent à la main, sans IA.** Jusqu'ici, créer une catégorie, la renommer, la déplacer ou
  renommer un poste ne se demandait qu'à l'assistant : un foyer sans IA ne pouvait pas toucher à son classement, et
  l'écran des réglages le disait lui-même. Réglages → Classement porte désormais « Ajouter une catégorie » : son
  nom, son poste — un poste du foyer, ou « Nouveau poste… » —, son type (dépense, revenu, épargne, mouvement
  interne) et, si tu veux, une description.
- **Une catégorie se crée là où elle manque.** Dans la fiche d'une opération comme sur l'écran « À classer », sous
  la liste des catégories, « En créer une » l'ajoute sans quitter l'opération, qui y est classée aussitôt ; si tu
  viens de la chercher, son nom est déjà rempli (« Créer « Cantine » »).
- **Une catégorie se corrige en la touchant.** La liste des réglages range les catégories par poste, dit combien
  d'opérations chacune porte, et se filtre par un champ de recherche. La fiche d'une catégorie change son nom, son
  poste, son type et sa description ; ses opérations, ses règles et ses enveloppes la suivent. Changer son type
  change les totaux : la fiche le dit avant d'enregistrer. La description d'une catégorie s'écrit sous son nom ;
  celles du référentiel de départ, que seule l'IA lisait jusqu'ici, se lisent dans la langue du membre.
- **Un poste se renomme**, sous le poste déplié. Lui donner le nom d'un autre poste réunit les deux, après une
  question ; les enveloppes du budget posées sur lui le suivent.
- **Une catégorie qui ne porte plus rien se retire**, au bas de sa fiche, après une question. Tant qu'elle porte
  une opération, un article de facture ou une enveloppe, elle reste, et la fiche dit ce qui la retient, avec le
  lien vers ses opérations. Ses règles de classement partent avec elle, et une ligne du budget qui classait ses
  prélèvements ici cesse de le faire.
- **Une catégorie retirée ne revient pas.** Celle qu'une mise à jour de Pécule avait apportée n'est pas rendue au
  démarrage suivant ; « Annuler » sur un ancien classement ne la remet sur aucune opération ; une facture reliée
  ne reporte plus sur son opération la catégorie retirée d'un de ses articles. Et son code n'est jamais redonné à
  une autre : la catégorie créée ensuite dans le même poste prend le suivant.
- **L'assistant et le serveur MCP passent par les mêmes contrôles que l'écran** : un nom ne se donne qu'une fois —
  renommer une catégorie du nom d'une autre est refusé, et en créer une sous le nom qu'une autre porte déjà dans
  la langue du membre aussi —, un poste écrit à une majuscule ou un accent près, ou dans la langue du membre,
  rejoint celui du foyer au lieu d'en créer un second, et un outil de plus, `delete_category`, retire une
  catégorie qui ne porte plus rien, après confirmation.
- Le manuel (« Catégories et postes », « Tout remplir à la main ») décrit ces gestes.

## 1.125.0

Aucune migration, aucun réglage nouveau pour qui héberge.

- **L'estimation d'une pension donne le net.** « Estimer un scénario », sur l'écran Retraite, montre à chaque âge de
  départ ta pension nette par mois, et dessous son brut ; la carte d'un scénario estimé fait de même. Le net retire
  les prélèvements sociaux — la CSG, la CRDS, la contribution d'autonomie, et 1 % d'assurance maladie sur la
  complémentaire —, pas l'impôt sur le revenu. Tu n'as rien à régler : c'est le taux normal. Si le revenu de ton
  foyer lui donne un taux plus bas — médian, réduit, ou l'exonération —, tu le choisis sous « Affiner : enfants,
  autres régimes, prélèvements », où la feuille rappelle les revenus qui fixent chaque taux, pour une part et pour
  deux. L'écart d'un scénario avec l'estimation officielle du même âge se dit en net quand elle le donne.
- **Tes enfants comptent, si tu le dis.** Sous le même repli, vide d'origine : le nombre d'enfants nés ou élevés — à
  partir de trois, ta retraite de base et ta complémentaire gagnent 10 %, la complémentaire dans la limite de son
  plafond annuel — et les trimestres qu'ils te valent, huit au plus par enfant, si ton relevé ne les porte pas
  déjà : ils comptent pour ton taux et pour ta durée d'assurance, et ton salaire annuel moyen se calcule alors sur
  vingt-quatre années pour un enfant, vingt-trois pour deux ou plus, au lieu de vingt-cinq.
- **La pension d'un autre régime s'ajoute, sans que Pécule la calcule.** Fonction publique, indépendants, régimes
  spéciaux : tu indiques la pension brute par mois que leur relevé ou leur simulateur annonce, et elle s'ajoute au
  total à chaque âge. Tu peux dire aussi, parmi tes trimestres, ceux qui viennent de ces régimes : ils comptent
  toujours pour ton taux, mais plus dans la durée de ta retraite de base, qui ne se rapporte qu'à tes années au
  régime général.
- **Les points d'un relevé ancien sont complétés.** Quand ta situation officielle donne tes points Agirc-Arrco à
  une date passée, Pécule y ajoute ceux des années de carrière enregistrées depuis — ceux que ta carrière porte, à
  défaut ceux que ton salaire donne aux barèmes d'aujourd'hui. Un relevé de points vieux de trois ans faisait
  perdre trois années de points à l'estimation.
- **Un scénario estimé avant cette version est à recalculer.** Sa carte le signale : « Recalculer » lui donne son
  net, et rien n'est refait sans toi. Une ligne estimée dont tu corriges l'âge, le brut ou le net devient ton
  chiffre et sort du calcul.
- **L'assistant a les mêmes réglages.** Il peut donner au calcul tes enfants, la pension d'un autre régime et le
  taux de prélèvements de ton foyer, te rend le net et le brut de chaque âge, et sa confirmation dit ce qui a été
  retenu. Une hypothèse qu'il ne donne pas prend sa valeur d'origine, elle n'est pas reprise d'un calcul d'avant.
  Il sait aussi dire pourquoi une carrière incomplète gagne encore à attendre après l'âge du taux plein, même sans
  travailler — sa durée d'assurance est majorée à chaque trimestre —, et le manuel le dit.
- **Ce que le calcul ne compte toujours pas.** Un départ avant l'âge légal (carrière longue, handicap), le calcul
  de la pension d'un fonctionnaire, d'un indépendant ou d'un régime spécial, le minimum contributif, la surcote
  des parents, les trimestres à venir sans salaire (chômage, maladie), et l'impôt sur le revenu. Les taux et les
  plafonds sont ceux de 2026, relevés à la source ; la majoration de la complémentaire pour trois enfants est
  comptée à 10 % sur tous tes points, ce qui est un peu trop pour des points d'avant 2012. C'est une estimation,
  pas un chiffre de ta caisse.

## 1.124.0

Une migration, appliquée seule au démarrage : une colonne de plus, pour les hypothèses d'un scénario de retraite que
Pécule estime ; rien n'est repris dans ce qui est déjà enregistré. Aucun réglage nouveau pour qui héberge.

- **Pécule estime la pension d'un scénario de retraite.** Un scénario — partir plus tôt, cesser de travailler à tel
  âge — demandait jusqu'ici de recopier, âge par âge, la pension qu'un simulateur te donnait. Sur l'écran Retraite,
  « Estimer un scénario » la calcule. Tu donnes ton mois et ton année de naissance, ton salaire brut annuel à venir,
  ce qu'il gagne chaque année de plus que les prix et, si tu comptes t'arrêter avant ta retraite, l'âge où tu cesses
  de travailler ; la feuille part de ta carrière et de ta situation enregistrées — elle reprend d'elle-même ta
  naissance et ton dernier salaire quand elle les y trouve — et montre, à mesure que tu changes une hypothèse, ta
  pension brute par mois à chaque âge de départ, de ton âge légal à 70 ans : la retraite de base, la
  complémentaire, la décote ou la surcote. « Enregistrer le scénario » le range sous son nom, avec sa courbe et son
  écart avec l'estimation officielle du même âge. « Ajouter », en haut de l'écran, le propose aussi : « Un
  scénario que Pécule estime ». Pour un foyer qui vit en France ; ailleurs, rien ne change.
- **Ce que le calcul compte, et ce qu'il ne compte pas.** Il refait le calcul des caisses pour un salarié du
  secteur privé — le régime général et l'Agirc-Arrco : le salaire annuel moyen de tes vingt-cinq meilleures années,
  plafonnées et revalorisées, le taux, la décote, la surcote, la durée d'assurance, les points et leur coefficient —,
  avec les barèmes de 2026, relevés à la source. Le résultat est une pension brute, dans la monnaie d'aujourd'hui.
  Il ne compte pas un départ avant l'âge légal (carrière longue, handicap), la fonction publique, les indépendants
  ni les régimes spéciaux, le minimum contributif, les majorations pour enfants, les trimestres à venir sans
  salaire (chômage, maladie), ni le passage du brut au net : la feuille et le manuel le disent. C'est une
  estimation, pas un chiffre de ta caisse, et elle vaut ce que vaut ta carrière enregistrée : sans carrière, la
  feuille prévient que son chiffre est trop bas.
- **Un scénario estimé se recalcule.** Sa carte porte « Estimation de Pécule » et rappelle ses hypothèses ;
  « Recalculer » rouvre la feuille sur elles, pour en changer une. La carte signale d'elle-même quand le calcul ne
  donnerait plus les mêmes chiffres — ta carrière ou ta situation ont changé, ou les barèmes ont été mis à jour.
  Une ligne dont tu corriges l'âge ou la pension devient ton chiffre et sort du calcul. Et un scénario que tu as
  saisi à la main n'est jamais remplacé par une estimation : la feuille demande un autre nom.
- **L'assistant fait faire le calcul à Pécule.** Pour un scénario de retraite, il n'estime plus la pension de
  lui-même : il demande à Pécule le même calcul que l'écran, te le montre, et te propose de l'enregistrer — sa
  confirmation dit les hypothèses retenues, chaque ligne qu'elle pose et combien elle en remplace, et rien n'est
  écrit avant « Confirmer ». Un assistant relié par le serveur MCP a les mêmes outils.
- **Une décote ou une surcote se lit dans ta langue.** « Décote : 4 trimestres manquants », « Surcote : 8
  trimestres » et « Taux plein » restaient en français sur un écran en anglais, en allemand, en italien ou en
  espagnol ; écrites sous cette forme — celle d'une estimation de Pécule —, elles sont redites dans la langue de
  l'écran. Une remarque écrite autrement reste telle quelle.
- **La démo.** La retraite d'Alex y est maintenant calculée par cette règle : une carrière sans période qui se
  chevauche, des estimations officielles, un scénario estimé par Pécule (« Carrière complète ») et un scénario
  saisi à la main (« Arrêt à 55 ans »). Ses chiffres d'avant, écrits à la main, ne tenaient pas ensemble.
- **Impôts : deux retouches.** Un nombre de parts s'écrit comme un nombre de ta langue (« 2,5 », et non « 2.5 »).
  Sur téléphone, la première tuile coupait son année (« IR + PS sur les revenus 2… ») : elle s'intitule « IR + PS
  2025 », son infobulle dit le reste, et son libellé est raccourci de même dans les quatre autres langues.

## 1.123.0

Aucune migration, aucun réglage nouveau pour qui héberge.

- **Dans le Coffre, plusieurs documents se reclassent ou se suppriment d'un geste.** Après un import, il fallait
  ouvrir la fiche de chaque document, un par un, pour corriger son type ou le retirer. « Sélectionner », au bout de
  la ligne qui dit le nombre de documents, donne une case à chaque ligne : on coche celles qu'on veut, ou « Tout
  sélectionner », et une barre dit combien le sont, avec « Modifier », « Supprimer » et « Terminer ». Sur
  ordinateur comme sur téléphone.
- **« Modifier » donne à tous les documents cochés le même type, le même domaine, la même nature de contrat, le
  même rattachement ou la même visibilité.** Chaque champ part de « Ne pas changer » : seul ce qu'on y choisit est
  écrit, le reste de chaque document reste ce qu'il est — son titre, ses dates et son résumé ne se corrigent que
  dans sa fiche. « Rattaché à » propose les biens, les crédits et les placements que tu vois, ou « Rien » pour
  détacher.
- **« Supprimer » retire les documents cochés et leurs fichiers**, après une question qui dit combien.
- **Un geste ne touche que ce qu'on a sous les yeux.** Un document coché qu'un filtre ou une recherche fait sortir
  de la liste n'est plus compté, et le redevient s'il y revient. Quand la liste a une suite qui n'est pas affichée,
  le bouton le dit — « Sélectionner les 60 affichés » — au lieu de laisser croire que tout le coffre est coché ;
  « Afficher plus » montre la suite.
- **Tout, ou rien.** Si un des documents n'existe plus — supprimé entre-temps par un autre membre — ou n'est pas à
  toi, rien n'est écrit pour aucun, et l'écran le dit. Un rattachement est contrôlé comme dans la fiche : un bien,
  un crédit ou un placement que tu vois.
- Sur ordinateur : un clic en tenant Maj coche toutes les lignes depuis la dernière touchée ; un clic en tenant ⌘
  (Ctrl sur Windows et Linux) sur une ligne entre dans la sélection par elle, comme « Sélectionner » dans le menu
  du clic droit ; la touche Échap en sort. Entrer dans la sélection ne déplace aucune ligne du tableau : la barre
  prend la place de la ligne du compte.

## 1.122.0

Aucune migration, aucun réglage nouveau pour qui héberge.

- **La fiche d'un document porte son titre, et ses boutons sont en haut.** Elle s'appelait « Document », et ses
  boutons venaient après tout le reste : sur ordinateur, « Ouvrir » et « Modifier » étaient sous l'aperçu du
  fichier — il fallait défiler pour les atteindre, et la molette, au-dessus de l'aperçu, fait défiler le fichier
  et non la fiche. Le titre de la fiche est maintenant celui du document — sur deux lignes s'il est long, trois
  sur téléphone —, et « Ouvrir », « Modifier » et la corbeille viennent juste sous sa carte, suivis de « Extraire
  les données vers mes écrans », « Demander à l'assistant » et de la comparaison. Les faits clés et l'aperçu
  viennent ensuite.
- **La fiche dit d'où vient le fichier.** Une ligne donne son nom, son poids, le jour où il est entré au coffre
  et l'import qui l'a apporté — un lien qui y ramène. Rien de cela n'était montré.
- **Elle dit à quoi le document est rattaché, et y mène.** « Rattaché à », sur sa carte, nomme le bien, le crédit
  ou le placement et ouvre son écran. Et ce rattachement se corrige : dans « Modifier », « Rattaché à » propose
  les biens, les crédits et les placements que tu vois, ou « Rien » pour détacher le document. Il ne se corrigeait
  nulle part à l'écran.
- **D'un document à l'autre sans fermer la fiche.** Deux flèches à côté du titre mènent au document d'avant et à
  celui d'après, dans la liste telle que tu l'as filtrée et triée ; sur un clavier, les flèches gauche et droite
  font de même, et sur ordinateur la fiche dit son rang dans la liste. Au bout de ce qui est chargé, « suivant »
  va chercher la suite. Pendant que le détail d'un document arrive, sa carte est déjà là.
- **Une recherche range d'abord les documents dont le titre porte les mots cherchés.** L'ordre par pertinence
  compte les fois où un mot revient : un long acte qui cite deux mots vingt fois passait devant le document qui
  les a dans son titre. Le titre range d'abord, la pertinence ensuite.
- **L'assistant dit un rattachement par son nom.** Quand il propose de rattacher un document, sa confirmation
  écrit à quoi — le bien, le crédit, le placement, avant et après —, là où elle écrivait un genre et un
  identifiant ; et ce qui n'existe pas, ou que tu ne vois pas, est refusé avant « Confirmer ». Le serveur fait le
  même contrôle pour l'écran : un document ne se rattache qu'à un bien, un crédit ou un placement que le membre
  voit, là où un identifiant était écrit tel qu'il arrivait.
- La suppression d'un document est la corbeille à côté de « Modifier », après la même question ; ce n'est plus une
  ligne tout en bas de la fiche.

## 1.121.0

Aucune migration. Un réglage nouveau, dans l'appli et non dans `.env` : Réglages → Membres, « Entrer avec son
téléphone, par un code à taper », réservé à l'administrateur (son défaut est dit plus bas). Les applis de bureau
n'ont pas à être mises à jour pour en profiter : ces écrans sont ceux du serveur.

- **Entrer avec son téléphone : Pécule montre son propre QR code.** Là où l'écran ne sait pas présenter ta clé
  d'accès — l'appli de bureau reliée à un Pécule en ligne, un navigateur qui ne lit qu'une clé de sécurité, comme
  Firefox sous Linux —, l'écran de connexion propose « Se connecter avec mon téléphone ». Il montre un QR code et
  un code court. Ton téléphone scanne le QR code, tu t'y connectes comme d'habitude — avec la clé d'accès qu'il
  garde —, tu vérifies que le code court est le même des deux côtés, puis « Donner mon accord » : le téléphone te
  montre un autre code, de huit signes, à taper sur l'écran qui attend. Tu y es connecté, sans être passé par le
  navigateur de l'ordinateur.
- **Ce code dépanne aussi le passage par le navigateur.** Après « Ouvrir l'appli », la page du navigateur montre
  un code du même genre : si rien ne revient dans l'appli — une autre appli a pris le lien, le navigateur ne le
  suit pas —, tu le tapes dans la fenêtre qui attend, sous « Rien ne revient du navigateur ? ».
- **Ce code ne se donne à personne.** Il vaut cinq minutes, ne sert qu'une fois, et cinq codes faux le perdent ;
  il n'ouvre que l'écran qui a montré le QR code, et tombe si tu te déconnectes du téléphone entre-temps. La page
  où tu donnes ton accord le dit avant le geste : n'accepte que devant un QR code que tu viens de scanner
  toi-même, sur un écran que tu as sous les yeux — quelqu'un qui te demande ce code, par message ou au téléphone,
  veut entrer à ta place.
- **L'administrateur décide si son Pécule l'admet** (Réglages → Membres, « Entrer avec son téléphone, par un code
  à taper »). D'origine, c'est admis là où le mot de passe l'est. Dans un Pécule qui exige la clé d'accès de
  tous, c'est coupé tant que l'administrateur ne l'a pas admis lui-même, après une question qui dit pourquoi : un
  code, à la différence d'une clé d'accès, peut se dicter à quelqu'un. Rien ne change donc de lui-même pour une
  installation qui n'accepte que les clés d'accès ; et exiger la clé d'accès plus tard coupe de nouveau cette
  entrée. Coupée, l'écran ne la propose pas, et la page d'accord ouverte par un QR code le dit.
- Le QR code est dessiné sur ton écran par Pécule lui-même : la demande de connexion qu'il porte n'est envoyée à
  aucun service. Il n'est pas proposé à une adresse que seul l'ordinateur peut joindre (`localhost`) : un
  téléphone ne l'ouvrirait pas. L'appli de bureau qui garde son Pécule sur l'ordinateur n'est pas concernée.
- **Ouvrir Pécule plusieurs fois de suite ne ferme plus la connexion.** Le serveur compte les demandes
  d'identification d'une même adresse — soixante par quart d'heure —, et un foyer n'en a souvent qu'une. Il
  comptait aussi les deux lectures que fait chaque page en s'ouvrant : après une trentaine d'ouvertures, plus
  personne n'entrait pendant un quart d'heure, les lectures d'un membre déjà connecté étaient refusées elles
  aussi, et le refus s'écrivait en anglais. Ces lectures ne sont plus comptées ; tout ce qui essaie un mot de
  passe, une clé d'accès ou un code l'est toujours, comme avant. Et un refus se dit dans la langue de l'écran :
  « Trop d'essais : réessaie dans un quart d'heure. »

## 1.120.0

Aucune migration, aucun réglage nouveau pour qui héberge.

- **Dans le Coffre, tes documents sont en haut de l'écran.** Une grande zone de dépôt et une carte par import à
  relire les repoussaient sous le bas de la fenêtre. Dès que le coffre n'est plus vide, le dépôt est un bouton de
  l'en-tête — « Déposer » sur ordinateur, qui propose des fichiers ou un dossier, « Ajouter » sur téléphone —, et
  glisser des fichiers sur la fenêtre marche toujours. Les imports qui attendent ta relecture tiennent en une
  ligne : elle ouvre l'import, ou la liste des imports s'il y en a plusieurs. La grande zone de dépôt reste pour
  le coffre vide.
- **Le tri range tout le coffre, pas seulement ce qui est affiché.** Un clic sur l'en-tête d'une colonne ne
  triait que les soixante documents déjà chargés. Le tri est maintenant fait sur l'ensemble, pour chaque colonne :
  titre, type, domaine, rattachement, date, échéance. Sur téléphone, où il n'y avait pas de tri, une pastille
  « Tri » propose les mêmes.
- **Une recherche montre d'abord ce qui répond le mieux.** L'ordre par pertinence se perdait dès l'affichage. Et
  une recherche de moins de trois lettres, qui rendait tout le coffre comme si rien n'était cherché, cherche
  maintenant dans les titres, au début d'un mot — l'écran le dit.
- **Des filtres qui se combinent, et qui disent ce qu'ils gardent.** Sous la recherche, une seule rangée de
  pastilles : Domaine, Type, Année, Nature du contrat, Échéance à venir, Privés. Chaque choix affiche le nombre de
  documents qu'il garderait, compte tenu des autres filtres ; une pastille qui n'a rien à proposer ne se montre
  pas, « Tout effacer » les retire tous, et l'écran dit combien de documents restent. Avant, deux rangées
  d'étiquettes ne filtraient que par domaine et par nature, et le compte d'une nature ne tenait pas compte du
  domaine choisi.
- **La recherche et les filtres te suivent.** Ils restent en haut quand la liste défile, avec l'en-tête du
  tableau juste dessous sur ordinateur. Et ils sont gardés dans l'adresse de l'écran, avec le tri : le retour du
  navigateur, un lien ou un rechargement retrouvent la liste telle que tu l'avais rangée.
- **Chaque document dit à quoi il est rattaché, par son nom** — le bien, le crédit, le placement —, là où la
  colonne n'écrivait qu'un numéro pour un crédit ou un placement. Sur téléphone, le titre d'un document s'écrit
  sur deux lignes au lieu d'être coupé, son échéance est écrite en toutes lettres (« Échéance le… », « Échu
  depuis le… »), et chaque type de document a son icône.
- Deux petits défauts en moins : la fiche d'un document court n'écrit plus « Texte extrait (0 k caractères) »,
  et sur ordinateur les filtres ne sont plus coupés à droite dans une fenêtre étroite — ils passent à la ligne.

## 1.119.1

Aucune migration, aucun réglage nouveau pour qui héberge. Les applis de bureau n'ont pas à être mises à jour pour
en profiter : ces écrans sont ceux du serveur.

- **Retraite, « Situation officielle » : un nombre de trimestres se lit de la même façon d'où qu'il vienne.**
  Corrigé à la main ou lu sur un relevé, il s'affichait seul — « 96 » —, à côté d'un autre que l'assistant avait
  rangé avec son unité — « 172 trimestres ». Les deux se disent désormais « 96 trimestres » et « 172 trimestres »,
  et un nombre ne quitte plus son unité au bout d'une ligne étroite : c'est le libellé qui passe à la ligne.
- **Une information qui est une date se corrige dans un champ de date.** Dans « Ma situation officielle », une
  autre information dont la valeur est un jour — l'ouverture de tes droits, par exemple — se corrigeait dans un
  champ de texte, à écrire « 2049-07-01 », sous un nom suivi de « (date) ». Elle a le champ de date des autres,
  sous son seul nom.
- **Import massif : la liste d'un lot dit vrai sans qu'on ouvre chaque fichier.** Ce qu'un fichier changerait à ce
  qui est déjà enregistré — et la pastille « sûr », qui en dépend — datait de sa lecture : un autre fichier du lot
  validé entre-temps n'y paraissait qu'une fois le fichier ouvert, ou par « Valider ce qui est sûr ». La liste est
  maintenant relue quand un fichier est validé, quand une validation est annulée, et à la fin de « Valider ce qui
  est sûr » : deux simulations de retraite du même jour, la première validée, la seconde n'est plus dite « sûre »
  dans la liste. Dans un très gros lot, la relecture s'arrête après deux secondes ; ce qui reste se relit à
  l'ouverture du fichier, comme avant.
- **Pour qui publie Pécule : l'inscription d'une version au registre des serveurs MCP ne s'arrête plus devant un
  site qui ne répond pas.** Avant d'écrire, la dernière tâche d'une publication relit sur le site du projet la clé
  publique qui prouve son nom, et s'arrêtait si cette lecture échouait — en ne disant que « fetch failed ». Or
  c'est le registre qui lit cette clé, de ses propres serveurs : un site qui ne répond pas à la machine de la
  publication ne retient plus l'inscription, et la tâche dit ce qui s'est passé (connexion refusée, délai dépassé,
  nom introuvable, avec l'adresse jointe). Elle s'arrête toujours, avant de rien demander au registre, si le site
  sert une autre clé que celle de la publication, ou n'en sert plus.

## 1.119.0

Aucune migration, aucun réglage nouveau pour qui héberge. Les applis de bureau n'ont pas à être mises à jour pour
en profiter : ces écrans sont ceux du serveur.

- **L'appli de bureau reliée à un Pécule en ligne : la connexion peut passer par un autre navigateur que celui
  qui s'ouvre.** L'appli ouvre le navigateur du système, qui n'est pas toujours celui qui sait présenter ta clé
  d'accès — sous Linux, Firefox ne lit qu'une clé de sécurité, là où Chrome montre le QR code pour ton téléphone.
  Pendant qu'elle attend, la fenêtre propose « Copier le lien », à côté de « Rouvrir le navigateur » : l'adresse
  de ta demande, à coller dans un autre navigateur du même ordinateur. Tu t'y connectes comme d'habitude, et
  « Ouvrir l'appli » te ramène dans l'appli, connecté. La page d'un navigateur qui ne lit qu'une clé de sécurité
  le propose aussi, sous sa note. Si la copie est refusée, le lien se montre, à copier à la main.
- **La demande de l'appli ne se perd plus en route.** Ouverte dans un navigateur où tu n'es pas connecté, elle
  renvoyait à la page de connexion, dont l'adresse ne la portait plus : copiée dans un autre navigateur, cette
  adresse faisait entrer dans le Pécule de ce navigateur, et l'appli attendait un retour qui ne venait pas.
  L'écran de connexion se montre désormais à l'adresse même de la demande : copiée de la barre d'adresse ou par
  « Copier le lien », rechargée, elle mène à la même page d'accord, avec le même code. « Ce n'est pas toi ? »
  y ramène aussi, au lieu de l'accueil de la connexion.

## 1.118.1

Aucune migration, aucun réglage nouveau.

- **Un filtre choisi dans le Coffre ou dans les Factures se lit de nouveau, sur ordinateur.** Sous un thème de
  l'année — Noël, Halloween, la rentrée et les autres —, l'étiquette qu'on venait de choisir sous la recherche
  (« Immobilier », « Habitation », « Sous garantie »…) devenait un pavé de couleur sans texte : son nom s'écrivait
  dans la couleur du thème, sur un fond de cette même couleur. En sombre, sans aucun thème, le même filtre s'écrivait
  en foncé sur un fond foncé. Il est maintenant ce qu'il devait être : une pastille pâle au filet de couleur, son nom
  dans la couleur de l'appli, sous tous les thèmes, en clair comme en sombre. Sur téléphone, où le filtre choisi est
  un aplat de couleur au texte blanc, rien ne change.

## 1.118.0

Aucune migration, aucun réglage nouveau pour qui héberge.

- **Ta situation officielle de retraite se saisit et se corrige à la main.** Les trimestres enregistrés, ceux
  qu'il te faut, l'âge légal de ton départ, celui du taux plein et la date de départ au plus tôt n'arrivaient
  jusqu'ici que par un document déposé au coffre ou par l'assistant : sans IA, cette partie de l'écran Retraite
  restait vide, et un chiffre mal lu ne se corrigeait pas. « Ma situation officielle » les demande en quelques
  champs — un âge en années et en mois, comme sur un relevé —, avec la date du relevé d'où ils viennent ;
  « Ajouter une information » en note une de plus, sous le nom que tu lui donnes (des points de retraite
  complémentaire, par exemple). Le crayon de « Situation officielle » rouvre la feuille : on corrige un chiffre, on
  vide un champ pour le retirer. Ce qu'un document a apporté s'y corrige de la même façon, et reste rangé comme il
  l'était.
- **Ta carrière aussi, année par année.** « Une période de carrière » demande l'année — ou plusieurs d'affilée au
  même endroit —, l'employeur ou le régime, le revenu annuel, les trimestres (4 au plus par année) et les points.
  « Ajouter une période », au-dessus de la carrière, en ajoute une autre ; le crayon d'une période la corrige, et
  « Retirer cette période » la retire, après une question. Pécule refuse deux périodes du même nom, une année à
  venir, et plus de trimestres qu'une période ne peut en compter.
- **« Ajouter », sur l'écran Retraite, propose tout ce qui s'y saisit.** Une estimation officielle, un scénario, ta
  situation officielle, une période de carrière — et, en tête, le document à déposer quand le foyer a une IA. Un
  membre qui n'a encore rien y trouve les trois premiers gestes.
- **Une section qui n'a rien à montrer dit par où commencer.** La situation, les estimations officielles et la
  carrière restent à l'écran même vides, avec ce qu'elles montreront et le bouton pour les remplir — sur ordinateur,
  le tableau des estimations affichait « Aucune ligne ».
- **L'assistant corrige ta carrière et ta situation.** Il change un revenu, des trimestres ou l'employeur d'une
  année sans toucher au reste, retire une période, corrige ou retire un fait de ta situation — toujours après
  « Confirmer », et sa confirmation dit chaque chose écrite ou retirée. Un assistant relié à Pécule par son serveur
  MCP dispose des mêmes outils.
- **Deux simulations de retraite du même jour ne s'écrasent plus sans rien dire.** Deux estimations faites le même
  jour dans le même simulateur — l'une officielle, l'autre sur une hypothèse — portent les mêmes lignes, « Départ à
  64 ans », « Départ à 65 ans ». Déposées au coffre, la seconde validée remplaçait la première, et sa relecture
  n'en disait rien. La relecture montre désormais chaque estimation que le document remplacerait, avec le montant
  d'avant et celui d'après, et dit quoi faire : lui donner un nom de scénario, s'il repose sur une autre hypothèse
  — ses lignes vont alors sous « Mes scénarios », à côté des estimations officielles. Un tel fichier n'est plus
  validé par « Valider ce qui est sûr ».
- **Le nom du fichier peut nommer le scénario.** Un simulateur officiel n'écrit pas toujours, dans le document,
  l'hypothèse qu'on lui a fait jouer. Si le nom du fichier la donne — « scénario arrêt à 55 ans » —, l'IA propose ce
  nom dans le champ « Scénario » de la relecture, et le signale parmi ses doutes : il se corrige ou se vide là.
- **La relecture d'un document dit ce que Pécule contient à l'instant où on l'ouvre.** Ce qu'un document changerait
  à l'existant était noté à sa lecture : un fichier du même lot validé entre-temps n'y paraissait pas. C'est relu à
  l'ouverture du fichier, pour tous les types de documents.
- **Un graphique à barres qui n'a qu'une barre ne la dessine plus sur toute sa largeur.** Avec une seule période de
  carrière, la barre des revenus prenait tout le graphique ; elle garde désormais une largeur de barre. Cela vaut
  pour tous les graphiques de ce genre : la carrière, l'impôt et les taxes foncières par année, le patrimoine
  projeté par scénario.
- **L'axe de ces graphiques n'écrit plus deux fois la même graduation.** Sous dix mille, il arrondissait au millier
  — « 2 k€ » pour 1 650 comme pour 2 200, sur les taxes foncières par année ; il garde alors une décimale.

Pécule ne calcule toujours ni tes trimestres ni ta pension : la situation officielle et les estimations sont les
chiffres de ta caisse de retraite, recopiés ou lus dans ses documents.

## 1.117.0

Aucune migration, aucun réglage nouveau pour qui héberge.

- **Quand Pécule lit un document, ça se voit.** Jusqu'ici, un dépôt ne laissait qu'un « import en cours » écrit
  en petit, parmi d'autres informations : on ne savait pas si quelque chose se passait. Désormais, à l'instant où
  ton dépôt est pris — glissé sur la fenêtre, choisi dans le Coffre, ajouté depuis le téléphone, une facture —, le
  pourtour de l'écran s'éclaire une fois, dans les teintes de l'appli. Puis l'écran de l'import s'ouvre sur un
  encart, « Pécule lit tes documents » : un anneau qui tourne, le nom du fichier en cours, une jauge et le compte
  des fichiers faits (« 3 sur 12 »). La ligne du fichier lu s'anime, celles qui attendent restent calmes.
- **Tu peux aller ailleurs : la lecture continue, et Pécule te dit quand elle est finie.** L'encart le rappelle.
  Dans le Coffre, l'import qui lit a sa carte — « Lecture en cours · 3 sur 12 », avec « Suivre » pour y revenir —
  et sa ligne dans l'onglet « Imports ». Quand la lecture se termine pendant que tu es sur un autre écran, un
  message le dit — « Lecture terminée : 2 fichiers à relire » — avec « Relire », qui t'y ramène. Resté sur l'import,
  c'est l'encart qui dit ce qu'elle laisse, avec « Voir ce qui est à relire ».
- **La fin d'une lecture dit ce qu'il en est.** « Tout est à sa place » n'est écrit que si c'est vrai : un fichier
  qui n'a pas pu être lu, ou un document rangé au Coffre sans que ses données aient pu être tirées — non reconnu,
  ou pas celui qu'on attendait — est compté dans l'encart (« 1 fichier rangé avec une remarque »), et le message
  de fin dit alors « 1 fichier demande un coup d'œil », sans le vert d'une réussite. La ligne du fichier dit
  pourquoi.
- **Une facture ajoutée, un document déposé depuis le téléphone : une note tant que Pécule lit.** Elle reste en
  haut de l'écran, avec le nom du fichier, jusqu'à ce qu'il soit rangé. Sur la fiche d'un document du Coffre,
  « Extraire les données vers mes écrans » fait de même : l'éclat, puis l'import suivi.
- **Sur ordinateur, la zone de dépôt du Coffre dit qu'elle prend tes fichiers**, avec une jauge de l'envoi, au
  lieu d'une ligne de texte. Et si des fichiers ne sont jamais arrivés — un envoi coupé —, l'import le dit, et
  propose de les déposer de nouveau, sans faire croire qu'une lecture est en cours.
- Rien ne tourne en continu autour de l'écran : l'éclat ne dure qu'un instant. Avec le réglage « moins
  d'animations » de ton appareil, il s'allume sans tourner, les anneaux et les reflets se figent, et les jauges
  restent. Sans fournisseur d'IA, les mots suivent : Pécule « range », il ne « lit » pas.

## 1.116.2

Une version pour la publication de Pécule elle-même : rien ne change à l'écran, ni dans un navigateur, ni dans les
applis de bureau. Aucune migration, aucun réglage nouveau pour qui héberge.

- **L'appli pour Windows est fabriquée et essayée sur deux machines à la fois, au lieu d'une.** Une seule machine
  Windows de GitHub jouait tout à la suite — les essais de Pécule sous Windows, ceux de ce qui tourne sans
  fenêtre, puis la fabrication de l'appli et de son installateur, et leurs essais — : de trente-quatre à
  quarante-quatre minutes selon la machine reçue, la plus longue attente d'une version. Ce qui ne demande pas
  l'appli fabriquée se joue désormais sur une seconde machine, en même temps, en neuf à douze minutes ; la
  première, délestée d'autant, fabrique l'appli et son installateur et les essaie. Une version attend ainsi de
  cinq à dix minutes de moins, selon les machines reçues. Rien n'est essayé en moins : les mêmes essais, les mêmes
  contrôles, et l'installateur joint à la version reste celui qui vient d'être fabriqué et essayé, sur la même
  machine. Ce qui retient une version ne change pas non plus : sans l'une de ses trois applis, fabriquée et
  essayée, elle ne sort pas.

## 1.116.1

Aucune migration, aucun réglage nouveau.

- **Un document de retraite déposé au coffre est lu de nouveau par l'IA.** Depuis la 1.116.0, un relevé de carrière
  ou une estimation de retraite n'était plus lu : le fichier restait en erreur, « Lecture impossible », avant même
  que l'IA ait ouvert le document. Le champ « Scénario », ajouté à ce que Pécule demande à l'IA pour ces documents,
  faisait dépasser d'un cran ce que le fournisseur accepte dans une demande. Les autres documents — bulletins, avis
  d'impôt, relevés, contrats — n'étaient pas touchés, et rien de ce qui est enregistré n'a été abîmé. Un fichier
  resté en erreur se relit par « Relire le fichier », dans sa fiche, sans le redéposer.

## 1.116.0

Une migration, appliquée seule au démarrage : une colonne de plus pour le nom d'un scénario de retraite, rien n'est
repris dans ce qui est déjà enregistré. Aucun réglage nouveau pour qui héberge.

- **Chaque membre construit ses scénarios de retraite, et les voit.** Un scénario est une hypothèse qu'on se donne
  — partir plus tôt, passer à temps partiel, cesser de travailler à tel âge — avec la pension qu'on en attend à
  chaque âge de départ. L'écran Retraite ne connaissait jusqu'ici que trois noms, écrits d'avance : un scénario
  nommé autrement n'avait pas de courbe, ou se retrouvait rangé sous le nom d'un autre, et rien ne permettait d'en
  renommer un ni de le retirer d'un geste. Il y a désormais une section « Mes scénarios » : « Ajouter un scénario »
  lui donne un nom, un âge de départ, la pension par mois et, si l'on veut, l'hypothèse en quelques mots ;
  « Ajouter un âge de départ », sur sa carte, lui en donne un de plus ; le crayon ouvre « Modifier le scénario »
  — son nom et son hypothèse, pour toutes ses lignes — et « Retirer ce scénario » le retire en entier, après une
  question, sans toucher aux estimations officielles. Chaque ligne dit l'écart avec l'estimation officielle du même
  âge, quand il y en a une. Un membre qui n'a encore aucun scénario voit ce que c'est et comment commencer. Les
  scénarios d'un membre restent les siens : les autres membres du foyer ne les voient pas.
- **Le graphique trace une courbe par scénario, sur téléphone aussi.** La pension selon l'âge de départ montre la
  courbe des estimations officielles et celle de chaque scénario, chacune sous son nom ; sur téléphone, où l'écran
  n'avait pas de graphique, il est là, avec ses âges en chiffres.
- **L'assistant construit un scénario avec toi, le renomme et le retire.** « Le construire avec l'assistant », sous
  « Mes scénarios » quand le foyer a une IA, lui demande de te questionner sur ton hypothèse, d'estimer la pension
  aux âges qui comptent, puis de te proposer d'enregistrer le scénario sous un nom. Sa confirmation montre ce
  qu'elle écrit : le nom, l'hypothèse, et la pension à chaque âge. Il sait aussi renommer un scénario, changer son
  hypothèse ou le retirer — toujours après « Confirmer ». Un assistant relié à Pécule par son serveur MCP dispose
  des mêmes outils.
- **Une étude personnelle déposée au coffre se range comme un scénario.** À la relecture d'une estimation de
  retraite, le champ « Scénario (vide : estimation officielle) » lui donne un nom : validées, ses lignes vont sous
  « Mes scénarios ». Laissé vide, le document reste ce qu'il était, une estimation officielle.
- **Une estimation officielle lue dans un document n'est plus montrée comme un scénario.** Les estimations d'un
  relevé déposé au coffre s'affichaient sous l'étiquette « Scénario », leur âge s'écrivait « 64 ans ans », et un
  chiffre clé sans âge connu disait « Pension à ? ans ». Elles sont rangées avec les estimations officielles, les
  âges s'écrivent une fois, et un chiffre qui manque n'est plus montré.
- **Pécule ne calcule pas ta pension.** Le chiffre d'un scénario est celui que tu saisis — le simulateur de ta
  caisse de retraite sait jouer une hypothèse — ou une estimation de l'assistant, qui reste une approximation :
  l'écran et le manuel le disent. Un scénario enregistré avant cette version garde ses lignes ; il prend pour nom
  le début de leur libellé, et se renomme d'un geste.

## 1.115.4

Aucune migration, aucun réglage nouveau pour qui héberge.

- **L'écran de connexion dit, avant le geste, qu'un navigateur ne lit ici qu'une clé de sécurité.** Tous les
  navigateurs ne savent pas aller chercher une clé d'accès là où elle est gardée. Sur un ordinateur, la plupart
  lisent celle d'un téléphone en montrant un QR code ; Firefox sous Linux, lui, ne lit qu'une clé de sécurité, celle
  qu'on branche à l'ordinateur — et demande d'« appuyer sur sa clé de sécurité », sans QR code ni rien d'autre : qui
  garde sa clé d'accès dans son téléphone restait devant ce message, sans savoir quoi faire. Pécule pose désormais
  la question au navigateur. Là où il répond qu'il ne lit qu'une clé de sécurité, l'écran de connexion le dit sous
  son bouton, et dit ce qui marche à la place : le mot de passe, s'il est admis — et, pour qui n'en a pas, où le
  choisir depuis l'appareil qui garde sa clé (Réglages → Mon accès) —, sinon un autre appareil ou un autre
  navigateur. L'écran où l'on crée sa clé d'accès et Réglages → Mon accès le disent de même. Le bouton de la clé
  d'accès reste : une clé de sécurité, ou un gestionnaire de mots de passe greffé au navigateur, s'en servent. Un
  navigateur qui ne répond pas à la question, ou qui répond « oui » à tout pour ne pas se laisser reconnaître, ne
  reçoit pas ce texte. Relevé dans Firefox 153.9 ESR et 162.0 sous Linux, où l'écran a été essayé.
- **Dans l'appli de bureau ouverte sur un Pécule en ligne, le mot de passe reste à portée pendant qu'elle attend le
  navigateur.** L'écran « Ton navigateur s'est ouvert… » ne proposait que de rouvrir le navigateur ou d'annuler :
  il fallait annuler pour retrouver « Se connecter avec un mot de passe ». Le lien y est désormais, pour un Pécule
  où un mot de passe est admis. Et la fenêtre ne dit plus que le navigateur « sait » présenter une clé d'accès — elle
  n'en sait rien : elle dit que la connexion passe par lui, et c'est sa page de connexion qui dit ce qu'il sait
  faire. Le manuel et le guide de l'appli pour Linux le disent aussi ; sous Linux, le navigateur que l'appli ouvre
  est celui que le système tient pour le navigateur par défaut.

## 1.115.3

Une version pour la publication de Pécule elle-même : rien ne change à l'écran, ni dans un navigateur, ni dans les
applis de bureau. Aucune migration, aucun réglage nouveau pour qui héberge.

- **Une version ne repart plus de zéro quand GitHub n'a pas de machine Mac à donner.** L'appli pour Mac se fabrique
  et s'essaie sur une machine Mac de GitHub, qui ne vient pas toujours : quand aucune ne se libère en un quart
  d'heure, GitHub annule la demande, et toute la publication — les trois applis, leurs essais — était à refaire. La
  demande est désormais refaite d'elle-même, jusqu'à deux fois, pendant que les applis pour Windows et pour Linux
  avancent : une version attend au pire une demi-heure de plus, au lieu de tout rejouer. Ce qui retient une version
  ne change pas : sans l'une de ses trois applis, fabriquée et essayée, elle ne sort pas, et un essai qui échoue ne
  se rejoue jamais de lui-même. Sur GitHub, le flux d'une publication passée par là s'affiche « annulé » alors que
  la version est sortie : c'est la demande refusée qui lui donne ce nom.
- **L'appli pour Linux est essayée en entier sur Ubuntu 24.04 et 26.04 à chaque version, et plus sur
  Ubuntu 22.04.** Elle reste fabriquée sur Ubuntu 22.04, le plus ancien système qu'elle vise, et Pécule et sa base y
  sont toujours lancés à chaque version, sans fenêtre. Mais la fenêtre elle-même n'y est plus ouverte à chaque
  version : GitHub retire sa machine Ubuntu 22.04 le 17 avril 2027, et chaque machine d'essai de plus est une
  demande qui peut rester sans réponse et retenir une version. Le guide de l'appli pour Linux le dit.

## 1.115.2

Une version pour l'appli pour Linux : rien ne change dans un navigateur, sur un téléphone, ni dans les applis pour
Mac et pour Windows. Aucune migration, aucun réglage nouveau pour qui héberge.

- **L'icône de Pécule, fenêtre fermée, est toujours annoncée au bureau.** Sous Linux, quand quelque chose attend
  dans « À traiter », l'icône que Pécule garde dans la zone des icônes prend un point rouge, et le bureau en est
  prévenu. La bibliothèque qui publie cette icône tenait l'annonce pour faite dès qu'un programme avait relu
  l'icône entre le changement et son annonce : sur un bureau où deux programmes la lisent, l'un pouvait garder
  l'image d'avant jusqu'au changement suivant. Le défaut a été signalé à son auteur le 11 décembre 2026 ; il l'a
  corrigé et publié le jour même (ksni 0.3.9), et Pécule prend cette version. Merci à lui.

## 1.115.1

Une version pour qui installe Pécule avec Docker et vérifie ce qu'il installe : rien ne change à l'écran, ni dans un
navigateur, ni dans les applis de bureau. Aucune migration, aucun réglage nouveau pour qui héberge.

- **Le numéro d'une version ne change plus d'image.** Depuis la 1.114.1, l'image Docker ne reçoit ses étiquettes
  qu'une fois attestée. Il restait un cas : une publication interrompue juste après — au moment de créer la version
  sur GitHub, par exemple — puis rejouée reconstruisait l'image et déplaçait vers la nouvelle le numéro de la version
  (`1.115.1`), que quelqu'un avait pu tirer entre-temps. Désormais, une publication rejouée reprend l'image que ce
  numéro désigne déjà au registre, sans la reconstruire : elle vérifie d'abord que cette image a bien été attestée
  par le dépôt, pour le commit et l'étiquette de la version, et s'arrête sinon. Et rien ne pose plus ce numéro sur
  une autre image que celle qu'il désigne. Ce cas ne s'est pas présenté : c'est une porte fermée d'avance.
- **Deux paquets à jour**, avec leurs correctifs : celui par lequel Pécule parle à l'API de Claude
  (`@anthropic-ai/sdk` 1.18.0) et l'outil qui construit l'écran (`vite` 8.4.2).

## 1.115.0

« S'abonner » se trouve maintenant là où l'on regarde un calendrier, et ton agenda peut recevoir, en plus de
l'échéancier, ce qui est attendu sur tes comptes. Aucune migration, aucun réglage nouveau pour qui héberge.

- **« S'abonner », dans Analyse → Calendrier et en haut de l'Échéancier.** L'abonnement d'un agenda (Calendrier
  d'Apple, Google Agenda, Outlook…) existait, rangé dans Réglages → Accès extérieurs, où peu de monde allait le
  chercher. Un bouton l'annonce désormais à côté du mois dans le calendrier de l'Analyse, dans le titre de la carte
  « Le calendrier du mois » sur téléphone, et à côté de « Ajouter » sur l'Échéancier. Il ouvre la fiche « Pécule
  dans ton agenda » : ce que l'agenda reçoit, le lien privé à créer, puis « S'abonner sur cet appareil » ou
  « Copier le lien ». Le lien créé, le bouton dit « Abonné » et rouvre la fiche, où l'on voit quand un agenda a lu
  le lien pour la dernière fois, et où l'on en refait un ou coupe l'abonnement. Le bloc « Échéancier dans
  Calendrier » des réglages montre la même chose.
- **Ton agenda peut recevoir ce qui est attendu sur tes comptes.** Les prélèvements, virements et revenus qui
  reviennent chaque mois — les étiquettes en pointillé du calendrier du mois —, pour le mois en cours et les trois
  suivants, au jour et au montant d'habitude, titrés « Attendu · … » et sans rappel ; ce qui est en retard n'y
  figure pas. C'est un choix, dans la fiche : allumé pour qui s'abonne aujourd'hui, **éteint pour un abonnement
  déjà en place**, dont l'agenda ne change pas tant que tu ne l'allumes pas — sans refaire le lien, l'agenda suit à
  sa lecture suivante.
- **La prochaine mensualité d'un crédit arrive dans l'agenda.** L'abonnement portait la dernière mensualité
  passée au lieu de la prochaine : elle n'apparaissait qu'une fois prélevée, et son rappel de la veille ne sonnait
  jamais. L'agenda reçoit maintenant celle qui vient, avec son rappel.
- **Dans l'appli de bureau, le lien se copie.** Sa fenêtre n'ouvre pas un lien d'abonnement : « S'abonner sur cet
  appareil » n'y faisait rien. La fiche y propose de copier le lien et dit où le coller ; pour un Pécule qui vit
  sur l'ordinateur, elle dit aussi que seule une appli d'agenda de cet ordinateur peut le lire, quand Pécule est
  ouvert.
- **Le manuel suit.** L'article « Recevoir Pécule dans son agenda » dit où se trouve le bouton et ce que l'agenda
  reçoit ; ceux de l'échéancier et du calendrier du mois y renvoient.

C'est l'agenda qui choisit quand il relit le lien : Pécule lui demande de le faire toutes les six heures, et
certains prennent plus de temps.

## 1.114.1

Une version pour qui installe Pécule et vérifie ce qu'il installe : rien ne change à l'écran, ni dans un navigateur,
ni dans les applis de bureau. Aucune migration, aucun réglage nouveau pour qui héberge.

- **Une version n'est publiée qu'une fois attestée.** Chaque version porte des attestations de provenance — la preuve
  que ses fichiers et son image ont été fabriqués par le flux public du dépôt, à partir du commit de son étiquette —,
  que le guide de mise à jour fait vérifier (`gh attestation verify`). Jusqu'ici, elles étaient demandées après la
  sortie de la version : le 11 décembre 2026, le service public qui les enregistre est tombé en panne pendant la
  publication de la 1.113.3, et la version est sortie sans elles. Désormais, les fichiers sont attestés dès qu'ils
  sont réunis, l'image est envoyée au registre sans aucune étiquette, attestée, et ne reçoit ses étiquettes
  (`1.114.1`, `1.114`, `1`, `latest`) qu'ensuite ; la version n'est créée sur GitHub et la branche `stable` n'avance
  qu'après. Si le service ne répond pas, rien ne sort : la publication se rejoue quand il est rétabli.
- **L'archive se refabrique à l'identique.** `pecule.tar.gz` et `pecule.zip`, refabriquées depuis le même commit,
  sont les mêmes à l'octet près — leurs fichiers portent la date du commit, sont rangés dans le même ordre, et rien
  de l'heure qu'il est ni du compte qui fabrique n'y entre. Rejouer une publication redonne donc les fichiers déjà
  publiés, avec les mêmes empreintes, au lieu d'une archive que plus rien n'atteste. Les contrôles automatiques la
  fabriquent deux fois de suite et comparent. D'un système à l'autre, en revanche, `pecule.tar.gz` n'est pas le
  même : l'outil de Linux et celui d'un Mac n'écrivent pas le même format. La comparaison vaut sur Linux, là où les
  versions sont fabriquées.
- **La 1.113.3 reste sans attestation pour son archive.** Ses empreintes (`SHA256SUMS`) sont justes et ses mises à
  jour d'appli sont signées comme toujours ; mais `gh attestation verify` échoue sur son `pecule.tar.gz` et son
  `pecule.zip`, et l'archive d'alors ne se refabriquait pas à l'identique : cette attestation ne peut plus être
  faite. Qui tient à vérifier la provenance de son archive prend une version plus récente.

## 1.114.0

Pécule dit maintenant où se crée la clé d'API de chaque fournisseur d'IA, et ce que vaut — ou ne vaut pas — un
abonnement à l'appli Claude, ChatGPT ou Gemini. Aucune migration, aucun réglage nouveau pour qui héberge.

- **La fiche de chaque fournisseur s'ouvre sur la marche à suivre pour obtenir sa clé.** Dans Réglages →
  Intelligence artificielle comme à l'étape « Brancher une IA » de la présentation de bienvenue, la fiche de
  Microsoft Foundry, de l'API Claude, d'OpenAI, d'OpenRouter, de Mistral, de Google Gemini et d'Ollama dit en
  quelques étapes ce qu'il faut faire chez le fournisseur — créer un compte, ajouter des crédits, créer la clé et
  la copier aussitôt —, puis quoi poser dans la fiche et quel bouton toucher pour que Pécule essaie le service et
  s'en serve. Deux liens l'accompagnent : la page où la clé se crée, et la documentation du fournisseur. La marche
  à suivre se replie une fois la fiche prête ; une passerelle et un service « compatible » n'en ont pas, c'est
  celui qui les sert qui donne leur clé.
- **« Par où commencer »** — tant qu'aucune IA n'est branchée, un encart en haut du bloc dit ce qu'est une clé
  d'API et mène aux deux fiches par lesquelles on commence le plus souvent : l'API Claude, avec laquelle Pécule a
  été mis au point, et Ollama, pour un modèle qui tourne chez soi, sans clé ni facture.
- **Un abonnement à une appli n'est pas une clé, et la fiche le dit.** Pécule ne se sert pas d'un abonnement à
  l'appli Claude, ChatGPT ou Gemini : il lui faut une clé d'API, qui se crée à part et se paie à l'usage. Certaines
  formules incluent toutefois des crédits d'API chaque mois — Max, Ultra et Team chez Anthropic, Pro et Business
  chez OpenAI selon les pays, Google AI Pro et Ultra chez Google — : la fiche du fournisseur dit lesquelles, et où
  les réclamer. Dans l'autre sens, rien ne change : l'appli Claude ou ChatGPT interroge ton Pécule par son serveur
  MCP (Réglages → Accès extérieurs).
- **La présentation de bienvenue et « Bien démarrer » l'annoncent.** Leur ligne « Brancher l'assistant » dit que
  l'écran indique où créer la clé ; l'assistant, interrogé depuis l'étape « Brancher une IA », sait le dire aussi.
- **Le manuel et le guide d'installation suivent.** L'article « Brancher une IA » dit où se crée la clé chez
  chaque fournisseur et ce qu'il en est des abonnements ; le guide d'installation porte un tableau des
  fournisseurs, avec la page où la clé se crée et celle de sa documentation.

Les pages des fournisseurs ont été relevées le 11 décembre 2026 dans leur documentation : elles bougent, et les
formules qui incluent des crédits aussi. Un lien qui ne mène plus au bon endroit se signale par un ticket.

## 1.113.3

Une correction pour l'appli pour Linux : sur un ordinateur dont la carte graphique est une NVIDIA, sous le pilote de
son fabricant, l'appli se fermait d'un coup au premier changement d'écran. Rien ne change dans un navigateur, sur un
téléphone, ni dans les applis pour Mac et pour Windows. Aucune migration, aucun réglage nouveau pour qui héberge.

- **L'appli pour Linux ne se ferme plus en changeant d'écran sur un ordinateur à carte NVIDIA.** Depuis sa première
  version (1.112.0), l'appli s'y fermait sans un mot dès la sortie de l'écran de connexion — à « Plus tard », au
  premier lancement —, puis à chaque lien du menu : relevé sur un vrai ordinateur, une carte NVIDIA sous le pilote
  de son fabricant, KDE Plasma sous Wayland. La cause : le moteur de la fenêtre que l'appli porte n'accélère pas ce
  qu'il dessine devant ce pilote, et le court fondu par lequel Pécule passe d'un écran à l'autre l'arrêtait alors.
  Ce n'est pas propre à cette carte : l'appli se fermait de même sur tout ordinateur où la session demande au
  moteur de se passer d'accélération — un réglage répandu, justement, chez qui a une carte NVIDIA. Là où le moteur
  s'en passe, l'appli change désormais d'écran sans fondu, et rien d'autre ne diffère ; là où il accélère, rien ne
  change. Aucune des machines d'essai du projet ne porte une telle carte, et l'appli y passait tous ses essais :
  ils jouent désormais aussi l'appli sans accélération, sur chaque système où le fichier est essayé.
  **Si ton appli se fermait ainsi**, elle ne saura peut-être pas se mettre à jour d'elle-même : télécharge
  `Pecule-linux-x86_64.AppImage` de cette version et mets-le à la place de l'ancien, sous le même nom. Tes données
  ne sont pas dans ce fichier : elles restent où elles sont, et tu retrouves ton Pécule en le rouvrant.

Pour qui héberge ou contribue : le flux de l'appli pour Linux ouvre la coque compilée et le fichier sans
accélération graphique (`fenetre.mjs --sans-acceleration`), sur chacune de ses machines ; Dependabot propose
désormais ses mises à jour une fois par mois pour les paquets npm, les actions des flux et l'image Docker — un
correctif de sécurité n'attend pas ce rendez-vous.

## 1.113.2

Une version de correction : le pilote par lequel Pécule parle à sa base prend ses correctifs de sécurité, et une
sauvegarde faite sur MySQL 8 garde de nouveau les dates que la base pose d'elle-même. Aucune migration, aucun réglage
nouveau pour qui héberge.

- **Une sauvegarde faite sur MySQL 8 garde les dates de création.** Sur MySQL 8 — la base de l'appli de bureau, ou
  celle d'un Pécule installé sur un serveur MySQL —, la sauvegarde complète n'écrivait pas les colonnes dont la base
  pose elle-même la valeur : le jour où une opération, un document ou une facture est entré dans Pécule, la date de
  chaque appel à l'IA, de chaque synchronisation, de chaque ligne du journal d'audit — cinquante-neuf colonnes de
  dates. L'archive se relisait et se restaurait sans une erreur, mais ces dates prenaient l'heure de la restauration :
  le coût de l'IA, compté par mois, se retrouvait en entier sur le mois en cours. Sur MariaDB — la base de
  l'installation avec Docker —, rien de tel : la sauvegarde y a toujours été complète. La sauvegarde écrit désormais
  ces colonnes sur tous les moteurs, et une archive faite sur l'un se restaure sur l'autre à l'identique.
  **Si ton Pécule tourne sur MySQL 8, appli de bureau comprise, refais une sauvegarde après la mise à jour** : une
  archive d'avant ne porte pas ces dates, et rien ne peut les y remettre — elle rend toujours tout le reste. Tant
  qu'on n'a rien restauré, rien n'est perdu : la base en service a gardé ses dates.
- **Le pilote de la base est mis à jour pour cinq avis de sécurité** (`mysql2` 3.26.1 → 3.26.6 :
  GHSA-g674-6p6p-289q, GHSA-v93x-5vhm-8mm2, GHSA-c9h3-m48x-p3gh, GHSA-c9xp-j7v3-465c, GHSA-c6cg-h79r-5wjp). Relu
  avis par avis, aucun ne se laissait atteindre dans Pécule tel qu'il est écrit : le serveur et sa base se parlent
  en `utf8mb4`, sans connexion compressée, sans les options que ces avis visent, et Pécule ne tient jamais le rôle
  d'un serveur de base. C'est une mise à niveau de précaution, que signalent les outils qui surveillent les
  dépendances d'une installation. La 3.26.6 est prise plutôt que la 3.26.5, qui faisait échouer des lectures sur un
  serveur MySQL réglé pour annoncer ses changements d'état de session.

Pour qui héberge ou contribue : les contrôles automatiques téléchargent, relisent et restaurent désormais une
sauvegarde sur MariaDB 10.6 et sur MySQL 8.4, et y cherchent la date des migrations.

## 1.113.1

Une correction pour l'appli pour Linux, trouvée en l'essayant sur un vrai bureau, et des paquets mis à jour. Aucune
migration, aucun réglage nouveau pour qui héberge.

- **Dans l'appli pour Linux, les raccourcis d'un chiffre jouent sur tous les claviers.** Sous Wayland — ce que
  GNOME et KDE donnent d'origine —, sur un clavier où un chiffre s'écrit avec « Maj » (le clavier français, par
  exemple), « Ctrl+1 » à « Ctrl+9 », qui ouvrent les écrans du menu « Aller », ne faisaient rien depuis la 1.112.0 :
  l'appli y lisait mal le clavier, et n'y reconnaissait plus la touche d'un chiffre. Ils jouent désormais, comme
  sous Windows : la touche du chiffre suffit, sans « Maj ». Une seule fait exception sur un clavier français, celle
  du « 6 », qui écrit « - » : avec « Ctrl », elle réduit l'affichage, comme le menu l'écrit (« Ctrl+- »), et c'est
  « Ctrl+Maj+6 » qui ouvre le sixième écran. Sous X11, ou sur un clavier où les chiffres s'écrivent sans « Maj »,
  rien ne change. Les menus eux-mêmes et tous les autres raccourcis marchaient déjà.
- **Des paquets mis à jour**, sans rien de visible : les bibliothèques qui calculent les adresses de Bitcoin et
  d'Ethereum (`@noble/curves` et `@noble/hashes` 2.5.0 — les mêmes résultats qu'avant, comparés un à un), celle
  qui tient les données de l'écran à jour (TanStack Query 5.108.7), les polices (Fontsource 5.3.1, aux mêmes
  fichiers) et les icônes (Lucide 1.89.0, aucune de celles de Pécule n'est redessinée).

Pour qui aide au projet : le flux de l'appli pour Linux joue désormais le menu et ses raccourcis une troisième
fois, sous Wayland avec un clavier français (le compositeur de KDE, sans écran) — les deux recettes d'avant
n'avaient que le clavier américain, où ce défaut ne se voit pas.

## 1.113.0

Un connecteur dont la clé vient de l'hébergement se débranche désormais dans l'appli, et la lecture de la banque par
Enable Banking se remet seule d'une panne de la banque, au lieu de la signaler à chaque passage. Aucune migration,
aucun réglage nouveau pour qui héberge.

- **Débrancher un connecteur, et le rebrancher** — Finta, CoinStats et CoinGecko, quand leur clé est posée par
  l'hébergement (une variable d'environnement), n'avaient aucun bouton pour s'arrêter : il fallait retirer la
  variable chez l'hébergeur. L'administrateur les débranche maintenant dans Réglages → Comptes et banques, dans le
  bloc du connecteur : Pécule ne s'en sert plus, rien n'est effacé — ni la clé de l'hébergement, ni ce qui a déjà
  été lu —, et « Rebrancher » le remet en service tel quel. Les comptes que Finta alimentait gardent leurs
  opérations et rejoignent « Historique et comptes fermés ». Une clé saisie dans l'appli se retire comme avant, par
  « Retirer ».
- **Un compte que la banque n'a pas rendu est repris de lui-même.** Une lecture complète n'a lieu que quelques fois
  par jour, les banques comptant les lectures ; un compte manqué attendait la suivante, six heures plus tard. Il est
  maintenant repris seul aux passages d'après, deux fois au plus, sans toucher aux autres comptes. Rien n'est perdu
  dans l'intervalle : la première lecture qui réussit rapporte les opérations manquantes.
- **L'écran dit ce qui manque, et pourquoi.** Sous la liste des comptes reliés, Réglages → Comptes et banques nomme
  les comptes que la dernière lecture n'a pas pu lire et la raison — la banque n'a pas répondu, elle a atteint sa
  limite de lectures du jour, l'accord est à renouveler —, et le bloc porte « Lecture incomplète ». « Lire
  maintenant » ne dit plus « Lecture terminée » quand des comptes ont manqué, et dit qu'une lecture vient d'avoir
  lieu quand la banque n'en permet pas une autre tout de suite.
- **Le suivi technique ne s'encombre plus.** Chaque lecture où la banque refusait un compte ouvrait une alerte de
  plus, qui restait « à traiter » jusqu'à ce qu'on la referme à la main, même la panne passée. Une panne passagère
  n'ouvre plus rien tant que Pécule la reprend ; si elle dure, une seule alerte, qui compte ses occurrences et se
  referme d'elle-même quand tous les comptes sont lus de nouveau. Son détail donne, par compte, le code d'erreur
  d'Enable Banking et depuis quand. Un accord refusé, une limite de lectures atteinte et un refus à regarder ont
  chacun leur alerte.
- **Un échec de Finta n'empêche plus de lire la banque.** Quand Finta refusait sa clé, la lecture s'arrêtait avant
  Enable Banking. Les deux sources sont lues l'une après l'autre quoi qu'il arrive à la première ; l'alerte de Finta
  dit quoi faire — remplacer la clé chez l'hébergeur, ou débrancher Finta dans l'appli —, se regroupe au lieu de
  s'ouvrir à chaque échec, et se referme quand Finta répond de nouveau ou qu'on le débranche. « Synchroniser »
  et le bloc de Finta disent alors que Finta refuse sa clé, au lieu d'« Erreur interne » et d'« Aucune connexion
  connue de Finta ».
- **L'encours d'une carte à débit différé reste affiché** quand sa lecture a manqué : c'est celui de la lecture
  d'avant, au lieu de rien.

Pour qui héberge : `FINTA_API_KEY`, `COINSTATS_API_KEY` et `COINGECKO_DEMO_KEY` se lisent comme avant ; le choix de
débrancher est gardé en base (`app_kv`), pas dans l'environnement. Les
alertes « Enable Banking : N lecture(s) en échec » et « Synchronisation Finta en échec » des versions d'avant, encore
ouvertes, se referment d'elles-mêmes à la première lecture qui réussit.

## 1.112.0

Pécule a son appli pour Linux : `Pecule-linux-x86_64.AppImage`, joint à cette version, ouvre sur un ordinateur sous
Linux le même Pécule que les applis pour Mac et pour Windows — sans serveur ni Docker, les données sur l'ordinateur,
ou comme fenêtre d'un Pécule en ligne. Le mode vocal, lui, entend mieux partout. Aucune migration, aucun réglage
nouveau pour qui héberge.

- **L'appli pour Linux** est un seul fichier, pour un ordinateur 64 bits (Intel ou AMD) et une distribution de 2022
  ou plus récente — Ubuntu 22.04, Linux Mint 21, Debian 12, Fedora, Arch et celles qui en viennent —, sous X11 comme
  sous Wayland. Rien ne s'installe, aucun droit d'administrateur n'est demandé : le fichier se télécharge depuis la
  page de la version, reçoit le droit de se lancer (`chmod +x Pecule-linux-x86_64.AppImage`) et se lance. À son
  premier lancement, Pécule s'ajoute de lui-même au menu des applications de ta session, avec son icône ; déplacé ou
  renommé, le fichier relancé une fois de sa nouvelle place y remet son entrée. Linux ne dit rien d'un fichier
  téléchargé : son empreinte se compare à `SHA256SUMS-linux`. Marche à suivre : `docs/guide/appli-linux.md`, et dans
  le manuel « L'appli pour Linux ». Il n'y a pas encore d'appli pour les processeurs ARM.
- **Ce qu'elle attend de Linux** : le fichier porte ce qu'il lui faut, sa fenêtre web comprise (WebKitGTK), sauf ce
  qui tient à la machine — de quoi dessiner à l'écran, que tout bureau installe, et de quoi ouvrir son fichier, qui
  se monte comme un disque (FUSE). Sans le premier, l'appli le dit avant d'ouvrir sa fenêtre et nomme les paquets
  de ta distribution ; sans le second, le fichier le dit et s'arrête : le guide dit quel paquet installer, et
  comment déplier l'appli une fois là où rien ne se monte.
- **Une barre de menus dans la fenêtre** — Fichier, Édition, Affichage, Aller, Aide. « Fichier » porte ce qui crée
  et ce qui lance : « Nouvelle opération… » (Ctrl+N) dans un compte tenu à la main, « Nouvelle conversation » avec
  l'assistant (Ctrl+Maj+N), « Déposer un document… » (Ctrl+O), « Synchroniser les banques », « Imprimer… »
  (Ctrl+P), « Réglages… » (Ctrl+,), « Changer de Pécule… », « Fermer la fenêtre » (Ctrl+W) et « Quitter Pécule »
  (Ctrl+Q). « Aller » ouvre chaque écran, les plus courants de Ctrl+1 à Ctrl+9 ; « Rechercher… » (Ctrl+K) est dans
  Édition, la taille de l'affichage, l'assistant, le menu replié, les montants masqués et le plein écran (F11) dans
  Affichage, le manuel (F1) et « Rechercher une mise à jour… » dans Aide. Chaque menu s'ouvre par Alt et sa lettre
  soulignée ; un écran que le foyer a retiré est grisé, et tout ce qui parle à l'écran l'est hors d'une page de
  Pécule. Rien d'un navigateur ne s'y montre : F5 recharge l'écran, Ctrl+F ouvre la recherche de Pécule, et le clic
  droit ne garde que ce qui touche au texte.
- **« Imprimer… »** (Ctrl+P) imprime l'écran où l'on est, et lui seul — sans le menu, la barre du haut ni
  l'assistant, en clair —, par le dialogue d'impression de ton bureau : le choix de l'imprimante, ou « Imprimer
  dans un fichier » pour un PDF. L'écran se range pour la feuille de ton pays, A4 ou Letter.
- **Un document se dépose d'où qu'on soit** : glissé sur la fenêtre, quel que soit l'écran, il part au Coffre, qui
  s'ouvre ; « Déposer un document… » ouvre le choix de fichiers de ton bureau pour le même dépôt ; et des fichiers
  ou un dossier remis à l'appli à son lancement — glissés sur son icône, là où le bureau le permet, ou nommés dans
  un terminal — partent de même au Coffre. Pécule ne devient l'appli d'aucun type de fichier.
- **Garder Pécule ouvert, fenêtre fermée** (Réglages → Cet appareil ; éteint d'origine : fermer la fenêtre quitte
  l'appli, et Pécule ne synchronise et n'envoie d'alertes que tant qu'il est ouvert). Allumé, Pécule garde son icône
  parmi celles que ton bureau montre pour les applis qui tournent — un clic rouvre la fenêtre, son menu mène à la
  recherche, à une conversation neuve, aux écrans les plus courants et à la synchronisation des banques —, la base
  tourne et les notifications continuent d'arriver. Le réglage n'est proposé que si ton bureau a de quoi montrer
  cette icône : la zone des icônes d'un tableau de bord (Xfce, KDE Plasma, Cinnamon…) ; GNOME n'en a que par une
  extension. Et si le bureau cesse de la montrer pendant que la fenêtre est fermée, la fenêtre revient d'elle-même.
- **Les gestes de l'icône, et sa pastille.** Un clic droit sur Pécule, au menu des applications ou dans le lanceur
  de ton bureau, propose la recherche, une conversation neuve, les écrans les plus courants et la synchronisation
  des banques : ouverte, l'appli fait le geste dans sa fenêtre ; fermée, elle s'ouvre, puis le fait. Là où le
  lanceur sait l'afficher — celui d'Ubuntu, la barre des tâches de KDE Plasma —, l'icône porte le nombre de lignes
  de « À traiter » (Réglages → Cet appareil, « Pastille sur l'icône de Pécule »).
- **Ouvrir Pécule à l'ouverture de session** (Réglages → Cet appareil) : ton bureau le lance avec ta session — sans
  montrer sa fenêtre si tu le gardes ouvert, fenêtre fermée. Coupé dans la liste des applications au démarrage de
  ton bureau, l'interrupteur de Pécule se montre éteint ; le rallumer le rétablit.
- **La fenêtre garde la taille que tu lui donnes**, et sous X11 la place où tu l'as posée ; sous Wayland, c'est le
  bureau qui place une fenêtre, à la taille gardée. Elle se rouvre sur l'écran de Pécule où tu l'as quittée, et sa
  barre de menus prend le clair ou le sombre de Pécule. La taille de l'affichage se règle dans les réglages, par le
  menu Affichage, au pavé numérique, et par Ctrl et la molette — un cran, un palier.
- **Les notifications de l'ordinateur** (Réglages → Notifications) arrivent par le service de notifications de ton
  bureau, sans question préalable ; un clic ouvre l'écran concerné, là où ce service rend les clics. Sans service
  de notifications — un gestionnaire de fenêtres seul —, l'écran le dit et ne propose rien.
- **Elle se met à jour quand tu le demandes** : l'accueil annonce la version, « Mettre à jour » télécharge le
  fichier de la nouvelle version, vérifie sa signature — celle du projet —, le met à la place du sien, sous le même
  nom, puis rouvre l'appli. Là où elle ne peut pas remplacer son fichier — un dossier où ton compte n'écrit pas, un
  fichier déplacé pendant qu'elle tourne, une appli lancée dépliée —, elle le sait avant de rien télécharger et dit
  seulement qu'une version est là.
- **La retirer** : rien n'a été installé. `./Pecule-linux-x86_64.AppImage --desinscrire` retire ce que Pécule a
  posé dans ton compte pour que le bureau le connaisse — son entrée au menu des applications, ses icônes, son
  ouverture avec la session —, puis le fichier se supprime. Tes données restent dans `~/.local/share/pecule` ; le
  Pécule de l'ordinateur ne s'efface que depuis l'appli, en passant par la corbeille.
- **Une première version, et ce qu'on en sait.** Le fichier publié est celui que les essais ont ouvert : à chaque
  version, il est lancé en entier sur Ubuntu 22.04, 24.04 et 26.04, et ce qui tourne sans fenêtre — Pécule et sa
  base — sur Debian 12 et 13, Fedora, openSUSE Tumbleweed et Arch ; sa fenêtre passe ses essais sous X11 et sous
  Wayland, sur Ubuntu 24.04. Ce sont des machines sans écran et des essais sans main : personne n'a encore ouvert
  cette appli sur l'ordinateur de quelqu'un. KDE Plasma et l'extension de GNOME qui montre les icônes ne sont pas
  essayés — l'icône d'un Pécule resté ouvert a été vue devant le tableau de bord de Xfce —, ni une vraie
  imprimante, ni un vrai micro. Ce que tu y trouves nous aide : un ticket, avec ta distribution et ton bureau.
- **Sur Mac, sous Windows et dans un navigateur aussi** :
  - **Le mode vocal lit le micro voie par voie.** Sur un appareil dont le moteur remet les deux voies d'un micro
    en décalé — la fenêtre de Linux, un navigateur bâti sur WebKitGTK —, une phrase arrivait affaiblie, ou trouée,
    à la transcription : la page garde désormais chaque voie et prend la plus forte. La première phrase part aussi
    un peu plus de deux secondes plus tôt.
  - Déjà là depuis la 1.111.5, sans que ses notes le disent : **le mode vocal marche sur un appareil dont le
    moteur se dit prêt à enregistrer et n'écrit rien** (la fenêtre de Linux, un navigateur sur WebKitGTK avec un
    GStreamer d'avant la 1.24.9 : Ubuntu 24.04, Debian 12) — la page enregistre alors la phrase elle-même. Et si
    rien ne s'enregistre malgré tout, il s'arrête et dit pourquoi (« Je t'entends, mais rien ne s'enregistre sur
    cet appareil… »), au lieu de redire « Enregistrement vide » à chaque phrase.
  - De même : **« Imprimer… », dans l'appli de bureau, n'imprime plus un message de l'appli resté à l'écran**
    (« Tout est à jour ») par-dessus le titre de l'écran.
- **Toute version porte désormais les trois applis** : une version de Pécule n'est publiée que si l'appli pour
  Mac, celle pour Windows et celle pour Linux ont été fabriquées et ont passé leurs essais. Le tableau en tête des
  notes d'une version propose les trois.

Pour qui modifie le code :

- **L'appli pour Linux retient une version, comme celles du Mac et de Windows.** Le flux de publication appelle le
  flux « Appli de bureau (Linux) » (`bureau-linux.yml`, `publication: true`) : ses trois tâches — le socle, la
  fabrication du fichier, son essai sur chaque système — gardent leurs étapes souples, pour que le bilan les dise
  toutes, et c'est la dernière étape de chacune qui fait échouer la tâche si l'une n'est pas passée. Le fichier joint
  à la version est celui que l'essai a ouvert (`appli-linux`). La signature attend les trois applis
  (`needs: [bureau, windows, linux]`) et signe, sur une autre machine que celle qui a fabriqué le fichier, ce que
  l'appli lit pour se mettre à jour (`pecule-linux.json`) ; la version joint `Pecule-linux-x86_64.AppImage`,
  `pecule-linux.json` et `SHA256SUMS-linux`, et atteste la provenance du fichier. Aucune étape n'est écrite « si
  l'appli pour Linux est là », et le flux de Linux ne porte aucun secret (des tests le gardent).
- **Ce que dit la publication** : `etiquette.mjs` nomme les étapes qui ont retenu une version sous Windows ou sous
  Linux (`heldSteps`, `src/lib/release-queue.ts`, lu dans les bilans) et contrôle que la version publiée porte le
  fichier de Linux ; le tableau des notes ne propose l'appli pour Linux que si la version la porte (`installBlock`,
  `LINUX_FILES`, `src/lib/release-notes.ts` ; `notes-de-version.mjs --linux`). Le serveur, qui retient ce qu'une
  version porte, n'annonce une version à la fenêtre de Linux que si elle a son appli (`appCarried`).
- **Le fichier** (`buildLinux`, `bureau/fabriquer.mjs`) : une AppImage — la coque, sa fenêtre (WebKitGTK, GTK et ce
  qu'ils chargent) et les pièces —, fabriquée dans un conteneur `ubuntu:22.04`, le plus ancien système visé
  (`LINUX_GLIBC`), avec les licences de ce qu'elle porte. Elle ne porte plus la bibliothèque des indicateurs, que
  l'outil de Tauri y range dès que l'icône est une option de la coque : la fabrication retire ce que plus rien ne
  demande (`APPIMAGE_UNUSED`, `src/lib/desktop.ts` ; `leavesWith`, `src/lib/elf-file.ts`).
- **La fenêtre** (`bureau/src-tauri/src/linux.rs`, règles pures dans `apparence.rs` et `menus.rs`) : la barre de
  menus de Windows, sous les mêmes identifiants ; les touches et la molette lues à la fenêtre et à la vue de
  WebKitGTK, avant la page ; la fenêtre de devant retenue au fil de l'eau, puisque GTK ne la dit pas à l'instant
  d'un geste du menu ; sous Wayland, une fenêtre rappelée que le bureau ne rend pas active est remontrée, sauf si on
  l'a fermée depuis (`apparence::rappel`).
- **Hors de la fenêtre** : l'appli lancée depuis son fichier (`appimage::fichier` : un montage que le noyau dit
  tenu par FUSE) s'inscrit elle-même dans le compte et s'en retire (`inscription.rs` : l'entrée `pecule.desktop`,
  ses icônes, le schéma « pecule:// », les gestes de l'icône en « Actions ») ; l'ouverture avec la session est une
  entrée d'`autostart` (`ouverture.rs`) ; la pastille passe par le signal que lisent les lanceurs (`pastille.rs`) ;
  l'icône d'un Pécule resté ouvert est un « StatusNotifierItem » publié sur le bus de session, en Rust, sans
  bibliothèque du système (`zone.rs`) ; les notifications vont au service du bureau par GIO (`notifications.rs`).
- **La mise à jour** : le fichier de la nouvelle version, vérifié, mis à la place de celui d'où l'appli tourne ; ce
  qui l'empêche se sait avant de télécharger (`appimage::remplacable`).
- **Le mode vocal** (`src/lib/voice.ts`, `src/client/voice.ts`) : WebKitGTK remet les voies d'un micro au graphe
  audio une à une, et une voie en retard d'un bloc le reste ; lues par un nœud d'une seule voie, deux voies
  décalées s'annulent en partie. La page demande deux voies (`MIC_CHANNELS`), garde chacune et rend la plus forte
  (`loudest`).
- **Essais** (`bureau/essais/`) : la fenêtre sous X11 et sous Wayland, sans écran (`fenetre.mjs`) ; le fichier en
  cinq temps — son empreinte et son lanceur, lancé tel quel, renommé, déplié (l'appli n'inscrit alors rien dans le
  compte), inscrit dans un compte à l'essai (`appimage.mjs`) ; la mise à jour d'un fichier par un autre, sous une
  clé tirée pour l'essai (`maj.mjs`) ; ce qui tourne sans fenêtre dans le conteneur de chaque distribution visée
  (`distributions.mjs`).
- **Guide et manuel** : `docs/guide/appli-linux.md` et l'article « L'appli pour Linux » sont écrits sur le plan
  commun aux trois systèmes (`GUIDE_SYSTEMS`, `DESKTOP_ARTICLES`) ; chacun se lit seul.

## 1.111.5

L'appli pour Windows change de dossier : elle s'installe désormais dans `%LOCALAPPDATA%\Pecule.org`, et quitte
`%LOCALAPPDATA%\Pecule`, où un autre logiciel du même nom range ses données. La mise à jour la déplace d'elle-même :
rien à faire, et les données du foyer ne bougent pas. Rien ne change sur Mac, dans un navigateur ni sur un serveur.
Aucune migration, aucun réglage nouveau.

- **Pourquoi.** Un autre logiciel s'appelle « Pécule », et il range ses données dans `%LOCALAPPDATA%\Pecule` — le
  dossier où s'installaient les versions 1.111.0 à 1.111.4 de l'appli pour Windows. Un compte peut porter les deux :
  deux logiciels dans un même dossier, c'est un désinstallateur de trop près des données de l'autre. Celui de Pécule
  n'a jamais retiré que ses propres fichiers, un à un, et un dossier seulement s'il est vide ; il n'y a plus de
  raison de s'en remettre à cela. C'est l'auteur de cet autre logiciel qui l'a signalé.
- **Ce que fait la mise à jour.** Par « Mettre à jour » dans l'appli, ou par l'installateur téléchargé : la version
  en place est retirée par son propre désinstallateur, la nouvelle est posée dans `%LOCALAPPDATA%\Pecule.org`, et
  l'appli se rouvre de là. Ce qui la désignait dans l'ancien dossier la suit : les raccourcis du menu Démarrer et du
  bureau, l'icône épinglée à la barre des tâches, « Ouvrir Pécule à l'ouverture de session » et les adresses
  « pecule://… ». La liste de raccourcis du clic droit sur son bouton est redonnée à Windows dès qu'elle s'ouvre.
  Le foyer, ses documents et ses sauvegardes restent où ils sont, dans `%APPDATA%\Pecule`.
- **Ce qui reste dans l'ancien dossier.** Rien de Pécule. Le dossier lui-même est retiré s'il est vide ; s'il porte
  autre chose, il reste tel quel, sans qu'un fichier y soit touché.
- **Une installation neuve** va dans le nouveau dossier, avec ou sans fenêtre ; la page du dossier de l'installateur
  le propose, et un compte où il ne restait de Pécule que le chemin de l'ancien dossier, noté par une version d'avant,
  n'y est plus ramené. L'installateur d'une version d'avant, relancé sur celle-ci, la remplace là où elle est.
- **Pour qui désinstalle par un script** : la commande devient `"%LOCALAPPDATA%\Pecule.org\uninstall.exe" /S`.
- **Ce que cette version ne fait pas.** Si la version en place ne se laisse pas retirer — son désinstallateur dit un
  échec —, la nouvelle est encore posée sur place, et le déménagement se refait à la version suivante. Un dossier
  `%LOCALAPPDATA%\Pecule` vide, que Pécule n'aurait pas créé, est retiré par une installation qui y était dirigée.
  Le raccourci du bureau garde son nom, « Pécule » : un raccourci du même nom posé là par un autre logiciel est
  remplacé par le sien, comme avant. Le dossier des données ne change pas de nom.

## 1.111.4

La bibliothèque qui porte l'appli de bureau passe à sa version 2.13.0 (les paquets Rust de Tauri : la fenêtre, la
page, les menus, l'icône de la zone de notification) — la suite de la 1.111.3, qui avait monté l'outil de
fabrication. Un défaut de l'appli de bureau est corrigé en chemin : « Réessayer », touché sitôt l'erreur affichée,
restait sans effet. Rien d'autre ne change dans ce que l'appli fait, ni sur un serveur. Aucune migration, aucun
réglage nouveau.

- **« Réessayer » ne reste plus sans effet.** Quand Pécule s'arrête ou ne démarre pas, l'appli de bureau le dit sur
  un écran qui propose « Réessayer ». Ce qui tenait Pécule debout met alors encore un instant à tout arrêter — deux
  dixièmes de seconde le plus souvent, plus d'une minute s'il doit attendre la base — et, touché pendant ce temps,
  le bouton ne faisait rien, sans un mot. La relance est désormais retenue : l'écran dit aussitôt que Pécule
  démarre, et elle part dès que l'arrêt est fini, une seule fois. Sur Mac comme sous Windows. Le défaut ne vient
  pas de la bibliothèque — l'appli d'avant le montre aussi, une fois sur quatre passages de son essai sur un PC —,
  mais sa boucle, plus vive sous Windows, le faisait rencontrer quatre fois sur six : c'est en l'essayant qu'il
  s'est vu.
- **Ce qui monte.** `tauri` 2.12.7 → 2.13.0, et avec lui `wry` (la page) 0.57 → 0.58, `tao` (la fenêtre) 0.37 →
  0.38, `muda` (les menus) 0.20 → 0.22 et `tray-icon` (l'icône de la zone de notification, sous Windows) 0.25 →
  0.27. Les greffons de l'appli (`tauri-plugin-opener`, `tauri-plugin-updater`) et les paquets par lesquels la coque
  parle elle-même à Windows et à WebView2 (`windows` 0.62, `webview2-com` 0.39) ne bougent pas : ce sont ceux que
  la bibliothèque prend toujours. Le verrou porte trente-quatre paquets de moins.
- **Relu avant d'être essayé.** Les sources des deux versions ont été comparées, paquet par paquet, contre ce que la
  coque fait à la main : la barre de menus de Windows et ses touches, les éléments tout faits du menu « Édition »,
  le menu du Dock et celui de la zone de notification, les touches de navigateur coupées, les demandes de fenêtre
  et de page refusées à même WebView2, la fenêtre de la banque. Rien de ce que la coque lit ou règle elle-même n'y
  change de sens ; le code de WebView2 de `wry` n'est pas touché.
- **La fenêtre de la banque garde ce qu'elle retient.** Sur Mac, la bibliothèque renomme le réglage par lequel une
  fenêtre a son magasin à part (`profile_identifier` à la place de `data_store_identifier`, gardé mais déconseillé) :
  la coque prend le nouveau nom, pour le même magasin — les mêmes seize octets. Sous Windows, ce nom ferait un profil
  de WebView2, un autre endroit que le dossier où la fenêtre de la banque range déjà ses témoins : il n'y est pas
  donné, et rien ne s'y déplace.
- **Ce que la bibliothèque corrige au passage**, d'après ses notes, relues dans ses sources — aucun de ces défauts
  n'avait été relevé dans Pécule. Sous Windows : la boucle de la fenêtre ne se fige plus en attendant un message
  qu'un autre fil vient de lui remettre, et ne s'arrête plus sur un redessin qui se rappelle lui-même (un champ de
  texte qui ouvre la saisie assistée). Sur Mac : des fuites de mémoire à chaque fenêtre créée.
- Côté dépôt : `Cargo.toml` demande `tauri` 2.13, puisque la coque emploie un nom qui n'existe que là ; compiler
  la coque demande désormais Rust 1.92 au moins (1.90 jusqu'ici ; les machines qui la fabriquent ont plus récent).

## 1.111.3

L'outil qui fabrique l'appli de bureau passe à sa version 2.13.0 (`@tauri-apps/cli`, laissé en 2.12.6 par la
1.111.2). Rien ne change dans l'appli ; l'installateur de Windows est fabriqué sur le modèle refait de cet outil.
Aucune migration, aucun réglage nouveau.

- **L'installateur de Windows fait ce qu'il faisait.** Le modèle de l'outil est refait de bout en bout ; les
  accroches de Pécule — fermer l'appli avant de toucher à un fichier, garder l'ouverture de session et les
  notifications d'une version à l'autre, ne jamais nommer le dossier des données — y tiennent sans retouche, relues
  contre ce modèle puis rejouées sur un PC : installé, mis à niveau et désinstallé, sans fenêtre et avec ses fenêtres.
- **D'une version à l'autre, dans les deux sens.** L'installateur de la 1.111.1, fabriqué par l'ancien outil, est
  remplacé par le nouveau comme le fait une mise à jour depuis l'appli, puis le nouveau par l'ancien, puis l'inverse :
  chacun retire la version en place par le désinstallateur de celle-ci. À chaque pas l'appli est entière, à sa
  version, et ni le foyer, ni la session de la fenêtre, ni l'ouverture avec la session ne sont touchés.
- **La page « une autre version est installée » est corrigée en français et en allemand.** Elle disait « La version
  ancien de Pécule est installée » et « Eine älter-Version von Pécule » : elle dit « Une version plus ancienne de
  Pécule est installée » et « Eine ältere Version von Pécule ». Son sous-titre français demandait de « choisir
  l'emplacement d'installation », sur une page qui ne le propose pas : il demande de « choisir comment installer
  Pécule ». En italien, la case du raccourci du Bureau reprend le texte du modèle (« Crea collegamento programma
  sul desktop »).
- **Désinstaller sans fenêtre, et ce que `/DELETEAPPDATA` efface.** Le désinstallateur reçoit du modèle une option
  qui coche d'avance sa case : `uninstall.exe /S /DELETEAPPDATA` retire la session et le cache de la fenêtre — ce que
  dit la case —, jamais le foyer. Un essai désinstalle désormais ainsi et contrôle que les données restent ; le
  guide de l'appli pour Windows le dit sous « Désinstaller ».
- **Le NSIS qui fabrique l'installateur reste celui que l'outil épingle** (3.13, téléchargé et contrôlé par son
  empreinte : le même que pour les versions d'avant). Depuis cette version, l'outil prend d'abord un NSIS de la
  machine qui fabrique, quand elle en porte un. La fabrication ne lui en montre aucun, relit dans l'installateur
  fabriqué la version de NSIS qui l'a fait, et s'arrête si ce n'est pas celle-là : l'installateur publié est fait par
  le NSIS avec lequel il a été essayé. C'est une garde : la machine de GitHub qui fabrique Pécule n'en porte pas
  aujourd'hui.
- Côté dépôt : les textes de l'installateur lisent les variables que le modèle nomme (`$ExistingVersionKind`), plus
  ses registres, et un test le garde ; Dependabot ouvre désormais à cet outil une demande à part des autres mises à
  jour.

## 1.111.2

Entretien : huit paquets et une action des flux GitHub sont mis à jour. Rien ne change à l'usage, sinon une icône.
Aucune migration, aucun réglage nouveau.

- **Les briques de Pécule à jour.** Le client de l'IA (`@anthropic-ai/sdk` 1.14 → 1.17), le pilote de la base
  (`mysql2` 3.26.0 → 3.26.1 : des correctifs pour la compression et les grappes de connexions, dont Pécule ne se sert
  pas), et côté écran les icônes (`lucide-react` 1.82 → 1.87), les graphiques (`recharts` 3.11.3) et `tailwind-merge`
  3.7.3 ; pour construire et essayer : `vite` 8.4.1, `@vitejs/plugin-react` 6.3.1 et `playwright-core` 1.65.2.
- **IA : un refus du fournisseur se lit mieux, une réponse coupée est redemandée.** Pour un fournisseur qui parle
  l'API de Claude (Claude, Foundry, un service compatible), le refus s'écrit en clair — « 400 max_tokens: … » au lieu
  du JSON brut — à l'essai de la connexion et au suivi technique. Une réponse demandée d'un bloc et coupée en route
  est redemandée, deux fois au plus, comme l'était déjà une connexion qui n'aboutit pas ; une réponse en flux coupée
  ne l'est pas, comme avant. Les réponses se lisent comme avant.
- **L'icône des virements est légèrement redessinée** par sa bibliothèque : c'est la seule différence visible.
- **Ce qui a été comparé avant et après** : les réponses de l'IA en flux (140 passages rejoués devant un faux
  fournisseur, clients direct et Foundry), ce que le client fait d'un refus et d'une connexion coupée (quatorze cas),
  le texte tiré de six PDF déposés, soixante-huit réponses du serveur et vingt-six écrans, au point près.
- **Laissé de côté, exprès : l'outil qui fabrique l'appli de bureau** (`@tauri-apps/cli` reste en 2.12.6). Sa version
  2.13.0 refait le modèle de l'installateur de Windows, sur lequel reposent les accroches et les textes de Pécule :
  elle sera reprise à part, avec ses essais sur une machine Windows.
- Côté dépôt : `actions/setup-node` 7.1.0 → 7.2.0 dans les quatre flux, toujours épinglée par l'empreinte de son
  commit.

## 1.111.1

Le manuel et les documents qui parlent de l'appli de bureau ne s'écrivent plus « par rapport au Mac » : qui se sert
de l'appli pour Windows lit ce qui la concerne, en entier, sans passer par ce qui vaut pour un autre ordinateur.
Rien d'autre ne change dans l'appli. Aucune migration, aucun réglage nouveau pour qui héberge.

- **Le manuel : « L'appli pour Windows » se lit seul.** L'article s'ouvrait par « C'est la même appli que celle du
  Mac », disait ce qui la distingue « par rapport à l'appli pour Mac » et que « Windows n'a pas de Dock ». Il dit
  maintenant tout lui-même, dans les mots de Windows : l'installateur et l'avertissement de Windows, la question du
  premier lancement — les données sur ce PC, ou l'appli comme fenêtre d'un Pécule en ligne —, « Changer de
  Pécule… », « Effacer ce Pécule… », et le reste. Il ne nomme plus le Mac.
- **« L'appli pour Mac » et « L'appli pour Windows » suivent le même plan** : les mêmes points, dans le même ordre
  — installer, où vivent les données, le quotidien (fermer et quitter, les menus, imprimer, déposer un document, la
  taille de l'affichage, la fenêtre, l'icône, la pastille, l'ouverture avec la session, la banque, le mot de passe
  oublié, la mise à jour), les sauvegardes, les notifications, désinstaller. L'article du Mac y gagne ce qu'il ne
  disait pas : comment l'appli s'installe, où se règle son icône du Dock, et que la désinstaller ne touche pas aux
  données.
- Deux notes du manuel disaient la chose de Windows par différence avec celle du Mac (« Logo et icône de l'écran
  d'accueil », « Raccourcis clavier ») : chacune dit maintenant la sienne.
- **La page de sécurité** (`SECURITY.fr.md`, `SECURITY.md`) rangeait l'appli pour Windows en sous-partie de
  « L'appli pour Mac ». Elle a une section « L'appli de bureau » — ce qui vaut pour toutes : le compte de
  l'ordinateur pour seule frontière, rien qui sorte de la machine, les adresses « pecule:// », les mises à jour
  signées —, puis « Sur Mac » et « Sous Windows » pour ce qui est propre à chacune.
- **Les README** (cinq langues), le guide de la mise à jour et la compétence d'installation des agents
  (`skills/pecule/SKILL.md`) présentent l'appli de bureau, puis la façon de l'installer sur chaque système — plus
  « la même appli » que celle du Mac. Dans le guide de la mise à jour, « Avec l'appli de bureau » dit ce qui est
  commun, puis un tableau à une colonne par système. Le guide d'installation, pour un modèle d'IA resté chez soi,
  cite l'appli de bureau et non plus la seule appli pour Mac.
- À savoir : les textes du manuel sont récrits dans les cinq langues ; les traductions n'ont pas été relues par
  quelqu'un dont c'est la langue. Les notes des versions passées ne sont pas retouchées.

Pour qui modifie le code :

- Les deux articles du manuel sont écrits d'après un plan (`src/lib/manual/appli-bureau.ts`) : `DESKTOP_POINTS`
  donne les points, leur forme et ce que chacun doit dire ; `DESKTOP_ARTICLES` porte la fiche de chaque système —
  une fiche à qui il manque un point ne compile pas, un système de `GUIDE_SYSTEMS` sans fiche non plus ;
  `DESKTOP_SHARED` porte ce qui se dit dans les mêmes mots partout, et `own` ce qu'un seul système ajoute à un
  point. C'est là que l'article de l'appli pour Linux prendra sa place.
- `foreignWords` (`src/lib/desktop-guide.ts`) dit les mots d'un autre système qu'un texte emploie ; les guides
  (`guideGaps`) et le manuel s'en servent. Un test lit les articles dans les cinq langues, mots de recherche
  compris, et refuse un mot d'un autre système ou un renvoi à son article ; les trois formules de l'ancien article
  de Windows y servent de contre-épreuve.
- Règles du code (« Étendre Pécule » : l'article du manuel sur l'appli de bureau, ou celui d'un système de plus) et
  architecture à jour.

## 1.111.0

Pécule a son appli pour Windows : `Pecule-windows-setup.exe`, joint à cette version, installe sur un PC le même
Pécule que l'appli pour Mac — sans serveur ni Docker, les données sur l'ordinateur, ou comme fenêtre d'un Pécule en
ligne. Aucune migration, aucun réglage nouveau pour qui héberge.

- **L'appli pour Windows** (Windows 10 ou 11, 64 bits) s'installe dans ton compte, sans droits d'administrateur :
  l'installateur se télécharge depuis la page de la version et se lance. Il n'est pas signé par un certificat
  d'éditeur : Windows affiche « Windows a protégé votre ordinateur », que « Informations complémentaires » puis
  « Exécuter quand même » passent ; son empreinte se compare à `SHA256SUMS-windows`. Marche à suivre :
  `docs/guide/appli-windows.md`, et dans le manuel « L'appli pour Windows ».
- **Une barre de menus rangée comme Windows range les siennes** — Fichier, Édition, Affichage, Aller, Aide.
  « Fichier » porte ce qui crée et ce qui lance : « Nouvelle opération… » (Ctrl+N) dans un compte tenu à la main,
  « Nouvelle conversation » avec l'assistant (Ctrl+Maj+N), « Déposer un document… » (Ctrl+O), « Synchroniser les
  banques », « Imprimer… » (Ctrl+P), « Réglages… » (Ctrl+,), « Changer de Pécule… », « Fermer la fenêtre »
  (Ctrl+W) et « Quitter Pécule ». « Aller » ouvre chaque écran, les plus courants de Ctrl+1 à Ctrl+9 ;
  « Rechercher… » est dans Édition, l'assistant, le menu replié et les montants masqués dans Affichage, le manuel
  (F1) et les raccourcis clavier dans Aide. Chaque menu s'ouvre par Alt et sa lettre soulignée ; un écran que le
  foyer a retiré est grisé, et tout ce qui parle à l'écran l'est hors d'une page de Pécule.
- **« Imprimer… »** (Ctrl+P) imprime l'écran où l'on est, et lui seul — sans le menu, la barre du haut ni
  l'assistant, en clair —, par le dialogue d'impression de la fenêtre : aperçu, imprimante, « Enregistrer au format
  PDF ». Les feuilles ne portent ni la date, ni le titre, ni l'adresse qu'un navigateur écrit en haut et en bas.
- **Un document se dépose d'où qu'on soit**, comme sur Mac : glissé sur la fenêtre, quel que soit l'écran, il part
  au Coffre, qui s'ouvre ; « Déposer un document… » ouvre le choix de fichiers de Windows pour le même dépôt ; et
  des fichiers ou un dossier glissés sur le raccourci de Pécule, sur le Bureau, partent de même au Coffre — l'appli
  s'ouvre si elle ne l'était pas. Pécule ne devient l'appli d'aucun type de fichier.
- **Garder Pécule ouvert, fenêtre fermée** (Réglages → Cet appareil ; éteint d'origine : fermer la fenêtre quitte
  l'appli, et Pécule ne synchronise et n'envoie d'alertes que tant qu'il est ouvert). Allumé, Pécule garde son
  icône près de l'horloge, dans la zone de notification — un clic rouvre la fenêtre —, la base tourne et les
  notifications de l'ordinateur continuent d'arriver. Le menu de l'icône, au clic droit, mène droit à la recherche,
  à une conversation neuve, aux cinq écrans les plus courants et à la synchronisation des banques — ce que fait le
  menu du Dock sur Mac.
- **La pastille de « À traiter »** sur le bouton de la barre des tâches : le nombre de lignes, jusqu'à 99 (fenêtre
  fermée, un point rouge sur l'icône de la zone de notification). Et **la liste de raccourcis** : un clic droit sur
  le bouton de Pécule propose les mêmes gestes que le menu de l'icône ; Pécule épinglé, elle sert aussi quand il
  est fermé — il s'ouvre, puis fait ce qui a été choisi.
- **Ouvrir Pécule à l'ouverture de session** (Réglages → Cet appareil) : Windows le lance avec ta session — sans
  montrer sa fenêtre si tu le gardes ouvert, fenêtre fermée. Coupé dans les paramètres de Windows (Applications →
  Démarrage), il s'y rétablit : l'écran le dit et y renvoie.
- **La fenêtre s'ouvre dans la place de l'écran**, barre des tâches exclue — sur un petit écran (1 366 × 768, ou
  un écran affiché à 150 %), elle prend ce qu'il laisse au lieu de dépasser —, puis garde la taille et la place
  qu'on lui donne, et se rouvre agrandie si tu l'as quittée agrandie. Elle se rouvre aussi sur l'écran de Pécule
  où tu l'as quittée — le budget si tu y étais, plutôt que le tableau de bord. Sa barre de titre et sa barre de
  menus prennent le clair ou le sombre de Pécule. Épinglée à la barre des tâches, elle n'y a qu'un bouton, d'où
  qu'elle soit lancée.
- **La taille de l'affichage** se règle par le menu Affichage, au pavé numérique, et par Ctrl et la molette de la
  souris : un cran, un palier, et l'appli retient le choix. F11 met la fenêtre en plein écran.
- **Les touches d'un navigateur n'y font rien** — chercher dans la page, l'enregistrer, en voir le code : Pécule
  est une appli. F5 recharge l'écran, Ctrl+F ouvre la recherche de Pécule, les touches « page précédente » et
  « page suivante » d'un clavier et les boutons du pouce d'une souris font ce qu'ils disent. Le clic droit ne
  propose que ce qui touche au texte.
- **Elle se met à jour quand tu le demandes** : l'accueil annonce la version, « Mettre à jour » télécharge son
  installateur, vérifie sa signature — celle du projet — et remplace l'appli, puis la rouvre. Le menu Aide →
  « Rechercher une mise à jour… » pose la question à tout moment.
- **Son installateur ne touche qu'à l'appli, jamais à tes données.** Il porte le logo de Pécule et parle la langue
  de ton Windows. Désinstallée, l'appli ne laisse derrière elle que tes données : ses raccourcis, son inscription
  auprès de Windows, ses notifications, sa liste de raccourcis et son ouverture de session s'en vont. Sa case de
  désinstallation dit ce qu'elle retire : « Effacer aussi la session et le cache de la fenêtre (les données de
  Pécule restent) ». Pour effacer un Pécule : « Effacer ce Pécule… », dans l'appli — il part à la corbeille de
  Windows.
- **Ce qu'elle attend de Windows** : sa fenêtre web (WebView2, celle d'Edge, que l'installateur télécharge si elle
  manque) et les bibliothèques Visual C++ de Microsoft, presque toujours déjà là. L'appli ne les embarque pas — la
  licence de MySQL ne le permet pas — ; si elles manquent, elle le dit au démarrage et donne où les prendre.
- **Un compte dont le nom s'écrit dans un autre alphabet que son Windows** (grec, polonais, japonais sur un Windows
  en français) : Pécule démarre, en joignant sa base par le nom court du dossier, que Windows garde à côté du
  vrai. Sur un disque qui ne garde pas de noms courts, l'appli le dit avant de lancer la base, et le guide a sa
  page (« Un nom de compte que Windows n'écrit pas »).
- **Sur Mac aussi, et dans un navigateur** :
  - **L'écran « Où vivront tes données ? » montre ses deux choix d'un coup** : dans une fenêtre large et basse,
    le schéma passe à gauche des cartes. Avant, il fallait y défiler pour trouver « Créer mon Pécule ici ».
  - **Une recherche de mise à jour qui n'a rien pu lire le dit** : « Pécule n'a pas pu lire la page de ses versions
    pour l'instant : réessaie un peu plus tard. Tu as la version … », au lieu de « vérifie ta connexion » quand
    c'est la page des versions qui ne répond pas. Et les écrans nomment le bon menu pour « Rechercher une mise à
    jour… » : « Aide » dans la fenêtre de Windows, « Pécule » dans celle du Mac.
  - **Quand la base ou le serveur s'arrête en cours de route**, l'écran dit « Pécule s'est arrêté » — plus
    « Pécule n'a pas pu démarrer » —, puis ce qui est arrivé et quoi faire ; les lignes du journal de la base,
    qui s'affichaient telles quelles, sont repliées sous « Détail technique ».
  - **L'écran de connexion suit le thème** : en « auto », il passe au sombre et revient au clair avec le système,
    sans rechargement — dans un navigateur aussi.
  - **La présentation de bienvenue ne revient pas après s'être fermée** : quand le navigateur refusait le
    changement d'écran de sa sortie, elle s'en allait par un chargement de page, qui y renvoyait parfois.
- **Toute version porte désormais les deux applis** : une version de Pécule n'est publiée que si l'appli pour
  Windows et celle pour Mac ont toutes deux passé leurs essais.
- À savoir : c'est la première version de l'appli pour Windows. Elle a été essayée sur Windows 11 et sur Windows
  Server 2025, pas sur Windows 10 ; avec un clavier français et un clavier américain ; sur un seul écran. Comme sur
  Mac, elle n'a ni l'accès depuis le téléphone ni la clé d'accès (on y entre par un mot de passe, si l'on en
  choisit un). Le menu du clic droit et le dialogue d'impression sont dans la langue de Windows, pas dans celle de
  Pécule. Sur un clavier français, la touche du 6 écrit « - » sans Maj : Ctrl et elle réduisent l'affichage, et le
  sixième écran demande Maj. Les phrases de l'écran de démarrage et d'arrêt qui viennent de la base ne sont écrites
  qu'en français. Sur un disque sans noms courts, un compte au nom hors de l'alphabet de son Windows garde l'arrêt
  expliqué, et le détour du guide ne vaut pas pour le clic d'une notification.

Pour qui modifie le code :

- **L'appli pour Windows retient une version, comme celle du Mac.** Le flux de publication appelle le flux « Appli
  de bureau (Windows) » (`publication: true`) : ses étapes restent souples, pour que son bilan les dise toutes, et
  c'est le bilan — sa dernière étape — qui fait échouer la tâche si l'une n'est pas passée. La tâche « signature »
  attend les deux applis, la tâche « publication » attend la signature, sans condition écrite. L'installateur est
  signé par la clé du projet avec l'archive du Mac (`pecule-windows.json`), joint à la version avec
  `SHA256SUMS-windows`, attesté, et proposé dans ses notes (`installBlock`, `WINDOWS_FILES`,
  `src/lib/release-notes.ts`). `scripts/etiquette.mjs` dit quelles étapes de Windows ont retenu une version
  (`windowsBilan`, `src/lib/release-queue.ts`) et comment rejouer un essai qui a flanché sans que le code soit en
  cause (`gh run rerun <flux> --failed`, sur la même étiquette) ; `--controle <nom>` attend les deux flux d'une
  branche `bureau/…`.
- **Le serveur retient ce qu'une version porte** (`latest.apps`, lu dans ses pièces jointes : `appSystems`,
  `src/lib/update-notice.ts`) : une version sans l'appli d'un système — celles d'avant celle-ci, pour Windows —
  n'est annoncée ni à sa fenêtre, ni dans l'appli de bureau de ce système (`appCarried`, `stateOf`).
- **La fenêtre** (`bureau/src-tauri/src/main.rs`, règles pures dans `apparence.rs`) : sous Windows rien ne ramène
  une fenêtre à son écran comme sur Mac — `tenir_dans_l_ecran` (`apparence::dans_la_zone`), dans la zone de travail
  de l'écran où elle se trouve (`ecran_d_ouverture`), sans déplacer une place choisie ; `agrandie`, `fermeture`
  et `allure` sont des clés de `fenetre.json` ; l'allure est dite par la page (`src/client/shellTheme.ts`,
  `regler_l_allure`, `apparence::Allure`) ; le programme se présente à Windows sous l'identifiant de son raccourci
  (`declarer_l_appli`).
- **La barre de menus et ses touches** (`menus::barre_de_fenetre`, `touches_du_menu`) : WebView2 ne rend pas les
  touches à la fenêtre, la coque les lit avant la page. Une frappe va au signe que la touche écrit sur le clavier
  de la personne (`menus::prise_au_clavier`, `menus::lettre_d_acces`) ; les touches d'un navigateur sont coupées
  (`sans_touches_de_navigateur`) ; la fenêtre de devant se demande à Windows, jamais à la bibliothèque, qui dit
  sans clavier une fenêtre dont la page l'a pris (`fenetre_devant`, `touches_d_une_autre_fenetre`,
  `menus::prise_ailleurs`).
- **La zone de notification, la pastille, la liste de raccourcis** : `zone.rs` (son menu repris de
  `menus::du_dock`), `apparence::points_de_pastille` (dessinée par une règle pure), `liste.rs` (des tâches
  « pecule.exe --geste <nom> » données à Windows par `ICustomDestinationList` ; `instance.rs` ne retient qu'un nom
  de `menus::du_dock` — une ligne de commande s'écrit par n'importe qui). `ouverture.rs` : le registre du compte.
- **Le dépôt** : les fichiers que porte la ligne de commande d'un lancement sont gardés par le premier programme
  ou passés à la fenêtre ouverte (`instance.rs` : `fichiers_portes`, `Message::Depot`), puis donnés par la coque
  au champ de dépôt de la page (`remettre_au_champ_de_depot`, `DOM.setFileInputFiles`) : la page ne reçoit aucune
  API. Ce que la coque demande à la page est joué comme le geste d'une personne (`jouer_comme_un_geste`).
- **L'impression** : `impression.rs` (le dialogue de WebView2, ouvert par la page rangée ; `PrintToPdf` pour
  l'essai), `src/client/print.ts`, `src/styles/impression.css`.
- **La taille de l'affichage** : WebView2 ne prend pas toujours la taille qu'on lui donne pendant qu'une page finit
  de se charger — la coque relit l'échelle de la page et la redonne (`tenir_le_zoom` ; `zoom_pris`,
  `zoom_relu_apres`). La molette est comptée en crans par la page et dite à la coque (`src/client/shellWheel.ts`,
  `wheelZoom`, `wheelPoints`, `shellNote("molette")`) : WebView2 ne grossit rien de lui-même.
- **L'installateur** (`bureau/src-tauri/tauri.windows.conf.json`, `windows/accroches.nsh`, `windows/langues/`) :
  son image est écrite par la fabrication (`src/lib/installer-art.ts`) ; les textes du modèle de Tauri sont repris
  pour la case du désinstallateur ; l'installation note sa langue, que le désinstallateur relit ; le
  désinstallateur fait retirer ses notifications à l'appli (`pecule.exe --oublier-notifications`). Le modèle
  s'arrête sans question quand le programme de l'appli est tenu par quelqu'un qu'il ne peut pas fermer — un service
  de Windows qui inventorie le fichier : l'accroche attend l'accalmie (`PECULE_LIBRE`, `PECULE_OUVERTE`) et retire
  elle-même le programme, l'appli une fois fermée (`PECULE_SANS_PROGRAMME`). Une version remplacée par
  l'installateur d'une autre garde l'ouverture de session et les notifications ; « pour de bon » se décide en un
  endroit (`PECULE_POUR_DE_BON`).
- **MySQL pour Windows ne lit un chemin que dans la page de codes du système** : ses données, son journal, son
  dossier et son propre programme passent par le nom court du dossier (`pathForMysql`, `underName`,
  `src/lib/desktop.ts` ; `forMysql`, `dataForMysql`, `findMysql`, `scripts/bureau.mjs`).
- **L'écoute de l'instance unique** (`instance.rs`) : chaque arrivée a son fil (`A_LA_FOIS`) et un délai pour dire
  sa ligne entière (`ligne_avant`) — qui se tait ne retient plus l'écoute.
- **La recherche de mise à jour** : la bibliothèque ne distingue pas un fichier absent d'une panne
  (`ReleaseNotFound` pour toute réponse qui n'est pas un succès) : un seul message, `updateNoAnswer`
  (`src/lib/desktop-texts.ts`). L'écran d'arrêt : `evenement_superviseur` (`stopped`, `technique`),
  `bureau/src-tauri/demarrage/`. Le thème s'applique à la racine de l'appli (`useTheme()`, `src/client/app.tsx`),
  plus dans la coquille seule. La fin de la présentation de bienvenue est retenue par l'onglet
  (`src/lib/welcome-close.ts`).
- **Essais** (`bureau/essais/`) : l'installateur est aussi joué avec ses fenêtres, page par page (`pages.mjs`,
  `lib/pages.ps1`) ; `fenetre.mjs --clavier` frappe de vraies touches et tourne la vraie molette, seulement devant
  sa propre fenêtre ; `installateur.mjs --notifications-coupees` joue un compte qui a coupé ses notifications ;
  `cycle.mjs` joue un dossier au nom hors de la page de codes. Un contrôle qui ne peut pas se jouer échoue, il ne
  se tait pas. Le flux Windows compte seize étapes à son bilan.

## 1.110.1

Un correctif de l'appli pour Mac : la 1.110.0 pouvait se figer quand on la lançait en glissant un fichier sur son
icône du Dock. Aucune migration, aucun réglage nouveau pour qui héberge.

- **L'appli fermée, lancée par un fichier glissé sur son icône du Dock, ne se fige plus.** Avec la 1.110.0, la
  fenêtre s'ouvrait sur Pécule puis ne répondait plus — ni clic, ni menu : il fallait forcer l'appli à quitter, et
  le fichier n'était pas pris. La même chose pouvait arriver à un fichier glissé sur l'icône avant d'être
  connecté. Le fichier part maintenant au Coffre dès que Pécule est ouvert sur ta session, comme prévu.
- **Activer les notifications de l'ordinateur à l'instant où l'appli en affiche une ne peut plus la figer.** Un
  défaut plus ancien, du même genre et bien plus rare, trouvé en relisant : il n'a jamais été signalé.
- Rien d'autre ne change : glisser un fichier sur la fenêtre, sur l'icône de l'appli déjà ouverte, ou passer par
  « Déposer un document… » n'était pas touché. Dans un navigateur et sur un téléphone, rien.
- À savoir : le correctif vient avec la mise à jour de l'appli pour Mac elle-même. Rien n'a été perdu ni écrit de
  travers : un fichier qui n'a pas été pris est simplement à redéposer.

Pour qui modifie le code :

- **Deux fils s'attendaient l'un l'autre.** À la première page d'un lancement, la page dit ses écrans
  (`shellNote("menu")`) : la coque met en file, pour le fil principal, le réglage du menu (`regler_le_menu`), puis
  remet le dépôt qui attendait (`depot::la_page_ecoute` → `proposer` → `la_page_sait`). `la_page_sait` prenait le
  verrou de ce que la page a dit (`coque.sans`) et, ce verrou tenu, demandait à la fenêtre ce qu'elle montre
  (`fenetre_sur_pecule` → `url()`) — une question que la bibliothèque, hors du fil principal, pose au fil principal
  en attendant sa réponse. Or le fil principal jouait d'abord le réglage du menu, qui attendait ce même verrou.
  Relevé dans la fenêtre du Mac, pile à l'appui (`sample`) : le fil principal dans `regler_le_menu`, sur le verrou ;
  l'autre dans `la_page_sait`, sur l'adresse de la fenêtre. Il fallait qu'un dépôt attende à cet instant-là : une
  appli lancée par un fichier, ou un fichier remis avant la connexion — ailleurs le menu ne se règle pas au moment
  où le dépôt est remis, et les essais de la 1.110.0, qui remettaient leurs fichiers à une appli déjà devant son
  foyer, ne le voyaient pas.
- **Aucun verrou tenu pendant qu'on interroge une fenêtre** : `la_page_sait` demande d'abord ce que la fenêtre
  montre, puis prend le verrou ; `proposer` le demande avant de reprendre celui du dépôt (`ATTENTE`), que le fil
  principal prend lui aussi quand la page ouvre son choix de fichiers (`reponse`). La règle est écrite dans
  `CLAUDE.md`.
- **Un verrou pris dans la condition d'un « if let » est tenu jusqu'au bout du bloc** (édition 2021 de Rust). Quand
  la page dit que l'appli vient d'être inscrite comme appareil (« inscrit »), le verrou du dossier des données
  (`coque.dossier`) restait ainsi tenu pendant que `notifications::file_neuve` attendait celui des notifications
  montrées (`MONTRE`) — qu'une relève tient, de son côté, en attendant celui du dossier pour écrire son journal
  (`recues` → `montrer` → `consigner`). Deux fils, deux verrous, pris dans l'ordre inverse : il fallait une
  inscription à l'instant où une relève montre une notification. Le dossier est maintenant lu d'abord, son verrou
  rendu ; même geste pour la taille de l'affichage (`regler_zoom`), qui ne risquait rien mais tenait ce verrou
  pendant l'écriture de `fenetre.json`. Lu dans le code, pas reproduit : la course est trop étroite pour un essai.
- **Son essai** (`bureau/essais/fenetre.mjs`, scénario « lancée par un dépôt », sur Mac) : l'appli fermée est
  lancée et reçoit aussitôt un fichier (`{ "deposer": [...] }`), avant que Pécule soit prêt ; la première page dit
  ce qu'elle sait faire, le menu se règle, la coque doit répondre encore, et le fichier ouvrir son lot au Coffre.
  Joué contre la coque de la 1.110.0, il échoue (« la coque ne répond pas ») ; une coque qui ne répond plus y est
  arrêtée d'office, pour que la suite se joue.

## 1.110.0

Un document se dépose d'où que tu sois : glissé sur la fenêtre de Pécule, quel que soit l'écran, sur l'icône de
l'appli pour Mac dans le Dock, ou choisi par « Déposer un document… » (⌘O). Aucune migration, aucun réglage
nouveau pour qui héberge.

- **Glisse un fichier sur Pécule, où que tu sois** — un fichier, plusieurs, un dossier entier. Un voile dit où il
  va (« Dépose : Pécule s'occupe du reste »), le Coffre s'ouvre et le prend comme un dépôt fait depuis le Coffre :
  il est rangé, lu, et rien n'est écrit sans ta validation. Jusqu'ici il fallait d'abord ouvrir le Coffre. Dans un
  navigateur comme dans l'appli de bureau.
- **Ce qu'un écran prend déjà lui-même, il le garde** : un fichier glissé sur l'assistant reste la pièce jointe de
  ta question, la clé glissée dans le guide de la banque reste au guide. Dans le Coffre, c'est sa zone de dépôt
  qui s'allume, comme avant.
- **Dans l'appli pour Mac, glisser un fichier sur la fenêtre marche enfin.** La fenêtre gardait le glisser pour
  elle : ni la zone de dépôt du Coffre ni l'assistant ne recevaient le fichier — il fallait passer par « Choisir
  des fichiers ».
- **Sur l'icône du Dock** (appli pour Mac) : un fichier, plusieurs ou un dossier glissés sur l'icône de Pécule
  partent au Coffre, et la fenêtre revient devant. Pécule ne devient pour autant l'appli d'aucun type de fichier :
  il n'apparaît ni dans « Ouvrir avec », ni comme appli par défaut d'un PDF ou d'une image.
- **« Déposer un document… » (⌘O)**, dans le menu « Fichier » de l'appli pour Mac : le choix de fichiers du Mac,
  d'où que tu sois, et le Coffre prend la suite. Grisé là où il ne mènerait à rien — l'écran de démarrage, celui
  où l'on choisit son Pécule, un Pécule en ligne plus ancien que l'appli.
- Sur un téléphone, rien ne change. Le manuel le dit (« Ranger un document dans le coffre », « L'appli pour Mac »,
  « Raccourcis clavier »).
- À savoir : un dossier glissé sur la fenêtre garde ses sous-dossiers ; glissé sur l'icône du Dock, il arrive par
  ses fichiers seuls, deux fichiers du même nom distingués par « (2) ». 400 fichiers au plus par dépôt, comme
  avant. Un dépôt fait pendant qu'un autre est encore en cours d'envoi n'est pas pris, comme avant. Des fichiers
  déposés sur l'icône avant que Pécule soit ouvert sur ta session — au lancement, avant la connexion — l'attendent
  trois minutes, puis sont oubliés. Dans l'appli pour Mac, tout cela vient avec la mise à jour de l'appli
  elle-même — c'est sa fenêtre qui retenait le glisser —, pas avec celle du Pécule auquel elle est reliée. Dans
  l'appli pour Windows, la fenêtre ne retient plus le glisser non plus ; « Déposer un document… » n'y est pas
  encore au menu.

Pour qui modifie le code :

- **Une seule écoute de la fenêtre** (`components/DropAnywhere.tsx`, dans la coquille), en phase de remontée : elle
  ne prend que les fichiers qu'aucune zone de l'écran n'a retenus (`dropGoesTo`, `src/lib/deposit.ts`), les remet
  (`handOver`, `src/client/deposit.ts`) à la liste du Coffre (`useHandedOver`, dans `useDeposit`,
  `pages/Documents.tsx`), que la coquille ouvre si l'on n'y est pas (`atVaultList`). L'écran du Coffre n'écoute
  plus la fenêtre lui-même : il dit qu'il a une zone de dépôt (`useDropZone`), qui s'allume à la place du voile.
  Les chemins d'un dépôt sont tous différents (`uniquePaths`).
- **Un dépôt se lit pendant son évènement** : `droppedFiles` (déplacé dans `src/lib/deposit.ts`, essayé) relève
  tout ce que le dépôt porte avant sa première attente, et une entrée qui ne se lit pas — WebKit refuse celle d'un
  fichier sans chemin, « NotFoundError » — ne fait plus perdre tout le dépôt : le fichier relevé est pris à sa
  place.
- **La coque ne retient plus le glisser** (`disable_drag_drop_handler`, `main.rs`). Mesuré le 06/12/2026 dans la
  fenêtre du Mac : avec le gestionnaire de la bibliothèque, la page ne reçoit ni `dragover` ni `drop` ; sans lui,
  elle les reçoit avec de vrais fichiers. Un fichier lâché là où rien ne l'attend (l'écran du lieu) ne fait rien :
  la règle de navigation de la fenêtre refuse son adresse.
- **Un fichier remis à l'appli par le système n'est que déposé** (`bureau/src-tauri/src/depot.rs`,
  `RunEvent::Opened`) : rien du fichier ne passe par la coque, la page ne reçoit aucune API. La coque demande à la
  page le geste `depot` — celui de « Déposer un document… », que la page nomme (`SHELL_MENU_NAMED`,
  `QUE_LA_PAGE_NOMME`) —, la page ouvre son choix de fichiers, et la coque, passée devant la bibliothèque là où
  WebKit pose la question (`runOpenPanelWithParameters`), y répond par les fichiers remis : une fois, dans les
  huit secondes qui suivent sa demande (`reponse`) ; sinon le panneau du système s'ouvre comme avant. Elle n'attend
  qu'une page qui écoute (`la_page_ecoute`, `la_page_part`). Un dossier remis est parcouru par la coque (huit
  niveaux, 400 fichiers, sans fichiers techniques) : un choix de fichiers ne porte pas de sous-dossiers.
- **`Info.plist`** : `CFBundleDocumentTypes` déclare les types de `IMPORT_EXTENSIONS` (`src/lib/imports.ts`) et un
  dossier, sous `LSHandlerRank` « None » ; un test compare, et la fabrication le relit dans l'appli fabriquée
  (`bureau/fabriquer.mjs`).
- **Essais** : la recette reçoit `{ "deposer": [...] }` (des fichiers remis comme par le Dock) et
  `{ "glisser": [...], "lacher": false }` — un glisser du système joué sans la souris (`glisser.rs`, pour la
  recette seulement : un faux glisser, de vrais fichiers, un presse-papiers à lui ; ses appels sont gardés d'une
  exception d'AppKit, `objc2` avec `exception`). En recette, le choix de fichiers du système ne s'ouvre jamais : la
  question de la page est notée (`choix-de-fichiers`). Sauf sur une machine jetable, à qui on le dit
  (`fenetre.mjs --panneau-reel`, que le flux « Appli de bureau » passe) : une question y va jusqu'au panneau du
  système, que la coque referme comme par « Annuler » — tout choix de fichiers de l'appli prend désormais ce
  chemin. `deposits`, `bureau/essais/fenetre.mjs`, sur Mac.

## 1.109.0

L'appli pour Mac reçoit un menu « Fichier » — une opération, une conversation, la synchronisation des banques —,
imprime l'écran où tu es (« Imprimer… », ⌘P) et propose ses raccourcis d'un clic droit sur son icône du Dock.
Aucune migration, aucun réglage nouveau pour qui héberge.

- **Un menu « Fichier »**, entre « Pécule » et « Édition », là où macOS range ce qui crée et ce qui lance :
  « Nouvelle opération… » (⌘N) ouvre la feuille de saisie par-dessus l'écran où tu es, sans passer par Opérations ;
  « Nouvelle conversation » (⇧⌘N) ouvre l'assistant sur une conversation neuve ; « Synchroniser les banques » fait
  ce que fait le bouton de la barre du haut, et le bouton tourne aussi quand c'est le menu qui l'a demandé ;
  « Fermer la fenêtre » (⌘W) y vient du menu « Fenêtre ».
- **Rien n'y est proposé qui ne ferait rien.** « Nouvelle opération… » est grisée tant que tu ne tiens aucun compte
  à la main — une opération ne se saisit que sur un tel compte —, et s'offre dès que tu en crées un, sans rien
  relancer. Devant un Pécule en ligne plus ancien que l'appli, qui ne connaît pas ces gestes, ils sont grisés.
- **« Imprimer… » (⌘P) imprime l'écran où tu es, et lui seul** : ni le menu, ni la barre du haut, ni l'assistant.
  L'écran se range à la largeur de la feuille de ton Mac — une A4 debout, d'ordinaire —, comme il se range dans
  une fenêtre étroite : un tableau y garde ses colonnes essentielles, les cartes du tableau de bord s'y suivent
  l'une sous l'autre. Il s'imprime en clair, dans le style d'origine, même si tu travailles en sombre, puis l'appli
  retrouve son allure. D'une feuille à l'autre, une ligne, un graphique ou une carte ne sont pas coupés en deux.
  De quoi garder un mois de budget, une liste d'opérations, un état du patrimoine — sur papier ou en PDF, par le
  dialogue d'impression du Mac.
- **Le menu du Dock** : un clic droit sur l'icône de Pécule propose « Rechercher… », « Nouvelle conversation »,
  les cinq écrans les plus courants (Tableau de bord, Opérations, Analyse, Budget, Soldes à venir) et
  « Synchroniser les banques ». Fenêtre fermée, le choix la ramène devant, sur l'écran demandé.
- Dans un navigateur, sur un téléphone et dans l'appli pour Windows, rien ne change — l'impression d'un navigateur
  reste ce qu'elle était. Le manuel le dit (« L'appli pour Mac », « Raccourcis clavier »).
- À savoir : une fiche ouverte par-dessus l'écran n'est pas imprimée, c'est l'écran dessous qui l'est ; sur une
  feuille A4 debout, le texte courant s'imprime à un peu plus de huit points ; l'écran est rangé avant que le
  dialogue s'ouvre — si tu y choisis le sens couché, il s'imprime à la même largeur, centré sur la feuille, sans
  s'élargir ; un intitulé peut rester seul au bas d'une feuille, son contenu sur la suivante.

Pour qui modifie le code :

- **Un geste que toute page ne sait pas faire se nomme.** La page dit à la fenêtre, à côté des écrans que le foyer
  a retirés (`sans`), les gestes qu'elle sait faire chez lui (`avec`, dans `shellNote("menu")` ;
  `shellMenuGestures`, `src/lib/desktop.ts`) : la coque grise ceux qu'elle n'a pas nommés (`menus::retires`,
  `menus::offert`). Les deux listes sont les mêmes (`SHELL_MENU_NAMED`, `QUE_LA_PAGE_NOMME` ; un test compare). Une
  page qui n'a rien dit — un Pécule en ligne d'avant, une page pas encore montée — n'en nomme aucun.
- **Les trois gestes de « Fichier »** passent par le chemin des autres (`pecule-menu`, `useShellMenu`), retenus par
  la coquille (`components/Layout.tsx`) : `NewOperationSheet` (`components/ManualEntry.tsx`, chargée à la demande),
  `newThread` (`src/client/assistantBus.ts` : l'assistant ouvert retient la demande, comme par son bouton),
  `useBankRefresh` (`src/client/bankRefresh.ts` : le geste et sa réponse, pour le bouton et pour le menu ;
  `useSyncing` dit une synchronisation en cours d'où qu'elle vienne).
- **L'impression** (`bureau/src-tauri/src/impression.rs`) : la coque prévient la page un instant avant
  (`pecule-impression`, qui porte la place que la feuille laisse, en points), puis imprime par l'opération
  d'impression de WebKit, marges de 42 points. La page prend l'allure du papier (`data-paper`, `--paper`,
  `src/client/print.ts` ; règles pures `src/lib/print.ts`), ce qui se mesure à l'écran se mesure de nouveau, et
  c'est cet écran que l'impression lit ; `afterprint` rend l'allure — la coque le joue elle-même si l'impression
  n'a pas pu partir. Toute règle d'impression s'écrit sous `:root[data-paper]` (`src/styles/impression.css` ; un
  test refuse `@media print` seul). Relevé le 06/12/2026 dans la fenêtre du Mac : WebKit met en page une
  impression un quart plus large que la feuille et la réduit — la page prend exactement cette largeur
  (`paperSheet` : 638 points pour une A4 debout), plus large ses coupures tombent au milieu des lignes ; il ne
  coupe ni une grille ni une rangée souple d'une feuille à l'autre (`stacksOneByOne`, `data-paper-flow`) ; une
  couleur en transition s'imprime telle qu'il la trouve (transitions coupées). Un navigateur imprime sans
  prévenir : rien n'y change.
- **Le menu du Dock** (`bureau/src-tauri/src/dock.rs`) : ce que macOS demande à l'appli quand on clique son icône
  (`applicationDockMenu:`). Ses éléments sont les jumeaux de ceux de la barre (`menus::du_dock`, préfixe `dock:`) :
  le même geste (`action_menu`), le même grisage (`regler_le_menu`).
- La recette lit le menu du Dock là où macOS le demande et y choisit un élément par son rang
  (`{ "menu-dock": true }`, `{ "menu-dock": 3 }`), écrit le PDF d'une impression sans dialogue
  (`{ "imprimer": fichier }` ; `"couchee": true` tourne la feuille une fois l'écran rangé, comme par le dialogue)
  et ferme la fenêtre (`{ "fermer": true }`) ; « Imprimer… » du menu n'y fait que noter
  le geste — le dialogue du système ne s'ouvre jamais pour un essai.

## 1.108.0

L'appli pour Mac se rouvre sur l'écran où tu l'as quittée, son icône du Dock porte le nombre de lignes de
« À traiter », et elle peut s'ouvrir avec ta session. Aucune migration, aucun réglage nouveau pour qui héberge.

- **Elle se rouvre où tu l'as laissée.** Tu quittes Pécule sur le budget : à la prochaine ouverture, c'est le budget,
  plus le tableau de bord. L'appli retient l'écran — son adresse seule, ni le filtre ni la fiche ouverte —, pour le
  Pécule de l'ordinateur comme pour un Pécule en ligne, chacun le sien. Rien à régler. Un Pécule effacé de
  l'ordinateur est oublié avec son écran. Sous Windows aussi.
- **Une pastille sur l'icône du Dock** : le nombre de lignes de « À traiter », celles que montre le tableau de bord —
  ce que tu as coupé ou remis à plus tard n'y compte pas. Elle suit ce que tu classes et ce que tu règles, se met à
  jour toutes les cinq minutes tant que Pécule est ouvert, fenêtre fermée comprise, et s'efface quand il n'y a plus
  rien à faire. Elle se coupe dans Réglages → Cet appareil, « Pastille sur l'icône du Dock ».
- **« Ouvrir Pécule à l'ouverture de session »**, au même endroit : Pécule se lance quand tu ouvres ta session sur
  le Mac. C'est macOS qui tient cette liste (Réglages Système → Général → Ouverture) : l'interrupteur montre ce que
  le Mac en dit, et si tu y as coupé Pécule, l'écran le dit et t'y renvoie.
- Corrigé au passage : à la réouverture sur un Pécule en ligne, la première page ne recevait pas ce que l'appli
  écrit sur chaque page — la taille de l'affichage choisie n'y était pas montrée dans les réglages, et le logo
  choisi ne revenait au Dock qu'à la page suivante.
- Dans un navigateur et sur un téléphone, rien ne change. Le manuel le dit (« L'appli pour Mac »).

Pour qui modifie le code :

- **L'écran gardé** est une clé de `fenetre.json`, `ecran` : `{ "ou": "local" | adresse du serveur, "chemin" }`
  (`ecran_valable`, `garder_ecran`, `ecran_garde`, `oublier_ecran`, `bureau/src-tauri/src/lieu.rs`). La coque le
  lit dans l'adresse de sa fenêtre (`garder_l_ecran`, `main.rs`) — la page n'a rien à dire — : quand la fenêtre se
  ferme ou passe derrière, quand on quitte, avant une mise à jour ou « Changer de Pécule… », et chaque minute. Les
  pages hors de la coquille de l'appli ne se gardent pas (`SANS_RETOUR` ; un test compare aux routes de
  `src/client/app.tsx`). La fenêtre s'y rouvre par son premier chargement : pour un Pécule en ligne, elle demande
  ce chemin au serveur avant même qu'il soit reconnu — c'est un chemin déjà demandé à ce même serveur.
- **La pastille** : la fenêtre écrit sur la page qu'elle sait en porter une (`data-pecule-pastille`), la page dit
  le nombre de lignes sans geste de la personne, donc par une demande de fenêtre (`shellNote("pastille", { n })`,
  `useShellBadge`, `src/client/shellBadge.ts` ; règle pure `badgeCount`), et la coque ne lit qu'un nombre
  (`apparence::pastille` : 0 l'efface, « 999+ » au-delà). Le réglage est gardé par l'appareil.
- **L'ouverture avec la session** (`bureau/src-tauri/src/ouverture.rs`) : `SMAppService.mainApp`. La coque n'en
  garde rien : elle écrit sur la page ce que le système répond (`data-pecule-ouverture` : « oui », « non »,
  « a-approuver », rien quand il ne le permet pas), à chaque page et à chaque retour devant la fenêtre ; la page
  demande par `shellAction("ouverture", { geste })`. Une appli jamais inscrite est dite « introuvable » par macOS
  (relevé le 06/12/2026) : le réglage se propose quand même. En recette, le registre du système est joué ; il n'est
  touché pour de bon que sur une machine jetable (`fenetre.mjs --ouverture-reelle`, `PECULE_OUVERTURE_REELLE`).
- `dire_a_la_page` (`main.rs`) réunit ce que la fenêtre écrit sur une page de Pécule, et le dit aussi à la page
  déjà là quand son serveur vient d'être reconnu. La recette lit la pastille là où le Dock la tient
  (`{ "pastille": true }`), l'ouverture avec la session (`{ "ouverture": true }`), et « relever » joue ce que la
  coque fait chaque minute, écran gardé compris.
- Les lignes du réglage ne se montrent que si la fenêtre dit savoir le faire, quel que soit le système : sous
  Windows, où la fenêtre n'écrit encore ni l'un ni l'autre, l'écran ne propose ni pastille ni ouverture avec la
  session.

## 1.107.0

Une facture dont le paiement est en cours d'autorisation le dit, au lieu d'être signalée « sans paiement » : elle
sera reliée d'elle-même quand la banque aura écrit l'achat. Aucune migration, aucun réglage nouveau.

- **« en cours d'autorisation », dans la liste des factures.** Tu paies par carte, tu déposes la facture le jour
  même : ta banque a autorisé le paiement sans l'avoir encore écrit, et Pécule ne peut relier une facture qu'à une
  opération. La facture restait donc « à rapprocher », comme si son paiement manquait. Quand une autorisation en
  cours de tes comptes ou de tes cartes est du même montant, chez le même marchand, à une date proche, la colonne
  « Paiement » dit maintenant « en cours d'autorisation », au sablier ; sur téléphone, le sablier suit la date.
- **Sa fiche montre le paiement qu'elle attend.** En tête, « Paiement en cours d'autorisation » ; sous
  « Opérations reliées », l'encart en pointillé des autorisations, avec l'enseigne, le jour, le lieu, la carte et le
  montant, et une phrase qui dit la suite : la facture sera reliée d'elle-même quand l'opération arrivera, d'ici
  quelques jours. Si plusieurs paiements lui ressemblent, la fiche le dit aussi : tu choisiras le bon. Rien n'est
  relié d'avance — une autorisation n'est pas une opération, et son montant peut encore changer.
- **Elle n'est plus comptée parmi les factures sans paiement** : ni dans « À traiter », ni dans la pastille du
  menu, ni sous le filtre « À rapprocher ». Elle y revient si l'autorisation disparaît sans que l'achat soit écrit.
- **L'assistant le sait** : à « pourquoi ma facture n'est pas reliée ? », il répond que le paiement est en cours
  d'autorisation et ne propose ni de la relier ni de la marquer « sans opération » (`get_invoice`,
  `find_payment_candidates`, `search_invoices`, aussi par le serveur MCP).
- Le rapprochement lui-même ne change pas : la facture est reliée à la première lecture de la banque qui apporte
  l'achat écrit, comme avant. Le manuel le dit (« Rapprocher une facture », « Autorisations en cours ») ; la démo
  montre une telle facture.

Pour qui modifie le code :

- `heldPayments` (`src/lib/invoices.ts`) est la règle : une autorisation paie une facture quand le rapprochement
  la tiendrait pour une candidate sûre une fois écrite — même montant, même marchand, jour du paiement dans la
  fenêtre (`scoreCandidate`). `awaitedInvoices` (`src/server/invoices.ts`) l'applique aux autorisations des comptes
  du membre (`memberHolds`) et aux factures qu'il voit ; `alone` dit qu'elle sera reliée d'office.
- « À rapprocher » a une seule définition, `TO_MATCH`, à laquelle l'écran, « À traiter » et les outils retirent
  les factures en attente (`notInvoices`). Rien n'est écrit : ni lien, ni colonne, ni table.
- À l'écran, `HoldsBox` prend le titre, la phrase et la bulle de l'endroit où on le pose (`title`, `note`, `tip`,
  `total`).

## 1.106.1

Première version publiée depuis la 1.104.0 : elle apporte aussi ce que décrivent les 1.105.0 et 1.106.0, qui n'ont
pas été publiées — **la barre des menus de l'appli pour Mac** (1.105.0) et **l'encart « Autorisations en cours »**
(1.106.0 : un achat par carte du jour se voit avant que la banque l'ait écrit). Leurs sections du journal des
versions (`CHANGELOG.md`) les décrivent. La 1.105.0 n'est pas sortie parce que les essais de sa publication y ont trouvé un défaut, corrigé ici ;
leurs contrôles en ont montré un autre, plus ancien, qui vaut partout — navigateur, téléphone, appli : c'est le
premier point.

Migrations : celle de la 1.106.0 (une table de plus, `bank_holds`), appliquée seule au démarrage ; cette version
n'en ajoute pas. Aucun réglage nouveau.

- **Une page demandée pendant qu'un écran charge encore ne te ramène plus sur place.** Quand le code d'un écran ne
  se chargeait pas, Pécule croyait à une nouvelle version et rechargeait la page (depuis la 1.4.1). Mais ce
  chargement est aussi coupé dès qu'une autre page est demandée — une adresse ouverte, un départ vers un autre
  site : la page se rechargeait alors sur place, et celle qu'on demandait ne s'ouvrait pas. Pécule ne recharge
  plus que si le serveur sert bien une autre version. Sinon — le réseau a flanché au mauvais moment — l'écran dit
  qu'il n'a pas pu s'afficher et propose « Recharger », au lieu de recharger de lui-même.
- **Un chargement de page ne se perd plus quand la page parle à sa fenêtre.** Dans l'appli pour Mac, l'écran dit à
  la fenêtre, en s'ouvrant, les écrans que ton foyer a retirés, pour son menu « Aller ». La 1.105.0 le disait d'une
  façon qui pouvait annuler un chargement de page demandé au même instant : l'écran attendu ne s'affichait pas.
  C'est dit autrement, sans toucher à ce que fait la fenêtre.
- **La relève des notifications de l'appli pour Mac avait la même faiblesse**, depuis qu'elle existe : quand les
  notifications de l'ordinateur sont activées, l'appli relève chaque minute ce qui l'attend, et un chargement de
  page demandé à l'instant précis où la réponse revenait pouvait ne mener nulle part. Il fallait jouer de
  malchance, à quelques millièmes de seconde près ; ce n'est plus possible. Le logo choisi pour le Dock est dit à
  la fenêtre de la même façon.

Pour qui modifie le code :

- **Un morceau de code qui ne se charge pas ne fait recharger la page que si le serveur sert une autre version**
  (`loadChunk`, `src/client/reload.ts`) : la page redemande sa page d'entrée et y lit le script d'entrée, dont le
  nom change à chaque version (`entryOf`, `anotherVersion`, `src/lib/reload.ts`). La même version, ou un serveur
  qui ne répond pas : pas de rechargement, l'erreur remonte au garde-fou de l'écran après un court délai
  (`LEAVING_GRACE_MS` — une page qui s'en va n'a pas à la montrer, ni à l'envoyer au suivi technique). Relevé dans
  la fenêtre de l'appli pour Mac, derrière un relais qui fait attendre le code du tableau de bord : une page
  demandée à ce moment coupe l'import, la page qui s'en va l'apprend (« Importing a module script failed. ») avant
  d'avoir reçu `beforeunload` ou `pagehide`, et son rechargement annulait la navigation — elle se rechargeait sur
  l'accueil. Un second `import()` du même morceau n'y redemande rien au serveur : il n'y a pas de second essai.
- **Ce que la page dit à la fenêtre sans geste de la personne ne part plus par une navigation.** Une navigation
  que la coque refuse (« pecule-action://… ») chasse celle que la fenêtre a en cours : la veille, c'était relevé
  dans la fenêtre de Windows ; c'est vrai aussi de celle du Mac. Relevé dans la vraie fenêtre : une demande à la
  coque partie dans les vingt millièmes de seconde qui suivent un `location.assign` le fait perdre — la page reste
  où elle est —, la même, par une demande de fenêtre (`window.open`), le laisse aboutir et arrive à la coque.
  `shellNote` (`src/client/desktop.ts`) dit ainsi les écrans retirés (`useShellScreens`) et le logo choisi ;
  `shellAction`, une navigation, reste pour le geste de la personne. La coque lit ces demandes de fenêtre et les
  refuse (`dit_sans_geste`, `nouvelle_fenetre`, `main.rs` : rien d'autre ne se demande ainsi) ; la relève des
  notifications revient de même sur tout système (`RENDRE`, `notifications.rs`).
- **`SHELL_MENU_SINCE` et `SHELL_NOTE_SINCE` valent « 1.106.1 »** : une fenêtre plus ancienne ne lit pas une
  demande de fenêtre — elle l'ouvrirait dans le navigateur. Elle garde la navigation pour son logo, et ne reçoit
  pas la liste des écrans.
- **Les essais** (`bureau/essais/fenetre.mjs`) : la coque note ce qui lui est dit par une demande de fenêtre
  (« dit ») ; pour les écrans du foyer, le logo et la relève, l'essai contrôle que c'est par là que c'est passé,
  et demande une page dans le même tour que ce qui est dit — elle doit s'ouvrir, et la coque avoir lu
  (`saidWhileLeaving`). L'essai de la sortie de la présentation lisait parfois la page qui s'en allait au lieu de
  celle qui arrivait : il attend la seconde.

## 1.106.0

Un achat par carte du jour se voit dans Pécule avant que la banque l'ait écrit : il attend dans un encart
« Autorisations en cours », à part des opérations. Une migration (une table de plus, `bank_holds`), appliquée seule
au démarrage ; aucun réglage nouveau.

- **Un encart « Autorisations en cours », en tête des opérations.** Quand tu paies par carte, ta banque autorise le
  paiement aussitôt et ne l'écrit sur ton compte qu'un à trois jours plus tard ; entre-temps son appli le montre
  comme une opération qui n'est « pas encore débitée ». Pécule ne gardait rien de ces paiements avant leur
  écriture. Il les montre maintenant sous « À venir », dans un encart en pointillé, au sablier : l'enseigne, le
  jour, le lieu quand la banque le donne, le compte ou la carte, et leur somme. Il faut une banque reliée par
  Enable Banking qui transmet ses autorisations ; elles apparaissent à la lecture suivante.
- **Ce ne sont pas encore des opérations**, et l'encart le dit : une autorisation n'a ni catégorie ni fiche, ne
  compte ni dans tes dépenses, ni dans l'Analyse, ni dans le Budget, et son montant peut encore changer. Le jour où
  la banque écrit l'achat, l'autorisation quitte l'encart et l'achat arrive dans la liste, classé comme les autres.
  Rien de ce que Pécule comptait ne change.
- **L'encours d'une carte à débit différé les comprend**, comme celui que montre ta banque : sur le tableau de
  bord, sur l'accueil, dans « À venir » (« dont 3 en cours d'autorisation ») et dans « Soldes à venir », où le
  relevé de la carte est attendu pour ce qu'il prélèvera vraiment. La fiche « Prochain relevé » montre les
  autorisations de la carte et dit ce qu'elles pèsent dans le relevé.
- **Sur un compte courant** — une carte à débit immédiat —, « Soldes à venir » compte les autorisations dès
  aujourd'hui, en une ligne : l'argent est déjà réservé, l'écriture suit. Un prélèvement habituel payé par carte
  et déjà autorisé n'est pas attendu une seconde fois.
- **L'assistant les connaît** (`get_pending_authorizations`, aussi par le serveur MCP) : « pourquoi je ne vois pas
  mon achat d'aujourd'hui ? », « combien sera prélevé sur ma carte ? ».
- Le manuel a son article, « Autorisations en cours », que l'encart ouvre par « En savoir plus » ; la démo en
  montre quatre.

Pour qui modifie le code :

- **Une autorisation en cours n'est pas une opération** : elle vit dans `bank_holds`, jamais dans `transactions`
  ni dans `tx_lines`. `ebHold` (`src/lib/enable-banking.ts`) reconnaît ce que la banque annonce sans date
  d'écriture ; la lecture refait la liste de chaque compte lu (`saveHolds`, `src/server/holds.ts`) et efface ce
  qui n'est plus annoncé. La banque recopie sur le compte courant l'annonce d'un achat fait avec une carte à débit
  différé : la copie n'est pas gardée (`ownHolds`, `src/lib/holds.ts`).
- Elles se lisent par les comptes du membre (`memberHolds`, `GET /holds`), tant qu'une lecture de moins de sept
  jours les annonce. `deferredCards` les ajoute à l'encours d'une carte et dit leur part (`held`) ; la prévision
  des soldes les compte pour un compte courant dont le solde gardé est un solde comptable (`counted`).
- À l'écran : `HoldsBox` (`src/client/components/Holds.tsx`). La règle est dans `CLAUDE.md`, le relevé de ce que
  la banque transmet dans `docs/connecteurs/enable-banking.md`.

## 1.105.0

L'appli pour Mac reçoit une vraie barre des menus : tout Pécule s'y atteint, rangé comme macOS range les menus
d'une appli. Dans un navigateur, sur un téléphone et dans l'appli pour Windows, rien ne change. Aucune migration,
aucun réglage nouveau.

- **Un menu « Aller »** ouvre chaque écran de Pécule, dans l'ordre et par familles du menu de l'appli, sans
  recharger la page. Les neuf plus courants ont un raccourci, de ⌘1 à ⌘9 — Tableau de bord, Opérations, Analyse,
  Budget, Soldes à venir, Factures, Patrimoine, Coffre, Échéancier. macOS écrit ces raccourcis pour ton clavier :
  sur un clavier français, ce sont les touches des chiffres sans Maj, et le menu affiche « ⌘& » pour la première.
  « Page précédente » et « Page suivante » y sont aussi, venues du menu Présentation.
- **« Réglages… » (⌘,)** est dans le menu Pécule, là où chaque appli du Mac met les siens.
- **Ce que l'écran sait faire est aussi dans les menus** : « Rechercher… » (⌘K) dans Édition ; « Assistant » (⌘J),
  « Assistant en plein écran » (⇧⌘J), « Replier le menu » et « Masquer ou afficher les montants » dans
  Présentation ; « Raccourcis clavier » dans Aide, à côté du manuel. Ce sont les mêmes gestes que les touches de
  l'appli, qui ne changent pas.
- **Les menus Fenêtre et Aide sont ceux que macOS attend** : il range dans le premier les fenêtres ouvertes, avec
  « Réduire/agrandir » et « Tout ramener au premier plan », et pose dans le second son champ de recherche, qui
  retrouve n'importe quel élément des menus. Le menu Pécule porte les services du Mac.
- **Rien n'est proposé qui ne mène nulle part** : sur l'écran de démarrage et sur celui où l'on choisit son Pécule,
  les écrans et les gestes de Pécule sont grisés ; un écran que ton foyer a retiré (« Écrans affichés ») l'est
  aussi, et revient dès qu'il est remis.
- **Ce que macOS ajoute de lui-même est en français** — ou dans ta langue, si Pécule la parle : « Tout fermer »,
  la recherche du menu Aide. L'appli ne déclarait pas ses langues, et macOS la tenait pour anglaise.

Pour qui modifie le code :

- **La page ne reçoit toujours aucune API** : pour un élément qui parle à l'écran, la coque fait jouer à la page
  un évènement (`pecule-menu`, annulable), qui ne porte qu'un nom de geste ou un chemin de Pécule
  (`shellMenuCommand`, `src/lib/desktop.ts` ; `bureau/src-tauri/src/menus.rs` : `demande`, `script`). Le composant
  qui sait faire le geste le retient (`useShellMenu`, `src/client/shellMenu.ts` : la coquille pour les écrans,
  l'assistant et le menu replié ; la palette pour la recherche ; `Shortcuts` pour l'aide et les montants).
  Personne ne l'a retenu — un Pécule en ligne d'avant ces menus, l'écran de connexion — : un écran s'ouvre par son
  adresse, un geste reste sans effet.
- **Les écrans du menu « Aller »** sont une liste, `SHELL_SCREENS` (`src/lib/desktop-texts.ts`), que
  `scripts/bureau-textes.ts` écrit pour la coque (`ecrans.json`). Un test la compare à `NAV` : mêmes écrans, même
  ordre, mêmes familles. Un écran facultatif n'y porte pas de raccourci.
- **Ce qui se grise** est une règle pure (`offert`, `menus.rs`), appliquée à chaque page chargée et à chaque
  serveur reconnu (`regler_le_menu`, `main.rs`). Les écrans que le foyer a retirés, c'est la page qui les dit
  (`shellAction("menu")`, `useShellScreens`) : la coque ne retient que ceux qu'elle connaît, et pour le Pécule
  ouvert seulement — une liste dite pour un autre Pécule ne vaut pas. Une fenêtre d'avant cette version ne reçoit
  pas la demande (`SHELL_MENU_SINCE`).
- **Un raccourci que la page écoute déjà n'est qu'annoncé** par le menu : la page reçoit la touche d'abord, comme
  avant. ⌘1 à ⌘9 et ⌘, sont au menu seul. « Replier le menu » n'y annonce pas le sien : macOS récrirait « ⌘\ »
  en « ⌘` » pour un clavier français — le raccourci par lequel il passe d'une fenêtre de l'appli à l'autre.
- **`Info.plist`** : `CFBundleDevelopmentRegion` passe à `fr`, `CFBundleLocalizations` porte les cinq langues de
  Pécule. Un test les compare à celles de l'appli, et la fabrication relit l'`Info.plist` de l'appli fabriquée.
- **La recette de la coque lit la barre des menus telle que macOS la tient** (`{ barre: true }`, `recette.rs` :
  titres, éléments grisés ou non, raccourcis, menus reconnus par le système) et frappe le raccourci d'un élément
  (`{ frappe: [menu, élément] }`) : une touche fabriquée — celle qui écrit ce signe sur le clavier de la machine —,
  remise à l'appli comme le système lui remet les siennes. Le scénario « menu » de `bureau/essais/fenetre.mjs` joue
  sur Mac chaque élément nouveau, puis ses raccourcis au clavier : celui que la page écoute déjà ne joue qu'une
  fois, et le journal de la coque dit que le menu ne l'a pas rejoué.
- **Sous Windows**, la barre de menus de la fenêtre garde ses trois menus ; « Manuel de Pécule » y ouvre
  désormais le manuel sans recharger la page, par le même chemin.

## 1.104.0

L'appli pour Mac garde aussi la place de sa fenêtre : elle se rouvre là où tu l'as laissée. Dans un navigateur et
sur un téléphone, rien ne change. Aucune migration, aucun réglage nouveau.

- **La fenêtre se rouvre là où tu l'as posée**, à la taille que tu lui as donnée (gardée depuis la 1.103.0) — sur le
  même écran, si tu en as plusieurs. Tant que tu ne l'as pas déplacée, rien ne change : c'est le Mac qui la pose,
  comme avant.
- **Si l'écran où elle était n'est plus branché**, elle s'ouvre sur celui que tu as, au lieu de rester hors de vue,
  et retrouve sa place quand l'écran revient — tant que tu ne l'as pas déplacée entre-temps.
- **Le plein écran n'est toujours pas retenu** : l'appli se rouvre en fenêtre, à la taille et à la place d'avant.

Pour qui modifie le code :

- **Une clé de plus dans `fenetre.json`** : `place`, le coin haut gauche de la fenêtre dans les unités du bureau du
  système — des points sur Mac, où tous les écrans partagent un même plan ; des pixels sous Windows, où chaque
  écran a son échelle (`coin_de`, `main.rs`). C'est ce que le système dit de la fenêtre et ce qu'on lui redonne tel
  quel (`poser_a`) ; une place ne se compare jamais à une taille, qui reste en points. Règles pures et leurs essais
  dans `bureau/src-tauri/src/apparence.rs` : `place_valable`, `place_gardee`, `garder_place`, `en_vue`.
- **Gardée par le chemin de la taille** : `WindowEvent::Moved` rejoint `Resized` dans le même fil d'attente
  (`fenetre_changee`, qui remplace `taille_changee`), et `garder_la_fenetre` écrit ce qui a changé, taille ou
  place, une fois la fenêtre immobile depuis 0,4 s — et au moment de quitter. Rien en plein écran, fenêtre réduite
  ou, sous Windows, agrandie.
- **Rendue seulement si elle se laisse reprendre** (`en_vue`) : un écran branché doit montrer la barre de titre de
  la fenêtre — sa hauteur, et 120 unités de sa largeur. Sinon — l'écran débranché, une place presque sortie de
  l'écran, des écrans qui dorment et que le système ne dit plus — la fenêtre s'ouvre où le système la pose, et la
  place gardée n'est pas récrite : elle attend son écran.
- **Sur Mac, la fenêtre naît à sa place** (`position` de son constructeur : sur le bon écran d'emblée, sans saut).
  Sous Windows, elle y est posée une fois créée, quand sa largeur se lit en pixels (`poser_a`).
- **Les essais** : le scénario « fermeture et retour » de `bureau/essais/fenetre.mjs` pose la fenêtre à une place,
  la retrouve à la réouverture et après un passage dans le Dock, en plein écran ou agrandie ; « changer et
  effacer » s'ouvre sur une place qu'aucun écran ne montre. La recette de la coque dit le coin de chaque fenêtre
  (`coin`) et les écrans branchés (`ecrans`), et reçoit la demande `place`.

## 1.103.0

L'appli pour Mac garde la taille de sa fenêtre : elle se rouvre comme tu l'as laissée. Dans un navigateur et sur un
téléphone, rien ne change. Aucune migration, aucun réglage nouveau.

- **La fenêtre garde la taille que tu lui donnes.** Jusqu'ici, l'appli s'ouvrait à chaque lancement à la même
  taille — la largeur que l'écran permet, 1 440 points au plus —, quelle que soit celle qu'on lui avait donnée la
  fois d'avant. Elle retient maintenant la taille choisie et s'y rouvre. Tant que tu n'as pas retaillé la fenêtre,
  rien ne change : elle s'ouvre comme avant.
- **Sur un écran plus petit**, la fenêtre prend la place qu'il a, sans oublier sa taille : un portable débranché de
  son grand écran, puis rebranché, retrouve la fenêtre telle qu'elle était sur le grand.
- **Le plein écran n'est pas retenu** : l'appli se rouvre en fenêtre, à la taille qu'elle avait avant. Sa place à
  l'écran n'est pas gardée non plus — c'est le Mac qui la pose.

Pour qui modifie le code :

- **Une clé de plus dans `fenetre.json`**, pas un fichier de plus : `taille`, largeur et hauteur en points — pas en
  pixels, la même fenêtre garde sa taille d'un écran à l'autre, quelle que soit leur échelle. Règles pures et leurs
  essais dans `bureau/src-tauri/src/apparence.rs` : `taille_valable` (lisible, pas plus petite que la fenêtre ne
  peut l'être), `taille_gardee`, `garder_taille`, et `ouverture(écran, taille gardée)`.
- **Écrite une fois le geste fini** (`taille_changee`, `garder_la_taille`, `main.rs`) : tirer sur le bord d'une
  fenêtre annonce des dizaines de tailles par seconde ; un seul fil attend que la taille ne bouge plus (0,4 s), et
  n'écrit que si elle n'est ni celle de l'ouverture ni la dernière gardée. Elle est écrite encore au moment de
  quitter, mais pas seulement là : une mise à jour ou un installateur ferment l'appli sans y passer.
- **Ce qui n'est pas un choix n'est pas retenu** : la taille d'un plein écran, d'une fenêtre réduite (zéro point
  sous Windows) ou, sous Windows, agrandie — celle d'avant reste. Sur Mac, une fenêtre agrandie par son bouton vert
  est une taille comme une autre.
- **Ramenée à l'écran à l'ouverture**, sans être récrite. Sous Windows, à l'écran principal, où la fenêtre s'ouvre.
  Sur Mac, la coque ne borne rien : la fenêtre s'ouvre sur l'écran où l'on travaille, qui n'est pas toujours le
  principal, et macOS ramène de lui-même à cet écran une fenêtre qui n'y tient pas — la borner à l'écran principal
  rendait rétrécie, sur un grand écran, la fenêtre qu'on y avait agrandie (relevé en l'essayant, un portable branché
  à son écran de bureau).
- **Sous Windows, la barre de menus se pose une fois la fenêtre créée** et prend sa hauteur dans celle qu'on vient
  de demander : rouverte à la taille gardée, la fenêtre avait vingt points de moins (relevé par les essais sur la
  machine de GitHub). La taille gardée lui est redonnée, menus posés.
- **Une écriture à la fois** dans `fenetre.json` (`lieu::ECRITURE`) : qui le complète le relit d'abord, et deux fils
  — le choix du lieu, la taille de la fenêtre, la dernière notification relevée — s'y seraient fait perdre leur
  réglage.
- **Les essais** de la vraie fenêtre (`bureau/essais/fenetre.mjs`, « fermeture et retour ») : rien n'est retenu
  tant qu'on ne touche pas à la fenêtre ; une rafale de tailles n'écrit que la dernière, une fois, à côté de ce que
  le fichier portait ; à la réouverture, la fenêtre a cette taille ; réduite, en plein écran ou agrandie sous
  Windows, elle ne change rien à la taille gardée. La recette de la coque reçoit trois demandes (`taille`,
  `agrandir`, `reduire`) et dit la taille de chaque fenêtre dans son état.

## 1.102.5

Dans l'Analyse, les catégories d'un poste déplié montrent qu'elles se cliquent. Aucune migration, aucun réglage
nouveau.

- **Analyse → Vue d'ensemble.** Sous un poste déplié, une catégorie ouvrait déjà ses opérations d'un clic, mais rien
  ne le disait : un nom et un montant, sans effet sous la souris. Chaque catégorie porte maintenant un chevron au
  bout de sa ligne, rangé sous celui du poste, et son montant sous celui du poste ; sous la souris, la ligne
  s'éclaire, son chevron prend la couleur de l'appli et avance d'un pas — au clavier aussi. « Toutes les opérations
  du poste », sous les catégories, ouvre celles du poste entier, comme dans « Répartition ».
- **Sur téléphone**, dans la liste sous l'anneau, chaque catégorie d'un poste déplié porte le même chevron ; menée à
  la souris dans une fenêtre étroite, sa ligne s'éclaire de même.
- **Analyse → Répartition** : le chevron de ses lignes est le même — plus lisible qu'avant, et il s'anime de même.
- Le manuel (« Analyser un mois ou une année ») dit le geste.

Pour qui modifie le code : une ligne qui ouvre ses opérations, une fiche ou un écran porte `group` et finit par
`RowChevron` (`components/ui.tsx`) ; un essai garde les catégories des trois listes de la répartition.

## 1.102.4

Rien ne change pour le foyer : l'appli de bureau pour Windows reçoit son installateur, sa mise à jour et ses
notifications, après son socle (1.102.1) et sa fenêtre (1.102.2). Elle n'est pas encore publiée. Aucune migration,
aucun réglage nouveau.

- **Appli pour Mac : rien ne change.** Dans la fenêtre d'une appli pour Windows, le réglage des notifications dit ce
  qui vaut pour Windows — elles n'arrivent que fenêtre ouverte, et se rétablissent dans les paramètres de Windows.

Pour qui modifie le code — l'installateur, la mise à jour et les notifications de l'appli pour Windows :

- **L'installateur** (`Pecule-windows-setup.exe`, fabriqué par Tauri sur son modèle NSIS ; réglages dans
  `bureau/src-tauri/tauri.windows.conf.json`) pose l'appli dans le compte de la personne, sans droits
  d'administrateur, dans `%LOCALAPPDATA%\Pecule` — sans accent, comme le dossier des données : MySQL ne lit un chemin
  que dans les lettres que connaît le système. Il l'inscrit auprès de Windows (ses applications, l'adresse
  « pecule:// », un raccourci dans le menu Démarrer et sur le bureau). Ce que le modèle ne fait pas vit dans les
  accroches de Pécule (`bureau/src-tauri/windows/accroches.nsh`) : avant de toucher à un fichier, l'installateur
  demande à l'appli ouverte de se fermer (`pecule.exe --quitter`, par le chemin de l'instance unique : l'appli arrête
  son serveur et sa base comme par son menu), et la version en place est retirée par son propre désinstallateur
  avant que la nouvelle soit posée. Rien, dans l'installateur ni dans le désinstallateur, ne touche aux données du
  foyer (`%APPDATA%\Pecule`).
- **La mise à jour** est l'installateur de la nouvelle version : l'appli le télécharge, vérifie sa signature, le
  lance et s'en va — c'est lui qui la rouvre. `bureau/fabriquer.mjs --signer` signe ce que le dossier réunit,
  l'archive du Mac, l'installateur de Windows, ou les deux.
- **La fenêtre remet à ses pièces leur chemin courant** : sous Windows, Tauri rend le dossier de ses ressources sous
  sa forme longue (« `\\?\C:\…` »), que le superviseur puis MySQL recevaient telle quelle — relevé sur l'appli
  installée, où Windows désignait le programme de la base par ce chemin.
- **Les notifications** passent par le centre de notifications de Windows, sous l'identifiant de l'appli — celui que
  l'installateur donne à son raccourci : une appli qui n'a pas été installée n'en affiche pas. Elle se sait installée
  parce que Windows la range parmi les applis de l'ordinateur, pas d'après le réglage de ses notifications — Windows
  Server n'en tient pour aucune appli : un réglage absent ne coupe rien. Windows ne pose pas de question. Le clic
  revient par une adresse « pecule://ouvrir?… », que Windows ouvre en lançant un second programme ; elle porte un mot
  tiré à chaque lancement, sans lequel la fenêtre revient seulement devant — n'importe quel site peut écrire une telle
  adresse. Fermer la fenêtre quittant l'appli, elles n'arrivent que fenêtre ouverte.
- **Les essais** : `bureau/essais/installateur.mjs` (installer sans fenêtre, ouvrir, de vraies notifications,
  réinstaller par-dessus l'appli ouverte, désinstaller, données gardées, rien laissé) et `maj.mjs` (une ancienne
  version installée passe à la nouvelle, signée par une clé tirée pour l'essai) installent pour de vrai : ils ne se
  jouent que sur une machine jetable (`--machine-jetable`) et refusent là où un Pécule est installé. Le flux « Appli
  de bureau (Windows) » les joue sur la coque et l'installateur tels qu'ils seraient livrés.

## 1.102.3

Les raccourcis du clavier sont dits pour le clavier de la personne. Aucune migration, aucun réglage nouveau.

- **Sous Windows et Linux, Pécule écrit « Ctrl+K », plus « ⌘K ».** Le champ de recherche de la barre du haut, les
  bulles des boutons (« Assistant », « Replier le menu », « Plein écran », « Fermer », les flèches de la période),
  l'aide des raccourcis (« ? »), la visite guidée et la présentation de bienvenue écrivaient les signes du Mac sur
  tous les ordinateurs — des touches qu'un clavier de PC ne porte pas. Elles disent maintenant le nom des touches de
  ce clavier, dans la langue du membre : « Ctrl+K », « Ctrl+Maj+J », « Alt+← » (« Strg », « Umschalt » en allemand,
  « Shift » en anglais, « Maiusc » en italien, « Mayús » en espagnol). Les raccourcis eux-mêmes ne changent pas :
  l'appli écoutait déjà « Ctrl » comme « ⌘ ».
- **Sur un Mac, un iPhone ou un iPad, rien ne change** : « ⌘K », « ⌘J », « ⌥← ».
- Le manuel (« Raccourcis clavier ») dit la correspondance : il écrit les signes du Mac, Ctrl remplace ⌘, Alt
  remplace ⌥, ⇧ est la touche Maj.
- Dans la présentation de bienvenue, la maquette de l'écran d'ordinateur ne fait plus passer son fil d'Ariane sur
  son champ de recherche quand la place manque.

Pour qui modifie le code : un raccourci affiché s'écrit dans les signes du Mac et passe par `keys()`
(`src/client/keys.ts` ; règles pures `keysFor` et `splitShortcut`, `src/lib/shortcut.ts`, avec leurs essais) ; un
essai refuse un signe du Mac écrit dans un texte passé à `t()`. L'infobulle reconnaît un raccourci dit des deux
façons.

## 1.102.2

Rien ne change pour le foyer : la fenêtre de l'appli de bureau est portée sous Windows, après son socle (1.102.1).
L'appli pour Windows n'est pas encore publiée — il lui manque son installateur. Aucune migration, aucun réglage
nouveau.

- **Appli pour Mac : rien ne change**, à un texte près : dans la fenêtre d'une appli pour Windows, le réglage du logo
  parle de la barre des tâches et celui de la taille de l'affichage du menu « Affichage » et de « Ctrl » ; sur Mac,
  ils disent toujours le Dock, le menu « Présentation » et « ⌘ ».

Pour qui modifie le code — la fenêtre de l'appli de bureau sous Windows :

- **Les questions et les gestes de la fenêtre** : une question de la coque est une boîte de Windows (`TaskDialog`),
  `confirm` et `alert` d'une page passent par la coque comme sur Mac, un lien extérieur part dans le navigateur, un
  téléchargement va dans le dossier « Téléchargements », le menu porte les mêmes gestes (« Affichage » pour la taille
  de l'affichage), et « Effacer ce Pécule… » l'envoie à la corbeille de Windows — là où un dossier ne pourrait
  qu'être détruit (un disque du réseau), rien ne part et l'écran le dit.
- **L'icône de la barre des tâches suit le logo choisi** tant que Pécule est ouvert, comme celle du Dock : la coque
  fabrique les deux icônes de la fenêtre d'après le logo de l'écran et rend celles d'origine au logo de départ. Les
  icônes de l'appli pour Windows vont bord à bord, coins arrondis, sans la marge que demande le Dock.
- **Une seule appli par dossier de données** (`bureau/src-tauri/src/instance.rs`). Windows rend la main à l'appli,
  après une connexion dans le navigateur, en la lançant une seconde fois avec l'adresse « pecule://… » : ce second
  programme la remet à la fenêtre déjà ouverte, qui garde la demande, et s'arrête ; rouvrir l'appli ramène de même
  sa fenêtre devant. Le premier se reconnaît à un verrou du dossier des données et se joint sur la machine seule,
  par deux mots tirés au sort que seul ce dossier connaît ; l'adresse, qui porte un code, ne part qu'une fois le
  second mot rendu. Deux fichiers de plus dans le dossier des données (`instance.json`, `instance.verrou`), que le
  superviseur admet et qu'un effacement laisse à la fenêtre.
- **Ce que le moteur de Windows fait autrement** est pris en compte : l'adresse d'une fenêtre tout juste créée est
  une page vide (l'écran de démarrage se retient à son premier chargement), une adresse injoignable remplace la page
  par une page d'erreur (la fenêtre de la banque refuse d'elle-même un retour sans suite vers Pécule), et les
  données des pages vivent dans le dossier de l'appli, à part pour la banque. Une navigation refusée y est tout de
  même dite « finie » : seule une page qui a commencé à s'afficher compte pour chargée — sans quoi la relève des
  notifications se redemandait sans fin. Et une navigation refusée n'empêche pas sa demande de partir : ce que la
  règle d'une fenêtre refuse est refusé aussi à ses demandes de page, auxquelles la coque répond elle-même — un
  lien extérieur suivi dans la fenêtre de Pécule n'est demandé que par le navigateur, jamais par la fenêtre avec ce
  qu'elle garde, et le retour d'une banque n'est demandé qu'une fois.
- **Fermer la fenêtre quitte l'appli** sous Windows : il n'y a pas de Dock pour la rappeler, et le serveur comme la
  base s'arrêtent avec elle.
- **Les essais de la fenêtre** (`bureau/essais/fenetre.mjs`, `enligne.mjs`) sont joués en entier sur la machine
  Windows de GitHub, à côté de ceux du Mac, par toute branche `bureau/…`.

## 1.102.1

Rien ne change pour le foyer : l'appli de bureau se prépare à tourner aussi sous Windows, et c'est son socle — ce qui
lance et arrête Pécule sur l'ordinateur — qui est porté. L'appli pour Windows n'est pas encore publiée. Aucune
migration, aucun réglage nouveau.

- **Installer ou mettre à jour depuis un terminal Git Bash, sous Windows.** `npm create pecule` et
  `node scripts/maj.mjs` y répondaient « L'archive n'a pas pu être dépliée » : ce terminal met en tête du chemin un
  `tar` qui prend « C: » pour le nom d'une machine. Les scripts prennent maintenant le `tar` de Windows, livré avec
  le système. Le paquet npm « create-pecule » portera ce correctif à sa prochaine publication ; d'ici là, lancer la
  commande depuis PowerShell ou l'invite de commandes suffit.
- **Appli pour Mac : rien ne change.** Le superviseur est le même fichier pour les deux systèmes ; ce qui est propre à
  Windows y est gardé à part, et les essais de l'appli pour Mac sont rejoués à chaque passage.

Pour qui modifie le code — le socle de l'appli de bureau pour Windows :

- **Le superviseur** (`scripts/bureau.mjs`, règles pures dans `src/lib/desktop.ts`) tourne sous Windows. La base n'a
  toujours aucun port : MySQL écoute sur un canal nommé, au nom tiré à chaque lancement, que le serveur joint par un
  flux (`pipeTarget`, `src/lib/db-connection.ts`) — par `socketPath`, le pilote y enverrait le mot de passe en clair
  là où MySQL l'attend chiffré, et la connexion est refusée. Rien ne s'arrête par un signal : la base par une
  requête, le serveur par son canal rompu, un superviseur resté par un fichier de demande. Le dossier des données
  est fermé aux autres comptes par ses droits (`icacls`), les processus sont reconnus par ce que Windows en dit, et
  un dossier dont le nom sort de la page de codes du système est refusé avant de lancer MySQL, qui s'y arrêterait
  sans un mot.
- **Les pièces** (`bureau/pieces.json`) sont rangées par système, à la même version sur tous : Node 24.22.3 et
  MySQL 8.4.13 pour Windows, épinglés par leur empreinte, MySQL réduit à ce que Pécule en lance (65 Mo).
  `node bureau/fabriquer.mjs --preparer` les prépare aussi sous Windows ; `scripts/paquet.mjs --dossier` assemble
  Pécule sans `tar` ni `zip`.
- **Les bibliothèques C++ de Microsoft ne sont pas embarquées.** MySQL en attend trois (`VC_RUNTIME`), et sa licence
  ne permet de s'appuyer sur elles que si elles n'accompagnent pas le programme. Le superviseur contrôle leur
  présence avant de lancer la base et dit, sinon, quoi installer et où Microsoft le donne ; la fabrication lit dans
  les fichiers de MySQL qu'il n'attend rien d'autre (`peImports`, `src/lib/pe-file.ts`, avec ses essais).
- **La coque** compile sous Windows et y ouvre sa fenêtre : dossier des données du compte, annonce de la fenêtre
  (celle d'Edge, suivie de « PeculeBureau » — celle du Mac ne change pas d'un octet), programmes lancés sans console.
  En recette, elle écoute sur un port de la machine et demande un jeton, là où le Mac a un socket de fichier.
- **Les essais** ne supposent plus le Mac (`bureau/essais/lib/systeme.mjs`, `reach` dans `lib/coque.mjs`), et un
  flux « Appli de bureau (Windows) » les joue sur une machine Windows de GitHub, à côté de celui du Mac, pour toute
  branche `bureau/…` : les essais de Pécule, la préparation des pièces, le superviseur, le premier usage et le
  serveur MCP dans Edge, la compilation de la coque, ses règles, puis la fenêtre ouverte en recette jusqu'à Pécule
  et l'arrêt de tout quand on quitte. Il ne publie rien.
- `.gitattributes` : fins de ligne d'Unix dans un dépôt cloné sous Windows (des essais comparent des fichiers à
  l'octet près).

Restent à faire avant une appli pour Windows : sa fenêtre (questions, menu, corbeille, retour du navigateur), son
installateur et sa mise à jour, ses notifications, sa publication.

## 1.102.0

Un tableau passé en fiches se trie, les onglets d'un écran restent tous en vue sur ordinateur, et l'appli pour Mac
s'ouvre plus large. Aucune migration, aucun réglage nouveau.

- **Trier un tableau passé en fiches.** Quand un tableau n'a pas la place de ses colonnes, chaque ligne devient une
  fiche — et il n'y avait plus d'en-tête à cliquer pour le trier. Une liste « Trier par » est posée au-dessus des
  fiches : elle propose les colonnes qui se trient, « Sans tri » rend l'ordre que l'écran donne à ses lignes, et le
  bouton à sa droite inverse le sens. C'est le même tri : un tableau qui s'ouvre trié le dit dans la liste, et le
  tri choisi est gardé quand le tableau reprend ses colonnes. Partout où un tableau d'ordinateur se trie :
  « Patrimoine », « Impôts », « Retraite », « Revenus », « Projections », un crédit, « Crypto »…
- **Des onglets sur deux lignes plutôt qu'une rangée qui défile.** Sur ordinateur, quand la page n'a pas la largeur
  de ses onglets — « Analyse » dans une fenêtre étroite, ou panneau de l'assistant ouvert —, ils passent à la ligne
  et restent tous en vue, au lieu de défiler de côté comme sur téléphone. Sur téléphone, rien ne change.
- **Appli pour Mac : une fenêtre plus large à l'ouverture.** Elle s'ouvrait à 1 280 points, juste assez pour proposer
  le panneau de l'assistant — qui, ouvert, ne laissait à la page que la mise en page d'une fenêtre étroite. Elle
  s'ouvre maintenant à 1 440 points quand l'écran les a, à toute sa largeur s'il est plus étroit, et comme avant sur
  un écran de 1 280 points ou moins.
- Le manuel (« Se repérer sur ordinateur ») dit le tri en fiches et les onglets.

Pour qui modifie le code : `cycleSort`, `pickSort` et `flipSort` (`src/lib/table-fit.ts`) portent le tri d'un
`DataTable` ; un en-tête de colonne est un texte (un essai le vérifie), puisque la liste le reprend. `Tabs`
(`components/ui.tsx`) défile au tactile et passe à la ligne sur ordinateur. La taille d'ouverture de la fenêtre est
une règle pure de la coque (`apparence::ouverture`, `bureau/src-tauri/src/apparence.rs`), avec son essai.

## 1.101.1

Les écrans se rangent d'après la place qu'ils ont vraiment, quel que soit le zoom du navigateur ; une fenêtre
d'ordinateur étroite a des barres de défilement fines. Aucune migration, aucun réglage nouveau.

- **La même mise en page à tout zoom.** Dans Safari, une page zoomée déplaçait la largeur à laquelle certains écrans
  changent de rangée. À 75 %, dans une fenêtre de 1 317 points, la vue du mois restait sur une colonne et les cinq
  chiffres clés d'un bien se rangeaient par trois au lieu de tenir de front ; dans une fenêtre un peu moins large, les
  chiffres clés du tableau de bord et de « Patrimoine » restaient par deux là où quatre tiennent, et les cartes du
  tableau de bord s'empilaient ; panneau de l'assistant ouvert, le manuel et « Immobilier » restaient sur une colonne.
  Zoom avant, ces mêmes écrans changeaient plus tôt, au risque de se serrer. Les rangées de chiffres clés, celle du
  tableau de bord, les cartes de « Immobilier », les thèmes du manuel et les noms du dock (style « Néon ») mesurent
  maintenant la place qu'ils ont ; la vue du mois et les listes d'« Analyse » suivent la largeur de la page, déjà
  mesurée. Sans zoom, rien ne change, dans la densité aérée comme dans la compacte.
- **Fenêtre d'ordinateur étroite : des barres fines.** Sous 768 points de large, l'écran prend la forme de celui du
  téléphone, et ce qui y défile de côté — les raccourcis de « Patrimoine », une rangée de filtres — montrait la
  barre épaisse du système quand le Mac garde ses barres visibles. Elle prend l'épaisseur et la teinte des barres de
  l'appli. Chez qui les barres s'effacent d'elles-mêmes, rien n'est posé ; sur un téléphone, rien ne change.
- **Présentation de bienvenue.** Dans une fenêtre d'ordinateur, poser une question à l'assistant ne retire plus la
  barre de défilement de la page : l'écran ne se décale plus de dix points, et dans Safari, entre 768 et 777 points de
  large, il ne passe plus à sa mise en page d'ordinateur le temps de la question.
- **Vue du mois sur un petit téléphone.** Sur un écran de 320 points de large, un solde négatif à quatre chiffres
  sortait de sa tuile (« −1 141 € », de huit points) : le chiffre réduit maintenant son corps pour y tenir, comme
  ceux des autres tuiles. Sur un téléphone plus large, rien ne change.

Pour qui modifie le code : ce dont le plancher est un texte se mesure — `WidthRule` et `FitGrid`
(`components/WidthRule.tsx`), `usePageFit` (`src/client/shell.ts`), règles pures `statCols`, `tileRoom`
(`src/lib/page-room.ts`), `kpiAcross` et `kpiCols` (`src/lib/dashboard.ts`) ; `useFit` rend aussi la place de la
tuile. Plus aucune requête de conteneur n'écrit son seuil en points (un essai le refuse), et celles qui restent sont
en rem : dans Safari, une page zoomée déplace un seuil en points, et un seuil en rem joue 12,5 % plus tôt en densité
compacte — aucune unité ne fait les deux. Sous 768 points, la barre de ce qui défile dans l'écran se règle par
`scrollbar-width` et `scrollbar-color`, jamais par `::-webkit-scrollbar`, qui la poserait chez qui les efface.

## 1.101.0

Les tâches sans date de l'Échéancier s'outillent : elles se notent d'un champ, se rangent par domaine dans l'ordre
que tu leur donnes, et chaque ligne se date, se modifie ou se supprime d'un geste. Aucune migration, aucun réglage
nouveau.

- **« Sans date » a sa section**, dans la liste comme à côté du calendrier — elle s'appelait « À faire, sans date ».
  Son champ « Ajouter une tâche… » note une tâche sans quitter l'écran : tu écris, tu valides, tu écris la suivante.
  Dans la liste, la section est toujours là, même vide.
- **Rangées par domaine.** Banque, Immobilier, Impôts… : chaque domaine a son groupe, qui compte ses tâches et se
  replie d'un toucher sur son titre — l'appareil s'en souvient. Celles qui n'ont pas de domaine viennent en tête,
  sous le champ. À côté du calendrier, la colonne ne défile plus dans sa carte : elle se replie.
- **Dans l'ordre que tu choisis.** Dans la vue « Liste », la poignée à gauche d'une tâche la déplace dans son
  groupe : à la souris, au doigt, ou aux flèches du clavier. Cet ordre remplace l'ordre alphabétique ; c'est celui
  du foyer — tout le monde voit le même —, et une tâche ajoutée arrive en tête.
- **Chaque ligne que tu as saisie a son bouton « … »**, le geste de « À traiter » : la cocher, lui donner une date —
  demain, dans une semaine, dans un mois, un autre jour —, changer ou retirer sa date, la modifier, la supprimer. Un
  message confirme la date donnée et permet de l'annuler. Il vaut pour les tâches datées et les dates à retenir
  comme pour les tâches sans date, dans la liste et dans le calendrier, et remplace la corbeille au bout des lignes.
- **« Sélectionner » en traite plusieurs d'un geste** : les cocher, leur donner une date ou les supprimer, avec
  « Toutes » pour un groupe et « Tout sélectionner » pour la section. Cocher et dater s'annulent depuis le message
  qui les confirme ; supprimer demande d'abord confirmation.
- **Une date à retenir a besoin de sa date.** Enregistrée sans date, elle ne se voyait nulle part : le formulaire
  et l'assistant le disent maintenant, au lieu de l'accepter.
- **L'assistant corrige et retire une ligne** : « repousse la relance du syndic au 15 », « passe cette tâche dans
  Immobilier », « supprime ces trois tâches » — après « Confirmer », comme toute action. Le serveur MCP y gagne
  `update_task` et `delete_task`.
- Le manuel suit : l'article « L'échéancier » décrit la section, son champ, ses groupes, l'ordre et la sélection.

Pour qui modifie le code : l'ordre choisi à la main est une liste d'identifiants gardée d'une pièce dans `app_kv`
(« agenda:ordre »), où chaque membre ne déplace que ce qu'il voit — la tâche privée d'un autre garde sa place
(règles pures : `src/lib/task-order.ts`) ; `GET /api/agenda` rend les tâches sans date à la fin, dans cet ordre.
`PUT /api/agenda/order` range un groupe ou toute la liste, `POST /api/agenda/bulk` coche, date ou supprime plusieurs
lignes, tout ou rien. Les lignes, le menu « … », le formulaire et la section vivent dans
`components/AgendaTasks.tsx`, que la liste et le calendrier partagent.

## 1.100.0

« À traiter » se règle : chaque ligne se remet à plus tard ou cesse d'être signalée, et chaque membre choisit ce que
Pécule lui signale. Aucune migration, aucun réglage nouveau.

- **Chaque ligne a son menu.** Le bouton « … » au bout d'une ligne propose « Ouvrir », « Me le redire » — demain,
  dans une semaine, dans un mois : la ligne s'efface et revient ce jour-là, si elle a toujours lieu d'être — et « Ne
  plus signaler ». Un message confirme le geste et permet de l'annuler ; sous la liste, Pécule rappelle combien de
  lignes tu as remises à plus tard.
- **« Ne plus signaler » porte sur ce que la ligne nomme.** Pour un compte au solde bas ou une valeur qui date : ce
  compte, ce placement, ce bien seulement — une maison dont la valeur ne bouge pas ne revient plus tous les trois
  mois. Pour les autres lignes : tout le genre.
- **Réglages → Notifications → À traiter.** Un interrupteur par genre de ligne — solde bas, tâches en retard, alertes
  techniques (pour l'administrateur), synchronisation crypto, opérations à classer, factures sans paiement, valeurs à
  mettre à jour —, l'âge à partir duquel une valeur saisie à la main date (un mois, trois mois comme jusqu'ici, six
  mois ou un an) et la liste des lignes mises de côté, chacune avec « Signaler de nouveau ». Ces réglages sont ceux
  du membre : ils le suivent sur tous ses appareils et ne changent rien pour les autres.
- **Les pastilles du menu suivent.** Ce que tu coupes ou remets à plus tard ne s'affiche plus en pastille dans le
  menu. Les écrans, eux, ne changent pas : couper « Opérations à classer » ne retire ni l'écran « À classer », ni son
  bouton « Classer ».
- **La même liste sur téléphone.** L'accueil du téléphone gagne le bloc « À traiter » : la liste de l'ordinateur,
  avec les mêmes gestes, qui ne se montre que s'il y a quelque chose à signaler. Il prend la place d'« Opérations à
  classer » dans les modèles « Essentiel » (l'accueil de départ), « Quotidien » et « Budget ». Un téléphone dont
  l'accueil a déjà été personnalisé garde ses blocs : « À traiter » l'attend dans « Ajouter ».
- **Ce qui presse vient en tête**, et un genre qui a trois lignes ou plus — trois valeurs à mettre à jour — tient en
  une seule, qui les compte et se déplie.
- **L'assistant lit et règle la même liste** : « qu'est-ce que j'ai à traiter ? », « ne me signale plus les factures
  sans paiement », « redis-moi la valeur du livret dans un mois » — après « Confirmer », comme toute action. Le
  serveur MCP y gagne `get_attention` et `set_attention`.
- **En anglais, allemand, italien et espagnol, « À traiter » a son propre nom** (« Needs attention »,
  « Handlungsbedarf », « Da sistemare », « Requiere atención ») : il portait celui d'« À faire », la liste de
  l'Échéancier.
- Le manuel a son article, « À traiter : ce que Pécule te signale », et la recherche (⌘K) mène à ces réglages.

Pour qui modifie le code : la liste se calcule à chaque affichage (`GET /api/attention`, `src/server/attention.ts` ;
règles pures et textes dans `src/lib/attention.ts`), les réglages du membre vivent dans `app_kv`
(`attention:<membre>`) et se changent par `PUT /api/attention/prefs`, `POST /api/attention/hidden` et
`DELETE /api/attention/hidden/:key`. `GET /api/nav-counts` rend en plus `signals` — ce que le membre veut voir
signalé, que lisent les pastilles du menu — à côté des compteurs, inchangés. `GET /api/dashboard` ne rend plus que
`upcoming` : ce que lisait l'ancienne carte vient de `/api/attention`. Ajouter un genre de ligne : `CLAUDE.md`,
« Étendre Pécule ».

## 1.99.0

Une version plus récente s'annonce sur l'accueil, avec son bouton : « Mettre à jour » dans l'appli pour Mac, le
chemin vers la commande sur un serveur. Aucune migration, aucun réglage nouveau.

- **Une annonce sur l'accueil et le tableau de bord.** Quand une version plus récente est publiée, une carte le dit :
  « Pécule x.y.z est disponible », la version que tu utilises, et « Voir ce qu'elle apporte », qui déplie ses notes
  sur place. Jusqu'ici, seul un point sur « Réglages » le signalait, et une notification pour qui les avait
  activées.
- **Le geste est sur la carte.** Dans l'appli pour Mac, « Mettre à jour » : l'appli télécharge la version, vérifie sa
  signature et se rouvre. Pour un Pécule installé sur un serveur, « Voir comment l'installer » mène à la commande à
  lancer — rien ne s'installe depuis l'appli, cela ne change pas.
- **« Plus tard »** retire l'annonce de cet appareil jusqu'à la version suivante, et dit où la retrouver.
- **Sur un autre écran**, un message bref l'annonce une fois, avec le même bouton — pas sur l'écran des mises à
  jour, qui montre déjà la version.
- **L'appli pour Mac reliée à un Pécule en ligne est prévenue elle aussi.** Rien ne lui disait qu'une version plus
  récente de l'appli était publiée, sinon son menu « Rechercher une mise à jour… » : le serveur, lui, était à jour.
  Elle l'apprend maintenant du serveur, qui compare la version que la fenêtre annonce à la dernière publiée — une
  appli déjà installée en profite sans rien faire. Chaque membre qui s'en sert est prévenu, pas seulement
  l'administrateur : c'est son ordinateur. « Mettre à jour » ne touche qu'à l'appli, après ton accord ; le serveur
  se met à jour de son côté.
- Un membre qui n'est pas administrateur n'apprend toujours rien de la version du serveur, et rien n'est annoncé en
  mode démo. Un serveur qui ne demande pas les versions publiées (`UPDATE_CHECK=0`) n'annonce rien.

Pour qui modifie le code : `GET /api/updates/notice` (tout membre, fermé en démo) et ses règles pures
(`src/lib/update-notice.ts`) ; la carte et le message (`src/client/components/UpdateNotice.tsx`).

## 1.98.4

« À traiter » et l'Échéancier : huit corrections, avant de les rendre réglables. Aucune migration, aucun réglage
nouveau.

- **À traiter : une valeur à mettre à jour ouvre sa fiche.** La ligne « valeur saisie il y a … » menait à l'écran
  Patrimoine en général ; elle ouvre maintenant la fiche du placement ou du bien qu'elle nomme.
- **À traiter : « tâches en retard » mène à la liste.** La ligne ouvre l'Échéancier déroulé jusqu'à ce qui est en
  retard, comme la pastille du menu — elle ouvrait le calendrier du mois.
- **À traiter : la ligne « Crypto » ne parle plus de CoinStats**, et ne se montre qu'au membre qui a des portefeuilles
  relus par Pécule. Elle restait affichée pour de bon chez un foyer qui avait retiré son dernier portefeuille (plus
  aucune synchronisation ne tourne : la dernière vieillissait sans fin), et se montrait à tous les membres, même sans
  crypto. Une synchronisation en cours ne compte plus pour un retard.
- **Alertes techniques : pour l'administrateur seulement.** Leur nombre s'affichait chez tous les membres — dans
  « À traiter », dans le menu et dans Réglages —, alors que seul l'administrateur peut les lire : les autres
  arrivaient sur une liste vide.
- **Échéancier : une tâche récurrente sans date revient.** Une tâche « chaque mois » saisie sans date se cochait
  sans que la suivante soit créée. Elle revient maintenant à compter du jour où elle est cochée (cochée le 3, elle
  revient le 3 du mois suivant), et la feuille de saisie le dit ; la remettre à faire retire la suivante, comme pour
  une tâche datée.
- **Échéancier : plus de carte vide.** Dans le calendrier, la carte « À faire, sans date (0) » s'affichait sans
  aucune tâche ; la colonne de droite n'existe plus que si elle a quelque chose à montrer, et le calendrier prend
  sinon toute la page.
- **Échéancier : l'écran vide dit à quoi il sert.** Quand il n'y a encore rien, ni saisi ni calculé, l'écran dit ce
  qu'il montrera et propose « Ajouter une tâche » — et, si le foyer a une IA, de déposer un document.
- **Les mêmes mots.** « Jalons » devient « Dates à retenir » dans la légende du calendrier et dans le sous-titre de
  l'écran, comme dans la feuille de saisie.
- **Ni vert ni rouge hors de l'argent.** Une tâche en retard, sa date et les pastilles du menu qui signalent ce qui
  presse prennent le ton de l'alerte (celui du solde bas dans le calendrier du mois) au lieu du rouge ; une tâche
  cochée prend la couleur de l'appli au lieu du vert. Le vert et le rouge restent à ce qui entre et à ce qui sort.

## 1.98.3

Projections : un scénario ne se compare plus à un patrimoine de départ négatif. Aucune migration, aucun réglage
nouveau.

- **Projections, sur ordinateur.** Sous chaque scénario, « ×2,4 par rapport à aujourd'hui » devenait « ×-23,2 » quand
  le patrimoine de départ était négatif — plus de dettes que d'actifs, hors résidence principale — : un multiple ne
  veut rien dire sur un départ nul ou négatif. Le chiffre clé dit alors l'année visée (« en 2031 »), comme lorsque le
  patrimoine du jour n'est pas connu. Quand le départ est positif, rien ne change.

## 1.98.2

Les écrans à plusieurs colonnes se rangent d'après la place de la page, pas d'après la taille de la fenêtre ; et dans
Safari, l'écran se pose dans une fenêtre de 768 à 777 points de large. Aucune migration, aucun réglage nouveau.

- **Safari, fenêtre de 768 à 777 points de large : l'écran s'y pose.** Dans cette bande de dix points, l'écran
  passait sans fin de la mise en page du téléphone à celle de l'ordinateur ; depuis la 1.98.0, il se figeait entre
  les deux — le menu et la barre de l'ordinateur autour de l'écran du téléphone. La barre de défilement de l'appli
  n'était dessinée qu'à partir de 768 points, et Safari la retire de la largeur qui en décide : elle ôtait à la
  fenêtre les dix points qui la faisaient poser. Sur un ordinateur, la barre de la page est maintenant réservée
  quelle que soit la largeur de la fenêtre ; dans Safari et dans l'appli pour Mac, la mise en page de l'ordinateur
  commence à 778 points. Sur un téléphone, rien ne change.
- Dans une fenêtre d'ordinateur étroite, la page garde donc sa barre de défilement, et elle reste défilable derrière
  une fiche ouverte, comme derrière un tiroir.
- **Panneau de l'assistant ouvert.** « Patrimoine », « Crypto », la fiche d'un crédit, « Impôts », « Retraite » et
  « Projections » posaient encore leurs cartes sur deux colonnes d'après la largeur de la fenêtre : panneau ouvert,
  la colonne de droite n'avait plus la place de ce qu'elle porte — dans « Répartition », les montants dépassaient de
  leur carte ; ailleurs un montant ou une date. Ces écrans passent sur deux colonnes quand la page en a la place,
  et restent sur une sinon. Il en va de même de « À classer », « Budget », « Comparer », « Échéancier »,
  « Objectifs », « Immobilier » et du calendrier d'« Analyse », où rien ne dépassait mais où la mise en page se
  décidait aussi sur la fenêtre.
- Panneau fermé, menu ouvert, rien ne change. Replier le menu de l'appli rend de la place : les deux colonnes
  reviennent dès que la page en a la largeur.
- **Retraite.** La période d'une ligne de carrière ne se plie plus sur deux lignes.
- **Analyse → Marchands, dans une fenêtre étroite.** Le nom d'un marchand cède de la place à sa barre : sous
  800 points de fenêtre, la barre n'avait plus de largeur et les montants dépassaient de la carte. Dans une fenêtre
  de 1024 points ou plus, rien ne change.

Pour qui modifie le code : dans un écran, `lg:`, `xl:` et `2xl:` s'écrivent `page-lg:`, `page-xl:` et `page-2xl:`
(variantes de `src/styles/index.css` ; seuils dans `PAGE_STEPS`, `src/lib/page-room.ts`). La coquille mesure la page
et écrit sur elle les paliers atteints (`data-page`), que ces variantes lisent — pas une requête de conteneur :
quand la page est zoomée, Safari déplace les seuils qu'une telle requête écrit en points (à 75 %, un seuil de
960 points ne joue qu'à 1280). Un test refuse les seuils de fenêtre hors de la coquille et de la présentation de
bienvenue. La barre de défilement de la page ne dépend plus de la seule largeur de la fenêtre (`PAGE_BAR_MEDIA`,
`src/lib/page-room.ts`) : WebKit ne la compte pas dans la largeur que voit une requête média.

## 1.98.1

Un tableau n'est plus coupé par sa carte. Aucune migration, aucun réglage nouveau.

- **Tableaux dans une fenêtre étroite, ou quand le panneau de l'assistant est ouvert.** Un tableau plus large que sa
  carte y perdait ses dernières colonnes, sans rien pour les faire revenir : dans une fenêtre de 1280 points dont le
  panneau est ouvert, « Patrimoine » ne montrait plus ni la valeur, ni ta part, ni le poids de tes actifs ; à 1024
  points, panneau fermé, le poids manquait déjà. Étaient touchés « Patrimoine », « Crypto », le tableau
  d'amortissement d'un crédit, « Impôts », « Retraite », « Revenus » et « Projections ». Le tableau se règle
  maintenant sur la place qu'il a : il garde ses colonnes principales et laisse d'abord partir les autres ; s'il n'a
  pas non plus la place des principales, chaque ligne devient une fiche, où chaque valeur est écrite à côté de son nom
  — toutes les colonnes y sont, le pied garde ses totaux, et toucher une fiche ouvre ce que la ligne ouvrait. Le
  tableau revient dès que la place revient : replier le menu de l'appli, fermer le panneau ou élargir la fenêtre
  suffit.
- **Revenus par année.** Ce tableau défilait de côté dans sa carte quand elle était étroite ; il y prend la forme
  qu'il a sur téléphone, une carte par année.
- Là où un tableau tenait, rien ne change.

Pour qui modifie le code : `DataTable` se mesure (`useTableFit`, `src/client/useTableFit.ts` ; règle pure et ses
essais dans `src/lib/table-fit.ts`) — `hideBelow` dit toujours la largeur de fenêtre sous laquelle une colonne se
masque, et aussi l'ordre dans lequel elles cèdent quand la place manque. Une cellule de pied posée sous une colonne
masquable porte `col-lg`, `col-xl` ou `col-2xl` à la place de `hidden lg:table-cell`. `Table` suit la même mesure.

## 1.98.0

Les écrans se rangent d'après la place qu'ils ont, pas d'après la taille de la fenêtre : plus rien ne sort de sa carte
dans une fenêtre étroite, ni quand le panneau de l'assistant est ouvert. Aucune migration, aucun réglage nouveau.

- **Réglages et Manuel dans une fenêtre étroite.** Entre 768 et 1000 points de large environ, l'écran gardait trois
  colonnes — le menu de l'appli, le sien, et un contenu d'à peine 230 points, moins qu'un téléphone. Quand la page n'a
  pas la place des deux, le menu des réglages (ou le sommaire du manuel) passe devant, comme sur téléphone : la
  liste, puis l'écran choisi, avec au-dessus de son titre le lien qui y ramène. Replier le menu de l'appli rend la
  place, et les deux colonnes reviennent. Il en va de même à 1280 points quand le panneau de l'assistant est ouvert.
- **Chiffres clés.** Une rangée de chiffres clés compte ses colonnes d'après la largeur qu'elle a : quatre de front
  (cinq sur « Immobilier ») tant que chaque tuile garde de quoi écrire son chiffre, sinon deux — ou trois puis deux,
  qui se partagent la largeur. Et un chiffre plus long que sa tuile (« 1 128,59 €/mois ») réduit son corps au lieu
  d'en sortir : c'était le cas sur la fiche d'un bien, même en grande fenêtre.
- **Le panneau de l'assistant ouvert.** Dans une fenêtre de 1280 à 1400 points, la page n'avait plus que la largeur
  d'une tablette mais gardait sa mise en page large : montants hors de leurs cartes sur le tableau de bord et
  « Immobilier », calendrier de l'échéancier réduit à une lettre par échéance, total des factures coupé. Le tableau
  de bord range ses cartes et ses chiffres clés d'après sa largeur, la fiche d'un bien passe de trois colonnes à
  deux, et « Échéancier », « Factures », « Coffre », « Budget », « Objectifs » et « Immobilier » reprennent alors
  leur mise en page étroite.
- **Analyse dans une fenêtre étroite.** L'onglet « Frise » dessinait sa frise plus large que sa carte et élargissait
  la page ; elle prend maintenant la forme du téléphone quand la grande n'a pas la place. L'onglet « Calendrier »
  ne pousse plus ses listes de prélèvements hors de la fenêtre, et la vue d'ensemble du mois ne pose son graphique à
  côté de sa liste que si la page a la largeur des deux (panneau ouvert, une ligne sortait de sa carte en allemand).
- **Safari et l'appli pour Mac : le panneau de l'assistant ne dépend plus de la hauteur de la page.** Dans une
  fenêtre de 1280 à 1289 points — la largeur de l'appli pour Mac à son ouverture —, le panneau s'ouvrait sur un
  écran court et disparaissait sur un écran long : ces navigateurs retirent la barre de défilement de la largeur
  qui décide de son ouverture. La barre garde désormais sa place sur tous les écrans, et le panneau s'ouvre dès
  1280 points, comme dans Chrome.
- **Sur téléphone.** Sur « Retraite », « Impôts », « Revenus » et « Projections », une valeur longue — un employeur,
  une remarque, le nom d'un bien — prend sa ligne au lieu d'écraser son libellé ou de passer sous sa voisine. Sur un
  téléphone étroit (320 points) ou dans une autre langue : le bouton « Ajouter… » passe sous le titre de l'écran au
  lieu de le recouvrir ; une règle de classement écrit sa catégorie sous son libellé quand les deux ne tiennent pas
  côte à côte (la corbeille sortait de la carte) ; sur « Immobilier », un loyer ne sort plus de sa carte ; la frise
  du mois, dans « Analyse », ne dépasse plus la sienne.

Pour qui modifie le code : la place d'un écran n'est pas celle de la fenêtre — le menu de l'appli et le panneau de
l'assistant la réduisent. La coquille mesure la largeur de la page (`usePageRoom`, `src/client/shell.ts`) ; les
seuils sont dans `src/lib/page-room.ts`, avec leur essai. `useRoomy()` choisit une mise en page large,
`sideMenuRoom()` dit si un menu tient à côté de son contenu, `BackLink` est le chemin du retour au-dessus d'un titre,
`StatGrid` (`cols={5}` pour cinq) règle une rangée de chiffres clés sur sa place, `useFit` réduit un chiffre qui ne
tient pas dans sa tuile. Les cartes du tableau de bord (`.dash-cell`) suivent une requête de conteneur. Le seuil
du panneau de l'assistant est `PANEL_MEDIA` (`src/client/assistantBus.ts`), 1270 points de requête média, et la
page garde la place de sa barre de défilement (`overflow-y: scroll`) : WebKit ne suit pas `scrollbar-gutter` pour
une barre dessinée par `::-webkit-scrollbar`.

## 1.97.2

Deux correctifs : une opération ouverte depuis la recherche ne se rouvre plus toute seule, et l'appli pour Mac écrit
ce qu'elle garde d'une pièce. Aucune migration, aucun réglage nouveau.

- **Une opération ouverte depuis la recherche ne se rouvre plus d'elle-même.** Ouverte par la recherche (⌘K) ou
  par un lien du tableau de bord, puis classée — ou sa catégorie retirée —, sa fiche se fermait, et se rouvrait dès
  que la liste se rechargeait. La demande d'ouverture vaut maintenant pour la navigation qui la porte : une fois
  servie, elle ne se rejoue plus ; choisir de nouveau la même opération la rouvre.
- **L'appli pour Mac écrit ce qu'elle garde d'une pièce.** La taille de l'affichage, le lieu choisi et le reste de
  ce que la fenêtre retient (`fenetre.json`) étaient écrits en vidant le fichier puis en le remplissant : une coupure
  à cet instant le laissait vide. Le contenu est désormais écrit à côté, puis mis à sa place — l'ancien ou le
  nouveau, jamais un fichier vidé.

Pour qui modifie le code : `openRequest` (`src/lib/ops-tabs.ts`, et son essai) dit l'opération qu'un lien demande
d'ouvrir tant que sa navigation n'est pas servie. `ecrire_prive` (`bureau/src-tauri/src/lieu.rs`) écrit dans un
fichier voisin puis renomme, avec son essai. Les essais de l'appli de bureau qui relisent `fenetre.json` attendent
le contenu attendu (`keptWhen`, `bureau/essais/lib/coque.mjs`) : une publication avait échoué sur une lecture faite
pendant l'écriture (« Unexpected end of JSON input », `enligne.mjs`).

## 1.97.1

Un choix entre plusieurs options ne sort plus de son bandeau. Aucune migration, aucun réglage nouveau.

- **Réglages → Langue et apparence.** Avec la densité « Compacte », « Aucun » (thèmes de l'année) et les dernières
  tailles de l'affichage (« 110 % », « 125 % ») s'écrivaient hors de leur bandeau ; en densité aérée, « 125 % » en
  sortait déjà. Les six tailles tiennent maintenant sur leur ligne, et les trois choix des thèmes aussi.
- **Partout où Pécule propose un choix de ce genre** (clair ou sombre, par poche ou net, tâche ou date à retenir…) :
  quand les options n'ont pas la place de tenir à leur aise — un libellé plus long en anglais, en allemand, en
  italien ou en espagnol, un petit téléphone, une fenêtre étroite —, elles se serrent, puis leurs libellés passent
  sur deux lignes ; si cela ne suffit toujours pas, elles se rangent l'une sous l'autre. Là où tout tenait déjà,
  rien ne change.
- **Dans une fenêtre d'ordinateur étroite** (ou agrandie par la taille de l'affichage), les réglages de l'apparence
  passent leur commande sous leur libellé au lieu de la laisser déborder de la fenêtre, et les vignettes des styles
  se rangent par deux. Dans « Patrimoine », les deux choix de la carte « Évolution » passent l'un sous l'autre
  quand la carte n'a pas leur largeur (en allemand, ils poussaient la page hors de la fenêtre).

Pour qui modifie le code : `Segmented` (`src/client/components/ui.tsx`) mesure si ses options tiennent et change de
palier (`nextFit`, `src/lib/segmented.ts` : à l'aise, serré sur une ligne, libellés sur deux lignes, options
empilées ; `data-segmented` dit lequel) ; `SettingRow wide` et le choix du style se règlent sur la place de leur
conteneur (`@container`), plus sur la largeur de la fenêtre.

## 1.97.0

Dans la fiche d'un relevé de carte : une catégorie choisie met ses achats en avant, et l'on revient d'un achat au
prochain relevé. Aucune migration, aucun réglage nouveau.

- **Un clic sur une catégorie met ses achats en avant.** Dans « Par catégorie » — fiche du prochain relevé comme
  d'un relevé passé —, la catégorie choisie se teinte, ses achats passent en tête de la liste, surlignés, et les
  autres s'effacent ; un bandeau dit son nom, son nombre d'achats et son total. Un second clic, ou « Tout
  afficher », rend la liste entière — comme un portefeuille choisi dans « Crypto ». « Autres catégories » se choisit
  de même.
- **On revient d'un achat au prochain relevé.** Un achat ouvert depuis « Prochain relevé » s'ouvre comme une
  opération, avec une flèche de retour dans son titre : elle ramène au relevé, où la catégorie choisie et la liste
  sont restées telles quelles. Classer l'achat y ramène aussi. Sur ordinateur, l'achat reste dans le tiroir, une
  étape plus loin, au lieu de passer dans le panneau de côté.

Pour qui modifie le code : `purchaseCategories` (`src/server/card-statements.ts`) rend, par catégorie, les achats
qui la composent (`ids`) ; `Contents` (`components/CardStatement.tsx`) tient la catégorie choisie ; l'écran
« Opérations » tient la fiche du prochain relevé ouverte et l'achat ouvert depuis elle (`UpcomingLink`,
`pages/Transactions.tsx`), et `TransactionSheet` reçoit `onBack`.

## 1.96.0

« Soldes à venir » : les mouvements attendus deviennent un échéancier, un jour après l'autre. Aucune migration, aucun
réglage nouveau.

- **Un échéancier à la place de la liste.** Les mouvements attendus d'un compte sont rangés par jour, le long d'un
  fil : le jour et ce qui l'en sépare (« dans 3 jours »), ses mouvements réunis dans un même bloc, et à droite le
  solde prévu une fois ce jour passé — un chiffre par jour, là où chaque ligne portait le sien. C'est le solde de la
  courbe, ce jour-là.
- **Chaque mouvement se reconnaît d'un coup d'œil** : le logo de sa marque quand Pécule la connaît, sinon l'icône de
  sa catégorie ; sous son nom, sa catégorie et son moyen de paiement (carte, prélèvement, virement). Ce qui sort est
  écrit à l'encre, ce qui entre en vert, avec son « + ». Le relevé d'une carte à débit différé dit combien d'achats
  il réunit.
- **Ce qui compte ressort.** Le jour le plus bas porte un point plein, le même que sur la courbe ; un jour qui passe
  sous le seuil est teinté, son solde aussi ; un mouvement en retard est rangé à aujourd'hui, avec une horloge.
- **Trois chiffres sous la courbe** : « Sorties », « Entrées » et le solde au dernier jour de la prévision.
- **Sur un écran large, la courbe reste à gauche** pendant que tu lis l'échéancier à droite ; passer la souris sur un
  jour le montre sur la courbe. L'infobulle de la courbe nomme maintenant les mouvements du jour survolé. Sur
  téléphone, la courbe, les trois chiffres puis l'échéancier se suivent.

Pour qui modifie le code : l'échéancier et ses totaux sont des règles pures (`movementDays`, `movementTotals`,
`src/lib/balance.ts`) ; un mouvement attendu porte en plus `category`, `poste`, `kind`, `nature` et, pour un relevé
de carte, `count` — tous facultatifs (l'écran s'en passe quand ils manquent), rendus aussi par l'outil
`get_balance_alert` ; `NATURE_SHORT` vit avec `NATURE_ICONS` (`src/client/natureIcons.ts`).

## 1.95.0

Cartes à débit différé, la suite : le prochain relevé s'annonce dans « Opérations », un relevé se range tout seul, la
démo a sa carte. Aucune migration, aucun réglage nouveau.

- **Le prochain relevé s'annonce en tête des opérations.** Sous « À venir », une ligne par carte : « Relevé ·
  Visa … », le jour du prélèvement, le nombre d'achats en attente, le compte qui sera prélevé, et le montant en
  pointillés — celui qui n'est pas encore sorti. Un clic ouvre « Prochain relevé » : quand ces achats comptent (au
  jour retenu par le foyer), où ils seront prélevés, leur répartition par catégorie, et les achats un à un, qui
  s'ouvrent comme des opérations. L'annonce se retire dès que la liste est filtrée.
- **Un relevé se range de lui-même.** Après chaque arrivée d'opérations, un relevé de carte resté sans catégorie est
  rangé en mouvement entre comptes — si, et seulement si, Pécule retrouve ses achats au centime : ils sont déjà
  comptés un par un. Un relevé dont les achats ne sont pas connus n'est pas touché (il est peut-être leur seule
  trace), ni un relevé classé à la main. Un foyer qui relie sa banque n'a donc plus à classer ses relevés.
- **Le nom que tu donnes à une carte se voit partout** : la carte « Comptes », « Soldes à venir » et l'annonce du
  prochain relevé prennent le nom choisi dans Réglages → Comptes et banques, plus celui de la banque.
- **La démo a une carte à débit différé.** Les achats d'Alex par carte sont écrits sur « Carte Visa Alex », prélevés
  en une fois le premier jour ouvré du mois suivant sur son compte : on y voit l'encours sur le tableau de bord et
  l'accueil, le prochain relevé, treize relevés passés et leur fiche.
- **Rectificatif.** La 1.88.0 expliquait qu'une banque arrête le relevé un jour ouvré avant la date qu'elle donne aux
  achats. C'est faux : relue le lendemain, la banque donnait les bonnes dates, et chaque relevé égalait au centime
  les achats écrits ce jour-là. Ce qui avait été vu, le soir d'un prélèvement, était un état de passage de quelques
  heures, corrigé à la lecture suivante. Les notes de la 1.88.0, le manuel et trois phrases de la fiche sont repris ;
  le rapprochement par le montant reste, pour ces heures-là et pour un historique repris d'ailleurs.

Pour qui modifie le code : l'encours d'une carte vient de `deferredCards` (`src/server/balance.ts` : lu à la banque,
sinon fait des achats en attente) ; `GET /cards` et `GET /cards/:id/upcoming` remplacent `/bank/cards` à l'écran et
sont ouverts en démo ; `GET /transactions` accepte `upcoming` ; `fileCardStatements`
(`src/server/card-statements.ts`) est appelé par `afterBankSync`. Démo : `DEFERRED`, `Ops.card` et `Ops.statements`
(`src/server/demo/context.ts`) — un achat en attente de la carte est daté de son prélèvement, donc après le jour.

## 1.94.0

Les fiches : on revient en arrière, les étapes s'enchaînent, et le bouton reste à portée. Aucune migration, aucun
réglage nouveau.

- **Une flèche « Retour » dans le titre** de toute fiche ouverte depuis une autre. Dans « Ajouter à ton
  patrimoine », la feuille d'un placement, d'un bien ou d'un crédit ramène au choix : jusqu'ici il fallait fermer
  la feuille en cliquant à côté, puis rouvrir « Ajouter ». De même pour « Ajouter aux impôts », « Ajouter un
  portefeuille » (la flèche remplace le lien « Autres façons d'ajouter »), la correction d'une tâche de
  l'échéancier, d'un document du coffre ou d'une facture, et l'opération ouverte depuis une autre.
- **Les étapes s'enchaînent** : le panneau ne se referme plus pour se rouvrir. Il reste en place et son contenu
  glisse — vers l'avant quand on choisit, vers l'arrière quand on revient. Sur téléphone, la feuille grandit
  depuis la hauteur qu'elle avait.
- **Le bouton qui valide reste au bas de la fiche**, aussi long que soit le formulaire : plus besoin de défiler
  jusqu'au bout d'un bien ou d'un engagement pour trouver « Ajouter » ou « Enregistrer », surtout sur téléphone.
  Les champs passent dessous en s'estompant ; « Retirer… » reste à la fin de la feuille.
- **Les mêmes boutons partout** : même hauteur d'une fiche à l'autre, et « Annuler » toujours à gauche de
  « Enregistrer », comme dans une question de Pécule (c'était l'inverse pour une tâche et pour un document).
- **Un filet sous le titre** dès que le contenu a défilé : on voit qu'il en reste au-dessus.

Pour qui modifie le code : `Sheet` prend `back` ; `SheetActions`, `sheetSubmit` et `sheetCancel`
(`components/ui.tsx`) ; le sens et la reconnaissance d'une étape dans `src/lib/sheet-steps.ts` (et son essai) ;
styles `.sheet-head`, `.sheet-step`, `.sheet-actions` (`src/styles/index.css`). La règle est dans les règles du
code (Interface) : une fiche atteinte depuis une autre reçoit `back`, jamais un lien écrit dans son contenu.

## 1.93.0

Plus de types pour ce que tu possèdes, et « Déposer un document » mis en avant. Une migration (une colonne sur les
placements), aucun réglage nouveau.

- **« Déposer un document » ouvre le choix d'« Ajouter à ton patrimoine »**, dans une carte à part : la couleur de
  l'appli, un liseré, la pastille « Le plus rapide » et un reflet qui la traverse à son arrivée. C'est la voie la
  plus automatique — Pécule lit l'acte, le tableau d'amortissement ou le relevé et remplit l'écran, il te reste à
  relire. Sans IA branchée, la carte garde sa place, plus discrète : elle dit qu'il en faut une et mène là où on
  la branche (au manuel, pour qui n'est pas administrateur). Ce qui se saisit à la main suit, sous « Ou saisis-le
  toi-même ». Le même signe marque « Déposer un document » sur les écrans encore vides.
- **Un bien immobilier peut être de la pierre-papier** : parts de SCPI, parts d'OPCI, financement participatif
  immobilier, groupement foncier (forêt, vigne). La feuille demande alors ce que valent tes parts et, si tu veux,
  la société de gestion, le nombre de parts, les revenus distribués par mois et la souscription (date, montant
  investi, frais) — plus de commune ni de surface. Leur fiche parle de revenus distribués, donne le rendement et
  ce que les parts laissent chaque mois une fois le crédit payé.
- **Trois autres types de bien** : local commercial ou professionnel ; parking, garage ou cave ; terrain. Le type
  se choisit dans une liste, en deux groupes : un bien, détenu en direct ou en SCI, ou des parts.
- **Un bien détenu en SCI reste un bien** : sa commune, sa valeur entière et, pour ta part, le pourcentage des
  parts de la SCI que tu détiens. Il s'appelait « SCI » ; sa fiche ne change pas, et son loyer peut maintenant se
  saisir, comme celui d'un local ou d'un parking.
- **Un placement a un type** : livret A, LDDS, LEP, livret jeune, PEL, CEL, livret ou compte d'épargne, compte à
  terme, assurance vie, PEA, compte-titres, épargne retraite, épargne salariale, obligations et prêts
  participatifs, parts d'entreprise non cotée, or, véhicule, objets de valeur, argent prêté à un proche. Le type
  range le placement dans sa poche, propose son nom et figure sur sa ligne. Les livrets et les plans propres à la
  France ne sont proposés qu'à un foyer qui y vit.
- **Le montant versé** se saisit pour un placement dont la valeur bouge (assurance vie, PEA, épargne salariale…) :
  sa fiche montre la plus-value.
- **Un placement se corrige en entier** : son nom, son type, son établissement et son montant versé, depuis sa
  fiche (« Nom, type, établissement, montant versé »). Seule sa valeur se changeait jusqu'ici.
- **L'assistant connaît ces types** : « ajoute mes parts de SCPI, 20 000 €, 75 € de revenus par mois », « ajoute
  mon PEL à 15 000 € » — toujours après ta confirmation.

Migration : `0046_type_de_placement` ajoute `assets.kind`. Les placements déjà saisis gardent leur poche et restent
sans type tant que tu ne leur en donnes pas un ; les biens déjà saisis ne changent ni de genre ni de fiche.

Pour qui modifie le code : `PROPERTY_KIND_INFO` (`src/lib/properties.ts` : le groupe d'un genre de bien — bien,
parts — et s'il rapporte ; `isShares`, `canEarn`, `earns`, et `SHARES_FACTS`, les deux faits d'une fiche de
parts ; « sci » y reste un bien, des fiches le portent), `ASSET_KIND_INFO` (`src/lib/assets.ts` : la poche d'un type de placement, s'il est propre à la France, si
son nom se propose, si le montant versé se demande ; `assetKindsFor`), `DocumentChoice` et `.doc-feature`
(`components/WealthAdd.tsx`, `src/styles/index.css`). `POST /api/assets` prend `kind` (la poche en découle) et
`invested` ; `PATCH /api/assets/:id` prend aussi `name`, `kind`, `institution` et `invested`, et refuse de
renommer la valeur d'un bien, qui se corrige sur sa fiche ; `POST` et `PATCH /api/properties` prennent `manager`
et `units`. Les outils `add_asset` (`kind`) et `add_property` (`manager`, `units`, les genres nouveaux) suivent.

## 1.92.0

Démarrer sans banque ni IA : la présentation de bienvenue et « Bien démarrer » proposent de tout tenir à la main,
et les écrans encore vides disent quoi faire. Dernière des trois versions qui font de « Pécule fonctionne sans
IA » une promesse tenue partout. Aucune migration, aucun réglage nouveau.

- **« Tes comptes », dans la présentation de bienvenue, propose « Tenir mes comptes à la main »** à côté de la
  banque à relier, du fichier à importer et des papiers à déposer : rien à relier, rien à déposer. La
  présentation se termine alors sur « Créer mon premier compte », qui mène droit au bon réglage.
- **« Bien démarrer », sur l'accueil, gagne deux chemins** : « Tenir un compte à la main » et « Saisir ton
  patrimoine ».
- **Opérations et Soldes à venir, tant que le foyer n'a aucun compte**, ne disent plus « Aucune opération » : ils
  disent d'où elles viendront et proposent les trois façons d'avoir un compte — relier une banque, importer un
  fichier, tenir un compte à la main. Aucune ne demande une IA.
- **Factures, Coffre et Budget ont leur écran vide** : à quoi sert l'écran, le bouton pour commencer, et ce qu'une
  IA y ajouterait. Sans IA, une facture ou un document est rangé tel quel et sa fiche se complète à la main —
  l'écran le dit au lieu de promettre une lecture.
- **Une recherche ou un filtre qui ne garde rien** dit toujours seulement « aucun » : le grand écran vide ne vaut
  que pour « rien encore ».
- **Le manuel a son article « Tout remplir à la main »** : où saisir chaque chose, écran par écran, sans banque
  reliée, sans document, sans IA.

Pour qui modifie le code : `WELCOME_SOURCES` porte « main » (`src/lib/onboarding.ts`, et son essai),
`components/NoAccounts.tsx`, `EmptyAction quiet` et `EmptyState here` (`components/EmptyState.tsx`). La règle
« rien de ce qu'un écran montre ne dépend de l'IA seule » (règles du code, Interface) dit maintenant quand passer
par `NoAccounts`, et que le grand écran vide ne remplace pas « aucun » sous un filtre.

## 1.91.0

Impôts, retraite, revenus et projections se remplissent à la main, comme le patrimoine depuis la 1.89.0 : une
année d'impôt, une taxe foncière, une estimation de retraite, un bulletin de paie, une poche des projections
s'ajoutent, se corrigent et se retirent à l'écran, sans IA ni document. Aucune migration, aucun réglage nouveau.

- **« Ajouter », en haut de chacun de ces quatre écrans**, sur téléphone comme sur ordinateur. Jusqu'ici ils ne se
  remplissaient que par un document lu par l'IA ou par l'assistant, et leur écran vide était une ligne grise.
- **Impôts** : l'année des revenus et ce que porte l'avis — revenu imposable, revenu fiscal de référence, impôt
  net, prélèvements sociaux, nombre de parts, tranche marginale. Le revenu imposable ou l'impôt suffit ; le total
  et le taux moyen se calculent seuls, sous les yeux. À plusieurs : la déclaration du foyer, ou la sienne seule.
  Dès que le foyer a un bien, « Ajouter » propose aussi une taxe foncière : le bien, l'année, le montant.
- **Retraite** : une estimation par âge de départ — trimestres, pension brute et nette par mois —, recopiée du
  relevé de sa caisse de retraite (« Estimation officielle ») ou posée comme hypothèse (« Mon scénario », rangé à
  part).
- **Revenus** : un bulletin de paie en quelques champs — mois, employeur, brut, net imposable, impôt prélevé, net
  payé, primes. Un seul montant suffit ; le taux du prélèvement à la source se calcule seul, et le même employeur
  écrit autrement garde son nom.
- **Projections** : une poche et ce qu'elle vaudrait à l'horizon dans les trois scénarios, avec ses hypothèses si
  tu veux. La première poche fixe l'horizon, les suivantes le reprennent.
- **Tout se corrige et se retire** : un crayon sur chaque ligne (sur ordinateur, « Modifier ces chiffres » dans le
  détail d'une année d'impôt), et « Retirer… » dans la feuille, après une question qui dit ce qui part. Corriger un
  chiffre d'une année lue dans un avis garde les autres ; un document au coffre n'est jamais retiré.
- **Un écran vide dit quoi faire** : ce qu'il montrera, le bouton pour saisir, et — avec une IA branchée — le
  document à déposer ; sinon il dit qu'il en faut une, et où la brancher.
- **L'assistant enregistre aussi** une année d'impôt et un bulletin que tu lui dictes, après ta confirmation.

Ce qui ne se saisit pas à la main : la carrière année par année (elle vient du relevé de carrière) et les
hypothèses propres à chaque scénario d'une poche (l'assistant les écrit ; la feuille en garde une pour les trois).
Seuls ses propres bulletins se corrigent, et une déclaration personnelle n'est touchée que par son déclarant.

Pour qui modifie le code : `components/SituationAdd.tsx` (les cinq feuilles, `RowEdit`), `AddButton`
(`components/ui.tsx`), `edit` sur `Table` (`components/blocks.tsx`), `src/server/situation-edit.ts` (écritures),
`returnTotals` (`src/lib/taxes.ts`) et `withholdingRate` (`src/lib/payslips.ts`) avec leurs essais. Routes :
`POST /taxes/returns`, `DELETE /taxes/returns/:year`, `POST /taxes/property`, `DELETE /taxes/property/:year/:bien`,
`POST | PATCH | DELETE /retirement/simulations`, `POST | DELETE /payslips`, `POST | DELETE /projections` ;
`GET /projections` dit de chaque ligne si sa poche est commune (`shared`). Outils : `save_tax_return`,
`save_payslip`.
## 1.90.0

Les questions avant un geste sont posées par Pécule dans tous les écrans, et « Notifications » dit son état dans le
menu des réglages. Aucune migration, aucun réglage nouveau.

- **Plus aucune question par la fenêtre du navigateur.** Supprimer un document, une facture, un engagement, une
  enveloppe, un objectif, une échéance, un mouvement du journal crypto, une conversation avec l'assistant, une
  opération saisie à la main ; retirer un portefeuille crypto ; annuler un import ; passer un compte tenu à la main
  dans une autre devise : quinze questions passaient encore par le navigateur. Elles passent par la même feuille que
  dans les réglages — la question en titre, ce que le geste change dessous, un bouton qui nomme le geste. Elle
  s'ouvre devant la fiche d'où elle vient ; Échap, « Annuler » ou un geste à côté la referme sans fermer la fiche.
- **Annuler un import ne propose plus deux fois « Annuler »** : la feuille offre « Garder l'import » ou « Annuler
  l'import ».
- **« Notifications » dit son état dans le menu des réglages du téléphone** : « Activées sur cet appareil » ou
  « Pas activées sur cet appareil » (« sur cet ordinateur » dans l'appli pour Mac). L'abonnement est lu sur
  l'appareil et ne compte que si le serveur le connaît encore ; quand Pécule ne peut pas le savoir — un navigateur
  sans notifications web, le mode démo —, la ligne garde son inventaire plutôt que d'affirmer.
- **Appli pour Mac** : rien ne change à l'usage ; ses écrans de réglages sont désormais essayés dans sa vraie
  fenêtre avant chaque publication.

Pour qui modifie le code : `ask()` partout (`components/Ask.tsx`, option `cancel`), et le test de
`src/lib/question.test.ts` refuse `confirm()`, `alert()` et `prompt()` dans tout `src/client` ; `useDevicePush`
(`src/client/push-device.ts`). Appli de bureau : lancée pour un essai (`--recette`), la coque n'installe plus aucune
mise à jour — la version trouvée est notée (`non-installee`) ; seul `bureau/essais/maj.mjs` le lui demande, par
`PECULE_RECETTE_MAJ=installer` (le 01/12/2026, une coque d'essai plus ancienne que la version publiée s'était
remplacée par elle) ; `fenetre.mjs` gagne le scénario « réglages » (les quatorze écrans, un interrupteur, un repli,
une question) et `--seulement` prend plusieurs noms. Publication : `node scripts/etiquette.mjs` pose l'étiquette
quand la machine Mac de GitHub est libre, suit la publication et la redemande si elle n'a pas eu de machine
(`src/lib/release-queue.ts`).

## 1.89.0

Le patrimoine se remplit à la main : un bien, un crédit, un placement s'ajoutent, se corrigent et se retirent à
l'écran, sans IA ni document. Une migration (une colonne sur les crédits), aucun réglage nouveau.

- **« Ajouter », en haut de Patrimoine, demande ce que tu ajoutes** : un livret ou un placement, un bien
  immobilier, un crédit, de la crypto, un compte tenu à la main — sur téléphone comme sur ordinateur. Le bouton
  s'appelait « Ajouter un placement » et, sur téléphone, se trouvait tout en bas de la page.
- **Un bien immobilier se saisit en quelques champs** : son nom, son type, sa valeur estimée, ta part, les crédits
  qui le financent ; le loyer et les charges d'un bien loué ; l'achat et la surface si tu veux. Il a sa fiche dans
  Immobilier et compte dans le patrimoine pour ta part. Un bien déjà saisi comme simple placement est proposé à la
  reprise, pour ne pas compter deux fois.
- **Un crédit aussi** : capital emprunté, taux, durée, première échéance, assurance. Pécule calcule l'échéancier —
  la mensualité s'affiche avant d'enregistrer, à comparer à ce que la banque prélève — et le capital restant dû
  entre dans le patrimoine. Sa fiche dit que l'échéancier est un calcul, qui peut s'écarter de quelques euros de
  celui de la banque ; le tableau d'amortissement, déposé au coffre, le remplace et fait foi.
- **Ce qui est saisi se corrige et se retire.** « Modifier », en haut de la fiche d'un bien ou d'un crédit, rouvre
  sa feuille ; « Retirer ce bien », « Retirer ce crédit », « Retirer ce placement » posent d'abord la question, en
  disant ce qui part et ce qui reste. La fiche d'un bien ne se modifiait jusqu'ici que par l'assistant, et un
  placement saisi par erreur ne se retirait pas.
- **À plusieurs, on dit à qui c'est** : commun au foyer ou à soi seul, et pour quelle part (la moitié est proposée
  pour un bien commun).
- **Un écran vide dit quoi faire.** Patrimoine et Immobilier, tant qu'ils n'ont rien à montrer, disent ce qu'ils
  montreront et proposent d'ajouter ; avec une IA branchée, ils proposent aussi de déposer un document, sinon ils
  disent qu'il en faut une et où la brancher. Un patrimoine vide n'affiche plus de chiffres à zéro, ni « NaN % » au
  pied de son tableau.
- **L'assistant sait ajouter un bien et un crédit** que tu lui décris (« j'ai un prêt de 200 000 € à 1,5 % sur
  25 ans depuis mars 2021 »), après ta confirmation.
- **Un crédit lu dans un tableau d'amortissement est enfin rattaché à son bien** : choisir le « bien financé » à
  l'import ne se voyait pas sur la fiche du bien, qui gardait un capital restant dû à zéro.

Migration : `0045_credits_saisis` ajoute `loans.source` (« tableau » pour les crédits déjà là, « calcul » pour un
crédit saisi à la main). Les crédits existants ne changent pas.

Ce qui ne se saisit pas encore à la main : les impôts, la retraite, les bulletins de paie et les projections —
c'est l'objet de la version suivante. Un crédit saisi est un prêt amortissable à mensualités constantes ; un prêt
in fine ou à paliers se suit par son tableau.

Pour qui modifie le code : `components/WealthAdd.tsx` (le choix et les trois feuilles), `components/EmptyState.tsx`
(l'écran vide et ses deux chemins), `src/server/properties.ts` et `src/server/loans.ts` (écritures, lien d'un
crédit avec son bien par `attachLoan`), `buildSchedule` et `monthlyPayment` (`src/lib/loans.ts`, règles pures et
leurs essais), `src/lib/properties.ts` (genres de bien, part), `src/lib/slug.ts`. Routes : `POST`, `PATCH`,
`DELETE` sur `/properties` et `/loans`, `DELETE /assets/:id` ; `GET /properties` rend aussi `looseAssets`. Outils :
`add_property`, `add_loan`. Règle ajoutée aux règles du code (Interface) : rien de ce qu'un écran montre ne dépend
de l'IA seule.

## 1.88.0

Le relevé d'une carte à débit différé se lit : la liste dit de quelle carte il s'agit et combien d'achats il
prélève, sa fiche montre ce qu'il contient. Aucune migration, aucun réglage nouveau.

- **Dans « Opérations », un relevé de carte ne ressemble plus à un virement.** La ligne que la banque écrit le jour
  du prélèvement (« Relevé différé Carte … ») porte une carte, le nom de sa carte — « Relevé · Visa … » — et, à la
  place de « Transferts entre comptes », ce qu'elle prélève : « 15 achats déjà comptés ». Elle reste hors des
  dépenses, mais son titre n'est plus écrit en gris.
- **Sa fiche dit ce qu'il contient.** « Ce que prélève ce relevé » : le nombre d'achats, le jour du premier et du
  dernier, pourquoi il ne compte pas une seconde fois (ses achats comptent déjà un par un, au jour retenu par le
  foyer), leur répartition par catégorie, et la liste des achats — chacun s'ouvre et se classe de là, « Retour »
  ramène au relevé. Dans l'autre sens, la fiche d'un achat par carte dit avec quel relevé il a été prélevé, et
  l'ouvre.
- **Le compte y est, ou la fiche dit l'écart.** Pécule compare la somme des achats au montant du relevé. Le jour
  d'un prélèvement, il arrive que la banque date pour quelques heures du mauvais relevé les achats faits la veille
  de l'arrêté de la carte : Pécule s'en tient alors au montant du relevé pour dire lesquels il contient, et le
  signale ; quand rien ne tombe juste, il donne l'écart au lieu de le taire. Un relevé que la banque écrit en deux
  lignes, les remboursements à part, est lu comme un seul. (Rectifié en 1.95.0 : ces notes disaient à tort que la
  banque arrête toujours le relevé un jour avant la date qu'elle donne aux achats.)
- **Un relevé qui compterait deux fois se voit.** Laissé « à classer », ou classé en dépense, un relevé s'ajoute à
  ses propres achats : sa fiche le dit et propose de le ranger en mouvement entre comptes, qui est aussi la
  première suggestion pour un relevé sans catégorie.
- **L'assistant sait le lire** : « de quoi est fait le relevé de carte du 1er ? » (`get_transaction` rend la carte,
  les achats, leur répartition et l'écart ; pour un achat, son relevé).
- **Le compte prélevé d'une carte reste connu.** La carte « Comptes » et « Soldes à venir » rangent l'encours d'une
  carte sous le compte qui sera prélevé, d'après ses relevés passés : ils le retrouvent maintenant aussi quand les
  achats d'un jour n'égalent plus le relevé, pour la raison dite plus haut.

Rien n'est écrit : le lien entre un relevé et ses achats se recalcule à chaque lecture. La démo n'a pas de carte à
débit différé : la fonction ne s'y voit pas (elle en reçoit une en 1.95.0).

Pour qui modifie le code : `linkStatements` (`src/lib/card-statements.ts`, règles pures et leurs essais) relie
chaque relevé à sa carte et à ses achats ; `src/server/card-statements.ts` le lit par les comptes du membre
(`cardStatements`, `statementInfo`, `statementPurchases`) pour la liste (`statement` sur une ligne), le détail
d'une opération (`statement`, `inStatement`), le filtre `statement` de `GET /transactions`, la suggestion de
catégorie, l'outil `get_transaction` et `cardDebitAccounts`. À l'écran : `components/CardStatement.tsx`,
`txHeading` et `statementHint` (`src/client/txInfo.ts`).

## 1.87.0

La barre du haut ne déborde plus, et le mois ne se choisit plus qu'à un endroit. Aucune migration, aucun réglage
nouveau.

- **La barre du haut tient dans sa fenêtre.** Sur « Analyse » et « Opérations », où elle porte la période, elle
  sortait de l'écran dès qu'elle manquait de place — fenêtre étroite, panneau de l'assistant ouvert, et plus
  souvent en démo, où la pastille « Démo » s'y ajoute : le bouton « Assistant » partait hors de vue. Elle mesure
  maintenant ce qu'elle porte et s'en déleste pas à pas, juste ce qu'il faut : d'abord des mots (« Assistant », le
  champ de recherche, « Démo » : il reste leurs pictogrammes), puis « Mois | Année » (la grille de la période fait
  la même chose) et le calendrier du nom de la période, puis, dans une fenêtre vraiment étroite, ce qui se retrouve
  ailleurs — l'aide de l'écran (le manuel est au menu), la synchronisation (sur le tableau de bord), l'œil (touche
  M), la recherche (⌘K). La période, « Foyer | Moi » et l'assistant restent toujours. Tout revient dès que la place
  revient : fenêtre élargie, menu replié, panneau refermé, autre écran. Et rien ne bouge pour un geste fait dans la
  barre.
- **Le champ « mois » de l'écran « Opérations » s'en va** (ordinateur). Il réglait le même filtre que la période de
  la barre du haut, par le calendrier du navigateur — et, dans Safari, par un simple champ de texte où écrire
  « AAAA-MM ». Le mois, l'année ou « Toutes les dates » se choisissent dans la barre, par le nom de la période ; le
  clic droit sur une ligne filtre toujours sur son mois.

Pour qui modifie le code : `useBarShed` (`components/Layout.tsx`) mesure la barre avant que l'écran ne soit peint
et avance d'un pas dans `BAR_SHEDS` (`src/lib/top-bar.ts`) tant qu'elle dépasse ; elle repart de zéro quand sa
largeur change ou ce qu'elle porte. « Mois | Année » n'a plus de seuil de largeur : il se montre s'il tient.

## 1.86.1

Rien ne change dans Pécule depuis la 1.86.0 : cette version publie ce que les 1.85.0 et 1.86.0 apportaient. Aucune
migration, aucun réglage nouveau.

- **Les 1.85.0 et 1.86.0 n'ont pas été publiées.** L'essai de l'appli pour Mac, joué avant chaque publication,
  cherchait le coffre de Noël de « Icône dans le Dock » là où il n'est plus : depuis la 1.85.0, les icônes se
  déplient par « Choisir une icône ». L'appli faisait ce qu'il fallait, l'essai ne la suivait pas ; il déplie
  maintenant la ligne avant de choisir. Qui passe de la 1.84.0 à celle-ci reçoit d'un coup les deux versions.
- **Une seule façon d'écrire un réglage** (1.85.0) : une pastille dit qui un réglage concerne — « Cet appareil »,
  « Moi », « Tout le foyer », « Administrateur » — ; « Langue et apparence » tient en lignes, les thèmes de l'année
  et les icônes repliés ; un interrupteur pour ce qui s'allume et s'éteint ; les listes de noms s'écrivent nom par
  nom ; les questions avant un geste qui coupe ou retire sont posées par une feuille de Pécule, plus par le
  navigateur.
- **Les réglages se trouvent, et disent où ils en sont** (1.86.0) : sur téléphone, le menu des réglages dit l'état
  de chaque écran ; la recherche connaît chaque réglage ; « Classement » n'a plus de cadre qui défile dans la page ;
  une version qui attend se voit par un point sur « Réglages » ; « Voir ce que cette version a apporté », dans
  Réglages → Mises à jour, rappelle ce que la version en service a changé.

Le détail est dans les sections 1.85.0 et 1.86.0 du journal des versions (`CHANGELOG.md`).

Pour qui modifie le code : `bureau/essais/fenetre.mjs` (scénario « taille de l'affichage et icône du Dock »). Les
essais de l'appli pour Mac passent par les écrans de réglages ; la règle qui en découle est dans CLAUDE.md.

## 1.86.0

Les réglages se trouvent, et disent où ils en sont. Aucune migration, aucun réglage nouveau.

- **Le menu des réglages dit l'état, sur téléphone.** Sous le nom de chaque écran, ce qu'il en est plutôt que ce
  qu'il contient : tes clés d'accès, ta langue et ton allure, les membres du foyer, le pays et la devise, le nombre
  de catégories et de règles, tes comptes, le fournisseur d'IA, les accès donnés, la version en service, la dernière
  sauvegarde, les alertes en cours.
- **La recherche connaît chaque réglage.** « fuseau », « densité », « mot de passe », « sauvegardes
  automatiques » : elle mène droit à la section, ou au bloc déplié, sur son écran.
- **« Classement » sans cadre qui défile dans la page.** Les règles se cherchent et se montrent par vingt, puis
  toutes à la demande ; la corbeille d'une règle a la taille d'un doigt et pose sa question avant de la retirer. Les
  catégories de chaque poste se déplient. L'écran commence par les catégories et les règles ; l'import des libellés
  de la banque passe en dernier.
- **Une version qui attend se voit dès le menu de l'appli** : un point sur « Réglages », pour l'administrateur — en
  colonne, en dock, en en-tête, et dans « Tout Pécule » sur téléphone.
- **« Voir ce que cette version a apporté »**, dans Réglages → Mises à jour, rappelle ce que la version en service
  a changé pour le foyer. Jusqu'ici, on ne le lisait qu'avant de l'installer.

Pour qui modifie le code : `components/RulesSettings.tsx` ; `states` dans `pages/Settings.tsx` ; `SETTINGS` dans
`components/CommandPalette.tsx` ; `NavCounts` (`src/client/nav.ts`) ; les notes de la version en service sont
inscrites dans le serveur à sa construction (`__PECULE_NOTES__`, `scripts/build-server.mjs`, `NOTES` dans
`src/server/version.ts`) et rendues par `GET /api/updates` (`notes`, sans ce paragraphe : `householdChanges`).

## 1.85.0

Une seule façon d'écrire un réglage. Aucune migration, aucun réglage nouveau.

- **Une pastille dit qui un réglage concerne.** À côté du titre de chaque section : « Cet appareil », « Moi »,
  « Tout le foyer » ou « Administrateur ». Les petites notes qui le disaient (« Choix mémorisé sur cet appareil »)
  s'en vont.
- **« Langue et apparence » tient en lignes** : un nom, une phrase, la commande à droite. La langue se choisit dans
  une liste ; le style, clair ou sombre, la couleur, la densité et les thèmes de l'année ont chacun leur ligne. Les
  quinze thèmes et leurs aperçus se déplient par « Voir les thèmes de l'année », les dix-sept icônes par « Choisir
  une icône ». L'écran passe de près de trois écrans de haut à moins de deux sur ordinateur.
- **Un interrupteur pour ce qui s'allume et s'éteint** — les écrans affichés, le partage des revenus, les
  équivalences amusantes, l'ouverture instantanée, les sons du mode vocal, les types de notifications, les
  sauvegardes automatiques, les pauses au plafond de l'IA, « Exiger une clé d'accès ». La case à cocher reste pour
  choisir dans une liste.
- **Les listes de noms s'écrivent nom par nom.** Les personnes sans connexion et les banques des comptes
  professionnels : chaque nom a sa pastille, qu'une croix retire, et un champ en ajoute un. Chaque geste est
  enregistré aussitôt ; le bouton « Enregistrer » et les virgules disparaissent.
- **Les questions sont posées par Pécule, plus par le navigateur.** Couper des accès, supprimer une clé d'accès,
  révoquer un jeton, retirer une archive, confier l'IA à un fournisseur… vingt-quatre questions passent par une
  feuille de l'appli : la question en titre, ce que le geste change dessous, un bouton qui nomme le geste. Échap, ou
  un geste à côté, l'annule.
- **Des cibles à la taille d'un doigt** pour les corbeilles des clés d'accès, de la mémoire de l'assistant, des
  applications reliées et des jetons.
- **Sur ordinateur, un titre de moins avant le premier réglage** : « Connecté : … » rejoint le pied du menu.

Pour qui modifie le code : `components/SettingsSection.tsx` (`Section` et son `scope`, `SettingRow`, `Switch`,
`NameList`, `Disclosure`), `components/Ask.tsx` (`ask()`, `AskHost`, `BUTTON`, `ICON_BUTTON`), `src/lib/question.ts`
(`splitQuestion`). Un test refuse `confirm()` dans les écrans de réglages ; la règle est dans CLAUDE.md.
## 1.84.0

Les assurances : une catégorie pour celles qui n'en avaient pas, et leur total d'un coup d'œil dans le budget.
Aucune migration, aucun réglage de serveur nouveau.

- **Une catégorie « Autres assurances »** (poste « Divers & Imprévus ») pour les assurances qui ne tiennent ni au
  logement, ni à la voiture, ni à la santé : celle de la carte bancaire et des moyens de paiement, du téléphone et
  des appareils, l'assurance scolaire, l'assurance voyage, la protection juridique. « Assurance habitation »,
  « Assurance auto » et « Mutuelle / Prévoyance » restent où elles sont : ce que coûtent ton logement, ta voiture et
  ta santé ne change pas. Une installation neuve la reçoit ; un foyer déjà installé aussi, de lui-même, au démarrage
  qui suit la mise à jour, avec ses règles — un prélèvement resté sans catégorie que le relevé nomme « assurance
  mobile », « assurance moyens de paiement », « assurance scolaire », « protection juridique »… y est classé, jamais
  une opération que tu as classée toi-même. Réglages → Classement dit ce qui est arrivé. Si tu as déjà une
  catégorie de ce nom, rien ne t'est ajouté.
- **Budget : les engagements se rangent « Par groupe » ou « Par type ».** Par type — crédit, assurance, contrat et
  abonnement, taxe, garde, budget courant —, toutes tes assurances sont réunies, quel que soit le groupe que tu leur
  as donné : c'est là que se lit ce qu'elles te coûtent ensemble. Le rangement choisi est gardé par l'appareil.
- **Chaque section dit ce qu'elle pèse** : le nombre d'engagements en cours, leur total par mois et le même sur un
  an. Sur téléphone, sous le nom de la section ; sur ordinateur, dans un bandeau du tableau, qui n'avait jusqu'ici
  qu'un total en pied — il reste tant que le tableau est trié par sa colonne « Groupe » ou « Type ».
- **L'assistant donne le même chiffre** : « combien me coûtent mes assurances ? » lit le total par type du budget.
- **La démo** a son assurance de téléphone, dans la nouvelle catégorie.

Pour qui modifie le code : ce qui compte dans les charges fixes, ce qu'un engagement vaut par mois et les sections
par groupe ou par type sont dans `src/lib/commitments.ts` (`COUNTED_STATUS`, `monthlyOf`, `commitmentSections`),
lus par l'écran, par `budget()` (`src/server/situation.ts`, qui rend `fixedByType`) et par `get_budget` — les trois
copies de la liste des statuts comptés n'en font plus qu'une.

## 1.83.0

Un troisième style : « Carnet », une page de journal. Aucune migration, aucun réglage de serveur nouveau.

- **« Carnet »** (Réglages → Langue et apparence, à « Style », et l'étape « À ton goût » de la présentation de
  bienvenue) : un papier crème et une encre chaude, les titres et les grands chiffres dans un caractère à
  empattements, des filets à la place des cartes, des coins presque droits. Rien ne change tant que tu ne le
  choisis pas ; le choix vaut pour l'appareil.
- **Le menu en rubriques.** Sur ordinateur, le menu quitte la colonne de gauche pour un en-tête, comme celui d'un
  journal : le titre et la date du jour, puis les familles sur une ligne — « Tableau de bord », « Au quotidien »,
  « Patrimoine », « Situation », « Documents », et au bout le manuel, les réglages et la visite guidée —, et les
  écrans de la famille où tu es sur la suivante. Le titre part avec la page ; les deux lignes restent sous la
  barre du haut quand elle défile, et ce qu'un écran y colle (l'en-tête d'un tableau, un sommaire) se place dessous.
  Le contenu prend toute la largeur.
- **Clair ou sombre, à ton choix** : en sombre, « Carnet » devient un journal du soir, fond brun presque noir et
  encre couleur de papier. La couleur que tu as choisie vaut aussi ; sans choix, « Carnet » prend un bleu d'encre.
  Les thèmes de l'année ne s'y appliquent pas — la commande le dit, et ton réglage reprend avec « Papier ».
- **Sur téléphone**, les mêmes papiers, les mêmes titres et les mêmes filets ; les onglets se posent sous un filet
  double.
- **La visite guidée et la présentation suivent** : les bulles du menu se posent sous l'en-tête, et la maquette de
  la présentation montre le menu là où il sera.
- **L'assistant sait le régler** : « mets le style carnet ».
- **Sur téléphone, les grands chiffres** du tableau de bord, du patrimoine, de la crypto et des crédits prennent la
  graisse de ceux de l'ordinateur, un peu moins appuyée.
- **Le panneau d'une opération**, à droite de la liste sur un grand écran, ne glisse plus sous la barre du haut
  quand la liste défile.

Pour qui modifie le code : `NavShape` gagne « entete » (`src/lib/styles.ts`), rendu par
`src/client/components/Masthead.tsx` ; `src/styles/carnet.css` (deux palettes, mesurées par
`src/lib/color-check.test.ts`) ; la police Fraunces (`@fontsource-variable/fraunces`, en `devDependencies`, chargée
seulement quand le style s'en sert). La hauteur de ce qui est collé en haut de la fenêtre est `--shell-top`
(`src/styles/index.css`) : ce qu'un écran colle sous la barre du haut la lit, et un essai refuse 52 px écrits sur
place (`src/lib/styles.test.ts`). `tourSteps({ nav })` remplace `tourSteps({ dock })` ; `isOn` est dans
`src/client/nav.ts`.

## 1.82.0

Le choix de la période ne fait plus bouger la barre du haut, et il a son menu à lui. Aucune migration, aucun réglage
nouveau.

- **Plus rien ne bouge sous le curseur.** Sur « Analyse » et « Opérations », le bouton « Aujourd'hui » n'apparaît
  que si l'on s'est écarté de la période en cours ; posé au bout du groupe, il poussait à chaque fois « Mois |
  Année » et le nom de la période (de 107 points sur un écran de 1440, de 175 en passant de « Mois » à « Année »,
  la liste rétrécissant en plus). Il se montre maintenant dans la place libre de la barre, au bout du fil d'Ariane,
  et le nom de la période garde la même largeur d'un mois à l'autre, pour une année entière comme pour « Toutes les
  dates ». Sur ces deux écrans, le fil d'Ariane lui garde sa place : dans une fenêtre de largeur moyenne, il se
  réduit au nom de l'écran (« Analyse », sans « Au quotidien »). Quand la barre est pleine — fenêtre étroite,
  panneau de l'assistant ouvert —, « Aujourd'hui » se réduit à son pictogramme, puis s'efface plutôt que de pousser
  le bouton « Assistant » hors de l'écran ; « Mois | Année » suit la largeur réelle de la barre, et non plus celle
  de la fenêtre.
- **Une grille pour choisir.** Le nom de la période ouvrait la liste du navigateur : trois ans de mois à faire
  défiler, dans un menu qui n'était pas celui de Pécule. Il ouvre une grille : une année qu'on feuillette, « Toute
  l'année », ses douze mois — le mois d'aujourd'hui cerclé, un mois à venir fermé, un mois sans opération estompé —
  et, sur « Opérations », « Toutes les dates ». Elle se ferme au clic ailleurs ou à Échap, et se parcourt aux
  flèches du clavier. Depuis une année entière, on revient à un mois par la grille : dans une fenêtre étroite, où
  « Mois | Année » n'a pas la place, c'était impossible.
- **Des flèches qui se lisent.** Chacune est un bouton à part, avec sa bulle (« Mois précédent », « Mois suivant »,
  et leur raccourci ⌥← / ⌥→), de part et d'autre d'un nom que son pictogramme de calendrier désigne comme ce qui
  s'ouvre. Sur « Opérations », depuis « Toutes les dates », la flèche d'avant commence par le mois en cours (elle
  le sautait).
- **Sur téléphone aussi.** En haut de l'écran « Analyse », toucher le nom de la période ouvre la même grille : un
  mois précis sans passer par tous les autres, et l'année entière, qui ne s'atteignait pas sur téléphone.

Pour qui modifie le code : `components/PeriodPicker.tsx` (le sélecteur et `PeriodToday`), `components/PeriodGrid.tsx`
(la grille, partagée), règles pures et leurs essais dans `src/lib/period-picker.ts`. La barre du haut est un
conteneur (`@container/bar`), sa zone souple aussi : ce qui s'y montre par moments se décide par leur largeur.

## 1.81.0

Les réglages se rangent d'après qui ils concernent. Aucune migration, aucun réglage nouveau.

- **Quatre familles au menu des réglages.** « Moi » — ce qui ne change que pour toi ou pour ton appareil : Mon accès,
  Langue et apparence, Notifications, Assistant, Cet appareil. « Le foyer » — ce qui vaut pour tout le monde :
  Membres, Foyer, Classement. « Connexions » — ce qui relie Pécule au reste : Comptes et banques, Intelligence
  artificielle, Accès extérieurs. « Pécule » — l'installation : Mises à jour, Sauvegardes, Suivi technique. Sur
  téléphone, chaque famille porte son nom au-dessus de sa carte.
- **« Compte et sécurité » devient trois écrans.** « Mon accès » garde tes clés d'accès, ton mot de passe et
  « Déconnecter mes autres appareils ». « Membres » réunit les membres du foyer, leur invitation, « Couper ses
  accès », « Exiger une clé d'accès de tous les membres », les personnes sans connexion (jusqu'ici dans « Foyer ») et
  le partage de tes revenus. « Sauvegardes » porte la sauvegarde complète, les sauvegardes automatiques et la copie
  hors du serveur ; comme « Mises à jour », il n'est au menu que de l'administrateur.
- **« Comptes et connexions » devient trois écrans.** « Comptes et banques » : tes comptes et ce qui les alimente,
  et la crypto. « Intelligence artificielle » : le fournisseur d'IA, le service vocal et la dépense, qui étaient à
  trois endroits ; le détail du coût s'ouvre depuis cet écran. « Accès extérieurs » : les applications reliées, le
  raccourci, l'échéancier dans Calendrier et les jetons d'administration.
- **« Assistant » ne garde que ce qui t'est propre** : la voix qui te répond et ce qu'il retient de toi.
- **« Cet appareil » mène à tout ce qui est réglé sur l'appareil** : en plus de l'ouverture instantanée, il donne le
  chemin de l'allure, des notifications de l'appareil et du mode vocal.
- **« Mode démo » et « Se déconnecter » passent au pied du menu** : ce ne sont pas des réglages.
- **Les anciens chemins mènent au bon écran** : un lien gardé, une notification déjà reçue, l'adresse de retour de
  la banque. La recherche (⌘K), le « ? » de chaque écran, l'assistant et le manuel portent les nouveaux noms ; le
  manuel gagne l'article « Trouver un réglage ».

Pour qui modifie le code : `GROUPS`, `GROUP_SECTIONS`, `GROUP_ALIASES`, `MOVED_SECTIONS` et `parent`
(`pages/Settings.tsx`) ; `ConnectionsSettings` prend une partie (`comptes`, `ia`, `acces`), `CONNECTION_BLOCKS` dit
quel bloc `?c=…` est sur quel écran ; `PeopleSettings` (`components/HouseholdSettings.tsx`) ; adresses nouvelles
`/reglages/acces`, `membres`, `sauvegardes`, `ia`, `acces-exterieurs`.

## 1.80.0

Un logo qui se voit, et un seul mot pour classer. Aucune migration, aucun réglage nouveau.

- **Le logo du menu est net.** En haut du menu (et dans la barre du haut en style « Néon »), le coffre ouvert et
  son trésor, faits pour une icône d'appli, se brouillaient en petit, et son fond sable se fondait dans le papier.
  La coquille montre maintenant le coffre fermé — celui de l'onglet du navigateur, dessiné pour être lu en petit —,
  un peu plus grand, cerné d'un filet et posé sur une ombre courte ; le nom « Pécule » est écrit plus gras. Le fond
  choisi dans Réglages et le thème de l'année s'y voient toujours ; les grands logos (connexion, accord, pages
  légales) et l'icône de l'appli ne changent pas.
- **« Classer », partout.** Le bouton de l'écran « Opérations » qui mène aux opérations sans catégorie s'appelait
  « Trier » — un mot qui, ailleurs dans l'appli, veut dire ranger une liste par date ou par montant (en anglais, il
  était traduit « Sort »). Il s'appelle « Classer », comme le geste qu'on y fait. La ligne du tableau de bord et la
  notification ne parlent plus de « mode tri », et le manuel nomme l'écran par son titre, « À classer ».

Pour qui modifie le code : `<AppLogo small>` (`components/AppLogo.tsx`) rend `tabIconSrc(id)` avec la classe
`.app-mark` (`src/styles/index.css`) ; c'est la forme à prendre sous 40 points.

## 1.79.0

Un nouveau réglage, le style — et un premier style qui change tout : « Néon ». Aucune migration, aucun réglage
de serveur nouveau.

- **Le style** (Réglages → Apparence, et l'étape « À ton goût » de la présentation de bienvenue) donne à Pécule son
  allure d'ensemble et décide de la place du menu sur ordinateur. « Papier » est celui que tu connais : rien ne
  change tant que tu n'en choisis pas un autre. Chaque style se montre par une vignette ; le choix vaut pour
  l'appareil.
- **« Néon »** : sombre et lumineux — un fond presque noir, des cartes de verre, un cyan qui luit, les grands
  chiffres en chasse fixe. Le menu quitte la colonne de gauche pour un **dock** en bas de la fenêtre : la famille
  où tu es s'y ouvre sur ses écrans, les autres tiennent en une entrée, et les noms s'affichent quand la place le
  permet. Le contenu prend toute la largeur. Sur téléphone, les onglets deviennent une capsule flottante.
- **Ce que « Néon » impose** : il est toujours sombre, et les thèmes de l'année ne s'y appliquent pas — les deux
  commandes le disent, et tes réglages reprennent quand tu reviens à « Papier ». La couleur que tu as choisie vaut
  dans les deux styles ; sans choix, « Néon » prend son cyan.
- **La visite guidée et la présentation suivent** : avec un dock, les bulles du menu se posent au-dessus de lui, et
  la maquette de la présentation montre le menu là où il sera.
- **L'assistant sait le régler** : « passe en style néon ».

Pour qui modifie le code : `src/lib/styles.ts` (`STYLES`, `asStyle`, `darkFor`, `styleHasSeasons`), `data-style`
posé par `public/theme-init.js` et `src/client/theme.ts` (`useStyle`, `setStylePref`), `src/styles/neon.css`,
`src/client/components/Dock.tsx`, `StyleChoice` (`components/LookChoice.tsx`), `tourSteps({ dock })`,
`set_device_settings({ style })`. La palette de « Néon » passe les mesures de `src/lib/color-check.test.ts`. Ajouter
un style : la ligne « Un style » de `CLAUDE.md`.

## 1.78.0

Les mises à jour ont leur écran dans les réglages. Aucune migration, aucun réglage nouveau.

- **Réglages → Mises à jour.** La version de Pécule en service et celle qui est publiée étaient rangées en tête de
  « Suivi technique », entre les alertes et le journal. Elles ont maintenant leur écran, en trois blocs : la version
  en service et le bouton « Vérifier maintenant » ; la version disponible, quand il y en a une, avec ce qu'elle
  apporte et la façon de l'installer ; la sauvegarde que Pécule garde avant une mise à jour qui change la base, avec
  un lien vers les sauvegardes. Cet écran n'est au menu que de l'administrateur, hors mode démo ; un autre membre
  qui y arrive par un lien lit pourquoi il n'y voit rien.
- **Le menu des réglages dit où la version attend.** Le témoin d'une version publiée est posé sur « Mises à jour »
  (« Disponible » sur téléphone, un point sur ordinateur), plus sur « Suivi technique », qui ne garde que son nombre
  d'alertes. Le menu sépare aussi ce qui était réuni sous « Assistant et suivi » : « Intelligence artificielle »
  (Assistant, Coût de l'IA) et « Pécule » (Mises à jour, Suivi technique).
- **Les anciens chemins mènent au nouvel écran** : l'adresse `/reglages/suivi#version` (une notification déjà reçue,
  un lien gardé) y renvoie. La notification « Pécule x.y.z est disponible », le « ? » de la barre du haut, la
  recherche (⌘K), l'assistant et le manuel désignent « Réglages → Mises à jour ».

Pour qui modifie le code : groupe `mises-a-jour` (`pages/Settings.tsx`, `MOVED_SECTIONS`), `UpdateSettings` en trois
sections (`#version`, `#nouvelle-version`, `#sauvegarde-avant`) ; l'essai de la fenêtre de l'appli pour Mac ouvre
la nouvelle adresse (`bureau/essais/fenetre.mjs`).

## 1.77.0

L'allure d'origine prend de la couleur, et le menu se lit par familles. Aucune migration, aucun réglage nouveau.

- **Une couleur d'origine : le pétrole.** Jusqu'ici tout ce qui comptait était à l'encre — boutons, onglet choisi,
  jauges, courbes —, si bien que l'œil ne distinguait pas ce qui s'actionne de ce qui se lit. Un bleu pétrole porte
  désormais ce qui s'actionne et ce qui est choisi ; l'encre reste au texte. « Encre » demeure parmi les couleurs
  de Réglages → Apparence, et qui l'avait choisie la garde ; qui n'avait rien choisi passe au pétrole. La teinte a
  été mesurée : un premier pétrole, plus vert, se distinguait mal du vert des montants ; celui qui est retenu s'en
  tient à distance.
- **Le menu par familles.** Chaque famille a sa teinte — Au quotidien en indigo, Patrimoine en or, Situation en
  bleu, Documents en prune — portée par le pictogramme de ses écrans, sur ordinateur comme dans « Tout Pécule » sur
  téléphone ; celui de l'écran où tu es se remplit. Ni vert ni rouge : ces deux-là restent à l'argent.
- **Le bas du menu en toutes lettres.** « Manuel » et « Réglages » gardent toujours leur nom ; « Visite guidée » a sa
  ligne quand l'écran est assez haut, et se range sinon au bout de celle du manuel. L'assistant n'y est plus en
  double : il est dans la barre du haut, où se trouve aussi, tout à gauche, le bouton qui replie le menu.
- **Les mêmes noms sur l'ordinateur et sur le téléphone.** « Analyse » partout (l'onglet du téléphone disait
  « Mois », et la recherche aussi) ; « Tableau de bord » partout (le téléphone disait « Accueil », et son menu
  l'écrivait en français dans toutes les langues). Le bouton qui réarrange le tableau de bord s'appelle
  « Modifier le tableau de bord » sur les deux appareils, avec le même pictogramme ; la maison désigne le tableau
  de bord partout.
- **Une seule commande « Synchroniser » par écran** : sur le tableau de bord, celle de l'écran, en toutes lettres ;
  ailleurs, le bouton de la barre du haut.
- **La densité se choisit dès la présentation de bienvenue**, sur ordinateur : « Aérée » ou « Compacte », à l'étape
  « À ton goût » ; la maquette montrée à côté se resserre sous tes yeux.
- **Graphiques** : la première série (immobilier, salaires nets, impôt sur le revenu, achats par carte…) passe du
  bleu d'une bibliothèque à un bleu de la famille du pétrole. Dans le budget, la date et le montant du dernier
  prélèvement retrouvé ne sont plus écrits en vert — seule sa coche l'est.

Pour qui modifie le code : `DEFAULT_ACCENT = "petrole"`, bloc `[data-accent="encre"]` ; `--fam-<famille>`,
`[data-fam]` et `.fam-ico` (`src/styles/index.css`) ; `src/lib/color-check.test.ts` mesure la couleur d'origine et
les familles (lisibilité, écart au vert et au rouge) ; `public/theme-init.js` lit la couleur comme `asAccent` (un
essai compare) ; le pied du menu et le bouton « Replier » de la barre du haut sont dans
`src/client/components/Layout.tsx` ; `DensityChoice` rejoint `components/LookChoice.tsx`. Quarante textes qui
nommaient « l'accueil » sont repris, dans les cinq langues.

## 1.76.1

Appli pour Mac ouverte sur un Pécule en ligne : la page d'accord du navigateur dit seulement ce qu'elle demande.
Aucune migration, aucun réglage nouveau.

- **Page « Ouvrir l'appli Pécule » : une phrase en moins.** Elle expliquait que la fenêtre de l'appli « ne sait pas
  présenter une clé d'accès ». À cet endroit, la question n'est plus là : on vient de se connecter, et la page ne
  sert qu'à confirmer que c'est bien son Pécule et la connexion qu'on vient de lancer. Elle dit maintenant :
  « L'appli Pécule de cet ordinateur demande à entrer : c'est ici que tu donnes ton accord. » L'explication reste
  où elle sert, avant le geste : sur l'écran de connexion de l'appli et dans « Protège ton accès ».

## 1.76.0

Le vert et le rouge de l'argent sont accordés, et l'allure de Pécule se choisit dès la présentation de bienvenue.
Aucune migration, aucun réglage nouveau.

- **« Douze mois glissants » : les revenus en vert, les dépenses en rouge** (Analyse → Vue d'ensemble, et l'écran
  Mois du téléphone). Les dépenses y étaient à l'encre — noires en clair, blanches en sombre — quelle que soit la
  couleur choisie. Les barres, la légende, l'info-bulle et les trois mois de prévision en pointillé prennent la
  paire.
- **Un vert et un rouge qui vont ensemble.** Mesuré avant de peindre : le vert franc et le rouge carmin d'origine,
  posés côte à côte, étaient presque la même couleur pour un daltonien (écart de 3,6, quand il en faut 8). Le vert
  devient émeraude, le rouge vermillon : écart de 10,5 en clair, de 9,9 en sombre. Les montants, les pastilles et
  les alertes de toute l'appli prennent cette teinte ; les aplats d'un graphique (barres, frise, flux) en prennent
  une version plus claire, moins lourde à l'œil. Un graphique qui ne montre que des dépenses reste à l'encre : un
  écran tout rouge se lirait comme une alerte.
- **L'allure se choisit au démarrage.** Nouvelle étape « À ton goût » de la présentation de bienvenue, pour chaque
  membre : clair, sombre ou comme l'appareil, la couleur, les thèmes de l'année. Le choix s'applique aussitôt — à
  la présentation elle-même et à la maquette de l'appli montrée à côté — et ce sont les réglages de Réglages →
  Apparence, où il se retrouve. Jusqu'ici l'apparence n'était proposée que par une tuile de la dernière étape, que
  la liste, coupée à trois, ne montrait presque jamais : elle est retirée.

Pour qui modifie le code : `--color-pos-fill` et `--color-neg-fill` (`src/styles/index.css`) pour un aplat,
`--color-pos` et `--color-neg` restant faits pour être lus ; `src/lib/color-check.ts` (contraste, écart perçu par
un daltonien) et son essai, qui lit la paire dans la feuille de style, en clair et en sombre ; étape `allure`
(`WELCOME_STEPS`, `StepLook`, `ArtLook`), dont les commandes sont celles des réglages
(`src/client/components/LookChoice.tsx`). Règle des couleurs revue dans `CLAUDE.md`.

## 1.75.0

Appli pour Mac : « Changer de Pécule… » se montre au lieu de s'expliquer. Aucune migration, aucun réglage nouveau.

- **Un schéma à la place d'une fenêtre de question.** « Changer de Pécule… » n'ouvre plus de fenêtre du système :
  l'appli ouvre son écran du lieu, où un schéma montre l'appli et le coffre de Pécule là où il vit — sur cet
  ordinateur, ou sur un serveur. Des points courent sur le lien d'aujourd'hui ; quand tu désignes l'autre lieu, ils
  courent en or vers lui, et une phrase dit ce que ce serait : « Si tu passes en ligne, l'appli devient la fenêtre
  de ton serveur. Le Pécule de cet ordinateur se met en pause […] et t'attend ici, intact. »
- **Rien ne bouge tant que tu n'as pas choisi.** Le Pécule ouvert le reste pendant que tu regardes : « Y rester »
  te ramène à l'écran où tu étais. Il ne s'arrête que si tu en choisis vraiment un autre — et si le serveur donné
  ne répond pas, l'appli s'en souvient quand même au prochain lancement.
- **La carte des réglages s'allège** (Réglages → Cet appareil → « Où sont tes données ») : deux pictogrammes, une
  phrase, le bouton. La question de « Effacer ce Pécule… » retrouve des phrases simples.
- **Corrigé au passage** : un cadre vide restait sous « Créer mon Pécule ici » au premier lancement ; et, après un
  changement de Pécule, l'appli ne relevait plus ses notifications jusqu'à sa réouverture.

Pour qui modifie le code : `montrer_le_choix`, `pecule_ouvert`, `revenir_au_pecule`, `choisir_ici`,
`choisir_en_ligne` (`bureau/src-tauri/src/main.rs`) ; le schéma est dans `demarrage/` (SVG, états `actuel`,
`projet`, `pause`, `repos` posés par `demarrage.js`, mouvement coupé si l'appareil réduit les animations) ; ses
légendes sont des textes de la coque (`nowHere`, `ifOnline`…). `Superviseur.voulu` remplace le témoin commun
`quitte` pour un arrêt demandé par la coque. Essais : fenêtre 101 contrôles, en ligne 45.


La présentation de bienvenue se ferme toujours. Aucune migration, aucun réglage nouveau.

- **« Passer » ne laisse plus personne devant un bouton grisé.** Vu deux fois sur une machine de contrôle, dans la
  fenêtre de l'appli pour Mac ouverte sur un Pécule en ligne — ces deux fois, la publication de la version s'est
  arrêtée là : après « Passer », la présentation restait à l'écran, bouton grisé. Le symptôme a été reproduit à
  l'identique dans la vraie fenêtre : un navigateur limite le nombre de changements d'adresse qu'une page fait sans
  se recharger (cent en dix secondes dans cette fenêtre), puis les refuse, et ce refus se perdait dans le fondu qui
  accompagne la sortie. Il ne s'y perd plus : la sortie se fait alors par un chargement de page, que cette limite ne
  concerne pas. Et, quelle que soit la raison, si la présentation est encore là trois secondes après « Passer »,
  elle s'en va de la même façon.
- **Ce qui n'est pas établi** : pourquoi le navigateur a refusé ces deux fois-là. Une sortie normale ne change
  d'adresse que trois fois ; aucune boucle n'a été trouvée dans le code. Les essais relèvent désormais ce que la
  page fait de son adresse jusqu'à la sortie, et le disent dans leur journal.

Pour qui modifie le code : `guardedChange` (`src/lib/passage.ts`) rend à l'appelant un changement d'écran qui lève
une erreur ; `passage(change, to)` (`src/client/passage.ts`) y va alors par `location.replace(to)` ; filet de trois
secondes dans `finish` (`pages/Onboarding.tsx`). Essais : `SPY` et `SPY_READ` (`bureau/essais/lib/coque.mjs`), et
dans `fenetre.mjs` un contrôle permanent — cent changements d'adresse d'affilée, le navigateur refuse le suivant, la
présentation se ferme quand même (98 contrôles).

## 1.74.1

Entretien de sécurité : le pilote de la base (`mysql2`) passe en 3.26.0, pour deux avis signalés par l'hébergeur le
jour de leur publication. Aucune migration, aucun réglage nouveau, rien à faire.

- **Ce que disent les avis** (GHSA-cc6q-ch5m-cffx, GHSA-mccj-fxgw-vqw2, gravité modérée). Sans TLS, quelqu'un placé
  entre Pécule et sa base pouvait se faire passer pour elle et obtenir son mot de passe. Il faut être sur le chemin
  entre les deux : avec une base sur la même machine que Pécule — hébergement mutualisé, archive, Docker, appli pour
  Mac —, personne n'y est.
- **Ce que change le pilote, et ce que Pécule en fait.** Avec MySQL 8, la première connexion après un redémarrage de
  la base demande au serveur sa clé publique ; le pilote ne la demande plus sans TLS, à moins d'un accord. Sans cet
  accord, un Pécule installé sur MySQL 8 aurait cessé de démarrer au premier redémarrage de sa base — et seulement ce
  jour-là. Pécule le donne donc, comme le pilote le faisait de lui-même : rien ne change pour une installation en
  service. MariaDB, la base de l'installation Docker, n'est pas concerné ; l'appli pour Mac joint la sienne par un
  socket, sans rien demander.
- **Une base sur une autre machine se joint en TLS** : `…/pecule?ssl={"rejectUnauthorized":true}` à la fin de
  `DATABASE_URL`. C'est TLS qui protège ce trajet ; `.env.example` et le guide le disent désormais.

Pour qui modifie le code : `DB_CONNECTION` (`src/lib/db-connection.ts`, où le choix est expliqué) est repris par le
serveur (`src/server/db.ts`) et par les scripts (`CONNEXION`, `scripts/lib/base.mjs`) ; un test compare les deux et
refuse une connexion ouverte par une adresse sans ce réglage. Paquet relu avant d'entrer (aucun script
d'installation, mêmes dépendances, rien de nouveau vers le réseau, les fichiers ou les processus). Essayé devant un
MySQL 8.4 et un MariaDB 11.8 jetables : le pilote seul refuse l'authentification complète sans l'accord
(`PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED`) et l'accepte avec ; le serveur construit démarre sur une base vide des deux
moteurs et la sonde des lectures y passe (318 appels de routes, 33 outils) ; TLS demandé par l'adresse fonctionne.


Réglages : « Notifications » et « Cet appareil » sont deux menus, et « Changer de Pécule… » dit clairement ce qu'il
garde, ce qu'il supprime et ce qu'il change. Aucune migration, aucun réglage nouveau.

- **Deux menus au lieu d'un.** « Notifications et appareil » mêlait deux sujets. « Notifications » garde le solde
  bas et les alertes de l'appareil ; « Cet appareil », rangé avec les données, porte l'ouverture instantanée et — dans
  l'appli pour Mac — « Où sont tes données ». Les anciens liens y mènent encore.
- **« Changer de Pécule… » se comprend d'un coup d'œil.** La question disait à la fois « rien n'est effacé » et « peut
  être effacé ». Elle tient maintenant en quatre lignes, selon d'où tu pars : ce qui se passe (le Pécule de
  l'ordinateur s'arrête, ou l'appli quitte ton serveur), ce qui est gardé (tout), ce qui est supprimé (rien), et ce
  que cela change pendant ce temps (plus de lecture des banques ni d'alertes pour un Pécule arrêté). Les réglages
  montrent ces mêmes lignes avant le geste.
- **« Effacer ce Pécule… »** suit la même forme : ce qui part à la corbeille, ce qui reste, et jusqu'à quand il peut
  être repris.

Pour qui modifie le code : groupe `appareil` dans `pages/Settings.tsx` (`MOVED_SECTIONS` garde valides les anciennes
adresses « notifications#hors-ligne » et « notifications#lieu ») ; les lignes des questions sont des textes de la
coque (`switchHere…`, `switchOnline…`, `erase…` dans `src/lib/desktop-texts.ts`), que `changer_de_pecule` et
`effacer_le_pecule` assemblent et que la carte des réglages reprend telles quelles. Essais : fenêtre 96 contrôles,
en ligne 43.

## 1.73.0

Appli pour Mac ouverte sur un Pécule en ligne : on y entre avec sa clé d'accès, en passant par le navigateur.
Aucune migration, aucun réglage nouveau. Il faut le serveur et l'appli en 1.73.0 : l'écran de connexion le propose
dès que l'appli est à jour.

- **« Se connecter avec le navigateur ».** La fenêtre d'une appli ne sait pas présenter une clé d'accès : macOS ne
  le permet que pour un domaine que l'appli a déclaré, ce que le serveur de chacun n'est pas. Le navigateur, lui,
  sait. Sur l'écran de connexion de l'appli, le bouton ouvre ton navigateur sur ton Pécule ; tu t'y connectes comme
  d'habitude — clé d'accès, Touch ID —, la page te dit qui est connecté et montre le même code court que l'appli,
  et « Ouvrir l'appli » te ramène dans l'appli, connecté. Un Pécule réglé pour n'accepter que les clés d'accès
  s'ouvre donc aussi dans l'appli ; plus besoin de choisir un mot de passe pour elle. Le mot de passe, si tu en as
  un, reste proposé.
- **Ce qui protège ce passage.** Le navigateur ne rend à l'appli qu'un code à usage unique, valable deux minutes,
  et ce code ne vaut rien sans une preuve que la fenêtre n'a jamais donnée à personne : une autre appli de
  l'ordinateur qui le recevrait n'en ferait rien. Un lien reçu d'ailleurs mène à la page d'accord, pas dans
  l'appli — et le code qu'il ferait créer partirait vers ton appli à toi, qui ne l'a pas demandé. Le code n'est
  créé que pour un membre connecté dans son navigateur, jamais en mode démo. Comme pour toute appli qui entre par
  le navigateur, la règle reste : n'accepte que la connexion que tu viens de lancer toi-même, avec le même code.

Pour qui modifie le code : règles pures dans `src/lib/window-login.ts` (défi, numéro de demande, code court) et
`src/lib/sha256.ts` (les empreintes se calculent sans `crypto.subtle`, absent hors d'un contexte sûr), avec leurs
essais ; `POST /api/auth/window/code` et `POST /api/auth/window/session` (`src/server/auth.ts`, codes gardés parmi
les défis, `auth_challenges`) ; page d'accord `pages/OpenApp.tsx` (`/ouvrir-appli`) ; dans la coque,
`connexion.rs` (schéma `pecule://` déclaré dans `Info.plist`, `entrer_par_le_navigateur`, `retour_du_navigateur`) ;
`shellAtLeast` (`src/lib/desktop.ts`) pour ne demander à la fenêtre que ce que sa version connaît. Essai
`bureau/essais/enligne.mjs` : 42 contrôles, dont les refus du serveur ; `--par-le-systeme` rejoue le retour par le
vrai schéma d'adresse, sur un Mac, et l'appli ouverte à froid par une telle adresse. Une relecture de sécurité
indépendante a fait corriger : l'appli qui tombait si une adresse à son schéma l'ouvrait avant que sa coque soit en
place, le retour qui n'était pas lié au serveur de la demande, la preuve qui s'écrivait au journal des
modifications, une attente sans fin côté écran. Limite connue, dite dans le code et l'architecture : un programme
déjà lancé sur l'ordinateur peut demander cet accord pour lui-même. La fabrication et les essais retirent leur appli
du registre de macOS (`forgetApp`) : sans cela, un paquet de travail répondait au schéma `pecule://` à la place de
l'appli installée.

## 1.72.0

Appli pour Mac : les notifications s'activent même si la question du Mac t'a échappé, « Changer de Pécule… » se
trouve aussi dans les réglages, et le Pécule de l'ordinateur peut être effacé. Aucune migration, aucun réglage
nouveau.

- **Notifications : l'écran suit ton Mac.** La question de macOS ne reste que quelques secondes en haut à droite
  de l'écran, et vaut un refus si elle reste sans réponse. L'accord donné juste après — dans le centre de
  notifications ou dans les réglages du Mac — n'était pas vu : l'écran restait sur « coupées », sans « Essai », tant
  que l'appli n'était pas rouverte. La fenêtre regarde désormais un moment ce que répond le Mac après la question,
  et chaque fois qu'elle revient au premier plan : dès que l'accord est là, l'activation se termine d'elle-même.
  Pendant la question, l'écran dit où regarder.
- **« Changer de Pécule… » dans les réglages.** Le geste n'était que dans le menu Pécule, en haut de l'écran.
  Il est aussi dans Réglages → Notifications et appareil → « Où sont tes données », qui dit où vit ce Pécule : sur
  cet ordinateur, ou sur quel serveur. Comme avant, il repose la question du premier lancement sans rien effacer.
- **Effacer le Pécule de l'ordinateur.** Sur cette question, sous « Reprendre le Pécule de cet ordinateur »,
  « Effacer ce Pécule… » met à la corbeille du Mac tout ce que ce Pécule garde sur l'ordinateur — base, réglages,
  sauvegardes gardées ici, journaux —, après une question qui dit ce qui part. Tant que la corbeille n'est pas
  vidée, il peut être repris ; un Pécule en ligne n'est jamais touché. C'est le geste à faire après être passé en
  ligne pour de bon, ou pour repartir de zéro.

Pour qui modifie le code : `veiller` (`bureau/src-tauri/src/notifications.rs`) et le retour de la fenêtre au
premier plan redisent à la page l'état des notifications ; `effacer_le_pecule` (`main.rs`), `mettre_de_cote`,
`en_marche` et `jeter` (`lieu.rs`, avec leurs essais — celui de la vraie corbeille ne se joue qu'à la main) ;
la page demande « Changer de Pécule… » par `shellAction("changer")`, et rien d'autre : l'effacement ne se demande
que sur l'écran de démarrage. En recette, la corbeille est un dossier de la recette. Essai `bureau/essais/fenetre.mjs` :
94 contrôles ; chaque geste y est refait jusqu'à ce que son effet se voie (`press`), une machine lente montrant un
bouton avant qu'il soit prêt. Sur une branche de contrôle « bureau/… », un essai qui échoue ne fait plus échouer le
flux « Appli de bureau » : les essais suivants sont joués, et le bilan se lit à sa dernière étape — plus de mail
d'échec pendant la mise au point d'un essai ; la publication d'une version, elle, s'arrête toujours au premier échec.

## 1.71.0

IA locale, suite : LM Studio essayé pour de vrai, et un serveur de modèles repéré de lui-même sur ta machine. Aucune
migration, aucun réglage nouveau ; rien ne change pour un foyer dont l'IA est Claude, OpenAI, OpenRouter, Mistral ou
Gemini. Pour un service en ligne joint par la fiche « Compatible OpenAI », une seule chose : sa liste ne propose plus
les modèles d'indexation.

- **Un serveur repéré sur ta machine.** Tant qu'aucune IA n'est branchée, quand Ollama ou LM Studio répond à son
  port habituel sur la machine où Pécule tourne, le bloc « Intelligence artificielle » des réglages — et l'étape
  « Brancher une IA » de la présentation de bienvenue, qui le montre — propose sa fiche toute prête : « Préparer sa
  fiche » y pose son adresse et lit ses modèles ; il reste à le tester et à le choisir. Rien n'est réglé à ta place,
  et une fiche déjà entamée — une adresse, une clé — n'est pas touchée. Pécule cherche avec l'appli pour Mac, dans
  Docker, ou quand il est servi à une adresse de la machine ou du réseau local ; installé sans Docker à une adresse
  publique, il ne cherche pas : chez un hébergeur mutualisé, « localhost » est une machine partagée avec d'autres. Il sait qu'un
  serveur répond, pas à qui il est : sur une machine que d'autres utilisent, assure-toi que c'est le tien.
- **LM Studio, essayé pour de vrai** (0.4.29, avec Qwen 3.5) : l'assistant, la lecture des factures et des documents
  et les photos fonctionnent par la fiche « Compatible OpenAI ». Trois défauts que sa documentation ne laissait pas
  voir sont corrigés :
  - LM Studio charge un modèle avec 8 192 jetons de fenêtre tant qu'on ne la règle pas, et annonce le refus au milieu
    de sa réponse : l'assistant rendait son erreur brute, en anglais. Il dit maintenant ce qui manque et où le régler
    (« Context Length » au chargement du modèle : 40 000 jetons au moins) ;
  - la liste des modèles proposait son modèle d'indexation, fourni d'office, comme modèle de conversation ; elle ne le
    propose plus, pas plus que celui d'un autre serveur compatible ;
  - elle dit maintenant, pour LM Studio, quels modèles lisent les images et sont entraînés à appeler des outils, leur
    taille, et la fenêtre avec laquelle un modèle est chargé — « Tester » prévient quand elle est trop petite.
- **Un modèle relayé en ligne se dit.** Un modèle « cloud » d'Ollama figure dans sa liste comme les autres, alors
  que le serveur ne fait que le relayer vers ollama.com : la liste le marque « relayé en ligne » et « Tester » le
  rappelle (d'après la documentation d'Ollama ; non essayé avec un vrai modèle de ce genre).
- **Guide et manuel** : comment régler la fenêtre de LM Studio, et ce que fait le repérage.

Relevé avec LM Studio sur un ordinateur portable de 24 Go de mémoire : 65 secondes avant le premier mot d'une
première question, 6 secondes pour la suivante ; lectures de 3 à 16 secondes. Il comprend la demande d'arrêt de la
réflexion que Pécule envoie depuis la 1.69.0 (moins d'une seconde pour une réponse courte, contre 16 à 27).

Ce qui n'a pas été essayé : vLLM, un modèle plus gros que 4 milliards de paramètres, et le repérage par un Pécule
installé dans Docker — seule a été vérifiée, depuis un conteneur, l'adresse à laquelle il joint la machine.

Pour qui modifie le code : un serveur repérable est une ligne de `LOCAL_SERVERS` (`src/lib/ai-providers.ts`) et la
question qui le reconnaît dans `findLocalServers` (`src/server/ai-wires.ts`) — une adresse écrite dans le code, une
réponse dont la forme est contrôlée ; `seeksLocalServers` dit où Pécule cherche, `GET /api/ai/local` (administrateur,
fermé en démo) rend ce qu'il trouve. Une erreur annoncée au milieu d'une réponse (`WireError`) par un serveur
compatible local est maintenant lue comme un refus quand elle tient au réglage (`midStream`) ; ailleurs, elle reste
une panne, reprise une fois. `lmStudioModels` lit l'API propre de LM Studio (« /api/v1/models ») pour
compléter la liste d'un serveur compatible local.

## 1.70.1

La présentation de bienvenue ne reste plus bloquée, et l'appli pour Mac ouverte sur un Pécule en ligne est publiée.
Aucune migration, aucun réglage nouveau.

- **« Passer » passe toujours.** En quittant la présentation de bienvenue (ou l'écran de connexion), Pécule change
  d'écran dans un fondu que le navigateur lance au prochain dessin de la fenêtre. Si le fondu ne démarre pas, le
  changement n'arrivait pas : la présentation restait à l'écran, bouton grisé — vu une fois sur une machine de
  contrôle, pas reproduit ailleurs. Le changement d'écran n'attend plus le fondu : sans lui au bout de 0,4 s, il se
  fait quand même.
- **L'appli pour Mac ouverte sur un Pécule en ligne** (voir 1.70.0) est publiée avec cette version.

Pour qui modifie le code : `guardedChange` (`src/lib/passage.ts`, avec ses essais), utilisé par `passage`
(`src/client/passage.ts`), qui change aussi d'écran sans fondu dans un document masqué. L'essai
`bureau/essais/enligne.mjs` touche « Passer » ou « Fermer », le bouton changeant de nom une fois la présentation vue.

## 1.70.0

Non publiée : sa fabrication s'est arrêtée sur le défaut corrigé en 1.70.1, qui en reprend tout le contenu.

Appli pour Mac : elle s'ouvre aussi sur un Pécule en ligne. Aucune migration, aucun réglage nouveau.

- **« Où vivront tes données ? »** Au premier lancement, l'appli pose la question, et ne lance rien avant la réponse.
  « Sur cet ordinateur » : Pécule et sa base tournent sur le Mac, comme jusqu'ici. « Mon Pécule en ligne » : tu
  donnes l'adresse d'un Pécule déjà installé sur un serveur, et l'appli en devient la fenêtre. Tes données restent
  sur ce serveur : rien n'est copié ni gardé sur l'ordinateur, et il n'y a aucune synchronisation entre les deux.
  Qui a déjà son Pécule sur le Mac ne voit pas la question : l'appli s'ouvre dessus comme avant.
- **Toujours dit.** Le titre de la fenêtre dit où sont les données : « sur cet ordinateur », ou le nom du serveur.
  Le menu Pécule → « Changer de Pécule… » repose la question sans rien effacer.
- **En ligne, par mot de passe.** La fenêtre d'une appli ne sait pas présenter une clé d'accès : on entre par son mot
  de passe, à choisir d'abord depuis un navigateur si l'on n'en a pas. L'adresse est en https — le http n'est admis
  que pour un serveur de la maison. Un serveur qui ne répond pas, ou qui n'est pas un Pécule, est dit, et la question
  revient.
- **La fenêtre garde ses réglages** en ligne aussi : taille de l'affichage, icône du Dock, notifications de
  l'ordinateur.

Pour qui modifie le code : règles pures dans `bureau/src-tauri/src/lieu.rs` (adresse admise, choix gardé dans
`fenetre.json`, reconnaissance d'un Pécule à sa route de santé) ; la fenêtre s'annonce au serveur (`PeculeBureau/x.y.z`,
`isShellAgent`, `src/lib/desktop.ts`), d'où `shell` dans `/auth/me` et `/auth/access`, l'empêchement « fenetre » de
la clé d'accès (`src/lib/passkey-check.ts`) et le lien de la banque emballé ; le superviseur accepte un dossier de
données qui ne porte que ce que la fenêtre y garde (`foreignEntries`) ; essai `bureau/essais/enligne.mjs`, joué
aussi par le flux « Appli de bureau ».

## 1.69.0

IA locale : un modèle servi chez soi (Ollama, llama.cpp, LM Studio) est mieux pris en charge. Aucune migration, aucun
réglage nouveau ; rien ne change pour un foyer dont l'IA est Claude. Pour un autre fournisseur en ligne, deux
choses seulement : une image PNG à fond transparent lui part aplatie sur du blanc, et une demande qu'il dit trop
longue est rejouée une fois sans le plafond de réponse que Pécule lui donne — pour cette demande seulement.

Les deux fiches existaient déjà (« Ollama » et « Compatible OpenAI ») ; cette version corrige ce que des essais
réels ont montré le 30 novembre 2026, avec Qwen 3.5, Gemma 4 et Gemma 3 servis par Ollama 0.40 et par `llama-server`.

- **Rien n'est compté pour un modèle servi chez soi.** Une question posée à un serveur de la machine ou du réseau
  local par la fiche « Compatible OpenAI » était comptée au tarif estimé d'un modèle en ligne (0,15 € la question,
  relevé sur `llama-server`), et ce coût fictif entamait le plafond du mois, jusqu'à mettre l'IA en pause. Ses appels
  sont maintenant notés pour zéro, comme ceux d'Ollama. Un service en ligne joint par la même fiche garde son tarif.
  Pécule reconnaît un serveur local à son adresse (en http, ou sous un nom du réseau local), et le foyer garde le
  dernier mot : dans Réglages → Coût de l'IA, « Modifier » donne un tarif à un modèle compté pour zéro — pour un
  relais installé chez soi vers un service payant, qui serait sinon compté pour rien — et un tarif de zéro à un
  serveur de la maison joint en https par un nom public, que Pécule prend pour un service en ligne. Chaque ligne a
  son tarif : celui qui aurait été saisi sous le seul nom d'un modèle, avant cette version, ne suit pas sa ligne
  « local/… » — à ressaisir pour un relais vers un service payant.
- **Les lectures ne font plus réfléchir le modèle.** Pour un serveur local de la fiche « Compatible OpenAI », la
  réflexion du modèle est coupée pour lire une facture, ranger un document ou classer des opérations, comme elle
  l'était déjà avec Ollama : relevé sur `llama-server`, une réponse de cinq mots demandait de deux à cinq minutes
  de réflexion (111 secondes à un essai ; 302 à un autre, coupée à son plafond sans avoir répondu), contre une
  seconde sans elle. Le bouton « Tester » ne fait plus réfléchir un modèle local non plus (25 à 54 secondes, puis
  moins d'une).
- **Une image à fond transparent est lue.** Un serveur de modèles voit noir le fond transparent d'une image PNG : un
  texte sombre y disparaît, et le modèle inventait alors une facture entière. L'image part désormais aplatie sur du
  blanc chez tout fournisseur autre que Claude ; le fichier gardé dans Pécule reste celui que tu as déposé. Une
  image entrelacée, ou plus grande qu'une capture d'écran 5K, part comme avant, tout comme une image GIF ou WebP.
- **Une fenêtre de contexte trop petite se dit.** LM Studio et llama.cpp chargent un modèle avec quelques milliers de
  jetons tant qu'on ne règle pas sa fenêtre, quand les consignes et les outils de l'assistant en prennent près de
  30 000. Avec un serveur local, l'assistant répond maintenant ce qui manque et où le régler, au lieu de l'erreur
  du serveur ; la liste des modèles montre la fenêtre chargée quand le serveur la dit (llama.cpp, vLLM), et « Tester »
  prévient sous 40 000 jetons.
- **Pas de titre court avec un modèle servi chez soi.** Une conversation y garde sa première question pour titre. Le
  titre se demandait en tâche de fond, juste après la réponse : un serveur local ne fait le plus souvent qu'une chose
  à la fois, la question suivante attendait derrière lui, et le moteur d'Ollama pour Mac en perdait ce qu'il gardait
  de la conversation (relevé : 48 secondes avant le premier mot de la question suivante, au lieu de 10).
- **Manuel et guide.** Nouvel article « Faire tourner l'IA chez toi » ; le guide d'installation dit comment brancher
  LM Studio et llama.cpp, et à quoi s'attendre — de 30 à 70 secondes avant le premier mot d'un petit modèle,
  quelques secondes ensuite et pour chaque lecture.

Les durées viennent d'une seule machine (un ordinateur portable de 24 Go de mémoire) : elles donnent un ordre de
grandeur. Ce qui n'a pas été essayé : LM Studio et vLLM (leur prise en charge vient de leur documentation), et un
modèle plus gros que 4 milliards de paramètres. Un petit modèle se trompe plus souvent que Claude — un total mal lu, une action
proposée sans raison : rien n'est écrit sans confirmation.

Pour qui modifie le code : un serveur de modèles local se reconnaît à son adresse (`servedLocally`,
`src/lib/ai-providers.ts`), jamais à un nom de fournisseur ; `usageModel` marque ses appels « local/… », et
`priceOf` fait passer un tarif saisi devant ; `withoutThinking` (`src/lib/ai-wire.ts`) dit quelles demandes se
passent de réflexion, et le dialecte « local » de Chat Completions — « generic » reste celui d'un service en ligne,
inchangé — l'écrit des deux façons qu'entendent les serveurs (`reasoning_effort` à « none »,
`chat_template_kwargs`), retirées à la volée par `chatHeal` si l'un d'eux les refuse ; `src/server/png.ts` aplatit
un PNG sans dépendance, sur place et sans figer le serveur ; `chatTooLong` reconnaît le refus d'une fenêtre trop
petite.

## 1.68.0

Appli pour Mac : les notifications arrivent. Aucune migration, aucun réglage nouveau ; rien ne change pour un Pécule
installé sur un serveur.

- **Notifications sur cet ordinateur.** Réglages → Notifications et appareil → « Activer sur cet ordinateur » : le
  Mac demande une fois son accord, puis les alertes de Pécule (opérations à classer, prélèvement nouveau ou
  inhabituel, solde bas, loyer non reçu, échéances, garanties, enveloppes, résumé de la semaine) s'affichent par
  son centre de notifications. Un clic ouvre l'écran concerné. Les types d'alerte se choisissent comme sur un
  téléphone, et « Essai » en envoie une tout de suite.
- **Tant que l'appli tourne.** Elles arrivent fenêtre fermée comprise — l'appli reste dans le Dock. Une fois
  l'appli quittée, plus rien n'arrive : réveiller une appli fermée passe par le service de notifications d'Apple,
  réservé aux applis de son programme payant.
- **Refusées ?** Une question du Mac restée sans réponse vaut un refus : l'écran le dit et ouvre les réglages du
  Mac, où elles se rétablissent.

Pour qui modifie le code : la fenêtre embarquée ne reçoit pas les notifications web. L'appli s'inscrit comme un
appareil du membre, sous une adresse à elle (`pecule-bureau://…`, `src/lib/desktop-push.ts`) ; le serveur garde pour
elle une courte file (`src/server/notify.ts`, routes `POST /api/push/desktop/subscribe` et `GET /api/push/desktop`),
que la coque fait relever chaque minute par la page elle-même, puis affiche par le centre de notifications du système
(`bureau/src-tauri/src/notifications.rs`). La recette de la fenêtre repart désormais d'un magasin de données neuf :
à force de recettes sans personne devant l'écran, WebKit y voyait un pisteur et effaçait ce que la page garde.

## 1.67.3

Entretien : douze paquets et l'image de base de Docker sont mis à jour. Rien ne change à l'usage. Aucune migration,
aucun réglage nouveau.

- **Les briques de Pécule à jour.** Le client de l'IA (`@anthropic-ai/sdk` 1.11 → 1.14), le lecteur de PDF (`unpdf`
  2.2.1 → 2.2.3), et côté écran les requêtes (`@tanstack/react-query` 5.108.4), les icônes (`lucide-react` 1.82), les
  adresses (`react-router` 8.5.3), les graphiques (`recharts` 3.11.2) ; pour construire et essayer : `vite` 8.4,
  `vitest` 5.1.2 et les types de Node et de React.
- **L'image Docker repart de la dernière image officielle de Node 24** (correctifs du système de base).
- **Ce qui a été comparé avant et après** : les réponses de l'IA en flux (140 passages rejoués devant un faux
  fournisseur, clients direct et Foundry), le texte tiré des PDF, les réponses du serveur et les écrans. Seule
  différence visible : l'icône « Retraite » du menu, légèrement redessinée par sa bibliothèque.

## 1.67.2

Sécurité : le pilote de la base de données passe à sa version corrigée. Aucune migration, aucun réglage nouveau.

- **Une faille du pilote MySQL corrigée.** Le pilote par lequel Pécule parle à sa base (`mysql2`) protégeait mal les
  valeurs d'une requête quand le serveur de base de données tourne dans un mode particulier, `NO_BACKSLASH_ESCAPES` :
  une valeur bien choisie pouvait alors se faire passer pour du SQL (avis GHSA-f763-mv98-7rv9, gravité haute). Pécule
  ne demande jamais ce mode, et ni MySQL ni MariaDB ne l'activent d'origine : une installation n'est exposée que si
  celui qui l'héberge l'a réglé sur son serveur de base. Le pilote passe de la 3.24.6 à la 3.25.0, qui corrige le
  défaut dans tous les cas. À installer sans attendre si ta base tourne dans ce mode ; sans urgence sinon.

## 1.67.1

Assistant : « ce qui revient chaque mois » ne dit plus à tort qu'une charge est déjà au budget. Aucune migration,
aucun réglage nouveau.

- **Un rapprochement plus sûr.** Pour dire qu'une charge qui revient est déjà inscrite au budget, l'assistant la
  rapprochait de l'engagement au montant le plus proche, à 15 % près. Dans un budget bien rempli, un montant
  seulement voisin tombait parfois sur l'engagement d'à côté : la charge passait pour inscrite, et n'était pas
  proposée. Il faut maintenant la même catégorie pour tolérer cet écart ; d'une catégorie à l'autre, seul le même
  montant compte. Les paires de même catégorie sont servies d'abord.
- Une charge sans ligne correspondante n'est pas forcément absente du budget — elle peut y figurer sous un autre
  montant : l'assistant a pour consigne de le vérifier avant de proposer un doublon.

## 1.67.0

Premiers pas : l'assistant accompagne celui qui découvre Pécule — une question depuis la présentation de bienvenue
ou le guide de la banque, un premier bilan quand les comptes arrivent, et ses papiers à déposer dès le départ. La
présentation, elle, ne dépend toujours pas de l'IA. Aucune migration, aucun réglage nouveau.

- **Une question depuis l'étape où tu es.** Quand le foyer a une IA branchée, « Une question ? », en haut de chaque
  étape de la présentation de bienvenue, ouvre l'assistant par-dessus elle : il sait de quelle étape tu parles, tu le
  refermes et tu es toujours au même endroit. Sous le guide « Relier ta banque » — dans la présentation comme dans
  Réglages → Comptes et connexions —, « Demande à l'assistant » joint l'étape ouverte à ta question, et le serveur
  lui dit ce que Pécule sait lire de la liaison : la clé est-elle là, l'application est-elle active, quel accord a
  été donné. Il part de ces faits au lieu de réciter le guide.
- **Faire le point avec l'assistant.** Les premiers comptes d'un nouveau membre arrivés, l'accueil et le tableau de
  bord proposent un premier bilan : tes revenus réguliers, ce qui revient chaque mois avec son total, ce qui reste à
  classer, puis deux ou trois suites à choisir — classer, inscrire au budget ce qui n'y est pas, poser une alerte de
  solde bas. La carte écrit la demande dans le champ de l'assistant, c'est toi qui l'envoies ; elle ne s'affiche
  qu'une fois, et pas dans un foyer installé avant cette version. « Faire le point sur mes comptes » reste dans les
  actions de l'assistant, pour tout le monde.
- **Ce qui revient chaque mois.** L'assistant sait maintenant répondre à « quels sont mes abonnements ? » ou
  « quelles sont mes charges fixes ? » : il lit les séries que Pécule reconnaît déjà pour prévoir les soldes
  (prélèvements, abonnements par carte, loyer, salaire) et dit lesquelles sont déjà au budget. Il faut trois mois
  d'historique.
- **Déposer mes papiers, dès la présentation.** L'étape « Tes comptes » a une quatrième voie : relevés de compte en
  PDF, bulletins de paie, avis d'impôt. Les papiers se lisent avec une IA : si le foyer n'en a pas, l'étape
  « Brancher une IA » dit d'abord ce qu'elle ouvre, ce qu'elle coûte et ce qui part chez le fournisseur, puis montre
  le réglage de Réglages → Comptes et connexions, sans quitter la présentation ; « Plus tard » passe à la suite. La
  fin de la présentation mène alors au coffre. Sur l'accueil, « Bien démarrer » propose de même « Déposer tes
  papiers » quand une IA est branchée.
- **Jamais de clé dans une conversation.** Une question à l'assistant part chez le fournisseur d'IA et reste écrite
  dans la conversation. Un message qui contient une clé privée ou une clé d'API est maintenant refusé : ni envoyé,
  ni enregistré — l'écran le dit avant l'envoi, le serveur fait foi. L'assistant a aussi pour consigne de ne
  demander ni clé, ni mot de passe, ni code, et de renvoyer à l'écran qui les garde chiffrés.

Ce que cela coûte : rien de plus tant que tu ne poses pas de question. Un premier bilan est une conversation
ordinaire, comptée avec l'assistant.

Pour qui héberge : aucune migration. Le premier bilan se note par membre dans `app_kv`, comme la présentation de
bienvenue ; le serveur MCP offre un outil de plus, `get_recurring` (soixante-treize). Une question posée depuis le
guide de la banque interroge Enable Banking sur l'état de l'application, comme le fait l'écran ; s'il tarde, la
réponse part sans attendre.

## 1.66.0

Assistant : une conversation se retrouve d'un coup d'œil dans l'historique — titre court, début de la dernière
réponse, recherche qui montre où elle a trouvé, lignes à glisser sur téléphone. Une migration (une colonne), aucun
réglage nouveau.

- **Des titres courts.** Une conversation portait sa première question, entière. Quand cette question est longue,
  l'assistant en tire maintenant un titre de quelques mots, après sa première réponse. Le titre que tu donnes toi-même
  (« Renommer ») l'emporte toujours ; le vider rend le titre d'origine. Une question déjà courte reste son propre
  titre.
- **Les conversations d'avant aussi.** À l'ouverture de l'historique, celles qui ont une longue question reçoivent
  leur titre, une à une, les plus récentes d'abord ; la liste se met à jour à mesure.
- **Le début de la dernière réponse** se lit sous chaque titre.
- **La recherche montre où elle a trouvé** : le passage, ses mots surlignés — dans le titre aussi.
- **Sur téléphone, une ligne se glisse** comme une opération : vers la gauche pour l'épingler ou la supprimer
  (glissée jusqu'au bout, elle est épinglée), appui long pour ses actions. Le bouton « ⋯ » reste là.

Ce que cela coûte : un appel à l'IA par conversation à longue question — sa question et le début de la réponse,
quelques centaines de jetons —, compté avec l'assistant sous « Titres des conversations » (Réglages → Coût de l'IA).
Il attend avec les lectures de fond quand le plafond du mois est atteint ; s'il échoue, la question reste le titre.

Pour qui héberge : la migration `0044_titre_conversation` ajoute la colonne `assistant_threads.auto_title` ; elle
s'applique au démarrage, après la sauvegarde habituelle. Sans fournisseur d'IA, rien ne change.

## 1.65.0

Assistant : la liste des conversations se lit mieux sur téléphone, et un titre n'y passe plus sous les icônes.
Aucune migration, aucun réglage nouveau.

- **Correctif** : sur téléphone, le titre d'une conversation empiétait sur l'étoile. Chaque ligne portait quatre
  icônes (épingler, renommer, exporter, supprimer) et ne leur réservait que la place de trois.
- **Un seul bouton par ligne.** Sur un écran tactile, ces quatre actions sont réunies derrière « ⋯ » : la feuille
  qui s'ouvre les donne en toutes lettres, sous le titre entier de la conversation. Le titre prend ainsi presque
  toute la largeur de la ligne. Sur ordinateur, rien ne change : la barre d'icônes paraît au survol.
- **Une liste à la taille du téléphone.** Une carte par période (« Épinglées », « Aujourd'hui », « Hier »…), des
  titres plus grands, et une recherche et un renommage qui ne font plus zoomer l'iPhone quand on touche leur champ.

## 1.64.0

Assistant, sur téléphone : « Nouvelle » et « Historique » restent à portée de doigt au bas d'une longue
conversation. Aucune migration, aucun réglage nouveau.

- **Sans remonter.** L'assistant rouvre au bas de la conversation en cours, et ses deux boutons étaient tout en
  haut, à côté du titre : pour en commencer une autre, il fallait remonter toute la conversation. Ils sont
  maintenant sur une rangée qui reste sous la barre du haut pendant le défilement, comme le choix du mois sur
  l'écran Mois.
- **Chaque écran s'ouvre sur son début.** « Nouvelle » montre l'accueil depuis le haut, et la liste des
  conversations s'ouvre sur les plus récentes, d'où qu'on l'appelle. « Retour à la conversation » rend la
  conversation où on l'avait laissée : au bas, ou au passage qu'on relisait. Il en va de même sur ordinateur, dans le
  panneau et en plein écran.

## 1.63.0

Après une sauvegarde restaurée ailleurs, Pécule dit quoi reconnecter ; l'appli pour Mac se met à jour d'un bouton.
Aucune migration, aucun réglage nouveau.

- **« À reconnecter ».** Les clés enregistrées dans Pécule (banque, IA, voix, cours, stockage des sauvegardes,
  comptes crypto) sont chiffrées par le secret de l'installation : une sauvegarde les emporte fermées, et une autre
  installation ne les ouvre pas — c'est voulu, une archive ne livre aucune clé. Jusque-là, la fin de la restauration
  le disait d'une ligne, sans les comptes crypto, puis plus rien : la banque gardait l'air reliée. Pécule le
  rappelle maintenant à l'ouverture (accueil et tableau de bord, « Plus tard » le range sur l'appareil) et en tête
  de Réglages → Comptes et connexions, service par service, avec le chemin où redonner chaque clé ; la liste
  raccourcit d'elle-même. L'administrateur voit les clés du foyer et les siennes, chaque membre les siennes
  seulement. Les comptes, l'historique et les accords donnés aux banques, eux, sont dans la sauvegarde.
- **« Mettre à jour », dans l'appli pour Mac.** Réglages → Suivi technique : à côté de « Vérifier maintenant », un
  bouton installe la version publiée — l'appli la télécharge, vérifie sa signature et se rouvre, comme par le menu
  Pécule. Sur un serveur, rien ne change : Pécule ne s'installe jamais lui-même une mise à jour, il affiche la
  commande de l'installation.
- **La notice de l'archive** dit ce qu'il en est des clés (dans la base, fermées par un secret qui n'est pas dans
  l'archive).

Pour qui modifie le code : `node scripts/garde-fou.mjs --hook` pose aussi, avant chaque `git push`, un contrôle qui
rejoue dans une copie neuve le commit qui part sur `main` (`scripts/avant-envoi.mjs` : `pnpm lint` et `pnpm test`,
une dizaine de secondes) — un fichier resté hors du commit, ou un changement arrivé entre-temps, ne passait les
contrôles que dans le dossier de travail. Règles pures de la liste dans `src/lib/reconnect.ts`, lecture dans
`src/server/reconnect.ts`, route `GET /api/reconnect` ; l'écran demande la mise à jour à sa fenêtre par
`pecule-action://maj`.

## 1.62.1

Patrimoine : l'écran ne tombe plus en panne sur téléphone quand la courbe change de forme. Aucune migration, aucun
réglage nouveau.

- **Correctif** : sur téléphone, après avoir fait glisser le doigt sur la courbe d'évolution, passer de « Net » à
  « Par poche » affichait « Cet écran n'a pas pu s'afficher ». L'infobulle de la courbe y reste ouverte une fois le
  doigt levé — il n'y a pas de souris pour la quitter — et, au changement de forme, elle était dessinée une fois avec
  la série du net, qui n'est pas une poche et n'a donc ni libellé ni couleur. Elle ne détaille plus que les poches,
  et se met à jour d'elle-même sur la date qu'elle montrait.

## 1.62.0

Catégories : une mise à jour apporte d'elle-même au référentiel du foyer ce que Pécule a gagné. Plus rien à accepter
ligne par ligne : c'est le but d'une mise à jour que d'être plus juste pour tout le monde. Aucune migration, aucun
réglage nouveau.

- **Le référentiel se met à jour seul.** Au démarrage qui suit la mise à jour, un foyer déjà installé reçoit les
  catégories ajoutées depuis son installation (carburant, crédit auto, tabac, alcool, jeux d'argent, crédits à la
  consommation, travaux, pension alimentaire, allocations, pensions, autres revenus), chacune à sa place dans son
  poste, avec ses règles de classement. Les opérations que ces règles reconnaissent les rejoignent, si elles
  n'avaient pas de catégorie ou si une règle de départ les avait rangées ailleurs : un plein classé en
  « Transports/déplacements » passe en carburant.
- **Les noms revus aussi.** « Santé », « Mutuelle / Prévoyance », « Péages / Recharge électrique » et les accents
  retrouvés remplacent les noms d'avant.
- **Ce que le foyer a fait reste.** Un nom qu'il a changé, une règle qu'il a reprise à son compte, une catégorie
  qu'il a créée sous le même nom, un classement fait à la main, par une facture ou par une de ses règles : rien de
  cela ne bouge.
- **Dit après coup.** Réglages → Classement → Catégories dit ce que la dernière mise à jour a changé : catégories
  ajoutées, noms revus, nombre d'opérations reclassées. Les blocs « Catégories proposées » et « Noms revus » des
  versions 1.56.0 et 1.58.0 disparaissent : ce qui y attendait encore est appliqué.
- **La démo** porte le référentiel de départ entier.

Pour qui héberge : rien à faire. Au premier démarrage, le journal du serveur dit ce qui a été appliqué
(« [départ] référentiel mis à jour : … ») ; un échec n'empêche pas le service d'ouvrir et laisse une alerte dans
Suivi technique.

Pour qui modifie le code : `updateStarter` (`src/server/starter.ts`) tourne au démarrage, sous verrou, et se
reprend sans dégât après un démarrage coupé ; ses règles pures sont dans `src/lib/starter-update.ts` (ancien
`starter-proposals.ts`). `GET /api/categories/update` rend ce que la dernière mise à jour a changé ; les routes
`/api/categories/proposals` et `/api/categories/renames` sont retirées. Le détail des opérations déplacées est gardé
par libellé dans `app_kv` (« depart:journal »).

## 1.61.0

Mode vocal : qui écoute et qui parle se choisit, à part du fournisseur d'IA. Aucune migration, aucun réglage
nouveau : une installation qui avait le mode vocal le garde tel quel.

- **Un bloc « Voix ».** Dans le mode vocal, trois rôles se partagent le travail : écouter ta question, y réfléchir,
  dire la réponse. Réfléchir revient au fournisseur d'IA ; écouter et parler reviennent à un service vocal, qui a
  maintenant son bloc dans Réglages → Comptes et connexions, à côté d'« Intelligence artificielle ». Il dit qui
  écoute et qui parle, ou pourquoi le mode vocal est coupé.
- **Quatre services vocaux.** Microsoft Foundry (ce que Pécule a toujours fait), OpenRouter, Mistral, et
  « Compatible OpenAI » : un serveur de transcription et de voix installé chez toi, pour que rien ne parte chez un
  fournisseur. Les trois premiers prennent la clé déjà saisie dans « Intelligence artificielle » ; le dernier a son
  adresse à lui.
- **Rien ne bouge sans toi.** Tant que personne n'a choisi, c'est la ressource Microsoft Foundry qui écoute et parle
  si elle est réglée, comme avant. Un autre service ne sert que choisi par son nom (« Utiliser ce service ») :
  changer de fournisseur d'IA n'envoie jamais ce que tu dis au micro ailleurs. Quand le mode vocal est coupé et que
  ton fournisseur d'IA sait aussi écouter et parler (OpenRouter, Mistral), le bloc te le propose.
- **Essayé avant d'être choisi.** « Tester » fait dire une phrase au service, puis la lui fait réécouter : tu lis ce
  qu'il a compris. Le service qui écoute et parle n'est choisi ou modifié que si cet essai réussit ; s'il lui manque
  un réglage, rien n'est enregistré non plus. Quand un essai échoue, l'écran dit ce que le service a répondu.
- **Couper le mode vocal.** « Ne plus l'utiliser », dans la fiche du service qui écoute et parle, coupe le mode
  vocal : plus rien ne part, et aucun autre service ne prend la suite de lui-même. « Utiliser ce service » le
  rétablit.
- **Les voix viennent du service.** Chaque appareil choisit sa voix parmi celles du service, dans sa langue
  (Réglages → Assistant). Une voix choisie avant reste, tant que le service la propose.
- **Pour l'administrateur.** Quand le mode vocal n'est pas réglé, l'assistant le lui dit par un bouton qui mène au
  bloc « Voix », et Réglages → Assistant explique ce qui manque. Le déploiement de transcription de Foundry se
  règle à l'écran (AI_STT_DEPLOYMENT reste sa valeur de départ).

Pour celui qui héberge :

- **Serveur de voix local.** « Compatible OpenAI » parle les deux API audio d'OpenAI (`…/audio/transcriptions`,
  `…/audio/speech`). Son adresse suit la règle des serveurs de modèles : en http, seulement sur la machine ou le
  réseau local ; aucune redirection suivie. Rien n'est compté pour lui dans le coût de l'IA.
- **Clé remplacée, voix réessayée.** Remplacer dans « Intelligence artificielle » la clé (ou la ressource) dont le
  service vocal se sert le fait réessayer avec elle : s'il répondait et ne répond plus, l'écran le dit aussitôt.
  L'enregistrement n'est pas empêché — l'assistant passe d'abord.
- **Ce qui ne change pas pour Foundry.** Un `AI_STT_DEPLOYMENT` vide coupe toujours la voix par Foundry, tant
  qu'aucun déploiement n'est saisi à l'écran. Ses demandes partent comme avant : par le mandataire de l'hébergement
  s'il en a un, vers une ressource derrière un point d'accès privé aussi.
- **Où partent la clé et le son.** Aucune redirection n'est suivie, pour aucun service. Un serveur de voix à soi est
  joint à l'adresse qui vient d'être contrôlée, pas à celle qu'une seconde résolution du nom donnerait.
- **Quand le nom d'un fournisseur mène à une adresse privée.** Un fournisseur d'IA dont l'adresse est écrite dans
  Pécule (OpenAI, OpenRouter, Mistral, Gemini) n'est plus refusé pour cela : personne n'a saisi cette adresse, il
  n'y a rien à sonder. Une adresse saisie reste contrôlée comme avant.
- **Après une restauration sur un autre serveur**, la clé d'un serveur de voix fait partie des clés annoncées « à
  refaire » quand le secret du serveur a changé ; tant qu'elle n'est pas ressaisie ou retirée, ce service ne sert pas.
- **Coût.** Foundry est compté comme avant. OpenRouter rend le coût de chaque transcription, noté tel quel ; ses
  lectures, et la voix de Mistral, sont estimées — la facture du service fait foi.
- **OpenAI et Ollama n'y sont pas.** OpenAI retire ses modèles de lecture à voix haute le 6 janvier 2027, au profit
  d'une API d'un autre fonctionnement ; Ollama ne transcrit pas, et sa seule voix parle anglais.
- **Ce qui est essayé, et ce qui ne l'est pas.** Microsoft Foundry l'a été pour de vrai, par le nouveau chemin, et
  « Compatible OpenAI » contre un vrai serveur de voix local (Whisper et Kokoro). OpenRouter et Mistral ne l'ont été
  que contre de faux serveurs aux formes de leur documentation, et sur les vrais catalogues publics d'OpenRouter :
  aucune clé valide n'était disponible. Leur premier usage réel passe de toute façon par l'essai du bloc « Voix ».

## 1.60.1

Crypto : un compte Bitfinex se relie aussi avec une clé qui a déjà servi ailleurs. Aucune migration, aucun réglage
nouveau.

- **Correctif** : relier un compte Bitfinex échouait sur « Lecture impossible pour le moment (Bitfinex : nonce:
  small). Réessaie dans quelques minutes. » dès que la clé avait déjà servi à un autre programme — et réessayer n'y
  changeait rien. Bitfinex veut, pour une même clé, un numéro d'ordre toujours plus grand ; ses propres bibliothèques
  le comptent en microsecondes, Pécule le comptait en millisecondes, et arrivait donc toujours trop petit. Il le
  compte désormais comme elles.
- Si Bitfinex refuse encore le numéro d'ordre — un autre programme se sert de la clé et compte plus loin que
  l'heure —, Pécule le dit en clair et demande une clé pour lui seul, au lieu de proposer d'attendre.

## 1.60.0

IA : Mistral et Google Gemini rejoignent les fournisseurs. Aucune migration, aucun réglage nouveau : rien ne change
pour une installation qui garde son fournisseur.

- **Mistral et Google Gemini, par leur nom.** Réglages → Comptes et connexions → Intelligence artificielle les
  propose sous « Autres modèles », à côté d'OpenAI, d'OpenRouter, d'Ollama et de « Compatible OpenAI ». Une clé
  suffit : chacun part avec un modèle, et « Voir les modèles du service » propose les autres — ceux qui conversent
  seulement, avec ce qu'ils savent faire quand le service le dit.
- **Chacun parlé à sa façon.** Mistral reçoit l'effort de réflexion sous son nom à lui, relit sa propre réflexion au
  tour suivant comme il le demande, et garde ses identifiants d'appels d'outils de neuf caractères, même dans une
  conversation commencée ailleurs. Gemini retrouve avec chaque appel d'outil la signature de réflexion qu'il exige ;
  un appel venu d'un autre fournisseur reçoit celle que sa documentation prévoit pour ce cas.
- **Coût.** Les modèles de Gemini ont leur tarif public. Mistral ne publie pas les siens sous une forme que Pécule
  puisse relever : le coût d'un de ses modèles est estimé tant que son tarif n'est pas saisi dans Réglages → Coût de
  l'IA.
- **PDF.** Comme Ollama et les services compatibles, Mistral et Gemini reçoivent un PDF par son texte : un PDF scanné
  se dépose en photo.
- **Ce qui est essayé, et ce qui ne l'est pas.** Aucune clé valide n'était disponible : les deux ont été essayés
  contre de faux serveurs aux formes de leur documentation, et par une fausse clé que leurs vrais services ont
  refusée comme attendu. Leur premier usage réel mérite un essai sur quelques documents et une question à
  l'assistant.

## 1.59.0

Crypto : le journal des mouvements porte ses totaux, par année, à la manière de l'écran Opérations. Aucune
migration, aucun réglage nouveau.

- **Dépôts, retraits et frais, en pastilles.** Sous le titre du journal, « Total » additionne les dépôts (la monnaie
  versée sur les plateformes), les retraits (celle qui en est revenue) et les frais notés sur les mouvements, avec
  les mêmes pastilles que le bilan d'un mois dans Opérations : pleine pour ce qui est mis de côté, verte pour ce qui
  revient, neutre pour ce qui est dépensé. Chaque chiffre s'explique au survol ou au toucher.
- **Le journal est rangé par année.** Sur téléphone, chaque année a son titre, son nombre de mouvements et ses
  chiffres ; sur ordinateur, le tableau porte un bandeau par année tant qu'il est trié par date. Un mouvement en
  attente ne compte pas ; un mouvement qui résume une période compte l'année où elle commence.
- **Les frais** ne sont que ceux écrits dans le champ « Frais » d'un mouvement : ceux qu'une note mentionne n'y
  comptent pas. Ce n'est toujours pas une plus-value : le journal ne dit pas tout ce qui a été acheté.
- **Pour l'assistant** : `get_crypto_events` rend `totals` (en tout et par année) à la place de `cash`.

## 1.58.0

Catégories, suite : des noms plus clairs au départ, proposés aux foyers déjà installés, et le chemin vers les
catégories proposées depuis la fiche d'une opération. Aucune migration, aucun réglage nouveau.

- **Noms revus.** Le poste « Santé & Prévoyance (adulte) » devient « Santé », « Mutuelle/Assurance vie (adulte) »
  devient « Mutuelle / Prévoyance », « Péages et recharges » devient « Péages / Recharge électrique » ; trois accents
  retrouvent leur place (« Ameublement / Équipement », « École / Fournitures (enfant) », le poste « Épargne &
  Investissements »). Une installation neuve les reçoit ; la démo les porte.
- **Proposés, jamais imposés.** Un foyer déjà installé garde ses noms. Réglages → Classement → Catégories lui montre
  les « Noms revus » : « Renommer », ligne par ligne, ne change que le nom — opérations, règles et enveloppes restent
  en place —, et « Annuler » le défait. Un nom que le foyer a changé lui-même n'est jamais proposé.
- **« Il manque une catégorie ? »** Au pied de la liste des catégories, dans la fiche d'une opération et dans le
  tri, un lien mène aux catégories du foyer et à celles que Pécule propose.
- **Enveloppes d'un poste renommé.** Renommer un poste par l'assistant laissait sur l'ancien nom les enveloppes
  posées sur lui : elles le suivent maintenant, comme ses catégories.

Pour qui modifie le code : le nom d'avant d'une catégorie ou d'un poste se déclare dans `STARTER_NAMES_BEFORE` et
`STARTER_POSTES_BEFORE` (`src/lib/starter.ts`) ; `renames` (`src/lib/starter-proposals.ts`, avec ses essais) dit ce
qui est proposé, `GET /api/categories/proposals` le rend avec les catégories et `POST /api/categories/renames`
l'applique. `renamePoste` (`src/server/postes.ts`) renomme un poste, catégories et enveloppes comprises.

## 1.57.0

IA : le fournisseur se choisit vraiment. À côté de Claude, Pécule parle maintenant à OpenAI, à OpenRouter, à des
modèles ouverts servis par Ollama sur ta machine ou ton réseau, et à tout service compatible OpenAI. Aucune
migration, aucun réglage nouveau : rien ne change pour une installation qui garde son fournisseur.

- **Quatre fournisseurs de plus.** Réglages → Comptes et connexions → Intelligence artificielle range désormais les
  fournisseurs sous deux titres. « Claude » : Microsoft Foundry, l'API d'Anthropic, une passerelle compatible —
  comme avant. « Autres modèles » : OpenAI (une clé), OpenRouter (une clé pour des centaines de modèles), Ollama
  (une adresse, pas de clé) et « Compatible OpenAI » (LM Studio, Mistral, Groq, vLLM… : une adresse, une clé s'il en
  faut une). L'assistant, la lecture des factures, des documents et des bulletins, l'import de dossier et le
  classement passent par le fournisseur choisi, quel qu'il soit.
- **Ollama : rien ne sort de chez toi.** Un modèle qui tourne sur ta machine ou ton réseau répond à Pécule sans
  qu'aucune donnée ne parte chez un fournisseur, et sans rien coûter à l'appel. L'écran dit quelle adresse écrire
  selon la façon dont Pécule est installé (dans Docker, « localhost » ne désigne que lui), et liste les modèles
  installés.
- **Les modèles du service, et ce qu'ils savent faire.** « Voir les modèles du service » propose les modèles
  installés dans un Ollama, le catalogue d'OpenRouter ou la liste d'un service compatible, avec ce que chacun
  annonce : outils, images, taille, tarif. L'essai d'un fournisseur prévient quand le modèle choisi ne sait pas
  appeler d'outils — l'assistant ne pourrait pas lire tes comptes — ou ne lit pas les images.
- **Une fenêtre de contexte à la mesure de l'assistant.** Laissé à lui-même, Ollama n'accorde que 4 096 jetons sur
  une machine modeste, quand les consignes et les outils de l'assistant en demandent près de 27 000 : Pécule règle
  donc la fenêtre à chaque appel (65 536 jetons au départ, modifiable). Une demande qui n'y tient pas est refusée
  avec un message qui dit quoi changer, jamais raccourcie en silence.
- **Un coût juste pour chacun.** Un modèle servi par Ollama est compté pour zéro. OpenRouter rend le coût exact de
  chaque appel, que Pécule note tel quel. Les modèles d'OpenAI ont leur tarif public. Les autres gardent le tarif
  que tu saisis dans Réglages → Coût de l'IA.
- **Des messages qui disent quoi faire.** Un modèle sans outils, une fenêtre trop petite, un PDF scanné donné à un
  modèle qui ne lit pas les PDF, une adresse qui ne mène nulle part depuis Pécule ou qui répond autre chose qu'un
  serveur de modèles : chaque cas a son message, à l'essai comme dans l'assistant.
- **Un modèle qui écrit mal un appel d'outil ne répond pas à côté.** Des arguments illisibles ne lancent plus
  l'outil sans ses filtres : le modèle reçoit une erreur et refait son appel. Une réponse coupée par son plafond
  n'exécute aucun outil.

Pour celui qui héberge :

- **Adresses locales.** Ollama et « Compatible OpenAI » acceptent une adresse de la machine ou du réseau local, que
  seul l'administrateur du foyer peut saisir. Même principe que la copie des sauvegardes vers un NAS : en clair
  (http), seulement vers là ; ailleurs, https. C'est ce vers quoi le nom mène qui compte — le nom d'un réseau privé
  virtuel convient —, et « local » s'entend au sens strict : la machine, les réseaux privés, la plage partagée des
  opérateurs ; ni l'adresse où un hébergeur sert ses métadonnées, ni les plages réservées. Les autres fournisseurs
  gardent leur règle : https, vers un nom de domaine public. La destination est contrôlée à l'enregistrement puis à
  chaque appel, la connexion part vers l'adresse qui vient d'être contrôlée, aucune redirection n'est suivie, et le
  corps d'une erreur qui n'a pas la forme de celles d'un serveur de modèles n'est pas recopié à l'écran.
- **Pécule dans Docker et Ollama sur la même machine** : `http://host.docker.internal:11434`, avec un Ollama lancé
  par `OLLAMA_HOST=0.0.0.0` ; sous Linux, ce nom demande deux lignes dans `compose.yaml`. Le détail est dans
  `docs/guide/installation.md`, « Le fournisseur d'IA ».
- **Ce qui est essayé, et ce qui ne l'est pas.** Ollama l'a été pour de vrai : assistant complet sur les données de
  démo, lecture d'une facture en PDF et d'une photo, arrêt d'une réponse, refus. OpenAI et OpenRouter ne l'ont été
  que contre de faux serveurs aux formes de leur documentation, et par une fausse clé que leurs vrais services ont
  refusée comme attendu : aucune clé valide n'était disponible. Leur premier usage réel mérite un essai sur quelques
  documents.

Sous le capot : tout Pécule continue d'écrire ses demandes au format de l'API Messages de Claude. Un fournisseur qui
parle une autre API passe par une traduction pure (`src/lib/ai-wire*.ts` : Chat Completions, API Responses d'OpenAI —
la seule par laquelle ses modèles actuels acceptent les appels d'outils —, API d'Ollama) et un client qui se présente
comme celui de Claude (`src/server/ai-wires.ts`) : toujours en flux, un réglage facultatif qu'un modèle refuse est
retiré et la demande rejouée, un PDF est donné par son texte à qui ne le lit pas, et le raisonnement qu'un
fournisseur demande de lui rendre entre un appel d'outil et son résultat voyage dans la conversation sans jamais
partir chez un autre. La lecture du texte d'un PDF a son module (`src/server/pdf-text.ts`).

## 1.56.0

Catégories : le référentiel de départ s'ouvre à d'autres foyers — carburant, tabac, alcool, crédits, aides… — et
un foyer déjà installé se les voit proposer, sans que rien ne s'ajoute d'office. Aucune migration, aucun réglage
nouveau.

- **Onze catégories de plus au départ.** Transports : « Carburant (essence, gazole) » et « Crédit auto / Leasing ».
  Un poste « Tabac, alcool & jeux » : « Tabac (cigarettes, vapotage) », « Alcool / Bars », « Jeux d'argent (loto,
  paris) ». Un poste « Crédits » : « Crédits à la consommation ». Logement : « Travaux / Bricolage / Jardin ».
  Famille : « Pension alimentaire ». Revenus : « Allocations et aides », « Pensions et retraite », « Autres
  revenus ». Chacune a ses noms dans les cinq langues et ses règles pour les enseignes courantes ; les stations-service
  vont en carburant, les magasins de bricolage en travaux. Les catégories d'avant gardent leur code et leur nom.
- **Proposées, jamais ajoutées d'office.** Un foyer installé avant cette version garde son référentiel tel quel.
  Réglages → Classement → Catégories montre ses catégories, poste par poste, et celles que Pécule lui propose :
  « Ajouter » sur celles qui servent. La catégorie rejoint son poste avec ses règles de classement.
- **Les opérations suivent, à vue.** Avant le geste, chaque ligne dit combien d'opérations rejoindront la
  catégorie : celles que ses règles reconnaissent et qui n'avaient pas de catégorie, ou qu'une règle de départ
  avait rangées ailleurs (un plein classé en « Transports/déplacements » passe en carburant). Un classement fait à
  la main, par une facture ou par une règle du foyer ne bouge jamais. « Annuler », dans le bandeau, retire la
  catégorie et remet tout en place tant que rien d'autre ne s'en sert.
- **Règles de départ plus justes.** Le nom d'une station-service est aussi celui d'un fournisseur d'électricité, et
  se cache dans celui d'autres enseignes : des règles plus précises rangent l'électricité et le gaz en énergie, la
  recharge d'une voiture en « Péages et recharges », les capsules de café en courses. Elles arrivent avec
  « Carburant » chez un foyer déjà installé, pour que rien d'autre qu'un plein ne le rejoigne.

Pour qui modifie le code : une catégorie ajoutée au jeu de départ porte `added` (`src/lib/starter.ts`) ; ce qu'un
foyer en a reçu est gardé dans `app_kv` (« depart:categories » : code du jeu → code chez lui, le sien pouvant être
pris). Les règles sont pures (`src/lib/starter-proposals.ts` : `proposals`, `insertRank`, `rulePlan` — motifs
ajoutés, déplacés, et règles « de garde » plus précises que les siennes —, `followers`, avec leurs essais), la base est lue et écrite par `src/server/starter.ts` (`GET /api/categories/proposals`,
`POST /api/categories/proposals/:id`). Les noms du jeu de départ sont enregistrés dans les cinq langues à chaque
démarrage, sans rien remplacer. Le code d'une nouvelle catégorie se calcule dans `src/lib/category-codes.ts`.

## 1.55.0

Appli pour Mac : la taille de l'affichage se choisit, l'icône du Dock suit le logo, et ce qui ne se lit plus après
une sauvegarde restaurée se dit. Aucune migration, aucun réglage nouveau ; rien ne change pour un Pécule installé sur
un serveur.

- **Taille de l'affichage.** Réglages → Apparence propose de voir tout Pécule en plus petit ou en plus grand, de
  75 % à 125 %. Le menu Présentation (⌘+, ⌘−, ⌘0) passe par les mêmes tailles, et les réglages le suivent. L'appli
  retient le choix d'une ouverture à l'autre (`fenetre.json`, dans le dossier des données), fenêtres de documents
  comprises ; la fenêtre où l'on donne son accord à une banque garde la sienne.
- **Icône dans le Dock.** Le logo choisi dans Réglages → Apparence (un fond, ou le coffre d'une fête) passe dans le
  Dock aussitôt, avec la marge et l'arrondi d'une icône de Mac, et y revient à chaque ouverture. Une fois l'appli
  quittée, le Dock montre de nouveau le coffre d'origine : macOS ne laisse pas une appli changer son icône au repos.
- **Après une sauvegarde restaurée.** Les clés enregistrées dans Pécule sont chiffrées par le secret de
  l'installation : reprises ailleurs, elles ne s'ouvrent plus. La banque le disait à l'écran, mais une
  synchronisation semblait aboutir, à vide : elle laisse maintenant une alerte dans Suivi technique (« Banque non
  lue »). Les écrans de la banque et de l'IA le disent avec les mots de l'appli de bureau.
- **Cours non mis à jour.** L'alerte nomme la source qui n'a pas répondu et la cause (« CoinGecko injoignable
  (ENOTFOUND) ») au lieu de « fetch failed ». L'appli se fie aussi aux certificats que le Mac reconnaît, comme un
  navigateur : derrière un réseau d'entreprise qui inspecte le trafic, la banque et les cours restent joignables.
- **Brancher un assistant.** Réglages → Comptes et connexions → Applications connectées dit, dans l'appli pour
  Mac, qui peut s'y brancher : un assistant installé sur le même ordinateur, pas un assistant en ligne.
- **Journal du serveur.** Chaque ligne de `journaux/serveur.log` porte son heure.

Pour qui modifie le code : l'écran demande à la fenêtre par une adresse à elle (`shellAction` :
`pecule-action://zoom`, `pecule-action://icone`), que la coque n'écoute que venue d'une page de Pécule ; le serveur
dit que la fenêtre est là (`shell`, dans `/auth/me`). Un essai de plus, `bureau/essais/mcp.mjs` : un assistant de
l'ordinateur se branche au serveur MCP de l'appli (métadonnées, accord dans le navigateur après connexion par mot
de passe, jetons, appels d'outils, accès retiré). La recette de la fenêtre attend la page avant d'essayer un
téléchargement — elle échouait parfois là, sans rapport avec l'appli.

## 1.54.0

Crypto : un achat ou une vente chez Kraken se propose au journal avec sa vraie date, son cours et ses frais. Une
migration (colonnes `price` et `fee` de `crypto_proposals`), aucun réglage nouveau.

- **Le registre de Kraken, quand la clé permet de le lire.** Jusque-là, Pécule ne lisait chez un exchange que les
  soldes : d'un achat, il ne voyait que l'avant et l'après, et le proposait au jour de la synchronisation. Si ta clé
  porte aussi le droit « Query ledger entries » (sous « Data », dans les réglages de l'API chez Kraken — il s'ajoute
  à une clé existante et ne permet que de lire), Pécule retrouve dans le registre les exécutions de l'ordre : la
  proposition porte le jour de l'exécution, le cours d'exécution, les frais ramenés à ta devise, et la quantité
  reçue frais déduits.
- **Rien ne change sans ce droit**, ni pour les autres exchanges : la proposition garde le jour de la lecture et le
  montant de la monnaie dépensée ou reçue. Le registre n'est lu que lorsqu'un achat ou une vente vient d'être
  reconnu dans les soldes, et seulement depuis la lecture d'avant ; s'il ne dit rien de clair (une autre quantité,
  deux monnaies), l'estimation est gardée.
- **Le guide « Un exchange, par une clé en lecture seule »** dit quel droit cocher chez Kraken pour cela.
- **Pour celui qui héberge** : la migration `0043_propositions_exactes` ajoute deux colonnes ; un seul chemin de
  lecture de plus est appelé chez Kraken avec la clé (`/0/private/Ledgers`).

## 1.53.0

Crypto : les mouvements lus dans les exports d'une appli se consultent, et se notent au journal. Aucune migration,
aucun réglage nouveau.

- **« Voir ses mouvements »** : un portefeuille tenu par ses exports (l'appli Crypto.com, SwissBorg) montre tout ce
  que Pécule a lu dans les fichiers déposés, du plus récent au plus ancien — la date, le genre écrit par l'appli et
  celui du journal qui lui ressemble, la quantité. Jusque-là ces lignes ne servaient qu'à calculer les soldes.
- **Une ligne se note au journal en un geste** : la toucher ouvre le mouvement rempli (genre, date, crypto,
  quantité, plateforme), à relire et à compléter de son montant. Une ligne déjà notée le dit, et ne se note pas deux
  fois. Rien n'y est noté d'office : un export compte des centaines de lignes.
- **Un virement de quelques centimes n'est plus proposé au journal** : c'est l'essai par lequel une plateforme
  vérifie un compte bancaire (moins d'une unité de la devise du foyer).

## 1.52.0

Crypto : Pécule propose de noter au journal ce qu'il voit passer — dans la banque et dans les portefeuilles. Une
migration (table `crypto_proposals`, colonne `crypto_events.transaction_id`), aucun réglage nouveau.

- **Un virement vers une plateforme crypto se propose au journal.** Pécule reconnaît, au libellé de la banque, une
  opération vers Kraken, Binance, Coinbase, Crypto.com, Bitpanda, Bitvavo et une douzaine d'autres plateformes —
  ou vers la société qui encaisse pour elles —, sur tes comptes et sur les comptes communs. Il la propose en dépôt
  (ou en retrait, quand l'argent revient) au-dessus du journal de l'écran Crypto.
- **Un solde qui a bougé se propose aussi.** À chaque synchronisation, Pécule compare ce que portaient tes
  portefeuilles (adresses, exchanges) à ce qu'ils portent : de la monnaie en moins et une crypto en plus, c'est un
  achat, au prix de la monnaie dépensée ; l'inverse, une vente ; une crypto contre une autre, un échange ; la même
  crypto qui part d'un portefeuille et arrive dans un autre, aux frais près, un transfert. Ce dont l'autre bout
  n'est pas connu est proposé comme une arrivée ou un départ.
- **Rien n'est noté sans toi.** « Noter » ouvre le mouvement déjà rempli, à relire et à corriger ; « Écarter »
  retire la proposition pour de bon ; « Tout écarter » les retire toutes. Une opération bancaire que le journal
  raconte déjà — même plateforme, mêmes dates, ou une période qui les couvre — n'est pas proposée.
- **Ce qui n'est pas proposé** : les petits écarts (moins de 20 € au cours du jour, ou moins de 2 % d'une ligne :
  récompenses au fil de l'eau, poussière), un jeton sans cours, ce que porte un portefeuille le jour où tu le
  relies, et la monnaie qui bouge seule chez un exchange — c'est l'opération bancaire qui la raconte.
- **Dépôts et retraits notés** : sous le titre du journal, la somme des dépôts et celle des retraits qu'il porte.
  Ce n'est pas une plus-value : le journal ne dit pas tout ce qui a été acheté.
- **L'assistant voit les propositions** (`get_crypto_events`) et en note une avec toi (`add_crypto_event`, paramètre
  `proposal_ref`).
- **Pour celui qui héberge** : la migration `0042_propositions_crypto` crée `crypto_proposals` (les propositions
  nées d'une synchronisation, et les opérations bancaires écartées) et ajoute `crypto_events.transaction_id`.

## 1.51.0

Crypto : le journal des mouvements se tient dans Pécule, à l'écran et par l'assistant. Une migration (table
`crypto_events`), aucun réglage nouveau.

- **Le journal des mouvements s'écrit à l'écran.** Jusque-là, il ne se remplissait que par une reprise depuis un
  autre outil : un foyer qui n'en avait pas fait ne le voyait jamais. Il est maintenant affiché à tous, en bas de
  l'écran Crypto : « Ajouter un mouvement » note un achat, une vente, un transfert, une mise en staking, ce qu'elle
  rapporte — sa date, la crypto, la quantité, le montant, et si tu veux le cours, les frais, la plateforme et une
  note. Toucher un mouvement le corrige ou le retire. Le journal raconte : il ne change ni les positions ni leur
  valeur, et il reste privé à chaque membre.
- **L'assistant tient le journal.** Dis-lui ce que tu as fait : il montre le mouvement, puis l'écrit après
  « Confirmer » ; il corrige et retire de même (outils `add_crypto_event`, `update_crypto_event`,
  `delete_crypto_event`, offerts aussi par le serveur MCP).
- **Un mouvement peut attendre sa suite** : coche « En attente » pour un ordre posé et pas encore exécuté, ou un
  retrait en cours. Il reste en vue en tête du journal, même replié, jusqu'à ce que tu le complètes.
- **Un mouvement peut résumer une période** (« Sur une période ») : les récompenses d'une année, une série de
  virements — le journal n'a pas à suivre chaque ligne d'un relevé.
- **Le cours d'un achat ou d'une vente s'affiche** : celui que tu as noté, sinon le montant divisé par la quantité.
- **Les genres de mouvement sont une liste, traduite dans les cinq langues** : achat, vente, échange, dépôt, retrait,
  transfert, mise en staking, sortie de staking, récompenses, intérêts, minage, prime ou airdrop, autre. Les genres
  écrits en toutes lettres par une reprise (« Dépôt fiat », « Staking — sortie ») y sont rangés par la migration ; un
  texte qu'elle ne connaît pas est gardé tel quel.
- **Le nom d'un portefeuille relié, choisi comme plateforme, rattache le mouvement à ce portefeuille** : s'il change
  de nom, le journal suit.
- **Manuel** : un article « Tenir le journal de ses cryptos ».
- **Pour celui qui héberge** : la migration `0041_journal_crypto` ajoute au journal la fin de période, l'état, le
  cours, les frais, le portefeuille et l'origine de chaque ligne ; la référence d'une reprise
  (`POST /api/admin/import/crypto-events`) distingue désormais les lignes d'un membre, plus celles de tout le foyer,
  et la reprise accepte les nouveaux champs (`endDate`, `price`, `fee`, `status`).

## 1.50.0

Opérations sur téléphone : tous les filtres se choisissent, comme sur ordinateur. Aucune migration, aucun réglage
nouveau.

- **Une barre de filtres sous la recherche** : « À classer », « Catégorie », « Compte », « Nature », « Mois », en
  pastilles sur une seule ligne qui défile au doigt. Jusque-là, le téléphone ne proposait que « À classer » : un
  filtre par catégorie, par compte, par nature ou par mois ne pouvait y arriver que par un lien venu d'un autre écran,
  et l'on ne pouvait que le retirer. Une pastille qui filtre prend la couleur de l'appli, écrit le choix et passe en
  tête ; la toucher rouvre le choix, sa croix la retire. L'en-tête garde la même hauteur quel que soit le nombre de
  filtres.
- **Catégorie** : les catégories rangées sous leur poste, avec la couleur du poste sur l'anneau des dépenses et un
  champ de recherche — la même présentation que la fiche d'une opération. « Tout le poste » filtre sur un poste
  entier, ce qu'aucun écran ne proposait. Rouverte sur un filtre en cours, la feuille s'ouvre à sa hauteur.
- **Mois** : les douze mois de l'année, chacun avec le nombre d'opérations qu'il garde avec les autres filtres en
  cours, l'année entière au-dessus, et les années précédentes tant qu'elles ont des opérations. Un mois vide ou à
  venir ne se choisit pas.
- **Compte** et **Nature** : une liste, avec le logo de la banque ou l'icône de la nature ; un compte sorti des
  statistiques le dit.
- **Appui long sur une ligne** : le menu propose aussi de filtrer la liste sur la catégorie, la nature ou le mois de
  l'opération, comme le clic droit sur ordinateur.

## 1.49.4

Opérations : le filtre par catégorie distingue deux catégories de même nom. Aucune migration, aucun réglage nouveau.

- **Le filtre « Catégorie » de l'écran Opérations range les catégories sous leur poste**, comme la liste du classement
  proposé par l'IA. Jusque-là il n'écrivait que leur nom : deux catégories de même nom — un revenu et une dépense —
  s'y confondaient, et choisir la première venue pouvait donner une liste vide alors que les opérations étaient
  rangées dans l'autre.

## 1.49.3

Relevés de compte : les achats par carte retrouvent leurs catégories. Aucune migration, aucun réglage nouveau.

- **Un achat par carte écrit « CB marchand FACT jjmmaa »** (la forme de certaines banques sur leurs relevés) est
  gardé sous la forme que Pécule connaît, « Carte jj mm aa Marchand ». Jusque-là, un historique repris par ses
  relevés gardait le libellé brut : aucune règle de classement ni aucune catégorie déjà donnée au même marchand ne
  s'y appliquait, l'opération passait pour un prélèvement, et la recherche du paiement d'une facture ne la
  reconnaissait pas. Vaut pour les relevés validés à partir de cette version ; pour un relevé déjà validé, « Annuler
  la validation » puis « Valider » réécrit ses opérations.

## 1.49.2

Relevés de compte : deux corrections tirées d'une vraie reprise d'historique (une cinquantaine de relevés, trois
comptes). Aucune migration, aucun réglage nouveau.

- **Un même compte n'est plus coupé en deux séries** quand le nom de la banque est lu de deux façons d'un relevé à
  l'autre — avec ou sans sa région, avec ou sans accent. L'encadré « Relevés de compte : la série » annonçait alors de
  faux relevés manquants, le compte choisi pour un relevé n'était pas reporté à toute la série, et un relevé déposé
  plus tard pouvait ne pas retrouver le compte créé par les premiers.
- **Un relevé ne se range plus d'un coup dans le compte d'un autre.** Quand le compte proposé porte un autre numéro
  que le relevé — dans son nom (« •••• 1234 ») ou son identifiant —, la fiche le montre comme un écart : le relevé
  n'est plus « sûr » et demande un regard. L'IA reçoit aussi le titulaire de chaque compte, et la consigne de ne
  retenir aucun compte que son numéro ou son titulaire contredit : dans un foyer où deux membres ont le même livret
  dans la même banque, elle proposait parfois celui de l'autre.
- **Un livret ou un plan imprimé sur un relevé mensuel** garde la période de ses propres soldes (un trimestre, une
  année) au lieu de celle du relevé : ses opérations ne sortent plus de « la période du relevé », contrôle qui
  demandait jusque-là une correction à la main.

## 1.49.1

Pécule a son appli pour Mac : sur un Mac à puce Apple, une commande l'installe, et tout — l'appli, sa base, tes
données — reste sur l'ordinateur, sans serveur à tenir ni Docker. Rien ne change pour une installation sur un
serveur. Aucune migration ; un réglage nouveau, facultatif (`LISTEN_HOST`).

- **L'appli pour Mac** (puce Apple, macOS 14 ou plus récent) : dans le Terminal,
  `curl -fsSL https://github.com/Enki-Engineer/pecule/releases/latest/download/pecule-mac.sh | sh`. Elle embarque
  Pécule, Node.js et MySQL — rien d'autre à installer —, crée sa base à la première ouverture et te demande ton
  prénom. Elle convient à qui suit ses finances depuis un seul Mac ; pour le téléphone ou une autre machine, il faut
  toujours un Pécule sur un serveur. Le guide : `docs/guide/appli-mac.md`.
- **Y entrer** : par un mot de passe, si tu en choisis un ; sans lui, Pécule s'ouvre sur cet ordinateur sans rien
  demander. Mot de passe oublié : menu Aide → « Mot de passe oublié… ». Les écrans y parlent de « cet ordinateur »
  et du menu de l'appli, jamais d'un serveur ni d'une commande.
- **Relier sa banque** : l'accord se donne dans une fenêtre à part, dont le titre dit chez qui tu es, et qui se
  referme d'elle-même. L'adresse de retour à déclarer chez Enable Banking est celle que l'appli affiche
  (`https://localhost:<port>/reglages/comptes`) : personne ne la sert, l'appli la reconnaît et reprend la main.
- **Mettre à jour** : menu Pécule → « Rechercher une mise à jour… ». L'appli télécharge la version, vérifie sa
  signature, se remplace et se rouvre ; une archive qui ne vient pas du projet est refusée.
- **Fermer n'est pas quitter** : la fenêtre fermée, l'appli reste dans le Dock et continue de synchroniser ;
  « Quitter Pécule » arrête tout, base comprise. Un lien extérieur s'ouvre dans ton navigateur, un document ou une
  facture dans une fenêtre de l'appli, un téléchargement dans le dossier Téléchargements.
- **Ce qu'elle n'a pas** : les notifications, la clé d'accès, l'accès depuis un téléphone. Tes données ne sont que
  sur ce Mac : les sauvegardes de Pécule (Réglages → Compte et sécurité) et leur copie hors de l'ordinateur y
  prennent toute leur importance. Une sauvegarde complète se restaure d'une appli à un serveur, et l'inverse.
- **Sécurité** : rien ne sort de la machine — Pécule n'écoute que sur `127.0.0.1` et ne répond qu'à ce nom, sa base
  n'a aucun port. Le compte du Mac est la seule frontière : sur un compte partagé à plusieurs, « privé » ne protège
  de personne (`SECURITY.fr.md`, « L'appli pour Mac »). L'appli n'est pas signée par un compte Apple : installée par
  la commande, elle se lance sans que macOS s'y oppose ; téléchargée par un navigateur, il faut l'autoriser dans
  Réglages Système → Confidentialité et sécurité.
- **Pour qui héberge un serveur** : `LISTEN_HOST=127.0.0.1` attache le serveur à la machine seule (un Pécule que
  seul un proxy de la même machine joint) ; sans ce réglage, rien ne change. Un serveur dont le port est déjà pris
  le dit dans son journal, au lieu de s'y déclarer « à l'écoute ».
- **Sous le capot** : l'appli est l'archive prête à l'emploi avec Node.js 24 et MySQL 8.4 fournis, épinglés par leur
  empreinte (`bureau/pieces.json`). Un superviseur (`scripts/bureau.mjs`) fait tout ce qui n'est pas la fenêtre —
  dossier des données, réglages, base sans port, serveur — et se lance aussi seul ; la fenêtre est une coque Tauri 2,
  à qui la page de Pécule ne peut rien demander. Quatre essais rejouables sans personne devant l'écran
  (`bureau/essais/`), dont la recette dans la vraie fenêtre et une mise à jour de bout en bout, tournent sur une
  machine Mac avant chaque publication (`.github/workflows/bureau.yml`). Deux relectures de sécurité indépendantes
  ont précédé l'envoi.

La 1.49.0 portait déjà tout cela, mais n'a pas été publiée : sa publication s'est arrêtée avant de créer la version
(l'étape qui signe l'appli ne recevait pas sa clé). Cette version corrige cette étape et rien d'autre.

## 1.49.0

Non publiée : son contenu est celui de la 1.49.1.

## 1.48.0

Le premier lancement ne bute plus sur la clé d'accès : on entre d'abord, l'écran dit pourquoi une clé ne peut pas se
créer, et un mot de passe la remplace là où il le faut — Pécule s'installe aussi sur le réseau de la maison, en http.
Une migration (table `passwords`) ; un réglage nouveau, facultatif, pour Docker (`PECULE_BIND`).

- **Premier démarrage** : le prénom donné, tu es connecté. L'écran suivant propose de protéger ton accès — une clé
  d'accès, un mot de passe, ou plus tard — sans que ce choix te barre l'entrée. Avant, une clé d'accès qui ne se
  créait pas laissait devant « Opération annulée. », sans avoir vu l'appli.
- **Pourquoi la clé d'accès ne se crée pas** : l'écran le dit avant que tu essaies — la page n'est pas ouverte à
  l'adresse de l'installation (`127.0.0.1` au lieu de `localhost`, par exemple : il donne le lien de la bonne),
  l'adresse est une adresse IP, ou en http hors de `localhost` — et après un refus, il distingue ce que tu as annulé
  de ce que le navigateur a refusé de lui-même, certificat non reconnu compris.
- **Mot de passe** : un membre peut en choisir un, à l'inscription ou dans Réglages → Compte et sécurité (douze
  caractères au moins, une phrase convient). Il se connecte alors avec son prénom et lui. La clé d'accès reste
  proposée d'abord ; les deux peuvent coexister. Cinq mots de passe faux de suite ferment la connexion par mot de
  passe de ce membre une minute, puis jusqu'à quinze. Un mot de passe oublié se remplace par un lien d'inscription,
  que donne l'administrateur — ou, pour lui-même, le serveur : `node scripts/lien.mjs --membre <prénom>`.
- **Exiger la clé d'accès** (administrateur, Réglages → Compte et sécurité) : sur une installation en https où
  chacun a sa clé, plus aucun mot de passe n'est accepté. Rien ne change pour une installation existante tant que
  personne ne choisit de mot de passe.
- **Sur le réseau de la maison, en http** : Pécule s'installe à l'adresse d'une machine du réseau
  (`http://192.168.1.20:3000`) et s'ouvre depuis une autre — le cas d'un serveur de la maison ou d'un NAS. On s'y
  connecte par mot de passe ; tout y circule en clair sur ce réseau, ce que l'écran rappelle. Les boutons « Copier »
  y marchent aussi. En http sur une adresse publique, l'installation reste refusée.
- **Pour celui qui héberge** : `scripts/setup.mjs` accepte une adresse du réseau de la maison et dit comment on s'y
  connectera (`signIn` : `cle` ou `mot-de-passe`) ; `doctor` le dit aussi, et signale une adresse IP. Avec Docker,
  `PECULE_BIND=0.0.0.0` publie le port sur le réseau de la maison (sans lui, comme avant : la machine seule). Les
  consignes des agents (`AGENTS.md`), le guide d'installation et la compétence demandent désormais d'où Pécule sera
  ouvert, et interdisent le certificat autosigné et l'adresse IP « pour que la clé marche ».
- **Sécurité** : la connexion par mot de passe et le premier démarrage n'acceptent qu'une demande venue de l'adresse
  de l'installation ; l'empreinte gardée est un scrypt (2^15, 8, 3) avec son sel ; chaque essai est compté avant
  d'être vérifié, pour que des demandes simultanées ne passent pas sous l'arrêt ; changer de mot de passe redemande
  l'actuel — y compris par un lien qu'on se donne soi-même — et ferme les autres sessions, comme le retirer ou exiger
  la clé d'accès ; « Couper ses accès » efface aussi le mot de passe ; aucun mot de passe, actuel compris, ne s'écrit
  au journal.

## 1.47.2

La démo ne nomme plus aucun assureur réel, son écran Retraite compare trois familles de simulations, et la page du
projet dit comment le soutenir. Aucune migration, aucun réglage nouveau.

- **Mode démo, assureurs** : les trois derniers assureurs réels de la famille fictive — assurance habitation,
  assurance du studio, mutuelle santé — deviennent « Galerne », « Valmire » et « Mutuelle Nérine », trois noms
  fictifs, dans les opérations, le budget, le coffre et les règles de classement. La démo se recrée seule : rien à
  faire.
- **Mode démo, retraite** : l'écran Retraite d'Alex montre, à côté des simulations officielles, une carrière complète
  et un arrêt à 55 ans (FIRE), âge par âge. Ses chiffres clés sont justes — 68 trimestres sur 172, taux plein à
  67 ans, départ au plus tôt daté : ils affichaient « 0 / 172 » et « Taux plein à ? ans », les faits de la démo ne
  portant pas les libellés que l'écran lit.
- **Page du projet** : le README, dans ses cinq langues, détaille à part l'analyse, la paie, les impôts et la
  retraite, et gagne une rubrique « Soutenir Pécule » avec deux adresses de dons (Bitcoin, Ethereum). Le dépôt porte
  un bouton « Sponsor » (`.github/FUNDING.yml`).

## 1.47.1

La démo ne nomme plus d'assureurs réels, et la page du projet se lit en cinq langues. Aucune migration, aucun
réglage nouveau.

- **Mode démo** : le contrat d'assurance auto de la famille fictive et le devis à lui comparer portaient les noms de
  deux assureurs réels, avec des prix et des garanties inventés. Ils s'appellent désormais « Orvane » et « Mutuelle
  Lisière », deux noms fictifs — dans le coffre, le budget, les opérations et les réponses de l'assistant. La démo se
  recrée seule : rien à faire.
- **Page du projet** : le README existe aussi en allemand, en italien et en espagnol, avec les écrans de l'appli
  dans chaque langue ; il présente la personnalisation (couleurs, thèmes de l'année, équivalences amusantes) et le
  serveur MCP. La politique de sécurité, le guide de contribution et le code de conduite sont en anglais par
  défaut, leur version française à côté (`SECURITY.fr.md`, `CONTRIBUTING.fr.md`, `CODE_OF_CONDUCT.fr.md`).

## 1.47.0

L'assistant s'arrête et se relance, une conversation s'exporte, et un écran qui tombe laisse une trace. Aucune
migration, aucun réglage nouveau.

- **Arrêter une réponse de l'assistant** : pendant qu'il écrit, le bouton d'envoi devient « Arrêter la réponse ».
  Ce qui est déjà écrit reste dans la conversation, l'appel à l'IA est coupé, et « Relancer » repose la même
  question. Fermer l'écran n'arrête toujours rien : la réponse se termine et t'attend dans la conversation. Le coût
  d'une réponse arrêtée est estimé d'après ce qui était écrit : le fournisseur ne le dit qu'en fin de réponse.
- **Exporter une conversation** : dans l'historique, « Exporter en texte » télécharge la conversation — questions,
  réponses, actions et ce qu'elles sont devenues —, dans ta langue et sans les marques de mise en forme, comme
  « Copier ».
- **Un écran qui ne s'affiche pas laisse une alerte** : « Cet écran n'a pas pu s'afficher », ou une erreur que rien
  n'attrapait, arrive dans Réglages → Suivi technique avec l'écran concerné. « Voir le détail » donne de quoi
  chercher, et dit si l'appareil tournait sur la version en service ou sur une version d'avant. L'erreur ne va qu'au
  serveur de ton installation, sans le contenu de l'écran ni les paramètres de l'adresse. Le détail des autres
  alertes s'ouvre de la même façon.
- **Réseaux sans IPv4** (DNS64, NAT64) : depuis un tel réseau, les sites publics n'étaient plus joignables — logos
  introuvables, fournisseur d'IA ou assistant extérieur refusés. Pécule juge désormais l'adresse IPv4 que porte une
  adresse traduite par le réseau ; le réseau privé reste hors d'atteinte par ce chemin.

## 1.46.2

Correctifs. Aucune migration, aucun réglage nouveau.

- **Le bas du menu reste visible** sur un écran peu haut (un portable de 13 pouces) : l'assistant, la visite guidée,
  le manuel, les réglages et « Replier » ne demandent plus de faire défiler le menu. Quand tout ne tient pas, ils se
  resserrent en une rangée d'icônes, et ce sont les groupes d'écrans qui défilent au-dessus.
- **Comparer deux périodes fonctionne sur MySQL 8** : la comparaison de l'Analyse y répondait « Erreur interne ».
  MariaDB n'était pas touché.
- **Recherche** : à égalité de jour, elle rend toujours les mêmes lignes dans le même ordre, et le jour d'une
  opération y est celui de la liste des opérations (jour d'achat ou jour du débit, selon le réglage du foyer). La
  liste des opérations et la recherche de documents ne peuvent plus répéter ni sauter une ligne d'une page à l'autre.
- **Mini-courbe « Disponible »** : son premier point n'apparaît plus et ne disparaît plus d'un chargement à l'autre.
- Un identifiant mal formé dans une adresse reçoit « Données invalides » au lieu d'une erreur interne.
- Accessibilité : le bouton de recherche et les compteurs du menu portent un nom qui contient ce qu'ils affichent.
- Côté dépôt : les contrôles automatiques appellent chaque lecture — routes et outils de l'assistant — sur
  MariaDB 10.6 et sur MySQL 8.4 (`scripts/sonde-lectures.mjs`) ; une option dépréciée de la construction du serveur
  est remplacée.

## 1.46.1

Crypto : l'écran s'ouvre de nouveau partout, et la courbe monte en tête.

- **Correctif** : après la mise à jour 1.46.0, l'écran Crypto pouvait rester sur « Cet écran n'a pas pu
  s'afficher ». L'appareil gardait la réponse de la version d'avant, sans l'historique que la courbe lit, et
  « Recharger » la relisait. La courbe s'en passe désormais, le temps que la réponse soit rafraîchie.
- **« Recharger » répare** : sur l'écran d'erreur, le bouton oublie d'abord les données gardées sur l'appareil
  (elles sont rechargées depuis le serveur) : une donnée gardée sous une ancienne forme ne peut plus enfermer un
  écran dans son message d'erreur.
- **« Évolution » en tête de l'écran Crypto**, sous le total et avant la liste « Par crypto » et la répartition.

Aucune migration, aucun réglage nouveau.

## 1.46.0

Crypto : la valeur du portefeuille dans le temps.

- **« Évolution », en bas de l'écran Crypto** (téléphone et ordinateur) : une courbe de la valeur de tes cryptos,
  un point par jour, sur un mois, trois mois, six mois ou depuis le début, avec l'écart sur la période. Les points
  viennent des instantanés quotidiens du patrimoine : la courbe remonte donc aussi loin qu'eux, sans rien à
  régler. Le dernier point est la valeur à l'instant, celle affichée en tête d'écran. Un portefeuille ajouté ou
  retiré fait bouger la courbe comme un achat ou une vente.
- Répartition : plus de « NaN % » quand aucune crypto n'a encore de cours.

Aucune migration, aucun réglage nouveau.

## 1.45.0

Crypto : SwissBorg par son relevé, des logos partout, les lignes archivées se suppriment.

- **SwissBorg, par son relevé de compte** : « Ajouter un portefeuille → Une appli, par son export » propose
  désormais Crypto.com et SwissBorg. Le relevé « Account Statement » de SwissBorg (classeur Excel) se dépose tel
  quel : dépôts, retraits, achats, ventes et versements de rendement donnent le solde de chaque crypto, un
  mouvement déjà connu n'est jamais compté deux fois. Un genre de ligne que Pécule ne connaît pas n'est pas
  deviné : il est laissé de côté et signalé. Pécule lit le classeur lui-même, sans paquet nouveau.
- **Un logo pour chaque provenance** : Bitpanda, Bitvavo, OKX, Bybit, KuCoin, Bitget, SwissBorg, Trezor et
  Phantom rejoignent les marques reconnues ; un portefeuille lu par son adresse et nommé librement prend le logo
  de sa blockchain plutôt que des initiales ; chaque compartiment de la liste (« Par leur adresse »,
  « Exchanges », « Par leurs exports », « Via CoinStats », « Saisis à la main ») porte son pictogramme, le même
  que dans « Ajouter un portefeuille ».
- **Lignes saisies à la main archivées** : chacune se supprime pour de bon par sa corbeille. Après un dépôt de
  fichier, Pécule signale la ligne saisie à la main qui ferait doublon, comme il le fait pour une adresse.

Aucune migration, aucun réglage nouveau.

## 1.44.0

Crypto : voir ce que porte chaque portefeuille, lire un jeton rare, corriger un export incomplet.

- **Les cryptos d'un portefeuille ressortent** : touche un portefeuille ou un exchange dans la liste, et ses cryptos
  sont mises en avant dans « Par crypto » — fond teinté, filet de couleur, et « dont … ici » quand la crypto est
  aussi ailleurs. Un bandeau dit le portefeuille choisi, combien de cryptos il porte et pour quelle valeur ;
  « Tout afficher » revient à la liste entière. Sur téléphone, ses cryptos passent en tête de liste. Vaut aussi
  pour les lignes saisies à la main.
- **Jetons rares d'une adresse Ethereum** : en plus des jetons courants de sa table, Pécule demande à un
  explorateur public (Blockscout, sans clé) tous les jetons de l'adresse, sur Ethereum et Optimism. Il ne garde
  qu'un jeton au cours et à la capitalisation connus, que l'explorateur ne dit pas frauduleux, et qui vaut plus
  d'un centime : les jetons déposés pour appâter n'entrent pas. Si l'explorateur ne répond pas, les jetons trouvés
  la fois d'avant sont gardés. Les explorateurs de Base, d'Arbitrum et de Polygon refusent les programmes : ces
  chaînes se lisent par la table seule, comme avant.
- **« Corriger un solde »** pour un portefeuille tenu par ses exports (le crayon de sa ligne) : l'export d'une
  appli a parfois un trou — celui de l'appli Crypto.com ne contient pas les récompenses « Supercharger » de 2021.
  On relève le solde que l'appli affiche pour une crypto : Pécule part de lui, et les mouvements des exports
  déposés ensuite s'y ajoutent, sans rien compter deux fois. Un solde constaté se retire ; la liste dit lesquels
  sont en place et depuis quand.
- Vérifié sur un vrai compte Crypto.com, soldes de l'appli en regard : là où l'export est complet, le calcul de
  Pécule tombe juste ; les écarts viennent des récompenses reçues depuis le dernier export et du trou de 2021.

Aucune migration, aucun réglage nouveau. La lecture des jetons rares interroge deux services de plus
(`eth.blockscout.com`, `explorer.optimism.io`), avec la seule adresse publique du portefeuille.

## 1.43.1

Coinbase : la marche à suivre suit le portail d'aujourd'hui.

- **Créer la clé Coinbase** : le portail range désormais les clés sous « Settings → API Keys », le bouton s'appelle
  « Create secret API key » et le droit de lecture « Read ». Les trois étapes affichées à l'ajout d'un compte
  Coinbase le disent ainsi, dans les cinq langues. Rien ne change pour un compte déjà relié.
- Le connecteur Coinbase a été lu sur un vrai compte (clé ECDSA, droit « Read » seul) : après Kraken et Binance,
  c'est le troisième des onze exchanges vérifié ainsi. Les huit autres restent à confirmer ; un écart se signale
  sur le dépôt.

Aucune migration, aucun réglage nouveau.

## 1.43.0

Crypto : la liste des portefeuilles dit d'où vient chacun, et trois blockchains de plus se lisent sans intermédiaire.

- **Portefeuilles rangés par provenance** (téléphone et ordinateur) : « Par leur adresse », « Exchanges », « Par
  leurs exports », « Via CoinStats », « Saisis à la main », chacun dans son compartiment, avec son total. On voit
  d'un coup d'œil ce qui dépend de quoi — et ce qu'il reste à un agrégateur. Les portefeuilles qui ne comptent rien
  (vides, en double, ou déjà comptés par une lecture directe) se replient.
- **Cardano** : une adresse du portefeuille suffit (addr1… ou stake1…) ; Pécule en tire l'adresse de staking et lit
  le solde de tout le portefeuille, récompenses comprises. Les jetons natifs ne sont pas lus.
- **MultiversX** : une adresse est désormais lue en entier — EGLD du portefeuille, EGLD délégués et jetons, au cours
  que donne MultiversX. Une adresse déjà suivie pour son seul staking devient un portefeuille entier quand on
  l'ajoute de nouveau, sans rien compter deux fois.
- **VeChain** : ses adresses ont la forme de celles d'Ethereum ; une adresse 0x… y est lue aussi (VET et VTHO).
- **Jetons** : deux cents jetons par chaîne au lieu de cent vingt, et les jetons enveloppés ou de staking liquide
  entrent dans la table fabriquée (il n'en reste que treize tenus à la main, les versions pontées).
- **Doublons** : une seule crypto commune suffit à proposer « Compté deux fois ? » quand sa quantité n'a rien de
  rond.

Pour celui qui héberge : aucune migration, aucun réglage nouveau. Le serveur interroge en plus, pour les seules
adresses ajoutées, api.koios.rest (Cardano), api.multiversx.com (déjà employé) et mainnet.vechain.org.

## 1.42.0

Crypto : les doublons se signalent d'eux-mêmes, quel que soit l'outil, et les jetons enveloppés ou de staking
liquide sont enfin lus à une adresse.

- **« Compté deux fois ? »** remplace l'encart « Déjà suivi dans CoinStats ? ». Quand une source que tu as reliée
  toi-même (adresse, exchange, export) et une source venue d'un autre outil portent les mêmes cryptos pour les mêmes
  quantités, Pécule le signale — à l'ajout et dans l'écran, donc aussi pour ce qui était déjà relié. « Ne compter
  qu'une fois » garde ta lecture directe, crypto par crypto, et laisse à l'autre source ce qu'elle est seule à voir ;
  « Ce sont deux portefeuilles » fait taire la question. La règle ne dépend pas de l'outil : elle vaudra telle
  quelle pour un autre agrégateur que CoinStats. Un compte que l'agrégateur découpe en plusieurs portefeuilles
  (spot, financement…) se règle portefeuille par portefeuille.
- **Jetons enveloppés et staking liquide** : stETH, wstETH, WBTC, WETH, cbETH, rETH, weETH, cbBTC sur Ethereum et
  leurs équivalents sur les autres chaînes, JitoSOL et mSOL sur Solana. La table des jetons, tirée du classement de
  CoinGecko, les ignorait : ce classement les écarte, alors qu'ils sont parmi les plus détenus. Vingt-neuf contrats,
  chacun vérifié à part.
- **Binance** : une épargne souple que l'API d'épargne ne cite pas est comptée par son reçu du compte spot (et
  jamais deux fois) ; l'épargne bloquée a sa propre ligne.

Pour celui qui héberge : migration `0039_sources_crypto_remplacees` (une colonne élargie). Aucun réglage nouveau.

## 1.41.0

Crypto : plus de voie privilégiée. CoinStats devient une façon parmi d'autres de relier ce qu'on a, sept exchanges
s'ajoutent, et l'appli Crypto.com entre par ses exports.

- **« Ajouter un portefeuille » commence par un choix** : un portefeuille par son adresse publique, un exchange par
  une clé en lecture seule, l'appli Crypto.com par son export, ou un compte CoinStats. Aucune n'est la voie
  « normale » ; elles se combinent.
- **Le bouton s'appelle « Synchroniser »** et relit tout ce qui est relié, d'où que cela vienne. L'écran ne parle
  plus de CoinStats que là où il sert : une source parmi les autres, avec sa mention « Powered by CoinStats ».
- **Sept exchanges de plus** par clé en lecture seule : Bitvavo, OKX, Bybit, KuCoin, Bitget, Bitfinex et Crypto.com
  Exchange — onze en tout. OKX, KuCoin et Bitget demandent aussi la phrase de passe de la clé. Bybit et Bitfinex
  disent les droits d'une clé : celle qui peut faire plus que lire est refusée. OKX et Bybit ont un site par
  région : Pécule essaie chacun tant que la clé y est inconnue.
- **L'appli Crypto.com, qui n'a pas de clé d'API**, se suit par les fichiers de son historique (« Crypto Wallet »,
  CSV) : le solde de chaque crypto est la somme de ses mouvements. Les fichiers se déposent dans n'importe quel
  ordre, un mouvement déjà connu n'est jamais recompté, ce qui est immobilisé dans l'appli (staking, carte,
  « Earn ») reste compté, et un solde négatif signale un fichier manquant. L'export du portefeuille en monnaie est
  reconnu et refusé (ses achats figurent déjà dans l'autre). Le fichier lui-même n'est pas gardé.
- Les cryptos reconnues par leur symbole passent des cinq cents aux mille mieux capitalisées.

À savoir : comme pour la 1.40.0, les connecteurs d'exchange sont écrits d'après les documentations et le code
d'outils libres qui les lisent déjà ; chacun refuse bien une fausse clé, aucun n'a encore été lu sur un vrai compte.
Pour l'appli Crypto.com, le calcul a été rejoué sur de vrais exports : il s'accorde avec un autre outil pour une
partie des cryptos et s'en écarte pour d'autres, sans qu'on sache encore lequel a raison — compare les soldes à
ceux de l'appli après un dépôt.

Pour celui qui héberge : migration `0038_mouvements_crypto_par_fichier` (une table). Aucun réglage nouveau, aucun
paquet nouveau. Le serveur interroge l'API de chaque exchange relié, et rien d'autre de nouveau.

## 1.40.0

Un compte chez un exchange se relie par une clé d'API en lecture seule : Kraken, Binance, Coinbase, Bitpanda.

- **« Ajouter un portefeuille » a un second onglet, « Compte d'exchange »** (téléphone et ordinateur) : on choisit
  l'exchange, Pécule dit en trois étapes où créer la clé et quoi cocher, lit le compte tout de suite, puis chaque
  jour, sans intermédiaire. Chaque membre relie les siens ; ils n'apparaissent que chez lui.
- **Lecture seule, et contrôlée** : la clé montre les soldes, elle ne peut ni vendre ni retirer. Binance, Coinbase et
  Bitpanda disent les droits d'une clé : Pécule refuse celle qui peut faire plus que lire. Kraken ne les dit pas : le
  guide fait cocher la seule consultation des fonds. La clé est gardée chiffrée, n'est plus jamais affichée, et
  n'entre ni dans le journal ni dans un message d'erreur.
- **Ce qui est lu** : Kraken — les soldes, staking et récompenses compris ; Binance — compte spot, portefeuille de
  financement, épargne souple et bloquée ; Coinbase — tous les comptes de l'appli ; Bitpanda — cryptos et monnaie,
  par sa nouvelle API (l'ancienne ferme le 31 janvier 2027). Les contrats à terme ne sont pas lus.
- **Valorisation** : une crypto reconnue par son symbole suit le cours CoinGecko ; le cours de l'exchange lui-même
  vaut pour ce que CoinGecko ne suit pas, et dément la table quand deux cryptos portent le même symbole ; l'euro ou
  le dollar laissés sur le compte comptent à leur cours de change.
- **Clé refusée** : si l'exchange n'accepte plus la clé (expirée — une clé Bitpanda vaut un an —, retirée, droits
  changés), le compte le dit et garde ses quantités ; on le retire et on le relie avec une nouvelle clé.
- Comme pour une adresse : « déjà suivi dans CoinStats » évite le double compte, et la ligne saisie à la main du
  même symbole est signalée.

À savoir : les quatre connecteurs sont écrits d'après les documentations officielles. Les signatures sont
vérifiées contre les exemples chiffrés de Kraken et de Binance, le jeton de Coinbase par sa clé publique, les
réponses contre les exemples publiés, et chaque exchange refuse bien une fausse clé ; aucun n'a encore été lu sur
un vrai compte. Un écart se signale sur le dépôt.

Pour celui qui héberge : aucune migration, aucun réglage nouveau, aucun paquet nouveau. Le serveur interroge
api.kraken.com, api.binance.com, api.coinbase.com et api.public.bitpanda.com pour les seuls comptes reliés. Binance
ne répond pas aux serveurs de certains pays (États-Unis notamment).

## 1.39.1

Correctif de confidentialité, à installer si la 1.39.0 l'a été.

- **L'adresse collée à l'ajout d'un portefeuille crypto n'entre plus au journal des écritures.** La 1.39.0 l'y
  inscrivait telle quelle — y compris la clé publique étendue d'un compte Bitcoin, que Pécule garde par ailleurs
  chiffrée. Ce journal ne quitte pas l'installation et se lit dans Réglages → Suivi technique (chacun ses écritures,
  l'administrateur celles du foyer) : la clé d'un membre pouvait donc y être lue par l'administrateur. L'ajout
  s'y inscrit désormais par son genre et son nom seulement.
- Ce que la 1.39.0 a pu y écrire est effacé au démarrage (migration `0037_journal_sans_adresse_crypto`). Une clé
  étendue ne permet pas de dépenser : elle montre les adresses et les soldes d'un compte.
- Le nombre de lignes annoncé après une synchro ne compte plus celles d'un portefeuille CoinStats en double.

Aucun réglage nouveau.

## 1.39.0

Un portefeuille crypto se suit par son adresse publique : plus besoin d'un compte CoinStats, ni d'aucune clé.

- **Ajouter un portefeuille** (écran Crypto, téléphone et ordinateur) : on colle l'adresse, Pécule reconnaît la
  blockchain, montre ce qu'il a trouvé, puis relit le portefeuille chaque jour, sans intermédiaire. Chaque membre
  ajoute les siens ; ils n'apparaissent que chez lui.
- **Ce qui est lu** : Bitcoin par une adresse ou par la clé publique étendue d'un compte (xpub, ypub, zpub — un
  Ledger ou un Trezor change d'adresse à chaque réception, la clé les couvre toutes, dans les quatre formes
  d'adresse) ; Ethereum et huit chaînes compatibles par une seule adresse (Base, Arbitrum, Optimism, Polygon, BNB
  Chain, Avalanche, Gnosis, Linea : la monnaie de chaque chaîne et les jetons les plus courants) ; Solana
  (portefeuille, staking, jetons courants) ; et, comme avant mais désormais à l'écran, les EGLD délégués sur
  MultiversX et un validateur Ethereum.
- **Garde-fous** : une adresse publique ne permet que de lire ; une phrase de récupération ou une clé privée collée
  par erreur est reconnue et refusée avant tout envoi ; une adresse mal recopiée est refusée par sa somme de
  contrôle ; si la blockchain ne répond pas un jour, les quantités de la veille sont gardées.
- **Pas de double compte** : à l'ajout, on peut dire que le portefeuille est déjà suivi dans CoinStats (ses cryptos
  n'y sont plus comptées), et Pécule signale la ligne saisie à la main qui ferait doublon, à archiver d'un geste.
- Un portefeuille ajouté se décoche ou se retire ; « Relire les portefeuilles » les relit sans attendre. CoinStats
  reste possible à côté et rien ne change pour une installation qui s'en sert. Un exchange ne se lit pas par une
  adresse : CoinStats ou la saisie à la main, comme avant.
- Ce qui n'est pas lu : les jetons rares (hors des quelque 680 contrats les mieux capitalisés), les NFT et les
  dépôts dans un protocole.

Pour celui qui héberge : aucune clé ni réglage nouveau. Le serveur interroge des services publics, en lecture, par
des adresses écrites dans le code : blockchain.info (Bitcoin ; blockstream.info et mempool.space en secours), des
nœuds publics pour Ethereum et ses chaînes (publicnode, 1rpc, nœuds officiels) et le nœud public de Solana. Ils
reçoivent les adresses publiques ajoutées, rien d'autre. Migration `0036_sources_crypto_directes` (une colonne :
la clé étendue d'un compte Bitcoin, gardée chiffrée). Quatre paquets nouveaux à l'exécution, pour dériver les
adresses d'un compte : `@scure/bip32`, `@scure/base`, `@noble/curves`, `@noble/hashes`.

## 1.38.3

Mise à jour des dépendances et des outils de fabrication. Rien ne change dans l'usage ; aucune migration, aucun
réglage nouveau.

- **Lecture des PDF** (unpdf 2.2, moteur PDF.js 6.5) : des mots que l'ancienne version coupait par une espace en
  trop sont recollés (« 4, 5 » redevient « 4,5 ») ; le texte gardé au coffre, celui de la recherche et celui que lit
  l'IA sont un peu plus justes pour les documents déposés désormais. Le reste est inchangé : mêmes pages, même
  durée, mêmes refus (PDF abîmé, au-delà de 400 pages).
- **IA** (SDK Anthropic 1.11, que le client Foundry partage) : une demande d'outil dont le contenu n'est pas du
  JSON valide est refusée au lieu d'être « réparée » en silence — l'ancienne version pouvait lire 123 là où le
  modèle avait écrit « 12 3 ». Les réponses se lisent comme avant.
- **Écran** (React Router 8.5.2, TanStack Query 5.108, Recharts 3.11, Lucide 1.77, tailwind-merge 3.7.1) : l'icône
  de l'échéancier est légèrement redessinée ; rien d'autre ne bouge.
- Côté dépôt : les actions des flux GitHub passent à leurs versions majeures courantes (checkout 7, setup-node 7,
  pnpm/action-setup 6, actions Docker 4, 6 et 7, attestation de provenance 4), toujours épinglées par l'empreinte de
  leur commit. Le flux de publication garde ses permissions et reste sans cache : il refuse en toutes lettres le
  cache de dépendances et l'inscription aux « artefacts liés » que ces versions font d'office.

## 1.38.2

Une commande pour installer Pécule sans Docker. Rien ne change dans l'appli ; aucune migration, aucun réglage
nouveau.

- **`npm create pecule`** télécharge l'archive prête à l'emploi de la dernière version, contrôle son empreinte et la
  déplie dans `./pecule`, puis affiche les trois commandes qui suivent (réglages, serveur, lien du premier
  démarrage). Il faut Node.js 24 et une base MariaDB ou MySQL vide. Le paquet npm `create-pecule` ne contient que cet
  installateur : l'appli vient toujours de la version publiée sur GitHub.
- Les README, le guide d'installation, la marche à suivre des agents (`AGENTS.md`), la compétence et le tableau
  « Installer ou mettre à jour » des notes de version annoncent cette commande. L'archive se prend toujours à la
  main (`pecule.tar.gz`, `pecule.zip`) pour qui n'a pas npm.

## 1.38.1

Pécule est public. Rien ne change dans l'appli ; aucune migration, aucun réglage nouveau.

- **Le dépôt est ouvert**, sous licence AGPL-3.0 : le code, les versions et leurs fichiers se lisent et se
  téléchargent sans compte — la marche à suivre des agents (`AGENTS.md`), le fichier `compose.yaml`, l'archive prête
  à l'emploi et leurs empreintes.
- **La provenance d'une version se vérifie.** À partir de celle-ci, l'archive, `compose.yaml` et l'image portent une
  attestation signée : elle prouve qu'ils ont été fabriqués par le flux de publication du projet, à partir du commit
  de la version (`gh attestation verify`, guide de mise à jour). Les versions d'avant n'en ont pas.
- Les captures du README sont celles de la version en service.
- Côté dépôt : recherche de secrets et blocage à l'envoi, signalement privé des failles, branches `main` et `stable`
  sans poussée forcée ni suppression, étiquettes de version qui ne se déplacent pas.

## 1.38.0

Dans un foyer où chacun garde ses comptes hors des statistiques de l'autre, les dépenses du compte commun étaient
comptées, mais pas l'argent que l'autre y verse : le foyer semblait dépenser plus qu'il ne gagne. Les virements entre
comptes comptent désormais quand ils franchissent ce que tu regardes. Une migration (une table) ; aucun réglage
nouveau, rien à activer.

- **« Apports de … » parmi les revenus.** Un virement reçu d'un compte que ta vue ne compte pas — le compte d'un
  autre membre que tu as sorti de tes statistiques — compte comme un revenu, sur sa propre ligne, au nom de son
  titulaire. Exemple : Camille vire 900 € sur le compte commun depuis son compte, qu'Alex a sorti de ses
  statistiques ; Alex voit « Apports de Camille : 900 € » dans ses revenus, en face des dépenses du compte commun.
  Le salaire de Camille et ses dépenses personnelles restent hors de sa vue.
- **« Versements à … » parmi les dépenses.** Le même principe dans l'autre sens : un virement parti vers un compte
  que ta vue ne compte pas fait son propre poste de dépense. Dans « Moi », ce que tu vires au compte commun apparaît
  ainsi en « Versements au compte commun » — jusqu'ici, il ne comptait nulle part.
- **Rien ne change** pour un virement entre deux comptes comptés dans ta vue (il reste neutre), pour le total d'une
  carte à débit différé, ni pour un foyer qui compte tous ses comptes. L'opération garde sa catégorie : compter de
  nouveau le compte d'en face rend le virement neutre.
- **Les mêmes chiffres partout** : accueil, Mois, Analyse (répartition, flux, frise, comparaison), tendances,
  prévision — un apport qui revient chaque mois y est attendu comme un salaire —, budget, Opérations, assistant et
  serveur MCP. Les mois passés sont recalculés : l'historique des revenus et des dépenses change pour qui est
  concerné.
- **Dit en clair à l'écran** : la ligne compte des « virements » et non des opérations, une phrase sous la
  répartition dit ce qu'est un apport ou un versement, le détail d'une opération dit pourquoi elle compte, la
  pastille « i » de Revenus et de Dépenses le rappelle, et le réglage « Hors statistiques » d'un compte prévient.
  Nouvel article du manuel : « Apports et versements entre comptes ».

Comment Pécule retrouve les deux bouts d'un virement : deux opérations classées en mouvement interne, du même
montant, de sens opposé, sur deux comptes, à cinq jours d'écart au plus ; chacune n'a qu'un pendant, le plus proche
dans le temps. Si le compte d'en face n'est pas dans Pécule, le virement reste neutre.

Migration `0035_virements_entre_comptes` : la table `transfer_peers` (le compte d'en face de chaque virement
rapproché). Elle se déduit des opérations : Pécule la remplit à la première lecture et la tient à jour seul.

Pour qui écrit du code ou se sert de l'API : `LINE_KIND` et `IS_EXPENSE` deviennent `lineKind(comptes)` et
`isExpense(comptes)` (`src/server/stats.ts`) ; une répartition par catégorie rend ces lignes sous un identifiant
`virement:recu:<titulaire>` ou `virement:verse:<titulaire>`, que la liste des opérations accepte comme filtre
`category` ; une opération de la liste porte `transfer` quand elle compte ainsi, `counted_as` dans
`search_transactions`.

Essais : règles pures testées (rapprochement, noms, répartition) ; 771 tests ; sur une copie d'une base en service,
écart avant / après égal aux seuls virements qui franchissent la vue, pour deux membres et les deux périmètres ;
écrans vus sur téléphone et sur ordinateur (Mois, répartition, flux, détail d'une opération), en français, en anglais
et en allemand ; outils de l'assistant rejoués par le serveur MCP local, aux mêmes totaux que l'écran ; schéma de
départ régénéré et comparé.

## 1.37.5

L'installateur npm s'appelle « create-pecule ». Rien ne change pour une installation en service ; aucune migration,
aucun réglage nouveau.

- **`npm create pecule`.** Le registre npm refuse le nom « pecule », qu'il juge trop proche d'un paquet existant —
  pour tout le monde, si bien que personne d'autre ne peut le prendre non plus. L'installateur se publiera donc sous
  « create-pecule », dont la commande est `npm create pecule [dossier]` (ou `npx create-pecule [dossier] [options]`).
  Sans argument, il installe dans `./pecule` ; le mot « installer », que demandait la première forme de la commande,
  reste admis en tête ; `--version` seul rend la version de l'installateur, suivi d'un numéro il choisit la version
  de Pécule à installer.
- Le nom est réservé sur npm par un paquet d'attente. Le vrai installateur y sera publié à l'ouverture du dépôt :
  d'ici là, aucun guide n'annonce la commande.

Essais : tests de l'installateur (archive dépliée, empreinte refusée, version absente, dossier occupé), paquet
empaqueté puis installé hors du dépôt.

## 1.37.4

Plus rien dans le code ne nomme l'outil d'où une installation en particulier avait repris son historique. Rien ne
change à l'écran ; une migration, sans changement de structure ; aucun réglage nouveau.

- **Ce qu'une reprise d'historique écrit porte la valeur « reprise »**, la même pour tout foyer : origine et
  provenance du classement d'une opération, provenance d'un compte, d'un instantané du patrimoine, d'un document,
  d'une tâche de l'échéancier et d'un engagement. Ces valeurs ne s'affichent nulle part ; l'assistant, lui, les lit.
- La consigne de l'assistant ne renvoie plus à des fiches propres à une installation ; les commentaires du code
  décrivent une reprise « depuis un autre outil ».

Migration `0034_reprise_source` : elle renomme la valeur dans les lignes déjà en base (sept mises à jour, aucune
structure touchée, rejouable sans effet ; la date de modification des opérations est gardée). Une base qui n'a jamais
rien repris n'a aucune ligne concernée.

Pour celui qui pilote une reprise par l'API d'administration : la route des règles de classement s'appelle désormais
`POST /api/admin/import/merchant-rules`, et un document repris sans provenance indiquée reçoit « reprise ».

Essais : migration appliquée à une copie d'une base en service (2 180 lignes renommées dans six colonnes, aucune
laissée, second passage sans effet) ; schéma de départ régénéré et comparé.

## 1.37.3

Deux suites de la revue de sécurité. Aucune migration, aucun réglage nouveau.

- **Un secret de l'installation ne se remplace plus en silence (Docker).** Docker Compose lit les variables du
  terminal comme celles du fichier `.env` : un `API_TOKEN` exporté pour un autre projet devenait, sans un mot, le
  jeton d'administration de Pécule. Le service « reglages » refuse désormais de démarrer quand un secret reçu de
  l'environnement n'est pas celui que l'installation garde (jeton d'administration, jeton de synchronisation, code
  d'installation, mot de passe d'une base déjà créée) ; le message dit quelle variable retirer, et comment changer
  le secret exprès (`docker compose run --rm -e FORCE_SETTINGS=1 reglages`). Au premier démarrage, il nomme les
  secrets qu'il a repris de l'environnement plutôt que tirés. Le secret de chiffrement avait déjà son garde-fou.
  **Si tu changes un de ces secrets dans `.env`, il faut maintenant le demander exprès** (guide d'installation).
- **Marques reconnues** : les réseaux de transport et de vélos des grandes agglomérations rejoignent le référentiel
  (RATP, Île-de-France Mobilités, Vélib', RTM, Tisséo, TBM, Ilévia, Naolib, Irigo, STAR, CTS, Lignes d'Azur, TaM),
  avec Eau de Paris et Eaux de Marseille, et les abréviations d'autres caisses régionales de banque. Le
  référentiel ne penche plus vers une seule ville ; une marque qui n'était là que pour un foyer en est retirée (un
  foyer ajoute ses propres enseignes dans Réglages → Classement).

Essais : 760 tests ; garde-fou rejoué sur une installation Docker neuve (jeton exporté à l'installation : nommé ;
autre jeton ensuite : refusé, avec ou sans `SECRET_KEY` ; changement demandé exprès : pris).

## 1.37.2

Deux textes disaient d'où venaient les données d'une installation en particulier ; ils valent maintenant pour tout
foyer. Aucune migration, aucun réglage nouveau.

- **Patrimoine → Répartition** : devant un relevé ancien sans détail, la note dit seulement « Ce relevé ne détaille
  pas les poches. », sans nommer l'outil d'où il avait été repris.
- **Projections** : la note sous les hypothèses est la même partout, « Hypothèses à revoir chaque semestre. » ; elle
  ne promet plus une tâche de rappel que Pécule ne crée pas lui-même.
- L'assistant ne cite plus cet outil quand il décrit ce que range le coffre (consigne, `search_documents`, état des
  données).

## 1.37.1

Le plafond du mois pour l'IA peut désormais tout arrêter, assistant compris. Rien ne change tant que la nouvelle case
n'est pas cochée ; aucune migration, aucun réglage d'hébergement nouveau.

- **« Au plafond, tout mettre en pause, l'assistant compris ».** Réglages → Coût de l'IA, sous le plafond du mois :
  jusqu'ici, le plafond prévenait l'administrateur et pouvait mettre en pause les lectures de fond, mais l'assistant
  répondait toujours — une session laissée ouverte pouvait donc dépenser sans borne. Avec cette case, l'assistant,
  le mode vocal, le classement par l'IA et la lecture des fichiers déposés attendent eux aussi le mois suivant, ou
  un plafond relevé. Un fichier déposé pendant la pause est gardé (privé à celui qui le dépose), sans être lu ; une
  action que l'assistant avait déjà proposée se confirme encore. L'assistant répond alors que l'IA est en pause, et
  l'administrateur relève le plafond à l'écran.
- **En mode démo, l'assistant s'arrête toujours au plafond**, que la case soit cochée ou non : une démonstration ne
  dépense pas au-delà de ce que le foyer s'est fixé.
- La notification « plafond atteint » dit ce qui attend ; l'assistant et le serveur MCP lisent et règlent ce choix
  (`pause_everything_when_reached`, `ai_pause_all`).

Pour celui qui publie : les versions du dépôt sont désormais immuables (réglage de GitHub) — relancer la publication
d'une version déjà publiée ne remplace plus ses pièces jointes, et le flux le dit au lieu d'échouer.

Essais : règle pure testée (`budgetStops`) ; 13 scénarios rejoués contre une instance locale avec un fournisseur d'IA
factice (aucun appel sortant tenté pendant la pause) ; écran contrôlé sur téléphone et ordinateur.

## 1.37.0

Une visite guidée fait le tour de l'appli dans l'appli elle-même, et les thèmes de l'année ne s'activent plus
d'eux-mêmes. Aucune migration, aucun réglage nouveau.

- **Visite guidée.** Une entrée « Visite guidée », en bas du menu sous l'assistant (sur téléphone : dans « Tout
  Pécule »), pose un voile sur l'écran, éclaire tour à tour les vrais éléments de l'appli et dit en deux phrases à
  quoi chacun sert. Sur ordinateur : le tableau de bord, chaque famille du menu — son écran s'ouvre derrière la
  bulle —, puis la recherche, Foyer / Moi, le mode discret, le « ? » et l'assistant. Sur téléphone : les onglets,
  l'assistant, puis les boutons du haut. Elle ne passe que par les écrans que le foyer a gardés, ne modifie rien,
  ramène à l'écran d'où l'on est parti, et se rejoue autant qu'on veut — en mode démo aussi, pour montrer Pécule.
- Au clavier : → ou Entrée pour la suite, ← pour revenir, Échap pour quitter ; toucher l'endroit éclairé passe aussi
  à la suite. La recherche (« visite ») la lance, comme la dernière étape de la présentation de bienvenue, qui la
  propose à chaque nouveau membre.
- **Les thèmes de l'année sont sur « Aucun » au départ.** Fêtes et saisons ne changent plus l'allure de l'appli
  d'elles-mêmes : chacun les active sur son appareil (Réglages → Apparence → Thèmes de l'année). Un appareil où ce
  réglage n'avait jamais été touché revient donc à l'allure de tous les jours ; un appareil qui avait choisi « Fêtes
  et saisons » ou « Fêtes seulement » garde son choix. Les anniversaires suivent le même réglage : Réglages le
  rappelle quand les thèmes sont coupés sur l'appareil.
- **Le coffre « Sable » partout au départ.** Sans thème, le logo affiché est le coffre de tous les jours sur son fond
  d'origine : à la connexion, dans la présentation de bienvenue, en haut du menu et dans l'onglet du navigateur.
- L'assistant ne cite plus l'unité amusante du thème du moment qu'à qui affiche ce thème : l'écran dit au serveur le
  réglage de l'appareil à chaque requête.
- **Sur téléphone, « tirer pour actualiser » aboutit de nouveau.** Le geste s'arrêtait au premier mouvement du doigt :
  la pastille apparaissait, puis rien. Tirer l'écran d'un onglet principal vers le bas relit les banques, comme le
  bouton de synchronisation.
- Réglages → Comptes et connexions : les pastilles « Gratuit » et « Abonnement payant » de l'encart « Quelle source
  choisir ? » ont le contraste voulu.
- En anglais, la présentation de bienvenue s'appelle désormais « introduction », pour ne pas la confondre avec la
  visite guidée (« guided tour »).
- Pour qui développe : les étapes et la place de la bulle sont des règles pures et testées (`src/lib/tour.ts`) ; un
  repère de la coquille se marque `data-tour` (un test vérifie que chaque étape a le sien) ; le composant est
  `src/client/components/Tour.tsx`, chargé à la demande. Le réglage d'origine des thèmes est `DEFAULT_SEASON_MODE`
  (`src/lib/seasons.ts`), lu de la même façon par `public/theme-init.js` (un test compare) ; l'écran l'envoie au
  serveur dans l'en-tête `X-Themes` (`src/server/themes.ts`), à côté de `X-Langue` et `X-Perimetre`.

## 1.36.1

Version de sécurité, issue d'une revue complète avant diffusion : aucune faille joignable sans être membre du foyer,
mais plusieurs défauts entre membres, dans l'assistant et dans la chaîne de publication. Aucune migration ; un seul
changement de valeur par défaut (`NODE_ENV`, ci-dessous).

- **La déclaration d'impôt d'un membre reste la sienne.** À la relecture d'un avis dans l'import massif, le choix
  « Déclaration » proposait tous les membres : un membre pouvait ainsi lire les chiffres de la déclaration
  personnelle d'un autre (dans les écarts affichés), puis l'écraser en validant. Celui qui relit ne retient plus que
  la déclaration commune ou la sienne ; un avis au nom d'un autre membre lui est renvoyé.
- **Un document que l'IA n'a pas reconnu reste privé.** Déposé alors que l'IA est absente ou en panne, un bulletin de
  paie devenait commun au foyer. Il appartient désormais à celui qui le dépose, qui le partage depuis sa fiche.
- **Couper d'un coup les accès d'un membre.** Réglages → Compte et sécurité : sur la ligne d'un autre membre,
  l'administrateur a « Couper ses accès » (appareil perdu, départ du foyer). Retirer ses clés d'accès fermait ses
  sessions, mais son lien de calendrier, ses jetons de dépôt et ses applications connectées restaient valides.
- **La mémoire de l'assistant passe par « Confirmer ».** Il retenait un fait sans rien demander : un texte venu
  d'ailleurs — le libellé d'un virement, un document déposé — pouvait s'y faire inscrire et orienter toutes les
  conversations suivantes. Il propose maintenant la phrase exacte, que tu confirmes ; oublier un fait aussi.
- **Une confirmation montre tout ce qu'elle écrit.** Notes, résumé, hypothèses : tout texte libre d'une action
  s'affiche dans sa confirmation (au lieu de « notes réécrites »), et un objectif modifié y est nommé, statut et
  placement lié compris.
- **Entre membres, ce qui est privé le reste aussi par les détours** : libellés d'articles d'une facture privée
  (outil `get_transaction`), nom et montants d'un engagement privé (prélèvements, import d'un contrat), valeur d'un
  placement privé rattaché à un bien ou à un objectif commun, facture privée reliée à une opération par le dépôt du
  même fichier, résultat de la synchro crypto (rendu au seul titulaire), comptages de l'assistant.
- **Mode démo** : il ne lit plus les connexions bancaires réelles (Finta), ne ferme plus les vraies sessions par
  « Déconnecter mes autres appareils », ne fait plus chercher le logo d'une crypto inventée, et une annulation
  enregistrée en démo ne se rejoue plus sur la vraie base.
- **Applications connectées (OAuth) et serveur MCP** : une application ne reçoit jamais plus que ce qu'elle demande
  (les actions ne se proposent que si elle les demande, et l'écran dit qu'elles comprennent des suppressions et des
  réglages) ; un programme de l'ordinateur ne s'affiche plus sous le nom d'un assistant reconnu ; les lots de
  messages sont bornés (20, exécutés un à un) et le débit limité par accès ; deux renouvellements simultanés d'un
  jeton n'aboutissent plus tous deux ; l'enregistrement ouvert ne peut plus remplir la base ; la version en service
  n'est dite qu'à l'administrateur ; une erreur inattendue d'un outil ne cite plus la requête.
- **Restauration d'une sauvegarde** : la session ouverte avec le code d'installation se ferme dès qu'un foyer existe
  (elle valait six heures, et pouvait encore faire passer le service en maintenance) ; les tailles qu'annonce une
  archive sont bornées avant toute réservation de mémoire ; les instructions d'une archive n'admettent que des
  valeurs écrites en clair et une structure qui ne lit aucune autre base. Ne restaure que tes propres archives : une
  sauvegarde porte aussi les accès (clés, jetons, applications connectées).
- **Requêtes sortantes** : le stockage extérieur n'admet `http://` que vers un appareil du réseau du serveur (un
  NAS), jamais d'identifiants dans l'adresse ; l'adresse d'un fournisseur d'IA saisie à la main est recontrôlée à
  chaque appel, sans suivre de redirection ; celle d'un abonnement aux notifications avant chaque envoi ; les
  téléchargements de logos s'arrêtent à leur taille maximale ; la lecture Finta a un délai.
- **Un motif de libellé que la base refuse** n'est plus enregistré (il faisait échouer chaque enregistrement
  d'engagement suivant).

Pour celui qui héberge :

- **`NODE_ENV` vaut « production » sans rien dire** (c'était « development ») : une installation dont le `.env`,
  écrit à la main, n'avait pas cette ligne ne tourne plus en mode développement. Rien ne change pour une
  installation réglée par `setup.mjs` ou par Docker ; le développement (`pnpm dev`) le demande déjà.
- **Docker** : conteneurs sans droits superflus (`no-new-privileges` partout, aucune capacité pour le serveur, trois
  pour le service « reglages »), administrateur de la base joignable depuis son seul conteneur (installations
  neuves), image de base épinglée par son empreinte. Essayé sur une installation neuve, puis à un second démarrage.
- **Publication** : actions des flux épinglées par l'empreinte de leur commit et suivies par Dependabot ;
  `latest`, `1` et `1.36` ne reculent plus quand une ancienne version est republiée ; attestation de provenance de
  l'archive et de l'image dès que le dépôt est public (`gh attestation verify`, guide de mise à jour) ; plus de cache
  partagé ni de jeton laissé dans le dépôt cloné pendant le build.
- **Installation** : `setup.mjs` lit l'adresse de la base dans `PECULE_BASE` (hors des arguments de la commande) et
  écrit `.env` d'un seul geste, déjà fermé ; l'installateur refuse un miroir en `http://` ; le guide dit de fermer le
  port du serveur au pare-feu hors Docker ; `AGENTS.md` ne fait plus lire le `.env` à l'agent.

Essais : 739 tests ; 34 scénarios rejoués contre une instance locale (membre contre membre, démo, OAuth, serveur
MCP, restauration) ; installation Docker neuve ; écrans contrôlés sur téléphone et ordinateur.

## 1.36.0

Une présentation de bienvenue accueille chaque nouveau membre à sa première connexion, et le mène jusqu'à sa banque
reliée. Rien ne change pour les membres déjà inscrits ; aucune migration, aucun réglage nouveau.

- **Une présentation à la première connexion.** Sa clé d'accès à peine créée, le nouveau membre voit Pécule s'ouvrir
  sur quelques étapes courtes, en plein écran : l'accueil, les repères pour ne pas se perdre — le menu, la recherche,
  le « ? » de chaque écran, l'assistant, montrés sur une maquette de l'appli telle qu'il l'a sous les yeux, ordinateur
  ou téléphone —, ses comptes, puis ce qu'il peut faire ensuite. Elle se passe d'un geste, se reprend à l'étape où on
  l'a laissée, d'un appareil à l'autre, et ne revient plus une fois finie. La langue se choisit dès le premier écran.
- **Le foyer se règle en chemin.** Celui qui installe Pécule y choisit le pays, la devise et les écrans à suivre. Sur
  une installation neuve, pays, devise et fuseau horaire sont proposés d'après son appareil (le fuseau s'affiche
  quand il n'est pas celui, habituel, du pays) ; hors de France, les écrans Impôts et Retraite, qui lisent des
  documents français, sont décochés d'avance. Le menu se dessine à mesure qu'il coche. Rien n'est enregistré avant
  « Continuer ». Un membre invité ne voit pas cette étape, et un foyer qui a déjà des comptes garde son pays et sa
  devise.
- **Relier sa banque, pas à pas.** À l'étape « Tes comptes », on choisit : relier sa banque, importer un fichier, ou
  plus tard. Relier ouvre un guide d'Enable Banking en quatre temps — créer son application, y relier ses comptes,
  donner sa clé à Pécule, autoriser la lecture — qui suit ce que Pécule constate : chaque temps franchi se coche,
  l'adresse de retour se copie d'un geste, et le fichier de clé téléchargé chez Enable Banking se dépose tel quel
  (Pécule y lit l'identifiant de l'application et la clé). Au retour de la banque, la présentation reprend où elle en
  était et guette l'arrivée des comptes.
- **Le même guide dans les Réglages.** Réglages → Comptes et connexions, bloc « Enable Banking », montre ce guide tant
  qu'aucune banque n'est reliée — aussi pour un membre qui relie des comptes à son seul nom, tant que sa propre
  application n'a rien relié. Ce qu'Enable Banking répond de travers s'affiche en tête du guide. Rien ne change pour
  un foyer déjà relié.
- **À revoir quand on veut** : par la recherche (« Présentation de Pécule »), par la carte « Bien démarrer » de
  l'accueil ou par l'article « La présentation de bienvenue » du manuel. Elle n'existe pas en mode démo.
- Des mouvements sobres : le coffre de l'écran de connexion glisse jusqu'à la présentation, puis va se ranger dans le
  menu ; rien ne bouge pour qui a demandé moins d'animations à son appareil. Au clavier, Entrée continue, les flèches
  changent de choix et le focus suit l'étape du guide qui s'ouvre. La sortie n'attend pas le serveur : un réseau lent
  ne laisse personne devant un écran vide.
- Les membres déjà inscrits ne la voient pas s'ouvrir : elle n'attend que ceux qui créent leur première clé d'accès
  à partir de cette version.
- Pour qui développe : les règles (étapes, réglages proposés, avancement du guide) sont pures et testées dans
  `src/lib/onboarding.ts` ; l'état « à accueillir » est gardé par membre dans `app_kv` (`src/server/welcome.ts`),
  toujours dans la vraie base ; l'écran est `src/client/pages/Onboarding.tsx`, le guide
  `src/client/components/BankGuide.tsx`. L'état d'Enable Banking dit désormais avec quelle application chaque accord
  a été donné (`own` : celle du membre, sinon celle du foyer).

## 1.35.0

D'autres assistants que Claude se connectent à Pécule, chacun pour la vue d'un membre. Rien ne change pour les accès
déjà accordés ; aucune migration.

- **ChatGPT, Mistral Le Chat et Perplexity** ouvrent le même écran d'accord que Claude — lecture seule, ou lecture
  et actions — au lieu de demander un jeton d'administration, qui donnait tous les droits. Il suffit d'ajouter
  l'adresse du serveur MCP dans l'assistant (Réglages → Comptes et connexions → Applications connectées la donne).
- **Tout assistant installé sur l'ordinateur** se connecte aussi : Codex, Cursor, Visual Studio Code, Gemini CLI,
  Zed, Goose, ou n'importe quel client relié par `mcp-remote`. Pécule l'annonce comme « un programme de cet
  ordinateur » et cite le nom qu'il se donne, sans pouvoir le vérifier. Essayé pour de vrai avec Codex et avec
  `mcp-remote`.
- **Le nom affiché vient de l'adresse où tu retournes**, plus de ce que le client dit de lui-même : un client qui se
  dirait « Claude » mais reviendrait ailleurs ne peut pas s'afficher comme Claude. L'écran rappelle de n'accepter
  qu'une connexion que tu viens de lancer toi-même.
- Toute autre adresse de retour reste refusée, y compris les adresses relais que certains éditeurs publient (elles
  renvoient le code vers une cible nommée dans le lien). Un assistant auto-hébergé (LibreChat, Open WebUI, n8n) passe
  encore par un jeton d'administration.
- Sécurité des requêtes sortantes : une adresse IPv4 écrite sous forme IPv6 (« ::ffff:7f00:1 ») est reconnue comme
  privée, où qu'elle serve (logos, notifications, fournisseur d'IA réglé à la main).
- Pour qui développe : un assistant s'ajoute d'une ligne dans `src/lib/mcp-clients.ts`, avec l'adresse de retour
  qu'il publie. Le document d'identité d'un client (`client_id` = URL) se lit sur tout hôte public, à l'adresse
  contrôlée, sans suivre de redirection, dans une taille et un délai bornés ; un enregistrement dynamique ne garde
  que les adresses admises.
- Paquet npm « pecule » : l'installateur est écrit (`scripts/pecule.mjs`, fabriqué par
  `node scripts/paquet.mjs --npm`). Il télécharge l'archive de la dernière version, contrôle son empreinte et la
  déplie ; il sera annoncé dans les guides quand le nom sera publié sur npm.

## 1.34.1

Une installation neuve démarre sur toutes les bases annoncées. Rien ne change pour une installation en service ;
aucune migration.

- **MariaDB 10.6 à 10.9 et MySQL 8 : le premier démarrage échouait.** Le schéma de départ donnait à dix tables une
  collation que seule MariaDB 10.10 et plus connaît (`utf8mb4_uca1400_ai_ci`, celle du serveur sur lequel le fichier
  avait été écrit) : la base s'arrêtait sur « Unknown collation » et restait à moitié créée. Toutes les tables portent
  désormais la collation de Pécule (`utf8mb4_unicode_ci`), une table créée par une migration la reçoit quel que soit
  le serveur, et la vue des opérations s'écrit avec le `NOT` de la norme. Essayé sur une base vide avec MariaDB 10.6,
  10.11 et 11.8 et avec MySQL 8.4 : mêmes réponses, écran par écran, sur les quatre.
- **Un premier démarrage interrompu se reprend.** Si la création de la base s'arrête en route (serveur coupé,
  instruction refusée), le démarrage suivant la reprend là où elle s'était arrêtée, au lieu de prendre la base à
  moitié créée pour une ancienne installation.
- Les contrôles automatiques démarrent désormais Pécule sur MariaDB 10.6 et sur MySQL 8.4, en plus de MariaDB 11.8.

## 1.34.0

Installer Pécule devient l'affaire d'un fichier et de trois commandes — ou d'une phrase dite à son assistant IA.
Rien ne change pour une installation en service ; aucune migration.

- **Docker : le fichier `compose.yaml` suffit.** Ni dépôt à cloner, ni Node sur la machine, ni fichier `.env` à
  écrire : `docker compose up -d` tire lui-même les secrets de l'installation et les garde dans un volume
  (`pecule-reglages`). Un fichier `.env` reste possible — deux lignes pour un serveur en https (`APP_URL`,
  `COMPOSE_PROFILES=https`) — et ce qu'il donne l'emporte toujours : une installation existante garde ses secrets, sa
  base et ses volumes. Essayé avec Docker Compose 2.9 et 2.20 (ceux de bien des NAS) comme avec la version courante.
  Des garde-fous : relancé d'un dossier qui n'a pas le `.env` de l'installation, Pécule refuse de démarrer plutôt
  que de changer d'adresse en silence ; une variable du terminal ne peut ni lui donner un secret trop court pour
  être le sien, ni remplacer celui qui chiffre les clés gardées en base ; et une base déjà là dont les réglages ne
  sont pas donnés n'en reçoit jamais de nouveaux.
- **Un lien pour le premier démarrage.** `node scripts/lien.mjs` (avec Docker :
  `docker compose exec pecule node scripts/lien.mjs`) attend que Pécule soit prêt et donne le lien à ouvrir : il porte
  le code d'installation, et l'écran « Bienvenue dans Pécule » ne demande plus que ton prénom. Ouvert sans ce lien,
  l'écran affiche la commande qui le donne. La même commande dépanne un premier membre resté sans clé d'accès (page
  fermée trop tôt).
- **Archive prête à l'emploi.** Chaque version joint `pecule.tar.gz` et `pecule.zip` : le serveur déjà construit et
  ses dépendances, pour un hébergement Node.js sans Docker — ni build, ni pnpm. `node scripts/maj.mjs` met à jour une
  installation faite ainsi (archive téléchargée, empreinte contrôlée, version d'avant gardée dans `.avant-maj`), ou
  prend une archive déjà téléchargée par `--archive`.
- **Les formats sont joints à chaque version** sur GitHub (`compose.yaml`, les deux archives, `SHA256SUMS`), sous des
  noms qui ne changent pas : la dernière version se télécharge toujours à la même adresse. Les notes d'une version
  commencent par un tableau « Installer ou mettre à jour ».
- **Installer par son assistant IA, quel qu'il soit.** `AGENTS.md` est une marche à suivre complète, lisible par son
  adresse sans cloner le dépôt ; la consigne à coller est dans le README et dans
  `docs/guide/installer-avec-une-ia.md`. La compétence `pecule` s'installe par `npx skills add`, `gh skill install`
  ou le catalogue de plugins de Claude Code.
- **La mise à jour affichée est celle de ton installation** : Réglages → Suivi technique donne
  `docker compose pull && docker compose up -d` avec Docker, `node scripts/maj.mjs` sinon.
- **Image plus légère** : elle n'emporte plus que ce que le serveur charge (ses dépendances passent de 211 à 53 Mo).
- `doctor`, `lien`, `maj` et `importer` lisent les réglages où qu'ils soient (fichier `.env`, volume, conteneur) ;
  `doctor` dit « rien n'est installé ici » plutôt qu'une erreur, et un réglage qui manque au démarrage est nommé en
  clair. `setup` et `doctor` essaient la base elle-même (joignable, version, vide ou non) : une adresse fausse se voit
  avant le premier démarrage. Devant un serveur réglé par les variables de son hébergeur, `doctor` le dit et ne
  conseille plus d'écrire un fichier `.env`, et `setup` refuse d'en écrire un à côté de lui. L'import d'un dossier de
  documents se lance aussi dans le conteneur.

Pour celui qui héberge :

- Avec Docker, le projet Compose s'appelle désormais `pecule` où que soit rangé `compose.yaml`. Une installation
  faite dans un dossier d'un autre nom retrouve ses volumes par `COMPOSE_PROJECT_NAME=<nom du dossier>` dans `.env`.
- `compose.yaml` ne lit plus `PECULE_ENV_FILE` (un autre fichier que `.env` : `docker compose --env-file`), et ne
  transmet plus au conteneur `PORT` ni `DATABASE_URL` écrits dans `.env` : le port du conteneur et la base sont ceux
  de `compose.yaml`.
- `setup.mjs --docker` inscrit `COMPOSE_PROFILES=https` pour une adresse publique : `docker compose up -d` suffit
  ensuite (`--proxy` s'il y a déjà un proxy https devant Pécule).
- Développement : la base locale (`pnpm local base`) a son propre projet Compose, `pecule-local` ; son conteneur y
  passe au premier lancement, ses données ne bougent pas.

## 1.33.0

- **L'assistant tient à jour les faits clés d'un bien.** Ce que la fiche d'un bien affiche sous « Faits clés »
  (diagnostic, assurance, copropriété, travaux…) se corrige, s'ajoute ou se retire en le demandant à l'assistant —
  « note que le diagnostic de l'appartement d'Angers est passé en C » —, avec la même confirmation que le reste. Un
  fait corrigé garde sa place dans la fiche et prend la date du jour ; un fait nouveau s'ajoute à la fin.
- **Corrigé : noter quelque chose sur un bien échouait.** L'outil `update_property` acceptait des « notes », alors
  qu'un bien n'a jamais eu de notes en base : la demande était annoncée, puis l'écriture échouait. Le paramètre
  disparaît au profit des faits clés (`facts`), que la fiche montre. Les colonnes qu'un outil d'édition écrit sont
  désormais comparées au schéma par un test (`src/server/tools/edition-columns.ts`).
- Aucune migration, aucun réglage nouveau.

## 1.32.1

- **Dossier des sauvegardes du serveur : une seule règle.** Le serveur range ses sauvegardes dans
  `~/pecule-sauvegardes/<adresse de l'appli>`, sauf si `BACKUP_DIR` en donne un autre — et c'est par `BACKUP_DIR` que
  `compose.yaml` désigne le volume `pecule-sauvegardes` de Docker. Deux cas particuliers de la 1.31.0 disparaissent :
  une installation Node.js qui avait déjà des archives dans `data/sauvegardes` ne garde plus ce dossier (elle passe
  au dossier du compte ; déplacez-y les anciennes archives pour les revoir dans l'appli), et le serveur ne cherche
  plus à deviner s'il tourne dans un conteneur. `data/sauvegardes` ne reste qu'en repli, quand le compte du serveur
  n'a pas de dossier personnel où écrire.
- Avec Docker, un `BACKUP_DIR` écrit dans `.env` est sans effet : pour ranger les archives ailleurs, on change dans
  `compose.yaml` ce qui est monté sur `/app/data/sauvegardes`.

## 1.32.0

Suite de la reprise d'un historique par les relevés : cartes à débit différé, longs relevés, classement par l'IA.

- **Classement en lot proposé par l'IA.** Sur l'écran « À classer », « Proposer un classement » demande à ton
  fournisseur d'IA une catégorie pour chaque libellé encore sans catégorie, les plus fréquents d'abord (120 libellés
  par demande), d'après tes catégories et ce que tu as déjà classé toi-même. Tu relis, tu changes une catégorie, tu
  décoches — une supposition n'est jamais cochée d'office —, puis tu appliques : rien n'est classé avant, seules des
  opérations sans catégorie sont touchées, et l'application s'annule. « Retenir ces choix » crée une règle par
  libellé. Fermé en mode démo ; coût compté à part dans Réglages → Coût de l'IA (« Classement d'opérations »).
- **Cartes à débit différé dans les relevés.** Un achat par carte garde son jour d'achat quand le relevé l'imprime
  (« FACT 120117 », « CARTE 12/01 ») : le réglage « jour d'achat ou jour du débit » s'applique à l'historique repris.
  Quand le compte ne porte que le total du mois et que le détail des achats est imprimé à part, ce détail devient un
  compte de carte — ses achats doivent faire le total prélevé, ils sont écrits le jour du prélèvement avec leur jour
  d'achat, comme pour une carte lue à la banque — et le total écrit sur le compte est rangé en mouvement interne, que
  le compte ou la carte soit validé en premier : les achats ne comptent qu'une fois.
- **Relevés de plus de 40 pages.** Ils sont découpés en tranches de 25 pages lues l'une après l'autre telles
  qu'elles sont imprimées, puis réunies, au lieu d'être lus par leur texte où débits et crédits se mêlent.
- **Confirmation avant de valider un fichier dont un contrôle ne passe pas** (un relevé qui ne tombe pas juste, un
  compte non choisi) : ce qui serait écrit est peut-être faux, Pécule le dit avant d'écrire.
- **Historique des soldes.** Le solde de fin d'un relevé s'inscrit aussi pour un compte relié à une banque, là où
  elle n'a rien donné ; un solde venu d'elle n'est jamais remplacé, et annuler la validation le retire.
- Après la validation de relevés ou d'un export de la banque, l'import renvoie vers « À classer ».
- Manuel : article « Faire proposer un classement par l'IA » ; articles des relevés, du tri et des cartes à débit
  différé complétés.

Une dépendance nouvelle : `pdf-lib` (découpe des PDF). Aucune migration, aucun réglage nouveau.

## 1.31.0

Les sauvegardes du serveur survivent à une mise à jour chez tous les hébergeurs, sans aucun réglage.

- **Le dossier des sauvegardes se choisit tout seul.** Les sauvegardes que le serveur écrit lui-même — avant une
  mise à jour qui change la base, et chaque nuit si l'administrateur le demande — allaient dans `data/sauvegardes`,
  à l'intérieur de l'installation. Or beaucoup d'hébergeurs Node.js installent chaque nouvelle version dans un
  dossier neuf : les archives disparaissaient à la mise en ligne suivante, à moins de régler `BACKUP_DIR`. Elles vont
  désormais dans `~/pecule-sauvegardes/<adresse de l'appli>`, dans le dossier personnel du compte qui fait tourner
  Pécule, hors de l'installation. Il n'y a rien à créer ni à régler.
- **Rien ne change pour une installation en service** : avec Docker, le dossier reste le volume
  `pecule-sauvegardes` ; une installation Node.js qui a déjà des archives dans `data/sauvegardes` garde ce dossier ;
  `BACKUP_DIR`, quand il est donné, l'emporte toujours. Sans dossier personnel inscriptible, le serveur se replie sur
  `data/sauvegardes`, et `doctor` le signale.
- **Réinstaller au même endroit retrouve ses archives** : sur le même compte et à la même adresse, l'écran
  « J'ai une sauvegarde : la restaurer » propose celles de l'installation précédente.
- Le dossier utilisé est affiché par Réglages → Compte et sécurité, par `node scripts/doctor.mjs` (avec sa raison)
  et dans le journal du serveur au démarrage. Pécule le crée fermé aux autres comptes de la machine.
- `node scripts/maj.mjs` dépose sa sauvegarde dans ce même dossier quand le serveur tourne sur la même machine sans
  Docker : elle figure alors avec les autres dans l'appli.
- Guide : « Où le serveur garde ses sauvegardes », dans `docs/guide/installation.md`. Aucune migration, aucun réglage
  nouveau.

## 1.30.1

Logo : l'icône choisie est celle que reçoit le Dock du Mac, et le coffre d'origine passe au fond « Sable ».

- **L'icône du Dock est enfin celle qu'on a choisie.** Ajouté au Dock depuis Safari, Pécule gardait le coffre
  d'origine quel que soit le choix fait dans Réglages → Apparence : Safari retient le manifeste et l'icône écrits
  dans la page telle que le serveur l'envoie, pas ceux que le script d'apparence y met ensuite. Le choix de
  l'appareil est maintenant recopié dans un cookie (`pecule_icone`, un identifiant de la liste des logos, rien
  d'autre) et le serveur écrit la page avec ce manifeste et cette icône. Après un changement de logo : recharger la
  page, puis Fichier → « Ajouter au Dock » ; une icône déjà dans le Dock garde son dessin, il faut la supprimer
  d'abord. Réglages et le manuel le disent.
- **« Sable » est le logo d'origine**, à la place de « Pétrole » : page, onglet, manifeste, icône d'une
  installation, notifications. Un appareil qui avait choisi un fond le garde ; un appareil qui n'avait rien choisi
  passe au sable (« Pétrole » reste proposé dans Réglages → Apparence → Logo).

Aucune migration, aucun réglage nouveau.

## 1.30.0

Patrimoine : un placement peut suivre les versements qu'il rapporte.

- **Versements reçus d'un placement.** Les coupons d'une obligation, des intérêts, ce qu'une plateforme reverse :
  dans la fiche d'un placement, « Suivre les versements reçus » demande un texte présent dans le libellé de ces
  entrées d'argent, et Pécule les retrouve dans les opérations — rien n'est recopié. La fiche montre le dernier
  versement, ce qui a été reçu sur douze mois, le total de chaque année et, quand les versements remontent à un an,
  le rendement (ce qui a été reçu sur douze mois, rapporté à la valeur). « Voir ces opérations » en ouvre la liste.
- **Une valeur qui se met à jour seule.** Pour un portefeuille vidé à chaque versement, « Valeur = dernier
  versement » remplace la saisie : la valeur du placement devient le dernier versement reçu, relue après chaque
  synchronisation. C'est une estimation de ce qu'il contient entre deux versements, et la fiche le dit. Un placement
  suivi ainsi n'est plus rappelé dans « À traiter » pour sa valeur trop ancienne.
- Même fiche sur ordinateur et sur téléphone. L'assistant lit le réglage (`get_wealth`) et peut le changer
  (`update_asset` : `payout_match`, `value_follows_payouts`), après confirmation.
- Manuel : nouvel article « Suivre les versements d'un placement ».

Migration `0033_actif_versements` (une colonne, `assets.payout_match`). Aucun réglage nouveau ; rien ne change pour
un placement sans texte de versements.

## 1.29.2

- Sécurité : `express-rate-limit` passe en 8.7.5 (alerte de l'hébergeur, GHSA-cppf-2hm6-mrvm, gravité modérée). La
  faille permettait de désactiver une limite de débit laissée à sa valeur par défaut, à condition d'avoir déjà
  corrompu le prototype des objets du serveur. Pécule n'y était pas exposé — chacune de ses limites est écrite
  explicitement —, la mise à jour retire l'alerte et la question.

## 1.29.1

Téléphone : le mois reste sous la main, la bascule Foyer / Moi ne bouge plus.

- **Changer de mois sans remonter.** Sur l'écran Mois, la rangée qui porte le mois affiché et ses deux flèches reste
  sous la barre du haut quand on fait défiler : on passe d'un mois à l'autre depuis le bas de l'écran, pour comparer
  la frise ou les dépenses cumulées de deux mois sans perdre sa place.
- **Foyer / Moi sans décalage.** Sur Revenus et Impôts, la phrase sous le titre partageait sa ligne avec la bascule :
  plus longue dans une vue que dans l'autre, elle passait sur une ligne de plus et tout l'écran descendait, bascule
  comprise. À droite d'un titre, un bouton reste désormais sur la ligne du titre et la phrase passe dessous, sur
  toute la largeur — sur tous les écrans du téléphone. La phrase d'Impôts en vue « Moi » est raccourcie pour tenir
  sur une ligne.

Aucune migration, aucun réglage nouveau.

## 1.29.0

- **« Essentiel » devient l'agencement de départ**, sur ordinateur comme sur téléphone : quatre chiffres clés, la
  courbe du patrimoine, l'anneau des dépenses, les comptes en bref, « À traiter » et les prochaines échéances —
  un seul écran. Il passe en tête des modèles. Sur téléphone : ce qui est disponible, les comptes en bref, ce qui
  est dépensé et les opérations à classer.
- Qui a déjà arrangé son tableau de bord ou son accueil garde le sien, tel quel. Qui ne l'a jamais touché passe à
  l'essentiel ; « Vue d'ensemble », dans les modèles, rend l'écran d'avant.

## 1.28.0

- **Tableau de bord allégé.** Il donnait beaucoup à lire et presque rien à voir : la vue d'ensemble de la démo
  comptait 323 mots et 77 montants pour un seul graphique, sur trois écrans de haut. Elle en compte 174 et 52, sur
  moins de deux.
- **Des dessins à la place des phrases.** Les dépenses du mois et la répartition du patrimoine se lisent en anneau,
  le total au centre. Sous un chiffre clé, une petite courbe de ses dernières semaines ou une jauge (ce que les
  dépenses ont pris des revenus, la part du capital remboursée) ; d'où vient le chiffre se lit dans sa pastille
  « i ».
- **L'essentiel ou le détail, carte par carte.** En mode construction, « Comptes », « Dernières opérations »,
  « Prochaines échéances », « Dépenses du mois par poste » et « Répartition du patrimoine » ont un bouton pour
  passer de l'essentiel (un graphique, quelques lignes) au détail (la liste complète). « Comptes » réduit à
  l'essentiel : un total par groupe, une barre, l'encours des cartes et les comptes signalés.
- **Modèle « Essentiel »** : quatre chiffres, la courbe du patrimoine, l'anneau des dépenses, les comptes en bref et
  ce qui demande ton attention — un seul écran. Les autres modèles tiennent en dix cartes au plus ; « Vue
  d'ensemble » n'affiche plus d'emblée « Où part l'argent », « Le chiffre du moment » et « Résumé de la semaine »,
  qui attendent dans « Ajouter ».
- Un tableau de bord déjà arrangé garde ses cartes et leur ordre ; ses listes d'opérations et d'échéances passent à
  l'essentiel et ses répartitions en anneau, « Comptes » reste détaillé. Chaque carte se remet en détail d'un
  bouton.
- Sur téléphone : modèle « Essentiel » et bloc « Comptes en bref » (dans « Ajouter »).

## 1.27.1

Crypto : un portefeuille marqué « à vérifier » ne reste plus bloqué.

- **Confirmer qu'un portefeuille a bien changé.** Quand CoinStats rend un portefeuille vide, ou bien plus bas qu'à la
  lecture d'avant, Pécule garde ses positions et le marque « à vérifier », au cas où sa connexion serait cassée. S'il
  a vraiment été vidé ou vendu, rien ne permettait de le dire : il restait « à vérifier », ses anciennes positions
  comptées pour toujours — et parfois deux fois, quand elles étaient parties vers un autre portefeuille suivi. L'écran
  Crypto l'explique désormais sous le portefeuille, et « C'est exact » confirme la nouvelle valeur : CoinStats est
  relu aussitôt et les positions sont mises à jour.
- **Un portefeuille écarté repart de zéro.** Décocher un portefeuille oublie sa valeur d'avant : recoché, il est relu
  tel que CoinStats le rend, sans rester « à vérifier ».
- Manuel : l'article « Suivre ses cryptomonnaies » décrit le garde-fou et sa confirmation.

Aucune migration, aucun réglage nouveau.

## 1.27.0

Reprendre l'historique d'un compte en déposant ses relevés en PDF dans le coffre.

- **Un relevé de plusieurs comptes donne une proposition par compte.** Jusque-là, seul le premier compte d'un
  relevé qui en portait plusieurs (un compte courant et des livrets) était lu, sans que rien ne le dise. Chaque compte
  a désormais sa ligne dans l'import, avec ses soldes, ses opérations et ses contrôles.
- **Le compte se choisit une fois.** Le compte de Pécule choisi pour un relevé — ou « Nouveau compte… » — vaut pour
  les autres relevés du même compte déposés avec lui : ils deviennent « sûrs » et se valident d'un coup. Le compte
  créé par le premier relevé validé reçoit les suivants.
- **La série se vérifie d'elle-même.** En haut de l'import, l'encadré « Relevés de compte : la série » donne, compte
  par compte, la période couverte et le nombre d'opérations, et signale un relevé manquant ou deux soldes qui ne
  s'enchaînent pas (le solde d'arrivée d'un relevé doit être le solde de départ du suivant).
- **Les opérations se relisent et se corrigent.** La fiche d'un relevé liste toutes ses opérations, avec le solde du
  compte après chacune. On touche une ligne pour la corriger, inverser son signe ou la retirer, et on peut ajouter une
  opération oubliée. Quand le relevé ne tombe pas juste, Pécule donne l'écart, compare ses totaux aux totaux imprimés
  (débits, crédits) et désigne la ligne dont le signe ou la présence expliquerait l'écart.
- **Les longs relevés sont lus en entier.** La lecture arrive en flux et, au-delà de 400 opérations, en plusieurs
  réponses : un relevé de plusieurs centaines d'opérations n'échoue plus après deux minutes. Les pages sont lues
  telles qu'elles sont imprimées jusqu'à 40 pages (20 auparavant). Les dates sans année, les relevés à cheval sur deux
  années et les colonnes Débit / Crédit sont précisés à l'IA ; un compte encore inconnu de Pécule ne fait plus
  baisser la confiance de la lecture.
- **Moins de doublons avec ce que la banque a déjà fourni.** Une opération du relevé est rapprochée d'une opération
  de la banque au même montant jusqu'à trois jours d'écart (la banque ne date pas toujours comme son relevé) ; deux
  relevés, eux, se comparent toujours au jour près. La fiche dit combien d'opérations ont été rapprochées ainsi.
- Un relevé sans mouvement n'est plus écarté : ses soldes comptent dans la série. Le solde d'arrivée de chaque relevé
  validé est gardé dans l'historique du compte, et retiré si la validation est annulée ; le relevé suivant d'un compte
  tenu par ses relevés y compare son solde de départ.
- L'assistant et le serveur MCP relisent les opérations d'un relevé (`get_import_item` avec `lignes`) et les
  corrigent (`review_import_item` : `lignes`, action « corriger »).
- Manuel : article « Reprendre l'historique d'un compte avec ses relevés » ; guide d'import mis à jour.

Une migration : la colonne `part` des lignes d'import (le compte lu, pour un relevé de plusieurs comptes), et les
corrections de relecture gardées dans un champ plus grand. Aucun réglage nouveau.

## 1.26.0

Les revenus et les impôts se lisent pour tout le foyer, ou pour soi.

- **Foyer / Moi sur Revenus et Impôts.** La bascule de la barre du haut, jusque-là grisée sur ces deux écrans, y
  choisit ce qui est compté ; sur téléphone, elle est à côté du titre de l'écran. Elle n'apparaît que dans un foyer de
  plusieurs membres.
- **Revenus du foyer.** « Foyer » réunit les bulletins de paie des membres : net payé du mois et de l'année, graphique
  empilé par membre, part de chacun dans le tableau par année, colonne « Membre » dans la liste des bulletins.
  « Moi » garde l'écran d'avant, avec ses seuls bulletins.
- **Chacun décide de partager ses revenus.** Réglages → Compte et sécurité → « Partager mes revenus avec le foyer »,
  éteint au départ : tant qu'un membre ne l'a pas allumé, lui seul voit ses bulletins, et la vue du foyer des autres
  dit qu'il n'y est pas compté. Le partage ne montre que des montants — ni le bulletin, ni sa remarque de lecture.
  Ce réglage ne se change qu'à l'écran, par le membre lui-même : l'assistant le lit, il ne le modifie pas.
- **Déclarations d'impôt communes ou personnelles.** Une déclaration est celle du foyer (imposition commune) ou celle
  d'un seul membre (avant la vie commune, ou dans un couple ni marié ni pacsé) ; une année de revenus peut en compter
  plusieurs. Elle se choisit dans le détail de l'année (sur sa ligne, au téléphone), à la relecture d'un avis déposé
  au coffre — Pécule propose le membre quand l'avis ne nomme que lui —, ou par l'assistant (« la déclaration 2018 est
  la mienne »). « Foyer » additionne par année la déclaration commune et les déclarations personnelles ; « Moi » ne
  garde que la commune et les siennes. Une déclaration personnelle suit le partage des revenus de son déclarant.
  Pécule refuse de rendre personnelle une déclaration qui porte le salaire d'un autre membre.
- L'avis d'une déclaration n'est proposé à l'ouverture que si le membre peut le lire au coffre.
- Assistant et serveur MCP : `get_payslips` et `get_taxes` prennent `perimetre` (« foyer » ou « moi ») et nomment
  les membres qui ne partagent pas ; `update_tax_return` change le déclarant d'une déclaration ; `get_settings` dit
  si le membre partage ses revenus.
- Démo : Camille a ses bulletins de paie, et la famille une année d'imposition séparée, avant son Pacs.

Migration `0031_declarations_impot` : `tax_returns` reçoit `owner_user_id` (0 = déclaration commune) et sa clé
devient l'année de revenus et le déclarant. Les déclarations en place restent communes : rien ne change tant qu'un
membre ne dit pas qu'une déclaration est la sienne. Aucun réglage nouveau dans `.env`.

## 1.25.1

Corrections issues d'une relecture des trois versions précédentes.

- **Restauration.** Une installation restaurée met ses sauvegardes automatiques en pause, et le dit : une copie
  d'essai ne dépose plus ses archives, ni ne trie celles du stockage extérieur, à la place de l'installation
  d'origine. Quand la clé de récupération est refusée, l'archive envoyée reste sur le serveur : on redonne la clé,
  sans tout renvoyer. Le rapport de fin (qui porte un lien d'inscription) n'est plus lisible qu'une demi-heure.
- **Garde-fous resserrés autour du vidage de la base neuve** : Pécule passe en maintenance avant de contrôler que
  l'installation est neuve, le contrôle est refait juste avant, et la création du premier membre est refusée pendant
  une restauration ; le témoin d'une restauration interrompue est relu sous verrou avant tout ménage.
- **Stockage extérieur** : le secret enregistré ne resert que pour la même adresse et le même identifiant —
  modifier l'un ou l'autre demande de le ressaisir. Retirer le stockage efface l'échec d'envoi affiché.
- **Archives** : une archive ne peut plus faire lire une autre base à la restauration (table remplie d'une lecture,
  vue sur une table d'une autre base) ; les archives écrites par Pécule ne sont pas concernées.
- « Sauvegarde terminée » ne s'affiche plus avant la fin de l'écriture, et un échec d'une sauvegarde demandée à la
  main se voit même quand les sauvegardes automatiques sont éteintes. La notification distingue une sauvegarde qui
  n'a pas été écrite d'une copie extérieure qui n'est pas partie.
- Les fichiers de travail laissés par un arrêt du serveur (archive en cours d'envoi, copie en cours de chiffrement)
  sont retirés au démarrage. Aucune migration.

## 1.25.0

- **Copie des sauvegardes hors du serveur.** Dans Réglages → Compte et sécurité, section « Copie hors du serveur »,
  l'administrateur règle un stockage à lui — compatible S3 (Amazon S3, Backblaze B2, Scaleway, OVH, Cloudflare R2,
  MinIO…) ou WebDAV (Nextcloud, kDrive, un NAS…). Chaque sauvegarde automatique y est alors déposée, et l'on choisit
  ce qui y reste : les dernières copies, puis la première de chaque semaine et de chaque mois. Le stockage est essayé
  pour de bon avant d'être enregistré ; si un envoi échoue, l'archive attend et repart seule, et l'administrateur
  est prévenu.
- **Tout ce qui quitte le serveur est chiffré.** Pécule crée une clé de chiffrement, n'en garde que la moitié
  publique, et montre une seule fois la clé de récupération, à ranger. Le format est celui d'[age](https://age-encryption.org) :
  une copie se déchiffre sans Pécule (`age -d -i cle.txt archive.zip.age`), ou avec lui
  (`pnpm sauvegarde --dechiffrer archive.zip.age --cle cle.txt`). **Sans la clé de récupération, une copie ne peut
  être relue par personne.** On peut aussi donner sa propre clé publique age.
- **Sauvegarde téléchargée chiffrée**, au choix : une case « Chiffrer l'archive » à côté de « Télécharger la
  sauvegarde », une fois la clé créée.
- **Restaurer une copie chiffrée** : l'écran de restauration d'une installation neuve accepte une archive `.zip.age`
  et demande la clé de récupération.
- Le secret du stockage est gardé chiffré en base (avec `SECRET_KEY`, comme les autres clés). Rien ne change tant
  qu'aucun stockage n'est réglé. Aucune migration, aucun réglage d'hébergement nouveau.

## 1.24.0

- **Sauvegardes automatiques.** Dans Réglages → Compte et sécurité, l'administrateur peut demander au serveur d'écrire
  lui-même une sauvegarde complète chaque nuit, ou chaque semaine. Chaque archive est relue en entier avant d'être
  gardée, et seules les plus récentes restent (sept au départ, réglable). « Écrire une sauvegarde maintenant » en fait
  une tout de suite. Éteint tant qu'on ne l'a pas demandé : rien ne change pour une installation existante.
- **Les archives du serveur se voient et se gèrent depuis l'appli** : automatiques, d'avant mise à jour ou déposées
  dans le dossier, avec leur date et leur taille — à télécharger ou à retirer.
- **Pécule prévient quand les sauvegardes manquent** : une notification pour l'administrateur si la sauvegarde
  automatique échoue, ou après un mois sans aucune sauvegarde (type « Sauvegarde automatique en échec, ou aucune
  sauvegarde depuis un mois ») ; l'échec figure aussi dans les alertes du Suivi technique. `doctor` dit de quand date
  la dernière sauvegarde, et l'assistant sait le dire aussi.
- Ces archives sont dans `data/sauvegardes` (ou `BACKUP_DIR`), sur le même serveur que la base : elles protègent
  d'une erreur ou d'une mise à jour qui tourne mal, pas de la perte du serveur. Chez un hébergeur qui installe chaque
  version dans un dossier neuf, donnez à `BACKUP_DIR` un dossier hors de l'installation.
- Aucune migration, aucun réglage d'hébergement nouveau.

## 1.23.0

- **Restaurer une sauvegarde depuis l'appli, à l'installation.** L'écran « Bienvenue dans Pécule » d'une installation
  neuve propose « J'ai une sauvegarde : la restaurer » : le code d'installation, puis l'archive — envoyée depuis
  l'appareil, ou choisie parmi celles du dossier des sauvegardes du serveur. Pécule la relit en entier, recharge la
  base et les fichiers, applique les migrations plus récentes et redémarre. Changer de serveur ou repartir d'une base
  perdue ne demande plus de ligne de commande.
- À la fin, Pécule dit ce qu'il a retrouvé et ce qu'il reste à faire : créer une clé d'accès si l'adresse de
  l'installation a changé (un lien d'inscription est donné à l'administrateur), ressaisir les clés enregistrées dans
  l'appli si le secret du serveur (`SECRET_KEY`) n'est pas celui de l'ancien.
- Garde-fous : seulement dans une installation sans membre ni donnée (rien ne peut être écrasé) ; une archive abîmée,
  ou faite par une version plus récente, est refusée avant toute écriture ; si le serveur s'arrête pendant le
  chargement, le démarrage suivant remet la base à neuf au lieu d'ouvrir sur une base à moitié chargée. Revenir à une
  sauvegarde sur une installation en service reste une affaire de ligne de commande (`pnpm restaurer`, base vide).
- Une sauvegarde note désormais l'adresse de l'installation d'où elle vient (pour dire, à la restauration, si les
  clés d'accès valent encore). Aucune migration, aucun réglage nouveau.

## 1.22.0

- **Mises à jour : Pécule prévient, une commande installe.** Réglages → Suivi technique montre à l'administrateur
  la version en service et, quand une version plus récente est publiée, ses notes et la commande à lancer sur le
  serveur. Une notification peut aussi le prévenir (type « Nouvelle version de Pécule publiée »). Une fois par jour,
  le serveur demande à GitHub quelle est la dernière version ; aucune donnée du foyer ne part avec la question.
- **`node scripts/maj.mjs`** fait la mise à jour d'un bout à l'autre : sauvegarde complète téléchargée et contrôlée,
  nouvelle version (image Docker publiée, ou `git pull` et build), attente du redémarrage, puis diagnostic. Elle
  s'arrête sans rien modifier si la sauvegarde échoue. `--verifier` dit seulement où en est l'installation ;
  `--version` installe une version précise. Guide : `docs/guide/mise-a-jour.md`.
- **Image Docker publiée** à chaque version, pour amd64 et arm64 : `ghcr.io/enki-engineer/pecule`. `docker compose up
  -d` la récupère au lieu de construire Pécule sur place (il la construit encore depuis le dépôt s'il ne peut pas la
  joindre, ou avec `--build`). Une installation Docker existante passe à l'image publiée à sa prochaine mise à jour.
- **Sauvegarde automatique avant une migration.** Avant de changer la structure d'une base déjà en service, le
  serveur en écrit lui-même une sauvegarde complète (`data/sauvegardes`, volume `pecule-sauvegardes` avec Docker) et
  garde les trois dernières. Si elle ne peut pas être écrite, une alerte le dit et la mise à jour se poursuit.
- Une base trop ancienne pour une version est refusée sans être modifiée, et le message nomme la version à installer
  d'abord ; l'écran, `maj` et `doctor` l'annoncent avant.
- Branche `stable` : elle n'avance qu'à chaque version publiée. Un hébergeur relié à GitHub peut la suivre pour ne
  recevoir que des versions publiées.
- `doctor` donne la version en service et signale une mise à jour disponible ; l'assistant sait dire quelle version
  tourne (il ne peut rien installer).
- Réglages nouveaux, tous facultatifs : `UPDATE_CHECK=0` (ne jamais interroger GitHub), `UPDATE_REPO` (suivre les
  versions d'une copie du projet), `BACKUP_BEFORE_MIGRATION=0` et `BACKUP_DIR`. Aucune migration.

## 1.21.0

- **Accueil du téléphone : les comptes comme à la banque.** Le bloc « Comptes » est rangé comme la carte du tableau
  de bord : comptes courants, épargne, placements et crédits, chaque groupe avec son total ; sous chaque compte,
  ses cartes à débit différé (ce qui sera prélevé, et quand), ce qu'il restera une fois prélevées, et son alerte
  de solde bas. Il remplace la liste par titulaire et le bloc à part des encours de carte.
- **Modèles sur téléphone.** En mode construction, « Partir d'un modèle » propose les quatre modèles du tableau de
  bord, en une colonne : « Quotidien » ouvre sur les comptes, puis ce qui est disponible, dépensé et attendu ;
  « Budget » et « Patrimoine » suivent la même idée ; « Vue d'ensemble » rend l'accueil d'origine (elle remplace
  « Revenir à l'ordre d'origine »). L'accueil garde son propre agencement, sur l'appareil : un modèle choisi sur
  l'ordinateur se choisit aussi sur le téléphone.
- Nouveau bloc « Patrimoine net » pour l'accueil : sa valeur, ce qu'il a pris ou perdu en trente jours, sa courbe
  et les dettes restantes. Il n'apparaît pas tout seul : il se trouve dans « Ajouter » et dans le modèle
  « Patrimoine ».

## 1.20.0

- **Accueil du téléphone : mode construction.** « Personnaliser l'accueil » n'ouvre plus une fiche à cases : les
  blocs s'arrangent à l'écran. Un appui long saisit un bloc, qu'on glisse plus haut ou plus bas ; sa barrette porte
  une poignée, des flèches et une croix pour le retirer ; « Ajouter » remet un bloc retiré. Rien n'est enregistré
  avant « Terminé ». Le réglage reste mémorisé sur l'appareil, et celui que tu avais est repris tel quel.
- **Tableau de bord sans trou.** Une rangée qui n'est pas pleine s'étire, en proportion des largeurs choisies : une
  carte seule sur sa rangée en prend toute la largeur, et une carte qui n'a rien à montrer ne laisse plus de vide.
- **Tirer une carte depuis « Ajouter ».** Sur ordinateur, une carte ou un chiffre clé se tire hors du tiroir et se
  lâche à sa place ; un clic le pose toujours à la fin.
- **La construction en cours n'est plus perdue** quand on change d'écran, qu'on recharge la page ou qu'on rétrécit
  la fenêtre : on la retrouve au retour, avec « Annuler » et « Terminé ».
- Sur une tablette, un appui long saisit aussi une carte du tableau de bord (un geste plus bref fait défiler).

## 1.19.1

- Corrigé : une carte à débit différé n'était rattachée à son compte que si le libellé de son relevé portait les
  derniers chiffres que la banque donne pour cette carte — or certaines banques transmettent un autre numéro que
  celui du relevé. Le relevé se reconnaît désormais aussi à son montant : au centime, ce que la carte a fait
  prélever ce jour-là. La carte « Comptes » range donc chaque carte sous le bon compte, et « Soldes à venir » compte
  enfin son prochain prélèvement dans le solde prévu : une alerte de solde bas peut apparaître là où il n'y en avait
  pas.
- Carte « Comptes » : l'encours d'une carte se montre même quand son compte de carte est masqué (masquer retire une
  ligne de la liste, pas ce qui sera prélevé).

## 1.19.0

- **Tableau de bord : mode construction** (ordinateur). Le bouton rond à côté de « Synchroniser » ouvre un mode où
  l'écran s'arrange directement : on saisit une carte et on la glisse où l'on veut (les autres s'écartent, la page
  défile près des bords, Échap la remet en place), on règle sa largeur — un tiers, la moitié, deux tiers, toute la
  largeur —, on la retire d'une croix, et « Ajouter » liste ce qui n'est pas à l'écran. Les chiffres clés du haut se
  déplacent, se retirent et s'ajoutent de la même façon ; deux nouveaux : « Revenus du mois » et « Mis de côté ce
  mois ». Rien n'est enregistré avant « Terminé », « Annuler » rend le tableau de bord d'avant. Tout se fait aussi
  au clavier.
- **Quatre modèles**, depuis le mode construction : « Vue d'ensemble » (l'agencement d'origine), « Quotidien »
  (combien j'ai, là, maintenant ?), « Budget » (est-ce que je tiens mon mois ?) et « Patrimoine » (où je vais ?). Un
  modèle est un point de départ : il remplace l'agencement, qui se modifie ensuite librement. L'assistant sait en
  appliquer un (« mets-moi le tableau de bord Quotidien »).
- **Carte « Comptes » façon banque** : comptes courants, épargne, placements et crédits, un total par groupe ; sous
  chaque compte, ses cartes à débit différé (ce qui sera prélevé, et quand) et ce qu'il restera une fois prélevées ;
  une étiquette signale le compte qui passerait sous son seuil et mène à sa prévision. Les comptes hors statistiques
  sont à part. La carte s'étale sur deux ou trois colonnes quand on l'élargit.
- L'agencement du tableau de bord est désormais gardé par Pécule, par membre : on le retrouve sur tous ses
  ordinateurs. Celui que le navigateur gardait (ordre et blocs masqués) est repris tel quel au premier passage.
  L'accueil du téléphone garde son réglage actuel.

## 1.18.0

- **Opérations : l'année d'un coup d'œil** (ordinateur). Tous les mois de l'année ont leur bandeau dès l'ouverture,
  avec leur bilan ; les plus récents sont dépliés, et un mois ne lit ses opérations que quand tu le déplies — toutes
  d'un coup. « Tout replier » ne garde que les bandeaux, et un bouton en bas de la liste ajoute l'année précédente
  (« Afficher 2025 »). Une recherche qui tient en une page montre comme avant tous ses résultats, sur toutes ses
  années.
- Corrigé : avec les mois repliés, « Afficher plus » semblait sans effet — il chargeait des lignes d'un mois replié,
  et il fallait un second clic pour voir arriver le mois suivant. Rangée par mois, la liste n'a plus ce bouton ; il
  reste sur téléphone et pour la liste triée par montant.
- « Tout sélectionner » et la sélection par plage (Maj) ne cochent que les lignes affichées, plus celles d'un mois
  replié. Une opération ancienne ouverte depuis la recherche fait apparaître son année et déplie son mois.

## 1.17.0

- **Coût de l'IA, un écran à part** : Réglages → Coût de l'IA montre la dépense du mois et ce qu'elle donnerait à la
  fin du mois au même rythme, le mois dernier (entier, et à la même date), douze mois en barres colorées par usage,
  puis le détail du mois choisi — par usage (avec le coût moyen d'une conversation, d'une facture lue, d'un document
  ou d'un bulletin), par membre et par modèle —, ce que le cache a fait économiser, et tes conversations et imports
  de dossier les plus coûteux. Les sessions de démo ont leur ligne. Réglages → Assistant en garde le résumé.
- **Plafond du mois** : l'administrateur fixe une dépense à ne pas dépasser. Il est prévenu par une notification à
  80 % du plafond, puis quand il est atteint ; s'il le choisit, les lectures de fond (imports de dossier, traduction
  des noms) attendent alors le mois suivant ou un plafond relevé. L'assistant et les fichiers déposés un à un
  répondent toujours. Le plafond se règle aussi en le demandant à l'assistant.
- **Le mode vocal est compté** : la lecture à voix haute (au caractère lu) et la transcription (à l'audio transcrit)
  étaient enregistrées à 0 €. Les appels passés restent sans coût.
- **Tarifs des modèles** : un modèle ou un déploiement que Pécule ne reconnaît pas n'est plus compté en silence au
  tarif d'Opus : il est marqué « tarif estimé », et son tarif se saisit (les appels déjà comptés sont recalculés).
  Un déploiement qui porte le nom d'un modèle connu (« claude-sonnet-5-5-… ») prend son tarif.
- **L'assistant connaît le coût de l'IA** : « combien m'a coûté l'IA ce mois-ci ? », « qu'est-ce qui consomme le
  plus ? ». Outil `get_ai_usage` (assistant et serveur MCP) ; `update_settings` règle le plafond.
- La démo a un historique de coût fictif sur douze mois.

## 1.16.0

- **Opérations rangées par mois** : la liste se lit en une boîte par mois, avec son bilan en tête — nombre
  d'opérations, celles qui restent à classer, dépenses et solde du mois (revenus et épargne aussi sur un écran
  large). Ce sont les chiffres de l'Analyse, calculés par le serveur sur toutes les opérations du mois, même celles
  que la liste n'a pas encore chargées ; filtrée ou en recherche, la liste donne le bilan de ce qu'elle garde, et une
  ligne « Total » réunit les mois. Sur ordinateur, le bandeau du mois reste collé sous l'en-tête des colonnes et un
  clic le replie ; triée par montant, la liste redevient d'un seul tenant. Sur téléphone, chaque mois a son titre et
  son bilan au-dessus de ses jours. L'étiquette « à classer » d'un mois filtre la liste sur ces opérations.
- **Une liste plus lisible** : la date n'est écrite qu'à la première opération du jour (elle revient au survol) ; un
  mouvement entre tes comptes est écrit en gris, puisqu'il ne compte ni en revenu ni en dépense ; une opération à
  classer porte un liseré orangé à gauche ; devant la catégorie d'une dépense, une pastille prend la couleur de son
  poste, la même que sur l'anneau des dépenses de l'Analyse. La nature d'une ligne (carte, prélèvement, virement…)
  se reconnaît désormais à une icône, la couleur étant réservée au poste.
- Le nombre d'opérations affiché sous le titre est celui de toute la liste filtrée, plus celui des lignes chargées.

## 1.15.0

- **L'assistant depuis la fiche d'une opération** : un bouton [Assistant] en haut de la fiche ouvre l'assistant sur
  cette opération, jointe à la question (pastille « À propos de »). Sur un grand écran, le panneau s'ouvre à côté de
  la fiche, qui reste ouverte ; sur téléphone ou dans une fenêtre étroite, l'assistant prend l'écran et l'opération
  reste jointe jusqu'à l'envoi du message. Une conversation vide propose d'abord ce qui se demande sur elle :
  l'expliquer, la classer, la noter, voir les opérations semblables.
- « Demander à l'assistant » (clic droit sur une ligne, menu d'une ligne sur téléphone, tri rapide) joint désormais
  l'opération elle-même : l'assistant la lit par son identifiant au lieu de la rechercher d'après son libellé.
- Fiche d'une opération sur téléphone : « Catégorie : » ne se coupe plus en deux lignes devant un nom long.

## 1.14.0

- **Aide de l'écran ouvert** : un « ? » dans la barre du haut (ordinateur et téléphone) ouvre la page du manuel
  qui explique l'écran affiché — l'article du budget depuis Budget, celui de la frise depuis Analyse → Frise,
  « Relier une banque » depuis le bloc Enable Banking des réglages. Dans le panneau de l'assistant, « à quoi sert
  cet écran ? » ou « comment ça marche ici ? » se rapporte à l'écran ouvert.
- **Notifications par l'assistant** : il peut cocher ou décocher un type de notification, sur tous tes appareils
  abonnés ou sur un seul — « ne m'envoie plus le résumé de la semaine sur l'iPhone », « quelles notifications est-ce
  que je reçois ? ». Activer les notifications sur un appareil demande toujours ton accord, à l'écran. Outil
  `set_notification_types` (assistant et serveur MCP) ; `get_settings` liste les appareils abonnés et ce qu'ils
  reçoivent.
- **Démarrage plus léger dans une autre langue que le français** : les traductions du manuel ne sont plus
  téléchargées à l'ouverture de l'appli, mais avec le manuel — le dictionnaire chargé au démarrage est presque deux
  fois plus petit.
- **Fournisseur d'IA** : l'encadré « L'assistant n'est pas branché », l'import d'un dossier et le message d'une
  extraction refusée renvoient désormais au bon endroit, Réglages → Comptes et connexions (bloc Intelligence
  artificielle) ; les guides d'installation aussi.
- L'outil `read_manual` accepte l'identifiant d'un thème et rend alors la liste de ses articles.

## 1.13.0

- **Répartition repensée** (Analyse, ordinateur). En tête, le solde de la période et trois jauges — revenus,
  dépenses, épargne — puis trois anneaux : revenus, dépenses et, nouveau, **épargne par support**. Dessous, une
  seule liste à pleine largeur, celle de l'anneau choisi : chaque poste a sa barre de couleur, sa part en %, son
  montant et son écart à la période de référence ; un poste se déplie sur ses catégories. Survoler une ligne fait
  ressortir sa part dans l'anneau, et inversement ; un clic sur un autre anneau change de liste. Plus de libellé
  coupé ni de cartes de hauteurs inégales.
- **« Comparer à »** : la référence se choisit — le mois précédent, la moyenne des trois derniers mois ou le même
  mois de l'an dernier (réglage mémorisé sur l'appareil). Pour un mois terminé, l'écart s'écrit dans une étiquette
  verte ou rouge ; pour le mois en cours, c'est un simple rappel — un mois entamé ne se compare pas à un mois entier.
- **Enveloppes sur les barres** : quand un poste ou une catégorie a une enveloppe (Budget), un trait marque son
  plafond sur la barre — rouge une fois dépassé ; au survol, le plafond et ce qu'il reste.
- Le téléphone garde un anneau à la fois (écran Mois).

## 1.12.3

- **Lecture des documents déposés** : depuis la 1.12.1, le fournisseur d'IA refusait le schéma de reconnaissance
  (la nature du contrat y était mal déclarée) ; un fichier déposé était rangé sous son nom de fichier, sans titre,
  résumé ni nature, et une facture déposée par l'assistant n'était plus reconnue comme telle. Corrigé ; un test
  vérifie désormais la forme des schémas envoyés à l'IA. Un document déposé entre-temps se relit par
  « Extraire les données vers mes écrans », ou se complète par « Modifier ».

## 1.12.2

- **Démarrage après une migration interrompue** : si le serveur est arrêté entre deux instructions d'une migration
  (redémarrage de l'hébergeur pendant un déploiement), le démarrage suivant reprend la migration au lieu d'échouer
  sans fin sur « colonne déjà présente ». C'est ce qui a rendu l'appli indisponible au déploiement de la 1.12.1.

## 1.12.1

- **Étiquettes par nature de contrat dans le coffre** : sous la recherche, une seconde rangée d'étiquettes —
  Assurance auto, Assurance habitation, Assurance emprunteur, Mutuelle santé, Autre assurance, Électricité et gaz,
  Box internet, Forfait mobile, Location ou crédit auto — avec le nombre de documents. Seules les natures présentes
  au coffre sont proposées. Un contrat et tous ses papiers (avenant, attestation, avis d'échéance, devis concurrent)
  se retrouvent d'un geste, quel que soit leur domaine ou leur type.
- **D'où vient la nature** : elle est reconnue à la lecture du document, et se corrige dans sa fiche (« Modifier »,
  « Nature du contrat ») ou par l'assistant. Les documents déjà au coffre sont étiquetés au premier démarrage,
  d'après leur titre et leur résumé, sans appel à l'IA ; celui dont la nature n'a pas été devinée se complète à la
  main.
- **Comparaison de contrats** : face à une offre, l'assistant ne propose plus que les papiers de même nature
  (l'assurance auto en cours pour un devis d'assurance auto), avec le début de leur résumé.
- Outils `search_documents` (filtre `topic`) et `update_document` (champ `topic`), assistant et serveur MCP.

## 1.12.0

- **Manuel** (nouvel écran, entre « Assistant » et « Réglages » dans le menu ; dans « Tout Pécule » sur le
  téléphone ; « g » puis « m » au clavier) : tout ce que sait faire Pécule, en douze thèmes et près de cent
  articles — premiers pas, comptes et banques, opérations et classement, analyse et budget, factures, patrimoine,
  revenus, impôts et retraite, coffre et échéancier, assistant, personnalisation, foyer, sécurité. Chaque article
  donne les étapes, nomme les boutons comme l'écran les affiche, et ouvre l'écran ou le réglage dont il parle. Dans
  les cinq langues.
- **Recherche dans le manuel** : par mots-clés ou par une question entière (« comment relier ma banque »), sans tenir
  compte des accents. La recherche générale (⌘K) propose aussi les articles du manuel.
- **L'assistant connaît Pécule** : demande-lui comment faire, où se trouve un réglage ou ce que veut dire un
  chiffre — il lit le manuel, répond par les étapes et donne le lien vers le bon écran. L'accueil de l'assistant
  propose « Comment faire, dans Pécule, pour… ? ».
- **Réglages par l'assistant**, toujours après confirmation : sur l'appareil — clair, sombre ou automatique, couleur,
  thèmes de l'année, densité, montants masqués, ouverture instantanée ; pour toi — la langue, les équivalences
  amusantes, le nom d'un compte, un compte masqué ou sorti des statistiques (l'alerte de solde bas l'était déjà) ; pour
  le foyer, par son administrateur — le jour retenu pour les achats par carte et les écrans affichés. Ce qui touche à
  la sécurité ou à un service extérieur (clés d'accès, membres, banque, fournisseur d'IA, notifications de l'appareil,
  sauvegarde, pays et devise) reste à l'écran : l'assistant explique la marche à suivre et donne le lien.
- **Liens vers une section des réglages** : une adresse comme `/reglages/notifications#solde` ouvre le groupe et
  défile jusqu'à la section.
- **Outils** `read_manual`, `get_settings`, `update_settings`, `update_account` (assistant et serveur MCP) et
  `set_device_settings` (assistant seulement : il règle l'appareil de celui qui est devant l'écran).
- L'écran d'autorisation d'une application dit désormais où retirer l'accès : Réglages → Comptes et connexions.

## 1.11.0

- **Comparer une offre à son contrat**, par l'assistant : dépose un devis ou une proposition (électricité, gaz,
  assurance, box, mobile, véhicule, crédit) et demande s'il vaut mieux que ce que tu as. L'assistant retrouve le
  contrat en cours dans le budget et dans le coffre, part de ce qui a réellement été prélevé sur douze mois, et
  répond par un verdict, un tableau critère par critère (prix, garanties, franchises, engagement, frais, total sur
  douze mois), ce que l'offre a en moins ou en plus, puis la marche à suivre : dernier jour pour résilier, rappel,
  mise à jour du budget une fois le changement fait. Jusqu'à trois offres à la fois. S'il manque une donnée pour
  trancher (la consommation annuelle d'électricité, par exemple), il la demande au lieu de conclure.
- **Où le demander** : « Comparer un devis à mon contrat » dans l'assistant (le choix du fichier s'ouvre aussitôt),
  « Comparer à mon contrat actuel » sur un devis du coffre, « Comparer à une offre » sur un contrat du coffre, sur un
  engagement du budget et sur un renouvellement de l'échéancier.
- **Outil `compare_contracts`** (assistant et serveur MCP) : en une lecture, les offres, le contrat en cours,
  l'engagement du budget (montant, prochaine échéance, préavis, dernier jour pour résilier) et les prélèvements
  réels. Il ne modifie rien.
- **Devis** : un devis ou une proposition de contrat déposé est rangé au coffre comme devis, jamais parmi les
  factures ; ses prix, garanties et durée d'engagement entrent dans ses faits clés.
- **Tableaux de l'assistant** sur un téléphone : un texte aligné à droite passe à la ligne au lieu d'écraser la
  première colonne, et un mot n'est plus coupé en son milieu ; un tableau trop large défile.
- Démo : un devis d'assurance auto concurrent, à comparer au contrat de la famille.

## 1.10.0

- **Mode discret** : un bouton (l'œil, dans la barre du haut ; « Masquer les montants » dans le menu du téléphone)
  ou la touche M remplace tous les montants par « ••• » — chiffres clés, listes, graphiques, bulles, étiquettes.
  Pour montrer l'écran à quelqu'un ou travailler dans un lieu public. Ce qui n'est pas un montant reste lisible
  (pourcentages, nombres d'opérations, libellés), tout comme le texte déjà écrit par l'assistant. Réglage mémorisé
  sur l'appareil.
- **Pastille « i »** sur les chiffres calculés : revenus, dépenses, épargne et solde (analyse et écran Mois),
  les six chiffres du tableau de bord, le budget (revenus du foyer, charges fixes, restes), le patrimoine (net,
  actifs bruts, crédits restants, disponible), l'équité et le rendement brut d'un bien. La définition s'ouvre au
  survol, au clavier ou au toucher.
- **Densité** (Réglages → Apparence, ordinateur) : « Compacte » resserre marges et lignes pour montrer plus
  d'opérations par écran, sans réduire le texte.

## 1.9.0

- **Soldes à venir** (nouvel écran, menu « Au quotidien ») : pour chaque compte, le solde du jour, la courbe du
  solde prévu sur 31 jours avec la ligne de son seuil, ce qu'il manquerait pour rester au-dessus, et les mouvements
  attendus un par un avec le solde après chacun. Les comptes signalés viennent en premier ; le menu en porte le
  nombre. « Régler l'alerte », en haut, mène au réglage.
- **Bandeau de solde bas** : il ouvre désormais la prévision du compte (« Soldes à venir ») ; un bouton « Régler »,
  à sa droite, mène au réglage de l'alerte. La notification et la ligne d'« À traiter » y mènent aussi.
- **Solde prévu dans le calendrier** : sur ordinateur, chaque jour à venir peut porter le solde prévu d'un compte
  (liste « Solde prévu », sous la grille ; sans choix, celui du premier compte signalé) — en orange sous son seuil.
  Sur le téléphone, le jour touché donne le solde prévu de chaque compte surveillé.
- **Listes déroulantes** : la même allure et la même hauteur que les champs et les boutons voisins dans tous les
  navigateurs (Safari leur gardait son apparence d'origine, plus basse — barre de filtres des opérations, entre
  autres). Dans Safari, le champ « mois » des opérations dit son format.

## 1.8.0

- **Tableau de bord à la carte** (ordinateur) : le bouton à côté de « Synchroniser » ouvre « Personnaliser le
  tableau de bord » — cocher pour afficher un bloc, flèches pour le déplacer, et le retour à l'ordre d'origine. Les
  chiffres clés restent en tête ; les blocs se rangent d'eux-mêmes sur la grille. Comme pour l'accueil du téléphone,
  le réglage est mémorisé sur l'appareil.

## 1.7.0

- **Solde bas à venir** : Pécule ne signale plus seulement un compte déjà bas, il prévient avant. Pour chaque
  compte, il part du solde du jour et y ajoute ce qui est attendu sur ce compte-là — ce qui y revient chaque mois
  (prélèvements, virements, salaire, mouvements entre comptes compris) et le relevé d'une carte à débit différé. Si
  le compte doit passer sous son seuil dans le délai choisi, une notification le dit, avec le jour, le montant et
  le prélèvement en cause ; le calendrier du mois, « Les sept prochains jours » et « À traiter » le montrent aussi.
  Les achats du quotidien ne sont pas devinés : c'est une estimation des engagements connus.
- **Une règle par membre** (Réglages → Notifications et appareil → Solde bas) : surveiller ou non, le seuil (un
  montant négatif prévient avant la limite d'un découvert autorisé), le délai de prévenance (3, 7, 14 ou 30 jours),
  et compte par compte : surveillé ou non, seuil propre. Chaque compte y montre son solde, son point le plus bas à
  venir et l'alerte en cours. La règle vaut sur tous les appareils du membre ; à l'origine : 200, sept jours
  avant, tous les comptes hors cartes. L'ancien seuil réglé par appareil est repris une fois.
- **Assistant et serveur MCP** : deux outils, `get_balance_alert` (règle et prévision de chaque compte : « est-ce
  que je vais être à découvert ? ») et `set_balance_alert` (changer le seuil, le délai, un compte — après
  « Confirmer » dans l'assistant).

## 1.6.0

- **Les sept prochains jours** (tableau de bord et accueil du téléphone) : d'aujourd'hui à dans six jours, comme une
  ligne du calendrier — ce qui est passé aujourd'hui, ce qui est attendu d'ici là et son total. Sur le téléphone,
  c'est un bloc de l'accueil comme les autres (« Personnaliser l'accueil » le déplace ou le masque).
- **Calendrier et prélèvements réunis** : l'onglet « Prélèvements » de l'analyse disparaît. Ses listes — passés ce
  mois-ci, encore attendus, absents d'un mois passé — se lisent sous la grille du calendrier ; pour une année
  entière, l'onglet « Calendrier » montre les prélèvements mois par mois. Un lien gardé vers l'ancien onglet y mène.
- **Calendrier du téléphone** : un glissement du doigt sur la grille passe au mois précédent ou suivant.
- **Accueil du téléphone** : les écarts s'écrivent dans une étiquette, comme sur ordinateur.
- **« Où part l'argent »** : le pourcentage de chaque moyen de paiement se lit dans la légende ; il n'est plus écrit
  en blanc sur la couleur de la barre, où il se lisait mal.
- **Bulles des graphiques** : la même petite carte partout au survol d'une courbe ou d'une barre.

## 1.5.0

- **Nouvelle allure** : fond chaud, cartes blanches sans filet aux coins plus ronds, police Figtree (hébergée par
  Pécule, rien n'est chargé d'un autre site), grands chiffres, menus, onglets et bascules en pastilles, titres en
  minuscules. Le vert et le rouge sont réservés à l'argent — ce qui entre, ce qui sort, ce qui est mis de côté — et
  les écarts s'écrivent dans une étiquette pâle. Le thème sombre, les thèmes de l'année et l'écran de connexion
  suivent.
- **Couleur** (Réglages → Apparence) : l'encre devient la couleur d'origine ; « Vert » s'ajoute, et l'indigo des
  versions précédentes reste proposé avec Océan, Sauge, Corail et Ardoise. Qui n'avait rien choisi, ou avait gardé
  l'indigo d'origine, passe à l'encre ; un autre choix est conservé.
- **Calendrier du mois** (Analyse → Calendrier, et écran Mois du téléphone) : le mois sur une grille. Les entrées en
  vert pâle, les charges (prélèvements, virements) en rouge pâle, l'épargne en vert plein, ce qui est encore attendu
  en pointillé ; les petits achats du jour ne font qu'un total discret. Sur ordinateur : ce qui est entré, sorti et
  mis de côté, le premier objectif d'épargne et les sorties semaine par semaine ; un clic sur un jour ouvre ses
  opérations. Sur le téléphone : un trait de couleur par mouvement, et le jour touché se lit sous la grille.
- **Infobulles** : une bulle lisible remplace partout celle du navigateur, avec le raccourci clavier écrit comme une
  touche ; elle s'affiche aussi au clavier. Sur le tableau de bord, une pastille « i » explique le patrimoine net,
  le disponible et le solde du mois.
- **Chiffres clés** : leur taille suit la largeur de la carte (panneau de l'assistant ouvert, fenêtre étroite), ils
  ne débordent plus.
- Cache de l'appli installée renouvelé (couleur de l'écran de lancement).

## 1.4.1

- **Écran vide après un déploiement** : une fenêtre restée ouverte pendant une mise à jour demandait encore les
  fichiers de code de l'ancienne version. Le premier écran ou graphique chargé à la demande échouait alors et toute
  l'appli disparaissait (il ne restait que le fond) — typiquement à la fin d'une réponse de l'assistant qui se
  termine par un graphique. Désormais la page se recharge d'elle-même, une fois, sur la nouvelle version quand le
  code d'un écran manque ; un graphique qui ne peut pas se charger laisse la conversation en place, avec
  « Recharger » ; et une erreur d'affichage, quelle qu'elle soit, montre un message au lieu d'un écran vide.
- **Serveur** : un fichier de `/assets` qui n'existe plus répond « introuvable » (404) au lieu de la page d'accueil,
  que le navigateur prenait pour du code et gardait en cache (cache de l'appli installée renouvelé).

## 1.4.0

- **Assistant en plein écran** (ordinateur) : le panneau s'agrandit — son bouton, ⌘⇧J ou l'adresse `/assistant` — en
  une fenêtre de lecture : « Mes conversations » dans une colonne à gauche, la réponse dans une colonne large. C'est
  la même conversation que le panneau : passer de l'un à l'autre garde le fil, le texte en cours de saisie et la
  réponse qui s'écrit. Échap, ou un lien suivi dans une réponse, ramène au panneau.
- **Historique des conversations** : recherche dans les titres et dans le texte des messages, rangement par
  ancienneté (aujourd'hui, hier, cette semaine, ce mois-ci), conversations épinglées en tête, renommer, supprimer.
  Le résumé de la semaine y porte son titre (« Semaine du … au … ») au lieu de la consigne envoyée.
- **Réponses mises en forme** : le texte se lit à même la page, sans bulle. Tableaux à en-tête teinté, lignes
  alternées, chiffres alignés et total mis en avant ; encadrés « À retenir », « Attention », « Conseil » et
  « À savoir » ; surlignage du point à ne pas manquer ; écarts en vert ou en rouge selon qu'ils sont favorables ou
  non pour le foyer. Sous chaque réponse : « Copier » (texte brut, liens complets), l'heure et le coût.
- **Une lecture qui ne saute plus** : pendant qu'une réponse s'écrit, remonter lire plus haut ne ramène plus en bas ;
  « Suite de la réponse » y retourne. Le champ de saisie grandit avec le texte.
- **Réponse suivie d'un graphique** : quand l'assistant rédige sa réponse puis demande un graphique (ou retient un
  fait) dans la foulée, le texte reste dans la conversation. Il était remplacé par « … » une fois la réponse terminée.
- Base : deux colonnes sur `assistant_threads` (`title`, `pinned`), ajoutées au démarrage par la migration 0029.

## 1.3.1

- **Prévision** : un paiement fixe (mensualité de crédit, box, forfait) reste reconnu quand son libellé change — autre
  source de synchronisation, opération renommée — parce qu'il se suit aussi à son montant au centime, dans la même
  catégorie et par le même moyen de paiement. Deux contrats du même créancier sont attendus chacun pour son montant.
- **Opérations** : dans une liste qui traverse plusieurs années (recherche, toutes les dates), la date d'une ligne
  écrit son année quand ce n'est pas celle en cours.
- **Opérations | Factures** : passer de l'un à l'autre ne reconstruit plus l'écran. Les deux listes restent prêtes,
  celle qu'on quitte est seulement masquée : plus de logos qui réapparaissent un à un, et chaque écran se retrouve tel
  qu'on l'a laissé (filtres, recherche, fiche ouverte, hauteur de défilement). Sur le téléphone, la pastille de la
  bascule glisse d'un côté à l'autre.

## 1.3.0

- **Analyse sur une année entière** : le sélecteur de période de la barre du haut choisit un mois ou une année
  (« Mois | Année »), et « Aujourd'hui » ramène à la période en cours. Chaque onglet suit : cumul mois par mois face
  à l'année précédente, répartition, flux, frise de l'année, tableau des prélèvements (un créancier par ligne, un
  mois par colonne), marchands, comparaison avec l'année d'avant. Le filtre des Opérations accepte aussi une année.
- **Douze mois glissants et prévision** : le graphique mois par mois suit le mois choisi quand il sort de la fenêtre,
  et montre les trois mois à venir — ce qui est déjà écrit, et en pointillé ce qui revient chaque mois
  (prélèvements, abonnements, salaire), reconnu dans l'historique.
- **Jour d'achat ou jour du débit** : un achat par carte à débit différé est écrit par la banque le mois suivant.
  Le foyer choisit de compter ses achats au jour de l'achat ou au jour du débit (Réglages → Foyer, ou depuis la
  frise) ; tous les écrans, l'assistant et le serveur MCP suivent, sans rien réécrire. Par défaut : le jour du
  débit, comme avant. Une opération montre son autre date (« sera prélevé le… », « achat du… »).
- **Frise** : achats pas encore prélevés cerclés, récurrences attendues dans tous les couloirs (entrées comprises),
  et la même frise, resserrée, sur l'écran Mois du téléphone.
- **Libellés d'Enable Banking** : le libellé de la banque est gardé ligne par ligne. Son intitulé devient le
  libellé de l'opération (stable d'un mois à l'autre), le texte du créancier (« Solde impôt revenus… ») s'affiche
  sous le nom, et une opération sans nom prend celui du créancier dès la synchronisation, sans export de la banque.
- **Encours des cartes à débit différé** mis en avant : chiffre clé du tableau de bord (montant, date du
  prélèvement, ce qu'il restera sur les comptes) et rappel sur l'accueil du téléphone.
- **Mes enseignes** (Réglages → Classement) : le foyer ajoute ses propres enseignes — commerce de quartier, artisan,
  association — avec un nom, les mots du libellé qui la font reconnaître et, si elle en a un, son site pour le logo.
  Un aperçu dit combien d'opérations des douze derniers mois ces mots reconnaissent ; sans site, l'enseigne garde ses
  initiales. Elles passent avant le référentiel commun.
- **Logos des banques reliées** : quand le site d'une banque n'a pas de bonne icône (banque hors du référentiel,
  petit favicon), sa pastille prend le logo fourni par Enable Banking, téléchargé une fois par le serveur. Rien sans
  clé Enable Banking, rien en démo.
- **Échéancier** : un clic sur une ligne ouvre sa fiche (détail, notes, modification) au lieu de la cocher ; seule
  la pastille coche, le message propose « Annuler », et ce qui a été fait reste visible trente jours dans « Fait
  récemment ».
- **Patrimoine → Évolution** : durée « 1 mois » ; les durées plus longues que l'historique sont grisées, avec la date
  où il commence.
- **Foyer / Moi** n'est plus proposé quand tous les comptes sont ceux du membre.
- Migration `0028_jour_achat_enseignes` (appliquée au démarrage) : colonne `purchase_date`, vue `tx_lines`, table
  `custom_brands`. Le jour d'achat des opérations déjà là est lu dans leur libellé à la première ouverture.

## 1.2.0

- **Un seul endroit pour les documents** : l'écran « Importer » rejoint le **Coffre**. En haut, une zone de dépôt (un
  fichier, plusieurs, un dossier entier, glissés n'importe où dans la page) ; chaque fichier est rangé, lu quand
  Pécule le reconnaît, et ses données sont proposées à la relecture. En dessous, la liste des documents et l'onglet
  « Imports ». Un lot se relit à l'adresse `/documents?lot=…` ; l'ancienne adresse `/importer` y renvoie.
- **Analyse → Frise** : les paiements du mois posés sur le calendrier, un couloir par moyen de paiement, une bulle
  par opération (l'aire suit le montant), le reste du mois cumulé jour après jour et, pour le mois en cours, les
  prélèvements habituels encore attendus. Survol : le détail du jour ; clic : ses opérations ; vue en tableau.
- **Diagramme de flux** : ce qui s'ouvre au clic se reconnaît (chevron, halo à l'arrivée, survol et clavier).
- **Menu** : un clic sur un compteur ouvre l'écran déjà filtré (opérations à classer, factures à rapprocher, tâches
  en retard, alertes). **Foyer / Moi** est grisé sur les écrans qui ne dépendent pas des comptes.
- **Réglages → Comptes et connexions** : encart « Quelle source choisir ? » (Enable Banking gratuit pour un usage
  personnel, Finta sur abonnement, fichiers de la banque).
- **Logos** : près de deux cents enseignes de plus dans le référentiel des marques.

## 1.1.0

- **Pays, devise et fuseau horaire du foyer** (Réglages → Foyer) : tous les totaux s'expriment dans la devise du
  foyer, l'euro par défaut. Trente devises, celles dont la Banque centrale européenne publie un cours de référence.
- **Comptes en devise** : un compte peut être tenu dans une autre devise que celle du foyer (Enable Banking, fichier
  OFX / QIF / CSV, relevé importé, saisie à la main). Ses montants sont convertis au cours du jour de chaque opération
  et gardent leur valeur d'origine, affichée sous le montant ; son solde suit le cours du jour.
- Changer la devise du foyer recalcule opérations, soldes et historiques ; les montants saisis à la main (budgets,
  objectifs, placements, biens, crédits) gardent leur chiffre.
- Titres cotés dans une autre devise que l'euro acceptés (convertis au cours du jour) ; cours et crypto valorisés dans
  la devise du foyer.
- Hors de France : pas de calendrier fiscal français ni de fêtes locales ; les écrans Impôts et Retraite sont retirés
  d'office (on peut les remettre). Hémisphère sud : pas de thème de saison.
- Les unités amusantes des thèmes, dont le prix est fixé en euros, ne s'affichent que pour un foyer en euros. Le coût
  de l'IA reste compté en euros.
- Migrations `0026_devises` et `0027_evenement_crypto_valeur` (appliquées au démarrage). Un foyer en euros ne voit
  aucun changement.

## 1.0.0

Première version publique.

- Comptes, opérations, catégories et règles, analyse du mois, enveloppes et objectifs, factures et rapprochement.
- Patrimoine : épargne, placements, immobilier, crédits et échéanciers, crypto, projections.
- Situation : revenus et bulletins de paie, impôts, retraite. Coffre de documents et échéancier.
- Sources bancaires : Enable Banking, fichiers OFX / QIF / CSV, comptes tenus à la main.
- Import massif de documents avec contrôles, relecture et annulation.
- Assistant facultatif (fournisseur d'IA au choix), mode vocal, serveur MCP et connexion OAuth.
- Foyer à plusieurs membres, clés d'accès, mode démo, sauvegarde complète et restauration.
- Cinq langues : français, anglais, allemand, italien, espagnol.
- Installation par Docker ou sur un hébergement Node.js, `setup` et `doctor`, guide pour un agent IA.
