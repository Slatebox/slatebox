// Sync to GitHub: one gate stands before everything the GitHub App sends (vendors/github/perform.mjs), whoever asked for
// it: a sync, an approved card, a slate mapped by hand (Diagrams as code), an agent, a try again. It reads the repository
// and each yes at that moment (enterprise/server/recipes/public-gate.mjs). The real recipes over a GitHub in memory.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-repo-sync-gate.test.mjs
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { performWrite } from '../enterprise/server/recipes/vendors/github/perform.mjs'
import { createCloudsVendor } from '../enterprise/server/recipes/vendors/clouds/index.mjs'
import { createRegistryClouds } from '../enterprise/server/recipes/vendors/clouds/registry-clouds.mjs'
import { testMaster } from './connect-test-kit.mjs'
import { createVault } from '../enterprise/server/credentials.mjs'
import { infraProvider } from '../enterprise/common/recipes/infra-providers.mjs'
import { cardSaid, createPublicGate } from '../enterprise/server/recipes/public-gate.mjs'
import { auditEntry } from '../enterprise/server/recipes/index.mjs'
import { noteId } from '../enterprise/server/recipes/reconcile.mjs'
import { buildEntry } from '../web/app/server/audit/events.mjs'
import { specBranch } from '../web/app/imports/api/common/recipe-spec.mjs'
import { cloudOnSlate, idFor } from '../enterprise/recipes/_github-code/cloud-signs.mjs'
import { BOTH, DO, REPO, world } from './fakes/repo-sync-clouds-world.mjs'

const asks = (e) => e.status === 409 && e.code === 'confirm_public'
const changed = (e) => e.status === 409 && e.code === 'card_changed'
/** What the page sends with a ticked card: which one, and what it showed. */
const ticked = (card) => ({ confirmPublic: true, confirmCard: card.cardId, confirmSaid: card.why.said })
/** A yes as the page (or an agent) gives it: for the first card that asks for one now, unless the test says for what. */
const yesOf = (t, instanceId) => async (extra = {}, by = t.ana) => {
  const card = extra.confirmPublic && !('confirmCard' in extra) ? (await t.w.service.get(by, instanceId)).waiting.find((c) => c.why?.said) : null
  return t.w.service.setRepoSync(by, instanceId, { repoSync: {}, ...(card && ticked(card)), ...extra })
}
const KINDS = ['github.pull_request', 'github.commit']
const agentOf = (t) => ({ kind: 'agent', userId: t.ana.userId, tokenId: 't_ana', tokenName: 'Claude', scopes: ['recipes:read', 'recipes:write', 'recipes:run', 'recipes:grant'] })
const waiting = async (t) => (await t.w.store.cards.find({ state: 'waiting' }).toArray()).filter((c) => KINDS.includes(c.kind))
/** Its standing permission taken away without its sync: every change of the keeper waits on a card. */
const noPermission = async (t) => { await t.w.store.grants.updateMany({ instanceId: (await t.keeper())._id }, { $set: { revokedAt: new Date(0) } }) }
const setAll = async (t, visibility) => { for (const id of Object.values((await t.row()).slateMap)) t.w.projects.slates.get(id).slateVisibility = visibility }

/** A change of the keeper waiting on a card, made while the repository was private. */
async function parked({ live = DO, before = async () => {} } = {}) {
  const t = await world({ isPrivate: true, live })
  await before(t)
  await t.sync()
  await noPermission(t)
  await t.w.drain()
  const [card] = await waiting(t)
  assert.ok(card, 'a card waits')
  assert.equal(t.sent(), '[]')
  return { t, card }
}
const staysAndSays = async (t, card, words = /public/) => {
  assert.equal(t.sent(), '[]', 'nothing was sent')
  const now = await t.w.store.cards.findOne({ _id: card._id })
  assert.equal(now.state, 'waiting', 'the card stays')
  const { waiting: shown } = await t.w.service.get(t.ana, card.instanceId)
  assert.match(shown.find((c) => c.cardId === card._id).why.words, words)
}

for (const who of ['person', 'agent']) {
  test(`a change parked while the repository was private, approved by the ${who} once it is public: it stays and says why, and goes after the yes`, async () => {
    const { t, card } = await parked()
    assert.match(JSON.stringify(card), /old-jumpbox/)
    t.repo.private = false
    const by = who === 'agent' ? agentOf(t) : t.ana
    await assert.rejects(() => t.w.service.decideWrite(by, card._id, 'approve'), (e) => asks(e) && /Sync to GitHub/.test(e.message))
    await staysAndSays(t, card)
    // again and again, and with a run in between
    await assert.rejects(() => t.w.service.decideWrite(by, card._id, 'approve'), asks)
    t.w.advance(10 * 60 * 1000)
    await t.runAll()
    await assert.rejects(() => t.w.service.decideWrite(by, card._id, 'approve'), asks)
    await staysAndSays(t, card)
    await t.sync({ confirmPublic: true })
    await noPermission(t)
    await t.w.drain()
    assert.equal((await t.w.service.decideWrite(by, card._id, 'approve')).state, 'done')
    assert.match(t.sent(), /old-jumpbox/)
  })
}

test('a change declined stays declined at the next runs, in whatever order its files come, until one of them says something else', async () => {
  const { t, card } = await parked()
  await t.w.service.decideWrite(t.ana, card._id, 'decline')
  const firstLines = async () => (await t.w.store.cards.findOne({ _id: card._id })).body.files.map((f) => f.content.split('\n')[0]).filter((line) => line.startsWith('%% slatebox:'))
  assert.ok((await firstLines()).length)
  const again = async () => { t.w.advance(10 * 60 * 1000); await t.w.service.runNow(t.ana, card.instanceId); await t.w.drain() }
  await again()
  await again()
  assert.deepEqual(await waiting(t), [])
  // the same files in another order are the same change
  const { body } = await t.w.store.cards.findOne({ _id: card._id })
  await t.w.store.cards.updateOne({ _id: card._id }, { $set: { 'body.files': [...body.files].reverse() } })
  await again()
  assert.deepEqual(await waiting(t), [])
  // the same files to another branch is another change: it asks
  const held = await t.w.store.cards.findOne({ _id: card._id })
  await t.w.store.cards.updateOne({ _id: card._id }, { $set: { target: { ...held.target, branch: 'refs/heads/slatebox/elsewhere' } } })
  await again()
  assert.deepEqual((await waiting(t)).map((c) => c.target.branch), [held.target.branch])
  await t.w.service.decideWrite(t.ana, card._id, 'decline')
  await again()
  assert.deepEqual(await waiting(t), [])
  // what the slate shows is another: it asks
  const [shareId] = (await firstLines()).map((line) => line.match(/slatebox:(\S+)/)[1])
  const slate = [...t.w.projects.slates.values()].find((s) => s.shareId === shareId)
  t.w.slates.personEdit(slate._id, [{ kind: 'add_nodes', count: 1, ids: ['fraud'], shape: 'rectangle', text: 'Fraud check', x: 0, y: 900 }], 'ana')
  await again()
  assert.match(JSON.stringify((await waiting(t))[0]?.body.files), /Fraud check/)
  assert.equal(t.sent(), '[]')
})

test('a change that waits keeps every file nobody approved yet, whatever a later run finds new; the approval brings them all', async () => {
  const { t, card } = await parked()
  const now = async () => { const { body } = await t.w.store.cards.findOne({ _id: card._id }); return { body, paths: body.files.map((f) => f.path).sort() } }
  const all = (await now()).paths
  assert.ok(all.some((path) => path.endsWith('README.md')) && all.some((path) => path.endsWith('manifest.json')) && all.some((path) => path.endsWith('.mmd')))
  const again = async (run) => { t.w.advance(10 * 60 * 1000); await run(); await t.w.drain() }
  await again(() => t.runAll())
  assert.deepEqual((await now()).paths, all)
  await again(() => t.w.service.runNow(t.ana, card.instanceId))
  const { body, paths } = await now()
  assert.deepEqual(paths, all)
  // guarded, named and said as at first
  assert.deepEqual([[...body.onlyOursPaths].sort(), Object.keys(body.from).sort()], [all, all])
  for (const path of all) assert.ok(body.body.includes(`- \`${path}\``), path)
  assert.equal((await t.w.service.decideWrite(t.ana, card._id, 'approve')).state, 'done')
  const sent = t.sent()
  for (const path of all) assert.ok(sent.includes(path), path)
})

test('the same without a cloud: slates only the team can see, and one made team-only after the card', async () => {
  const { t, card } = await parked({ live: [] })
  t.repo.private = false
  await assert.rejects(() => t.w.service.decideWrite(t.ana, card._id, 'approve'), asks)
  await staysAndSays(t, card, /only your team/)
  const open = await parked({ live: [], before: (one) => setAll(one, 'public') })
  open.t.repo.private = false
  await setAll(open.t, 'private')
  await assert.rejects(() => open.t.w.service.decideWrite(open.t.ana, open.card._id, 'approve'), asks)
  await staysAndSays(open.t, open.card)
  await setAll(open.t, 'public')
  assert.equal((await open.t.w.service.decideWrite(open.t.ana, open.card._id, 'approve')).state, 'done')
})

test('a card that does not say what its files came from is held too', async () => {
  const { t, card } = await parked()
  const { from: _from, ...body } = card.body
  assert.ok(_from, 'the card says where its files came from')
  await t.w.store.cards.updateOne({ _id: card._id }, { $set: { body } })
  t.repo.private = false
  await assert.rejects(() => t.w.service.decideWrite(t.ana, card._id, 'approve'), asks)
  await staysAndSays(t, card)
})

test('a cloud connected after the card was made: asked before it goes', async () => {
  const t = await world()
  await t.sync({ confirmPublic: true })
  await noPermission(t)
  await t.w.drain()
  const [card] = await waiting(t)
  await t.connect(DO)
  await assert.rejects(() => t.w.service.decideWrite(t.ana, card._id, 'approve'), asks)
  await staysAndSays(t, card)
})

test('the repository made public while the change is on its way: the next call is not made', async () => {
  const t = await world({ isPrivate: true, live: DO })
  await t.sync()
  // the files are uploaded; the branch that would show them is not made
  t.meanwhile(async () => { t.repo.private = false }, (url, init) => init?.method === 'POST' && /\/git\/commits$/.test(`${url}`))
  await t.w.drain()
  assert.equal(t.repo.private, false)
  assert.equal(t.github.calls.filter((c) => c.method !== 'GET' && /\/git\/refs|\/pulls/.test(c.path)).length, 0)
  assert.equal((await t.status()).last.error.code, 'confirm_public')
})

