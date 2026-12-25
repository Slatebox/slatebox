// Signing in inside Zoom, after review (enterprise/server/live/zoom/sign-in.mjs): a code says which
// account it signs Zoom in as before anything is used or saved; the pairing is kept, and logged, only
// once the sign-in was allowed (after the team's single sign-on rules); an account covered by its
// team's single sign-on is never offered a code; the person sees, and can end, every pairing (in
// Zoom, in Profile, and as an agent over /api/v1, never making one); a password change and single
// sign-on taking sessions away end pairings for good. Plus: live.status is off, not waiting, when
// listening is off; the copy promises only what works. Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { liveConfig } from '../enterprise/live/config.mjs'
import { createLiveStatus } from '../enterprise/server/live/status.mjs'
import { createLiveUsageIo } from '../enterprise/server/live/store.mjs'
import { createZoomLinks } from '../enterprise/server/live/zoom/streams.mjs'
import { createPendingPairs, createZoomCodes, createZoomSignIn, pairIdOf, wrapChangePassword } from '../enterprise/server/live/zoom/sign-in.mjs'
import { sealAppContext } from '../enterprise/server/live/zoom/app-context.mjs'
import { liveActions } from '../enterprise/server/live/actions.mjs'
import { LiveError } from '../enterprise/server/live/open.mjs'
import { forgetThisZoom, zoomSignIn } from '../enterprise/client/live/zoom-panel-model.mjs'
import { inviteState, pairingLines } from '../enterprise/client/live/live-ui-model.mjs'
import { SETTINGS_WORDS, ZOOM_WORDS } from '../enterprise/common/live/words.mjs'
import { onCredentialsRevoked, revokeCredentials } from '../web/app/server/sso/accounts.mjs'
import { createRegistry } from '../web/app/server/actions/registry.mjs'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'

const NOW = Date.parse('2026-11-30T15:00:00Z')
const SECRET = 'zoom-client-secret'
const APP = { clientId: 'cid', clientSecret: SECRET }
const owner = { _id: 'owner1', emails: [{ address: 'owner@example.com', verified: true }] }
const mallory = { _id: 'mallory1', emails: [{ address: 'mallory@example.com', verified: true }] }
const person = (userId) => ({ kind: 'person', userId })
const context = (claims = {}, at = NOW) => sealAppContext({ typ: 'meeting', uid: 'zoomOwner', mid: 'm', ts: at, exp: at + 5 * 60_000, ...claims }, SECRET)
const refusal = async (promise, code) => {
  let caught = null
  await assert.rejects(promise, (error) => {
    assert.ok(error instanceof LiveError, String(error))
    assert.equal(error.code, code)
    caught = error
    return true
  })
  return caught
}

function rig({ users = { owner1: owner, mallory1: mallory }, teamSso = async () => false } = {}) {
  let now = NOW
  const links = createZoomLinks(createMemoryCollection('liveZoomLinks'), { now: () => now })
  const codes = createZoomCodes(createMemoryCollection('liveZoomCodes'), { now: () => now })
  let n = 0
  const service = createZoomSignIn({
    app: async () => APP, zoomOn: async () => ({ panel: true, rtms: true }), links, codes,
    user: async (id) => users[id] || null, teamSso, now: () => now, random: (max) => (n++ * 5) % max,
  })
  const pair = async (input) => {
    const out = await service.signIn({ ...input, confirm: true })
    await service.paired(out)
    return out
  }
  return { service, links, codes, pair, tick: (ms) => { now += ms }, at: () => now }
}

// ---------- 1. Someone else's code ----------

test('a typed code first says which account it signs Zoom in as; nothing is used or saved until Continue', async () => {
  const r = rig()
  const theirs = await r.service.signInCode(person('mallory1'))
  // typed into the owner's Zoom: the panel is told whose account it is, and nothing happened yet
  const asked = await refusal(r.service.signIn({ appContext: context(), code: theirs.code }), 'confirm-account')
  assert.deepEqual(asked.details, { email: 'mallory@example.com' })
  assert.equal(asked.message, 'This signs Zoom in as mallory@example.com. Continue?')
  assert.deepEqual(await r.links.signInUsers('zoomOwner'), [], 'not paired')
  // Cancel: the code still works for the person it belongs to; Continue uses it
  const out = await r.service.signIn({ appContext: context(), code: theirs.code, confirm: true })
  assert.deepEqual(out, { userId: 'mallory1', pair: { zoomUserId: 'zoomOwner', accountId: null } })
  // the sign-in itself saves nothing: only paired(), once Meteor allowed the sign-in
  assert.deepEqual(await r.links.signInUsers('zoomOwner'), [])
  await r.service.paired(out)
  assert.deepEqual(await r.links.signInUsers('zoomOwner'), ['mallory1'])
})

