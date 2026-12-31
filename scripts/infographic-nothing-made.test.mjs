// Nobody is charged for an infographic that was not made (owner, 2026-12-21: "let's not charge with nothing is made"; 2026-12-24:
// a failure is never charged and never counted, for free and paying people alike; previews nobody kept are counted apart).
// Every way an infographic request can end, for each kind of payer, in and out of Ask Slatebox, through the real actions,
// the real service (infographics/meteor.js), the real meter and the real engine. The model's answers, the slate store and
// the database are stand-ins. Settling itself, with crashes and lost answers in any order: meter-when-made.test.mjs.
import { meteor } from './meteor-stubs.mjs'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import test, { afterEach } from 'node:test'
import { fileURLToPath } from 'node:url'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { memoryDriverCollection } from './action-test-stores.mjs'
import { meterWorld, NOW } from './fixtures/meter-world.mjs'
import { createIdempotencyStore } from '../web/app/server/actions/idempotency.mjs'
import { chargeProviderCall, installMeter, runAIAction } from '../web/app/server/metering/context.mjs'
import { DEFAULT_METERING, dayKey, monthKey } from '../web/app/server/metering/policy.mjs'
import { AGENT_FIELD, DEFAULT_AGENT_ALLOWANCE } from '../web/app/server/metering/agent-allowance.mjs'
import { CANVAS_ASK_METER } from '../web/app/server/metering/canvas-ask.mjs'
import { setDbPriceSource } from '../web/app/server/metering/prices.mjs'
import { DEFAULT_NOTHING_MADE } from '../web/app/server/metering/unmade-limit.mjs'

const COST = 20_000
const MARGIN = (micros) => Math.ceil(micros * (100 + DEFAULT_METERING.marginPercent) / 100)
const ADDRESS = '203.0.113.9'

// ---------- the stand-ins ----------
let w = null // the meter's world of the running test
let answers = {} // what the model answers, by the tool it is asked for; a function is called
let asked = []
let refs = 0
let silent = false // the provider sends no answer: what such a call may have cost is Slatebox's (req.js)
const pay = (costMicros = COST) => chargeProviderCall({ ref: `nothing-${refs++}`, provider: 'p', model: 'm', usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 }, costMicros })
const FACTS = { facts: ['Day 1: mix the dough', 'Day 2: fold in the butter', 'Day 3: bake at dawn'].map((text, i) => ({ id: `f${i + 1}`, text, display: text, source: 's1' })), gaps: [] }
const PLAN = {
  title: 'A croissant takes 3 days', keyMessage: 'Slow dough makes the layers.',
  sections: [
    { id: 'hero', kind: 'hero', data: { concept: 'a croissant on a tray' } },
    { id: 'steps', kind: 'process', heading: 'Three days', data: { steps: [{ label: 'Mix', note: 'Flour, milk, yeast' }, { label: 'Fold', note: 'Butter in layers' }, { label: 'Bake', note: 'At dawn' }] } },
    { id: 'foot', kind: 'footer', data: { sources: true } },
  ],
}
const GUESS = { facts: [...FACTS.facts, { id: 'f4', text: 'Layers', value: 27, display: '27 layers', source: 'none' }], gaps: [] }
const GUESSED = { ...PLAN, sections: [...PLAN.sections.slice(0, 2), { id: 'n', kind: 'stat', data: { items: [{ label: 'Layers', value: { fact: 'f4' } }] } }, PLAN.sections[2]] }
const GOOD = { record_facts: FACTS, plan_infographic: PLAN, critique_infographic: { fixes: [] } }
const FAILED = { abort: true, abortMessage: 'The model did not answer.' }
const model = async (request) => {
  const name = request.responseFormat?.json_schema?.name ?? request.functions?.[0]?.name
  asked.push(name)
  if (silent) await chargeProviderCall({ ref: `silent-${refs++}`, provider: 'p', model: 'm', usage: { inputTokens: 1, outputTokens: 0, totalTokens: 1 }, costMicros: COST, absorbed: true })
  else await pay()
  const answer = typeof answers[name] === 'function' ? await answers[name]() : answers[name]
  return answer?.abort ? answer : { json: structuredClone(answer), toolCall: { name, arguments: structuredClone(answer) } }
}

const stand = (key, given = {}) => {
  const file = ['', '.js', '.mjs'].map((ext) => new URL(`../web/app/${key}${ext}`, import.meta.url)).find((url) => /\.m?js$/.test(url.pathname) && existsSync(url))
  const source = readFileSync(file, 'utf8')
  const names = [...source.matchAll(/^export (?:async )?(?:function\*?|const|let|class) (\w+)/gm)].map((m) => m[1])
  for (const m of source.matchAll(/^export \{([^}]*)\}/gm)) names.push(...m[1].split(',').map((n) => n.trim().split(/\s+as\s+/).pop()).filter(Boolean))
  meteor.mock(key.replace(/\/index\.m?js$/, ''), { ...Object.fromEntries(names.map((name) => [name, () => null])), ...given })
}
let madeCheck = null
const connection = { connection: { type: 'openai', model: 'planner', name: 'Planner' }, provider: 'p', scope: 'server' }
let storing = async () => ({ url: '/files/p.png', key: 'k' })
stand('server/methods/ai/req', { default: model })
stand('server/metering/meteor', {
  // the running test's bills, as the server's own
  bills: new Proxy({}, { get: (_target, name) => (...args) => w.bills[name](...args) }), checkMadeWith: (check) => { madeCheck = check },
  meterSettings: async () => structuredClone(DEFAULT_METERING), meterOn: () => true,
})
stand('server/methods/ai/ai-settings', { resolveRequestConnection: async () => connection, auxCredential: async () => null, guardedFetch: () => fetch })
stand('server/ai-control/index.mjs', { snapshotHolder: { current: () => null } })
const { ImageConnectionError, PICTURES_OUT, whyNoPicture } = await import('../web/app/server/methods/ai/image-connection.mjs?real')
/** The image service did not take what was asked for. */
const NOT_TAKEN = async () => { throw new ImageConnectionError('The image service blurred this picture, so it was not used. Say it another way.', { made: true, refused: true }) }
const PICTURE = async () => Object.assign([Buffer.from('p')], { usage: { inputTokens: 100, outputTokens: 1000, totalTokens: 1100 } })
let picture = PICTURE
stand('server/methods/ai/image-connection.mjs', { generateImages: () => picture(), ImageConnectionError, PICTURES_OUT, whyNoPicture })
stand('server/common/photo-clean.mjs', { cleanPhoto: async (bytes) => ({ bytes, type: 'image/png', ext: 'png', width: 10, height: 10 }) })
stand('server/agent-policy/images.mjs', { imagePolicyRefusal: async () => null })
setDbPriceSource((name) => (name === 'planner' ? { inPerMillion: 8, outPerMillion: 40, id: 'planner' } : null))

const { createInfographicsService } = await import('../web/app/server/infographics/meteor.js')
const { PLAN_REFUSALS } = await import('../web/app/server/infographics/refusals.mjs')
const { createAppRegistry } = await import('../web/app/server/actions/index.mjs')
const { Mongo } = await import('meteor/mongo')
const { Meteor } = await import('meteor/meteor')
const Plans = new Mongo.Collection('infographicPlans')
const HeroUses = new Mongo.Collection('infographicHeroUses')
const { AgentSuggestions, Slates } = await import('../web/app/imports/api/common/models.js')
const { citesOf, recordView } = await import('../web/app/imports/api/common/infographics/model.mjs')
const quiet = async (fn) => { const { warn, error } = console; console.warn = () => {}; console.error = () => {}; try { return await fn() } finally { console.warn = warn; console.error = error } }
afterEach(() => installMeter(null))

// ---------- the people ----------
const GUEST = { anonymous: true, emailVerified: false, included: false }
const MONEY = { balanceMicros: 9_000_000, refundableMicros: 4_000_000 }
const PAYERS = {
  guest: { person: GUEST },
  'unconfirmed member': { person: { emailVerified: false, included: false } },
  'confirmed member': { person: { included: false } },
  Pro: { person: { pro: true, included: true } },
  'Business pool': { person: { pro: true, included: true, pool: { id: 't1', members: 3 } } },
  'own balance': { person: { included: false }, wallet: MONEY, freeUsed: true },
  'team wallet': { person: { included: false }, team: MONEY, freeUsed: true },
}
const FREE = ['guest', 'unconfirmed member', 'confirmed member']
const BALANCES = ['own balance', 'team wallet']
/** That it cost this payer nothing, as they read it: in Ask Slatebox, which counts for itself, only the infographic's part. */
const uncharged = (who, inside = false) => (BALANCES.includes(who) ? (inside ? 'The infographic was not charged.' : 'Nothing was charged.')
  : `${inside ? 'The infographic' : 'This'} didn't use any of ${FREE.includes(who) ? "today's free requests" : 'your included agent use'}.`)
const settingsFor = (extra = {}) => ({
  ...structuredClone(DEFAULT_METERING),
  // a person's day and month with room for a few
  free: { ...DEFAULT_METERING.free, proRequiredFrom: 'now', perPersonMicrosPerDay: 3_000_000, aiMicrosPerMonth: 5_000_000 },
  ownKeys: true, agentAllowance: { ...DEFAULT_AGENT_ALLOWANCE }, ...extra,
  // free previews are off until the owner says yes; with them off: 'a preview is charged as it is shown' below
  nothingMade: { ...DEFAULT_METERING.nothingMade, freePreviews: true, ...extra.nothingMade },
})
/** Who the free agent allowance pays for in this world: 'guest' (also an unconfirmed member), 'member', or null. */
let onAllowance = null

/** One person, their slate and the actions. */
async function start(payer, { settings = {}, keys = {}, meterOff = false } = {}) {
  const at = { now: NOW }
  onAllowance = meterOff || keys.ai || payer?.person?.included !== false || payer.freeUsed ? null : payer.person.emailVerified === false ? 'guest' : 'member'
  w = await meterWorld({ ...payer, keys, settings: settingsFor({ ...payer?.settings, ...settings }), address: ADDRESS, clock: () => at.now, madeCheck: (landing) => madeCheck(landing),
    // with the pay sheet's action, as the server's own refusals have (metering/meteor.js refusalError)
    makeError: (code, message) => new Meteor.Error(code, message, { pay: { action: 'none' } }) })
  if (meterOff) installMeter(null)
  answers = { ...GOOD }
  asked = []
  storing = async () => ({ url: '/files/p.png', key: 'k' })
  for (const collection of [Slates, AgentSuggestions, Plans, HeroUses]) await collection.rawCollection().deleteMany({})
  const slates = Slates.rawCollection()
  await slates.insertOne({ _id: 's1', shareId: 'board', userId: 'u1', revision: 1, options: { name: 'Board' }, nodes: [] })
  const wrong = {} // what goes wrong while the slate is written: before or after it is
  const guarded = async (write) => { if (wrong.before) throw wrong.before; const out = await write(); if (wrong.after) throw wrong.after; return out }
  const service = createInfographicsService({ storePicture: (...a) => storing(...a) })
  service.render = null
  const deps = {
    infographics: service, appOrigin: () => 'https://app.example', generateShareId: async () => 'newone', newId: () => 's2',
    loadUser: async (id) => ({ _id: id, ...(payer?.person?.anonymous && { isAnonymous: true }) }),
    applySlateOperationPlanToJSON: applyPlanToJSON,
    resolveSlateForUser: async (shareId) => ({ slate: await slates.findOne({ shareId }), canEdit: true }),
    authorizeTokenForSlate: async (_token, shareId) => ({ slate: await slates.findOne({ shareId }), authorized: true, access: { canEdit: true } }),
    saveCore: {
      check: () => {},
      create: ({ row }) => guarded(async () => { await slates.insertOne(row); return { revision: 1 } }),
      save: ({ build }) => guarded(async () => {
        const slate = await slates.findOne({ shareId: 'board' })
        await slates.updateOne({ shareId: 'board' }, { $set: build(structuredClone(slate)).set, $inc: { revision: 1 } })
        return { revision: slate.revision + 1 }
      }),
    },
    operationRuns: { insertAsync: async () => {}, findOneAsync: async () => null },
    suggestions: {
      list: async () => (await AgentSuggestions.rawCollection().find({}).toArray()).map(({ items }) => ({ agentId: 'agent', items })), controlsOf: async () => ({ paused: false }), modeOf: async () => 'suggest', applied: async () => {},
      suggest: (principal, slate, { base, after, settings: held, message }) => guarded(async () => {
        const there = new Set(base.nodes.map((node) => node.options.id))
        const items = after.nodes.filter((node) => !there.has(node.options.id)).map((node) => ({ kind: 'add', state: 'pending', nodeId: node.options.id, node }))
        await AgentSuggestions.rawCollection().insertOne({ shareId: slate.shareId, items, after, settings: held })
        return { action: { id: 'a1', summary: message, items: [] } }
      }),
    },
    presence: { identify: async () => ({ agentId: 'agent' }), saved: async () => {} },
  }
  const registry = createAppRegistry({ deps, infographics: true, idempotency: createIdempotencyStore({ collection: memoryDriverCollection() }) })
  const principal = { kind: 'person', userId: 'u1', scopes: ['slates:read', 'slates:write'] }
  const act = (name, input) => registry.run(principal, name, { shareId: 'board', ...input })
  return {
    at, wrong, service, deps, act, slates, registry,
    create: (input = {}) => act('infographics.create', { brief: 'How our bakery bakes a croissant in 3 days', ...input }),
    /** Time passes and the call tick runs, on this server and on another. */
    async later(minutes) {
      at.now += minutes * 60_000
      const other = w.newBills()
      await quiet(() => Promise.all([w.bills.sweep(), other.sweep()]))
      await quiet(() => other.sweep())
    },
  }
}

const row = (key) => w.stores.counters.get(key) || {}
const DAY = dayKey(NOW)
/** What made nothing, as its events say: Slatebox's own. */
const ourOwn = () => [...w.events.values()].filter((event) => event.route === 'absorbed' && event.feature !== 'infographic-hero').reduce((n, event) => n + event.costMicros, 0)
/**
 * What the person, their team, their network and their wallets have been charged, and what is held anywhere. On the free
 * agent allowance what made nothing stays under the caps it was asked under: the person's day, and a guest's network
 * address, hold it on top (a row that let it go is under zero here). A picture takes nothing of their day: it has a stop of its
 * own (unmade-limit.mjs freePicturesMicros; the lead, 2026-12-28), which the pictures' test below looks at.
 */
function charged() {
  const stays = onAllowance ? ourOwn() : 0
  const day = row(`user:u1:${DAY}`)
  const place = [row(`address:agent:${ADDRESS}:${DAY}`), row(`address:agent-guest:${ADDRESS}:${DAY}`)]
  const wallets = [w.wallet(), w.stores.wallets.get('org:t1')].filter(Boolean)
  const held = [...w.stores.counters.values(), ...wallets].flatMap((doc) => Object.entries(doc).filter(([key]) => /held.*micros/i.test(key)).map(([, micros]) => micros))
  return {
    micros: (day.agentMicros || 0) + (day.freeMicros || 0) - stays,
    month: (row(`user:u1:${monthKey(NOW)}`).aiMicros || 0) + (row(`org:t1:${monthKey(NOW)}`).aiMicros || 0),
    uses: (day[AGENT_FIELD] || 0) + (day.aiActions || 0) - w.freeBefore,
    network: place.reduce((sum, doc) => sum + (doc.agentMicros || 0), onAllowance === 'member' ? 0 : -stays), networkUses: place.reduce((sum, doc) => sum + (doc[AGENT_FIELD] || 0), 0),
    wallets: wallets.reduce((sum, wallet) => sum + MONEY.balanceMicros - wallet.balanceMicros, 0),
    refundable: wallets.reduce((sum, wallet) => sum + MONEY.refundableMicros - wallet.refundableMicros, 0),
    ledger: [...w.ledger.values()].reduce((sum, line) => sum - line.amountMicros, 0),
    held: held.reduce((sum, micros) => sum + Math.abs(micros), 0), bills: w.holds.size,
  }
}
const NOTHING = { micros: 0, month: 0, uses: 0, network: 0, networkUses: 0, wallets: 0, refundable: 0, ledger: 0, held: 0, bills: 0 }
/** What cost micros on n requests is, for this payer: what is charged today. */
const bill = (who, micros, n = 1) => ({
  ...NOTHING,
  ...(BALANCES.includes(who) ? { wallets: MARGIN(micros), refundable: MARGIN(micros), ledger: MARGIN(micros) } : { micros, uses: n }),
  ...(FREE.includes(who) && { networkUses: n, ...(who !== 'confirmed member' && { network: micros }) }),
  ...(['Pro', 'Business pool'].includes(who) && { month: micros }),
})

