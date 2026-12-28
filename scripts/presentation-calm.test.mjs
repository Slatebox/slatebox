// The whole picture of a presentation with a timetable changes at most three times in any one second, whatever changes it, on the
// way in (presentation-timetable.mjs) and in the film that is played and saved as a video (timed/film.mjs); with less motion only its
// steps change it. Slatebox's own presentations are none the slower for it. Judged by what the film shows, second after second.
// Run: node --import ./scripts/one-engine.mjs --test scripts/presentation-calm.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { cleanTimetable, readTimetable } from '../web/app/imports/api/common/presentation-timetable.mjs'
import { ease, readFilm } from '../web/app/imports/ui/components/presentations/timed/film.mjs'
import { BRIEF_BOARDS } from '../web/app/imports/api/common/library-decks/brief-boards.mjs'
import { CATALOG_DECKS } from '../web/app/imports/api/common/library-decks/index.mjs'
import { BRIEF_TALKS, LIBRARY_TALKS } from '../web/app/imports/api/common/library-talks/index.mjs'
import { catalogDeckContent } from '../web/app/server/library/catalog-decks.mjs'
import { showcaseContent } from '../web/app/server/library/showcase.mjs'
import { showcasePresentations } from '../web/app/server/library/showcase/presentations.mjs'

const STEPS = ['a', 'b', 'c', 'd'].map((sid) => ({ sid, nodeIds: ['one'] })), clone = (value) => JSON.parse(JSON.stringify(value))
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), many = (n, one) => Array.from({ length: n }, (_, k) => one(k))
const table = (cues, steps = [[0, 0], [3, 3.5], [6, 6.5], [9, 9]]) => ({ v: 1, seconds: 12, steps: steps.map(([from, to], k) => ({ step: 'abcd'[k], from, to })), cues })
const ROOM = { frameOf: () => ({ width: 1600, height: 900 }), boxOf: (id) => ({ width: id === 'small' ? 200 : 1600, height: id === 'small' ? 100 : 900 }) }

/** How light the picture is at a second, as over.mjs and the lights have it: every step is dark or bright, and what lies over it is counted by its size. */
function lightAt(film, t, frame = { width: 1600, height: 900 }) {
  const { step, cues, ms } = film.at(t), over = (r) => Math.min(1, (Math.PI * r * r) / (frame.width * frame.height))
  let light = step % 2 ? 0.25 : 0.75
  for (const { ids, at, ms: long } of film.comesIn[step]) if (ids.some((id) => ROOM.boxOf(id).width > 400) && ms >= at + long / 2) light = 1 - light
  for (const one of film.lightsAt(t)) light += (1 - light) * clamp(one.strength) * over(one.kind === 'beam' ? 0 : one.r ?? 60)
  for (const one of cues) {
    if (one.kind === 'cover') light += (0 - light) * over(one.r * clamp((one.to - t) / 0.12))
    if (one.kind === 'shade') light *= 1 - clamp((one.strength ?? 0.5) * Math.min(ease(one.up === 0 ? 1 : (t - one.at) / (one.up ?? 0.55)), one.down === 0 ? 1 : clamp((one.to - t) / (one.down ?? 0.8))))
  }
  return light
}
/** The most times in any one second that it went from lighter to darker or back by a tenth. */
function most(film, frame) {
  const turns = []
  let last = lightAt(film, 0, frame), way = 0
  for (let k = 1; k <= film.seconds * 240; k += 1) {
    const t = k / 240, now = lightAt(film, t, frame)
    if (way && Math.sign(now - last) === way) { last = now; continue }
    if (Math.abs(now - last) >= 0.1) { way = Math.sign(now - last); turns.push(t); last = now }
  }
  return Math.max(0, ...turns.map((t, k) => turns.filter((one, i) => i >= k && one - t < 1 - 1e-6).length))
}
const HOSTILE = {
  'a hundred darker moments': many(100, (k) => ({ kind: 'shade', at: k / 10, to: k / 10 + 0.05, up: 0, down: 0, strength: 1 })),
  'darker moments between covers and lights': many(120, (k) => [{ kind: 'shade', at: k / 12, to: k / 12 + 0.04, up: 0, down: 0, strength: 1 }, { kind: 'cover', at: k / 12, to: k / 12 + 0.04, place: [0, 0, 0], r: 2000, color: '#000000' }, { kind: 'glow', at: k / 12, to: k / 12 + 0.04, place: [0, 0, 0], r: 3000, up: 0, down: 0, strength: 3 }][k % 3]),
  'a crowd of small covers, all at once': many(480, (k) => ({ kind: 'cover', at: Math.floor(k / 24) / 4, to: Math.floor(k / 24) / 4 + 0.12, place: [(k % 24) * 60, 0, 0], r: 90, color: '#000000' })),
  'one light that stutters again and again': many(20, (k) => ({ kind: 'glow', at: k / 2, to: k / 2 + 0.45, place: [0, 0, 0], r: 4000, up: 0, down: 0, strength: 1, dies: [k / 2 + 0.05, k / 2 + 0.4] })),
}

