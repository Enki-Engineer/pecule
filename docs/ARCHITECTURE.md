# Architecture

Pécule est une application web monolithique : un serveur Node.js qui sert une API et une interface React, sur une
base MySQL ou MariaDB. Une installation sert un foyer.

```
navigateur (React)  ──  /api  ──  serveur Express  ──  MySQL / MariaDB
                                       │
                 banques (Enable Banking) · fournisseur d'IA · cours (facultatifs)
```

## Arborescence

| Dossier | Contenu |
| --- | --- |
| `src/client/` | Interface : `pages/` (écrans), `components/`, `api.ts` (requêtes), `i18n.ts`, `theme.ts` |
| `src/server/` | Serveur : `routes/` (API), `db/schema/` (tables), services par domaine, `tools/` (outils de l'IA), `imports/` (import massif), `demo/` (famille fictive) |
| `src/lib/` | Règles pures partagées par l'écran et le serveur, avec leurs tests |
| `src/i18n/` | Dictionnaires (le texte français est la clé) |
| `drizzle/` | Migrations et schéma de départ d'une installation neuve (`initial/schema.sql`) |
| `scripts/` | `setup`, `lien` (lien du premier démarrage), `doctor`, `maj` (mise à jour), `importer`, `paquet` (pièces jointes d'une version), sauvegarde et restauration, notes de version, base locale, outils de traduction |
| `bureau/` | L'appli de bureau, pour Mac, pour Windows et pour Linux : la coque Tauri (`src-tauri/`), sa fabrication (`fabriquer.mjs`, `pieces.json` : une liste de pièces par système ; `outils.json` : les outils épinglés qui font l'AppImage de Linux), son installation par une commande sur Mac (`pecule-mac.sh`) et par son installateur sous Windows, ses essais (`essais/`) |
| `skills/` | La compétence « pecule » pour un agent IA (installer, vérifier, mettre à jour), telle que la distribuent `npx skills`, `gh skill` et le catalogue de plugins de Claude Code ; `.claude/skills/pecule` en est la copie lue dans le dépôt |
| `public/` | Fichiers statiques : icônes, service worker, script de thème |
| `docs/` | Guides d'installation, d'import et de connexion des banques |

Le build produit `dist/client` (interface) et `dist/server.mjs` (serveur en un seul fichier, migrations à côté).

## Les domaines

- **Banque** — `accounts`, `transactions`, `categories`, `rules`. Une opération arrive d'Enable Banking
  (`src/server/enable-banking.ts`), d'un fichier (`bank-files.ts`) ou d'une saisie. Elle porte une référence stable ;
  une lecture retrouve sa ligne, ou la rapproche d'une ligne déjà là (`src/lib/bank-reconcile.ts`). Le classement suit
  l'ordre : choix manuel, règle, même libellé déjà classé (`guess.ts`). Les doublons de carte sont marqués, jamais
  supprimés.
  Une lecture complète a lieu quelques fois par jour, les banques comptant les lectures : un compte que la banque
  n'a pas rendu cette fois-là est repris seul aux passages suivants (`src/lib/bank-failures.ts` : le genre du refus,
  lu dans le code d'erreur d'Enable Banking — une panne passagère se reprend, une limite atteinte ou un accord
  refusé non —, le compte des essais, et ce qui s'écrit au suivi technique). L'écran dit quels comptes manquent et
  pourquoi ; l'encours d'une carte qui n'a pas été lue reste celui de la lecture d'avant. Une source qui échoue
  n'empêche pas l'autre d'être lue (`syncBanks`, `src/server/bank-sync.ts`).
  Un connecteur dont la clé est posée par l'hébergement — Finta, les deux services crypto — se débranche dans
  l'appli, par l'administrateur (`switchService`, `src/server/service-keys.ts`) : Pécule ne s'en sert plus, la
  variable reste où elle est, et rebrancher la reprend telle quelle.
- **Libellé, nom et clé d'une opération** — `label` est ce que la source écrit, `merchant` un nom quand elle en
  donne un, `bank_label` le libellé entier de la banque, `label_key` ce par quoi une opération en retrouve une autre
  (`labelKey`, `src/lib/labels.ts` : le classement d'office, les règles, le motif d'un engagement, les séries). Deux
  choses qu'une source écrit ne nomment personne. **Un faux nom** (`NO_NAMES`, `noName` : « Inconnu ») n'est ni un
  nom, ni un titre, ni une clé. **La ligne de change d'un achat en devise** (`src/lib/fx-label.ts` : `fxLine`,
  `withoutFx`, `fxOnly` — telle que la banque l'écrit, « 30,00 USD / 1 euro = 1,10 », ou telle qu'un libellé la
  garde, ponctuation en espaces) n'est ni un libellé, ni une clé : la clé, le titre (`txTitle`), le nom d'un
  marchand (`merchantName`), le jour d'achat lu dans un libellé, la première ligne d'une lecture directe
  (`ebHeadline`) et un libellé d'historique (`historyLabel`) la laissent de côté. Un achat dont la source n'a
  transmis que cette ligne a une clé vide — il n'est classé d'après aucun autre — et s'affiche « Achat en devise »
  avec sa devise ; ce qui revient chaque mois le reconnaît à son prix dans sa devise (`seriesKey`,
  `src/lib/recurring.ts`). **Ce qui est déjà en base se répare par une passe, pas par une migration**
  (`repairLabels`, `src/server/label-repair.ts` ; règle pure `relabelled`, `src/lib/label-repair.ts`) : le faux nom
  est retiré, la ligne de change quitte le libellé, le marchand que nomme le libellé de la banque y prend sa place
  quand il ne reste rien, la clé est refaite, et les opérations encore sans catégorie que ces clés désignent sont
  classées comme à leur arrivée. Aucune catégorie posée n'est touchée. La passe est rejouée au démarrage, après
  toute lecture de la banque (`afterBankSync`), après l'import d'un export de la banque et après l'adoption d'un
  compte par la lecture directe — partout où un libellé de banque peut arriver après l'opération ; sur une base
  réparée, elle n'écrit rien. Une source qui relit une opération réparée sous sa seule ligne de change n'en récrit
  ni le libellé ni la clé (`syncFromFinta`).
- **Le nom donné à la main** — ce que ni la source ni la banque ne nomment, le membre le dit (règles pures
  `src/lib/tx-name.ts` ; l'écriture, `src/server/tx-names.ts`). Le nom s'écrit dans `merchant`, là où tout le monde
  le lit déjà, avec sa marque (`merchant_source` : « manuel ») et le nom d'avant à côté (`merchant_before`, retenu
  une fois : renommer une opération déjà nommée garde celui d'avant le premier nom) ; la clé de libellé suit le nom.
  **Une seule écriture**, par où passent l'écran (`PUT /api/transactions/:id/name` ; le crayon de la fiche,
  `components/TxName.tsx`), l'assistant et le serveur MCP (`set_transaction_name`) : ce qu'elle ferait se calcule
  d'abord (`namePlan` — par les comptes du membre, tout ou rien ; la catégorie qu'une opération sans catégorie
  prendra, d'une règle ou du précédent le plus récent, en base ou dans la même demande ; les engagements dont le
  motif perd ou retrouve le débit, celui qu'un autre membre garde pour lui n'étant pas nommé), puis s'applique tel
  quel (`applyNames`, opération par opération, seulement si elle est encore telle que le plan l'a lue ; elle rend de
  quoi annuler). **La marque tient le nom** : une source qui relit l'opération n'en récrit ni le nom ni la clé, et
  ce qu'elle nomme devient le nom d'origine (`syncFromFinta`) ; la reconnaissance des prélèvements passe son tour
  (`debitNaming`) — sauf pour le prélèvement que le membre relie lui-même à un engagement, dont la marque s'en va
  (`nameDebits`) — ; la remise à zéro des noms d'engagement ne le retire pas (`resetDebitNames`) ; un nom donné à
  la main ne sert pas de modèle aux libellés de banque de même forme (`nameFromBankLabels`) ; la réparation des
  libellés ne retire qu'un faux nom. « Reprendre le nom d'origine » (`nameRestored`) rend le nom d'avant, retire la
  marque, et fait rejouer ce qui nomme d'office. La fiche d'une opération lit ce que le serveur dit de son nom
  (`name` de `GET /transactions/:id/details` : donné à la main ou non, le nom d'avant, et s'il est celui d'un
  engagement relié à ses prélèvements — le renommer là le détacherait, ce que le champ dit avant le geste) ;
  renommée, elle se relit sans se fermer (`useTransactionRow`).
- **Devises** — le foyer a un pays, une devise et un fuseau horaire (Réglages → Foyer ; `src/lib/countries.ts`,
  `src/server/region.ts`). Tous les montants gardés (`amount`, `balance`, historiques) sont dans la devise du foyer :
  aucune statistique ne convertit. Un compte tenu dans une autre devise est converti à l'arrivée, au cours de référence
  de la Banque centrale européenne du jour de l'opération (`src/server/fx.ts`, table `fx_rates`, pivot euro), et garde
  son montant d'origine (`original_amount`, `original_currency`, `balance_original`). Chaque jour, les soldes en devise
  sont ramenés au cours du jour. Changer la devise du foyer recalcule opérations, soldes et historiques à partir des
  montants d'origine (`src/server/currency-change.ts`) ; les montants saisis à la main gardent leur chiffre.
- **Statistiques** — `src/server/stats.ts` définit une fois ce qu'est une dépense, un revenu, un mouvement interne ;
  la vue `tx_lines` éclate les opérations ventilées. Tout écran et tout outil de l'IA passent par là. Une période
  d'analyse est un mois (`2026-11`) ou une année entière (`2026`) : `src/lib/periods.ts`. Elle se choisit dans la
  barre du haut sur ordinateur (`components/PeriodPicker.tsx`) et par le nom de la période sur l'écran Analyse du
  téléphone, sur la même grille (`components/PeriodGrid.tsx` ; règles pures dans `src/lib/period-picker.ts`).
- **Virements entre comptes** — un mouvement interne est neutre tant que ses deux comptes sont comptés dans la vue du
  membre ; si le compte d'en face ne l'est pas (sorti de ses statistiques, ou compte commun dans le périmètre
  « Moi »), la ligne compte en revenu (« Apports de … ») ou en dépense (« Versements à … »). `src/lib/transfers.ts`
  rapproche les deux bouts d'un virement (même montant, sens opposé, cinq jours d'écart au plus, un seul pendant par
  ligne) et nomme ce qu'il devient ; la table `transfer_peers` garde le compte d'en face, recalculée par
  `src/server/transfers.ts` dès que l'empreinte des mouvements internes change (contrôlée avant toute lecture : une
  requête légère, aucun chemin d'écriture à accrocher) ; `lineKind`, `isExpense`, `peerOwner` et `transferKey`
  (`src/server/stats.ts`) en font la définition commune, et `nameTransfers` donne à ces lignes leur nom dans une
  répartition. L'opération garde sa catégorie : rien n'est réécrit, et chaque membre a sa lecture.
- **Jour d'une opération** — `transactions.date` est le jour d'écriture de la banque (pour une carte à débit
  différé : le jour du prélèvement, le mois suivant) ; `purchase_date` est le jour de l'achat, donné par la banque
  ou lu dans le libellé (`src/server/stat-dates.ts`). Le foyer choisit lequel compte (Réglages → Foyer, ligne
  `stats:date_basis` d'`app_kv`) : la vue `tx_lines` rend le jour retenu dans sa colonne `date`, et une lecture
  directe de `transactions` le calcule par `statDate()` (`src/server/stats.ts`). Changer de réglage ne réécrit rien.
- **Carte à débit différé** — ses achats sont écrits sur un compte de carte, au jour du prélèvement ; la ligne
  mensuelle écrite sur le compte prélevé se relie à sa carte et à ses achats par `linkStatements`
  (`src/lib/card-statements.ts`, règles pures) : les achats écrits ce jour-là — et, s'ils ne font pas le montant, les
  dernières journées d'achat passées d'un relevé au suivant jusqu'à l'égaler au centime (le jour d'un prélèvement, le
  flux d'une banque peut dater de travers, pour quelques heures, les achats de la veille de l'arrêté). Sans solution,
  le relevé garde les achats de son jour et dit l'écart ; un montant que deux cartes se disputent ne désigne
  personne. `src/server/card-statements.ts` le lit à chaque demande, par les comptes du membre : la ligne de la liste
  (`statement`), la fiche d'une opération (composition d'un relevé, relevé d'un achat), les filtres `statement` et
  `upcoming` de `GET /transactions`, l'outil `get_transaction`, le compte qu'une carte prélève (`cardDebitAccounts`,
  `src/server/balance.ts`). Sa seule écriture : après chaque arrivée d'opérations, un relevé sans catégorie dont les
  achats sont retrouvés au centime est rangé en mouvement entre comptes (`fileCardStatements`). L'encours d'une carte
  — son prochain relevé — est lu à la banque quand une connexion le donne, sinon fait de ses achats en attente
  (`deferredCards`, `GET /cards` ; la démo en a une). Il comprend les autorisations en cours de la carte, dites à
  part (`held`).
- **Autorisations en cours** — ce que la banque a autorisé sans l'avoir encore écrit (un achat par carte du jour)
  n'est pas une opération : ni date d'écriture, ni référence définitive, un montant qui peut changer. Ces paiements
  vivent dans leur table, `bank_holds`, jamais dans `transactions` ni dans `tx_lines` : aucune statistique ne les
  voit. La lecture de la banque les reconnaît (`ebHold`, `src/lib/enable-banking.ts`) et refait la liste de chaque
  compte qu'elle a lu (`saveHolds`, `src/server/holds.ts`) : une autorisation qui n'est plus annoncée s'efface —
  l'achat vient d'être écrit et arrive comme une opération. La banque recopie sur le compte courant l'annonce d'un
  achat fait avec une carte dont elle montre aussi le compte : la copie n'est pas gardée (`ownHolds`,
  `src/lib/holds.ts`). Elles se lisent par les comptes du membre (`memberHolds`, `GET /holds`), tant qu'une lecture
  récente les annonce (`HOLD_FRESH_DAYS`), et ne comptent que là où la banque les compte : dans l'encours d'une
  carte à débit différé, et dans la prévision d'un compte courant dont le solde gardé est un solde comptable
  (`counted` : un solde « attendu » les porte déjà). À l'écran, un encart en pointillé, au sablier
  (`components/Holds.tsx`) : en tête des opérations sous « À venir », et dans la fiche du prochain relevé d'une
  carte. L'assistant les lit par `get_pending_authorizations`. Une facture ne se relie qu'à une opération : celle
  qu'une autorisation paie attend, et le dit (voir « Factures »).
- **Prévision** — ce qui revient chaque mois (prélèvements, abonnements, salaire) est reconnu dans l'historique
  (`src/lib/recurring.ts`) : au même libellé, d'un montant stable, ou à défaut au même montant au centime (une
  mensualité dont le libellé a changé). C'est attendu sur le mois en cours et les trois suivants (`forecast`,
  `src/server/flows.ts`).