/** Cloud's own totals hold what the provider was paid, once, and say what nobody was charged for. */
function cloudAddsUp({ unchargedMicros, label }) {
  const events = [...w.events.values()]
  const sum = (list, field) => list.reduce((n, event) => n + event[field], 0)
  assert.equal(sum(events, 'costMicros'), w.paid(), `${label}: every event`)
  const onBalance = sum(events.filter((event) => event.route === 'balance'), 'costMicros')
  for (const key of [`global:${DAY}`, `global:${monthKey(NOW)}`]) {
    // what a paying person's made nothing of never touches the budget free use shares
    assert.equal((row(key).freeMicros || 0) + (row(key).proMicros || 0) + onBalance, w.paid() - (onAllowance ? 0 : unchargedMicros), `${label}: ${key}`)
    assert.equal(row(key).unchargedMicros || 0, unchargedMicros, `${label}: ours on ${key}`)
  }
  const month = row(`global:${monthKey(NOW)}`)
  assert.equal(Object.entries(month).filter(([key]) => /^(free|pro)ByKind\./.test(key)).reduce((n, [, micros]) => n + micros, 0) + Object.values(month.freeByKind || {}).reduce((n, micros) => n + micros, 0) + Object.values(month.proByKind || {}).reduce((n, micros) => n + micros, 0), w.paid() - onBalance - (onAllowance ? 0 : unchargedMicros), `${label}: by kind`)
  const ours = events.filter((event) => event.route === 'absorbed')
  assert.equal(sum(ours, 'costMicros'), unchargedMicros, `${label}: shown as ours`)
  assert.equal(sum(ours, 'chargeMicros'), 0, `${label}: and nobody's`)
}

// ---------- every way it can end ----------
// made: whether an infographic reached the slate; seen: only its finished preview was shown, and nobody kept it (else it is a
// failure); hang: the server stops before or after the slate is written.
const refuses = async (run, check) => { let error; await quiet(() => run().catch((e) => { error = e })); assert.ok(error, 'it is refused'); check?.(error) }
const lost = () => new Error('connection closed')
const never = () => new Promise(() => {})
/** The server running it stops: nothing more of it happens, and nobody marks its bill. */
const dies = async (s, run, minutes = 4) => {
  const stopped = run()
  stopped.catch(() => {})
  for (let i = 0; i < 400; i++) await new Promise((resolve) => setImmediate(resolve))
  w.bills.live.clear()
  await s.later(minutes)
}
const ENDINGS = {
  'refused before it starts: the input': { run: (s) => refuses(() => s.create({ planId: 'both' })) },
  'the facts are cut off': { run: (s) => { answers.record_facts = FAILED; return refuses(() => s.create()) } },
  'the plan is cut off after the facts were paid for': { run: (s) => { answers.plan_infographic = FAILED; return refuses(() => s.create()) } },
  'the plan cannot be used, twice': { run: (s) => { answers.plan_infographic = { title: 'T', keyMessage: 'K', sections: [{ id: 's', kind: 'stat', data: { items: [{ label: 'X', value: { fact: 'zz' } }] } }] }; return refuses(() => s.create(), (e) => assert.equal(e.code, 'plan_unusable')) } },
  'the plan comes back cut off, twice': { run: (s) => { answers.plan_infographic = { abort: true, shape: true }; return refuses(() => s.create(), (e) => { assert.equal(e.code, 'plan_incomplete'); assert.equal(asked.length, 3) }) } },
  'laying it out fails': { run: (s) => { s.service.compileVariants = () => { throw new Error('no layout') }; return refuses(() => s.create()) } },
  'its numbers need a yes that never comes': { run: async (s) => { Object.assign(answers, { record_facts: GUESS, plan_infographic: GUESSED }); await refuses(() => s.create(), (e) => assert.equal(e.code, 'needs_approval')); await s.later(36) } },
  'the look cannot be drawn': { run: async (s) => { s.service.compile = () => { throw new Error('no look') }; await refuses(() => s.create()); await s.later(36) } },
  'the slate cannot be written': { run: async (s) => { s.wrong.before = Object.assign(new Error('changed'), { code: 'slate_changed' }); await refuses(() => s.create()); await s.later(36) } },
  'only planned, and never used': { seen: true, run: async (s) => { await s.act('infographics.plan', { brief: 'How our bakery bakes a croissant in 3 days' }); await s.later(36) } },
  'previewed, and not kept': { seen: true, run: async (s) => { assert.equal((await s.create({ mode: 'preview' })).body.outcome, 'preview'); await s.later(36) } },
  'the server stops while the agent plans': { run: async (s) => { answers.plan_infographic = never; await dies(s, () => s.create()) } },
  'the server stops before the slate is written': { run: async (s) => { await dies(s, () => s.create(), 36) }, hang: 'before' },
  'the server stops after the slate is written': { made: true, run: async (s) => { await dies(s, () => s.create(), 36) }, hang: 'after' },
  'the slate is written and the answer is lost': { made: true, run: async (s) => { s.wrong.after = lost(); await refuses(() => s.create()); await s.later(36) } },
  'a suggestion is written and the answer is lost': { made: true, run: async (s) => { s.wrong.after = lost(); await refuses(() => s.create({ mode: 'propose' })); await s.later(36) } },
  'on the slate': { made: true, run: async (s) => { assert.equal((await s.create()).body.outcome, 'saved') } },
  'suggested on the slate': { made: true, run: async (s) => { assert.equal((await s.create({ mode: 'propose' })).body.outcome, 'suggested') } },
  'previewed, then kept': { made: true, run: async (s) => { const { planId } = (await s.create({ mode: 'preview' })).body; await s.act('infographics.create', { planId }); const calls = asked.length
    // another look of the plan they paid for is free, as it always was
    await s.slates.updateOne({ shareId: 'board' }, { $set: { nodes: [] } })
    await s.create({ variant: 'v2' })
    assert.equal(asked.length, calls) } },
  'refused, then landed on a second try': { made: true, run: async (s) => { s.wrong.before = lost(); await refuses(() => s.create()); s.wrong.before = null; await s.create() } },
  'its numbers get their yes': { made: true, run: async (s) => { Object.assign(answers, { record_facts: GUESS, plan_infographic: GUESSED }); await refuses(() => s.create()); await s.create({ approve: ['f4'] }) } },
}

/**
 * What the day's counts hold after one: a failure or a preview nobody kept, once, never both, and nothing running. Only the
 * second is counted on the network, of those who pay nothing. (An ask of these tests shows nothing: that is canvas-conversation.js.)
 */
function endedOnce(who, { failed = false, discarded = false } = {}, label = who) {
  const [day, place] = [row(`user:u1:unmade:${DAY}`), row(`address:unmade:${ADDRESS}:${DAY}`)]
  assert.deepEqual([day.unmade || 0, day.discarded || 0, day.unmadeRunning || 0], [failed ? 1 : 0, discarded ? 1 : 0, 0], `${label}: a failure, or a preview nobody kept, once`)
  assert.deepEqual([place.unmade || 0, place.discarded || 0], [0, discarded && FREE.includes(who) ? 1 : 0], `${label}: on the network of those who pay nothing, only the preview`)
}
for (const [who, payer] of Object.entries(PAYERS)) for (const inside of [false, true]) {
  test(`${who}${inside ? ', in Ask Slatebox' : ''}: charged when an infographic reached the slate, and only then`, async () => {
    for (const [ending, { run, made = false, seen = false, hang = null }] of Object.entries(ENDINGS)) {
      const label = `${who}, ${ending}`
      const s = await start(payer)
      if (hang) {
        // the write (or its answer) never comes back
        const { slates } = s
        const update = slates.updateOne
        slates.updateOne = async (...args) => { if (hang === 'before') return never(); await update.apply(slates, args); return never() }
        s.wrong.before = null
        s.restore = () => { slates.updateOne = update }
      }
      const ASK = 7_000
      try {
        if (inside) {
          // the conversation around it goes on, whatever became of the infographic
          await runAIAction({ ...CANVAS_ASK_METER, userId: 'u1' }, async () => { await pay(ASK); await run(s) })
        } else await run(s)
      } finally { s.restore?.() }
      await s.later(1)
      const cost = asked.length * COST
      const askBill = inside ? bill(who, ASK) : NOTHING
      const total = made ? bill(who, cost + (inside ? ASK : 0), inside ? 2 : 1) : askBill
      // two debits, each rounded up on its own
      if (BALANCES.includes(who) && inside && made) for (const field of ['wallets', 'refundable', 'ledger']) total[field] = MARGIN(cost) + MARGIN(ASK)
      assert.deepEqual(charged(), total, label)
      cloudAddsUp({ unchargedMicros: made ? 0 : cost, label })
      endedOnce(who, { failed: !made && cost > 0 && !(seen && !inside), discarded: seen && !inside }, label)
    }
  })
}

// ---------- a change asked for in words, and the hero picture ----------
const RETITLED = { summary: 'Retitled', title: 'Croissants, slowly' }
// a change that names a fact there is none of
const UNFIT = { ...RETITLED, add: [{ id: 'x', kind: 'stat', data: { items: [{ label: 'Q', value: { fact: 'nope' } }] } }] }
const update = (s, input = {}) => s.act('infographics.update', { instructions: 'call it Croissants, slowly', ...input })
const CHANGES = {
  'the answer cannot be used': { run: (s) => { answers.edit_infographic = FAILED; return refuses(() => update(s)) } },
  'it changes nothing': { run: async (s, who, inside) => {
    answers.edit_infographic = { summary: 'Nothing' }
    const { body } = await update(s)
    assert.equal(body.outcome, 'unchanged')
    assert.equal(body.message, `Nothing to change. ${uncharged(who, inside)}`)
  } },
  'the agent cannot tell what to change': { run: (s) => { answers.edit_infographic = { title: 'No summary' }; return refuses(() => update(s), (e) => { assert.equal(e.code, 'edit_unusable'); assert.equal(asked.length, 1) }) } },
  'it cannot be laid out, twice': { run: (s) => { answers.edit_infographic = UNFIT; return refuses(() => update(s), (e) => { assert.equal(e.status, 422); assert.equal(e.code, 'edit_unfit'); assert.equal(asked.length, 2) }) } },
  'its repair gets no answer': { run: (s) => { answers.edit_infographic = () => (asked.length === 1 ? UNFIT : FAILED); return refuses(() => update(s), (e) => { assert.equal(e.code, 'agent_unavailable'); assert.equal(asked.length, 2) }) } },
  'repaired, then suggested': { made: true, run: async (s) => { answers.edit_infographic = () => (asked.length === 1 ? UNFIT : RETITLED); assert.equal((await update(s)).body.summary, 'Retitled'); assert.equal(asked.length, 2) } },
  'what the caller named itself is checked with it': { made: true, run: async (s) => { answers.edit_infographic = UNFIT; await update(s, { add: [] }); assert.equal(asked.length, 1) } },
  'it cannot be suggested': { run: async (s) => { answers.edit_infographic = RETITLED; s.wrong.before = lost(); await refuses(() => update(s)); await s.later(36) } },
  'only previewed': { seen: true, run: async (s) => { answers.edit_infographic = RETITLED; assert.equal((await update(s, { mode: 'preview' })).body.outcome, 'preview'); await s.later(36) } },
  'previewed, then suggested: asked once': { made: true, run: async (s) => { answers.edit_infographic = RETITLED; await update(s, { mode: 'preview' }); await update(s); assert.equal(asked.length, 1); assert.equal(await Plans.rawCollection().countDocuments({}), 0, 'a change is used once') } },
  'suggested, and the answer lost': { made: true, run: async (s) => { answers.edit_infographic = RETITLED; s.wrong.after = lost(); await refuses(() => update(s)); await s.later(36) } },
}
const HEROES = {
  'the picture cannot be stored': { run: (s) => { storing = async () => { throw new Error('storage is down') }; return refuses(() => s.act('infographics.hero', {})) } },
  'the picture cannot be placed': { run: (s) => { s.wrong.before = lost(); return refuses(() => s.act('infographics.hero', {})) } },
  'the picture is placed': { made: true, run: (s) => s.act('infographics.hero', {}) },
  'the picture is placed and the answer lost': { made: true, run: (s) => { s.wrong.after = lost(); return refuses(() => s.act('infographics.hero', {})) } },
}
// a board that has an infographic already
let drawn = null
test('a board with an infographic', async () => {
  const s = await start(PAYERS['own balance'])
  await s.create()
  drawn = await s.slates.findOne({ shareId: 'board' })
  assert.ok(recordView(drawn))
  assert.ok(drawn.nodes.some(({ options }) => /--credit-\d+$/.test(options.id)), 'with the page\'s own credit, as every page has')
})
for (const [who, payer] of Object.entries(PAYERS)) {
  test(`${who}: a change in words and a hero picture are charged when they reached the slate, and only then`, async () => {
    for (const [ending, { run, made = false, seen = false }] of [...Object.entries(CHANGES), ...Object.entries(HEROES)]) for (const inside of [false, true]) {
      const label = `${who}, ${ending}${inside ? ', in Ask Slatebox' : ''}`
      const hero = Object.hasOwn(HEROES, ending)
      const s = await start(payer)
      await s.slates.deleteMany({})
      await s.slates.insertOne(structuredClone(drawn))
      const ASK = 7_000
      if (inside) await runAIAction({ ...CANVAS_ASK_METER, userId: 'u1' }, async () => { await pay(ASK); await run(s, who, true) })
      else await run(s, who, false)
      await s.later(1)
      const cost = hero ? w.paid() - (inside ? ASK : 0) : asked.length * COST
      assert.ok(cost > 0, label)
      const total = inside ? bill(who, ASK) : { ...NOTHING }
      // part of the ask, as it was: it takes no request of its own there
      if (made) for (const [field, n] of Object.entries(bill(who, cost, inside ? 0 : 1))) total[field] += n
      assert.deepEqual(charged(), total, label)
      cloudAddsUp({ unchargedMicros: made ? 0 : cost, label })
      endedOnce(who, { failed: !made && !(seen && !inside), discarded: seen && !inside }, label)
      if (hero) assert.equal(row(`user:u1:unmade:${DAY}`).lostMicros || 0, onAllowance && !made ? cost : 0, `${label}: it brings the stop of free pictures nearer`)
    }
  })
}

test('a new slate: its landing\'s lost answer is found among the person\'s slates; one that was never written is not', async () => {
  for (const when of ['before', 'after']) {
    const s = await start(PAYERS['own balance'])
    s.wrong[when] = lost()
    await refuses(() => s.create({ shareId: undefined }))
    // the slates are looked at as soon as the answer is lost, and once more before a plan nobody used is given back
    assert.equal(charged().wallets, when === 'after' ? MARGIN(w.paid()) : 0)
    await s.later(36)
    assert.equal(charged().wallets, when === 'after' ? MARGIN(w.paid()) : 0)
    assert.deepEqual([charged().held, charged().bills], [0, 0])
  }
})

