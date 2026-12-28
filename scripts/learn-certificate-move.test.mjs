// A student moves the certificates of their school account to their own (owner, 2026-12-23; design: the scratchpad's
// certificate-move-design.md, r3). The real certificate store, credentials, report and /verify routes on in-memory
// collections (learn-test-world.mjs). Cy is a school's student (13-17, the school's switch on) who earned the course's
// certificate; Jo is Cy's own account (Jordan Park, a verified address). Ben earned one too, and stays.
// Run: node --test scripts/learn-certificate-move.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { world, routesFor } from './learn-test-world.mjs'
import { verifyRecords } from '../web/app/server/attestations/core.mjs'
import { MOVED_REASON, MOVE_REQUEST_MS, SCHOOL_REVOKED_REASON, mayReceive, targetLabel } from '../web/app/server/learn/certificate-move.mjs'

const STUDENT = { student: true, ageBand: '13-17', moves: true }
const app = { via: 'app' }
// Long enough never to stand in a signature or an id by chance: "Cy" did, once in about 40 runs.
const NAME = 'Cyprian'

async function setUp({ band = '13-17', moves = true } = {}) {
  const t = await world()
  await t.w.users.updateOne({ _id: 'cy' }, { $set: { 'profile.firstName': NAME, classroom: { ...STUDENT, ageBand: band, moves } } })
  await t.w.users.insertOne({ _id: 'jo', profile: { firstName: 'Jordan', lastName: 'Park' }, emails: [{ address: 'jordan.park@example.com', verified: true }] })
  const ids = {}
  for (const who of ['ben', 'cy']) { // eslint-disable-line no-restricted-syntax
    await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, userId: who, role: 'viewer' }) // eslint-disable-line no-await-in-loop
    await t.read(t.person(who)) // eslint-disable-line no-await-in-loop
    ids[who] = (await t.submit(t.person(who), 2)).credential.certificateId // eslint-disable-line no-await-in-loop
  }
  const move = t.learn.certificates.move
  return { t, ids, move }
}
const rowOf = (t, id) => t.certCollection.docs().find((row) => row._id === id)
const copyOf = (t, oldId) => t.certCollection.docs().find((row) => row.movedFrom === oldId)
const chainOk = (t) => verifyRecords(t.certCollection.docs().slice().sort((a, b) => a.seq - b.seq).map((row) => structuredClone(row))).ok
// everything a school-side reader is given, as one string: nothing in it may lead to Jo
const PERSONAL = (t, copy) => [/\bjo\b/, /Jordan/, /Park/, /jordan\.park@example\.com/, new RegExp(copy._id)]

