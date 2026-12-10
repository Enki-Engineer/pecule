import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { shellVersion } from "./desktop.ts";
import { LINUX_FILES, MAC_FILES, RELEASE_FILES, WINDOWS_FILES } from "./release-notes.ts";
import { appCarried, appSystems, noticeActions, noticeOnScreen, noticeShown, noticeTargets, type NoticeFacts } from "./update-notice.ts";

const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");

/** Un serveur à jour, un membre ordinaire, un navigateur : rien à annoncer tant qu'un fait ne change pas. */
const facts = (over: Partial<NoticeFacts> = {}): NoticeFacts => ({ latest: "1.99.0", server: "1.99.0", install: "docker", admin: false, shell: null, ...over });

describe("annonce d'une version plus récente : qui est prévenu, et de quoi", () => {
  it("rien à dire quand tout est à jour, ou quand le serveur ne connaît aucune version publiée", () => {
    expect(noticeTargets(facts())).toBeNull();
    expect(noticeTargets(facts({ admin: true, shell: "1.99.0" }))).toBeNull();
    expect(noticeTargets(facts({ latest: null, server: "1.0.0", admin: true, shell: "1.0.0" }))).toBeNull();
    expect(noticeTargets(facts({ latest: "pas une version", server: "1.0.0", admin: true }))).toBeNull();
  });

  it("un serveur en retard n'est dit qu'à l'administrateur, avec la façon dont il est installé", () => {
    expect(noticeTargets(facts({ server: "1.97.0", admin: true }))).toEqual({ version: "1.99.0", app: null, server: { current: "1.97.0", install: "docker" } });
    expect(noticeTargets(facts({ server: "1.97.0", admin: true, install: "node" }))?.server).toEqual({ current: "1.97.0", install: "node" });
    // Un autre membre n'apprend ni la version en service, ni qu'une mise à jour attend le serveur.
    expect(noticeTargets(facts({ server: "1.97.0" }))).toBeNull();
  });

  it("une appli de bureau en retard est dite à tout membre, sans rien révéler du serveur", () => {
    const told = noticeTargets(facts({ shell: "1.97.1" }));
    expect(told).toEqual({ version: "1.99.0", app: { current: "1.97.1" }, server: null });
    // Le serveur est lui aussi en retard : un membre ordinaire n'en sait toujours rien.
    expect(noticeTargets(facts({ server: "1.90.0", shell: "1.97.1" }))).toEqual(told);
  });

  it("reliée à un Pécule en ligne en retard, l'administrateur apprend les deux : ils ne se mettent pas à jour ensemble", () => {
    expect(noticeTargets(facts({ server: "1.98.0", admin: true, shell: "1.97.1" }))).toEqual({ version: "1.99.0", app: { current: "1.97.1" }, server: { current: "1.98.0", install: "docker" } });
    // Le serveur est à jour, l'appli non : c'est elle seule qui est annoncée.
    expect(noticeTargets(facts({ admin: true, shell: "1.97.1" }))).toEqual({ version: "1.99.0", app: { current: "1.97.1" }, server: null });
  });

  it("l'appli de bureau qui porte son Pécule n'a qu'une chose à mettre à jour : elle-même", () => {
    expect(noticeTargets(facts({ install: "bureau", server: "1.97.1", admin: true, shell: "1.97.1" }))).toEqual({ version: "1.99.0", app: { current: "1.97.1" }, server: null });
    // Un navigateur ouvert sur ce Pécule, sans la fenêtre : l'administrateur garde le chemin des réglages.
    expect(noticeTargets(facts({ install: "bureau", server: "1.97.1", admin: true }))).toEqual({ version: "1.99.0", app: null, server: { current: "1.97.1", install: "bureau" } });
  });

  it("une version publiée sans l'appli d'un système n'est pas annoncée à sa fenêtre", () => {
    // Le serveur est à jour, la version ne porte pas l'appli de cette fenêtre : rien à lui dire.
    expect(noticeTargets(facts({ shell: "1.97.1", appFiles: false }))).toBeNull();
    // Le serveur est en retard aussi : l'administrateur l'apprend, sans bouton pour une appli qui n'aurait rien à installer.
    expect(noticeTargets(facts({ server: "1.98.0", admin: true, shell: "1.97.1", appFiles: false }))).toEqual({ version: "1.99.0", app: null, server: { current: "1.98.0", install: "docker" } });
    // L'appli qui porte son Pécule ne se met à jour qu'avec elle : rien, dans sa fenêtre comme dans un navigateur.
    expect(noticeTargets(facts({ install: "bureau", server: "1.97.1", admin: true, shell: "1.97.1", appFiles: false }))).toBeNull();
    expect(noticeTargets(facts({ install: "bureau", server: "1.97.1", admin: true, appFiles: false }))).toBeNull();
    // Dit ou non dit, une version qui la porte s'annonce comme avant.
    expect(noticeTargets(facts({ shell: "1.97.1", appFiles: true }))).toEqual(noticeTargets(facts({ shell: "1.97.1" })));
  });

  it("ce qu'une version porte se lit dans ses pièces jointes : ce que l'appli de chaque système lit pour se mettre à jour", () => {
    const base = Object.values(RELEASE_FILES);
    expect(appSystems([...base, ...Object.values(MAC_FILES), ...Object.values(WINDOWS_FILES)])).toEqual(["mac", "windows"]);
    // Une version d'avant l'appli pour Windows, ou celle d'une copie du projet, ne la porte pas.
    expect(appSystems([...base, ...Object.values(MAC_FILES)])).toEqual(["mac"]);
    // L'installateur sans ce qui l'annonce ne sert pas une mise à jour.
    expect(appSystems([...base, ...Object.values(MAC_FILES), WINDOWS_FILES.setup, WINDOWS_FILES.sums])).toEqual(["mac"]);
    expect(appSystems([])).toEqual([]);
    expect(appCarried(["mac"], "mac")).toBe(true);
    expect(appCarried(["mac"], "windows")).toBe(false);
    expect(appCarried([], "mac")).toBe(false);
    // Une réponse gardée d'avant que le serveur le retienne : comme avant, la version est annoncée.
    expect(appCarried(undefined, "windows")).toBe(true);
    expect(appCarried(null, "windows")).toBe(true);
    // L'appli pour Linux est venue après les deux autres : une version d'avant elle ne la porte pas, que le serveur
    // ait retenu ce qu'une version porte ou non — rien ne lui est proposé. Elle l'est par une version qui joint ce
    // qui l'annonce.
    expect(appSystems([...base, ...Object.values(MAC_FILES), ...Object.values(WINDOWS_FILES)])).not.toContain("linux");
    expect(appCarried(["mac", "windows"], "linux")).toBe(false);
    expect(appCarried(undefined, "linux")).toBe(false);
    expect(appCarried(null, "linux")).toBe(false);
    expect(appSystems([...base, LINUX_FILES.manifest])).toEqual(["linux"]);
    expect(appCarried(["mac", "windows", "linux"], "linux")).toBe(true);
    expect(noticeTargets(facts({ shell: "1.97.1", appFiles: appCarried(undefined, "linux") }))).toBeNull();
  });

  it("une préversion n'est jamais annoncée, ni une version plus ancienne que celle qu'on a", () => {
    expect(noticeTargets(facts({ latest: "2.0.0-rc.1", server: "1.99.0", admin: true, shell: "1.99.0" }))).toBeNull();
    expect(noticeTargets(facts({ latest: "1.98.0", server: "1.99.0", admin: true, shell: "1.99.0" }))).toBeNull();
    expect(noticeTargets(facts({ latest: "v1.99.0", shell: "1.98.1" }))?.version).toBe("1.99.0");
  });

  it("la version que lit le serveur est celle que la fenêtre annonce", () => {
    const agent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) PeculeBureau/1.97.1";
    expect(noticeTargets(facts({ shell: shellVersion(agent) }))?.app).toEqual({ current: "1.97.1" });
    expect(noticeTargets(facts({ shell: shellVersion("Mozilla/5.0 (Macintosh) Safari/605.1.15") }))).toBeNull();
  });
});

