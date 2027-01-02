// A free agent request that failed with nothing made goes back: a board draft, a board chat's turn, an infographic's
// plan, its hero picture and a presentation's points used up one of the day's free requests when the model
// had answered something unusable, though the person got nothing. What it cost still counts toward the day's spend cap. Each
// kind runs the server's own code (its method or its adapter) with the real meter; only the model's answer is a stand-in.
import { meteor } from './meteor-stubs.mjs'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test, { afterEach } from 'node:test'
import { meterWorld, NOW } from './fixtures/meter-world.mjs'
import { chargeProviderCall, installMeter, runAIAction } from '../web/app/server/metering/context.mjs'
import { draftWaitWords } from '../web/app/imports/api/common/chat-words.mjs'
import { DEFAULT_METERING, dayKey } from '../web/app/server/metering/policy.mjs'
import { AGENT_FIELD, DEFAULT_AGENT_ALLOWANCE } from '../web/app/server/metering/agent-allowance.mjs'

const COST = 3000
let answers = [] // the model's answers, in order; the last is said again
let refs = 0
const charge = () => chargeProviderCall({ ref: `give-back-${refs++}`, provider: 'p', model: 'm', usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 }, costMicros: COST })
// req.js: the call is made and paid for, then answered (an unusable answer is { abort })
let answer = null // or a stand-in of its own
const model = async (request) => { if (answer) return answer(request); await charge(); return structuredClone(answers.length > 1 ? answers.shift() : answers[0]) }
const FAILED = { abort: true, abortMessage: 'The model did not answer.' }
const connection = { connection: { type: 'openai', model: 'gpt-image-x', name: 'Pictures' }, provider: 'p', scope: 'server' }
const BOARD = { version: 1, title: 'Venue', lanes: [{ id: 'ideas', label: 'Ideas' }, { id: 'short', label: 'Shortlist' }], cards: [{ id: 'hall', label: 'Town hall', laneId: 'ideas' }] }
let picture = async () => { throw new Error('no picture') }
let storing = async () => ({ url: '/p.png', key: 'k' })

// A server file's stand-in: every name it exports does nothing, but what is given here.
const stand = (key, given = {}) => {
  const file = ['', '.js', '.mjs'].map((ext) => new URL(`../web/app/${key}${ext}`, import.meta.url)).find((url) => /\.m?js$/.test(url.pathname) && existsSync(url))
  const source = readFileSync(file, 'utf8')
  const names = [...source.matchAll(/^export (?:async )?(?:function\*?|const|let|class) (\w+)/gm)].map((m) => m[1])
  for (const m of source.matchAll(/^export \{([^}]*)\}/gm)) names.push(...m[1].split(',').map((n) => n.trim().split(/\s+as\s+/).pop()).filter(Boolean))
  meteor.mock(key.replace(/\/index\.m?js$/, ''), { ...Object.fromEntries(names.map((name) => [name, () => null])), ...given })
}

stand('server/methods/ai/req', { default: model })
stand('server/metering/meteor', { canStartAI: async () => true, aiRefusal: async () => null, meterSettings: async () => structuredClone(DEFAULT_METERING), proSummaryFor: () => null, meterOn: () => true, bills: null, checkMadeWith() {} })
stand('server/methods/ai/ai-settings', { surfaceOffFor: async () => null, resolveRequestConnection: async () => connection, auxCredential: async () => null, guardedFetch: () => fetch })
stand('server/ai-control/index.mjs', { snapshotHolder: { current: () => null } })
stand('server/methods/creative-slates', {
  resolveCreativeSlate: async () => ({ canEdit: true, slateBase: { _id: 's1', options: {}, nodes: [], creative: { revision: 3, model: { kind: 'workshop', workshop: BOARD } } } }),
  resolvePresentationSlate: async () => null,
})
const { ImageConnectionError, whyNoPicture } = await import('../web/app/server/methods/ai/image-connection.mjs?real')
stand('server/methods/ai/image-connection.mjs', { generateImages: (...a) => picture(...a), ImageConnectionError, whyNoPicture })
stand('server/common/photo-clean.mjs', { cleanPhoto: async (bytes) => ({ bytes, type: 'image/png', ext: 'png', width: 10, height: 10 }) })
stand('server/agent-policy/images.mjs', { imagePolicyRefusal: async () => null })
for (const key of ['server/methods/images', 'server/methods/stabilityai', 'server/common/fileStore', 'server/slate-save']) stand(key)

