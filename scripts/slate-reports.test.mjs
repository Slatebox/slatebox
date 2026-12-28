// Reporting a slate (server/slate-reports, server/blocks; docs/slate-reports.md): who may, what hides a slate and what
// never does, what a decision does, what its owner and its teacher learn, and people kept apart. Over in-memory stores.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createStaffReach } from '../web/app/server/roster/staff-reach.mjs'
import { createTrash } from '../web/app/server/trash/core.mjs'
import { createBlocks } from '../web/app/server/blocks/core.mjs'
import { ALERTS_AN_HOUR, createSlateReports } from '../web/app/server/slate-reports/core.mjs'
import { joinedAlert, ownerLine, ownerMail, reportAlertMail } from '../web/app/server/slate-reports/mail.mjs'
import { slateWords, suggestedWords } from '../web/app/server/slate-reports/words.mjs'
import { DEFAULT_SLATE_REPORTS, SLATE_REPORT_REASONS, independentReporters, readSlateReport, resolveSlateReports, slateReportsOn } from '../web/app/imports/api/common/slate-reports/model.mjs'
import { memoryCollection, runOnce } from './sharing-test-stores.mjs'

const DAY = 86400000
const T0 = Date.UTC(2026, 11, 23, 12)
const old = new Date(T0 - 400 * DAY)

function world({ on = true, config = {}, harmful = false } = {}) {
  let now = T0
  let ids = 0
  const team = (orgId) => ({ orgId, teams: [{ orgId, role: 'member' }] })
  const users = memoryCollection([
    { _id: 'owner', createdAt: old, confirmed: true, name: 'Olive Owner', email: 'olive@rival.example', domain: 'rival.example', ...team('t-rival') },
    { _id: 'mate', createdAt: old, confirmed: true, ...team('t-rival') },
    ...['a', 'b', 'c', 'd', 'e'].map((id) => ({ _id: id, createdAt: old, confirmed: true, name: `Reporter ${id}`, email: `${id}@${id}.example`, domain: `${id}.example` })),
    { _id: 'new1', createdAt: new Date(T0 - DAY), confirmed: true }, { _id: 'new2', createdAt: new Date(T0 - DAY), confirmed: true }, { _id: 'new3', createdAt: new Date(T0 - DAY), confirmed: true },
    { _id: 'g1', createdAt: old, isAnonymous: true }, { _id: 'g2', createdAt: old, isAnonymous: true }, { _id: 'g3', createdAt: old, isAnonymous: true },
    { _id: 'coworker1', createdAt: old, confirmed: true, domain: 'one.example', ...team('t-one') }, { _id: 'coworker2', createdAt: old, confirmed: true, ...team('t-one') }, { _id: 'coworker3', createdAt: old, confirmed: true, domain: 'one.example' },
    { _id: 'admin', createdAt: old, confirmed: true }, { _id: 'teacher', createdAt: old, confirmed: true, ...team('t-class') },
    { _id: 'pupil', createdAt: old, student: true, name: 'Pip', ...team('t-class') }, { _id: 'pupil2', createdAt: old, student: true, ...team('t-class') },
  ])
  const slates = memoryCollection([
    { _id: 's1', shareId: 'share1', userId: 'owner', orgId: 't-rival', revision: 4, options: { name: 'Price list', isPublic: true }, nodes: [{ options: { text: 'Hello' } }], comments: ['kept'] },
    { _id: 's2', shareId: 'share2', userId: 'owner', orgId: 't-rival', revision: 1, options: { name: 'Second', isPublic: true } },
    ...[1, 2, 3, 4, 5, 6].map((i) => ({ _id: `o${i}`, shareId: `other${i}`, userId: `maker${i}`, revision: 1, options: { name: `Slate ${i}`, isPublic: true } })),
    { _id: 'k1', shareId: 'klass1', userId: 'pupil', orgId: 't-class', projectId: 'p-class', revision: 1, options: { name: 'My volcano' } },
    { _id: 'course', shareId: 'course1', userId: 'owner', options: { name: 'Course', isPublic: true, learn: { courseId: 'x' } } },
    { _id: 'house', shareId: 'house1', options: { name: 'Example', isPublic: true } },
  ])
  const store = memoryCollection()
  const told = { joined: [], files: [], administrators: [], owner: [], teachers: [], library: [], taken: [], suspended: [], changed: [] }
  const trash = createTrash({
    slates, trash: store, withTransaction: runOnce, projectRoleOf: async () => null, projectExists: async () => true, ownedProjectIds: async () => [],
    onTrashed: async () => {}, onRestored: async () => {}, onPurge: async () => {}, now: () => now,
  })
  const blockRows = memoryCollection()
  const blocks = createBlocks({ blocks: blockRows, users, on: () => on, changed: async (ids_) => told.changed.push(ids_), now: () => now })
  const reports = memoryCollection()
  const cases = memoryCollection()
  const state = memoryCollection()
  const failing = { administrators: false, joined: false, files: null }
  const findSlate = (id) => slates.findOne({ _id: id })
  const service = createSlateReports({
    reports, cases, state, trash, blocks, newId: () => `r${(ids += 1)}`, now: () => now, config: resolveSlateReports(config), on: () => on,
    openSlate: async (principal, { key }) => {
      const slate = await slates.findOne({ shareId: key })
      return slate && !(await blocks.apart(principal.userId, slate.userId)) ? slate : null
    },
    openChecked: async (principal, { key }) => {
      const row = await store.findOne({ shareId: key, checking: { $exists: true } })
      return row ? { row, opens: Boolean(row.slate.options.isPublic) } : null
    },
    findSlate, isAdministrator: async (id) => id === 'admin',
    accountsOf: async (list) => new Map((await users.find({ _id: { $in: list.filter(Boolean) } }).toArray()).map((u) => [u._id, { ...u, orgIds: (u.teams || []).map((t) => t.orgId) }])),
    sameTeam: async (userId, slate) => blocks.together(userId, slate.userId),
    classOf: async (slate) => (slate.projectId === 'p-class' ? { classId: 'c1', name: 'Science 5B', teacherIds: ['teacher'] } : null),
    teaches: async (userId, classId) => userId === 'teacher' && classId === 'c1',
    inClass: async (userId, classId) => ['pupil', 'pupil2', 'teacher'].includes(userId) && classId === 'c1',
    takeReport: async ({ userId, address }) => { told.taken.push([userId, address]) },
    hashes: async (address) => ({ addressHash: `h-${address}`, networkHash: `n-${address.split('.').slice(0, 3).join('.')}` }),
    confirmHarmful: async () => harmful,
    library: { hide: async ({ slateId }) => told.library.push(['hide', slateId]), show: async ({ slateId }) => told.library.push(['show', slateId]) },
    trashSlate: (slate, by) => trash.put(slate, { by }),
    suspend: async (id) => { told.suspended.push(id); await users.updateOne({ _id: id }, { $set: { isDisabled: true, disabledBy: 'moderation' } }); return true },
    reinstate: async (id) => { await users.updateOne({ _id: id }, { $unset: { isDisabled: '', disabledBy: '' } }); return true },
    settleFiles: async (input) => { told.files.push(input.slateId); if (failing.files instanceof Error) throw failing.files; return failing.files },
    tellAdministrators: async (row) => { if (failing.administrators) throw new Error('no mail'); told.administrators.push(row) },
    tellJoined: async (row) => { if (failing.joined) throw new Error('no mail'); told.joined.push(row) }, tellOwner: async (row) => told.owner.push(row), tellTeachers: async (row) => told.teachers.push(row),
    picture: async () => '<svg/>', attached: (slate, aside) => ({ files: [{ href: 'https://files.example/2026/12/28/u_owner_a.png', from: null }], more: 0, closed: aside.length, inside: 0 }), words: slateWords, log: { error() {} },
  })
  const who = (id) => ({ userId: id, kind: id.startsWith('g') ? 'guest' : 'user' })
  let n = 0
  const send = (id, { key = 'share1', reason = 'scam', address = `10.${(n += 1)}.0.1`, ...rest } = {}) => service.report(who(id), { key, reason, ...rest }, { address })
  return { service, users, slates, store, trash, blocks, blockRows, reports, cases, state, failing, told, who, send, later: (days) => { now += days * DAY }, open: async (id = 's1') => Boolean(await findSlate(id)) }
}
const refuses = (code) => (error) => { assert.equal(error.code, code); return true }

