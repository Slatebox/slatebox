// Ask Slatebox as one piece with the designs (2026-12-24): a design beside a board, a preview with nothing in it, a short answer
// with nothing to answer, a guest told to sign in, and a page in the middle of a phone. Pure parts.
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { besideBoard, intoBoard } from '../web/app/imports/api/common/design/beside-board.mjs'
import { NOTHING_MADE, drawingHeading, previewIsEmpty } from '../web/app/imports/api/common/conversation-preview.mjs'
import { answersOnly } from '../web/app/imports/api/common/short-answers.mjs'
import { overDesign } from '../web/app/imports/api/common/corner-dock.mjs'
import { askDraft, dropAskDraft, hasAskDraft, keepAskDraft } from '../web/app/imports/api/client/ask-draft.mjs'
import { agentPressHere, draftingRefusal } from '../web/app/imports/api/common/native-canvas-conversation.mjs'
import { refusalErrorArgs } from '../web/app/server/metering/refusal-pay.mjs'
import { inClear, showPage } from '../web/app/imports/ui/common/showPage.mjs'
import { designsOnScreen } from '../web/app/imports/ui/common/designsOnScreen.mjs'
import { matchSharePresent } from '../web/app/imports/api/common/chat-intents/share-present.mjs'

const boards = [{ model: { title: 'Sprint plan', lanes: [{ id: 'a', label: 'To do' }, { id: 'b', label: 'Doing' }, { id: 'c', label: 'Done' }], cards: [{ id: '1', title: 'Offsite', laneId: 'a' }, { id: '2', title: 'Flyer', laneId: 'a' }], items: [] } }]
const reads = (text) => /^(?:move|add|rename|delete)\b/i.test(text)
const about = (text, more = {}) => besideBoard(text, { boards, reads, ...more })

test('a new design is made beside the board, also with cards of the same name on it', () => {
  for (const text of ['make a flyer for our team offsite, April 9, Pine Lodge', 'make a birthday card for Mia', 'a wedding invitation for Wren and Otis']) assert.equal(about(text), 'make', text)
  assert.equal(about('make a flyer for the summer fair', { choosing: true }), 'talk', 'the choice that waits answers first')
})

test('sentences about the board go to the board, also while a design is spoken about', () => {
  const board = ['add a card called Flyer to Done', 'move Flyer to Done', 'rename the board to Launch', 'add a lane called Review', 'what is on this board?', 'make a poster in the Doing column', 'add three cards about risks to To do']
  for (const text of board) for (const state of [{}, { selected: true }, { talking: true }, { choosing: true }]) assert.equal(about(text, state), null, `${text} ${JSON.stringify(state)}`)
  assert.equal(intoBoard('make a poster in Doing', boards), true)
})

test('a change is the design\'s only while one is spoken about; a held board is the board\'s', () => {
  for (const text of ['make it warmer', 'make the headline bigger', 'the third one', 'undo']) {
    assert.equal(about(text), null, text)
    for (const state of [{ selected: true }, { talking: true }, { choosing: true }]) assert.equal(about(text, state), 'talk', text)
    assert.equal(about(text, { talking: true, held: true }), null, text)
  }
})

test('a preview with nothing in it is told from one with something', () => {
  const none = { mode: 'draw', labels: [], links: 0, changes: [], removed: [], canvas: { nodes: [], links: [], changed: [] } }
  assert.equal(previewIsEmpty(none), true)
  assert.equal(previewIsEmpty({ mode: 'draw' }), true)
  for (const some of [{ labels: ['Plan'] }, { links: 1 }, { changes: [{}] }, { removed: [{}] }, { canvas: { nodes: [{}] } }, { canvas: { changed: [{}] } }, { canvas: { workshop: {} } }, { reply: 'Yes.' }, { component: {} }, { picker: {} }, { imported: {} }, { mode: 'play' }]) assert.equal(previewIsEmpty({ ...none, ...some }), false, JSON.stringify(some))
  assert.match(NOTHING_MADE, /nothing to keep/)
  assert.doesNotMatch(drawingHeading({ labels: [], canvas: { nodes: [{}] } }), /\b0 notes/)
})

test('a short answer is an answer, never the words of a note', () => {
  for (const text of ['the third one', 'yes please', 'that one', 'both', 'keep it', 'another one', 'I like the second one', 'do it', 'the blue one.', 'use option 2']) assert.equal(answersOnly(text), true, text)
  for (const text of ['Sprint one', 'next steps', 'the first release', 'top priorities', 'the third quarter plan', 'take the train', 'one more thing to ask Sam']) assert.equal(answersOnly(text), false, text)
})

test('invite the team is Share, as invite people is; a sentence that starts with it is not', () => {
  for (const text of ['invite the team', 'invite my team to this slate', 'Invite everyone.', 'invite a teammate to edit']) assert.equal(matchSharePresent(text)?.intent, 'share.invite', text)
  for (const text of ['invite the team to lunch on Friday', 'invite everyone to the offsite, April 9']) assert.notEqual(matchSharePresent(text)?.intent, 'share.invite', text)
})

