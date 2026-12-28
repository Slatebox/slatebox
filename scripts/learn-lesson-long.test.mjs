// A very long lesson is played to its last word. A lesson goes on page by page as beats of its stop (course-journey.mjs
// turnPages), and what is stored of a stop's beats is cleaned and bounded (cleanBeats). A bound too small would drop the
// last pages, words and all, and nobody would be told: the longest lessons the script's rules allow are followed here
// from the script to the stored deck, the stage and the words a screen reader hears.
//   node --import ./scripts/one-engine.mjs --test scripts/learn-lesson-long.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import { Camera } from 'slateboxjs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compileCourse } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { CODE_LIMITS, KEY_FACTS_MAX, SCRIPT_LIMITS, validateScript } from '../web/app/imports/api/common/learn/course-script.mjs'
import { cleanBeats } from '../web/app/imports/api/common/learn/course-journey.mjs'
import { mountLiveDeck } from '../web/app/imports/ui/components/presentations/livePresenter.mjs'
import { sanitizeBakedDeck } from '../web/app/server/methods/presentationDeck.mjs'
import { courseTourDeck } from '../web/app/server/learn/course-publish.mjs'

const LESSON = 'x-alphago'
const wait = (ms = 45) => new Promise((resolve) => setTimeout(resolve, ms))
/** Words of the longest length a script may write, no two texts alike. */
const longest = (name) => {
  let said = `${name}:`
  for (let i = 1; said.length < SCRIPT_LIMITS.text - 14; i += 1) said += ` ${name.toLowerCase()} word ${i}`
  return `${said}.`.slice(0, SCRIPT_LIMITS.text)
}

/** A library course with one lesson written as long as the rules allow. → { step as compiled, step as stored, its notes } */
function longLesson(change = {}) {
  const entry = LIBRARY_COURSES.find((e) => e.slug === 'ai-2010-2026')
  const script = structuredClone(entry.script)
  Object.assign(script.steps.find((s) => s.id === LESSON), {
    whatChanged: longest('Change'), whyItMattered: longest('Reason'),
    beforeAfter: { before: longest('Before'), after: longest('After') },
    keyFacts: Array.from({ length: KEY_FACTS_MAX }, (_, i) => longest(`Fact${i + 1}`)),
    ...change,
  })
  assert.deepEqual(validateScript(script, { path: entry.steps }).problems, [], 'a script the rules allow')
  const out = compileCourse(script, { path: entry.steps })
  const shareIds = Object.fromEntries(out.slates.map((s) => [s.key, `sh-${s.key}`]))
  const deck = sanitizeBakedDeck(courseTourDeck(out, { itemId: 'builtin-course-long', version: 1, shareIds }))
  const at = out.tour.steps.findIndex((s) => s.id === LESSON)
  const notes = out.slates.flatMap((s) => s.nodes).filter((n) => String(n.id).startsWith(`${LESSON}__`) && n.text)
  return { script, compiled: out.tour.steps[at], stored: deck.steps[at], notes }
}

const within = (n, b) => n.x >= b.x - 1 && n.x + n.width <= b.x + b.width + 1 && n.y >= b.y - 1 && n.y + n.height <= b.y + b.height + 1
/** The beats a person reads at: the lesson's first page, its further pages, and the push into its paper (why it mattered). */
const isPage = (b) => b.rest || b.page
const read = (beats) => beats.filter((b) => isPage(b) || (b.move === 'push' && b.after))

/** The presenter on a stage of 1440 by 900, playing the one stored stop. */
async function play(step) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="host"></div></body></html>')
  const host = dom.window.document.getElementById('host')
  Object.defineProperty(host, 'clientWidth', { value: 1440, configurable: true })
  Object.defineProperty(host, 'clientHeight', { value: 900, configurable: true })
  let view = { x: 0, y: 0, width: 1000, height: 1000 }
  const slate = {
    canvas: { viewbox(...args) { if (!args.length || args[0] == null) return { ...view }; const [x, y, width, height] = args; view = { x, y, width, height }; return this } },
    nodes: { allNodes: [], one: () => null }, loadJSON: async () => {}, disablePanZoom() {}, enablePanZoom() {}, effect: () => true, destroy() {},
  }
  slate.camera = new Camera(slate)
  const Slatebox = { slate: function Facade() { this.init = async () => ({ v2: slate }) } }
  const player = await mountLiveDeck({
    host, Slatebox, slateJSON: { options: {}, nodes: [] }, deck: { version: 5, steps: [step] }, reduced: true, name: 'A long lesson', mode: 'learn',
    learn: { boards: [], attach: () => null, onAnswer: async () => true },
  })
  return { player, seen: () => ({ ...view }), spoken: () => host.querySelector('[data-learn-spoken]').textContent }
}

