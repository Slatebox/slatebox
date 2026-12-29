# Designs made in steps

A flyer, post, poster, invitation, menu or card asked for in Ask Slatebox, made the way a designer works: a few ideas that
differ, roughs, a look at the true picture, the best one finished, and what is still weak put right. The result is
ordinary notes, words and SVG drawings on the slate. Nothing is a flat picture and no image model is called.

**Off by default.** While it is off, a design is drafted in one answer, as before (`exec/design-draft.mjs`).

While it is on, the steps make a design the start conversation settled on, and a message that is plainly a design and
nothing else (`plainDesign`). Whether any other message asks for one is the agent's to say, in the answer that drafts it, so
those are still drafted in one answer. What a page made in steps is held to is `given.mjs`: code sets the words, so they are
checked to the letter.

## The steps

| Step | Who | What |
|---|---|---|
| Idea | `design.idea` | The words, from the request alone, and up to three ideas made with different moves. One is always type alone |
| Words | code | Each fact is checked (`words.mjs`, `facts.mjs`), then set by size, place and contrast (`layout.mjs`). The first whole design is shown here |
| Roughs | `design.draw`, one call for each drawn idea | An SVG in the page's own coordinates, drawn around words that are already in place |
| Look | `design.look` | A stranger sees only the picture and says what is drawn, who would know it and what is wrong with it. Then, where nobody chooses, two designs are compared, both ways round. A pick that changes with the order counts for neither |
| Finish | `design.draw`, two calls | The main drawing, then what is behind and around it |
| Repairs | `design.look`, up to two rounds | At most four changes from a fixed list (larger, move, color, remove, draw again). A round is kept only if it wins both ways round |

`words.mjs` holds the words to the request before anything is set. A number left out or added, a word they did not say, a
dropped "no" ("No dogs allowed" as "Dogs allowed"), and a price, a time or a day put beside the wrong thing are each sent
back once, and a second time end the run. A name or a notice that is not on the page is asked for once too, and then the person
is told it is not there: code can't always tell a name. A swap with no words beside it to compare can't be seen.

### Spelling: code alone

`spelling.mjs` reads the request and puts right what has one reading: days and months, "my moms 70th birthday", "were closed" where it
opens its clause, "dont", a list of plain misspellings, and the capital at the start of a line whose first word is an ordinary
one. The model is told the list (`spelling` in its request) and code applies it whatever comes back. What could be read two ways
("my kids teacher": one kid or two?) is told as `twoReadings` and gets a line of its own when it comes back as typed. A word that is
right is never made wrong: code touches only what is certain, and what is not stays as the person or the model wrote it. So a capital
or an apostrophe the model gave stays ("Ruben" for "ruben", "St Anne's", "We're moving!"), what may be a name or a brand is no slip
("my band seperate ways", "teh tarik", "coffe & co"), and a handle, address, code or quoted word is never changed.
Only English is put right. Times ("5pm", "6 PM") are written one way over the page, the way they typed theirs.

The check uses the same list. A word counts as said when it is theirs, theirs put right, or the same day, month, number or short form
written another way ("Jan", "January"; "we're", "we are"), or one of theirs with another ending ("Babysitting" for "babysits"), but not
where the ending is the fact ("closed", "Mondays", "a free drink"). A word one letter off that can be a
name ("Marta" for "marrta") is set back to theirs and named in the reply; an ordinary word the agent put right ("stopped" for "stoped")
stays right. Before a word goes on a list there, add an example that must not change to
`scripts/design-spelling.test.mjs` or `scripts/fixtures/design-right.mjs`.

The first answer is sent back for anything that is not theirs or is missing. The second answer ends with nothing only when it brings
something people act on that nobody gave (a number, a price, a date, a time, an address, a web address), or two prices the wrong way
round. Everything else makes the design, and the reply names it: "I was not sure of “mobile”: take a look before you use it", and "Not on
it: noon" for what they gave that is on no line.

### A line speaks to its reader: the model writes, code checks

"I teach older people to use their phones" is said to us. With the "I" cut off it orders the reader about. The model writes such a line
anew ("Phone lessons for older people"), because code can't write; `reader.mjs` holds it to the sentence:

- every word is theirs, another ending of one of theirs, or stands for their verb in a short list (teach, lessons; need, needed; fix, repairs)
- every person and thing of the sentence is still on the page, and so is the verb in one of those forms

So no price, place or promise can come in and nobody it is for can drop out. "Seniors", "volunteers" and "free" are refused. Their whole
sentence is always allowed. A line that fails is sent back once. The second time it is left out, and the reply names it and asks how
it should read; when there is nothing else to put on the page, their whole sentence is set. "Her name is Gloria" becomes "Gloria" by code.

### What comes out

