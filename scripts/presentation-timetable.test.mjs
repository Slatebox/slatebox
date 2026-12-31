// The stored form of a presentation that plays by one clock (presentation-timetable.mjs), what is on at a second of it
// (timed/film.mjs) and the clock itself (timed/clock.mjs). Pure.
// Run: node --test scripts/presentation-timetable.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { TIMED_KINDS, TIMETABLE_MOST, TIMETABLE_PROBLEMS, cleanTimetable, forVisitors, readTimetable, timetableWithLeftOut, timetableWithout, withTimetable } from '../web/app/imports/api/common/presentation-timetable.mjs'
import { onTheirGround, readFilm } from '../web/app/imports/ui/components/presentations/timed/film.mjs'
import { cameraFor } from 'slateboxjs'
import { litOnScreen, stepTarget } from '../web/app/imports/ui/components/presentations/presentationCamera.mjs'
import { linesOf } from '../web/app/imports/ui/components/presentations/timed/lines.mjs'
import { turned } from '../web/app/imports/ui/components/presentations/timed/look.mjs'
import { createClock, heardAt } from '../web/app/imports/ui/components/presentations/timed/clock.mjs'
import { createPlayer } from '../web/app/imports/ui/components/presentations/timed/player.mjs'
import { createSound } from '../web/app/imports/ui/components/presentations/timed/sound.mjs'

const STEPS = ['a', 'b', 'c'].map((sid) => ({ sid, nodeIds: ['one'] }))
const TIMES = [{ step: 'a', from: 0, to: 0 }, { step: 'b', from: 1, to: 3, feel: 'swoop' }, { step: 'c', from: 4, to: 5, drift: [5, 0, 0.02] }]
const table = (more = {}) => ({ v: 1, seconds: 10, steps: TIMES, ...more })
const clone = (value) => JSON.parse(JSON.stringify(value))

test('a timetable comes back as it is, and nothing else with it', () => {
  const whole = table({ scenes: [{ at: 0, title: 'Rings', text: 'One slate', go: { to: 'new', title: 'Start one', say: 'A mind map' } }], captions: [{ at: 1, to: 2, text: 'Hello' }], hands: [{ title: 'Mara', color: '#E5452F' }, { title: 'Agent', color: '#12805A', agent: true }],
    cues: [{ kind: 'arrive', at: 2, notes: ['one'] }, { kind: 'hand', at: 3, hand: 0, path: [[3, 0, 0, 0], [4, 10, 20, 5]] }], music: { score: 'first-light', parts: [['bed', 0, 5, -2]] }, hits: [['bell', 2, -6, 84]] })
  assert.deepEqual(cleanTimetable(whole, STEPS), whole)
  assert.deepEqual(cleanTimetable({ ...whole, run: 'alert(1)', steps: TIMES.map((one) => ({ ...one, onclick: 'x' })) }, STEPS), whole)
})

test('a presentation has all of its steps in it, in their order, or it has none', () => {
  const why = (raw, steps = STEPS) => readTimetable(raw, steps).problem
  assert.equal(why(table({ steps: TIMES.slice(0, 2) })), 'steps'); assert.equal(why(table({ steps: [TIMES[0], TIMES[2], TIMES[1]] })), 'steps')
  assert.equal(why(table(), STEPS.map(({ sid: _name, ...step }) => step)), 'steps', 'steps without names')
  assert.equal(why(table(), [...STEPS, { sid: 'd' }]), 'steps', 'a step was added since')
  assert.equal(why(table({ steps: [TIMES[0], { ...TIMES[1], to: 4.5 }, TIMES[2]] })), 'times', 'one sets out before the last has landed')
  assert.equal(why(table({ steps: [{ ...TIMES[0], from: 0.5, to: 0.5 }, ...TIMES.slice(1)] })), 'times', 'something is there from the start')
  assert.equal(why(table({ steps: [TIMES[0], TIMES[1], { ...TIMES[2], to: 11 }] })), 'times')
  for (const seconds of [0, -1, NaN, Infinity, '10', TIMETABLE_MOST.seconds + 1]) assert.equal(why(table({ seconds })), 'seconds')
  assert.equal(why(table({ v: 2 })), 'version'); for (const raw of [null, [], 'x', 5, {}]) assert.equal(why(raw), 'shape')
  assert.equal(why(table({ more: 'x'.repeat(TIMETABLE_MOST.chars) })), 'size')
  for (const problem of ['shape', 'version', 'size', 'seconds', 'steps', 'times']) assert.match(TIMETABLE_PROBLEMS[problem], /\.$/)
})

