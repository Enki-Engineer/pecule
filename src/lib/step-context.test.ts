import { describe, expect, it } from "vitest";
import { BANK_GUIDE_STEPS, WELCOME_STEPS } from "./onboarding.ts";
import { bankLinkSummary, parseStepRef, stepContext, stepRefId, type BankLink, type StepRef } from "./step-context.ts";

const link = (over: Partial<BankLink> = {}): BankLink => ({ scope: "foyer", keySaved: false, keyUnreadable: false, application: null, error: null, consents: [], https: true, ...over });

describe("référence d'une étape", () => {
  it("fait l'aller-retour pour chaque étape des deux guides", () => {
    const refs: StepRef[] = [...WELCOME_STEPS.map((step) => ({ guide: "bienvenue" as const, step })), ...BANK_GUIDE_STEPS.flatMap((step) => [{ guide: "banque" as const, scope: "foyer" as const, step }, { guide: "banque" as const, scope: "moi" as const, step }])];
    for (const ref of refs) expect(parseStepRef(stepRefId(ref))).toEqual(ref);
  });

  it("refuse ce qui ne désigne aucune étape", () => {
    for (const id of ["", "bienvenue", "bienvenue:ailleurs", "bienvenue:comptes:de-trop", "banque:cle", "banque:voisin:cle", "banque:foyer:ailleurs", "operation:12"]) expect(parseStepRef(id)).toBeNull();
  });
});

describe("ce que Pécule sait de la liaison", () => {
  it("dit qu'il ne voit rien d'Enable Banking tant qu'il n'a pas la clé", () => {
    const text = bankLinkSummary(link());
    expect(text).toContain("Pécule n'a pas encore la clé");
    expect(text).toContain("seul l'utilisateur le sait");
    expect(text).toContain("aucun accord donné");
    expect(text).toContain("Pécule ne les voit pas tant qu'il n'a pas la clé");
    expect(text).toContain("l'application Enable Banking du foyer");
  });

  it("désigne l'étape qui reste dès qu'il a la clé", () => {
    const inactive = bankLinkSummary(link({ keySaved: true, application: { active: false, redirectOk: true } }));
    expect(inactive).toContain("n'est pas encore active");
    expect(inactive).toContain("n° 2 « Relie tes comptes à l'application »");
    const active = bankLinkSummary(link({ keySaved: true, application: { active: true, redirectOk: false } }));
    expect(active).toContain("l'application est active");
    expect(active).toContain("l'adresse de retour de Pécule n'est pas déclarée");
    expect(active).toContain("n° 4 « Autorise Pécule à lire tes comptes »");
  });

  it("dit une clé qui ne s'ouvre plus, un refus d'Enable Banking, une adresse en http", () => {
    expect(bankLinkSummary(link({ keySaved: true, keyUnreadable: true }))).toContain("ne s'ouvre plus");
    expect(bankLinkSummary(link({ keySaved: true, error: "Application revoked" }))).toContain("« Application revoked »");
    expect(bankLinkSummary(link({ https: false }))).toContain("Enable Banking demande une adresse en https");
    expect(bankLinkSummary(link())).not.toContain("http,");
  });

  it("donne les accords du membre et dit la banque reliée", () => {
    const text = bankLinkSummary(link({ scope: "moi", keySaved: true, application: { active: true, redirectOk: true }, consents: [{ bank: "Banque de la Loire", daysLeft: 172 }, { bank: "Caisse d'Angers", daysLeft: 0 }] }));
    expect(text).toContain("Banque de la Loire (encore 172 jours)");
    expect(text).toContain("Caisse d'Angers (expiré : à redonner)");
    expect(text).toContain("La banque est reliée");
    expect(text).toContain("ses comptes à son seul nom");
  });
});

describe("contexte d'une question posée depuis une étape", () => {
  it("situe l'étape du guide de la banque et joint ce que Pécule sait", () => {
    const text = stepContext({ guide: "banque", scope: "foyer", step: "activation" }, link());
    expect(text.startsWith("[Contexte] ")).toBe(true);
    expect(text).toContain("l'étape n° 2 sur 4, « Relie tes comptes à l'application »");
    expect(text).toContain("relier-une-banque");
    expect(text).toContain("Pécule n'a pas encore la clé");
  });

  it("se passe de l'état de la liaison quand il n'a pas pu être lu", () => {
    const text = stepContext({ guide: "banque", scope: "moi", step: "cle" }, null);
    expect(text).toContain("« Donne sa clé à Pécule »");
    expect(text).not.toContain("Ce que Pécule sait lire");
  });

  it("ne parle de la banque que depuis les étapes de la présentation qui s'y rapportent", () => {
    expect(stepContext({ guide: "bienvenue", step: "comptes" }, link())).toContain("Ce que Pécule sait lire");
    expect(stepContext({ guide: "bienvenue", step: "foyer" }, link())).not.toContain("Ce que Pécule sait lire");
    for (const step of WELCOME_STEPS) expect(stepContext({ guide: "bienvenue", step }, null)).toContain("présentation de bienvenue");
  });
});
