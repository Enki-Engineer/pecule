import { exec, one } from "./db.ts";
import { runReal } from "./demo-context.ts";
import { env, sealingSecret } from "./env.ts";
import { createSealer } from "./secret.ts";

/*
 * Clés des services facultatifs (quantités crypto par CoinStats, cours par CoinGecko), réglables dans l'appli :
 * gardées chiffrées dans `app_kv` (vraie base, jamais celle de la démo), avec pour valeur de départ la variable
 * de l'hébergement du même nom. Comme pour le fournisseur d'IA : ce qui est enregistré dans les réglages prime,
 * retirer la valeur rend la main à l'hébergement. Lues en mémoire (le code les demande sans attendre).
 *
 * Une clé posée par l'hébergement ne s'efface pas depuis l'appli : elle se débranche (`switchService`). Pécule ne
 * s'en sert plus, la variable reste où elle est, et rebrancher la reprend telle quelle. Finta, qui n'a de clé que
 * par l'hébergement, se débranche de même.
 */

export const SERVICES = ["coinstats", "coingecko"] as const;
export type Service = (typeof SERVICES)[number];
export type KeySource = "reglages" | "hebergement" | null;
/** Ce qui se débranche : les services à clé, et Finta. */
export const SWITCHES = ["finta", ...SERVICES] as const;
export type Switch = (typeof SWITCHES)[number];

const KEY = "services:keys";
/** Connecteurs débranchés : la liste de leurs noms (rien de secret, donc à part des clés). */
const OFF = "services:off";
const REFRESH_MS = 60_000;
const sealer = createSealer(sealingSecret);
const defaults: Record<Service, string | undefined> = { coinstats: env.COINSTATS_API_KEY, coingecko: env.COINGECKO_DEMO_KEY };
const hosted = (name: Switch) => Boolean(name === "finta" ? env.FINTA_API_KEY : defaults[name]);

let stored: Partial<Record<Service, string>> = {};
let off = new Set<Switch>();
let loadedAt = 0;
let refreshing: Promise<void> | null = null;

const parsed = (value: string | undefined): unknown => {
  try {
    return value ? JSON.parse(value) : null;
  } catch {
    return null;
  }
};

export async function loadServiceKeys() {
  const [keys, cut] = await runReal(() => Promise.all([one<{ value: string }>("SELECT value FROM app_kv WHERE `key` = ?", [KEY]), one<{ value: string }>("SELECT value FROM app_kv WHERE `key` = ?", [OFF])]));
  const found = parsed(keys?.value);
  stored = found && typeof found === "object" ? (found as Partial<Record<Service, string>>) : {};
  const names = parsed(cut?.value);
  off = new Set(SWITCHES.filter((name) => Array.isArray(names) && names.includes(name)));
  loadedAt = Date.now();
}

function fresh() {
  if (Date.now() - loadedAt > REFRESH_MS && !refreshing) {
    loadedAt = Date.now();
    refreshing = loadServiceKeys()
      .catch((e) => console.error("[services] clés illisibles", e))
      .finally(() => {
        refreshing = null;
      });
  }
}

/** La clé de l'hébergement est-elle débranchée ? Sans clé posée par l'hébergement, il n'y a rien à débrancher. */
export function switchedOff(name: Switch): boolean {
  fresh();
  return hosted(name) && off.has(name);
}

/** Finta n'est lu que si l'hébergement donne sa clé (variable FINTA_API_KEY) et que le foyer ne l'a pas débranché. */
export const fintaEnabled = () => !!env.FINTA_API_KEY && !switchedOff("finta");
/** État de Finta pour l'écran : `off`, débranché dans l'appli alors que l'hébergement donne sa clé. */
export const fintaStatus = () => ({ enabled: fintaEnabled(), off: switchedOff("finta") });

/** Clé d'un service : celle des réglages, sinon celle de l'hébergement si elle n'est pas débranchée, sinon null (service éteint). */
export function serviceKey(service: Service): string | null {
  fresh();
  const sealed = stored[service];
  return (sealed ? sealer.open(sealed) : null) ?? (switchedOff(service) ? null : defaults[service]) ?? null;
}

/** État d'une clé, sans jamais la rendre. `off` : la clé de l'hébergement est débranchée, et aucune autre n'est enregistrée ici. */
export function serviceKeyStatus(service: Service): { keySet: boolean; source: KeySource; unreadable: boolean; off: boolean } {
  fresh();
  const sealed = stored[service];
  const opened = sealed ? sealer.open(sealed) : null;
  const fromHost = !switchedOff(service) && Boolean(defaults[service]);
  return { keySet: Boolean(opened) || fromHost, source: opened ? "reglages" : fromHost ? "hebergement" : null, unreadable: Boolean(sealed) && !opened, off: !opened && switchedOff(service) };
}

/** Enregistre la clé d'un service (chaîne vide : la retire des réglages). */
export async function saveServiceKey(service: Service, key: string) {
  await loadServiceKeys();
  const next = { ...stored };
  if (key.trim()) next[service] = sealer.seal(key.trim());
  else delete next[service];
  await runReal(() => exec("INSERT INTO app_kv (`key`, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [KEY, JSON.stringify(next)]));
  stored = next;
}

/**
 * Débranche (`on` faux) ou rebranche la clé qu'un connecteur tient de l'hébergement. Rend faux s'il n'y a rien à
 * débrancher : aucune clé n'est posée par l'hébergement pour lui.
 */
export async function switchService(name: Switch, on: boolean): Promise<boolean> {
  if (!on && !hosted(name)) return false;
  await loadServiceKeys();
  const next = new Set(off);
  if (on) next.delete(name);
  else next.add(name);
  await runReal(() => exec("INSERT INTO app_kv (`key`, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [OFF, JSON.stringify([...next])]));
  off = next;
  return true;
}
