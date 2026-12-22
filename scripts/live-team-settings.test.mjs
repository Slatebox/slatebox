// A team's choices for Slatebox Live (enterprise/server/live/team-settings.mjs, actions live.team.*,
// live.me.*): only the team's owner and admins change them and each change is in the activity log;
// retention 0 writes no transcript; blocked domains and who may start it refuse live.open in the
// team's words; the person's own switch refuses too. Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  TEAM_LIVE_DEFAULTS, applyTeamChange, blockedDomain, createLivePersonSwitch, createLiveSwitches, createLiveTeamSettings, domainOf, mayStart, retentionOf, teamLive,
} from '../enterprise/server/live/team-settings.mjs'
import { createTranscriptWriter } from '../enterprise/server/live/transcripts.mjs'
import { createLiveOpen, LiveError } from '../enterprise/server/live/open.mjs'
import { createLiveStatus } from '../enterprise/server/live/status.mjs'
import { liveActions } from '../enterprise/server/live/actions.mjs'
import { createListenTickets, memoryTicketStore } from '../enterprise/server/live/tickets.mjs'
import { createLiveUsageIo } from '../enterprise/server/live/store.mjs'
import { liveConfig } from '../enterprise/live/config.mjs'
import { LIVE_WORDS, liveMessage } from '../enterprise/common/live/words.mjs'
import { createRegistry } from '../web/app/server/actions/registry.mjs'
// the scopes live.zoom.pairings and live.zoom.unpair need (an agent may list and remove Zoom sign-ins)
const LIVE_SCOPES = ['profile:read', 'profile:write', 'slates:write', 'live:read', 'live:write']
import { audit } from '../web/app/server/audit/recorder.mjs'
import { buildEntry } from '../web/app/server/audit/events.mjs'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'

const NOW = Date.parse('2026-11-29T12:00:00Z')
const TOLD = new Date(NOW - 60_000).toISOString()
const person = (userId) => ({ kind: 'person', userId, tokenId: null, tokenName: null, scopes: [] })
const user = (id, extra = {}) => ({ _id: id, emails: [{ address: `${id}@acme.example`, verified: true }], profile: { name: `${id} Person` }, orgId: 'team1', ...extra })

function world({ live = {}, users: extraUsers = {} } = {}) {
  const users = {
    owner: user('owner', { isOrgOwner: true }),
    admin: user('admin'),
    member: user('member'),
    picked: user('picked'),
    outsider: user('outsider', { orgId: 'team2' }),
    solo: user('solo', { orgId: null }),
    ...extraUsers,
  }
  const orgs = { team1: { _id: 'team1', live }, team2: { _id: 'team2', live: {} } }
  const writes = []
  const admins = new Set(['admin'])
  const isTeamAdmin = async (userId, orgId) => users[userId]?.orgId === orgId && (users[userId].isOrgOwner === true || admins.has(userId))
  const team = createLiveTeamSettings({
    orgs: { get: async (id) => orgs[id] || null, setLive: async (id, value, by) => { writes.push({ id, value, by }); orgs[id] = { ...orgs[id], live: value } } },
    person: async (id) => ({ user: users[id] || null }),
    isTeamAdmin,
    members: async (orgId) => Object.values(users).filter((u) => u.orgId === orgId).map((u) => ({ userId: u._id, name: u.profile.name })),
    offered: async () => ['deepgram-listen', 'openai-transcription', 'whisper-http'],
    config: () => liveConfig({}),
  })
  const switches = createLiveSwitches({ teamOf: async (id) => orgs[id]?.live ?? null, isTeamAdmin, config: () => liveConfig({}) })
  return { users, orgs, writes, team, switches, isTeamAdmin }
}

// live.open over the team's switches (a self-hosted server: no plan in the way)
function opener(w, { protocol = 'deepgram-listen' } = {}) {
  const tickets = createListenTickets({ store: memoryTicketStore(), now: () => NOW })
  return createLiveOpen({
    config: () => liveConfig({}),
    cloud: false,
    io: createLiveUsageIo(createMemoryCollection('liveUsage')),
    person: async (id) => {
      const u = w.users[id] || null
      return { user: u, org: u?.orgId ? { ...w.orgs[u.orgId] } : null, members: 1 }
    },
    findSlate: async () => ({ _id: 'slate-1', shareId: 'share-1', orgId: 'team1' }),
    canEdit: async () => true,
    resolveListen: async () => ({ provider: 'deepgram', connection: { protocol, baseUrl: 'wss://api.deepgram.com/v1/listen', apiKey: 'k', model: 'nova-3' } }),
    tickets,
    switches: w.switches.switches,
    providerAllowed: w.switches.providerAllowed,
    retentionFor: w.switches.retentionFor,
    now: () => NOW,
  })
}
const refused = async (promise) => {
  const error = await promise.then(() => null, (e) => e)
  assert.ok(error instanceof LiveError, `refused with a LiveError, got ${error?.message ?? 'nothing'}`)
  return error
}

