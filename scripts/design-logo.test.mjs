// "Put our logo on it": the logo goes on every size of the design that has room for it, whole and over no words; it keeps its shape when
// the design is made in another size; and a page it has no room on is named.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { besidePage } from '../web/app/imports/api/common/design/act.mjs'
import { boxOf, isLogo, readPages, sizesOf, thingsSaid, wordsOf } from '../web/app/imports/api/common/design/pages.mjs'
import { inkOf, logosOn, readsStill } from '../web/app/imports/api/common/design/room.mjs'
import { loadStarter, pagedPlans, startersFit, wordStarter } from '../web/app/imports/api/common/make/starters.mjs'
import { photosPlan } from '../web/app/imports/api/common/photos/photos.mjs'
import { pageWords } from './design-starters-still.mjs'
import { world } from './fixtures/design-world.mjs'

const NOW = new Date(2026, 11, 24)
await pageWords()
async function made(make, look, text) {
  const one = wordStarter(await loadStarter(look), make, startersFit(make, text, NOW).said)
  let slate = { options: { id: 's' }, nodes: [] }
  for (const plan of pagedPlans(one.starter, { first: one.page }).plans) slate = applyPlanToJSON(slate, plan).slate
  return { slate, page: `${one.page}_page`, host: { pageInView: () => `${one.page}_page`, made: () => ({ make, starter: look, text, told: '' }), now: () => NOW } }
}
const SALE = ['flyer', 'big-words', 'Spring sale at Fern & Fig, March 6, 10 am to 4 pm, 20% off all plants, 210 Main Street']
const file = (width, height) => ({ url: 'https://slatebox.com/files/logo.png', width, height })
/** As the photo layer puts it there: one plan for all of its pages. */
function withLogo({ slate, page }, photo) {
  const logo = logosOn(readPages(slate.nodes), page, photo, (box, on) => besidePage(slate.nodes, on, box)), plan = photosPlan([photo], logo.places[0])
  for (const more of logo.places.slice(1)) plan.operations.push(...photosPlan([photo], more).operations)
  return { ...logo, slate: applyPlanToJSON(slate, plan).slate }
}
const meets = (a, b) => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1
function whole(page, photo, at) {
  const o = page.parts.find((one) => one.image), box = boxOf(o)
  assert.ok(o && isLogo(o) && thingsSaid(page, 'the logo')[0] === o, `${at}: it is the design's logo`)
  assert.ok(Math.abs(box.width / box.height / (photo.width / photo.height) - 1) < 0.02 && !o.imageCrop, `${at}: ${Math.round(box.width)} x ${Math.round(box.height)}, crop ${JSON.stringify(o.imageCrop)}`)
  assert.ok(box.x >= page.box.x - 1 && box.y >= page.box.y - 1 && box.x + box.width <= page.box.x + page.box.width + 1 && box.y + box.height <= page.box.y + page.box.height + 1, `${at}: on its page`)
  for (const words of page.parts.filter((one) => wordsOf(one))) assert.ok(!meets(inkOf(words), box), `${at}: over “${wordsOf(words)}”`)
}

