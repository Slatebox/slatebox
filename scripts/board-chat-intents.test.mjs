// A board's or workshop's chat takes the same actions in words as the slate's own Ask Slatebox (owner, 2026-12-04:
// everything is conversational, everywhere). Found on TEST: on the "This week" board, "connect PostHog" drafted a
// "PostHog" card with Keep and Discard, and "download as PDF" was refused ("no PDF export in this editor"), because
// the board chat sent every message to the board editor. Now WorkshopConversation.jsx submit() reads the one router
// order (chat-intents/route.mjs) before any board edit or drawing, and shows the router's card (RoutedIntentCard).
// Run: node --test scripts/board-chat-intents.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createLaneWorkshop } from 'slateboxjs/workshops/model'
import { INVITE_CARDS, NATIVE_CARDS } from '../enterprise/common/gallery.mjs'
import { CONNECT_ONLY_CARDS } from '../enterprise/common/connect-targets.mjs'
import { ROUTE_ORDER, routeChatIntent, storedRouted } from '../web/app/imports/api/common/chat-intents/route.mjs'
import { storedIntent } from '../web/app/imports/api/common/chat-intents/index.mjs'
import { proposeLaneReply } from '../web/app/imports/api/common/lane-conversation.mjs'
// the board's rule, appearance and grid sentences, as WorkshopConversation loads them (loadGrammar) before routing
import '../web/app/imports/api/common/board-chat.mjs'

// the import sources read the app's absolute imports: the same resolver test:enterprise uses, before loading them
await import('./enterprise-resolve.mjs')
const { chatImportSources } = await import('../enterprise/client/places/chat-import-sources.mjs')
const seen = new Set()
const vendors = [...INVITE_CARDS, ...NATIVE_CARDS, ...CONNECT_ONLY_CARDS].filter((card) => !seen.has(card.id) && seen.add(card.id))
const board = createLaneWorkshop()
// What a signed-in board page on Cloud knows (chatIntentRoute.js): import sources, rooms, Live, places, the gallery.
// boardOwns: WorkshopConversation's boardReads (the board's own sentences read the words, with no AI call)
const boardReads = (words) => { try { proposeLaneReply(board, words, null, { by: 'Ana' }); return true } catch { return false } }
const here = { importSources: chatImportSources(), rooms: true, live: true, places: true, vendors, shareId: 'slate-1', integrations: true, board, boardOwns: boardReads }
const read = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')

// Each phrase the router knows, said on a board: [phrase, kind, intent]
const ON_A_BOARD = [
  ['connect PostHog', 'intent', 'integrations.connect'],
  ['connect to Linear', 'intent', 'integrations.connect'],
  ["what's connected", 'intent', 'integrations.list'],
  ['import from Canva', 'import', 'import.pick'],
  ['import a file', 'import', 'import.file'],
  ['download as PDF', 'intent', 'export.download'],
  ['export to Canva', 'intent', 'export.saveTo'],
  ['give me the Mermaid', 'intent', 'export.mermaid'],
  ['share with x@example.com as viewer', 'sharePresent', 'share.email'],
  ['copy the link', 'sharePresent', 'share.copyLink'],
  ['present to everyone', 'sharePresent', 'present.everyone'],
  ['make a presentation', 'sharePresent', 'present.create'],
  ['start a huddle', 'sharePresent', 'huddle.start'],
  ['open a room', 'sharePresent', 'rooms.open'],
  ['start Slatebox Live', 'sharePresent', 'live.start'],
  ['start a vote', 'facilitation', 'vote.start'],
  ['set a timer for 5 minutes', 'facilitation', 'timer.set'],
  ['start a private ideas round', 'facilitation', 'ideas.start'],
  ['delete this slate', 'facilitation', 'slate.delete'],
  ['add a comment: looks good', 'facilitation', 'comments.add'],
  ['show versions', 'facilitation', 'versions.list'],
  ['undo', 'facilitation', 'undo'],
]

test('each router phrase on a board answers with the router\'s card, never a board edit', () => {
  for (const [phrase, kind, intent] of ON_A_BOARD) {
    const routed = routeChatIntent(phrase, here)
    assert.ok(routed, `${phrase}: no card on a board`)
    assert.equal(routed.kind, kind, phrase)
    assert.equal(routed.match.intent, intent, phrase)
    // the router's card, the same one Ask Slatebox shows on a plain slate (same match, no board context)
    const slate = routeChatIntent(phrase, { ...here, board: undefined, boardOwns: undefined })
    assert.deepEqual({ kind: slate.kind, intent: slate.match.intent, card: slate.match.card ?? null }, { kind, intent, card: routed.match.card ?? null }, phrase)
  }
})

test('before this, the board\'s own sentences could not read them, so they went on to the board editor\'s agent', () => {
  for (const [phrase] of ON_A_BOARD.slice(0, 9)) {
    assert.throws(() => proposeLaneReply(board, phrase, null, { by: 'Ana' }), (err) => err.code === 'not-understood' || err.code === 'drawing', phrase)
  }
})