await import('../web/app/server/methods/workshops.js')
const { draftForAgent, chatForAgent } = await import('../web/app/server/methods/workshops.js')
const { createInfographicsService } = await import('../web/app/server/infographics/meteor.js')
const { notCharged } = await import('../web/app/server/infographics/budget.mjs')
const { planInfographic, makeHero } = await import('../web/app/server/infographics/pipeline.mjs')
const { createPresentationFor, planDeckPointsFor } = await import('../web/app/server/methods/presentations.js')
const { Meteor } = await import('meteor/meteor')
await Meteor.users.insertAsync({ _id: 'u1', emails: [{ address: 'a@example.com', verified: true }] })

const cloud = () => ({ ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, proRequiredFrom: 'now' }, ownKeys: true })
const member = { included: false, pro: false, proPastDue: false, emailVerified: true }
const guest = { anonymous: true, emailVerified: false, included: false, pro: false }
const world = (person = member) => meterWorld({ person, settings: cloud(), address: '203.0.113.9' })
const day = (w) => w.stores.counters.get(`user:u1:${dayKey(NOW)}`) || {}
const quiet = async (fn) => { const { warn, error } = console; console.warn = () => {}; console.error = () => {}; try { return await fn() } finally { console.warn = warn; console.error = error } }
afterEach(() => installMeter(null))

const service = createInfographicsService({ storePicture: (...a) => storing(...a) })
const principal = { userId: 'u1' }
// a person has three drafts a minute (canvas-draft-slot.mjs); here the minute has passed
const minutePassed = () => Meteor.users.updateAsync({ _id: 'u1' }, { $unset: { workshopDraftAvailableAt: true, workshopDraftBurst: true } })
const draft = async () => { await minutePassed(); return meteor.call('workshops.draft', { userId: 'u1' }, BRIEF, 'lanes') }
const turn = { shareId: 'abc', revision: 3, message: 'Move the town hall to the shortlist', history: [] }
const BRIEF = 'Choose a venue for the spring party with the team'
const record = { content: { title: 'Bees', sections: [], facts: [] }, styleId: 'x', layout: 'x', frame: { preset: 'portrait', noteId: 'f', x: 0, y: 0, width: 800, height: 1200 } }
const png = async () => Object.assign([Buffer.from('p')], { usage: null })

// each kind, by its own entry points: run() is the person's request; it must fail once the model has been paid
const KINDS = {
  'board draft': draft,
  'board draft, by the person\'s agent': async () => { await minutePassed(); return draftForAgent({ userId: 'u1', brief: BRIEF, format: 'component' }) },
  'board chat': () => meteor.call('workshops.laneChat', { userId: 'u1' }, turn),
  'board chat, by the person\'s agent': () => chatForAgent({ userId: 'u1', map: false, input: turn }),
  infographic: () => service.metered(principal, 'plan', () => planInfographic({ principal, deps: service }, { brief: 'Bees in the city, and why they matter' })),
  'hero picture that cannot be stored': () => { picture = async () => png(); storing = async () => { throw new Error('storage is down') }; return service.makePicture(principal, { prompt: 'bees', width: 512, height: 512, shareId: 'its-slate' }) },
  'hero picture the service blurred': () => { picture = async () => { throw new ImageConnectionError('it was blurred.', { made: true, refused: true }) }; return service.makePicture(principal, { prompt: 'bees', width: 512, height: 512, shareId: 'its-slate' }) },
}