test('no more than three times a second, however it is asked for, on the way in and in the film', () => {
  for (const [name, cues] of Object.entries(HOSTILE)) {
    const raw = table(cues), kept = cleanTimetable(raw, STEPS)
    assert.ok(kept, name)
    assert.ok(most(readFilm(kept)) <= 3, `${name}: kept by the server, ${most(readFilm(kept))} times`)
    // (stored before there was a limit, and never cleaned since)
    assert.ok(most(readFilm(raw)) <= 3, `${name}: played as it was stored, ${most(readFilm(raw))} times`)
    assert.ok(most(readFilm(raw).seen({ room: ROOM })) <= 3, `${name}: with its real sizes`)
    assert.ok(kept.cues?.length > 0, `${name}: some of it stays`)
    assert.deepEqual(cleanTimetable(kept, STEPS), kept, `${name}: cleaned once more, it is the same`)
  }
})

test('what the film shows is really counted: without the limit all of them are far over it', () => {
  // (the same cues under a name the limit does not know, put back for the count)
  for (const [name, cues] of Object.entries(HOSTILE)) {
    const film = readFilm(table([])), raw = cues.filter(({ kind }) => kind !== 'glow'), lamps = cues.filter(({ kind }) => kind === 'glow')
    const bare = { ...film, at: (t) => ({ ...film.at(t), cues: raw.filter(({ at, to }) => t >= at && t < to) }), lightsAt: (t) => lamps.filter(({ at, to, dies }) => t >= at && t < (dies ? dies[0] + 0.1 : to)) }
    assert.ok(most(bare) > 3, `${name}: ${most(bare)}`)
  }
})

test('steps count with them, and steps that are too fast by themselves are refused with words', () => {
  const dip = (at, long = 0.3) => ({ kind: 'shade', at, to: at + long, up: 0, down: 0, strength: 0.9 })
  // a cut with a dark moment round it is three; one more in that second is one too many
  assert.equal(cleanTimetable(table([dip(8.85)]), STEPS).cues.length, 1)
  assert.deepEqual(cleanTimetable(table([dip(8.85), dip(9.3)]), STEPS).cues.map(({ at }) => at), [8.85])
  assert.deepEqual(cleanTimetable(table([dip(8.85), dip(10)]), STEPS).cues.map(({ at }) => at), [8.85, 10])
  const { problem } = readTimetable(table([], [[0, 0], [1, 1], [1.2, 1.2], [1.4, 1.4]]), STEPS)
  assert.equal(problem, undefined, 'three cuts in a second')
  const five = [...STEPS, { sid: 'e' }], fast = { ...table([], [[0, 0], [1, 1], [1.2, 1.2], [1.4, 1.4]]) }
  fast.steps.push({ step: 'e', from: 1.6, to: 1.6 })
  assert.equal(readTimetable(fast, five).problem, 'fast')
  assert.ok(cleanTimetable({ ...fast, steps: fast.steps.map((one, k) => (k === 4 ? { ...one, from: 2, to: 2 } : one)) }, five), 'a second for three is enough')
})

test('a large note that comes, or is lit, counts; small ones and a small light do as they were told', () => {
  const small = [...many(8, (k) => ({ kind: 'arrive', at: (36 + k) / 10, notes: ['small'] })), ...many(8, (k) => ({ kind: 'glow', at: (45 + k) / 10, to: 5.5, place: [k * 90, 0, 0], r: 60, flicker: true }))]
  assert.deepEqual(cleanTimetable(table(small), STEPS).cues, small)
  const film = readFilm(table(small)).seen({ room: ROOM })
  assert.deepEqual([film.comesIn[1].length, film.lightsAt(5.4).length], [8, 8])
  const large = readFilm(table(many(12, (k) => ({ kind: 'arrive', at: 3.6 + k / 6, notes: [`n${k}`] })))).seen({ room: ROOM })
  assert.ok(most(large) <= 3, `${most(large)}`); assert.ok(large.comesIn[1].length > 0 && large.comesIn[1].length < 12)
  // a beam that goes round ten times a second does not
  assert.equal(cleanTimetable(table([{ kind: 'beam', at: 1, to: 5, place: [0, 0], turn: [[1, 0], [5, 14400]], long: 2000, wide: 900 }]), STEPS).cues, undefined)
  assert.equal(cleanTimetable(table([{ kind: 'beam', at: 1, to: 5, place: [0, 0], turn: [[1, 0], [5, 360]], long: 2000, wide: 900 }]), STEPS).cues.length, 1)
})