- **Solde bas** — chaque membre a sa règle (seuil, délai de prévenance, comptes surveillés ; ligne
  `solde:regle:<membre>` d'`app_kv`, `src/lib/balance.ts`). La prévision d'un compte (`src/server/balance.ts`) part de
  son solde et y ajoute ce qui est attendu sur ce compte-là : ses récurrences des cinq derniers mois, mouvements entre
  comptes compris, le relevé d'une carte à débit différé lu à la banque, et — au jour même, en une ligne — les
  autorisations en cours que le solde du compte ne porte pas encore. Elle nourrit la notification « Solde bas »,
  l'écran « Soldes à venir » (`pages/Balances.tsx`), le bandeau du calendrier du mois et du tableau de bord du téléphone, Réglages →
  Notifications, et deux outils de
  l'assistant (`get_balance_alert`, `set_balance_alert`). À l'écran, les mouvements attendus d'un compte forment un
  échéancier : rangés par jour avec le solde à la fin de chacun — celui de la courbe, ce jour-là (`movementDays`,
  `movementTotals`, `src/lib/balance.ts`) —, chacun montré comme une opération (sa marque, sinon l'icône de sa
  catégorie : le serveur joint au mouvement la catégorie et le moyen de paiement de sa série, et le nombre d'achats
  en attente d'un relevé de carte).
- **À traiter** — la liste du tableau de bord (une carte sur ordinateur, un bloc de l'accueil sur téléphone) n'est
  gardée nulle part : `GET /attention` la calcule à chaque affichage (`src/server/attention.ts` : un fait par genre
  de ligne, lu par les comptes du membre ou par `(owner_user_id IS NULL OR owner_user_id = ?)` ; les alertes
  techniques pour l'administrateur seul). Ses règles sont pures (`src/lib/attention.ts`) : les genres dans l'ordre de
  ce qui presse, une ligne par genre ou par objet (un compte au solde bas, une valeur qui date), leurs textes — les
  mêmes à l'écran et pour l'assistant —, et le regroupement d'un genre à partir de trois lignes. Chaque membre règle
  ce qui lui est signalé (ligne `attention:<membre>` d'`app_kv` : genres coupés, âge à partir duquel une valeur
  saisie à la main date, lignes remises à un jour donné ou plus signalées du tout) par le menu d'une ligne
  (`components/Attention.tsx`), par Réglages → Notifications (`components/AttentionSettings.tsx`) ou par l'assistant
  (`get_attention`, `set_attention`). Une ligne remise revient d'elle-même à son jour ; ce qui n'a plus lieu d'être
  (un objet retiré) s'efface de la liste des lignes mises de côté. `GET /nav-counts` rend à la fois les compteurs —
  ce qu'il y a, dont les écrans se servent (le bouton « Classer ») — et `signals`, ce que le membre veut voir
  signalé : les pastilles du menu lisent `menuSignals()` (`src/client/nav.ts`), dans les quatre formes du menu.
- **Marques et logos** — `src/lib/brands.ts` reconnaît une marque dans un libellé : les enseignes que le foyer a
  ajoutées (table `custom_brands`, Réglages → Classement, `src/server/brands.ts`), puis le référentiel commun. Un logo
  est téléchargé une fois par le serveur et gardé en base (`logos`, `src/server/logos.ts`) : icône du site d'une
  marque du référentiel ou d'une enseigne du foyer, logo d'une banque reliée par Enable Banking quand l'icône de son
  site ne fait pas mieux (`src/lib/bank-logos.ts`), image d'une crypto. Jamais un domaine venu d'ailleurs ; en démo,
  rien hors du référentiel.
- **Factures** — `invoices`, `invoice_items` ; lecture par l'IA, rapprochement avec l'opération qui l'a payée
  (`src/lib/invoices.ts`), ventilation de l'opération d'après les articles. Une facture sans opération dont le
  paiement est en cours d'autorisation — une autorisation des comptes du membre, du même montant, chez le même
  marchand, à une date proche (`heldPayments`, la règle du rapprochement appliquée à ce qui n'est pas encore
  écrit) — le dit (`awaitedInvoices`, `src/server/invoices.ts`) : « en cours d'autorisation » dans la liste,
  l'encart des autorisations dans sa fiche. Rien n'est relié ni gardé : c'est calculé à la lecture, et elle sort
  de ce qui est « à rapprocher » (`TO_MATCH`, `notInvoices` : l'écran, « À traiter », les outils de l'assistant)
  tant qu'elle attend. L'achat écrit, le rapprochement d'office la relie comme une autre. **Une facture n'est pas
  toujours celle du paiement** — la facture d'origine d'un achat d'occasion payé à un particulier, un paiement en
  plusieurs fois, un prix négocié : autre montant, autre date, autre bénéficiaire —, et le rapprochement, qui ne
  retient qu'un même montant ou un même marchand autour de sa date, ne propose alors rien. Le membre désigne donc
  l'opération lui-même : la fiche d'une facture la cherche par son libellé, son montant ou son jour
  (`paymentQuery`, `src/lib/invoices.ts` ; `searchPayments`, `GET /api/invoices/:id/payments`), l'assistant par
  `search_transactions`, et le lien (`linkInvoice`) ne contrôle ni montant ni date. Ce qu'il fait de la catégorie
  de l'opération n'a qu'une règle, pure (`splitPlan`) : `ventilate` l'écrit, et la confirmation de `link_invoice`
  la montre avant le geste (`plannedSplit`) — une catégorie que le membre a choisie reste, et c'est le montant de
  l'opération qui est ventilé, pas celui de la facture. Une facture reliée à la main n'est plus notée « aucune
  opération attendue ».
- **Patrimoine** — `assets`, `loans` et `loan_schedule`, `crypto_positions`, `prices`, `wealth_snapshots` (un
  instantané par membre et par jour). Les quantités crypto viennent de sources par membre (`crypto_sources`,
  `src/server/crypto.ts`) : un portefeuille lu par son adresse publique, sans intermédiaire ni clé
  (`src/server/chains/` : Bitcoin, Ethereum et chaînes compatibles, VeChain, Solana, Cardano, MultiversX ; genres et reconnaissance d'une adresse
  dans `src/lib/crypto-chains.ts`, jetons lus dans `src/lib/crypto-tokens.ts` — et, là où un explorateur public liste les jetons d'une adresse, ceux
  hors de cette table qui ont un cours et une capitalisation connus), un compte d'exchange relié par une
  clé d'API en lecture seule, gardée chiffrée (`src/server/exchanges/` : onze exchanges ; une
  liste blanche de chemins de lecture par exchange, et le refus d'une clé qui peut faire plus que lire quand
  l'exchange dit ses droits ; pour Coinbase, une clé Ed25519 comme une clé ECDSA (`coinbaseKey`) ; guides et codes d'actifs dans `src/lib/crypto-exchanges.ts`), les exports d'une appli sans clé d'API (appli
  Crypto.com, SwissBorg — un classeur Excel se lit par `src/server/xlsx.ts`, sans paquet : mouvements gardés dans `crypto_file_moves`, lus par `src/lib/crypto-files.ts` ; un « solde constaté » y comble le trou
  d'un export : le solde part de lui, les mouvements venus après s'y ajoutent), le compte CoinStats du
  foyer s'il en a un, ou la saisie à la main. Le capital restant dû d'un crédit est celui de la dernière échéance passée
  de son échéancier (`src/lib/loans.ts`). Un placement peut suivre les versements qu'il rapporte
  (`assets.payout_match`, `src/server/payouts.ts`, `src/lib/payouts.ts`) : ce sont les entrées d'argent dont le
  libellé porte son texte, lues dans les opérations ; avec `valuation = 'versements'`, sa valeur est le dernier
  versement reçu, relue après chaque synchronisation.
  Le journal des mouvements crypto (`crypto_events`, `src/server/crypto-events.ts`) est à part : un récit privé que
  le membre tient à l'écran ou par l'assistant (genres en liste fermée, période, état « en attente » :
  `src/lib/crypto-events.ts`) ; il ne change aucune position. Pécule lui propose des mouvements, jamais écrits sans
  le membre (`src/server/crypto-proposals.ts`, règles pures dans `src/lib/crypto-moves.ts`) : une opération
  bancaire vers une plateforme crypto, relue à chaque fois dans ses opérations, et un solde qui a bougé entre deux
  synchronisations, gardé dans `crypto_proposals`. Les lignes lues dans les exports d'une appli (`crypto_file_moves`)
  se consultent par portefeuille, et le membre note au journal celles qu'il choisit (`sourceMoves`).
  Quand un exchange donne son registre et que la clé permet de le lire (Kraken, `readExchangeHistory`), un achat
  ou une vente reconnu dans les soldes y trouve sa date, son cours et ses frais exacts (`src/lib/crypto-ledger.ts`).
- **Situation** — `properties`, `commitments` (engagements récurrents), `payslips`, `tax_returns`, `property_taxes`,
  `retirement_simulations`, `career_periods`, `projections`. Les indicateurs sont recalculés, jamais stockés.
- **Saisie à la main du patrimoine** — un placement, un bien et un crédit s'ajoutent, se corrigent et se retirent à
  l'écran, sans IA ni document (`components/WealthAdd.tsx` : « Ajouter » demande quoi, puis ouvre la feuille ; la
  flèche de son titre ramène au choix — `back` de `Sheet`, comme pour toute fiche ouverte depuis une autre).
  La valeur d'un bien vit dans le placement qui lui est lié (`properties.asset_id`), créé avec lui ou repris d'un
  placement « immobilier » déjà saisi ; ses crédits sont ceux de `properties.loan_ids`, que tiennent
  `src/server/properties.ts` et `attachLoan` (`src/server/loans.ts`) — l'extracteur de prêt l'écrit aussi. Un
  crédit saisi à la main a un échéancier calculé d'après son capital, son taux et sa durée (`buildSchedule`,
  `src/lib/loans.ts` ; `loans.source = 'calcul'`), recalculé quand ils changent et signalé comme tel sur sa
  fiche ; celui d'un tableau d'amortissement (`'tableau'`) fait foi : on n'en corrige que le nom, la banque, le
  bien et la part. Un placement porte son type (`assets.kind`, `ASSET_KIND_INFO`, `src/lib/assets.ts`) : la poche en
  découle, les produits propres à la France ne sont proposés qu'à un foyer qui y vit, et le montant versé ne se
  demande que pour un placement dont la valeur bouge. Un bien porte son genre (`PROPERTY_KIND_INFO`,
  `src/lib/properties.ts`) : un bien que l'on désigne, détenu en direct ou par une SCI (sa valeur entière, et la
  part qu'on en a), ou des parts d'un fonds — SCPI, OPCI, financement participatif, groupement foncier —, dont la
  feuille demande la société de gestion, le nombre de parts (deux faits de la fiche, `SHARES_FACTS`) et les
  revenus distribués, gardés là où un bien loué garde son loyer. **La part d'un bien se nomme et se compte d'une
  seule façon** : la quote-part du membre est la part du placement lié (`assets.share`), celle d'un crédit est la
  sienne (`loans.share`) — pas toujours la même : un crédit pris seul sur un bien détenu à plusieurs. Comment un
  bien est détenu est une règle pure (`holding`, `src/lib/properties.ts` : en entier ; commun au foyer ; en
  indivision — un bien à soi dont on n'a qu'une part, ou un bien commun dans un foyer d'une seule personne ; « en
  partie » pour une SCI ou des parts, qui ne sont pas une indivision), et ce qui revient au membre aussi
  (`memberPart` : sa part de la valeur, chaque crédit pour sa propre part, sa part du loyer et des charges —
  c'est ce que compte son patrimoine, `computeWealth`). Les chiffres d'un bien restent ceux du bien entier ; le
  serveur rend la part à côté (`figures.mine`, `propertyFigures`), et l'écran la montre dans un encart
  (`src/client/propertyPart.ts` : la liste, la fiche, sur téléphone comme sur ordinateur ; `heldNote`,
  `src/client/wealth.ts`, pour le patrimoine, qui lit le genre du bien dans `property_kind`). La feuille d'un bien
  demande « En entier » ou « En indivision », puis la quote-part — en pourcentage, par une des fractions
  courantes, ou par une fraction écrite (`shareFromPercent`). **Une part est gardée à douze décimales**
  (`SHARE_DECIMALS` : les quatre colonnes `share`) : un tiers d'un bien est le tiers de sa valeur, au centime. Ce
  qui arrive arrondi — « 33,33 » saisi dans une feuille, 0,3333 donné par un assistant — est rendu à la fraction
  qu'il arrondit (`exactShare`, pour les dénominateurs d'`EXACT_DENOMINATORS`), à chaque écriture ; le champ d'une
  feuille porte la fraction quand deux décimales ne disent pas la part en entier (`shareField`), et la migration
  qui a élargi les colonnes a rendu à leur fraction les parts gardées jusque-là arrondies (`roundedShares`, qu'un
  test compare à la migration). L'affichage, lui, reste à deux décimales. **Le droit détenu sur un bien est sur son placement**
  (`assets.right_kind` : la pleine propriété, la nue-propriété ou l'usufruit ; `right_share`, `usufruct_birth`,
  `usufruct_end` : de quoi le chiffrer), et ce qu'il vaut est une règle pure (`rightValue`,
  `src/lib/property-rights.ts` : la part fixée à la main, sinon le barème de l'article 669 du code général des
  impôts — l'âge de l'usufruitier, ou les périodes de dix ans qui restent à un usufruit à durée fixe —, au jour où
  on le lit : rien n'est gardé de ce calcul). Le patrimoine compte la valeur × la quote-part × ce que vaut le
  droit (`computeWealth` : `shareValue` ; `fullShareValue` est la même part en pleine propriété), `memberPart`
  fait le même compte, au même centime, et ne rend aucun loyer à un nu-propriétaire, et les chiffres d'un bien
  restent ceux du bien entier. Un placement qu'un autre membre garde privé sous un bien commun ne s'écrit ni ne se
  retire depuis ce bien (`saveProperty`, `deleteProperty`). Le barème ne se propose qu'à un foyer qui vit en France (`rightProblem`, à la saisie) ; ailleurs le
  membre écrit ce que vaut son droit. La feuille tient sa saisie par des règles pures (`rightForm`, `formTerms`,
  `formBody`, `formChanged`) : la voie choisie efface l'autre, et un droit que l'on n'a pas touché n'est pas
  renvoyé. **Un bien ou un crédit commun compte la même part pour chacun, ou une part par membre** (`asset_shares`,
  `loan_shares` : une ligne par membre) : réparti, la part de chacun est sa ligne — aucune ligne, rien — et la
  colonne `share` n'est plus lue. La part qui revient à un membre ne se lit que par `assetShareSql` et
  `loanShareSql` (`src/server/member-shares.ts`), que prennent le patrimoine, la fiche d'un bien, celle d'un crédit
  et les relevés du jour ; elle ne s'écrit que par `applySplit`, qui pose une ligne pour chaque membre du foyer,
  retire la répartition quand l'objet devient privé ou reprend la même part pour tous, et fait refaire le relevé de
  chaque membre. Les règles sont pures (`src/lib/member-shares.ts`) : la somme ne dépasse pas le tout, un membre
  peut n'avoir rien, et ce qui manque est à quelqu'un qui n'est pas du foyer. Le serveur rend la répartition avec
  l'objet (`memberShares`) ; la feuille la saisit champ par champ (`useSplit`, `SplitFields`), la fiche la dit
  (« Parts des membres »), et l'assistant la donne par les prénoms. **Ce que l'assistant lit ou écrit d'un bien ou
  d'un crédit dit ce qui est compté pour le membre** (`src/lib/property-reading.ts` : `propertyReading`,
  `loanCounted` — des phrases écrites d'après `figures.mine`, jamais un second calcul) : `get_property` et
  `get_loan` le rendent (`reading`), chaque outil qui écrit un bien ou un crédit le redit dans sa réponse
  (`countedAfter`, `src/server/tools/parts.ts`), et un crédit compté pour une part plus grande que le bien qu'il
  finance y est signalé comme à vérifier (`heavierNote`) — juste pour un prêt pris seul, faux pour un prêt pris à
  plusieurs. Un crédit se corrige par l'assistant (`update_loan`, `src/server/tools/patrimoine.ts`), par l'écriture
  de l'écran (`saveLoan`) : son nom, sa banque, le bien financé, sa visibilité et sa part toujours ; ses
  conditions seulement s'il est saisi à la main — l'échéancier venu du tableau de la banque se remplace par un
  nouveau tableau. **La taxe foncière d'un bien est celle du bien entier ; ce qui en est à la charge du membre se
  calcule** (`taxCharge`, `src/lib/property-tax.ts`) : rien pour un nu-propriétaire — l'usufruitier la doit —, rien
  pour un bien qu'une société détient, celui d'une SCI ou les parts d'un fonds (`heldByCompany` : c'est elle la
  propriétaire, elle paie), la quote-part sinon, à moins que la fiche du bien ne dise autrement (`properties.tax_payer` : le foyer la paie en
  entier, pour sa quote-part, ou pas du tout — un choix du bien, d'où se déduit ce qui revient à chaque membre).
  Le serveur rend la part avec le bien (`figures.tax`) et le montant avec chaque taxe (`mine`) ; la fiche et
  l'écran Impôts le montrent sous « À ta charge », avec une bulle écrite pour qui n'est pas du métier
  (`src/client/propertyTax.ts`), et l'assistant le lit et l'écrit par les mêmes champs. **Un bien loué à plusieurs
  porte ses logements, et tire d'eux son loyer** (`rental_units` ; règles pures `src/lib/rental-units.ts`, écritures
  `src/server/rental-units.ts`) : un immeuble, une maison divisée en appartements, une colocation à un bail par
  chambre — chaque logement a son nom, son loyer, son dépôt de garantie, son bail et sa révision, et peut être
  vacant. Le loyer et le dépôt du bien sont la somme de ceux qui sont loués (`syncRentals`, refait à chaque
  écriture d'un logement), si bien que tout ce qui lisait le loyer d'un bien — rendement, part du membre,
  patrimoine, outils — n'a pas changé ; le premier logement reprend la location que le bien portait, le dernier
  retiré la lui rend, et tant qu'un bien a des logements son loyer et son bail ne s'écrivent que par eux
  (`leaseLocked` : la feuille du bien, l'assistant, un document relu). Ils se lisent et s'écrivent par la vue du
  membre sur le bien, ne gardent rien du locataire, et l'assistant a ses trois outils (`add_rental_unit`,
  `update_rental_unit`, `delete_rental_unit`). Les charges restent celles du bien. Un écran qui n'a rien à montrer le dit par
  `components/EmptyState.tsx` : le geste pour le remplir à la main, et le document que Pécule sait lire à la
  place, proposé seulement si le foyer a une IA. « Déposer un document » est mis en avant partout de la même façon
  (`.doc-feature`, `src/styles/index.css`) : en tête du choix d'« Ajouter » (`DocumentChoice`), où la carte reste
  sans IA pour dire qu'il en faut une, et sur le bouton des écrans vides.
- **Saisie à la main de la situation** — une année d'impôt, une taxe foncière, une estimation de retraite, un
  bulletin de paie et une poche des projections s'ajoutent, se corrigent et se retirent de même
  (`components/SituationAdd.tsx`, `src/server/situation-edit.ts`), dans les tables que remplissent les documents :
  l'écran, les totaux et l'assistant ne font pas la différence. Ce qui se calcule ne se saisit pas : le total et
  le taux moyen d'une déclaration (`returnTotals`, `src/lib/taxes.ts`), le taux du prélèvement à la source d'un
  bulletin (`withholdingRate`, `src/lib/payslips.ts`). Une déclaration se corrige champ par champ — un chiffre
  absent garde celui de l'avis —, un bulletin et une poche qui changent de clé (mois, employeur, nom, portée) sont
  déplacés, pas doublés, et gardent leur document ou leurs hypothèses. La situation officielle d'un membre et sa
  carrière se saisissent de même (voir « Retraite », plus bas).
- **Démarrer sans banque ni IA** — la présentation de bienvenue (« Tes comptes » : `WELCOME_SOURCES` porte « main »,
  qui finit sur « Créer mon premier compte ») et la carte « Bien démarrer » proposent de tenir ses comptes à la
  main et de saisir son patrimoine. Un écran qui vit des comptes et n'en trouve aucun le dit par
  `components/NoAccounts.tsx` (Opérations, Soldes à venir) ; Factures, Coffre et Budget ont leur écran vide
  (`EmptyState`), qui dit ce qu'une IA y ajouterait sans en dépendre. L'article du manuel « Tout remplir à la
  main » (`a-la-main`) dit où saisir chaque chose.
- **Engagements du budget** — ce qui compte dans les charges fixes (`COUNTED_STATUS`), ce qu'un engagement vaut par
  mois (`monthlyOf`) et les sections par groupe ou par type, chacune avec son total par mois et par an
  (`commitmentSections`), sont des règles pures (`src/lib/commitments.ts`) : l'écran Budget, `budget()`
  (`fixedByType`) et l'assistant donnent le même total — celui de toutes les assurances, par exemple, où qu'elles
  soient rangées.
- **Les opérations d'un engagement** — ce par quoi un engagement désigne ses opérations n'a qu'une définition
  (`designates`, `src/lib/commitments.ts` ; en condition de requête, `motifSql`, `src/server/situation.ts`) :
  reconnu dans les prélèvements (`label_regex`), ses opérations portent son nom ; sinon c'est son motif de libellé,
  cherché dans la clé de libellé de l'opération. « Dernier prélèvement » (`budget()`), « payé sur douze mois »
  (`paidFor`, `src/server/contracts.ts`) et le rapprochement de ce qui revient chaque mois la partagent. Le
  dernier prélèvement se lit avec son mois (`lastSeen` : son total, le nombre de ses paiements), au jour retenu par
  le foyer (`statDate`) : un contrat prélevé en deux fois sous un seul libellé se lit au mois, et l'écran Budget
  le dit (`seenMonth`, `pages/Budget.tsx`). **Le motif d'abord, le montant ensuite** (`matchBudget`,
  `src/lib/recurring.ts`) : une série dont toutes les opérations sont désignées par une ligne (`marks`, gardées
  par `recurringSeries`) est à cette ligne quel que soit son montant, une ligne peut en porter plusieurs, et ce
  qu'aucun motif ne désigne se rapproche au montant, sur les lignes qui ne portent encore rien. Ce qu'une ligne
  porte se dit (`lineLoads` : ses séries, leur total, l'écart avec son montant ; `offBudget` : l'écart qui vaut
  d'être signalé), au lieu de conclure « hors budget ».
- **La forme d'un prélèvement, d'une source à l'autre** — un engagement relié à ses prélèvements les reconnaît à
  la forme de leur libellé (`label_regex`, écrite par `shapeRegex`), et le serveur les nomme d'après lui
  (`nameDebits`, `src/server/debits.ts`). Deux sources n'écrivent pas le même libellé : l'une prend la référence du
  créancier, l'autre l'intitulé de la banque et garde la référence dans une ligne du libellé entier (`bank_label`).
  La forme se cherche donc dans tout ce que l'opération porte (`src/lib/debit-forms.ts` : `reading`, `finder`,
  `lineForms` — une ligne lue comme un libellé l'écrirait, coupée là où une lettre suit un chiffre). **La référence
  passe devant l'intitulé** (`Found`, `strongest`) : l'intitulé nomme le créancier, la référence le contrat. Une
  forme faite seulement de nombres ne se cherche pas dans les lignes (`anchoredForm`), et le serveur ne joue
  lui-même que les formes de la famille que Pécule écrit (`plainForm`) : la base borne le temps d'une expression,
  JavaScript non. Les séries de prélèvements se rangent par cette forme (`groupByForm`, pour `debitSeries`), le
  calendrier des prélèvements y lit ce qui est déjà passé (`monthDebits`), et la fiche d'un prélèvement y trouve
  l'engagement qui le reconnaît (`debitCommitment`). Un nom que la banque a donné n'est remplacé que s'il n'est que
  le créancier de l'intitulé (`headlineNames`, `src/server/bank-labels.ts`) ; un engagement créé avec sa forme nomme
  aussitôt, renommé ou retiré il rend ses noms (`former`). Retirer un engagement ou un document n'a qu'une écriture
  chacun (`deleteCommitment`, `src/server/situation.ts` ; `deleteDocument`, `src/server/documents.ts`), que prennent
  l'écran, l'assistant et le serveur MCP (`delete_commitment`, `delete_document`).
- **Corriger un engagement** — la fiche de l'écran Budget et l'outil `update_commitment` de l'assistant et du serveur
  MCP passent par la même écriture (`saveCommitment`, `src/server/situation.ts`). L'outil corrige ce que la fiche
  corrige de ce qu'un engagement dit de lui-même — son intitulé, sa nature, son groupe — et ce que seul
  `add_commitment` posait : sa catégorie, son fournisseur, son début. Ce qui est écrit est une règle pure
  (`identityPatch`, `src/lib/commitments.ts` : les seuls champs donnés, un texte vide valant « rien »), et c'est elle
  que la confirmation montre, avant et après. Les natures n'ont qu'une liste (`COMMITMENT_TYPE_IDS`,
  `COMMITMENT_TYPE_LABELS`), pour l'écran, sa route et les deux outils ; le nom d'un groupe tient dans sa colonne
  (`GROUP_NAME_MAX`).
- **Le reste réel du budget** — ce qu'il reste par mois une fois retranché ce que le foyer dépense vraiment se
  compare à ce que le membre choisit (règles pures : `src/lib/real-remainder.ts`) : une période — trois mois, douze
  mois, depuis janvier, le mois type (la médiane des douze derniers) — et des revenus — saisis dans le budget, ou
  réels. `budget()` (`src/server/situation.ts`) lit une fois vingt-quatre mois complets de `tx_lines`, par mois,
  nature (`lineKind`) et poste, et rend toutes les comparaisons (`remainder.figures`), les douze mois un à un
  (`bars`) et le tableau par poste de chaque période (`byPoste`) : l'écran passe de l'une à l'autre sans rien
  redemander, l'assistant les lit toutes. Un mois ne compte que si l'historique le couvre (`covered`), et « un an
  plus tôt » ne se dit que si les mêmes mois de l'an d'avant le sont tous. Le choix est un réglage du membre
  (`app_kv`, « reste:<membre> » ; `PUT /api/budget/remainder`), douze mois et revenus saisis d'origine ; les totaux
  du budget et `actualByPoste` le suivent. Rien n'est écarté du calcul : c'est la période qui pondère une dépense
  exceptionnelle. À l'écran : la tuile, la carte `RemainderCard` (`components/RealRemainder.tsx`) et le tableau par
  poste lisent le même choix.
- **Relier un prélèvement à un engagement** — « Nommer ce prélèvement », dans la fiche d'une opération, et l'outil
  `link_debit` de l'assistant et du serveur MCP : une seule écriture (`linkDebit`, `src/server/debit-link.ts`).
  L'engagement apprend une forme, et c'est une règle pure qui dit laquelle (`formToLearn`,
  `src/lib/debit-forms.ts`) : la sienne s'il reconnaît déjà le prélèvement ; sinon celle d'un autre engagement qui
  se lit dans la référence du prélèvement — deux prêts dans la même banque : sous une forme moins précise, celle de
  l'intitulé, il ne passerait jamais devant son voisin — ; sinon celle du libellé. Ce que la liaison ferait se
  calcule avant d'écrire, par la reconnaissance elle-même jouée à blanc (`debitNaming`, avec la forme à l'essai,
  `trial` ; `nameDebits` n'en est que l'application) : c'est ce que la confirmation de l'assistant montre
  (`linkPlan`), et la liaison est refusée sans rien écrire quand elle ne tiendrait pas — le prélèvement reviendrait
  à un autre engagement de même forme, au montant plus proche (`recognizer`). Le prélèvement désigné lève ce qui
  retenait son nom (`given`) : le nom que la banque lui avait donné est remplacé, sur lui et sur ceux que
  l'engagement reconnaît sous ce même nom. « Nouvel engagement » passe par les mêmes fonctions
  (`commitmentFromDebit`). Le refus a deux écritures d'un même fait : dans les mots de l'écran (`refusal`), en
  français pour l'IA (`linkRefused`) — aucune ne nomme l'engagement qu'un autre membre garde pour lui.
- **Revenus et impôts du foyer** — Foyer / Moi (`scopeKind`, `src/lib/scope.ts`) vaut aussi pour Revenus et Impôts,
  où il compte les membres. Une déclaration (`tax_returns`) est commune (`owner_user_id` = 0) ou celle d'un membre,
  plusieurs par année de revenus ; les totaux par année viennent de `taxYears` (`src/lib/taxes.ts`), ceux des
  bulletins de `payslipYears` (`src/lib/payslips.ts`). Bulletins et déclarations personnelles d'un membre ne
  comptent dans la vue du foyer des autres que s'il partage ses revenus (`src/server/sharing.ts`, app_kv
  « partage:revenus:<id> », éteint par défaut) : montants seuls, jamais le document.
