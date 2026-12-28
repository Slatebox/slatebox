// "Back to automatic" gives back what was there: the scene a talk came with (an author's own, a copy from the library), never
// another default; and a scene nobody touched is nobody's own. Run: node --import ./scripts/one-engine.mjs --test scripts/scene-given-back.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { asAuthors, cleanLift, patchedLift, sameLift, sceneWrites, setByHand, undoOf, withScenes } from '../web/app/imports/api/common/presentation-lift.mjs'
import { applyLift } from '../web/app/imports/ui/components/presentations/liftApply.mjs'
import { LIBRARY_TALKS } from '../web/app/imports/api/common/library-talks/index.mjs'
import { createRequire } from 'node:module'

const { applyPlanToJSON } = await import(createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('slateboxjs/operations'))
const AUTHORS = { move: 'rise', turn: 24, tilt: 52, look: 'dusk', light: { from: 200 } }
const step = (lift, k = 0) => ({ id: `s${k}`, layout: 'group', nodeIds: [`n${k}`], narrative: `Words ${k}`, box: { x: k * 300, y: 0, width: 200, height: 80 }, ...(lift && { lift }) })
const row = (...lifts) => ({ viewpoints: lifts.map(step) })
const slate = { options: {}, nodes: [] }
/** What an ask makes of the steps, by the same road a save takes. */
const after = (talk, ask) => { const done = applyLift({ ask, deck: { steps: talk.viewpoints }, slate }); return { say: done.say, refused: done.refused, talk: { ...talk, ...withScenes(talk, done.scenes) } } }
const liftAt = (talk, at) => talk.viewpoints[at].lift

test('an author\'s scene, turned and lit by hand: Back to automatic is the author\'s again, and says so', () => {
  let talk = row(null, AUTHORS)
  assert.equal(setByHand(liftAt(talk, 1)), false)
  for (const ask of [{ want: 'scene', step: 1, set: { turn: -60, tilt: 20 } }, { want: 'scene', step: 1, set: { look: 'night' }, unset: ['light'] }, { want: 'scene', step: 1, set: { space: { name: 'stars' } } }]) talk = after(talk, ask).talk
  assert.equal(setByHand(liftAt(talk, 1)), true)
  assert.deepEqual(liftAt(talk, 1).auto, AUTHORS, 'as it was before the first hand on it')
  const back = after(talk, { want: 'auto', step: 1 })
  assert.equal(back.say, 'Step 1 is automatic again.')
  assert.deepEqual(liftAt(back.talk, 1), { ...AUTHORS, chosen: '3d' })
  assert.equal(after(back.talk, { want: 'auto', step: 1 }).say, 'Step 1 is automatic already.')
  assert.deepEqual(liftAt(after(row(null, AUTHORS), { want: 'auto', step: 1 }).talk, 1), AUTHORS, 'one nobody touched stays')
  // and for the whole talk: each its own, and a step its author left flat stays flat
  const all = after(talk, { want: 'auto' })
  assert.deepEqual(all.talk.viewpoints.map(({ lift }) => lift), [undefined, { ...AUTHORS, chosen: '3d' }])
  assert.equal(all.say, 'All scenes are automatic again.')
  assert.equal(after(all.talk, { want: 'auto' }).say, 'All scenes are automatic already.')
})

test('a scene a plan made is planned again, and nothing is kept beside it', () => {
  const talk = after(row(null, { move: 'follow' }), { want: 'scene', step: 1, set: { turn: 40 } }).talk
  assert.deepEqual(liftAt(talk, 1), { move: 'follow', turn: 40, set: true })
})

test('a copy from the library: an author who set a scene by hand has made the copier\'s automatic one', () => {
  const published = row(null, { ...AUTHORS, set: true, chosen: '3d' }, { set: true, turn: 5, off: true, chosen: '2d' }, { move: 'rise' })
  const copy = asAuthors({ ...published, deck: { version: 5, steps: published.viewpoints }, direction: { steps: published.viewpoints } })
  for (const steps of [copy.viewpoints, copy.deck.steps, copy.direction.steps]) {
    assert.deepEqual(steps.map(({ lift }) => setByHand(lift)), [false, false, false, false])
    assert.ok(steps.every((one, k) => sameLift(one, published.viewpoints[k])), 'it plays as it was published')
    assert.equal(cleanLift(steps[1].lift).set, true, 'and planning the talk again leaves it alone')
    assert.deepEqual(steps[3].lift, { move: 'rise' })
  }
  const turned = after({ viewpoints: copy.viewpoints }, { want: 'scene', step: 1, by: { turn: 15 } }).talk
  assert.equal(setByHand(liftAt(turned, 1)), true)
  const back = after(turned, { want: 'auto', step: 1 }).talk
  assert.ok(sameLift(back.viewpoints[1], published.viewpoints[1]))
  assert.equal(setByHand(liftAt(back, 1)), false)
  assert.match(readFileSync(new URL('../web/app/server/actions/mount.js', import.meta.url), 'utf8'), /structuredClone\(presentation\.libraryCopy \? asAuthors\(presentation\) : presentation\)/)
})

