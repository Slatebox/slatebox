// The team permission "Remove comments" (server/common/comment-removal.js): who may remove another person's comment, over
// the real methods and actions and the in-memory database (meteor-stubs.mjs), and what the activity log keeps of it.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/meteor-remove-comments.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { keepTokens } from './token-rows.mjs'

process.env.SLATEBOX_MULTI_TEAM = '1'
process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
const app = '../web/app/server'
const { registry } = await import(`${app}/actions/mount.js`)
const { ddpMethodsFor } = await import(`${app}/actions/ddp.mjs`)
const { Meteor, db } = meteor
Meteor.methods(ddpMethodsFor(registry, registry.list().filter((action) => action.id.startsWith('comments.')), {
  makeError: (code, reason, details) => new Meteor.Error(code, reason, details),
  loadUser: (userId) => Meteor.users.findOneAsync(userId, { fields: { _id: 1, isAnonymous: 1 } }),
  scopes: ['slates:read', 'slates:write', 'slates:delete'],
}))
await import(`${app}/methods/comments.js`)
const { audit } = await import(`${app}/audit/recorder.mjs`)
const { buildEntry, describeEntry } = await import(`${app}/audit/events.mjs`)
const { default: AuthManager } = await import('../web/app/imports/api/common/AuthManager.js')

const log = []
const team = (orgId, more = {}) => ({ orgId, owner: false, via: 'invite', ...more })
const person = (_id, orgId, teams, more = {}) => ({ _id, orgId, isOrgOwner: false, teams, profile: { firstName: _id }, emails: [{ address: `${_id}@example.com`, verified: true }], ...more })
const claim = (userId, orgId, claimId) => ({ _id: `${userId}-${orgId}-${claimId}`, userId, orgId, claimId })
const REMOVE = 'canRemoveComments'
const may = (userId, slateId = 'plan') => meteor.call('comments.mayRemoveOthers', { userId }, { slateId })
const remove = (userId, commentId = 'bens', shareId = 'planShare') => meteor.call('comments.remove', { userId }, { shareId, commentId })
  .then((out) => out.removed, (error) => { assert.ok(['forbidden', 'not_found'].includes(error.error), String(error.error ?? error)); return false })
const there = async (_id = 'bens') => Boolean(await db.comments.findOne({ _id }))
const comment = (_id, createdByUserId, slateId = 'plan', more = {}) => ({ _id, slateId, nodeId: 'a', text: 'Do not keep these words', createdByUserId, createdByUserName: createdByUserId, timestamp: 1, resolved: false, ...more })

beforeEach(async () => {
  meteor.resetDb()
  AuthManager.setTeamClaimGate(null)
  log.length = 0
  audit.configure((entry) => { log.push(entry); return entry })
  await db.organizations.insertMany([{ _id: 'A', name: 'A' }, { _id: 'B', name: 'B' }])
  await db.users.insertMany([
    person('own', 'A', [team('A', { owner: true })], { isOrgOwner: true }),
    person('ben', 'A', [team('A')]), person('adm', 'A', [team('A')]), person('ed', 'A', [team('A')]), person('mo', 'A', [team('A')]),
    // their current team is another one; they hold it there only; they left; they were turned off in it
    person('two', 'B', [team('B'), team('A')]), person('far', 'B', [team('B')]), person('gone', 'B', [team('B')]), person('off', 'B', [team('B'), team('A', { disabled: true })]),
    person('shut', 'A', [team('A')], { isDisabled: true }),
    person('cot', 'A', [team('A', { role: 'coteacher' })]), person('stu', 'A', [team('A', { role: 'student' })], { classroom: { student: true } }),
  ])
  await db.permissions.insertMany([claim('own', 'A', 'admin'), claim('adm', 'A', 'admin'), claim('far', 'B', 'admin'), claim('far', 'B', REMOVE), ...['mo', 'two', 'gone', 'off', 'shut', 'cot', 'stu'].map((id) => claim(id, 'A', REMOVE))])
  await db.slates.insertMany([
    { _id: 'plan', shareId: 'planShare', userId: 'own', orgId: 'A', nodes: [{ options: { id: 'a', text: 'First' } }], options: { name: 'Plan', isPublic: true } },
    { _id: 'theirs', shareId: 'theirsShare', userId: 'far', orgId: 'B', nodes: [{ options: { id: 'a' } }], options: { name: 'Theirs', isPublic: true } },
    { _id: 'solo', shareId: 'soloShare', userId: 'mo', nodes: [{ options: { id: 'a' } }], options: { name: 'Solo', isPublic: true } },
    { _id: 'shutaway', shareId: 'shutShare', userId: 'ben', orgId: 'A', nodes: [{ options: { id: 'a' } }], options: { name: 'Shut', isPrivate: true } },
  ])
  await db.comments.insertMany([comment('bens', 'ben'), comment('t1', 'far', 'theirs'), comment('s1', 'ben', 'solo'), comment('p1', 'ben', 'shutaway')])
})

