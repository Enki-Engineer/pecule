// Ce que les essais de l'appli de bureau demandent au système, de la même façon sur Mac, sous Windows et sous Linux :
// la ligne de commande d'un processus, qui écoute sur un port, à qui un dossier est ouvert, par où joindre la base.
// Sur Mac, les outils d'Unix (ps, lsof, les modes) ; sous Windows, ce que PowerShell en dit ; sous Linux, ce que le
// noyau en écrit dans « /proc » — il y est toujours, alors que « ps » et « lsof » manquent sur plus d'une machine,
// et un contrôle joué sans son outil passait sans avoir rien regardé (une base « sans port », faute de l'avoir lu).
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, readlinkSync, rmSync, statSync } from "node:fs";
import { connect } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PIPE_PREFIX, pipeOf, WINDOWS_APP_FOLDER, WINDOWS_LEFT_FOLDER } from "../../../src/lib/desktop.ts";
import { listenerText, procListeners } from "../../../src/lib/proc-net.ts";

export const WINDOWS = process.platform === "win32";
export const LINUX = process.platform === "linux";

/**
 * Ce que la coque note quand elle a fini de chercher une mise à jour. « sans-reponse » : la page des versions a
 * répondu autre chose qu'une version à lire — un fichier absent, un service en panne. Ce n'est pas une panne de
 * connexion (« injoignable »), et tant que l'appli pour Windows n'est pas publiée, c'est ce que répond la vraie page.
 */
export const UPDATE_SEARCHED = ["a-jour", "injoignable", "sans-reponse", "disponible", "palier"];

/** Ce que PowerShell répond (Windows). `env` : ce qu'on lui donne sans l'écrire sur la ligne de commande. */
function powershell(script, env = {}) {
  const exe = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const r = spawnSync(exe, ["-NoProfile", "-NonInteractive", "-Command", `[Console]::OutputEncoding = [Text.Encoding]::UTF8; ${script}`], { encoding: "utf8", windowsHide: true, timeout: 60_000, env: { ...process.env, ...env } });
  return (r.stdout ?? "").trim();
}
const lines = (text) => text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

/**
 * Une image de tout l'écran, sous Windows et sous Linux : ce que la barre des tâches, la zone de notification, un
 * menu ou un dialogue ouvert montrent pour de bon — ce que l'image d'une page ne dit pas. Elle montre tout ce qui est à l'écran : un essai ne la
 * prend que sur une machine qu'il a pour lui. C'est l'essai qui la prend, jamais l'appli. Rend vrai si elle est écrite.
 */
export function screenShot(file) {
  // Sous Linux, sous l'écran d'un essai : par « import », d'ImageMagick, si la machine le porte.
  if (LINUX) return spawnSync("import", ["-window", "root", file], { timeout: 20_000 }).status === 0 && existsSync(file);
  if (!WINDOWS) return false;
  const said = powershell(
    "Add-Type -AssemblyName System.Windows.Forms, System.Drawing; $e = [System.Windows.Forms.SystemInformation]::VirtualScreen; $i = New-Object System.Drawing.Bitmap $e.Width, $e.Height; $g = [System.Drawing.Graphics]::FromImage($i); $g.CopyFromScreen($e.Location, [System.Drawing.Point]::Empty, $e.Size); $i.Save($env:PECULE_IMAGE, [System.Drawing.Imaging.ImageFormat]::Png); $g.Dispose(); $i.Dispose(); 'ok'",
    { PECULE_IMAGE: file },
  );
  return said === "ok" && existsSync(file);
}

/**
 * Sous Linux, sous X11 : les tailles des images que le serveur d'affichage tient pour l'icône de la fenêtre d'un
 * programme de ce nom (« _NET_WM_ICON » : c'est là qu'une barre des tâches, un sélecteur de fenêtres la lisent), dans
 * l'ordre où elles sont données. La fenêtre se reconnaît au nom de son programme, pas à son titre : « xwininfo » ne
 * sait pas écrire un titre accentué dans une session sans langue. Rien (`null`) si cela ne peut pas se lire — sous
 * Wayland, ou sans « xprop » et « xwininfo » sur la machine : l'essai le dit, il ne le compte pas bon.
 */
export function windowIcon(program) {
  if (!LINUX || !process.env.DISPLAY || process.env.WAYLAND_DISPLAY) return null;
  const tree = spawnSync("xwininfo", ["-root", "-tree"], { encoding: "latin1", timeout: 10_000 });
  if (tree.status !== 0) return null;
  for (const line of tree.stdout.split("\n")) {
    const found = line.match(/^\s*(0x[0-9a-f]+) .*\("([^"]*)" "[^"]*"\)\s+(\d+)x(\d+)/);
    // La fenêtre du programme, pas celle, de dix points, par laquelle il s'annonce à la session.
    if (!found || found[2] !== program || Number(found[3]) < 100 || Number(found[4]) < 100) continue;
    // « -len » : sans lui, « xprop » ne lit que le début d'une propriété — moins que la plus grande des images.
    const icon = spawnSync("xprop", ["-id", found[1], "-len", "8000000", "-notype", "32c", "_NET_WM_ICON"], { encoding: "latin1", timeout: 20_000, maxBuffer: 64 * 1024 * 1024 });
    if (icon.status !== 0) return null;
    const numbers = icon.stdout.split("=")[1]?.split(",").map((n) => Number(n.trim()));
    if (!numbers || numbers.some((n) => !Number.isFinite(n))) continue;
    // Chaque image : sa largeur, sa hauteur, puis ses points.
    const sizes = [];
    for (let at = 0; at + 1 < numbers.length; at += 2 + numbers[at] * numbers[at + 1]) {
      if (numbers[at] <= 0 || numbers[at] !== numbers[at + 1]) break;
      sizes.push(numbers[at]);
    }
    return sizes;
  }
  return null;
}

/**
 * Sous Linux, le bureau qui passe au sombre, ou au clair : le signal que son portail envoie alors à la session
 * (« org.freedesktop.appearance », « color-scheme » : 1 pour le sombre, 2 pour le clair), et que la fenêtre de
 * l'appli écoute. Il part de l'essai, par « dbus-send », comme il partirait du bureau : d'un autre programme. Rend
 * rien si le signal est parti, sinon ce qui l'a retenu — un essai qui ne peut pas le dire échoue, il ne se tait pas.
 */
