import { q } from "./db.ts";
import { runReal } from "./demo-context.ts";
import { sealingSecret } from "./env.ts";
import { createSealer } from "./secret.ts";
import { BANK_SETTING, isSealed, reconnectFor, SEALED_SETTINGS, SERVICES_SETTING, unreadableSettings, type ReconnectItem, type Unreadable } from "../lib/reconnect.ts";

/*
 * Ce que cette installation garde de clés qu'elle ne sait pas ouvrir (`src/lib/reconnect.ts`) : lu dans la base à
 * chaque demande, sans rien retenir — une clé redonnée, un compte retiré, et la liste raccourcit d'elle-même.
 */
const { open } = createSealer(sealingSecret);

/** Toutes les clés illisibles de l'installation : réglages du foyer, clé de banque de chaque membre, comptes crypto. */
export async function unreadableKeys(): Promise<Unreadable[]> {
  const keys = [BANK_SETTING, SERVICES_SETTING, ...Object.keys(SEALED_SETTINGS)];
  const [rows, sources] = await runReal(() =>
    Promise.all([
      q<{ key: string; value: string }>("SELECT `key`, value FROM app_kv WHERE `key` IN (?)", [keys]),
      q<{ owner_user_id: number; name: string; secret: string }>("SELECT owner_user_id, name, secret FROM crypto_sources WHERE secret IS NOT NULL AND secret <> '' ORDER BY name"),
    ]),
  );
  const settings: Record<string, unknown> = {};
  for (const r of rows) {
    try {
      settings[r.key] = JSON.parse(r.value);
    } catch {
      // Réglage illisible en lui-même : rien à en dire ici, son écran le dira.
    }
  }
  const crypto = sources.filter((s) => isSealed(s.secret) && open(s.secret) === null).map((s): Unreadable => ({ kind: "crypto", owner: s.owner_user_id, name: s.name }));
  return [...unreadableSettings(settings, open), ...crypto];
}

/** Ce que ce membre a à reconnecter. */
export const toReconnect = async (member: { id: number; admin: boolean }): Promise<ReconnectItem[]> => reconnectFor(await unreadableKeys(), member);
