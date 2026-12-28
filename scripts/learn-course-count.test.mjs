// One count for a course's place (growth-1213 walks): the quick run's player counter beside Back and Next read
// "1 / 15 · 2 of 2" while the course bar above it said "Stop 1 of 10" (the bar counts a badge check's questions as one
// stop; the counter counted every screen). Now both read the same place (course-bar.mjs stopPlace) in the same words
// (learnMode.mjs whereWords): "Stop 6 of 10 · question 2 of 3", the camera move as "view 2 of 2", bare "6 of 10" on a
// phone. Checked over every library course's quick run and full run, in the presenter itself, and in the player's wiring.
//   node --import ./scripts/one-engine.mjs --test scripts/learn-course-count.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import { Camera } from 'slateboxjs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compileCourse, forClient } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { playedBeats } from '../web/app/imports/api/common/learn/course-journey.mjs'
import { phoneSlate, phoneTour } from '../web/app/imports/api/common/learn/course-phone-play.mjs'
import { QUICK_LIMITS, quickTour } from '../web/app/imports/api/common/learn/course-quick.mjs'
import { openingFirst } from '../web/app/imports/api/common/learn/course-opening.mjs'
import { groupedCount } from '../web/app/imports/api/common/learn/course-finish.mjs'
import { courseBarModel, placeLabel, stopPlace, trackLabel } from '../web/app/imports/api/common/learn/course-bar.mjs'
import { beatWords, pageAt, stopWords, whereWords } from '../web/app/imports/ui/components/presentations/learnMode.mjs'
import { mountLiveDeck } from '../web/app/imports/ui/components/presentations/livePresenter.mjs'

const phoneStepsOf = (entry) => {
  const { tour, slates } = compileCourse(entry.script, { path: entry.steps })
  return phoneTour(tour, Object.assign({}, ...slates.map((slate) => phoneSlate({ nodes: [] }, slate.boards).stops))).steps
}
const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const stopOf = (text) => String(text).match(/^Stop (\d+) of (\d+)/)?.slice(1).map(Number) || null
const runs = LIBRARY_COURSES.map((entry) => {
  const { tour } = forClient(compileCourse(entry.script, { path: entry.steps }))
  const quick = quickTour(tour, entry.script)
  return { slug: entry.slug, full: openingFirst(tour), quick: quick ? openingFirst(quick, { from: tour }) : null }
}).filter((r) => r.quick)

test('a lesson of more pages says which page this is: in a phone\'s counter, and in the words a screen reader hears', () => {
  const beats = [{ id: 'walk' }, { id: 'rest', rest: true }, { id: 'page-2', page: true }, { id: 'page-3', page: true }, { id: 'out' }]
  assert.deepEqual(beats.map((_, b) => pageAt(beats, b)), [null, { page: 1, pages: 3 }, { page: 2, pages: 3 }, { page: 3, pages: 3 }, null])
  assert.equal(pageAt([{ rest: true }, { id: 'out' }], 0), null, 'one page is no page')
  const place = { index: 5, count: 10, part: 0, parts: 1 }, title = { title: 'Roles' }
  assert.equal(whereWords(place, { page: pageAt(beats, 2), width: 390 }), 'page 2 of 3')
  assert.equal(whereWords(place, { page: null, width: 390 }), '6 of 10')
  assert.equal(whereWords(place, { page: pageAt(beats, 2), move: 2, moves: 5, width: 1440 }), 'Stop 6 of 10 · view 3 of 5')
  assert.equal(stopWords(title, 5, 10, { page: pageAt(beats, 1) }), 'Stop 6 of 10: Roles. Page 1 of 3.')
  assert.equal(beatWords(beats[2], title, pageAt(beats, 2)), 'The lesson goes on, page 2 of 3: Roles.')
  // every lesson of the library on a phone: no two of its pages say the same
  let turned = 0
  for (const entry of LIBRARY_COURSES) {
    for (const step of phoneStepsOf(entry)) {
      const played = playedBeats(step, { phone: true })
      const said = played.map((beat, b) => pageAt(played, b)).filter(Boolean).map((page) => whereWords(place, { page, width: 390 }))
      assert.equal(new Set(said).size, said.length, `${entry.slug} ${step.id}`)
      assert.equal(said.length, played.some((beat) => beat.page) ? played.filter((beat) => beat.page).length + 1 : 0, `${entry.slug} ${step.id}`)
      if (said.length) turned += 1
    }
  }
  assert.ok(turned > 50, `${turned} lessons of more pages`)
})

