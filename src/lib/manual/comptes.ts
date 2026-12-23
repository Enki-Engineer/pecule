import { tk } from "../i18n.ts";
import type { ManualTheme } from "../manual.ts";

export const comptes: ManualTheme = {
  id: "comptes",
  title: tk("Comptes et banques"),
  hint: tk("Relier une banque, importer un fichier, régler ses comptes"),
  articles: [
    {
      id: "sources-de-donnees",
      title: tk("D'où viennent les opérations"),
      summary: tk("Trois façons d'alimenter un compte : la banque en lecture seule, un fichier, ou la saisie à la main."),
      body: [
        tk("Tout se règle dans [[Réglages]] → [[Comptes et banques]]. Chaque source y montre ses comptes ; rien n'est obligatoire, et les sources se combinent."),
        {
          list: [
            tk("**Enable Banking** : Pécule lit tes comptes auprès de ta banque, avec ton accord — comptes, soldes, opérations et encours des cartes à débit différé. Gratuit pour un usage personnel. Voir [Relier une banque](/manuel/relier-une-banque)."),
            tk("[[Fichiers de la banque]] : tu déposes l'export de ta banque (OFX, QIF ou CSV) quand tu veux. Voir [Importer un fichier de la banque](/manuel/importer-fichier-banque)."),
            tk("[[Comptes tenus à la main]] : aucun lien avec une banque, tu ajoutes toi-même les opérations. Voir [Tenir un compte à la main](/manuel/compte-a-la-main)."),
          ],
        },
        tk("Les documents (relevés, bulletins de paie, avis d'impôt, tableaux d'amortissement) entrent par le coffre : voir [Quel document alimente quel écran](/manuel/documents-vers-ecrans). Ce qu'ils apportent se saisit aussi à la main : voir [Tout remplir à la main](/manuel/a-la-main)."),
        { note: tk("Une banque ne transmet qu'un historique limité : pour remonter plus loin, importe les fichiers des années passées.") },
      ],
      links: [{ to: "/reglages/connexions", label: ["Réglages", "Comptes et banques"] }],
      words: tk("connexion banque source alimenter ajouter un compte agrégateur dsp2 historique"),
    },
    {
      id: "relier-une-banque",
      title: tk("Relier une banque"),
      summary: tk("Créer ton application Enable Banking et donner à Pécule l'accord de lire tes comptes, pas à pas."),
      body: [
        tk("Enable Banking est un prestataire agréé qui lit tes comptes auprès de ta banque, en lecture seule. Chaque foyer y crée sa propre application, gratuite pour un usage personnel. Le bloc « Enable Banking » de [[Réglages]] → [[Comptes et banques]] te guide en quatre temps, comme la présentation de bienvenue à son étape [[Tes comptes]] ; il retient où tu en es, tu peux le quitter et y revenir."),
        {
          steps: [
            tk("[[Crée ton application]] : sur enablebanking.com, crée ton compte, puis une application en environnement « Production », avec l'adresse de retour que Pécule t'affiche. Ton navigateur télécharge sa clé (un fichier .pem)."),
            tk("[[Relie tes comptes à l'application]] : toujours chez Enable Banking, « Activate by linking accounts », pour chaque banque à suivre. Pécule ne pourra lire que les comptes reliés là."),
            tk("[[Donne sa clé à Pécule]] : touche [[Choisir le fichier de la clé]] et choisis le fichier téléchargé. Pécule y lit l'identifiant de l'application et la clé, qu'il garde chiffrée."),
            tk("[[Autorise Pécule à lire tes comptes]] : choisis le pays puis la banque, et touche [[Relier]]. Valide la page d'accord, puis identifie-toi auprès de ta banque. Fais-le sans attendre : la page d'accord expire au bout d'un quart d'heure."),
            tk("De retour dans Pécule, la première lecture commence ; les comptes apparaissent quelques minutes plus tard."),
          ],
        },
        {
          list: [
            tk("La banque demande de redonner ton accord tous les 180 jours. Pécule l'inscrit à l'échéancier et le signale avant la date."),
            tk("[[Lire maintenant]] relit les comptes sans attendre ; la banque limite le nombre de lectures par jour."),
            tk("Un compte que la banque n'a pas rendu à une lecture est repris de lui-même aux passages suivants, sans attendre la lecture d'après. Le bloc dit lesquels, et pourquoi ; rien n'est perdu, la première lecture qui réussit rapporte les opérations manquantes."),
            tk("Chaque adulte relie ses propres comptes. Pour des comptes à ton seul nom, l'usage gratuit demande ta propre application : « J'ai des comptes à mon seul nom », dans le même bloc, ouvre le même guide."),
            tk("Enable Banking demande que ton Pécule soit servi en https, à une adresse stable."),
          ],
        },
        { tip: tk("Bloqué à une étape ? Si le foyer a une IA branchée, [[Demande à l'assistant]], sous le guide : l'étape ouverte part avec ta question, et il sait ce que Pécule lit de la liaison — la clé est-elle là, l'application est-elle active, quel accord a été donné.") },
        { note: tk("Réglages réservés à l'écran : l'assistant explique et situe, mais ne peut ni relier une banque ni saisir une clé. Ne lui écris jamais ta clé : un message qui en contient une est refusé. Indisponible en mode démo.") },
      ],
      links: [{ to: "/reglages/connexions?c=banque", label: ["Réglages", "Comptes et banques"] }],
      words: tk("connecter banque enable banking accord consentement dsp2 synchronisation automatique ajouter ma banque boursobank application clé privée fichier pem activer"),
    },
    {
      id: "accord-bancaire",
      title: tk("Renouveler ou retirer l'accord d'une banque"),
      summary: tk("L'accord donné à une banque dure 180 jours au plus : le prolonger, ou y mettre fin."),
      body: [
        tk("Dans [[Réglages]] → [[Comptes et banques]], le bloc « Enable Banking » liste les accords donnés : la banque, le membre, la date de fin et le nombre de comptes. Une date proche passe en orange, et l'échéancier porte un rappel « Accord bancaire à renouveler »."),
        {
          list: [
            tk("[[Renouveler]] relance le parcours d'accord auprès de la même banque."),
            tk("[[Retirer]] met fin à l'accord. Les opérations déjà lues restent dans Pécule."),
          ],
        },
        tk("Chacun retire ses propres accords ; l'administrateur peut retirer ceux de tous. Tu peux aussi retirer ton accord directement auprès de ta banque."),
        { warning: tk("Un accord expiré n'alimente plus ses comptes : leurs opérations restent, mais plus rien n'arrive tant qu'il n'est pas renouvelé.") },
      ],
      links: [
        { to: "/reglages/connexions?c=banque", label: ["Réglages", "Comptes et banques"] },
        { to: "/echeancier", label: ["Échéancier"] },
      ],
      words: tk("expiration expiré 180 jours reconnecter consentement révoquer déconnecter la banque plus de nouvelles opérations"),
    },
    {
      id: "importer-fichier-banque",
      title: tk("Importer un fichier de la banque"),
      summary: tk("Déposer un export OFX, QIF ou CSV : ses opérations rejoignent le compte choisi, sans doublon."),
      body: [
        {
          steps: [
            tk("Télécharge l'export de tes opérations sur le site de ta banque (OFX, QIF ou CSV)."),
            tk("Dans Pécule, ouvre [[Réglages]] → [[Comptes et banques]], bloc [[Fichiers de la banque]]."),
            tk("Choisis le compte qui reçoit les opérations, ou [[Nouveau compte…]] : donne alors sa nature, son titulaire et son nom."),
            tk("Touche [[Choisir un fichier]]. Pécule montre d'abord un aperçu — combien d'opérations seront ajoutées, combien sont déjà connues, sur quelle période — sans rien écrire."),
            tk("Touche [[Importer]]."),
          ],
        },
        tk("Tu peux redéposer un fichier qui recouvre le précédent : une opération déjà présente à la même date et pour le même montant n'est pas ajoutée deux fois. Les opérations ajoutées sont classées par tes règles et par les libellés déjà classés."),
        { note: tk("Fichier de 12 Mo au plus. Si le fichier mêle plusieurs comptes, Pécule demande lequel importer. Indisponible en mode démo.") },
      ],
      links: [{ to: "/reglages/connexions?c=fichiers", label: ["Réglages", "Comptes et banques"] }],
      words: tk("export relevé ofx qif csv télécharger import manuel historique ancien doublons"),
    },
    {
      id: "compte-a-la-main",
      title: tk("Tenir un compte à la main"),
      summary: tk("Un compte qu'aucune banque n'alimente : tu y ajoutes ses opérations toi-même."),
      body: [
        {
          steps: [
            tk("Ouvre [[Réglages]] → [[Comptes et banques]], bloc [[Comptes tenus à la main]]."),
            tk("Touche [[Créer un compte à la main]] : nom, nature, titulaire, solde et devise."),
            tk("Touche [[Créer le compte]]."),
          ],
        },
        tk("Pour y ajouter une opération : écran [[Opérations]], bouton [[Ajouter]] (il n'apparaît que si un tel compte existe). Choisis [[Dépense]] ou [[Revenu]], le montant, le libellé et la date, puis [[Ajouter l'opération]]. Elle est classée comme les autres, et le solde du compte suit."),
        {
          list: [
            tk("Le solde et la devise se corrigent en dépliant le compte dans la liste."),
            tk("Une opération saisie à la main se supprime depuis sa fiche."),
            tk("Tu peux aussi y importer un fichier de banque."),
          ],
        },
        { note: tk("Indisponible en mode démo.") },
      ],
      links: [
        { to: "/reglages/connexions?c=manuel", label: ["Réglages", "Comptes et banques"] },
        { to: "/operations", label: ["Opérations"] },
      ],
      words: tk("compte manuel espèces liquide cash saisir une opération ajouter une dépense à la main sans banque"),
    },
    {
      id: "regler-un-compte",
      title: tk("Renommer un compte, changer son titulaire, le masquer ou le sortir des statistiques"),
      summary: tk("Les réglages d'un compte : son nom, son titulaire, sa place sur ton tableau de bord, sa part dans tes totaux."),
      body: [
        tk("Ouvre [[Réglages]] → [[Comptes et banques]] et touche un compte pour le déplier."),
        {
          list: [
            tk("[[Nom affiché]] : le nom du compte dans toute l'appli, pour tout le foyer. Laisse vide pour reprendre le nom donné par la banque."),
            tk("[[Titulaire]] : à qui est le compte, pour tout le foyer — un membre, une autre personne du foyer, [[Compte commun]], [[Professionnel]] ou [[Autres]]. Il compte dans le patrimoine de son titulaire et dans sa vue [[Moi]] ; un compte commun compte pour moitié chez chacun. Pécule le déduit de l'intitulé quand le compte arrive : c'est ici qu'il se corrige, ou qu'un compte resté au prénom d'un membre retiré du foyer change de main."),
            tk("[[Masqué##compte]] : le compte est retiré de ton tableau de bord ; ses opérations restent comptées."),
            tk("[[Hors statistiques]] : le compte est exclu de tes totaux et de tes opérations à classer. Un virement entre ce compte et un compte que tu comptes apparaît alors comme un apport ou un versement : voir [Apports et versements entre comptes](/manuel/apports-versements)."),
          ],
        },
        tk("Le nom et le titulaire valent pour tout le foyer. Masquer un compte ou le sortir des statistiques ne vaut que pour toi : les autres membres gardent leurs propres réglages. Les comptes masqués sont repliés en bas de la liste."),
        { tip: tk("L'assistant peut le faire à ta place : « masque le livret de Léo », « sors le compte professionnel de mes statistiques ».") },
      ],
      links: [{ to: "/reglages/connexions", label: ["Réglages", "Comptes et banques"] }],
      words: tk("renommer compte cacher exclure ignorer ne pas compter nom du compte hors stats titulaire propriétaire à qui est le compte attribuer changer de main"),
    },
    {
      id: "carte-debit-differe",
      title: tk("Cartes à débit différé"),
      summary: tk("Les achats déjà faits mais pas encore prélevés, le relevé du mois et ce qu'il contient, et le jour où ils comptent."),
      body: [
        tk("Avec une carte à débit différé, la banque prélève en une fois, le mois suivant, les achats du mois. Quand la banque le transmet, Pécule montre cet encours : le total des achats en attente et la date du prélèvement."),
        {
          list: [
            tk("Sur le tableau de bord, le chiffre [[Cartes à débit différé]], et dans la carte [[Comptes]] chaque carte sous le compte qui sera prélevé ; sur téléphone, le total sous [[Disponible sur les comptes]] et chaque carte sous son compte."),
            tk("Le chiffre [[Disponible]] n'en est pas diminué : ces achats ne sont pas encore sortis du compte."),
            tk("[[Soldes à venir]] compte le prochain relevé de la carte dans le solde prévu du compte."),
            tk("Dans [[Opérations]], en tête de liste, [[À venir]] annonce le prochain relevé de chaque carte : ce qu'elle prélèvera, quand et sur quel compte. Un clic ouvre [[Prochain relevé]] : ses achats en attente, par catégorie puis un à un. Un achat s'ouvre comme une opération ; la flèche de sa fiche ramène au relevé."),
            tk("Les achats que ta banque vient d'autoriser sans les avoir encore écrits sont comptés dans l'encours, comme dans celui que montre ta banque, et montrés à part : voir [Autorisations en cours](/manuel/autorisations-en-cours)."),
          ],
        },
        tk("Le jour du prélèvement, la banque écrit sur le compte une seule ligne : le relevé de la carte. Dans [[Opérations]], cette ligne porte le nom de la carte et dit combien d'achats elle prélève. Elle ne compte pas dans tes dépenses : ses achats y sont déjà, un par un, chacun dans sa catégorie. C'est pourquoi un gros relevé peut partir du compte un mois où tu as peu dépensé."),
        {
          list: [
            tk("Ouvre le relevé : [[Ce que prélève ce relevé]] donne le nombre d'achats, le jour du premier et du dernier, leur répartition [[Par catégorie]] et la liste des achats. Chaque achat s'ouvre et se classe de là."),
            tk("Un clic sur une catégorie met ses achats en avant : ils passent en tête de la liste, surlignés, et les autres s'effacent. Un second clic, ou [[Tout afficher]], rend la liste entière."),
            tk("La fiche d'un achat par carte dit avec quel relevé il a été prélevé, et l'ouvre."),
            tk("Pécule compare la somme des achats au montant du relevé. Si elles diffèrent, la fiche donne l'écart : un achat manque dans Pécule, ou y figure en trop."),
            tk("Le jour d'un prélèvement, il arrive que la banque date pour quelques heures du mauvais relevé les achats faits la veille de l'arrêté de la carte. Pécule s'en tient au montant du relevé pour dire lesquels il contient, le signale dans la fiche, et la date se corrige à la lecture suivante de la banque."),
          ],
        },
        { warning: tk("Un relevé de carte reste classé en mouvement entre comptes : Pécule l'y range de lui-même quand il retrouve ses achats au centime. Classé en dépense, il compterait une seconde fois : sa fiche le dit et propose de le ranger. Un relevé dont Pécule n'a pas les achats n'est pas rangé d'office : c'est peut-être leur seule trace.") },
        { tip: tk("L'assistant sait le lire : « de quoi est fait le relevé de carte du 1er décembre ? ».") },
        tk("Un achat par carte peut compter le jour de l'achat ou le jour où la banque le prélève : c'est un réglage du foyer, voir [Jour d'achat ou jour du débit](/manuel/jour-achat-debit)."),
        tk("Les relevés en PDF déposés au coffre suivent la même règle : chaque achat garde son jour d'achat, et le total du mois écrit sur le compte ne compte pas une seconde fois ([Reprendre l'historique d'un compte avec ses relevés](/manuel/reprendre-un-historique))."),
      ],
      links: [
        { to: "/operations", label: ["Opérations"] },
        { to: "/soldes", label: ["Soldes à venir"] },
      ],
      words: tk("carte bancaire différé encours prélèvement fin de mois en attente visa relevé différé relevé de carte détail du relevé composition achats du relevé compté deux fois arrêté prochain relevé à venir"),
    },
    {
      id: "autorisations-en-cours",
      title: tk("Autorisations en cours"),
      summary: tk("Les paiements par carte que ta banque a autorisés sans les avoir encore écrits : où les voir, et pourquoi ils ne comptent pas encore."),
      body: [
        tk("Quand tu paies par carte, ta banque autorise le paiement aussitôt, mais ne l'écrit sur ton compte qu'un à trois jours plus tard. Entre-temps, son appli le montre à part, comme une opération qui n'est pas encore débitée. Pécule fait de même : quand la banque les transmet, ces paiements sont réunis dans l'encart [[Autorisations en cours]], en pointillé, avec son sablier."),
        {
          list: [
            tk("Dans [[Opérations]], l'encart est en tête de liste, sous [[À venir]], tant que la liste n'est pas filtrée : chaque paiement avec son enseigne, son jour, son lieu quand la banque le donne, et le compte ou la carte qui le porte."),
            tk("Dans [[Prochain relevé]], la fiche d'une carte à débit différé montre les siens, et dit ce qu'ils pèsent dans ce que le relevé prélèvera."),
            tk("L'encours d'une carte à débit différé les comprend, comme celui que montre ta banque : sur le tableau de bord, sur l'accueil et dans [[Soldes à venir]]."),
            tk("Sur un compte courant, [[Soldes à venir]] les compte dès aujourd'hui, en une ligne [[Autorisations en cours]] : l'argent est déjà réservé, l'écriture suit."),
            tk("Dans [[Factures]], une facture que l'une d'elles paie — même montant, même marchand — le dit : [[en cours d'autorisation]] dans la liste, [[Paiement en cours d'autorisation]] dans sa fiche. Elle n'est pas comptée parmi les factures sans paiement, et sera reliée à l'opération quand ta banque l'aura écrite."),
          ],
        },
        tk("Ce ne sont pas encore des opérations. Une autorisation n'a ni catégorie ni fiche ; elle ne compte ni dans tes dépenses, ni dans l'Analyse, ni dans le Budget, et la recherche ne la trouve pas. Le jour où la banque écrit l'achat, l'autorisation quitte l'encart et l'achat arrive dans la liste comme une opération, classée comme les autres."),
        { note: tk("Le montant d'une autorisation peut changer : une station-service ou un hôtel réservent souvent plus que ce qu'ils prélèvent, et un commerçant peut renoncer au paiement. Une autorisation que la banque n'annonce plus est retirée à la lecture suivante.") },
        { tip: tk("L'assistant les connaît : « pourquoi je ne vois pas mon achat d'aujourd'hui ? », « combien sera prélevé sur ma carte ? ».") },
        tk("Toutes les banques ne transmettent pas leurs autorisations : sans elles, un achat n'apparaît qu'une fois écrit. Un compte importé d'un fichier ou tenu à la main n'en a pas."),
      ],
      links: [
        { to: "/operations", label: ["Opérations"] },
        { to: "/soldes", label: ["Soldes à venir"] },
        { to: "/factures", label: ["Factures"] },
      ],
      words: tk("autorisation paiement en cours pas encore débité en attente achat du jour introuvable manquant absent carte solde disponible provisoire temporaire sablier pointillé facture pas reliée"),
    },
    {
      id: "devises",
      title: tk("Comptes en devise étrangère"),
      summary: tk("Un compte tenu dans une autre devise est converti, et garde ses montants d'origine."),
      body: [
        tk("Tous les totaux, les budgets et le patrimoine sont dans la devise du foyer. Un compte tenu dans une autre devise est converti au cours de référence de la Banque centrale européenne du jour de chaque opération."),
        tk("Le montant d'origine reste affiché sous le montant converti, sur l'opération comme sur le solde du compte."),
        tk("Un achat payé en devise depuis un compte tenu dans la devise du foyer est autre chose : ta banque l'a déjà converti, et elle écrit à côté du marchand son prix en devise et le cours appliqué. Pécule garde le marchand pour libellé — c'est lui qui fait retrouver la catégorie d'un mois à l'autre — et laisse cette ligne de change dans le libellé de la banque, que la fiche de l'opération montre en entier."),
        tk("Quand la source de tes opérations ne transmet que cette ligne de change, sans le marchand, l'opération s'intitule « Achat en devise », suivi de sa devise. Pécule ne devine pas le marchand : elle n'est classée d'après aucune autre, c'est à toi de dire sa catégorie. Si le libellé de la banque arrive ensuite — par la lecture directe de ta banque ou par son export —, le marchand prend sa place de lui-même."),
        tk("Si tu sais ce qu'est cet achat, donne-lui son nom depuis sa fiche : voir [Nommer une opération](/manuel/nommer-une-operation)."),
        tk("La devise du foyer se choisit dans [[Réglages]] → [[Foyer]] : voir [Pays, devise et fuseau horaire](/manuel/pays-devise)."),
      ],
      links: [{ to: "/reglages/foyer", label: ["Réglages", "Foyer"] }],
      words: tk("monnaie dollar franc suisse livre conversion taux de change étranger euro achat en devise ligne de change cours marchand inconnu"),
    },
  ],
};
