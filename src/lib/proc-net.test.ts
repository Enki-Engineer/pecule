import { describe, expect, it } from "vitest";
import { listenerText, procListeners } from "./proc-net.ts";

// Ce que rend un Linux (noyau 6) : l'en-tête, puis une ligne par socket.
const TCP = `  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode
   0: 0100007F:BB1C 00000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 48213 1 0000000000000000 100 0 0 10 0
   1: 00000000:0016 00000000:0000 0A 00000000:00000000 00:00000000 00000000     0        0 1532 1 0000000000000000 100 0 0 10 0
   2: 0100007F:BB1C 0100007F:D3A2 01 00000000:00000000 00:00000000 00000000  1000        0 48377 1 0000000000000000 20 4 30 10 -1
   3: 3500007F:0035 00000000:0000 0A 00000000:00000000 00:00000000 00000000   101        0 2210 1 0000000000000000 100 0 0 10 0
`;
const TCP6 = `  sl  local_address                         remote_address                        st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode
   0: 00000000000000000000000001000000:1F90 00000000000000000000000000000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 50011 1 0000000000000000 100 0 0 10 0
   1: 00000000000000000000000000000000:0016 00000000000000000000000000000000:0000 0A 00000000:00000000 00:00000000 00000000     0        0 1534 1 0000000000000000 100 0 0 10 0
   2: 0000000000000000FFFF00000100007F:BB1C 0000000000000000FFFF00000100007F:C001 01 00000000:00000000 00:00000000 00000000  1000        0 50020 1 0000000000000000 20 4 30 10 -1
   3: B80D0120000000000000000001000000:01BB 00000000000000000000000000000000:0000 0A 00000000:00000000 00:00000000 00000000     0        0 1777 1 0000000000000000 100 0 0 10 0
   4: 000080FE00000000FF005450D2D4BEFE:1F91 00000000000000000000000000000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 50030 1 0000000000000000 100 0 0 10 0
`;

describe("ce que Linux dit des sockets qui écoutent", () => {
  it("lit ceux qui écoutent, et eux seuls : adresse, port, numéro", () => {
    expect(procListeners(TCP)).toEqual([
      { address: "127.0.0.1", port: 47900, inode: 48213 },
      { address: "0.0.0.0", port: 22, inode: 1532 },
      { address: "127.0.0.53", port: 53, inode: 2210 },
    ]);
  });

  it("lit une adresse IPv6, dont Linux écrit chaque mot à l'envers, et replie sa plus longue suite de zéros", () => {
    expect(procListeners(TCP6).map((listener) => [listener.address, listener.port])).toEqual([["::1", 8080], ["::", 22], ["2001:db8::1", 443], ["fe80::5054:ff:febe:d4d2", 8081]]);
  });

  it("écrit un socket « adresse:port », une adresse IPv6 entre crochets", () => {
    expect(procListeners(TCP).map(listenerText)).toEqual(["127.0.0.1:47900", "0.0.0.0:22", "127.0.0.53:53"]);
    expect(procListeners(TCP6).map(listenerText).slice(0, 2)).toEqual(["[::1]:8080", "[::]:22"]);
  });

  it("ne rend rien d'un texte qui n'est pas celui-là", () => {
    expect(procListeners("")).toEqual([]);
    expect(procListeners("tcp   LISTEN 0   511   127.0.0.1:47900   0.0.0.0:*\n")).toEqual([]);
    expect(procListeners("   0: 0100007F:BB1C 00000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0\n")).toEqual([]);
    expect(procListeners("   0: 0100007F:BB1 00000000:0000 0A 0 0 0 0 0 12 1\n")).toEqual([]);
  });
});
