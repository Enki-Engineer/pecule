import { useId, useState } from "react";
import { Link } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronDown } from "lucide-react";
import { api, useMe } from "../api.ts";
import { cn } from "../cn.ts";
import { Card } from "./ui.tsx";
import { Section } from "./SettingsSection.tsx";
import { AI_PROVIDER_INFO, type AiProvider } from "../../lib/ai-providers.ts";
import { locale, t } from "../../lib/i18n.ts";
import { VOICE_OFF, VOICE_SERVICE_INFO, VOICE_SERVICE_SPEC, type VoiceService, type VoiceSetupStatus, type VoiceStatus } from "../../lib/voice-services.ts";
import { ask } from "./Ask.tsx";

/** `provider` : le fournisseur d'IA qui répond — nommé pour dire qui réfléchit, et proposé s'il sait aussi écouter et parler. */
type Status = VoiceStatus & { provider: AiProvider };
type Test = { ok: boolean; error?: string; heard?: string; voice?: string; ms: number };
type Catalogue = { stt: string[]; tts: string[] };
export const VOICE_QUERY = ["ai-voice"];

/**
 * Service vocal (toute la famille) : qui écoute et qui parle dans le mode vocal de l'assistant. Ce n'est pas le
 * fournisseur d'IA — lui réfléchit — mais un service à part, choisi ici par son nom : changer de fournisseur d'IA
 * ne déplace jamais la voix.
 */
export function VoiceServiceSettings() {
  const status = useQuery({ queryKey: VOICE_QUERY, queryFn: () => api<Status>("/ai/voice") });
  const [open, setOpen] = useState<VoiceService | null>(null);
  const admin = useMe().data?.user?.admin === true;
  const data = status.data;
  const serving = data?.services.find((s) => s.active);
  const thinker = data ? (AI_PROVIDER_INFO[data.provider]?.label ?? data.provider) : "";
  // Le fournisseur d'IA sait aussi écouter et parler, et personne n'écoute encore : il est proposé, jamais pris d'office.
  // Par la clé qu'ils partagent, pas par leur nom : un serveur de voix « compatible OpenAI » n'est pas le serveur de modèles du même nom.
  // Pas après un arrêt voulu : on ne repropose pas ce qui vient d'être coupé.
  const suggested = data && !data.enabled && data.choice !== VOICE_OFF ? data.services.find((s) => s.keyFrom === data.provider && s.ready) : undefined;

  return (
    <Section id="service-vocal" title={t("Service vocal")}>
      {data && (
        <p className="mb-2 px-1 text-xs text-muted">
          {t("Dans le mode vocal, trois rôles se partagent le travail : écouter ta question, y réfléchir, dire la réponse. Réfléchir revient à ton fournisseur d'IA ({fournisseur}) ; écouter et parler reviennent au service vocal, réglé ici.", { fournisseur: thinker })}
        </p>
      )}
      {data && (
        <Card className="divide-y divide-line">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
            <p role="status" className="min-w-0 flex-1 basis-56 text-[13px] text-ink">
              {serving?.ready
                ? t("Aujourd'hui, {service} écoute et parle.", { service: VOICE_SERVICE_INFO[serving.id].label })
                : serving
                  ? t("{service} est choisi, mais il lui manque un réglage : le mode vocal est coupé.", { service: VOICE_SERVICE_INFO[serving.id].label })
                  : suggested
                    ? t("Personne n'écoute ni ne parle : le mode vocal est coupé. {fournisseur}, ton fournisseur d'IA, sait aussi le faire.", { fournisseur: thinker })
                    : t("Personne n'écoute ni ne parle : le mode vocal est coupé. Choisis un service ci-dessous.")}
            </p>
            {admin && suggested && open !== suggested.id && (
              <button type="button" onClick={() => setOpen(suggested.id)} className="press shrink-0 rounded-xl bg-bg px-3 py-2 text-[13px] font-semibold text-accent">
                {t("Voir {nom}", { nom: VOICE_SERVICE_INFO[suggested.id].label })}
              </button>
            )}
          </div>
          {data.services.map((s) => (
            <ServiceRow key={s.id} s={s} open={admin && open === s.id} onToggle={() => admin && setOpen(open === s.id ? null : s.id)} />
          ))}
        </Card>
      )}
      {status.error && <Card className="px-4 py-3 text-sm text-neg">{status.error instanceof Error ? status.error.message : t("Réglage indisponible")}</Card>}
      {!admin && data && <p className="mt-2 px-1 text-xs text-muted">{t("Seul l'administrateur du foyer peut changer ces réglages.")}</p>}
      <p className="mt-2 px-1 text-xs text-muted">
        {t("Réglage commun à toute la famille. Le service vocal reçoit ce que tu dis au micro et le texte des réponses à lire ; rien n'est gardé par Pécule, ni l'enregistrement ni le son. Un service est essayé avant d'être choisi ou modifié : il dit une phrase, puis la réécoute. Changer de fournisseur d'IA ne change pas de service vocal. La voix elle-même se choisit sur chaque appareil, dans Réglages → Assistant.")}
      </p>
    </Section>
  );
}

