# The library

The shared library holds what people bank to use again: smart components (boards that keep their
rules), slates, presentations, recipes (agents that keep a project's slates up to date: see
[recipes.md](recipes.md#build-your-own-recipe)) and suggested integrations. It is MIT core
(`web/app/server/library/`, `web/app/imports/api/common/library-model.mjs`); recipes appear in it only
where recipes run (their code is in `enterprise/`).

## Who sees an item

Every kind but integrations has an audience:

| Audience | Who sees it | How it gets there |
|---|---|---|
| **Just me** (private) | Only its author | Saving it (`library.saveDraft`), or taking it back (`library.setAudience` private) |
| **My team** (team) | Everyone in the author's team | `library.setAudience` team. At once, no review: the same trust as sharing a project. It needs a team, and the team's admins can take it back. Not for an item already published: its next version reaches anyone, its team included, only through review |
| **Everyone** (public) | Anyone, signed in or not | Sent for review (`library.submit`, or `library.setAudience` public); published once an administrator of the server approves it |

Sharing with the team writes a version of what the item holds then, checked the way a submission
is (a recipe's spec must check; a board must be valid; at most 1 MB). The team reads that version;
a later save is private until it is shared again. Only the author's team reads that version: never
anyone outside it, even when the item is also published. An item a reviewer turns down or takes
down is no longer shared with its team. A link to a team or public item is
`/library/<slug>`. `library.list` takes `audience: team` (only what your team shared) or `public`.

Saving (`library.saveDraft`) always keeps an item to its author. Widening who sees it is
`library.setAudience` alone (recorded in the activity log as `library.audience_changed`), which asks
the person first when an agent calls it.

## Recipes in the library

A recipe item is its spec and its card (When, Reads, Keeps, Posts), with nothing personal: never the
picks, permissions, webhooks, secrets, slates or owner of the recipe it was saved from
(`snapshotRecipe`, `stripRecipe`). Saving one: **Save to library** on its row in a project's Recipes
tab, or on its card after **Turn on**, or `save_library_draft` with `kind: "recipe"` and an
`instanceId` or a `spec`. Only the person a recipe runs for saves it (a viewer of the project never
banks someone else's), and only they copy it to another project (or a manager).

**Use this recipe** on its page (`/library/<slug>?use=1` opens it straight away) asks which project it
keeps up to date, adds it there as a draft (`library.fork` with `projectId`), and asks for that
person's own picks and connections, then **Try it** and **Turn on**. A recipe that runs from a
webhook gets its own signed address on Turn on, shown once with copy-ready curl, n8n, Zapier and
Make snippets. When the item gets a newer version, every recipe added from it says **Update
available · Review**: it shows what changed, line by line, and changes nothing until its owner
presses Update.

Reviewing a recipe for everyone: opening it in the review queue reads its facts (the integrations
and scopes it uses, what it may post and how, how often it runs, its computed cost class, whether it
asks its agent) and its findings (secrets, personal data, addresses, loops), and runs it once on
fixture samples (`enterprise/common/recipes/samples.mjs`), never on the reviewer's own sign-ins. A
reviewer can change it in plain words (Refine: `recipes.draft` over its spec, drafted blind: nothing
the reviewer connected or keeps reaches the model). A kept change is checked and dry run again at
once, and holds only for the version it was made to: sending it back, turning it down, a withdrawal or
a new submission clears it. The facts show every template its cards and slate fill in. It is approved
only after it was opened, and checked again then. People send at most 3 recipes a day for review.

The recipes Slatebox ships (`web/app/imports/api/common/recipe-templates.mjs`: the fourteen built-in
recipes, by their engine and a preset, and examples built from words) are public items by Slatebox,
seeded where recipes run.

Where recipes do not run (a locked install, or recipes turned off), the library takes no recipe
(`404 recipes_off`), lists none, and shows no Recipes tab.

## Design starters

Finished designs to start from (`web/app/imports/api/common/library-designs/`); `DESIGN_USES` in `index.mjs` lists the
ones that are shown. Thirty are for a screen, five for each use: events, offers, news, thanks and celebration, join us, and
tips and quotes. Sixteen of those (`WAITING_USES`) still break a rule below, so no one is shown them until they are put right.
Each is one slate with three pages side by side: a post (1080 x 1350), a story (1080 x 1920) and a wide picture
(1920 x 1080). Fourteen are the things people ask for by name, at their real size on paper (96 units to the inch): seven
invitations (5 x 7 in, and a story to send), three flyers (Letter and A4, two of them 18 x 24 in too), a menu (Letter and
A4), a folded thank-you card (its front, two insides and back, 5 x 7 in each) and two business cards (both sides, in the
US size and the European one). `KINDS` in `kit.mjs` holds the pages of each kind. They are ordinary notes, drawn with the same operations an agent
uses. Words, plain shapes and their colors change by hand or by asking; a drawing can be moved, stretched or swapped for
a photo by hand, and its own colors change by asking. `CREDITS.json` in that folder says
who made each drawing and which fonts are used, with their licenses.

Each page is one group: drag any part of it and the whole page moves, alone. Click a page and then one part of it to
move that part, and double-click words to change them. Longer words shrink together to fit their place. A slate can name
the note a phone opens on (`options.openOn`, a note's id): these open on the post at phone width, and whole on a wider
window. A search for flyer, poster, post, social post, invitation or design finds them.

`scripts/design-starters-rules.mjs` holds the rules every starter keeps (among them: a click on any part leaves the
picture as it was, and a drawing is cut only at its page's edge), and `scripts/design-starters.test.mjs` runs them.
To check a new one before it joins:
`node --import ./scripts/one-engine.mjs scripts/design-starters-check.mjs <starter or set file>`.

They are part of the design studio, which is off by default: then they show nowhere, and the server does not load them
(`scripts/server-boot-graph.test.mjs`). `design.on: true` in the server's settings (the self-hosted container takes it as
`SLATEBOX_SETTINGS='{"design":{"on":true}}'`; `SLATEBOX_DESIGN=1` for an app started from source) adds them to the library
at the next start, where **Open a copy** and `library.fork` open them like any slate; `design.starters.on: false`
(`SLATEBOX_DESIGN_STARTERS=0` from source) leaves them out of it. Turned off again, the next start takes them out; copies
people already opened stay.

The fourteen also say what they need to be told (`parts` in each file: who, the day, the place, who to reply to).
`fillStarter(starter, said)` in `kit.mjs` puts a person's own words in. What they did not say is left off the page and
named in `missing`, never left as the example, and `added` holds the words that are ours, so Slatebox can say so. A
longer name is set smaller, on its one line.

## Demand

Each published item counts how often it is looked at, played, shared, finished and copied
(`web/app/server/library/demand.mjs`): a view is its page opened, a play its player started, a share
its link copied or its share picture fetched by a link preview, finished a course's finale or a
deck's last step, and a copy any copy, add or branch. One person (an account, a guest account too)
or one browser with no account counts once per item, event and day. Slatebox staff, administrators,
test accounts, crawlers and the item's own author are left out. The rows hold no names, addresses
or ids, and go by a TTL (day marks after 2 days, daily counts after 120). On a self-hosted server
they stay on that server.

The popular order (`/api/v1/library?sort=popular`, and the site that lists from it) counts plays as
well as copies. As with copies, only a signed-in account that is not a guest adds to it, once per
item: plays from browsers with no account, guest accounts and replays on later days show in the
demand table but do not move the popular order. Only known link preview services (Slack, X, Facebook,
LinkedIn, Discord and the like) count as a share picture fetch; browsers and search crawlers do not. Admin › Library review › Demand shows 14 days of views, plays, finished, copies,
shares and the finish rate (finished as a share of plays).

## Tests

```sh
npm run test:library    # the library core, its actions, queue and gallery
npm run test:recipes    # includes scripts/library-recipes.test.mjs: banking, team sharing, using and reviewing recipes
```
