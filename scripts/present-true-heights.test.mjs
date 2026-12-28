// A talk whose heights are numbers (`exact`, presentation-lift.mjs), played on the real player and engine in a real
// browser: three news talks as the site wrote them. Every measured note is as high as its number and stands where its
// number says, at rest and on every frame on the way up, across and down, and nothing is raised, lowered, rounded or
// squashed. Heights are read from the triangles the view draws. The rule itself needs no browser and is checked first.
// The rest needs a graphics chip: without one it says so and is skipped (SUITE_REQUIRE_BROWSER=1: fail).
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { NEWS_TALKS } from './fixtures/news-talks-3d.mjs'
import { browserSkip } from './lib/test-skips.mjs'
import { missing, openHarness, reads } from './lib/lift-harness.mjs'
import { liftedStep } from '../web/app/imports/api/common/presentation-lift.mjs'
import { cameraDeck } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { libraryPlayRow } from '../web/app/imports/ui/components/presentations/libraryPlay.mjs'
import { captionIds, castOf, drawnToScale, exactHeights, slateParts } from '../web/app/imports/ui/components/presentations/liftMoves.mjs'
import { snapshotDeck } from '../web/app/server/library/snapshot.mjs'

const copy = (value) => JSON.parse(JSON.stringify(value))
/** As the library hands it to the player: published, kept, and read back. */
const played = ({ slate, viewpoints }) => libraryPlayRow({ deck: { ...snapshotDeck(copy({ viewpoints })), slateJSON: JSON.stringify(slate) }, slate: copy(slate) }).deck
const boxesOf = (slate) => new Map(slate.nodes.map(({ options: o }) => [String(o.id), { x: o.xPos, y: o.yPos, width: o.width, height: o.height }]))

// ── the rule ──
test('which heights are numbers: those of the notes an exact step shows, on every step that shows one of them', () => {
  const box = (x) => ({ x, y: 0, width: 100, height: 100 })
  const boxes = new Map([['a', box(0)], ['b', box(200)], ['far', box(5000)], ['late', box(100)]])
  const steps = [{ box: { x: 0, y: 0, width: 300, height: 100 } }, { box: { x: 0, y: 0, width: 300, height: 100 }, hide: ['late'], lift: { exact: true } }, { box: box(5000), lift: {} }]
  assert.equal(exactHeights([steps[0], steps[2]], boxes), null)
  const some = exactHeights(steps, boxes)
  assert.deepEqual(some.notes, ['a', 'b'])
  assert.deepEqual([0, 1, 2].map(some.on), [true, true, false], 'the opening step shows them too: turned to 3D later, it does not raise them')
  const all = exactHeights([steps[0], { ...steps[2], lift: { exact: 'deck', off: true } }], boxes)
  assert.deepEqual([all.notes.length, all.on(0), all.on(1)], [4, true, true], 'also while the step that says it is flat')
})

test('a slate drawn to scale plays its true heights with nobody saying so', () => {
  const boxes = new Map([['top', { x: 0, y: 0, width: 100, height: 100 }], ['plant', { x: 200, y: 0, width: 40, height: 40 }]])
  const step = { box: { x: 0, y: 0, width: 300, height: 100 } }, steps = [step, { ...step, lift: {} }, { ...step, lift: { move: 'hold' } }, { ...step, lift: { move: 'stand' } }, { ...step, lift: { move: 'layers' } }, { ...step, lift: { move: 'layers', exact: true } }]
  const scaled = (space3d) => exactHeights(steps.slice(0, 5), boxes, { scaled: drawnToScale({ options: { space3d } }) })
  for (const none of [undefined, null, { v: 1 }, { v: 1, unit: 'm' }, { v: 1, mmPerUnit: 0 }]) assert.equal(scaled(none), null, JSON.stringify(none))
  const all = scaled({ v: 1, unit: 'm', mmPerUnit: 5 })
  assert.deepEqual(all.notes, ['top', 'plant'], 'none is a dome, on any step')
  assert.deepEqual([0, 1, 2, 3, 4].map(all.on), [true, true, false, false, false], 'what somebody holds up, stands up or takes apart still moves')
  assert.equal(exactHeights(steps, boxes, { scaled: true }).on(5), true)
})

