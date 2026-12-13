# Security

[Lire en français](SECURITY.fr.md)

Pécule holds bank data and personal documents. Please report any vulnerability **privately**: the repository's
"Security" tab → "Report a vulnerability" (GitHub's private reporting). Do not open a public issue, and never attach
real data.

Give the version (or the commit), the steps to reproduce and the effect you observed. The project is maintained in
spare time: an answer usually comes within a week. Only the latest published release receives fixes.

## What to know about the model

- One installation serves **a household whose members trust each other**: the bank accounts and their transactions
  are visible to every member (each one only chooses what they hide). The following are private when they belong to a
  member: payslips, personal tax returns, retirement, personal documents and invoices, investments, loans and
  property in their name. A member may choose to share their income with the household (Settings → Account and
  security): the others then read the amounts of their payslips and personal tax returns, never the documents. Only
  the member can change this setting, on screen.
- The **administrator** (the first member) adds members, sets the AI provider, sees the full log and can download the
  backup of the whole household. "Private" therefore protects a member from the other members, not from the
  administrator: the backup contains everything, and the administration token reads each member's view (these reads
  are recorded in the log).
- The demo mode is a convenience to show the app, not a security barrier between two people: do not lend a device
  with an open session.

## What protects an installation

- **Https on the Internet, always.** Over http, Pécule only installs on the machine itself (`localhost`) or on the
  home network (a private address), where everything travels in the clear on that network.
- **Sign-in uses passkeys (WebAuthn) first.** A member may choose a **password** — the only way in where a passkey
  cannot be created (http on the home network, an IP address): twelve characters at least, kept as a scrypt hash,
  attempts throttled per member (five wrong in a row close their password sign-in for one minute, then up to
  fifteen) and per address. On an https installation where everyone has a passkey, the administrator can **require
  passkeys**: no password is accepted any more (Settings → Members). Knowing a first name lets someone close that
  member's password sign-in for a while, not their passkey; `node scripts/lien.mjs --membre <first name>`, on the
  server, gives access back to whoever lost theirs.
- **Signing in with your phone, by typing a code.** A screen that cannot present a passkey — the desktop app
  connected to an online Pécule, a browser that only reads a security key — shows a QR code that Pécule draws
  itself; the member opens it on their phone, signs in there, approves, and types on the screen the eight-character
  code the phone shows. That code is bound to that screen's request — it is worth nothing without the proof the
  request keeps —, needs the approval of an open session, lasts five minutes, works only once and is voided at the
  fifth wrong try; the server only keeps a hash of it. **A code can be read out to someone, a passkey cannot**:
  someone who gets you to open the link to their own request and to tell them the code signs in as you. The approval
  page says so: only accept in front of a QR code you have just scanned yourself, on a screen in front of you, and
  give the code to no one. This way in is allowed by default wherever a password already is; where the administrator
  requires passkeys, it stays off until they have allowed it themselves, and they can turn it off anywhere
  (Settings → Members).
- **Attempts are counted per address.** Sixty sign-in requests per quarter of an hour and per address, twenty for
  anything that tries a secret — a password, a code; beyond that, the server refuses, and says so. The two reads
  every page makes when it opens (who is signed in, how one signs in here) are not counted: they give nothing
  away.
- **`API_TOKEN`** grants every right on the API: keep it out of the repository and do not share it. **`SECRET_KEY`**
  encrypts the secrets kept in the database (bank key, AI key, notification key): losing or changing it makes them
  unreadable. An installation without `SECRET_KEY` encrypts with `API_TOKEN`.
- The **full backup**, downloaded or kept on the server, is not encrypted: store the archive like a sensitive
  document. What goes to external storage always is (age format, X25519 recipient): the server only keeps the public
  key and cannot read back what it sent. The recovery key is shown to the administrator only once.
- The address of the **external storage** is given by the administrator and may point to a device on the server's
  network (a NAS): only the administrator sets it, never in demo mode.
- **Restoring from the app** only exists on an installation with no member and no data, and requires the setup code
  (`SETUP_CODE`, or `API_TOKEN` by default): a running installation cannot be overwritten that way. Only restore your
  own archives: a backup is the whole database, access included (passkeys, password hashes, administration tokens,
  connected applications) — restoring someone else's hands them the installation.
- The administrator **revokes all of a member's access at once** (lost device, member leaving the household):
  passkeys, password, sessions, calendar link, upload tokens, connected applications (Settings → Account and security).
- Nothing the assistant writes is written without confirmation, **its memory included**: text coming from elsewhere
  (a transfer label, an uploaded document) cannot write itself there. An external assistant connected through OAuth,
  however, reads labels and documents as they are: only connect an assistant you trust with this data, and keep it
  read-only if you do not need the actions.
- Every published release carries a **provenance attestation** (see `docs/guide/mise-a-jour.md`): `SHA256SUMS`,
  downloaded from the same place as the archive, only protects against a corrupted download. A release is only
  published once attested (since 1.114.1).
- Documents sent for reading go to the **AI provider you chose**, and nowhere else.
- Behind more than one proxy (or none), set `TRUST_PROXY`: the sign-in attempt limit is counted per visitor address.
  Without Docker, close the server's port at the firewall: only your https proxy should reach it.
- Do not publish your instance without https — nor behind a self-signed certificate, which browsers refuse for
  passkeys —, and leave `X-Robots-Tag` in place: nothing should be indexed.

