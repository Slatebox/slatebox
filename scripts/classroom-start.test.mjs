// A class of 35, and a school of ten classes, behind one network address: every limit they meet from opening a teacher's
// link to saving, on the server's own methods and rate rules. And that the same limits still hold back one address that
// makes guests, guesses passwords or guesses class codes, and that more guests never mean more free agent use.
import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { meteor } from './meteor-stubs.mjs'

const START = Date.UTC(2026, 11, 14, 15, 0, 0)
mock.timers.enable({ apis: ['Date'], now: START })
const later = (ms) => mock.timers.setTime(Date.now() + ms)
const MINUTE = 60_000
const HOUR = 60 * MINUTE

// Meteor's limiter (packages/ddp-rate-limiter): a rule matches on its given fields, counts each call under their values in a window
// that starts with the first, and refuses past its count.
const rules = []
meteor.mock('meteor/ddp-rate-limiter', { DDPRateLimiter: { addRule(matcher, count, ms) { rules.push({ matcher, count, ms, seen: new Map() }); return String(rules.length) }, setErrorMessage() {}, removeRule() {} } })
function limited(input) {
  let wait = 0
  for (const rule of rules) {
    const fields = Object.keys(rule.matcher)
    if (!fields.every((f) => (typeof rule.matcher[f] === 'function' ? rule.matcher[f](input[f]) : rule.matcher[f] === input[f]))) continue
    const key = fields.map((f) => String(input[f])).join('|')
    let row = rule.seen.get(key)
    if (!row || Date.now() - row.at >= rule.ms) rule.seen.set(key, row = { at: Date.now(), n: 0 })
    row.n += 1
    if (row.n > rule.count) wait = Math.max(wait, row.at + rule.ms - Date.now())
  }
  if (wait) throw new meteor.Meteor.Error('too-many-requests', 'Too many requests.', { timeToReset: wait })
}

const { onCreateUser, isStartKey } = await import('../web/app/server/common/accounts.js')
let made = 0
Object.assign(meteor.Accounts, {
  async createUserAsync(options) {
    const user = onCreateUser(options, { _id: `user${made += 1}`, createdAt: new Date(), emails: [{ address: options.email }], services: {} })
    return meteor.Meteor.users.insertAsync(user)
  },
  _generateStampedLoginToken: () => ({ token: meteor.Random.secret(), when: new Date() }),
  async _insertLoginToken() {},
})
meteor.mock('sharp', { default: () => { throw new Error('no images here') } })
const { METER_RATE_LIMITS, ddpRule } = await import('../web/app/server/metering/limits.mjs')
const CONSTANTS = (await import('../web/app/imports/api/common/constants.js')).default
await import('../web/app/server/methods/users.js')
await import('../web/app/server/methods/link-guest.js')
await import('../web/app/server/methods/creative-slates.js')
await import('../web/app/server/methods/slate-trail.js')
await import('../web/app/server/methods/first-slate.js')
const { linkProtection } = await import('../web/app/server/link-protection/meteor.js')
const { LibraryItems, ProjectAccess, Projects, Slates, SlateAccess } = await import('../web/app/imports/api/common/models.js')
const { createJoinLimiter } = await import('../web/app/server/roster/class-codes.mjs')
const { LINK_GUESTS } = await import('../web/app/server/common/link-guests.mjs')
const { guestFrom } = await import('../web/app/imports/api/common/guest-from.mjs')
const { guestRefusal } = await import('../web/app/imports/api/common/guest-refusal.mjs')
// as metering/meteor.js installs them on Cloud
const { DDPRateLimiter } = { DDPRateLimiter: { addRule: (matcher, count, ms) => rules.push({ matcher, count, ms, seen: new Map() }) } }
for (const rule of METER_RATE_LIMITS) DDPRateLimiter.addRule(ddpRule(rule), rule.count, rule.intervalMs)

