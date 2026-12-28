// The presentation quality bar for agent-made decks (presentation-quality.mjs; owner rule: presentations must be
// striking, never a plain diagram with a caption under it). The checklist over the built-in catalog decks (the
// showcase decks and all thirteen catalog decks pass; a deck that misses an item is recomposed, never passed by
// loosening a check), plain walkthrough plans that must get coaching, the one automatic recompose, Keep and Discard in Ask
// Slatebox's present card, and the checklist every MCP and exec presentation result carries.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import {
  QUALITY_BAR, applyCoaching, autoFixDirection, cameraMoveOf, checklistOf, coachingWords, failingItems, presentationQuality, stepWords,
} from '../web/app/imports/api/common/presentation-quality.mjs'
import { CATALOG_DECKS } from '../web/app/imports/api/common/library-decks/index.mjs'
import { catalogDeckContent } from '../web/app/server/library/catalog-decks.mjs'
import { showcasePresentations } from '../web/app/server/library/showcase/presentations.mjs'
import { wearStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { cleanStyleRef } from '../web/app/imports/ui/components/presentations/presentationStyles.mjs'
import { composeDeck, deckQuality, deckRecord } from '../web/app/imports/ui/components/presentations/presentationCompose.mjs'
import { pushInDeckRecord } from '../web/app/imports/ui/components/presentations/presentationPushIns.mjs'
import { WORKSHOP_DECK_ASK, WORKSHOP_STYLE, boardDress, boardStyleOf, normalizePresentationPlan, planQuality, targetsKey, workshopDeck } from '../web/app/imports/ui/components/presentations/presentationPlan.mjs'
import { STYLES } from '../web/app/imports/ui/components/presentations/presentationStyles.mjs'
import { PHONE_READ, litOnScreen, phoneReading, readingFrame, repeatsStep, stepForScreen, stepTarget } from '../web/app/imports/ui/components/presentations/presentationCamera.mjs'
import { slateNoteBoxes } from '../web/app/imports/ui/components/presentations/presentationDim.mjs'
import { emphasis } from '../web/app/imports/ui/components/presentations/livePresenter.mjs'
import { cameraFor } from 'slateboxjs'
import { readFileSync } from 'node:fs'
import { workshopScenes } from '../web/app/imports/ui/components/presentations/workshopScenes.mjs'
import { firstSlatePlan } from '../web/app/imports/api/common/first-slate.mjs'
import { firstSlateContent } from '../web/app/server/first-slate-board.mjs'
import buildFallbackPresentation from '../web/app/imports/ui/components/presentations/buildFallbackPresentation.mjs'
import { storedSlateLayout } from '../web/app/server/methods/presentationLayout.mjs'
import { sanitizeLayout } from '../web/app/server/methods/presentationRequest.mjs'
import { CARD_ACTIONS, openCard, press, settle } from '../web/app/imports/api/common/chat-intents/share-present-cards.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { deckSummary } from '../web/app/server/actions/presentations.mjs'
import { usSpelling } from '../web/app/imports/api/common/us-spelling.mjs'

// The catalog's decks as told flat, by the composer whose bar this is. Told in 3D (on by default) they are held by library-scenes.test.mjs.
process.env.SLATEBOX_3D = '0'
const layoutOf = (slate) => sanitizeLayout(storedSlateLayout(structuredClone(slate))).layout
const idsOf = (layout) => {
  const all = []
  const visit = (nodes) => (nodes || []).forEach((node) => { all.push(String(node.nodeId)); visit(node.childrenNodes) })
  visit(layout.nodes)
  return all
}
const failing = (result) => failingItems(result).map((entry) => entry.id).sort()

test('the checklist over the catalog decks: all thirteen meet the whole bar, with no exclusions', () => {
  // hand-drawn journey decks (library-decks/): a deck that misses an item is recomposed (vary the pans, cut the words,
  // open on a title, frame less than the whole board); the checks are never loosened to pass a deck
  assert.equal(CATALOG_DECKS.length, 13)
  for (const entry of CATALOG_DECKS) {
    const content = catalogDeckContent(entry, applyPlanToJSON)
    const result = presentationQuality({ deck: content.deck.deck, style: content.deck.style })
    assert.deepEqual(failing(result), [], `${entry.slug}: ${failingItems(result).map((i) => i.detail).join(' ')}`)
    assert.equal(result.ok, true, entry.slug)
    // every step within the word budget, a title first and an ending last
    assert.ok(content.deck.deck.steps.every((step) => stepWords(step) <= QUALITY_BAR.wordBudget), entry.slug)
  }
})

test('the showcase decks, worn as the library seeds them, meet the whole bar', () => {
  for (const entry of showcasePresentations) {
    const plain = structuredClone(entry.slate)
    plain.options = { ...(plain.options || {}), name: entry.title }
    const worn = wearStyle(plain, cleanStyleRef(entry.look?.style), { direction: entry.look?.direction, name: entry.title })
    assert.equal(worn.quality.ok, true, `${entry.slug}: ${failingItems(worn.quality).map((i) => `${i.id} ${i.detail}`).join(' | ')}`)
  }
})

test('Slatebox\'s own deck for each showcase slate (Present\'s push-in plan) meets the whole bar', () => {
  for (const entry of showcasePresentations) {
    const layout = layoutOf(entry.slate)
    const record = pushInDeckRecord({ layout, name: entry.title })
    assert.equal(record.quality.ok, true, `${entry.slug}: ${failingItems(record.quality).map((i) => `${i.id} ${i.detail}`).join(' | ')}`)
    const looked = pushInDeckRecord({ layout, name: entry.title, direction: entry.look?.direction })
    assert.equal(looked.quality.ok, true, `${entry.slug} (its look): ${failingItems(looked.quality).map((i) => `${i.id} ${i.detail}`).join(' | ')}`)
  }
})

const warRoom = layoutOf(showcasePresentations[0].slate)

test('a plain walkthrough plan (Slatebox\'s grouped automatic plan) is coached toward a striking deck', () => {
  for (const entry of showcasePresentations) {
    const layout = layoutOf(entry.slate)
    const plan = buildFallbackPresentation(layout, entry.title)
    const result = planQuality(plan, layout)
    assert.equal(result.ok, false, entry.slug)
    assert.ok(failing(result).includes('style'), entry.slug)
    assert.ok(failing(result).includes('title-step'), entry.slug)
    assert.ok(failing(result).includes('end-step'), entry.slug)
    assert.ok(failing(result).includes('no-caption-walkthrough'), entry.slug)
    // a plain plan has no art direction to change step by step: the idea is to compose it as a styled deck at once
    assert.deepEqual(result.coaching.map((c) => c.ask), ['Make it a styled deck, with a title, close-ups and an ending?'])
    assert.equal(result.coaching[0].change.kind, 'compose')
    // every failing item still says how to fix it (an outside agent improves its own deck from these)
    for (const item of failingItems(result)) assert.ok(item.fixHint, `${entry.slug} ${item.id}`)
  }
})

test('a workshop\'s lanes are coached to the styled wrapper that keeps them; a slate of a note or two is never coached to compose', () => {
  const plan = buildFallbackPresentation(warRoom, 'Launch day')
  // composing a workshop's plan as Slatebox's styled deck would drop the host's lanes: the coaching is the wrapper
  const workshop = planQuality(plan, warRoom, { workshop: true })
  assert.equal(workshop.ok, false)
  assert.deepEqual(workshop.coaching.map((c) => c.ask), [WORKSHOP_DECK_ASK])
  assert.equal(WORKSHOP_DECK_ASK, 'Make it a styled deck, lanes kept?')
  assert.equal(workshop.coaching[0].change.kind, 'lanes')
  assert.deepEqual(checklistOf(workshop).coaching.map((c) => c.id), ['lanes'])
  assert.ok(failingItems(workshop).every((item) => item.fixHint))
  // a slate of two notes plays over its own SVG, with no style: nothing to compose
  const flat = []
  const visit = (nodes) => (nodes || []).forEach((node) => { flat.push({ ...node, childrenNodes: [] }); visit(node.childrenNodes) })
  visit(warRoom.nodes)
  const two = { ...warRoom, nodes: flat.slice(0, 2) }
  const ids = idsOf(two)
  assert.equal(ids.length, 2)
  const trivial = planQuality([{ nodeIds: ids, narrative: 'Both notes' }], two)
  assert.deepEqual(trivial.coaching, [])
  assert.deepEqual(planQuality([{ nodeIds: ids, narrative: 'Both notes' }], two, { workshop: true }).coaching, [])
  // a saved workshop deck read back through presentations.get offers the wrapper, never Slatebox's own compose
  const older = { _id: 'w1', version: 1, viewpoints: plan.viewpoints, presentationData: JSON.stringify(warRoom) }
  assert.ok(deckSummary(older).checklist.coaching.length > 0)
  assert.deepEqual(deckSummary(older, { creative: { model: { kind: 'workshop' } } }).checklist.coaching.map((c) => c.id), ['lanes'])
})

// The first-run board ("Run our week"): what a fresh guest presses Present on.
const THEIR_NOTE = [{ options: { id: 'their-note', text: 'What we said', xPos: -320, yPos: 40, width: 280, height: 171 }, relationships: { associations: [] } }]
const firstRun = (nodes = []) => {
  const content = { ...firstSlateContent(firstSlatePlan({ job: 'week' })), nodes }
  const scenes = workshopScenes(content.creative.model.workshop)
  return { content, scenes, layout: layoutOf(content) }
}

test('a first-run workshop plan meets the whole bar once wrapped: title, a push-in per lane, a pull-back, an ending, a style', () => {
  const { content, scenes, layout } = firstRun()
  assert.ok(scenes.length >= 3, 'the week board has lanes')
  const plan = buildFallbackPresentation(layout, content.options.name, { scenes })
  // as planned, it is a walk of the lanes: coached, never refused
  assert.equal(planQuality(plan, layout, { workshop: true }).ok, false)
  const wrapped = workshopDeck(plan.viewpoints, layout, { name: content.options.name, scenes, style: content.options.style })
  const result = planQuality(wrapped.viewpoints, layout, { workshop: true, style: wrapped.style })
  assert.equal(result.ok, true, failingItems(result).map((i) => `${i.id} ${i.detail}`).join(' | '))
  assert.equal(wrapped.style, WORKSHOP_STYLE, 'a board that wears no style gets the workshop style')
  const steps = wrapped.viewpoints
  // a title over the whole slate, and an ending over it that is the pull-back: the board is the whole slate
  assert.equal(steps[0].layout, 'title')
  assert.equal(steps[0].narrative, content.options.name)
  assert.equal(steps.at(-1).layout, 'finale')
  assert.equal(result.moves.at(-1), 'pull-back')
  // with a note of theirs beside the board, a pull-back to the board comes before the ending
  const beside = firstRun(THEIR_NOTE), more = workshopDeck(buildFallbackPresentation(beside.layout, 'Our week', { scenes: beside.scenes }).viewpoints, beside.layout, { name: 'Our week', scenes: beside.scenes })
  assert.equal(more.viewpoints.at(-2).layout, 'overview')
  assert.equal(planQuality(more.viewpoints, beside.layout, { workshop: true, style: more.style }).moves.at(-2), 'pull-back')
  // every lane, in the host's order, each a push-in (or a pan from the lane before's close-up), never dropped
  const lanes = scenes.map((scene) => String(scene.nodeIds[0]))
  const laneSteps = steps.map((step, index) => ({ step, index })).filter(({ step }) => step.nodeIds.some((id) => lanes.includes(id)) && step.nodeIds.filter((id) => lanes.includes(id)).length === 1)
  assert.deepEqual(laneSteps.map(({ step }) => step.nodeIds.find((id) => lanes.includes(id))), lanes)
  assert.equal(result.moves[laneSteps[0].index], 'push-in')
  // a lane with cards comes closer still, to its first card
  const withCards = scenes.find((scene) => scene.nodeIds.length > 1)
  const at = steps.findIndex((step) => !step.title && step.nodeIds[0] === String(withCards.nodeIds[0]))
  assert.deepEqual(steps[at + 1].nodeIds, [withCards.nodeIds.map(String).find((id) => id.startsWith('card-'))])
  assert.equal(result.moves[at + 1], 'push-in')
  assert.ok(steps.every((step) => stepWords(step) <= QUALITY_BAR.wordBudget))
  // wrapping a wrapped plan changes nothing; without the scenes (presentations.coach.keep) it is the same deck
  assert.deepEqual(workshopDeck(steps, layout, { name: content.options.name, scenes }), wrapped)
  assert.deepEqual(workshopDeck(plan.viewpoints, layout, { name: content.options.name }), wrapped)
  // the style the slate wears is the style the deck wears
  assert.equal(workshopDeck(plan.viewpoints, layout, { name: content.options.name, scenes, style: { id: 'neon' } }).style, 'neon')
})

test('Keep on a workshop deck\'s "lanes kept" suggestion saves the wrapped deck, lanes in order, and its checklist passes', async () => {
  const { content, scenes, layout } = firstRun()
  const plan = buildFallbackPresentation(layout, content.options.name, { scenes })
  const row = { _id: 'w1', userId: 'u1', version: 1, name: plan.name, viewpoints: plan.viewpoints, presentationData: JSON.stringify(layout) }
  const slate = { _id: 's1', shareId: 's1', options: content.options, creative: content.creative }
  const saved = []
  const registry = createAppRegistry()
  const coach = registry.get('presentations.coach.keep')
  const deps = { latestPresentation: async () => row, savePresentation: async (id, set) => { saved.push([id, set]) } }
  const out = await coach.handler({ kind: 'agent', userId: 'u1' }, { shareId: 's1', coachId: 'lanes' }, { deps, resource: slate })
  assert.equal(saved.length, 1)
  const [, set] = saved[0]
  assert.equal(set.direction, null)
  assert.equal(set.style.id, WORKSHOP_STYLE)
  assert.deepEqual(set.viewpoints, workshopDeck(plan.viewpoints, layout, { name: content.options.name, scenes }).viewpoints)
  assert.equal(out.checklist.ok, true, JSON.stringify(out.checklist.items.filter((i) => !i.pass)))
  assert.equal(out.style, WORKSHOP_STYLE)
})

test('an agent direction that walks the whole diagram is coached step by step: a spotlight where it shows it all', () => {
  const all = idsOf(warRoom)
  const walk = { title: 'Launch day', steps: [1, 2, 3, 4, 5].map((i) => ({ layout: 'group', nodeIds: all, caption: `Part ${i} of the launch, all on one slate` })) }
  const { quality } = deckRecord({ layout: warRoom, direction: walk, name: 'Launch day' })
  const asks = quality.coaching.map((c) => c.ask)
  assert.ok(asks.length >= 2, asks.join(' / '))
  assert.ok(asks.every((ask) => /^Make step \d+ (a spotlight|a hero shot of \d+ notes|a build-up of \d+ notes)\?$/.test(ask)), asks.join(' / '))
})

test('a diagram-plus-caption walkthrough (every step the whole diagram, a caption each) gets coaching on every count', () => {
  const all = idsOf(warRoom)
  const steps = ['First, the countdown', 'Then the signals', 'Then the owners', 'Then the risks', 'Finally what we do next'].map((narrative) => ({ nodeIds: all, narrative }))
  const result = planQuality(steps, warRoom)
  assert.deepEqual(failing(result), ['camera-move', 'end-step', 'layout-variety', 'no-caption-walkthrough', 'style', 'title-step'])
  assert.ok(result.moves.slice(1).every((move) => move === 'hold'))
  assert.equal(result.coaching.length, 1)
  assert.match(coachingWords(result), /One idea to make it more striking/)
  // the bar over the steps alone (no plan to compose) names a fix for each step
  const each = presentationQuality({ steps, notes: all.length })
  assert.ok(each.coaching.length >= 4)
  assert.match(coachingWords(each), /ideas to make it more striking/)
})

test('an agent direction that walks the whole diagram is recomposed once and comes out meeting the bar', () => {
  const all = idsOf(warRoom)
  const walk = { title: 'Launch day', steps: [1, 2, 3, 4, 5].map((i) => ({ layout: 'group', nodeIds: all, caption: `Part ${i} of the launch, all on one slate` })) }
  for (const build of [deckRecord, pushInDeckRecord]) {
    const first = build({ layout: warRoom, direction: walk, name: 'Launch day' })
    assert.equal(first.quality.ok, false)
    assert.ok(failing(first.quality).includes('no-caption-walkthrough'))
    const again = build({ layout: warRoom, direction: walk, name: 'Launch day', recompose: true })
    assert.equal(again.quality.recomposed, true)
    assert.ok(failingItems(again.quality).length < failingItems(first.quality).length, build.name)
    assert.equal(again.quality.ok, true, `${build.name}: ${failingItems(again.quality).map((i) => i.detail).join(' ')}`)
    // the failures it was recomposed from go with it, as plain feedback
    assert.ok(again.quality.feedback.some((line) => line.startsWith('No step frames the whole diagram')))
    // never a refusal: either way there is a deck to play
    assert.ok(first.viewpoints.length > 2 && again.viewpoints.length > 2)
  }
})

test('a suggestion changes the step it is about, also where many steps show the same notes and the deck left some push-ins out', () => {
  const all = idsOf(warRoom), said = (i) => `Part ${i} of the launch, all on one slate`
  const group = (i) => ({ layout: 'group', nodeIds: all, narrative: said(i) }), focus = (id) => ({ layout: 'focus', nodeIds: [id] })
  // the direction has three push-ins after the first part, the deck found room for one
  const direction = { steps: [{ layout: 'overview', nodeIds: all }, group(1), focus(all[1]), focus(all[2]), focus(all[3]), group(2), group(3)] }
  const deck = [{ layout: 'title', nodeIds: all }, { layout: 'overview', nodeIds: all }, group(1), focus(all[1]), group(2), group(3), { layout: 'finale', nodeIds: all }]
  const asked = presentationQuality({ steps: deck, notes: all.length, style: { id: 'neon' } }).coaching.filter((entry) => entry.auto && entry.change.nodeIds)
  assert.deepEqual(asked.map((entry) => entry.index).sort(), [2, 4, 5])
  for (const entry of asked) {
    const now = applyCoaching(direction, entry), changed = now.steps.flatMap((step, k) => (JSON.stringify(step) === JSON.stringify(direction.steps[k]) ? [] : [direction.steps[k].narrative]))
    assert.deepEqual(changed, [deck[entry.index].narrative], entry.ask)
  }
})

test('a deck that meets the bar is not recomposed', () => {
  const record = pushInDeckRecord({ layout: warRoom, name: 'Launch day', recompose: true })
  assert.equal(record.quality.ok, true)
  assert.equal(record.quality.recomposed, undefined)
  assert.deepEqual(record.viewpoints, pushInDeckRecord({ layout: warRoom, name: 'Launch day' }).viewpoints)
})

test('camera moves: push-in, pull-back, pan, hold and cut', () => {
  const a = { nodeIds: ['1', '2', '3'] }
  assert.equal(cameraMoveOf(null, a, 0), 'open')
  assert.equal(cameraMoveOf(a, { nodeIds: ['1'] }), 'push-in')
  assert.equal(cameraMoveOf({ nodeIds: ['1'] }, a), 'pull-back')
  assert.equal(cameraMoveOf(a, { nodeIds: ['4', '5'] }), 'pan')
  assert.equal(cameraMoveOf(a, { nodeIds: ['3', '2', '1'] }), 'hold')
  assert.equal(cameraMoveOf(a, { nodeIds: ['4'], camera: { cut: true } }), 'cut')
  assert.equal(cameraMoveOf(a, { move: 'zoom' }), 'push-in')
  assert.equal(cameraMoveOf(a, { move: 'pan' }), 'pan')
  const box = (x, w) => ({ box: { x, y: 0, width: w, height: w } })
  assert.equal(cameraMoveOf(box(0, 100), box(0, 50)), 'push-in')
  assert.equal(cameraMoveOf(box(0, 50), box(0, 100)), 'pull-back')
  assert.equal(cameraMoveOf(box(0, 100), box(300, 100)), 'pan')
  // cuts only: no move that is not a cut
  const cuts = presentationQuality({ steps: [{ layout: 'title', nodeIds: ['1'] }, { layout: 'hero', nodeIds: ['2'], camera: { cut: true } }, { layout: 'finale', nodeIds: ['3'], camera: { cut: true } }], style: 'voyage' })
  assert.ok(failing(cuts).includes('camera-move'))
})

test('the word budget counts every word a step shows', () => {
  assert.equal(stepWords({ kicker: 'Move 01', narrative: 'one two three', headline: 'Big words here' }), 8)
  const long = Array.from({ length: QUALITY_BAR.wordBudget + 5 }, (_, i) => `w${i}`).join(' ')
  const result = presentationQuality({ steps: [{ layout: 'title', nodeIds: ['1'] }, { layout: 'hero', nodeIds: ['2'], narrative: long }, { layout: 'finale', nodeIds: ['1', '2'] }], style: 'voyage' })
  assert.deepEqual(failing(result), ['word-budget'])
  const trim = result.coaching.find((c) => c.change.kind === 'trim')
  assert.equal(trim.ask, `Cut step 1 to ${QUALITY_BAR.wordBudget} words (it has ${QUALITY_BAR.wordBudget + 5})?`)
  const direction = { steps: [{ layout: 'hero', nodeIds: ['2'], caption: long }] }
  const kept = applyCoaching(direction, trim)
  assert.ok(stepWords(kept.steps[0]) <= QUALITY_BAR.wordBudget)
})

test('applying coaching: spotlight, a new layout, a style; a suggestion that fits nothing changes nothing', () => {
  const direction = { style: 'voyage', steps: [{ layout: 'overview', nodeIds: ['1', '2', '3'] }, { layout: 'group', nodeIds: ['2', '3'], caption: 'Two notes' }, { layout: 'group', nodeIds: ['1'], caption: 'One' }] }
  const spot = applyCoaching(direction, { index: 2, change: { kind: 'spotlight', nodeIds: ['2', '3'], noteId: '2', from: 'group' } })
  assert.deepEqual(spot.steps[1], { layout: 'focus', nodeIds: ['2'], kicker: '', caption: '' })
  const relaid = applyCoaching(direction, { index: 3, change: { kind: 'relayout', nodeIds: ['1'], layout: 'hero', from: 'group' } })
  assert.equal(relaid.steps[2].layout, 'hero')
  assert.equal(applyCoaching(direction, { change: { kind: 'style', style: 'neon' } }).style, 'neon')
  assert.equal(applyCoaching(direction, { change: { kind: 'relayout', nodeIds: ['nope'], layout: 'hero' } }), direction)
  // the direction given is never changed in place
  assert.equal(direction.steps[1].layout, 'group')
  // the automatic pass keeps only the automatic suggestions
  const result = { coaching: [{ index: 3, auto: false, change: { kind: 'relayout', nodeIds: ['1'], layout: 'hero' } }] }
  assert.equal(autoFixDirection(direction, result), direction)
})

test('the checklist MCP, exec and the API answer: every item, the coaching open, never a refusal', () => {
  const layout = warRoom
  const plan = buildFallbackPresentation(layout, 'Launch day')
  const list = checklistOf(planQuality(plan, layout))
  assert.equal(list.ok, false)
  assert.equal(list.total, 7)
  assert.ok(list.items.every((item) => typeof item.id === 'string' && typeof item.label === 'string' && typeof item.pass === 'boolean'))
  assert.ok(list.coaching.every((c) => /^[a-z]+(:[a-z0-9-]+)?$/.test(c.id) && c.ask.endsWith('?')))
  // presentations.get / create / setStyle: deckSummary carries it, for a deck that kept its checklist and for an older one
  const record = deckRecord({ layout, name: 'Launch day' })
  const row = { _id: 'p1', version: 2, name: 'Launch day', presentationData: layout, ...record }
  assert.equal(deckSummary(row).checklist.ok, true)
  const older = { _id: 'p0', version: 1, viewpoints: plan.viewpoints, presentationData: JSON.stringify(layout) }
  assert.equal(deckSummary(older).checklist.ok, false)
  assert.ok(deckSummary(older).checklist.coaching.length > 0)
})

test('a stored checklist is trusted only while the deck is as it was checked (an edit elsewhere recomputes it)', () => {
  const all = idsOf(warRoom)
  const walk = { title: 'Launch day', steps: [1, 2, 3, 4, 5].map((i) => ({ layout: 'group', nodeIds: all, caption: `Part ${i} of the launch, all on one slate` })) }
  const record = deckRecord({ layout: warRoom, direction: walk, name: 'Launch day', recompose: true })
  assert.equal(typeof record.quality.key, 'string')
  const row = { _id: 'p1', version: 1, name: 'Launch day', presentationData: warRoom, ...record }
  // as saved: the stored checklist (it remembers the recompose)
  assert.equal(deckSummary(row).checklist.recomposed, true)
  // a person's edit of the steps, a style worn in the browser, a revert or a room's notes: the stored one is stale
  const edited = { ...row, viewpoints: row.viewpoints.map((step, i) => (i === 2 ? { ...step, nodeIds: all, narrative: 'All of it' } : step)) }
  assert.equal(deckSummary(edited).checklist.recomposed, undefined)
  const restyled = { ...row, style: { id: row.style.id === 'calm' ? 'neon' : 'calm' } }
  assert.equal(deckSummary(restyled).checklist.recomposed, undefined)
  // a checklist saved without a stamp is never trusted
  const { key, ...unstamped } = row.quality
  assert.equal(deckSummary({ ...row, quality: unstamped }).checklist.recomposed, undefined)
})

test('the registry: presentations.coach.keep keeps a suggestion; every presentation result declares the checklist', () => {
  const registry = createAppRegistry()
  const coach = registry.get('presentations.coach.keep')
  assert.ok(coach, 'presentations.coach.keep is registered')
  assert.deepEqual(coach.input.required, ['shareId', 'coachId'])
  for (const id of ['presentations.create', 'presentations.get', 'presentations.setStyle', 'presentations.coach.keep']) {
    assert.ok(registry.get(id).output.properties.checklist, `${id} declares checklist`)
  }
  assert.ok(CARD_ACTIONS.includes('presentations.coach.keep'))
})

test('Ask Slatebox\'s present card offers the coaching with Keep and Discard; the deck is saved either way', async () => {
  const card = openCard({ intent: 'present.create', params: {} }, { shareId: 's1' })
  const all = idsOf(warRoom)
  const walk = { title: 'Launch day', steps: [1, 2, 3, 4, 5].map((i) => ({ layout: 'group', nodeIds: all, caption: `Part ${i} of the launch` })) }
  const record = deckRecord({ layout: warRoom, direction: walk, name: 'Launch day' })
  const made = { presentationId: 'p1', link: 'https://app.example/canvas/s1?present=1', steps: record.viewpoints.map((v) => ({ caption: v.narrative })), checklist: checklistOf(record.quality) }
  const shown = settle(card, 'presentations.create', made)
  assert.ok(shown.data.coaching.length > 0 && shown.data.coaching.length <= 4)
  assert.match(shown.words, /saved for you/)
  assert.match(shown.words, /make it more striking/)
  assert.ok(shown.buttons.some((b) => b.id === 'here'), 'Present here is still offered')
  assert.equal(shown.buttons.find((b) => b.id === 'keep').label, 'Done', 'the card\'s own close is Done beside the ideas\' Keep')
  const [first, second] = shown.data.coaching
  // Discard: off the card, nothing run
  const calls = []
  const run = async (actionId, input) => {
    calls.push([actionId, input])
    return { steps: [{ caption: 'A sharper deck' }], checklist: { ok: true, coaching: [{ id: first.id, ask: first.ask }] } }
  }
  const discarded = await press(shown, `coach:discard:${first.id}`, { run })
  assert.equal(calls.length, 0)
  assert.ok(!discarded.data.coaching.some((c) => c.id === first.id))
  // Keep: presentations.coach.keep with the suggestion's id; one discarded stays discarded when the new checklist has it
  const kept = await press(discarded, `coach:keep:${second.id}`, { run })
  assert.deepEqual(calls, [['presentations.coach.keep', { shareId: 's1', coachId: second.id }]])
  assert.match(kept.words, /^Kept: /)
  assert.deepEqual(kept.data.coaching, [])
  assert.deepEqual(kept.data.steps, ['A sharper deck'])
  // a failed Keep says why and keeps the deck as it was
  const failed = await press(shown, `coach:keep:${first.id}`, { run: async () => { throw Object.assign(new Error('The slate changed while the style was being worn. Refresh and retry.'), {}) } })
  assert.match(failed.error, /Refresh and retry/)
  assert.deepEqual(failed.data.steps, shown.data.steps)
})

test('the coaching words are plain US English and say agent, never AI', () => {
  const layout = warRoom
  const texts = []
  const plan = buildFallbackPresentation(layout, 'Launch day')
  const all = idsOf(layout)
  for (const result of [planQuality(plan, layout), planQuality(plan, layout, { workshop: true }), planQuality(all.map(() => ({ nodeIds: all, narrative: 'x' })), layout), deckQuality(composeDeck(layout, pushInDeckRecord({ layout }).direction))]) {
    for (const item of result.items) texts.push(item.label, item.detail || '', item.fixHint || '')
    for (const c of result.coaching) texts.push(c.ask)
    texts.push(coachingWords(result))
  }
  for (const line of texts.filter(Boolean)) {
    assert.equal(usSpelling(line), line, line)
    assert.doesNotMatch(line, /\bAI\b/, line)
  }
})

// The v2.18.1 walks: a board presented as a styled deck looked the same as the board; the "Run our week" deck played
// the board's rules note twice near its end; scrum-guide and zero-trust put notes off the right edge of a phone.

/** Every step between a deck's title and its ending frames notes no other step frames. */
const repeatedTargets = (steps) => {
  const seen = new Map()
  const repeats = []
  steps.slice(1, -1).forEach((step, at) => {
    const key = targetsKey(step.nodeIds)
    if (seen.has(key)) repeats.push(`step ${at + 1} frames what step ${seen.get(key)} framed (${step.nodeIds.join(', ')})`)
    else seen.set(key, at + 1)
  })
  return repeats
}

test('a workshop deck never frames the same notes twice: a note beside the board plays once, a pull-back is never repeated', () => {
  const { content, scenes, layout } = firstRun(THEIR_NOTE)
  const plan = buildFallbackPresentation(layout, content.options.name, { scenes })
  const wrapped = workshopDeck(plan.viewpoints, layout, { name: content.options.name, scenes })
  assert.deepEqual(repeatedTargets(wrapped.viewpoints), [])
  // an agent's plan that names a note of theirs on its own twice, and once beside the last lane
  const lanes = scenes.map((scene) => ({ nodeIds: scene.nodeIds, narrative: scene.narrative }))
  const agent = {
    viewpoints: [
      { nodeIds: idsOf(layout), narrative: 'This week' },
      ...lanes.slice(0, -1),
      { nodeIds: [...scenes.at(-1).nodeIds, 'their-note'], narrative: 'Done, and what we said' },
      { nodeIds: ['their-note'], narrative: 'What we said' },
      { nodeIds: ['their-note'], narrative: 'And again' },
      { nodeIds: idsOf(layout), narrative: 'The whole week' },
    ],
  }
  const normalized = normalizePresentationPlan(agent, layout, { name: content.options.name, scenes })
  assert.deepEqual(repeatedTargets(normalized.viewpoints), [], 'the planner keeps one step per frame')
  const deck = workshopDeck(normalized.viewpoints, layout, { name: content.options.name, scenes })
  assert.deepEqual(repeatedTargets(deck.viewpoints), [])
  assert.equal(deck.viewpoints.filter((step) => targetsKey(step.nodeIds) === targetsKey(['their-note'])).length, 1, 'their note plays once')
  // the deck still meets the whole bar, and every lane is still there, in order
  const result = planQuality(deck.viewpoints, layout, { workshop: true, style: deck.style })
  assert.equal(result.ok, true, failingItems(result).map((i) => `${i.id} ${i.detail}`).join(' | '))
  const laneIds = scenes.map((scene) => String(scene.nodeIds[0]))
  assert.deepEqual(deck.viewpoints.flatMap((step) => step.nodeIds.filter((id) => laneIds.includes(id)).length === 1 ? step.nodeIds.filter((id) => laneIds.includes(id)) : []), laneIds)
  // even when the plan itself repeats a step (a deck saved before the planner kept one per frame)
  const doubled = workshopDeck([...plan.viewpoints.slice(0, -1), plan.viewpoints.at(-2), plan.viewpoints.at(-1)], layout, { name: content.options.name, scenes })
  assert.deepEqual(doubled, wrapped)
})

test('a board that wears no style is presented as a styled deck: the deck wears the workshop style around the board', () => {
  const { content, scenes, layout } = firstRun()
  const plan = buildFallbackPresentation(layout, content.options.name, { scenes })
  // whatever "no style" looks like on the slate, the deck wears the workshop style
  for (const style of [undefined, null, '', {}, { id: '' }, 'no-such-style']) {
    assert.equal(workshopDeck(plan.viewpoints, layout, { name: content.options.name, scenes, style }).style, WORKSHOP_STYLE, JSON.stringify(style))
  }
  // the presenter dresses it in that style: the stage's ground, the caption and the controls (never plain grey)
  const wrapped = workshopDeck(plan.viewpoints, layout, { name: content.options.name, scenes, style: content.options.style })
  const dress = boardDress(wrapped.style)
  assert.equal(dress.id, WORKSHOP_STYLE)
  assert.equal(dress.ground, STYLES[WORKSHOP_STYLE].bg)
  assert.deepEqual(dress.chrome, STYLES[WORKSHOP_STYLE].chrome)
  assert.equal(dress.caption.ink, STYLES[WORKSHOP_STYLE].chrome.ink)
  assert.match(dress.caption.font, /^"PT Sans"/)
  // every style dresses a board; a style whose captions float on its ground gets a panel under its words over the board
  for (const id of Object.keys(STYLES)) {
    const each = boardDress(id)
    assert.ok(each.ground && each.caption.ink && each.caption.accent, id)
    assert.notEqual(each.caption.panel, 'transparent', id)
  }
  // a color set on the style by hand is the ground; no style, no dress
  assert.equal(boardDress({ id: 'calm', overrides: { bg: '#123456' } }).ground, '#123456')
  assert.equal(boardDress(null), null)
  assert.equal(boardDress(''), null)
  // the presenter dresses a board's deck so (the SVG player: a workshop plays over its own drawing)
  const read = (path) => readFileSync(new URL(`../web/app/imports/ui/${path}`, import.meta.url), 'utf8')
  const presenter = read('components/PresentSlate.jsx')
  assert.match(presenter, /const wrapped = workshopDeck\(fallback\.viewpoints, preziData, \{ name: slate\.options\.name, scenes, style: slate\.options\.style \}\)\n\s+fallback\.viewpoints = wrapped\.viewpoints\n\s+boardStyle = wrapped\.style/)
  assert.match(presenter, /slateJSON: styledOK \|\| graphic \? stageCopy\(slate\) : null,\n\s+boardStyle,/)
  const base = read('components/presentations/BasePresent.jsx')
  assert.match(base, /const dress = isLive \? null : boardDress\(curPresentation\.boardStyle\)/)
  assert.match(base, /const chrome = isLive \? STYLES\[liveDeck\.style\?\.id\]\?\.chrome \?\? null : dress\?\.chrome \?\? null/)
  assert.match(base, /\.\.\.\(dress && \{ backgroundColor: dress\.ground \}\)/)
  assert.match(base, /bgcolor: dress \? dress\.caption\.panel : 'background\.paper'/)
  assert.match(base, /color: dress \? dress\.caption\.ink : 'text\.primary'/)
  assert.match(read('jotai/atoms.js'), /boardStyle: null,/)
})

test('a follower sees a board deck dressed as the presenter does: the slate\'s style, else the workshop style', () => {
  assert.equal(boardStyleOf(null), WORKSHOP_STYLE)
  assert.equal(boardStyleOf('no-such-style'), WORKSHOP_STYLE)
  assert.equal(workshopDeck([], null, { style: null }).style, boardStyleOf(null))
  const read = (path) => readFileSync(new URL(`../web/app/imports/ui/${path}`, import.meta.url), 'utf8')
  const follow = read('components/presentations/FollowPresentation.jsx')
  assert.match(follow, /boardStyle: !\(styled && copy\) && scenes\.length && !isTrivialLayout\(surface\.layout\) \? boardStyleOf\(slate\?\.options\?\.style\) : null/)
  assert.match(follow, /deckLook: null, boardStyle: null,/, 'leaving the follow view takes the dress off')
})

const PHONE = { w: 390, h: 844 }
/**
 * The notes of `step` a phone does not show whole once the camera lands (the live player's own target: stepForScreen,
 * stepTarget, the engine's cameraFor), between the caption band at the top and the controls at the bottom.
 */
function cutOnPhone(step, boxes, { fit = true } = {}) {
  const target = stepTarget(stepForScreen(step, PHONE, fit ? { boxes } : {}))
  const cam = cameraFor(target.bbox, PHONE, target)
  const turn = (cam.roll * Math.PI) / 180
  const screen = (x, y) => {
    const dx = (x - cam.cx) * cam.scale
    const dy = (y - cam.cy) * cam.scale
    return [dx * Math.cos(turn) - dy * Math.sin(turn) + PHONE.w / 2, dx * Math.sin(turn) + dy * Math.cos(turn) + PHONE.h / 2 + cam.dy]
  }
  const hidden = new Set((step.hide || []).map(String))
  return step.nodeIds.map(String).filter((id) => !hidden.has(id) && boxes.has(id)).filter((id) => {
    const b = boxes.get(id)
    return [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]].some(([x, y]) => {
      const [sx, sy] = screen(x, y)
      return sx < -1 || sx > PHONE.w + 1 || sy < target.top - 1 || sy > PHONE.h - target.bottom + 1
    })
  })
}