function ServiceRow({ s, open, onToggle }: { s: VoiceSetupStatus; open: boolean; onToggle: () => void }) {
  const info = VOICE_SERVICE_INFO[s.id];
  return (
    <div>
      <button type="button" onClick={onToggle} aria-expanded={open} className="press flex w-full items-center gap-3 px-4 py-3 text-left">
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-medium">{info.label}</span>
          <span className="block truncate text-xs text-muted">{s.ready ? [s.stt, s.tts].filter(Boolean).join(" · ") : info.hint}</span>
        </span>
        <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-semibold", s.active ? "bg-accent-soft text-accent" : s.ready ? "bg-pos/10 text-pos" : "bg-line/60 text-muted")}>
          {s.active ? (s.ready ? t("Utilisé##fournisseur") : t("Choisi, incomplet")) : s.ready ? t("Prêt##fournisseur") : t("À configurer")}
        </span>
        <ChevronDown size={16} className={cn("shrink-0 text-muted transition-transform", open && "rotate-180")} />
      </button>
      {open && <ServiceForm key={[s.stt, s.tts, s.voices.join(","), s.url, s.keySet, s.active].join("|")} s={s} />}
    </div>
  );
}

const INPUT = "mt-1 w-full rounded-md bg-bg px-3 py-2 text-[16px] ring-1 ring-line outline-none placeholder:text-muted/70 max-md:focus:ring-2 max-md:focus:ring-accent md:text-[14px]";

