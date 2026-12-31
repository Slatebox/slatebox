// The picture of a shared link to a slate or a smart component (GET /library/<slug>/og.png, web/app/server/library/slate-og.mjs):
//   1. which part of a slate it shows: all of a small one, else the part whose words can be read, near the top, no note cut
//      where that can be helped (slate-link-frame.mjs)
//   2. every slate and smart component Slatebox has in the library gets one whose words can be read
//   3. nothing is shown that a reader of the page is not shown; what cannot be drawn shows its title; other kinds are not its
//   4. the item page names it
//   5. Slatebox's name stands in one place on every one, never on a design; where a slate goes on it fades, and no word stands half
//   6. a design shows its wide page, or an upright one beside its title; a person's infographic its own page
//   7. what is taken down has no picture any more; two pictures at a time are made in one process
// Run: node --import ./scripts/one-engine.mjs --test scripts/slate-og.test.mjs   (OG_DIR=<folder> keeps the pictures)
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { catalog } from 'slateboxjs/catalog'
import { LIBRARY_SLATES } from '../web/app/imports/api/common/library-slates/index.mjs'
import { SECURITY_TEMPLATES } from '../web/app/imports/api/common/security/templates.mjs'
import { renderSvgToPng, SHARE_PICTURE } from '../web/app/server/common/render-svg.mjs'
import { slatePicture } from '../web/app/server/common/slate-picture.mjs'
import { slateForFile } from '../web/app/server/actions/slate-view.mjs'
import { builtinContent } from '../web/app/server/library/builtins.mjs'
import { libraryItemHead } from '../web/app/server/library/item-meta.mjs'
import { LINK_PICTURE, READABLE, linkFrame } from '../web/app/server/library/slate-link-frame.mjs'
import { createSlateOg, frameOf, pictureForLink, slateLinkPicture, slateOfContent, titleCard } from '../web/app/server/library/slate-og.mjs'
import { createPresentationOg } from '../web/app/server/library/presentation-og.mjs'
import { createInfographicOg } from '../web/app/server/library/infographic-og.mjs'
import { infographicShowcaseContent } from '../web/app/server/library/infographic-showcase.mjs'
import { LIBRARY_INFOGRAPHICS } from '../web/app/imports/api/common/library-infographics/index.mjs'
import { DESIGN_STARTERS } from '../web/app/imports/api/common/library-designs/index.mjs'
import { designSheets } from '../web/app/imports/api/common/design/page-file.mjs'
import { layoutOf } from '../web/app/server/common/slate-export-svg.mjs'
import { goingOn, pageBox, WIDE } from '../web/app/server/library/link-card.mjs'
import { pictureKeeper, pictureTurns } from '../web/app/server/learn/course-og.mjs'
import { librarySlateContent } from '../web/app/server/library/slate-pack.mjs'
import { securityTemplateContent } from '../web/app/server/library/security-pack.mjs'

const note = (x, y, w, h, text = '', fontSize = 16) => ({ x, y, w, h, text, fontSize })
const render = async (svg) => (await renderSvgToPng(svg, { ...SHARE_PICTURE, maxInputBytes: 4 * 1024 * 1024 })).png
const holds = (frame, n) => n.x >= frame.x && n.y >= frame.y && n.x + n.w <= frame.x + frame.width && n.y + n.h <= frame.y + frame.height
const cuts = (frame, n) => !holds(frame, n) && n.x < frame.x + frame.width && n.x + n.w > frame.x && n.y < frame.y + frame.height && n.y + n.h > frame.y

test('a small slate is shown whole, in the middle, with room round it', () => {
  const notes = [note(100, 50, 300, 120, 'Refund', 20), note(500, 50, 300, 120, 'Pack again', 20)]
  const frame = linkFrame(notes)
  assert.ok(Math.abs(frame.width / frame.height - LINK_PICTURE.width / LINK_PICTURE.height) < 1e-9)
  assert.ok(notes.every((n) => holds(frame, n)))
  assert.ok(Math.abs(frame.x + frame.width / 2 - 450) < 1 && Math.abs(frame.y + frame.height / 2 - 110) < 1)
  assert.equal(linkFrame([]), null)
})

