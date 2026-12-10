# Contribuer à Pécule

[Read in English](CONTRIBUTING.md)

Merci de ton intérêt. Pécule est un projet personnel, tenu sur du temps libre : les corrections et les petites
améliorations sont les bienvenues ; pour une fonction nouvelle, ouvre d'abord un ticket pour en parler
([proposer une idée](https://github.com/Enki-Engineer/pecule/issues/new?template=idee.md)).

Le code, ses commentaires et les messages de commit sont en français ; un ticket ou une demande de fusion s'écrit en
français ou en anglais.

## Là où un coup de main compte le plus

Pas besoin d'écrire du code pour aider.

- **Essayer l'appli de bureau sur ton ordinateur, et dire ce que tu y trouves.** L'appli pour Linux est toute
  neuve (version 1.112.0) : elle a été essayée sur Ubuntu 22.04, 24.04 et 26.04, sous X11 et sous Wayland, sur des machines sans
  écran — jamais encore par une main devant un vrai bureau (GNOME, KDE Plasma, Cinnamon, Xfce), ni en entier sur
  une autre distribution : sur Debian, Fedora, openSUSE et Arch, seules ses pièces (Node, MySQL) ont été lancées.
  L'appli pour Windows est récente elle aussi (version 1.111.0) : essayée sur Windows 11 et sur Windows Server
  2025, jamais sur Windows 10, avec un clavier français et un clavier américain, sur un seul écran. Un retour venu
  d'ailleurs — une autre distribution, un autre bureau, Windows 10, deux écrans, une autre échelle d'affichage, un
  autre clavier — vaut beaucoup. Il en va de même de l'appli pour Mac
  ([signaler un problème](https://github.com/Enki-Engineer/pecule/issues/new?template=probleme.md)).
- **Relire une traduction.** L'anglais, l'allemand, l'italien et l'espagnol sont écrits en même temps que le
  français : une tournure qui sonne faux dans ta langue est une correction bienvenue (`src/i18n/<langue>.ts`).
- **Ajouter ce qui a une place connue.** Une marque que Pécule ne reconnaît pas dans un libellé bancaire, une
  devise, un pays, un exchange crypto, un type de document lu par l'import massif, un article du manuel : le tableau
  « Étendre Pécule », à la fin de [`CLAUDE.md`](CLAUDE.md), dit où va chacun.
- **Ce qui arrive.** Des connecteurs vers les grandes enseignes, comme Amazon, pour récupérer les factures
  automatiquement, sont en projet. Si tu veux y aider, ouvre d'abord un ticket : la façon de faire vaut d'être
  convenue avant le code.

## Mettre le projet en route

Il faut Node.js 24, pnpm et Docker (pour la base de données locale).

```sh
pnpm install
pnpm local base        # MariaDB dans Docker, sur 127.0.0.1:3316
pnpm local dev         # http://localhost:3210, rechargement à chaud
```

Au premier lancement, l'appli demande le code d'installation : c'est `API_TOKEN` dans `.env.dev.local`.
Le mode démo (Réglages → Mode démo) remplit l'appli d'une famille fictive.

## Avant d'envoyer une demande de fusion

```sh
pnpm lint && pnpm test && pnpm build
```

- Les règles du code sont dans [`CLAUDE.md`](CLAUDE.md) (elles valent pour les humains comme pour les agents) et
  l'organisation du projet dans [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).
- **Tout texte affiché passe par `t()`** et sa traduction dans les quatre autres langues est ajoutée dans la même
  demande (`pnpm i18n:manquants` liste ce qui manque ; un test échoue sinon).
- **Aucune donnée réelle** dans le code, les tests ou les exemples : la famille de la démo (Alex, Camille, Léo ;
  Nantes, Angers) sert partout.
- **Le manuel suit l'appli** (`src/lib/manual/`) : une fonction ajoutée, déplacée ou renommée se reporte dans son
  article, dans la même demande. Le nom d'un bouton ou d'un écran s'y écrit `[[texte passé à t()]]` (un test échoue
  s'il n'existe plus).
- Un écran modifié se regarde dans une fenêtre de la taille d'un téléphone et dans celle d'un ordinateur, en clair
  et en sombre : la page d'un écran est plus étroite que la fenêtre (le menu et le panneau de l'assistant prennent
  leur part).
- Une modification du schéma vient avec sa migration (`pnpm db:generate --name …`) et le schéma de départ régénéré
  (`pnpm local base && pnpm db:initial`). Rien n'est propre à un moteur de base de données : les contrôles
  installent et interrogent Pécule sur MariaDB et sur MySQL.
- `dependencies` ne porte que ce que le serveur charge en service ; ce qui sert à construire l'écran va dans
  `devDependencies` (le build refuse un paquet mal rangé). Une étape d'installation ajoutée se reporte dans
  [`AGENTS.md`](AGENTS.md) et dans la compétence `skills/pecule/SKILL.md` (un test les relit).
- Ce qui change pour un foyer ou pour celui qui héberge s'écrit dans [`CHANGELOG.md`](CHANGELOG.md). Les versions
  sont publiées par les mainteneurs (étiquette `vX.Y.Z`, voir « Versions et publication » dans `CLAUDE.md`).

Une demande de fusion joue le flux « Contrôles » : lint, tests, build, et une installation neuve — sur MariaDB et
sur MySQL, avec Docker et depuis l'archive prête à l'emploi.

## Travailler sur l'appli de bureau

L'appli de bureau, pour Mac, pour Windows et pour Linux, vit dans `bureau/`. C'est le même Pécule : un superviseur
(`scripts/bureau.mjs`, Node seul) lance la base et le serveur sur l'ordinateur, et une petite coque Tauri
(`bureau/src-tauri`, en Rust) les montre dans une fenêtre. **La plupart des changements n'en demandent rien** : un
écran s'écrit et s'essaie dans le navigateur, comme plus haut, et l'appli le reprend.

Quand un changement touche bien à la coque ou au superviseur :

```sh
node bureau/fabriquer.mjs --preparer                              # Node, MySQL et Pécule mis en place pour la coque
cargo test --locked --manifest-path bureau/src-tauri/Cargo.toml   # les règles de la coque, sur tout système
node bureau/fabriquer.mjs                                         # l'appli telle qu'elle est livrée
```

- Il faut Rust ; sous Windows, les outils de compilation C++ de Microsoft ; sous Linux, les paquets de
  développement de GTK et de WebKitGTK (le flux `.github/workflows/bureau-linux.yml` les nomme). `fabriquer.mjs`
  fabrique `Pécule.app` sur un Mac à puce Apple, l'installateur, `Pecule-windows-setup.exe`, sur un Windows 64 bits,
  et le fichier `Pecule-linux-x86_64.AppImage` sur un Linux 64 bits — celui qui est publié l'est dans un Ubuntu
  22.04, pour s'ouvrir sur les systèmes sortis depuis. Node et MySQL sont téléchargés chez leurs éditeurs et tenus
  par leur empreinte (`bureau/pieces.json`).
- **Ce qui diffère d'un système à l'autre se garde** — `process.platform === "win32"` ou `"linux"` dans le
  superviseur, `cfg(windows)`, `cfg(unix)` et `cfg(target_os = "linux")` dans la coque — et une règle qui peut être
  pure l'est (`src/lib/desktop.ts`, ou du Rust sous `cfg(any(windows, test))`, `cfg(any(target_os = "linux", test))`) :
  elle s'essaie alors sur tout système, un Mac compris.
- La page ne reçoit aucune API de la coque : ce qu'un écran demande à la fenêtre, et ce qu'un menu demande à un
  écran, passe par les quelques portes décrites dans `CLAUDE.md` (« Installation »). Un texte de la coque (menus,
  dialogues) se déclare dans `src/lib/desktop-texts.ts` et se traduit comme les autres. À l'écran, l'appli de bureau
  a ses mots — « cet ordinateur », jamais « le serveur » (`useDesktop()`).
- Les essais de `bureau/essais/` pilotent la vraie appli dans sa fenêtre, sans personne devant l'écran. **Ceux qui
  installent pour de vrai — `installateur.mjs`, `pages.mjs`, `maj.mjs` — ne se jouent que sur une machine
  jetable** (ils demandent `--machine-jetable` et refusent un compte qui porte Pécule ou ses données) : jamais sur
  ton ordinateur. Sous Linux, la fenêtre s'essaie sous un écran à elle — Xvfb, ou un compositeur Wayland sans écran
  (`bureau/essais/lib/wayland.sh`) —, et ce qui ouvre un vrai dialogue, prend la souris, tient un service du bus de
  la session ou lance un serveur de son (`fenetre.mjs --dialogue-reel`, `--micro`) ne se joue, de même, que sur une
  machine ou dans un conteneur jetable.
- Les trois flux de l'appli — « Appli de bureau » sur un Mac, « Appli de bureau (Windows) », « Appli de bureau
  (Linux) » — fabriquent l'appli et jouent ces essais sur les machines de GitHub, depuis une branche `bureau/…` du
  dépôt : un mainteneur y pousse ton changement avant de le fusionner.
- Les applis publiées sont fabriquées, signées et publiées par les mainteneurs. Leurs guides sont
  [`docs/guide/appli-mac.md`](docs/guide/appli-mac.md), [`docs/guide/appli-windows.md`](docs/guide/appli-windows.md) et
  [`docs/guide/appli-linux.md`](docs/guide/appli-linux.md) ; « L'appli de bureau », dans `docs/ARCHITECTURE.md`, dit
  comment l'appli est faite.

## Signaler un problème

Un ticket avec : ce que tu as fait, ce que tu attendais, ce qui s'est passé, la sortie de `doctor`
(`docker compose exec pecule node scripts/doctor.mjs`, ou `node scripts/doctor.mjs`). Pour l'appli de bureau, dis
quel système et quelle version de ce système, la version de Pécule (« À propos de Pécule ») et — quand l'appli dit
qu'elle n'a pas pu démarrer, ou que Pécule s'est arrêté — les lignes qu'elle montre sous « Détail technique »
(relis-les d'abord : elles peuvent nommer un dossier de ton ordinateur). **Ne joins jamais de vraies données
bancaires** : le mode démo permet presque toujours de reproduire. Une faille de sécurité ne se signale pas par un
ticket public : voir [`SECURITY.fr.md`](SECURITY.fr.md).

En contribuant, tu acceptes que ta contribution soit publiée sous la licence du projet (AGPL-3.0-only).
