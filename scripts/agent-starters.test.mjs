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
  AUTO_BOARDS, BOARD_CASES, EXAMPLE_BOARDS, KEEPS_TASKS, ORIGINS, STARTER_AUTO_KEY, STARTER_COPY, STARTER_SHOWN, STARTER_USED, agentStarters, autoKind,
  autoStarter, exampleRequest, slateTexts, slateTheme, starterOrigin, starterPlace, starterSeenKey, firstLook, MAP_SIGNATURE, startersDue,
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
  assert.deepEqual(hiring.map((item) => item.text), ['Make this an example for a startup growing its team this year: add three made-up hires where they fit, each with a real job title', 'Add three risks to this plan', 'What should I add to this board?'])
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
  for (const off of [{ guest: false }, { own: false }, { phone: true }, { live: true }, { seen: true }, { talked: true }, { held: true }, { origin: null }]) {
    assert.equal(startersDue({ ...base, ...off }), false, JSON.stringify(off))
  }
  assert.equal(starterSeenKey('abc'), 'slatebox:agent-starters:abc')
})

test('a copy of a repository\'s map: the card beside the canvas waits for the person\'s first press, scroll or key', () => {
  const copy = { nodes: [{ options: { id: 'a' } }, { options: { id: MAP_SIGNATURE } }] }
  assert.equal(firstLook(copy), true)
  for (const other of [null, {}, { nodes: [{ options: { id: 'a' } }, {}] }]) assert.equal(firstLook(other), false)
  const page = read('web/app/imports/ui/components/AgentStarters.jsx')
  assert.match(page, /held: waits && touched !== shareId && place === 'chip'/)
  assert.match(page, /\['pointerdown', 'wheel', 'keydown'\]/)
})

test('where they show: inside Ask Slatebox when it is open, near its button when closed, nowhere while minimised', () => {
  assert.equal(starterPlace({ conversationOpen: true }), 'panel')
  assert.equal(starterPlace({ conversationOpen: false }), 'chip')
  assert.equal(starterPlace({ conversationOpen: true, minimised: true }), null)
})