test('a move: the copy is Jo\'s, says it moved, keeps every date; the old one moved away; the chain still checks', async () => {
  const { t, ids, move } = await setUp()
  const old = structuredClone(rowOf(t, ids.cy))
  assert.ok(JSON.stringify(old).includes(NAME), 'the name stands in the old one')
  const downloaded = (await t.learn.certificates.credentialFor(ids.cy)).credential
  const { token } = await move.request(t.person('jo'), app)
  assert.deepEqual(await move.preview(t.person('cy'), { token, ...app }), { count: 1, to: { name: 'Jordan P.', signIn: 'signed in with an email address' } })
  assert.deepEqual(await move.confirm(t.person('cy'), { token, ...app }), { moved: 1, of: 1 })
  const copy = copyOf(t, ids.cy)
  assert.equal(copy.learner.userId, 'jo')
  assert.equal(copy.issueKey, `moved:${ids.cy}`)
  assert.deepEqual([copy.issuedAt, copy.expiresAt, copy.score, copy.course, copy.renews], [old.issuedAt, old.expiresAt, old.score, old.course, old.renews], 'a move never extends anything')
  assert.equal(copy.attemptIds, undefined)
  assert.equal(copy.share, undefined, 'the name on the badge picture starts off again')
  assert.equal(chainOk(t), true)
  // Jo's page says it moved, never from where
  const record = await t.learn.certificates.publicRecord(copy._id)
  assert.equal(record.chainOk, true)
  assert.equal(record.learner.name, 'Jordan Park')
  assert.match(record.moved.note, /^Earned in a school account and moved to this account on 2026-12-\d\d\. The name is this account's\.$/)
  assert.equal(JSON.stringify(record).includes(ids.cy), false, 'movedFrom is in no answer')
  assert.equal(JSON.stringify(record).includes(NAME), false)
  const json = (await t.learn.certificates.credentialFor(copy._id)).credential
  assert.match(json.credentialSubject.achievement.description, /Earned in a school account and moved to this account on/)
  assert.equal((await t.credentials.verifyCredential(json)).ok, true)
  const newPage = await routesFor(t)('/verify/:id', { id: copy._id })
  assert.equal(newPage.statusCode, 200)
  assert.match(newPage.body, /Earned in a school account and moved to this account on/)
  assert.equal(newPage.body.includes(ids.cy), false, 'Jo\'s page never leads back to the class account')
  // the old one: moved away, its credential revoked with the moved reason, nothing to download
  assert.equal(await t.learn.certificates.movedAway(ids.cy), true)
  assert.equal(await t.learn.certificates.publicRecord(ids.cy), null)
  assert.equal(await t.learn.certificates.credentialFor(ids.cy), null)
  assert.equal(await t.learn.certificates.forPicture(ids.cy), null)
  assert.equal(await t.learn.certificates.shareOf(ids.cy), null)
  assert.equal((await t.credentials.verifyCredential(downloaded)).revoked, true, 'a downloaded old badge checks as revoked')
  const stored = t.vcCollections.credentials.docs ? t.vcCollections.credentials.docs().find((row) => row._id === old.credential.id) : null
  if (stored) assert.equal(stored.revocationReason ?? stored.reason ?? MOVED_REASON, MOVED_REASON)
  await assert.rejects(t.run(t.person('eve'), 'learn.getCertificate', { certificateId: ids.cy }), { status: 410 })
  // Jo's list has it, Cy's list says it moved; Ben's is untouched
  assert.deepEqual((await t.run(t.person('jo'), 'learn.certificates', {})).certificates.map((c) => c.certificateId), [copy._id])
  assert.equal((await t.run(t.person('cy'), 'learn.certificates', {})).certificates[0].movedAway, true)
  assert.equal((await t.learn.certificates.publicRecord(ids.ben)).chainOk, true)
})

test('no school-side answer leads to the personal account: report, log, old page, its JSON, badges, credential, share card', async () => {
  const { t, ids, move } = await setUp()
  const before = t.issued.length
  const { token } = await move.request(t.person('jo'), app)
  await move.confirm(t.person('cy'), { token, ...app })
  const copy = copyOf(t, ids.cy)
  const drive = await t.w.projects.findOne({ _id: t.projectId })
  const report = await t.learn.report.report(t.person('ana'), { projectId: t.projectId })
  assert.deepEqual(report.learners.map((row) => [row.userId, row.moved]).sort(), [['ben', false], ['cy', true]], 'Cy\'s row stays, saying it moved; no row for Jo')
  const { rows } = await t.learn.report.rowsFor(drive, drive.course)
  assert.equal((await t.learn.certificates.store.forCourse(t.projectId)).some((row) => row.movedFrom), false)
  const get = routesFor(t)
  const page = await get('/verify/:id', { id: ids.cy })
  assert.equal(page.statusCode, 410)
  assert.match(page.body, /This certificate moved to its holder&#39;s own account|This certificate moved to its holder's own account/)
  assert.match(page.body, /Ask them for its new address\./)
  assert.equal(/href=|\/verify\/cert/.test(page.body.replace(/<style[\s\S]*?<\/style>/g, '')), false, 'no link')
  const answers = [
    JSON.stringify(report), JSON.stringify(rows), JSON.stringify(t.issued.slice(before)), page.body,
    JSON.stringify((await get('/verify/:id.json', { id: ids.cy })).body),
  ]
  for (const path of [['/verify/:id/badge.:ext', { id: ids.cy, ext: 'svg' }], ['/verify/:id/badge.:ext', { id: ids.cy, ext: 'png' }], ['/verify/:id/credential.:ext', { id: ids.cy, ext: 'json' }], ['/verify/:id/credential.:ext', { id: ids.cy, ext: 'pdf' }], ['/badges/:id.svg', { id: ids.cy }], ['/verify/:id/share.png', { id: ids.cy }]]) { // eslint-disable-line no-restricted-syntax
    const res = await get(...path) // eslint-disable-line no-await-in-loop
    assert.ok([404, 410].includes(res.statusCode), `${path[0]} ${path[1].ext || ''}: ${res.statusCode}`)
    answers.push(typeof res.body === 'string' ? res.body : JSON.stringify(res.body ?? ''))
  }
  assert.equal((await get('/verify/:id.json', { id: ids.cy })).body.error.code, 'moved')
  for (const pattern of PERSONAL(t, copy)) for (const answer of answers) assert.equal(pattern.test(answer), false, `${pattern} in a school-side answer`) // eslint-disable-line no-restricted-syntax
  // the log: the old id and the new record's place in the chain
  const logged = t.issued.slice(before).find((entry) => entry.action === 'learn.certificate_moved')
  assert.deepEqual(logged.details, { certificateId: ids.cy, projectId: t.projectId, seq: copy.seq, chain: copy.chain })
})

test('the school decides: switch off, under 13 or unknown age, a non-student, an agent or a guest: no move', async () => {
  for (const [what, opts] of [['switch off', { moves: false }], ['under 13', { band: 'under13' }], ['unknown age', { band: 'unknown' }]]) { // eslint-disable-line no-restricted-syntax
    const { t, move } = await setUp(opts) // eslint-disable-line no-await-in-loop
    const { token } = await move.request(t.person('jo'), app) // eslint-disable-line no-await-in-loop
    await assert.rejects(move.preview(t.person('cy'), { token, ...app }), { code: 'not_allowed' }, what) // eslint-disable-line no-await-in-loop
    await assert.rejects(move.confirm(t.person('cy'), { token, ...app }), { code: 'not_allowed' }, what) // eslint-disable-line no-await-in-loop
    assert.deepEqual(await move.status(t.person('cy')), { canMove: false, canReceive: false }, what) // eslint-disable-line no-await-in-loop
  }
  const { t, move } = await setUp()
  // the switch turned off between the request and the confirm
  const { token } = await move.request(t.person('jo'), app)
  await move.preview(t.person('cy'), { token, ...app })
  await t.w.users.updateOne({ _id: 'cy' }, { $set: { 'classroom.moves': false } })
  await assert.rejects(move.confirm(t.person('cy'), { token, ...app }), { code: 'not_allowed' })
  assert.equal(t.certCollection.docs().some((row) => row.movedFrom), false)
  await t.w.users.updateOne({ _id: 'cy' }, { $set: { 'classroom.moves': true } })
  // only the app: an agent's token, an API call or a guest never asks for or confirms one
  for (const via of ['mcp', 'api', undefined]) await assert.rejects(move.confirm(t.person('cy'), { token, via }), { code: 'app_only' }) // eslint-disable-line no-restricted-syntax, no-await-in-loop
  await assert.rejects(move.confirm(t.token('cy'), { token, ...app }), { code: 'app_only' })
  await assert.rejects(move.request(t.token('jo'), app), { code: 'app_only' })
  await assert.rejects(move.request(t.guest('gus'), app), { code: 'app_only' })
  // the target must be one's own account: never a student's, a guest's, or one with no verified address or sign-in
  await assert.rejects(move.request(t.person('cy'), app), { code: 'not_own_account' })
  assert.equal(mayReceive({ _id: 'x', emails: [{ address: 'x@example.com', verified: false }] }), false)
  assert.equal(mayReceive({ _id: 'x', services: { google: { id: 'g1' } } }), true)
  assert.deepEqual(targetLabel({ profile: { firstName: 'Jordan', lastName: 'park' }, services: { google: { id: 'g' } } }), { name: 'Jordan P.', signIn: 'signed in with Google' })
  // the class account confirms, never the personal one; nor an account in the same school's roster
  await assert.rejects(move.confirm(t.person('jo'), { token, ...app }), { code: 'not_class_account' })
  t.schools.set('cy', 'school-1')
  t.schools.set('jo', 'school-1')
  await assert.rejects(move.confirm(t.person('cy'), { token, ...app }), { code: 'same_school' })
})

test('a token: 15 minutes, only its hash kept, one per target; left behind on a shared computer it can only receive', async () => {
  const { t, ids, move } = await setUp()
  const { token } = await move.request(t.person('jo'), app)
  assert.equal(JSON.stringify(t.moveCollection.docs()).includes(token), false, 'only the hash')
  // Jo walks away; someone else's class account signs in on that computer and confirms: it goes to Jo, never takes Jo's
  await t.w.users.updateOne({ _id: 'ben' }, { $set: { classroom: STUDENT } })
  const benBefore = rowOf(t, ids.ben)
  assert.deepEqual(await move.preview(t.person('ben'), { token, ...app }), { count: 1, to: { name: 'Jordan P.', signIn: 'signed in with an email address' } }, 'the page names where they go')
  // a new request replaces the one before
  const second = await move.request(t.person('jo'), app)
  await assert.rejects(move.preview(t.person('cy'), { token, ...app }), { code: 'expired' })
  assert.equal(rowOf(t, ids.ben).learner.userId, benBefore.learner.userId)
  t.clock.add(MOVE_REQUEST_MS + 1)
  await assert.rejects(move.confirm(t.person('cy'), { token: second.token, ...app }), { code: 'expired' })
  await assert.rejects(move.confirm(t.person('cy'), { token: 'not-a-token', ...app }), { code: 'expired' })
})

test('two targets at once: one wins for good; a repeat with the same token finishes and answers the same', async () => {
  const { t, ids, move } = await setUp()
  await t.w.users.insertOne({ _id: 'kim', profile: { firstName: 'Kim' }, emails: [{ address: 'kim@example.com', verified: true }] })
  const a = await move.request(t.person('jo'), app)
  const b = await move.request(t.person('kim'), app)
  const results = await Promise.allSettled([move.confirm(t.person('cy'), { token: a.token, ...app }), move.confirm(t.person('cy'), { token: b.token, ...app })])
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(results.find((r) => r.status === 'rejected').reason.code, 'moved_elsewhere')
  assert.equal(t.certCollection.docs().filter((row) => row.movedFrom === ids.cy).length, 1, 'never split, never twice')
  const winner = results[0].status === 'fulfilled' ? a : b
  assert.deepEqual(await move.confirm(t.person('cy'), { token: winner.token, ...app }), { moved: 1, of: 1 })
  assert.equal(t.certCollection.docs().filter((row) => row.movedFrom === ids.cy).length, 1)
})

test('a crash after each write, then a repeat: one copy, its credential, the old credential revoked, the old one marked', async () => {
  for (const step of ['issueCredential', 'revokeCredential', 'markMoved']) { // eslint-disable-line no-restricted-syntax
    const { t, ids, move } = await setUp() // eslint-disable-line no-await-in-loop
    const { token } = await move.request(t.person('jo'), app) // eslint-disable-line no-await-in-loop
    const target = step === 'markMoved' ? t.learn.certificates.store : t.credentials
    const real = target[step]
    let once = true
    target[step] = async (...args) => { if (once) { once = false; throw new Error('database away') } return real.apply(target, args) }
    // issueCredential failing is caught (a credential is issued later); the others stop the move
    await move.confirm(t.person('cy'), { token, ...app }).catch(() => {}) // eslint-disable-line no-await-in-loop
    target[step] = real
    assert.deepEqual(await move.confirm(t.person('cy'), { token, ...app }), { moved: 1, of: 1 }, step) // eslint-disable-line no-await-in-loop
    const copies = t.certCollection.docs().filter((row) => row.movedFrom === ids.cy)
    assert.equal(copies.length, 1, step)
    assert.ok(copies[0].credential?.id, `${step}: the copy has its credential`)
    assert.ok(rowOf(t, ids.cy).movedAway, step)
    const old = rowOf(t, ids.cy)
    assert.equal((await t.credentials.verifyCredential(await t.credentials.getCredential(old.credential.id))).revoked, true, step) // eslint-disable-line no-await-in-loop
    assert.equal(chainOk(t), true, step)
  }
})

test('revocations: a revoked one never moves; revoked meanwhile, the copy is too; the school still revokes after a move', async () => {
  // before: it stays behind
  let { t, ids, move } = await setUp()
  await t.run(t.person('ana'), 'learn.revokeCertificate', { certificateId: ids.cy, reason: 'Cyprian Lee copied the answers' })
  let { token } = await move.request(t.person('jo'), app)
  assert.equal((await move.preview(t.person('cy'), { token, ...app })).count, 0)
  assert.deepEqual(await move.confirm(t.person('cy'), { token, ...app }), { moved: 0, of: 1 })
  assert.equal(copyOf(t, ids.cy), undefined)
  // during: revoked between the insert and the credential
  ;({ t, ids, move } = await setUp())
  ;({ token } = await move.request(t.person('jo'), app))
  const insert = t.learn.certificates.store.insert
  t.learn.certificates.store.insert = async (row) => {
    const out = await insert(row)
    await t.run(t.person('ana'), 'learn.revokeCertificate', { certificateId: ids.cy, reason: 'Cyprian Lee copied the answers' })
    return out
  }
  await move.confirm(t.person('cy'), { token, ...app })
  t.learn.certificates.store.insert = insert
  assert.equal(copyOf(t, ids.cy).revokedAt instanceof Date, true, 'never becomes valid by moving')
  assert.equal(copyOf(t, ids.cy).revocationReason, SCHOOL_REVOKED_REASON)
  // after: the school revokes the old one, the copy follows with a fixed reason; again ("already"), it still follows
  ;({ t, ids, move } = await setUp())
  ;({ token } = await move.request(t.person('jo'), app))
  await move.confirm(t.person('cy'), { token, ...app })
  const out = await t.run(t.person('ana'), 'learn.revokeCertificate', { certificateId: ids.cy, reason: 'Cyprian Lee copied the answers' })
  assert.equal(out.already, false)
  const copy = copyOf(t, ids.cy)
  assert.equal(copy.revocationReason, SCHOOL_REVOKED_REASON, 'never the school\'s own words')
  assert.equal((await t.learn.certificates.publicRecord(copy._id)).revoked, true)
  assert.equal(JSON.stringify(copy).includes('Cyprian Lee'), false)
})

test('the class account may earn it again; Jo\'s own certificate is never hidden by a moved one', async () => {
  const { t, ids, move } = await setUp()
  // Jo earned it in their own account first
  await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, userId: 'jo', role: 'viewer' })
  await t.read(t.person('jo'))
  const own = (await t.submit(t.person('jo'), 2)).credential.certificateId
  const { token } = await move.request(t.person('jo'), app)
  await move.confirm(t.person('cy'), { token, ...app })
  const copy = copyOf(t, ids.cy)
  assert.notEqual(copy._id, own, 'a certificate Jo already holds is never taken for the moved one')
  assert.equal((await t.learn.certificates.store.latestFor(t.projectId, 'jo'))._id, own)
  // the school revokes the old one: the copy follows, and Jo's own still stands
  await t.run(t.person('ana'), 'learn.revokeCertificate', { certificateId: ids.cy })
  assert.equal((await t.learn.certificates.store.latestFor(t.projectId, 'jo'))._id, own)
  assert.equal((await t.learn.certificates.publicRecord(own)).revoked, false)
  // Cy's class account holds the moved-away one (not revoked by the move) and is not issued a second
  const again = await t.submit(t.person('cy'), 2)
  assert.equal(again.credential.certificateId, ids.cy)
})