export function desktopSays(dark) {
  const sent = spawnSync(
    "dbus-send",
    ["--session", "--type=signal", "/org/freedesktop/portal/desktop", "org.freedesktop.portal.Settings.SettingChanged", "string:org.freedesktop.appearance", "string:color-scheme", `variant:uint32:${dark ? 1 : 2}`],
    { encoding: "utf8", timeout: 10_000 },
  );
  return sent.status === 0 ? null : sent.error?.message || sent.stderr?.trim() || `dbus-send a rendu ${sent.status}`;
}

/**
 * Sous Linux, quelqu'un du bus de la session, joué pour l'essai par un programme posé à côté (Python et GIO, que
 * l'essai attend de la machine) : il prend un nom sur le bus — sur une machine à l'essai seul —, écrit une ligne de
 * JSON par fait et en lit une par demande, et s'arrête quand son entrée se ferme. Rend, une fois le nom pris
 * (« pret »), ce qu'il a dit (`said`), de quoi lui parler (`tell`) et l'arrêter (`stop`) — ou la raison pour laquelle
 * il n'a pas pu démarrer : `held` est celle d'un nom que quelqu'un tient déjà, `who` le nomme dans les autres.
 */
function busActor(name, who, held, more = []) {
  const script = fileURLToPath(new URL(`./${name}`, import.meta.url));
  // « -I » : rien n'est chargé du dossier courant ni de l'environnement.
  const served = spawn("python3", ["-I", script, ...more], { stdio: ["pipe", "pipe", "pipe"] });
  const said = [];
  let [pending, complaint] = ["", ""];
  served.stdout.setEncoding("utf8").on("data", (chunk) => {
    const read = (pending + chunk).split("\n");
    pending = read.pop();
    for (const line of read) if (line.trim()) said.push(JSON.parse(line));
  });
  served.stderr.setEncoding("utf8").on("data", (chunk) => (complaint += chunk));
  const tell = (request) => void served.stdin.write(`${JSON.stringify(request)}\n`);
  const stop = () =>
    new Promise((resolve) => {
      if (served.exitCode !== null) return resolve();
      served.once("exit", () => resolve());
      served.stdin.end();
      setTimeout(() => served.kill("SIGKILL"), 5_000).unref();
    });
  return new Promise((resolve) => {
    const refuse = (raison) => resolve({ raison });
    served.once("error", (e) => refuse(`python3 ne se lance pas : ${e.message}`));
    served.once("exit", (code) => refuse(said.some((x) => x.perdu) ? held : `${who} s'est arrêté (code ${code}) : ${complaint.trim().split("\n").at(-1) || "sans un mot"}`));
    const ready = setInterval(() => {
      if (!said.some((x) => x.pret)) return;
      clearInterval(ready);
      resolve({ script, said, tell, stop });
    }, 50);
    served.once("exit", () => clearInterval(ready));
  });
}

/**
 * Sous Linux, le service de notifications d'un bureau, joué pour l'essai (`notifications.py`, à côté : Python et
 * GIO, que l'essai attend de la machine) : il prend le nom du service sur le bus de la session — sur une machine à
 * l'essai seul —, note ce que l'appli lui remet et joue ce qu'on lui demande. Rend de quoi lire les notifications
 * reçues (`notified`) et celles que l'appli a retirées (`closed`), jouer le clic d'une personne (`touch` : dit à
 * l'appli qui a remis la notification, comme KDE et dunst, ou à toute la session, comme GNOME — `aTous`), changer
 * ce que le service annonce savoir faire (`capabilities`), faire émettre le signal d'un clic par un autre programme
 * de la session, qui n'est pas le service (`stranger` : le nombre de programmes à qui il l'a dit) et tout arrêter
 * (`stop`) — ou la raison pour laquelle le service n'a pas pu démarrer.
 */
export async function notificationService() {
  const actor = await busActor("notifications.py", "le service", "un service de notifications tient déjà le bus de cette session — cet essai se joue sur une machine à lui");
  if (actor.raison) return actor;
  const { script, said, tell, stop } = actor;
  return {
    notified: () => said.filter((x) => x.notification).map((x) => x.notification),
    closed: () => said.filter((x) => "fermee" in x).map((x) => x.fermee),
    touch: (numero, { geste = "default", jeton = null, aTous = false } = {}) => tell({ touche: numero, geste, jeton, a_tous: aTous }),
    capabilities: (capacites) => tell({ capacites }),
    stranger: (numero) => {
      const sent = spawnSync("python3", ["-I", script, "--intrus", String(numero)], { encoding: "utf8", timeout: 20_000 });
      return sent.status === 0 ? JSON.parse(sent.stdout.trim().split("\n").at(-1)).intrus : new Error(sent.error?.message || sent.stderr?.trim().split("\n").at(-1) || `code ${sent.status}`);
    },
    stop,
  };
}

/**
 * Sous Linux, le lanceur d'un bureau — son dock, sa barre des tâches —, joué pour l'essai (`lanceur.py`, à côté) : il
 * prend sur le bus de la session le nom par lequel un lanceur porte la pastille d'une icône, comme le dock d'Ubuntu
 * et la barre des tâches de Plasma — sur une machine à l'essai seul —, et note ce que l'appli lui dit. Rend de quoi
 * lire ce qu'il a reçu (`updates` : qui l'a dit, sous quel objet, pour quelle appli, et ce que son icône porte) et
 * les programmes qui lui avaient parlé et ont quitté le bus (`gone` : c'est là qu'un vrai lanceur oublie), le faire
 * partir et revenir (`leave`, `comeBack` : rendues une fois le nom rendu, repris) et tout arrêter (`stop`) — ou la
 * raison pour laquelle il n'a pas pu démarrer.
 */
export async function desktopLauncher() {
  const actor = await busActor("lanceur.py", "le lanceur", "un lanceur tient déjà le bus de cette session — cet essai se joue sur une machine à lui");
  if (actor.raison) return actor;
  const { said, tell, stop } = actor;
  const count = (fact) => said.filter((x) => x[fact]).length;
  /** La demande, puis le fait qui la suit — dans les dix secondes, sans quoi la promesse rend `false`. */
  const once = (request, fact) => {
    const before = count(fact);
    tell(request);
    return new Promise((resolve) => {
      const limit = Date.now() + 10_000;
      const seen = setInterval(() => {
        if (count(fact) === before && Date.now() < limit) return;
        clearInterval(seen);
        resolve(count(fact) > before);
      }, 50);
    });
  };
  return {
    updates: () => said.filter((x) => x.update).map((x) => x.update),
    gone: () => said.filter((x) => x.parti).map((x) => x.parti),
    leave: () => once({ lacher: true }, "lache"),
    comeBack: () => once({ prendre: true }, "pret"),
    stop,
  };
}