test('the panel asks Continue? with the account\'s email, and sends confirm only on Continue', async () => {
  const calls = []
  const sdk = { getAppContext: async () => ({ context: 'sealed' }) }
  const login = async (o) => {
    calls.push(o)
    if (!o.zoomPanel.confirm) throw Object.assign(new Error('x'), { error: 'confirm-account', reason: ZOOM_WORDS.signInConfirm('mallory@example.com'), details: { email: 'mallory@example.com' } })
  }
  const first = await zoomSignIn({ sdk, login, code: 'ABCD-EFGH' })
  assert.deepEqual(first, { ok: false, code: 'confirm-account', message: 'This signs Zoom in as mallory@example.com. Continue?', email: 'mallory@example.com' })
  assert.deepEqual(await zoomSignIn({ sdk, login, code: 'ABCD-EFGH', confirm: true }), { ok: true })
  assert.deepEqual(calls, [{ zoomPanel: { appContext: 'sealed', code: 'ABCD-EFGH' } }, { zoomPanel: { appContext: 'sealed', code: 'ABCD-EFGH', confirm: true } }])
  // a sign-in by Zoom alone never carries confirm
  await zoomSignIn({ sdk, login: async (o) => { calls.push(o) }, confirm: true })
  assert.deepEqual(calls.at(-1), { zoomPanel: { appContext: 'sealed' } })
  // the panel always says who is signed in, and offers Not you?
  assert.equal(ZOOM_WORDS.signedInAs('owner@example.com'), 'Signed in as owner@example.com')
  assert.equal(ZOOM_WORDS.notYou, 'Not you? Sign out and forget this Zoom')
  const panel = await readFile(new URL('../enterprise/client/live/ZoomPanel.jsx', import.meta.url), 'utf8')
  assert.match(panel, /data-zoom-panel-who/)
  assert.match(panel, /data-zoom-panel-confirm/)
})

test('Not you? forgets this Zoom user\'s pairing (whichever account) and signs out, even if forgetting fails', async () => {
  const r = rig()
  const theirs = await r.service.signInCode(person('mallory1'))
  await r.pair({ appContext: context(), code: theirs.code })
  await r.links.link('zoomOther', 'mallory1', null, { signIn: true })
  assert.equal((await r.service.signIn({ appContext: context() })).userId, 'mallory1')
  assert.deepEqual(await r.service.forgetZoom(person('mallory1'), { appContext: context() }), { forgotten: true })
  await refusal(r.service.signIn({ appContext: context() }), 'not-paired')
  assert.deepEqual(await r.links.signInUsers('zoomOther'), ['mallory1'], 'another Zoom user\'s pairing stays')
  await refusal(r.service.forgetZoom(person('mallory1'), { appContext: 'not-sealed' }), 'not-in-zoom')

  const steps = []
  const sdk = { getAppContext: async () => ({ context: 'sealed' }) }
  assert.deepEqual(await forgetThisZoom({ sdk, call: async (m, i) => { steps.push([m, i]) }, logout: async () => { steps.push('logout') } }), { ok: true })
  assert.deepEqual(steps, [['live.zoom.forget', { appContext: 'sealed' }], 'logout'])
  steps.length = 0
  assert.deepEqual(await forgetThisZoom({ sdk, call: async () => { throw new Error('down') }, logout: async () => { steps.push('logout') } }), { ok: false })
  assert.deepEqual(steps, ['logout'])
  // someone else goes on: unsaved changes are asked about first, and a no keeps everything as it was
  steps.length = 0
  assert.deepEqual(await forgetThisZoom({ sdk, call: async (m) => { steps.push(m) }, logout: async () => { steps.push('logout') }, mayGo: async () => { steps.push('asked'); return false } }), { stayed: true })
  assert.deepEqual(steps, ['asked'])
  steps.length = 0
  assert.deepEqual(await forgetThisZoom({ sdk, call: async (m) => { steps.push(m) }, logout: async () => { steps.push('logout') }, mayGo: async () => { steps.push('asked'); return true } }), { ok: true })
  assert.deepEqual(steps, ['asked', 'live.zoom.forget', 'logout'])
  // the panel: a hand-on (forget), asked once, and on a no it stays
  const panel = await readFile(new URL('../enterprise/client/live/ZoomPanel.jsx', import.meta.url), 'utf8')
  const notMe = panel.split('async function notMe()')[1].split('\n  }\n')[0]
  assert.match(notMe, /const leave = \(\) => signOutHere\(\{ forget: true, asked: true \}\)/)
  assert.match(notMe, /forgetThisZoom\(\{[^}]*logout: leave, mayGo: mayLeave \}\)/)
  assert.match(notMe, /\.catch\(async \(\) => \(\(await mayLeave\(\)\) \? leave\(\) : \{ stayed: true \}\)\)/)
  assert.match(notMe, /if \(out\?\.stayed\)/)
  assert.doesNotMatch(notMe, /signOutHere\)/)
})

