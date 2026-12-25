import { generateKeyPairSync } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { de } from "../i18n/de.ts";
import { en } from "../i18n/en.ts";
import { es } from "../i18n/es.ts";
import { it as italian } from "../i18n/it.ts";
import { registerDict, setLangResolver, type Lang } from "../lib/i18n.ts";
import { saidOf } from "../lib/said.ts";
import { readBitcoinAddress, readBitcoinXpub } from "./chains/bitcoin.ts";
import { readCardano } from "./chains/cardano.ts";
import { readEvmAddress } from "./chains/evm.ts";
import { readMultiversxWallet } from "./chains/multiversx-wallet.ts";
import { readSolanaAddress } from "./chains/solana.ts";
import { readBinance } from "./exchanges/binance.ts";
import { readBitfinex } from "./exchanges/bitfinex.ts";
import { readBitget } from "./exchanges/bitget.ts";
import { readBitpanda } from "./exchanges/bitpanda.ts";
import { readBitvavo } from "./exchanges/bitvavo.ts";
import { readBybit } from "./exchanges/bybit.ts";
import { readCoinbase } from "./exchanges/coinbase.ts";
import { readCryptocom } from "./exchanges/cryptocom.ts";
import { ExchangeError, request, type Credentials, type ExchangeReading, type Http } from "./exchanges/http.ts";
import { readKraken } from "./exchanges/kraken.ts";
import { readKucoin } from "./exchanges/kucoin.ts";
import { readOkx } from "./exchanges/okx.ts";

/* Ce qu'un exchange ou une blockchain refuse se lit dans la langue du membre, et se garde en français au journal. */

registerDict("en", en);
registerDict("de", de);
registerDict("it", italian);
registerDict("es", es);
let lang: Lang = "fr";
setLangResolver(() => lang);
afterEach(() => {
  lang = "fr";
});

/** Une clé d'essai tirée à chaque passage, telle que Coinbase la donne. */
const coinbaseSecret = () => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  return Buffer.concat([privateKey.export({ format: "der", type: "pkcs8" }).subarray(-32), publicKey.export({ format: "der", type: "spki" }).subarray(-32)]).toString("base64");
};
const creds: Credentials = { key: "ma-cle", secret: "Y2xlLWQtZXNzYWk=", passphrase: "ma-phrase" };
const answers =
  (status: number, body: unknown): Http =>
  async () => ({ status, body });
const failure = (run: Promise<unknown>): Promise<unknown> =>
  run.then(
    () => null,
    (e: unknown) => e,
  );

