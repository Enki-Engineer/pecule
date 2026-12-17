import { useState } from "react";
import { Link } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { HardDriveDownload, UserMinus } from "lucide-react";
import { toast } from "sonner";
import { api, type Account } from "../api.ts";
import { useBackupNow, type BackupInfo } from "../backups.ts";
import { cn } from "../cn.ts";
import { useDesktop } from "../desktop.ts";
import { timeAgo } from "../format.ts";
import { ask } from "./Ask.tsx";
import { Sheet, SheetActions, sheetCancel } from "./ui.tsx";
import { t, tn } from "../../lib/i18n.ts";
import { ownerKey, ownerLabel } from "../../lib/labels.ts";
import { accountsFate, accountsNote, backupAge, removalBySheet, removalConfirm, removalFacts, removalQuestion, type RemovalPreview } from "../../lib/member-removal.ts";

/**
 * Réglages → Membres : l'administrateur retire un autre membre du foyer. Un membre qui n'a rien dans Pécule part
 * d'une question ; les autres par une fiche, qui dit ce qui est supprimé et ce qui reste d'après ce que le serveur
 * sait de ce membre — de ce qu'il garde en privé, une seule chose : s'il y en a —, fait choisir à qui vont ses
 * comptes bancaires, et propose d'écrire une sauvegarde avant un geste qui ne se défait pas.
 */