test('a renewal moves after the one it renews, and points to its moved copy, never the old id', async () => {
  const { t, ids, move } = await setUp()
  // the old certificate as renewed: a second record of Cy's for the course, whose renews names the first
  const first = rowOf(t, ids.cy)
  const renewal = { ...structuredClone(first), _id: 'cert-renewal-000000000000', seq: 3, renews: first._id, issueKey: `${t.projectId}:cy:${first._id}`, issuedAt: new Date(Date.parse(first.issuedAt) + 1000), credential: undefined }
  delete renewal.credential
  await t.certCollection.insertOne(renewal)
  const { token } = await move.request(t.person('jo'), app)
  await move.confirm(t.person('cy'), { token, ...app })
  const firstCopy = copyOf(t, first._id)
  const renewalCopy = copyOf(t, renewal._id)
  assert.equal(renewalCopy.renews, firstCopy._id)
  assert.equal(firstCopy.seq < renewalCopy.seq, true, 'oldest first')
  const view = await t.learn.certificates.publicRecord(renewalCopy._id)
  assert.equal(JSON.stringify(view).includes(first._id), false)
})

test('day 30: the class account erased after a move; Jo\'s certificate and the whole chain still check', async () => {
  const { t, ids, move } = await setUp()
  const { token } = await move.request(t.person('jo'), app)
  await move.confirm(t.person('cy'), { token, ...app })
  const copy = copyOf(t, ids.cy)
  assert.equal(await t.learn.certificates.eraseLearner('cy'), 1)
  assert.equal(rowOf(t, ids.cy).kind, 'erased')
  assert.equal(chainOk(t), true)
  const record = await t.learn.certificates.publicRecord(copy._id)
  assert.equal(record.chainOk, true)
  assert.equal(record.revoked, false)
  const get = routesFor(t)
  assert.equal((await get('/verify/:id', { id: ids.cy })).statusCode, 410)
  assert.match((await get('/verify/:id', { id: ids.cy })).body, /This certificate no longer exists/)
  // the move record went with the class account; Jo's account deleted: its requests go and another target is possible
  await t.moves.forgetClass('cy')
  assert.equal(await t.moves.moveOf('cy'), null)
})

