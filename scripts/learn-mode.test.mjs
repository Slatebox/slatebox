// Learn mode in the presenter (course-slate A4): mountLiveDeck(..., { mode: 'learn' }) plays a course slate (a course
// IS a slate) with the core presentation's pan and zoom, for one learner. These tests hold the unit's acceptance:
//   - Present mode is unchanged: the recorded present-mode run equals the one recorded before learn mode existed.
//   - Only the current stop's boards respond to input (every other board stays view-only, out of the tab order).
//   - The explore pill: any pan or zoom pauses the path and shows "Back to stop n", which flies back to the stop.
//   - No wrap-around and no autoplay.
//   - Gates block Next and say why (a screen reader hears it; the board's instruction line pulses, or a walked
//     version's callout).
//   - Keyboard, screen reader and reduced motion.
// The tour and boards are the real AI 2010 to 2026 course compiled (course-compile.mjs) as a version published before
// camera journeys compiles (no `camera: 2`: one implicit rest beat per stop, every stop matted), which is how such a
// version still plays; learn-camera-journeys.test.mjs holds the beats of a course with camera journeys. The engine's
// real Camera flies over a recorded canvas; the page is jsdom.
// Run: node --test scripts/learn-mode.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import { Camera } from 'slateboxjs'
import 'slateboxjs/workshops/behaviour'
import { mountLiveDeck } from '../web/app/imports/ui/components/presentations/livePresenter.mjs'
import { LEARN_WORDS, backMove, courseSwipe, exploreLimits, matteRect, gateOpen, gateWords, keyAction, nextMove, stopBoards, stopWords, tapSide, visibleBox } from '../web/app/imports/ui/components/presentations/learnMode.mjs'
import { compileCourse, forClient } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { presentScenario } from './fixtures/present-mode-scenario.mjs'

const read = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
const AI = LIBRARY_COURSES.find((entry) => entry.slug === 'ai-2010-2026')
const { camera: _journeys, ...CLASSIC } = AI.script
const COURSE = forClient(compileCourse(CLASSIC, { path: AI.steps }))
const SLATE = COURSE.slates[0]
const TOUR = { ...COURSE.tour, steps: COURSE.tour.steps.filter((s) => s.slate === SLATE.key) }
// the first gate that holds Next (an ungraded stance asks but never holds: its gate is soft, course-compile.mjs SOFT_KINDS)
const firstGate = TOUR.steps.findIndex((s) => s.gate && !s.gate.soft)
const passedGate = TOUR.steps.findIndex((s) => s.gate?.need === 'passed')
const exploreStop = TOUR.steps.findIndex((s) => s.explore)
const wait = (ms = 50) => new Promise((resolve) => setTimeout(resolve, ms))

// ---- the stage: jsdom, the real Camera over a recorded canvas, boards that record what they are told ---------------

async function stage({ reduced = false, learn = {}, size = { w: 1440, h: 900 } } = {}) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="host"></div><textarea id="field"></textarea><div role="dialog"><button id="in-dialog">OK</button></div></body></html>')
  const win = dom.window
  const doc = win.document
  const host = doc.getElementById('host')
  Object.defineProperty(host, 'clientWidth', { value: size.w, configurable: true })
  Object.defineProperty(host, 'clientHeight', { value: size.h, configurable: true })
  const log = []
  let vb = { x: 0, y: 0, width: 1000, height: 1000 }
  const slate = {
    canvas: {
      viewbox(...args) {
        if (!args.length || args[0] == null) return { ...vb }
        const [x, y, width, height] = args
        vb = { x, y, width, height }
        log.push(['viewbox', x, y, width, height])
        return this
      },
    },
    nodes: { allNodes: [], one: () => null },
    loadJSON: async () => {},
    disablePanZoom() { log.push(['disablePanZoom']) },
    enablePanZoom() { log.push(['enablePanZoom']) },
    effect(id, kind) { log.push(['effect', id, kind]); return true },
    destroy() {},
  }
  slate.camera = new Camera(slate)
  const Slatebox = { slate: function Facade() { this.init = async () => ({ v2: slate }) } }
  // The engine's own keyboard listens on the document (core/Keyboard.ts): it must never see a key the presenter takes.
  const engineKeys = []
  doc.addEventListener('keydown', (event) => engineKeys.push(event.key))
  const boards = new Map()
  const attach = (_slate, model, opts) => {
    const board = {
      model, opts, readOnly: opts.readOnly, pulses: 0, destroyed: false, history: [opts.readOnly],
      setReadOnly(v) { this.readOnly = v; this.history.push(v) },
      whenDrawn: async () => {},
      pulse() { this.pulses += 1; return true },
      destroy() { this.destroyed = true },
    }
    // the board's notes on the canvas, named in its scope as the engine names them (b2:card-…)
    const canvas = doc.querySelector('.sbp-canvas')
    const ns = 'http://www.w3.org/2000/svg'
    let svg = canvas.querySelector('svg')
    if (!svg) { svg = doc.createElementNS(ns, 'svg'); canvas.appendChild(svg) }
    for (const card of model.cards || []) {
      const g = doc.createElementNS(ns, 'g')
      g.setAttribute('data-node-id', `${opts.scope}:card-${card.id}`)
      g.setAttribute('tabindex', '0')
      g.setAttribute('data-governed', 'movable')
      svg.appendChild(g)
    }
    boards.set(model, board)
    return board
  }
  const answers = []
  const steps = []
  const player = await mountLiveDeck({
    host, Slatebox, slateJSON: { options: { containerStyle: { backgroundColor: SLATE.background || '#10231c' } }, nodes: [] }, deck: TOUR, reduced, name: SLATE.title,
    onStep: (e) => steps.push(e),
    mode: 'learn',
    learn: { boards: SLATE.boards, attach, onAnswer: async (id, next, change) => { answers.push({ id, change }); return true }, ...learn },
  })
  const boardFor = (id) => boards.get(SLATE.boards.find((b) => b.id === id)?.model)
  const q = (sel) => host.querySelector(sel)
  const key = (k, target = doc.body, init = {}) => target.dispatchEvent(new win.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }))
  const lastView = () => log.filter((e) => e[0] === 'viewbox').at(-1)
  return { dom, win, doc, host, player, slate, log, boards, boardFor, answers, steps, q, key, engineKeys, lastView }
}