test('one chosen logo stands on each size of the design, in one step to undo, and the back of a card is left', async () => {
  for (const [which, photo] of [[SALE, file(600, 240)], [SALE, file(400, 400)], [['invitation', 'toasted', 'Birthday party for Nora, turning 7, Sunday January 24, 1 pm, 88 Canal Road'], file(600, 240)]]) {
    const start = await made(...which), out = withLogo(start, photo), pages = readPages(out.slate.nodes), page = pages.find(({ id }) => id === start.page), on = [page, ...sizesOf(pages, page)]
    assert.ok(on.length > 1)
    for (const one of on) whole(one, photo, `${which[1]} ${one.name}`)
    assert.equal(out.bad, false)
    assert.match(out.say, /^Your logo is on the .+ and the .+\.$/)
    // (one that has it already gets no second one)
    assert.equal(logosOn(pages, start.page, photo, () => ({ x: 0, y: 0 })).places.length, 1)
  }
  const card = await made('business-card', 'paper-shapes', 'Ana Ruiz, dog walker, 555 0142, 12 Mill Lane'), pages = readPages(card.slate.nodes)
  // (the back is as large as the front: only the front for the other paper is another size of it)
  assert.ok(pages.length > 2)
  assert.equal(withLogo(card, file(400, 400)).say, 'Your logo is on the front and the front for Europe.')
})
test('a logo is whole on a post, a story and a poster of the design, whatever its shape', async () => {
  for (const photo of [file(600, 240), file(400, 400), file(900, 180), file(300, 500)]) {
    const start = await made(...SALE), { slate } = withLogo(start, photo), w = world({ nodes: slate.nodes, host: start.host }), was = new Set(readPages(slate.nodes).map(({ id }) => id))
    await w.ask('a post, a story and a poster of this')
    await w.ask('keep it')
    const others = readPages(w.nodes()).filter(({ id }) => !was.has(id))
    assert.equal(others.length, 3)
    for (const one of others) whole(one, photo, `${photo.width} x ${photo.height}, ${one.name}`)
  }
})
test('a page with no room for it is named: the logo stands beside its own page, and another size is without it', async () => {
  const start = await made(...SALE), pages = readPages(start.slate.nodes), page = pages.find(({ id }) => id === start.page), [mate] = sizesOf(pages, page)
  const crowd = (one) => ({ ...one, parts: [...one.parts, { ...one.parts.find((o) => wordsOf(o)), id: `crowd-${one.id}`, text: 'words\n'.repeat(60), fontSize: one.box.height / 60, xPos: one.box.x, yPos: one.box.y, width: one.box.width, height: one.box.height, textXAlign: 'middle' }, { id: `photo-${one.id}`, image: 'x', photo: { url: 'x' }, xPos: one.box.x, yPos: one.box.y, width: one.box.width, height: one.box.height }] })
  const with_ = (ids) => pages.map((one) => (ids.includes(one.id) ? crowd(one) : one)), beside = (box, on) => besidePage(start.slate.nodes, on, box)
  const other = logosOn(with_([mate.id]), page.id, file(600, 240), beside)
  assert.ok(other.bad && other.places.length === 1 && other.places[0].page === page.id)
  assert.match(other.say, /^Your logo is on the .+\. There is no room for it on the .+, so that one is without it\.$/)
  const own = logosOn(with_([page.id]), page.id, file(600, 240), beside), [box] = own.places[0].boxes
  assert.ok(own.bad && own.places[0].page === null && box.x >= page.box.x + page.box.width, JSON.stringify(own.places[0]))
  assert.match(own.say, /^Your logo is on the .+\. There is no room for your logo on the .+, so it stands beside it\./)
})
test('the reply says which sizes it goes on, and the layer asks and says it once', async () => {
  const start = await made(...SALE), w = world({ nodes: start.slate.nodes, host: start.host })
  assert.match((await w.ask('put our logo on it')).reply, /^Choose the picture file of your logo\. It lands where the page has room, and on the A4 too, and you can drag it anywhere\.$/)
  const layer = readFileSync(new URL('../web/app/imports/ui/components/photos/PhotoLayer.jsx', import.meta.url), 'utf8')
  assert.match(layer, /logo = logoOn \? await logoSpots\(logoOn, sent\[0\]\) : null/)
  // (the two that go up for one logo are one photo to it)
  assert.match(layer, /const sent = logoFiles && gone\.length \? \[logoFiles\.photo\(gone\)\] : gone/)
  assert.match(layer, /bad: problems\.length > 0 \|\| Boolean\(logo\?\.bad\)/)
  assert.match(layer, /ids: landed\.slice\(0, 1\), at: 0, alike: landed/)
})
test('words moved up to a turned drawing are not taken to read there: where it lies is not known', () => {
  const dot = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="10" fill="#aa2222"/></svg>', words = (y) => ({ x: 100, y, width: 400, height: 40 })
  const reads = (rotationAngle) => {
    const nodes = [
      { options: { id: 'p', page: { width: 1080, height: 1080, unit: 'px' }, xPos: 0, yPos: 0, width: 1080, height: 1080, backgroundColor: '#fff8ec' } },
      { options: { id: 'd', pageId: 'p', xPos: 503, yPos: 420, width: 300, height: 200, svgContent: dot, artwork: { fit: 'meet' }, backgroundColor: 'transparent', rotate: { rotationAngle } } },
    ]
    return readsStill(readPages(nodes)[0], { letters: words(500), was: words(100), ink: '#222222', size: 40 })
  }
  assert.deepEqual([reads(0), reads(45)], [true, false])
})
