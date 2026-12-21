// Agent-made slates, shared (agent-slate-share-loop, 2026-12-14). PROD, 7 days: outside agents made 21 slates and their
// owners hand-edited 13, yet 0 were shared and nobody else came in. Every OAuth connection held slates:read and
// slates:write only, the share line rode on every result with nothing saying when to ask, and "Made by <agent> for you"
// showed once in 4 owner visits (its once-in-14-days rule). This holds the fixes:
//   (1) the MCP say line offers the team a way in once per slate (hosted /mcp; the stdio package has its own test);
//   (2) the OAuth default (and the 401) offers slates:share, in plain words on the consent page;
//   (3) the agent-made card comes back until shared or put away, Copy edit link is the one big action, with a small cheer;
//   (4) the owner hears "X joined your slate" in the bell;
//   (5) the growth funnel counts agent-slate-share-offered / -link-copied / -teammate-joined.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { OFFER_SAY_INVITE, OFFER_SAY_SHARE, PERSON_SAY, forPerson, memoryShareOffers, offeredShareIds } from '../web/app/server/actions/agent-surface.mjs'
import { createMcpHandler } from '../web/app/server/mcp/endpoint.mjs'
import { OFFER_TTL_DAYS, createShareOffers } from '../web/app/server/mcp/share-offers.mjs'
import { ALL_INDEXES as declared } from '../web/app/server/indexes/all.mjs'
import { DEFAULT_SCOPES } from '../web/app/server/oauth/core.mjs'
import { tokenPermissions } from '../web/app/imports/api/common/token-permissions.mjs'
import { AGENT_SLATE_STEPS, SIDE_STEPS, STEPS, agentSlateKind } from '../web/app/imports/api/common/growth.mjs'
import { createGrowthFunnel } from '../web/app/server/growth/funnel-core.mjs'
import { createAgentSlates } from '../web/app/server/growth/adoption-core.mjs'
import { JOIN_NOTICES_PER_SLATE, JOIN_NOTICE_TTL_DAYS, cleanName, createJoinNotices, joinNoticeText } from '../web/app/server/presence/join-notice.mjs'
import { agentMadeAway, agentMadeAwayKey, teammateReason, teammateWaitMs, TEAMMATE_SETTLE_MS } from '../web/app/imports/api/common/teammate-nudge.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const ORIGIN = 'https://app.slatebox.com'
const exec = JSON.parse(read('web/app/server/actions/generated/exec-tool.json'))
const saved = (result, method = 'slates.create', calls = null) => ({
  execId: 'x1', status: 'completed', mode: 'save', idempotencyKey: 'k', logs: [], usage: { calls: 1, maxCalls: 64 },
  calls: calls || [{ n: 1, method, mode: 'save', ok: true, status: 200, ms: 3 }], result,
})

// ---------------------------------------------------------------- (1) the offer, once per slate

// A /mcp handler with the SDK faked down to the one call handler, as agent-onramps.test.mjs does.
function harness({ shareOffers, scopes = ['slates:read', 'slates:write', 'slates:share'] } = {}) {
  let callHandler
  class Server {
    setRequestHandler(schema, fn) { if (schema === 'call') callHandler = fn }
    async connect() {}
    async close() {}
  }
  const replies = []
  class StreamableHTTPServerTransport {
    async handleRequest(_req, res, body) {
      replies.push(await callHandler({ params: body.params }))
      res.status(200).json({ jsonrpc: '2.0', id: body.id, result: {} })
    }
    async close() {}
  }
  const sdk = { Server, StreamableHTTPServerTransport, ListToolsRequestSchema: 'list', CallToolRequestSchema: 'call' }
  const state = { next: saved({ shareId: 'abc123', revision: 3 }, 'slates.applyOperations') }
  const registry = { get: () => null, run: async () => ({ body: state.next }) }
  const res = () => {
    const r = { headers: {}, statusCode: 0, setHeader: (k, v) => { r.headers[k] = v }, status: (c) => { r.statusCode = c; return r }, json: (b) => { r.body = b; return r }, on: () => {}, writeHead: () => {} }
    return r
  }
  // a new handler per call, as a fleet of server processes would answer: the store is what remembers
  const call = async (name, args, userId = 'ann') => {
    const handle = createMcpHandler({
      sdk, registry, manifest: { methods: [] }, tools: exec, version: '1', appOrigin: ORIGIN, typedTools: 'core',
      authenticate: async () => ({ kind: 'agent', userId, tokenId: 'tok', oauth: true, scopes }),
      ...(shareOffers && { shareOffers }),
    })
    replies.length = 0
    await handle({ method: 'POST', headers: {}, body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } } }, res())
    return replies[0]
  }
  return { call, state }
}
const edit = ['edit_slate', { shareId: 'abc123', plan: { expectedRevision: 2, operations: [] } }]
const script = ['exec', { intent: 'Edit', code: 'return 1' }]

