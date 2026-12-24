// Admin-only and owner-scoped Meteor methods, run as Meteor runs them (posture-1213 coverage P2-1: these guards
// were pinned as source text or not at all). The sweep loads every server file server/main.js imports, finds
// each captured method whose body names an administrator check, and calls it as a signed-in person who is not
// an administrator: it must refuse with its denial and write nothing. ADMIN_METHODS lists them with an input
// that passes each method's own argument checks, so the refusal is the guard's and no other; a method that
// gains an administrator check must be added here. Each guard has a mutation in meteor-mutations.test.mjs
// that takes it out and must turn this file red. Then behavior cases for owner-scoped methods: users.delete,
// excalidraw.fetchShare, workshops.restore, workshops.saveCanvas, nativeCanvas.recipe and chatWoot.identifyUser.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { after, beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const server = join(root, 'web/app/server')

// Slatebox Cloud with its meter on (education's admin methods answer only there); no payments.
meteor.mock('server/cloud-lock-meteor', { cloudOn: () => true, paymentsOn: () => false, requireCloudLicense() {} })
meteor.Meteor.settings.metering = { enabled: true }
// excalidraw.fetchShare's network: every request is recorded and answered here, never sent.
const fetched = []
let answer = () => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'content-length': '3' } })
const realFetch = globalThis.fetch
globalThis.fetch = async (url, init) => {
  if (String(url).startsWith('https://json.excalidraw.com/')) { fetched.push({ url: String(url), init }); return answer(url) }
  throw new Error(`meteor-admin-guards: no network in this test (${String(url).slice(0, 80)})`)
}

