// What is given to an address goes to an account, or waits as an invitation (confirm-address/given.mjs): projects, courses, what a
// page says meanwhile. Team invitations: team-memberships.test.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fakeCollection, projectWorld } from './project-test-stores.mjs'
import { createLearnAssignments } from '../web/app/server/learn/assignments.mjs'
import { confirmedOn, noneConfirmed, ownToConfirm } from '../web/app/server/confirm-address/given.mjs'
import { rememberLoginReturn, recalledLoginReturn } from '../web/app/imports/api/common/login-return.mjs'
import { confirmToOpen } from '../web/app/imports/api/common/no-access.mjs'

const read = (file) => readFileSync(new URL(`../web/app/${file}`, import.meta.url), 'utf8')
const mail = (address, verified) => ({ address, verified })

test('the addresses of an account', () => {
  const user = { emails: [mail('A@x.invalid', false), mail('b@x.invalid', true)] }
  assert.deepEqual([confirmedOn(user, 'a@x.invalid'), confirmedOn(user, 'B@X.invalid '), confirmedOn(user, ''), confirmedOn(null, 'a@x.invalid')], [false, true, false, false])
  assert.deepEqual([ownToConfirm(user), ownToConfirm({ emails: [mail('b@x.invalid', true)] }), ownToConfirm({}), ownToConfirm(null)], ['a@x.invalid', '', '', ''])
  assert.deepEqual([noneConfirmed(user), noneConfirmed({ emails: [mail('a@x.invalid')] }), noneConfirmed({ emails: [] }), noneConfirmed(null)], [false, true, false, false])
})

async function shared({ confirms = true } = {}) {
  const w = projectWorld({ confirms, users: [
    { _id: 'dan', orgId: 't9', profile: { firstName: 'Dan' }, emails: [mail('dan@example.com', false)] },
    { _id: 'mia', orgId: 't1', teams: [{ orgId: 't1' }], profile: { firstName: 'Mia' }, emails: [mail('mia@example.com', false)] },
    { _id: 'two', orgId: 't9', emails: [mail('two@example.com', true), mail('old@example.com', false)] },
  ] })
  const { projectId } = await w.core.create(w.person('ana'), { name: 'Board papers' })
  const share = (input) => w.core.share(w.person('ana'), projectId, input)
  const role = (userId) => w.access.roleFor({ _id: userId }, projectId)
  const people = async () => (await w.core.getAccess(w.person('ana'), projectId)).grants.map((g) => [g.userId ?? g.email, g.role, g.pending])
  const confirm = async (userId, i = 0) => {
    await w.users.updateOne({ _id: userId }, { $set: { [`emails.${i}.verified`]: true } })
    return w.core.claimInvites(await w.users.findOne({ _id: userId }))
  }
  return { w, projectId, share, role, people, confirm }
}

test('a project shared with an address: who has it at once, and who once confirmed', async () => {
  const { w, share, role, people, confirm } = await shared()
  const asAccount = await share({ email: 'Dan@example.com', role: 'editor' })
  const asNobody = await share({ email: 'nobody@example.com', role: 'editor' })
  assert.equal(await role('dan'), null)
  // both rows read alike
  const row = (view, email) => { const { email: _, granted, ...rest } = view.grants.find((g) => g.email === email); return rest }
  assert.deepEqual(row(asAccount, 'dan@example.com'), row(asNobody, 'nobody@example.com'))
  assert.deepEqual(w.recorded.filter((e) => e.action === 'project.access_changed').map((e) => e.details.mode), ['invite', 'invite'])
  await confirm('dan')
  assert.equal(await role('dan'), 'editor')
  // a confirmed one, and somebody of the project's team
  await share({ email: 'two@example.com', role: 'viewer' })
  await share({ email: 'mia@example.com', role: 'viewer' })
  assert.deepEqual([await role('two'), await role('mia')], ['viewer', 'viewer'])
  assert.deepEqual((await people()).filter(([, , pending]) => pending).map(([who]) => who), ['nobody@example.com'])
  // the owner's own, confirmed or not
  await assert.rejects(share({ email: 'ana@example.com', role: 'viewer' }), /owner already has every right/)
  const own = await w.core.create(w.person('mia'), { name: 'Own' })
  await w.core.share(w.person('mia'), own.projectId, { userId: 'eve', role: 'manager' })
  await assert.rejects(w.core.share(w.person('eve'), own.projectId, { email: 'mia@example.com', role: 'viewer' }), /owner already has every right/)
})

