// Agent starters (growth tick 10): a guest's own slate that opened filled (a library copy, an example, a template)
// shows two or three agent requests that fit it, once per slate, never on a phone, over Ask Slatebox or Live; one click
// sends it through Ask Slatebox on the free agent allowance, and the growth funnel counts "starter shown" and "used".
// imports/api/common/agent-starters.mjs, ui/components/AgentStarters.jsx.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import 'slateboxjs/workshops/behaviour'
import 'slateboxjs/workshops/rules'
import { catalogAddRequest, catalogPreset } from 'slateboxjs/catalog'
import { catalogSamples as samples } from 'slateboxjs/workshops/samples'
import {
  BOARD_CASES, KEEPS_TASKS, ORIGINS, STARTER_COPY, STARTER_SHOWN, STARTER_USED, agentStarters, slateTexts, slateTheme, starterOrigin, starterPlace,
  starterSeenKey, startersDue,
} from '../web/app/imports/api/common/agent-starters.mjs'
import { libraryTurn } from '../web/app/imports/api/common/library.mjs'
import { isRecipeRequest, needsDrafting, nativeRequestKind } from '../web/app/imports/api/common/native-canvas-conversation.mjs'
import { noteRequest } from '../web/app/imports/api/common/note-requests.mjs'
import { asksWhatElse } from '../web/app/imports/api/common/board-focus.mjs'
import { proposeLaneReply } from '../web/app/imports/api/common/lane-conversation.mjs'
import { proposeDirectMapEdit } from '../web/app/imports/api/common/map-direct-edits.mjs'
import '../web/app/imports/api/common/board-chat.mjs'
import { AGENT_STEPS, SIDE_STEPS, STARTER_STEPS, STARTER_STEP_LABELS, STEPS } from '../web/app/imports/api/common/growth.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const note = (text, extra = {}) => ({ options: { text, ...extra } })
const board = (itemId, title) => ({ options: { name: title }, nodes: [], creative: { model: { kind: 'workshop' } }, libraryOrigin: { itemId, kind: 'component', title } })

test('where a slate came from: library copies and slates that open with notes get starters', () => {
  assert.equal(starterOrigin(board('builtin-launch-plan', 'Launch plan')), 'library-board')
  assert.equal(starterOrigin({ options: {}, nodes: [note('a')], libraryOrigin: { kind: 'presentation', itemId: 'builtin-presentation-first-month' } }, { openNotes: 71 }), 'library-presentation')
  assert.equal(starterOrigin({ options: {}, nodes: [note('a')], libraryOrigin: { kind: 'slate', itemId: 'eFsvk' } }, { openNotes: 5 }), 'library-slate')
  // an example or a template: no library mark, but it opened with notes
  assert.equal(starterOrigin({ options: { name: 'What still works when sign-in fails' }, nodes: [note('a')] }, { openNotes: 6 }), 'filled')
})

test('a blank slate gets no starters (it opens on Ask Slatebox\'s "What are you working on?" instead)', () => {
  // Chosen over generic starters: a blank slate already opens Ask Slatebox with the library's first turn and its cards,
  // and a request about "this slate" has nothing there to work on, so a generic starter would compete with that first
  // turn and could only fail. The data (tick 8/9) is about filled slates left untouched, not blank ones.
  const blank = { options: { name: 'Untitled slate', description: '', templatePrompt: '' }, nodes: [] }
  assert.equal(starterOrigin(blank, { openNotes: 0 }), null)
  assert.deepEqual(agentStarters({ origin: starterOrigin(blank, { openNotes: 0 }) }), [])
  assert.equal(startersDue({ guest: true, own: true, origin: starterOrigin(blank, { openNotes: 0 }) }), false)
  // a slate of comments only is blank too
  const comments = { options: {}, nodes: [note('hi', { isComment: true })] }
  assert.equal(starterOrigin(comments, { openNotes: slateTexts(comments).length }), null)
  // a board the guest made themselves (no library mark) is not a copy either
  assert.equal(starterOrigin({ options: { name: 'Untitled workshop' }, nodes: [], creative: { model: { kind: 'workshop' } } }), null)
})

