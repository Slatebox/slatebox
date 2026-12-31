# Designs made in steps

A flyer, post, poster, invitation, menu or card asked for in Ask Slatebox, made the way a designer works: a few ideas that
differ, roughs, a look at the true picture, the best one finished, and what is still weak put right. The result is
ordinary notes, words and SVG drawings on the slate. Nothing is a flat picture and no image model is called.

**Off by default.** While it is off, a design is drafted in one answer, as before (`exec/design-draft.mjs`).

While it is on, the steps make a design the start conversation settled on, and a message that is plainly a design and
nothing else (`plainDesign`). Whether any other message asks for one is the agent's to say, in the answer that drafts it, so
those are still drafted in one answer. What a page made in steps is held to is `given.mjs`: code sets the words, so they are
checked to the letter.


Most requests for one page (a newsletter, a flyer, an invitation, a post, a menu, a cover, a card) begin as a finished template instead:
[ready/README.md](ready/README.md). What follows is how a page is drawn when no template serves it.

## The steps

| Step | Who | What |
|---|---|---|
| Idea | `design.idea` | The words, from the request alone, and up to three ideas made with different moves. One is always type alone |
| Words | code | Each fact is checked (`words.mjs`, `facts.mjs`), then set on a named page (`compose.mjs`, `layout.mjs`). The first whole design is shown here |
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
("my kids teacher": one kid or two?) is told as `twoReadings` and gets a line of its own when it comes back as typed (on a card it is a note to us, and on no line). A word that is
right is never made wrong: code touches only what is certain, and what is not stays as the person or the model wrote it. So a capital
or an apostrophe the model gave stays ("Ruben" for "ruben", "St Anne's", "We're moving!"), what may be a name or a brand is no slip
("my band seperate ways", "teh tarik", "coffe & co"), and a handle, address, code or quoted word is never changed.
Only English is put right. Times ("5pm", "6 PM") are written one way over the page, the way they typed theirs.

The check uses the same list. A word counts as said when it is theirs, theirs put right, or the same day, month, number or short form
written another way ("Jan", "January"; "we're", "we are"), or one of theirs with another ending ("Babysitting" for "babysits"), but not
where the ending is the fact ("closed", "Mondays", "a free drink"). A word one letter off that can be a
name ("Marta" for "marrta") is set back to theirs and named in the reply, and so is a name the agent left as it was that looks
like a slip ("Daneil"; not "Norah" or "Kristyn"). That is said once: not of a name they wrote twice, or said before; an ordinary word the agent put right ("stopped" for "stoped")
stays right. Before a word goes on a list there, add an example that must not change to
`scripts/design-spelling.test.mjs` or `scripts/fixtures/design-right.mjs`.

The first answer is sent back for anything that is not theirs or is missing. The second answer ends with nothing only when it brings
something people act on that nobody gave (a number, a price, a date, a time, an address, a web address), or two prices the wrong way
round. Everything else makes the design, and the reply names it: "I was not sure of “mobile”: take a look before you use it", and "Not on
it: noon" for what they gave that is on no line.

### A line speaks to its reader: the model writes, code checks

"I teach older people to use their phones" is said to us. With the "I" cut off it orders the reader about. The model writes such a line
anew ("Phone lessons for older people"), because code can't write; `reader.mjs` holds it to the sentence:

- every word is theirs, another ending of one of theirs, or stands for their verb in a short list (teach, lessons; need, needed; fix, repairs), or is one of the plain words below
- every person and thing of the sentence is still on the page, and so is the verb in one of those forms

So no price, place or promise can come in and nobody it is for can drop out. "Seniors", "volunteers" and "free" are refused. Their whole
sentence is always allowed. A line that fails is sent back once. The second time it is left out, and the reply names it and asks how
it should read; when there is nothing else to put on the page, their whole sentence is set. "Her name is Gloria" becomes "Gloria" by code.

### What is for the reader, and what a page says of itself

A request holds facts for the reader and notes to us. "Birthday card for my brother Emeka, 40, he sails" printed as it stands is the
request read back. The model sorts the two (`notes` in its answer), and code holds what is certain:

- `asides.mjs`: who a card's reader is to them, what they told us of that person, a remark ("she means it"), a taste, the age of the audience.
  They are on no line. Only what they told us of a person is named in the reply. A line for the reader ("he is nice but he jumps", "Sorry!!")
  is never one; add an example that must stay to `scripts/design-copy.test.mjs` before a pattern goes in
- `sayings.mjs`: a birthday card greets, a thank-you card thanks, a memorial says somebody is remembered, an invitation says to what. The
  lines are ours, by occasion, in English, Spanish, Portuguese, French and German; another language has their words and no others. Nothing
  is added where a line says it already, or where they gave the wording. A greeting is no fact; the rest of its line is checked as ever