test('the ask ends before its infographic does (its time ran out, or the person left): the infographic goes on alone, and charges nobody', async () => {
  for (const [who, payer] of Object.entries(PAYERS)) {
    const s = await start(payer)
    let go
    const waiting = new Promise((resolve) => { go = resolve })
    answers.plan_infographic = async () => { await waiting; return PLAN }
    let preview
    await quiet(() => runAIAction({ ...CANVAS_ASK_METER, userId: 'u1' }, async () => { await pay(7_000); preview = s.create({ mode: 'preview' }); while (asked.length < 2) await new Promise((resolve) => setImmediate(resolve)); throw new Error('timed out') }).catch(() => {}))
    go()
    await preview
    await s.later(36)
    // nor the ask, which gave the person nothing: on the free allowance what it cost stays on the day, and its use comes back
    assert.deepEqual(charged(), FREE.includes(who) ? bill(who, 7_000, 0) : NOTHING, who)
    assert.equal(row(`global:${DAY}`).unchargedMicros, asked.length * COST, who)
  }
})

// ---------- what is said ----------
test('the words: not charged, by who would have paid, and what to do next; nothing about our charging on an own key, for staff or with no meter', async () => {
  const said = async (payer, options, inside = false) => {
    const s = await start(payer, options)
    answers.plan_infographic = FAILED
    let error
    const run = () => quiet(() => s.create().catch((e) => { error = e }))
    await (inside ? runAIAction({ ...CANVAS_ASK_METER, userId: 'u1' }, async () => { await pay(100); await run() }) : run())
    return error.message
  }
  for (const [who, payer] of Object.entries(PAYERS)) {
    const [out, within] = [await said(payer), await said(payer, {}, true)]
    assert.equal(out, `The model did not answer. ${uncharged(who)} Try again in a minute.`, who)
    // the ask around it is charged, so "Nothing was charged." would not be true there
    assert.equal(within, `The model did not answer. ${uncharged(who, true)} Try again in a minute.`, who)
  }
  for (const [payer, options] of [[PAYERS['own balance'], { keys: { ai: true } }], [PAYERS.guest, { meterOff: true }], [{ person: { staff: true, included: false } }, {}]]) {
    assert.equal(await said(payer, options), 'The model did not answer. Try again in a minute.')
    assert.equal(w.holds.size, 0)
  }
})

test('an own key, staff and no meter: no bill, no limit, nothing of the person\'s touched, however often it fails', async () => {
  for (const [payer, options] of [[PAYERS['own balance'], { keys: { ai: true } }], [PAYERS.guest, { meterOff: true }], [{ person: { staff: true, included: false } }, {}]]) {
    const s = await start(payer, options)
    answers.plan_infographic = FAILED
    for (let i = 0; i < 14; i++) await refuses(() => s.create(), (e) => assert.match(e.message, /did not answer/))
    assert.deepEqual(charged(), NOTHING)
    assert.equal(row(`user:u1:unmade:${DAY}`).unmade, undefined)
    answers.plan_infographic = PLAN
    assert.equal((await s.create()).body.outcome, 'saved')
    assert.deepEqual(charged(), NOTHING)
  }
})

// ---------- many failures, and previews nobody keeps ----------
const PAST = 'whether you keep it or not: today\'s free previews that were not kept are used up.'
const PAST_WORDS = (who) => `${BALANCES.includes(who) ? 'This preview was charged' : `This preview counts toward ${FREE.includes(who) ? "today's free agent use" : 'your included agent use'}`}, ${PAST}`
/** A payer with a day's room for a few previews on the free agent allowance too. */
const roomy = (who) => ({ ...PAYERS[who], ...(FREE.includes(who) && { settings: { agentAllowance: { ...DEFAULT_AGENT_ALLOWANCE, personMicrosPerDay: 3_000_000 } } }) })

test('a failure is never charged and counts against no allowance, whoever pays and however many there are', async () => {
  for (const who of Object.keys(PAYERS)) {
    const s = await start(roomy(who))
    answers.plan_infographic = FAILED
    // more than any limit of the day; what they wait in between is the next test's
    for (let i = 0; i < 25; i++) {
      await refuses(() => s.create({ brief: `Croissants ${i % 3}` }), (e) => assert.equal(e.message, `The model did not answer. ${uncharged(who)} Try again in a minute.`, `${who}, ${i}`))
      s.at.now += 11 * 60_000
    }
    assert.deepEqual(charged(), NOTHING, who)
    const day = row(`user:u1:unmade:${DAY}`)
    assert.deepEqual([day.unmade, day.discarded || 0, row(`address:unmade:${ADDRESS}:${DAY}`).discarded || 0], [25, 0, 0], who)
    cloudAddsUp({ unchargedMicros: w.paid(), label: who })
    // and they took nothing from the previews that are free, nor from the day's requests
    answers.plan_infographic = PLAN
    const { planId, message } = (await s.create({ brief: 'Croissants, at last', mode: 'preview' })).body
    assert.ok(!message.includes(PAST), who)
    const cost = w.paid()
    assert.equal((await s.act('infographics.create', { planId })).body.outcome, 'saved', who)
    assert.deepEqual(charged(), bill(who, w.paid() - 25 * 2 * COST), `${who}: only the one that was made`)
    assert.equal(w.paid(), cost)
  }
})

const PICTURES_WAIT = "Slatebox couldn't make your last pictures. Nothing was charged. Try again in 10 minutes."
const PAUSED = (paid = false, change = true) => `Slatebox couldn't make this one. ${paid ? 'The infographic was not charged.' : 'Nothing was charged.'} Try again in a few minutes${change ? ', or change the text' : ''}.`
const isPaused = (words) => (e) => { assert.deepEqual([e.code, e.status, e.message], ['infographic-limit', 429, words]); assert.equal(e.details?.pay, undefined, 'and offers no way to pay') }
const failing = async (s, n, brief) => { for (let i = 0; i < n; i++) await refuses(() => s.create({ brief: typeof brief === 'function' ? brief(i) : brief }), (e) => assert.match(e.message, /^The model did not answer\./)) }

test('after six failures in a row the person who asked waits a few minutes, or changes the text; nothing is asked, held or charged then', async () => {
  for (const who of Object.keys(PAYERS)) {
    const s = await start(roomy(who))
    answers.plan_infographic = FAILED
    await failing(s, 6, 'Croissants')
    const calls = asked.length
    for (let i = 0; i < 3; i++) await refuses(() => s.create({ brief: 'Croissants' }), isPaused(PAUSED()))
    assert.equal(asked.length, calls, `${who}: the agent is not asked`)
    assert.deepEqual(charged(), NOTHING, who)
    // another text runs at once, and works
    answers.plan_infographic = PLAN
    assert.equal((await s.create({ brief: 'How bread rises' })).body.outcome, 'saved', `${who}: another text`)
    // one was made, so the row of failures is over
    answers.plan_infographic = FAILED
    await failing(s, 6, 'Croissants')
    await refuses(() => s.create({ brief: 'Croissants' }), isPaused(PAUSED()))
    // ten minutes after the last one the same text is taken again
    s.at.now += 9 * 60_000
    await refuses(() => s.create({ brief: 'Croissants' }), isPaused(PAUSED()))
    s.at.now += 60_000
    answers.plan_infographic = PLAN
    assert.equal((await s.create({ brief: 'Croissants', mode: 'preview' })).body.outcome, 'preview', `${who}: ten minutes later`)
    // it was shown, so the row is over too, kept or not
    assert.equal(row(`user:u1:unmade:${DAY}`).failedInARow, 0, who)
  }
})

test('twelve failures in a row, each with another text: every text waits then, and the words say nothing about changing it', async () => {
  const s = await start(PAYERS['own balance'])
  answers.plan_infographic = FAILED
  await failing(s, 12, (i) => `Croissants ${i}`)
  await refuses(() => s.create({ brief: 'Something else' }), isPaused(PAUSED(false, false)))
  s.at.now += 10 * 60_000
  await failing(s, 1, 'Something else')
  await refuses(() => s.create({ brief: 'Something else again' }), isPaused(PAUSED(false, false)))
  // failures far apart are no row
  const slow = await start(PAYERS['own balance'])
  answers.plan_infographic = FAILED
  for (let i = 0; i < 14; i++) { await failing(slow, 1, 'Croissants'); slow.at.now += 61 * 60_000 }
  assert.deepEqual(charged(), NOTHING)
})

test('a picture that cannot be made, again and again, waits too: it has no text to change', async () => {
  const s = await start(PAYERS['own balance'])
  await s.slates.deleteMany({}); await s.slates.insertOne(structuredClone(drawn))
  picture = NOT_TAKEN
  try {
    for (let i = 0; i < 6; i++) await refuses(() => s.act('infographics.hero', {}), (e) => assert.match(e.message, /Say it another way\. Nothing was charged\./))
    await refuses(() => s.act('infographics.hero', {}), (e) => assert.equal(e.message, PICTURES_WAIT))
  } finally { picture = PICTURE }
  assert.deepEqual(charged(), NOTHING)
})

test('nobody waits, or pays, because of others on their network, nor for what a stopped server left', async () => {
  for (const who of Object.keys(PAYERS)) {
    const s = await start(roomy(who))
    // a row of failures of everybody else here, this minute
    const many = { unmade: 90, failedInARow: 90, failedAt: NOW, failedWhat: null }
    for (const id of [`address:unmade:${ADDRESS}:${DAY}`, `user:u2:unmade:${DAY}`]) w.stores.counters.set(id, { _id: id, ...many })
    answers.plan_infographic = FAILED
    await failing(s, 5, 'Croissants')
    assert.deepEqual(charged(), NOTHING, who)
    answers.plan_infographic = PLAN
    assert.equal((await s.create({ brief: 'Croissants' })).body.outcome, 'saved', who)
  }
  const s = await start(roomy('confirmed member'))
  answers.plan_infographic = never
  for (let i = 0; i < 7; i++) await dies(s, () => s.create({ brief: 'Croissants' }))
  assert.equal(row(`user:u1:unmade:${DAY}`).unmade, 7)
  answers.plan_infographic = PLAN
  assert.equal((await s.create({ brief: 'Croissants' })).body.outcome, 'saved')
})

test('one message to Ask Slatebox is one failure in the row, and the words there are only about the infographic', async () => {
  for (const who of ['confirmed member', 'Pro', 'own balance']) {
    const s = await start(roomy(who))
    answers.plan_infographic = FAILED
    const message = (tries) => runAIAction({ ...CANVAS_ASK_METER, userId: 'u1' }, async () => { await pay(100); let error; for (let i = 0; i < tries; i++) error = await said(() => s.create({ brief: 'Croissants' })); return error })
    for (let i = 0; i < 6; i++) assert.match((await message(2)).message, /^The model did not answer\./, `${who}, message ${i + 1}`)
    assert.equal(row(`user:u1:unmade:${DAY}`).failedInARow, 6, who)
    assert.equal((await message(1)).message, PAUSED(true), who)
  }
})

test('our own log has a line for every failure from the first pause on, with no word of the person\'s', async () => {
  const s = await start(PAYERS.Pro)
  answers.plan_infographic = FAILED
  const lines = []
  const { error } = console
  const one = async (brief) => { console.error = (...a) => lines.push(a.join(' ')); try { await s.create({ brief }).catch(() => {}) } finally { console.error = error } }
  const ours = () => lines.filter((line) => line.startsWith('[infographics]') && line.includes('in a row'))
  for (let i = 0; i < 5; i++) await one('Secret croissants')
  assert.deepEqual(ours(), [])
  await one('Secret croissants')
  assert.deepEqual(ours(), [`[infographics] 6 in a row could not be made for one person (u1): they wait 10 minutes. Last: infographic, ${2 * COST} micros, paid by us. Not charged.`])
  await one('Secret croissants, another way')
  assert.equal(ours().length, 2)
  assert.doesNotMatch(lines.join(' '), /Secret/)
})

test('finished previews nobody kept: so many a day are free, then a preview is charged as it is shown, once, and says so', async () => {
  for (const who of Object.keys(PAYERS)) {
    const s = await start(roomy(who))
    const free = FREE.includes(who) ? 5 : 20
    for (let i = 0; i < free; i++) {
      const { planId, message } = (await s.create({ brief: `Croissants ${i}`, mode: 'preview' })).body
      assert.ok(!message.includes(PAST), `${who}, ${i}`)
      // discarded, or left alone until it is gone
      if (i % 5 === 4) await s.later(36)
      else assert.equal(await s.service.plans.discard('u1', planId), true)
    }
    assert.deepEqual(charged(), NOTHING, who)
    const day = () => (({ unmade = 0, discarded = 0, unmadeRunning = 0 }) => [unmade, discarded, unmadeRunning])(row(`user:u1:unmade:${DAY}`))
    assert.deepEqual(day(), [0, free, 0], who)
    let ours = w.paid()
    // the next one that FAILS is free like every other
    answers.plan_infographic = FAILED
    await refuses(() => s.create({ brief: 'Croissants again' }), (e) => assert.equal(e.message, `The model did not answer. ${uncharged(who)} Try again in a minute.`))
    assert.deepEqual([charged(), day()], [NOTHING, [1, free, 0]], `${who}: a failure is free then too`)
    ours = w.paid()
    // the next preview is charged when it is shown
    answers.plan_infographic = PLAN
    const shown = (await s.create({ brief: 'Croissants once more', mode: 'preview' })).body
    assert.ok(shown.message.endsWith(PAST_WORDS(who)), `${who}: ${shown.message}`)
    const once = bill(who, w.paid() - ours)
    assert.deepEqual(charged(), once, `${who}: charged as it is shown`)
    // looked at again, or kept: nothing more, and nothing more is said
    assert.ok(!(await s.act('infographics.create', { planId: shown.planId, mode: 'preview' })).body.message.includes(PAST), who)
    assert.equal((await s.act('infographics.create', { planId: shown.planId })).body.outcome, 'saved', who)
    assert.deepEqual(charged(), once, `${who}: Keep adds nothing to it`)
    // the same for one that is discarded: it was said
    const before = w.paid()
    const looked = (await s.create({ brief: 'Croissants, another', mode: 'preview' })).body
    const then = charged()
    if (!BALANCES.includes(who)) assert.equal(then.micros - once.micros, w.paid() - before, who)
    assert.equal(await s.service.plans.discard('u1', looked.planId), false)
    await s.later(36)
    assert.deepEqual(charged(), then, who)
    // a plan alone is one, and so is one saved at once: made, as ever
    assert.ok((await s.act('infographics.plan', { brief: 'Croissants, planned' })).body.message?.endsWith(PAST_WORDS(who)) ?? false, `${who}: a plan says so too`)
    assert.deepEqual(day(), [1, free, 0], `${who}: those charged are not counted as free ones`)
    cloudAddsUp({ unchargedMicros: ours, label: who })
    // tomorrow they are free again
    s.at.now += 24 * 3600_000
    assert.ok(!(await s.create({ brief: 'Tomorrow', mode: 'preview' })).body.message.includes(PAST), who)
  }
})

test('a change by chat past the day\'s free previews says so as well, and suggesting it adds nothing', async () => {
  for (const who of ['confirmed member', 'Pro', 'own balance']) {
    const s = await start(PAYERS[who], { settings: { ...PAYERS[who].settings, nothingMade: { perPerson: 1, perAddress: 9, perPayer: 1 } } })
    await s.slates.deleteMany({}); await s.slates.insertOne(structuredClone(drawn))
    answers.edit_infographic = RETITLED
    const first = (await update(s, { mode: 'preview' })).body
    assert.ok(!first.message.includes(PAST), who)
    assert.equal(await s.service.plans.discard('u1', first.planId), true)
    const ours = w.paid()
    const second = (await update(s, { mode: 'preview', instructions: 'call it Slow croissants' })).body
    assert.ok(second.message.endsWith(PAST_WORDS(who)), `${who}: ${second.message}`)
    const now = charged()
    assert.deepEqual(now, bill(who, w.paid() - ours), who)
    assert.ok(['saved', 'suggested'].includes((await update(s, { instructions: 'call it Slow croissants' })).body.outcome), who)
    assert.deepEqual(charged(), now, who)
  }
})