// ---------- 2. Ending a pairing ----------

test('Profile and agents list this account\'s pairings (never the Zoom user\'s id) and remove one or all', async () => {
  const r = rig()
  await r.links.link('zoomA', 'owner1', 'acct', { signIn: true })
  await r.links.link('zoomB', 'owner1', null, { signIn: true })
  await r.links.link('zoomC', 'mallory1', null, { signIn: true })
  await r.links.link('zoomD', 'owner1', null) // the Zoom card's link: not a sign-in
  const { pairings } = await r.service.pairings(person('owner1'))
  assert.deepEqual(pairings.map((p) => p.id).sort(), [pairIdOf('zoomA'), pairIdOf('zoomB')].sort())
  assert.doesNotMatch(JSON.stringify(pairings), /zoomA|zoomB|acct/)
  assert.equal(pairings[0].pairedAt, new Date(NOW).toISOString())
  assert.equal(pairings[0].until, new Date(NOW + 90 * 86400_000).toISOString())
  assert.deepEqual(await r.service.unpair(person('owner1'), { id: pairIdOf('zoomA') }), { removed: 1 })
  assert.deepEqual(await r.links.signInUsers('zoomA'), [])
  assert.deepEqual(await r.links.usersOf('zoomA'), ['owner1'], 'the Zoom link itself stays')
  // someone else's pairing is not yours to remove
  await refusal(r.service.unpair(person('owner1'), { id: pairIdOf('zoomC') }), 'not_found')
  assert.deepEqual(await r.links.signInUsers('zoomC'), ['mallory1'])
  assert.deepEqual(await r.service.unpair(person('owner1'), { all: true }), { removed: 1 })
  assert.deepEqual((await r.service.pairings(person('owner1'))).pairings, [])
  // Profile's lines
  const lines = pairingLines([{ id: 'abc', pairedAt: '2026-11-30T15:00:00Z', until: '2027-02-28T15:00:00Z' }, { id: '' }], { locale: 'en-US' })
  assert.deepEqual(lines, [{ id: 'abc', text: 'A Zoom account, paired Nov 30, 2026, until Feb 28, 2027' }])
  assert.equal(SETTINGS_WORDS.zoomPairings, 'Signed in inside Zoom')
  const profile = await readFile(new URL('../enterprise/client/live/LiveProfile.jsx', import.meta.url), 'utf8')
  assert.match(profile, /<ZoomPairings \/>/)
})

