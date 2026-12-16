# Slatebox Desktop

Open the same Slatebox canvas in a desktop window on your computer, on Slatebox Cloud or on a server you already run. The desktop client is free to run and MIT licensed. It launches the full server UI, so the features you see follow the installation, account, permissions and integrations you choose. Accounts and boards stay separate on each server.

## Run the source preview

1. [Download the desktop-preview source ZIP](https://github.com/Slatebox/slatebox/archive/refs/heads/desktop-preview.zip) and extract it. This is the repository source, including the desktop client.
2. Install [Node.js 24 or later](https://nodejs.org/) with npm. For a server on this computer, also start a local Docker engine. For Cloud or an existing server, skip Docker.
3. In the extracted folder containing `desktop`, run the following command on macOS, Windows or Linux.

```sh
node desktop/start.mjs
```

On first launch the script installs the pinned client dependencies and downloads Electron. Run the same command next time. Git users can clone only the desktop folder instead.

```sh
git clone --branch desktop-preview --depth 1 --filter=blob:none --sparse https://github.com/Slatebox/slatebox.git slatebox-desktop
cd slatebox-desktop
git sparse-checkout set desktop
node desktop/start.mjs
```

This is a source preview. The macOS app has been exercised on Apple silicon. Windows x64 and Linux x64 packages have been built but still need hands-on testing. No public signed installer is available yet.

## Choose a workspace

- **Run locally** starts the official Slatebox server using a local Docker engine. First launch downloads the server image, then opens the first account form. Create an administrator account for this installation. Later launches resume the saved session or show the normal sign-in page. No Cloud account is required. After the first download you can work without an internet connection on local boards. AI, integrations, mail and calls need their own configuration and may need network access or a paid provider.
- **Slatebox Cloud** opens the sign-in screen at `https://app.slatebox.com`. Use your existing account.
- **Self-hosted server** accepts a hostname or HTTPS origin such as `https://boards.example.org`. HTTP works on loopback, for example `http://localhost:7070`. Enter only an address you trust. The app remembers your last server address. Docker is unnecessary when connecting to an existing installation.

Use **Workspace → Choose workspace** (⌘⇧O or Ctrl+Shift+O) to open another server or return to a window. Each server has a separate persistent browser session. Sign out inside the workspace to end that session. To use an email sign-in or invitation link, copy it, switch to its workspace, and use **Workspace → Open copied workspace link** (⌘⇧L or Ctrl+Shift+L). The origin must match exactly. Only open a sign-in link you requested.

## Build a local app package

Use Node 24 LTS or later and npm. Run these commands inside the separate desktop package. The first install and package build require internet access.

```sh
cd desktop/client
npm ci --workspaces=false
npm test
npm start
npm run build
```

The build targets the current OS and processor. Look in `desktop/dist`, for example `desktop/dist/Slatebox-darwin-arm64/Slatebox.app` on Apple silicon. Builds on macOS use ad hoc signing for local development. Public distribution requires signing with a Developer ID and notarization. This first version was tested on Apple silicon. Identity-provider-specific sign-in, calls and hardware-dependent features still need separate verification. Some providers restrict login inside embedded browsers.

The [desktop build workflow](../.github/workflows/desktop.yml) tests and packages the app on Windows, Linux and macOS without publishing a release. Run `node build.mjs win32 x64` or `node build.mjs linux x64` from `desktop/client` for a cross-build. Launch the resulting `Slatebox.exe` or `Slatebox` in its entire output folder. Only build the macOS application on macOS. Use an ordinary desktop user with Chromium sandbox support on Linux.

## Local server lifecycle

The app uses the [official self-host image](../self-host/README.md) pinned by SHA-256 in `client/runtime.cjs`. Version 0.1.0 uses server 2.55.0. It starts the app, live collaboration relay and database in one container, **slatebox-desktop**, listening on `127.0.0.1:17770`. Use a local Docker socket or named pipe with no `DOCKER_HOST` override. It does not attach to a conflicting container. Choose Self-hosted server if you already have an installation elsewhere.

Closing a workspace leaves the local server available. Close its window and select **Stop local server** in the chooser to stop it. Run locally restarts it. Boards, accounts and server secrets remain in the **slatebox-desktop-data** Docker volume. Keep that volume private and backed up. Deleting it destroys the installation. Use the [self-host operations guide](../self-host/README.md) for backups, restore and AI configuration, substituting the desktop container name. There is no automatic server upgrade. Back up before replacing the container and retain the volume.

## Implementation and checks

Electron bundles Chromium so the canvas and collaboration client use one browser engine. The cost is a larger desktop package. The only preload bridge belongs to the local chooser. Server pages and sign-in windows run in sandboxed, context-isolated windows without Node access. The main process validates each chooser request, owns Docker arguments and handles temporary setup links without putting them into preferences. Do not share the first setup link.

The unit tests run without Docker or a network. For an optional launch check with the repository's Playwright dev dependency installed, run the following from `desktop` against an already configured server with password login. This uses a temporary profile, checks renderer isolation, and does not submit credentials. Add `--compare-cloud` for one initial and seven warm sign-in loads per server, alternating the order. This compares page startup on this machine and network. It does not measure canvas editing.

```sh
node smoke.cjs dist/Slatebox-darwin-arm64/Slatebox.app/Contents/MacOS/Slatebox http://localhost:7070
```

See [LICENSE](client/LICENSE) for the desktop code and [Manrope license](client/Manrope-LICENSE.txt) for the bundled font. Electron and Chromium have their own notices. The separate full server image includes free-to-use, source-available integrations and third-party icons under their [respective licenses](../LICENSING.md).

For packaging and notarization of the macOS release, see the [Homebrew Cask release guide](homebrew/README.md).