test('slates that already lead to the agent keep what they have; full-page boards have no conversation', () => {
  const filled = { nodes: [note('a')], libraryOrigin: { kind: 'slate' } }
  assert.equal(starterOrigin({ ...filled, options: { firstRun: { starters: [{ text: 'x' }] } } }, { openNotes: 1 }), null)
  assert.equal(starterOrigin({ ...filled, options: { creationBrief: 'Collect receipts → Review → Pay out' } }, { openNotes: 3 }), null)
  assert.equal(starterOrigin({ ...filled, options: {}, library: { mode: 'build' } }, { openNotes: 1 }), null)
  for (const kind of ['listening-room', 'focus-darkroom', 'offline-handoff', 'moon-gallery']) {
    assert.equal(starterOrigin({ options: {}, nodes: [], creative: { model: { kind } }, libraryOrigin: { kind: 'slate' } }), null, kind)
  }
  assert.equal(starterOrigin(null), null)
})

test('starters fit the slate: a board\'s own case, a plan\'s risks, a deck or a drawing by what it is about', () => {
  const ids = (list) => list.map((item) => item.id)
  const hiring = agentStarters({ origin: 'library-board', itemId: 'builtin-hiring-plan', title: 'Hiring plan' })
  assert.deepEqual(hiring.map((item) => item.text), ['Fill this in for hiring two engineers', 'Add three risks to this plan', 'What should I add to this board?'])
  // a retro is not a plan: no risks
  assert.deepEqual(ids(agentStarters({ origin: 'library-board', itemId: 'builtin-retro', title: 'Retro' })), ['fill', 'what-to-add'])
  // a community board we have no case for: an example card in each lane
  assert.deepEqual(ids(agentStarters({ origin: 'library-board', itemId: 'abc123', title: 'Kitchen rota' })), ['example-cards', 'what-to-add'])
  assert.deepEqual(ids(agentStarters({ origin: 'library-board', itemId: 'abc123', title: 'Q1 plan' })), ['example-cards', 'risks', 'what-to-add'])
  // the library's decks, by name
  assert.deepEqual(ids(agentStarters({ origin: 'library-presentation', title: 'Launch day war room' })), ['risks', 'next-steps', 'summary'])
  assert.deepEqual(ids(agentStarters({ origin: 'library-presentation', title: 'The 41-minute checkout outage' })), ['follow-ups', 'takeaways', 'summary'])
  assert.deepEqual(ids(agentStarters({ origin: 'library-presentation', title: 'Why trials stall: 212 answers' })), ['follow-ups', 'takeaways', 'summary'])
  assert.deepEqual(ids(agentStarters({ origin: 'library-slate', title: 'Pro/Con Analysis', texts: ['Advantages', 'Disadvantages'] })), ['options', 'strongest', 'summary'])
  // a name that says nothing: the notes say what it is about
  assert.equal(slateTheme('A river in three rooms', ['Upstream', 'Weir', 'Estuary']), 'other')
  assert.equal(slateTheme('Customer file walkthrough', ['Lessons from the import', 'Findings']), 'review')
  assert.deepEqual(ids(agentStarters({ origin: 'filled', title: 'A river in three rooms', texts: ['Upstream'] })), ['build-on', 'missing', 'summary'])
  // always two or three, never more
  for (const origin of ORIGINS) for (const title of ['', 'Plan', 'Decision', 'Outage', 'River']) {
    for (const itemId of [null, ...Object.keys(BOARD_CASES)]) {
      const list = agentStarters({ origin, itemId, title })
      assert.ok(list.length >= 2 && list.length <= 3, `${origin} ${itemId} ${title}: ${list.length}`)
      assert.equal(new Set(ids(list)).size, list.length)
    }
  }
  assert.deepEqual(agentStarters({ origin: 'nonsense' }), [])
})

// Every request a starter can send, on any slate.
const everyText = () => {
  const texts = new Set()
  for (const origin of ORIGINS) for (const title of ['', 'Plan', 'Decision', 'Outage', 'River']) {
    for (const itemId of [null, ...Object.keys(BOARD_CASES)]) for (const map of [false, true]) for (const item of agentStarters({ origin, itemId, map, title })) texts.add(item.text)
  }
  return [...texts]
}

