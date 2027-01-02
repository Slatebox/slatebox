// Sync to GitHub and the clouds: a yes to a public repository covers the clouds connected when it was given. One
// connected later is asked about before anything of that recipe is written again; a private repository is not asked,
// and is once it is public. The real infrastructure recipe and the real keeper, over a GitHub in memory.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-repo-sync-clouds.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { publicConfirmWords } from '../enterprise/client/recipes/recipesModel.mjs'
import { BOTH, DO, REPO, world } from './fakes/repo-sync-clouds-world.mjs'

const asks = (e) => e.status === 409 && e.code === 'confirm_public'

test('a yes, then a cloud connected: nothing of that recipe goes to the public repository until the new yes', async () => {
  const t = await world()
  await assert.rejects(() => t.sync(), asks)
  await t.sync({ confirmPublic: true })
  await t.w.drain()
  assert.match(t.sent(), /overview\.mmd/, 'the first yes: its slates are there')
  assert.doesNotMatch(t.sent(), /old-jumpbox/)
  const before = t.sent()
  await t.connect(DO)
  // said at once, before the recipe itself has drawn the cloud
  t.w.advance(10 * 60 * 1000)
  await t.w.scheduler.tick()
  await t.w.drain()
  assert.equal((await t.status()).state, 'held')
  await t.runAll()
  await t.runAll()
  assert.equal(t.sent(), before, 'nothing was written')
  const { slateMap } = await t.row()
  assert.match(JSON.stringify(Object.values(slateMap).map((s) => t.w.projects.slates.get(s))), /old-jumpbox/, 'its slates do hold what runs there')
  const held = await t.status()
  assert.equal(held.state, 'held')
  assert.equal(held.last.error.code, 'confirm_public')
  assert.match(held.last.error.words, /cloud/)
  // saved again without the tick: asked, and the check of the settings shows the box
  await assert.rejects(() => t.sync(), asks)
  assert.ok((await t.w.service.checkRepoSync(t.ana, { repo: REPO, instanceId: t.id })).publicWarning)
  assert.equal(t.sent(), before)
  // the new yes
  await t.sync({ confirmPublic: true })
  await t.runAll()
  assert.match(t.sent(), /old-jumpbox/)
  // and it stands: saved again, no question
  await t.sync()
})

test('one more cloud after a yes that covered the first asks again; the same clouds do not', async () => {
  const t = await world({ live: DO })
  await t.sync({ confirmPublic: true })
  await t.runAll()
  assert.match(t.sent(), /old-jumpbox/)
  await t.connect([{ provider: 'digitalocean', regions: ['nyc1'] }])
  await t.sync()
  await t.connect(BOTH)
  await t.runAll()
  assert.doesNotMatch(t.sent(), /spare-gateway/)
  await assert.rejects(() => t.sync(), asks)
  await t.sync({ confirmPublic: true })
  await t.runAll()
  assert.match(t.sent(), /spare-gateway/)
})

test('a cloud taken off again: what its runs drew is still on the slates, so it is asked all the same', async () => {
  const t = await world()
  await t.sync({ confirmPublic: true })
  await t.w.drain()
  await t.connect(DO)
  await t.w.service.runNow(t.ana, t.id)
  await t.connect([])
  await assert.rejects(() => t.sync(), asks)
  assert.doesNotMatch(t.sent(), /old-jumpbox/)
})

test('a private repository is not asked; made public later, it is', async () => {
  const t = await world({ isPrivate: true })
  await t.sync()
  await t.connect(DO)
  await t.sync()
  await t.runAll()
  assert.match(t.sent(), /old-jumpbox/, 'a private repository holds them, as the team does')
  const before = t.sent()
  t.repo.private = false
  t.github.commit(REPO, { changes: { 'infra/more.tf': 'resource "digitalocean_droplet" "two" {\n  name = "two-web"\n  region = "nyc3"\n}\n' } })
  await t.runAll()
  assert.equal(t.sent(), before, 'public now: held')
  await assert.rejects(() => t.sync(), asks)
})

