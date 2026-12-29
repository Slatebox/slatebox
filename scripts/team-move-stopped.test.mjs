// A server can stop at any moment of a team's move. Here it stops before each single write: of the upload, of going live into a
// new team, and into a team the mover owns. Whoever moves the team can always go on: a stopped upload is discarded or begun
// again, a move that stopped on its way live is confirmed again and ends the same as one in one go, and what is said is true.
// Run: node --import ./scripts/one-engine.mjs --test scripts/team-move-stopped.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Readable } from 'node:stream'
import { ANN, BOB, BOB_THERE, ORG, PASSPHRASE, account, download, id, oldServer, quiz, server, slate, upload } from './team-move-kit.mjs'

const MINUTE = 60_000
const TEAM = id('t'), CAT = id('c'), DAN = id('d')
const board = { creative: { model: { kind: 'workshop', workshop: quiz.workshop } } }
const attempt = (_id, userId) => ({ _id, slateId: 'quiz', boardId: 'main', userId, guestId: null, learner: 'user:' + userId, n: 1, state: 'submitted', score: 1, max: 1, via: 'app', placements: [], perQuestion: [], submittedAt: new Date('2026-11-02T10:00:00Z') })

/** A team with one of everything a move hands on. Bob has an account where it goes; Cat and Dan have none. */
function richServer() {
  const old = oldServer()
  old.put('users', account(CAT, 'cat@acme.test', { orgId: ORG }), account(DAN, 'dan@acme.test', { orgId: ORG }))
  old.put('slates', slate('quiz', ANN, { isPrivate: true }, board), slate('bobs', BOB), slate('cats', CAT, { isUnlisted: true }), slate('open', ANN, { isPublic: true }), slate('locked', ANN, { isUnlisted: true }))
  old.put('learnKeys', { _id: 'quiz', rev: 1, boards: { main: quiz.keys } })
  old.put('learnAttempts', attempt('1', ANN), attempt('2', BOB))
  old.put('comments', { _id: 'c1', slateId: 'quiz', nodeId: 'n1', text: 'hi', createdByUserId: BOB, mentionedTeamMembers: [ANN, CAT] })
  old.put('snapshots', { _id: 's1', slateId: 'quiz', userId: BOB, snapshot: '{}', created: new Date() })
  old.put('presentations', { _id: 'pr1', slateShareId: 'share-open', userId: BOB, orgId: ORG, isPublic: true, isPublished: true, name: 'Talk' })
  old.put('presentationChats', { _id: 'pc1', slateShareId: 'share-open', userId: BOB, messages: [] })
  old.put('slateAccess',
    { _id: 'cats', slateId: 'cats', owningUserId: CAT, orgId: ORG, type: 'unlisted', userId: null, slateAccessPermissionId: 'READ' },
    { _id: 'a1', slateId: 'quiz', owningUserId: ANN, orgId: ORG, type: 'private', slateAccessPermissionId: 'EDIT', userId: BOB },
    { _id: 'locked', slateId: 'locked', owningUserId: ANN, orgId: ORG, type: 'unlisted', userId: null, slateAccessPermissionId: 'NONE', guard: { role: 'READ', password: true, expiresAt: null, stamp: 's' } })
  old.put('orgSettings', { _id: 'set1', orgId: ORG, type: 'fonts', value: ['Inter'] })
  old.put('providerKeys', { _id: 'k1', ownerType: 'org', ownerId: ORG, provider: 'openai', name: 'main', cipher: 'x' })
  old.put('aiChoices', { _id: 'org:' + ORG, use: { chat: 'team:main' } })
  old.put('libraryItems', { _id: 'l1', kind: 'slate', title: 'Shared board', summary: 'One', status: 'draft', orgId: ORG, authorId: BOB, draft: { kind: 'slate', slate: { nodes: [], options: { name: 'x' } } }, content: { kind: 'slate' } })
  return old
}
const file = await download(richServer())

