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
import { WORKSHOP_DECK_ASK, WORKSHOP_STYLE, planQuality, workshopDeck } from '../web/app/imports/ui/components/presentations/presentationPlan.mjs'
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
const firstRun = () => {
  const content = firstSlateContent(firstSlatePlan({ job: 'week' }))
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
  // a title over the whole slate, an ending over the whole slate, and a pull-back to the board before it
  assert.equal(steps[0].layout, 'title')
  assert.equal(steps[0].narrative, content.options.name)
  assert.equal(steps.at(-1).layout, 'finale')
  assert.equal(steps.at(-2).layout, 'overview')
  assert.equal(result.moves.at(-2), 'pull-back')
  // every lane, in the host's order, each a push-in (or a pan from the lane before's close-up), never dropped
  const lanes = scenes.map((scene) => String(scene.nodeIds[0]))
  const laneSteps = steps.map((step, index) => ({ step, index })).filter(({ step }) => step.nodeIds.some((id) => lanes.includes(id)) && step.nodeIds.filter((id) => lanes.includes(id)).length === 1)
  assert.deepEqual(laneSteps.map(({ step }) => step.nodeIds.find((id) => lanes.includes(id))), lanes)
  assert.equal(result.moves[laneSteps[0].index], 'push-in')
  // a lane with cards comes closer still, to its first card
  const withCards = scenes.find((scene) => scene.nodeIds.length > 1)
  const at = steps.findIndex((step) => step.nodeIds[0] === String(withCards.nodeIds[0]))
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
  assert.equal(trim.ask, `Cut step 2 to ${QUALITY_BAR.wordBudget} words (it has ${QUALITY_BAR.wordBudget + 5})?`)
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