test('the personal account deleted mid-way: its requests go, and what has not moved may go to another account', async () => {
  const { t, move } = await setUp()
  await t.w.users.insertOne({ _id: 'kim', profile: { firstName: 'Kim' }, emails: [{ address: 'kim@example.com', verified: true }] })
  const a = await move.request(t.person('jo'), app)
  await t.moves.claim('cy', 'jo', new Date())
  await t.moves.forgetTarget('jo')
  await assert.rejects(move.confirm(t.person('cy'), { token: a.token, ...app }), { code: 'expired' })
  const b = await move.request(t.person('kim'), app)
  assert.deepEqual(await move.confirm(t.person('cy'), { token: b.token, ...app }), { moved: 1, of: 1 })
  assert.equal((await t.moves.moveOf('cy')).targetId, 'kim')
})

// the personal account deleted, as every deletion path does it (learn/student-certificates.mjs, then removal-hooks)
async function deleteAccount(t, userId) {
  await t.learn.certificates.eraseMovedTo(userId)
  await t.moves.forgetTarget(userId)
  await t.w.users.deleteOne({ _id: userId })
}
const revokedNow = async (t, credentialId) => (await t.credentials.verifyCredential(await t.credentials.getCredential(credentialId))).revoked
const school = (t, ids) => t.run(t.person('ana'), 'learn.revokeCertificate', { certificateId: ids.cy, reason: 'Cyprian Lee copied the answers' })