test('off: nothing may be reported and nothing is stored', async () => {
  const w = world({ on: false })
  assert.equal((await w.service.may(w.who('a'), { key: 'share1' })).report, false)
  await assert.rejects(w.send('a', { block: true }), refuses('not_available'))
  assert.equal(await w.blocks.block('a', 'owner'), false)
  assert.equal(await w.service.queue({ slateId: 's1', why: 'x', urgent: true }), false)
  assert.deepEqual([w.reports.docs(), w.cases.docs(), w.blockRows.docs()], [[], [], []])
  assert.equal(slateReportsOn({}), false)
  assert.equal(slateReportsOn({ public: { slateReports: { on: true } } }), true)
  assert.throws(() => slateReportsOn({ public: { slateReports: { on: 'true' } } }))
  assert.throws(() => resolveSlateReports({ hideReporters: 0 }))
  assert.throws(() => resolveSlateReports({ hideReporter: 3 }))
})

test('who may report: whoever can open it, a guest too; not its owner, their team, a course or Slatebox’s own slates', async () => {
  const w = world()
  assert.deepEqual(await w.service.may(w.who('g1'), { key: 'share1' }), { report: true, block: true, klass: false })
  assert.equal((await w.service.may(w.who('owner'), { key: 'share1' })).report, false)
  assert.equal((await w.service.may(w.who('mate'), { key: 'share1' })).report, false)
  await assert.rejects(w.send('owner'), refuses('own_slate'))
  await assert.rejects(w.send('mate'), refuses('own_team'))
  await assert.rejects(w.send('a', { key: 'course1' }), refuses('course'))
  await assert.rejects(w.send('a', { key: 'house1' }), refuses('nobodys'))
  await assert.rejects(w.send('a', { key: 'nope' }), refuses('not_found'))
  await assert.rejects(w.send('a', { reason: 'boring' }), refuses('invalid_request'))
  await assert.rejects(w.service.report(null, { key: 'share1', reason: 'scam' }), refuses('unauthorized'))
  assert.equal(SLATE_REPORT_REASONS.length, 7)
  assert.equal(readSlateReport({ reason: 'other', note: 'x'.repeat(501) }).ok, false)
  assert.equal(readSlateReport({ reason: 'other', note: 'a\u202eb\u200bc' }).note, 'a b c')
  assert.equal(readSlateReport({ reason: 'scam', child: true }).child, false, 'only the reason that asks about it')
})

test('one open report a person a slate, one for the guests at an address; a more serious one still arrives', async () => {
  const w = world()
  await w.send('a', { address: '10.0.0.1' })
  await w.send('a', { address: '10.0.0.2' })
  assert.equal(w.reports.docs().length, 1)
  await w.send('g1', { address: '10.0.0.9' })
  await w.send('g2', { address: '10.0.0.9' })
  assert.equal(w.reports.docs().length, 2, 'a second guest at that address gets the same thanks')
  await w.send('a', { reason: 'harmful', address: '10.0.0.1' })
  assert.equal(w.reports.docs().length, 3)
  assert.equal(w.told.administrators.length, 1, 'the administrators hear of the urgent one at once')
})

