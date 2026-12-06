// A recipe whose person is out of agent credits (owner, 2026-12-05; enterprise/server/recipes/credits-pause.mjs):
// the first run the meter refuses for credits pauses it (no retry on every push), with one notification and words
// that say what to do, in the app and for agents alike; it resumes on its own once credits are back, or on Resume.
// Run with: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-credits-pause.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as testGraph from './fixtures/recipes/test-graph.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'
import { nextDueFor } from '../enterprise/server/recipes/queue.mjs'
import { CREDITS_WORDS, OUT_OF_CREDITS_CODES, createCreditsResume, isOutOfCredits } from '../enterprise/server/recipes/credits-pause.mjs'
import { PAUSE_REASON_WORDS } from '../enterprise/common/recipes/words.mjs'
import { PAUSE_MAIL_WORDS, pauseMail } from '../enterprise/server/recipes/pause-mail.mjs'
import { PAUSED_WORDS, creditsPaused, instanceChip } from '../enterprise/client/recipes/recipesModel.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const recipe = { manifest: testGraph.manifest, run: testGraph.run }
// the meter's refusal, as runAIAction throws it (a Meteor.Error: error is its code)
const refusal = (code = 'ai-month') => Object.assign(new Error(`You have used this month's Pro credits for the agent. [${code}]`), { error: code, reason: 'You have used this month\'s Pro credits for the agent.', errorType: 'Meteor.Error' })

function setup({ refuse = () => null } = {}) {
  const meter = { refused: 0, refuse }
  const withAI = async (_instance, fn) => {
    const code = meter.refuse()
    if (code) { meter.refused += 1; throw refusal(code) }
    return fn(null)
  }
  const graph = { nodes: [{ key: 'web', text: 'web' }, { key: 'api', text: 'api' }], edges: [{ from: 'web', to: 'api' }], sha: 'abc1234' }
  const w = createRecipeWorld({ recipes: [recipe], vendors: { github: { tree: async () => graph } }, withAI })
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Platform' })
  return { w, drive, ana: w.person('ana'), meter }
}

async function turnedOn(w, drive, ana) {
  const { recipe: made } = await w.service.create(ana, drive, { recipeId: 'test-graph', config: { repo: 'acme/api' } })
  await w.service.activate(ana, made.instanceId)
  return made.instanceId
}

test('the meter\'s credit refusals are told apart from other failures', () => {
  for (const code of ['ai-month', 'ai-today', 'pro', 'pro-past-due', 'balance', 'staff-cap']) assert.equal(isOutOfCredits(refusal(code)), true, code)
  assert.ok(OUT_OF_CREDITS_CODES.includes('ai-paused'))
  assert.equal(isOutOfCredits(Object.assign(new Error('x'), { code: 'ai-month' })), false, 'only the meter\'s own refusal (error.error)')
  assert.equal(isOutOfCredits(Object.assign(new Error('x'), { error: 'guest' })), false)
  assert.equal(isOutOfCredits(Object.assign(new Error('boom'), { status: 500 })), false)
  assert.equal(isOutOfCredits(null), false)
})

test('the first out-of-credits run pauses the recipe, with one notification and no email', async () => {
  const { w, drive, ana } = setup({ refuse: () => 'ai-month' })
  const id = await turnedOn(w, drive, ana)
  const [first] = await w.drain()
  assert.equal(first.state, 'failed')
  assert.equal(first.run.error.code, 'ai-month')
  assert.equal(first.run.state, 'failed', 'not queued again for a retry')
  const instance = await w.store.instances.findOne({ _id: id })
  assert.equal(instance.state, 'paused')
  assert.equal(instance.pausedReason, 'credits')
  assert.equal(instance.nextDueAt, null)
  const notices = w.notices.filter((n) => n.code === 'recipe_credits')
  assert.equal(notices.length, 1)
  assert.equal(notices[0].to, 'ana')
  assert.equal(notices[0].text, CREDITS_WORDS.notice(instance.name))
  assert.match(notices[0].text, /out of agent credits\. Add your own key or top up/)
  // the runner tells the pause mailer once; it has no words for credits, so no email goes out (pause-mail.mjs)
  assert.deepEqual(w.pauseMails.map(([, reason]) => reason), ['credits'])
  assert.equal(PAUSE_MAIL_WORDS.credits, undefined, 'no email: the pause mailer has no words for it')
  assert.equal(pauseMail({ instance, reason: 'credits', appOrigin: 'https://app.test' }), null)
  assert.ok(w.audits.some((a) => a.action === 'recipe.paused' && a.details.reason === 'credits'))
})

