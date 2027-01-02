// Team from a shared slate (2026-12-10): when a second, different person is live on a slate, its OWNER gets a one-time
// card ("2 people worked on this together. Add them to your team and keep it in a project.") listing who is live now;
// Add to my team invites them (they join when they accept; a guest after signing up), Start a project with this slate
// makes a project and moves the slate in. Ask Slatebox and an outside agent (team.fromSlate, preview then confirm) do
// the same. Pure eligibility core, the service on fakes, the funnel steps, the registry declarations, the copy, and the
// privacy line: growthTogether stays identity-free.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import {
  CARD_KEEP_MS, CARD_STEPS, LIVE_MS, LIVE_TTL_MINUTES, NOTE_EVERY_MS, FromSlateProblem, cardEligible, createSlateLive, createTeamFromSlate,
  defaultTeamName, ensureFromSlateIndexes, othersLive, projectName,
} from '../web/app/server/teams/from-slate-core.mjs'
import { TOGETHER_COPY, doneWords, personLine, shouldAsk, ASK_EVERY_MS } from '../web/app/imports/api/common/together-card.mjs'
import { SIDE_STEPS, TOGETHER_CARD_STEPS } from '../web/app/imports/api/common/growth.mjs'
import { createGrowthFunnel } from '../web/app/server/growth/funnel-core.mjs'
import { usSpelling } from '../web/app/imports/api/common/us-spelling.mjs'
import { matchChatIntent } from '../web/app/imports/api/common/chat-intents/index.mjs'
import { routeChatIntent } from '../web/app/imports/api/common/chat-intents/route.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const T0 = Date.parse('2026-12-10T12:00:00Z')

// a small in-memory stand-in for a raw Mongo collection
const get = (doc, path) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), doc)
function matches(doc, filter) {
  return Object.entries(filter).every(([path, want]) => {
    const have = get(doc, path)
    if (want && typeof want === 'object' && !(want instanceof Date)) {
      if ('$gt' in want) return have instanceof Date && have.valueOf() > want.$gt.valueOf()
      if ('$in' in want) return want.$in.includes(have)
      if ('$exists' in want) return (have !== undefined) === want.$exists
    }
    return have === want
  })
}
function collection() {
  const rows = new Map()
  const indexes = []
  return {
    rows,
    indexes,
    async findOne(filter) { return structuredClone([...rows.values()].find((d) => matches(d, filter)) ?? null) },
    find(filter, options = {}) {
      return { toArray: async () => [...rows.values()].filter((d) => matches(d, filter)).slice(0, options.limit ?? 1e9).map((d) => structuredClone(d)) }
    },
    async updateOne(filter, update, options = {}) {
      let doc = [...rows.values()].find((d) => matches(d, filter))
      let upserted = 0
      if (!doc) {
        if (!options.upsert) return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0 }
        doc = { _id: filter._id }
        for (const [k, v] of Object.entries(update.$setOnInsert || {})) doc[k] = structuredClone(v)
        rows.set(doc._id, doc)
        upserted = 1
      }
      for (const [k, v] of Object.entries(update.$set || {})) doc[k] = structuredClone(v)
      return { matchedCount: upserted ? 0 : 1, modifiedCount: upserted ? 0 : 1, upsertedCount: upserted }
    },
    async createIndex(spec, options) { indexes.push({ spec, options }) },
  }
}

const owner = { _id: 'own1', profile: { firstName: 'Ana', lastName: 'Ruiz' }, orgId: 'org1' }
const member = { _id: 'mem1', profile: { firstName: 'Bo', lastName: 'Lee' }, emails: [{ address: 'bo@example.com' }] }
const guest = { _id: 'gst1', isAnonymous: true, profile: {} }
const staff = { _id: 'stf1', profile: { firstName: 'Sam' }, emails: [{ address: 'sam@slatebox.com', verified: true }] }
const probe = { _id: 'prb1', profile: { firstName: 'Probe' }, firstTouch: { probe: true } }
const staffCheck = (account) => account?.emails?.[0]?.address?.endsWith('@slatebox.com') === true

