// Course camera journeys (owner, 2026-12-05: "before we go to the video right away, seems like there is more to pan and
// zoom around on these slides? that should be of course up to the slatebox agent when creating the course too"). A
// course with `camera: 2` is a guided journey across its one slate: the compiler draws the course map (plaques, a mark
// per moment on one spine, threads), a rail of moments per era and a paper specimen per moment, names those regions,
// and plans beats on the tour (course-journey.mjs); the presenter plays one beat per press (livePresenter.mjs, learn
// mode); the bar fills by beats and the place is saved with its beat (course-bar.mjs, course-resume.mjs); the quality
// gate measures the compiled tour (course-quality.mjs journeyItems); the course builder's agent may write journeys.
// Run: node --test scripts/learn-camera-journeys.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import { Camera } from 'slateboxjs'
import 'slateboxjs/workshops/behaviour'
import { compileCourse, forClient, COURSE_BUDGET, CAMERA_COMPILE_VERSION, COMPILE_VERSION } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { LIBRARY_COURSES, WALKED_LIBRARY_VERSIONS } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { validateScript, scriptFromCourse } from '../web/app/imports/api/common/learn/course-script.mjs'
import { JOURNEY_LIMITS, JOURNEY_PRESETS, beatIndex, beatsOf, cleanBeats, journeyPromptText, playedBeats, restIndex } from '../web/app/imports/api/common/learn/course-journey.mjs'
import { holdsMiddle } from '../web/app/imports/api/common/learn/course-regions.mjs'
import { layOnPhone, phoneStep, phoneTour } from '../web/app/imports/api/common/learn/course-phone-play.mjs'
import { readFileSync } from 'node:fs'
import { journeyItems, courseQuality } from '../web/app/imports/api/common/learn/course-quality.mjs'
import { backMove, keyAction, nextHeld, nextMove, skipBackMove, skipChip, skipMove, stopBoards, stopBox } from '../web/app/imports/ui/components/presentations/learnMode.mjs'
import { mountLiveDeck } from '../web/app/imports/ui/components/presentations/livePresenter.mjs'
import { courseBarModel, courseSaver, startState } from '../web/app/imports/api/common/learn/course-bar.mjs'
import { cleanBeat, mergePlace } from '../web/app/imports/api/common/learn/course-resume.mjs'
import { sanitizeBakedDeck } from '../web/app/server/methods/presentationDeck.mjs'
import { courseTourDeck } from '../web/app/server/learn/course-publish.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { validate } from '../web/app/server/actions/schema.mjs'
import { journeyOf, partSteps, scriptFrom } from '../web/app/server/learn/public-builder.mjs'

const entry = (slug) => LIBRARY_COURSES.find((e) => e.slug === slug)
const compile = (e, opts = {}) => compileCourse(e.script || scriptFromCourse(e), { path: e.steps, ...opts })
const AI = entry('ai-2010-2026')
const SEC = entry('security-awareness')
const AI_C = compile(AI)
const SEC_C = compile(SEC)
const stop = (c, id) => c.tour.steps.find((s) => s.id === id)
const regionsOf = (c) => new Map(c.slates[0].regions.map((r) => [r.id, r]))
const wait = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms))

// ---- the slate: something worth panning to ------------------------------------------------------------------------

test('a course with camera: 2 compiles as a journey: regions, the course map, rails, specimens, and beats on the tour', () => {
  for (const c of [AI_C, SEC_C]) {
    assert.equal(c.v, CAMERA_COMPILE_VERSION)
    const R = regionsOf(c)
    assert.ok(R.get('course') && R.get('spine'), 'the whole course and its spine are regions')
    for (const s of c.tour.steps.filter((t) => t.kind === 'exhibit')) {
      assert.ok(R.get(`moment:${s.id}`), `${s.id}: its room`)
      assert.ok(R.get(`mark:${s.id}`), `${s.id}: its mark on the spine`)
      const spec = R.get(`specimen:${s.id}`)
      assert.ok(spec && holdsMiddle(R.get(`moment:${s.id}`).box, spec.box), `${s.id}: its paper's specimen, inside its room`)
    }
    // the slate stays within what one engine instance plays (and the applier's 1000 notes)
    for (const row of c.stats.slates) for (const [limit, max] of Object.entries(COURSE_BUDGET)) assert.ok(row[limit] <= max, `${row.key} ${limit}: ${row[limit]} of ${max}`)
    assert.ok(c.stats.slates[0].notes < 1000)
    assert.ok(c.tour.steps.some((s) => s.beats), 'stops carry beats')
  }
})

test('a version published before camera journeys compiles exactly as before: no regions, no beats, compile version 1', () => {
  for (const walked of Object.values(WALKED_LIBRARY_VERSIONS)) {
    const c = compile(walked, { callouts: true }) // as the server compiles them (course-pack.mjs)
    assert.equal(c.v, COMPILE_VERSION)
    assert.ok(c.slates.every((s) => s.regions === undefined))
    assert.ok(c.tour.steps.every((s) => s.beats === undefined))
  }
  const { camera: _c, ...classic } = AI.script
  const c = compileCourse(classic, { path: AI.steps })
  // (a lesson too long for one screen has further pages; it is no journey: nothing but its rest and those)
  assert.ok(c.tour.steps.every((s) => !s.beats || s.beats.every((b) => b.rest || b.page)) && c.slates.every((s) => s.regions === undefined))
  assert.ok(c.tour.steps.every((s) => !s.beats || s.kind === 'exhibit'))
})

test('each era reads as a timeline: its pins in date order along its rail, a mark per moment in date order on the spine', () => {
  const R = regionsOf(AI_C)
  const whenOf = new Map(AI.script.steps.filter((s) => s.kind === 'exhibit').map((s) => [s.id, s.when]))
  for (const rail of [...R.values()].filter((r) => r.kind === 'rail')) {
    const pins = [...R.values()].filter((r) => r.kind === 'pin' && r.era === rail.era).sort((a, b) => a.box.x - b.box.x)
    assert.ok(pins.length >= 2)
    const years = pins.map((p) => String(whenOf.get(p.of)))
    assert.deepEqual(years, [...years].sort(), `${rail.id}: in date order`)
    for (const p of pins) assert.ok(holdsMiddle(rail.box, p.box), `${p.id} on its rail`)
  }
  const marks = [...R.values()].filter((r) => r.kind === 'mark').sort((a, b) => a.box.x - b.box.x).map((m) => String(whenOf.get(m.of)))
  assert.deepEqual(marks, [...marks].sort(), 'the spine runs from 2010 to 2026')
  // threads: every buildsOn between two marks
  const threads = [...R.values()].filter((r) => r.kind === 'thread')
  assert.ok(threads.length >= 6, `${threads.length} threads`)
  assert.ok(R.get('thread:x-gpt1-bert>x-transformer'))
})

// ---- beats -----------------------------------------------------------------------------------------------------------