// ---------- Diagrams as code: slates mapped by hand ----------
/** The Runtime map (or a copy of it) and a slate of the team's own, mapped by hand into the public repository. */
async function mapped({ isPrivate = false, live = [], copy = false, permission = true } = {}) {
  const t = await world({ isPrivate, more: 'acme/web', live })
  const map = (await t.row()).slateMap
  const runtime = map[Object.keys(map).find((k) => /runtime/.test(k))]
  let slateId = runtime
  if (copy) {
    ({ slateId } = await t.w.projects.api.createSlate('ana', t.drive, { name: 'Our copy' }))
    t.w.projects.slates.get(slateId).nodes = structuredClone(t.w.projects.slates.get(runtime).nodes)
  }
  const own = await t.w.projects.api.createSlate('ana', t.drive, { name: 'Release flow' })
  t.w.projects.slates.get(own.slateId).nodes = [{ options: { id: 'n1', text: 'Cut the release', xPos: 0, yPos: 0, width: 120, height: 60, vectorPath: 'rectangle' }, relationships: { associations: [] } }]
  const shareId = t.w.projects.slates.get(slateId).shareId
  const { recipe } = await t.w.service.create(t.ana, t.drive, { recipeId: 'github-mermaid-sync', config: { repo: REPO, folder: 'docs/', branch: 'slatebox/ours', maps: [{ shareId, file: 'docs/runtime.mmd' }, { shareId: own.shareId, file: 'docs/release.mmd' }] } })
  const keeperId = recipe.instanceId
  await t.w.service.activate(t.ana, keeperId)
  if (permission) await t.w.service.grant(t.ana, keeperId, { kind: 'github.pull_request', scope: { repos: [REPO], branchPrefix: 'slatebox/ours', paths: ['docs/**'] } })
  const run = async () => { t.w.advance(60 * 1000); await t.w.service.runNow(t.ana, keeperId); await t.w.drain() }
  /** The cloud connected, drawn, and on the slate (a copy: taken again). */
  const draw = async (next) => {
    await t.connect(next)
    t.w.advance(60 * 1000)
    await t.w.service.runNow(t.ana, t.id)
    await t.w.drain()
    for (const id of Object.values((await t.row()).slateMap)) t.w.slates.keepAll(id)
    if (copy) t.w.projects.slates.get(slateId).nodes = structuredClone(t.w.projects.slates.get(runtime).nodes)
    assert.match(JSON.stringify(t.w.projects.slates.get(slateId).nodes), /old-jumpbox/, 'the slate names what runs there')
  }
  const yes = yesOf(t, keeperId)
  return { ...t, keeperId, run, draw, yes }
}
const shown = async (t) => (await t.w.service.get(t.ana, t.keeperId)).waiting

for (const copy of [false, true]) {
  test(`a slate a cloud run drew, ${copy ? 'copied and ' : ''}mapped by hand into a public repository: it waits for a yes, the others go`, async () => {
    const t = await mapped({ copy })
    await t.run()
    assert.match(t.sent(), /runtime\.mmd/, 'without a cloud nothing is asked')
    assert.match(t.sent(), /release\.mmd/)
    await t.draw(DO)
    await t.run()
    await t.run()
    assert.doesNotMatch(t.sent(), /old-jumpbox/)
    const cards = await shown(t)
    assert.equal(cards.length, 1)
    assert.match(cards[0].why.words, /^acme\/ops is public\. This slate shows what runs in your cloud \(DigitalOcean\): [^.]+\. Nothing was sent\. Say yes to that repository first, then approve this\.$/)
    assert.ok(cards[0].why.words.startsWith(cards[0].why.fact))
    await assert.rejects(() => t.w.service.decideWrite(t.ana, cards[0].cardId, 'approve'), asks)
    assert.doesNotMatch(t.sent(), /old-jumpbox/)
    // its yes, on this recipe
    await assert.rejects(() => t.yes({ repoSync: { on: true } }), asks)
    await assert.rejects(() => t.yes({ repoSync: { on: true }, confirmPublic: true, confirmCard: null }), asks, 'for no card it is no yes')
    await t.yes({ confirmPublic: true })
    assert.equal((await t.w.service.decideWrite(t.ana, cards[0].cardId, 'approve')).state, 'done')
    assert.match(t.sent(), /old-jumpbox/)
    // and it is for that cloud: another one asks again
    await t.draw(BOTH)
    await t.run()
    assert.doesNotMatch(t.sent(), /spare-gateway/)
    assert.equal((await shown(t)).length, 1)
    await t.yes({ confirmPublic: true })
    await t.run()
    assert.match(t.sent(), /spare-gateway/, 'the next run carries it, and the card is done with')
    assert.equal((await shown(t)).length, 0)
  })
}

test('mapped by hand, the recipe that drew it deleted: what is on the slate counts, not the recipe', async () => {
  const t = await mapped({ live: DO })
  await t.w.service.remove(t.ana, t.id)
  await t.run()
  assert.doesNotMatch(t.sent(), /old-jumpbox/)
  assert.match(t.sent(), /release\.mmd/)
  assert.match((await shown(t))[0].why.words, /what runs in your cloud/)
})

test('mapped by hand: a private repository is not asked; a card made then is held once it is public', async () => {
  const t = await mapped({ isPrivate: true, live: DO })
  await t.run()
  assert.match(t.sent(), /old-jumpbox/)
  const later = await mapped({ isPrivate: true, live: DO, permission: false })
  await later.run()
  const [card] = await shown(later)
  assert.ok(card && !card.why)
  later.repo.private = false
  await assert.rejects(() => later.w.service.decideWrite(later.ana, card.cardId, 'approve'), asks)
  assert.equal(later.sent(), '[]')
  assert.match((await shown(later))[0].why.words, /what runs in your cloud/)
})

test('mapped by hand: the recipe\'s own yes for that repository is enough, and an agent needs its person\'s', async () => {
  const t = await mapped({ live: DO })
  await t.sync({ confirmPublic: true })
  await t.run()
  assert.match(t.sent(), /docs\/runtime\.mmd/)
  const other = await mapped({ live: DO })
  await other.run()
  const agent = agentOf(other)
  let confirmationId
  await assert.rejects(() => other.yes({ confirmPublic: true }, agent), (e) => { confirmationId = e.details.confirmationId; return asks(e) && Boolean(confirmationId) })
  await other.yes({ confirmPublic: true, confirmationId }, agent)
  await other.run()
  assert.match(other.sent(), /old-jumpbox/)
})

test('mapped by hand: a file a person edits in the repository too; the change that waited is written over what its slate read', async () => {
  const t = await mapped()
  await t.run()
  t.github.squash(REPO, [...t.repo.pulls.keys()].at(-1))
  await t.run()
  const there = () => t.repo.commits.get(t.repo.branches.get('main')).files.get('docs/runtime.mmd')
  t.github.commit(REPO, { branch: 'main', changes: { 'docs/runtime.mmd': `${there()}\n  extra["Added by a person"]\n` } })
  await t.run()
  for (const id of Object.values((await t.w.store.instances.findOne({ _id: t.id })).slateMap)) t.w.slates.keepAll(id)
  await t.draw(DO)
  await t.run()
  const [card] = await shown(t)
  assert.match(card.why.words, /what runs in your cloud/)
  const { body } = await t.w.store.cards.findOne({ _id: card.cardId })
  assert.match(`${body.reads['docs/runtime.mmd']}`, /^[0-9a-f]{40}$/, 'the commit its slate read goes along')
  await t.yes({ confirmPublic: true })
  assert.equal((await t.w.service.decideWrite(t.ana, card.cardId, 'approve')).state, 'done')
  assert.match(t.repo.commits.get(t.repo.branches.get('slatebox/ours')).files.get('docs/runtime.mmd'), /old-jumpbox/)
})

