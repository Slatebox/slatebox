# Slatebox Live: the agent that builds a slate from a call

Slatebox Live lets the Slatebox agent listen to a call and build the slate as people talk: a mind
map of the call's topics, decisions, action items, open questions, pros and cons, and a recap when
the call ends. Everything it makes is a native SlateboxJS note, line or board, never an overlay.
People keep editing the slate during the call, and their edits always win.

Live is enterprise code (`enterprise/`, the Slatebox Enterprise License). On Slatebox Cloud it is
part of Slatebox Pro and Business. On a self-hosted server it is on for every signed-in account.

| Where | What |
|---|---|
| `enterprise/live/` | The pure domain: settings (`config.mjs`), the input format, the window, the fold, the ledger, the desired mind map, smart components, recap, steering, opt-out, the notice page |
| `enterprise/server/live/` | The server: plan gating and listening minutes, the CallSession and its listen-only socket, speech-to-text adapters (`stt/`), saves and undo, privacy and admin, retention, Zoom (`zoom/`) |
| `enterprise/client/live/` | The browser: Listen to a call, Tell the room, the Listening bar, the huddle source, Team settings, Profile, Admin, the Zoom side panel |
| `enterprise/common/live/` | The socket protocol and every word the browser and server say (`words.mjs`) |

## Where the sound comes from

Each source becomes one input format, `{ sessionId, source, speakerLabel?, text, final, t0, t1 }`
(`enterprise/live/input.mjs`), before anything reads what was said.

| Source | What it is | Status |
|---|---|---|
| `device` | **Listen to a call** on a slate: a call in another browser tab (Google Meet, Microsoft Teams, Zoom in the browser, with "Share tab audio" turned on), the person's microphone, or both | On everywhere |
| `daily` | **Listen to this huddle** in a Slatebox huddle: everyone's audio, mixed in the browser | On wherever huddles run |
| `zoom.rtms` | Zoom's live meeting audio (Realtime Media Streams), started from the Slatebox side panel inside a Zoom meeting. No bot joins the call | Off until Zoom turns RTMS on for the Slatebox app (`settings.live.zoom.rtms`, `settings.live.zoom.panel`) |
| `zoom.after` | **Turn a past Zoom meeting into a slate**: a meeting you pick, built from its transcript or Zoom's summary of it, read through the person's own Zoom connection | On where the Zoom card is connected (`settings.live.zoom.import`) |

