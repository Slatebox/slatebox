// A question that explains itself once it is answered (a prediction, an estimate) shows all of its explanation, on a computer
// and on a phone: the frame grows with the words, whatever their number, and the camera frames it; on a phone too small for
// all of it at 14 px the explanation has a page of its own behind Next. The question can be read again after a wrong answer:
// the strip never stays over it. (2026-12-31: 17 of 57 explanations ran out of their frame at 390, one at 1440.)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import { Camera } from 'slateboxjs'
import 'slateboxjs/workshops/behaviour'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { textHeight } from '../web/app/imports/api/common/learn/course-layout.mjs'
import { stopComponent } from '../web/app/imports/api/common/learn/course-play.mjs'
import { phoneStep } from '../web/app/imports/api/common/learn/course-phone-play.mjs'
import { AROUND_PX, FOOT, PHONE_FILL, READ_PX, REVEAL_PAGE, explainedStep, explainedStop, smallerLetters } from '../web/app/imports/api/common/learn/reveal-frame.mjs'
import { PHONE } from '../web/app/imports/api/common/learn/course-phone.mjs'
import { compiledCourse } from '../web/app/server/learn/course-pack.mjs'
import { visibleBox } from '../web/app/imports/ui/components/presentations/learnMode.mjs'
import { mountLiveDeckStack } from '../web/app/imports/ui/components/presentations/liveDeckStack.mjs'
import { mountLiveDeck } from '../web/app/imports/ui/components/presentations/livePresenter.mjs'

const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
const holds = (outer, inner) => inner.y >= outer.y - 1 && inner.y + inner.height <= outer.y + outer.height + 1

/** Every question of our own courses with an explanation, as a computer and as a phone draws it. */
function explanations() {
  const out = []
  for (const entry of LIBRARY_COURSES) {
    const c = compiledCourse(entry)
    for (const slate of c.slates) {
      const nodes = new Map(slate.nodes.map((n) => [n.id, n]))
      const phone = Object.assign({}, ...slate.boards.map((b) => b.phone?.notes || {})), stops = Object.assign({}, ...slate.boards.map((b) => b.phone?.stops || {}))
      for (const board of slate.boards.filter((b) => b.reveal)) {
        const step = c.tour.steps.find((s, i) => stopComponent(c.tour, i) === board.id), id = board.reveal.note
        const words = (c.releases[slate.key]?.[board.id] || c.releases[board.id]).reveal
        const tall = (size, width) => textHeight(words, { family: 'Inter', size }, width)
        const plate = nodes.get(board.plate), foot = (frame, note) => frame.y + frame.height - note.y - note.height
        const wide = { ...nodes.get(id), foot: foot(plate, nodes.get(id)) }
        // (as the presenter sets it on a wide screen: a longer one a little smaller)
        let letters = wide.style.fontSize, drawn = Math.max(wide.height, tall(letters, wide.width))
        for (let next; (next = smallerLetters({ slot: wide, drawn, letters }));) { letters = next; drawn = Math.max(wide.height, tall(letters, wide.width)) }
        // what stands next under the frame, in its width
        const under = slate.nodes.filter((n) => n.y >= plate.y + plate.height - 1 && n.x < plate.x + plate.width && n.x + n.width > plate.x)
        out.push({
          name: `${entry.slug}/${board.stepId}`,
          wide: { step, slot: wide, plate, letters, drawn, room: Math.min(Infinity, ...under.map((n) => n.y)) - plate.y - plate.height },
          phone: { step: phoneStep(step, stops[step.id]), slot: { ...phone[id], foot: foot(phone[board.plate], phone[id]) }, room: Infinity, plate: phone[board.plate], letters: phone[id].size, drawn: Math.max(phone[id].height, tall(phone[id].size, phone[id].width)) },
        })
      }
    }
  }
  return out
}
const ALL = explanations()

test('every explanation of our own courses stands inside its frame, on a computer and on a phone', () => {
  assert.ok(ALL.length >= 50, String(ALL.length))
  for (const { name, wide, phone } of ALL) for (const [screen, at] of Object.entries({ wide, phone })) {
    const { grow, box, page } = explainedStop({ box: at.step.box, slot: at.slot, drawn: at.drawn, letters: at.letters })
    assert.equal(page, null)
    assert.ok(at.plate.y + at.plate.height + grow >= at.slot.y + at.drawn + Math.min(FOOT, at.slot.foot) - 1, `${name}, ${screen}: the frame keeps a margin under the words`)
    assert.ok(grow < at.room - 10, `${name}, ${screen}: ${grow} more, with ${at.room} to what stands under it`)
    assert.ok(at.letters >= 20, `${name}, ${screen}: letters of ${at.letters}`)
    assert.ok(holds(box, { y: at.slot.y, height: at.drawn }), `${name}, ${screen}: the camera frames them`)
  }
  // (what this cures: without the growth these did not fit)
  assert.ok(ALL.filter(({ phone: at }) => at.slot.y + at.drawn > at.plate.y + at.plate.height).length >= 15)
})

