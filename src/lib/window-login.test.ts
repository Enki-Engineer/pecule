import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pkceMatches, validChallenge } from "../server/oauth-rules.ts";
import {
  afterTry,
  base64Url,
  consentPath,
  elsewherePath,
  isLoginChallenge,
  isLoginToken,
  readReturn,
  readTyped,
  readTypedRecord,
  reachableElsewhere,
  returnLink,
  shownCode,
  shownCodeInput,
  triesLeft,
  TYPED_CODE_SECONDS,
  TYPED_CODE_TRIES,
  typedCodeFrom,
  typedCodeInput,
  typedRequestInput,
  WINDOW_CODE_SECONDS,
  WINDOW_LOGIN_PATH,
  WINDOW_LOGIN_SCHEME,
  WINDOW_LOGIN_SINCE,
  writeTypedRecord,
  writtenTyped,
} from "./window-login.ts";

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

describe("le code à taper", () => {
  const challenge = base64Url(sha256(random()));
  const hex = (text: string) => createHash("sha256").update(text).digest("hex");

  it("écrit l'adresse du QR code : la page d'accord, le défi, et rien qui revienne par le schéma de l'appli", () => {
    const address = new URL(elsewherePath(challenge), "https://pecule.example");
    expect(address.pathname).toBe(WINDOW_LOGIN_PATH);
    expect([...address.searchParams.keys()]).toEqual(["defi", "ailleurs"]);
    expect([address.searchParams.get("defi"), address.searchParams.get("ailleurs")]).toEqual([challenge, "1"]);
    // Ni la preuve, ni un numéro de demande.
    expect(elsewherePath(challenge)).not.toContain("etat");
  });

  it("ne propose un QR code que pour une adresse qu'un autre appareil peut joindre", () => {
    for (const address of ["https://pecule.example", "http://pecule.lan:3210", "http://192.168.1.20:3210", "https://192.168.1.20"]) expect(reachableElsewhere(address), address).toBe(true);
    // L'adresse de la machine elle-même ne désigne rien pour un téléphone ; une adresse illisible non plus.
    for (const address of ["http://localhost:3210", "http://pecule.localhost:3210", "http://127.0.0.1:3210", "http://[::1]:3210", "pecule", ""]) expect(reachableElsewhere(address), address).toBe(false);
  });

  it("tire huit signes sans 0, O, 1, I ni L, et sans faire pencher le tirage", () => {
    expect(typedCodeFrom(Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7]))).toBe("ABCDEFGH");
    // 31 signes : l'octet 31 retombe sur le premier, 247 est le dernier admis, 248 et au-delà sont écartés.
    expect(typedCodeFrom(Uint8Array.from([31, 247, 248, 255, 30, 30, 30, 30, 30, 30]))).toBe("A9999999");
    expect(typedCodeFrom(Uint8Array.from([250, 251, 252, 1, 2, 3, 4, 5, 6, 7]))).toBeNull();
    expect(typedCodeFrom(new Uint8Array(7))).toBeNull();
    const counts = new Map<string, number>();
    for (let i = 0; i < 400; i++) for (const sign of typedCodeFrom(new Uint8Array(randomBytes(32)))!) counts.set(sign, (counts.get(sign) ?? 0) + 1);
    expect([...counts.keys()].sort().join("")).toBe("23456789ABCDEFGHJKMNPQRSTUVWXYZ");
  });

  it("se montre en deux groupes de quatre, et se relit quelle que soit la façon de le taper", () => {
    expect(writtenTyped("KXT4P42M")).toBe("KXT4-P42M");
    expect(["", "k", "kxt4", "kxt4p", "kxt4-p42m", "kxt4 p42m et plus"].map(writtenTyped)).toEqual(["", "K", "KXT4", "KXT4-P", "KXT4-P42M", "KXT4-P42M"]);
    // Ce que l'alphabet n'a pas n'est pas gardé pendant la frappe.
    expect(writtenTyped("k0x1tOiL4")).toBe("KXT4");
    for (const typed of ["KXT4P42M", "kxt4-p42m", " kxt4 p42m ", "KXT4–P42M", "k.x.t.4.p.4.2.m"]) expect(readTyped(typed)).toBe("KXT4P42M");
    for (const bad of [undefined, null, 12345678, "", "KXT4P42", "KXT4P42MM", "KXT4P420", "KXT4P42O", "KXT4P421", "KXT4P42I", "KXT4P42L", "KXT4P42É", "K".repeat(41)]) expect(readTyped(bad)).toBeNull();
  });

  it("vit plus longtemps que le code de retour, et ne se confond pas avec le code court", () => {
    expect(TYPED_CODE_SECONDS).toBeGreaterThan(WINDOW_CODE_SECONDS);
    expect(writtenTyped("KXT4P42M").length).toBeGreaterThan(shownCode(sha256(shownCodeInput(challenge))).length);
  });

  it("se range par le défi, et son empreinte est liée à sa demande", () => {
    const other = base64Url(sha256(random()));
    expect(typedRequestInput(challenge)).not.toBe(typedRequestInput(other));
    expect(typedCodeInput(challenge, "KXT4P42M")).not.toBe(typedCodeInput(other, "KXT4P42M"));
    expect(typedCodeInput(challenge, "KXT4P42M")).not.toBe(typedRequestInput(challenge));
  });

  it("garde le défi, la session de l'accord, l'empreinte du code et les essais faits", () => {
    const record = { challenge, issuer: hex("session"), digest: hex(typedCodeInput(challenge, "KXT4P42M")), tries: 0 };
    expect(readTypedRecord(writeTypedRecord(record))).toEqual(record);
    expect(writeTypedRecord(record).length).toBeLessThanOrEqual(255);
    for (const bad of [undefined, null, "", "a.b.c.0", `${challenge}.${record.issuer}.${record.digest}`, `${challenge}.${record.issuer}.${record.digest}.0.0`, `${challenge}.${record.issuer}.${record.digest}.-1`, `${challenge}.${record.issuer}.${record.digest}.1e0`, `${challenge}x.${record.issuer}.${record.digest}.0`, `${challenge}.${record.issuer.toUpperCase()}.${record.digest}.0`])
      expect(readTypedRecord(bad)).toBeNull();
  });

  it("compte ses essais, et ne se relit plus une fois épuisé", () => {
    let record = { challenge, issuer: hex("session"), digest: hex("code"), tries: 0 };
    const left: number[] = [];
    for (let i = 0; i < TYPED_CODE_TRIES; i++) {
      expect(readTypedRecord(writeTypedRecord(record))).toEqual(record);
      record = afterTry(record);
      left.push(triesLeft(record));
    }
    expect(left).toEqual([4, 3, 2, 1, 0]);
    expect(readTypedRecord(writeTypedRecord(record))).toBeNull();
  });
});