test('agents list and remove Zoom sign-ins over /api/v1 (profile scopes); no route makes a code or a pairing', async () => {
  const calls = []
  const zoom = {
    pairings: async (p) => { calls.push(['pairings', p.kind]); return { pairings: [{ id: 'abc', pairedAt: null, until: null }] } },
    unpair: async (p, i) => { calls.push(['unpair', p.kind, i]); return { removed: 1 } },
  }
  const actions = liveActions(() => ({ zoom }))
  const registry = createRegistry({ actions, scopes: ['profile:read', 'profile:write', 'slates:write', 'live:read', 'live:write'], logFailure: () => {} })
  const byId = Object.fromEntries(actions.map((a) => [a.id, a]))
  for (const id of ['live.zoom.signInCode', 'live.zoom.forget', 'live.zoom.prepare']) assert.ok(!byId[id].mounts.http, `${id}: no /api/v1 route`)
  assert.equal(byId['live.zoom.unpair'].audit.action, 'live.zoom.unpaired')
  assert.equal(byId['live.zoom.forget'].audit.action, 'live.zoom.unpaired')
  const agent = { kind: 'agent', userId: 'owner1', tokenId: 't1', tokenName: 'A token', scopes: ['profile:read', 'profile:write'] }
  const listed = await registry.run(agent, 'live.zoom.pairings', {})
  assert.deepEqual(listed.body.pairings, [{ id: 'abc', pairedAt: null, until: null }])
  await registry.run(agent, 'live.zoom.unpair', { all: true })
  assert.deepEqual(calls.at(-1), ['unpair', 'agent', { id: null, all: true }])
  // a token without the scope is refused
  await assert.rejects(registry.run({ ...agent, scopes: ['slates:read'] }, 'live.zoom.pairings', {}), { status: 403, code: 'insufficient_scope' })
  // nothing named: refused
  await assert.rejects(registry.run(agent, 'live.zoom.unpair', {}), { status: 400 })
  // a token can never get a code that signs someone in
  await assert.rejects(registry.run(agent, 'live.zoom.signInCode', {}), { status: 403, code: 'session_required' })
})

test('a password change ends every pairing; the password is changed either way', async () => {
  const forgot = []
  const handlers = { changePassword: async function change() { return { passwordChanged: true } } }
  assert.equal(wrapChangePassword(handlers, async (userId) => { forgot.push(userId) }), true)
  assert.equal(wrapChangePassword(handlers, async () => {}), false, 'wrapped once')
  assert.deepEqual(await handlers.changePassword.call({ userId: 'owner1' }, 'old', 'new'), { passwordChanged: true })
  assert.deepEqual(forgot, ['owner1'])
  // a wrong old password: nothing forgotten, the refusal passes through
  const refusing = { changePassword: async () => { throw new Error('Incorrect password') } }
  wrapChangePassword(refusing, async (userId) => { forgot.push(userId) })
  await assert.rejects(refusing.changePassword.call({ userId: 'owner1' }), /Incorrect password/)
  assert.deepEqual(forgot, ['owner1'])
  // forgetting failed: the change still stands
  const flaky = { changePassword: async () => ({ passwordChanged: true }) }
  wrapChangePassword(flaky, async () => { throw new Error('db') })
  assert.deepEqual(await flaky.changePassword.call({ userId: 'owner1' }), { passwordChanged: true })
  assert.equal(wrapChangePassword({}, async () => {}), false, 'no such method')
})

// ---------- 3. The team's single sign-on ----------

test('an account its team\'s single sign-on covers is never given a code, and a code for it pairs nothing', async () => {
  const covered = new Set(['owner1'])
  const r = rig({ teamSso: async (user) => covered.has(user?._id) })
  await refusal(r.service.signInCode(person('owner1')), 'team-sso')
  assert.equal(ZOOM_WORDS.signInTeamSso, 'Your team signs in with single sign-on. Use Sign in here.')
  // the team turned Require single sign-on on after the code was made: refused before Continue
  covered.delete('owner1')
  const { code } = await r.service.signInCode(person('owner1'))
  covered.add('owner1')
  await refusal(r.service.signIn({ appContext: context(), code }), 'team-sso')
  await refusal(r.service.signIn({ appContext: context(), code, confirm: true }), 'team-sso')
  assert.deepEqual(await r.links.signInUsers('zoomOwner'), [])
  // and a pairing made before the team required it never signs in by Zoom alone
  await r.links.link('zoomOwner', 'owner1', null, { signIn: true })
  await refusal(r.service.signIn({ appContext: context() }), 'team-sso')
})