test('public, then private, then public: a cloud connected in between is asked about', async () => {
  const t = await world()
  await t.sync({ confirmPublic: true })
  await t.w.drain()
  t.repo.private = true
  await t.connect(DO)
  await t.sync()
  t.repo.private = false
  const before = t.sent()
  await t.runAll()
  assert.equal(t.sent(), before)
  await assert.rejects(() => t.sync(), asks)
})

test('every slate public already: a cloud is asked about all the same', async () => {
  const t = await world()
  for (const id of Object.values((await t.row()).slateMap)) t.w.projects.slates.get(id).slateVisibility = 'public'
  await t.connect(DO)
  await assert.rejects(() => t.sync(), (e) => asks(e) && /what runs in your cloud/.test(e.message) && !/only your team/.test(e.message))
  // a cloud connected while sync is on: held too
  const on = await world()
  const publish = async () => { for (const id of Object.values((await on.row()).slateMap)) on.w.projects.slates.get(id).slateVisibility = 'public' }
  await publish()
  await on.sync()
  await on.w.drain()
  assert.match(on.sent(), /overview\.mmd/)
  const before = on.sent()
  await on.connect(DO)
  await on.w.service.runNow(on.ana, on.id)
  await publish()
  await on.w.drain()
  await publish()
  await on.runAll()
  assert.equal(on.sent(), before)
})

test('the keeper goes by the recipe as it is, not by its own copy of the yes', async () => {
  const t = await world()
  await t.sync({ confirmPublic: true })
  await t.w.drain()
  const before = t.sent()
  await t.connect(DO)
  await t.w.service.runNow(t.ana, t.id)
  await t.w.drain()
  // the copy says yes still (a refresh that failed): the run reads the recipe itself
  const keeper = await t.keeper()
  await t.w.store.instances.updateOne({ _id: keeper._id }, { $set: { config: { ...keeper.config, sources: keeper.config.sources.map(({ clouds: _clouds, ...s }) => ({ ...s, confirmedPublic: true })) } } })
  await t.w.service.saveNow(t.ana, t.id)
  await t.w.drain()
  assert.equal(t.sent(), before)
  assert.equal((await t.status()).state, 'held', 'it waits for a yes; it did not fail')
  assert.equal((await t.keeper()).failures, 0)
})

test('a cloud connected while a sync runs: that sync writes nothing to a public repository; in a private one it goes on', async () => {
  for (const isPrivate of [false, true]) {
    const t = await world({ isPrivate })
    await t.sync({ confirmPublic: true })
    let ran = 0
    t.meanwhile(async () => { ran += 1; await t.connect(DO) })
    await t.w.drain()
    assert.equal(ran, 1)
    if (isPrivate) assert.match(t.sent(), /overview\.mmd/)
    else assert.equal(t.sent(), '[]')
  }
})

test('an agent\'s yes is for the clouds it was asked about', async () => {
  const t = await world()
  const agent = { kind: 'agent', userId: 'ana', tokenId: 't_ana', tokenName: 'Claude', scopes: ['recipes:read', 'recipes:write', 'recipes:grant'] }
  let confirmationId
  await assert.rejects(() => t.sync({}, agent), (e) => { confirmationId = e.details.confirmationId; return asks(e) && Boolean(confirmationId) })
  await t.connect(DO)
  await assert.rejects(() => t.sync({ confirmPublic: true, confirmationId }, agent), asks)
  assert.equal(t.sent(), '[]')
})

test('the words, when no slate is the team\'s own', () => {
  assert.equal(publicConfirmWords('acme/ops', 0, 'github-infrastructure', { onlyClouds: true }), 'acme/ops is public. Anyone on the internet will be able to read what this recipe keeps there. With a cloud connected, the Runtime map and Drift are among them: what runs in your cloud.')
})
