// Stop ends what the agent is at (server/common/stopped-ask.mjs): the same words sent again begin at once, and nothing of the stopped run is
// shown, kept or charged. An infographic, a drawing and a presentation asked for in Ask Slatebox, over the real conversation, the real script
// runner with its one place for each person, the real holder of previews and the real meter; only the model and the slow step are stand-ins.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { afterEach, test } from 'node:test'
import { makeRequest } from '../web/app/imports/api/common/start-goals.mjs'
import { promptText } from '../web/app/server/ai-control/prompts/index.mjs'
import { renderExecTool } from '../web/app/server/actions/client-render.mjs'
import { createCanvasConversation, sessionPrincipal } from '../web/app/server/exec/conversation.mjs'
import { EXEC_LIMITS } from '../web/app/server/exec/limits.mjs'
import { AGENT_FIELD } from '../web/app/server/metering/agent-allowance.mjs'
import { CANVAS_ASK_METER } from '../web/app/server/metering/canvas-ask.mjs'
import { chargeProviderCall, installMeter, runAIAction, shownOrFree, unlessLeft } from '../web/app/server/metering/context.mjs'
import { createLeftAsks } from '../web/app/server/metering/left-asks.mjs'
import { dayKey, DEFAULT_METERING } from '../web/app/server/metering/policy.mjs'
import { createPreviewPlans } from '../web/app/server/methods/preview-plans.mjs'
import { createStartInterview } from '../web/app/server/start/interview-core.mjs'
import { oneAtATime } from '../web/app/server/common/turns.mjs'
import { makeExecWorld } from './exec-test-world.mjs'
import { heldPreviews } from './fakes/held-previews.mjs'
import { meterWorld, NOW } from './fixtures/meter-world.mjs'

process.env.SLATEBOX_INFOGRAPHICS = '1'
// (not there before the cure: what a model call listens to, methods/ai/req.js)
const { stopSignal, untilStopped } = await import('../web/app/server/common/stopped-ask.mjs').catch(() => ({ stopSignal: () => null, untilStopped: (fn) => fn() }))
const START = 5_000_000, KEY = 'slateboxCanvasPreview'
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const until = async (is, what) => { for (let i = 0; !is(); i += 1) { assert.ok(i < 400, what); await pause(10) } }
const within = (ms, promise, what) => Promise.race([promise, pause(ms).then(() => { throw new Error(`${what}: not within ${ms} ms`) })])
let n = 0
const name = () => `stop${String(n += 1).padStart(13, '0')}`
afterEach(() => installMeter(null))

const note = (text) => ({ kind: 'add_nodes', count: 1, shape: 'rectangle', ids: [`n${n += 1}`], text, x: 900, y: 40 })
const program = (text) => `await slatebox.slates.applyOperations(${JSON.stringify({ shareId: 'demo', expectedRevision: 0, plan: { message: 'Drawn', operations: [note(text)] } })})`
const PRESENTATION = makeRequest('Make a presentation about our Q3 plan', { empty: true }).draw
// slow: what the run is at when Stop comes
const ASKS = {
  'an infographic': { message: 'Make an infographic about how our bakery bakes a croissant', slow: 'infographics.create' },
  'a drawing': { message: 'Draw a mind map about saving energy in our office', slow: 'slates.applyOperations' },
  'a presentation': { message: PRESENTATION, slow: 'model' },
}