/**
 * Sous Linux, l'hôte d'icônes d'un bureau — là où un tableau de bord montre les applis restées ouvertes —, joué pour
 * l'essai (`hote.py`, à côté) : il prend sur le bus de la session le nom du veilleur auprès de qui l'icône d'une appli
 * s'annonce — sur une machine à l'essai seul —, et lit cette icône comme un hôte la lit. `host: false` : le veilleur
 * est là, sans qu'aucun hôte se soit inscrit auprès de lui. Rend de quoi lire les icônes annoncées (`registered`),
 * celles qui ont quitté le bus (`gone`), leurs signaux (`signals`) et ce qu'elles ont refusé (`refusals`) ; ce qu'un
 * hôte lit de la première (`read` : identifiant, titre, bulle, image, menu — `null` sans icône) ; un clic sur elle
 * (`activate`), le choix d'un élément de son menu par son numéro (`choose`) ; l'hôte qui s'en va et revient, le
 * veilleur restant (`hostLeaves`, `hostComesBack`), le tableau de bord entier (`leave`, `comeBack` : le nom rendu,
 * repris) ; et tout arrêter (`stop`) — ou la raison pour laquelle il n'a pas pu démarrer. Chaque demande rend `false`
 * si rien ne l'a suivie dans les dix secondes.
 */
export async function iconHost({ host = true } = {}) {
  const actor = await busActor("hote.py", "l'hôte d'icônes", "un veilleur d'icônes tient déjà le bus de cette session — cet essai se joue sur une machine à lui", host ? [] : ["--sans-hote"]);
  if (actor.raison) return actor;
  const { said, tell, stop } = actor;
  const facts = (kind) => said.filter((x) => kind in x).map((x) => x[kind]);
  /** La demande, puis le fait qui la suit — dans les dix secondes, sans quoi la promesse rend `false`. */
  const once = (request, fact) => {
    const before = facts(fact).length;
    tell(request);
    return new Promise((resolve) => {
      const limit = Date.now() + 10_000;
      const seen = setInterval(() => {
        if (facts(fact).length === before && Date.now() < limit) return;
        clearInterval(seen);
        resolve(facts(fact).length > before);
      }, 50);
    });
  };
  return {
    registered: () => facts("inscrite"),
    gone: () => facts("partie"),
    signals: () => facts("signal"),
    refusals: () => facts("refus"),
    read: async () => ((await once({ lire: true }, "lue")) ? facts("lue").at(-1) : undefined),
    activate: (x = 0, y = 0) => once({ activer: [x, y] }, "activee"),
    choose: (numero) => once({ choisir: numero }, "choisi"),
    hostLeaves: () => once({ hote: false }, "hote"),
    hostComesBack: () => once({ hote: true }, "hote"),
    leave: () => once({ lacher: true }, "lache"),
    comeBack: () => once({ prendre: true }, "pret"),
    stop,
  };
}

/**
 * Sous Linux, une entrée du bureau (« pecule.desktop ») lue comme un bureau la lit — par GIO (`entree.py`, à côté) :
 * sa commande et ses gestes, ce qu'un clic droit sur l'icône de l'appli propose, nommés dans la langue de `env`
 * (« LANGUAGE »). `launch` : le geste de cet identifiant est lancé par GIO, comme le bureau le lancerait — pour de
 * bon : dans un compte à l'essai. Rend `{ lue, commande, gestes: [{ id, nom }], lance }`, ou `{ raison }`.
 */
export function desktopEntry(file, env, { launch = null } = {}) {
  const script = fileURLToPath(new URL("./entree.py", import.meta.url));
  const read = spawnSync("python3", ["-I", script, file, ...(launch ? ["--lancer", launch] : [])], { encoding: "utf8", env, timeout: launch ? 90_000 : 30_000 });
  // Une ligne de JSON par fait ; ce qui n'en est pas une — un avertissement de GLib — n'est pas un fait.
  const facts = (read.stdout ?? "").split("\n").flatMap((line) => {
    try {
      const fact = JSON.parse(line);
      return fact && typeof fact === "object" && !Array.isArray(fact) ? [fact] : [];
    } catch {
      return [];
    }
  });
  if (!facts.length) return { raison: read.error?.message || read.stderr?.trim().split("\n").at(-1) || `code ${read.status}` };
  return Object.assign({}, ...facts);
}

/**
 * Sous Linux, un micro et une sortie de son pour l'essai, sur une machine à l'essai seul : un serveur de son
 * (PulseAudio) lancé pour lui, et deux sorties qui ne mènent nulle part — « voix », dont l'écoute est reprise en
 * source ordinaire (le micro que voit la fenêtre), et « sortie », où part le son de l'appli. Elles sont deux : avec
 * une seule, les sons de l'appli reviendraient dans son micro. Rend de quoi faire entendre un son au micro pendant
 * un temps donné (`say`), mesurer ce que l'appli joue (`heard` : le niveau de son moment le plus fort, de 0 à 1) et tout arrêter
 * (`stop`) — ou la raison pour laquelle la machine n'a pas pu.
 */