// ---- Present mode is unchanged -------------------------------------------------------------------------------------

test('present mode is unchanged: the recorded run equals the one recorded before learn mode existed (motion and reduced)', async () => {
  const baseline = JSON.parse(readFileSync(new URL('./fixtures/present-mode-baseline.json', import.meta.url), 'utf8'))
  const now = { motion: await presentScenario(mountLiveDeck), reduced: await presentScenario(mountLiveDeck, { reduced: true }) }
  assert.deepEqual(now, baseline)
  // and the default is present mode: asking for it by name is the same run
  assert.deepEqual(await presentScenario(mountLiveDeck, { options: { mode: 'present' } }), baseline.motion)
  // what present mode never has: learner controls, a key listener, pan and zoom, an answerable canvas
  assert.equal(baseline.motion.rollInert, true)
  assert.deepEqual(baseline.motion.windowListeners, [])
  assert.ok(!baseline.motion.log.some((e) => e[0] === 'enablePanZoom'))
  assert.ok(!baseline.motion.chrome.some((c) => /learn/.test(c)))
})

// ---- Only the current stop's boards respond ----------------------------------------------------------------------

test('every board on the slate is drawn answering but view-only; only the current stop\'s board takes answers', async () => {
  const s = await stage()
  assert.equal(s.boards.size, SLATE.boards.length, 'every smart component on the slate is a real board')
  for (const board of s.boards.values()) {
    assert.equal(board.opts.answering, true)
    assert.equal(board.opts.readOnly, true)
    assert.equal(board.opts.controls, 'off')
  }
  await s.player.goTo(firstGate, { instant: true })
  const gate = TOUR.steps[firstGate].gate.component
  for (const spec of SLATE.boards) assert.equal(s.boardFor(spec.id).readOnly, spec.id !== gate, `${spec.id} ${spec.id === gate ? 'takes answers' : 'stays view-only'}`)
  // a move on another stop's board is refused, even if one reached it
  const other = SLATE.boards.find((b) => b.id !== gate)
  assert.equal(await s.boardFor(other.id).opts.onChange(other.model, { cardId: 'x', laneId: 'c1' }), false)
  assert.equal(s.answers.length, 0)
  // only the current board's chips are in the tab order
  const current = SLATE.boards.find((b) => b.id === gate)
  for (const g of s.host.querySelectorAll('g[data-node-id]')) {
    const mine = g.getAttribute('data-node-id').startsWith(`${current.scope}:`)
    assert.equal(g.getAttribute('tabindex'), mine ? '0' : '-1', g.getAttribute('data-node-id'))
  }
  // moving on: the board it left goes view-only again, the next stop's (if any) opens
  await s.player.goTo(firstGate + 1, { instant: true })
  assert.equal(s.boardFor(gate).readOnly, true)
  const nextGate = TOUR.steps[firstGate + 1].gate?.component
  for (const spec of SLATE.boards) if (spec.id !== nextGate) assert.equal(s.boardFor(spec.id).readOnly, true)
  // in flight, nothing takes answers
  const flying = s.player.goTo(firstGate)
  assert.ok([...s.boards.values()].every((b) => b.readOnly), 'every board is view-only while the camera moves')
  await flying
  s.player.destroy()
  assert.ok([...s.boards.values()].every((b) => b.destroyed), 'boards are taken off when the presenter closes')
})

test('the very end: Next is Done there and closes the course, by a press only; never a button that does nothing', async () => {
  let closed = 0
  const s = await stage({ learn: { isMet: () => true, onEnd: () => { closed += 1 } } })
  const last = TOUR.steps.length - 1
  const next = s.q('[data-learn-next]')
  await s.player.goTo(last - 1, { instant: true })
  assert.equal(next.textContent, 'Next')
  next.click()
  await wait(5)
  await s.player.goTo(last, { instant: true })
  assert.equal(closed, 0)
  assert.equal(next.textContent, 'Done')
  assert.equal(next.getAttribute('aria-label'), 'Done: close the course')
  assert.equal(next.getAttribute('aria-disabled'), 'false')
  // an arrow key, or the second click of the double click that came here, closes nothing
  s.key('ArrowRight')
  next.dispatchEvent(new s.win.MouseEvent('click', { bubbles: true, cancelable: true, detail: 2 }))
  await wait()
  assert.equal(closed, 0)
  assert.equal(s.player.index(), last)
  next.click()
  assert.equal(closed, 1)
  // back from the end it is Next again
  await s.player.goTo(last - 1, { instant: true })
  assert.equal(next.textContent, 'Next')
  assert.equal(next.hasAttribute('data-learn-end'), false)
  s.player.destroy()
  assert.match(readFileSync(new URL('../web/app/imports/ui/components/learn/CourseSlatePlayer.jsx', import.meta.url), 'utf8'), /onEnd: \(\) => courseRef\.current\.close\(\),/)
})

// ---- Gates ----------------------------------------------------------------------------------------------------------