const { createAnonymous, createGuestFromLink } = CONSTANTS.methods.users
const { unlockLink, linkGate } = CONSTANTS.methods.slateAccess
const { trailVisitor } = CONSTANTS.methods.slates
let devices = 0
const device = (address) => ({ id: `connection${devices += 1}`, clientAddress: address, httpHeaders: {} })
async function call(name, { connection, userId = null }, ...args) {
  limited({ type: 'method', name, connectionId: connection.id, clientAddress: connection.clientAddress, userId })
  return meteor.call(name, { connection, userId }, ...args)
}
const refusedBy = (code) => (error) => error.error === code
const secret = () => meteor.Random.secret()
const guests = () => [...meteor.db.users.docs.values()].filter((u) => u.isAnonymous).length
/** What the page does (createAnonymousUser.js startGuest). */
async function becomeGuest(connection, page) {
  const startKey = secret()
  assert.ok(isStartKey(startKey))
  const from = guestFrom(page)
  if (from) {
    try { return (await call(createGuestFromLink, { connection }, { startKey, from })).email } catch (error) { if (error.error !== 'no-link') throw error }
  }
  return (await call(createAnonymous, { connection }, { startKey })).email
}
const userOf = async (email) => (await meteor.Meteor.users.findOneAsync({ 'emails.address': email }))._id

async function world() {
  meteor.resetDb()
  for (const rule of rules) rule.seen.clear()
  later(2 * 86_400_000)
  await Slates.insertAsync({ _id: 's1', shareId: 'Lesson0001', userId: 'teacher', options: { isUnlisted: true, name: 'Lesson' } })
  await SlateAccess.insertAsync({ _id: 'g1', slateId: 's1', type: 'unlisted', userId: null, accessKey: 'LessonKey1', slateAccessPermissionId: 'READ' })
  await Slates.insertAsync({ _id: 's2', shareId: 'Secret0001', userId: 'teacher', options: { isUnlisted: true, name: 'Guarded' } })
  await SlateAccess.insertAsync({ _id: 'g2', slateId: 's2', type: 'unlisted', userId: null, accessKey: 'GuardKey01', slateAccessPermissionId: 'READ' })
  await Slates.insertAsync({ _id: 's3', shareId: 'Private001', userId: 'teacher', options: { isPrivate: true, name: 'Mine' } })
  await Projects.insertAsync({ _id: 'p1', rootId: 'p1', parentId: null, name: 'Class project', ownerId: 'teacher' })
  await ProjectAccess.insertAsync({ _id: 'pa1', projectId: 'p1', kind: 'link', role: 'editor', accessKey: 'ClassProjectKey0001' })
  await LibraryItems.insertAsync({ _id: 'c1', slug: 'water-cycle', kind: 'course', status: 'published' })
  await LibraryItems.insertAsync({ _id: 'c2', slug: 'hidden-course', kind: 'course', status: 'hidden' })
}
const PAGES = [{ pathname: '/canvas/Lesson0001' }, { pathname: '/p/ClassProjectKey0001' }, { pathname: '/library/water-cycle/play', search: '?quick=1' }]
const people = (n) => Array.from({ length: n }, (_, i) => i)

test('the page\'s address names the link, and nothing else does', () => {
  assert.deepEqual(guestFrom(PAGES[0]), { kind: 'slate', id: 'Lesson0001' })
  assert.deepEqual(guestFrom(PAGES[1]), { kind: 'project', id: 'ClassProjectKey0001' })
  assert.deepEqual(guestFrom(PAGES[2]), { kind: 'library', id: 'water-cycle' })
  assert.deepEqual(guestFrom({ pathname: '/link/GuardKey01' }), { kind: 'link', id: 'GuardKey01' })
  assert.deepEqual(guestFrom({ pathname: '/canvas/Lesson0001', search: '?p=ClassProjectKey0001' }), { kind: 'project', id: 'ClassProjectKey0001' })
  // the project's own page, or a folder's, at the address copied from inside the project
  assert.deepEqual(guestFrom({ pathname: '/projects/p1', search: '?p=ClassProjectKey0001' }), { kind: 'project', id: 'ClassProjectKey0001' })
  assert.deepEqual(guestFrom({ pathname: '/projects/p1/f2', search: '?p=ClassProjectKey0001' }), { kind: 'project', id: 'ClassProjectKey0001' })
  assert.deepEqual(guestFrom({ pathname: '/signup', search: '?course=water-cycle&step=a' }), { kind: 'library', id: 'water-cycle' })
  for (const place of [{ pathname: '/new', search: '?empty=1' }, { pathname: '/' }, { pathname: '/signup' }, { pathname: '/canvas' }, { pathname: '/p/a%2Fb' }, { pathname: '/library' }, { pathname: '/projects/p1/f2' }, { pathname: '/projects', search: '?p=ClassProjectKey0001' }, {}]) assert.equal(guestFrom(place), null, JSON.stringify(place))
  const client = readFileSync(new URL('../web/app/imports/api/client/createAnonymousUser.js', import.meta.url), 'utf8')
  assert.match(client, /from = guestFrom\(window\.location\)/)
})