test('no flood: pushes after the pause queue nothing, run nothing and notify nothing', async () => {
  const { w, drive, ana, meter } = setup({ refuse: () => 'pro' })
  const id = await turnedOn(w, drive, ana)
  await w.drain()
  assert.equal(meter.refused, 1)
  for (let k = 0; k < 20; k += 1) {
    assert.equal(await w.queue.trigger(id, { event: 'github.push', shas: [`s${k}`] }, { debounceMs: 0 }), false, 'a paused recipe takes no push')
    w.advance(60_000)
    await w.scheduler.tick()
    await w.drain()
  }
  assert.equal(meter.refused, 1, 'the meter was asked once, not on every push')
  assert.equal((await w.store.runs.find({ instanceId: id }).toArray()).length, 1)
  assert.equal(w.notices.filter((n) => n.code === 'recipe_credits').length, 1)
  // a second stop for the same reason (two runs at once) notifies nobody again
  await w.runner.stopInstance(await w.store.instances.findOne({ _id: id }), 'paused', 'credits')
  assert.equal(w.notices.filter((n) => n.code === 'recipe_credits').length, 1)
})

test('a refusal that is not about credits is a failure like any other: 3 in a row pause it (unchanged)', async () => {
  const { w, drive, ana } = setup({ refuse: () => 'guest' })
  const id = await turnedOn(w, drive, ana)
  await w.drain()
  const after = await w.store.instances.findOne({ _id: id })
  assert.equal(after.state, 'active')
  assert.equal(after.failures, 1)
  assert.equal(w.notices.filter((n) => n.code === 'recipe_credits').length, 0)
})

test('the recipe says why it paused and what to do: card, recipes.get (exec, MCP) and status slate', async () => {
  const { w, drive, ana } = setup({ refuse: () => 'ai-month' })
  const id = await turnedOn(w, drive, ana)
  await w.drain()
  const { recipe: shown } = await w.service.get(ana, id)
  assert.equal(shown.state, 'paused')
  assert.equal(shown.pausedReason, 'credits')
  assert.equal(shown.stateText, 'Paused: out of agent credits. Add your own key or top up.')
  assert.equal(PAUSE_REASON_WORDS.credits, CREDITS_WORDS.paused)
  const instance = await w.store.instances.findOne({ _id: id })
  assert.equal(creditsPaused(instance), true)
  assert.equal(instanceChip(instance), PAUSED_WORDS.credits)
  assert.match(PAUSED_WORDS.credits.help, /Add your own key or top up/)
  const card = read('enterprise/client/recipes/ProjectRecipes.jsx')
  assert.match(card, /creditsPaused\(instance\) && mine && <Button[^>]*to=\{CREDITS_ACTION\.to\}/)
  // the person's own notification (the bell) links to the recipe; meteor.js, once per pause
  assert.match(read('enterprise/server/recipes/meteor.js'), /message\.code === `recipe_\$\{CREDITS_REASON\}`/)
})

test('Resume by the person starts it again; out of credits still, the next run pauses it again', async () => {
  let refuse = 'ai-month'
  const { w, drive, ana } = setup({ refuse: () => refuse })
  const id = await turnedOn(w, drive, ana)
  await w.drain()
  await w.service.resume(ana, id)
  assert.equal((await w.store.instances.findOne({ _id: id })).state, 'active')
  await w.service.runNow(ana, id)
  await w.drain()
  assert.equal((await w.store.instances.findOne({ _id: id })).pausedReason, 'credits')
  refuse = null
  await w.service.resume(ana, id)
  await w.service.runNow(ana, id)
  const [ran] = await w.drain()
  assert.equal(ran.state, 'done')
  assert.equal((await w.store.instances.findOne({ _id: id })).state, 'active')
})

test('it resumes on its own once credits are back (next month, top-up, own key); never another pause', async () => {
  const { w, drive, ana } = setup({ refuse: () => 'ai-month' })
  const id = await turnedOn(w, drive, ana)
  await w.drain()
  // a person's own pause is theirs to keep: the sweep leaves it
  const { recipe: other } = await w.service.create(ana, drive, { recipeId: 'test-graph', config: { repo: 'acme/web' } })
  await w.service.activate(ana, other.instanceId)
  await w.service.pause(ana, other.instanceId)
  let creditsBack = false
  const asked = []
  const emitted = []
  const resume = createCreditsResume({
    store: w.store, clock: w.clock, nextDueFor, audit: async (entry) => { w.audits.push(entry) }, emit: async (e) => { emitted.push(e) },
    canRun: async (instance) => { asked.push(instance._id); return creditsBack },
  })
  assert.equal(await resume.sweep(), 0)
  assert.equal((await w.store.instances.findOne({ _id: id })).state, 'paused')
  assert.deepEqual(asked, [id], 'only recipes paused for credits are checked')
  creditsBack = true
  assert.equal(await resume.sweep(), 1)
  const back = await w.store.instances.findOne({ _id: id })
  assert.equal(back.state, 'active')
  assert.equal(back.pausedReason, null)
  assert.equal(back.failures, 0)
  assert.ok(back.nextDueAt, 'its schedule picks up from now')
  assert.ok(w.audits.some((a) => a.action === 'recipe.resumed' && a.details.reason === 'credits'))
  assert.equal(emitted[0].type, 'recipe.resumed')
  assert.equal((await w.store.instances.findOne({ _id: other.instanceId })).pausedReason, 'person')
  assert.equal(await resume.sweep(), 0, 'nothing left to resume')
})