test('a gate blocks Next and says why; answering opens it; Back is never gated', async () => {
  const s = await stage()
  await s.player.goTo(firstGate, { instant: true })
  const step = TOUR.steps[firstGate]
  const next = s.q('[data-learn-next]')
  assert.equal(next.getAttribute('aria-disabled'), 'true')
  assert.equal(next.tagName, 'BUTTON', 'a real button, still focusable, so pressing it can say why')
  assert.equal(s.player.canNext(), false)
  next.click()
  await wait()
  assert.equal(s.player.index(), firstGate, 'Next did not move')
  assert.equal(s.q('[data-learn-spoken]').textContent, LEARN_WORDS.gate)
  const note = s.q('[data-learn-gate]')
  assert.equal(note.hidden, false)
  assert.equal(note.textContent, 'Answer the question on the slate to continue.')
  assert.equal(next.getAttribute('aria-describedby'), note.id, 'the button is described by the words beside it')
  // no callout on the slate (the owner, 2026-12-05): the board itself pulses, its instruction line drawing the eye
  assert.equal(step.gate.callout, undefined)
  assert.equal(s.log.some((e) => e[0] === 'effect' && e[2] === 'pulse'), false, 'no slate note pulses')
  assert.equal([...s.boards.values()].reduce((n, b) => n + b.pulses, 0), 1, 'the board pulses')
  // the same press again is announced again (the region is cleared first)
  s.key('ArrowRight')
  await wait()
  assert.equal(s.q('[data-learn-spoken]').textContent, LEARN_WORDS.gate)
  // Back is never gated
  await s.player.back()
  assert.equal(s.player.index(), firstGate - 1)
  await s.player.goTo(firstGate, { instant: true })
  // the learner answers on the board: Next opens at once
  const board = s.boardFor(step.gate.component)
  const model = structuredClone(board.model)
  model.cards[0].laneId = model.lanes.find((l) => l.id !== 'tray').id
  assert.equal(await board.opts.onChange(model, { cardId: model.cards[0].id, laneId: model.cards[0].laneId }), true)
  await wait(5)
  assert.equal(s.answers.at(-1).id, step.gate.component)
  assert.equal(next.getAttribute('aria-disabled'), 'false')
  assert.equal(s.q('[data-learn-gate]').hidden, true)
  await s.player.next()
  assert.equal(s.player.index(), firstGate + 1)
  s.player.destroy()
})

test('a graded gate (need: passed) holds until the host says passed, and hints after two missed tries', async () => {
  const s = await stage()
  await s.player.goTo(passedGate, { instant: true })
  const id = TOUR.steps[passedGate].gate.component
  s.player.setGate(id, { answered: true, passed: false, tries: 1 })
  s.player.next()
  await wait()
  assert.equal(s.player.index(), passedGate)
  assert.equal(s.q('[data-learn-spoken]').textContent, LEARN_WORDS.gatePassed)
  s.player.setGate(id, { tries: 2 })
  s.player.next()
  await wait()
  assert.match(s.q('[data-learn-spoken]').textContent, /Hint: /)
  s.player.setGate(id, { passed: true })
  assert.equal(s.player.canNext(), true)
  await s.player.next()
  assert.equal(s.player.index(), passedGate + 1)
  s.player.destroy()
})

test('the host\'s isMet (the learner\'s saved answers) has the last word on a gate', async () => {
  const s = await stage({ learn: { isMet: (step) => step.id === TOUR.steps[firstGate].id } })
  await s.player.goTo(firstGate, { instant: true })
  assert.equal(s.player.canNext(), true)
  assert.equal(s.q('[data-learn-next]').getAttribute('aria-disabled'), 'false')
  s.player.destroy()
})

// ---- No wrap-around, no autoplay -----------------------------------------------------------------------------------

test('no wrap-around: Back on the first stop and Next on the last say so and stay; nothing moves on its own', async () => {
  const s = await stage({ learn: { isMet: () => true } })
  await s.player.goTo(0, { instant: true })
  await s.player.back()
  await wait()
  assert.equal(s.player.index(), 0)
  assert.equal(s.q('[data-learn-spoken]').textContent, LEARN_WORDS.first)
  assert.equal(s.q('[data-learn-back]').getAttribute('aria-disabled'), 'true')
  const last = TOUR.steps.length - 1
  await s.player.goTo(last, { instant: true })
  await s.player.next()
  await wait()
  assert.equal(s.player.index(), last, 'Next on the last stop does not go back to the first')
  assert.equal(s.q('[data-learn-spoken]').textContent, LEARN_WORDS.last)
  assert.equal(s.q('[data-learn-next]').getAttribute('aria-disabled'), 'true')
  // no autoplay: left alone, the presenter stays where it is
  const moves = s.steps.length
  await wait(400)
  assert.equal(s.steps.length, moves)
  assert.equal(s.player.index(), last)
  // and none is written: no interval and no timer that moves the camera
  const source = read('imports/ui/components/presentations/learnMode.mjs') + read('imports/ui/components/presentations/livePresenter.mjs')
  assert.doesNotMatch(source, /setInterval|autoplay\s*[:=]\s*true|\(index \+ 1\) % /)
  s.player.destroy()
})

// ---- Explore --------------------------------------------------------------------------------------------------------