test('a class of 35 behind one address opens a slate, a project and a course, each student once, within a minute', async () => {
  for (const page of PAGES) {
    await world()
    for (const _ of people(35)) {
      const connection = device('203.0.113.9')
      await call(trailVisitor, { connection }, { shareId: 'Lesson0001', links: [] })
      await becomeGuest(connection, page)
      later(1000)
    }
    assert.equal(guests(), 35, page.pathname)
  }
  // before: the same class on the count every guest without a link still has
  await world()
  let refused = 0
  for (const _ of people(35)) await becomeGuest(device('203.0.113.9'), { pathname: '/new' }).catch((error) => { assert.ok(guestRefusal(error)); refused += 1 })
  assert.equal(guests(), 30)
  assert.equal(refused, 5)
})

test('ten classes of 35 start together, and again for eight lessons, through one address', async () => {
  await world()
  // the school's day starts with the UTC day, so all eight lessons fall in one window
  later(86_400_000 - (Date.now() % 86_400_000))
  for (const lesson of people(8)) {
    // IPv4 for all of them, in ten minutes
    for (const student of people(350)) { await becomeGuest(device('203.0.113.9'), PAGES[student % 3]); later(1000) }
    assert.equal(guests(), 350 * (lesson + 1))
    later(HOUR)
  }
  // the address itself is nowhere in what was kept
  assert.equal(meteor.snapshot().includes('203.0.113.9'), false)
})

test('one address that makes guests is still refused: without a link at 31, with a link that opens at 401, 3,000 a day', async () => {
  await world()
  const abuser = () => device('198.51.100.66')
  for (const _ of people(30)) await becomeGuest(abuser(), { pathname: '/new' })
  await assert.rejects(becomeGuest(abuser(), { pathname: '/new' }), refusedBy('too-many-requests'))
  // links that do not open never reach the links' count: not there, private, hidden, ended, or not a link at all
  for (const pathname of ['/canvas/NoSuchSlate', '/canvas/Private001', '/p/NoSuchProjectKey001', '/library/hidden-course', '/link/Lesson0001']) {
    await assert.rejects(call(createGuestFromLink, { connection: abuser() }, { startKey: secret(), from: guestFrom({ pathname }) }), refusedBy('no-link'), pathname)
    await assert.rejects(becomeGuest(abuser(), { pathname }), refusedBy('too-many-requests'), pathname)
  }
  for (const from of [null, {}, { kind: 'slate' }, { kind: 'constructor', id: 'Lesson0001' }, { kind: 'slate', id: { $gt: '' } }]) await assert.rejects(call(createGuestFromLink, { connection: abuser() }, { startKey: secret(), from }), { errorType: 'Match.Error' })
  assert.equal(guests(), 30)
  let ok = 0
  for (const _ of people(500)) await becomeGuest(abuser(), PAGES[0]).then(() => { ok += 1 }, (error) => { assert.equal(error.error, 'too-many-requests'); assert.match(guestRefusal(error), /Try again in/) })
  assert.equal(ok, 400)
  // someone else is not held up by them
  await becomeGuest(device('203.0.113.200'), PAGES[0])
  // all day long: the day's count, on every server together
  for (const _ of people(40)) { later(10 * MINUTE); for (const __ of people(120)) await becomeGuest(abuser(), PAGES[0]).then(() => { ok += 1 }, () => {}) }
  assert.ok(ok <= 2 * LINK_GUESTS[1].count)
  const today = Math.floor(Date.now() / 86_400_000)
  const days = [...meteor.db.apiRateWindows.docs.values()].filter((row) => row._id.endsWith(`:86400:${today}`))
  assert.ok(days.every((row) => row.count <= 3000))
})