function harness({ accounts = [owner, member, guest, staff, probe], liveRows = null, team = { orgId: 'org1', name: 'Ana\'s team', canInvite: true }, slate = {}, multi = true } = {}) {
  let clock = T0
  const cards = collection()
  const live = collection()
  const funnel = []
  const invites = []
  const projects = []
  const moves = []
  const invitations = []
  const byId = new Map(accounts.map((a) => [a._id, a]))
  const theSlate = { _id: 'sl1', shareId: 'share1', userId: 'own1', options: { name: 'Launch plan' }, projectId: null, ...slate }
  const presence = createSlateLive({ live, now: () => clock })
  const service = createTeamFromSlate({
    stores: { cards },
    io: {
      slate: async (shareId) => (shareId === theSlate.shareId ? theSlate : null),
      account: async (id) => byId.get(id) ?? null,
      accounts: async (ids) => new Map(ids.filter((id) => byId.has(id)).map((id) => [id, byId.get(id)])),
      staffCheck: async () => staffCheck,
      rows: async (slateId) => (liveRows ? liveRows : presence.rows(slateId)),
      team: async () => team,
      multi: async () => multi,
      makeTeam: async (who, name) => { team = { orgId: 'orgNew', name, canInvite: true }; return 'orgNew' },
      invite: async ({ orgId, user, invitedBy, slateId }) => {
        invites.push({ orgId, userId: user._id, invitedBy, slateId })
        invitations.push({ _id: `inv-${user._id}`, orgId, userId: user._id, invitedBy, slateId })
        return user._id === 'already' ? 'member' : 'new'
      },
      openInvitation: async ({ userId, invitedBy, slateId }) => invitations.find((row) => row.userId === userId && row.invitedBy === invitedBy && row.slateId === slateId) ?? null,
      teamName: async (orgId) => (orgId === 'org1' ? 'Ana\'s team' : 'Team'),
      createProject: async (principal, { name }) => { projects.push({ by: principal.userId, name }); return { projectId: 'p1', name } },
      moveSlate: async (principal, shareId, projectId) => { moves.push({ by: principal.userId, shareId, projectId }) },
      funnel: (ownerId, step) => { funnel.push({ ownerId, step }) },
      now: () => clock,
    },
  })
  const arrive = (userId, key, isGuest = false) => presence.note({ slateId: 'sl1', personKey: key, userId, guest: isGuest })
  return { service, cards, live, funnel, invites, projects, moves, presence, arrive, tick: (ms) => { clock += ms }, now: () => clock }
}
const as = (userId) => ({ kind: 'person', userId })

// --- the pure eligibility core ---

test('eligibility: the slate\'s owner only, a saved account, never staff or our probes', () => {
  const slate = { userId: 'own1' }
  const others = [{ id: 'mem1', kind: 'member', name: 'Bo Lee' }]
  assert.deepEqual(cardEligible({ viewer: owner, slate, others, now: T0 }), { show: true, reason: null, first: true })
  assert.equal(cardEligible({ viewer: member, slate, others, now: T0 }).reason, 'not-owner')
  assert.equal(cardEligible({ viewer: { _id: 'own1', isAnonymous: true }, slate, others, now: T0 }).reason, 'guest-owner')
  assert.equal(cardEligible({ viewer: owner, slate, others, staff: true, now: T0 }).reason, 'staff')
  assert.equal(cardEligible({ viewer: { ...owner, firstTouch: { probe: true } }, slate, others, now: T0 }).reason, 'probe')
  assert.equal(cardEligible({ viewer: owner, slate, others: [], now: T0 }).reason, 'alone')
  assert.equal(cardEligible({ viewer: null, slate, others, now: T0 }).reason, 'none')
})