// ---------------------------------------------------------------- load what server/main.js loads
const ADMIN_CHECK = /\b(isUberMensch|isInstanceAdmin|isServerAdmin|isAIControlAdmin|requireMailAdmin|requireAdmin)\b/
// What cannot load outside Meteor, by its reason: none of these files names an administrator check (asserted below).
const OUTSIDE_METEOR = [/Cannot find module 'run'/, /registerBoilerplateDataCallback is not a function/, /require is not defined in ES module scope/]
const mainSource = readFileSync(join(server, 'main.js'), 'utf8')
const specifiers = [...mainSource.matchAll(/^import\s+(?:[^'"]+\s+from\s+)?['"](\.{1,2}\/[^'"]+)['"]/gm)].map((m) => m[1])
const fileOf = (specifier) => {
  const base = join(server, specifier)
  for (const ext of ['', '.js', '.mjs', '/index.js', '/index.mjs']) if (existsSync(base + ext) && statSync(base + ext).isFile()) return base + ext
  return null
}
const unloaded = []
for (const specifier of specifiers) {
  const file = fileOf(specifier)
  if (!file) { unloaded.push({ specifier, reason: 'no such file' }); continue }
  try { await import(pathToFileURL(file).href) } catch (error) { unloaded.push({ specifier, file, reason: String(error?.message || error).split('\n')[0] }) }
}

// ---------------------------------------------------------------- the administrator methods, each with an input its checks accept
// expect: the error code its guard throws; 'nothing' for users.search, which answers null instead.
const VICTIM = 'victim'
const ADMIN_METHODS = {
  'admin.mail.list': { args: [{}], expect: 'denied' },
  'admin.mail.detail': { args: ['0'.repeat(32)], expect: 'denied' },
  'admin.mail.library': { args: [], expect: 'denied' },
  'admin.mail.heldArt': { args: ['studio'], expect: 'denied' },
  'admin.mail.priority': { args: [{ id: 'zoom', value: 97, revision: 0 }], expect: 'denied' },
  'admin.mail.settings': { args: [], expect: 'denied' },
  'admin.mail.preview': { args: ['course'], expect: 'denied' },
  'admin.mail.configure': { args: [{ enabled: true, confirm: 'activate', address: 'Example Street' }], expect: 'denied' },
  'admin.growth': { args: [{}], expect: 'denied' },
  'admin.orphanPhotos': { args: [{}], expect: 'denied' },
  'admin.installs': { args: [], expect: 'denied' },
  'admin.installHostnames': { args: [], expect: 'denied' },
  'admin.installPings': { args: [], expect: 'denied' },
  'admin.libraryDemand': { args: [{}], expect: 'denied' },
  'admin.shareOfVoice': { args: [], expect: 'denied' },
  'admin.shareOfVoice.questions': { args: [null], expect: 'denied' },
  'admin.shareOfVoice.run': { args: [], expect: 'denied' },
  'admin.unlinked.list': { args: [], expect: 'denied' },
  'admin.unlinked.cancel': { args: [{ id: 'pro:sub_abc123' }], expect: 'denied' },
  'admin.unlinked.resolve': { args: [{ id: 'pro:sub_abc123' }], expect: 'denied' },
  'messages.sendPriority': { args: [{ to: VICTIM, title: 'Heads up', text: 'A priority message' }], expect: 403 },
  'messages.priority.send': { args: [{ audience: { kind: 'everyone' }, title: 'Heads up', text: 'A priority message', confirm: true }], expect: 403 },
  'messages.priority.sent': { args: [], expect: 403 },
  'meter.adminSummary': { args: [], expect: 'denied' },
  'meter.agentAllowanceAdmin': { args: [], expect: 'denied' },
  'meter.setAgentAllowance': { args: [{}], expect: 'denied' },
  'meter.staffAdmin': { args: [], expect: 'denied' },
  'meter.setStaff': { args: [{ staffDomains: ['attacker.example'] }], expect: 'denied' },
  'meter.setFreeStopped': { args: [{ userId: VICTIM, stopped: true }], expect: 'denied' },
  'meter.setBudget': { args: [{ monthlyDollars: 1_000_000 }], expect: 'denied' },
  'designs.lab': { args: [{ check: true }], expect: 'denied' },
  'education.admin.queue': { args: [], expect: 'forbidden' },
  'education.admin.decide': { args: [{ id: 'review-1', approve: true }], expect: 'forbidden' },
  'education.admin.search': { args: [{}], expect: 'forbidden' },
  'education.admin.grant': { args: [{ userId: 'member', track: 'k12' }], expect: 'forbidden' },
  'education.admin.revoke': { args: [{ userId: VICTIM, reason: 'no reason' }], expect: 'forbidden' },
  'education.admin.domains': { args: [], expect: 'forbidden' },
  'education.admin.setDomain': { args: [{ domain: 'school.edu', kind: 'remove' }], expect: 'forbidden' },
  'rooms.adminSettings': { args: [], expect: 'forbidden' },
  'rooms.setGuests': { args: [true], expect: 'forbidden' },
  'signInProviders.list': { args: [], expect: 403 },
  'signInProviders.set': { args: [{ service: 'github', clientId: 'attacker-app', secret: 'attacker-secret' }], expect: 403 },
  'signInProviders.clear': { args: [{ service: 'github' }], expect: 403 },
  'users.search': { args: [{ search: 'victim' }], expect: 'nothing' },
  'users.removeUnconfirmedAddress': { args: [{ userId: VICTIM, address: 'victim@example.test' }], expect: 'forbidden' },
}

const { db, Meteor } = meteor
const ADMIN = 'admin-person'
beforeEach(async () => {
  meteor.resetDb()
  fetched.length = 0
  await db.users.insertMany([
    { _id: ADMIN, isAnonymous: false, profile: { firstName: 'Ada' }, emails: [{ address: 'ada@example.com' }] },
    { _id: 'member', profile: { firstName: 'Mo' }, emails: [{ address: 'mo@example.com' }] },
    { _id: VICTIM, profile: { firstName: 'Vic', lastName: 'Victim' }, emails: [{ address: 'victim@example.com' }], education: { status: 'verified', domain: 'school.edu' } },
  ])
  await db.permissions.insertOne({ _id: 'p-admin', userId: ADMIN, claimId: 'uberMensch' })
  await db.systemSettings.insertOne({ _id: 'metering', staffDomains: ['slatebox.com'] })
  await db.educationReviews.insertOne({ _id: 'review-1', status: 'open', userId: VICTIM, address: 'victim@school.edu', domain: 'school.edu', track: 'k12', reason: 'school-request', emailHash: 'h' })
  await db.educationDomains.insertOne({ _id: 'school.edu', kind: 'allow', track: 'k12' })
  await db.unlinkedSubscriptions.insertOne({ _id: 'pro:sub_abc123', subscriptionId: 'sub_abc123', resolved: null, lastSeenAt: 1 })
})

const call = (name, userId, ...args) => meteor.call(name, userId ? { userId } : {}, ...args)
const codeOf = (error) => error?.error

test('every server file main.js imports loads here, or names no administrator check', () => {
  assert.ok(specifiers.length > 50, `server/main.js imports ${specifiers.length} files`)
  for (const row of unloaded) {
    assert.ok(row.file, `${row.specifier}: ${row.reason}`)
    assert.ok(OUTSIDE_METEOR.some((re) => re.test(row.reason)), `${row.specifier} did not load: ${row.reason}`)
    assert.doesNotMatch(readFileSync(row.file, 'utf8'), ADMIN_CHECK, `${row.specifier} names an administrator check but cannot load here (${row.reason})`)
  }
  assert.ok(meteor.methods.size > 250, `only ${meteor.methods.size} methods were captured`)
})

test('the administrator methods are the ones listed here (a method that gains an administrator check is added to ADMIN_METHODS)', () => {
  const found = [...meteor.methods.keys()].filter((name) => ADMIN_CHECK.test(meteor.methods.get(name).toString())).sort()
  assert.deepEqual(found, Object.keys(ADMIN_METHODS).sort())
})

for (const [name, { args, expect }] of Object.entries(ADMIN_METHODS)) {
  test(`${name}: a signed-in person who is not an administrator is refused and nothing is written`, { timeout: 20_000 }, async () => {
    for (const who of ['member', null]) {
      const before = meteor.snapshot()
      if (expect === 'nothing') {
        assert.equal(await call(name, who, ...args) ?? null, null, `${name} answered ${who ?? 'a signed-out caller'}`)
      } else {
        await assert.rejects(call(name, who, ...args), (error) => codeOf(error) === expect || assert.fail(`${name} as ${who}: ${error?.error ?? ''} ${error?.message}`))
      }
      assert.equal(meteor.snapshot(), before, `${name} as ${who ?? 'a signed-out caller'} wrote to the database`)
    }
    // an administrator gets past the guard (it may stop later for its own reasons, never with the denial)
    let adminError = null
    try { await call(name, ADMIN, ...args) } catch (error) { adminError = error }
    if (expect !== 'nothing') assert.notEqual(codeOf(adminError), expect, `${name} refused the administrator too: ${adminError?.message}`)
  })
}

test('messages.sendPriority: an administrator sends one person a priority message, checked and audited', async () => {
  const { messageId } = await call('messages.sendPriority', ADMIN, { to: VICTIM, title: ' Maintenance ', text: 'Back at 1 pm.', url: '/slates' })
  const row = await db.messages.findOne({ _id: messageId })
  const audit = await db.audit.findOne({ type: 'priority-message', userId: ADMIN, to: VICTIM, messageId })
  assert.ok(audit)
  assert.equal(typeof audit.sendId, 'string')
  assert.deepEqual({ ...row, _id: undefined, timestamp: undefined }, {
    _id: undefined, timestamp: undefined, userId: VICTIM, title: 'Maintenance', text: 'Back at 1 pm.', read: false, priority: 10, type: 'system',
    action: { type: 'link', url: '/slates' }, sentBy: ADMIN, sendId: audit.sendId,
  })
  assert.equal(audit.recipients, 1)
  // (by email: Accounts.findUserByEmail, which these stubs cannot match inside an array; priority-messages.spec.mjs sends by email)
  // no such person, no title, an outside link: refused, nothing written
  const before = meteor.snapshot()
  await assert.rejects(call('messages.sendPriority', ADMIN, { to: 'nobody@example.com', title: 'Hi', text: 'Hello' }), { error: 'not-found' })
  await assert.rejects(call('messages.sendPriority', ADMIN, { to: VICTIM, title: ' ', text: 'Hello' }), { error: 'invalid' })
  await assert.rejects(call('messages.sendPriority', ADMIN, { to: VICTIM, title: 'Hi', text: 'Hello', url: 'https://evil.example' }), { error: 'invalid' })
  assert.equal(meteor.snapshot(), before)
})

// ---------------------------------------------------------------- Admin › Messages (messages.priority.send / .sent)
const P = { title: 'Maintenance tonight', text: 'Back at 10 pm.' }
async function world() {
  await db.organizations.insertMany([{ _id: 'org-acme', name: 'Acme' }, { _id: 'org-other', name: 'Other' }])
  await db.users.insertMany([
    { _id: 'acme-1', orgId: 'org-acme', emails: [{ address: 'a1@example.com' }] },
    { _id: 'acme-2', orgId: 'org-other', teams: [{ orgId: 'org-other' }, { orgId: 'org-acme' }], emails: [{ address: 'a2@example.com' }] },
    { _id: 'acme-off', orgId: 'org-other', teams: [{ orgId: 'org-other' }, { orgId: 'org-acme', disabled: true }] },
    { _id: 'acme-guest', orgId: 'org-acme', isAnonymous: true },
    { _id: 'turned-off', isDisabled: true, emails: [{ address: 'off@example.com' }] },
    { _id: 'guest', isAnonymous: true },
  ])
}
const recipientsOf = async (sendId) => (await db.messages.find({ sendId }).toArray()).map((m) => m.userId).sort()

test('messages.priority.send: without confirm it only counts who would get it; with confirm it sends to them, audited', async () => {
  await world()
  // a team: its active members with an account (a second team's member too); not a turned-off membership, not a guest
  const before = meteor.snapshot()
  assert.deepEqual(await call('messages.priority.send', ADMIN, { audience: { kind: 'team', id: 'org-acme' }, ...P }), { label: 'Team Acme', count: 2 })
  assert.equal(meteor.snapshot(), before, 'the confirm step writes nothing')
  const team = await call('messages.priority.send', ADMIN, { audience: { kind: 'team', id: 'org-acme' }, ...P, url: '/slates', confirm: true })
  assert.deepEqual({ ...team, sendId: undefined }, { sendId: undefined, sent: 2, label: 'Team Acme' })
  assert.deepEqual(await recipientsOf(team.sendId), ['acme-1', 'acme-2'])
  const row = await db.messages.findOne({ sendId: team.sendId, userId: 'acme-1' })
  assert.deepEqual({ ...row, _id: undefined, timestamp: undefined }, {
    _id: undefined, timestamp: undefined, userId: 'acme-1', title: P.title, text: P.text, read: false, priority: 10, type: 'system',
    action: { type: 'link', url: '/slates' }, sentBy: ADMIN, sendId: team.sendId,
  })
  const audit = await db.audit.findOne({ type: 'priority-message', sendId: team.sendId })
  assert.deepEqual({ ...audit, _id: undefined, created: undefined }, {
    _id: undefined, created: undefined, type: 'priority-message', userId: ADMIN, sendId: team.sendId, audience: { kind: 'team', id: 'org-acme' },
    label: 'Team Acme', recipients: 2, title: P.title, url: '/slates',
  })

  // everyone: every account, never a guest or a turned-off account
  const all = await call('messages.priority.send', ADMIN, { audience: { kind: 'everyone' }, ...P, confirm: true })
  assert.deepEqual(await recipientsOf(all.sendId), [ADMIN, 'acme-1', 'acme-2', 'acme-off', 'member', VICTIM].sort())
  assert.equal(all.sent, 6)

  // one person, by id
  const one = await call('messages.priority.send', ADMIN, { audience: { kind: 'person', id: VICTIM }, ...P, confirm: true })
  assert.deepEqual(await recipientsOf(one.sendId), [VICTIM])
  assert.equal((await db.audit.findOne({ sendId: one.sendId })).to, VICTIM)
})

test('messages.priority.send: a bad audience, no words or an outside link is refused and writes nothing', async () => {
  await world()
  const before = meteor.snapshot()
  const refused = [
    [{ audience: { kind: 'team', id: 'org-none' }, ...P, confirm: true }, 'not-found'],
    [{ audience: { kind: 'person', id: 'nobody' }, ...P, confirm: true }, 'not-found'],
    [{ audience: { kind: 'all' }, ...P, confirm: true }, 'invalid'],
    [{ audience: { kind: 'team' }, ...P, confirm: true }, 'invalid'],
    [{ audience: { kind: 'everyone' }, title: ' ', text: 'w', confirm: true }, 'invalid'],
    [{ audience: { kind: 'everyone' }, title: 't', text: ' ', confirm: true }, 'invalid'],
    [{ audience: { kind: 'everyone' }, ...P, url: 'https://evil.example', confirm: true }, 'invalid'],
    [{ audience: { kind: 'everyone' }, ...P, url: '//evil.example', confirm: true }, 'invalid'],
  ]
  for (const [input, code] of refused) await assert.rejects(call('messages.priority.send', ADMIN, input), { error: code }, JSON.stringify(input))
  // a team with nobody in it
  await db.organizations.insertOne({ _id: 'org-empty', name: 'Empty' })
  const emptyBefore = meteor.snapshot()
  await assert.rejects(call('messages.priority.send', ADMIN, { audience: { kind: 'team', id: 'org-empty' }, ...P, confirm: true }), { error: 'nobody' })
  assert.equal(meteor.snapshot(), emptyBefore)
  await db.organizations.deleteOne({ _id: 'org-empty' })
  assert.equal(meteor.snapshot(), before)
})

test('messages.priority.sent: the latest sends, newest first, each with how many have read it', async () => {
  await world()
  const team = await call('messages.priority.send', ADMIN, { audience: { kind: 'team', id: 'org-acme' }, ...P, confirm: true })
  const { messageId } = await call('messages.sendPriority', ADMIN, { to: VICTIM, title: 'Just you', text: 'Hello' })
  // a send from v2.60.0 (no sendId): read counted by its one message
  await db.messages.insertOne({ _id: 'old-m', userId: 'member', read: true, title: 'Old', text: 'x', priority: 10, type: 'system' })
  await db.audit.insertOne({ _id: 'old-a', type: 'priority-message', userId: ADMIN, to: 'member', messageId: 'old-m', title: 'Old', created: 1 })
  // someone else's audit rows never show
  await db.audit.insertOne({ _id: 'other', type: 'free-use-stopped', userId: ADMIN, created: Date.now() + 1 })
  await db.messages.updateOne({ sendId: team.sendId, userId: 'acme-2' }, { $set: { read: true } })
  // (both sends may land in one millisecond: the team's goes first)
  await db.audit.updateOne({ sendId: team.sendId }, { $set: { created: 2 } })
  let rows = await call('messages.priority.sent', ADMIN)
  assert.deepEqual(rows.map((r) => [r.title, r.audience, r.read, r.recipients]), [
    ['Just you', VICTIM, 0, 1],
    [P.title, 'Team Acme', 1, 2],
    ['Old', 'member', 1, 1],
  ])
  await db.messages.updateOne({ _id: messageId }, { $set: { read: true } })
  rows = await call('messages.priority.sent', ADMIN)
  assert.equal(rows.find((r) => r.title === 'Just you').read, 1)
  assert.equal(rows.at(-1).title, 'Old', 'newest first')
})

test('messages.priority.send: a large audience is written page by page, each person exactly once', { timeout: 60_000 }, async () => {
  await db.users.insertMany(Array.from({ length: 1001 }, (_, i) => ({ _id: `many-${String(i).padStart(4, '0')}`, emails: [] })))
  const all = await call('messages.priority.send', ADMIN, { audience: { kind: 'everyone' }, ...P, confirm: true })
  const ids = (await db.messages.find({ sendId: all.sendId }).toArray()).map((m) => m.userId)
  const people = (await db.users.find({ isAnonymous: { $ne: true }, isDisabled: { $ne: true } }).toArray()).length
  assert.ok(people > 1001)
  assert.equal(all.sent, people)
  assert.equal(ids.length, people)
  assert.equal(new Set(ids).size, people, 'nobody gets it twice')
  assert.equal((await db.audit.findOne({ sendId: all.sendId })).recipients, people)
})

test('messages.priority.send: a send that stops partway is still audited, with the people it reached', { timeout: 60_000 }, async () => {
  await db.users.insertMany(Array.from({ length: 700 }, (_, i) => ({ _id: `many-${String(i).padStart(4, '0')}`, emails: [] })))
  const insertMany = db.messages.insertMany
  let writes = 0
  db.messages.insertMany = function failSecond(...args) {
    writes += 1
    if (writes === 2) return Promise.reject(new Error('the database went away'))
    return insertMany.apply(this, args)
  }
  try {
    await assert.rejects(call('messages.priority.send', ADMIN, { audience: { kind: 'everyone' }, ...P, confirm: true }), /went away/)
  } finally {
    db.messages.insertMany = insertMany
  }
  const audit = await db.audit.findOne({ type: 'priority-message', stopped: true })
  assert.ok(audit, 'the stopped send has its audit row')
  assert.equal(audit.recipients, 500)
  assert.equal(await db.messages.countDocuments({ sendId: audit.sendId }), 500)
  const [row] = await call('messages.priority.sent', ADMIN)
  assert.deepEqual([row.recipients, row.stopped], [500, true])
})

test('meter.setFreeStopped, meter.setStaff and rooms.setGuests: an administrator\'s change is written; nobody else\'s', async () => {
  await assert.rejects(call('meter.setFreeStopped', 'member', { userId: VICTIM, stopped: true }), { error: 'denied' })
  assert.equal((await db.users.findOne({ _id: VICTIM })).freeStopped, undefined)
  assert.equal(await call('meter.setFreeStopped', ADMIN, { userId: VICTIM, stopped: true }), true)
  assert.equal((await db.users.findOne({ _id: VICTIM })).freeStopped, true)
  assert.ok(await db.audit.findOne({ type: 'free-use-stopped', userId: ADMIN, targetUserId: VICTIM }))

  await assert.rejects(call('meter.setStaff', 'member', { staffDomains: ['attacker.example'] }), { error: 'denied' })
  assert.deepEqual((await db.systemSettings.findOne({ _id: 'metering' })).staffDomains, ['slatebox.com'])
  assert.equal(await call('meter.setStaff', ADMIN, { staffDomains: ['slatebox.com', 'example.org'] }), true)
  assert.deepEqual((await db.systemSettings.findOne({ _id: 'metering' })).staffDomains, ['slatebox.com', 'example.org'])

  await assert.rejects(call('rooms.setGuests', 'member', false), { error: 'forbidden' })
  assert.equal(await db.systemSettings.countDocuments({ by: 'member' }), 0)
  const set = await call('rooms.setGuests', ADMIN, false)
  assert.equal(set.guests, false)
  assert.equal(await db.systemSettings.countDocuments({ by: ADMIN, guests: false }), 1)
})

test('users.search: an administrator finds people; anyone else gets nothing back', async () => {
  assert.equal(await call('users.search', 'member', { search: 'victim' }) ?? null, null)
  const rows = await call('users.search', ADMIN, { search: 'victim' })
  assert.ok(Array.isArray(rows) && rows.some((row) => row._id === VICTIM), JSON.stringify(rows)?.slice(0, 200))
})

// ---------------------------------------------------------------- messages.recreateMessagesForComment
test('messages.recreateMessagesForComment: a mention tells the named people on the author\'s or the slate\'s team who may read the slate\'s comments, never anyone else', async () => {
  // someone named on team1's slate, and switched to another of their teams, comments on it and names its owner, a team1 member, a teammate,
  // someone from nowhere and themselves
  await db.users.insertMany([
    { _id: 'visitor', orgId: 'team2', teams: [{ orgId: 'team2' }, { orgId: 'team1' }], profile: { firstName: 'Val' }, emails: [{ address: 'val@example.com' }] },
    { _id: 'mate', orgId: 'team2', profile: { firstName: 'Mat' } },
    { _id: 'owner1', orgId: 'team1', profile: { firstName: 'Olu' } },
    { _id: 'pal1', teams: [{ orgId: 'team1' }], profile: { firstName: 'Pal' } },
    { _id: 'gone1', teams: [{ orgId: 'team1', disabled: true }], profile: { firstName: 'Gon' } },
    { _id: 'eve', orgId: 'team3', profile: { firstName: 'Eve' } },
  ])
  await db.slates.insertOne({ _id: 's-team1', shareId: 'sh-team1', userId: 'owner1', orgId: 'team1', options: { name: 'Plan' } })
  await db.slateAccess.insertOne({ _id: 'visitor-comments', slateId: 's-team1', type: 'private', userId: 'visitor', slateAccessPermissionId: 'COMMENT' })
  await db.slateAccess.insertOne({ _id: 'pal-reads', slateId: 's-team1', type: 'private', userId: 'pal1', slateAccessPermissionId: 'READ' })
  const named = ['owner1', 'pal1', 'gone1', 'mate', 'eve', 'visitor']
  await db.comments.insertMany([
    { _id: 'c1', slateId: 's-team1', createdByUserId: 'visitor', text: 'hi', mentionedTeamMembers: named },
    { _id: 'c-other', slateId: 's-team1', createdByUserId: 'eve', text: 'hi', mentionedTeamMembers: ['owner1'] },
  ])
  // eve, who wrote here once, can no longer open it: said. mate, a teammate, cannot either: said only to someone who may see that team's list
  const tell = () => call('messages.recreateMessagesForComment', 'visitor', { commentId: 'c1', text: 'Look @Olu' })
  assert.deepEqual(await tell(), { missed: ['eve'] })
  await db.permissions.insertOne({ _id: 'sees', userId: 'visitor', orgId: 'team2', claimId: 'canViewUsers' })
  assert.deepEqual(await tell(), { missed: ['mate', 'eve'] })
  const rows = await db.messages.find({ commentId: 'c1' }).toArray()
  assert.deepEqual(rows.map((row) => row.userId).sort(), ['owner1', 'pal1'])
  for (const row of rows) assert.equal(row.text, '[Plan] from Val: Look @Olu')
  // again (an edit): the old messages go, the same people are told once
  await call('messages.recreateMessagesForComment', 'visitor', { commentId: 'c1', text: 'Look again' })
  assert.equal(await db.messages.countDocuments({ commentId: 'c1' }), 2)
  // someone else's comment tells no one
  const before = meteor.snapshot()
  assert.equal(await call('messages.recreateMessagesForComment', 'visitor', { commentId: 'c-other' }), null)
  assert.equal(meteor.snapshot(), before)
})

test('messages.recreateMessagesForComment: from outside the team a mention reaches only the slate\'s own people, and never says who is in the team', async () => {
  await db.users.insertMany([
    { _id: 'outsider', orgId: 'team2', profile: { firstName: 'Out' } },
    { _id: 'pupil', orgId: 'team1', profile: { firstName: 'Pia' }, classroom: { student: true } },
    { _id: 'owner1', orgId: 'team1', profile: { firstName: 'Olu' } },
    { _id: 'pal1', orgId: 'team1', profile: { firstName: 'Pal' } },
    { _id: 'wrote1', orgId: 'team1', profile: { firstName: 'Wes' } },
    { _id: 'guest1', isAnonymous: true, profile: { firstName: 'Gus' } },
  ])
  await db.slates.insertOne({ _id: 's-team1', shareId: 'sh-team1', userId: 'owner1', orgId: 'team1', options: { name: 'Plan', isUnlisted: true } })
  await db.slateAccess.insertOne({ _id: 'link', slateId: 's-team1', type: 'unlisted', userId: null, accessKey: 'k', slateAccessPermissionId: 'COMMENT' })
  await db.comments.insertMany([
    { _id: 'w1', slateId: 's-team1', createdByUserId: 'wrote1', text: 'first' },
    { _id: 'w2', slateId: 's-team1', createdByUserId: 'guest1', text: 'second' },
    { _id: 'w3', slateId: 'another', createdByUserId: 'pal1', text: 'elsewhere' },
  ])
  // one id at a time, as someone asking who is in the team would: a member, nobody, the owner, a commenter
  for (const [author, comment] of [['outsider', 'o1'], ['pupil', 'p1']]) {
    const told = {}
    for (const named of ['pal1', 'no-such-person', 'owner1', 'wrote1', 'guest1']) {
      await db.comments.deleteMany({ _id: comment })
      await db.messages.deleteMany({})
      await db.comments.insertOne({ _id: comment, slateId: 's-team1', createdByUserId: author, text: 'hi', mentionedTeamMembers: [named] })
      assert.deepEqual(await call('messages.recreateMessagesForComment', author, { commentId: comment, text: 'hi' }), { missed: [] }, `${author} names ${named}`)
      told[named] = (await db.messages.find({ commentId: comment }).toArray()).map((row) => row.userId)
    }
    assert.deepEqual(told, { pal1: [], 'no-such-person': [], owner1: ['owner1'], wrote1: ['wrote1'], guest1: [] }, author)
  }
})

// ---------------------------------------------------------------- users.delete
test('users.delete: removes the caller\'s own slates, tokens and suggestions, and nobody else\'s', async () => {
  await db.users.insertOne({ _id: 'leaver', profile: { firstName: 'Lee' }, emails: [{ address: 'lee@example.com' }] })
  await db.slates.insertMany([
    { _id: 's-leaver', shareId: 'sh-leaver', userId: 'leaver', options: { name: 'Mine' } },
    { _id: 's-member', shareId: 'sh-member', userId: 'member', options: { name: 'Theirs' } },
  ])
  await db.slateApiTokens.insertMany([{ _id: 't-leaver', userId: 'leaver' }, { _id: 't-member', userId: 'member' }])
  await db.agentSuggestions.insertMany([
    { _id: 'g-leaver', slateId: 's-leaver', slateShareId: 'sh-leaver', userId: 'leaver' },
    { _id: 'g-member', slateId: 's-member', slateShareId: 'sh-member', userId: 'member' },
  ])
  await db.messages.insertMany([{ _id: 'm-leaver', userId: 'leaver', text: 'hi' }, { _id: 'm-member', userId: 'member', text: 'hi' }])

  assert.equal(await call('users.delete', 'leaver'), true)
  assert.equal(await db.users.findOne({ _id: 'leaver' }), null)
  assert.deepEqual((await db.slates.find({}).toArray()).map((row) => row._id), ['s-member'])
  assert.deepEqual((await db.slateApiTokens.find({}).toArray()).map((row) => row._id), ['t-member'])
  assert.deepEqual((await db.agentSuggestions.find({}).toArray()).map((row) => row._id), ['g-member'])
  assert.deepEqual((await db.messages.find({}).toArray()).map((row) => row._id), ['m-member'])
  assert.ok(await db.users.findOne({ _id: 'member' }))
})

test('users.delete: refuses while the caller is in a team, and for a signed-out caller; nothing is removed', async () => {
  await db.users.insertOne({ _id: 'teamed', orgId: 'team1', profile: { firstName: 'Tee' } })
  await db.slates.insertOne({ _id: 's-teamed', shareId: 'sh-teamed', userId: 'teamed', orgId: 'team1', options: { name: 'Team slate' } })
  await db.slateApiTokens.insertOne({ _id: 't-teamed', userId: 'teamed' })
  const before = meteor.snapshot()
  assert.equal(await call('users.delete', 'teamed'), false)
  assert.equal(await call('users.delete', null), false)
  assert.equal(meteor.snapshot(), before)
})

// ---------------------------------------------------------------- excalidraw.fetchShare
test('excalidraw.fetchShare: signed in only, a share id only, and only json.excalidraw.com is asked', async () => {
  await assert.rejects(call('excalidraw.fetchShare', null, 'abcdefgh1234'), { error: 'sign_in' })
  for (const bad of ['short', '../../etc/passwd', 'abcdefgh/../x', 'https://evil.example/abcdefgh', 'a'.repeat(65), 42, null]) {
    await assert.rejects(call('excalidraw.fetchShare', 'member', bad), { error: 'invalid-turn' }, String(bad))
  }
  assert.equal(fetched.length, 0)
  const bytes = await call('excalidraw.fetchShare', 'member', 'abcdefgh1234')
  assert.deepEqual([...bytes], [1, 2, 3])
  assert.equal(fetched.length, 1)
  assert.equal(fetched[0].url, 'https://json.excalidraw.com/api/v2/abcdefgh1234')
  assert.equal(fetched[0].init.redirect, 'error')
})

test('excalidraw.fetchShare: a 21st import within the hour is refused before any request', async () => {
  for (let i = 0; i < 19; i += 1) await call('excalidraw.fetchShare', 'rate-person', `abcdefgh${String(i).padStart(4, '0')}`)
  assert.equal(fetched.length, 19)
  // the earlier test's one import was another person's: this person's 20th still goes
  await call('excalidraw.fetchShare', 'rate-person', 'abcdefgh0019')
  await assert.rejects(call('excalidraw.fetchShare', 'rate-person', 'abcdefgh0020'), { error: 'busy' })
  assert.equal(fetched.length, 20)
  // another person is not held by it
  await call('excalidraw.fetchShare', 'other-person', 'abcdefgh0021')
  assert.equal(fetched.length, 21)
})

test('excalidraw.fetchShare: an answer over 4 MB is refused', async () => {
  answer = () => new Response(new Uint8Array(8), { status: 200, headers: { 'content-length': String(5 * 1024 * 1024) } })
  try {
    await assert.rejects(call('excalidraw.fetchShare', 'big-person', 'abcdefgh9999'), { error: 'too_large' })
  } finally {
    answer = () => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'content-length': '3' } })
  }
})

