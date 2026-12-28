// Which steps go into 3D when somebody asks (liftPlan.mjs), on the slates and decks the public library is seeded with and
// on the slates people present most, and what asking for more, less or something else does (liftApply.mjs). docs/3d.md.
// Run: node --import ./scripts/one-engine.mjs --test scripts/presentation-lift-plan.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { FIXTURES } from './lift-fixtures.mjs'
import { REST_LEAST, RUN_MOST, WHY_FLAT, liftPlan, plannedLifts, liftWords } from '../web/app/imports/ui/components/presentations/liftPlan.mjs'
import { applyLift, applyLiftHere, liftToSay } from '../web/app/imports/ui/components/presentations/liftApply.mjs'
import { MOVES, angleOf, drawnSlate, moveOf, roomBeside } from '../web/app/imports/ui/components/presentations/liftMoves.mjs'
import { slateNoteBoxes } from '../web/app/imports/ui/components/presentations/presentationDim.mjs'
import { settledView } from '../web/app/imports/ui/components/presentations/presentationCamera.mjs'
import { cameraDeck } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { localPlan } from '../web/app/imports/ui/components/presentations/presentationPlan.mjs'
import { withLifts } from '../web/app/imports/api/common/presentation-lift.mjs'
import { CATALOG_DECKS } from '../web/app/imports/api/common/library-decks/index.mjs'
import { buildDeck } from '../web/app/imports/api/common/library-decks/kit.mjs'
import { LIBRARY_SLATES } from '../web/app/imports/api/common/library-slates/index.mjs'
import { librarySlateContent } from '../web/app/server/library/slate-pack.mjs'
import { storedSlateLayout } from '../web/app/server/methods/presentationLayout.mjs'
import { boardAreas } from '../web/app/server/actions/beside-boards.mjs'

const { applyPlanToJSON } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/operations')
const PUBLIC = [
  ...CATALOG_DECKS.map((entry) => { const { slate, deck } = buildDeck(entry, applyPlanToJSON); return { name: `deck ${entry.slug}`, slate, deck, boards: [] } }),
  ...LIBRARY_SLATES.map((entry) => {
    const { slate } = librarySlateContent(entry, applyPlanToJSON)
    return { name: `slate ${entry.slug}`, slate, deck: cameraDeck(slate, localPlan(storedSlateLayout(slate), entry.title)), boards: boardAreas(slate) }
  }),
]
const SCREEN = { aspect: 1440 / 810, height: 810 }

test('public slates: it opens and ends flat, rises in short runs with flat steps between, and no word is too small', (t) => {
  assert.ok(PUBLIC.length >= 30, `${PUBLIC.length} public slates`)
  let risen = 0
  for (const { name, slate, deck, boards } of PUBLIC) {
    const count = deck.steps.length
    const { lifts, why } = liftPlan({ deck, slate, boards })
    const at = [...lifts.keys()]
    t.diagnostic(`${name}: ${count} steps, ${at.length ? at.map((k) => `${k + 1} ${lifts.get(k).move || 'rise'}`).join(', ') : why}`)
    if (!at.length) { assert.ok(Object.values(WHY_FLAT).includes(why), `${name} says why it stays flat`); continue }
    risen += 1
    assert.equal(why, null)
    if (count > 2) assert.ok(!at.includes(0) && !at.includes(count - 1), `${name} opens and ends flat`)
    const runs = at.reduce((all, k) => { const run = all[all.length - 1]; if (run && run[run.length - 1] === k - 1) run.push(k); else all.push([k]); return all }, [])
    assert.ok(runs.every((run) => run.length <= RUN_MOST), `${name}: runs ${JSON.stringify(runs)}`)
    runs.slice(1).forEach((run, k) => assert.ok(run[0] - runs[k][runs[k].length - 1] > REST_LEAST, `${name} rests between runs`))
    const { boxes } = slateNoteBoxes(slate.nodes)
    const byId = new Map(slate.nodes.map((node) => [String(node.options.id), node.options]))
    for (const k of at) {
      const step = deck.steps[k]
      const view = settledView(step, SCREEN)
      const lean = Math.cos((MOVES[moveOf(lifts.get(k))].tilt * Math.PI) / 180) * 0.9
      const skip = new Set([...(step.hide || []), ...(deck.decor || [])].map(String))
      for (const id of (step.lit || step.nodeIds).map(String)) {
        const [o, box] = [byId.get(id), boxes.get(id)]
        if (!o || !box || skip.has(id) || o.styleRole || !String(o.text || '').trim()) continue
        if (box.x + box.width <= view.bounds.x || box.x >= view.bounds.x + view.bounds.width || box.y + box.height <= view.bounds.y || box.y >= view.bounds.y + view.bounds.height) continue
        assert.ok(((Number(o.fontSize) || 14) * SCREEN.height / view.height) * lean >= 11.9, `${name} step ${k + 1}: "${o.text}" is too small to read in 3D`)
      }
    }
    assert.deepEqual([...liftPlan({ deck, slate, boards }).lifts], [...lifts], 'the same answer twice')
  }
  assert.ok(risen >= PUBLIC.length / 4, `only ${risen} of ${PUBLIC.length} have a step worth lifting`)
})

