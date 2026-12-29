// A page of a presentation's file shows whole notes and whole groups (api/common/whole-notes.mjs): a page that would cut a neighbor steps
// back until its group is on it whole, or, where words would get too small for that, leaves the group out, with its lines; and a note
// that is then whole on no page has one at the end. Counted over the presentations of the library and over every board and plain slate we
// start people with, in every style: before it, half the pages made from those cut a note with words. And the same rule in the file a
// person makes and the one the server makes.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { applyPlanToJSON, notePos } from 'slateboxjs/operations'
import { catalog } from 'slateboxjs/catalog'
import 'slateboxjs/workshops/rules'
import { catalogSamples } from 'slateboxjs/workshops/samples'
import { workshopToSlate } from 'slateboxjs/workshops/model'
import { catalogSample } from '../web/app/imports/api/common/library.mjs'
import { SMALLEST_LETTERS, groupsOf, onPage, partShown, seenThrough, smallestOf, wholePage, wholePages } from '../web/app/imports/api/common/whole-notes.mjs'
import { CATALOG_DECKS } from '../web/app/imports/api/common/library-decks/index.mjs'
import { slidePage } from '../web/app/imports/ui/components/presentations/presentationCamera.mjs'
import { playableDeck, wearStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { STYLE_IDS } from '../web/app/imports/ui/components/presentations/presentationStyles.mjs'
import { catalogDeckContent } from '../web/app/server/library/catalog-decks.mjs'
import { showcaseContent } from '../web/app/server/library/showcase.mjs'
import { showcasePresentations } from '../web/app/server/library/showcase/presentations.mjs'
import { deckFileSteps, makeDeckFile } from '../web/app/server/actions/presentations.mjs'
import { slateViewModel } from '../web/app/server/mcp/slate-view.mjs'
import { missing, openExportPage } from './lib/export-page.mjs'
import { readPdf } from './pdf-words-read.mjs'
import { browserSkip } from './lib/test-skips.mjs'

const note = (id, x, y, width, height, more = {}) => ({ id, x, y, width, height, reads: true, ...more })
const page = { frame: { x: 0, y: 0, width: 1600, height: 900 }, roll: 0 }, step = { box: { x: 400, y: 200, width: 800, height: 500 } }
// (a camera that fills the page with the step's box; stay: the page may not step back, so what a group does then is left out)
const pageOf = ({ box }) => { const height = Math.max(box.height / 0.86, (box.width / 0.86) * 9 / 16), width = height * 16 / 9; return { frame: { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height }, roll: 0 } }
const left = (notes, { one = step, lines, stay = true } = {}) => [...wholePage(one, notes, groupsOf(notes, { lines }), { pageOf: (at) => (at === one ? page : pageOf(at)), stay }).out].sort()

test('where a note is on a page, turned or not, level or not', () => {
  assert.equal(onPage(page, note('a', 100, 100, 200, 100)), 'whole')
  assert.equal(onPage(page, note('a', 0, 0, 1600, 900)), 'whole', 'edge to edge')
  assert.equal(onPage(page, note('a', 1500, 100, 200, 100)), 'cut')
  assert.equal(onPage(page, note('a', 1700, 100, 200, 100)), 'off')
  assert.equal(onPage(page, note('a', -200, -200, 3000, 3000)), 'cut', 'larger than the page')
  assert.equal(onPage(page, note('a', 1400, 400, 190, 20)), 'whole')
  assert.equal(onPage(page, note('a', 1400, 400, 190, 20, { turn: 90 })), 'whole')
  assert.equal(onPage(page, note('a', 1560, 300, 20, 300, { turn: 90 })), 'cut', 'turned, it reaches past the edge')
  assert.equal(onPage({ ...page, roll: 10 }, note('a', 10, 130, 100, 60)), 'cut', 'at the side of a page whose camera rolls')
  assert.equal(onPage(page, note('a', 100, 40, 200, 100), 0.1), 'cut', 'half under the words over the page')
})

test('where a page cannot step back, a neighbor it would cut is left out; what the step shows, and a drawing that runs off the page, are not', () => {
  const own = note('own', 420, 220, 300, 200), low = note('low', 500, 850, 300, 120)
  assert.deepEqual(left([own, low, note('whole', 1300, 100, 60, 60)]), ['low'])
  assert.deepEqual(left([own, { ...low, reads: false }]), [], 'the water of a drawing')
  assert.deepEqual(left([own, low], { one: { ...step, lit: ['low'] } }), [], 'the step lights it')
  assert.deepEqual(left([own, low], { one: { ...step, own: ['low'] } }), [], 'the step brought it')
  assert.deepEqual(left([own, low], { one: { ...step, hide: ['low'] } }), [], 'hidden already')
  assert.deepEqual(left([own, low], { one: { box: null } }), [], 'the whole slate is the step')
  assert.deepEqual(left([note('ground', -100, 100, 1800, 900), own]), [], 'a lane that holds what the step shows is its ground')
  assert.deepEqual(left([own, note('lane', 1300, 300, 400, 400), note('card', 1320, 320, 200, 80)]), ['card', 'lane'], 'a lane goes with its cards')
  assert.deepEqual(left([own, note('plate', 480, 840, 400, 200, { reads: false }), low]), ['low', 'plate'], 'and the shape under words goes with them')
})

test('what most of a shown note lies on is its ground and stays, also when the note sticks out over its rim', () => {
  const own = note('own', 420, 220, 300, 200)
  // (a screenshot larger than the page, a callout over its rim; a lane with a card that sticks out; a large note with a mark on it)
  for (const ground of [note('shot', 480, 200, 2000, 1400, { pictured: true }), note('lane', -900, 150, 1500, 900), note('big', 500, -500, 3000, 2000, { letters: 120, chars: 30 })]) assert.deepEqual(left([ground, own]), [], ground.id)
  assert.deepEqual(left([note('shot', 640, 200, 2000, 1400), own]), ['shot'], 'it only touches the note')
  assert.deepEqual(left([note('shot', 480, 200, 2000, 1400), own, note('far', 1500, 300, 300, 80)]), ['far'], 'a callout further on is a neighbor like others')
  assert.deepEqual(left([note('shot', 480, 200, 2000, 1400), own, note('on', 1200, 300, 200, 80)]), [], 'and one that is whole stays on it')
})

test('what a left out note covers goes with it, and a cover over what stays has to stay', () => {
  const own = note('own', 420, 220, 300, 200), answer = note('answer', 1300, 400, 150, 80), cover = note('cover', 1250, 350, 900, 200)
  assert.deepEqual(left([own, answer, cover]), ['answer', 'cover'])
  assert.deepEqual(left([own, cover, answer]), ['answer', 'cover'], 'what lies on a note goes with it too')
  const lit = { one: { ...step, lit: ['answer'] } }
  assert.deepEqual(left([own, answer, cover], lit), [], 'the step lights what is covered: the cover stays over it')
  const partly = { ...answer, x: 1100, width: 250 }
  assert.deepEqual(left([own, partly, cover], lit), [], 'also when it covers less than half of it')
  assert.deepEqual(left([own, partly, { ...cover, clear: true }], lit), ['cover'], 'one sees through it: nothing is brought out')
  assert.deepEqual(left([own, { ...answer, x: 1000, width: 280, height: 160, letters: 20, chars: 3 }, { ...cover, y: 350, height: 90 }], lit), ['cover'], 'it lies over the rim, not over the words')
  assert.deepEqual(left([own, answer, note('second', 1280, 380, 200, 120), { ...cover, x: 1400 }]), ['answer', 'cover', 'second'], 'and what the covered one covers')
})

test('a note one sees through is one for the server and for the browser alike', () => {
  const says = [['transparent', 1], ['none', 1], ['#ffffff', 0], ['#ffffff', 1], ['#ffffff', 0.4], [undefined, 1]].map(([backgroundColor, opacity], i) => box(`n${i}`, 0, 0, { backgroundColor, opacity }))
  const clear = [true, true, true, false, false, false]
  assert.deepEqual(says.map(({ options: o }) => seenThrough({ fill: o.backgroundColor, opacity: o.opacity })), clear)
  assert.deepEqual(slateViewModel({ _id: 's', shareId: 's', options: { name: 'Harbor' }, nodes: says }).nodes.map(seenThrough), clear)
  assert.equal(seenThrough({ fill: 'transparent', gradient: { stops: [] } }), false)
})

test('the notes of one design go or stay together', () => {
  const poster = [note('plate', 1100, 100, 800, 1000, { reads: false }), note('head', 1150, 140, 60, 40), note('foot', 1150, 870, 300, 60)]
  assert.deepEqual(left([note('own', 420, 220, 300, 200), ...poster]), ['foot', 'head', 'plate'])
})

// a table of three columns and three rows; the step shows its first column
const cell = (c, r, more) => note(`t${c}${r}`, c * 220, r * 90, 200, 70, { letters: 20, ...more }), cells = [0, 1, 2].flatMap((c) => [0, 1, 2].map((r) => cell(c, r)))
const first = { box: { x: 0, y: 0, width: 200, height: 250 } }

// (another step has the whole table, so all of it is part of the presentation)
const everything = { box: { x: 0, y: 0, width: 640, height: 250 } }
const whole = (one, list) => list.filter((each) => !(one.step.hide ?? []).includes(each.id) && !one.out.has(each.id) && onPage(one.page, each) === 'whole').map(({ id }) => id).sort()

test('a page steps back until the whole table is on it, when its words can still be read; else only the step\'s own part stays', () => {
  const [near] = wholePages([first, everything], cells, { pageOf })
  assert.ok(cells.some((one) => onPage(pageOf(first), one) === 'cut'), 'the case is there')
  assert.ok(near.back && near.out.size === 0 && cells.every((one) => onPage(near.page, one) === 'whole'))
  assert.ok(20 / near.page.frame.height >= SMALLEST_LETTERS)
  assert.deepEqual([smallestOf(20, null), smallestOf(20, [{ fontSize: 9 }, null, { weight: 'bold' }])], [20, 9])
  const small = cells.map((one) => ({ ...one, letters: 7 })), [far] = wholePages([first, everything], small, { pageOf })
  assert.equal(far.back, false)
  assert.deepEqual([...far.out].sort(), small.filter((one) => one.id[1] !== '0' && onPage(far.page, one) !== 'off').map(({ id }) => id).sort())
  // a cover fills its page from edge to edge: it does not step back
  assert.equal(wholePages([{ ...first, camera: { cover: true } }], cells, { pageOf })[0].back, false)
})

test('a note the step shows that is higher than its step knew (its words grew it) has its page step back, not one more', () => {
  const grown = note('grown', 0, 0, 180, 175, { letters: 18 }), of = { box: { x: 0, y: 0, width: 180, height: 90 }, lit: ['grown'] }
  assert.equal(onPage(pageOf(of), grown), 'cut', 'the case is there')
  const pages = wholePages([of], [grown, note('away', 900, 0, 180, 90, { letters: 18 })], { pageOf })
  assert.ok(pages.length === 1 && pages[0].back && pages[0].out.size === 0 && onPage(pages[0].page, grown) === 'whole')
})

test('a page that steps back brings nothing in that no step showed: that note alone is left out, not its group', () => {
  // (the second column is mostly on the page, the third is off it and no other step has it)
  const [one, ...more] = wholePages([first], cells, { pageOf })
  assert.ok(one.back && more.length === 0)
  assert.deepEqual(whole(one, cells), cells.filter(({ id }) => id[1] !== '2').map(({ id }) => id).sort())
  // one that only peeked in, in the same group
  const near = [cell(0, 0), cell(1, 0), note('peek', 0, 160, 200, 200, { letters: 20 })], of = { box: { x: 0, y: 0, width: 200, height: 70 } }, at = (step) => (step === of ? { frame: { x: -20, y: -20, width: 400, height: 225 }, roll: 0 } : pageOf(step))
  assert.ok(partShown(at(of), near[1]) > 0.5 && partShown(at(of), near[2]) > 0 && partShown(at(of), near[2]) < 0.5, 'the case is there')
  assert.deepEqual(whole(wholePages([of], near, { pageOf: at })[0], near), ['t00', 't10'])
  // the ground a shown note lies on stays, however little of it is on the page
  const shot = note('shot', -500, -500, 3000, 2000, { pictured: true })
  assert.ok(!wholePages([first], [shot, cell(0, 0)], { pageOf })[0].out.has('shot'))
})

test('nothing is cut, but the last column stands beyond the page: that is no whole table either', () => {
  const beside = { box: { x: 0, y: 0, width: 200, height: 70 } }, at = (one) => (one === beside ? { frame: { x: -10, y: -90, width: 440, height: 247.5 }, roll: 0 } : pageOf(one))
  const wide = [cell(0, 0), cell(1, 0), cell(2, 0)], shown = wide.map((one) => onPage(at(beside), one))
  assert.deepEqual(shown, ['whole', 'whole', 'off'], 'the case is there')
  const [one] = wholePages([beside, everything], wide, { pageOf: at })
  assert.ok(one.back && wide.every((each) => onPage(one.page, each) === 'whole'))
})

test('a tree is taken branch by branch, a board never, and what a style made for one step stays together', () => {
  const tree = [note('root', 0, 0, 100, 100), ...[0, 1, 2].flatMap((b) => [note(`b${b}`, 200, b * 150, 100, 60), note(`c${b}`, 400, b * 150, 100, 60)])]
  const lines = [0, 1, 2].flatMap((b) => [{ from: 'root', to: `b${b}` }, { from: `b${b}`, to: `c${b}` }]), sets = (groups) => groups.map((group) => [...group].sort().join(' ')).sort()
  assert.deepEqual(sets(groupsOf(tree, { lines })), ['b0 c0', 'b1 c1', 'b2 c2', 'root'])
  const board = tree.map((one) => ({ ...one, id: `card-${one.id}` })), joins = lines.map(({ from, to }) => ({ from: `card-${from}`, to: `card-${to}` }))
  assert.equal(groupsOf(board, { lines: joins }).length, 1)
  const made = [note('sb-stage-1-title', 5000, 0, 300, 80), note('sb-stage-2-caption', 5000, 900, 300, 80)]
  assert.deepEqual(sets(groupsOf([...tree, ...made], { lines, made: [['sb-stage-1-title', 'sb-stage-2-caption']] })).at(-1), 'sb-stage-1-title sb-stage-2-caption')
})

test('how much of a note a page shows', () => {
  const half = (one, at = page, top) => Math.round(partShown(at, one, top) * 1000) / 1000
  assert.deepEqual([half(note('a', 100, 100, 200, 100)), half(note('a', 1700, 100, 200, 100)), half(note('a', 1500, 100, 200, 100)), half(note('a', 1550, 850, 200, 100))], [1, 0, 0.5, 0.125])
  assert.equal(half(note('a', 1500, 300, 200, 100, { turn: 90 })), 0.5, 'turned')
  assert.ok(Math.abs(half(note('a', 1500, 400, 200, 100), { ...page, roll: 10 }) - 0.5) < 0.2, 'on a page whose camera rolls')
  assert.equal(half(note('a', 100, 40, 200, 100), page, 0.1), 0.5, 'half under the words over the page')
  assert.equal(half(note('a', -800, -450, 3200, 1800)), 0.25, 'larger than the page')
})

// the step shows its first column; the second stands `x` further, on a page that ends at 358
const beside = (x) => cells.map((one) => ({ ...one, letters: 5, x: one.x + (one.id[1] === '0' ? 0 : x - 220) }))

test('a neighbor that only peeked in has no page: the presentation ends as its presenter ended it', () => {
  assert.equal(wholePages([first], beside(300), { pageOf }).length, 1)
  assert.equal(wholePages([first], [cells[0], note('peek', 340, 0, 200, 70, { letters: 7 })], { pageOf }).length, 1)
})

test('a note a step showed at least half of, whole on no page, has one more at the end, and only what was shown is on it', () => {
  const near = beside(220), pages = wholePages([first], near, { pageOf })
  assert.deepEqual([pages.length, pages[1].index, pages[1].out.size], [2, 1, 0])
  // (the third column was on no page: it stays the presenter's own)
  assert.deepEqual(whole(pages[1], near), near.filter(({ id }) => id[1] !== '2').map(({ id }) => id).sort())
  assert.equal(wholePages([first, { box: { x: 0, y: 0, width: 640, height: 250 } }], near, { pageOf }).length, 2, 'a step shows them all: no page more')
  assert.equal(wholePages([first], near, { pageOf, most: 1 }).length, 1, 'never more than a place takes')
  assert.ok(!whole(wholePages([{ ...first, hide: ['t12'] }], near, { pageOf }).at(-1), near).includes('t12'), 'what every step hides stays hidden')
  // one that only peeked in is not brought along by one that was shown
  const both = [...near, note('peek', 120, 293, 80, 60, { letters: 7 })]
  assert.ok(partShown(pageOf(first), both.at(-1)) < 0.5)
  assert.ok(!whole(wholePages([first], both, { pageOf }).at(-1), both).includes('peek'))
  // and one between two steps is not brought out by the page that has them both
  const far = [...near, note('between', 2500, 100, 100, 50), ...near.map((one) => ({ ...one, id: `far-${one.id}`, x: one.x + 5000 }))]
  assert.ok(!whole(wholePages([first, { box: { x: 5000, y: 0, width: 200, height: 250 } }], far, { pageOf }).at(-1), far).includes('between'))
})

test('the last page brings nothing out that a note over it covers', () => {
  // (the cover was hardly on the page: it is not on the last one, and so what it covers is not either)
  const answer = note('answer', 230, 0, 200, 70, { letters: 7 }), cover = note('cover', 260, -30, 2000, 130, { letters: 7 }), shown = note('shown', 230, 170, 200, 70, { letters: 7 })
  const all = [cells[0], answer, cover, shown], last = wholePages([first], all, { pageOf }).at(-1)
  assert.deepEqual(whole(last, all), ['shown', 't00'])
  assert.equal(wholePages([first], [cells[0], answer, cover], { pageOf }).length, 1, 'nothing left to show: no page')
})

const readable = ({ text, image }) => Boolean(image || String(text ?? '').trim())
const notesOf = (slate) => slate.nodes.map(({ options: o }) => ({ ...notePos(o, 0), id: String(o.id), width: Number(o.width) || 0, height: Number(o.height) || 0, turn: Number(o.rotate?.rotationAngle) || 0, reads: readable(o), letters: String(o.text ?? '').trim() ? smallestOf(Number(o.fontSize) || 16, o.textLines) : 0, chars: String(o.text ?? '').length, down: o.textYAlign, pictured: Boolean(o.image), clear: seenThrough({ picture: o.image, gradient: o.fillGradient, fill: o.backgroundColor, opacity: o.opacity }), role: o.styleRole }))
/** What the pages of a deck's file show: how many cut a note with words or a picture by the player's own frame, and what is still not whole. */
function pagesCut(slate, steps) {
  const notes = notesOf(slate), x = Math.min(...notes.map((n) => n.x)), y = Math.min(...notes.map((n) => n.y)), lines = slate.nodes.flatMap(({ relationships }) => (relationships?.associations ?? []).map(({ parentId, childId }) => ({ from: parentId, to: childId })))
  const whole = { x, y, width: Math.max(...notes.map((n) => n.x + n.width)) - x, height: Math.max(...notes.map((n) => n.y + n.height)) - y }
  const flat = steps.filter(({ lift }) => !lift), pageOf = (one) => slidePage(one, whole), pages = wholePages(flat, notes, { pageOf, lines }), groups = groupsOf(notes, { lines, made: flat.map(({ own }) => own) })
  // (what no step showed at least half of is no part of the presentation: it stands on no page)
  const half = (n) => flat.some((one) => !(one.hide ?? []).map(String).includes(n.id) && partShown(pageOf(one), n) >= 0.5)
  const seen = { pages: flat.length, more: pages.length - flat.length, was: 0, half: [], part: [], lost: [], brought: [], changed: 0, back: 0 }, stands = new Set()
  for (const { step: one, page: made, out, back } of pages) {
    const hide = new Set((one.hide ?? []).map(String)), own = new Set([...(Array.isArray(one.lit) ? one.lit : []), ...(one.own ?? [])].map(String)), at = new Map(notes.map((n) => [n.id, hide.has(n.id) || out.has(n.id) ? 'off' : onPage(made, n)])), before = new Map(notes.map((n) => [n.id, hide.has(n.id) ? 'off' : onPage(pageOf(one), n)]))
    const framed = (n) => own.has(n.id) || (n.x >= one.box.x - 1 && n.y >= one.box.y - 1 && n.x + n.width <= one.box.x + one.box.width + 1 && n.y + n.height <= one.box.y + one.box.height + 1)
    if (out.size || back) seen.changed += 1
    if (back) seen.back += 1
    if (notes.some((n) => n.reads && before.get(n.id) === 'cut')) seen.was += 1
    for (const n of notes) { if (at.get(n.id) === 'whole') stands.add(n.id) }
    // (a cover's picture fills its page from edge to edge: it is meant to)
    seen.half.push(...notes.filter((n) => n.reads && at.get(n.id) === 'cut' && !(one.camera.cover && n.role === 'image')).map(({ id }) => id))
    for (const group of groups) { const all = notes.filter((n) => group.has(n.id) && !hide.has(n.id) && (n.id.startsWith('sb-stage-') || half(n))), on = all.filter((n) => at.get(n.id) === 'whole'); if (on.length < all.length && on.some((n) => !framed(n))) seen.part.push(on.map(({ id }) => id).join(' ')) }
  }
  seen.brought = notes.filter((n) => n.reads && !n.id.startsWith('sb-stage-') && stands.has(n.id) && !half(n)).map(({ id }) => id)
  seen.lost = notes.filter((n) => n.reads && !n.id.startsWith('sb-stage-') && half(n) && !stands.has(n.id)).map(({ id }) => id)
  return seen
}

test('the library\'s own presentations cut none, and are as they were', () => {
  let pages = 0
  for (const content of [...CATALOG_DECKS.map((entry) => catalogDeckContent(entry, applyPlanToJSON)), ...showcasePresentations.map((entry) => showcaseContent(entry))]) {
    const { steps } = playableDeck({ deck: content.deck.deck, viewpoints: content.deck.viewpoints, slateJSON: content.slate }), seen = pagesCut(content.slate, steps)
    assert.deepEqual([seen.was, seen.changed, seen.more, seen.part, seen.lost, seen.brought], [0, 0, 0, [], [], []], content.deck.name)
    pages += seen.pages
  }
  assert.ok(pages > 150, `${pages}`)
})

const starters = () => [
  ...catalog.map((entry) => { const slate = workshopToSlate(catalogSample(entry.id, catalogSamples)); return { ...slate, options: { ...slate.options, id: 's', name: entry.name } } }),
  ...showcasePresentations.map((entry) => ({ ...entry.slate, options: { ...entry.slate.options, name: entry.title } })),
]
const worn = (slate, style, more = {}) => { const one = wearStyle(JSON.stringify(slate), style, more); return { ...one, slate: typeof one.slate === 'string' ? JSON.parse(one.slate) : one.slate } }

for (const overview of [true, false]) test(`every board and plain slate we start people with, in every style${overview ? '' : ', its overview deleted'}: no half note, no part of a table, no note without a page, and none that no step showed`, () => {
  const all = { pages: 0, was: 0, back: 0, more: 0, bad: [] }
  for (const slate of starters()) for (const style of STYLE_IDS) {
    const { slate: dressed, deck } = worn(slate, style), seen = pagesCut(dressed, deck.steps.filter(({ layout }) => overview || layout !== 'overview'))
    for (const key of ['pages', 'was', 'back', 'more']) all[key] += seen[key]
    all.bad.push(...['half', 'part', 'lost', 'brought'].flatMap((key) => seen[key].map((id) => `${slate.options.name} in ${style}, ${key}: ${id}`)))
  }
  assert.ok(all.was > all.pages / 3 && all.back > 100, `the case is there: ${JSON.stringify({ ...all, bad: all.bad.length })}`)
  assert.equal(all.more > 0, !overview)
  assert.deepEqual(all.bad, [])
})

// ─── In the files ──────────────────────────────────────────────────────────────────────────────────

const PIC = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#c0392b"/></svg>')}`
const box = (id, xPos, yPos, more = {}) => ({ options: { id, xPos, yPos, width: 240, height: 110, text: `Point ${id.slice(1)} of the harbor`, fontSize: 18, shape: 'rectangle', backgroundColor: '#ffffff', foregroundColor: '#111111', ...more } })
const nodes = [box('n1', 0, 0), box('n2', 320, 0), box('n3', 0, 220), box('n4', 320, 220)]
const line = (parentId, childId) => ({ parentId, childId, lineWidth: 6, showChildArrow: true })
nodes[0].relationships = { associations: [line('n1', 'n2'), line('n1', 'n3')] }
// (letters: how large the notes' words are: with large ones a page can step back; second: where the second row begins; overview false: a person deleted it)
const talk = ({ letters = 18, second = 220, overview = true } = {}) => {
  const sized = nodes.map((one) => ({ ...one, options: { ...one.options, fontSize: letters, yPos: one.options.yPos && second } }))
  const { slate, deck: made } = worn({ options: { id: 's', name: 'Harbor' }, nodes: sized }, 'voyage', { direction: { style: { id: 'voyage' }, title: 'Harbor day', steps: [{ layout: 'overview', nodeIds: ['n1', 'n2', 'n3', 'n4'], caption: 'All of it' }, { layout: 'compare', nodeIds: ['n1', 'n2'], caption: 'Side by side' }, { layout: 'split', nodeIds: ['n1', 'n2'], caption: 'Why it matters', image: { query: 'q', prompt: '', why: 'it', url: 'https://a.example/p.svg', source: 'search', credit: 'Volcano at dusk, Lucja. Wikimedia Commons. CC BY 4.0' } }] } })
  const deck = { ...made, steps: made.steps.filter(({ layout }) => overview || (layout !== 'overview' && layout !== 'title' && layout !== 'finale')) }
  return { slate: JSON.parse(JSON.stringify(slate).replaceAll('https://a.example/p.svg', PIC)), row: { viewpoints: deck.steps, deck, style: { id: 'voyage' } }, deck }
}
const said = (letters) => letters.map(({ runs }) => runs.map(({ text }) => text).join(' ').replace(/\s+/g, ' '))
const points = (text) => [1, 2, 3, 4].filter((k) => text.includes(`Point ${k}`))

test('the server\'s file: the step\'s notes, whole neighbors, and no half ones', { timeout: 120000 }, async () => {
  const { slate, row, deck } = talk(), at = deck.steps.findIndex(({ layout }) => layout === 'compare')
  assert.ok(at > 0 && pagesCut(slate, deck.steps).was > 0, 'the case is there')
  assert.ok(deckFileSteps({ _id: 'p1', ...row }, slate).every(({ lit }) => !lit || lit.every((id) => typeof id === 'string')))
  const { bytes } = await makeDeckFile({ userId: 'u' }, {}, { ...slate, _id: 's1', shareId: 'abc' }, { _id: 'p1', ...row }, 'pdf', Date.now() + 60000), pages = said(await readPdf(bytes))
  assert.deepEqual(points(pages[at]), [1, 2])
  assert.deepEqual(points(pages[1]), [1, 2, 3, 4], 'the overview has them all')
})

/** A deck's PDF as the server makes it: the words of each page. */
const served = async ({ slate, row }, format = 'pdf') => { const made = await makeDeckFile({ userId: 'u' }, {}, { ...slate, _id: 's1', shareId: 'abc' }, { _id: 'p1', ...row }, format, Date.now() + 60000); return { ...made, said: format === 'pdf' ? said(await readPdf(made.bytes)) : [] } }

test('the server\'s file steps back where the words are large enough, and has a page more when a note would be on none', { timeout: 120000 }, async () => {
  const large = talk({ letters: 30, second: 150 }), at = large.deck.steps.findIndex(({ layout }) => layout === 'compare')
  assert.deepEqual(points((await served(large)).said[at]), [1, 2, 3, 4])
  const only = chosen(220)
  const { said: pages, pages: count } = await served(only)
  assert.deepEqual([count, ...pages.map(points)], [2, [1, 2], [1, 2, 3, 4]])
  assert.equal((await served(only, 'pptx')).pages, 2)
})

let site = null
/** One slate of its own as a presentation in a style, as `served` takes it. */
const dressed = (name, all, steps, style) => {
  const { slate, deck } = worn({ options: { id: 's', name }, nodes: all }, style, { direction: { style: { id: style }, title: name, steps: [{ layout: 'overview', nodeIds: all.map(({ options }) => options.id), caption: 'All' }, ...steps.map((nodeIds) => ({ layout: 'group', nodeIds, caption: 'Here' }))] } })
  return { slate, row: { viewpoints: deck.steps, deck, style: { id: style } } }
}

test('no page of a file says what a note covers', { timeout: 120000 }, async () => {
  const all = [box('q', 0, 0, { width: 300, text: 'What is the capital?' }), box('answer', 420, 20, { width: 200, height: 80, text: 'SECRET ANSWER' }), box('cover', 380, -40, { width: 900, height: 220, text: 'Think first', backgroundColor: '#222222', foregroundColor: '#ffffff' }), box('n', 0, 1500, { width: 300, text: 'Next' })]
  for (const style of ['neon', 'voyage', 'editorial', 'calm']) {
    const { said: pages } = await served(dressed('Capitals', all, [['q'], ['n']], style))
    assert.ok(pages.some((words) => words.includes('Think first')), style)
    assert.deepEqual(pages.filter((words) => words.includes('SECRET')), [], style)
  }
})

/** A talk of one step that shows two notes; the other two begin at `second`, so far down that they only peek in. */
const chosen = (second) => { const one = talk({ overview: false, second }), viewpoints = one.deck.steps.slice(0, 1); return { ...one, row: { ...one.row, viewpoints, deck: { ...one.deck, steps: viewpoints } } } }
const PEEK = 300

test('two notes chosen, two that peek in: the server\'s file ends as the presenter ended it', { timeout: 60000 }, async () => {
  const only = chosen(PEEK), [at] = deckFileSteps({ _id: 'p1', ...only.row }, only.slate), part = notesOf(only.slate).filter(({ id }) => ['n3', 'n4'].includes(id)).map((one) => partShown(slidePage(at, null), one))
  assert.ok(part.every((one) => one > 0 && one < 0.5), `the case is there: ${part}`)
  for (const format of ['pdf', 'pptx']) { const made = await served(only, format); assert.deepEqual([made.pages, ...made.said.map(points)], format === 'pdf' ? [1, [1, 2]] : [1]) }
})

const skip = browserSkip(missing)
before(async () => { if (!skip) site = await openExportPage() }, { timeout: 120000 })
after(async () => { await site?.close() })

test('the file a person makes: the same pages, and a left out note\'s line goes with it', { skip, timeout: 120000 }, async (t) => {
  const { readFileSync } = await import('node:fs')
  const { slate, row, deck } = talk(), at = deck.steps.findIndex(({ layout }) => layout === 'compare'), tab = await site.page()
  t.after(() => tab.context().close())
  await tab.evaluate((all) => window.openSlate(all), { slate, boards: {}, row })
  await tab.getByRole('button', { name: 'More PDF downloads' }).click()
  const [saved] = await Promise.all([tab.waitForEvent('download', { timeout: 60000 }), tab.locator('[data-export-deck-pdf]').click()])
  const pages = said(await readPdf(readFileSync(await saved.path())))
  assert.deepEqual([points(pages[at]), points(pages[1])], [[1, 2], [1, 2, 3, 4]])
  const lines = (svg) => (svg.match(/rel="association-n/g) || []).length, [every, some] = [await tab.evaluate(() => window.drawingWithout([])), await tab.evaluate(() => window.drawingWithout(['n3', 'n4']))]
  assert.deepEqual([lines(every), lines(some)], [2, 1])
  assert.deepEqual([points(every.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')), points(some.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '))], [[1, 2, 3, 4], [1, 2]])
  assert.deepEqual(site.errors, [])
})

test('and it steps back, and has its page more, as the server\'s does', { skip, timeout: 120000 }, async (t) => {
  const { readFileSync } = await import('node:fs')
  const pagesOf = async ({ slate, row }) => {
    const tab = await site.page()
    t.after(() => tab.context().close())
    await tab.evaluate((all) => window.openSlate(all), { slate, boards: {}, row })
    await tab.getByRole('button', { name: 'More PDF downloads' }).click()
    const [saved] = await Promise.all([tab.waitForEvent('download', { timeout: 60000 }), tab.locator('[data-export-deck-pdf]').click()])
    return said(await readPdf(readFileSync(await saved.path()))).map(points)
  }
  const large = talk({ letters: 30, second: 150 })
  assert.deepEqual((await pagesOf(large))[large.deck.steps.findIndex(({ layout }) => layout === 'compare')], [1, 2, 3, 4])
  assert.deepEqual(await pagesOf(chosen(220)), [[1, 2], [1, 2, 3, 4]])
  assert.deepEqual(await pagesOf(chosen(PEEK)), [[1, 2]], 'what only peeked in has no page here either')
})

test('the band around a page with a credit is the color of its ground, whatever drawing runs off its edge', { skip, timeout: 60000 }, async (t) => {
  const tab = await site.page()
  t.after(() => tab.context().close())
  const [band, ground] = await tab.evaluate(() => window.bandBy('#050a2a', '#ffb627'))
  assert.deepEqual(band, [5, 10, 42])
  assert.deepEqual(ground, [5, 10, 42])
})
