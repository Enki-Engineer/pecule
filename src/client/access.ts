import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api.ts";
import { passkeyBlock, passkeyFailure, passkeyReach, type ClientCapabilities, type PasskeyBlock, type PasskeyReach } from "../lib/passkey-check.ts";
import { t } from "../lib/i18n.ts";

/*
 * Comment on entre dans cette installation (côté écran) : ce que le serveur en dit, ce que la page permet, et les
 * mots pour le dire. Une clé d'accès ne sert qu'à l'adresse de l'installation, en https sur un nom de domaine ou sur
 * http://localhost ; ailleurs, l'écran le dit avant le geste et propose le mot de passe. Il dit de même, avant le
 * geste, qu'un navigateur ne lit ici qu'une clé de sécurité — pas la clé d'accès gardée dans un téléphone.
 */

/**
 * `address` : l'adresse où l'installation est servie ; `password` : le mot de passe est admis ; `passwordLogin` : un
 * membre au moins en a un (l'écran de connexion le propose). Pour le membre connecté : ses clés d'accès (`passkeys`),
 * son mot de passe (`hasPassword`), et si l'administrateur exige la clé d'accès (`passkeysOnly`).
 */
export type Access = { address: string; password: boolean; passwordLogin: boolean; /** Un membre connecté ailleurs peut faire entrer cet écran par un code à taper (absent d'une réponse gardée d'avant : non). */ codeLogin?: boolean; passkeysOnly?: boolean; passkeys?: number; hasPassword?: boolean; /** L'appli de bureau. */ desktop?: boolean; /** La fenêtre de l'appli de bureau, ouverte sur un Pécule en ligne. */ shell?: boolean };

export const useAccess = () => useQuery({ queryKey: ["access"], queryFn: () => api<Access>("/auth/access"), staleTime: 300_000 });

/**
 * Ce que le serveur dit de l'accès, pour un écran d'entrée (connexion, inscription). La dernière réponse reçue
 * reste : à l'entrée, tout ce que l'appareil gardait est oublié (`enter` : rien d'un autre membre ne doit rester),
 * et l'écran ne retombe pas pour autant dans l'attente pendant que le coffre s'ouvre. `failed` : la lecture a échoué
 * sans que rien ait jamais été reçu — l'écran le dit, et `retry` la refait.
 */
export function useEntryAccess(): { access: Access | undefined; failed: boolean; retry: () => void } {
  const query = useAccess();
  const [known, setKnown] = useState(query.data);
  if (query.data && query.data !== known) setKnown(query.data);
  return { access: query.data ?? known, failed: query.isError && !known, retry: () => void query.refetch() };
}

/**
 * Ce qui empêche une clé d'accès de servir sur cette page ; `null` si rien ne s'y oppose. Tant que le serveur n'a
 * pas dit son adresse (`access` absent), c'est « attente » : rien ne se propose avant, ni clé d'accès ni mot de passe.
 */
export const pageBlock = (access?: Access | null): PasskeyBlock | null =>
  passkeyBlock({ origin: window.location.origin, secure: window.isSecureContext, webauthn: typeof window.PublicKeyCredential !== "undefined", expected: access?.address, desktop: access?.desktop === true, shell: access?.shell === true, waiting: !access });

/** Pourquoi une clé d'accès ne peut pas servir ici, dit avant le geste. */
export function blockText(block: PasskeyBlock, address?: string): string {
  // Rien à dire tant que le serveur n'a pas répondu : l'écran attend.
  if (block === "attente") return "";
  if (block === "adresse") return t("Cette page est ouverte à {ici}, mais cette installation de Pécule est servie à {adresse} : c'est à cette adresse qu'on se connecte.", { ici: window.location.origin, adresse: address ?? "" });
  if (block === "bureau") return t("Dans l'appli de bureau, ton accès se protège par un mot de passe.");
  if (block === "fenetre") return t("La fenêtre de l'appli ne sait pas présenter une clé d'accès. Pour entrer avec la tienne, l'écran de connexion passe par ton navigateur ; un mot de passe marche aussi. Une clé d'accès se crée depuis ton navigateur, à l'adresse de ce Pécule.");
  if (block === "ip") return t("Une clé d'accès ne peut pas servir sur une adresse IP : il lui faut un nom (un nom de domaine en https, ou http://localhost sur la machine elle-même).");
  if (block === "http") return t("Une clé d'accès demande une adresse en https (ou http://localhost sur la machine elle-même) : en http, le navigateur la refuse.");
  return t("Ce navigateur ne sait pas se servir d'une clé d'accès.");
}

/** Ce que ce navigateur dit savoir présenter (`getClientCapabilities`) ; `null` s'il n'en dit rien. */
async function clientCapabilities(): Promise<ClientCapabilities> {
  const known = window.PublicKeyCredential as { getClientCapabilities?: () => Promise<Record<string, boolean>> } | undefined;
  if (typeof known?.getClientCapabilities !== "function") return null;
  return known.getClientCapabilities().catch(() => null);
}