function ServiceForm({ s }: { s: VoiceSetupStatus }) {
  const info = VOICE_SERVICE_INFO[s.id];
  const spec = VOICE_SERVICE_SPEC[s.id];
  const qc = useQueryClient();
  const id = useId();
  const [stt, setStt] = useState(s.stt);
  const [tts, setTts] = useState(s.tts);
  const [voices, setVoices] = useState(s.voices.join(", "));
  const [url, setUrl] = useState(s.url ?? "");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState<"save" | "test" | "use" | "stop" | "forget" | null>(null);
  const [error, setError] = useState("");
  const [heard, setHeard] = useState<Test | null>(null);
  // Le catalogue public d'OpenRouter propose ses modèles de transcription et de lecture à la saisie.
  const catalogue = useQuery({ queryKey: ["ai-voice-catalogue", s.id], queryFn: () => api<Catalogue>(`/ai/voice/catalogue?service=${s.id}`), enabled: spec.lists === true && s.id === "openrouter", staleTime: 3600_000, retry: false }).data;

  // Seul ce qui a changé part : une valeur de départ n'est pas recopiée dans les réglages.
  const changes = {
    ...(stt.trim() !== s.stt ? { stt: stt.trim() } : {}),
    ...(spec.tts !== null && tts.trim() !== s.tts ? { tts: tts.trim() } : {}),
    ...(voices.trim() !== s.voices.join(", ") ? { voices: voices.trim() } : {}),
    ...(spec.own && url.trim() !== (s.url ?? "") ? { url: url.trim() } : {}),
    ...(spec.own && key.trim() ? { key: key.trim() } : {}),
  };
  const dirty = Object.keys(changes).length > 0;

  async function put(what: "save" | "use" | "stop" | "forget", body: Record<string, unknown>, done: string) {
    setBusy(what);
    setError("");
    setHeard(null);
    try {
      qc.setQueryData(VOICE_QUERY, await api<Status>("/ai/voice", { method: "PUT", json: { service: s.id, ...body } }));
      // Chaque appareil relit si le mode vocal est possible, et avec quelles voix.
      void qc.invalidateQueries({ queryKey: ["voice-status"] });
      void qc.invalidateQueries({ queryKey: ["connections"] });
      setKey("");
      toast.success(done);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Réglage non enregistré"));
    } finally {
      setBusy(null);
    }
  }

  async function test() {
    setBusy("test");
    setError("");
    setHeard(null);
    try {
      const r = await api<Test>("/ai/voice/test", { method: "POST", json: { service: s.id, ...changes } });
      if (r.ok) setHeard(r);
      else setError(r.error ?? t("L'essai a échoué"));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Essai impossible"));
    } finally {
      setBusy(null);
    }
  }

  async function use() {
    if (!(await ask(t("Confier le mode vocal à « {nom} » ? Ce que tu dis au micro et le texte des réponses à lire lui seront envoyés.", { nom: info.label })))) return;
    void put("use", { ...changes, choice: s.id }, t("{nom} écoute et parle maintenant", { nom: info.label }));
  }

  /** Couper le mode vocal : plus rien ne part, chez personne — aucun autre service ne prend la suite de lui-même. */
  async function stop() {
    if (!(await ask(t("Couper le mode vocal ? Plus rien ne sera envoyé à « {nom} », et personne n'écoutera ni ne parlera tant qu'un service n'est pas choisi.", { nom: info.label }), { danger: true }))) return;
    void put("stop", { choice: VOICE_OFF }, t("Le mode vocal est coupé"));
  }

  async function forget() {
    if (!(await ask(t("Retirer la clé enregistrée pour ce serveur de voix ?"), { action: t("Retirer"), danger: true }))) return;
    void put("forget", { key: "" }, t("Clé retirée"));
  }

  const from = s.keyFrom ? AI_PROVIDER_INFO[s.keyFrom].label : "";

  return (
    <form
      className="space-y-3 px-4 pb-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (dirty && !busy) void put("save", changes, t("Enregistré"));
      }}
    >
      {s.ready && <p className="text-xs text-muted">{info.hint}.</p>}
      {/* La clé d'un service en ligne ne se saisit qu'à un endroit : sa fiche d'« Intelligence artificielle ». */}
      {s.keyFrom && (
        <p className={cn("text-[13px]", s.missing === "cle" || s.missing === "ressource" ? "text-warn" : "text-muted")}>
          {s.missing === "ressource"
            ? t("Il lui faut une ressource Microsoft Foundry : son nom et sa clé se saisissent dans « Intelligence artificielle ».")
            : s.keySet
              ? t("Clé : celle de la fiche « {nom} » d'« Intelligence artificielle ».", { nom: from })
              : t("Il lui faut une clé : elle se saisit dans la fiche « {nom} » d'« Intelligence artificielle ».", { nom: from })}{" "}
          <Link to="/reglages/ia?c=ia" className="font-medium text-accent">
            {t("Ouvrir « Intelligence artificielle »")}
          </Link>
        </p>
      )}
      {spec.own && (
        <>
          <label htmlFor={`${id}-url`} className="block text-[13px] font-medium">
            {t("Adresse")}
            <input id={`${id}-url`} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="http://localhost:8000/v1" autoComplete="off" autoCapitalize="none" spellCheck={false} inputMode="url" className={INPUT} />
            <span className="mt-1 block text-xs font-normal text-muted">{t("Adresse de base, « /v1 » compris : Pécule y ajoute « /audio/transcriptions » et « /audio/speech ». En http, seulement sur la machine ou le réseau local.")}</span>
          </label>
          <label htmlFor={`${id}-key`} className="block text-[13px] font-medium">
            {t("Clé d'accès (facultative)")}
            <input id={`${id}-key`} type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={s.keySet ? "••••••••••••" : t("Aucune, le plus souvent")} autoComplete="off" className={INPUT} />
            <span className={cn("mt-1 block text-xs font-normal", s.keyUnreadable ? "text-warn" : "text-muted")}>
              {s.keyUnreadable ? t("La clé enregistrée n'est plus lisible : ressaisis-la.") : s.keySet ? t("Une clé est enregistrée. Laisse vide pour la garder.") : t("Aucune clé : un serveur installé chez toi n'en demande pas, le plus souvent.")}
            </span>
          </label>
        </>
      )}
      <label htmlFor={`${id}-stt`} className="block text-[13px] font-medium">
        {info.stt.label}
        <input id={`${id}-stt`} value={stt} onChange={(e) => setStt(e.target.value)} list={`${id}-stts`} placeholder={spec.stt} autoComplete="off" autoCapitalize="none" spellCheck={false} className={INPUT} />
        <datalist id={`${id}-stts`}>
          {(catalogue?.stt ?? []).map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
        <span className="mt-1 block text-xs font-normal text-muted">{info.stt.hint}</span>
      </label>
      {info.tts && (
        <label htmlFor={`${id}-tts`} className="block text-[13px] font-medium">
          {info.tts.label}
          <input id={`${id}-tts`} value={tts} onChange={(e) => setTts(e.target.value)} list={`${id}-ttss`} placeholder={spec.tts ?? ""} autoComplete="off" autoCapitalize="none" spellCheck={false} className={INPUT} />
          <datalist id={`${id}-ttss`}>
            {(catalogue?.tts ?? []).map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
          <span className="mt-1 block text-xs font-normal text-muted">{info.tts.hint}</span>
        </label>
      )}
      {info.tts && (
        <label htmlFor={`${id}-voices`} className="block text-[13px] font-medium">
          {spec.own ? t("Voix##liste") : t("Voix (facultatif)")}
          <input id={`${id}-voices`} value={voices} onChange={(e) => setVoices(e.target.value)} placeholder={spec.own ? "ff_siwis, af_heart" : ""} autoComplete="off" autoCapitalize="none" spellCheck={false} className={INPUT} />
          <span className="mt-1 block text-xs font-normal text-muted">
            {spec.own
              ? t("Les voix de ton serveur, telles qu'il les nomme, séparées par des virgules : la première est prise d'office, les autres se choisissent sur chaque appareil.")
              : t("Laisse vide pour proposer les voix du service dans la langue de chacun. Sinon, celles que tu écris ici, séparées par des virgules.")}
          </span>
        </label>
      )}
      {error && (
        <p role="alert" className="text-sm text-neg">
          {error}
        </p>
      )}
      {heard && (
        <p role="status" className="text-sm text-ink">
          {t("{nom} écoute et parle ({duree} s). Voix : {voix}. Il a réentendu : « {texte} »", {
            nom: info.label,
            duree: (heard.ms / 1000).toLocaleString(locale(), { maximumFractionDigits: 1 }),
            voix: heard.voice ?? "",
            texte: heard.heard ?? "",
          })}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={!dirty || !!busy} className="press rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
          {busy === "save" ? (s.active ? t("Essai puis enregistrement…") : t("Enregistrement…")) : t("Enregistrer")}
        </button>
        <button type="button" onClick={() => void test()} disabled={!!busy} className="press rounded-xl bg-bg px-4 py-2.5 text-sm font-semibold text-accent disabled:opacity-50">
          {busy === "test" ? t("Essai…") : t("Tester")}
        </button>
        {s.active ? (
          <button type="button" onClick={stop} disabled={!!busy} className="press rounded-xl bg-bg px-4 py-2.5 text-sm font-semibold text-ink disabled:opacity-50">
            {t("Ne plus l'utiliser")}
          </button>
        ) : (
          <button type="button" onClick={use} disabled={!!busy} className="press rounded-xl bg-bg px-4 py-2.5 text-sm font-semibold text-accent disabled:opacity-50">
            {busy === "use" ? t("Essai…") : t("Utiliser ce service")}
          </button>
        )}
        {spec.own && (s.keySet || s.keyUnreadable) ? (
          <button type="button" onClick={forget} disabled={!!busy} className="press rounded-xl px-3 py-2.5 text-sm font-medium text-neg disabled:opacity-50">
            {t("Retirer la clé")}
          </button>
        ) : null}
      </div>
    </form>
  );
}