test('the notes keep clear of the step\'s words, on the sides that leave them largest', () => {
  const screen = { w: 1440, h: 810 }, edge = { top: 64, bottom: 70, left: 72, right: 72 }, notes = [{ x: 0, y: 0, width: 640, height: 120 }]
  const clear = (words, m) => words.every((b) => b.right <= m.left || b.left >= screen.w - m.right || b.bottom <= m.top || b.top >= screen.h - m.bottom)
  assert.deepEqual(roomBeside([], screen, edge, notes), edge)
  // a caption at the foot: above it
  const foot = [{ left: 100, top: 640, right: 900, bottom: 700 }]
  assert.deepEqual(roomBeside(foot, screen, edge, notes), { ...edge, bottom: 810 - 628 })
  // a headline to the left and a caption in the middle: tall notes go beside them, not behind
  const both = [{ left: 100, top: 500, right: 600, bottom: 700 }, { left: 780, top: 370, right: 1240, bottom: 420 }]
  const beside = roomBeside(both, screen, edge, notes)
  assert.ok(clear(both, beside), JSON.stringify(beside))
  // words all over: the notes keep nearly half of the height, and go behind them
  const full = [{ left: 60, top: 100, right: 1400, bottom: 380 }, { left: 60, top: 420, right: 1400, bottom: 760 }]
  const left = roomBeside(full, screen, edge, notes)
  assert.ok(810 - left.top - left.bottom >= 0.44 * 810, JSON.stringify(left))
  // on a phone on its side, under a credit of many rows: the notes go behind the words, never under the credit or the controls
  const phone = { w: 667, h: 375 }, needs = { top: 64, bottom: 139, left: 33, right: 33 }
  for (const words of [[{ left: 40, top: 90, right: 640, bottom: 150 }, { left: 40, top: 180, right: 640, bottom: 230 }], [{ left: 40, top: 70, right: 640, bottom: 232 }]]) {
    const room = roomBeside(words, phone, needs, notes, true)
    assert.ok(room.top >= needs.top && room.bottom >= needs.bottom, JSON.stringify(room))
    assert.ok(phone.h - room.top - room.bottom >= 0.44 * phone.h, JSON.stringify(room))
    // without a credit: both sides give alike, as ever
    const plain = roomBeside(words, phone, needs, notes)
    assert.ok(plain.bottom < needs.bottom && Math.abs(plain.top + plain.bottom - 0.55 * phone.h) < 1e-6, JSON.stringify(plain))
  }
})

