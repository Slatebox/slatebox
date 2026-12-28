// Living architecture open to anyone with the link, and Request to join a team (owner 2026-12-02):
// a public repository's architecture opens read-only signed out; a private one stays with the team; the
// owner's setting turns it off (or on for private repositories too); the GitHub pages link it with
// ref=github-arch; a viewer may ask to join the team and its owner or admins answer.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fakeCollection } from './project-test-stores.mjs'
import { createProjectAccess } from '../web/app/server/projects/project-access.mjs'
import { resolveSlateRole } from '../web/app/server/methods/slate-role.mjs'
import { openSlateRole } from '../web/app/server/common/slate-open-role.mjs'
import {
  ARCH_REF, architectureSlateUrl, campaignOfRepo, openInSlateboxLine, pageFooter, publicViewMode, repoOpensByLink, viewerBarWords,
} from '../web/app/imports/api/common/architecture-public.mjs'
import { ARCH_STEPS, SIDE_STEPS, sourceFromLocation } from '../web/app/imports/api/common/growth.mjs'
import { archJoinLoginPath, loginDestination } from '../web/app/imports/api/common/login-return.mjs'
import { createGrowthFunnel } from '../web/app/server/growth/funnel-core.mjs'
import { JOIN_LIMITS, createJoinRequests } from '../web/app/server/join-requests/core.mjs'
import { VISIBILITY_MAX_AGE_MS, createPublicView, publicViewOf, repoIsPrivate, repoOfRoleKey } from '../enterprise/server/recipes/public-view.mjs'
import { manifest } from '../enterprise/recipes/github-architecture/manifest.mjs'
import { validate } from '../web/app/server/actions/schema.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

const REPO = 'acme/api'
// what GitHub said of a repository, read at a run a few hours ago
const SEEN = Date.now() - 3 * 3600 * 1000
const PRIVATE = 'acme/secret'
const instance = (over = {}) => ({
  _id: 'ga1',
  recipeId: 'github-architecture',
  state: 'active',
  ownerId: 'owner',
  projectId: 'drive1',
  config: { repos: [REPO, PRIVATE] },
  cursor: { repos: { [REPO]: { sha: 'a', private: false, visibilityAt: SEEN }, [PRIVATE]: { sha: 'b', private: true, visibilityAt: SEEN } } },
  slateMap: {
    [`arch-context/${REPO}`]: 'sCtx',
    [`arch-containers/${REPO}`]: 'sCtr',
    [`arch-components/ctr:${REPO}:web`]: 'sCmp',
    [`arch-context/${PRIVATE}`]: 'sPriv',
    changes: 'sChanges',
    'service-map': 'sMap',
    'status': 'sStatus',
  },
  ...over,
})

test('a public repository\'s views open by link; a private one, the status and What changed never do', () => {
  assert.equal(repoOfRoleKey(`arch-components/cmp:${REPO}:web:auth`), REPO)
  assert.equal(repoOfRoleKey(`api/${REPO}`), REPO)
  assert.equal(repoOfRoleKey('changes'), null)
  const inst = instance()
  for (const id of ['sCtx', 'sCtr', 'sCmp']) assert.equal(publicViewOf(inst, id)?.repo, REPO, id)
  for (const id of ['sPriv', 'sChanges', 'sMap', 'sStatus', 'unknown']) assert.equal(publicViewOf(inst, id), null, id)
  assert.equal(publicViewOf(inst, 'sCtx').indexable, false, 'noindex by default')
  assert.equal(publicViewOf(instance({ config: { repos: [REPO], publicIndex: true } }), 'sCtx').indexable, true)
})

