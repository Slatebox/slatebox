// No callouts at a course stop (the owner, 2026-12-05: "these arrows are not needed - and the 'your view' node may not
// really be needed at all"). Every question or check stop the compiler draws, in both library courses as previews seed
// them and in any course the agent builds (the same compiler), is led by its question in the course's display type with
// the board right under it: no callout pill ("Your view", "Build it", "Era check", "Question 2 of 4") and no arrow. The
// course bar's breadcrumb and check strip name the stop and the question's number. One instruction per stop: the
// question asks, the board's own line says what to do, and nothing else on the plate says either again. The walked
// versions production seeds keep their callouts, byte for byte as they walked, until the reworks replace them.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import 'slateboxjs/workshops/behaviour'
import { LIBRARY_COURSES, WALKED_LIBRARY_VERSIONS, seededLibraryCourses } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compiledCourse } from '../web/app/server/learn/course-pack.mjs'
import { compileCourse, STATION_KINDS } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { DEFAULT_TYPE, scriptFromCourse } from '../web/app/imports/api/common/learn/course-script.mjs'
import { AI_2010_2026_CLASSIC, SECURITY_AWARENESS_CLASSIC } from './fixtures/classic-courses/index.mjs'
import { r2Script } from './learn-course-r2-fixture.mjs'

const PREVIEW = seededLibraryCourses('test').map((entry) => ({ name: `${entry.slug} (preview)`, out: compiledCourse(entry), type: entry.script?.type }))
// the compiler's default (what an agent-built course gets), on classic kinds and on every round 2 kind
const DEFAULT = [
  { name: 'classic AI, compiled as a new course', out: compileCourse(AI_2010_2026_CLASSIC.script, { path: AI_2010_2026_CLASSIC.steps }) },
  { name: 'classic security, compiled as a new course', out: compileCourse(SECURITY_AWARENESS_CLASSIC.script || scriptFromCourse(SECURITY_AWARENESS_CLASSIC), { path: SECURITY_AWARENESS_CLASSIC.steps }) },
  { name: 'round 2 fixture', out: compileCourse(r2Script(), { path: AI_2010_2026_CLASSIC.steps }) },
]
const within = (inner, outer) => inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height
const boardsOf = (out) => out.slates.flatMap((slate) => slate.boards.map((board) => ({ board, slate })))
const STOP_WORDS = /^(your turn|how sure\?|predict|check|reflect|era check|place it|estimate|your view|rank it|sort it|build it|your say|question \d+ of \d+)$/i

test('no compiled question or check stop draws a callout pill or an arrow: previews, the compiler\'s default and every round 2 kind', () => {
  let stations = 0
  for (const { name, out } of [...PREVIEW, ...DEFAULT]) {
    for (const slate of out.slates) {
      assert.equal(slate.nodes.some((n) => /__callout$/.test(n.id)), false, `${name}: no callout note on ${slate.key}`)
      assert.equal(slate.nodes.some((n) => STOP_WORDS.test(String(n.text || '').trim())), false, `${name}: no stop-kind word drawn as a note on ${slate.key}`)
      const prompts = new Set(slate.boards.map((b) => b.prompt))
      for (const b of slate.boards) prompts.add(b.prompt.replace(/-q\d+__prompt$/, '__prompt'))
      assert.equal(slate.lines.some((l) => prompts.has(l.to) || prompts.has(l.from)), false, `${name}: no line to a question on ${slate.key}`)
    }
    for (const { board } of boardsOf(out)) { assert.equal(Object.hasOwn(board, 'callout'), false, `${name}: ${board.id}`); stations++ }
    for (const stop of out.tour.steps) if (stop.gate) assert.equal(Object.hasOwn(stop.gate, 'callout'), false, `${name}: ${stop.id}'s gate points at no callout`)
  }
  assert.ok(stations > 100, `${stations} stations checked`)
})

test('the question leads its stop: the first note on its plate, in the course\'s display type, the board right under it, the stop framing both', () => {
  for (const { name, out, type } of PREVIEW) {
    const display = { ...DEFAULT_TYPE, ...(type || {}) }.display
    for (const { board, slate } of boardsOf(out)) {
      const plate = slate.nodes.find((n) => n.id === board.plate)
      const prompt = slate.nodes.find((n) => n.id === board.prompt)
      assert.ok(within(prompt, plate), `${name}: ${board.id}: the question is on its plate`)
      assert.equal(prompt.style.fontFamily, display, `${name}: ${board.id}: the course's display type`)
      assert.ok(prompt.style.fontSize >= 44, `${name}: ${board.id}: set as the lead (${prompt.style.fontSize})`)
      // nothing on the plate above or beside the question (no eyebrow, no pill): only the plate itself, the question and
      // the reveal slot (a predict's or an estimate's, under the board)
      const onPlate = slate.nodes.filter((n) => n.id !== plate.id && n.id !== prompt.id && within(n, plate))
      assert.deepEqual(onPlate.map((n) => n.id), board.reveal ? [board.reveal.note] : [], `${name}: ${board.id}: only its question and board`)
      assert.ok(prompt.y - plate.y <= 60 && prompt.x - plate.x <= 60, `${name}: ${board.id}: the question at the plate's top left`)
      assert.ok(prompt.width >= plate.width - 120, `${name}: ${board.id}: across the plate`)
      assert.ok(prompt.y + prompt.height <= board.origin.y, `${name}: ${board.id}: the board under it`)
      const stop = out.tour.steps.find((t) => t.gate?.component === board.id || t.boards?.includes(board.id)) || out.tour.steps.find((t) => t.id === board.stepId)
      assert.ok(stop && within(plate, stop.box), `${name}: ${board.id}: its stop frames the station`)
    }
  }
})