- **Retraite** — l'écran lit ses chiffres clés dans les faits du membre (`facts`, `entity_type` = « retirement »),
  retrouvés par le début de leur libellé (`RETIREMENT_FACTS`, `src/lib/retirement.ts`). Une simulation
  (`retirement_simulations`) est une estimation officielle — un chiffre recopié ou lu d'un document — ou la ligne
  d'un **scénario** du membre (`source` = « scenario ») : une hypothèse qu'il se donne, sous un nom
  (`scenario` ; pour une ligne d'avant cette colonne, le début de son libellé — `scenarioOf`), une ligne par âge de
  départ. L'écran trace une courbe pour les estimations officielles et une par scénario (`retirementChart`), sans
  nom de scénario écrit dans le code ; un scénario se crée, se renomme et se retire à la main
  (`src/server/situation-edit.ts`, `components/RetirementScenarios.tsx`) comme par l'assistant (`save_retirement`,
  `update_retirement_scenario`, `delete_retirement_scenario`), et un document relu peut en devenir un. La pension
  d'un scénario est le chiffre que le membre saisit, ou une **estimation de Pécule** (plus bas). La lecture d'un
  relevé de carrière et la démo écrivent les libellés que l'écran lit : un test compare la démo à ce que l'écran
  attend. **La situation officielle et la carrière se
  saisissent aussi à la main**, sans IA (`SituationSheet`, `CareerSheet`, `components/SituationAdd.tsx` ; « Ajouter »
  ouvre un choix, `RetirementChoice` : une estimation, un scénario, la situation, une période de carrière). La
  feuille de la situation ne demande que ce que l'écran lit — trimestres enregistrés et requis, âge légal, âge du
  taux plein, départ au plus tôt, jour du relevé — et les autres informations de la fiche, une par ligne ; elle
  n'envoie que ce qui a changé (`PUT /retirement/facts`). Ce qu'elle écrit est une règle pure (`situationFacts`,
  `src/lib/retirement.ts`) : un fait déjà là garde sa clé et le libellé qu'un document lui a donné, un fait nouveau
  prend ceux de la lecture d'un relevé (`FACT_INFO`) pour que l'écran le reconnaisse, un âge s'écrit comme sur un
  relevé (`ageValue`), un champ vidé retire le fait, et tout passe par le plan des faits (`planFacts`,
  `src/lib/facts.ts`), comme un document relu. À l'affichage, un libellé de la lecture d'un relevé se redit dans la
  langue du membre (`standardFact`) ; un libellé écrit autrement est gardé tel quel. Un nombre de trimestres se
  dit de même d'où qu'il vienne — écrit seul par un relevé lu ou par la feuille, avec son unité par l'assistant —
  (`plainQuarters` ; `shownFacts`, `components/RetirementScenarios.tsx`), et un nombre ne quitte pas son unité au
  bout d'une ligne (`tied`, `src/lib/facts.ts`). Une autre information dont la valeur est un jour se corrige dans
  un champ de date (`isDay`) ; l'unité d'une autre se lit dans le nom de son champ, sauf celle qui ne dit que le
  genre de la valeur (`shownUnit` : « date », « année », « texte »). Une période de carrière
  (`career_periods`) s'ajoute, se corrige et se retire (`saveCareerPeriod`, `deleteCareerPeriod`,
  `src/server/situation-edit.ts` ; `POST`, `PATCH` et `DELETE /retirement/career`) : nommée par son année ou ses deux
  années (`careerPeriod`), une seule par nom et par membre, quatre trimestres au plus par année (`maxQuarters`), pas
  d'année à venir. L'assistant fait de même, après « Confirmer » (`save_retirement` : une période champ par champ,
  un fait par sa clé ; `delete_career_period`). Pécule ne compte pas les trimestres passés et ne calcule aucune
  estimation officielle : ce sont les chiffres de la caisse, qu'il range.
  **La pension d'un scénario s'estime**, pour un foyer qui vit en France (`isFrance`) et un salarié du secteur
  privé : `src/lib/pension.ts` refait le calcul de la retraite de base du régime général et de la complémentaire
  Agirc-Arrco à chaque âge de départ, de l'âge légal à 70 ans, avec les barèmes de l'année (`PENSION_SCALES`,
  relevés à la source et mis à jour chaque année). Il part de ce que le membre a enregistré (`pensionCase` : la
  carrière année par année, `careerByYear` ; les trimestres de son relevé, complétés par les années de carrière qui
  le suivent ; ses points) et de ses hypothèses — sa naissance, son salaire à venir, ce qu'il gagne par an de plus
  que les prix, l'âge où il cesse de travailler. Les hypothèses sont gardées avec chaque ligne du scénario
  (`retirement_simulations.estimate`, en JSON ; `estimateOf`), qui reste une ligne de scénario : c'est à elles
  qu'on reconnaît une estimation de Pécule, et d'elles que repart « Recalculer ». Le serveur refait le calcul
  (`estimatedPension`, `saveEstimatedScenario`, `src/server/situation-edit.ts` ; `PUT
  /retirement/scenarios/estimate`) — l'écran n'envoie que des hypothèses —, et la feuille (`EstimateSheet`,
  `components/RetirementEstimate.tsx`) en montre l'aperçu par la même règle, dans la page. Un scénario saisi à la
  main n'est jamais remplacé par une estimation, une ligne estimée corrigée à la main devient le chiffre du membre,
  et la carte dit quand un scénario est à recalculer (`estimateStale` : la carrière, la situation ou les barèmes
  ont changé, ou la ligne n'a pas le net que le calcul donne). L'assistant fait de même (`estimate_retirement`,
  `save_retirement_estimate`). Le résultat est une pension brute et nette, dans les euros de l'année des barèmes :
  le net retire les prélèvements sociaux au taux de CSG que le membre choisit (`LEVIES` ; le taux normal sans lui),
  pas l'impôt sur le revenu. Trois choses affinent le calcul, sous un repli de la feuille, vides d'origine : les
  enfants (leurs trimestres, le salaire annuel moyen sur moins d'années, 10 % de plus à partir de trois) ; d'autres
  régimes, que Pécule ne calcule pas — leur pension est un montant que le membre donne, et ceux de ses trimestres
  qui en viennent comptent pour le taux mais sortent de la durée du régime général — ; et ce taux de prélèvements.
  Les points d'un relevé ancien sont complétés par les années de carrière qui le suivent (`pointsThrough`). Ce qui
  n'est pas compté — un départ avant l'âge légal, le calcul de la pension d'un autre régime, le minimum
  contributif, l'impôt — est dit à l'écran et dans le manuel. La retraite de la démo sort de cette règle
  (`demoCareer`, `src/server/demo/data-pilotage.ts`).
- **Documents** — `documents` (coffre, texte indexé, identifiants masqués par `src/lib/redact.ts`) et `agenda_items` ;
  le résumé, les faits clés et le texte d'un document ne s'écrivent que mis en forme par `indexed` — l'enregistrement
  d'un fichier déposé (`saveDocument`) comme le rangement d'un fichier d'un lot (`process`,
  `src/server/imports/batches.ts`), qui les écrivait tels quels jusqu'à la 1.136.1 ; ceux qu'un lot avait déjà rangés
  sont masqués une fois, au démarrage (`remaskBatchDocuments`, noté dans `app_kv`, « documents:masquage »). Le
  fichier d'origine n'est jamais touché ;
  les échéances des crédits, garanties et contrats sont calculées à la volée. Les tâches sans date se rangent à la
  main : leur ordre est celui du foyer, une liste d'identifiants gardée d'une pièce (`app_kv`, « agenda:ordre »),
  où chaque membre ne déplace que ce qu'il voit (`mergeOrder`, `src/lib/task-order.ts`) ; l'écran les groupe par
  domaine (`components/AgendaTasks.tsx`), et un geste sur plusieurs lignes passe par `POST /api/agenda/bulk`,
  tout ou rien. Un agenda (Calendrier d'Apple, Google Agenda, Outlook…) s'y abonne par un lien privé
  (`/ical/<jeton>.ics`, `src/server/ical.ts` : un jeton de portée « ical », son empreinte seule en base, un seul
  actif par membre, montré une fois) : il reçoit l'échéancier et, au choix du membre (`app_kv`, « ical:<membre> » ;
  `feedExpected` — allumé pour un nouvel abonné, éteint pour qui l'était déjà), ce qui est attendu sur ses comptes
  (`expectedOperations`, par ses comptes : ce que le calendrier du mois montre en pointillé, sans ce qui est en
  retard ni le prélèvement qui doublerait la prochaine mensualité d'un crédit, `withoutInstallments`). Le texte du
  flux et ses règles sont purs (`src/lib/ical.ts`) ; le bouton et sa fiche (`components/CalendarSubscribe.tsx`)
  sont les mêmes sur le calendrier du mois, sur l'Échéancier et dans Réglages → Accès extérieurs.
- **Nature d'un contrat** — `documents.topic` (`TOPICS`, `src/lib/contracts.ts`) : assurance auto, habitation,
  emprunteur, santé, énergie, box, mobile, véhicule. Lue par l'IA au rangement, devinée au titre et au résumé sinon
  (`guessTopic`, qui a aussi étiqueté une fois les documents déjà là : `fillDocumentTopics`), corrigible dans la fiche.
  Le coffre en fait un de ses filtres, la comparaison s'en sert pour proposer le contrat en cours.
- **La liste du Coffre** — elle arrive par pages de soixante : tout ce qui la range vient donc du serveur
  (`src/server/documents.ts`), jamais de l'écran. Le tri (`orderSql` ; les tris permis et leur lecture dans
  l'adresse : `VAULT_SORTS`, `vaultOrder`, `src/lib/vault.ts`), les filtres (`filterSql` : domaine, type, année,
  nature du contrat, échéance à venir, privés) et la recherche (`searchSql` : le plein texte rangé par pertinence,
  les titres et les résumés à défaut, et sous trois lettres les titres seuls, au début d'un mot — `wordStarts`).
  Sans tri choisi, une recherche range d'abord les documents dont le titre porte les mots cherchés (`titleHits`),
  puis par le score de l'index, ou du plus récent au plus ancien quand elle n'a cherché que dans les titres et les
  résumés : le score compte les fois où un mot revient, et un long acte passait devant le document qui porte les
  mots dans son titre.
  Le compte de chaque choix vient d'une seconde lecture (`documentFacets`, `GET /api/documents/facets`), une
  ligne par combinaison de ce que les filtres distinguent, et d'une règle pure (`facetCounts`) qui compte chaque
  filtre dans les autres filtres en cours. L'écran (`pages/Documents.tsx`) garde recherche, filtres et tri dans
  son adresse ; sa barre de pastilles (`components/VaultFilters.tsx`) reste collée sous la barre du haut — elle
  passe à la ligne sur ordinateur, défile sur téléphone —, et l'en-tête du tableau se colle sous elle
  (`StuckBar`, `--vault-bar`). Chaque document dit à quoi il est rattaché par son nom (`entityNames`, lu par les
  biens, les crédits et les placements que le membre voit ; `attachedTo`, `src/lib/documents.ts`). Le dépôt est un
  bouton de l'en-tête dès que le coffre n'est pas vide, et les imports à relire tiennent en une ligne.
- **La fiche d'un document** — `components/DocumentSheet.tsx`, ouverte par l'adresse de la liste (`?id=`). Son
  titre est celui du document ; sa carte dit le type, l'échéance, ce à quoi il est rattaché — un lien vers son
  écran, `entityPath` — et le résumé ; viennent ensuite ses gestes (ouvrir, corriger, retirer, faire lire, demander
  à l'assistant), les faits clés, la ligne du fichier — nom, poids (`fileWeight`), jour d'entrée au coffre, import
  d'origine (`originBatch` : lu dans la clé du document, et rendu seulement si l'import est celui du membre) —,
  l'aperçu et le texte. Elle mène au document d'avant et à celui d'après dans la liste chargée (`neighbours`,
  `src/lib/vault.ts` ; les flèches du clavier par `siblingKey`), et demande la page suivante au bout de ce qui est
  chargé ; la ligne de la liste lui sert de carte pendant que le détail arrive. Le rattachement se corrige dans
  « Modifier », parmi ce que le membre voit (`attachTargets`, `GET /api/documents/targets`), et le serveur le
  contrôle avant de l'écrire (`attachmentOf`), pour l'écran comme pour l'outil `update_document`.
- **La sélection multiple du Coffre** — « Sélectionner », au bout de la ligne du compte, donne une case à chaque
  ligne ; une barre (`VaultBulkBar`, `components/VaultBulk.tsx`) dit combien sont cochées et porte « Modifier »,
  « Supprimer » et « Terminer ». L'écran (`pages/Documents.tsx`) tient l'état ; ce qu'un clic y change, ce qui
  compte et ce que la correction envoie sont des règles pures (`pickRow`, `pickAll`, `pickedIn`, `bulkPatch`,
  `src/lib/vault.ts`) : « Maj » étend depuis la dernière ligne touchée, et seuls comptent les documents cochés qui
  sont dans la liste affichée. La ligne du compte défile avec la liste ; en sélection, la barre la remplace, dans la
  barre collée des filtres, pour rester en vue. Sur ordinateur elle a la hauteur du compte : aucune ligne ne
  bouge ; sur téléphone et dans une page étroite elle a deux rangées. La correction
  groupée (`BulkEditSheet`) donne à tous le même type, le même domaine, la même nature, le même rattachement ou la
  même visibilité — chaque champ part de « Ne pas changer ». Le serveur (`bulkDocuments`,
  `POST /api/documents/bulk`) écrit pour tous les documents demandés ou pour aucun, par la vue du membre, contrôle
  le rattachement comme la fiche, et prend deux cents documents au plus par demande (`BULK_MAX`) : l'écran en
  envoie plusieurs à la suite.
- **Comparaison de contrats** — rien n'est gardé : l'outil `compare_contracts` (`src/server/contracts.ts`) réunit le
  texte des offres et du contrat en cours (coffre), l'engagement du budget et ce qui a été prélevé sur douze mois
  (`tx_lines`, motif de libellé de l'engagement) ; échéance, préavis et partage du texte entre documents sont des règles
  pures (`src/lib/contracts.ts`). La méthode (périmètre égal, coût sur douze mois, verdict puis tableau) est dans les
  consignes de l'assistant ; ce qui est propre à la France (résiliation à tout moment) n'y figure que pour un foyer
  français.
- **Import massif** — `import_batches`, `import_items` ; `src/server/imports/` : file de lecture, registre
  d'extracteurs (schéma pour l'IA, contrôles arithmétiques, écriture), journal d'écritures annulable. La lecture
  arrive en flux (`read.ts`). Un extracteur peut déclarer une liste de lignes (`rows` : lue en plusieurs réponses
  quand elle est longue, montrée en entier et corrigeable ligne à ligne à la relecture), les autres parties d'un même
  fichier (`parts` : une ligne `import_items` par partie, colonne `part`), un choix partagé entre les fichiers d'un
  lot (`shared`) et une vue d'ensemble du lot (`overview`). Le schéma d'un extracteur ne porte pas plus de seize
  champs à plusieurs types (« nombre ou null ») : le fournisseur refuse la demande au-delà (`MAX_UNIONS`,
  `unionCount`, `registry.ts` ; un test compte ceux de chaque extracteur). Ce qu'un document changerait à
  l'existant est relu à l'ouverture du fichier et avant « Valider ce qui est sûr » (`freshExisting`,
  `batches.ts`) : un fichier du même lot validé depuis sa lecture a pu le changer. La liste d'un lot le dit sans
  qu'on ouvre rien : un fichier validé, ou une validation annulée, fait relire l'existant des autres fichiers à
  relire du lot (`refreshOthers` — ceux du même type d'abord, `refreshOrder`, `src/lib/imports.ts` ; deux secondes
  au plus, `REFRESH_BUDGET_MS`, le reste se relit à son ouverture), et « Valider ce qui est sûr » le fait une
  fois, à la fin. Une relecture qui échoue ne retient pas la validation qui l'a demandée.
- **Une lecture qui se voit** — ce que l'écran montre d'un dépôt et de la lecture qui le suit. À l'instant où le
  dépôt est pris, le pourtour de l'écran s'éclaire une fois (`flashDrop`, `src/client/reading.ts` ; `DropFlash`,
  monté dans la coquille). Un lot est lu sur le serveur, où que l'on soit : la liste des imports dit pour chacun
  combien de fichiers sont à l'envoi, en attente et en lecture, et si la lecture de fond est en pause
  (`listBatches`, `readingPaused`, `GET /imports`) ; la règle qui en tire l'état d'une lecture est pure
  (`src/lib/reading.ts` : en cours, en pause, à l'envoi, au repos). L'écran de l'import porte un encart
  (`ReadingBanner`, `components/Reading.tsx`) et anime la ligne du fichier lu ; le Coffre montre l'import qui lit
  (`ReadingCard`) ; un lot suivi (`watchBatch`, gardé le temps de l'onglet) a sa fin dite par la coquille
  (`ImportWatch`), qui relit la liste toutes les quatre secondes tant qu'un lot est suivi, et plus du tout ensuite.
  Un fichier lu pendant qu'on attend — une facture, un document du téléphone — tient une note en haut de l'écran
  (`readingNote`). Ce qu'une lecture finie laisse se compte par une règle pure (`batchLeft`, `lineLeft`) : à
  relire, pas lu, rangé avec une remarque — l'encart et le message de fin ne disent que tout est à sa place que
  si rien n'est laissé. Allure : `src/styles/lecture.css`.
- **Reprise d'un historique par les relevés** — l'extracteur `releve` se sert des quatre : un relevé de plusieurs
  comptes donne une proposition par compte, ses opérations se corrigent une à une, le compte choisi pour un relevé
  vaut pour les autres relevés du même compte, et le lot dit si la série s'enchaîne (solde d'arrivée d'un relevé =
  solde de départ du suivant) ou s'il manque un relevé. Les règles sont pures (`src/lib/statements.ts` : même
  compte, écart de solde, ligne qui l'expliquerait, série). Une opération déjà connue n'est pas recréée : même jour
  et même montant, puis à trois jours près contre les seules opérations fournies par une banque.
  Carte à débit différé : un achat listé dans le compte garde son jour d'achat (`purchase_date`) ; un détail imprimé
  à part est un compte de carte (achats écrits le jour du prélèvement, total du compte prélevé rangé en mouvement
  interne, dans un ordre de validation comme dans l'autre). Un PDF trop long pour être montré d'une pièce est découpé
  en tranches de pages (`splitPdf`, `src/server/documents.ts`, dans un fil à part ; `mergeSegment`, `read.ts`).
- **Classement en lot par l'IA** — `src/server/classify-ai.ts` : les opérations sans catégorie du membre sont
  réunies par libellé (`src/lib/classify.ts`), l'IA propose une catégorie par libellé d'après le référentiel et ce
  que le foyer a classé lui-même, et rien n'est écrit avant que le membre applique ce qu'il a retenu (annulable,
  règle créée par libellé s'il le demande). Routes `POST /api/transactions/ai-classify` et `…/apply`, fermées en démo.
- **Référentiel de départ et mise à jour du référentiel** — `src/lib/starter.ts` : les catégories, leurs noms dans
  les cinq langues et les règles des grandes enseignes qu'une installation neuve reçoit (`seedStarter`,
  `src/server/starter.ts`). Le référentiel appartient ensuite au foyer, mais ce que le jeu de départ gagne lui arrive
  de lui-même, au démarrage qui suit la mise à jour (`updateStarter`, sous verrou, après la lecture du pays) : les
  noms revus (`STARTER_NAMES_BEFORE`, `STARTER_POSTES_BEFORE`), là où il porte encore le nom d'avant, puis les
  catégories ajoutées (`added`). Ce qu'il en a reçu est gardé dans `app_kv` (« depart:categories » : code du jeu →
  code chez lui). Les règles sont pures (`src/lib/starter-update.ts`) : ce qu'il lui manque, le rang de la catégorie,
  ce que deviennent les règles de départ — ajoutées, reprises à leur ancienne catégorie si le foyer ne les a pas
  touchées, accompagnées des règles plus précises qui les bornent — et les opérations qui la rejoignent : celles que
  ces règles classent chez elle et qui n'avaient pas de catégorie, ou que la règle d'avant avait rangées ailleurs.
  L'ajout se reprend après un démarrage coupé (la catégorie, puis les opérations, puis les règles ; ce qui est reçu
  n'est noté qu'à la fin). Ce que la mise à jour a changé est gardé (« depart:maj », rendu par
  `GET /api/categories/update` et dit dans Réglages → Classement ; « depart:journal » : le détail des opérations
  déplacées, par libellé). Une catégorie ajoutée que le foyer a retirée ne lui est pas rendue (« depart:retirees »,
  `keepRemoved`, `offered`).
- **Le référentiel tenu par le foyer** — `src/server/categories.ts` : créer une catégorie, la corriger (nom, poste,
  type, description), renommer un poste ou le réunir à un autre, retirer une catégorie qui ne porte plus rien. Une
  seule écriture, sous le verrou de la mise à jour du référentiel, par où passent l'écran (routes
  `POST /api/categories`, `PATCH` et `DELETE /api/categories/:id`, `POST /api/categories/postes/rename`), les outils
  de l'assistant et le serveur MCP (`create_category`, `update_category`, `rename_poste`, `delete_category`,
  `src/server/tools/edition.ts`) : mêmes contrôles, même rang, même code. Les règles sont pures
  (`src/lib/categories.ts`) : un nom donné une seule fois (`nameTaken`), le poste reconnu à la casse et aux accents
  près ou sous le nom qu'il porte dans la langue du membre, celui qui est écrit tel quel d'abord (`knownPoste`), le
  rang d'une catégorie qui rejoint un poste (`joinRank`), le code qui suit ceux du poste
  (`nextCategoryCode`, `src/lib/category-codes.ts`). Le code d'une catégorie ne change jamais, et celui d'une
  catégorie retirée n'est jamais redonné : il est noté (« categories:codes-retires », `goneCodes`,
  `src/server/starter.ts`), pour une catégorie que le foyer crée comme pour une du jeu de départ. Ce qui porte chaque
  catégorie se lit par la vue du membre (`categoryUses`, `GET /api/categories/usage` : opérations de ses comptes,
  celles d'un compte hors de ses statistiques à part, factures et enveloppes à lui ou communes, règles, lignes du
  budget) ; ce qu'un autre membre garde pour lui ne fait que retenir la catégorie (`elsewhere`), sans être compté.
  Une catégorie ne se retire que si rien ne la porte (`removable`) : ses règles partent avec elle, les lignes du
  budget qui classaient ici sont détachées. Renommer un poste déplace aussi les enveloppes posées sur lui, qui le
  désignent par son nom (`renamePoste`, `src/server/postes.ts`) ; déplacer la dernière catégorie d'un poste fait de
  même. À l'écran : `components/CategorySheet.tsx` (la fiche d'une catégorie, celle d'un poste, et `MissingCategory`,
  posé sous la liste des catégories de la fiche d'une opération et de « À classer ») et
  `components/CategorySettings.tsx` (Réglages → Classement).

## Membres, accès, vie privée

- Connexion par **clés d'accès** (WebAuthn) d'abord ; sessions en base ; le premier membre, créé avec le code
  d'installation, est l'administrateur. Le jeton d'administration (`API_TOKEN`) agit en son nom.
- **L'adresse décide de la connexion** (`src/lib/address.ts`, et son jumeau pour les scripts,
  `scripts/lib/adresse.mjs`) : une clé d'accès ne se crée qu'en https sur un nom de domaine, ou sur
  `http://localhost`. Ailleurs — le http du réseau de la maison, une adresse IP —, le membre choisit un **mot de
  passe** (`src/server/passwords.ts` : empreinte scrypt, essais freinés par membre ; règles communes à l'écran et au
  serveur dans `src/lib/password-rules.ts`). L'écran dit avant le geste pourquoi une clé ne peut pas servir, et
  après un refus s'il vient de la personne ou du navigateur (`src/lib/passkey-check.ts`, `src/client/access.ts`).
  Il demande aussi au navigateur ce qu'il sait présenter (`passkeyReach`, d'après `getClientCapabilities()`) :
  là où il ne lit qu'une clé de sécurité — Firefox sous Linux —, la clé d'accès gardée dans un téléphone ne sert
  pas, et l'écran le dit avant le geste, avec ce qui marche à la place (`KeyOnlyNote`, `components/AccessForms.tsx`).
  L'administrateur peut exiger la clé d'accès de tous (`PUT /api/auth/policy`, gardé dans `app_kv` « acces »).
- **L'adresse de l'installation est celle du navigateur** (`APP_URL`), même derrière un proxy qui sert Pécule en https
  et le joint en http : le serveur ne lit aucun en-tête de proxy pour la connaître, et c'est d'elle que viennent
  l'origine attendue d'une clé d'accès, les liens donnés et le contrôle de provenance des écritures. Restée en http
  sur le même nom, rien ne passe depuis la page en https. L'écart a une règle pure (`addressGap`, `src/lib/address.ts`
  : « reglage » — même nom, page en https, adresse réglée en http sans port — ou « ailleurs ») et se dit à trois
  endroits. Au démarrage, dans le journal (`addressWarning`, que `scripts/lien.mjs` reprend par son jumeau
  `scripts/lib/adresse.mjs`) : un avertissement, pas un refus de démarrer. À l'écran, avant tout geste
  (`AddressNotice`, `components/AccessForms.tsx`) : le réglage à corriger, sans renvoi vers l'adresse en http, que le
  proxy ramène à la même page ; pour une autre adresse, le lien de toujours, vers la même page à la bonne adresse
  (`sameAt` : un lien d'inscription y garde son jeton, celui du premier démarrage son code). Et dans tout refus du
  serveur (`settingRefusal`, `src/server/auth.ts` : les routes d'identification, préparation du geste comprise, et les
  écritures d'une session, `sameOriginWrites`), noté au journal une fois par minute au plus. Une réponse de clé
  d'accès signée pour une autre adresse est refusée par ce texte avant la bibliothèque (`responseOrigin`,
  `src/lib/passkey-check.ts`), et ce que la bibliothèque refuse est un refus (400, 401) dont le journal garde la
  raison, plus une erreur interne. Un écran d'entrée ne propose rien tant que le serveur n'a pas dit son adresse
  (`pageBlock` : « attente » ; `useEntryAccess`, `src/client/access.ts`), dit qu'il ne répond pas s'il ne répond pas,
  et l'écran de connexion dit par où entrer à qui n'a pas de clé d'accès sur l'appareil.
- Chaque donnée est **commune** (`owner_user_id` nul) ou **privée** à un membre. Un compte est commun, personnel,
  professionnel ou à une personne sans connexion ; chaque membre règle ce qu'il masque.
- **Un membre se retire du foyer** (`removeMember`, `src/server/member-removal.ts` ; `DELETE
  /api/household/members/:id`, et son aperçu `GET …/removal` ; règles pures `src/lib/member-removal.ts`) :
  l'administrateur seul, jamais lui-même ni un autre administrateur, à l'écran seulement. Ce qui n'est qu'au membre
  part, ce qui est commun reste — ses comptes bancaires compris, qui portent son prénom, pas son identifiant : ils
  restent à ce prénom, ou vont au titulaire choisi dans la fiche du retrait (`?comptes=`, contrôlé avant que rien
  ne soit touché ; `moveAccounts`).
  `MEMBER_COLUMNS` dit, pour chaque colonne de la base qui désigne un membre, ce qu'elle devient (accès, suivi,
  assistant, privé : supprimée ; trace : gardée sans son identifiant), et `MEMBER_KEYS` les réglages gardés sous
  son identifiant dans `app_kv` ; un test les compare au schéma et au code. Trois tables délient d'elles-mêmes ce
  qui était privé quand la ligne du membre disparaît (`documents`, `invoices`, `agenda_items` : `ON DELETE SET
  NULL`) : le retrait supprime donc lui-même tout ce qui porte l'identifiant, avant de retirer le membre — sans
  cela, un document privé deviendrait commun. Dans l'ordre : ses accès (`revokeMemberAccess`), ses accords avec une
  banque (`ebForgetMember`, chacun signalé à Enable Banking par la clé qui le porte), ce qui tient à un objet commun
  (`releaseShared` : par les suppressions de l'écran, `deleteProperty`, `deleteLoan`, `ventilate`), ses données
  table par table, puis sa ligne, tenue (`FOR UPDATE`) pendant un dernier passage. Chaque temps se rejoue : un
  retrait coupé laisse un membre sans accès, encore dans la liste, que le même geste finit. L'aperçu ne dit de ce
  qui est privé qu'une chose — s'il y en a —, et l'écran est écrit d'après lui : une question pour un membre qui
  n'a rien (`removalQuestion`), une fiche pour les autres (`removalBySheet`, `removalFacts`) — ce qui part, ce qui
  reste, à qui vont ses comptes (`holders` : les titulaires possibles, et lesquels sont des membres ;
  `accountsFate`, `accountsNote`), et la sauvegarde, que la fiche propose d'écrire sur place (`useBackupNow`,
  `src/client/backups.ts` ; `backupAge`, `removalConfirm`).
- **Le titulaire d'un compte se choisit** (`accounts.owner` : le compte commun, le prénom d'une personne du foyer,
  « professionnel », « autres »). Pécule le déduit de l'intitulé quand le compte arrive (`classifyAccount`) ; le
  foyer le corrige dans Réglages → Comptes et banques (`PATCH /api/accounts/:id`, `setAccountOwner`,
  `src/server/account-owners.ts`), parmi les titulaires de ce foyer (`ownerChoices`, `src/lib/labels.ts`). Un
  compte que le foyer crée lui-même — tenu à la main, né d'un fichier de la banque, proposé par l'import massif —
  reçoit son titulaire de cette même liste (`allowedOwners`, `ownerOptions` ; à l'écran `useOwnerChoices`,
  `src/client/owners.ts`) : elle ne s'écrit qu'à un endroit, et un test refuse une liste de plus. C'est
  lui qui dit dans quel patrimoine un compte pèse (`accountShare`) et ce que garde la vue « Moi » : tout se lit à la
  demande, et seul le relevé de patrimoine du jour de chaque membre est refait (`snapshotMembers`).