test('the setting: off keeps everything with the team; all opens private repositories; unknown visibility stays closed', () => {
  assert.equal(publicViewMode({}), 'public-repos')
  assert.equal(publicViewMode({ publicView: 'nonsense' }), 'public-repos')
  assert.equal(publicViewOf(instance({ config: { repos: [REPO, PRIVATE], publicView: 'none' } }), 'sCtx'), null)
  assert.equal(publicViewOf(instance({ config: { repos: [REPO, PRIVATE], publicView: 'all' } }), 'sPriv')?.repo, PRIVATE)
  assert.equal(repoOpensByLink('public-repos', null), false)
  assert.equal(repoOpensByLink('all', null), false)
  // not yet scanned with this version: no private flag kept
  assert.equal(publicViewOf(instance({ cursor: { repos: { [REPO]: { sha: 'a' } } } }), 'sCtx'), null)
  // a repository made private at the next run closes it
  assert.equal(publicViewOf(instance({ cursor: { repos: { [REPO]: { sha: 'a', private: true, visibilityAt: SEEN } } } }), 'sCtx'), null)
  // a draft or deleted recipe, another recipe, a repository no longer in the setup: nothing
  assert.equal(publicViewOf(instance({ state: 'draft' }), 'sCtx'), null)
  assert.equal(publicViewOf(instance({ state: 'deleted' }), 'sCtx'), null)
  assert.equal(publicViewOf(instance({ state: 'paused' }), 'sCtx')?.repo, REPO)
  assert.equal(publicViewOf(instance({ recipeId: 'github-mermaid-sync' }), 'sCtx'), null)
  assert.equal(publicViewOf(instance({ config: { repos: [PRIVATE] } }), 'sCtx'), null)
})

test('visibility read long ago, or with no time, counts as not known: the architecture closes (fail closed)', () => {
  const at = Date.parse('2026-12-02T12:00:00Z')
  const seen = (visibilityAt) => instance({ cursor: { repos: { [REPO]: { sha: 'a', private: false, visibilityAt } } } })
  assert.equal(publicViewOf(seen(at - 3600 * 1000), 'sCtx', at)?.repo, REPO)
  assert.equal(publicViewOf(seen(at - VISIBILITY_MAX_AGE_MS + 1000), 'sCtx', at)?.repo, REPO)
  // the nightly run stopped (paused, the App lost the repository, runs failing): closed after a day and a half
  assert.equal(publicViewOf(seen(at - VISIBILITY_MAX_AGE_MS - 1000), 'sCtx', at), null)
  assert.equal(publicViewOf(instance({ state: 'paused', cursor: seen(at - 2 * VISIBILITY_MAX_AGE_MS).cursor }), 'sCtx', at), null)
  // kept before this version (no time), or a time in the future
  assert.equal(publicViewOf(seen(undefined), 'sCtx', at), null)
  assert.equal(publicViewOf(seen(at + 3600 * 1000), 'sCtx', at), null)
  assert.equal(repoIsPrivate(seen(at - VISIBILITY_MAX_AGE_MS - 1000), REPO, at), null)
  // the owner's "all" setting does not reopen a stale private repository either
  assert.equal(publicViewOf(instance({ config: { repos: [PRIVATE], publicView: 'all' }, cursor: { repos: { [PRIVATE]: { private: true, visibilityAt: at - 3 * VISIBILITY_MAX_AGE_MS } } } }), 'sPriv', at), null)
})

test('the manifest offers the setting, defaulting to public repositories only, and no search listing', () => {
  const props = manifest.configSchema.properties
  assert.equal(props.publicView.default, 'public-repos')
  assert.deepEqual(props.publicView.enum, ['public-repos', 'all', 'none'])
  assert.equal(props.publicIndex.default, false)
  assert.equal(validate(manifest.configSchema, { repos: [REPO], publicView: 'none', publicIndex: true }), null)
  assert.notEqual(validate(manifest.configSchema, { repos: [REPO], publicView: 'everyone' }), null)
})