/**
 * Où ce navigateur sait trouver une clé d'accès (`passkeyReach`), demandé une fois, avant tout geste. Tant qu'il n'a
 * pas répondu, et là où une clé d'accès ne peut de toute façon pas servir, l'écran n'a rien à ajouter.
 */
export function usePasskeyReach(access?: Access | null): PasskeyReach {
  const offered = pageBlock(access) === null;
  const { data } = useQuery({ queryKey: ["passkey-reach"], queryFn: async () => passkeyReach(await clientCapabilities()), staleTime: Infinity, enabled: offered });
  return offered ? (data ?? "partout") : "partout";
}

/**
 * Ce que l'écran dit, avant le geste, là où le navigateur ne lit qu'une clé de sécurité : le fait, puis ce qui marche
 * à la place — pour se connecter, ou (`creating`) pour créer sa clé d'accès. Les mots sont ceux du navigateur, qui
 * demandera « une clé de sécurité ».
 */
export function keyOnlyText(access: Access | null | undefined, creating = false): { fact: string; way: string } {
  const screen = t("Mon accès");
  if (creating)
    return {
      fact: t("De lui-même, ce navigateur ne garde ici une clé d'accès que dans une clé de sécurité, celle qu'on branche à l'ordinateur : ni dans cet appareil, ni dans ton téléphone."),
      way: access?.password
        ? t("Si tu n'en as pas, choisis plutôt un mot de passe. Ta clé d'accès se créera ensuite depuis ton téléphone : Réglages, « {ecran} ».", { ecran: screen })
        : t("Si tu n'en as pas, ouvre plutôt cette page sur ton téléphone, ou dans un navigateur qui sait garder une clé d'accès."),
    };
  return {
    fact: t("De lui-même, ce navigateur ne lit ici qu'une clé de sécurité, celle qu'on branche à l'ordinateur : il ne proposera pas la clé d'accès gardée dans ton téléphone, ni de QR code pour elle."),
    way: access?.passwordLogin
      ? t("Ta clé d'accès est dans ton téléphone ou dans un autre appareil ? Entre ici avec ton mot de passe. Si tu n'en as pas encore, choisis-en un depuis cet appareil-là : Réglages, « {ecran} ».", { ecran: screen })
      : access?.password
        ? t("Ta clé d'accès est dans ton téléphone ou dans un autre appareil ? Choisis un mot de passe depuis cet appareil-là — Réglages, « {ecran} » —, puis recharge cette page : tu entreras ici avec lui.", { ecran: screen })
        : t("Ta clé d'accès est dans ton téléphone ou dans un autre appareil ? Ce Pécule n'accepte que les clés d'accès : ouvre-le sur cet appareil-là, ou dans un navigateur qui sait lire la clé d'accès d'un téléphone."),
  };
}

/**
 * Le geste de la clé d'accès (création ou connexion), avec un refus qui dit sa cause : annulé par la personne, refusé
 * de lui-même par le navigateur, certificat non reconnu, adresse qui ne convient pas.
 */
export async function withPasskey<T>(gesture: () => Promise<T>, address?: string): Promise<T> {
  const started = performance.now();
  try {
    return await gesture();
  } catch (e) {
    const kind = passkeyFailure(e, performance.now() - started);
    const text =
      kind === "annule"
        ? t("Opération annulée.")
        : kind === "refus"
          ? t("Le navigateur a refusé sans rien te demander : à cette adresse ou sur cet appareil, une clé d'accès ne peut pas servir.")
          : kind === "certificat"
            ? t("Le navigateur ne fait pas confiance au certificat de cette adresse : une clé d'accès ne peut pas y servir. Il faut un certificat reconnu, celui d'un vrai nom de domaine.")
            : kind === "adresse"
              ? address
                ? t("Une clé d'accès ne vaut qu'à l'adresse de cette installation : {adresse}", { adresse: address })
                : t("Une clé d'accès ne peut pas servir à cette adresse.")
              : kind === "existe"
                ? t("Cet appareil a déjà une clé d'accès pour Pécule.")
                : kind === "appareil"
                  ? t("Cet appareil ne sait pas garder de clé d'accès.")
                  : null;
    if (text) throw new Error(text, { cause: e });
    throw e;
  }
}

/** Nom donné à la clé d'accès créée sur cet appareil. */
export const deviceName = () =>
  /iPhone/.test(navigator.userAgent) ? "iPhone" : /iPad/.test(navigator.userAgent) ? "iPad" : /Mac/.test(navigator.userAgent) ? "Mac" : /Android/.test(navigator.userAgent) ? "Android" : /Windows/.test(navigator.userAgent) ? "Windows" : /Linux/.test(navigator.userAgent) ? "Linux" : t("Appareil");
