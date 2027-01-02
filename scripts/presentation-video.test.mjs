// A presentation as a video: when it moves and what is heard, how a tall one is laid out, and the file it ends in. The pictures
// themselves are looked at in a browser (scripts/presentation-video-page.test.mjs).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { around, composed } from '../web/app/imports/ui/components/presentations/video/compose.mjs'
import { heightOfSaid, saidOn, writeSaid } from '../web/app/imports/ui/components/presentations/video/closing.mjs'
import { creditIn, creditsToPost, shortCredits } from '../web/app/imports/ui/components/presentations/video/credit.mjs'
import { creditText } from '../web/app/imports/api/common/picture-credit.mjs'
import { gradientOf, layersOf, readLayer } from '../web/app/imports/ui/components/presentations/video/ground.mjs'
import { mp4Of } from '../web/app/imports/ui/components/presentations/video/mp4.mjs'
import { CLOSING, FPS, IN_SIGHT, SHAPES, TOO_LONG, TOO_MANY, layoutOf, planOf, planOwn, shorten, sizeOf, sooner, standsFor, steadied } from '../web/app/imports/ui/components/presentations/video/plan.mjs'
import { piecesOf } from '../web/app/imports/ui/components/presentations/timed/sound.mjs'
import { laidFor } from '../web/app/imports/ui/components/presentations/video/room.mjs'
import { lagOf } from '../web/app/imports/ui/components/presentations/video/sound.mjs'
import { NO_VIDEO, NOT_SECURE, pictureAs, sizeWords, videoAs, whatItMakes, whyNoVideo } from '../web/app/imports/ui/components/presentations/video/support.mjs'
import { SCORES } from '../web/app/imports/ui/components/presentations/sound/score.mjs'
import { landsAt } from '../web/app/imports/ui/components/presentations/sound/grid.mjs'

const box = (x, y, width = 400, height = 300) => ({ x, y, width, height })
const lift = (turn = 0, tilt = 40, more = {}) => ({ on: true, turn, tilt, ...more })
const deck = [{ sid: 'a', box: box(0, 0) }, { sid: 'b', box: box(900, 0) }, { sid: 'c', box: box(900, 0), lift: lift(20) }, { sid: 'd', box: box(1200, 200), lift: lift(-60, 65) }, { sid: 'e', box: box(1500, 0), lift: lift(10) }, { sid: 'f', box: box(0, 900) }]
const said = ['One short line', 'A line that takes a little longer to read than the first one did', 'Up', 'There', 'And here', 'The end of it']

test('every move lands on a stroke of the music, counted from where the camera first rises', () => {
  for (const score of Object.keys(SCORES)) {
    const plan = planOf({ steps: deck, said, score }), { bpm, strokes } = SCORES[score], stroke = (60 / bpm) * strokes, first = plan.moves.find(({ kind }) => kind === 'lift')
    assert.equal(plan.moves.length, 5)
    for (const { step, lands } of plan.moves) { const n = (lands - first.lands) / stroke; assert.ok(Math.abs(n - Math.round(n)) * stroke < 1 / FPS / 2, `${score}: step ${step} lands ${(n - Math.round(n)) * stroke} s off`) }
    const round = 16 * (60 / bpm), into = (first.lands + plan.music.phase) % round
    assert.ok(Math.min(into, round - into) < 1e-6, 'a round of the music begins there')
  }
})

test('a move is seen to land where the plan says: at the share of its way that its kind has', () => {
  const plan = planOf({ steps: deck, said })
  for (const { from, to, lands, kind, step } of plan.moves) {
    const at = plan.timetable.steps[step]
    assert.ok(Math.abs(at.from - from) < 0.002 && Math.abs(at.to - to) < 0.002, 'the timetable is the plan')
    const share = (lands - from) / (to - from)
    if (kind !== 'move') assert.ok(Math.abs(share - landsAt(kind, at.feel, 1)) < 1e-6, `${kind} ${share}`)
    assert.ok(share > 0.4 && share <= 1)
  }
})

test('nothing is on for less time than it takes to read', () => {
  const long = Array(30).fill('word').join(' '), plan = planOf({ steps: deck, said: [said[0], long, ...said.slice(2)] })
  plan.timetable.steps.forEach(({ to }, k) => {
    const until = plan.timetable.steps[k + 1]?.from ?? plan.closes, needs = standsFor({ said: [said[0], long, ...said.slice(2)][k] }, 0)
    assert.ok(until - to >= needs - 0.002, `step ${k} stands ${until - to}, needs ${needs}`)
  })
  assert.ok(standsFor({ said: long }, 0) > 9)
  assert.equal(standsFor({ asked: 60 }, 2), 12, 'a step that waits for its speaker does not wait in a film')
})

test('the last step is read, and then the closing begins on a bar', () => {
  const plan = planOf({ steps: deck, said })
  assert.ok(plan.seconds - plan.closes >= CLOSING - 1e-6 && plan.seconds - plan.closes < CLOSING + 1 / FPS + 1e-6)
  assert.ok(Math.abs(plan.seconds * FPS - Math.round(plan.seconds * FPS)) < 0.05, 'whole pictures')
  assert.deepEqual(plan.hits.at(-1).slice(0, 2), ['end', plan.closes])
})

test('a cut takes no time, a presentation without 3D has music too, and one that is too long says so', () => {
  const cut = planOf({ steps: [deck[0], { ...deck[2], lift: lift(0, 40, { glide: { cut: true } }) }], said })
  assert.equal(cut.moves[0].from, cut.moves[0].to)
  const flat = planOf({ steps: deck.map(({ lift: _, ...step }) => step), said })
  assert.ok(flat.moves.every(({ kind }) => kind === 'flight') && flat.music && flat.hits.length)
  const endless = planOf({ steps: Array.from({ length: 70 }, (_, k) => ({ sid: `s${k}`, box: box(k * 500, 0) })), said: Array(70).fill(Array(40).fill('word').join(' ')) })
  assert.deepEqual([endless.problem, endless.fits], [TOO_LONG, false], 'and a shorter one would be too long too')
  const near = { steps: Array.from({ length: 40 }, (_, k) => ({ sid: `s${k}`, box: box(k * 500, 0) })), said: Array(40).fill(Array(20).fill('word').join(' ')) }
  assert.deepEqual([planOf(near).problem, planOf(near).fits], [TOO_LONG, true])
  assert.equal(planOf({ ...near, shorter: true }).problem, undefined, 'it does fit')
  const many = planOf({ steps: Array.from({ length: 81 }, (_, k) => ({ sid: `s${k}`, box: box(k * 500, 0) })) })
  assert.deepEqual([many.problem, many.fits], [TOO_MANY, false])
  assert.ok(planOf({ steps: [] }).problem)
  assert.ok(planOf({ steps: [deck[0]], said }).seconds > CLOSING)
})

test('a presentation with a timetable keeps it, and its closing picture comes after it', () => {
  const timetable = { seconds: 20.5, steps: [{ step: 'a', from: 0, to: 0 }, { step: 'b', from: 4, to: 6 }], hits: [['bell', 6, 0, 440]] }
  const plan = planOwn(timetable)
  assert.equal(plan.timetable, timetable)
  assert.ok(Math.abs(plan.seconds - 20.5 - CLOSING) < 1 / FPS)
  assert.ok(Math.abs(planOwn(timetable, { closing: false }).seconds - 20.5) < 1 / FPS)
})

test('while a step stands, the camera goes less far round it in a tall film, where the sides are near', () => {
  const [wide, tall] = [false, true].map((narrow) => planOf({ steps: deck, said, narrow }).timetable.steps.map(({ drift = [0, 0, 0] }) => Math.abs(drift[0])))
  for (const [k, { drift }] of planOf({ steps: deck, said, narrow: true }).timetable.steps.entries()) if (deck[k].lift) assert.ok(drift[2] < 0, 'and back, never in')
  wide.forEach((turn, k) => assert.ok(deck[k].lift ? tall[k] > 0 && tall[k] < turn / 2 : tall[k] === 0 && turn === 0, `${k}: ${tall[k]} of ${turn}`))
})

