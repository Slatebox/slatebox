// Gamma (approved 2026-12-02 for app.slatebox.com and test.slatebox.com): a normal one-click agent in
// the gallery, offered on those two addresses only. "Turn this slate into a Gamma deck" (or a doc, or a
// webpage) lands as one action card that sends the notes the agent may see (the selected ones when
// there are), never the planner's words; approving it starts Gamma's generate, and the deck's link
// lands on the slate when get_generation_status says it is done. With nothing it may see, nothing is
// planned and the person hears how to share notes; its inviter changes what it sees on its chip.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/connectors-gamma.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { changeWords } from '../enterprise/common/change-words.mjs'
import { cardFor, GALLERY, INVITE_CARDS, RETIRED } from '../enterprise/common/gallery.mjs'
import { checkAgentPlan, checkFollow, matchWrite, nestArgs } from '../enterprise/server/agent-plans.mjs'
import { createConnectorService, memoryStore, slateContent } from '../enterprise/server/service.mjs'
import { normalizeTools } from '../enterprise/server/tools.mjs'
import { cardText, CONTENT_CHARS, fitsOnCard, notesContent, previewOf } from '../enterprise/server/outside.mjs'
import { packContext } from '../enterprise/server/context.mjs'
import { connectorActions } from '../enterprise/server/actions.mjs'
import { promptText } from '../web/app/server/ai-control/prompts/index.mjs'
import { sanitizeClientName } from '../web/app/imports/api/common/agent-label.mjs'
import { connectorSuggestions } from './connector-suggestions-world.mjs'

const GAMMA = GALLERY.find((c) => c.id === 'gamma')
const RECIPE = checkAgentPlan(GAMMA.recipe)
const ADDRESS = 'https://mcp.gamma.app/mcp'

test('Gamma is listed (not retired): its vendor\'s server, design group, sign-in, its words, offered on Slatebox Cloud\'s addresses only', () => {
  assert.equal(cardFor(ADDRESS).id, 'gamma')
  assert.ok(INVITE_CARDS.some((c) => c.id === 'gamma'))
  assert.ok(!RETIRED.some((c) => c.id === 'gamma'))
  assert.equal(GAMMA.group, 'design')
  assert.equal(GAMMA.signIn, 'oauth')
  assert.equal(GAMMA.needsApp, undefined, 'automatic registration (DCR): no operator app')
  assert.match(GAMMA.lands, /^Turn a slate into a Gamma deck, doc or webpage/)
  assert.ok(!/\bAI\b/.test(JSON.stringify(GAMMA)), 'agent, not AI')
  assert.deepEqual(GAMMA.origins, ['https://app.slatebox.com', 'https://test.slatebox.com'])
  assert.match(promptText('connectors.recipe.gamma'), /Slatebox sends the notes as inputText itself/)
})

test('Gamma\'s recipe survives the check: three makes of generate, each from the notes, each followed until done', () => {
  assert.deepEqual(RECIPE.writes.map((w) => [w.key, w.args.format, w.content, w.clauses, w.follow?.tool]), [
    ['doc', 'document', 'inputText', 'any', 'get_generation_status'],
    ['webpage', 'webpage', 'inputText', 'any', 'get_generation_status'],
    ['deck', 'presentation', 'inputText', 'any', 'get_generation_status'],
  ])
  assert.equal(RECIPE.tools.generate, 'change', 'making one uses credits: it waits on a card')
  assert.equal(RECIPE.tools.get_generation_status, 'lookup')
  assert.equal(RECIPE.tools.feedback, undefined, 'Gamma marks feedback destructive; no recipe word loosens it')
  // a follow is checked like the rest: malformed ones are dropped
  assert.equal(checkFollow({ tool: 'bad name!', id: 'x', status: 's', link: 'l', done: ['ok'] }), null)
  assert.equal(checkFollow({ tool: 'get_status', id: 'id', status: 'status', link: 'url', done: [] }), null)
  assert.deepEqual(checkFollow({ tool: 'get_status', id: 'id', status: 'status', link: 'url', done: ['done', 'bad word!'], failed: 'failed' }), { tool: 'get_status', id: 'id', status: 'status', link: 'url', done: ['done'], failed: ['failed'] })
  assert.equal(RECIPE.writes[0].follow.title, 'title', 'the made gamma\'s saved title is read too')
})

test('every make is shared by link (so its embed shows on the slate) and says so on its card; a deck is 16:9 slides', () => {
  for (const write of RECIPE.writes) {
    assert.equal(write.args['sharingOptions.externalAccess'], 'view', write.key)
    assert.deepEqual(nestArgs(write.args).sharingOptions, { externalAccess: 'view' }, write.key)
    assert.equal(write.notice, 'Anyone with its link can view it, so it shows on this slate.', write.key)
  }
  assert.deepEqual(nestArgs(RECIPE.writes.find((w) => w.key === 'deck').args).cardOptions, { dimensions: '16x9' })
  assert.equal(nestArgs(RECIPE.writes.find((w) => w.key === 'doc').args).cardOptions, undefined)
  // one dot names a field of an object argument; anything else stays as written, and nothing reaches a prototype
  assert.deepEqual(nestArgs({ 'a.b': 1, 'a.c': 'x', plain: true, 'a.b.c': 2 }), { a: { b: 1, c: 'x' }, plain: true, 'a.b.c': 2 })
  assert.deepEqual(nestArgs({ '__proto__.polluted': 'yes' }), { '__proto__.polluted': 'yes' })
  assert.equal({}.polluted, undefined)
})