/** The server stops before its k-th write from now: nothing is read or written until wake(). */
function stopping(to) {
  const state = { writes: 0, at: Infinity, dead: false }
  const alive = () => { if (state.dead) throw new Error('the server stopped') }
  const writing = () => { alive(); state.writes += 1; if (state.writes === state.at) { state.dead = true; alive() } }
  for (const collection of Object.values(to.db)) {
    for (const name of ['insertOne', 'updateOne', 'updateMany', 'deleteMany']) { const was = collection[name].bind(collection); collection[name] = async (...given) => { writing(); return was(...given) } }
    const findOne = collection.findOne.bind(collection); collection.findOne = async (...given) => { alive(); return findOne(...given) }
    const find = collection.find.bind(collection); collection.find = (...given) => { alive(); return find(...given) }
  }
  return { state, before: (k) => { state.writes = 0; state.at = k }, wake: () => { state.dead = false; state.at = Infinity } }
}
/** Where a team goes: a server with Ann and Bob, and Ann in no team or the owner of one that Bob is in. */
function target(into) {
  const clock = { at: Date.parse('2026-12-28T10:00:00Z') }
  const to = server({ now: () => clock.at })
  to.put('users', account(ANN, 'ann@acme.test'), account(BOB_THERE, 'bob@acme.test'))
  if (into) {
    to.put('organizations', { _id: TEAM, name: 'Mine' })
    to.put('users', account(ANN, 'ann@acme.test', { orgId: TEAM, isOrgOwner: true }), account(BOB_THERE, 'bob@acme.test', { orgId: TEAM }))
    to.put('permissions', { _id: 'mine', userId: ANN, orgId: TEAM, claimId: 'admin' })
  }
  return { to, clock }
}
const CAME = ['organizations', 'users', 'permissions', 'slates', 'snapshots', 'comments', 'presentations', 'presentationChats', 'slateAccess', 'orgSettings', 'providerKeys', 'aiChoices', 'learnKeys', 'movedResults', 'libraryItems', 'libraryVersions', 'libraryEvents']
/** Everything on the server, with every id said by what it names, so two moves of one file compare. */
function everything(to) {
  const names = new Map([[ANN, 'ann'], [BOB_THERE, 'bob'], [TEAM, 'mine']])
  for (const row of to.db.organizations.docs()) if (!names.has(row._id)) names.set(row._id, 'the new team')
  for (const row of to.db.users.docs()) if (row.importPlaceholder) names.set(row._id, 'the place of ' + row.importPlaceholder.email)
  for (const row of to.db.slates.docs()) { names.set(row._id, row.options.name); names.set(row.shareId, 'share of ' + row.options.name) }
  for (const row of to.db.libraryItems.docs()) names.set(row._id, row.title)
  const own = new Set(['takenAt', 'told', 'importId', 'teamImportId', 'accessKey', 'at', 'askedAt', 'expiresAt', 'tokenHash', 'id', 'slug'])
  const said = (value, key) => {
    if (own.has(key) || value instanceof Date || (typeof value === 'number' && value > 1e12)) return undefined
    if (typeof value === 'string') return [...names].reduce((text, [from, name]) => text.replaceAll(from, name), value).replace(/NZ\d{15}/g, 'some id')
    if (Array.isArray(value)) return value.map((item) => said(item))
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, said(item, name)]).filter(([, item]) => item !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)))
    return value
  }
  return Object.fromEntries(CAME.map((name) => [name, to.db[name].docs().map((row) => JSON.stringify(said(row))).sort()]))
}
const liveWithoutOwner = (to) => to.db.organizations.docs().filter((team) => team.teamImportId && team.hidden !== true && !to.db.users.docs().some((one) => one.orgId === team._id && one.isOrgOwner && !one.importPlaceholder))
const nobodys = (to) => { const people = new Set(to.db.users.docs().map((one) => one._id)); return to.db.slates.docs().filter((one) => !people.has(one.userId)) }
const refusal = (promise) => promise.then(() => null, (error) => error)

