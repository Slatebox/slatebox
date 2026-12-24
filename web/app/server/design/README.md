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
| Look | `design.look` | A stranger sees only the picture and says what it is. Then two designs are compared, both ways round. A pick that changes with the order counts for neither |
| Finish | `design.draw`, two calls | The main drawing, then what is behind and around it |
| Repairs | `design.look`, up to two rounds | At most four changes from a fixed list (larger, move, color, remove, draw again). A round is kept only if it wins both ways round |

`words.mjs` holds the words to the request before anything is set. A number left out or added, a word they did not say, a
dropped "no" ("No dogs allowed" as "Dogs allowed"), and a price, a time or a day put beside the wrong thing are each sent
back once, and a second time end the run. A name or a notice that is not on the page is asked for once too, and then the person
is told it is not there: code can't always tell a name. A swap with no words beside it to compare can't be seen.

`measure.mjs` checks every version: numbers and exact words are there and none was added, words are inside the page, large enough, clear of
each other and readable on what is really behind them. A version that fails is never shown. These checks are a gate, not a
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
| `freeMisses` | 5 | How many designs a day that came to nothing cost a person nothing |

**To turn it off** set `on` to `off`; runs under way finish. Turning `design.idea` or `design.draw` off in AI control does the
same, and turning `design.look` off leaves the choosing to code.

## Models

No model is named here. Admin, AI control, Bindings sets the model of each step. Until a row is set, `design.idea` follows
the drafting model, `design.draw` follows `design.idea`, and `design.look` follows the model that reads pictures.

A good start is Muse Ember 1.1 (`muse-ember-1.1`; $0.07 and $0.35 a million tokens in and out; it reads pictures) on all
three. Its price is in the list (`metering/prices.mjs`); any other model needs one there or on its row in AI control, or it is
counted as the dearest model we know. When the idea, one drawing and that drawing finished don't fit under `ceilingMicros` at
those prices, designs are drafted the older way and the log says why. Set the reasoning effort on each row, because this model's own default is its highest: medium for `design.idea`
and `design.draw`, low or minimal for `design.look`. Every answer schema is strict, as that model requires.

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

These still go the old way (`route.mjs`): sheets of several pieces, tear-off tabs, pages with a place for a photo of theirs, requests
with nothing to say, and letters the design fonts don't hold.

## Examples

`examples.mjs` has one function, `examplesFor(request)`, which answers none today. Its header says what goes behind it. Only a
model this server is itself the customer of is ever shown an example.

## Trying it

`designs.lab` (`lab.js`) makes a design whatever the switch says, and answers its cost, time and steps. It is for
administrators, and only where `public.env` is `dev` or `test` and `design.lab` is true.

Tests: `scripts/design-parts.test.mjs`, `design-facts.test.mjs`, `design-steps.test.mjs`, `design-runs.test.mjs`, `design-methods.test.mjs`, and
`design-steps.spec.mjs` for the real canvas in Chromium and WebKit. They use a stand-in model. How well a real model draws
is for a trial to say.