test('explore: a pan or zoom pauses the path and shows "Back to stop n", which flies back to the stop', async () => {
  const explored = []
  const s = await stage({ learn: { isMet: () => true, onExplore: (e) => explored.push(e) } })
  assert.ok(s.log.some((e) => e[0] === 'enablePanZoom'), 'learn mode turns pan and zoom on')
  assert.ok(!s.q('.sbp-roll').inert && !s.q('.sbp-roll').hasAttribute('inert'), 'the canvas takes the learner\'s input')
  await s.player.goTo(exploreStop, { instant: true })
  const landed = s.lastView()
  const pill = s.q('[data-learn-resume]')
  assert.equal(pill.hidden, true)
  // the explore box holds the view (camera.bounds): the stop's room, grown to what the stop shows
  const limits = s.slate.camera.bounds()
  const room = TOUR.steps[exploreStop].explore.box
  assert.ok(limits && limits.x <= room.x && limits.y <= room.y && limits.x + limits.width >= room.x + room.width, 'the room is inside the bounds')
  // the learner zooms (the wheel)
  s.q('.sbp-host').dispatchEvent(new s.win.WheelEvent('wheel', { deltaY: -120, bubbles: true }))
  s.slate.canvas.viewbox(landed[1] + 40, landed[2] + 30, landed[3] / 2, landed[4] / 2)
  assert.equal(s.player.paused(), true)
  assert.equal(pill.hidden, false)
  assert.equal(pill.textContent, `Back to stop ${exploreStop + 1}`)
  assert.equal(pill.tagName, 'BUTTON')
  await wait(30)
  assert.match(s.q('[data-learn-spoken]').textContent, new RegExp(`Exploring\\. Press Escape, or choose Back to stop ${exploreStop + 1}`))
  await wait(500)
  assert.equal(explored.length, 1, 'the host hears the pause once the gesture settles (to keep the view for resume)')
  assert.equal(explored[0].index, exploreStop)
  assert.ok(explored[0].view.width > 0)
  // the pill flies back to the stop
  pill.click()
  await wait(5)
  assert.equal(s.player.paused(), false)
  assert.equal(pill.hidden, true)
  assert.deepEqual(s.lastView(), landed, 'back on the stop\'s own framing')
  assert.equal(s.player.index(), exploreStop)
  // a drag on the canvas pauses too; a drag that starts on a movable chip is an answer, not a pan
  const root = s.q('.sbp-host')
  const chip = s.host.querySelector('g[data-governed="movable"]')
  const pe = (type, x, y, target = root, extra = {}) => target.dispatchEvent(new s.win.MouseEvent(type, { clientX: x, clientY: y, bubbles: true, ...extra }))
  for (const [type, x] of [['pointerdown', 100], ['pointermove', 160], ['pointerup', 160]]) pe(type, x, 100, chip)
  assert.equal(s.player.paused(), false, 'dragging a chip is not exploring')
  for (const [type, x] of [['pointerdown', 100], ['pointermove', 160], ['pointerup', 160]]) pe(type, x, 100)
  assert.equal(s.player.paused(), true)
  // Escape goes back to the stop; Back while paused does too (it never skips a stop)
  s.key('Escape')
  await wait(5)
  assert.equal(s.player.paused(), false)
  for (const [type, x] of [['pointerdown', 100], ['pointermove', 160], ['pointerup', 160]]) pe(type, x, 100)
  await s.player.back()
  assert.equal(s.player.index(), exploreStop)
  assert.equal(s.player.paused(), false)
  // Next from a pause goes on along the path
  for (const [type, x] of [['pointerdown', 100], ['pointermove', 160], ['pointerup', 160]]) pe(type, x, 100)
  await s.player.next()
  assert.equal(s.player.index(), exploreStop + 1)
  assert.equal(s.slate.camera.bounds(), null, 'a stop without an explore box lets the view go anywhere')
  s.player.destroy()
})

test('resume a saved explore view: look(view) cuts there, with no "Back to stop n" pill until the learner explores this visit', async () => {
  const s = await stage({ learn: { isMet: () => true } })
  await s.player.goTo(exploreStop, { instant: true })
  await s.player.look({ x: 13000, y: 500, width: 600, height: 375 })
  // a view put back on load (a reload, another device) is not a pause of this visit: no stale pill
  assert.equal(s.player.paused(), false)
  assert.equal(s.q('[data-learn-resume]').hidden, true)
  assert.equal(s.q('[data-learn-matte]').hidden, true, 'the matte frames a stop, not a view put back')
  // the learner's own pan here does pause, and only then the pill offers the stop
  s.q('.sbp-host').dispatchEvent(new s.win.WheelEvent('wheel', { deltaY: -120, bubbles: true }))
  assert.equal(s.player.paused(), true)
  assert.equal(s.q('[data-learn-resume]').hidden, false)
  assert.equal(s.q('[data-learn-resume]').textContent, `Back to stop ${exploreStop + 1}`)
  const shown = visibleBox(s.slate.canvas.viewbox(), { w: 1440, h: 900 }, Math.ceil(Math.hypot(1440, 900)) + 4)
  assert.ok(Math.abs(shown.x + shown.width / 2 - 13300) < 1 && Math.abs(shown.y + shown.height / 2 - 687.5) < 1)
  s.player.destroy()
})

// ---- Keyboard, touch, screen reader, reduced motion -------------------------------------------------------------------