test('an IPv6 network of many small ones is held to four addresses\' worth', async () => {
  await world()
  const { createLinkGuestLimit } = await import('../web/app/server/common/link-guests.mjs')
  const { createWindowQuota } = await import('../web/app/server/actions/rate-limit.mjs')
  const take = createLinkGuestLimit({ quota: createWindowQuota({ collection: meteor.db.windowsV6 }), hash: async (b) => b, note() {} })
  let ok = 0
  for (const net of people(10)) for (const _ of people(300)) if (!await take(`2001:db8:7:${net}::/64`)) ok += 1
  assert.equal(ok, 1600)
  // a network refused for its neighbors keeps its own count
  const own = [...meteor.db.windowsV6.docs.values()].filter((row) => row._id.includes(':7:9::/64'))
  assert.ok(own.length && own.every((row) => row.count === 0), JSON.stringify(own))
  assert.equal(await take(null), null)
})

test('one student\'s own device starts ten guests a minute at most, and a start asked again is one guest', async () => {
  await world()
  const connection = device('203.0.113.9')
  const startKey = secret()
  const from = guestFrom(PAGES[0])
  for (const _ of people(10)) await call(createGuestFromLink, { connection }, { startKey, from })
  assert.equal(guests(), 1)
  await assert.rejects(call(createGuestFromLink, { connection }, { startKey, from }), refusedBy('too-many-requests'))
})

test('a link with a password: a class and a school enter it, and wrong ones stop the address at 30 an hour', async () => {
  await world()
  await linkProtection.protect({ kind: 'person', userId: 'teacher' }, { shareId: 'Secret0001', password: 'open sesame' })
  const enter = async (connection, userId, password, key = 'GuardKey01') => call(unlockLink, { connection, userId }, { key, password })
  for (const _ of people(350)) {
    const connection = device('203.0.113.9')
    assert.equal((await call(linkGate, { connection }, 'GuardKey01')).gate, 'password')
    const userId = await userOf(await becomeGuest(connection, { pathname: '/link/GuardKey01' }))
    assert.deepEqual(await enter(connection, userId, 'open sesame'), { unlocked: true })
    later(1500)
  }
  // an abuser on two protected links (each link also takes 20 wrong ones an hour from everyone)
  await Slates.insertAsync({ _id: 's4', shareId: 'Secret0002', userId: 'teacher', options: { isUnlisted: true } })
  await SlateAccess.insertAsync({ _id: 'g4', slateId: 's4', type: 'unlisted', userId: null, accessKey: 'GuardKey02', slateAccessPermissionId: 'READ' })
  await linkProtection.protect({ kind: 'person', userId: 'teacher' }, { shareId: 'Secret0002', password: 'other words' })
  later(HOUR)
  const answers = []
  for (const i of people(40)) await enter(device('198.51.100.66'), `x${i}`, `guess ${i}`, i % 2 ? 'GuardKey01' : 'GuardKey02').catch((error) => answers.push(error.error))
  assert.deepEqual(answers, [...Array(30).fill('wrong_password'), ...Array(10).fill('too-many-requests')])
  await assert.rejects(enter(device('198.51.100.66'), 'x99', 'open sesame'), refusedBy('too-many-requests'), 'the right one too')
  await enter(device('203.0.113.9'), 'y1', 'open sesame')
})

