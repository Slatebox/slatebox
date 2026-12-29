// People's quiz results move with their team (web/app/server/team-export/moved-results.mjs): only scores, only in an
// encrypted file, only to the person they belong to, once that person accepts with the address confirmed; they can read and
// delete them before and after; and what a file says never counts here.
// Run: node --import ./scripts/one-engine.mjs --test scripts/team-move-results.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tempDir } from '../packages/slatebox/test/temp-dir.mjs'
import { createRequire } from 'node:module'
import { Readable } from 'node:stream'
import { gunzipSync } from 'node:zlib'
import { memoryDb } from './team-export-store.mjs'
import { readArchive, writeArchive } from '../web/app/server/team-export/archive.mjs'
import { createTeamExporter } from '../web/app/server/team-export/export-core.mjs'
import { createTeamImporter } from '../web/app/server/team-export/import-core.mjs'
import { createTeamTransfer, createTicketStore } from '../web/app/server/team-export/transfer.mjs'
import { mountTeamTransfer } from '../web/app/server/team-export/routes.mjs'
import { teamExport } from '../web/app/server/actions/team-transfer.mjs'
import { principalFromToken, principalFromUser } from '../web/app/server/actions/principal.mjs'
import { moveApi } from '../packages/slatebox/src/move.mjs'
import { createPlaceholderInvite } from '../web/app/server/team-export/invite.mjs'
import { createMovedResults, twelveMonthsBefore } from '../web/app/server/team-export/moved-results.mjs'
import { buildQuizBoard } from '../web/app/imports/api/common/learn/quiz.mjs'
import { resultsMoved } from '../web/app/imports/api/common/team-move-words.mjs'
import { enrollAccount, joinMovedTeam } from '../web/app/server/email/templates.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
appRequire('slateboxjs/workshops/behaviour')
appRequire('slateboxjs/workshops/rules')
const { readQuizKey, validateWorkshop } = appRequire('slateboxjs/workshops/model')

const PASSPHRASE = 'a long enough phrase'
const id = (letter, n = 1) => letter + String(n).padStart(16, '0')
const ORG = id('o'), ANN = id('a'), BOB = id('b'), CAROL = id('c')
const quiz = buildQuizBoard({ title: 'Check', questions: [{ type: 'truefalse', prompt: 'A strange link is safe to open.', answer: false }] })
const slate = (name) => ({ _id: name, shareId: 'share-' + name, userId: ANN, orgId: ORG, options: { name: 'Safety check', id: name }, creative: { model: { kind: 'workshop', workshop: quiz.workshop } } })
const account = (_id, email, more = {}) => ({ _id, emails: email ? [{ address: email, verified: true }] : [], profile: { firstName: email?.split('@')[0] || '', lastName: 'X' }, ...more })

let count = 0
function server({ now = Date.now, mail = true, origin = 'https://old.example.test' } = {}) {
  const db = memoryDb()
  for (const name of ['learnKeys', 'learnAttempts', 'movedResults']) db[name] = memoryDb().slates
  const sent = { enrollments: [], asked: [] }
  const make = (letter) => letter + 'Z' + String(++count).padStart(15, '0')
  const results = createMovedResults({ collection: db.movedResults, users: db.users, now })
  const importer = createTeamImporter({
    db, home: () => 'https://new.example.test', newId: () => make('N'), newShareId: async () => make('f'), newAccessKey: async () => make('k'), createSlate: (row) => db.slates.insertOne({ ...row, revision: 1 }),
    classifyFile: () => null, storeFile: async () => null, validateBoard: validateWorkshop, readAnswers: readQuizKey, teamClaims: ['admin'], aiProviders: [], now,
    invite: createPlaceholderInvite({
      users: db.users, mailAvailable: () => mail, joinUrl: (token) => 'https://new.example.test/team-move/join?token=' + token, resultsLink: (person) => results.linkFor(person), now,
      sendEnrollment: async (userId, email, { resultsToken }) => sent.enrollments.push({ userId, email, resultsToken }),
      askToJoin: async (row) => sent.asked.push(row),
    }),
  })
  const parts = {
    exporter: createTeamExporter({ db, cloudUrl: 'https://files.example.test', readFile: async () => null }),
    importer, tickets: createTicketStore({ collection: memoryDb().slates }), loadUser: (userId) => db.users.findOne({ _id: userId }), isTeamAdmin: async (user) => user.isOrgOwner === true,
    isServerAdmin: async () => true, instance: { origin, name: 'Old' }, log: () => {}, audit: () => {},
  }
  const transfer = createTeamTransfer(parts), viewOnly = new Set()
  const put = (name, ...rows) => { for (const row of rows) db[name].rows.set(row._id, structuredClone(row)) }
  // (the server's own page, which knows what its person may open)
  const again = createTeamTransfer({ ...parts, mayOpen: async () => true, mayChange: async (userId, slateId) => !viewOnly.has(slateId) })
  return { db, results, importer, transfer, again, viewOnly, sent, put }
}
const attempt = (_id, slateId, userId, more = {}) => ({
  _id, slateId, boardId: 'main', userId, guestId: null, learner: 'user:' + userId, n: 1, state: 'submitted', score: 1, max: 1, via: 'app', placements: [{ cardId: 'their', laneId: 'answer' }],
  perQuestion: [{ marks: { their: true } }], submittedAt: new Date('2026-11-02T10:00:00Z'), ...more,
})
/** Ann owns the old team; Bob is in it. Both took its quiz, Bob twice. */
function oldServer() {
  const old = server()
  old.put('organizations', { _id: ORG, name: 'Acme', createdOn: 1 })
  old.put('users', account(ANN, 'ann@acme.test', { orgId: ORG, isOrgOwner: true }), account(BOB, 'bob@acme.test', { orgId: ORG }), account(CAROL, 'carol@other.test'))
  old.put('slates', slate('quiz1'))
  old.put('learnKeys', { _id: 'quiz1', rev: 1, boards: { main: quiz.keys } })
  old.put('learnAttempts', attempt('1', 'quiz1', ANN), attempt('2', 'quiz1', BOB, { score: 0 }), attempt('3', 'quiz1', BOB, { n: 2, via: 'agent', submittedAt: new Date('2026-11-03T10:00:00Z') }))
  return old
}
const bytesOf = async (stream) => { const parts = []; for await (const part of stream) parts.push(part); return Buffer.concat(parts) }
async function download({ transfer }, passphrase = PASSPHRASE) {
  const asked = await transfer.startExport(ANN, { apart: true }) // as the app's own page asks
  return { asked, bytes: await bytesOf((await transfer.openExport(asked.downloadUrl.split('/').pop(), passphrase)).stream) }
}
const linesOf = async (bytes, passphrase = PASSPHRASE) => { const lines = []; for await (const line of readArchive(Readable.from([bytes]), { passphrase })) lines.push(line); return lines }
async function moveIn(to, mover, bytes, { invite = true, passphrase = PASSPHRASE } = {}) {
  const started = await to.transfer.startMove(mover)
  const { importId, report } = await to.transfer.receiveMove(started.uploadUrl.split('/').pop(), Readable.from([bytes]), passphrase)
  return { importId, report, confirmed: await to.transfer.confirmMove(mover, importId, { invite }) }
}
const DEE = id('d')
const waiting = (to) => to.db.movedResults.docs().filter((row) => row.acceptedAt === null)