test('only known kinds, in their range, so many of them', () => {
  const cues = (list, options) => cleanTimetable(table({ hands: [{ title: 'Mara', color: '#E5452F' }], cues: list }), STEPS, options)?.cues ?? []
  for (const kind of ['script', 'constructor', '__proto__', 'toString', '', null]) assert.deepEqual(cues([{ kind, at: 1, note: 'one' }]), [])
  assert.deepEqual(cues([{ kind: 'press', at: 1, hand: 1 }, { kind: 'press', at: 1, hand: -1 }, { kind: 'type', at: 2, to: 1, note: 'one' }, { kind: 'arrive', at: 1, notes: [] }]), [])
  assert.deepEqual(cues([{ kind: 'hand', hand: 0, path: [[2, 0, 0], [1, 5, 5]] }]), [], 'a hand never goes back in time')
  assert.equal(cues(Array(TIMETABLE_MOST.cues + 50).fill({ kind: 'press', at: 1, hand: 0 })).length, TIMETABLE_MOST.cues)
  assert.deepEqual(cues([{ kind: 'arrive', at: 1, notes: ['one', 'gone'] }, { kind: 'type', at: 1, to: 2, note: 'gone' }], { notes: new Set(['one']) }), [{ kind: 'arrive', at: 1, notes: ['one'] }])
  assert.deepEqual(cues([{ kind: 'glow', at: 1, to: 2, place: [1e9, 0], r: 50, color: 'red', strength: 99 }]), [{ kind: 'glow', at: 1, to: 2, place: [1e6, 0, 0], r: 50, strength: 3 }])
  assert.deepEqual(cues([{ kind: 'shade', at: 1, to: 2, strength: 0.5 }]), [{ kind: 'shade', at: 1, to: 2, strength: 0.5 }])
  assert.ok(TIMED_KINDS.length >= 15)
  const said = cleanTimetable(table({ captions: [{ at: 1, to: 2, text: '<img src=x>\u202e hi\n there' }, { at: 2, to: 3, text: '  ' }], scenes: [{ at: 1, title: 'x'.repeat(500), go: { to: 'https://evil.example', title: 'Go' } }], music: { score: 'made-abc', parts: [['bed', 0, 5]] }, hits: [['https://x', 1]] }), STEPS)
  assert.equal(said.captions.length, 1); assert.equal(said.captions[0].text, 'img src=x hi there'); assert.equal(said.scenes[0].title.length, TIMETABLE_MOST.title)
  assert.equal('go' in said.scenes[0], false); assert.equal('music' in said, false, 'a made piece is never played to somebody who only follows a link'); assert.equal('hits' in said, false)
})

test('of everything there is so much at most, and a hand is a plain name, a plain color and a way of so many places', () => {
  const most = (key, one, more = {}) => cleanTimetable(table({ [key]: Array.from({ length: TIMETABLE_MOST[key] + 20 }, () => one), ...more }), STEPS)[key].length
  assert.equal(most('hits', ['bell', 1]), TIMETABLE_MOST.hits); assert.equal(most('captions', { at: 1, to: 2, text: 'Hi' }), TIMETABLE_MOST.captions); assert.equal(most('scenes', { at: 1, title: 'One' }), TIMETABLE_MOST.scenes); assert.equal(most('hands', { title: 'Mara' }), TIMETABLE_MOST.hands)
  const hand = (one, path = [[1, 0, 0], [2, 5, 5]]) => cleanTimetable(table({ hands: [one], cues: [{ kind: 'hand', hand: 0, path }] }), STEPS)
  for (const color of ['red', 'url(https://evil.example)', '#fff', '#12345g', 'var(--x)', 5, null]) assert.equal(hand({ title: 'Mara', color }).hands[0].color, '#5b6470', String(color))
  assert.equal(hand({ title: '<b>Mara</b>\u202e\n and a name far too long for a pointer', color: '#E5452F' }).hands[0].title, 'b Mara /b and a name far')
  const way = (many) => Array.from({ length: many }, (_, k) => [k / 100, 0, 0])
  assert.equal(hand({ title: 'Mara' }, way(TIMETABLE_MOST.points)).cues.length, 1); assert.equal('cues' in hand({ title: 'Mara' }, way(TIMETABLE_MOST.points + 1)), false)
  const drags = cleanTimetable(table({ hands: [{ title: 'Mara' }], cues: Array.from({ length: 200 }, () => ({ kind: 'drag', at: 1, to: 2, note: 'one', by: [0, 9], hand: 0 })) }), STEPS).cues
  assert.equal(drags.length, TIMETABLE_MOST.drags, 'so many as a slow page can move')
})