test('on a phone the explanation is read at 14 px or more: with its question where the screen has the room, else on a page of its own', () => {
  // (the free screen under the course bar and the strip, over Back and Next)
  const count = {}
  for (const [phone, stage] of Object.entries({ '390 by 844': { width: 390, height: 567 }, '375 by 667': { width: 375, height: 390 } })) {
    count[phone] = { whole: 0, paged: 0 }
    for (const { name, phone: at } of ALL) {
      const { box, page } = explainedStop({ box: at.step.box, slot: at.slot, drawn: at.drawn, letters: at.letters, stage })
      const scale = (b) => Math.min(stage.width * PHONE_FILL / b.width, stage.height * PHONE_FILL / b.height)
      const read = page || box
      count[phone][page ? 'paged' : 'whole'] += 1
      assert.ok(holds(read, { y: at.slot.y, height: at.drawn }), `${name} at ${phone}: all of it is framed`)
      assert.ok(at.letters * scale(read) >= READ_PX - 0.01, `${name} at ${phone}: ${(at.letters * scale(read)).toFixed(1)} px`)
      if (!page) continue
      // (its board ends PHONE.gap over the explanation; AROUND_PX more than the box stays in view)
      const seen = box.y + box.height + AROUND_PX / scale(box)
      assert.ok(box.y === at.step.box.y && seen > at.slot.y - PHONE.gap, `${name} at ${phone}: the question and its board stay together`)
      assert.ok(seen <= at.slot.y + 0.01, `${name} at ${phone}: no line of the explanation is cut through at the question's foot`)
    }
  }
  assert.ok(count['390 by 844'].whole >= 40, JSON.stringify(count))
})

test('an explanation of its own page comes after the question, once; the stop keeps its other moves', () => {
  const step = { id: 's', box: { x: 0, y: 0, width: 580, height: 900 }, beats: [{ id: 'in', move: 'push' }, { id: 'rest', rest: true, box: { x: 0, y: 0, width: 580, height: 900 } }, { id: 'later', after: true, move: 'push' }] }
  const at = explainedStop({ box: step.box, slot: { y: 740, height: 140, foot: 20 }, drawn: 300, letters: 25, stage: { width: 375, height: 300 } })
  const next = explainedStep(step, at)
  assert.deepEqual(next.beats.map((b) => b.id), ['in', 'rest', REVEAL_PAGE, 'later'])
  const seen = next.beats[1].box.height + 16 / Math.min(375 * 0.96 / 580, 300 * 0.96 / 740)
  assert.ok(seen <= 740 && seen > 735, `the question's page shows ${seen} of the frame, the explanation starts at 740: no line of it is cut through`)
  assert.equal(step.beats.length, 3, 'the course\'s own stop is untouched')
  assert.deepEqual(explainedStep({ id: 's', box: step.box }, { box: { ...step.box, height: 1060 }, page: null }), { id: 's', box: { ...step.box, height: 1060 } })
})