describe("annonce d'une version plus récente : ses gestes", () => {
  const app = { app: { current: "1.97.1" }, server: null };
  const server = { app: null, server: { current: "1.97.0", install: "docker" as const } };
  const both = { app: app.app, server: server.server };

  it("la fenêtre installe ; un serveur renvoie à sa commande", () => {
    expect(noticeActions(app, true)).toEqual(["installer"]);
    expect(noticeActions(server, false)).toEqual(["marche"]);
    expect(noticeActions(server, true)).toEqual(["marche"]);
    expect(noticeActions(both, true)).toEqual(["installer", "marche"]);
  });

  it("sans la fenêtre, une appli en retard n'a pas de geste à proposer depuis la page", () => {
    expect(noticeActions(app, false)).toEqual([]);
    expect(noticeShown({ version: "1.99.0", ...app }, null, false)).toBe(false);
  });

  it("« Plus tard » vaut pour cette version, sur cet appareil : la suivante est annoncée de nouveau", () => {
    const notice = { version: "1.99.0", ...app };
    expect(noticeShown(notice, null, true)).toBe(true);
    expect(noticeShown(notice, "1.98.1", true)).toBe(true);
    expect(noticeShown(notice, "1.99.0", true)).toBe(false);
    expect(noticeShown({ ...notice, version: "1.99.1" }, "1.99.0", true)).toBe(true);
    expect(noticeShown(null, null, true)).toBe(false);
  });
});