test('each reason a slate stays flat has its own words', () => {
  assert.equal(liftPlan(FIXTURES.longWords()).why, WHY_FLAT.words)
  const outlines = FIXTURES.pictures()
  outlines.slate.nodes.forEach(({ options }) => { delete options.image; options.backgroundColor = 'transparent' })
  assert.equal(liftPlan(outlines).why, WHY_FLAT.few)
  const system = FIXTURES.system()
  assert.equal(liftPlan({ ...system, boards: [{ x: -5000, y: -5000, width: 10000, height: 10000 }] }).why, WHY_FLAT.boards)
})

test('a photo and a drawing stand up like a filled note', () => {
  assert.equal(liftPlan(FIXTURES.pictures()).why, null)
  const drawn = FIXTURES.pictures()
  drawn.slate.nodes.forEach(({ options }) => { if (options.image) { delete options.image; options.backgroundColor = 'transparent'; options.svgContent = '<svg viewBox="0 0 1 1"><path d="M0 0H1V1Z"/></svg>' } })
  assert.equal(liftPlan(drawn).why, null)
})

test('what the planner asks for in 3D is held to the rules: never the opening, a move the notes can make, the rest flat', () => {
  const system = FIXTURES.system()
  const ask = (lifts) => plannedLifts({ slate: system.slate, deck: { ...system.deck, steps: system.deck.steps.map(({ lift: _lift, ...step }, index) => ({ ...step, ...(lifts[index] && { lift: lifts[index] }) })) } })
  assert.deepEqual(ask({}), [], 'nothing asked, nothing changed')
  const all = Object.fromEntries(system.deck.steps.map((_, index) => [index, { move: 'follow' }]))
  const held = ask(all), kept = held.filter(({ lift }) => lift)
  assert.equal(held.length, system.deck.steps.length)
  assert.equal(held[0].lift, null, 'a talk opens flat')
  assert.equal(held.at(-1).lift, null, 'and ends flat')
  assert.ok(kept.length >= 1 && kept.length <= Math.max(1, Math.floor(system.deck.steps.length / 2)))
  const parted = ask({ 1: { move: 'layers' } }).find(({ step }) => step === 1)
  assert.notEqual(parted.lift?.move, 'layers', 'nothing on that step stands on frames, so nothing comes apart')
})

test('what is worth it: a part is held up, joined notes are followed, plain ones rise', () => {
  const moves = (name) => [...liftPlan(FIXTURES[name]()).lifts].map(([step, lift]) => [step, lift.move || 'rise'])
  assert.deepEqual(moves('part'), [[1, 'hold']])
  assert.deepEqual(moves('system'), [[1, 'follow'], [2, 'follow']])
  assert.deepEqual(moves('roadmap'), [[1, 'rise']])
})

test('the words count steps from one, and only promise a flat start or end the talk has', () => {
  assert.equal(liftWords([2, 3, 4]), '3D on steps 3 to 5. It opens flat and comes back flat.')
  assert.equal(liftWords([1]), '3D on step 2. It opens flat and comes back flat.')
  assert.equal(liftWords([1, 2, 6]), '3D on steps 2 and 3 and 7. It opens flat and comes back flat.')
  assert.equal(liftWords([3], 4), '3D on step 4. It opens flat.')
  assert.equal(liftWords([0], 1), '3D on step 1.')
})

const flat = (one) => ({ ...one, deck: { ...one.deck, steps: one.deck.steps.map(({ lift: _lift, ...step }) => step) } })
const after = (one, done) => ({ ...one, deck: { ...one.deck, steps: withLifts({ viewpoints: one.deck.steps }, done.lifts).viewpoints } })