test('light alone says what an exact step is about', () => {
  const nodes = ['a', 'b', 'c', 'd'].map((id, i) => ({ options: { id, xPos: i * 200, yPos: 0, width: 100, height: 100 }, relationships: { associations: id === 'b' ? [{ id: 'ab', parentId: 'a', childId: 'b' }] : [] } }))
  const ask = (lift) => castOf({ lift, levels: new Map([['a', 1], ['b', 1], ['c', 1], ['d', 0.2]]), parts: slateParts({ nodes }), deck: {}, boxes: boxesOf({ nodes }) })
  assert.ok(ask({}).up && ask({}).low, 'any other step raises what it lights and presses down the rest')
  for (const move of [undefined, 'layers', 'hold', 'stand', 'follow']) {
    const cast = ask({ exact: true, ...(move && { move }) })
    assert.deepEqual([cast.up, cast.low, cast.stand, cast.exact, cast.lit], [undefined, undefined, undefined, true, ['a', 'b', 'c']], String(move))
  }
  assert.deepEqual(ask({ exact: true, move: 'follow' }).hops, [['ab']])
})

for (const [name, talk] of Object.entries(NEWS_TALKS)) test(`${name}: published and read back, its steps say what the site wrote`, () => {
  const deck = played(talk)
  talk.viewpoints.forEach((said, k) => {
    assert.deepEqual([deck.steps[k].hide, deck.steps[k].own, deck.steps[k].lift], [said.hide, said.own, said.lift], `step ${k}`)
    assert.deepEqual(deck.steps[k].lit, said.nodeIds)
    // the words a step brings stay level on the screen, and no other note does
    assert.deepEqual(captionIds(deck.steps[k], slateParts(talk.slate).nodes).sort(), [...said.own].sort(), `the words of step ${k}`)
  })
  assert.equal(deck.steps.filter(liftedStep).length, 2)
})

// ── on the screen ──
const skip = browserSkip(missing)
const SHOTS = process.env.LIFT_SHOTS
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const plainRule = (steps) => steps.map((step) => (step.lift ? { ...step, lift: { ...step.lift, exact: undefined } } : step))
let harness = null
before(async () => {
  if (skip) return
  const talks = Object.fromEntries(Object.entries(NEWS_TALKS).map(([name, talk]) => { const deck = played(talk); return [name, { slate: talk.slate, deck, step: deck.steps.findIndex(liftedStep) }] }))
  const [[first, one]] = Object.entries(talks)
  talks.broken = { ...one, deck: { ...cameraDeck(copy(NEWS_TALKS[first].slate), plainRule(NEWS_TALKS[first].viewpoints)) } }
  // the same without a word about its heights, on a slate somebody gave a real size
  talks.scaled = { ...talks.broken, slate: { ...one.slate, options: { ...one.slate.options, space3d: { v: 1, unit: 'm', mmPerUnit: 5 } } } }
  harness = await openHarness({ talks })
}, { timeout: 180000 })
after(async () => { await harness?.close() })
const software = () => (/swiftshader|llvmpipe|software/i.test(harness.renderer) || !harness.renderer ? browserSkip(`this browser has no graphics chip (${harness.renderer || 'no WebGL2'})`) : false)