## The desktop app

The desktop app runs Pécule and its database on the computer of the person using it. Its model is not a server's,
and it is the same on every computer; what is specific to a system comes next, [on Mac](#on-mac),
[on Windows](#on-windows) and [on Linux](#on-linux).

- **The computer account is the only boundary.** The data, the database and the settings — including the secret that
  encrypts the keys kept in the database — live in the app's data folder, closed to other accounts. Whoever opens
  the session has everything: lock it, and encrypt the disk. A backup of the computer that includes that folder
  takes all of it: protect it the same way.
- **On an account shared by several people, "private" protects from no one.** The Help menu → "Forgot password…"
  gives whoever holds the window access to any member, administrator included — it is the equivalent of
  `scripts/lien.mjs` on a server. A password only stops a passing glance there. For members who keep things from
  each other: one computer account each, or an installation on a server.
- **Nothing leaves the machine.** The server only listens on `127.0.0.1` and only answers to that name (a page from
  another site pointing its own name at the machine is refused); the database has no port.
- **The session cookie is valid for every port of `127.0.0.1`**: a browser would send it to another program taking
  Pécule's port while it is stopped. The app's window only goes to that port once its own server has proved it holds
  it, and the window where a bank's consent is given never has that cookie. On a computer where other accounts are
  open at the same time, do not open Pécule in an ordinary browser.
- **Any site can write a "pecule://" address.** The return of a sign-in through the browser only counts for the
  request the window started itself.
- **The app is not signed with a publisher certificate**: the system cannot tell who it comes from. Check the file
  against its checksum — how to do it on your system is below — and verify the release's provenance attestation if
  needed. Updates made by the app, however, are **signed**: it refuses anything that does not carry the project's
  signature, wherever it comes from. Node.js and MySQL in it are their publishers' builds, pinned by checksum
  (`bureau/pieces.json`).
- The Pécule page receives no power from the app: no command, no file access. The app only watches where the window
  wants to go — every external link goes to the browser.

### On Mac

The app's guide: `docs/guide/appli-mac.md` (in French).

- **The data folder** is `~/Library/Application Support/Pecule`. Disk encryption is called FileVault, and a Time
  Machine backup takes that folder with it.
- **The database** is reached through a socket, in the data folder.
- **The app carries an ad hoc signature**, with no Apple account: macOS cannot tell who it comes from. Install it
  with the command from the guide, which checks its checksum. An update is an archive, which the app refuses
  without the project's signature. Node.js and MySQL keep their original signatures.

### On Windows

The app's guide: `docs/guide/appli-windows.md` (in French).

- **The data folder** is `%APPDATA%\Pecule`, which the app closes to the other accounts of the PC through its
  permissions. Disk encryption is called BitLocker, or "device encryption".
- **The database** is reached through a named pipe of the machine, whose name is drawn at each launch, and asks for
  its password, kept in the data folder. The app also listens on `127.0.0.1` so that a second launch can hand it
  what Windows entrusts to it (the return of a sign-in through the browser, the click on a notification): it only
  answers to whoever knows the two random words it keeps in that same folder.
- **The click on a notification comes back through a "pecule://" address**: it carries a word drawn at each launch,
  without which the window only comes back to the front, without changing screen.
- **The installer is not signed with a publisher certificate**: Windows (SmartScreen) cannot tell who it comes
  from, and says so on first launch. Compare its checksum with `SHA256SUMS-windows`. It installs in the account,
  without administrator rights. An update is the next version's installer, which the app refuses without the
  project's signature. The Visual C++ libraries MySQL needs are those of Windows, installed by Microsoft — the app
  does not ship them.

### On Linux

The app's guide: `docs/guide/appli-linux.md` (in French).

- **The data folder** is `~/.local/share/pecule` (under `XDG_DATA_HOME`, if it is set), which the app closes to the
  other accounts of the computer through its permissions. Disk encryption is the one the distribution offers at
  installation (LUKS).
- **The database** is reached through a socket, in the data folder. The app also listens on `127.0.0.1` so that a
  second launch can hand it what the desktop entrusts to it (the return of a sign-in through the browser, files to
  drop, an action of its icon): it only answers to whoever knows the two random words it keeps in that same folder.
- **What the app tells the desktop goes through the session bus**: the text of a notification, the number of its
  badge, its icon when the window is closed. The programs of your session can read it, like what any other app says
  there. **The click on a notification comes back as a signal** that any of them can emit: the app only listens to
  the one from the desktop's notification service, and a number only leads to the screen the app itself kept for
  it — otherwise nothing moves.
- **The app is a file that nothing signs for the system**: Linux does not check where a file you launch comes
  from. Compare its checksum with `SHA256SUMS-linux`. Nothing is installed and nothing asks for administrator
  rights; what it puts in the account so that the desktop knows it — its entry in the applications menu, its icons,
  its opening with the session — carries its mark, and it does not touch what does not carry it. An update is the
  next version's file, which the app refuses without the project's signature before putting it in place of its own.
- **The web window is the one the file ships** (WebKitGTK, taken from Ubuntu on the day of the build), not the
  system's: its security fixes come with Pécule's versions, not with the distribution's updates. It only opens
  Pécule, and the page where a bank asks for its consent: keep the app up to date.