test('hosted /mcp: the first result that hands over a slate asks the agent to offer an invite; later ones give the link only', async () => {
  const shareOffers = memoryShareOffers()
  const { call, state } = harness({ shareOffers })
  const first = await call(...edit)
  assert.equal(first.structuredContent.forPerson.say, `${PERSON_SAY} ${OFFER_SAY_INVITE}`)
  assert.match(first.content[0].text, /\nsay: Give the person this link[^\n]*Then ask once whether they want their team on it: you can make an invite link/)
  assert.match(first.content[0].text, /\nshare: Offer to bring their team in: slatebox\.slates\.issueInvite/)
  // the same slate again, by a typed tool or a script: the link, no offer, no share line
  for (const again of [await call(...edit), await call(...script)]) {
    assert.deepEqual(again.structuredContent.forPerson.open, [`${ORIGIN}/canvas/abc123`])
    assert.equal(again.structuredContent.forPerson.say, PERSON_SAY)
    assert.equal(again.structuredContent.forPerson.share, undefined)
    assert.doesNotMatch(again.content[0].text, /\nshare: |Then ask once|Then tell them once/)
  }
  // another person's agent on the same slate: their own first offer
  assert.match((await call(...edit, 'bob')).structuredContent.forPerson.say, /Then ask once/)
  // a new slate: its own offer
  state.next = saved({ shareId: 'def456', url: `${ORIGIN}/canvas/def456` })
  assert.match((await call(...script)).structuredContent.forPerson.say, /Then ask once/)
  // an invite made on an offered slate still says to send it
  state.next = saved({ shareId: 'abc123', url: `${ORIGIN}/canvas/inviteKey` }, 'slates.issueInvite')
  assert.match((await call(...script)).content[0].text, /\nshare: Send the invitation link to the team/)
  // a read hands over nothing and offers nothing
  state.next = saved({ shareId: 'zzz999' }, 'slates.get', [{ n: 1, method: 'slates.get', mode: null, ok: true, status: 200, ms: 1 }])
  assert.equal((await call(...script)).structuredContent.forPerson, undefined)
  state.next = saved({ shareId: 'zzz999', revision: 2 }, 'slates.applyOperations')
  assert.match((await call(...script)).structuredContent.forPerson.say, /Then ask once/, 'the read did not use up its offer')
})

test('hosted /mcp: without slates:share the offer is the Share step; a store that fails offers again rather than never', async () => {
  const { call } = harness({ shareOffers: memoryShareOffers(), scopes: ['slates:read', 'slates:write'] })
  const reply = await call(...edit)
  assert.equal(reply.structuredContent.forPerson.say, `${PERSON_SAY} ${OFFER_SAY_SHARE}`)
  assert.match(OFFER_SAY_SHARE, /Share on the slate/)
  assert.doesNotMatch(reply.content[0].text, /issueInvite|create_slate_invite/)
  const broken = harness({ shareOffers: { offer: async () => { throw new Error('mongo down') } } })
  for (let i = 0; i < 2; i += 1) assert.match((await broken.call(...edit)).structuredContent.forPerson.say, /Then ask once/)
  // the words: plain, "agent" never "AI", said once
  for (const words of [OFFER_SAY_INVITE, OFFER_SAY_SHARE]) {
    assert.doesNotMatch(words, /\bAI\b|!/)
    assert.match(words, /\bonce\b/)
  }
  assert.deepEqual(offeredShareIds([`${ORIGIN}/canvas/a1`, 'nope', `${ORIGIN}/canvas/b2#x`]), ['a1', 'b2'])
  assert.equal(forPerson(saved({ shareId: 'a1' }, 'slates.applyOperations'), { origin: ORIGIN, offer: false }).share, undefined)
})