- **Le rôle d'administrateur se passe** (`handOverAdmin`, `src/server/member-role.ts` ; `POST
  /api/household/members/:id/admin` ; règles pures `src/lib/member-role.ts`). Un foyer a un administrateur ; celui
  qui porte le rôle le remet à un membre qui a de quoi entrer et redevient un membre comme les autres — c'est ce
  qui permet de confier l'installation, ou de le retirer ensuite. Depuis sa session seulement, sous le verrou des
  membres, les deux lignes changées dans une transaction. Le rôle se lit à chaque demande : rien d'autre n'est
  déplacé, sinon ses jetons d'administration, révoqués. Le jeton de l'hébergement (`API_TOKEN`) agit au nom de
  l'administrateur du moment. Ce qui est à un membre ne suit pas le rôle : les portefeuilles CoinStats restent à
  celui qui les porte (`ownerId`, `src/server/crypto.ts`).
- **Apparence** : quatre réglages gardés par l'appareil et posés sur la racine de la page avant le premier rendu
  (`public/theme-init.js`, puis `src/client/theme.ts`) — le style (`data-style`, `src/lib/styles.ts` : « Papier »,
  celui d'origine, « Néon » ou « Carnet »), clair ou sombre (`data-theme`), la couleur (`data-accent`), la densité
  (`data-density`) — et le thème de l'année (`data-season`), qui n'habille que le style d'origine. Un style a sa
  feuille (`src/styles/neon.css`, `src/styles/carnet.css`) et dit la forme du menu de l'ordinateur : la coquille
  (`components/Layout.tsx`) rend le même menu en colonne (`Sidebar`), en dock (`components/Dock.tsx`) ou en en-tête
  de rubriques (`components/Masthead.tsx`), avec les mêmes familles, les mêmes teintes et les mêmes repères de visite
  guidée. Ce qui est collé en haut de la fenêtre a une hauteur qui dépend de cette forme : `--shell-top`
  (`src/styles/index.css`), que lit tout écran qui colle quelque chose sous la barre du haut. Les palettes se contrôlent par le calcul
  (`src/lib/color-check.ts`) : lisibilité, vert et rouge distincts pour un daltonien — celles des styles et celles
  des seize thèmes de l'année, en clair et en sombre. Un thème habille tout bouton qui porte `bg-accent` : une
  classe qui repeindrait cet élément par une variante est refusée par un essai (`src/lib/accent-classes.ts`), et
  l'étiquette de filtre des Factures (`FilterChip`, `components/ui.tsx`) a deux allures sans classe de
  couleur commune.
- **Mode démo** : une seconde base, remplie d'une famille fictive, vers laquelle sont aiguillées toutes les requêtes
  d'une session de démo. Les services extérieurs et les accès y sont fermés.
- **Présentation de bienvenue** (`/bienvenue`, `src/client/pages/Onboarding.tsx`) : un membre qui vient d'être créé au
  premier démarrage, ou qui choisit son premier moyen d'entrer (clé d'accès, mot de passe), est « à accueillir » (`src/server/welcome.ts`, un état par membre dans `app_kv`) ; l'appli ouvre alors
  la présentation avant tout autre écran, jusqu'à ce qu'il l'ait finie ou passée — sur n'importe lequel de ses
  appareils. Quelques étapes, dont l'ordre et les réglages proposés sont des règles pures (`src/lib/onboarding.ts`) :
  l'accueil, le pays, la devise et les écrans du foyer (administrateur), l'allure de l'appli sur l'appareil — clair
  ou sombre, couleur, densité (ordinateur), thèmes de l'année : les commandes de Réglages → Langue et apparence (`src/client/components/LookChoice.tsx`),
  dont le choix s'applique aussitôt à la présentation elle-même —, les repères de l'appli, puis les comptes,
  dont l'étape mène au guide « Relier ta banque » (`src/client/components/BankGuide.tsx`), le même que dans
  Réglages → Comptes et banques : il suit ce que le serveur sait lire d'Enable Banking (clé reconnue, application
  active, accord donné), et la banque ramène le membre là d'où il est parti. L'étape des comptes propose aussi de
  déposer ses papiers ; ils se lisent avec une IA, et un foyer qui n'en a pas passe par l'étape « Brancher une IA »,
  qui montre le réglage de Réglages → Intelligence artificielle (`AiSettings`) après avoir dit ce que l'IA ouvre, coûte
  et reçoit. Un membre inscrit avant cette présentation n'est pas « à accueillir » ; elle se rejoue par son adresse.
  Jamais en démo. Le parcours ne dépend pas de l'IA : sans elle, rien n'y manque. Finie ou passée, l'appli s'ouvre
  sans attendre le serveur, qui le note en arrière-plan, et l'onglet le retient (`src/lib/welcome-close.ts`) : quand
  la présentation s'en va par un chargement de page — sa sortie de secours, si le navigateur refuse le changement
  d'écran —, la page rechargée lisait parfois son identité avant que le serveur ait rien noté et renvoyait le membre à
  la présentation ; elle ne l'y renvoie plus, et redit la nouvelle au serveur.
- **Premiers pas avec l'assistant** : quand le foyer a une IA, « Une question ? » (présentation) et « Demande à
  l'assistant » (guide de la banque) joignent l'étape affichée à la question. L'écran n'envoie que la référence de
  l'étape ; ce que l'assistant en apprend est écrit sur le serveur (`stepContext`, `src/lib/step-context.ts`), avec
  l'état de la liaison bancaire du membre (`src/server/bank-link.ts` : les faits du guide, jamais une clé). La
  présentation vit hors de la coquille : c'est elle qui ouvre l'assistant, par-dessus l'étape. Le **premier bilan**
  suit la règle de la présentation (`bilan:<membre>` dans `app_kv`) : la carte « Faire le point avec l'assistant »
  (`src/client/components/FirstReview.tsx`) attend le membre annoncé à sa première connexion, se montre dès qu'il a
  des comptes et une IA (`firstReviewDue`), écrit la demande dans le champ de l'assistant sans l'envoyer, et ne
  revient plus. L'assistant y lit `get_recurring` : les séries de la prévision des soldes (`recurringNow`,
  `src/server/flows.ts`), rapprochées des lignes du budget (`matchBudget`, `src/lib/recurring.ts` : par le motif
  de libellé de la ligne d'abord, au montant ensuite — voir « Les opérations d'un engagement »). Un message qui
  porte une clé privée ou une clé d'API est refusé avant d'être enregistré ou envoyé au fournisseur (`chatSecret`,
  `src/lib/chat-secrets.ts` : l'écran prévient, le serveur fait foi).
- **Visite guidée** (`src/client/components/Tour.tsx`, lancée par `src/client/tour.ts`) : le tour de l'appli dans
  l'appli elle-même, depuis l'entrée « Visite guidée » du menu (ou l'adresse `?visite=1`). Un voile, une zone éclairée
  qui glisse d'un repère de la coquille au suivant (`data-tour`), une bulle qui l'explique ; chaque famille du menu
  ouvre son écran derrière la bulle. Les étapes — selon la coquille (ordinateur ou téléphone), les écrans que le foyer
  a gardés, le choix Foyer / Moi — et la place de la bulle sont des règles pures (`src/lib/tour.ts`). L'appli est
  figée le temps de la visite (`inert`), rien n'est écrit, et l'on revient à l'écran de départ.
- **Sauvegarde complète** : une archive de toute la base et de tous les fichiers (`src/server/backup.ts`), restaurable
  dans une base vide (`pnpm restaurer`) ou, depuis l'écran de premier démarrage, dans une installation neuve
  (`src/server/restore.ts` : archive envoyée par morceaux, relue avant d'écrire, témoin `_restauration_en_cours` qui
  fait repartir de neuf une restauration coupée par l'arrêt du serveur). Le serveur en garde dans son dossier
  (`src/server/archives.ts`) : celles d'avant migration, et les automatiques quand l'administrateur les demande
  (`src/server/auto-backup.ts`, règles pures dans `src/lib/backup-plan.ts` : une par nuit ou par semaine, relue,
  rotation ; un échec ou un mois sans sauvegarde est notifié à l'administrateur). Une copie chiffrée de chaque
  sauvegarde automatique peut partir hors du serveur (`src/server/offsite.ts`) : chiffrement au format age écrit sans
  dépendance (`src/server/age.ts`, le serveur ne garde que la clé publique), vers un stockage compatible S3 ou WebDAV
  (`src/server/remote.ts`), essayé avant d'être enregistré.
- **Clés enregistrées dans l'appli** (banque, IA, voix, cours, stockage des sauvegardes, comptes crypto) : chiffrées
  en base par le secret de l'installation (`src/server/secret.ts`), qui n'est dans aucune archive. Une sauvegarde les
  emporte donc fermées ; reprise sur une autre installation, aucune ne s'ouvre. Ce que l'installation garde sans
  savoir l'ouvrir se lit à la demande (`src/server/reconnect.ts`, règles pures dans `src/lib/reconnect.ts` : la clé
  du foyer pour l'administrateur, celles d'un membre pour lui seul) et se montre sous « À reconnecter »
  (`components/ReconnectCard.tsx`) : à l'ouverture, dans Réglages → Comptes et banques, et, par genre, dans le
  compte rendu de la restauration.
- **Les réglages se rangent d'après qui ils concernent** (`pages/Settings.tsx`, `GROUPS` et `GROUP_SECTIONS`) :
  « Moi » (Mon accès, Langue et apparence, Notifications, Assistant, Cet appareil), « Le foyer » (Membres, Foyer,
  Classement), « Connexions » (Comptes et banques, Intelligence artificielle, Accès extérieurs — les trois parties de
  `components/ConnectionsSettings.tsx`, `CONNECTION_BLOCKS` disant quel bloc est sur quel écran) et « Pécule » (Mises
  à jour et Sauvegardes, au menu de l'administrateur seulement, puis Suivi technique). Un écran qui s'ouvre depuis un
  autre n'a pas sa ligne au menu (`parent` : le détail du coût de l'IA) ; « Mode démo » et « Se déconnecter », qui ne
  sont pas des réglages, sont au pied du menu. Une adresse d'avant mène toujours au bon écran : `GROUP_ALIASES` (un
  groupe renommé), `MOVED_SECTIONS` (une section passée ailleurs) et `CONNECTION_BLOCKS` (un bloc `?c=…`).
- **Un refus se dit dans la langue de qui le lit, et se garde en français au journal** (`src/lib/said.ts`) : une
  erreur de Pécule que l'écran peut montrer (`SaidError`, dont `ExchangeError`, `HttpRefused` et `ZipError`) porte la
  clé de son texte et ses variables — une variable peut être elle-même un texte à dire — ; son `message` est en
  français, `saidOf` la rend dans la langue courante. Ce qu'un service répond est cité tel quel. La note d'une source
  crypto est écrite dans la langue du membre à qui elle est, qui que ce soit qui lance la synchronisation
  (`readSource`, `src/server/crypto.ts`) ; l'échec d'une sauvegarde est gardé avec son texte à dire (`dit`, à côté de
  `raison`), et rendu à la lecture. À l'écran, un serveur injoignable est dit par Pécule, pas par le navigateur
  (`unreachable`, `src/client/api.ts`).
- Écritures tracées dans `audit_log`, erreurs dans `alerts` (Réglages → Suivi technique). Une alerte qui se répète se
  regroupe : son message ne porte ni compte, ni nombre, ni numéro de demande — ce qui change d'une fois à l'autre va
  dans son détail. Celle d'une lecture de la banque se referme d'elle-même quand ce qu'elle signalait est rentré
  dans l'ordre (`resolveAlerts`, `src/server/journal.ts`). Une erreur d'affichage
  sur l'appareil d'un membre y arrive aussi : le garde-fou d'affichage (`components/ErrorBoundary.tsx`) et l'écoute
  de ce que rien n'attrape (`src/client/report.ts`) l'envoient à `POST /api/client-errors`, qui en fait une alerte
  regroupée par écran et par erreur (règles pures dans `src/lib/client-errors.ts` : le bruit tu — réseau coupé,
  refus du serveur, extension du navigateur —, le chemin sans ses paramètres, et la construction de l'écran comparée
  à celle que le serveur sert, `src/server/client-build.ts`). L'écoute est posée par `src/client/main.tsx`, avant le
  chargement de l'appli : une panne de ce chargement remonte aussi. Rien ne part hors de l'installation.

## L'IA

Facultative, et toujours avec le fournisseur du foyer (`src/lib/ai-providers.ts`, réglages chiffrés en base) : Claude
— par Microsoft Foundry, l'API d'Anthropic ou une passerelle —, OpenAI, OpenRouter, Mistral, Google Gemini, un Ollama
de la machine ou du réseau, ou un service compatible OpenAI. Tout Pécule écrit ses demandes au format de l'API Messages de Claude ; pour
un fournisseur qui parle une autre API, `src/server/ai-wires.ts` se présente comme le client de Claude et traduit dans
les deux sens (`src/lib/ai-wire*.ts` : Chat Completions, API Responses d'OpenAI, API d'Ollama), toujours en flux.
Ce qu'un fournisseur demande de lui rendre au tour suivant — son raisonnement chiffré, entre un appel d'outil et son
résultat — voyage dans la conversation en bloc opaque, relu par sa seule API et retiré de ce qui part chez Claude.
Un réglage facultatif qu'un modèle refuse est retiré et la demande rejouée ; un PDF est donné par son texte à qui ne
le lit pas tel quel ; un serveur de modèles peut être sur le réseau local, en http seulement là
(`src/server/ai-http.ts`, même règle que la copie des sauvegardes vers un NAS). Un modèle servi sur la machine ou le
réseau local (`servedLocally`, d'après l'adresse seule) a ses règles : ses appels sont comptés pour zéro tant que le
foyer ne lui a pas saisi de tarif, la réflexion lui est coupée pour une lecture de document, une fenêtre de contexte
trop petite se dit au membre, et le titre court d'une conversation ne lui est pas demandé — il ne fait le plus
souvent qu'une chose à la fois. Chez tout fournisseur traduit, une image PNG à fond transparent part aplatie sur du
blanc (`src/server/png.ts` : un serveur de modèles la verrait noire). Un Ollama ou un LM Studio qui répond à son port
habituel sur la machine où Pécule tourne est repéré (`findLocalServers`, `GET /api/ai/local`) et sa fiche proposée
toute prête tant qu'aucune IA n'est en service — une proposition, jamais un réglage, et pas pour un Pécule installé
sans Docker à une adresse publique, où cette machine se partage (`seeksLocalServers`). Ce qu'il faut faire chez un
fournisseur avant de remplir sa fiche — où sa clé se crée, la page de sa documentation, ce que l'abonnement à son
appli grand public ne donne pas — est écrit à côté de lui (`AI_KEY_GUIDES`) : la fiche s'ouvre dessus, et tant
qu'aucune IA n'est en service, « Par où commencer » mène aux fiches par lesquelles on commence, dans les réglages
comme à l'étape « Brancher une IA » de la présentation (`KeyGuide`, `src/client/components/AiSettings.tsx`). Pécule ne
se sert jamais de l'abonnement d'un membre à l'appli d'un éditeur : il lui faut une clé d'API. Trois usages :
lire un document (sortie JSON structurée), l'assistant (boucle d'outils : les lectures s'exécutent, les écritures
attendent une confirmation — sa mémoire comprise : un fait retenu est joint aux consignes de toutes les conversations
suivantes, il ne s'écrit donc pas sur la foi d'un texte lu dans un libellé ou un document), et les traductions des
noms de catégories. Les outils sont déclarés une fois
(`src/server/tools/`) et servent à l'assistant comme au **serveur MCP** (`POST /api/mcp`, jeton d'administration ou
OAuth 2.1 pour un assistant extérieur).

Une réponse de l'assistant en cours d'écriture s'arrête à la demande du membre qui l'a lancée (`POST
/api/assistant/stop`, par l'identifiant que le flux donne d'abord à l'écran) : l'appel au fournisseur est coupé, ce
qui était écrit reste dans la conversation, marqué comme arrêté, et Claude l'apprend avec le message suivant du
membre (jamais par une note dans sa propre réponse). Le fournisseur n'annonce la sortie qu'à la fin d'une réponse :
celle d'une réponse coupée est estimée d'après ce qui était écrit (`partialUsage`, `src/lib/ai-usage.ts`). Fermer
l'écran n'arrête rien : la réponse se termine et attend dans la conversation. Une conversation s'exporte en texte
(`GET /api/assistant/threads/:id/export`, mise en forme pure dans `src/lib/chat-history.ts` : les réponses sans
leurs marques, comme par « Copier », une action encore proposée dite en attente).

Le serveur MCP borne ce qu'un accès peut lui demander : vingt messages au plus par requête, exécutés l'un après
l'autre, et un débit par accès (`src/server/mcp.ts`).

Un assistant extérieur se connecte au nom d'un membre, pour sa vue seulement (`src/server/oauth.ts`, règles pures dans
`src/server/oauth-rules.ts`). Il fait revenir le membre soit à l'adresse d'un assistant reconnu
(`src/lib/mcp-clients.ts` : une ligne par assistant, adresse exacte, jamais une adresse relais), soit par une boucle
locale — un programme de l'ordinateur du membre, quels que soient son port et son chemin (RFC 8252) ; toute autre
adresse est refusée. Le client se présente par enregistrement dynamique ou par un document d'identité
(`client_id` = URL, sous sa forme canonique), lu par `publicDocument` (`src/server/net.ts`) : hôte public seulement,
connexion à l'adresse contrôlée, aucune redirection, taille et durée bornées. Ce qui protège le membre, ce sont les
adresses de retour, pas le nom qu'un client se donne : l'écran de consentement ne nomme dans son titre qu'un
assistant reconnu, et cite entre guillemets le nom que se donne un programme de l'ordinateur.

Le mode vocal tient à un **service vocal**, à part du fournisseur d'IA : lui réfléchit, le service écoute (voix →
texte) et parle (texte → voix). Quatre services (`src/lib/voice-services.ts`) : Microsoft Foundry (transcription et
voix Azure), OpenRouter, Mistral, et un serveur « compatible OpenAI » qui a son adresse et sa clé à lui — les trois
premiers prennent la clé de leur fiche d'« Intelligence artificielle ». Tant que personne n'a choisi, la ressource
Foundry écoute et parle si elle est réglée, comme avant ; tout autre service ne sert que choisi par son nom, changer
de fournisseur d'IA ne déplace jamais la voix, et le mode vocal se coupe par un choix lui aussi, « aucun »
(`resolveVoiceConfig`). Chaque service s'écrit en trois fonctions (`listen`, `speak`, `voices`,
`src/server/voice-services.ts`) dont les demandes partent par `request` (`src/server/ai-http.ts`) : aucune
redirection suivie ; un serveur de voix à soi est joint à l'adresse qui vient d'être contrôlée, une adresse écrite
dans le code l'est par `fetch`, comme avant. Sa configuration vit dans `app_kv` (`voice:config`,
`src/server/voice-config.ts`), et le service qui servira est essayé avant d'être choisi ou modifié (`voiceToCheck`) :
il dit une phrase, puis la réécoute (`testVoice`, `src/server/voice.ts`). Les voix proposées à un appareil sont celles du service, dans
la langue du membre.

Le coût de chaque appel est enregistré (`ai_usage`, une ligne par appel : `recordUsage` pour un appel compté en
jetons, `recordCost` pour le mode vocal, compté au caractère lu et à l'audio transcrit), en dollars et en euros au
cours du jour. Les tarifs, le rangement d'un appel dans son usage et les calculs (projection du mois, économie du
cache, état du plafond) sont purs, dans `src/lib/ai-usage.ts` ; `src/server/ai-usage.ts` en tire le rapport que
lisent l'écran Réglages → Intelligence artificielle → Coût de l'IA (`GET /api/assistant/usage`) et l'outil `get_ai_usage`. Le plafond du mois et
le tarif saisi pour un modèle inconnu vivent dans `app_kv` (`ai:budget`, `ai:prices`, `src/server/ai-cost.ts`) :
au plafond, l'administrateur est prévenu (notification « ia ») et, si le foyer l'a choisi, les lectures de fond —
file de l'import massif, traduction des noms, titres courts des conversations — attendent (`backgroundPaused()`). Ce qu'un membre demande lui-même
n'est jamais coupé — sauf si le foyer a choisi de tout arrêter au plafond (`pauseAll`) : `assertAiBudget()`
(`src/server/ai-cost.ts`) refuse alors chaque appel demandé par un membre (assistant, voix, classement en lot, lecture
d'un bulletin), et un fichier déposé est rangé sans être lu. Une session de démo s'arrête toujours au plafond. La
règle est pure (`budgetStops`, `src/lib/ai-usage.ts`) ; une action déjà proposée par l'assistant se confirme encore.

Une réponse de l'assistant est du Markdown, enrichi de trois marques que ses consignes lui apprennent : encadrés
(`> [!IMPORTANT]`, `[!WARNING]`, `[!TIP]`, `[!NOTE]`), surlignage (`==…==`) et couleur selon le sens pour le foyer
(`{+favorable+}`, `{-défavorable-}`). Le découpage est pur (`src/lib/markdown.ts`), l'écran le dessine
(`components/Markdown.tsx`, `styles/assistant.css`) ; la voix et les notifications lisent le texte sans ses marques.
Les conversations (`assistant_threads`) appartiennent à leur membre : lui seul les voit, les renomme, les épingle
ou les supprime. Dans l'historique, une conversation porte le titre que lui a donné le membre, à défaut un titre
court écrit par l'IA (`auto_title`, `src/server/assistant-title.ts` : demandé une fois, après la première réponse,
quand la première question dépasse `SHORT_TITLE` ; un appel de fond compté sous « titre », en pause avec les
lectures de fond, jamais bloquant ; les conversations d'avant reçoivent le leur à l'ouverture de l'historique), à
défaut sa première question. La liste donne aussi le début de la dernière réponse et, pour une recherche, le passage
où elle a trouvé (`threadExcerpt`, `searchExcerpt`, `markHits`, purs dans `src/lib/chat-history.ts`). Sur téléphone,
une ligne de l'historique a les gestes d'une ligne d'opération (`components/SwipeReveal.tsx`) : glissée, elle
s'épingle ou se supprime ; un appui long ouvre ses actions. Sur ordinateur, le panneau et le plein écran
(`/assistant`) sont un seul composant monté par la coquille (`Layout`).

## Le manuel

Le manuel de l'appli (`/manuel`) est du contenu, pas du code d'écran : des thèmes et des articles écrits en français
dans `src/lib/manual/` (un fichier par thème), traduits comme le reste par les dictionnaires. Le moteur est pur
(`src/lib/manual.ts`) : rendu d'un article en Markdown, recherche (chaque mot pèse d'autant plus qu'il est rare dans le
manuel et qu'il est trouvé dans le titre), sommaire. Trois lecteurs s'en servent : l'écran (`pages/Manual.tsx`), la
palette de commandes, et l'assistant — son outil `read_manual` cherche et lit les articles, et le sommaire est joint à
ses consignes.

- **Un nom de bouton ne s'écrit pas, il se cite** : `[[Réglages]]` est le texte français que le code passe à `t()` ;
  l'article affiche à sa place ce que l'écran montre dans la langue du membre. Un test échoue si le nom n'existe plus
  dans le code, si un lien mène à une adresse inconnue (route, groupe de réglages, section, bloc de Connexions), ou si
  une traduction a perdu un nom ou une adresse. Renommer un bouton oblige donc à relire l'article qui en parle.
- **L'assistant lit le manuel dans la langue du membre** (exception à « ce que lit l'IA reste en français ») : les noms
  de menus qu'il recopie sont ainsi ceux de l'écran du membre.
- **Réglages par l'assistant** (`src/server/tools/reglages.ts`) : `get_settings`, `update_settings` (langue, équivalences,
  jour retenu pour les achats par carte, écrans affichés, plafond du mois de l'IA — les trois derniers pour
  l'administrateur), `update_account`, `set_notification_types`, et `get_ai_usage` pour lire le coût de l'IA.
  Un réglage gardé par l'appareil (clair ou sombre, couleur, thèmes, densité, mode discret, ouverture instantanée) n'est
  pas connu du serveur : `set_device_settings` ne fait que le décrire, et l'action confirmée revient à l'écran avec un
  « effet » (`ClientEffect`, `src/lib/device-settings.ts`) que `src/client/deviceSettings.ts` applique — une seule fois,
  l'effet n'étant jamais gardé dans la conversation. Cet outil n'existe pas pour le serveur MCP (`screenOnly`).
  Ce qui touche à la sécurité ou à un service extérieur ne se règle qu'à l'écran : l'assistant y renvoie.
- Une section de Réglages s'ouvre par son ancre (`/reglages/notifications#solde`, `#a-traiter`) : l'écran y défile.
- **Aide de l'écran ouvert** (`src/lib/manual-help.ts`, sans le texte du manuel) : une table adresse → article ou
  thème. Le « ? » de la barre du haut y mène (`components/HelpLink.tsx`), et le contexte d'écran envoyé à l'assistant
  la nomme : « à quoi sert cet écran ? » se lit là. Un test vérifie que chaque route et chaque groupe de réglages a
  sa page.
- **Notifications par l'assistant** : `set_notification_types` coche ou décoche des types d'alerte sur les appareils
  du membre déjà abonnés (tous, ou ceux d'un nom donné) ; activer les notifications sur un appareil demande son accord
  et reste à l'écran.
- **Dictionnaires** : les traductions des textes qui ne servent qu'au manuel sont rangées à part
  (`src/i18n/manual/<langue>.ts`, près de la moitié du volume traduit) ; l'appareil ne les charge qu'avec l'écran
  Manuel ou la recherche dans la palette (`loadManualDict`, `src/client/i18n.ts`), le serveur les connaît toutes. Le
  rangement est fait par `scripts/i18n/ecrire.py` ; un test refuse qu'un texte employé ailleurs y soit rangé.

## Installation

Trois formats, fabriqués à chaque version (`docs/guide/installation.md`) :

- **Docker** — `compose.yaml` se suffit. Son service « reglages » (`node scripts/setup.mjs --conteneur`) passe une
  fois avant les autres : il tire les secrets qui manquent, ou reprend ceux que donne un fichier `.env`, et les garde
  dans le volume `pecule-reglages` ; il écrit aussi, dans `pecule-base-init`, ce que MariaDB lit à la création de sa
  base (ses mots de passe, la base du mode démo) — un volume que le serveur ne monte pas : il ne reçoit que l'adresse
  de ses deux bases, jamais le mot de passe de l'administrateur de la base. Le serveur complète son environnement par ces réglages gardés
  (`SETTINGS_DIR`, `src/server/env.ts`), sans jamais remplacer ce que l'environnement donne. Les règles sont pures et
  testées (`src/lib/settings-file.ts`) : rien n'est tiré à la place d'un secret déjà là, ni à côté d'un jeton
  d'administration donné sans `SECRET_KEY` (il chiffre alors les clés gardées en base). `compose.yaml` transmet au
  serveur chacun de ses réglages par son seul nom : lu dans `.env` s'il y est, absent sinon (un test compare la liste
  au schéma des réglages).
- **Archive prête à l'emploi** — `scripts/paquet.mjs` range dans `pecule.tar.gz` et `pecule.zip` le serveur construit,
  ses scripts, ses guides et ses dépendances d'exécution, à plat et sans lien symbolique. Le paquet npm « create-pecule »
  (`scripts/pecule.mjs`, `node scripts/paquet.mjs --npm`) n'en est que l'installateur : il télécharge l'archive de la
  dernière version, contrôle son empreinte et la déplie (`scripts/lib/archive.mjs`, partagé avec `maj.mjs`).
- **Sources** — le dépôt, branche `stable`.
- **Appli pour Mac** — l'archive prête à l'emploi avec ses deux prérequis fournis : Node.js et un MySQL réduit à son
  serveur (`bureau/pieces.json`, épinglés par leur empreinte). Voir « L'appli de bureau », plus bas.

Ce que le serveur charge en service est dans `dependencies` ; ce qui ne sert qu'à construire l'écran (React, icônes,
graphiques) est dans `devDependencies`. L'image et l'archive n'installent que les premières, et le build s'arrête si
le serveur charge un paquet qui n'y figure pas (`scripts/build-server.mjs`).

Les scripts de l'installation (`doctor`, `lien`, `maj`, `importer`) lisent les réglages où qu'ils soient
(`scripts/lib/reglages.mjs`) : le fichier `.env`, le volume quand ils tournent dans le conteneur, ou le conteneur
depuis la machine. Les commandes que l'appli affiche à celui qui l'héberge dépendent de son installation
(`src/lib/install.ts`, `src/server/install.ts`).

## L'appli de bureau

Un guide par système (`docs/guide/appli-mac.md`, `docs/guide/appli-windows.md`, `docs/guide/appli-linux.md`), tous
écrits sur un seul plan — la même fiche en tête, les mêmes sections dans le même ordre (`GUIDE_SECTIONS`,
`src/lib/desktop-guide.ts`) — et dont chacun se lit seul : il ne renvoie pas au guide d'un autre système et ne le
nomme pas. Un test lit chaque guide (`guideGaps`) et suit ses liens ; le guide d'un système de plus part du
squelette que rend `guideSkeleton`. Le manuel de l'appli suit la même règle (`src/lib/manual/appli-bureau.ts`) : un
article par système, écrit d'après un plan de points (`DESKTOP_POINTS`) et la fiche du système
(`DESKTOP_ARTICLES`) — une fiche incomplète ne compile pas, et un test refuse, dans les cinq langues, qu'un article
nomme un autre système (`foreignWords`). Ce que deux systèmes disent dans les mêmes mots — la barre de menus dans
la fenêtre, sous Windows et sous Linux — est écrit une fois, sans en nommer aucun (`DESKTOP_BAR_IN_WINDOW`). La page de
sécurité (`SECURITY.fr.md`, `SECURITY.md`) dit sous « L'appli de bureau » ce qui vaut pour toutes, puis ce qui est
propre à chaque système sous son nom.

Deux pièces, pour que presque tout se teste sans fenêtre :

