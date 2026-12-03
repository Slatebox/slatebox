// Course assignment emails (Slatebox Learn, server/learn/assignment-mail.mjs): one plain invite when a course is
// assigned to an address, with a link and a way to stop course emails or say "this is not me"; rate-limited; never on
// a test server unless the address is one of our own test inboxes; never for K-12 teachers' learners or student or
// K-12 addresses. Every address here is example.com / example.org / example.edu: nothing is ever sent.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Readable } from 'node:stream'
import {
  ASSIGNMENT_MAIL_LIMITS, addressHash, classroomMailBlock, courseAssignedMail, courseMailRoutes, createAssignmentMail,
  isMailToken, newMailToken, pickedChoice, serverMailBlock, stopPage, tokenHash,
} from '../web/app/server/learn/assignment-mail.mjs'
import { useDomainData } from '../web/app/server/education/domains.mjs'
import { createLearnAssignments } from '../web/app/server/learn/assignments.mjs'
import { fakeCollection } from './project-test-stores.mjs'
import { world } from './learn-test-world.mjs'

const PROD = { public: { env: 'prod' } }

function fakes({ settings = PROD, mailAvailable = true, start = Date.parse('2026-12-03T10:00:00Z') } = {}) {
  let at = start
  const rows = new Map()
  const opted = new Map()
  const outbox = []
  const forgotten = []
  let n = 0
  const matches = (row, match) => Object.entries(match).every(([key, value]) => row[key] === value)
  const mail = createAssignmentMail({
    sent: {
      insert: async (row) => { rows.set(row._id, row) },
      byToken: async (hash) => rows.get(hash) ?? null,
      count: async (match, since) => [...rows.values()].filter((row) => matches(row, match) && (!since || row.at.getTime() >= since)).length,
    },
    optOuts: { has: async (hash) => opted.has(hash), add: async (hash, value) => { opted.set(hash, value) } },
    send: async (message) => { outbox.push(message) },
    serverBlock: (email) => serverMailBlock({ settings, mailAvailable, email }),
    classroomBlock: async ({ assigner, email }) => classroomMailBlock({ assigner, email }),
    forget: async (what) => { forgotten.push(what) },
    appOrigin: () => 'https://app.example.com/',
    now: () => at,
    newToken: () => newMailToken(Buffer.alloc(32, ++n)),
    log: { error: () => {} },
  })
  return { mail, rows, opted, outbox, forgotten, add: (ms) => { at += ms } }
}

const drive = { _id: 'p1', course: { title: 'Security basics' } }
const ana = { _id: 'ana', name: 'Ana Lee', education: null }

