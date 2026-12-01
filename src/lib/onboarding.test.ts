import { describe, expect, it } from "vitest";
import { asWelcomeStep, bankGuide, consentsWith, draftWithCountry, firstReviewDue, householdChanges, nextWelcomeStep, previousWelcomeStep, proposedHousehold, sourceRoute, welcomeFlow, welcomeProgress, welcomeSources, type BankGuideInput, type HouseholdDraft } from "./onboarding.ts";

const admin = welcomeFlow({ admin: true });
const member = welcomeFlow({ admin: false });

describe("parcours de bienvenue", () => {
  it("ne montre « Ton foyer » qu'à l'administrateur", () => {
    expect(admin).toEqual(["bienvenue", "foyer", "allure", "reperes", "comptes", "banque", "ia", "pret"]);
    expect(member).toEqual(["bienvenue", "allure", "reperes", "comptes", "banque", "ia", "pret"]);
  });

  it("ne reprend qu'une étape du parcours du membre", () => {
    expect(asWelcomeStep("banque", member)).toBe("banque");
    expect(asWelcomeStep("foyer", admin)).toBe("foyer");
    expect(asWelcomeStep("foyer", member)).toBeNull();
    expect(asWelcomeStep("ailleurs", admin)).toBeNull();
    expect(asWelcomeStep(null, admin)).toBeNull();
  });

  it("compte le guide de la banque et le branchement de l'IA avec « Tes comptes »", () => {
    expect(welcomeProgress("bienvenue", admin)).toEqual({ index: 0, total: 6 });
    expect(welcomeProgress("allure", admin)).toEqual({ index: 2, total: 6 });
    expect(welcomeProgress("comptes", admin)).toEqual({ index: 4, total: 6 });
    expect(welcomeProgress("banque", admin)).toEqual({ index: 4, total: 6 });
    expect(welcomeProgress("ia", admin)).toEqual({ index: 4, total: 6 });
    expect(welcomeProgress("pret", admin)).toEqual({ index: 5, total: 6 });
    expect(welcomeProgress("banque", member)).toEqual({ index: 3, total: 5 });
  });

  it("n'ouvre le guide de la banque que si le membre a choisi de la relier", () => {
    expect(nextWelcomeStep("bienvenue", admin)).toBe("foyer");
    expect(nextWelcomeStep("bienvenue", member)).toBe("allure");
    // L'allure se choisit avant de montrer l'appli : pour tous, juste avant les repères.
    expect(nextWelcomeStep("foyer", admin)).toBe("allure");
    expect(nextWelcomeStep("allure", admin)).toBe("reperes");
    expect(nextWelcomeStep("allure", member)).toBe("reperes");
    expect(nextWelcomeStep("comptes", admin, { bank: true })).toBe("banque");
    expect(nextWelcomeStep("comptes", admin)).toBe("pret");
    expect(nextWelcomeStep("banque", admin)).toBe("pret");
    expect(nextWelcomeStep("pret", admin)).toBeNull();
  });

  it("n'ouvre le branchement de l'IA que pour des papiers à déposer, et ne l'enchaîne pas au guide de la banque", () => {
    expect(nextWelcomeStep("comptes", admin, { ai: true })).toBe("ia");
    expect(nextWelcomeStep("ia", admin)).toBe("pret");
    // Le guide de la banque fini, on ne passe pas par l'IA : elle n'a pas été demandée.
    expect(nextWelcomeStep("banque", member)).toBe("pret");
    expect(nextWelcomeStep("reperes", admin)).toBe("comptes");
  });

  it("revient d'une étape, sans repasser par le guide depuis la fin", () => {
    expect(previousWelcomeStep("bienvenue", admin)).toBeNull();
    expect(previousWelcomeStep("reperes", admin)).toBe("allure");
    expect(previousWelcomeStep("allure", admin)).toBe("foyer");
    expect(previousWelcomeStep("allure", member)).toBe("bienvenue");
    expect(previousWelcomeStep("banque", member)).toBe("comptes");
    expect(previousWelcomeStep("ia", admin)).toBe("comptes");
    expect(previousWelcomeStep("pret", admin)).toBe("comptes");
  });
});