test('each starter is a request the agent drafts: never notes typed out, a board, a workshop, a recipe or a library entry', () => {
  const texts = everyText()
  assert.ok(texts.length >= 20)
  for (const text of texts) {
    assert.equal(needsDrafting(text), true, text)
    assert.equal(nativeRequestKind(text), 'draw', text)
    assert.equal(isRecipeRequest(text), false, text)
    assert.equal(noteRequest(text), null, text)
    assert.equal(catalogAddRequest(text), null, text)
    assert.equal(libraryTurn(text), null, text)
    assert.equal(asksWhatElse(text), false, text)
    assert.doesNotMatch(text, /\bAI\b/, text)
  }
})

// What WorkshopConversation reads first: a map's own sentences (proposeDirectMapEdit), else the board's (proposeLaneReply).
// Only "not understood" (or "notes for the slate") goes on to the agent.
function boardReads(model, text) {
  try {
    if (model.lanes[0].station) proposeDirectMapEdit(model, text)
    else proposeLaneReply(model, text, null, { by: 'Ada' })
  } catch (error) { return error.code ?? error.message }
  return 'read by the board'
}

test('on each library board, its starters are not one of the board\'s own sentences: they go to the agent', () => {
  for (const itemId of Object.keys(BOARD_CASES)) {
    const preset = catalogPreset(itemId.replace(/^builtin-/, ''), undefined, samples)
    assert.ok(preset, `${itemId} is in the library`)
    const model = validateWorkshop(preset)
    const map = Boolean(model.lanes[0].station)
    for (const item of agentStarters({ origin: 'library-board', itemId, map, title: model.title })) {
      const code = boardReads(model, item.text)
      assert.ok(['not-understood', 'drawing'].includes(code), `${itemId}: "${item.text}" (${code})`)
    }
  }
  // a board we have no case for (a community one), a map or lanes: its generic starters go to the agent too
  for (const id of ['decision-path', 'retro', 'launch-plan']) {
    const model = validateWorkshop(catalogPreset(id, undefined, samples))
    const map = Boolean(model.lanes[0].station)
    for (const item of agentStarters({ origin: 'library-board', itemId: 'community-x', map, title: model.title })) {
      const code = boardReads(model, item.text)
      assert.ok(['not-understood', 'drawing'].includes(code), `generic on ${id}: "${item.text}" (${code})`)
    }
  }
  assert.deepEqual(agentStarters({ origin: 'library-board', itemId: 'community-x', map: true, title: 'Q1 plan' }).map((item) => item.id), ['example', 'what-to-add'])
})

// Growth tick 13: a launch plan keeps the tasks it came with, so "Fill this in", "Add three risks" and "What should I
// add" came back as a refusal naming the board's ids (prod and test). Its starters rename to a case and ask in words.
test('a board that keeps its cards (a launch plan) gets only starters it can do: a rename to a case, a question', () => {
  const texts = (list) => list.map((item) => item.text)
  assert.deepEqual(KEEPS_TASKS, ['launch-plan'])
  assert.deepEqual(texts(agentStarters({ origin: 'library-board', itemId: 'builtin-launch-plan', kind: 'launch-plan', title: 'Launch plan' })),
    ['Make this plan about launching a mobile app: rename each task to fit', 'What could go wrong with this plan?'])
  assert.deepEqual(texts(agentStarters({ origin: 'library-board', itemId: 'builtin-customer-go-live', kind: 'launch-plan', title: 'Customer go-live' })),
    ['Make this plan about a customer with 50 seats going live: rename each task to fit', 'What could go wrong with this plan?'])
  // the library's own items even before the board's kind is known
  assert.equal(agentStarters({ origin: 'library-board', itemId: 'builtin-launch-plan' })[1].id, 'risks-ask')
  // a community launch plan: no case to rename to, so a question and a summary
  assert.deepEqual(agentStarters({ origin: 'library-board', itemId: 'community-x', kind: 'launch-plan', title: 'Q1 plan' }).map((item) => item.id), ['risks-ask', 'summary'])
  // never "add" on such a board, whatever its title
  for (const itemId of ['builtin-launch-plan', 'builtin-customer-go-live', 'community-x']) for (const title of ['', 'Plan', 'Q1 plan']) {
    for (const item of agentStarters({ origin: 'library-board', itemId, kind: 'launch-plan', title })) assert.doesNotMatch(item.text, /^(?:Add|Fill)\b/, item.text)
  }
  // the launch plans really do keep their cards: adding one is refused by the board itself
  for (const id of ['launch-plan', 'customer-go-live']) {
    const model = validateWorkshop(catalogPreset(id, undefined, samples))
    assert.ok(KEEPS_TASKS.includes(model.kind), id)
    assert.throws(() => proposeLaneReply(model, 'Add a card called Zebra to ' + model.lanes[0].label, null, { by: 'Ada' }), /lane workshop/, id)
    for (const item of agentStarters({ origin: 'library-board', itemId: 'builtin-' + id, kind: model.kind, title: model.title })) {
      assert.ok(['not-understood', 'drawing'].includes(boardReads(model, item.text)), `${id}: "${item.text}"`)
    }
  }
  // the page passes the board's kind
  assert.match(read('web/app/imports/ui/components/AgentStarters.jsx'), /kind: slate\.creative\?\.model\?\.workshop\?\.kind \?\? null/)
})

