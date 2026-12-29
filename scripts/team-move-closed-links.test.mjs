// A slate whose link has a password or an end date arrives private when its team moves, and the report names it: the password
// and the date never travel, so the link has to be made again. The same for a link that was turned off, because a file can't say
// which it was. Asked at the real doors: the canvas, reading, commenting, editing, the embed and the title.
// Run: node --import ./scripts/one-engine.mjs --test scripts/team-move-closed-links.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Readable } from 'node:stream'
import { meteor } from './meteor-stubs.mjs'
import { ANN, BOB, BOB_THERE, ORG, PASSPHRASE, account, download, downloadSlates, id, oldServer, server, slate, upload } from './team-move-kit.mjs'
import { readArchive } from '../web/app/server/team-export/archive.mjs'
import { toFinish, unfinished } from '../web/app/imports/api/common/import-left-out.mjs'
const { slateOpenStores } = await import('../web/app/server/methods/slates.js')
const { canCommentSlate, canReadSlate, canEditSlate, findSlate } = await import('../web/app/server/common/slate-access.js')
const { createLinkOnlySlate } = await import('../web/app/server/first-load/link-only-slate.mjs')
const { oembed } = await import('../web/app/server/oembed/meteor.js')
const { db } = meteor
const STRANGER = id('z')
const linkOnly = createLinkOnlySlate({ ...slateOpenStores, findSlate: (query, fields) => db.slates.findOne(query, { projection: fields }) })

const opens = (asked) => asked.then(Boolean, () => false)
/** Which doors of this slate are open, to whom. */
async function doors(srv, shareId, people) {
  meteor.resetDb()
  for (const name of ['users', 'slates', 'slateAccess', 'permissions', 'organizations']) for (const row of srv.db[name].docs()) await db[name].insertOne(row)
  const { _id } = srv.db.slates.docs().find((row) => row.shareId === shareId)
  const open = []
  for (const [name, userId] of people) {
    if (await opens(meteor.call('slates.open', userId ? { userId } : {}, { shareId }).then((x) => x?.slateBase))) open.push(name + ' canvas')
    if (await opens(findSlate({ slateId: _id }).then((row) => canReadSlate(userId, row)))) open.push(name + ' reads')
    if (userId && await opens(findSlate({ slateId: _id }).then((row) => canCommentSlate(userId, row)))) open.push(name + ' comments')
    if (userId && await opens(findSlate({ slateId: _id }).then((row) => canEditSlate(userId, row)))) open.push(name + ' edits')
  }
  if (await opens(oembed.resolve({ kind: 'slate', key: shareId, projectKey: null }).then((x) => x.embed))) open.push('embed')
  if (await opens(Promise.resolve(linkOnly(shareId)))) open.push('title')
  return open
}
const GUARDED = 'guarded'
const NAME = 'The guarded'
const link = (role, guard, type = 'unlisted') => ({ _id: GUARDED, slateId: GUARDED, owningUserId: ANN, orgId: ORG, accessKey: 'KEY12345', type, userId: null, slateAccessPermissionId: role, ...(guard && { guard }) })
const bobs = (type, role) => ({ _id: 'bobs', slateId: GUARDED, owningUserId: ANN, orgId: ORG, accessKey: 'KEY22345', type, userId: BOB, slateAccessPermissionId: role })
const password = { role: 'READ', password: true, expiresAt: null, stamp: 'st' }
const ended = { role: 'EDIT', password: false, expiresAt: new Date(Date.now() - 1000), stamp: null }
const later = { role: 'READ', password: false, expiresAt: new Date(Date.now() + 86400000), stamp: null }

