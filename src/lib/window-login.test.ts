import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pkceMatches, validChallenge } from "../server/oauth-rules.ts";
import { base64Url, consentPath, isLoginChallenge, isLoginToken, readReturn, returnLink, shownCode, shownCodeInput, WINDOW_LOGIN_PATH, WINDOW_LOGIN_SCHEME, WINDOW_LOGIN_SINCE } from "./window-login.ts";

const random = () => base64Url(new Uint8Array(randomBytes(32)));
const sha256 = (text: string) => new Uint8Array(createHash("sha256").update(text).digest());
// (Dans la page, ces empreintes sont calculées par `src/lib/sha256.ts`, essayé à part contre `node:crypto`.)

describe("connexion de la fenêtre de l'appli par le navigateur", () => {
  it("tire une preuve et un défi que le serveur sait rapprocher", () => {
    const verifier = random();
    const challenge = base64Url(sha256(verifier));
    expect(isLoginToken(verifier)).toBe(true);
    expect(isLoginChallenge(challenge)).toBe(true);
    // Les mêmes règles que l'accord du serveur MCP : c'est elles que le serveur applique à l'échange.
    expect(validChallenge(challenge)).toBe(true);
    expect(pkceMatches(verifier, challenge)).toBe(true);
    expect(pkceMatches(random(), challenge)).toBe(false);
    // L'exemple de la RFC 7636 (annexe B).
    expect(base64Url(sha256("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"))).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });

  it("n'admet que des valeurs qui s'écrivent telles quelles dans une adresse", () => {
    for (const bad of [undefined, null, 12, "", "court", "a".repeat(42), "a".repeat(129), `${"a".repeat(43)}'`, `${"a".repeat(42)}é`, `${"a".repeat(43)} `, `${"a".repeat(43)}&x=1`, `${"a".repeat(43)}.`])
      expect(isLoginToken(bad)).toBe(false);
    expect(isLoginToken("a".repeat(43))).toBe(true);
    expect(isLoginToken(`${"A-_9".repeat(32)}`)).toBe(true);
    expect(isLoginChallenge("a".repeat(43))).toBe(true);
    for (const bad of ["a".repeat(42), "a".repeat(44), `${"a".repeat(42)}=`]) expect(isLoginChallenge(bad)).toBe(false);
  });

  it("écrit la page d'accord et le retour vers l'appli, et relit ce retour", () => {
    const [code, state, challenge] = [random(), random(), base64Url(sha256(random()))];
    expect(consentPath(challenge, state)).toBe(`${WINDOW_LOGIN_PATH}?defi=${challenge}&etat=${state}`);
    const link = new URL(returnLink(code, state));
    expect(link.protocol).toBe(`${WINDOW_LOGIN_SCHEME}:`);
    expect(link.hostname).toBe("connexion");
    expect([link.searchParams.get("code"), link.searchParams.get("etat")]).toEqual([code, state]);
    // Ce que la fenêtre rend à la page : « code.numéro de demande ».
    expect(readReturn(`${code}.${state}`)).toEqual({ code, state });
    for (const bad of [undefined, null, 12, { code, state }, "", code, `${code}.`, `.${state}`, `${code}.${state}.${state}`, `${code}.court`, `${code}'.${state}`]) expect(readReturn(bad)).toBeNull();
  });

  it("montre le même code court pour la même demande, et un autre pour une autre", () => {
    const challenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
    const shown = shownCode(sha256(shownCodeInput(challenge)));
    expect(shown).toMatch(/^[A-HJKMNP-Z2-9]{3}-[A-HJKMNP-Z2-9]{3}$/);
    expect(shownCode(sha256(shownCodeInput(challenge)))).toBe(shown);
    // Aucun signe qui se confond à l'écran, quelle que soit l'empreinte.
    for (let i = 0; i < 300; i++) expect(shownCode(sha256(shownCodeInput(base64Url(sha256(String(i))))))).not.toMatch(/[01ILO]/);
    const others = new Set(Array.from({ length: 200 }, (_, i) => shownCode(sha256(shownCodeInput(base64Url(sha256(`autre-${i}`)))))));
    expect(others.size).toBeGreaterThan(195);
    expect(others.has(shown)).toBe(false);
    // Le code court ne dit rien du défi lui-même : il vient de son empreinte, marquée pour cet usage.
    expect(shownCode(sha256(challenge))).not.toBe(shown);
  });

  it("n'annonce pas une version de l'appli qui n'existe pas encore", () => {
    const version = (JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string }).version;
    const parts = (v: string) => v.split(".").map(Number);
    const [since, now] = [parts(WINDOW_LOGIN_SINCE), parts(version)];
    const later = since.findIndex((n, i) => n !== now[i]);
    expect(later === -1 || since[later]! < now[later]!).toBe(true);
  });
});
