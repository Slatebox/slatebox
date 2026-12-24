// What a phone shows of a step that lights more notes than it can show large enough to read: first a note nobody has
// seen yet, so Next always brings something new, and nothing of the talk is left out. Only a step that would look like the
// one on screen is passed over: it has nothing new left, or only a note no phone can read, which a screen reader is told; never by somebody presenting live, whose followers may see a
// difference on their own screens.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { layoutOfNodes } from '../web/app/imports/api/common/slate-layout-core.mjs'
import { STYLES, playableDeck, wearStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { composeDeck, localDirection } from '../web/app/imports/ui/components/presentations/presentationCompose.mjs'
import { litOnScreen, litThrough, phoneSteps, repeatsStep, stepForScreen, stepTarget } from '../web/app/imports/ui/components/presentations/presentationCamera.mjs'
import { cleanNote, keepNotes, wordsAtSteps } from '../web/app/imports/api/common/speaker-notes.mjs'
import { slateNoteBoxes } from '../web/app/imports/ui/components/presentations/presentationDim.mjs'
import { stepOf, stopsAtEvery, viewAfter, withNotes } from '../web/app/imports/ui/components/presentations/presentationSteps.mjs'

const PHONE = { w: 390, h: 844 }, SMALL = { w: 360, h: 740 }, TURNED = { w: 844, h: 390 }, WIDE = { w: 1440, h: 900 }
const WORDS = ['Why bees matter to our orchard', 'Plant wildflowers along the fence', 'Put two hives by the pond', 'Count visits every Friday']
const nodesOf = (words, more = () => ({})) => words.map((text, i) => ({ options: { id: `n${i}`, text, fontSize: 13, xPos: 100 + i * 260, yPos: 340, width: 220, height: 110, ...more(i) }, relationships: { associations: [] } }))
/** A slate's own talk, as Present makes it, with the note `big` as its title. */
function talk(big = 0, words = WORDS) {
  const nodes = nodesOf(words.map((text, i) => (i === big ? 'Bees help' : text)), (i) => (i === big ? { fontSize: 30 } : {}))
  const { layout } = layoutOfNodes(nodes)
  const { steps } = playableDeck({ viewpoints: composeDeck(layout, localDirection(layout, {}), {}).steps, slateJSON: { options: { id: 's' }, nodes } })
  return { steps, boxes: slateNoteBoxes(nodes).boxes }
}
/** The notes each step shows lit, whole, on `screen`. */
const shows = (steps, boxes, screen) => steps.map((step) => { const { lit } = litOnScreen(step, screen, boxes); return (lit === 'all' ? [...boxes.keys()] : lit).join('') })
const box = (step, screen, boxes) => stepTarget(stepForScreen(step, screen, { boxes })).bbox
/** The steps Next stops at from the opening, and the ones Previous stops at from the end. */
function walk(steps, boxes, screen, more = {}) {
  const same = (a, b) => repeatsStep(a, b, screen, boxes)
  const walked = { atFirst: true, ...more }
  const go = (at, direction) => { const stops = [at]; for (let next = viewAfter(at, direction, steps, { live: true, same, ...walked }); next !== null; next = viewAfter(next, direction, steps, { live: true, same, ...walked })) stops.push(next); return stops }
  return { next: go(0, 'next'), prev: go(steps.length - 1, 'prev') }
}

test('a talk over four notes on a phone: the opening and steps 1 to 3 show four different notes', () => {
  const { steps, boxes } = talk(0)
  for (const screen of [PHONE, SMALL]) {
    const seen = shows(phoneSteps(steps, screen, boxes), boxes, screen)
    assert.deepEqual(seen.slice(0, 4), ['n0', 'n1', 'n2', 'n3'])
    assert.equal(new Set(seen.slice(0, 4)).size, 4)
  }
})

test('whichever note is the title: every note is shown before one that was shown comes again, whole and in the middle', () => {
  for (const big of [0, 1, 2, 3]) {
    const { steps, boxes } = talk(big)
    const here = phoneSteps(steps, PHONE, boxes)
    const seen = shows(here, boxes, PHONE)
    assert.equal(seen[0], `n${big}`, 'the opening keeps its title')
    assert.equal(new Set(seen).size, 4, `title ${big}: ${seen}`)
    here.forEach((step, at) => {
      const lit = steps[at].lit === 'all' ? WORDS.map((_, i) => `n${i}`) : steps[at].lit
      assert.ok(lit.includes(seen[at]), `title ${big}, step ${at}: only a note the step lights`)
      const frame = box(step, PHONE, boxes), note = boxes.get(seen[at])
      assert.ok(Math.abs(frame.x + frame.width / 2 - note.x - note.width / 2) < 0.5, `title ${big}, step ${at}: in the middle`)
    })
  }
})

test('a wide screen, a phone turned sideways and an export keep every step as it is, the very same objects', () => {
  const { steps, boxes } = talk(0)
  for (const screen of [WIDE, TURNED, { w: 500, h: 400 }, {}, undefined]) assert.equal(phoneSteps(steps, screen, boxes), steps)
  assert.equal(phoneSteps(steps, PHONE, null), steps, 'no notes to choose from')
  // turned back it is as it was: the choice goes by the talk, never by what was pressed
  assert.deepEqual(phoneSteps(steps, PHONE, boxes), phoneSteps(steps, PHONE, boxes))
})

// ---- a step with nothing new ------------------------------------------------------------------------------------------

const at = (id, x, more = {}) => ({ options: { id, text: id === 'a' ? 'Bees help the orchard' : `Note ${id} words`, fontSize: 20, xPos: x, yPos: 0, width: 220, height: 110, ...more }, relationships: { associations: [] } })
const pair = slateNoteBoxes([at('a', 0, { fontSize: 30 }), at('b', 400)]).boxes
const both = (more = {}) => ({ layout: 'group', nodeIds: ['a', 'b'], lit: ['a', 'b'], own: [], hide: [], box: { x: 0, y: 0, width: 620, height: 110 }, camera: { fill: 0.86, roll: 0 }, duration: 3000, narrative: '', ...more })
const only = (id, more = {}) => ({ ...both(more), nodeIds: [id], lit: [id], box: { ...pair.get(id) } })

test('a skip where it is right: every note has been shown and the screen would not change; Previous stops at the same steps', () => {
  // a, then b, then a again, and once more a (its words are said to a screen reader only), then b
  const steps = [both(), both({ narrative: 'Two' }), both({ narrative: 'Three' }), both({ narrative: 'Four' }), only('b')]
  const here = phoneSteps(steps, PHONE, pair)
  assert.deepEqual(shows(here, pair, PHONE), ['a', 'b', 'a', 'a', 'b'])
  const { next, prev } = walk(here, pair, PHONE)
  assert.deepEqual(next, [0, 1, 2, 4])
  assert.deepEqual(prev, [...next].reverse())
  // the counter says the step it is on, not how many were seen
  assert.deepEqual(next.map((k) => stepOf(k, steps, { live: true }).step), next)
  // wide, every step is a picture of its own
  assert.deepEqual(walk(phoneSteps(steps, WIDE, pair), pair, WIDE).next, [0, 1, 2, 3, 4])
})

test('a talk that gives a note its own step right after the phone has read it: Next goes on to the next note, not a little closer', () => {
  const { steps, boxes } = talk(0)
  const alone = (i) => ({ ...steps.at(-2), nodeIds: [`n${i}`], lit: [`n${i}`], box: { ...boxes.get(`n${i}`) }, narrative: `Circle ${i}` })
  // the deck a real slate of four notes gets: all, all, the first three, the third alone, the fourth alone, all
  const real = [...steps.slice(0, 3), alone(2), alone(3), steps.at(-1)]
  const here = phoneSteps(real, PHONE, boxes)
  assert.deepEqual(shows(here, boxes, PHONE), ['n0', 'n1', 'n2', 'n2', 'n3', 'n0'])
  const { next, prev } = walk(here, boxes, PHONE)
  assert.deepEqual(next, [0, 1, 2, 4, 5])
  assert.deepEqual(prev, [...next].reverse())
  // live, and on a wide screen, it is a step like the others
  assert.deepEqual(walk(here, boxes, PHONE, { everyStep: true }).next, [0, 1, 2, 3, 4, 5])
  assert.deepEqual(walk(phoneSteps(real, WIDE, boxes), boxes, WIDE).next, [0, 1, 2, 3, 4, 5])
  // a close-up the deck asks for, and one of a note whose words are too small to read as a whole, stay
  assert.ok(walk(phoneSteps(real.map((s, i) => (i === 3 ? { ...s, deep: true } : s)), PHONE, boxes), boxes, PHONE).next.includes(3))
  const wall = slateNoteBoxes([at('a', 0, { fontSize: 30 }), at('wall', 400, { width: 900, height: 300, fontSize: 10 })]).boxes
  const step = (box) => ({ ...both(), nodeIds: ['wall'], lit: ['wall'], box })
  const close = phoneSteps([step({ x: 300, y: -40, width: 1100, height: 380 }), step({ ...wall.get('wall') })], PHONE, wall)
  assert.equal(repeatsStep(close[0], close[1], PHONE, wall), false)
  // the whole slate after a note of its own, with notes nobody has seen: a picture of its own, however the deck names them
  const every = { ...both(), nodeIds: [], lit: 'all' }
  assert.notEqual(phoneSteps([only('a'), every], PHONE, pair)[1].phoneView, 0)
})

test('notes come as one reads them, also where a style moved them a little or made short words bigger', () => {
  const nodes = nodesOf(['Bees help', ...WORDS.slice(1)], (i) => ({ fontSize: i ? 13 : 30, yPos: 340 + [0, 6, -7, 3][i] }))
  const { boxes } = slateNoteBoxes(nodes), ids = nodes.map((n) => n.options.id)
  const all = { ...both(), nodeIds: ids, lit: ids, box: { x: 100, y: 333, width: 1000, height: 123 } }
  assert.deepEqual(shows(phoneSteps([all, all, all, all], PHONE, boxes), boxes, PHONE), ids)
  // each of the eight styles fits the letters to the notes, so the shorter words come out bigger: still the same order
  const plain = JSON.stringify({ options: { id: 's' }, nodes: nodesOf(['Bees help', ...WORDS.slice(1)], (i) => (i ? {} : { fontSize: 30 })) })
  for (const id of Object.keys(STYLES)) {
    const { slate } = wearStyle(plain, id, {}), worn = slateNoteBoxes((typeof slate === 'string' ? JSON.parse(slate) : slate).nodes.filter((n) => ids.includes(n.options.id))).boxes
    assert.deepEqual(shows(phoneSteps([all, all, all, all], PHONE, worn), worn, PHONE), ids, id)
  }
  // two rows: the upper one first
  const two = slateNoteBoxes([at('a', 0, { fontSize: 30 }), at('low', 0, { yPos: 1200 }), at('right', 520, { yPos: -5 }), at('left', 260, { yPos: 5 })]).boxes
  const grid = { ...both(), nodeIds: [...two.keys()], lit: [...two.keys()], box: { x: 0, y: -5, width: 740, height: 1315 } }
  assert.deepEqual(shows(phoneSteps([grid, grid, grid, grid], PHONE, two), two, PHONE), ['a', 'left', 'right', 'low'])
  // clearly bigger words, a heading further down, before small ones
  const head = slateNoteBoxes([at('a', 0, { fontSize: 40 }), at('small', 400, { fontSize: 13 }), at('head', 800, { fontSize: 28 })]).boxes
  const line = { ...both(), nodeIds: [...head.keys()], lit: [...head.keys()], box: { x: 0, y: 0, width: 1020, height: 110 } }
  assert.deepEqual(shows(phoneSteps([line, line, line], PHONE, head), head, PHONE), ['a', 'head', 'small'])
})

test('somebody presenting live, or with speaker notes, stops at every step, on a phone and on a wide screen', () => {
  const steps = [both(), both({ narrative: 'Two' }), only('a'), both({ narrative: 'Four' }), only('b'), only('b')]
  for (const screen of [PHONE, WIDE]) {
    const { next, prev } = walk(phoneSteps(steps, screen, pair), pair, screen, { everyStep: true })
    assert.deepEqual(next, [0, 1, 2, 3, 4, 5])
    assert.deepEqual(prev, [5, 4, 3, 2, 1, 0])
  }
})

test('a presenter\'s own talk: a step with words to say there is never passed over, one without goes by the rule', () => {
  const steps = [both(), both(), only('b'), only('a')], here = phoneSteps(steps, PHONE, pair)
  const next = (notes) => walk(withNotes(here, notes), pair, PHONE).next
  assert.deepEqual(next(null), [0, 1, 3])
  assert.deepEqual(next(['', '', '', '']), [0, 1, 3])
  assert.deepEqual(next(['', '', 'Pause here', '']), [0, 1, 2, 3])
  assert.equal(withNotes(here, null), here)
  // every step: live, while the notes are open, and while nobody knows whether there are any
  const own = { authoring: true, presentationId: 'p', notes: ['', ''] }
  assert.equal(stopsAtEvery(own), false)
  assert.equal(stopsAtEvery({ ...own, notesOpen: true }), true)
  assert.equal(stopsAtEvery({ ...own, notes: null }), true)
  assert.equal(stopsAtEvery({ ...own, live: {} }), true)
  assert.equal(stopsAtEvery({ authoring: false, presentationId: 'p', notesOpen: true }), false, 'somebody else\'s talk')
})

test('words to say stay with their step when a note is deleted from the slate after the talk was made', () => {
  const saved = [{ nodeIds: ['a', 'b'] }, { nodeIds: ['a', 'b', 'c'] }, { nodeIds: ['b'] }]
  const row = { viewpoints: saved, speakerNotes: keepNotes(saved, ['', 'Pause here', '']) }
  assert.deepEqual(wordsAtSteps(saved, row), ['', 'Pause here', ''])
  // c is gone, so the step is made of a and b now, like the first
  assert.deepEqual(wordsAtSteps([{ nodeIds: ['a', 'b'] }, { nodeIds: ['a', 'b'] }, { nodeIds: ['b'] }], row), ['', 'Pause here', ''])
  // nobody can say which: no row yet, or another number of steps. A talk without words has none, whatever its steps
  assert.equal(wordsAtSteps(saved, null), null)
  assert.equal(wordsAtSteps(saved.slice(1), row), null)
  assert.deepEqual(wordsAtSteps(saved.slice(1), { viewpoints: saved, speakerNotes: [] }), ['', ''])
})

test('words a board hides just now: Next stops at their step, also between two alike, and the mark is not taken for words', () => {
  const steps = [both(), both(), only('b'), only('b'), only('b'), only('a')], here = phoneSteps(steps, PHONE, pair)
  const saved = keepNotes(steps, ['', '', '', 'Ask Ben', 'Ask Ana', '']), row = { viewpoints: steps, speakerNotes: saved }
  // they come without their words (server/methods/hidden-decks.mjs)
  const hidden = { ...row, speakerNotes: saved.map((entry) => ({ ...entry, text: '' })) }
  const next = (talk) => walk(withNotes(here, wordsAtSteps(steps, talk)), pair, PHONE).next
  assert.deepEqual(next({ ...row, speakerNotes: [] }), [0, 1, 5])
  assert.deepEqual(next(row), [0, 1, 3, 4, 5])
  assert.deepEqual(next(hidden), next(row))
  // one of them shown again, and a note deleted from the slate since: still their steps
  assert.deepEqual(next({ ...row, speakerNotes: [saved[0], hidden.speakerNotes[1]] }), next(row))
  assert.deepEqual(wordsAtSteps([{ nodeIds: ['a'] }], { viewpoints: [{ nodeIds: ['a', 'c'] }], speakerNotes: keepNotes([{ nodeIds: ['a', 'c'] }], ['x']).map((entry) => ({ ...entry, text: '' })) }).map(Boolean), [true])
  // nobody can have written the mark: control characters are taken out of what is kept
  const mark = wordsAtSteps(steps, hidden)[3]
  assert.notEqual(cleanNote(mark), mark)
})

test('a page\'s words over a step take room: the note a phone chooses is whole below them', () => {
  const talk = [both(), both(), both()], over = [0, 420, 0], here = phoneSteps(talk, PHONE, pair, { over })
  assert.deepEqual(here[1].onPhone, ['b'])
  assert.deepEqual(litOnScreen(here[1], PHONE, pair, { over: 420 }).lit, ['b'])
  // however little is left, the chosen note is whole in it, and what counts as shown is what the camera shows there
  for (const down of [0, 200, 420, 600, 700, 760]) {
    const [, step] = phoneSteps(talk, PHONE, pair, { over: [0, down, 0] })
    assert.deepEqual(step.onPhone, litOnScreen(step, PHONE, pair, { over: down }).lit, `words down to ${down}`)
    assert.ok(step.onPhone.includes('b'), `words down to ${down}: the note not shown yet`)
  }
  let changed = 0
  for (const height of [110, 300, 700]) for (const apart of [130, 240, 400]) {
    const near = slateNoteBoxes([at('a', 0, { fontSize: 30, width: 110, height }), at('b', apart, { width: 110, height })]).boxes
    const two = { ...both(), box: { x: 0, y: 0, width: apart + 110, height } }
    for (const down of [0, 300, 500, 700]) {
      const steps = phoneSteps([two, two, two], PHONE, near, { over: [down, down, down] })
      for (const step of steps) assert.deepEqual(step.onPhone, litOnScreen(step, PHONE, near, { over: down }).lit, `${height} high, ${apart} apart, words down to ${down}`)
      if (JSON.stringify(steps.map((step) => step.onPhone)) !== JSON.stringify(phoneSteps([two, two, two], PHONE, near).map((step) => step.onPhone))) changed += 1
    }
  }
  assert.ok(changed > 0, 'the words over a step decide which notes a phone has shown')
})

test('a step about a drawn part stays as it was: the part whole, never a label chosen instead', () => {
  const plate = [at('plate', 0, { yPos: 200, width: 700, height: 360, text: '' }), at('bore', 300, { yPos: 330, width: 100, height: 100, text: '', solidKind: 'cut' }),
    at('left', -300, { fontSize: 13 }), at('right', 780, { fontSize: 13 })]
  const drawn = slateNoteBoxes(plate).boxes, ids = [...drawn.keys()], step = { ...both(), nodeIds: ids, lit: ids, box: { x: -300, y: 0, width: 1300, height: 560 } }
  for (const one of phoneSteps([step, step, step], PHONE, drawn)) {
    assert.equal(one.read, undefined)
    assert.deepEqual(box(one, PHONE, drawn), box(step, PHONE, drawn))
    assert.ok(one.onPhone.includes('plate'))
  }
})

test('the player is told of the words, and hears of new ones (the page itself: its lines, as no browser runs here)', () => {
  const read = (file) => readFileSync(new URL(`../web/app/imports/ui/components/${file}`, import.meta.url), 'utf8')
  const page = read('PresentSlate.jsx'), player = read('presentations/BasePresent.jsx'), panel = read('presentations/SpeakerNotes.jsx')
  assert.match(page, /everyStep=\{stopsAtEvery\(\{ live, authoring, presentationId, notes: stepNotes, notesOpen \}\)\}\n\s+stepNotes=\{stepNotes\}/)
  assert.match(page, /onKept=\{\(row\) => setSlatePresentations\(/)
  assert.match(player, /const sameStep = \(a, b\) => \{\n\s+if \(\(a\?\.speakerNotes \|\| ''\) !== \(b\?\.speakerNotes \|\| ''\)\) return false/)
  // which note a phone shows is the stage's word: there a step's words can stand elsewhere, or under the page's own
  assert.match(player, /const steps = phoneNow \? liveRef\.current\?\.steps\?\.\(\) \?\? phoneSteps\(/)
  assert.match(read('presentations/LiveStage.jsx'), /steps: \(\) => controller\.current\?\.steps\?\.\(\) \?\? null,/)
  assert.equal(panel.match(/if \(kept\) onKept\?\.\(kept\)/g)?.length, 2, 'when it opens, and after a save')
})

test('a sound, a 3D step, a question, a note of the step\'s own or something hidden: never the same step', () => {
  const plain = only('a')
  for (const more of [{ sound: 'whoosh' }, { lift: { heights: { a: 40 } } }, { gate: { kind: 'answer' } }, { own: ['caption'] }, { hide: ['b'] }, { kicker: 'Two', own: ['its-kicker'] }, { speakerNotes: 'Say this' }]) {
    const steps = phoneSteps([both(), both(), plain, { ...plain, ...more }], PHONE, pair)
    assert.equal(repeatsStep(steps[2], steps[3], PHONE, pair), false, JSON.stringify(more))
    assert.equal(repeatsStep(steps[3], steps[2], PHONE, pair), false, JSON.stringify(more))
  }
  const [, , one, again] = phoneSteps([both(), both(), plain, { ...plain }], PHONE, pair)
  assert.equal(repeatsStep(one, again, PHONE, pair), true)
  // a kicker nobody drew on the slate is only in the presenter's notes view, like the narrative
  const [, , , named] = phoneSteps([both(), both(), plain, { ...plain, kicker: 'Two', narrative: 'Again' }], PHONE, pair)
  assert.equal(repeatsStep(one, named, PHONE, pair), true)
})

test('what a deck wrote for a phone stays: its phone frame, a poster, a held frame, a note it does not know', () => {
  const kept = [{ phone: { box: { ...pair.get('a') } } }, { camera: { fitFrame: true } }, { move: 'hold' }, { nodeIds: ['a', 'b', 'board-7'], lit: ['a', 'b', 'board-7'] }]
  for (const more of kept) {
    const [, step] = phoneSteps([both(), both(more)], PHONE, pair)
    assert.deepEqual(box(step, PHONE, pair), box(both(more), PHONE, pair), JSON.stringify(more))
  }
})

test('a phone frame of its own is a picture of its own, also with nothing new on it; hidden notes and a style\'s art hold nothing back', () => {
  const first = both(), alone = only('a')
  const same = (more, decor = []) => { const s = phoneSteps([both(), both(), { ...first, nodeIds: ['a'], lit: ['a'] }, { ...alone, ...more }], PHONE, pair, { decor }); return repeatsStep(s[2], s[3], PHONE, pair) }
  assert.equal(same({}), true)
  assert.equal(same({ phone: { box: { x: 10, y: 10, width: 200, height: 90 } } }), false)
  assert.equal(same({ camera: { fitFrame: true } }), false)
  // the step after one with a frame of its own does not take that frame's picture for its own
  const [, framed, after] = phoneSteps([both(), { ...alone, phone: { box: { x: 0, y: 0, width: 220, height: 110 } } }, alone], PHONE, pair)
  assert.notEqual(framed.phoneView, after.phoneView)
  // nothing readable on either: each its own
  const none = phoneSteps([{ ...both(), hide: ['a', 'b'] }, { ...both(), hide: ['a', 'b'] }], PHONE, pair)
  assert.notEqual(none[0].phoneView, none[1].phoneView)
  // a note hidden at one step has not been shown there: the next step still brings it
  assert.deepEqual(shows(phoneSteps([only('b', { hide: ['b'] }), only('a'), both()], PHONE, pair), pair, PHONE).slice(1), ['a', 'b'])
  // b is hidden, or a style's own: that it was never shown keeps nobody at the step
  for (const [more, decor] of [[{ hide: ['b'] }, []], [{}, ['b']]]) {
    const [x, y] = phoneSteps([both({ nodeIds: ['a'], lit: ['a'], ...more }), { ...only('a'), nodeIds: ['a', 'b'], lit: ['a', 'b'], ...more }], PHONE, pair, { decor })
    assert.equal(y.phoneView, x.phoneView, JSON.stringify([more, decor]))
  }
  // all lit, with only some named: a note never shown counts
  assert.notEqual(phoneSteps([only('a'), { ...both(), nodeIds: ['a'], lit: 'all' }], PHONE, pair)[1].phoneView, 0)
})

test('Previous stops at the pictures Next stopped at', () => {
  // which steps look alike, as a table: 1 and 2 like 0, but 2 not like 1 (a chain no rule promises to be whole)
  const steps = [0, 1, 2, 3, 4, 5], alike = new Set(['0-1', '0-2', '2-3'])
  const more = { live: true, atFirst: true, same: (a, b) => a === b || alike.has([a, b].sort().join('-')) }
  const stops = [0]
  for (let k = viewAfter(0, 'next', steps, more); k !== null; k = viewAfter(k, 'next', steps, more)) stops.push(k)
  const back = [5]
  for (let k = viewAfter(5, 'prev', steps, more); k !== null; k = viewAfter(k, 'prev', steps, more)) back.push(k)
  assert.deepEqual(stops, [0, 3, 4, 5])
  assert.deepEqual(back, [...stops].reverse())
  // the last step is always reached, also when it looks like the stop before it: Previous then goes past that twin
  const twins = { live: true, atFirst: true, same: (a, b) => a === b || (a > 0 && b > 0) }
  assert.equal(viewAfter(1, 'next', [0, 1, 2], twins), 2)
  assert.equal(viewAfter(2, 'prev', [0, 1, 2], twins), 0)
})

test('a screen reader is told of the notes a passed-over step lights, also those too small for the phone', () => {
  const some = slateNoteBoxes([at('a', 0, { fontSize: 30 }), at('fine', 400, { width: 2600, height: 900, fontSize: 14 })]).boxes
  const over = { ...both(), nodeIds: ['a'], lit: ['a'], box: { x: 0, y: 0, width: 3000, height: 900 } }
  const steps = phoneSteps([over, { ...over, nodeIds: ['a', 'fine'], lit: ['a', 'fine'] }, { ...both(), nodeIds: ['fine'], lit: ['fine'], box: { ...some.get('fine') } }], PHONE, some)
  assert.equal(repeatsStep(steps[1], steps[0], PHONE, some), true, 'the same picture')
  assert.deepEqual(litThrough(steps, 0, PHONE, some), ['a', 'fine'])
  assert.deepEqual(litThrough(steps, 1, PHONE, some), ['a', 'fine'])
  // (twins, which a wide screen passes over as well: it shows, and tells, what they light at the first)
  assert.deepEqual(litThrough([steps[0], { ...steps[0] }, { ...steps[0], lit: ['a', 'fine'] }], 0, WIDE, some), ['a'])
  const live = readFileSync(new URL('../web/app/imports/ui/components/presentations/livePresenter.mjs', import.meta.url), 'utf8')
  assert.match(live, /function speak\(index\) \{[\s\S]{0,200}litThrough\(stepsHere\(\), index, size\(\), notes\.boxes\)/, 'and the player says them')
})

test('a note no phone can read, or one that is a style\'s own, is not chosen: the step keeps its title', () => {
  const wide = slateNoteBoxes([at('a', 0, { fontSize: 30 }), at('wall', 400, { width: 2600, height: 900, fontSize: 14 })]).boxes
  const over = { ...both(), nodeIds: ['a', 'wall'], lit: ['a', 'wall'], box: { x: 0, y: 0, width: 3000, height: 900 } }
  assert.deepEqual(shows(phoneSteps([over, over], PHONE, wide), wide, PHONE), ['a', 'a'])
  assert.deepEqual(shows(phoneSteps([both(), both({ own: ['b'] })], PHONE, pair), pair, PHONE), ['a', 'a'])
  assert.deepEqual(shows(phoneSteps([both(), both()], PHONE, pair, { decor: ['b'] }), pair, PHONE), ['a', 'a'])
})

test('a photo without words is shown too', () => {
  const photo = slateNoteBoxes([at('a', 0, { fontSize: 30 }), at('b', 400, { text: '', image: 'https://example.com/hive.jpg' })]).boxes
  assert.deepEqual(shows(phoneSteps([both(), both(), both()], PHONE, photo), photo, PHONE), ['a', 'b', 'a'])
})

test('a big slate: 200 steps over 2,000 notes are chosen in well under a second', () => {
  const nodes = Array.from({ length: 2000 }, (_, i) => at(`k${i}`, (i % 50) * 260, { yPos: Math.floor(i / 50) * 150 }))
  const { boxes } = slateNoteBoxes(nodes)
  const steps = Array.from({ length: 200 }, (_, k) => { const ids = nodes.slice(k * 10, k * 10 + 10).map((n) => n.options.id); const y = Math.floor((k * 10) / 50) * 150; return { ...both(), nodeIds: ids, lit: ids, box: { x: (k % 5) * 2600, y, width: 2560, height: 110 } } })
  const from = performance.now()
  phoneSteps(steps, PHONE, boxes)
  assert.ok(performance.now() - from < 900, `${Math.round(performance.now() - from)} ms`)
})

test('a step has one frame, flat and in 3D: switching 3D on or off on a phone never moves it to another note', () => {
  const lifts = [undefined, { off: true }, { tilt: 40 }, { heights: { a: 40 } }]
  const steps = (lift, at) => phoneSteps([0, 1, 2].map((k) => both(k === at ? { lift } : {})), PHONE, pair)
  for (const at of [0, 1, 2]) for (const lift of lifts) {
    const flat = steps(undefined, at), risen = steps(lift, at)
    assert.deepEqual(risen.map((step) => step.read ?? null), [null, 'b', null], JSON.stringify(lift))
    risen.forEach((step, k) => assert.deepEqual(box(step, PHONE, pair), box(flat[k], PHONE, pair), `step ${k} with step ${at} as ${JSON.stringify(lift)}`))
  }
  // and Next never passes a step in 3D over, though it reads what the step before it read
  const [, , before, risen] = phoneSteps([both(), both(), only('a'), only('a', { lift: { tilt: 40 } })], PHONE, pair)
  assert.equal(repeatsStep(before, risen, PHONE, pair), false)
})

// (That a phone shows all of such a step, "Open the slate" too, is not said here: a style that fills the screen cuts its sides.)
test('a step with words of its own keeps the frame its style wrote: no note is chosen instead, also at the end of a talk', (t) => {
  const sets = [['Bees help', 'Plant wildflowers along the fence', 'Put two hives by the pond', 'Count visits every Friday'],
    ['Launch plan', 'Write the landing page text', 'Film a short demo video', 'Ask ten customers to try it', 'Fix the sign up form', 'Set the price for teams', 'Send the first newsletter', 'Look at the numbers weekly']]
  let ends = 0, chosen = 0
  assert.ok(Object.keys(STYLES).some((style) => /stage/i.test(style)))
  for (const style of Object.keys(STYLES)) for (const words of sets) for (const across of [4, 2]) {
    const nodes = words.map((text, i) => ({ options: { id: `n${i}`, text, fontSize: i ? 14 : 30, xPos: 100 + (i % across) * 260, yPos: 300 + Math.floor(i / across) * 170, width: 220, height: 110 }, relationships: { associations: [] } }))
    const { slate, deck } = wearStyle(JSON.stringify({ options: { id: 's' }, nodes }), style, {})
    const all = (typeof slate === 'string' ? JSON.parse(slate) : slate).nodes, { boxes } = slateNoteBoxes(all)
    const said = new Map(all.map(({ options }) => [options.id, String(options.text ?? '').trim()]))
    const here = phoneSteps(deck.steps, PHONE, boxes, { decor: deck.decor }), name = `${style}, ${words.length} notes, ${across} across`
    here.forEach((step, k) => {
      if (step.read) { chosen += 1; assert.ok(/^n\d+$/.test(step.read), `${name}, step ${k}: a note of the slate's own, never a style's sticker: ${step.read}`) }
      if ((step.own ?? []).some((id) => said.get(id) && !(deck.decor ?? []).includes(id))) assert.deepEqual([step.read, stepForScreen(step, PHONE, { boxes }).box], [undefined, stepForScreen(deck.steps[k], PHONE, { boxes }).box], `${name}, step ${k}: framed as before`)
    })
    const last = here.at(-1), button = (last.own ?? []).find((id) => /^Open the slate/.test(said.get(id) ?? ''))
    if (!button) continue
    ends += 1
    assert.equal(last.read, undefined, `${name}: the end keeps its own frame`)
  }
  t.diagnostic(`${ends} talks end on their own words; ${chosen} notes chosen in styled talks`)
  assert.ok(ends > 0)
})

/** A slate of `words` in rows of `across`, in a style: its steps as a phone shows them. */
function styled(style, words, across) {
  const nodes = words.map((text, i) => ({ options: { id: `n${i}`, text, fontSize: i ? 14 : 30, xPos: 100 + (i % across) * 260, yPos: 300 + Math.floor(i / across) * 170, width: 220, height: 110 }, relationships: { associations: [] } }))
  const { slate, deck } = wearStyle(JSON.stringify({ options: { id: 's' }, nodes }), style, {})
  const { boxes } = slateNoteBoxes((typeof slate === 'string' ? JSON.parse(slate) : slate).nodes)
  return { deck, boxes, here: phoneSteps(deck.steps, PHONE, boxes, { decor: deck.decor }) }
}
const EIGHT = ['Launch plan', 'Write the landing page text', 'Film a short demo video', 'Ask ten customers to try it', 'Fix the sign up form', 'Set the price for teams', 'Send the first newsletter', 'Look at the numbers weekly']

test('Next never passes a step with words to say: the same words twice, hidden ones that come empty, with a style and without', () => {
  const plain = [both(), both(), only('b'), only('b'), only('b'), only('a')], talks = [['no style', plain, pair, phoneSteps(plain, PHONE, pair)]]
  for (const style of Object.keys(STYLES)) {
    const { deck, boxes, here } = styled(style, EIGHT, 2)
    // the same step three times over: alike in everything but what is said there
    const at = 2, thrice = (steps) => [...steps.slice(0, at), steps[at], { ...steps[at] }, { ...steps[at] }, ...steps.slice(at + 1)]
    talks.push([style, thrice(deck.steps), boxes, phoneSteps(thrice(deck.steps), PHONE, boxes, { decor: deck.decor })])
    assert.ok(here.length > at)
  }
  for (const [name, steps, boxes, here] of talks) {
    const stops = (row) => walk(withNotes(here, wordsAtSteps(steps, row)), boxes, PHONE)
    const silent = stops({ viewpoints: steps, speakerNotes: [] })
    assert.ok(silent.next.length < steps.length, `${name}: with nothing to say a step alike is passed over`)
    const every = steps.map((_, k) => k)
    for (const text of ['Pause here', '7']) {
      const notes = keepNotes(steps, steps.map(() => text))
      for (const [kind, speakerNotes] of [['shown', notes], ['hidden', notes.map((entry) => ({ ...entry, text: '' }))], ['one hidden', notes.map((entry, k) => (k % 2 ? entry : { ...entry, text: '' }))]]) {
        const { next, prev } = stops({ viewpoints: steps, speakerNotes })
        assert.deepEqual([next, prev], [every, [...every].reverse()], `${name}, "${text}" at every step, ${kind}`)
      }
    }
  }
})
