import { describe, expect, it } from "vitest";
import { cleanShortTitle, conversationText, exportFileName, firstQuestion, groupHistory, historyGroup, markHits, searchExcerpt, searchWords, threadExcerpt, threadTitle, wantsShortTitle, type ExportWords } from "./chat-history.ts";

const now = new Date(2026, 10, 14, 9, 30);
const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).toISOString();

describe("historyGroup", () => {
  it("range par ancienneté, d'après le jour et non l'heure", () => {
    expect(historyGroup(at(2026, 11, 14, 0), false, now)).toBe("today");
    expect(historyGroup(at(2026, 11, 13, 23), false, now)).toBe("yesterday");
    expect(historyGroup(at(2026, 11, 9), false, now)).toBe("week");
    expect(historyGroup(at(2026, 11, 7), false, now)).toBe("month");
    expect(historyGroup(at(2026, 10, 14), false, now)).toBe("older");
  });

  it("met une conversation épinglée à part, quel que soit son âge", () => {
    expect(historyGroup(at(2025, 1, 1), true, now)).toBe("pinned");
  });
});

describe("groupHistory", () => {
  it("regroupe en gardant l'ordre reçu", () => {
    const list = [
      { id: "a", updatedAt: at(2026, 3, 1), pinned: true },
      { id: "b", updatedAt: at(2026, 11, 14), pinned: false },
      { id: "c", updatedAt: at(2026, 11, 14, 8), pinned: false },
      { id: "d", updatedAt: at(2026, 11, 13), pinned: false },
    ];
    expect(groupHistory(list, now).map((g) => [g.group, g.threads.map((t) => t.id)])).toEqual([
      ["pinned", ["a"]],
      ["today", ["b", "c"]],
      ["yesterday", ["d"]],
    ]);
  });
});

describe("titre d'une conversation", () => {
  const long = "Peux-tu me préparer une enveloppe pour les vacances de Léo à Angers en août et me dire combien mettre de côté ?";
  const talk = [
    { role: "user", text: `${long}\n  ` },
    { role: "assistant", text: "Voici une **enveloppe** possible." },
  ];

  it("prend le titre du membre, sinon celui de l'IA, sinon la première question", () => {
    expect(threadTitle("Vacances de Léo", talk, "Enveloppe vacances")).toBe("Vacances de Léo");
    expect(threadTitle(null, talk, "Enveloppe vacances")).toBe("Enveloppe vacances");
    expect(threadTitle("  ", talk, "")).toBe(long);
    expect(threadTitle(null, talk)).toBe(long);
    expect(firstQuestion(talk)).toBe(long);
  });

  it("ne demande un titre court que pour une question longue, déjà répondue, que personne n'a titrée", () => {
    expect(wantsShortTitle({ title: null, auto: null }, talk)).toBe(true);
    // Le membre l'a nommée ; l'IA a déjà rendu le sien, ou n'a rien trouvé de mieux (vide) : on ne redemande pas.
    expect(wantsShortTitle({ title: "Vacances", auto: null }, talk)).toBe(false);
    expect(wantsShortTitle({ title: null, auto: "Enveloppe vacances" }, talk)).toBe(false);
    expect(wantsShortTitle({ title: null, auto: "" }, talk)).toBe(false);
    // Une question courte est déjà un titre ; sans réponse, il n'y a pas encore de quoi titrer.
    expect(wantsShortTitle({ title: null, auto: null }, [{ role: "user", text: "Abonnements d'Alex" }, talk[1]])).toBe(false);
    expect(wantsShortTitle({ title: null, auto: null }, [talk[0]])).toBe(false);
    expect(wantsShortTitle({ title: null, auto: null }, [talk[0], { role: "assistant", text: "  " }])).toBe(false);
  });

  it("met au propre le titre rendu par l'IA", () => {
    expect(cleanShortTitle(" « Enveloppe vacances de Léo ». ", long)).toBe("Enveloppe vacances de Léo");
    expect(cleanShortTitle('Titre : "Budget d\'août à Angers"\n', long)).toBe("Budget d'août à Angers");
    expect(cleanShortTitle("Enveloppe  vacances\nde Léo", long)).toBe("Enveloppe vacances de Léo");
  });

  it("refuse un titre vide, ou qui n'est pas plus court que la question", () => {
    expect(cleanShortTitle("  ", long)).toBeNull();
    expect(cleanShortTitle("« »", long)).toBeNull();
    expect(cleanShortTitle(long, long)).toBeNull();
    expect(cleanShortTitle("Abonnements et prélèvements d'Alex ce mois", "Abonnements d'Alex")).toBeNull();
  });

  it("refuse un titre qui n'en est plus un : trop long, ou presque aussi long que la question", () => {
    expect(cleanShortTitle("Bilan de l'année pour le foyer : revenus, dépenses, épargne et ce qui a le plus changé depuis l'an dernier", "x".repeat(300))).toBeNull();
    // La question rendue telle quelle, à son point final près.
    expect(cleanShortTitle(long.replace(/ \?$/, "."), long)).toBeNull();
    expect(cleanShortTitle("Enveloppe pour les vacances de Léo à Angers en août, et combien mettre de côté chaque mois", long)).toBeNull();
    expect(cleanShortTitle("Enveloppe pour les vacances de Léo à Angers en août", long)).toBe("Enveloppe pour les vacances de Léo à Angers en août");
  });
});