for (const into of [false, true])
  for (const invite of [false, true])
    test(`stopped at any write on its way live, ${into ? 'into the team its mover owns' : 'as a new team'}${invite ? ', with invitations' : ''}: confirmed again it ends the same as in one go`, async () => {
      const whole = target(into)
      const { importId: first } = await upload(whole.to, file)
      const answer = await whole.to.transfer.confirmMove(ANN, first, { invite })
      const good = everything(whole.to)
      const mails = (to) => [...to.sent.enrollments.map((one) => one.email), ...to.sent.asked.map((one) => one.email)].sort()
      if (invite) assert.deepEqual(mails(whole.to), into ? ['cat@acme.test', 'dan@acme.test'] : ['bob@acme.test', 'cat@acme.test', 'dan@acme.test'])
      let stops = 0
      for (let k = 1; ; k += 1) {
        const { to, clock } = target(into)
        const { importId } = await upload(to, file)
        const power = stopping(to)
        power.before(k)
        const stopped = await refusal(to.transfer.confirmMove(ANN, importId, { invite }))
        const where = `${into} ${invite} write ${k}`
        if (!stopped) break
        stops += 1
        power.wake()
        const now = () => to.db.imports.docs()[0].state
        assert.deepEqual([liveWithoutOwner(to), nobodys(to)], [[], []], where)
        if (now() === 'confirming') {
          // for two minutes nobody can tell a stopped move from a slow one: what is said holds for both
          assert.match((await refusal(to.transfer.confirmMove(ANN, importId, { invite }))).message, /^This move is going live right now\. Wait a few minutes, then look again\.$/, where)
          assert.match((await refusal(to.transfer.startMove(ANN))).message, /going live right now/, where)
          clock.at += 2 * MINUTE + 1
          assert.match((await refusal(to.transfer.startMove(ANN))).message, /stopped on its way live .*Confirm it again/, where)
          assert.equal((await to.transfer.getMove(ANN, importId)).stopped, true, where)
        }
        if (now() !== 'confirmed') {
          // (whoever confirms again is not asked about the invitations again, unless the first had not begun)
          const again = await to.transfer.confirmMove(ANN, importId, { invite: invite && now() === 'pending' })
          const plain = (value) => JSON.parse(JSON.stringify(value).replace(/NZ\d{15}/g, ''))
          assert.deepEqual(plain(again), plain(answer), where)
        }
        assert.deepEqual(everything(to), good, where)
        assert.deepEqual([now(), to.db.imports.docs()[0].plan], ['confirmed', undefined], where)
        // everybody has their invitation; at most the one that was on its way when it stopped goes out twice
        assert.deepEqual([...new Set(mails(to))], mails(whole.to), where)
        assert.ok(mails(to).length <= mails(whole.to).length + 1, where)
      }
      assert.ok(stops > 15, `${stops} writes`)
    })

test('stopped at any write and stopped again on the way after that, it still ends the same', async () => {
  for (const into of [false, true]) {
    const whole = target(into)
    await whole.to.transfer.confirmMove(ANN, (await upload(whole.to, file)).importId)
    const good = everything(whole.to)
    for (let k = 3; k < 50; k += 5)
      for (const then of [2, 9, 17, 26]) {
        const { to, clock } = target(into)
        const { importId } = await upload(to, file)
        const power = stopping(to)
        for (const at of [k, then, Infinity]) {
          power.before(at)
          await refusal(to.transfer.confirmMove(ANN, importId))
          power.wake()
          clock.at += 3 * MINUTE
        }
        assert.equal(to.db.imports.docs()[0].state, 'confirmed', `${into} ${k} ${then}`)
        assert.deepEqual(everything(to), good, `${into} ${k} ${then}`)
      }
  }
})

test('a confirm that ran into an error can be confirmed again at once, and says so', async () => {
  const { to } = target(false)
  const { importId } = await upload(to, file)
  const was = to.db.comments.updateMany
  to.db.comments.updateMany = async () => { throw new Error('no primary') }
  const said = await refusal(to.transfer.confirmMove(ANN, importId, { invite: true }))
  assert.deepEqual([said.status, said.code], [409, 'move_stopped'])
  assert.match(said.message, /Confirm it again: it goes on from where it stopped/)
  assert.match((await refusal(to.transfer.startMove(ANN))).message, /stopped on its way live/)
  to.db.comments.updateMany = was
  // (and the invitations asked for the first time go out)
  assert.equal((await to.transfer.confirmMove(ANN, importId)).invited.sent, 2)
})

