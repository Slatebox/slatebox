// A suggestion placed from the conversation (Compare looks' "Use this one") is brought into view on the canvas, and
// the conversation offers Keep and Discard for it, the same decision as the canvas frame's Keep all / Discard all
// (owner follow-up, 2026-12-03: G1 run 4 found the look placed off-screen, with Keep only behind the canvas pill).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { WORDS_STAY, leftWords, notKeptWords, wordsLeftOut, CHOICE_WORDS, actionChoice, groupBox, placedActionId, suggestionView } from '../web/app/imports/api/common/suggestion-view.mjs'
import { usedLookWords } from '../web/app/imports/ui/components/infographics/picker-model.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const contains = (outer, inner) => inner.x >= outer.x - 1e-9 && inner.y >= outer.y - 1e-9
  && inner.x + inner.width <= outer.x + outer.width + 1e-9 && inner.y + inner.height <= outer.y + outer.height + 1e-9

// A look's group as the engine draws it (createAgentSuggestions groups(): world boxes)
const GROUP = { actionId: 'a1', frame: { x: 3000, y: 400, w: 600, h: 900 }, tag: { x: 3000, y: 370, w: 180, h: 24 }, all: { x: 3420, y: 1310, w: 180, h: 28 }, words: '30 notes' }
// The person's view: 1255 px wide canvas at 100%, looking at the slate's origin
const VIEW = { x: 0, y: 0, width: 1255, height: 935, zoom: 1 }

test('the placed suggestion is read from infographics.create\'s answer; a saved look has none', () => {
  assert.equal(placedActionId({ outcome: 'suggested', suggestions: [{ actionId: 'a1', items: [] }] }), 'a1')
  assert.equal(placedActionId({ outcome: 'saved' }), null)
  assert.equal(placedActionId({ outcome: 'suggested', suggestions: [] }), null)
  assert.equal(placedActionId(null), null)
})

test('the group\'s whole box takes its frame, tag and Keep all / Discard all', () => {
  assert.deepEqual(groupBox(GROUP), { x: 3000, y: 370, width: 600, height: 968 })
  assert.equal(groupBox({ frame: null }), null)
})

test('after placement the view fits the suggestion: off-screen, it moves so the whole group shows, readable', () => {
  const next = suggestionView(GROUP, VIEW)
  assert.ok(next, 'an off-screen look moves the view')
  assert.ok(contains(next, groupBox(GROUP)), JSON.stringify(next))
  // the canvas keeps its shape (the same pixels, a zoom of their width)
  assert.ok(Math.abs(next.width / next.height - VIEW.width / VIEW.height) < 1e-6)
  assert.ok(VIEW.width / next.width >= 0.6 - 1e-9, 'never smaller than readable')
})

test('a suggestion already in view leaves the view alone; one partly in view is brought in whole', () => {
  const near = { ...GROUP, frame: { x: 100, y: 100, w: 300, h: 300 }, tag: { x: 100, y: 76, w: 120, h: 20 }, all: null }
  assert.equal(suggestionView(near, VIEW), null)
  const edge = { ...near, frame: { x: 1100, y: 100, w: 300, h: 300 }, tag: { x: 1100, y: 76, w: 120, h: 20 } }
  const moved = suggestionView(edge, VIEW)
  assert.ok(moved && contains(moved, groupBox(edge)), JSON.stringify(moved))
  assert.equal(moved.width, VIEW.width, 'the person\'s zoom kept when it fits')
})

test('the conversation reads where the action stands, as the canvas does', () => {
  assert.equal(actionChoice({ items: [{ state: 'pending' }, { state: 'kept' }] }), 'pending')
  assert.equal(actionChoice({ items: [{ state: 'kept' }, { state: 'kept' }] }), 'kept')
  assert.equal(actionChoice({ items: [{ state: 'applied' }] }), 'kept')
  assert.equal(actionChoice({ items: [{ state: 'discarded' }] }), 'discarded')
  assert.equal(actionChoice({ items: [{ state: 'kept' }, { state: 'discarded' }] }), 'mixed')
  assert.equal(actionChoice(undefined), null, 'gone (expired): nothing to offer')
  assert.equal(CHOICE_WORDS.kept, 'Kept on the slate.')
})

test('a Keep that kept nothing never reads Discarded: it says why, and has the agent\'s words to use after all', () => {
  const item = { id: 'i1', kind: 'update', nodeId: 'a', changes: { text: 'The agent\'s' }, state: 'refused', reason: WORDS_STAY }
  const action = { actionId: 'x', items: [item] }
  assert.equal(actionChoice(action), 'left')
  assert.equal(leftWords(action), `Nothing was kept. ${WORDS_STAY}`)
  assert.deepEqual(wordsLeftOut([action]), [{ nodeId: 'a', text: 'The agent\'s' }])
  const partly = { actionId: 'y', items: [item, { id: 'i2', kind: 'add', state: 'kept' }] }
  assert.equal(actionChoice(partly), 'mixed')
  assert.equal(leftWords(partly), `Partly kept on the slate. ${WORDS_STAY}`)
  // another reason: said, with no words to use; a real Discard stays what it was
  const locked = { actionId: 'z', items: [{ ...item, reason: 'The note is locked. Unlock it first.' }] }
  assert.equal(leftWords(locked), 'Nothing was kept. The note is locked. Unlock it first.')
  assert.deepEqual(wordsLeftOut([locked]), [])
  assert.equal(leftWords({ items: [{ state: 'discarded' }] }), 'Discarded.')
  // on the canvas: only what this Keep left out, before the list says so
  const waits = { ...action, items: [{ ...item, state: 'pending', reason: undefined }] }
  assert.deepEqual(wordsLeftOut([waits, partly], [{ actionId: 'x', itemId: 'i1', reason: WORDS_STAY }]), [{ nodeId: 'a', text: 'The agent\'s' }])
})

