import { describe, expect, it } from "vitest";
import { afterClose, CLOSE_KEPT_MS, closedMember, keptClose } from "./welcome-close";

describe("la fin de la présentation de bienvenue, retenue par l'onglet", () => {
  it("ne lit dans ce que l'onglet a gardé qu'un membre, et pas longtemps", () => {
    const now = 1_800_000_000_000;
    expect(closedMember(keptClose(7, now), now)).toBe(7);
    expect(closedMember(keptClose(120, now), now + 30_000)).toBe(120);
    // Passé deux minutes, ce n'est plus cette course : un autre Pécule, ouvert dans la même fenêtre, a ses membres.
    expect(closedMember(keptClose(7, now), now + CLOSE_KEPT_MS)).toBeNull();
    // Une horloge qui recule ne rajeunit rien.
    expect(closedMember(keptClose(7, now), now - 1)).toBeNull();
    for (const kept of [null, undefined, "", "7", "0:5", "-3:5", "7.5:5", "07:5", "7:", ":5", "abc", "7:abc", "7:5:9", `99999999999999999999:${now}`]) expect(closedMember(kept, now), String(kept)).toBeNull();
  });

  it("ne renvoie pas à la présentation le membre qui vient de la fermer, et le redit au serveur", () => {
    // La page rechargée par la sortie de secours lit son identité avant que le serveur ait noté la nouvelle.
    const early = { user: { id: 7, name: "Alex", welcome: true }, desktop: true };
    const seen = afterClose(early, 7);
    expect(seen).toEqual({ me: { user: { id: 7, name: "Alex", welcome: false }, desktop: true }, tellAgain: true, known: false });
    // L'identité lue n'est pas retouchée sur place.
    expect(early.user.welcome).toBe(true);
  });

  it("laisse l'onglet oublier ce que le serveur sait", () => {
    const noted = { user: { id: 7, welcome: false } };
    expect(afterClose(noted, 7)).toEqual({ me: noted, tellAgain: false, known: true });
    expect(afterClose({ user: { id: 7 } }, 7).known).toBe(true);
  });

  it("ne change rien pour un autre membre, ni sans session, ni quand rien n'a été fermé", () => {
    const camille = { user: { id: 8, welcome: true } };
    expect(afterClose(camille, 7)).toEqual({ me: camille, tellAgain: false, known: false });
    expect(afterClose(camille, null)).toEqual({ me: camille, tellAgain: false, known: false });
    expect(afterClose({ user: null }, 7)).toEqual({ me: { user: null }, tellAgain: false, known: false });
    expect(afterClose({}, 7)).toEqual({ me: {}, tellAgain: false, known: false });
  });
});