test('every catalog deck step reads on a 390 by 844 phone: a written phone frame is read upright, nothing it cuts is lit, and a step without one never cuts its notes', () => {
  let written = 0
  for (const entry of CATALOG_DECKS) {
    const content = catalogDeckContent(entry, applyPlanToJSON)
    const slate = typeof content.deck.slateJSON === 'string' ? JSON.parse(content.deck.slateJSON) : content.deck.slateJSON
    const { boxes } = slateNoteBoxes(slate.nodes)
    content.deck.deck.steps.forEach((step, at) => {
      if (step.phone && step.phone.box) {
        written += 1
        // the deck's own phone frame, read upright (readingFrame: its title 280 to 374 wide) ...
        assert.deepEqual(stepForScreen(step, PHONE, { boxes }).box, readingFrame(step, step.phone.box, PHONE, boxes, step.phone.fill ?? 0.94), `${entry.slug} step ${at} reads its phone frame`)
        // ... and a note it leaves part of off the screen is a dimmed neighbor, never lit
        const lit = new Set(litOnScreen(step, PHONE, boxes).lit.map(String))
        assert.deepEqual(cutOnPhone(step, boxes).filter((id) => lit.has(id)), [], `${entry.slug} step ${at} lights no cut note`)
      } else {
        assert.deepEqual(cutOnPhone(step, boxes), [], `${entry.slug} step ${at}`)
      }
    })
  }
  assert.ok(written > 0, 'the catalog has steps with written phone frames')
})

