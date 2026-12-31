// A suggestion placed from the conversation (Compare looks' "Use this one") is brought into view on the canvas, and
// the conversation offers Keep and Discard for it, the same decision as the canvas frame's Keep all / Discard all
// (owner follow-up, 2026-12-03: G1 run 4 found the look placed off-screen, with Keep only behind the canvas pill).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { COLORS_STAY, PLACE_STAYS, WORDS_STAY, useWords, leftWords, notKeptWords, wordsLeftOut, CHOICE_WORDS, actionChoice, groupBox, placedActionId, suggestionView, wholePageCss } from '../web/app/imports/api/common/suggestion-view.mjs'
import { compile } from '../web/app/imports/api/common/infographics/compile.mjs'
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
  // where it stands and its colors: the agent's whole change to that note, under another name on the button
  const moved = { items: [{ id: 'm', kind: 'update', nodeId: 'b', changes: { x: 9, text: 'Hers' }, state: 'refused', reason: PLACE_STAYS }, { id: 'c', kind: 'update', nodeId: 'c', changes: { backgroundColor: '#ffcc00' }, state: 'refused', reason: COLORS_STAY }] }
  assert.deepEqual(wordsLeftOut([moved]), [{ nodeId: 'b', changes: { x: 9, text: 'Hers' } }, { nodeId: 'c', changes: { backgroundColor: '#ffcc00' } }])
  assert.equal(leftWords(moved), `Nothing was kept. ${PLACE_STAYS} ${COLORS_STAY}`)
  assert.deepEqual([useWords(wordsLeftOut([action])), useWords(wordsLeftOut([action, moved]))], ['Use the agent’s words', 'Use the agent’s version'])
  assert.equal(leftWords({ items: [{ state: 'discarded' }] }), 'Discarded.')
  // on the canvas: only what this Keep left out, before the list says so
  const waits = { ...action, items: [{ ...item, state: 'pending', reason: undefined }] }
  assert.deepEqual(wordsLeftOut([waits, partly], [{ actionId: 'x', itemId: 'i1', reason: WORDS_STAY }]), [{ nodeId: 'a', text: 'The agent\'s' }])
})

