# A presentation that plays by one clock

A presentation can carry a timetable: when each step sets out and lands, the captions, the scenes one can go to, the music and the
small sounds, in seconds. A published presentation that has one plays by it: one clock moves the camera, the captions and the
sound, anybody can stop it at any moment, look around in the real slate, and carry on. A presentation without one plays by its
steps, as it always did. Present in the editor plays by the steps too: the timetable is for the published presentation.

Slatebox has no page to make a timetable yet. It is stored and played; making one by chat comes later.

## The form

It is kept beside the deck, as `timetable`. Every number is in seconds unless it says something else.

```json
{
  "v": 1,
  "seconds": 80,
  "steps": [
    { "step": "a1b2", "from": 0, "to": 0 },
    { "step": "c3d4", "from": 1.25, "to": 3.35, "feel": "swoop", "drift": [1.5, 0, 0.02] }
  ],
  "scenes": [{ "at": 0, "title": "The lamp", "text": "A diagram from a sentence", "go": { "to": "new", "title": "Try your own", "say": "Draw how a lamp works" } }],
  "captions": [{ "at": 0.4, "to": 2.4, "text": "This is one slate." }],
  "hands": [{ "title": "Mara", "color": "#e5452f" }],
  "cues": [{ "kind": "hand", "at": 4, "hand": 0, "path": [[4, 120, 80], [5, 400, 200]] }],
  "music": { "score": "first-light", "parts": [["bed", 0, 80, 0], ["beat", 2.5, 7.5, -3]] },
  "hits": [["bloom", 2.5, 0], ["bell", 10, -12, 84]]
}
```

- **`steps`** names every step of the presentation once, in order, by its lasting name (`sid`). The first is there from the start. A
  step sets out when the one before it has landed, and moves for at most 8 seconds. `feel` is how it goes: `smooth`, `soft` or
  `swoop`. `drift` is how the camera goes on after it landed: degrees a second round and up, and how much nearer.
  `stays: true` says the camera goes on as on the step before. `words: [from, to]` says when the step's own words are read; without it
  they come and go with its moves. `tall` is what differs on a screen held upright: `lift` (`turn`, `tilt`, `lens`, `near`, `x`, `y`,
  `light`, `space`), `hold` (the notes the camera keeps in view), and `hide` and `show`.
- **`scenes`** are what the list of scenes shows. `text` is the line that names what is on screen when somebody stops there, and `go` its
  one button: `new` opens a new slate with `say` written in Ask Slatebox's field (nothing is sent), `slate` opens the slate itself, and is
  shown only where anybody may open it.
- **`captions`** are the words under the picture. Two that overlap: the later one.
- **`hands`** are the named pointers that replay how the slate was made, and **`cues`** are what happens, each at its second: see below.
- **`still`** is one line shown while it stands still, and **`end`** is `{ note, title, text }`: a note on the slate that anybody can type
  in when it is over. `title` is the button that starts a slate with what they typed (it is written in the field, nothing is sent), and
  `text` is what the empty note says.
- **`music`** is one of Slatebox's own scores (`first-light`, `low-tide`, `morning-walk`, `paper-lanterns`) and which of its parts play
  when, each `[part, from, to, dB]`. A piece made for one presentation can't be named here: people who are not signed in hear only our own.
- **`hits`** are small sounds, each `[sound, at, dB, pitch]`: `rise`, `bloom`, `end`, `bell`, `key`, `low`, `paper`, `grain`, `knock`,
  `wood`, `pencil`, `type`, `air`, `fall`.

### What happens at a second

A cue acts in the step that is on at its second. In earlier steps its note is hidden by the step's own `hide`; in later ones it is there.

| Cue | What is seen |
|---|---|
| `hand` `path: [[second, x, y, height]]`, `press` | A pointer with its name goes from place to place, and presses |
| `arrive` `notes`, `how` | Notes come: `pop`, `stand` (they get up, in 3D), `soft` |
| `type` `to`, `note`; `cursor` | The note's own words, letter by letter |
| `ask` `to`, `note`, `sent`, `hand` | A sentence typed to the agent, in its box, where the note's words stand |
| `draw` `to`, `note` | A drawing, line after line |
| `drag` `to`, `note`, `by`, `hand` | A note is moved by `by` and ends in its place |
| `chip` `to`, `note`, `hand` | A note carried on the tip of a hand, and put down |
| `dot`, `keep` | A vote on a note; a suggestion with its Keep, until it is pressed |
| `light` `notes` | Notes that were dark come into the light |
| `glow`, `shaft`, `beam` | A lamp or a fire, a light that falls through a hole, a beam that turns |
| `grow`, `cover`, `rays`, `burst`, `shade` | A line that grows, a hole not yet cut, light beside a lamp, confetti, a darker moment |