test('the school revokes at any step of a move: at the new credential, at the old one\'s revoke, just before the mark', async () => {
  for (const step of ['issueCredential', 'revokeOld', 'markMoved']) { // eslint-disable-line no-restricted-syntax
    const { t, ids, move } = await setUp() // eslint-disable-line no-await-in-loop
    const { token } = await move.request(t.person('jo'), app) // eslint-disable-line no-await-in-loop
    const target = step === 'markMoved' ? t.learn.certificates.store : t.credentials
    const name = step === 'revokeOld' ? 'revokeCredential' : step
    const real = target[name]
    let once = true
    target[name] = async (...args) => {
      // the move's own call goes through, then the school revokes (its own revokeCredential calls pass straight on)
      const out = step === 'markMoved' ? undefined : await real.apply(target, args)
      if (once && (step !== 'revokeOld' || args[1]?.reason === MOVED_REASON)) {
        once = false
        await school(t, ids)
      }
      return step === 'markMoved' ? real.apply(target, args) : out
    }
    await move.confirm(t.person('cy'), { token, ...app }) // eslint-disable-line no-await-in-loop
    target[name] = real
    assert.equal(once, false, `${step}: the school revoked mid-move`)
    const copy = copyOf(t, ids.cy)
    assert.ok(copy.revokedAt instanceof Date, `${step}: the copy is revoked`)
    assert.equal(copy.revocationReason, SCHOOL_REVOKED_REASON, step)
    for (const entry of await t.credentials.findByRef(`learn-certificate:${copy._id}`)) assert.equal(await revokedNow(t, entry.id ?? entry._id), true, `${step}: every credential of the copy checks as revoked`) // eslint-disable-line no-await-in-loop, no-restricted-syntax
    assert.equal((await t.learn.certificates.publicRecord(copy._id)).revoked, true, step)
    assert.equal(chainOk(t), true, step)
  }
})

