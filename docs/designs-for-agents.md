# Designs for agents

[< Back to Documentation Home](./README.md)

An agent, a script or a program makes the same designs a person does ([Making a design](designs.md)): real pages of ordinary
notes that people go on changing. It works through `exec` (MCP, the command line, the in-app agent), the typed client and the REST
API. Off (`design.on` in the server's settings), every method here answers `501 not_available`.

There are no new names in the MCP tool lists. Ask `describe` for the words you have ("invitation", "flyer", "poster"), and it
gives the methods below.

## Make one

```js
// 1. what there is for this, and the words each design needs
const { starters } = await slatebox.designs.starters({ kind: 'invitation', words: 'a wedding in an orchard' })

// 2. start it in the person's own words, on a new private slate
const made = await slatebox.designs.start({
  kind: 'invitation',
  words: 'Wren and Otis are getting married, Saturday June 6 2027, 3 pm, in the orchard at Hollow Farm',
})
// made.url, made.pages, made.missing (what was not said), made.message (what to tell the person)

// 3. what is wrong with it, and which parts each problem is about
const { ok, pages } = await slatebox.designs.check({ shareId: made.shareId })
```

On a slate where people work, all three steps run before anybody has kept the design: `designs.check` looks at your own pages while
they wait, so put right what it finds first, and then ask the person to press **Keep**.

`kind` is `invitation`, `flyer`, `poster`, `menu`, `card`, `business-card`, `post`, `story`, `newsletter`, `cover` or `resume`. Leave out `starter` for the best
match. With `shareId`, the pages go beside what that slate holds.

### A finished page, with the words by part

Newsletters, covers, flyers, invitations, posts, menus, cards, business cards and resumes also come as finished pages with a place for every word.
`designs.starters` lists them under `templates`; name a `kind` and each says its parts. `designs.start` takes one as `template`:

```js
const { templates } = await slatebox.designs.starters({ kind: 'newsletter', words: 'our neighborhood in winter' })
// templates[0].template is 'news/…', and templates[0].parts is [{ id: 'name', is, needed }, { id: 'lead.title', … }, …]

await slatebox.designs.start({ kind: 'newsletter', template: 'news/hillside', parts: {
  name: 'Mill Lane News', 'lead.title': 'The garden is open', 'lead.body': 'We planted forty trees in October.',
  'stories.0.title': 'A new bus', 'stories.0.body': 'The 14 now stops at the school.',
} })
```

A list counts from 0: `stories.0.title`, `stories.1.title`. A flyer's `what` and an invitation's `notes` also take an array, and a
menu takes `dishes: ['Tomato soup 7', 'Bread 3']`. A resume takes `skills` and the lines of a job, `jobs.0.did`, the same way.
Send only what the person told you of their work: leave out a job, a year or a phone number you do not have. `words`, one
sentence, works here too, and `size` is one of the page's own sizes. A part the page can't do without and nobody gave stands there
as a sample ("Day and date"): `missing` names them, and `message` says so to the person. With no words at all, every part says
what goes there.

| Method | REST | What it does |
| --- | --- | --- |
| `designs.starters` | `GET /api/v1/designs/starters` | Finished designs and finished pages, the words they need, and every page size |
| `designs.start` | `POST /api/v1/designs` | One of them in the words given. No model runs and nothing is counted |
| `designs.resize` | `POST /api/v1/slates/{shareId}/design-sizes` | The same design in other sizes beside it, said as people say them: `["post", "story", "18 x 24 in poster"]` |
| `designs.check` | `GET /api/v1/slates/{shareId}/design-check` | Words too long, too faint, over something or cut off; a picture too small. Your own waiting pages too |
| `designs.export` | `GET /api/v1/slates/{shareId}/design-file` | The link where the person downloads the page |
| `slates.applyOperations` | `POST /api/v1/slates/{shareId}/operations` | Every change: words, colors, sizes, notes of your own |
| `fonts.list` | `GET /api/v1/fonts` | A font by feeling, use or script |
| `drawings.create`, `drawings.place` | | A drawing from words, and where it goes. One agent request |
| `photoLinks.start`, `photoLinks.get`, `photoLinks.place` | | A link guests add their photos by, what they sent, and putting it on the slate |

## A page of your own

A page is a note with `style.page`, and what is on it names that page:

```js
const { revision } = await slatebox.slates.get({ shareId })
await slatebox.slates.applyOperations({ shareId, expectedRevision: revision, plan: { message: 'A flyer', operations: [
  { kind: 'add_nodes', count: 1, shape: 'rectangle', ids: ['flyer'], x: 4000, y: 0, width: 816, height: 1056, style: { page: { w: 8.5, h: 11, unit: 'in', name: 'Flyer' }, backgroundColor: '#ffffff' } },
  { kind: 'add_nodes', count: 1, shape: 'rectangle', ids: ['title'], x: 4080, y: 120, width: 656, height: 200, text: 'Open day',
    style: { design: { page: 'flyer' }, fontFamily: 'Abril Fatface', fontSize: 96, foregroundColor: '#1f2933', backgroundColor: 'transparent' } },
] } })
```

96 slate units are one inch, and one unit is one pixel of a page for a screen. Check it with `designs.check`.

## A photo in a shape, mirrored, level

These are ordinary changes to the photo's note. `shape` is its frame: `circle`, or an outline of your own as one SVG path in the
note's own proportions. `design.crop` is the part of the photo that shows, in fractions of it, with `flipX` for a mirror and
`rotate` in degrees. It is written whole, so read it first (`slates.get`) and send all of it back. A circle needs a box as wide
as it is high, and for a photo of 1600 x 1200 a square part is `w: 0.6`, `h: 0.8`: the part has the box's proportions.

```js
await slatebox.slates.applyOperations({ shareId, expectedRevision: revision, plan: { message: 'The photo in a circle, mirrored and level', operations: [
  { kind: 'update_nodes', target: { ids: ['photo'] }, changes: { shape: 'circle', width: 400, height: 400, design: { crop: { x: 0.2, y: 0.1, w: 0.6, h: 0.8, flipX: true, rotate: 2 } } } },
] } })
```

Another picture in the same note (`slates.addPhoto` or `slates.addPicture` with `noteId`) keeps the shape, the place and the mirror. The
angle and the part that showed were made for the old one and go. With `update_nodes` the whole crop goes when `photo` changes: send
`design.crop` after `photo` in the same change to set it.

An arch for a box of 400 x 500 is `shape: { name: 'Arch', d: 'M0 500V200A200 200 0 0 1 400 200V500Z' }`. Keep a turned part well
inside the photo, or its corners show nothing: at `rotate: 2` leave at least 0.05 free on each side.

## What to know before you promise something

- **A file is made in the browser.** `designs.export` answers a link and what to press, and `file: null`. Give the person both. The
  PDF has the page's real size and its words can be selected; it has no bleed and no cut lines. A page that still waits is downloaded once it is kept.
- **For a file you can fetch yourself,** `exports.slate` gives a PDF, PNG or SVG at an address that lasts 15 minutes. Its PDF, asked for
  without `layout` or `paper`, has one page for each page of the design, at its true size; with many other notes beside the design it
  shows the whole slate, and `warnings` says which. A PNG or SVG shows the whole slate. All of them leave out photos, effects such as
  shadows, and what waits to be kept.
- **What you check may not be kept yet.** `includesWaiting` in the answer of `designs.check` and `designs.export` counts your own
  waiting changes on those pages, and `waiting: true` marks a page nobody has kept. `saved: true` looks only at what is on the slate.
- **Tell the person what is missing.** Say `message` as it is, and never fill in a date, a price or a name they did not give.
- **Never call `unchecked` fine.** It names what could not be looked at, and why.
- **Your change is a suggestion** on a slate where people work, until one of them keeps it (`202`), unless a person lets you edit.
  That goes for a design, a drawing, new colors for drawings, a shape, a photo, a picture and photos from a link. The same design
  started again while the first one waits answers with the one that waits (`202`), never a second.
- **Paused is paused.** While people have a slate's agents paused, each of these answers `423 agents_paused`, and nothing is
  fetched, stored or counted. So do starting and stopping a photo link and removing its photos.
- **Museum pictures** (`pictures.search`) are for agents only where the server's administrator says so
  (`pictureSearch.studentsAndAgents`), and never for a student.
- **A photo's background** is taken away in a person's own browser. `pictures.cutOut` answers `done: false` and a link that opens
  the slate with that photo's Cut out card. Give the person the link ([docs/cut-out.md](cut-out.md)).
- **It costs nothing** to list, start, check or change a design. `drawings.create` is one agent request.