test('a hand that is left out takes its cues along, and nobody else gets them', () => {
  const kept = cleanTimetable(table({ hands: [null, { title: 'Mara', color: '#E5452F' }, 'x', { title: 'Agent', color: '#12805A' }], cues: [0, 1, 2, 3].map((hand) => ({ kind: 'press', at: hand + 1, hand })) }), STEPS)
  assert.deepEqual(kept.hands.map(({ title }) => title), ['Mara', 'Agent']); assert.deepEqual(kept.cues.map(({ at, hand }) => [at, kept.hands[hand].title]), [[2, 'Mara'], [4, 'Agent']])
  assert.deepEqual(cleanTimetable(kept, STEPS), kept)
})

test('what a board hides in a timetable is still there when its owner sends back what they were given', () => {
  const whole = table({ steps: [TIMES[0], { ...TIMES[1], tall: { hold: ['one', 'secret'] } }, TIMES[2]], cues: [{ kind: 'arrive', at: 1, notes: ['one', 'secret'] }, { kind: 'type', at: 1, to: 2, note: 'secret' }, { kind: 'dot', at: 3, note: 'one' }], end: { note: 'secret', title: 'Go' } }), hidden = new Set(['secret'])
  const given = timetableWithout(whole, hidden), sorted = (all) => cleanTimetable(all, STEPS)
  assert.deepEqual(sorted(timetableWithLeftOut(clone(given), whole, hidden)), sorted(whole))
  // changed where they could see it: that change stays, and so does the rest
  const changed = clone(given); changed.cues.at(-1).at = 3.5; assert.deepEqual(sorted(timetableWithLeftOut(changed, whole, hidden)).cues.map(({ kind, at }) => [kind, at]), [['arrive', 1], ['type', 1], ['dot', 3.5]])
  const own = table({ cues: [{ kind: 'type', at: 2, to: 3, note: 'secret' }] }); assert.equal(timetableWithLeftOut(own, whole, hidden), own, 'who names it knows it')
  assert.equal(timetableWithLeftOut(changed, whole, new Set(['other'])), changed); assert.equal(timetableWithLeftOut(changed, undefined, hidden), changed)
})

test('words that stand on the slate are not written under it again', () => {
  const note = (id, text) => ({ options: { id, text } }), nodes = [note('says', 'So is\nthis.'), note('a', 'Sun'), note('b', 'Lamp')]
  const steps = [{ nodeIds: ['a', 'b'], own: [] }, { nodeIds: ['a'], own: ['says'] }, { nodeIds: ['a'], own: [] }, { nodeIds: ['a', 'b'], hide: ['b'] }]
  assert.deepEqual(linesOf(steps, ['This is a drawing.', 'So is this.', 'So is this', ''], nodes), [{ said: 'This is a drawing.', written: true }, { said: 'So is this.', written: false }, { said: '', written: false }, { said: 'Sun', written: false }])
  assert.deepEqual(linesOf(steps, null, nodes).map(({ said, written }) => [said, written]), [['Sun; Lamp', false], ['So is this.', false], ['Sun', false], ['Sun', false]], 'where its words are not to be shown, what is on screen is said')
  const film = readFilm(cleanTimetable(table({ steps: [TIMES[0], { ...TIMES[1], words: [2, 3.5] }, TIMES[2]] }), STEPS))
  assert.deepEqual([0, 0.9, 1.5, 2, 3.4, 3.6, 4.1, 4.75, 9].map((t) => film.spokenAt(t)), [true, true, false, true, true, false, false, true, true], 'at their own time, or as the step lands: never as it sets out')
})

test('coming closer in 3D, the point under the hand stays under it', () => {
  const from = { turn: 0, tilt: 0, lens: 0, frame: { x: 0, y: 0, width: 1600, height: 900 } }, size = { w: 1600, h: 900 }, at = { x: 400, y: -200 }
  const { frame } = turned(from, from, { x: 0, y: 0, near: 2, slide: false, at }, size), seen = [(800 + at.x - frame.x) / frame.width, (450 + at.y - frame.y) / frame.height]
  assert.equal(frame.width, 800); assert.deepEqual(seen.map((v) => Math.round(v * 1000) / 1000), [0.75, 0.278])
  const still = turned(from, from, { x: 0, y: 0, near: 2, slide: false }, size).frame; assert.deepEqual([still.x, still.y], [400, 225], 'by a key, the middle')
  const round = turned({ ...from, turn: 90 }, { ...from, turn: 90 }, { x: 0, y: 0, near: 2, at: { x: 400, y: 0 } }, size).frame; assert.deepEqual([Math.round(round.x + 400), Math.round(round.y + 225)], [800, 650], 'turned round, it is over there')
})

