// Ce que les essais de l'appli de bureau demandent au système, de la même façon sur Mac et sous Windows : la ligne
// de commande d'un processus, qui écoute sur un port, à qui un dossier est ouvert, par où joindre la base. Sur Mac,
// les outils d'Unix (ps, lsof, les modes) ; sous Windows, ce que PowerShell en dit.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { connect } from "node:net";
import path from "node:path";
import { PIPE_PREFIX, pipeOf } from "../../../src/lib/desktop.ts";

export const WINDOWS = process.platform === "win32";

/** Ce que PowerShell répond (Windows). `env` : ce qu'on lui donne sans l'écrire sur la ligne de commande. */
function powershell(script, env = {}) {
  const exe = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const r = spawnSync(exe, ["-NoProfile", "-NonInteractive", "-Command", `[Console]::OutputEncoding = [Text.Encoding]::UTF8; ${script}`], { encoding: "utf8", windowsHide: true, timeout: 60_000, env: { ...process.env, ...env } });
  return (r.stdout ?? "").trim();
}
const lines = (text) => text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

/** Ligne de commande d'un processus ; vide s'il n'existe plus. */
export function commandOf(pid) {
  if (WINDOWS) return powershell(`(Get-CimInstance Win32_Process -Filter 'ProcessId = ${Number(pid)}').CommandLine`);
  return (spawnSync("ps", ["-o", "command=", "-p", String(pid)], { encoding: "utf8" }).stdout ?? "").trim();
}

/** Les lignes de commande de tous les processus que ce compte peut lire. */
export function allCommands() {
  if (WINDOWS) return lines(powershell("Get-CimInstance Win32_Process | ForEach-Object { $_.CommandLine }"));
  return lines(spawnSync("ps", ["-axo", "command="], { encoding: "utf8" }).stdout ?? "");
}

/** Les adresses qui écoutent sur ce port (« 127.0.0.1:47900 »). */
export function listeners(port) {
  if (WINDOWS) return lines(powershell(`Get-NetTCPConnection -State Listen -LocalPort ${Number(port)} -ErrorAction SilentlyContinue | ForEach-Object { $_.LocalAddress + ':' + $_.LocalPort }`));
  return lines(spawnSync("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN"], { encoding: "utf8" }).stdout ?? "").flatMap((line) => /TCP (\S+) \(LISTEN\)/.exec(line)?.[1] ?? []);
}

/** Les ports où ce processus écoute. Une base sans port n'en a aucun. */
export function portsOf(pid) {
  if (WINDOWS) return lines(powershell(`Get-NetTCPConnection -State Listen -OwningProcess ${Number(pid)} -ErrorAction SilentlyContinue | ForEach-Object { $_.LocalPort }`));
  return lines(spawnSync("lsof", ["-nP", "-a", "-p", String(pid), "-iTCP", "-sTCP:LISTEN"], { encoding: "utf8" }).stdout ?? "").flatMap((line) => /TCP \S+:(\d+) \(LISTEN\)/.exec(line)?.[1] ?? []);
}

/**
 * Ce dossier ou ce fichier est-il fermé aux autres comptes de l'ordinateur ? Sur Mac, par son mode (700 pour un
 * dossier, 600 pour un fichier). Sous Windows, par ses droits : seuls y entrent le compte, le système et les
 * administrateurs — et un dossier donné comme racine (`root`) n'hérite plus rien de celui qui le porte.
 */
export function closedToOthers(target, { root = false } = {}) {
  if (!WINDOWS) {
    const info = statSync(target);
    const mode = (info.mode & 0o777).toString(8);
    return { ok: mode === (info.isDirectory() ? "700" : "600"), detail: mode };
  }
  const [me, guarded, ...sids] = lines(
    powershell(
      "[Security.Principal.WindowsIdentity]::GetCurrent().User.Value; $a = Get-Acl -LiteralPath $env:PECULE_CHEMIN; $a.AreAccessRulesProtected; $a.Access | ForEach-Object { try { $_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value } catch { $_.IdentityReference.Value } }",
      { PECULE_CHEMIN: target },
    ),
  );
  const allowed = new Set([me, "S-1-5-18", "S-1-5-32-544"]);
  const others = sids.filter((sid) => !allowed.has(sid));
  return { ok: sids.includes(me) && others.length === 0 && (!root || guarded === "True"), detail: `droits : ${sids.join(", ") || "illisibles"}${root ? ` ; hérités coupés : ${guarded}` : ""}` };
}

/** Le socket de la base d'un dossier de données est-il encore là ? Sous Windows : un canal nommé à son nom. */
export function socketLeft(dataDir) {
  if (!WINDOWS) return existsSync(path.join(dataDir, "base.sock"));
  const mark = `pecule-${createHash("sha256").update(dataDir).digest("hex").slice(0, 12)}-`;
  return readdirSync(PIPE_PREFIX).some((name) => name.startsWith(mark));
}

/** Par où la base d'un dossier de données en marche se laisse joindre : ce que dit son verrou, sinon son socket. */
export const socketOf = (dataDir) => JSON.parse(readFileSync(path.join(dataDir, "bureau.json"), "utf8")).socket ?? path.join(dataDir, "base.sock");

/** Ce qu'on dit au pilote pour joindre la base par là — comme le superviseur (`bySocket`, scripts/bureau.mjs). */
export const bySocket = (target) => (pipeOf(target) ? { stream: () => connect(target), allowPublicKeyRetrieval: true } : { socketPath: target });

/**
 * Le navigateur des essais d'écran : le moteur de la fenêtre de l'appli — WebKit sur Mac, celui d'Edge sous Windows
 * (WebView2) ; « --chromium » demande Chrome. `engines` : ce que donne playwright-core.
 */
export function browserChoice(argv, engines) {
  if (argv.includes("--chromium")) return { engine: engines.chromium, options: { channel: "chrome" }, name: "Chrome" };
  if (WINDOWS) return { engine: engines.chromium, options: { channel: "msedge" }, name: "Edge" };
  return { engine: engines.webkit, options: {}, name: "WebKit" };
}