test('three independent people within a week hide a slate, and nothing of it is lost', async () => {
  const w = world()
  const before = await w.slates.findOne({ _id: 's1' })
  await w.send('a')
  await w.send('b')
  assert.equal(await w.open(), true)
  await w.send('c')
  assert.equal(await w.open(), false)
  const row = await w.trash.checked('s1')
  assert.equal(row.purgeAt, undefined, 'no end date while it waits')
  assert.deepEqual(w.told.library, [['hide', 's1']])
  assert.equal(w.told.owner[0].kind, 'hidden')
  assert.doesNotMatch(JSON.stringify(w.told.owner), /Reporter|scam|"[abc]"/, 'the owner hears neither who nor what')
  // its owner cannot restore it or delete it, and does not find it in their trash
  assert.deepEqual((await w.trash.list(w.who('owner'))).slates ?? await w.trash.list(w.who('owner')), [])
  await assert.rejects(w.trash.restore(w.who('owner'), 'share1'), refuses('slate_checking'))
  await assert.rejects(w.trash.purge(w.who('owner'), 'share1'), refuses('slate_checking'))
  await assert.rejects(w.trash.restore(w.who('a'), 'share1'), refuses('not_found'))
  const back = await w.service.decide(w.who('admin'), { slateId: 's1', action: 'restore' })
  assert.equal(back.restored, true)
  const after = await w.slates.findOne({ _id: 's1' })
  assert.deepEqual([after.shareId, after.options, after.nodes, after.comments, after.userId], [before.shareId, before.options, before.nodes, before.comments, before.userId])
  assert.deepEqual(w.told.library.at(-1), ['show', 's1'])
  assert.equal(w.told.owner.at(-1).kind, 'restored')
})

for (const [what, send] of Object.entries({
  'one network': (w) => ['a', 'b', 'c', 'd'].map((id, i) => [id, { address: `10.9.9.${i}` }]),
  'new accounts': () => ['new1', 'new2', 'new3'].map((id) => [id, {}]),
  guests: () => ['g1', 'g2', 'g3'].map((id) => [id, {}]),
  'one team and its mail domain': () => ['coworker1', 'coworker2', 'coworker3'].map((id) => [id, {}]),
})) {
  test(`three reports from ${what} never hide a slate`, async () => {
    const w = world()
    for (const [id, options] of send(w)) await w.send(id, options)
    assert.equal(await w.open(), true)
    const list = await w.service.list(w.who('admin'), {})
    assert.equal(list.cases.length, 1, 'a person still reads them')
    assert.ok(list.cases[0].reports.length >= 3)
  })
}

test('reports further apart than a week do not add up', async () => {
  const w = world()
  await w.send('a')
  w.later(5)
  await w.send('b')
  w.later(3)
  await w.send('c')
  assert.equal(await w.open(), true)
})

test('a slate a person restored stays open for a month while it is unchanged; changed, it takes three new reports', async () => {
  const w = world()
  for (const id of ['a', 'b', 'c']) await w.send(id)
  await w.service.decide(w.who('admin'), { slateId: 's1', action: 'restore' })
  w.later(1)
  for (const id of ['a', 'b', 'c']) await w.send(id, { reason: 'sexual', child: true })
  assert.equal(await w.open(), true, 'the same version, just looked at')
  assert.equal((await w.service.list(w.who('admin'), {})).cases[0].again, true)
  await w.slates.updateOne({ _id: 's1' }, { $set: { revision: 9 } })
  await w.send('d', { reason: 'scam' })
  assert.equal(await w.open(), false, 'changed since, and enough people since')
})

test('someone whose reports keep being turned down stops counting', async () => {
  const w = world()
  for (let i = 0; i < 3; i += 1) {
    await w.send('a', { key: 'share2' })
    await w.service.decide(w.who('admin'), { slateId: 's2', action: 'restore' })
  }
  for (const id of ['a', 'b', 'c']) await w.send(id)
  assert.equal(await w.open(), true)
  await w.send('d')
  assert.equal(await w.open(), false)
})

test('a child at risk hides at once; from accounts that do not count, one a day, and never past the day’s limit', async () => {
  const w = world()
  await w.send('a', { reason: 'sexual', child: true })
  assert.equal(await w.open(), false)
  const v = world()
  await v.send('g1', { reason: 'sexual', child: true, address: '10.0.0.1' })
  assert.deepEqual(v.told.taken, [['g1', null]], 'not turned away for what others at that address sent')
  assert.equal(await v.open(), false, 'a guest too')
  await v.send('g1', { key: 'share2', reason: 'sexual', child: true, address: '10.0.0.1' })
  await v.send('g2', { key: 'share2', reason: 'sexual', child: true, address: '10.0.0.7' })
  await v.send('g3', { key: 'share2', reason: 'sexual', child: true, address: '99.0.0.7' })
  assert.equal(await v.open('s2'), true, 'one slate a day a person, a network, and an owner')
  assert.deepEqual(v.told.administrators.map((row) => row.slateId), ['s1', 's2'], 'the administrators hear of each slate at once, and once')
  assert.equal(v.reports.docs().length, 4, 'every report is in the queue')
  const strict = world({ config: { childHides: 'established' } })
  await strict.send('g1', { reason: 'sexual', child: true })
  assert.equal(await strict.open(), true)
  assert.equal((await strict.service.list(strict.who('admin'), {})).cases[0].child, true)
})

test('one harmful report hides a public slate only when the check agrees and the account counts', async () => {
  const w = world({ harmful: true })
  await w.send('g1', { reason: 'harmful' })
  assert.equal(await w.open(), true)
  await w.send('a', { reason: 'harmful' })
  assert.equal(await w.open(), false)
  const v = world()
  await v.send('a', { reason: 'harmful' })
  assert.equal(await v.open(), true)
})