test('the offer store: one row per account and slate, a duplicate is not new, the funnel told once per new slate with its kind', async () => {
  const rows = new Map()
  const collection = {
    async insertMany(docs) {
      const writeErrors = []
      const insertedIds = {}
      docs.forEach((doc, index) => {
        if (rows.has(doc._id)) writeErrors.push({ index, code: 11000 })
        else { rows.set(doc._id, doc); insertedIds[index] = doc._id }
      })
      if (writeErrors.length) throw Object.assign(new Error('E11000'), { writeErrors, insertedIds })
      return { insertedIds }
    },
  }
  const told = []
  const store = createShareOffers({ rows: collection, onOffered: (info) => { told.push(info) }, now: () => 1_000 })
  assert.equal(await store.offer('ann', ['a1'], { canShare: true }), true)
  assert.equal(await store.offer('ann', ['a1'], { canShare: true }), false)
  assert.equal(await store.offer('ann', ['a1', 'b2'], { canShare: false }), true)
  assert.equal(await store.offer('bob', ['a1'], { canShare: null }), true)
  assert.equal(await store.offer('', ['a1']), false)
  assert.equal(await store.offer('ann', []), false)
  assert.deepEqual([...rows.keys()], ['ann:a1', 'ann:b2', 'bob:a1'])
  assert.deepEqual(rows.get('ann:a1'), { _id: 'ann:a1', at: new Date(1_000) }, 'no content, no name')
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(told, [{ userId: 'ann', shareId: 'a1', canShare: true }, { userId: 'ann', shareId: 'b2', canShare: false }, { userId: 'bob', shareId: 'a1', canShare: null }])
  // anything but a duplicate is a real failure (the endpoint then offers again)
  const failing = createShareOffers({ rows: { insertMany: async () => { throw Object.assign(new Error('boom'), { code: 6 }) } } })
  await assert.rejects(failing.offer('ann', ['a1']), /boom/)
  // the glue: kept on every install, counted on Cloud (growthStep), its kind invite or share; handed to the endpoint
  const glue = read('web/app/server/mcp/meteor.js')
  assert.match(glue, /new Mongo\.Collection\('agentShareOffers'\)\.rawCollection\(\)/)
  assert.match(glue, /onOffered: \(\{ userId, canShare \}\) => growthStep\(userId, 'agent-slate-share-offered', canShare === false \? 'share' : 'invite'\)/)
  assert.match(glue, /lastClientOf,\n\s*shareOffers,/)
  // its TTL index is declared (made once per build), never a createIndex at every server start (index-sites.test.mjs)
  assert.doesNotMatch(glue, /createIndex|ensureShareOfferIndexes/)
  assert.ok(declared.some(([c, key, opts]) => c === 'agentShareOffers' && key.at === 1 && opts?.expireAfterSeconds === OFFER_TTL_DAYS * 86400))
})

// ---------------------------------------------------------------- (2) the OAuth default offers slates:share