test('beat planning: one rest per stop, at most 3 moves before it and 2 after, unique ids, each move with a reason', () => {
  for (const c of [AI_C, SEC_C]) {
    for (const s of c.tour.steps) {
      const beats = beatsOf(s)
      assert.equal(beats.filter((b) => b.rest).length, 1, `${s.id}: one rest`)
      assert.ok(restIndex(beats) <= JOURNEY_LIMITS.before, s.id)
      // (a long lesson's further pages are its rest going on, not moves of its journey)
      assert.ok(beats.filter((b) => !b.page).length - restIndex(beats) - 1 <= JOURNEY_LIMITS.after, s.id)
      assert.equal(new Set(beats.map((b) => b.id)).size, beats.length, s.id)
      for (const b of beats) assert.ok(['context', 'compare', 'follow', 'detail', 'connect', 'arrive'].includes(b.reason), `${s.id}.${b.id}`)
      // the rest is today's framing
      assert.deepEqual(beats[restIndex(beats)].box, s.box)
    }
  }
})

test('the storyboard: the course map first, the question on the road, the era entered over the spine, a moment walked to and its paper pushed into', () => {
  const R = regionsOf(AI_C)
  // the course opens on its cover, then pulls back over the whole map
  const overview = stop(AI_C, '~overview').beats
  assert.deepEqual(overview.map((b) => [b.id, b.move, Boolean(b.rest)]), [['rest', 'overview', true], ['overview', 'overview', false]])
  assert.deepEqual(overview[1].box, R.get('course').box)
  // the screenshot's question: framed first with the road ahead (era 1's plaque, the spine), then pushed into
  const spectrum = stop(AI_C, 'q-start-spectrum').beats
  assert.equal(spectrum[0].reason, 'context')
  assert.ok(holdsMiddle(spectrum[0].box, R.get('plaque:era-1').box) && holdsMiddle(spectrum[0].box, stop(AI_C, 'q-start-spectrum').box))
  assert.equal(spectrum[1].rest && spectrum[1].move, 'push')
  // each era after the first: out over the spine (its plaque in view), then in to its frame, one press
  const era2 = stop(AI_C, 'ch-era-2~frame').beats
  assert.equal(era2.length, 1)
  assert.ok(era2[0].through && holdsMiddle(era2[0].through, R.get('plaque:era-2').box))
  // a moment: walked to along its era's rail, then its room, then a push into its paper
  const watson = stop(AI_C, 'x-watson').beats
  assert.deepEqual(watson.map((b) => b.id), ['walk', 'rest', 'inspect'])
  assert.equal(watson[0].move, 'pan')
  assert.equal(watson[0].path.length, 1)
  assert.ok(holdsMiddle(watson[0].box, R.get('pin:x-watson').box) && holdsMiddle(watson[0].path[0], R.get('pin:x-deepmind').box), 'from the last moment\'s pin to this one\'s')
  // the walk lights the timeline up to this moment and leaves the moments ahead dim (review 2026-12-05: the whole rail
  // lit read as the same frame at every moment, nothing said where the course now stands)
  const lit = (beat, id) => beat.focus.some((f) => holdsMiddle(f, R.get(id).box))
  for (const [id, before, ahead] of [['x-watson', 'x-deepmind', 'x-alexnet'], ['x-gans', 'x-alexnet', 'x-openai']]) {
    const walk = stop(AI_C, id).beats[0]
    assert.ok(lit(walk, `pin:${id}`) && lit(walk, `pin:${before}`), `${id}: this moment and the one walked from are lit`)
    assert.ok(!lit(walk, `pin:${ahead}`), `${id}: ${ahead}, still ahead, stays dim`)
  }
  assert.equal(watson[2].move, 'push')
  assert.deepEqual(watson[2].box, R.get('specimen:x-watson').box)
  // a moment that builds on another: pulled back to the two, the thread lit
  const gpt1 = stop(AI_C, 'x-gpt1-bert').beats
  assert.equal(gpt1.at(-1).id, 'connect')
  assert.ok(holdsMiddle(gpt1.at(-1).box, R.get('pin:x-transformer').box))
  // a paper read at its own stop is not pushed into twice
  assert.ok(!stop(AI_C, 'x-alexnet').beats?.some((b) => b.id === 'inspect'))
  // an estimate asked after its moment (owner 2026-12-13: never ask what was not covered): framed with the moment that
  // taught it first, and no pull back once answered (the truth is the room just seen)
  const est = stop(AI_C, 'q-estimate-alexnet').beats
  assert.equal(restIndex(est), 1)
  assert.equal(est[0].id, 'context')
  assert.ok(holdsMiddle(est[0].box, R.get('moment:x-alexnet').box))
  assert.equal(est.length, 2)
  // a practice timeline: framed with its era first, the true spots shown on the rail after the answer
  const line = stop(AI_C, 'q-timeline-era-1').beats
  assert.equal(line[restIndex(line) + 1].after, true)
  assert.ok(holdsMiddle(line[restIndex(line) + 1].box, R.get('rail:ch-era-1').box))
  // an era check over the era's rail
  const check = stop(AI_C, 'c-check-era-1').beats
  assert.ok(holdsMiddle(check[0].box, R.get('rail:ch-era-1').box))
  // the finale over the whole course
  assert.equal(stop(AI_C, 'f-badge').beats[0].move, 'overview')
  // the owner's ask: between era 1's frame and its first video, the canvas has more to show (4 beats or more)
  const i = AI_C.tour.steps.findIndex((s) => s.id === 'ch-era-1~frame')
  const j = AI_C.tour.steps.findIndex((s) => s.kind === 'video')
  const beatsBetween = AI_C.tour.steps.slice(i + 1, j).reduce((n, s) => n + beatsOf(s).length, 0)
  assert.ok(beatsBetween >= 4, `${beatsBetween} beats before the first video`)
})

test('a phone plays only the rests and push-ins', () => {
  for (const s of AI_C.tour.steps) {
    const played = playedBeats(s, { phone: true })
    assert.ok(played.some((b) => b.rest))
    for (const b of played) assert.ok(b.rest || b.move === 'push' || b.move === 'hold', `${s.id}.${b.id}`)
  }
})

