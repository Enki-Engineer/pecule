import { describe, expect, it } from "vitest";
import { CONTENT_MIN, fitSize, sideMenuRoom } from "./page-room.ts";

/** Largeur de la page pour une fenêtre : menu de l'appli (228, ou 60 replié), marges (2 × 32), barre de défilement (10), panneau de l'assistant (400). */
const page = (window: number, { rail = false, panel = false } = {}) => window - (rail ? 60 : 228) - 64 - 10 - (panel ? 400 : 0);

describe("menu d'un écran à côté de son contenu", () => {
  const SETTINGS = 236;
  const MANUAL = 264;

  it("le contenu garde au moins la largeur d'un téléphone", () => {
    expect(sideMenuRoom(SETTINGS) - SETTINGS - 32).toBe(CONTENT_MIN);
    expect(CONTENT_MIN).toBeGreaterThanOrEqual(393 - 2 * 16);
  });

  it("une fenêtre de 1024 points garde le menu à côté, comme avant", () => {
    expect(page(1024)).toBeGreaterThanOrEqual(sideMenuRoom(SETTINGS));
    expect(page(1024)).toBeGreaterThanOrEqual(sideMenuRoom(MANUAL));
  });

  it("une fenêtre de 800 ou de 900 points le replie : le contenu n'aurait que 230 ou 330 points", () => {
    expect(page(800)).toBeLessThan(sideMenuRoom(SETTINGS));
    expect(page(900)).toBeLessThan(sideMenuRoom(SETTINGS));
    expect(page(800)).toBeLessThan(sideMenuRoom(MANUAL));
  });

  it("le panneau de l'assistant ouvert dans une fenêtre de 1280 points le replie aussi", () => {
    expect(page(1280, { panel: true })).toBe(578);
    expect(page(1280, { panel: true })).toBeLessThan(sideMenuRoom(SETTINGS));
    expect(page(1440, { panel: true })).toBeGreaterThanOrEqual(sideMenuRoom(SETTINGS));
  });

  it("le menu de l'appli replié rend la place : à 900 points, le menu de l'écran revient à côté", () => {
    expect(page(900, { rail: true })).toBeGreaterThanOrEqual(sideMenuRoom(SETTINGS));
    expect(page(800, { rail: true })).toBeGreaterThanOrEqual(sideMenuRoom(SETTINGS));
  });
});

describe("corps d'un chiffre dans sa tuile", () => {
  it("ne change rien à un chiffre qui tient", () => {
    expect(fitSize(28, 150, 186)).toBe(28);
    expect(fitSize(21, 106, 106)).toBe(21);
  });

  it("réduit à proportion un chiffre trop long, et il tient", () => {
    // « 1 128,59 €/mois » en 28 points demande 203 points dans une tuile qui en a 186.
    const size = fitSize(28, 203, 186);
    expect(size).toBe(25.6);
    expect((203 * size) / 28).toBeLessThanOrEqual(186);
    // Un million sur un téléphone de 320 points : 116 points à écrire dans 106.
    expect(fitSize(21, 116, 106)).toBe(19.1);
  });

  it("s'arrête à un corps qui se lit encore", () => {
    expect(fitSize(21, 400, 100)).toBe(13);
    expect(fitSize(21, 400, 100, 15)).toBe(15);
  });

  it("ne réduit rien dans une tuile sans largeur (écran masqué)", () => {
    expect(fitSize(28, 203, 0)).toBe(28);
  });
});