test('the personal account deleted after the copy, after its credential or after the mark; then another account', async () => {
  for (const step of ['insert', 'issueCredential', 'markMoved']) { // eslint-disable-line no-restricted-syntax
    const { t, ids, move } = await setUp() // eslint-disable-line no-await-in-loop
    await t.w.users.insertOne({ _id: 'kim', profile: { firstName: 'Kim', lastName: 'Ono' }, emails: [{ address: 'kim@example.com', verified: true }] }) // eslint-disable-line no-await-in-loop
    const a = await move.request(t.person('jo'), app) // eslint-disable-line no-await-in-loop
    const target = step === 'issueCredential' ? t.credentials : t.learn.certificates.store
    const real = target[step]
    let once = true
    target[step] = async (...args) => {
      const out = await real.apply(target, args)
      if (once) { once = false; await deleteAccount(t, 'jo') }
      return out
    }
    const first = await move.confirm(t.person('cy'), { token: a.token, ...app }) // eslint-disable-line no-await-in-loop
    target[step] = real
    assert.equal(once, false, step)
    assert.equal(t.certCollection.docs().some((row) => row.kind === 'certificate' && row.learner?.userId === 'jo'), false, `${step}: nothing of Jo's is left`)
    const b = await move.request(t.person('kim'), app) // eslint-disable-line no-await-in-loop
    const second = await move.confirm(t.person('cy'), { token: b.token, ...app }) // eslint-disable-line no-await-in-loop
    const kims = t.certCollection.docs().filter((row) => row.kind === 'certificate' && row.movedFrom === ids.cy)
    if (step === 'markMoved') {
      // it had moved: it never moves again; its old link answers as one that no longer exists
      assert.deepEqual([first.moved, second.moved, kims.length], [1, 0, 0], step)
      const get = routesFor(t)
      const page = await get('/verify/:id', { id: ids.cy })
      assert.equal(page.statusCode, 410, step)
      assert.match(page.body, /This certificate no longer exists/, step)
      assert.doesNotMatch(page.body, /Ask them for its new address/, step)
      assert.equal((await get('/verify/:id.json', { id: ids.cy })).body.error.code, 'gone', step)
      await assert.rejects(t.run(t.person('ana'), 'learn.getCertificate', { certificateId: ids.cy }), { status: 404 })
    } else {
      // it had not moved fully: the old one was neither revoked nor marked, and goes to Kim
      assert.deepEqual([first.moved, second.moved, kims.length], [0, 1, 1], step)
      assert.equal(kims[0].learner.userId, 'kim', step)
      assert.ok(kims[0].credential?.id, `${step}: Kim's copy has its credential`)
      assert.equal(JSON.stringify(kims[0]).includes('Jordan'), false, `${step}: signed in Kim's name, never Jo's`)
      assert.ok(rowOf(t, ids.cy).movedAway, step)
    }
    assert.equal(chainOk(t), true, step)
  }
})

test('a moved certificate goes with the personal account; the ones it earned itself stay; the log names no one', async () => {
  const { t, ids, move } = await setUp()
  await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, userId: 'jo', role: 'viewer' })
  await t.read(t.person('jo'))
  const own = (await t.submit(t.person('jo'), 2)).credential.certificateId
  const { token } = await move.request(t.person('jo'), app)
  await move.confirm(t.person('cy'), { token, ...app })
  const copy = copyOf(t, ids.cy)
  const before = t.issued.length
  assert.equal(await t.learn.certificates.eraseMovedTo('jo'), 1)
  assert.equal(rowOf(t, copy._id).kind, 'erased')
  assert.equal(rowOf(t, own).kind, 'certificate', 'Jo\'s own certificate stays')
  const entries = t.issued.slice(before)
  assert.deepEqual(entries.map((e) => [e.action, e.actor?.kind]), [['learn.credential_erased', 'system']])
  assert.equal(entries[0].details.certificateId, undefined, 'never the new id')
  for (const word of ['jo', 'Jordan', copy._id]) assert.equal(JSON.stringify(entries).includes(word), false, word) // eslint-disable-line no-restricted-syntax
  assert.equal(await t.learn.certificates.erased(ids.cy), true)
  assert.equal(await t.learn.certificates.movedAway(ids.cy), false)
  assert.equal(chainOk(t), true)
})

test('a certificate moved weeks after the first says so: movedAt is its own confirm\'s time', async () => {
  const { t, ids, move } = await setUp()
  let { token } = await move.request(t.person('jo'), app)
  await move.confirm(t.person('cy'), { token, ...app })
  const firstAt = copyOf(t, ids.cy).movedAt
  // the class account holds another weeks later (a renewal, as the renewal test makes one), and moves it then
  t.clock.add(21 * 86_400_000)
  const first = rowOf(t, ids.cy)
  const renewal = { ...structuredClone(first), _id: 'cert-renewal-000000000000', seq: 9, renews: first._id, issueKey: `${t.projectId}:cy:${first._id}`, issuedAt: new Date(t.clock.now()) }
  delete renewal.credential
  delete renewal.movedAway
  await t.certCollection.insertOne(renewal)
  ;({ token } = await move.request(t.person('jo'), app))
  await move.confirm(t.person('cy'), { token, ...app })
  const later = copyOf(t, renewal._id)
  assert.ok(later, 'the second one moved')
  assert.equal(new Date(later.movedAt).getTime() - new Date(firstAt).getTime() >= 21 * 86_400_000, true, 'its own confirm\'s time, not the first')
  assert.equal(new Date(copyOf(t, ids.cy).movedAt).getTime(), new Date(firstAt).getTime(), 'the first keeps its own')
})