test('keyboard: the arrows and Page keys walk the path before the engine sees them; fields, dialogs and chips keep theirs', async () => {
  const s = await stage({ learn: { isMet: () => true } })
  await s.player.goTo(2, { instant: true })
  s.key('ArrowRight')
  await wait(5)
  assert.equal(s.player.index(), 3)
  s.key('PageDown')
  await wait(5)
  assert.equal(s.player.index(), 4)
  s.key('ArrowLeft')
  await wait(5)
  assert.equal(s.player.index(), 3)
  s.key('PageUp')
  await wait(5)
  assert.equal(s.player.index(), 2)
  s.key(' ')
  await wait(5)
  assert.equal(s.player.index(), 3)
  assert.deepEqual(s.engineKeys, [], 'the engine\'s own arrow-key navigation never saw a key the presenter took')
  // typing in a field (a reflection), a key in a dialog, a modifier: not the presenter's
  s.key('ArrowRight', s.doc.getElementById('field'))
  s.key('ArrowRight', s.doc.getElementById('in-dialog'))
  s.key('ArrowRight', s.doc.body, { metaKey: true })
  // a chip the learner is moving by keyboard keeps its arrows
  s.key('ArrowRight', s.host.querySelector('g[data-governed="movable"]'))
  await wait(5)
  assert.equal(s.player.index(), 3)
  assert.equal(s.engineKeys.length, 4)
  // Space on a button presses the button (never twice)
  assert.equal(keyAction({ key: ' ', target: s.q('[data-learn-back]') }, {}), null)
  s.player.destroy()
  // after closing, no key is taken
  s.key('ArrowRight')
  assert.equal(s.engineKeys.at(-1), 'ArrowRight')
})

test('a touch tap on the canvas: the right third goes on, the left third goes back; a board or link keeps its tap, a locked art note does not', async () => {
  const s = await stage({ learn: { isMet: () => true } })
  await s.player.goTo(3, { instant: true })
  const root = s.q('.sbp-host')
  const tap = (x, target = root) => {
    target.dispatchEvent(new s.win.MouseEvent('pointerdown', { clientX: x, clientY: 400, bubbles: true }))
    const up = new s.win.MouseEvent('pointerup', { clientX: x, clientY: 400, bubbles: true })
    Object.defineProperty(up, 'pointerType', { value: 'touch' })
    target.dispatchEvent(up)
  }
  tap(1300)
  await wait(5)
  assert.equal(s.player.index(), 4)
  tap(100)
  await wait(5)
  assert.equal(s.player.index(), 3)
  tap(720)
  tap(1300, s.host.querySelector('g[data-node-id]'))
  await wait(5)
  assert.equal(s.player.index(), 3, 'a tap on a smart component\'s chip answers the board, never moves on')
  // A course slate is art baked in as notes: the era frames cover the whole stage, so a tap almost always lands on a
  // locked note. That is still the canvas: the tap zones must work there (they never fired on the real course).
  const ns = 'http://www.w3.org/2000/svg'
  const svg = s.host.querySelector('.sbp-canvas svg')
  const art = s.doc.createElementNS(ns, 'g')
  art.setAttribute('data-node-id', 'ch-era-1__frame-10')
  svg.appendChild(art)
  tap(1300, art)
  await wait(5)
  assert.equal(s.player.index(), 4, 'a tap on a locked art note in the right third goes on')
  tap(100, art)
  await wait(5)
  assert.equal(s.player.index(), 3, 'a tap on a locked art note in the left third goes back')
  // A link on a note (a source card's badge) keeps its tap.
  const badge = s.doc.createElementNS(ns, 'g')
  badge.setAttribute('role', 'link')
  art.appendChild(badge)
  tap(1300, badge)
  await wait(5)
  assert.equal(s.player.index(), 3, 'a tap on a note\'s link opens the link, never moves on')
  // The player's own chrome is not the slate: a wheel over Next never pauses the path.
  s.q('[data-learn-next]').dispatchEvent(new s.win.WheelEvent('wheel', { deltaY: 40, bubbles: true }))
  await wait(5)
  assert.equal(s.player.paused(), false, 'a wheel over the controls is not exploring')
  s.player.destroy()
})

// Fun P2-3 (2026-12-14, the course half): neither player swiped on a phone. On a stop with no board, a swipe across the
// stage by touch is Next (to the left) or Back (to the right); its own pan never leaves the path paused. A swipe from a
// board, on a stop that has one, on a stop the learner explores, or with two fingers, is not.
test('a touch swipe on a stop with no board moves on or back; never on a board, an explore stop or a pinch', async () => {
  const s = await stage({ learn: { isMet: () => true } })
  const plain = (i) => i >= 0 && i < TOUR.steps.length - 1 && !stopBoards(TOUR.steps[i]).length && !TOUR.steps[i].explore
  const at = TOUR.steps.findIndex((step, i) => i > 0 && plain(i) && plain(i + 1) && plain(i - 1))
  assert.ok(at > 0, 'three board-less stops in a row')
  await s.player.goTo(at, { instant: true })
  const root = s.q('.sbp-host')
  let id = 0
  const pointer = (type, x, y, pid, target) => {
    const event = new s.win.MouseEvent(type, { clientX: x, clientY: y, bubbles: true })
    Object.defineProperty(event, 'pointerType', { value: 'touch' })
    Object.defineProperty(event, 'pointerId', { value: pid })
    target.dispatchEvent(event)
  }
  const swipe = (dx, dy = 0, target = root) => {
    const pid = ++id
    pointer('pointerdown', 700, 400, pid, target)
    pointer('pointermove', 700 + dx / 2, 400 + dy / 2, pid, target)
    pointer('pointerup', 700 + dx, 400 + dy, pid, target)
  }
  swipe(-120)
  await wait(5)
  assert.equal(s.player.index(), at + 1, 'a swipe to the left is Next')
  assert.equal(s.player.paused(), false, 'its own pan never leaves the path paused')
  swipe(120)
  await wait(5)
  assert.equal(s.player.index(), at, 'a swipe to the right is Back (not a resume of its own pause)')
  assert.equal(s.player.paused(), false)
  // too short, or too steep: a pan that explores, not a swipe
  swipe(-50)
  await wait(5)
  assert.equal(s.player.index(), at)
  swipe(-120, 60)
  await wait(5)
  assert.equal(s.player.index(), at)
  assert.equal(s.player.paused(), true, 'a steep drag still explores')
  await s.player.goTo(at, { instant: true })
  // two fingers (a pinch) never step
  pointer('pointerdown', 700, 400, 91, root)
  pointer('pointerdown', 900, 400, 92, root)
  pointer('pointermove', 560, 400, 91, root)
  pointer('pointerup', 560, 400, 92, root)
  pointer('pointerup', 560, 400, 91, root)
  await wait(5)
  assert.equal(s.player.index(), at, 'a pinch zooms, never steps')
  // a stop with a board: the board's own drags, never a swipe
  await s.player.goTo(firstGate, { instant: true })
  swipe(-120)
  await wait(5)
  assert.equal(s.player.index(), firstGate, 'a swipe on a stop with a board does not advance')
  // a stop the learner explores by panning
  const explore = TOUR.steps.findIndex((step) => step.explore && !stopBoards(step).length)
  if (explore >= 0) {
    await s.player.goTo(explore, { instant: true })
    swipe(-120)
    await wait(5)
    assert.equal(s.player.index(), explore, 'a swipe in a room the learner explores pans it')
  }
  s.player.destroy()
})