test('with less motion nothing but its steps changes the whole picture, and those at most once a second', () => {
  for (const [name, cues] of Object.entries(HOSTILE)) {
    const film = readFilm(table(cues)).seen({ less: true, room: ROOM }), steps = readFilm(table([]))
    for (let t = 0; t < 12; t += 1 / 60) assert.deepEqual(film.at(t).cues.filter(({ kind }) => kind !== 'glow'), [], `${name}, second ${t}`)
    let last = null, changes = 0
    for (let t = 0.001; t < 12; t += 1 / 60) { const now = JSON.stringify([film.at(t).step, film.lightsAt(t, true).map(({ strength }) => strength)]); if (last !== null && now !== last) changes += 1; last = now }
    assert.ok(changes <= steps.steps.length - 1, `${name}: ${changes} changes for ${steps.steps.length - 1} moves`)
  }
  // a light comes and goes with the step it shines in, also where that one comes later than it was meant to
  const lit = readFilm(table([{ kind: 'glow', at: 1.5, to: 1.6, place: [0, 0, 0], r: 4000 }], [[0, 0], [1, 1], [1.2, 1.2], [1.4, 1.4]])).seen({ less: true, room: ROOM })
  assert.deepEqual([1.5, 1.99, 2.01, 12].map((t) => lit.lightsAt(t, true).length), [0, 0, 1, 1])
  const film = readFilm(table([], [[0, 0], [1, 1], [1.2, 1.2], [1.4, 1.4]])).seen({ less: true }), seen = []
  for (let t = 0; t <= 12; t += 0.01) { const { step } = film.at(t); if (seen.at(-1)?.[0] !== step) seen.push([step, Math.round(t * 100) / 100]) }
  assert.deepEqual(seen, [[0, 0], [1, 1], [3, 2]], 'what comes too soon is passed over, and the last one is always reached')
})

test('nothing changes in Slatebox\'s own presentations', () => {
  const all = [...CATALOG_DECKS.map((entry) => [entry.slug, catalogDeckContent(entry, applyPlanToJSON)]), ...showcasePresentations.map((entry) => [entry.slug, showcaseContent(entry, true)]),
    ...[...LIBRARY_TALKS, ...BRIEF_TALKS, ...BRIEF_BOARDS].map((entry) => [entry.slug, (entry.build ? { deck: { deck: entry.build(applyPlanToJSON).deck } } : catalogDeckContent(entry, applyPlanToJSON))])]
  assert.ok(all.length >= 22 + LIBRARY_TALKS.length + BRIEF_TALKS.length + BRIEF_BOARDS.length, `${all.length}`)
  for (const [slug, content] of all) {
    const { steps } = content.deck.deck
    assert.ok(steps?.length > 1, `${slug}: its steps`)
    let at = 0
    const own = { v: 1, seconds: 300, steps: steps.map((step, k) => { const long = k ? (step.lift?.glide?.cut ? 0 : (step.lift?.glide?.ms ?? step.transition?.ms ?? 1200) / 1000) : 0, one = { step: String(k), from: Math.round(at * 1000) / 1000, to: Math.round((at + long) * 1000) / 1000 }; at += long + Math.max(0.4, (step.duration || 3000) / 1000 - long); return one }) }
    assert.ok(at < 300, `${slug}: ${at} seconds`)
    // with a dark moment and a light in each step, as somebody might direct it
    const cues = own.steps.slice(1).flatMap(({ to }) => [{ kind: 'shade', at: Math.round((to + 0.2) * 1000) / 1000, to: Math.round((to + 1.8) * 1000) / 1000 }])
    const { timetable, problem } = readTimetable(own, steps.map(({ sid: _name, ...step }) => step), { given: true })
    assert.equal(problem, undefined, slug); assert.deepEqual(clone(timetable), own, slug)
    if (steps.slice(1).every((step) => (step.duration || 3000) >= 3000)) assert.equal(readFilm({ ...own, cues }).at(own.steps[1].to + 1).cues.length, 1, `${slug}: a dark moment stays`)
  }
})