test('a guest told to sign in: the refusal says so, for the button right under it', () => {
  for (const aiOn of [true, false]) assert.equal(draftingRefusal({ selfHosted: true, guest: true, aiOn }).signIn, true)
  assert.equal(draftingRefusal({ selfHosted: true, guest: false }).signIn, undefined, 'a member is not told to sign in')
  assert.deepEqual(refusalErrorArgs({ error: 'drafting-off', reason: 'Sign in to use it.', signIn: true }), ['drafting-off', 'Sign in to use it.', { signIn: true }])
  assert.deepEqual(refusalErrorArgs({ error: 'busy', reason: 'Wait.' }), ['busy', 'Wait.', undefined])
})

test('their words wait for them on this slate, once, and not for long', () => {
  const held = new Map()
  globalThis.localStorage = { getItem: (k) => held.get(k) ?? null, setItem: (k, v) => held.set(k, v), removeItem: (k) => held.delete(k) }
  try {
    keepAskDraft('one', ' make a flyer ', 1000)
    assert.equal(hasAskDraft('one', 2000), true)
    assert.equal(hasAskDraft('two', 2000), false)
    assert.equal(askDraft('two', 2000), '')
    dropAskDraft('two', 'make a flyer', 2000)
    assert.equal(askDraft('one', 2000), 'make a flyer')
    dropAskDraft('one', 'other words', 2000)
    assert.equal(askDraft('one', 2000), 'make a flyer', 'only the words that stand in the field')
    dropAskDraft('one', 'make a flyer', 2000)
    assert.equal(askDraft('one', 2000), '')
    keepAskDraft('one', 'late', 1000)
    assert.equal(askDraft('one', 1000 + 31 * 60 * 1000), '')
    dropAskDraft('two', '', 1000 + 31 * 60 * 1000)
    assert.equal(held.size, 0, 'old words do not stay')
    keepAskDraft('one', '  ')
    assert.equal(hasAskDraft('one'), false)
  } finally { delete globalThis.localStorage }
})

test('a growth card waits while it would lie over a design', () => {
  const at = { dockBottom: 830, innerWidth: 1440 }
  assert.equal(overDesign({ ...at, pages: [{ left: 200, top: 100, right: 700, bottom: 800 }] }), true)
  assert.equal(overDesign({ ...at, pages: [{ left: 400, top: 100, right: 900, bottom: 800 }] }), false)
  assert.equal(overDesign({ ...at, pages: [{ left: 20, top: 100, right: 300, bottom: 600 }] }), false)
  assert.equal(overDesign(at), false)
})

/** A phone's canvas, 390 x 723 under an 84 px header, with Undo over its lower left and the zoom buttons over its lower right. */
function phone(view) {
  const box = (left, top, width, height) => ({ getBoundingClientRect: () => ({ left, top, right: left + width, bottom: top + height, width, height }) })
  const el = { clientWidth: 390, clientHeight: 723, getBoundingClientRect: () => ({ left: 0, top: 84, right: 390, bottom: 807 }), ownerDocument: { querySelectorAll: () => [box(12, 700, 42, 84), box(336, 640, 42, 140)] } }
  const zoom = () => 390 / view.width
  return { element: el, getZoom: zoom, canvas: { viewbox: () => view }, worldToClient: ({ x, y }) => ({ x: (x - view.x) * zoom(), y: 84 + (y - view.y) * zoom() }), fitToWidth: (r) => { Object.assign(view, r) } }
}
test('a page shown on a phone stands in the middle, clear of Undo and the zoom buttons', () => {
  for (const [width, height] of [[480, 672], [1080, 1350], [1080, 1920], [1920, 640]]) {
    const engine = phone({ x: 0, y: 0, width: 390, height: 723 }), page = { x: 50, y: 70, width, height }
    showPage(engine, page)
    const a = engine.worldToClient({ x: 50, y: 70 }), b = engine.worldToClient({ x: 50 + width, y: 70 + height })
    assert.ok(Math.abs(a.x - (390 - b.x)) < 1, `${width}x${height}: ${a.x} and ${390 - b.x}`)
    assert.equal(inClear(engine, page), true, `${width}x${height}`)
  }
})

test('the pages on the screen, and nothing else', () => {
  const engine = { worldToClient: ({ x, y }) => ({ x: x * 2, y: y * 2 }), getAllNodes: () => [{ options: { id: 'n', xPos: 0, yPos: 0, width: 9, height: 9 } }, { options: { id: 'p', page: { size: 'a4' }, xPos: 10, yPos: 20, width: 100, height: 50 } }] }
  assert.deepEqual(designsOnScreen(engine), [{ left: 20, top: 40, right: 220, bottom: 140 }])
  assert.deepEqual(designsOnScreen(null), [])
})

test('Draft from this brief is offered to a guest only where guests have the agent: on a server with a meter', () => {
  assert.deepEqual([[true, true], [true, false], [false, true], [false, false]].map(([guest, metered]) => agentPressHere({ guest, metered })), [true, false, true, true])
  const pane = readFileSync(new URL('../web/app/imports/ui/components/NativeCanvasConversation.jsx', import.meta.url), 'utf8')
  assert.match(pane, /agentPressHere\(\{guest:Meteor\.user\(\)\?\.isAnonymous===true,metered:Meteor\.settings\.public\?\.metered===true\}\) &&\s*<Answers items=\{\[\{label:'Draft from this brief'/)
})