test('an automatic check only queues: it hides nothing, however sure', async () => {
  const w = world({ harmful: true })
  assert.equal(await w.service.queue({ slateId: 's1', why: 'Looks harmful', urgent: true }), true)
  assert.equal(await w.open(), true)
  assert.equal((await w.service.list(w.who('admin'), {})).cases[0].automatic, 'Looks harmful')
  assert.equal(await w.service.queue({ slateId: 'k1', why: 'x' }), false, 'public slates only')
})

test('the administrators’ list names no reporter; only administrators read it', async () => {
  const w = world()
  await w.send('a', { note: 'Look at this' })
  await w.send('g1')
  for (const call of ['list', 'open', 'decide', 'waiting']) await assert.rejects(w.service[call](w.who('owner'), { slateId: 's1', action: 'restore' }), refuses('administrator_required'))
  const list = await w.service.list(w.who('admin'), {})
  assert.doesNotMatch(JSON.stringify(list), /Reporter|a@a|addressHash|h-10|"userId"/)
  assert.deepEqual(list.cases[0].reports.map((row) => row.who).sort(), ['A guest', 'An account 13 months old'])
  const seen = await w.service.open(w.who('admin'), { slateId: 's1' })
  assert.equal(seen.svg, '<svg/>')
  assert.deepEqual(seen.attached, { files: [{ href: 'https://files.example/2026/12/28/u_owner_a.png', from: null }], more: 0, closed: 0, inside: 0 }, 'its photos are not in the drawing: each opens by itself')
  assert.match(seen.words, /Hello/)
})

test('Remove: closed for its owner too, told why, and Restore brings it back for 30 days', async () => {
  const w = world()
  await w.send('a')
  await assert.rejects(w.service.decide(w.who('admin'), { slateId: 's1', action: 'remove' }), refuses('invalid_request'))
  await w.service.decide(w.who('admin'), { slateId: 's1', action: 'remove', reason: 'scam', message: 'The link asks for passwords.' })
  assert.equal(await w.open(), false)
  assert.equal((await w.trash.checked('s1')).purgeAt.getTime(), T0 + 30 * DAY)
  assert.deepEqual([w.told.owner.at(-1).kind, w.told.owner.at(-1).reason, w.told.owner.at(-1).message], ['removed', 'scam', 'The link asks for passwords.'])
  await assert.rejects(w.trash.restore(w.who('owner'), 'share1'), refuses('slate_checking'))
  assert.equal((await w.service.list(w.who('admin'), { tab: 'decided' })).cases[0].decision.action, 'remove')
  await w.service.decide(w.who('admin'), { slateId: 's1', action: 'restore' })
  assert.equal(await w.open(), true)
})

test('Remove and suspend: never a student, an administrator or yourself; Restore can turn the account on again', async () => {
  const w = world()
  await w.send('pupil2', { key: 'klass1' })
  await assert.rejects(w.service.decide(w.who('admin'), { slateId: 'k1', action: 'suspend', reason: 'harmful' }), refuses('student'))
  assert.equal(await w.open('k1'), true, 'a refusal changes nothing')
  await w.send('a')
  await w.service.decide(w.who('admin'), { slateId: 's1', action: 'suspend', reason: 'scam' })
  assert.deepEqual(w.told.suspended, ['owner'])
  assert.equal(w.told.owner.at(-1).kind, 'suspended')
  const back = await w.service.decide(w.who('admin'), { slateId: 's1', action: 'restore', reinstate: true })
  assert.equal(back.reinstated, true)
  assert.equal((await w.users.findOne({ _id: 'owner' })).isDisabled, undefined)
})

test('a slate its owner deleted while it waited is still decided on; one deleted for good ends its case', async () => {
  const w = world()
  await w.send('a')
  await w.trash.put({ _id: 's1' }, { by: 'owner' })
  await w.service.decide(w.who('admin'), { slateId: 's1', action: 'remove', reason: 'scam' })
  await assert.rejects(w.trash.restore(w.who('owner'), 'share1'), refuses('slate_checking'))
  const undone = await w.service.decide(w.who('admin'), { slateId: 's1', action: 'restore' })
  assert.deepEqual([undone.restored, undone.trashed, await w.open()], [false, true, false], 'in their trash again, not open to everyone')
  await w.trash.restore(w.who('owner'), 'share1')
  assert.equal(await w.open(), true)
  const v = world()
  await v.send('a')
  await v.trash.put({ _id: 's1' }, { by: 'owner' })
  await v.trash.purge(v.who('owner'), 'share1')
  assert.equal((await v.service.sweep()).ended, 1)
  assert.equal(v.cases.docs()[0].decision.action, 'gone')
})

test('its owner’s account deleted: what is being checked is kept until decided, then goes for good', async () => {
  const w = world()
  for (const id of ['a', 'b', 'c']) await w.send(id)
  assert.equal(await w.trash.keepChecked('owner'), 1)
  const out = await w.service.decide(w.who('admin'), { slateId: 's1', action: 'restore' })
  assert.deepEqual([out.restored, out.gone], [false, true])
  assert.equal(await w.trash.checked('s1'), null)
})

test('a teacher reports a pupil\'s slate too, or an automatic look does: what the pupils reported stays on the teacher\'s list', async () => {
  const w = world()
  const list = async () => (await w.service.forTeacher(w.who('teacher'))).cases
  await w.send('teacher', { key: 'klass1', reason: 'harmful' })
  assert.deepEqual(await list(), [], 'their own report alone asks nothing of them')
  await w.send('pupil2', { key: 'klass1', reason: 'other', note: 'Not nice' })
  assert.equal((await list()).length, 1)
  await w.slates.updateOne({ _id: 'k1' }, { $set: { 'options.isPublic': true } })
  assert.equal(await w.service.queue({ slateId: 'k1', why: 'words' }), true)
  assert.deepEqual((await list()).map((one) => one.reports.some((row) => row.note === 'Not nice')), [true])
  const v = world()
  await v.send('pupil2', { key: 'klass1', reason: 'other', note: 'Not nice' })
  await v.send('teacher', { key: 'klass1', reason: 'harmful' })
  assert.equal((await v.service.forTeacher(v.who('teacher'))).cases.length, 1)
  assert.equal(v.told.teachers.length, 1, 'and the teacher is not told of their own')
})