test('on a 390 phone the live player lights no note the screen cuts, save a ground behind a lit note (catalog decks)', () => {
  const holds = (outer, inner) => outer.x <= inner.x && outer.y <= inner.y && outer.x + outer.width >= inner.x + inner.width && outer.y + outer.height >= inner.y + inner.height
  for (const entry of CATALOG_DECKS) {
    const content = catalogDeckContent(entry, applyPlanToJSON)
    const slate = typeof content.deck.slateJSON === 'string' ? JSON.parse(content.deck.slateJSON) : content.deck.slateJSON
    const notes = slateNoteBoxes(slate.nodes)
    const deck = content.deck.deck
    const ids = slate.nodes.map((node) => String(node.options?.id))
    deck.steps.forEach((step, at) => {
      if (!step.phone) return
      const seen = litOnScreen(step, PHONE, notes.boxes)
      const levels = emphasis({ ...deck, steps: deck.steps.map((one, k) => (k === at ? seen : one)) }, at, ids, notes)
      const shown = (seen.lit || []).map((id) => notes.boxes.get(String(id))).filter(Boolean)
      const decor = new Set(deck.decor || [])
      const halfLit = (seen.cut || []).filter((id) => levels.get(id) === 1 && !decor.has(id) && !shown.some((inner) => holds(notes.boxes.get(id), inner)))
      assert.deepEqual(halfLit, [], `${entry.slug} step ${at}`)
    })
  }
})

