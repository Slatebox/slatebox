# Offline and the installed app

Slatebox opens with no connection, and so do the slates you opened recently on this device. On a computer,
Chrome and Edge can install Slatebox as an app that opens in its own window. This is free on Slatebox Cloud
and on every self-hosted server.

## What works offline

- **The app opens.** A service worker (`web/app/public/sw.js`) keeps the last copy of the app's page, its code,
  styles, fonts and pictures. Online, a page always comes from the server, so you get the latest release.
- **Your recent slates open.** The last 12 slates you opened that belong to you or your team are kept in this
  browser (IndexedDB). With no connection, My slates lists them under "On this device", and a slate's address
  opens its kept copy.
- **You keep editing.** While you are offline, what the page holds is kept on this device every few seconds and
  when the page closes. A reload or a closed laptop loses nothing.
- **Your edits are saved when you are back.** With the page still open, the edits go out by themselves: through the
  app's own connection, and through the slate's live document (Yjs), which merges them with what others did
  meanwhile. If you closed the page, the next time the slate opens online your edits are saved first.
- **Only your changes are sent.** A save carries what you changed since the server last held the slate (the save
  patch, `slate-save-patch.mjs`). A teammate's notes, words and moves made while you were offline stay.

## What needs a connection

Sharing, slate settings, agents, comments, voting, live presentations and workshop slates. Slates someone shared
with you from another team, embeds and links opened as a visitor are not kept for offline use.

## Privacy

- The service worker never keeps a slate or anything you wrote, and never answers a request to the API, MCP,
  sign-in, SSO, the live connection or uploaded pictures.
- Kept slates belong to the account that opened them. Signing out removes every kept slate, every waiting edit and
  the worker's copies.
- Inside another site's page (an embed), nothing is installed.

## Installing the app

After a while on a slate, Chrome and Edge on a computer show a small offer: **Install Slatebox on this computer**.
**Not now** hides it for 60 days. You can also install from the browser's address bar. Phones use the Slatebox
mobile app instead.

## For self-hosted servers

Offline works out of the box. To turn it off, set `"offline": false` under `public` in the server's settings; any
service worker installed earlier is then removed on the next visit.

## Code

| Piece | File |
| --- | --- |
| Service worker | `web/app/public/sw.js` |
| App manifest and icons | `web/app/public/manifest.webmanifest`, `web/app/public/images/app/` |
| What is kept, and when | `web/app/imports/api/common/offline-slates.mjs` |
| Browser storage, worker registration, install offer | `web/app/imports/api/client/offlineDevice.js` |
| Canvas wiring | `web/app/imports/api/client/offlineCanvas.js`, `Canvas.jsx` |
| Offline notice, On this device, install offer | `ConnectionStatus.jsx`, `DeviceSlates.jsx`, `InstallAppPrompt.jsx` |
| Tests | `npm run test:offline` |

A desktop shell (a native app wrapper) is a later step.