async function setup(t, { lookMs, limits } = {}) {
  const w = await meterWorld({ address: '203.0.113.9', wallet: { balanceMicros: START, refundableMicros: START, firstTopUpAt: NOW - 90 * 86_400_000 }, settings: { ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, aiMicrosPerMonth: 0 } } })
  const world = makeExecWorld({ limits: { ...EXEC_LIMITS, wallMs: 20_000, killGraceMs: 5000, ...limits } })
  const given = [], rows = new Map(), held = []
  const asksOn = () => createLeftAsks({ unlessLeft, ...(lookMs && { lookMs }), stopped: () => Object.assign(new Error('Stopped. Nothing was added.'), { error: 'stopped' }), rows: { put: async (id, at) => { rows.set(id, at) }, has: async (id) => rows.has(id) } })
  const asks = asksOn()
  // the slow step: the first one of its kind waits until the test lets it go
  const slow = { at: null, free: null, calls: 0 }
  const wait = async (kind) => {
    if (slow.at !== kind || (slow.calls += 1) > 1) return
    await Promise.race([new Promise((resolve) => { slow.free = resolve }), ...(kind === 'model' && stopSignal() ? [new Promise((resolve) => stopSignal().addEventListener('abort', resolve))] : [])])
  }
  t.after(() => { slow.free?.(); world.close() })
  const run = world.registry.run
  world.registry.run = async (who, id, input, ...more) => {
    await wait(id)
    // (the world knows one person who may edit this slate; the other one edits it with their rights)
    const principal = who.userId === 'editor' ? { ...who, userId: 'owner' } : who
    if (id !== 'infographics.create') return run.call(world.registry, principal, id, input, ...more)
    const plan = { message: 'The infographic', operations: [note('A croissant takes three days')] }
    const { body } = await run.call(world.registry, principal, 'slates.applyOperations', { shareId: input.shareId, plan, userMessage: '', expectedRevision: 0, mode: 'preview' })
    return { status: 200, body: { ...body, operations: plan.operations, planId: `plan${n += 1}`, mode: 'preview', shareId: input.shareId } }
  }
  const tool = (({ name: id, description, inputSchema }) => ({ name: id, description, parameters: inputSchema }))(renderExecTool(world.exec.manifest).exec)
  const conversation = createCanvasConversation({ registry: world.registry, gate: world.exec.gate, service: world.exec.service, manifest: world.exec.manifest, tool, giveBack: async (_who, planIds) => { given.push(...planIds) } })
  const holder = heldPreviews({ orFree: shownOrFree, stoppable: asks.stoppable }).held
  const previews = createPreviewPlans({ giveBack: async (_who, planIds) => { given.push(...planIds); return true }, put: (connection, p) => holder.hold(connection, KEY, p) })
  const model = (words) => async () => {
    await wait('model')
    await chargeProviderCall({ ref: `stop-${n += 1}`, provider: 'p', model: 'm', usage: { inputTokens: 1, outputTokens: 1 }, costMicros: 20_000 })
    return { toolCall: { name: 'exec', arguments: { intent: 'Draw', code: program(words) } } }
  }
  /** A page of this person's. ask(message, { words }) → the preview its server answers with */
  const page = (userId = 'owner') => {
    const connection = { id: `c${n += 1}` }, call = { userId, connection, unblocked: 0, unblock() { this.unblocked += 1 } }
    const preview = holder.sealing(KEY, async function preview(shareId, message, _history, _selection, _view, words) {
      const id = `p${n += 1}`
      const { writes, planIds, execId, ...shown } = await runAIAction(CANVAS_ASK_METER, () => conversation.preview({ principal: sessionPrincipal(userId, connection.id), shareId, board: structuredClone(world.slate(shareId)), message, id, useAI: true, model: model(words) }))
      await previews.hold(connection, { id, uid: userId, boardId: 'b', writes, planIds: planIds ?? [], execId })
      held.push(id)
      return shown
    }, { giveBack: async (_who, planIds) => { given.push(...planIds) } })
    return { connection, call, ask: (message, { ask = name(), words = 'Drawn' } = {}) => preview.call(call, 'demo', message, [], null, { ask }, words) }
  }
  const used = () => { const day = w.stores.counters.get(`user:u1:${dayKey(NOW)}`) ?? {}; return [START - (w.wallet()?.balanceMicros ?? START), w.wallet()?.heldMicros || 0, day.freeMicros || 0, day[AGENT_FIELD] || 0] }
  return { world, asks, asksOn, rows, slow, page, used, given, held, locks: world.exec.locks }
}
const isStopped = (error) => { assert.equal(error.error, 'stopped', error.stack); return true }