describe("d'où viendront les opérations", () => {
  it("ne propose les papiers que si une IA peut les lire, ou à qui peut la brancher", () => {
    expect(welcomeSources({ admin: true }, false)).toEqual(["banque", "fichier", "papiers", "main", "plus-tard"]);
    expect(welcomeSources({ admin: false }, true)).toEqual(["banque", "fichier", "papiers", "main", "plus-tard"]);
    // Tenir ses comptes à la main ne dépend de rien : proposé à chacun, avec ou sans IA.
    expect(welcomeSources({ admin: false }, false)).toEqual(["banque", "fichier", "main", "plus-tard"]);
  });

  it("fait passer les papiers par le branchement de l'IA tant que le foyer n'en a pas", () => {
    expect(sourceRoute("banque", false)).toEqual({ bank: true });
    expect(sourceRoute("papiers", false)).toEqual({ ai: true });
    expect(sourceRoute("papiers", true)).toEqual({});
    expect(sourceRoute("fichier", false)).toEqual({});
    expect(sourceRoute("plus-tard", true)).toEqual({});
    // À la main : ni guide de banque, ni IA à brancher — la présentation se termine.
    expect(sourceRoute("main", false)).toEqual({});
  });
});

describe("premier bilan", () => {
  it("attend d'avoir des comptes et une IA", () => {
    expect(firstReviewDue({ review: true }, true, 2)).toBe(true);
    expect(firstReviewDue({ review: true }, false, 2)).toBe(false);
    expect(firstReviewDue({ review: true }, true, 0)).toBe(false);
  });

  it("ne se propose ni en démo, ni à un membre que rien n'attend (foyer d'avant la carte, réponse gardée par l'appareil)", () => {
    expect(firstReviewDue({ review: true, demo: true }, true, 2)).toBe(false);
    expect(firstReviewDue({ review: false }, true, 2)).toBe(false);
    expect(firstReviewDue({}, true, 2)).toBe(false);
  });
});

describe("réglages du foyer proposés", () => {
  const origin: HouseholdDraft = { country: "FR", currency: "EUR", timeZone: "Europe/Paris", modulesOff: [] };
  const zurich = { country: "CH", currency: "CHF", timeZone: "Europe/Zurich" };

  it("prend ce que dit le navigateur sur une installation neuve, et retire hors de France les écrans français", () => {
    expect(proposedHousehold(origin, zurich, true)).toEqual({ ...zurich, modulesOff: ["impots", "retraite"] });
    expect(proposedHousehold({ ...origin, modulesOff: ["crypto"] }, zurich, true).modulesOff).toEqual(["crypto", "impots", "retraite"]);
    expect(proposedHousehold(origin, { country: "FR", currency: "EUR", timeZone: "Europe/Paris" }, true)).toEqual(origin);
  });

  it("ne propose rien à un foyer déjà réglé ou qui a déjà des comptes", () => {
    expect(proposedHousehold(origin, zurich, false)).toEqual(origin);
    const belgium: HouseholdDraft = { country: "BE", currency: "EUR", timeZone: "Europe/Brussels", modulesOff: ["retraite", "crypto"] };
    expect(proposedHousehold(belgium, zurich, true)).toEqual({ ...belgium, modulesOff: ["crypto", "retraite"] });
  });

  it("fait suivre la devise, le fuseau et les écrans français quand le pays change", () => {
    const guess = { country: "US", currency: "USD", timeZone: "America/Los_Angeles" };
    expect(draftWithCountry(origin, "US", guess)).toEqual({ country: "US", currency: "USD", timeZone: "America/Los_Angeles", modulesOff: ["impots", "retraite"] });
    expect(draftWithCountry(origin, "CA", guess)).toEqual({ country: "CA", currency: "CAD", timeZone: "America/Toronto", modulesOff: ["impots", "retraite"] });
    const abroad: HouseholdDraft = { ...zurich, modulesOff: ["crypto", "impots", "retraite"] };
    expect(draftWithCountry(abroad, "FR", guess)).toEqual({ country: "FR", currency: "EUR", timeZone: "Europe/Paris", modulesOff: ["crypto"] });
  });

  it("n'enregistre que ce qui a changé", () => {
    expect(householdChanges(origin, { ...origin })).toEqual({ settings: null, currency: null });
    expect(householdChanges({ ...origin, modulesOff: ["retraite", "crypto"] }, { ...origin, modulesOff: ["crypto", "retraite"] })).toEqual({ settings: null, currency: null });
    expect(householdChanges(origin, { ...zurich, modulesOff: ["impots", "retraite"] })).toEqual({ settings: { country: "CH", timeZone: "Europe/Zurich", modulesOff: ["impots", "retraite"] }, currency: "CHF" });
    expect(householdChanges(origin, { ...origin, currency: "USD" })).toEqual({ settings: null, currency: "USD" });
    expect(householdChanges(origin, { ...origin, modulesOff: ["immobilier"] })).toEqual({ settings: { modulesOff: ["immobilier"] }, currency: null });
  });
});