export function virtualMic() {
  const run = (program, args) => spawnSync(program, args, { encoding: "utf8", timeout: 20_000 });
  const said = (r) => r.error?.message || r.stderr?.trim() || `code ${r.status}`;
  const started = run("pulseaudio", ["--start", "--exit-idle-time=-1"]);
  if (started.status !== 0) return { raison: `pulseaudio ne démarre pas : ${said(started)}` };
  const stop = () => void run("pulseaudio", ["--kill"]);
  for (const args of [
    ["load-module", "module-null-sink", "sink_name=sortie", "sink_properties=device.description=Sortie-essai"],
    ["load-module", "module-null-sink", "sink_name=voix", "sink_properties=device.description=Voix-essai"],
    ["load-module", "module-remap-source", "master=voix.monitor", "source_name=micro", "source_properties=device.description=Micro-essai"],
    ["set-default-sink", "sortie"],
    ["set-default-source", "micro"],
  ]) {
    const r = run("pactl", args);
    if (r.status !== 0) return (stop(), { raison: `pactl ${args.slice(0, 2).join(" ")} : ${said(r)}` });
  }
  const FORMAT = ["--format=s16le", "--rate=44100", "--channels=1", "--raw"];
  /**
   * Un son de 440 Hz au micro, pendant `ms` ; rendu une fois joué en entier. Il est remis d'un bloc au serveur de
   * son, sans avance comptée au plus juste : joué avec 40 ms d'avance, il se vidait dès que la machine était
   * chargée — l'écran du mode vocal y suffit —, et le micro portait un son troué (relevé le 09/12/2026 : 80 ms de
   * son, 10 à 40 ms de silence, à l'écoute du micro comme dans ce que la page en enregistre). `droite` : le son
   * n'est dit que sur la seconde voie du micro, la première muette — un micro branché sur la seconde entrée d'une
   * carte son.
   */
  const say = (ms, { droite = false } = {}) =>
    new Promise((resolve, reject) => {
      const samples = Math.round((44_100 * ms) / 1000);
      const voies = droite ? 2 : 1;
      const sound = Buffer.alloc(samples * 2 * voies);
      for (let i = 0; i < samples; i++) sound.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / 44_100) * 0.4 * 32_767), (i * voies + voies - 1) * 2);
      const player = spawn("pacat", ["--playback", "--device=voix", "--latency-msec=2000", ...FORMAT.map((option) => (option === "--channels=1" ? `--channels=${voies}` : option))], { stdio: ["pipe", "ignore", "ignore"] });
      player.once("error", reject);
      player.once("exit", (code) => (code === 0 ? resolve() : reject(new Error(`pacat a rendu ${code}`))));
      player.stdin.end(sound);
    });
  /** Ce qui passe par `device` pendant `ms`, à son écoute : le niveau de chaque vingtième de seconde — ou de chaque `block` échantillons. */
  const levels = (device, ms, block = 2205) =>
    new Promise((resolve, reject) => {
      const recorder = spawn("parec", [`--device=${device}`, "--latency-msec=40", ...FORMAT], { stdio: ["ignore", "pipe", "ignore"] });
      const parts = [];
      recorder.stdout.on("data", (chunk) => parts.push(chunk));
      recorder.once("error", reject);
      setTimeout(() => recorder.kill("SIGTERM"), ms);
      recorder.once("exit", () => {
        const all = Buffer.concat(parts);
        const BLOCK = block * 2;
        const each = [];
        for (let from = 0; from + BLOCK <= all.length; from += BLOCK) {
          let sum = 0;
          for (let i = from; i < from + BLOCK; i += 2) sum += (all.readInt16LE(i) / 32_768) ** 2;
          each.push(Math.sqrt(sum / (BLOCK / 2)));
        }
        resolve(each);
      });
    });
  /** Le niveau de ce que l'appli joue pendant `ms`, lu à l'écoute de sa sortie : un son de l'appli est bref, c'est celui du vingtième de seconde le plus fort. */
  const heard = (ms) => levels("sortie.monitor", ms).then((each) => Math.max(0, ...each));
  /**
   * Le temps, en secondes, pendant lequel le micro a porté un son au cours de `ms` : ce que la page pouvait y lire.
   * C'est le témoin d'une phrase — quand la page n'a pas enregistré le son dit, il départage le micro de l'essai,
   * qui ne l'aurait pas porté, de la fenêtre, qui ne l'aurait pas lu. Il se met à l'écoute pendant que le son part :
   * il peut en manquer le tout début, jamais en compter trop. Avec lui, `plages` : du premier son au dernier, les
   * plages fortes (+) et faibles (-) comptées en centièmes de seconde — un son troué à la source s'y lit, là où le
   * compte par vingtièmes de seconde ne voit pas un trou de quelques centièmes.
   */
  const carried = (ms) =>
    levels("micro", ms, 441).then((each) => {
      const fine = each.map((level) => level > 0.05);
      // Un vingtième de seconde est fort quand son niveau d'ensemble l'est : cinq centièmes, pris ensemble.
      let secondes = 0;
      for (let from = 0; from + 5 <= each.length; from += 5) if (Math.sqrt(each.slice(from, from + 5).reduce((sum, level) => sum + level * level, 0) / 5) > 0.05) secondes += 0.05;
      const a = fine.indexOf(true);
      const b = fine.lastIndexOf(true);
      let plages = "";
      for (let i = a, run = 0; a >= 0 && i <= b; i++) {
        run++;
        if (i === b || fine[i + 1] !== fine[i]) {
          plages += run + (fine[i] ? "+" : "-");
          run = 0;
        }
      }
      return { secondes: Math.round(secondes * 100) / 100, plages: plages.slice(0, 600) };
    });
  return { say, heard, carried, stop };
}

/**
 * Sous Linux : tous les sockets TCP qui écoutent sur la machine, tels que le noyau les écrit (src/lib/proc-net.ts).
 * Une lecture impossible est une erreur, jamais « personne n'écoute » : le contrôle passerait sans avoir regardé.
 * « tcp6 » manque sur une machine dont le noyau n'a pas IPv6 : il n'y a alors rien à y lire.
 */
function linuxListeners() {
  return ["/proc/net/tcp", "/proc/net/tcp6"].flatMap((file, i) => (i && !existsSync(file) ? [] : procListeners(readFileSync(file, "utf8"))));
}

/**
 * L'instant où un processus a été lancé, tel que le système le tient ; vide s'il n'existe plus. Avec son numéro, c'est
 * ce qui dit qu'un processus est encore le même : un numéro rendu est redonné — sous Windows, aussitôt, et au premier
 * programme venu (relevé le 11/12/2026 : le numéro de l'appli qu'une mise à jour venait de remplacer était passé à un
 * programme de la fenêtre de la nouvelle, et le contrôle « l'ancienne appli n'est plus là » lisait la ligne de
 * commande de celui-ci).
 */
export function bornAt(pid) {
  if (WINDOWS) return powershell(`$p = Get-CimInstance Win32_Process -Filter 'ProcessId = ${Number(pid)}'; if ($p) { $p.CreationDate.ToFileTimeUtc() }`);
  if (LINUX) {
    // Le vingt-deuxième champ de « stat », compté par le noyau depuis son démarrage ; le nom du programme, entre
    // parenthèses, peut porter des espaces : on compte après la dernière.
    try {
      const stat = readFileSync(`/proc/${Number(pid)}/stat`, "utf8");
      return stat.slice(stat.lastIndexOf(")") + 2).split(" ")[19] ?? "";
    } catch {
      return "";
    }
  }
  return (spawnSync("ps", ["-o", "lstart=", "-p", String(pid)], { encoding: "utf8" }).stdout ?? "").trim();
}

