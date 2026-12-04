// A course IS a slate (course-compile.mjs + course-layout.mjs): the compiler turns a course script into real slates.
//   - pure and deterministic: the same script compiles to the same output, byte for byte, with no clock or chance;
//   - every interactive step becomes a smart component board, a callout joined to its prompt by a line, and a tour gate;
//   - the client output holds no answers: the keys (keys.mjs shape) and the releases (reveal, explanations) stay apart;
//   - the art is baked in as kitArtwork notes painted in each era's palette;
//   - AI 2010 to 2026 fits the size budget on one slate; past the budget a course splits per era, with drill stops;
//   - every stop id is unique and stable (script step ids), and so are board ids, scopes and note ids;
//   - every slate is drawn by the engine's own applier, every board is a valid engine workshop (E1's new rule kinds
//     and the wider tallied boards aside, each checked here against the shape E1 accepts), and the era backdrops are
//     tiled so each tile wholly holds what sits on it (the frame layer keeps every tile behind its notes).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import 'slateboxjs/workshops/behaviour'
import { gradeResponse, readResponseKeyEntry, validateWorkshop } from 'slateboxjs/workshops/model'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { scriptFromCourse, sceneTokens } from '../web/app/imports/api/common/learn/course-script.mjs'
import { kitArtwork } from '../web/app/imports/api/common/infographics/kit/index.mjs'
import {
  COURSE_BUDGET, STATION_KINDS, STATION_SIZES, checkGroups, compileCourse, forClient, sections, slateOperations,
} from '../web/app/imports/api/common/learn/course-compile.mjs'
import { axisLayout } from 'slateboxjs/boards/axis'
import { stationBoard } from '../web/app/imports/api/common/learn/course-stations.mjs'
import { ERA1_GROUP, R2_STEPS, r2Script } from './learn-course-r2-fixture.mjs'
import { NOTE_MAX, boardScope, isNoteId, noteId } from '../web/app/imports/api/common/learn/course-layout.mjs'

const AI = LIBRARY_COURSES.find((entry) => entry.slug === 'ai-2010-2026')
const SEC = LIBRARY_COURSES.find((entry) => entry.slug === 'security-awareness')
const COURSES = [
  { name: 'AI 2010 to 2026', entry: AI, script: AI.script },
  { name: 'Security awareness', entry: SEC, script: SEC.script || scriptFromCourse(SEC) },
]
const compile = (c, opts = {}) => compileCourse(c.script, { path: c.entry.steps, ...opts })
const BUILT = COURSES.map((c) => ({ ...c, out: compile(c) }))
const E1_RULES = new Set(['tally', 'reveal', 'write'])
const within = (inner, outer) => inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height
const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const nodeOf = (slate, id) => slate.nodes.find((n) => n.id === id)

// ---- pure and deterministic ----------------------------------------------------------------------------------------

test('compiling the same script twice gives identical output, byte for byte, for both courses', () => {
  for (const c of BUILT) {
    const again = compile(c)
    assert.equal(JSON.stringify(again), JSON.stringify(c.out), c.name)
    // a deep copy of the script compiles the same (nothing is read by identity or changed in place)
    const before = JSON.stringify(c.script)
    assert.equal(JSON.stringify(compileCourse(structuredClone(c.script), { path: structuredClone(c.entry.steps) })), JSON.stringify(c.out), c.name)
    assert.equal(JSON.stringify(c.script), before, `${c.name}: the script is not changed in place`)
  }
})