// a world: a drive in team t1 owned by "owner", with one teammate; the slates are the recipe's
function world(inst = instance()) {
  const projects = fakeCollection([{ _id: 'drive1', rootId: 'drive1', parentId: null, ownerId: 'owner', orgId: 't1' }, { _id: 'folder1', rootId: 'drive1', parentId: 'drive1', ownerId: 'owner', orgId: 't1' }])
  const projectAccess = fakeCollection([{ _id: 'g1', projectId: 'drive1', kind: 'team', orgId: 't1', role: 'editor' }])
  const users = fakeCollection([{ _id: 'owner', orgId: 't1' }, { _id: 'mate', orgId: 't1' }, { _id: 'stranger', orgId: null }])
  const instances = fakeCollection([inst])
  const access = createProjectAccess({ projects, projectAccess, users, publicView: createPublicView({ instances }) })
  return { access, instances }
}
const slate = (id) => ({ _id: id, shareId: `share-${id}`, userId: 'owner', orgId: 't1', projectId: 'folder1', options: { isPrivate: true } })

test('signed out, a public repository\'s view opens read-only; a private one asks for sign-in', async () => {
  const { access } = world()
  assert.equal(await access.slateProjectRole(slate('sCtx'), null), 'viewer')
  assert.equal(resolveSlateRole(slate('sCtx'), null, false, [], undefined, await access.slateProjectRole(slate('sCtx'), null)), 'READ')
  assert.equal(await access.slateProjectRole(slate('sPriv'), null), null)
  assert.equal(resolveSlateRole(slate('sPriv'), null, false, [], undefined, null), null)
  assert.equal(await access.slateProjectRole(slate('sChanges'), null), null)
  // a signed-in stranger reads, never edits; the team keeps its own role
  assert.equal(await access.slateProjectRole(slate('sCtx'), { _id: 'stranger' }), 'viewer')
  assert.equal(await access.slateProjectRole(slate('sPriv'), { _id: 'stranger' }), null)
  assert.equal(await access.slateProjectRole(slate('sCtx'), { _id: 'mate' }), 'editor')
  // an API token never reads this way
  assert.equal(await access.slateProjectRole(slate('sCtx'), { _id: 'stranger' }, { token: true }), null)
  // the doors of the team's own parts (chat, comments, transcripts, calls, voice) leave the link out
  assert.equal(await access.slateProjectRole(slate('sCtx'), null, { publicView: false }), null)
  assert.equal(await access.slateProjectRole(slate('sCtx'), { _id: 'stranger' }, { publicView: false }), null)
  assert.equal(await access.slateProjectRole(slate('sCtx'), { _id: 'mate' }, { publicView: false }), 'editor')
  assert.equal((await access.slatePublicView(slate('sCtx')))?.repo, REPO)
  assert.equal(await access.slatePublicView(slate('sPriv')), null)
})

test('the toggle: turned off, the same link refuses at the canvas door', async () => {
  const { access, instances } = world()
  const stores = (row) => ({
    findSlate: async (query) => (query.$or?.some((q) => q.shareId === row.shareId) ? row : null),
    findGrant: async () => null,
    listGrants: async () => [],
    isTeamAdmin: async () => false,
    projectRoleOf: (board, user, options) => access.slateProjectRole(board, user, { linkKey: options?.projectKey ?? null }),
  })
  const opened = await openSlateRole(stores(slate('sCtx')), 'share-sCtx', null)
  assert.equal(opened.accessLevel, 'READ')
  assert.equal(await openSlateRole(stores(slate('sPriv')), 'share-sPriv', null), null)
  await instances.updateOne({ _id: 'ga1' }, { $set: { 'config.publicView': 'none' } })
  assert.equal(await openSlateRole(stores(slate('sCtx')), 'share-sCtx', null), null)
})