function old(options, ...rows) {
  const srv = oldServer()
  // (Bob is an ordinary member, or every slate of the team opens for him as an admin)
  srv.db.permissions.rows.delete('p2')
  srv.put('users', account(STRANGER, 'z@z.test'))
  srv.put('slates', slate(GUARDED, ANN, options))
  srv.put('slateAccess', ...rows)
  return srv
}
const target = () => { const to = server(); to.put('users', account(ANN, 'ann@acme.test'), account(BOB_THERE, 'bob@acme.test'), account(STRANGER, 'z@z.test')); return to }
const arrived = (to) => to.db.slates.docs().find((row) => row.options.name === NAME)
const flags = ({ options }) => [options.isPrivate, options.isUnlisted, options.isPublic]
const outsiders = [['a stranger', STRANGER], ['nobody', null]]

for (const [what, guard] of [['a password', password], ['an end date that has passed', ended], ['an end date still to come', later], ['nothing, it was turned off', null]])
  test(`an unlisted slate whose link has ${what} arrives private and is named in the report`, async () => {
    const from = old({ isUnlisted: true }, link('NONE', guard), bobs('unlisted', 'COMMENT'))
    if (guard && guard !== later) assert.deepEqual((await doors(from, 'share-' + GUARDED, outsiders)).filter((door) => door !== 'title'), [], 'closed where it comes from')
    const to = target()
    const { importId, report } = await upload(to, await download(from))
    assert.equal(report.links.closed, 1)
    assert.deepEqual(unfinished(report), [{ name: NAME, linkClosed: true }])
    const said = toFinish(report).closed
    assert.deepEqual(said.names, [NAME])
    assert.match(`${said.line} ${said.todo}`, /private.*password.*end date.*Share/)
    assert.deepEqual(report.skipped, [])

    await to.transfer.confirmMove(ANN, importId, { invite: true })
    await to.transfer.joinMoved(BOB_THERE, to.sent.asked[0].token)
    assert.deepEqual(flags(arrived(to)), [true, false, false])
    assert.deepEqual(await doors(to, arrived(to).shareId, [...outsiders, ['bob', BOB_THERE], ['ann', ANN]]),
      ['bob canvas', 'bob reads', 'bob comments', 'ann canvas', 'ann reads', 'ann comments', 'ann edits'], 'its owner has it, and whoever was named on it keeps their right')
    // nothing of the link is left that would open it the day it is unlisted again
    assert.deepEqual(to.db.slateAccess.docs().map((row) => [row.type, Boolean(row.userId), row.slateAccessPermissionId]), [['private', true, 'COMMENT']])
  })

test('somebody the owner shut out of such a slate stays shut out, and an older name for them gives way', async () => {
  const from = old({ isUnlisted: true }, link('NONE', password), { ...bobs('private', 'EDIT'), _id: 'before' }, bobs('unlisted', 'NONE'))
  const to = target()
  const { importId } = await upload(to, await download(from))
  await to.transfer.confirmMove(ANN, importId, { invite: true })
  await to.transfer.joinMoved(BOB_THERE, to.sent.asked[0].token)
  assert.deepEqual(await doors(to, arrived(to).shareId, [['bob', BOB_THERE]]), [])
})

test('a link that is open to everyone, a public slate and a private one arrive as they were, and nothing is said', async () => {
  for (const [options, rows, after] of [
    [{ isUnlisted: true }, [link('READ')], [false, true, false]],
    [{ isPublic: true }, [link('EDIT', null, 'public')], [false, false, true]],
    [{ isPrivate: true }, [bobs('private', 'EDIT')], [true, false, false]],
  ]) {
    const to = target()
    const { importId, report } = await upload(to, await download(old(options, ...rows)))
    assert.deepEqual([report.links.closed, toFinish(report)], [undefined, null])
    await to.transfer.confirmMove(ANN, importId)
    assert.deepEqual(flags(arrived(to)), after)
    assert.equal(to.db.slateAccess.docs().length, 1)
  }
})