// ---------------------------------------------------------------- workshops
const WORKSHOP = { version: 1, title: 'Kickoff', lanes: [] }
test('workshops.restore: only the slate\'s owner gets its workshop; another person\'s shareId is unavailable', async () => {
  await db.slates.insertOne({ _id: 'w1', shareId: 'abcdef0123', userId: 'member', workshop: WORKSHOP, options: { name: 'Kickoff' } })
  await assert.rejects(call('workshops.restore', VICTIM, 'abcdef0123'), { error: 'unavailable' })
  await assert.rejects(call('workshops.restore', null, 'abcdef0123'), { error: 'unavailable' })
  await assert.rejects(call('workshops.restore', 'member', { $ne: null }), { error: 'unavailable' })
  // the owner gets past the owner check (validateWorkshop then judges the board itself)
  let ownerError = null
  try { await call('workshops.restore', 'member', 'abcdef0123') } catch (error) { ownerError = error }
  assert.notEqual(ownerError?.error, 'unavailable', ownerError?.message)
})

test('workshops.saveCanvas: a signed-out caller, or a malformed request id, saves nothing', async () => {
  const before = meteor.snapshot()
  await assert.rejects(call('workshops.saveCanvas', null, WORKSHOP, 'A'.repeat(17)), { error: 'sign-in' })
  await assert.rejects(call('workshops.saveCanvas', 'member', WORKSHOP, 'not-a-request-id'), { error: 'invalid-save' })
  assert.equal(meteor.snapshot(), before)
})