type Reader = (creds: Credentials, http: Http) => Promise<ExchangeReading>;
type Case = { reader: Reader; creds?: Credentials; status?: number; body?: unknown; refused?: boolean; french: string; english: string };
const CASES: Record<string, Case> = {
  "Binance, une clé qui peut écrire": {
    reader: readBinance,
    body: { enableWithdrawals: true },
    french: "Binance : cette clé peut faire plus que lire (trading, transferts ou retraits), crée une clé limitée à la lecture",
    english: "Binance: this key can do more than read",
  },
  "Binance, un pays où il ne répond pas": { reader: readBinance, status: 451, refused: false, french: "Binance ne répond pas aux serveurs du pays où Pécule est hébergé", english: "Binance doesn't answer servers in the country" },
  "Binance, sans clé secrète": { reader: readBinance, creds: { key: "ma-cle" }, french: "Binance : clé secrète manquante", english: "Binance: secret key missing" },
  "Kraken, sans clé privée": { reader: readKraken, creds: { key: "ma-cle" }, french: "Kraken : clé privée manquante", english: "Kraken: private key missing" },
  "Bitpanda, une clé qui peut écrire": { reader: readBitpanda, body: { data: { attributes: { scopes: ["Write"] }, scopes: ["Write"] } }, french: "Bitpanda : cette clé peut faire plus que lire", english: "Bitpanda: this key can do more than read" },
  "Bitvavo, sans clé secrète": { reader: readBitvavo, creds: { key: "ma-cle" }, french: "Bitvavo : clé secrète manquante", english: "Bitvavo: secret key missing" },
  "Bybit, une clé qui peut écrire": { reader: readBybit, body: { retCode: 0, result: { readOnly: 0 } }, french: "Bybit : cette clé peut faire plus que lire, crée une clé « Read-Only »", english: "Bybit: this key can do more than read" },
  "Bitfinex, une clé qui sert ailleurs": { reader: readBitfinex, status: 500, body: ["error", 10114, "nonce: small"], french: "Bitfinex : cette clé sert aussi à un autre programme", english: "Bitfinex: this key is also used by another program" },
  "Bitfinex, une clé qui peut écrire": { reader: readBitfinex, body: [["withdraw", 1, 1]], french: "Bitfinex : cette clé peut écrire (ordres, retraits ou transferts)", english: "Bitfinex: this key can write" },
  "OKX, sans phrase de passe": { reader: readOkx, creds: { key: "ma-cle", secret: "x" }, french: "OKX : il manque la clé secrète ou la phrase de passe", english: "OKX: the secret key or the passphrase is missing" },
  "KuCoin, sans phrase de passe": { reader: readKucoin, creds: { key: "ma-cle", secret: "x" }, french: "KuCoin : il manque la clé secrète ou la phrase de passe", english: "KuCoin: the secret key or the passphrase is missing" },
  "Bitget, sans phrase de passe": { reader: readBitget, creds: { key: "ma-cle", secret: "x" }, french: "Bitget : il manque la clé secrète ou la phrase de passe", english: "Bitget: the secret key or the passphrase is missing" },
  "Crypto.com, sans clé secrète": { reader: readCryptocom, creds: { key: "ma-cle" }, french: "Crypto.com Exchange : clé secrète manquante", english: "Crypto.com Exchange: secret key missing" },
  "Coinbase, une clé illisible": { reader: readCoinbase, creds: { key: "organizations/a/apiKeys/b", secret: "pas une clé" }, french: "Coinbase : clé secrète illisible, colle-la en entier", english: "Coinbase: unreadable secret key, paste it in full" },
  "Coinbase, une adresse IP refusée": {
    reader: readCoinbase,
    creds: { key: "organizations/a/apiKeys/b", secret: coinbaseSecret() },
    status: 401,
    body: null,
    french: "Coinbase : HTTP 401 ; si la clé est limitée à des adresses IP, celle de Pécule doit en faire partie",
    english: "Coinbase: HTTP 401",
  },
};