test('a guarded link left on a slate that is private or public now does not come along', async () => {
  for (const options of [{ isPrivate: true }, { isPublic: true }]) {
    const to = target()
    const { importId, report } = await upload(to, await download(old(options, link('NONE', password))))
    assert.equal(report.links.closed, undefined, 'its visibility did not change, so there is nothing to do')
    await to.transfer.confirmMove(ANN, importId)
    assert.deepEqual(flags(arrived(to)), [Boolean(options.isPrivate), false, Boolean(options.isPublic)])
    assert.deepEqual(to.db.slateAccess.docs(), [])
  }
})

test('a slate sent once more by itself is closed the same way', async () => {
  const from = old({ isUnlisted: true }, link('NONE', password))
  const to = target()
  to.put('organizations', { _id: id('t'), name: 'Mine' })
  await to.db.users.updateOne({ _id: ANN }, { $set: { orgId: id('t'), isOrgOwner: true } })
  to.put('permissions', { _id: 'mine', userId: ANN, orgId: id('t'), claimId: 'admin' })
  const { importId, report } = await upload(to, await downloadSlates(from, [GUARDED]))
  assert.equal(report.links.closed, 1)
  await to.transfer.confirmMove(ANN, importId)
  assert.deepEqual(flags(arrived(to)), [true, false, false])
  assert.deepEqual(await doors(to, arrived(to).shareId, outsiders), [])
})

test('slates sent by themselves arrive with every kind of entry, as in a whole team', async () => {
  const from = old({ isPrivate: true })
  const generals = { none: null, read: ['READ'], edit: ['EDIT'], off: ['NONE'], guarded: ['NONE', password], odd: ['WHAT'] }
  const names = { nobody: [], bobReads: [[BOB, 'READ']], bobEdits: [[BOB, 'EDIT']], bobNone: [[BOB, 'NONE']], bobOdd: [[BOB, 'WHAT']], goneEdits: [['gone', 'EDIT']], goneNone: [['gone', 'NONE']], goneOdd: [['gone', 'WHAT']], two: [[BOB, 'EDIT'], ['gone', 'READ']] }
  const cases = []
  for (const type of ['private', 'unlisted', 'public']) for (const [general, rule] of Object.entries(generals)) for (const [named, people] of Object.entries(names)) for (const as of ['private', type]) {
    if (type === 'private' ? rule || cases.includes(`private-none-${named}-private`) : as === type && !people.length) continue
    const key = [type, general, named, as].join('-')
    const row = (n, more) => ({ _id: key + n, slateId: key, owningUserId: ANN, orgId: ORG, accessKey: key + n, userId: null, ...more })
    from.put('slates', slate(key, ANN, { isPrivate: type === 'private', isUnlisted: type === 'unlisted', isPublic: type === 'public' }))
    if (rule) from.put('slateAccess', row('all', { type, slateAccessPermissionId: rule[0], ...(rule[1] && { guard: rule[1] }) }))
    people.forEach(([userId, role], n) => from.put('slateAccess', row(n, { type: as, userId, slateAccessPermissionId: role })))
    cases.push(key)
  }
  const to = target()
  to.put('organizations', { _id: id('t'), name: 'Mine' })
  await to.db.users.updateOne({ _id: ANN }, { $set: { orgId: id('t'), isOrgOwner: true } })
  to.put('permissions', { _id: 'mine', userId: ANN, orgId: id('t'), claimId: 'admin' })
  const file = await downloadSlates(from, cases)
  let text = ''
  for await (const line of readArchive(Readable.from([file]), { passphrase: PASSPHRASE })) text += JSON.stringify(line)
  assert.equal(text.includes(BOB) || text.includes('bob@acme.test') || text.includes('"gone"'), false, 'the file does not say who')
  const { importId } = await upload(to, file)
  await to.transfer.confirmMove(ANN, importId)
  const unlike = []
  for (const key of cases) {
    const was = await doors(from, 'share-' + key, [...outsiders, ['bob', BOB]])
    const here = to.db.slates.docs().find((row) => row.options.name === 'The ' + key)
    const now = await doors(to, here.shareId, [...outsiders, ['bob', BOB_THERE]])
    // (whom a public slate names opens it there like everyone)
    const could = (door) => was.includes(door) || outsiders.some(([who]) => was.includes(door.replace(/^(a stranger|nobody|bob) /, who + ' ')))
    const other = now.filter((door) => !could(door))
    if (other.length) unlike.push(`${key}: ${other.join(', ')}`)
    if (/-(none|read|edit)-nobody-/.test(key)) assert.deepEqual(now, was, key + ' opens as before')
  }
  assert.deepEqual(unlike, [])
  assert.equal(to.db.slateAccess.docs().some((row) => row.userId && to.db.users.docs().some((user) => user._id === row.userId)), false, 'and gives nobody there a name on them')
})