test('eligibility: once per slate; a reload soon after shows it again, then never; dismissed, added or project is done', () => {
  const slate = { userId: 'own1' }
  const others = [{ id: 'mem1' }]
  const shown = { state: 'shown', shownAt: new Date(T0) }
  assert.deepEqual(cardEligible({ viewer: owner, slate, card: shown, others, now: T0 + 60_000 }), { show: true, reason: null, first: false })
  assert.equal(cardEligible({ viewer: owner, slate, card: shown, others, now: T0 + CARD_KEEP_MS + 1 }).reason, 'seen')
  for (const state of ['dismissed', 'added', 'project']) assert.equal(cardEligible({ viewer: owner, slate, card: { state, shownAt: new Date(T0) }, others, now: T0 }).reason, 'done')
})

test('who is live, as the owner sees them: one per account, the owner, staff, probes and disabled accounts left out, a guest is "Guest"', () => {
  const accounts = new Map([owner, member, guest, staff, probe, { _id: 'off1', isDisabled: true, profile: { firstName: 'Off' } }].map((a) => [a._id, a]))
  const rows = [
    { _id: 'sl1:a', userId: 'gst1' }, { _id: 'sl1:b', userId: 'mem1' }, { _id: 'sl1:c', userId: 'mem1' }, { _id: 'sl1:d', userId: 'own1' },
    { _id: 'sl1:e', userId: 'stf1' }, { _id: 'sl1:f', userId: 'prb1' }, { _id: 'sl1:g', userId: 'off1' }, { _id: 'sl1:h', userId: null },
    { _id: 'sl1:i', userId: 'gone' },
  ]
  const people = othersLive({ ownerId: 'own1', rows, accounts, isStaff: staffCheck })
  assert.deepEqual(people, [
    { id: 'mem1', kind: 'member', name: 'Bo Lee' },
    { id: 'gst1', kind: 'guest', name: 'Guest' },
    { id: null, kind: 'guest', name: 'Guest' },
  ])
  // never an email address or a key
  assert.doesNotMatch(JSON.stringify(people), /@|sl1:/)
})

test('live presence: a row per person per slate, written at most once a minute, read for LIVE_MS, gone after LIVE_TTL_MINUTES', async () => {
  const h = harness()
  assert.equal(await h.arrive('mem1', 'key-bo'), true)
  assert.equal(await h.arrive('mem1', 'key-bo'), false, 'a second tab within the minute writes nothing')
  h.tick(NOTE_EVERY_MS)
  assert.equal(await h.arrive('mem1', 'key-bo'), true)
  assert.equal(h.live.rows.size, 1)
  const [row] = h.live.rows.values()
  assert.deepEqual(Object.keys(row).sort(), ['_id', 'at', 'guest', 'slateId', 'userId'])
  assert.doesNotMatch(row._id, /key-bo/, 'the key is stored one-way')
  assert.equal((await h.presence.rows('sl1')).length, 1)
  h.tick(LIVE_MS + 1)
  assert.equal((await h.presence.rows('sl1')).length, 0, 'gone from the slate after LIVE_MS')
  const live = collection()
  const cards = collection()
  await ensureFromSlateIndexes({ live, cards })
  assert.deepEqual(live.indexes[0], { spec: { at: 1 }, options: { expireAfterSeconds: LIVE_TTL_MINUTES * 60 } })
  assert.ok(cards.indexes[0].options.expireAfterSeconds > 0)
  assert.equal(await createSlateLive({ live, now: () => T0 }).note({ slateId: '', personKey: 'k' }), false)
})

// --- the service ---

test('the owner\'s card: shows when a second person is live, writes its row once and counts together-card-shown once', async () => {
  const h = harness()
  assert.deepEqual(await h.service.card(as('own1'), 'share1'), { view: 'none', reason: 'alone' })
  await h.arrive('own1', 'key-ana')
  await h.arrive('mem1', 'key-bo')
  await h.arrive('gst1', 'key-guest', true)
  const card = await h.service.card(as('own1'), 'share1')
  assert.deepEqual(card, { view: 'owner', count: 3, people: [{ kind: 'member', name: 'Bo Lee' }, { kind: 'guest', name: 'Guest' }], addTeam: true })
  assert.deepEqual(h.funnel, [{ ownerId: 'own1', step: 'together-card-shown' }])
  assert.equal(h.cards.rows.get('sl1').state, 'shown')
  // a reload soon after: the card again, not counted again
  h.tick(60_000)
  assert.equal((await h.service.card(as('own1'), 'share1')).view, 'owner')
  assert.equal(h.funnel.length, 1)
  // later visits: never again
  h.tick(CARD_KEEP_MS)
  await h.arrive('mem1', 'key-bo')
  assert.deepEqual(await h.service.card(as('own1'), 'share1'), { view: 'none', reason: 'seen' })
})

