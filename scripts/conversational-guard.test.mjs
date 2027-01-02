// Conversational parity GUARD (owner, 2026-12-04: anything a person can do on the slate UI is also doable by plain
// conversation in Ask Slatebox, and by an outside agent over MCP, exec and the API). A new slate UI action cannot ship
// without a conversational path: these checks fail first.
//
// The registries it reads:
//   chat intents   web/app/imports/api/common/chat-intents/index.mjs INTENT_ROWS: every area's rows
//   slots          enterprise/common/places.mjs PLACES and each gallery card's places entries (the agent UI slots)
//   menus          scripts/conversational-parity.table.mjs ROWS: the slate menu, Present menu, toolbar, + Add,
//                  every slot entry and gallery card, each with its Ask intent and agent tool
//   slate UI calls the registry write actions the slate page's own code calls (the import graph of
//                  web/app/imports/ui/pages/Canvas.jsx; Ask Slatebox's own intents and cards are the
//                  conversational paths, so they are left out)
//
// The rules:
//   1. every chat intent names its action and declares its agent tool: an advertised MCP tool, or why only the
//      person can (personOnly + personOnlyReason)
//   2. every slot entry whose action is a registry action has an agent tool (or is person-only by design)
//   3. every menu row has a conversational plan; a row still waiting for its Ask path is listed in KNOWN_PENDING
//      by name (a new row cannot ship pending)
//   4. every registry write the slate UI calls is a menu row with an Ask path, or is listed below with why
//      (NOT_AN_ACTION, PERSON_DECIDES, OFF_SLATE, KNOWN_GAPS). A new call fails until it has a row or a reason.
// Every list is checked both ways: an entry that is no longer true (built, no longer called) fails too, so the
// lists only shrink. Never add to a list to make a check pass without the reason being true.
// Run: node --test scripts/conversational-guard.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PERSON_ONLY, fullRegistry, servedClient } from './advertised-surface.mjs'
import { BUILT_ROUTES, ROWS } from './conversational-parity.table.mjs'
import { GALLERY, NATIVE_CARDS, OWN_ADDRESS_CARDS } from '../enterprise/common/gallery.mjs'
import { PLACES } from '../enterprise/common/places.mjs'
import '../web/app/imports/api/common/chat-intents/studio-rows.mjs'
import { INTENT_ROWS } from '../web/app/imports/api/common/chat-intents/index.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
// with 3D on: its row is a row, though a server without it has neither the button nor the action
const registry = fullRegistry('cloud', { solids: true, sound: true })
const actions = new Map(registry.list().map((action) => [action.id, action]))
const typed = servedClient('cloud', { solids: true, sound: true }).typed
const tools = new Set(typed.map((tool) => tool.name))
// the advertised typed tool for a registry action (its tool.name, or the name the manifest derives)
const toolFor = new Map(typed.map((tool) => [tool.method, tool.name]))
// a step only the person's own screen takes (no registry action): Present here, undo and redo on this canvas
const CLIENT_STEP = /^(?:client|canvas)\./
const intentIds = new Set(INTENT_ROWS.map((row) => row.intent))
const ACTION_ID = /^[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*)+$/

// Rows of the menus table with no Ask path yet, by uiAction. Shrinks as each lands; a new row is never added here.
const KNOWN_PENDING = Object.freeze([
  'Record a walkthrough',
  'Custom shape',
  'Pause agents',
  'Pause a recipe',
  'Create a project',
  'Make a Gamma deck (suggested in Ask Slatebox)',
  'Review an integration\'s tools and allow changes',
])