test('for a visitor, whose steps have no names, it calls them by their places; what is stored never does', () => {
  const named = { viewpoints: STEPS, timetable: table() }, given = { ...forVisitors(named), viewpoints: STEPS.map(({ sid: _sid, ...step }) => step) }
  assert.deepEqual(given.timetable.steps.map(({ step }) => step), STEPS.map((_step, k) => String(k)))
  assert.deepEqual(cleanTimetable(given.timetable, given.viewpoints, { given: true }), given.timetable); assert.equal(cleanTimetable(given.timetable, given.viewpoints), null); assert.equal(cleanTimetable(given.timetable, STEPS, { given: true }), null, 'steps with names are called by them')
  assert.deepEqual(forVisitors({ ...named, viewpoints: [...STEPS].reverse() }), {}); assert.deepEqual(forVisitors({ viewpoints: STEPS }), {})
})

test('a row without a timetable is the same row, and one that does not fit goes out without it', () => {
  const row = { _id: 'p', viewpoints: STEPS }
  assert.equal(withTimetable(row), row)
  assert.deepEqual(Object.keys(withTimetable({ ...row, timetable: table() })), ['_id', 'viewpoints', 'timetable'])
  assert.deepEqual(withTimetable({ ...row, timetable: table({ steps: [] }) }), row); assert.deepEqual(withTimetable({ ...row, timetable: null }), row)
  assert.deepEqual(withTimetable({ viewpoints: [{}], deck: { steps: STEPS }, timetable: table() }).timetable.steps.length, 3, 'a worn style\'s own steps are the ones that play')
})

test('what a board hides has no hand, no letter and no arrival', () => {
  const all = table({ cues: [{ kind: 'arrive', at: 1, notes: ['one', 'secret'] }, { kind: 'type', at: 1, to: 2, note: 'secret' }, { kind: 'chip', at: 1, to: 2, note: 'one', on: 'secret', hand: 0 }, { kind: 'dot', at: 3, note: 'one' }] }), was = clone(all)
  const left = timetableWithout(all, new Set(['secret']))
  assert.deepEqual(left.cues, [{ kind: 'arrive', at: 1, notes: ['one'] }, { kind: 'dot', at: 3, note: 'one' }]); assert.doesNotMatch(JSON.stringify(left), /secret/)
  assert.deepEqual(all, was); assert.equal(timetableWithout(all, new Set(['other'])), all); assert.equal(timetableWithout(all, new Set()), all)
})

test('how a slate was made, its light, its upright screen and its end come back as they are', () => {
  const whole = table({ still: 'Faster than it happened.', end: { note: 'one', title: 'Start a slate', text: 'Your idea' }, hands: [{ title: 'Mara', color: '#E5452F' }],
    steps: [TIMES[0], { ...TIMES[1], words: [1.5, 3.8], tall: { lift: { turn: 10, near: 0.8 }, hold: ['one'], hide: ['two'], show: ['three'] } }, { ...TIMES[2], stays: true }],
    cues: [{ kind: 'arrive', at: 1.5, notes: ['one'], how: 'stand' }, { kind: 'type', at: 2, to: 3, note: 'one' }, { kind: 'ask', at: 2, to: 3, note: 'one', sent: 3.1, hand: 0 }, { kind: 'drag', at: 2.5, to: 3, note: 'one', by: [0, -260, 0], hand: 0 }, { kind: 'dot', at: 3, note: 'one', n: 2, hand: 0 },
      { kind: 'keep', at: 3.1, note: 'one', hand: 0 }, { kind: 'chip', at: 3.2, to: 3.6, note: 'one', hand: 0 }, { kind: 'cover', at: 3.3, to: 3.5, place: [5, 5, 0], r: 14, color: '#E2A93B', note: 'one', by: [3, 4, 0] },
      { kind: 'glow', at: 4, to: 9, place: [0, 0, 50], r: 50, dies: [6, 7], flicker: true, behind: true }, { kind: 'beam', at: 4, to: 10, place: [0, 0, 50], turn: [[4, 0], [6, 90]], long: 900, wide: 200, fall: 100, rest: [7, 8, 0.2] }] })
  assert.deepEqual(cleanTimetable(whole, STEPS), whole)
  // (nothing but what a step has: a page never takes a look, a file or a rule of its own from here)
  const [, b] = cleanTimetable({ ...whole, steps: whole.steps.map((one) => ({ ...one, ...(one.tall && { tall: { ...one.tall, box: [0, 0], lift: { ...one.tall.lift, look: 'x', url: 'https://x' } } }), words: [5, 2] })) }, STEPS).steps
  assert.deepEqual(b.tall, whole.steps[1].tall); assert.equal('words' in b, false, 'words that end before they begin')
  assert.ok(cleanTimetable(table({ steps: [TIMES[0], TIMES[1], { ...TIMES[2], from: 2, to: 2 }] }), STEPS), 'a cut may come on the way')
  const left = timetableWithout({ ...whole, steps: whole.steps.map((one) => (one.tall ? { ...one, tall: { hold: ['one', 'two'], hide: ['two'], show: ['three', 'one'] } } : one)) }, new Set(['one']))
  assert.doesNotMatch(JSON.stringify(left), /"one"/, 'what a board hides is in none of it'); assert.equal('end' in left, false)
  const only = { ...whole, end: undefined, cues: [], steps: [{ step: 'a', tall: { hold: ['one', 'two'] } }] }
  assert.deepEqual(timetableWithout(only, new Set(['one'])).steps, [{ step: 'a', tall: { hold: ['two'] } }], 'also where nothing else names it')
})

