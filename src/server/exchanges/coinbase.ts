/*
 * Coinbase, en lecture seule : les comptes de l'appli (`/v2/accounts`), avec une clé de la plateforme développeur
 * (CDP), Ed25519 ou ECDSA. Chaque requête porte un jeton signé qui ne vaut que pour elle, deux minutes. La clé est
 * d'abord interrogée sur ses droits : une clé qui peut vendre ou transférer est refusée.
 *
 * Une page de la documentation de Coinbase dit encore qu'Ed25519 n'ouvre pas les comptes de l'appli. Essayé sur un vrai
 * compte le 25/12/2026 : elle les ouvre, et c'est ce que son portail propose d'office.
 */

import { createPrivateKey, createPublicKey, randomBytes, sign, type KeyObject } from "node:crypto";
import { amountOf, sumBySymbol } from "../../lib/crypto-exchanges.ts";
import { tk } from "../../lib/i18n.ts";
import { ExchangeError, answered, assetCount, list, obj, request, text, type Credentials, type ExchangeReading, type Http } from "./http.ts";

const HOST = "api.coinbase.com";
const ACCOUNTS = "/v2/accounts";
const PERMISSIONS = "/api/v3/brokerage/key_permissions";
const RATES = "/v2/exchange-rates";
const b64 = (value: Buffer | string) => Buffer.from(value).toString("base64url");

/** En-tête d'une clé privée Ed25519 au format PKCS#8 (RFC 8410) ; sa graine de 32 octets la suit. */
const PKCS8_ED25519 = Buffer.from("302e020100300506032b657004220420", "hex");

/** Clé Ed25519 : 64 octets en base64, la graine puis la clé publique — qui dit si la graine a été collée sans faute. */
function ed25519Key(secret: string): KeyObject {
  const raw = Buffer.from(secret, "base64");
  const key = createPrivateKey({ key: Buffer.concat([PKCS8_ED25519, raw.subarray(0, 32)]), format: "der", type: "pkcs8" });
  if (!createPublicKey(key).export({ format: "der", type: "spki" }).subarray(-32).equals(raw.subarray(32))) throw new Error("clé publique différente");
  return key;
}

/**
 * Clé privée telle que Coinbase la donne : Ed25519 en base64 (ce que son portail propose d'office), ou ECDSA dans un
 * texte PEM — les sauts de ligne y sont des « \n » en toutes lettres quand on le prend dans le fichier téléchargé.
 */
export function coinbaseKey(secret: string): KeyObject {
  let key: KeyObject;
  try {
    key = secret.includes("-----BEGIN") ? createPrivateKey(secret.trim().replace(/\\n/g, "\n")) : ed25519Key(secret);
  } catch {
    throw new ExchangeError(tk("Coinbase : clé secrète illisible, colle-la en entier"), true);
  }
  if (key.asymmetricKeyType !== "ec" && key.asymmetricKeyType !== "ed25519") throw new ExchangeError(tk("Coinbase : ce type de clé n'est pas pris en charge, crée une clé Ed25519 ou ECDSA"), true);
  return key;
}

/** Jeton d'une requête : signé par la clé, il nomme la méthode et le chemin (sans paramètres) et vaut deux minutes. */
export function coinbaseJwt(keyName: string, key: KeyObject, method: string, path: string, now = Date.now(), nonce = randomBytes(16).toString("hex")): string {
  const nbf = Math.floor(now / 1000);
  const ed25519 = key.asymmetricKeyType === "ed25519";
  const header = { alg: ed25519 ? "EdDSA" : "ES256", kid: keyName, nonce, typ: "JWT" };
  const payload = { sub: keyName, iss: "cdp", nbf, exp: nbf + 120, uri: `${method} ${HOST}${path}` };
  const data = `${b64(JSON.stringify(header))}.${b64(JSON.stringify(payload))}`;
  return `${data}.${b64(ed25519 ? sign(null, Buffer.from(data), key) : sign("sha256", Buffer.from(data), { key, dsaEncoding: "ieee-p1363" }))}`;
}

export async function readCoinbase(creds: Credentials, http: Http = request): Promise<ExchangeReading> {
  const key = coinbaseKey(creds.secret ?? "");
  const name = creds.key.trim();
  const get = async (path: string, query = "") => {
    const res = await http(`https://${HOST}${path}${query}`, { headers: { Authorization: `Bearer ${coinbaseJwt(name, key, "GET", path)}` } });
    if (res.status === 200) return obj(res.body);
    const refused = res.status === 401 || res.status === 403;
    const reason = text(list(obj(res.body).errors)[0]?.message) || text(obj(res.body).message);
    // Un refus sans raison (« Unauthorized », en texte) : une clé fausse, ou une adresse IP qu'elle n'autorise pas.
    if (refused && !reason) throw new ExchangeError(tk("Coinbase : HTTP {code} ; si la clé est limitée à des adresses IP, celle de Pécule doit en faire partie"), true, { code: res.status });
    throw answered("Coinbase", reason, res.status, refused);
  };

  // Les droits de la clé d'abord : « Read », ou rien. Si Coinbase ne les donne pas, la lecture continue.
  const rights = await get(PERMISSIONS).catch(() => null);
  if (rights && (rights.can_trade === true || rights.can_transfer === true)) throw new ExchangeError(tk("Coinbase : cette clé peut faire plus que lire (vendre ou transférer), crée une clé avec le seul droit « Read »"), true);

  const rows: { symbol: string | null; quantity: number }[] = [];
  let query = "?limit=100";
  for (let page = 0; page < 50; page++) {
    const body = await get(ACCOUNTS, query);
    for (const a of list(body.data)) rows.push({ symbol: (text(obj(a.balance).currency) || text(obj(a.currency).code)).toUpperCase() || null, quantity: amountOf(obj(a.balance).amount) });
    // La page suivante est donnée par Coinbase : on n'en suit que les paramètres, jamais une autre adresse.
    const next = text(obj(body.pagination).next_uri);
    if (!next.startsWith(`${ACCOUNTS}?`)) break;
    query = next.slice(ACCOUNTS.length);
  }
  const balances = sumBySymbol(rows);

  // Cours publics : combien d'unités de chaque actif pour un euro.
  const pricesEur = new Map<string, number>();
  if (balances.length)
    await http(`https://${HOST}${RATES}?currency=EUR`)
      .then((res) => {
        for (const [symbol, rate] of Object.entries(obj(obj(obj(res.body).data).rates))) if (amountOf(rate)) pricesEur.set(symbol.toUpperCase(), 1 / amountOf(rate));
      })
      .catch(() => undefined);
  return { balances, pricesEur, unread: [], note: assetCount(balances.length) };
}