/** A move into the team its mover owns that stands still: its confirm fails where `name` of `collection` is asked. go(): it works again. */
async function standing(collection, name, fails = () => true) {
  const { to } = target(true)
  const { importId } = await upload(to, file)
  const was = to.db[collection][name]
  to.db[collection][name] = async (...given) => { if (fails(...given)) throw new Error('no primary'); return was(...given) }
  assert.equal((await refusal(to.transfer.confirmMove(ANN, importId, { invite: true }))).code, 'move_stopped')
  to.db[collection][name] = was
  return { to, importId, confirm: () => to.transfer.confirmMove(ANN, importId) }
}
const titled = (to, name) => to.db.slates.docs().find((row) => row.options.name === name)

test('what an owner did with a slate or a presentation while the move stood still stays as they set it', async () => {
  for (const [what, flags, more] of [
    ['a link with a password', { isPrivate: false, isUnlisted: true, isPublic: false }, { slateAccessPermissionId: 'NONE', guard: { role: 'READ', password: true, expiresAt: null, stamp: 's' } }],
    ['shared and made private again', { isPrivate: true, isUnlisted: false, isPublic: false }, null],
  ]) {
    const { to, confirm } = await standing('aiChoices', 'findOne')
    const it = titled(to, 'The open')
    assert.deepEqual([it.userId, it.orgId, it.importedVisibility.isPublic], [ANN, TEAM, true], 'hers, and it still waits to be public again')
    await to.db.slates.updateOne({ _id: it._id }, { $set: { options: { ...it.options, ...flags }, sharingRevision: 1 } })
    if (more) await to.db.slateAccess.insertOne({ _id: it._id, slateId: it._id, owningUserId: ANN, orgId: TEAM, type: 'unlisted', userId: null, ...more })
    const talk = to.db.presentations.docs()[0]
    await to.db.presentations.updateOne({ _id: talk._id }, { $set: { isPublished: true, isPublic: false } })
    const links = to.db.slateAccess.docs().filter((row) => row.slateId === it._id)

    assert.equal((await confirm()).state, 'confirmed')
    const now = titled(to, 'The open'), shown = to.db.presentations.docs()[0]
    assert.deepEqual([now.options.isPrivate, now.options.isUnlisted, now.options.isPublic], [flags.isPrivate, flags.isUnlisted, flags.isPublic], what)
    assert.deepEqual(to.db.slateAccess.docs().filter((row) => row.slateId === it._id), links, what)
    assert.deepEqual([shown.isPublished, shown.isPublic], [true, false], 'published to the team alone')
    assert.deepEqual([...to.db.slates.docs(), ...to.db.presentations.docs()].filter((row) => row.importedVisibility), [], 'nothing waits any more')
    assert.equal(titled(to, 'The cats').options.isUnlisted, true, 'every other slate is what it was')
  }
})

test('somebody who left the team while the move stood still, or whose account is gone, gets no place: whoever moves the team has the slates, and reads so', async () => {
  for (const gone of [false, true]) {
    const { to, confirm } = await standing('comments', 'updateMany')
    assert.equal(to.db.imports.docs()[0].plan.existing[0].to, BOB_THERE, 'his place was planned for his account')
    if (gone) to.db.users.rows.delete(BOB_THERE)
    else await to.db.users.updateOne({ _id: BOB_THERE }, { $set: { orgId: null } })
    // (it stops once more, right after his place went)
    const was = to.db.users.updateMany
    to.db.users.updateMany = async (which, how) => { if (which.isOrgOwner) throw new Error('no primary'); return was(which, how) }
    assert.equal((await refusal(confirm())).code, 'move_stopped')
    to.db.users.updateMany = was
    const { seats } = await confirm()
    assert.deepEqual([seats.matched, titled(to, 'The bobs').userId], [[], ANN])
    assert.match(seats.note, /^bob X \(bob@acme\.test\) is not in the team any more, so the slates that came for them are yours\./)
    assert.equal(to.db.users.docs().some((one) => one.importPlaceholder?.email === 'bob@acme.test'), false, 'no place waits for him')
    assert.deepEqual([nobodys(to), to.db.comments.docs()[0].createdByUserId, to.db.presentations.docs()[0].userId], [[], BOB_THERE, BOB_THERE], 'what he made on slates of others stays his')
    const quizOf = titled(to, 'The quiz')
    assert.deepEqual(to.db.slateAccess.docs().filter((row) => [row.userId, row.owningUserId].includes(BOB_THERE) || (row.slateId === quizOf._id && row.userId)), [], 'his name on them goes, and is nobody else\'s')
    assert.deepEqual(to.db.movedResults.docs().filter((row) => row.address === 'bob@acme.test').map((row) => row.userId), [BOB_THERE], 'and his score is not the mover\'s')
    assert.equal(seats.scoresWait, undefined)
    assert.deepEqual(to.db.permissions.docs().filter((row) => row.userId === BOB_THERE), [])
  }
})