test('what a request makes: the thing named first, whatever the verb; questions and searches make nothing', () => {
  const names = new Set(['generate', 'get_generation_status', 'search_gammas'])
  const made = (text) => matchWrite(RECIPE, text, names)?.write.key || null
  assert.equal(made('turn this slate into a Gamma deck'), 'deck')
  assert.equal(made('make a presentation from this slate'), 'deck')
  assert.equal(made('create slides from my selection'), 'deck')
  assert.equal(made('export the notes on this slate to Gamma'), 'deck')
  assert.equal(made('make a deck about a site redesign'), 'deck', 'the deck is named first')
  assert.equal(made('please turn these notes into a Gamma doc'), 'doc')
  assert.equal(made('make a doc in Gamma'), 'doc')
  assert.equal(made('turn this into a webpage'), 'webpage')
  assert.equal(made('convert this into a landing page'), 'webpage')
  assert.equal(made('what decks did I make this week?'), null)
  assert.equal(made('find my pricing deck'), null)
  // only a change the person may make: with generate off, nothing
  assert.equal(matchWrite(RECIPE, 'turn this slate into a Gamma deck', new Set(['search_gammas'])), null)
})

test('the notes sent: top to bottom then left to right, scrubbed, capped; the selection when there is one', () => {
  const slate = { nodes: [
    { options: { id: 'b', text: 'Second: pricing', xPos: 0, yPos: 200 } },
    { options: { id: 'a', text: 'First: launch plan', xPos: 0, yPos: 0 } },
    { options: { id: 'c', text: 'Mail ana@example.com', xPos: 300, yPos: 0 } },
    { options: { id: 'h', text: 'Hidden', xPos: 0, yPos: 50, hidden: true } },
  ] }
  const all = packContext({ slate, level: 'slate', request: 'turn this slate into a Gamma deck' })
  const sent = slateContent(all, [], { name: 'Gamma', contextLevel: 'slate' })
  assert.equal(sent.text, 'First: launch plan\n\nMail [email removed]\n\nSecond: pricing')
  assert.match(sent.words, /^the text of 3 notes on this slate as they read when this was asked \(\d+ characters\)$/)
  const picked = slateContent(all, ['b'], { name: 'Gamma', contextLevel: 'slate' })
  assert.equal(picked.text, 'Second: pricing')
  assert.match(picked.words, /^the text of the selected note/)
  // nothing it may see: how to share notes, in plain words
  assert.match(slateContent(packContext({ slate, level: 'request', request: 'x' }), [], { name: 'Gamma', contextLevel: 'request' }).missing, /Gamma sees only what you type.*It may see/)
  assert.match(slateContent(packContext({ slate, level: 'selection', selection: [], request: 'x' }), [], { name: 'Gamma', contextLevel: 'selection' }).missing, /^Select the notes for Gamma/)
  const long = notesContent(Array.from({ length: 200 }, (_, i) => ({ text: 'x'.repeat(300), x: 0, y: i })))
  assert.ok(long.text.length <= CONTENT_CHARS)
})

test('a card names the notes it sends by count, and shows every other argument in full', () => {
  const args = { inputText: 'a'.repeat(5000), title: 'Q3 launch', format: 'presentation', additionalInstructions: 'Eight slides, for the board.' }
  const fields = { title: ['title'], body: ['additionalInstructions'] }
  assert.equal(fitsOnCard(args, fields), false, 'without a content summary, 5000 characters never fit')
  const content = { key: 'inputText', words: 'the text of 12 notes on this slate (5,000 characters)' }
  assert.equal(fitsOnCard(args, fields, content), true)
  const preview = previewOf(args, fields, content)
  assert.deepEqual(preview, { title: 'Q3 launch', body: 'Eight slides, for the board.', more: ['Input text: the text of 12 notes on this slate (5,000 characters)', 'Format: presentation'] })
  // a long title still does not fit: only the notes are named by count
  assert.equal(fitsOnCard({ ...args, title: 't'.repeat(400) }, fields, content), false)
  const card = { label: 'Make Gamma presentation', system: 'Gamma', preview, state: 'done', result: { link: null, following: true }, decidedBy: 'Ada' }
  assert.match(cardText(card), /^Making it in Gamma\.\.\. · Make Gamma presentation: Q3 launch\nIt lands on the slate when Gamma finishes it\./)
})

// ---- through the service, with a fake Gamma MCP server ------------------------------------------

const GAMMA_RAW = [
  { name: 'generate', description: 'Create a presentation, document, social post or webpage.', inputSchema: { type: 'object', properties: { inputText: { type: 'string' }, title: { type: 'string' }, format: { type: 'string' }, additionalInstructions: { type: 'string' }, numCards: { type: 'integer' }, cardOptions: { type: 'object' }, sharingOptions: { type: 'object' } }, required: ['inputText'] } },
  { name: 'get_generation_status', description: 'Poll a generation.', inputSchema: { type: 'object', properties: { generationId: { type: 'string' } }, required: ['generationId'] }, annotations: { readOnlyHint: true } },
  { name: 'search_gammas', description: 'Search gammas.', inputSchema: { type: 'object', properties: { q: { type: 'string' } } }, annotations: { readOnlyHint: true } },
  { name: 'feedback', description: 'Send feedback to Gamma.', inputSchema: { type: 'object', properties: { requestedAction: { type: 'string' }, gap: { type: 'string' } } }, annotations: { destructiveHint: true, openWorldHint: true } },
]
const json = (value) => ({ content: [{ type: 'text', text: JSON.stringify(value) }] })