- **Le superviseur** (`scripts/bureau.mjs`, Node seul ; règles pures dans `src/lib/desktop.ts`) fait tout ce qui
  n'est pas la fenêtre. Il crée le dossier des données (`~/Library/Application Support/Pecule`, fermé aux autres
  comptes), tire une fois les réglages (`reglages/pecule.env`, mêmes secrets que Docker), prend le verrou du dossier
  (`bureau.json` : une seule appli par dossier, reprise atomique d'un verrou périmé), crée puis lance MySQL — sans
  aucun port, sur un socket du dossier, avec des réglages de foyer (165 Mo de mémoire) —, y joue à chaque démarrage le
  SQL qui règle ses comptes, puis lance le serveur attaché à `127.0.0.1` (`LISTEN_HOST`), dans un environnement fermé
  (ni variable du terminal, ni fichier `.env`). Il ne se fie pas à ce qui répond sur le port : le serveur lui dit par
  un canal (`process.send`) qu'il écoute, et s'arrête si ce canal se rompt. Il relance un serveur tombé, arrête tout
  si la base tombe, arrête au lancement suivant ce qu'un superviseur tué aurait laissé, et parle par lignes JSON
  (`demarrage`, `pret`, `erreur`, `arret`) ; sur son entrée, la coque lui demande d'arrêter ou un lien d'inscription.
  Il ne sait pas dans quelle langue on le lit : ce qui l'arrête (`Stop`) et ce qu'il refuse partent en français
  (`message`, `fix`, `erreur` : la ligne de commande, le journal), et à côté sous le nom de leurs textes, avec leurs
  variables (`dit`, `faire` ; `STOP_TEXTS`, `told`, `src/lib/desktop-stops.ts`), que la coque rend dans la langue du
  système. L'archive porte ces textes avec les règles (`scripts/paquet.mjs`).
- **La coque** (`bureau/src-tauri`, Rust et Tauri 2) n'est qu'une fenêtre. Elle lance le superviseur, montre un
  écran de démarrage local, puis charge l'adresse annoncée. La page de Pécule n'y reçoit aucune API : la coque ne
  fait que décider où la fenêtre peut aller. WebKit lui pose la question avant toute navigation, nouvelle fenêtre
  comprise : l'adresse de Pécule passe, tout lien extérieur part dans le navigateur, un fichier de Pécule s'ouvre
  dans une fenêtre de l'appli. L'accord d'une banque est le seul site extérieur ouvert dans l'appli : le serveur
  rend son adresse emballée (`bankAuthLink` : `pecule-banque://ouvrir?vers=…`), la coque l'ouvre dans une fenêtre à
  part, sans le témoin de session, et y guette l'adresse de retour — `https://localhost:<port>/…`
  (`bankReturnOrigin`), que personne ne sert —, qu'elle rend au serveur local en http. Ses mots viennent des
  dictionnaires de l'appli (`src/lib/desktop-texts.ts` → `textes.json`, un test compare), ceux du superviseur
  compris (`textes.rs` : `dit` rend un texte du superviseur, et sa phrase française si la coque n'en connaît pas le
  nom ; `Raison`, pourquoi un geste de la coque n'a pas abouti — traduite à l'écran, en français au journal). Fermer la fenêtre la
  cache ; quitter arrête le superviseur, qui s'arrêterait de toute façon en voyant son entrée se fermer.
  Cinq choses sont à elle seule, que l'écran lui demande sans API : la page part vers une adresse de la coque
  (`shellAction`, `src/client/desktop.ts` : `pecule-action://zoom?niveau=75`, `pecule-action://icone?id=noel`,
  `pecule-action://maj` pour le bouton « Mettre à jour » des réglages, `pecule-action://notifications?geste=…`,
  `pecule-action://menu?sans=crypto,impots` pour les écrans que le foyer a retirés),
  que la coque n'ouvre pas et n'écoute que venue d'une page de Pécule. Ce que la page dit sans geste de la personne
  — le logo choisi, les écrans retirés, la relève des notifications qu'elle rend — ne part pas par une navigation,
  qui chasserait celle que la fenêtre a en cours, même refusée : la page demande une fenêtre à cette adresse
  (`shellNote`, `window.open`), que la coque lit et refuse de même (`dit_sans_geste`, `main.rs`). La taille de l'affichage est gardée dans le
  dossier des données (`fenetre.json`, écrit d'une pièce — dans un fichier voisin, puis mis à sa place — par
  `ecrire_prive`, `lieu.rs` : qui le relit n'y voit jamais un fichier vidé), reposée à chaque ouverture, et écrite sur la page (`data-pecule-zoom`) pour
  que les réglages la montrent — sous Windows, où WebView2 ne prend pas toujours la taille qu'on lui donne pendant
  qu'une page finit de se charger, la coque relit dans la page l'échelle qu'elle a vraiment et redonne la taille tant
  qu'elle n'y est pas (`tenir_le_zoom` ; règle pure `zoom_pris`, `apparence.rs`) ; la taille de la fenêtre est gardée
  aussi (`taille`, en points : la même d'un écran à
  l'autre) — non pas à chaque évènement de taille, il en vient des dizaines par seconde quand on tire sur son bord,
  mais une fois le geste fini (`fenetre_changee`, `garder_la_fenetre`, `main.rs` : un seul fil attend que la fenêtre
  ne bouge plus), et encore au moment de quitter ; jamais celle d'un plein écran, d'une fenêtre réduite ou, sous
  Windows, agrandie — où agrandie se garde à part (`agrandie`) : quittée ainsi, la fenêtre se rouvre agrandie, une
  fois sa taille et sa place d'ouverture notées, qu'elle reprend quand on la rend à elle-même. La fenêtre s'ouvre à cette taille (`apparence::ouverture`), jamais bornée à l'écran principal
  (`ecran_d_ouverture` : elle s'ouvre sur l'écran où l'on travaille, ou sur celui où on l'avait posée) — macOS la
  ramène de lui-même à son écran, la coque le fait sous Windows —, et tant qu'on ne l'a pas retaillée, rien n'est
  retenu : elle prend la largeur que l'écran permet. Sous Windows, où rien ne ramène à l'écran une fenêtre
  qui n'y tient pas, la coque la borne à la zone de travail de son écran — sans la barre des tâches —, cadre de la
  fenêtre déduit, et l'y ramène (`tenir_dans_l_ecran`, règle pure `apparence::dans_la_zone`) ; elle lui redonne aussi
  la hauteur que la barre de menus, posée après la création, lui avait prise. Sa place est gardée par le même chemin
  (`place` : le coin haut gauche, dans les unités du bureau du système — des points sur Mac, des pixels sous Windows,
  `coin_de`) et ne lui est rendue que si un écran branché montre encore sa barre de titre (`apparence::en_vue`) :
  sinon le système la pose, et la place gardée attend son écran ; rendue, elle est un choix — sous Windows, la coque
  borne alors la taille de la fenêtre à son écran sans la déplacer. L'écran où l'on quitte y est gardé aussi (`ecran` : son chemin et
  le Pécule pour lequel il vaut ; `garder_l_ecran`, règles pures `ecran_valable` et `SANS_RETOUR` dans `lieu.rs`) :
  la coque le lit dans l'adresse de sa fenêtre — à la fermeture, quand elle passe derrière, en quittant, chaque
  minute — et la fenêtre s'y rouvre par son premier chargement, pour le Pécule de l'ordinateur comme pour un
  Pécule en ligne. L'icône du Dock porte une pastille, le nombre de lignes de « À traiter » : la fenêtre écrit sur
  la page qu'elle sait en porter une, la page dit le nombre par une demande de fenêtre (`src/client/shellBadge.ts`),
  la coque ne lit qu'un nombre (`apparence::pastille`) et donne le rythme auquel la page relit sa liste
  (`chaque_minute`). Sous Windows, la pastille est une petite icône que la coque dessine — un disque rouge, le
  nombre en blanc jusqu'à 99, « 99+ » au-delà (`apparence::points_de_pastille`, une règle pure : pas de police, trois
  points par cinq pour un signe) — et pose sur le bouton de la barre des tâches (`poser_pastille_de_barre`,
  `ITaskbarList3`), à la taille des petites icônes de l'écran, avec ce qu'un lecteur d'écran en lit ; elle lui est
  redonnée chaque minute et au retour de la fenêtre, Windows l'oubliant quand il refait le bouton. Fenêtre fermée,
  quand Pécule reste dans la zone de notification, c'est son icône qui le dit : un point rouge, et le nombre dans
  sa bulle (`zone::suivre`, `apparence::avec_point`). L'ouverture avec la session est tenue par le système
  (`bureau/src-tauri/src/ouverture.rs`) — macOS par `SMAppService` ; Windows par une commande au registre du compte,
  pour l'appli installée seulement, et ce qu'il retient quand la personne l'y coupe (règles pures `statut_de`,
  `lance`, `coupee`) — : la coque n'en garde rien, elle écrit sur la page ce que le système répond, et la page le
  demande par un geste de la personne. La commande de Windows porte un argument à elle (`PAR_LA_SESSION`) : lancée
  ainsi, l'appli que la personne garde ouverte, fenêtre fermée, s'ouvre sans montrer sa fenêtre (`zone::discrete`,
  aux conditions d'une fenêtre qu'on ferme sans quitter) ; le désinstallateur retire cette commande
  (`accroches.nsh`), une mise à jour la laisse. Sous Linux, la pastille est dite au lanceur du bureau
  (`bureau/src-tauri/src/pastille.rs` : le signal « com.canonical.Unity.LauncherEntry.Update » du bus de session, que
  le dock d'Ubuntu et la barre des tâches de Plasma écoutent), là où quelqu'un tient le nom du lanceur et où l'appli
  est inscrite au menu des applications — c'est par le nom de son entrée qu'il la retrouve ; et l'ouverture avec la
  session est une entrée de session du compte (`autostart/pecule.desktop` ; règles pures `entree_de_session`,
  `statut_de_l_entree`, `a_reprendre`), pour l'appli lancée depuis son fichier, qui suit le fichier déplacé et que
  « --desinscrire » retire. Qui complète `fenetre.json` le relit d'abord : une
  écriture à la fois (`lieu::ECRITURE`) ; le logo choisi est lu sur le serveur local et posé dans le Dock, avec la marge et
  l'arrondi d'une icône de Mac, le temps que l'appli est ouverte (`bureau/src-tauri/src/apparence.rs`). Le serveur
  dit à l'écran que la fenêtre est là (`shell`, dans `/auth/me`).
  La barre des menus : sur Mac, l'appli porte les menus qu'une appli y a — Pécule, Fichier, Édition, Présentation,
  Aller, Fenêtre, Aide (`menu`, `main.rs`) —, et macOS reconnaît les deux derniers à leur identifiant : il y pose la liste
  des fenêtres et la recherche du menu Aide. Un élément qui parle à l'écran — un écran du menu « Aller », la
  recherche, l'assistant — ne donne aucune API à la page : la coque lui fait jouer un évènement (`pecule-menu`,
  annulable, qui ne porte qu'un nom de geste ou un chemin de Pécule ; règles pures dans
  `bureau/src-tauri/src/menus.rs` et `shellMenuCommand`, `src/lib/desktop.ts`), que retient le composant qui sait
  faire le geste (`useShellMenu`, `src/client/shellMenu.ts`) : l'écran s'ouvre sans recharger la page. Personne ne
  l'a retenu — la page d'un Pécule en ligne d'avant ces menus, un écran sans coquille — : la fenêtre va à l'écran
  par son adresse, et un geste reste sans effet. Les écrans du menu « Aller » sont ceux du menu de l'appli, dans
  son ordre (`SHELL_SCREENS`, `src/lib/desktop-texts.ts` → `ecrans.json` ; un test compare à `NAV`). Hors d'une page
  de Pécule — l'écran de démarrage, celui du lieu —, ce qui parle à l'écran est grisé (`regler_le_menu`) ; devant
  un Pécule, seuls le sont les écrans facultatifs que son foyer a retirés : la page les dit à la coque
  (`useShellScreens`), qui ne retient que ceux qu'elle connaît, pour ce Pécule seulement. Un raccourci que la page
  écoute déjà (⌘K, ⌘J) n'est qu'annoncé par le menu : la page reçoit la touche d'abord. L'appli déclare ses langues
  à macOS (`CFBundleLocalizations`, `Info.plist`) : sans elles, ce qu'il ajoute de lui-même aux menus reste en
  anglais. Sous Windows, la barre de menus est dans la fenêtre, rangée comme Windows range les siennes
  (`menus::barre_de_fenetre` : Fichier, Édition, Affichage, Aller, Aide — les éléments du Mac, sous les mêmes
  identifiants, donc les mêmes gestes et la même règle de ce qui se grise). Chaque titre et chaque élément y a sa
  lettre d'accès (`avec_lettres` : « Alt », puis la lettre ; jamais deux fois la même dans un menu — une touche de
  lettre, « Alt » seule tenue, `lettre_d_acces` : ni un chiffre du pavé numérique ni « F4 »), et un raccourci
  s'écrit à la suite du texte, dans la langue de la personne (`ecrit` : « Strg+Umschalt+J »). Une touche frappée se
  lit sur le clavier de la personne (`prise_au_clavier`, `clavier_de_la_personne`) : là où « - » s'écrit par la
  touche d'un chiffre — le clavier français —, « Ctrl » et cette touche réduisent l'affichage, et « Ctrl+Maj » avec
  la touche d'un chiffre ouvre son écran. Le clavier y est à la
  page, et WebView2 ne rend pas à la fenêtre une touche dont la page n'a pas voulu : la table de raccourcis d'une
  barre de menus n'y jouerait jamais. WebView2 annonce en revanche à la coque chaque touche qui peut être un
  raccourci avant de la donner à la page (`AcceleratorKeyPressed`) : la coque y reconnaît les siennes
  (`touches_du_menu`, `main.rs` ; règles pures `raccourcis`, `prise`, `menus.rs`) et joue l'élément — sauf ceux que
  la page écoute déjà (`ECOUTES_PAR_LA_PAGE` : la recherche, l'assistant), qu'elle lui laisse. Un chiffre se
  reconnaît à sa touche, pas à son signe : sur un clavier français, « Ctrl+1 » se frappe sans Maj. Les touches d'un
  navigateur ne sont pas laissées à WebView2 (`sans_touches_de_navigateur`, `main.rs` : son réglage
  `AreBrowserAcceleratorKeysEnabled`, coupé pour la fenêtre de Pécule) : relevé le 06/12/2026 sur la machine de
  GitHub, touches frappées au clavier, « Ctrl+F » y ouvrait la barre de recherche de WebView2, et « Ctrl+P » aurait
  imprimé la page telle quelle, menu compris. Ce qui a un sens dans l'appli est joué par la coque : « Ctrl+P »
  imprime l'écran rangé pour le papier, « F5 » recharge comme « Ctrl+R », « Ctrl+F » ouvre la recherche de Pécule,
  et les touches « page précédente », « page suivante » et « actualiser » d'un clavier qui les porte font ce
  qu'elles disent (`menus::raccourcis`). Ce qui édite un texte reste à WebView2, et les boutons du pouce d'une
  souris aussi : ils ne sont pas des touches, WebView2 mène toujours à la page d'avant et à celle d'après (relevé
  le 06/12/2026, boutons cliqués pour de vrai : un seul pas, sans recharger).
  « Fichier » porte ce qui crée et ce qui lance — « Nouvelle opération… », « Nouvelle conversation »,
  « Synchroniser les banques » —, puis « Imprimer… » et « Fermer la fenêtre » — qui vaut pour la fenêtre de devant,
  un document ou la banque compris : la coque le demande à Windows (`fenetre_devant`), pas à Tauri, et le
  raccourci frappé dans une de ces fenêtres la ferme, comme « F11 » la met en plein écran
  (`touches_d_une_autre_fenetre`). Les trois premiers sont des gestes de
  la page (`NewOperationSheet`, `newThread`, `useBankRefresh`, retenus par la coquille, `components/Layout.tsx`) que
  toute page ne sait pas faire : la page les nomme à la fenêtre avec ses écrans retirés (`shellNote("menu", { sans,
  avec })`, `shellMenuGestures`), et la coque grise ceux qu'elle ne nomme pas (`QUE_LA_PAGE_NOMME`,
  `menus::retires`) — un Pécule en ligne plus ancien que l'appli n'en nomme aucun, un foyer sans compte tenu à la
  main ne nomme pas « Nouvelle opération… ». Le menu du Dock (`bureau/src-tauri/src/dock.rs` : `applicationDockMenu:`
  ajoutée au délégué de l'appli) porte les jumeaux de la recherche, d'une conversation neuve, des cinq premiers
  écrans et de la lecture des banques (`menus::du_dock`, préfixe `dock:`) : même geste, même grisage. Sous
  Windows, c'est le menu de l'icône de la zone de notification qui les porte (`zone.rs`, préfixe `zone:`, grisés par
  `zone::offrir`) : là aussi, fenêtre fermée, un écran choisi la ramène. Sous Linux, c'est le menu de l'icône que
  l'appli publie sur le bus de session, par le même module et sous le même préfixe.
  La liste de raccourcis de la barre des tâches, sous Windows (`bureau/src-tauri/src/liste.rs`) : ce que montre un
  clic droit sur le bouton de l'appli porte les mêmes gestes, en tâches (`taches`, tirées de `menus::du_dock`).
  Une tâche n'est pas un élément de menu : c'est un raccourci que Windows garde sous l'identifiant de l'appli et
  lance lui-même, appli ouverte ou non — le programme, avec le nom du geste (« pecule.exe --geste aller:/budget »,
  `arguments`). Rien ne s'y grise : la liste ne porte que ce que la page du Pécule ouvert a dit savoir faire, et
  elle est refaite quand cela change (`la_page_ecoute`, depuis `ecrans_retires` ; `ICustomDestinationList`, sur le
  fil de la fenêtre) — et redonnée, quelques fois au plus, si Windows l'a refusée (`a_donner`). Le lancement d'une tâche est un lancement de plus (`instance.rs` : `geste_porte`,
  `Message::Geste` — après une adresse de l'appli, avant des fichiers remis) : l'appli ouverte reçoit le nom,
  ramène sa fenêtre et joue le geste comme l'élément de menu du même nom (`liste::jouer` → `action_menu`, préfixe
  `liste:`) — s'il est celui d'une tâche (`connu` : ni « quitter », ni un geste d'un autre menu ; n'importe quel
  programme du compte peut lancer l'appli avec un autre nom) et si la fenêtre l'offre à cet instant. Fermée,
  l'appli s'ouvre et le geste attend sa page de Pécule, trois minutes au plus, comme un dépôt (`attendre`). La
  liste n'est donnée pour de bon qu'à l'appli installée (`reelle` ; en recette, ce que la coque aurait donné est
  retenu, `{ liste: true }`), et c'est le désinstallateur qui la retire, sous le même identifiant — le modèle de
  Tauri le fait de lui-même, hors d'une mise à jour (`DeleteAppUserModelId`), et l'essai de l'installateur le
  contrôle sur une machine jetable (`taskLists`, `bureau/essais/lib/systeme.mjs`). Sous Linux, ces gestes sont les
  « Actions » de l'entrée de l'appli au menu des applications (`inscription::entree_avec`, `liste::gestes` : un
  groupe par geste, son titre dans chaque langue de la coque, une commande qui relance le fichier avec « --geste ») :
  l'entrée du compte est récrite quand la page dit savoir faire autre chose (`inscription::porter`), le bureau lance
  un geste comme Windows une tâche, et le même module le joue (`liste::jouer`, `attendre`).
  L'impression (`bureau/src-tauri/src/impression.rs`) : « Imprimer… » imprime l'écran où l'on est. La coque lit la
  place que la feuille du système laisse, marges ôtées, la dit à la page (`pecule-impression`), attend qu'elle se
  range (350 ms), puis lance l'impression de la page par WebKit (`printOperationWithPrintInfo`), attachée à la
  fenêtre. La page prend l'allure du papier (`data-paper`, `src/client/print.ts`, `src/styles/impression.css`) à
  la largeur que WebKit donnera à l'impression (`paperSheet`, `src/lib/print.ts`) : ce qui se mesure à l'écran se
  mesure de nouveau, les blocs hauts sont rangés pour se couper entre deux éléments (`tallBlock`,
  `stacksOneByOne`), et l'écran reprend son allure à la fin (`afterprint`). Un navigateur imprime sans prévenir :
  son impression n'est pas touchée. Sous Windows, la fenêtre n'apprend la feuille que dans son dialogue
  d'impression : elle prévient la page sans la dire, qui prend celle d'une feuille A4 debout, et c'est la page
  rangée qui ouvre le dialogue de WebView2 (`window.print()` : aperçu, imprimante, « Enregistrer au format PDF ») ;
  un essai écrit le fichier par WebView2 (`PrintToPdf`, feuille A4 aux marges de l'appli). Ce dialogue écrirait
  sur chaque feuille ce qu'un navigateur y écrit — la date, le titre, l'adresse « http://127.0.0.1:… » : la page
  réclame les bords de la feuille le temps de l'impression (`data-paper-dialog`, `@page dialogue` de
  `src/styles/impression.css` : les marges de l'appli, et une boîte de marge vide en haut et en bas — là où la
  page en pose une, Chromium n'écrit plus rien ; essayé dans Chrome 158, cinq feuilles sans en-tête ni pied).
  Le dépôt d'un document : un fichier glissé sur la fenêtre est à la page, comme dans un navigateur — la coque ne
  le retient pas (`disable_drag_drop_handler`) —, et la coquille le remet au Coffre d'où qu'on soit
  (`components/DropAnywhere.tsx`, `src/client/deposit.ts` ; règles pures `src/lib/deposit.ts`), sauf ce qu'une
  zone de l'écran prend déjà elle-même (l'assistant, le guide de la banque). Un fichier ou un dossier glissé sur
  l'icône du Dock est remis à l'appli par macOS (`RunEvent::Opened`, types déclarés dans `Info.plist` sous
  `LSHandlerRank` « None ») : la coque ne le lit pas (`bureau/src-tauri/src/depot.rs`). Elle demande à la page le
  geste de « Déposer un document… » du menu « Fichier » (`depot`), la page ouvre son choix de fichiers, et la coque
  répond à la question de WebKit (`runOpenPanelWithParameters`, où elle passe devant la bibliothèque) par les
  fichiers remis ; hors de ce cas, le panneau du système s'ouvre comme avant. Des fichiers remis avant qu'une page
  de Pécule écoute — au lancement, sur l'écran du lieu, avant la connexion — l'attendent trois minutes.
  La coque n'interroge jamais une fenêtre un verrou tenu (`la_page_sait`, `proposer`) : hors du fil principal, la
  question attend ce fil, qui peut attendre ce verrou pour régler le menu — c'est ainsi que la 1.110.0 se figeait,
  lancée par un fichier lâché sur son icône.
  Sous Windows, le glisser sur la fenêtre et « Déposer un document… » (Ctrl+O) valent de même. Un navigateur
  n'ouvre le choix de fichiers d'une page que sur le geste d'une personne : la demande du menu est jouée à la page
  comme un geste (`PAR_UN_GESTE`, `menus.rs` ; `jouer_comme_un_geste`, `main.rs` — `Runtime.evaluate` du protocole
  de mise au point de WebView2, avec `userGesture`). Relevé le 06/12/2026 sur une machine de GitHub, WebView2
  l'ouvre aussi pour un script joué tel quel ; rien ne le documente, et la coque n'en dépend pas. La coque n'y passe
  pas devant le choix de fichiers : en recette, c'est la demande qu'elle retient (`depot::reel_en_recette`) — notée,
  pas jouée, sauf armée par l'essai sur une machine à lui. Il n'y a pas non plus d'icône du Dock où lâcher un
  fichier : on le glisse sur le raccourci de Pécule, ou on le lui fait ouvrir, et Windows lance le programme avec
  son chemin. Ce lancement le garde s'il est le premier, ou le passe à la fenêtre déjà ouverte et s'arrête
  (`fichiers_portes`, `porte`, `Message::Depot`, `instance.rs` : des chemins entiers de choses qui existent, et
  rien quand le lancement porte une adresse « pecule:// », qu'un site peut faire ouvrir). Les fichiers attendent
  de même une page qui écoute ; la coque les donne alors au champ de dépôt de la page (`data-shell="depot"`,
  `components/Layout.tsx`) par le protocole de mise au point de WebView2 (`remettre_au_champ_de_depot`, `main.rs` :
  `DOM.setFileInputFiles`), sans dialogue — la page les lit comme ceux qu'on y aurait choisis.
  Sous Linux, « Déposer un document… » et les fichiers remis suivent le chemin du Mac : la coque répond à la
  question que WebKitGTK pose pour le choix de fichiers d'une page (`run-file-chooser`, `depot::pour_les_pages`).
  Les fichiers qu'on fait ouvrir à l'appli y arrivent par la ligne de commande d'un lancement, comme sous Windows
  (`porte`, `Message::Depot`, `instance.rs`), et la coque les remet à la page par ce même chemin.
  Le glisser, lui, ne peut pas être laissé à la page : depuis sa version 2.50.3, WebKitGTK ne dit plus à une page
  les fichiers d'un glisser (CVE-2025-13947 — la page voit une adresse, jamais « Files », et rien à lire). La
  coque écoute donc le glisser à même GTK, sur la vue de la fenêtre principale (`depot::lache`) : elle lit ce qui
  est glissé dans ce que GTK remet à la vue, écrit sur la page que la fenêtre tient des fichiers
  (`data-pecule-glisser`, évènement `pecule-glisser`) — le voile et les zones de dépôt s'allument alors comme
  ailleurs (`shellHoldsFiles`, `src/client/deposit.ts`) —, et prend le lâcher à la place de WebKitGTK, qui ouvrirait
  l'adresse du fichier. La page ne reçoit toujours aucune API : au lâcher, la coque lui dit les chemins des
  fichiers depuis ce qui a été lâché (`pecule-lacher`), la zone survolée — ou la coquille, pour le Coffre — les
  demande par un choix de fichiers (`claimDrop`, `useDropLastResort`), et la coque y répond par les fichiers
  lâchés, une fois ; une page qui ne demande rien (un Pécule en ligne plus ancien) les reçoit au Coffre par le
  geste « Déposer un document… ». Un dossier lâché garde ainsi ses sous-dossiers (`heldPicked`).
  L'allure de la fenêtre sous Windows : sa barre de titre et sa barre de menus sont dans la fenêtre, et resteraient
  claires au-dessus d'un Pécule sombre. La fenêtre écrit sur chaque page de Pécule l'allure qu'elle porte
  (`data-pecule-allure` : celle du système, claire, sombre) ; la page lui dit celle qu'elle veut quand ce n'est
  pas la même (`src/client/shellTheme.ts`, à la racine de l'appli ; règle pure `wantedWindowTheme`,
  `src/lib/desktop.ts` — le thème choisi sur l'appareil, ou le sombre qu'un style impose), sans geste, par
  `shellNote`. La coque la donne à ses fenêtres (`regler_l_allure`, `main.rs` : `set_theme`, qui règle la barre de
  titre, la barre de menus et le clair ou le sombre annoncé à la page par WebView2) et la garde (`allure`, clé de
  `fenetre.json` ; règles pures `apparence::Allure`) : la fenêtre naît avec elle. Sur Mac, rien : la barre des
  menus est hors de la fenêtre.
  « Ctrl » et la molette, sous Windows : la fenêtre ne change pas sa taille d'affichage d'elle-même
  (`zoom_hotkeys_enabled(false)` : ni la molette ni le pincement de WebView2 — la taille est celle que la coque
  garde, par paliers). La page écoute donc la molette tenue avec « Ctrl » (`useShellWheelZoom`,
  `src/client/shellWheel.ts`, à la racine de l'appli, dans la fenêtre de Windows seulement), retient le geste et
  compte les crans (`wheelZoom`, `src/lib/desktop.ts` : les petits pas d'un pavé tactile s'additionnent, un repos
  ou un changement de sens repart de zéro). WebView2 dit un cran en points de la page, qui rapetissent quand
  l'affichage grandit — 100 à 100 %, 80 à 125 %, 50 à 200 % — : le pas est d'abord ramené à la taille de
  l'affichage que la fenêtre écrit sur la page (`wheelPoints`), et un cran vaut un palier à toute taille, avec la
  marge d'une taille dite un instant en retard (`WHEEL_STEP`) ; à chaque cran elle demande
  à la fenêtre le palier voisin (`shellNote("molette")`), que la coque prend par le chemin de « Ctrl++ » et de
  « Ctrl+- » (`apparence::palier_voisin`, `regler_zoom`). Sur Mac et dans un navigateur, rien.
  Les notifications : la fenêtre embarquée ne reçoit pas les notifications web. L'appli s'inscrit comme un appareil
  du membre, sous une adresse à elle (`pecule-bureau://<identifiant>`, `src/lib/desktop-push.ts`) ; le serveur ne lui
  envoie rien et garde pour elle une courte file (`notify`, `pendingDesktop`, `src/server/notify.ts`). Toutes les
  minutes, tant qu'elle tourne, la coque fait demander cette file par la page elle-même (`GET /api/push/desktop`,
  donc avec la session du membre connecté), qui lui rend la réponse ; elle n'en retient que des textes et un chemin
  de Pécule, ne montre chaque notification qu'une fois (numéro gardé dans `fenetre.json`) et l'affiche par le centre
  de notifications du système (`bureau/src-tauri/src/notifications.rs`). L'autorisation se demande à l'écran, et la
  coque écrit sur la page où elle en est (`data-pecule-notifications`). La question du système ne reste que quelques
  secondes à l'écran et vaut alors un refus, alors que l'accord peut encore être donné après coup : après une
  demande, la coque regarde donc un moment ce que répond le Mac (`veiller`) et le redit à la page, comme chaque fois
  que la fenêtre revient au premier plan — l'écran termine alors l'activation de lui-même.
- **Sur cet ordinateur, ou en ligne** (`bureau/src-tauri/src/lieu.rs`). Au premier lancement, l'écran de démarrage
  demande où vivront les données ; rien n'est lancé avant la réponse. « Sur cet ordinateur » : la coque lance le
  superviseur, comme décrit ci-dessus. « Mon Pécule en ligne » : elle n'en lance aucun et ouvre sa fenêtre sur
  l'adresse donnée (https, ou http pour un serveur de la maison). La page chargée dit ce que rend sa route de santé :
  si c'est un Pécule, le choix est gardé (`fenetre.json`) et l'adresse devient l'origine à laquelle s'appliquent
  toutes les règles de navigation ; sinon — pas de réponse, un autre site, un renvoi vers un autre nom — la question
  revient avec la raison. Avant d'être reconnue, la page n'obtient rien de la coque. Il n'y a ni copie ni
  synchronisation : « Changer de Pécule… » — dans le menu, ou dans les réglages, qui le demandent à la fenêtre
  (`pecule-action://changer`) — ouvre l'écran du lieu (`montrer_le_choix`) sans rien arrêter : un schéma animé
  (`demarrage/`) montre où l'appli est reliée et où elle le serait — à gauche des deux cartes quand la fenêtre est
  large et basse (`demarrage.css` : un écran de 1 280 × 720 points ne laisse que 618 points à la page sous Windows, et
  les boutons restent en vue sans défiler), au-dessus d'elles sinon —, « Y rester » ramène à l'écran d'où l'on venait
  (`revenir_au_pecule`), et le Pécule ouvert ne s'arrête que lorsqu'un autre est choisi (`choisir_ici`,
  `choisir_en_ligne`). L'arrêt voulu d'un superviseur est propre à chacun (`voulu`) : changer de Pécule ne fait pas
  croire à la coque qu'elle quitte. Sur cette question, « Effacer ce Pécule… » met
  le Pécule de l'ordinateur à la corbeille du Mac (`mettre_de_cote`, `jeter` : base, réglages, sauvegardes et journaux
  réunis dans un dossier à son nom ; la fenêtre garde `fenetre.json` et son journal, et oublie ce qu'elle retenait
  des pages) : seulement depuis l'écran de démarrage, après une question de la coque qui dit ce qui part, et jamais
  tant qu'un Pécule tourne sur le dossier (`en_marche`). Le serveur en ligne ne peut pas
  savoir qu'il est dans l'appli : la fenêtre s'annonce (`PeculeBureau/x.y.z` dans son « User-Agent », `isShellAgent`),
  ce qui ne donne aucun droit — seulement `shell` dans `/auth/me` et `/auth/access` (réglages de la fenêtre,
  `PasskeyBlock` « fenetre ») et le lien de la banque emballé (`bankAuthLink`). Essai :
  `bureau/essais/enligne.mjs`, contre un Pécule ordinaire lancé sur la machine.
- **Entrer par le navigateur** (`src/lib/window-login.ts`, `bureau/src-tauri/src/connexion.rs`). La fenêtre embarquée
  ne présente une clé d'accès que pour un domaine déclaré par l'appli ; un navigateur n'a pas cette limite. En
  ligne, l'écran de connexion passe donc par lui, comme toute appli native (RFC 8252, avec PKCE) — ce que ce
  navigateur-là sait présenter, la fenêtre l'ignore : c'est sa page de connexion qui le dit (`passkeyReach`), et le
  mot de passe reste proposé dans la fenêtre pendant qu'elle l'attend. La page de la fenêtre tire une
  preuve qu'elle garde en mémoire, et n'en donne que l'empreinte — le défi — avec le numéro de sa demande ; la coque
  ouvre le navigateur sur la page d'accord du serveur reconnu (`/ouvrir-appli`), à une adresse qu'elle fabrique
  elle-même. Le membre s'y connecte comme d'habitude ; la page d'accord (`pages/OpenApp.tsx`) dit qui est connecté
  et montre le code court de la demande, que la fenêtre montre aussi. La demande vit dans l'adresse de cette page et
  n'en sort pas : sans session, la page montre l'écran de connexion à sa propre adresse (`Login`, `stay`), sans
  renvoi à `/connexion` — copiée dans un autre navigateur de l'ordinateur, l'adresse y mène à la même page d'accord,
  et « Copier le lien » la donne (`CopyRequest`, `components/AccessForms.tsx` : dans la fenêtre qui attend, et dans
  la note du navigateur qui ne lit qu'une clé de sécurité). « Ouvrir l'appli » fait créer au serveur un
  code à usage unique (`POST /api/auth/window/code` : session de navigateur seulement, jamais en démo ; deux minutes,
  lié au membre, au défi et à la session qui le demande), que le navigateur rend à l'appli par son schéma d'adresse
  (`pecule://connexion?…`, déclaré dans `Info.plist`). La coque ne rend à la page que le retour de la demande partie
  d'elle, sur ce même serveur, il y a moins de dix minutes — par un événement, sans rien écrire sur la page ; la page échange le code et la preuve contre une session ordinaire
  (`POST /api/auth/window/session`, compté comme les essais de mot de passe ; un code présenté une fois est perdu).
  Le code seul ne vaut rien, et un lien piégé ne fait entrer personne nulle part. Ce que le passage ne tient pas,
  comme pour toute appli qui entre par le navigateur : un programme déjà lancé sur l'ordinateur sous le compte de la
  personne, qui peut demander cet accord pour lui-même — le code court n'est pas un secret, et la page d'accord dit
  de n'accepter que ce qu'on vient de demander soi-même. Ni le code ni la preuve ne s'écrivent au journal des
  modifications. L'écran ne propose ce chemin qu'à
  une fenêtre qui le connaît (`shellAtLeast`, `WINDOW_LOGIN_SINCE`). Les empreintes se calculent sans le navigateur
  (`src/lib/sha256.ts`) : `crypto.subtle` manque hors d'un contexte sûr. Le Pécule « sur cet ordinateur » n'a pas ces
  routes.
- **Entrer avec son téléphone** (`src/lib/window-login.ts`, `src/lib/qr.ts`). Là où l'écran ne sait pas présenter
  une clé d'accès — la fenêtre de l'appli (`viaBrowser`), un navigateur qui ne lit qu'une clé de sécurité
  (`keyOnly`) —, « Se connecter avec mon téléphone » (`PhoneLogin`, `components/AccessForms.tsx`) tire la même
  preuve que le passage par le navigateur et montre un QR code que la page dessine elle-même (`qrCode`, `qrPath`,
  `components/QrCode.tsx` : mode « octets », correction M, la plus petite version qui porte le texte — rien n'est
  demandé à un service, l'adresse ne quitte pas l'écran) : la page d'accord pour ce défi, marquée « ailleurs »
  (`elsewherePath`). Le téléphone s'y connecte comme d'habitude — la page d'accord montre l'écran de connexion à sa
  propre adresse —, la page dit qu'un autre écran demande à entrer, montre le code court, et « Donner mon accord »
  appelle la route de « Ouvrir l'appli » (`POST /api/auth/window/code`), qui rend en plus un **code à taper**
  (`typed` : huit signes de l'alphabet du code court, `typedCodeFrom`). Le serveur n'en garde qu'une empreinte liée
  au défi (`typedCodeInput`), rangée sous une clé tirée du défi seul (`typedRequestInput` : un code par demande, le
  nouveau chasse l'ancien), avec la session qui a donné l'accord et le compte des essais (`TypedRecord`), cinq
  minutes (`TYPED_CODE_SECONDS`). L'écran qui a montré le QR code l'échange avec sa preuve
  (`POST /api/auth/window/typed`, compté comme les essais de mot de passe) : le code seul ne vaut rien, et qui n'a
  pas la preuve ne peut pas même l'essayer. Un essai se compte avant d'être jugé, par une écriture conditionnelle —
  de plusieurs essais arrivés ensemble, seuls ceux qui ont pu être comptés sont jugés, chacun sous son compte — ;
  au cinquième faux (`TYPED_CODE_TRIES`) le code est perdu ; le bon code le retire d'une écriture, une seule session
  s'ouvre, et la session qui a donné l'accord doit vivre encore. Rien n'est interrogé en attendant : l'écran
  n'apprend rien tant qu'on n'y tape pas le code. Le même code dépanne le passage par le navigateur : « Ouvrir
  l'appli » le montre sous « Revenir à l'appli », et la fenêtre qui attend a un champ pour lui (`TypedCodeForm`).
  Le QR code n'est proposé que pour une adresse qu'un autre appareil sait joindre (`reachableElsewhere`). **C'est un
  réglage de l'administrateur** (`codeLogin`, `src/server/passwords.ts` ; `AccessPolicy`, Réglages → Membres) : un
  code se dicte à quelqu'un, pas une clé d'accès. Il est admis d'origine là où le mot de passe l'est, coupé là où la
  clé d'accès est exigée tant que l'administrateur ne l'a pas admis lui-même — par une question qui le dit —, et
  exiger la clé d'accès oublie le choix fait avant (`setPasskeysOnly`). Coupé, la route de l'accord ne rend pas de
  code à taper, celle de l'échange refuse, les codes en attente s'en vont, la page d'accord « ailleurs » le dit et
  l'écran de connexion ne propose rien. Ni dans l'appli « sur cet ordinateur », ni en démo. Ce que ce chemin ne
  tient pas : quelqu'un qui fait ouvrir à un membre le lien de sa propre demande et se fait dire le code entre à sa
  place — la page d'accord dit de n'accepter que devant un QR code qu'on vient de scanner soi-même, et de ne donner
  le code à personne.
  **Les demandes d'identification sont comptées par adresse** (`limiter`, `src/server/auth.ts` : soixante par
  quart d'heure ; `passwordLimiter` : vingt pour ce qui essaie un secret — un mot de passe, un code de retour, un
  code à taper). Ce qui compte est une règle pure (`authCounted`, `src/lib/auth-limit.ts`) : tout ce qui écrit ou
  essaie un secret, et toute lecture sauf les deux que fait chaque page en s'ouvrant (`/me`, `/access`), qui ne
  font rien deviner — un foyer n'a souvent qu'une adresse, et, comptées, une trentaine d'ouvertures de page
  fermaient l'identification à tous. Un compteur fermé répond dans la langue de l'écran qui demande (`tooMany`).
- **Le serveur** sait qu'il tourne là (`PECULE_BUREAU`, `installKind() === "bureau"`) : aucune commande à montrer,
  des mots à lui (`desktop`, dans `/auth/me` et `/auth/access`), la règle « clé d'accès exigée » ignorée, les
  lectures de `/api/auth` hors du compteur d'essais (tout arrive de la même adresse).

- **Sous Windows**, le superviseur fait la même chose par d'autres moyens, gardés par
  `process.platform === "win32"`. MySQL n'a toujours aucun port : il écoute sur un canal nommé dont le nom est tiré
  à chaque lancement (`pipeName` ; `--enable-named-pipe`, `--skip-networking`, et `--no-monitor` pour un seul
  processus). Le pilote y est joint par un flux ouvert sur ce canal (`bySocket` ; côté serveur `pipeTarget`,
  `src/lib/db-connection.ts`) et non par `socketPath` : il prendrait le canal pour un socket et y enverrait le mot
  de passe en clair, que MySQL, qui ne tient pas un canal nommé pour un transport sûr, refuse — par le flux, le mot
  de passe part chiffré avec la clé de la base. Rien ne s'arrête par un signal, qui sous Windows tue sans prévenir :
  la base reçoit une requête `SHUTDOWN`, le serveur voit son canal se rompre, et un superviseur resté lit un fichier
  de demande (`bureau.arret`) posé par `--arreter`. Un processus se reconnaît à ce que Windows en dit
  (`Get-CimInstance`, `parseWindowsProcess`), le dossier des données est fermé aux autres comptes par ses droits
  (`closedAclArgs`, par `icacls`), et un fichier se remplace avec quelques reprises (un antivirus peut le tenir un
  instant). MySQL ne lit un chemin que dans la page de codes du système : un dossier dont le nom en sort lui est donné
  par son nom court, que Windows garde à côté du vrai (`pathForMysql`, `underName` ; `dataForMysql`, `forMysql`,
  `scripts/bureau.mjs` — le dossier des données, son journal, le dossier de l'appli et le programme de MySQL
  lui-même), et une base restée d'un
  lancement d'avant se reconnaît sous l'un ou l'autre nom. Deux limites sont dites avant de lancer la base plutôt
  que subies : un tel dossier sur un volume qui ne garde pas de noms courts ; et les bibliothèques de l'outillage
  C++ de Microsoft (`VC_RUNTIME`), que MySQL attend de Windows. L'appli ne les porte pas : la licence de MySQL (GPL) ne
  permet de s'appuyer sur une bibliothèque du système que si elle n'accompagne pas le programme. La coque en recette
  n'a pas de socket Unix : elle écoute sur un port de la machine choisi par le système, et écrit dans le fichier
  donné à `--recette` ce port et un jeton tiré au hasard, que toute connexion rend d'abord (`recette.rs`). Elle
  annonce le système où elle tourne (`apparence::annonce` : l'annonce d'Edge sous Windows, pour que la page y lise
  « Ctrl » et non « ⌘ »), et fermer sa fenêtre y quitte l'appli — il n'y a pas de Dock pour la rappeler —, à moins
  que la personne ait choisi de garder Pécule ouvert, fenêtre fermée (`zone.rs` ; Réglages → Cet appareil, clé
  `fermeture` de `fenetre.json`) : la coque pose alors son icône dans la zone de notification — un clic ramène la
  fenêtre, son menu ouvre ou quitte, elle suit le logo choisi —, la fenêtre fermée est cachée, la base, le serveur et
  la relève des notifications continuent. Sans ce choix, aucune icône. Le menu de l'icône porte aussi ce que le
  menu du Dock porte sur Mac — la recherche, une conversation neuve, les cinq premiers écrans, la lecture des
  banques —, chaque élément faisant le geste de son jumeau de la barre de menus. Une fenêtre cachée que rien ne montre ne se
  rattrape pas : fermer ne cache que si l'icône est posée et qu'une barre des tâches est là pour la montrer (règle
  pure `zone::cache` — la bibliothèque dit l'icône posée même sans barre des tâches) ; un second lancement, le clic
  d'une notification et « --quitter » de l'installateur valent fenêtre cachée comme fenêtre ouverte. La page
  l'apprend par ce que la coque écrit sur elle (`data-pecule-fermeture`), et le demande par un geste
  (`shellAction("fermeture")`).
  Un fichier déposé sur la fenêtre va à la page, comme dans un navigateur : Tauri remplace d'office la cible de
  dépôt de WebView2 par la sienne, et la page n'en recevait aucun — le Coffre, la conversation de l'assistant, la
  clé d'une banque ; la coque, qui n'en a pas l'usage, la lui laisse (`disable_drag_drop_handler`). Lâché hors
  d'une zone de dépôt, un fichier est une navigation vers lui, que la règle de la fenêtre refuse. Le menu du clic
  droit n'y garde que ce qui touche au texte, à un lien ou à une image qu'on copie (`clic_droit`, `main.rs` ; règle
  pure `menus::clic_droit`, sur les noms que WebView2 donne à ses éléments) : ce qui est d'un navigateur — page
  précédente, recharger, enregistrer sous, imprimer, inspecter — en est retiré, et s'il n'en reste rien aucun menu
  ne s'ouvre. En recette, ce qui demande la main d'une personne — une touche frappée au clavier de la machine, un
  clic, un fichier tiré sur la page — n'est joué que si l'essai le demande et que la fenêtre de Pécule est devant,
  sur le bureau que l'écran montre (`clavier`, `recette.rs`) : jamais sur l'écran de quelqu'un.
  La fenêtre y est celle de WebView2 (Edge) : les questions de la coque sont des boîtes de Windows (`TaskDialog`,
  `dialogues.rs`), `confirm` et `alert` d'une page passent par la coque comme sur Mac (`ScriptDialogOpening`), une
  capture est celle que rend le moteur (`CapturePreview`), un Pécule effacé part à la corbeille de Windows
  (`SHFileOperationW`, qui renonce là où il ne pourrait que détruire), et ce que les pages retiennent vit dans le
  dossier de l'appli (`%LOCALAPPDATA%`), à part pour la banque et pour la recette (`a_part`). Trois choses que
  WebView2 fait autrement que WKWebView y sont tenues : « fini » est dit de toute navigation, même refusée — seule
  une page qui a commencé à s'afficher compte pour chargée (`commencee`) ; une navigation refusée n'empêche pas sa
  demande de partir pendant que la coque tranche — les pages et les cadres qu'une fenêtre demande passent donc aussi
  par sa règle, et la coque répond elle-même, par un refus vide, à ce qu'elle n'admet pas (`sans_demande_refusee`,
  un filtre `WebResourceRequested` sur les documents) ; et une navigation, même refusée, chasse celle qui était en
  cours — la relève des notifications est rendue à la coque par une demande de fenêtre (`window.open`), refusée à
  même WebView2 dans l'appel qui l'annonce (`sans_fenetre_de_plus`), comme toute demande de fenêtre. L'icône de la barre
  des tâches suit le logo choisi tant que l'appli est ouverte : la coque en fait les deux icônes de la fenêtre
  (`apparence.rs` : lecture du PNG, coins arrondis, réduction — règles essayées sur Mac —, puis `CreateIcon` et
  `WM_SETICON`) et rend celles d'origine quand le logo redevient celui de départ. Une seule appli s'ouvre par dossier
  de données (`instance.rs`) : le premier lancement tient un verrou du dossier (`instance.verrou`, ouvert sans
  partage, que le système rend à la fin du programme), écoute sur la machine seule et l'annonce dans le dossier
  (`instance.json` : son port et deux mots tirés au sort) ; un lancement suivant dit le premier mot, attend l'autre
  en réponse, remet alors l'adresse « pecule://… » qu'il portait — c'est ainsi que Windows rend la main à l'appli
  après une connexion dans le navigateur — et s'arrête ; la fenêtre ouverte revient devant et traite l'adresse comme
  celle que macOS remet (`retour_du_navigateur`). Faute de joindre le premier en quelques secondes, le second ouvre
  sa propre fenêtre plutôt que de laisser la personne sans rien. L'écoute est un port de la machine, que tout
  programme de tout compte peut joindre : chaque arrivée y a son fil (seize à la fois au plus, `A_LA_FOIS`) et une
  échéance pour dire sa ligne entière (`ligne_avant`), si bien qu'un programme qui se tait ou égrène ses octets ne
  retient pas un vrai lancement ; le mot se compare en temps constant (`meme_mot`).
  Sous Linux, la même règle vaut, par le même module : aucun bureau n'y ramène de lui-même l'appli déjà ouverte. Le
  verrou y est celui du noyau sur ce fichier (`flock`) : il tient au fichier ouvert, le système le rend à la fin du
  programme quoi qu'il lui arrive, et la coque seule le tient — aucun programme qu'elle lance n'en hérite. Un second
  lancement y remet de même une adresse « pecule://… » ou les fichiers qu'on fait ouvrir à l'appli, et ramène la
  fenêtre réduite (`ramener_par`) ; « --quitter » y ferme l'appli ouverte. Un bureau de Linux ne laisse passer devant
  que ce qui vient d'un geste : il remet au programme qu'il lance un jeton d'activation, que le second lancement
  cède au premier avant son message (`instance::jeton_porte`) et que la fenêtre donne à GTK en se présentant. Sous
  Wayland, une fenêtre réduite ne se rappelle pas d'elle-même : si le bureau ne l'a pas rendue active, elle est
  cachée puis montrée de nouveau (`linux::rappeler`). La coque y sait aussi qu'elle n'a ni place à lire ni écran
  principal, et demande sa taille à GTK (`linux::sous_wayland`, `linux::taille_de`, `apparence::plus_etroit`). Ce
  qui inscrit l'appli auprès du bureau — son lanceur, son schéma d'adresse, les fichiers qu'on lui fait ouvrir —
  viendra avec son paquet.
  L'appli s'y installe par un installateur (`Pecule-windows-setup.exe`, fabriqué par Tauri sur son modèle NSIS ;
  réglages dans `bureau/src-tauri/tauri.windows.conf.json`), dans le compte de la personne et sans droits
  d'administrateur. Le NSIS qui le fabrique est celui que l'outil de Tauri épingle et télécharge, contrôlé par son
  empreinte (`INSTALLER_NSIS`, `src/lib/desktop.ts`) : depuis sa version 2.13, l'outil prend d'abord un NSIS de la
  machine, quand elle en porte un — désigné par `NSIS_PATH`, ou trouvé dans le `PATH`. Parmi les machines de GitHub,
  l'image « windows-2022 » a le sien ; celle du flux, « windows-2025 », n'en avait pas le 07/12/2026, et rien ne le
  promet de la suivante. La fabrication (`bureau/fabriquer.mjs`) lance donc l'outil dans un environnement qui n'en
  montre aucun (`withoutNsis` ; elle dit ce qu'elle laisse de côté, `machineNsis`), puis relit dans l'installateur
  fabriqué la version de NSIS qui l'a fait — NSIS l'écrit dans la fiche de tout programme qu'il fabrique
  (`installerNsis`) — et s'arrête si ce n'est pas celle-là : l'installateur publié est fait par le NSIS avec lequel
  il a été essayé. Il pose l'appli et ses pièces dans `%LOCALAPPDATA%\Pecule.org`, l'inscrit auprès de Windows — ses
  applications, le schéma « pecule:// », un raccourci dans le menu Démarrer et sur le bureau — et pose son
  désinstallateur. Il porte l'icône de Pécule, et sur ses pages d'accueil et de fin son logo sur la couleur de l'appli
  (`installerIcon`, `uninstallerIcon`, `sidebarImage`) : la fabrication écrit cette image avec les icônes
  (`src/lib/installer-art.ts` — le logo rendu par l'outil d'icônes de Tauri, posé sur la couleur lue dans la feuille
  de style, au double de la taille que NSIS attend, qui étire l'image sans la lisser) ; sans ces réglages, NSIS pose
  son icône et son image. Ses textes sont ceux du modèle de Tauri, repris dans le dépôt
  (`bureau/src-tauri/windows/langues/`, `customLanguageFiles`) : la case de son désinstallateur, « supprimer les
  données de l'application », ne retire que ce que la fenêtre gardait (`%LOCALAPPDATA%\org.pecule.bureau` : session,
  cache) et le laissait croire du foyer — elle dit maintenant ce qu'elle retire, et que les données de Pécule
  restent ; elle se coche aussi sans fenêtre (`uninstall.exe /S /DELETEAPPDATA`), et n'efface pas davantage ; les
  fautes du texte français sont corrigées au passage — celles de l'allemand aussi, dans la phrase de la page « une
  autre version est installée » —, un texte n'y lit que les variables que le modèle nomme
  (`$ExistingVersionKind`), jamais un registre, la question de l'installateur anglais ne parle
  plus d'arrêter l'appli d'office (« kill »), et la mention au pied des pages, que le modèle recopie telle quelle dans
  les cinq langues, n'y porte que le nom de l'appli et sa licence, sans un mot d'une langue (`copyright` des réglages
  de Windows). Ce que le modèle ne fait pas vit dans les accroches de Pécule
  (`bureau/src-tauri/windows/accroches.nsh`) : le dossier s'écrit sans accent, comme celui des
  données (MySQL ne lit un chemin que dans les lettres que connaît le système) — « Pecule.org »
  (`WINDOWS_APP_FOLDER`, `src/lib/desktop.ts`), pas le nom des données ; avant de toucher à un fichier,
  l'installateur demande à l'appli ouverte de se fermer (`pecule.exe --quitter`, qui passe par le chemin de l'instance
  unique : l'appli arrête son serveur et sa base comme par son menu, et le second programme ne rend la main que le
  verrou rendu), ne l'arrête d'office qu'à défaut, puis attend que Node et MySQL aient rendu leurs fichiers ; et la
  version en place est retirée par son propre désinstallateur (en mode « mise à jour », qui garde les raccourcis)
  avant que la nouvelle soit posée — le modèle écrirait par-dessus et laisserait ce qui ne sert plus. **L'appli a
  quitté le dossier de ses premières versions** : de la 1.111.0 à la 1.111.4 elle s'installait dans
  `%LOCALAPPDATA%\Pecule` (`WINDOWS_LEFT_FOLDER`), où un autre logiciel du même nom range ses données — un compte
  peut porter les deux. Plus rien ne s'y installe : la fenêtre de l'installateur propose le nouveau dossier
  (`PeculeDossier`), une installation sans fenêtre que le registre y ramenait va dans le nouveau, et la version de
  Pécule qui s'y trouve est retirée par son propre désinstallateur, en mode « mise à jour »
  (`PECULE_QUITTER_L_ANCIEN_DOSSIER`) — seulement si le désinstallateur que Windows connaît à Pécule est celui de ce
  dossier, et qu'il y est : rien d'autre n'y est lancé. De ce dossier, l'accroche ne retire ensuite que ce
  désinstallateur, puis le dossier lui-même s'il est vide — jamais un fichier qu'un autre y range, jamais un dossier
  entier. Ce qui désignait l'appli là-bas la suit une fois la nouvelle posée (`PECULE_FAIRE_SUIVRE`) : ses raccourcis
  du menu Démarrer et du bureau, qu'une mise à jour ne refait pas, ceux que la personne a épinglés à la barre des
  tâches, que le modèle ne refait jamais — relus par la macro du modèle, corrigés seulement s'ils lancent le
  programme de ce dossier, sans rien perdre de ce qu'ils portent (l'identifiant de l'appli) —, et sa commande
  d'ouverture de session, dont seul le programme change. La liste de raccourcis de la barre des tâches, dont chaque
  tâche lançait le programme de là-bas, part avec la version retirée : l'appli la redonne en s'ouvrant. Une version
  en place qui ne se laisse pas retirer est remplacée sur place, cette fois encore, et le déménagement se refera à
  la version suivante. Les données du foyer ne bougent pas. Désinstallée
  pour de bon, l'appli retire du centre de notifications ce qu'elle y a laissé (`pecule.exe --oublier-notifications`,
  appelé par le désinstallateur avant qu'il retire ses fichiers) : Windows garde les notifications d'une appli partie,
  et leur clic, une adresse que plus rien n'ouvre, ne mènerait nulle part ; une mise à jour les laisse. « Pour de
  bon » (`PECULE_POUR_DE_BON`) : pas pendant une mise à jour, ni quand l'installateur d'une autre version lance ce
  désinstallateur sur place, avec ses fenêtres, pour la poser dans l'instant — ce que fait d'office la page « une
  autre version est installée » du modèle, sans « /UPDATE », pour qui a téléchargé un installateur et le lance :
  l'appli y garde ses notifications et son inscription à l'ouverture de session, un réglage de la personne ne se
  perd pas en chemin ; lancé par la personne, ou sur place sans fenêtre par un outil, il désinstalle. Sitôt finie
  une accroche d'avant — avant d'installer, avant de désinstaller —, le modèle demande à Windows si le programme de
  l'appli tourne encore, et s'arrête — ou demande de la fermer — dès qu'il y trouve quelqu'un : ces deux accroches
  retirent donc d'abord elles-mêmes ce programme, l'appli une fois fermée (`PECULE_SANS_PROGRAMME` : le modèle
  allait le retirer ou le remplacer, et un fichier retiré n'est tenu par personne), puis, s'il ne s'est pas laissé
  retirer, attendent que Windows n'y compte plus personne, six fois de suite (`PECULE_LIBRE`) — un lancement
  à peine fini y figure encore un instant, et l'inventaire des programmes de Windows (`InventorySvc`) ouvre ce fichier
  par rafales dans les secondes qui suivent une installation ; pour la même raison, l'appli n'est dite ouverte que
  d'un programme tenu sans interruption (`PECULE_OUVERTE`). Une fois l'appli posée, l'installation note la langue de
  l'installateur dans le registre, là où son désinstallateur la relit (`NSIS_HOOK_POSTINSTALL`) : l'installateur ne
  pose pas la question de la langue, NSIS ne note la sienne qu'en quittant la page des fichiers — pas sans fenêtre
  (« /S ») —, et le désinstallateur, lancé ensuite par ses fenêtres, la demandait d'abord dans une boîte en anglais
  (« Installer Language »). Rien, dans l'installateur ni dans le désinstallateur, ne touche aux données du foyer
  (`%APPDATA%\Pecule`) : elles ne s'effacent que depuis l'appli. Une mise à jour y est l'installateur de la nouvelle
  version : l'appli le télécharge, vérifie sa signature, le lance et s'en va aussitôt — c'est lui qui la rouvre, avec
  les arguments qu'elle avait. Les notifications y passent par le centre de notifications de Windows
  (`notifications.rs`, module `systeme` de Windows), sous l'identifiant de l'appli — celui que l'installateur donne à
  son raccourci du menu Démarrer : c'est par lui que Windows sait de qui vient une notification, et une appli qui n'a
  pas été installée n'en affiche pas (« indisponibles »). Le programme déclare ce même identifiant à Windows avant
  d'ouvrir sa première fenêtre (`declarer_l_appli`, `main.rs` : `SetCurrentProcessExplicitAppUserModelID`) — la
  bibliothèque ne le fait pas, et Windows en déduirait un du chemin du programme, sans rapport avec celui du
  raccourci : lancée autrement que par ce raccourci (avec la session, par l'installateur d'une mise à jour, par une
  adresse « pecule://… »), la fenêtre aurait son propre bouton dans la barre des tâches, à côté de l'icône épinglée.
  Elle se sait installée parce que Windows la range, sous cet
  identifiant, parmi les applis de l'ordinateur (`en_paquet` : le dossier des applis, celui du menu Démarrer) — pas
  d'après le réglage de ses notifications : relevé le 05/12/2026, Windows Server n'en tient pour aucune appli
  (« Element not found ») et garde pourtant ce qu'on lui remet ; pour une appli qu'il connaît, un réglage absent vaut
  donc « permises », et le journal de la coque le note. Windows ne pose pas de question : elles sont permises tant
  qu'on ne les a pas coupées dans ses paramètres, où l'écran renvoie alors. Le clic ne revient pas à l'appli elle-même
  mais par une adresse à son schéma (« pecule://ouvrir?vers=…&mot=… »), que Windows ouvre comme le retour d'une
  connexion — en lançant un second programme, qui la remet à la fenêtre ouverte. N'importe quel site pouvant écrire
  une telle adresse, celle d'une notification porte un mot tiré à ce lancement, gardé en mémoire : sans lui, ou vers
  autre chose qu'un chemin de Pécule, la fenêtre revient devant et ne change pas d'écran (`clic`). Ce que la
  notification dit est écrit pour Windows par une règle pure (`toast` : signes réservés, caractères que XML refuse),
  essayée sur Mac. Fermer la fenêtre y quittant l'appli, les notifications n'arrivent que fenêtre ouverte, et l'écran
  le dit.

Fabrication : `node bureau/fabriquer.mjs` télécharge les pièces et contrôle leur empreinte, y joint l'archive de la
version (`scripts/paquet.mjs`), compile la coque, signe l'appli sans certificat et écrit `Pecule-mac.zip`,
`Pecule-mac.app.tar.gz` et `pecule-mac.sh` — sous Windows, l'installateur `Pecule-windows-setup.exe` et son
empreinte (`SHA256SUMS-windows`) ; `--signer`, seule étape à voir la clé, signe ce que l'appli télécharge pour se
mettre à jour — l'archive du Mac, l'installateur de Windows, ou les deux si le dossier les réunit — et écrit pour
chacun ce qu'elle lit pour le savoir (`pecule-mac.json`, `pecule-windows.json` ; `tauri-plugin-updater` ; `depuis`
y dit la version palier).

Essais, tous rejouables sans personne devant l'écran (`bureau/essais/`) : `cycle.mjs` (le superviseur : création,
arrêts, plantages, deux lancements, port pris ou usurpé), `parcours.mjs` (le premier usage, dans WebKit),
`fenetre.mjs` (l'appli fabriquée, dans sa vraie fenêtre — lancée avec `--recette <socket>`, la coque exécute ce
qu'on lui envoie, note ce qu'elle aurait ouvert au-dehors et n'installe aucune mise à jour : la version qu'elle
trouve est notée, l'appli essayée n'est pas remplacée ; les quatorze écrans de réglages s'y ouvrent, une question y
est posée par une feuille de Pécule), `maj.mjs` (une mise à jour de bout en bout : lui seul demande à la coque
d'installer, par `PECULE_RECETTE_MAJ=installer`, depuis une adresse de la machine) et
`mcp.mjs` (un assistant de l'ordinateur qui se branche au serveur MCP : métadonnées, accord dans le navigateur,
jetons, appels d'outils, accès retiré) et `enligne.mjs` (l'appli ouverte sur un Pécule en ligne). Le flux « Appli de
bureau » joue `cycle.mjs`, `fenetre.mjs` et `enligne.mjs` sur une machine Mac avant toute publication. Cette
machine ne vient pas toujours : quand GitHub n'en a aucune à donner en un quart d'heure, il annule la tâche sans en
avoir joué une étape, et le flux refait alors sa demande de lui-même, deux fois au plus — trois tâches (« mac »,
« mac (reprise 1) », « mac (reprise 2) ») aux mêmes étapes, écrites une fois ; une reprise ne part que derrière une
demande qui n'a rien joué (`partie`, dite par la première étape), jamais derrière un essai en échec. Le flux rend
à celui qui l'appelle `partie` — une de ses demandes a eu sa machine — et `appli` : vrai seulement si une de ces
demandes a remis l'appli, tous ses essais passés. Appelé pour une version, il ne fait qu'une demande (`seule`) :
c'est le flux « Publication » qui la refait, un appel par demande (« Versions et mises à jour », plus bas).

Sous Windows, les pièces sont celles de `win32-x64` dans `bureau/pieces.json`, dépliées par le `tar` de Windows,
puis contrôlées — la fabrication lit dans les programmes de MySQL ce qu'ils chargent (`peImports`,
`src/lib/pe-file.ts`, ce qu'`otool -L` dit sur Mac) : rien ne manque à côté d'eux, et ils n'attendent de Microsoft
que `VC_RUNTIME`. Le flux « Appli de bureau (Windows) », lancé par une branche `bureau/…` à côté de celui du Mac,
a deux tâches, jouées en même temps, chacune sur sa machine Windows de GitHub et chacune avec son bilan. « socle »
joue ce qui ne demande pas la coque livrée : `pnpm test`, cette préparation, `cycle.mjs`, `parcours.mjs` et
`mcp.mjs` (dans Edge, le moteur de la fenêtre), puis les essais de la coque (`cargo test`, et celui de la
corbeille, pour de vrai). « appli » refait la préparation sur sa machine, fabrique la coque et son installateur
tels qu'ils seraient livrés, joue sur eux, puis remet l'installateur — celui qu'elle a fabriqué et essayé : rien ne
passe d'une machine à l'autre, et aucune des deux tâches n'attend l'autre. Une seule tâche jouait tout à la suite
jusqu'à la 1.116.1, de trente-quatre à quarante-quatre minutes durant selon la machine reçue : c'était la plus
longue attente d'une version, et ce que le socle joue — sept à dix minutes d'essais — ne la retarde plus. Sur la coque et
l'installateur, « appli » joue : dans sa vraie fenêtre,
`fenetre.mjs` (sur les pièces préparées, `--ressources`) et `enligne.mjs` en entier — avec ce qui est propre à
Windows : le second lancement, le retour du navigateur remis par lui, l'icône de la barre des tâches, la fenêtre
fermée qui quitte, la demande de fermeture de l'installateur, le clic d'une notification rejoué par un second
lancement — ; `installateur.mjs` (l'installateur pour de vrai, dans le compte de la machine : installer sans fenêtre,
ouvrir l'appli installée sur ses pièces et y créer un foyer, une adresse « pecule://… » ouverte par Windows, de vraies
notifications — ce que Windows en garde, et leur clic ouvert par lui —, réinstaller par-dessus l'appli ouverte,
désinstaller — l'appli se ferme d'elle-même, les données du foyer restent) ; `pages.mjs`, le même installateur joué
avec ses fenêtres — chaque page décrite, gardée en image et passée par son bouton par défaut (`lib/pages.ps1`, qui
reconnaît les fenêtres de l'installateur à leur programme : une boîte qui ne porte pas le nom de l'appli doit se
voir) : installer, réinstaller par-dessus l'appli ouverte (la question posée, dans les mots du dépôt), désinstaller
case cochée (ce qu'elle dit, ce qu'elle retire), puis installer sans fenêtre et désinstaller aussitôt par les fenêtres
— là où le désinstallateur demandait sa langue et s'arrêtait sur l'inventaire de Windows —, enfin, avec l'ancienne
version de l'essai des mises à jour, la mise à niveau à la main : la nouvelle posée par ses fenêtres sur l'ancienne,
qui reste inscrite à l'ouverture de session ; `maj.mjs`, qui y
installe une ancienne version et la fait passer à la nouvelle par son installateur ; et `demenagement.mjs`, qui part
de ce que les gens ont — la dernière version publiée dans l'ancien dossier, par son installateur pris à l'adresse de
sa version et contrôlé par son empreinte (`WINDOWS_LAST_IN_LEFT_FOLDER`), posée à côté de fichiers qui ne sont pas à
elle, relus à l'octet près après chaque geste — et joue chaque chemin par lequel la nouvelle arrive : sans fenêtre ;
sans fenêtre, quand il ne reste de Pécule que le chemin de l'ancien dossier au registre ; par ses fenêtres (sa page
du dossier propose le nouveau : `lib/pages.ps1` lit un champ de saisie par le message que Windows réserve à cela) ;
comme l'appli se met à jour d'elle-même, ouverte sur un foyer ; puis le retour, l'installateur publié relancé sur la
nouvelle. À chaque fois l'appli est dans le nouveau dossier, l'ancien ne garde que les fichiers du voisin, les
raccourcis — ceux de la barre des tâches compris —, « pecule:// » et l'ouverture de session la suivent, et un
raccourci qui lance autre chose ne change pas d'un octet. Ces quatre essais installent : ils
ne se jouent que sur une machine jetable, à qui on le dit (`--machine-jetable`), refusent un compte qui porte déjà
Pécule ou ses données (`peculeFound`, `lib/systeme.mjs`) et retirent ce qu'ils ont posé. L'essai des mises à jour n'a
pas la clé de Pécule : `maj.mjs --fabriquer` tire une clé pour lui, signe avec elle une copie de l'installateur
fabriqué, détruit sa moitié privée, et compile l'ancienne version (0.9.0) avec sa moitié publique et l'adresse de la
machine — ce qui remplace le programme de `target/release` : ce qui s'essaie sur lui passe avant. Les essais lisent le
système par `bureau/essais/lib/systeme.mjs` (processus, ports, droits d'un dossier, canal de la base, et ce qu'un
installateur laisse dans le compte), les mêmes contrôles sur Mac et sous Windows, et attendent la coque par
`socketOpen` (`lib/coque.mjs`) : le premier lancement d'un programme tout juste compilé peut y prendre plus de vingt
secondes. Le flux « Publication » l'appelle à côté de celui du Mac (`publication: true` : ses étapes y sont souples,
comme sur une branche de contrôle, pour que le bilan de chaque tâche les dise toutes — et c'est la dernière étape
de chacune qui la fait échouer si l'une n'est pas passée ; un test tient que toute étape souple est comptée au
bilan de sa tâche). L'appli pour Windows retient une version, comme celle du Mac : la signature —
la même tâche et la même clé pour l'archive du Mac, pour l'installateur de Windows et pour le fichier de Linux —
attend les trois applis, la version attend la signature, et rien de la publication n'est écrit « si l'appli pour
Windows est là », ni « si l'appli pour Linux est là ». Les guides renvoient au fichier de la dernière version et
l'appli y lit ses mises à jour : ces adresses ont ainsi toujours quelque chose au bout. Sur une branche de
contrôle, `etiquette.mjs --controle` attend les trois flux — Mac, Windows, Linux — et lit le bilan de chacun,
tâche par tâche pour Windows et pour Linux (`jobsBilan`, `src/lib/release-queue.ts`) : un bilan où tout passe n'y
suffit pas, il faut aussi que le flux soit passé — une tâche restée sans machine n'écrit rien.

Sous Linux, l'appli est un seul fichier — une AppImage, plus bas —, publié avec chaque version : son flux
(`bureau-linux.yml`) le fabrique dans le conteneur du plus ancien système visé, l'essaie sur les deux suivants, et retient la
version comme ceux du Mac et de Windows (« Publication », plus haut : la signature attend les trois applis). Les
pièces sont celles de
`linux-x64` dans `bureau/pieces.json` : le Node et le MySQL que leurs éditeurs publient pour tout Linux (MySQL :
l'archive « minimal », faite pour la glibc 2.28). Un programme de Linux cherche ses bibliothèques là où il le dit
lui-même (son RUNPATH) puis dans le système : la fabrication ne s'en remet ni à l'un ni à l'autre sans les lire.
Elle lit les programmes dans leurs fichiers (`elfNeeds`, `src/lib/elf-file.ts`, le pendant de `pe-file.ts`) : du
dossier où `mysqld` cherche les siennes (`bibliotheques` : `lib/private`, cent dix-huit fichiers), elle ne garde
que celles qu'il charge, de proche en proche (`elfLoaded` : soixante-huit) ; les deux qu'il attend du système —
`libaio.so.1` et `libnuma.so.1`, que toute distribution n'installe pas et que les plus récentes ne proposent plus
toutes sous ce nom (`libaio.so.1t64` depuis Ubuntu 24.04 et Debian 13) — sont prises dans les paquets de
Debian 12, épinglés par leur empreinte comme les autres pièces (`jointes`), lus sans outil de Debian (`debData`,
`src/lib/deb-file.ts`) et posées telles quelles parmi celles de MySQL, avec leur notice (`mysql/licences/`) ;
`LICENCES.txt` les nomme, avec leur licence (LGPL 2.1, dont MySQL porte déjà le texte) et l'adresse de leurs
sources. Ces deux adresses vivent tant que Debian garde la 12 sur ses miroirs ; le jour où elle les quitte, le même
fichier — la même empreinte — se prend dans ses archives (`archive.debian.org`, `snapshot.debian.org`). Puis elle
contrôle tout ce qu'elle a préparé (`looseNeeds`) : aucun programme ne cherche hors de l'appli
autre chose que le socle de Linux (`isLinuxBase` : la bibliothèque C et ce qui l'accompagne), tous sont faits pour
le processeur de la machine, et aucun n'exige une glibc plus récente que le plancher des pièces (`LINUX_GLIBC`,
`src/lib/desktop.ts` : 2.35, celle d'Ubuntu 22.04 ; les pièces demandent la 2.33). Un programme qui tourne sur la
machine qui fabrique ne prouve rien de tout cela pour une autre. `fabriquer.mjs` s'y arrête à `--preparer`.
Le superviseur est celui du Mac, à ceci près : ce qu'il demande d'un processus — sa ligne de commande, l'instant de
son lancement, par quoi il reconnaît son verrou — se lit dans `/proc` (`parseLinuxProcess`, `src/lib/desktop.ts`),
pas par « ps », qui manque sur plus d'une machine ; l'instant est celui du noyau (des tics depuis le démarrage,
avec le numéro de ce démarrage), qui ne bouge pas quand l'horloge est remise à l'heure. Les essais lisent `/proc`
de même (`lib/systeme.mjs` ; `procListeners`, `src/lib/proc-net.ts` : qui écoute sur un port, quels ports tient un
processus), et une lecture impossible y est une erreur — sans « lsof », le contrôle « la base n'a aucun port »
passait sans avoir rien regardé. Le flux « Appli de bureau (Linux) » (`bureau-linux.yml`, machine `ubuntu-24.04` :
la plus ancienne que GitHub garde après le retrait d'`ubuntu-22.04`, le 17/04/2027), lancé par une branche
`bureau/…` à côté des deux autres, joue cette préparation, `cycle.mjs` sur la machine, puis `distributions.mjs` —
le même cycle de vie dans un conteneur nu de chaque distribution visée (Ubuntu 22.04, 24.04 et 26.04, Debian 12 et
13, Fedora, openSUSE Tumbleweed, Arch), sous un compte ordinaire, avec le Node de l'appli, sans réseau et sans
rien y installer : c'est là que se verrait une bibliothèque que la machine de GitHub, qui porte bien plus qu'un
système neuf, prêtait par chance —, `parcours.mjs` et `mcp.mjs` dans le WebKit de Playwright, les essais de la
coque (`cargo test` ; puis les deux mis de côté ailleurs, la corbeille et l'inscription dans un compte à l'essai),
puis la coque compilée et `fenetre.mjs` dans sa vraie fenêtre, sous un écran virtuel (Xvfb,
un gestionnaire de fenêtres, un bus de session) — avec un micro et une sortie de son virtuels pour le mode vocal
(`--micro`) —, `enligne.mjs`, la même fenêtre ouverte sur un Pécule en ligne, `fenetre.mjs` une seconde fois
sous Wayland, dans le compositeur de GNOME sans écran ni serveur X11 (`bureau/essais/lib/wayland.sh`), et son menu
une troisième fois, sous Wayland avec un clavier français, dans le compositeur de KDE (`COMPOSITEUR=kwin CLAVIER=fr`,
`--clavier-francais` : le seul passage où un chiffre s'écrit avec « Maj »). C'est sa
première tâche, « socle ». Deux autres suivent, à côté d'elle : « AppImage » fabrique le fichier, et « essai » le
joue sur deux machines (plus bas). Les étapes sont souples sur une branche de contrôle et chaque tâche finit par son
bilan, comme sous Windows — `etiquette.mjs --controle` les lit toutes (`jobsBilan`, `src/lib/release-queue.ts` : la
dernière ligne de bilan de chaque tâche, une étape nommée par sa tâche). Pour une version, c'est le flux de
publication qui l'appelle (`publication: true`) : ses étapes y restent souples, et le bilan de chaque tâche la fait
échouer si l'une n'est pas passée — l'appli pour Linux retient une version, comme les deux autres.

L'appli pour Linux se donne en un fichier, une AppImage (`Pecule-linux-x86_64.AppImage`) : un lanceur — ses
944 632 premiers octets —, puis le dossier de l'appli en une image compressée, que le lanceur monte dans un dossier
temporaire avant d'y lancer la coque. `buildLinux` (`bureau/fabriquer.mjs`) la fabrique sur Ubuntu 22.04 — dans le
flux, un conteneur `ubuntu:22.04` sur une machine de GitHub : c'est le plancher de l'appli (`LINUX_GLIBC`), et les
bibliothèques de la fenêtre, prises là, n'exigent rien de plus récent. La fabrication en est celle de l'outil de
Tauri, tenue de près. Ses outils sont épinglés par leur empreinte (`bureau/outils.json` : le lanceur du projet
AppImage, `AppRun`, `linuxdeploy`) et posés dans un cache fait pour elle (`XDG_CACHE_HOME`), sous le nom que l'outil
de Tauri leur donne : il ne télécharge que ce qu'il n'y trouve pas, et la fabrication s'arrête s'il y a ajouté autre
chose que le greffon de ses propres adresses, dont Pécule ne se sert pas. Le greffon par lequel `linuxdeploy`
écrirait le fichier y est une marque : l'outil ne rend que le dossier de l'appli. De GStreamer, il ne voit que les
vingt-sept greffons gardés (`APPIMAGE_GSTREAMER`, recopiés dans un dossier à part : `GSTREAMER_PLUGINS_DIR`). La
fabrication retire d'abord ce que l'outil a rangé là et dont l'appli ne se sert pas (`APPIMAGE_UNUSED`) : la
bibliothèque des indicateurs, qu'il pose dès que la coque prend l'option « tray-icon » — l'icône de Pécule est un
objet du bus de session, la coque ne la charge pas —, avec ce qu'elle seule demandait (`leavesWith`,
`src/lib/elf-file.ts` : cinq bibliothèques le 10/12/2026), les notices de leurs paquets, et les descriptions
d'introspection que le greffon GTK recopie d'un bloc (quarante fichiers, que rien dans l'appli ne lit). Elle pose
alors les pièces — Node, MySQL, Pécule, leurs licences — dans `usr/lib/pecule`, après le passage de
l'outil, qui récrit dans tout programme qu'il traite où chercher ses bibliothèques ; lit chaque programme de la
fenêtre (`elfNeeds`) et les dossiers que le lanceur donne au chargeur (`launcherLibDirs`, lus dans `AppRun`), et
s'arrête si ce qui est demandé hors de l'AppImage n'est pas exactement `LINUX_SYSTEM_LIBS` (`systemNeeds` : dix-huit
bibliothèques — ce qui dessine, les polices, le son, X11 —, que l'outil laisse au système d'après la liste du projet
AppImage), si un programme exige plus que `LINUX_GLIBC`, si l'AppImage porte une copie de ce qui dessine à l'écran
(`LINUX_GRAPHICS`), ou si la bibliothèque de WebKit ne cherche pas ses programmes là où ils sont ; rend chaque
fichier de la fenêtre au paquet d'Ubuntu qui l'a posé (`dpkg-query` ; `appImageNotice` : 294 fichiers, 148 paquets
le 09/12/2026), pose la notice de chacun dans l'AppImage — l'outil n'en avait posé qu'une partie — et les nomme à la
suite de `LICENCES.txt`, avec le lanceur et `AppRun`, leur licence et l'adresse de leurs sources ; ouvre tout à la
lecture — le fichier se monte sous le compte de la personne, tel qu'il est écrit ; écrit le fichier (le lanceur,
puis `mksquashfs`) ; et le relit tel qu'il est écrit (`--appimage-offset`, `unsquashfs` : les pièces qu'on en
ressort sont celles qui y sont entrées, à l'octet et au droit près). `publishLinux` le pose dans `dist/bureau` avec
son empreinte (`SHA256SUMS-linux`) ; `--signer` le signe pour les mises à jour et écrit ce qui l'annonce
(`pecule-linux.json`, `UPDATES`) — par la clé du projet dans la tâche « signature » de la publication, par une
clé tirée pour lui dans l'essai des mises à jour. Le 09/12/2026 : 164 Mo, 531 Mo une fois monté,
WebKitGTK 2.50 et GStreamer 1.20, ceux d'Ubuntu 22.04.

Dans l'AppImage, la coque sait ce qui n'est fait que pour elle (`bureau/src-tauri/src/appimage.rs`). Le lanceur et
ses accroches règlent l'environnement sur les fichiers de l'AppImage — ses bibliothèques devant celles du système,
GTK, GIO, GStreamer — et lancent la coque depuis son dossier, où WebKit cherche ses programmes par un chemin
relatif : la coque ne le quitte pas. Ce qu'elle lance hors d'elle reçoit l'environnement d'avant l'AppImage
(`environnement`, règle pure `dehors`, sur des octets : ce que l'AppImage a posé pour elle s'en va, ses dossiers
sortent des listes, le reste est rendu tel quel) : le superviseur, donc Node et MySQL — qui chargeraient sinon les
bibliothèques de la fenêtre avant les leurs —, et ce qui s'ouvre dans une autre appli, par GIO et depuis le dossier
du compte (`ouvrir`). Avant tout fil d'exécution, `relancer_au_besoin` relance le fichier sous un nom sûr quand le
chemin où il est monté n'est pas de l'Unicode (`lisible` : le lanceur nomme ce dossier d'après les six premiers
octets du nom du fichier, et « Mon Pécule.AppImage » y coupe son « é » en deux — Node ne lisait plus le chemin du
superviseur) : le programme est remplacé sur place, avec l'environnement d'avant, sans rien tenir du premier
montage ; puis `preparer` retire le thème que l'accroche de GTK impose et donne à GStreamer un registre à lui, dans
le cache du compte. Avant sa première fenêtre, la coque contrôle que le système ouvre les bibliothèques graphiques
que WebKitGTK chargera de lui-même (`GRAPHIQUES`, `s_ouvre`) : sinon elle dit ce qui manque et quels paquets le
fournissent (`graphicsMissing`, `annoncer`), et s'arrête sans rien lancer (`SANS_GRAPHIQUE`).

Un fichier qu'on lance ne se fait pas connaître du bureau : lancée depuis son AppImage, la coque s'inscrit
elle-même dans le compte et tient cette inscription à jour (`bureau/src-tauri/src/inscription.rs`). `tenir`, appelé
au démarrage hors du fil de la fenêtre, écrit l'entrée `applications/pecule.desktop` du dossier des données du
compte — celle que l'AppImage porte (`Vue::modele` : la seule de `usr/share/applications`), dont `Exec`, `TryExec`
et la marque `X-Pecule-AppImage` nomment le fichier (`entree`, `commande`, `argument` : sans guillemets quand rien
ne les exige, par « env » quand le chemin porte un « % ») —, recopie ses icônes (`icons/hicolor/…/apps/pecule.png`)
et donne à GIO l'appli du schéma « pecule:// » si personne ne la tient (`inscrire` : l'entrée lue dans son fichier
par `g_desktop_app_info_new_from_filename`, puis `set_as_default_for_type`). Rien de ce qui est déjà là n'est
récrit (`poser`, qui écrit d'une pièce). `situation` dit où en est le compte : « oui », « non », ou rien à régler
— hors d'une AppImage, devant une entrée du même nom sans la marque, ou devant une entrée voisine qui lance déjà
ce fichier. La coque l'écrit sur chaque page de Pécule (`dire_a`, `data-pecule-inscription`), l'écran en fait un
interrupteur (`useShellMenuEntry`, Réglages → Cet appareil), dont le geste revient par `shellAction("inscription")`
(`demander` : inscrire ou `desinscrire`, puis la page apprend ce que le compte porte) ; le choix est la clé
`inscription` de `fenetre.json`. « --desinscrire » (`retirer`, avant toute fenêtre, jamais d'un lancement par
adresse) retire l'entrée, les icônes, l'association si c'est la sienne et le registre de GStreamer du cache, garde
le choix et ne touche pas aux données. En recette rien n'est écrit (`jouee`), sauf demandé par l'essai
(`PECULE_INSCRIPTION_REELLE`) dans un compte à lui ; `{ "inscription": true }` rend ce que la coque lit du compte.

Une mise à jour, sous Linux, est le fichier de la nouvelle version, mis à la place de celui d'où l'appli tourne
(`mise_a_jour`, `main.rs` ; `appimage.rs`). `fichier` dit ce fichier, une fois pour toutes : la coque a été lancée
par le lanceur (`montee`), son dossier est un point de montage FUSE (`de_la_table` lit « /proc/self/mountinfo »,
`monte_par_fuse` y cherche le dossier), et `APPIMAGE` nomme un fichier — l'inscription s'en sert aussi. Une
version trouvée, `remplacable` contrôle avant toute question que ce fichier est encore à sa place et que le compte
écrit dans son dossier (un fichier voisin créé, puis retiré) ; sinon l'appli dit comment prendre la version
(`updateByHand`) et s'en tient là. L'accord donné, la base arrêtée, la bibliothèque télécharge et vérifie la
signature (`download`) ; `remplacer` refuse ce qui n'est pas une AppImage (`est_une_appimage` : l'en-tête d'un
programme de Linux, et la marque du lanceur), écrit le fichier à côté de l'ancien (`voisin`), lui donne ses droits,
le fait écrire sur le disque, puis le renomme à sa place. `rouvrir_en_quittant` retient qu'il faut se rouvrir, et
c'est au dernier instant de l'appli (`RunEvent::Exit`, une fois ce que la bibliothèque tient rendu) que `rouvrir`
remplace le programme par le nouveau fichier (`relancer`) : l'environnement d'avant l'AppImage, les arguments que
garde `instance::a_garder`, et tout ce que le programme tenait d'ouvert fermé au passage — sans quoi l'ancien
fichier resterait monté sous la nouvelle appli. Un téléchargement ou une pose qui échoue laisse l'appli en place,
qui relance sa base et le dit (`updateFailed`).

`bureau/essais/appimage.mjs` joue ce qui tient au fichier, sur une machine qui n'a rien installé pour lui : son
empreinte et son lanceur ; lancé tel quel, jusqu'à la première page de Pécule ; renommé « Pé cule.AppImage », puis
« Mon Pécule.AppImage » ; déplié (`--appimage-extract`) et lancé par son « AppRun ». À chaque lancement il lit dans
« /proc » d'où tourne l'appli, dans quel dossier, ce que tient chacun de ses programmes, et qu'elle ne laisse en
quittant ni programme ni dossier monté. Puis ce que le fichier inscrit dans le compte, dans un compte à l'essai
(ses dossiers « XDG_… » sous celui de l'essai ; `--inscription` joue ce temps seul) : inscrit au premier lancement,
lu de dehors par « gio », une adresse « pecule://… » ouverte par `gio open` et remise à l'appli ouverte,
l'interrupteur des réglages, le fichier déplacé, l'entrée qui n'est pas à elle, « --desinscrire ».
`--sans-graphique` joue l'arrêt expliqué. `fenetre.mjs` et `enligne.mjs`
prennent le fichier par `--appli` : la recette y contrôle en plus l'environnement que reçoit le superviseur, et que
le GStreamer chargé par la fenêtre est celui de l'AppImage. Dans le flux, la tâche « essai » les joue sur
`ubuntu-24.04` et `ubuntu-26.04` — l'AppImage, remise par la tâche qui l'a fabriquée, contrôlée
contre son empreinte ; le système où elle est fabriquée, Ubuntu 22.04, a eu sa machine parmi elles jusqu'à la
1.115.2 (celle de GitHub s'en va le 17/04/2027, et chaque machine de plus est une demande qui peut retenir une
version) : il reste gardé par la fabrication dans son conteneur, par le plancher `LINUX_GLIBC` et par le conteneur
nu du socle, mais la fenêtre n'y est plus ouverte à chaque version — : d'abord sans de quoi dessiner, ce qu'aucune de ces machines ne porte d'origine, puis, les
bibliothèques graphiques installées, l'essai du fichier et la recette sous Xvfb ; et sur 24.04, l'essai en ligne et
la recette sous Wayland. Sur 24.04, les greffons de GStreamer du système sont posés exprès à côté de ceux de l'appli,
avec les bibliothèques graphiques et pas avant : leurs paquets amènent de quoi dessiner à l'écran.
`bureau/essais/maj.mjs` joue la mise à jour sur deux AppImage — l'ancienne, compilée en 0.9.0, qui ne croit que la
clé de l'essai et cherche sa version sur la machine ; la nouvelle, le fichier fabriqué, signé par cette clé
(`--fabriquer`, dans la tâche « AppImage ») : la page des versions absente, en panne, à palier, le fichier abîmé ;
les trois cas où l'appli ne peut pas remplacer son fichier ; puis la mise à jour, lue dans « /proc » — le même
numéro de programme, depuis le nouveau fichier, monté ailleurs ; l'ancien montage parti ; les droits repris.

La fenêtre de Linux est celle de WebKitGTK, dans une fenêtre de GTK. Ce que la coque y fait hors de la bibliothèque
est dans `bureau/src-tauri/src/linux.rs` ; les règles, elles, sont celles de Windows, dans `menus.rs`, ouvertes à
Linux (`cfg(any(windows, target_os = "linux", test))`). La barre de menus est dans la fenêtre, décrite par
`menus::barre_de_fenetre`. Elle ne porte aucun raccourci de GTK : la coque écoute les touches de la fenêtre GTK
(`key-press-event`, que GTK annonce à la fenêtre avant ses menus et avant ce qui a le clavier), traduit chacune
dans les codes de touches de la barre (`signe_gdk`, `touche_de_gdk` — le chiffre d'une touche est lu dans le
clavier de GDK, qu'il s'y écrive seul ou avec « Maj ») et joue l'élément par `prise_au_clavier`, ou
`prise_ailleurs` dans la fenêtre d'un document ou de la banque ; ce que la page écoute déjà lui est laissé
(`ECOUTES_PAR_LA_PAGE`). Le raccourci est écrit à droite de l'élément par son libellé (`AccelLabel::set_accel`),
ce qui n'en fait pas un raccourci de GTK. Une fenêtre demandée par la page sans geste, que WebKitGTK retiendrait,
est permise (`sans_geste`) : c'est le chemin de `shellNote`, et la coque refuse ensuite toute fenêtre, comme
ailleurs. Là où le moteur se passe d'accélération graphique — il y renonce de lui-même devant le pilote propriétaire
d'une carte NVIDIA —, le fondu entre deux écrans d'une page arrêtait l'appli : la coque lit la politique
d'accélération du moteur à chaque fenêtre créée et, quand elle vaut « jamais », lui coupe les fonctionnalités du
fondu qu'il nomme et retire l'entrée du fondu au début de chaque document (`sans_fondu`, `couper_au_moteur` ; règle
pure `apparence::est_un_fondu`, script `apparence::SANS_FONDU`) — la page, qui demande si le fondu existe, change
d'écran sans lui ; la recette dit ce que le moteur fait (`acceleree`), et l'essai le joue par le réglage qui y mène
(`fenetre.mjs --sans-acceleration`). Les questions d'une page passent par `dialogues.rs` (le signal `script-dialog`, une fenêtre de question
de GTK). La fenêtre s'annonce au serveur comme les autres (`apparence::annonce`, « X11; Linux x86_64 »). Pour la
recette, `linux.rs` rend la barre telle que GTK la tient, frappe une touche par le chemin que GTK donne aux
siennes (`gtk_main_do_event` : la fenêtre, les menus, la page — sans passer par le clavier de la machine) et dit
où en est le clavier ; l'image d'une page est celle que WebKitGTK rend (`snapshot`). L'écran lit son système dans
cette annonce (`shellSystem`, `src/lib/desktop.ts`) et prend les mots d'une fenêtre qui porte sa barre de menus
(`barInWindow`). « Ctrl » et la molette changent la taille de l'affichage par la coque, qui lit la molette à la vue
de WebKitGTK avant la page (`linux::molette`, règle pure `apparence::molette` : un cran, un palier) — la page n'en
reçoit rien et ne défile pas. La taille et la place de la fenêtre se gardent d'une ouverture à l'autre comme
ailleurs, à ceci près que celles d'ouverture ne se notent qu'une fois la fenêtre posée par le bureau
(`linux::ouverture`). « Effacer ce Pécule… » met le dossier à la corbeille que les bureaux partagent, par GIO
(`lieu::jeter`), et sa question le dit sans nommer de système (`eraseAskLinux`). Le menu du clic droit ne garde
que ce qui touche au texte (`linux::clic_droit`, `menus::clic_droit_gtk`) ; les boutons du pouce d'une souris sont
joués par WebKitGTK lui-même. L'allure claire ou sombre est celle de Windows, par les mêmes règles (`regler_l_allure`)
: c'est le sombre que GTK préfère pour l'appli — la barre de menus le prend, la vue l'annonce à sa page. La coque
redonne son thème à ses fenêtres quand la bibliothèque, qui suit le bureau, leur donne le sien (`tenir_l_allure`), et
une fenêtre claire prend le jumeau clair d'un thème sombre par son nom (`linux::theme_de_gtk`,
`apparence::theme_clair`). « Imprimer… » passe par l'opération d'impression de WebKitGTK (`impression.rs`) : le
dialogue de GTK, pendant lequel la coque redit à la page de garder l'allure du papier — l'impression n'y commence
qu'une fois le dialogue validé — ; pour un essai, l'imprimante « fichier » de GTK, sans dialogue, ou le vrai dialogue
que la coque referme elle-même. L'icône du logo choisi est donnée à la fenêtre, en plusieurs tailles (`linux::icone`),
et l'écran en parle comme de l'icône de la fenêtre (`shellOnLinux()`). Le micro du mode vocal est accordé à la page de
Pécule comme ailleurs, et refusé aux autres fenêtres ; ce que le moteur enregistre, lui, dépend du GStreamer de
l'ordinateur — WebM et Ogg à partir de la 1.24.9, rien d'écrit en dessous, où seul « audio/mp4 » est annoncé (relevé le
09/12/2026 sur Debian 12 et sur Ubuntu 24.04). Le mode vocal ne s'y fie donc pas, sur aucun appareil : la première
phrase d'une conversation est enregistrée par le moteur et par la page elle-même (`tapeOn`, `src/client/voice.ts` ;
`wavOf`, `src/lib/voice.ts` : un WAV de 16 kHz), celui qui a écrit est gardé pour la suite (`recordedBy`), et si
personne n'a rien écrit la conversation s'arrête en le disant (`unrecorded`). Le micro s'y lit voie par voie, jamais par
la somme de ses voies : WebKitGTK les remet au graphe audio une à une, celle qui prend un bloc de retard le garde, et
leur somme s'efface alors par endroits (relevé le 10/12/2026) — le niveau est celui de la voie la plus forte, la phrase
que la page enregistre aussi (`loudest`, `src/lib/voice.ts`). L'essai le joue par un serveur de son à
lui, un micro où il parle et une sortie qu'il écoute (`virtualMic`, `bureau/essais/lib/systeme.mjs`), et contrôle, quand
c'est la page qui enregistre, que son WAV porte le son dit, à son niveau, et qu'une phrase dite sur la seule seconde
voie du micro arrive entière ; il écoute lui-même ce micro le temps de la phrase, pour
dire, devant un son qui manquerait, si c'est le micro ou la fenêtre qui l'a perdu. Dans l'AppImage, c'est toujours la page : son GStreamer,
celui d'Ubuntu 22.04, n'offre aucun format à l'enregistreur du moteur. Les notifications y sont remises au bureau : à
son service du bus de session (« org.freedesktop.Notifications »), par GIO (`notifications.rs`, module `systeme` de
Linux). Elles sont « accordées » dès que ce service a un titulaire ou que le bus sait le lancer, « indisponibles » sinon
— un bureau ne pose pas de question. La notification se règle sur ce que le service annonce (le texte échappé devant un
service qui lit du balisage, le geste de qui la touche seulement s'il sait en rendre), et le numéro qu'il rend est gardé
avec l'écran où elle mène (`Montrees`). Le clic revient par un signal, écouté du seul titulaire du nom du service : il
ne dit qu'un numéro, qui ne mène qu'à l'écran gardé pour lui, une fois ; le jeton d'activation dit avec lui ramène la
fenêtre comme un second lancement, et la notification est retirée du bureau. L'essai joue lui-même ce service, sur une
machine à lui (`bureau/essais/lib/notifications.py`, `notificationService`, `lib/systeme.mjs`), et un autre programme de
la session qui émet le signal du clic à sa place. Les gestes de l'icône, la pastille et l'ouverture avec la session
passent par ce que les bureaux ont en commun : les entrées du compte et un signal du bus (plus haut, avec ce qu'en
font le Mac et Windows). Dans la recette de la fenêtre, rien n'en sort : la coque retient ce qu'elle aurait écrit ou
dit, et joue elle-même le lanceur du bureau. Sur le fichier, dans un compte à l'essai, tout est pour de bon
(`bureau/essais/appimage.mjs`) : l'entrée est lue et un geste lancé par GIO (`desktopEntry`, `lib/entree.py`), et
l'essai tient lui-même le nom du lanceur sur le bus (`desktopLauncher`, `lib/lanceur.py`). « Garder Pécule ouvert,
fenêtre fermée » y existe aussi, par les règles de Windows (`zone.rs`), là où le bureau a un hôte d'icônes : l'icône
est un objet que l'appli publie sur le bus de session (« StatusNotifierItem », par la bibliothèque et son option
`linux-ksni`) et annonce au veilleur du bureau, à qui la coque demande si un hôte s'est inscrit. Le réglage ne se
propose que là, fermer ne cache que là, et la page le réapprend chaque minute ; une fenêtre cachée dont l'hôte manque
à deux relèves de suite revient d'elle-même, et celle que l'ouverture de session ouvre sans la montrer laisse vingt
secondes à l'hôte pour arriver. Dans la recette, l'icône et l'hôte sont joués ; sur une machine à l'essai seul,
l'appli publie la vraie et l'essai tient le veilleur et l'hôte (`iconHost`, `lib/hote.py`). La fenêtre à qui vaut un
geste de la barre de menus — la fermer, la recharger, le plein écran — est la dernière que le bureau a mise devant,
que la coque retient au fil de l'eau (`linux::devant`, règle pure `menus::derniere_devant`) : rien ne la désigne à
l'instant du geste, et une question de la coque se pose sur elle aussi. Ce que l'essai de la
fenêtre ne sait pas encore jouer sous Linux, il le dit lui-même (`notYet`, `LINUX_PENDING`, `fenetre.mjs`), sans le
jouer, et le compte.

## Démarrage

Le port s'ouvre tout de suite ; les migrations suivent, sous verrou (une base vide reçoit le schéma de départ en une
étape, puis le jeu de catégories de départ). `GET /api/health` rend `{ ok, phase }`. Une synchronisation bancaire
planifiée tourne dans le processus quand une source est reliée.

**Premier démarrage** : tant qu'aucun membre n'existe, l'écran « Bienvenue dans Pécule » crée le premier —
l'administrateur — contre le code d'installation (`SETUP_CODE`). `scripts/lien.mjs` attend que le serveur soit prêt
et donne ce code dans un lien (`<adresse>/#code=…`) : le fragment n'est jamais envoyé au serveur, l'écran le lit à
l'ouverture puis le retire de l'adresse (`src/client/setup-code.ts`), et ne demande plus qu'un prénom. Sans lien,
l'écran affiche la commande qui le donne. Le prénom donné, la session s'ouvre : l'écran d'inscription propose alors
de protéger son accès (clé d'accès, mot de passe, ou plus tard), sans que ce choix barre l'entrée. Si le premier
membre n'a ni clé d'accès ni mot de passe et a perdu sa session, `lien` redonne son lien d'inscription.

## Versions et mises à jour

- **La version en service** est inscrite dans `dist/server.mjs` au build (`scripts/build-server.mjs`,
  `src/server/version.ts`), avec `pecule.depuis` de `package.json` : la plus ancienne version depuis laquelle
  celle-ci se met à jour directement. Les comparaisons de versions sont des fonctions pures (`src/lib/version.ts`).
- **Publication** : une étiquette `vX.Y.Z` lance `.github/workflows/publication.yml` — image Docker pour amd64 et
  arm64 sur `ghcr.io`, pièces jointes (`compose.yaml`, `pecule.tar.gz`, `pecule.zip`, `SHA256SUMS`, et l'appli pour
  Mac que fabrique et essaie d'abord `.github/workflows/bureau.yml` : `Pecule-mac.zip`, `Pecule-mac.app.tar.gz`,
  `pecule-mac.sh`, `pecule-mac.json`, `SHA256SUMS-mac` ; celle pour Windows, par `bureau-windows.yml` :
  `Pecule-windows-setup.exe`, `pecule-windows.json`, `SHA256SUMS-windows` ; celle pour Linux, par
  `bureau-linux.yml` : `Pecule-linux-x86_64.AppImage`, `pecule-linux.json`, `SHA256SUMS-linux` — sous des noms
  qui ne changent pas d'une version à l'autre : la dernière se télécharge toujours à la même adresse), version GitHub
  dont les notes sont le tableau « Installer ou mettre à jour » puis la section de `CHANGELOG.md`
  (`scripts/notes-de-version.mjs`), branche `stable` avancée jusqu'à elle. La version publiée, une dernière tâche
  (« registre ») l'inscrit à la fiche de Pécule au registre officiel des serveurs MCP
  (`registry.modelcontextprotocol.io`, fiche `org.pecule/pecule`), où les annuaires de serveurs MCP lisent son nom
  et sa version : `scripts/registre-mcp.mjs --publier`, avec Node seul, sur une machine qui n'installe rien ; ce que
  dit la fiche et les règles de l'échange sont dans `src/lib/mcp-registry.ts` (le nom se prouve par le domaine : le
  site sert la clé publique, le script signe l'heure avec la clé privée, secret de l'environnement « publication »,
  et compare d'abord les deux). Le script n'est qu'un lanceur : le déroulé est `registryRun`
  (`src/lib/mcp-registry-run.ts`), à qui l'on remet ce par quoi il parle au réseau — il s'essaie donc contre un
  faux registre et un faux site, avec une clé tirée au sort. La comparaison des deux clés a quatre issues
  (`proofCheck`) : la bonne clé ; une autre clé, ou plus de clé au site — le script s'arrête avant de rien demander
  au registre, qui refuserait — ; et un site qui n'a pas répondu à cette machine (connexion refusée, délai, panne) :
  l'inscription continue alors, puisque c'est le registre qui lit la clé, de ses propres serveurs, et le script dit
  ce qui s'est passé (`failureCause` : la cause que Node range sous « fetch failed », avec l'adresse jointe). Une
  lecture est reprise deux fois, une écriture jamais. Une version ne s'y inscrit qu'une fois, une préversion
  jamais ; un registre qui ne répond pas laisse la publication réussie (`continue-on-error`) et la version suivante
  s'inscrit de même. Sans `--publier`, le script n'écrit rien : il dit ce que porte le registre et lui fait
  contrôler la fiche.
  `scripts/etiquette.mjs` pose l'étiquette
  quand aucune publication ni aucun essai de l'appli n'occupe la machine Mac de GitHub, suit la publication et la
  redemande si elle n'a pas eu de machine (`src/lib/release-queue.ts`) ; `--controle <nom>` essaie d'abord l'appli
  sur une branche `bureau/<nom>`, sans rien publier. Une demande de machine Mac que GitHub refuse est refaite par
  le flux « Publication » lui-même, deux fois au plus : la publication n'est redemandée en entier qu'après trois
  refus. **Chaque demande est un appel à part du flux du Mac** (`bureau`, `bureau-2`, `bureau-3` ; `seule` : une
  demande par appel) : d'un flux appelé dont une demande a été refusée, GitHub ne rend aucune sortie à l'appelant —
  le résultat de l'appel est « abandoned », ses sorties sont vides —, même quand une reprise jouée dans le même
  appel a remis l'appli. Jusqu'à la 1.143.0, les trois demandes tenaient dans un seul appel : la 1.142.0 est restée
  sans signature alors qu'une reprise avait fabriqué et essayé l'appli, à trois tentatives (relevé le 24/12/2026 ;
  aucune des trente-cinq versions publiées depuis la 1.115.3 n'était passée par une reprise, et la maquette du
  11/12/2026 annulait sa première demande au lieu de la laisser refuser — une tâche annulée rend ses sorties).
  Une reprise ne part que derrière une demande qui est partie et qui n'a pas eu sa machine (`partie`, que l'appel
  rend dès sa première étape : un essai en échec, une tâche arrêtée par son délai ne se rejouent pas). La demande
  refusée n'est pas une tâche passée, et GitHub saute ce qui la suit sans condition écrite : la signature, la
  version et la fiche du registre portent donc chacune une condition, qui exige ce qui la précède — pour le Mac,
  la sortie `appli` de l'un des trois appels, jamais le résultat d'une demande — et rien d'autre (un test les
  épingle mot pour mot, avec celles des deux reprises). Un tel flux finit en échec dans GitHub (« failure ») même
  quand la version est publiée : ce qui est sorti se lit à ses tâches (`publicationOutcome`, `refusedMac`), et
  l'outil le dit. Une étiquette d'avant la 1.143.1 garde le flux de son commit : elle ne sort que si sa première
  demande de Mac est servie. Les actions du flux sont épinglées par
  l'empreinte de leur commit ; `latest`, `1` et `1.36` ne se posent que sur la version la plus haute de leur rang
  (elles ne reculent jamais) ; l'archive, les applis et l'image reçoivent une attestation de provenance dès que le
  dépôt est public — `SHA256SUMS`, téléchargé au même endroit que l'archive, ne dit que si elle est arrivée entière.
  **Attester d'abord, publier ensuite** : la tâche « publication » atteste les pièces dès qu'elles sont réunies, envoie
  l'image par sa seule empreinte, l'atteste, et ne pose qu'ensuite ses étiquettes (`docker buildx imagetools create`,
  chacune relue au registre : elle doit rendre l'empreinte attestée), la version sur GitHub et la branche `stable` —
  le journal de Sigstore en panne retient donc la version au lieu de la sortir sans preuve (le 11/12/2026, la
  1.113.3 est sortie ainsi, ses attestations venant alors après la version). Une publication rejouée ne refait pas
  l'image déjà publiée : si le numéro de la version la désigne déjà au registre, elle est reprise une fois vérifié
  que ce dépôt l'a attestée pour ce commit et cette étiquette (`gh attestation verify`), sans être reconstruite ;
  et l'étape des étiquettes refuse de poser ce numéro sur une autre image. Le flux se redemande tel quel : l'archive
  se refabrique à l'identique (`scripts/paquet.mjs` : dates du commit, ordre des noms, compression sans heure ; les
  contrôles automatiques la fabriquent deux fois et comparent), c'est donc le même fichier qui est attesté.
