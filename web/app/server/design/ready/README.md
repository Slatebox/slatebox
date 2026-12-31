# Designs that begin as finished pages

Somebody types "a newsletter for my church" and gets a page they could print. Every page here begins as one of our own templates: drawn,
set and checked before anybody asks. The agent does two things: it picks three templates and writes the person's words into the parts of a
page. Code does the rest. No model draws anything, and every piece is an ordinary note of the slate.

## From a request to a page

1. `kinds.mjs` (`readyAsk`, and `plainAsk` where no agent is asked) knows what is asked for: a newsletter, a flyer, an invitation, a post, a menu, a cover, a card, a business card, a resume, a certificate, and the names
   people use for them (`kinds-list.mjs`). It also says when a request is not for this: several pieces, no pictures, from scratch.
   `in-use.mjs` says which kinds are made this way at all: one that is false there is made as it was before there were templates.
2. A request that names no subject gets one question with quick answers, never two. "Start with samples" is always one of them.
3. `make.mjs` (`servedBy`) finds the templates of that family that fit the size, the language's letters and the words (`choose.mjs`).
   Fewer than three and the older way makes the design (`../route.mjs`). So it does where they wrote more than a page can be made of
   (`length.mjs`): the rules of this folder read their words many times over.
4. One call (`ask.mjs`) writes the words and puts three templates in order. `guard.mjs` holds the answer to what the person said, with the
   same rules as every design (`../facts.mjs`, `../words.mjs`). What is wrong goes back once, by part. Still wrong, it leaves; a fact
   that is missing is put on the page in their own words.
   Then every sentence that was written for them and is not simply theirs is read a second time (`claims.mjs`, `design.check`): it stays
   when it tells what they told, when it is true whoever prints it ("Bring a friend"), or when everybody knows it. "The grass is ready" and
   "Thank you to all who set out chairs" are none of these, and leave. So does a sentence nobody could check.
   A day, an hour or a place that is not certain by itself (`sure.mjs`: something else is told beside it) goes into the same call: the agent
   gives the words of the request it comes from and says whose it is, and code looks whether those words stand there. One of something else
   leaves its place and is named in the reply; one nobody can tell stays open and is asked about. Without an agent only what is certain is
   placed, and everything else stands on the page as their own sentences.
   `box.mjs` puts a newsletter's facts where they belong: under When, Where, Price or Bring only when they answer that, what is asked of the
   reader in `ask`, everything else as a sentence of the story.
5. `complete.mjs` fills what a page needs and nobody gave with sample words. They are plainly samples ("Day and date"), they
   are quiet on the page, and the reply names them in one line. `samples.mjs` has them in five languages. A day and a place are asked for
   only where people come on a day (`occasion`), and a box or a list of dates with nothing in it is not on the page. A menu or a price
   list with nothing named shows eight things such a place usually has, all lighter and all over the price 0.00.
6. The template lays the words out (`lib/flow.mjs`), `lib/check.mjs` and `../measure.mjs` check the page, and `page.mjs` places it.

Without a model, or when the model does not answer, step 4 is their own words by rule, and only for a flyer, a poster, an invitation or a
sale sign for something people come to (`door.mjs`, a list of what is let in). Whoever has an AI
of their own that draws for them is never given such a page: theirs is asked first. Every other kind, whatever is not recognized,
and an asking with more than one day and more than one hour go the way
it goes without these templates.

## What the agent may not do

- Invent a number, a price, a date, a name, a place or a promise.
- Give a size, a place, a color or a font.
- Leave out something the person gave. What fits on no part is named in the reply.

## Business cards, resumes and certificates

- A business card is laid out by its sides (`sides`, like a greeting card): front and back, 3.5 x 2 inches, or 85 x 55 mm in German, French
  and Portuguese. `art/trade.mjs` holds what they share. What somebody does is taken from the request itself (`complete.mjs` `tradeOf`).
  With one way to reach them given, no other is asked for.
- A resume says nothing of a person that they did not say. Its lines are marked `near` in `lib/families.mjs`: their words in another
  ending and small joining words pass, a trait or a success of ours does not (`guard.mjs` `nearFault`). When nothing of their work
  is known the page is a form (`form`), and `lib/check.mjs` allows it more samples than any other page: up to 14 different ones.
- A certificate (`templates/certificate`) has a line to sign on and a line for the date (`art/signing.mjs`). The line to sign on is only a
  line: no hand is ever drawn on it. The date stands there when they gave one, else the line waits for a pen, and "leave the name empty"
  gives a line for the name too. Without an agent the sentence is read by `award.mjs`.
