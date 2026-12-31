// A step shown in 3D (`lift`, presentation-lift.mjs) on every road a presentation travels: planned, composed, restyled,
// worn on a slate, saved by a browser, played, followed live, recorded over, published. Each road rebuilds a deck's steps
// field by field, so each has to carry the key, and each cleans it. A deck without one gains nothing.
import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanLift, heldDeck, liftField, liftedStep, liftedSteps, linesAway, patchedLift, sameLift, stepFields, stepGivenOut, turnLifts, withLifts } from '../web/app/imports/api/common/presentation-lift.mjs'
import { composeDeck, normalizeDirection, remixDirection } from '../web/app/imports/ui/components/presentations/presentationCompose.mjs'
import { cameraDeck, playableDeck, revertedPresentation, wearStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { normalizePresentationPlan } from '../web/app/imports/ui/components/presentations/presentationPlan.mjs'
import { repeatsStep } from '../web/app/imports/ui/components/presentations/presentationCamera.mjs'
import { reconcileViewpoints } from '../web/app/imports/ui/components/presentations/buildFallbackPresentation.mjs'
import { PLAYER_SLATE_FIELDS, playerSlateCopy, sanitizeBakedDeck, sanitizeDirectionShape, styleChange, wearDeckOnSlate } from '../web/app/server/methods/presentationDeck.mjs'
import { readDeck } from '../web/app/server/methods/live-presentation.mjs'
import { snapshotDeck } from '../web/app/server/library/snapshot.mjs'
import { cameraMoveOf } from '../web/app/imports/api/common/presentation-quality.mjs'
import { liveDeckFrom } from '../web/app/server/actions/presentations-live.mjs'
import { libraryPlayRow } from '../web/app/imports/ui/components/presentations/libraryPlay.mjs'
import { readFileSync } from 'node:fs'

// Every field a lift has, and a different one on each step, so a mixed-up step shows.
const FULL = {
  move: 'layers', look: 'night', turn: -147.5, tilt: 141.25, lens: 0.62, spread: 0.8, near: 1.75, x: -0.4, y: 0.25,
  light: { from: 215, high: 31.5, strength: 1.4, warmth: -0.35 }, space: { gradient: { type: 'linear', colors: ['#0b1220', '#334155'], angle: 90 } },
  glide: { ms: 2600, feel: 'swoop' }, exact: true, shadow: false, calm: true, set: true,
}
const OTHER = { move: 'hold', space: { name: 'stars' }, glide: { cut: true }, exact: 'deck', off: true }
const HOSTILE = { move: 'a move that is far too long and Has Capitals', turn: 1e9, tilt: NaN, lens: '0.5', spread: -Infinity, look: 7, near: '2', x: NaN, light: { from: 'left', high: null }, space: { name: 'stars', color: '#000000' }, glide: { feel: 9 }, exact: 'yes', shadow: 0, calm: 'yes', off: 1, set: 'true', frame: { x: 1 }, height: 9 }

const note = (id, text, x, y, w = 160, h = 80, parent = null) => ({
  options: { id, text, xPos: x, yPos: y, width: w, height: h, shape: 'rectangle', backgroundColor: '#dbeafe', foregroundColor: '#111111', fontSize: 16, solidKind: 'part', solidThickness: 12, solidDepth: 4, solidBase: 2 },
  relationships: { associations: parent ? [{ id: `r${id}`, parentId: parent, childId: id }] : [] },
})
const slate = () => ({
  options: { name: 'System', space3d: { v: 1, mmPerUnit: 0.5, unit: 'mm', thickness: 12, secret: { a: 1 } }, containerStyle: { backgroundColor: '#ffffff' } },
  nodes: [note('a', 'Checkout', 0, 0, 200, 100), note('b', 'Payments', 400, 0, 160, 80, 'a'), note('c', 'Orders', 400, 200, 160, 80, 'a'), note('d', 'Email', 700, 0, 160, 80, 'b'), note('e', 'Ledger', 700, 200, 160, 80, 'c')],
})
const kids = (doc, id) => doc.nodes.filter((n) => n.relationships.associations.some((r) => r.parentId === id)).map((n) => laid(doc, n))
const laid = (doc, n) => ({ nodeId: n.options.id, description: n.options.text, metrics: { bbox: { x: n.options.xPos, y: n.options.yPos, width: n.options.width, height: n.options.height }, rotation: 0 }, childrenNodes: kids(doc, n.options.id) })
const layout = () => { const doc = slate(); return { nodes: [laid(doc, doc.nodes[0])] } }
const ALL = ['a', 'b', 'c', 'd', 'e']
const points = () => [
  { nodeIds: ALL, narrative: 'Everything', duration: 3000 },
  { nodeIds: ['a', 'b'], narrative: 'Money comes in', duration: 3000, lift: { ...FULL } },
  { nodeIds: ['c', 'e'], narrative: 'Orders are kept', duration: 3000, lift: { ...OTHER } },
  { nodeIds: ['d'], narrative: 'People are told', duration: 3000, lift: {} },
]
const direction = () => ({ style: { id: 'calm' }, title: 'System', closing: 'Thank you', steps: [
  { layout: 'overview', nodeIds: ALL, caption: 'Everything' },
  { layout: 'group', nodeIds: ['a', 'b'], caption: 'Money comes in here', lift: { ...FULL } },
  { layout: 'dive', nodeIds: ['c', 'e'], caption: 'Orders are kept safe', lift: { ...OTHER } },
  { layout: 'focus', nodeIds: ['d'], detailLine: 'People are told at once', lift: {} },
] })
const liftOf = (steps, ids) => steps.filter((s) => !s.deep && s.layout !== 'finale' && [...s.nodeIds].sort().join() === [...ids].sort().join()).map((s) => s.lift)
const carries = (steps, road) => {
  assert.deepEqual(liftOf(steps, ['a', 'b']), [FULL], `${road}: every field of a lift`)
  assert.deepEqual(liftOf(steps, ['c', 'e']), [OTHER], `${road}: a lift that is off is kept`)
  assert.deepEqual(liftOf(steps, ['d']), [{}], `${road}: an empty lift is a lift`)
  assert.equal(steps.filter((s) => 'lift' in s).length, 3, `${road}: no other step gains one`)
}
const flatten = (value) => JSON.parse(JSON.stringify(value, (key, v) => (key === 'lift' ? undefined : v)))

test('the lines of a hidden note go with it in a talk with a step in 3D, and stay as they were in every other', () => {
  const flat = { steps: [{ hide: ['a'] }, {}] }, deep = { steps: [{ hide: ['a'] }, { lift: {} }] }
  assert.deepEqual([linesAway(flat, flat.steps[0]), linesAway(deep, deep.steps[0]), linesAway(deep, deep.steps[1]), linesAway(deep, undefined)], [[], ['a'], [], []])
})

test('a lift is cleaned: known keys, numbers in range, names a later release may know are kept', () => {
  assert.deepEqual(cleanLift(FULL), FULL)
  assert.deepEqual(cleanLift({}), {})
  for (const none of [null, undefined, true, 3, 'rise', [], [1]]) assert.equal(cleanLift(none), null, String(none))
  assert.deepEqual(cleanLift(HOSTILE), { turn: -80, spread: 0 })
  assert.deepEqual(cleanLift({ turn: -90, tilt: 1e9, lens: 3, spread: 0.12345, near: 9, x: -4, y: 4 }), { turn: -90, tilt: 180, lens: 1, spread: 0.12, near: 2.5, x: -1, y: 1 })
  for (const [turn, kept] of [[190, -170], [-180, 180], [180, 180], [540, 180], [-190, 170], [360, 0], [-0.004, 0]]) assert.equal(cleanLift({ turn }).turn, kept, `${turn} the short way round`)
  assert.deepEqual(cleanLift({ light: { from: -90, high: 5, strength: 7, warmth: -3, color: '#fff' } }), { light: { from: 270, high: 25, strength: 2, warmth: -1 } })
  assert.deepEqual(cleanLift({ light: { warmth: 0.4 } }), { light: { warmth: 0.4 } }, 'only what was touched')
  for (const space of [{ name: 'stars' }, { name: 'aurora' }, { color: '#0b1220' }]) assert.deepEqual(cleanLift({ space }), { space })
  for (const space of [{}, { url: 'https://example.com/a.png' }, { name: 'https://example.com' }, { color: 'url(https://example.com/a.png)' }, { color: 'red' }, { gradient: { type: 'linear', colors: ['url(#a)', 'x'] } }, { name: 'stars', color: '#0b1220' }, 'stars', []]) {
    assert.deepEqual(cleanLift({ space }), {}, JSON.stringify(space))
  }
  assert.deepEqual(cleanLift({ glide: { ms: 1, feel: 'smooth', url: 'x' } }), { glide: { ms: 300, feel: 'smooth' } })
  assert.deepEqual(cleanLift({ glide: { cut: true, ms: 900 } }), { glide: { cut: true } })
  assert.deepEqual(cleanLift({ glide: {}, light: {} }), {})
  assert.deepEqual(cleanLift({ move: 'fly-by', look: 'aurora' }), { move: 'fly-by', look: 'aurora' }, 'a server a release behind does not erase a newer name')
  for (const no of [false, 1, 'step', null]) assert.deepEqual(cleanLift({ exact: no }), {}, `exact: ${no}`)
  for (const no of [true, 0, null, 'none']) assert.deepEqual(cleanLift({ shadow: no }), {}, `shadow: ${no}`)
  const sent = JSON.parse('{"__proto__":{"move":"hold","off":true},"tilt":20}')
  const kept = cleanLift(sent)
  assert.deepEqual(kept, { tilt: 20 })
  assert.equal(kept.off, undefined)
  assert.equal(Object.getPrototypeOf(kept), Object.prototype)
  assert.deepEqual(cleanLift(Object.create({ move: 'hold' })), {}, 'nothing inherited is read')
  assert.deepEqual(liftField({ lift: null }), {})
  assert.deepEqual(liftField({}), {})
})

test('which steps play in 3D, and whether two play the same', () => {
  assert.equal(liftedStep({ lift: { off: true } }), null)
  assert.deepEqual(liftedStep({ lift: {} }), {})
  assert.deepEqual(liftedSteps(points()), [1, 3])
  assert.equal(sameLift({}, { lift: { off: true } }), true)
  assert.equal(sameLift({}, { lift: {} }), false)
  assert.equal(sameLift({ lift: { tilt: 20 } }, { lift: { tilt: 21 } }), false)
  for (const change of [{ near: 1.2 }, { light: { warmth: 0.1 } }, { space: { name: 'paper' } }, { glide: { cut: true } }]) assert.equal(sameLift({ lift: {} }, { lift: change }), false, JSON.stringify(change))
  assert.equal(sameLift({ lift: { tilt: 20 } }, { lift: { tilt: 20, set: true } }), true, 'who set it is not seen')
  assert.equal(sameLift({ lift: { exact: true } }, { lift: {} }), false)
  assert.equal(sameLift({ lift: { shadow: false } }, { lift: {} }), false)
  assert.deepEqual(patchedLift({ exact: true, shadow: false }, { unset: ['shadow'] }), { exact: true, set: true, auto: { exact: true, shadow: false } }, 'a scene set by hand keeps the heights, and can have its shadow back')
})

test('planned, composed and restyled', () => {
  carries(normalizePresentationPlan({ viewpoints: points() }, layout()).viewpoints, 'normalizePresentationPlan')
  const normal = normalizeDirection(direction(), layout(), {})
  carries(normal.steps, 'normalizeDirection')
  carries(composeDeck(layout(), normal, { style: 'calm' }).steps, 'composeDeck')
  // the notes stay in their steps in every style; a style may set a step another way, so it is found by its notes
  for (const style of ['stage', 'neon', 'blueprint']) carries(remixDirection(normal, layout(), style, {}).steps, `remixDirection to ${style}`)
  const change = styleChange({ direction: normal, presentationData: layout() }, { id: 'stage' })
  carries(change.direction.steps, 'styleChange direction')
  carries(change.viewpoints, 'styleChange viewpoints')
})

test('worn on a slate, saved, and saved again', () => {
  const worn = wearStyle(JSON.stringify(slate()), 'stage', { direction: direction() })
  carries(worn.direction.steps, 'wearStyle direction')
  carries(worn.deck.steps, 'wearStyle deck')
  const saved = sanitizeBakedDeck(JSON.parse(JSON.stringify(worn.deck)))
  carries(saved.steps, 'sanitizeBakedDeck')
  carries(sanitizeDirectionShape(JSON.parse(JSON.stringify(worn.direction))).steps, 'sanitizeDirectionShape')
  const agents = wearDeckOnSlate(slate(), { direction: direction(), name: 'System' }, { id: 'neon' })
  carries(agents.change.viewpoints, 'wearDeckOnSlate viewpoints')
  carries(agents.change.deck.steps, 'wearDeckOnSlate deck')
  const back = revertedPresentation(slate(), null, points())
  carries(back.deck.steps, 'revertedPresentation')
  carries(playableDeck({ deck: saved, slateJSON: slate() }).steps, 'playableDeck of a worn deck')
})

test('a style worn from a page that is behind: a scene set elsewhere stays, and one taken away there stays away', () => {
  const page = sanitizeBakedDeck(JSON.parse(JSON.stringify(wearStyle(JSON.stringify(slate()), 'stage', { direction: direction() }).deck)))
  const here = page.steps.findIndex(({ lift }) => lift), other = page.steps.findIndex((_step, k) => k !== here)
  const scene = { move: 'rise', turn: -32, tilt: 42, set: true }
  const row = { viewpoints: [], deck: { steps: page.steps.map(({ nodeIds, narrative }, k) => ({ nodeIds, narrative, ...(k === other && { lift: scene }) })) } }
  const { deck: kept } = heldDeck(row, page)
  assert.deepEqual(kept.steps[other].lift, scene)
  assert.equal(kept.steps[here].lift, undefined)
  assert.deepEqual({ ...kept, steps: kept.steps.map(({ lift: _lift, ...step }) => step) }, { ...page, steps: page.steps.map(({ lift: _lift, ...step }) => step) }, 'all else is as the page sent it')
  assert.deepEqual(heldDeck({ viewpoints: [] }, page).deck, page, 'a row with no such steps changes nothing')
  assert.match(readFileSync(new URL('../web/app/server/methods/presentations.js', import.meta.url), 'utf8'), /sent \? heldDeck\(existingPresentation, sent, sanitizeDirectionShape\(direction\)\)/)
})

test('the server\'s two places that rebuild viewpoints from a deck keep it', () => {
  // server/methods/presentations.js runs only inside Meteor: its two maps are read, and each spreads the cleaned lift
  const source = readFileSync(new URL('../web/app/server/methods/presentations.js', import.meta.url), 'utf8')
  const deck = readFileSync(new URL('../web/app/server/methods/presentationDeck.mjs', import.meta.url), 'utf8')
  assert.match(deck, /const fieldsOf = stepFields\(back\.deck\.steps\)[^]{0,400}viewpoints: back\.deck\.steps\.map\(\(step\) => \(\{ nodeIds: step\.nodeIds, narrative: step\.narrative, duration: step\.duration, \.\.\.fieldsOf\(step\) \}\)\)/)
  assert.match(source, /viewpoints: worn\.steps\.map\(\(step\) => \(\{ nodeIds: step\.nodeIds, narrative: step\.narrative, duration: step\.duration, \.\.\.liftField\(step\) \}\)\)/)
  assert.doesNotMatch(source, /steps\.map\(\(\{ nodeIds, narrative, duration \}\)/)
  // and the presenter's own list, sent when it presents to everyone
  const page = readFileSync(new URL('../web/app/imports/ui/components/PresentSlate.jsx', import.meta.url), 'utf8')
  assert.match(page, /const fieldsOf = stepFields\(viewpoints\)[^]{0,300}live\?\.onDeck\(\{ name, viewpoints: viewpoints\.map\(\(step\) => stepGivenOut\(\{ nodeIds: step\.nodeIds, narrative: step\.narrative, duration: step\.duration, \.\.\.fieldsOf\(step\) \}\)\)/)
  assert.deepEqual(stepGivenOut({ sid: 's1', nodeIds: ['a'], lift: { turn: 20, off: true, set: true, chosen: '2d' } }), { nodeIds: ['a'], lift: { turn: 20, off: true } })
})

test('played, followed live, recorded over, and kept in the library', () => {
  carries(cameraDeck(slate(), points()).steps, 'cameraDeck')
  const live = readDeck(JSON.parse(JSON.stringify({ name: 'System', viewpoints: points(), style: { id: 'calm' }, direction: direction() })))
  carries(live.viewpoints, 'readDeck (followers and walkthroughs)')
  carries(live.direction.steps, 'readDeck direction')
  carries(playableDeck({ viewpoints: live.viewpoints, slateJSON: slate() }).steps, 'a follower\'s deck')
  carries(reconcileViewpoints(live.viewpoints, layout(), [], { keep: true }), 'reconcileViewpoints')
  const copy = snapshotDeck({ viewpoints: points(), direction: direction(), deck: cameraDeck(slate(), points()) })
  if (copy?.viewpoints) carries(copy.viewpoints, 'a library snapshot')
})

test('two steps on the same notes, one flat and one in 3D, are two steps', () => {
  const [flat] = cameraDeck(slate(), [{ nodeIds: ['a', 'b'], narrative: 'Here' }]).steps
  const screen = { w: 1440, h: 810 }
  assert.equal(repeatsStep(flat, { ...flat }, screen), true)
  assert.equal(repeatsStep(flat, { ...flat, lift: {} }, screen), false)
  assert.equal(repeatsStep({ ...flat, lift: { turn: 5 } }, { ...flat, lift: { turn: 6 } }, screen), false)
  assert.equal(repeatsStep({ ...flat, lift: { off: true } }, flat, screen), true, 'a lift that is off shows what a flat step shows')
  assert.equal(cameraMoveOf(flat, { ...flat, lift: {} }, 1), 'lift')
  assert.equal(cameraMoveOf(flat, { ...flat, lift: { off: true } }, 1), 'hold')
})

test('what is not a lift comes back clean on every road that saves', () => {
  const bad = (steps) => steps.map((step, k) => ({ ...step, lift: [HOSTILE, null, 'rise', JSON.parse('{"__proto__":{"off":true}}')][k % 4] }))
  const want = (steps, road) => steps.forEach((step, k) => {
    const lift = [{ turn: -80, spread: 0 }, undefined, undefined, {}][k % 4]
    assert.deepEqual(step.lift, lift, `${road}, step ${k}`)
    assert.equal(Object.hasOwn(step, 'lift'), lift !== undefined, `${road}, step ${k}`)
  })
  const deck = cameraDeck(slate(), points())
  want(sanitizeBakedDeck({ ...deck, steps: bad(deck.steps) }).steps, 'sanitizeBakedDeck')
  want(sanitizeDirectionShape({ steps: bad(direction().steps) }).steps, 'sanitizeDirectionShape')
  want(readDeck({ viewpoints: bad(points()) }).viewpoints, 'readDeck')
  want(cameraDeck(slate(), bad(points())).steps, 'cameraDeck')
})

test('a deck without a lift is what it was, byte for byte', () => {
  const plain = flatten(points())
  const roads = {
    cameraDeck: (p) => cameraDeck(slate(), p),
    readDeck: (p) => readDeck({ viewpoints: p }),
    plan: (p) => normalizePresentationPlan({ viewpoints: p }, layout()),
    compose: (p) => composeDeck(layout(), normalizeDirection({ ...direction(), steps: flatten(direction().steps) }, layout(), {}), { style: 'calm' }).steps.length + p.length,
  }
  for (const [name, road] of Object.entries(roads)) {
    const text = JSON.stringify(road(plain))
    assert.doesNotMatch(text, /lift/, name)
    if (name !== 'compose') assert.deepEqual(flatten(road(points())), JSON.parse(text), `${name}: a lift changes nothing else`)
  }
})

test('a public copy keeps what a 3D step is built from, and nothing else new', () => {
  const copy = JSON.parse(playerSlateCopy(slate()))
  assert.deepEqual(copy.options.space3d, { v: 1, mmPerUnit: 0.5, unit: 'mm', thickness: 12 })
  const { solidKind, solidThickness, solidDepth, solidBase } = copy.nodes[0].options
  assert.deepEqual({ solidKind, solidThickness, solidDepth, solidBase }, { solidKind: 'part', solidThickness: 12, solidDepth: 4, solidBase: 2 })
  const bare = slate()
  delete bare.options.space3d
  bare.nodes.forEach((n) => ['solidKind', 'solidThickness', 'solidDepth', 'solidBase'].forEach((key) => delete n.options[key]))
  assert.doesNotMatch(playerSlateCopy(bare), /solid|space3d/)
  // the publish road loads the real size from the slate
  const source = readFileSync(new URL('../web/app/server/methods/presentations.js', import.meta.url), 'utf8')
  assert.equal(PLAYER_SLATE_FIELDS['options.space3d'], 1)
  assert.match(source, /Slates\.findOneAsync\(\{ shareId: slateShareId \}, \{ fields: \{ \.\.\.HIDING_FIELDS, \.\.\.PLAYER_SLATE_FIELDS, shareId: 1, userId: 1, orgId: 1 \} \}\)/)
})

test('lifts are set, turned off and on, and given a light in all the forms a row holds', () => {
  const made = styleChange({ direction: flatten(direction()), presentationData: layout() }, { id: 'calm' })
  const row = { viewpoints: made.viewpoints, direction: made.direction }
  const at = row.viewpoints.findIndex((s) => s.nodeIds.join() === 'a,b')
  const set = withLifts(row, [{ step: at, lift: { move: 'follow' } }])
  assert.deepEqual(liftedSteps(set.viewpoints), [at])
  assert.deepEqual(liftOf(set.direction.steps, ['a', 'b']), [{ move: 'follow' }], 'the direction\'s own step, though the deck has a title before it')
  assert.equal(set.direction.steps.filter((s) => s.lift).length, 1)
  assert.equal(set.deck, undefined, 'no form is invented')
  assert.deepEqual(liftOf(composeDeck(layout(), set.direction, { style: 'calm' }).steps, ['a', 'b']), [{ move: 'follow' }], 'composed again, the same step')

  const off = withLifts({ ...row, ...set }, turnLifts(set.viewpoints, false))
  assert.deepEqual(off.viewpoints[at].lift, { move: 'follow', off: true })
  assert.deepEqual(liftedSteps(off.viewpoints), [])
  const on = withLifts({ ...row, ...off }, turnLifts(off.viewpoints, true))
  assert.deepEqual(on, set, 'off and on again is what it was')
  assert.deepEqual(turnLifts(on.viewpoints, true), [], 'nothing to change')

  const worn = wearDeckOnSlate(slate(), { direction: flatten(direction()), name: 'System' }, { id: 'stage' }).change
  const k = worn.deck.steps.findIndex((s) => s.nodeIds.join() === 'a,b')
  const all = withLifts(worn, [{ step: k, lift: {} }, { step: 999, lift: {} }, { step: -1, lift: {} }, { step: 'x' }])
  assert.deepEqual([all.deck.steps, all.viewpoints].map(liftedSteps), [[k], [k]])
  assert.deepEqual(liftOf(all.direction.steps, ['a', 'b']), [{}])
  const gone = withLifts(all, [{ step: k, lift: null }])
  assert.doesNotMatch(JSON.stringify(gone), /"lift"/)
})

test('fields other roads drop today are not this key\'s doing (listed, not fixed here)', () => {
  const deck = cameraDeck(slate(), [{ nodeIds: ['a'], camera: { fitFrame: true } }])
  assert.equal(deck.steps[0].camera.fitFrame, true)
  assert.equal(sanitizeBakedDeck(deck).steps[0].camera.fitFrame, undefined, 'camera.fitFrame')
  const shaped = sanitizeDirectionShape({ pushIns: true, steps: [{ nodeIds: ['a'], detailLine: 'x', alternates: [{ id: 'b' }] }] })
  assert.deepEqual([shaped.pushIns, shaped.steps[0].detailLine, shaped.steps[0].alternates], [undefined, undefined, undefined])
})

// What a news talk says of its notes on a step: which it brings, which are out of sight until later, which it lights.
const LISTS = { own: ['d'], hide: ['e'], lit: ['a', 'b'] }
const listing = () => points().map((step, k) => (k === 1 ? { ...step, ...LISTS } : k === 0 ? { ...step, nodeIds: ['a', 'b', 'c', 'd'], hide: ['e'] } : step))
const lists = ({ own, hide, lit }) => ({ own, hide, lit })

test('the notes a step brings, hides and lights travel with a deck in 3D: saved, published, followed, played', () => {
  const told = (steps, road) => {
    assert.deepEqual(lists(steps.find((s) => s.lift?.move === 'layers')), LISTS, road)
    assert.deepEqual(steps[0].hide, ['e'], `${road}: on its flat steps too`)
  }
  told(cameraDeck(slate(), listing()).steps, 'cameraDeck')
  const live = readDeck(JSON.parse(JSON.stringify({ name: 'System', viewpoints: listing() })))
  told(live.viewpoints, 'readDeck')
  told(playableDeck({ viewpoints: live.viewpoints, slateJSON: slate() }).steps, 'a follower\'s deck')
  told(liveDeckFrom({ viewpoints: listing() }).viewpoints, 'an agent leads')
  told(reconcileViewpoints(listing(), layout(), [], { keep: true }), 'reconcileViewpoints')
  told(sanitizeBakedDeck(JSON.parse(JSON.stringify(cameraDeck(slate(), listing())))).steps, 'saved')
  told(normalizePresentationPlan({ viewpoints: [{ nodeIds: ALL, hide: ['e'], lift: {} }, ...listing().slice(1)] }, layout()).viewpoints, 'normalizePresentationPlan')
  told(revertedPresentation(slate(), null, listing()).deck.steps, 'revertedPresentation')
  told(libraryPlayRow({ deck: { viewpoints: listing(), slateJSON: JSON.stringify(slate()) }, slate: slate() }).deck.steps, 'the library plays it')
  const copy = snapshotDeck({ viewpoints: listing(), presentationData: layout() })
  told(copy.viewpoints, 'a library snapshot')
  // played twice is played the same, and only notes that are on the slate are named
  const once = cameraDeck(slate(), listing())
  assert.deepEqual(cameraDeck(slate(), once.steps).steps.map(lists), once.steps.map(lists))
  assert.deepEqual(lists(cameraDeck(slate(), [{ ...listing()[1], own: ['gone', 'd'], hide: ['gone'], lit: ['gone'] }]).steps[0]), { own: ['d'], hide: [], lit: ['a', 'b'] })
})

test('in a deck without a lift nobody listens to those lists, as ever', () => {
  const old = flatten(listing())
  const bare = old.map(({ own: _own, hide: _hide, lit: _lit, ...step }) => step)
  assert.deepEqual(cameraDeck(slate(), old), cameraDeck(slate(), bare))
  assert.deepEqual(readDeck({ viewpoints: old }), readDeck({ viewpoints: bare }))
  assert.deepEqual(liveDeckFrom({ viewpoints: old }), liveDeckFrom({ viewpoints: bare }))
  assert.deepEqual(normalizePresentationPlan({ viewpoints: old }, layout()), normalizePresentationPlan({ viewpoints: bare }, layout()))
})

test('those lists are lists of ids, and no longer than a deck may be', () => {
  const fields = stepFields([{ lift: {}, own: ['a', 'a', 7, null, { id: 'b' }, 'x'.repeat(200)], hide: 'e', lit: [] }])
  assert.deepEqual(fields({ lift: {}, own: ['a', 'a', 7, null, { id: 'b' }, 'x'.repeat(200)], hide: 'e', lit: [] }), { own: ['a', '7'], lift: {} })
  const many = Array.from({ length: 3000 }, (_, i) => `n${i}`)
  assert.equal(readDeck({ viewpoints: [1, 2, 3].map(() => ({ nodeIds: ['a'], lift: {}, hide: many })) }), null)
})