test('every scene of the library\'s own talks comes back as its author has it', () => {
  for (const talk of LIBRARY_TALKS) {
    const { deck, slate: drawn } = talk.build(applyPlanToJSON), kept = { viewpoints: deck.steps }
    deck.steps.forEach((one, at) => {
      if (!one.lift || !(one.lift.look || one.lift.turn !== undefined || one.lift.light)) return
      const ask = (now, what) => ({ ...now, ...withScenes(now, applyLift({ ask: what, deck: { ...deck, steps: now.viewpoints }, slate: drawn }).scenes) })
      const back = ask(ask(kept, { want: 'scene', step: at, set: { turn: 77, tilt: 30 } }), { want: 'auto', step: at })
      assert.ok(sameLift(back.viewpoints[at], one), `${talk.slug} ${one.id}`)
    })
  }
})

test('undo of the first hand on it leaves nothing behind; a field somebody else set since stays, with what was there', () => {
  const change = { step: 0, set: { turn: 60 } }, lift = patchedLift(AUTHORS, change), undo = undoOf(AUTHORS, change)
  assert.deepEqual(patchedLift(lift, undo), cleanLift(AUTHORS))
  const theirs = patchedLift(lift, { step: 0, set: { near: 1.4 } })
  const left = patchedLift(theirs, undo)
  assert.deepEqual([left.turn, left.near, left.set, left.auto], [24, 1.4, true, AUTHORS])
  // field by field in the kept row, as the server writes it
  const writes = sceneWrites({ viewpoints: [step(AUTHORS)] }, [change])
  assert.deepEqual(writes.set, { 'viewpoints.0.lift.turn': 60, 'viewpoints.0.lift.set': true, 'viewpoints.0.lift.auto': AUTHORS })
})

test('what is kept there is made safe like the rest, and only beside a scene set by hand', () => {
  assert.equal(cleanLift({ turn: 1, auto: { turn: 2 } }).auto, undefined)
  assert.deepEqual(cleanLift({ set: true, auto: { turn: 999, off: true, chosen: '2d', evil: 1, auto: { set: true, auto: {} } } }), { set: true, auto: { turn: -81 } })
  for (const auto of ['x', [], 5, null]) assert.equal('auto' in cleanLift({ set: true, auto }), false)
})

test('the wand of a library copy is lit once its slate is changed, and not before', async () => {
  const { deckBehindSlate } = await import('../web/app/imports/ui/components/presentations/presentationPlan.mjs')
  const { catalogDeckContent } = await import('../web/app/server/library/catalog-decks.mjs')
  for (const talk of LIBRARY_TALKS) {
    const { deck } = catalogDeckContent(talk, applyPlanToJSON), copy = { ...deck, libraryCopy: true }
    // as a browser measures it: a line of words a little longer, another corner, spaces of its own
    const measured = structuredClone(typeof deck.presentationData === 'string' ? JSON.parse(deck.presentationData) : deck.presentationData)
    const all = [], visit = (nodes) => nodes.forEach((node) => { all.push(node); visit(node.childrenNodes || []) }); visit(measured.nodes)
    all.forEach((node, k) => { const { bbox } = node.metrics; bbox.x += 500 + (k % 3); bbox.y += 200; bbox.width += k % 9; if (node.description) node.description = ` ${node.description}\n` })
    assert.equal(deckBehindSlate(copy, measured), false, `${talk.slug}: as it was published`)
    const said = structuredClone(measured), at = []; const find = (nodes) => nodes.forEach((node) => { at.push(node); find(node.childrenNodes || []) }); find(said.nodes)
    at.find((node) => node.description).description = 'Something else'
    assert.equal(deckBehindSlate(copy, said), true, `${talk.slug}: a note says something else`)
    const more = structuredClone(measured); more.nodes.push({ nodeId: 'new', description: 'New', metrics: { bbox: { x: 0, y: 0, width: 100, height: 50 } }, childrenNodes: [] })
    assert.equal(deckBehindSlate(copy, more), true, `${talk.slug}: a note was added`)
  }
})

test('a library copy keeps its scenes in the deck alone: the first hand on one writes the whole of it everywhere', async () => {
  const { catalogDeckContent } = await import('../web/app/server/library/catalog-decks.mjs')
  const talk = LIBRARY_TALKS.find(({ slug }) => slug === 'eight-blocks-by-the-water'), { deck: row } = catalogDeckContent(talk, applyPlanToJSON)
  const at = row.deck.steps.findIndex(({ lift }) => lift?.look), was = cleanLift(row.deck.steps[at].lift)
  assert.equal(row.viewpoints[at].lift, undefined)
  const change = { step: at, notes: undefined, set: { turn: 77 } }, { set, where } = sceneWrites(row, [change])
  assert.deepEqual(set[`viewpoints.${at}.lift`], { ...was, turn: 77, set: true, auto: was })
  assert.equal(where[`viewpoints.${at}.lift`], null)
  assert.deepEqual([set[`deck.steps.${at}.lift.turn`], set[`deck.steps.${at}.lift.auto`]], [77, was])
})