- **Annonce** : une fois par jour, `src/server/updates.ts` demande à GitHub la dernière version publiée et la garde
  (`app_kv`, « maj:etat »). `GET /api/updates` (administrateur, fermé en démo) la donne à Réglages → Mises à jour
  (`components/UpdateSettings.tsx`), à `doctor` et à `maj` ; l'administrateur reçoit une notification (type `maj`)
  et l'assistant lit la version par `get_settings`. L'accueil et le tableau de bord l'annoncent aussi
  (`components/UpdateNotice.tsx` : une carte, que « Plus tard » retire de l'appareil jusqu'à la version suivante, et
  un message bref pour qui est sur un autre écran, une fois par version). `GET /api/updates/notice` dit à chaque
  membre ce qui le concerne (règles pures : `src/lib/update-notice.ts`) : à l'administrateur, que ce Pécule est en
  retard — l'annonce mène à la commande, rien ne s'installe d'ici ; à tout membre, que l'appli de bureau dont la
  fenêtre fait la demande l'est, d'après la version qu'elle annonce (`shellVersion`) — « Mettre à jour » le demande
  alors à la fenêtre (`shellAction("maj")`), qui installe. Un membre ordinaire n'y lit rien de la version en
  service ; une appli reliée à un Pécule en ligne est ainsi prévenue par le serveur, sans rien demander elle-même.
  Le serveur retient aussi ce que la version porte, lu dans ses pièces jointes (`apps`, `appSystems`) : une version
  publiée sans l'appli d'un système — une version d'avant l'appli pour Windows, celle d'une copie du projet — n'est
  pas annoncée à sa fenêtre, et n'est pas une mise à jour dans l'appli de bureau de ce système, où Pécule ne s'installe qu'avec elle
  (`appCarried`, `stateOf`) : « Mettre à jour » n'y trouverait rien.
  Le message bref ne s'ajoute pas à l'écran des mises à jour quand il montre déjà cette version (`noticeOnScreen`).
  Les notes de version, écrites hors de l'installation, ne sont jamais données à lire à l'IA. Celles de la version
  en service sont inscrites dans le serveur à sa construction
  (`__PECULE_NOTES__`, `scripts/build-server.mjs` : sa section de CHANGELOG.md) : l'écran les rappelle sans rien
  demander à l'extérieur, sans le paragraphe écrit pour qui modifie le code (`householdChanges`).