test('GitHub page links carry ref=github-arch, the repository only when public, and a quiet footer', () => {
  const url = architectureSlateUrl('https://app.slatebox.com', 'abc123', { repo: 'Acme/API', isPublic: true })
  assert.equal(url, 'https://app.slatebox.com/canvas/abc123?ref=github-arch&utm_campaign=acme.api')
  assert.equal(architectureSlateUrl('https://app.slatebox.com', 'abc123', { repo: PRIVATE, isPublic: false }), 'https://app.slatebox.com/canvas/abc123?ref=github-arch')
  assert.equal(architectureSlateUrl('https://app.slatebox.com', 'bad id', {}), null)
  assert.equal(campaignOfRepo('not a repo'), null)
  assert.match(openInSlateboxLine(url), /^\*\*\[Open in Slatebox ›\]\(https:\/\/app\.slatebox\.com\/canvas\/abc123\?ref=github-arch&utm_campaign=acme\.api\)\*\*/)
  assert.equal(openInSlateboxLine('javascript:alert(1)'), '')
  assert.equal(pageFooter(), '<sub>Diagrams kept by [Slatebox](https://slatebox.com/?ref=github-arch) Living architecture.</sub>')
  // the funnel reads it as a tagged landing from github-arch with the repository as its campaign
  const seen = sourceFromLocation({ search: new URL(url).search, path: '/canvas/abc123' })
  assert.deepEqual([seen.source, seen.campaign, seen.tagged], [ARCH_REF, 'acme.api', true])
  const words = viewerBarWords({ repo: REPO, teamName: 'Acme' })
  assert.equal(words.lead, 'Architecture of acme/api, kept live by Slatebox')
  assert.equal(words.make, 'Make one for your repo (free)')
  assert.equal(words.join, 'Request to join Acme')
  assert.doesNotMatch(JSON.stringify(words), /\bAI\b/)
})

test('signing in to ask returns to the slate, ready to send the request', () => {
  assert.equal(archJoinLoginPath('abc123'), '/login?arch=abc123')
  assert.equal(archJoinLoginPath('../x'), '/login')
  assert.equal(loginDestination(new URLSearchParams('arch=abc123')), '/canvas/abc123?join=1')
  assert.equal(loginDestination(new URLSearchParams('arch=../../evil')), '/')
})

// ---- Request to join ----
function joinWorld({ admit = null, sso = false, now = () => Date.parse('2026-12-02T12:00:00Z') } = {}) {
  const requests = fakeCollection([])
  const users = fakeCollection([
    { _id: 'owner', orgId: 't1', isOrgOwner: true, emails: [{ address: 'o@acme.test' }] },
    { _id: 'admin', orgId: 't1', emails: [{ address: 'a@acme.test' }] },
    { _id: 'member', orgId: 't1', emails: [{ address: 'm@acme.test' }] },
    { _id: 'dev', orgId: null, emails: [{ address: 'dev@example.test' }], profile: { firstName: 'Dev', lastName: 'Eloper' } },
    { _id: 'busy', orgId: 't2', emails: [{ address: 'busy@example.test' }] },
    { _id: 'guest', isAnonymous: true, emails: [{ address: 'guest-1@anonymous.slatebox.invalid' }] },
  ])
  const organizations = fakeCollection([{ _id: 't1', name: 'Acme' }, { _id: 't2', name: 'Other' }])
  const told = []
  const audits = []
  let n = 0
  const core = createJoinRequests({
    requests, users, organizations, now, newId: () => `r${++n}`,
    io: {
      isManager: async (userId, orgId) => orgId === 't1' && ['owner', 'admin'].includes(userId),
      managersOf: async () => ['owner', 'admin'],
      requiresSso: async () => sso,
      admit: async (person, orgId) => {
        if (admit) return admit(person, orgId)
        const done = await users.updateOne({ _id: person._id, orgId: null }, { $set: { orgId } })
        return done.modifiedCount === 1
      },
      notify: async (ids, row) => { told.push({ ids, row }) },
      audit: async (entry) => { audits.push(entry.action) },
    },
  })
  return { core, requests, users, organizations, told, audits }
}