test('one plain invite: the course, a link to it, the stop link and one-click unsubscribe headers', async () => {
  const f = fakes()
  const out = await f.mail.afterAssign({ assigner: ana, drive, email: 'Ivy+work@Example.com', dueAt: new Date('2026-12-31T00:00:00Z') })
  assert.deepEqual(out, { emailed: true, reason: null })
  assert.equal(f.outbox.length, 1)
  const [message] = f.outbox
  // the address as assigned (+tag kept: the invitation is for it), lowercase
  assert.equal(message.to, 'ivy+work@example.com')
  assert.equal(message.subject, 'You\'ve been asked to take "Security basics" on Slatebox')
  assert.match(message.text, /Ana Lee assigned you the course "Security basics"\. It is due December 31, 2026\./)
  assert.match(message.text, /Open the course: https:\/\/app\.example\.com\/projects\/p1\?tab=course/)
  const stop = message.text.match(/https:\/\/app\.example\.com\/course-mail\/([A-Za-z0-9_-]+)/)
  assert.ok(stop && isMailToken(stop[1]), 'the stop link carries a token')
  assert.equal(message.headers['List-Unsubscribe'], `<${stop[0]}>`)
  assert.equal(message.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click')
  // only the token's hash is kept
  assert.ok(f.rows.has(tokenHash(stop[1])))
  assert.ok(![...f.rows.keys()].includes(stop[1]))
  assert.doesNotMatch(message.html, /<script/i)
})

test('never twice for one course and address; re-assigning never sends; limits per sender and per address', async () => {
  const f = fakes()
  assert.equal((await f.mail.afterAssign({ assigner: ana, drive, email: 'ivy@example.com' })).emailed, true)
  assert.deepEqual(await f.mail.afterAssign({ assigner: ana, drive, email: 'IVY@example.com' }), { emailed: false, reason: 'already-sent' })
  assert.deepEqual(await f.mail.afterAssign({ assigner: ana, drive, email: 'zed@example.com', updated: true }), { emailed: false, reason: 'already-sent' })
  // the address: at most perAddressDay course emails a day, across courses
  for (let i = 2; i <= ASSIGNMENT_MAIL_LIMITS.perAddressDay; i += 1) {
    assert.equal((await f.mail.afterAssign({ assigner: { ...ana, _id: `a${i}` }, drive: { ...drive, _id: `p${i}` }, email: 'ivy@example.com' })).emailed, true)
  }
  assert.equal((await f.mail.afterAssign({ assigner: { ...ana, _id: 'a9' }, drive: { ...drive, _id: 'p9' }, email: 'ivy@example.com' })).reason, 'busy-address')
  f.add(25 * 3_600_000)
  assert.equal((await f.mail.afterAssign({ assigner: { ...ana, _id: 'a9' }, drive: { ...drive, _id: 'p9' }, email: 'ivy@example.com' })).emailed, true, 'a day later')
  // the sender: perAssignerHour an hour
  const g = fakes()
  for (let i = 0; i < ASSIGNMENT_MAIL_LIMITS.perAssignerHour; i += 1) {
    assert.equal((await g.mail.afterAssign({ assigner: ana, drive, email: `p${i}@example.com` })).emailed, true)
  }
  assert.equal((await g.mail.afterAssign({ assigner: ana, drive, email: 'one-more@example.com' })).reason, 'busy-assigner')
  assert.equal(g.outbox.length, ASSIGNMENT_MAIL_LIMITS.perAssignerHour)
})

test('on Cloud an assigner who has not confirmed their own address sends nothing; the +tag form shares opt-outs and limits', async () => {
  const f = fakes()
  assert.deepEqual(await f.mail.afterAssign({ assigner: { ...ana, unconfirmed: true }, drive, email: 'ivy@example.com' }), { emailed: false, reason: 'unconfirmed-assigner' })
  assert.equal(f.outbox.length, 0)
  assert.equal(f.rows.size, 0, 'nothing recorded')
  // one course, one address: ivy+a and ivy are one person for the once-per-course rule and for stop
  assert.equal((await f.mail.afterAssign({ assigner: ana, drive, email: 'Ivy+A@example.com' })).emailed, true)
  assert.deepEqual(await f.mail.afterAssign({ assigner: ana, drive, email: 'ivy@example.com' }), { emailed: false, reason: 'already-sent' })
  const token = f.outbox[0].text.match(/course-mail\/([A-Za-z0-9_-]+)/)[1]
  await f.mail.stop(token, 'not-me')
  // This is not me forgets the invitation for the address as assigned (the one the projects core keeps)
  assert.deepEqual(f.forgotten, [{ projectId: 'p1', email: 'ivy+a@example.com' }])
  assert.equal((await f.mail.afterAssign({ assigner: ana, drive: { ...drive, _id: 'p2' }, email: 'ivy@example.com' })).reason, 'opted-out')
})

test('a test server mails only our own test inboxes; a server with no mail or with course emails off sends none', () => {
  assert.equal(serverMailBlock({ settings: { public: { env: 'test' } }, mailAvailable: true, email: 'ivy@example.com' }), 'test-inbox')
  assert.equal(serverMailBlock({ settings: { public: { env: 'dev' } }, mailAvailable: true, email: 'ivy@example.com' }), 'test-inbox')
  assert.equal(serverMailBlock({ settings: {}, mailAvailable: true, email: 'ivy@example.com' }), 'test-inbox', 'no env named: treated as a test server')
  const ours = { public: { env: 'test' }, learn: { testInboxes: ['qa@example.org', '@inbox.example.net'] } }
  assert.equal(serverMailBlock({ settings: ours, mailAvailable: true, email: 'QA@example.org' }), null)
  assert.equal(serverMailBlock({ settings: ours, mailAvailable: true, email: 'any@inbox.example.net' }), null)
  assert.equal(serverMailBlock({ settings: ours, mailAvailable: true, email: 'any@notinbox.example.net' }), 'test-inbox')
  assert.equal(serverMailBlock({ settings: PROD, mailAvailable: true, email: 'ivy@example.com' }), null)
  assert.equal(serverMailBlock({ settings: { public: { env: 'selfhost' } }, mailAvailable: true, email: 'ivy@example.com' }), null)
  assert.equal(serverMailBlock({ settings: PROD, mailAvailable: false, email: 'ivy@example.com' }), 'off')
  assert.equal(serverMailBlock({ settings: { ...PROD, learn: { assignmentMail: false } }, mailAvailable: true, email: 'ivy@example.com' }), 'off')
})

test('off for classroom students and under-13s: a K-12 teacher assigning, a K-12 school address, a student address', async () => {
  useDomainData({ k12: { hosts: ['district.example.org'] } })
  try {
    assert.equal(classroomMailBlock({ assigner: { education: { track: 'k12', status: 'verified' } }, email: 'parent@example.com' }), 'k12-teacher')
    assert.equal(classroomMailBlock({ assigner: ana, email: 'kid@district.example.org' }), 'k12-address')
    assert.equal(classroomMailBlock({ assigner: ana, email: 'kid@springfield.k12.il.us' }), 'k12-address')
    assert.equal(classroomMailBlock({ assigner: ana, email: 'kid@students.uni.example.edu' }), 'student-address')
    assert.equal(classroomMailBlock({ assigner: { education: { track: 'higher-ed' } }, email: 'colleague@example.com' }), null)
    const f = fakes()
    assert.deepEqual(await f.mail.afterAssign({ assigner: { ...ana, education: { track: 'k12' } }, drive, email: 'parent@example.com' }), { emailed: false, reason: 'k12-teacher' })
    assert.equal(f.outbox.length, 0)
  } finally {
    useDomainData({})
  }
})

test('stop course emails and this is not me: recorded by address hash, not-me takes back the invitation; unknown tokens are gone', async () => {
  const f = fakes()
  await f.mail.afterAssign({ assigner: ana, drive, email: 'ivy@example.com' })
  const token = f.outbox[0].text.match(/course-mail\/([A-Za-z0-9_-]+)/)[1]
  assert.deepEqual(await f.mail.page(token), { stopped: false })
  assert.deepEqual(await f.mail.stop(token, 'stop'), { ok: true, choice: 'stop' })
  assert.deepEqual(await f.mail.page(token), { stopped: true })
  assert.deepEqual(await f.mail.afterAssign({ assigner: ana, drive: { ...drive, _id: 'p2' }, email: 'ivy@example.com' }), { emailed: false, reason: 'opted-out' })
  assert.deepEqual(await f.mail.stop(token, 'not-me'), { ok: true, choice: 'not-me' })
  assert.deepEqual(f.forgotten, [{ projectId: 'p1', email: 'ivy@example.com' }])
  assert.equal(f.opted.get(addressHash('ivy@example.com')).notMe, true)
  assert.equal(await f.mail.page('nope'), null)
  assert.equal(await f.mail.page(newMailToken(Buffer.alloc(32, 200))), null)
  assert.equal(await f.mail.stop('x'.repeat(43), 'stop'), null)
})

// a request to the page, as express hands it
function request(method, token, body = '') {
  const req = Readable.from(body ? [Buffer.from(body)] : [])
  Object.assign(req, { method, params: { token }, headers: { 'content-type': 'application/x-www-form-urlencoded' }, socket: { remoteAddress: '203.0.113.9' }, body: {} })
  return req
}
function response() {
  const res = { statusCode: 0, headers: {}, body: '', headersSent: false }
  res.setHeader = (name, value) => { res.headers[name.toLowerCase()] = value }
  res.end = (html) => { res.body = html; res.headersSent = true }
  return res
}

test('the stop page: two buttons, no script, no caching; a POST records the choice; mail clients\' one-click is a stop', async () => {
  const f = fakes()
  await f.mail.afterAssign({ assigner: ana, drive, email: 'ivy@example.com' })
  const token = f.outbox[0].text.match(/course-mail\/([A-Za-z0-9_-]+)/)[1]
  const [get, post] = courseMailRoutes({ mail: () => f.mail })
  let res = response()
  await get.handler(request('GET', token), res)
  assert.equal(res.statusCode, 200)
  assert.match(res.body, /value="stop">Stop course emails</)
  assert.match(res.body, /value="not-me">This is not me</)
  assert.doesNotMatch(res.body, /<script|ivy@example\.com|Security basics/i, 'never the address or the course')
  assert.equal(res.headers['cache-control'], 'no-store')
  assert.match(res.headers['content-security-policy'], /default-src 'none'/)
  res = response()
  await post.handler(request('POST', token, 'List-Unsubscribe=One-Click'), res)
  assert.equal(res.statusCode, 200)
  assert.match(res.body, /data-course-mail="stopped"/)
  res = response()
  await post.handler(request('POST', token, 'choice=not-me'), res)
  assert.match(res.body, /data-course-mail="not-me"/)
  res = response()
  await post.handler(request('POST', token, 'choice=delete-everything'), res)
  assert.equal(res.statusCode, 400)
  res = response()
  await get.handler(request('GET', 'unknown'), res)
  assert.equal(res.statusCode, 404)
  assert.match(res.body, /data-course-mail="gone"/)
  // a body parser that already read the stream (express marks it _body) never leaves the page waiting
  res = response()
  const read = request('POST', token)
  Object.assign(read, { _body: true, body: {} })
  read.on = () => read
  await post.handler(read, res)
  assert.equal(res.statusCode, 400)
  assert.equal(pickedChoice('choice=stop'), 'stop')
  assert.equal(pickedChoice(''), null)
  assert.match(stopPage({ state: 'pick', already: true }), /already gets no course emails/)
})

test('learn.assign by email: the course email goes once the assignment is kept, and says so (emailed); by account or team it never does', async () => {
  const t = await world()
  const f = fakes()
  const calls = []
  const assignments = createLearnAssignments({
    collection: fakeCollection(),
    projectsCore: t.w.core,
    now: t.clock.now,
    async onAssigned({ who, drive: course, input, updated, dueAt }) {
      calls.push(input.email)
      return f.mail.afterAssign({ assigner: { _id: who.user._id, name: 'Ana' }, drive: course, email: input.email, dueAt, updated })
    },
  })
  const first = await assignments.assign(t.person('ana'), { projectId: t.projectId, email: 'Ivy@Example.com', dueAt: '2026-12-31' })
  assert.deepEqual([first.invited, first.emailed], [true, true])
  const again = await assignments.assign(t.person('ana'), { projectId: t.projectId, email: 'ivy@example.com', dueAt: '2027-01-31' })
  assert.deepEqual([again.updated, again.emailed], [true, false])
  const byAccount = await assignments.assign(t.person('ana'), { projectId: t.projectId, userId: 'ben' })
  assert.equal(byAccount.emailed, false)
  assert.deepEqual(calls, ['Ivy@Example.com', 'ivy@example.com'], 'only assignments by email ask')
  assert.equal(f.outbox.length, 1)
  assert.equal(f.outbox[0].to, 'ivy@example.com')
  // a failing mail path never fails the assignment
  const broken = createLearnAssignments({ collection: fakeCollection(), projectsCore: t.w.core, now: t.clock.now, onAssigned: async () => { throw new Error('mail down') } })
  const kept = await broken.assign(t.person('ana'), { projectId: t.projectId, email: 'zed@example.com' })
  assert.deepEqual([kept.invited, kept.emailed], [true, false])
})

test('the email\'s words: one line subject from a course title with line breaks; no name, "Someone on Slatebox"', () => {
  const mail = courseAssignedMail({ courseTitle: 'Line\none\r\nBcc: x@example.com', assignerName: '', url: 'https://app.example.com/projects/p1?tab=course', stopUrl: 'https://app.example.com/course-mail/t' })
  assert.doesNotMatch(mail.subject, /[\r\n]/)
  assert.match(mail.text, /Someone on Slatebox assigned you the course/)
  assert.match(mail.text, /Stop course emails or tell us this is not you \(https:\/\/app\.example\.com\/course-mail\/t\)/)
})