// 2026-12-21: "Build it" swaps one conversation for another, and for a moment there is no intro slot. Drawing into it
// then threw (React error 299) and React took the whole app off the page: "Opening your slate…" for good, 3 of 20 guests.
test('no intro slot for a moment draws nothing: never a portal into nothing', () => {
  const page = read('web/app/imports/ui/components/AgentStarters.jsx')
  const portals = page.split('createPortal(').length - 1
  assert.equal(portals, 2, 'a new portal here needs its own check that the slot is there')
  assert.match(page, /place === 'panel' && slot\) \{[^]*?return createPortal\(<Box role="status"/)
  assert.match(page, /if \(place === 'panel'\) \{\s*if \(!slot\) return null\s*return createPortal\(<Box role="region"/)
})

test('the words say "agent", never "AI", and promise nothing past the free allowance', () => {
  assert.deepEqual(STARTER_COPY, { heading: 'Try the agent on this slate', body: 'Pick one and the agent does it here. Free to try.', later: 'Not now', close: 'Close',
    autoHeading: 'The agent is trying this on your board', autoBody: 'Nothing changes until you press Keep changes. Discard puts the board back.',
    autoReadyHeading: 'The agent made an example on your board',
    autoReadyBody: 'It has dashed outlines and is not kept yet. Keep changes adds it to your board. Discard puts the board back.',
    autoKeep: 'The agent made this example for you. Keep it on your board?',
    // the note's own Keep and Discard (growth tick 55)
    autoKeepButton: 'Keep it on my board', autoDiscardButton: 'Discard',
    // the board's ready-made example when the agent's two tries fail (growth tick 60)
    autoFallbackHeading: 'Here is a ready-made example on your board',
    autoFallbackBody: 'It has dashed outlines and is not kept yet. Keep it to start from it, or discard it and ask the agent for your own.',
    fallbackReply: 'Here is a ready-made example. Keep it or discard it, then ask for your own.',
    fallbackKeep: 'This is a ready-made example. Keep it on your board?' })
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
  // (and nothing for the moment the allowance is asked about before the agent runs one by itself: growth tick 15)
  assert.match(page, /if \(checking === shareId \|\| !here \|\| away === shareId \|\| !available \|\| !user\?\.guest \|\| phone \|\| live \|\| busy \|\| place === null\) return null/)
  assert.match(page, /const listening = \(\) => Boolean\(document\.querySelector\('\[data-live-bar\],\[data-live-badge\]'\)\)/)
  assert.match(page, /matches\('\(max-width: 600px\)'\)/)
  // inside Ask Slatebox (its intro slot) while open; a card while closed
  assert.match(page, /if \(place === 'panel'\) \{\n\s*if \(!slot\) return null\n\s*return createPortal\(/)
  assert.match(page, /data-agent-starters="chip"/)
  // × and Not now
  assert.match(page, /aria-label=\{STARTER_COPY\.close\} data-agent-starters-close="" onClick=\{dismiss\}/)
  assert.match(page, /data-agent-starters-later="" [^>]*onClick=\{dismiss\}>\{STARTER_COPY\.later\}/)
  // one click: counted, put away, sent, Ask Slatebox open
  // (a guest who picks one has had their first: the agent never runs one by itself after it, growth tick 15)
  assert.match(page, /const run = \(item\) => \{\n\s*\/\/[^\n]*\n\s*write\(STARTER_AUTO_KEY, shareId\)\n\s*report\('used', item\.id\)\n\s*dismiss\(\)\n\s*setRun\(\{ shareId, text: item\.text, nonce: Date\.now\(\) \}\)\n\s*setOpen\(true\)/)
  // the funnel's own method, on Cloud only, never with Do Not Track
  assert.match(page, /if \(!growthOn\(Meteor\.settings\) \|\| privacySignal\(\)\) return\n\s*Meteor\.callAsync\(CONSTANTS\.methods\.growth\.starter, \{ step, kind \}\)/)
  // the canvas page mounts it where Ask Slatebox can open (never on an embed or a full-page board; on a phone
  // AgentStarters itself stays away, though Ask Slatebox opens there in view mode too)
  const canvas = read('web/app/imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /\{!asEmbed && !overlayKind && <AgentStarters shareId=\{id\} slate=\{nativeBoard\} available=\{canShowConversation\}\n\s*open=\{nativeChatOpen\} minimised=\{minimised\} busy=\{proposing\} \/>\}/)
  assert.match(canvas, /const canShowConversation = boardLoaded && \(workshopSlate/)
})

test('both conversations send a picked starter as it stands, on this slate only, once', () => {
  const native = read('web/app/imports/ui/components/NativeCanvasConversation.jsx')
  // Restated (chat that flows, 2026-12-26): `quiet` marks the page's own words (the plan's drawing), sent and never shown as the person's.
  // Restated (files in a message, 2026-12-27): with the plan's drawing go the files of the talk it was planned in.
  // Restated (conversational parity U4 review, 2026-12-04): the starter is an agent's words, so it is asked as outside
  // words: a share/present card it opens runs nothing until the person presses it (share-present-cards.mjs openCard), and
  // a facilitation action it names waits on a Confirm card (U5 review, chat-intents/facilitation-run.mjs).
  assert.match(native, /if\(!starterRun \|\| starterRun\.shareId!==shareId \|\| busy \|\| inFlight\.current \|\| draft\) return\n\s*setStarterRun\(null\)\n\s*setView\(null\)\n\s*[^\n]*\n\s*const sent=starterRun\.quiet===true \? filesSent\(began\) : \[\]\n\s*ask\(starterRun\.text,\{to:'slatebox',outside:true,quiet:starterRun\.quiet===true,\.\.\.\(sent\.length && \{attached:sent,shownFiles:true,along:true\}\)\}\)/)
  const workshop = read('web/app/imports/ui/components/workshop/WorkshopConversation.jsx')
  assert.match(workshop, /if \(!starterRun \|\| starterRun\.shareId !== shareId \|\| access === null \|\| busy \|\| running\.current \|\| locked \|\| drawing \|\| boards\.some\(item => item\.preview\)\) return\n\s*setStarterRun\(null\)\n\s*setView\(null\)\n\s*starterAsk\.current = starterRun\.example \? \{ text: starterRun\.text\.trim\(\), kind: starterRun\.example, board: starterRun\.board \?\? null \} : null\n\s*[^\n]*\n\s*const sent = starterRun\.quiet === true \? filesSent\(began\) : \[\]\n\s*submit\(starterRun\.text, null, \{ quiet: starterRun\.quiet === true, \.\.\.\(sent\.length && \{ files: sent, shownFiles: true, along: true \}\) \}\)/)
  assert.match(read('web/app/imports/ui/jotai/atoms.js'), /export const agentStarterRun = atom\(null\)/)
})

test('growth: "starter shown" and "starter used" are side steps beside the free agent allowance, reported by the page', () => {
  assert.deepEqual([STARTER_SHOWN, STARTER_USED], ['starter-shown', 'starter-used'])
  // and what became of the agent's own example's preview (growth tick 25)
  // and (growth tick 55) that preview showing, so abandoned can be read as shown, not kept, not discarded
  // and (growth tick 60) an example that failed its first try: asked again, then the board's ready-made example
  // and (activation P5, 2026-12-14) Make your own slate on an untouched ready-made board: shown, pressed, put away
  assert.deepEqual(STARTER_STEPS, ['starter-shown', 'starter-used', 'preview-shown', 'preview-kept', 'preview-discarded', 'preview-abandoned', 'example-failed', 'own-slate-shown', 'own-slate-used', 'own-slate-dismissed'])
  // side steps, apart from the free allowance's own two and never inside the funnel's shares
  // Restated (paid funnel, 2026-11-30): the next-step offers' side steps follow them (growth-prompts.test.mjs): shown,
  // clicked and converted, and (after its review) shown and clicked through an agent's door.
  assert.deepEqual(SIDE_STEPS, [...AGENT_STEPS, ...STARTER_STEPS, 'prompt-shown', 'prompt-clicked', 'prompt-converted', 'prompt-agent-shown', 'prompt-agent-clicked',
    'start-talk', 'start-site', 'start-plan', 'start-built', 'start-fallback',
    // Restated (growth tick 61, start-first-change.test.mjs): the first change on a slate, with how long it took
    'first-change',
    // what the agent made on an empty slate is there without a Keep (first-drawing.test.mjs)
    'made',
    // a public repo's architecture (2026-12-02, architecture-public.test.mjs): opened, made, joined, join asked
    'arch-view', 'arch-make', 'arch-join', 'arch-join-requested', 'map-view', 'map-made', 'map-copy', 'map-badge',
    // listening to a call started (growth tick 31, live-try.test.mjs)
    'live-start',
    // Slatebox Live's ways in seen and opened (growth tick 46, live-entry-growth.test.mjs)
    'live-seen', 'live-opened',
    // courses: started, finished, certificate issued (growth course funnel 2026-12-04, growth-funnel.test.mjs)
    'course-start', 'course-finish', 'certificate-issued',
    // a course's quick run finished (posture 2026-12-13, learn-course-quick-run.test.mjs)
    'course-quick-finale',
    // how far into a course learners get, stop by stop (2026-12-11, growth-funnel.test.mjs)
    'course-stop',
    // a person's first trusted input on a page (growth tick 42, growth-funnel.test.mjs)
    'first-input',
    // how someone heard about Slatebox, asked once after sign-up: the choice, and which agent (growth tick 44, found-us.test.mjs)
    'found-us', 'found-us-agent',
    // "Bring a teammate" on screen, with why (growth tick 53, teammate-nudge.test.mjs)
    'teammate-shown',
    // a library item's page opened and a copy made, by screen and kind (growth tick 56, library-phone.test.mjs)
    'library-open', 'library-copy',
    // a diagram link opened, then edited or shared: the press, never the diagram (library-phone.test.mjs)
    'draw-open', 'draw-edit', 'draw-share',
    // a slate a second person joined live, once per slate (growth tick 69, together-signal.test.mjs)
    'together',
    // the guest save card's context and outcome (save-v2, 2026-12-10, growth-prompts.test.mjs), and how a way to save
    // from it ended (save-card-converts, 2026-12-16)
    'save-card-shown', 'save-card-outcome', 'save-card-method',
    // the owner's worked-together card shown, Add to my team, Start a project (team-from-slate.test.mjs)
    'together-card-shown', 'together-card-added', 'together-card-project',
    // a slate of their own with 3 or more notes, changed after it was made, once per account (adoption-metrics.test.mjs)
    'activated',
    // a guest's Make this slate your own on someone else's slate: shown, pressed, put away, a copy, a sign-up after (viewer-copy.test.mjs)
    // and the dwell step (shared-link leftovers, 2026-12-14, shared-link-leftovers.test.mjs)
    'viewer-card-shown', 'viewer-card-clicked', 'viewer-card-dismissed', 'viewer-copy-made', 'viewer-signup', 'viewer-engaged',
    // someone who took part on someone else's slate: Keep what you made here, shown, pressed, put away, kept, a sign-up after (joiner-keep.test.mjs)
    'joiner-card-shown', 'joiner-card-clicked', 'joiner-card-dismissed', 'joiner-kept', 'joiner-signup',
    // an agent-made slate's way to the team: offered once, the edit link copied or sent, a teammate joined
    // (agent-slate-share-loop, 2026-12-14, agent-slate-share-loop.test.mjs)
    'agent-slate-share-offered', 'agent-slate-link-copied', 'agent-slate-teammate-joined',
    // files made and links anyone can open: made, turned off, opened, a file fetched (shared-links-counting.test.mjs)
    'export-made', 'link-made', 'link-off', 'link-open', 'link-file'])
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
  assert.match(server, /const step = \{ shown: 'starter-shown', used: 'starter-used', previewed: 'preview-shown', kept: 'preview-kept', discarded: 'preview-discarded', abandoned: 'preview-abandoned', failed: 'example-failed', ownShown: 'own-slate-shown', ownUsed: 'own-slate-used', ownDismissed: 'own-slate-dismissed' \}\[input\.step\]/)
  assert.match(server, /return growth\.step\(\{ userId: this\.userId, step, kind: cleanLabel\(input\.kind\) \}\)/)
  assert.match(server, /DDPRateLimiter\.addRule\(\{ type: 'method', name: CONSTANTS\.methods\.growth\.starter, connectionId: \(\) => true \}, 10, 60000\)/)
  assert.match(read('web/app/imports/api/common/constants.js'), /starter: 'growth\.starter',/)
})

// Growth tick 15 (2026-12-01): 6 shown, 0 used, and no real guest asked the agent in 7 days, though the starters were in
// sight above the fold. On prod "Fill this in for a team of five" came back as questions; on test the example request
// came back as a preview with Keep and Discard in 3 to 10 seconds on each board in EXAMPLE_BOARDS. So the agent runs that
// one request by itself on a guest's first library board, once per browser, inside Ask Slatebox, while the free
// allowance has a request left: a preview, nothing saved until kept.
test('the example request: the measured boards ask for made-up cards, and the board hands it to the agent', () => {
  assert.equal(exampleRequest('a team of five'), 'Make this an example for a team of five: add four made-up cards where they fit')
  // the hiring plan left them in growth tick 26 (its own words now, below)
  assert.equal(EXAMPLE_BOARDS.length, 6)
  for (const itemId of EXAMPLE_BOARDS) {
    const preset = catalogPreset(itemId.replace(/^builtin-/, ''), undefined, samples)
    const model = validateWorkshop(preset)
    assert.equal(Boolean(model.lanes[0].station), false, `${itemId} is a lane board, not a map`)
    assert.ok(!KEEPS_TASKS.includes(model.kind), `${itemId} takes new cards`)
    const first = agentStarters({ origin: 'library-board', itemId, title: model.title })[0]
    assert.equal(first.id, 'fill', itemId)
    assert.match(first.text, /^Make this an example for [a-z0-9 -]+: add four made-up cards where they fit$/, itemId)
    assert.equal(boardReads(model, first.text), 'not-understood', itemId)
  }
  // boards not measured with it keep their own words (the budget's reader wants a cost; the incident review keeps its cards;
  // growth tick 26 gave Goals & owners, the Sales pipeline, the reorg sandbox and the hiring plan a case of their own)
  for (const itemId of Object.keys(BOARD_CASES).filter((id) => !EXAMPLE_BOARDS.includes(id))) {
    assert.doesNotMatch(BOARD_CASES[itemId].text, /^Make this an example for [^:]+: add four made-up cards where they fit$/, itemId)
  }
})

test('the agent runs a guest\'s first library board\'s example once by itself: in the open panel, with allowance left, never for a robot', () => {
  const starters = agentStarters({ origin: 'library-board', itemId: 'builtin-team-board', title: 'Team board' })
  const base = { origin: 'library-board', itemId: 'builtin-team-board', starters, place: 'panel', done: false, left: 3, automated: false }
  assert.deepEqual(autoStarter(base), BOARD_CASES['builtin-team-board'])
  for (const off of [{ origin: 'library-presentation' }, { origin: 'filled' }, { itemId: 'builtin-budget' },
    { itemId: 'builtin-sort-evidence' }, { itemId: 'community-x' }, { place: 'chip' }, { place: null }, { done: true }, { left: 0 }, { left: null },
    { left: 1.5 }, { automated: true }, { starters: [] }, { starters: starters.slice(1) }]) {
    assert.equal(autoStarter({ ...base, ...off }), null, JSON.stringify(off))
  }
  assert.equal(autoStarter(), null)
  assert.equal(STARTER_AUTO_KEY, 'slatebox:agent-starters:auto')
  assert.equal(autoKind('fill'), 'auto-fill')
})

test('the page: the agent\'s own run asks the allowance first, is marked once per browser, counted apart, and said above the conversation', () => {
  const page = read('web/app/imports/ui/components/AgentStarters.jsx')
  // the allowance's own count (meter.agentAllowance), only where the meter runs
  assert.match(page, /if \(Meteor\.settings\.public\?\.metered !== true\) return null\n\s*try \{ const summary = await Meteor\.callAsync\(CONSTANTS\.methods\.meter\.agentAllowance\)/)
  // decided again with the answer and this browser's mark; then marked, counted as auto-…, and sent through Ask Slatebox
  assert.match(page, /const base = \{ origin, itemId: slate\.libraryOrigin\?\.itemId \?\? null, starters, place, done: Boolean\(read\(STARTER_AUTO_KEY\)\), automated: automatedBrowser\(\) \}/)
  // automated: navigator.webdriver, or a crawler or headless user agent (growth tick 42, growth-funnel.test.mjs)
  assert.match(page, /import \{ automatedBrowser, growthOn, privacySignal \} from '\.\.\/\.\.\/api\/common\/growth\.mjs'/)
  assert.match(page, /const item = autoStarter\(\{ \.\.\.base, done: Boolean\(read\(STARTER_AUTO_KEY\)\), left \}\)\n\s*if \(!item\) return\n\s*write\(STARTER_AUTO_KEY, shareId\)\n\s*report\('used', autoKind\(item\.id\)\)\n\s*setAuto\(shareId\)\n(?:\s*\/\/.*\n)?\s*setRun\(\{ shareId, text: item\.text, example: autoKind\(item\.id\), board: base\.itemId, nonce: Date\.now\(\) \}\)/)
  // never opens Ask Slatebox by itself: only setRun (the panel is already open: place 'panel')
  const effect = page.slice(page.indexOf('agentRequestsLeft().then'), page.indexOf('// Its preview still waiting when the page goes'))
  assert.doesNotMatch(effect, /setOpen/)
  // the note: inside Ask Slatebox, kept while the preview waits, gone after Keep or Discard, closable
  assert.match(page, /if \(here && auto === shareId && away !== shareId && available && place === 'panel' && slot\) \{\n(?:\s*\/\/.*\n)?\s*const fallback = busy && decision\?\.shareId === shareId && decision\.fallback === true\n\s*const \[heading, noteBody\] = noteWords\(busy, fallback\)\n\s*return createPortal\(<Box role="status" aria-label=\{heading\} data-agent-starters="auto"/)
  assert.match(page, /if \(busy\) previewed\.current = true\n\s*else if \(previewed\.current\) setAway\(shareId\)/)
  assert.ok(page.indexOf('data-agent-starters="auto"') < page.indexOf('|| busy || place === null) return null'), 'the note is drawn before the guard that hides starters while a preview waits')
})

// Growth tick 18 (2026-12-01): the first three real guests after the auto-run shipped copied impact × effort, incident review
// and goals & owners, none in EXAMPLE_BOARDS, so nothing ran. Each board in AUTO_BOARDS had its own first request measured
// to come back as a preview with Keep and Discard; the agent now runs that one, with every other guard as before.
test('the agent runs by itself on each board whose own first request was measured to preview, and on no other', () => {
  assert.deepEqual(AUTO_BOARDS, [...EXAMPLE_BOARDS, 'builtin-hiring-plan', 'builtin-launch-plan', 'builtin-customer-go-live', 'builtin-goals-owners',
    'builtin-must-should-could', 'builtin-sales-pipeline', 'builtin-impact-effort', 'builtin-decision-path', 'builtin-incident-review',
    'builtin-reorg-sandbox', 'builtin-discovery-tree'])
  for (const itemId of AUTO_BOARDS) {
    const model = validateWorkshop(catalogPreset(itemId.replace(/^builtin-/, ''), undefined, samples))
    const map = Boolean(model.lanes[0].station)
    const starters = agentStarters({ origin: 'library-board', itemId, map, kind: model.kind, title: model.title })
    const base = { origin: 'library-board', itemId, starters, place: 'panel', done: false, left: 1, automated: false }
    assert.deepEqual(autoStarter(base), BOARD_CASES[itemId], itemId)
    // it goes to the agent (never read by the board as one of its own sentences)
    assert.ok(['not-understood', 'drawing'].includes(boardReads(model, BOARD_CASES[itemId].text)), itemId)
    // every guard still holds on each of them
    for (const off of [{ place: 'chip' }, { done: true }, { left: 0 }, { left: null }, { automated: true }, { origin: 'library-slate' }]) {
      assert.equal(autoStarter({ ...base, ...off }), null, `${itemId} ${JSON.stringify(off)}`)
    }
  }
  // the three boards the guests picked are covered
  for (const itemId of ['builtin-impact-effort', 'builtin-incident-review', 'builtin-goals-owners']) assert.ok(AUTO_BOARDS.includes(itemId), itemId)
  // the rest of the library's boards keep the choices only
  for (const itemId of Object.keys(BOARD_CASES).filter((id) => !AUTO_BOARDS.includes(id))) {
    const starters = agentStarters({ origin: 'library-board', itemId })
    assert.equal(autoStarter({ origin: 'library-board', itemId, starters, place: 'panel', left: 3 }), null, itemId)
  }
  assert.deepEqual(Object.keys(BOARD_CASES).filter((id) => !AUTO_BOARDS.includes(id)).sort(),
    ['builtin-budget', 'builtin-sort-evidence'])
})

// The incident review keeps the cards it came with (growth tick 15: "add four made-up cards" was refused), so like a launch
// plan its case renames them to fit (growth tick 18, prod: all seven cards renamed, a preview in 4 s).
test('the incident review is renamed to its case, never added to', () => {
  const model = validateWorkshop(catalogPreset('incident-review', undefined, samples))
  const [first] = agentStarters({ origin: 'library-board', itemId: 'builtin-incident-review', kind: model.kind, title: model.title })
  assert.equal(first.text, 'Make this review about a 30-minute checkout outage: rename each card to fit')
  assert.doesNotMatch(first.text, /^(?:Add|Fill)\b/)
  assert.equal(boardReads(model, first.text), 'not-understood')
})

// Growth tick 18 follow-up (prod, marked guests): the discovery tree's own "Fill this in" only renamed the board's title, so
// its case renames its cards to fit (all nine, a preview in 4 s), never adds; the board hands it to the agent.
test('the discovery tree is renamed to its case, never added to', () => {
  const model = validateWorkshop(catalogPreset('discovery-tree', undefined, samples))
  const [first] = agentStarters({ origin: 'library-board', itemId: 'builtin-discovery-tree', map: Boolean(model.lanes[0].station), kind: model.kind, title: model.title })
  assert.equal(first.text, 'Make this tree about why customers leave during a free trial: rename each card to fit')
  assert.doesNotMatch(first.text, /^(?:Add|Fill)\b/)
  assert.ok(['not-understood', 'drawing'].includes(boardReads(model, first.text)))
})

// Growth tick 25 (2026-12-02): 4 of 4 real guests whose board's example the agent ran by itself left with its preview
// waiting (no Keep, no Discard). On prod at 1366 to 1920 wide Keep changes was in sight, but the only words beside it were
// "Keep or discard the preview to write again", and on Goals & owners the three goals it added lay under Ask Slatebox.
// Now the note above the conversation and the line beside Keep say what the agent made and what Keep does, and what
// became of that preview is counted: kept, discarded, or left waiting when the page went.
test('the example\'s preview: said as the agent\'s, asked beside Keep, and counted kept, discarded or abandoned', () => {
  const page = read('web/app/imports/ui/components/AgentStarters.jsx')
  // the note turns into what the agent made once the preview waits (busy), in the "not kept yet" amber
  // (growth tick 60: or, for the board's ready-made example, that it is one)
  assert.match(page, /if \(fallback\) return \[STARTER_COPY\.autoFallbackHeading, STARTER_COPY\.autoFallbackBody\]\n\s*if \(busy\) return \[STARTER_COPY\.autoReadyHeading, STARTER_COPY\.autoReadyBody\]\n\s*return \[STARTER_COPY\.autoHeading, STARTER_COPY\.autoBody\]/)
  assert.match(page, /\{noteBody\}<\/Typography>/)
  // the conversation says when the example's preview shows and how it ended; each counted once, as the page's own side step
  // (growth tick 55: its showing is counted too, once per preview, and noted on this device until kept or discarded)
  assert.match(page, /if \(state === 'shown'\) \{\n\s*if \(example\.waiting && example\.shareId === shareId\) return\n\s*Object\.assign\(example, \{ shareId, kind, waiting: true \}\)\n\s*write\(EXAMPLE_WAITING_KEY, JSON\.stringify\(\{ shareId, kind \}\)\)\n\s*report\('previewed', kind\)\n\s*return\n\s*\}/)
  assert.match(page, /if \(\(state === 'kept' \|\| state === 'discarded'\) && example\.waiting && example\.shareId === shareId\) \{\n\s*example\.waiting = false\n\s*forget\(\)\n\s*report\(state, kind\)/)
  // still waiting when the page goes, or the slate is left: abandoned, once
  assert.match(page, /function exampleLeft\(\) \{\n\s*if \(!example\.waiting\) return\n\s*example\.waiting = false\n\s*report\('abandoned', example\.kind\)/)
  assert.match(page, /window\.addEventListener\('pagehide', exampleLeft\)\n\s*return \(\) => \{ window\.removeEventListener\('pagehide', exampleLeft\); exampleLeft\(\) \}/)
  const workshop = read('web/app/imports/ui/components/workshop/WorkshopConversation.jsx')
  // only the example's own answer is marked (its words, as sent), on a preview or a drawing
  assert.match(workshop, /const example = starterAsk\.current\?\.text === said \? starterAsk\.current\.kind : null\n\s*starterAsk\.current = null\n\s*if \(example && \(proposal\.drawing \|\| proposal\.workshop\)\) examplePreview\(shareId, example, 'shown'\)/)
  assert.match(workshop, /if \(example && proposal\.drawing\) proposal\.drawing = \{ \.\.\.proposal\.drawing, example \}\n\s*if \(proposal\.drawing\) \{[\s\S]{0,800}?setDrawing\(\{ \.\.\.proposal\.drawing,/)
  assert.match(workshop, /\.\.\.\(example \? \{ example \} : \{\}\),/)
  // Keep and Discard, of a board change and of a drawing, say how it ended (a preview without one is not counted)
  assert.equal((workshop.match(/examplePreview\(shareId, preview\.example, 'kept'\)/g) || []).length, 2)
  assert.equal((workshop.match(/examplePreview\(shareId, drawing\.example, 'kept'\)/g) || []).length, 2)
  assert.match(workshop, /function discardDrawing\(\) \{\n\s*examplePreview\(shareId, drawing\.example, 'discarded'\)/)
  assert.match(workshop, /function discard\(\) \{\n\s*const moving = preview\?\.override\n\s*examplePreview\(shareId, preview\?\.example, 'discarded'\)/)
  // beside Keep changes: the agent's example is asked about, not "write again"
  // (growth tick 60: the board's ready-made example is asked about as that)
  // Restated (chat that flows, 2026-12-26): the box is open while a preview waits, so any other preview says to keep it or say what to change.
  assert.match(workshop, /const exampleKeepAsk = fallback => \(fallback \? STARTER_COPY\.fallbackKeep : STARTER_COPY\.autoKeep\)\nconst KEEP_OR_SAY = 'Keep it, or say what to change\.'\nconst keepAsk = \(example, fallback = false\) => \(example \? exampleKeepAsk\(fallback\) : KEEP_OR_SAY\)/)
  assert.match(workshop, /: keepAsk\(drawing\.example\),/)
  assert.match(workshop, /: keepAsk\(preview\.example, preview\.fallback\),/)
  // never kept by itself: nothing but a press of Keep changes (or "keep it" said aloud, which presses it) keeps it
  assert.doesNotMatch(page, /keepChanges|keepDrawing/)
  for (const step of ['preview-kept', 'preview-discarded', 'preview-abandoned']) {
    assert.ok(STARTER_STEPS.includes(step), step)
    assert.doesNotMatch(STARTER_STEP_LABELS[step], /\bAI\b/)
  }
})

// Growth tick 26 (2026-12-02): the agent's own example request showed as a "You" turn though the guest typed nothing, and
// closing Ask Slatebox hid Keep while the dashed preview stayed on the board. (ChatTurn and PreviewBar are rendered in
// scripts/preview-bar-render.test.mjs.)
test('the example\'s request is the agent\'s turn, and its Keep and Discard stay over the canvas with Ask Slatebox closed', () => {
  const workshop = read('web/app/imports/ui/components/workshop/WorkshopConversation.jsx')
  // marked as the agent's when its words are the example's, in every turn the request makes (answers, refusals, drawings)
  // Restated (chat that flows, 2026-12-26): the turn also carries the files sent with it, and `quiet` for the page's own words.
  assert.match(workshop, /const byAgent = starterAsk\.current\?\.text === said\n/)
  assert.match(workshop, /const userTurn = content => \(\{ role: 'user', content: content === said && more\.shown \? more\.shown : content, \.\.\.\(byAgent && \{ example: true \}\),/)
  const submit = workshop.slice(workshop.indexOf('async function submit('), workshop.indexOf('// Leaving a proposal that is still being prepared'))
  assert.doesNotMatch(submit, /\{ role: 'user', content: (?:said|message) \}/)
  assert.ok((submit.match(/userTurn\((?:said|message)\)/g) || []).length >= 7)
  assert.doesNotMatch(workshop, /\{ role: 'user', content: drawing\.message \}/)
  // kept across reloads (local storage), and drawn as the agent's
  assert.match(workshop, /\.\.\.\(role === 'user' && example === true && \{ example: true \}\),/)
  // (one list: the turn that asked for a drawing is a turn like any other, and the one still being answered too)
  assert.match(workshop, /<ChatTurn who=\{example \? 'example' : 'you'\} key=\{key\}/)
  assert.match(workshop, /const going = sending && busy \? \{ content: sending\.said, example: sending\.example/)
  // what the agent is sent stays words only (role and content; an invited agent's answer as who was asked: agentHeard)
  assert.match(workshop, /const spoken = turns => turns\.map\(turn => \(\{ role: turn\.role, content: agentHeard\(turn\) \}\)\)/)
  // the bar: only while a preview or drawing waits and the conversation is out of sight, with the conversation's own buttons
  assert.match(workshop, /const bar = canvasBar && waits \? createPortal\(<PreviewBar reason=\{previewBarReason\(waits\.reason, KEEP_OR_SAY, \(drawing \?\? preview\)\?\.example\)\} actions=\{waits\.actions\}/)
  assert.equal((workshop.match(/return <>\{bar\}\{played\}<ConversationPanel/g) || []).length, 2)
  const canvas = read('web/app/imports/ui/pages/Canvas.jsx')
  // closed with a preview waiting: still mounted (out of sight), so the preview and its Keep stay; held until opened again
  // (on a plain slate too, and with words, files or an answer that would be lost with it)
  assert.match(canvas, /const previewWaiting = Boolean\(drawingPreview \|\| \(talkHolds && !startTalking\) \|\| \(workshopSlate && boards\.some\(board => board\.preview\)\)\)/)
  assert.match(canvas, /const conversationMounted = Boolean\(canShowConversation && \(nativeChatOpen \|\| askKept \|\| holdConversation\)\)/)
  assert.match(canvas, /const holdConversation = heldForPreview \|\| \(!nativeChatOpen && previewWaiting\)/)
  assert.match(canvas, /if \(nativeChatOpen\) setHeldForPreview\(false\); else if \(previewWaiting\) setHeldForPreview\(true\)/)
  assert.match(canvas, /React\.useEffect\(\(\) => \{ setHeldForPreview\(false\) \}, \[id\]\)/)
  assert.match(canvas, /\{canShowConversation && \(nativeChatOpen \|\| askKept \|\| conversationMounted\) && <div style=\{\{ display: nativeChatOpen && !minimised \? 'contents' : 'none' \}\}>/)
  assert.equal((canvas.match(/away=\{!nativeChatOpen && !askKept\} canvasBar=\{!conversationVisible \? canvasBody\.current : null\} onOpen=\{\(\) => setNativeChatOpen\(true\)\}/g) || []).length, 2, 'a slate with boards and a plain one')
  // the workshop strip's own "Review proposal" line gives way to the bar (one notice, not two)
  assert.equal((canvas.match(/conversationOpen=\{conversationVisible \|\| conversationMounted\}/g) || []).length, 2)
  // never kept by itself
  assert.doesNotMatch(read('web/app/imports/ui/components/workshop/PreviewBar.jsx'), /keepChanges|keepDrawing|save\(/)
})

// Growth tick 26 (2026-12-02, prod, fresh marked guests): Goals & owners' "Add three goals with an owner for each" came back
// as questions ("the names and owner assignments aren't specified") or, in tick 25, as "Growth goal / Platform goal / Sales
// goal". The board's owners are Growth, Platform and Sales; Sales has no objective yet. Weak results on other boards in the
// same survey: Sales pipeline's deals with no amount, the decision path renamed only its question, the reorg sandbox asked
// questions. Each request below names a case and asks for real names, measured on prod.
test('the example requests ask for concrete, believable content', () => {
  const goals = BOARD_CASES['builtin-goals-owners'].text
  assert.match(goals, /^Make this an example for a small software company: /)
  assert.match(goals, /each a measurable target/)
  // each of the board's own teams named, so each goal is given to one (the lane chat's "Give CARD to TEAM")
  assert.match(goals, /give one each to Growth, Platform and Sales$/)
  const model = validateWorkshop(catalogPreset('goals-owners', undefined, samples))
  assert.deepEqual(model.nest.owners.map(owner => owner.label), ['Growth', 'Platform', 'Sales'])
  assert.match(BOARD_CASES['builtin-sales-pipeline'].text, /client deals .* each for an amount/)
  assert.match(BOARD_CASES['builtin-hiring-plan'].text, /each with a real job title$/)
  for (const itemId of AUTO_BOARDS) {
    const text = BOARD_CASES[itemId].text
    // a case to write for, never a bare "fill this in" or "an owner for each"
    assert.doesNotMatch(text, /^Fill this in for a team of twelve$|^Add five example deals$|^Fill this in for choosing a billing system$|with an owner for each$/, itemId)
  }
})

// Growth tick 26: the agent was never told how to give a goal to a team or price a deal, though each board's reader takes
// both, so Goals & owners got goals no team owned and the Sales pipeline deals with "no amount yet". The lane chat's
// formats now name a board's own fields, and each named sentence is read by that board.
test('the lane chat names a board\'s own fields: a team for a goal, an amount for a deal, each read by the board', async () => {
  const { boardEditFormats, laneSystemValues } = await import('../web/app/server/methods/lane-chat.mjs')
  const goals = validateWorkshop(catalogPreset('goals-owners', undefined, samples))
  const pipeline = validateWorkshop(catalogPreset('sales-pipeline', undefined, samples))
  // (growth tick 60: a tree's "under" first, example-reliable.test.mjs)
  assert.deepEqual(boardEditFormats(goals), ['Move CARD under CARD', 'Give CARD to TEAM (TEAM is one of Growth, Platform, Sales)'])
  assert.deepEqual(boardEditFormats(pipeline), ['Add deal NAME for $AMOUNT to LANE', 'Price CARD at $AMOUNT'])
  // (impact × effort names its scores and squares since growth tick 60: example-reliable.test.mjs)
  for (const id of ['team-board', 'retro']) assert.deepEqual(boardEditFormats(validateWorkshop(catalogPreset(id, undefined, samples))), [], id)
  assert.deepEqual(boardEditFormats(undefined), [])
  assert.match(laneSystemValues(goals).editFormats, /; Give CARD to TEAM \(TEAM is one of Growth, Platform, Sales\)$/)
  assert.match(laneSystemValues(pipeline).editFormats, /; Add deal NAME for \$AMOUNT to LANE; Price CARD at \$AMOUNT$/)
  // a board without fields of its own: the formats as before (the prompt fixture's)
  assert.doesNotMatch(laneSystemValues().editFormats, /Give CARD|\$AMOUNT/)
  // the board reads each one, as the agent's commands are read (prepareLaneReply: one after another)
  let next = goals
  for (const command of ['Add card Sign 30 paying SMB customers to Goals', 'Give Sign 30 paying SMB customers to Sales']) next = proposeLaneReply(next, command, null, { by: 'Ada' }).workshop
  assert.equal(next.cards.find(card => card.label === 'Sign 30 paying SMB customers').owner, 'sales')
  next = pipeline
  for (const command of ['Add deal Juniper Studio for $18k to Lead', 'Add card Maple and Moon to Lead', 'Price Maple and Moon at $22k']) next = proposeLaneReply(next, command, null, { by: 'Ada' }).workshop
  assert.deepEqual(next.cards.filter(card => /Juniper|Maple/.test(card.label)).map(card => [card.label, card.amount]), [['Juniper Studio', 18000], ['Maple and Moon', 22000]])
})

// Growth tick 27 (2026-12-02, test, train 66h): Goals & owners' example was refused once with "Choose a lane workshop to add
// lanes or cards". A measurable goal often holds "to" ("Raise trial conversion to 25%"), and "Add card NAME to LANE" took
// the first "to" as the lane's, so nothing matched and the plain lane reader refused. Each "to" is tried now.
test('a card whose name holds "to" is added where the sentence says, on a goals board, a pipeline and a lane board', () => {
  const read = (id, commands) => {
    let next = validateWorkshop(catalogPreset(id, undefined, samples))
    for (const command of commands) next = proposeLaneReply(next, command, null, { by: 'Ada' }).workshop
    return next
  }
  const goals = read('goals-owners', ['Add card Raise trial conversion to 25% to Goals', 'Give Raise trial conversion to 25% to Growth',
    'Add card Grow revenue to $2M to @goals', 'Add an objective called Cut churn to 3% to Goals', 'Add an objective called Hire to plan in Q3'])
  const added = label => goals.cards.find(card => card.label === label)
  assert.deepEqual([added('Raise trial conversion to 25%').laneId, added('Raise trial conversion to 25%').owner], ['goals', 'growth'])
  assert.equal(added('Grow revenue to $2M').laneId, 'goals')
  assert.deepEqual([added('Cut churn to 3%').laneId, added('Cut churn to 3%').role], ['goals', 'objective'])
  // the goals the agent wrote on test when it was refused (3 of 4 probes, 2026-12-02), as it sends them
  const refused = read('goals-owners', ['Add card Raise free-to-paid conversion to 8% to Goals', 'Give Raise free-to-paid conversion to 8% to Growth',
    'Add card Keep monthly uptime at 99.9% to Goals', 'Give Keep monthly uptime at 99.9% to Platform',
    'Add card Close 25 partner deals this quarter to Goals', 'Give Close 25 partner deals this quarter to Sales'])
  assert.deepEqual(refused.cards.slice(-3).map(card => [card.label, card.laneId, card.owner]), [['Raise free-to-paid conversion to 8%', 'goals', 'growth'],
    ['Keep monthly uptime at 99.9%', 'goals', 'platform'], ['Close 25 partner deals this quarter', 'goals', 'sales']])
  // after "called", with no place named, all of it is the name
  assert.ok(added('Hire to plan in Q3'))
  // "under" a card that is not here is still not read as a name
  assert.throws(() => read('goals-owners', ['Add a key result called Win rate 30% under Nothing like this']))
  // a pipeline's deal with an amount, its name holding "to"
  const deal = read('sales-pipeline', ['Add deal Move to cloud for $40k to Lead']).cards.find(card => card.label === 'Move to cloud')
  assert.deepEqual([deal.laneId, deal.amount], ['lead', 40000])
  // a lane board: the first "to" that names a lane, as before
  const board = read('team-board', ['Add card Fix login to To do'])
  assert.equal(board.cards.find(card => card.label === 'Fix login').laneId, 'todo')
})

// Growth tick 55 (2026-12-05): 7 real guests in 14 days had the agent's example previewed on a library board and left;
// not one kept, discarded or abandoned was recorded (a call made as the page goes rarely reaches the server), and Keep
// sat only at the foot of Ask Slatebox, far below the note a guest reads first. So the preview showing is counted, an
// abandoned that never arrived is sent on the next page, and the note carries its own Keep and Discard.
test('tick 55: the example\'s preview is counted as it shows, a lost abandoned is sent later, and the note has Keep and Discard', () => {
  const page = read('web/app/imports/ui/components/AgentStarters.jsx')
  // noted on this device while it waits; a note still there when a later page opens was left, and is sent then, once
  assert.match(page, /export const EXAMPLE_WAITING_KEY = 'slatebox:agent-starters:waiting'/)
  const earlier = page.slice(page.indexOf('export function exampleLeftEarlier()'), page.indexOf('// Free agent requests left today'))
  assert.match(earlier, /const noted = read\(EXAMPLE_WAITING_KEY\)\n\s*if \(!noted \|\| example\.waiting\) return null\n\s*forget\(\)/)
  assert.match(earlier, /report\('abandoned', kind\)/)
  assert.match(page, /useEffect\(\(\) => \{\n\s*exampleLeftEarlier\(\)\n\s*window\.addEventListener\('pagehide', exampleLeft\)/)
  // the note's Keep and Discard: only while the example's preview waits on this slate, the conversation's own presses
  assert.match(page, /const decision = useAtomValue\(exampleDecision\)/)
  assert.match(page, /\{busy && decision\?\.shareId === shareId && <Box data-agent-starters-decide=""/)
  assert.match(page, /disabled=\{decision\.disabled\} onClick=\{decision\.keep\}[^>]*>\{STARTER_COPY\.autoKeepButton\}/)
  assert.match(page, /disabled=\{decision\.disabled\} onClick=\{decision\.discard\}[^>]*>\{STARTER_COPY\.autoDiscardButton\}/)
  // inside the amber note (drawn before the guard that hides starters while a preview waits)
  const note = page.slice(page.indexOf('data-agent-starters="auto"'), page.indexOf('</Box>, slot)'))
  assert.ok(note.includes('data-agent-starters-decide'), 'the buttons are inside the note')
  // worded apart from the message box's own Keep changes and Discard preview, which stay where they are
  assert.ok(!/keep changes/i.test(STARTER_COPY.autoKeepButton) && !/discard preview/i.test(STARTER_COPY.autoDiscardButton))
  const workshop = read('web/app/imports/ui/components/workshop/WorkshopConversation.jsx')
  assert.match(workshop, /exampleActs\.current = \{ keep: \(\) => keepShown\(\), discard: \(\) => dropShown\(\) \}/)
  assert.match(workshop, /async function keepShown\(\) \{\n[^\n]*await \(drawing \? keepDrawing\(\) : keepChanges\(\)\)/)
  assert.match(workshop, /function dropShown\(\) \{\n[^\n]*drawing \? discardDrawing\(\) : discard\(\)/)
  assert.match(workshop, /const waitingExample = \(drawing \?\? preview\)\?\.example \?\? null/)
  assert.match(workshop, /setExampleDecision\(waitingExample \? \{ shareId, disabled: exampleBlocked,/)
  assert.match(workshop, /useEffect\(\(\) => \(\) => setExampleDecision\(null\), \[\]\)/)
  // never kept by itself: still only a press keeps it
  assert.doesNotMatch(workshop.slice(workshop.indexOf('const setExampleDecision'), workshop.indexOf('useEffect(() => () => setExampleDecision(null)')), /keepChanges\(\)\s*\n|\bkeep\(\)\s*\n/)
  assert.match(read('web/app/imports/ui/jotai/atoms.js'), /export const exampleDecision = atom\(null\)/)
  assert.ok(STARTER_STEPS.includes('preview-shown'))
  assert.doesNotMatch(STARTER_STEP_LABELS['preview-shown'], /\bAI\b/)
})
