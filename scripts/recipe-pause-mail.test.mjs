// When a recipe pauses itself (3 failed runs in a row, its daily run limit, its owner losing access,
// ...), the person it runs for gets one plain email saying why and how to start it again
// (enterprise/server/recipes/pause-mail.mjs, the app's branded recipePaused email). A pause a person
// or an admin made sends none.
// Run with: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-pause-mail.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as testGraph from './fixtures/recipes/test-graph.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'
import { PAUSE_MAIL_WORDS, createPauseMailer, pauseMail } from '../enterprise/server/recipes/pause-mail.mjs'
import { RECIPE_LIMITS, createRecipeQueue } from '../enterprise/server/recipes/queue.mjs'
import { usableIntegrationQuery } from '../enterprise/server/recipes/connected.mjs'

const instance = { _id: 'i1', name: 'Living architecture', projectId: 'p1', ownerId: 'ana', recipeId: 'github-architecture' }
const ana = { email: 'ana@example.test', firstName: 'Ana' }

function mailer({ owner = ana, mail = true } = {}) {
  const sent = []
  const tell = createPauseMailer({
    sendEmail: mail ? async (m) => { sent.push(m) } : null,
    loadOwner: async (id) => (id === 'ana' ? owner : null),
    projectName: async (id) => (id === 'p1' ? 'Platform' : ''),
    appOrigin: () => 'https://app.slatebox.test/',
    log: { error: () => {} },
  })
  return { tell, sent }
}

test('the email says why it paused and how to start it again, with a button to the project\'s Recipes tab', async () => {
  const { tell, sent } = mailer()
  assert.equal(await tell(instance, 'failures', { integration: 'github' }), true)
  const [m] = sent
  assert.equal(m.to, 'ana@example.test')
  assert.equal(m.subject, 'Your recipe "Living architecture" paused')
  assert.match(m.text, /^Hi Ana,\n/)
  assert.match(m.text, /Living architecture, in the project Platform, paused itself\. Its last 3 runs failed in a row\./)
  assert.match(m.text, /Fix that \(often a setting, or its access to GitHub\), then choose Resume\./)
  assert.match(m.text, /https:\/\/app\.slatebox\.test\/projects\/p1\?tab=recipes/)
  assert.ok(m.html.includes('href="https://app.slatebox.test/projects/p1?tab=recipes" class="sb-button-link"'))
  assert.match(m.text, /You got this email because a recipe in a Slatebox project runs for you\./)
})

test('each reason a recipe pauses itself has its own plain why and resume, in plain words', () => {
  for (const reason of ['failures', 'budget', 'access', 'sign_in', 'grant_revoked', 'uninstalled', 'permissions_changed', 'unknown_recipe']) {
    const mail = pauseMail({ instance, reason, integration: 'slack', limit: 96, appOrigin: 'https://app.test' })
    assert.ok(mail, reason)
    for (const body of [mail.text, mail.html]) {
      assert.doesNotMatch(body, /\{[a-z]+\}|undefined|null/, reason)
      assert.doesNotMatch(body, /\bAI\b|\bcolour|behaviour|organis/i, reason)
    }
  }
  assert.match(pauseMail({ instance, reason: 'budget', limit: 96 }).text, /It reached its limit of 96 runs a day\.\s+It starts again on its own tomorrow/)
  assert.match(pauseMail({ instance, reason: 'access' }).text, /A manager of the project can take it over/)
  assert.match(pauseMail({ instance, reason: 'sign_in', integration: 'google' }).text, /Google Drive needs you to sign in again\./)
  // a pause a person or an admin made is not one the recipe made itself
  assert.equal(pauseMail({ instance, reason: 'admin' }), null)
  assert.equal(pauseMail({ instance, reason: 'person' }), null)
  assert.equal(PAUSE_MAIL_WORDS.admin, undefined)
})