// Gamma's answers as recorded on test.slatebox.com (2026-12-03, owner's account; no credits are
// spent here): generate answers at once with the generation's page, which spins until the gamma is
// made; get_generation_status answers the gamma's own address and saved title once completed.
const GEN_ID = 'gen_3EX2nj3PC9WxuD9LndXHT'
const GENERATION_PAGE = `https://gamma.app/generations/${GEN_ID}?source=mcp&client=slatebox`
const GAMMA_DOC = 'https://gamma.app/docs/Quarterly-roadmap-July-to-September-lg9f1v9utl0f2pj'
const RECORDED = Object.freeze({
  generate: { generationId: GEN_ID, status: 'pending', gammaUrl: GENERATION_PAGE },
  pending: { generationId: GEN_ID, status: 'pending' },
  completed: { generationId: GEN_ID, status: 'completed', gammaUrl: GAMMA_DOC, title: 'Quarterly roadmap: July to September' },
  failed: { generationId: GEN_ID, status: 'failed', error: 'Insufficient credits' },
})

function gammaWorld({ contextLevel = 'slate', statuses = ['pending', 'completed'], origin = 'https://test.slatebox.com', clock = null, extraTools = [], generated = RECORDED.generate, refuseMedia = false, namesFor = undefined, extra = {}, appsRefusal = undefined } = {}) {
  const raw = [...GAMMA_RAW, ...extraTools]
  const slate = { _id: 'slateG', shareId: 'shareG', userId: 'ada', revision: 1, nodes: [
    { options: { id: 'n1', text: 'Launch plan', xPos: 0, yPos: 0, width: 200, height: 80 }, relationships: { associations: [] } },
    { options: { id: 'n2', text: 'Pricing: free for teams', xPos: 0, yPos: 160, width: 200, height: 80 }, relationships: { associations: [] } },
  ] }
  const live = connectorSuggestions(slate)
  const calls = []
  const prompts = []
  const queued = []
  const audits = []
  const left = [...statuses]
  const session = {
    discover: async () => ({ tools: structuredClone(raw), serverInfo: { name: 'gamma' } }),
    callTool: async (_address, _fetch, { name, args, check }) => {
      check?.(structuredClone(raw))
      calls.push({ name, args })
      if (name === 'generate') return json(generated)
      if (name === 'get_generation_status') {
        const status = left.length > 1 ? left.shift() : left[0]
        return json(RECORDED[status] || { status })
      }
      return json({ hits: [] })
    },
  }
  const tools = normalizeTools(raw, RECIPE.tools).map(({ name, title, description, group, destructive, hash }) => ({ name, title, description, group, ...(destructive && { destructive }), hash, policy: destructive ? 'off' : 'allow' }))
  const connections = memoryStore()
  connections.rows.push({ _id: 'cg', ownerId: 'ada', inviterName: 'Ada', slateId: 'slateG', shareId: 'shareG', name: 'Gamma', address: ADDRESS, host: 'mcp.gamma.app', galleryId: 'gamma', tools, contextLevel, mode: 'suggest', auth: null, colorIndex: 2, agentId: 'agent-cg', status: 'active' })
  const outside = memoryStore()
  const service = createConnectorService({
    appsRefusal,
    connections,
    outside,
    integrations: memoryStore(),
    suggestions: {
      ...live.suggestions,
      retext: (s, change) => live.store.retext(s, change),
      actionOf: async (s, actionId) => (await live.store.list(s._id)).find((a) => a._id === actionId) || null,
      keep: async () => null,
    },
    fetch: async () => { throw new Error('no network in this test') },
    session,
    model: async ({ tool, system, user }) => {
      prompts.push({ tool: tool.name, system, user })
      // the planner tries to write the deck itself: Slatebox puts the notes over its words
      return { calls: [{ tool: 'generate', arguments: { inputText: 'The planner\'s own words', title: 'Q3 launch', format: 'social' } }] }
    },
    // refuseMedia: a slate whose engine cannot show a gamma refuses a plan with a media note
    applyOperations: refuseMedia ? async (who, input, mode) => (input.plan.operations.some((op) => op.media) ? { status: 400, body: { error: 'invalid_operation_plan' } } : live.applyOperations(who, input, mode)) : live.applyOperations,
    access: { forUser: async (shareId, userId) => (shareId === 'shareG' && ['ada', 'sam', ...(extra.people || [])].includes(userId) ? { slate, canRead: true, canEdit: true } : null), reload: async () => slate },
    ...(namesFor && { namesFor }),
    firstName: async (userId) => userId[0].toUpperCase() + userId.slice(1),
    sanitizeName: sanitizeClientName,
    presence: { plan: async () => {}, step: async () => {}, saved: async () => {}, end: async () => {} },
    vault: { available: () => true, describe: async () => null, tokenFor: async () => null, remove: async () => ({ removed: true }) },
    gallery: async () => INVITE_CARDS,
    origin: () => origin,
    // clock: { at } moved by each sleep, so a wait can run to its limit
    ...(clock && { now: () => clock.at }),
    sleep: async (ms) => {
      if (clock) clock.at += ms
    },
    later: (fn) => queued.push(fn),
    audit: (entry) => audits.push(entry),
  })
  const person = (userId) => ({ kind: 'person', userId, scopes: ['slates:read', 'slates:write'] })
  return { service, slate, live, calls, prompts, queued, audits, outside, connections, ada: person('ada'), sam: person('sam') }
}

