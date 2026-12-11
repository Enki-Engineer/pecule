import { tk } from "../i18n.ts";
import type { ManualTheme } from "../manual.ts";

export const assistant: ManualTheme = {
  id: "assistant",
  title: tk("Assistant"),
  hint: tk("Poser une question, faire faire une action, parler à voix haute"),
  articles: [
    {
      id: "assistant-ouvrir",
      title: tk("Parler à l'assistant"),
      summary: tk("Où il s'ouvre, comment lui écrire, et ce qu'il sait de l'écran ouvert."),
      body: [
        {
          list: [
            tk("Sur ordinateur : ⌘J, ou le bouton [[Assistant]] de la barre du haut. Sur un grand écran il s'ouvre en panneau à droite, à côté de ce que tu regardes ; ⌘⇧J l'ouvre en plein écran."),
            tk("Sur téléphone : le bouton rond au centre de la barre du bas."),
            tk("Depuis un autre écran : [[Demander à l'assistant]] prépare la question sur l'élément ouvert."),
            tk("Depuis la fiche d'une opération : le bouton [[Assistant]] joint l'opération à ta question. Sur un grand écran, le panneau s'ouvre à côté de la fiche, qui reste ouverte ; sur téléphone, l'assistant prend l'écran et l'opération reste jointe, en pastille au-dessus du champ."),
          ],
        },
        tk("Écris ta question et envoie avec Entrée (Maj + Entrée va à la ligne). Une conversation vide propose des questions et des actions toutes prêtes."),
        tk("Pendant qu'il répond, le bouton d'envoi devient [[Arrêter la réponse]] : ce qui est déjà écrit reste dans la conversation, et [[Relancer]] repose la même question."),
        tk("Dans le panneau, l'assistant sait quel écran est ouvert : devant une opération, une facture, un bien ou un document, « cette opération » ou « ce document » désigne celui que tu regardes. Une pastille au-dessus du champ le rappelle ; sa croix l'écarte."),
        { note: tk("L'assistant demande un fournisseur d'IA branché ; sans lui, tout le reste de Pécule fonctionne. Voir [Brancher un fournisseur d'IA](/manuel/brancher-ia).") },
      ],
      links: [{ to: "/assistant", label: ["Assistant"] }],
      words: tk("ia chat discuter poser une question ouvrir l'assistant panneau intelligence artificielle claude"),
    },
    {
      id: "assistant-questions",
      title: tk("Ce qu'on peut lui demander"),
      summary: tk("Des chiffres, des explications, de l'aide sur l'appli, et des actions."),
      body: [
        {
          list: [
            tk("Tes chiffres : « combien ai-je dépensé en restaurants cette année ? », « où puis-je faire des économies ? », « comment évolue mon patrimoine ? ». Il calcule avec les mêmes définitions que les écrans, et ajoute un tableau ou un graphique quand cela aide."),
            tk("Une opération ou un achat : « c'est quoi ce prélèvement ? », « qu'ai-je acheté sur cette commande ? » — il lit les factures reliées."),
            tk("Tes papiers : « quand finit mon bail ? », « que dit mon contrat d'assurance sur le vol ? » — il cherche dans le coffre."),
            tk("Ce qui t'attend : échéances, prélèvements à venir, comptes qui passeraient sous leur seuil."),
            tk("Ce qui revient chaque mois : « quels sont mes abonnements ? », « quelles sont mes charges fixes ? ». Il les reconnaît dans ton historique et dit lesquelles sont déjà au budget."),
            tk("L'appli elle-même : « comment relier ma banque ? », « où règle-t-on les notifications ? » ou, depuis le panneau, « à quoi sert cet écran ? ». Il lit ce manuel, donne les étapes et le lien vers l'écran."),
            tk("Des actions : classer, corriger, ajouter, régler. Voir [Les actions et leur confirmation](/manuel/assistant-actions)."),
          ],
        },
        tk("Il répond dans ta langue et te tutoie. Les liens vers les écrans de Pécule qu'il écrit sont cliquables."),
        { warning: tk("Ses réponses sont une aide à la décision, pas un conseil financier, fiscal ou juridique. Il ne peut ni faire de virement, ni rien modifier en dehors de Pécule.") },
      ],
      links: [{ to: "/assistant", label: ["Assistant"] }],
      words: tk("exemples de questions que sait faire l'assistant capacités aide comment faire où trouver demander"),
    },
    {
      id: "assistant-actions",
      title: tk("Les actions et leur confirmation"),
      summary: tk("L'assistant propose, tu confirmes : rien n'est modifié sans ton accord."),
      body: [
        tk("Quand tu demandes une action, l'assistant affiche une carte [[Action proposée]] qui décrit exactement ce qui va changer, avec la valeur d'avant et celle d'après quand il y en a une."),
        {
          list: [
            tk("[[Confirmer]] exécute l'action ; [[Annuler]] l'abandonne."),
            tk("Écrire un nouveau message au lieu de confirmer annule la proposition."),
            tk("Une proposition expire au bout de 30 minutes : rien n'est fait si tu confirmes trop tard."),
            tk("Une action faite reste dans la conversation, avec une coche. Pour revenir dessus, demande-lui l'inverse."),
          ],
        },
        tk("Ce qu'il sait faire : classer des opérations et créer des règles, noter une opération, relier ou corriger une facture, corriger le classement d'un document, ajouter, cocher, corriger ou retirer une tâche, gérer les engagements et les revenus du budget, créer une enveloppe ou un objectif, mettre à jour un placement, un bien ou une position crypto, tenir le journal de tes cryptos, gérer les catégories et les postes, construire des projections, lancer une synchronisation, et changer certains réglages."),
        { note: tk("Chaque action faite par l'assistant est notée dans le journal des modifications : [[Réglages]] → [[Suivi technique]].") },
      ],
      links: [{ to: "/assistant", label: ["Assistant"] }],
      words: tk("confirmer valider refuser action proposée modifier à ma place sécurité annuler une action"),
    },
    {
      id: "assistant-reglages",
      title: tk("Lui faire changer un réglage"),
      summary: tk("Ce que l'assistant peut régler à ta place, et ce qui reste à faire à l'écran."),
      body: [
        tk("Demande-le simplement : « passe en sombre », « mets Pécule en anglais », « masque les montants ». Comme toute action, le réglage t'est montré avant d'être appliqué."),
        {
          list: [
            tk("Sur l'appareil que tu utilises : clair, sombre ou automatique, la couleur, les thèmes de l'année, la densité, les montants masqués, l'ouverture instantanée."),
            tk("Pour toi, sur tous tes appareils : la langue, les équivalences amusantes, l'alerte de solde bas (seuil, délai, comptes surveillés), et les types de notifications que reçoivent tes appareils."),
            tk("Tes comptes : le nom affiché, un compte masqué ou sorti des statistiques."),
            tk("Pour le foyer, si tu en es l'administrateur : le jour retenu pour les achats par carte, les écrans affichés."),
            tk("Et aussi : enveloppes, objectifs, engagements et revenus du budget, catégories."),
          ],
        },
        tk("Ce qui touche à la sécurité ou à un service extérieur se fait à l'écran : clés d'accès, mots de passe et membres, connexion d'une banque, fournisseur d'IA, activation des notifications sur un appareil, sauvegarde, pays et devise du foyer, mode démo. L'assistant t'explique alors la marche à suivre et te donne le lien."),
        { warning: tk("N'écris jamais une clé, un mot de passe ou un code reçu par SMS à l'assistant : ta question part chez ton fournisseur d'IA et reste écrite dans la conversation. Un message qui contient une clé privée ou une clé d'API est refusé : il n'est ni envoyé ni enregistré.") },
        { tip: tk("Pour savoir où se trouve un réglage, demande-le lui : il te donne le lien vers le bon écran.") },
      ],
      links: [{ to: "/reglages", label: ["Réglages"] }],
      words: tk("changer un réglage par l'assistant paramètre configurer à ma place mode sombre langue demander"),
    },
    {
      id: "premier-bilan",
      title: tk("Faire le point pour bien démarrer"),
      summary: tk("Tes comptes viennent d'arriver : l'assistant regarde ce qu'ils disent et te propose par où commencer."),
      body: [
        tk("Une fois tes premiers comptes arrivés, et si le foyer a une IA branchée, le tableau de bord affiche la carte [[Faire le point avec l'assistant]]. [[Faire le point]] ouvre l'assistant, la demande déjà écrite dans son champ : envoie-la telle quelle, ou complète-la."),
        {
          list: [
            tk("Il lit tes comptes et la période qu'ils couvrent, tes revenus réguliers, ce qui revient chaque mois — prélèvements, abonnements, loyer — avec son total, et ce qui reste à classer."),
            tk("Il propose ensuite deux ou trois suites, la plus utile d'abord : classer les opérations à classer, inscrire au budget ce qui revient et n'y est pas encore, poser une alerte de solde bas, déposer tes relevés pour remonter plus loin."),
            tk("Tu choisis. Chaque action t'est montrée avant d'être faite : voir [Les actions et leur confirmation](/manuel/assistant-actions)."),
          ],
        },
        tk("La carte ne s'affiche qu'une fois : elle disparaît quand tu l'ouvres ou la fermes, sur tous tes appareils. Pour refaire le point plus tard, une conversation vide de l'assistant propose [[Faire le point sur mes comptes]] parmi ses actions."),
        { note: tk("Ce qui revient chaque mois se reconnaît à partir de trois mois d'historique : avec moins, l'assistant le dit, et le bilan s'étoffera plus tard. La carte n'est proposée qu'aux membres arrivés depuis la version 1.67 de Pécule ; l'action de l'assistant, elle, est là pour tout le monde.") },
      ],
      links: [{ to: "/assistant", label: ["Assistant"] }],
      words: tk("bilan de départ premier bilan démarrer commencer abonnements charges fixes récurrent ce qui revient chaque mois premiers pas accompagnement"),
    },
    {
      id: "assistant-pieces-jointes",
      title: tk("Lui confier une facture ou un document"),
      summary: tk("Joins un PDF ou une photo : il le range, le lit et te dit quoi en faire."),
      body: [
        {
          steps: [
            tk("Touche le trombone du champ de l'assistant, ou glisse le fichier dessus. Trois fichiers au plus, PDF ou photo."),
            tk("Ajoute un mot si tu veux, puis envoie."),
            tk("Le fichier est rangé — une facture dans [[Factures]], tout autre document dans le coffre — puis l'assistant dit ce que c'est et ce qu'il en retient."),
          ],
        },
        {
          list: [
            tk("Pour une facture : il cherche l'opération qui l'a payée et propose de la relier, signale la garantie, et demande ce qui manque si la lecture est incomplète."),
            tk("Pour un document : il signale une échéance utile et propose un rappel dans l'échéancier."),
            tk("Pour un devis : il peut le comparer à ton contrat en cours."),
          ],
        },
      ],
      links: [{ to: "/assistant", label: ["Assistant"] }],
      words: tk("pièce jointe trombone joindre fichier photo pdf déposer envoyer un document à l'assistant"),
    },
    {
      id: "comparer-un-contrat",
      title: tk("Comparer une offre à son contrat"),
      summary: tk("Un devis d'électricité, d'assurance, de box ou de crédit vaut-il mieux que ce que tu as ?"),
      body: [
        tk("L'assistant compare un devis ou une proposition à ton contrat en cours : électricité, gaz, assurance, box, mobile, véhicule, crédit. Il retrouve le contrat dans le budget et dans le coffre, et part de ce qui a réellement été prélevé sur douze mois."),
        {
          steps: [
            tk("Dans l'assistant, touche [[Comparer un devis à mon contrat]] : le choix du fichier s'ouvre."),
            tk("Joins le devis (jusqu'à trois offres) et envoie."),
            tk("Lis le verdict, puis le tableau critère par critère : prix, garanties, franchises, engagement, frais, total sur douze mois."),
          ],
        },
        {
          list: [
            tk("Il dit ce que l'offre a en moins ou en plus, et demande ce qui manque pour trancher — la consommation annuelle d'électricité, par exemple — au lieu de conclure."),
            tk("Si l'offre est meilleure : le dernier jour pour résilier, un rappel, puis la mise à jour du budget une fois le changement fait."),
            tk("On peut partir d'ailleurs : [[Comparer à mon contrat actuel]] sur un devis du coffre, [[Comparer à une offre]] sur un contrat du coffre, un engagement du budget ou un renouvellement de l'échéancier."),
          ],
        },
        { note: tk("Un devis déposé est rangé au coffre comme devis, jamais parmi les factures.") },
      ],
      links: [
        { to: "/assistant", label: ["Assistant"] },
        { to: "/budget", label: ["Budget"] },
      ],
      words: tk("devis proposition concurrent changer de fournisseur assurance électricité gaz box mobile moins cher résilier"),
    },
    {
      id: "mode-vocal",
      title: tk("Le mode vocal"),
      summary: tk("Parler à l'assistant et l'écouter répondre, les mains libres."),
      body: [
        {
          steps: [
            tk("Ouvre l'assistant. Quand le champ est vide, le bouton d'envoi devient un bouton rond : touche-le."),
            tk("Autorise le micro, puis parle normalement : il répond quand tu t'arrêtes."),
            tk("Touche le rond pour l'interrompre. Dis « au revoir », ou touche [[Terminer]], pour finir."),
          ],
        },
        tk("Quand il propose une action, il la dit en une phrase : réponds « confirme » ou « annule ». La question comprise et la réponse restent écrites dans la conversation."),
        tk("La voix et les sons de la conversation se choisissent dans [[Réglages]] → [[Assistant]], section [[Mode vocal]] : [[Écouter]] fait entendre chaque voix. Ces réglages sont propres à l'appareil."),
        tk("**Qui écoute, qui parle.** Dans le mode vocal, ton fournisseur d'IA réfléchit ; un service vocal, à part, écoute ta question et dit la réponse. L'administrateur du foyer le règle dans [[Réglages]] → [[Intelligence artificielle]], bloc [[Voix]]."),
        {
          list: [
            tk("**Microsoft Foundry** : la transcription et les voix Azure de ta ressource. Tant que personne n'a choisi, c'est elle qui écoute et parle si elle est réglée."),
            tk("**OpenRouter** et **Mistral** : avec la clé déjà saisie dans [[Intelligence artificielle]]. Le modèle de transcription et le modèle de voix se choisissent ; leurs voix sont proposées à chaque appareil, dans sa langue."),
            tk("**Compatible OpenAI** : un serveur de transcription et de voix installé chez toi. Donne son adresse, ses deux modèles et le nom de ses voix : rien ne part chez un fournisseur."),
          ],
        },
        tk("[[Tester]] fait dire une phrase au service, puis la lui fait réécouter : tu lis ce qu'il a compris. [[Utiliser ce service]] le choisit, après le même essai."),
        tk("Le service vocal ne change que par ce geste : changer de fournisseur d'IA n'envoie jamais ce que tu dis au micro ailleurs. Quand personne n'écoute ni ne parle, le bloc le dit — et propose ton fournisseur d'IA s'il sait aussi le faire."),
        tk("[[Ne plus l'utiliser]], dans la fiche du service qui écoute et parle, coupe le mode vocal : plus rien ne part, et aucun autre service ne prend sa suite de lui-même."),
        tk("Si l'appareil t'entend mais n'enregistre rien, la conversation s'arrête et l'écran le dit : sur cet appareil, le mode vocal ne peut pas servir."),
        { note: tk("Sans service vocal, le mode vocal n'apparaît pas. Il est coupé en mode démo. Rien n'est gardé de ce que tu dis, ni de ce qui est lu.") },
      ],
      links: [
        { to: "/reglages/assistant#voix", label: ["Réglages", "Assistant"] },
        { to: "/reglages/ia?c=voix", label: ["Réglages", "Intelligence artificielle"] },
      ],
      words: tk("voix parler micro dictée oral conversation mains libres écouter audio service vocal transcription lecture foundry openrouter mistral voxtral"),
    },
    {
      id: "assistant-memoire",
      title: tk("Ce que l'assistant retient"),
      summary: tk("Les faits qu'il garde d'une conversation à l'autre, à consulter et à effacer."),
      body: [
        tk("Quand tu lui donnes une information durable — ce qu'est un prélèvement, une situation de vie, une préférence —, l'assistant propose de la retenir : la phrase exacte s'affiche, et [[Confirmer]] l'enregistre. Tu peux aussi le lui demander : « souviens-toi que… ». Rien n'entre dans sa mémoire sans ton accord."),
        tk("Ces faits te sont propres et sont joints à ses consignes à chaque conversation. Ils sont listés dans [[Réglages]] → [[Assistant]], sous la mémoire de l'assistant : la corbeille en efface un. Tu peux aussi lui dire « oublie que… » : il te montre le fait, que tu confirmes."),
        { note: tk("Tes conversations ne sont visibles que de toi.") },
      ],
      links: [{ to: "/reglages/assistant#memoire", label: ["Réglages", "Assistant"] }],
      words: tk("mémoire se souvenir retenir oublier faits contexte personnalisé"),
    },
    {
      id: "assistant-conversations",
      title: tk("Retrouver ses conversations"),
      summary: tk("L'historique : chercher, renommer, épingler, exporter, supprimer."),
      body: [
        tk("Ouvre [[Mes conversations]] dans l'en-tête de l'assistant ([[Historique]] sur téléphone). Les conversations sont rangées par date, les épinglées en tête."),
        tk("Chaque conversation porte un titre court, que l'assistant lui trouve après sa première réponse quand ta question est longue, et montre le début de sa dernière réponse. [[Renommer]] lui donne ton propre titre, qui l'emporte toujours ; le vider rend le titre d'origine."),
        tk("Avec un modèle servi chez toi, ta question reste le titre : voir [Faire tourner l'IA chez toi](/manuel/ia-locale)."),
        {
          list: [
            tk("La recherche porte sur les titres et sur le texte des messages ; chaque résultat montre le passage où elle a trouvé, ses mots surlignés."),
            tk("[[Épingler en tête]], [[Renommer]] et [[Supprimer]] sont sur chaque ligne : au survol sur ordinateur, derrière son bouton « ⋯ » sur un écran tactile."),
            tk("Sur téléphone, glisse une ligne vers la gauche pour l'épingler ou la supprimer — glissée jusqu'au bout, elle est épinglée — ; un appui long ouvre ses actions."),
            tk("[[Exporter en texte]], sur la même ligne, télécharge la conversation en fichier texte : les questions, les réponses, les actions et ce qu'elles sont devenues."),
            tk("[[Nouvelle]] commence une conversation vierge. La dernière conversation est reprise quand tu rouvres l'assistant."),
          ],
        },
        tk("Sur téléphone, [[Historique]] et [[Nouvelle]] restent sous la barre du haut pendant que la conversation défile : au bas d'une longue conversation, tu en commences une autre ou tu en retrouves une sans remonter."),
        tk("Sous chaque réponse, [[Copier]] en copie le texte, et son coût s'affiche à côté de l'heure."),
        { note: tk("Une très longue conversation finit par demander d'en commencer une nouvelle.") },
      ],
      links: [{ to: "/assistant", label: ["Assistant"] }],
      words: tk("historique anciennes conversations retrouver une réponse fil discussion copier exporter télécharger fichier texte arrêter relancer"),
    },
    {
      id: "brancher-ia",
      title: tk("Brancher un fournisseur d'IA"),
      summary: tk("L'assistant et la lecture des documents passent par ta propre clé de fournisseur."),
      body: [
        tk("Pécule fonctionne sans IA : chaque écran se remplit aussi à la main ([Tout remplir à la main](/manuel/a-la-main)). Avec elle s'ajoutent l'assistant, la lecture des factures et des documents, qui remplit ces écrans à ta place, et le résumé de la semaine. Le fournisseur est un réglage commun au foyer, réservé à son administrateur."),
        tk("La présentation de bienvenue le propose aussi, à qui choisit [[Déposer mes papiers]] : son étape [[Brancher une IA]] montre ce même réglage."),
        {
          steps: [
            tk("Ouvre [[Réglages]] → [[Intelligence artificielle]], bloc [[Fournisseur d'IA]]."),
            tk("Choisis le fournisseur. Pour Claude : Microsoft Foundry, l'API Claude d'Anthropic, ou une passerelle compatible. Sous [[Autres modèles]] : OpenAI, OpenRouter, Mistral, Google Gemini, Ollama, ou tout service compatible OpenAI."),
            tk("Sa fiche s'ouvre sur la marche à suivre pour obtenir sa clé, avec le lien vers la page où elle se crée et [[Sa documentation]] — sauf celle d'une passerelle ou d'un service compatible, dont l'adresse et la clé viennent de qui les sert. Tant qu'aucune IA n'est branchée, [[Par où commencer]], en haut du bloc, mène aux deux fiches par lesquelles on commence le plus souvent."),
            tk("Saisis ce qu'il demande : l'adresse ou la ressource s'il y a lieu, la clé d'accès, le modèle. [[Voir les modèles du service]] propose ceux qu'il a, avec ce que chacun sait faire."),
            tk("Touche [[Tester]], puis [[Enregistrer]] et [[Utiliser ce fournisseur]]."),
          ],
        },
        {
          list: [
            tk("Un fournisseur est essayé avant d'être choisi ou modifié : si l'essai échoue, rien ne change."),
            tk("La clé est gardée chiffrée et n'est plus jamais affichée."),
            tk("Le fournisseur choisi reçoit tout ce que Pécule confie à l'IA : questions à l'assistant, factures, documents et bulletins de paie."),
          ],
        },
        tk("**Où se crée la clé.** Sur le site du fournisseur, dans un espace à part de son appli grand public : la console d'Anthropic (platform.claude.com) pour Claude, la plateforme d'OpenAI (platform.openai.com), Google AI Studio (aistudio.google.com) pour Gemini, la console de Mistral (console.mistral.ai), openrouter.ai, ou le portail Foundry de Microsoft (ai.azure.com). Elle se paie à l'usage, le plus souvent par des crédits achetés d'avance. La plupart ne la montrent qu'une fois, à sa création : copie-la aussitôt dans la fiche. Ollama n'en demande pas."),
        tk("**Avec un abonnement à l'appli Claude, ChatGPT ou Gemini.** L'abonnement ne remplace pas la clé : Pécule ne peut pas s'en servir pour lire tes papiers ni pour te répondre. Certaines formules incluent toutefois des crédits d'API chaque mois : la fiche du fournisseur dit lesquelles, et où les réclamer. Dans l'autre sens, ton abonnement sert tel quel : l'appli de ton assistant peut interroger Pécule, voir [Interroger Pécule depuis Claude ou un autre assistant](/manuel/claude-mcp)."),
        tk("**Quel fournisseur choisir.** Pécule a été mis au point avec Claude : c'est avec lui que l'assistant et la lecture des documents sont les plus sûrs. Les autres modèles marchent aussi, à deux conditions que l'essai te signale : savoir appeler des outils, sans quoi l'assistant ne peut pas lire tes comptes, et lire les images, sans quoi une photo ou un scan restent illisibles. Essaie un modèle sur quelques documents avant de lui confier un dossier entier."),
        {
          list: [
            tk("**OpenAI** : une clé, et le modèle de ton choix."),
            tk("**OpenRouter** : une seule clé pour des centaines de modèles, de tous les éditeurs. Écris quelques lettres dans le champ du modèle pour trouver le tien. Tes données passent par OpenRouter, puis par l'hébergeur du modèle : ce qu'ils peuvent en garder se règle dans ton compte OpenRouter."),
            tk("**Mistral** et **Google Gemini** : une clé chacun ; [[Voir les modèles du service]] propose ensuite leurs modèles. Pécule relève le tarif des modèles de Gemini ; celui d'un modèle de Mistral se saisit dans [[Coût de l'IA]], sans quoi son coût n'est qu'estimé."),
            tk("**Ollama** : des modèles ouverts qui tournent sur ta machine ou ton réseau. Rien ne part chez un fournisseur, et rien n'est facturé à l'appel. La qualité et la vitesse dépendent du modèle et de la machine."),
            tk("**Compatible OpenAI** : LM Studio, llama.cpp, vLLM, Groq et les autres services qui parlent la même API. Donne leur adresse de base, « /v1 » compris."),
          ],
        },
        tk("Pour un modèle qui tourne sur ta machine ou ton réseau — ce qu'il lui faut, ce qui change avec lui —, voir [Faire tourner l'IA chez toi](/manuel/ia-locale)."),
        tk("Tant qu'aucune IA n'est branchée, Pécule repère un Ollama ou un LM Studio qui répond sur la machine où il tourne, et propose sa fiche en haut du bloc : [[Préparer sa fiche]] y pose son adresse et lit ses modèles. Rien n'est choisi à ta place."),
        tk("**Avec Ollama.** L'adresse est celle où Ollama écoute : http://localhost:11434 quand il est installé sur la même machine que Pécule. Si Pécule tourne dans Docker, « localhost » ne désigne que lui : l'écran donne l'adresse à écrire, et Ollama doit accepter les connexions qui ne viennent pas de sa propre machine (sa variable OLLAMA_HOST). En http, Pécule n'accepte qu'une adresse de la machine ou du réseau local."),
        tk("[[Fenêtre de contexte (jetons)]] est ce que le modèle lit d'un coup. Les consignes et les outils de l'assistant en prennent à eux seuls près de 30 000 jetons : garde la valeur proposée, ou augmente-la si la machine a de la mémoire. Une demande qui ne tient pas dans la fenêtre est refusée avec un message, jamais raccourcie en silence."),
        tk("Mistral, Gemini, Ollama et les services compatibles reçoivent un PDF par son texte. Un PDF scanné, sans texte, ne peut donc pas leur être lu : dépose-le en photo, avec un modèle qui lit les images."),
        { note: tk("Ce réglage ne se fait qu'à l'écran : l'assistant ne peut pas le changer. Indisponible en mode démo. Qui écoute et qui parle dans le mode vocal se règle à part : voir [Le mode vocal](/manuel/mode-vocal).") },
      ],
      links: [{ to: "/reglages/ia?c=ia", label: ["Réglages", "Intelligence artificielle"] }],
      words: tk("clé api anthropic claude foundry azure openai gpt openrouter mistral google gemini ollama local lm studio groq fournisseur modèle contexte configurer l'ia activer l'assistant obtenir créer une clé où la trouver console crédits abonnement chatgpt plus claude pro max"),
    },
    {
      id: "ia-locale",
      title: tk("Faire tourner l'IA chez toi"),
      summary: tk("Un modèle ouvert servi par Ollama, LM Studio ou llama.cpp, sur ta machine ou ton réseau : ce qu'il lui faut, ce qui change avec lui."),
      body: [
        tk("Pécule peut confier son IA à un modèle ouvert qui tourne chez toi — Qwen, Gemma et les autres — plutôt qu'à un fournisseur en ligne. Rien ne quitte alors ta machine ou ton réseau, et rien n'est facturé à l'appel : dans [[Coût de l'IA]], ses appels sont comptés pour zéro."),
        tk("Avec la fiche Compatible OpenAI, Pécule reconnaît un serveur de chez toi à son adresse : en http, ou sous un nom du réseau local. Joint en https par un nom public, il est pris pour un service en ligne, au tarif estimé : saisis-lui un tarif de zéro dans [[Coût de l'IA]], par [[Modifier]]. Un modèle de la fiche Ollama est compté pour zéro quelle que soit son adresse."),
        tk("**Deux fiches** le permettent, dans [[Réglages]] → [[Intelligence artificielle]], bloc [[Fournisseur d'IA]] :"),
        {
          list: [
            tk("**Ollama** : son adresse, puis un modèle de sa liste. Pécule lui demande lui-même la fenêtre de contexte, à chaque question."),
            tk("**Compatible OpenAI** : LM Studio, llama.cpp, vLLM et les serveurs qui parlent la même API. Donne leur adresse de base, « /v1 » compris."),
          ],
        },
        tk("Dans la liste d'Ollama, un modèle marqué [[relayé en ligne]] ne tourne pas chez toi : Ollama envoie tes demandes à son hébergeur."),
        tk("Tant qu'aucune IA n'est branchée, Pécule repère de lui-même un Ollama ou un LM Studio qui répond sur la machine où il tourne — cet ordinateur, avec l'appli pour Mac, pour Windows ou pour Linux — et propose sa fiche : [[Préparer sa fiche]] y pose son adresse et lit ses modèles, puis [[Tester]] et [[Utiliser ce fournisseur]] comme pour tout autre. Il cherche avec l'appli de bureau, dans Docker, ou quand il est servi à une adresse de ta machine ou de ton réseau. Installé sans Docker à une adresse publique, il ne cherche pas : la machine d'un hébergeur se partage avec d'autres. Pécule sait qu'un serveur répond, pas à qui il est : assure-toi que c'est le tien avant de le choisir."),
        tk("**Le modèle.** Pour servir d'assistant, il doit savoir appeler des outils ; pour lire une photo ou un scan, il doit lire les images. La liste des modèles et [[Tester]] le disent quand le serveur le sait. Essayés avec Pécule fin novembre 2026 : Qwen 3.5 et Gemma 4 font les deux ; Gemma 3 lit les documents mais ne peut pas servir d'assistant. Un modèle plus gros se trompe moins, et répond plus lentement."),
        tk("**La fenêtre de contexte** est ce que le modèle lit d'un coup. Les consignes et les outils de l'assistant en prennent près de 30 000 jetons à eux seuls. Avec LM Studio ou llama.cpp, elle se règle chez eux, au chargement du modèle, et ne vaut souvent que quelques milliers de jetons au départ : donne-lui 40 000 jetons au moins. Trop petite, [[Tester]] le signale quand le serveur la dit, et l'assistant te répond qu'elle ne suffit pas."),
        tk("**L'attente.** Avant son premier mot, le modèle lit ces consignes : une minute environ pour un petit modèle sur un ordinateur récent, davantage pour un gros. Les étapes et les questions suivantes vont bien plus vite tant que le serveur garde la conversation en mémoire. Lire une facture ou ranger un document, plus court, prend quelques secondes."),
        tk("Ce qui change avec un modèle servi chez toi :"),
        {
          list: [
            tk("une conversation garde ta question pour titre : le titre court n'est pas demandé, pour ne pas faire attendre ta question suivante derrière lui ;"),
            tk("un PDF est lu par son texte : un PDF scanné, sans texte, se dépose en photo ;"),
            tk("ses réponses sont moins sûres que celles de Claude : relis ce que l'assistant propose avant de confirmer. Rien n'est écrit sans ton accord."),
          ],
        },
        { note: tk("Un Pécule hébergé en ligne ne joint pas un modèle resté chez toi : il lui faut une adresse en https qu'il puisse atteindre. Le plus simple est d'avoir Pécule et le serveur de modèles sur la même machine ou le même réseau.") },
      ],
      links: [
        { to: "/reglages/ia?c=ia", label: ["Réglages", "Intelligence artificielle"] },
        { to: "/reglages/cout-ia", label: ["Réglages", "Intelligence artificielle", "Coût de l'IA"] },
      ],
      words: tk("ia locale local chez soi ollama lm studio llama.cpp vllm qwen gemma modèle ouvert open source hors ligne confidentialité vie privée contexte lent attente gratuit"),
    },
    {
      id: "assistant-cout",
      title: tk("Ce que coûte l'IA"),
      summary: tk("La dépense du mois et sa projection, douze mois par usage, par membre et par modèle, un plafond et les tarifs."),
      body: [
        tk("L'IA est facturée par ton fournisseur, à l'usage. Pécule note chaque appel avec ce que le fournisseur a compté — jetons lus et écrits, caractères lus à voix haute, audio transcrit — et l'estime à son tarif public, converti en euros. Tout le foyer est compté ensemble : c'est une seule facture."),
        tk("**Suivre la dépense.** [[Réglages]] → [[Intelligence artificielle]] → [[Coût de l'IA]] réunit tout :"),
        {
          list: [
            tk("[[Ce mois-ci]] : la dépense depuis le 1er, ce qu'elle donnerait à la fin du mois au même rythme, le mois dernier (entier, et à la même date), et la part des sessions de démo."),
            tk("[[Douze mois]] : une barre par mois, colorée par usage. Touche un mois pour le détailler dessous."),
            tk("Le détail du mois choisi, [[Par usage]] (assistant, titres des conversations, import de dossier, lecture de factures, classement d'articles, rangement de documents, lecture de bulletins, mode vocal, traduction des noms), avec le coût moyen d'une conversation, d'une facture lue ou d'un document ; [[Par membre]] ; [[Par modèle]]."),
            tk("L'effet du cache : la part de ce que l'IA relit à prix réduit, et ce que cela a fait économiser."),
            tk("Tes conversations et tes imports de dossier les plus coûteux du mois : touche une ligne pour l'ouvrir. Ceux des autres membres ne sont pas montrés."),
          ],
        },
        tk("Ailleurs : sous chaque réponse de l'assistant, le coût de cette réponse ; dans un import de dossier, le coût de sa lecture, plafonné pour chaque import. Tu peux aussi demander à l'assistant « combien m'a coûté l'IA ce mois-ci ? »."),
        tk("**Fixer un plafond.** Pour ne pas dépasser une dépense dans le mois :"),
        {
          steps: [
            tk("Dans [[Réglages]] → [[Intelligence artificielle]] → [[Coût de l'IA]], section [[Plafond du mois]], saisis la dépense à ne pas dépasser (en euros). Vide : aucun plafond."),
            tk("Coche [[Au plafond, mettre en pause les lectures de fond]] pour que les imports de dossier, la traduction des noms et les titres courts des conversations attendent le mois suivant, ou un plafond relevé."),
            tk("Coche [[Au plafond, tout mettre en pause, l'assistant compris]] pour que rien ne dépasse : l'assistant, le mode vocal, le classement par l'IA et la lecture des fichiers déposés attendent eux aussi. Un fichier déposé est gardé, sans être lu ; il se relit plus tard."),
          ],
        },
        tk("L'administrateur reçoit une notification à 80 % du plafond, puis quand il est atteint. Sans la seconde case, l'assistant, une facture ou un document déposé un à un répondent toujours : le plafond ne coupe pas ce que tu demandes toi-même. Avec elle, l'assistant répond que l'IA est en pause, jusqu'au mois suivant ou jusqu'à ce que l'administrateur relève le plafond — à l'écran, puisque l'assistant ne répond plus. En mode démo, l'assistant s'arrête toujours au plafond."),
        tk("**Les tarifs.** La section [[Tarifs des modèles]] montre le prix compté pour chaque modèle, en dollars par million de jetons. Un modèle ou un déploiement que Pécule ne reconnaît pas est compté au tarif d'un modèle de référence et marqué « tarif estimé » : [[Modifier]] permet de saisir le sien, et ses appels déjà comptés sont alors recalculés."),
        tk("Deux cas n'ont pas de tarif à saisir. Un modèle servi chez toi — par Ollama, ou par un serveur compatible sur ta machine ou ton réseau — ne coûte rien à l'appel : ses appels sont notés, pour zéro, et n'entament pas le plafond. Si ce serveur ne fait que relayer un service payant, [[Modifier]] lui donne son tarif. OpenRouter rend lui-même le coût exact de chaque appel : Pécule le compte tel quel."),
        { note: tk("C'est une estimation : la facture de ton fournisseur fait foi. Interroger Pécule depuis l'appli Claude ne coûte rien ici : c'est ton abonnement Claude qui le porte.") },
      ],
      links: [{ to: "/reglages/cout-ia", label: ["Réglages", "Intelligence artificielle", "Coût de l'IA"] }],
      words: tk("prix tarif facturation consommation dépense ia jetons tokens combien coûte plafond budget cache projection modèle membre"),
    },
    {
      id: "claude-mcp",
      title: tk("Interroger Pécule depuis Claude ou un autre assistant"),
      summary: tk("Pécule expose un serveur MCP : ton propre assistant peut le lire et le tenir à jour."),
      body: [
        {
          steps: [
            tk("Ouvre [[Réglages]] → [[Accès extérieurs]], bloc [[Applications connectées]], et copie l'adresse affichée."),
            tk("Dans ton assistant, ajoute un serveur MCP (un « connecteur ») avec cette adresse. Dans l'appli Claude : Personnaliser → Connecteurs → ajoute un connecteur personnalisé."),
            tk("Pécule te demande de te connecter, puis de choisir entre [[Lecture seule]] et [[Lecture et actions]]. Touche [[Autoriser]]."),
          ],
        },
        tk("L'accès ne montre que ta vue. Il se retire à tout moment dans le même bloc, avec la corbeille."),
        tk("Depuis Claude Code, la commande affichée dans le même bloc ajoute Pécule ; « /mcp » ouvre ensuite la même connexion, dans une session."),
        tk("Les autres assistants se connectent de la même façon. Pécule affiche tel quel le nom de ceux qu'il reconnaît (le bloc [[Applications connectées]] les nomme) ; un programme de ton ordinateur — Codex, un terminal, un éditeur de code — est annoncé comme tel, car Pécule ne peut pas vérifier le nom qu'il se donne. N'accepte jamais une connexion que tu n'as pas lancée toi-même."),
        tk("Pour des scripts, ou un outil qui ne sait pas faire cette connexion, l'administrateur crée un jeton dans le bloc [[Jetons d'administration]] : il donne tous les droits, en son nom, et s'envoie dans l'en-tête « Authorization: Bearer »."),
        { warning: tk("Avec [[Lecture et actions]], l'application peut modifier tes données sans passer par l'écran de confirmation de Pécule : c'est elle qui te demande ton accord.") },
      ],
      links: [{ to: "/reglages/acces-exterieurs?c=applications", label: ["Réglages", "Accès extérieurs"] }],
      words: tk("mcp connecteur claude desktop claude code chatgpt codex vs code assistant api accès externe oauth jeton"),
    },
  ],
};