test('a board asked for within the minute says how long is left, so the conversation can ask again by itself', async () => {
  await world()
  const now = Date.now()
  await Meteor.users.updateAsync({ _id: 'u1' }, { $set: { workshopDraftAvailableAt: now + 42000 } })
  await assert.rejects(meteor.call('workshops.draft', { userId: 'u1' }, BRIEF, 'lanes'), ({ error, reason, details }) => {
    assert.deepEqual([error, reason], ['busy', draftWaitWords(details.retryAfterMs)])
    assert.ok(details.retryAfterMs > 40000 && details.retryAfterMs <= 42000, String(details.retryAfterMs))
    return true
  })
})

// an infographic that ends with nothing made charges nobody (owner, 2026-12-21): the free request goes back. What it cost
// stays on the person's day and Cloud's, as for every free request that made nothing, so no daily limit gets weaker; a picture's
// is on Cloud's alone: nobody got one (the lead, 2026-12-28) (a network
// address counts money for guests only: nothing-made-ceilings.test.mjs)
const FREE_FAILURES = ['infographic', 'hero picture that cannot be stored', 'hero picture the service blurred']
// (a store that is down is nobody's failure: nobody waits for it, and the day's own limit on money ends it)
const WAIT = { infographic: /^Slatebox couldn't make this one\. Nothing was charged\. Try again in a few minutes/, 'hero picture the service blurred': /^Slatebox couldn't make your last pictures\. Nothing was charged\. Try again in 10 minutes\./ }
for (const kind of FREE_FAILURES) {
  test(`${kind}: a failure with nothing made gives the request back, however often it fails; its cost stays on ${kind === 'infographic' ? 'the person\'s day and Cloud\'s' : 'Cloud\'s day, none of it on the person\'s'}. ${WAIT[kind] ? 'After six in a row the person waits a little' : 'Nobody waits for it'}`, async () => {
    const w = await world()
    const cloudDay = () => w.stores.counters.get(`global:${dayKey(NOW)}`) || {}
    answers = [FAILED]
    let last = null
    // (what a picture's own error cost is put in words by its action)
    const said = () => (last.unmade ? notCharged(last.unmade) : last.message)
    const fails = () => quiet(() => KINDS[kind]().then((out) => { last = out?.refused ? out : null; assert.ok(last, 'it cannot be made') }, (error) => { last = error }))
    const requestBack = (i) => {
      const place = w.stores.counters.get(`address:agent:203.0.113.9:${dayKey(NOW)}`)
      assert.deepEqual([day(w).agentMicros || 0, day(w).agentHeldMicros || 0, day(w)[AGENT_FIELD]], [kind === 'infographic' ? cloudDay().agentMicros : 0, 0, 0], `${i}`)
      assert.deepEqual([place[AGENT_FIELD], place.agentMicros || 0, place.agentHeldMicros || 0], [0, 0, 0], `${i}`)
    }
    for (let i = 1; i <= 6; i++) {
      await fails()
      assert.ok(cloudDay().agentMicros >= i * COST, `${i}: ${cloudDay().agentMicros}`)
      requestBack(i)
      assert.match(said(), /This didn't use any of today's free requests\./)
    }
    assert.equal([...w.events.values()].reduce((sum, event) => sum + event.costMicros, 0), cloudDay().agentMicros)
    // again and again: the wait ends it, before the agent is asked anything, so nothing more is counted on anybody's day
    const ours = cloudDay().agentMicros
    if (!WAIT[kind]) {
      await fails()
      assert.match(said(), /could not be saved/)
      requestBack(7)
      assert.ok(cloudDay().agentMicros > ours)
      return
    }
    for (let i = 0; i < 60; i++) {
      await fails()
      assert.match(said(), WAIT[kind])
      requestBack(i)
    }
    assert.equal(cloudDay().agentMicros, ours, 'and Slatebox pays for no more of them')
  })
  test(`${kind}: five that made nothing keep no other feature waiting`, async () => {
    const w = await world()
    answers = [FAILED]
    for (let i = 0; i < 5; i++) await quiet(() => KINDS[kind]().catch(() => {}))
    await quiet(() => assert.rejects(draft()))
    assert.ok(day(w).agentMicros >= COST, 'a board draft still runs')
  })
}