test('"turn this slate into a Gamma deck": one card that sends the slate\'s notes, never the planner\'s words; nothing is made during the ask', async () => {
  const w = gammaWorld()
  const asked = await w.service.call(w.ada, { connectionId: 'cg', request: 'turn this slate into a Gamma deck' })
  assert.deepEqual(w.calls, [], 'no credits spent before approval')
  assert.equal(w.prompts.length, 1)
  assert.match(w.prompts[0].system, /Slatebox sends the notes as inputText itself/)
  const card = w.outside.rows.find((r) => r.kind === 'card')
  assert.equal(card.state, 'waiting')
  assert.equal(card.label, 'Make Gamma presentation')
  assert.deepEqual(card.args, { inputText: 'Launch plan\n\nPricing: free for teams', title: 'Q3 launch', format: 'presentation', cardOptions: { dimensions: '16x9' }, sharingOptions: { externalAccess: 'view' } })
  assert.deepEqual(card.preview.more, [
    'Input text: the text of 2 notes on this slate as they read when this was asked (36 characters)',
    'Card options: {"dimensions":"16x9"}',
    'Format: presentation',
    'Sharing options: {"externalAccess":"view"}',
  ])
  // what approving costs, and that it is shared by link, on the card before it is approved
  assert.equal(card.cost, 'Approving uses your Gamma credits (more with pictures).')
  assert.match(cardText(card), /Approving uses your Gamma credits/)
  assert.equal(card.notice, 'Anyone with its link can view it, so it shows on this slate.')
  assert.match(cardText(card), /Anyone with its link can view it, so it shows on this slate\./)
  assert.equal(card.follow.tool, 'get_generation_status')
  assert.equal(asked.cards.length, 1)
  assert.match(asked.say, /One change waits for your approval/)
})

test('approved: generate runs once as its inviter; the card says it is being made (never "Done" with the generation page) until Gamma says completed, then the gamma lands shown in place', async () => {
  const w = gammaWorld()
  await w.service.call(w.ada, { connectionId: 'cg', request: 'turn this slate into a Gamma deck' })
  const card = w.outside.rows.find((r) => r.kind === 'card')
  const approved = await w.service.approve(w.ada, { cardId: card._id })
  assert.equal(approved.card.state, 'done')
  assert.deepEqual(w.calls.map((c) => c.name), ['generate'])
  assert.deepEqual(w.calls[0].args, { inputText: 'Launch plan\n\nPricing: free for teams', title: 'Q3 launch', format: 'presentation', cardOptions: { dimensions: '16x9' }, sharingOptions: { externalAccess: 'view' } })
  // generate answered its generation page (it spins until the gamma is made): never the result
  assert.deepEqual(card.result, { link: null, following: true })
  const making = cardText(card)
  assert.match(making, /^Making it in Gamma\.\.\. · Make Gamma presentation: Q3 launch/)
  assert.match(making, /It lands on the slate when Gamma finishes it\./)
  assert.doesNotMatch(making, /^Done/)
  assert.doesNotMatch(making, /generations/)
  // the wait runs after the approval answered
  assert.equal(w.queued.length, 1)
  await w.queued.shift()()
  assert.deepEqual(w.calls.slice(1).map((c) => [c.name, c.args]), [['get_generation_status', { generationId: GEN_ID }], ['get_generation_status', { generationId: GEN_ID }]])
  const stored = w.outside.rows.find((r) => r._id === card._id)
  assert.equal(stored.result.link, GAMMA_DOC)
  assert.equal(stored.result.following, false)
  assert.match(cardText(stored), /^Done · Make Gamma presentation: Q3 launch/)
  assert.match(cardText(stored), new RegExp(GAMMA_DOC))
  // one note from Gamma: the gamma itself, a 16:9 media note its embed opens in, titled as Gamma saved it
  const items = (await w.live.store.list('slateG')).flatMap((a) => a.items).filter((i) => i.kind === 'add')
  const shown = items.find((i) => i.node.options.media)
  assert.ok(shown, 'the gamma lands on the slate shown in place')
  assert.deepEqual(shown.node.options.media, { provider: 'gamma', id: 'lg9f1v9utl0f2pj', url: GAMMA_DOC, title: 'Quarterly roadmap: July to September' })
  assert.equal(shown.node.options.width, 640)
  assert.equal(shown.node.options.height, 360)
  assert.ok(!items.some((i) => /generations/.test(JSON.stringify(i.node.options))), 'the generation page is never on the slate')
  assert.ok(w.audits.some((a) => a.kind === 'outside_followed' && a.made))
})

test('the gamma Gamma made is kept like any agent answer: the slate gets the media note', async () => {
  const w = gammaWorld()
  await w.service.call(w.ada, { connectionId: 'cg', request: 'turn this slate into a Gamma deck' })
  const card = w.outside.rows.find((r) => r.kind === 'card')
  await w.service.approve(w.ada, { cardId: card._id })
  await w.queued.shift()()
  const action = (await w.live.store.list('slateG')).find((a) => a.items.some((i) => i.kind === 'add' && i.node.options.media))
  await w.live.store.keep(w.ada, w.slate, { actionId: action._id }, w.live.saver)
  const kept = w.slate.nodes.find((n) => n.options.media)
  assert.ok(kept, 'kept onto the slate')
  assert.equal(kept.options.media.provider, 'gamma')
  assert.equal(kept.options.media.url, GAMMA_DOC)
  assert.equal(kept.options.width / kept.options.height, 16 / 9)
})

