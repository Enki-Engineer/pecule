import { tk } from "../i18n.ts";
import type { ManualTheme } from "../manual.ts";

export const analyseBudget: ManualTheme = {
  id: "analyse-budget",
  title: tk("Analyse et budget"),
  hint: tk("Comprendre le mois, tenir un budget, voir venir"),
  articles: [
    {
      id: "tableau-de-bord",
      title: tk("Le tableau de bord"),
      summary: tk("L'essentiel d'un coup d'œil : ce que tu as, ce que tu as dépensé, ce qui t'attend."),
      body: [
        tk("Sur ordinateur, le tableau de bord commence par des chiffres clés — au départ [[Disponible]], [[Dépensé ce mois]], [[Solde du mois]] et [[Patrimoine net]] ; [[Cartes à débit différé]], [[Dettes restantes]], [[Revenus du mois]] et [[Mis de côté ce mois]] s'y ajoutent si tu le veux. Chacun mène à son écran. Sous le chiffre, un dessin plutôt qu'une phrase : une petite courbe de ses dernières semaines, ou une jauge — ce que les dépenses ont pris des revenus, la part du capital déjà remboursée. Sa pastille « i » dit comment il est calculé et d'où il vient."),
        {
          list: [
            tk("[[À traiter]] réunit ce qui demande ton attention : comptes bientôt sous leur seuil, tâches en retard, opérations à classer, factures sans paiement retrouvé, valeurs qui datent. Chaque ligne mène à ce qu'elle signale, se remet à plus tard ou cesse d'être signalée : voir [À traiter](/manuel/a-traiter)."),
            tk("[[Les sept prochains jours]] montre les mouvements attendus, jour par jour."),
            tk("[[Comptes]] range les comptes comme l'appli d'une banque : les comptes courants, l'épargne, les placements et les crédits, chaque groupe avec son total. Sous un compte, ses cartes à débit différé — ce qui sera prélevé, et quand — puis [[Après les cartes]], ce qu'il restera ; une étiquette signale un compte qui passerait sous son seuil et mène à sa prévision. Les comptes sortis de tes statistiques sont à part, sous [[Hors statistiques]]. Plus la carte est large, plus elle s'étale en colonnes. Réduite à l'essentiel, elle ne garde qu'une ligne par groupe, une barre qui montre ce que pèse chacun, l'encours des cartes et les comptes signalés."),
            tk("[[Dépenses du mois par poste]] et [[Répartition du patrimoine]] se lisent en anneau : le total au centre, les parts à côté ; survoler une part l'écrit au centre, un clic ouvre ce qu'elle contient. Les couleurs des postes sont celles de l'[[Analyse]]."),
            tk("Les autres cartes : évolution du patrimoine, où part l'argent, enveloppes, objectifs, dernières opérations, prochaines échéances, résumé de la semaine. Toutes ne sont pas à l'écran d'emblée : voir [[Ajouter]], en mode construction."),
          ],
        },
        tk("Sur téléphone, le tableau de bord tient au départ en quatre blocs : [[Disponible sur les comptes]], [[Comptes en bref]], [[Dépensé ce mois-ci]] et [[À traiter]], la même liste que sur l'ordinateur — le bloc ne se montre que s'il a quelque chose à signaler. Les autres — [[Les sept prochains jours]], les enveloppes, les objectifs, les échéances, la liste des comptes, les opérations à classer — s'ajoutent en le personnalisant. Le bloc des comptes est rangé comme sur l'ordinateur : comptes courants, épargne, placements et crédits, chaque groupe avec son total, et sous chaque compte ses cartes à débit différé, ce qu'il restera une fois prélevées et son alerte de solde bas."),
        { tip: tk("Le tableau de bord s'arrange à ta main — cartes à déplacer, à élargir, à retirer, modèles « Quotidien », « Budget » et « Patrimoine » : voir [Personnaliser le tableau de bord](/manuel/personnaliser-accueil).") },
      ],
      links: [{ to: "/", label: ["Tableau de bord"] }],
      words: tk("accueil dashboard synthèse résumé chiffres clés à traiter vue d'ensemble comptes soldes banque"),
    },
    {
      id: "a-traiter",
      title: tk("À traiter : ce que Pécule te signale"),
      summary: tk("Ce qui presse et ce qui traîne, réuni en une liste. Tu choisis ce qu'elle signale, et tu écartes ce qui ne te sert pas."),
      body: [
        tk("[[À traiter]] n'est pas une liste que tu remplis : Pécule la calcule chaque fois qu'il l'affiche, d'après ce qu'il voit dans tes comptes et tes documents. Une ligne s'en va d'elle-même quand ce qu'elle signale est réglé — la dernière opération classée, la tâche cochée, la valeur mise à jour. Ce que tu veux te rappeler toi-même se note dans l'[[Échéancier]] : voir [L'échéancier](/manuel/echeancier)."),
        {
          list: [
            tk("[[Solde bas]] : un compte surveillé est sous son seuil, ou y passerait bientôt. Voir [Être prévenu d'un solde bas](/manuel/alerte-solde-bas)."),
            tk("[[Tâches en retard]] : une tâche de l'échéancier dont la date est passée."),
            tk("[[Alertes techniques]], pour l'administrateur seulement : ce que Pécule n'a pas réussi à faire."),
            tk("[[Synchronisation crypto]] : tes portefeuilles n'ont pas été relus depuis deux jours, ou leur dernière lecture a échoué."),
            tk("[[Opérations à classer]] : sans catégorie, elles faussent les totaux."),
            tk("[[Factures sans paiement]] : une facture dont Pécule n'a pas retrouvé le paiement dans tes opérations."),
            tk("[[Valeurs à mettre à jour]] : un placement ou un bien dont la valeur, saisie à la main, commence à dater."),
          ],
        },
        tk("Ce qui presse — un solde bas, une tâche en retard — vient en tête. Chaque ligne mène à l'écran qui la traite. Quand un genre a trois lignes ou plus, elles tiennent en une seule, qui les compte et se déplie."),
        tk("Le bouton « … » au bout d'une ligne ouvre ce que tu peux en faire :"),
        {
          list: [
            tk("[[Ouvrir]] : l'écran qui la traite."),
            tk("[[Demain]], [[Dans une semaine]], [[Dans un mois]] : la ligne s'efface et revient ce jour-là, si elle a toujours lieu d'être. Sous la liste, Pécule rappelle combien de lignes tu as remises à plus tard."),
            tk("[[Ne plus signaler]] : pour un compte ou un placement, cette ligne-là seulement ; pour les autres, tout le genre. Le message qui suit permet d'annuler."),
          ],
        },
        tk("Tout se retrouve dans [[Réglages]] → [[Notifications]], sous [[À traiter]] : un interrupteur par genre de ligne, l'âge à partir duquel une valeur date — [[Une valeur date après]] un mois, trois mois, six mois ou un an — et, sous [[Lignes mises de côté]], ce que tu as écarté : [[Signaler de nouveau]] le fait revenir. Ces réglages sont les tiens : ils te suivent sur tous tes appareils et ne changent rien pour les autres membres."),
        { note: tk("Ce que tu coupes ne s'affiche plus dans [[À traiter]], ni en pastille dans le menu. Les écrans, eux, ne changent pas : couper [[Opérations à classer]] ne retire ni l'écran [[À classer]], ni son bouton [[Classer]].") },
        { tip: tk("L'assistant lit la même liste — « qu'est-ce que j'ai à traiter ? » — et la règle sur demande : « ne me signale plus les factures sans paiement », « redis-moi la valeur du livret dans un mois ».") },
      ],
      links: [
        { to: "/", label: ["Tableau de bord"] },
        { to: "/reglages/notifications#a-traiter", label: ["Réglages", "Notifications"] },
      ],
      words: tk("à traiter à faire signalé signaler rappel rappeler plus tard reporter masquer cacher ne plus signaler pastille compteur du menu attention alertes liste tâches"),
    },
    {
      id: "definitions-chiffres",
      title: tk("Ce que veulent dire les chiffres"),
      summary: tk("Revenus, dépenses, épargne, solde, disponible : une seule définition sur tous les écrans."),
      body: [
        tk("Un chiffre a la même définition partout : le tableau de bord, l'analyse et l'assistant donnent les mêmes valeurs. La pastille « i » à côté d'un chiffre rappelle la sienne."),
        {
          list: [
            tk("**Dépenses** : ce qui est classé en dépense sur la période, remboursements déduits ; une sortie sans catégorie compte aussi. Ni l'épargne, ni un virement entre deux comptes comptés dans ta vue n'en font partie."),
            tk("**Revenus** : ce qui est classé en revenu ; une entrée sans catégorie compte aussi."),
            tk("**Apports et versements** : un virement entre comptes du foyer qui vient d'un compte hors de ta vue, ou qui y part, compte en revenu ou en dépense. Voir [Apports et versements entre comptes](/manuel/apports-versements)."),
            tk("**Solde du mois** : revenus moins dépenses. L'épargne n'en est pas retirée : c'est ce qui reste avant de mettre de côté."),
            tk("**Épargne** : ce qui est classé en épargne — les versements vers un livret, une assurance vie, un plan d'épargne."),
            tk("**Disponible** : ce qu'il y a sur tes comptes aujourd'hui, hors cartes. Les achats par carte à débit différé pas encore prélevés n'en sont pas déduits."),
            tk("**Patrimoine net** : ce que tu possèdes moins ce que tu dois encore ; un bien ou un crédit commun compte pour ta part."),
          ],
        },
        tk("Trois réglages changent ce que les chiffres comptent : le choix [[Foyer]] ou [[Moi]], les comptes sortis des statistiques, et le jour retenu pour les achats par carte."),
        { warning: tk("Une opération à classer n'entre dans aucun poste : classe-les pour que la répartition soit juste.") },
      ],
      links: [{ to: "/mois", label: ["Analyse"] }],
      words: tk("définition calcul comment est calculé signification revenus dépenses épargne solde reste différence entre"),
    },
    {
      id: "apports-versements",
      title: tk("Apports et versements entre comptes"),
      summary: tk("Pourquoi un virement entre deux comptes du foyer compte parfois comme un revenu ou comme une dépense."),
      body: [
        tk("Un virement entre deux comptes du foyer ne compte ni en revenu ni en dépense : l'argent change de compte, il ne quitte pas le foyer. C'est vrai tant que les deux comptes sont comptés dans ce que tu regardes."),
        tk("Quand l'un des deux ne l'est pas, l'argent entre dans ta vue ou en sort. Pécule le compte alors :"),
        {
          list: [
            tk("**Apports de …** : un virement reçu d'un compte qui n'est pas compté dans ta vue. Il s'ajoute aux revenus, sur sa propre ligne."),
            tk("**Versements à …** : un virement parti vers un compte qui n'est pas compté dans ta vue. Il s'ajoute aux dépenses, dans son propre poste."),
          ],
        },
        tk("Un compte n'est pas compté dans ta vue dans deux cas : tu l'as sorti de tes statistiques ([[Hors statistiques]], dans [[Réglages]] → [[Comptes et banques]]), ou tu regardes [[Moi]] et ce compte n'est pas à toi — le compte commun, par exemple."),
        { note: tk("Exemple. Alex et Camille ont chacun leur compte, et un compte commun qui paie le loyer et les courses. Alex a sorti le compte de Camille de ses statistiques. Chaque mois, Camille vire 900 € sur le compte commun. Sans cela, la vue d'Alex compterait toutes les dépenses du compte commun mais un seul salaire, le sien : le foyer semblerait dépenser plus qu'il ne gagne. Pécule ajoute donc « Apports de Camille : 900 € » à ses revenus. Le salaire de Camille et ses dépenses personnelles, eux, restent hors de la vue d'Alex.") },
        tk("Dans [[Moi]], c'est le même principe dans l'autre sens : les dépenses du compte commun ne sont plus dans ta vue, et ce que tu lui vires apparaît en « Versements au compte commun »."),
        tk("Dans une répartition, la ligne compte des virements au lieu d'opérations, et une phrase sous la liste rappelle ce que c'est ; un clic ouvre les virements. Dans le détail d'une opération, une note dit pourquoi elle compte."),
        {
          list: [
            tk("L'opération garde sa catégorie : rien n'est reclassé. Si tu comptes de nouveau le compte d'en face dans tes statistiques, le virement redevient neutre."),
            tk("Chaque membre a sa vue : le même virement peut être un apport pour l'un et ne rien changer pour l'autre."),
            tk("Pécule retrouve les deux bouts d'un virement quand ils sont tous deux classés en mouvement interne, du même montant, à cinq jours d'écart au plus. Si le compte d'en face n'est pas dans Pécule, ou si l'autre bout est classé autrement, le virement reste neutre."),
            tk("Le total d'une carte à débit différé, prélevé sur le compte, n'est pas un virement entre deux comptes : il reste neutre."),
          ],
        },
        { tip: tk("Pour voir tous les revenus et toutes les dépenses du foyer, compte tous ses comptes dans tes statistiques : il n'y a alors plus ni apport ni versement.") },
      ],
      links: [
        { to: "/mois", label: ["Analyse"] },
        { to: "/reglages/connexions", label: ["Réglages", "Comptes et banques"] },
      ],
      words: tk("apport versement virement interne compte commun participation contribution conjoint revenus du foyer dépenses supérieures aux revenus solde négatif balance transfert entre comptes"),
    },
    {
      id: "analyse",
      title: tk("Analyser un mois ou une année"),
      summary: tk("Où part l'argent : par poste, par nature, par marchand, mois après mois."),
      body: [
        tk("L'écran [[Analyse]] porte sur la période choisie en haut : un mois ou une année entière."),
        {
          list: [
            tk("[[Vue d'ensemble]] : les revenus en vert et les dépenses en rouge sur douze mois, avec trois mois de prévision en pointillé, les chiffres de la période et la liste des postes. Un poste se déplie sur ses catégories : un clic sur l'une d'elles ouvre ses opérations, et [[Toutes les opérations du poste]] celles du poste entier."),
            tk("[[Calendrier]] : le mois jour par jour."),
            tk("[[Répartition]] : le solde de la période, puis trois anneaux — revenus, dépenses, épargne — et la liste de celui que tu choisis, avec une barre par poste. [[Comparer à]] choisit la référence : le mois précédent, la moyenne des trois derniers mois ou le même mois de l'an dernier. Un trait sur une barre marque le plafond de son enveloppe."),
            tk("[[Flux]] : d'où vient l'argent et où il part, et les sorties par nature sur douze mois."),
            tk("[[Frise]] : les paiements au fil du mois, par moyen de paiement."),
            tk("[[Marchands]] : les achats par carte, marchand par marchand, comparés à la période précédente."),
            tk("[[Comparer]] : une période face à une autre."),
          ],
        },
        tk("Partout, un clic sur un poste, une barre ou une part de graphique ouvre les opérations qui le composent ; [[Ouvrir dans Opérations]] les montre dans la liste filtrée."),
        { note: tk("Sur téléphone, l'écran réunit le graphique des douze mois, les chiffres, la répartition, le calendrier et la frise. Les flux et les marchands sont sur ordinateur.") },
      ],
      links: [{ to: "/mois", label: ["Analyse"] }],
      words: tk("statistiques graphique dépenses par poste par catégorie où part mon argent évolution tendances mois année"),
    },
    {
      id: "calendrier-du-mois",
      title: tk("Le calendrier du mois"),
      summary: tk("Ce qui est entré, sorti et attendu, jour par jour."),
      body: [
        tk("Dans [[Analyse]] → [[Calendrier]], chaque jour porte ses mouvements marquants : entrées, charges (prélèvements et virements importants), épargne, et ce qui est encore attendu d'ici la fin du mois. Les petits achats du jour sont regroupés en un total."),
        {
          list: [
            tk("Clique sur un jour pour voir ses opérations."),
            tk("Sous la grille, [[Solde prévu :]] ajoute dans chaque jour à venir le solde prévu du compte choisi, en orange s'il passe sous son seuil."),
            tk("Sous le calendrier : les prélèvements passés ce mois-ci et ceux qui sont attendus."),
            tk("Sur téléphone : touche un jour pour lire son détail sous la grille, et glisse sur la grille pour changer de mois."),
          ],
        },
        tk("« Attendu » désigne ce qui revient chaque mois sur tes comptes — un prélèvement, un salaire, un virement — et que Pécule reconnaît dans ton historique."),
        tk("[[S'abonner##agenda]], à côté du mois, envoie dans ton agenda (Calendrier d'Apple, Google Agenda, Outlook…) ton échéancier et, si tu le veux, ce qui est attendu sur tes comptes."),
      ],
      links: [{ to: "/mois?onglet=calendrier", label: ["Analyse", "Calendrier"] }],
      words: tk("agenda jour par jour prélèvements attendus à venir prévision mensuel"),
    },
    {
      id: "frise",
      title: tk("La frise des paiements"),
      summary: tk("Tous les paiements du mois sur une ligne de temps, et ce qu'il reste au fil des jours."),
      body: [
        tk("Dans [[Analyse]] → [[Frise]], chaque opération est une bulle posée à sa date, dans le couloir de son moyen de paiement : entrées, prélèvements, carte, virements, espèces, frais, épargne. La taille de la bulle suit le montant."),
        tk("Sous les couloirs, la courbe [[Reste du mois]] cumule les entrées moins les sorties ; elle se prolonge en pointillé avec ce qui est encore attendu."),
        {
          list: [
            tk("Un anneau vide : un achat par carte pas encore prélevé."),
            tk("Un contour en pointillé : un mouvement attendu."),
            tk("Clique sur un jour ou sur une bulle pour ouvrir les opérations."),
          ],
        },
        tk("Pour une année, la frise se lit mois par mois."),
      ],
      links: [{ to: "/mois?onglet=frise", label: ["Analyse", "Frise"] }],
      words: tk("timeline chronologie ligne de temps paiements bulles reste du mois"),
    },
    {
      id: "comparer",
      title: tk("Comparer deux périodes"),
      summary: tk("Un mois face au précédent, à l'an dernier, à une moyenne ou à des dates libres."),
      body: [
        tk("Ouvre [[Analyse]] → [[Comparer]] ; sur téléphone, le bouton [[Comparer avec une autre période]] de l'écran [[Analyse]]."),
        {
          steps: [
            tk("Choisis la période : un mois, une année, ou [[Dates libres]] pour deux dates quelconques."),
            tk("Choisis la référence : [[Mois précédent]], [[L'an dernier]], [[Moyenne 3 mois]], [[Moyenne 6 mois]], [[Moyenne 12 mois]] ou [[Autre période]]."),
            tk("Lis les écarts : dépenses, revenus, épargne et solde, puis les dépenses poste par poste."),
          ],
        },
        tk("En vert : moins dépensé que la référence. Les dépenses sont nettes des remboursements, et les mouvements internes sont exclus. Un clic sur un poste ouvre ses opérations."),
      ],
      links: [{ to: "/comparer", label: ["Comparer"] }],
      words: tk("comparaison écart évolution par rapport au mois dernier année précédente moyenne différence"),
    },
    {
      id: "budget",
      title: tk("Le budget : revenus, charges fixes, reste à vivre"),
      summary: tk("Ce qui rentre chaque mois, ce qui est déjà engagé, et ce qu'il reste."),
      body: [
        tk("L'écran [[Budget]] part de quatre chiffres :"),
        {
          list: [
            tk("[[Revenus du foyer]] : les revenus mensuels nets que tu as renseignés (salaires, loyers…)."),
            tk("[[Charges fixes]] : la somme, ramenée au mois, de tes engagements en cours."),
            tk("[[Reste après charges fixes]] : ce qu'il reste chaque mois pour tout le reste."),
            tk("[[Reste réel]] : les revenus moins ce que tu dépenses vraiment par mois, sur la période que tu choisis — douze mois au départ."),
          ],
        },
        tk("Sous ces chiffres, la carte [[Reste réel, mois par mois]] te laisse choisir avec quoi te comparer :"),
        {
          list: [
            tk("[[3 mois]] : la moyenne des trois derniers mois complets. Elle réagit vite, mais un seul gros paiement y pèse pour un tiers."),
            tk("[[12 mois]] : la moyenne des douze derniers mois complets, le choix de départ. Ce qui ne tombe qu'une fois par an — une taxe, une régularisation — y compte pour un douzième."),
            tk("[[Depuis janvier]] : la moyenne des mois complets de l'année en cours ; en janvier, celle de l'année qui vient de finir."),
            tk("[[Mois type]] : le mois médian des douze derniers — autant de mois au-dessus que de mois en dessous. Un mois exceptionnel ne le déplace pas."),
          ],
        },
        tk("Tu choisis aussi les revenus : [[Revenus saisis]], ceux que tu as renseignés dans le budget, ou [[Revenus réels]], ce qui est vraiment entré sur les mêmes mois — salaires, remboursements, primes, apports d'un autre compte. Avec les revenus saisis, un remboursement manque d'un côté alors que la dépense qu'il a payée est comptée de l'autre ; les revenus réels comparent ce qui est entré à ce qui est sorti."),
        tk("Une barre par mois montre ce qui est resté, ou ce qui a manqué, sur les douze derniers mois ; le trait en pointillé marque le chiffre retenu, et une ligne le compare aux mêmes mois un an plus tôt. Rien n'est écarté du calcul : une dépense exceptionnelle reste comptée, c'est la période qui la pondère. Tant que ton historique est plus court que la période choisie, la moyenne porte sur les mois complets qu'il couvre, et l'écran le dit."),
        tk("Ton choix te suit sur tous tes appareils, et l'assistant lit le même chiffre. Le tableau des dépenses réelles par poste, plus bas, suit la même période."),
        tk("Viennent ensuite les [enveloppes](/manuel/enveloppes) du mois, la liste des [engagements](/manuel/engagements), les revenus du foyer, et tes dépenses réelles par poste."),
        tk("Les revenus du foyer se renseignent avec l'assistant : « ajoute mon salaire de 2 400 par mois », « modifie mon bonus de cette année ». Il te montre le changement avant de l'enregistrer."),
      ],
      links: [{ to: "/budget", label: ["Budget"] }],
      words: tk("reste à vivre reste réel charges fixes frais fixes revenus salaire budget mensuel prévisionnel comparer période douze mois mois type médiane revenus réels"),
    },
    {
      id: "engagements",
      title: tk("Suivre ses engagements"),
      summary: tk("Crédits, assurances, abonnements, impôts : ce qui revient, combien, jusqu'à quand."),
      body: [
        tk("Un engagement est une dépense qui revient : crédit, assurance, contrat ou abonnement, taxe, garde, budget courant. Leur total, ramené au mois, forme les charges fixes."),
        {
          steps: [
            tk("Sur [[Budget]], touche [[Ajouter]]."),
            tk("Donne l'intitulé, le groupe (Logement, Télécom…), le type, et le montant par mois ou par an."),
            tk("Si tu les connais : la date de fin, la date de renouvellement et le préavis en jours."),
            tk("Touche [[Enregistrer]]."),
          ],
        },
        {
          list: [
            tk("[[Par groupe]] ou [[Par type]] range la liste par le groupe que tu as donné à chaque engagement, ou par son type : crédit, assurance, contrat ou abonnement… Chaque section donne le nombre d'engagements en cours, leur total par mois et le même sur un an."),
            tk("[[Par type]] répond à « combien me coûtent toutes mes assurances ? » : habitation, voiture, mutuelle, téléphone y sont réunies, quel que soit leur groupe. Le rangement choisi est gardé par l'appareil."),
            tk("Touche un engagement pour le modifier ou le supprimer. Un engagement au statut [[Résilié]] ou [[Non compté]] reste dans la liste, barré, sans compter dans les charges fixes."),
            tk("Quand Pécule reconnaît le prélèvement dans tes opérations, l'engagement affiche la date et le montant du dernier."),
            tk("Si ce dernier prélèvement ne bouge plus alors qu'il est passé, relie l'engagement à son prélèvement le plus récent, depuis la fiche de l'opération ou en le demandant à l'assistant : voir [Nommer un prélèvement](/manuel/nommer-un-prelevement)."),
            tk("Un contrat prélevé en plusieurs fois le même mois — l'électricité et le gaz d'un même fournisseur, par exemple — reste un seul engagement : il affiche alors le total du mois et le nombre de prélèvements. Ce qui désigne ses opérations est son [[Motif du libellé bancaire (pour le retrouver)]], quel que soit leur montant."),
            tk("Un renouvellement et son préavis apparaissent dans l'échéancier."),
            tk("L'assistant sait retirer un engagement saisi deux fois ou créé par erreur : il dit lequel, et tu confirmes. Ses opérations gardent leur nom et leur catégorie. Pour un contrat qui s'arrête, choisis plutôt le statut [[Résilié]] : la ligne garde son historique."),
            tk("Il sait aussi corriger ce qu'une ligne dit d'elle-même — son intitulé, son type, son groupe, sa catégorie : « les livres numériques ne sont pas un abonnement, range-les en budget courant ». Il montre ce qui change, et tu confirmes ; la ligne garde ses notes et ses prélèvements."),
            tk("[[Comparer à une offre]], sur une assurance, un abonnement ou un crédit, demande à l'assistant de comparer un devis à ce contrat."),
          ],
        },
        { tip: tk("Depuis la fiche d'un prélèvement, [[Nommer ce prélèvement]] crée l'engagement en un geste.") },
      ],
      links: [{ to: "/budget", label: ["Budget"] }],
      words: tk("abonnement contrat assurance crédit charge fixe récurrent mensualité résilier préavis renouvellement par type par groupe sous-total total des assurances combien coûtent mes assurances par an"),
    },
    {
      id: "enveloppes",
      title: tk("Fixer des enveloppes de dépenses"),
      summary: tk("Un plafond mensuel par poste ou par catégorie, avec une alerte avant de le dépasser."),
      body: [
        {
          steps: [
            tk("Sur [[Budget]], dans [[Enveloppes du mois]], touche [[Enveloppe]]."),
            tk("Choisis [[Poste]] ou [[Catégorie]], puis lequel : Pécule rappelle ta moyenne des trois derniers mois et la propose comme plafond."),
            tk("Ajuste le plafond mensuel et le seuil d'alerte (80 % d'origine)."),
            tk("Touche [[Enregistrer]]."),
          ],
        },
        tk("La jauge se remplit au fil du mois : ce qui est dépensé, ce qu'il reste, et, passé les premiers jours, une estimation de la fin de mois. Elle change de couleur au seuil d'alerte, puis passe au rouge au-delà du plafond."),
        {
          list: [
            tk("Touche une jauge pour voir ses opérations du mois ou supprimer l'enveloppe."),
            tk("Les enveloppes les plus entamées sont aussi sur le tableau de bord."),
            tk("Une notification prévient quand une enveloppe atteint son seuil ou est dépassée, si ce type est activé sur l'appareil."),
          ],
        },
        { tip: tk("L'assistant sait créer une enveloppe : « mets une enveloppe de 400 par mois sur les courses ».") },
      ],
      links: [{ to: "/budget#enveloppes", label: ["Budget", "Enveloppes du mois"] }],
      words: tk("plafond limite budget par poste par catégorie dépassement alerte jauge enveloppe mensuelle"),
    },
    {
      id: "objectifs",
      title: tk("Objectifs d'épargne"),
      summary: tk("Un projet, un montant, une date : Pécule suit l'avancement et dit combien verser chaque mois."),
      body: [
        {
          steps: [
            tk("Ouvre [[Objectifs]] et touche [[Objectif]]."),
            tk("Donne un nom, le montant visé et, si tu veux, la date."),
            tk("Choisis le suivi : relie l'objectif à un livret ou à un placement de ton patrimoine — l'avancement suit alors sa valeur — ou saisis toi-même ce qui est déjà mis de côté."),
            tk("Touche [[Enregistrer]]."),
          ],
        },
        tk("Chaque objectif montre son avancement, ce qu'il reste à réunir et, quand une date est fixée, le versement mensuel pour la tenir. Touche-le pour le modifier ou le supprimer."),
        { note: tk("Les trois premiers objectifs sont rappelés sur le tableau de bord ; le calendrier du mois suit le premier.") },
      ],
      links: [{ to: "/objectifs", label: ["Objectifs"] }],
      words: tk("épargner projet voyage travaux apport mettre de côté économies objectif versement mensuel"),
    },
    {
      id: "soldes-a-venir",
      title: tk("Soldes à venir"),
      summary: tk("Le solde prévu de chaque compte sur les 31 prochains jours."),
      body: [
        tk("L'écran [[Soldes à venir]] part du solde du jour de chaque compte et y ajoute ce qui est attendu sur ce compte : ce qui y revient chaque mois (prélèvements, virements, salaire, mouvements entre comptes) et le relevé d'une carte à débit différé."),
        {
          list: [
            tk("La courbe montre le solde prévu ; la ligne en pointillé est le seuil du compte, et le point marque le plus bas des jours à venir."),
            tk("Sous la courbe, [[Sorties]] et [[Entrées]] additionnent ce qui est attendu, et le troisième chiffre donne le solde au dernier jour de la prévision."),
            tk("[[Mouvements attendus]] est l'échéancier du compte : un jour après l'autre, chaque mouvement avec le logo de sa marque ou l'icône de sa catégorie, et à droite le solde une fois ce jour passé. Un prélèvement en retard est rangé à aujourd'hui ; le jour le plus bas porte une pastille pleine, et un jour sous le seuil est teinté."),
            tk("Sur un écran large, la courbe reste à gauche pendant que tu lis l'échéancier. Survole un jour de l'échéancier : il se montre sur la courbe. Survole la courbe : sa bulle dit ce qui est attendu ce jour-là."),
            tk("Les comptes qui passeraient sous leur seuil viennent en premier, avec ce qu'il manquerait pour rester au-dessus."),
          ],
        },
        tk("[[Régler l'alerte]], en haut, mène au réglage du seuil et du délai de prévenance : voir [Être prévenu d'un solde bas](/manuel/alerte-solde-bas)."),
        { warning: tk("Les achats du quotidien ne sont pas devinés : c'est une estimation des engagements connus, à lire comme « au mieux ».") },
      ],
      links: [{ to: "/soldes", label: ["Soldes à venir"] }],
      words: tk("prévision trésorerie découvert solde futur à découvert prévisionnel anticiper"),
    },
    {
      id: "alerte-solde-bas",
      title: tk("Être prévenu d'un solde bas"),
      summary: tk("Un seuil, un délai : Pécule signale un compte avant qu'il ne passe dessous."),
      body: [
        tk("Le réglage est dans [[Réglages]] → [[Notifications]], section [[Solde bas]]. Il t'est propre et vaut sur tous tes appareils."),
        {
          list: [
            tk("[[Surveiller mes soldes]] : active ou coupe la surveillance."),
            tk("[[Seuil]] : en dessous de ce montant, un compte est signalé. Un montant négatif prévient avant la limite d'un découvert autorisé."),
            tk("[[Me prévenir]] : combien de jours avant que le compte passe sous le seuil (3, 7, 14 ou 30)."),
            tk("Compte par compte : décoche un compte pour l'écarter, ou donne-lui un seuil à lui."),
          ],
        },
        tk("Un compte signalé apparaît en bandeau sur le tableau de bord du téléphone et le calendrier du mois, dans [[À traiter]], et dans le menu à côté de [[Soldes à venir]]. Le bandeau ouvre la prévision du compte ; son bouton [[Régler]] mène ici."),
        { tip: tk("Pour le recevoir en notification, active le type « Solde bas » sur l'appareil. Tu peux aussi demander à l'assistant : « préviens-moi quand le compte commun passe sous 500 ».") },
      ],
      links: [
        { to: "/reglages/notifications#solde", label: ["Réglages", "Notifications"] },
        { to: "/soldes", label: ["Soldes à venir"] },
      ],
      words: tk("alerte découvert seuil solde faible prévenir avertir compte bas notification solde"),
    },
    {
      id: "resume-semaine",
      title: tk("Le résumé de la semaine"),
      summary: tk("Chaque lundi matin, l'assistant fait le point : dépenses, faits marquants, ce qui t'attend."),
      body: [
        tk("Chaque lundi matin, l'assistant prépare pour chaque membre un résumé de sa semaine : dépenses, faits marquants, ce qui arrive. Il s'affiche sur le tableau de bord, bloc [[Résumé de la semaine]], et une notification le signale si ce type est activé sur l'appareil."),
        {
          list: [
            tk("[[Lire la suite]] déplie le texte."),
            tk("[[En parler]] ouvre la conversation avec l'assistant, pour creuser un point."),
            tk("[[Le préparer]] le demande sans attendre lundi, une fois par jour au plus."),
          ],
        },
        { note: tk("Le résumé demande un fournisseur d'IA branché : voir [Brancher un fournisseur d'IA](/manuel/brancher-ia).") },
      ],
      links: [{ to: "/", label: ["Tableau de bord"] }],
      words: tk("bilan hebdomadaire lundi récapitulatif point de la semaine synthèse"),
    },
  ],
};