While a Zoom piece is off, the app says so in one sentence and shows no control for it ("Listening
inside Zoom is waiting on Zoom's review. Use a call tab or your microphone for now.").

### Invite Slatebox to a Zoom meeting

**+ › Invite Slatebox to a Zoom meeting** on a slate (or **Listen to a call › Zoom**) says where
things stand for that person (`live.status` `zoom.invite`):

- **ready**: in the Zoom meeting, open **Apps**, choose **Slatebox** and pick the slate. Slatebox
  posts the notice in the meeting chat and builds the slate as people talk. **Add Slatebox to Zoom**
  goes to `zoom.installUrl` where it is set, else to this server's own
  `/connectors/oauth/install/zoom` once the Zoom app is entered in Integration apps.
- **waiting** (Slatebox Cloud, while Zoom reviews the Slatebox app) or **off** (a self-hosted server
  that has not set Zoom up): one sentence, and **Join the Zoom call in your browser, then listen from
  this slate**, which switches the dialog to a call tab. That works today with a Zoom, Google Meet or
  Microsoft Teams call open in a Chrome or Edge tab on a computer (the tab's audio is shared; a call
  held in the Zoom desktop app cannot be heard this way).

The entry shows only where the person can listen or sees the upgrade notice, and only from the
medium screen size up (where Listen to a call shows); never a control that does nothing. While
listening is off on the server, `zoom.invite` is `off`.

### Signing in inside Zoom

Zoom's Apps panel is an embedded browser, where Google and many single sign-on providers refuse to
sign anyone in. The panel offers three ways (`zoom/sign-in.mjs`):

1. **Sign in here**: the normal sign-in (email and password, passkeys), back to the panel after.
2. **A code from your browser**: **Open Slatebox in my browser** opens `/zoom/panel` in the person's
   own browser (Zoom's `openUrl`). Signed in there, **Get a code for Zoom** (`live.zoom.signInCode`)
   shows a code (8 characters, 10 minutes, used once, kept only as a hash). Typed into the panel,
   the `zoomPanel` login handler opens Zoom's app context with the app's client secret (who in Zoom
   is asking) and first answers which account the code belongs to: the panel asks **This signs Zoom
   in as <email>. Continue?** Nothing is used or saved until Continue. Then it signs that account
   in, and once Meteor allowed the sign-in (every sign-in rule ran, the team's single sign-on among
   them) pairs the Zoom user with it for 90 days (`live.zoom.paired` in the activity log).
3. **Paired before**: the panel signs the person in by Zoom's app context alone, where exactly one
   account was paired by that Zoom user and the pairing has not run out.

The panel always shows **Signed in as <email>**, and inside Zoom **Not you? Sign out and forget this
Zoom** (`live.zoom.forget`), which ends that Zoom user's pairing and signs out.

The risk to know: a code pairs the Zoom user who types it with the account that made it. A code
someone else gives you (or that someone types into your Zoom) ties your Zoom to their account, and
what the agent hears there would land in their slates. That is why the panel names the account
before Continue and keeps saying who is signed in. Never type a code you did not get yourself.

Ending a pairing: **Profile › Listening to calls › Signed in inside Zoom** lists each one with
**Remove** (`live.zoom.pairings`, `live.zoom.unpair`; agents too, over `/api/v1/live/zoom/pairings`
with the `profile:read` and `profile:write` scopes, in exec, MCP and the CLI; nothing but a person
typing a code in Zoom ever makes one, and `live.zoom.signInCode` stays a browser-session action).
A password reset or change, single sign-on taking the account's sessions away (or linking it), and
removing the Slatebox app from Zoom or the account end every pairing for good; a later single sign-on
brings none back.

Ten wrong codes from one Zoom user lock it out for ten minutes. A disabled or guest account is never
signed in, and a server that signs in with single sign-on only refuses both the code and the
pairing. An account covered by a team's single sign-on (linked to it and not break-glass, or under
the team's **Require single sign-on**) is never offered a code (`team-sso`) and keeps signing in with
single sign-on inside Zoom: the server's sign-in rules refuse every other way for it
(`server/sso/policy.mjs`), this one included.

### Trying it before Zoom approves (`zoom.pilot`)

With the app still in Development at Zoom, its credentials work only in the developer's own Zoom
account. Put that person in `zoom.pilot` (Admin › Listening to calls › Who can use Slatebox inside
Zoom before everyone, or the settings file): for them `live.status` says `ready`, `live.zoom.prepare`
accepts, and the webhook receiver takes their stream (the pending row carries `pilot`) while
`zoom.rtms` and `zoom.panel` stay off for everyone else.

## Starting

Ways in: the slate's **Listen to a call** (bottom left on a desktop screen), the start page's **Turn a call into a
slate**, the + menu's **Invite Slatebox to a Zoom meeting**, a huddle's **Listen to this huddle**, Ask Slatebox ("listen
to my call", "join my meeting", "take notes on my Zoom call", "transcribe my meeting"), and a link:
`/new?live=start` (or `?live=zoom`) opens a fresh slate with Listen to a call already open, on a screen wide enough
for it (a phone gets the plain start page), and a slate's own `?live=start` does the same on that slate. A link never
starts listening: the person still tells the room and presses Start. On Slatebox Cloud the growth funnel counts each
way in seen and opened (`live-seen`, `live-opened`, once per account per way in) beside `live-start`.

1. On a slate the person can edit, **Listen to a call** opens the dialog. They pick the source and,
   optionally, paste the meeting link (so a team's blocked domains can be checked).
2. **Tell the room** copies a short notice to paste in the call's chat: the agent is listening, who
   started it, a link to the notice page (`/live/notice`) and how to opt out. **Start listening**
   stays off until they do, and the server refuses a ticket without a recent Tell the room
   (`open.mjs`, within two hours). Listening never starts unannounced. Inside Zoom, the side panel
   posts the notice in the meeting chat before Zoom shares any audio; if the chat refuses it,
   nothing starts and the person copies the notice into the chat, then presses **I posted it: start
   listening**.
3. `live.open` checks everything (`open.mjs`) and hands out a single-use ticket for the
   listen-only socket at `/live/ws`. Every check runs again at hello and every minute: Live is on,
   the account is a real one, the plan includes it, the person may edit the slate, the person's,
   team's and server's switches, the hold, the daily budget, a listening minute left, a
   speech-to-text provider the team allows, and one session per person at a time.
4. The Listening bar appears with Pause, Stop, Undo last, Undo everything from this call, the
   speakers heard (each with **Opt out**) and a box to tell the agent what to change. Everyone else
   with the slate open sees a small badge: the agent is listening, since when, and the first name of
   who started it (never who else spoke or anything said).

## The pipeline

Per window of the call (`enterprise/server/live/pipeline.mjs`):

1. **Hear.** The CallSession (`session.mjs`) sends the audio to the speech-to-text provider bound to
   *Listening to calls* and gets back what was said. No audio goes back and nothing is stored.
2. **Window.** Settled sentences (never a provider's interim guess) are collected for 8 to 15
   seconds, closing at a pause of 1.5 seconds once 8 have passed (`window.mjs`).
3. **Fold.** Small talk and greetings are left out first (`noise.mjs`); the rest goes to one small
   *Building a slate from a call* request (`fold.mjs`, prompt `call.build`) that updates the call's
   ledger: stable keys, paraphrases of at most 8 words, at most 6 new notes a window, never a quote,
   never a feeling.
4. **Desired state.** The ledger becomes a mind map: the call's topic in the center, themes as
   branches once they come up twice, each idea, decision, action, question, pro and con on its
   branch with who said it and when (`desired.mjs`).
5. **Reconcile and save.** The recipes' reconcile (`enterprise/server/recipes/reconcile.mjs`) adds
   what is new and updates the agent's own notes. It never moves a note it placed, never changes or
   deletes a note a person changed, and removes only its own. One save per window goes through
   `slates.applyOperations` as the person who started it, through a teammate-style principal
   (`builtin: 'slatebox'`, `tokenId: agent:live:<sessionId>`). It saves directly, wears the
   "Slatebox agent" cursor and keeps an operation run that `slates.undo` takes back.
6. **Receipt.** Each saved update has a receipt (what it added, the save runs, the board edits and
   the edits that take them back), so Undo last takes back exactly one window.

When people pause agents on the slate, saving stops and listening goes on; once they resume, the
Listening bar offers one **Catch up** save.

## What is created

- **The mind map**: native notes and lines, as above.
- **Decision log**: a `team-board` with lanes Proposed, Agreed and Final. The agent never puts a
  card in Final: only a person marks a decision final.
- **Action items**: a `team-board` with lanes To do, Doing and Done, each card with its owner and
  due date when the call said them.
- **Open questions**: a `triage` board renamed Open, Parked and Answered.
- **Pros and cons**: a `pros-cons` board for a topic the call weighed, or one people asked for.
- **Recap**, when the call ends (Stop, a quiet stretch, the longest session, the minutes running
  out, or Zoom's stream stopping): one tidy pass that merges the agent's own duplicate notes, a
  two-sentence summary note, and a Recap board with Decisions, Actions and Open questions
  (`recap.mjs`, prompt `call.recap`). It is one update, so Undo last takes it back too.

A slate holds at most 8 boards; a board the slate has no room for is not added. Boards are added
with `add_component` and filled with `workshop_edits`, so a card a person moved, renamed or removed
is theirs from then on.

## After the call: action items, issue trackers and meeting history

Every call on a slate fills the same Action items board, so a slate used for a recurring meeting
is one series: next week's call picks up where this one ended. Beside **Listen to a call**, an editor
sees **Action items (n)** once the agent heard any (`enterprise/client/live/ActionItems.jsx`):

- **The table.** Each action from every call on the slate: its words, its owner (matched to the
  team member it names, only when exactly one fits), its due date, its status, and the call and time
  into it when it was said. The status is the lane its card stands in on the Action items board:
  changing it moves the card, saved as you (not as the Slatebox agent), so the call's later updates
  leave it as you set it. Owner and due date change the action and its card's words.
- **Send to a tracker.** Invite Linear, Jira, GitHub or GitLab onto the slate (+ Invite agent), then
  send the picked actions, or the next ones not done and not sent, a few at a time. The tracker's
  agent proposes one issue each, and each waits on the slate as an action card until a person
  approves it: nothing is made outside Slatebox before. Each action remembers the card it was sent
  as, so the next send takes the next ones. Only the person who invited the tracker sends to it.
  Sending is one ask of that agent, like any other ask.
- **Meeting history.** The slate's calls, newest first: who started each, its recap, and its
  decisions, actions and open questions with the time into the call. Ask "when did we decide the
  venue?" and it lists the points that answer it, each cited by its call and time ("Decided in the
  call on Nov 23 (started by Ana), 4:12 into it."). It reads the call's ledger (paraphrases of at
  most 8 words), never a transcript, and a call whose retention passed is gone from it.

For agents (`live:read`, and `live:write` with `slates:write` for changes): `live.actions.list`
(`GET /api/v1/live/actions`, tool `list_call_actions`), `live.actions.update`
(`POST /api/v1/live/actions/update`, `update_call_action`), `live.actions.push`
(`POST /api/v1/live/actions/push`, `push_call_actions`) and `live.history`
(`GET /api/v1/live/history`, `get_meeting_history`). Apps connected to Slatebox are refused, as for
transcripts.

## Steering, undo and opt-out

- **Steering.** Type an instruction in the Listening bar (or Zoom's panel), such as "make pricing a
  pro/con" or "group the venue notes". One
  `call.steer` request reads it into one intent: make a pro/con, group, rename, drop, focus on a
  topic, or stop a topic. Each is one update that Undo last takes back. The instruction is the only
  thing read as an instruction; what was said is always read as data.
- **Undo last** takes back the agent's newest update from this call. **Undo everything from this
  call** takes back each update, newest first, and stops at a note someone changed since, which
  stays as they left it. Boards the agent added stay, emptied of its cards. Undo everything stays on
  the bar after the call ends (and on Zoom's panel, and after a past meeting's import), so the recap
  and everything before it can still be taken back.
- **Opt-out.** Anyone in the call can keep their words out from that moment on: say
  "Slatebox opt out", use the opt-out page linked from the notice (`/live/optout/<id>`: no account, shows only the
  speaker labels), or the starter presses **Opt out** beside a speaker. Their later words are dropped
  before anything reads them, never folded and never in a transcript. "Slatebox stop" ends the
  session for everyone. Opting out needs the agent to tell speakers apart: with a speech-to-text
  service that gives no speaker labels (OpenAI transcription, a Whisper server), or before it has
  heard someone under their name, the agent says it cannot stop hearing just that person and offers
  Pause and Stop instead. It never reports an opt-out it could not carry out.

## Privacy

- **Audio is never stored.** It goes to the speech-to-text provider while the agent listens and is
  then forgotten.
- **Transcripts are kept 30 days by default**, only so the person who started the agent and their
  team's admins can check what it heard. A team admin can set 0, and then no transcript is ever
  written and the call's ledger goes when the call ends. The slate is the record and stays until its
  owners delete it.
- **No training.** Slatebox never uses a call to train models.
- **No voiceprints and no emotion readouts.** Speakers are labels ("Speaker 2", or a name Zoom or
  Daily gives). The agent never guesses at feelings, mood or tone, and the ledger has no field for one.
- **No quotes.** Notes are paraphrases of at most 8 words; a row that repeats 6 or more words
  in a row of what was said is refused.
- **The activity log** records that a call started and ended, how long, how many updates, that
  someone opted out (never who), settings changes, transcript deletions, undo-all and Zoom
  deauthorization: never what was said (`audit.mjs`, actions `live.*`).
- **Retention sweep** (`retention.mjs`): once a call's team retention has passed, its transcript,
  ledger, the agent's note list, receipts and opt-out roster are deleted. Deleting a slate deletes its
  calls' records; deleting an account deletes every call that person started.

## Settings for people, teams and administrators

- **Profile › Let the agent listen in my calls.** Off, no one can start the agent as that person.
- **Team settings › Listening to calls** (the team's owner and admins): whether the agent may listen
  to the team's calls, who may start it (everyone, owners and admins, or chosen people), how long
  transcripts are kept (0 to 30 days), which speech-to-text services are allowed, and calls the agent
  stays out of (web domains matched against the meeting link and participants' email addresses).
  Recent calls the agent listened to, with their transcripts (show, delete), are listed there too.
  Where a slate belongs to another team than the person's, the stricter team's choices win.
- **Admin › Listening to calls** (server administrators): the install's switch, the hold (no new
  calls, or stop every call at the end of its current minute), the longest call, calls at once per
  server, the most days any team keeps transcripts, and each Zoom piece (each can be turned off here;
  one is on only where the settings file turns it on), who can use Slatebox inside Zoom first
  (`zoom.pilot`) and the Add Slatebox to Zoom address (`zoom.installUrl`). What an administrator
  stores there (SystemSettings `live`) wins over the settings file for `on`, `hold`, `limits`,
  `retentionDays`, `zoom` and, on Slatebox Cloud, `allowances` and `dailyBudgetMicros`.

## Configuration

### `settings.live`

Server-side only (never `public`). No secrets live here: providers and keys belong to AI control.
Every number is held to a sane range; a value outside it falls back to the default and is reported
once at start (`enterprise/live/config.mjs`).

| Key | Default | What it does |
|---|---|---|
| `enabled` | `true` | `false` turns Live off on this server: nothing is registered |
| `on` | `true` | The install switch (Admin › Listening to calls): `false` refuses new calls and closes running ones within a minute |
| `zoom.rtms` | `false` | Zoom's live meeting audio. Turn it on once Zoom turned RTMS on for the app |
| `zoom.panel` | `false` | The side panel inside a Zoom meeting (`/zoom/panel`). Turn it on once Zoom approved the app's Meetings surface |
| `zoom.import` | `true` | Turning a past Zoom meeting into a slate |
| `zoom.pilot` | none | Accounts (email addresses, matched against confirmed addresses, or account ids; at most 50) for whom `zoom.rtms` and `zoom.panel` are on before they are on for everyone: to prove the whole path in your own Zoom account while Zoom reviews the app. An administrator's stored list replaces this one; a stored `zoom.rtms` or `zoom.panel` `false` turns it off too |
| `zoom.installUrl` | none | Where **Add Slatebox to Zoom** goes (an https address on zoom.us: the app's page in the Zoom App Marketplace). None: this server's own `/connectors/oauth/install/zoom` once the Zoom app is entered, else no such button |
| `limits.sessionMinutes` | `180` | The longest the agent listens in one go (5 to 480) |
| `limits.idleMinutes` | `10` | The quiet stretch that ends a session (1 to 60) |
| `limits.perPod` | `20` | Sessions at once on each server (1 to 500) |
| `limits.perPerson` | `1` | Sessions at once per person (1 to 5) |
| `allowances.proMinutesPerMonth` | `300` | Slatebox Cloud: listening minutes a month for Slatebox Pro (0 turns it off) |
| `allowances.businessMinutesPerSeatPerMonth` | `600` | Slatebox Cloud: listening minutes a month per Business seat, pooled for the team |
| `allowances.afterCallWeight` | `0.25` | Slatebox Cloud: what one minute of an imported past meeting counts as |
| `allowances.tryMinutes` | `0` | Slatebox Cloud: a free, email-confirmed account's one try of listening, once per account (never given back; 0 is the source default, so the try is off until an administrator sets it; Slatebox Cloud sets it to 10, giving a free account there one 10-minute try) |
| `allowances.educationMinutesPerMonth` | `null` | Slatebox Cloud: listening minutes a month for a verified teacher or staff member, their own like Pro. `null` uses `proMinutesPerMonth` |
| `dailyBudgetMicros` | `25000000` | Slatebox Cloud: what all listening and building may cost Slatebox in a day, in micro-dollars; once reached, no new session starts until the next day (0: none starts) |
| `hold` | `'none'` | `'none'`, `'new-sessions'` (no new session starts) or `'all'` (running sessions also close at the end of their current minute) |
| `retentionDays` | `30` | The most days any team keeps transcripts (0: none). Teams may choose fewer |
| `window.minSeconds` | `8` | The shortest a window lasts before a pause may close it |
| `window.maxSeconds` | `15` | The longest a window lasts |
| `window.pauseMs` | `1500` | The pause that closes a window once `window.minSeconds` have passed |

### AI control

Two parts in /admin/ai, both an administrator's choice only (`useKey: false`): a person's or team's
own connection never serves them.

- **Listening to calls: speech to text** (`call.listen`, needs `listen`). Pick a model of a
  listening provider. It never falls back to a text or voice model. Unset, it uses the Deepgram key
  saved under **AI control › Services** (the one huddle transcription uses), with model `nova-3`
  unless another is saved beside the key. With neither, listening says it is not available.
- **Building a slate from a call** (`call.build`, needs `tools`): the fold, the recap and steering
  (request features `call-build`, `call-recap`, `call-steer`). Unset, it follows the conversation's
  binding. Its words are registry prompts (`call.system`, `call.build`, `call.recap`,
  `call.steer`) in /admin/ai › Prompts, with evals and fixtures beside the others.

Another listen part follows **Listening to calls** when it is unset, so the model (or the Deepgram key)
chosen here serves it too: **Walkthroughs: speech to text** (`walkthrough.listen`, needs `listen`)
turns a saved walkthrough recording into its transcript, one file at a time rather than a stream (see
[walkthroughs.md](walkthroughs.md)). It is not part of Slatebox Live: bind it on its own to keep
walkthroughs on another listening model.

Listening provider presets (`web/app/server/ai-control/provider-presets.mjs`):

| Preset | Protocol | Models |
|---|---|---|
| `deepgram-live`, Deepgram (listening to calls) | `deepgram-listen`, `wss://api.deepgram.com/v1/listen` | `nova-3` |
| `openai-transcribe`, OpenAI transcription (listening to calls) | `openai-transcription`, the OpenAI Realtime API in transcription mode | `gpt-4o-transcribe`, `gpt-4o-mini-transcribe` |
| `whisper-local`, your own Whisper server (listening to calls) | `whisper-http`, any OpenAI-compatible `/v1/audio/transcriptions` at an address you give | `whisper-large-v3` |

A key always travels in a header, never in a URL, and a provider's own messages never reach the
browser.

### Zoom

Zoom listening uses the same Zoom app as the Zoom card (`oauthApps.zoom`), with more set up in the
Zoom App Marketplace: see [integrations.md](integrations.md#apps-an-operator-registers). Its
addresses:

| Address | What |
|---|---|
| `POST /integrations/zoom/events` | Every Zoom event of the app, checked first (`x-zm-signature` over the raw body with the app's secret token, `oauthApps.zoom.webhookSecret`, signed in the last five minutes), then answered at once: `endpoint.url_validation`, `meeting.rtms_started`, `meeting.rtms_stopped` and `app_deauthorized`. It is also the deauthorization address |
| `GET /zoom/panel` | The side panel's home page inside a meeting, with the headers Zoom requires (HSTS, nosniff, a CSP for Zoom's Apps SDK, a referrer policy) |

#### Turn a past Zoom meeting into a slate

On a slate, open **+ › Turn a past Zoom meeting into a slate** (or **Listen to a call › Zoom**).

1. **Find meetings** lists your Zoom meetings from the last 90 days (or those whose titles have the
   words you typed), newest first, with when they were and how long. Pick one. You can also type a
   meeting ID instead, or leave everything empty for your most recent meeting with a transcript.
2. **Build it from**: **The transcript** (who said what; the default) or **Zoom's meeting summary**.
   When the one you picked is missing, the other is used, and the result says which.
3. **Build the slate**. The agent builds it the same way as a live call: the mind map, the
   decisions, actions and open questions, the boards, then the recap. **Undo everything from this
   call** takes it all back.

Zoom keeps a transcript when the meeting was recorded to the cloud with audio transcripts on, and a
summary when meeting summaries are on. Everything is read through your own Zoom connection (the
Zoom card on Integrations) with its read scopes only: `meeting:read:search`, `meeting:read:assets`,
`cloud_recording:read:list_user_recordings` and `cloud_recording:read:content`. The tools it uses
are Zoom's `search_meetings` (the list), `get_recording_resource` (the transcript) and
`get_meeting_assets` (the summary). The list is never kept. The meeting's words are kept only where
the team keeps transcripts, as for a live call. A summary's points are said by "Zoom summary" on
the agent's notes. The browser calls it as `live.zoom.meetings` and `live.zoom.import` (`uuid`,
`prefer: "transcript" | "summary"`). These two are browser-session actions for now, not on
`/api/v1`, MCP or the CLI: opening them to tokens is a separate decision (an agent would import a
meeting into a slate it can edit, through the person's Zoom connection).

The RTMS stream is read over Zoom's WebSocket protocol directly (`zoom/rtms.mjs`, no native SDK):
audio only, L16 16 kHz mono, the mixed stream, with the speaker Zoom names in each packet. A dropped
stream leaves a "Gap in listening at 2:41 PM" note and carries on as the same call when started
again. Deauthorizing the app deletes that Zoom user's Zoom connection, their pending streams and
the transcripts of their Zoom calls. The side panel needs Zoom 6.5.5 or later.

## Limits

- 180 minutes a session and a 10-minute quiet stop by default, with a warning a minute before.
- One session per person; 20 per server by default.
- At most 6 new notes a window, 8 words a note, 8 boards a slate.
- A typed instruction is at most 500 characters.
- A Zoom import reads the transcript (or the summary, one point a line) in windows of 20 lines, one
  save each, then the recap.

## Slatebox Cloud

On Slatebox Cloud, listening to calls is part of **Slatebox Pro** and **Slatebox Business**. What
they cost is on the pricing page, not here.

- **Pro** includes 5 listening hours a month for the person (`allowances.proMinutesPerMonth`).
- **Business** includes 10 listening hours a month per seat, pooled for the whole team
  (`allowances.businessMinutesPerSeatPerMonth`, the same seat pool the meter uses). A person with
  both draws on Pro first.
- **Verified teachers and staff** (free Slatebox Pro for education) get Pro's listening hours
  for themselves (`allowances.educationMinutesPerMonth`, Pro's when `null`), at no cost and with no
  card. They are never a Business seat, and paid Pro wins for someone who has both.
- **Free accounts** see an honest upgrade prompt instead of **Start listening**: "Listening to
  calls is part of Slatebox Pro and Business." An administrator can instead offer each free,
  email-confirmed account one try (`allowances.tryMinutes` above 0; the source default is 0, and
  Slatebox Cloud sets it to 10): its first minutes once per account, with no card. The dialog then says how many minutes
  of the try are left, and once it is used the upgrade prompt says so ("Your free listening
  minutes are used...") with the one action that works for them. A free account whose team's
  Business or whose free access for teachers and staff lapsed gets no try: it is told how to get
  listening back.
- **Guests** see **Listen to a call** only while the try is on, and it offers the try ("Sign up to
  try it..."). Sign up opens the registration dialog in place, so the slate stays theirs. An
  account must confirm its email address before its try starts. With the try off, guests do not
  see it.
- A minute is taken before it is heard. When the minutes run out the agent says so a minute ahead,
  then stops and adds the recap; minutes come back on the 1st of the month (UTC).
- An imported past meeting counts a quarter of a minute for each minute of the meeting
  (`allowances.afterCallWeight`).
- Slatebox pays for the listening and building on its own providers through the meter's `plan`
  route (`PLAN_PAID_FEATURES`): never a person's own key, Pro credits or balance. A Cloud-wide
  daily budget (`dailyBudgetMicros`) and the administrator's hold stop new sessions when needed;
  Admin › Listening to calls shows today's minutes, calls and spend.
- The allowances and the budget are config-driven: change them in Admin › Listening to calls (used
  within a minute, no deploy) or in the settings file.

## Self-hosted servers

On a self-hosted server, listening to calls is on for every signed-in account. There is nothing to
buy and nothing is counted per person. The administrator chooses the services it uses:

1. **Speech to text.** In Admin › AI control, connect one listening provider and pick its model for
   *Listening to calls: speech to text*:
   - a Deepgram key (the `deepgram-live` preset), or just the Deepgram key under
     **AI control › Services**, which Live uses when nothing else is picked;
   - OpenAI transcription (the `openai-transcribe` preset) with your OpenAI key;
   - your own Whisper-compatible server (the `whisper-local` preset): any OpenAI-compatible
     `/v1/audio/transcriptions` at an address you run, so no call leaves your network.
2. **Building the slate.** *Building a slate from a call* follows your conversation model unless you
   pick another.
3. **Zoom (optional).** Listening inside Zoom needs a Zoom app your server registers itself. Admin ›
   Listening to calls shows the steps with your own addresses:
   - In the Zoom App Marketplace: Develop › Build App › General App, managed by each user.
   - OAuth redirect address: `<your Slatebox address>/connectors/oauth/callback`.
   - Direct install address (optional, for a published listing): `<your Slatebox address>/connectors/oauth/install/zoom`.
     It starts Zoom's Allow page with a state; Zoom's own Add button, which sends only a code, works
     too. Either way the person lands on `/integrations/zoom/installed`, signs in or creates an
     account, and presses **Connect** before Zoom is linked to any account (a code is used once and
     waits at most 10 minutes).
   - Home address and domain allow list: `<your Slatebox address>/zoom/panel` and your domain.
   - Surface: Meetings, with Zoom Apps features `startRTMS`, `stopRTMS`, `getMeetingContext`,
     `getMeetingUUID`, `getAppContext`, `sendMessageToChat` and `openUrl`.
   - Event notification endpoint: `<your Slatebox address>/integrations/zoom/events`, with the
     events `meeting.rtms_started` and `meeting.rtms_stopped`; use the same address for
     deauthorization.
   - Scopes: `meeting:read:meeting_audio` for listening, and the Zoom card's read scopes for the
     after-call import.
   - Enter the app's client id, client secret and secret token in Admin › AI control › Integration
     apps › Zoom, then set `zoom.rtms` and `zoom.panel` to `true` under `live` in the settings file
     and restart.
   Without it, people still use **Listen to a call** with Zoom in a browser tab, and the after-call
   import works with your Zoom app's read scopes.
4. **Privacy notice.** The notice page at `/live/notice` names the services you picked, says how
   long transcripts are kept on your server and how anyone keeps their words out.
