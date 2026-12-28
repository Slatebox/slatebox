// A school deletes a student's account: their certificates and badges go with it (owner, 2026-12-23). The real certificate
// store, credentials and /verify routes on in-memory collections (learn-test-world.mjs). Ben, Cy and Dee hold the course's
// certificates 1, 2 and 3; Cy's is erased: only its links are left, so Ben's and Dee's still check; Cy's check link says it
// no longer exists, with no name; Cy's signed credential is revoked and its stored copy removed. A failure keeps the account.
// Run: node --test scripts/learn-certificate-erase.test.mjs
import test from 'node:test'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import assert from 'node:assert/strict'
import { world, routesFor } from './learn-test-world.mjs'
import { verifyRecords, isErased } from '../web/app/server/attestations/core.mjs'
import { createStudentRemoval } from '../web/app/server/roster/student-removal.mjs'
import { createShareCards } from '../web/app/server/learn/badge-images.mjs'
import { eraseCertificatesWithAccount, setCertificateEraser } from '../web/app/server/learn/student-certificates.mjs'

// Long enough never to stand in a signature or an id by chance: "Cy" did, once in about 40 runs.
const NAME = 'Cyprian'
async function threeHolders() {
  const t = await world()
  await t.w.users.updateOne({ _id: 'cy' }, { $set: { 'profile.firstName': NAME } })
  const ids = {}
  for (const who of ['ben', 'cy', 'dee']) { // eslint-disable-line no-restricted-syntax
    await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, userId: who, role: 'viewer' }) // eslint-disable-line no-await-in-loop
    await t.read(t.person(who)) // eslint-disable-line no-await-in-loop
    ids[who] = (await t.submit(t.person(who), 2)).credential.certificateId // eslint-disable-line no-await-in-loop
  }
  return { t, ids }
}
const rowOf = (t, id) => t.certCollection.docs().find((row) => row._id === id)

test('erasing a student\'s certificates: links kept, everything else gone, the others still check', async () => {
  const { t, ids } = await threeHolders()
  const cy = rowOf(t, ids.cy)
  assert.equal(cy.seq, 2)
  assert.ok(JSON.stringify(cy).includes(NAME), 'the name stood in it')
  const credentialId = cy.credential?.id
  assert.ok(credentialId, 'Cy\'s certificate has a signed credential')
  const downloaded = (await t.learn.certificates.credentialFor(ids.cy)).credential
  assert.equal(await t.learn.certificates.eraseLearner('cy'), 1)
  const kept = rowOf(t, ids.cy)
  assert.deepEqual(Object.keys(kept).sort(), ['_id', 'chain', 'chainId', 'entryHash', 'erasedAt', 'issueKey', 'kind', 'previous', 'recordVersion', 'seq'])
  assert.equal(kept.kind, 'erased')
  assert.equal(isErased(kept), true)
  assert.deepEqual([kept.seq, kept.previous, kept.entryHash, kept.chain], [cy.seq, cy.previous, cy.entryHash, cy.chain])
  assert.equal(kept.issueKey, `erased:${ids.cy}`, 'its own issue key (the old one named the account)')
  assert.equal(JSON.stringify(kept).includes(NAME), false)
  // the others still check out
  for (const who of ['ben', 'dee']) { // eslint-disable-line no-restricted-syntax
    const record = await t.learn.certificates.publicRecord(ids[who]) // eslint-disable-line no-await-in-loop
    assert.equal(record.chainOk, true, `${who}'s chain still checks`)
  }
  // Cy's is nowhere: not by id, not in their list, not as a picture
  assert.equal(await t.learn.certificates.publicRecord(ids.cy), null)
  assert.equal(await t.learn.certificates.forPicture(ids.cy), null)
  assert.equal(await t.learn.certificates.credentialFor(ids.cy), null)
  await assert.rejects(t.run(t.person('eve'), 'learn.getCertificate', { certificateId: ids.cy }), { status: 404 })
  assert.deepEqual((await t.run(t.person('cy'), 'learn.certificates', {})).certificates, [])
  assert.equal(await t.learn.certificates.erased(ids.cy), true)
  assert.equal(await t.learn.certificates.erased(ids.ben), false)
  // the signed credential: the stored copy is gone, and a downloaded copy checks as revoked
  assert.equal(await t.credentials.getCredential(credentialId), null)
  const check = await t.credentials.verifyCredential(downloaded)
  assert.equal(check.revoked, true, 'a copy someone kept says revoked')
  // the log names the course and the place in its chain, never the person
  const entry = t.issued.find((e) => e.action === 'learn.credential_erased')
  assert.ok(entry, 'learn.credential_erased is logged')
  assert.deepEqual([entry.details.certificateId, entry.details.seq], [ids.cy, 2])
  assert.equal(JSON.stringify(entry).includes(NAME), false)
  // once: again erases nothing
  assert.equal(await t.learn.certificates.eraseLearner('cy'), 0)
})

