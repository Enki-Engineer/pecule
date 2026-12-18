import { describe, expect, it } from "vitest";
import { addressInfo as forScripts, addressWarning as warningForScripts } from "../../scripts/lib/adresse.mjs";
import { addressGap, addressInfo, addressWarning, isLoopbackHost, sameAt } from "./address.ts";

const CASES: [url: string, kind: string | null, passkeys: boolean][] = [
  ["https://pecule.exemple.fr", "https", true],
  ["https://pecule.exemple.fr:8443/", "https", true],
  // Une adresse IP en https : servie, mais aucun navigateur n'y crée de clé d'accès.
  ["https://192.168.1.20", "https", false],
  ["https://[fd00::1]", "https", false],
  ["http://localhost:3000", "local", true],
  ["http://pecule.localhost:3000", "local", true],
  ["http://127.0.0.1:3000", "local", false],
  ["http://[::1]:3000", "local", false],
  ["http://192.168.1.20:3000", "reseau", false],
  ["http://10.0.0.5:3000", "reseau", false],
  ["http://172.20.0.2:3000", "reseau", false],
  ["http://100.101.102.103:3000", "reseau", false],
  ["http://169.254.10.10:3000", "reseau", false],
  ["http://[fd12:3456::1]:3000", "reseau", false],
  ["http://[fe80::1]:3000", "reseau", false],
  ["http://nas:3000", "reseau", false],
  ["http://raspberrypi.local:3000", "reseau", false],
  ["http://serveur.home.arpa:3000", "reseau", false],
  ["http://NAS.LAN:3000", "reseau", false],
  // En http sur une adresse publique : refusée.
  ["http://pecule.exemple.fr", "public", false],
  ["http://8.8.8.8:3000", "public", false],
  ["http://172.32.0.1:3000", "public", false],
  ["http://[2001:db8::1]:3000", "public", false],
  ["ftp://pecule.exemple.fr", null, false],
  ["pas une adresse", null, false],
];

describe("addressInfo", () => {
  it.each(CASES)("%s", (url, kind, passkeys) => {
    const info = addressInfo(url);
    expect(info?.kind ?? null).toBe(kind);
    if (info) expect(info.passkeys).toBe(passkeys);
  });

  it("dit si le nom d'hôte est une adresse IP", () => {
    expect(addressInfo("http://192.168.1.20:3000")?.ip).toBe(true);
    expect(addressInfo("https://[fd00::1]")?.ip).toBe(true);
    expect(addressInfo("http://nas.local:3000")?.ip).toBe(false);
    expect(addressInfo("https://pecule.exemple.fr")?.ip).toBe(false);
  });

  it("donne la même réponse aux scripts de l'installation (scripts/lib/adresse.mjs)", () => {
    for (const [url] of CASES) expect(forScripts(url), url).toEqual(addressInfo(url));
  });
});

describe("nom d'hôte d'une requête", () => {
  it("reconnaît la machine elle-même, avec ou sans port", () => {
    for (const host of ["127.0.0.1", "127.0.0.1:47800", "localhost", "LOCALHOST:3000", "pecule.localhost:3000", "[::1]", "[::1]:3000", "::1", "127.1.2.3:80"]) expect(isLoopbackHost(host), host).toBe(true);
  });

  it("refuse tout autre nom, même s'il ressemble", () => {
    for (const host of [undefined, "", "pecule.exemple.fr", "127.0.0.1.exemple.fr", "localhost.exemple.fr", "exemple.fr:47800", "192.168.1.20:3000", "[::2]:3000", "0.0.0.0", "1127.0.0.1"]) expect(isLoopbackHost(host), String(host)).toBe(false);
  });
});