test('the script\'s own journey: presets and moves by name, refused when unknown, refused at compile when the slate lacks the region', () => {
  const steps = AI.script.steps.map((s) => (s.id === 'x-chatgpt' ? { ...s, journey: { before: ['walk'], after: ['compare', { move: 'pull', target: 'era', reason: 'context' }] } } : s.id === 'x-watson' ? { ...s, journey: { skip: true } } : s))
  const c = compileCourse({ ...AI.script, steps }, { path: AI.steps })
  assert.deepEqual(stop(c, 'x-chatgpt').beats.map((b) => b.id), ['walk', 'rest', 'compare', 'pull-1'])
  // a journey written for one part only keeps the defaults for the other: an added connect still walks to the moment
  const half = compileCourse({ ...AI.script, steps: AI.script.steps.map((s) => (s.id === 'x-watson' ? { ...s, journey: { after: [{ move: 'pull', target: 'era', reason: 'context' }] } } : s)) }, { path: AI.steps })
  assert.deepEqual(stop(half, 'x-watson').beats.map((b) => b.id), ['walk', 'rest', 'pull-1'])
  assert.equal(stop(c, 'x-watson').beats, undefined, 'skip: its rest alone')
  const bad = (journey, at = 'x-gpt2') => validateScript({ ...AI.script, steps: AI.script.steps.map((s) => (s.id === at ? { ...s, journey } : s)) }).problems.filter((p) => p.code === 'journey')
  assert.match(bad({ before: ['fly-around'] })[0].message, /not a preset/)
  assert.match(bad({ before: [{ move: 'push', target: 'quote' }] })[0].message, /reason/)
  assert.match(bad({ before: ['walk', 'walk', 'walk', 'walk'] })[0].message, /at most 3/)
  assert.match(bad({ before: ['reveal-in-context'] })[0].message, /after the answer/)
  assert.match(bad({ before: [{ move: 'push', target: 'the-moon', reason: 'detail' }] })[0].message, /journey target 'the-moon'/)
  assert.deepEqual(bad({ before: ['walk'], after: ['inspect'] }), [])
  // a region this moment does not have: refused when compiled, in plain words
  const noQuote = AI.script.steps.map((s) => (s.id === 'x-openai' ? { ...s, quote: undefined, journey: { after: [{ move: 'push', target: 'quote', reason: 'detail' }] } } : s))
  assert.throws(() => compileCourse({ ...AI.script, steps: noQuote }, { path: AI.steps }), /step x-openai: journey target 'quote': this moment has no quote/)
  // buildsOn names other exhibits only
  const loop = validateScript({ ...AI.script, steps: AI.script.steps.map((s) => (s.id === 'x-gpt3' ? { ...s, buildsOn: ['x-gpt3'] } : s)) }).problems
  assert.ok(loop.some((p) => p.code === 'builds_on'))
  assert.ok(validateScript({ ...AI.script, camera: 3 }).problems.some((p) => p.code === 'camera'))
})

// ---- playing: Next, Back, skip, keys ---------------------------------------------------------------------------------

test('learnMode: Next plays a beat per press, held at a gated rest; Back steps back a beat, then the previous rest; skip goes to the rest', () => {
  // a stop of three beats: context (0), rest (1), reveal (2); gate unmet
  assert.deepEqual(nextMove({ index: 4, count: 9, open: false, beat: 0, beats: 3, rest: 1 }), { kind: 'beat', beat: 1 }, 'the approach always goes on')
  assert.deepEqual(nextMove({ index: 4, count: 9, open: false, beat: 1, beats: 3, rest: 1 }), { kind: 'blocked', why: 'gate' }, 'held at the rest')
  assert.deepEqual(nextMove({ index: 4, count: 9, open: true, beat: 1, beats: 3, rest: 1 }), { kind: 'beat', beat: 2 }, 'answered: the follow-through')
  assert.deepEqual(nextMove({ index: 4, count: 9, open: true, beat: 2, beats: 3, rest: 1 }), { kind: 'go', to: 5 })
  assert.deepEqual(nextMove({ index: 8, count: 9, open: true, beat: 2, beats: 3, rest: 1 }), { kind: 'blocked', why: 'last' })
  // without beats: exactly as before
  assert.deepEqual(nextMove({ index: 0, count: 3, open: true }), { kind: 'go', to: 1 })
  assert.deepEqual(backMove({ index: 4, paused: false, beat: 2 }), { kind: 'beat', beat: 1 })
  assert.deepEqual(backMove({ index: 4, paused: false, beat: 0 }), { kind: 'go', to: 3 })
  assert.deepEqual(backMove({ index: 0, paused: false, beat: 0 }), { kind: 'blocked', why: 'first' })
  assert.deepEqual(backMove({ index: 4, paused: true, beat: 2 }), { kind: 'resume' })
  assert.deepEqual(skipMove({ index: 4, count: 9, open: false, beat: 0, rest: 1 }), { kind: 'beat', beat: 1 })
  assert.deepEqual(skipMove({ index: 4, count: 9, open: false, beat: 1, rest: 1 }), { kind: 'blocked', why: 'gate' })
  assert.deepEqual(skipMove({ index: 4, count: 9, open: true, beat: 2, rest: 1 }), { kind: 'go', to: 5 })
  assert.deepEqual(skipBackMove({ index: 4, paused: false, beat: 2, rest: 1 }), { kind: 'go', to: 3 })
  assert.deepEqual(skipBackMove({ index: 0, paused: false, beat: 0, rest: 1 }), { kind: 'beat', beat: 1 })
  assert.equal(nextHeld({ beat: 0, rest: 1, open: false }), false)
  assert.equal(nextHeld({ beat: 1, rest: 1, open: false }), true)
  assert.equal(nextHeld({ beat: 2, rest: 1, open: true }), false)
  assert.equal(beatIndex([{ id: 'walk' }, { id: 'rest', rest: true }], 'gone'), 1, 'a beat this version lacks lands on the rest')
  assert.equal(beatIndex([{ id: 'walk' }, { id: 'rest', rest: true }], 'first'), 0)
})

test('keyboard: Shift+ArrowRight skips to the question, Shift+ArrowLeft to the previous rest; the plain keys are as before', () => {
  const ev = (key, init = {}) => ({ key, target: { tagName: 'BODY' }, ...init })
  assert.equal(keyAction(ev('ArrowRight')), 'next')
  assert.equal(keyAction(ev('ArrowRight', { shiftKey: true })), 'skip')
  assert.equal(keyAction(ev('ArrowLeft', { shiftKey: true })), 'skipBack')
  assert.equal(keyAction(ev('ArrowLeft')), 'back')
  assert.equal(keyAction(ev('PageDown', { shiftKey: true })), 'next')
  assert.equal(keyAction(ev(' ', { shiftKey: true })), null)
  assert.equal(keyAction(ev('ArrowRight', { ctrlKey: true })), null)
})

// ---- the presenter -----------------------------------------------------------------------------------------------------

const COURSE = forClient(AI_C)
const SLATE = COURSE.slates[0]
const TOUR = { ...COURSE.tour, steps: COURSE.tour.steps.filter((s) => s.slate === SLATE.key) }
const at = (id) => TOUR.steps.findIndex((s) => s.id === id)

async function stage({ reduced = false, size = { w: 1440, h: 900 }, mode = 'learn', tour = TOUR } = {}) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="host"></div></body></html>')
  const win = dom.window
  const doc = win.document
  const host = doc.getElementById('host')
  Object.defineProperty(host, 'clientWidth', { value: size.w, configurable: true })
  Object.defineProperty(host, 'clientHeight', { value: size.h, configurable: true })
  let vb = { x: 0, y: 0, width: 1000, height: 1000 }
  const views = []
  // whether the slate was on screen as each viewbox was written (the canvas's rolled host)
  const seen = []
  const slate = {
    canvas: { viewbox(...args) { if (!args.length || args[0] == null) return { ...vb }; const [x, y, width, height] = args; vb = { x, y, width, height }; views.push(vb); seen.push(host.querySelector('.sbp-roll')?.style.visibility !== 'hidden'); return this } },
    nodes: { allNodes: [], one: () => null }, loadJSON: async () => {}, disablePanZoom() {}, enablePanZoom() {}, effect: () => true, destroy() {},
  }
  slate.camera = new Camera(slate)
  const flights = []
  const fly = slate.camera.flyTo.bind(slate.camera)
  slate.camera.flyTo = (target, opts = {}) => { flights.push({ arc: opts.arc, reduced: Boolean(opts.reduced), duration: opts.duration }); return fly(target, opts) }
  const Slatebox = { slate: function Facade() { this.init = async () => ({ v2: slate }) } }
  const boards = new Map()
  const attach = (_slate, model, opts) => { const b = { model, opts, readOnly: opts.readOnly, setReadOnly(v) { this.readOnly = v }, whenDrawn: async () => {}, pulse() {}, destroy() {} }; boards.set(model, b); return b }
  const steps = []
  const player = await mountLiveDeck({
    host, Slatebox, slateJSON: { options: { containerStyle: { backgroundColor: '#15110e' } }, nodes: [] }, deck: tour, reduced, name: 'AI',
    onStep: (e) => steps.push(e), mode, ...(mode === 'learn' && { learn: { boards: SLATE.boards, attach, onAnswer: async () => true } }),
  })
  const q = (sel) => host.querySelector(sel)
  const key = (k, init = {}) => doc.body.dispatchEvent(new win.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }))
  const boardFor = (id) => boards.get(SLATE.boards.find((b) => b.id === id)?.model)
  return { player, q, key, steps, flights, views, seen, boardFor, win }
}