test('the camera goes on another way, or back, where something a step is about would leave the picture meanwhile', () => {
  const page = { w: 960, h: 540 }, drift = [2, 0, 0.01], gate = { id: 'gate', box: box(0, 0) }, far = { id: 'far', box: box(900, 0) }
  // (each degree round moves everything ten to the right; nearer is larger, round the middle)
  const stands = (places) => ([round, , nearer]) => places.map(([one, left, right]) => { const at = (x) => 480 + (x - 480) * Math.exp(nearer) + 10 * round; return { ...one, left: at(left), right: at(right), top: 200, bottom: 300 } })
  assert.equal(steadied(drift, 4, stands([[gate, 300, 500]]), page)[0], 2, 'with room on both sides it is as planned')
  const other = steadied(drift, 4, stands([[gate, 800, 940]]), page)
  assert.equal(other[0], -2, 'the other way round')
  const both = steadied(drift, 4, stands([[gate, 12, 100], [far, 860, 945]]), page)
  for (const share of [0.5, 1]) for (const one of stands([[gate, 12, 100], [far, 860, 945]])(both.map((rate) => rate * 4 * share))) assert.ok(one.left >= 0 && one.right <= 960, `${one.id} ${one.left} to ${one.right}`)
  assert.equal(steadied(drift, 4, stands([[gate, 900, 1200]]), page)[0], 2, 'what is cut as it lands was meant that way')
})

test('a shorter film is read more quickly and never not at all; a film that ends where it begins ends there', () => {
  const steps = deck.map((step) => ({ ...step, duration: 2000 })), usual = planOf({ steps, said }), shorter = planOf({ steps, said, shorter: true })
  assert.ok(shorter.closes < 0.8 * usual.closes, `${shorter.closes} and ${usual.closes}`)
  assert.equal(usual.asked, 12, 'what the steps ask for, for the line that says why it is longer')
  for (const line of said) assert.ok(standsFor({ said: line }, 0, true) >= 0.45 + 0.2 * line.split(' ').length - 1e-9)
  for (const { lands } of shorter.moves) { const { bpm, strokes } = SCORES['first-light'], n = (lands - shorter.moves.find(({ kind }) => kind === 'lift').lands) / ((60 / bpm) * strokes); assert.ok(Math.abs(n - Math.round(n)) < 0.02, 'on the music') }
  const round = planOf({ steps: [...steps, { ...steps[0], sid: 'again' }], said: [...said, said[0]], loop: true })
  assert.ok(round.again && round.seconds - round.moves.at(-1).to < 1 / FPS + 1e-3, 'its last picture is the one it begins with')
  assert.ok(!round.hits.some(([name]) => name === 'end'))
  assert.equal(CLOSING, 2)
})

test('a film that ends where it begins is made whatever the second its camera arrives at: a third of one too', () => {
  // (it may fly there, or cut: then it sets out at that same moment)
  for (const glide of [{}, { cut: true }]) {
    const steps = [...deck.slice(0, 3), { ...deck[0], sid: 'again', lift: lift(0, 40, { glide }) }]
    let thirds = 0
    for (const score of Object.keys(SCORES)) for (let ms = 3000; ms < 5000; ms += 3.7) {
      const plan = planOf({ steps: steps.map((step) => ({ ...step, duration: ms })), score, loop: true })
      assert.equal(plan.problem, undefined, `${score}, ${ms} ms a step, ${JSON.stringify(glide)}`)
      assert.ok(plan.timetable.steps.at(-1).to <= plan.seconds)
      if (plan.moves.at(-1).to > plan.seconds) thirds += 1
    }
    assert.ok(thirds, 'one of them arrives after the last thousandth')
  }
})

test('the three shapes are 1080 lines, the short way', () => {
  assert.deepEqual(Object.values(SHAPES).map(sizeOf), [{ width: 1920, height: 1080 }, { width: 1080, height: 1920 }, { width: 1080, height: 1080 }])
})

// ── a tall one is laid out for tall ──
const note = (id, x, y, width, height, text = '', fontSize = 28) => ({ options: { id, xPos: x, yPos: y, width, height, text, fontSize } })
const words = 'enough words in here that this one has something to say'
const screen = { page: { w: 432, h: 768 }, room: { y: 64, w: 432, h: 574 }, by: 2.5 }
const cards = [0, 1, 2].flatMap((k) => [note(`card${k}`, k * 700, 100, 640, 400), note(`words${k}`, k * 700 + 40, 140, 560, 300, words)])
const row = { sid: 's', box: box(0, 0, 2040, 600), nodeIds: cards.map(({ options }) => options.id), lit: 'all', duration: 9000, camera: { fill: 0.9, roll: 3 } }
const frameOf = (step) => { const scale = Math.min((432 * step.phone.fill) / step.phone.box.width, (574 * step.phone.fill) / step.phone.box.height); return { scale, w: 432 / scale, h: 768 / scale } }

test('three cards side by side, too small to read on a tall screen, are three stops; each shows its own card whole', () => {
  const { steps, from } = composed([row], cards, screen)
  assert.deepEqual(from, [0, 0, 0])
  steps.forEach((step, k) => {
    assert.deepEqual([...step.nodeIds].sort(), [`card${k}`, `words${k}`])
    assert.deepEqual(step.phone.box, box(k * 700, 100, 640, 400))
    assert.ok(28 * frameOf(step).scale * 2.5 > 25, 'it can be read')
    assert.equal(step.camera.roll, 0)
  })
  assert.ok(new Set(steps.map(({ sid }) => sid)).size === 3)
  assert.ok(Math.abs(steps.reduce((sum, { duration }) => sum + duration, 0) - 9000) < 1)
})

test('no stop shows half a note: what its edge would cut is away', () => {
  const beside = note('beside', 700, 620, 640, 200, words), all = [...cards, beside], { steps } = composed([row], all, screen)
  for (const step of steps) {
    const { w, h } = frameOf(step), c = step.phone.box, seen = box(c.x + c.width / 2 - w / 2, c.y + c.height / 2 - (h * 351) / 768, w, h)
    for (const { options: o } of all) {
      const b = box(o.xPos, o.yPos, o.width, o.height), meets = b.x < seen.x + w && b.x + b.width > seen.x && b.y < seen.y + h && b.y + b.height > seen.y, whole = b.x >= seen.x && b.x + b.width <= seen.x + w && b.y >= seen.y && b.y + b.height <= seen.y + h
      if (meets && !whole) assert.ok(step.hide.includes(o.id), `${o.id} is cut on ${step.sid}`)
    }
    for (const id of step.nodeIds) assert.ok(!step.hide.includes(id))
  }
})

test('what can be read at once stays one stop, a drawing never stands alone, and a step in 3D is left as it is', () => {
  const few = [note('t', 0, 0, 600, 80, 'A heading of some length', 44), note('b', 0, 120, 600, 300, words, 40)]
  assert.equal(composed([{ ...row, nodeIds: ['t', 'b'], box: box(0, 0, 600, 420) }], few, screen).steps.length, 1)
  const drawn = [note('pic', 0, 0, 900, 900), note('w', 1000, 0, 900, 900, words, 40)]
  for (const step of composed([{ ...row, nodeIds: ['pic', 'w'], box: box(0, 0, 1900, 900) }], drawn, screen).steps) assert.ok(step.nodeIds.includes('w'))
  const solid = { ...row, lift: lift() }
  assert.equal(composed([solid], cards, screen).steps[0], solid)
})

test('a flat step its deck laid out for a phone keeps that layout and fills the width; on a square one, where it has no place, it shows all it is about', () => {
  const all = [note('w', 0, 0, 400, 100, 'A heading'), note('pic', 900, 0, 600, 500)]
  const step = { sid: 's', box: box(0, 0, 1500, 500), nodeIds: ['w', 'pic'], camera: { cover: true, fill: 1 }, phone: { box: box(800, -300, 800, 900), fill: 0.94, place: { w: { x: 900, y: -200 } } } }
  const [tall] = composed([step], all, screen).steps
  assert.deepEqual(tall.phone, { ...step.phone, box: box(900, -200, 600, 700), fill: 0.9 }, 'the words over the drawing, and no air beside them')
  const [square] = composed([step], all, { page: { w: 540, h: 540 }, room: { y: 20, w: 540, h: 500 }, by: 2 }).steps
  assert.deepEqual(square.box, box(0, 0, 1500, 500))
  assert.deepEqual([square.camera.cover, square.camera.fill], [false, 0.9], 'whole, with air at its sides')
  // (its title may be named only as its own words: it is shown whole there too, never cut at the edge)
  const [title, ...rest] = step.nodeIds, [titled] = composed([{ ...step, nodeIds: rest, own: [title] }], all, { page: { w: 540, h: 540 }, room: { y: 20, w: 540, h: 500 }, by: 2 }).steps
  assert.deepEqual(titled.box, square.box)
})

