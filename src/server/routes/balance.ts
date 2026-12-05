import { Router } from "express";
import { z } from "zod";
import { ActionError } from "../actions.ts";
import { balanceForecast, cardsWithAccounts, saveBalanceRule, upcomingStatement } from "../balance.ts";
import { memberHolds } from "../holds.ts";
import { t as tr } from "../../lib/i18n.ts";
import { MAX_BALANCE_DAYS } from "../../lib/balance.ts";

/** Solde bas : la règle du membre et la prévision de ses comptes. Sous /api. */
export const balanceApi = Router();

balanceApi.get("/balance-alert", async (req, res) => {
  res.json(await balanceForecast(req.user!.id));
});

const patch = z.object({
  enabled: z.boolean().optional(),
  threshold: z.number().min(-10_000_000).max(10_000_000).optional(),
  days: z.number().int().min(1).max(MAX_BALANCE_DAYS).optional(),
  accounts: z.record(z.string().max(64), z.object({ watch: z.boolean().optional(), threshold: z.number().min(-10_000_000).max(10_000_000).nullable().optional() })).optional(),
});

balanceApi.put("/balance-alert", async (req, res) => {
  const body = patch.parse(req.body);
  // Seuls les comptes que le membre voit se règlent : un identifiant inconnu n'entre pas dans sa règle.
  const known = new Set((await balanceForecast(req.user!.id, 0)).accounts.map((a) => a.id));
  const accounts = body.accounts ? Object.fromEntries(Object.entries(body.accounts).filter(([id]) => known.has(id))) : undefined;
  await saveBalanceRule(req.user!.id, { ...body, accounts });
  res.json(await balanceForecast(req.user!.id));
});

/**
 * Cartes à débit différé du membre et leur encours, chacune avec le compte qui sera prélevé (accueil, tableau de bord,
 * opérations). Lu dans la base : ouvert en démo, à la différence des routes de la connexion bancaire.
 */
balanceApi.get("/cards", async (req, res) => {
  res.json({ cards: await cardsWithAccounts(req.user!.id) });
});

/** Le prochain relevé d'une carte : ce qu'il prélèvera, quand, sur quel compte, et ses achats en attente par catégorie. */
balanceApi.get("/cards/:id/upcoming", async (req, res) => {
  const statement = await upcomingStatement(req.user!.id, String(req.params.id));
  if (!statement) throw new ActionError(404, tr("Carte introuvable"));
  res.json(statement);
});

/**
 * Autorisations en cours des comptes et des cartes du membre : les paiements que la banque a autorisés sans les avoir
 * encore écrits (achats par carte du jour). Lu dans la base, comme les cartes : ouvert en démo.
 */
balanceApi.get("/holds", async (req, res) => {
  res.json({ holds: await memberHolds(req.user!.id) });
});
