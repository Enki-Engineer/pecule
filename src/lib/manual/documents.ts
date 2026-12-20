import { tk } from "../i18n.ts";
import type { ManualTheme } from "../manual.ts";

export const documents: ManualTheme = {
  id: "documents",
  title: tk("Coffre et échéancier"),
  hint: tk("Ranger ses papiers, en tirer les données, ne rien oublier"),
  articles: [
    {
      id: "coffre",
      title: tk("Ranger un document dans le coffre"),
      summary: tk("Dépose un PDF ou une photo : Pécule le range, le résume et retient ses dates."),
      body: [
        tk("Le [[Coffre]] garde tous tes papiers : contrats, baux, actes, avis d'impôt, relevés, diagnostics, devis."),
        {
          list: [
            tk("Sur ordinateur : glisse des fichiers ou un dossier entier sur la fenêtre de Pécule, où que tu sois : ils partent au [[Coffre]]. Au [[Coffre]] même, le bouton [[Déposer]] propose [[Choisir des fichiers]] et [[Choisir un dossier]] ; tant que le coffre est vide, une grande zone de dépôt les porte."),
            tk("Dans l'appli pour Mac : glisse-les aussi sur l'icône de Pécule, dans le Dock, ou choisis « [[Déposer un document…]] » (⌘O) dans le menu [[Fichier]]."),
            tk("Dans l'appli pour Windows : choisis aussi « [[Déposer un document…]] » (Ctrl+O) dans le menu [[Fichier]]."),
            tk("Dans l'appli pour Linux : choisis aussi « [[Déposer un document…]] » (Ctrl+O) dans le menu [[Fichier]]."),
            tk("Sur téléphone : bouton [[Ajouter]], puis un PDF ou une photo."),
          ],
        },
        tk("Dès que ton dépôt est pris, le pourtour de l'écran s'éclaire un instant. Ensuite, la lecture se voit tant qu'elle dure : sur ordinateur, un encart en tête de l'import dit quel fichier est lu et combien sont faits ; sur téléphone, une note reste en haut de l'écran jusqu'à ce que le document soit rangé."),
        tk("Pour chaque document, Pécule détermine le type, le domaine, un titre, la date, l'échéance s'il y en a une, un résumé et les faits clés (montants, dates, références). Un document qui a une échéance apparaît dans l'échéancier."),
        {
          list: [
            tk("Une facture d'achat est rangée dans [[Factures]], pas dans le coffre."),
            tk("Un fichier déjà présent est reconnu : il n'est pas rangé deux fois."),
            tk("Formats : PDF, photo (JPEG, PNG, HEIC), texte ou CSV, 20 Mo au plus par fichier."),
            tk("Les documents de retraite et de revenus sont privés d'office."),
          ],
        },
        { note: tk("Sans fournisseur d'IA, le fichier est gardé avec son nom pour titre, sans être lu.") },
      ],
      links: [{ to: "/documents", label: ["Coffre"] }],
      words: tk("document papier contrat bail acte déposer scanner archiver ranger pdf photo coffre-fort"),
    },
    {
      id: "retrouver-un-document",
      title: tk("Retrouver, corriger ou supprimer un document"),
      summary: tk("Chercher dans le texte des documents, reprendre leur classement, choisir qui les voit."),
      body: [
        tk("La recherche du [[Coffre]] porte sur le titre, le résumé et le texte même des documents. Elle range en tête les documents dont le titre porte les mots cherchés, puis ce qui répond le mieux. Avec moins de trois lettres, elle ne cherche que dans les titres, au début d'un mot : l'écran le dit."),
        tk("Sous la recherche, des pastilles filtrent la liste, et se combinent :"),
        {
          list: [
            tk("[[Domaine]] : banque, immobilier, patrimoine, crypto, impôts, retraite, revenus, budget."),
            tk("[[Type]] (contrat, facture, bulletin, relevé…) et [[Année]]."),
            tk("[[Nature du contrat]] : assurance auto, assurance habitation, assurance emprunteur, mutuelle santé, électricité et gaz, box internet, forfait mobile. Elle réunit tous les papiers d'un même contrat (contrat, avenant, attestation, devis concurrent), quel que soit leur domaine."),
            tk("[[Échéance à venir]] ne garde que les documents dont l'échéance n'est pas passée ; [[Privés]], ceux que tu es seul à voir."),
          ],
        },
        tk("Chaque choix dit combien de documents il garderait, compte tenu des autres filtres ; une pastille qui n'a rien à proposer ne se montre pas, et [[Tout effacer]] retire tous les filtres. Sur ordinateur, un clic sur l'en-tête d'une colonne trie la liste ; sur téléphone, c'est la pastille [[Tri]]. La recherche, les filtres et le tri sont gardés dans l'adresse de l'écran : le retour du navigateur les retrouve."),
        tk("Touche un document pour ouvrir sa fiche. Elle porte son titre, et montre son type, son échéance, ce à quoi il est rattaché, son résumé et ses faits clés ; plus bas, le nom de son fichier, son poids, le jour où il est entré au coffre et l'import qui l'a apporté."),
        {
          list: [
            tk("[[Ouvrir]] affiche le fichier ; sur ordinateur, un aperçu est dans la fiche, sous les boutons."),
            tk("[[Modifier]] corrige le titre, le type, le domaine, la date, l'échéance et le résumé."),
            tk("[[Nature du contrat]], dans [[Modifier]], range le document sous une nature ou l'en retire. Pécule la reconnaît à la lecture ; corrige-la s'il s'est trompé."),
            tk("[[Rattaché à]], dans [[Modifier]], relie le document à un bien, à un crédit ou à un placement, ou l'en détache ([[Rien##rattachement]]). La fiche du document mène ensuite à cet écran, et la fiche d'un bien montre les documents qui lui sont rattachés."),
            tk("[[Visible par moi seul]], dans [[Modifier]], rend le document privé : un cadenas le signale."),
            tk("[[Demander à l'assistant]] lui fait résumer le document et dire ce qu'il faut en retenir."),
            tk("La corbeille, à côté de [[Modifier]], retire le document et son fichier, après confirmation ([[Supprimer le document]])."),
            tk("L'assistant sait aussi supprimer un document — une copie, un fichier déposé par erreur : il dit lequel, et tu confirmes. Ce que Pécule y a déjà lu reste dans tes écrans."),
          ],
        },
        tk("Les deux flèches à côté du titre mènent au document d'avant et à celui d'après, dans la liste telle qu'elle est filtrée et triée, sans fermer la fiche ; sur un clavier, les flèches gauche et droite font de même."),
        tk("Pour reclasser ou retirer plusieurs documents d'un geste — après un import, par exemple —, touche [[Sélectionner]], à droite du nombre de documents : chaque ligne prend une case. Coche celles que tu veux, ou [[Tout sélectionner]] ; une barre dit combien le sont et propose [[Modifier]] et [[Supprimer]]."),
        {
          list: [
            tk("[[Modifier]] donne à tous les documents cochés le même type, le même domaine, la même nature de contrat, le même rattachement ou la même visibilité. Chaque champ part de [[Ne pas changer]] : seul ce que tu y choisis est écrit. Le titre, les dates et le résumé de chacun ne changent pas."),
            tk("[[Supprimer]] retire les documents cochés et leurs fichiers, après une question qui dit combien."),
            tk("Ce qui est coché ne vaut que pour la liste affichée : un document qu'un filtre ou une recherche fait sortir de la liste n'est plus compté. Quand la liste a une suite qui n'est pas affichée, le bouton dit qu'il ne coche que les documents affichés ; [[Afficher plus]] montre la suite."),
            tk("Sur ordinateur, un clic en tenant Maj coche toutes les lignes depuis la dernière touchée. Un clic en tenant ⌘ (Ctrl sur Windows et Linux) sur une ligne entre dans la sélection par elle, comme [[Sélectionner]] dans le menu du clic droit. La touche Échap, ou [[Terminer]], en sort."),
          ],
        },
        { tip: tk("Sur un devis, [[Comparer à mon contrat actuel]] lance la comparaison par l'assistant ; sur un contrat, [[Comparer à une offre]].") },
      ],
      links: [{ to: "/documents", label: ["Coffre"] }],
      words: tk("chercher document retrouver modifier renommer supprimer privé télécharger ouvrir fichier étiquette pastille filtre filtrer trier tri année type échéance assurance auto habitation emprunteur mutuelle électricité gaz sélectionner sélection plusieurs cocher reclasser"),
    },
    {
      id: "documents-vers-ecrans",
      title: tk("Quel document alimente quel écran"),
      summary: tk("Bulletins, avis d'impôt, prêts, actes, relevés : ce que Pécule sait en tirer."),
      body: [
        tk("Certains documents ne sont pas seulement rangés : Pécule en lit les données et te propose de les écrire dans tes écrans. Rien n'est écrit sans ta validation."),
        {
          list: [
            tk("Bulletin de paie → [[Revenus]]."),
            tk("Avis d'impôt sur le revenu, avis de taxe foncière → [[Impôts]]."),
            tk("Tableau d'amortissement ou offre de prêt → un crédit, dans [[Patrimoine]]."),
            tk("Relevé de carrière ou estimation de retraite → [[Retraite]]."),
            tk("Acte, compromis ou bail → un bien, dans [[Immobilier]]."),
            tk("Relevé de placement → la valeur d'un placement, dans [[Patrimoine]]."),
            tk("Relevé de compte et export de la banque → des opérations ([Reprendre l'historique d'un compte avec ses relevés](/manuel/reprendre-un-historique))."),
            tk("Contrat d'assurance ou d'abonnement → un engagement du budget."),
          ],
        },
        tk("Sur ordinateur, tout dépôt dans le coffre ouvre un import, où chaque proposition se relit ([Relire, valider ou annuler un import](/manuel/relire-un-import)). Pour un document déjà au coffre, sa fiche propose [[Extraire les données vers mes écrans]]."),
        { note: tk("La lecture passe par ton fournisseur d'IA ; les exports de la banque (OFX, QIF, CSV) sont lus sans lui. Sans IA, chacun de ces écrans se remplit aussi à la main : voir [Tout remplir à la main](/manuel/a-la-main).") },
      ],
      links: [{ to: "/documents", label: ["Coffre"] }],
      words: tk("ajouter un crédit ajouter un bien ajouter un bulletin extraire données lecture automatique ocr alimenter remplir"),
    },
    {
      id: "import-massif",
      title: tk("Importer un dossier entier"),
      summary: tk("Dépose des années de papiers d'un coup : Pécule range tout et lit ce qu'il reconnaît."),
      body: [
        {
          steps: [
            tk("Sur ordinateur, ouvre le [[Coffre]] et glisse ton dossier sur l'écran, ou touche [[Déposer]], puis [[Choisir un dossier]]."),
            tk("Les fichiers sont envoyés puis lus un à un. En tête de l'import, un encart suit la lecture : le fichier en cours, une jauge, et le nombre de fichiers faits ; la ligne du fichier lu s'anime, celles qui attendent restent calmes."),
            tk("Tu peux quitter l'écran : la lecture continue. Le [[Coffre]] montre l'import qui lit, avec [[Suivre]] pour y revenir, et un message te prévient quand elle est finie — [[Relire]] t'y ramène. L'import se retrouve aussi dans l'onglet [[Imports]]."),
            tk("Chaque fichier est rangé au coffre. Ceux que Pécule sait lire donnent une proposition, marquée [[À relire]]."),
            tk("La lecture finie, l'encart dit ce qu'elle laisse : les fichiers à relire, ceux qui n'ont pas pu être lus, et ceux qui sont rangés avec une remarque — un document que Pécule n'a pas reconnu, ou dont il n'a rien pu tirer. La ligne de chaque fichier dit pourquoi."),
            tk("Relis et valide les propositions, ou valide d'un coup les fichiers sûrs."),
          ],
        },
        {
          list: [
            tk("400 fichiers au plus par import, 20 Mo par fichier."),
            tk("Un fichier déjà connu de Pécule n'est pas envoyé une seconde fois."),
            tk("Le coût de la lecture par l'IA est affiché et plafonné pour chaque import ; au plafond, la lecture se met en pause jusqu'à ce que tu l'autorises à continuer."),
            tk("Si le foyer a fixé un [plafond du mois](/manuel/assistant-cout) pour l'IA et choisi d'y arrêter les lectures de fond, un import attend aussi quand ce plafond est atteint."),
            tk("Le bouton des fichiers non importés télécharge la liste de ceux qui ont été écartés, avec la raison."),
          ],
        },
        { note: tk("L'import d'un dossier n'est pas proposé en mode démo. Un import n'est visible que du membre qui l'a lancé.") },
      ],
      links: [{ to: "/documents?vue=imports", label: ["Coffre", "Imports"] }],
      words: tk("import en masse lot dossier plusieurs fichiers archives reprise historique glisser déposer"),
    },
    {
      id: "reprendre-un-historique",
      title: tk("Reprendre l'historique d'un compte avec ses relevés"),
      summary: tk("Dépose tes relevés de compte en PDF : Pécule en tire toutes les opérations, compte par compte."),
      body: [
        tk("Une banque ne donne souvent que quelques mois d'opérations ; ses relevés, eux, remontent à l'ouverture du compte. Dépose-les dans le coffre : Pécule lit chaque relevé avec ton fournisseur d'IA et te propose ses opérations. Rien n'est écrit sans ta validation."),
        {
          steps: [
            tk("Télécharge tes relevés en PDF dans l'espace client de ta banque, et réunis-les dans un dossier."),
            tk("Sur ordinateur, ouvre le [[Coffre]] et glisse le dossier sur l'écran, ou touche [[Choisir un dossier]]."),
            tk("Ouvre le premier relevé d'un compte et choisis, dans [[Compte]], le compte de Pécule qui reçoit ses opérations, ou [[Nouveau compte…]]. Ce choix vaut pour les autres relevés du même compte."),
            tk("Valide d'un coup les fichiers sûrs, puis relis ceux qui restent."),
          ],
        },
        {
          list: [
            tk("Un relevé qui porte plusieurs comptes (un compte courant et des livrets) donne une proposition par compte."),
            tk("Chaque relevé est vérifié : son solde de départ et ses opérations doivent donner son solde d'arrivée. S'il ne tombe pas juste, sa fiche montre toutes les opérations avec le solde après chacune, et désigne la ligne dont le signe ou la présence expliquerait l'écart."),
            tk("Touche une opération pour la corriger : [[Inverser le signe]], [[Retirer la ligne]], ou [[Ajouter une ligne]] pour une opération oubliée."),
            tk("En haut de l'import, l'encadré [[Relevés de compte : la série]] dit quelle période couvrent les relevés de chaque compte, et s'il en manque un entre deux autres."),
            tk("Une opération que le compte connaît déjà n'est pas ajoutée deux fois : tu peux déposer des relevés qui recouvrent ce que la banque a déjà fourni."),
            tk("Carte à débit différé : les achats listés un à un dans le compte gardent leur jour d'achat. Quand le compte ne porte que le total du mois et que le détail est imprimé à part, ce détail devient un compte de carte, et le total écrit sur le compte est rangé en mouvement interne : les achats ne comptent qu'une fois."),
            tk("Un relevé de plus de 40 pages est lu par tranches de pages, puis réuni."),
            tk("Les opérations ajoutées sont classées par tes règles et par les libellés déjà classés ; pour celles qui restent, voir [Faire proposer un classement par l'IA](/manuel/classer-avec-ia)."),
          ],
        },
        { note: tk("La lecture d'un relevé coûte quelques centimes à ton fournisseur d'IA, davantage pour un relevé de plusieurs centaines d'opérations. Si ta banque propose un export (OFX, QIF, CSV), il est lu sans IA : voir [Importer un fichier de la banque](/manuel/importer-fichier-banque).") },
      ],
      links: [{ to: "/documents", label: ["Coffre"] }],
      words: tk("relevé de compte relevés bancaires pdf historique ancien reprise années passées opérations manquantes plusieurs comptes livret solde"),
    },
    {
      id: "relire-un-import",
      title: tk("Relire, valider ou annuler un import"),
      summary: tk("Ce que Pécule a lu dans chaque fichier, à corriger avant de l'écrire dans tes écrans."),
      body: [
        tk("Ouvre un import depuis l'onglet [[Imports]] du coffre, ou par le rappel affiché en haut du coffre : [[Relire]] quand un seul import attend, [[Voir les imports]] quand il y en a plusieurs. Touche une ligne [[À relire]] pour voir sa proposition."),
        {
          list: [
            tk("Les champs lus se corrigent sur place."),
            tk("Les opérations d'un relevé de compte sont toutes listées : touche une ligne pour la corriger, la retirer, ou en ajouter une ([Reprendre l'historique d'un compte avec ses relevés](/manuel/reprendre-un-historique))."),
            tk("[[Contrôles]] liste les vérifications faites (totaux qui tombent juste, dates cohérentes) ; l'encadré du haut dit ce qui changerait dans ce que Pécule contient déjà."),
            tk("[[Valider]] écrit les données dans tes écrans ; [[Annuler la validation]] les en retire. Si un contrôle ne passe pas, Pécule te demande de confirmer avant d'écrire."),
            tk("[[Écarter]] laisse le document au coffre, sans rien écrire."),
            tk("[[Relire le fichier]] relance la lecture."),
          ],
        },
        tk("Un fichier est marqué [[Sûr]] quand tous les contrôles passent, que la lecture est sans doute et que rien de ce que Pécule contient déjà ne changerait : le bouton de validation des fichiers sûrs les valide tous d'un coup."),
        { warning: tk("[[Annuler l'import]] retire tout ce que l'import a apporté — documents, factures, données validées. Les fichiers que Pécule connaissait avant ne sont pas touchés.") },
      ],
      links: [{ to: "/documents?vue=imports", label: ["Coffre", "Imports"] }],
      words: tk("validation vérifier proposition corriger lecture annuler un import écarter sûr contrôle"),
    },
    {
      id: "echeancier",
      title: tk("L'échéancier"),
      summary: tk("Tes tâches et toutes les dates qui comptent, réunies au même endroit."),
      body: [
        tk("L'[[Échéancier]] réunit ce que tu notes et ce que Pécule calcule : la prochaine mensualité et la fin de chaque crédit, les fins de garantie des factures, les documents qui arrivent à échéance, les renouvellements de contrats avec leur préavis, l'accord bancaire à renouveler et, pour un foyer français, les dates du calendrier fiscal."),
        {
          steps: [
            tk("Touche [[Ajouter]]."),
            tk("Choisis [[Tâche à faire]] (elle se coche) ou [[Date à retenir]]."),
            tk("Donne l'intitulé, la date et, pour une tâche, sa récurrence : une fois, chaque mois, chaque trimestre ou chaque année."),
            tk("Touche [[Ajouter]]."),
          ],
        },
        {
          list: [
            tk("Touche la pastille ronde d'une tâche pour la cocher ; une tâche récurrente crée alors la suivante."),
            tk("Une tâche récurrente sans date revient à compter du jour où tu la coches : « chaque mois », cochée le 3, elle revient le 3 du mois suivant."),
            tk("Une tâche dont la date est passée est « en retard » : le menu en porte le nombre."),
            tk("Touche une ligne pour sa fiche : ses notes en entier, et l'écran d'où elle vient."),
            tk("Le bouton « … » d'une ligne que tu as notée propose le reste : la cocher, lui donner une date — demain, dans une semaine, dans un mois ou un autre jour —, la modifier, la supprimer. Une date donnée ainsi s'annule depuis le message qui la confirme."),
            tk("Une échéance calculée ne se modifie pas ici : on agit dans son écran d'origine."),
            tk("Sur ordinateur, choisis la vue [[Calendrier]] ou [[Liste]], et l'horizon : 3 mois, 1 an ou 5 ans."),
          ],
        },
        tk("Ce qu'il faudra faire un jour, sans échéance, a sa section : [[Sans date]]. Son champ [[Ajouter une tâche…]] note une tâche sans quitter la liste : écris, valide, et écris la suivante."),
        {
          list: [
            tk("Les tâches y sont rangées par domaine — Banque, Immobilier, Impôts… —, celles qui n'en ont pas en tête. Toucher le titre d'un groupe le replie ; cet appareil s'en souvient."),
            tk("Dans la vue [[Liste]], la poignée à gauche d'une tâche la déplace dans son groupe ; au clavier, les flèches haut et bas. L'ordre choisi est celui de tout le foyer, et une tâche ajoutée arrive en tête."),
            tk("[[Sélectionner]] permet d'en traiter plusieurs d'un geste : les cocher, leur donner une date ou les supprimer."),
          ],
        },
        tk("En haut de l'écran, [[S'abonner##agenda]] envoie l'échéancier dans ton agenda (Calendrier d'Apple, Google Agenda, Outlook…), avec un rappel la veille d'une tâche ou d'une échéance."),
        { tip: tk("L'assistant ajoute un rappel si tu le lui demandes : « rappelle-moi de résilier la box le 15 mars ». Il sait aussi corriger une tâche, lui donner une date ou la retirer : il montre ce qu'il va faire, et tu confirmes.") },
      ],
      links: [{ to: "/echeancier", label: ["Échéancier"] }],
      words: tk("rappel tâche à faire échéance date limite agenda todo liste de tâches sans date ranger ordre calendrier fiscal renouvellement retard"),
    },
    {
      id: "calendrier-abonnement",
      title: tk("Recevoir Pécule dans son agenda"),
      summary: tk("Abonner son agenda (Calendrier d'Apple, Google Agenda, Outlook…) à l'échéancier et à ce qui est attendu sur ses comptes."),
      body: [
        tk("Ton agenda peut s'abonner à Pécule par un lien privé : il reçoit ton échéancier et, si tu le veux, ce qui est attendu sur tes comptes."),
        {
          steps: [
            tk("Touche [[S'abonner##agenda]] là où tu regardes un calendrier : dans [[Analyse]] → [[Calendrier]], sur la carte [[Le calendrier du mois]] du téléphone, ou en haut de l'[[Échéancier]]. Le même réglage est dans [[Réglages]] → [[Accès extérieurs]], bloc [[Échéancier dans Calendrier]]."),
            tk("Choisis ce que ton agenda reçoit : [[Ton échéancier]] y est toujours, [[Ce qui est attendu sur tes comptes]] s'allume ou se coupe."),
            tk("Touche [[Créer le lien d'abonnement]]."),
            tk("Touche [[S'abonner sur cet appareil]], ou [[Copier le lien]] pour l'ajouter à un autre agenda par son adresse. Le lien n'est affiché qu'une fois."),
          ],
        },
        {
          list: [
            tk("[[Ton échéancier]] : tes tâches, tes dates à retenir et tes échéances — la prochaine mensualité de chaque crédit, les garanties, les documents qui expirent, les contrats à renouveler, le calendrier fiscal. Une tâche ou une échéance a son rappel la veille ; une date à retenir, comme la fin d'un crédit, n'en a pas."),
            tk("[[Ce qui est attendu sur tes comptes]] : les prélèvements, virements et revenus qui reviennent chaque mois, pour le mois en cours et les trois suivants, au jour et au montant d'habitude — ce que le calendrier du mois montre en pointillé. Sans rappel, et sans ce qui est en retard."),
            tk("Ton agenda relit le lien de lui-même : Pécule lui demande de le faire toutes les six heures, et c'est lui qui choisit son rythme."),
            tk("Une fois le lien créé, le bouton dit [[Abonné]] : il rouvre la fiche, où tu changes ce que l'agenda reçoit sans refaire le lien."),
          ],
        },
        { warning: tk("Le lien est privé : qui l'a peut lire ce calendrier, sans mot de passe. [[Nouveau lien]] remplace l'ancien, [[Couper##abonnement]] l'arrête.") },
        { note: tk("Dans l'appli de bureau, le lien se copie : colle-le dans ton agenda, en y ajoutant un calendrier par son adresse. Si ton Pécule vit sur ton ordinateur, seule une appli d'agenda de cet ordinateur peut le lire, quand Pécule est ouvert.") },
        { note: tk("Indisponible en mode démo.") },
      ],
      links: [
        { to: "/mois?onglet=calendrier", label: ["Analyse", "Calendrier"] },
        { to: "/echeancier", label: ["Échéancier"] },
        { to: "/reglages/acces-exterieurs?c=calendrier", label: ["Réglages", "Accès extérieurs"] },
      ],
      words: tk("ical agenda apple google outlook calendar abonnement s'abonner synchroniser le calendrier webcal rappel prélèvements attendus"),
    },
  ],
};