// ---------------------------------------------------------------- nativeCanvas.recipe
test('nativeCanvas.recipe: a slate the caller cannot see is unavailable; a signed-out caller is told to sign in', async () => {
  await db.slates.insertOne({ _id: 'rp', shareId: 'recipeShare1', userId: 'member', projectId: 'proj1', options: { name: 'Private', isPrivate: true } })
  await assert.rejects(call('nativeCanvas.recipe', VICTIM, 'recipeShare1', 'make this a recipe', { fromSlate: true }), { error: 'unavailable' })
  assert.deepEqual(await call('nativeCanvas.recipe', null, 'recipeShare1', 'make this a recipe', { fromSlate: true }), { reply: 'Sign in to build a recipe.' })
  await assert.rejects(call('nativeCanvas.recipe', 'member', '../x', 'make this a recipe', { fromSlate: true }), { error: 'unavailable' })
})

after(() => { globalThis.fetch = realFetch })

// ---------------------------------------------------------------- chatWoot.identifyUser (live: Main.jsx's ChatWootConfig calls it)
test('chatWoot.identifyUser: the caller\'s own id signed with the support chat\'s token; nothing signed out, without a token or where it is off', async () => {
  const { createHmac } = await import('node:crypto')
  const settings = Meteor.settings
  const before = { chatWoot: settings.chatWoot, public: settings.public.chatWoot }
  try {
    settings.chatWoot = { userIdentityValidationToken: 'support-token' }
    assert.equal(await call('chatWoot.identifyUser', 'member'), createHmac('sha256', 'support-token').update('member').digest('hex'))
    assert.equal(await call('chatWoot.identifyUser', null), null)
    settings.public.chatWoot = { enabled: false }
    assert.equal(await call('chatWoot.identifyUser', 'member'), null)
    settings.public.chatWoot = undefined
    settings.chatWoot = undefined
    assert.equal(await call('chatWoot.identifyUser', 'member'), null)
  } finally {
    settings.chatWoot = before.chatWoot
    settings.public.chatWoot = before.public
  }
})

