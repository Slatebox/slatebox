# Offline

Slatebox opens with no connection, and so do the slates you opened recently on this device. This works in a
normal browser tab: nothing to install. It is free on Slatebox Cloud and on every self-hosted server.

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
  patch, `slate-save-patch.mjs`). A teammate's notes, words and moves made while you were offline stay. Where a teammate
  changed the very same thing of the same note meanwhile, the change saved last wins; when the slate's live room already
  shows theirs, theirs stays.
- **Words go by who had read whom, not by whose save arrived last.** A save says when the words of a note were written and
  what their writer had read by then, by the live room's own count and not by a clock. Words that a teammate had read before
  writing on never come back over theirs, however late they arrive. Where two people wrote in one note without reading each
  other, the slate keeps the words the live room shows. A page whose own person wrote is offered the others: **Copy my words**
  or **Copy their words** (`server/common/late-words.mjs`). Not in every case: a page that is closed by then is told nothing,
  nor is anyone where a third person has written in the note since. A page of an earlier release, or one without a live room, says nothing of this,
  and its save is taken as it comes.

## When a change cannot be saved yet

A change made offline leaves this device only when the server has it.

- **A fault, a limit, a timeout, a lost connection or an ended session is not a no.** The change stays in the browser, the
  slate opens with it drawn, and the page tries again: after 2 to 4 seconds, then with waits that double up to a minute,
  and never sooner than the server asked. After the second failed try the page says so once, and says when it is saved.
  A save that fails while you are online is kept and tried again in the same way.
- **A save is taken once.** Each one carries a name (`saveId`), the same one whether the page sends it, sends it once more
  as it closes, or keeps it in the browser and sends it at the next opening. So one whose answer was lost is not applied a
  second time over what others saved since (`server/slate-save-core.mjs`). A later save also names the unanswered ones it
  holds (`covers`). A name counts for its own person on its own slate only, after their right to edit was checked; a slate
  remembers the names of its last 64 saves, and its event log those of the last 2,000. A page or a server from before
  these names works as it did, without this protection.
- **Only a clear no ends the tries**: you may no longer edit the slate, or it was deleted. The server gives the same error
  when a teammate's work just moved the slate on, so the page reads the slate again before it believes it. You are told, and
  **Download** saves the words of what you added, reworded and deleted as a text file. The changes also stay in this
  browser until you sign out, and are saved if you may edit the slate again and open it here. A slate in the trash says that
  your changes wait; restore it and open it to save them.
- **Two tabs each keep their own changes**, and both are saved.
- **The slate's live room can hold older words than your change.** When the slate opens, what the room puts back over a
  change you just saved is put right, unless someone changed that same thing again or, since you saved, put it back as it
  was. A note you added stays too, unless someone deleted it.
- **No room in the browser, or a slate that is not kept for offline use:** copies of other slates make way first. If a
  change still cannot be kept, the browser asks before you close the page, and the page says so if there is no room.

## When your access changes

While a slate is open, the page follows what its person may do there: the server says it within a few seconds of any
change to a role, a project, a team, a class, a link, an invitation, an account or a session, or to where the slate is.

- **View only from now on**: editing stops, a note open for writing closes, and the page says **"You can now only view this
  slate."** (or view and comment). The slate stays open and keeps following the others.
- **No access any more**: the live connection ends, the page leaves the slate and says so. A slate that went to the trash
  says that, to those who may restore it.
- **Words not saved yet are yours to keep**: the notice offers **Save a copy to My slates** (a new private slate) when you
  are signed in, and **Download**. Both hold what you wrote, and nothing others wrote: where someone
  reworded your note after you, or you only moved a note, it has your last words or the saved ones. The notice stays until you answer
  it. Where this browser keeps slates, the words also stay in it until you sign out.
- **What others see**: changes that had reached the live room before your access changed stay there, as the others' screens
  already show them. Changes after it reach nobody.
- **Access given, or given back**: a viewer or commenter made an editor can edit with no reload. The page reads the slate
  again first and stays view only until it has, so it asks again if the server does not answer. Your place on the canvas
  stays, words that waited are saved once, and Undo starts again from there.
- **Signed out everywhere**: what you were writing waits in this browser and is saved when you sign in and open the slate.
- **A slow server is not a lost right**: made view only while the server does not answer the page, you are told that you can
  view, and stay on the slate. The page goes on asking.