test('somebody who has another of their teams open, or another address by now, is in the team still and gets their place', async () => {
  for (const change of [{ orgId: 'another-team', teams: [{ orgId: TEAM }, { orgId: 'another-team' }] }, { emails: [{ address: 'bob@elsewhere.test', verified: true }] }]) {
    const { to, confirm } = await standing('comments', 'updateMany')
    await to.db.users.updateOne({ _id: BOB_THERE }, { $set: change })
    const { seats } = await confirm()
    assert.deepEqual([seats.matched, titled(to, 'The bobs').userId, /not in the team/.test(seats.note)], [['bob@acme.test'], BOB_THERE, false])
  }
})

test('slates that stay private because somebody\'s role changed meanwhile are named to the mover', async () => {
  const { to, confirm } = await standing('aiChoices', 'findOne')
  for (const { _id } of to.db.slates.docs()) await to.db.slates.updateOne({ _id }, { $set: { sharingRevision: 1 } })
  const was = to.db.organizations.deleteMany
  to.db.organizations.deleteMany = async () => { throw new Error('no primary') }
  assert.equal((await refusal(confirm())).code, 'move_stopped')
  to.db.organizations.deleteMany = was
  const { seats } = await confirm()
  assert.match(seats.note, /^These slates stay private, because their sharing changed here before the team was live: (The cats, The open|The open, The cats)\. To open one again, use its Share window\./)
})

test('somebody who claimed their place while a confirm of an older server stood still keeps their account, and the move is finished', async () => {
  const { to, importId, confirm } = await standing('imports', 'updateOne', (which, how) => how.$set?.state === 'confirmed')
  const { userId } = to.sent.enrollments.find((one) => one.email === 'dan@acme.test')
  // everybody in the team has their place already, and that server kept no plan
  await to.db.users.updateOne({ _id: userId }, { $set: { emails: [{ address: 'dan@acme.test', verified: true }], services: { password: { bcrypt: 'x' } } } })
  await to.db.imports.updateOne({ _id: importId }, { $unset: { plan: 1, run: 1 } })
  assert.equal((await confirm()).state, 'confirmed')
  const dan = to.db.users.rows.get(userId)
  assert.deepEqual([dan.orgId, dan.emails[0].verified, dan.services.password.bcrypt], [TEAM, true, 'x'])
})

test('two confirms at once: one goes live, the other is told so', async () => {
  const { to } = target(false)
  const { importId } = await upload(to, file)
  const both = await Promise.allSettled([to.transfer.confirmMove(ANN, importId), to.transfer.confirmMove(ANN, importId)])
  assert.deepEqual(both.map((one) => one.status).sort(), ['fulfilled', 'rejected'])
  assert.match(both.find((one) => one.reason).reason.message, /going live right now/)
  assert.match((await refusal(to.transfer.confirmMove(ANN, importId))).message, /Your team|live already/)
})