/** Ligne de commande d'un processus ; vide s'il n'existe plus. */
export function commandOf(pid) {
  if (WINDOWS) return powershell(`(Get-CimInstance Win32_Process -Filter 'ProcessId = ${Number(pid)}').CommandLine`);
  if (LINUX) {
    // Ses arguments, séparés par un octet nul : écrits à la suite, comme « ps » les écrit.
    try {
      return readFileSync(`/proc/${Number(pid)}/cmdline`, "utf8").split("\0").filter(Boolean).join(" ");
    } catch {
      return "";
    }
  }
  return (spawnSync("ps", ["-o", "command=", "-p", String(pid)], { encoding: "utf8" }).stdout ?? "").trim();
}

/** Les lignes de commande de tous les processus que ce compte peut lire. */
export function allCommands() {
  if (WINDOWS) return lines(powershell("Get-CimInstance Win32_Process | ForEach-Object { $_.CommandLine }"));
  if (LINUX) return readdirSync("/proc").filter((name) => /^\d+$/.test(name)).map(commandOf).filter(Boolean);
  return lines(spawnSync("ps", ["-axo", "command="], { encoding: "utf8" }).stdout ?? "");
}

/** Les adresses qui écoutent sur ce port (« 127.0.0.1:47900 »). */
export function listeners(port) {
  if (WINDOWS) return lines(powershell(`Get-NetTCPConnection -State Listen -LocalPort ${Number(port)} -ErrorAction SilentlyContinue | ForEach-Object { $_.LocalAddress + ':' + $_.LocalPort }`));
  if (LINUX) return linuxListeners().filter((listener) => listener.port === Number(port)).map(listenerText);
  return lines(spawnSync("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN"], { encoding: "utf8" }).stdout ?? "").flatMap((line) => /TCP (\S+) \(LISTEN\)/.exec(line)?.[1] ?? []);
}

