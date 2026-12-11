import { householdDay, householdTimeZone, money, moneySymbol } from "./region.ts";
import { withUnit } from "../lib/currencies.ts";
import { randomBytes, createHash } from "node:crypto";
import { Router } from "express";
import { exec, one } from "./db.ts";
import { env } from "./env.ts";
import { agenda } from "./agenda.ts";
import { userAccountsSql } from "./actions.ts";
import { expectedOperations } from "./flows.ts";
import { memberLang, runInLang } from "./lang.ts";
import { locale, t } from "../lib/i18n.ts";
import { expectedDate, expectedMonths, expectedUid, feedExpected, feedText, withoutInstallments, type FeedEvent } from "../lib/ical.ts";
import { FORECAST_MONTHS } from "../lib/periods.ts";

/*
 * L'échéancier dans un agenda (Calendrier d'Apple, Google Agenda, Outlook…) : abonnement par un lien privé
 * /ical/<jeton>.ics. Le jeton (portée « ical », empreinte seule en base, un seul actif par membre, révocable)
 * n'ouvre que ce calendrier : tâches, jalons, mensualités, fins de crédit, garanties, documents qui expirent,
 * calendrier fiscal — de 30 jours en arrière à 18 mois devant. Si le membre l'a voulu, il porte aussi ce qui est
 * attendu sur ses comptes (prélèvements, virements, revenus du mois en cours et des trois suivants), tel que le
 * calendrier du mois le montre. Le texte lui-même, et ses règles : src/lib/ical.ts.
 */

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export async function createCalendarToken(userId: number): Promise<string> {
  const token = `cal_${randomBytes(24).toString("base64url")}`;
  await exec("INSERT INTO api_tokens (user_id, name, token_hash, scope) VALUES (?, ?, ?, 'ical')", [userId, "Calendrier", sha256(token)]);
  return token;
}

/* ---------- Le choix du membre ---------- */

const choiceKey = (userId: number) => `ical:${Number(userId)}`;

/** Ce que le membre a choisi pour son agenda (app_kv, « ical:<membre> ») ; `null` tant qu'il n'a rien choisi. */
async function calendarChoice(userId: number): Promise<boolean | null> {
  const row = await one<{ value: string }>("SELECT value FROM app_kv WHERE `key` = ?", [choiceKey(userId)]);
  if (!row) return null;
  try {
    const v = JSON.parse(row.value) as { expected?: unknown } | null;
    return typeof v?.expected === "boolean" ? v.expected : null;
  } catch {
    return null;
  }
}