- **Installation d'une version** : sur le serveur, par la commande de l'installation, que l'appli affiche. Docker :
  `docker compose pull && docker compose up -d`. Sinon `scripts/maj.mjs` — sauvegarde complète téléchargée, puis
  l'archive de la version (empreinte contrôlée, ancienne version gardée dans `.avant-maj`) ou `git pull` et build,
  attente de la nouvelle version, `doctor`. Le serveur ne remplace jamais son propre code.
- **Garde-fous** : avant d'appliquer une migration à une base déjà en service, le serveur écrit une sauvegarde
  complète dans son dossier de sauvegardes (`src/server/pre-migration.ts`, trois gardées, sous le verrou des
  migrations) ;
  une migration interrompue reprend (`src/server/migrate-rules.ts`) ; une base trop ancienne pour les migrations
  repliées est refusée sans être modifiée, et le message nomme la version palier.
- **Le dossier des sauvegardes du serveur** ne se règle pas : `src/server/backup-dir.ts` (règle pure, testée) le
  choisit pour qu'il survive à une mise à jour — `~/pecule-sauvegardes/<adresse de l'appli>` dans le compte du
  serveur (un hébergeur peut installer chaque version dans un dossier neuf), sauf si `BACKUP_DIR` en donne un autre
  (c'est ainsi que `compose.yaml` désigne le volume de Docker) ; `data/sauvegardes` de l'installation n'est qu'un
  repli, faute de dossier personnel inscriptible, et le dossier du développement. `backupDir()`
  (`src/server/archives.ts`) est le seul endroit qui le donne ; `doctor` et l'écran des sauvegardes l'affichent.
