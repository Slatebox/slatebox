// Who reported a slate is in no answer, mail, bell or stored case: every door is asked by eight kinds of people, before and
// after a decision (server/slate-reports; docs/slate-reports.md). Over in-memory stores.
import test from 'node:test'
import assert from 'node:assert/strict'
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


const SECRET = /zzrep|Zelda|zelda/i
test('the reporter in nothing that leaves', async () => {
  const w = world(); const out = []
  const add = async (label, p) => { let v; try { v = await p } catch (e) { v = { error: e.code, message: e.message, details: e.details } } ; out.push([label, JSON.stringify(v ?? null)]) }
  await w.users.insertOne({ _id: 'zzrep1', createdAt: old, confirmed: true, name: 'Zelda One', email: 'zelda@zelda.example', domain: 'zelda.example' })
  await w.users.insertOne({ _id: 'zzrep2', createdAt: old, student: true, name: 'Zelda Two', orgId: 't-class', teams: [{ orgId: 't-class', role: 'member' }] })
  await add('answer to reporter', w.send('zzrep1', { block: true, note: 'x' }))
  for (const id of ['b', 'c']) await w.send(id)
  await add('pupil', w.send('zzrep2', { key: 'klass1', reason: 'sexual', child: true, note: 'bad' }))
  const everyone = ['owner', 'mate', 'teacher', 'pupil', 'pupil2', 'admin', 'b', 'g1']
  const look = async (tag) => { for (const id of everyone) {
    for (const key of ['share1', 'klass1']) { await add(`${tag} may ${id} ${key}`, w.service.may(w.who(id), { key })); await add(`${tag} closed ${id} ${key}`, w.service.closed(w.who(id), { key })) }
    for (const tab of [undefined, 'waiting', 'done', 'decided', 'closed']) await add(`${tag} list ${id} ${tab}`, w.service.list(w.who(id), { tab }))
    for (const slateId of ['s1', 'k1']) await add(`${tag} open ${id}`, w.service.open(w.who(id), { slateId }))
    await add(`${tag} waiting ${id}`, w.service.waiting(w.who(id))); await add(`${tag} teacher ${id}`, w.service.forTeacher(w.who(id))); await add(`${tag} blocked ${id}`, w.blocks.list(id))
  } }
  await look('1')
  await add('decide', w.service.decide(w.who('admin'), { slateId: 's1', action: 'remove', reason: 'scam' }))
  await add('teacher', w.service.teacherDecide(w.who('teacher'), { slateId: 'k1', action: 'trash' }))
  await look('2')
  await add('decide', w.service.decide(w.who('admin'), { slateId: 's1', action: 'restore' }))
  await look('3')
  await add('digest', w.service.digest()); await w.service.flushAlerts(); await w.service.sweep()
  const { taken, changed, ...told } = w.told
  for (const [k, v] of Object.entries(told)) out.push([`told ${k}`, JSON.stringify(v)])
  out.push(['slates', JSON.stringify(w.slates.docs())], ['trash', JSON.stringify(w.store.docs())], ['cases', JSON.stringify(w.cases.docs())])
  const bad = out.filter(([, text]) => SECRET.test(text))
  assert.ok(out.filter(([l, t]) => / list admin| teacher teacher/.test(l) && t.includes('note')).length)
  assert.deepEqual(bad.map(([label]) => label), [])
  assert.ok(out.length > 300, `${out.length} answers were looked at`)
})