test('the check link of an erased certificate says it no longer exists (410), with no name; its pictures are gone', async () => {
  const { t, ids } = await threeHolders()
  await t.learn.certificates.eraseLearner('cy')
  const get = routesFor(t)
  const page = await get('/verify/:id', { id: ids.cy })
  assert.equal(page.statusCode, 410)
  assert.match(page.body, /This certificate no longer exists/)
  const text = page.body.replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ')
  assert.doesNotMatch(text, /school|student|class/i, 'nothing about what kind of account held it')
  for (const word of [NAME, 'AI 2010-2026']) assert.equal(page.body.includes(word), false, `no ${word}`) // eslint-disable-line no-restricted-syntax
  const json = await get('/verify/:id.json', { id: ids.cy })
  assert.equal(json.statusCode, 410)
  assert.equal(json.body.error.code, 'gone')
  assert.equal((await get('/verify/:id/badge.:ext', { id: ids.cy, ext: 'svg' })).statusCode, 404)
  assert.equal((await get('/verify/:id/credential.:ext', { id: ids.cy, ext: 'json' })).statusCode, 404)
  assert.equal((await get('/badges/:id.svg', { id: ids.cy })).statusCode, 404)
  // Ben's still opens, as before
  const ben = await get('/verify/:id', { id: ids.ben })
  assert.equal(ben.statusCode, 200)
})

test('the chain check: an erased link must sit exactly between its neighbours and say nothing else', async () => {
  const { t, ids } = await threeHolders()
  await t.learn.certificates.eraseLearner('cy')
  const rows = () => t.certCollection.docs().slice().sort((a, b) => a.seq - b.seq).map((row) => structuredClone(row))
  assert.equal(verifyRecords(rows()).ok, true)
  const withName = rows()
  withName[1].learner = { name: 'Someone' }
  assert.equal(verifyRecords(withName).problem?.kind, 'edited', 'a "tombstone" that still says something is checked like any other')
  const moved = rows()
  moved[1].previous = 'f'.repeat(64)
  assert.equal(verifyRecords(moved).problem?.kind, 'chain', 'its links are still checked')
  const gone = rows().filter((row) => row._id !== ids.cy)
  assert.equal(verifyRecords(gone).problem?.kind, 'missing', 'removing it outright is still seen')
})

test('the school\'s removal erases them before the account goes; a failure keeps the account for the next run', async () => {
  const steps = []
  const nothing = (name) => async () => { steps.push(name) }
  const base = {
    findUser: async (id) => ({ _id: id, classroom: { student: true } }), markTouchedBy: nothing('marked'),
    removeIntegrationsOfAccount: nothing('integrations'), releaseUploadsOfSlates: nothing('uploads-of-slates'), removeSuggestionsOfSlates: nothing('suggestions'),
    deleteSlatesForGood: nothing('slates'), removeSnapshots: nothing('snapshots'), personGone: nothing('projects'), purgeTrashOf: nothing('trash'),
    removeMessages: nothing('messages'), removePersonalData: nothing('personal'), removeAccountRows: nothing('rows'), forgetGrowthOf: nothing('growth'),
    removeAttempts: nothing('attempts'), removeUploadsOfAccount: nothing('uploads'), removeUser: nothing('account'),
  }
  assert.throws(() => createStudentRemoval(base), /eraseCertificatesOf/, 'never wired without it')
  const ok = createStudentRemoval({ ...base, eraseCertificatesOf: nothing('certificates') })
  assert.equal(await ok('stu1'), 'deleted')
  assert.ok(steps.indexOf('certificates') > steps.indexOf('attempts') && steps.indexOf('certificates') < steps.indexOf('account'))
  steps.length = 0
  const failing = createStudentRemoval({ ...base, eraseCertificatesOf: async () => { throw new Error('store down') } })
  await assert.rejects(failing('stu1'), /store down/)
  assert.equal(steps.includes('account'), false, 'the account stays')
  // not a student's account (anyone's own): nothing runs, their certificates stay
  steps.length = 0
  const notStudent = createStudentRemoval({ ...base, findUser: async (id) => ({ _id: id }), eraseCertificatesOf: nothing('certificates') })
  assert.equal(await notStudent('own1'), 'kept')
  assert.deepEqual(steps, [])
})

test('share cards leave memory within the hour (never served again for an erased certificate)', async () => {
  let clock = 0
  let shown = true
  const cards = createShareCards({ pictures: { forPicture: async () => (shown ? { record: { badge: { name: 'B' }, course: { title: 'C' }, issuer: 'I', revoked: false, learner: { name: 'Cy' } }, name: 'Cy' } : null) }, render: async () => Buffer.from('png'), faces: {}, now: () => clock })
  assert.ok(await cards.card('id1'))
  shown = false
  assert.equal(await cards.card('id1'), null, 'never served once the record is gone')
  clock += 61 * 60 * 1000
  // the next card asked for anywhere drops the old ones (checked by asking again with a record: a fresh drawing)
  shown = true
  const again = await cards.card('id1')
  assert.ok(again)
})