test('a written phone frame is kept on a phone and the notes it cuts are not lit; a step with no phone frame grows to hold its notes', () => {
  // three cards in a row, a phone frame on the first (the scrum guide's pillars)
  const boxes = new Map([['a', { x: 0, y: 0, width: 1000, height: 800 }], ['b', { x: 1100, y: 0, width: 1000, height: 800 }], ['c', { x: 2200, y: 0, width: 1000, height: 800 }]])
  const step = { box: { x: -40, y: -40, width: 3280, height: 880 }, camera: { fill: 0.9, roll: 2 }, nodeIds: ['a', 'b', 'c'], lit: ['a', 'b', 'c'], phone: { box: { x: -24, y: -24, width: 1048, height: 848 }, fill: 0.94 } }
  const framed = stepForScreen(step, PHONE, { boxes })
  assert.deepEqual(framed.box, step.phone.box, 'the hand-written phone frame wins over a computed fit')
  assert.equal(framed.camera.roll, 0)
  assert.equal(framed.camera.fill, 0.94)
  assert.deepEqual(cutOnPhone(step, boxes), ['b', 'c'], 'the phone frame shows the first card, as the deck wrote it')
  assert.deepEqual(litOnScreen(step, PHONE, boxes).lit, ['a'], 'the cut neighbors are dimmed at 390')
  assert.deepEqual(litOnScreen({ ...step, lit: 'all' }, PHONE, boxes).lit, ['a'], "'all' lights only what the phone shows whole")
  // a wide screen and an export frame and light the step as it is
  assert.equal(stepForScreen(step, { w: 1440, h: 900 }, { boxes }), step)
  assert.equal(stepForScreen(step, undefined, { boxes }), step)
  assert.equal(litOnScreen(step, { w: 1440, h: 900 }, boxes), step)
  assert.equal(litOnScreen(step, undefined, boxes), step)
  // a step with no phone frame grows on a phone to hold its notes (a hidden note is not framed) ...
  const plain = { box: { x: -24, y: -24, width: 1048, height: 848 }, camera: step.camera, nodeIds: ['a', 'b', 'c'], lit: ['a', 'b', 'c'] }
  assert.deepEqual(cutOnPhone(plain, boxes, { fit: false }), ['b', 'c'], 'unfitted, the box cuts two cards')
  const fitted = stepForScreen(plain, PHONE, { boxes })
  assert.deepEqual(fitted.box, { x: -24, y: -24, width: 3224, height: 848 })
  assert.equal(fitted.camera.roll, 0)
  assert.deepEqual(cutOnPhone(plain, boxes), [])
  assert.deepEqual(litOnScreen(plain, PHONE, boxes), plain, 'every note it is about is whole, so all stay lit')
  assert.deepEqual(stepForScreen({ ...plain, hide: ['b', 'c'] }, PHONE, { boxes }), { ...plain, hide: ['b', 'c'] })
  // ... and one whose box already holds its notes is kept as it is
  const held = { ...plain, box: step.box }
  assert.equal(stepForScreen(held, PHONE, { boxes }), held)
})