test('a move an older server had read already is closed when it goes live', async () => {
  const to = target()
  const { importId } = await upload(to, await download(old({ isUnlisted: true }, link('READ'))))
  // as a server from before kept it: the row that gives no role, the slate waiting to be unlisted again
  await to.db.slateAccess.updateMany({}, { $set: { slateAccessPermissionId: 'NONE' } })
  await to.transfer.confirmMove(ANN, importId)
  assert.deepEqual(flags(arrived(to)), [true, false, false])
  assert.equal(to.db.imports.docs()[0].report.links.closed, 1)
  assert.deepEqual(to.db.slateAccess.docs(), [])
})

test('a slate that is live already keeps what its owner did with its link when the move is confirmed again', async () => {
  for (const [what, change] of [
    ['a password on it', { slateAccessPermissionId: 'NONE', guard: password }],
    ['an end date on it', { slateAccessPermissionId: 'NONE', guard: later }],
    ['the link turned off', { slateAccessPermissionId: 'NONE' }],
  ]) {
    const to = target()
    const { importId } = await upload(to, await download(old({ isUnlisted: true }, link('READ'), bobs('unlisted', 'COMMENT'))))
    // it stops at the very last write, when everything is live
    const write = to.db.imports.updateOne
    to.db.imports.updateOne = async (which, how, ...more) => { if (how.$set?.state === 'confirmed') throw new Error('the server stopped'); return write(which, how, ...more) }
    await assert.rejects(to.transfer.confirmMove(ANN, importId), { code: 'move_stopped' })
    to.db.imports.updateOne = write
    assert.deepEqual(flags(arrived(to)), [false, true, false], 'live as it was')
    const row = to.db.slateAccess.docs().find((one) => !one.userId)
    await to.db.slateAccess.updateOne({ _id: row._id }, { $set: change })
    const before = [to.db.slateAccess.docs(), flags(arrived(to)), await doors(to, arrived(to).shareId, [...outsiders, ['bob', BOB_THERE]])]

    assert.equal((await to.transfer.confirmMove(ANN, importId)).state, 'confirmed')
    assert.deepEqual([to.db.slateAccess.docs(), flags(arrived(to)), await doors(to, arrived(to).shareId, [...outsiders, ['bob', BOB_THERE]])], before, what)
    assert.equal(to.db.imports.docs()[0].report.links.closed, undefined, `${what}: nothing was closed, so nothing is said`)
  }
})

test('the file says nothing of the password, and a server that would open such a slate refuses the file', async () => {
  const head = async (bytes) => { const lines = []; for await (const line of readArchive(Readable.from([bytes]), { passphrase: PASSPHRASE })) lines.push(line); return { version: lines[0].version, text: JSON.stringify(lines) } }
  const guarded = await head(await download(old({ isUnlisted: true }, link('NONE', password))))
  assert.equal(guarded.version, 5)
  assert.equal(/"guard"|"stamp"|"password"/.test(guarded.text), false)
  assert.equal((await head(await downloadSlates(old({ isUnlisted: true }, link('NONE', ended)), [GUARDED]))).version, 5)
  assert.equal((await head(await download(old({ isUnlisted: true }, link('NONE'))))).version, 2, 'a link that is only turned off refuses nobody')
})
