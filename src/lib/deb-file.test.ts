import { describe, expect, it } from "vitest";
import { arMembers, debData } from "./deb-file.ts";

const bytes = (text: string): Uint8Array => Uint8Array.from(text, (sign) => sign.charCodeAt(0));
const text = (data: Uint8Array): string => String.fromCharCode(...data);

/** Une archive « ar » : son signe, puis chaque membre sous son en-tête de soixante octets. */
function archive(members: [string, string][]): Uint8Array {
  let out = "!<arch>\n";
  for (const [name, data] of members) out += `${name.padEnd(16)}${"1700000000".padEnd(12)}${"0".padEnd(6)}${"0".padEnd(6)}${"100644".padEnd(8)}${String(data.length).padEnd(10)}\`\n${data}${data.length % 2 ? "\n" : ""}`;
  return bytes(out);
}

describe("ce que porte un paquet de Debian", () => {
  const deb = archive([["debian-binary", "2.0\n"], ["control.tar.xz", "renseignements"], ["data.tar.xz", "les fichiers"]]);

  it("lit les membres de l'archive, dans l'ordre, un membre de taille impaire compris", () => {
    const members = arMembers(archive([["debian-binary", "2.0\n"], ["impair", "abc"], ["nom-gnu/", "suite"]]));
    expect(members?.map((member) => [member.name, text(member.data)])).toEqual([["debian-binary", "2.0\n"], ["impair", "abc"], ["nom-gnu", "suite"]]);
  });

  it("rend l'archive des fichiers, telle que le paquet la porte", () => {
    const data = debData(deb);
    expect(data?.name).toBe("data.tar.xz");
    expect(text(data!.data)).toBe("les fichiers");
    expect(debData(archive([["debian-binary", "2.0\n"], ["control.tar.zst", "r"], ["data.tar.zst", "f"]]))?.name).toBe("data.tar.zst");
    expect(debData(archive([["debian-binary", "2.0\n"], ["control.tar.gz", "r"], ["data.tar", "f"]]))?.name).toBe("data.tar");
  });

  it("ne prend pas pour un paquet de Debian une autre archive, ni autre chose", () => {
    expect(debData(archive([["libaio.o", "du code"], ["data.tar.xz", "f"]]))).toBeNull();
    expect(debData(archive([["debian-binary", "3.0\n"], ["data.tar.xz", "f"]]))).toBeNull();
    expect(debData(archive([["debian-binary", "2.0\n"], ["control.tar.xz", "r"]]))).toBeNull();
    expect(debData(archive([["debian-binary", "2.0\n"], ["data.tar.xz.sig", "s"]]))).toBeNull();
    expect(arMembers(bytes("PK\u0003\u0004 une archive zip"))).toBeNull();
    expect(arMembers(new Uint8Array(0))).toBeNull();
  });

  it("refuse une archive coupée plutôt que d'en rendre un morceau", () => {
    const whole = arMembers(deb)!.map((member) => [member.name, text(member.data)]);
    for (let size = 9; size < deb.byteLength; size++) {
      // Coupée au milieu d'un membre, elle est refusée ; coupée juste entre deux, c'est une archive plus courte —
      // jamais un membre amputé. Et un paquet qui n'a plus ses fichiers n'en est plus un.
      const cut = arMembers(deb.subarray(0, size));
      if (cut) expect(cut.map((member) => [member.name, text(member.data)]), String(size)).toEqual(whole.slice(0, cut.length));
      expect(debData(deb.subarray(0, size)), String(size)).toBeNull();
    }
    // Un en-tête qui annonce plus que le fichier, ou qui n'est pas terminé par ses deux signes.
    const longer = deb.slice();
    longer.set(bytes("9999"), 8 + 48);
    expect(arMembers(longer)).toBeNull();
    const broken = deb.slice();
    broken[8 + 58] = 0x20;
    expect(arMembers(broken)).toBeNull();
    // Une vue posée au milieu d'un tampon plus grand se lit comme le fichier seul.
    const wider = new Uint8Array(deb.byteLength + 20);
    wider.set(deb, 10);
    expect(debData(wider.subarray(10, 10 + deb.byteLength))?.name).toBe("data.tar.xz");
  });
});
