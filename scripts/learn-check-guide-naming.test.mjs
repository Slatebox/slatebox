// Naming topics after a missed badge check must never tell an answer (owner 2026-12-25; the lead's ruling: "naming one
// wrong true or false question is telling its answer"). Every way to fail each badge check of the library, by the rules
// the server uses (server/learn/check-guide.mjs nameStops): what a learner sees is the score and the list of stops.
// Whatever that settles, the score alone settles already. With controls that show the fault when the guard is off.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import 'slateboxjs/workshops/behaviour'
import { seededLibraryCourses } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { scriptFromCourse } from '../web/app/imports/api/common/learn/course-script.mjs'
import { factIdsOf } from '../web/app/imports/api/common/learn/course-teach.mjs'
import { courseFacts, nameStops, pointsOf, practiceAsk, reviewOf, stopOrderOf, stopsOf } from '../web/app/server/learn/check-guide.mjs'

const uniq = (items) => [...new Set(items)]
const maxOf = (q) => ({ slot: q.slots?.length, tree: q.cards?.length, place: q.chips?.length, rank: q.items?.length, order: q.items?.length, match: q.pairs?.length, multi: q.choices?.length }[q.type] ?? 1)
const checks = seededLibraryCourses('test').flatMap((entry) => {
  const script = entry.script || scriptFromCourse(entry)
  const facts = courseFacts({ steps: Object.fromEntries(entry.steps.map((s) => [s.stepId, s])) }, script)
  return entry.steps.filter((s) => s.kind === 'check').map((step) => ({
    where: `${entry.slug} ${step.stepId}`, script, facts, step, courseOrder: script.steps.map((s) => s.id),
    parts: step.questions.map((q) => ({ type: q.type, max: maxOf(q), stops: stopsOf(q, { script, facts, pathStepId: step.stepId }) })),
  }))
})
const everyWay = (parts, reading) => parts.reduce((all, part) => all.flatMap((way) => pointsOf(part.type, part.max)[reading].map((v) => [...way, v / 1000])), [[]])
const sum = (way) => Math.round(way.reduce((a, b) => a + b, 0) * 1000)
const failed = (check, way) => Math.round((sum(way) / 1000 / check.parts.reduce((a, p) => a + p.max, 0)) * 100) < check.step.passMark
const group = (ways, keyOf) => { const m = new Map(); for (const w of ways) { const k = keyOf(w); (m.get(k) || m.set(k, []).get(k)).push(w) } return m }
const CHOICE = new Set(['truefalse', 'single', 'multi'])
/** What someone who sees only this group of ways knows for sure: a question's answer was right, or (a choice) wrong. */
const told = (parts, ways) => parts.map((p, i) => { const s = uniq(ways.map((w) => w[i] >= p.max)); return s.length === 1 && (s[0] ? 'right' : CHOICE.has(p.type) && 'wrong') })
const tells = (parts, seen, alone) => told(parts, seen).some((t, i) => t && t !== told(parts, alone)[i])
function leaks(check, reading, naming) {
  const ways = everyWay(check.parts, reading).filter((w) => failed(check, w))
  let n = 0
  for (const same of group(ways, sum).values()) for (const seen of group(same, (w) => naming(check, w)).values()) if (tells(check.parts, seen, same)) n += seen.length
  return { ways: ways.length, leaks: n }
}
const guarded = (check, way) => nameStops(check.parts.map((p, i) => ({ ...p, points: way[i] })), { courseOrder: check.courseOrder }).stops.join(' ')
const plain = (check, way) => stopOrderOf(check.parts, check.courseOrder).filter((id) => check.parts.some((p, i) => way[i] < p.max && p.stops.includes(id))).join(' ')

test('every way to fail every badge check of the library: the stops named settle no question the score leaves open', { timeout: 240_000 }, () => {
  let ways = 0, unguarded = 0
  const wrong = []
  for (const check of checks) for (const reading of [0, 1, 2]) {
    const own = leaks(check, reading, guarded)
    if (own.leaks) wrong.push(`${check.where}, reading ${reading}: ${own.leaks} of ${own.ways}`)
    if (!reading) { ways += own.ways; unguarded += leaks(check, reading, plain).leaks }
  }
  assert.ok(checks.length >= 100, `${checks.length} checks`)
  assert.ok(ways > 2000, `${ways} ways to fail`)
  assert.deepEqual(wrong, [])
  // the control: naming simply the topics of what was missed does tell answers in this very library
  assert.ok(unguarded > 50, `the control found ${unguarded}`)
  console.log(`# ${checks.length} checks, ${ways} ways to fail; plain naming would tell an answer in ${unguarded}, the guard in 0`)
})

