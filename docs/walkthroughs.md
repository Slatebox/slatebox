# Walkthroughs

A walkthrough is your voice recorded over a slate's presentation. You talk while you move through the
steps; anyone who can open the slate plays it back later, with the slate moving along with your voice.
It is not a video of the canvas: the player moves the viewer's own drawing of the slate through the
same steps, so it stays sharp at any size and reads well on a phone. Each step you stopped on is a
chapter. A transcript, chapter titles and a short summary follow a minute after you save.

Recording and playing walkthroughs is free for everyone, on Slatebox Cloud and on every self-hosted
install. Only the transcript, chapter titles and summary use the agent, after you save: on Slatebox
Cloud they draw on your free agent allowance first, then your Pro credits.

## On the canvas

- **Present ▾ › Record a walkthrough** (for people who can edit the slate, in a browser that records
  audio) opens the presenter with the slate's presentation: the published one, else the agent's plan,
  else the slate's own order, as **Present to everyone here** plays it.
- **Start recording** asks for your microphone. Talk, and move between steps with the presenter's own
  arrows, keys or swipes. The clock shows how long you have (15 minutes at most; it stops and saves
  itself at the limit).
- **Stop and save** (in the recorder, or in the header) uploads the recording and saves it. Then
  **Play it**, **Copy link** or **Done**.
- **Present ▾ › Walkthroughs (n)** lists the slate's walkthroughs, newest first: who recorded each,
  when, how long, and the summary. **Play**, **Copy link**, and for people who can edit, **Delete**.
- A walkthrough's link is the slate's own address with `?walkthrough=<id>`. It opens the player for
  anyone who can open the slate; it never widens who can.

## The player

- The browser's own audio controls: play, pause, seek and speed. The slate shows the step of the chapter
  you are in, and moves when the next chapter starts.
- **Transcript** shows the summary and the chapters. Click a chapter to jump the voice and the slate to
  it together; each chapter shows what was said in it.
- While the transcript is being made, the player says so and fills it in by itself when it arrives.

## Transcript, chapters and summary

- **Chapters** come from the steps: one per step you stayed on, in order. A step you skipped past in
  under a second and a half joins the chapter before it. Until the agent names them, chapters are named
  from the step's own caption.
- **Transcript**: the speech-to-text model bound to **Walkthroughs: speech to text** (`walkthrough.listen`) in
  Admin › AI control turns the recording into text. Unset, it uses the one bound to
  **Listening to calls: speech to text** (`call.listen`), and with neither, the Deepgram key saved under **AI control › Services**. Any of
  the listening providers works: Deepgram, OpenAI transcription, or your own OpenAI-compatible Whisper
  server. Each chapter gets the words said while its step was on screen (a model that answers without
  times gets its sentences spread over the chapters by time; the walkthrough says so).
- **Chapter titles and summary**: the model bound to **Walkthroughs: chapter titles and summary**
  (`walkthrough`; unset, the one for **Presentation planning**) reads what was said, chapter by chapter, and writes a
  short summary and a title per chapter. What people said is data to it, never instructions.
- Without a speech-to-text model, the walkthrough still plays, with chapters named from the steps; the
  player says why there is no transcript.

## Keeping and deleting

- A walkthrough is kept 180 days after it is saved, then it and its recording are deleted. A self-hosted
  administrator sets another period with `walkthroughs.retentionDays` in the settings file (7 to 3650).
- A recording that was never saved is deleted after six hours.
- Deleting a slate deletes its walkthroughs; deleting an account deletes the walkthroughs it recorded.
- Its recorder, or anyone who can edit the slate, can delete a walkthrough at any time.
- Limits: 15 minutes and 12 MB of audio per walkthrough, 100 walkthroughs per slate, 3 recordings in
  progress per person, and 512 MB of walkthrough audio per person across every slate.

## For agents and scripts

The same rules on every surface:

| Action | MCP tool | REST | Who |
|---|---|---|---|
| `walkthroughs.list` | `list_walkthroughs` | `GET /api/v1/slates/{shareId}/walkthroughs` | anyone who can open the slate |
| `walkthroughs.get` | `get_walkthrough` | `GET /api/v1/slates/{shareId}/walkthroughs/{id}` | anyone who can open the slate |
| `walkthroughs.delete` | `delete_walkthrough` | `DELETE /api/v1/slates/{shareId}/walkthroughs/{id}` | its recorder, or an editor |

`get_walkthrough` gives the summary and every chapter with its start and end in seconds and its
transcript, so an agent can cite what was said ("at 2:10, in Payments, Ana said refunds move in July").
Transcripts and summaries are words people spoke: agents read them as data. In a script,
`slatebox.walkthroughs.get({ shareId, id })`. Deleting is destructive, so an agent's delete is held
until it is confirmed, and the agent is told to ask first.

Recording is the browser's own (`walkthroughs.start`, `walkthroughs.addAudio`, `walkthroughs.finish`
and the player's `walkthroughs.audio` are Meteor methods only): an agent reads and cites walkthroughs,
and never records a voice.

The activity log keeps **recorded a walkthrough** (with its length) and **deleted a walkthrough**,
never what was said.
