import { nameFromBankHeadlines, nameFromBankLabels } from "./bank-labels.ts";
import { fileCardStatements } from "./card-statements.ts";
import { exec } from "./db.ts";
import { refreshDebitNames } from "./debits.ts";
import { syncEnableBanking, type EbSyncResult } from "./enable-banking.ts";
import { fintaEnabled, markCardDuplicates, syncFromFinta } from "./finta.ts";
import { matchInvoices } from "./invoices.ts";
import { repairLabels } from "./label-repair.ts";
import { fillPurchaseDates } from "./stat-dates.ts";

/*
 * Synchronisation bancaire, toutes sources confondues : Finta s'il est configuré, Enable Banking s'il a des
 * accords, puis ce qui suit toute arrivée d'opérations (doublons de cartes, noms des prélèvements, factures).
 * Aucune source n'est obligatoire : sans aucune, il n'y a simplement rien à lire.
 */

export type BankSyncResult = { runId: number | null; seen: number; inserted: number; auto: number };

/** Après toute arrivée d'opérations, quelle qu'en soit la source. */
export async function afterBankSync(): Promise<void> {
  // D'abord les libellés : un faux nom retiré, la ligne de change d'un achat en devise remplacée par le marchand que
  // nomme le libellé de la banque. Tout ce qui suit — jour d'achat, noms, factures — lit le libellé réparé.
  await repairLabels().catch((e) => console.error("[libellés] réparation", e));
  // Jour d'achat des opérations de carte, lu dans le libellé quand la source ne l'a pas donné.
  await fillPurchaseDates().catch((e) => console.error("[jour d'achat]", e));
  await markCardDuplicates();
  // Le relevé d'une carte à débit différé dont les achats sont là : un mouvement entre comptes, pas une dépense de plus.
  await fileCardStatements().catch((e) => console.error("[relevés de carte]", e));
  // Prélèvements SEPA : noms et catégories d'après les engagements du Budget.
  await refreshDebitNames().catch((e) => console.error("[prélèvements] noms", e));
  // Puis les noms appris des libellés de la banque (salaire, énergie, loyer… de même forme).
  await nameFromBankLabels().catch((e) => console.error("[libellés de la banque] noms", e));
  // Enfin les créanciers encore inconnus : le nom écrit dans l'intitulé du libellé de la banque.
  await nameFromBankHeadlines().catch((e) => console.error("[libellés de la banque] intitulés", e));
  // Les nouvelles opérations peuvent enfin correspondre à des factures déjà reçues.
  await matchInvoices();
}

/** Lecture d'Enable Banking, notée dans le journal des synchronisations comme les autres. */
async function runEnableBanking(source: string, force: boolean): Promise<EbSyncResult | null> {
  const result = await syncEnableBanking({ force });
  if (!result) return null;
  await exec("INSERT INTO sync_runs (source, status, finished_at, tx_seen, tx_new, error) VALUES (?, ?, UTC_TIMESTAMP(), ?, ?, ?)", [
    // Une reprise des seuls comptes restés en échec se distingue d'une lecture complète.
    (result.partial ? "eb:reprise" : `eb:${source}`).slice(0, 16),
    result.errors.length ? "error" : "ok",
    result.seen,
    result.inserted + result.attached,
    result.errors.length ? result.errors.join(" ; ").slice(0, 2000) : null,
  ]);
  return result;
}

/**
 * Lit toutes les sources bancaires. `source` : auto (planificateur), cron, manuel, assistant. Une lecture à la
 * demande d'un membre force Enable Banking (sinon limité à une lecture toutes les 6 heures).
 * Renvoie null si une synchronisation est déjà en cours et que rien n'a pu être lu.
 */
export async function syncBanks(source: string): Promise<BankSyncResult | null> {
  // Une source en panne n'empêche pas de lire l'autre : l'échec de Finta, déjà noté au journal des synchronisations
  // et au suivi technique, n'arrête plus la lecture de la banque. Il n'est rendu à l'appelant que si rien n'a été lu.
  let fintaFailure: unknown = null;
  const finta = fintaEnabled()
    ? await syncFromFinta(source).catch((e) => {
        fintaFailure = e ?? new Error("Finta en échec");
        return null;
      })
    : null;
  const eb = await runEnableBanking(source, source === "manuel" || source === "assistant").catch((e) => {
    console.error("[Enable Banking] échec", e);
    return null;
  });
  if (fintaFailure && !eb) throw fintaFailure;
  if (fintaFailure) console.error("[Finta] échec, la banque a été lue par Enable Banking", fintaFailure);
  if (!finta && !eb) return fintaEnabled() ? null : { runId: null, seen: 0, inserted: 0, auto: 0 };
  await afterBankSync();
  return { runId: finta?.runId ?? null, seen: (finta?.seen ?? 0) + (eb?.seen ?? 0), inserted: (finta?.inserted ?? 0) + (eb ? eb.inserted + eb.attached : 0), auto: finta?.auto ?? 0 };
}

/** Lecture d'Enable Banking seule, tout de suite (bouton « Lire maintenant », retour d'un accord). */
export async function readEnableBankingNow(source = "manuel"): Promise<EbSyncResult | null> {
  const result = await runEnableBanking(source, true);
  if (result) await afterBankSync();
  return result;
}