/** Every text of the lesson stands whole on a page the stage shows, and each page is said by its number. */
async function playedToTheEnd({ script, compiled, stored, notes }) {
  const x = script.steps.find((s) => s.id === LESSON)
  const texts = [x.whatChanged, x.whyItMattered, x.beforeAfter.before, x.beforeAfter.after, ...x.keyFacts]
  const shown = await play(stored)
  const seen = [], said = []
  for (const beat of read(stored.beats)) {
    await shown.player.goTo(0, { instant: true, beat: beat.id })
    await wait()
    if (within(beat.box, shown.seen())) seen.push(beat.box)
    if (isPage(beat)) said.push(shown.spoken())
  }
  shown.player.destroy()
  const unseen = (list) => list.filter((n) => !seen.some((box) => within(n, box))).map((n) => n.text.slice(0, 12))
  for (const words of texts) {
    const own = notes.filter((n) => n.text === words.trim())
    assert.ok(own.length, `${words.slice(0, 12)} is drawn`)
    assert.ok(unseen(own).length < own.length, `${words.slice(0, 12)} comes on the stage, whole`)
  }
  // its paper or its code stands beside the pages and is read in the push after them
  const paper = notes.filter((n) => /__(?:specimen|code)__/.test(n.id))
  assert.ok(paper.length > 3, 'the paper or the code has words')
  assert.deepEqual(unseen(paper), [], 'every word of the paper or the code comes on the stage')
  // the last page by name: what a bound too small takes first
  const pages = compiled.beats.filter(isPage)
  const ending = notes.filter((n) => within(n, pages.at(-1).box))
  assert.ok(ending.length > 1, 'the last page has words')
  assert.deepEqual(unseen(ending), [], 'every word of the last page comes on the stage')
  assert.deepEqual(said.map((s) => s.match(/page (\d+) of (\d+)/i)?.slice(1).map(Number)), pages.map((_, i) => [i + 1, pages.length]), 'each page is said by its number, the last one too')
}

/** The most moves a script may give the camera before a lesson and after it (course-journey.mjs JOURNEY_LIMITS). */
const journey = { before: ['overview', { move: 'pan', target: 'rail', reason: 'follow' }, { move: 'zoom', target: 'pin', reason: 'detail' }], after: ['inspect', 'connect'] }

test('a lesson of ten beats is played to its last word: on the stage and in what is spoken', async () => {
  const long = longLesson({ journey })
  assert.equal(long.compiled.beats.length, 10, long.compiled.beats.map((b) => b.id).join(' '))
  await playedToTheEnd(long)
  assert.deepEqual(long.stored.beats.map((b) => b.id), long.compiled.beats.map((b) => b.id), 'the stored deck keeps all ten')
})

test('the eleventh beat is played too: a lesson never loses words because it is long', async () => {
  const lines = Array.from({ length: CODE_LIMITS.lines }, (_, i) => `line_${i + 1} = read(${i + 1})`)
  const long = longLesson({
    journey,
    code: { ...LIBRARY_COURSES.flatMap((e) => e.script.steps).find((s) => s.code).code, lines, highlight: undefined },
    artifacts: Array.from({ length: SCRIPT_LIMITS.artifacts }, (_, i) => ({ type: 'paper', title: `Source ${i + 1} of a long list, a report whose title runs over more than one line of its card, as titles of reports do`, org: 'Google DeepMind', date: '2016', url: `https://example.org/source-${i + 1}`, check: 'source' })),
  })
  assert.ok(long.compiled.beats.length > 10, long.compiled.beats.map((b) => b.id).join(' '))
  await playedToTheEnd(long)
  assert.deepEqual(long.stored.beats.map((b) => b.id), long.compiled.beats.map((b) => b.id))
})

test('a stored deck stays bounded, and past the most pages the last one shows all that is left', () => {
  const box = (i) => ({ x: 0, y: i * 100, width: 80, height: 90 })
  const page = (i) => ({ id: `page-${i + 2}`, move: 'pan', reason: 'detail', page: true, after: true, box: box(i + 1) })
  const rest = { id: 'rest', move: 'zoom', reason: 'arrive', rest: true, box: box(0) }
  const kept = cleanBeats([rest, ...Array.from({ length: 200 }, (_, i) => page(i)), { id: 'inspect', move: 'push', reason: 'detail', after: true, box: box(500) }])
  assert.ok(kept.length <= 40, `${kept.length} beats kept`)
  assert.equal(kept.at(-1).id, 'inspect', 'what comes after the pages is kept')
  for (let i = 0; i <= 200; i += 1) assert.ok(kept.filter(isPage).some((b) => within(box(i), b.box)), `page ${i + 1} is framed`)
  // moves of the camera hold no words of their own: they stay at ten
  const moves = Array.from({ length: 30 }, (_, i) => ({ id: `walk-${i}`, move: 'pan', reason: 'follow', box: box(i) }))
  assert.equal(cleanBeats([rest, ...moves]).length, 10)
})