test('courseSwipe: a stop with no board, 60 px across and under 40 up or down, never held, explored or pinched', () => {
  const plain = { id: 'x', kind: 'exhibit' }
  const from = { x: 500, y: 400 }
  assert.equal(courseSwipe(from, { x: 400, y: 410 }, plain), 'next')
  assert.equal(courseSwipe(from, { x: 600, y: 390 }, plain), 'back')
  assert.equal(courseSwipe(from, { x: 450, y: 400 }, plain), null)
  assert.equal(courseSwipe(from, { x: 400, y: 450 }, plain), null)
  assert.equal(courseSwipe({ ...from, held: true }, { x: 400, y: 400 }, plain), null)
  assert.equal(courseSwipe({ ...from, chip: true }, { x: 400, y: 400 }, plain), null)
  assert.equal(courseSwipe({ ...from, multi: true }, { x: 400, y: 400 }, plain), null)
  assert.equal(courseSwipe(from, { x: 400, y: 400 }, { ...plain, explore: { box: {} } }), null)
  assert.equal(courseSwipe(from, { x: 400, y: 400 }, { ...plain, boards: ['b1'] }), null)
  assert.equal(courseSwipe(from, { x: 400, y: 400 }, { ...plain, gate: { component: 'b1', soft: true } }), null)
  assert.equal(courseSwipe(null, { x: 400, y: 400 }, plain), null)
})

test('screen reader: each stop is said with its place and title; a gated stop says its question; controls are labelled buttons', async () => {
  const s = await stage()
  await s.player.goTo(1, { instant: true })
  await wait()
  const step = TOUR.steps[1]
  assert.equal(s.q('[data-learn-spoken]').textContent, `Stop 2 of ${TOUR.steps.length}: ${step.title}.`)
  assert.equal(s.q('[data-learn-spoken]').getAttribute('aria-live'), 'polite')
  await s.player.goTo(firstGate, { instant: true })
  await wait()
  assert.equal(s.q('[data-learn-spoken]').textContent, `Stop ${firstGate + 1} of ${TOUR.steps.length}: ${TOUR.steps[firstGate].title}. ${LEARN_WORDS.gate}`)
  const controls = s.q('[data-learn-controls]')
  assert.equal(controls.getAttribute('role'), 'group')
  assert.equal(controls.getAttribute('aria-label'), 'Course steps')
  assert.equal(s.q('[data-learn-back]').textContent, 'Back')
  assert.match(s.q('[data-learn-next]').getAttribute('aria-label'), /^Next: Answer the question on the slate to continue\.$/)
  assert.equal(s.q('[data-learn-where]').getAttribute('aria-hidden'), 'true', 'the counter is said in the stop\'s words, not twice')
  // the canvas behind is not said note by note: only the current board is in the tab order
  assert.ok([...s.host.querySelectorAll('g[data-node-id][tabindex="0"]')].every((g) => g.getAttribute('data-node-id').startsWith(SLATE.boards.find((b) => b.id === TOUR.steps[firstGate].gate.component).scope + ':')))
  s.player.destroy()
})

test('reduced motion: every move is a cut, a held gate says why without a pulse, the pill comes in without motion', async () => {
  const s = await stage({ reduced: true })
  assert.equal(s.player.reduced, true)
  assert.match(s.q('.sbp-host').className, /sbp-reduced/)
  await s.player.goTo(firstGate - 1, { instant: true })
  const before = s.log.filter((e) => e[0] === 'viewbox').length
  await s.player.next()
  assert.equal(s.log.filter((e) => e[0] === 'viewbox').length, before + 1, 'one cut, no flight frames')
  s.player.next()
  await wait()
  assert.equal(s.q('[data-learn-spoken]').textContent, LEARN_WORDS.gate)
  assert.ok(!s.log.some((e) => e[0] === 'effect'), 'nothing pulses under reduced motion')
  assert.equal([...s.boards.values()].reduce((n, b) => n + b.pulses, 0), 0)
  const css = s.doc.getElementById('sbp-css').textContent
  assert.match(css, /\.sbp-reduced \.sbp-learn-resume\{animation:none\}/)
  assert.match(css, /\.sbp-reduced \.sbp-learn-controls button\{transition:none\}/)
  s.player.destroy()
})

