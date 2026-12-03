import { Router, type Request } from "express";
import { z } from "zod";
import { ActionError, userAccountsSql } from "../actions.ts";
import { attention, attentionPrefs, hiddenLines, hideAttention, saveAttentionPrefs, showAttention, type Member } from "../attention.ts";
import { householdDay } from "../region.ts";
import { ATTENTION_INFO, ATTENTION_KINDS, MAX_LATER_DAYS, STALE_DAYS, keyKind, laterDay, type AttentionPrefs, type StaleDays } from "../../lib/attention.ts";
import { t as tr } from "../../lib/i18n.ts";

/**
 * « À traiter » : ce que Pécule signale au membre, et ce qu'il en règle pour lui seul — un genre de ligne coupé,
 * une ligne remise à plus tard ou mise de côté, l'âge à partir duquel une valeur date. Sous /api.
 */
export const attentionApi = Router();

const memberOf = (req: Request): Member => ({ id: req.user!.id, admin: !!req.user!.admin });
const scopeOf = (req: Request): "foyer" | "moi" => (req.get("x-perimetre") === "moi" ? "moi" : "foyer");
const userAccounts = (req: Request) => userAccountsSql(req.user!.id, scopeOf(req));

attentionApi.get("/attention", async (req, res) => {
  res.json(await attention(memberOf(req), userAccounts(req)));
});

/** Les réglages tels que l'écran les montre : genres coupés, âge d'une valeur, lignes mises de côté avec leur nom. */
const shown = async (req: Request, prefs: AttentionPrefs) => ({ off: prefs.off, staleDays: prefs.staleDays, hidden: await hiddenLines(memberOf(req), userAccounts(req), prefs) });

attentionApi.get("/attention/prefs", async (req, res) => {
  res.json(await shown(req, await attentionPrefs(req.user!.id)));
});

const patch = z.object({
  kinds: z.partialRecord(z.enum(ATTENTION_KINDS), z.boolean()).optional(),
  staleDays: z
    .number()
    .refine((n): n is StaleDays => STALE_DAYS.includes(n as StaleDays))
    .optional(),
});

attentionApi.put("/attention/prefs", async (req, res) => {
  const body = patch.parse(req.body);
  // Un genre réservé à l'administrateur ne se règle que par lui : un autre membre n'en voit ni la ligne ni l'interrupteur.
  const kinds = Object.fromEntries(Object.entries(body.kinds ?? {}).filter(([k]) => !ATTENTION_INFO[k as keyof typeof ATTENTION_INFO].admin || req.user!.admin));
  res.json(await shown(req, await saveAttentionPrefs(req.user!.id, { kinds, staleDays: body.staleDays as StaleDays | undefined })));
});

const hide = z.object({ key: z.string().max(100), days: z.number().int().min(1).max(MAX_LATER_DAYS).nullable() });

/**
 * Met une ligne de côté : `days` — dans combien de jours elle revient, comptés du jour du foyer —, ou `null` pour ne
 * plus la signaler. Rend la liste qui reste, et le jour du retour.
 */
attentionApi.post("/attention/hidden", async (req, res) => {
  const body = hide.parse(req.body);
  const kind = keyKind(body.key);
  if (!kind || (ATTENTION_INFO[kind].admin && !req.user!.admin)) throw new ActionError(400, tr("Ligne inconnue"));
  const until = body.days === null ? null : laterDay(householdDay(), body.days);
  await hideAttention(req.user!.id, body.key, until);
  res.json({ ...(await attention(memberOf(req), userAccounts(req))), until });
});

/** Signale de nouveau une ligne mise de côté (ou rallume un genre coupé). */
attentionApi.delete("/attention/hidden/:key", async (req, res) => {
  const key = String(req.params.key);
  if (!keyKind(key)) throw new ActionError(400, tr("Ligne inconnue"));
  res.json(await shown(req, await showAttention(req.user!.id, key)));
});