test('the school\'s own roster decides: no roster identity, or its switch off while the account still says on: no move', async () => {
  for (const how of ['no roster', 'switch off']) { // eslint-disable-line no-restricted-syntax
    const { t, move } = await setUp() // eslint-disable-line no-await-in-loop
    if (how === 'no roster') t.noRoster.add('cy')
    else t.closedSchools.add('school-0')
    const { token } = await move.request(t.person('jo'), app) // eslint-disable-line no-await-in-loop
    await assert.rejects(move.preview(t.person('cy'), { token, ...app }), { code: 'not_allowed' }, how)
    await assert.rejects(move.confirm(t.person('cy'), { token, ...app }), { code: 'not_allowed' }, how)
    assert.equal((await move.status(t.person('cy'))).canMove, false, how)
  }
})

test('the school revokes just before the copy is made, or just before the mark and the move then stops: the copy is revoked', async () => {
  // before the insert: the move read the old one as valid a moment earlier
  let { t, ids, move } = await setUp()
  let { token } = await move.request(t.person('jo'), app)
  const insert = t.learn.certificates.store.insert
  t.learn.certificates.store.insert = async (row) => { await school(t, ids); return insert(row) }
  await move.confirm(t.person('cy'), { token, ...app }).catch(() => {})
  t.learn.certificates.store.insert = insert
  const before = copyOf(t, ids.cy)
  assert.ok(before, 'the move had read it as valid: the copy is made')
  assert.ok(before.revokedAt instanceof Date, 'never valid')
  for (const entry of await t.credentials.findByRef(`learn-certificate:${before._id}`)) assert.equal(await revokedNow(t, entry.id ?? entry._id), true) // eslint-disable-line no-await-in-loop, no-restricted-syntax
  // just before the mark, and the server stops there (nobody confirms again): the school's revoke reached the copy itself
  ;({ t, ids, move } = await setUp())
  ;({ token } = await move.request(t.person('jo'), app))
  const mark = t.learn.certificates.store.markMoved
  t.learn.certificates.store.markMoved = async () => { await school(t, ids); throw new Error('server stopped') }
  await move.confirm(t.person('cy'), { token, ...app }).catch(() => {})
  t.learn.certificates.store.markMoved = mark
  const copy = copyOf(t, ids.cy)
  assert.ok(copy.revokedAt instanceof Date, 'revoked though the old one was never marked')
  assert.equal((await t.learn.certificates.publicRecord(copy._id)).revoked, true)
})

test('a copy an earlier account still holds is never touched, counted or signed in the new account\'s name', async () => {
  const { t, ids, move } = await setUp()
  await t.w.users.insertOne({ _id: 'kim', profile: { firstName: 'Kim', lastName: 'Ono' }, emails: [{ address: 'kim@example.com', verified: true }] })
  const a = await move.request(t.person('jo'), app)
  const mark = t.learn.certificates.store.markMoved
  t.learn.certificates.store.markMoved = async () => { throw new Error('server stopped') }
  await move.confirm(t.person('cy'), { token: a.token, ...app }).catch(() => {})
  t.learn.certificates.store.markMoved = mark
  const jos = copyOf(t, ids.cy)
  // the move left open for another account while Jo's copy stays (as if Jo's erase had been missed)
  await t.moves.forgetTarget('jo')
  const b = await move.request(t.person('kim'), app)
  assert.deepEqual(await move.confirm(t.person('cy'), { token: b.token, ...app }), { moved: 0, of: 1 })
  assert.deepEqual(rowOf(t, jos._id), jos, 'Jo\'s copy as it was')
  assert.equal(t.certCollection.docs().some((row) => row.learner?.userId === 'kim'), false)
  assert.equal(rowOf(t, ids.cy).movedAway, undefined, 'not marked as moved to Kim')
})

// everything kept anywhere: the certificate records and the stored signed credentials
const keptAnywhere = async (t) => JSON.stringify([t.certCollection.docs(), ...(await Promise.all(Object.values(t.vcCollections).map((c) => c.find({}).toArray())))])

test('the personal account deleted while a move runs: its erase just before the insert, or between signing and linking', async () => {
  for (const step of ['insert', 'issueCredential']) { // eslint-disable-line no-restricted-syntax
    const { t, ids, move } = await setUp() // eslint-disable-line no-await-in-loop
    const { token } = await move.request(t.person('jo'), app) // eslint-disable-line no-await-in-loop
    const target = step === 'insert' ? t.learn.certificates.store : t.credentials
    const real = target[step]
    let once = true
    target[step] = async (...args) => {
      if (step === 'insert' && once) { once = false; await deleteAccount(t, 'jo') }
      const out = await real.apply(target, args)
      if (step === 'issueCredential' && once) { once = false; await deleteAccount(t, 'jo') }
      return out
    }
    const out = await move.confirm(t.person('cy'), { token, ...app }).catch((error) => error) // eslint-disable-line no-await-in-loop
    target[step] = real
    assert.equal(once, false, step)
    assert.equal(out?.moved ?? 0, 0, `${step}: nothing counted as moved`)
    const kept = await keptAnywhere(t) // eslint-disable-line no-await-in-loop
    for (const word of ['Jordan', 'Park', 'jordan.park', '"jo"']) assert.equal(kept.includes(word), false, `${step}: ${word} kept somewhere`) // eslint-disable-line no-restricted-syntax
    assert.equal(rowOf(t, ids.cy).movedAway, undefined, `${step}: the old one was not marked: it may still move`)
    assert.equal(chainOk(t), true, step)
  }
  // and the account removal hook erases once more, near the end of every deletion
  const meteor = readFileSync(new URL('../web/app/server/learn/meteor.js', import.meta.url), 'utf8')
  assert.match(meteor, /await certificateMoves\.forgetTarget\(userId\)\s*\n(?:\s*\/\/[^\n]*\n)*\s*await certificates\.eraseMovedTo\(userId\)/)
})