test('a move that stopped can be discarded only while nothing of it is live, and then nothing of it is left', async () => {
  for (const into of [false, true]) {
    const left = { refused: 0, gone: 0 }
    for (let k = 1; ; k += 1) {
      const { to, clock } = target(into)
      const before = everything(to)
      const { importId } = await upload(to, file)
      const power = stopping(to)
      power.before(k)
      if (!(await refusal(to.transfer.confirmMove(ANN, importId)))) break
      power.wake()
      if (to.db.imports.docs()[0].state !== 'confirming') continue
      clock.at += 3 * MINUTE
      const refused = await refusal(to.transfer.discardMove(ANN, importId))
      if (refused) {
        left.refused += 1
        assert.match(refused.message, /part of it is there already\. Confirm it again/, `${into} ${k}`)
        assert.equal((await to.transfer.confirmMove(ANN, importId)).state, 'confirmed')
      } else {
        left.gone += 1
        assert.deepEqual(everything(to), before, `${into} ${k}: nothing is left`)
        await to.transfer.startMove(ANN)
      }
    }
    assert.ok(left.refused && left.gone, JSON.stringify(left))
  }
})

test('the mover changed teams while it was stopped: what is said can be done', async () => {
  const other = { orgId: id('x'), isOrgOwner: true }
  // a new team, still hidden: it can be discarded
  const fresh = target(false)
  const one = await upload(fresh.to, file)
  const power = stopping(fresh.to)
  power.before(5)
  await refusal(fresh.to.transfer.confirmMove(ANN, one.importId))
  power.wake()
  fresh.clock.at += 3 * MINUTE
  await fresh.to.db.users.updateOne({ _id: ANN }, { $set: other })
  fresh.to.put('permissions', { _id: 'x', userId: ANN, orgId: other.orgId, claimId: 'admin' })
  assert.match((await refusal(fresh.to.transfer.confirmMove(ANN, one.importId))).message, /Discard it and move again/)
  assert.equal((await fresh.to.transfer.discardMove(ANN, one.importId)).state, 'discarded')
  // into a team, with its people in it already: back to that team, or, once it is gone, discarded
  const joined = target(true)
  const two = await upload(joined.to, file)
  const off = stopping(joined.to)
  off.before(12)
  await refusal(joined.to.transfer.confirmMove(ANN, two.importId))
  off.wake()
  joined.clock.at += 3 * MINUTE
  await joined.to.db.users.updateOne({ _id: ANN }, { $set: other })
  joined.to.put('permissions', { _id: 'x', userId: ANN, orgId: other.orgId, claimId: 'admin' })
  assert.match((await refusal(joined.to.transfer.confirmMove(ANN, two.importId))).message, /Go back to the team it goes into, then confirm it again/)
  assert.match((await refusal(joined.to.transfer.discardMove(ANN, two.importId))).message, /Confirm it again/)
  joined.to.db.organizations.rows.delete(TEAM)
  assert.match((await refusal(joined.to.transfer.confirmMove(ANN, two.importId))).message, /Discard it and move again/)
  assert.equal((await joined.to.transfer.discardMove(ANN, two.importId)).state, 'discarded')
})

test('a confirm an older server left half done is finished too', async () => {
  // that server kept no plan and handed the mover's place over near the end
  for (const [into, k] of [[false, 6], [false, 14], [true, 6], [true, 16]]) {
    const whole = target(into)
    await whole.to.transfer.confirmMove(ANN, (await upload(whole.to, file)).importId)
    const { to, clock } = target(into)
    const { importId } = await upload(to, file)
    const power = stopping(to)
    power.before(k)
    await refusal(to.transfer.confirmMove(ANN, importId))
    power.wake()
    await to.db.imports.updateOne({ _id: importId }, { $unset: { plan: 1, run: 1 } })
    clock.at += 24 * 60 * MINUTE
    assert.equal((await to.transfer.confirmMove(ANN, importId)).state, 'confirmed')
    assert.deepEqual(everything(to), everything(whole.to), `${into} ${k}`)
  }
})

