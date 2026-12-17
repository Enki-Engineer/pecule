import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool, withLock } from "./db.ts";
import { ActionError } from "./actions.ts";
import { logAudit } from "./journal.ts";
import { MEMBERS_LOCK } from "./members.ts";
import { t } from "../lib/i18n.ts";
import { handOverRefusal } from "../lib/member-role.ts";

/*
 * Passer le rôle d'administrateur à un autre membre (règles pures : src/lib/member-role.ts). L'administrateur seul,
 * depuis sa session, à l'écran — ni un jeton d'administration, ni l'assistant, ni le serveur MCP n'ont ce geste.
 *
 * Le rôle se lit à chaque demande (`loadUser`, `requireAdmin`) : il n'y a rien d'autre à déplacer que lui. Les deux
 * lignes changent d'une pièce — le foyer n'est jamais sans administrateur, ni avec deux par ce geste —, et les jetons
 * d'administration de celui qui le passe sont révoqués : ils ne vaudraient plus rien sans le rôle, et se
 * réveilleraient s'il lui était rendu. Ce que Pécule range « chez l'administrateur » sans qu'il l'ait choisi ne suit
 * pas le rôle : les portefeuilles CoinStats restent au membre qui les porte (`ownerId`, src/server/crypto.ts).
 */

type Row = RowDataPacket & { id: number; name: string; role: string };

/**
 * Passe le rôle de `actor` au membre `id`. Sous le verrou des membres, dans une transaction qui tient les deux
 * lignes : celui qui passe le rôle doit encore le porter à cet instant (deux écrans ouverts, le rôle déjà passé
 * depuis l'autre), et celui qui le reçoit doit avoir de quoi entrer.
 */
export async function handOverAdmin(actor: { id: number }, id: number): Promise<{ name: string; tokens: number }> {
  const done = await withLock(MEMBERS_LOCK, async () => {
    const conn: PoolConnection = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [rows] = await conn.query<Row[]>("SELECT id, name, role FROM users WHERE id IN (?, ?) FOR UPDATE", [actor.id, id]);
      const target = rows.find((r) => r.id === id);
      const me = rows.find((r) => r.id === actor.id);
      if (!target) throw new ActionError(404, t("Utilisateur introuvable"));
      const [access] = await conn.query<RowDataPacket[]>("SELECT (EXISTS (SELECT 1 FROM passkeys WHERE user_id = ?) OR EXISTS (SELECT 1 FROM passwords WHERE user_id = ?)) AS x", [id, id]);
      const why = handOverRefusal(actor, { id: target.id, role: target.role, enrolled: !!access[0]?.x });
      if (why === "soi") throw new ActionError(400, t("Tu portes déjà le rôle d'administrateur."));
      if (me?.role !== "admin") throw new ActionError(403, t("Réservé à l'administrateur de Pécule"));
      if (why === "deja") throw new ActionError(400, t("{nom} est déjà administrateur.", { nom: target.name }));
      if (why === "sans-acces") throw new ActionError(400, t("{nom} n'a encore aucun moyen de se connecter : le rôle ne se passe qu'à un membre qui peut entrer.", { nom: target.name }));
      await conn.query("UPDATE users SET role = CASE id WHEN ? THEN 'admin' ELSE 'membre' END WHERE id IN (?, ?)", [id, id, actor.id]);
      const [revoked] = await conn.query<ResultSetHeader>("UPDATE api_tokens SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND scope = 'admin' AND revoked_at IS NULL", [actor.id]);
      await conn.commit();
      return { name: target.name, tokens: revoked.affectedRows };
    } catch (e) {
      await conn.rollback().catch(() => {});
      throw e;
    } finally {
      conn.release();
    }
  });
  if (!done) throw new ActionError(409, t("Un autre changement des membres est en cours : réessaie dans un instant."));
  await logAudit("rôle d'administrateur passé", done.name);
  return done;
}