test('the file holds scores of people in the team, never what they answered, and only when it is encrypted', async () => {
  const old = oldServer()
  // left here: a guest's, an open one, someone's who is not in the team, one at a board that is no quiz any more, another team's slate
  old.put('slates', { ...slate('theirs'), orgId: id('q') })
  old.put('learnAttempts', attempt('4', 'quiz1', null, { guestId: 'g1', learner: 'guest:g1' }), attempt('5', 'quiz1', ANN, { n: 2, state: 'open' }), attempt('6', 'quiz1', CAROL), attempt('7', 'quiz1', BOB, { boardId: 'gone' }), attempt('8', 'theirs', BOB))
  const { asked, bytes } = await download(old)
  assert.deepEqual([asked.results, asked.staysBehind], [3, { results: 3 }])
  assert.equal(asked.resultsNote, 'Without a passphrase the file leaves out 3 quiz results. To get them, export the team again with a passphrase.')
  const lines = await linesOf(bytes)
  assert.deepEqual([lines[0].version, lines[0].results], [4, 'included'])
  const results = lines.filter((line) => line.s === 'results')
  assert.deepEqual(results.map(({ d }) => Object.keys(d)), Array(3).fill(['slateId', 'boardId', 'personId', 'n', 'score', 'max', 'via', 'submittedAt']))
  assert.equal(/their|marks|placements/.test(JSON.stringify(results)), false)

  const plain = await linesOf((await download(old, null)).bytes, null)
  assert.deepEqual([plain[0].version, plain[0].results, plain.some((line) => line.s === 'results')], [2, 'needs_passphrase', false])
  // and the writer itself refuses to put one in a file anyone can open
  const records = (async function* () { yield results[0] })()
  await assert.rejects(bytesOf(writeArchive(records, { head: { version: 4 } })), /only in an encrypted archive/)
  // no results: the file is the one it was
  old.db.learnAttempts.rows.clear()
  const none = await linesOf((await download(old)).bytes)
  assert.deepEqual([none[0].version, none[0].results], [3, 'none'])
})

test('scores go only to a caller that keeps the passphrase apart: an older command, or one that says nothing, gets the rest', async (t) => {
  const express = appRequire('express')
  const old = oldServer()
  const app = express()
  mountTeamTransfer(app, old.transfer, { express })
  const http = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => http.once('listening', resolve))
  t.after(() => new Promise((resolve) => http.close(resolve)))
  const base = `http://127.0.0.1:${http.address().port}`
  const token = principalFromToken({ token: { _id: 't1', userId: ANN, orgId: ORG, name: 'CLI', scopes: ['team:export'] } })
  const person = principalFromUser({ _id: ANN }, ['team:export'])
  // a token carries the team it was made in, the page names the one it is open for
  const ask = (principal) => teamExport.handler(principal, {}, { deps: { teamTransfer: old.transfer }, ...(principal === person && { teamId: ORG }) })
  const post = async (address, headers, body) => Buffer.from(await (await fetch(base + new URL(address).pathname, { method: 'POST', headers, body })).arrayBuffer())
  const header = { 'slatebox-export-passphrase': PASSPHRASE }
  const dir = tempDir('apart-')
  const callers = {
    // what 0.9.4 sends, and what a script without a version sends
    'an older command': async () => post((await ask(token)).downloadUrl, { ...header, 'user-agent': 'slatebox-cli/0.9.4' }),
    'no version': async () => post((await ask(token)).downloadUrl, header),
    'another word in the header': async () => post((await ask(token)).downloadUrl, { ...header, 'slatebox-passphrase-kept': 'beside' }),
    // this repository's command, through its own download
    'the new command': async () => {
      const path = join(dir, 'team.sbxteam')
      await moveApi({ fetch, version: '0.9.5' }, { base, label: 'old', token: 'x' }).download((await ask(token)).downloadUrl, PASSPHRASE, path)
      return readFileSync(path)
    },
    // the app's page: a form post, which can send no header of its own
    "the app's page": async () => post((await ask(person)).downloadUrl, { 'content-type': 'application/x-www-form-urlencoded' }, new URLSearchParams({ passphrase: PASSPHRASE })),
  }
  const files = {}
  for (const [name, get] of Object.entries(callers)) {
    files[name] = await get()
    const lines = await linesOf(files[name])
    const all = name === 'the new command' || name === "the app's page"
    assert.deepEqual([lines[0].version, lines[0].quizAnswers, lines[0].results, lines.filter((line) => line.s === 'results').length], all ? [4, 'included', 'included', 3] : [3, 'included', 'update_command', 0], name)
    assert.equal(lines.filter((line) => line.s === 'slates').length, 1, name)
  }
  // it says so: before the download, and in the report of the import
  assert.match((await ask(token)).resultsNote, /An older slatebox command leaves them out with a passphrase too\. Update it to bring them along\.$/)
  assert.doesNotMatch((await ask(person)).resultsNote, /command/)
  const to = server()
  to.put('users', account(ANN, 'ann@acme.test'))
  const { report } = await moveIn(to, ANN, files['an older command'])
  assert.equal(resultsMoved(report), 'Quiz scores were left out. Update the slatebox command to bring them along.')
  assert.deepEqual([report.results, report.skipped, report.sections.slates.created, report.quizzesWithoutAnswers, waiting(to)], ['update_command', [{ section: 'results', reason: 'update_command' }], 1, 0, []])
})

test('the scores of someone who was turned off stay behind, and are counted', async () => {
  for (const fields of [{ isDisabled: true }, { teams: [{ orgId: ORG, disabled: true }] }, { services: { sso: { revokedAt: new Date() } } }]) {
    const old = oldServer()
    await old.db.users.updateOne({ _id: BOB }, { $set: fields })
    const { asked, bytes } = await download(old)
    assert.deepEqual([asked.results, asked.staysBehind], [1, { results: 2 }])
    assert.deepEqual((await linesOf(bytes)).filter((line) => line.s === 'results').map((line) => line.d.personId), [ANN])
    const to = server()
    to.put('users', account(ANN, 'ann@acme.test'))
    const { report } = await moveIn(to, ANN, bytes)
    assert.deepEqual([report.skipped, waiting(to), to.sent.enrollments.filter((mail) => mail.resultsToken)], [[], [], []])
  }
})