test('no mail server, no address, a guest or an admin pause: no email, and the pause never fails for it', async () => {
  for (const [label, made, reason] of [
    ['no mail server', mailer({ mail: false }), 'failures'],
    ['no address', mailer({ owner: { firstName: 'Ana' } }), 'failures'],
    ['a guest', mailer({ owner: { email: 'g@example.test', isAnonymous: true } }), 'failures'],
    ['an admin pause', mailer(), 'admin'],
  ]) {
    assert.equal(await made.tell(instance, reason), false, label)
    assert.equal(made.sent.length, 0, label)
  }
  const broken = createPauseMailer({ sendEmail: async () => { throw new Error('smtp down') }, loadOwner: async () => ana, log: { error: () => {} } })
  assert.equal(await broken(instance, 'failures'), false)
})

test('the runtime emails the owner on the pauses the recipe makes itself: access lost, and 3 failed runs', async () => {
  let failing = false
  const w = createRecipeWorld({
    recipes: [{ manifest: testGraph.manifest, run: testGraph.run }],
    vendors: { github: { tree: async () => { if (failing) throw Object.assign(new Error('bad config'), { name: 'ConfigInvalid', code: 'config' }); return { nodes: [{ key: 'a', text: 'a' }], edges: [], sha: 'abc' } } } },
  })
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Platform' })
  w.projects.share(drive, 'ben', 'manager')
  const ben = w.person('ben')
  const { recipe: made } = await w.service.create(ben, drive, { recipeId: 'test-graph', config: { repo: 'acme/api' } })
  await w.service.activate(ben, made.instanceId)
  w.projects.unshare(drive, 'ben')
  await w.drain()
  assert.deepEqual(w.pauseMails.map(([id, reason]) => [id, reason]), [[made.instanceId, 'access']])

  const ana = w.person('ana')
  const { recipe: mine } = await w.service.create(ana, drive, { recipeId: 'test-graph', config: { repo: 'acme/api' } })
  await w.service.activate(ana, mine.instanceId)
  await w.drain()
  failing = true
  for (let k = 0; k < 3; k += 1) {
    const now = await w.store.instances.findOne({ _id: mine.instanceId })
    if (now.state !== 'active') break
    await w.queue.enqueue(now, { kind: 'manual' })
    await w.drain()
  }
  assert.equal((await w.store.instances.findOne({ _id: mine.instanceId })).pausedReason, 'failures')
  assert.deepEqual(w.pauseMails.filter(([id]) => id === mine.instanceId).map(([, reason, extra]) => [reason, extra.integration]), [['failures', 'github']])

  // a person's pause, and an admin's pause of every recipe, send none
  const before = w.pauseMails.length
  await w.service.resume(ana, mine.instanceId)
  await w.service.pause(ana, mine.instanceId)
  await w.runner.stopInstance(await w.store.instances.findOne({ _id: mine.instanceId }), 'paused', 'admin')
  assert.equal(w.pauseMails.length, before)
})

test('the first run over the daily limit tells the owner, once a day', async () => {
  const w = createRecipeWorld({ recipes: [] })
  await w.store.instances.insertOne({ ...instance, state: 'active', triggers: [], rev: 0, failures: 0 })
  const told = []
  const q = createRecipeQueue({ store: w.store, clock: w.clock, worker: 'x', limits: { ...RECIPE_LIMITS, runsPerDayPerInstance: 2 }, onOverLimit: async (i, extra) => { told.push([i._id, extra.limit]) } })
  const row = await w.store.instances.findOne({ _id: 'i1' })
  for (let k = 0; k < 5; k += 1) await q.enqueue(row, { kind: 'manual' })
  assert.deepEqual(told, [['i1', 2]])
  // the next day it may tell again
  w.advance(86400000 + 1)
  for (let k = 0; k < 3; k += 1) await q.enqueue(row, { kind: 'manual' })
  assert.deepEqual(told, [['i1', 2], ['i1', 2]])
})