test('only the team\'s owner or an admin may change its choices; members read them, outsiders see nothing', async () => {
  const w = world()
  const seen = await w.team.get(person('member'), { orgId: 'team1' })
  assert.equal(seen.manager, false)
  assert.equal(seen.members, undefined, 'a member is not given the team\'s list')
  assert.deepEqual(seen.settings.retentionDays, 30, 'transcripts are kept 30 days by default')
  assert.equal(seen.settings.enabled, true, 'the agent may listen by default')
  const no = await refused(w.team.set(person('member'), { orgId: 'team1', enabled: false }))
  assert.equal(no.status, 403)
  assert.match(no.message, /owner and admins/)
  assert.equal((await refused(w.team.get(person('outsider'), { orgId: 'team1' }))).status, 404)
  assert.equal((await refused(w.team.set(person('outsider'), { orgId: 'team1', enabled: false }))).status, 404)
  assert.equal(w.writes.length, 0)
  const byOwner = await w.team.set(person('owner'), { orgId: 'team1', retentionDays: 7 })
  assert.equal(byOwner.retentionDays, 7)
  const byAdmin = await w.team.set(person('admin'), { orgId: 'team1', enabled: false, blockedDomains: ['Client.Example', '*.rival.example'] })
  assert.equal(byAdmin.settings.enabled, false)
  assert.deepEqual(byAdmin.settings.blockedDomains, ['client.example', 'rival.example'])
  assert.equal(byAdmin.settings.retentionDays, 7, 'what was not named stays')
  assert.equal(byAdmin.manager, true)
  assert.ok(byAdmin.members.some((m) => m.userId === 'picked'))
  assert.deepEqual(w.writes.map((x) => x.by), ['owner', 'admin'])
})

test('a change is checked strictly: retention 0 to 30, whoMayStart, providers this server offers, real domains, members only', async () => {
  const w = world()
  for (const change of [{ retentionDays: 31 }, { retentionDays: -1 }, { retentionDays: 2.5 }, { whoMayStart: 'robots' }, { allowedProviders: ['carrier-pigeon'] }, { blockedDomains: ['not a domain'] }, { blockedDomains: ['localhost'] }, { enabled: 'yes' }]) {
    assert.equal((await refused(w.team.set(person('owner'), { orgId: 'team1', ...change }))).status, 400, JSON.stringify(change))
  }
  assert.equal((await refused(w.team.set(person('owner'), { orgId: 'team1', whoMayStart: 'members', starters: ['outsider'] }))).status, 400, 'only the team\'s members')
  // every offered service ticked is the same as none named
  const all = await w.team.set(person('owner'), { orgId: 'team1', allowedProviders: ['deepgram-listen', 'openai-transcription', 'whisper-http'] })
  assert.deepEqual(all.settings.allowedProviders, [])
  assert.deepEqual(applyTeamChange({}, { allowedProviders: ['whisper-http'] }, { offered: ['deepgram-listen', 'whisper-http'] }).allowedProviders, ['whisper-http'])
  // a stored value that does not fit reads as the default, never as something stricter or looser
  assert.deepEqual({ ...teamLive({ retentionDays: 90, whoMayStart: 'x', blockedDomains: ['ok.example', 'bad'] }), starters: [], allowedProviders: [], blockedDomains: [] }, { ...TEAM_LIVE_DEFAULTS, starters: [], allowedProviders: [], blockedDomains: [] })
  assert.deepEqual([...teamLive({ blockedDomains: ['ok.example', 'bad'] }).blockedDomains], ['ok.example'])
  assert.equal(domainOf('@Partner.Example.'), 'partner.example')
  assert.equal(domainOf('https://x.example'), null)
})

test('each change reaches the activity log as live.settings.changed with its retention (the registry records the spec)', async () => {
  const w = world()
  const written = []
  audit.configure(async (entry) => { written.push(entry) })
  try {
    const registry = createRegistry({ actions: liveActions(() => ({ team: w.team })), scopes: LIVE_SCOPES, logFailure: () => {} })
    const out = await registry.run(person('owner'), 'live.team.set', { orgId: 'team1', retentionDays: 0 })
    assert.equal(out.body.retentionDays, 0)
    await assert.rejects(registry.run(person('member'), 'live.team.set', { orgId: 'team1', retentionDays: 3 }), { status: 403, code: 'forbidden' })
  } finally {
    audit.configure(null)
  }
  assert.equal(written.length, 1, 'one entry, for the change that was made')
  assert.equal(written[0].action, 'live.settings.changed')
  assert.deepEqual(written[0].target, { type: 'team', id: 'team1' })
  assert.equal(written[0].orgId, 'team1')
  assert.deepEqual(written[0].details, { retentionDays: 0 })
  // and the log keeps it (only allowed details, no words of a call)
  const kept = buildEntry({ ...written[0], scope: 'team1', at: new Date(NOW), via: 'app', actor: { kind: 'person', userId: 'owner' } })
  assert.equal(kept.details.retentionDays, 0)
})

