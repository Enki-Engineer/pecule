/*
 * Le dépôt d'un document d'où qu'on soit : ses règles. La coquille les applique (src/client/components/
 * DropAnywhere.tsx), le Coffre reçoit les fichiers (src/client/deposit.ts).
 */

/**
 * Ce qu'on glisse sur la fenêtre porte-t-il des fichiers ? (`DataTransfer.types` : le navigateur n'en dit pas plus
 * avant le dépôt.) `held` : la fenêtre de l'appli de bureau tient ces fichiers et l'a écrit sur la page — dans
 * l'appli pour Linux, où le moteur de la fenêtre ne dit plus à une page les fichiers d'un glisser.
 */
export const carriesFiles = (types: Iterable<string> | null | undefined, held = false): boolean => held || (!!types && [...types].includes("Files"));

/**
 * À qui va ce qu'on glisse sur la fenêtre. « zone » : un endroit de l'écran le prend déjà lui-même — l'assistant
 * pour une pièce jointe, le guide de la banque pour une clé — et l'a dit (`prevented` : il a retenu l'évènement
 * avant qu'il arrive à la fenêtre). « coffre » : personne ne l'a pris, la page le remet au Coffre. Rien : ce n'est
 * pas un fichier — un texte, un lien, une carte que l'écran déplace.
 */
export function dropGoesTo(types: Iterable<string> | null | undefined, prevented: boolean, held = false): "zone" | "coffre" | null {
  if (!carriesFiles(types, held)) return null;
  return prevented ? "zone" : "coffre";
}

/** Le temps sans survol après lequel le fichier est tenu pour sorti de la fenêtre : un navigateur redit le survol plusieurs fois par seconde (Firefox, le plus lent, toutes les 350 ms). */
export const DROP_HOVER_MS = 600;

/** L'écran du Coffre, où vont les fichiers déposés. */
export const VAULT_PATH = "/documents";

/**
 * Est-on devant la liste du Coffre, qui prend les fichiers remis ? Un lot qu'on relit (`?lot=`) en a pris la place :
 * des fichiers remis là attendraient sans rien dire, pour partir d'un coup au retour à la liste.
 */
export const atVaultList = (pathname: string, search: string): boolean => pathname === VAULT_PATH && !new URLSearchParams(search).has("lot");

/** Un fichier pris d'un dépôt ou d'un choix, sous son chemin — celui du dossier déposé quand il y en a un. */
export type Picked = { path: string; file: File };

/** Une entrée d'un dépôt, telle que le navigateur la donne (`webkitGetAsEntry`) : un fichier, ou un dossier à parcourir. */
export type DropEntry = {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file?: (ok: (f: File) => void, ko: (e: unknown) => void) => void;
  createReader?: () => { readEntries: (ok: (list: DropEntry[]) => void, ko: (e: unknown) => void) => void };
};
/** Ce qu'on lit d'un dépôt (`DataTransfer`). */
export type Dropped = { items: Iterable<{ webkitGetAsEntry?: () => unknown }>; files: Iterable<File> };

async function walk(entry: DropEntry, base: string, out: Picked[]): Promise<void> {
  const path = base ? `${base}/${entry.name}` : entry.name;
  if (entry.isFile && entry.file) {
    const file = await new Promise<File>((ok, ko) => entry.file!(ok, ko));
    out.push({ path, file });
  } else if (entry.isDirectory && entry.createReader) {
    const reader = entry.createReader();
    // Un dossier se lit par paquets : on redemande jusqu'à ce qu'il n'y ait plus rien.
    for (;;) {
      const list = await new Promise<DropEntry[]>((ok, ko) => reader.readEntries(ok, ko));
      if (!list.length) break;
      for (const child of list) await walk(child, path, out);
    }
  }
}

/**
 * Fichiers d'un dépôt (glisser-déposer) : les dossiers sont parcourus en entier, chemins gardés. Un dépôt ne se lit
 * que pendant son évènement : tout ce qu'il porte est relevé avant la première attente. Une entrée qui ne se lit
 * pas — un fichier sans chemin sur le disque, glissé depuis une autre appli — ne fait pas perdre le dépôt : le
 * fichier relevé d'abord est pris à sa place, et ce qui a été lu d'un dossier est gardé.
 */
export async function droppedFiles(data: Dropped): Promise<Picked[]> {
  const flat: Picked[] = [...data.files].map((file) => ({ path: file.name, file }));
  const entries = [...data.items].map((item) => (item.webkitGetAsEntry?.() ?? null) as DropEntry | null);
  // Un navigateur qui ne donne pas d'entrées : les fichiers, tels quels.
  if (!entries.some(Boolean)) return flat;
  const out: Picked[] = [];
  for (const entry of entries) {
    if (!entry) continue;
    const got: Picked[] = [];
    await walk(entry, "", got).catch(() => {
      const same = entry.isFile ? flat.find((f) => f.path === entry.name) : undefined;
      if (same) got.push(same);
    });
    out.push(...got);
  }
  return out;
}

/**
 * Les fichiers que la fenêtre de l'appli rend d'un glisser qu'elle a tenu, sous les chemins qu'elle a dits (`paths` :
 * un par fichier, dans le même ordre, depuis ce qui a été lâché — « Papiers/2026/a.txt » pour un dossier
 * « Papiers »). Un choix de fichiers ne porte que des noms : c'est ce qui garde les sous-dossiers d'un dossier
 * lâché. Un chemin n'est retenu que s'il finit par le nom de son fichier et ne sort pas de ce qui a été lâché ; au
 * moindre doute — un chemin de trop, un nom qui ne correspond pas —, chaque fichier garde son nom seul.
 */
export function heldPicked<F extends { name: string }>(files: F[], paths: unknown): { path: string; file: F }[] {
  const said = Array.isArray(paths) && paths.length === files.length ? paths : [];
  const sound = said.every((path, i) => {
    if (typeof path !== "string" || path.includes("\\")) return false;
    const parts = path.split("/");
    return parts.at(-1) === files[i]!.name && parts.every((part) => part !== "" && part !== "." && part !== "..");
  });
  return files.map((file, i) => ({ path: sound && said.length ? (said[i] as string) : file.name, file }));
}

/**
 * Des chemins tous différents : deux fichiers du même nom, pris dans deux dossiers et déposés ensemble, ne se
 * confondent pas à l'envoi, qui retrouve chaque fichier par son chemin. Le second devient « nom (2).pdf ». Des
 * fichiers remis à l'appli par son icône arrivent sans leur dossier : c'est là que le cas se présente.
 */
export function uniquePaths<T extends { path: string }>(picked: T[]): T[] {
  const seen = new Set<string>();
  return picked.map((one) => {
    let path = one.path;
    for (let n = 2; seen.has(path.toLowerCase()); n++) path = one.path.replace(/(\.[^./]*)?$/, (ext) => ` (${n})${ext}`);
    seen.add(path.toLowerCase());
    return path === one.path ? one : { ...one, path };
  });
}
