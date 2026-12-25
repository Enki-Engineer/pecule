import { tk } from "../i18n.ts";
import type { ManualTheme } from "../manual.ts";

export const patrimoine: ManualTheme = {
  id: "patrimoine",
  title: tk("Patrimoine"),
  hint: tk("Épargne, placements, immobilier, crédits, crypto, projections"),
  articles: [
    {
      id: "patrimoine-vue-ensemble",
      title: tk("Lire son patrimoine"),
      summary: tk("Ce que tu possèdes, ce que tu dois, et comment cela évolue."),
      body: [
        tk("L'écran [[Patrimoine]] montre ta part : un compte, un bien ou un crédit commun y compte pour la quote-part enregistrée."),
        {
          list: [
            tk("[[Patrimoine net]] : ce que tu possèdes moins ce que tu dois encore."),
            tk("[[Actifs bruts]] : tout ce que tu possèdes, avant de retirer les crédits."),
            tk("[[Crédits restants]] : le capital qu'il te reste à rembourser."),
            tk("[[Disponible]] : comptes courants et épargne, ce qui se mobilise sans rien vendre."),
          ],
        },
        tk("Le patrimoine se range en six poches : immobilier, crypto, placements, épargne, comptes et autres. Sur ordinateur, clique sur une poche pour filtrer le tableau des actifs, et sur une date de la courbe pour voir la répartition ce jour-là et l'écart depuis."),
        tk("Les soldes des comptes viennent de la banque ; la crypto et les placements cotés suivent les cours du marché ; les autres valeurs se mettent à jour à la main. Un relevé du patrimoine est gardé chaque jour : c'est ce qui dessine la courbe."),
        tk("[[Ajouter]], en haut de l'écran, demande ce que tu ajoutes. En tête, mis en avant, [[Déposer un document]] : avec une IA branchée, c'est le plus rapide — Pécule lit un acte, un tableau d'amortissement ou un relevé et remplit l'écran à ta place, il te reste à relire. Sans IA, la carte reste là, dit qu'il en faut une et mène là où on la branche."),
        tk("Dessous, ce qui se saisit à la main, en quelques champs, sans rien d'autre que ce que tu sais déjà : [[Un livret ou un placement]], [[Un bien immobilier]], [[Un crédit]], [[De la crypto]] ou [[Un compte tenu à la main]]. Tu t'es trompé de ligne ? La flèche à gauche du titre de la feuille ramène à ce choix."),
      ],
      links: [{ to: "/patrimoine", label: ["Patrimoine"] }],
      words: tk("fortune richesse valeur nette actifs passifs évolution répartition combien je possède ajouter saisir à la main manuellement"),
    },
    {
      id: "placements",
      title: tk("Ajouter ou mettre à jour un placement"),
      summary: tk("Livret, assurance vie, PEA, épargne salariale, or : choisir son type, saisir sa valeur et la tenir à jour."),
      body: [
        {
          steps: [
            tk("Sur [[Patrimoine]], touche [[Ajouter]], puis [[Un livret ou un placement]]."),
            tk("Choisis son [[Type de placement]] : un livret, un PEL, une assurance vie, un PEA, un compte-titres, une épargne retraite ou salariale, des obligations, de l'or, un véhicule… Le type range le placement dans sa poche (épargne, placements ou autres) et propose son nom, que tu peux changer."),
            tk("Donne sa valeur actuelle et, si tu veux, l'établissement. Pour une assurance vie, un PEA ou une épargne salariale, [[Montant versé (facultatif)]] est ce que tu y as mis en tout : sa fiche montre alors la plus-value."),
            tk("Touche [[Ajouter]]."),
          ],
        },
        tk("Pour mettre une valeur à jour, touche la ligne du placement, saisis la nouvelle valeur et touche [[Enregistrer]]. Pour un placement coté, on saisit le nombre de parts et les espèces du compte : la valeur suit le cours."),
        {
          list: [
            tk("Une valeur saisie il y a plus de trois mois est rappelée dans [[À traiter]], sur le tableau de bord. Cet âge se règle, et un placement dont la valeur ne bouge pas peut ne plus être signalé : voir [À traiter](/manuel/a-traiter)."),
            tk("Un relevé de placement déposé au coffre propose la nouvelle valeur, à valider."),
            tk("L'assistant peut le faire : « mets mon livret A à 12 000 »."),
          ],
        },
        tk("Un nom mal écrit, un type à revoir, un établissement ou un montant versé à compléter : touche la ligne du placement, puis [[Nom, type, établissement, montant versé]]. Changer le type déplace le placement dans sa poche."),
        tk("Un placement saisi par erreur, ou que tu n'as plus : touche sa ligne, puis [[Retirer ce placement]]. Il ne compte plus ; les valeurs déjà relevées restent dans la courbe."),
        { note: tk("Un placement ajouté ici t'est propre. Les comptes bancaires, eux, arrivent avec leur banque. Un bien immobilier a sa propre fiche, comme des parts de SCPI : ils s'ajoutent par [[Un bien immobilier]]. Les livrets et les plans propres à la France (livret A, LDDS, PEL, PEA…) ne sont proposés qu'à un foyer installé en France.") },
      ],
      links: [{ to: "/patrimoine", label: ["Patrimoine"] }],
      words: tk("livret a ldds lep pel cel assurance vie pea compte titres actions épargne salariale pee per retraite obligations or véhicule type montant versé plus-value valeur mettre à jour ajouter un actif renommer retirer supprimer saisir à la main"),
    },
    {
      id: "versements-recus",
      title: tk("Suivre les versements d'un placement"),
      summary: tk("Coupons, intérêts, ce qu'une plateforme reverse : leur historique, le total par année et le rendement."),
      body: [
        tk("Un placement qui te verse de l'argent — les coupons d'une obligation, des intérêts, ce qu'une plateforme te reverse — peut suivre ces versements : Pécule les retrouve dans tes opérations, sans rien recopier."),
        {
          steps: [
            tk("Sur [[Patrimoine]], touche la ligne du placement, puis [[Suivre les versements reçus]]."),
            tk("Dans [[Texte du libellé]], écris un texte présent dans le libellé de ces entrées d'argent : le nom de l'émetteur ou de la plateforme, tel que la banque l'écrit."),
            tk("Choisis ce que devient la valeur, puis touche [[Suivre ces versements]]."),
          ],
        },
        {
          list: [
            tk("[[Valeur saisie]] : la valeur reste celle que tu saisis, les versements sont ce que le placement rapporte. C'est le cas d'une obligation ou de parts."),
            tk("[[Valeur = dernier versement]] : la valeur devient le dernier versement reçu et se met à jour seule après chaque synchronisation. C'est fait pour un portefeuille vidé à chaque versement ; entre deux versements, c'est une estimation de ce qu'il contient."),
          ],
        },
        tk("La fiche du placement montre alors le dernier versement, ce qui a été reçu sur douze mois, le total de chaque année et, quand les versements remontent à un an, le rendement : ce qui a été reçu sur douze mois, rapporté à la valeur. [[Voir ces opérations]] ouvre la liste des versements."),
        { note: tk("Seules les entrées d'argent de tes comptes sont lues. [[Modifier]] change le texte, [[Ne plus suivre]] arrête le suivi : la valeur redevient une valeur saisie. L'assistant peut le régler : « suis les coupons de mes obligations ».") },
      ],
      links: [{ to: "/patrimoine", label: ["Patrimoine"] }],
      words: tk("coupon obligation intérêts dividende versement rendement plateforme portefeuille reversé suivi automatique"),
    },
    {
      id: "immobilier",
      title: tk("Suivre un bien immobilier"),
      summary: tk("Valeur, crédits, équité, loyers et documents de chaque bien — et la pierre-papier : parts de SCPI, d'OPCI, financement participatif."),
      module: "immobilier",
      body: [
        tk("L'écran [[Immobilier]] liste les biens du foyer. La fiche d'un bien réunit sa valeur estimée, le capital restant dû sur ses crédits, l'équité (la valeur moins ce qui reste dû), et, pour un bien loué, le loyer, le rendement brut et ce qu'il laisse chaque mois une fois le crédit et les charges payés. Pour des parts, elle parle de revenus distribués plutôt que de loyer."),
        tk("Ces chiffres sont ceux du bien entier. Quand il n'est pas à toi en entier — un bien commun au foyer, un bien en indivision, un bien dont tu n'as que la nue-propriété ou l'usufruit —, l'encart [[Ta part]] dit ce qui t'en revient : ta quote-part de la valeur, du loyer et des charges, et de chaque crédit la part que ce crédit porte. C'est ce que compte ton patrimoine."),
        tk("Elle rattache aussi ce qui concerne le bien : ses crédits, son bail, sa taxe foncière, ses frais (les engagements du budget), ses documents et ses tâches."),
        {
          list: [
            tk("Ajouter un bien : [[Ajouter un bien]], en haut de l'écran. Choisis son type — une résidence, une location, un local, un parking, un terrain, un [[Bien détenu en SCI]] —, donne son nom, sa valeur estimée et ta part, puis coche les crédits qui le financent ; pour un bien qui rapporte, ajoute le loyer et les charges. La date et le prix d'achat, la surface sont facultatifs."),
            tk("Un bien en indivision — acheté à plusieurs, reçu d'une succession — avec des personnes qui ne sont pas dans ce Pécule : choisis [[En indivision]] et donne ta quote-part, celle de l'acte (50 à deux ; un tiers à trois : 1/3, ou 33,33 — Pécule compte alors un tiers exact, au centime). Dans un foyer de plusieurs membres, choisis d'abord [[À moi seul]]. La valeur, le loyer et les charges restent ceux du bien entier : Pécule en retient ta quote-part."),
            tk("Tu ne connais pas ta quote-part ? Elle est écrite dans l'acte : l'acte d'achat, la donation, ou l'attestation de propriété que le notaire dresse après une succession. En France, l'avis de taxe foncière et l'espace des impôts disent que le bien est en indivision, pas pour quelle part. Sans l'acte sous la main, demande-en une copie au notaire qui l'a dressé, ou au service de la publicité foncière dont dépend le bien : le formulaire n° 3233-SD lui fait dire qui détient quoi et les références des actes, le n° 3236-SD en demande la copie, pour quelques euros chacun. En attendant, saisis la part qu'on t'a dite : elle se corrige par [[Modifier]]."),
            tk("Un prêt pris à plusieurs pour ce bien : donne-lui sa part aussi, sur la fiche du crédit. Elle ne suit pas celle du bien — un prêt laissé en entier à côté d'une moitié de bien compte toute la dette dans ton patrimoine, ce qui n'est juste que si tu l'as emprunté seul."),
            tk("Un bien que tu possèdes avec un autre membre du foyer est [[Commun au foyer]] : chacun y voit sa part, 50 pour un couple à parts égales."),
            tk("Vos parts ne sont pas les mêmes — 60 et 40, deux tiers et un tiers ? Choisis [[Une part par membre]] à la place de [[La même part pour chacun]] et donne celle de chacun, telle que l'acte l'écrit. Un champ laissé vide : ce membre n'en détient rien, et son patrimoine n'en compte rien. Ce qui manque pour faire 100 % est à quelqu'un qui n'est pas du foyer. Sur la fiche, [[Parts des membres]] rappelle la part de chacun."),
            tk("Un bien démembré — reçu par donation ou par succession, quand un parent en garde l'usage : choisis [[Nue-propriété]] ou [[Usufruit]] à la place de [[Pleine propriété]]. Ton patrimoine ne compte alors pas la valeur du bien, mais ce que vaut ton droit. En France, le barème fiscal le chiffre : pour un [[Usufruit à vie]], donne la date de naissance de l'usufruitier — à 70 ans, l'usufruit vaut 40 % du bien et la nue-propriété 60 %, et Pécule refait le compte de lui-même quand l'âge change de palier ; pour un [[Usufruit à durée fixe]], donne sa date de fin. [[À la main]] te laisse écrire le pourcentage de ton acte ou de ton notaire ; hors de France, c'est la seule voie. Le démembrement se combine avec l'indivision : un tiers de la nue-propriété se saisit par sa quote-part et son droit."),
            tk("En nue-propriété, le loyer revient à l'usufruitier : [[Ta part]] ne t'en compte pas, et montre à côté de la valeur comptée ce que vaudra ta part en pleine propriété, à la fin de l'usufruit. Le barème fiscal est celui des donations et des successions, pas un prix de marché."),
            tk("La taxe foncière : l'avis porte le montant du bien entier, et la fiche dit, sous [[Taxe foncière]], ce qui en est [[À ta charge]] — ta quote-part d'un bien à plusieurs, rien pour un bien dont tu n'as que la nue-propriété (c'est l'usufruitier qui la paie : en France, c'est la loi) ni pour un bien qu'une société détient (c'est elle qui la paie), tout sinon. La bulle « i », à côté, l'explique sans jargon. Vous faites autrement — tu la paies en entier, ou quelqu'un d'autre la paie pour tous ? [[Modifier]], puis [[Qui paie la taxe foncière ?]] : [[Moi, en entier]], [[Moi, pour ma quote-part]] ou [[Quelqu'un d'autre]]. Ce choix vaut pour le bien : un bien commun que le foyer paie en entier se répartit entre vous d'après vos parts. L'assistant le fait aussi : « la taxe foncière de la maison de Nantes, c'est ma sœur qui la paie »."),
            tk("Un bien loué à plusieurs — un immeuble de plusieurs logements, une maison divisée en appartements, une colocation où chaque chambre a son bail : sur sa fiche, [[Loué en plusieurs logements ou chambres ?]] ouvre la feuille du premier, qui reprend le loyer et le bail déjà saisis sur le bien ; [[Ajouter un logement ou une chambre]] ajoute les suivants. Chacun a son nom, son loyer, son bail, son dépôt de garantie et sa surface. Le loyer du bien devient la somme de ceux qui sont loués : il ne se saisit plus sur le bien, et le rendement, ce que le bien laisse chaque mois et [[Ta part]] le suivent."),
            tk("Un locataire s'en va : ouvre son logement et allume [[Vacant en ce moment]], plutôt que de le retirer. Son loyer sort de celui du bien, et le bloc [[Logements et chambres]] dit à côté ce que le bien rapporterait tout loué. [[Retirer ce logement]] est pour un logement saisi par erreur ; le dernier retiré rend au bien son loyer et son bail. Les charges restent celles du bien, en une ligne : ce que tu paies pour lui."),
            tk("Un [[Bien détenu en SCI]] se décrit comme un autre : la valeur du bien entier, et pour ta part le pourcentage des parts de la SCI que tu détiens. Sa taxe foncière, c'est la SCI qui la paie : Pécule ne t'en compte rien. Tu préfères compter ta part ? [[Modifier]], puis [[Qui paie la taxe foncière ?]]."),
            tk("De la pierre-papier : [[Parts de SCPI]], [[Parts d'OPCI]], [[Financement participatif immobilier]] et [[Groupement foncier (forêt, vigne)]] se choisissent dans le même type. La feuille demande alors ce que valent tes parts et, si tu veux, la société de gestion, le nombre de parts, les revenus distribués par mois et la souscription (date, montant investi, frais) : la fiche en tire le rendement. Un crédit qui a financé les parts se coche comme pour un bien."),
            tk("Tu avais déjà saisi ce bien comme un placement ? La feuille le propose ([[Déjà dans ton patrimoine ?]]) : le bien reprend sa valeur au lieu de compter deux fois."),
            tk("Avec une IA branchée, tu peux aussi déposer son acte, son compromis ou son bail dans le coffre : Pécule en lit les données et te les propose."),
            tk("Corriger sa fiche : [[Modifier]], en haut de la fiche — nom, type, valeur, part, droit détenu, loyer et charges, achat, crédits. [[Retirer ce bien]] retire sa fiche, sa valeur et ses taxes foncières ; ses crédits et ses documents restent."),
            tk("Mettre à jour sa seule valeur : sur [[Patrimoine]], touche sa ligne dans la poche immobilier."),
            tk("Loyer, charges, bail, valeur, quote-part, droit détenu : l'assistant peut les corriger — « passe le loyer de l'appartement d'Angers à 720 », « je n'ai que la nue-propriété de la maison de Nantes, l'usufruitier est né le 2 janvier 1956 », « la maison de Nantes est à Alex pour 60 % et à Camille pour 40 % »."),
            tk("L'assistant tient aussi les logements d'un bien loué à plusieurs : « la maison d'Angers est louée en deux appartements, 620 au rez-de-chaussée et 580 à l'étage », « le locataire de la chambre 2 est parti »."),
            tk("Faits clés : l'assistant les tient à jour — « note que le diagnostic de l'appartement d'Angers est passé en C », « retire l'ancienne assurance de sa fiche »."),
          ],
        },
        { note: tk("Un bien commun ou en indivision est compté pour ta part dans ton patrimoine ; une nue-propriété ou un usufruit, pour ce que vaut ce droit.") },
      ],
      links: [{ to: "/immobilier", label: ["Immobilier"] }],
      words: tk("maison appartement résidence principale secondaire locatif loyer local commercial parking garage cave terrain sci scpi opci pierre-papier parts société de gestion financement participatif crowdfunding groupement foncier forestier viticole gff gfv forêt vigne revenus distribués équité rendement bien immobilier valeur ajouter saisir à la main modifier retirer supprimer indivision indivis indivisaire coindivisaire quote-part quotité succession héritage hérité acheté à plusieurs moitié tiers part démembrement démembré nue-propriété nu-propriétaire usufruit usufruitier donation viager barème fiscal pleine propriété parts inégales répartition part par membre colocation colocataire immeuble de rapport plusieurs logements appartements chambres bail par chambre vacant vacance locative logement vide"),
    },
    {
      id: "credits",
      title: tk("Suivre un crédit"),
      summary: tk("Capital restant dû, prochaine échéance, coût du crédit et tableau d'amortissement."),
      body: [
        tk("Les crédits figurent en bas de l'écran [[Patrimoine]]. La fiche d'un crédit montre le capital restant dû, ce qui est déjà remboursé, la mensualité, la date de fin, et le détail de la prochaine échéance : capital, intérêts, assurance."),
        tk("Sur ordinateur s'y ajoutent ce que coûte chaque année, les conditions du prêt, le coût total du crédit et le tableau d'amortissement, année par année."),
        {
          list: [
            tk("Ajouter un crédit : sur [[Patrimoine]], [[Ajouter]] puis [[Un crédit]]. Donne le capital emprunté, le taux, la durée en mois et le jour de la première échéance ; l'assurance et le bien financé sont facultatifs. Pécule calcule l'échéancier et affiche la mensualité avant d'enregistrer : compare-la à ce que ta banque prélève."),
            tk("Tu n'as plus le prêt d'origine sous la main ? Saisis ce qu'il en reste : le capital restant dû, la prochaine échéance et le nombre de mois restants."),
            tk("Avec une IA branchée, tu peux aussi déposer son tableau d'amortissement ou son offre de prêt dans le coffre : Pécule le lit et te propose le crédit, à valider. C'est alors le tableau de la banque qui fait foi."),
            tk("Le capital restant dû est celui de l'échéancier, à la dernière échéance passée."),
            tk("La prochaine mensualité et la fin du crédit figurent dans l'échéancier."),
            tk("[[Modifier]], en haut de la fiche : le nom, la banque, le bien financé et ta part. Pour un crédit saisi à la main, aussi le capital, le taux, la durée et l'assurance : l'échéancier est recalculé. [[Retirer ce crédit]] le retire avec son échéancier."),
            tk("Un crédit [[Commun au foyer]] compte la même part pour chacun, ou [[Une part par membre]] quand vous ne le remboursez pas à parts égales — 70 et 30, ou tout pour l'un de vous : chacun voit sa part de ce qu'il reste dû. La part d'un crédit se règle à part de celle du bien qu'il finance."),
            tk("L'assistant peut corriger un crédit : son nom, le bien qu'il finance, la part de chacun — « le prêt de la maison de Nantes est à nous deux, compte-le pour moitié à chacun », « rattache le prêt travaux à l'appartement d'Angers ». Pour un crédit saisi à la main, aussi son capital, son taux et sa durée."),
          ],
        },
        { note: tk("Un crédit saisi à la main le dit sur sa fiche : son échéancier est un calcul, qui peut s'écarter de quelques euros de celui de la banque. Un prêt renégocié ou remboursé en partie se met à jour en déposant le nouveau tableau d'amortissement, ou en corrigeant ses chiffres s'il est saisi à la main.") },
      ],
      links: [{ to: "/patrimoine", label: ["Patrimoine"] }],
      words: tk("prêt emprunt immobilier mensualité amortissement capital restant dû intérêts assurance emprunteur ajouter saisir à la main taux durée modifier retirer supprimer"),
    },
    {
      id: "crypto",
      title: tk("Suivre ses cryptomonnaies"),
      summary: tk("Portefeuilles lus par leur adresse, exchanges reliés par une clé en lecture seule, compte CoinStats ou positions saisies à la main."),
      module: "crypto",
      body: [
        tk("L'écran [[Crypto]] donne la valeur totale, la variation sur 24 heures, les positions par crypto et par portefeuille, et le [[Journal des mouvements]], que tu tiens toi-même. [[Ajouter un portefeuille]] propose plusieurs façons de relier ce que tu as ; elles se combinent, et [[Synchroniser]] relit tout sans attendre le lendemain."),
        {
          list: [
            tk("[[Un portefeuille, par son adresse publique]] : colle l'adresse, Pécule reconnaît la blockchain, montre ce qu'il a trouvé, puis relit le portefeuille chaque jour. Aucun compte à ouvrir, aucune clé à créer ; chaque membre ajoute les siens."),
            tk("[[Un exchange, par une clé en lecture seule]] : Kraken, Binance, Coinbase, Bitpanda, Bitvavo, OKX, Bybit, KuCoin, Bitget, Bitfinex ou Crypto.com Exchange. Choisis l'exchange et suis ses étapes ; Pécule lit le compte tout de suite, puis chaque jour ; chaque membre relie les siens."),
            tk("[[Une appli, par son export]] : l'appli Crypto.com (historique « Crypto Wallet », au format CSV) et SwissBorg (relevé « Account Statement », au format Excel) n'ont pas de clé d'API. Dépose leur fichier ; Pécule en tire le solde de chaque crypto, et un mouvement déjà connu n'est jamais compté deux fois. À refaire de temps en temps, avec l'export de la période écoulée."),
            tk("[[Un compte CoinStats]] : un agrégateur, utile pour ce que Pécule ne lit pas lui-même (une blockchain ou un exchange absents de la liste, un jeton rare, un dépôt dans un protocole). Un compte par foyer ; l'administrateur saisit sa clé dans [[Réglages]] → [[Comptes et banques]]."),
            tk("À la main : demande à l'assistant d'ajouter une position, puis touche une crypto pour corriger sa quantité."),
          ],
        },
        tk("Ce que Pécule lit à une adresse :"),
        {
          list: [
            tk("Bitcoin : une adresse, ou mieux la clé publique étendue du compte (elle commence par xpub, ypub ou zpub). Un Ledger ou un Trezor change d'adresse à chaque réception : la clé étendue les couvre toutes. Elle se trouve dans les détails avancés du compte, dans l'appli du portefeuille."),
            tk("Ethereum et les chaînes compatibles (Base, Arbitrum, Optimism, Polygon, BNB Chain, Avalanche, Gnosis, Linea) : une seule adresse 0x… pour toutes. Pécule lit la monnaie de chaque chaîne et les jetons les plus courants ; sur Ethereum et Optimism, il trouve aussi un jeton plus rare, pourvu qu'il ait un cours connu et vaille plus d'un centime. Un NFT ou un dépôt dans un protocole ne sont pas lus."),
            tk("Solana : les SOL du portefeuille, ceux mis en staking et les jetons les plus courants."),
            tk("Cardano : une adresse du portefeuille suffit (addr1… ou stake1…) ; Pécule lit le solde de tout le portefeuille, récompenses de staking comprises, pas ses jetons natifs."),
            tk("MultiversX : les EGLD du portefeuille, les EGLD délégués et les jetons que MultiversX sait valoriser."),
            tk("VeChain : ses adresses ont la forme de celles d'Ethereum ; la même adresse 0x… y est lue aussi (VET et VTHO)."),
            tk("Un validateur Ethereum, par son numéro ou sa clé publique."),
          ],
        },
        { warning: tk("Une adresse publique permet de lire, jamais de dépenser. Ne saisis jamais ta phrase de récupération ni une clé privée : Pécule ne les demande pas, et te le dit si tu en colles une.") },
        { warning: tk("La clé d'un exchange doit être en lecture seule : elle montre les soldes, elle ne peut ni vendre ni retirer. Quand l'exchange dit les droits d'une clé (Binance, Coinbase, Bitpanda, Bybit, Bitfinex), Pécule refuse celle qui peut faire plus ; chez les autres, suis le guide et ne coche que la lecture. La clé est gardée chiffrée et n'est plus jamais affichée.") },
        {
          list: [
            tk("Un exchange ne se lit pas par une adresse : ses comptes ne sont pas sur une adresse à toi. Relie-le par sa clé ; pour un exchange que Pécule ne connaît pas, passe par CoinStats ou saisis la position à la main."),
            tk("Chez un exchange, Pécule lit les soldes du compte, épargne et staking compris quand l'exchange les donne. Les contrats à terme ne sont pas lus, ni les actions et métaux de Bitpanda."),
            tk("Si l'exchange n'accepte plus la clé (une clé Bitpanda vaut un an au plus, une clé peut être retirée, une clé limitée à une adresse IP ne sert plus quand celle de Pécule change), le compte est marqué « [[clé refusée]] » et garde ses quantités : retire-le, puis relie-le avec une nouvelle clé."),
            tk("Un compte tenu par ses exports ne se relit pas seul : il se met à jour quand tu déposes un nouveau fichier. Ce qui est immobilisé dans l'appli (staking, carte) reste compté ; compare les soldes à ceux de l'appli après un dépôt. Si l'appli en affiche un autre (son export a parfois un trou, des récompenses anciennes par exemple), le crayon du portefeuille ([[Corriger un solde]]) enregistre le solde affiché : Pécule part de lui, et les mouvements des exports suivants s'y ajoutent."),
            tk("Les cours viennent de CoinGecko et se rafraîchissent d'eux-mêmes."),
            tk("En tête de l'écran, [[Évolution]] trace la valeur de tes cryptos jour après jour, sur un mois, trois mois, six mois ou depuis le début, avec l'écart sur la période. Le dernier point est la valeur à l'instant ; un portefeuille ajouté ou retiré fait bouger la courbe comme un achat ou une vente."),
            tk("La liste des portefeuilles est rangée par provenance — [[Par leur adresse]], [[Exchanges]], [[Par leurs exports]], [[Via CoinStats]], [[Saisis à la main]] — avec le total de chacune : on voit d'un coup d'œil ce qui dépend de quoi. Les portefeuilles qui ne comptent rien se replient. Touche un portefeuille pour faire ressortir ses cryptos dans [[Par crypto]], avec ce qu'il porte de chacune ; [[Tout afficher]] revient à la liste entière."),
            tk("Décoche un portefeuille pour l'écarter du total. Un portefeuille que tu as ajouté toi-même se retire par la corbeille ([[Retirer ce portefeuille]])."),
            tk("Un même portefeuille suivi par deux voies compterait double. Quand une source que tu as reliée toi-même et une source venue d'un autre outil portent les mêmes avoirs, Pécule le signale ([[Compté deux fois ?]]) : [[Ne compter qu'une fois]] garde ta lecture directe, crypto par crypto, et laisse à l'autre ce qu'elle est seule à voir. Il signale de même la ligne saisie à la main qui ferait doublon ([[Archiver la ligne saisie à la main]])."),
            tk("Si une blockchain ou un exchange ne répond pas un jour, Pécule garde les quantités de la veille et réessaie."),
            tk("Un portefeuille que CoinStats rend vide, ou bien plus bas qu'à la lecture d'avant, est marqué « [[à vérifier]] » et garde ses positions : sa connexion est peut-être cassée. S'il a vraiment été vidé ou vendu, [[C'est exact]] confirme la nouvelle valeur."),
          ],
        },
        { note: tk("Une ligne saisie à la main que CoinStats couvre ensuite est archivée d'elle-même, pour ne pas compter deux fois. Une ligne archivée se remet en compte ([[Remettre en compte]]) ou se supprime pour de bon par sa corbeille ([[Supprimer la ligne archivée]]).") },
      ],
      links: [
        { to: "/patrimoine/crypto", label: ["Crypto"] },
        { to: "/reglages/connexions?c=coinstats", label: ["Réglages", "Comptes et banques"] },
      ],
      words: tk("bitcoin ethereum solana cryptomonnaie wallet portefeuille adresse publique xpub ledger trezor metamask phantom coinstats coingecko cardano vechain multiversx exchange kraken binance coinbase bitpanda bitvavo okx bybit kucoin bitget bitfinex crypto.com swissborg export csv excel xlsx relevé fichier clé api lecture seule staking blockchain"),
    },
    {
      id: "journal-crypto",
      title: tk("Tenir le journal de ses cryptos"),
      summary: tk("Tes achats, ventes, transferts et récompenses, notés avec leur date, leur montant et leur raison."),
      module: "crypto",
      body: [
        tk("En bas de l'écran [[Crypto]], le [[Journal des mouvements]] garde le récit de ce que tu as fait de tes cryptos : un achat, une vente, un transfert vers un autre portefeuille, une mise en staking, ce qu'elle rapporte. C'est toi qui l'écris ; il ne change ni tes positions ni leur valeur, qui viennent de tes portefeuilles."),
        {
          steps: [
            tk("Touche [[Ajouter un mouvement]]."),
            tk("Choisis son genre (achat, vente, dépôt, transfert, staking…) et sa date. [[Sur une période]] sert à résumer plusieurs mouvements en une ligne : les récompenses d'une année, une série de virements."),
            tk("Indique la crypto et la quantité, puis le montant. Le cours, les frais et la plateforme sont facultatifs : sans cours noté, un achat ou une vente affiche le montant divisé par la quantité."),
            tk("Écris un titre si celui que Pécule propose ne te va pas, et dans la note ce que tu voudras retrouver : la raison du mouvement, d'où viennent les fonds, la référence de l'ordre."),
            tk("Touche [[Ajouter au journal]]."),
          ],
        },
        {
          list: [
            tk("Touche un mouvement pour le corriger ([[Modifier le mouvement]]) ou le retirer ([[Supprimer ce mouvement]])."),
            tk("Un ordre posé et pas encore exécuté, un retrait en cours d'examen : coche [[En attente##mouvement]]. Le mouvement reste en vue en tête du journal, même replié ; quand il passe, ouvre-le, décoche la case et complète la date, la quantité, le cours et les frais."),
            tk("Le nom d'un de tes portefeuilles reliés, choisi comme plateforme, rattache le mouvement à ce portefeuille : s'il change de nom, le journal suit."),
            tk("L'assistant tient aussi le journal : dis-lui ce que tu as fait (« hier, j'ai acheté 0,02 BTC sur Coinbase »), il te montre le mouvement avant de l'écrire. Il peut de même corriger ou retirer un mouvement."),
            tk("Le journal est à toi : un autre membre du foyer ne le voit pas."),
          ],
        },
        tk("Au-dessus du journal, Pécule te propose des mouvements à noter, d'après ce qu'il lit déjà :"),
        {
          list: [
            tk("une opération bancaire vers une plateforme crypto, ou qui en revient — un virement, un paiement par carte —, reconnue à son libellé sur tes comptes et sur les comptes communs ;"),
            tk("un solde qui a bougé entre deux synchronisations d'un portefeuille : un achat ou une vente (de la monnaie contre une crypto), un échange, un transfert d'un de tes portefeuilles à un autre, une arrivée ou un départ dont l'autre bout n'est pas connu."),
          ],
        },
        {
          list: [
            tk("[[Noter]] ouvre le mouvement déjà rempli : relis-le, corrige ce qui doit l'être, puis ajoute-le. [[Écarter]] retire la proposition pour de bon. Rien n'est écrit au journal sans ce geste."),
            tk("Un mouvement noté depuis une opération bancaire lui reste relié : elle n'est plus proposée. Une opération que le journal raconte déjà — un dépôt, un retrait, un achat ou une vente sur la même plateforme, aux mêmes dates ou sur une période qui les couvre — n'est pas proposée non plus."),
            tk("Pour un solde qui a bougé, Pécule ne connaît que l'avant et l'après : le montant d'un achat ou d'une vente est la monnaie dépensée ou reçue, celui d'un transfert une estimation au cours du jour. Les petits écarts — récompenses au fil de l'eau, poussière — ne sont pas proposés, ni ce que porte un portefeuille le jour où tu le relies."),
            tk("Chez un exchange dont Pécule sait lire le registre — Kraken, quand ta clé porte aussi le droit « Query ledger entries » —, un achat ou une vente est proposé avec sa vraie date, son cours d'exécution et ses frais, au lieu d'une estimation. Ce droit s'ajoute à une clé existante, dans les réglages de l'API chez Kraken ; il ne permet que de lire."),
            tk("Le journal est rangé par année, et chaque année porte ses chiffres, comme les mois de l'écran [[Opérations]] : [[Dépôts##journal]] (la monnaie versée sur les plateformes), [[Retraits##journal]] (celle qui en est revenue) et [[Frais]] (ceux que tu as notés sur tes mouvements). [[Total]] les additionne sur tout le journal. Un mouvement en attente n'y compte pas ; un mouvement qui résume une période compte l'année où elle commence. Ce n'est pas une plus-value : le journal ne dit pas tout ce que tu as acheté."),
            tk("L'assistant voit aussi ces propositions : demande-lui ce qu'il reste à noter."),
          ],
        },
        tk("Un portefeuille tenu par ses exports (l'appli Crypto.com, SwissBorg) garde tous les mouvements lus dans les fichiers que tu as déposés. Dans [[Par portefeuille]], [[Voir ses mouvements]] les montre, du plus récent au plus ancien, tels que l'appli les écrit ; touche une ligne pour la noter au journal — le mouvement s'ouvre rempli, tu le relis et tu ajoutes le montant. Une ligne déjà notée le dit. Rien n'y est noté d'office : un export compte des centaines de lignes, à toi de choisir celles qui comptent."),
        { note: tk("Le journal n'a pas à suivre chaque ligne d'un relevé : note ce qui compte pour toi, et résume le reste par période.") },
      ],
      links: [{ to: "/patrimoine/crypto", label: ["Crypto"] }],
      words: tk("journal mouvements crypto achat vente transfert dépôt retrait staking récompenses intérêts minage airdrop ordre en attente cours limite frais historique note"),
    },
    {
      id: "projections",
      title: tk("Projections de patrimoine"),
      summary: tk("Ce que deviendrait ton patrimoine dans quelques années, selon trois scénarios."),
      module: "projections",
      body: [
        tk("L'écran [[Projections]] montre ton patrimoine à un horizon de plusieurs années, poche par poche, selon trois scénarios : prudent, central et favorable. Chaque poche affiche son point de départ et les hypothèses de chaque scénario."),
        {
          list: [
            tk("Ajouter une poche : [[Ajouter]], en haut de l'écran. Donne son nom, ce qu'elle vaudrait à l'horizon dans chacun des trois scénarios et, si tu veux, ce sur quoi tu comptes — versements, rendement, prix. La première poche fixe l'horizon ; les suivantes le reprennent."),
            tk("Le crayon d'une poche rouvre sa feuille pour la corriger ; [[Retirer cette poche]] la retire avec ses trois scénarios."),
            tk("L'assistant les construit aussi avec toi, après ta confirmation : « ajoute aux projections 2031 une poche PEA : 45 000 en prudent, 60 000 en central, 75 000 en favorable ». Il sait écrire des hypothèses différentes pour chaque scénario."),
          ],
        },
        { note: tk("Ce sont des hypothèses, pas des prévisions : revois-les de temps en temps. Une projection t'est propre, sauf si tu demandes qu'elle soit commune au foyer.") },
      ],
      links: [{ to: "/projections", label: ["Projections"] }],
      words: tk("simulation futur scénario prévision horizon long terme hypothèses rendement poche ajouter saisir à la main corriger retirer"),
    },
  ],
};