test('join: only an account may ask; members, guests, SSO-required and closed teams are refused', async () => {
  const w = joinWorld()
  await assert.rejects(w.core.request(null, 't1'), { code: 'sign-in' })
  await assert.rejects(w.core.request('guest', 't1'), { code: 'sign-in' })
  await assert.rejects(w.core.request('member', 't1'), { code: 'member' })
  await assert.rejects(w.core.request('busy', 't1'), { code: 'other-team' })
  await assert.rejects(w.core.request('dev', 'nope'), { code: 'closed' })
  await w.organizations.updateOne({ _id: 't1' }, { $set: { joinRequests: 'off' } })
  await assert.rejects(w.core.request('dev', 't1'), { code: 'closed' })
  await assert.rejects(joinWorld({ sso: true }).core.request('dev', 't1'), { code: 'sso' })
  assert.equal(await w.core.state(null, 't2'), 'sign-in')
})

test('join: a request notifies the owner and admins once (no email), asking again answers with the same one', async () => {
  const w = joinWorld()
  const first = await w.core.request('dev', 't1', { via: REPO, note: '  I work on   the API  ' })
  assert.equal(first.status, 'pending')
  const again = await w.core.request('dev', 't1', { via: REPO })
  assert.equal(again.requestId, first.requestId)
  assert.equal(w.told.length, 1)
  assert.deepEqual(w.told[0].ids, ['owner', 'admin'])
  assert.equal(w.told[0].row.note, 'I work on the API')
  assert.equal(w.told[0].row.name, 'Dev Eloper')
  assert.deepEqual(w.audits, ['member.joinRequested'])
  assert.equal(await w.core.state({ _id: 'dev', orgId: null }, 't1'), 'pending')
})

test('join: only managers list and answer; approving makes them a member', async () => {
  const w = joinWorld()
  const { requestId } = await w.core.request('dev', 't1', { via: REPO })
  await assert.rejects(w.core.list('member', 't1'), { code: 'forbidden' })
  await assert.rejects(w.core.decide('member', requestId, 'approve'), { code: 'forbidden' })
  await assert.rejects(w.core.decide('dev', requestId, 'approve'), { code: 'forbidden' })
  const listed = await w.core.list('admin', 't1')
  assert.equal(listed.open, true)
  assert.deepEqual(listed.requests.map((r) => [r.userId, r.email, r.via]), [['dev', 'dev@example.test', REPO]])
  assert.deepEqual(await w.core.decide('admin', requestId, 'approve'), { status: 'approved' })
  assert.equal((await w.users.findOne({ _id: 'dev' })).orgId, 't1')
  assert.deepEqual(await w.core.decide('owner', requestId, 'deny'), { status: 'approved' }, 'answered once')
  assert.deepEqual((await w.core.list('owner', 't1')).requests, [])
  assert.ok(w.audits.includes('member.joinApproved'))
})

test('join: approving someone who joined another team meanwhile does not move them', async () => {
  const w = joinWorld()
  const { requestId } = await w.core.request('dev', 't1')
  await w.users.updateOne({ _id: 'dev' }, { $set: { orgId: 't2' } })
  await assert.rejects(w.core.decide('owner', requestId, 'approve'), { code: 'other-team' })
  assert.equal((await w.users.findOne({ _id: 'dev' })).orgId, 't2')
  const row = await w.requests.findOne({ _id: requestId })
  assert.deepEqual([row.status, row.decidedBy], ['pending', undefined], 'the request still waits')
  assert.ok(!w.audits.includes('member.joinApproved'))
})