test('the project\'s own team decides, whichever team the sharer has open; a project in no team has none', async () => {
  const { w, share, role, people } = await shared()
  await w.users.insertOne({ _id: 'lee', orgId: 't7', teams: [{ orgId: 't7', owner: true }], emails: [mail('lee@example.com', false)] })
  // ana is in lee's team too, and has it open
  await w.users.updateOne({ _id: 'ana' }, { $set: { orgId: 't7', teams: [{ orgId: 't1' }, { orgId: 't7' }] } })
  await share({ email: 'lee@example.com', role: 'viewer' })
  await share({ email: 'mia@example.com', role: 'viewer' })
  assert.deepEqual([await role('lee'), await role('mia')], [null, 'viewer'])
  assert.deepEqual((await people()).filter(([, , pending]) => pending).map(([who]) => who), ['lee@example.com'])
  await w.users.updateOne({ _id: 'ana' }, { $set: { orgId: null, teams: [] } })
  const alone = await w.core.create(w.person('ana'), { name: 'Alone' })
  await w.users.updateOne({ _id: 'ana' }, { $set: { orgId: 't1', teams: [{ orgId: 't1' }, { orgId: 't7' }] } })
  for (const one of ['lee', 'mia']) {
    await w.core.share(w.person('ana'), alone.projectId, { email: `${one}@example.com`, role: 'viewer' })
    assert.equal(await w.access.roleFor({ _id: one }, alone.projectId), null, one)
  }
})

test('a project shared with a second address of an account', async () => {
  const { share, role, confirm } = await shared()
  await share({ email: 'old@example.com', role: 'viewer' })
  assert.equal(await role('two'), null)
  await confirm('two', 1)
  assert.equal(await role('two'), 'viewer')
})

test('by address: ending and lowering what an account has here; raising it waits', async () => {
  const { share, role, people, confirm } = await shared()
  await share({ userId: 'dan', role: 'editor' })
  await share({ email: 'dan@example.com', role: 'viewer' })
  assert.deepEqual(await people(), [['dan', 'viewer', false]])
  await share({ email: 'dan@example.com', role: 'manager' })
  assert.equal(await role('dan'), 'viewer')
  assert.deepEqual((await people()).sort(), [['dan', 'viewer', false], ['dan@example.com', 'manager', true]])
  await share({ email: 'dan@example.com', role: 'none' })
  assert.deepEqual([await role('dan'), await people()], [null, []], 'the grant and the invitation')
  await share({ email: 'dan@example.com', role: 'viewer' })
  await share({ email: 'dan@example.com', role: 'none' })
  assert.deepEqual(await people(), [])
  assert.equal(await confirm('dan'), 0)
})

test('a server that mails no confirmations shares with the account at once', async () => {
  const { w, projectId, share, role } = await shared({ confirms: false })
  await share({ email: 'dan@example.com', role: 'editor' })
  assert.equal(await role('dan'), 'editor')
  await share({ email: 'late@example.com', role: 'viewer' })
  await w.users.insertOne({ _id: 'late', emails: [mail('late@example.com', false)] })
  assert.equal(await w.core.waitsFor('late', { projectId }), null)
  assert.equal('addressConfirmed' in (await w.core.getAccess(w.person('ana'), projectId)).grants[0], false)
})

test('the people of a project: an address not confirmed is marked, outside the team only', async () => {
  const { w, projectId, share } = await shared()
  for (const userId of ['dan', 'mia', 'two']) await share({ userId, role: 'viewer' })
  const { grants } = await w.core.getAccess(w.person('ana'), projectId)
  assert.deepEqual(grants.map((g) => [g.userId, g.name, g.addressConfirmed]).sort(), [['dan', 'Dan', false], ['mia', 'Mia', undefined], ['two', 'two', undefined]])
})