test('a step with nothing written under it has the whole screen, and its notes keep their air', () => {
  const box = { x: 0, y: 0, width: 660, height: 440 }, screen = { w: 1440, h: 810 }, high = (camera) => { const target = stepTarget({ box, camera }, { inset: 60 }); return cameraFor(target.bbox, screen, target).scale * box.height }
  assert.ok(high({ whole: true }) < 0.9 * screen.h, `${high({ whole: true })}`); assert.ok(high({ whole: true }) > high({}) + 40, 'larger than over a line of words')
  assert.ok(Math.abs(high({ whole: true, fill: 1 }) - screen.h) < 1, 'one whose frame was made as the screen fills it')
})

test('on a phone the words a step says are not dimmed for a box that is wider than the screen', () => {
  // (a step of a real presentation: its sentence fits, the box around it is 477 wide in a frame of 468)
  const boxes = new Map([['stone', { x: -222, y: -92, width: 39, height: 42 }], ['idea', { x: -402, y: 62, width: 170, height: 170 }], ['words', { x: -536, y: -315, width: 477, height: 107 }]])
  const step = { layout: 'group', camera: { fill: 1, roll: 0, whole: true }, lit: ['stone', 'idea', 'words'], own: ['words'], nodeIds: ['stone', 'idea', 'words'], box: { x: -838, y: -117, width: 836, height: 470 }, phone: { box: { x: -564, y: -384, width: 468, height: 768 }, fill: 1 } }
  for (const w of [390, 320]) {
    assert.deepEqual(litOnScreen(step, { w, h: 844 }, boxes, { spoken: step.own }).lit, ['stone', 'idea', 'words'], `${w} wide`)
    assert.deepEqual(litOnScreen(step, { w, h: 844 }, boxes).lit, ['stone', 'idea'], 'any other presentation dims a note its frame cuts, as before')
  }
})

test('a note is in the light as the ground of a lit one only where it lies under it', () => {
  const box = (x, y, width, height) => ({ x, y, width, height })
  const boxes = new Map([['sea', box(0, 0, 900, 600)], ['wave', box(120, 120, 40, 10)], ['island', box(100, 100, 300, 200)], ['card', box(150, 150, 60, 60)]])
  assert.deepEqual(onTheirGround(['sea', 'wave', 'island'], ['wave'], boxes), ['sea', 'wave'], 'a wave runs on under the island: the island waits for its own light')
  assert.deepEqual(onTheirGround(['sea', 'island', 'card'], ['card'], boxes), ['sea', 'island', 'card'], 'a card stands on its island')
  assert.deepEqual(onTheirGround(['island', 'wave'], ['wave', 'island'], boxes), ['island', 'wave'], 'a step names it: lit')
  assert.equal(onTheirGround(undefined, 'all', boxes), undefined)
})