test('the board\'s own edits are never taken by the router', () => {
  for (const phrase of ['add three cards to Later', 'make this card red', 'color this blue', 'add a note here', 'turn this into a note',
    'move Third to Done', 'rename Later to Someday', 'add a lane called Blocked', 'limit Doing to 3 cards', 'what can this do?', 'add a retro'])
    assert.equal(routeChatIntent(phrase, here), null, phrase)
})

test('a slate control the board reads itself stays the board\'s (its grid lines, its lanes\' colors); connect and share never do', () => {
  for (const phrase of ['turn on the grid', 'set the background to blue', 'hide the grid']) {
    assert.ok(boardReads(phrase), `${phrase} is a board sentence`)
    assert.equal(routeChatIntent(phrase, here), null, phrase)
    assert.equal(routeChatIntent(phrase, { ...here, board: undefined, boardOwns: undefined })?.kind, 'facilitation', `${phrase} on a plain slate is a slate setting`)
  }
  const greedy = { ...here, boardOwns: () => true }
  for (const phrase of ['connect PostHog', 'download as PDF', 'share with x@example.com as viewer', 'import from Canva', 'present to everyone'])
    assert.ok(routeChatIntent(phrase, greedy), `${phrase} always routes`)
})

test('a grid sheet keeps its own print and PDF (grid-chat.mjs); connect and share still route there', () => {
  const grid = { ...board, kind: 'grid' }
  assert.equal(routeChatIntent('download as PDF', { ...here, board: grid }), null)
  assert.equal(routeChatIntent('export a PDF', { ...here, board: grid }), null)
  assert.equal(routeChatIntent('connect PostHog', { ...here, board: grid }).match.intent, 'integrations.connect')
  assert.equal(routeChatIntent('share with x@example.com as viewer', { ...here, board: grid }).kind, 'sharePresent')
})

test('the board chat reads the router after feedback and before the library, the board pick, any board edit and any drawing', () => {
  const src = read('imports/ui/components/workshop/WorkshopConversation.jsx')
  const body = src.slice(src.indexOf('async function submit('))
  const at = (marker) => { const i = body.indexOf(marker); assert.ok(i >= 0, marker); return i }
  const route = at('intentRouter.current.route(said, { board: model, boardOwns: boardReads })')
  assert.ok(at('await loadGrammar()') < route, 'the board\'s sentences are loaded before routing')
  assert.ok(at('isFeedbackRequest(said)') < route, 'feedback first')
  for (const later of ['lib?.catalogAddRequest(said)', 'pickBoard(boards, said', 'await drawOnSlate(said)', 'await propose(message, target)'])
    assert.ok(route < at(later), `router before ${later}`)
  // its cards are the slate's own: the routed turn renders RoutedIntentCard, which uses Ask Slatebox's card modules
  assert.match(src, /<RoutedIntentCard routed=\{turn\.routed\}/)
  const card = read('imports/ui/components/chat-cards/RoutedIntentCard.jsx')
  for (const shared of ["import('./index')", "from './share-present'", "from './facilitation-cards.jsx'", "from './import-cards.jsx'"]) assert.ok(card.includes(shared), shared)
})

test('the slate\'s Ask Slatebox reads the same four matchers in the router\'s order', () => {
  const src = read('imports/ui/components/NativeCanvasConversation.jsx')
  const body = src.slice(src.indexOf('async function ask('))
  const calls = { import: 'matchImportIntent(message', sharePresent: 'matchSharePresent(message', facilitation: 'matchFacilitationIntent(message', intent: 'matchChatIntent(message' }
  const order = ROUTE_ORDER.map((kind) => body.indexOf(calls[kind]))
  assert.ok(order.every((i) => i >= 0), JSON.stringify(order))
  assert.deepEqual([...order].sort((a, b) => a - b), order)
  // and it shows an import card through the shared ChatCardTurn
  assert.match(src, /import \{ChatCardTurn\} from '\.\/chat-cards\/RoutedIntentCard\.jsx'/)
})

test('a routed turn\'s card is kept on the device only in its checked shape', () => {
  const connect = routeChatIntent('connect PostHog', here).match
  assert.equal(storedRouted({ type: 'intent', intent: connect }, storedIntent).intent.intent, 'integrations.connect')
  assert.deepEqual(storedRouted({ type: 'sharePresent', match: { intent: 'share.email', params: { email: 'x@example.com', role: 'read' } } }, storedIntent),
    { type: 'sharePresent', match: { intent: 'share.email', params: { email: 'x@example.com', role: 'read' }, typed: true } })
  assert.equal(storedRouted({ type: 'card', card: { kind: 'vote-timer' } }, storedIntent).card.kind, 'vote-timer')
  assert.equal(storedRouted({ type: 'link', shareId: '../evil' }, storedIntent), null)
  assert.equal(storedRouted({ type: 'card', card: { kind: 'x', blob: 'a'.repeat(30000) } }, storedIntent), null)
  assert.equal(storedRouted({ type: 'script' }, storedIntent), null)
  assert.equal(storedRouted(null, storedIntent), null)
})