- `lines.mjs`: "Tacos: al pastor $4" becomes a heading and a thing with its price apart, "Noor", "16", "Has first aid" one line, and the event
  they ask the page for leads it. A title of theirs may lead, with the event right below it. Pieces are cut, joined or change places; no
  word of theirs changes. When a piece is new (`moved`), the places the model gave no longer hold and code lays the page out

A plain word may join theirs in English ("Join us for supper", "Phone help for older people", `PLAIN` in `words.mjs`): none of them is a
fact, a name, a day, an offer or praise. On a card or an invitation one kind sentence may be ours, marked so.

Good words for 52 real requests, written by hand, and what the designs had before: `scripts/fixtures/design-copy.json`.

### What comes out

`checkWords` answers `{ words, wrong, soft, left, say, moved? }`. Each word has a `kind` (`headline`, `about`, `fact`, `item`, `heading`, `from`,
`ours`; `kinds.mjs`): lines of one kind belong together and get one size. On a page that is there to be answered (lost, for sale, a job, a list
to sign) the line that says how is marked `answer`. A thing on a list has its `group`, `item` and `price` apart, and a heading its `group`. `say` is what the reply adds about the words, or empty:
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

Where a person chooses, up to six designs are made and the best three that differ are offered (`steps.mjs offer`, `things/fit.mjs`): another
page color and another subject each, a picture before type alone.

**What is drawn comes from us where we have it.** `things/` holds more than 280 drawings of our own (a cake, a pawn, a pair of rings, a potter's
wheel …), flat, in letters for colors (`pen.mjs`), so that one drawing suits any page (`paint.mjs`: the body stands out on what is behind it,
white things stay white, a thing keeps the color it has in life where the design has one near it). The idea step gets their names
(`ourThings`) and puts one in `thing`; a thing it only describes is found by its words, in English, Spanish, Portuguese, French or German
(`pick.mjs`). What a request itself is about comes next, then what its occasion looks like. Never a thing they said they don't want,
nor a party's things on a page that remembers somebody. No call is made for any of it. The model draws only what we lack, and is not
asked for what it draws badly every time: bodies, crowds, heaps of food, landscapes with paths.

**A drawing has a place of its own** (`stage.mjs`): large along the foot, in a panel or on a disc, a row, tiles, a border, beside the words on a
wide page, or off a corner by less than a quarter. The words get the rest of the page (`zone`), so none ever stands on it. A page that
needs no thing has a pattern (`patterns.mjs`: scales, confetti, blocks for children, leaves for quiet days, arcs, a night sky, waves; and
in `shapes.mjs` cut paper, rings, hills, a frame, a stem, and an awning for shops, markets, cafés and stalls only). Red on green becomes gold
unless it is Christmas or their color.

**Each is judged as it is.** `design.judge` sees the picture beside the request and says what is drawn, whether it fits, what is cut, crossed or
unreadable, and whether they would use it: yes, nearly, no (`look.mjs standing`). A yes is shown at once; four seconds after the
idea the first is shown whatever the look says. A no is never offered while there is a better one. One of ours that was a yes is not
repaired afterwards. A drawing of the model's is also seen by the stranger, who does not know the request: it goes when nobody would know what
it is, when it was taken for another thing (`design.same`), when a part is wrong, when less than seven tenths of it are on the page, when
it was cut off or refused twice, or when words on it stay hard to read. The run's log names why each one fell out. When no pictures are
wanted, all three are type.

To add a drawing: a line in one of `things/*.mjs` and its names in `things/index.mjs`. `scripts/design-things.test.mjs` sets it every way on every
page. Look at it at 80 pixels before you keep it.

An answer that stops at its cap is asked for once more with one step less thinking (`thinkLess`): the cap holds the thinking and the
answer together. After 30 seconds nothing is asked for again; ours takes the place.

### A picture of something

"With a picture of a lighthouse" is no photo of theirs: it is ours to draw (`picture-of.mjs` tells the two apart). A thing we have a drawing
of is on every page. One we have none of is drawn by the model while the words are written, at most twice and looked at by somebody who knows nothing
of the request (`thing-drawn.mjs`), and its page keeps it. When that fails, the page has no place for it and the reply says so. An empty frame is
never the answer.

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
| `freeMisses` | 5 | How many changes to a presentation that changed nothing cost a person nothing in a day (`methods/presentationReply.mjs`). A design or a drawing that came to nothing has no such number: it is never charged |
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
  design (`metering/context.mjs holdCharges`). If it never was (none was made, they stopped it, the page was closed), the server's operator pays,
  however many there were, and the free request is given back too. After five of one person's own that failed in a day
  (`metering.nothingMade.designsFailed`), and if they have neither a plan nor a balance, new designs and new drawings in the Swap panel wait
  until the next day, and it says that designs didn't work out. One they stopped or left, a question back, one that arrived and one no agent
  answered never count there. Behind it stands what all of theirs that nobody got may cost in a day (`freeDesignsMicros`, one dollar), and for
  all guests of one network address together five dollars (`freeDesignsMicrosPerAddress`); an account is never held by that. Those two say that
  many designs were started and not used, never that they didn't work out.