describe("extraits de l'historique", () => {
  const talk = [
    { role: "user", text: "Combien avons-nous dépensé en courses ?" },
    { role: "assistant", text: "Ce mois-ci : **412 €** de courses, surtout au marché de Nantes.\n\n- Supermarché : 280 €\n- Marché : 132 €" },
    { role: "action", text: "Classer 3 opérations" },
    { role: "user", text: "Et l'électricité ?" },
    { role: "assistant", text: "La facture d'électricité de novembre s'élève à {-96 €-}, prélevée le 9." },
  ];

  it("donne sous le titre le début de la dernière réponse, sans mise en forme", () => {
    expect(threadExcerpt(talk)).toBe("La facture d'électricité de novembre s'élève à 96 €, prélevée le 9.");
    expect(threadExcerpt(talk.slice(0, 2))).toBe("Ce mois-ci : 412 € de courses, surtout au marché de Nantes. Supermarché : 280 € Marché : 132 €");
  });

  it("ne donne rien tant que l'assistant n'a pas répondu", () => {
    expect(threadExcerpt([talk[0]])).toBe("");
    expect(threadExcerpt([talk[0], { role: "assistant", text: " " }])).toBe("");
    expect(threadExcerpt([])).toBe("");
  });

  it("coupe un long extrait sur un mot", () => {
    const text = threadExcerpt([{ role: "assistant", text: "mot ".repeat(80) }], 40);
    expect(text).toBe("mot mot mot mot mot mot mot mot mot mot…");
  });

  it("lit les mots d'une recherche sans accents ni casse, huit au plus", () => {
    expect(searchWords("  Électricité  NOVEMBRE ")).toEqual(["electricite", "novembre"]);
    expect(searchWords("a b c d e f g h i j")).toHaveLength(8);
    expect(searchWords("   ")).toEqual([]);
  });

  it("montre le passage où la recherche a trouvé, quelques mots avant", () => {
    expect(searchExcerpt(talk, ["marche"])).toBe("…412 € de courses, surtout au marché de Nantes. Supermarché : 280 € Marché : 132 €");
    expect(searchExcerpt(talk, ["electricite"])).toBe("Et l'électricité ?");
    // Le premier message qui porte un des mots l'emporte ; un mot du début ne reçoit pas de points de suspension.
    expect(searchExcerpt(talk, ["novembre", "combien"])).toBe("Combien avons-nous dépensé en courses ?");
  });

  it("ne montre rien quand aucun message ne porte les mots (le titre seul répondait), ni dans une action", () => {
    expect(searchExcerpt(talk, ["vacances"])).toBeNull();
    expect(searchExcerpt(talk, ["classer"])).toBeNull();
    expect(searchExcerpt(talk, [])).toBeNull();
  });

  it("marque les mots trouvés dans le texte tel qu'il est écrit", () => {
    expect(markHits("Facture d'Électricité de novembre", ["electricite"])).toEqual([
      { text: "Facture d'", hit: false },
      { text: "Électricité", hit: true },
      { text: " de novembre", hit: false },
    ]);
    // Deux mots qui se touchent ne font qu'un passage ; un texte déjà décomposé (accent à part) se retrouve aussi.
    expect(markHits("supermarché", ["super", "marche"])).toEqual([{ text: "supermarché", hit: true }]);
    expect(markHits("marche\u0301 de Nantes", ["marche"])[0]).toEqual({ text: "marche\u0301", hit: true });
    expect(markHits("Rien à voir", ["nantes"])).toEqual([{ text: "Rien à voir", hit: false }]);
    expect(markHits("", ["nantes"])).toEqual([{ text: "", hit: false }]);
    expect(markHits("Léo 🎒 à Angers", ["angers"]).map((p) => p.text).join("")).toBe("Léo 🎒 à Angers");
  });
});