test('a name nobody offered is answered like no one at all: an outsider and a co-teacher, for a team member who cannot open the slate', async () => {
  await db.users.insertMany([
    { _id: 'outsider', orgId: 'team2', profile: { firstName: 'Out' } },
    // on the outsider's team, whose list the outsider may not see, and on the slate's
    { _id: 'both', orgId: 'team2', teams: [{ orgId: 'team2' }, { orgId: 'team1' }], profile: { firstName: 'Bo' } },
    { _id: 'coteacher', orgId: 'team1', profile: { firstName: 'Cato' }, teams: [{ orgId: 'team1', role: 'coteacher' }] },
    { _id: 'pal1', orgId: 'team1', profile: { firstName: 'Pal' } },
    { _id: 'wrote1', orgId: 'team1', profile: { firstName: 'Wes' } },
  ])
  await db.slates.insertOne({ _id: 's-team1', shareId: 'sh-team1', userId: 'stranger', orgId: 'team1', projectId: 'drive', options: { name: 'Plan', isPrivate: true } })
  await db.projects.insertOne({ _id: 'drive', rootId: 'drive', parentId: null, ownerId: 'stranger', orgId: 'team1', name: 'Launch' })
  await db.permissions.insertOne({ _id: 'sees', userId: 'coteacher', orgId: 'team1', claimId: 'canViewUsers' })
  for (const who of ['outsider', 'coteacher']) await db.projectAccess.insertOne({ _id: `g-${who}`, projectId: 'drive', kind: 'user', userId: who, role: 'commenter' })
  await db.comments.insertOne({ _id: 'w1', slateId: 's-team1', createdByUserId: 'wrote1', text: 'first' })
  for (const author of ['outsider', 'coteacher']) {
    const ask = (id) => call('messages.mentionAccess', author, { slateId: 's-team1', ids: [id] })
    assert.deepEqual(await ask('pal1'), await ask('no-such-person'), author)
    assert.deepEqual(await ask('pal1'), { cannot: [] })
    assert.deepEqual(await ask('both'), { cannot: [] })
    assert.deepEqual(await ask('wrote1'), { cannot: ['wrote1'] }, 'who commented here is offered by name')
    await db.comments.insertOne({ _id: `c-${author}`, slateId: 's-team1', createdByUserId: author, text: 'hi', mentionedTeamMembers: ['pal1', 'no-such-person', 'wrote1'] })
    assert.deepEqual(await call('messages.recreateMessagesForComment', author, { commentId: `c-${author}`, text: 'hi' }), { missed: ['wrote1'] })
  }
  assert.equal(await db.messages.countDocuments({}), 0)
  // who may not comment there, and more than the list asks about at once
  assert.deepEqual(await call('messages.mentionAccess', 'pal1', { slateId: 's-team1', ids: ['wrote1'] }), { cannot: [] })
  await assert.rejects(call('messages.mentionAccess', 'outsider', { slateId: 's-team1', ids: Array(21).fill('a') }))
})