test('whereWords: the bar\'s words, a question and a camera move named, bare numbers on a phone, one extra part up to 1024', () => {
  const place = { index: 5, count: 10, part: 1, parts: 3 }
  assert.equal(whereWords(place, { move: 0, moves: 2, width: 1440 }), 'Stop 6 of 10 · question 2 of 3 · view 1 of 2')
  assert.equal(whereWords(place, { move: 0, moves: 2, width: 800 }), 'Stop 6 of 10 · question 2 of 3')
  assert.equal(whereWords({ index: 0, count: 10, part: 0, parts: 1 }, { move: 1, moves: 2, width: 800 }), 'Stop 1 of 10 · view 2 of 2')
  assert.equal(whereWords(place, { move: 0, moves: 2, width: 390 }), '6 of 10')
  assert.equal(whereWords({ index: 0, count: 15 }), 'Stop 1 of 15')
  assert.equal(whereWords({ count: 0 }), '')
  assert.equal(placeLabel(place), 'Stop 6 of 10, question 2 of 3')
})

test('every library quick run: the counter and the bar name the same stop of the same count, at most 15 screens', () => {
  assert.ok(runs.length >= 5, `library courses with a quick run: ${runs.length}`)
  let differs = 0
  for (const { slug, quick } of runs) {
    const steps = quick.steps
    // screens as played, each question its own (QUICK_LIMITS.screens lands with the polish-edges train; 15 until then)
    assert.ok(steps.length <= (QUICK_LIMITS.screens ?? 15), `${slug}: ${steps.length} screens`)
    assert.ok(groupedCount(steps) <= QUICK_LIMITS.max, `${slug}: ${groupedCount(steps)} stops`)
    if (groupedCount(steps) !== steps.length) differs += 1
    steps.forEach((_, index) => {
      const bar = courseBarModel({ tour: quick, index, grouped: true, minutes: 10 })
      const place = stopPlace(steps, index, true)
      const wide = whereWords(place, { width: 1440 })
      const barStop = stopOf(bar.line)
      assert.ok(barStop, `${slug} ${index}: bar line ${bar.line}`)
      assert.deepEqual(stopOf(wide), barStop, `${slug} ${index}: counter "${wide}" vs bar "${bar.line}"`)
      assert.deepEqual(stopOf(bar.place), barStop, `${slug} ${index}: the bar's own label "${bar.place}"`)
      // the track's aria label names the same stop count, never the segments' (r5 walk: "k of 15 reached" by "Stop k of 10")
      const track = trackLabel(bar)
      assert.deepEqual(stopOf(track.replace(/^Course steps: /, '')), barStop, `${slug} ${index}: track "${track}"`)
      assert.doesNotMatch(track, /reached/, `${slug} ${index}: track "${track}"`)
      if (groupedCount(steps) !== steps.length) assert.doesNotMatch(track, new RegExp(`\\b${steps.length}\\b`), `${slug} ${index}: track "${track}"`)
      assert.deepEqual(stopOf(bar.segments[index].label), barStop, `${slug} ${index}: segment label`)
      assert.equal(barStop[1], groupedCount(steps), `${slug}: the count is the stops a learner counts`)
      // a check's question is named the same on both
      const question = bar.line.match(/question \d+ of \d+/)?.[0] || null
      assert.equal(wide.match(/question \d+ of \d+/)?.[0] || null, question, `${slug} ${index}`)
      assert.equal(whereWords(place, { width: 390 }), `${barStop[0]} of ${barStop[1]}`)
    })
  }
  assert.ok(differs > 0, 'some quick run has a badge check of several questions (the case the walk hit)')
})

