# Contributing to Pécule

[Lire en français](CONTRIBUTING.fr.md)

Thank you for your interest. Pécule is a personal project, maintained in spare time: fixes and small improvements
are welcome; for a new feature, open an issue first to talk about it
([suggest an idea](https://github.com/Enki-Engineer/pecule/issues/new?template=idee.md)).

The code, its comments and the commit messages are written in French; issues and pull requests are welcome in French
or in English.

## Where help is most welcome

You do not have to write code to help.

- **Try the desktop app on your computer, and say what you find.** The Linux app is brand new (version 1.112.0): it was tried on
  Ubuntu 22.04, 24.04 and 26.04, under X11 and under Wayland, on machines with no screen — never yet by a hand in
  front of a real desktop (GNOME, KDE Plasma, Cinnamon, Xfce), nor as a whole on another distribution: on Debian,
  Fedora, openSUSE and Arch, only its parts (Node, MySQL) were started. The Windows app is recent too (version
  1.111.0): tried on Windows 11 and on Windows Server 2025, never on Windows 10, with a French and a US keyboard,
  on a single screen. A report from another setup — another distribution, another desktop, Windows 10, two
  screens, another display scale, another keyboard — is worth a lot. The same goes for the Mac app
  ([report a problem](https://github.com/Enki-Engineer/pecule/issues/new?template=probleme.md)).
- **Read a translation.** English, German, Italian and Spanish are written alongside the French: a wording that
  sounds wrong in your language is a welcome fix (`src/i18n/<language>.ts`).
- **Add what has a known place.** A brand Pécule does not recognise in a bank label, a currency, a country, a crypto
  exchange, a kind of document read by the bulk import, a manual article: the table "Étendre Pécule", at the end of
  [`CLAUDE.md`](CLAUDE.md), says where each one goes.
- **What is on the way.** Connectors to major retailers such as Amazon, to fetch invoices automatically, are
  planned. If you would like to help with them, open an issue first: the approach is worth agreeing on before any
  code.

## Getting the project running

You need Node.js 24, pnpm and Docker (for the local database).

```sh
pnpm install
pnpm local base        # MariaDB in Docker, on 127.0.0.1:3316
pnpm local dev         # http://localhost:3210, hot reload
```

On first launch the app asks for the setup code: it is `API_TOKEN` in `.env.dev.local`.
The demo mode (Settings → Demo mode) fills the app with a fictional family.

## Before opening a pull request

```sh
pnpm lint && pnpm test && pnpm build
```

- The rules of the code are in [`CLAUDE.md`](CLAUDE.md) (they apply to humans and agents alike) and the project's
  layout is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). Both are in French.
- **Every displayed text goes through `t()`**, and its translation into the four other languages is added in the same
  pull request (`pnpm i18n:manquants` lists what is missing; a test fails otherwise).
- **No real data** in the code, the tests or the examples: the demo family (Alex, Camille, Léo; Nantes, Angers) is
  used everywhere.
- **The manual follows the app** (`src/lib/manual/`): a feature that is added, moved or renamed is reported in its
  article, in the same pull request. The name of a button or a screen is written there as `[[text passed to t()]]`
  (a test fails if it no longer exists).
- A change to a screen is looked at in a phone-sized window and in a desktop-sized one, light and dark: the page of
  a screen is narrower than the window (the menu and the assistant's panel take their share).
- A schema change comes with its migration (`pnpm db:generate --name …`) and the regenerated initial schema
  (`pnpm local base && pnpm db:initial`). Nothing is specific to one database engine: the checks install and query
  Pécule on MariaDB and on MySQL.
- `dependencies` only holds what the server loads at runtime; what is only needed to build the screens goes into
  `devDependencies` (the build refuses a misplaced package). A new installation step is also written into
  [`AGENTS.md`](AGENTS.md) and the skill `skills/pecule/SKILL.md` (a test reads them).
- What changes for a household or for whoever hosts the app is written in [`CHANGELOG.md`](CHANGELOG.md). Releases
  are published by the maintainers (tag `vX.Y.Z`, see "Versions et publication" in `CLAUDE.md`).

A pull request runs the "Contrôles" workflow: lint, tests, build, and a fresh installation — on MariaDB and on
MySQL, with Docker and from the ready-to-run archive.

## Working on the desktop app

The desktop app, for Mac, for Windows and for Linux, lives in `bureau/`. It is the same Pécule: a supervisor
(`scripts/bureau.mjs`, plain Node) starts the database and the server on the computer, and a small Tauri shell
(`bureau/src-tauri`, in Rust) shows them in a window. **Most changes need none of it**: a screen is written and tried
in the browser, as above, and the app picks it up.

When a change does touch the shell or the supervisor:

```sh
node bureau/fabriquer.mjs --preparer                              # Node, MySQL and Pécule put in place for the shell
cargo test --locked --manifest-path bureau/src-tauri/Cargo.toml   # the rules of the shell, on any system
node bureau/fabriquer.mjs                                         # the app as it ships
```

- You need Rust; on Windows, Microsoft's C++ build tools as well; on Linux, the development packages of GTK and
  WebKitGTK (the workflow `.github/workflows/bureau-linux.yml` names them). `fabriquer.mjs` builds `Pécule.app` on
  an Apple-silicon Mac, the installer, `Pecule-windows-setup.exe`, on 64-bit Windows, and the file
  `Pecule-linux-x86_64.AppImage` on 64-bit Linux — the published one is built in Ubuntu 22.04, so that it opens on
  the systems released since. Node and MySQL are downloaded from their publishers and pinned by their hash
  (`bureau/pieces.json`).
- **What differs from one system to the other is guarded** — `process.platform === "win32"` or `"linux"` in the
  supervisor, `cfg(windows)`, `cfg(unix)` and `cfg(target_os = "linux")` in the shell — and a rule that can be pure
  is one (`src/lib/desktop.ts`, or Rust under `cfg(any(windows, test))`, `cfg(any(target_os = "linux", test))`): it
  is then tested on every system, a Mac included.
- The page receives no API from the shell: what a screen asks of the window, and what a menu asks of a screen, goes
  through the few doors described in `CLAUDE.md` ("Installation"). A text of the shell (menus, dialogs) is declared
  in `src/lib/desktop-texts.ts` and translated like the others. On a screen, the desktop app has its own words —
  "this computer", never "the server" (`useDesktop()`).
- The tests in `bureau/essais/` drive the real app in its window, with nobody in front of the screen. **Those that
  really install — `installateur.mjs`, `pages.mjs`, `maj.mjs` — only run on a disposable machine** (they ask for
  `--machine-jetable` and refuse an account that holds Pécule or its data): never on your own computer. On Linux,
  the window is tested under a screen of its own — Xvfb, or a headless Wayland compositor
  (`bureau/essais/lib/wayland.sh`) — and what opens a real dialog, takes the mouse, holds a service of the session
  bus or starts a sound server (`fenetre.mjs --dialogue-reel`, `--micro`) likewise only runs on a disposable
  machine or in a disposable container.
- The three desktop workflows — "Appli de bureau" on a Mac, "Appli de bureau (Windows)", "Appli de bureau
  (Linux)" — build the app and play these tests on GitHub's machines, from a `bureau/…` branch of the repository: a
  maintainer pushes your change there before merging it.
- The published apps are built, signed and released by the maintainers. Their guides are
  [`docs/guide/appli-mac.md`](docs/guide/appli-mac.md), [`docs/guide/appli-windows.md`](docs/guide/appli-windows.md)
  and [`docs/guide/appli-linux.md`](docs/guide/appli-linux.md) (in French); "L'appli de bureau", in
  `docs/ARCHITECTURE.md`, says how the app is put together.

## Reporting a problem

An issue with: what you did, what you expected, what happened, and the output of `doctor`
(`docker compose exec pecule node scripts/doctor.mjs`, or `node scripts/doctor.mjs`). For the desktop app, say
which system and which version of it, the version of Pécule ("About Pécule"), and — when the app says it could
not start, or that Pécule stopped — the lines it shows under "Technical details" (read them first: they may name
a folder of your computer). **Never attach real bank data**: the demo mode almost always reproduces the problem. A
security vulnerability is not reported through a public issue: see [`SECURITY.md`](SECURITY.md).

By contributing, you agree that your contribution is published under the project's licence (AGPL-3.0-only).