test('of a large one, the part near the top whose words can be read, between the notes and not through them', () => {
  const notes = [note(0, 0, 4000, 3000), ...Array.from({ length: 180 }, (_, i) => note(40 + (i % 12) * 320, 40 + Math.floor(i / 12) * 190, 270, 140, 'A note with a few words on it'))]
  const frame = linkFrame(notes)
  assert.ok((16 * LINK_PICTURE.width) / frame.width >= READABLE - 0.01, 'its words are large enough')
  assert.ok(frame.x < 100 && frame.y < 100, 'from the top left')
  const shown = notes.slice(1).filter((n) => holds(frame, n))
  assert.ok(shown.length >= 3, `${shown.length} whole notes`)
})

test('one whose readable part would hold fewer than three whole notes with words, or a line only passing through, is shown whole', () => {
  const all = (frame, notes) => notes.every((n) => holds(frame, n)) && Math.abs(frame.x + frame.width / 2 - 2000) < 1 && Math.abs(frame.y + frame.height / 2 - 800) < 1
  // a frame, a lone shape and one note at the top left, the rest far from them
  const few = [note(0, 0, 4000, 1600), note(40, 40, 200, 120, 'Visitor'), note(500, 60, 120, 120), note(500, 300, 240, 100, 'Sign in'), ...Array.from({ length: 6 }, (_, i) => note(1700 + (i % 3) * 760, 200 + Math.floor(i / 3) * 700, 400, 500, 'What the service keeps, and for how long'))]
  assert.ok(all(linkFrame(few), few), 'too little on it')
  const many = [note(0, 0, 4000, 1600), ...Array.from({ length: 84 }, (_, i) => note(40 + (i % 12) * 320, 40 + Math.floor(i / 12) * 220, 270, 140, 'A note with a few words on it'))]
  const part = linkFrame(many), along = (x, y) => Array.from({ length: 21 }, (_, i) => ({ x: x(i / 20), y: y(i / 20) }))
  const across = along((t) => part.x - 500 + t * (part.width + 1000), () => part.y + part.height / 2), down = along(() => part.x + 50, (t) => part.y + 50 + t * 1500)
  assert.ok(part.width < 1200, 'enough on it')
  assert.deepEqual(linkFrame(many, [down]), part, 'a line that begins on it and goes on is no reason')
  assert.ok(all(linkFrame(many, [down, across]), many), 'a line in on one side and out on another')
})

test('a tall, narrow one stands in the middle, no empty half beside it', () => {
  const notes = Array.from({ length: 30 }, (_, i) => note((i % 2) * 260, Math.floor(i / 2) * 120, 240, 90, 'Send warnings to who is on call'))
  const frame = linkFrame(notes)
  assert.ok(frame.y < 0 && Math.abs(frame.x + frame.width / 2 - 250) < 1)
})

test('a large slate with a headline opens with it, whole, and with whole notes under it', () => {
  const headline = { ...note(120, 22, 1640, 70, 'Sprint planning', 44), alignX: 'left' }
  const rows = Array.from({ length: 24 }, (_, i) => note((i % 6) * 300, 200 + Math.floor(i / 6) * 180, 260, 140, 'Pull the work from the top of the backlog'))
  const notes = [note(0, 0, 1800, 150), headline, ...rows], frame = linkFrame(notes)
  // (its words, not its note, which is as wide as the slate)
  assert.ok(holds(frame, { ...headline, w: 'Sprint planning'.length * 44 * 0.62 }), 'the headline whole')
  assert.ok(rows.filter((n) => holds(frame, n)).length >= 2, 'whole notes under it')
  assert.ok(rows.every((n) => !cuts(frame, n) || (n.x >= frame.x && n.y >= frame.y)), 'none cut at its beginning')
})