test('the teacher is told "in your class" only when it was', async () => {
  const w = world()
  await w.slates.updateOne({ _id: 'k1' }, { $set: { 'options.isPublic': true } })
  await w.send('pupil2', { key: 'klass1', reason: 'other' })
  await w.send('a', { key: 'klass1', reason: 'other' })
  assert.deepEqual(w.told.teachers.map((one) => one.fromClass), [true, false])
  const page = readFileSync(new URL('../web/app/server/slate-reports/meteor.js', import.meta.url), 'utf8')
  assert.match(page, /fromClass \? `Somebody in your class \$\{className\} reported a slate` : `Somebody reported a slate in your class \$\{className\}`/)
})

test('who is in a class: its students, its teacher and its co-teachers, by the class list, while they are on it', async () => {
  const row = (_id, userId, externalId, more = {}) => ({ _id, userId, externalId, connectionId: 'school', role: 'student', archivedAt: null, ...more })
  const reach = createStaffReach({
    users: memoryCollection([]),
    classes: memoryCollection([{ _id: 'c1', connectionId: 'school', teacherUserId: 'teacher', studentIds: ['x1', 'x3'], coTeacherIds: ['t2'] }]),
    identities: memoryCollection([
      row('1', 'pupil', 'x1'), row('2', 'elsewhere', 'x2'), row('3', 'left', 'x3', { archivedAt: new Date(T0) }), row('4', 'other-school', 'x1', { connectionId: 'another' }),
      row('5', 'teacher', 't1', { role: 'teacher' }), row('6', 'co', 't2', { role: 'teacher' }), row('7', 'staff', 't3', { role: 'teacher' }),
    ]),
  })
  const inIt = []
  for (const id of ['pupil', 'elsewhere', 'left', 'other-school', 'teacher', 'co', 'staff', 'nobody', null]) if (await reach.inClass(id, 'c1')) inIt.push(id)
  assert.deepEqual(inIt, ['pupil', 'teacher', 'co'])
  assert.equal(await reach.inClass('pupil', 'no-such-class'), false)
  const broken = createStaffReach({ users: memoryCollection([]), identities: memoryCollection([]), classes: { findOne: async () => { throw new Error('no answer') } } })
  assert.equal(await broken.inClass('pupil', 'c1'), false, 'not known is not said')
})

test('a class: the teacher answers, a classmate may report, and nobody is named', async () => {
  const w = world()
  assert.equal((await w.service.may(w.who('pupil2'), { key: 'klass1' })).klass, true)
  await w.send('pupil2', { key: 'klass1', reason: 'other', note: 'Not nice' })
  assert.deepEqual(w.told.teachers[0].teacherIds, ['teacher'])
  const mine = await w.service.forTeacher(w.who('teacher'))
  assert.deepEqual(mine.cases.map((one) => [one.name, one.className, one.author, one.reports[0].note]), [['My volcano', 'Science 5B', 'Pip', 'Not nice']])
  assert.doesNotMatch(JSON.stringify(mine), /pupil2/)
  assert.deepEqual((await w.service.forTeacher(w.who('pupil'))).cases, [])
  await assert.rejects(w.service.teacherDecide(w.who('pupil2'), { slateId: 'k1', action: 'trash' }), refuses('not_found'))
  await w.service.teacherDecide(w.who('teacher'), { slateId: 'k1', action: 'fine' })
  assert.equal(w.cases.docs()[0].status, 'closed')
  await w.send('pupil2', { key: 'klass1', reason: 'harmful' })
  const out = await w.service.teacherDecide(w.who('teacher'), { slateId: 'k1', action: 'trash' })
  assert.equal(out.waits, true, 'an urgent one stays with the administrators too')
  assert.equal(await w.open('k1'), false)
  assert.equal((await w.service.list(w.who('admin'), {})).cases[0].teacher.says, 'trash')
  assert.deepEqual((await w.service.forTeacher(w.who('teacher'))).cases, [])
})

test('a teacher who finds a slate fine does not keep it open when a child is at risk', async () => {
  const w = world()
  await w.send('pupil2', { key: 'klass1', reason: 'other' })
  await w.service.teacherDecide(w.who('teacher'), { slateId: 'k1', action: 'fine' })
  w.later(1)
  await w.send('pupil2', { key: 'klass1', reason: 'sexual', child: true })
  assert.equal(await w.open('k1'), false)
})

test('the page of a checked slate: its owner reads why, a visitor less, removed is as if it never was', async () => {
  const w = world()
  for (const id of ['a', 'b', 'c']) await w.send(id)
  const owner = await w.service.closed(w.who('owner'), { key: 'share1' })
  assert.deepEqual([owner.title, owner.yours, owner.name], ['This slate is being checked.', true, 'Price list'])
  const visitor = await w.service.closed(w.who('a'), { key: 'share1' })
  assert.deepEqual(Object.keys(visitor).sort(), ['state', 'text', 'title', 'yours'])
  assert.equal(await w.service.closed(w.who('a'), { key: 'nope' }), null)
  await w.service.decide(w.who('admin'), { slateId: 's1', action: 'remove', reason: 'scam' })
  assert.equal(await w.service.closed(w.who('a'), { key: 'share1' }), null)
  const gone = await w.service.closed(w.who('owner'), { key: 'share1' })
  assert.equal(gone.title, 'This slate was removed.')
  assert.equal(gone.text, 'A person looked at it and removed it. It was a scam or led to malware.', 'the reason on the page; no email is promised that nobody sent')
})