// The deck player on a phone held upright (fun audit 2026-12-14 P1-3): a builtin deck opened at 390 by 844 showed its
// cover as a speck of the whole board (the title 6 to 7 pixel words), and step 2 cut the title on both sides.
const BAR = 56
function landed(step, boxes) {
  const target = stepTarget(stepForScreen(step, PHONE, { boxes }), { inset: BAR })
  return cameraFor(target.bbox, PHONE, target)
}

test('the phone fitter: every catalog deck\'s cover and steps 1 to 3 put the step\'s title 280 to 374 pixels wide at 390 by 844', () => {
  for (const entry of CATALOG_DECKS) {
    const content = catalogDeckContent(entry, applyPlanToJSON)
    const slate = JSON.parse(content.deck.slateJSON)
    const { boxes } = slateNoteBoxes(slate.nodes)
    content.deck.deck.steps.slice(0, 4).forEach((step, at) => {
      const reading = phoneReading(step, step.phone?.box || step.box, boxes)
      assert.ok(reading?.title, `${entry.slug} step ${at} has a title to read`)
      const wide = reading.title.box.width * landed(step, boxes).scale
      assert.ok(wide >= PHONE_READ.titleMin - 1 && wide <= PHONE_READ.titleMax + 1, `${entry.slug} step ${at}: ${reading.title.id} is ${Math.round(wide)}px wide`)
    })
  }
  // Zero trust, explained: the deck the audit opened. The cover frames its title, step 1 the castle's "Trusted", step 2
  // the NIST quote: each inside the screen, never the 764px cut title.
  const zt = CATALOG_DECKS.find((entry) => entry.slug === 'zero-trust-explained')
  const content = catalogDeckContent(zt, applyPlanToJSON)
  const { boxes } = slateNoteBoxes(JSON.parse(content.deck.slateJSON).nodes)
  const ids = content.deck.deck.steps.slice(0, 3).map((step) => phoneReading(step, step.phone.box, boxes).title.id)
  assert.deepEqual(ids, ['t-title', 'wall-trusted', 'q-text'])
})

