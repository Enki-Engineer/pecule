import { tk } from "../i18n.ts";
import type { ManualTheme } from "../manual.ts";

export const foyer: ManualTheme = {
  id: "foyer",
  title: tk("Foyer et membres"),
  hint: tk("Qui voit quoi, pays et devise, écrans affichés"),
  articles: [
    {
      id: "membres",
      title: tk("Ajouter un membre au foyer"),
      summary: tk("Inviter son conjoint ou un proche : il crée sa clé d'accès, ou choisit un mot de passe, avec un lien."),
      body: [
        tk("Une installation de Pécule sert un foyer. Le premier membre créé en est l'administrateur ; c'est lui qui ajoute les autres."),
        {
          steps: [
            tk("Ouvre [[Réglages]] → [[Membres]]."),
            tk("Sous [[Membres du foyer]], saisis le prénom du nouveau membre et touche [[Ajouter un membre]]."),
            tk("Sur sa ligne, touche [[Lien d'inscription]], puis copie le lien et envoie-le lui."),
            tk("Il ouvre le lien sur son appareil et touche [[Créer ma clé d'accès]] — ou [[Choisir plutôt un mot de passe]], là où une clé d'accès ne peut pas servir."),
          ],
        },
        tk("Le lien est valable sept jours. Un prénom ne peut servir qu'une fois dans le foyer."),
        { note: tk("Réservé à l'administrateur, à l'écran seulement. Pour une personne qui ne se connecte pas — un enfant —, voir [Enfants et comptes professionnels](/manuel/personnes-et-banques-pro).") },
      ],
      links: [{ to: "/reglages/membres", label: ["Réglages", "Membres"] }],
      words: tk("inviter conjoint partenaire famille utilisateur compte partagé nouveau membre invitation"),
    },
    {
      id: "retirer-membre",
      title: tk("Retirer un membre du foyer"),
      summary: tk("Un membre quitte le foyer : ce qui n'est qu'à lui est supprimé, ce qui est commun reste, et tu choisis à qui vont ses comptes."),
      body: [
        tk("L'administrateur retire un membre qui n'a plus à entrer dans Pécule — une séparation, un proche ajouté par erreur. Pour seulement l'empêcher d'entrer, sans rien supprimer, [[Couper ses accès]] suffit."),
        {
          steps: [
            tk("Ouvre [[Réglages]] → [[Membres]]."),
            tk("Sous le prénom du membre, touche [[Retirer du foyer…]]."),
            tk("Une fiche dit ce qui sera supprimé et ce qui restera. Si des comptes bancaires portent son prénom, choisis à qui ils vont."),
            tk("Sous [[Une sauvegarde d'abord ?]], touche [[Écrire une sauvegarde maintenant]] si la dernière date."),
            tk("Touche [[Retirer du foyer…]] au bas de la fiche, puis confirme par [[Retirer du foyer]]."),
          ],
        },
        {
          list: [
            tk("Supprimé : ses accès — clés d'accès, mot de passe, appareils, applications connectées, lien de calendrier —, ses réglages, ses conversations avec l'assistant, et tout ce qu'il gardait en privé : documents, factures, bulletins, retraite, patrimoine, budget."),
            tk("Supprimé aussi : les accords qu'il avait donnés à une banque. Pécule cesse de lire ces comptes par ces accords ; un autre membre relie de nouveau la banque pour continuer."),
            tk("Gardé : tout ce qui est commun au foyer, et ses comptes bancaires avec leurs opérations."),
          ],
        },
        tk("Ses comptes bancaires restent à son prénom tant que tu ne choisis rien : ils sont comptés dans le foyer, et dans le patrimoine d'aucun membre. Tu peux les donner à un membre — ils comptent alors dans son patrimoine et dans sa vue [[Moi]] —, les dire communs ([[Compte commun]]), ou les ranger sous [[Professionnel]] ou [[Autres]]. Ce choix se refait plus tard, compte par compte : voir [Renommer un compte, changer son titulaire](/manuel/regler-un-compte)."),
        tk("Un bien ou un crédit commun que vous aviez réparti ([[Une part par membre]]) reste, avec la part de chacun : celle du membre parti n'est plus comptée par personne, et se lit « hors du foyer ». Corrige la répartition si sa part revient à quelqu'un."),
        tk("Un membre qui n'a encore rien dans Pécule — ni accès, ni donnée, ni compte à son prénom — part d'une simple question."),
        tk("Ce que le membre gardait en privé n'est montré à personne, ni avant ni après : Pécule dit seulement s'il y en a."),
        { note: tk("Ce geste ne se défait pas : seule une sauvegarde complète écrite avant permet de revenir en arrière. La fiche propose de l'écrire ; [[Réglages]] → [[Sauvegardes]] la garde avec les autres. Réservé à l'administrateur, à l'écran seulement. Il ne se retire pas lui-même : il passe d'abord son rôle, voir [Passer le rôle d'administrateur](/manuel/passer-admin).") },
      ],
      links: [{ to: "/reglages/membres", label: ["Réglages", "Membres"] }],
      words: tk("supprimer un membre retirer utilisateur quitter le foyer séparation divorce départ effacer le compte d'un membre enlever comptes du membre parti titulaire"),
    },
    {
      id: "vues-et-vie-privee",
      title: tk("Ce que chaque membre voit"),
      summary: tk("Le commun, le personnel et le privé dans un foyer."),
      body: [
        tk("Chaque membre a sa vue de Pécule."),
        {
          list: [
            tk("Comptes : chacun voit les comptes du foyer, et règle pour lui seul ceux qu'il masque ou sort de ses statistiques. [[Moi]] ne garde que ses propres comptes."),
            tk("Patrimoine : chacun voit sa part — un bien ou un crédit commun compte pour sa quote-part, un compte commun pour moitié."),
            tk("Toujours privés : la retraite, les conversations avec l'assistant et ce qu'il retient, l'alerte de solde bas, les imports en cours."),
            tk("Privés tant que tu ne les partages pas : tes bulletins de paie et tes déclarations d'impôt personnelles. Avec [[Partager mes revenus avec le foyer]] ([[Réglages]] → [[Membres]]), les autres membres en lisent les montants dans la vue [[Foyer]] de [[Revenus]] et d'[[Impôts]] — jamais les documents eux-mêmes."),
            tk("Privés au choix : une facture, un document, une tâche de l'échéancier, avec la case [[Visible par moi seul]]."),
            tk("Communs au foyer : les catégories, les règles de classement, les enseignes, le budget, et les réglages du foyer."),
          ],
        },
        tk("Les réglages de l'appareil (apparence, mode discret, notifications) ne concernent que l'appareil où ils sont faits."),
        tk("Un membre retiré du foyer emporte ce qu'il gardait en privé : c'est supprimé, jamais rendu visible aux autres. Voir [Retirer un membre du foyer](/manuel/retirer-membre)."),
        { note: tk("La sauvegarde complète contient les données de tous les membres : seul l'administrateur peut la télécharger.") },
      ],
      links: [{ to: "/reglages/membres#partage", label: ["Réglages", "Membres"] }],
      words: tk("confidentialité privé partagé commun qui voit mes données conjoint vie privée séparé"),
    },
    {
      id: "pays-devise",
      title: tk("Pays, devise et fuseau horaire"),
      summary: tk("Les réglages qui disent où vit le foyer et dans quelle devise il compte."),
      body: [
        tk("Dans [[Réglages]] → [[Foyer]], section [[Pays et devise]] :"),
        {
          list: [
            tk("[[Pays]] : il règle aussi le fuseau horaire. Hors de France, les écrans [[Impôts]] et [[Retraite]], qui lisent des documents français, sont retirés ; tu peux les remettre."),
            tk("[[Devise du foyer]] : celle de tous les totaux, des budgets et du patrimoine."),
            tk("[[Fuseau horaire]] : il dit quel jour on est, pour les échéances, les notifications et le résumé du lundi."),
          ],
        },
        tk("Changer de devise recalcule les opérations et les soldes d'après la devise de chaque compte, au cours du jour de chaque opération. Pécule annonce d'abord ce qui sera recalculé et attend ta confirmation."),
        { warning: tk("Les montants saisis à la main — budgets, objectifs, placements, biens, crédits, bulletins — gardent leur chiffre après un changement de devise : ils sont à revoir.") },
        { note: tk("Réglages réservés à l'administrateur, à l'écran seulement.") },
      ],
      links: [{ to: "/reglages/foyer#pays", label: ["Réglages", "Foyer"] }],
      words: tk("monnaie euro dollar franc pays étranger expatrié fuseau heure changer la devise"),
    },
    {
      id: "ecrans-affiches",
      title: tk("Retirer ou remettre un écran"),
      summary: tk("Un foyer sans bien immobilier ou sans crypto n'a pas à voir ces écrans."),
      body: [
        tk("Six écrans sont facultatifs : [[Immobilier]], [[Crypto]], [[Projections]], [[Revenus]], [[Impôts]] et [[Retraite]]."),
        {
          steps: [
            tk("Ouvre [[Réglages]] → [[Foyer]], section [[Écrans affichés]]."),
            tk("Éteins l'interrupteur d'un écran pour le retirer, rallume-le pour le remettre."),
          ],
        },
        tk("Un écran retiré sort du menu, de la recherche et des raccourcis, pour tout le foyer. Ses données restent en place : le remettre les retrouve telles quelles."),
        { note: tk("Réservé à l'administrateur. L'assistant peut le faire pour lui : « retire l'écran Crypto ».") },
      ],
      links: [{ to: "/reglages/foyer#ecrans", label: ["Réglages", "Foyer"] }],
      words: tk("modules masquer un écran menu cacher désactiver une fonction enlever simplifier"),
    },
    {
      id: "personnes-et-banques-pro",
      title: tk("Enfants et comptes professionnels"),
      summary: tk("Dire à Pécule à qui attribuer un compte qui arrive."),
      body: [
        tk("Deux listes, à deux endroits des réglages :"),
        {
          list: [
            tk("[[Réglages]] → [[Membres]], section [[Personnes sans connexion]] : un enfant, par exemple. Les comptes qui portent son prénom lui sont attribués, et son prénom se propose comme titulaire quand tu crées un compte."),
            tk("[[Réglages]] → [[Foyer]], section [[Comptes professionnels]] : les comptes des banques que tu y nommes sont rangés à part, comme professionnels."),
          ],
        },
        tk("Saisis un nom et touche [[Ajouter]] ; la croix de sa pastille le retire, et chaque geste est enregistré aussitôt. Ces listes servent quand un nouveau compte arrive, pour lui donner son titulaire d'après son intitulé."),
        tk("Un titulaire donné à tort se corrige ensuite, compte par compte : voir [Renommer un compte, changer son titulaire](/manuel/regler-un-compte)."),
        { note: tk("Réservé à l'administrateur.") },
      ],
      links: [
        { to: "/reglages/membres#personnes", label: ["Réglages", "Membres"] },
        { to: "/reglages/foyer#banques", label: ["Réglages", "Foyer"] },
      ],
      words: tk("enfant mineur livret jeune compte pro professionnel entreprise titulaire attribuer"),
    },
    {
      id: "administrateur",
      title: tk("Ce qui est réservé à l'administrateur"),
      summary: tk("Les réglages que seul l'administrateur du foyer peut changer."),
      body: [
        tk("L'administrateur est d'abord le premier membre créé à l'installation ; il peut ensuite passer son rôle à un autre membre. Dans [[Réglages]] → [[Membres]], son prénom porte la mention [[Administrateur]]. Lui seul peut :"),
        {
          list: [
            tk("ajouter un membre, créer son lien d'inscription, le retirer du foyer ;"),
            tk("passer son rôle à un autre membre : voir [Passer le rôle d'administrateur](/manuel/passer-admin) ;"),
            tk("régler le foyer : pays, devise, fuseau horaire, jour retenu pour les achats par carte, écrans affichés, personnes et banques ;"),
            tk("enregistrer la clé d'Enable Banking du foyer, le fournisseur d'IA, les clés de CoinStats et de CoinGecko ;"),
            tk("débrancher un connecteur dont la clé est posée par l'hébergement — [[Débrancher]], dans son bloc de [[Réglages]] → [[Comptes et banques]]. Pécule ne s'en sert plus, la clé de l'hébergement n'est pas effacée, et [[Rebrancher]] le remet en service ;"),
            tk("créer des jetons d'administration ;"),
            tk("télécharger la sauvegarde complète ;"),
            tk("voir la version de Pécule en service et celle qui est publiée ;"),
            tk("voir les alertes techniques et le journal de tous les membres."),
          ],
        },
        tk("Tout le reste est ouvert à chaque membre : classer, ajouter des factures et des documents, tenir le budget, régler ses comptes et son appareil."),
        { note: tk("En mode démo, personne n'est administrateur : ces réglages sont verrouillés, sauf le jour retenu pour les achats par carte, que chacun peut essayer.") },
      ],
      links: [{ to: "/reglages/foyer", label: ["Réglages", "Foyer"] }],
      words: tk("admin droits permissions rôle réservé interdit grisé pas le droit"),
    },
    {
      id: "passer-admin",
      title: tk("Passer le rôle d'administrateur"),
      summary: tk("L'administrateur donne son rôle à un autre membre, et redevient un membre comme les autres."),
      body: [
        tk("Un foyer a un administrateur, que tous les membres reconnaissent à la mention [[Administrateur]] dans [[Réglages]] → [[Membres]]. Il peut passer ce rôle — à son conjoint, à qui reprend l'installation. C'est aussi ce qui permet de le retirer ensuite du foyer."),
        {
          steps: [
            tk("Ouvre [[Réglages]] → [[Membres]]."),
            tk("Sous le prénom du membre, touche [[Passer mon rôle d'administrateur…]]."),
            tk("Pécule dit ce qui change. Lis, puis touche [[Passer le rôle]]."),
          ],
        },
        {
          list: [
            tk("Le nouvel administrateur règle aussitôt ce qui lui est réservé : voir [Ce qui est réservé à l'administrateur](/manuel/administrateur)."),
            tk("Toi, tu restes membre du foyer, avec tes données et tes accès ; ces réglages ne te sont plus montrés."),
            tk("Les jetons d'administration que tu avais créés cessent de fonctionner : le nouvel administrateur crée les siens."),
            tk("Rien d'autre ne change : les comptes, les accords avec les banques et les portefeuilles crypto restent à ceux qui les ont reliés."),
          ],
        },
        tk("Le geste n'est proposé que pour un membre qui peut entrer dans Pécule, par une clé d'accès ou un mot de passe : passé à quelqu'un qui n'a pas encore suivi son lien d'inscription, le rôle laisserait le foyer sans administrateur."),
        { note: tk("Pour revenir en arrière, il faut que le nouvel administrateur te rende le rôle, par le même geste. Réservé à l'administrateur lui-même, à l'écran seulement ; indisponible en mode démo.") },
      ],
      links: [{ to: "/reglages/membres", label: ["Réglages", "Membres"] }],
      words: tk("changer d'administrateur transmettre donner les droits admin nouveau responsable céder remplacer l'administrateur rôle nommer"),
    },
  ],
};