/** In the page: on each frame, how high and how low each note is drawn, as the shaders have it. */
const instruments = (tab) => tab.evaluate(() => {
  window.heights = () => {
    const { stage, content, scene } = window.view
    const { position, item } = scene.solid.geometry.attributes
    if (window.measured !== position) {
      window.measured = position
      window.tops = new Map()
      for (let i = 0; i < item.count; i++) { const n = item.getX(i); window.tops.set(n, Math.max(window.tops.get(n) ?? -Infinity, position.getZ(i))) }
    }
    const notes = {}
    content.entries.forEach((entry, n) => {
      if (!entry.part) return
      const now = stage.noteNow(entry.key)
      entry.part.noteIds.forEach((id) => { notes[id] = { foot: now.foot, tall: now.tall, high: (window.tops.get(n) ?? 0) * now.tall, seen: now.seen, hinge: stage.bodies.numbers(n)[0] } })
    })
    return notes
  }
  window.film = () => { const frames = []; let on = true; const each = () => { if (!on) return; if (window.view?.stage?.opened) frames.push(window.heights()); requestAnimationFrame(each) }; requestAnimationFrame(each); return () => { on = false; return frames } }
  // presses to a step and waits until it has set out and stands there in 3D (not ready yet, it settles first and rises then)
  window.toStep = async (k) => {
    let went = false
    void window.player.goTo(k)
    return window.until(() => { went ||= window.look().moving; return went && window.player.index() === k && window.player.lifted() && !window.look().flat && !window.look().moving && window.look().tilt > 5 })
  }
  // the corners of every note in the light, on the screen
  window.whole = (ids) => {
    const { stage, content, camera, screen } = window.view
    const cast = stage.cast, keep = new Set(ids)
    const { project } = stage.kit
    return stage.corners(cast, { rise: 1, spread: 0 }, keep).map((p) => project(camera, screen, p)).filter((p) => p.x < 0 || p.y < 0 || p.x > screen.width || p.y > screen.height).length
  }
})
/** What is wrong with some frames, as sentences: measures against what was drawn, and any note with a share of its height that others do not have. */
function faults(frames, measures) {
  const out = new Set()
  frames.forEach((notes) => {
    const talls = Object.values(notes).map(({ tall }) => tall)
    const [least, most] = [Math.min(...talls), Math.max(...talls)]
    if (most - least > 1e-6) out.add(`notes have ${least.toFixed(3)} to ${most.toFixed(3)} of their heights at once`)
    if (most < 0.05) return // flat: nothing to read yet
    for (const { id, value, units, from, at } of measures) {
      const note = notes[id]
      if (!note) { out.add(`${id} is not there`); continue }
      if (note.hinge) out.add(`${id} got up`)
      // half a unit is what the site rounds a height to
      if (value !== undefined && Math.abs(note.high / most - value * units) > 0.51) out.add(`${id} is ${(note.high / most).toFixed(1)} high for ${value} x ${units}`)
      // (things that lie on each other keep their painting order by a tenth of a unit each, gone once they stand)
      if (at !== undefined && Math.abs(note.foot - (from + at * units) * most) > 0.51) out.add(`${id} stands at ${(note.foot / most).toFixed(1)} for ${from} + ${at} x ${units}`)
    }
  })
  return [...out]
}
const half = (frames) => frames.filter((notes) => { const { tall } = Object.values(notes)[0]; return tall > 0.3 && tall < 0.7 }).length