test('a result is its person\'s once they accept with the address confirmed, and nobody else reads it', async () => {
  const { bytes } = await download(oldServer())
  const to = server()
  const bobHere = id('v')
  to.put('users', account(ANN, 'ann@acme.test'), account(bobHere, 'Bob@Acme.test'))
  const { report, confirmed } = await moveIn(to, ANN, bytes)
  assert.equal(resultsMoved(report), '3 quiz results came with the team. Each is for the person it belongs to: whoever moves the team has theirs once it is live, everybody else once they accept their invitation. Nobody else is shown it. What nobody accepts within 12 months is deleted.')
  assert.equal(JSON.stringify(report).includes('"score"'), false, 'the report names no score')
  assert.equal(confirmed.seats.scoresWait, undefined)
  // the mover, whose own address it is, has hers and not Bob's
  assert.deepEqual((await to.results.mine(ANN)).map((row) => [row.title, row.score, row.max, row.attempt, row.byAgent, row.submittedAt, row.from]), [['Safety check', 1, 1, 1, false, '2026-11-02T10:00:00.000Z', 'https://old.example.test']])
  assert.deepEqual(await to.results.mine(bobHere), [], 'not before he accepts')
  assert.deepEqual(await to.results.remove(bobHere, null), { removed: 0 })
  assert.equal(waiting(to).length, 2)

  const { token } = to.sent.asked[0]
  await to.db.users.updateOne({ _id: bobHere }, { $set: { emails: [{ address: 'bob@acme.test', verified: false }] } })
  // the invitation went to the address they came for, so accepting it with this account is his yes
  assert.deepEqual((await to.transfer.joinMoved(bobHere, token)).scoresWait, undefined)
  assert.deepEqual([await to.results.toConfirm(bobHere), waiting(to).length], [[], 0])
  const his = await to.results.mine(bobHere)
  assert.deepEqual(his.map((row) => [row.attempt, row.byAgent, row.score]), [[2, true, 1], [1, false, 0]])

  // he deletes one, then the rest; nobody can delete another's
  assert.deepEqual(await to.results.remove(ANN, his[0].id), { removed: 0 })
  assert.deepEqual(await to.results.remove(bobHere, his[0].id), { removed: 1 })
  assert.deepEqual(await to.results.remove(bobHere, { $ne: 'x' }), { removed: 0 }, 'an id is a string')
  assert.deepEqual([await to.results.remove(bobHere, null), (await to.results.mine(ANN)).length], [{ removed: 1 }, 1])
  for (const nobody of [null, undefined, '', { $ne: null }]) assert.deepEqual(await to.results.mine(nobody), [])
})

test('someone new gets theirs by claiming the account, once the address is confirmed', async () => {
  const { bytes } = await download(oldServer())
  const to = server()
  to.put('users', account(ANN, 'ann@acme.test'))
  await moveIn(to, ANN, bytes)
  const { userId } = to.sent.enrollments[0]
  assert.deepEqual(await to.results.mine(userId), [], 'the invitation alone opens nothing')
  // confirmed, but another address than the invited one
  await to.db.users.updateOne({ _id: userId }, { $set: { emails: [{ address: 'x@acme.test', verified: true }] } })
  assert.deepEqual(await to.results.mine(userId), [])
  await to.db.users.updateOne({ _id: userId }, { $set: { emails: [{ address: 'bob@acme.test', verified: true }] } })
  assert.equal((await to.results.mine(userId)).length, 2)
  // theirs for good, also after they change their address
  await to.db.users.updateOne({ _id: userId }, { $set: { emails: [{ address: 'x@acme.test', verified: true }] } })
  assert.equal((await to.results.mine(userId)).length, 2)
})

test('each score keeps the address it came for: another confirmed address on the same account opens nothing', async () => {
  const { bytes } = await download(oldServer())
  const to = server()
  to.put('users', account(ANN, 'ann@acme.test'))
  await moveIn(to, ANN, bytes)
  const { userId, resultsToken } = to.sent.enrollments[0]
  assert.deepEqual(waiting(to).map((row) => row.address), ['bob@acme.test', 'bob@acme.test'])
  // the placeholder's own note of the address is changed afterwards, and he claims the account with another one: the scores
  // stay where they are, and the link that went to his address still reads and deletes them
  await to.db.users.updateOne({ _id: userId }, { $set: { 'importPlaceholder.email': 'x@acme.test', emails: [{ address: 'x@acme.test', verified: true }] } })
  assert.deepEqual([await to.results.mine(userId), await to.results.toConfirm(userId), waiting(to).length], [[], [], 2])
  const [first, second] = await to.results.byLink(resultsToken)
  assert.deepEqual(await to.results.removeByLink(resultsToken, first.id), { removed: 1 })
  assert.deepEqual((await to.results.byLink(resultsToken)).map((row) => row.id), [second.id])
  assert.equal(JSON.stringify(await to.results.mine(ANN)).includes('@'), false, 'the address is not shown')
})