test('a connecting agent is offered reading, editing and inviting, each a box the person may untick, in plain words', () => {
  assert.deepEqual([...DEFAULT_SCOPES], ['slates:read', 'slates:write', 'slates:share'])
  assert.ok(!DEFAULT_SCOPES.includes('slates:delete'), 'deleting is never asked up front')
  const share = tokenPermissions.find((p) => p.scope === 'slates:share')
  assert.equal(share.label, 'Invite people to slates I own, and send my work to the library')
  assert.match(share.explain, /invite links/)
  assert.match(share.explain, /Opening something to more people is held until it is confirmed\.$/)
  assert.doesNotMatch(`${share.label} ${share.explain}`, /\bAI\b|invitation links, which/)
  // true: issueInvite needs slates:share and is held for the person's yes (the gate's widens_access rule)
  assert.match(read('web/app/server/actions/slate-invite-issue.mjs'), /scope: 'slates:share',/)
  assert.match(read('web/app/server/exec/gate.mjs'), /\(action\.scope === 'slates:share' && !action\.destructive\)/)
  // the consent page shows every asked scope ticked, each one can be unticked, and the answer keeps only the ticked ones
  const page = read('web/app/imports/ui/pages/OAuthConsent.jsx')
  assert.match(page, /setChosen\(found \? found\.scopes : \[\]\)/)
  assert.match(page, /checked \? \[\.\.\.current, scope\] : current\.filter\(\(item\) => item !== scope\)/)
  assert.match(read('web/app/server/oauth/core.mjs'), /const granted = Array\.isArray\(scopes\) \? request\.scopes\.filter\(\(scope\) => scopes\.includes\(scope\)\) : request\.scopes/)
  // the 401 asks for the same
  assert.match(read('web/app/server/mcp/endpoint.mjs'), /const advertised = challengeScopes \|\| \[\.\.\.DEFAULT_SCOPES\]/)
})

// ---------------------------------------------------------------- (3) the card on an agent's slate

test('"Made by <agent> for you" comes back each visit until shared or put away; put away sticks per slate', () => {
  const ready = { own: true, private: true, sinceMs: TEAMMATE_SETTLE_MS, agentMade: 'ChatGPT', quiet: false }
  assert.equal(teammateReason(ready), 'agent-made', 'the browser\'s quiet does not hold it back')
  assert.equal(teammateReason({ ...ready, private: false }), null, 'shared: nothing left to ask')
  assert.equal(teammateReason({ ...ready, agentAway: true }), null)
  assert.equal(teammateWaitMs({ sinceMs: 0, agentMade: 'ChatGPT' }), TEAMMATE_SETTLE_MS)
  assert.equal(teammateWaitMs({ sinceMs: 0, agentMade: 'ChatGPT', agentAway: true }), 60_000)
  assert.equal(agentMadeAwayKey('abc'), 'slatebox:agent-made-away:abc')
  assert.equal(agentMadeAway('2026-12-14'), true)
  assert.equal(agentMadeAway(null), false)
  assert.equal(agentMadeAway(''), false)
  const card = read('web/app/imports/ui/components/TeammateNudge.jsx')
  assert.match(card, /const agentAway = loaded && agentMadeAway\(read\(agentMadeAwayKey\(shareId\)\)\)/)
  assert.match(card, /if \(isAgentCard && !result\) write\(agentMadeAwayKey\(shareId\), today\(\)\)/)
  assert.match(card, /if \(reason !== 'agent-made'\) write\(TEAMMATE_SEEN_KEY, today\(\)\)/)
})