test('the pairing is kept only once Meteor allowed the sign-in: a refused attempt (the team\'s rules) drops it', () => {
  const pending = createPendingPairs()
  const connection = { id: 'c1' }
  const entry = { userId: 'owner1', pair: { zoomUserId: 'zoomOwner', accountId: null } }
  pending.hold(connection, entry)
  // validateLoginAttempt refused (Require single sign-on): Accounts.onLoginFailure
  pending.refused({ type: 'zoomPanel', connection })
  assert.equal(pending.allowed({ type: 'zoomPanel', connection, user: { _id: 'owner1' } }), null)
  // allowed: Accounts.onLogin hands it over once
  pending.hold(connection, entry)
  assert.equal(pending.allowed({ type: 'password', connection, user: { _id: 'owner1' } }), null, 'another way in takes nothing')
  assert.deepEqual(pending.allowed({ type: 'zoomPanel', connection, user: { _id: 'owner1' } }), entry)
  assert.equal(pending.allowed({ type: 'zoomPanel', connection, user: { _id: 'owner1' } }), null, 'once')
  // a different account signed in on that connection: nothing kept
  pending.hold(connection, entry)
  assert.equal(pending.allowed({ type: 'zoomPanel', connection, user: { _id: 'mallory1' } }), null)
  // the handler no longer saves or logs anything itself
  return readFile(new URL('../enterprise/server/live/meteor.js', import.meta.url), 'utf8').then((src) => {
    const handler = src.slice(src.indexOf("registerLoginHandler('zoomPanel'"), src.indexOf('Accounts.onLogin(async (attempt)'))
    assert.doesNotMatch(handler, /links\.link|zoomSignedIn\?\.\(|paired\(/)
  })
})

// ---------- 4. Single sign-on taking sessions away ----------

test('single sign-on taking the sessions away forgets every pairing for good: the next single sign-on brings none back', async () => {
  const users = { owner1: { ...owner } }
  const r = rig({ users })
  const { code } = await r.service.signInCode(person('owner1'))
  await r.pair({ appContext: context(), code })
  const off = onCredentialsRevoked((userId) => r.links.forgetSignIn(userId))
  try {
    const removed = []
    const store = { updateAsync: async () => {}, removeAsync: async (q) => { removed.push(q) } }
    r.tick(1000)
    users.owner1.services = { sso: { revokedAt: new Date(r.at()) } }
    await revokeCredentials({ apiTokens: store, loginLinks: store, apiLinks: store, passkeys: store }, 'owner1', r.at())
    // the next single sign-on clears revokedAt: the old pairing stays gone
    delete users.owner1.services
    await refusal(r.service.signIn({ appContext: context({}, r.at()) }), 'not-paired')
    assert.deepEqual((await r.service.pairings(person('owner1'))).pairings, [])
    // a hook that fails never stops the revocation
    const offBad = onCredentialsRevoked(() => { throw new Error('down') })
    await revokeCredentials({ apiTokens: store, loginLinks: store, apiLinks: store, passkeys: store }, 'owner1', r.at())
    offBad()
    assert.ok(removed.length >= 6)
  } finally {
    off()
  }
})

// ---------- 5 and 7. What it says ----------

test('live.status says invite off, not waiting, while listening is off on the server', async () => {
  const make = (settings, stored = null) => createLiveStatus({
    config: () => liveConfig(settings, stored), cloud: true, io: createLiveUsageIo(createMemoryCollection('liveUsage')), now: () => NOW,
    person: async () => ({ user: owner, org: null, members: 1 }),
  })
  const off = await make({ live: { zoom: { pilot: ['owner1'], installUrl: 'https://marketplace.zoom.us/apps/abc' } } }, { on: false }).status(person('owner1'))
  assert.equal(off.code, 'turned-off')
  assert.deepEqual(off.zoom, { rtms: false, panel: false, import: false, invite: 'off', installUrl: null })
})

test('the copy promises only what works: pick a slate; a call open in a Chrome or Edge tab; the + menu entry hides with Listen to a call', async () => {
  assert.doesNotMatch(ZOOM_WORDS.inviteReady, /this slate/)
  assert.match(ZOOM_WORDS.inviteReady, /pick a slate/)
  assert.match(ZOOM_WORDS.inviteFallbackHint, /Chrome or Edge tab/)
  assert.equal(inviteState({ zoom: { invite: 'waiting' }, cloud: true }).fallback.hint, ZOOM_WORDS.inviteFallbackHint)
  const entry = await readFile(new URL('../enterprise/client/live/ZoomInviteEntry.jsx', import.meta.url), 'utf8')
  const button = await readFile(new URL('../enterprise/client/live/ListenButton.jsx', import.meta.url), 'utf8')
  assert.match(button, /display: \{ xs: 'none', md: 'grid' \}/)
  assert.match(entry, /breakpoints\.up\('md'\)/)
  const docs = await readFile(new URL('../docs/live.md', import.meta.url), 'utf8')
  assert.doesNotMatch(docs, /never signs them in as you/)
})