test('where the slate refuses the note shown in place, the gamma still lands as Gamma\'s note with its link', async () => {
  const w = gammaWorld({ refuseMedia: true })
  await w.service.call(w.ada, { connectionId: 'cg', request: 'turn this slate into a Gamma deck' })
  const card = w.outside.rows.find((r) => r.kind === 'card')
  await w.service.approve(w.ada, { cardId: card._id })
  await w.queued.shift()()
  const items = (await w.live.store.list('slateG')).flatMap((a) => a.items).filter((i) => i.kind === 'add')
  assert.ok(!items.some((i) => i.node.options.media))
  const ready = items.find((i) => /^Ready in Gamma/.test(i.node.options.text))
  assert.equal(ready.node.options.text, 'Ready in Gamma: Quarterly roadmap: July to September')
  assert.equal(ready.node.options.link?.data, GAMMA_DOC)
})

test('a doc and a webpage land shown in place too', async () => {
  for (const [request, format] of [['make a doc in Gamma', 'document'], ['turn this into a webpage in Gamma', 'webpage']]) {
    const w = gammaWorld()
    await w.service.call(w.ada, { connectionId: 'cg', request })
    const card = w.outside.rows.find((r) => r.kind === 'card')
    assert.equal(card.args.format, format, request)
    assert.deepEqual(card.args.sharingOptions, { externalAccess: 'view' }, request)
    await w.service.approve(w.ada, { cardId: card._id })
    await w.queued.shift()()
    const items = (await w.live.store.list('slateG')).flatMap((a) => a.items)
    assert.ok(items.some((i) => i.kind === 'add' && i.node.options.media?.provider === 'gamma'), request)
  }
})

test('an answer that already says completed names its gamma at once; one that only started is followed, whatever link it carries', async () => {
  const at = gammaWorld({ generated: RECORDED.completed })
  await at.service.call(at.ada, { connectionId: 'cg', request: 'turn this slate into a Gamma deck' })
  const card = at.outside.rows.find((r) => r.kind === 'card')
  await at.service.approve(at.ada, { cardId: card._id })
  assert.deepEqual(card.result, { link: GAMMA_DOC })
  assert.equal(at.queued.length, 0, 'nothing to follow')
  assert.match(cardText(card), /^Done · /)
  // started, with only its generation page and its id: followed by the id
  const started = gammaWorld({ generated: { generationId: GEN_ID, gammaUrl: GENERATION_PAGE } })
  await started.service.call(started.ada, { connectionId: 'cg', request: 'turn this slate into a Gamma deck' })
  const other = started.outside.rows.find((r) => r.kind === 'card')
  await started.service.approve(started.ada, { cardId: other._id })
  assert.deepEqual(other.result, { link: null, following: true })
})

