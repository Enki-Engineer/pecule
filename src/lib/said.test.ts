import { afterEach, describe, expect, it } from "vitest";
import { registerDict, setLangResolver, type Lang } from "./i18n.ts";
import { reason, said, SaidError, saidIn, saidInFrench, saidOf, type Said } from "./said.ts";

registerDict("en", { "Service {service} muet ({raison})": "{service} is silent ({raison})", "réponse trop grande": "reply too large", "Clé refusée": "Key refused" });
let lang: Lang = "fr";
setLangResolver(() => lang);
afterEach(() => {
  lang = "fr";
});

const nested: Said = { texte: "Service {service} muet ({raison})", vars: { service: "Kraken", raison: { texte: "réponse trop grande" } } };

describe("un texte à dire", () => {
  it("se rend dans la langue de qui le lit, pas dans celle de qui l'a écrit", () => {
    expect(said(nested)).toBe("Service Kraken muet (réponse trop grande)");
    lang = "en";
    expect(said(nested)).toBe("Kraken is silent (reply too large)");
  });
  it("reste en français pour le journal, quelle que soit la langue courante", () => {
    lang = "en";
    expect(saidInFrench(nested)).toBe("Service Kraken muet (réponse trop grande)");
  });
  it("se garde en base : relu du JSON, il se dit de même", () => {
    lang = "en";
    expect(said(JSON.parse(JSON.stringify(nested)) as Said)).toBe("Kraken is silent (reply too large)");
  });
  it("laisse tel quel un texte venu d'ailleurs, même s'il ressemble à une clé", () => {
    lang = "en";
    expect(said("Clé refusée")).toBe("Clé refusée");
    expect(said({ texte: "Service {service} muet ({raison})", vars: { service: "OKX", raison: "Clé refusée {service}" } })).toBe("OKX is silent (Clé refusée {service})");
  });
});

describe("une erreur que l'écran montre", () => {
  it("garde un message français, et se dit dans la langue courante", () => {
    lang = "en";
    const e = new SaidError("Clé refusée");
    expect(e).toBeInstanceOf(Error);
    expect(e.message).toBe("Clé refusée");
    expect(saidOf(e)).toBe("Key refused");
  });
  it("ne traduit que ce qui est de Pécule : le message d'une autre erreur est cité", () => {
    lang = "en";
    expect(saidOf(new Error("Clé refusée"))).toBe("Clé refusée");
    expect(saidOf("panne")).toBe("panne");
    expect(saidIn(new Error("x"))).toBeNull();
    expect(saidIn(null)).toBeNull();
    expect(saidIn({ said: "texte" })).toBeNull();
  });
  it("devient la raison d'une autre, traduite avec elle", () => {
    lang = "en";
    const outer = (e: unknown) => new SaidError("Service {service} muet ({raison})", { service: "Solana", raison: reason(e) });
    expect(saidOf(outer(new SaidError("réponse trop grande")))).toBe("Solana is silent (reply too large)");
    expect(outer(new SaidError("réponse trop grande")).message).toBe("Service Solana muet (réponse trop grande)");
    expect(saidOf(outer(new Error("ECONNRESET")))).toBe("Solana is silent (ECONNRESET)");
  });
});