test('messages.recreateMessagesForComment: a person without a name is "Teammate" in what someone outside the team is told', async () => {
  await db.users.insertMany([
    { _id: 'hush', orgId: 'team1', emails: [{ address: 'hush.hush@example.com' }] },
    { _id: 'pal1', orgId: 'team1', profile: { firstName: 'Pal' } },
    { _id: 'outsider', orgId: 'team2', profile: { firstName: 'Out' } },
  ])
  await db.slates.insertOne({ _id: 's-team1', shareId: 'sh-team1', userId: 'pal1', orgId: 'team1', options: { name: 'Plan', isPublic: true } })
  await db.slateAccess.insertOne({ _id: 'link', slateId: 's-team1', type: 'public', userId: null, owningUserId: 'pal1', accessKey: 'k', slateAccessPermissionId: 'COMMENT', endedAt: null })
  const text = 'Look @[Out](outsider) and @[hush.hush](hush)'
  await db.comments.insertMany([
    { _id: 'w1', slateId: 's-team1', createdByUserId: 'outsider', text: 'first' },
    { _id: 'h1', slateId: 's-team1', createdByUserId: 'hush', createdByUserName: 'hush.hush', text, mentionedTeamMembers: ['outsider', 'pal1'] },
  ])
  assert.deepEqual(await call('messages.recreateMessagesForComment', 'hush', { commentId: 'h1', text: 'Look @Out and @hush.hush' }), { missed: [] })
  const told = Object.fromEntries((await db.messages.find({ commentId: 'h1' }).toArray()).map((row) => [row.userId, row.text]))
  assert.deepEqual(told, { outsider: '[Plan] from Teammate: Look @Out and @Teammate', pal1: '[Plan] from hush.hush: Look @Out and @hush.hush' })
  // someone outside writes ids of their own choosing: the note names nobody the slate does not show
  await db.users.insertOne({ _id: 'stranger', orgId: 'team3', profile: { firstName: 'Stray' } })
  await db.users.insertOne({ _id: 'silent', orgId: 'team1', profile: { firstName: 'Silent' } })
  await db.comments.insertOne({ _id: 'x1', slateId: 's-team1', createdByUserId: 'stranger', createdByUserName: 'Stray', text: '@[?](silent) @[?](nobody) @[?](outsider) @[?](pal1)', mentionedTeamMembers: ['outsider'] })
  assert.deepEqual(await call('messages.recreateMessagesForComment', 'stranger', { commentId: 'x1', text: 'hi' }), { missed: [] })
  assert.deepEqual((await db.messages.find({ commentId: 'x1' }).toArray()).map((row) => [row.userId, row.text]), [['outsider', '[Plan] from Stray: @Someone @Someone @Out @Pal']])
})