/** The presenter in learn mode over one question: a frame, an explanation's slot in it, and what the engine does to a note. */
async function stage({ width, height, words, reduced = true, steps = null, stacked = false }) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="host"></div></body></html>', { pretendToBeVisual: true })
  const host = dom.window.document.getElementById('host')
  Object.defineProperty(host, 'clientWidth', { value: width, configurable: true })
  Object.defineProperty(host, 'clientHeight', { value: height, configurable: true })
  let vb = { x: 0, y: 0, width: 1000, height: 1000 }
  const note = (id, y, h, more = {}) => {
    const one = { id, options: { id, xPos: 0, yPos: y, width: 580, height: h, ...more }, setSize(w, to) { one.options.width = w; one.options.height = to }, setText(text) { one.options.text = text; one.options.height = Math.max(one.options.height, words[text]?.(one.options.fontSize) || 0) } }
    return one
  }
  const nodes = [note('q__plate', 0, 820), note('q__prompt', 16, 70), note('q__reveal', 660, 140, { fontSize: 25 })]
  const slate = {
    canvas: { viewbox(...args) { if (!args.length || args[0] == null) return { ...vb }; const [x, y, w, h] = args; vb = { x, y, width: w, height: h }; return this } },
    nodes: { allNodes: nodes, one: (id) => nodes.find((n) => n.id === id) || null },
    loadJSON: async () => {}, enablePanZoom() {}, disablePanZoom() {}, effect: () => true, destroy() {},
  }
  slate.camera = new Camera(slate)
  const Slatebox = { slate: function Facade() { this.init = async () => ({ v2: slate }) } }
  const attach = () => ({ setReadOnly() {}, whenDrawn: async () => {}, pulse() {}, destroy() {}, update() {} })
  const model = { version: 1, lanes: [{ id: 'mine', label: 'Yours' }], cards: [{ id: 'c', label: 'x', laneId: 'mine' }] }
  const box = { x: 0, y: 0, width: 580, height: 820 }
  const tour = { version: 5, steps: [{ id: 'q', kind: 'predict', box, lit: 'all', phone: width < 600, gate: { component: 'q__board', need: 'answered' } }, { id: 'next', box: { x: 3000, y: 0, width: 580, height: 820 }, lit: 'all' }] }
  // (the engine's camera cuts where the page has no frame clock: a flight needs the window's own)
  if (!reduced) for (const name of ['requestAnimationFrame', 'cancelAnimationFrame']) globalThis[name] = dom.window[name].bind(dom.window)
  const played = steps || tour.steps.map((step) => (stacked ? { ...step, slate: 'a' } : step))
  const boards = [{ id: 'q__board', model, prompt: 'q__prompt', plate: 'q__plate', reveal: { note: 'q__reveal' } }]
  const player = await (stacked ? mountLiveDeckStack : mountLiveDeck)({
    ...(stacked && { slateKey: 'a' }),
    host, Slatebox, deck: { ...tour, steps: played }, reduced, mode: 'learn',
    slateJSON: { options: { name: 'course' }, nodes: nodes.map((n) => ({ options: { ...n.options } })) },
    learn: { attach, boards: stacked ? () => boards : boards },
  })
  await player.goTo(0, { instant: true })
  const wait = (ms) => new Promise((done) => { setTimeout(done, ms) })
  return { player, tour, played, wait, host, win: dom.window, // (the canvas is a square as wide as the screen's diagonal: what of it the screen shows)
    view: () => visibleBox(vb, { w: width, h: height }, Math.ceil(Math.hypot(width, height)) + 4), plate: nodes[0], slot: nodes[2], done: () => { player.destroy(); if (!reduced) { delete globalThis.requestAnimationFrame; delete globalThis.cancelAnimationFrame } dom.window.close() } }
}

test('once answered, the frame grows with the explanation and the camera takes all of it in', async () => {
  const s = await stage({ width: 1440, height: 900, words: { long: () => 300, longer: (letters) => (letters > 22 ? 400 : 340), short: () => 150 } })
  const before = s.view()
  s.player.setGate('q__board', { answered: true })
  s.player.fill([{ id: 'q__reveal', text: 'long' }])
  assert.equal(s.plate.options.height, 980)
  await s.wait(400)
  assert.ok(s.view().height > before.height * 1.1, `${before.height} to ${s.view().height}`)
  assert.ok(s.view().y + s.view().height >= 980, 'its foot is in view')
  // answered again, the same words: nothing grows twice
  s.player.fill([{ id: 'q__reveal', text: 'long' }])
  assert.equal(s.plate.options.height, 980)
  s.player.fill([{ id: 'q__reveal', text: 'longer' }])
  assert.equal(s.plate.options.height, 1020)
  assert.equal(s.slot.options.fontSize, 21, 'on a computer a long one is set a little smaller first (from 25 by twos), never under 20')
  assert.equal(s.tour.steps[0].box.height, 820, 'the course\'s own tour is untouched')
  // one move to the next stop, as before
  await s.player.next()
  await s.wait(50)
  assert.equal(s.player.index(), 1)
  s.done()
})

test('on a small phone Next shows the explanation before the next stop, and Back the question again', async () => {
  const s = await stage({ width: 375, height: 667, words: { long: () => 300 } })
  s.player.setGate('q__board', { answered: true })
  s.player.fill([{ id: 'q__reveal', text: 'long' }])
  await s.wait(400)
  const question = s.view()
  await s.player.next()
  await s.wait(50)
  assert.equal(s.player.index(), 0, 'still at the question')
  const page = s.view()
  assert.ok(page.y > question.y + 50 && page.y + page.height >= 980, JSON.stringify({ question, page }))
  assert.ok(25 * 375 / page.width >= 14, `${(25 * 375 / page.width).toFixed(1)} px`)
  await s.player.back()
  await s.wait(50)
  assert.ok(Math.abs(s.view().y - question.y) < 1, 'the question again')
  await s.player.next()
  await s.player.next()
  await s.wait(50)
  assert.equal(s.player.index(), 1)
  s.done()
})

/** On its way back from the next stop to the question, the camera really under way: `send()` is called then; landed() says whether it is over. */
async function duringFlight(s, send) {
  await s.player.goTo(1, { instant: true })
  const from = s.view()
  let landed = false
  const flight = s.player.back().then(() => { landed = true })
  for (let n = 0; n < 100 && s.view().x > from.x - 100; n += 1) await s.wait(10)
  assert.ok(!landed && s.view().x < from.x - 100 && s.view().x > 0, `the camera is under way: ${s.view().x}`)
  send(() => landed)
  await flight
  await s.wait(1100)
}

