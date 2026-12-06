import { tk } from "../i18n.ts";
import type { ManualTheme } from "../manual.ts";

export const personnaliser: ManualTheme = {
  id: "personnaliser",
  title: tk("Personnaliser"),
  hint: tk("Langue, apparence, tableau de bord, notifications"),
  articles: [
    {
      id: "reglages",
      title: tk("Trouver un réglage"),
      summary: tk("Les réglages sont rangés d'après qui ils concernent : toi, le foyer, ce qui relie Pécule au reste, et Pécule lui-même."),
      body: [
        tk("Le menu de [[Réglages]] a quatre familles."),
        {
          list: [
            tk("**[[Moi]]** — ce qui ne change que pour toi, ou pour l'appareil que tu utilises : [[Mon accès]] (clés d'accès, mot de passe, autres appareils), [[Langue et apparence]], [[Notifications]], [[Assistant]] (la voix qui te répond, ce qu'il retient de toi) et [[Cet appareil]]."),
            tk("**[[Le foyer]]** — ce qui vaut pour tout le monde, et que l'administrateur règle : [[Membres]], [[Foyer]] (pays, devise, écrans affichés) et [[Classement]]."),
            tk("**[[Connexions]]** — ce qui relie Pécule au reste : [[Comptes et banques]], [[Intelligence artificielle]] (fournisseur, service vocal, dépense) et [[Accès extérieurs]] (applications reliées, raccourci, calendrier, jetons)."),
            tk("**Pécule** — l'installation elle-même : [[Mises à jour]] et [[Sauvegardes]], que seul l'administrateur voit, et [[Suivi technique]]."),
          ],
        },
        tk("[[Mode démo]] et [[Se déconnecter]] ne sont pas des réglages : ils sont au pied du menu."),
        { tip: tk("La recherche (⌘K sur ordinateur, la loupe sur téléphone) mène à chaque écran de réglages par ses mots, et à chaque réglage par son nom : « fuseau horaire », « densité », « sauvegardes automatiques ».") },
        { note: tk("Une ancienne adresse — un lien gardé, une notification déjà reçue — mène toujours au bon écran.") },
      ],
      links: [{ to: "/reglages", label: ["Réglages"] }],
      words: tk("où est le réglage menu des réglages paramètres préférences options familles compte et sécurité comptes et connexions apparence"),
    },
    {
      id: "langue",
      title: tk("Changer de langue"),
      summary: tk("Français, anglais, allemand, italien ou espagnol : la langue te suit sur tous tes appareils."),
      body: [
        {
          steps: [
            tk("Ouvre [[Réglages]] → [[Langue et apparence]]."),
            tk("Sous [[Langue]], choisis la langue voulue dans la liste."),
            tk("L'appli se recharge dans cette langue."),
          ],
        },
        tk("La langue t'est propre : chaque membre choisit la sienne. Elle vaut pour les écrans, les réponses de l'assistant, le mode vocal et les notifications. Les montants et les dates prennent le format habituel de la langue."),
        { tip: tk("Tu peux le demander à l'assistant : « mets Pécule en anglais ».") },
      ],
      links: [{ to: "/reglages/apparence#langue", label: ["Réglages", "Langue et apparence"] }],
      words: tk("english deutsch italiano español traduction traduire anglais allemand italien espagnol français language"),
    },
    {
      id: "apparence",
      title: tk("Clair, sombre, couleur et densité"),
      summary: tk("L'allure de l'appli sur cet appareil."),
      body: [
        tk("Tout se règle dans [[Réglages]] → [[Langue et apparence]], et vaut pour l'appareil que tu utilises."),
        {
          list: [
            tk("[[Auto]], [[Clair]] ou [[Sombre]] : « Auto » suit le réglage de l'appareil."),
            tk("[[Couleur]] : la couleur des boutons et des repères de l'appli, parmi huit ; le pétrole est celle d'origine."),
            tk("[[Densité]], sur ordinateur : [[Compacte]] resserre les marges et les lignes pour montrer plus d'opérations par écran, sans réduire le texte."),
          ],
        },
        tk("Le vert et le rouge restent réservés à l'argent : ce qui entre, ce qui sort. Ils vont par paire, un vert émeraude et un rouge vermillon, choisis pour rester distincts même pour qui confond le vert et le rouge. Les couleurs des graphiques ne changent pas."),
        tk("La présentation de bienvenue propose ces choix dès la première connexion, à son étape [[À ton goût]] : style, clair ou sombre, couleur, densité sur ordinateur, thèmes de l'année."),
        { tip: tk("L'assistant peut le faire pour toi : « passe en sombre », « mets la couleur océan », « affichage compact ».") },
      ],
      links: [{ to: "/reglages/apparence#apparence", label: ["Réglages", "Langue et apparence"] }],
      words: tk("thème sombre mode nuit dark mode clair couleur accent compact dense taille affichage design"),
    },
    {
      id: "styles",
      title: tk("Le style : Papier, Néon ou Carnet"),
      summary: tk("L'allure d'ensemble de l'appli, et la place de son menu."),
      body: [
        tk("Le style donne à Pécule son allure d'ensemble — son fond, ses formes, ses chiffres — et décide de la place du menu sur ordinateur. Il se choisit dans [[Réglages]] → [[Langue et apparence]], à [[Style]], et vaut pour l'appareil que tu utilises."),
        {
          list: [
            tk("[[Papier]], le style d'origine : clair ou sombre à ton choix, le menu en colonne à gauche."),
            tk("[[Néon]] : sombre et lumineux, des cartes de verre, les grands chiffres en chasse fixe. Le menu devient un dock, en bas de la fenêtre : la famille où tu es s'y ouvre sur ses écrans, les autres tiennent en une entrée. Sur téléphone, les onglets deviennent une capsule flottante."),
            tk("[[Carnet]] : une page de journal — un papier crème, les titres et les grands chiffres dans un caractère à empattements, des filets à la place des cartes ; clair ou sombre à ton choix. Le menu devient un en-tête de rubriques, en haut de la page : les familles sur une ligne, les écrans de celle où tu es sur la suivante. Les deux lignes restent sous la barre du haut quand la page défile."),
          ],
        },
        tk("Avec [[Néon]], l'appli est toujours sombre. Les thèmes de l'année ne s'appliquent ni à [[Néon]] ni à [[Carnet]] ; tes réglages sont gardés et reprennent quand tu reviens à [[Papier]]. La couleur que tu as choisie, elle, vaut dans tous les styles."),
        { tip: tk("L'assistant peut le faire pour toi : « passe en style néon », « mets le style carnet ».") },
      ],
      links: [{ to: "/reglages/apparence#apparence", label: ["Réglages", "Langue et apparence"] }],
      words: tk("style allure thème futuriste neon néon dock menu en bas disposition papier look design carnet journal rubriques menu en haut en-tête empattements sérif"),
    },
    {
      id: "themes-annee",
      title: tk("Thèmes de l'année et anniversaires"),
      summary: tk("Si tu l'actives, l'appli change d'allure aux fêtes, aux saisons et le jour d'un anniversaire."),
      body: [
        tk("Pécule peut s'habiller de lui-même au fil de l'année : fond, couleur, motif, logo et petit décor sur le tableau de bord. Les fêtes sont plus marquées ; les saisons habillent le reste de l'année. Aucun thème n'est activé au départ : c'est à toi de le choisir, appareil par appareil."),
        {
          list: [
            tk("[[Thèmes de l'année]] : [[Aucun##thème]] au départ ; choisis [[Fêtes seulement]] ou [[Fêtes et saisons]] pour les activer. Réglage de l'appareil."),
            tk("[[Voir les thèmes de l'année]] les déplie tous ; [[Aperçu]], à côté de chaque fête et de chaque saison, montre un thème sans attendre sa date."),
            tk("[[Anniversaires]] : ajoute un prénom et une date ; ce jour-là, l'appli prend les couleurs de l'anniversaire et le souhaite sur le tableau de bord, sur les appareils du foyer où les thèmes sont activés."),
          ],
        },
        tk("Pendant un thème, il remplace la couleur que tu as choisie."),
      ],
      links: [{ to: "/reglages/apparence", label: ["Réglages", "Langue et apparence"] }],
      words: tk("noël halloween pâques saison fête décor anniversaire thème saisonnier désactiver les décorations"),
    },
    {
      id: "equivalences",
      title: tk("Équivalences amusantes"),
      summary: tk("Lire une dépense en temps de travail, ou dans l'unité de la fête du moment."),
      body: [
        tk("Les équivalences donnent une autre lecture d'un montant : toute l'année, en temps de travail d'après tes bulletins de paie ; pendant un thème, dans l'unité du moment. Elles apparaissent dans la fiche d'une opération et, sur le tableau de bord, dans le bloc [[Le chiffre du moment]]."),
        tk("Aucun montant ne change : c'est seulement une autre façon de le dire."),
        tk("Pour les couper ou les remettre : [[Réglages]] → [[Langue et apparence]], section [[Équivalences amusantes]]. Le réglage t'est propre et vaut sur tous tes appareils, assistant compris."),
        { note: tk("Les unités des thèmes ont un prix fixé en euros : dans une autre devise, seule l'équivalence en temps de travail s'affiche.") },
      ],
      links: [{ to: "/reglages/apparence", label: ["Réglages", "Langue et apparence"] }],
      words: tk("fun heures de travail chiffre du moment équivalent ludique désactiver"),
    },
    {
      id: "logo-icone",
      title: tk("Logo et icône de l'écran d'accueil"),
      summary: tk("Choisir le fond du coffre, et l'icône de l'appli installée."),
      body: [
        tk("Dans [[Réglages]] → [[Langue et apparence]] :"),
        {
          list: [
            tk("[[Logo]] : le fond du coffre affiché dans l'appli et dans l'onglet du navigateur. Pendant un thème, il prend le décor du moment."),
            tk("[[Icône sur l'écran d'accueil]] : l'icône de l'appli installée — comme le logo, ou celle d'un thème ; [[Choisir une icône]] déplie les choix."),
            tk("Dans l'appli pour Mac, ce choix s'appelle [[Icône dans le Dock]] : l'icône y change aussitôt, et y reste tant que Pécule est ouvert. Une fois l'appli quittée, le Dock montre de nouveau le coffre d'origine."),
            tk("Dans l'appli pour Windows, il s'appelle [[Icône dans la barre des tâches]], et suit la même règle : l'icône change tant que Pécule est ouvert, puis reprend le coffre d'origine."),
          ],
        },
        { warning: tk("L'iPhone garde l'icône du jour où Pécule a été ajouté à l'écran d'accueil. Pour en changer : ouvre Pécule dans Safari, choisis l'icône, supprime l'ancienne de l'écran d'accueil, puis ajoute Pécule de nouveau. Il faudra te reconnecter et réactiver les notifications.") },
        { note: tk("Sur Mac, Safari lit l'icône à l'ouverture de la page : après ton choix, recharge la page, puis Fichier → « Ajouter au Dock ». Une icône déjà dans le Dock garde son dessin : supprime-la d'abord.") },
      ],
      links: [{ to: "/reglages/apparence", label: ["Réglages", "Langue et apparence"] }],
      words: tk("icône app logo coffre fond écran d'accueil dock mac changer l'icône"),
    },
    {
      id: "personnaliser-accueil",
      title: tk("Personnaliser le tableau de bord"),
      summary: tk("Déplacer les cartes, régler leur largeur, en ajouter, en retirer, ou repartir d'un modèle."),
      body: [
        tk("Sur ordinateur, le tableau de bord s'arrange directement à l'écran. Le bouton rond à côté de [[Synchroniser]], [[Modifier le tableau de bord]], ouvre le [[Mode construction]] : chaque carte et chaque chiffre clé prend un cadre en pointillés et une petite barrette."),
        {
          list: [
            tk("Déplacer : saisis une carte n'importe où et glisse-la ; les autres s'écartent à mesure. Près du haut ou du bas de la fenêtre, la page défile. La touche Échap pendant le geste la remet où elle était."),
            tk("Régler la largeur : les quatre petits dessins de la barrette — [[Un tiers]], [[La moitié]], [[Deux tiers]], [[Toute la largeur]]. Certaines cartes ont besoin de place et n'en proposent que deux ou trois. Une rangée qui n'est pas pleine s'étire pour ne laisser aucun trou : une carte seule sur sa rangée en prend toute la largeur."),
            tk("Alléger : sur les cartes qui ont deux formes — [[Comptes]], [[Dernières opérations]], [[Prochaines échéances]], [[Dépenses du mois par poste]], [[Répartition du patrimoine]] —, le bouton aux deux flèches de la barrette, [[Réduire à l'essentiel]], remplace la liste par ce qui se lit d'un coup d'œil : un anneau, une barre, quelques lignes. [[Montrer le détail]] rend la liste complète."),
            tk("Retirer : la croix de la barrette. Rien n'est supprimé, la carte attend dans [[Ajouter]]."),
            tk("Ajouter : [[Ajouter]] liste les chiffres clés et les cartes absents. Un clic pose l'élément à la fin ; tu peux aussi le tirer hors du tiroir et le lâcher à sa place."),
            tk("Au clavier : la poignée de la barrette déplace la carte avec les flèches, et les boutons [[Placer avant]] et [[Placer après]] font de même."),
          ],
        },
        tk("Rien n'est enregistré avant [[Terminé]] ; [[Annuler]] rend le tableau de bord d'avant. Si tu changes d'écran ou recharges la page en cours de route, tu retrouves ta construction au retour. Pendant la construction, les cartes ne réagissent pas aux clics : on ne risque pas d'ouvrir un écran en voulant les déplacer."),
        tk("Les modèles : [[Modèles]], dans la barre du mode construction, propose cinq points de départ, chacun en peu de cartes. En choisir un remplace l'agencement en cours ; tu le modifies ensuite librement, et ce qu'il ne montre pas attend dans [[Ajouter]]."),
        {
          list: [
            tk("[[Essentiel]] : le moins possible à lire. Quatre chiffres, la courbe du patrimoine, l'anneau des dépenses, les comptes en bref et ce qui demande ton attention : tout tient sur un écran. C'est le tableau de bord de départ, celui qu'on a tant qu'on n'a rien arrangé."),
            tk("[[Vue d'ensemble]] : un peu de tout — comptes, dépenses, patrimoine et ce qui arrive. Plus fourni, sur deux écrans."),
            tk("[[Quotidien]] : combien j'ai, là, maintenant ? La carte [[Comptes]] en tête, comme l'appli d'une banque, puis ce qui est à traiter, les sept prochains jours, les dernières opérations et les échéances."),
            tk("[[Budget##modèle]] : est-ce que je tiens mon mois ? Où part l'argent, les enveloppes, les dépenses par poste, le résumé de la semaine."),
            tk("[[Patrimoine##modèle]] : où je vais ? L'évolution du patrimoine net, sa répartition, les comptes et les crédits, les objectifs d'épargne."),
          ],
        },
        { tip: tk("Tu peux aussi le demander à l'assistant : « mets-moi le tableau de bord Quotidien ». Il applique le modèle après ta confirmation.") },
        tk("L'agencement du tableau de bord est gardé par Pécule, pour toi seul : tu le retrouves sur tous tes ordinateurs, et chaque membre du foyer a le sien."),
        tk("Sur téléphone, [[Modifier le tableau de bord]], tout en bas de l'écran, ouvre le même mode : un appui long sur un bloc le saisit, et tu le glisses plus haut ou plus bas. Sa barrette porte une poignée, les flèches [[Monter]] et [[Descendre]] et une croix pour le retirer ; [[Ajouter]] remet un bloc retiré, dont [[Patrimoine net]], qui n'est pas sur le tableau de bord d'origine. [[Terminé]] enregistre."),
        tk("[[Partir d'un modèle]] propose les mêmes modèles, en une colonne. [[Essentiel]], le modèle de départ, tient en quatre blocs, dont [[Comptes en bref]] — un total par groupe et une barre — et [[À traiter]] ; [[Quotidien]] ouvre sur le bloc [[Comptes]] — les comptes comme sur l'appli d'une banque, chacun avec ses cartes à débit différé —, puis ce qui est disponible, dépensé et attendu ; [[Vue d'ensemble]] aligne dix blocs, comme le tableau de bord du téléphone avant les modèles."),
        tk("Sur téléphone, l'agencement est mémorisé sur l'appareil : il ne suit pas celui de l'ordinateur, et un modèle choisi sur l'ordinateur se choisit aussi sur le téléphone."),
      ],
      links: [{ to: "/", label: ["Tableau de bord"] }],
      words: tk("blocs cartes widgets réorganiser déplacer glisser appui long masquer retirer ajouter ordre disposition agencement largeur modèle template mode construction modifier page d'accueil"),
    },
    {
      id: "notifications",
      title: tk("Recevoir des notifications"),
      summary: tk("Activer les alertes sur un appareil et choisir lesquelles recevoir."),
      body: [
        {
          steps: [
            tk("Ouvre [[Réglages]] → [[Notifications]]."),
            tk("Sous [[Notifications de cet appareil]], touche [[Activer sur cet appareil]] et accepte la demande du navigateur."),
            tk("Coche les types à recevoir, puis touche [[Essai]] pour vérifier."),
          ],
        },
        {
          list: [
            tk("Opérations à classer, le soir."),
            tk("Prélèvement nouveau ou inhabituel."),
            tk("Solde bas, aujourd'hui ou à venir."),
            tk("Loyer pas encore reçu."),
            tk("Échéances à sept jours et tâches du jour."),
            tk("Garantie qui expire dans 30 jours."),
            tk("Enveloppe à son seuil d'alerte ou dépassée."),
            tk("Résumé de la semaine, le lundi matin."),
            tk("Coût de l'IA à 80 % du [plafond du mois](/manuel/assistant-cout), puis quand il est atteint — pour l'administrateur du foyer."),
          ],
        },
        tk("Le réglage vaut pour l'appareil : active les notifications sur chacun de ceux où tu veux les recevoir. Les dernières notifications reçues sont rappelées dans la même section."),
        tk("Le même écran règle ce que Pécule te signale sans notification, dans [[À traiter]] et par les pastilles du menu : voir [À traiter](/manuel/a-traiter)."),
        { warning: tk("Sur iPhone et iPad, il faut d'abord installer Pécule sur l'écran d'accueil, puis l'ouvrir depuis son icône. Activer les notifications demande ton accord sur l'appareil : l'assistant ne peut pas le faire à ta place. Indisponible en mode démo.") },
        { tip: tk("Une fois les notifications activées, l'assistant peut activer ou couper un type pour toi, sur tous tes appareils ou sur un seul : « ne m'envoie plus le résumé de la semaine sur l'iPhone ».") },
      ],
      links: [{ to: "/reglages/notifications#notifications", label: ["Réglages", "Notifications"] }],
      words: tk("alertes push notifier prévenir activer désactiver les notifications iphone"),
    },
    {
      id: "ouverture-instantanee",
      title: tk("Ouverture instantanée et hors ligne"),
      summary: tk("L'appli s'ouvre tout de suite, même sans réseau, sur les dernières données connues."),
      body: [
        tk("Pécule garde sur l'appareil les dernières données de synthèse — soldes, mois, patrimoine, budget, opérations récentes — pendant sept jours au plus. L'appli s'ouvre ainsi sans attendre et, sans réseau, un bandeau signale que ce sont les dernières données connues."),
        {
          list: [
            tk("Ces données sont effacées à la déconnexion."),
            tk("Les factures, les documents et les conversations ne sont jamais gardés sur l'appareil."),
          ],
        },
        tk("Pour le couper : [[Réglages]] → [[Cet appareil]], [[Ouverture instantanée]]. Les données gardées sont alors effacées de l'appareil."),
      ],
      links: [{ to: "/reglages/appareil#hors-ligne", label: ["Réglages", "Cet appareil"] }],
      words: tk("hors connexion offline cache sans réseau avion rapide données sur l'appareil"),
    },
    {
      id: "installer-telephone",
      title: tk("Installer Pécule sur son téléphone"),
      summary: tk("Ajouter Pécule à l'écran d'accueil pour l'ouvrir comme une appli."),
      body: [
        tk("Pécule s'utilise dans le navigateur et s'installe sur l'écran d'accueil, sans passer par un magasin d'applications."),
        {
          steps: [
            tk("Sur iPhone ou iPad, ouvre l'adresse de ton Pécule dans Safari."),
            tk("Touche Partager, puis « Sur l'écran d'accueil »."),
            tk("Ouvre Pécule depuis sa nouvelle icône et connecte-toi avec ta clé d'accès."),
          ],
        },
        {
          list: [
            tk("L'appli installée s'ouvre en plein écran, et le retour se fait en balayant depuis le bord gauche."),
            tk("C'est elle qui peut recevoir les notifications sur iPhone."),
            tk("Sur Android ou sur ordinateur, le navigateur propose l'installation dans son menu."),
          ],
        },
        { tip: tk("Pour déposer un fichier depuis une autre appli de l'iPhone, voir [Envoyer un fichier depuis l'iPhone](/manuel/raccourci-iphone).") },
      ],
      links: [{ to: "/reglages/notifications", label: ["Réglages", "Notifications"] }],
      words: tk("installer application pwa écran d'accueil ajouter à l'écran d'accueil app store télécharger l'appli mobile"),
    },
    {
      id: "appli-mac",
      title: tk("L'appli pour Mac"),
      summary: tk("Pécule sur ton Mac, avec sa propre base : ce qui change par rapport à un Pécule installé sur un serveur."),
      body: [
        tk("Au premier lancement, l'appli demande où vivront tes données. [[Sur cet ordinateur]] : Pécule et sa base tournent sur ton Mac, et rien n'en sort. [[Mon Pécule en ligne]] : tu donnes l'adresse d'un Pécule déjà installé sur un serveur, et l'appli en devient la fenêtre — tes données restent sur ce serveur, rien n'est copié ni gardé sur l'ordinateur, et il n'y a aucune synchronisation entre les deux."),
        tk("Le titre de la fenêtre dit toujours où sont les données : « sur cet ordinateur », ou le nom du serveur. « [[Changer de Pécule…]] », dans le menu Pécule ou dans [[Réglages]] → [[Cet appareil]], [[Où sont tes données]], ouvre un écran qui montre, par un schéma, où l'appli est reliée en ce moment et où elle le serait. Rien ne bouge tant que tu n'as pas choisi : [[Y rester]] te ramène où tu étais. Si tu passes en ligne, le Pécule de l'ordinateur se met en pause et t'attend, intact ; celui d'un serveur reste sur son serveur. Pour porter tes données de l'un à l'autre, fais une sauvegarde complète puis restaure-la."),
        tk("Sur cette question, sous [[Reprendre le Pécule de cet ordinateur]], « [[Effacer ce Pécule…]] » met à la corbeille du Mac tout ce que ce Pécule garde sur l'ordinateur : comptes, opérations, documents, réglages, et les sauvegardes gardées ici. Tant que la corbeille n'est pas vidée, il peut encore être repris ; ensuite, il est perdu. Un Pécule en ligne n'est pas touché."),
        tk("Dans l'appli pour Mac, Pécule et sa base tournent sur ton ordinateur : rien ne sort de la machine, et il n'y a ni serveur à tenir ni commande à lancer."),
        {
          list: [
            tk("Ton accès se protège par un mot de passe, à choisir dans [[Réglages]] → [[Mon accès]] ; sans lui, Pécule s'ouvre sur cet ordinateur sans rien demander."),
            tk("Mot de passe oublié : ouvre le menu Aide de l'appli, puis « [[Mot de passe oublié…]] »."),
            tk("Fermer la fenêtre ne quitte pas l'appli ; « [[Quitter Pécule]] » arrête tout. Pécule ne synchronise que lorsqu'il est ouvert."),
            tk("Quand une version plus récente est publiée, l'accueil l'annonce : [[Mettre à jour]] l'installe — l'appli la télécharge, vérifie sa signature et se rouvre. Le même bouton est dans [[Réglages]] → [[Mises à jour]], et le menu Pécule, « [[Rechercher une mise à jour…]] », pose la question à tout moment."),
            tk("Quand tu relies ta banque, l'accord se donne dans une fenêtre à part, qui se referme d'elle-même."),
            tk("Pour voir tout Pécule en plus petit ou en plus grand : [[Réglages]] → [[Langue et apparence]], [[Taille de l'affichage]], ou le menu Présentation de l'appli (⌘+ et ⌘−). L'appli retient ton choix d'une ouverture à l'autre."),
            tk("La barre des menus du Mac, en haut de l'écran, mène partout. [[Aller##menu]] ouvre chaque écran de Pécule, les plus courants par un raccourci, de ⌘1 à ⌘9 — le menu les écrit pour ton clavier : sur un clavier français, ce sont les touches des chiffres, sans Maj. « [[Réglages…]] » (⌘,) est dans le menu Pécule, « [[Rechercher…]] » dans [[Édition]] ; l'assistant, le menu replié et les montants masqués dans [[Présentation##menu]] ; le manuel et les [[Raccourcis clavier]] dans [[Aide]]. Un écran que ton foyer a retiré y est grisé."),
            tk("La fenêtre garde sa taille et l'endroit où tu la poses : à la prochaine ouverture, elle est là où tu l'as laissée, comme tu l'as laissée. Sur un écran plus petit, elle se fait à sa mesure ; si l'écran où elle était n'est plus branché, elle s'ouvre sur celui que tu as."),
          ],
        },
        { warning: tk("Tes données ne sont que sur ce Mac : active les sauvegardes dans [[Réglages]] → [[Sauvegardes]], et la copie hors de l'ordinateur si tu le peux — c'est la seule qui protège de la perte du Mac.") },
        tk("Les notifications s'activent dans [[Réglages]] → [[Notifications]], [[Activer sur cet ordinateur]] : le Mac demande une fois son accord, puis les alertes arrivent par son centre de notifications, avec les mêmes choix que sur un téléphone. Elles arrivent tant que Pécule est ouvert, fenêtre fermée comprise ; une fois l'appli quittée, plus rien n'arrive. La question du Mac ne reste que quelques secondes, en haut à droite de l'écran, et vaut un refus si elle reste sans réponse : les notifications se rétablissent alors dans les réglages du Mac, à la rubrique Notifications, et l'écran de Pécule termine l'activation de lui-même."),
        { note: tk("Reliée à un Pécule en ligne, l'appli est annoncée de même quand elle est en retard sur la version publiée, à chaque membre qui s'en sert : [[Mettre à jour]] ne touche qu'à l'appli de cet ordinateur, qui demande d'abord ton accord — jamais au serveur, que son administrateur met à jour de son côté.") },
        { note: tk("Sur un Pécule en ligne, la fenêtre de l'appli ne sait pas présenter une clé d'accès, mais ton navigateur si. Sur l'écran de connexion, [[Se connecter avec le navigateur]] l'ouvre sur ton Pécule : tu t'y connectes comme d'habitude, tu vérifies que le code affiché est celui que montre l'appli, puis [[Ouvrir l'appli]] te ramène dans l'appli, connecté. Un mot de passe, si tu en as choisi un, marche aussi.") },
        { note: tk("L'appli pour Mac ne s'ouvre pas depuis un téléphone : pour cela, il faut un Pécule installé sur un serveur. Une sauvegarde complète se restaure de l'un à l'autre.") },
      ],
      links: [
        { to: "/reglages/acces", label: ["Réglages", "Mon accès"] },
        { to: "/reglages/sauvegardes", label: ["Réglages", "Sauvegardes"] },
        { to: "/reglages/appareil#lieu", label: ["Réglages", "Cet appareil"] },
      ],
      words: tk("mac macos bureau desktop ordinateur appli de bureau application dock quitter fenêtre mise à jour de l'appli barre des menus menu aller zoom zoomer dézoomer taille de l'affichage plus petit plus grand notifications alertes centre de notifications changer de pécule réinitialiser remise à zéro effacer supprimer corbeille passer en ligne clé d'accès passkey se connecter avec le navigateur"),
    },
    {
      id: "appli-windows",
      title: tk("L'appli pour Windows"),
      summary: tk("Pécule sur ton PC, avec sa propre base : ce qui change par rapport à un Pécule installé sur un serveur, et par rapport à l'appli pour Mac."),
      body: [
        tk("C'est la même appli que [celle du Mac](/manuel/appli-mac). Au premier lancement, elle demande où vivront tes données. [[Sur cet ordinateur]] : Pécule et sa base tournent sur ton PC, et rien n'en sort. [[Mon Pécule en ligne]] : elle devient la fenêtre d'un Pécule déjà installé sur un serveur, sans rien copier ni garder sur l'ordinateur. « [[Changer de Pécule…]] » est dans le menu Fichier de l'appli, et dans [[Réglages]] → [[Cet appareil]], [[Où sont tes données]]."),
        tk("Elle s'installe par son installateur, dans ton compte Windows et sans droits d'administrateur. Au premier lancement de l'installateur, Windows prévient qu'il n'en connaît pas l'éditeur : il n'est pas signé par un certificat payant. Le guide de l'appli, sur le site du projet, dit comment vérifier que le fichier est bien celui que le projet a publié."),
        {
          list: [
            tk("Fermer la fenêtre quitte l'appli et arrête Pécule avec elle : Windows n'a pas de Dock pour la rappeler. Pécule ne synchronise, et n'envoie d'alertes, que tant que sa fenêtre est ouverte — réduite dans la barre des tâches, elle l'est encore."),
            tk("Ton accès se protège par un mot de passe, à choisir dans [[Réglages]] → [[Mon accès]] ; sans lui, Pécule s'ouvre sur cet ordinateur sans rien demander."),
            tk("Mot de passe oublié : ouvre le menu Aide de l'appli, puis « [[Mot de passe oublié…]] »."),
            tk("Quand une version plus récente est publiée, l'accueil l'annonce : [[Mettre à jour]] l'installe — l'appli télécharge l'installateur de cette version, vérifie sa signature et se ferme ; l'installateur la remplace, puis la rouvre. Le même bouton est dans [[Réglages]] → [[Mises à jour]], et le menu Aide, « [[Rechercher une mise à jour…]] », pose la question à tout moment."),
            tk("Quand tu relies ta banque, l'accord se donne dans une fenêtre à part, qui se referme d'elle-même."),
            tk("Pour voir tout Pécule en plus petit ou en plus grand : [[Réglages]] → [[Langue et apparence]], [[Taille de l'affichage]], ou le menu Affichage de l'appli (Ctrl + et Ctrl −). L'appli retient ton choix d'une ouverture à l'autre."),
            tk("La fenêtre garde sa taille et l'endroit où tu la poses : à la prochaine ouverture, elle est là où tu l'as laissée, comme tu l'as laissée. Sur un écran plus petit, elle se fait à sa mesure ; si l'écran où elle était n'est plus branché, elle s'ouvre sur celui que tu as."),
            tk("L'icône de l'appli dans la barre des tâches suit le logo que tu choisis : [[Réglages]] → [[Langue et apparence]], [[Icône dans la barre des tâches]]."),
          ],
        },
        { warning: tk("Tes données ne sont que sur ce PC : active les sauvegardes dans [[Réglages]] → [[Sauvegardes]], et la copie hors de l'ordinateur si tu le peux — c'est la seule qui protège de la perte du PC.") },
        tk("Les notifications s'activent dans [[Réglages]] → [[Notifications]], [[Activer sur cet ordinateur]]. Windows ne pose pas de question : les alertes arrivent aussitôt par son centre de notifications, avec les mêmes choix que sur un téléphone, et un clic ouvre l'écran concerné. Elles n'arrivent que tant que la fenêtre de Pécule est ouverte. Si rien n'arrive, elles sont coupées dans les paramètres de Windows, à Système → Notifications : l'écran de Pécule le dit, et tu les y rétablis."),
        tk("Sur la question du premier lancement, sous [[Reprendre le Pécule de cet ordinateur]], « [[Effacer ce Pécule…]] » met à la corbeille de Windows tout ce que ce Pécule garde sur l'ordinateur : comptes, opérations, documents, réglages, et les sauvegardes gardées ici. Tant que la corbeille n'est pas vidée, il peut encore être repris ; ensuite, il est perdu. Un Pécule en ligne n'est pas touché."),
        { note: tk("Désinstaller l'appli — dans les paramètres de Windows, à Applications — ne touche pas à tes données : elles restent sur le PC, dans le dossier de ton compte, et une appli réinstallée les retrouve. Seul « [[Effacer ce Pécule…]] » les efface.") },
        { note: tk("Reliée à un Pécule en ligne, l'appli est annoncée de même quand elle est en retard sur la version publiée, à chaque membre qui s'en sert : [[Mettre à jour]] ne touche qu'à l'appli de cet ordinateur, qui demande d'abord ton accord — jamais au serveur, que son administrateur met à jour de son côté.") },
        { note: tk("Une version de Pécule peut être publiée sans l'appli pour Windows, quand celle-ci n'a pas passé tous ses essais : elle ne t'est alors pas annoncée, et l'appli attend la version suivante.") },
        { note: tk("Sur un Pécule en ligne, la fenêtre de l'appli ne sait pas présenter une clé d'accès, mais ton navigateur si. Sur l'écran de connexion, [[Se connecter avec le navigateur]] l'ouvre sur ton Pécule : tu t'y connectes comme d'habitude, tu vérifies que le code affiché est celui que montre l'appli, puis [[Ouvrir l'appli]] te ramène dans l'appli, connecté. Un mot de passe, si tu en as choisi un, marche aussi.") },
        { note: tk("L'appli pour Windows ne s'ouvre pas depuis un téléphone : pour cela, il faut un Pécule installé sur un serveur. Une sauvegarde complète se restaure de l'un à l'autre.") },
      ],
      links: [
        { to: "/reglages/acces", label: ["Réglages", "Mon accès"] },
        { to: "/reglages/sauvegardes", label: ["Réglages", "Sauvegardes"] },
        { to: "/reglages/appareil#lieu", label: ["Réglages", "Cet appareil"] },
      ],
      words: tk("windows pc bureau desktop ordinateur appli de bureau application installateur setup exe smartscreen barre des tâches quitter fenêtre mise à jour de l'appli zoom zoomer dézoomer taille de l'affichage plus petit plus grand notifications alertes centre de notifications changer de pécule réinitialiser remise à zéro effacer supprimer corbeille désinstaller passer en ligne clé d'accès passkey se connecter avec le navigateur"),
    },
  ],
};