describe("annonce d'une version plus récente : le message bref ne répète pas ce que l'écran montre", () => {
  const app = { app: { current: "1.97.1" }, server: null };
  const server = { app: null, server: { current: "1.97.0", install: "docker" as const } };
  const admin = { admin: true, desktop: false };

  it("sur l'accueil, la carte l'annonce : pas de message", () => {
    expect(noticeOnScreen(server, "/", admin)).toBe(true);
    expect(noticeOnScreen(app, "/", { admin: false, desktop: false })).toBe(true);
    expect(noticeOnScreen(server, "/operations", admin)).toBe(false);
  });

  it("sur l'écran des mises à jour, l'administrateur a la version sous les yeux quand c'est ce Pécule qui est en retard", () => {
    expect(noticeOnScreen(server, "/reglages/mises-a-jour", admin)).toBe(true);
    // L'appli de bureau qui porte son Pécule : c'est sur cet écran qu'elle se met à jour.
    expect(noticeOnScreen(app, "/reglages/mises-a-jour", { admin: true, desktop: true })).toBe(true);
  });

  it("reliée à un Pécule en ligne tenu à jour, l'appli en retard n'est dite nulle part sur cet écran : le message reste", () => {
    expect(noticeOnScreen(app, "/reglages/mises-a-jour", admin)).toBe(false);
    // Un autre membre n'y lit aucune version.
    expect(noticeOnScreen(app, "/reglages/mises-a-jour", { admin: false, desktop: true })).toBe(false);
    expect(noticeOnScreen(server, "/reglages/apparence", admin)).toBe(false);
  });
});

describe("annonce d'une version plus récente : ce que le code doit garder", () => {
  const route = read("src/server/routes/updates.ts");

  it("l'annonce est lue par tout membre, la version en service par l'administrateur seul", () => {
    expect(route).toMatch(/updatesApi\.get\("\/updates\/notice", requireAuth, async/);
    expect(route).toMatch(/updatesApi\.get\("\/updates", requireAdmin,/);
    expect(route).toMatch(/updatesApi\.post\("\/updates\/check", requireAdmin,/);
  });

  it("le serveur retient ce que la version porte, et l'appli de bureau ne se voit proposer que ce qu'elle peut installer", () => {
    const server = read("src/server/updates.ts");
    expect(server).toContain("apps: appSystems(parsed.data.assets.map((file) => file.name))");
    // Une réponse gardée sans ses pièces jointes est relue, même inchangée chez GitHub.
    expect(server).toContain('prev.etag && prev.latest?.apps ? { "If-None-Match": prev.etag } : {}');
    // Dans l'appli qui porte son Pécule : ni écran, ni pastille, ni notification pour une version sans elle.
    expect(server).toContain('if (installKind() === "bureau" && !appCarried(s.latest?.apps, hostSystem())) return { kind: "a-jour" };');
    expect(server).toContain('appCarried(latest?.apps, install === "bureau" ? hostSystem() : who.system)');
    // Le système de la fenêtre vient de ce qu'elle annonce, comme sa version.
    expect(route).toContain("system: shellSystem(agent)");
  });

  it("l'annonce reste fermée en démo, comme tout ce qui touche aux mises à jour", () => {
    expect(read("src/server/demo.ts")).toContain('["*", /^\\/updates/]');
  });

  it("rien ne s'installe sans la fenêtre de l'appli : la carte ne connaît que sa demande, et le chemin des réglages", () => {
    const card = read("src/client/components/UpdateNotice.tsx");
    expect(card).toContain('shellAction("maj")');
    expect(card).toContain("`${NOTICE_GUIDE}#nouvelle-version`");
    expect(read("src/client/components/UpdateSettings.tsx")).toContain('id="nouvelle-version"');
    expect(card).not.toMatch(/method:\s*"(POST|PUT|PATCH|DELETE)"/);
  });
});
