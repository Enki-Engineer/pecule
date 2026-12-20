import { tk } from "../i18n.ts";
import type { ManualTheme } from "../manual.ts";

export const situation: ManualTheme = {
  id: "situation",
  title: tk("Revenus, impôts, retraite"),
  hint: tk("Ce que disent tes bulletins de paie, tes avis d'impôt et ton relevé de carrière"),
  articles: [
    {
      id: "revenus",
      title: tk("Revenus et bulletins de paie"),
      summary: tk("Ton salaire mois par mois, saisi ou lu dans tes bulletins de paie, et celui du foyer si chacun partage les siens."),
      module: "revenus",
      body: [
        tk("L'écran [[Revenus]] se remplit avec tes bulletins de paie, de deux façons."),
        {
          list: [
            tk("À la main : [[Ajouter]], en haut de l'écran, ouvre [[Ajouter un bulletin]]. Choisis le mois et l'employeur, puis saisis ce que tu veux suivre — le brut, le net imposable, l'impôt prélevé, le net payé, les primes. Un seul montant suffit ; le taux du prélèvement à la source se calcule seul."),
            tk("Par tes documents, si ton foyer a une IA : dépose tes bulletins dans le coffre, un par un ou par dossier entier. Pécule lit les mêmes montants et te les propose à valider."),
            tk("Le crayon d'un bulletin, dans le tableau, rouvre sa feuille pour le corriger ; [[Retirer ce bulletin]] le retire (son document, s'il est au coffre, y reste). Seuls tes propres bulletins se corrigent."),
          ],
        },
        {
          list: [
            tk("En tête : le dernier net payé, le brut du mois, le net imposable et l'impôt prélevé de l'année."),
            tk("Le graphique des 36 derniers mois : un clic sur un mois ouvre son bulletin."),
            tk("Les tableaux par année et par bulletin."),
          ],
        },
        tk("**Les revenus du foyer.** Dans un foyer de plusieurs membres, [[Foyer]] et [[Moi]] — dans la barre du haut sur ordinateur, à côté du titre sur téléphone — choisissent ce que l'écran compte."),
        {
          list: [
            tk("[[Moi]] : tes seuls bulletins."),
            tk("[[Foyer]] : les tiens et ceux des membres qui partagent leurs revenus. Le graphique empile le net payé de chacun, le tableau par année donne la part de chaque membre puis le total du foyer."),
          ],
        },
        tk("Chacun décide pour lui-même : dans [[Réglages]] → [[Membres]], [[Partager mes revenus avec le foyer]]. Tant que tu ne l'as pas activé, toi seul vois tes bulletins. Si un membre ne partage pas les siens, la vue du foyer le dit et ne compte que les autres."),
        { note: tk("Le partage ne montre que des montants. Tes bulletins restent privés au coffre : personne d'autre ne les ouvre, et la remarque de lecture d'un bulletin n'est montrée qu'à toi.") },
        tk("Les revenus mensuels du foyer qui servent au budget se règlent à part : voir [Le budget](/manuel/budget)."),
      ],
      links: [
        { to: "/revenus", label: ["Revenus"] },
        { to: "/reglages/membres#partage", label: ["Réglages", "Membres"] },
        { to: "/documents", label: ["Coffre"] },
      ],
      words: tk("salaire fiche de paie bulletin net brut prime bonus prélèvement à la source employeur revenus du foyer couple conjoint partager partage privé foyer moi ajouter saisir à la main corriger retirer"),
    },
    {
      id: "impots",
      title: tk("Impôts"),
      summary: tk("L'impôt sur le revenu et les taxes foncières du foyer, année après année."),
      module: "impots",
      body: [
        tk("L'écran [[Impôts]] se remplit avec les chiffres de tes avis, de deux façons."),
        {
          list: [
            tk("À la main : [[Ajouter]], en haut de l'écran, puis [[Une année d'impôt sur le revenu]]. Donne l'année des revenus et recopie ce que porte ton avis — revenu imposable, revenu fiscal de référence, impôt net, prélèvements sociaux, nombre de parts, tranche marginale. Le revenu imposable ou l'impôt suffit ; le total et le taux moyen se calculent seuls."),
            tk("[[Une taxe foncière]] : le bien, l'année et le montant de l'avis, pour le bien entier — même si tu n'en paies qu'une part. Elle se propose dès que le foyer a un bien dans [[Immobilier]]."),
            tk("Par tes documents, si ton foyer a une IA : dépose dans le coffre l'avis d'impôt sur le revenu et les avis de taxe foncière. Pécule les lit et te propose leurs chiffres à valider."),
            tk("Corriger : le crayon d'une ligne sur téléphone, [[Modifier ces chiffres]] dans le détail de l'année sur ordinateur. [[Retirer cette année]] retire les chiffres d'une déclaration ; son avis, s'il est au coffre, y reste."),
          ],
        },
        {
          list: [
            tk("Impôt sur le revenu : revenu imposable, revenu fiscal de référence, impôt net, prélèvements sociaux, taux moyen et tranche marginale, pour chaque année."),
            tk("Taxes foncières : le total par bien et par année, et sa variation. Quand un bien n'est pas à toi en entier — à plusieurs, en nue-propriété —, la colonne [[À ta charge]] dit ce que tu en paies, et sa bulle « i » dit pourquoi. Qui paie se règle sur la fiche du bien : voir [Suivre un bien immobilier](/manuel/immobilier)."),
            tk("Sur ordinateur, un clic sur une année ouvre son détail."),
          ],
        },
        tk("**Déclaration commune ou personnelle.** Une déclaration est celle du foyer (imposition commune : mariés, pacsés) ou celle d'un seul membre (imposition séparée : avant la vie commune, ou dans un couple ni marié ni pacsé). Une même année peut donc compter une déclaration par membre."),
        {
          list: [
            tk("À la relecture d'un avis déposé au coffre, le champ [[Déclaration]] propose [[Commune (foyer)]] ou le membre que l'avis nomme : corrige-le au besoin."),
            tk("Pour une déclaration déjà enregistrée, choisis [[Commune##declaration]] ou la tienne dans le détail de l'année (sur téléphone : sur sa ligne). L'assistant le fait aussi : « la déclaration 2018 est la mienne »."),
            tk("[[Foyer]] additionne, pour chaque année, la déclaration commune et les déclarations personnelles — les tiennes, et celles des membres qui partagent leurs revenus. [[Moi]] ne garde que la commune et les tiennes."),
          ],
        },
        { note: tk("Une déclaration personnelle ne regarde que son déclarant : les autres membres ne la voient que s'il a activé [[Partager mes revenus avec le foyer]] dans [[Réglages]] → [[Membres]]. Les taxes foncières ne dépendent pas de ce choix.") },
        tk("Les dates du calendrier fiscal (déclaration, solde, taxe foncière) figurent dans l'échéancier."),
        { note: tk("Cet écran lit des documents français : il est retiré d'office quand le foyer vit dans un autre pays, et peut être remis dans [[Réglages]] → [[Foyer]].") },
      ],
      links: [
        { to: "/impots", label: ["Impôts"] },
        { to: "/documents", label: ["Coffre"] },
      ],
      words: tk("impôt sur le revenu avis d'imposition taxe foncière fiscalité tmi déclaration revenu fiscal de référence déclaration commune séparée personnelle pacs mariage concubinage foyer moi ajouter saisir à la main corriger retirer"),
    },
    {
      id: "retraite",
      title: tk("Retraite"),
      summary: tk("Trimestres, carrière, estimations de pension selon l'âge de départ, et tes propres scénarios."),
      module: "retraite",
      body: [
        tk("L'écran [[Retraite]] réunit trois choses : ta situation officielle et ta carrière, les estimations officielles de ta caisse de retraite, et tes scénarios — ce que tu toucherais en partant plus tôt, ou autrement. Chaque membre du foyer tient les siens."),
        tk("Tout s'y saisit à la main, sans IA : [[Ajouter]], en haut de l'écran, ouvre [[Ajouter à ta retraite]] et propose [[Une estimation officielle]], [[Un scénario que Pécule estime]], [[Un scénario]], [[Ma situation officielle]] ou [[Une période de carrière]]. Si ton foyer a une IA, [[Déposer un document]] va plus vite : dépose ton relevé de carrière ou ton estimation de retraite dans le coffre, Pécule le lit et te propose ses données à valider — estimations, carrière et situation d'un coup."),
        tk("Ta situation officielle et ta carrière :"),
        {
          list: [
            tk("[[Ma situation officielle]] : tes trimestres enregistrés et ceux qu'il te faut, l'âge légal de ton départ, celui du taux plein, la date de départ au plus tôt, et la date du relevé d'où viennent ces chiffres. [[Ajouter une information]] en note une de plus, sous le nom que tu lui donnes."),
            tk("Le crayon de [[Situation officielle]] rouvre la feuille pour corriger un chiffre — celui qu'un document a mal lu, par exemple. Vide une valeur pour la retirer."),
            tk("[[Une période de carrière]] : une année — ou plusieurs d'affilée au même endroit, avec [[Jusqu'en (facultatif)]] —, l'employeur ou le régime, le revenu annuel, les trimestres validés (4 au plus par année) et les points. [[Ajouter une période]], au-dessus de ta carrière, en ajoute une autre."),
            tk("Le crayon d'une période la corrige ; [[Retirer cette période]] la retire."),
            tk("Si ton foyer a une IA, l'assistant corrige aussi ta situation et ta carrière quand tu le lui demandes — un trimestre, un revenu, une année à retirer —, toujours après ta confirmation."),
          ],
        },
        tk("Les estimations officielles :"),
        {
          list: [
            tk("[[Une estimation officielle]] ouvre [[Ajouter une estimation]]. Recopie une ligne de ton relevé — l'âge de départ, les trimestres, la pension brute et nette par mois — et ajoute une estimation par âge pour les comparer."),
            tk("Le crayon d'une estimation rouvre sa feuille pour la corriger ; [[Retirer cette estimation]] la retire."),
          ],
        },
        tk("Sous [[Mes scénarios]], un scénario est une hypothèse que tu te donnes — partir plus tôt, passer à temps partiel, cesser de travailler à tel âge — avec la pension que tu en attends."),
        {
          list: [
            tk("[[Estimer un scénario]] : Pécule calcule ta pension à chaque âge de départ, de ton âge légal à 70 ans, d'après ta carrière et ta situation enregistrées. Tu donnes ta naissance, ton salaire brut annuel à venir, ce qu'il gagne chaque année de plus que les prix et, si tu comptes t'arrêter avant ta retraite, l'âge où tu cesses de travailler ; l'estimation se refait sous tes yeux, avec le net et le brut de chaque âge, sa retraite de base, sa complémentaire, et sa décote ou sa surcote. [[Enregistrer le scénario]] le range sous son nom, avec sa courbe."),
            tk("[[Affiner : enfants, autres régimes, prélèvements]], dans la même feuille, reste replié : rien n'y est obligatoire. Tes enfants — à partir de trois, ta retraite de base et ta complémentaire gagnent 10 % —, et les trimestres qu'ils te valent si ton relevé ne les porte pas déjà. La pension d'un autre régime, que Pécule ne calcule pas : celle que son relevé ou son simulateur annonce s'ajoute au total, et ceux de tes trimestres qui en viennent sortent de la durée de ta retraite de base. Et le taux de tes [[Prélèvements sociaux]], pour le net : le taux normal tant que tu ne dis rien, un taux plus bas si le revenu de ton foyer le permet — la feuille donne les seuils."),
            tk("La carte d'un scénario estimé porte [[Estimation de Pécule]] et rappelle ses hypothèses. [[Recalculer]] rouvre la feuille sur elles : change-en une, ou refais le calcul quand ta carrière, les barèmes ou le calcul de Pécule ont changé — la carte te le signale. Une ligne dont tu corriges l'âge ou la pension devient ton chiffre et sort du calcul."),
            tk("Ce que l'estimation compte : le régime général et l'Agirc-Arrco d'un salarié du privé — le salaire annuel moyen de tes 25 meilleures années, le taux, la décote, la surcote, la durée d'assurance, les points —, dans la monnaie d'aujourd'hui, avec les barèmes de l'année. Le net retire les prélèvements sociaux, pas l'impôt sur le revenu, et les points d'un relevé ancien sont complétés des années de carrière qui le suivent. Passé l'âge du taux plein, une carrière incomplète gagne encore à attendre, même sans travailler : sa durée d'assurance est majorée à chaque trimestre. Ce qu'elle ne compte pas : un départ avant l'âge légal (carrière longue, handicap), le calcul de la pension d'un fonctionnaire, d'un indépendant ou d'un régime spécial, le minimum contributif, la surcote des parents, et les trimestres à venir sans salaire (chômage, maladie). Plus ta carrière enregistrée est complète, plus l'estimation est juste."),
            tk("[[Ajouter un scénario]] : donne-lui un nom, un âge de départ et la pension par mois ; ton hypothèse se note dessous. [[Ajouter un âge de départ]], sur sa carte, lui en donne un de plus : à partir de deux âges, il trace sa courbe sur le graphique, à côté de celle des estimations officielles."),
            tk("Chaque ligne d'un scénario dit l'écart avec l'estimation officielle au même âge, quand il y en a une. Touche-la pour corriger sa pension, ou la retirer."),
            tk("Le crayon de sa carte ouvre [[Modifier le scénario]] : son nom et son hypothèse, pour toutes ses lignes. [[Retirer ce scénario]] le retire en entier, sans toucher aux estimations officielles."),
            tk("Si ton foyer a une IA : [[Le construire avec l'assistant]]. Il te questionne sur ton hypothèse, fait faire à Pécule le même calcul, et te propose d'enregistrer le scénario sous un nom — rien n'est écrit avant ta confirmation. Il sait aussi le renommer ou le retirer."),
            tk("Une simulation bâtie sur une hypothèse et déposée au coffre — l'étude d'un conseiller, ou celle du simulateur de ta caisse quand tu lui fais jouer un départ anticipé — se range comme un scénario : à la relecture, donne-lui un nom dans [[Scénario (vide : estimation officielle)]]. L'IA le propose quand le document, ou le nom de son fichier, dit l'hypothèse. Sans nom, deux simulations du même jour portent les mêmes lignes : la relecture montre alors celles que le document remplacerait, avec le montant d'avant et celui d'après."),
          ],
        },
        { note: tk("La situation officielle et les estimations officielles sont les chiffres de ta caisse, recopiés ou lus dans ses documents : Pécule ne les calcule pas, et ne compte pas tes trimestres passés. Le chiffre d'un scénario est celui que tu saisis — le simulateur de ta caisse de retraite sait jouer une hypothèse — ou une estimation de Pécule, qui reste une approximation : seule ta caisse donne un chiffre qui fait foi.") },
        tk("Ce que l'écran montre :"),
        {
          list: [
            tk("Les trimestres validés face aux trimestres requis, la date de départ au plus tôt et l'âge du taux plein."),
            tk("La pension selon l'âge de départ : la courbe des estimations officielles, et celle de chaque scénario."),
            tk("Ta carrière : périodes, employeurs, revenus et trimestres."),
          ],
        },
        { note: tk("Ces données sont privées : toi seul les vois. L'écran lit des documents français ; il est retiré d'office quand le foyer vit dans un autre pays.") },
      ],
      links: [
        { to: "/retraite", label: ["Retraite"] },
        { to: "/documents", label: ["Coffre"] },
      ],
      words: tk("pension trimestres relevé de carrière âge de départ taux plein info-retraite estimation officielle scénario hypothèse partir plus tôt temps partiel arrêt anticipé courbe comparer renommer assistant ajouter saisir à la main corriger retirer situation officielle trimestres requis âge légal période employeur revenu points sans IA estimer calculer calcul simulateur décote surcote salaire annuel moyen retraite de base complémentaire agirc arrco recalculer barèmes enfants majoration net brut prélèvements sociaux CSG autres régimes fonction publique indépendant affiner"),
    },
  ],
};
