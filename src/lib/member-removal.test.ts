import { describe, expect, it } from "vitest";
import { columnsOf, isFresh, MEMBER_COLUMNS, MEMBER_KEYS, memberKeys, removalQuestion, removalRefusal, type RemovalPreview } from "./member-removal.ts";
import { splitQuestion } from "./question.ts";

const preview = (over: Partial<RemovalPreview> = {}): RemovalPreview => ({ member: { id: 3, name: "Camille" }, fresh: false, keepsPrivate: false, consents: 0, accounts: 0, ...over });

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

describe("la question posée avant le retrait", () => {
  it("se découpe en un titre et ce que le geste change", () => {
    const { title, body } = splitQuestion(removalQuestion(preview()));
    expect(title).toBe("Retirer Camille du foyer ?");
    expect(body).toContain("Camille ne pourra plus se connecter.");
    expect(body).toContain("Ce qui est supprimé :");
    expect(body).toContain("Ce qui reste :");
  });

  it("dit qu'une sauvegarde seule permet de revenir en arrière", () => {
    expect(removalQuestion(preview())).toContain("seule une sauvegarde faite avant");
  });

  it("dit qu'il y a du privé sans rien en compter, ou qu'il n'y en a pas", () => {
    const withPrivate = removalQuestion(preview({ keepsPrivate: true }));
    expect(withPrivate).toContain("• Ce que Camille garde en privé");
    expect(withPrivate).toContain("sans que rien t'en soit montré");
    expect(withPrivate).not.toContain("ne garde rien en privé");
    expect(withPrivate).not.toMatch(/\d/);
    const without = removalQuestion(preview());
    expect(without).toContain("Camille ne garde rien en privé.");
    expect(without).not.toContain("garde en privé (");
  });

  it("compte les accords avec une banque et les comptes qui restent", () => {
    expect(removalQuestion(preview({ consents: 1 }))).toContain("• Son accord avec une banque");
    expect(removalQuestion(preview({ consents: 2 }))).toContain("• Ses 2 accords avec des banques");
    expect(removalQuestion(preview())).not.toContain("accord");
    expect(removalQuestion(preview({ accounts: 1 }))).toContain("• Son compte bancaire et ses opérations, toujours à son prénom.");
    expect(removalQuestion(preview({ accounts: 3 }))).toContain("• Ses 3 comptes bancaires et leurs opérations");
    expect(removalQuestion(preview())).not.toContain("à son prénom");
  });

  it("range ce qui est supprimé avant ce qui reste", () => {
    const text = removalQuestion(preview({ keepsPrivate: true, consents: 1, accounts: 2 }));
    expect(text.indexOf("Ce qui est supprimé :")).toBeLessThan(text.indexOf("Ce qui reste :"));
    expect(text.indexOf("accord avec une banque")).toBeLessThan(text.indexOf("Ce qui reste :"));
    expect(text.indexOf("comptes bancaires")).toBeGreaterThan(text.indexOf("Ce qui reste :"));
  });

  it("est courte pour un membre qui n'a rien", () => {
    const text = removalQuestion(preview({ fresh: true }));
    expect(splitQuestion(text).title).toBe("Retirer Camille du foyer ?");
    expect(text).toContain("Camille n'a encore rien dans Pécule");
    expect(text).not.toContain("Ce qui est supprimé");
    expect(text).not.toContain("Ce qui reste");
    expect(text).not.toContain("sauvegarde");
  });

  it("dit ce qui reste d'un membre qui n'a rien, s'il a des comptes à son prénom", () => {
    const text = removalQuestion(preview({ fresh: true, accounts: 1 }));
    expect(text).toContain("Ce qui reste :\n• Son compte bancaire et ses opérations, toujours à son prénom.");
    expect(text).not.toContain("commun au foyer");
  });

  it("ne dit ni « il » ni « elle » : un prénom ne dit pas lequel", () => {
    for (const p of [preview(), preview({ keepsPrivate: true, consents: 2, accounts: 2 }), preview({ fresh: true, accounts: 1 })])
      expect(removalQuestion(p)).not.toMatch(/(^|[\s'’(])(il|elle|lui-même|elle-même)([\s.,:;)]|$)/i);
  });
});