describe("un refus d'exchange", () => {
  it.each(Object.entries(CASES))("%s : dit dans chaque langue, gardé en français", async (_name, c) => {
    for (const l of ["en", "de", "it", "es"] as const) {
      lang = l;
      const e = await failure(c.reader(c.creds ?? creds, answers(c.status ?? 200, c.body ?? {})));
      expect(e).toBeInstanceOf(ExchangeError);
      expect((e as ExchangeError).refused).toBe(c.refused ?? true);
      expect((e as Error).message).toContain(c.french);
      const shown = saidOf(e);
      expect(shown).not.toContain("{");
      expect(shown).not.toContain(c.french.split(" : ")[1] ?? c.french);
      if (l === "en") expect(shown).toContain(c.english);
    }
  });

  it("cite tel quel ce que l'exchange a répondu, et son code à défaut", async () => {
    lang = "en";
    const each: [Reader, unknown, string][] = [
      [readBinance, { code: -2015, msg: "Invalid API-key, IP, or permissions for action." }, "Binance: Invalid API-key, IP, or permissions for action."],
      [readKraken, { error: ["EAPI:Invalid key"] }, "Kraken: EAPI:Invalid key"],
      [readBitvavo, { errorCode: 301, error: "API Key must be of length 64." }, "Bitvavo: API Key must be of length 64."],
      [readBybit, { retCode: 10004, retMsg: "Error sign" }, "Bybit: Error sign"],
      [readOkx, { code: "50111", msg: "Invalid OK-ACCESS-KEY" }, "OKX: Invalid OK-ACCESS-KEY"],
      [readKucoin, { code: "400003", msg: "KC-API-KEY not exists" }, "KuCoin: KC-API-KEY not exists"],
      [readBitget, { code: "40037", msg: "Apikey does not exist" }, "Bitget: Apikey does not exist"],
      [readCryptocom, { code: 40101, message: "Authentication failure" }, "Crypto.com Exchange: Authentication failure"],
      [readBitfinex, ["error", 10100, "apikey: invalid"], "Bitfinex: apikey: invalid"],
      [readBitpanda, { errors: [{ title: "Credentials/Access token wrong" }] }, "Bitpanda: Credentials/Access token wrong"],
    ];
    for (const [reader, body, shown] of each) expect(saidOf(await failure(reader(creds, answers(401, body))))).toBe(shown);
    expect(saidOf(await failure(readKucoin(creds, answers(503, null))))).toBe("KuCoin: HTTP 503");
  });

  it("n'emporte jamais la clé, dans aucune langue", async () => {
    const mine = { key: "cle-tres-reconnaissable", secret: Buffer.from("secret-tres-reconnaissable").toString("base64"), passphrase: "phrase-tres-reconnaissable" };
    for (const l of ["fr", "en", "de", "it", "es"] as const) {
      lang = l;
      for (const reader of [readBinance, readKraken, readBitvavo, readBybit, readOkx, readKucoin, readBitget, readCryptocom, readBitfinex, readBitpanda, readCoinbase]) {
        const e = await failure(reader(mine, answers(401, {})));
        for (const text of [saidOf(e), (e as Error).message, JSON.stringify((e as ExchangeError).said)]) expect(text).not.toMatch(/reconnaissable|c2VjcmV0/);
      }
    }
  });
});

describe("un exchange injoignable", () => {
  afterEach(() => void vi.unstubAllGlobals());
  it("se dit par son nom d'hôte seul : l'adresse d'une demande signée porte sa signature", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("fetch failed")));
    lang = "en";
    const e = await failure(request("https://api.exchange.test/v1/compte?horodatage=12&signature=tres-reconnaissable"));
    expect(saidOf(e)).toBe("api.exchange.test isn't answering (TypeError)");
    expect((e as Error).message).toBe("api.exchange.test ne répond pas (TypeError)");
    expect((e as ExchangeError).refused).toBe(false);
  });
});

describe("la note d'une lecture", () => {
  it("compte les actifs dans la langue du membre", async () => {
    const kucoin = answers(200, { code: "200000", data: [{ currency: "BTC", balance: "1" }, { currency: "ETH", balance: "2" }] });
    expect((await readKucoin(creds, kucoin)).note).toBe("2 actifs");
    lang = "en";
    expect((await readKucoin(creds, kucoin)).note).toBe("2 assets");
    lang = "de";
    expect((await readKucoin(creds, kucoin)).note).not.toContain("actif");
  });
});

describe("une adresse de blockchain", () => {
  const never = () => Promise.reject(new Error("rien n'est demandé"));
  const wrong: [string, () => Promise<unknown>][] = [
    ["Adresse Bitcoin invalide", () => readBitcoinAddress("bc1faux", never)],
    ["Clé publique étendue invalide", () => readBitcoinXpub("xpubfaux", never)],
    ["Adresse Ethereum invalide", () => readEvmAddress("0xfaux", never, never)],
    ["Adresse Solana invalide", () => readSolanaAddress("faux", never)],
    ["Adresse Cardano invalide", () => readCardano("addr1faux", never)],
    ["Adresse MultiversX invalide", () => readMultiversxWallet("erd1faux", 1, never)],
  ];
  it.each(wrong)("« %s » se dit dans chaque langue", async (french, run) => {
    for (const l of ["en", "de", "it", "es"] as const) {
      lang = l;
      const e = await failure(run());
      expect((e as Error).message).toContain(french);
      expect(saidOf(e)).not.toContain(french);
    }
  });
});