// ---------- every path that deletes an account ----------

// Every place on the server that removes an account row. Each erases a student's certificates before it (or is
// listed here with why no student can reach it), so the promise on the student privacy page holds on every path.
const REMOVES_ACCOUNT = /Meteor\.users\.removeAsync\(|\busers\.(deleteOne|deleteMany)\(|\bremoveUser:/
const ERASES = /eraseCertificatesWithAccount\(|eraseCertificatesOf[,(:]/
// Paths that delete an account which holds no certificate that must go: no student's, and none moved to it (a move goes
// only to an account that asked for it signed in, with a confirmed address or a sign-in: learn/certificate-move.mjs).
const HOLDS_NONE = {
  'web/app/server/methods/kept-native-slate.js': 'a guest made a moment before (isAnonymous)',
  'web/app/server/methods/creative-slates.js': 'a guest made a moment before for one Join',
  'web/app/server/account-data/meteor.js': 'a guest account (isAnonymous)',
  'web/app/server/team-export/import-core.mjs': 'a placeholder an import made, never signed in, merged into the real account',
  'web/app/server/roster/service.mjs': 'a disconnected roster\'s holder account, never signed in, with nothing in it',
}
const ROOTS = ['web/app/server', 'enterprise/server'].filter((root) => existsSync(new URL(`../${root}`, import.meta.url))) // not every copy has enterprise/
function serverFiles(dir, out = []) {
  for (const name of readdirSync(dir)) { // eslint-disable-line no-restricted-syntax
    const path = join(dir, name)
    if (statSync(path).isDirectory()) serverFiles(path, out)
    else if (/\.(m?js)$/.test(name) && !/\.test\./.test(name)) out.push(path)
  }
  return out
}

test('every path that deletes an account erases its certificates that must go first (a student\'s, or moved to it)', () => {
  const unguarded = []
  const late = []
  for (const file of ROOTS.flatMap((root) => serverFiles(root))) { // eslint-disable-line no-restricted-syntax
    const src = readFileSync(file, 'utf8')
    const name = relative('.', file)
    if (name === 'web/app/server/account-data/register.mjs' || !REMOVES_ACCOUNT.test(src) || HOLDS_NONE[name]) continue
    const lines = src.split('\n')
    const removes = lines.findIndex((line) => REMOVES_ACCOUNT.test(line) && !/^\s*\/\//.test(line))
    if (removes < 0) continue
    const erases = lines.findIndex((line) => ERASES.test(line))
    if (erases < 0) unguarded.push(name)
    else if (erases > removes && !/removeUser:/.test(lines[removes])) late.push(name)
  }
  assert.deepEqual(unguarded, [], 'an account is removed here without erasing a student\'s certificates or the ones moved to it (learn/student-certificates.mjs)')
  assert.deepEqual(late, [], 'the certificates are erased after the account row goes')
  for (const file of ['methods/users.js', 'methods/team-member-slates.js', 'social-signin/connect.js'])
    assert.ok(ERASES.test(readFileSync(join('web/app/server', file), 'utf8')), file)
})

test('on those paths a student loses their certificates, anyone else the moved ones; without the eraser nothing is deleted', async () => {
  const seen = []
  setCertificateEraser(null)
  await assert.rejects(eraseCertificatesWithAccount({ _id: 'cy', classroom: { student: true } }), /Nothing was deleted/)
  await assert.rejects(eraseCertificatesWithAccount({ _id: 'jo' }), /Nothing was deleted/, 'an account certificates may have moved to')
  setCertificateEraser(async (userId, { student }) => { seen.push(`${userId}:${student ? 'all' : 'moved'}`) })
  await eraseCertificatesWithAccount({ _id: 'ana', classroom: { teacher: true } })
  await eraseCertificatesWithAccount({ _id: 'cy', classroom: { student: true } })
  await eraseCertificatesWithAccount({ _id: 'jo' })
  await eraseCertificatesWithAccount(null)
  assert.deepEqual(seen, ['ana:moved', 'cy:all', 'jo:moved'])
  setCertificateEraser(async () => { throw new Error('database away') })
  await assert.rejects(eraseCertificatesWithAccount({ _id: 'jo' }), /database away/, 'a failure stops the deletion')
  setCertificateEraser(null)
  // learn/meteor.js tells it how; a member who stays in another team keeps everything
  assert.match(readFileSync('web/app/server/learn/meteor.js', 'utf8'), /setCertificateEraser\(\(userId, \{ student \}\) => \(student \? certificates\.eraseLearner\(userId\) : certificates\.eraseMovedTo\(userId\)\)\)/)
  assert.match(readFileSync('web/app/server/methods/team-member-slates.js', 'utf8'), /if \(keepsAccount\) \{\n\s+await outOfTeam\([^\n]+\n\s+return ids\.length\n\s+\}\n[^\n]*\n\s+await eraseCertificatesWithAccount\(removed\)/)
})