test('Copy edit link is the one big action on the agent card, counted once, with a small cheer that reduced motion makes still', () => {
  const card = read('web/app/imports/ui/components/TeammateNudge.jsx')
  // one tap: the press copies (no dialog), and on the agent card it is the large, full-width button with an icon
  assert.match(card, /<Button ref=\{copyButton\} size=\{isAgentCard \? 'medium' : 'small'\} variant="contained"[^>]*data-teammate-nudge-copy=""/)
  assert.match(card, /startIcon=\{isAgentCard \? <ContentCopy fontSize="small" \/> : undefined\}/)
  assert.match(card, /\.\.\.\(isAgentCard && \{ flexBasis: '100%', minHeight: 44, fontWeight: 600 \}\)/)
  assert.match(card, /onClick=\{\(\) => press\(false\)\}>\{TEAMMATE_COPY\.copy\}<\/Button>/)
  // copied or sent: reported (agent card only) and, for a copy, cheered from the button
  assert.match(card, /if \(!isAgentCard \|\| \(state !== 'copied' && state !== 'sent'\)\) return\n\s*reportAgentCopied\(slate\.options\?\.id, state === 'sent' \? 'send' : 'copy'\)\n\s*if \(state === 'copied'\) cheerCopy\(copyButton\.current\)/)
  for (const path of [/try \{ await navigator\.clipboard\.writeText\(url\); landed\('copied', url\) \}/, /landed\('copied', await link\)/, /if \(sent === 'sent'\) landed\('sent', url\)/]) assert.match(card, path)
  assert.match(card, /Meteor\.callAsync\(CONSTANTS\.methods\.growth\.teammate, \{ step: 'agent-copied', slateId, how \}\)/)
  assert.match(card, /if \(!Meteor\.userId\(\) \|\| !growthOn\(Meteor\.settings\) \|\| privacySignal\(\) \|\| typeof slateId !== 'string'\) return/)
  assert.match(card, /celebrate\(\{ size: 'small', origin, reason: 'copied' \}\)/)
  // the card itself still has no motion of its own; the burst is the delight module's, which honors reduced motion
  assert.doesNotMatch(card, /transition|animation|@keyframes|Slide|Grow|Fade|Zoom|Collapse/)
  const delight = read('web/app/imports/ui/delight/index.js')
  assert.match(delight, /if \(prefersReducedMotion\(\)\) return stillSuccess\(reason\)/)
  assert.match(delight, /copied: '✓ Link copied'/)
  // the server counts it only on the caller's own agent-made slate
  const glue = read('web/app/server/growth/meteor.js')
  assert.match(glue, /if \(!slate \|\| slate\.userId !== this\.userId \|\| typeof slate\.options\?\.\[AGENT_MADE_FIELD\] !== 'string'\) return false\n\s*return agentSlates\.copied\(\{ slateId: String\(slate\._id\), ownerId: this\.userId, how: input\.how === 'send' \? 'send' : 'copy' \}\)/)
})

// ---------------------------------------------------------------- (4) "X joined your slate"

function joinWorld({ slates = {}, names = {} } = {}) {
  const rows = new Map()
  const notices = {
    async insertOne(doc) { if (rows.has(doc._id)) throw Object.assign(new Error('dup'), { code: 11000 }); rows.set(doc._id, doc) },
    async countDocuments({ slateId }) { return [...rows.values()].filter((r) => r.slateId === slateId).length },
  }
  const told = []
  let reads = 0
  const joins = createJoinNotices({
    notices,
    slateOf: async (id) => { reads += 1; return slates[id] || null },
    nameOf: async (id) => names[id] || null,
    notify: async (n) => { told.push(n) },
    log: { warn() {} },
  })
  return { joins, told, rows, reads: () => reads }
}

test('the owner hears once per person that someone joined their agent-made slate: a quiet line in the bell, no address', async () => {
  const slates = {
    s1: { userId: 'owner', shareId: 'abc123', name: 'Launch plan', madeByAgent: 'ChatGPT' },
    s2: { userId: 'owner', shareId: 'def456', name: 'Mine', madeByAgent: undefined },
  }
  const w = joinWorld({ slates, names: { sam: 'Sam Lee', mail: 'sam@example.com' } })
  assert.equal(await w.joins.arrive({ slateId: 's1', personKey: 'k-owner', userId: 'owner', member: true }), false, 'the owner\'s own tab')
  assert.equal(await w.joins.arrive({ slateId: 's1', personKey: 'k-sam', userId: 'sam', member: true }), true)
  assert.equal(await w.joins.arrive({ slateId: 's1', personKey: 'k-sam', userId: 'sam', member: true }), false, 'once per person')
  assert.equal(await w.joins.arrive({ slateId: 's1', personKey: 'k-guest', userId: 'g1', member: false }), true)
  assert.equal(await w.joins.arrive({ slateId: 's1', personKey: 'k-mail', userId: 'mail', member: true }), true)
  assert.deepEqual(w.told, [
    { ownerId: 'owner', text: 'Sam Lee joined your slate "Launch plan".', url: '/canvas/abc123' },
    { ownerId: 'owner', text: 'A guest joined your slate "Launch plan".', url: '/canvas/abc123' },
    { ownerId: 'owner', text: 'A guest joined your slate "Launch plan".', url: '/canvas/abc123' },
  ], 'a name that looks like an address is never shown')
  // a slate nobody's agent made: never, and not read again on every token refresh
  assert.equal(await w.joins.arrive({ slateId: 's2', personKey: 'k-sam', userId: 'sam', member: true }), false)
  const before = w.reads()
  assert.equal(await w.joins.arrive({ slateId: 's2', personKey: 'k-other', userId: 'x', member: true }), false)
  assert.equal(w.reads(), before)
  // at most JOIN_NOTICES_PER_SLATE people per slate
  for (let i = 0; i < 10; i += 1) await w.joins.arrive({ slateId: 's1', personKey: `k-${i}`, userId: `u${i}`, member: false })
  assert.equal(w.told.length, JOIN_NOTICES_PER_SLATE)
  assert.equal(joinNoticeText({ name: null, slateName: '' }), 'A guest joined your slate.')
  assert.equal(cleanName('  Ana   Ruiz '), 'Ana Ruiz')
  assert.equal(cleanName('https://x.example'), null)
})