test('a server that stops between showing a preview past the free ones and charging it: charged once, by the call tick', async () => {
  for (const who of Object.keys(PAYERS)) {
    const s = await start(roomy(who), { settings: { ...PAYERS[who].settings, nothingMade: { perPerson: 1, perAddress: 9, perPayer: 1 } } })
    assert.equal(await s.service.plans.discard('u1', (await s.create({ brief: 'One', mode: 'preview' })).body.planId), true)
    const ours = w.paid()
    const { settle } = w.bills
    w.bills.settle = () => never()
    const stopped = s.create({ brief: 'Two', mode: 'preview' })
    stopped.catch(() => {})
    for (let i = 0; i < 400; i++) await new Promise((resolve) => setImmediate(resolve))
    w.bills.settle = settle
    assert.equal(charged().bills, 1, `${who}: it was not charged yet`)
    await s.later(36)
    assert.deepEqual(charged(), bill(who, w.paid() - ours), who)
    await s.later(36)
    assert.deepEqual(charged(), bill(who, w.paid() - ours), `${who}: once`)
  }
})

test('others on the same network: a paying person\'s previews never count for them nor against them, and nobody is stopped', async () => {
  const place = `address:unmade:${ADDRESS}:${DAY}`
  for (const who of Object.keys(PAYERS)) {
    const s = await start(roomy(who))
    // five on this network left a preview already, none of them this person
    w.stores.counters.set(place, { _id: place, discarded: 5 })
    const paying = !FREE.includes(who)
    const { message, planId } = (await s.create({ mode: 'preview' })).body
    assert.equal(message.endsWith(PAST_WORDS(who)), !paying, `${who}: ${message}`)
    assert.equal(await s.service.plans.discard('u1', planId), paying, who)
    if (paying) assert.deepEqual(charged(), NOTHING, who)
    assert.equal(row(place).discarded, 5, `${who}: their own is not one of them`)
    // a failure is free whatever the others did
    const now = charged()
    answers.plan_infographic = FAILED
    await refuses(() => s.create({ brief: 'It fails' }), (e) => assert.equal(e.message, `The model did not answer. ${uncharged(who)} Try again in a minute.`, who))
    assert.deepEqual(charged(), now, who)
    answers.plan_infographic = PLAN
    assert.equal((await s.create({ brief: 'Croissants once more' })).body.outcome, 'saved', who)
  }
})

test('five changes by chat, looked at and discarded, stop neither the next change nor a new infographic', async () => {
  for (const who of ['confirmed member', 'Pro', 'own balance']) {
    const s = await start(PAYERS[who])
    await s.slates.deleteMany({})
    await s.slates.insertOne(structuredClone(drawn))
    answers.edit_infographic = RETITLED
    for (let i = 0; i < 5; i++) assert.equal(await s.service.plans.discard('u1', (await update(s, { mode: 'preview' })).body.planId), true, `${who}, ${i}`)
    assert.deepEqual(charged(), NOTHING, who)
    assert.ok(['saved', 'suggested'].includes((await update(s)).body.outcome), who)
    assert.equal((await s.create({ brief: 'How bread rises' })).body.outcome, 'saved', who)
  }
})

test('how many previews cost nothing is the server\'s to set, for a person, a network address and a person who pays, and so is the wait', async () => {
  const words = async (payer, nothingMade) => {
    const s = await start(payer, { settings: { ...payer.settings, nothingMade } })
    const out = []
    for (let i = 0; i < 4; i++) {
      const { message, planId } = (await s.create({ brief: `Croissants ${i}`, mode: 'preview' })).body
      out.push(message.includes(PAST))
      await s.service.plans.discard('u1', planId)
    }
    return out
  }
  assert.deepEqual(await words(roomy('confirmed member'), { perPerson: 9, perAddress: 2, perPayer: 1 }), [false, false, true, true])
  assert.deepEqual(await words(roomy('confirmed member'), { perPerson: 3, perAddress: 9, perPayer: 1 }), [false, false, false, true])
  assert.deepEqual(await words(PAYERS['own balance'], { perPerson: 1, perAddress: 1, perPayer: 2 }), [false, false, true, true])
  // settings stored before there was one for people who pay
  assert.deepEqual(await words(PAYERS.Pro, { perPerson: 1, perAddress: 1 }), [false, false, false, false])
  const s = await start(PAYERS.Pro, { settings: { nothingMade: { perPerson: 5, perAddress: 5, perPayer: 20, failuresInARow: 2, pauseMinutes: 1 } } })
  answers.plan_infographic = FAILED
  await failing(s, 2, 'Croissants')
  await refuses(() => s.create({ brief: 'Croissants' }), isPaused(PAUSED()))
  s.at.now += 60_000
  await failing(s, 1, 'Croissants')
})

test('many at once cannot pass the limit: what is being made, or waits to be used, counts until it is on a slate', async () => {
  const rich = { ...PAYERS['own balance'], wallet: { ...MONEY, balanceMicros: 90_000_000 }, settings: { ...PAYERS['own balance'].settings, nothingMade: { perPayer: 2 } } }
  let s = await start(rich)
  answers.plan_infographic = FAILED
  // thirty that fail at one moment: as many run as our $2 a person holds at their most, the others wait, and nobody pays for any
  const fails = await quiet(() => Promise.allSettled(Array.from({ length: 30 }, (_, i) => s.create({ brief: `At once ${i}` }))))
  assert.equal(fails.filter((out) => out.reason?.message.includes('Nothing was charged.')).length, 30)
  const waited = fails.filter((out) => out.reason?.message.startsWith('You have several infographics that are being made')).length
  assert.ok(waited >= 22 && waited <= 27, String(waited))
  assert.deepEqual([w.wallet().balanceMicros, row(`user:u1:unmade:${DAY}`).unmadeRunning], [90_000_000, 0])
  // ten previews at one moment: of those that run two are free
  s = await start(rich)
  const outs = (await quiet(() => Promise.allSettled(Array.from({ length: 10 }, (_, i) => s.create({ brief: `Shown at once ${i}`, mode: 'preview' }))))).filter((out) => out.value).map((out) => out.value)
  assert.ok(outs.length >= 3, String(outs.length))
  assert.equal(outs.filter(({ body }) => body.message.includes(PAST_WORDS('own balance'))).length, outs.length - 2)
  // (so many charged at one moment: what could not be written then is written by the call tick)
  await s.later(36)
  assert.equal(row(`user:u1:unmade:${DAY}`).discarded, 2)
  assert.equal(90_000_000 - w.wallet().balanceMicros, (outs.length - 2) * MARGIN(asked.length / outs.length * COST))
  // on the free agent allowance: planned and waiting counts, and the sixth is charged as it is shown
  const other = await start(roomy('confirmed member'))
  for (let i = 0; i < 5; i++) await other.act('infographics.plan', { brief: `Plan ${i}` })
  assert.equal(charged().bills, 5)
  await other.act('infographics.plan', { brief: 'Plan 6' })
  assert.equal(charged().bills, 5)
  await other.later(36)
  assert.deepEqual([charged().uses, charged().held], [1, 0])
  // those made do not count: a person who uses what they ask for never comes near it
  const maker = await start(PAYERS['own balance'])
  for (let i = 0; i < 8; i++) { await maker.slates.updateOne({ shareId: 'board' }, { $set: { nodes: [] } }); assert.equal((await maker.create({ brief: `Made ${i}` })).body.outcome, 'saved') }
  assert.deepEqual([row(`user:u1:unmade:${DAY}`).unmade || 0, row(`user:u1:unmade:${DAY}`).discarded || 0], [0, 0])
})

// ---------- what the first reviews found (2026-12-21) ----------
const said = async (run) => { let error; await refuses(run, (e) => { error = e }); return error }
const LOST_NEW = 'It was made, though the answer to saving it was lost. Open it from My slates.'
const LOST = 'It is on your slate, though the answer to saving it was lost. Reload the slate to see it.'
const UNKNOWN = (free) => `The answer to saving it was lost, so look at your slate before you try again. If it is not there, ${free[0].toLowerCase()}${free.slice(1)}`
const AGAIN = 'Try again in a minute.'

test('every ending of ours says what it did not cost and what to do next: laying out, saving, a look, a change, a picture', async () => {
  const changed = () => Object.assign(new Error('The slate changed.'), { status: 409, code: 'slate_changed' })
  const cases = {
    'laying it out fails': [false, (s) => { s.service.compileVariants = () => { throw new Error('no layout') }; return s.create() }, (free) => `The infographic could not be made. ${free} ${AGAIN}`],
    'the look cannot be drawn': [false, (s) => { s.service.compile = () => { throw new Error('no look') }; return s.create() }, (free) => `The infographic could not be made. ${free} ${AGAIN}`],
    'planning alone fails': [false, (s) => { s.service.compileVariants = () => { throw new Error('no layout') }; return s.act('infographics.plan', { brief: 'Croissants' }) }, (free) => `The infographic could not be planned. ${free} ${AGAIN}`],
    'the slate refuses it': [false, (s) => { s.wrong.before = changed(); return s.create() }, (free) => `The slate changed. ${free}`],
    'nobody can say whether it was saved': [false, (s) => { s.wrong.before = lost(); return s.create() }, UNKNOWN],
    'it was saved and the answer lost': [false, (s) => { s.wrong.after = lost(); return s.create() }, () => LOST],
    'a new slate was made and the answer lost': [false, (s) => { s.wrong.after = lost(); return s.create({ shareId: undefined }) }, () => LOST_NEW, ['guest']],
    'a change cannot be laid out': [true, (s) => { answers.edit_infographic = UNFIT; return update(s) }, (free) => `${PLAN_REFUSALS.edit_unfit} ${free}`],
    'the agent cannot tell what to change': [true, (s) => { answers.edit_infographic = { title: 'No summary' }; return update(s) }, (free) => `${PLAN_REFUSALS.edit_unusable} ${free}`],
    'the plan cannot be used': [false, (s) => { answers.plan_infographic = GUESSED; return s.create() }, (free) => `${PLAN_REFUSALS.plan_unusable} ${free}`],
    'the plan is cut off twice': [false, (s) => { answers.plan_infographic = { abort: true, shape: true }; return s.create() }, (free) => `${PLAN_REFUSALS.plan_incomplete} ${free}`],
    'a picture cannot be stored': [true, (s) => { storing = async () => { throw new Error('storage is down') }; return s.act('infographics.hero', {}) }, (free) => `The picture could not be saved. ${free} ${AGAIN}`],
    'a picture cannot be placed': [true, (s) => { s.wrong.before = lost(); return s.act('infographics.hero', {}) }, (free) => `The picture could not be made. ${free} ${AGAIN}`],
    'a picture was placed and the answer lost': [true, (s) => { s.wrong.after = lost(); return s.act('infographics.hero', {}) }, () => LOST],
  }
  for (const [ending, [onBoard, run, words, not = []]] of Object.entries(cases)) {
    const ask = async (payer, options, inside) => {
      const s = await start(payer, options)
      if (onBoard) { await s.slates.deleteMany({}); await s.slates.insertOne(structuredClone(drawn)) }
      let error
      const go = async () => { error = await said(() => run(s)) }
      await (inside ? runAIAction({ ...CANVAS_ASK_METER, userId: 'u1' }, async () => { await pay(100); await go() }) : go())
      return error
    }
    for (const who of ['guest', 'confirmed member', 'Pro', 'own balance'].filter((one) => !not.includes(one))) for (const inside of [false, true]) {
      assert.equal((await ask(PAYERS[who], {}, inside)).message, words(uncharged(who, inside)), `${ending}, ${who}${inside ? ', in Ask Slatebox' : ''}`)
    }
    // nothing about our charging where we charge nothing
    for (const [payer, options] of [[PAYERS['own balance'], { keys: { ai: true } }], [PAYERS['confirmed member'], { meterOff: true }]]) {
      assert.doesNotMatch((await ask(payer, options)).message, /charged|free requests|included agent use/, `${ending}, no charge of ours`)
    }
  }
})