- A long resume goes on over a second page (`two`, `art/resume.mjs` `parted`). There are no bars or stars for skills, and no photo.
- A whole resume pasted into the request is read by rule (`api/common/make/resume.mjs`) and nobody is asked for words: `pastedIn` in
  `make.mjs`, `pageOf` in `gallery.mjs`. Its content has `theirs`: no samples beside it but a missing name, and more than two pages
  when it needs them (`lib/pour.mjs`): a job breaks between its lines and goes on under its name and "(continued)", a list between its
  things, a long paragraph between its sentences or else its words, so nothing runs off a page. What it could not place is in `left`, all of it. The record says `by: 'pasted'`, so
  a later change keeps to that.

## A template

One file under `templates/<family>/`, written on the template bench and landed with `scripts/design-ready-land.mjs`, which also writes
`index.mjs`: what choosing needs, without loading a template. A template's file loads when a page is made with it and never in a browser.

- `kinds`, `tags`, `good`, `not`, `takes`, `needs`, `sizes`: when it fits.
- `themes` and `scenes`: its colors, and what its picture can show. A scene that says whose day it is (a church, a menorah) waits for a
  word of theirs.
- `one`: one or more arrangements of the same parts. Long words, a missing part or another size takes the next one.

All drawings, patterns and pages are our own work. Fonts are the studio's (`design/fonts`). To add a template, give it cases under
`scripts/fixtures/design-ready/<family>/` too: usual words, very few, very long, another language. `scripts/design-ready-pages-*.test.mjs`
lays out every case and a hundred answers in every template.

Letters are measured by their outlines (`lib/letters.mjs`): a hanging "g" over an "É" gets as much more room as the two need, inside a text
and between two parts. `lib/check.mjs` finds letters that touch, a drawing over words, spots under them (snow, dots), a large empty field, and
a day, time or place too small to read from where such a page hangs. `scripts/design-ready-letters.test.mjs` runs these over every template
in every size, with short, usual and very long words in five languages, and in every scene.

A template that holds little as well as much has a second arrangement named "much to say", where the picture gives some of its height or
width to the words. The words are never cut.

## Which page comes first

One page more than are shown is laid out, and `choose.mjs` (`rankOf`) puts the best first: the agent's own order weighs most, then how many
stand-ins are on it, how large its empty field is, and whether it shows anything of what it is about. A template whose scenes do not call its
colors wears another of its light themes for another request (`themeFor`), always the same for the same words.

## Changing a page by talking

Keep saves a row in `designPages` (`records.mjs`): the template, the words and the theme. "The time is 9 to 1", "drop the price", "add a
story about the choir" and "make it a poster" are read against that row (`edit.mjs`) and the page is laid out again (`again.mjs`). Only
notes that differ change, in one save and so one Undo. What the person moved, typed or colored by hand stays. Another size is a new page
beside the first. The rows go with the slate and with the account.

## Looking through them

`gallery.mjs` is every template as a page nobody asked an agent for: with words by part, with a sentence read by rule, or with no words,
when each part says what goes there (`example.mjs`, the words in `samples.mjs` `EXAMPLES`). `designs.starters` and `designs.start`, the start
page, the library's Designs and "Show me your newsletters" all use it. A page opened with no words keeps `example: true` in its row,
so its samples stay when one part of it is changed by talking.

A browser gets a list (`imports/api/common/make/ready-list.mjs`) and a small picture of each (`public/finished`), never a template. Both are
written by `node --import ./scripts/one-engine.mjs scripts/design-gallery-pictures.mjs`; run it after adding or changing a template.
`scripts/design-gallery.test.mjs` fails while a picture is behind. A new family also needs its line in `FAMILY_OF` and `IS` (`gallery.mjs`),
its samples in `example.mjs`, and its name in `LOOKS` (`imports/api/common/make/ready-look.mjs`); the same test names what is missing.

## Money and the switch

A page is two or three calls on the surface `design.idea`, one to two tenths of a cent on Muse Ember 1.1, inside the same ceiling as every design
(`settings.design.steps.ceilingMicros`). "Three more" uses the words that are there and asks nobody.

`settings.design.templates: false` turns this off, and designs are made the older way.

The samples and their names are in `imports/api/common/design/samples.mjs`: the check before a download (`designs.check`, and the page bar's
Download) reads them there too, and names each one nobody has replaced.

Tests: `scripts/design-ready.test.mjs`, `design-ready-pages.test.mjs` and `design-ready-pages-*.test.mjs` (the plays, by family), `design-ready-runs.test.mjs`.
