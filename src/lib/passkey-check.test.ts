import { describe, expect, it } from "vitest";
import { passkeyBlock, passkeyFailure, passkeyReach, responseOrigin } from "./passkey-check.ts";

const page = (origin: string, more: Partial<{ secure: boolean; webauthn: boolean; expected: string | null; shell: boolean; waiting: boolean }> = {}) => ({ origin, secure: true, webauthn: true, ...more });

describe("passkeyBlock", () => {
  it("ne voit rien à redire en https sur un nom, ni sur localhost", () => {
    expect(passkeyBlock(page("https://pecule.exemple.fr", { expected: "https://pecule.exemple.fr" }))).toBeNull();
    expect(passkeyBlock(page("http://localhost:3000", { expected: "http://localhost:3000" }))).toBeNull();
    // Un serveur d'avant, qui ne dit pas son adresse : rien à comparer.
    expect(passkeyBlock(page("https://pecule.exemple.fr"))).toBeNull();
  });

  it("ne propose rien tant que le serveur n'a pas dit son adresse", () => {
    expect(passkeyBlock(page("https://pecule.exemple.fr", { waiting: true }))).toBe("attente");
    // Même là où tout le reste est en règle, et avant toute autre raison.
    expect(passkeyBlock(page("http://192.168.1.20:3000", { secure: false, webauthn: false, shell: true, waiting: true }))).toBe("attente");
    // L'adresse dite, l'attente est finie.
    expect(passkeyBlock(page("https://pecule.exemple.fr", { expected: "https://pecule.exemple.fr", waiting: false }))).toBeNull();
    expect(passkeyBlock(page("https://pecule.exemple.fr", { expected: "http://pecule.exemple.fr", waiting: false }))).toBe("adresse");
  });

  it("dit d'abord que la page n'est pas ouverte à l'adresse de l'installation", () => {
    expect(passkeyBlock(page("http://127.0.0.1:3000", { expected: "http://localhost:3000" }))).toBe("adresse");
    expect(passkeyBlock(page("http://192.168.1.20:3000", { secure: false, expected: "http://localhost:3000" }))).toBe("adresse");
    expect(passkeyBlock(page("https://www.exemple.fr", { expected: "https://pecule.exemple.fr" }))).toBe("adresse");
  });

  it("refuse une adresse IP, même jugée sûre par le navigateur", () => {
    expect(passkeyBlock(page("http://127.0.0.1:3000", { expected: "http://127.0.0.1:3000" }))).toBe("ip");
    expect(passkeyBlock(page("https://192.168.1.20", { expected: "https://192.168.1.20" }))).toBe("ip");
    expect(passkeyBlock(page("http://192.168.1.20:3000", { secure: false, expected: "http://192.168.1.20:3000" }))).toBe("ip");
  });

  it("refuse le http sur un nom du réseau, puis un navigateur sans clés d'accès", () => {
    expect(passkeyBlock(page("http://nas.local:3000", { secure: false, expected: "http://nas.local:3000" }))).toBe("http");
    expect(passkeyBlock(page("https://pecule.exemple.fr", { webauthn: false }))).toBe("navigateur");
    // La fenêtre de l'appli de bureau, ouverte sur un Pécule en ligne : pas de clé d'accès, même en https sur un nom.
    expect(passkeyBlock(page("https://pecule.exemple.fr", { expected: "https://pecule.exemple.fr", shell: true }))).toBe("fenetre");
    expect(passkeyBlock(page("https://www.exemple.fr", { expected: "https://pecule.exemple.fr", shell: true }))).toBe("adresse");
  });
});

