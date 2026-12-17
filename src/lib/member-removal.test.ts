import { describe, expect, it } from "vitest";
import {
  accountsFate,
  accountsNote,
  BACKUP_FRESH_MS,
  backupAge,
  columnsOf,
  isFresh,
  MEMBER_COLUMNS,
  MEMBER_KEYS,
  memberKeys,
  removalBySheet,
  removalConfirm,
  removalFacts,
  removalQuestion,
  removalRefusal,
  type Holder,
  type RemovalPreview,
} from "./member-removal.ts";
import { splitQuestion } from "./question.ts";

/** Alex est un membre, Léo une autre personne du foyer : un enfant, qui ne se connecte pas. */
const HOLDERS: Holder[] = [
  { owner: "joint", member: false },
  { owner: "alex", member: true },
  { owner: "léo", member: false },
  { owner: "pro", member: false },
  { owner: "autre", member: false },
];
const preview = (over: Partial<RemovalPreview> = {}): RemovalPreview => ({ member: { id: 3, name: "Camille" }, fresh: false, keepsPrivate: false, consents: 0, accounts: 0, holders: HOLDERS, ...over });

/** Ni « il » ni « elle » : un prénom ne dit pas lequel. « Il reste », « ils comptent » parlent de comptes, pas d'une personne. */
const GENDERED = /(^|[\s'’(])(elle|lui-même|elle-même)([\s.,:;)]|$)/i;

describe("qui se retire du foyer", () => {
  it("refuse de se retirer soi-même, administrateur ou non", () => {
    expect(removalRefusal({ id: 1 }, { id: 1, role: "admin" })).toBe("soi");
    expect(removalRefusal({ id: 2 }, { id: 2, role: "membre" })).toBe("soi");
  });

  it("refuse de retirer un administrateur", () => {
    expect(removalRefusal({ id: 1 }, { id: 4, role: "admin" })).toBe("admin");
  });

  it("laisse retirer un autre membre", () => {
    expect(removalRefusal({ id: 1 }, { id: 2, role: "membre" })).toBeNull();
  });
});

describe("ce que le retrait fait de chaque table", () => {
  it("range chaque colonne sous un seul sort, et les rend dans l'ordre de la liste", () => {
    const all = columnsOf("acces", "suivi", "assistant", "prive", "garde").map((c) => `${c.table}.${c.column}`);
    expect(all).toEqual(Object.keys(MEMBER_COLUMNS));
    expect(columnsOf("garde")).toEqual([
      { table: "ai_usage", column: "user_id" },
      { table: "audit_log", column: "user_id" },
    ]);
  });

  it("supprime ce que la base, laissée faire, rendrait commun", () => {
    const swept = columnsOf("prive").map((c) => c.table);
    for (const table of ["documents", "invoices", "agenda_items"]) expect(swept).toContain(table);
  });

  it("ne tient pas pour privé ce que Pécule calcule ou règle pour chaque membre", () => {
    const kept = columnsOf("prive").map((c) => c.table);
    for (const table of ["wealth_snapshots", "account_prefs", "push_subscriptions", "tax_return_salaries", "sessions"]) expect(kept).not.toContain(table);
  });

  it("nomme les réglages d'un membre par son identifiant", () => {
    expect(memberKeys(7)).toHaveLength(MEMBER_KEYS.length);
    expect(memberKeys(7)).toContain("solde:regle:7");
    expect(memberKeys(7)).toContain("partage:revenus:7");
    expect(memberKeys(7).every((key) => key.endsWith(":7"))).toBe(true);
  });
});

describe("un membre qui n'a rien dans Pécule", () => {
  const nothing = { enrolled: false, keepsPrivate: false, usedAssistant: false, consents: 0 };

  it("n'a ni accès, ni donnée, ni conversation, ni accord avec une banque", () => {
    expect(isFresh(nothing)).toBe(true);
  });

  it("ne l'est plus dès qu'il a une de ces choses", () => {
    expect(isFresh({ ...nothing, enrolled: true })).toBe(false);
    expect(isFresh({ ...nothing, keepsPrivate: true })).toBe(false);
    expect(isFresh({ ...nothing, usedAssistant: true })).toBe(false);
    expect(isFresh({ ...nothing, consents: 1 })).toBe(false);
  });
});

describe("par où un membre se retire", () => {
  it("d'une seule question s'il n'a rien dans Pécule, ni compte à son prénom", () => {
    expect(removalBySheet(preview({ fresh: true }))).toBe(false);
  });

  it("par la fiche dès qu'il a quelque chose, ou un compte à son prénom", () => {
    expect(removalBySheet(preview())).toBe(true);
    expect(removalBySheet(preview({ fresh: true, accounts: 1 }))).toBe(true);
  });
});

describe("la question d'un membre qui n'a rien", () => {
  it("se découpe en un titre et une phrase, sans parler de sauvegarde", () => {
    const text = removalQuestion(preview({ fresh: true }));
    const { title, body } = splitQuestion(text);
    expect(title).toBe("Retirer Camille du foyer ?");
    expect(body).toBe("Camille n'a encore rien dans Pécule : ni accès, ni donnée. Son prénom quitte la liste des membres.");
    expect(text).not.toContain("sauvegarde");
  });
});

describe("ce que la fiche du retrait dit", () => {
  it("dit que le membre ne pourra plus se connecter, ce qui est supprimé et ce qui reste", () => {
    const facts = removalFacts(preview());
    expect(facts.intro).toContain("Camille ne pourra plus se connecter.");
    expect(facts.gone[0]).toMatch(/^Ses accès/);
    expect(facts.gone[1]).toMatch(/^Ses réglages, ses conversations/);
    expect(facts.kept).toEqual(["Tout ce qui est commun au foyer : comptes, opérations, documents, factures, biens, crédits, budget."]);
  });

  it("dit qu'il y a du privé sans rien en compter, ou qu'il n'y en a pas", () => {
    const withPrivate = removalFacts(preview({ keepsPrivate: true }));
    const line = withPrivate.gone.find((l) => l.startsWith("Ce que Camille garde en privé"));
    expect(line).toContain("sans que rien t'en soit montré");
    expect(withPrivate.intro).not.toContain("ne garde rien en privé");
    expect([withPrivate.intro, ...withPrivate.gone, ...withPrivate.kept].join(" ")).not.toMatch(/\d/);
    const without = removalFacts(preview());
    expect(without.intro).toContain("Camille ne garde rien en privé.");
    expect(without.gone.join(" ")).not.toContain("garde en privé");
  });

  it("compte les accords avec une banque", () => {
    expect(removalFacts(preview({ consents: 1 })).gone).toContain("Son accord avec une banque : Pécule cesse de la lire par cet accord.");
    expect(removalFacts(preview({ consents: 2 })).gone.join(" ")).toContain("Ses 2 accords avec des banques");
    expect(removalFacts(preview()).gone.join(" ")).not.toContain("accord");
  });

  it("ne range pas ses comptes bancaires parmi ce qui reste : la fiche en fait un choix", () => {
    const facts = removalFacts(preview({ accounts: 3 }));
    expect([...facts.gone, ...facts.kept].join(" ")).not.toContain("bancaire");
  });

  it("ne liste rien pour un membre qui n'a rien : une phrase le dit", () => {
    const facts = removalFacts(preview({ fresh: true, accounts: 1 }));
    expect(facts.intro).toContain("Camille n'a encore rien dans Pécule");
    expect(facts.gone).toEqual([]);
    expect(facts.kept).toEqual([]);
  });

  it("ne dit ni « il » ni « elle » d'une personne", () => {
    for (const p of [preview(), preview({ keepsPrivate: true, consents: 2, accounts: 2 }), preview({ fresh: true, accounts: 1 })]) {
      const facts = removalFacts(p);
      expect([facts.intro, ...facts.gone, ...facts.kept].join(" ")).not.toMatch(GENDERED);
      expect([facts.intro, ...facts.gone, ...facts.kept].join(" ")).not.toMatch(/(^|[\s'’(])il([\s.,:;)]|$)/i);
    }
  });
});

describe("à qui vont les comptes d'un membre qui part", () => {
  it("reconnaît le prénom gardé, le compte commun, un membre qui reste, et le reste", () => {
    expect(accountsFate(null, HOLDERS)).toBe("prenom");
    expect(accountsFate("joint", HOLDERS)).toBe("commun");
    expect(accountsFate("alex", HOLDERS)).toBe("membre");
    expect(accountsFate("autre", HOLDERS)).toBe("ailleurs");
    expect(accountsFate("pro", HOLDERS)).toBe("ailleurs");
    expect(accountsFate("zoé", HOLDERS)).toBe("ailleurs");
  });

  it("ne promet aucun patrimoine pour une personne du foyer qui ne se connecte pas", () => {
    expect(accountsFate("léo", HOLDERS)).toBe("ailleurs");
  });

  it("dit ce que le choix change pour le patrimoine, au singulier et au pluriel", () => {
    expect(accountsNote(1, "prenom", { member: "Camille" })).toContain("sous le prénom de Camille");
    expect(accountsNote(1, "prenom", { member: "Camille" })).toContain("Réglages → Comptes et banques");
    expect(accountsNote(2, "prenom", { member: "Camille" })).toMatch(/^Ils restent comptés dans le foyer/);
    expect(accountsNote(1, "commun", { member: "Camille" })).toBe("Il comptera pour moitié dans le patrimoine de chaque membre.");
    expect(accountsNote(2, "membre", { member: "Camille", holder: "Alex" })).toBe("Ils compteront dans le patrimoine de Alex et dans sa vue « Moi ».");
    expect(accountsNote(1, "ailleurs", { member: "Camille" })).toContain("dans le patrimoine d'aucun membre");
  });

  it("ne dit pas « elle » du membre", () => {
    for (const fate of ["prenom", "commun", "membre", "ailleurs"] as const) expect(accountsNote(2, fate, { member: "Camille", holder: "Alex" })).not.toMatch(GENDERED);
  });
});

describe("ce que vaut la dernière sauvegarde", () => {
  const now = Date.UTC(2026, 11, 17, 12);

  it("aucune, récente jusqu'à un jour, ancienne au-delà", () => {
    expect(backupAge(null, now)).toBe("aucune");
    expect(backupAge(undefined, now)).toBe("aucune");
    expect(backupAge(0, now)).toBe("aucune");
    expect(backupAge(now - 60_000, now)).toBe("recente");
    expect(backupAge(now - BACKUP_FRESH_MS, now)).toBe("recente");
    expect(backupAge(now - BACKUP_FRESH_MS - 1, now)).toBe("ancienne");
  });
});

describe("la question qui confirme, au bas de la fiche", () => {
  it("est courte, et dit que le geste ne se défait pas", () => {
    const { title, body } = splitQuestion(removalConfirm(preview(), "recente"));
    expect(title).toBe("Retirer Camille du foyer ?");
    expect(body).toBe("Ce geste ne se défait pas.");
  });

  it("ne rappelle la sauvegarde que s'il n'y en a pas de récente", () => {
    expect(removalConfirm(preview(), "recente")).not.toContain("sauvegarde");
    expect(removalConfirm(preview(), null)).not.toContain("sauvegarde");
    expect(removalConfirm(preview(), "aucune")).toContain("Pécule n'a encore écrit aucune sauvegarde");
    expect(removalConfirm(preview(), "ancienne")).toContain("La dernière sauvegarde a plus d'un jour");
  });

  it("ne parle pas de geste qui ne se défait pas pour un membre dont rien n'est supprimé", () => {
    const text = removalConfirm(preview({ fresh: true, accounts: 2 }), null);
    expect(text).toBe("Retirer Camille du foyer ? Son prénom quitte la liste des membres.");
  });
});