At most 5 minutes, 80 steps, 40 scenes, 200 captions, 600 cues (60 of them `drag`), 300 hits and 64 KB.

## What is checked, and where

`imports/api/common/presentation-timetable.read.mjs` is the one place, for the page and the server (what only the server does with a
timetable is in `presentation-timetable.mjs`, so a viewer never downloads it). The server takes only what it answers, and asks it again whenever a
presentation is given out, published, copied, kept in the library or exported. The page asks it once more before it plays.

- The whole picture changes at most three times in any one second, counting steps, darker moments, large lights, covers and large notes
  together (`presentation-calm.mjs`): faster flashes can set off a seizure. A cue that would be one too many is left out, and a large light goes
  out without its stutter. Steps that are too fast by themselves are refused (`fast`), and a presentation stored with such steps plays by its
  steps. The player asks the same again with the real sizes on the screen, so one that was stored before is calmed too, and so is a video made
  of it. With less motion only the steps change the whole picture, at most once a second.
- Only known kinds pass, with numbers in their range and plain words. Nothing in a timetable is run, and none of it is markup or a link.
- A timetable that doesn't fit its steps any more (one was added, deleted or moved) is not sent: the presentation plays by its steps. Put
  the steps back in order and it plays by its timetable again.
- A note a board hides is not in it: the cues that name it are left out, and a caption or a scene with its words is blank. This is the
  same rule as for the rest of a presentation (`server/methods/hidden-decks.mjs`). It holds for the lists of `tall` and for the note at the end too.
- The hands are a replay. They are drawn on a picture over the slate, have no part in who is in the room, write nothing on the slate, and
  nothing they do is stored or sent. What is typed in the last note stays in the page until its button is pressed.
- A server that doesn't know timetables, or this version of the form, leaves it out. Nothing else of the presentation changes.

## How it is saved and read

The owner's page saves it with `presentations.update({ presentationId, timetable })`, alone; `timetable: null` takes it away. Sent
together with anything else, nothing of it is saved, and the answer says so (`presentation-timetable`).

While a board hides a note, its owner's page gets the timetable without that note's cues. When the owner saves what they got, those cues
are kept as they were stored. Naming the note in what is sent replaces them.

Visitors go on playing what was published until it is published again, as they do with the steps. That holds for a timetable that is
new, changed or taken away. A visitor gets the steps without their names, so the timetable they are given calls each step by its place
(`"0"`, `"1"`, …) instead.

An agent has no way to write or read one yet. The published list of tools does not change, and `presentations.get` through `exec`
answers what it did before. When timetables can be made by chat, `presentations.get` will give the owner's agent the form above, and
the same check stands before anything it sends.

## How it plays

`imports/ui/components/presentations/timed/`, fetched only for a presentation that has a timetable:

| File | What it does |
|---|---|
| `film.mjs` | A second in, what is on then out. Pure. |
| `clock.mjs` | The one clock: the sound card's time while sound plays, else the page's. |
| `drive.mjs`, `lift.mjs` | The slate at that second, flat and in 3D. Made from the step before, the move and the moment, so any second is one picture however it is come to. |
| `over.mjs` | What is laid over the slate: pointers, words as they are typed, a drag's hand, dots, Keep, a chip, the lights of a flat step. |
| `lines.mjs` | What is said of each step, and what of it is written under the picture. Pure. |
| `look.mjs` | A hand on the camera, and the way back. |
| `sound.mjs` | The sound from any second on, worked out in the page. A file of its own. |
| `player.mjs`, `TimedPlayer.jsx` | Play, stop, go to, look around, carry on; and the controls. |

A slow machine draws fewer pictures of the same seconds. A tab nobody looks at stops, and waits to be asked. With less motion the steps
are finished pictures that fade into one another, with no pointers, finished words, and lights that are on or off. Without 3D it plays flat; a step whose frame only holds its words keeps them in that place, and shows its notes beside them. If its files don't come, or the timetable can't be played, the
presentation plays by its steps.

The music and the small sounds are the timetable's own. The sound set for the presentation in the editor is not asked for while it
plays by its timetable, so the two never play together; where it falls back to its steps, that sound comes back. Sound turned off in
one stays off in the other, in this browser.

What is said of a step (its `narrative`, where the presentation shows it) stands under the picture only when it stands nowhere on the
slate, and comes with the step's own words. A screen reader hears each step's words once.

As it begins, and once more in the longest step in 3D, a line says "Press anywhere to stop and look around", until somebody has. Stopped,
a button that goes to `slate` opens it at the largest note of the step that is on (`?note=`), in 3D where the step is in 3D (`&view=3d`).

Keys: space or K stops and goes on, the arrows go from scene to scene, C is captions, M sound, F full screen. Stopped, Shift with
the arrows looks around, plus and minus come closer and go back.