test('what is lit and in full view on a wide screen is lit in a tall film too: a heading over the frame, a card beside it', () => {
  const head = note('head', 0, -300, 1800, 160, 'A heading over it all', 90), far = note('far', 0, 4000, 1800, 160, 'Lit, and far out of view', 90), all = [head, far, ...cards]
  const { steps } = composed([{ ...row, nodeIds: ['card1', 'words1'], lit: ['head', 'far', ...cards.map(({ options }) => options.id)], box: box(0, 60, 2040, 480), camera: { fill: 0.7 } }], all, screen), lit = new Set(steps.flatMap((step) => step.lit))
  for (const { options: { id } } of [head, ...cards]) assert.ok(lit.has(id), `${id} is dark`)
  assert.ok(!lit.has('far'))
})

test('a card is lit whole: its heading comes with the part of it the step is about, but a ground under everything brings nothing', () => {
  const card = note('card', 0, 0, 1200, 1500), head = note('head', 60, 60, 1000, 160, 'The heading of it', 90), part = note('part', 60, 1000, 1080, 440, words, 60), ground = note('ground', -4000, -4000, 9000, 9000), other = note('other', 3000, 3000, 900, 400, words, 60), all = [ground, card, head, part, other]
  const { steps } = composed([{ ...row, nodeIds: ['part'], lit: all.map(({ options }) => options.id), box: box(60, 1000, 1080, 440), camera: { fill: 0.9 } }], all, screen)
  assert.deepEqual([...new Set(steps.flatMap((step) => step.lit))].sort(), ['card', 'head', 'part'])
  const beside = [note('next', 1300, 0, 1200, 1500), note('its', 1360, 1000, 1080, 440, words, 60)]
  assert.deepEqual(composed([{ ...row, nodeIds: ['part'], lit: ['card', 'head', 'part'], box: box(60, 1000, 1080, 440) }], [...all, ...beside], screen).steps[0].cut, ['its'], 'words on a card beside it stay dark with their card')
  const bar = note('bar', 700, 500, 300, 900, '61 %', 90)
  assert.deepEqual(composed([{ ...row, nodeIds: ['bar'], lit: ['card', 'head', 'bar'], box: box(700, 500, 300, 900) }], [card, head, bar], screen).steps[0].lit, ['bar'], 'a close look at one bar stays close')
})

test('a source stays with the words it belongs to, a line under its heading too; rows of a table are things of their own', () => {
  const said = note('said', 860, 0, 2700, 170, '“Think of it like a port for all of your tools.”', 72), source = note('source', 860, 190, 2700, 56, 'The documentation, What is this protocol?', 40), port = note('port', 0, 0, 760, 300)
  for (const { nodeIds } of composed([{ ...row, nodeIds: ['port', 'said', 'source'], box: box(0, 0, 3600, 300) }], [port, said, source], screen).steps) assert.equal(nodeIds.includes('said'), nodeIds.includes('source'))
  const rows = Array.from({ length: 6 }, (_, k) => note(`r${k}`, 0, k * 420, 1500, 400, words, 24))
  assert.ok(composed([{ ...row, nodeIds: rows.map(({ options }) => options.id), box: box(0, 0, 1500, 2500) }], rows, screen).steps.length > 1)
})

test('where the map of everything is left out, a film begins with its title, unless the next step shows it', () => {
  const title = note('title', 0, -500, 3000, 260, 'Blame the system', 200), under = note('under', 0, -220, 3000, 80, 'How a team learns from an outage', 60), number = note('number', 3400, -500, 300, 300, '7', 300)
  const many = [title, under, number, ...Array.from({ length: 60 }, (_, k) => note(`n${k}`, (k % 10) * 700, Math.floor(k / 10) * 500, 600, 400, words))], map = { sid: 'map', box: box(0, -500, 7000, 3500), nodeIds: many.map(({ options }) => options.id), lit: 'all' }
  const one = { sid: 'one', nodeIds: ['n0'], lit: ['n0'], box: box(0, 0, 600, 400), camera: { fill: 0.9 } }, begun = composed([map, one], many, screen)
  assert.deepEqual([begun.from, [...begun.steps[0].lit].sort()], [[0, 1], ['title', 'under']])
  assert.deepEqual(begun.steps[0].phone.box, box(0, -500, 3000, 360))
  assert.deepEqual(composed([map, { ...one, lit: ['title', 'under'], nodeIds: ['title', 'under'], box: box(0, -500, 3000, 360) }], many, screen).from, [1])
})

test('a film does not begin with a map of everything', () => {
  const many = Array.from({ length: 60 }, (_, k) => note(`n${k}`, (k % 10) * 700, Math.floor(k / 10) * 500, 600, 400, words)), map = { sid: 'map', box: box(0, 0, 7000, 3000), nodeIds: many.map(({ options }) => options.id), lit: 'all' }
  const { steps, from } = composed([map, { ...map, sid: 'one', nodeIds: ['n0'], lit: ['n0'], box: box(0, 0, 600, 400) }, { ...map, sid: 'end' }], many, screen)
  assert.deepEqual(from, [1, 2])
  assert.deepEqual(steps[1].phone.box, box(0, 0, 6900, 2900), 'as large as its notes are, not as the frame round them')
  assert.equal(composed([map], many, screen).steps.length, 1, 'unless there is nothing else')
})
test('around', () => assert.deepEqual(around([box(0, 0, 10, 10), box(20, 5, 10, 10)]), box(0, 0, 30, 15)))

// ── the file ──
const u32 = (b, at) => new DataView(b.buffer, b.byteOffset).getUint32(at)
const name = (b, at) => String.fromCharCode(...b.subarray(at, at + 4))
const INTO = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'edts'])
function boxes(b, from = 0, to = b.length, path = '') {
  const out = []
  for (let at = from; at < to;) { const long = u32(b, at), type = name(b, at + 4); assert.ok(long >= 8 && at + long <= to, `${path}${type} is ${long} long`); out.push({ path: `${path}${type}`, at: at + 8, end: at + long }); if (INTO.has(type)) out.push(...boxes(b, at + 8, at + long, `${path}${type}/`)); at += long }
  return out
}
const whole = (parts) => new Uint8Array(Buffer.concat(parts.map((part) => Buffer.from(part))))
const bytes = (n, v) => new Uint8Array(n).fill(v)
// (three pictures shown in another order than they are decoded in, and sound that begins before it is heard)
const film = [
  { kind: 'video', clock: 30000, width: 1920, height: 1080, config: bytes(9, 1), long: 4000, samples: [[0, true], [3000], [1000], [2000]].map(([pts, key = false], k) => ({ data: bytes(10 + k, 100 + k), pts, long: 1000, key })) },
  { kind: 'audio', clock: 48000, rate: 48000, channels: 2, bitrate: 192000, config: bytes(2, 9), skip: 2112, long: 6400, samples: Array.from({ length: 9 }, (_, k) => ({ data: bytes(5, 200 + k), pts: k * 1024, long: 1024 })) },
]
test('the file: its index comes first and points at each picture and each piece of sound', () => {
  const b = whole(mp4Of(film)), all = boxes(b), top = all.filter(({ path }) => !path.includes('/')).map(({ path }) => path)
  assert.deepEqual(top, ['ftyp', 'moov', 'mdat'])
  const tracks = ['stco', 'stsc', 'stsz'].map((type) => all.filter(({ path }) => path.endsWith(`/${type}`)))
  film.forEach(({ samples }, t) => {
    const [stco, stsc, stsz] = tracks.map((list) => list[t].at), chunks = u32(b, stco + 4), rows = Array.from({ length: u32(b, stsc + 4) }, (_, r) => [u32(b, stsc + 8 + r * 12), u32(b, stsc + 12 + r * 12)])
    assert.equal(u32(b, stsz + 8), samples.length)
    let k = 0
    for (let c = 0; c < chunks; c += 1) {
      let at = u32(b, stco + 8 + c * 4)
      const many = rows.findLast(([first]) => first <= c + 1)[1]
      for (let n = 0; n < many; n += 1, k += 1) { const long = u32(b, stsz + 12 + k * 4); assert.deepEqual([...b.subarray(at, at + long)], [...samples[k].data]); at += long }
    }
    assert.equal(k, samples.length)
  })
})
test('the file: pictures are shown when they should be, and the sound begins where it is heard', () => {
  const b = whole(mp4Of(film)), all = boxes(b), ctts = all.find(({ path }) => path.endsWith('/ctts')).at, elst = all.filter(({ path }) => path.endsWith('/elst')).map(({ at }) => [u32(b, at + 8), u32(b, at + 12)])
  const later = []
  for (let r = 0; r < u32(b, ctts + 4); r += 1) for (let n = 0; n < u32(b, ctts + 8 + r * 8); n += 1) later.push(u32(b, ctts + 12 + r * 8))
  assert.deepEqual(later.map((late, k) => k * 1000 + late - elst[0][1]), [0, 3000, 1000, 2000])
  assert.deepEqual(elst, [[133, 1000], [133, 2112]])
  const stss = all.filter(({ path }) => path.endsWith('/stss'))
  assert.equal(stss.length, 1)
  assert.deepEqual([u32(b, stss[0].at + 4), u32(b, stss[0].at + 8)], [1, 1])
})
test('the file: 4 GB is too large for it, and it says so before it writes one', () => {
  assert.throws(() => mp4Of([{ ...film[0], samples: [{ data: { byteLength: 0xf1000000 }, pts: 0, long: 1000, key: true }] }]), /too_large/)
})