test('an explanation that comes while the camera moves is framed whole once it has landed', async () => {
  const words = { long: () => 300 }
  const still = await stage({ width: 1440, height: 900, words })
  still.player.fill([{ id: 'q__reveal', text: 'long' }])
  await still.wait(400)
  const want = still.view()
  still.done()
  const s = await stage({ width: 1440, height: 900, words, reduced: false })
  await duringFlight(s, () => s.player.fill([{ id: 'q__reveal', text: 'long' }]))
  assert.ok(Math.abs(s.view().y - want.y) < 2 && Math.abs(s.view().height - want.height) < 2, JSON.stringify({ view: s.view(), want }))
  s.done()
})

test('a strip that grows while the camera moves is measured against the question once it has landed', async () => {
  const s = await stage({ width: 1440, height: 900, words: {}, reduced: false })
  const asked = []
  await duringFlight(s, (landed) => s.player.settle(() => { asked.push([landed(), Math.round(s.view().x)]); return false }))
  assert.deepEqual(asked, [[true, Math.round(s.view().x)]], 'asked once, with the camera at rest')
  s.done()
})

for (const [course, stacked] of [['a course', false], ['a course over several slates', true]]) test(`${course}: a learner who zoomed in is brought back to an answer they cannot see, never with a card in hand`, async () => {
  const s = await stage({ width: 390, height: 844, words: {}, stacked })
  const card = s.host.querySelector('[data-learn-matte]').parentElement
  const send = (type, x, y) => { const event = new s.win.Event(type, { bubbles: true }); Object.assign(event, { pointerId: 1, pointerType: 'touch', clientX: x, clientY: y, deltaY: -40 }); card.dispatchEvent(event) }
  const asked = []
  const cutOff = (is) => () => { asked.push(is); return is }
  // at the stop's own framing there is nothing to come back from
  s.player.settle(cutOff(true), { back: true })
  await s.wait(300)
  assert.deepEqual(asked, [])
  send('wheel', 195, 400)
  assert.equal(s.player.paused(), true, 'zoomed in: the path waits')
  // a taller strip never moves a learner who is looking around
  s.player.settle(() => true)
  await s.wait(300)
  assert.equal(s.player.paused(), true)
  // the answer comes back while the next card is held: nothing moves until it is let go
  send('pointerdown', 195, 400)
  s.player.settle(cutOff(true), { back: true })
  await s.wait(500)
  assert.deepEqual([asked, s.player.paused()], [[], true], 'a card in hand')
  send('pointerup', 195, 400)
  await s.wait(400)
  assert.deepEqual([asked, s.player.paused()], [[true], false], 'let go: the stop is back')
  // an answer in plain sight (or of a stop left behind) leaves the view as the learner has it
  send('wheel', 195, 400)
  s.player.settle(cutOff(false), { back: true })
  await s.wait(300)
  assert.deepEqual([asked, s.player.paused()], [[true, false], true])
  s.done()
})

test('a slate opened again on the same stops starts from the stop as it was made, and its frame grows once', async () => {
  const words = { long: () => 300 }
  const s = await stage({ width: 1440, height: 900, words })
  s.player.fill([{ id: 'q__reveal', text: 'long' }])
  assert.equal(s.played[0].box.height, 980)
  s.done()
  assert.equal(s.played[0].box.height, 820)
  const again = await stage({ width: 1440, height: 900, words, steps: s.played })
  again.player.fill([{ id: 'q__reveal', text: 'long' }])
  assert.equal(again.played[0].box.height, 980)
  again.done()
})

test('the strip: no nudge beside an explanation, and the stop moves on from under it', () => {
  const bar = app('imports/ui/components/learn/CheckBar.jsx')
  assert.match(bar, /\{tip && check\.explained && review\}/)
  assert.match(bar, /\{tip && !said && !check\.explained && \(/)
  assert.match(app('imports/ui/components/learn/useComponentTaking.js'), /explained: Boolean\(release\?\.reveal\?\.text\)/)
  assert.match(app('imports/ui/components/learn/CourseSlatePlayer.jsx'), /if \(next > was\) presenter\.current\?\.settle\?\.\(\(\) => reason \|\| underStrip\([^\n]+stripRef\.current\)\)/)
  for (const player of ['CourseSlatePlayer.jsx', 'builder/CoursePreviewPlayer.jsx']) {
    const source = app(`imports/ui/components/learn/${player}`)
    assert.match(source, /\{ \.\.\.tour, (phone, )?steps: tour\.steps\.map\(\(step\) => \(\{ \.\.\.step \}\)\) \}/, `${player}: a list of its own, the tour stays as it is`)
  }
})