describe("passkeyReach", () => {
  // Ce que chaque navigateur a répondu à `getClientCapabilities()` (relevé le 11/12/2026), réduit à ce qui compte ici.
  const answer = (kept: boolean, phone: boolean, device: boolean) => ({ conditionalGet: true, "extension:prf": true, hybridTransport: phone, passkeyPlatformAuthenticator: kept, userVerifyingPlatformAuthenticator: device });

  it("reconnaît un navigateur qui ne lit qu'une clé de sécurité", () => {
    // Firefox 162.0 et 153.9 ESR sous Linux ; Chromium 156 sous Linux, sans Bluetooth.
    expect(passkeyReach(answer(false, false, false))).toBe("cle-de-securite");
  });

  it("ne dit rien d'un navigateur qui sait lire la clé d'un téléphone, ou celle de l'appareil", () => {
    // Firefox sous Windows et sur Mac (lu dans ses sources) : le système lui prête le téléphone.
    expect(passkeyReach(answer(true, true, false))).toBe("partout");
    expect(passkeyReach(answer(true, true, true))).toBe("partout");
    expect(passkeyReach(answer(true, false, true))).toBe("partout");
    // Une réponse qui se contredit : l'écran ne retire rien à ce que le navigateur dit savoir faire.
    expect(passkeyReach(answer(false, true, false))).toBe("partout");
    expect(passkeyReach(answer(false, false, true))).toBe("partout");
  });

  it("ne suppose rien d'un navigateur qui n'en dit rien", () => {
    expect(passkeyReach(null)).toBe("partout");
    expect(passkeyReach(undefined)).toBe("partout");
    expect(passkeyReach({})).toBe("partout");
    // Une capacité absente est inconnue, pas refusée.
    expect(passkeyReach({ hybridTransport: false })).toBe("partout");
    expect(passkeyReach({ passkeyPlatformAuthenticator: false })).toBe("partout");
    expect(passkeyReach({ passkeyPlatformAuthenticator: false, hybridTransport: false })).toBe("cle-de-securite");
  });
});

describe("passkeyFailure", () => {
  const error = (name: string, message = "", code?: string) => Object.assign(new Error(message), { name, code });

  it("distingue l'annulation du refus du navigateur, par le temps écoulé", () => {
    expect(passkeyFailure(error("NotAllowedError", "The operation either timed out or was not allowed."), 6200)).toBe("annule");
    expect(passkeyFailure(error("NotAllowedError", "The operation either timed out or was not allowed."), 40)).toBe("refus");
    expect(passkeyFailure(error("AbortError"), 3000)).toBe("annule");
  });

  it("reconnaît un certificat que le navigateur n'accepte pas", () => {
    expect(passkeyFailure(error("NotAllowedError", "WebAuthn is not supported on sites with TLS certificate errors."), 12)).toBe("certificat");
  });

  it("reconnaît une adresse qui ne convient pas", () => {
    expect(passkeyFailure(error("SecurityError", "This is an invalid domain."), 5)).toBe("adresse");
    expect(passkeyFailure(error("SecurityError", "192.168.1.20 is an invalid domain", "ERROR_INVALID_DOMAIN"), 5)).toBe("adresse");
    expect(passkeyFailure(error("SecurityError", 'The RP ID "localhost" is invalid for this domain', "ERROR_INVALID_RP_ID"), 5)).toBe("adresse");
  });

  it("reconnaît une clé déjà là, et un appareil qui n'en garde pas", () => {
    expect(passkeyFailure(error("InvalidStateError", "The authenticator was previously registered", "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED"), 900)).toBe("existe");
    expect(passkeyFailure(error("NotSupportedError"), 900)).toBe("appareil");
  });

  it("laisse passer tel quel ce qui n'est pas un refus du navigateur", () => {
    expect(passkeyFailure(new Error("Lien d'inscription invalide ou expiré"), 120)).toBe("autre");
    expect(passkeyFailure("texte", 120)).toBe("autre");
    expect(passkeyFailure(null, 120)).toBe("autre");
  });
});

describe("responseOrigin", () => {
  const encoded = (value: unknown) => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");

  it("lit l'adresse que le navigateur a écrite dans la réponse", () => {
    expect(responseOrigin(encoded({ type: "webauthn.create", challenge: "abc", origin: "https://pecule.exemple.fr", crossOrigin: false }))).toBe("https://pecule.exemple.fr");
    expect(responseOrigin(encoded({ type: "webauthn.get", origin: "http://localhost:3000" }))).toBe("http://localhost:3000");
    // Un nom accentué, écrit en UTF-8 par le navigateur.
    expect(responseOrigin(encoded({ origin: "https://pécule.exemple.fr" }))).toBe("https://pécule.exemple.fr");
  });

  it("lit aussi le base64 ordinaire, avec ou sans remplissage", () => {
    const text = JSON.stringify({ origin: "https://pecule.exemple.fr/?a>b" });
    expect(responseOrigin(Buffer.from(text).toString("base64"))).toBe("https://pecule.exemple.fr/?a>b");
  });

  it("ne rend rien de ce qui ne se lit pas", () => {
    for (const value of [undefined, null, 12, {}, "", "%%%", encoded("pas du JSON"), encoded([1, 2]), encoded({ origin: 12 }), encoded({ origin: "" }), encoded({}), encoded("null"), "a".repeat(9000)]) expect(responseOrigin(value), String(value).slice(0, 20)).toBeNull();
  });
});