test('the compiler is pure: no Meteor, no clock, no chance, so it runs the same on the server and in the browser', () => {
  for (const file of ['course-compile.mjs', 'course-layout.mjs']) {
    const source = readFileSync(new URL(`../web/app/imports/api/common/learn/${file}`, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /from 'meteor\/|Meteor\./, file)
    assert.doesNotMatch(source, /Date\.now|new Date\(|Math\.random|crypto\./, file)
  }
})

// ---- every interactive step: a board, a callout and a gate ----------------------------------------------------------

test('every interactive step produces a smart component board, a callout joined to its prompt, and a tour gate', () => {
  for (const c of BUILT) {
    const interactive = c.script.steps.filter((s) => STATION_KINDS[s.kind])
    assert.ok(interactive.length >= 5, c.name)
    const all = c.out.slates.flatMap((s) => s.boards.map((b) => ({ ...b, slate: s })))
    // u08: each finale also carries its "Was this worth your time?" rating board (no script step of its own, never gated)
    const finales = c.script.steps.filter((s) => s.kind === 'finale')
    const ratings = all.filter((b) => b.role === 'rating')
    assert.equal(ratings.length, finales.length, `${c.name}: one rating board per finale`)
    for (const r of ratings) {
      const stop = c.out.tour.steps.find((t) => t.id === r.stepId)
      assert.equal(stop?.kind, 'finale', `${r.id} stands on its finale's stop`)
      assert.deepEqual(stop.boards, [r.id], `${r.id}: the finale stop's board takes answers there`)
      assert.equal(stop.gate, undefined, `${r.id}: rating never holds the learner`)
    }
    const boards = all.filter((b) => b.role !== 'rating')
    assert.equal(boards.length, interactive.length, `${c.name}: one board per interactive step`)
    for (const step of interactive) {
      const board = boards.find((b) => b.stepId === step.id)
      assert.ok(board, `${c.name}: ${step.id} has a board`)
      assert.equal(board.kind, STATION_KINDS[step.kind].kind, step.id)
      const callout = nodeOf(board.slate, board.callout)
      assert.ok(callout && callout.text, `${step.id}: its callout is a note with words`)
      assert.ok(nodeOf(board.slate, board.prompt), `${step.id}: its prompt is a note`)
      assert.ok(board.slate.lines.some((l) => l.from === board.callout && l.to === board.prompt), `${step.id}: a slate line joins callout and prompt`)
      const stop = c.out.tour.steps.find((t) => t.id === step.id)
      assert.deepEqual(stop.gate, { component: board.id, need: STATION_KINDS[step.kind].need, callout: board.callout }, step.id)
      assert.equal(stop.slate, board.slate.key, `${step.id}: the gate stop is on the board's slate`)
      // the stop frames the whole station, and the board sits on its plate
      const plate = nodeOf(board.slate, board.plate)
      assert.ok(within({ ...board.origin, width: board.footprint.width, height: board.footprint.height }, plate), `${step.id}: the board sits on its plate`)
      assert.ok(within(plate, stop.box), `${step.id}: the stop frames the station`)
    }
  }
})

test('the AI course plays every feedback kind as its smart component: quick poll, confidence scale, predict, check, reflect, era check', () => {
  const kinds = new Set(BUILT[0].out.slates.flatMap((s) => s.boards.map((b) => b.role || b.kind)))
  assert.deepEqual([...kinds].sort(), ['check', 'confidence-scale', 'era-check', 'predict', 'quick-poll', 'rating', 'reflect'])
  const board = (stepId) => BUILT[0].out.slates[0].boards.find((b) => b.stepId === stepId)
  // a poll counts the class with the tally rule; a confidence scale is five ordered columns beside its tray
  assert.deepEqual(board('q-start-poll').model.behaviour.rules.map((r) => [r.kind, r.show]), [['tally', 'after-answer']])
  assert.deepEqual(board('q-start-confidence').model.lanes.map((l) => l.label), ['You', '1 · Not at all', '2', '3', '4', '5 · Very well'])
  // predict: graded single choice plus the reveal rule naming its slot on the slate
  const predict = board('q-predict-alexnet')
  assert.deepEqual(predict.model.behaviour.rules.map((r) => r.kind), ['answer', 'reveal'])
  assert.deepEqual(predict.model.behaviour.rules[1].notes, [predict.reveal.note])
  assert.ok(nodeOf(BUILT[0].out.slates[0], predict.reveal.note), 'the reveal slot is a note on the slate')
  // reflect: the learner's own card, private, with its character limit
  assert.deepEqual(board('q-reflect-era-1').model.behaviour.rules.map((r) => [r.kind, r.card, r.maxChars, r.private]), [['write', 'words', 600, true]])
  // every board takes its era's palette: on a dark slate its columns, headers and hints are worked out from it
  const eraOf = new Map(AI.script.eras.map((e) => [e.id, e]))
  for (const b of BUILT[0].out.slates[0].boards) {
    const era = eraOf.get(AI.script.steps.find((s) => s.id === b.stepId).era)
    assert.deepEqual(b.model.appearance.palette, { ink: era.palette.ink, paper: era.palette.bg2, accent: era.palette.accent }, b.id)
  }
  // the era check is the course's own knowledge check, every question of it
  const era1 = AI.steps.find((s) => s.stepId === 'check-era-1')
  assert.equal(board('c-check-era-1').model.quiz.questions.length, era1.questions.length)
})

// ---- no answers in the client output -------------------------------------------------------------------------------

test('the client output contains no keys: answers, reveals and explanations stay on the server', () => {
  for (const c of BUILT) {
    const client = forClient(c.out)
    assert.deepEqual(Object.keys(client).sort(), ['courseId', 'slates', 'stats', 'tour', 'v'])
    const json = JSON.stringify(client)
    // what the lesson itself teaches is on the slate on purpose (a moment's facts and sources); an explanation that
    // only restates a fact the room shows gives nothing away, any other must stay on the server
    const taught = JSON.stringify(c.script.steps.filter((s) => !STATION_KINDS[s.kind]))
    let kept = 0
    for (const [boardId, release] of Object.entries(c.out.releases)) {
      if (release.reveal) { assert.ok(!json.includes(release.reveal), `${boardId}: the reveal is not in the client output`); kept++ }
      for (const words of Object.values(release.explain || {})) {
        if (taught.includes(words)) continue
        assert.ok(!json.includes(words), `${boardId}: an explanation is not in the client output`)
        kept++
      }
    }
    assert.ok(kept >= 3, `${c.name}: reveals and explanations are kept apart`)
    for (const slate of client.slates) {
      for (const board of slate.boards) {
        for (const rule of board.model.behaviour?.rules || []) {
          if (rule.kind !== 'answer') continue
          for (const q of rule.questions) assert.deepEqual(Object.keys(q).sort(), ['keyRef', 'qid', 'type'], `${board.id}: an answer rule names where its answer is kept, never the answer`)
        }
        // an order question's chips never start in the answer's order
        for (const q of board.model.quiz?.questions || []) {
          const key = Object.values(c.out.keys[slate.key]?.[board.id] || {}).find((k) => k.order && k.order.every((id) => q.cards.includes(id)))
          if (key) assert.notDeepEqual(board.model.cards.filter((card) => q.cards.includes(card.id)).map((card) => card.id), key.order, board.id)
        }
      }
    }
    // every graded board has its answers, kept the way keys.mjs keeps them: { [slateId]: { [boardId]: { [keyRef]: entry } } }
    for (const slate of c.out.slates) {
      for (const board of slate.boards.filter((b) => ['predict', 'quiz'].includes(b.kind))) {
        const keys = c.out.keys[slate.key]?.[board.id]
        assert.ok(keys, `${c.name}: ${board.id} has its answers`)
        const refs = board.model.behaviour.rules.find((r) => r.kind === 'answer').questions.map((q) => q.keyRef)
        assert.deepEqual(Object.keys(keys).sort(), [...refs].sort(), board.id)
        for (const ref of refs) assert.match(ref, /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/)
      }
    }
  }
  // the keys grade as the script says: AlexNet's top-5 error was about 15%, the second choice
  const ai = BUILT[0].out
  const predict = ai.slates[0].boards.find((b) => b.stepId === 'q-predict-alexnet')
  assert.deepEqual(ai.keys[ai.slates[0].key][predict.id], { 'k-q1': { lane: 'c2' } })
  assert.equal(predict.model.lanes.find((l) => l.id === 'c2').label, 'About 15%')
  assert.match(ai.releases[predict.id].reveal, /15\.3%/)
})

test('an order or match chip\'s id and tray place say nothing of the answer, and the keys follow the ids', () => {
  let seen = 0
  for (const c of BUILT) {
    for (const slate of c.out.slates) {
      for (const board of slate.boards) {
        const rule = board.model.behaviour?.rules?.find((r) => r.kind === 'answer')
        for (const q of rule?.questions || []) {
          if (q.type !== 'order' && q.type !== 'match') continue
          seen++
          const stage = board.model.quiz.questions.find((s) => s.qid === q.qid)
          const key = c.out.keys[slate.key][board.id][q.keyRef]
          const keyed = q.type === 'order' ? key.order : Object.keys(key.pairs)
          // buildQuizBoard names them by place (q1-i1 first, q1-m1 the first pair): a reader of the slate had the key
          for (const id of stage.cards) assert.doesNotMatch(id, /^q\d+-[im]\d+$/, `${board.id}: ${id} is named by its place`)
          assert.deepEqual([...keyed].sort(), [...stage.cards].sort(), `${board.id} ${q.qid}: the key names the board's chips`)
          // the tray holds them in the order of their names, which carry no place
          const tray = board.model.cards.filter((card) => stage.cards.includes(card.id)).map((card) => card.id)
          assert.deepEqual(tray, [...tray].sort(), board.id)
          // each chip keeps its words
          for (const card of board.model.cards.filter((x) => stage.cards.includes(x.id))) assert.ok(card.label && card.laneId === 'answers', card.id)
        }
      }
    }
  }
  assert.ok(seen >= 2, 'the AI course\'s era checks ask order and match questions')
})

test('every slate line paints over the notes it is drawn on: holders come first, as the engine\'s line layer reads them', () => {
  // the engine paints frames, then lines, then every other note; a frame is a note in the leading run of notes that
  // each hold a note drawn after them (slateboxjs core/lineLayer.ts firstNoteOverLines)
  const holds = (o, i) => o !== i && o.width * o.height > i.width * i.height && o.x <= i.x && o.y <= i.y && o.x + o.width >= i.x + i.width && o.y + o.height >= i.y + i.height
  for (const c of [...BUILT, { name: 'AI split', out: compile(COURSES[0], { split: 'era' }) }]) {
    for (const slate of c.out.slates) {
      const N = slate.nodes
      let first = N.length
      for (let i = 0; i < N.length; i++) {
        let frame = false
        for (let j = i + 1; j < N.length && !frame; j++) frame = holds(N[i], N[j])
        if (!frame) { first = i; break }
      }
      for (const line of slate.lines) {
        const a = nodeOf(slate, line.from), b = nodeOf(slate, line.to)
        const cover = N.slice(first).find((n) => n.style.opacity !== 0 && (holds(n, a) || holds(n, b)))
        assert.ok(!cover, `${c.name} ${slate.key}: the line ${line.from} -> ${line.to} is painted over by ${cover?.id}`)
      }
    }
  }
})

// ---- the art -------------------------------------------------------------------------------------------------------

test('the art is baked in as kitArtwork notes, each in its era\'s palette', () => {
  for (const c of BUILT) {
    const slate = c.out.slates[0]
    const eraOf = new Map(c.script.eras.map((e) => [e.id, e]))
    let checked = 0
    for (const step of c.script.steps) {
      const scene = step.hero?.scene
      if (!scene || !['chapter', 'exhibit'].includes(step.kind)) continue
      const note = slate.nodes.find((n) => n.id === noteId(step.id, step.kind === 'chapter' ? 'scene' : 'art'))
      const expected = kitArtwork(scene, sceneTokens(eraOf.get(step.era).palette))
      if (!expected) continue
      assert.ok(note, `${c.name}: ${step.id} has its art note`)
      assert.deepEqual(note.style.artwork, expected, step.id)
      checked++
    }
    assert.ok(checked >= 5, c.name)
    for (const n of slate.nodes.filter((item) => item.style?.artwork)) assert.equal(typeof n.style.artwork.svg, 'string')
  }
})

// ---- the size budget and the per-era split -------------------------------------------------------------------------

test('AI 2010 to 2026 compiles within the size budget, on one slate', () => {
  const { out } = BUILT[0]
  assert.equal(out.slates.length, 1)
  assert.equal(out.stats.split, 'none')
  assert.deepEqual(out.stats.over, [])
  const [row] = out.stats.slates
  for (const [limit, max] of Object.entries(COURSE_BUDGET)) assert.ok(row[limit] <= max, `${limit}: ${row[limit]} of ${max}`)
  // 23 interactive steps' boards and the finale's rating board (u08)
  assert.ok(row.boards === 24 && row.steps === out.tour.steps.length)
})

test('going over the budget splits the course per era automatically: an overview with doors, a slate per era, drill stops', () => {
  const tight = { ...COURSE_BUDGET, drawn: 700 }
  const out = compile(COURSES[0], { budget: tight })
  assert.equal(out.stats.split, 'era')
  assert.deepEqual(out.stats.over, [], 'each slate of the split course is within the budget')
  const root = out.slates[0]
  assert.equal(root.up, null)
  assert.deepEqual(out.slates.slice(1).map((s) => [s.key, s.up]), [['era-1', root.key], ['era-2', root.key], ['era-3', root.key]])
  // the opening and closing stay on the overview; every moment, board and answer moved with its era
  for (const era of ['era-1', 'era-2', 'era-3']) {
    const slate = out.slates.find((s) => s.key === era)
    const steps = AI.script.steps.filter((s) => s.era === era)
    for (const s of steps) assert.equal(out.tour.steps.find((t) => t.id === s.id).slate, era, s.id)
    for (const b of slate.boards) assert.ok(out.keys[era]?.[b.id] || !['predict', 'quiz'].includes(b.kind), b.id)
    assert.ok(nodeOf(root, noteId(era, 'door')), `${era}: its door is on the overview`)
  }
  // the tour changes slate only by drilling through a door, in and out
  const tour = out.tour.steps
  for (let i = 1; i < tour.length; i++) {
    if (tour[i].slate === tour[i - 1].slate) continue
    assert.equal(tour[i].via, 'drill', tour[i].id)
    assert.deepEqual([tour[i].drill.from, tour[i].drill.to], [tour[i - 1].slate, tour[i].slate], tour[i].id)
    assert.ok(nodeOf(root, tour[i].drill.note), `${tour[i].id}: drills through a door note on the overview`)
    assert.ok(tour[i].drill.from === root.key || tour[i].drill.to === root.key, 'every drill is between the overview and one era')
  }
  // the same stops as the one-slate course, plus the doors
  const single = BUILT[0].out.tour.steps.map((t) => t.id)
  assert.deepEqual(tour.map((t) => t.id).filter((id) => !/~(door|back|end)$/.test(id)), single)
})

test('a split can be asked for, and a course too small to need one stays on one slate', () => {
  assert.equal(compile(COURSES[1]).slates.length, 1)
  const out = compile(COURSES[1], { split: 'era' })
  assert.deepEqual(out.slates.map((s) => s.key), ['security-awareness', 'course'])
  assert.equal(compile(COURSES[0], { budget: { ...COURSE_BUDGET, drawn: 10 }, split: 'never' }).slates.length, 1)
})

// ---- stable ids ------------------------------------------------------------------------------------------------------

test('every stop id is unique, every script step is a stop under its own id, and derived stops are marked', () => {
  for (const c of BUILT) {
    const ids = c.out.tour.steps.map((t) => t.id)
    assert.equal(new Set(ids).size, ids.length, c.name)
    for (const step of c.script.steps) assert.equal(ids.filter((id) => id === step.id).length, 1, `${c.name}: ${step.id} is one stop`)
    for (const id of ids.filter((item) => !c.script.steps.some((s) => s.id === item))) assert.match(id, /^(~overview|~map|[A-Za-z0-9_-]+~(frame|door|back)|~end)$/, id)
    assert.equal(c.out.tour.version, 5)
    for (const t of c.out.tour.steps) {
      for (const k of ['x', 'y', 'width', 'height']) assert.ok(Number.isFinite(t.box[k]), `${t.id} box`)
      assert.equal(t.lit, 'all')
    }
  }
})

test('ids are stable: adding a step leaves every other stop, board, scope and note id as it was', () => {
  const base = BUILT[0].out
  const steps = [...AI.script.steps]
  const at = steps.findIndex((s) => s.id === 'x-gpt2')
  steps.splice(at, 0, { id: 'q-poll-new', pathStepId: 'gpt2', era: 'era-2', kind: 'poll', title: 'Quick poll', interactionId: 'q-poll-new', prompt: 'Which would you read first?', options: ['The paper', 'The blog post'] })
  const next = compileCourse({ ...AI.script, steps }, { path: AI.steps })
  const stops = new Set(next.tour.steps.map((t) => t.id))
  for (const t of base.tour.steps) assert.ok(stops.has(t.id), t.id)
  const boardsOf = (out) => new Map(out.slates.flatMap((s) => s.boards.map((b) => [b.stepId, [b.id, b.scope]])))
  const before = boardsOf(base), after = boardsOf(next)
  for (const [stepId, ids] of before) assert.deepEqual(after.get(stepId), ids, stepId)
  const nodes = new Set(next.slates[0].nodes.map((n) => n.id))
  for (const n of base.slates[0].nodes) assert.ok(nodes.has(n.id), n.id)
  // ids are what the engine takes
  for (const n of next.slates[0].nodes) assert.ok(isNoteId(n.id), n.id)
  assert.equal(noteId('a'.repeat(64), 'callout'), noteId('a'.repeat(64), 'callout'))
  assert.ok(isNoteId(noteId('a'.repeat(64), 'callout')))
  assert.notEqual(noteId('a'.repeat(63) + 'b', 'x'), noteId('a'.repeat(63) + 'c', 'x'))
  assert.match(boardScope('q-start-poll'), /^[a-z0-9]{1,12}$/)
})

// ---- what the engine draws ------------------------------------------------------------------------------------------

test('every compiled slate is drawn by the engine\'s own applier: every note and line is one it accepts', () => {
  for (const c of [...BUILT, { name: 'AI split', out: compile(COURSES[0], { split: 'era' }) }]) {
    for (const slate of c.out.slates) {
      const ops = slateOperations(slate)
      let doc = { options: { name: slate.title }, nodes: [] }
      for (let i = 0; i < ops.length; i += 50) doc = applyPlanToJSON(doc, { message: 'test', operations: ops.slice(i, i + 50) }, { userMessage: 'test', requireMatches: true }).slate
      assert.equal(doc.nodes.length, slate.nodes.length, `${c.name} ${slate.key}`)
      const lines = doc.nodes.reduce((sum, n) => sum + (n.relationships?.associations?.length || 0), 0)
      assert.ok(lines >= slate.lines.length, `${c.name} ${slate.key}: its lines`)
      for (const n of slate.nodes) assert.ok(n.width <= NOTE_MAX && n.height <= NOTE_MAX && n.style.locked === true, n.id)
      assert.ok(doc.nodes.every((n) => n.options.isLocked === true), `${c.name} ${slate.key}: every note is locked`)
    }
  }
})

test('every board is an engine workshop; E1\'s rule kinds and wider tallied boards keep the shape E1 accepts', () => {
  for (const c of BUILT) {
    for (const slate of c.out.slates) {
      for (const board of slate.boards) {
        const rules = board.model.behaviour?.rules || []
        for (const rule of rules.filter((r) => E1_RULES.has(r.kind))) {
          if (rule.kind === 'tally') assert.deepEqual([rule.show], ['after-answer'])
          if (rule.kind === 'reveal') { assert.equal(rule.after, 'answer'); assert.ok(rule.notes.length >= 1 && rule.notes.length <= 8); for (const id of rule.notes) assert.ok(nodeOf(slate, id), id) }
          if (rule.kind === 'write') {
            assert.equal(rule.private, true); assert.ok(rule.maxChars >= 20 && rule.maxChars <= 2000)
            assert.ok(board.model.cards.some((card) => card.id === rule.card) && !board.model.quiz, `${board.id}: the written card is the board's own, not a chip`)
          }
        }
        const known = { ...board.model, behaviour: { ...board.model.behaviour, rules: rules.filter((r) => !E1_RULES.has(r.kind)) } }
        if (board.model.lanes.length === 1) {
          // a one-column board is E1's write board: its only card is the one written in
          assert.ok(rules.some((r) => r.kind === 'write') && board.model.cards.length === 1, board.id)
        } else if (board.model.lanes.length <= 5) {
          assert.doesNotThrow(() => validateWorkshop(known), `${c.name}: ${board.id}`)
        } else {
          // a five-point scale beside its tray: E1 lets a quiz board keep its tray beside 5 columns (a confidence scale
          // tallies the class; the finale's rating board (u08) keeps no tally: a learner's rating is their own)
          assert.ok((rules.some((r) => r.kind === 'tally') || (board.role === 'rating' && !rules.length)) && board.model.lanes.length <= 6 && board.model.quiz.questions.every((q) => q.lanes.length <= 5), board.id)
          const lanes = board.model.lanes.slice(0, 5).map((l) => l.id)
          assert.doesNotThrow(() => validateWorkshop({ ...known, lanes: board.model.lanes.slice(0, 5), quiz: { ...known.quiz, questions: known.quiz.questions.map((q) => ({ ...q, lanes: q.lanes.filter((id) => lanes.includes(id)).slice(0, 4) })) } }), board.id)
        }
        assert.match(board.scope, /^[a-z0-9]{1,12}$/)
      }
    }
  }
})

test('the era backdrop is tiled along the gutters: every note and board sits wholly on one tile, so none is painted over', () => {
  for (const c of [...BUILT, { name: 'AI split', out: compile(COURSES[0], { split: 'era' }) }]) {
    for (const slate of c.out.slates) {
      const tiles = slate.nodes.filter((n) => /__frame(-\d+)?$/.test(n.id))
      assert.ok(tiles.length >= slate.frames.length)
      for (const t of tiles) assert.ok(t.width <= NOTE_MAX && t.height <= NOTE_MAX, t.id)
      const held = (box) => tiles.some((t) => within(box, t))
      for (const n of slate.nodes) if (!tiles.includes(n)) assert.ok(held(n), `${c.name} ${slate.key}: ${n.id} sits wholly on one tile`)
      for (const b of slate.boards) assert.ok(held({ x: b.origin.x, y: b.origin.y - 64, width: b.footprint.width, height: b.footprint.height + 64 }), `${b.id}`)
      // a tile's colors carry on into the next: the gradient has no seam
      const byRow = new Map()
      for (const t of tiles) { const k = t.id.replace(/-\d+$/, '') + ':' + t.y; if (!byRow.has(k)) byRow.set(k, []); byRow.get(k).push(t) }
      for (const row of byRow.values()) {
        row.sort((a, b) => a.x - b.x)
        for (let i = 1; i < row.length; i++) {
          const gap = row[i].x - (row[i - 1].x + row[i - 1].width)
          assert.ok(gap <= 0, `${row[i].id}: tiles meet or overlap, never leave a gap`)
          if (gap >= -4) assert.equal(row[i].style.fillGradient.stops[0].color, row[i - 1].style.fillGradient.stops[1].color)
        }
      }
    }
  }
})

test('nothing on a slate is drawn over anything else: rooms, stations, chapters and cards each keep their own place', () => {
  for (const c of BUILT) {
    for (const slate of c.out.slates) {
      const blocks = slate.nodes.filter((n) => /__(room|plate|card|door)$/.test(n.id) && !/__src\d+__card$/.test(n.id))
      for (let i = 0; i < blocks.length; i++) for (let j = i + 1; j < blocks.length; j++) assert.ok(!overlap(blocks[i], blocks[j]), `${blocks[i].id} / ${blocks[j].id}`)
      // and the sections sit side by side, frames apart
      const frames = slate.frames.map((f) => f.box)
      for (let i = 1; i < frames.length; i++) assert.ok(frames[i].x >= frames[i - 1].x + frames[i - 1].width)
    }
  }
})

test('the copy is the course\'s own words in plain case (caps are a text transform), and no control is dead', () => {
  for (const c of BUILT) {
    for (const slate of c.out.slates) {
      for (const n of slate.nodes) {
        if (n.style.textTransform === 'uppercase') assert.notEqual(n.text, n.text.toUpperCase(), `${n.id}: written in plain case`)
      }
      // the one note that looks like a button is the certificate claim, which the player wires (slate.claims)
      for (const id of slate.claims) assert.ok(nodeOf(slate, id), id)
      for (const v of slate.media) assert.ok(nodeOf(slate, v.note).media.url.startsWith('https://www.youtube.com/'), v.note)
    }
  }
  // the sections of the AI course: the opening, three eras and the closing
  assert.deepEqual(sections(AI.script).map((s) => s.era.id), ['opening', 'era-1', 'era-2', 'era-3', 'opening'])
})

test('the course needs the whole script (its answers): a script that breaks its schema is refused', () => {
  assert.throws(() => compileCourse({ ...AI.script, steps: AI.script.steps.map((s) => (s.id === 'q-start-poll' ? { ...s, options: ['Only one'] } : s)) }, { path: AI.steps }), /compileCourse: the script has problems/)
  assert.throws(() => compileCourse(SEC.script || scriptFromCourse(SEC), { path: [] }), /has no questions/)
})

// ---- round 2: the interactions that teach better than a column (course-interactions-r2, unit A3) --------------------
//   - every round 2 step becomes its catalog's smart component (timeline, estimate, spectrum, rank, tree, pipeline) at
//     its natural size, with a callout joined to its prompt and a tour stop; every board is a valid engine workshop;
//   - its keys are the engine's answer contract: read by readResponseKeyEntry, and the right answer grades full marks;
//   - no truth (a chip's date, an estimate's number, a tree's parents, a pipeline's slots and captions) is in the
//     client output; release.truth names the key the server draws the truth from once answered;
//   - an era check of round 2 questions is a check group: a two-column grid of boards in the check room, a tour stop
//     per board, the gate on the last, the pass mark over the group's summed points;
//   - steps the round 2 kinds do not touch compile exactly as before.

const R2 = { name: 'AI 2010 to 2026 with round 2', entry: AI, script: r2Script() }
const R2_OUT = compile(R2)
const r2Board = (stepId) => R2_OUT.slates.flatMap((s) => s.boards.map((b) => ({ ...b, slate: s }))).find((b) => b.stepId === stepId && !b.checkStepId)

test('round 2: compiling the same script twice gives identical output, and the script is not changed', () => {
  const before = JSON.stringify(R2.script)
  assert.equal(JSON.stringify(compile(R2)), JSON.stringify(R2_OUT))
  assert.equal(JSON.stringify(compileCourse(structuredClone(R2.script), { path: structuredClone(AI.steps) })), JSON.stringify(R2_OUT))
  assert.equal(JSON.stringify(R2.script), before)
  const source = readFileSync(new URL('../web/app/imports/api/common/learn/course-stations.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /from 'meteor\/|Meteor\./)
  assert.doesNotMatch(source, /Date\.now|new Date\(|Math\.random|crypto\./)
})

test('round 2: each kind is its catalog\'s smart component at its natural size, on its plate, with its callout and stop', () => {
  const words = { timeline: 'Place it', estimate: 'Estimate', spectrum: 'Your view', rank: 'Rank it', tree: 'Sort it', pipeline: 'Build it' }
  for (const [kind, step] of Object.entries(R2_STEPS)) {
    const board = r2Board(step.id)
    assert.ok(board, step.id)
    assert.equal(board.kind, kind, `${step.id}: the catalog's own kind`)
    assert.equal(STATION_KINDS[kind].kind, kind)
    assert.equal(nodeOf(board.slate, board.callout).text, words[kind])
    assert.ok(board.slate.lines.some((l) => l.from === board.callout && l.to === board.prompt), `${step.id}: callout joined to its prompt`)
    assert.equal(nodeOf(board.slate, board.prompt).text, step.prompt)
    assert.equal(board.interactionId, step.interactionId)
    assert.equal(board.teaches, step.teaches)
    // natural sizes: a line is a 1600 wide strip (rows add 140 each), a ranking or a tree 760 by 120 + 96 a card (at
    // least: the engine's own measure wins when larger), a pipeline as wide as its slots
    const n = board.model.cards.length
    if (['timeline', 'estimate', 'spectrum'].includes(kind)) {
      assert.equal(board.model.kind, 'axis')
      // at least the natural strip, and at least what the axis kit draws (an estimate's room for the class's spread)
      const drawn = axisLayout(board.model)
      assert.equal(board.footprint.width, Math.max(STATION_SIZES.axis.width, drawn.width), step.id)
      assert.equal(board.footprint.height, Math.max(STATION_SIZES.axis.height + (board.model.axis.rows?.length || 0) * STATION_SIZES.axis.row, drawn.height), step.id)
      assert.ok(drawn.histTop === null || kind !== 'timeline', 'a timeline keeps no room for a spread')
    } else if (kind === 'pipeline') {
      assert.ok(board.footprint.width >= STATION_SIZES.pipeline.pad + step.slots.length * STATION_SIZES.pipeline.pitch && board.footprint.height >= STATION_SIZES.pipeline.height, step.id)
    } else {
      assert.ok(board.footprint.width >= STATION_SIZES.tall.width && board.footprint.height >= STATION_SIZES.tall.top + n * STATION_SIZES.tall.per, `${step.id}: ${JSON.stringify(board.footprint)}`)
      if (kind === 'tree') assert.ok(board.footprint.width >= STATION_SIZES.tree.tray + step.cards.length * STATION_SIZES.tree.leaf, `${step.id}: room for every card on one row`)
    }
    const plate = nodeOf(board.slate, board.plate)
    assert.ok(within({ ...board.origin, width: board.footprint.width, height: board.footprint.height }, plate), `${step.id}: the board sits on its plate`)
    const stop = R2_OUT.tour.steps.find((t) => t.id === step.id)
    assert.deepEqual(stop.gate, { component: board.id, need: 'answered', callout: board.callout }, `${step.id}: a step on its own is practice, never held against the learner`)
    assert.ok(within(plate, stop.box), `${step.id}: the stop frames the station`)
  }
  // an estimate with a reveal gets its reveal slot, named by its reveal rule with the truth
  const est = r2Board('q-r2-estimate')
  const reveal = est.model.behaviour.rules.find((r) => r.kind === 'reveal')
  assert.deepEqual([reveal.after, reveal.truth, reveal.notes], ['answer', true, [est.reveal.note]])
  assert.ok(nodeOf(est.slate, est.reveal.note))
  // a paired spectrum names its earlier one; a reflection taken to the retro says so
  assert.equal(r2Board('q-r2-spectrum-end').pairsWith, 'q-r2-spectrum')
  assert.equal(r2Board('q-r2-spectrum').pairsWith, undefined)
})

test('round 2: every board is a valid engine workshop, and its keys are the engine\'s answer contract', () => {
  const responses = {
    place: (key) => ({ t: 'values', at: { ...key.at } }),
    estimate: (key) => ({ t: 'values', at: { guess: key.value } }),
    rank: (key) => ({ t: 'order', order: [...key.order] }),
    tree: (key) => ({ t: 'parents', parent: { ...key.parent } }),
    slot: (key) => ({ t: 'placements', placements: Object.entries(key.slot).map(([laneId, cardId]) => ({ cardId, laneId, index: 0 })) }),
  }
  let graded = 0
  for (const slate of R2_OUT.slates) {
    for (const board of slate.boards.filter((b) => ['timeline', 'estimate', 'spectrum', 'rank', 'tree', 'pipeline'].includes(b.kind))) {
      assert.doesNotThrow(() => validateWorkshop(board.model), board.id)
      const rule = board.model.behaviour.rules.find((r) => r.kind === 'answer')
      const keys = R2_OUT.keys[slate.key]?.[board.id]
      if (!rule) { assert.equal(keys, undefined, `${board.id}: no answer rule, no key`); continue }
      assert.deepEqual(Object.keys(keys).sort(), rule.questions.map((q) => q.keyRef).sort(), board.id)
      for (const q of rule.questions) {
        assert.doesNotThrow(() => readResponseKeyEntry(board.model, q, keys[q.keyRef]), board.id)
        const right = gradeResponse(board.model, responses[q.type](keys[q.keyRef]), keys)
        assert.equal(right.score, right.max, `${board.id}: the right answer earns every point`)
        assert.ok(right.perQuestion.every((r) => r.correct && r.truth), board.id)
        graded++
      }
      assert.equal(R2_OUT.releases[board.id].truth, rule.questions[0].type, `${board.id}: the release names the key the truth is drawn from`)
    }
  }
  assert.ok(graded >= 7, `${graded} keyed round 2 boards graded`)
  // a wrong timeline earns partial points, never all of them
  const tl = r2Board('q-r2-timeline')
  const key = R2_OUT.keys[tl.slate.key][tl.id]
  const off = gradeResponse(tl.model, { t: 'values', at: { watson: 2012, alexnet: 2012, gans: 2016, alphago: 2016 } }, key)
  assert.ok(off.score > 0 && off.score < off.max)
})

test('round 2: a pipeline\'s tray is the same whichever slot takes which piece (no shuffle anyone can undo)', () => {
  // the engine's pipeline shuffles by a fixed stride of the piece count, so a tray in that order hands anyone who can
  // read the slate its slots; the tray must not move when only the answer does
  const base = R2_STEPS.pipeline
  const trayOf = (step) => stationBoard(step, {}).model.cards.map((c) => c.id)
  const swap = { text: 'use', ship: null, rules: 'data' }
  const moved = { ...base, pieces: base.pieces.map((pc) => ({ ...pc, slot: Object.hasOwn(swap, pc.id) ? swap[pc.id] : pc.slot })) }
  assert.notDeepEqual(stationBoard(moved, {}).keys, stationBoard(base, {}).keys)
  assert.deepEqual(trayOf(moved), trayOf(base))
  const board = stationBoard(base, {}).model
  assert.deepEqual(board.quiz.questions[0].cards, board.cards.filter((c) => c.laneId === board.quiz.tray).map((c) => c.id))
})

test('round 2: no truth reaches the client, and a tray never lists its cards in the answer\'s order', () => {
  const client = JSON.stringify(forClient(R2_OUT))
  for (const slate of R2_OUT.slates) {
    for (const board of slate.boards) {
      if (board.model.kind === 'axis') {
        const locked = new Set(board.model.behaviour.rules.filter((r) => r.kind === 'locked').flatMap((r) => r.cards))
        for (const card of board.model.cards) if (!locked.has(card.id)) assert.ok(card.at === undefined && card.laneId === 'tray', `${board.id}: ${card.id} waits in the tray`)
      }
      if (board.model.kind === 'nest') for (const card of board.model.cards.filter((c) => c.laneId === 'tray')) assert.equal(card.parentId, undefined, `${board.id}: ${card.id}`)
      for (const q of board.model.behaviour.rules.find((r) => r.kind === 'answer')?.questions || []) assert.deepEqual(Object.keys(q).sort(), ['keyRef', 'qid', 'type'], board.id)
      const keys = R2_OUT.keys[slate.key]?.[board.id] || {}
      for (const entry of Object.values(keys)) {
        for (const caption of Object.values(entry.captions || {})) assert.ok(!client.includes(caption), `${board.id}: a caption is shown only once answered`)
        if (entry.order) assert.notDeepEqual(board.model.cards.filter((c) => entry.order.includes(c.id)).map((c) => c.id), entry.order, board.id)
        if (entry.slot) assert.notDeepEqual(board.model.cards.filter((c) => Object.values(entry.slot).includes(c.id)).map((c) => c.id), Object.values(entry.slot), board.id)
      }
    }
  }
  assert.ok(!client.includes('175000000000') && !client.includes('1.75e11'), 'the estimate\'s answer stays on the server')
  for (const release of Object.values(R2_OUT.releases)) if (release.reveal) assert.ok(!client.includes(release.reveal))
  // the timeline's dates are only in the key
  const tl = r2Board('q-r2-timeline')
  assert.deepEqual(R2_OUT.keys[tl.slate.key][tl.id], { 'k-q1': { at: { watson: 2011, alexnet: 2012, gans: 2014, alphago: 2016 }, tolerance: { full: 0, half: 1 } } })
})

test('round 2: an era check of round 2 questions is a check group: a board per question, a stop per board, the gate on the last', () => {
  const step = R2.script.steps.find((s) => s.id === 'c-check-era-1')
  const slate = R2_OUT.slates[0]
  const members = slate.boards.filter((b) => b.checkStepId === step.id)
  assert.equal(members.length, ERA1_GROUP.length)
  assert.deepEqual(members.map((b) => b.kind), ['timeline', 'quiz', 'tree', 'pipeline'])
  for (const [i, b] of members.entries()) {
    assert.equal(b.role, 'era-check', b.id)
    assert.equal(b.stepId, step.id, `${b.id} stands for the era check`)
    assert.equal(b.pathStepId, 'check-era-1')
    assert.deepEqual(b.group, { index: i, of: 4, points: 1, passMark: 75 })
    assert.equal(nodeOf(slate, b.callout).text, `Question ${i + 1} of 4`)
    assert.equal(nodeOf(slate, b.prompt).text, ERA1_GROUP[i].prompt)
    assert.ok(R2_OUT.keys[slate.key][b.id], `${b.id} has its keys`)
    if (b.model.quiz) assert.equal(b.model.quiz.mode, 'graded', b.id)
  }
  // the group's pass mark is a percentage of its summed points: checkGroups gives the server what gradeGroup reads
  assert.deepEqual(checkGroups(R2_OUT.slates), { [step.id]: { slate: slate.key, pathStepId: 'check-era-1', passMark: 75, boards: members.map((b) => b.id), points: 4 } })
  assert.equal(members.reduce((sum, b) => sum + b.group.points, 0), 4)
  // a two-column grid: the boards alternate between two columns, rows top to bottom, no plate over another
  const plates = members.map((b) => nodeOf(slate, b.plate))
  assert.equal(new Set(plates.map((p) => p.x)).size, 2)
  assert.ok(plates[0].x === plates[2].x && plates[1].x === plates[3].x && plates[0].x < plates[1].x)
  assert.ok(plates[0].y === plates[1].y && plates[2].y > plates[0].y + plates[0].height - 1)
  for (let i = 0; i < plates.length; i++) for (let j = i + 1; j < plates.length; j++) assert.ok(!overlap(plates[i], plates[j]), `${members[i].id} / ${members[j].id}`)
  // the era check's own plate: its callout joined to how many questions and the pass mark
  const head = noteId(step.id, 'callout')
  assert.equal(nodeOf(slate, head).text, 'Era check')
  assert.ok(slate.lines.some((l) => l.from === head && l.to === noteId(step.id, 'prompt')))
  assert.match(nodeOf(slate, noteId(step.id, 'prompt')).text, /^4 questions on what you just walked through\. Get 75% right to pass this era\.$/)
  // the tour: a stop per board in order (the first is the script step's own id), the gate only on the last
  const ids = R2_OUT.tour.steps.map((t) => t.id)
  const at = ids.indexOf(step.id)
  assert.deepEqual(ids.slice(at, at + 4), [step.id, `${step.id}~q2`, `${step.id}~q3`, `${step.id}~q4`])
  const stops = R2_OUT.tour.steps.slice(at, at + 4)
  stops.forEach((stop, i) => {
    assert.ok(within(plates[i], stop.box), `${stop.id} frames its question`)
    assert.equal(stop.kind, 'eraCheck')
    assert.equal(stop.pathStepId, 'check-era-1')
    assert.equal(stop.title, `${step.title} · question ${i + 1} of 4`)
  })
  assert.ok(within(nodeOf(slate, noteId(step.id, 'plate')), stops[0].box), 'the first stop shows the era check\'s plate too')
  assert.deepEqual(stops.map((s) => Boolean(s.gate)), [false, false, false, true])
  assert.deepEqual(stops[3].gate, { component: members[3].id, need: 'passed', callout: members[3].callout, group: step.id })
  // what each question releases: its explanation, and the truth for a round 2 one
  assert.deepEqual(R2_OUT.releases[members[0].id], { truth: 'place', explain: { q1: ERA1_GROUP[0].explain } })
  assert.deepEqual(R2_OUT.releases[members[1].id], { explain: { q1: ERA1_GROUP[1].explain } })
  assert.equal(R2_OUT.releases[members[3].id].truth, 'slot')
  // the path's own era checks (classic questions only) are still one board each
  for (const id of ['c-check-era-2', 'c-check-era-3']) {
    assert.equal(slate.boards.filter((b) => b.stepId === id).length, 1, id)
    assert.ok(R2_OUT.tour.steps.find((t) => t.id === id).gate.need === 'passed')
  }
})

test('round 2: a check of classic questions becomes a group only when asked (layout group); the budget holds 60 boards', () => {
  assert.equal(COURSE_BUDGET.boards, 60)
  const script = structuredClone(AI.script)
  script.steps.find((s) => s.id === 'c-check-era-2').layout = 'group'
  const out = compileCourse(script, { path: AI.steps })
  const members = out.slates[0].boards.filter((b) => b.checkStepId === 'c-check-era-2')
  assert.equal(members.length, AI.steps.find((s) => s.stepId === 'check-era-2').questions.length)
  assert.ok(members.every((b) => b.kind === 'quiz' && b.model.quiz.questions.length === 1))
  assert.deepEqual(out.stats.over, [])
  assert.deepEqual(R2_OUT.stats.over, [])
  assert.equal(R2_OUT.slates.length, 1)
})

test('round 2: steps the round 2 kinds do not touch compile exactly as before', () => {
  const ai = BUILT[0].out
  const was = new Map(ai.slates[0].boards.map((b) => [b.id, b]))
  let same = 0
  for (const b of R2_OUT.slates[0].boards) {
    const old = was.get(b.id)
    if (!old || b.checkStepId) continue
    assert.equal(JSON.stringify(b.model), JSON.stringify(old.model), b.id)
    assert.deepEqual([b.kind, b.role, b.need, b.footprint, b.callout, b.prompt], [old.kind, old.role, old.need, old.footprint, old.callout, old.prompt], b.id)
    same++
  }
  // every board but era 1's check (now a group)
  assert.equal(same, was.size - 1)
  // and their stops keep their gates
  for (const t of ai.tour.steps.filter((s) => s.gate && s.id !== 'c-check-era-1')) assert.deepEqual(R2_OUT.tour.steps.find((s) => s.id === t.id).gate, t.gate, t.id)
})