test('the course bar\'s height keeps each stop below it, and learn mode flies level (a learner pans a level slate)', async () => {
  const s = await stage({ learn: { isMet: () => true } })
  await s.player.goTo(1, { instant: true })
  const plain = s.slate.camera.current()
  s.player.setTop(140)
  const under = s.slate.camera.current()
  assert.ok(under.dy > plain.dy, 'framed lower, under the bar')
  assert.equal(under.roll, 0)
  s.player.destroy()
})

test('each stop frames only itself: the matte clears its own box and keeps the next stop under the era\'s ground', async () => {
  const s = await stage({ learn: { isMet: () => true } })
  s.player.setTop(110)
  const matte = s.q('[data-learn-matte]')
  let checked = 0
  for (let i = 0; i < TOUR.steps.length - 1; i += 1) {
    const a = TOUR.steps[i].box
    const b = TOUR.steps[i + 1].box
    const apart = a.y + a.height <= b.y || b.y + b.height <= a.y || a.x + a.width <= b.x || b.x + b.width <= a.x
    if (!apart) continue
    await s.player.goTo(i, { instant: true })
    assert.equal(matte.hidden, false, `stop ${i + 1} is matted`)
    const shown = visibleBox(s.slate.canvas.viewbox(), { w: 1440, h: 900 }, Math.ceil(Math.hypot(1440, 900)) + 4)
    const k = 1440 / shown.width
    const clear = { left: parseFloat(matte.style.left), top: parseFloat(matte.style.top), width: parseFloat(matte.style.width), height: parseFloat(matte.style.height) }
    const nb = { left: (b.x - shown.x) * k, top: (b.y - shown.y) * k, right: (b.x + b.width - shown.x) * k, bottom: (b.y + b.height - shown.y) * k }
    const overlaps = nb.left < clear.left + clear.width && nb.right > clear.left && nb.top < clear.top + clear.height && nb.bottom > clear.top
    assert.equal(overlaps, false, `stop ${i + 1} (${TOUR.steps[i].id}) shows none of stop ${i + 2} (${TOUR.steps[i + 1].id}) in its frame`)
    checked += 1
  }
  assert.ok(checked > 10, 'stacked neighbours were checked')
  // exploring lifts the matte; the stop's own framing brings it back
  s.q('.sbp-host').dispatchEvent(new s.win.WheelEvent('wheel', { deltaY: -120, bubbles: true }))
  assert.equal(matte.hidden, true)
  s.key('Escape')
  await wait(5)
  assert.equal(matte.hidden, false)
  s.player.destroy()
})