test('what comes, is typed, is said and shines at a second', () => {
  const film = readFilm(cleanTimetable(table({ hands: [{ title: 'Mara', color: '#E5452F' }], steps: [TIMES[0], { ...TIMES[1], words: [1.5, 3.8] }, TIMES[2]],
    cues: [{ kind: 'arrive', at: 0.5, notes: ['early'] }, { kind: 'arrive', at: 2, notes: ['up'], how: 'stand' }, { kind: 'type', at: 2, to: 3, note: 'one' }, { kind: 'dot', at: 3, note: 'one', hand: 0 }, { kind: 'keep', at: 3.4, note: 'one' }, { kind: 'chip', at: 4.2, to: 4.8, note: 'late', hand: 0 }, { kind: 'glow', at: 1, to: 9, place: [0, 0], r: 50, up: 0, down: 0, dies: [6, 7] }, { kind: 'beam', at: 1, to: 10, place: [0, 0], up: 0, down: 0, turn: [[1, 0], [2, 90], [3, 180]] }] }), STEPS))
  assert.deepEqual(film.comesIn.map((all) => all.map(({ ids, at, how }) => [ids[0], at, how])), [[['early', 500, 'pop']], [['up', 1000, 'stand']], [['late', 800, 'pop']]], 'each in its own step, by that step\'s clock')
  assert.deepEqual(film.quietIn.map((all) => all.map(({ note }) => note)), [[], ['one'], []])
  const kinds = (t) => film.at(t).cues.map(({ kind }) => kind).filter((kind) => !['glow', 'beam'].includes(kind))
  assert.deepEqual([1.5, 2.5, 3.2, 3.5, 4.1].map(kinds), [['keep'], ['type', 'keep'], ['type', 'dot', 'keep'], ['type', 'dot', 'keep'], []])
  assert.deepEqual([1.4, 2.5, 3.7, 3.8].map((t) => Math.round(film.wordsAt(1, t) * 10) / 10), [0, 1, 0.5, 0]); assert.equal(film.wordsAt(2, 5), null)
  const light = (t, calm) => film.lightsAt(t, calm).find(({ kind }) => kind === 'glow').strength, turn = (t, calm) => film.lightsAt(t, calm).find(({ kind }) => kind === 'beam').turn
  assert.equal(light(5.9), 1); assert.equal(light(7.1), 0); assert.equal(light(6.1, true), 0, 'with less motion it is out at once'); assert.equal(turn(2), 90); assert.deepEqual([1.2, 2, 2.9, 3, 9].map((t) => turn(t, true)), [0, 90, 90, 180, 180], 'with less motion it is at one place after the other, and on no way between them')
  // no more than three flashes in any second, for whoever can't bear them
  const run = Array.from({ length: 101 }, (_, k) => light(6 + k / 100)); assert.ok(run.filter((v, k) => k > 0 && k < 100 && v > run[k - 1] && v >= run[k + 1]).length <= 2)
})

test('any second, asked in any order, has the same answer', () => {
  const film = readFilm(cleanTimetable(table({ hands: [{ title: 'Mara', color: '#E5452F' }], cues: [{ kind: 'hand', hand: 0, path: [[2, 0, 0], [3, 100, 0]] }, { kind: 'press', at: 3, hand: 0 }, { kind: 'type', at: 5, to: 6, note: 'one' }], captions: [{ at: 1, to: 2, text: 'Hello' }] }), STEPS))
  const seconds = Array.from({ length: 101 }, (_, k) => k / 10), forth = seconds.map((t) => JSON.stringify(film.at(t))), back = [...seconds].reverse().map((t) => JSON.stringify(film.at(t))).reverse()
  assert.deepEqual(back, forth)
  assert.deepEqual([0, 0.99, 1, 2.9, 3, 3.9, 4, 10, 99].map((t) => film.at(t).step), [0, 0, 1, 1, 1, 1, 2, 2, 2])
  assert.deepEqual([[1, 0], [2, 1000], [3, 2000]].map(([t]) => film.at(t).ms), [0, 1000, 2000]); assert.equal(film.at(2.9).moving, true); assert.equal(film.at(3).moving, false)
  assert.equal(film.at(1.5).caption, 'Hello'); assert.equal(film.at(2).caption, '')
  const [hand] = film.at(2.5).hands; assert.deepEqual([hand.title, hand.x, hand.y], ['Mara', 50, 0]); assert.equal(film.at(3).hands[0].pressed, 1); assert.ok(film.at(2.94).hands[0].pressed > 0.4 && film.at(2.94).hands[0].pressed < 0.6, 'a press comes and goes'); assert.equal(film.at(5.5).cues[0].share, 0.5)
})