for (const [kind, run] of Object.entries(KINDS).filter(([name]) => !FREE_FAILURES.includes(name))) {
  test(`${kind}: a failure with nothing made gives the request back, and its cost still counts`, async () => {
    const w = await world()
    answers = [FAILED]
    await quiet(() => assert.rejects(run()))
    assert.ok(day(w).agentMicros >= COST, 'the model was paid, and it counts on the day')
    assert.equal(day(w)[AGENT_FIELD], 0, 'the request went back')
    assert.equal(w.stores.counters.get(`address:agent:203.0.113.9:${dayKey(NOW)}`)?.[AGENT_FIELD] ?? 0, 0, 'and the network\'s')
    assert.equal(day(w).agentHeldMicros, 0)
    // again and again: never below none used, and the day's spend cap ends it
    for (let i = 0; i < 60; i++) await quiet(() => run().catch(() => {}))
    assert.equal(day(w)[AGENT_FIELD], 0)
    assert.ok(day(w).agentMicros <= DEFAULT_AGENT_ALLOWANCE.personMicrosPerDay + 10 * COST, `spent ${day(w).agentMicros}`)
  })
}

// A refusal that says the agent's own words is an answer, and it counts. req.js: the reason of the check that refused it
// comes back with the abort.
const SECRET = 'The capital of Australia is Canberra'
const checked = (calls) => async (request) => {
  let refused = null
  for (const toolCall of calls) { await charge(); refused = request.validateResponse({ toolCall }); if (!refused) return { toolCall } }
  return { abort: true, abortMessage: 'x', rejected: { code: refused.code, reason: refused.reason } }
}

test('a board chat that quotes the agent in its refusal was answered: it uses its request', async () => {
  const w = await world()
  const { laneTool } = await import('../web/app/server/methods/lane-chat.mjs')
  let said = ''
  answer = checked(Array(2).fill({ name: laneTool().name, arguments: { reply: 'Here is that move.', commands: [`Move ${SECRET} to Done`] } }))
  try { await quiet(() => assert.rejects(meteor.call('workshops.laneChat', { userId: 'u1' }, turn), (error) => { said = error.reason; return true })) } finally { answer = null }
  assert.match(said, /Canberra/, 'the agent\'s words are in the refusal')
  assert.equal(day(w)[AGENT_FIELD], 1, 'so it counts')
})

// three numbers whose ids are no facts, and nothing else on the page: one try, and the same again
const WRONG_IDS = { json: { title: 'T', keyMessage: 'K', sections: [{ id: 'hero', kind: 'hero', data: { concept: 'x' } }, { id: 's', kind: 'stat', data: { items: ['canberra', 'chosen_1908', 'a_compromise'].map((fact) => ({ label: 'X', value: { fact } })) } }] } }
async function plannedWrongly(facts) {
  answers = [{ json: { facts } }, WRONG_IDS, WRONG_IDS]
  let error, made
  const logged = []
  const { warn } = console
  console.warn = (...a) => logged.push(a.join(' '))
  try { made = await KINDS.infographic() } catch (e) { error = e } finally { console.warn = warn }
  return { error, made, log: logged.join(' ') }
}

test('an infographic that could not be planned never says what the agent wrote', async () => {
  const w = await world()
  const { error, log } = await plannedWrongly([])
  assert.equal(error?.code, 'plan_unusable')
  assert.doesNotMatch(JSON.stringify([error.message, error.details ?? null]), /canberra|1908|compromise/)
  assert.match(log, /plan refused:.*canberra/, 'the log keeps why')
  assert.equal(day(w)[AGENT_FIELD], 0, 'and the request goes back')
})