describe("guide Enable Banking", () => {
  const blank: BankGuideInput = { keySaved: false, keyUnreadable: false, application: null, consents: 0, declared: { application: false, activation: false } };

  it("commence par l'application, puis avance sur la parole du membre tant que Pécule n'a pas la clé", () => {
    expect(bankGuide(blank)).toEqual({ states: { application: "en_cours", activation: "a_venir", cle: "a_venir", accord: "a_venir" }, current: "application", done: false });
    expect(bankGuide({ ...blank, declared: { application: true, activation: false } }).current).toBe("activation");
    expect(bankGuide({ ...blank, declared: { application: true, activation: true } }).states).toEqual({ application: "fait", activation: "fait", cle: "en_cours", accord: "a_venir" });
    // L'activation cochée sans l'application ne fait rien avancer.
    expect(bankGuide({ ...blank, declared: { application: false, activation: true } }).current).toBe("application");
  });

  it("croit Enable Banking dès que la clé est donnée", () => {
    const withKey = { ...blank, keySaved: true, declared: { application: true, activation: true } };
    expect(bankGuide({ ...withKey, application: { active: true } }).current).toBe("accord");
    // Activation cochée trop vite : le membre y est ramené, la clé reste donnée.
    expect(bankGuide({ ...withKey, application: { active: false } }).states).toEqual({ application: "fait", activation: "en_cours", cle: "fait", accord: "a_venir" });
    // Une clé donnée d'emblée vaut une application créée.
    expect(bankGuide({ ...blank, keySaved: true, application: { active: true } }).states.application).toBe("fait");
  });

  it("est fini quand le membre a donné son accord à une banque", () => {
    expect(bankGuide({ ...blank, keySaved: true, application: { active: true }, consents: 1 })).toEqual({ states: { application: "fait", activation: "fait", cle: "fait", accord: "fait" }, current: null, done: true });
    // Enable Banking injoignable : un accord déjà donné dit assez que l'application était active.
    expect(bankGuide({ ...blank, keySaved: true, application: null, consents: 2 }).done).toBe(true);
  });

  it("ne compte que les accords donnés avec l'application suivie", () => {
    // Camille est reliée par l'application du foyer, puis crée la sienne : celle-ci n'a encore rien autorisé.
    const sessions = [{ userId: 1 }, { userId: 2, own: false }, { userId: 2, own: true }];
    expect(consentsWith(sessions, "foyer", 2)).toEqual([{ userId: 2, own: false }]);
    expect(consentsWith(sessions, "moi", 2)).toEqual([{ userId: 2, own: true }]);
    expect(consentsWith(sessions, "moi", 1)).toEqual([]);
    expect(consentsWith(sessions, "foyer", undefined)).toEqual([]);
  });

  it("redemande la clé quand elle n'est plus lisible, sans repartir de la création de l'application", () => {
    const g = bankGuide({ ...blank, keySaved: true, keyUnreadable: true, application: null, consents: 1 });
    expect(g.current).toBe("cle");
    expect(g.done).toBe(false);
    expect(g.states).toEqual({ application: "fait", activation: "fait", cle: "en_cours", accord: "fait" });
    // Même sans accord encore donné, et quoi que le membre ait déclaré sur cet appareil.
    expect(bankGuide({ ...blank, keySaved: true, keyUnreadable: true }).current).toBe("cle");
  });
});