/** Les ports où ce processus écoute. Une base sans port n'en a aucun. */
export function portsOf(pid) {
  if (WINDOWS) return lines(powershell(`Get-NetTCPConnection -State Listen -OwningProcess ${Number(pid)} -ErrorAction SilentlyContinue | ForEach-Object { $_.LocalPort }`));
  if (LINUX) {
    // Les sockets que ce processus tient ouverts, par leur numéro (« socket:[48213] »), rapprochés de ceux qui
    // écoutent. Un processus qu'on ne peut pas lire — parti, ou d'un autre compte — est une erreur : « aucun port »
    // ne se dit que d'un processus qu'on a regardé.
    const dir = `/proc/${Number(pid)}/fd`;
    const held = new Set();
    for (const fd of readdirSync(dir)) {
      try {
        const socket = /^socket:\[(\d+)\]$/.exec(readlinkSync(`${dir}/${fd}`))?.[1];
        if (socket) held.add(Number(socket));
      } catch {
        // Fermé entre la liste et sa lecture : il n'écoute plus.
      }
    }
    return linuxListeners().filter((listener) => held.has(listener.inode)).map((listener) => String(listener.port));
  }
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

// ---------- Windows : ce que l'installateur laisse dans le compte ----------

/**
 * Le Pécule installé dans ce compte, tel que Windows le connaît (« Applications installées ») : son nom, sa version
 * et son dossier. `null` s'il n'y en a pas.
 */
export function installedApp() {
  const found = powershell(
    "$a = Get-ItemProperty -LiteralPath 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Pécule' -ErrorAction SilentlyContinue; if ($a) { @{ nom = $a.DisplayName; version = $a.DisplayVersion; dossier = $a.InstallLocation } | ConvertTo-Json -Compress }",
  );
  if (!found) return null;
  const app = JSON.parse(found);
  // L'installateur écrit le dossier entre guillemets.
  return { ...app, dossier: String(app.dossier ?? "").replace(/^"|"$/g, "") };
}

/** Où l'installateur garde ce qu'il sait de lui-même (le modèle de Tauri : éditeur, puis produit). */
const INSTALLER_KEY = "'HKCU:\\Software\\Pécule\\Pécule'";

/**
 * La langue que le désinstallateur de Pécule relira : le numéro de langue que l'installateur note dans le registre
 * (1036 pour le français). Vide s'il n'y en a pas — lancé par ses fenêtres, il la demanderait d'abord, en anglais.
 */
export const installerLanguage = () => powershell(`(Get-ItemProperty -LiteralPath ${INSTALLER_KEY} -ErrorAction SilentlyContinue).'Installer Language'`);

/** Retire la langue qu'une installation d'avant aurait laissée : le modèle ne retire cette clé que case cochée. */
export const forgetInstallerLanguage = () => void powershell(`Remove-ItemProperty -LiteralPath ${INSTALLER_KEY} -Name 'Installer Language' -ErrorAction SilentlyContinue`);

/**
 * Le dossier que l'installateur a noté pour la fois suivante : celui de la dernière installation. Une désinstallation
 * ordinaire le laisse au registre — le modèle ne retire cette clé que case cochée —, et un installateur lancé sans
 * fenêtre y retourne de lui-même. Vide s'il n'a rien noté.
 */
export const installerMemory = () => powershell(`(Get-ItemProperty -LiteralPath ${INSTALLER_KEY} -ErrorAction SilentlyContinue).'(default)'`).replace(/^"|"$/g, "");

/** Retire tout ce que l'installateur a noté de lui-même : un essai arrêté en chemin ne laisse pas un dossier à reprendre. */
export const forgetInstallerMemory = () => void powershell(`Remove-Item -LiteralPath ${INSTALLER_KEY} -Recurse -Force -ErrorAction SilentlyContinue`);

/** La commande que Windows lance pour une adresse « pecule://… » ; vide si aucun programme n'y répond. */
export const schemeCommand = () => powershell("(Get-ItemProperty -LiteralPath 'HKCU:\\Software\\Classes\\pecule\\shell\\open\\command' -ErrorAction SilentlyContinue).'(default)'");

/** Où Windows garde ce qu'il lance à l'ouverture de session de ce compte, et ce que la personne y a coupé. */
const LOGIN_KEY = "'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'";
const LOGIN_CUT_KEY = "'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run'";

/** La commande que Windows lance pour Pécule à l'ouverture de session de ce compte ; vide s'il n'y en a pas. */
export const loginCommand = () => powershell(`(Get-ItemProperty -LiteralPath ${LOGIN_KEY} -ErrorAction SilentlyContinue).Pecule`);

/**
 * Ce que Windows a retenu si la personne a coupé ou rétabli Pécule dans ses réglages (Paramètres → Applications →
 * Démarrage) : le premier octet de sa note — impair, coupé ; pair, rétabli. Vide s'il n'a rien retenu.
 */
export const loginCut = () => powershell(`$v = (Get-ItemProperty -LiteralPath ${LOGIN_CUT_KEY} -ErrorAction SilentlyContinue).Pecule; if ($v) { $v[0] }`);

/**
 * Coupe Pécule à l'ouverture de session comme le font les réglages de Windows : la note qu'ils écrivent — 3, puis le
 * moment. La clé n'est créée que si elle manque — avec celles qui la portent : un compte qui n'a jamais rien coupé
 * n'en a aucune —, la refaire effacerait ce que le compte y a retenu d'autres applis. Rend « ok », ou ce que
 * Windows a refusé.
 */
export const cutLogin = () =>
  powershell(
    `try { if (-not (Test-Path -LiteralPath ${LOGIN_CUT_KEY})) { New-Item -Path ${LOGIN_CUT_KEY} -Force -ErrorAction Stop | Out-Null }; ` +
      `Set-ItemProperty -LiteralPath ${LOGIN_CUT_KEY} -Name Pecule -Type Binary -Value ([byte[]]((3, 0, 0, 0) + [BitConverter]::GetBytes((Get-Date).ToFileTime()))) -ErrorAction Stop; 'ok' } catch { $_.Exception.Message }`,
  );

/**
 * Inscrit Pécule à l'ouverture de session comme l'appli le fait quand on le lui demande : sa commande, au registre
 * du compte (« installateur.mjs » le joue par l'interrupteur de l'appli, et contrôle que c'est bien ce qu'elle écrit).
 */
export const setLogin = (command) => void powershell(`Set-ItemProperty -LiteralPath ${LOGIN_KEY} -Name Pecule -Value $env:PECULE_COMMANDE`, { PECULE_COMMANDE: command });

/** Retire ce qu'un essai aurait laissé de l'ouverture de session. */
export const forgetLogin = () => void powershell(`Remove-ItemProperty -LiteralPath ${LOGIN_KEY} -Name Pecule -ErrorAction SilentlyContinue; Remove-ItemProperty -LiteralPath ${LOGIN_CUT_KEY} -Name Pecule -ErrorAction SilentlyContinue`);

/** Fait ouvrir une adresse par Windows, comme un navigateur qui rend la main à l'appli. */
export const openBySystem = (address) => void powershell("Start-Process -FilePath $env:PECULE_ADRESSE", { PECULE_ADRESSE: address });

/**
 * Ce que ce compte porte déjà de Pécule : une appli installée, son dossier, les données d'un foyer, son inscription
 * à l'ouverture de session. Vide s'il n'y a rien — la seule machine où un essai qui installe pour de vrai a le droit de se jouer.
 * Le dossier que l'appli a quitté compte aussi (`WINDOWS_LEFT_FOLDER`) : il porte une de ses premières versions, ou
 * les données d'un autre logiciel du même nom — dans les deux cas, un essai n'a rien à y faire.
 */
export function peculeFound() {
  const dirs = [...[WINDOWS_APP_FOLDER, WINDOWS_LEFT_FOLDER, "Pécule"].map((name) => path.join(process.env.LOCALAPPDATA ?? "", name)), path.join(process.env.APPDATA ?? "", "Pecule")];
  return [
    ...(installedApp() ? ["un Pécule est installé dans ce compte"] : []),
    ...dirs.filter((dir) => existsSync(dir)).map((dir) => `${dir} existe`),
    ...(loginCommand() || loginCut() ? ["un Pécule est inscrit à l'ouverture de session de ce compte"] : []),
    ...(taskLists().length ? ["la barre des tâches de ce compte garde une liste de raccourcis de Pécule"] : []),
  ];
}

/**
 * Les listes de raccourcis que Windows garde pour Pécule — ce que montre un clic droit sur son bouton de la barre
 * des tâches (liste.rs). Windows ne rend pas une liste à qui la demande : il la range dans un fichier du dossier des
 * éléments récents du compte, sous un nom tiré de l'identifiant de l'appli. Sont rendus les fichiers dont une tâche
 * lance « pecule.exe » avec le nom d'un geste (« --geste ») : rien d'autre n'écrit cela.
 */
export function taskLists() {
  const dir = path.join(process.env.APPDATA ?? "", "Microsoft", "Windows", "Recent", "CustomDestinations");
  if (!WINDOWS || !existsSync(dir)) return [];
  const wide = (text) => Buffer.from(text, "utf16le");
  const carries = (file) => {
    try {
      const bytes = readFileSync(file);
      return bytes.includes(wide("--geste")) && (bytes.includes(wide("pecule.exe")) || bytes.includes(Buffer.from("pecule.exe", "latin1")));
    } catch {
      return false;
    }
  };
  return readdirSync(dir).map((name) => path.join(dir, name)).filter(carries);
}

/** Retire ces listes : un essai arrêté en chemin n'en laisse pas dans le compte. */
export const forgetTaskLists = () => {
  for (const file of taskLists()) rmSync(file, { force: true });
};

/**
 * Windows range-t-il une appli, sous cet identifiant, parmi celles de l'ordinateur — le dossier des applis, que montre
 * le menu Démarrer ? C'est la question que l'appli pose pour se savoir installée (`en_paquet`, notifications.rs),
 * posée ici de l'extérieur, par la même fonction de Windows. `true` s'il la range ; sinon le code qu'il rend.
 */
export function knownApp(identifier) {
  const said = powershell(
    "Add-Type -Namespace Pecule -Name Applis -MemberDefinition ('[DllImport(' + [char]34 + 'shell32.dll' + [char]34 + ', CharSet = CharSet.Unicode)] public static extern int SHCreateItemInKnownFolder(ref Guid dossier, uint options, string nom, ref Guid genre, out IntPtr rendu);'); " +
      "$dossier = [Guid]'1e87508d-89c2-42f0-8a7e-645a0f50ca58'; $genre = [Guid]'43826d1e-e718-42ee-bc55-a1e261c37bfe'; $rendu = [IntPtr]::Zero; " +
      "$code = [Pecule.Applis]::SHCreateItemInKnownFolder([ref]$dossier, 0, $env:PECULE_IDENTIFIANT, [ref]$genre, [ref]$rendu); " +
      "if ($rendu -ne [IntPtr]::Zero) { [void][Runtime.InteropServices.Marshal]::Release($rendu) }; '0x{0:X8}' -f $code",
    { PECULE_IDENTIFIANT: identifier },
  );
  return said === "0x00000000" ? true : said || "sans réponse";
}

/** La version qu'un programme de Windows porte dans ses propriétés. */
/** Le nom court d'un dossier, tel que Windows le garde à côté du vrai (« C:\\Users\\UKASZ~1 ») ; vide si le volume n'en garde pas. */
export const shortPath = (dir) => powershell("try { (New-Object -ComObject Scripting.FileSystemObject).GetFolder($env:PECULE_CHEMIN).ShortPath } catch { '' }", { PECULE_CHEMIN: dir });
/** Ce Windows lit-il ce chemin dans sa page de codes — celle où MySQL lit les siens ? */
export const codePageReads = (dir) => powershell("$e = [Text.Encoding]::Default; if ($e.GetString($e.GetBytes($env:PECULE_CHEMIN)) -ceq $env:PECULE_CHEMIN) { 'oui' } else { 'non' }", { PECULE_CHEMIN: dir }) === "oui";
export const fileVersion = (file) => powershell("(Get-Item -LiteralPath $env:PECULE_CHEMIN).VersionInfo.ProductVersion", { PECULE_CHEMIN: file });

/**
 * Ce que le centre de notifications de Windows garde pour une appli, désignée par l'identifiant que son installateur
 * a donné à son raccourci : le contenu de chaque notification, tel que l'appli l'a remis.
 */
export const toastsOf = (identifier) =>
  lines(
    powershell(
      "[void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]; [void][Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime]; [Windows.UI.Notifications.ToastNotificationManager]::History.GetHistory($env:PECULE_IDENTIFIANT) | ForEach-Object { $_.Content.GetXml() -replace '\\s+', ' ' }",
      { PECULE_IDENTIFIANT: identifier },
    ),
  );

/** Retire du centre de notifications de Windows ce qu'il garde pour une appli : un essai n'y laisse pas les siennes. */
export const clearToasts = (identifier) =>
  void powershell(
    "[void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]; try { [Windows.UI.Notifications.ToastNotificationManager]::History.Clear($env:PECULE_IDENTIFIANT) } catch { }",
    { PECULE_IDENTIFIANT: identifier },
  );

/**
 * Ce que Windows dit des notifications, pour comprendre un contrôle qui échoue : le réglage qu'il rend pour l'appli,
 * celui qu'il rend pour un programme qu'il connaît toujours (PowerShell), le nom sous lequel le menu Démarrer connaît
 * l'identifiant de l'appli, ce qui tient le bureau de la session, et où en sont ses services de notifications.
 */
export const notificationFacts = (identifier) =>
  lines(
    powershell(
      "[void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]; " +
        "function Dit($nom, $id) { try { $n = [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($id); " +
        "if ($null -eq $n) { $nom + ' : aucun notifieur' } else { $r = $n.Setting; if ($null -eq $r) { $nom + ' : aucun reglage' } else { $nom + ' : ' + [string]$r + ' (' + [int]$r + ')' } } } " +
        "catch { $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }; $nom + ' : erreur ' + ('0x{0:X8}' -f $e.HResult) + ' ' + ([string]$e.Message).Trim() } }; " +
        "Dit 'appli' $env:PECULE_IDENTIFIANT; " +
        "Dit 'powershell' '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'; " +
        "'menu : ' + ((Get-StartApps | Where-Object { $_.AppID -eq $env:PECULE_IDENTIFIANT } | ForEach-Object { $_.Name }) -join ', '); " +
        "'session : ' + (Get-Process -Id $PID).SessionId; " +
        "'bureau : ' + ((Get-Process explorer, sihost, ShellExperienceHost, StartMenuExperienceHost -ErrorAction SilentlyContinue | ForEach-Object { $_.Name + '/' + $_.SessionId }) -join ', '); " +
        "'services : ' + ((Get-Service WpnService, 'WpnUserService*' -ErrorAction SilentlyContinue | ForEach-Object { $_.Name + '=' + $_.Status }) -join ', '); " +
        "'reglage du compte : ToastEnabled=' + (Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\PushNotifications' -ErrorAction SilentlyContinue).ToastEnabled; " +
        "try { [void][Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime]; $x = New-Object Windows.Data.Xml.Dom.XmlDocument; " +
        "$x.LoadXml('<toast><visual><binding template=' + [char]39 + 'ToastGeneric' + [char]39 + '><text>Essai du diagnostic</text></binding></visual></toast>'); " +
        "[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($env:PECULE_IDENTIFIANT).Show([Windows.UI.Notifications.ToastNotification]::new($x)); Start-Sleep -Seconds 2; " +
        "'montree par PowerShell : oui ; gardees : ' + @([Windows.UI.Notifications.ToastNotificationManager]::History.GetHistory($env:PECULE_IDENTIFIANT)).Count } " +
        "catch { $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }; 'montree par PowerShell : erreur ' + ('0x{0:X8}' -f $e.HResult) + ' ' + ([string]$e.Message).Trim() }; " +
        "'systeme : ' + (Get-CimInstance Win32_OperatingSystem).Caption",
      { PECULE_IDENTIFIANT: identifier },
    ),
  );

/** Les dossiers du compte où un installateur pose ses raccourcis : le menu Démarrer et le bureau. */
export function shortcutFolders() {
  const [menu, desk] = lines(powershell("[Environment]::GetFolderPath('Programs'); [Environment]::GetFolderPath('DesktopDirectory')"));
  return { menu, desk };
}

/** Le dossier où Windows garde les raccourcis que la personne épingle à sa barre des tâches. */
export const pinnedFolder = () => path.join(process.env.APPDATA ?? "", "Microsoft", "Internet Explorer", "Quick Launch", "User Pinned", "TaskBar");

/**
 * Ce que porte un raccourci de Windows (« .lnk »), tel que Windows le lit : le programme qu'il lance (`cible`), le
 * dossier d'où il le lance (`dossier`), ce qui suit sur sa ligne (`arguments`) et l'icône qu'il nomme (`icone` : un
 * chemin, une virgule, un rang). `null` si le fichier manque ou ne se lit pas.
 */
export function shortcutOf(file) {
  if (!existsSync(file)) return null;
  const said = powershell(
    "$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:PECULE_CHEMIN); @{ cible = [string]$s.TargetPath; dossier = [string]$s.WorkingDirectory; arguments = [string]$s.Arguments; icone = [string]$s.IconLocation } | ConvertTo-Json -Compress",
    { PECULE_CHEMIN: file },
  );
  try {
    return JSON.parse(said);
  } catch {
    return null;
  }
}

/** Écrit un raccourci de Windows : `target`, le programme qu'il lance ; `dir`, d'où ; `icon`, l'icône qu'il nomme. */
export const makeShortcut = (file, target, { dir = "", icon = "" } = {}) =>
  void powershell(
    "$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:PECULE_CHEMIN); $s.TargetPath = $env:PECULE_CIBLE; if ($env:PECULE_DOSSIER) { $s.WorkingDirectory = $env:PECULE_DOSSIER }; if ($env:PECULE_ICONE) { $s.IconLocation = $env:PECULE_ICONE }; $s.Save()",
    { PECULE_CHEMIN: file, PECULE_CIBLE: target, PECULE_DOSSIER: dir, PECULE_ICONE: icon },
  );

/**
 * Joue un installateur ou un désinstallateur avec ses fenêtres, sans personne devant l'écran (`pages.ps1`) : chaque
 * page est décrite, gardée en image dans `out`, puis passée par son bouton par défaut ; `tick` : une case dont le
 * texte contient ces mots est cochée avant. Rend les pages vues (`titre`, `programme`, `elements`), les cases cochées,
 * les boutons touchés et la fin (`sorti`, `code`, `restes` : les fenêtres qu'il a fallu arrêter, délai passé).
 */
export function installerPages(program, out, { tick = "", limit = 240 } = {}) {
  const exe = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const script = fileURLToPath(new URL("./pages.ps1", import.meta.url));
  const r = spawnSync(exe, ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script, "-Programme", program, "-Sortie", out, "-Delai", String(limit)], {
    encoding: "utf8",
    timeout: (limit + 90) * 1000,
    env: { ...process.env, PECULE_PAGES_COCHER: tick },
  });
  const facts = lines(r.stdout ?? "").map((line) => {
    try {
      return JSON.parse(line);
    } catch {
      return { dit: line };
    }
  });
  const errors = [...facts.filter((fact) => fact.dit).map((fact) => fact.dit), ...lines(r.stderr ?? "")];
  return {
    pages: facts.filter((fact) => fact.page && fact.titre !== undefined),
    ticked: facts.filter((fact) => fact.case !== undefined),
    pressed: facts.filter((fact) => fact.touche !== undefined),
    end: facts.find((fact) => fact.fin)?.fin ?? null,
    errors,
  };
}