test('an infographic drawn from its facts alone never says what the agent wrote either, and uses its request', async () => {
  const w = await world()
  const { error, made, log } = await plannedWrongly([{ id: 'f1', text: 'Share', value: 52, unit: '%', display: '52%', source: 's1', quote: '52% hybrid' }])
  assert.equal(error, undefined)
  assert.match(JSON.stringify(made), /"display":"52%"/, 'the number it had is on the page')
  assert.doesNotMatch(JSON.stringify(made), /canberra|1908|compromise/)
  assert.match(log, /from its facts alone:.*canberra/, 'the log keeps why')
  assert.equal(day(w)[AGENT_FIELD], 1)
})

test('what was made uses its request: a draft, a chat\'s reply, a picture', async () => {
  const w = await world()
  answers = [{ message: { content: 'Which day is the party?' } }]
  assert.equal((await meteor.call('workshops.laneChat', { userId: 'u1' }, turn)).reply, 'Which day is the party?')
  assert.equal(day(w)[AGENT_FIELD], 1)
  answers = [{ toolCall: { name: 'draft_workshop', arguments: BOARD } }]
  await draft()
  assert.equal(day(w)[AGENT_FIELD], 2)
  picture = png; storing = async () => ({ url: '/p.png', key: 'k' })
  assert.equal((await service.makePicture(principal, { prompt: 'bees', width: 512, height: 512, shareId: 'its-slate' })).url, '/p.png')
  assert.equal(day(w)[AGENT_FIELD], 3)
})

test('a hero picture paid with credits that cannot be read or stored costs the person nothing; one that is made costs what it did', async () => {
  const w = await meterWorld({ wallet: { balanceMicros: 5_000_000, refundableMicros: 5_000_000 }, person: member, settings: { ...cloud(), agentAllowance: { ...DEFAULT_AGENT_ALLOWANCE, cloudMicrosPerDay: 1 } }, address: '203.0.113.9' })
  const left = () => { const { balanceMicros, heldMicros = 0 } = w.stores.wallets.get('user:u1'); return [balanceMicros, heldMicros] }
  picture = png
  storing = async () => { throw new Error('storage is down') }
  const refused = await quiet(() => service.makePicture(principal, { prompt: 'bees', width: 512, height: 512, shareId: 'its-slate' }))
  assert.equal(refused.refused, 'failed')
  assert.match(refused.message, /^The picture could not be saved\. Nothing was charged\./)
  assert.deepEqual(left(), [5_000_000, 0])
  // counted as what was made and never charged (metering/when-made.mjs), not as a provider attempt that failed
  assert.ok(w.stores.counters.get(`global:${dayKey(NOW)}`)?.unchargedMicros > 0, 'Slatebox paid for it')
  storing = async () => ({ url: '/p.png', key: 'k' })
  const made = await service.makePicture(principal, { prompt: 'bees', width: 512, height: 512, shareId: 'its-slate' })
  assert.equal(made.url, '/p.png')
  // set aside while it is on its way, paid for once it is on the slate (infographics/kept.mjs landAndSettle)
  assert.deepEqual([left()[0], left()[1] > 0], [5_000_000, true])
  await w.bills.settle(made.bill, true)
  assert.deepEqual([left()[0] < 5_000_000, left()[1]], [true, 0])
})

test('a request inside another is the outer one\'s: a part that failed beside something made gives nothing back', async () => {
  const w = await world()
  answers = [FAILED]
  await quiet(() => runAIAction({ feature: 'workshop' }, async () => { await charge(); await draft().catch(() => {}); return 'the rest was made' }))
  assert.equal(day(w)[AGENT_FIELD], 1)
  // even when the outer one fails later, after it has shown something: it never said it made nothing
  await quiet(() => assert.rejects(runAIAction({ feature: 'workshop' }, async () => { await draft().catch(() => {}); throw new Error('later') }), /later/))
  assert.equal(day(w)[AGENT_FIELD], 2)
})

