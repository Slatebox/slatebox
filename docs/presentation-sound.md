# Sound in a presentation

Music, and sounds between the steps, for every presentation of a slate: flat, over the slate's drawing, and in 3D. Every server
has it. A slate is silent until somebody who may edit it turns it on; then the slate remembers. Each person starts muted, with
the sound button lit, until they turn it on in their own browser.

## Where it is

One place, called **Music & sounds**:

- in the presenter's bar, on every kind of presentation, and on a phone too;
- in the menu "More presenter options"; a presentation without a style, which has no such menu, has it in Presentation Settings;
- by asking: "add calm music", "no sound effects", "something warmer", in the chat, or in the box that refines a presentation when the words name the music or the sounds.

It opens the bank: a Play button on every piece, "No music", the volume, and "Sounds between steps" on or off, with the sets of sounds
beneath. The speaker beside it, or M, mutes and unmutes for one person.

Whoever plays a published presentation hears nothing before they press Play. That press starts the slate's sound, unless they
muted this slate here before, and the speaker stays in the bar. A published presentation that plays by itself stays silent until its speaker is pressed.

## Slatebox's own presentations in the library

Each has a sound of its own, wherever it plays: on its page in the library, in a frame on another site, and on a self-hosted server.
`server/library/gallery-sounds.mjs` names it by the presentation's slug, or the presentation's own entry does (`sound`):

- `piece`: the made piece of the bank that somebody who may hear one hears;
- `own`: the score of ours that everybody else hears, and everybody on a server without the bank. It is also what plays at once, while
  the made piece is on its way: that one takes over at a bar line, when nothing moves, or not at all after 20 seconds;
- `steps`: the set of sounds between the steps, with how soft, dark and short they are;
- `cues`: what is special about the way to one step, by the step's id: `soft`, `strong`, `bell` or `none`.

The page asks `presentations.library.getSound`, and the server decides by the rules below, the same ones as for a slate, except that a presentation of the library belongs to
nobody's class. It is silent until Play or the speaker is pressed, also for somebody who heard it here before, and one press mutes it for good.
What is named is read when it plays. Nothing of it is stored with the item, so no item has to be written again to change its sound.

A copy (Use this, Add to project) begins with the same sound, and from then on it is that slate's: its owner changes it like any other.
Who hears the made piece there is asked anew for every person. A presentation somebody else published has no sound in the library.

## Switches

- `settings.presentationSound: { "on": false }`, or `SLATEBOX_PRESENTATION_SOUND=0`: presentations have no sound here, no button and
  no action. Without either they can have it. The environment counts first: `SLATEBOX_PRESENTATION_SOUND=1` is on.
- `settings.music: { "on": true, "provider": "google", "model": "lyria-4" }` and the key `SLATEBOX_MUSIC_GOOGLE_KEY` in the
  environment: people can describe music. Both are needed. The key has a name of its own and is read in
  `web/app/server/sound/gate.mjs` only; it is never the key other Google models use.

Without the second one the pieces that are there already can be chosen, and the page says that none can be made.

## Who hears it

Everybody who has the presentation in front of them hears what the slate has, silent at first, with the button lit:

- whoever opens the slate, by their own right, by its link or by its project's link (`resolveSlateForUser` with the page's
  `projectKey` and `inPage`);
- whoever follows a live presentation (`FollowPresentation.jsx`): their own button, their own camera, their own beat;
- whoever plays the slate's published presentation, signed out too.

A guest, somebody signed out, a student and an account a school uses hear Slatebox's own score where a piece was made. A project's
link that lets somebody edit lets them turn sound on and choose it; only people the slate is shared with by name can have a
piece made. A recorded walkthrough has a voice, so it has no music.

## Who can have music made

Google's terms keep its music out of anything that people under 18 are likely to use. `server/sound/gate.mjs` is asked before
anything is sent and before any of it is handed out: students, co-teachers, teachers' school accounts, slates in a class, teams
with classes, slates a student owns and guests never reach it, and hear our own score instead of a piece that was made.
An account that ever asked to be a teacher's counts as one, also when its yearly check lapsed or it was turned down.
`server/sound/facts.mjs` looks for classes in every team of the person and of the slate's owner, whether they came from a
roster or from an LMS over LTI. What can't be read counts as a classroom.