test('a block works in both directions, says nothing to either, waits in a shared team, and can be undone', async () => {
  const w = world()
  const out = await w.send('a', { block: true })
  assert.deepEqual(out, { reported: true, blocked: true, klass: false })
  assert.equal(await w.blocks.apart('a', 'owner'), true)
  assert.equal(await w.blocks.apart('owner', 'a'), true)
  assert.equal(await w.blocks.apart('b', 'owner'), false)
  await assert.rejects(w.send('a'), refuses('not_found'), 'the same words as a slate that is not there')
  const [row] = await w.blocks.list('a')
  assert.deepEqual(Object.keys(row).sort(), ['at', 'id', 'slate'])
  assert.doesNotMatch(JSON.stringify(row), /owner|Olive/)
  assert.deepEqual(await w.blocks.list('owner'), [], 'the blocked person sees no row')
  assert.equal(await w.blocks.undo('owner', row.id), false)
  await w.users.updateOne({ _id: 'a' }, { $set: { orgId: 't-rival', teams: [{ orgId: 't-rival', role: 'member' }] } })
  assert.equal(await w.blocks.apart('a', 'owner'), false, 'colleagues go on working')
  await w.users.updateOne({ _id: 'a' }, { $unset: { orgId: '', teams: '' } })
  assert.equal(await w.blocks.undo('a', row.id), true)
  assert.equal(await w.blocks.apart('a', 'owner'), false)
})

test('a report outlives its reporter’s account with nothing that says who; reports end 12 months after the decision', async () => {
  const w = world()
  await w.send('a', { block: true })
  await w.service.forget('a')
  assert.deepEqual([w.reports.docs()[0].userId, w.reports.docs()[0].addressHash, w.reports.docs()[0].networkHash], [null, null, null])
  assert.equal(w.blockRows.docs().length, 0)
  await w.service.decide(w.who('admin'), { slateId: 's1', action: 'restore' })
  w.later(360)
  assert.equal((await w.service.sweep()).reports, 0)
  w.later(10)
  const swept = await w.service.sweep()
  assert.deepEqual([swept.reports, swept.cases], [1, 1])
})

test('a slate deleted for good: its case keeps no name or address, and the owner’s id only while there is such an account', async () => {
  const w = world()
  await w.send('a')
  await w.service.decide(w.who('admin'), { slateId: 's1', action: 'remove', reason: 'scam' })
  assert.equal(await w.service.slatesGone(['s1', 'never-reported', null]), 1)
  const [one] = w.cases.docs()
  assert.deepEqual([one.name, one.shareId, one.ownerId, one.decision.action], ['A deleted slate', null, 'owner', 'remove'])
  await w.users.deleteOne({ _id: 'owner' })
  await w.service.slatesGone(['s1'])
  assert.equal(w.cases.docs()[0].ownerId, null)
  assert.equal(await w.service.slatesGone(), 0)
})

test('an account is deleted: a teacher’s id leaves the cases of their classes, and a slate handed over names its new owner', async () => {
  const w = world()
  await w.send('pupil2', { key: 'klass1', reason: 'other' })
  await w.service.teacherDecide(w.who('teacher'), { slateId: 'k1', action: 'fine' })
  await w.service.forget('teacher')
  assert.doesNotMatch(JSON.stringify(w.cases.docs()), /"teacher"[,\]}]/)
  assert.equal(w.cases.docs()[0].decision.action, 'restore')
  await w.send('a')
  await w.slates.updateOne({ _id: 's1' }, { $set: { userId: 'mate' } })
  await w.service.forget('owner')
  const one = w.cases.docs().find((row) => row._id === 's1')
  assert.deepEqual([one.ownerId, one.name], ['mate', 'Price list'])
  assert.doesNotMatch(JSON.stringify(w.reports.docs()), /"owner"/)
})

test('what agents suggested is read with the slate: new and changed words, never what is private, decided or already there', () => {
  const item = (kind, more) => ({ kind, state: 'pending', ...more })
  const note = (text) => ({ options: { text } })
  assert.equal(suggestedWords([
    { message: 'Added two', items: [item('add', { node: note('Click here') }), item('update', { changes: { text: 'Now free' } }), item('link', { association: { label: 'pay' } })] },
    { items: [item('remove', { node: note('Old words') }), item('add', { state: 'discarded', node: note('Nobody wants this') })] },
    { onlyFor: 'ana', items: [item('add', { node: note('A private answer') })] },
  ]), 'Added two\nClick here\nNow free\npay')
  assert.equal(suggestedWords([]), '')
})

test('a guest who saves their work keeps their reports and blocks', async () => {
  const w = world()
  await w.send('g1', { block: true })
  await w.service.move('g1', 'b')
  assert.equal(w.reports.docs()[0].userId, 'b')
  assert.equal(await w.blocks.apart('b', 'owner'), true)
  assert.equal(await w.blocks.apart('g1', 'owner'), false)
})

test('the mails: the owner reads the reason and never a reporter; every text is escaped', () => {
  for (const kind of ['hidden', 'restored', 'removed', 'suspended']) {
    const mail = ownerMail({ kind, name: '<b>Plan</b>', reason: 'scam', message: '<i>hi</i>', canReply: true, url: 'https://x.example/canvas/1' })
    assert.ok(mail.subject && mail.text && mail.html)
    assert.doesNotMatch(mail.html, /<b>Plan|<i>hi/)
    assert.doesNotMatch(mail.text, /reported by|people reported/i)
  }
  assert.match(ownerMail({ kind: 'removed', name: 'Plan', reason: 'scam' }).text, /scam or led to malware/)
  // what is said of its files is what files.mjs does: back with it, for its 30 days
  assert.match(ownerMail({ kind: 'removed', name: 'Plan', reason: 'scam' }).text, /brought back for 30 days, with its pictures and files/)
  assert.match(ownerMail({ kind: 'restored', name: 'Plan', wasRemoved: true }).text, /just as it was, with its sharing, comments, versions, pictures and files/)
  assert.equal(ownerLine({ kind: 'suspended', name: 'x' }), null)
  assert.match(reportAlertMail({ text: 'A slate was reported: "Plan"', adminUrl: 'https://x.example/admin' }).text, /Reported slates/)
})