test('guesses sent all at once are held to the same number: the limit does not wait to count them', async () => {
  const { createWrongPasswords } = await import('../web/app/server/link-protection/wrong-tries.mjs')
  const soon = () => new Promise((resolve) => { setImmediate(resolve) })
  let checked = 0
  const guarded = createWrongPasswords({ tooMany: () => Object.assign(new Error('wait'), { code: 'too_many' }), now: () => 0 })
  const guess = async () => { checked += 1; await soon(); throw Object.assign(new Error('no'), { code: 'wrong_password' }) }
  const answers = await Promise.all(people(600).map(() => guarded('198.51.100.66', guess).catch((error) => error.code)))
  assert.equal(checked, 30)
  assert.equal(answers.filter((code) => code === 'too_many').length, 570)
  // ten classes at once with the right one all get in
  let most = 0
  let running = 0
  const right = async () => { running += 1; most = Math.max(most, running); await soon(); running -= 1; return 'in' }
  assert.ok((await Promise.all(people(350).map(() => guarded('203.0.113.9', right)))).every((answer) => answer === 'in'))
  assert.ok(most <= 30)

  const codes = createJoinLimiter({ now: () => 0 })
  checked = 0
  const tried = await Promise.all(people(800).map(() => codes.typed('198.51.100.66', guess).catch((error) => error.code)))
  assert.equal(checked, 30)
  assert.equal(tried.filter((out) => out.refused).length, 770)
  const joined = await Promise.all(people(700).map(() => codes.typed('203.0.113.9', right)))
  assert.ok(joined.every((out) => out.value === 'in'))
  // a failure that is no guess is not counted as one
  for (const _ of people(40)) await assert.rejects(codes.typed('203.0.113.8', async () => { throw new Error('already joined') }, () => false), /already joined/)
  const { lookup, login } = { lookup: /joinLimiter\.typed\(addressOf\(this\), \(\) => rosters\.lookupCode/, login: /ask\.secret \? \{ value: await claim\(\) \} : await joinLimiter\.typed\(address, claim/ }
  const roster = readFileSync(new URL('../web/app/server/roster/meteor.js', import.meta.url), 'utf8')
  assert.match(roster, lookup)
  assert.match(readFileSync(new URL('../web/app/server/roster/class-login.mjs', import.meta.url), 'utf8'), login)
})

test('class codes: ten classes type theirs in one minute, some wrong; guessing is as slow as it was', () => {
  const school = createJoinLimiter({ now: () => 0 })
  for (const student of people(350)) {
    // the name list, then their own name; one in 14 mistypes first
    if (student % 14 === 0) { assert.equal(school.allow('203.0.113.9'), true); school.wrong('203.0.113.9') }
    for (const step of ['look up', 'join']) assert.equal(school.allow('203.0.113.9'), true, `student ${student}: ${step}`)
  }
  // three more such schools on the same server
  for (const n of people(3)) for (const _ of people(700)) assert.equal(school.allow(`203.0.113.${20 + n}`), true)
  let at = 0
  const guesser = createJoinLimiter({ now: () => at })
  let tried = 0
  for (at = 0; at < HOUR; at += 1000) for (const _ of people(30)) if (guesser.allow('198.51.100.66')) { guesser.wrong('198.51.100.66'); tried += 1 }
  assert.equal(tried, 150, 'wrong codes an hour from one address')
})

test('35 signed in start their own slate in the same minute, and ten classes look around an hour', () => {
  for (const rule of rules) rule.seen.clear()
  const ask = (name, i, address = '203.0.113.9') => limited({ type: 'method', name, connectionId: `d${i}`, clientAddress: address, userId: name === trailVisitor ? null : `s${i}` })
  for (const i of people(35)) for (const _ of people(2)) ask(CONSTANTS.methods.firstSlate.create, i)
  for (const i of people(350)) for (const _ of people(6)) ask(trailVisitor, i)
  // one person keeps their own limit, and an address has one
  for (const _ of people(3)) ask(CONSTANTS.methods.firstSlate.create, 1)
  assert.throws(() => ask(CONSTANTS.methods.firstSlate.create, 1), refusedBy('too-many-requests'))
  for (const i of people(60)) { try { ask(CONSTANTS.methods.firstSlate.create, 1000 + i) } catch { /* past 120 */ } }
  assert.throws(() => ask(CONSTANTS.methods.firstSlate.create, 5000), refusedBy('too-many-requests'))
})

test('saving and course answers have no limit by address, and opening the live room has one above a school', () => {
  const byAddress = new Map(rules.filter((r) => r.matcher.clientAddress).map((r) => [r.matcher.name, r.count]))
  const source = readFileSync(new URL('../web/app/server/methods/collaborators.js', import.meta.url), 'utf8')
  for (const name of [CONSTANTS.methods.slates.update, CONSTANTS.methods.slates.open, 'creativeSlates.save', 'slates.copy', 'learn.enroll', 'learn.courseStep']) assert.equal(byAddress.has(name), false, name)
  for (const name of ['init', 'refresh']) assert.ok(Number(new RegExp(`name: ${name}, clientAddress: \\(\\) => true \\}, (\\d+), 60000`).exec(source)[1]) >= 350, name)
  // joining an editable link counts with the other guests who come from one
  assert.match(readFileSync(new URL('../web/app/server/methods/creative-slates.js', import.meta.url), 'utf8'), /if \(!receipt\) throw unavailable\(\)\n[^\n]*\n    await takeLinkGuest\(this\.connection\)/)
})

test('more guests, no more free agent use: 35 and 350 guests of one address share the same count and spend', async () => {
  const { DEFAULT_AGENT_ALLOWANCE, agentAddressKey, agentPerAddress, agentPerDay, holdAgentAllowance } = await import('../web/app/server/metering/agent-allowance.mjs')
  const { guardsPass } = await import('../web/app/server/metering/holds.mjs')
  const { resolveMetering } = await import('../web/app/server/metering/policy.mjs')
  const { placeOf } = await import('../web/app/server/metering/address-store-meteor.js')
  const settings = resolveMetering()
  const used = async (students) => {
    const rows = new Map()
    const put = (key, inc) => { const row = rows.get(key) || {}; for (const [k, v] of Object.entries(inc)) row[k] = (row[k] || 0) + v; rows.set(key, row) }
    const io = {
      async get(_, key) { return rows.get(key) ? { ...rows.get(key) } : null },
      async incIf(_, key, inc, guards) { if (!guardsPass(rows.get(key) || {}, guards)) return false; put(key, inc); return true },
      async add(_, key, fields) { put(key, fields) },
    }
    const at = Date.now() + 3 * 86_400_000
    const day = new Date(at).toISOString().slice(0, 10)
    let ok = 0
    for (const i of people(students)) for (const _ of people(3)) {
      const hold = await holdAgentAllowance(io, {
        tier: 'guest', perDay: agentPerDay('guest', settings), perAddress: agentPerAddress('guest', settings), counts: true,
        keys: { day: `user:g${i}:${day}`, global: 'global:m', globalDay: `global:${day}`, address: agentAddressKey('guest', await placeOf('203.0.113.9', at), day) },
        ceilingMicros: 1000, estimateMicros: 500, globalCap: 1e12, now: at,
        personMicrosPerDay: DEFAULT_AGENT_ALLOWANCE.personMicrosPerDay, cloudMicrosPerDay: DEFAULT_AGENT_ALLOWANCE.cloudMicrosPerDay,
        guestCloudMicrosPerDay: DEFAULT_AGENT_ALLOWANCE.guestCloudMicrosPerDay, guestMicrosPerAddressPerDay: DEFAULT_AGENT_ALLOWANCE.guestMicrosPerAddressPerDay,
      })
      if (hold.ok) ok += 1
    }
    return ok
  }
  assert.equal(await used(35), DEFAULT_AGENT_ALLOWANCE.guestPerAddressPerDay)
  assert.equal(await used(350), DEFAULT_AGENT_ALLOWANCE.guestPerAddressPerDay)
})