test('an administrator\'s import that stopped on its way live is confirmed again', async () => {
  const start = async () => {
    const { to, clock } = target(false)
    const { uploadUrl } = await to.transfer.startImport(ANN)
    const { importId } = await to.transfer.receiveImport(uploadUrl.split('/').pop(), Readable.from([file]), PASSPHRASE)
    return { to, clock, importId }
  }
  const whole = await start()
  const answer = await whole.to.transfer.confirmImport(ANN, whole.importId, { invite: true })
  const good = everything(whole.to)
  for (let k = 1; ; k += 1) {
    const { to, clock, importId } = await start()
    const power = stopping(to)
    power.before(k)
    if (!(await refusal(to.transfer.confirmImport(ANN, importId, { invite: true })))) break
    power.wake()
    clock.at += 3 * MINUTE
    const state = (await to.transfer.getImport(ANN, importId)).state
    if (state === 'confirming') {
      assert.equal((await to.transfer.listImports(ANN))[0].stopped, true)
      assert.deepEqual((await to.transfer.confirmImport(ANN, importId)).invited, answer.invited, `write ${k}`)
    } else await to.transfer.confirmImport(ANN, importId, { invite: true })
    assert.deepEqual(everything(to), good, `write ${k}`)
  }
})

test('an upload stopped at any write: discarded or begun again without waiting a day, and nothing of it is left', async () => {
  const started = async () => { const place = target(false); const { uploadUrl } = await place.to.transfer.startMove(ANN); return { ...place, send: () => place.to.transfer.receiveMove(uploadUrl.split('/').pop(), Readable.from([file]), PASSPHRASE) } }
  let stops = 0
  for (let k = 1; ; k += 1) {
    const { to, clock, send } = await started()
    const before = everything(to)
    const power = stopping(to)
    power.before(k)
    if (!(await refusal(send()))) break
    stops += 1
    power.wake()
    const [record] = to.db.imports.docs()
    if (!record) continue
    // at once it can be discarded; that it is still being read is all anybody can know for two minutes
    assert.match((await refusal(to.transfer.startMove(ANN))).message, /still being read .*Wait until that is done, or discard it first/, `write ${k}`)
    assert.match((await refusal(to.transfer.confirmMove(ANN, record._id))).message, /still being read\. Wait until that is done, or discard it/, `write ${k}`)
    if (k % 2) {
      assert.equal((await to.transfer.discardMove(ANN, record._id)).state, 'discarded')
      await to.transfer.startMove(ANN)
    } else {
      clock.at += 2 * MINUTE + 1
      assert.match((await refusal(to.transfer.confirmMove(ANN, record._id))).message, /Discard it and upload the file again/, `write ${k}`)
      assert.equal((await upload(to, file)).state, 'pending')
      await to.transfer.discardMove(ANN, to.db.imports.docs().find((row) => row.state === 'pending')._id)
    }
    assert.deepEqual(everything(to), before, `write ${k}`)
  }
  assert.ok(stops > 20, `${stops} writes`)
})

test('an upload discarded while it is still being read stops, and what it wrote after that goes too', async () => {
  const { to } = target(false)
  const before = everything(to)
  const { uploadUrl } = await to.transfer.startMove(ANN)
  const insert = to.db.comments.insertOne
  to.db.comments.insertOne = async (row) => {
    to.db.comments.insertOne = insert
    await to.transfer.discardMove(ANN, to.db.imports.docs()[0]._id)
    return insert(row)
  }
  const said = await refusal(to.transfer.receiveMove(uploadUrl.split('/').pop(), Readable.from([file]), PASSPHRASE))
  assert.deepEqual([said.code, said.message], ['discarded', 'This upload was discarded while it was being read. Nothing of it was kept.'])
  assert.deepEqual(everything(to), before)
  assert.equal(to.db.imports.docs()[0].state, 'discarded')
})

test('one that is discarded or live already says so', async () => {
  const { to } = target(false)
  const { importId } = await upload(to, file)
  await to.transfer.confirmMove(ANN, importId)
  assert.equal((await refusal(to.importer.discard(importId))).message, 'This move is live already.')
  const gone = target(false).to
  const one = await upload(gone, file)
  await gone.transfer.discardMove(ANN, one.importId)
  assert.match((await refusal(gone.transfer.confirmMove(ANN, one.importId))).message, /was discarded\. Upload the file again/)
})