for (const [name, talk] of Object.entries(NEWS_TALKS)) test(`${name}: what is drawn is the number, at rest and on every frame of the way`, { skip, timeout: 120000 }, async (t) => {
  if (software()) return t.skip(software())
  const tab = await harness.page()
  try {
    await reads(tab)
    await instruments(tab)
    const steps = played(talk).steps
    const first = steps.findIndex(liftedStep)
    await tab.evaluate((name) => window.play(name), name)
    const way = async (go, done) => tab.evaluate(async ({ go, done }) => { const stop = window.film(); void window.player.goTo(go); const there = await window[done](); return { there, frames: stop(), rest: window.heights() } }, { go, done })
    const up = await way(first, 'risen')
    assert.ok(up.there, 'it rises')
    if (SHOTS) writeFileSync(join(SHOTS, `${name}.png`), await tab.screenshot())
    const cut = await tab.evaluate((ids) => window.whole(ids), steps[first].nodeIds.filter((id) => !steps[first].own.includes(id)))
    const shaded = await tab.evaluate(() => window.view.scene.u.uShadow.value)
    const across = await tab.evaluate(async (go) => { const stop = window.film(); const there = await window.toStep(go); return { there, frames: stop(), rest: window.heights() } }, first + 1)
    assert.ok(across.there, 'and goes on to the next')
    const down = await way(first + 2, 'settled')
    assert.ok(down.there, 'and settles')
    t.diagnostic(`${talk.measures.length} measured notes, ${up.frames.length} frames up (${half(up.frames)} half way), ${across.frames.length} across, ${down.frames.length} down (${half(down.frames)} half way)`)
    assert.ok(half(up.frames) > 0 && half(down.frames) > 0, 'seen half way')
    assert.deepEqual(faults([up.rest, across.rest], talk.measures), [], 'at rest')
    assert.deepEqual(faults(up.frames, talk.measures), [], 'on the way up')
    assert.deepEqual(faults(across.frames, talk.measures), [], 'from one step in 3D to the next')
    assert.deepEqual(faults(down.frames, talk.measures), [], 'on the way down')
    // what a step holds back is not drawn, what the camera holds is whole, and a step without shadows has none
    for (const id of steps[first].hide) if (up.rest[id]) assert.equal(up.rest[id].seen, 0, `${id} is still to come`)
    assert.equal(cut, 0, 'no corner of a lit note is off the screen')
    if (steps[first].lift.shadow === false) assert.equal(shaded, 0); else assert.ok(shaded > 0.3)
    assert.deepEqual(harness.errors, [])
  } finally { await tab.context().close() }
})

test('a phone held upright has every lit note whole too, however tall', { skip, timeout: 120000 }, async (t) => {
  if (software()) return t.skip(software())
  const tab = await harness.page({ width: 390, height: 844 })
  try {
    await reads(tab)
    await instruments(tab)
    for (const [name, talk] of Object.entries(NEWS_TALKS)) {
      const steps = played(talk).steps
      await tab.evaluate((name) => window.play(name), name)
      for (const [k, step] of steps.entries()) if (liftedStep(step)) {
        const there = await tab.evaluate(async (k) => window.toStep(k), k)
        assert.ok(there, `${name}, step ${k}: it rises`)
        assert.equal(await tab.evaluate((ids) => window.whole(ids), step.nodeIds.filter((id) => !step.own.includes(id))), 0, `${name}, step ${k}`)
      }
    }
  } finally { await tab.context().close() }
})

test('the same check sees it when the rule is broken: played as any other talk, heights lie', { skip, timeout: 120000 }, async (t) => {
  if (software()) return t.skip(software())
  const tab = await harness.page()
  try {
    await reads(tab)
    await instruments(tab)
    const { step } = await tab.evaluate(() => window.play('broken'))
    const run = await tab.evaluate(async (go) => { void window.player.goTo(go); return { there: await window.risen(), rest: window.heights() } }, step)
    assert.ok(run.there)
    const found = faults([run.rest], Object.values(NEWS_TALKS)[0].measures)
    t.diagnostic(found.slice(0, 4).join('; '))
    assert.ok(found.length > 5)
  } finally { await tab.context().close() }
})

test('on a slate drawn to scale the heights are true ones with nobody saying so', { skip, timeout: 120000 }, async (t) => {
  if (software()) return t.skip(software())
  const tab = await harness.page()
  try {
    await reads(tab)
    await instruments(tab)
    const { step } = await tab.evaluate(() => window.play('scaled'))
    const run = await tab.evaluate(async (go) => { void window.player.goTo(go); return { there: await window.risen(), rest: window.heights() } }, step)
    assert.ok(run.there)
    assert.deepEqual(faults([run.rest], Object.values(NEWS_TALKS)[0].measures), [])
  } finally { await tab.context().close() }
})