test('presentations: points and a plan the agent could not make are given back', async () => {
  const w = await world(guest)
  const plans = () => day(w).aiActions || 0
  for (const bad of [FAILED, { json: { sections: [] } }]) {
    answers = [bad]
    await quiet(() => planDeckPointsFor({ userId: 'u1', topic: 'Bees' }).then((outline) => assert.equal(outline, null), (error) => assert.equal(error.error, 'points-unavailable')))
    assert.equal(plans(), 0, JSON.stringify(bad))
  }
  // a guest's free use: nothing of it is left on their day, and what the two cost counts toward the day's limit of them
  assert.deepEqual([day(w).freeMicros || 0, day(w).givenBack, day(w).givenBackMicros], [0, 2, 2 * COST])
  answers = [FAILED]
  const nodes = ['One', 'Two', 'Three', 'Four'].map((text, i) => ({ options: { id: `n${i}`, text, xPos: i * 300, yPos: 0, width: 200, height: 80 } }))
  const made = await quiet(() => createPresentationFor({ userId: 'u1', preview: true, content: { options: { name: 'Bees' }, nodes } }))
  assert.equal(made.automatic, true, 'Slatebox\'s own plan, not the agent\'s')
  assert.equal(plans(), 0)
  answers = [{ json: { sections: [{ heading: 'Why bees', points: ['They pollinate'] }, { heading: 'How to help', points: ['Plant flowers'] }] } }]
  // Restated (3D on by default, 2026-12-25): with 3D a plan is the points and how each is drawn (looks)
  assert.match((await planDeckPointsFor({ userId: 'u1', topic: 'Bees' })).outline, /Why bees/)
  assert.equal(plans(), 1, 'points that were made are counted')
  answers = [{ json: { ownFacts: 'missing', ownFactsSay: 'What did you ship? Paste it here.', sections: [] } }]
  await assert.rejects(quiet(() => planDeckPointsFor({ userId: 'u1', topic: 'What we shipped' })), (error) => error.error === 'needs-facts' && error.reason === 'What did you ship? Paste it here.')
  assert.equal(plans(), 1, 'a question back is given back too')
})

// A drawing on a new slate goes on after its method has answered (keepActionOpen): that it made nothing is known later.
test('work that ran on after the answer and made nothing gives its request back; one that made something keeps it', async () => {
  const w = await world()
  const { keepActionOpen, markEmptyDrawing } = await import('../web/app/server/metering/context.mjs')
  let ran = null
  const later = (made) => runAIAction({ feature: 'generation' }, async () => {
    ran = keepActionOpen((async () => { await new Promise((resolve) => setTimeout(resolve, 5)); await charge(); if (!made) markEmptyDrawing() })())
    return 'started'
  })
  // (the work itself is waited for, however slow the machine; what comes after it has its own moment)
  const settled = async () => { await ran; await new Promise((resolve) => setTimeout(resolve, 40)) }
  await later(true)
  await settled()
  assert.equal(day(w)[AGENT_FIELD], 1)
  await later(false)
  await settled()
  for (const end = Date.now() + 10000; day(w)[AGENT_FIELD] !== 1 && Date.now() < end;) await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(day(w)[AGENT_FIELD], 1, 'given back')
})

test('boards: no answer through a fault of ours is said as that, with what it cost; the words were not the trouble', async () => {
  await world()
  const DOWN = { abort: true, failure: 'infra', abortMessage: 'Sorry, I ran into a problem. x returned an error (HTTP 503).' }
  for (const kind of ['board draft', 'board draft, by the person\'s agent', 'board chat', 'board chat, by the person\'s agent']) {
    answers = [DOWN]
    const error = await quiet(() => KINDS[kind]().then(() => assert.fail(kind), (e) => e))
    assert.match(error.reason, /^Slatebox couldn't answer just now\. Your words are still here, so you can send them again in a moment\./, kind)
    assert.doesNotMatch(error.reason, /HTTP|another way|shorter lines/, kind)
    // an answer nobody could use is another matter: its words stay as they were
    answers = [FAILED]
    const other = await quiet(() => KINDS[kind]().then(() => assert.fail(kind), (e) => e))
    assert.doesNotMatch(other.reason, /couldn't answer just now/, kind)
  }
})