test('wiring: the real mail sender, only with a mail server; the queue and runner hand pauses to it', () => {
  const meteor = readFileSync(new URL('../enterprise/server/recipes/meteor.js', import.meta.url), 'utf8')
  assert.match(meteor, /sendEmail: \(mail\) => \(mailAvailable\(\) \? Email\.sendAsync\(/)
  assert.match(meteor, /createRecipeQueue\(\{ store, clock, worker, onOverLimit: \(instance, \{ limit \}\) => tellOwner\(instance, 'budget'/)
  assert.match(meteor, /onPaused: tellOwner,/)
  const templates = readFileSync(new URL('../web/app/server/email/templates.mjs', import.meta.url), 'utf8')
  assert.match(templates, /export function recipePaused\(/)
})

test('runs over the limit at the same moment send one email, and the limit\'s own skips do not keep it over', async () => {
  const w = createRecipeWorld({ recipes: [] })
  await w.store.instances.insertOne({ ...instance, state: 'active', triggers: [], rev: 0, failures: 0 })
  const told = []
  const q = createRecipeQueue({ store: w.store, clock: w.clock, worker: 'x', limits: { ...RECIPE_LIMITS, runsPerDayPerInstance: 2 }, onOverLimit: async (i) => { told.push(i._id) } })
  const row = await w.store.instances.findOne({ _id: 'i1' })
  await q.enqueue(row, { kind: 'manual' })
  await q.enqueue(row, { kind: 'manual' })
  // a burst of webhooks, all turned away together
  const burst = await Promise.all([1, 2, 3, 4].map(() => q.enqueue(row, { kind: 'manual' })))
  assert.ok(burst.every((r) => r.skippedReason === 'budget'))
  assert.deepEqual(told, ['i1'], 'one email for the burst')
  // runs keep being asked for, more often than the limit: once its own runs are a day old it runs
  // again ("It starts again on its own tomorrow"), however many the limit turned away meanwhile
  w.advance(12 * 3600000)
  const later = await Promise.all([1, 2, 3, 4].map(() => q.enqueue(row, { kind: 'manual' })))
  assert.ok(later.every((r) => r.skippedReason === 'budget'))
  w.advance(12 * 3600000 + 1)
  const next = await q.enqueue(row, { kind: 'manual' })
  assert.equal(next.state, 'queued', 'it runs again')
  assert.equal(next.skippedReason, null)
})

test('a stop it is already in sends no second email (two runs that both find the sign-in gone)', async () => {
  const w = createRecipeWorld({ recipes: [{ manifest: testGraph.manifest, run: testGraph.run }] })
  await w.store.instances.insertOne({ ...instance, recipeId: 'test-graph', state: 'active', triggers: [], rev: 0, failures: 0 })
  const row = await w.store.instances.findOne({ _id: 'i1' })
  await Promise.all([w.runner.stopInstance(row, 'needs_sign_in', 'sign_in'), w.runner.stopInstance(row, 'needs_sign_in', 'sign_in')])
  await w.runner.stopInstance(row, 'needs_sign_in', 'sign_in')
  assert.deepEqual(w.pauseMails.map(([id, reason]) => [id, reason]), [['i1', 'sign_in']])
  // a different reason is news
  await w.runner.stopInstance(row, 'blocked_access', 'access')
  assert.deepEqual(w.pauseMails.map(([, reason]) => reason), ['sign_in', 'access'])
})

test('an integration that needs signing in again is not connected: Resume waits for the new sign-in', () => {
  const rows = [
    { ownerId: 'ana', address: 'slack:T1', status: 'needs_sign_in' },
    { ownerId: 'ana', address: 'google:drive', status: 'paused' },
    { ownerId: 'ben', address: 'slack:T1', status: 'active' },
    { ownerId: 'ben', address: 'google:drive' },
  ]
  const connected = (userId, integration) => {
    const q = usableIntegrationQuery(userId, integration)
    return rows.some((r) => r.ownerId === q.ownerId && new RegExp(q.address.$regex).test(r.address) && !q.status.$nin.includes(r.status))
  }
  assert.equal(connected('ana', 'slack'), false, 'needs sign-in')
  assert.equal(connected('ana', 'google'), false, 'paused')
  assert.equal(connected('ben', 'slack'), true)
  assert.equal(connected('ben', 'google'), true, 'a row with no status yet is connected')
  const meteor = readFileSync(new URL('../enterprise/server/recipes/meteor.js', import.meta.url), 'utf8')
  assert.match(meteor, /db\.collection\('integrations'\)\.findOne\(usableIntegrationQuery\(userId, integration\)/)
})