test('the phone fitter: fitted by width, zoomed in for words under 12px only as far as the title allows, cut from the title down', () => {
  const nodes = (list) => list.map(([id, x, y, width, height, fontSize, text]) => ({ options: { id, xPos: x, yPos: y, width, height, fontSize, text } }))
  // a heading over two small cards: the width fit leaves the cards' words at 5px, so the frame zooms in on the heading
  const { boxes } = slateNoteBoxes(nodes([
    ['head', 0, 0, 1000, 120, 90, 'Two ways to start'], ['a', 0, 200, 480, 300, 24, 'Card one words'], ['b', 520, 200, 480, 300, 24, 'Card two words'],
  ]))
  const step = { box: { x: 0, y: 0, width: 1000, height: 500 }, nodeIds: ['head', 'a', 'b'] }
  const frame = readingFrame(step, step.box, PHONE, boxes)
  const scale = (390 * 0.94) / frame.width
  assert.ok(1000 * scale <= PHONE_READ.titleMax + 0.5, 'the title never wider than 374')
  assert.ok(1000 * scale >= PHONE_READ.titleMin - 0.5)
  assert.ok(Math.abs(frame.x + frame.width / 2 - 500) < 0.5, 'centered on the title, so it stays whole on the 390px screen')
  assert.ok(frame.y <= 0 && frame.y + frame.height >= 120, 'the title whole top to bottom')
  assert.ok(24 * scale > (390 * 0.94) / 1000 * 24, 'the cards\' words read larger than a plain width fit')
  // a frame of small figures only (no title: a number is never one): zoomed until they are 12px, from the frame's top
  const small = slateNoteBoxes(nodes([['p', 0, 0, 2000, 3000, 20, '2024 · 2025 · 2026']])).boxes
  const tall = readingFrame({ nodeIds: ['p'] }, { x: 0, y: 0, width: 2000, height: 3000 }, PHONE, small)
  assert.ok(Math.abs((390 * 0.94) / tall.width * 20 - PHONE_READ.bodyMin) < 0.01, 'the smallest words at 12px')
  assert.equal(tall.y, 0, 'a frame taller than the room starts at its top')
  // nothing to read (no words measured, as an export or learn mode passes): the frame as it is
  const bare = new Map([['x', { x: 0, y: 0, width: 10, height: 10 }]])
  const as = { x: 0, y: 0, width: 100, height: 100 }
  assert.equal(readingFrame({ nodeIds: ['x'] }, as, PHONE, bare), as)
  // a wide screen is never refitted
  assert.equal(stepForScreen(step, { w: 1440, h: 900 }, { boxes }), step)
})