/** Une page d'installateur dite en une ligne : son titre, son en-tête ou sa question, et le bouton touché. */
export const pageLine = (page, pressed) => {
  const texts = page.elements.filter((e) => e.genre === "Static" && e.actif && e.texte.length > 3).map((e) => e.texte);
  const boxes = page.elements.filter((e) => e.genre === "case" || e.genre === "choix").map((e) => `${e.coche ? "[x]" : "[ ]"} ${e.texte}`);
  const button = pressed.find((press) => press.page === page.page)?.touche;
  const short = (text) => (text.length > 110 ? `${text.slice(0, 109)}…` : text);
  return `page ${page.page} (${page.a} s, ${page.programme}) « ${page.titre.trim()} » : ${[...texts.slice(0, 2), ...boxes].map(short).join(" | ")}${button ? ` → ${button}` : ""}`;
};

// Le dossier lui-même, pas un voisin dont le nom commence pareil. Windows rend le chemin d'un programme tel qu'il a
// été lancé : sous sa forme longue (« \\?\C:\… ») s'il l'a été ainsi — relevé le 05/12/2026 sur la machine de GitHub,
// où la base de l'appli installée manquait pour cela à cette liste. La forme longue est ramenée à la forme courante.
const FROM =
  "$d = $env:PECULE_CHEMIN.TrimEnd('\\') + '\\'; Get-CimInstance Win32_Process | ForEach-Object { $c = [string]$_.ExecutablePath; if ($c.StartsWith('\\\\?\\')) { $c = $c.Substring(4) }; " +
  "if ($c -and $c.StartsWith($d, [StringComparison]::OrdinalIgnoreCase)) { Add-Member -InputObject $_ -NotePropertyName Programme -NotePropertyValue $c -PassThru } }";