`checkWords` answers `{ words, wrong, soft, left, say }`. Each word has a `kind` (`headline`, `about`, `fact`, `item`, `heading`, `from`,
`ours`; `kinds.mjs`): lines of one kind belong together and get one size. On a page that is there to be answered (lost, for sale, a job, a list
to sign) the line that says how is marked `answer`. `say` is what the reply adds about the words, or empty:
"I wrote mom's and January."

### How large a line is

`layout.mjs` sets sizes by what a line is for, whatever level the model gave it:

- when, where, for how much and how to reach somebody is never smaller than a line that says who or what
- the way to answer is the largest line but the headline. An invitation is about its day: there the reply is as large as the other facts
- on a sheet of Letter or larger nothing is under 14 points. A list of more than eleven lines is read up close and may be smaller

On a page of type alone, or beside a photo's place or a drawing of ours, `fill.mjs` then uses the room under the headline: the way to
answer grows until it fills its column or is 45 hundredths of the headline, the other lines grow together after it, a price a little more
than the rest, and the space that is left lies between the groups and at the foot. On a full page the headline goes on one line or gives
way in small steps, and the ordinary lines a little, when the way to answer gains more by it.

Where it does not fit, the headline gives way first, then the lines that say who or what. No line is dropped. `scripts/design-line-sizes.test.mjs`
holds this on over 270 whole requests.

### Three to choose from, whatever happens

Where a person chooses, each drawing is looked at by the stranger before it is offered (at most 10 seconds; no answer is no
complaint). One goes when nobody would know what it is, when it was taken for another thing than was meant (by its name, or by one
short question, `design.same`), or when a part is wrong: no figure is better than a wrong one. It also goes when it was cut
off or refused twice, when a measured fault can't be repaired, or when words on it stay hard to read.

`shapes.mjs` fills its place at once and without a call: the same words in the same colors and type, with a drawing of ours (cut paper, an
awning, rings, hills, a frame with sprigs, a stem) that fits the occasion. When no pictures are wanted it is type set
another way. The run's log names why each one fell out.

An answer that stops at its cap is asked for once more with one step less thinking (`thinkLess`): the cap holds the thinking and the
answer together. After 30 seconds nothing is asked for again; ours takes the place.

### A place for their photo

A design about one real thing or being (a lost cat, a house for sale, a memorial, a missing bike) begins with a large empty place for its
photo, and nothing is drawn: a drawing would be of some other cat. The second is type alone, the third has the place elsewhere. When
they ask for the place, all three have it. `photo-place.mjs` finds both kinds by their words and lays them out. On the slate the
place is a note of the page (slot `picture`) that says "Put your photo here"; a photo put there takes the words away. The words are for whoever
edits the page: they are in no file, print or published copy (`empty-place.mjs`), whoever only reads the slate does not see them (`quietPlaces.mjs`), and the bar over the place has **Add photo**. The three are called by
what differs: Photo on top, Big letters, Photo below.

`measure.mjs` checks every version: numbers and exact words are there and none was added, words are inside the page, large enough, clear of
each other and readable on what is really behind them. A version that fails is never shown. `hardToSee` measures how much of the drawing can't be told from what is behind it (black on
dark green); more than half is a fault, repaired with a color of the design's, then lighter or darker, then a plain ground behind it. These checks are a gate, not a
score of beauty.

`steps.mjs` is the whole of it with everything outside passed in, so the tests run it with a stand-in model. `runs.mjs` adds
the meter and the slate, `run-store.mjs` the row a run lives on, `meteor.js` the models.

## Settings

A switch below the design studio's own (`settings.design.on`): with that off, nothing here runs. `settings.design.steps`, then the values stored under `state.design` in AI control, which win. `config.mjs` has every value
and its bounds; a wrong one is ignored, with a line in the log.

| Value | Default | What it does |
|---|---|---|
| `on` | `off` | `off`, `staff` (the addresses or `@domain`s in `staff`) or `everyone` |
| `ideas`, `rounds` | 3, 2 | How many ideas are drafted, and how many times the chosen one is repaired |
| `looks` | true | Off, code's own measures choose between designs |
| `ownLine` | true | One line may be written for them. It holds no fact and is pointed out in the conversation |
| `ceilingMicros` | 40000 | What one design may cost ($0.04) at the bound models' prices |
| `seconds` | 170 | The longest a run goes on. What it has by then is what they get |
| `calls`, `tokens` | 40, 400000 | The same limits where nothing is metered: an own key, a self-hosted server |
| `freeMisses` | 5 | How many designs a day that came to nothing cost a person nothing. One count with the drawings swapped and the changes to a presentation that changed nothing (`methods/presentationReply.mjs`) |
| `ideaTokens`, `roughTokens`, `mainTokens`, `restTokens` | 7000, 9000, 16000, 8000 | The most one answer may hold, thinking included |
| `lookTokens`, `repairTokens` | 1600, 2500 | The same for the looks |