test('a refusal keeps its status, its code and its details when it says that nothing was charged; a yes to numbers is no failure', async () => {
  const s = await start(PAYERS.Pro)
  s.wrong.before = Object.assign(new Error('The slate changed.'), { status: 409, code: 'slate_changed', details: { revision: 7 } })
  const error = await said(() => s.create())
  assert.deepEqual([error.status, error.code, error.details], [409, 'slate_changed', { revision: 7 }])
  // its numbers wait for a yes: nothing has ended yet
  const other = await start(PAYERS.Pro)
  Object.assign(answers, { record_facts: GUESS, plan_infographic: GUESSED })
  assert.doesNotMatch((await said(() => other.create())).message, /didn't use|charged/)
})

test('"Try again in a minute." is said only when that may help: not where the feature is off, or its model cannot do this', async () => {
  for (const [answer, status] of [
    [{ abort: true, disabled: true, abortMessage: 'This feature is turned off by your administrator.' }, 403],
    [{ abort: true, unusable: true, abortMessage: 'The model chosen for this is gone. Choose another.' }, 403],
    [{ abort: true, status: 422, abortMessage: 'Planner cannot call tools. Choose another model.' }, 422],
  ]) {
    const s = await start(PAYERS['own balance'])
    answers.record_facts = answer
    const error = await said(() => s.create())
    assert.equal(error.status, status)
    assert.equal(error.message, `${answer.abortMessage} Nothing was charged.`)
  }
})

// Restated 2026-12-29 (the lead: one shared sentence where no answer came): the first said "The agent could not answer just now."
test('a provider\'s error is said in words for a person: no name, no status', async () => {
  for (const [failure, status, words] of [
    ['infra', 500, "Slatebox couldn't answer just now. Try again in a moment. Nothing was charged."],
    ['other', 401, 'The agent’s model turned this request down. Check the model and its key in AI settings, or ask your administrator. Nothing was charged.'],
  ]) {
    const s = await start(PAYERS['own balance'])
    answers.record_facts = { abort: true, failure, abortMessage: `Sorry, I ran into a problem. Muse Ember (this server's model) returned an error (HTTP ${status}).` }
    assert.equal((await said(() => s.create())).message, words)
  }
})

test('a message that asks for one after another is told to stop, with no price: it is not about money', async () => {
  const s = await start(PAYERS['own balance'])
  answers.plan_infographic = FAILED
  let error
  await runAIAction({ ...CANVAS_ASK_METER, userId: 'u1' }, async () => { await pay(100); for (let i = 0; i < 5; i++) error = await said(() => s.create({ brief: `Croissants ${i}` })) })
  assert.equal(error.code, 'infographic-limit')
  assert.doesNotMatch(error.message, /\$|takes about|top up|charged/i)
  assert.equal(error.details?.pay, undefined, 'and offers no way to pay')
})

test('a page with its own credit is changed: the old page goes whole, the credit with it, and a hero picture keeps its own', async () => {
  const s = await start(PAYERS['own balance'])
  await s.slates.deleteMany({})
  await s.slates.insertOne(structuredClone(drawn))
  answers.edit_infographic = RETITLED
  const preview = (await update(s, { mode: 'preview' })).body
  const gone = preview.operations.find((op) => op.kind === 'delete_nodes').target.ids
  const credit = drawn.nodes.map(({ options }) => options.id).filter((id) => /--credit-\d+$/.test(id))
  assert.ok(credit.length && credit.every((id) => gone.includes(id)), 'the page\'s credit is drawn again, not left under the new page')
  // laying it out again from its facts takes no agent, and works on the same page
  assert.ok(['saved', 'suggested'].includes((await s.act('infographics.relayout', {})).body.outcome))
  // with a picture made for it: the picture, its label and its credit are the person's to keep
  await s.act('infographics.hero', {})
  const board = await s.slates.findOne({ shareId: 'board' })
  const { hero } = recordView(board)
  const { infographicNotes } = await import('../web/app/server/actions/infographics/update.mjs')
  const removed = infographicNotes(board, recordView(board))
  assert.equal(hero.mode, 'raster')
  assert.ok(!removed.includes(hero.noteId))
  const kept = board.nodes.filter(({ options }) => !removed.includes(options.id)).map(({ options }) => options.id)
  assert.ok(kept.length <= 3, `the picture, its label and its credit: ${kept}`)
})

test('a change the slate or its own check refuses is given back at once: it can never be used', async () => {
  for (const [who, payer] of Object.entries(PAYERS)) for (const how of ['refused by the slate', 'cannot be laid out']) {
    const s = await start(payer)
    await s.slates.deleteMany({})
    await s.slates.insertOne(structuredClone(drawn))
    answers.edit_infographic = how === 'cannot be laid out' ? UNFIT : RETITLED
    if (how !== 'cannot be laid out') s.wrong.before = Object.assign(new Error('The slate changed.'), { status: 409, code: 'slate_changed' })
    await refuses(() => update(s))
    assert.deepEqual(charged(), NOTHING, `${who}, ${how}`)
  }
})

// ---------- what the last review found (2026-12-22) ----------
const BREAD = { ...PLAN, title: 'How bread rises', keyMessage: 'Yeast needs time.' }
const idsOf = (slate) => slate.nodes.map(({ options }) => options.id)
const boardNow = (s) => s.slates.findOne({ shareId: 'board' })
const DAYS = { facts: [{ id: 'f1', text: 'Days it takes', value: 3, display: '3 days', source: 's1' }], gaps: [] }
const inDays = (plan) => ({ ...plan, sections: [plan.sections[0], { id: 'n', kind: 'stat', data: { items: [{ label: 'It takes', value: { fact: 'f1' } }] } }, ...plan.sections.slice(1)] })

const prefixesOf = (ids) => [...new Set(ids.map((id) => id.split('-').slice(0, 2).join('-')))]
test('note ids are never used twice: one made again after an Undo is not taken away by a room that remembers the first', async () => {
  const s = await start(PAYERS['own balance'])
  const { body: { planId } } = await s.create({ mode: 'preview' })
  const seen = new Set()
  // on a slate that holds none of them (nothing is kept here), so the ids on the slate can't be what tells them apart
  for (let n = 0; n < 3; n += 1) {
    const { body } = await s.act('infographics.create', { planId, mode: 'preview' })
    const ids = body.operations.filter((op) => op.kind === 'add_nodes').flatMap((op) => op.ids)
    assert.ok(ids.length > 5 && !ids.some((id) => seen.has(id)), `time ${n + 1}`)
    ids.forEach((id) => seen.add(id))
  }
})
test('a second infographic is made beside the first, on ids of its own: the first keeps its ids and its place, and each is charged', async () => {
  for (const [who, payer] of Object.entries(PAYERS)) {
    const s = await start(payer)
    await s.create()
    const first = await boardNow(s)
    assert.equal(prefixesOf(idsOf(first)).length, 1)
    answers.plan_infographic = BREAD
    // looked at, then kept, as Ask Slatebox does it
    const { planId } = (await s.create({ brief: 'How bread rises', mode: 'preview' })).body
    assert.equal((await s.act('infographics.create', { planId })).body.outcome, 'saved', who)
    const both = await boardNow(s)
    const second = both.nodes.filter(({ options }) => !idsOf(first).includes(options.id))
    assert.equal(prefixesOf(second.map(({ options }) => options.id)).length, 1)
    assert.ok(second.length > 5)
    assert.deepEqual(both.nodes.filter((node) => !second.includes(node)), first.nodes, `${who}: nothing of the first moved or changed`)
    const right = Math.max(...first.nodes.map(({ options }) => options.xPos + options.width))
    assert.ok(second.every(({ options }) => options.xPos >= right), 'beside it, not over it')
    const cost = w.paid()
    const total = bill(who, cost, 2)
    if (BALANCES.includes(who)) for (const field of ['wallets', 'refundable', 'ledger']) total[field] = 2 * MARGIN(cost / 2)
    assert.deepEqual(charged(), total, who)
    assert.equal(row(`user:u1:unmade:${DAY}`).unmade || 0, 0, who)
  }
  // beside one that is still suggested, too: both can be kept
  const s = await start(PAYERS['own balance'])
  await s.create({ mode: 'propose' })
  answers.plan_infographic = BREAD
  assert.equal((await s.create({ brief: 'How bread rises', mode: 'propose' })).body.outcome, 'suggested')
  const waiting = (await AgentSuggestions.rawCollection().find({}).toArray()).map(({ items }) => items.map(({ node }) => node.options))
  const names = waiting.map((notes) => prefixesOf(notes.map(({ id }) => id)))
  assert.deepEqual([names[0].length, names[1].length, names[0][0] === names[1][0]], [1, 1, false])
  assert.ok(Math.min(...waiting[1].map(({ xPos }) => xPos)) >= Math.max(...waiting[0].map(({ xPos, width }) => xPos + width)))
})

test('a change to one infographic never touches the other: its notes, its picture, its facts', async () => {
  const s = await start({ ...PAYERS['own balance'], wallet: { ...MONEY, balanceMicros: 90_000_000 } })
  Object.assign(answers, { record_facts: DAYS, plan_infographic: inDays(PLAN) })
  await s.create()
  // the first one's picture, its label and its credit have ids that say nothing
  await s.act('infographics.hero', {})
  const first = idsOf(await boardNow(s))
  assert.ok(first.some((id) => !/^ig-/.test(id)))
  answers.plan_infographic = inDays(BREAD)
  await s.create({ brief: 'How bread rises in 3 days' })
  answers.edit_infographic = RETITLED
  const goneIn = ({ operations }) => operations.filter((op) => op.kind === 'delete_nodes').flatMap((op) => op.target.ids)
  const second = idsOf(await boardNow(s)).filter((id) => !first.includes(id))
  for (const change of [
    () => update(s, { mode: 'preview' }),
    () => s.act('infographics.update', { layout: 'grid', mode: 'preview' }),
    () => s.act('infographics.relayout', { mode: 'preview' }),
    () => s.act('infographics.relayout', { sectionIds: ['steps'], mode: 'preview' }),
  ]) {
    const { body } = await change()
    const gone = goneIn(body)
    assert.ok(gone.length && gone.every((id) => second.includes(id)), `${gone.filter((id) => !second.includes(id))}`)
    assert.ok(body.operations.filter((op) => op.kind === 'add_nodes').every((op) => op.ids.every((id) => prefixesOf(second).includes(prefixesOf([id])[0]))))
  }
  const before = await boardNow(s)
  const firstNow = (slate) => slate.nodes.filter(({ options }) => first.includes(options.id))
  await s.act('infographics.hero', {})
  await s.act('infographics.hero', {})
  assert.deepEqual(firstNow(await boardNow(s)), firstNow(before), 'the first keeps its picture when the second gets one, and another')
  // both have a fact f1: each is changed on its own
  const revision = before.revision + 2
  const facts = citesOf(before)
  const [mine, theirs] = facts.filter((fact) => fact.display === '3 days')
  assert.ok(mine.noteIds.every((id) => first.includes(id)) && theirs.noteIds.every((id) => second.includes(id)))
  await s.act('infographics.facts.update', { factId: theirs.id, display: '4 days', expectedRevision: revision })
  const after = await boardNow(s)
  assert.deepEqual(firstNow(after), firstNow(before))
  assert.ok(after.nodes.some(({ options }) => second.includes(options.id) && /4 days/.test(options.text)))
  // and laying the second out again keeps its new number, not the first one's
  const again = (await s.act('infographics.relayout', { mode: 'preview' })).body.operations.filter((op) => op.kind === 'add_nodes').map((op) => op.text || '')
  assert.ok(again.some((text) => /4 days/.test(text)) && !again.some((text) => /3 days/.test(text)))
})

test('a plan the slate refuses, whatever the reason, is given back at once: one message holds nothing and is one failure', async (t) => {
  const { execChat } = await import('../web/app/server/methods/ai/exec-chat.mjs')
  // infographics are on here (flag.mjs)
  const flag = process.env.SLATEBOX_INFOGRAPHICS
  process.env.SLATEBOX_INFOGRAPHICS = '1'
  t.after(() => { if (flag === undefined) delete process.env.SLATEBOX_INFOGRAPHICS; else process.env.SLATEBOX_INFOGRAPHICS = flag })
  const { ActionError } = await import('../web/app/server/actions/errors.mjs')
  const REASONS = {
    'an id in use': (s) => { s.deps.applySlateOperationPlanToJSON = () => { throw Object.assign(new Error('Operation 1 names note ids already in use.'), { status: 409, code: 'id_taken' }) } },
    'a page too large': (s) => { s.service.compile = () => { throw new ActionError(413, 'infographic_too_large', 'This infographic holds too much to keep.') } },
    // a failure of ours ends the ask: the same again would fail again (exec-chat.mjs makerRefusal)
    'an error of ours': (s) => { s.service.compile = () => { throw new Error('no look') } },
  }
  for (const [who, payer] of Object.entries(PAYERS)) for (const [reason, refuse] of Object.entries(REASONS)) {
    const s = await start(payer)
    refuse(s)
    for (let message = 1; message <= 2; message++) {
      const label = `${who}, ${reason}, message ${message}`
      let tries = 0
      const run = async (_intent, code) => {
        const input = JSON.parse(code.match(/infographics\.create\((.*)\)$/s)[1])
        tries++
        try { return { status: 'completed', context: { writes: [{ method: 'infographics.create', input, body: (await quiet(() => s.act('infographics.create', { ...input, mode: 'preview' }))).body, mode: 'preview' }] }, calls: [] } } catch (e) { return { status: 'failed', error: { code: e.code, status: e.status, message: e.message }, calls: [] } }
      }
      let n = 0
      const talk = async () => { await pay(100); return { toolCall: { name: 'exec', arguments: { intent: 'x', code: `return await slatebox.infographics.create(${JSON.stringify({ shareId: 'board', brief: `bread ${message}, take ${n++}` })})` } } } }
      await refuses(() => runAIAction({ ...CANVAS_ASK_METER, userId: 'u1' }, () => execChat({ model: talk, manifest: { methods: [], types: {} }, tool: { name: 'exec' }, shareId: 'board', board: { nodes: [] }, message: `Make an infographic about bread, number ${message}`, history: [], run })))
      assert.equal(tries, reason === 'an error of ours' ? 1 : 4, `${label}: the agent tried again by itself`)
      assert.deepEqual([charged().held, charged().bills], [0, 0], `${label}: nothing is held`)
      const day = row(`user:u1:unmade:${DAY}`)
      assert.deepEqual([day.unmade || 0, day.unmadeRunning || 0], [message, 0], `${label}: one failure`)
      assert.deepEqual([row(`address:unmade:${ADDRESS}:${DAY}`).unmade || 0, row(`address:unmade:${ADDRESS}:${DAY}`).discarded || 0, day.discarded || 0], [0, 0, 0], label)
    }
  }
  // the same outside Ask Slatebox, in every mode, with a plan made before or now
  for (const mode of ['save', 'propose', 'preview']) for (const planned of [false, true]) {
    const s = await start(PAYERS['own balance'])
    const planId = planned ? (await s.act('infographics.plan', { brief: 'Croissants' })).body.planId : null
    REASONS['an id in use'](s)
    const error = await said(() => (planned ? s.act('infographics.create', { planId, mode }) : s.create({ mode })))
    assert.equal(error.message, 'The slate changed while this was made, so it was not added. Try again. Nothing was charged.')
    assert.deepEqual(charged(), NOTHING, `${mode}${planned ? ', planned before' : ''}`)
    // one planned before was looked at already
    endedOnce('own balance', { failed: !planned, discarded: planned }, `${mode}${planned ? ', planned before' : ''}`)
  }
})

test('content is the caller\'s own: only a request that names a plan uses it, and is charged for it, once', async () => {
  const contentOf = (body) => body.operations.find((op) => op.changes?.infographic).changes.infographic.provenance.content
  for (const [who, payer] of Object.entries(PAYERS)) {
    // an infographic on the slate, and another one only looked at, from much the same facts
    const s = await start({ ...payer, ...(payer.wallet && { wallet: { ...MONEY } }) })
    await s.create()
    const paid = charged()
    const mine = recordView(await boardNow(s)).content
    const looked = (await s.create({ brief: 'Croissants, another take', mode: 'preview' })).body
    await s.act('infographics.update', { content: { ...mine, title: 'My own title' } })
    assert.equal(charged().bills, 1, `${who}: the one looked at still waits`)
    await s.act('infographics.update', { content: contentOf(looked), planId: looked.planId, mode: 'preview' })
    assert.equal(charged().bills, 1, `${who}: a preview is no use of it`)
    if (who === 'own balance') {
      await s.later(36)
      assert.deepEqual(charged(), paid, `${who}: and nobody pays for it`)
      endedOnce(who, { discarded: true }, 'it is one of the day\'s previews, however its content was used')
      await refuses(() => s.act('infographics.update', { content: mine, planId: looked.planId }), (e) => assert.equal(e.code, 'plan_expired'))
      continue
    }
    // named, it is used
    for (let i = 0; i < 2; i++) await s.act('infographics.update', { content: contentOf(looked), planId: looked.planId })
    await s.later(36)
    const total = bill(who, w.paid(), 2)
    if (BALANCES.includes(who)) for (const field of ['wallets', 'refundable', 'ledger']) total[field] = 2 * MARGIN(w.paid() / 2)
    assert.deepEqual(charged(), total, `${who}: charged once`)
    assert.equal(row(`user:u1:unmade:${DAY}`).unmade || 0, 0, who)
  }
  // a new one from content uses no plan either
  const s = await start(PAYERS['own balance'])
  const content = contentOf((await s.create({ mode: 'preview' })).body)
  await s.act('infographics.create', { content })
  await s.later(36)
  assert.deepEqual(charged(), NOTHING)
  endedOnce('own balance', { discarded: true })
  for (const input of [{ planId: 'p' }, { planId: 'p', title: 'Croissants' }, { planId: 'p', content, instructions: 'shorter' }])
    await refuses(() => s.act('infographics.update', input), (e) => assert.equal(e.status, 400))
})

test('free previews stay off while what one shows can be sent back through the API and land unpaid', async () => {
  const s = await start({ ...PAYERS['own balance'], wallet: { ...MONEY } })
  const looked = (await s.create({ mode: 'preview' })).body
  const content = looked.operations.find((op) => op.changes?.infographic).changes.infographic.provenance.content
  await s.act('infographics.create', { content })
  assert.ok(Object.values((await boardNow(s)).nodes ?? {}).length || recordView(await boardNow(s)).content, 'it landed')
  await s.later(36)
  const unpaid = MONEY.balanceMicros === w.wallet().balanceMicros
  assert.ok(!DEFAULT_NOTHING_MADE.freePreviews || !unpaid, 'free previews are on, and one was used without anybody paying for it')
})

test('a change in words, looked at and canceled, gives back what it held', async () => {
  for (const [who, payer] of Object.entries(PAYERS)) {
    const s = await start(payer)
    await s.slates.deleteMany({})
    await s.slates.insertOne(structuredClone(drawn))
    answers.edit_infographic = RETITLED
    const { planId } = (await update(s, { mode: 'preview' })).body
    assert.equal(charged().bills, 1)
    assert.equal(await s.service.plans.discard('u1', planId), true)
    assert.deepEqual(charged(), NOTHING, who)
  }
})

test('Discard: what a preview holds is back at once, for its own person only, and another infographic can start', async () => {
  for (const [who, payer] of Object.entries(PAYERS)) {
    const s = await start(payer)
    const { planId } = (await s.create({ mode: 'preview' })).body
    assert.equal(charged().bills, 1)
    assert.equal(await s.service.plans.discard('u2', planId), false)
    assert.equal(await s.service.plans.discard('u1', planId), true)
    assert.deepEqual(charged(), NOTHING, who)
    cloudAddsUp({ unchargedMicros: w.paid(), label: who })
    const gone = await said(() => s.act('infographics.create', { planId }))
    assert.equal(gone.code, 'plan_expired')
    // one that was put on the slate stays paid for
    const made = (await s.create({ brief: 'Croissants once more' })).body
    const paid = charged()
    assert.equal(await s.service.plans.discard('u1', made.planId), false)
    assert.deepEqual(charged(), paid, who)
  }
})

test('a number with no source, planned again in the same message: one plan waits, not one for each try', async () => {
  const s = await start(PAYERS.guest)
  Object.assign(answers, { record_facts: GUESS, plan_infographic: GUESSED })
  await runAIAction({ ...CANVAS_ASK_METER, userId: 'u1' }, async () => {
    await pay(100)
    for (let i = 0; i < 3; i++) await refuses(() => s.create({ brief: `Croissants ${i}` }), (e) => assert.equal(e.code, 'needs_approval'))
  })
  assert.equal(charged().bills, 1)
  await s.create({ brief: 'Croissants 2', approve: ['f4'] })
  await s.later(36)
  assert.equal(row(`user:u1:unmade:${DAY}`).unmade || 0, 0, 'and its yes makes it: no failure')
})

test('Ask Slatebox does not add "Try saying it another way." to words that say what to do next', async () => {
  const { chatUnavailableWords } = await import('../web/app/imports/api/common/chat-words.mjs')
  for (const next of [
    'The model did not answer. The infographic was not charged. Try again in a minute.',
    'New ones wait until tomorrow (UTC). Everything else works as usual.',
    'That change cannot be laid out. Say it another way, or ask for a smaller change.',
    UNKNOWN('Nothing was charged.'),
  ]) assert.equal(chatUnavailableWords({ reason: 'failed', message: next }), `I couldn't make that change: ${next}`)
  // it was made: "couldn't make that change" would not be true
  for (const made of [LOST, LOST_NEW]) assert.equal(chatUnavailableWords({ reason: 'failed', message: made }), made)
  // a whole answer already
  for (const wait of [PAUSED(true), PAUSED(true, false), PAUSED()]) assert.equal(chatUnavailableWords({ reason: 'failed', message: wait }), wait)
  assert.equal(chatUnavailableWords({ reason: 'failed', message: 'No note is called Budget.' }), "I couldn't make that change: No note is called Budget. Try saying it another way.")
})

// ---------- how a turn of Ask Slatebox ends (2026-12-22) ----------
let turns = 0
/**
 * One turn of the conversation, with the real turn (exec/conversation.mjs, exec-chat.mjs) around the real actions. Only the
 * sealed runner is a stand-in: it makes the calls of a program (code → [method, input]) and answers as exec/service.mjs does.
 * outOfTime: the program's time runs out while its call is still at work, which goes on. trips: the program caught the
 * refusal and then failed by itself. dies: the runner stops under it.
 */
async function turnOf(s, { message, code = '', outOfTime = false, trips = false, dies = false }) {
  const { createCanvasConversation, sessionPrincipal } = await import('../web/app/server/exec/conversation.mjs')
  const turn = { runs: 0, walls: [], error: null, shown: null, late: null }
  const execId = `e${(turns += 1)}`
  const call = async (context, source) => {
    const [, name, given] = source.match(/slatebox\.infographics\.(\w+)\((.*)\)$/s)
    const method = `infographics.${name}`
    const input = { ...JSON.parse(given), mode: 'preview' }
    try {
      const { body } = await s.act(method, input)
      context.writes.push({ n: 1, method, input, mode: 'preview', body })
      return { calls: [{ method, ok: true, status: 200 }] }
    } catch ({ code: refused, status, message: words, details }) {
      context.refusals.push({ method, status, code: refused, message: words, ...(details?.planId && { planId: details.planId }) })
      return { calls: [{ method, ok: false, status, code: refused }], error: { code: refused, status, message: words, ...(details && { details }) } }
    }
  }
  const service = {
    async run({ code: source, wallMs = null }) {
      turn.runs += 1
      turn.walls.push(wallMs)
      const context = { writes: [], refusals: [] }
      const made = call(context, source)
      if (outOfTime) {
        while (asked.length < 1) await new Promise((resolve) => setImmediate(resolve))
        turn.late = made
        return { status: 'failed', execId, calls: [{ n: 1, method: `infographics.${source.match(/infographics\.(\w+)/)[1]}`, pending: true }], error: { code: 'timeout', message: 'The script ran past its time limit.' }, context, late: Promise.allSettled([made]) }
      }
      const out = await made
      if (dies) throw Object.assign(new Error('The script runner stopped.'), { code: 'exec_unavailable', status: 503, context })
      return { execId, context, calls: out.calls, ...(trips ? { status: 'failed', error: { code: 'script_error', message: 'not a function' } } : { status: out.error ? 'failed' : 'completed', ...(out.error && { error: out.error }) }) }
    },
  }
  const gate = { newContext: () => ({ counters: {} }), assess: async () => ({ reasons: [], rewrites: 0 }) }
  const conversation = createCanvasConversation({ registry: { get: () => ({}), run: (...args) => s.registry.run(...args) }, gate, service, manifest: { methods: [], types: {} }, tool: { name: 'exec' }, giveBack: (userId, planIds) => s.service.plans.giveBack(userId, planIds) })
  const model = async () => { await pay(100); return { toolCall: { name: 'exec', arguments: { intent: 'Draw', code } } } }
  const board = await s.slates.findOne({ shareId: 'board' })
  const principal = sessionPrincipal('u1', 'c1')
  turn.keep = () => conversation.keep({ principal, writes: turn.shown.writes, execId: turn.shown.execId })
  await quiet(() => runAIAction({ ...CANVAS_ASK_METER, userId: 'u1' }, async () => {
    await pay(100)
    try { turn.shown = await conversation.preview({ principal, shareId: 'board', board, message, id: 'r1', useAI: true, model }) } catch (error) { turn.error = error }
  }))
  return turn
}

test('every ending of an ask that made no infographic: one run, its own words with what it did not cost, nothing held, one failure', async (t) => {
  // infographics are on here (flag.mjs)
  const flag = process.env.SLATEBOX_INFOGRAPHICS
  process.env.SLATEBOX_INFOGRAPHICS = '1'
  t.after(() => { if (flag === undefined) delete process.env.SLATEBOX_INFOGRAPHICS; else process.env.SLATEBOX_INFOGRAPHICS = flag })
  const { CHANGE_TOOK_TOO_LONG, INFOGRAPHIC_TOOK_TOO_LONG, INFOGRAPHIC_WALL_MS } = await import('../web/app/server/methods/ai/exec-chat.mjs')
  const { SERVER_FAILED_WORDS } = await import('../web/app/imports/api/common/chat-words.mjs')
  const ASK = { message: 'Make an infographic about how our bakery bakes a croissant in 3 days' }
  const OWN = { message: 'Show how our bakery works, please', code: 'return await slatebox.infographics.create({"shareId":"board","brief":"How our bakery bakes"})' }
  const CHANGE = { message: 'Show the layers in it too, please', code: 'return await slatebox.infographics.update({"shareId":"board","instructions":"show the layers"})' }
  const none = () => { answers.plan_infographic = FAILED }
  const useless = () => { answers.plan_infographic = GUESSED }
  const TURNS = {
    'the plan cannot be used': [ASK, useless, () => PLAN_REFUSALS.plan_unusable],
    'the plan is cut off twice': [ASK, () => { answers.plan_infographic = { abort: true, shape: true } }, () => PLAN_REFUSALS.plan_incomplete],
    'the model gives no answer': [ASK, none, () => 'The model did not answer.', AGAIN],
    'our server fails': [ASK, (s) => { s.service.compile = () => { throw new Error('no look') } }, () => SERVER_FAILED_WORDS],
    'it runs out of time': [{ ...ASK, outOfTime: true }, () => {}, () => INFOGRAPHIC_TOOK_TOO_LONG],
    'the program of the agent, refused': [OWN, useless, () => PLAN_REFUSALS.plan_unusable],
    'the program of the agent, refused, which then trips': [{ ...OWN, trips: true }, useless, () => PLAN_REFUSALS.plan_unusable],
    'the program of the agent, with no answer, which then trips': [{ ...OWN, trips: true }, none, () => 'The model did not answer.', AGAIN],
    'the program of the agent runs out of time': [{ ...OWN, outOfTime: true }, () => {}, () => INFOGRAPHIC_TOOK_TOO_LONG],
    'a change runs out of time': [{ ...CHANGE, outOfTime: true }, () => { answers.edit_infographic = RETITLED }, () => CHANGE_TOOK_TOO_LONG],
    'a change that changes nothing': [CHANGE, () => { answers.edit_infographic = { summary: 'Nothing' } }, () => 'Nothing to change.'],
    'a change that fits no page': [CHANGE, () => { answers.edit_infographic = UNFIT }, () => PLAN_REFUSALS.edit_unfit],
    'a change nobody can read': [CHANGE, () => { answers.edit_infographic = { title: 'No summary' } }, () => PLAN_REFUSALS.edit_unusable],
  }
  for (const [ending, [ask, wrong, words, next]] of Object.entries(TURNS)) {
    const begin = async (payer, options) => {
      const s = await start(payer, options)
      if (ask.code === CHANGE.code) { await s.slates.deleteMany({}); await s.slates.insertOne(structuredClone(drawn)) }
      wrong(s)
      const turn = await turnOf(s, ask)
      if (turn.late) { await turn.late; for (let i = 0; i < 50; i++) await new Promise((resolve) => setImmediate(resolve)) }
      assert.equal(turn.runs, 1, ending)
      assert.deepEqual(turn.walls, [INFOGRAPHIC_WALL_MS], `${ending}: it has the time an infographic takes, whoever asked`)
      assert.equal(turn.error?.said, true, `${ending}: said as it is, to the person`)
      return turn
    }
    for (const [who, payer] of Object.entries(PAYERS)) {
      const label = `${who}, ${ending}`
      const { error } = await begin(payer)
      assert.equal(error.message, [words(), uncharged(who, true), next].filter(Boolean).join(' '), label)
      const own = w.paid() - asked.length * COST
      assert.deepEqual(charged(), bill(who, own), `${label}: only the ask, and nothing held`)
      assert.equal(row(`global:${DAY}`).unchargedMicros, asked.length * COST, label)
      const day = row(`user:u1:unmade:${DAY}`)
      assert.deepEqual([day.unmade, day.unmadeRunning || 0], [1, 0], `${label}: one failure`)
    }
    // nothing about our charging where we charge nothing
    for (const [payer, options] of [[PAYERS['own balance'], { keys: { ai: true } }], [PAYERS.guest, { meterOff: true }], [{ person: { staff: true, included: false } }, {}]])
      assert.equal((await begin(payer, options)).error.message, [words(), next].filter(Boolean).join(' '), `${ending}, no charge of ours`)
  }
})

test('an ask past the day\'s free previews: one that fails is not charged and says so; one that is shown is charged then, and says that', async (t) => {
  const flag = process.env.SLATEBOX_INFOGRAPHICS
  process.env.SLATEBOX_INFOGRAPHICS = '1'
  t.after(() => { if (flag === undefined) delete process.env.SLATEBOX_INFOGRAPHICS; else process.env.SLATEBOX_INFOGRAPHICS = flag })
  const MAKE = { message: 'Make an infographic about how our bakery bakes a croissant in 3 days' }
  const CHANGE = { message: 'Show the layers in it too, please', code: 'return await slatebox.infographics.update({"shareId":"board","instructions":"show the layers"})' }
  for (const who of ['confirmed member', 'Pro', 'own balance']) for (const [ending, ask, wrong] of [
    ['the plan cannot be used', MAKE, () => { answers.plan_infographic = GUESSED }],
    ['it runs out of time', { ...MAKE, outOfTime: true }, () => {}],
    ['a change that changes nothing', CHANGE, () => { answers.edit_infographic = { summary: 'Nothing' } }],
    ['it is shown', MAKE, null],
  ]) {
    const label = `${who}, ${ending}`
    const s = await start(roomy(who), { settings: { ...roomy(who).settings, nothingMade: { perPerson: 1, perAddress: 9, perPayer: 1 } } })
    assert.equal(await s.service.plans.discard('u1', (await s.create({ mode: 'preview' })).body.planId), true)
    if (ask === CHANGE) { await s.slates.deleteMany({}); await s.slates.insertOne(structuredClone(drawn)) }
    const ours = w.paid()
    asked = []
    wrong?.()
    const turn = await turnOf(s, ask)
    if (turn.late) { await turn.late; for (let i = 0; i < 50; i++) await new Promise((resolve) => setImmediate(resolve)) }
    const own = w.paid() - ours - asked.length * COST
    if (wrong) {
      assert.ok(turn.error.message.includes(uncharged(who, true)), `${label}: ${turn.error.message}`)
      assert.ok(!turn.error.message.includes(PAST), label)
      assert.deepEqual(charged(), bill(who, own), `${label}: only the ask`)
      continue
    }
    assert.equal(turn.error, null, label)
    // the turn made it; the page shows it (methods/canvas-conversation.js), and that is what charges it
    const { held, bills, micros, wallets } = charged()
    assert.deepEqual([held > 0, bills, micros, wallets], [true, 1, bill(who, own).micros, bill(who, own).wallets], `${label}: not before`)
    const [planId] = turn.shown.planIds
    assert.equal(await s.service.plans.shown(planId), PAST_WORDS(who), label)
    const now = charged()
    assert.equal(BALANCES.includes(who) ? now.wallets - MARGIN(100) * (own / 100) : now.micros - own, BALANCES.includes(who) ? MARGIN(asked.length * COST) : asked.length * COST, label)
    assert.deepEqual([now.held, now.bills, await s.service.plans.shown(planId)], [0, 0, ''], `${label}: once`)
    await s.act('infographics.create', { planId })
    assert.deepEqual(charged(), now, `${label}: and Keep adds nothing`)
  }
})

test('Ask Slatebox after six messages in a row that made no infographic: it says to wait or change the text, once, and only the ask counts', async (t) => {
  const flag = process.env.SLATEBOX_INFOGRAPHICS
  process.env.SLATEBOX_INFOGRAPHICS = '1'
  t.after(() => { if (flag === undefined) delete process.env.SLATEBOX_INFOGRAPHICS; else process.env.SLATEBOX_INFOGRAPHICS = flag })
  const MAKE = { message: 'Make an infographic about how our bakery bakes a croissant in 3 days' }
  for (const who of ['confirmed member', 'Pro', 'own balance']) {
    const s = await start(roomy(who))
    answers.plan_infographic = FAILED
    for (let i = 0; i < 6; i++) assert.equal((await turnOf(s, MAKE)).error.message, `The model did not answer. ${uncharged(who, true)} ${AGAIN}`, `${who}, ${i}`)
    const [calls, before] = [asked.length, charged()]
    const turn = await turnOf(s, MAKE)
    assert.deepEqual([turn.error.message, turn.error.said, turn.runs, asked.length], [PAUSED(true), true, 1, calls], who)
    assert.deepEqual([charged().held, charged().bills], [0, 0], who)
    assert.ok(charged().micros - before.micros < COST && charged().wallets - before.wallets < COST, `${who}: only what the ask cost`)
    // another text goes at once
    answers.plan_infographic = PLAN
    const { shown, error } = await turnOf(s, { message: 'Make an infographic about how bread rises' })
    assert.deepEqual([error, shown?.planIds?.length], [null, 1], who)
  }
})

test('the program of the agent, refused before anything was asked, or for numbers with no source: words a person can act on', async (t) => {
  const flag = process.env.SLATEBOX_INFOGRAPHICS
  process.env.SLATEBOX_INFOGRAPHICS = '1'
  t.after(() => { if (flag === undefined) delete process.env.SLATEBOX_INFOGRAPHICS; else process.env.SLATEBOX_INFOGRAPHICS = flag })
  const OWN = { message: 'Show how our bakery works, please', code: 'return await slatebox.infographics.create({"shareId":"board","brief":"How our bakery bakes"})' }
  const no = (answer) => () => { answers.record_facts = { abort: true, ...answer } }
  for (const [wrong, words, runs] of [
    [no({ disabled: true, abortMessage: 'This feature is turned off by your administrator.' }), /^This feature is turned off by your administrator\./, 1],
    [no({ unusable: true, abortMessage: 'The model chosen for this is gone. Choose another.' }), /^The model chosen for this is gone\. Choose another\./, 1],
    [no({ status: 422, abortMessage: 'Planner cannot call tools. Choose another model.' }), /^Planner cannot call tools\. Choose another model\./, 1],
    [() => Object.assign(answers, { record_facts: GUESS, plan_infographic: GUESSED }), /^1 number has no source, so your slate is as it was\. Say where it comes from, or ask for it without that number\.$/, 3],
  ]) {
    const s = await start(PAYERS.guest)
    wrong(s)
    const turn = await turnOf(s, OWN)
    assert.match(turn.error.message, words)
    assert.doesNotMatch(turn.error.message, /another way|approve|couldn't make/)
    assert.equal(turn.error.said, true)
    assert.equal(turn.runs, runs, turn.error.message)
    // nothing waits: the chat has no way to say yes to numbers with no source
    assert.equal(charged().bills, 0)
  }
})

test('a message that ends because numbers have no source gives its plan back at once, for each payer: one failure, nothing held', async (t) => {
  const flag = process.env.SLATEBOX_INFOGRAPHICS
  process.env.SLATEBOX_INFOGRAPHICS = '1'
  t.after(() => { if (flag === undefined) delete process.env.SLATEBOX_INFOGRAPHICS; else process.env.SLATEBOX_INFOGRAPHICS = flag })
  const make = (brief) => `return await slatebox.infographics.create({"shareId":"board","brief":"${brief}"})`
  const OWN = { message: 'Show how our bakery works, please', code: make('How our bakery bakes') }
  const noSource = () => Object.assign(answers, { record_facts: GUESS, plan_infographic: GUESSED })
  // a change in words that brings a number no source holds
  const newNumber = () => { answers.edit_infographic = { summary: 'Layers', newFacts: [{ id: 'f9', text: 'Layers', display: '27 layers', value: 27 }], add: [{ id: 'n', kind: 'stat', data: { items: [{ label: 'Layers', value: { fact: 'f9' } }] } }] } }
  const CHANGE = { message: 'Show the layers in it too, please', code: 'return await slatebox.infographics.update({"shareId":"board","instructions":"show the layers"})' }
  for (const [ending, ask, wrong] of [
    ['its own program', OWN, noSource],
    ['a program that went on from it and then tripped', { ...OWN, trips: true }, noSource],
    ['asked for in the message', { message: 'Make an infographic about how our bakery bakes a croissant in 3 days', code: make('How our bakery bakes a croissant') }, noSource],
    ['it ran out of time first', { ...OWN, outOfTime: true }, noSource],
    ['a change', CHANGE, newNumber],
  ]) for (const [who, payer] of Object.entries(PAYERS)) {
    const label = `${who}, ${ending}`
    const s = await start(payer)
    if (ask === CHANGE) { await s.slates.deleteMany({}); await s.slates.insertOne(structuredClone(drawn)) }
    wrong(s)
    const turn = await turnOf(s, ask)
    if (turn.late) { await turn.late; for (let i = 0; i < 50; i++) await new Promise((resolve) => setImmediate(resolve)) }
    assert.ok(turn.error, label)
    if (!ask.trips && !ask.outOfTime) assert.equal(turn.error.code, 'needs_approval', label)
    assert.deepEqual([charged().held, charged().bills], [0, 0], `${label}: nothing is held for it`)
    const day = row(`user:u1:unmade:${DAY}`)
    assert.deepEqual([day.unmade, day.unmadeRunning || 0], [1, 0], `${label}: one failure`)
    // the call tick finds nothing more to do
    const now = charged()
    await s.later(36)
    assert.deepEqual([charged(), row(`user:u1:unmade:${DAY}`).unmade], [now, 1], label)
  }
})

test('an infographic of what only the person knows ends as the agent\'s own question: asked once, nothing charged, no sentence about the bill', async (t) => {
  const flag = process.env.SLATEBOX_INFOGRAPHICS
  process.env.SLATEBOX_INFOGRAPHICS = '1'
  t.after(() => { if (flag === undefined) delete process.env.SLATEBOX_INFOGRAPHICS; else process.env.SLATEBOX_INFOGRAPHICS = flag })
  const say = 'Welche Zahlen hatte euer Quartal? Schreib sie hier hinein.', code = 'return await slatebox.infographics.create({"shareId":"board","brief":"Unser Quartal in Zahlen"})'
  for (const [who, payer] of Object.entries(PAYERS)) for (const ask of [{ message: 'Make an infographic of our quarter in numbers', code }, { message: 'Zeig unser Quartal in Zahlen, bitte', code }]) {
    const label = `${who}, ${ask.message}`, s = await start(payer)
    // (the first sheet was cut off for some of them: what the shorter one says holds as well)
    let cut = ask.message.startsWith('Zeig') && payer.wallet
    answers.record_facts = () => { if (!cut) return { facts: [], gaps: [], ownFacts: 'missing', ownFactsSay: say }; cut = null; return { abort: true, shape: true, abortMessage: 'No JSON.' } }
    const turn = await turnOf(s, ask)
    assert.equal(turn.error, null, label)
    assert.deepEqual([turn.shown.reply, turn.shown.nothingMade, turn.runs], [say, true, 1], label)
    assert.ok(!asked.includes('plan_infographic'), `${label}: nothing is planned from nothing`)
    assert.deepEqual([charged().held, charged().bills], [0, 0], label)
  }
})

test('an infographic drawn from the facts there are names the ones that are missing, above Keep; made-up ones are said to be; and nothing they gave is asked for', async (t) => {
  const flag = process.env.SLATEBOX_INFOGRAPHICS
  process.env.SLATEBOX_INFOGRAPHICS = '1'
  t.after(() => { if (flag === undefined) delete process.env.SLATEBOX_INFOGRAPHICS; else process.env.SLATEBOX_INFOGRAPHICS = flag })
  const lacks = 'I don\'t have your churn for the quarter. Paste it here.', made = 'These numbers are examples: put your own in their place.'
  for (const [sheet, told] of [
    [{ ownFacts: 'missing', ownFactsSay: lacks, gaps: ['Churn in the quarter'] }, [lacks]],
    // (all of it is there: a sentence that asks for it again is not passed on)
    [{ ownFacts: 'missing', ownFactsSay: 'Paste your quarter\'s numbers.', gaps: [] }, []],
    [{ ownFacts: 'examples', ownFactsSay: made, gaps: [] }, [made]],
    [{ ownFacts: 'not_needed', gaps: ['Oven temperature'] }, []],
  ]) for (const ask of [{ message: 'Make an infographic about how our bakery bakes a croissant in 3 days' }, { message: 'Show how our bakery works, please', code: 'return await slatebox.infographics.create({"shareId":"board","brief":"Our bakery: day 1 mix, day 2 fold, day 3 bake"})' }]) {
    const s = await start(PAYERS.Pro)
    answers.record_facts = { ...FACTS, ...sheet }
    const turn = await turnOf(s, ask)
    assert.equal(turn.error, null, turn.error?.message)
    assert.deepEqual(turn.shown.warnings.filter(({ rule }) => rule === 'own_facts').map(({ words }) => words), told, `${ask.message}: ${JSON.stringify(sheet)}`)
    assert.ok(turn.shown.writes.length)
  }
  // an agent that makes one through the tool is told as well, also from a plan it asked for first
  const s = await start(PAYERS.Pro)
  answers.record_facts = { ...FACTS, ownFacts: 'missing', ownFactsSay: lacks, gaps: ['Churn in the quarter'] }
  const planned = (await s.act('infographics.plan', { brief: 'Our bakery: day 1 mix, day 2 fold, day 3 bake', shareId: 'board' })).body
  assert.ok(planned.warnings.includes(lacks))
  const { body } = await s.act('infographics.create', { shareId: 'board', planId: planned.planId, mode: 'preview' })
  assert.equal(body.says, lacks); assert.ok(body.message.includes(lacks))
})

test('a number with no source that gets its yes in the same message is shown, and its plan waits to be kept', async (t) => {
  const flag = process.env.SLATEBOX_INFOGRAPHICS
  process.env.SLATEBOX_INFOGRAPHICS = '1'
  t.after(() => { if (flag === undefined) delete process.env.SLATEBOX_INFOGRAPHICS; else process.env.SLATEBOX_INFOGRAPHICS = flag })
  const s = await start(PAYERS.Pro)
  Object.assign(answers, { record_facts: GUESS, plan_infographic: GUESSED })
  const brief = 'How our bakery bakes a croissant in 3 days'
  const first = await turnOf(s, { message: `Make an infographic about ${brief}`, code: `return await slatebox.infographics.create(${JSON.stringify({ shareId: 'board', brief: `Make an infographic about ${brief}`, approve: ['f4'] })})` })
  assert.equal(first.error, null)
  assert.equal(first.runs, 2)
  assert.equal(first.shown.planIds.length, 1)
  assert.equal(charged().bills, 1, 'the one shown')
  await s.act('infographics.create', { planId: first.shown.planIds[0], approve: ['f4'] })
  assert.deepEqual([charged().held, charged().bills, row(`user:u1:unmade:${DAY}`).unmade || 0], [0, 0, 0])
})

test('the runner stops under a program that has planned an infographic: what it held is back at once', async (t) => {
  const flag = process.env.SLATEBOX_INFOGRAPHICS
  process.env.SLATEBOX_INFOGRAPHICS = '1'
  t.after(() => { if (flag === undefined) delete process.env.SLATEBOX_INFOGRAPHICS; else process.env.SLATEBOX_INFOGRAPHICS = flag })
  for (const [who, payer] of Object.entries(PAYERS)) {
    const turn = await turnOf(await start(payer), { message: 'Make an infographic about how our bakery bakes a croissant in 3 days', dies: true })
    assert.equal(turn.error.code, 'exec_unavailable')
    assert.deepEqual([charged().held, charged().bills], [0, 0], who)
    assert.equal(row(`user:u1:unmade:${DAY}`).unmade, 1, who)
  }
})

test('a change to an infographic says which page it lays out again', async (t) => {
  const flag = process.env.SLATEBOX_INFOGRAPHICS
  process.env.SLATEBOX_INFOGRAPHICS = '1'
  t.after(() => { if (flag === undefined) delete process.env.SLATEBOX_INFOGRAPHICS; else process.env.SLATEBOX_INFOGRAPHICS = flag })
  const s = await start(PAYERS.guest)
  await s.slates.deleteMany({}); await s.slates.insertOne(structuredClone(drawn))
  answers.edit_infographic = RETITLED
  const { shown } = await turnOf(s, { message: 'Call it Croissants, slowly', code: 'return await slatebox.infographics.update({"shareId":"board","instructions":"call it Croissants, slowly"})' })
  assert.equal(shown.labels[0], `Lays out "${drawn.options.infographic.provenance.content?.title ?? PLAN.title}" again`)
  // and what its words become: the canvas shows none of it
  assert.deepEqual(shown.changes.map(({ before, after }) => [before, after]), [[PLAN.title, RETITLED.title]])
  assert.deepEqual([shown.labels.length, shown.removed, shown.canvas, shown.relaid], [1, [], null, PLAN.title])
})

test('Keep in Ask Slatebox saves what it showed, a change to an infographic too: once, with nothing more to keep, for each payer', async (t) => {
  const flag = process.env.SLATEBOX_INFOGRAPHICS
  process.env.SLATEBOX_INFOGRAPHICS = '1'
  t.after(() => { if (flag === undefined) delete process.env.SLATEBOX_INFOGRAPHICS; else process.env.SLATEBOX_INFOGRAPHICS = flag })
  const brief = 'How our bakery bakes a croissant in 3 days'
  const make = (extra) => `return await slatebox.infographics.create(${JSON.stringify({ shareId: 'board', brief, ...extra })})`
  const CHANGE = { message: 'Call it Croissants, slowly', code: 'return await slatebox.infographics.update({"shareId":"board","instructions":"call it Croissants, slowly"})' }
  // with the store the server has (server/agents), and without it, as the conversation's own registry once had it
  for (const store of [true, false]) for (const [what, ask, given, title] of [
    ['a new one', { message: `Make an infographic about ${brief}`, code: make() }, {}, PLAN.title],
    ['a new one with a number no source holds', { message: `Make an infographic about ${brief}`, code: make({ approve: ['f4'] }) }, { record_facts: GUESS, plan_infographic: GUESSED }, PLAN.title],
    ['a change', CHANGE, { edit_infographic: RETITLED }, RETITLED.title],
    ['another layout', { message: 'Lay it out as a grid', code: 'return await slatebox.infographics.update({"shareId":"board","layout":"grid"})' }, {}, PLAN.title],
  ]) for (const [who, payer] of Object.entries(PAYERS)) {
    const label = `${who}, ${what}${store ? '' : ', no suggestions'}`
    const s = await start(payer)
    if (!store) delete s.deps.suggestions
    if (!ask.message.startsWith('Make')) { await s.slates.deleteMany({}); await s.slates.insertOne(structuredClone(drawn)) }
    Object.assign(answers, given)
    const turn = await turnOf(s, ask)
    assert.equal(turn.error, null, label)
    // the numbers it says yes to are named before the person does
    assert.equal(turn.shown.labels.some((line) => line === 'Uses a number with no source: 27 layers'), what.includes('no source'), label)
    const calls = asked.length
    const was = (await s.slates.findOne({ shareId: 'board' })).revision
    const [saved] = await turn.keep()
    assert.deepEqual([saved.status, saved.body.outcome], [201, 'saved'], label)
    assert.match(saved.body.message, what.startsWith('a new') ? /^Made / : /^Laid /, label)
    const { nodes, revision } = await s.slates.findOne({ shareId: 'board' })
    assert.ok(nodes.some(({ options }) => options.text === title), label)
    assert.deepEqual([revision - was, await AgentSuggestions.rawCollection().countDocuments({})], [1, 0], `${label}: one save, nothing to keep again`)
    assert.equal(asked.length, calls, `${label}: the agent is not asked again`)
    assert.deepEqual([charged().held, charged().bills, row(`user:u1:unmade:${DAY}`).unmade || 0], [0, 0, 0], label)
    // an agent's own call is offered to people as ever
    if (store && what === 'a change') {
      const agent = { kind: 'agent', userId: 'u1', tokenId: 't1', scopes: ['slates:read', 'slates:write'] }
      assert.equal((await s.registry.run(agent, 'infographics.update', { shareId: 'board', layout: 'grid' })).body.outcome, 'suggested', label)
    }
  }
})

test('an infographic an ask did not wait for is given back once it is there, and one that is shown is not', async (t) => {
  const flag = process.env.SLATEBOX_INFOGRAPHICS
  process.env.SLATEBOX_INFOGRAPHICS = '1'
  t.after(() => { if (flag === undefined) delete process.env.SLATEBOX_INFOGRAPHICS; else process.env.SLATEBOX_INFOGRAPHICS = flag })
  for (const [who, payer] of Object.entries(PAYERS)) {
    const s = await start(payer)
    const { shown, runs } = await turnOf(s, { message: 'Make an infographic about how our bakery bakes a croissant in 3 days' })
    assert.equal(runs, 1)
    assert.equal(shown.planIds.length, 1, who)
    assert.equal(charged().bills, 1, `${who}: the one shown waits to be kept`)
    await s.act('infographics.create', { planId: shown.planIds[0] })
    assert.deepEqual([charged().held, charged().bills], [0, 0], who)
    assert.equal(row(`user:u1:unmade:${DAY}`).unmade || 0, 0, who)
  }
})

test('an infographic kept from its preview: the preview leaves the page as the kept one is drawn, and the page has it in the store\'s order', async (t) => {
  const flag = process.env.SLATEBOX_INFOGRAPHICS
  process.env.SLATEBOX_INFOGRAPHICS = '1'
  t.after(() => { if (flag === undefined) delete process.env.SLATEBOX_INFOGRAPHICS; else process.env.SLATEBOX_INFOGRAPHICS = flag })
  const brief = 'How our bakery bakes a croissant in 3 days'
  const ask = { message: `Make an infographic about ${brief}`, code: `return await slatebox.infographics.create(${JSON.stringify({ shareId: 'board', brief })})` }
  const mine = { options: { id: 'mine', text: 'Mine', xPos: 9000, yPos: 9000, width: 100, height: 60 }, relationships: { associations: [] } }
  const s = await start(PAYERS['own balance'])
  await s.slates.updateOne({ shareId: 'board' }, { $set: { nodes: [mine] } })
  const plans = []
  s.deps.operationRuns.insertAsync = async ({ plan }) => { plans.push(plan) }
  const turn = await turnOf(s, ask)
  assert.equal(turn.error, null)
  assert.equal(plans.length, 0)
  await turn.keep()
  const stored = idsOf(await boardNow(s))
  assert.ok(plans.length && stored.length > 10)
  const { status, stdout, stderr } = spawnSync(process.execPath, ['--import', './scripts/one-engine.mjs', './scripts/fixtures/kept-page.mjs'],
    { cwd: fileURLToPath(new URL('..', import.meta.url)), input: JSON.stringify({ nodes: [mine], canvas: turn.shown.canvas, plans }), encoding: 'utf8', maxBuffer: 1 << 26 })
  assert.equal(status, 0, stderr)
  const { down, order } = JSON.parse(stdout)
  assert.equal(down[0], 1, 'the preview is off the page before anything kept is drawn')
  assert.deepEqual(order, stored)
  // asked for again it is another page, on ids of its own
  const again = await turnOf(s, ask)
  await again.keep()
  const second = idsOf(await boardNow(s)).filter((id) => !stored.includes(id))
  assert.ok(second.length > 10 && !prefixesOf(stored).includes(prefixesOf(second)[0]))
})

// ---------- canceled previews, and what a stop is about (2026-12-25) ----------
const counts = () => (({ unmade = 0, discarded = 0, failedInARow = 0, canceledAt = [], unmadeRunning = 0 }) => ({ unmade, discarded, failedInARow, canceled: canceledAt.length, running: unmadeRunning }))(row(`user:u1:unmade:${DAY}`))
const CANCELED = (paid = false) => `You canceled several previews in a row. ${paid ? 'The infographic was not charged.' : 'Nothing was charged.'} Try again in a few minutes.`
/** A preview whose person canceled it before they saw it (methods/preview-plans.mjs): their page never said that it was there. */
async function canceled(s, brief) {
  const { plans } = s.service, { shown } = plans
  plans.shown = async () => ''
  let planId
  try { ({ planId } = (await s.create({ brief, mode: 'preview' })).body) } finally { plans.shown = shown }
  assert.equal(await plans.discard('u1', planId, { canceled: true }), true)
}

test('a preview its person canceled is no failure and none of the day\'s free previews; ten in a row within the hour wait ten minutes', async () => {
  for (const who of Object.keys(PAYERS)) {
    const s = await start(roomy(who))
    for (let i = 0; i < 9; i++) await canceled(s, `Croissants ${i}`)
    assert.deepEqual([charged(), counts()], [NOTHING, { unmade: 0, discarded: 0, failedInARow: 0, canceled: 9, running: 0 }], who)
    assert.equal(row(`address:unmade:${ADDRESS}:${DAY}`).discarded || 0, 0, who)
    cloudAddsUp({ unchargedMicros: w.paid(), label: who })
    // the tenth runs; the next one waits, whatever its text, and the agent is not asked
    await canceled(s, 'Croissants, the tenth')
    const calls = asked.length
    for (const brief of ['Croissants', 'How bread rises']) await refuses(() => s.create({ brief, mode: 'preview' }), isPaused(CANCELED()))
    assert.deepEqual([asked.length, charged()], [calls, NOTHING], who)
    s.at.now += 9 * 60_000
    await refuses(() => s.create({ mode: 'preview' }), isPaused(CANCELED()))
    s.at.now += 60_000
    // ten minutes later all of the day's free previews are still there, and one that was seen ends the row
    const { message, planId } = (await s.create({ mode: 'preview' })).body
    assert.ok(!message.includes(PAST), who)
    assert.equal(counts().canceled, 0, who)
    assert.equal(await s.service.plans.discard('u1', planId), true)
    assert.deepEqual(counts(), { unmade: 0, discarded: 1, failedInARow: 0, canceled: 0, running: 0 }, who)
  }
})

test('canceled previews far apart, or with one kept in between, never stop anybody; and one message is one of them', async () => {
  const s = await start(roomy('Pro'))
  for (let i = 0; i < 14; i++) { await canceled(s, `Croissants ${i}`); s.at.now += 7 * 60_000 }
  const other = await start(roomy('Pro'))
  for (let i = 0; i < 9; i++) await canceled(other, `Croissants ${i}`)
  assert.equal((await other.create({ brief: 'Kept' })).body.outcome, 'saved')
  await canceled(other, 'After it')
  assert.equal(counts().canceled, 1)
  // two of one message to Ask Slatebox, and what is said there
  const chat = await start(roomy('own balance'))
  const message = (fn) => runAIAction({ ...CANVAS_ASK_METER, userId: 'u1' }, async () => { await pay(100); return fn() })
  for (let i = 0; i < 9; i++) await message(async () => { await canceled(chat, `One ${i}`); await canceled(chat, `Two ${i}`) })
  assert.equal(counts().canceled, 9)
  await message(() => canceled(chat, 'The tenth'))
  assert.equal(counts().canceled, 10)
  await message(() => refuses(() => chat.create({ mode: 'preview' }), isPaused(CANCELED(true))))
})

test('canceled ones and failures are two rows: neither fills nor ends the other', async () => {
  const s = await start(roomy('own balance'))
  answers.plan_infographic = FAILED
  await failing(s, 5, 'Croissants')
  answers.plan_infographic = PLAN
  for (let i = 0; i < 9; i++) await canceled(s, 'Croissants')
  assert.deepEqual(counts(), { unmade: 5, discarded: 0, failedInARow: 5, canceled: 9, running: 0 })
  answers.plan_infographic = FAILED
  await failing(s, 1, 'Croissants')
  await refuses(() => s.create({ brief: 'Croissants' }), isPaused(PAUSED()))
  assert.deepEqual(charged(), NOTHING)
})

test('after six pictures that failed a text of its own goes through, as the words say, and so does another change', async () => {
  const s = await start(PAYERS['own balance'])
  const onBoard = async () => { await s.slates.deleteMany({}); await s.slates.insertOne(structuredClone(drawn)) }
  await onBoard()
  picture = NOT_TAKEN
  for (let i = 0; i < 6; i++) await refuses(() => s.act('infographics.hero', {}))
  await refuses(() => s.act('infographics.hero', {}), (e) => assert.equal(e.message, PICTURES_WAIT)).finally(() => { picture = PICTURE })
  assert.equal((await s.create({ brief: 'How bread rises', mode: 'preview' })).body.outcome, 'preview')
  // six changes that failed: the same words wait, other words are tried
  const again = await start(PAYERS['own balance'])
  await again.slates.deleteMany({}); await again.slates.insertOne(structuredClone(drawn))
  answers.edit_infographic = FAILED
  for (let i = 0; i < 6; i++) await refuses(() => update(again), (e) => assert.match(e.message, /did not answer/))
  await refuses(() => update(again), isPaused(PAUSED()))
  answers.edit_infographic = RETITLED
  assert.ok(['saved', 'suggested'].includes((await update(again, { instructions: 'call it Slow croissants' })).body.outcome))
})

test('six failures of which each is more than an hour after the last are no row, though the last is a minute old', async () => {
  const s = await start(PAYERS['own balance'])
  s.at.now = Date.parse(`${DAY}T00:10:00Z`)
  answers.plan_infographic = FAILED
  for (let i = 0; i < 7; i++) {
    await failing(s, 1, 'Croissants')
    assert.equal(row(`user:u1:unmade:${DAY}`).failedInARow, 1, `failure ${i + 1}`)
    s.at.now += 61 * 60_000
  }
})

test('a model that never answered at all is a failure in the row as well: nothing was paid, and it is tried no more for a while', async () => {
  // (nothing is on its bill, so only the call itself says that there was a try)
  const s = await start(PAYERS['own balance'])
  answers.record_facts = FAILED
  silent = true
  try {
    for (let i = 0; i < 6; i++) await refuses(() => s.create({ brief: 'Croissants' }), (e) => assert.match(e.message, /did not answer/))
    assert.equal(row(`user:u1:unmade:${DAY}`).failedInARow, 6)
    await refuses(() => s.create({ brief: 'Croissants' }), isPaused(PAUSED()))
    assert.deepEqual(charged(), NOTHING)
  } finally { silent = false }
})

test('the one write that marks a shown preview as paid fails: it is paid for once all the same, kept, left alone or discarded', async () => {
  for (const who of Object.keys(PAYERS)) for (const then of ['kept', 'left alone', 'discarded']) {
    const label = `${who}, ${then}`
    const s = await start(roomy(who), { settings: { ...PAYERS[who].settings, nothingMade: { perPerson: 1, perAddress: 9, perPayer: 1 } } })
    assert.equal(await s.service.plans.discard('u1', (await s.create({ brief: 'One', mode: 'preview' })).body.planId), true)
    const ours = w.paid(), plans = Plans.rawCollection(), { updateOne } = plans
    let failures = 0
    plans.updateOne = async (query, change, ...rest) => { if (change.$unset?.bill === '' && !failures++) throw new Error('no answer'); return updateOne.call(plans, query, change, ...rest) }
    let shown
    try { shown = (await quiet(() => s.create({ brief: 'Two', mode: 'preview' }))).body } finally { plans.updateOne = updateOne }
    assert.equal(failures, 1, label)
    assert.ok(shown.message.endsWith(PAST_WORDS(who)), `${label}: ${shown.message}`)
    if (then === 'kept') assert.equal((await s.act('infographics.create', { planId: shown.planId })).body.outcome, 'saved', label)
    if (then === 'discarded') assert.equal(await s.service.plans.discard('u1', shown.planId), false, label)
    for (let i = 0; i < 2; i++) { await s.later(36); assert.deepEqual(charged(), bill(who, w.paid() - ours), label) }
  }
})

test('before a look is placed the picker has words for what that uses, until it is paid for; nothing where nobody is charged', async () => {
  for (const [who, payer] of Object.entries(PAYERS)) {
    const s = await start(payer)
    const { planId } = (await s.create({ mode: 'preview' })).body
    assert.equal(await s.service.plans.placing(planId), BALANCES.includes(who) ? 'Placing a look is charged like a finished infographic, whether you keep it or discard it.'
      : `Placing a look counts toward ${FREE.includes(who) ? "today's free agent use" : 'your included agent use'} like a finished infographic, whether you keep it or discard it.`, who)
    await s.act('infographics.create', { planId })
    assert.equal(await s.service.plans.placing(planId), '', `${who}: paid for`)
  }
  for (const [payer, options] of [[PAYERS['own balance'], { keys: { ai: true } }], [PAYERS.guest, { meterOff: true }]]) {
    const s = await start(payer, options)
    assert.equal(await s.service.plans.placing((await s.create({ mode: 'preview' })).body.planId), '')
  }
})

test('today\'s free requests are used up and there is a balance: an infographic asked for in Ask Slatebox is paid from it, never from free use', async (t) => {
  const flag = process.env.SLATEBOX_INFOGRAPHICS
  process.env.SLATEBOX_INFOGRAPHICS = '1'
  t.after(() => { if (flag === undefined) delete process.env.SLATEBOX_INFOGRAPHICS; else process.env.SLATEBOX_INFOGRAPHICS = flag })
  const perDay = DEFAULT_AGENT_ALLOWANCE.memberPerDay
  const money = () => MONEY.balanceMicros - (w.wallet() ?? w.stores.wallets.get('org:t1')).balanceMicros
  // (the last free one, where there is one left, is the ask's: an infographic priced whole is a second request)
  for (const who of BALANCES) for (const used of [perDay, perDay - 1]) {
    const s = await start(PAYERS[who])
    w.stores.counters.set(`user:u1:${DAY}`, { [AGENT_FIELD]: used })
    const turn = await turnOf(s, { message: 'Make an infographic about how our bakery bakes a croissant in 3 days' })
    assert.equal(turn.error, null, `${who}, ${used}`)
    await quiet(() => turn.keep())
    const day = row(`user:u1:${DAY}`)
    const made = [...w.events.values()].filter((event) => event.feature === 'infographic')
    assert.ok(made.length > 0)
    assert.deepEqual([...new Set(made.map((event) => event.route))], ['balance'], `${who}, ${used}`)
    assert.equal(day[AGENT_FIELD], perDay, 'no free request beyond the day\'s')
    assert.deepEqual([(day.agentMicros || 0) > 0, money() > 0], [used < perDay, true], `${who}, ${used}`)
    assert.equal(day.agentHeldMicros || 0, 0)
  }
})

test('an agent\'s infographic whose person is taken out of the team while it is made: not saved, not charged; only another team opened: saved, and charged once', async () => {
  const { createOwnTeam } = await import('../web/app/server/teams/own-team.mjs')
  const { auditContext } = await import('../web/app/server/audit/recorder.mjs')
  const asked = (write) => async (...args) => { await auditContext()?.stands?.(); return write(...args) } // as slate-save.js and agents/suggestions-meteor.js
  for (const who of ['confirmed member', 'Pro', 'own balance']) for (const shareId of ['board', undefined]) for (const stays of [true, false]) {
    const s = await start(PAYERS[who])
    const person = { _id: 'u1', orgId: 'A', teams: [{ orgId: 'A' }, { orgId: 'B' }] }
    const rows = { users: () => person, slateApiTokens: () => ({ _id: 'tok', userId: 'u1', orgId: 'A' }) }
    s.deps.ownTeam = createOwnTeam({ sameMs: 0, collection: (name) => ({ findOne: async (query) => (name === 'slates' ? s.slates.findOne(query) : rows[name]?.() ?? null) }) })
    s.deps.saveCore = { ...s.deps.saveCore, create: asked(s.deps.saveCore.create), save: asked(s.deps.saveCore.save) }
    s.deps.suggestions = { ...s.deps.suggestions, suggest: asked(s.deps.suggestions.suggest) }
    answers = { ...GOOD, plan_infographic: () => { person.orgId = 'B'; if (!stays) person.teams = [{ orgId: 'B' }]; return PLAN } }
    const label = `${who}, ${shareId ?? 'a new slate'}, ${stays ? 'another team open' : 'out of the team'}`
    const make = () => s.registry.run({ kind: 'agent', userId: 'u1', tokenId: 'tok', teamId: 'A', scopes: ['slates:read', 'slates:write'] }, 'infographics.create', { shareId, brief: 'How our bakery bakes a croissant in 3 days' })
    const landed = async () => await AgentSuggestions.rawCollection().countDocuments({}) + await s.slates.countDocuments({ shareId: 'newone' })
    if (stays) {
      await quiet(make)
      assert.equal(await landed(), 1, label)
      assert.deepEqual(charged(), bill(who, w.paid()), label)
    } else {
      const error = await said(make)
      assert.equal(error.status, 401, label)
      assert.equal(await landed(), 0, label)
      assert.ok(w.paid() > 0, `${label}: it was made`)
      assert.deepEqual(charged(), NOTHING, label)
    }
  }
})