test('the drawer is told, and the server agrees: only someone who holds it in the slate\'s team, as a full member, now', async () => {
  for (const [who, yes] of Object.entries({ own: true, adm: true, mo: true, two: true, ed: false, far: false, gone: false, off: false, shut: false, cot: false, stu: false })) {
    assert.equal(await may(who), yes, `${who} is told`)
    assert.equal(await remove(who), yes, who)
    assert.equal(await there(), !yes, who)
    if (yes) await db.comments.insertOne(comment('bens', 'ben'))
  }
  assert.equal(await may(null), false)
  // the author still removes their own
  assert.equal(await remove('ben'), true)
})

test('never on another team\'s slate, on a slate of no team, or on one they cannot open', async () => {
  for (const [who, slateId, shareId, commentId] of [['adm', 'theirs', 'theirsShare', 't1'], ['mo', 'theirs', 'theirsShare', 't1'], ['mo', 'solo', 'soloShare', 's1'], ['mo', 'shutaway', 'shutShare', 'p1']]) {
    assert.equal(await may(who, slateId), false, slateId)
    assert.equal(await remove(who, commentId, shareId), false, slateId)
    assert.ok(await there(commentId), slateId)
  }
  // a comment named on another slate than its own
  assert.equal(await remove('mo', 't1'), false)
  assert.ok(await there('t1'))
})

test('checked at that moment: taken back, left, or held by a class\'s rule', async () => {
  assert.equal(await may('mo'), true)
  await db.permissions.deleteOne({ _id: `mo-A-${REMOVE}` })
  assert.equal(await remove('mo'), false)
  await db.users.updateOne({ _id: 'two' }, { $set: { teams: [team('B')] } })
  assert.equal(await remove('two'), false)
  AuthManager.setTeamClaimGate(async (userId, orgId) => !(userId === 'adm' && orgId === 'A'))
  assert.deepEqual([await may('adm'), await remove('adm')], [false, false])
  assert.ok(await there())
})

test('a token, a connected app or a script of theirs removes only its person\'s own', async () => {
  await db.comments.insertOne(comment('mos', 'mo'))
  const base = { userId: 'mo', tokenId: null, tokenName: null, scopes: ['slates:read', 'slates:write', 'slates:delete'] }
  await keepTokens(db, { ...base, tokenId: 't' })
  const by = (principal, commentId) => registry.run({ ...base, ...principal }, 'comments.remove', { shareId: 'planShare', commentId })
  for (const principal of [{ kind: 'agent', tokenId: 't', tokenName: 'App' }, { kind: 'agent', tokenId: 't', oauth: true }, { kind: 'person', runId: 'r' }, { kind: 'person', via: 'mcp' }, { kind: 'person', tokenId: 't' }])
    await assert.rejects(by(principal, 'bens'), { status: 403 }, JSON.stringify(principal))
  assert.ok(await there())
  assert.equal((await by({ kind: 'agent', tokenId: 't', tokenName: 'App' }, 'mos')).body.removed, true)
  assert.equal((await by({ kind: 'person' }, 'bens')).body.removed, true)
})

test('the activity log keeps who removed whose comment, once, and never its words; nothing for a refusal', async () => {
  const entries = () => log.filter((entry) => entry.action === 'comment.removed')
  await remove('ed')
  assert.deepEqual(entries(), [])
  await remove('mo')
  const [entry, ...more] = entries()
  assert.deepEqual([more.length, entry.actor.userId, entry.slateId, entry.details], [0, 'mo', 'planShare', { mode: 'other', from: 'ben', authorId: 'ben' }])
  assert.doesNotMatch(JSON.stringify(entry), /words/)
  const kept = buildEntry({ scope: 'A', at: 5, action: entry.action, actor: { kind: 'person', userId: 'mo', label: 'Mo' }, via: 'app', target: { type: 'slate', id: 'planShare', name: 'Plan' }, details: entry.details })
  assert.equal(describeEntry(kept), 'removed a comment by ben on Plan')
  // their own: as before
  await db.comments.insertOne(comment('eds', 'ed'))
  await remove('ed', 'eds')
  assert.deepEqual([entries().length, entries()[1].details], [2, undefined])
})
