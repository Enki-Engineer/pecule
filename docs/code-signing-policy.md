# Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by
[SignPath Foundation](https://signpath.org).

**Status** — Pécule is applying to the SignPath Foundation program. Until the application is accepted and signing
is in service, the Windows installer attached to a release is **not** Authenticode-signed: Windows shows a
"Windows protected your PC" notice when it is launched. Each release already carries a build provenance
attestation, which proves where its files were built (see [Updating](guide/mise-a-jour.md), in French).

## What is signed

Only files built from the source code of this repository, by its GitHub Actions workflows:

- `pecule.exe`, the desktop shell of the Windows app (source: `bureau/src-tauri/`);
- the installer `Pecule-windows-setup.exe` and the uninstaller it carries.

The installer also contains unmodified binaries published by other open source projects, which are **not** signed
with this certificate: [Node.js](https://nodejs.org) (MIT licence) and
[MySQL Community Server](https://dev.mysql.com/downloads/mysql/) (GPL-2.0). Their exact versions, download
addresses and SHA-256 checksums are pinned in [`bureau/pieces.json`](../bureau/pieces.json); the build refuses a
file whose checksum differs.

## How a release is built and signed

- A release is built from a version tag by the workflow
  [`publication.yml`](../.github/workflows/publication.yml), on GitHub-hosted runners, from the lock files of the
  repository and without any shared cache.
- Before anything is published, the Windows app is built and exercised on a Windows runner — installed, updated
  from an older version and uninstalled for real — and the Mac app on a Mac runner. A release is only published
  if both pass.
- Once signing is in service, every signing request is approved by hand by an approver (below) before the
  certificate is used.

## Team roles

Pécule is maintained by one person.

- **Committers and reviewers**: [Kevin Ferreira](https://github.com/kfr-kevinferreira), the only account with
  write access to this repository. A change proposed by anyone else arrives as a pull request and is reviewed by
  him before it is merged.
- **Approvers**: [Kevin Ferreira](https://github.com/kfr-kevinferreira).

Most of the code is written with AI coding assistants, under the maintainer's direction
([How Pécule is built](../README.md#how-pécule-is-built)): every change is committed under his account, goes
through the automated checks of the repository, and each release runs on his own household's finances first.

The GitHub organisation requires two-factor authentication for all its members.

## Privacy

Pécule has no telemetry, no advertising, and no account to open with the project: nothing is sent to the project
or to its maintainer. The Windows app keeps its database on the computer.

This program will not transfer any information to other networked systems unless specifically requested by the
user or the person installing or operating it, with the exception of the look-ups of public data listed below.
They are sent without any account, identifier or amount; each one only names what is being looked up — a version,
a currency, a ticker, a brand's website:

- the latest published version of Pécule, read from GitHub (an update is only downloaded and installed when the
  user asks for it);
- exchange rates, read once a day from the European Central Bank;
- the price of a crypto-asset or of a listed security the household holds, read from CoinGecko or Yahoo Finance;
- the logo of a brand recognised in a transaction, read from the brand's own website or from a public icon
  service (Google, DuckDuckGo).

Everything else is set up by the user, with the user's own keys, and is off until then: reading bank accounts
through [Enable Banking](connecteurs/enable-banking.md), an AI provider for the assistant and for reading
documents, a crypto exchange or a public blockchain address, access from an AI assistant through the MCP server.
Each of these services has its own privacy policy.

## What the installer changes on the computer

The installer puts the app in the user's own account, without administrator rights: its folder, a Start menu and
a desktop shortcut, its entry among the installed apps and the `pecule://` address scheme. If the computer has no
WebView2 runtime (an older Windows 10), the installer downloads it from Microsoft. Opening Pécule at sign-in and
keeping it running in the notification area are off until the user turns them on in the app.

The uninstaller removes all of this and leaves the user's data in place
([guide, in French](guide/appli-windows.md#désinstaller)).

## Reporting a problem

A file signed for Pécule that should not have been, or any security concern: see [SECURITY.md](../SECURITY.md).
A violation of the SignPath Foundation code of conduct can also be reported to
[support@signpath.io](mailto:support@signpath.io).