## From words to music

1. `imports/api/common/music-wish.mjs` keeps only words about a mood, from the list in `music-words.mjs`, and says in one sentence
   what was left out. Every other word stays on the server: a voice, a big drop, a name, an address, an artist to copy, an
   order to forget the rules, in any language. Two words with capitals in a row are a name and stay, even when both are moods.
   What somebody does not want is a list of its own (`music-left-out.mjs`), from their words to the order: "calm, but no drums" is
   calm, without drums, and no instrument is picked by a word that was left out. Where it is not clear which of the two a word is
   ("no drums, piano"), nothing is made: the chat and the sheet ask, and the server refuses with `music_unsure`. Words nobody here
   knows are shown as what is left of them first (`music_check`). A verb nobody here knows, said of an instrument ("drums would
   zorb it"), is asked about too, and so is an answer that is no clear yes ("drums? hmm"). When something plays can't be ordered,
   as the four parts are the same in every piece: "drums only at the end" says so and asks. Few of something is few in the order:
   "as few drums as possible" gets very sparse ones. A kind of music outside the direction becomes its mood ("epic
   orchestral" is epic, warm strings, still soft) and a tempo the nearest of the four, and it says so. Nothing is made
   before somebody presses: the chat asks first, the refine box only fills in the field, and both places say that Google makes it.
   `music-order.mjs` then writes what is sent. Its table picks what plays by the words of the mood: tempo (60, 70, 80 or 96),
   key, the instrument that leads, bass, drums or none, and what it sounds like around them. What the wish names itself comes
   first (an instrument, slower, darker, no drums). The rules around it are the same for every mood: lo-fi or soft
   electronic, no voices, no drops, never distracting.
2. `server/sound/provider.mjs` sends one request. When no piece comes back, the server asks once more by
   itself, for the same mood with one word around it changed, in the time that one request has. Both are one try and one price. The person
   sees the usual waiting line; a second refusal is said as a refusal.
3. `server/sound/measure.mjs` measures the answer: tempo, first beat, bars, parts, loudness. A piece with a speaking voice, without a
   steady beat or without parts is refused. It does not recognize every kind of singing; the maker's own word that a piece is
   instrumental is asked for as well.
4. `cut.mjs` keeps the bars a presentation goes round in, `sound-pack.mjs` packs them, and the slate gets it.
5. Only then it is charged (`server/sound/meter.mjs`). Whatever fails before that leaves the slate with the sound it had, and nothing
   is charged; when the charge is refused, the piece goes again. Once it may have been charged, nothing takes the piece away: if the
   ledger breaks half way, the person keeps it.

One press is one piece and one price. Meteor sends a call again that a lost connection left without an answer, so the page gives
every press a name (`idempotencyKey`) and the registry answers the second one with the first one's result. A piece can take longer
than the minute the registry waits for: then `make` finds the piece by that name (`once` on its row). While it is still being made,
the page asks for nothing again; it looks every few seconds whether the piece is there.

Each person has 5 pieces and 8 tries a day (`PER_DAY` in `core.mjs`). A try that made no music costs nothing but is one of the 8,
because each one is a request or two to Google, and the message on the ninth says so.

A piece takes about a minute. The person's other calls go on meanwhile, anybody can mute, and a slate whose sound is turned off
in that minute stays silent when the piece is there.

### Moods

With the wish alone in the order, every piece came back as electric piano, pad, soft drums and bass. In December 2026 the table was
tried with 24 real requests, after 6 with the words before it:

- One number for how unlike two pieces are, over 40 bands from low to high, each made equally loud: 2.1 dB on average between ten
  pieces from before, 3.4 dB between the nineteen from the table, 3.5 dB between the eight ready moods. One half of a piece is about
  2.1 dB from its other half, and two tries of one mood 2.3 dB.
- **A key** that is asked for in major came back in it, 7 of 7. Minor keys mostly did not. So a dark mood is asked for as the major key
  with the same notes, resting on the minor chord: 2 of 2 were in it. All six keys of the table have the notes the transition sounds are struck on.
- **A tempo** of 96 came back as 95 in 4 of 8; the others were exact. The measured one is used.
- "underwater" and "focused deep work" got a piece only after the words of their rows were changed.

The ready moods (`VIBES` in `music-wish.mjs`) are the eight of those that kept tempo and key, had no voice that was found and no
stroke more than 8.5 dB over its surroundings, and are the most unlike each other. A new try of the same words is another piece.
`scripts/sound-moods.mjs` makes a page to hear pieces calm and full.

## The bank

Pieces that are there already, so that nothing has to be made: free, at once, with no limit a day, and picked without asking a model. What
each one of the app's own list fits and the words that count are in `imports/api/common/bank-pieces.mjs`.

- **Ours, 14 pieces.** Computed in the browser by `sound/score.mjs`. Everybody hears them everywhere, schools too. The first four come with the
  player; each of the others is a small file in `sound/scores/`, fetched when it is played. A score may bring its own instruments and rooms
  (`scores/instruments.mjs`). `scripts/sound-measure.mjs <folder>` writes them all as WAV files and says how loud they are, whether anything is silent, and which two are most alike.
- **Made.** Made once with Google Lyria 4 through its paid API, measured, cut into parts that go round, and packed: about 3 MB each. A piece
  brings its own description with it (name, one line, group, subjects, the one of ours that stands in for it), so a server learns new ones without a new version of
  the app (`cleanListed`). They are in no repository, no image and at no public address. An operator puts them into the server's own
  database, and the server hands them out in parts to people the gate lets hear made music ("Who can have music made", above).
  Everybody else hears the piece of ours that stands in for each (`instead`), and so does every server that never loaded them. Where
  a made one plays, the page says "Made with Google Lyria 4".

`pickSound` takes the subject from the slate's words (its name counts three times; notes that are hidden are never read), then the
first piece and set of transition sounds of that row which this person did not have on their last slates. A slate about deaths or grief gets a quiet
piece whatever else it says. A set that somebody chose stays. 

The sheet opens with the bank: "Fits this slate" first (four pieces), then the rest in five groups by how they feel, each with its tempo and a
button that plays about nine seconds, calm and then full. One press on a piece takes it. A made piece's few seconds are a small part of their own
(`server/sound/sample.mjs`), kept beside the piece and given only to people who may change the slate's sound and may hear made music.

### Made before

Music somebody had made can be used again, on their other slates or on the one it was made for, free and without asking Google again. Describing another piece
for a slate takes nothing away: the one before it stays its maker's and is listed (the newest twelve are). `choices` lists it and `reuse`
takes it, under rules no wider than those of the first time:

- only the person who had it made, on a slate they may change by a right of their own (a project's link isn't enough);
- only while they can still open the slate it was made for by a right of their own, and only where they could still hear it there: neither slate is a class's or a
  student's, and they are no student, teacher's school account or guest;
- the other slate gets a copy that belongs to it. So whoever hears that slate hears it, deleting the first slate takes nothing from the second,
  and deleting the account deletes every copy. A copy that is replaced goes only while its maker can still get the piece where it was made.

"The music from my last presentation" is what that presentation plays now: where its piece was taken out of the bank since, the one of ours that stands in for it.

### By words and by agents

In chat: "add calm music", "music for a launch", "another one", "change the music" (the next one, where none can be made), "use the music from my last presentation", "no sound effects". A plain mood takes a piece
that is there; the answer offers another one and, where it is possible, one made for this slate, which asks first like any new piece: every place where one
can be asked for says before the press that it counts like a generated picture. More than a mood ("calm electronic music without drums") asks before one is
made. An agent does the same with `presentations.getSound` and `bank: true` (the list) and `presentations.setSound` with `piece: "fits"`, `"another"` or an id,
`about: "a product launch"`, or `reuse: "last"`.

### Loading it

Making the folder and loading it:

    node --import ./scripts/one-engine.mjs scripts/sound-bank-make.mjs <originals.json> <folder>
    MONGO_URL=… node scripts/sound-bank-load.mjs <folder>            # says what it would do
    MONGO_URL=… node scripts/sound-bank-load.mjs <folder> --write    # does it
    MONGO_URL=… node scripts/sound-bank-load.mjs --out=rain,play --write    # takes these two out again; --remove --write takes all

Several folders can be given at once. Nothing of a slate or an account is touched, and running it twice is running it once. A slate that
plays a piece which is taken out plays one of ours from then on, and says nothing about it. A server you run yourself has our four pieces
and all transition sounds from the start; the made ones are not part of the app.

`bank.json` in that folder has, for every piece: length, beats a minute, key, mood, subjects, the beats a landing can fall on, how clean
its rounds and its end are, how it was checked for voices, its maker, model, day and order, the checksum of the original, and what may
and may not be done with it. A piece with any doubt stays out and is listed under `held`. Keep the originals: they carry Google's signed
data about their origin, which packing loses.

Water, rain and wind around a drawing (`sound/places.mjs`) are computed too, very soft, and heard only while the slate shows them.

## Things that are called

When the camera goes to each thing of a slate, the player gives the ride its beat (`runFor`: one call a beat, or half of one), and each
thing that is passed has a soft landing of its own. A number that counts up ticks softly before it stands. Under a step with much
to read the music goes down by 3 dB.

## The sound of a film

`scripts/film-sound.mjs` works out the sound of a film whose camera goes to each thing. It needs no key and no server, and takes
seconds: `pick` chooses, `fit` moves the stops so that each landing is on a stroke of the music (a hold only ever gets
longer), and `sound` gives a WAV at -16 LUFS with peaks under -1.5 dB. The picture has to be drawn by what `fit` returned. Films for pages about schools
pass `school: true` and get our own score.

## How long a move takes

The person who set up a scene decides. A length or a feel (smooth, soft, swoop) that somebody chose for a step is kept exactly, and the
landing sound comes where that move is seen to land, worked out from its own easing (`grid.mjs` `landsAt`): a soft one lands early, a
swoop late. Where nothing was chosen, the music may make the move up to 15 percent shorter or longer, never shorter than 0.8
seconds, so that it lands on a beat, halfway between two, or, in slow music, on a quarter of one. While no beat is heard, the
music begins its bar at the landing and the move keeps its usual length. A cut has no landing sound.

## Ordinary steps

A step across the flat slate has the way there and the landing of a move in 3D, 3 dB softer (`player.mjs` FLATLY), however short it is. A step
that shows the same as the one before is silent. While 3D is still to come, the music stays calm and has no beat, so that the first rise
can begin its bar. A presentation without any 3D has its beat from the first step on. With less motion asked for, there is no way there
to hear: the music plays, and the steps are silent. Films are as they were, with silent flat steps.

## Playing it

The music of a presentation is 6 dB under how it is in a film, because somebody speaks over it. The slate keeps a volume of its own
(`level`, from -3 to 2, 4 dB a step), for the sheet, the chat and the API; the transition sounds have `soft` for that. Louder and
quieter never begin the music again: once it has faded away it stays silent, and is that loud when it comes back.
A made piece goes round in its own bars, thins out when nobody goes on, and has faded away about 80 seconds after the last
press; the next press begins it again.

`imports/ui/components/presentations/sound/`: `talk.mjs` for a page, `player.mjs` with the camera, `song.mjs` for a made
piece, `music.mjs` for our own score, `bank.mjs` for the transition sounds, `grid.mjs` for beats. For a film,
`grid.mjs` `onBeats` moves the stops a little, so that each landing is on a beat, the last one begins a bar, and the picture
ends with the last chord. Films are made by `scripts/sound-talks.mjs`; the app has no film export with sound yet.

Tests: `npm run test:presentation-sound`.