- **A slate's picture on a list page** (a card) stops following the slate within seconds too.
- **A dropped connection is not a lost right**: the page asks the server, and with no answer it goes on as above.
- **A new slate the server does not make** says why, with **Try again** and **Download**. One its project does not take
  is made in My slates, and the page says so.

How it works: `server/common/relay-seats.mjs` watches the seats this server gave in live rooms, and decides for all of them
in one place; `relay-control.mjs` tells the relay, signed; `api/client/liveSeat.js` tells the page. A room token opens a
connection for 3 minutes and is renewed every minute; a lost message is sent again, and is repeated for a relay that restarted.
`relay-seat-record.mjs` keeps every server's seats in the database, so when a server stops another watches its seats within
about 15 seconds. The server carries a connection on when its page cannot reach it, and the page does so when the server cannot
reach the relay (`settings.relay.controlUrl` or `SLATEBOX_RELAY_CONTROL_URL`, for an address inside your network; without one the
browsers' own address is used, and on a self-hosted install then `http://collab:3000`, the relay's name in `compose.yaml`).
While the database does not answer, a server tells the relay nothing, so nobody is cut off, and what ended before is said again
after. Messages carry at most 500 tokens each.

Tokens and messages name the environment, and the relay keeps each one's rooms apart. The name is `settings.public.env` with a mark
made from `ROOT_URL`, so two servers share rooms only at the same address. `selfhost`, and `prod` at Slatebox Cloud's own address,
are the main one. A server with no `settings.public.env`, or with `prod` at another address, says so in its log at start and
keeps its rooms to itself.

## When a note you are writing in is deleted

- A teammate, their Undo or an agent deletes the note while you write in it: the field stays open with your words, and a line
  beside the note says who deleted it. For everyone else it is gone, and no save of your page holds it.
- **Keep mine** puts the note back with your words, for everybody, in one step of Undo. So does a press elsewhere, Enter, or
  five seconds without a connection; then you go on writing. If you close the page, the words wait in your browser.
- **Let it go** copies your words and lets the note go. If you typed nothing, the note just goes.
- A card on a board goes the same way, with its lane or its board too. Kept, it is an ordinary note: past the board, or where
  the card was if the board is gone. A learner's own answer is never put on the slate; the line offers **Copy my words**.
- When your right to edit is taken back or the slate is deleted while you write, the notice offers **Copy my words** first.

## The connection notice

- **"You are offline"** only when the browser has no network (`navigator.onLine` is false).
- **"Can't reach Slatebox"** when the network is there but nothing answers: a fetch of `/readyz` fails as a
  network error. Any HTTP answer, even a 502 from the proxy while a server restarts, means the network works.
- **"Reconnecting…"**, small and calm, when the server is coming back (a deploy, a laptop that woke): nothing
  for the first 5 seconds, then the pill, with **Try now** after 15 seconds. A tab coming back into view, or
  the window back into focus, tries at once and starts the 5 seconds again.
- **"All changes saved"** after a notice, once every save that waited is answered (and the slate's live document
  is back, for a few seconds at most). A save the server did not take says **"Some changes couldn't be saved"**
  with **Retry**, which saves the slate as the page holds it then.
  Edits made while the slate's live document was still starting are saved just after the reconnect, and
  that save counts too.