// Registry writes the slate UI calls that are not a person's action on the slate (bookkeeping).
const NOT_AN_ACTION = Object.freeze({
  'audit.recordDownload': 'records that a file was downloaded (the audit log), after the download itself',
  'growth.prompt': 'records that a prompt was shown or dismissed',
  'agentTasks.update': 'an agent task\'s status, reported by the task panel as the agent works',
})
// The person's own decision, on purpose never an agent's (and Ask Slatebox shows the same card to click).
const PERSON_DECIDES = Object.freeze({
  'versions.putBack': 'the Versions panel\'s own Restore; in the conversation it is versions.restore, which has its row',
  'connectors.approve': 'approving an outside agent\'s change is the person\'s click on its card',
  'suggestions.decide': 'Keep or Discard on an agent\'s suggestions is the person\'s click (Ask Slatebox shows the same buttons)',
  'votes.cast': 'a vote is the person\'s own',
  'learn.requestCertificateMove': 'a student asks for their own certificates to move, in My learning',
  'learn.confirmCertificateMove': 'and says yes from their own email',
  'infographics.sendToCanva': 'an outward write to the person\'s Canva, from their click',
})
// Shared client modules the slate page imports also serve other pages (the library and its review queue,
// courses); those pages are not the slate UI. Each still has its agent tool (checked).
const OFF_SLATE = Object.freeze({
  'library.review.feature': 'library review queue',
  'learn.courseStep': 'course player (learn and course code is another workflow\'s)',
  'learn.markSeen': 'course player (learn and course code is another workflow\'s)',
  'learn.respond': 'course player (learn and course code is another workflow\'s)',
  'library.branch': 'library page', 'library.comment': 'library page', 'library.discard': 'library page',
  'library.saveDraft': 'library page', 'library.withdraw': 'library page',
  'library.review.approve': 'library review queue', 'library.review.open': 'library review queue',
  'library.review.refine': 'library review queue', 'library.review.reject': 'library review queue',
  'library.review.requestChanges': 'library review queue', 'library.review.unpublish': 'library review queue',
  'library.review.update': 'library review queue',
  'packages.import': 'My library (Upload a package) and Get more from the Slatebox library (Copy into my install)',
  'packages.setSync': 'Admin > Library (the Slatebox library switch and Cloud account)',
})
// Slate UI actions with an agent tool but no Ask Slatebox words yet. Each is a gap to close, not a reason.
const KNOWN_GAPS = Object.freeze({
  'classroom.post': 'Post to Classroom (Google developer preview: no customer use before GA)',
  'infographics.export': 'Export an infographic as a file',
  'media.lookup': 'Add a media note from a link',
  'presentations.notes.set': 'Speaker notes on a presentation step',
  'security.set': 'The security properties of a note or a line (the Security panel). Not who can open the slate: that is Share',
})