**To turn it off** set `on` to `off`; runs under way finish. Turning `design.idea` or `design.draw` off in AI control does the
same, and turning `design.look` off leaves the choosing to code.

## Models

No model is named here. Admin, AI control, Bindings sets the model of each step. Until a row is set, `design.idea` follows
the drafting model, `design.draw` follows `design.idea`, and `design.look` follows the model that reads pictures.

A good start is Muse Ember 1.1 (`muse-ember-1.1`; $0.07 and $0.35 a million tokens in and out; it reads pictures) on all
three. Its price is in the list (`metering/prices.mjs`); any other model needs one there or on its row in AI control, or it is
counted as the dearest model we know. When the idea, one drawing and that drawing finished don't fit under `ceilingMicros` at
those prices, designs are drafted the older way and the log says why. Set the reasoning effort on each row, because this model's own default is its highest: medium for `design.idea`,
low for `design.draw`, minimal for `design.look`. Every answer schema is strict, as that model requires.

## Money

- One design is one metered request (feature `design`), counted in the free agent allowance like any other.
- Before a call is sent, the most it may cost is set aside from the ceiling. One that doesn't fit is sent shorter or not at all.
  A picture is set aside at 1,800 tokens until the model has answered about one, then at what it counted, so a model that counts
  pictures much dearer can pass the ceiling by the first few looks.
- **A design that comes to nothing costs the person nothing.** Charges wait until their page has been given a whole
  design (`metering/context.mjs holdCharges`). If it never was (none was made, they stopped it, the page was closed), the server's operator pays, up to `freeMisses` a day for each person and only while the
  day's own-cost ceiling is not reached. The free request is given back too.
- A person's or team's own AI for drafts serves the idea and the drawings, and theirs for reading pictures the looks; their
  provider bills each call as it is made. Without one for pictures, code chooses. Someone whose own AI answers drawing requests
  in the conversation but not drafts keeps the older way, so the switch never moves them to this server's model.
- A run stops when its page has not asked about it for 30 seconds, and when the same person starts another.

## What a page does

`canvasConversation.preview` answers at once with `run: true`. `watch.mjs` (`imports/api/common/design/`) asks
`canvasConversation.designProgress` once a second until there is one to see, then every two, and waits when told too many ask. Each better version replaces the last. `designStop` leaves the best
so far. Keep sends the number of the version on their screen, and that one is saved, as one save and so one Undo.

These still go the old way (`route.mjs`): sheets of several pieces, tear-off tabs, pages with places for several photos of theirs, requests
with nothing to say, and letters the design fonts don't hold.

## Changing one by saying it

What a sentence asks of a page is read by rule first, in the browser, and costs nothing (`api/common/design/say.mjs`). What people
type when something is wrong is read there too (`heard.mjs`: "a week later", "it's at 1:30 actually", "spelled Norah"). A sentence
that may mean two things is asked about in one short question, and what no rule reads goes to the agent. Every reply that changes
something names it, and one Undo takes it back. `scripts/fixtures/design-typed.mjs` holds over 900 sentences with what each one
changes; about 240 are answered and change nothing, and about 265 go to the agent.

While designs wait to be chosen (`ui/components/design/waiting.mjs`), "you choose" and "looks good" take the marked one. A fact is put
on all of them, a look on the marked one, and nothing else is started over them.

## Examples

`examples.mjs` has one function, `examplesFor(request)`, which answers none today. Its header says what goes behind it. Only a
model this server is itself the customer of is ever shown an example.

## Trying it

`designs.lab` (`lab.js`) makes a design whatever the switch says, and answers its cost, time and steps. It is for
administrators, and only where `public.env` is `dev` or `test` and `design.lab` is true.

`designs.ask` (`door.mjs`) sends one call of a step and answers what the model said, so a checkout's own steps can be tried on
many requests against that site's models. It answers a made-up person (an address on `probe.invalid`) who shows the key whose
SHA-256 is in `design.labKey`; anybody can make up such a person, so without that value it is closed. One person may ask for $1.50 in all, and what
is asked counts as the site's own cost of the day (`metering.absorbed`), where it ends too.

Tests: `scripts/design-parts.test.mjs`, `design-facts.test.mjs`, `design-spelling.test.mjs`, `design-reader.test.mjs`, `design-answers.test.mjs` (whole requests, with answers cut as the trials' model cut them), `design-steps.test.mjs`, `design-runs.test.mjs`, `design-methods.test.mjs`, `design-door.test.mjs`, `design-looks.test.mjs`, and
`design-steps.spec.mjs` for the real canvas in Chromium and WebKit. They use a stand-in model. How well a real model draws
is for a trial to say.