/** Les programmes en service lancés depuis ce dossier. */
export const runningFrom = (dir) => lines(powershell(`${FROM} | ForEach-Object { $_.Programme }`, { PECULE_CHEMIN: dir }));
/**
 * Ce que Windows dit de ces programmes, pour comprendre un contrôle qui échoue : leur nom, le chemin qu'il leur
 * connaît, celui que rend une autre lecture, et le début de leur ligne de commande.
 */
export const programsOf = (pids) =>
  lines(
    powershell(
      "$env:PECULE_PIDS -split ',' | ForEach-Object { $p = Get-CimInstance Win32_Process -Filter ('ProcessId = ' + [int]$_); if ($p) { $l = [string]$p.CommandLine; " +
        "[pscustomobject]@{ pid = $p.ProcessId; nom = $p.Name; chemin = $p.ExecutablePath; autre = (Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue).Path; commande = $l.Substring(0, [Math]::Min(160, $l.Length)) } | ConvertTo-Json -Compress } }",
      { PECULE_PIDS: pids.filter(Boolean).join(",") },
    ),
  ).flatMap((line) => {
    try {
      return [JSON.parse(line)];
    } catch {
      return [];
    }
  });
/** Arrête ce qui tourne encore depuis ce dossier (la fin d'un essai qui a échoué en route). */
export const stopFrom = (dir) => void powershell(`${FROM} | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`, { PECULE_CHEMIN: dir });

/**
 * Le navigateur des essais d'écran : le moteur de la fenêtre de l'appli — WebKit sur Mac et sous Linux (là, celui
 * que Playwright fournit : `pnpm exec playwright-core install --with-deps webkit`), celui d'Edge sous Windows
 * (WebView2) ; « --chromium » demande Chrome. `engines` : ce que donne playwright-core.
 */
export function browserChoice(argv, engines) {
  if (argv.includes("--chromium")) return { engine: engines.chromium, options: { channel: "chrome" }, name: "Chrome" };
  if (WINDOWS) return { engine: engines.chromium, options: { channel: "msedge" }, name: "Edge" };
  return { engine: engines.webkit, options: {}, name: "WebKit" };
}