// What tells a learner what to do: a sentence that starts with one of these.
const DOING = /(^|[.?!:;]\s+)(drag|drop|put|place|mark|move|rank|sort|assemble|match|choose|pick|build|order|tap|click)\b/i
const instructionOf = (board) => (board.model.quiz?.questions?.length === 1 ? board.model.quiz.questions[0].prompt : board.model.title)
const said = (words, phrase) => new RegExp(`(^|\\W)${phrase.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\W|$)`).test(words.toLowerCase())

test('one instruction per stop: the question asks, the board\'s own line says what to do, and no header says either again', () => {
  for (const { name, out } of PREVIEW) {
    for (const { board, slate } of boardsOf(out)) {
      const heading = String(slate.nodes.find((n) => n.id === board.prompt).text)
      assert.doesNotMatch(heading, DOING, `${name}: ${board.id}: the question asks, the board says what to do ("${heading}")`)
      const instruction = String(instructionOf(board))
      // the headers a board draws around its instruction: the tray (it names what the instruction moves: "Your marker"),
      // and where the answer goes: an axis board's line, a ranking's ranked column (an answer's own columns are its
      // choices, not headers)
      const tray = board.model.quiz?.tray ?? (board.model.lanes.some((l) => l.id === 'tray') ? 'tray' : null)
      const lanes = board.model.lanes.filter((l) => l.id === tray || board.model.kind === 'axis' || board.kind === 'rank')
      for (const lane of lanes) {
        const header = lane.label
        assert.doesNotMatch(header, DOING, `${name}: ${board.id}: header "${header}" is a name, not a second instruction`)
        assert.equal(said(heading, header), false, `${name}: ${board.id}: header "${header}" repeats the question`)
        if (lane.id !== tray) assert.equal(said(instruction, header), false, `${name}: ${board.id}: header "${header}" says what "${instruction}" already says`)
      }
    }
  }
  // the spectrum's line no longer says "Where you stand" under "Drag your marker to where you stand"
  const spectrum = boardsOf(PREVIEW[0].out).find(({ board }) => board.kind === 'spectrum').board
  assert.equal(spectrum.model.title, 'Drag your marker to where you stand')
  assert.deepEqual(spectrum.model.lanes.map((l) => l.label), ['Your answer', 'Your marker'])
  assert.ok(Object.keys(STATION_KINDS).includes('spectrum'))
})

test('the walked versions keep their callouts, compiled byte for byte as they walked; production seeds the newest with none', () => {
  const walked = Object.values(WALKED_LIBRARY_VERSIONS)
  assert.equal(walked.length, 2)
  // owner-authorized PROD course flip (2026-12-06): production seeds what TEST serves, no callout pill or arrow anywhere
  // (before: the walked versions, callouts and all)
  for (const entry of seededLibraryCourses('prod')) {
    assert.ok(!walked.includes(entry), `${entry.slug}: production seeds the newest`)
    assert.ok(LIBRARY_COURSES.includes(entry), entry.slug)
    const out = compiledCourse(entry)
    assert.equal(JSON.stringify(out), JSON.stringify(PREVIEW.find((p) => p.name === `${entry.slug} (preview)`).out), `${entry.slug}: what TEST serves`)
    for (const { board } of boardsOf(out)) assert.equal(board.callout, undefined, `${entry.slug}: ${board.id} has no callout`)
  }
  for (const entry of walked) {
    const out = compiledCourse(entry)
    const script = entry.script || scriptFromCourse(entry)
    assert.equal(JSON.stringify(out), JSON.stringify(compileCourse(script, { path: entry.steps, callouts: true })), entry.slug)
    const boards = boardsOf(out)
    for (const { board, slate } of boards) {
      const callout = slate.nodes.find((n) => n.id === board.callout)
      assert.ok(callout?.text, `${entry.slug}: ${board.id} keeps its callout`)
      assert.ok(slate.lines.some((l) => l.from === board.callout && l.to === board.prompt), `${entry.slug}: ${board.id} keeps its arrow`)
    }
  }
  // previews seed the newest versions, compiled with no callouts
  for (const entry of LIBRARY_COURSES) assert.equal(walked.includes(entry), false, entry.slug)
})