test('a counter larger than the headline is not taken for it', () => {
  const headline = { ...note(120, 22, 1640, 70, 'Q3 OKR health check', 46), alignX: 'left' }
  const rows = Array.from({ length: 24 }, (_, i) => note((i % 6) * 300, 200 + Math.floor(i / 6) * 180, 260, 140, 'Cut the time to restore service in half'))
  for (const count of ['4', '2/4', '85%']) assert.ok(holds(linkFrame([headline, ...rows, note(1276, 1000, 150, 86, count, 56)]), { ...headline, w: 'Q3 OKR health check'.length * 46 * 0.62 }), count)
})

test('a note with an icon on it is a note, not a frame: it is whole only when all of it is there', () => {
  const steps = Array.from({ length: 20 }, (_, i) => note((i % 5) * 320, 60 + Math.floor(i / 5) * 330, 280, 240, 'Agree what the week is for'))
  const icons = steps.map((n) => note(n.x + 120, n.y + 20, 40, 40))
  const bare = linkFrame(steps), dressed = linkFrame([...steps, ...icons])
  assert.deepEqual(dressed, bare, 'the same part with icons as without')
})

const BOARDS = [
  ...LIBRARY_SLATES.map((e) => [e.slug, () => librarySlateContent(e, applyPlanToJSON)]),
  ...SECURITY_TEMPLATES.map((e) => [e.slug, () => securityTemplateContent(e, applyPlanToJSON)]),
  ...catalog.map((e) => [e.id, () => builtinContent(e)]),
]
for (const [slug, content] of BOARDS) test(`${slug}: its link shows words that can be read, or all of it`, async () => {
  const slate = slateOfContent(content())
  const picture = await slatePicture(slateForFile(slate))
  const frame = frameOf(picture)
  const svg = await slateLinkPicture(slate)
  assert.ok(svg, 'drawn')
  if (process.env.OG_DIR) { mkdirSync(process.env.OG_DIR, { recursive: true }); writeFileSync(join(process.env.OG_DIR, `${slug}.png`), await render(svg)) }
  // (restated 2026-12-31: a slate whose part would hold next to nothing is there whole, in even margins, whatever its words' size)
  if (picture.nodes.every((n) => holds(frame, n))) return
  const said = picture.nodes.filter((n) => n.text?.trim()), scale = LINK_PICTURE.width / frame.width
  const whole = said.filter((n) => holds(frame, n))
  // a note cut at its left or top can't be read; one that only ends outside begins to be
  const begins = (n) => n.x >= frame.x && n.y >= frame.y
  const beheaded = said.filter((n) => cuts(frame, n) && !begins(n) && !said.some((o) => o !== n && holds({ x: n.x, y: n.y, width: n.w, height: n.h }, o)))
  const read = said.filter((n) => holds(frame, n) || (cuts(frame, n) && begins(n)))
  // (restated 2026-12-31: a list as tall as the slate counts where its first lines are drawn, as the strip with the name takes 66 pixels)
  const lists = goingOn(picture, frame).nodes.filter((n, i) => n.text?.trim() && n.text !== picture.nodes[i].text && picture.nodes[i].text.includes('\n'))
  assert.ok(whole.length >= 3 && read.length >= 3, `${whole.length} notes whole on it, ${lists.length} by their first lines, ${read.length} from their beginning`)
  assert.ok([...whole, ...lists].some((n) => n.fontSize * scale >= READABLE * 0.85), `words of a readable size: ${Math.max(...whole.map((n) => n.fontSize * scale)).toFixed(1)}`)
  assert.ok(beheaded.length <= read.length / 2, `${beheaded.length} notes cut at their beginning, ${read.length} not`)
  // its headline, where it has one near its top: larger words than the rest (a counter has none)
  const sizes = said.map((n) => n.fontSize).sort((x, y) => x - y), worded = said.filter((n) => /\p{L}{2}/u.test(n.text)), size = Math.max(...worded.map((n) => n.fontSize)), top = Math.min(...picture.nodes.map((n) => n.y)), tall = Math.max(...picture.nodes.map((n) => n.y + n.h)) - top
  const headline = worded.filter((n) => n.fontSize === size).sort((x, y) => x.y - y.y || x.x - y.x)[0]
  if (size < sizes[Math.floor(sizes.length / 2)] * 1.3 || headline.y - top > tall * 0.4) return
  // (restated 2026-12-31, as every picture says the slate's name below: a headline with nothing whole under it gives way to whole notes)
  if (headline.y + headline.h <= frame.y && whole.length >= 3) return
  assert.ok(headline.y >= frame.y && headline.y + headline.h <= frame.y + frame.height && headline.x + headline.w > frame.x && headline.x < frame.x + frame.width, `its headline is on it: ${headline.text}`)
})