test('someone who claims the account, then changes their address before looking, keeps their results', async () => {
  const { bytes } = await download(oldServer())
  let at = Date.parse('2027-03-10T12:00:00Z')
  const to = server({ now: () => at })
  to.put('users', account(ANN, 'ann@acme.test'))
  await moveIn(to, ANN, bytes)
  const { userId, resultsToken } = to.sent.enrollments[0]
  // accepting confirms his address and signs him in (Accounts.onLogin)
  await to.db.users.updateOne({ _id: userId }, { $set: { emails: [{ address: 'bob@acme.test', verified: true }] } })
  await to.results.signedIn(await to.db.users.findOne({ _id: userId }))
  await to.db.users.updateOne({ _id: userId }, { $set: { emails: [{ address: 'bob@new.test', verified: true }] } })
  at = Date.parse('2030-01-01T00:00:00Z')
  assert.deepEqual(await to.results.sweep(), { removed: 0 })
  assert.deepEqual([(await to.results.mine(userId)).length, await to.results.byLink(resultsToken), waiting(to).length], [2, null, 0])
  assert.match(readFileSync(new URL('../web/app/server/team-export/moved-results-meteor.js', import.meta.url), 'utf8'), /Accounts\.onLogin\(\(\{ user \}\) => \{\s*movedResults\.signedIn\(user\)/)
})

test('an account claimed with another address than the one the results came for never gets them, and they are deleted in time', async () => {
  const { bytes } = await download(oldServer())
  let at = Date.parse('2027-03-10T12:00:00Z')
  const to = server({ now: () => at })
  to.put('users', account(ANN, 'ann@acme.test'))
  await moveIn(to, ANN, bytes)
  const { userId } = to.sent.enrollments[0]
  await to.db.users.updateOne({ _id: userId }, { $set: { emails: [{ address: 'someone@else.test', verified: true }] } })
  await to.results.signedIn(await to.db.users.findOne({ _id: userId }))
  assert.deepEqual(await to.results.mine(userId), [])
  at = Date.parse('2030-01-01T00:00:00Z')
  assert.deepEqual(await to.results.sweep(), { removed: 2 })
})

test('the token stays behind the #, where no server log sees it', () => {
  const read = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
  assert.match(read('server/team-export/meteor.js'), /'\/team-move\/results#token=' \+ token/)
  for (const path of ['server/team-export/meteor.js', 'imports/ui/pages/TeamMoveResults.jsx']) assert.doesNotMatch(read(path), /results\?token|useSearchParams/)
})

test('someone who changes their address before accepting the invitation still gets the results it was sent for', async () => {
  const { bytes } = await download(oldServer())
  const to = server()
  const bobHere = id('v')
  to.put('users', account(ANN, 'ann@acme.test'), account(bobHere, 'bob@acme.test'))
  await moveIn(to, ANN, bytes)
  await to.db.users.updateOne({ _id: bobHere }, { $set: { emails: [{ address: 'bob@new.test', verified: true }] } })
  await to.transfer.joinMoved(bobHere, to.sent.asked[0].token)
  assert.deepEqual([(await to.results.mine(bobHere)).length, waiting(to).length], [2, 0])
})

test('a link handed over on a server without email proves no address: the results wait for it, and the person is told', async () => {
  const { bytes } = await download(oldServer())
  const to = server({ mail: false })
  const bobHere = id('v'), rowed = id('w')
  to.put('users', account(ANN, 'ann@acme.test'), { ...account(bobHere), emails: [{ address: 'bob@acme.test', verified: false }] })
  const { importId } = await moveIn(to, ANN, bytes, { invite: false })
  const { link } = await to.transfer.inviteMoved(ANN, importId, { email: 'bob@acme.test' })
  // he changed his address since: his place is his all the same, and nothing is deleted
  await to.db.users.updateOne({ _id: bobHere }, { $set: { emails: [{ address: 'bob@new.test', verified: false }] } })
  const joined = await to.transfer.joinMoved(bobHere, new URL(link).searchParams.get('token'))
  assert.equal(joined.scoresWait, '2 quiz results that came for bob@acme.test wait until that address is confirmed on your account. If it is not within 12 months, they are deleted. Nobody else is shown them.')
  assert.deepEqual([await to.results.mine(bobHere), waiting(to).map((row) => row.userId)], [[], [bobHere, bobHere]])
  await to.db.users.updateOne({ _id: bobHere }, { $set: { emails: [{ address: 'bob@new.test', verified: false }, { address: 'bob@acme.test', verified: true }] } })
  assert.equal((await to.results.mine(bobHere)).length, 2)
  assert.deepEqual(await to.results.mine(rowed), [])
})

test('a mover who takes the owner\'s place with none of the owner\'s addresses reads before and after that the owner\'s results wait, and gets none', async () => {
  const { bytes } = await download(oldServer())
  let at = Date.parse('2027-03-10T12:00:00Z')
  const to = server({ now: () => at })
  to.put('users', account(DEE, 'dee@else.test'))
  const started = await to.transfer.startMove(DEE)
  const { importId, yourPlace } = await to.transfer.receiveMove(started.uploadUrl.split('/').pop(), Readable.from([bytes]), PASSPHRASE)
  const says = '1 quiz result that came for ann@acme.test waits until that address is confirmed on your account. If it is not within 12 months, it is deleted. Nobody else is shown it.'
  assert.equal(yourPlace.place, 'owner')
  assert.ok(yourPlace.says.endsWith(' ' + says), yourPlace.says)
  const confirmed = await to.transfer.confirmMove(DEE, importId, { invite: false })
  assert.equal(confirmed.seats.scoresWait, says)
  assert.equal((await to.transfer.getMove(DEE, importId)).seats.scoresWait, says, 'and whenever they look again')
  assert.deepEqual([await to.results.mine(DEE), await to.results.toConfirm(DEE), await to.results.remove(DEE, null)], [[], [], { removed: 0 }])
  assert.deepEqual([to.db.movedResults.docs().length, waiting(to).length], [3, 3], 'nothing was deleted, Bob\'s wait too')
  at = Date.parse('2028-03-11T12:00:00Z')
  assert.deepEqual(await to.results.sweep(), { removed: 3 })
})

test('a mover whose address is not confirmed yet keeps their results, and reads them once it is', async () => {
  const { bytes } = await download(oldServer())
  const to = server()
  to.put('users', { ...account(ANN), emails: [{ address: 'Ann@acme.test', verified: false }] })
  const { confirmed } = await moveIn(to, ANN, bytes)
  assert.match(confirmed.seats.scoresWait, /^1 quiz result that came for ann@acme\.test waits until that address is confirmed on your account\./)
  assert.deepEqual([await to.results.mine(ANN), await to.results.toConfirm(ANN), await to.results.remove(ANN, null)], [[], ['ann@acme.test'], { removed: 0 }])
  await to.db.users.updateOne({ _id: ANN }, { $set: { emails: [{ address: 'Ann@acme.test', verified: true }] } })
  assert.deepEqual([(await to.results.mine(ANN)).length, await to.results.toConfirm(ANN)], [1, []])
})

test('someone who confirms the address and changes it before looking again keeps their results', async () => {
  const { bytes } = await download(oldServer())
  let at = Date.parse('2027-03-10T12:00:00Z')
  const to = server({ now: () => at })
  to.put('users', { ...account(ANN), emails: [{ address: 'ann@acme.test', verified: false }] })
  await moveIn(to, ANN, bytes)
  for (const [address, verified] of [['ann@acme.test', true], ['ann@new.test', true]]) {
    await to.db.users.updateOne({ _id: ANN }, { $set: { emails: [{ address, verified }] } })
    await to.results.addressConfirmed(ANN)
  }
  at = Date.parse('2030-01-01T00:00:00Z')
  await to.results.sweep()
  assert.equal((await to.results.mine(ANN)).length, 1)
  const wiring = readFileSync(new URL('../web/app/server/confirm-address/meteor.js', import.meta.url), 'utf8')
  assert.match(wiring.slice(wiring.indexOf('async confirmed(userId)'), wiring.indexOf('async tellKept(')), /movedResults\.addressConfirmed\(userId\)/)
})

test('a mover with the address as a second confirmed one has the results that came for it', async () => {
  const { bytes } = await download(oldServer())
  const moved = async (address) => {
    const to = server()
    to.put('users', { ...account(DEE, 'dee@else.test'), emails: [{ address: 'dee@else.test', verified: true }, { address, verified: true }] })
    return { to, ...(await moveIn(to, DEE, bytes)) }
  }
  const owner = await moved('ann@acme.test')
  assert.deepEqual([owner.confirmed.seats.mover, owner.confirmed.seats.scoresWait, (await owner.to.results.mine(DEE)).length], ['ann X', undefined, 1])
  // someone else's address: that person's place and results are the mover's; the owner's wait with her place for the invitation to her address
  const other = await moved('bob@acme.test')
  assert.deepEqual([other.confirmed.seats.mover, other.confirmed.seats.scoresWait, (await other.to.results.mine(DEE)).length], ['bob X', undefined, 2])
  assert.deepEqual([other.to.sent.enrollments.map((mail) => mail.email), waiting(other.to).map((row) => row.address)], [['ann@acme.test'], ['ann@acme.test']])
})

test('moving into the team you own: someone already in it has their scores at once, and only by a confirmed address', async () => {
  const { bytes } = await download(oldServer())
  const HOME = id('h'), bobHere = id('v')
  for (const verified of [true, false]) {
    const to = server()
    to.put('organizations', { _id: HOME, name: 'Home', createdOn: 1 })
    to.put('users', account(ANN, 'ann@acme.test', { orgId: HOME, isOrgOwner: true }), { ...account(bobHere, 'bob@acme.test', { orgId: HOME }), emails: [{ address: 'bob@acme.test', verified }] })
    const { confirmed } = await moveIn(to, ANN, bytes)
    assert.equal(confirmed.merged, true)
    assert.equal((await to.results.mine(ANN)).length, 1)
    assert.equal((await to.results.mine(bobHere)).length, verified ? 2 : 0, `confirmed: ${verified}`)
    if (verified) continue
    assert.equal(waiting(to).length, 2, 'they wait, nobody has them')
    await to.db.users.updateOne({ _id: bobHere }, { $set: { emails: [{ address: 'bob@acme.test', verified: true }] } })
    if (to.sent.asked.length) await to.transfer.joinMoved(bobHere, to.sent.asked[0].token).catch(() => {})
    assert.equal((await to.results.mine(bobHere)).length, 2)
  }
})

test('the link in the invitation reads and deletes them without an account, until they are accepted', async () => {
  const { bytes } = await download(oldServer())
  for (const kind of ['enrollments', 'asked']) {
    const to = server()
    const bobHere = id('v')
    to.put('users', account(ANN, 'ann@acme.test'), ...(kind === 'asked' ? [account(bobHere, 'bob@acme.test')] : []))
    const { importId } = await moveIn(to, ANN, bytes)
    const { resultsToken: link } = to.sent[kind][0]
    assert.equal(JSON.stringify(to.db.users.docs()).includes(link), false, 'kept by hash only')
    const seen = await to.results.byLink(link)
    assert.deepEqual(seen.map((row) => row.attempt), [2, 1])
    assert.equal(waiting(to).length, 2, 'reading deletes nothing')
    for (const wrong of ['x'.repeat(43), '', null, { $ne: null }]) assert.deepEqual([await to.results.byLink(wrong), await to.results.removeByLink(wrong, null)], [null, null])
    const annsOwn = (await to.results.mine(ANN))[0].id
    assert.deepEqual(await to.results.removeByLink(link, annsOwn), { removed: 0 }, 'only what waits behind the link')
    assert.deepEqual(await to.results.removeByLink(link, seen[0].id), { removed: 1 })
    assert.deepEqual((await to.results.byLink(link)).map((row) => row.id), [seen[1].id])
    // accepted: the link is over, and what was deleted stays deleted
    let him = bobHere
    if (kind === 'asked') await to.transfer.joinMoved(bobHere, to.sent.asked[0].token)
    else {
      him = to.sent.enrollments[0].userId
      await to.db.users.updateOne({ _id: him }, { $set: { emails: [{ address: 'bob@acme.test', verified: true }] } })
    }
    assert.deepEqual([await to.results.byLink(link), await to.results.removeByLink(link, null)], [null, null])
    assert.deepEqual((await to.results.mine(him)).map((row) => row.id), [seen[1].id])
    assert.ok(importId)
  }
})

test('both emails carry the link when results wait, and say nothing when none do', async () => {
  const url = 'https://app.example.test/x', resultsUrl = 'https://app.example.test/team-move/results#token=t'
  for (const mail of [enrollAccount, joinMovedTeam]) {
    const withLink = mail({ firstName: 'Bob', teamName: 'Acme', url, days: 14, resultsUrl })
    for (const part of [withLink.html, withLink.text]) assert.ok(part.includes(resultsUrl) && /Anyone with this link can see and delete them, so don(&#39;|'|’)t forward it/.test(part))
    assert.equal(/quiz/i.test(mail({ firstName: 'Bob', teamName: 'Acme', url, days: 14 }).text), false)
  }
  const old = oldServer()
  old.db.learnAttempts.rows.clear()
  const to = server()
  to.put('users', account(ANN, 'ann@acme.test'))
  await moveIn(to, ANN, (await download(old)).bytes)
  assert.equal(to.sent.enrollments[0].resultsToken, null)
})

test('an edited file: what does not fit is left out and listed, and nothing it says counts as an attempt here', async () => {
  const to = server()
  const row = (more) => ({ t: 'doc', s: 'results', d: { slateId: 'quiz1', boardId: 'main', personId: BOB, n: 1, score: 1, max: 1, via: 'app', submittedAt: '2026-11-02T10:00:00.000Z', ...more } })
  const bad = {
    invalid: [{ score: 2 }, { score: -1 }, { score: 0.5 }, { score: '1' }, { max: 0 }, { n: 0 }, { n: 1e6 }, { submittedAt: null }, { submittedAt: '2999-01-01T00:00:00Z' }, { boardId: '../x' }],
    unsafe_keys: [{ submittedAt: { $gt: '' } }, { personId: { $ne: null } }],
    quiz_missing: [{ slateId: 'other' }, { boardId: 'b2' }], person_missing: [{ personId: CAROL }, { personId: id('n') }], duplicate: [{}],
  }
  const records = async function* () {
    yield { t: 'doc', s: 'team', d: { _id: ORG, name: 'Acme', students: false } }
    yield { t: 'doc', s: 'members', d: { _id: BOB, email: 'bob@acme.test', emailVerified: true, firstName: 'Bob', lastName: 'B', roles: [], owner: true } }
    yield { t: 'doc', s: 'members', d: { _id: id('n'), email: null, firstName: 'No', lastName: 'Mail', roles: [] } }
    yield { t: 'doc', s: 'index', d: { slates: [{ id: 'quiz1', shareId: 'share-quiz1' }] } }
    yield { t: 'doc', s: 'slates', d: JSON.parse(JSON.stringify(slate('quiz1'))) }
    yield row({ extra: 'x', userId: ANN, acceptedAt: '2026-01-01', state: 'submitted' })
    for (const more of Object.values(bad).flat()) yield row(more)
  }
  const bytes = await bytesOf(writeArchive(records(), { head: { version: 4, results: 'included', createdAt: new Date().toISOString(), source: { instance: 'https://old.example.test' } }, passphrase: PASSPHRASE }))
  const { importId, report } = await to.importer.importArchive(readArchive(Readable.from([bytes]), { passphrase: PASSPHRASE }), { actorUserId: ANN })
  const why = {}
  for (const entry of report.skipped.filter((item) => item.section === 'results')) why[entry.reason] = (why[entry.reason] || 0) + 1
  assert.deepEqual(why, Object.fromEntries(Object.entries(bad).map(([reason, rows]) => [reason, rows.length])))
  assert.equal(new RegExp([BOB, CAROL, id('n')].join('|')).test(JSON.stringify(report.skipped)), false, 'the report stays: it says which quiz, never who')
  const kept = to.db.movedResults.docs()
  assert.deepEqual([kept.length, kept[0].acceptedAt, 'extra' in kept[0], 'state' in kept[0]], [1, null, false, false], 'only the fields it knows, and never accepted by the file')
  assert.equal(to.db.learnAttempts.docs().length, 0, 'no attempt is made here')
  // discarded with the import
  await to.importer.discard(importId)
  assert.equal(to.db.movedResults.docs().length, 0)
})

test('where a score first came from is taken only as this server writes it, and answers go only to a slate that has the quiz', async () => {
  const from = oldServer()
  from.put('slates', { ...slate('plain'), creative: undefined })
  const lines = await linesOf((await download(from)).bytes)
  const [score] = lines.filter((line) => line.s === 'results')
  const [answers] = lines.filter((line) => line.s === 'quizAnswers')
  const key = 'a'.repeat(64)
  async function* records() {
    for (const line of lines.slice(1)) {
      if (line.s === 'results') continue
      yield line
      if (line === answers) {
        yield { ...answers, d: { ...answers.d, slateId: 'plain' } }
        yield { ...answers, d: { ...answers.d, boardId: 'other' } }
        for (const [n, given] of [key, 'A'.repeat(64), 'a'.repeat(63), 7, undefined].entries()) yield { ...score, d: { ...score.d, n: n + 1, moved: { source: 'https://first.example.test', ...(given !== undefined && { key: given }) } } }
      }
    }
  }
  const to = server()
  to.put('users', account(ANN, 'ann@acme.test'))
  const { report } = await moveIn(to, ANN, await bytesOf(writeArchive(records(), { head: { version: 4, results: 'included', createdAt: new Date().toISOString(), source: { instance: 'https://old.example.test' } }, passphrase: PASSPHRASE })))
  assert.deepEqual(to.db.movedResults.docs().map((row) => [row.n, row.key, row.source]).sort(), [1, 2, 3, 4, 5].map((n) => [n, n === 1 ? key : null, 'https://first.example.test']))
  assert.equal(to.db.learnKeys.docs().length, 1, 'only the slate with the quiz has answers')
  assert.deepEqual(report.skipped.map((row) => [row.section, row.id, row.reason]), [['quizAnswers', 'plain/main', 'quiz_missing'], ['quizAnswers', 'quiz1/other', 'quiz_missing']])
})

test('nothing that grades, tracks a course or issues a certificate reads moved results', () => {
  const read = (path) => readFileSync(new URL('../web/app/server/' + path, import.meta.url), 'utf8')
  for (const path of ['learn/attempts.mjs', 'learn/certificates.mjs', 'learn/courses.mjs', 'learn/enrollments.mjs', 'learn/progress.mjs', 'learn/meteor.js', 'actions/learn.mjs']) assert.doesNotMatch(read(path), /moved-?results/i, path)
})

test('scores nobody accepts within 12 months are deleted from the new server; accepted ones stay', async () => {
  const { bytes } = await download(oldServer())
  let at = Date.parse('2027-03-10T12:00:00Z') // a leap day lies ahead: 12 months are 366 days here
  const on = (day, to) => { at = Date.parse(day); return to.results.sweep() }
  const arrive = async (options) => {
    at = Date.parse('2027-03-10T12:00:00Z')
    const to = server({ now: () => at })
    to.put('users', account(ANN, 'ann@acme.test'))
    return { to, ...(await moveIn(to, ANN, bytes, options)) }
  }
  const { to } = await arrive()
  const { userId, resultsToken } = to.sent.enrollments[0]
  assert.deepEqual(await on('2028-03-10T11:59:00Z', to), { removed: 0 }, 'not a minute early')
  assert.equal((await to.results.byLink(resultsToken)).length, 2)
  assert.deepEqual(await on('2028-03-10T12:01:00Z', to), { removed: 2 })
  // nothing of his is left in any collection: no score, no attempt, no time; the import record keeps how many came
  const left = Object.entries(to.db).flatMap(([name, collection]) => (collection.docs?.() || []).map((row) => [name, row]))
  assert.deepEqual(left.filter(([, row]) => row.submittedAt || 'score' in row).map(([name, row]) => [name, row.userId]), [['movedResults', ANN]])
  for (const [name, row] of left.filter(([, row]) => row.userId !== ANN)) assert.doesNotMatch(JSON.stringify(row), /"score"|submittedAt|2026-11-0[23]T10/, name)
  const record = left.find(([, row]) => row.report)[1]
  assert.deepEqual([record.report.sections.results, record.report.skipped], [{ created: 3, skipped: 0 }, []])
  assert.deepEqual([await to.results.byLink(resultsToken), (await to.results.mine(ANN)).length], [[], 1], 'hers, accepted, stays')

  // nobody invited him: 12 months from the move. Invited later: 12 months from that, and asking again changes nothing
  const never = await arrive({ invite: false })
  assert.deepEqual([await on('2028-03-10T11:59:00Z', never.to), await on('2028-03-10T12:01:00Z', never.to)], [{ removed: 0 }, { removed: 2 }])
  const later = await arrive({ invite: false })
  later.to.put('users', account(id('v'), 'bob@acme.test')) // he has an account here, so he can be asked again
  for (const day of ['2027-12-01T00:00:00Z', '2028-06-01T00:00:00Z']) {
    at = Date.parse(day)
    await later.to.transfer.inviteMoved(ANN, later.importId)
  }
  assert.equal(later.to.sent.asked.length, 2)
  assert.deepEqual([await on('2028-11-30T23:59:00Z', later.to), await on('2028-12-01T00:01:00Z', later.to)], [{ removed: 0 }, { removed: 2 }])

  // someone who claimed their account in time and never looked keeps theirs
  const claimed = await arrive()
  await claimed.to.db.users.updateOne({ _id: claimed.to.sent.enrollments[0].userId }, { $set: { emails: [{ address: 'bob@acme.test', verified: true }] } })
  assert.deepEqual(await on('2030-01-01T00:00:00Z', claimed.to), { removed: 0 })
  assert.equal(twelveMonthsBefore(Date.parse('2028-02-29T08:00:00Z')).toISOString(), '2027-02-28T08:00:00.000Z')
  // every server runs it, once a day between them
  assert.match(readFileSync(new URL('../web/app/server/team-export/moved-results-meteor.js', import.meta.url), 'utf8'), /singleton\('movedResults\.sweep', 24 \* 60 \* 60 \* 1000, \(\) => movedResults\.sweep\(\)/)
})

test('without its passphrase the file opens for nobody and shows nothing: no name, address, quiz or score', async () => {
  const old = oldServer()
  const { bytes } = await download(old)
  // with it, every score can be read, and whose it is
  const lines = await linesOf(bytes)
  assert.deepEqual([lines.filter((line) => line.s === 'results').length, lines.some((line) => line.d?.email === 'bob@acme.test')], [3, true])

  await assert.rejects(linesOf(bytes, null), { code: 'passphrase_required' })
  for (const wrong of [PASSPHRASE + '!', PASSPHRASE.toUpperCase(), 'x'.repeat(PASSPHRASE.length)]) await assert.rejects(linesOf(bytes, wrong), { code: 'passphrase_wrong' })
  // only the mark of the format can be read; not what is in it, not who sent it, and not the passphrase
  const text = bytes.toString('latin1')
  assert.ok(text.startsWith('SBXTEAM'))
  for (const word of ['Acme', 'acme.test', 'Safety check', 'score', 'results', 'members', '"t"', 'old.example.test', PASSPHRASE]) assert.equal(text.includes(word), false, word)
  // nor is it packed unsealed anywhere: no part of the file unpacks
  for (let from = bytes.indexOf('\x1f\x8b\x08', 0, 'latin1'); from >= 0; from = bytes.indexOf('\x1f\x8b\x08', from + 1, 'latin1')) assert.throws(() => gunzipSync(bytes.subarray(from)))
  // one byte of the check or of the sealed part changed: still closed, with the right passphrase too
  for (const place of [40, bytes.length - 20]) {
    const changed = Buffer.from(bytes)
    changed[place] ^= 1
    await assert.rejects(linesOf(changed), (error) => ['passphrase_wrong', 'corrupt'].includes(error.code))
  }
  // the same team and passphrase twice: two files that share nothing after the format's mark
  const again = (await download(old)).bytes
  assert.notDeepEqual(again.subarray(9, 41), bytes.subarray(9, 41))
})

test('scores of someone a school lists as a student stay with the school, whatever account they use', async () => {
  const old = oldServer()
  old.db.rosterIdentities = memoryDb().slates
  old.put('rosterIdentities', { _id: 'r1', userId: BOB, role: 'student', connectionId: 'c1', archivedAt: new Date() }, { _id: 'r2', userId: ANN, role: 'teacher', connectionId: 'c1' })
  const { asked, bytes } = await download(old)
  assert.deepEqual([asked.results, asked.staysBehind], [1, { results: 2 }])
  assert.deepEqual((await linesOf(bytes)).filter((line) => line.s === 'results').map((line) => line.d.personId), [ANN])
  // the app hands the exporter the roster
  assert.match(readFileSync(new URL('../web/app/server/team-export/meteor.js', import.meta.url), 'utf8'), /rosterIdentities: Organizations\.rawDatabase\(\)\.collection\('rosterIdentities'\)/)
})

test('a team with scores and a published presentation that keeps lines from its visitors: one file holds both', async () => {
  const old = oldServer()
  const held = { ids: ['n2'], words: { name: 'Quokka' } }
  old.put('presentations', { _id: 'p1', slateShareId: slate('quiz1').shareId, userId: ANN, name: 'Talk', isPublished: true, heldWords: held })
  const { bytes } = await download(old)
  const [head, ...lines] = await linesOf(bytes)
  assert.deepEqual([head.version, head.quizAnswers, head.results, ...['quizAnswers', 'results', 'heldWords'].map((name) => lines.filter((line) => line.s === name).length)], [5, 'included', 'included', 1, 3, 1])
  const to = server()
  to.put('users', account(ANN, 'ann@acme.test'))
  const { report } = await moveIn(to, ANN, bytes)
  assert.deepEqual([report.skipped, (await to.results.mine(ANN)).length, to.db.presentations.docs()[0].heldWords], [[], 1, held])
  // without a passphrase: the lines come, answers and scores stay, and it says so
  const [open] = await linesOf((await download(old, null)).bytes, null)
  assert.deepEqual([open.version, open.quizAnswers, open.results], [5, 'needs_passphrase', 'needs_passphrase'])
})

test('slates sent again bring their quiz answers and nobody\'s scores', async () => {
  const old = oldServer()
  old.put('slates', slate('quiz2'))
  old.put('learnKeys', { _id: 'quiz2', rev: 1, boards: { main: quiz.keys } })
  const transfer = old.again
  const lines = await linesOf(await bytesOf(await transfer.openSlates(ANN, ['quiz1'], PASSPHRASE)))
  assert.deepEqual([lines[0].version, lines[0].quizAnswers, lines[0].results], [3, 'included', undefined])
  assert.deepEqual(lines.filter((line) => line.s === 'quizAnswers').map((line) => line.d.slateId), ['quiz1'], 'of the slates that were asked for alone')
  assert.equal(lines.some((line) => line.s === 'results'), false)
  // a slate they may open and not change: it goes, its answers don't, and the other side counts it as one to set again
  old.viewOnly.add('quiz1')
  const seen = await linesOf(await bytesOf(await transfer.openSlates(ANN, ['quiz1', 'quiz2'], PASSPHRASE)))
  assert.deepEqual([seen.filter((line) => line.s === 'slates').length, seen.filter((line) => line.s === 'quizAnswers').map((line) => line.d.slateId)], [2, ['quiz2']])
  const [none] = await linesOf(await bytesOf(await transfer.openSlates(ANN, ['quiz1'], PASSPHRASE)))
  assert.deepEqual([none.version, none.quizAnswers], [2, 'none'])
  old.viewOnly.clear()
  // the same rule for the lines a published presentation keeps from its visitors: the version an older server refuses
  old.put('presentations', { _id: 'p2', slateShareId: slate('quiz2').shareId, beforeStyle: { id: 'look' } })
  assert.equal((await linesOf(await bytesOf(await transfer.openSlates(ANN, ['quiz1'], PASSPHRASE))))[0].version, 3, 'on another slate')
  assert.equal((await linesOf(await bytesOf(await transfer.openSlates(ANN, ['quiz2'], PASSPHRASE))))[0].version, 5)
  old.db.learnKeys.rows.delete('quiz1')
  assert.equal((await linesOf(await bytesOf(await transfer.openSlates(ANN, ['quiz1'], PASSPHRASE))))[0].version, 2)
})

test('scores that came with a team go along when it moves on, once accepted, and say where they first came from', async () => {
  const { bytes } = await download(oldServer())
  const to = server({ origin: 'https://new.example.test' })
  to.put('users', account(ANN, 'ann@acme.test'))
  await moveIn(to, ANN, bytes)
  // Ann took the quiz here too: her first attempt here, beside the first one she brought
  const [quizHere] = to.db.slates.docs()
  to.put('learnAttempts', attempt('9', quizHere._id, ANN, { score: 0, submittedAt: new Date('2026-12-01T10:00:00Z') }))
  const { asked, bytes: next } = await download(to)
  assert.deepEqual([asked.results, asked.staysBehind], [2, { results: 2 }], "hers from here and from before; Bob's wait for him here, and are counted")
  const third = server()
  third.put('users', account(ANN, 'ann@acme.test'))
  const { report } = await moveIn(third, ANN, next)
  assert.deepEqual(report.skipped, [])
  assert.deepEqual((await third.results.mine(ANN)).map((row) => [row.score, row.attempt, row.from]), [[0, 1, 'https://new.example.test'], [1, 1, 'https://old.example.test']])
})

test('a team exported and moved twice shows each score once, and deleting it deletes both', async () => {
  const old = oldServer()
  let at = Date.parse('2026-12-10T12:00:00Z')
  const to = server({ now: () => at })
  to.put('users', account(ANN, 'ann@acme.test'))
  await moveIn(to, ANN, (await download(old)).bytes)
  await to.db.users.updateOne({ _id: ANN }, { $set: { isOrgOwner: true } })
  at += 86400000
  await moveIn(to, ANN, (await download(old)).bytes)
  const both = to.db.movedResults.docs().filter((row) => row.userId === ANN)
  assert.equal(both.length, 2)
  const mine = await to.results.mine(ANN)
  assert.equal(mine.length, 1)
  assert.equal(mine[0].id, both.sort((a, b) => b.importedAt - a.importedAt)[0]._id, 'the one of the later move')
  // its slate deleted for good: the other one is still there
  const [later] = both, before = to.db.movedResults.docs()
  await to.results.slatesRemoved([later.slateId])
  assert.equal((await to.results.mine(ANN)).length, 1)
  assert.deepEqual([await to.results.remove(ANN, (await to.results.mine(ANN))[0].id), await to.results.mine(ANN)], [{ removed: 1 }, []])
  // both there: she deletes the one she sees, and the other does not come up in its place
  to.put('movedResults', ...before)
  assert.deepEqual([await to.results.remove(ANN, later._id), await to.results.mine(ANN)], [{ removed: 1 }, []])
})

test('a score a slate held goes with the slate, and an account takes its own', async () => {
  const { bytes } = await download(oldServer())
  const to = server()
  to.put('users', account(ANN, 'ann@acme.test'))
  await moveIn(to, ANN, bytes)
  assert.deepEqual(await to.results.slatesRemoved(['another']), { removed: 0 })
  assert.deepEqual(await to.results.accountRemoved(ANN), { removed: 1 })
  assert.deepEqual([await to.results.slatesRemoved(to.db.slates.docs().map((row) => row._id)), to.db.movedResults.docs().length], [{ removed: 2 }, 0])
  const wiring = readFileSync(new URL('../web/app/server/team-export/moved-results-meteor.js', import.meta.url), 'utf8')
  assert.match(wiring, /addRemovalHooks\(\{\s*slatesRemoved: \(ids\) => movedResults\.slatesRemoved\(ids\),\s*accountRemoved: \(userId\) => movedResults\.accountRemoved\(userId\),/)
})

test('a former student whose school took them off its list sends no scores from then, and new ones as anybody', async () => {
  const old = oldServer()
  await old.db.learnAttempts.updateMany({ userId: BOB }, { $set: { schoolStudent: true } }) // roster/service.mjs, as the row goes
  old.put('learnAttempts', attempt('8', 'quiz1', BOB, { n: 3 }))
  const { asked, bytes } = await download(old)
  assert.deepEqual([asked.results, asked.staysBehind], [2, { results: 2 }])
  assert.deepEqual((await linesOf(bytes)).filter((line) => line.s === 'results').map((line) => [line.d.personId, line.d.n]), [[ANN, 1], [BOB, 3]])
  const read = (path) => readFileSync(new URL('../web/app/server/roster/' + path, import.meta.url), 'utf8')
  assert.match(read('meteor.js'), /markSchoolWork: \(userId\) => collection\('learnAttempts'\)\.updateMany\(\{ userId \}, \{ \$set: \{ schoolStudent: true \} \}\)/)
})

test('someone taken out of the team before they accepted: what waited goes, with its link; whoever accepted keeps theirs', async () => {
  const { bytes } = await download(oldServer())
  const to = server()
  to.put('users', account(ANN, 'ann@acme.test'))
  await moveIn(to, ANN, bytes)
  const { userId, resultsToken } = to.sent.enrollments[0]
  assert.deepEqual([await to.results.waitingFor(userId), await to.results.waitingFor(ANN), await to.results.waitingFor(null)], [2, 0, 0])
  assert.deepEqual([await to.results.takenOut(ANN), (await to.results.mine(ANN)).length], [{ removed: 0 }, 1])
  assert.equal((await to.results.byLink(resultsToken)).length, 2)
  assert.deepEqual([await to.results.takenOut(userId), await to.results.byLink(resultsToken), waiting(to).length], [{ removed: 2 }, null, 0])
  // claimed with another address: the account is its person's own by now, and what waits for the old address waits on with it
  const other = server()
  other.put('users', account(ANN, 'ann@acme.test'))
  await moveIn(other, ANN, bytes)
  const own = other.sent.enrollments[0].userId
  await other.db.users.updateOne({ _id: own }, { $set: { emails: [{ address: 'bob@new.test', verified: true }] } })
  assert.deepEqual([await other.results.waitingFor(own), await other.results.takenOut(own), waiting(other).length], [0, { removed: 0 }, 2])
})

test('one person brings at most 200 results of a quiz and 2,000 in all; the rest are left out and listed', async () => {
  const to = server()
  const quizzes = Array.from({ length: 11 }, (_, i) => 'quiz' + (i + 1))
  const records = async function* () {
    yield { t: 'doc', s: 'team', d: { _id: ORG, name: 'Acme', students: false } }
    for (const [who, name] of [[BOB, 'bob'], [ANN, 'ann']]) yield { t: 'doc', s: 'members', d: { _id: who, email: name + '@acme.test', emailVerified: true, firstName: name, lastName: 'B', roles: [], owner: who === ANN } }
    yield { t: 'doc', s: 'index', d: { slates: quizzes.map((name) => ({ id: name, shareId: 'share-' + name })) } }
    for (const name of quizzes) yield { t: 'doc', s: 'slates', d: JSON.parse(JSON.stringify(slate(name))) }
    const one = (slateId, personId, n) => ({ t: 'doc', s: 'results', d: { slateId, boardId: 'main', personId, n, score: 1, max: 1, via: 'app', submittedAt: '2026-11-02T10:00:00.000Z' } })
    for (const name of quizzes) for (let n = 1; n <= 201; n += 1) yield one(name, BOB, n)
    yield one('quiz11', ANN, 1)
  }
  const bytes = await bytesOf(writeArchive(records(), { head: { version: 4, results: 'included', createdAt: new Date().toISOString(), source: { instance: 'https://old.example.test' } }, passphrase: PASSPHRASE }))
  const { report } = await to.importer.importArchive(readArchive(Readable.from([bytes]), { passphrase: PASSPHRASE }), { actorUserId: ANN })
  const by = Object.groupBy(to.db.movedResults.docs(), (row) => row.address)
  assert.deepEqual([by['bob@acme.test'].length, by['ann@acme.test'].length], [2000, 1])
  const ofQuiz = Object.values(Object.groupBy(by['bob@acme.test'], (row) => row.slateId)).map((rows) => rows.length)
  assert.deepEqual(ofQuiz, Array(10).fill(200))
  assert.equal(report.skipped.filter((entry) => entry.reason === 'too_many').length, 11 * 201 - 2000)
})