test('the matte hides neighbors, never dims them: opaque era ground, on a deep link, clear of every other stop', async () => {
  // the matte's paint: the era's ground at full strength (no color-mix, no transparency, no opacity)
  const css = read('imports/ui/components/presentations/livePresenter.mjs')
  const rule = css.match(/\.sbp-learn-matte\{[^}]*\}/g).find((r) => r.includes('box-shadow'))
  assert.ok(rule, 'the matte rule')
  assert.match(rule, /box-shadow:0 0 0 200vmax var\(--sbp-learn-matte,#[0-9a-f]{6}\)\}/, 'opaque era ground')
  assert.doesNotMatch(rule, /color-mix|transparent|opacity|rgba/, 'a neighbor is hidden, not shaded')
  for (const size of [{ w: 1440, h: 900 }, { w: 1280, h: 720 }, { w: 1024, h: 1366 }]) {
    const side = Math.ceil(Math.hypot(size.w, size.h)) + 4
    const boxes = TOUR.steps.map((step) => step.box).filter(Boolean)
    let checked = 0
    for (let i = 0; i < TOUR.steps.length; i += 1) {
      const a = TOUR.steps[i].box
      if (!a) continue
      // a deep link (?step=): a fresh player whose first move is an instant cut to this stop
      const s = await stage({ learn: { isMet: () => true }, size })
      s.player.setTop(110)
      await s.player.goTo(i, { instant: true })
      const matte = s.q('[data-learn-matte]')
      assert.equal(matte.hidden, false, `deep link to stop ${i + 1} is matted (${size.w}x${size.h})`)
      const shown = visibleBox(s.slate.canvas.viewbox(), size, side)
      const k = size.w / shown.width
      const clear = { left: parseFloat(matte.style.left), top: parseFloat(matte.style.top), width: parseFloat(matte.style.width), height: parseFloat(matte.style.height) }
      // the stop itself stays inside its frame (to the rounding pixel, where the stage allows)
      const own = { left: (a.x - shown.x) * k, top: (a.y - shown.y) * k, right: (a.x + a.width - shown.x) * k, bottom: (a.y + a.height - shown.y) * k }
      assert.ok(clear.left <= Math.max(0, own.left) + 1 && clear.top <= Math.max(0, own.top) + 1, `stop ${i + 1} starts inside its frame`)
      assert.ok(clear.left + clear.width >= Math.min(size.w, own.right) - 1 && clear.top + clear.height >= Math.min(size.h, own.bottom) - 1, `stop ${i + 1} ends inside its frame`)
      for (const b of boxes) {
        if (b === a) continue
        const apart = a.y + a.height <= b.y || b.y + b.height <= a.y || a.x + a.width <= b.x || b.x + b.width <= a.x
        if (!apart) continue
        const nb = { left: (b.x - shown.x) * k, top: (b.y - shown.y) * k, right: (b.x + b.width - shown.x) * k, bottom: (b.y + b.height - shown.y) * k }
        const overlaps = nb.left < clear.left + clear.width - 0.5 && nb.right > clear.left + 0.5 && nb.top < clear.top + clear.height - 0.5 && nb.bottom > clear.top + 0.5
        assert.equal(overlaps, false, `stop ${i + 1} (${TOUR.steps[i].id}) frames none of another stop at ${size.w}x${size.h}`)
        checked += 1
      }
      s.player.destroy()
    }
    assert.ok(checked > 100, `neighbors were checked at ${size.w}x${size.h}`)
  }
})

// ---- the pure part ----------------------------------------------------------------------------------------------------

test('learnMode: matteRect frames the stop\'s box on screen, padded and kept on the stage', () => {
  const shown = { x: 0, y: 0, width: 1440, height: 900 }
  assert.deepEqual(matteRect({ x: 100, y: 200, width: 400, height: 100 }, shown, { w: 1440, h: 900 }), { left: 84, top: 184, width: 432, height: 132 })
  assert.deepEqual(matteRect({ x: 0, y: 0, width: 400, height: 100 }, { ...shown, width: 720, height: 450 }, { w: 1440, h: 900 }, 0), { left: 0, top: 0, width: 800, height: 200 }, 'scaled to the screen')
  assert.deepEqual(matteRect({ x: -50, y: -50, width: 5000, height: 5000 }, shown, { w: 1440, h: 900 }), { left: 0, top: 0, width: 1440, height: 900 }, 'never past the stage')
  assert.equal(matteRect({ x: 5000, y: 0, width: 10, height: 10 }, shown, { w: 1440, h: 900 }), null, 'off screen')
  assert.equal(matteRect(null, shown, { w: 1440, h: 900 }), null)
  // the pad never reaches a neighbor: half the gap to the nearest stop apart from this one; a box around it is no neighbor
  const stop = { x: 100, y: 200, width: 400, height: 100 }
  const below = { x: 100, y: 310, width: 400, height: 100 }
  const room = { x: 0, y: 0, width: 1440, height: 900 }
  assert.deepEqual(matteRect(stop, shown, { w: 1440, h: 900 }, 16, [stop, below, room]), { left: 95, top: 195, width: 410, height: 110 }, 'a stop 10 below: 5px of pad')
  assert.deepEqual(matteRect(stop, shown, { w: 1440, h: 900 }, 16, [stop, room]), { left: 84, top: 184, width: 432, height: 132 }, 'no neighbor: the full pad')
})

test('learnMode: moves, gates, words, keys and boxes', () => {
  assert.deepEqual(nextMove({ index: 0, count: 3, open: true }), { kind: 'go', to: 1 })
  assert.deepEqual(nextMove({ index: 2, count: 3, open: true }), { kind: 'blocked', why: 'last' })
  assert.deepEqual(nextMove({ index: 1, count: 3, open: false }), { kind: 'blocked', why: 'gate' })
  assert.deepEqual(backMove({ index: 0, paused: false }), { kind: 'blocked', why: 'first' })
  assert.deepEqual(backMove({ index: 2, paused: false }), { kind: 'go', to: 1 })
  assert.deepEqual(backMove({ index: 2, paused: true }), { kind: 'resume' })
  const gated = { title: 'Poll', gate: { component: 'q__board', need: 'answered', callout: 'q__callout' } }
  assert.deepEqual(stopBoards(gated), ['q__board'])
  assert.deepEqual(stopBoards({ boards: ['a', 'a', 'b'] }), ['a', 'b'])
  assert.equal(gateOpen(gated, 0), false)
  assert.equal(gateOpen(gated, 0, { state: new Map([['q__board', { answered: true }]]) }), true)
  assert.equal(gateOpen({ gate: { component: 'x', need: 'passed' } }, 0, { state: new Map([['x', { answered: true }]]) }), false)
  assert.equal(gateOpen({ title: 'no gate' }, 0), true)
  assert.equal(gateWords(gated), LEARN_WORDS.gate)
  assert.equal(stopWords(gated, 4, 10, { open: false }), 'Stop 5 of 10: Poll. Answer the question on the slate to continue.')
  assert.equal(stopWords({ title: 'Map' }, 0, 2, { paused: true }), 'Stop 1 of 2: Map. Exploring. Press Escape, or choose Back to stop 1, to return.')
  assert.equal(keyAction({ key: 'Escape', target: {} }, { paused: false }), null)
  assert.equal(keyAction({ key: 'Escape', target: {} }, { paused: true }), 'resume')
  assert.equal(keyAction({ key: 'ArrowDown', target: {} }), null)
  assert.equal(tapSide(900, 1000), 'next')
  assert.equal(tapSide(100, 1000), 'back')
  assert.equal(tapSide(500, 1000), null)
  assert.deepEqual(visibleBox({ x: 0, y: 0, width: 200, height: 200 }, { w: 100, h: 50 }, 200), { x: 50, y: 75, width: 100, height: 50 })
  assert.deepEqual(exploreLimits({ x: 0, y: 0, width: 10, height: 10 }, { x: -5, y: 2, width: 4, height: 4 }), { x: -5, y: 0, width: 15, height: 10 })
  assert.equal(exploreLimits(null, { x: 0, y: 0, width: 1, height: 1 }), null)
  // US spelling, "agent" never "AI", in every word the learner sees
  for (const value of Object.values(LEARN_WORDS)) {
    const text = typeof value === 'function' ? value(3, 9) : value
    assert.doesNotMatch(text, /\bAI\b|colour|behaviour|centre/)
  }
})

test('no new engine call: learn mode uses the camera, the slate\'s effect and the board\'s own API only (dual-engine rule)', () => {
  const source = read('imports/ui/components/presentations/livePresenter.mjs') + read('imports/ui/components/presentations/learnMode.mjs')
  assert.doesNotMatch(source, /slateEngine\.call/)
})