/** Allume ou coupe « ce qui est attendu sur tes comptes » dans l'agenda du membre : vaut dès la lecture suivante. */
export async function setCalendarExpected(userId: number, expected: boolean) {
  await exec("INSERT INTO app_kv (`key`, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [choiceKey(userId), JSON.stringify({ expected })]);
}

const activeLink = (userId: number) =>
  one<{ created_at: string; last_used_at: string | null }>("SELECT created_at, last_used_at FROM api_tokens WHERE user_id = ? AND scope = 'ical' AND revoked_at IS NULL ORDER BY id DESC LIMIT 1", [userId]);

/** L'abonnement du membre : son lien actif (jamais le lien lui-même, montré une fois à sa création) et ce que son agenda reçoit. */
export async function calendarLink(userId: number) {
  const [link, choice] = await Promise.all([activeLink(userId), calendarChoice(userId)]);
  return { link: link ?? null, expected: feedExpected(choice, !!link) };
}

/**
 * Écrit le choix tel qu'il vaut à cet instant, s'il ne l'est pas encore : avant de créer un lien ou de le couper, ce
 * que l'agenda reçoit ne doit pas changer du seul fait que le lien change.
 */
export async function settleCalendarChoice(userId: number) {
  const [link, choice] = await Promise.all([activeLink(userId), calendarChoice(userId)]);
  if (choice == null) await setCalendarExpected(userId, feedExpected(null, !!link));
}

export const icalRouter = Router();

icalRouter.get("/ical/:file", async (req, res) => {
  const m = /^(cal_[A-Za-z0-9_-]{20,})\.ics$/.exec(String(req.params.file));
  if (!m) return res.status(404).end();
  const tok = await one<{ id: number; user_id: number }>("SELECT id, user_id FROM api_tokens WHERE token_hash = ? AND scope = 'ical' AND revoked_at IS NULL", [sha256(m[1])]);
  if (!tok) return res.status(404).end();
  await exec("UPDATE api_tokens SET last_used_at = UTC_TIMESTAMP() WHERE id = ?", [tok.id]);
  // L'appli d'agenda n'a ni session ni en-tête de langue : le calendrier sort dans la langue du membre à qui appartient le jeton.
  const body = await runInLang(await memberLang(tok.user_id), () => calendar(tok.user_id));
  res.set({ "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "private, max-age=900", "X-Robots-Tag": "noindex" }).send(body);
});

/** Texte du calendrier d'un membre ; à appeler dans sa langue (titres des échéances, nom du calendrier, format des montants). */
async function calendar(userId: number): Promise<string> {
  const now = new Date();
  const day = householdDay(now);
  const from = new Date(now.getTime() - 30 * 86_400_000).toISOString().slice(0, 10);
  const to = new Date(now.getTime() + 548 * 86_400_000).toISOString().slice(0, 10);
  // La prochaine mensualité se cherche à partir d'aujourd'hui, pas du début de la période : c'est elle qui a un rappel.
  const items = (await agenda(userId, from, to, { nextFrom: day })).filter((e) => e.date);
  const base = env.APP_URL?.replace(/\/$/, "") ?? "";

  const events: FeedEvent[] = items.map((e) => ({
    uid: e.key,
    date: e.date!,
    title: `${e.kind === "tache" ? (e.status === "fait" ? "✓ " : "☐ ") : ""}${e.title}${e.amount != null ? ` (${withUnit(Math.abs(e.amount).toLocaleString(locale(), { maximumFractionDigits: 2 }), "", moneySymbol())})` : ""}`,
    description: [e.notes, e.link ? `${base}${e.link}` : null].filter(Boolean).join("\n") || undefined,
    url: e.link ? `${base}${e.link}` : undefined,
    category: e.domain,
    // Rappel la veille à 9 h pour les tâches et les échéances (les jalons restent discrets).
    alarm: e.kind !== "jalon" && e.status !== "fait" ? e.title : undefined,
  }));

  if ((await calendarLink(userId)).expected) {
    // Par les comptes du membre, comme le calendrier du mois : un compte qu'il masque ne dit rien à son agenda.
    const expected = await expectedOperations(userAccountsSql(userId), expectedMonths(day.slice(0, 7), FORECAST_MONTHS));
    const installments = items.filter((e) => e.source === "pret" && e.kind === "echeance").map((e) => ({ date: e.date!, amount: e.amount }));
    const url = `${base}/mois?onglet=calendrier`;
    const note = t("D'après ce qui revient chaque mois sur tes comptes : le jour et le montant sont ceux d'habitude.");
    const lines = withoutInstallments(expected, installments)
      .map((x) => ({ ...x, date: expectedDate(x.month, x.day) }))
      // Un attendu dont le jour est passé n'est plus montré par le calendrier du mois non plus.
      .filter((x) => x.date >= day)
      .sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
    for (const x of lines)
      events.push({
        uid: expectedUid(x),
        date: x.date,
        title: `${t("Attendu · {nom}", { nom: x.name })} (${x.amount > 0 ? "+" : ""}${money(x.amount)})`,
        description: `${note}\n${url}`,
        url,
        category: "attendu",
      });
  }

  return feedText({ name: t("Pécule — échéancier"), timeZone: householdTimeZone(), stamp: now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z") }, events);
}