test('the phone fitter: with no phone frame of the deck\'s own, the note it reads stands in the middle, also the first of a row; a note the phone shows whole is never cut for that', () => {
  const row = (count) => Array.from({ length: count }, (_, i) => ({ options: { id: `n${i}`, xPos: 100 + i * 260, yPos: 340, width: 220, height: 110, fontSize: 14, text: 'Why bees matter' } }))
  for (const count of [2, 4, 12]) {
    const { boxes } = slateNoteBoxes(row(count))
    const step = { box: { x: 100, y: 340, width: count * 260 - 40, height: 110 }, nodeIds: row(count).map((node) => node.options.id) }
    const frame = stepForScreen(step, PHONE, { boxes }).box
    assert.ok(Math.abs(frame.x + frame.width / 2 - 210) < 0.5, `${count} notes: the first in the middle`)
    assert.ok(Math.abs(220 * (390 * 0.94) / frame.width - PHONE_READ.titleMin) < 0.5, 'as large as before')
    // a phone frame the deck wrote stays where it was written
    assert.ok(stepForScreen({ ...step, phone: { box: step.box } }, PHONE, { boxes }).box.x >= 100)
  }
  // A heading at the left over a wider text: in the middle, it would cut the text beside it. It stays at the side.
  const { boxes } = slateNoteBoxes([...row(1), { options: { id: 'text', xPos: 100, yPos: 470, width: 280, height: 110, fontSize: 12, text: 'Bees carry pollen from tree to tree' } }, { options: { id: 'far', xPos: 900, yPos: 340, width: 220, height: 110, fontSize: 12, text: 'Far away' } }])
  const step = { box: { x: 100, y: 340, width: 1020, height: 240 }, nodeIds: ['n0', 'text', 'far'] }
  const frame = stepForScreen(step, PHONE, { boxes }).box
  assert.equal(frame.x, 100)
  assert.ok(frame.x + frame.width >= 380, 'the text is whole')
})