test('served for what is published: its published version, no note that waits, a title when it cannot be drawn, no other kind', async () => {
  const rows = [
    { _id: 'a', slug: 'plan', kind: 'slate', status: 'published', publishedVersion: 2, title: 'Plan' },
    { _id: 'b', slug: 'broken', kind: 'slate', status: 'published', publishedVersion: 1, title: 'Broken' },
    { _id: 'c', slug: 'deck', kind: 'presentation', status: 'published', publishedVersion: 1, title: 'Deck' },
    { _id: 'd', slug: 'held', kind: 'slate', status: 'draft', publishedVersion: 1, title: 'Held' },
  ]
  const slate = { options: {}, nodes: [{ options: { id: 'n1', text: 'Hire a designer', xPos: 0, yPos: 0, width: 300, height: 100, fontSize: 20 }, relationships: { associations: [] } }] }
  const items = { findOne: async (q) => rows.find((r) => r.slug === q.slug && r.status === q.status && q.kind.$in.includes(r.kind)) || null }
  const versions = { findOne: async (q) => (q.itemId === 'a' && q.n === 2 ? { content: { kind: 'slate', slate } } : { content: null }) }
  const drawn = []
  const og = createSlateOg({ items, versions, render: async (svg) => { drawn.push(svg); return Buffer.from('png') } })
  assert.match((await og.picture('plan')).etag, /^"so-[0-9a-f]{24}"$/)
  await og.picture('plan')
  assert.equal(drawn.length, 1, 'kept per version')
  assert.ok(await og.picture('broken'))
  assert.equal(drawn[1].replace(/<path[^>]*>/g, ''), titleCard({ title: 'Broken', kind: 'slate' }).replace(/<text.*?<\/text>/g, ''))
  for (const slug of ['deck', 'held', 'none']) assert.equal(await og.picture(slug), null, slug)
})