test('the card is the owner\'s: a member on someone else\'s slate sees nothing; Dismiss is never again for that slate', async () => {
  const h = harness()
  await h.arrive('mem1', 'key-bo')
  assert.deepEqual(await h.service.card(as('mem1'), 'share1'), { view: 'none' })
  await assert.rejects(h.service.dismiss(as('mem1'), 'share1'), (e) => e instanceof FromSlateProblem && e.status === 403)
  assert.deepEqual(await h.service.dismiss(as('own1'), 'share1'), { dismissed: true })
  assert.deepEqual(await h.service.card(as('own1'), 'share1'), { view: 'none', reason: 'done' })
  assert.equal(h.funnel.length, 0, 'dismissed before it showed: not counted as shown')
  // (a slate that is not there: no card, as on any slate that has none for them; the canvas has nothing to say about it)
  assert.deepEqual(await h.service.card(as('own1'), 'nope'), { view: 'none' })
})

test('staff and probes: a staff owner never gets the card, and staff or probes on the slate are never people to add', async () => {
  const h = harness({ accounts: [owner, member, guest, staff, probe, { ...staff, _id: 'own1' }] })
  await h.arrive('mem1', 'key-bo')
  assert.deepEqual(await h.service.card(as('own1'), 'share1'), { view: 'none', reason: 'staff' })
  const k = harness()
  await k.arrive('stf1', 'key-sam')
  await k.arrive('prb1', 'key-probe')
  assert.deepEqual(await k.service.card(as('own1'), 'share1'), { view: 'none', reason: 'alone' })
  assert.equal(k.funnel.length, 0)
})