test('independent reporters: shared account, address, network, team or company domain is one', () => {
  const account = { createdAt: old, confirmed: true, orgIds: [], domain: null }
  const row = (userId, extra = {}) => ({ userId, at: new Date(T0), addressHash: `at-${userId}`, networkHash: null, account, ...extra })
  const count = (rows) => independentReporters(rows, { now: T0, config: DEFAULT_SLATE_REPORTS })
  assert.equal(count([row('a'), row('b'), row('c')]), 3)
  const unknown = { addressHash: null }
  assert.equal(count([row('a', unknown), row('b', unknown), row('c', unknown)]), 1, 'an address nobody can tell is not another network')
  assert.equal(count([row('a', unknown), row('b', unknown), row('c')]), 2)
  assert.equal(count([row('a', { networkHash: 'n' }), row('b', { networkHash: 'n' }), row('c')]), 2)
  assert.equal(count([row('a', { account: { ...account, domain: 'x.example' } }), row('b', { account: { ...account, domain: 'x.example' } })]), 1)
  assert.equal(count([row('a', { account: { ...account, confirmed: false } })]), 0)
  assert.equal(count([row('a', { account: { ...account, isDisabled: true } }), row('b', { account: null })]), 0)
})

const child = { reason: 'sexual', child: true }
const MINUTE = 1 / 1440

test('one account closes at most two slates in 24 hours by saying a child is at risk, and one of the same owner', async () => {
  const w = world()
  await w.send('a', child)
  await w.send('a', { ...child, key: 'share2' })
  assert.deepEqual([await w.open('s1'), await w.open('s2')], [false, true], 'not a second one of the same owner')
  await w.send('a', { ...child, key: 'other1' })
  await w.send('a', { ...child, key: 'other2' })
  assert.deepEqual([await w.open('o1'), await w.open('o2')], [false, true], 'not a third one that day')
  const list = await w.service.list(w.who('admin'), {})
  assert.deepEqual(list.cases.map((one) => [one.slateId, one.hidden]), [['s2', null], ['o2', null], ['s1', 'checking'], ['o1', 'checking']], 'what is still open to people is at the top')
  // somebody else who says so closes it, and a day later the first one may again
  await w.send('b', { ...child, key: 'share2' })
  assert.equal(await w.open('s2'), false)
  w.later(1)
  await w.send('a', { ...child, key: 'other3' })
  assert.equal(await w.open('o3'), false)
})

test('reports that come at the same moment never share a place', async () => {
  const w = world()
  await Promise.all([1, 2, 3, 4, 5].map((i) => w.send('a', { ...child, key: `other${i}` })))
  const open = await Promise.all([1, 2, 3, 4, 5].map((i) => w.open(`o${i}`)))
  assert.equal(open.filter((one) => !one).length, 2)
  const g = world({ config: { childHidesADay: 1 } })
  await Promise.all(['g1', 'g2', 'g3'].map((id, i) => g.send(id, { ...child, key: `other${i + 1}` })))
  assert.equal((await Promise.all([1, 2, 3].map((i) => g.open(`o${i}`)))).filter((one) => !one).length, 1, 'nor the whole server’s last one')
})

test('who closed a slate is kept a day, and not past an account that is deleted', async () => {
  const w = world()
  await w.send('a', child)
  await w.send('b', { ...child, key: 'other1' })
  assert.equal(w.state.docs().find((row) => row._id === 'closes').rows.length, 2)
  await w.service.forget('a')
  assert.doesNotMatch(JSON.stringify(w.state.docs()), /"a"/)
  w.later(1)
  await w.service.sweep()
  assert.deepEqual(w.state.docs().find((row) => row._id === 'closes').rows, [])
})

test('two first reports at once: the slate one of them closed stays the administrators’ to open again', async () => {
  const w = world()
  await Promise.all([w.send('a', child), w.send('b', { reason: 'scam' }), w.send('c', { reason: 'scam' })])
  assert.equal(await w.open(), false)
  assert.equal(w.cases.docs()[0].hidden, 'checking')
  assert.equal((await w.service.decide(w.who('admin'), { slateId: 's1', action: 'restore' })).restored, true)
  assert.equal(await w.open(), true)
})

test('the administrators get one alert a slate, however many report it, until it is decided', async () => {
  const w = world()
  await w.send('a', { reason: 'harmful' })
  await w.send('b', { reason: 'harmful' })
  await w.send('c', { reason: 'harmful' })
  assert.equal(await w.open(), false)
  await w.send('g1', { reason: 'harmful' }).catch(() => {})
  assert.equal(w.told.administrators.length, 1)
  await w.service.decide(w.who('admin'), { slateId: 's1', action: 'restore' })
  await w.send('d', { reason: 'harmful' })
  assert.deepEqual(w.told.administrators.map((row) => row.again), [false, true], 'a new case after a decision is a new alert')
})

test('after three alerts in an hour, one joined message an hour says how many more; no report is lost', async () => {
  const w = world()
  assert.equal(ALERTS_AN_HOUR, 3)
  await Promise.all([1, 2, 3, 4, 5].map((i) => w.send(['a', 'b', 'c', 'd', 'e'][i - 1], { reason: 'harmful', key: `other${i}` })))
  assert.equal(w.told.administrators.length, 3)
  assert.equal(await w.service.flushAlerts(), null, 'one that was sent this minute is not counted twice')
  w.later(5 * MINUTE)
  assert.deepEqual(await w.service.flushAlerts(), { total: 2, closed: 0, child: 0 })
  assert.equal(await w.service.flushAlerts(), null)
  await w.send('a', { ...child, key: 'share1' })
  await w.send('b', { reason: 'harmful', key: 'other6' })
  assert.equal(w.told.administrators.length, 3, 'still the same hour')
  w.later(30 * MINUTE)
  assert.equal(await w.service.flushAlerts(), null, 'one joined message an hour')
  w.later(31 * MINUTE)
  assert.deepEqual(await w.service.flushAlerts(), { total: 2, closed: 1, child: 1 })
  assert.equal(w.told.joined.length, 2)
  assert.equal((await w.service.list(w.who('admin'), {})).total, 7)
  await w.send('c', { reason: 'harmful', key: 'share2' })
  assert.equal(w.told.administrators.length, 4, 'an hour later single alerts go again')
})