test('asking: on, off and on again keeps what was chosen; calm and a look are the whole talk\'s', () => {
  const start = flat(FIXTURES.system())
  const on = applyLift({ ask: { want: 'on' }, ...start })
  assert.deepEqual(on.steps, [1, 2])
  const night = after(after(start, on), applyLift({ ask: { want: 'look', look: 'night' }, ...after(start, on) }))
  const calm = after(night, applyLift({ ask: { want: 'calm' }, ...night }))
  const off = after(calm, applyLift({ ask: { want: 'off' }, ...calm }))
  assert.deepEqual(applyLift({ ask: { want: 'off' }, ...off }).lifts, [], 'flat already')
  const back = applyLift({ ask: { want: 'on' }, ...off })
  assert.deepEqual(back.lifts.map(({ lift }) => lift), [{ move: 'follow', look: 'night', calm: true }, { move: 'follow', look: 'night', calm: true }])
  const moving = applyLift({ ask: { want: 'calm', on: false }, ...calm })
  assert.ok(moving.lifts.every(({ lift }) => !lift.calm), 'the calm switch goes back')
  // on a flat talk, asking for a look or for calm turns 3D on
  assert.deepEqual(applyLift({ ask: { want: 'look', look: 'day' }, ...start }).lifts.map(({ step, lift }) => [step, lift.look]), [[1, 'day'], [2, 'day']])
})

test('asking for one step: its move, what cannot be done says why, and a missing step says how many there are', () => {
  const start = flat(FIXTURES.system())
  assert.deepEqual(applyLift({ ask: { want: 'on', step: 2, move: 'layers' }, ...start }).lifts, [{ step: 2, lift: { move: 'layers' } }])
  assert.match(applyLift({ ask: { want: 'on', step: 8 }, ...start }).say, /has 4 steps/)
  // the engine does not draw it yet: nobody is told it was done
  const stand = applyLift({ ask: { want: 'on', step: 1, move: 'stand' }, ...flat(FIXTURES.roadmap()) })
  assert.deepEqual([stand.lifts, stand.refused], [[], true])
  assert.match(stand.say, /cannot stand up on their edge yet/)
  assert.match(applyLift({ ask: { want: 'on', step: 1 }, ...start, boards: [{ x: -9999, y: -9999, width: 20000, height: 20000 }] }).say, /plays on a board/)
})

test('the 3D button: a press raises the step on screen, the first one chooses the talk\'s others too, another settles it', () => {
  const start = flat(FIXTURES.system())
  const first = applyLiftHere({ ask: { want: 'on' }, here: 3, ...start })
  assert.deepEqual(first.steps, [1, 2, 3])
  const now = after(start, first)
  const settled = applyLiftHere({ ask: { want: 'off' }, here: 3, ...now })
  assert.deepEqual(settled.lifts, [{ step: 3, lift: { ...now.deck.steps[3].lift, off: true, set: true } }], 'only the step on screen, and planning the talk again leaves it flat')
  assert.deepEqual(applyLiftHere({ ask: { want: 'on' }, here: 0, ...start }).steps, [1, 2], 'the first step opens flat')
  // A press where nothing is seen to move says what will: the opening picture stays flat. One that rises or settles needs no words.
  const said = (want, here, from) => liftToSay({ ask: { want }, here, done: applyLiftHere({ ask: { want }, here, ...from }) })
  assert.deepEqual([said('on', 0, start), said('on', 3, start), said('off', 3, now), said('on', null, start)], [true, false, false, true])
  const words = flat(FIXTURES.longWords())
  assert.deepEqual(applyLiftHere({ ask: { want: 'on' }, here: 1, ...words }).lifts, [{ step: 1, lift: {} }], 'a presenter may lift words')
})

test('the 3D button: once steps are in 3D, a press raises whichever step is on screen, the ending and the opening too', () => {
  const start = flat(FIXTURES.system()), last = start.deck.steps.length - 1
  const ending = (one) => ({ ...one, deck: { ...one.deck, steps: one.deck.steps.map((step, index) => (index === last ? { ...step, layout: 'finale' } : index === 0 ? { ...step, layout: 'title' } : step)) } })
  const now = ending(after(start, applyLift({ ask: { want: 'on' }, ...start })))
  for (const here of [last, 0]) {
    const done = applyLiftHere({ ask: { want: 'on' }, here, ...now })
    assert.deepEqual([done.lifts.map(({ step }) => step), done.refused], [[here], false], `step ${here + 1} rises`)
    assert.equal(liftToSay({ ask: { want: 'on' }, here, done }), false, 'it is seen to move')
    const down = applyLiftHere({ ask: { want: 'off' }, here, ...after(now, done) })
    assert.deepEqual(down.steps, [1, 2], 'and another press settles it')
  }
  assert.deepEqual(applyLiftHere({ ask: { want: 'on' }, here: last, ...ending(start) }).steps, [1, 2, last], 'the first press of all, on the ending, raises it with the others')
})