test('the glue: every room arrival is offered to the join notice; the line goes in the bell as a system message', () => {
  const arrivals = read('web/app/server/methods/collaborators.js')
  assert.match(arrivals, /joinNotices\.arrive\(\{ slateId: String\(access\.slateId\), personKey, userId: user\?\._id \|\| null, member: Boolean\(user && !user\.isAnonymous\) \}\)/)
  assert.match(arrivals, /import \{ joinNotices \} from '\.\.\/presence\/join-notice-meteor'/)
  // only after the room check passed and never for a picture's read-only read
  assert.match(arrivals, /function arrived\(user, access, personKey, readOnly\) \{\n\s*if \(readOnly === true \|\| access\?\.code !== 'ok' \|\| !access\.slateId\) return/)
  const glue = read('web/app/server/presence/join-notice-meteor.js')
  assert.match(glue, /type: CONSTANTS\.messageTypes\.system,/)
  assert.match(glue, /action: \{ type: CONSTANTS\.messageActionTypes\.link, url, toolTip: 'Open the slate' \}/)
  assert.match(glue, /'profile\.firstName': 1, 'profile\.lastName': 1/)
  assert.doesNotMatch(glue, /emails/)
  // its indexes are declared (made once per build), never createIndex at every server start (index-sites.test.mjs)
  assert.doesNotMatch(glue, /createIndex|ensureJoinNoticeIndexes/)
  assert.ok(declared.some(([c, key, opts]) => c === 'slateJoinNotices' && key.at === 1 && opts?.expireAfterSeconds === JOIN_NOTICE_TTL_DAYS * 86400))
  assert.ok(declared.some(([c, key]) => c === 'slateJoinNotices' && key.slateId === 1))
})

// ---------------------------------------------------------------- (5) the funnel

function funnelWorld() {
  const rows = []
  const people = new Map([['owner', { _id: 'owner', source: 'existing', campaign: null, steps: {} }], ['new', { _id: 'new', source: 'agent', campaign: 'claude', steps: {} }]])
  const funnel = createGrowthFunnel({
    on: () => true,
    events: { insertOne: async (row) => { rows.push(row) }, createIndex: async () => {} },
    days: { updateOne: async () => {}, createIndex: async () => {} },
    people: { findOne: async ({ _id }) => people.get(_id) || null, updateOne: async () => ({ modifiedCount: 1 }) },
    io: { account: async () => null, state: async () => null },
    log: { warn() {} },
  })
  return { funnel, rows }
}

test('growth: the three agent-slate steps are side steps, every slate counted, a known kind only', async () => {
  assert.deepEqual([...AGENT_SLATE_STEPS], ['agent-slate-share-offered', 'agent-slate-link-copied', 'agent-slate-teammate-joined'])
  for (const step of AGENT_SLATE_STEPS) assert.ok(SIDE_STEPS.includes(step) && !STEPS.includes(step), step)
  assert.equal(agentSlateKind('agent-slate-share-offered', 'invite'), 'invite')
  assert.equal(agentSlateKind('agent-slate-share-offered', 'copy'), null)
  const { funnel, rows } = funnelWorld()
  // an account from before the funnel counts too; each call is a slate (the store that called it keeps it once)
  assert.equal(await funnel.step({ userId: 'owner', step: 'agent-slate-share-offered', kind: 'share' }), true)
  assert.equal(await funnel.step({ userId: 'owner', step: 'agent-slate-share-offered', kind: 'share' }), true)
  assert.equal(await funnel.step({ userId: 'new', step: 'agent-slate-link-copied', kind: 'copy' }), true)
  assert.equal(await funnel.step({ userId: 'new', step: 'agent-slate-teammate-joined', kind: 'guest' }), true)
  assert.equal(await funnel.step({ userId: 'new', step: 'agent-slate-link-copied', kind: 'tweet' }), false)
  assert.equal(await funnel.step({ userId: 'nobody', step: 'agent-slate-link-copied', kind: 'copy' }), false)
  assert.deepEqual(rows.map((r) => [r.step, r.kind]), [
    ['agent-slate-share-offered', 'share'], ['agent-slate-share-offered', 'share'], ['agent-slate-link-copied', 'copy'], ['agent-slate-teammate-joined', 'guest'],
  ])
})

test('adoption: the first other person on an agent-made slate counts teammate-joined for the owner; a copy counts once per slate', async () => {
  const rows = new Map([['s1', { _id: 's1', made: new Date(0) }]])
  const store = {
    async findOne({ _id }) { return rows.get(_id) || null },
    async updateOne(filter, update) {
      const row = rows.get(filter._id)
      if (!row) return { matchedCount: 0, modifiedCount: 0 }
      for (const [k, v] of Object.entries(filter)) if (k !== '_id' && v?.$exists === false && row[k] !== undefined) return { matchedCount: 0, modifiedCount: 0 }
      Object.assign(row, update.$set)
      return { matchedCount: 1, modifiedCount: 1 }
    },
    async insertOne(doc) { if (rows.has(doc._id)) throw Object.assign(new Error('dup'), { code: 11000 }); rows.set(doc._id, doc) },
  }
  const recorded = []
  const slates = createAgentSlates({ rows: store, on: () => true, ownerOf: async () => 'owner', record: async (r) => { recorded.push(r) }, log: { warn() {} } })
  assert.equal(await slates.opened({ slateId: 's1', userId: 'owner', member: true }), 'owner')
  assert.equal(await slates.opened({ slateId: 's1', userId: 'sam', member: true }), 'other')
  assert.equal(await slates.opened({ slateId: 's1', userId: 'kim', member: false }), null, 'the first teammate only')
  assert.equal(await slates.copied({ slateId: 's1', ownerId: 'owner', how: 'copy' }), true)
  assert.equal(await slates.copied({ slateId: 's1', ownerId: 'owner', how: 'send' }), false)
  // made before the rows were kept: a row for the copy alone
  assert.equal(await slates.copied({ slateId: 'old', ownerId: 'owner', how: 'send' }), true)
  assert.equal(await slates.copied({ slateId: 'old', ownerId: 'owner', how: 'send' }), false)
  assert.deepEqual(recorded, [
    { ownerId: 'owner', step: 'agent-slate-teammate-joined', kind: 'member' },
    { ownerId: 'owner', step: 'agent-slate-link-copied', kind: 'copy' },
    { ownerId: 'owner', step: 'agent-slate-link-copied', kind: 'send' },
  ])
  // off Cloud nothing is counted
  const off = createAgentSlates({ rows: store, on: () => false, ownerOf: async () => 'owner', record: async (r) => { recorded.push(r) } })
  assert.equal(await off.copied({ slateId: 'new', ownerId: 'owner' }), false)
  assert.match(read('web/app/server/growth/meteor.js'), /record: \(\{ ownerId, step, kind \}\) => growth\.step\(\{ userId: ownerId, step, kind \}\),/)
})