describe("écart entre la page et l'adresse de l'installation", () => {
  it("ne dit rien quand c'est la même adresse", () => {
    expect(addressGap("https://pecule.exemple.fr", "https://pecule.exemple.fr")).toBeNull();
    expect(addressGap("http://localhost:3000", "http://localhost:3000")).toBeNull();
    // Le port d'origine d'un protocole ne fait pas une autre adresse.
    expect(addressGap("https://pecule.exemple.fr", "https://pecule.exemple.fr:443")).toBeNull();
    expect(addressGap("https://Pecule.Exemple.fr", "https://pecule.exemple.fr")).toBeNull();
  });

  it("reconnaît le réglage resté en http derrière un proxy https", () => {
    expect(addressGap("https://pecule.exemple.fr", "http://pecule.exemple.fr")).toBe("reglage");
    expect(addressGap("https://PECULE.exemple.fr", "http://pecule.exemple.fr")).toBe("reglage");
    // Le proxy sert en https sur un autre port : c'est encore son adresse qu'il faut à Pécule.
    expect(addressGap("https://pecule.exemple.fr:8443", "http://pecule.exemple.fr")).toBe("reglage");
    expect(addressGap("https://nas.local", "http://nas.local")).toBe("reglage");
  });

  it("renvoie à l'adresse de l'installation dans tous les autres cas", () => {
    // Une installation en http qui dit son port : Pécule y répond lui-même, on y va.
    expect(addressGap("https://pecule.exemple.fr", "http://pecule.exemple.fr:3000")).toBe("ailleurs");
    // Le http d'une installation en https, un autre nom, une adresse IP, 127.0.0.1 pour localhost.
    expect(addressGap("http://pecule.exemple.fr", "https://pecule.exemple.fr")).toBe("ailleurs");
    expect(addressGap("https://www.exemple.fr", "http://pecule.exemple.fr")).toBe("ailleurs");
    expect(addressGap("https://www.exemple.fr", "https://pecule.exemple.fr")).toBe("ailleurs");
    expect(addressGap("http://192.168.1.20:3000", "http://localhost:3000")).toBe("ailleurs");
    expect(addressGap("http://127.0.0.1:3000", "http://localhost:3000")).toBe("ailleurs");
    // Un nom qui en contient un autre n'est pas le même.
    expect(addressGap("https://pecule.exemple.fr.pirate.example", "http://pecule.exemple.fr")).toBe("ailleurs");
    expect(addressGap("pas une adresse", "http://pecule.exemple.fr")).toBe("ailleurs");
    expect(addressGap("https://pecule.exemple.fr", "")).toBe("ailleurs");
  });
});

describe("la même page à l'adresse de l'installation", () => {
  it("garde le chemin et la demande : un lien d'inscription y garde son jeton", () => {
    expect(sameAt("https://pecule.exemple.fr", { pathname: "/inscription", search: "?jeton=abc" })).toBe("https://pecule.exemple.fr/inscription?jeton=abc");
    expect(sameAt("http://localhost:3000", { pathname: "/", search: "" })).toBe("http://localhost:3000/");
    expect(sameAt("https://pecule.exemple.fr/", { pathname: "/ouvrir-appli", search: "?d=1&e=2" })).toBe("https://pecule.exemple.fr/ouvrir-appli?d=1&e=2");
  });

  it("porte le code d'installation reçu avec le lien du premier démarrage", () => {
    expect(sameAt("http://localhost:3000", { pathname: "/", search: "" }, "abc def")).toBe("http://localhost:3000/#code=abc%20def");
    expect(sameAt("http://localhost:3000", { pathname: "/connexion", search: "" }, null)).toBe("http://localhost:3000/connexion");
  });

  it("ne suit pas un chemin qui mènerait ailleurs", () => {
    expect(sameAt("https://pecule.exemple.fr", { pathname: "@pirate.example/", search: "" })).toBe("https://pecule.exemple.fr/");
    expect(new URL(sameAt("https://pecule.exemple.fr", { pathname: "//pirate.example/x", search: "" })).host).toBe("pecule.exemple.fr");
  });
});

describe("avertissement d'une adresse publique en http", () => {
  it("ne dit rien d'une adresse en https, de la machine ou du réseau de la maison", () => {
    for (const url of ["https://pecule.exemple.fr", "http://localhost:3000", "http://192.168.1.20:3000", "http://nas.local:3000", "pas une adresse"]) expect(addressWarning(url), url).toBeNull();
  });

  it("dit l'adresse à donner quand c'est un nom", () => {
    const text = addressWarning("http://pecule.exemple.fr/");
    expect(text).toContain("http://pecule.exemple.fr");
    expect(text).toContain("APP_URL=https://pecule.exemple.fr");
    // Le port du http n'est pas celui du https : il n'est pas recopié.
    expect(addressWarning("http://pecule.exemple.fr:3000")).toContain("APP_URL=https://pecule.exemple.fr —");
  });

  it("ne propose pas une adresse IP en https : aucune clé d'accès ne s'y crée", () => {
    const text = addressWarning("http://8.8.8.8:3000");
    expect(text).toContain("un nom de domaine");
    expect(text).not.toContain("APP_URL=https://");
  });

  it("donne le même texte aux scripts de l'installation (scripts/lib/adresse.mjs)", () => {
    for (const [url] of CASES) expect(warningForScripts(url), url).toBe(addressWarning(url));
  });
});