describe("export d'une conversation", () => {
  const words: ExportWords = {
    header: "Conversation exportée le 15/11/2026",
    you: "Toi",
    assistant: "Assistant",
    action: "Action",
    about: (label) => `À propos de : ${label}`,
    attachment: (name) => `Pièce jointe : ${name}`,
    chart: (title) => `Graphique : ${title}`,
    callout: (kind) => ({ important: "À retenir", warning: "Attention", tip: "Conseil", note: "À savoir" })[kind],
    stopped: "Réponse arrêtée.",
    status: { done: "faite", declined: "annulée", error: "en échec", expired: "expirée", pending: "en attente de confirmation" },
  };
  const moment = (iso: string) => iso.slice(0, 16).replace("T", " ");

  it("dit qui parle, quand, et ce que sont devenues les actions", () => {
    const text = conversationText(
      "Courses de mars",
      [
        { role: "user", text: " Combien en courses en mars ? ", at: "2026-11-15T09:30:00.000Z", context: "Épicerie de l'Île", attachments: [{ name: "ticket.pdf" }] },
        { role: "assistant", text: "412,50 € en mars.", at: "2026-11-15T09:30:12.000Z", charts: [{ title: "Courses par semaine" }, {}] },
        { role: "action", text: "Classer 3 opérations en Alimentation", details: ["Épicerie de l'Île — 12,50 €"], status: "done" },
        { role: "assistant", text: "Je regarde aussi avr", stopped: true },
      ],
      words,
      moment,
    );
    expect(text).toBe(
      [
        "Courses de mars",
        "Conversation exportée le 15/11/2026",
        "",
        "— Toi · 2026-11-15 09:30",
        "À propos de : Épicerie de l'Île",
        "Combien en courses en mars ?",
        "Pièce jointe : ticket.pdf",
        "",
        "— Assistant · 2026-11-15 09:30",
        "412,50 € en mars.",
        "Graphique : Courses par semaine",
        "Graphique : —",
        "",
        "— Action · faite",
        "Classer 3 opérations en Alimentation",
        "  · Épicerie de l'Île — 12,50 €",
        "",
        "— Assistant",
        "Je regarde aussi avr",
        "Réponse arrêtée.",
        "",
      ].join("\n"),
    );
  });

  it("rend une réponse sans sa mise en forme, comme « Copier », et garde l'adresse entière d'un écran", () => {
    const reply = [
      "## Tes courses",
      "Tu as dépensé **412,50 €** en mars, soit {-38 € de plus-} qu'en février ; ==le loyer== n'a pas bougé.",
      "",
      "> [!WARNING]",
      "> Le budget est dépassé.",
      "",
      "Le détail est dans [tes opérations](/operations?q=courses).",
    ].join("\n");
    const text = conversationText("Courses", [{ role: "assistant", text: reply }, { role: "user", text: "Et **en avril** ?" }], words, moment, "https://exemple.test");
    expect(text).toBe(
      [
        "Courses",
        "Conversation exportée le 15/11/2026",
        "",
        "— Assistant",
        "Tes courses",
        "Tu as dépensé 412,50 € en mars, soit 38 € de plus qu'en février ; le loyer n'a pas bougé.",
        "",
        "Attention :",
        "Le budget est dépassé.",
        "",
        "Le détail est dans tes opérations (https://exemple.test/operations?q=courses).",
        "",
        // Ce que le membre a écrit reste tel qu'il l'a écrit.
        "— Toi",
        "Et **en avril** ?",
        "",
      ].join("\n"),
    );
    // Sans adresse connue, un lien garde son intitulé seul ; une réponse arrêtée ne finit pas sur une marque ouverte.
    expect(conversationText("Courses", [{ role: "assistant", text: "Voir [le budget](/budget), soit {+12", stopped: true }], words, moment)).toBe(
      ["Courses", "Conversation exportée le 15/11/2026", "", "— Assistant", "Voir le budget, soit 12", "Réponse arrêtée.", ""].join("\n"),
    );
  });

  it("dit d'une action proposée qu'elle attend encore sa confirmation", () => {
    const text = conversationText("Classement", [{ role: "action", text: "Classer 2 opérations en Loisirs", details: ["Cinéma — 18,00 €"], status: "pending" }], words, moment);
    expect(text).toBe(["Classement", "Conversation exportée le 15/11/2026", "", "— Action · en attente de confirmation", "Classer 2 opérations en Loisirs", "  · Cinéma — 18,00 €", ""].join("\n"));
  });

  it("garde une conversation vide lisible et nomme le fichier sans accents ni signes", () => {
    expect(conversationText("Sans suite", [], words, moment)).toBe("Sans suite\nConversation exportée le 15/11/2026\n");
    expect(exportFileName("Où en est l'épargne de Léo ?", "2026-11-15")).toBe("pecule-conversation-ou-en-est-l-epargne-de-leo-2026-11-15.txt");
    expect(exportFileName("???", "2026-11-15")).toBe("pecule-conversation-sans-titre-2026-11-15.txt");
    expect(exportFileName("a".repeat(80), "2026-11-15")).toBe(`pecule-conversation-${"a".repeat(40)}-2026-11-15.txt`);
  });
});