test('the panel\'s Keep and Discard are the canvas frame\'s Keep all / Discard all: one decide, one action, the same published list', () => {
  const listener = read('web/app/imports/ui/components/AgentPresenceListener.jsx')
  // the canvas frame's buttons and the panel's go through the same decide (suggestions.decide with the action id)
  assert.match(listener, /onKeepAll: \(actionId\) => decide\(shareId, \{ decision: 'keep', actionId \}, latest\.current\.actions\)/)
  assert.match(listener, /onDiscardAll: \(actionId\) => decide\(shareId, \{ decision: 'discard', actionId \}\)/)
  assert.match(listener, /export const decideSuggestions = decide\n/)
  const choice = read('web/app/imports/ui/components/SuggestionChoice.jsx')
  assert.match(choice, /await decideSuggestions\(shareId, \{ decision, actionId \}, actions\)/)
  assert.match(choice, /onClick=\{\(\) => choose\('keep'\)\}>Keep</)
  assert.match(choice, /onClick=\{\(\) => choose\('discard'\)\}>Discard</)
  // both read the action from agentSuggestions.forSlate: deciding in one place resolves the other
  assert.match(choice, /const \{ actions \} = useAgentSuggestions\(shareId\)/)
  assert.match(choice, /actionChoice\(actions\.find\(\(action\) => action\.actionId === actionId\)\)/)
})

test('Use this one offers Keep and Discard in the conversation and asks the canvas to bring the look into view', () => {
  const page = read('web/app/imports/ui/components/NativeCanvasConversation.jsx')
  assert.match(page, /const actionId=placedActionId\(placed\)/)
  assert.match(page, /\.\.\.\(actionId && \{suggestion:\{actionId\}\}\)/)
  assert.match(page, /if\(actionId\) revealSuggestion\(shareId,actionId\)/)
  assert.match(page, /: turn\.suggestion \? <SuggestionChoice shareId=\{shareId\} actionId=\{turn\.suggestion\.actionId\} \/>/)
  const looks = read('web/app/imports/ui/components/infographics/InfographicLooks.jsx')
  assert.match(looks, /const placed = await Meteor\.callAsync\('infographics\.create', input\)/)
  assert.match(looks, /onUsed\?\.\(index, placed\)/)
  // the canvas moves once the group is drawn, both when the drawing loads and when the list changes
  const listener = read('web/app/imports/ui/components/AgentPresenceListener.jsx')
  assert.match(listener, /ghosts\.current\.set\(latest\.current\.actions\)\n\s+revealRef\.current\(\)/)
  assert.match(listener, /ghosts\.current\?\.set\(actions\)\n\s+revealRef\.current\(\)/)
  assert.match(listener, /const next = suggestionView\(group,/)
  assert.equal(usedLookWords(1), 'Placed look B on the slate as a suggestion. Keep or discard it here or on the slate.')
  assert.equal(usedLookWords(0, { suggested: false }), 'Placed look A on the slate.')
})

test('what a Keep left out is said on the page, each reason once, whichever Keep it was', () => {
  assert.equal(notKeptWords({ kept: [1], refused: [] }), null)
  assert.equal(notKeptWords(undefined), null)
  const stay = 'Someone changed the words in a note since, so they stay.'
  assert.equal(notKeptWords({ refused: [{ reason: stay }, { reason: stay }, { reason: 'The note is no longer on the slate.' }] }), `${stay} The note is no longer on the slate.`)
  const listener = read('web/app/imports/ui/components/AgentPresenceListener.jsx')
  assert.match(listener, /asked\.then\(\(out\) => \{ const left = notKeptWords\(out\); if \(left\) window\.dispatchEvent/)
  assert.match(listener, /window\.addEventListener\(NOT_KEPT, left\)/)
  // (the agent's words are offered there, over the agent's panel. Played in words-on-press.spec.mjs)
  assert.match(listener, /<Portal><Snackbar open=\{Boolean\(told\)\}/)
})

test('a press that closes the agent\'s panel closes no notice: each that can stand over the slate then stays its time', () => {
  for (const file of ['AgentPresenceListener', 'presence/CornerPresence', 'CanvasToolbar', 'huddle/CollaborationHuddle', 'UndoRedoControls']) {
    const notices = read(`web/app/imports/ui/components/${file}.jsx`).split('<Snackbar').slice(1)
    assert.ok(notices.length, file)
    for (const notice of notices) assert.match(notice, /^[^;]*?onClose=\{\(_, reason\) => \{ if \(reason !== 'clickaway'\)/, file)
  }
})