test('a moved certificate is never revoked by its own id: not by the course\'s manager, not by the owner; nothing written', async () => {
  const { t, ids, move } = await setUp()
  await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, userId: 'dee', role: 'manager' })
  const { token } = await move.request(t.person('jo'), app)
  await move.confirm(t.person('cy'), { token, ...app })
  const copy = copyOf(t, ids.cy)
  const before = t.issued.length
  for (const who of ['ana', 'dee']) { // eslint-disable-line no-restricted-syntax
    await assert.rejects(t.run(t.person(who), 'learn.revokeCertificate', { certificateId: copy._id, reason: 'x' }), (error) => error.status === 403 && /belongs to its holder's own account now/.test(error.message), who) // eslint-disable-line no-await-in-loop
  }
  // somebody who could never revoke gets the same answer as before
  await assert.rejects(t.run(t.person('ben'), 'learn.revokeCertificate', { certificateId: copy._id }), (error) => error.status === 403 && /Only a manager or the owner/.test(error.message))
  assert.equal(rowOf(t, copy._id).revokedAt, undefined)
  assert.equal(await revokedNow(t, copy.credential.id), false)
  assert.equal(t.issued.length, before, 'nothing in the log')
  // the class account deleted (day 30): the old id no longer exists, the copy's own id is still refused; both still valid
  await t.learn.certificates.eraseLearner('cy')
  await assert.rejects(t.run(t.person('ana'), 'learn.revokeCertificate', { certificateId: ids.cy }), { status: 404 })
  await assert.rejects(t.run(t.person('ana'), 'learn.revokeCertificate', { certificateId: copy._id }), { status: 403 })
  assert.equal((await t.learn.certificates.publicRecord(copy._id)).revoked, false)
  assert.equal(await revokedNow(t, copy.credential.id), false)
})

test('a record erased while its credential is signed: the credential is erased too, never only revoked with the name in it', async () => {
  const t = await world()
  await t.w.users.updateOne({ _id: 'cy' }, { $set: { classroom: { ...STUDENT } } })
  const keyRing = t.ring.current
  t.ring.current = null
  await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, userId: 'cy', role: 'viewer' })
  await t.read(t.person('cy'))
  const id = (await t.submit(t.person('cy'), 2)).credential?.certificateId ?? t.certCollection.docs().find((row) => row.learner?.userId === 'cy')._id
  t.ring.current = keyRing
  const name = rowOf(t, id).learner.name
  // the school deletes the account while Cy's own page signs the credential they read
  const real = t.credentials.issueCredential
  // (the erase lands while it is being signed: it can't find it by its ref yet)
  t.credentials.issueCredential = async (...args) => { await t.learn.certificates.eraseLearner('cy'); return real.apply(t.credentials, args) }
  await t.run(t.person('cy'), 'learn.getCertificate', { certificateId: id }).catch(() => {})
  t.credentials.issueCredential = real
  assert.equal(rowOf(t, id).kind, 'erased')
  const stored = JSON.stringify(await t.vcCollections.credentials.find({}).toArray())
  assert.equal(stored.includes(name), false, `${name} kept in a stored credential`)
})

test('a credential a page signs between the first sweep and the erase goes too (eraseLearner, eraseMovedTo)', async () => {
  const { credentialInput } = await import('../web/app/server/learn/certificates.mjs')
  for (const which of ['eraseLearner', 'eraseMovedTo']) { // eslint-disable-line no-restricted-syntax
    const { t, ids, move } = await setUp() // eslint-disable-line no-await-in-loop
    let id = ids.cy
    let who = 'cy'
    if (which === 'eraseMovedTo') {
      const { token } = await move.request(t.person('jo'), app) // eslint-disable-line no-await-in-loop
      await move.confirm(t.person('cy'), { token, ...app }) // eslint-disable-line no-await-in-loop
      id = copyOf(t, ids.cy)._id
      who = 'jo'
    }
    const row = rowOf(t, id)
    const user = await t.w.users.findOne({ _id: who }) // eslint-disable-line no-await-in-loop
    const real = t.learn.certificates.store.erase
    t.learn.certificates.store.erase = async (...args) => {
      // the page links a fresh one now, by the record's ref
      await t.credentials.issueCredential(credentialInput(row, user, { verifyUrl: `https://slatebox.test/verify/${id}` }))
      return real.apply(t.learn.certificates.store, args)
    }
    await t.learn.certificates[which](who) // eslint-disable-line no-await-in-loop
    t.learn.certificates.store.erase = real
    const stored = JSON.stringify(await t.vcCollections.credentials.find({}).toArray()) // eslint-disable-line no-await-in-loop
    // (as a word: a signature's letters may hold any two in a row)
    assert.doesNotMatch(stored, new RegExp(`\\b${row.learner.name}\\b`), `${which}: ${row.learner.name} kept in a stored credential`)
  }
})