test('what waits behind a project, a folder or a slate, told to its own account only', async () => {
  const { w, projectId, share, confirm } = await shared()
  const folder = await w.core.create(w.person('ana'), { name: 'Folder', parentId: projectId })
  const { shareId } = await w.core.createSlate(w.person('ana'), folder.projectId, { name: 'Plan' })
  const asked = (userId) => Promise.all([{ projectId }, { projectId: folder.projectId }, { shareId }].map((what) => w.core.waitsFor(userId, what)))
  assert.deepEqual(await asked('dan'), [null, null, null], 'nothing is shared')
  await share({ email: 'dan@example.com', role: 'viewer' })
  assert.deepEqual(await asked('dan'), Array(3).fill({ address: 'dan@example.com' }))
  for (const other of ['mia', 'two', 'eve', 'gus', null, undefined]) assert.deepEqual(await asked(other), [null, null, null], String(other))
  assert.deepEqual([await w.core.waitsFor('dan', { projectId: 'none' }), await w.core.waitsFor('dan', { shareId: 'none' }), await w.core.waitsFor('dan')], [null, null, null])
  await confirm('dan')
  assert.deepEqual(await asked('dan'), [null, null, null])
})

test('a course assigned to an address', async () => {
  const { w, projectId, share, role, confirm } = await shared()
  await w.projects.updateOne({ _id: projectId }, { $set: { course: { title: 'Safety' } } })
  const told = []
  const assignments = createLearnAssignments({ collection: fakeCollection(), projectsCore: w.core, onAssigned: async ({ input }) => { told.push(input.email); return { emailed: true } } })
  const assign = (input) => assignments.assign(w.person('ana'), { projectId, ...input })
  const dan = await assign({ email: 'dan@example.com' })
  assert.deepEqual([dan.assignment.assignee, dan.invited, dan.granted, dan.emailed], [{ email: 'dan@example.com' }, true, true, true])
  assert.equal(await role('dan'), null)
  assert.deepEqual((await assign({ email: 'mia@example.com' })).assignment.assignee, { userId: 'mia' })
  assert.deepEqual((await assign({ email: 'two@example.com' })).assignment.assignee, { userId: 'two' })
  await confirm('dan')
  assert.equal(await assignments.claim(await w.users.findOne({ _id: 'dan' })), 1)
  assert.deepEqual([(await assignments.forPerson('dan')).length, await role('dan')], [1, 'viewer'])
  // in the course already: the assignment is theirs
  await w.users.insertOne({ _id: 'kim', emails: [mail('kim@example.com', false)] })
  await share({ userId: 'kim', role: 'viewer' })
  assert.deepEqual((await assign({ email: 'kim@example.com' })).assignment.assignee, { userId: 'kim' })
  assert.deepEqual(told, ['dan@example.com', 'mia@example.com', 'two@example.com', 'kim@example.com'])
})

test('back to the project or the slate after confirming', () => {
  const kept = new Map(), storage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) }
  const back = (path) => { rememberLoginReturn(storage, path, 1000); return recalledLoginReturn(storage, 2000) }
  for (const path of ['/projects/abc123', '/projects/abc123/def456', '/projects/abc123?tab=course', '/canvas/aaaaaaaaaa']) assert.equal(back(path), path)
  for (const path of ['/projects/abc123?tab=other', '/projects/abc123?p=key', '/projects/abc/../../admin', '/projects//evil.invalid', '/projects/a/b/c']) assert.equal(back(path), '/', path)
  const told = confirmToOpen('dan@example.com')
  assert.deepEqual([told.title, told.action], ['Confirm your address', 'Send the link'])
  assert.match(told.message, /^Confirm dan@example\.com to open this slate\./)
})

test('the pages and the wiring', () => {
  assert.match(read('server/projects/meteor.js'), /confirmsAddresses: \(\) => verificationMailAvailable\(\)/)
  assert.match(read('server/projects/meteor.js'), /return this\.userId \? projectsCore\.waitsFor\(this\.userId, what\) : null/)
  assert.match(read('server/projects/meteor.js'), /name: 'projects\.waitsFor', connectionId: \(\) => true \}, 30, 60000\)/)
  assert.match(read('imports/ui/pages/Project.jsx'), /if \(failed && waits\) \{\s+return <AppPage title="Confirm your address"><VerifyEmailPanel /)
  assert.match(read('imports/ui/pages/Canvas.jsx'), /if \(waits\) Object\.assign\(told, confirmToOpen\(waits\.address\)\)\s+else if \(teamName\)/)
})
