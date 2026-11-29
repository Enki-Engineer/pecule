import { describe, expect, it } from "vitest";
import { chatSecret } from "./chat-secrets.ts";

// Clés fabriquées pour l'essai : aucune n'ouvre quoi que ce soit.
// La fausse clé Google s'écrit en deux morceaux : d'un seul tenant, elle a la forme exacte d'une vraie, et les détecteurs
// de secrets des hébergeurs de code la signalent (alerte de GitHub du 29/11/2026, fermée : Google refuse cette valeur).
const GOOGLE = ["AIza", "SyA-0123456789abcdefghijklmnopqrstu"].join("");
// Les autres suivent la même règle, avant qu'un détecteur ne s'y arrête : le préfixe du fournisseur d'un côté, la suite de l'autre.
const ANTHROPIC = ["sk-ant", "-api03-AbCdEfGhIjKlMnOpQrStUvWx"].join("");
const OPENAI = ["sk-", "proj-AbCdEfGhIjKlMnOpQrStUvWx"].join("");
const OPENROUTER = ["sk-or", "-v1-0123456789abcdef0123456789abcdef"].join("");
const GROQ = ["gsk", "_0123456789abcdefghijABCDEFGHIJ"].join("");
const PEM = ["-----BEGIN PRIVATE", " KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASC\n-----END PRIVATE", " KEY-----"].join("");

describe("secret dans une question à l'assistant", () => {
  it("reconnaît une clé privée, quel que soit son format", () => {
    expect(chatSecret(`Voici ma clé :\n${PEM}`)).toBe("cle-privee");
    expect(chatSecret("-----BEGIN RSA PRIVATE KEY-----")).toBe("cle-privee");
    expect(chatSecret("-----BEGIN EC PRIVATE KEY-----")).toBe("cle-privee");
    expect(chatSecret("-----BEGIN ENCRYPTED PRIVATE KEY-----")).toBe("cle-privee");
    expect(chatSecret("-----BEGIN OPENSSH PRIVATE KEY-----")).toBe("cle-privee");
  });

  it("reconnaît une clé d'API à son préfixe", () => {
    expect(chatSecret(`ma clé est ${ANTHROPIC}`)).toBe("cle-api");
    expect(chatSecret(OPENAI)).toBe("cle-api");
    expect(chatSecret(`(${OPENROUTER})`)).toBe("cle-api");
    expect(chatSecret(GOOGLE)).toBe("cle-api");
    expect(chatSecret(GROQ)).toBe("cle-api");
  });

  it("laisse passer une question ordinaire, même si elle parle de clés", () => {
    expect(chatSecret("Où est-ce que je donne la clé de mon application Enable Banking ?")).toBeNull();
    expect(chatSecret("Le certificat commence par -----BEGIN CERTIFICATE-----, c'est le bon fichier ?")).toBeNull();
    expect(chatSecret("-----BEGIN PUBLIC KEY-----")).toBeNull();
    expect(chatSecret("Ma clé commence par sk-ant, où la saisir ?")).toBeNull();
    expect(chatSecret("risk-management-and-compliance-policy-2026")).toBeNull();
    expect(chatSecret("Combien ai-je dépensé en novembre ?")).toBeNull();
    expect(chatSecret("")).toBeNull();
  });
});