test('3D starts from what the page draws: half a border where the fill covers it, a broken line as a paler plain one, a board as its notes, the rest untouched', () => {
  const node = (id, options, associations = []) => ({ options: { id, ...options }, relationships: { associations } })
  const slate = { options: { id: 's' }, creative: { model: {} }, boards: { b2: {} }, nodes: [
    node('filled', { borderWidth: 6, backgroundColor: '#ffffff' }, [{ id: 'dots', lineDash: 'dotted' }, { id: 'dashes', lineDash: 'dashed', lineOpacity: 0.5 }, { id: 'plain', lineOpacity: 0.8 }]),
    node('open', { borderWidth: 6, backgroundColor: 'transparent' }), node('bare', { borderWidth: 0, backgroundColor: '#ffffff' }),
  ] }
  const before = structuredClone(slate)
  const drawn = drawnSlate(slate, { covered: true })
  assert.deepEqual(drawn.nodes.map((one) => one.options.borderWidth), [3, 6, 0])
  assert.deepEqual(drawn.nodes[0].relationships.associations.map((line) => line.lineOpacity), [0.4, 0.3, 0.8])
  assert.deepEqual(drawn.nodes.slice(1), slate.nodes.slice(1))
  assert.deepEqual(drawnSlate(slate).nodes.map((one) => one.options.borderWidth), [6, 6, 0])
  assert.deepEqual(Object.keys(drawn), ['options', 'nodes'])
  assert.deepEqual(slate, before, 'the slate itself is not touched')
})

test('a step that keeps a wider angle than this camera goes plays as far as it goes', () => {
  assert.deepEqual(angleOf({ turn: 180, tilt: 88, lens: 0.8 }), { ...MOVES.rise, turn: 25, tilt: 45, lens: 0.8 })
  assert.deepEqual(angleOf({ turn: -170, tilt: 0 }), { ...MOVES.rise, turn: -25, tilt: 10 })
  assert.equal(angleOf({ move: 'stand', tilt: 120 }).tilt, 60)
  assert.deepEqual(angleOf({ turn: 0, tilt: 20 }), { ...MOVES.rise, turn: 0, tilt: 20 })
})

test('a long text on a note is read once from left to right, and an ordinary one counts the words it always did', () => {
  const note = (id, k, text) => ({ options: { id, text, xPos: k * 340, yPos: 0, width: 280, height: 200, vectorPath: 'rectangle', backgroundColor: '#2f6fed', fontSize: 22 }, relationships: { associations: [] } })
  const at = (k) => ({ x: k * 100, y: 0, width: 1200, height: 675 }), deck = { steps: [0, 1, 2].map((k) => ({ layout: k ? 'content' : 'title', box: at(k), view: at(k) })), decor: [] }
  const planned = (text) => applyLift({ ask: { want: 'on' }, deck, slate: { options: {}, nodes: [...['One', 'Two', 'Three'].map((word, k) => note(word, k, word)), note('long', 1.5, text)] } })
  const from = performance.now(); planned('<'.repeat(80000)); assert.ok(performance.now() - from < 500, `${Math.round(performance.now() - from)} ms`)
  const words = (count) => 'word '.repeat(count)
  for (const count of [1, 4, 400]) assert.deepEqual(planned(`<b>${words(count)}</b><br><i style="color:red"></i>`), planned(words(count)), `${count} words`)
  assert.deepEqual([4, 400].map((count) => planned(words(count)).lifts.length > 0), [true, false], 'the words decide')
})
