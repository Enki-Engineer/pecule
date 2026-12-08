// Ce que Linux dit des sockets qui écoutent, lu dans le texte de « /proc/net/tcp » et de « /proc/net/tcp6 ». Les
// essais de l'appli de bureau s'en servent pour contrôler que le serveur n'écoute que sur la machine et que la base
// n'a aucun port (bureau/essais/lib/systeme.mjs) : ces fichiers sont là sur tout Linux, alors que « lsof » ou « ss »
// ne le sont pas toujours — et un contrôle joué sans son outil passait sans rien avoir regardé. Syntaxe effaçable.

/** Un socket qui écoute : son adresse (« 127.0.0.1 », « ::1 »), son port, et le numéro que Linux lui donne. */
export type Listener = { address: string; port: number; inode: number };

/** Les octets d'un groupe de huit chiffres, remis dans l'ordre du réseau : Linux écrit chaque mot à l'envers. */
const word = (hex: string): number[] => [6, 4, 2, 0].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));

/** Une adresse IPv6 telle qu'on l'écrit : groupes sans zéros de tête, la plus longue suite de zéros repliée. */
function six(bytes: number[]): string {
  const groups = Array.from({ length: 8 }, (_, i) => (bytes[2 * i]! << 8) | bytes[2 * i + 1]!);
  let [start, length] = [-1, 1];
  for (let i = 0; i < 8; i++) {
    let end = i;
    while (end < 8 && groups[end] === 0) end++;
    if (end - i > length) [start, length] = [i, end - i];
  }
  const hex = (list: number[]): string => list.map((group) => group.toString(16)).join(":");
  return start < 0 ? hex(groups) : `${hex(groups.slice(0, start))}::${hex(groups.slice(start + length))}`;
}

/**
 * Les sockets TCP qui écoutent, d'après le texte de « /proc/net/tcp » ou de « /proc/net/tcp6 » : une ligne par
 * socket — son adresse et son port en chiffres hexadécimaux, son état (« 0A » : il écoute), son numéro en dixième
 * place. Une ligne qui n'a pas cette forme est passée : c'est l'en-tête, ou ce n'est pas un socket.
 */
export function procListeners(text: string): Listener[] {
  const found: Listener[] = [];
  for (const line of text.split("\n")) {
    const fields = line.trim().split(/\s+/);
    const local = /^([0-9A-Fa-f]{8}|[0-9A-Fa-f]{32}):([0-9A-Fa-f]{4})$/.exec(fields[1] ?? "");
    if (!local || fields[3]?.toUpperCase() !== "0A" || !/^\d+$/.test(fields[9] ?? "")) continue;
    const bytes = (local[1]!.match(/.{8}/g) ?? []).flatMap(word);
    found.push({ address: bytes.length === 4 ? bytes.join(".") : six(bytes), port: Number.parseInt(local[2]!, 16), inode: Number(fields[9]) });
  }
  return found;
}

/** Un socket qui écoute, écrit « adresse:port » — une adresse IPv6 entre crochets. */
export const listenerText = (listener: Listener): string => `${listener.address.includes(":") ? `[${listener.address}]` : listener.address}:${listener.port}`;