for (const [what, { message, slow: at }] of Object.entries(ASKS)) {
  test(`${what}: stopped, its run is over and the same words sent again begin at once; nothing of it is shown, kept or charged`, async (t) => {
    const { world, asks, slow, page, used, given } = await setup(t)
    const { connection, call, ask } = page(), id = name()
    slow.at = at
    const first = ask(message, { ask: id, words: 'The stopped one' })
    first.catch(() => {})
    await until(() => slow.free, 'it is under way')
    await asks.leave('owner', id)
    // (while whatever it was at has still not answered)
    const again = await within(6000, ask(message, { words: 'The next one' }), 'Try again')
    assert.ok(again.labels.length, 'it is answered')
    const shown = connection[KEY]
    assert.equal(shown.id, again.id)
    await within(500, assert.rejects(first, isStopped), 'the stopped one')
    assert.equal(call.unblocked, 1, 'the next call of this page waits for it no longer')
    slow.free()
    await pause(300)
    assert.equal(connection[KEY], shown, 'what came late took no place')
    assert.ok(!JSON.stringify(connection[KEY]).includes('The stopped one'))
    assert.ok(!given.some((planId) => shown.planIds.includes(planId)), 'nor anything of the next one')
    assert.equal(world.slate('demo').nodes.length, 2, 'nothing is on the slate')
    const once = await setup(t)
    await once.page().ask(message)
    assert.deepEqual(used(), once.used(), 'one request is counted')
  })
}

test('heard by another server, the run ends all the same; somebody else\'s run on the same slate, and another one of the same person, go on', async (t) => {
  const { asks, asksOn, slow, page, used } = await setup(t, { lookMs: 20 }), mine = page(), theirs = page('editor'), id = name()
  const { message } = ASKS['a drawing']
  slow.at = 'slates.applyOperations'
  const first = mine.ask(message, { ask: id })
  first.catch(() => {})
  await until(() => slow.free, 'it is under way')
  // (the same name under another person stops nothing of theirs, nor does a name that is nobody's)
  await asks.leave('editor', id)
  await asksOn().leave('owner', name())
  const beside = theirs.ask('Draw a mind map about our garden')
  await pause(120)
  assert.equal(mine.call.unblocked, 0)
  await asksOn().leave('owner', id)
  await within(1000, assert.rejects(first, isStopped), 'the stopped one')
  assert.ok((await within(6000, beside, 'the other person')).labels.length)
  assert.equal(theirs.call.unblocked, 0)
  assert.ok(theirs.connection[KEY], 'theirs waits for its Keep')
  assert.ok(used()[0] > 0, 'and counts')
})

test('a change to a preview that is stopped leaves the preview as it was, and the next change is made', async (t) => {
  const { asks, slow, page } = await setup(t), { connection, ask } = page(), id = name()
  await ask(ASKS['a drawing'].message, { words: 'As it was' })
  const was = connection[KEY]
  slow.at = 'slates.applyOperations'
  const change = ask('Draw the mind map about saving energy with more colors', { ask: id })
  change.catch(() => {})
  await until(() => slow.free, 'it is under way')
  await asks.leave('owner', id)
  await within(1000, assert.rejects(change, isStopped), 'the stopped one')
  slow.free()
  await pause(100)
  assert.equal(connection[KEY], was)
})

test('the model is not waited for: the call is ended, no second one is sent, and what it may have cost is counted under the day\'s ceilings', () => {
  const out = JSON.parse(execFileSync(process.execPath, [new URL('./ai-req-stop.mjs', import.meta.url).pathname], { encoding: 'utf8', timeout: 20_000, maxBuffer: 1 << 24, stdio: ['ignore', 'pipe', 'inherit'] }))
  const { stopped, before, usual } = out
  assert.deepEqual([stopped.calls, stopped.error, stopped.ended, stopped.charged, stopped.why], [1, 'stopped', true, ['person'], ['cancelled: stopped']])
  assert.ok(stopped.ms < 2000, `${stopped.ms} ms`)
  assert.deepEqual([before.calls, before.error, before.charged], [0, 'stopped', []], 'nothing is sent for one that was stopped before')
  assert.deepEqual([usual.calls, usual.error, usual.answered], [1, null, true])
})