test('retention 0 writes no transcript; the strictest team and the server\'s most win', async () => {
  const lines = createMemoryCollection('liveTranscripts')
  assert.equal(createTranscriptWriter({ collection: lines, sessionId: 's1', slateId: 'slate-1', retentionDays: 0, runId: 'r' }), null, 'no writer at all')
  const w = world({ live: { retentionDays: 0 } })
  const prepared = await opener(w).prepare({ surface: 'call.listen', userId: 'member', slateId: 'slate-1' })
  assert.equal(prepared.retentionDays, 0, 'the session is told: keep none')
  // the person's team keeps 7, the slate's team (another) keeps 3: 3; the server's most bounds both
  assert.equal(retentionOf([{ retentionDays: 7 }, { retentionDays: 3 }], liveConfig({})), 3)
  assert.equal(retentionOf([{ retentionDays: 30 }], liveConfig({}, { retentionDays: 5 })), 5)
  assert.equal(retentionOf([], liveConfig({})), 30, 'no team: the server\'s default')
  const kept = world({ live: { retentionDays: 14 } })
  assert.equal((await opener(kept).prepare({ surface: 'call.listen', userId: 'member', slateId: 'slate-1' })).retentionDays, 14)
  const writer = createTranscriptWriter({ collection: lines, sessionId: 's2', slateId: 'slate-1', orgId: 'team1', retentionDays: 14, runId: 'r', now: () => NOW })
  assert.equal(await writer.add({ final: true, text: 'We ship Friday.', speakerLabel: 'Speaker 1', t0: 0, t1: 900 }), true)
  assert.equal(await writer.add({ final: false, text: 'We ship', speakerLabel: 'Speaker 1', t0: 0, t1: 400 }), false, 'never a partial result')
  const row = await lines.findOne({ sessionId: 's2' })
  assert.equal(row.expiresAt.getTime(), NOW + 14 * 86400_000)
})

test('blocked domains refuse live.open in the team\'s words: the meeting link, Zoom hosts and participants\' emails', async () => {
  const w = world({ live: { blockedDomains: ['client.example'] } })
  const live = opener(w)
  const error = await refused(live.open(person('member'), { shareId: 'share-1', source: 'device', toldAt: TOLD, meetingLink: 'https://meet.client.example/abc-defg' }))
  assert.equal(error.code, 'blocked-domain')
  assert.equal(error.status, 403)
  assert.equal(error.message, LIVE_WORDS.selfHost.blockedDomain)
  assert.equal(error.message, liveMessage('blocked-domain', { cloud: true }), 'the same words in both editions')
  assert.doesNotMatch(error.message, /client\.example/, 'the refusal does not repeat the team\'s list')
  // another call is fine; so is a look-alike name that is not under the domain
  assert.ok((await live.open(person('member'), { shareId: 'share-1', source: 'device', toldAt: TOLD, meetingLink: 'https://meet.google.com/abc-defg-hij' })).ticket)
  assert.ok((await live.open(person('member'), { shareId: 'share-1', source: 'device', toldAt: TOLD, meetingLink: 'https://notclient.example/x' })).ticket)
  // the Zoom paths name hosts and emails
  assert.equal(blockedDomain({ blockedDomains: ['client.example'] }, { emails: ['dana@Sales.Client.Example'] }), 'client.example')
  assert.equal(blockedDomain({ blockedDomains: ['client.example'] }, { hosts: ['client.example'] }), 'client.example')
  assert.equal(blockedDomain({ blockedDomains: ['client.example'] }, { emails: ['dana@example.com'] }), null)
  const off = await w.switches.switches({ user: w.users.member, org: w.orgs.team1, slate: null, emails: ['x@client.example'] })
  assert.deepEqual(off, { code: 'blocked-domain' })
})