test('an alert that could not be sent is in the joined message, and a joined message that could not be sent is tried again', async () => {
  const w = world()
  w.failing.administrators = true
  await w.send('a', { reason: 'harmful' })
  assert.equal(w.reports.docs().length, 1, 'the report never fails for it')
  w.later(5 * MINUTE)
  w.failing.joined = true
  await assert.rejects(w.service.flushAlerts())
  w.failing.joined = false
  assert.deepEqual(await w.service.flushAlerts(), { total: 1, closed: 0, child: 0 })
  // decided before the message: nothing waits any more
  const v = world()
  v.failing.administrators = true
  await v.send('a', { reason: 'harmful' })
  await v.service.decide(v.who('admin'), { slateId: 's1', action: 'restore' })
  v.later(5 * MINUTE)
  assert.equal(await v.service.flushAlerts(), null)
})

test('the joined message in words', () => {
  assert.equal(joinedAlert({ total: 1 }).text, '1 more slate was reported')
  const many = joinedAlert({ total: 12, closed: 4, child: 2 })
  assert.equal(many.text, '12 more slates were reported')
  assert.match(many.details, /^4 are closed until you decide\. In 2, somebody says a child is at risk: look at those first\./)
  assert.match(reportAlertMail({ ...many, adminUrl: 'https://x.example/admin' }, { headline: 'More slates were reported' }).text, /More slates were reported/)
})

test('more reported slates than a page holds: what puts a child at risk is still on it', async () => {
  const w = world()
  const old_ = new Date(T0 - 2 * DAY)
  for (let i = 0; i < 700; i += 1) await w.cases.insertOne({ _id: `x${i}`, name: 'x', status: 'open', hidden: null, urgent: true, firstAt: old_, lastAt: old_ })
  await w.send('a', { ...child, key: 'other1' })
  await w.send('a', { ...child, key: 'other2' })
  await w.send('a', { ...child, key: 'other3' })
  const list = await w.service.list(w.who('admin'), {})
  assert.deepEqual([list.cases.length, list.total], [50, 703])
  assert.deepEqual(list.cases.slice(0, 3).map((one) => one.slateId), ['o3', 'o1', 'o2'])
})

test('Remove closes the files only that slate used, at once; while it is only closed they stay; what failed is tried again', async () => {
  const w = world()
  await w.send('a', child)
  await w.service.sweep()
  assert.deepEqual(w.told.files, [], 'closed is not removed')
  w.failing.files = new Error('the store is down')
  const out = await w.service.decide(w.who('admin'), { slateId: 's1', action: 'remove', reason: 'scam' })
  assert.equal(out.gone, false, 'the decision stands')
  assert.deepEqual(w.told.files, ['s1'])
  await w.service.sweep()
  assert.deepEqual(w.told.files, ['s1', 's1'])
  w.failing.files = T0 + DAY
  await w.service.sweep()
  await w.service.sweep()
  assert.equal(w.told.files.length, 3, 'not before the time it was given')
  w.later(1)
  w.failing.files = null
  await w.service.sweep()
  await w.service.sweep()
  assert.equal(w.told.files.length, 4, 'and not again once nothing is left')
  // restored: its files come back at once, and nothing of it is looked for again
  const v = world()
  await v.send('a')
  v.failing.files = T0
  await v.service.decide(v.who('admin'), { slateId: 's1', action: 'remove', reason: 'scam' })
  await v.service.decide(v.who('admin'), { slateId: 's1', action: 'restore' })
  assert.equal(v.told.owner.at(-1).wasRemoved, true)
  assert.deepEqual(v.told.files, ['s1', 's1'])
  v.failing.files = null
  await v.service.sweep()
  await v.service.sweep()
  assert.equal(v.told.files.length, 3)
  // gone for good with files set aside: they are looked at once more, and the case stays until they are gone
  const u = world()
  await u.send('a')
  await u.service.decide(u.who('admin'), { slateId: 's1', action: 'remove', reason: 'scam' })
  await u.cases.updateOne({ _id: 's1' }, { $set: { aside: [{ from: 'x.png', to: 'held/x.png' }] } })
  await u.service.slatesGone(['s1'])
  u.later(400)
  u.failing.files = new Error('the store is down')
  await u.service.sweep()
  assert.ok(await u.cases.findOne({ _id: 's1' }))
  u.failing.files = null
  await u.service.sweep()
  assert.deepEqual(u.told.files, ['s1', 's1', 's1'])
  await u.cases.updateOne({ _id: 's1' }, { $set: { aside: [] } })
  await u.service.sweep()
  assert.equal(await u.cases.findOne({ _id: 's1' }), null)
})

test('a removed slate’s address says nothing, whoever could open it; a closed one’s says so only to them', async () => {
  const w = world()
  await w.slates.updateOne({ _id: 's2' }, { $set: { 'options.isPublic': false } })
  await w.send('a', child)
  await w.trash.put({ _id: 's2' }, { checking: { state: 'checking' } })
  assert.equal((await w.service.closed(w.who('b'), { key: 'share1' })).state, 'checking')
  assert.equal(await w.service.closed(w.who('b'), { key: 'share2' }), null, 'somebody who could not open it learns nothing')
  assert.equal(await w.service.closed(null, { key: 'share2' }), null)
})