test('one that waits for a free place among the scripts of this server, stopped: it waits no longer, and takes none', async (t) => {
  const { asks, slow, page } = await setup(t, { limits: { runsPerProcess: 1, slotWaitMs: 8000 } }), mine = page(), id = name(), { message } = ASKS['a drawing']
  slow.at = 'slates.applyOperations'
  const theirs = page('editor').ask('Draw a mind map about our garden')
  await until(() => slow.free, 'the other person is at work')
  const first = mine.ask(message, { ask: id })
  first.catch(() => {})
  await pause(150)
  await asks.leave('owner', id)
  await within(500, assert.rejects(first, isStopped), 'the stopped one')
  slow.free()
  assert.ok((await theirs).labels.length)
  assert.ok((await within(6000, mine.ask(message), 'Try again')).labels.length)
})

test('what comes for a stopped ask after the next one was answered takes no place, gives its own back and takes nothing of the next one away', async (t) => {
  const { asks, given } = await setup(t), { held } = heldPreviews({ orFree: shownOrFree, stoppable: asks.stoppable }), connection = {}, call = { userId: 'owner', connection, unblock() {} }, id = name()
  const previews = createPreviewPlans({ giveBack: async (_who, planIds) => { given.push(...planIds); return true }, put: (on, p) => held.hold(on, KEY, p) })
  const preview = held.sealing(KEY, async (_s, _m, _h, _sel, _view, p, work) => { await work?.(); await previews.hold(connection, { uid: 'owner', boardId: 'b', writes: [], ...p }); return { id: p.id } }, { giveBack: async (_who, planIds) => { given.push(...planIds) } })
  let go
  const first = preview.call(call, 's', 'm', [], null, { ask: id }, { id: 'late', planIds: ['its own'] }, () => new Promise((resolve) => { go = resolve }))
  await until(() => go, 'it is under way')
  await asks.leave('owner', id)
  await preview.call(call, 's', 'm', [], null, { ask: name() }, { id: 'next', planIds: ['the next one'] })
  go()
  await assert.rejects(first, isStopped)
  assert.deepEqual([connection[KEY].id, connection[KEY].left, given], ['next', undefined, ['its own']])
})

test('what is still under way for a stopped ask nobody waits for any more is not counted when it ends well', async (t) => {
  const { asks, used } = await setup(t), id = name()
  let go, over
  const work = new Promise((resolve) => { over = resolve })
  const first = asks.stoppable({ userId: 'owner', ask: id }, () => untilStopped(() => runAIAction({ feature: 'workshop', allOrNothing: true }, async () => {
    await new Promise((resolve) => { go = resolve })
    await chargeProviderCall({ ref: `late-${n += 1}`, provider: 'p', model: 'm', usage: { inputTokens: 1, outputTokens: 1 }, costMicros: 20_000 })
    return { id: 'whole' }
  }).finally(over)))
  first.catch(() => {})
  await until(() => go, 'it is under way')
  await asks.leave('owner', id)
  await within(300, assert.rejects(first, isStopped), 'the stopped one')
  go()
  await work
  await pause(50)
  assert.deepEqual(used(), [0, 0, 0, 0])
})