// ── the sound's place, the ground, the browser ──
test('where a click comes out of an encoder is found to the sample, and a missing one is not made up', () => {
  const click = (i) => (i >= 500 && i < 564 ? Math.sin(((i - 500) * Math.PI) / 8) : 0), heard = new Float32Array(6000)
  for (let i = 0; i < 6000; i += 1) heard[i] = click(i - 2112)
  assert.equal(lagOf(heard, click, 500, 64), 2112)
  assert.equal(lagOf(new Float32Array(6000), click, 500, 64), null)
})
test('a CSS background is read as it is written', () => {
  assert.deepEqual(layersOf('linear-gradient(90deg, rgb(1, 2, 3) 0%, red 100%), url("a,b(c).png")'), ['linear-gradient(90deg, rgb(1, 2, 3) 0%, red 100%)', 'url("a,b(c).png")'])
  assert.deepEqual(readLayer('linear-gradient(90deg, rgb(1, 2, 3) 10%, red 100%)'), { kind: 'linear', angle: 90, stops: [['rgb(1, 2, 3)', 0.1], ['red', 1]] })
  assert.deepEqual(readLayer('radial-gradient(circle at 50% 50%, red, blue)'), { kind: 'radial', stops: [['red', 0], ['blue', 1]] })
  assert.equal(readLayer('url("https://x.test/a b.png")').url, 'https://x.test/a b.png')
  assert.equal(readLayer('conic-gradient(red, blue)'), null)
  const line = [], pen = { createLinearGradient: (...at) => { line.push(at.map((v) => Math.round(v) + 0)); return { addColorStop() {} } } }
  gradientOf(pen, { kind: 'linear', angle: 90, stops: [] }, 200, 100); gradientOf(pen, { kind: 'linear', angle: 180, stops: [] }, 200, 100)
  assert.deepEqual(line, [[0, 50, 200, 50], [100, 0, 100, 100]])
})
test('a browser that writes no AAC makes the picture alone; one that writes no H.264 makes none', async () => {
  const Yes = class { static async isConfigSupported() { return { supported: true } } }, No = class { static async isConfigSupported() { return { supported: false } } }, size = { width: 1920, height: 1080 }
  assert.deepEqual(await whatItMakes(size, 30, { VideoEncoder: Yes, VideoFrame: 1, AudioEncoder: Yes, AudioData: 1 }), { codec: 'avc1.640028', even: true, sound: true })
  assert.deepEqual(await whatItMakes(size, 30, { VideoEncoder: Yes, VideoFrame: 1, AudioEncoder: No, AudioData: 1 }), { codec: 'avc1.640028', even: true, sound: false })
  assert.deepEqual(await whatItMakes(size, 30, { VideoEncoder: Yes, VideoFrame: 1 }), { codec: 'avc1.640028', even: true, sound: false })
  assert.deepEqual(await whatItMakes(size, 30, { VideoEncoder: No, VideoFrame: 1, AudioEncoder: Yes, AudioData: 1 }), { codec: null, even: false, sound: false })
  assert.deepEqual(await whatItMakes(size, 30, {}), { codec: null, even: false, sound: false })
  // (a server at a plain http address: Chrome has no encoder there either, so it is not told to open Chrome)
  assert.equal(whyNoVideo({ isSecureContext: false }), NOT_SECURE)
  // (nor sent to an address that may not be there or opens nothing: no https one is promised, localhost is not named, as only its port 7070 answers)
  assert.doesNotMatch(NOT_SECURE, /Chrome|Safari|localhost|\bopen\b/i)
  assert.equal(whyNoVideo({ isSecureContext: true }), NO_VIDEO)
  assert.match(readFileSync(new URL('../web/app/imports/ui/components/presentations/video/VideoSheet.jsx', import.meta.url), 'utf8'), /none \? whyNoVideo\(\) : problem/)
  for (const even of [true, false]) assert.equal(videoAs({ codec: 'avc1.640028', even }, size, 30).latencyMode, 'quality')
})
test('where a browser can, every picture is as good as the next and a still one takes next to nothing; else 4 million bits a second', async () => {
  const size = { width: 1920, height: 1080 }, Steady = class { static async isConfigSupported({ bitrateMode }) { return { supported: bitrateMode !== 'quantizer' } } }
  assert.equal((await whatItMakes(size, 30, { VideoEncoder: Steady, VideoFrame: 1 })).even, false)
  const even = { codec: 'avc1.640028', even: true }, steady = { ...even, even: false }
  assert.equal(videoAs(even, size, 30).bitrateMode, 'quantizer'); assert.equal('bitrate' in videoAs(even, size, 30), false)
  assert.equal(videoAs(steady, size, 30).bitrate, 4e6); assert.equal('bitrateMode' in videoAs(steady, size, 30), false)
  assert.deepEqual(pictureAs(steady, true), { keyFrame: true })
  const { keyFrame, avc } = pictureAs(even, false)
  assert.equal(keyFrame, false); assert.ok(avc.quantizer >= 20 && avc.quantizer <= 28)
  // (the still ones are taken from a key picture: one as poor as the rest leaves patches of green and pink on a light ground)
  assert.ok(pictureAs(even, true).avc.quantizer <= 18)
})
test('the dialog says about how large the file gets where it was weighed, and the most it can be where not', () => {
  assert.equal(sizeWords(60, { rate: 200e3, sound: false }), 'about 12 MB')
  assert.equal(sizeWords(60, { rate: 200e3 }), 'about 13 MB')
  assert.equal(sizeWords(77.5, { sound: false }), 'up to 40 MB')
  assert.equal(sizeWords(1, { rate: 1000 }), 'about 1 MB')
  assert.ok(parseInt(sizeWords(77.5).split(' ')[2], 10) * 1e6 >= (4e6 / 8) * 77.5)
})
test('a tall video of a presentation with a timetable has what that says of a screen held upright: its words, its things, its camera', () => {
  const nodes = ['a', 'b', 'wide-title', 'tall-title'].map((id, k) => note(id, k * 500, 0, 400, 300)), own = lift(10, 40, { set: true })
  const steps = [{ sid: 'one', box: box(0, 0), nodeIds: ['a', 'b'], lift: own, hide: ['tall-title'] }, { sid: 'two', box: box(500, 0), nodeIds: ['b'] }]
  const timetable = { seconds: 9, steps: [{ step: 'one', from: 0, to: 0, tall: { lift: { turn: -30, near: 2 }, hold: ['a'], hide: ['wide-title'], show: ['tall-title'] } }, { step: 'two', from: 4, to: 6 }] }
  const played = (shape) => laidFor({ deck: { steps }, notes: nodes, timetable, pen }, shape).deck.steps
  for (const shape of ['tall', 'phone']) {
    const [first, second] = played(shape)
    assert.deepEqual([first.lift.turn, first.lift.near, first.lift.tilt], [-30, 2, 40], shape); assert.deepEqual(first.nodeIds, ['a']); assert.deepEqual(first.hide, ['wide-title'])
    assert.deepEqual(second.nodeIds, ['b'])
  }
  for (const shape of ['wide', 'square']) { const [first] = played(shape); assert.equal(first.lift.turn, 10, shape); assert.deepEqual(first.nodeIds, ['a', 'b']); assert.deepEqual(first.hide, ['tall-title']) }
})
test('a video for the whole screen of a phone is as large as one for TikTok, keeps nothing clear, and is framed as Present frames a phone', () => {
  assert.deepEqual(sizeOf(layoutOf('phone')), { width: 1080, height: 1920 }); assert.equal(layoutOf('tall'), SHAPES.tall)
  const lines = ['It began flat.', 'Now it stands up.', ''], phone = solo(lines, {}, 'phone'), tall = solo(lines)
  assert.equal(phone.framed, null); assert.deepEqual(tall.framed, { narrow: true }); assert.deepEqual(solo(lines, {}, 'wide').framed, { narrow: false })
  assert.equal(phone.words, null); assert.equal(phone.covers, null)
  assert.ok(phone.footOf(lines[0]) < 50, 'what is said stands at the foot, where Present has it')
  // (a flat step nobody says anything of has air round it, as in a wide one; and nothing is kept clear at its foot)
  const fillOf = ({ deck }) => deck.steps.find(({ lift }) => !lift).camera?.fill ?? 0.94
  assert.ok(Math.abs(fillOf(solo(['', '', ''], {}, 'phone')) - 0.92 * fillOf(solo(['', '', '']))) < 1e-6)
  assert.ok(tall.inset > phone.inset)
  // (and a board nobody can read on a phone is looked at no longer there than in any tall one)
  assert.deepEqual(phone.reads.map(({ look }) => look), tall.reads.map(({ look }) => look))
})
test('nothing made with a model gets into a file: the sound comes from our own code alone', () => {
  const source = readFileSync(new URL('../web/app/imports/ui/components/presentations/video/sound.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /fetch\(|\.mp3|\.webm|decodeAudioData/)
})

test('in a tall video no words are laid where TikTok and YouTube Shorts put their own buttons, by the numbers both publish', () => {
  const { page, by, clear } = SHAPES.tall
  assert.deepEqual([page.w * by, page.h * by], [1080, 1920])
  assert.ok(clear.top * by >= 288 && clear.foot * by >= 672, `${clear.top * by} and ${clear.foot * by}`)
})

// ── the words said ──
const ruler = { measureText: (text) => ({ width: text.length * 10 }) }, solo = (lines, more = {}, shape = 'tall') => {
  const plan = note('plan', 0, 0, 900, 1200), steps = lines.map((_, k) => ({ sid: `s${k}`, box: box(0, 0, 900, 1200), nodeIds: ['plan'], lit: 'all', ...(k === 1 && { lift: lift() }) }))
  return laidFor({ deck: { steps }, notes: [plan], told: lines, pen: ruler, ...more }, shape)
}
test('in a tall video what is said has one place, at the top, under what the apps cover; in the others it is at the foot; and each can be chosen', () => {
  const lines = ['It began flat.', 'Now it stands up, and that takes a few more words than fit on one line.', 'And again.'], tall = solo(lines), { page, clear } = SHAPES.tall
  for (const line of lines) assert.ok(Math.abs(page.h - tall.footOf(line) - heightOfSaid(ruler, line, page) - clear.top) < 1e-6, 'its upper edge')
  assert.ok(tall.words.every((head, k) => head > clear.top + heightOfSaid(ruler, lines[k], page)), 'and the camera keeps below them')
  assert.equal(solo(lines, {}, 'wide').footOf(lines[0]), SHAPES.wide.clear.foot); assert.equal(solo(lines, {}, 'square').footOf(lines[0]), SHAPES.square.clear.foot)
  assert.equal(solo(lines, { say: { top: false } }).footOf(lines[1]), clear.foot)
  assert.ok(solo(lines, { say: { top: true } }, 'wide').words[0] > SHAPES.wide.clear.top)
  assert.ok(solo(lines, { say: { large: true } }).words[0] > tall.words[0], 'large words take more room')
})
test('an upright drawing on a flat step fills the width of a phone, and its foot goes on under what the apps cover', () => {
  const { deck: played, words: heads } = solo(['It began flat.', 'Up.', 'Flat.']), { page } = SHAPES.tall, { box: held, fill } = played.steps[0].phone
  assert.equal(played.steps[0].camera.whole, true, 'nothing is kept clear at its foot, and no note there is dimmed')
  const room = page.h - heads[0], scale = Math.min((page.w * fill) / held.width, (room * fill) / held.height), top = heads[0] + (room - held.height * scale) / 2
  assert.ok((900 * scale) / page.w >= 0.85, `${(900 * scale) / page.w} of the width`)
  assert.ok(top >= heads[0] && top + 1200 * scale <= page.h, 'all of it is in the picture')
})
test('a film that ends where it begins plays its first step once more, words and all', () => {
  const { steps, from, lines, words: heads } = solo(['One.', 'Two.', 'Three.'], { loop: true })
  assert.deepEqual([from, lines.map(({ said }) => said), heads.length], [[0, 1, 2, 0], ['One.', 'Two.', 'Three.', 'One.'], 4])
  assert.equal(new Set(steps.map(({ sid }) => sid)).size, 4)
})
test('every piece of our own goes into a film with its own notes, and the film is laid out on its beat', async () => {
  const { loadScore } = await import('../web/app/imports/ui/components/presentations/sound/scores/index.mjs'), { TO_TAKE } = await import('../web/app/imports/ui/components/presentations/video/source.mjs')
  assert.ok(TO_TAKE.length >= 14)
  for (const { id, name } of TO_TAKE) {
    const piece = await loadScore(id), { music, moves } = planOf({ steps: deck, said, score: id, piece })
    assert.deepEqual([piece.name, music.score, music.piece], [name, id, piece])
    const stroke = (60 / piece.bpm) * piece.strokes, from = moves.find(({ kind }) => kind === 'lift').lands
    for (const { lands } of moves) { const n = (lands - from) / stroke; assert.ok(Math.abs(n - Math.round(n)) < 0.02, `${name}: on its music`) }
    assert.ok(piecesOf({ music }).size > 0)
  }
})
// ── what can't be read there is looked at ──
const pen = { font: '', measureText: (text) => ({ width: String(text).length * 9 }) }
/** Forty-eight cards, eight in each row: all of them at a look, some of them close by, and all of them once more. */
const wall = Array.from({ length: 48 }, (_, k) => note(`w${k}`, (k % 8) * 300, Math.floor(k / 8) * 280, 280, 260, `${k} a card of five words`, 20))
const onWall = (sid, ks, more = {}) => { const these = ks.map((k) => wall[k].options), ids = these.map(({ id }) => id); return { sid, nodeIds: ids, lit: ids, box: around(these.map(({ xPos: x, yPos: y, width, height }) => ({ x, y, width, height }))), camera: { fill: 0.9 }, layout: 'overview', duration: 5000, ...more } }
const every = wall.map((_, k) => k), card = (k) => onWall(`c${k}`, [k], { duration: 1000 })
const laid = (steps, shape = 'tall', told = null) => { const lay = laidFor({ deck: { steps }, notes: wall, told, pen, solid: false }, shape); return { ...lay, plan: (more) => planOf({ steps: lay.steps, said: lay.reads.map(({ said }) => said), looks: lay.reads.map(({ look }) => look), narrow: lay.narrow, ...more }) } }
const standing = ({ timetable, closes }) => timetable.steps.map(({ to }, k) => (timetable.steps[k + 1]?.from ?? closes) - to)

test('words too small to read in a shape take no time: such a step is looked at for 2.5 seconds at most, on the music, and the film goes on', () => {
  const near = every.slice(0, 30).map(card), all = laid([near[0], onWall('all', every), ...near.slice(1), onWall('end', every)]), small = [1, 31]
  assert.deepEqual(all.steps.map(({ sid }) => sid).filter((sid) => !/^c/.test(sid)), ['all', 'end'])
  all.reads.forEach((one, k) => assert.deepEqual(one, small.includes(k) ? { said: '', look: 'seen' } : { said: all.lines[k].said, look: '' }))
  const alone = [laid([card(0), onWall('all', every)]), laid([card(0), onWall('all', every), card(1)])]
  for (const { reads } of alone) assert.equal(reads[1].look, 'only', 'its words are nowhere else')
  for (const score of Object.keys(SCORES)) for (const shorter of [false, true]) {
    const plan = all.plan({ score, shorter }), long = standing(plan), stroke = (60 / SCORES[score].bpm) * SCORES[score].strokes
    long.forEach((stands, k) => assert.ok(small.includes(k) ? stands >= 0.998 && stands <= 2.502 : stands >= standsFor({ said: all.reads[k].said }, 0, shorter) - 0.002, `${score}: step ${k} stands ${stands}`))
    for (const { lands } of plan.moves) { const n = (lands - plan.moves[0].lands) / (stroke / 2); assert.ok(Math.abs(n - Math.round(n)) < 0.02, `${score}: on its beat`) }
    for (const one of alone) { const stands = standing(one.plan({ score, shorter }))[1]; assert.ok(stands >= 0.998 && stands <= 2.502, `${score}: the only look at them is ${stands}`) }
  }
})

/** A board as people have them: a title, a line under it as wide as all of it, and eighteen cards in three rows. Its presentation begins with all of it twice, lights a few cards on it, comes close, and ends with all of it. */
const board = [note('top', 0, -300, 3600, 90, 'Nobody gets the same invoice twice', 44), note('under', 0, -200, 3600, 40, 'What went wrong in December, what has been done since then, and what is left to do before January', 20), ...Array.from({ length: 18 }, (_, k) => note(`b${k}`, (k % 6) * 600, Math.floor(k / 6) * 480, 520, 400, `Card ${k}: ${words}`, 20))]
const onBoard = (sid, names, more = {}) => { const these = board.map(({ options }) => options).filter(({ id }) => names === 'all' || names.includes(id)), ids = these.map(({ id }) => id); return { sid, nodeIds: ids, lit: ids, box: around(these.map(({ xPos: x, yPos: y, width, height }) => ({ x, y, width, height }))), camera: { fill: 0.9 }, layout: 'overview', duration: 4000, ...more } }
const plain = [onBoard('all', 'all'), onBoard('again', 'all'), onBoard('some', ['top', 'under', 'b1', 'b2', 'b17']), onBoard('one', ['b7']), onBoard('end', 'all')]
const boarded = (steps, shape, more = {}) => { const lay = laidFor({ deck: { steps }, notes: board, pen, solid: false, ...more }, shape); return { ...lay, plan: (how) => planOf({ steps: lay.steps, said: lay.reads.map(({ said }) => said), looks: lay.reads.map(({ look }) => look), narrow: lay.narrow, ...how }) } }

test('in a tall and a square video a board nobody can read there is on for 2.5 seconds at most, and 2 at the end; what is lit on it is come to at once', () => {
  for (const shape of ['tall', 'square']) {
    const all = boarded(plain, shape), far = all.reads.map(({ look, said }, k) => (look && !said ? k : -1)).filter((k) => k >= 0)
    assert.deepEqual(far, [0, all.steps.length - 1], `${shape}: all of it once at the start and once at the end`)
    assert.equal(all.from.includes(1), false, 'the same picture twice is one')
    const some = all.steps.filter((_, k) => all.from[k] === 2)
    assert.deepEqual(some.flatMap(({ lit }) => lit).sort(), ['b1', 'b17', 'b2'], 'each lit card, and not the line nobody can read')
    for (const { phone } of some) assert.ok(20 * Math.min(SHAPES[shape].page.w / phone.box.width, SHAPES[shape].page.h / phone.box.height) * SHAPES[shape].by >= 25, 'large enough to be read')
    for (const score of Object.keys(SCORES)) for (const shorter of [false, true]) for (const closing of [true, false]) {
      const plan = all.plan({ score, shorter, closing }), beat = 60 / SCORES[score].bpm, stands = standing(plan), about = `${shape}, ${score}${shorter ? ', shorter' : ''}${closing ? '' : ', no closing picture'}`
      assert.ok(stands[0] >= 1 && stands[0] <= 2.502, `${about}: the start stands ${stands[0]}`)
      const end = (closing ? plan.closes : plan.seconds) - plan.timetable.steps.at(-1).to
      assert.ok(end >= 1 && end <= 2.002, `${about}: the end stands ${end}`)
      for (const { lands } of plan.moves) { const n = (lands - plan.moves[0].lands) / beat; assert.ok(Math.abs(n - Math.round(n)) < 0.02, `${about}: on its beat`) }
      const closes = (plan.closes - plan.moves[0].lands) / beat; assert.ok(Math.abs(closes - Math.round(closes)) < 0.02, `${about}: the last chord too`)
      all.reads.forEach(({ said }, k) => assert.ok(!said || stands[k] >= standsFor({ said }, 0, shorter) - 0.002, `${about}: what can be read is read, step ${k}`))
    }
  }
})

test('what a lit step leaves to another one is on there, lit and large enough: no heading is lost between two steps', () => {
  const late = [note('head', 0, -300, 1400, 100, 'Why orders ship late', 72), ...Array.from({ length: 15 }, (_, k) => note(`c${k}`, (k % 5) * 600, Math.floor(k / 5) * 400, 520, 320, `Card ${k}: ${words}`, 16))]
  const whole = around(late.map(({ options: { xPos: x, yPos: y, width, height } }) => ({ x, y, width, height }))), lights = (sid, ...lit) => ({ sid, nodeIds: lit, lit, box: whole, camera: { fill: 0.9 }, layout: 'overview', duration: 4000 })
  for (const shape of ['tall', 'square']) for (const deck of [[lights('a', 'head', 'c2'), lights('b', 'head', 'c1', 'c6')], [lights('a', 'head', 'c2'), lights('b', 'c1', 'c6')]]) {
    const { steps } = laidFor({ deck: { steps: deck }, notes: late, pen, solid: false }, shape), { page, by } = SHAPES[shape], lit = (id) => steps.filter((step) => step.lit.includes(id))
    for (const id of ['head', 'c1', 'c2', 'c6']) assert.ok(lit(id).length > 0, `${shape}: ${id} is lit`)
    assert.ok(lit('head').some(({ phone: { box } }) => 72 * 0.88 * Math.min(page.w / box.width, page.h / box.height) * by >= 25), `${shape}: the heading can be read`)
    assert.equal(lit('head').length, 1, `${shape}: and once`)
    assert.deepEqual(steps[0].lit, ['head'], `${shape}: before what stands under it`)
    assert.equal(new Set(steps.map(({ sid }) => sid)).size, steps.length)
  }
})

/** Boards and presentations of them by the dice, always the same ones for a seed: headings of every width, small print under the cards, steps that light a few, all, or the same again. */
function dealt(seed) {
  let r = seed * 7919 + 11; const rnd = () => (r = (r * 48271) % 2147483647) / 2147483647, pick = (some) => some[Math.floor(rnd() * some.length)], int = (a, b) => a + Math.floor(rnd() * (b - a + 1)), say = (n) => Array.from({ length: n }, () => pick(WORDS)).join(' ')
  const cols = int(3, 7), rows = int(1, 4), full = cols * 600 - 80, print = rnd() < 0.5
  const nodes = [note('top', 0, -300, pick([full, 1400, 3000]), 100, pick([say(3), say(6), 'November']), pick([36, 60, 90])), ...(rnd() < 0.6 ? [note('under', 0, -170, pick([full, 1400]), 50, say(int(2, 24)), pick([18, 24, 30]))] : []),
    ...Array.from({ length: cols * rows }, (_, k) => note(`c${k}`, (k % cols) * 600, Math.floor(k / cols) * 480, 520, print ? 200 : 400, rnd() < 0.1 ? '' : say(int(1, 20)), pick([16, 20, 20, 28]))), ...(print ? Array.from({ length: cols * rows }, (_, k) => note(`p${k}`, (k % cols) * 600, Math.floor(k / cols) * 480 + 210, 520, 100, say(20), 9)) : [])]
  const all = nodes.map(({ options }) => options), ids = all.map(({ id }) => id), about = (some) => around(some.map(({ xPos: x, yPos: y, width, height }) => ({ x, y, width, height }))), any = () => `c${int(0, cols * rows - 1)}`
  let cards = [any()]
  const steps = Array.from({ length: int(1, 7) }, (_, k) => {
    const kind = pick(['all', 'all', 'some', 'some', 'wide', 'wide', 'wide', 'close', 'grows']); if (rnd() < 0.5) cards = [...new Set(Array.from({ length: int(1, 4) }, any))]
    const lit = kind === 'all' || kind === 'grows' ? pick([ids, 'all']) : kind === 'close' ? [cards[0]] : [...(rnd() < 0.5 ? ['top'] : []), ...(rnd() < 0.4 && ids.includes('under') ? ['under'] : []), ...cards], these = lit === 'all' ? all : all.filter(({ id }) => lit.includes(id))
    return { sid: `s${k}`, nodeIds: these.map(({ id }) => id), lit, box: about(kind === 'wide' ? all : these), camera: { fill: 0.9 }, layout: 'overview', duration: 4000, ...(kind === 'grows' && { hide: [any()] }) }
  })
  return { nodes, steps, loop: rnd() < 0.3, told: rnd() < 0.2 ? steps.map(() => (rnd() < 0.3 ? 'So it is.' : '')) : null }
}
const WORDS = 'we hold every invoice until somebody has looked at the reason and said yes before the end of the month'.split(' ')
/** What such a film would get wrong: '' where it is right. */
function wrongIn({ nodes, steps, loop, told }, shape) {
  const problems = [], warn = console.error; let lay
  console.error = (...said) => problems.push(`it fell back: ${said.map((one) => one?.message ?? one).join(' ')}`)
  try { lay = laidFor({ deck: { steps }, notes: nodes, told, loop, pen, solid: false }, shape) } catch (error) { return `it throws: ${error.message}` } finally { console.error = warn }
  const { page, by, clear } = SHAPES[shape], inside = (b, o) => o.xPos >= b.x - 2 && o.yPos >= b.y - 2 && o.xPos + o.width <= b.x + b.width + 2 && o.yPos + o.height <= b.y + b.height + 2
  const seen = lay.steps.map((step) => { const b = step.phone?.box ?? step.box, away = (step.hide ?? []).map(String), scale = Math.min(page.w / b.width, (page.h - clear.top - clear.foot) / b.height) * 0.88 * by; return nodes.map(({ options }) => options).filter((o) => !away.includes(o.id) && (!Array.isArray(step.lit) || step.lit.includes(o.id)) && inside(b, o)).map((o) => ({ id: o.id, size: o.text ? o.fontSize * scale : 0 })) })
  if (!lay.steps.length || lay.steps.length !== lay.from.length || lay.steps.length !== lay.reads.length) problems.push('steps and what they are of do not match')
  seen.forEach((some, k) => { if (!some.length) problems.push(`step ${k} shows nothing`) })
  if (new Set(lay.steps.map(({ sid }) => sid)).size !== lay.steps.length) problems.push('two steps of one name')
  if (lay.from.some((k, i) => i && k < lay.from[i - 1] && !(loop && i === lay.from.length - 1))) problems.push('the steps are out of order')
  // (what is lit in the deck is lit in the film, and as large as it can be where that is large enough to read)
  if (shape !== 'wide') for (const id of ['top', 'under']) {
    const own = nodes.find(({ options }) => options.id === id)?.options
    // (a first step with forty notes or more is a map: a film begins with the title in its place)
    if (!own || !steps.some(({ lit, hide, nodeIds }, k) => !(k === 0 && steps.length > 1 && nodeIds.length >= 40) && (lit === 'all' || lit.includes(id)) && !hide?.includes(id))) continue
    const alone = own.fontSize * Math.min(page.w / own.width, (page.h - clear.top - clear.foot) / own.height) * 0.88 * by, best = Math.max(-1, ...seen.flat().filter((one) => one.id === id).map(({ size }) => size)), looks = lay.steps.filter(({ sid, lit }) => /\.with\d/.test(sid) && lit.includes(id)).length
    const lights = steps.filter(({ lit }) => Array.isArray(lit) && lit.length < nodes.length / 3 && lit.includes(id)).length
    if (best < 0) problems.push(`${id} is nowhere`); else if (lights === steps.length && alone >= 18 && best < 18) problems.push(`${id} could be read (${alone.toFixed(0)}) and is not (${best.toFixed(0)})`)
    if (looks > 1) problems.push(`${id} has ${looks} looks of its own`)
  }
  const shown = new Set(seen.flat().map(({ id }) => id)), gone = shape === 'wide' ? [] : nodes.map(({ options }) => options).filter((o) => !shown.has(o.id) && steps.some(({ lit, hide, box: held }) => Array.isArray(lit) && lit.length < 10 && lit.includes(o.id) && !hide?.includes(o.id) && inside(held, o)))
  if (gone.length) problems.push(`lit and nowhere: ${gone.map(({ id }) => id)}`)
  const plan = planOf({ steps: lay.steps, said: lay.reads.map(({ said }) => said), looks: lay.reads.map(({ look }) => look), narrow: lay.narrow, loop })
  if (plan.problem && plan.problem !== TOO_LONG) problems.push(plan.problem)
  return problems.join('; ')
}

test('boards by the dice, in every shape: a film is laid out of each, no heading is lost, and no step is empty', () => {
  const first = Number(process.env.BOARDS_FROM ?? 0), count = Number(process.env.BOARDS ?? 60), wrong = []
  for (let seed = first; seed < first + count; seed += 1) { const one = dealt(seed); for (const shape of ['tall', 'square', 'wide']) { const said = wrongIn(one, shape); if (said) wrong.push(`${seed} ${shape}: ${said}`) } }
  assert.equal(wrong.length, 0, `${wrong.length} of ${3 * count}: ${wrong.slice(0, 6).join(' | ')}`)
})

test('cards, and then their heading over the same cards: the heading comes before them; small print nobody lit says nothing about what can be read', () => {
  const nodes = [note('head', 0, -300, 3000, 110, 'Why orders ship late', 72), ...Array.from({ length: 15 }, (_, k) => note(`c${k}`, (k % 5) * 600, Math.floor(k / 5) * 400, 520, 200, 'Refund form asks twice', 28)), ...Array.from({ length: 15 }, (_, k) => note(`p${k}`, (k % 5) * 600, Math.floor(k / 5) * 400 + 210, 520, 100, words.repeat(4), 9))]
  const whole = around(nodes.map(({ options: { xPos: x, yPos: y, width, height } }) => ({ x, y, width, height }))), lights = (sid, ...lit) => ({ sid, nodeIds: lit, lit, box: whole, camera: { fill: 0.9 }, layout: 'overview', duration: 4000 })
  for (const shape of ['tall', 'square']) assert.deepEqual(laidFor({ deck: { steps: [lights('a', 'c1', 'c6'), lights('b', 'head', 'c1', 'c6')] }, notes: nodes, pen, solid: false }, shape).steps.map(({ lit }) => lit.join()), ['c1,c6', 'head', 'c1,c6'])
})

test('a time a person chose is for the step as a whole, however many looks it has in a tall or square video', () => {
  const nodes = [note('head', 0, -400, 1400, 110, 'Why orders ship late', 72), note('line', 0, -200, 2920, 40, 'Counted by hand in the four weeks before the holidays, every order that left later than promised', 24), ...Array.from({ length: 15 }, (_, k) => note(`c${k}`, (k % 5) * 600, Math.floor(k / 5) * 400, 520, 320, 'Refund form asks for the order number twice', 16))]
  const box = around(nodes.map(({ options: { xPos: x, yPos: y, width, height } }) => ({ x, y, width, height }))), lights = (sid, hand, ...lit) => ({ sid, nodeIds: lit, lit, box, camera: { fill: 0.9 }, layout: 'overview', duration: 16000, hand })
  for (const shape of ['tall', 'square']) {
    const steps = [lights('a', ['time'], 'head', 'line', 'c1', 'c7'), lights('b', ['time'], 'c3')], { steps: played, from, reads } = laidFor({ deck: { steps }, notes: nodes, pen, solid: false }, shape), its = played.filter((_, k) => from[k] === 0)
    assert.equal(its.length, 4, 'heading, line and two cards'); assert.ok(Math.abs(its.reduce((sum, { duration }) => sum + duration, 0) - 16000) < 1, `${its.map(({ duration }) => duration)}`)
    const { timetable } = planOf({ steps: played, said: reads.map(({ said }) => said), looks: reads.map(({ look }) => look), narrow: true }), takes = timetable.steps[its.length].from - timetable.steps[0].from
    assert.ok(takes > 14 && takes < 19, `${shape}: ${takes} seconds`)
  }
  const wrong = []
  for (let seed = 0; seed < 40; seed += 1) { const { nodes: some, steps } = dealt(seed), timed = steps.map((step) => ({ ...step, hand: ['time'] })); for (const shape of ['tall', 'square']) { const { steps: played, from } = laidFor({ deck: { steps: timed }, notes: some, pen, solid: false }, shape); timed.forEach((step, k) => { if (played.reduce((sum, one, i) => sum + (from[i] === k ? one.duration : 0), 0) > step.duration + 1) wrong.push(`${seed} ${shape} ${k}`) }) } }
  assert.deepEqual(wrong, [])
})

test('a layout for tall or square that ever fails is made the plain way instead, and the log says so', () => {
  const said = [], was = console.error, told = (broken) => new Proxy(plain.map(() => ''), { get: (all, key) => { if (key === '1' && broken.on) { broken.on = false; throw new Error('no such place') } return all[key] } })
  console.error = (...some) => said.push(some.map(String).join(' '))
  try {
    for (const shape of ['tall', 'square']) {
      said.length = 0
      const { steps, from, reads } = boarded(plain, shape, { told: told({ on: true }) })
      assert.equal(said.length, 1); assert.match(said[0], /plain layout.*no such place/)
      assert.deepEqual([from, steps.length, reads.length], [[0, 1, 2, 3, 4], 5, 5], 'every step as it was, and none lost')
      said.length = 0; boarded(plain, shape); assert.deepEqual(said, [])
    }
  } finally { console.error = was }
})

test('a board that fills step by step is no board twice, and a slow last move is there before the film ends', () => {
  const grows = boarded([onBoard('all', 'all', { hide: ['b17'] }), onBoard('more', 'all'), onBoard('one', ['b7'])], 'tall')
  assert.deepEqual(grows.from, [0, 1, 2])
  const slow = [onBoard('one', ['b7']), onBoard('end', 'all')]
  for (const score of Object.keys(SCORES)) for (const ms of [undefined, 3000, 6000]) {
    const plan = planOf({ steps: slow.map((step, k) => ({ ...step, lift: { on: true, turn: 0, tilt: 40, ...(k && ms && { glide: { ms } }) } })), said: ['One', ''], looks: ['', 'seen'], score, narrow: true, closing: false }), rest = plan.seconds - plan.timetable.steps.at(-1).to
    assert.ok(rest >= 0.998 && rest <= 2.04, `${score}, ${ms}: it stands ${rest}`)
  }
})

test('what somebody says or chose of such a step holds, a film that begins again shows it once, and a wide video stays as it is', () => {
  const chosen = boarded(plain.map((step, k) => (k === 1 ? { ...step, duration: 7000, hand: ['time'] } : step)), 'tall')
  assert.ok(chosen.from.includes(1)); assert.ok(standing(chosen.plan())[chosen.from.indexOf(1)] >= 7 - 1.25 - 0.01)
  assert.ok(boarded(plain, 'tall', { told: ['', words, '', '', ''] }).from.includes(1), 'its words are read')
  const round = boarded(plain, 'tall', { loop: true })
  assert.deepEqual(round.steps.filter((_, k) => round.reads[k].look).map(({ sid }) => sid), ['all', 'again'], 'the end is the beginning')
  assert.deepEqual(boarded(plain, 'wide').from, [0, 1, 2, 3, 4])
  // (nothing else shows that line: then it has a look of its own)
  assert.ok(boarded([plain[2], plain[3]], 'tall').steps.some(({ lit }) => lit.includes('under')))
})

test('a step whose time a person chose keeps it, what is said of a step is read, and a wide video has its words large enough', () => {
  const chosen = laid([card(0), onWall('all', every, { duration: 9000, hand: ['time'] }), card(1)])
  assert.equal(chosen.reads[1].look, 'only')
  const stands = standing(chosen.plan())[1]; assert.ok(stands >= 9 - 1.25 - 0.01 && stands < 9.5, `${stands}`)
  assert.deepEqual(laid([card(0), onWall('all', every)], 'tall', ['One', words]).reads[1], { said: words, look: '' })
  // (six cards side by side: small on a phone in the hand, a page's own size on a computer)
  assert.deepEqual(laid([onWall('row', every.slice(0, 6))], 'wide').reads.map(({ said, look }) => [said.split('; ').length, look]), [[6, '']])
})

test('steps whose words stay too small to read on a phone are named', () => {
  const tiny = note('tiny', 0, 0, 4000, 400, words, 20)
  assert.deepEqual(composed([row, { ...row, sid: 't', nodeIds: ['tiny'], box: box(0, 0, 4000, 400) }], [...cards, tiny], screen).small, [1])
})

test('the words of a step are all there before the camera lands, and no panel is ever seen without them', () => {
  assert.equal(saidOn(9.6, { to: 10 }), 0)
  assert.equal(saidOn(9.86, { to: 10 }), 1, 'before it lands')
  assert.equal(saidOn(0, { to: 0, first: true }), 1, 'the first picture has them')
  assert.equal(saidOn(14.06, { to: 10, next: 14 }), 0, 'gone as the next step begins')
  // they fade in as a whole: a still of any moment shows the whole sentence on its whole panel, and never the panel ahead of its words
  const did = [], pen = new Proxy({ measureText: (text) => ({ width: text.length * 10 }) }, { get: (all, key) => all[key] ?? ((...args) => did.push([key, ...args])), set: (all, key, value) => { all[key] = value; did.push([key, value]); return true } })
  const drawn = (on) => { did.length = 0; pen.globalAlpha = 1; writeSaid(pen, 'Room to turn', { page: { w: 432, h: 768 }, scale: 1, on, foot: 200 }); let alpha = 1; const out = { wide: did.find(([key]) => key === 'roundRect')[3], cut: did.some(([key]) => key === 'clip') }; for (const [key, value] of did) { if (key === 'globalAlpha') alpha = value; if (key === 'fill') out.panel = alpha; if (key === 'fillText') { out.words = alpha; out.text = value } } return out }
  const all = drawn(1); assert.deepEqual([all.panel, all.words], [1, 1])
  for (const on of [0.1, 0.3, 0.5, 0.8]) { const now = drawn(on); assert.ok(now.panel > 0 && now.panel < 1 && now.words >= now.panel, `at ${on}`); assert.deepEqual([now.wide, now.cut, now.text], [all.wide, false, 'Room to turn']) }
  did.length = 0; writeSaid(pen, 'Room to turn', { page: { w: 432, h: 768 }, scale: 1, on: 0, foot: 200 }); assert.equal(did.length, 0)
})

test('whose pictures a step shows is said over a narrow step and in three lines at a wide one\'s foot: the maker and the license whole, a long title shorter', () => {
  const pen = { font: '', measureText: (text) => ({ width: text.length * 0.52 * parseFloat(pen.font.split(' ')[1]) }) }
  const one = (long, k) => creditText({ title: 'A quiet harbor before the storm '.repeat(9).slice(0, long).trim(), by: `Jane Q. Example-Longname ${k}`, source: 'Openverse', license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/', page: `https://openverse.org/image/${k}` })
  for (const [w, h, above, below] of [[432, 768, 116, 0], [432, 768, 64, 0], [720, 720, 64, 0], [960, 540, 0, 60]]) for (const long of [12, 60, 200]) for (const count of [1, 2, 3]) {
    const { size, lines, y } = creditIn(pen, Array.from({ length: count }, (_, k) => one(long, k)), { page: { w, h }, above, below }), all = lines.join(' '), told = JSON.stringify({ w, above, long, count, size, lines })
    pen.font = `400 ${size}px x`
    for (let k = 0; k < count; k += 1) assert.ok(all.includes(`, Jane Q. Example-Longname ${k}`), told)
    assert.ok(all.endsWith('Openverse. CC BY 4.0, resized.') && all.split('CC BY').length === 2, told)
    assert.doesNotMatch(all, /https?:/)
    assert.ok(size >= 8 && lines.every((line) => pen.measureText(line).width <= (above ? w - 72 : w * 0.6)), told)
    if (above) assert.ok(y[0] - size >= 0 && y.at(-1) <= above - 8, told); else assert.ok(lines.length <= 3 && y.at(-1) === h - below - 10, told)
  }
  assert.equal(creditIn(pen, [one(12, 0)], { page: { w: 432, h: 768 }, above: 116 }).size, 11)
  // two licenses are both said, and a web picture's site stands as it is
  assert.equal(shortCredits([one(12, 0), one(12, 1).replaceAll('4.0', '2.0'), 'example.com · https://example.com/a']), 'A quiet harb, Jane Q. Example-Longname 0. Openverse. CC BY 4.0, resized. A quiet harb, Jane Q. Example-Longname 1. Openverse. CC BY 2.0, resized. example.com')
  // for the text of the post: each once, whole, with its addresses
  assert.equal(creditsToPost([{ credits: [one(12, 0), one(12, 1)] }, {}, { credits: [one(12, 1)] }]), ['Pictures:', one(12, 0), one(12, 1)].join('\n'))
  assert.equal(creditsToPost([{}, { credits: [] }]), '')
})

test('a move after which the thing comes into the picture too late is made shorter by as much, and lands on the same moment of the music', () => {
  const move = { from: 10, to: 12, lands: 11.7 }
  assert.equal(sooner(move, (second) => second >= 11), null, 'soon enough: as it was')
  assert.equal(sooner({ from: 10, to: 11.1, lands: 11 }, () => false), null, 'as short as that already')
  // (it is there after three quarters of its way: 1.5 s)
  const { from, to } = sooner(move, (second) => second >= 11.5)
  assert.ok(Math.abs(0.75 * (to - from) - IN_SIGHT) < 0.03, `${0.75 * (to - from)}`)
  assert.ok(from > 10 && to < 12 && Math.abs((11.7 - from) / (to - from) - 0.85) < 1e-9, 'it lands where it landed')
  // (its step and its air go with it, and nothing else does)
  const plan = { timetable: { steps: [{ from: 0, to: 0 }, { from: 10, to: 12 }] }, hits: [['bell', 11.7, -9], ['air', 10 + 2 * 0.42 - 0.8, -8], ['air', 3, -8]], moves: [{ step: 1, ...move, long: 2 }] }
  shorten(plan, plan.moves[0], { from, to, long: to - from })
  assert.deepEqual(plan.timetable.steps, [{ from: 0, to: 0 }, { from, to }])
  assert.deepEqual(plan.hits, [['bell', 11.7, -9], ['air', from + (to - from) * 0.42 - 0.8, -8], ['air', 3, -8]])
})