test('join: of an approval and a denial at once, the first one counts and the person is in the team or not by it', async () => {
  let w
  let admitted = 0
  // the denial comes while the approval is on its way: it finds the request answered
  let late
  w = joinWorld({ admit: async () => { admitted += 1; late = await w.core.decide('admin', asked, 'deny'); return true } })
  const asked = (await w.core.request('dev', 't1')).requestId
  assert.deepEqual(await w.core.decide('owner', asked, 'approve'), { status: 'approved' })
  assert.deepEqual([admitted, late], [1, { status: 'approved' }])
  assert.equal((await w.requests.findOne({ _id: asked })).status, 'approved')
  assert.ok(!w.audits.includes('member.joinDenied'))
  // the denial was written after the approval had read the request: nobody joins
  const v = joinWorld({ admit: async () => { throw new Error('nobody may join') } })
  const { requestId } = await v.core.request('dev', 't1')
  const read = v.users.findOne
  v.users.findOne = async (...args) => { v.users.findOne = read; await v.core.decide('admin', requestId, 'deny'); return read(...args) }
  assert.deepEqual(await v.core.decide('owner', requestId, 'approve'), { status: 'denied' })
})

test('join: when letting the person in fails, the request waits again', async () => {
  const w = joinWorld({ admit: async () => { throw new Error('the database is away') } })
  const { requestId } = await w.core.request('dev', 't1')
  await assert.rejects(w.core.decide('owner', requestId, 'approve'), /database is away/)
  assert.equal((await w.requests.findOne({ _id: requestId })).status, 'pending')
})

test('join: a denied person waits before asking again; a day and a team are capped; managers can close asking', async () => {
  let at = Date.parse('2026-12-02T12:00:00Z')
  const w = joinWorld({ now: () => at })
  const { requestId } = await w.core.request('dev', 't1')
  assert.deepEqual(await w.core.decide('owner', requestId, 'deny'), { status: 'denied' })
  assert.equal((await w.users.findOne({ _id: 'dev' })).orgId, null)
  await assert.rejects(w.core.request('dev', 't1'), { code: 'denied' })
  at += (JOIN_LIMITS.deniedWaitDays + 1) * 86_400_000
  assert.equal((await w.core.request('dev', 't1')).status, 'pending')
  // a day's requests per person
  for (let i = 0; i < JOIN_LIMITS.perDay; i += 1) await w.requests.insertOne({ _id: `x${i}`, orgId: `o${i}`, userId: 'dev2', status: 'denied', createdAt: new Date(at) })
  await w.users.insertOne({ _id: 'dev2', orgId: null, emails: [{ address: 'd2@example.test' }] })
  await assert.rejects(w.core.request('dev2', 't1'), { code: 'limit' })
  // the switch
  await assert.rejects(w.core.setOpen('member', 't1', false), { code: 'forbidden' })
  assert.deepEqual(await w.core.setOpen('owner', 't1', false), { open: false })
  assert.equal((await w.core.list('owner', 't1')).open, false)
  await w.users.insertOne({ _id: 'dev3', orgId: null, emails: [{ address: 'd3@example.test' }] })
  await assert.rejects(w.core.request('dev3', 't1'), { code: 'closed' })
})

// ---- growth ----
function growthStores() {
  const rows = { events: [], days: [] }
  const coll = (name) => ({
    insertOne: async (doc) => { rows[name].push(doc) },
    updateOne: async (sel, update) => { rows[name].push({ sel, update }) },
    findOne: async () => null,
  })
  return { rows, events: coll('events'), days: coll('days'), people: coll('people') }
}

test('growth: architecture steps are side steps; a visitor with no account is counted by the day only', async () => {
  for (const step of ARCH_STEPS) assert.ok(SIDE_STEPS.includes(step), step)
  const s = growthStores()
  const funnel = createGrowthFunnel({ events: s.events, days: s.days, people: s.people, io: { account: async () => null, state: async () => null }, on: () => true, log: { warn() {} } })
  assert.equal(await funnel.anonymousStep({ step: 'arch-view', kind: 'acme.api', source: ARCH_REF, campaign: 'acme.api' }), true)
  assert.equal(s.rows.events[0].step, 'arch-view')
  assert.equal(s.rows.events[0].source, ARCH_REF)
  assert.equal(s.rows.events[0].kind, 'acme.api')
  assert.equal(s.rows.days.length, 1)
  assert.equal(await funnel.anonymousStep({ step: 'signup', source: ARCH_REF }), false, 'only architecture steps')
  assert.equal(await funnel.anonymousStep({ step: 'arch-view', headers: { dnt: '1' } }), false, 'Do Not Track')
  await funnel.anonymousStep({ step: 'arch-make', source: ARCH_REF, probe: true })
  assert.equal(s.rows.events.at(-1).probe, true)
  assert.equal(s.rows.days.length, 1, 'a probe is never in the counts')
  const off = createGrowthFunnel({ events: s.events, days: s.days, people: s.people, io: {}, on: () => false })
  assert.equal(await off.anonymousStep({ step: 'arch-view' }), false, 'self-hosted: nothing')
})