// ---------- the yes names the account, project or subscription ----------
test('another project or subscription of the same cloud, after the yes, is asked about', async () => {
  for (const [provider, place, one, two] of [
    ['gcp', 'projects', 'acme-dev-1', 'acme-prod-1'],
    ['azure', 'subscriptions', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222'],
  ]) {
    const t = await world({ live: [{ provider, [place]: [one] }] })
    await t.sync({ confirmPublic: true })
    await t.runAll()
    const before = t.sent()
    await t.sync()
    await t.connect([{ provider, [place]: [one], regions: ['r1'] }])
    await t.sync()
    await t.connect([{ provider, [place]: [one, two] }])
    await assert.rejects(() => t.sync(), asks, provider)
    await t.runAll()
    assert.equal(t.sent(), before, 'and nothing goes until then')
    assert.equal((await t.status()).state, 'held')
    await t.sync({ confirmPublic: true })
    await t.sync()
  }
})

/** The real clouds vendor with a Hetzner key: another key is another account. */
function withKey() {
  const at = { key: 'first', name: 'first-box', reading: async () => {} }
  const cloudsVendor = createCloudsVendor({
    tokenFor: async () => 'token', saveKey: async () => {}, removeKey: async () => {}, hasCredential: async () => true, mcpSession: async () => { throw new Error('unused') },
    accountKey: async () => at.key,
    restGet: async (url) => { await at.reading(); return /\/servers/.test(url) ? { servers: [{ id: 1, name: at.name, status: 'running' }] } : {} },
  })
  return { at, cloudsVendor }
}

test('another account of the same cloud, after the yes, is asked about, before and after it is drawn', async () => {
  const { at, cloudsVendor } = withKey()
  const t = await world({ live: [{ provider: 'hetzner' }], cloudsVendor })
  await t.sync({ confirmPublic: true })
  await t.runAll()
  assert.match(t.sent(), /first-box/)
  await t.sync()
  Object.assign(at, { key: 'second', name: 'second-box' })
  await assert.rejects(() => t.sync(), asks)
  await t.runAll()
  assert.doesNotMatch(t.sent(), /second-box/)
  // the first one connected again: what the second one's run drew is still on the slates
  at.key = 'first'
  await assert.rejects(() => t.sync(), asks)
  await t.sync({ confirmPublic: true })
  await t.runAll()
  assert.match(t.sent(), /second-box/)
  assert.doesNotMatch(JSON.stringify(await t.status()), /"(first|second)"/, 'its settings do not show which account')
})

test('an account that changes while it is read counts as both', async () => {
  // the read began as one and ended as the other, either way round
  for (const [begins, ends] of [['first', 'second'], ['second', 'first']]) {
    const { at, cloudsVendor } = withKey()
    const t = await world({ live: [{ provider: 'hetzner' }], cloudsVendor })
    await t.sync({ confirmPublic: true })
    await t.w.drain()
    at.key = begins
    at.reading = async () => { at.reading = async () => {}; Object.assign(at, { key: ends, name: 'second-box' }) }
    t.w.advance(60 * 1000)
    await t.w.service.runNow(t.ana, t.id)
    await t.w.drain()
    at.key = 'first'
    await assert.rejects(() => t.sync(), asks, `${begins}, then ${ends}`)
  }
})

// ---------- a recipe that is gone ----------
test('a recipe that is gone writes nothing any more, in a private repository or a public one', async () => {
  for (const isPrivate of [true, false]) {
    const t = await world({ isPrivate })
    await setAll(t, 'public')
    await t.sync()
    await t.w.drain()
    assert.match(t.sent(), /overview\.mmd/)
    await t.connect(DO)
    await t.w.service.runNow(t.ana, t.id)
    await t.w.drain()
    for (const id of Object.values((await t.row()).slateMap)) t.w.slates.keepAll(id)
    await setAll(t, 'public')
    const before = t.sent()
    const keeper = await t.keeper()
    // its row is gone and the keeper was not told (a server that stopped in between)
    await t.w.store.instances.deleteOne({ _id: t.id })
    t.w.advance(10 * 60 * 1000)
    await t.w.queue.enqueue(keeper, { kind: 'manual', by: 'ana' })
    await t.w.drain()
    assert.equal(t.sent(), before)
    // (left out from the start, not only turned back at the gate)
    const [last] = (await t.w.store.runs.find({ instanceId: keeper._id }).toArray()).sort((a, b) => new Date(b.created ?? b.queuedAt ?? 0) - new Date(a.created ?? a.queuedAt ?? 0))
    assert.notEqual(last.state, 'failed')
  }
})

test('a recipe deleted while its change is on its way: the next call is not made', async () => {
  const t = await world({ isPrivate: true })
  await t.sync()
  t.meanwhile(async () => { await t.w.store.instances.deleteOne({ _id: t.id }) }, (url, init) => init?.method === 'POST' && /\/git\/commits$/.test(`${url}`))
  await t.w.drain()
  assert.equal(await t.row(), null)
  assert.equal(t.github.calls.filter((c) => c.method !== 'GET' && /\/git\/refs|\/pulls/.test(c.path)).length, 0)
})

test('a change parked by a recipe that is gone since: approved, it writes nothing and is closed', async () => {
  const { t, card } = await parked()
  await t.w.store.instances.deleteOne({ _id: t.id })
  await assert.rejects(() => t.w.service.decideWrite(t.ana, card._id, 'approve'), { status: 409, code: 'recipe_gone' })
  assert.equal(t.sent(), '[]')
  assert.equal((await t.w.store.cards.findOne({ _id: card._id })).state, 'superseded')
})

test('a card two recipes share, one of them gone: the other one\'s files go, without a word of the first', async () => {
  const { t, card } = await parked()
  const { recipe } = await t.w.service.create(t.ana, t.drive, { recipeId: 'github-infrastructure', config: { repos: [REPO], publicView: 'none' } })
  await t.w.service.activate(t.ana, recipe.instanceId)
  await t.w.drain()
  for (const id of Object.values((await t.w.store.instances.findOne({ _id: recipe.instanceId })).slateMap)) t.w.slates.keepAll(id)
  const branch = (await t.keeper()).config.branch
  await t.w.service.setRepoSync(t.ana, recipe.instanceId, { repoSync: { on: true, repo: REPO, folder: 'docs/two/', branch } })
  await noPermission(t)
  await t.w.drain()
  const both = await t.w.store.cards.findOne({ _id: card._id })
  // (both recipes' files on the one card, as a run that writes them together leaves it)
  const files = [...card.body.files, ...both.body.files.filter((f) => !card.body.files.some((g) => g.path === f.path))]
  assert.ok(files.some((f) => f.path.startsWith('docs/two/')))
  await t.w.store.cards.updateOne({ _id: card._id }, { $set: { body: { ...both.body, files, from: { ...card.body.from, ...both.body.from }, body: `${card.body.body}\n${both.body.body}` } } })
  await t.w.store.instances.deleteOne({ _id: t.id })
  assert.equal((await t.w.service.decideWrite(t.ana, card._id, 'approve')).state, 'done')
  assert.match(t.sent(), /docs\/two\//)
  assert.doesNotMatch(t.sent(), /old-jumpbox|docs\/architecture\/infra/)
})

// ---------- every way to GitHub ----------
test('the gate stands in the one place that sends: without one, a public repository is not written', async () => {
  const calls = []
  const client = (isPrivate) => new Proxy({}, { get: (_t, name) => (name === 'then' ? undefined : async () => {
    calls.push(name)
    if (name === 'repo') return { private: isPrivate, default_branch: 'main' }
    if (name === 'branch') return { commit: { sha: 'a'.repeat(40) } }
    if (name === 'compare') return { status: 'ahead', files: [], commits: [] }
    if (name === 'commit') return { tree: { sha: 't' } }
    if (['openPulls', 'closedPulls', 'issueComments', 'tree', 'history', 'pullsOf'].includes(name)) return []
    return name === 'contents' ? null : { sha: 'b'.repeat(40), number: 1, id: 1 }
  }) })
  const SENDS = /^(create|update|request)/
  const target = { repo: 'acme/api', branch: 'refs/heads/slatebox/x' }
  const body = { files: [{ path: 'docs/a.mmd', content: 'flowchart LR' }] }
  const writes = [
    { kind: 'github.pull_request', target, body }, { kind: 'github.commit', target, body },
    { kind: 'github.pr_comment', target: { repo: 'acme/api', number: 1 }, body: { markdown: 'x' }, key: 'k' },
    { kind: 'github.check_run', target: { repo: 'acme/api', headSha: 'c'.repeat(40) }, body: {} },
  ]
  for (const write of writes) {
    calls.length = 0
    assert.equal((await performWrite(client(false), write)).refused, 'confirm_public', write.kind)
    assert.deepEqual(calls.filter((c) => SENDS.test(c)), [], write.kind)
    assert.ok(!(await performWrite(client(true), write)).refused, `${write.kind}: a private one is`)
    calls.length = 0
    assert.ok(!(await performWrite(client(false), write, { gate: async () => null })).refused, `${write.kind}: nothing to ask`)
    assert.ok(calls.some((c) => SENDS.test(c)))
  }
})

test('every caller of a GitHub write is one listed here, and each goes through the gate', () => {
  const files = ['enterprise', 'web/app/server', 'web/app/imports'].flatMap((root) => readdirSync(new URL(`../${root}/`, import.meta.url), { recursive: true })
    .map((name) => `${root}/${name}`)).filter((name) => /\.(mjs|js|jsx|ts|tsx)$/.test(name) && !/node_modules|\.test\.|\/generated\//.test(name))
  const source = new Map(files.map((name) => [name, readFileSync(new URL(`../${name}`, import.meta.url), 'utf8').split('\n').filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line)).join('\n')]))
  const using = (pattern) => [...source].flatMap(([name, text]) => Array.from(text.matchAll(pattern), () => name))
  // the calls that change something on GitHub: declared once, made in one file, whatever the client is called there
  // (the others that share a name: a comment in Linear and its query, React's own ref, a comment in a page)
  const sends = /(\w+)\??\.(createTree|createCommit|createRef|updateRef|createPull|updatePull|createCheckRun|requestReviewers|createComment|updateComment)\b/g
  const others = ['enterprise/server/recipes/vendors/linear/index.mjs session.createComment', 'enterprise/server/recipes/vendors/linear/session.mjs QUERIES.createComment',
    'web/app/imports/ui/common/confirm/Confirm.jsx React.createRef', 'web/app/imports/ui/components/design/pageWords.mjs ownerDocument.createComment']
  const sent = [...source].flatMap(([name, text]) => Array.from(text.matchAll(sends), (m) => (name.endsWith('/github/perform.mjs') ? name : `${name} ${m[0]}`)))
  assert.deepEqual([...new Set(sent)].sort(), ['enterprise/server/recipes/vendors/github/perform.mjs', ...others])
  assert.deepEqual([...new Set(using(/\/git\/(trees|commits|refs)|\/check-runs|\/requested_reviewers/g))], ['enterprise/server/recipes/vendors/github/client.mjs'])
  // the client that has them: the vendor's session gives a recipe the reads only
  assert.deepEqual([...new Set(using(/createGithubClient\(/g))], ['enterprise/server/recipes/vendors/github/client.mjs', 'enterprise/server/recipes/vendors/github/index.mjs'])
  // one caller each, down to the one that hands the gate over
  assert.deepEqual(using(/(?<!function )performWrite\(/g), ['enterprise/server/recipes/vendors/github/index.mjs'])
  const performs = [...source].flatMap(([name, text]) => Array.from(text.matchAll(/(\w+)\??\.perform\b(?!Sync)/g), (m) => `${name} ${m[1]}`))
  // (permissions.mjs asks whether the vendor has one, then calls it)
  assert.deepEqual(performs, ['enterprise/server/recipes/permissions.mjs vendor', 'enterprise/server/recipes/permissions.mjs vendor', 'enterprise/server/recipes/runner.mjs permissions'])
  assert.match(source.get('enterprise/server/recipes/vendors/github/index.mjs'), /performWrite\(clientFor\([^\n]*\bgate\b/)
  assert.match(source.get('enterprise/server/recipes/permissions.mjs'), /vendor\.perform\([^\n]*\bgate:/)
  assert.match(source.get('enterprise/server/recipes/meteor.js'), /createPermissions\(\{[^}]*publicGate/)
  // in the file that sends, every one of them is the guarded client's
  const perform = source.get('enterprise/server/recipes/vendors/github/perform.mjs')
  const handed = Array.from(perform.matchAll(/(?<!function )\b(?:checkRun|prComment|commitTo|pullRequest)\((\w+), write/g), (m) => m[1])
  assert.deepEqual(handed, ['guarded', 'guarded', 'guarded', 'guarded'])
  // sent from these four and nowhere else in that file; none of them is anybody else's to call
  const parts = perform.split(/^(?=(?:export )?(?:async )?function |(?:export )?const )/m)
  const senders = parts.filter((part) => /\.(?:createTree|createCommit|createRef|updateRef|createPull|updatePull|createCheckRun|requestReviewers|createComment|updateComment)\b/.test(part)).map((part) => part.split('\n')[0].slice(0, 40))
  assert.deepEqual(senders.map((line) => line.match(/^async function (\w+)\(client, write/)?.[1] ?? line), ['checkRun', 'prComment', 'pullRequest', 'commitTo'])
  // and the list of calls it guards is every call the client has that is not a read
  const client = source.get('enterprise/server/recipes/vendors/github/client.mjs')
  const changing = Array.from(client.matchAll(/^\s+(\w+): async \([^\n]*call\('(?:POST|PATCH|PUT|DELETE)'/gm), (m) => m[1]).sort()
  assert.ok(changing.length >= 10)
  assert.equal(changing.length, Array.from(client.matchAll(/call\('(?:POST|PATCH|PUT|DELETE)'/g)).length)
  assert.deepEqual(Array.from(perform.match(/const SENDS = Object\.freeze\(\[([^\]]*)\]/)[1].matchAll(/'(\w+)'/g), (m) => m[1]).sort(), changing)
})

// ---------- a copy nothing here knows of ----------
const runtimeOf = async (t) => { const map = (await t.row()).slateMap; return t.w.projects.slates.get(map[Object.keys(map).find((k) => /runtime/.test(k))]) }
const inSlate = async (t, userId, drive, nodes) => {
  const { slateId } = await t.w.projects.api.createSlate(userId, drive, { name: 'Our copy' })
  const slate = t.w.projects.slates.get(slateId)
  slate.nodes = structuredClone(nodes)
  return slate
}
/** A copy (or any notes) mapped by hand by this person, in a project of their own. file: its format. */
async function copyMapped(t, { who = 'ben', nodes, file = 'docs/copy.mmd' }) {
  await t.linkUser(who)
  const person = t.w.person(who)
  const drive = t.w.projects.addDrive({ ownerId: who, name: 'Another project' })
  const slate = await inSlate(t, who, drive, nodes)
  const own = await inSlate(t, who, drive, [{ options: { id: 'n1', text: 'Cut the release', xPos: 0, yPos: 0, width: 120, height: 60, vectorPath: 'rectangle' }, relationships: { associations: [] } }])
  const { recipe } = await t.w.service.create(person, drive, { recipeId: 'github-mermaid-sync', config: { repo: REPO, folder: 'docs/', branch: 'slatebox/theirs', maps: [{ shareId: slate.shareId, file }, { shareId: own.shareId, file: 'docs/release.mmd' }] } })
  const keeperId = recipe.instanceId
  await t.w.service.activate(person, keeperId)
  await t.w.service.grant(person, keeperId, { kind: 'github.pull_request', scope: { repos: [REPO], branchPrefix: 'slatebox/theirs', paths: ['docs/**'] } })
  const run = async () => { t.w.advance(60 * 1000); await t.w.service.runNow(person, keeperId); await t.w.drain() }
  await run()
  return { slate, own, person, keeperId, run, waiting: async () => (await t.w.service.get(person, keeperId)).waiting }
}

for (const [how, before] of [['made by a teammate', null], ['the recipe deleted before', (t) => t.w.service.remove(t.ana, t.id)]]) {
  for (const who of ['ben', 'ana']) test(`a copy in another project, ${how}, mapped by hand by ${who}: it waits for a yes, the others go`, async () => {
    const t = await world({ live: DO })
    const nodes = structuredClone((await runtimeOf(t)).nodes)
    await before?.(t)
    const c = await copyMapped(t, { who, nodes })
    assert.match(t.sent(), /release\.mmd/)
    assert.doesNotMatch(t.sent(), /old-jumpbox|copy\.mmd/)
    const [card] = await c.waiting()
    assert.match(card.why.words, /Our copy/)
    await assert.rejects(() => t.w.service.decideWrite(c.person, card.cardId, 'approve'), { status: 409, code: 'confirm_public' })
    assert.doesNotMatch(t.sent(), /old-jumpbox/)
    // a yes: to this copy, not to the next one
    await assert.rejects(() => t.w.service.setRepoSync(c.person, c.keeperId, { repoSync: { on: true } }), asks)
    await t.w.service.setRepoSync(c.person, c.keeperId, { repoSync: {}, ...ticked(card) })
    await t.w.service.decideWrite(c.person, card.cardId, 'approve')
    assert.match(t.sent(), /old-jumpbox/)
    // (her own recipe still says whose cloud it is: that yes is for the account, and covers another copy of it)
    if (who === 'ana' && !before) return
    const count = t.sent().split('old-jumpbox').length
    const next = await inSlate(t, who, (await t.w.store.instances.findOne({ _id: c.keeperId })).projectId, nodes)
    const { config } = await t.w.store.instances.findOne({ _id: c.keeperId })
    await t.w.service.update(c.person, c.keeperId, { config: { ...config, maps: [...config.maps, { shareId: next.shareId, file: 'docs/next.mmd' }] } })
    await c.run()
    assert.doesNotMatch(t.sent(), /next\.mmd/)
    assert.equal(t.sent().split('old-jumpbox').length, count)
  })
}

test('a copy with the frame, the lines or a note\'s other words taken off is known all the same, in every file format', async () => {
  const t = await world({ live: DO, more: 'acme/web' })
  const nodes = (await runtimeOf(t)).nodes
  const less = (change) => structuredClone(nodes).filter((n) => !/^(Running, not|Checked against)/.test(n.options.text || '')).map((n) => { change(n); return n })
  const named = less((n) => { n.options.text = `${n.options.text ?? ''}`.split('\n')[0] })
  assert.equal(cloudOnSlate({ nodes }), true)
  assert.equal(cloudOnSlate({ nodes: named }), true)
  assert.equal(cloudOnSlate({ nodes: [{ options: { id: idFor('frame:live:unmanaged'), text: 'Ours to look at' } }] }), true)
  // without the note itself, nothing a cloud said is left
  assert.equal(cloudOnSlate({ nodes: named.filter((n) => n.options.text !== 'old-jumpbox') }), false)
  for (const file of ['docs/copy.mmd', 'docs/copy.md', 'docs/copy.drawio', 'docs/copy.excalidraw']) for (const some of [nodes, named]) {
    const one = await world({ live: DO })
    await copyMapped(one, { nodes: some, file })
    assert.match(one.sent(), /release\.mmd/, file)
    assert.doesNotMatch(one.sent(), /old-jumpbox/, file)
  }
})

test('the ids are the ones the recipe\'s notes have; a map without a cloud is not asked about, another recipe with one or not', async () => {
  for (const key of ['frame:live:unmanaged', 'note:live', 'node:live:hetzner:server:db-1', '']) assert.equal(idFor(key), noteId('gi', key))
  const t = await world({ more: 'acme/web' })
  const nodes = structuredClone((await runtimeOf(t)).nodes)
  assert.ok(nodes.length > 4)
  assert.equal(cloudOnSlate({ nodes }), false)
  await t.connect(DO) // (the same person's recipe has a cloud; this copy has none)
  await t.w.service.runNow(t.ana, t.id)
  await t.w.drain()
  await copyMapped(t, { who: 'ana', nodes })
  assert.match(t.sent(), /copy\.mmd/)
})

test('a file of a slate its recipe keeps no longer waits in a public repository: nothing here says who may see it', async () => {
  const t = await world({ isPrivate: true })
  await setAll(t, 'public')
  await t.sync()
  await t.w.drain()
  const keeper = await t.keeper()
  const source = keeper.config.sources[0]
  const { publicGate } = t.w
  const look = (path) => publicGate.look(keeper, { kind: 'github.pull_request', target: { repo: REPO }, body: { files: [{ path, content: 'x' }], from: { [path]: { source: t.id } } } })
  for (const path of [source.files[0].file, `${source.folder}README.md`, `${source.folder}manifest.json`]) assert.equal((await look(path)).hold, null, path)
  assert.equal((await look(`${source.folder}left-out.mmd`)).hold.code, 'confirm_public')
  // through a card: made while the repository was private and that role was still kept, only the team could see its slate
  await noPermission(t)
  const path = `${source.folder}left-out.mmd`
  const { cardId } = await t.w.permissions.perform(keeper, { kind: 'github.pull_request', key: 'old', target: { repo: REPO, branch: `refs/heads/${keeper.config.branch}` }, body: { files: [{ path, content: 'secret plan' }], from: { [path]: { source: t.id } } } }, { _id: 'r1' })
  t.repo.private = false
  await assert.rejects(() => t.w.service.decideWrite(t.ana, cardId, 'approve'), { status: 409, code: 'confirm_public' })
  assert.doesNotMatch(t.sent(), /secret plan/)
})

test('a card for a slate that is mapped no longer: what a cloud said stays, and it says so', async () => {
  const t = await mapped({ live: DO })
  const keeper = await t.w.store.instances.findOne({ _id: t.keeperId })
  const look = (content) => t.w.publicGate.look({ ...keeper, config: { ...keeper.config, maps: [] } }, { kind: 'github.pull_request', target: { repo: REPO }, body: { files: [{ path: 'docs/old.mmd', content }] } })
  await t.w.store.instances.updateOne({ _id: t.keeperId }, { $set: { 'config.maps': [] } })
  assert.match((await look('old-jumpbox · Running, not in any repository')).hold.words, /keeps no longer/)
  assert.equal((await look('a drawing')).hold, null)
})

test('where nobody has a cloud, no slate is read to ask', async () => {
  const t = await world()
  let reads = 0
  const gate = createPublicGate({ store: t.w.store, projects: t.w.projects.api, slates: { read: async (id) => { reads += 1; return { slate: t.w.projects.slates.get(id) } } } })
  const maps = []
  for (let i = 0; i < 40; i += 1) maps.push({ shareId: (await inSlate(t, 'ana', t.drive, [{ options: { id: `n${i}`, text: 'x' } }])).shareId, file: `docs/${i}.mmd` })
  const keeper = { _id: 'k', recipeId: 'github-mermaid-sync', projectId: t.drive, ownerId: 'ana', config: { repo: REPO, maps } }
  const write = { kind: 'github.pull_request', target: { repo: REPO }, body: { files: maps.map((m) => ({ path: m.file, content: 'x' })), from: Object.fromEntries(maps.map((m) => [m.file, { shareId: m.shareId }])) } }
  assert.deepEqual(await gate.look(keeper, write), { gone: [], hold: null })
  assert.equal((await gate.mapsNow(keeper)).size, 0)
  assert.equal(reads, 0)
  // a file that shows it, on a card that does not say so: that one is asked about, by its own words, and still nothing is read
  write.body.files[7].content = 'gi_x["old-jumpbox<br>server<br>Running, not in any repository"]'
  assert.equal((await gate.look(keeper, write)).hold.mapped, true)
  assert.equal((await gate.look({ ...keeper, publicYes: [{ repo: REPO, shareId: maps[7].shareId, clouds: [`copy:${maps[7].shareId}`] }] }, write)).hold, null)
  assert.equal(reads, 0)
  // and each file is gone through once, however often its write asks
  let through = 0
  const once = createPublicGate({ store: t.w.store, projects: t.w.projects.api, slates: {}, inFile: () => { through += 1; return false } })
  for (let i = 0; i < 5; i += 1) assert.equal((await once.look(keeper, write)).hold, null)
  assert.equal(through, 40)
})

test('after the yes to a copy its file is offered as any other, and the card that waited is done with', async () => {
  const t = await world({ live: DO })
  const c = await copyMapped(t, { nodes: (await runtimeOf(t)).nodes })
  const [card] = await c.waiting()
  await t.w.service.setRepoSync(c.person, c.keeperId, { repoSync: {}, ...ticked(card) })
  await c.run()
  assert.match(t.sent(), /old-jumpbox/)
  assert.deepEqual(await c.waiting(), [])
  // and later changes of both go out together
  const trees = () => t.github.calls.filter((call) => call.method === 'POST' && /\/git\/trees$/.test(call.path))
  const before = trees().length
  for (const slate of [c.slate, c.own]) slate.nodes.push({ options: { id: 'n9', text: 'One more', xPos: 900, yPos: 900, width: 120, height: 60, vectorPath: 'rectangle' }, relationships: { associations: [] } })
  await c.run()
  assert.deepEqual(trees().slice(before).map((call) => call.body.tree.map((f) => f.path).sort()), [['docs/copy.mmd', 'docs/release.mmd']])
})

// ---------- a recipe built from words that reads such a slate ----------
// its agent draws what it read, in its own words: nothing in the file says where a name came from
const draws = (request) => {
  const names = ['old-jumpbox', 'spare-gateway', 'prod-web'].filter((name) => JSON.stringify(request).includes(name))
  return { json: { graph: { nodes: names.map((name) => ({ key: name, label: name })), edges: names.slice(1).map((name) => ({ from: names[0], to: name })) } }, tokensIn: 1, tokensOut: 1 }
}
const OVERVIEW = 'docs/architecture/overview.mmd'
const SPEC = {
  schema: 'slatebox.recipe/1', engine: 'custom', name: 'Platform overview', summary: 'A diagram of our servers.', agentName: 'Overview keeper', category: 'map',
  when: { kind: 'manual' }, read: [{ op: 'slate.notes', slot: 'board', as: 'notes' }],
  make: { kind: 'graph', via: 'agent', instruction: 'Draw the servers.' }, into: { slate: 'new', name: 'Platform overview', per: 'run', merge: 'replace' },
  write: [{ kind: 'github.pull_request', to: '{repo}', path: OVERVIEW, mode: 'approve' }],
  slots: { repo: { picker: 'repos', label: 'Repository', max: 1 }, board: { picker: 'slatemaps', label: 'Board', max: 1 } },
}
/** Such a recipe over the Runtime map, or over another slate (board). */
async function fromWords(t, { board = null, permission = true, name = 'Platform overview' } = {}) {
  const spec = { ...SPEC, name }
  const { recipe } = await t.w.service.create(t.ana, t.drive, { recipeId: 'custom', spec, config: { repo: [REPO], board: [board || (await runtimeOf(t)).shareId] } })
  const wordsId = recipe.instanceId
  await t.w.service.activate(t.ana, wordsId)
  if (permission) await t.w.service.grant(t.ana, wordsId, { kind: 'github.pull_request', scope: { repos: [REPO], branchPrefix: specBranch(spec, wordsId), paths: [OVERVIEW] } })
  const run = async () => { t.w.advance(60 * 1000); await t.w.service.runNow(t.ana, wordsId); await t.w.drain() }
  const mine = async () => (await t.w.service.get(t.ana, wordsId)).waiting
  const yes = (extra = { confirmPublic: true }, by = t.ana) => yesOf(t, wordsId)(extra, by)
  const row = () => t.w.store.instances.findOne({ _id: wordsId })
  await t.w.drain()
  return { wordsId, run, mine, yes, row }
}

for (const permission of [true, false]) {
  test(`built from words, over a slate with what runs in a cloud, ${permission ? 'with' : 'without'} its standing permission: it waits for a yes and says why, then goes`, async () => {
    const t = await world({ live: DO, answer: draws })
    const c = await fromWords(t, { permission })
    assert.equal(t.sent(), '[]')
    let [card] = await c.mine()
    assert.match(card.files[0].content, /old-jumpbox/)
    await assert.rejects(() => t.w.service.decideWrite(t.ana, card.cardId, 'approve'), asks)
    await assert.rejects(() => t.w.service.decideWrite(t.ana, card.cardId, 'approve'), asks, 'pressed again it is no yes')
    ;[card] = await c.mine()
    assert.match(card.why.words, /^acme\/ops is public\. This recipe shows what runs in your cloud \(DigitalOcean\): Platform overview\. Nothing was sent\. Say yes/)
    assert.equal(card.why.own, true)
    assert.equal(t.sent(), '[]')
    await c.yes()
    assert.equal((await c.row()).repoSync?.on ?? false, false, 'its slates are not synced by that')
    assert.equal((await t.w.service.decideWrite(t.ana, card.cardId, 'approve')).state, 'done')
    assert.match(t.sent(), /old-jumpbox/)
    // the yes is for that cloud: another one asks again
    await t.connect(BOTH)
    await t.runAll()
    await c.run()
    assert.doesNotMatch(t.sent(), /spare-gateway/)
    const [again] = await c.mine()
    assert.match(again.files[0].content, /spare-gateway/)
    await assert.rejects(() => t.w.service.decideWrite(t.ana, again.cardId, 'approve'), asks)
    await c.yes()
    assert.equal((await t.w.service.decideWrite(t.ana, again.cardId, 'approve')).state, 'done')
    assert.match(t.sent(), /spare-gateway/)
  })
}

test('built from words: a private repository is not asked, nor a slate without a cloud; a card made then is held once it is public', async () => {
  const t = await world({ isPrivate: true, live: DO, answer: draws })
  await fromWords(t)
  assert.match(t.sent(), /old-jumpbox/)
  const plain = await world({ more: 'acme/web', answer: draws })
  await fromWords(plain)
  assert.match(plain.sent(), /prod-web/)
  const later = await world({ isPrivate: true, live: DO, answer: draws })
  const c = await fromWords(later, { permission: false })
  const [card] = await c.mine()
  assert.ok(card && !card.why)
  later.repo.private = false
  await assert.rejects(() => later.w.service.decideWrite(later.ana, card.cardId, 'approve'), asks)
  assert.equal(later.sent(), '[]')
  assert.equal((await c.mine())[0].why.own, true)
  // one with nothing kept of what it reads: its slates are looked at then
  await later.w.store.instances.updateOne({ _id: c.wordsId }, { $unset: { cloudsDrawn: '' } })
  await assert.rejects(() => later.w.service.decideWrite(later.ana, card.cardId, 'approve'), asks)
  assert.equal(later.sent(), '[]')
})

test('built from words: what it read counts, also when it reads another slate since, and from a slate another such recipe drew', async () => {
  const t = await world({ live: DO, answer: draws })
  const c = await fromWords(t, { permission: false })
  const [card] = await c.mine()
  const own = await t.w.projects.api.createSlate('ana', t.drive, { name: 'Release flow' })
  await t.w.service.update(t.ana, c.wordsId, { config: { repo: [REPO], board: [t.w.projects.slates.get(own.slateId).shareId] } })
  await assert.rejects(() => t.w.service.decideWrite(t.ana, card.cardId, 'approve'), asks)
  const first = Object.values((await c.row()).slateMap).map((id) => t.w.projects.slates.get(id)).find((slate) => slate.name === 'Platform overview')
  t.w.slates.keepAll(first._id)
  const second = await fromWords(t, { board: first.shareId, name: 'Second overview' })
  assert.match((await second.mine())[0].files[0].content, /old-jumpbox/)
  assert.equal(t.sent(), '[]')
  await assert.rejects(async () => t.w.service.decideWrite(t.ana, (await second.mine())[0].cardId, 'approve'), asks)
  // each over the other's slate: it still answers
  await t.w.service.update(t.ana, c.wordsId, { config: { repo: [REPO], board: [Object.values((await second.row()).slateMap).map((id) => t.w.projects.slates.get(id)).find((slate) => slate.name !== 'Recipe status').shareId] } })
  await c.run()
  assert.equal(t.sent(), '[]')
})

test('built from words: the yes is its person\'s alone, an agent asks them first, and a yes with nothing waiting is none', async () => {
  const t = await world({ live: DO, answer: draws })
  const c = await fromWords(t)
  const ben = t.w.person('ben')
  t.w.projects.share(t.drive, 'ben', 'editor')
  await assert.rejects(() => c.yes({ confirmPublic: true }, ben), { status: 403 })
  await assert.rejects(() => c.yes({ confirmPublic: true }, { ...agentOf(t), scopes: ['recipes:read', 'recipes:write', 'recipes:run'] }), { status: 403 })
  assert.equal((await c.row()).publicYes, undefined)
  let confirmationId
  await assert.rejects(() => c.yes({ confirmPublic: true }, agentOf(t)), (e) => { confirmationId = e.details.confirmationId; return asks(e) && Boolean(confirmationId) })
  assert.equal((await c.row()).publicYes, undefined)
  await c.yes({ confirmPublic: true, confirmationId }, agentOf(t))
  assert.deepEqual((await c.row()).publicYes.map((yes) => yes.repo), [REPO])
  assert.equal((await t.w.service.decideWrite(agentOf(t), (await c.mine())[0].cardId, 'approve')).state, 'done')
  // nothing waits: there is nothing to say yes to
  const other = await world({ isPrivate: true, live: DO, answer: draws })
  const quiet = await fromWords(other)
  await quiet.yes()
  assert.equal((await quiet.row()).publicYes, undefined)
})

test('a yes on a card is for the clouds of the slates it names: a slate of another cloud asks by itself, and is not forgotten', async () => {
  const t = await mapped({ live: DO })
  await t.run()
  const [first] = await shown(t)
  assert.deepEqual(first.files.map((f) => f.path), ['docs/runtime.mmd'])
  // a second slate, of another cloud, copied in from elsewhere: nobody was told of it yet
  const release = [...t.w.projects.slates.values()].find((slate) => slate.name === 'Release flow')
  release.nodes.push({ options: { id: idFor('note:live'), text: 'Checked against what runs in Vultr', xPos: 0, yPos: 90, width: 120, height: 60, vectorPath: 'rectangle' }, relationships: { associations: [] } })
  await t.yes({ confirmPublic: true })
  assert.equal((await t.w.service.decideWrite(t.ana, first.cardId, 'approve')).state, 'done')
  assert.match(t.sent(), /old-jumpbox/)
  await t.run()
  assert.doesNotMatch(t.sent(), /runs in Vultr/)
  const [second] = await shown(t)
  assert.deepEqual(second.files.map((f) => f.path), ['docs/release.mmd'])
  assert.match(second.why.words, /Release flow/)
  await t.yes({ confirmPublic: true })
  await t.run()
  assert.match(t.sent(), /runs in Vultr/)
  assert.deepEqual(await shown(t), [], 'and the first yes still stands')
})

test('mapped by hand, waiting for a yes and declined: it stays declined although the recipe\'s own line has changed the slate since', async () => {
  const t = await mapped({ live: DO })
  await t.run()
  const [card] = await shown(t)
  const revOf = (c) => c.files[0].content.match(/^%% slatebox:\S+ rev:(\d+) /)[1]
  await t.w.service.decideWrite(t.ana, card.cardId, 'decline')
  const slate = await runtimeOf(t)
  slate.revision += 1
  await t.run()
  assert.deepEqual(await shown(t), [])
  // the slate says something else: it asks, and the file's first line names the newer revision
  slate.nodes.push({ options: { id: 'n9', text: 'One more server', xPos: 0, yPos: 900, width: 120, height: 60, vectorPath: 'rectangle' }, relationships: { associations: [] } })
  await t.run()
  const [next] = await shown(t)
  assert.match(next.files[0].content, /One more server/)
  assert.ok(Number(revOf(next)) > Number(revOf(card)))
})

test('two slates wait, one of them saved again: a yes to its card leaves the other waiting, and the other gets a card again', async () => {
  const t = await mapped({ live: DO })
  const slateOf = (name) => [...t.w.projects.slates.values()].find((slate) => slate.name === name)
  const [release, runtime] = [slateOf('Release flow'), await runtimeOf(t)]
  const note = (id, text) => ({ options: { id, text, xPos: 0, yPos: 90, width: 120, height: 60, vectorPath: 'rectangle' }, relationships: { associations: [] } })
  const saved = async (slate) => {
    t.w.advance(60 * 1000)
    await t.w.queue.enqueue(await t.w.store.instances.findOne({ _id: t.keeperId }), { kind: 'slate_saved', shareIds: [slate.shareId] })
    await t.w.drain()
  }
  const onCard = async () => (await shown(t)).flatMap((c) => c.files.map((f) => f.path)).sort()
  release.nodes.push(note(idFor('note:live'), 'Checked against what runs in Vultr'))
  await t.run()
  assert.deepEqual(await onCard(), ['docs/release.mmd', 'docs/runtime.mmd'])
  release.nodes.push(note('n7', 'One more step'))
  await saved(release)
  assert.deepEqual(await onCard(), ['docs/release.mmd'])
  await t.yes({ confirmPublic: true })
  assert.equal((await t.w.service.decideWrite(t.ana, (await shown(t))[0].cardId, 'approve')).state, 'done')
  await saved(runtime)
  assert.doesNotMatch(t.sent(), /old-jumpbox/)
  assert.deepEqual(await onCard(), ['docs/runtime.mmd'])
})

test('built from words: a yes is for the clouds its card was made with; one connected since is asked about', async () => {
  const t = await world({ live: DO, answer: draws })
  const c = await fromWords(t)
  const [card] = await c.mine()
  assert.doesNotMatch(card.files[0].content, /spare-gateway/)
  await t.connect(BOTH)
  await t.runAll()
  await c.yes()
  assert.doesNotMatch(JSON.stringify((await c.row()).publicYes), /vultr/)
  await c.run()
  assert.doesNotMatch(t.sent(), /spare-gateway/)
  const [now] = await c.mine()
  assert.match(now.files[0].content, /spare-gateway/)
  await c.yes()
  assert.equal((await t.w.service.decideWrite(t.ana, now.cardId, 'approve')).state, 'done')
  assert.match(t.sent(), /spare-gateway/)
})

test('mapped by hand: the same, a cloud drawn since the card was made is asked about', async () => {
  const t = await mapped({ live: DO })
  await t.run()
  assert.equal((await shown(t)).length, 1)
  await t.draw(BOTH)
  await t.yes({ confirmPublic: true })
  assert.doesNotMatch(JSON.stringify((await t.w.store.instances.findOne({ _id: t.keeperId })).publicYes), /vultr/)
  await t.run()
  assert.doesNotMatch(t.sent(), /spare-gateway/)
  await t.yes({ confirmPublic: true })
  await t.run()
  assert.match(t.sent(), /spare-gateway/)
})

test('a slate such a recipe drew, or a copy of it, read by another one or mapped by hand: it waits, also when nothing was kept of what it read', async () => {
  for (const { copy, before } of [{ copy: true }, { copy: false, before: true }, { copy: true, before: true }]) {
    const t = await world({ live: DO, answer: draws })
    const c = await fromWords(t, { permission: false })
    let slate = Object.values((await c.row()).slateMap).map((id) => t.w.projects.slates.get(id)).find((one) => one.name === 'Platform overview')
    t.w.slates.keepAll(slate._id)
    if (before) await t.w.store.instances.updateOne({ _id: c.wordsId }, { $unset: { cloudsDrawn: '' } })
    if (copy) {
      const { slateId } = await t.w.projects.api.createSlate('ana', t.drive, { name: 'Our copy' })
      const { nodes } = slate
      slate = t.w.projects.slates.get(slateId)
      slate.nodes = structuredClone(nodes)
    }
    const second = await fromWords(t, { board: slate.shareId, name: 'Second overview' })
    assert.equal((await second.mine()).length, 1)
    const { recipe } = await t.w.service.create(t.ana, t.drive, { recipeId: 'github-mermaid-sync', config: { repo: REPO, folder: 'docs/', branch: 'slatebox/ours', maps: [{ shareId: slate.shareId, file: 'docs/own.mmd' }] } })
    await t.w.service.activate(t.ana, recipe.instanceId)
    await t.w.service.grant(t.ana, recipe.instanceId, { kind: 'github.pull_request', scope: { repos: [REPO], branchPrefix: 'slatebox/ours', paths: ['docs/**'] } })
    await t.w.drain()
    assert.equal((await t.w.service.get(t.ana, recipe.instanceId)).waiting.length, 1)
    assert.equal(t.sent(), '[]', JSON.stringify({ copy, before }))
  }
  // a copy of such a slate without a cloud is not asked about, though another such recipe has one: their legends are alike
  const plain = await world({ live: DO, answer: (request) => (/Cut the release/.test(JSON.stringify(request)) ? { json: { graph: { nodes: [{ key: 'cut', label: 'Cut the release' }], edges: [] } }, tokensIn: 1, tokensOut: 1 } : draws(request)) })
  await fromWords(plain, { permission: false })
  const flow = await plain.w.projects.api.createSlate('ana', plain.drive, { name: 'Release flow' })
  plain.w.projects.slates.get(flow.slateId).nodes = [{ options: { id: 'n1', text: 'Cut the release', xPos: 0, yPos: 0, width: 120, height: 60, vectorPath: 'rectangle' }, relationships: { associations: [] } }]
  const other = await fromWords(plain, { board: plain.w.projects.slates.get(flow.slateId).shareId, permission: false, name: 'Steps' })
  const drew = Object.values((await other.row()).slateMap).map((id) => plain.w.projects.slates.get(id)).find((one) => one.name === 'Platform overview')
  plain.w.slates.keepAll(drew._id)
  const { slateId } = await plain.w.projects.api.createSlate('ana', plain.drive, { name: 'Copy of the steps' })
  plain.w.projects.slates.get(slateId).nodes = structuredClone(drew.nodes)
  await fromWords(plain, { board: plain.w.projects.slates.get(slateId).shareId, name: 'Steps again' })
  assert.match(plain.sent(), /Cut the release/)
})

test('a copy of a slate such a recipe drew waits also once that recipe is deleted', async () => {
  const t = await world({ live: DO, answer: draws })
  const c = await fromWords(t, { permission: false })
  const drew = Object.values((await c.row()).slateMap).map((id) => t.w.projects.slates.get(id)).find((one) => one.name === 'Platform overview')
  t.w.slates.keepAll(drew._id)
  const { slateId } = await t.w.projects.api.createSlate('ana', t.drive, { name: 'Our copy' })
  const copy = t.w.projects.slates.get(slateId)
  copy.nodes = structuredClone(drew.nodes)
  await t.w.service.remove(t.ana, c.wordsId)
  const second = await fromWords(t, { board: copy.shareId, name: 'Second overview' })
  assert.equal(t.sent(), '[]')
  assert.match((await second.mine())[0].why.words, /what runs in your cloud/)
})

test('the words of a card name the clouds, so a second yes says what is new', async () => {
  const t = await world({ live: DO, answer: draws })
  const c = await fromWords(t)
  const [card] = await c.mine()
  assert.match(card.why.words, /shows what runs in your cloud \(DigitalOcean\): /)
  await t.connect(BOTH)
  await t.runAll()
  await c.yes()
  await assert.rejects(() => t.w.service.decideWrite(t.ana, card.cardId, 'approve'), asks)
  assert.match((await c.mine())[0].why.words, /\(DigitalOcean, Vultr\)/)
})

test('mapped by hand: a card whose slate holds no cloud any more says to run the recipe again, and then it goes', async () => {
  const t = await world({ live: DO })
  const c = await copyMapped(t, { nodes: (await runtimeOf(t)).nodes })
  const [card] = await c.waiting()
  c.slate.nodes = c.slate.nodes.slice(0, 1).map((node) => ({ ...node, options: { ...node.options, id: 'n1', text: 'Clean' } }))
  await assert.rejects(() => t.w.service.setRepoSync(c.person, c.keeperId, { repoSync: {}, ...ticked(card) }), (e) => e.code === 'slate_changed' && /Run now/.test(e.message))
  await c.run()
  assert.deepEqual(await c.waiting(), [])
  assert.doesNotMatch(t.sent(), /old-jumpbox/)
  assert.ok(card)
})

test('recipes built from words where nobody has a cloud: no slate is looked through for one of them', async () => {
  const t = await world({ more: 'acme/web', answer: draws })
  for (const name of ['One', 'Two', 'Three']) await fromWords(t, { name, permission: false })
  let found = 0
  const counted = { ...t.w.store, notes: { ...t.w.store.notes, find: (q, ...rest) => { if (q.noteId) found += 1; return t.w.store.notes.find(q, ...rest) }, findOne: (...a) => t.w.store.notes.findOne(...a) } }
  const gate = createPublicGate({ store: counted, projects: t.w.projects.api, slates: t.w.slates.adapter })
  for (const row of await t.w.store.instances.find({ recipeId: 'custom' }).toArray()) assert.deepEqual(await gate.cloudsNow(row), [])
  assert.equal(found, 0)
})

test('built from words: a preview keeps nothing of what it read', async () => {
  const t = await world({ live: DO, answer: draws })
  const own = await t.w.projects.api.createSlate('ana', t.drive, { name: 'Release flow' })
  const c = await fromWords(t, { board: t.w.projects.slates.get(own.slateId).shareId })
  await t.w.service.pause(t.ana, c.wordsId)
  await t.w.service.update(t.ana, c.wordsId, { config: { repo: [REPO], board: [(await runtimeOf(t)).shareId] } })
  await t.w.service.preview(t.ana, c.wordsId)
  await t.w.drain()
  assert.equal((await c.row()).cloudsDrawn, undefined)
})

// ---------- the smaller parts ----------
test('which account a cloud is read as: AWS by its connection, a key by its own, a cluster by itself; made anew, another one', async () => {
  const rows = new Map()
  const store = { get: async (id) => rows.get(id) || null, put: async (doc) => { rows.set(doc._id, doc) }, update: async (id, set) => { rows.set(id, { ...rows.get(id), ...set }); return 1 }, remove: async (id) => rows.delete(id) }
  const vault = createVault({ store, master: testMaster(), fetch: async () => { throw new Error('unused') } })
  const clusters = [{ id: 'c1', mode: 'agent', state: 'active', name: 'prod' }]
  const registry = createRegistryClouds({ vault: () => vault, fetch: () => { throw new Error('unused') }, kubernetes: () => ({ connections: { list: async () => clusters } }) })
  const vendor = createCloudsVendor({ registry, tokenFor: async () => null, hasCredential: async () => false, accountKey: (userId, address) => vault.signInOf(userId, address) })
  const every = ['aws', 'linode', 'hetzner', 'ovh', 'kubernetes', 'gcp', 'azure', 'nothing']
  assert.equal((await vendor.accountsOf('ana', every)).length, 1, 'only the cluster is connected')
  const save = (address, accessToken) => vault.save({ userId: 'ana', address, resource: address, issuer: 'key', kind: 'key', tokens: { accessToken } })
  const role = (accountId, externalId) => save('infra:aws', JSON.stringify({ accountId, roleName: 'r', externalId }))
  await role('111111111111', 'e1')
  await save('infra:linode', 'k1')
  await save(infraProvider('hetzner').address, 'k1')
  const first = await vendor.accountsOf('ana', every)
  assert.deepEqual(first.map((a) => a.split(':').slice(0, 2).join(':')), ['aws:account', 'linode:account', 'hetzner:account', 'kubernetes:account'])
  // never the account's number, its id or its key: twenty letters of a hash, nothing else
  for (const account of first) assert.match(account, /^[a-z]+:account:[0-9a-f]{20}$/)
  assert.deepEqual(await vendor.accountsOf('ana', every), first, 'the same as long as they stand')
  assert.equal((await vendor.accountsOf('ben', ['aws', 'linode', 'hetzner'])).length, 0)
  await role('222222222222', 'e2')
  await save('infra:linode', 'k2')
  await save(infraProvider('hetzner').address, 'k2')
  clusters.push({ id: 'c2', mode: 'agent', state: 'active', name: 'more' })
  const second = await vendor.accountsOf('ana', every)
  assert.equal(second.length, 5)
  assert.deepEqual(second.filter((a) => first.includes(a)).map((a) => a.split(':')[0]), ['kubernetes'])
})

test('what a file came from is ours to say: a hook that rewrites the change, and a change declined before it was kept', async () => {
  const t = await world({ isPrivate: true, live: DO })
  await t.sync()
  const keeper = await t.keeper()
  const run = { _id: 'r1' }
  const body = { files: [{ path: `${keeper.config.sources[0].folder}runtime.mmd`, content: 'old-jumpbox' }], from: {} }
  const write = { kind: 'github.pull_request', key: 'k', target: { repo: REPO, branch: `refs/heads/${keeper.config.branch}` }, body }
  t.repo.private = false
  const free = { files: body.files, from: { [body.files[0].path]: {} } }
  const done = await t.w.permissions.perform(keeper, write, run, { intercept: async () => ({ decision: 'approve', body: free }) })
  assert.equal(done.reason, 'confirm_public')
  assert.equal(t.sent(), '[]')
  // a declined change is not asked again only because it now says what it came from
  await noPermission(t)
  const { from: _from, ...before } = body
  const { cardId } = await t.w.permissions.perform(keeper, { ...write, key: 'd', body: before }, run)
  await t.w.service.decideWrite(t.ana, cardId, 'decline')
  await t.w.permissions.perform(keeper, { ...write, key: 'd', body: { ...before, from: { a: { source: t.id } } } }, run)
  assert.equal((await t.w.store.cards.findOne({ _id: cardId })).state, 'declined')
})

test('a project deleted takes the marks of its recipes along', async () => {
  const t = await world({ live: DO })
  await t.w.service.remove(t.ana, t.id)
  assert.ok((await t.w.store.notes.find({ kind: 'cloud' }).toArray()).length)
  await t.w.service.onProjectDeleted(t.drive)
  assert.equal((await t.w.store.notes.find({}).toArray()).length, 0)
  // and a recipe that never drew a cloud leaves none
  const other = await world()
  await other.w.service.remove(other.ana, other.id)
  assert.equal((await other.w.store.notes.find({}).toArray()).length, 0)
})

// ---------- a yes is for the card that was ticked, as it was shown ----------
const WEB = 'acme/web'
const TWO = { ...SPEC, name: 'Two places', write: [SPEC.write[0], { ...SPEC.write[0], to: '{other}' }], slots: { ...SPEC.slots, other: { picker: 'repos', label: 'Other repository', max: 1 } } }
const sentTo = (t, repo) => JSON.stringify(t.github.calls.filter((c) => c.method !== 'GET' && c.path.includes(repo)).map((c) => c.body ?? ''))
const note = (id, text) => ({ options: { id, text, xPos: 0, yPos: 90, width: 120, height: 60, vectorPath: 'rectangle' }, relationships: { associations: [] } })
/** A recipe built from words with a pull request to each of two public repositories. */
async function twoPlaces({ permission = WEB } = {}) {
  const t = await world({ live: DO, more: WEB, answer: draws })
  t.github.repos.get(WEB).private = false
  const { recipe } = await t.w.service.create(t.ana, t.drive, { recipeId: 'custom', spec: TWO, config: { repo: [REPO], other: [WEB], board: [(await runtimeOf(t)).shareId] } })
  const id = recipe.instanceId
  await t.w.service.activate(t.ana, id)
  // (one standing permission for pull requests at a time: the newest)
  const allow = (repo) => t.w.service.grant(t.ana, id, { kind: 'github.pull_request', scope: { repos: [repo], branchPrefix: specBranch(TWO, id), paths: [OVERVIEW] } })
  if (permission) await allow(permission)
  await t.w.drain()
  const mine = async () => Object.fromEntries((await t.w.service.get(t.ana, id)).waiting.map((c) => [c.target.repo, c]))
  // (without its standing permission a card says why it waits only once it is approved)
  const pressed = async () => { for (const c of Object.values(await mine())) if (!c.why) await assert.rejects(() => t.w.service.decideWrite(t.ana, c.cardId, 'approve'), asks) }
  await pressed()
  const run = async (more, text = 'prod-web') => { (await runtimeOf(t)).nodes.push(note(more, text)); t.w.advance(60 * 1000); await t.w.service.runNow(t.ana, id); await t.w.drain() }
  const yes = (card, by = t.ana, extra = {}) => t.w.service.setRepoSync(by, id, { repoSync: {}, ...ticked(card), ...extra })
  const press = (card, what) => t.w.service.decideWrite(t.ana, card.cardId, what)
  const row = () => t.w.store.instances.findOne({ _id: id })
  return { t, id, mine, run, yes, press, pressed, allow, row }
}

for (const permission of [WEB, null]) {
  test(`two public repositories, ${permission ? 'with' : 'without'} standing permission: one card ticked and approved, the other declined, and nothing ever goes to that one`, async () => {
    const { t, mine, run, yes, press, allow, row } = await twoPlaces({ permission })
    const cards = await mine()
    assert.deepEqual(Object.keys(cards).sort(), [REPO, WEB])
    await yes(cards[REPO])
    assert.deepEqual((await row()).publicYes.map((one) => one.repo), [REPO])
    assert.equal((await press(cards[REPO], 'approve')).state, 'done')
    assert.match(sentTo(t, REPO), /old-jumpbox/)
    await press(cards[WEB], 'decline')
    if (!permission) await allow(WEB)
    await run('n9')
    await run('n10')
    assert.equal(sentTo(t, WEB), '[]')
    // the same drawing is not asked again; another one is, and it goes once somebody says yes to it
    assert.equal((await mine())[WEB], undefined)
    await run('n11', 'spare-gateway')
    assert.equal(sentTo(t, WEB), '[]')
    const again = (await mine())[WEB]
    assert.match(again.why.words, /^acme\/web is public/)
    await yes(again)
    assert.equal((await press(again, 'approve')).state, 'done')
    assert.match(sentTo(t, WEB), /old-jumpbox/)
  })
}

test('a card declined takes the yes for its repository back, and leaves the other one\'s', async () => {
  const { t, mine, run, yes, press, allow, row } = await twoPlaces({ permission: null })
  const cards = await mine()
  for (const repo of [REPO, WEB]) { await yes(cards[repo]); await press(cards[repo], 'approve') }
  await run('n9')
  const next = await mine()
  assert.ok(next[WEB] && !next[WEB].why, 'said yes to: it waits for an approval alone')
  await press(next[WEB], 'decline')
  assert.deepEqual((await row()).publicYes.map((one) => one.repo), [REPO])
  const before = sentTo(t, WEB)
  await allow(WEB)
  await run('n10', 'spare-gateway')
  assert.equal(sentTo(t, WEB), before)
  assert.equal((await mine())[WEB].why.own, true)
})

test('two cards ticked at the same moment are both kept; a card declined at that moment is not', async () => {
  const both = await twoPlaces()
  const cards = await both.mine()
  await Promise.all([both.yes(cards[REPO]), both.yes(cards[WEB])])
  assert.deepEqual((await both.row()).publicYes.map((one) => one.repo).sort(), [REPO, WEB])
  const one = await twoPlaces()
  const now = await one.mine()
  await Promise.allSettled([one.yes(now[WEB]), one.press(now[WEB], 'decline'), one.yes(now[REPO])])
  assert.deepEqual((await one.row()).publicYes.map((yes) => yes.repo), [REPO])
  await assert.rejects(() => one.yes(now[WEB]), changed, 'nor later, from a page that still shows it')
  await one.run('n9')
  assert.equal(sentTo(one.t, WEB), '[]')
})

test('ticked and approved twice, by a double press: it goes once', async () => {
  const { t, mine, yes, press } = await twoPlaces()
  const card = (await mine())[REPO]
  const twice = await Promise.allSettled([0, 1].map(async () => { await yes(card); return press(card, 'approve') }))
  assert.equal(twice.filter((one) => one.status === 'fulfilled').length, 1)
  assert.equal(t.github.repos.get(REPO).pulls.size, 1)
  assert.equal(sentTo(t, WEB), '[]')
})

test('built from words, a page open since before its card changed: the yes is asked again and nothing goes', async () => {
  const t = await world({ live: DO, answer: draws })
  const c = await fromWords(t)
  const [seen] = await c.mine()
  assert.match(seen.why.fact, /\(DigitalOcean\)/)
  await t.connect(BOTH)
  await t.runAll()
  await c.run()
  await assert.rejects(() => c.yes(ticked(seen)), changed)
  await assert.rejects(() => c.yes({ confirmPublic: true, confirmCard: null }), asks, 'a page that says no card')
  await assert.rejects(() => c.yes({ confirmPublic: true, confirmSaid: null }), changed, 'nor what it showed')
  await assert.rejects(() => t.w.service.decideWrite(t.ana, seen.cardId, 'approve'), asks)
  assert.equal((await c.row()).publicYes, undefined)
  assert.equal(t.sent(), '[]')
  const [now] = await c.mine()
  assert.match(now.why.fact, /\(DigitalOcean, Vultr\)/)
  await c.yes(ticked(now))
  assert.equal((await t.w.service.decideWrite(t.ana, now.cardId, 'approve')).state, 'done')
  assert.match(t.sent(), /spare-gateway/)
})

test('mapped by hand, a page open since before its card changed: another cloud, or another slate, is asked again', async () => {
  for (const change of ['cloud', 'slate']) {
    const t = await mapped({ live: DO })
    await t.run()
    const [seen] = await shown(t)
    if (change === 'cloud') await t.draw(BOTH)
    else [...t.w.projects.slates.values()].find((slate) => slate.name === 'Release flow').nodes.push(note(idFor('note:live'), 'Checked against what runs in Vultr'))
    await t.run()
    await assert.rejects(() => t.yes(ticked(seen)), changed, change)
    await assert.rejects(() => t.yes({ repoSync: { on: true }, confirmPublic: true, confirmCard: null }), asks)
    await assert.rejects(() => t.w.service.decideWrite(t.ana, seen.cardId, 'approve'), asks)
    assert.doesNotMatch(t.sent(), /old-jumpbox|spare-gateway|runs in Vultr/)
    await t.yes(ticked((await shown(t))[0]))
    assert.equal((await t.w.service.decideWrite(t.ana, (await shown(t))[0].cardId, 'approve')).state, 'done')
    assert.match(t.sent(), change === 'cloud' ? /spare-gateway/ : /runs in Vultr/)
  }
})

test('an agent says yes for one card with that card\'s words, and asks again when it changed meanwhile', async () => {
  const { t, id, mine, run, yes, pressed, row } = await twoPlaces()
  const agent = agentOf(t)
  const asked = async (extra) => { let found; await assert.rejects(() => t.w.service.setRepoSync(agent, id, { repoSync: {}, confirmPublic: true, ...extra }), (e) => { found = e; return asks(e) }); return found }
  assert.deepEqual((await asked({})).details.cards.length, 2, 'no card named: it is told which ones wait')
  const card = (await mine())[WEB]
  const first = await asked({ confirmCard: card.cardId })
  assert.match(first.message, /^acme\/web is public\. This recipe shows what runs in your cloud \(DigitalOcean\)/)
  await run('n9')
  await pressed()
  const second = await asked({ confirmCard: card.cardId, confirmationId: first.details.confirmationId })
  await asked({ confirmCard: (await mine())[REPO].cardId, confirmationId: second.details.confirmationId })
  const { details } = await asked({ confirmCard: card.cardId })
  await yes((await mine())[WEB], agent, { confirmSaid: null, confirmationId: details.confirmationId })
  assert.deepEqual((await row()).publicYes.map((one) => one.repo), [WEB])
  // in the activity log: to what it was said (the agent is named by the log itself: activity-log-complete.test.mjs)
  const said = t.w.audits.filter((one) => one.action === 'recipe.repo_sync_confirmed').at(-1)
  assert.deepEqual([said.details.mode, said.details.to], ['public', WEB])
  assert.doesNotThrow(() => buildEntry({ scope: 't1', at: new Date(0), via: 'mcp', actor: { kind: 'agent', userId: 'ana' }, ...auditEntry(said) }))
})

test('a card declined while its yes is being kept: no yes is kept, and nothing goes', async () => {
  const { t, mine, run, yes, press, row } = await twoPlaces()
  const card = (await mine())[REPO], { instances } = t.w.store, real = instances.updateOne
  let declined = null
  instances.updateOne = async (query, change, ...more) => {
    if (!declined && change.$set?.publicYes?.length) { declined = press(card, 'decline'); assert.equal((await declined).state, 'declined') }
    return real.call(instances, query, change, ...more)
  }
  try { await assert.rejects(() => yes(card), changed) } finally { instances.updateOne = real }
  assert.ok(declined, 'the decline came in between')
  assert.deepEqual((await row()).publicYes || [], [])
  await run('n9')
  assert.equal(sentTo(t, REPO), '[]')
})

test('the mark of a card changes with its repository, its clouds, its slates and its files, and with nothing else', () => {
  const why = { mapped: true, clouds: ['digitalocean'], slates: [{ shareId: 's1', clouds: ['digitalocean'] }], fact: 'acme/web is public.' }
  const card = { _id: 'c1', target: { repo: REPO }, why, body: { files: [{ path: 'docs/a.mmd', content: 'a' }], from: {} } }
  const said = cardSaid(card)
  for (const [what, other] of Object.entries({
    card: { _id: 'c2' }, repository: { target: { repo: WEB } },
    clouds: { why: { ...why, clouds: ['digitalocean', 'vultr'] } }, slates: { why: { ...why, slates: [{ shareId: 's2', clouds: ['digitalocean'] }] } },
    files: { body: { files: [{ path: 'docs/a.mmd', content: 'b' }], from: {} } },
  })) assert.notEqual(cardSaid({ ...card, ...other }), said, what)
  assert.equal(cardSaid({ ...card, state: 'waiting', at: new Date(), body: { ...card.body, from: { 'docs/a.mmd': { source: 'r1' } } } }), said)
  assert.equal(cardSaid({ ...card, why: { ...why, mapped: false } }), null, 'a card that asks no yes has none')
})

test('a yes is not kept while the repository is private, nor for the next person the recipe runs for', async () => {
  const t = await mapped({ live: DO })
  await t.run()
  const [card] = await shown(t)
  const row = () => t.w.store.instances.findOne({ _id: t.keeperId })
  t.repo.private = true
  await t.yes(ticked(card))
  assert.equal((await row()).publicYes, undefined)
  t.repo.private = false
  await assert.rejects(() => t.w.service.decideWrite(t.ana, card.cardId, 'approve'), asks)
  assert.doesNotMatch(t.sent(), /old-jumpbox/)
  await t.yes(ticked((await shown(t))[0]))
  assert.equal((await row()).publicYes.length, 1)
  t.w.projects.share(t.drive, 'ben', 'manager')
  await t.linkUser('ben')
  await t.w.service.transfer(t.w.person('ben'), t.keeperId)
  assert.equal((await row()).publicYes, undefined)
  await assert.rejects(() => t.yes(ticked(card)), { status: 403 })
})

test('a cloud taken off and put back: the yes stands for it, and not for one more', async () => {
  const { t, mine, run, yes, press } = await twoPlaces({ permission: REPO })
  const card = (await mine())[REPO]
  await yes(card)
  await press(card, 'approve')
  await t.connect([])
  await t.runAll()
  await run('n9')
  await t.connect(DO)
  await t.runAll()
  await run('n10')
  assert.equal((await mine())[REPO], undefined, 'nothing is asked twice')
  await t.connect(BOTH)
  await t.runAll()
  await run('n11')
  assert.match((await mine())[REPO].why.words, /\(DigitalOcean, Vultr\)/)
  assert.doesNotMatch(t.sent(), /spare-gateway/)
})

test('Settings, a page open since before a cloud was connected: the tick is asked again', async () => {
  const t = await world({})
  const before = await t.shownNow()
  assert.equal(before.said, undefined)
  await t.connect(DO)
  await assert.rejects(() => t.sync({ confirmPublic: true, confirmSaid: null }), asks)
  const { said } = await t.shownNow()
  await t.connect(BOTH)
  let asked
  await assert.rejects(() => t.sync({ confirmPublic: true, confirmSaid: said }), (e) => { asked = e.details.said; return asks(e) })
  assert.equal((await t.row()).repoSync?.confirmedPublic ?? null, null)
  assert.equal(asked, (await t.shownNow()).said)
  await t.sync({ confirmPublic: true, confirmSaid: asked })
  assert.ok((await t.row()).repoSync.confirmedPublic.clouds.includes('vultr'))
})

test('a card whose yes cannot be taken back is not declined: it still waits', async () => {
  const { t, mine, yes, press, row } = await twoPlaces()
  const card = (await mine())[WEB]
  await yes(card)
  const { instances } = t.w.store
  const real = instances.updateOne
  instances.updateOne = async (q, update, ...more) => { if (Array.isArray(update.$set?.publicYes)) throw new Error('db down'); return real.call(instances, q, update, ...more) }
  await assert.rejects(() => press(card, 'decline'), /db down/)
  instances.updateOne = real
  assert.ok((await mine())[WEB])
  await press(card, 'decline')
  assert.equal((await mine())[WEB], undefined)
  assert.deepEqual((await row()).publicYes, [])
})