- Reconnect timing: two tries half a second apart, then a try every second to about 11 s, then 1.6 s × 1.6ⁿ
  up to 30 s (Meteor's default was 10 ms, then up to 5 minutes). Measured on test through Cloudflare: a try
  is answered in 150 to 300 ms, so a server back within about 3.5 s is reached before the 5 s quiet time
  ends and nothing shows.
- On a rollout the server keeps serving for 5 s while `/readyz` answers 503 and the proxy takes it out of
  rotation, then closes its connections over 2 s and exits after 1 s more (`server/shutdown.mjs`).
- Each disconnect sends one anonymous report once connected again (how long, how many tries, the cause the page
  saw: offline, a hidden tab, a laptop asleep or the server, and what it showed). The server writes one
  `[connections]` line per 5 minutes with these and its own closes (`shutdown` or `other`). No user, address
  or slate is recorded. The same line counts saved drawings an open page had to fetch itself (`landings`: why, how it ended, how long).

## When a page breaks

- A part beside the slate that breaks goes by itself, and the slate stays (`ui/common/Beside.jsx`). A nudge, a badge or a
  starter card goes quietly. What someone asked for or needs (Export, Slate style, Share, comments, the Pen, the + menu,
  the agents menu) leaves a line, "Export stopped working. Try again, or reload the page.", with **Try again**
  (`ui/common/guarded.jsx`). Ask Slatebox says "Ask Slatebox stopped working. Your slate is still open."
- When its code could not be fetched, the line says so: "Export did not load. Check your connection, then try again." Try
  again asks for it again, and so does the connection coming back.
- These lines show one at a time, and no other popup shows at the foot of the page while one is up
  (`common/bottom-popups.mjs`).
- The payment window, and a self-hosted server's own payment form (Move to Cloud), have no guard yet, so if one breaks the
  whole page does, and says so. A guard with Try again could let the same thing be paid twice, until the server allows one
  open payment per purchase.
- If Listen to a call breaks, listening has stopped: a line says so, and **Listen again** starts over. Inside Zoom the agent
  may still be listening, and the line says that.
- When the whole page breaks, or Slatebox could not load, a card says so with **Reload**, in place of the loading screen. It
  is in the page itself (`client/main.html`), so it needs nothing of the app.
- When the app's main file is lost on its way, the page asks for it once more by itself after a second, and says nothing.
  The page is not loaded again, so what was typed into the sign-in form stays. Only when that fails too does the card show
  (on `/login` and `/signup` the form says it). Offline, it says so at once. A file that neither comes nor fails gets the
  card after 90 seconds; it is not asked for again, as both copies could then run, and the card goes if the app still
  starts, with the cursor back where it was. `/draw` has its own way and says it itself (`draw-page/page.entry.mjs`),
  except when the app had to start before its script came.
- What was changed just before is sent as the slate closes, the same as when you leave a page. The card still asks to
  check the last changes: it cannot know whether they arrived.
- The page tells its own server that it broke, over the connection reports' method: whether the page, a part, a script or a
  promise broke, the error's name from a fixed list (or React's number for it, or `Unreached`: code that could not be
  fetched), the app's own file (in Safari, which gives no place for code that loaded on its own, the nearest one that came with
  the page), the page's pattern (`/canvas/:id`) and the build. Never the error's message, an address, a user
  or a slate. A page tells at most two broken parts, one script and one promise, and the one that ended it; nothing with Do Not
  Track or Global Privacy Control on. The server writes one `[page-errors]` line per kind per 5 minutes (the 20 most frequent,
  the rest as one count), in its own log and nowhere else, so a self-hosted server's stay there.
- A page and the code it loads later are always of one build. While a release rolls out, old and new servers stand behind one
  address: a page names its build with every request for code, and a server of another build refuses it. The page asks again,
  and if no server of its build is left it is loaded again, whole, with Meteor's own reload
  (`web/app/packages/dynamic-import/client.js`): at once while the page is still opening, otherwise as releasing.md says
  ("Pages that are still open"), and until then the part says it did not load. Nothing of another build is run or kept in the browser.
- For a release, a tab loads its page again by itself at most once in ten minutes, whoever asks for it. A page that has just
  come from such a reload stays as it is for that long; if code it needs is refused meanwhile, the card with **Reload** says so.
- Not counted: a page whose app script never came or broke before it started. Nothing of the app is there to tell it.

## What needs a connection

Sharing, slate settings, agents, comments, voting, live presentations and workshop slates. Slates someone shared
with you from another team, embeds and links opened as a visitor are not kept for offline use. Nor, where neither you nor
the slate is in a team yet, is someone else's slate you may only view or comment on, or any slate of someone else if yours
is a student account.

## Privacy

- The service worker never keeps a slate or anything you wrote, and never answers a request to the API, MCP,
  sign-in, SSO, the live connection or uploaded pictures.
- Kept slates belong to the account that opened them. Their names are also in localStorage (`slatebox:own-names`, at
  most 12, for 30 days), so a page can show the name before the app has loaded. Sign out saves changes that still wait
  first; when that does not work within a few seconds it asks, and **Stay signed in** keeps them. Signing out removes every kept slate,
  every name, every waiting edit and the worker's copies, also with no connection. A page closed before that is done
  leaves it to the next one. So does deleting the account.