test('the camera goes on while a step stands, and there is no step in it anywhere', () => {
  const film = readFilm(cleanTimetable(table({ seconds: 12, steps: [TIMES[0], { ...TIMES[1], drift: [6, 0.5, 0.02] }, { ...TIMES[2], to: 6 }] }), STEPS))
  assert.deepEqual(film.at(3).sway, [0, 0, 0]); assert.ok(film.at(3.9).sway[0] > 2); assert.deepEqual(film.at(6).sway, [0, 0, 0])
  let was = film.at(2.9).sway[0], most = 0
  for (let t = 2.9; t < 6.2; t += 1 / 60) { const now = film.at(t).sway[0]; most = Math.max(most, Math.abs(now - was)); was = now }
  assert.ok(most < 0.25, `the largest change from frame to frame is ${most} degrees`)
})

// ── the clock ──
/** A machine whose frames take as long as `frames` says, and a sound card that is `skew` parts fast and answers a buffer at a time. */
function play(seconds, { frame, sound = true, skew = 0, buffer = 0.0107, late = 0.02 } = {}) {
  let page = 1000
  const from = page, truth = (ms) => Math.max(0, ((ms - from) / 1000 - late) * (1 + skew))
  const clock = createClock({ now: () => page, heard: (ms) => (sound ? Math.floor(truth(ms) / buffer) * buffer : null) })
  clock.go(0)
  const seen = []
  while (page - from < seconds * 1000) { page += frame(seen.length); seen.push({ said: clock.read(page), heard: sound ? truth(page) : (page - from) / 1000 }) }
  return seen
}
const apart = (seen) => seen.slice(30).map(({ said, heard }) => Math.abs(said - heard) * 1000).sort((a, b) => a - b)

test('eighty seconds on, the picture is where the sound is', () => {
  // (a sound card runs up to a thousandth faster or slower than the page: 80 ms by the end)
  for (const skew of [0, 0.001, -0.001]) { const gaps = apart(play(80, { frame: () => 1000 / 60, skew })); assert.ok(gaps.at(-1) < 15, `with the card ${skew * 1000} thousandths off: ${gaps.at(-1).toFixed(1)} ms`) }
  assert.ok(apart(play(80, { frame: () => 1000 / 60, sound: false })).at(-1) < 0.001)
})

test('a slow machine leaves pictures out, never the beat, and no picture goes back', () => {
  const slow = play(80, { frame: (k) => [180, 90, 250][k % 3] }), stall = play(20, { frame: (k) => (k === 300 ? 900 : 1000 / 60) })
  assert.ok(apart(slow).at(-1) < 25, `${apart(slow).at(-1)} ms`); assert.ok(apart(stall).at(-1) < 25)
  for (const seen of [slow, stall, play(30, { frame: (k) => 8 + (k * 7) % 23, skew: -0.001 })]) assert.ok(seen.every(({ said }, k) => !k || said >= seen[k - 1].said))
  assert.ok(slow.length < 500)
})

// Red on a busy machine as a phone was turned (2026-12-30): 4.904 became 4.839. The sound was late, and the picture went back to it.
test('sound that comes late is waited for: no picture goes back, and then it is where the sound is', () => {
  // (half a second and more: a busy machine drew the first picture after a jump for so long, and its sound had stood still meanwhile)
  for (const late of [0.09, 0.2, 0.3, 0.45, 0.55, 1.2]) {
    let page = 0
    // (nothing is heard until then, and from then on it is that much behind)
    const heard = (ms) => (ms / 1000 > late ? ms / 1000 - late : null), clock = createClock({ now: () => page, heard }), seen = []
    clock.go(0)
    for (; page < 3000; page += 1000 / 60) seen.push(clock.read(page))
    assert.ok(seen.every((t, k) => !k || t >= seen[k - 1]), `${late} s late: none goes back`)
    assert.ok(Math.abs(seen.at(-1) - (page / 1000 - 1 / 60 - late)) < 0.015, `${late} s late: ${seen.at(-1)}`)
    assert.ok(Math.max(...seen.slice(1).map((t, k) => t - seen[k])) < 0.04, 'and it goes on without a jump')
  }
  // sound that was gone for longer is taken up where it is
  let page = 0, behind = 0
  const clock = createClock({ now: () => page, heard: (ms) => ms / 1000 - behind }); clock.go(0); page = 5000; assert.equal(clock.read(), 5)
  behind = 2; page = 5016; assert.ok(Math.abs(clock.read() - 3.016) < 1e-9)
})