test('whoMayStart is enforced: admins only, or the members picked (owners and admins always may)', async () => {
  const admins = world({ live: { whoMayStart: 'admins' } })
  assert.equal((await refused(opener(admins).open(person('member'), { shareId: 'share-1', source: 'device', toldAt: TOLD }))).code, 'not-starter')
  assert.ok((await opener(admins).open(person('admin'), { shareId: 'share-1', source: 'device', toldAt: TOLD })).ticket)
  assert.ok((await opener(admins).open(person('owner'), { shareId: 'share-1', source: 'device', toldAt: TOLD })).ticket)
  const picked = world({ live: { whoMayStart: 'members', starters: ['picked'] } })
  const live = opener(picked)
  const no = await refused(live.open(person('member'), { shareId: 'share-1', source: 'device', toldAt: TOLD }))
  assert.equal(no.code, 'not-starter')
  assert.equal(no.message, LIVE_WORDS.selfHost.notStarter)
  assert.ok((await live.open(person('picked'), { shareId: 'share-1', source: 'device', toldAt: TOLD })).ticket)
  assert.ok((await live.open(person('admin'), { shareId: 'share-1', source: 'device', toldAt: TOLD })).ticket)
  // a slate of the team, opened by someone outside it: the team's rule holds there too
  assert.equal((await refused(live.open(person('outsider'), { shareId: 'share-1', source: 'device', toldAt: TOLD }))).code, 'not-starter')
  // the session checks again at hello, and every minute
  assert.equal((await live.prepare({ surface: 'call.listen', userId: 'member', slateId: 'slate-1' })).code, 'not-starter')
  assert.equal((await live.allowed({ userId: 'member', slateId: 'slate-1' })).code, 'not-starter')
  assert.equal(mayStart({ whoMayStart: 'members', starters: ['picked'] }, { userId: 'picked' }), true)
  assert.equal(mayStart({ whoMayStart: 'admins' }, { userId: 'x', admin: true, member: false }), false, 'an admin of another team is not one of this team')
})

test('the team turned listening off, a provider it does not allow, or the person\'s own switch: refused, also in live.status', async () => {
  const off = world({ live: { enabled: false } })
  const error = await refused(opener(off).open(person('member'), { shareId: 'share-1', source: 'device', toldAt: TOLD }))
  assert.equal(error.code, 'team-off')
  assert.match(error.message, /Team settings/)
  const allowed = world({ live: { allowedProviders: ['whisper-http'] } })
  assert.equal((await refused(opener(allowed).open(person('member'), { shareId: 'share-1', source: 'device', toldAt: TOLD }))).code, 'provider-blocked')
  assert.ok((await opener(allowed, { protocol: 'whisper-http' }).open(person('member'), { shareId: 'share-1', source: 'device', toldAt: TOLD })).ticket)
  // the person's own switch
  const w = world()
  const setOffs = []
  const me = createLivePersonSwitch({ person: async (id) => ({ user: w.users[id] }), setOff: async (id, value) => { setOffs.push([id, value]); w.users[id] = { ...w.users[id], liveListenOff: value || undefined } } })
  assert.deepEqual(await me.get(person('member')), { listenInMyCalls: true })
  await me.set(person('member'), { listenInMyCalls: false })
  assert.deepEqual(setOffs, [['member', true]])
  assert.deepEqual(await me.get(person('member')), { listenInMyCalls: false })
  assert.equal((await refused(opener(w).open(person('member'), { shareId: 'share-1', source: 'device', toldAt: TOLD }))).code, 'person-off')
  assert.equal((await refused(me.set(person('member'), { listenInMyCalls: 'no' }))).status, 400)
  // live.status says it before anyone clicks Listen
  const status = createLiveStatus({
    config: () => liveConfig({}), cloud: false, io: createLiveUsageIo(createMemoryCollection('u')),
    person: async (id) => ({ user: off.users[id], org: off.orgs.team1, members: 1 }), switches: off.switches.switches, findSlate: async () => ({ _id: 'slate-1', orgId: 'team1' }),
  })
  const said = await status.status(person('member'), { shareId: 'share-1' })
  assert.equal(said.available, false)
  assert.equal(said.code, 'team-off')
})

test('a team\'s call settings are changed by its owner or admin now', async () => {
  // isTeamAdmin is the one rule (server/common/team-person.js managesTeam): someone off a school's roster may still
  // carry the flag in the class team they held
  const team = createLiveTeamSettings({
    orgs: { get: async (id) => ({ _id: id, live: null }), setLive: async () => { throw new Error('no write') } },
    person: async (id) => ({ user: { _id: id, orgId: 'team1', isOrgOwner: true, profile: {} } }),
    isTeamAdmin: async () => false,
    config: () => liveConfig({}),
  })
  await assert.rejects(team.set({ kind: 'person', userId: 'left-teacher' }, { orgId: 'team1', enabled: false }), (e) => e.status === 403)
})