// The registry writes the slate page's own code calls: file → ids.
function slateUiWrites() {
  const EXT = ['', '.jsx', '.js', '.mjs', '/index.jsx', '/index.js', '/index.mjs']
  const resolveFrom = (from, spec) => {
    if (!spec.startsWith('.')) return null
    for (const ext of EXT) {
      const path = resolve(dirname(from), spec + ext)
      if (existsSync(path) && statSync(path).isFile()) return path
    }
    return null
  }
  // Ask Slatebox's intents and cards are the conversational paths themselves
  const conversational = (path) => /\/chat-intents\/|\/chat-cards\/|NativeCanvasConversation\.jsx$/.test(path)
  const seen = new Set()
  const queue = [resolve(root, 'web/app/imports/ui/pages/Canvas.jsx')]
  while (queue.length) {
    const file = queue.pop()
    if (seen.has(file)) continue
    seen.add(file)
    const source = readFileSync(file, 'utf8')
    for (const m of source.matchAll(/(?:import|from|import\()\s*\(?\s*['"]([^'"]+)['"]/g)) {
      const next = resolveFrom(file, m[1])
      if (next && /\/(web\/app\/imports|enterprise\/client|enterprise\/common)\//.test(next) && !conversational(next)) queue.push(next)
    }
  }
  const calls = new Map()
  for (const file of seen) {
    for (const m of readFileSync(file, 'utf8').matchAll(/\b(?:Meteor\.(?:callAsync|call|applyAsync|apply)|callAction|runChatAction|callKept|call)\(\s*['"]([a-z][\w]*(?:\.[\w]+)+)['"]/g)) {
      const action = actions.get(m[1])
      if (!action || action.kind !== 'write') continue
      if (!calls.has(m[1])) calls.set(m[1], new Set())
      calls.get(m[1]).add(relative(root, file))
    }
  }
  return { files: seen.size, calls }
}

test('1. every chat intent names its action and declares its agent tool (an advertised MCP tool, or why only the person can)', () => {
  assert.ok(INTENT_ROWS.length > 50, 'every area\'s rows are in INTENT_ROWS')
  const problems = []
  for (const row of INTENT_ROWS) {
    const label = row.intent || JSON.stringify(row).slice(0, 60)
    if (typeof row.intent !== 'string' || !/^[a-z][A-Za-z]*(\.[a-z][A-Za-z]*)*$/.test(row.intent)) problems.push(`${label}: no intent id`)
    if (!(typeof row.actionId === 'function' || (typeof row.actionId === 'string' && ACTION_ID.test(row.actionId)))) problems.push(`${label}: no action`)
    else if (typeof row.actionId === 'string' && !CLIENT_STEP.test(row.actionId) && !actions.has(row.actionId)) problems.push(`${label}: action ${row.actionId} is not in the registry`)
    if (!(typeof row.card === 'string' || row.card === null)) problems.push(`${label}: no card`)
    if (typeof row.match !== 'function' && !(Array.isArray(row.patterns) && row.patterns.length)) problems.push(`${label}: no words (match or patterns)`)
    const personOnly = Boolean(row.personOnly && row.personOnlyReason)
    if (row.mcpTool ? !tools.has(row.mcpTool) : !personOnly) problems.push(`${label}: ${row.mcpTool ? `MCP tool ${row.mcpTool} is not advertised` : 'no agent tool and no reason only the person can'}`)
  }
  assert.deepEqual(problems, [])
  assert.equal(new Set(INTENT_ROWS.map((row) => row.intent)).size, INTENT_ROWS.length, 'intent ids are unique')
})

test('2. every slot entry whose action is a registry action has an agent tool, or is person-only by design', () => {
  const problems = []
  const cards = [...new Map([...GALLERY, ...NATIVE_CARDS, ...OWN_ADDRESS_CARDS].map((card) => [card.id, card])).values()]
  let entries = 0
  for (const card of cards) {
    for (const entry of card.places ?? []) {
      entries++
      if (!PLACES[entry.place]) problems.push(`${card.id}.${entry.key}: slot ${entry.place} is not a place`)
      for (const id of [entry.action, entry.pick].filter((value) => typeof value === 'string' && actions.has(value))) {
        if (!toolFor.has(id) && !PERSON_ONLY.includes(id)) problems.push(`${card.id}.${entry.key}: ${id} has no advertised agent tool and is not person-only`)
      }
    }
  }
  assert.ok(entries > 5, 'the gallery declares slot entries')
  assert.deepEqual(problems, [])
})

test('3. every menu row has a conversational plan; only the listed rows still wait for their Ask path', () => {
  const askBuilt = (row) => (row.askIntent?.startsWith('route:') ? (BUILT_ROUTES[row.askIntent] ?? []).length > 0 : intentIds.has(row.askIntent))
  const problems = []
  const waiting = []
  for (const row of ROWS) {
    const handedOver = Boolean(row.personOnlyReason && row.handoff)
    if (!row.mcpTool && !handedOver) problems.push(`${row.uiAction}: no agent tool (mcpTool) and no person-only reason with a handoff`)
    if (row.mcpTool && !tools.has(row.mcpTool)) problems.push(`${row.uiAction}: MCP tool ${row.mcpTool} is not advertised`)
    if (!row.askIntent) problems.push(`${row.uiAction}: no Ask intent`)
    else if (!askBuilt(row)) waiting.push(row.uiAction)
  }
  assert.deepEqual(problems, [])
  const unlisted = waiting.filter((name) => !KNOWN_PENDING.includes(name))
  assert.deepEqual(unlisted, [], 'a slate UI action without an Ask path: add its chat-intents row (a new row cannot ship pending)')
  const built = KNOWN_PENDING.filter((name) => !waiting.includes(name))
  assert.deepEqual(built, [], 'built now (or gone): take it off KNOWN_PENDING')
})

test('4. every registry write the slate UI calls has a menu row with an Ask path, or a listed reason', (t) => {
  const { files, calls } = slateUiWrites()
  assert.ok(files > 100 && calls.size > 10, `the slate page's import graph was read (${files} files, ${calls.size} writes)`)
  const rowed = new Map(ROWS.filter((row) => row.actionId).map((row) => [row.actionId, row]))
  const listed = { ...NOT_AN_ACTION, ...PERSON_DECIDES, ...OFF_SLATE, ...KNOWN_GAPS }
  const uncovered = []
  for (const [id, where] of calls) {
    if (rowed.has(id) || Object.hasOwn(listed, id)) continue
    uncovered.push(`${id} (called in ${[...where].join(', ')}): add a row to scripts/conversational-parity.table.mjs with its Ask intent and MCP tool`)
  }
  assert.deepEqual(uncovered, [], 'a slate UI action with no conversational path')
  // the lists stay true: each is still called, none has a row, and OFF_SLATE / KNOWN_GAPS keep their agent tool
  const stale = Object.keys(listed).filter((id) => !calls.has(id)).map((id) => `${id} is no longer called from the slate UI: take it off the list`)
  const doubled = Object.keys(listed).filter((id) => rowed.has(id)).map((id) => `${id} has a menu row now: take it off the list`)
  const toolless = Object.keys({ ...OFF_SLATE, ...KNOWN_GAPS }).filter((id) => !toolFor.has(id)).map((id) => `${id} has no advertised agent tool`)
  assert.deepEqual([...stale, ...doubled, ...toolless], [])
  for (const [id, why] of Object.entries(KNOWN_GAPS)) t.diagnostic(`gap: ${id}: ${why} (agent tool ${toolFor.get(id)}; no Ask Slatebox words yet)`)
})

test('fixture: a new slate UI write with no row and no reason is caught', () => {
  const rowed = new Set(ROWS.map((row) => row.actionId))
  const listed = new Set(Object.keys({ ...NOT_AN_ACTION, ...PERSON_DECIDES, ...OFF_SLATE, ...KNOWN_GAPS }))
  const fake = 'slates.somethingNew'
  assert.equal(rowed.has(fake) || listed.has(fake), false)
  // and a new chat intent with no agent tool fails rule 1's own test
  const row = { intent: 'fake.thing', actionId: 'slates.copy', card: 'x', patterns: [/^x$/] }
  assert.equal(Boolean(row.mcpTool) || Boolean(row.personOnly && row.personOnlyReason), false)
})
