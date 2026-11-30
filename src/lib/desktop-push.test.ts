import { describe, expect, it } from "vitest";
import { asDesktopDevice, asQueue, desktopEndpoint, DESKTOP_QUEUE_MAX, emptyQueue, isDesktopEndpoint, pendingAfter, queued } from "./desktop-push.ts";

const DEVICE = "0123456789abcdef0123456789abcdef";

describe("appareil de l'appli de bureau", () => {
  it("ne reconnaît que l'identifiant que l'appli se tire", () => {
    expect(asDesktopDevice(DEVICE)).toBe(DEVICE);
    for (const other of ["", "abc", DEVICE.toUpperCase(), `${DEVICE}0`, `${DEVICE.slice(1)}/`, 12, null]) expect(asDesktopDevice(other)).toBeNull();
  });
  it("a son adresse à elle, qu'aucun service de notification ne porte", () => {
    expect(desktopEndpoint(DEVICE)).toBe(`pecule-bureau://${DEVICE}`);
    expect(isDesktopEndpoint(desktopEndpoint(DEVICE))).toBe(true);
    for (const other of ["https://push.exemple.invalid/abc", "pecule-bureau://", "pecule-bureau://../x", `pecule-bureau://${DEVICE}/x`]) expect(isDesktopEndpoint(other)).toBe(false);
  });
});

describe("file des notifications de l'appli", () => {
  it("numérote ce qu'elle reçoit et ne garde que les dernières", () => {
    let queue = emptyQueue();
    for (let i = 1; i <= DESKTOP_QUEUE_MAX + 5; i++) queue = queued(queue, { title: `Notification ${i}`, body: "", url: "/echeancier" });
    expect(queue.last).toBe(DESKTOP_QUEUE_MAX + 5);
    expect(queue.items).toHaveLength(DESKTOP_QUEUE_MAX);
    expect(queue.items[0].id).toBe(6);
    expect(queue.items.at(-1)).toEqual({ id: DESKTOP_QUEUE_MAX + 5, title: `Notification ${DESKTOP_QUEUE_MAX + 5}`, body: "", url: "/echeancier" });
  });
  it("ne garde qu'un lien qui mène dans Pécule", () => {
    const url = (given?: string) => queued(emptyQueue(), { title: "Titre", body: "", url: given }).items[0].url;
    expect(url("/operations?nature=prelevement")).toBe("/operations?nature=prelevement");
    for (const other of [undefined, "https://ailleurs.exemple.invalid/", "//ailleurs.exemple.invalid", "/a/../b", "/a b", "operations"]) expect(url(other)).toBe("/");
  });
  it("rend ce que l'appli n'a pas encore relevé, et rien à sa première relève", () => {
    let queue = emptyQueue();
    for (const title of ["Une", "Deux", "Trois"]) queue = queued(queue, { title, body: "" });
    expect(pendingAfter(queue, null)).toEqual({ notifications: [], last: 3 });
    expect(pendingAfter(queue, 1).notifications.map((n) => n.title)).toEqual(["Deux", "Trois"]);
    expect(pendingAfter(queue, 3)).toEqual({ notifications: [], last: 3 });
    // Une appli qui a relevé plus loin que la file (base restaurée) repart de son état, sans rien rejouer.
    expect(pendingAfter(queue, 40)).toEqual({ notifications: [], last: 3 });
  });
  it("relit une file gardée, et repart de zéro si elle n'en a plus la forme", () => {
    const queue = queued(queued(emptyQueue(), { title: "Une", body: "" }), { title: "Deux", body: "texte" });
    expect(asQueue(JSON.parse(JSON.stringify(queue)))).toEqual(queue);
    for (const broken of [null, "abîmé", { last: "x", items: [] }, { last: 2 }]) expect(asQueue(broken)).toEqual(emptyQueue());
    expect(asQueue({ last: 1, items: [{ id: 5, title: "Seule", body: "", url: "/" }, { id: "x" }] })).toEqual({ last: 5, items: [{ id: 5, title: "Seule", body: "", url: "/" }] });
  });
});