test('a full run counts every stop on both, as before', () => {
  for (const { slug, full } of runs.slice(0, 4)) {
    full.steps.forEach((_, index) => {
      const bar = courseBarModel({ tour: full, index, minutes: 40 })
      assert.deepEqual(stopOf(whereWords(stopPlace(full.steps, index, false), { width: 1440 })), [index + 1, full.steps.length], slug)
      assert.deepEqual(stopOf(bar.line), [index + 1, full.steps.length], slug)
    })
  }
})

async function mount(tour, { width = 1440, place = null } = {}) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="host"></div></body></html>')
  const host = dom.window.document.getElementById('host')
  Object.defineProperty(host, 'clientWidth', { value: width, configurable: true })
  Object.defineProperty(host, 'clientHeight', { value: 900, configurable: true })
  let vb = { x: 0, y: 0, width: 1000, height: 1000 }
  const slate = {
    canvas: { viewbox(...args) { if (!args.length || args[0] == null) return { ...vb }; const [x, y, w, h] = args; vb = { x, y, width: w, height: h }; return this } },
    nodes: { allNodes: [], one: () => null }, loadJSON: async () => {}, disablePanZoom() {}, enablePanZoom() {}, effect: () => true, destroy() {},
  }
  slate.camera = new Camera(slate)
  const Slatebox = { slate: function Facade() { this.init = async () => ({ v2: slate }) } }
  const player = await mountLiveDeck({
    host, Slatebox, slateJSON: { options: {}, nodes: [] }, deck: tour, reduced: true, name: 'Quick run', mode: 'learn',
    learn: { boards: [], attach: () => null, onAnswer: async () => true, ...(place && { place }) },
  })
  return { player, where: () => host.querySelector('[data-learn-where]').textContent }
}

test('the presenter\'s counter says the host\'s place: a quick run reads the bar\'s "Stop n of 10", never "n / 15"', async () => {
  const run = runs.find((r) => groupedCount(r.quick.steps) < r.quick.steps.length)
  const tour = run.quick
  const grouped = groupedCount(tour.steps)
  const s = await mount(tour, { place: (index) => stopPlace(tour.steps, index, true) })
  const last = tour.steps.length - 1
  for (const index of [0, last]) {
    await s.player.goTo(index, { instant: true, beat: 'rest' })
    const bar = courseBarModel({ tour, index, grouped: true, minutes: 10 })
    assert.deepEqual(stopOf(s.where()), stopOf(bar.line), `stop ${index}: "${s.where()}" under "${bar.line}"`)
    assert.doesNotMatch(s.where(), new RegExp(`/ ${tour.steps.length}\\b`))
  }
  assert.deepEqual(stopOf(s.where()), [grouped, grouped], 'the finale is the last stop of the grouped count')
  s.player.destroy()
  // a host that hands no place: every stop of the deck, in the same words
  const plain = await mount(tour)
  await plain.player.goTo(0, { instant: true, beat: 'rest' })
  assert.deepEqual(stopOf(plain.where()), [1, tour.steps.length])
  plain.player.destroy()
  // a phone: bare numbers, the same count
  const phone = await mount(tour, { width: 390, place: (index) => stopPlace(tour.steps, index, true) })
  await phone.player.goTo(0, { instant: true, beat: 'rest' })
  assert.equal(phone.where(), `1 of ${grouped}`)
  phone.player.destroy()
})

test('the course player hands the presenter the bar\'s place, grouped on the quick run', () => {
  const src = read('imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(src, /place: \(index\) => stopPlace\(tour\.steps, index, quickRun\)/)
  assert.match(src, /grouped: quickRun,/)
})