test('left, the second is never before the picture on screen, however far behind its sound is', () => {
  for (const gone of [0.05, 0.4, 0.6, 2]) for (const way of ['hold', 'left']) {
    let page = 0, behind = 0
    const clock = createClock({ now: () => page, heard: (ms) => ms / 1000 - behind }); clock.go(0); page = 5000
    // (drawn for the moment it is seen, a little ahead of now)
    const drawn = clock.read(page + 30)
    behind = gone; page = 5010
    assert.equal(clock[way](), drawn, `${way}, its sound ${gone} s behind`); assert.equal(clock[way](), drawn, 'and asked again')
  }
})

test('the next scene is counted from the picture on screen, also where its sound has just fallen far behind', () => {
  let page = 0, behind = 0, picture = null
  const shown = [], starts = [0, 4, 8], win = { performance: { now: () => page }, requestAnimationFrame: (draw) => { picture = draw; return 1 }, cancelAnimationFrame() {}, document: { addEventListener() {}, removeEventListener() {} } }
  const film = { seconds: 12, before: (second) => starts.filter((one) => one < second - 1.5).at(-1) ?? 0, after: (second) => starts.find((one) => one > second + 0.05) ?? null }
  const player = createPlayer({ win, film, stage: { show: (t) => shown.push(t), look: { on: () => false, drop() {} } }, sound: () => ({ heard: (ms) => ms / 1000 - behind, play() {}, hold() {}, turn() {}, destroy() {} }) })
  player.play(); page = 4100; picture(page)
  assert.ok(shown.at(-1) > 4.05, 'the second scene is on')
  behind = 1; page = 4110; player.scene(1)
  assert.equal(shown.at(-1), 8, 'and the way goes to the third, not to the one that is on')
})

test('sound begins at the second it was asked for, and where the picture is only when the card was slow to wake', async () => {
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {}, setTargetAtTime() {} })
  for (const [gone, from] of [[0.1, 3], [0.5, 3.5]]) {
    const begun = [], node = (more) => ({ connect: (to) => to, disconnect() {}, ...more })
    let picture = 3
    const ctx = { state: 'suspended', currentTime: 0, destination: node(), resume: async () => { ctx.state = 'running'; picture += gone }, close: async () => {}, createGain: () => node({ gain: param() }),
      createDynamicsCompressor: () => node({ threshold: param(), ratio: param(), knee: param(), attack: param(), release: param() }), createBufferSource: () => node({ start: (when, offset) => begun.push(offset), stop() {} }) }
    const sounds = { buffers: new Map([['bed', { duration: 60 }]]), each() {}, done: Promise.resolve() }
    createSound({ timetable: { music: { parts: [['bed', 0, 13, 0]] } }, sounds, ctx, second: () => picture }).play(3)
    await new Promise((done) => { setImmediate(done) }) // eslint-disable-line no-await-in-loop -- two small ones
    assert.equal(begun.length, 1); assert.ok(Math.abs(begun[0] - from - 0.06) < 1e-9, `the picture ${gone} s on: from ${begun[0]}`)
  }
})

test('held, the second stands; on again, it goes on from the same one', () => {
  let page = 0
  const clock = createClock({ now: () => page }); clock.go(0); page = 2500; const held = clock.hold(); assert.equal(held, 2.5)
  page = 60000; assert.equal(clock.read(), 2.5); clock.go(); page = 60016; assert.ok(Math.abs(clock.read() - 2.516) < 1e-9)
  clock.hold(71.7); assert.equal(clock.read(), 71.7); assert.equal(clock.running, false)
})

test('what a sound card cannot mean is not taken', () => {
  const ctx = (contextTime, performanceTime, currentTime, state = 'running') => ({ state, currentTime, getOutputTimestamp: () => ({ contextTime, performanceTime }) })
  assert.ok(Math.abs(heardAt(ctx(4, 1000, 4.12), 1100, 1100) - 4.1) < 1e-9)
  assert.equal(heardAt(ctx(4, 1000, 4.02), 9000, 9000), null, 'it still names the time before a pause')
  assert.equal(heardAt(ctx(0, 0, 0.01), 10, 10), null); assert.equal(heardAt(ctx(4, 1000, 4, 'suspended'), 1000, 1000), null)
  assert.ok(Math.abs(heardAt({ state: 'running', currentTime: 3, outputLatency: 0.1 }, 50, 50) - 2.9) < 1e-9, 'a browser that has no such answer')
})
