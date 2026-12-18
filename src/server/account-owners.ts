import { exec, one } from "./db.ts";
import { ActionError } from "./actions.ts";
import { accountHousehold } from "./household.ts";
import { listMembers } from "./members.ts";
import { snapshotWealth } from "./wealth.ts";
import { t } from "../lib/i18n.ts";
import { ownerChoices, ownerLabel } from "../lib/labels.ts";

/*
 * Le titulaire d'un compte (`accounts.owner`) : le compte commun, le prénom d'une personne du foyer, « professionnel »
 * ou « autres » (src/lib/labels.ts). La banque ne le dit pas : Pécule le déduit de l'intitulé à l'arrivée du compte
 * (`classifyAccount`), le foyer le choisit en créant un compte (`createManualAccount`, la relecture d'un import) et
 * le corrige ici — c'est lui qui dit dans quel patrimoine un compte pèse
 * (`accountShare`) et ce que garde la vue « Moi » d'un membre (`userAccountsSql`). Tout se lit à la demande : changer
 * le titulaire ne récrit rien d'autre que le compte, et l'instantané du jour du patrimoine de chacun.
 */

/** Les titulaires qu'un compte peut recevoir dans ce foyer. */
export const allowedOwners = async (): Promise<string[]> => ownerChoices(await accountHousehold());

/** Les mêmes, pour un champ à choix de la relecture d'un import : le code, et son libellé. */
export const ownerOptions = async (): Promise<{ value: string; label: string }[]> => (await allowedOwners()).map((o) => ({ value: o, label: ownerLabel(o) }));

/**
 * Le patrimoine du jour de chaque membre, refait : un compte qui change de titulaire change la part de plusieurs
 * membres à la fois — un bien ou un crédit dont la répartition entre les membres change, aussi
 * (src/server/member-shares.ts). Sans gravité s'il échoue — la tâche horaire le refait (`refreshWealth`).
 */
export async function snapshotMembers() {
  for (const m of await listMembers()) await snapshotWealth(m.id).catch((e) => console.error("[patrimoine] instantané de chaque membre", e));
}

/**
 * Donne un titulaire à un compte. Commun au foyer, comme le nom affiché : tout membre le règle. Un titulaire qui
 * n'est pas du foyer est refusé ; celui que le compte porte déjà ne change rien — même s'il n'est plus proposé (le
 * prénom d'un membre retiré).
 */
export async function setAccountOwner(id: string, owner: string): Promise<{ changed: boolean }> {
  const account = await one<{ owner: string }>("SELECT owner FROM accounts WHERE id = ?", [id]);
  if (!account) throw new ActionError(404, t("Compte introuvable"));
  if (account.owner === owner) return { changed: false };
  if (!(await allowedOwners()).includes(owner)) throw new ActionError(400, t("Titulaire inconnu."));
  await exec("UPDATE accounts SET owner = ? WHERE id = ?", [owner, id]);
  await snapshotMembers();
  return { changed: true };
}

/** Tous les comptes d'un titulaire passent à un autre : ceux d'un membre qui quitte le foyer. Rend leur nombre. */
export async function moveAccounts(from: string, to: string): Promise<number> {
  if (from === to) return 0;
  return (await exec("UPDATE accounts SET owner = ? WHERE owner = ?", [to, from])).affectedRows;
}