test('every failed attempt gets one to three stops, all of them before the check, in one fixed order', () => {
  let wide = 0, all = 0
  for (const check of checks) {
    const at = check.courseOrder.indexOf(check.script.steps.find((s) => s.kind === 'eraCheck' && s.pathStepId === check.step.stepId)?.id)
    for (const way of everyWay(check.parts, 0).filter((w) => failed(check, w))) {
      const out = nameStops(check.parts.map((p, i) => ({ ...p, points: way[i] })), { courseOrder: check.courseOrder })
      assert.ok(out.stops.length >= 1 && out.stops.length <= 3, `${check.where}: ${out.stops.length} stops`)
      for (const id of out.stops) assert.ok(check.courseOrder.indexOf(id) >= 0 && (at < 0 || check.courseOrder.indexOf(id) < at), `${check.where}: ${id} comes before the check`)
      assert.deepEqual(out.stops, stopOrderOf(check.parts, check.courseOrder).filter((id) => out.stops.includes(id)))
      all += 1
      if (out.wide) wide += 1
    }
  }
  console.log(`# ${wide} of ${all} name all of the check's stops`)
  assert.ok(wide < all / 2, 'mostly the topics that were missed, not everything')
})

test('one true or false question missed among whole ones: its stop alone is never named', () => {
  const part = (type, max, points, stops) => ({ type, max, points, stops })
  const parts = [part('slot', 4, 4, ['a']), part('truefalse', 1, 0, ['b']), part('single', 1, 1, ['c'])]
  // the score, 5 of 6, could be the statement, the choice or a piece: "look at b" would settle all three
  assert.deepEqual(nameStops(parts, { courseOrder: ['a', 'b', 'c'] }), { stops: ['a', 'b', 'c'], wide: true })
  // the same whichever it was: the longer list is the score's, not the answer's
  assert.deepEqual(nameStops([part('slot', 4, 3, ['a']), part('truefalse', 1, 1, ['b']), part('single', 1, 1, ['c'])], { courseOrder: ['a', 'b', 'c'] }), { stops: ['a', 'b', 'c'], wide: true })
  // everything about one stop: there is nothing to give away
  assert.deepEqual(nameStops([part('truefalse', 1, 0, ['a']), part('single', 1, 1, ['a'])], {}), { stops: ['a'], wide: false })
  // more than three topics: the first three in the fixed order, never "the three you missed"
  const many = ['a', 'b', 'c', 'd', 'e'].map((id, i) => part('truefalse', 1, i === 4 ? 0 : 1, [id]))
  assert.deepEqual(nameStops(many, { courseOrder: ['a', 'b', 'c', 'd', 'e'] }).stops, ['a', 'b', 'c'])
  // questions nothing taught name nothing, and hold nobody back
  assert.deepEqual(nameStops([part('truefalse', 1, 0, [])], {}), { stops: [], wide: false })
})

test('a stop’s practice: three true statements the course teaches, one of them only there, the same whatever was missed', () => {
  let asks = 0, stops = 0
  for (const check of checks) {
    const { script, facts, step } = check
    const asked = uniq(step.questions.flatMap((q) => factIdsOf(q)))
    for (const stopId of uniq(check.parts.flatMap((p) => p.stops))) {
      stops += 1
      const ask = practiceAsk({ stopId, pathStepId: step.stepId, script, facts, asked, seed: 'x' })
      if (!ask) continue
      asks += 1
      assert.equal(ask.factIds.length, 3)
      ask.factIds.forEach((id, i) => { const { at } = facts.find((f) => f.id === id); assert.ok(at.length); assert.equal(at.includes(stopId), i === ask.right, `${check.where} ${stopId} ${id}`) })
      assert.deepEqual(practiceAsk({ stopId, pathStepId: step.stepId, script, facts, asked, seed: 'x' }), ask, 'the same seed, the same question')
    }
    // the review of two different misses with the same stops asks the same: the statements say nothing of the answers
    const graded = (miss) => check.parts.map((p, i) => ({ type: p.type, max: p.max, points: i === miss ? 0 : p.max }))
    const reviews = check.parts.map((_, i) => reviewOf({ graded: graded(i), questions: step.questions, script, facts, pathStepId: step.stepId, courseOrder: check.courseOrder, seed: 's' }))
    for (const a of reviews) for (const b of reviews) for (const s of a.stops) { const other = b.stops.find((o) => o.stopId === s.stopId); if (other) assert.deepEqual(other.ask, s.ask) }
  }
  console.log(`# ${asks} of ${stops} stops have a practice question of their own`)
  assert.ok(asks > stops * 0.6, `${asks} of ${stops}`)
})