export function RemoveMember({ member }: { member: { id: number; name: string } }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<RemovalPreview | null>(null);

  /** Le retrait lui-même, une fois confirmé. `accountsTo` : le titulaire que reçoivent ses comptes, nul pour son prénom. */
  async function remove(p: RemovalPreview, accountsTo: string | null) {
    setBusy(true);
    try {
      await api(`/household/members/${member.id}${accountsTo ? `?comptes=${encodeURIComponent(accountsTo)}` : ""}`, { method: "DELETE" });
      toast.success(t("{nom} ne fait plus partie du foyer", { nom: p.member.name }));
    } catch (e) {
      // Un refus dit souvent que la liste date : le membre a déjà été retiré depuis un autre appareil.
      toast.error(e instanceof Error ? e.message : t("Action impossible"));
    } finally {
      setPreview(null);
      setBusy(false);
      // Un geste rare, qui touche large : la liste des membres, les accords avec les banques, ce qui tenait à ses biens.
      await qc.invalidateQueries();
    }
  }

  async function start() {
    setBusy(true);
    try {
      const p = await api<RemovalPreview>(`/household/members/${member.id}/removal`);
      if (removalBySheet(p)) return setPreview(p);
      if (await ask(removalQuestion(p), { action: t("Retirer du foyer"), danger: true })) await remove(p, null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Action impossible"));
      await qc.invalidateQueries();
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" onClick={start} disabled={busy} className="press flex items-center gap-1.5 text-sm font-medium text-muted disabled:opacity-50">
        <UserMinus size={15} /> {t("Retirer du foyer…")}
      </button>
      {preview && <RemovalSheet preview={preview} busy={busy} onClose={() => setPreview(null)} onRemove={(to) => remove(preview, to)} />}
    </>
  );
}

/** L'instant de la dernière sauvegarde de toute sorte ; un serveur d'avant `latest` dit au moins les siennes. */
const latestOf = (info: BackupInfo): number | null => info.latest ?? (Math.max(info.last?.at ?? 0, info.state.ok ? Date.parse(info.state.ok.at) : 0) || null);

const SECTION = "font-semibold text-ink";
const LINES = "mt-1.5 list-disc space-y-1 pl-5 text-muted";

function RemovalSheet({ preview, busy, onClose, onRemove }: { preview: RemovalPreview; busy: boolean; onClose: () => void; onRemove: (accountsTo: string | null) => void }) {
  const desktop = useDesktop();
  const nom = preview.member.name;
  // « » : ses comptes restent à son prénom — ce que fait un retrait à qui l'on ne dit rien.
  const [to, setTo] = useState("");
  // Rien n'est supprimé d'un membre qui n'a rien : la sauvegarde ne se propose pas, et rien n'est lu pour elle.
  const backup = useBackupNow(!preview.fresh);
  const accounts = useQuery({ queryKey: ["accounts"], queryFn: () => api<{ accounts: Account[] }>("/accounts"), enabled: preview.accounts > 0 });
  const names = (accounts.data?.accounts ?? []).filter((a) => a.owner === ownerKey(nom)).map((a) => a.display_name ?? a.name);
  const facts = removalFacts(preview);
  const latest = backup.info ? latestOf(backup.info) : null;

  async function askToRemove() {
    const age = preview.fresh || !backup.info ? null : backupAge(latest, Date.now());
    if (await ask(removalConfirm(preview, age), { action: t("Retirer du foyer"), danger: true })) onRemove(to || null);
  }

  return (
    <Sheet open onClose={onClose} title={t("Retirer {nom} du foyer", { nom })} wrapTitle>
      <div className="space-y-5 text-sm" data-removal>
        <p className="text-[15px] leading-relaxed">{facts.intro}</p>

        {facts.gone.length > 0 && (
          <section data-removal="supprime">
            <h3 className={SECTION}>{t("Ce qui est supprimé")}</h3>
            <ul className={LINES}>
              {facts.gone.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>
        )}

        {facts.kept.length > 0 && (
          <section data-removal="reste">
            <h3 className={SECTION}>{t("Ce qui reste")}</h3>
            <ul className={LINES}>
              {facts.kept.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>
        )}

        {preview.accounts > 0 && (
          <section data-removal="comptes">
            <h3 className={SECTION}>{tn("Son compte bancaire", "Ses {n} comptes bancaires", preview.accounts, { n: preview.accounts })}</h3>
            <p className="mt-1.5 text-muted">
              {tn("Il reste dans Pécule, avec ses opérations. Choisis à qui il est.", "Ils restent dans Pécule, avec leurs opérations. Choisis à qui ils sont.", preview.accounts)}
            </p>
            {/* Leurs noms, quand la liste des comptes dit bien les mêmes : l'administrateur les voit déjà, ils sont au foyer. */}
            {names.length === preview.accounts && (
              <p className="mt-1 font-medium text-ink" data-removal="noms">
                {names.join(" · ")}
              </p>
            )}
            <select value={to} onChange={(e) => setTo(e.target.value)} aria-label={t("Titulaire")} className="mt-2 w-full rounded-lg border border-line bg-card px-3 py-2 text-[16px] md:text-sm">
              <option value="">{t("Au prénom de {nom}, comme aujourd'hui", { nom })}</option>
              {preview.holders.map((h) => (
                <option key={h.owner} value={h.owner}>
                  {ownerLabel(h.owner)}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-xs leading-relaxed text-muted" data-removal="effet">
              {accountsNote(preview.accounts, accountsFate(to || null, preview.holders), { member: nom, holder: to ? ownerLabel(to) : undefined })}
            </p>
          </section>
        )}

        {!preview.fresh && (
          <section data-removal="sauvegarde" className="rounded-xl bg-card p-3.5 ring-1 ring-line">
            <h3 className={SECTION}>{t("Une sauvegarde d'abord ?")}</h3>
            <p className="mt-1.5 text-muted">{t("Ce geste ne se défait pas : seule une sauvegarde faite avant permet de revenir en arrière.")}</p>
            {backup.info && (
              <p className="mt-1.5 text-muted" data-removal="derniere">
                {backup.ended === "ok"
                  ? t("Sauvegarde écrite à l'instant.")
                  : latest
                    ? t("Dernière sauvegarde : {quand}.", { quand: timeAgo(new Date(latest).toISOString()) })
                    : t("Aucune sauvegarde n'a encore été écrite.")}
              </p>
            )}
            <button
              type="button"
              onClick={backup.run}
              disabled={backup.busy || !backup.info}
              className={cn("press mt-3 inline-flex items-center gap-2 rounded-xl border border-line bg-bg px-3 py-2 text-sm font-medium text-ink", (backup.busy || !backup.info) && "opacity-60")}
            >
              <HardDriveDownload size={16} />
              {backup.busy ? t("Sauvegarde en cours…") : t("Écrire une sauvegarde maintenant")}
            </button>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              {desktop ? t("Pécule l'écrit sur cet ordinateur, avec les autres :") : t("Pécule l'écrit sur le serveur, avec les autres :")}{" "}
              <Link to="/reglages/sauvegardes" className="font-medium text-accent">
                {t("Réglages → Sauvegardes")}
              </Link>
              .
            </p>
          </section>
        )}
      </div>
      <SheetActions>
        <button type="button" onClick={onClose} className={sheetCancel}>
          {t("Annuler")}
        </button>
        <button type="button" onClick={askToRemove} disabled={busy} data-removal="retirer" className="press rounded-xl bg-card py-3.5 font-semibold text-neg ring-1 ring-line disabled:opacity-40">
          {t("Retirer du foyer…")}
        </button>
      </SheetActions>
    </Sheet>
  );
}