test('the presenter plays a beat per press: the camera moves within the stop, the skip chip shows on the approach, the bar is told the beat', async () => {
  const s = await stage()
  await s.player.goTo(at('ch-era-1'), { instant: true })
  await s.player.next() // x-deepmind: its walk
  assert.equal(s.player.index(), at('x-deepmind'))
  assert.equal(s.player.beat(), 0)
  assert.equal(s.q('[data-learn-skip]').hidden, false, 'Skip to the moment on the approach')
  assert.equal(s.q('[data-learn-skip]').textContent, 'Skip to the moment')
  const landed = s.steps.filter((e) => !e.flying).at(-1)
  assert.deepEqual([landed.beatId, landed.beats], ['walk', 3])
  await s.player.next() // its rest
  assert.equal(s.player.index(), at('x-deepmind'))
  assert.equal(s.player.beat(), 1)
  assert.equal(s.q('[data-learn-skip]').hidden, true)
  await s.player.next() // inspect: the paper
  assert.equal(s.steps.filter((e) => !e.flying).at(-1).beatId, 'inspect')
  // Back steps back one beat; from a first beat, the previous stop's rest
  await s.player.back()
  assert.equal(s.player.beat(), 1)
  await s.player.back()
  await s.player.back()
  assert.equal(s.player.index(), at('ch-era-1'))
  assert.equal(s.player.beat(), restIndex(beatsOf(TOUR.steps[at('ch-era-1')])))
  // skip: straight to the rest of the next stop's approach
  await s.player.next()
  await s.player.skip()
  assert.equal(s.player.index(), at('x-deepmind'))
  assert.equal(s.player.beat(), 1)
  // the flights within a region are direct (the prezi bump is for travel between regions)
  assert.ok(s.flights.some((f) => f.arc === 'direct'))
})

test('a stop reached by a flight that a change of size cut short takes answers, as any other', async () => {
  const before = { raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame }
  try {
    const s = await stage()
    const index = TOUR.steps.findIndex((step, k) => k > 0 && stopBoards(step).some((id) => SLATE.boards.some((b) => b.id === id)))
    assert.ok(index > 0, 'the course has a stop with a board')
    await s.player.goTo(index - 1, { instant: true })
    // from here the camera flies for real, a frame every few milliseconds
    globalThis.requestAnimationFrame = (draw) => setTimeout(() => draw(performance.now()), 4)
    globalThis.cancelAnimationFrame = clearTimeout
    const answers = () => SLATE.boards.map((b) => s.boardFor(b.id)).filter((b) => b && !b.readOnly).length
    s.steps.length = 0
    const move = s.player.goTo(index)
    await new Promise((go) => setTimeout(go, 40))
    assert.equal(answers(), 0, 'none while it flies')
    s.player.resize()
    await move
    assert.equal(s.steps.filter((e) => e.index === index && !e.flying).length, 1, 'it lands, once')
    assert.ok(answers() > 0, 'and its board takes answers')
    // a saved view shown while the camera flies is a place of its own: the flight ends there and the stop does not land
    await s.player.goTo(index - 1, { instant: true })
    s.steps.length = 0
    const other = s.player.goTo(index)
    await new Promise((go) => setTimeout(go, 40))
    await s.player.look({ x: 100, y: 100, width: 300, height: 200 })
    await other
    assert.equal(s.steps.filter((e) => !e.flying).length, 0, 'the view is not taken for the stop')
    assert.equal(answers(), 0)
    s.player.destroy()
  } finally { globalThis.requestAnimationFrame = before.raf; globalThis.cancelAnimationFrame = before.caf }
})

