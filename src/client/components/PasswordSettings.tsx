import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "../api.ts";
import { blockText, keyOnlyText, pageBlock, useAccess, usePasskeyReach } from "../access.ts";
import { NewPassword } from "./AccessForms.tsx";
import { t } from "../../lib/i18n.ts";
import { ask } from "./Ask.tsx";
import { Card } from "./ui.tsx";
import { SettingRow, Switch } from "./SettingsSection.tsx";

/*
 * Réglages → Mon accès : le mot de passe du membre connecté (en choisir un, le changer, le retirer), et le
 * réglage de l'administrateur qui exige la clé d'accès de tous. La clé d'accès reste proposée d'abord ; le mot de
 * passe sert là où elle ne peut pas se créer, ou si le membre le préfère.
 */

const refresh = (qc: ReturnType<typeof useQueryClient>) => Promise.all([qc.invalidateQueries({ queryKey: ["access"] }), qc.invalidateQueries({ queryKey: ["users"] })]);
const say = (e: unknown) => toast.error(e instanceof Error ? e.message : t("Action impossible"));

/** Sur la ligne du membre connecté : son mot de passe, et ce qui manque à son accès. */
export function PasswordSettings({ name }: { name: string }) {
  const qc = useQueryClient();
  const access = useAccess().data;
  const keyOnly = usePasskeyReach(access) === "cle-de-securite";
  const [editing, setEditing] = useState(false);
  if (!access) return null;
  const block = pageBlock(access);
  const unprotected = !access.passkeys && !access.hasPassword;

  async function remove() {
    if (!(await ask(t("Retirer ton mot de passe ? Tu te connecteras avec ta clé d'accès."), { action: t("Retirer"), danger: true }))) return;
    try {
      await api("/auth/password", { method: "DELETE" });
      await refresh(qc);
      toast.success(t("Mot de passe retiré"));
    } catch (e) {
      say(e);
    }
  }

  return (
    <div className="mt-2 space-y-2 text-sm">
      {unprotected && (
        <div className="text-warn">
          {access.desktop
            ? t("Ton accès n'est pas protégé : sans mot de passe, Pécule s'ouvre sur cet ordinateur sans rien demander.")
            : access.password
              ? t("Ton accès n'est pas protégé : crée une clé d'accès avec « {bouton} », ou choisis un mot de passe. Sans eux, tu ne reviendras sur un autre appareil que par un lien donné sur le serveur.", { bouton: t("Ajouter cet appareil") })
              : t("Ton accès n'est pas protégé : crée une clé d'accès avec « {bouton} ». Sans elle, tu ne reviendras sur un autre appareil que par un lien donné sur le serveur.", { bouton: t("Ajouter cet appareil") })}
        </div>
      )}
      {/* Pourquoi « Ajouter cet appareil » ne peut rien ici, dit avant qu'on essaie. */}
      {block && block !== "adresse" && <div className="text-muted">{blockText(block, access.address)}</div>}
      {/* … et ce qu'il demandera ici : une clé de sécurité, faute de savoir garder la clé d'accès dans l'appareil. */}
      {keyOnly && (
        <div className="text-muted" data-cle="securite">
          {keyOnlyText(access, true).fact}
        </div>
      )}
      {access.password && (
        <div className="flex items-center justify-between gap-3 text-muted">
          <span>{access.hasPassword ? t("Mot de passe choisi") : t("Pas de mot de passe")}</span>
          <span className="flex shrink-0 items-center gap-4">
            {access.hasPassword && !!access.passkeys && !editing && (
              <button type="button" onClick={remove} className="press font-medium text-muted">
                {t("Retirer")}
              </button>
            )}
            <button type="button" onClick={() => setEditing((v) => !v)} className="press font-medium text-accent">
              {editing ? t("Annuler") : access.hasPassword ? t("Changer") : t("Choisir un mot de passe")}
            </button>
          </span>
        </div>
      )}
      {editing && (
        <div className="rounded-xl bg-bg p-3">
          <NewPassword
            name={name}
            current={access.hasPassword === true}
            onDone={async () => {
              setEditing(false);
              await refresh(qc);
              toast.success(t("Mot de passe enregistré"));
            }}
          />
        </div>
      )}
    </div>
  );
}

/**
 * Administrateur : exiger la clé d'accès de tous les membres (plus aucun mot de passe), et admettre ou couper
 * l'entrée par un code à taper — l'accord donné sur un autre appareil, pour l'écran qui ne sait pas présenter une
 * clé d'accès (`src/lib/window-login.ts`).
 */
export function AccessPolicy() {
  const qc = useQueryClient();
  const access = useAccess().data;
  const [busy, setBusy] = useState(false);
  // L'appli de bureau n'a que le mot de passe : il n'y a pas de clé d'accès à exiger.
  if (!access || access.desktop) return null;

  async function set(only: boolean) {
    if (only && !(await ask(t("Exiger une clé d'accès de tous les membres ? Les mots de passe déjà choisis sont effacés et les autres sessions fermées ; un membre qui n'avait que son mot de passe reviendra par un lien d'inscription."), { danger: true }))) return;
    setBusy(true);
    try {
      await api("/auth/policy", { method: "PUT", json: { passkeysOnly: only } });
      await refresh(qc);
    } catch (e) {
      say(e);
    } finally {
      setBusy(false);
    }
  }

  async function setByCode(on: boolean) {
    // Là où seules les clés d'accès font entrer, admettre un code — qui peut se dicter — se décide en le sachant.
    if (
      on &&
      access?.passkeysOnly === true &&
      !(await ask(t("Admettre l'entrée par un code à taper ? Ce Pécule n'accepte que les clés d'accès, et un code, lui, peut se dicter à quelqu'un. Chaque code demande l'accord d'un membre connecté, vaut cinq minutes et ne sert qu'une fois."), { action: t("Admettre") }))
    )
      return;
    setBusy(true);
    try {
      await api("/auth/policy", { method: "PUT", json: { codeLogin: on } });
      await refresh(qc);
    } catch (e) {
      say(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="mt-3 divide-y divide-line">
      <SettingRow
        toggle
        label={t("Exiger une clé d'accès de tous les membres")}
        hint={t("Plus aucun mot de passe n'est accepté. Pour une installation servie en https ; sur le réseau de la maison en http, le mot de passe est le seul moyen d'entrer.")}
      >
        <Switch checked={access.passkeysOnly === true} disabled={busy} label={t("Exiger une clé d'accès de tous les membres")} onChange={(on) => void set(on)} />
      </SettingRow>
      <SettingRow
        toggle
        label={t("Entrer avec son téléphone, par un code à taper")}
        hint={t("Pour l'écran qui ne sait pas présenter une clé d'accès — l'appli de bureau, un navigateur qui ne lit qu'une clé de sécurité : il montre un QR code, le membre donne son accord sur son téléphone, qui lui montre un code à taper. Coupé, on y entre par le navigateur de l'ordinateur ou par un mot de passe.")}
      >
        <Switch checked={access.codeLogin === true} disabled={busy} label={t("Entrer avec son téléphone, par un code à taper")} onChange={(on) => void setByCode(on)} />
      </SettingRow>
    </Card>
  );
}