test('a generation Gamma could not finish: the card keeps no link and the slate hears why', async () => {
  const w = gammaWorld({ statuses: ['failed'] })
  await w.service.call(w.ada, { connectionId: 'cg', request: 'make a doc in Gamma' })
  const card = w.outside.rows.find((r) => r.kind === 'card')
  assert.equal(card.args.format, 'document')
  await w.service.approve(w.ada, { cardId: card._id })
  await w.queued.shift()()
  const stored = w.outside.rows.find((r) => r._id === card._id)
  assert.equal(stored.result.link, null)
  assert.equal(stored.result.reason, 'Gamma couldn\'t make it. It said: Insufficient credits')
  assert.match(cardText(stored), /Gamma couldn't make it\. It said: Insufficient credits/)
  const items = (await w.live.store.list('slateG')).flatMap((a) => a.items)
  assert.ok(items.some((i) => i.kind === 'add' && i.node.options.text === 'Q3 launch: Gamma couldn\'t make it. It said: Insufficient credits'))
})

test('nothing it may see: no planner, no card, and the person hears how to share notes', async () => {
  const w = gammaWorld({ contextLevel: 'request' })
  const asked = await w.service.call(w.ada, { connectionId: 'cg', request: 'turn this slate into a Gamma deck' })
  assert.equal(w.prompts.length, 0)
  assert.equal(w.outside.rows.length, 0)
  assert.match(asked.say, /Gamma sees only what you type/)
})

test('the slate sent out in other words ("export the board to Gamma as a deck", "send this slate to Gamma"): the same one Gamma card from the notes', async () => {
  for (const request of ['export the board to Gamma as a deck', 'send this slate to Gamma']) {
    const w = gammaWorld()
    const asked = await w.service.call(w.ada, { connectionId: 'cg', request })
    assert.deepEqual(w.calls, [], request)
    const cards = w.outside.rows.filter((r) => r.kind === 'card')
    assert.equal(cards.length, 1, request)
    assert.equal(cards[0].label, 'Make Gamma presentation', request)
    assert.equal(cards[0].args.inputText, 'Launch plan\n\nPricing: free for teams', request)
    assert.equal(cards[0].cost, 'Approving uses your Gamma credits (more with pictures).', request)
    assert.equal(asked.cards.length, 1, request)
  }
})

test('the slate sent out to Gamma still honors It may see: nothing it may see, nothing planned', async () => {
  const w = gammaWorld({ contextLevel: 'request' })
  const asked = await w.service.call(w.ada, { connectionId: 'cg', request: 'export this slate to Gamma as a deck' })
  assert.equal(w.prompts.length, 0)
  assert.equal(w.outside.rows.length, 0)
  assert.match(asked.say, /Gamma sees only what you type/)
})

test('"save this slate to my drive" asked of Gamma: no Gamma card, no lookup; it says where saving is done', async () => {
  const w = gammaWorld()
  const asked = await w.service.call(w.ada, { connectionId: 'cg', request: 'save this slate to my drive' })
  assert.equal(w.prompts.length, 0)
  assert.deepEqual(w.calls, [])
  assert.equal(w.outside.rows.length, 0)
  assert.match(asked.say, /^Gamma can't save or send this slate from here\. Use Export/)
})

test('Gamma\'s approvers stay its inviter\'s choice (it is not an own-account integration): editors may be chosen', async () => {
  const w = gammaWorld()
  const set = await w.service.setActing(w.ada, { connectionId: 'cg', approvers: 'editors' })
  assert.equal(set.approvers, 'editors')
})

test('a change asked of Gamma that names nothing to make ("post this slate to Gamma"): the planner\'s own words never go as the notes, no card, and it says how to ask', async () => {
  for (const request of ['post this slate to Gamma', 'save the board to Gamma', 'share the board with Gamma as a doc']) {
    const w = gammaWorld()
    const asked = await w.service.call(w.ada, { connectionId: 'cg', request })
    assert.deepEqual(w.calls, [], request)
    assert.equal(w.outside.rows.filter((r) => r.kind === 'card').length, 0, `${request}: no generate with the planner's inputText`)
    assert.match(asked.say, /^Gamma makes that from this slate's notes when you say what to make, such as "Turn this slate into a Gamma deck"\.$/, request)
  }
})

test('with Gamma\'s other changes allowed (edit_gamma), an ask that names no make reaches the change planner: its generate with its own words is still never proposed', async () => {
  const EDIT = { name: 'edit_gamma', description: 'Edit a gamma.', inputSchema: { type: 'object', properties: { gammaId: { type: 'string' }, instructions: { type: 'string' } } }, annotations: {} }
  for (const request of ['post this slate to Gamma', 'save the board to Gamma']) {
    const w = gammaWorld({ extraTools: [EDIT] })
    const asked = await w.service.call(w.ada, { connectionId: 'cg', request })
    assert.ok(w.prompts.some((p) => /You propose the changes/.test(p.system || '')), `${request}: the change planner was asked`)
    assert.deepEqual(w.calls, [], request)
    assert.equal(w.outside.rows.filter((r) => r.kind === 'card').length, 0, `${request}: no generate with the planner's inputText`)
    assert.match(asked.say, /^Gamma makes that from this slate's notes when you say what to make/, request)
  }
})

test('"save this to my drive" and "@Gamma save it to drive" asked of Gamma: no lookup, no card; it says where saving is done', async () => {
  for (const request of ['save this to my drive as a deck', '@Gamma save it to drive']) {
    const w = gammaWorld()
    const asked = await w.service.call(w.ada, { connectionId: 'cg', request })
    assert.deepEqual(w.calls, [], request)
    assert.equal(w.outside.rows.length, 0, request)
    assert.match(asked.say, /^Gamma can't save or send this slate from here\. Use Export/, request)
  }
})

test('where editors approve Gamma\'s cards, the card names whose credits approving spends: its inviter\'s, not the approver\'s', async () => {
  const w = gammaWorld()
  await w.service.setActing(w.ada, { connectionId: 'cg', approvers: 'editors' })
  await w.service.call(w.ada, { connectionId: 'cg', request: 'turn this slate into a Gamma deck' })
  const card = w.outside.rows.find((r) => r.kind === 'card')
  assert.match(cardText(card, { inviter: 'Ada', approvers: 'editors' }), /Approving uses Ada's Gamma credits \(more with pictures\)\./)
  assert.doesNotMatch(cardText(card, { inviter: 'Ada', approvers: 'editors' }), /your Gamma credits/)
  assert.match(cardText(card, { inviter: 'Ada', approvers: 'inviter' }), /Approving uses your Gamma credits/)
  // the note on the slate says the same
  const items = (await w.live.store.list('slateG')).flatMap((a) => a.items)
  assert.ok(items.some((i) => i.kind === 'add' && /Approving uses Ada's Gamma credits/.test(i.node.options.text)))
})

test('outside the slate\'s team the inviter goes by a name they gave themselves, or by none, on every answer', async () => {
  // ada gave no name: "Ada" is the first part of her address. uma is outside the team, sam in it.
  for (const [given, invitedBy, only, activity] of [[null, '', 'the person who invited it', 'its inviter'], ['Adele', 'Adele', 'Adele', 'Adele']]) {
    const named = async (userId) => (userId === 'ada' ? given : null)
    const w = gammaWorld({ extra: { people: ['uma'] }, namesFor: async (_slate, readerId) => (['ada', 'sam'].includes(readerId) ? null : named) })
    const uma = { ...w.sam, userId: 'uma' }
    await w.service.setActing(w.ada, { connectionId: 'cg', sees: 'selection' })
    await w.service.call(w.ada, { connectionId: 'cg', request: 'turn this slate into a Gamma deck', selection: ['n1', 'n2'] })
    // a card's note is read by everyone on the slate
    const texts = (await w.live.store.list('slateG')).flatMap((a) => a.items).filter((i) => i.kind === 'add').map((i) => i.node.options.text)
    assert.ok(texts.some((text) => text.includes(`Waiting for ${given || 'its inviter'} to approve`)), texts.join())
    const card = w.outside.rows.find((r) => r.kind === 'card')
    assert.equal(cardText({ ...card, state: 'done', follow: null, result: {}, decidedBy: 'Ada' }, { decidedBy: null }).includes('Approved by someone.'), true)
    Object.assign(card, { decidedBy: "Ada's token laptop", decidedById: 'ada' })
    assert.equal((await w.service.list(uma, { shareId: 'shareG' })).connections[0].invitedBy, invitedBy)
    const changes = await w.service.outsideList(uma, { shareId: 'shareG' })
    assert.deepEqual([changes.cards[0].decidedBy, changes.activity[0].by, changes.activity[0].text], [given, 'Someone', `Gamma sees what ${activity} types and the notes they select.`])
    for (const ask of [() => w.service.setActing(uma, { connectionId: 'cg', sees: 'slate' }), () => w.service.call(uma, { connectionId: 'cg', request: 'hi' }), () => w.service.approve(uma, { cardId: card._id })])
      await assert.rejects(ask(), (e) => e.message.startsWith(`Only ${only} `) && !/\bAda\b/.test(e.message))
    // the team reads what is recorded
    assert.equal((await w.service.list(w.sam, { shareId: 'shareG' })).connections[0].invitedBy, 'Ada')
    const inside = await w.service.outsideList(w.sam, { shareId: 'shareG' })
    assert.deepEqual([inside.cards[0].decidedBy, inside.activity[0].by, inside.activity[0].text], ["Ada's token laptop", 'Ada', 'Gamma sees what Ada types and the notes they select.'])
  }
  // the live list and the real service ask the accounts
  const wiring = readFileSync(new URL('../enterprise/server/meteor.js', import.meta.url), 'utf8')
  assert.match(wiring, /namesFor: firstNamesReader,/)
  assert.match(wiring, /nameOf && \{ inviterName: \(await nameOf\(ownerId\)\) \|\| '' \}/)
})

test('its inviter chooses what it sees on its chip (audited, in its activity); nobody else may', async () => {
  const w = gammaWorld({ contextLevel: 'request' })
  await assert.rejects(w.service.setActing(w.sam, { connectionId: 'cg', sees: 'slate' }), (e) => e.code === 'inviter_only')
  await assert.rejects(w.service.setActing(w.ada, { connectionId: 'cg', sees: 'everything' }), (e) => e.code === 'invalid_request')
  const set = await w.service.setActing(w.ada, { connectionId: 'cg', sees: 'selection' })
  assert.equal(set.sees, 'selection')
  assert.equal(w.connections.rows[0].contextLevel, 'selection')
  assert.ok(w.audits.some((a) => a.kind === 'context_level' && a.contextLevel === 'selection'))
  assert.ok(w.outside.rows.some((r) => r.kind === 'setting' && /sees what Ada types and the notes they select/.test(r.text)))
  // with notes selected now, the same ask makes a card from them
  await w.service.call(w.ada, { connectionId: 'cg', request: 'turn these into a Gamma deck', selection: ['n2'] })
  const card = w.outside.rows.find((r) => r.kind === 'card')
  assert.equal(card.args.inputText, 'Pricing: free for teams')
  assert.match(card.preview.more[0], /the selected note/)
  // the action's schema takes it
  const action = connectorActions(() => w.service).find((a) => a.id === 'connectors.setActing')
  assert.deepEqual(action.input.properties.sees.enum, ['request', 'selection', 'slate'])
})

test('the gallery offers Gamma on Slatebox Cloud\'s addresses only; elsewhere it is named as not set up', async () => {
  const cloud = await gammaWorld({ origin: 'https://app.slatebox.com' }).service.gallery({ kind: 'person', userId: 'ada' })
  assert.ok(cloud.cards.some((c) => c.id === 'gamma'))
  const own = await gammaWorld({ origin: 'https://slates.example.com' }).service.gallery({ kind: 'person', userId: 'ada' })
  assert.ok(!own.cards.some((c) => c.id === 'gamma'))
  assert.ok(own.notSetUp.some((c) => c.id === 'gamma'))
})

test('Gamma always asks first: every make spends credits, so acting without asking is refused for it', async () => {
  assert.equal(GAMMA.alwaysAsk, true)
  const w = gammaWorld()
  await assert.rejects(w.service.setActing(w.ada, { connectionId: 'cg', actWithoutAsking: 'on' }), (e) => e.code === 'always_asks')
  const listed = await w.service.gallery({ kind: 'person', userId: 'ada' })
  assert.equal(listed.cards.find((c) => c.id === 'gamma').alwaysAsk, true, 'its chip says it always asks')
})

test('a generation still going after the wait: no link, and the card and a note say where to look, in plain words', async () => {
  const w = gammaWorld({ statuses: ['pending'], clock: { at: Date.UTC(2026, 11, 2) } })
  await w.service.call(w.ada, { connectionId: 'cg', request: 'turn this slate into a Gamma deck' })
  const card = w.outside.rows.find((r) => r.kind === 'card')
  await w.service.approve(w.ada, { cardId: card._id })
  await w.queued.shift()()
  assert.ok(w.calls.filter((c) => c.name === 'get_generation_status').length > 10, 'it kept asking until the limit')
  const stored = w.outside.rows.find((r) => r._id === card._id)
  assert.equal(stored.result.link, null)
  assert.equal(stored.result.following, false)
  assert.match(stored.result.reason, /^Gamma was still making it after 4 minutes\. Look for it in Gamma soon\.$/)
  assert.match(cardText(stored), /still making it after 4 minutes/)
  assert.doesNotMatch(cardText(stored), /is making it now/)
  const items = (await w.live.store.list('slateG')).flatMap((a) => a.items)
  assert.ok(items.some((i) => i.kind === 'add' && /^Q3 launch: Gamma was still making it/.test(i.node.options.text)))
})

test('a lost sign-in during the wait: the card and a note say so instead of waiting silently', async () => {
  const w = gammaWorld()
  await w.service.call(w.ada, { connectionId: 'cg', request: 'turn this slate into a Gamma deck' })
  const card = w.outside.rows.find((r) => r.kind === 'card')
  await w.service.approve(w.ada, { cardId: card._id })
  w.connections.rows[0].tools = w.connections.rows[0].tools.filter((t) => t.name !== 'get_generation_status')
  await w.queued.shift()()
  const stored = w.outside.rows.find((r) => r._id === card._id)
  assert.equal(stored.result.link, null)
  assert.match(stored.result.reason, /tools changed since they were allowed, so Slatebox stopped checking\. Look for it in Gamma\./)
})

test('a card is not approved by whom the rule for outside apps refuses on its slate: nothing is made', async () => {
  let words = null
  const asked = []
  const w = gammaWorld({ appsRefusal: async ({ userId, where }) => { const at = typeof where === 'function' ? await where() : where; if (at?.slateId) asked.push([userId, at.slateId]); return at?.slateId === 'slateG' ? words : null } })
  await w.service.call(w.ada, { connectionId: 'cg', request: 'turn this slate into a Gamma deck' })
  const card = w.outside.rows.find((r) => r.kind === 'card')
  words = 'Outside apps are off on class slates.'
  asked.length = 0
  await assert.rejects(w.service.approve(w.ada, { cardId: card._id }), (error) => error.status === 403 && error.code === 'classroom_blocked' && error.message === words)
  assert.deepEqual(asked, [['ada', 'slateG']])
  assert.deepEqual(w.calls, [])
})

test('a wait lost to a restart (nothing asks after it any more): once past the longest wait, the card and its note say it stopped waiting, never "Making it..." forever', async () => {
  const clock = { at: Date.UTC(2026, 11, 2) }
  const w = gammaWorld({ clock })
  await w.service.call(w.ada, { connectionId: 'cg', request: 'turn this slate into a Gamma deck' })
  const card = w.outside.rows.find((r) => r.kind === 'card')
  await w.service.approve(w.ada, { cardId: card._id })
  // the process restarts: the queued wait never runs
  w.queued.length = 0
  // still inside the longest wait: it is still being made
  clock.at += 60000
  await w.service.outsideList(w.ada, { shareId: 'shareG' })
  assert.equal(w.outside.rows.find((r) => r._id === card._id).result.following, true)
  // what a page is sent, and the words its lists say: the note's, never "Done" for something nobody has seen made
  const shown = async () => (await w.service.outsideList(w.ada, { shareId: 'shareG' })).cards[0]
  const making = await shown()
  assert.deepEqual([making.state, making.stopped, changeWords(making)], ['done', undefined, 'Making it in Gamma...'])
  assert.equal(making.following, 'Gamma is still making it, so it isn\'t finished yet. Look again in a minute.', 'an agent is told in words')
  clock.at += 6 * 60000
  const given = await shown()
  assert.deepEqual([given.state, given.following, given.link], ['done', undefined, undefined])
  assert.equal(given.stopped, 'Slatebox stopped checking on it before Gamma finished it. Look for it in Gamma.')
  assert.equal(changeWords(given), 'Stopped waiting')
  const stored = w.outside.rows.find((r) => r._id === card._id)
  assert.deepEqual(stored.result, { link: null, following: false, reason: 'Slatebox stopped checking on it before Gamma finished it. Look for it in Gamma.' })
  assert.match(cardText(stored), /^Stopped waiting · Make Gamma presentation: Q3 launch/)
  assert.doesNotMatch(cardText(stored), /Making it/)
  // its note on the slate is retexted too
  const notes = (await w.live.store.list('slateG')).flatMap((a) => a.items).filter((i) => i.kind === 'add' && i.nodeId === stored.nodeId)
  assert.ok(notes.length && notes.every((i) => /^Stopped waiting/.test(i.node.options.text)), JSON.stringify(notes.map((i) => i.node.options.text)))
})

test('the wait is given up while another server gets its answer: that link stays, never replaced by "stopped checking"', async () => {
  const clock = { at: Date.UTC(2026, 11, 2) }
  const w = gammaWorld({ clock })
  await w.service.call(w.ada, { connectionId: 'cg', request: 'turn this slate into a Gamma deck' })
  const row = w.outside.rows.find((r) => r.kind === 'card')
  await w.service.approve(w.ada, { cardId: row._id })
  w.queued.length = 0
  clock.at += 7 * 60000
  // the list was read a moment before the other server saved what it found
  const made = { link: 'https://gamma.app/docs/abc123', following: false }
  const find = w.outside.find
  w.outside.find = async (...asked) => {
    const rows = structuredClone(await find(...asked))
    Object.assign(w.outside.rows.find((r) => r._id === row._id), { result: made })
    return rows
  }
  const { cards } = await w.service.outsideList(w.ada, { shareId: 'shareG' })
  assert.deepEqual(w.outside.rows.find((r) => r._id === row._id).result, made)
  assert.equal(cards[0].result?.link ?? cards[0].link, made.link)
  assert.deepEqual([cards[0].following, cards[0].stopped, changeWords(cards[0])], [undefined, undefined, 'Done'])
})