// The place in a stop is an index into the moves this screen plays, and a phone plays fewer of them. Turned sideways, a
// phone (844 wide) counted as a wide screen: the question's index then named its approach, a place in the wide layout,
// and the question was off the screen (7 of 10 questions walked in a browser, 2026-12-24).
test('turning the phone keeps the learner at the question: on screen, still held, and Back goes where it went before', async () => {
  const phoneDeck = { ...phoneTour(TOUR, Object.assign({}, ...SLATE.boards.map((b) => b.phone?.stops || {}))) }
  const turn = (s, w, h) => {
    const host = s.win.document.getElementById('host')
    Object.defineProperty(host, 'clientWidth', { value: w, configurable: true })
    Object.defineProperty(host, 'clientHeight', { value: h, configurable: true })
    s.player.resize()
    return wait()
  }
  const held = (s) => s.q('[data-learn-next]').getAttribute('aria-disabled')
  const approached = phoneDeck.steps.filter((step) => step.phone && step.gate && !step.gate.soft && playedBeats(step).length > playedBeats(step, { phone: true }).length)
  assert.ok(approached.length > 1, 'questions with an approach only a wide screen plays')
  for (const { id } of approached) {
    // held upright, then turned sideways, and back
    const s = await stage({ size: { w: 390, h: 844 }, tour: phoneDeck })
    await s.player.goTo(at(id), { instant: true })
    const upright = s.views.at(-1)
    await turn(s, 844, 390)
    const fresh = await stage({ size: { w: 844, h: 390 }, tour: { ...phoneDeck, phone: true } })
    await fresh.player.goTo(at(id), { instant: true })
    assert.deepEqual(s.views.at(-1), fresh.views.at(-1), `${id}: turned sideways, the question is framed as if opened there`)
    assert.equal(held(s), 'true', `${id}: still held`)
    await s.player.next()
    assert.deepEqual([s.player.index(), s.player.beat()], [at(id), 0], `${id}: Next waits for the answer`)
    await turn(s, 390, 844)
    assert.deepEqual(s.views.at(-1), upright, `${id}: turned back, as before`)
    await turn(s, 844, 390)
    await s.player.back()
    assert.equal(s.player.index(), at(id) - 1, `${id}: Back is the stop before, not a place of the wide layout`)
    // a course opened sideways keeps the wide layout, and its question, when the phone is turned upright
    const w = await stage({ size: { w: 844, h: 390 } })
    await w.player.goTo(at(id), { instant: true })
    const rest = w.player.beat()
    assert.ok(rest > 0, `${id}: its approach comes first`)
    await turn(w, 390, 844)
    await w.player.next()
    assert.deepEqual([w.player.index(), w.player.beat(), held(w)], [at(id), rest, 'true'], `${id}: opened sideways, turned upright: Next still waits`)
    for (const one of [s, fresh, w]) one.player.destroy()
  }
  // a course of several slates mounts each as it is reached: one reached after the turn plays the phone's moves too
  const later = await stage({ size: { w: 844, h: 390 }, tour: { ...phoneDeck, phone: true } })
  await later.player.goTo(at(approached[0].id), { instant: true, beat: 'first' })
  assert.equal(later.steps.at(-1).beats, playedBeats(phoneDeck.steps[at(approached[0].id)], { phone: true }).length)
  const player = readFileSync(new URL('../web/app/imports/ui/components/learn/CourseSlatePlayer.jsx', import.meta.url), 'utf8')
  assert.match(player, /const deck = \{ \.\.\.tour, phone,/, 'the player says which layout it laid out')
})

// c18/c19 walks (PROD v2.13.6, 2026-12-06): at 1440 the first Next on a course's ~overview seemed ignored: it plays the
// overview's pull back over the whole course (a camera move of the same stop) and the counter, which named only the
// stop, still read "1 / 80". Now the counter names the move too ("Stop 1 of 80 · view 2 of 2"), so no press that moves the camera reads as ignored.
test('every Next that plays a camera move changes the counter: the first press on the overview at 1440 reads 2 of 2', async () => {
  const s = await stage()
  const where = () => s.q('[data-learn-where]').textContent
  await s.player.goTo(0, { instant: true, beat: 'first' })
  assert.equal(TOUR.steps[0].id, '~overview')
  const N = TOUR.steps.length
  assert.equal(where(), `Stop 1 of ${N} · view 1 of 2`, 'the cover: the first of the overview stop\'s two moves')
  await s.player.next()
  assert.equal(s.player.index(), 0, 'the pull back is a move of the same stop')
  assert.equal(where(), `Stop 1 of ${N} · view 2 of 2`, 'the press shows on the counter')
  await s.player.next()
  assert.equal(s.player.index(), 1)
  assert.match(where(), new RegExp(`^Stop 2 of ${N}( · view 1 of \\d)?$`))
  // and on: each press that is not held by a question moves the counter
  for (let press = 0; press < 12; press += 1) {
    const before = where()
    const held = s.q('[data-learn-next]').getAttribute('aria-disabled') === 'true'
    if (held) break
    await s.player.next()
    assert.notEqual(where(), before, `press ${press + 3} at ${TOUR.steps[s.player.index()].id} moved the counter`)
  }
  // a phone plays the overview as one move: its first press goes on to the map, as it always did
  const phone = await stage({ size: { w: 390, h: 844 } })
  await phone.player.goTo(0, { instant: true, beat: 'first' })
  assert.equal(phone.q('[data-learn-where]').textContent, `1 of ${N}`)
  await phone.player.next()
  assert.equal(phone.player.index(), 1)
})

test('a gated stop: Next goes on through the approach, is held at the rest until answered, then plays the follow-through', async () => {
  const s = await stage()
  // a practice timeline (the estimates now follow their rooms and play no follow-through: owner 2026-12-13)
  const i = at('q-timeline-era-1')
  const gate = TOUR.steps[i].gate
  await s.player.goTo(i, { instant: true, beat: 'rest' })
  const next = s.q('[data-learn-next]')
  assert.equal(next.getAttribute('aria-disabled'), 'true')
  assert.equal(next.textContent, 'Answer to continue')
  await s.player.next()
  assert.equal(s.player.beat(), restIndex(TOUR.steps[i].beats), 'held at the rest')
  s.player.setGate(gate.component, { answered: true, passed: true })
  assert.equal(next.getAttribute('aria-disabled'), 'false')
  await s.player.next()
  assert.equal(s.player.index(), i)
  assert.equal(s.steps.filter((e) => !e.flying).at(-1).beatId, 'reveal', 'the truth in context, after the answer')
  // only the rest takes answers: the board is view-only on the follow-through
  assert.equal(s.boardFor(gate.component).readOnly, true)
  await s.player.back()
  assert.equal(s.boardFor(gate.component).readOnly, false, 'back at the rest, the board takes answers again')
  // a question framed first with what it asks about: the opening spectrum's approach is not held
  const j = at('q-start-spectrum')
  await s.player.goTo(j, { instant: true, beat: 'first' })
  assert.equal(s.q('[data-learn-next]').getAttribute('aria-disabled'), 'false', 'Next on the approach to a gated stop moves on')
  assert.equal(s.q('[data-learn-skip]').textContent, 'Skip to the question')
  s.key('ArrowRight', { shiftKey: true })
  await wait()
  assert.equal(s.player.beat(), 1, 'Shift+ArrowRight: straight to the question')
})

test('reduced motion keeps every beat and frame: each move is a cut, never a flight', async () => {
  const s = await stage({ reduced: true })
  await s.player.goTo(at('ch-era-1'), { instant: true })
  const before = s.flights.length
  const seen = []
  for (let k = 0; k < 6; k++) { await s.player.next(); seen.push(`${TOUR.steps[s.player.index()].id}:${s.player.beat()}`) }
  assert.deepEqual(seen.slice(0, 3), ['x-deepmind:0', 'x-deepmind:1', 'x-deepmind:2'], 'every beat is played')
  const moves = s.flights.slice(before)
  assert.ok(moves.length >= 6)
  assert.ok(moves.every((f) => f.arc === 'cut'), 'cuts only')
  // and each beat has its own frame
  assert.ok(new Set(s.views.slice(-6).map((v) => JSON.stringify(v))).size >= 4)
})

// ---- the bar and resume ------------------------------------------------------------------------------------------------

test('the bar fills the current stop\'s segment by its beats; segments stay one per stop', () => {
  const tour = AI_C.tour
  const i = tour.steps.findIndex((s) => s.id === 'x-watson')
  const bar = courseBarModel({ tour, index: i, reached: i, beat: 1, beats: 3 })
  assert.equal(bar.segments.length, tour.steps.length)
  assert.equal(bar.segments[i].fill, 2 / 3)
  assert.equal(bar.segments.filter((seg) => seg.fill !== undefined).length, 1)
  assert.equal(courseBarModel({ tour, index: i, reached: i }).segments[i].fill, undefined, 'one beat: no fill')
})

test('resume lands on the exact beat: saved with the stop, kept on the very stop, dropped on a version change, merged with the place', async () => {
  const calls = []
  const save = courseSaver({ call: async (input) => { calls.push(input); return {} }, itemId: 'c', tour: AI_C.tour, stepIds: AI.script.steps.map((s) => s.id) })
  const i = AI_C.tour.steps.findIndex((s) => s.id === 'x-watson')
  await save(i, { beat: 'inspect' })
  await save(i, { beat: 'inspect' })
  await save(i, { beat: 'rest' })
  assert.deepEqual(calls.map((c) => c.beat), ['inspect', 'rest'], 'the same beat is not sent twice; a new beat is')
  await save(i, { beat: '../evil' })
  assert.equal(calls.at(-1).beat, undefined, 'never anything but a beat id')
  assert.equal(startState(AI_C.tour, { at: 'x-watson', beat: 'inspect' }).beat, 'inspect')
  assert.equal(startState(AI_C.tour, { at: 'gone~frame', atStep: 'x-watson', beat: 'inspect' }).beat, undefined, 'a fallback stop starts at its rest')
  assert.equal(cleanBeat('walk-2'), 'walk-2')
  assert.equal(cleanBeat('a b'), null)
  // a guest who signs in: the furthest place wins and its beat comes with it (only on the same version)
  const order = AI_C.tour.steps.map((s) => s.id)
  const placed = mergePlace({ version: 2, at: 'x-deepmind', beat: 'walk', updatedAt: 1 }, { version: 2, at: 'x-watson', beat: 'inspect', updatedAt: 2 }, () => order)
  assert.deepEqual([placed.at, placed.beat], ['x-watson', 'inspect'])
  const older = mergePlace({ version: 3, at: 'x-deepmind', updatedAt: 1 }, { version: 2, at: 'x-watson', beat: 'inspect', updatedAt: 2 }, (v) => order)
  assert.equal(older.beat, undefined, 'a beat from another version lands on the rest')
  // the action takes a beat id and nothing looser
  const step = createAppRegistry().get('learn.courseStep')
  assert.equal(validate(step.input, { itemId: 'ai-2010-2026', stepId: 'x-watson', beat: 'inspect' }), null)
  assert.notEqual(validate(step.input, { itemId: 'ai-2010-2026', stepId: 'x-watson', beat: 'in spect' }), null)
})

test('the beats reach the player: the published tour deck keeps them, made safe', () => {
  const deck = courseTourDeck(AI_C, { itemId: 'builtin-course-ai-2010-2026', version: 1, shareIds: { 'ai-2010-2026': 'sh1' } })
  const kept = sanitizeBakedDeck(deck)
  const i = AI_C.tour.steps.findIndex((s) => s.id === 'x-watson')
  assert.deepEqual(kept.steps[i].beats, AI_C.tour.steps[i].beats)
  assert.equal(cleanBeats([{ id: 'a', move: 'teleport', reason: 'context', box: { x: 0, y: 0, width: 1, height: 1 }, rest: true }]), null)
  assert.equal(cleanBeats([{ id: 'a', move: 'pan', reason: 'follow', box: { x: 0, y: 0, width: 1, height: 1 } }]), null, 'no rest: none kept')
  // a plain presentation's deck keeps no beats
  const plain = sanitizeBakedDeck({ version: 5, steps: [{ box: { x: 0, y: 0, width: 1, height: 1 }, beats: deck.steps[i].beats }] })
  assert.equal(plain.steps[0].beats, undefined)
})

// ---- the quality rule ----------------------------------------------------------------------------------------------------

test('the quality gate: every library course uses the canvas; a deck of single-station cuts fails, each rule named', () => {
  for (const c of [AI_C, SEC_C, compile(entry('ai-literacy-at-work')), compile(entry('git-for-teams')), compile(entry('secure-your-startup')), compile(entry('threat-modeling-as-a-team')), compile(entry('personal-data-at-work')), compile(entry('accessibility-for-product-teams')), compile(entry('backprop-from-scratch')), compile(entry('gpt-from-scratch')), compile(entry('transformer-visually')), compile(entry('tokenizer-from-scratch')), compile(entry('bigrams-to-mlp')), compile(entry('evals-for-llm-apps'))]) {
    const items = journeyItems(c)
    assert.deepEqual(items.map((it) => it.id), ['canvas.cuts', 'canvas.orient', 'canvas.walk', 'canvas.detail', 'canvas.question', 'canvas.purpose', 'canvas.restraint'])
    assert.deepEqual(items.filter((it) => !it.pass).map((it) => `${it.id}: ${it.detail}`), [])
  }
  // the same course compiled as a deck (no camera journeys): every single-station cut counts
  const { camera: _c, ...classic } = AI.script
  const deck = journeyItems(compileCourse(classic, { path: AI.steps }))
  const failed = deck.filter((it) => !it.pass).map((it) => it.id)
  for (const id of ['canvas.cuts', 'canvas.orient', 'canvas.walk', 'canvas.detail']) assert.ok(failed.includes(id), id)
  assert.match(deck.find((it) => it.id === 'canvas.cuts').detail, /cut from one stop straight to another/)
  // journeys stripped down to cuts: every stop's beats taken off, the regions left
  const cuts = structuredClone(AI_C)
  for (const s of cuts.tour.steps) delete s.beats
  const stripped = journeyItems(cuts).filter((it) => !it.pass).map((it) => it.id)
  for (const id of ['canvas.walk', 'canvas.detail', 'canvas.question']) assert.ok(stripped.includes(id), `${id} on a tour without beats`)
  // too many moves before a question, and a move that shows nothing new
  const crowded = structuredClone(AI_C)
  const w = crowded.tour.steps.find((s) => s.id === 'x-watson')
  w.beats = [...Array.from({ length: 4 }, (_, k) => ({ ...w.beats[0], id: `walk-${k}` })), ...w.beats.slice(1)]
  const items = journeyItems(crowded)
  assert.equal(items.find((it) => it.id === 'canvas.restraint').pass, false)
  assert.equal(items.find((it) => it.id === 'canvas.purpose').pass, false)
  assert.match(items.find((it) => it.id === 'canvas.purpose').detail, /the same frame again/)
  // the gate runs inside the course checklist when the compiled course is given
  const all = courseQuality({ script: AI.script, minutes: 30, compiled: AI_C })
  assert.ok(all.items.some((it) => it.id === 'canvas.cuts'))
})

// ---- the agent ----------------------------------------------------------------------------------------------------------

test('the course builder\'s agent chooses beats: presets in its tool, the rules in its prompt, threads by title, camera 2', () => {
  const text = journeyPromptText()
  for (const name of Object.keys(JOURNEY_PRESETS)) assert.ok(text.includes(name), name)
  assert.match(text, /never re-frame the same thing/)
  assert.match(text, /If unsure, leave journey out/)
  assert.deepEqual(journeyOf({ before: ['walk', 'nonsense', 'reveal-in-context'], after: ['reveal-in-context', 'inspect', 'connect'] }), { before: ['walk'], after: ['reveal-in-context', 'inspect'] })
  assert.equal(journeyOf({ before: ['nonsense'] }), null)
  const sources = { artifacts: [{ id: 'a1', type: 'paper', title: 'One', authors: 'A', date: '2017', url: 'https://example.org/one', check: 'one', verifiedAt: '2026-12-05' }, { id: 'a2', type: 'paper', title: 'Two', authors: 'B', date: '2018', url: 'https://example.org/two', check: 'two', verifiedAt: '2026-12-05' }], quotes: [], videos: [] }
  const made = partSteps([
    { kind: 'exhibit', title: 'The first one', artifactIds: ['a1'], whatChanged: 'x', whyItMattered: 'y', journey: { after: ['inspect'] } },
    { kind: 'exhibit', title: 'The second one', artifactIds: ['a2'], whatChanged: 'x', whyItMattered: 'y', buildsOn: ['The first one', 'Not a title'] },
  ], { sources, eraId: 's1', part: 's1', read: 's1-read', check: 's1-check' })
  assert.deepEqual(made.steps[0].journey, { after: ['inspect'] })
  const { script } = scriptFrom([{ sectionId: 's1', kind: 'section', title: 'S', era: { id: 's1', title: 'S', span: '', palette: { bg: '#0b1626', bg2: '#16294a', ink: '#f6eedf', accent: '#f4a940', accent2: '#62c7be', muted: '#b3bed0' } }, steps: made.steps }], { sources })
  assert.equal(script.camera, 2)
  assert.deepEqual(script.steps.find((s) => s.title === 'The second one').buildsOn, [{ id: made.steps[0].id }])
  assert.ok(script.steps.every((s) => s.buildsOnTitles === undefined))
})

// ---- camera polish (skeptical review of the journeys, 2026-12-05) -----------------------------------------------------

test('the opening frame is the stop as framed: the slate stays out of sight until the first cut lands (learn mode only)', async () => {
  const s = await stage()
  const roll = s.q('.sbp-roll')
  // the engine drew the slate at its own viewbox as it loaded (a corner at full size): a learner saw it for about 2 s
  assert.equal(roll.style.visibility, 'hidden', 'mounted: the slate is not shown before the camera frames a stop')
  await s.player.goTo(0, { instant: true })
  assert.equal(roll.style.visibility, '', 'shown once the first stop is framed')
  assert.ok(s.views.length > 0)
  assert.ok(s.seen.every((on) => on === false), 'every viewbox of the first cut is written before the slate is shown')
  // later moves never hide it again: the camera flies in view
  const before = s.views.length
  await s.player.next()
  assert.equal(roll.style.visibility, '')
  assert.ok(s.views.length > before && s.seen.slice(before).every(Boolean))
  // present mode is as it was: its slate is shown at once
  const p = await stage({ mode: 'present' })
  assert.equal(p.q('.sbp-roll').style.visibility, '')
})

// Restated for course train c11 (phone-layout x camera-polish; coordinator's call 2026-12-05). camera-polish's `narrow`
// framed a check group's first question alone on a phone because the stop then spanned the whole group. phone-layout
// now (1) frames that stop over the first question's column only on a desktop, and (2) gives every station its own phone
// frame (phoneTour), which wins over `narrow`. So: on a desktop the 0.6 rule holds against the group's room; on a phone
// the phone frame wins and must meet the phone readability floor (the question alone, framed at 0.44 or closer, its
// words at 11px or more), which is at least as strict as the narrow framing was.
test('a phone frames a check group\'s first question alone: its markers big enough to drag (the 390 era-check stall)', async () => {
  const PHONE_VIEW = { width: 390, height: 844 - 175 - 110 }
  const phoneScale = (box) => Math.min(PHONE_VIEW.width * 0.96 / box.width, PHONE_VIEW.height * 0.96 / box.height)
  const phoneStops = (c) => Object.assign({}, ...c.slates.flatMap((sl) => sl.boards.map((b) => b.phone?.stops || {})))
  for (const c of [AI_C, SEC_C]) {
    const groups = c.tour.steps.filter((t) => t.kind === 'eraCheck' && !t.id.includes('~') && c.tour.steps.some((u) => u.id === `${t.id}~q2`))
    assert.ok(groups.length > 0)
    const stops = phoneStops(c)
    const onPhone = phoneTour(c.tour, stops)
    for (const g of groups) {
      // a desktop: the first stop frames the plate over its question's column, never the group's whole room (0.6 rule)
      const room = regionsOf(c).get(`check:${g.id}`)
      assert.ok(room, `${g.id}: its check room`)
      assert.ok(g.box.width < room.box.width * 0.6, `${g.id}: the question's column, not the group (${g.box.width} of ${room.box.width})`)
      assert.equal(stopBox(g, 1440), g.box, 'a wide screen frames the plate and the question, as before')
      // the closer framing is still there for a screen with no phone frame: the question alone, inside the stop
      assert.ok(g.narrow, `${g.id}: a phone framing`)
      assert.ok(holdsMiddle(g.box, g.narrow), `${g.id}: inside the stop`)
      // (the stop itself is the question alone when the plate and question together are too tall to read: lineFits)
      assert.ok(g.narrow.width * g.narrow.height <= g.box.width * g.box.height, `${g.id}: the question alone, never wider than the stop`)
      const q1 = regionsOf(c).get(`station:${g.id}`)
      assert.ok(q1 && holdsMiddle(g.narrow, { x: g.narrow.x + 10, y: g.narrow.y + 10, width: 10, height: 10 }))
      assert.equal(stopBox(g, 390), g.narrow, 'a phone with no phone frame frames the question')
      // a phone: phoneTour's frame wins, and it meets the phone floor
      const phone = onPhone.steps.find((t) => t.id === g.id)
      assert.ok(phone.phone && stops[g.id], `${g.id}: a phone frame`)
      assert.deepEqual(phone.box, stops[g.id])
      assert.equal(stopBox(phone, 390), phone.box, 'the phone frame wins over narrow')
      assert.deepEqual(phoneStep(g, stops[g.id]), phone, 'the player and phoneTour put a stop on a phone the same way')
      // and the journey rests there too: a rest beat that named the desktop box would frame the room the notes left (the
      // 390 mouse walk found the first question's stop empty)
      for (const beat of playedBeats(phone, { phone: true }).filter((b) => b.rest)) assert.deepEqual(beat.box || phone.box, phone.box, `${g.id}: rests on its phone frame`)
      assert.ok(phoneScale(phone.box) >= 0.44, `${g.id}: framed at ${phoneScale(phone.box).toFixed(2)} on a phone`)
    }
  }
  // the player puts each phone-framed stop on the phone through phoneStep (the 390 mouse walk on the merged train found it
  // writing step.box alone: no `phone` mark, so the desktop `narrow` won and the first question framed an empty room)
  const player = readFileSync(new URL('../web/app/imports/ui/components/learn/CourseSlatePlayer.jsx', import.meta.url), 'utf8')
  assert.match(player, /\(\{ json, boards \} = layOnPhone\(\{ json, boards \}, deck\.steps\)\)/)
  const framed = { id: 'q', box: { x: 0, y: 0, width: 900, height: 400 } }, on = { x: 2000, y: 0, width: 390, height: 300 }, other = { id: 'r', box: { ...framed.box } }
  const steps = [{ ...framed }, { ...other }]
  layOnPhone({ json: { nodes: [] }, boards: [{ id: 'b', phone: { origin: { x: 2000, y: 0 }, notes: {}, stops: { q: on } } }] }, steps)
  assert.deepEqual(steps, [phoneStep(framed, on), other])
  assert.equal(steps[0].phone, true)
  assert.doesNotMatch(player, /step\.box = \{ \.\.\.laid\.stops\[step\.id\] \}/)
  // it reaches the player: the published deck keeps it
  const deck = sanitizeBakedDeck(courseTourDeck(AI_C, { itemId: 'builtin-course-ai-2010-2026', version: 1, shareIds: { 'ai-2010-2026': 'sh1' } }))
  const kept = deck.steps.find((t) => t.id === 'c-check-era-1')
  assert.deepEqual(kept.narrow, stop(AI_C, 'c-check-era-1').narrow)
  // the presenter at 390 frames it: with the phone frames (what a phone plays), the slate's view is less than 0.6 of the
  // view the stop's own box gives
  const i = at('c-check-era-1')
  const plain = { ...TOUR, steps: TOUR.steps.map(({ narrow: _n, ...t }) => t) }
  const wide = await stage({ size: { w: 390, h: 844 }, tour: plain })
  await wide.player.goTo(i, { instant: true })
  const close = await stage({ size: { w: 390, h: 844 }, tour: phoneTour(TOUR, phoneStops(COURSE)) })
  await close.player.goTo(i, { instant: true })
  assert.ok(close.views.at(-1).width < wide.views.at(-1).width * 0.6, `${close.views.at(-1).width} vs ${wide.views.at(-1).width}`)
  // a wide screen is unchanged
  const d1 = await stage()
  await d1.player.goTo(i, { instant: true })
  const d2 = await stage({ tour: plain })
  await d2.player.goTo(i, { instant: true })
  assert.deepEqual(d1.views.at(-1), d2.views.at(-1))
})

test('a phone frames an era\'s overview by its title and first two moments, not the whole era', () => {
  for (const c of [AI_C, SEC_C]) {
    const R = regionsOf(c)
    // every era that holds moments (a closing era of checks alone has none to frame)
    const framed = c.tour.steps.filter((t) => t.kind === 'frame' && [...R.values()].some((r) => r.era === t.era && r.kind === 'moment'))
    assert.ok(framed.length > 0)
    for (const f of framed) {
      assert.ok(f.narrow, `${f.id}: a phone framing`)
      assert.ok(f.narrow.width <= f.box.width * 0.55 && f.narrow.width * f.narrow.height < f.box.width * f.box.height * 0.4, `${f.id}: tighter than the whole era`)
      assert.ok(holdsMiddle(f.box, f.narrow))
      const firsts = [...R.values()].filter((r) => r.era === f.era && r.kind === 'pin').sort((a, b) => a.box.x - b.box.x).slice(0, 2)
      for (const p of firsts) assert.ok(holdsMiddle(f.narrow, p.box), `${f.id}: holds ${p.id}`)
    }
  }
})

test('the paper push-in reads something new: the source\'s own words (attributed), its year and venue, and why it mattered, in the display face; never said twice', () => {
  const words = (c) => new Map(c.slates.flatMap((sl) => sl.nodes).map((n) => [String(n.id), n]))
  const texts = (c, prefix) => [...words(c).values()].filter((n) => String(n.id).startsWith(prefix)).map((n) => String(n.text || ''))
  const display = AI.script.type?.display || 'Fraunces'
  let quoted = 0
  for (const [c, e] of [[AI_C, AI], [SEC_C, SEC]]) {
    const W = words(c)
    for (const x of e.script.steps.filter((t) => t.kind === 'exhibit')) {
      const card = `${x.id}__specimen__`
      const on = texts(c, card)
      const lead = x.artifacts.find((a) => a.url === x.quote?.source) || x.artifacts.find((a) => a.type === 'paper') || x.artifacts[0]
      const year = String(lead.date).slice(0, 4)
      assert.ok(on.some((t) => t.startsWith(year)), `${x.id}: the year on the card`)
      if (lead.venue) assert.ok(on.some((t) => t.includes(lead.venue)), `${x.id}: the venue on the card`)
      // why it mattered, in the course's display face, and no longer repeated in the story column
      assert.equal(W.get(`${card}why`)?.text, x.whyItMattered, `${x.id}: why it mattered on the card`)
      assert.equal(W.get(`${card}why`)?.style.fontFamily, e.script.type?.display || display)
      assert.equal(W.get(`${x.id}__why`), undefined, `${x.id}: said once`)
      if (x.quote && x.quote.source === lead.url) {
        quoted += 1
        // the course's own quote, word for word, attributed: nothing written for the card
        assert.equal(W.get(`${card}quote`)?.text, '“' + x.quote.text + '”')
        assert.equal(W.get(`${card}quote-by`)?.text, '— ' + x.quote.by)
        assert.equal(W.get(`${card}quote`)?.style.fontFamily, e.script.type?.display || display)
        assert.equal(W.get(`${x.id}__quote`), undefined, `${x.id}: the quote is said once, on the card`)
        // the moment's quote region is on the card, so a push into the quote is a push into the paper
        assert.ok(holdsMiddle(regionsOf(c).get(`specimen:${x.id}`).box, regionsOf(c).get(`quote:${x.id}`).box))
      } else if (lead.summary) {
        assert.equal(W.get(`${card}said`)?.text, lead.summary)
      }
      // more on the card than its title and who made it (the review: "only the title and the authors")
      assert.ok(on.filter(Boolean).length >= 5, `${x.id}: ${on.length} lines`)
    }
  }
  assert.equal(quoted, AI.script.steps.filter((t) => t.kind === 'exhibit').length, 'every AI moment\'s card carries its quote')
})

// wave-9 walk (2026-12-12): the desktop finale opened on its approach with a "Skip to the question" chip, though the
// finale asks no question (its board is the "Was this worth your time?" rating). The chip is not shown on the finale;
// every other stop keeps it on its approach, naming where it goes.
test('the finale shows no skip chip: it asks no question, and Next goes on', async () => {
  const fin = { id: 'finale', kind: 'finale', boards: ['finale-rating'] }
  assert.deepEqual(skipChip(fin, { beat: 0, rest: 1 }), { hidden: true, words: 'Skip to the question' })
  assert.deepEqual(skipChip({ kind: 'check', gate: { component: 'b1' } }, { beat: 0, rest: 1 }), { hidden: false, words: 'Skip to the question' })
  assert.deepEqual(skipChip({ kind: 'exhibit' }, { beat: 0, rest: 2 }), { hidden: false, words: 'Skip to the moment' })
  assert.equal(skipChip({ kind: 'exhibit' }, { beat: 2, rest: 2 }).hidden, true, 'at the rest there is nothing to skip to')
  // the compiled course: the finale is a stop with the rating board and an approach on the desktop
  const i = TOUR.steps.findIndex((step) => step.kind === 'finale')
  assert.ok(i > 0, 'the course ends on its finale')
  assert.ok(stopBoards(TOUR.steps[i]).length > 0, 'the finale takes the rating')
  const s = await stage()
  await s.player.goTo(i, { instant: true, beat: 'first' })
  assert.equal(s.player.index(), i)
  assert.equal(s.q('[data-learn-skip]').hidden, true, 'no "Skip to the question" on the finale')
  // the stop before it (a question or a moment) still offers its skip on the approach
  const before = TOUR.steps.findLastIndex((step, n) => n < i && restIndex(beatsOf(step)) > 0)
  if (before >= 0) {
    await s.player.goTo(before, { instant: true, beat: 'first' })
    assert.equal(s.q('[data-learn-skip]').hidden, false)
  }
})