test('when they show: a guest\'s own slate, once, never on a phone, while Live listens or after a conversation', () => {
  const base = { guest: true, own: true, origin: 'library-board' }
  assert.equal(startersDue(base), true)
  for (const origin of ORIGINS) assert.equal(startersDue({ ...base, origin }), true, origin)
  for (const off of [{ guest: false }, { own: false }, { phone: true }, { live: true }, { seen: true }, { talked: true }, { origin: null }]) {
    assert.equal(startersDue({ ...base, ...off }), false, JSON.stringify(off))
  }
  assert.equal(starterSeenKey('abc'), 'slatebox:agent-starters:abc')
})

test('where they show: inside Ask Slatebox when it is open, near its button when closed, nowhere while minimised', () => {
  assert.equal(starterPlace({ conversationOpen: true }), 'panel')
  assert.equal(starterPlace({ conversationOpen: false }), 'chip')
  assert.equal(starterPlace({ conversationOpen: true, minimised: true }), null)
})

test('the words say "agent", never "AI", and promise nothing past the free allowance', () => {
  assert.deepEqual(STARTER_COPY, { heading: 'Try the agent on this slate', body: 'Pick one and the agent does it here. Free to try.', later: 'Not now', close: 'Close' })
  for (const words of Object.values(STARTER_COPY)) assert.doesNotMatch(words, /\bAI\b|\$|\bPro\b|price|month|sign[- ]?up/i, words)
  const page = read('web/app/imports/ui/components/AgentStarters.jsx')
  assert.doesNotMatch(page.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, ''), /['"`>][^'"`<]*\bAI\b/)
})

test('the page: guest only, once per slate (marked as shown), dismissible, inside the panel or a card, and one click runs it', () => {
  const page = read('web/app/imports/ui/components/AgentStarters.jsx')
  // marked as they show, then counted
  assert.match(page, /write\(starterSeenKey\(shareId\), .*\)\n\s*setShown\(shareId\)\n\s*report\('shown', origin\)/)
  assert.match(page, /seen: Boolean\(read\(starterSeenKey\(shareId\)\)\)/)
  // out of the way: a phone, Live, a waiting preview, minimised; member slates never
  assert.match(page, /if \(!here \|\| away === shareId \|\| !available \|\| !user\?\.guest \|\| phone \|\| live \|\| busy \|\| place === null\) return null/)
  assert.match(page, /const listening = \(\) => Boolean\(document\.querySelector\('\[data-live-bar\],\[data-live-badge\]'\)\)/)
  assert.match(page, /matches\('\(max-width: 600px\)'\)/)
  // inside Ask Slatebox (its intro slot) while open; a card while closed
  assert.match(page, /if \(place === 'panel'\) \{\n\s*return createPortal\(/)
  assert.match(page, /data-agent-starters="chip"/)
  // × and Not now
  assert.match(page, /aria-label=\{STARTER_COPY\.close\} data-agent-starters-close="" onClick=\{dismiss\}/)
  assert.match(page, /data-agent-starters-later="" [^>]*onClick=\{dismiss\}>\{STARTER_COPY\.later\}/)
  // one click: counted, put away, sent, Ask Slatebox open
  assert.match(page, /const run = \(item\) => \{\n\s*report\('used', item\.id\)\n\s*dismiss\(\)\n\s*setRun\(\{ shareId, text: item\.text, nonce: Date\.now\(\) \}\)\n\s*setOpen\(true\)/)
  // the funnel's own method, on Cloud only, never with Do Not Track
  assert.match(page, /if \(!growthOn\(Meteor\.settings\) \|\| privacySignal\(\)\) return\n\s*Meteor\.callAsync\(CONSTANTS\.methods\.growth\.starter, \{ step, kind \}\)/)
  // the canvas page mounts it where Ask Slatebox can open (never on a phone's view-only slate, an embed or a full-page board)
  const canvas = read('web/app/imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /\{!asEmbed && !overlayKind && <AgentStarters shareId=\{id\} slate=\{nativeBoard\} available=\{canShowConversation\}\n\s*open=\{nativeChatOpen\} minimised=\{minimised\} busy=\{proposing\} \/>\}/)
  assert.match(canvas, /const canShowConversation = boardLoaded && !phoneView &&/)
})

test('both conversations send a picked starter as it stands, on this slate only, once', () => {
  const native = read('web/app/imports/ui/components/NativeCanvasConversation.jsx')
  assert.match(native, /if\(!starterRun \|\| starterRun\.shareId!==shareId \|\| busy \|\| inFlight\.current \|\| draft\) return\n\s*setStarterRun\(null\)\n\s*setView\(null\)\n\s*ask\(starterRun\.text,\{to:'slatebox'\}\)/)
  const workshop = read('web/app/imports/ui/components/workshop/WorkshopConversation.jsx')
  assert.match(workshop, /if \(!starterRun \|\| starterRun\.shareId !== shareId \|\| access === null \|\| busy \|\| running\.current \|\| locked \|\| drawing \|\| boards\.some\(item => item\.preview\)\) return\n\s*setStarterRun\(null\)\n\s*setView\(null\)\n\s*submit\(starterRun\.text\)/)
  assert.match(read('web/app/imports/ui/jotai/atoms.js'), /export const agentStarterRun = atom\(null\)/)
})

test('growth: "starter shown" and "starter used" are side steps beside the free agent allowance, reported by the page', () => {
  assert.deepEqual([STARTER_SHOWN, STARTER_USED], ['starter-shown', 'starter-used'])
  assert.deepEqual(STARTER_STEPS, ['starter-shown', 'starter-used'])
  // side steps, apart from the free allowance's own two and never inside the funnel's shares
  // Restated (paid funnel, 2026-11-30): the next-step offers' side steps follow them (growth-prompts.test.mjs): shown,
  // clicked and converted, and (after its review) shown and clicked through an agent's door.
  assert.deepEqual(SIDE_STEPS, [...AGENT_STEPS, ...STARTER_STEPS, 'prompt-shown', 'prompt-clicked', 'prompt-converted', 'prompt-agent-shown', 'prompt-agent-clicked'])
  for (const step of STARTER_STEPS) {
    assert.ok(!AGENT_STEPS.includes(step) && !STEPS.includes(step), step)
    assert.doesNotMatch(STARTER_STEP_LABELS[step], /\bAI\b/)
  }
  // Admin > Growth shows them in a section of their own
  const admin = read('web/app/imports/ui/pages/admin/Growth.jsx')
  assert.match(admin, /<AgentStarters totals=\{data\.totals\} byWeek=\{data\.byWeek\} \/>/)
  assert.match(admin, /STARTER_STEPS\.map\(\(k\) => \(/)
  const server = read('web/app/server/growth/meteor.js')
  assert.match(server, /async \[CONSTANTS\.methods\.growth\.starter\]\(input\) \{\n\s*if \(!on\(\) \|\| !this\.userId \|\| !input \|\| typeof input !== 'object'\) return false/)
  assert.match(server, /const step = \{ shown: 'starter-shown', used: 'starter-used' \}\[input\.step\]/)
  assert.match(server, /return growth\.step\(\{ userId: this\.userId, step, kind: cleanLabel\(input\.kind\) \}\)/)
  assert.match(server, /DDPRateLimiter\.addRule\(\{ type: 'method', name: CONSTANTS\.methods\.growth\.starter, connectionId: \(\) => true \}, 10, 60000\)/)
  assert.match(read('web/app/imports/api/common/constants.js'), /starter: 'growth\.starter',/)
})