- When the server ends a session (it expired, the password was reset, or all other devices were signed
  out), the names and the copies go too, but a slate with edits still waiting stays, as below. When the account itself
  is gone (deleted, or being deleted by its school), the browser forgets everything it kept of it, waiting edits
  included. It asks the server when the session ends, after the open page has kept its last words, and again when a page
  opens, at most once a day, for as long as it keeps anything of that account: a student who leaves the roster first and
  is deleted later is found then. A page closed first leaves the question to the next one. A deletion that stopped
  partway and was taken back may already have been answered as gone in between.
- When someone else signs in without a sign-out before, the last person's slates and names go. A slate with edits still
  waiting stays, so they are not lost: Slatebox opens it only for the person who made them, and saves them the next
  time that person opens it online. Until then it can be read with the browser's own tools, as anything in a browser's
  storage can. On a shared computer, sign out. Edits nobody came back for go after 30 days, whoever made them, the next
  time someone else signs in to an account in that browser.
- A slate the server refuses, or one that was deleted, goes from this browser too, unless edits to it wait.
- A guest who signs in to an account takes the waiting edits along with the slates, however they sign in. When the page is
  closed or reloaded before they came over, the next page of that same account brings them, for 30 days; after that they
  stay with the guest, and nothing says so. Signing out before they came over tries once more, for 3 seconds at most, and
  then asks.
- When it is not certain that the guest and the person signing in are the same (a sign-in that did not start from the
  guest's own page), nothing is moved and nothing is said. The guest's session stays in this browser for 30 days at most: Sign out
  removes it, in any tab, and so does a class's sign-in card. It is only removed then: no slate is moved, and nothing says
  that one was. A session that ended without a Sign out leaves it, also one the server ended: the page cannot tell why. A
  sign-in from a school's LMS keeps nothing of a guest.
- A guest's session that waits for another account stays when this person signs out: that other person did not sign
  out here, and the slates can only ever go to their account. It goes after 30 days, or when they sign out here.
- The server never puts a private slate's name in a page. A private, a missing, a deleted, a password-protected and an
  ended slate get the same page, and a script in it reads this browser's own list.
- Inside another site's page (an embed), nothing is installed.

## Installing is optional

Slatebox never asks you to install it. Offline slates and the fast start work the same in a browser tab. If you
prefer Slatebox in its own window, Chrome and Edge on a computer list **Install app** in the **Help and support**
menu (only when the browser can install it), or use the browser's address bar. Phones use the Slatebox mobile app.

## For self-hosted servers

Offline works out of the box. To turn it off, set `"offline": false` under `public` in the server's settings. No slate
is kept in a browser from then on. The next visit removes the service worker and its copies, and every slate kept
before. A slate with edits not saved yet stays until they are saved, which happens the next time its person opens it
online, and is then removed as well.

## Code

| Piece | File |
| --- | --- |
| Service worker | `web/app/public/sw.js` |
| App manifest and icons | `web/app/public/manifest.webmanifest`, `web/app/public/images/app/` |
| What is kept, and when | `web/app/imports/api/common/offline-slates.mjs` |
| Browser storage, worker registration, the held install offer | `web/app/imports/api/client/offlineDevice.js` |
| The name shown before the app | `web/app/imports/api/common/own-slate-names.mjs`, `web/app/server/first-load/own-name-shell.mjs` |
| Canvas wiring | `web/app/imports/api/client/offlineCanvas.js`, `Canvas.jsx` |
| A deleted note somebody writes in | `web/app/imports/api/client/noteGone.js`, `NoteGone.jsx` |
| Offline notice, On this device | `ConnectionStatus.jsx`, `DeviceSlates.jsx` |
| When Help lists Install app | `web/app/imports/api/common/install-app.mjs`, `HelpMenu.jsx` |
| Connection notice rules, its watch, saves | `web/app/imports/api/common/connection-notice.mjs`, `web/app/imports/api/client/connectionWatch.js` |
| Rollout drain, disconnect counts | `web/app/server/shutdown.mjs`, `web/app/server/metrics/connection-metrics.mjs` |
| Tests | `npm run test:offline`, `scripts/own-name.test.mjs`, `scripts/own-name.spec.mjs`, `scripts/offline-edits.spec.mjs` |

A desktop shell (a native app wrapper) is a later step.