- A picture that could not be drawn for a page is not paid with it (`metering/context.mjs costApart`): the page goes without one and says so.
- A person's or team's own AI for drafts serves the idea and the drawings, and theirs for reading pictures the looks; their
  provider bills each call as it is made. Without one for pictures, code chooses. Someone whose own AI answers drawing requests
  in the conversation but not drafts keeps the older way, so the switch never moves them to this server's model.
- A run stops when its page has not asked about it for 30 seconds, and when the same person starts another.

## The page (`compose.mjs`)

Each of the three designs is laid out as a named page, and none is used twice. A page has places for the headline, a line over it, the
leading fact, the rest of the facts, the way to answer and the foot, and all of its space is planned.

| Page | What it is |
|---|---|
| calm | From the middle, a band at the foot |
| banner | The headline in a wide band of color, the facts under it |
| table | A strong rule, then rows between fine lines |
| horizon | Facts at the head, a field of pattern across, the headline at the foot |
| framed, panel | Inside a double line; inside a wide border of pattern |
| side | A strip of pattern down the side |
| disc | The headline in a large round field |
| figure | A percentage or a price as large as the page allows |
| split, cover, columned | Wide pages: a block of color; a headline over a line of who and where; facts in columns |
| ticket | A stub with holes along the tear line. A number stands on it only when they gave one |
| column, between | Beside, over or under a picture; around one in the middle |

`suited` names the pages for these words on this shape, the best first. `arranged` sets one and answers null when a word would be left
off, cut by a color, against another or off the page, and the next is tried. The words never stand where the picture is (`idea.room` and
`idea.zone`). Without a name, `setWords` lays the words out in one stack.

- **Lists.** A word with `item`, `price` and `group` is two notes in a row, `Dish 3` and `Price 3`, so "the burrito is 12 now" finds its
  price. Prices share one right edge, and a long list stands in two columns. One past the 50 notes a save holds keeps the prices on
  its lines.
- **A certificate** leads with the name on it. "Leave lines for the name and the date" gives each a line to write on.
- **Something of ours on each page** (`marks.mjs`): a band, a rule, a frame or one of nine patterns. Each is a note of its own (`Pattern`,
  `Lines`), so it goes along when the page takes another size.
- **Color** (`color.mjs`). Small words have 4.5 to 1 and large ones 3 to 1 on what is really behind them, and no pair that shimmers or
  sinks (`quarrels`). A birthday is not alarm red, and a yellow is never darkened to mud. A color they gave stays.

## What a page does

`canvasConversation.preview` answers at once with `run: true`. `watch.mjs` (`imports/api/common/design/`) asks
`canvasConversation.designProgress` once a second until there is one to see, then every two, and waits when told too many ask. Each better version replaces the last. `designStop` leaves the best
so far. Keep sends the number of the version on their screen, and that one is saved, as one save and so one Undo.

Every design is made in steps, a cover for a talk (16:9), one with a photo of theirs and one in several formats too. These still go
the old way (`route.mjs`), because one page can't be what they are:

- several different pages: three posts, two versions "one for kids and one for adults", tear-off tabs, copies to cut apart, two sides
  or a fold, a name on each badge or ticket, numbered tickets. Every page has words of its own, and the steps check one page of words.
- places for several photos of theirs: each needs a place, and only one large one is kept.
- lines or arrows between things: that is a diagram.
- a page longer than four to one, where there is no room for a headline and facts.
- letters the design fonts don't hold, and Hebrew and Arabic: code can't measure those, so it can't say that they fit.
- more than 1,200 characters, and a request with nothing to put on the page (the conversation asks).

**Several formats** (`formats.mjs`): for "a poster and an Instagram story" the three designs are posters. Keep saves the one they took and
makes it in the other sizes beside it, with the studio's own resizing and in one Undo, and the reply says so.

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

Tests: `scripts/design-parts.test.mjs`, `design-facts.test.mjs`, `design-spelling.test.mjs`, `design-reader.test.mjs`, `design-copy.test.mjs`, `design-answers.test.mjs` (whole requests, with answers cut as the trials' model cut them), `design-steps.test.mjs`, `design-runs.test.mjs`, `design-methods.test.mjs`, `design-door.test.mjs`, `design-looks.test.mjs`, and
`design-steps.spec.mjs` for the real canvas in Chromium and WebKit. They use a stand-in model. How well a real model draws
is for a trial to say.