test('no repeated frames: no two steps in a row of any built-in deck show the same, wide or on a phone; a held frame always shows something new', () => {
  const decks = [
    ...CATALOG_DECKS.map((entry) => { const c = catalogDeckContent(entry, applyPlanToJSON); return { slug: entry.slug, steps: c.deck.deck.steps, slate: JSON.parse(c.deck.slateJSON) } }),
  ]
  const key = (b) => [b.x, b.y, b.width, b.height].map((v) => Math.round(v)).join(',')
  let held = 0
  for (const deck of decks) {
    const { boxes } = slateNoteBoxes(deck.slate.nodes)
    deck.steps.forEach((step, at) => {
      if (!at) return
      const before = deck.steps[at - 1]
      for (const screen of [{ w: 1440, h: 900 }, PHONE]) assert.equal(repeatsStep(before, step, screen, boxes), false, `${deck.slug} step ${at} repeats step ${at - 1} at ${screen.w}`)
      // the same wide frame twice is only ever a hold that lights, hides or reveals something new
      if (key(before.box) === key(step.box)) {
        held += 1
        assert.equal(step.move, 'hold', `${deck.slug} step ${at}`)
        assert.notEqual(JSON.stringify([step.lit, step.hide, step.own]), JSON.stringify([before.lit, before.hide, before.own]), `${deck.slug} step ${at}`)
      }
    })
  }
  assert.ok(held > 0, 'the catalog has held frames (reveals)')
  // a step shown twice is a repeat on any screen; a held frame with a reveal is not
  const one = { box: { x: 0, y: 0, width: 100, height: 100 }, lit: ['a'], narrative: 'One' }
  assert.equal(repeatsStep(one, { ...one }, PHONE), true)
  assert.equal(repeatsStep(one, { ...one, lit: ['a', 'b'], move: 'hold' }, PHONE), false)
  assert.equal(repeatsStep(one, { ...one, box: { x: 10, y: 0, width: 100, height: 100 } }, { w: 1440, h: 900 }), false)
})

test('a board without a name opens with no words: none are made up for it', () => {
  const { scenes, layout } = firstRun(), { viewpoints } = buildFallbackPresentation(layout, '', { scenes })
  const opening = (steps, name) => workshopDeck(steps, layout, { name, scenes }).viewpoints[0]
  assert.deepEqual([opening(viewpoints, '').title, opening(viewpoints, '').narrative], [true, ''])
  // (a talk stored before says ": the whole slate" after the name; its title is the name)
  assert.equal(opening([{ ...viewpoints[0], narrative: 'Spring launch: the whole slate' }, ...viewpoints.slice(1)], '').narrative, 'Spring launch')
})