test('the panel\'s Keep and Discard are the canvas frame\'s Keep all / Discard all: one decide, one action, the same published list', () => {
  const listener = read('web/app/imports/ui/components/AgentPresenceListener.jsx')
  // the canvas frame's buttons and the panel's go through the same decide (suggestions.decide with the action id)
  assert.match(listener, /onKeepAll: \(actionId\) => decide\(shareId, \{ decision: 'keep', actionId \}, drawn\.current\)/)
  assert.match(listener, /onDiscardAll: \(actionId\) => decide\(shareId, \{ decision: 'discard', actionId \}\)/)
  assert.match(listener, /export const decideSuggestions = decide\n/)
  const choice = read('web/app/imports/ui/components/SuggestionChoice.jsx')
  assert.match(choice, /await decideSuggestions\(shareId, \{ decision, actionId \}, actions\)/)
  assert.match(choice, /onClick=\{\(\) => choose\('keep'\)\}>\{yes\}</)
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
  // the preview it replaces must not give the earlier view back on its way out: that hid the look just placed
  assert.match(page, /if\(actionId\) onStay\?\.\(\)\n\s*if\(actionId\) revealSuggestion/)
  assert.match(page, /: turn\.suggestion \? <SuggestionChoice shareId=\{shareId\} actionId=\{turn\.suggestion\.actionId\} \/>/)
  const looks = read('web/app/imports/ui/components/infographics/InfographicLooks.jsx')
  assert.match(looks, /const placed = await Meteor\.callAsync\('infographics\.create', input\)/)
  assert.match(looks, /onUsed\?\.\(index, placed\)/)
  // the canvas moves once the group is drawn, both when the drawing loads and when the list changes
  const listener = read('web/app/imports/ui/components/AgentPresenceListener.jsx')
  // drawn when the drawing code arrives and when the suggestions change: the view follows right after, both times
  assert.equal((listener.match(/showGhosts\(\)\n\s+revealRef\.current\(\)/g) || []).length, 2)
  // (what a Keep is about is what was drawn: drawGhosts keeps it)
  assert.match(listener, /function showGhosts\(\) \{[^}]*\n\s+drawGhosts\(withoutLanded\(latest\.current\.actions, landed\.current\)\)\n\s+\}/)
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
  assert.match(listener, /asked\.then\(\(out\) => \{ const left = notKeptWords\(out\) \?\? decidedBefore\(input, out, [^;]*\); if \(left\) window\.dispatchEvent/)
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

// ---------- a look that waits is one page (2026-12-24) ----------
const engine = createRequire(new URL('../web/app/package.json', import.meta.url))
test('an infographic that waits for Keep has one outline, around its page, and its notes look as they will', async () => {
  const { applyPlanToJSON } = await import(engine.resolve('slateboxjs/operations'))
  const { operations } = compile({ v: 1, lang: 'en', title: 'From cherry to cup', kicker: 'Coffee', keyMessage: 'How it is made', facts: [], sections: [
    { id: 'hero', kind: 'hero', data: { concept: 'coffee', mode: 'vector' } },
    { id: 's', kind: 'process', heading: 'Steps', data: { steps: [{ label: 'Pick' }, { label: 'Wash' }, { label: 'Roast' }] } }] }, { styleId: 'editorial', layout: 'stack', origin: { x: 0, y: 0 }, seed: 1 })
  const { nodes } = applyPlanToJSON({ options: { name: 'x' }, nodes: [] }, { message: 'm', operations }, { requireMatches: false }).slate
  const page = (actionId, state = 'pending') => ({ actionId, items: [
    ...nodes.map((node, i) => ({ id: `i${i}`, kind: 'add', state, nodeId: node.options.id, node })),
    { id: 'l1', kind: 'link', state, association: { id: 'line' } } ] })
  const css = wholePageCss([page('look-B')])
  // the outline of each note goes, and what offers to keep one word or icon alone; the frame around all of them is the engine's
  assert.match(css, /\[data-suggestion-group="look-B"\] \[data-suggestion-kind="add"\] \[data-suggestion-outline\]/)
  assert.match(css, /\[data-suggestion-hit\]\{display:none\}/)
  assert.doesNotMatch(css, /suggestion-frame|suggestion-all|suggestion-tag|suggestion-line/)
  for (const { options } of nodes) assert.ok(css.includes(`[data-agent-ghost="${options.id}"]`), options.id)
  assert.match(css, /\{opacity:1!important\}$/)

  // everything else an agent suggests is as it was: plain notes, notes beside an infographic's, a change, what is decided
  const plain = { id: 'p', kind: 'add', state: 'pending', nodeId: 'n1', node: { options: { id: 'n1', text: 'Idea' } } }
  assert.equal(wholePageCss([{ actionId: 'a', items: [plain] }]), '')
  assert.equal(wholePageCss([{ ...page('a'), items: [...page('a').items, plain] }]), '')
  assert.equal(wholePageCss([{ actionId: 'a', items: [{ id: 'u', kind: 'update', state: 'pending', nodeId: 'n1', changes: { text: 'x' } }] }]), '')
  assert.equal(wholePageCss([page('a', 'kept')]), '')
  assert.equal(wholePageCss([]), '')
  // nothing that could end the rule gets into it
  assert.equal(wholePageCss([page('a"]{}*{display:none}')]), '')

  // these are the engine's own names for them, and the page puts the rules there
  const built = readFileSync(engine.resolve('slateboxjs/suggestions'), 'utf8')
  for (const name of ['data-suggestion-group', 'data-suggestion-kind', 'data-suggestion-outline', 'data-suggestion-hit', 'data-suggestion-frame', 'data-agent-ghost']) assert.ok(built.includes(name), name)
  assert.match(read('web/app/imports/ui/components/AgentPresenceListener.jsx'), /const css = useMemo\(\(\) => wholePageCss\(actions\), \[actions\]\)[\s\S]{0,80}<style data-whole-page-suggestions="">\{css\}<\/style>/)
})

test('a preview that was charged as it was shown says so above Keep, and to a voice session', () => {
  const page = read('web/app/imports/ui/components/NativeCanvasConversation.jsx')
  const board = read('web/app/imports/ui/components/workshop/WorkshopConversation.jsx')
  // with the preview, as the server sent it (preview-shown.test.mjs), beside a board as on a drawing
  assert.match(page, /const charged=draft\?\.charged \|\| ''/)
  assert.match(board, /const charged = drawing\?\.charged \|\| ''/)
  // beside Keep, never in the part that scrolls: in the panel's box (preview-shown.test.mjs), and on the board's own bar
  assert.match(page, /<PreviewBar [^\n]*check=\{check\}[^\n]*charged=\{charged\}/)
  assert.match(page, /<KeepRow check=\{check\} charged=\{charged\}/)
  assert.match(board, /<KeepRow check=\{waits\.check\} charged=\{waits\.charged\}/)
  for (const one of [page, board]) assert.ok(!one.includes('data-preview-charged'))
  assert.match(board, /<PreviewBar [^\n]*check=\{waits\.check\} charged=\{waits\.charged\}/)
  assert.match(page, /extra:\[[^\n]*,d\.charged\]\.filter\(Boolean\)/)
  assert.match(board, /extra: \[[^\n]*, d\.charged\]\.filter\(Boolean\)/)
  // the server never charges for one it only made ready: one place does, as it sends it
  const method = read('web/app/server/methods/canvas-conversation.js')
  assert.equal(method.split('plans?.shown').length, 2)
  assert.ok(method.indexOf("async 'canvasConversation.shown'") < method.indexOf('plans?.shownAll?.(p.planIds)') && method.indexOf('plans?.shownAll?.(p.planIds)') < method.indexOf("async 'canvasConversation.discard'"))
})