test('Add to my team: an invitation each, bound to this slate; they join when they accept; counted together-card-added', async () => {
  const h = harness()
  await h.arrive('mem1', 'key-bo')
  await h.arrive('gst1', 'key-guest', true)
  await h.presence.note({ slateId: 'sl1', personKey: 'visitor-without-account', userId: null, guest: true })
  const done = await h.service.run(as('own1'), 'share1', { team: true, project: false })
  assert.deepEqual(done.people, [
    { kind: 'member', name: 'Bo Lee', state: 'invited' },
    { kind: 'guest', name: 'Guest', state: 'invited' },
    { kind: 'guest', name: 'Guest', state: 'no-account' },
  ])
  assert.deepEqual(done.team, { name: 'Ana\'s team', made: false })
  assert.deepEqual(h.invites.map((i) => [i.orgId, i.userId, i.invitedBy, i.slateId]), [['org1', 'mem1', 'own1', 'sl1'], ['org1', 'gst1', 'own1', 'sl1']])
  assert.deepEqual(h.funnel, [{ ownerId: 'own1', step: 'together-card-added' }])
  assert.equal(h.cards.rows.get('sl1').state, 'added')
  assert.match(doneWords(done), /Invited 2 people to Ana's team\. They join when they accept\. Ask the guest here to sign up, then add them\./)
})

test('the guest\'s side: invited from this slate, they see "Join Ana\'s team"; never an automatic join', async () => {
  const h = harness()
  await h.arrive('gst1', 'key-guest', true)
  assert.deepEqual(await h.service.card(as('gst1'), 'share1'), { view: 'none' }, 'no invitation yet: nothing')
  await h.service.run(as('own1'), 'share1', { team: true })
  const view = await h.service.card(as('gst1'), 'share1')
  assert.deepEqual(view, { view: 'guest', owner: 'Ana', team: 'Ana\'s team', invitationId: 'inv-gst1', saved: false })
  assert.equal(TOGETHER_COPY.guestTitle(view.owner), 'Join Ana\'s team to keep working here')
  // the service never joins anyone: it only asks the teams core for an invitation
  const core = read('web/app/server/teams/from-slate-core.mjs')
  assert.doesNotMatch(core, /joinUpdate|\.accept\(|teams\.\$push|isOrgOwner:/)
  const glue = read('web/app/server/teams/from-slate-meteor.js')
  assert.match(glue, /teamsCore\.invite\(\{ orgId, user, invitedBy \}\)/)
  assert.doesNotMatch(glue, /teamsCore\.accept|joinUpdate/)
})

test('no team yet: the owner\'s own team is made, named after them; a team they cannot invite to is refused', async () => {
  const h = harness({ team: null })
  await h.arrive('mem1', 'key-bo')
  const done = await h.service.run(as('own1'), 'share1', { team: true })
  assert.deepEqual(done.team, { name: 'Ana\'s team', made: true })
  assert.equal(h.invites[0].orgId, 'orgNew')
  assert.equal(defaultTeamName({ profile: {} }), 'My team')
  const k = harness({ team: { orgId: 'org1', name: 'Big Co', canInvite: false } })
  await k.arrive('mem1', 'key-bo')
  await assert.rejects(k.service.run(as('own1'), 'share1', { team: true }), (e) => e.status === 403 && e.code === 'cannot_invite')
  const alone = harness()
  await assert.rejects(alone.service.run(as('own1'), 'share1', { team: true }), (e) => e.status === 409 && e.code === 'no_one_here')
})

test('Start a project with this slate: a project named after the slate, the slate moved in, counted together-card-project', async () => {
  const h = harness()
  const done = await h.service.run(as('own1'), 'share1', { team: false, project: true })
  assert.deepEqual(done.project, { projectId: 'p1', name: 'Launch plan', made: true })
  assert.deepEqual(h.projects, [{ by: 'own1', name: 'Launch plan' }])
  assert.deepEqual(h.moves, [{ by: 'own1', shareId: 'share1', projectId: 'p1' }])
  assert.deepEqual(h.funnel, [{ ownerId: 'own1', step: 'together-card-project' }])
  assert.equal(h.cards.rows.get('sl1').state, 'project')
  const k = harness({ slate: { projectId: 'pOld' } })
  const again = await k.service.run(as('own1'), 'share1', { team: false, project: true })
  assert.deepEqual(again.project, { projectId: 'pOld', name: null, made: false })
  assert.equal(k.projects.length, 0)
  assert.equal(projectName({ options: { name: '  ' } }), 'Our project')
})

test('preview (team.fromSlate mode preview, Ask Slatebox\'s card): the owner only, saves nothing, counts nothing', async () => {
  const h = harness()
  await h.arrive('mem1', 'key-bo')
  const plan = await h.service.plan(as('own1'), 'share1', { team: true, project: true })
  assert.deepEqual(plan, { shareId: 'share1', count: 2, people: [{ kind: 'member', name: 'Bo Lee' }], team: { name: 'Ana\'s team', make: false, canInvite: true }, project: { name: 'Launch plan', inProject: false } })
  assert.equal(h.invites.length + h.projects.length + h.funnel.length + h.cards.rows.size, 0)
  await assert.rejects(h.service.plan(as('mem1'), 'share1'), (e) => e.status === 403)
  await assert.rejects(h.service.run({ kind: 'agent', userId: 'mem1' }, 'share1', { team: true }), (e) => e.status === 403)
  // a dismissed card does not stop an explicit ask
  await h.service.dismiss(as('own1'), 'share1')
  assert.equal((await h.service.plan(as('own1'), 'share1')).people.length, 1)
})

// --- privacy: the growth signal stays identity-free ---

test('privacy: growthTogether is not widened; live presence is its own short-lived collection, read owner-only', () => {
  const core = read('web/app/server/teams/from-slate-core.mjs')
  const glue = read('web/app/server/teams/from-slate-meteor.js')
  // code, not comments (the comments name it to say it is left alone)
  const code = (source) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '')
  for (const source of [core, glue]) assert.doesNotMatch(code(source), /growthTogether|togetherRooms/)
  // together-core.mjs still keeps one hash at most, no account, no name
  const together = read('web/app/server/growth/together-core.mjs')
  assert.doesNotMatch(code(together), /userId|profile|slateLive/)
  // the room token calls feed both: the growth signal with the key only, the presence with the account
  const collaborators = read('web/app/server/methods/collaborators.js')
  assert.match(collaborators, /growthArrive\(\{ slateId: String\(access\.slateId\), personKey, member: Boolean\(user && !user\.isAnonymous\)(, userId: user\?\._id \|\| null)? \}\)/)
  // the account (for adoption's agent-made slates opened) never reaches the together signal: it gets the key only
  const growthGlue = code(read('web/app/server/growth/meteor.js'))
  const arrive = growthGlue.slice(growthGlue.indexOf('export function growthArrive'), growthGlue.indexOf('export function growthAgentSlateMade'))
  assert.match(arrive, /together\.arrive\(\{ slateId, personKey, member \}\)/)
  assert.doesNotMatch(arrive, /together\.arrive\(arrival\)|together\.arrive\([^)]*userId/)
  assert.match(collaborators, /slateLive\.note\(\{ slateId: String\(access\.slateId\), personKey, userId: user\?\._id \|\| null, guest: !\(user && !user\.isAnonymous\) \}\)/)
  // rate-limited
  assert.match(glue, /DDPRateLimiter\.addRule\(\{ type: 'method', name: togetherCard, connectionId/)
  assert.match(glue, /DDPRateLimiter\.addRule\(\{ type: 'method', name: fromSlate, connectionId/)
})

// --- the funnel steps ---

test('funnel: together-card-shown, -added and -project are side steps, counted per slate for the owner, no kind', async () => {
  assert.deepEqual([...TOGETHER_CARD_STEPS], ['together-card-shown', 'together-card-added', 'together-card-project'])
  assert.deepEqual(Object.values(CARD_STEPS), [...TOGETHER_CARD_STEPS])
  for (const step of TOGETHER_CARD_STEPS) assert.ok(SIDE_STEPS.includes(step), step)
  const bumps = []
  const growth = createGrowthFunnel({
    events: { insertOne: async (e) => { bumps.push(e) } },
    days: { updateOne: async (filter) => { bumps.push(filter) } },
    people: { findOne: async ({ _id }) => (_id === 'own1' ? { _id, source: 'direct', campaign: null } : null), updateOne: async () => ({ modifiedCount: 1 }) },
    io: { account: async () => ({ createdAt: new Date(T0) }), state: async () => null },
    on: () => true,
    now: () => T0,
    log: { warn() {} },
  })
  assert.equal(await growth.step({ userId: 'own1', step: 'together-card-shown' }), true)
  assert.equal(await growth.step({ userId: 'own1', step: 'together-card-added' }), true)
  assert.equal(await growth.step({ userId: 'own1', step: 'together-card-project' }), true)
  assert.equal(await growth.step({ userId: 'nobody', step: 'together-card-shown' }), false)
  const stepsSeen = JSON.stringify(bumps)
  for (const step of TOGETHER_CARD_STEPS) assert.ok(stepsSeen.includes(step), step)
  assert.doesNotMatch(stepsSeen, /sl1|share1|Bo Lee/)
})

// --- the registry, Ask Slatebox and the copy ---

test('team.fromSlate: owner action with preview and confirm, an MCP tool and an HTTP route; team.togetherCard is the page\'s own', async () => {
  const { teamFromSlate, teamTogetherCard } = await import('../web/app/server/actions/team-from-slate.mjs')
  assert.equal(teamFromSlate.id, 'team.fromSlate')
  assert.equal(teamFromSlate.confirm, true)
  assert.deepEqual(teamFromSlate.modes, ['save', 'preview'])
  assert.equal(teamFromSlate.tool.name, 'team_from_slate')
  assert.deepEqual(teamFromSlate.mounts.http, { method: 'POST', path: '/slates/{shareId}/team', operationId: 'teamFromSlate' })
  assert.deepEqual(teamFromSlate.principals, ['person', 'agent'])
  assert.equal(teamTogetherCard.mounts.http, null)
  assert.deepEqual(teamTogetherCard.principals, ['person', 'guest'])
  const { createAppRegistry } = await import('../web/app/server/actions/index.mjs')
  const ids = createAppRegistry().list().map((a) => a.id)
  assert.ok(ids.includes('team.fromSlate') && ids.includes('team.togetherCard'))
})

test('Ask Slatebox: "add everyone here to my team" and "make a project for this" show the same card; drawing asks never match', () => {
  for (const said of ['add everyone here to my team', 'Please add them to my team.', 'invite the people on this slate to our team', 'make a team with everyone here'])
    assert.deepEqual([matchChatIntent(said, { shareId: 's' })?.intent, matchChatIntent(said, { shareId: 's' })?.card, matchChatIntent(said, { shareId: 's' })?.actionId], ['team.fromSlate', 'together-team', 'team.fromSlate'], said)
  for (const said of ['make a project for this', 'start a project with this slate', 'keep this slate in a project'])
    assert.deepEqual([routeChatIntent(said, { shareId: 's' })?.match?.intent, routeChatIntent(said, { shareId: 's' })?.match?.args?.focus], ['team.project', 'project'], said)
  for (const said of ['draw a team org chart', 'make a project plan', 'add a note for my team', 'invite people', 'make a project timeline for this quarter'])
    assert.notEqual(matchChatIntent(said, { shareId: 's' })?.card, 'together-team', said)
  const cards = read('web/app/imports/ui/components/chat-cards/index.jsx')
  assert.match(cards, /'together-team': TogetherTeamChatCard/)
})

test('copy: the card\'s words as asked, US spelling, "agent" never "AI", no pricing or upgrade words', () => {
  assert.equal(`${TOGETHER_COPY.title(2)} ${TOGETHER_COPY.body}`, '2 people worked on this together. Add them to your team and keep it in a project.')
  assert.equal(TOGETHER_COPY.addTeam, 'Add to my team')
  assert.equal(TOGETHER_COPY.project, 'Start a project with this slate')
  assert.equal(TOGETHER_COPY.guest, 'Guest')
  assert.equal(TOGETHER_COPY.askSignUp, 'Ask them to sign up')
  assert.deepEqual(personLine({ kind: 'guest' }), { name: 'Guest', note: 'Ask them to sign up' })
  assert.deepEqual(personLine({ kind: 'member', name: 'Bo Lee' }), { name: 'Bo Lee', note: '' })
  const words = Object.values(TOGETHER_COPY).map((v) => (typeof v === 'function' ? v('Ana') : v))
  words.push(doneWords({ people: [{ state: 'invited' }], team: { name: 'Ana\'s team' }, project: { made: true, name: 'Launch plan' } }))
  const ui = ['web/app/imports/ui/components/TogetherTeamCard.jsx', 'web/app/imports/ui/components/TogetherCardDock.jsx', 'web/app/imports/ui/components/chat-cards/TogetherTeamChatCard.jsx', 'web/app/imports/api/common/chat-intents/team.mjs'].map(read).join('\n')
  for (const text of [...words, ui]) {
    assert.equal(usSpelling(text), text, 'US spelling')
    assert.doesNotMatch(text, /\bAI\b/)
    assert.doesNotMatch(text, /\b(?:upgrade|pricing|price|subscribe|subscription|per seat)\b|\$\d/i)
    assert.doesNotMatch(text, /\b(?:Pro|Business|Plus|Premium)\b/)
  }
})

test('the canvas asks only while someone else is here, at most once a minute, and stops once answered', () => {
  assert.equal(shouldAsk({ signedIn: true, othersHere: 1, now: T0 }), true)
  assert.equal(shouldAsk({ signedIn: false, othersHere: 1, now: T0 }), false)
  assert.equal(shouldAsk({ signedIn: true, othersHere: 0, now: T0 }), false)
  assert.equal(shouldAsk({ signedIn: true, othersHere: 2, done: true, now: T0 }), false)
  assert.equal(shouldAsk({ signedIn: true, othersHere: 1, lastAskAt: T0, now: T0 + ASK_EVERY_MS - 1 }), false)
  assert.equal(shouldAsk({ signedIn: true, othersHere: 1, lastAskAt: T0, now: T0 + ASK_EVERY_MS }), true)
  const mount = read('web/app/imports/ui/components/MainPaper.jsx')
  assert.match(mount, /<TogetherCardDock \/>/)
})

// --- review fixes (2026-12-10) ---
test('Add to my team again (card, Ask Slatebox, an agent): together-card-added counts once per slate', async () => {
  const h = harness()
  await h.arrive('own1', 'k-own'); await h.arrive('mem1', 'k-mem')
  await h.service.run({ userId: 'own1' }, 'share1', { team: true })
  await h.service.run({ userId: 'own1' }, 'share1', { team: true })
  await h.service.run({ userId: 'own1' }, 'share1', { team: false, project: true })
  await h.service.run({ userId: 'own1' }, 'share1', { team: true, project: true })
  assert.deepEqual(h.funnel.map((f) => f.step), ['together-card-added', 'together-card-project'])
})

test('one team per person on this server: refused before a team is made, nothing invited', async () => {
  const h = harness({ team: null, multi: false })
  await h.arrive('own1', 'k-own'); await h.arrive('mem1', 'k-mem')
  await assert.rejects(h.service.run({ userId: 'own1' }, 'share1', { team: true }), (error) => error instanceof FromSlateProblem && error.code === 'teams_off')
  assert.equal(h.invites.length, 0)
  assert.equal(h.funnel.length, 0)
})

test('two owner tabs racing the first card: a duplicate key on the upsert is the same answer', async () => {
  const h = harness()
  await h.arrive('own1', 'k-own'); await h.arrive('mem1', 'k-mem')
  const original = h.cards.updateOne
  h.cards.updateOne = async () => { throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 }) }
  const answer = await h.service.card({ userId: 'own1' }, 'share1')
  h.cards.updateOne = original
  assert.equal(answer.view, 'owner')
  assert.equal(h.funnel.length, 0)
})

// --- second review (2026-12-10): never offer a button that always fails ---
test('one team per person on this server: the card and the preview offer the project only (addTeam false)', async () => {
  const h = harness({ multi: false })
  await h.arrive('own1', 'k-own'); await h.arrive('mem1', 'k-mem')
  const answer = await h.service.card({ userId: 'own1' }, 'share1')
  assert.equal(answer.view, 'owner')
  assert.equal(answer.addTeam, false)
  const plan = await h.service.plan({ userId: 'own1' }, 'share1', { team: true })
  assert.equal(plan.team.canInvite, false)
})

test('a team member without the invite permission: addTeam false; an admin or an owner with no team: true', async () => {
  const noInvite = harness({ team: { orgId: 'org1', name: 'Ana\'s team', canInvite: false } })
  await noInvite.arrive('own1', 'k-own'); await noInvite.arrive('mem1', 'k-mem')
  assert.equal((await noInvite.service.card({ userId: 'own1' }, 'share1')).addTeam, false)
  const admin = harness()
  await admin.arrive('own1', 'k-own'); await admin.arrive('mem1', 'k-mem')
  assert.equal((await admin.service.card({ userId: 'own1' }, 'share1')).addTeam, true)
  const noTeam = harness({ team: null })
  await noTeam.arrive('own1', 'k-own'); await noTeam.arrive('mem1', 'k-mem')
  assert.equal((await noTeam.service.card({ userId: 'own1' }, 'share1')).addTeam, true)
})