test('growth: a crawler or headless browser on a Living architecture slate counts nothing, our own probe is kept apart', async () => {
  const s = growthStores()
  const funnel = createGrowthFunnel({ events: s.events, days: s.days, people: s.people, io: { account: async () => null, state: async () => null }, on: () => true, log: { warn() {} } })
  const headless = { 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/143.0.7499.4 Safari/537.36' }
  const crawler = { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' }
  for (const step of ['arch-view', 'arch-make', 'arch-join']) {
    assert.equal(await funnel.anonymousStep({ step, kind: 'acme.api', source: ARCH_REF, headers: headless }), false, `${step}: headless`)
    assert.equal(await funnel.anonymousStep({ step, kind: 'acme.api', source: ARCH_REF, headers: crawler }), false, `${step}: crawler`)
  }
  assert.equal(s.rows.events.length, 0)
  assert.equal(s.rows.days.length, 0)
  // a person's browser still counts, and our own probe (the probe mark in its agent) is recorded, marked, never counted
  assert.equal(await funnel.anonymousStep({ step: 'arch-view', kind: 'acme.api', source: ARCH_REF, headers: { 'user-agent': 'Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/143.0 Safari/537.36' } }), true)
  assert.equal(await funnel.anonymousStep({ step: 'arch-view', kind: 'acme.api', source: ARCH_REF, headers: { 'user-agent': 'Mozilla/5.0 HeadlessChrome/143 slatebox-probe/1' } }), true)
  assert.equal(s.rows.events.length, 2)
  assert.equal(s.rows.events[1].probe, true)
  assert.equal(s.rows.days.length, 1)
})

test('wiring: the canvas shows the bar, signed-out guests are admitted only through the project rule, robots stay noindex', () => {
  const canvas = read('web/app/imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /<ArchitectureViewerBar shareId=\{id\} \/>/)
  const orgs = read('web/app/server/methods/organizations.js')
  assert.match(orgs, /slate\.projectId && await canReadSlate\(null, slate, \{ architectureLink: true \}\)/)
  const startup = read('web/app/server/startup.js')
  // (one read for the robots meta and the shell's viewer bar: architectureViewOf, 2026-12-14)
  assert.match(startup, /return found \? \{ repo: found\.repo, indexable: Boolean\(found\.indexable\), name: slate\.options\?\.name \?\? '' \} : null/)
  assert.match(startup, /if \(archView && !archView\.indexable && \(\(pathType === 'canvas' && !shared\) \|\| pathType === 'present'\)\) \{\n\s+sink\.appendToHead\('<meta name="robots" content="noindex">'\)/)
  const team = read('web/app/imports/ui/components/teams/ManageOrganization.jsx')
  assert.match(team, /<JoinRequestsCard /)
  const run = read('enterprise/recipes/github-architecture/run.mjs')
  assert.match(run, /private: head\.private, visibilityAt: now/)
  const service = read('enterprise/server/recipes/service.mjs')
  assert.match(service, /architectureSlateUrl\(origin\(\), shareId, \{ repo, isPublic: repoIsPrivate\(arch, repo\) === false \}\)/)
})

test('a public view reaches the drawing only: chat, comments, transcripts, calls and voice stay with the team', () => {
  const access = read('web/app/server/common/slate-access.js')
  // strict unless a door asks: no account and no link option is a refusal
  assert.match(access, /export async function canReadSlate\(userId, given, \{ architectureLink = false, projectKey = null, inPage = false \} = \{\}\)/)
  assert.match(access, /if \(!architectureLink && !projectKey\) return false/)
  assert.match(access, /projectRoleFor\(slate, user, \{ publicView: architectureLink, projectKey, inPage \}\)/)
  assert.match(access, /const projectRoleFor = async \(slate, user, \{ publicView = false, projectKey = null, inPage = false \} = \{\}\)/)
  // only the live edits and agent runs of the drawing opt in
  const pubs = read('web/app/server/publications.js')
  const optIns = pubs.match(/canReadSlate\(this\.userId, slate, \{ architectureLink: true\b/g) || []
  assert.equal(optIns.length, 2, 'slateOperationRuns and collaboration only')
  for (const name of ['comments', 'transcripts']) {
    const at = pubs.indexOf(`CONSTANTS.publications.${name}`)
    assert.ok(at > 0, name)
    assert.doesNotMatch(pubs.slice(at, at + 600), /architectureLink/, name)
  }
  for (const file of ['web/app/server/permissions.js', 'web/app/server/voice/meteor.js', 'web/app/server/methods/openai.js']) {
    assert.doesNotMatch(read(file), /architectureLink/, file)
  }
  // a team's call: the strict read, after the open rule's grant
  const daily = read('web/app/server/methods/daily.js')
  assert.match(daily, /if \(!await canReadComments\(user\?\._id \|\| null, await findSlate\(\{ shareId: grant\.shareId \}\), \{ inPage: true \}\)\) \{\n\s+throw new Meteor\.Error\('huddle-forbidden'/)
  // search engines: the present page too
  assert.match(read('web/app/server/startup.js'), /\(pathType === 'present' && !presentation\)/)
})

test('join: asked only from the team\'s own public architecture slate, never by a link alone; unconfirmed email flagged', async () => {
  const meteor = read('web/app/server/join-requests/meteor.js')
  assert.match(meteor, /const found = await publicArchitecture\(options\?\.shareId\)\n\s+if \(!found\?\.org \|\| found\.org\._id !== orgId\) throw/)
  assert.match(meteor, /const via = found\.found\.repo\n/)
  assert.doesNotMatch(meteor, /options\.via/)
  assert.match(meteor, /architecturePublic\.event, clientAddress: \(\) => true \}/)
  const bar = read('web/app/imports/ui/components/ArchitectureViewerBar.jsx')
  assert.doesNotMatch(bar, /auto: true|requestJoin\(\{ auto/)
  assert.doesNotMatch(bar, /useEffect\([^)]*requestJoin/s)
  assert.match(bar, /joinRequests\.request, view\.team\.id, \{ shareId \}/)
  // signed out, the bar never offers to join (review 2026-12-06: it named the team to anyone with the link):
  // asking needs an account first, so no sign-in-then-ask return path is offered from the bar
  assert.doesNotMatch(bar, /archJoinLoginPath|rememberLoginReturn/)
  const w = joinWorld()
  await w.users.updateOne({ _id: 'dev' }, { $set: { 'emails.0.verified': false } })
  await w.core.request('dev', 't1')
  await w.users.insertOne({ _id: 'dev4', orgId: null, emails: [{ address: 'd4@example.test', verified: true }] })
  await w.core.request('dev4', 't1')
  const listed = await w.core.list('owner', 't1')
  assert.deepEqual(listed.requests.map((r) => [r.userId, r.emailVerified]), [['dev', false], ['dev4', true]])
  assert.match(read('web/app/imports/ui/components/teams/JoinRequestsCard.jsx'), /row\.emailVerified \? null : 'email not confirmed'/)
})
