import { ebStatus } from "./enable-banking.ts";
import { isDemo, runReal } from "./demo-context.ts";
import { one } from "./db.ts";
import { consentsWith, type BankScope } from "../lib/onboarding.ts";
import type { BankLink } from "../lib/step-context.ts";

/*
 * Où en est la liaison avec la banque pour un membre, telle que l'assistant peut la lire : la clé est-elle là,
 * qu'en dit Enable Banking, quels accords le membre a donnés. Les mêmes faits que le guide « Relier ta banque »
 * (`guideFacts`, src/client/api-bank.ts), sans rien de ce que le membre dit avoir fait de son côté. Aucune clé,
 * aucun identifiant d'application : seulement l'état. La lecture interroge Enable Banking, comme l'écran : elle ne
 * se fait que pour une question posée depuis le guide ou la présentation, jamais à chaque lecture des réglages.
 */

/**
 * `scope` : l'application du foyer, ou celle du membre (comptes à son seul nom). Sans précision, celle que le guide
 * lui ouvrirait : la sienne s'il en a une ou s'il n'est pas l'administrateur, sinon celle du foyer.
 * Null en démo : aucune banque n'y est reliée, et les accords du vrai foyer ne s'y lisent pas.
 */
export async function bankLink(userId: number, scope?: BankScope): Promise<BankLink | null> {
  if (isDemo()) return null;
  const s = await ebStatus(userId);
  const admin = scope ? false : (await runReal(() => one<{ role: string }>("SELECT role FROM users WHERE id = ?", [userId])))?.role === "admin";
  const which: BankScope = scope ?? (s.own || !admin ? "moi" : "foyer");
  const own = which === "moi";
  const application = own ? (s.own?.application ?? null) : s.application;
  return {
    scope: which,
    keySaved: own ? !!s.own : s.configured || s.keyUnreadable,
    keyUnreadable: own ? !!s.own?.keyUnreadable : s.keyUnreadable,
    application: application ? { active: application.active, redirectOk: application.redirectOk } : null,
    error: (own ? s.own?.error : s.error) ?? null,
    consents: consentsWith(s.sessions, which, userId).map((x) => ({ bank: x.aspsp, daysLeft: x.daysLeft })),
    https: s.redirectUrl.startsWith("https://"),
  };
}