test('the talk on a new slate: after Stop the next words are answered at once, and the stopped ones keep no plan and put no board there', async (t) => {
  const { asks, used } = await setup(t), saved = [], boards = [], sent = []
  let locked = false, go
  const plan = { toolCall: { name: 'propose_plan', arguments: { title: 'Q3', blurb: 'Our plan.', icon: 'plan', summary: 'A presentation about Q3.', next: 'Change it?', boards: [{ kind: 'slate', name: 'Q3', brief: 'Draw a slate to present about our Q3 plan, with a title and five sections.', why: 'You asked for it.' }] } } }
  const interview = createStartInterview({
    loadUser: async (userId) => ({ _id: userId }), profile: { getSettings: async () => ({}), forPrompt: async () => '' }, connectedTools: async () => [], surfaceOff: async () => null, modelMissing: async () => false, allowed: async () => {},
    lock: async () => { if (locked) return null; const mine = {}; locked = mine; return async () => { if (locked === mine) locked = false } },
    run: (_user, work) => runAIAction({ feature: 'start.interview', allOrNothing: true }, work), text: promptText, tiles: {},
    request: async (opts) => {
      sent.push(opts)
      if (sent.length === 1) await new Promise((resolve) => { go = resolve })
      await chargeProviderCall({ ref: `talk-${n += 1}`, provider: 'p', model: 'm', usage: { inputTokens: 1, outputTokens: 1 }, costMicros: 20_000 })
      // (a call that is ended: what would otherwise put the board they asked for on the slate)
      return sent.length === 1 ? { abort: true, failure: 'infra' } : plan
    },
    talk: { canWrite: async () => true, savePlan: async (_user, _slate, kept) => { saved.push(kept) }, emptyBoard: async () => { boards.push(1); return true } },
  })
  // (server/start/meteor.js)
  const turn = (message, ask) => oneAtATime('start turn stop', () => asks.stoppable({ userId: 'owner', ask }, () => untilStopped(() => interview.turn({ userId: 'owner' }, { ask, shareId: 'talk1', history: [], message }))))
  const id = name(), words = 'Make a presentation about our Q3 plan, and a board with the columns To do, Doing and Done'
  const first = turn(words, id)
  first.catch(() => {})
  await until(() => go, 'the agent thinks')
  await asks.leave('owner', id)
  const next = await within(1000, turn(words, name()), 'the next words')
  assert.ok(next.plan)
  await within(500, assert.rejects(first, isStopped), 'the stopped one')
  const once = used()
  go()
  await pause(100)
  assert.deepEqual([saved.length, boards.length, used()], [1, 0, once])
  const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
  assert.match(read('server/start/meteor.js'), /oneAtATime\(`start turn [^]{0,80}stoppable\(\{ userId: this\.userId, ask: input\?\.ask \}, \(\) => untilStopped\(\(\) => answerTurn\(this, input\)\)\)\)/)
  for (const path of ['useStartTalk.js', 'StartInterview.jsx']) {
    const page = read(`imports/ui/components/start/${path}`)
    assert.match(page, /askNamed\((?:shareId|'start'), \(ask\) => Meteor\.callAsync\(M\.interview\.turn, \{ ask,/, path)
    assert.match(page, /const stop = [^]{0,80}turnNo\.current \+= 1\s+leaveAsks\((?:shareId|'start')\)/, path)
  }
})

test('a place that cannot be given back just as its ask is stopped breaks nothing: no error is left to nobody, and the others are given back', async () => {
  const { endsWhenStopped, whenStopped } = await import('../web/app/server/common/stopped-ask.mjs')
  const lost = [], hear = (error) => lost.push(error.message), given = []
  process.on('unhandledRejection', hear)
  try {
    let stop = null
    const ask = endsWhenStopped({ watch: (one) => { stop = one; return () => {} }, stopped: () => new Error('stopped') }, async () => {
      whenStopped(() => Promise.reject(new Error('away')))
      whenStopped(() => { throw new Error('away at once') })
      whenStopped(() => { given.push('the last') })
      stop()
      await new Promise((resolve) => { setTimeout(resolve, 20) })
      throw new Error('any')
    })
    await assert.rejects(ask, { message: 'stopped' })
    assert.deepEqual([lost, given], [[], ['the last']])
  } finally { process.off('unhandledRejection', hear) }
})