test('the item page names the picture of a slate and of a smart component, and of nothing else that has none', () => {
  const where = { appOrigin: 'https://app.example', siteOrigin: null }
  const item = { slug: 'retro', title: 'Retro', summary: 'What went well', status: 'published', origin: 'builtin', publishedVersion: 3 }
  for (const [kind, words] of [['slate', 'a slate'], ['component', 'a smart component']]) {
    const head = libraryItemHead({ ...item, kind }, where)
    assert.match(head, /property="og:image" content="https:\/\/app\.example\/library\/retro\/og\.png\?v=3"/)
    assert.match(head, new RegExp(`og:image:alt" content="Retro, ${words} on Slatebox"`))
    assert.match(head, /twitter:card" content="summary_large_image"/)
  }
  assert.doesNotMatch(libraryItemHead({ ...item, kind: 'recipe' }, where), /og:image/)
})

// A picture's words are outlines; without faces they are text, and can be found.
const NAME = /<text x="64" y="606"[^>]*font-size="26"[^>]*>Slatebox<\/text>/g
const oneOf = (create, item, content) => {
  const row = { _id: 'i', slug: 'one', status: 'published', publishedVersion: 1, origin: 'user', authorName: 'Ada', title: 'Our plan', ...item }, drawn = []
  const og = create({ items: { findOne: async (query) => (row.status === query.status && (!query.kind?.$in || query.kind.$in.includes(row.kind)) ? row : null) }, versions: { findOne: async () => ({ content }) }, render: async (svg) => { drawn.push(svg); return Buffer.from('png') }, faces: {} })
  return { og, row, drawn }
}
const steps = (slate, count = 3) => { const ids = slate.nodes.map((n) => n.options.id), n = Math.ceil(ids.length / count); return { viewpoints: Array.from({ length: count }, (_, i) => ({ nodeIds: ids.slice(i * n, i * n + n), narrative: '', duration: 4000 })) } }
const boardOf = (slug) => librarySlateContent([...LIBRARY_SLATES, ...DESIGN_STARTERS].find((e) => e.slug === slug), applyPlanToJSON)

test('Slatebox\'s name stands once, in one place, on a slate, a component, a design and a presentation', async () => {
  const flow = boardOf('flowchart')
  for (const [what, create, item, content] of [
    ['slate', createSlateOg, { kind: 'slate' }, flow], ['component', createSlateOg, { kind: 'component' }, builtinContent(catalog[0])],
    ['wide design', createSlateOg, { kind: 'slate' }, boardOf('design-fall-fair')], ['upright design', createSlateOg, { kind: 'slate' }, boardOf('design-empty-seat')],
    ['presentation', createPresentationOg, { kind: 'presentation' }, { ...flow, kind: 'presentation', deck: steps(flow.slate) }], ['nothing to draw', createSlateOg, { kind: 'slate' }, null],
  ]) {
    const one = oneOf(create, item, content)
    await one.og.picture('one')
    assert.equal(one.drawn.length, 1, what)
    assert.equal(one.drawn[0].match(NAME)?.length, 1, what)
    assert.ok(one.drawn[0].includes('Our plan') && one.drawn[0].includes('Ada'), `${what}: its title and who made it`)
  }
})

test('a design shows its wide page over the strip, or an upright one with its title beside it; the name is never on the page', () => {
  const name = { left: 64, right: 64 + 130, top: 606 - 26, bottom: 612 }
  for (const entry of DESIGN_STARTERS) {
    const pages = designSheets(boardOf(entry.slug).slate.nodes)?.sheets
    assert.ok(pages?.length, entry.slug)
    const shapes = pages.map(({ frame }) => frame.width / frame.height), shown = pages.find((_, i) => shapes[i] >= WIDE) ?? pages[0], box = pageBox(shown.frame)
    assert.equal(box.wide, shapes.some((shape) => shape >= WIDE), entry.slug)
    assert.ok(Math.abs(box.width / box.height - shown.frame.width / shown.frame.height) < 0.02, `${entry.slug}: in its own proportions`)
    assert.ok(box.x >= name.right || box.y + box.height <= name.top, `${entry.slug}: beside the name`)
    assert.ok(box.x >= 0 && box.x + box.width <= 1200 && box.y >= 0 && box.y + box.height <= 630)
    if (!box.wide) assert.ok(box.x - 64 >= 400, `${entry.slug}: room for its title`)
  }
})

test('where a slate goes on past the picture that side fades, and every word left stands whole and in the clear', async () => {
  let faded = 0
  for (const entry of LIBRARY_SLATES) {
    const { picture } = await pictureForLink(boardOf(entry.slug).slate), frame = frameOf(picture), { fades, nodes } = goingOn(picture, frame), k = LINK_PICTURE.width / frame.width
    const right = frame.x + frame.width - ((fades.right || 0) * 0.35) / k, bottom = frame.y + frame.height - ((fades.bottom || 0) * 0.35) / k
    faded += Object.keys(fades).length
    for (const n of nodes.filter((one) => one.text?.trim() && one.x < frame.x + frame.width && one.x + one.w > frame.x && one.y < frame.y + frame.height && one.y + one.h > frame.y)) {
      const lines = layoutOf(n).lines.filter((line) => line.text.trim())
      assert.ok(Math.max(...lines.map((l) => n.x + l.x + l.width)) <= right + 3 / k && Math.max(...lines.map((l) => n.y + l.y)) <= bottom + 3 / k, `${entry.slug}: ${n.text.slice(0, 40)}`)
    }
  }
  assert.ok(faded > 5, `${faded} sides`)
  // a line's label that the picture's edge would cut is left out too, where nothing else is cut
  const pair = [{ ...note(0, 0, 100, 60, 'A'), id: 'a' }, { ...note(900, 0, 100, 60, 'B'), id: 'b' }], long = { id: 'l', from: 'a', to: 'b', label: 'over the client certificate' }
  const labelled = (x) => goingOn({ nodes: pair, lines: [long] }, { x, y: -100, width: 600, height: 282 }).lines[0].label
  assert.deepEqual([labelled(480), labelled(200)], [null, long.label])
  const small = { nodes: [note(0, 0, 200, 80, 'One')], lines: [] }
  assert.deepEqual(goingOn(small, linkFrame(small.nodes)).fades, {}, 'one that is there whole does not')
})

test('an infographic somebody copied shows its own page beside its title, not a scene in its place', async () => {
  for (const slug of ['dora-four-keys', 'okrs-vs-kpis']) {
    const { slate } = infographicShowcaseContent(LIBRARY_INFOGRAPHICS.find((e) => e.slug === slug), applyPlanToJSON), one = oneOf(createInfographicOg, { kind: 'slate', format: 'infographic' }, { kind: 'slate', slate })
    await one.og.picture('one')
    const { width, height } = slate.nodes.find((n) => n.options.sbPart?.slot === 'backdrop').options
    assert.ok(one.drawn[0].includes(`viewBox="0 0 ${width} ${height}"`), slug)
    assert.doesNotMatch(one.drawn[0], /x="689" y="136"|fill="url\(#ig-fade\)"/, slug)
    assert.ok(one.drawn[0].includes('Ada'))
  }
})

test('a picture goes with what it shows: taken down, made private or deleted, there is none, though one was made before', async () => {
  const flow = boardOf('flowchart')
  for (const [create, item, content] of [[createSlateOg, { kind: 'slate' }, flow], [createPresentationOg, { kind: 'presentation' }, { ...flow, kind: 'presentation', deck: steps(flow.slate) }]]) for (const status of ['unpublished', 'removed', 'draft', 'pending']) {
    const one = oneOf(create, item, content)
    assert.ok(await one.og.picture('one'))
    one.row.status = status
    assert.equal(await one.og.picture('one'), null, status)
    assert.equal(libraryItemHead(one.row, { appOrigin: 'https://app.example', siteOrigin: null }), '<meta name="robots" content="noindex">')
    one.row.status = 'published'
    one.row.publishedVersion = 2
    assert.ok(await one.og.picture('one'))
    assert.equal(one.drawn.length, 2, 'another version, another picture')
  }
})

test('two pictures at a time in one process, whoever asks for them, the others in turn', async () => {
  let now = 0, most = 0
  const order = [], job = (name) => async () => { order.push(name); most = Math.max(most, ++now); await new Promise((done) => setTimeout(done, 5)); now -= 1; return { name } }
  const keepers = [pictureKeeper(), pictureKeeper(), pictureKeeper()]
  await Promise.all(Array.from({ length: 12 }, (_, i) => keepers[i % 3](`k${i}`, job(i))))
  assert.deepEqual([most, order], [2, Array.from({ length: 12 }, (_, i) => i)])
  // one that fails gives its place back; too many waiting are asked to come again
  const turn = pictureTurns({ atOnce: 1, waiting: 1 })
  const slow = turn(job('slow')), next = turn(async () => { throw new Error('broken') })
  await assert.rejects(turn(job('third')), { code: 'busy' })
  await slow
  await assert.rejects(next, /broken/)
  assert.deepEqual(await turn(job('after')), { name: 'after' })
})

test('a link without a picture names our mark: a PNG of this server, the size it says, nothing of the slate', () => {
  const png = readFileSync(new URL('../web/app/public/brand/link-card.png', import.meta.url)), startup = readFileSync(new URL('../web/app/server/startup.js', import.meta.url), 'utf8')
  assert.deepEqual([png.subarray(1, 4).toString(), png.readUInt32BE(16), png.readUInt32BE(20)], ['PNG', 1200, 630])
  assert.ok(png.length < 40_000)
  assert.doesNotMatch(startup, /slatebox_small_logo\.svg/)
})
