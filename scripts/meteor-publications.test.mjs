// What each client may subscribe to (web/app/server/publications.js), run as Meteor runs a publication:
// a stranger's subscription to a private slate's comments, chat, live edits, agent runs or transcripts
// yields nothing (2026-12-11 audit C4/T3). Each guard has a mutation in meteor-mutations.test.mjs that
// must turn a test below red.
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

// sharp's native build is not needed to publish anything; the publications these files add are not the ones under test
meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
for (const key of ['server/presence/publication', 'server/agents/suggestions-publication', 'server/learn/in-flight']) meteor.mock(key, {})
await import('../web/app/server/publications.js')
const { recheckSize } = await import('../web/app/server/link-protection/live-recheck-meteor.js')
const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
const { db } = meteor

const PRIVATE = { _id: 'slate-p', shareId: 'share-p', userId: 'owner', orgId: 'team1', options: { name: 'Private plan', isPrivate: true } }
const OPEN = { _id: 'slate-o', shareId: 'share-o', userId: 'owner', options: { name: 'Public plan', isPublic: true } }

beforeEach(async () => {
  meteor.resetDb()
  await db.users.insertMany([
    { _id: 'owner', orgId: 'team1' },
    { _id: 'reader', orgId: 'team1' },
    { _id: 'commenter', orgId: 'team1' },
    { _id: 'stranger', orgId: 'team2' },
  ])
  await db.slates.insertMany([PRIVATE, OPEN])
  await db.slateAccess.insertMany([
    { _id: 'private_reader', slateId: 'slate-p', type: 'private', userId: 'reader', owningUserId: 'owner', slateAccessPermissionId: 'READ', accessKey: 'k-r' },
    { _id: 'private_commenter', slateId: 'slate-p', type: 'private', userId: 'commenter', owningUserId: 'owner', slateAccessPermissionId: 'COMMENT', accessKey: 'k-c' },
    { _id: 'other_grant', slateId: 'slate-x', type: 'private', userId: 'someone', owningUserId: 'someone-else', slateAccessPermissionId: 'EDIT', accessKey: 'k-x' },
  ])
  await db.comments.insertMany([
    { _id: 'c1', slateId: 'slate-p', nodeId: 'n1', text: 'secret note', timestamp: 1 },
    { _id: 'c2', slateId: 'slate-o', nodeId: 'n1', text: 'open note', timestamp: 2 },
  ])
  await db.messages.insertMany([
    { _id: 'm1', type: 'chat', slateShareId: 'share-p', userId: 'owner', text: 'private chat', timestamp: 1 },
    { _id: 'm2', type: 'system', userId: 'owner', text: 'owner system message', timestamp: 2 },
    { _id: 'm3', type: 'ai', userId: 'owner', text: 'owner agent message', timestamp: 3 },
  ])
  await db.collaboration.insertMany([
    { _id: 'e1', slateId: 'share-p', instanceId: 'tab-a', dated: 10, pkg: { type: 'onNodeMoved' } },
    { _id: 'e2', slateId: 'share-o', instanceId: 'tab-a', dated: 10, pkg: { type: 'onNodeMoved' } },
  ])
  await db.slateOperationRuns.insertMany([
    { _id: 'r1', slateShareId: 'share-p', revision: 1, createdAt: 10, plan: { ops: [] }, userMessage: 'make it about our layoffs' },
    { _id: 'r2', slateShareId: 'share-o', revision: 1, createdAt: 10, plan: { ops: [] }, userMessage: 'open words' },
  ])
  await db.transcripts.insertMany([
    { _id: 't1', slateShareId: 'share-p', text: 'meeting words', timestamp: 1 },
  ])
})

const ids = (result) => result.docs.map((doc) => doc._id).sort()
const sub = (name, userId, ...args) => meteor.subscribe(name, userId ? { userId } : {}, ...args)

test('comments: a stranger and a visitor get none of a private slate\'s; the owner and whom it is shared with do', async () => {
  for (const who of ['stranger', null]) {
    const result = await sub('comments', who, { slateId: 'slate-p' })
    assert.deepEqual(ids(result), [], `${who} read private comments`)
    assert.equal(result.ready, true)
  }
  assert.deepEqual(ids(await sub('comments', 'owner', { slateId: 'slate-p' })), ['c1'])
  assert.deepEqual(ids(await sub('comments', 'reader', { slateId: 'slate-p' })), ['c1'])
  // a public slate's comments are anyone's to read
  assert.deepEqual(ids(await sub('comments', null, { slateId: 'slate-o' })), ['c2'])
})

test('messages: chat is one slate\'s, for whoever may comment on it; system and agent messages are the subscriber\'s own', async () => {
  assert.deepEqual(ids(await sub('messages', 'stranger', { types: ['chat'], slateShareId: 'share-p' })), [])
  assert.deepEqual(ids(await sub('messages', 'owner', { types: ['chat'], slateShareId: 'share-p' })), ['m1'])
  assert.deepEqual(ids(await sub('messages', 'commenter', { types: ['chat'], slateShareId: 'share-p' })), ['m1'])
  assert.deepEqual(ids(await sub('messages', 'reader', { types: ['chat'], slateShareId: 'share-p' })), [], 'a right to view alone brings no chat')
  // without a slate no chat at all
  assert.deepEqual(ids(await sub('messages', 'owner', { types: ['chat'] })), [])
  assert.deepEqual(ids(await sub('messages', 'stranger', { types: ['system', 'ai'] })), [])
  assert.deepEqual(ids(await sub('messages', 'owner', { types: ['system', 'ai'] })), ['m2', 'm3'])
})

test('collaboration: the live edits of only the slates the subscriber may read', async () => {
  assert.deepEqual(ids(await sub('collaboration', 'stranger', ['share-p', 'share-o'], ['tab-b'], 0)), ['e2'])
  assert.deepEqual(ids(await sub('collaboration', null, ['share-p'], ['tab-b'], 0)), [])
  assert.deepEqual(ids(await sub('collaboration', 'owner', ['share-p', 'share-o'], ['tab-b'], 0)), ['e1', 'e2'])
})

test('slateOperationRuns: none for a stranger; a reader is sent the edits, never the words given to the agent', async () => {
  assert.deepEqual(ids(await sub('slateOperationRuns', 'stranger', 'share-p', 0)), [])
  assert.deepEqual(ids(await sub('slateOperationRuns', null, 'share-p', 0)), [])
  const reading = await sub('slateOperationRuns', 'reader', 'share-p', 0)
  assert.deepEqual(ids(reading), ['r1'])
  assert.equal(reading.docs[0].userMessage, undefined)
  const owning = await sub('slateOperationRuns', 'owner', 'share-p', 0)
  assert.equal(owning.docs[0].userMessage, 'make it about our layoffs')
  // on a public slate a visitor gets the edits and still not the words
  const visiting = await sub('slateOperationRuns', null, 'share-o', 0)
  assert.deepEqual(ids(visiting), ['r2'])
  assert.equal(visiting.docs[0].userMessage, undefined)
})

test('transcripts: a private slate\'s meeting transcript is for whoever may comment on it', async () => {
  assert.deepEqual(ids(await sub('transcripts,', 'stranger', { slateShareId: 'share-p' })), [])
  assert.deepEqual(ids(await sub('transcripts,', null, { slateShareId: 'share-p' })), [])
  assert.deepEqual(ids(await sub('transcripts,', 'reader', { slateShareId: 'share-p' })), [])
  for (const who of ['owner', 'commenter']) assert.deepEqual(ids(await sub('transcripts,', who, { slateShareId: 'share-p' })), ['t1'], who)
})

test('slateAccess: a person is sent only the grants they hold or gave', async () => {
  assert.deepEqual(ids(await sub('slateAccess', 'stranger')), [])
  assert.deepEqual(ids(await sub('slateAccess', 'reader')), ['private_reader'])
  assert.deepEqual(ids(await sub('slateAccess', 'owner')), ['private_commenter', 'private_reader'])
  assert.deepEqual(ids(await sub('slateAccess', null)), [])
})

test('slateAccess: the Share window\'s slate, for whoever may manage it: every open row of that slate, no other slate\'s', async () => {
  // a link row a team import or handover left under someone else's id (the window's rows are by slate)
  await db.slateAccess.insertMany([
    { _id: 'p_link', slateId: 'slate-p', type: 'unlisted', userId: null, owningUserId: 'former', slateAccessPermissionId: 'EDIT', accessKey: 'k-l', endedAt: null },
    { _id: 'p_ended', slateId: 'slate-p', type: 'private', userId: 'gone', owningUserId: 'owner', slateAccessPermissionId: 'EDIT', accessKey: 'k-g', endedAt: new Date(1) },
  ])
  assert.deepEqual(ids(await sub('slateAccess', 'owner', { slateId: 'slate-p' })), ['p_link', 'private_commenter', 'private_reader'])
  for (const who of ['reader', 'stranger']) assert.deepEqual(ids(await sub('slateAccess', who, { slateId: 'slate-p' })), who === 'reader' ? ['private_reader'] : [], `${who} manages nothing here`)
  assert.deepEqual(ids(await sub('slateAccess', null, { slateId: 'slate-p' })), [])
  assert.deepEqual(ids(await sub('slateAccess', 'owner', { slateId: 'slate-x' })), ['private_commenter', 'private_reader'], 'a slate it does not own sends nothing more')
  assert.deepEqual(ids(await sub('slateAccess', 'owner', { slateId: { $ne: null } })), ['private_commenter', 'private_reader'], 'an id that is not a string is ignored')
})

// The Share window left open: it follows the slate for as long as its person may manage it, and ends when they may not.
const DRIVE = { _id: 'drive', rootId: 'drive', parentId: null, ownerId: 'lead', orgId: 'team1', name: 'Plans', sharingRevision: 0 }
async function managed() {
  await db.projects.insertMany([DRIVE, { ...DRIVE, _id: 'folder', parentId: 'drive', name: 'Notes' }, { ...DRIVE, _id: 'other', rootId: 'other', name: 'Elsewhere' }])
  await db.projectAccess.insertMany([
    { _id: 'grant', projectId: 'drive', kind: 'user', userId: 'reader', role: 'manager', orgId: null },
    { _id: 'team', projectId: 'drive', kind: 'team', orgId: 'team9', userId: null, role: 'manager' },
    { _id: 'elsewhere', projectId: 'other', kind: 'user', userId: 'reader', role: 'manager', orgId: null },
  ])
  await db.users.insertMany([{ _id: 'mate', orgId: 'team9', teams: [{ orgId: 'team9' }] }, { _id: 'lead', orgId: 'team3' }, { _id: 'admin', orgId: 'team1' }])
  await db.permissions.insertOne({ _id: 'claim', userId: 'admin', orgId: 'team1', claimId: CONSTANTS.claims.admin._id })
  await db.slates.insertOne({ _id: 'slate-d', shareId: 'share-d', userId: 'owner', orgId: 'team1', projectId: 'folder', sharingRevision: 0, options: { isUnlisted: true } })
  await db.slateAccess.insertOne({ _id: 'slate-d', slateId: 'slate-d', type: 'unlisted', userId: null, owningUserId: 'owner', slateAccessPermissionId: 'READ', accessKey: 'k-1' })
}
const LEAVES = {
  'their grant is taken away': ['reader', () => db.projectAccess.deleteOne({ _id: 'grant' })],
  'their role is lowered': ['reader', () => db.projectAccess.updateOne({ _id: 'grant' }, { $set: { role: 'editor' } })],
  'the slate goes to a project they have no role in': ['mate', () => db.slates.updateOne({ _id: 'slate-d' }, { $set: { projectId: 'other' } })],
  'the slate leaves its project': ['reader', () => db.slates.updateOne({ _id: 'slate-d' }, { $set: { projectId: null } })],
  'their team\'s grant ends': ['mate', () => db.projectAccess.deleteOne({ _id: 'team' })],
  'they leave the team it was given to': ['mate', () => db.users.updateOne({ _id: 'mate' }, { $set: { orgId: 'team2', teams: [{ orgId: 'team2' }] } })],
  'the project goes to another owner': ['lead', () => db.projects.updateOne({ _id: 'drive' }, { $set: { ownerId: 'x' } })],
  'they are no longer an admin of its team': ['admin', () => db.permissions.deleteOne({ _id: 'claim' })],
  'the slate goes to another owner': ['owner', () => db.slates.updateOne({ _id: 'slate-d' }, { $set: { userId: 'x' } })],
}
for (const [what, [who, happens]] of Object.entries(LEAVES)) {
  test(`slateAccess: an open Share window ends when ${what}`, async () => {
    await managed()
    const open = await sub('slateAccess', who, { slateId: 'slate-d' })
    assert.ok(ids(open).includes('slate-d'))
    // the owner's change of the link reaches it while they manage it
    await db.slateAccess.updateOne({ _id: 'slate-d' }, { $set: { slateAccessPermissionId: 'COMMENT' } })
    await db.slates.updateOne({ _id: 'slate-d' }, { $inc: { sharingRevision: 1 } })
    await meteor.observed()
    assert.equal(open.stopped(), false)
    assert.equal((await open.now()).find((row) => row._id === 'slate-d').slateAccessPermissionId, 'COMMENT')
    await happens()
    await meteor.observed()
    assert.equal(open.stopped(), true)
    assert.equal(meteor.watches(), 0, 'and nothing of it is still watched')
    // asked again, as the page does: their own rows
    const again = await sub('slateAccess', who, { slateId: 'slate-d' })
    assert.ok(again.docs.every((row) => row.userId === who || row.owningUserId === who))
    again.stop()
  })
}

test('slateAccess: a Share window follows its slate to another project its person manages, and left watches nothing', async () => {
  await managed()
  const open = await sub('slateAccess', 'reader', { slateId: 'slate-d' })
  await db.slates.updateOne({ _id: 'slate-d' }, { $set: { projectId: 'other' } })
  await meteor.observed()
  assert.equal(open.stopped(), false)
  await db.projectAccess.deleteOne({ _id: 'grant' })
  await meteor.observed()
  assert.equal(open.stopped(), false, 'the project it left says nothing about it now')
  await db.projectAccess.deleteOne({ _id: 'elsewhere' })
  await meteor.observed()
  assert.equal(open.stopped(), true, 'the one it is in does')
  await db.projectAccess.insertOne({ _id: 'grant', projectId: 'other', kind: 'user', userId: 'reader', role: 'manager', orgId: null })
  const again = await sub('slateAccess', 'reader', { slateId: 'slate-d' })
  assert.ok(ids(again).includes('slate-d'))
  assert.ok(meteor.watches() > 0)
  again.stop()
  assert.equal(meteor.watches(), 0)
  // someone who manages nothing has nothing watched, and their subscription stays (one that ended would be asked for again and again)
  const stays = await sub('slateAccess', 'stranger', { slateId: 'slate-d' })
  assert.deepEqual([stays.stopped(), meteor.watches()], [false, 0])
})

test('a slate\'s comments, chat, live edits, agent runs and transcripts follow its project while they are open', async () => {
  await managed()
  await db.slates.updateOne({ _id: 'slate-d' }, { $set: { options: { isPrivate: true } } })
  await db.projectAccess.updateOne({ _id: 'grant' }, { $set: { role: 'commenter' } }) // (its chat and transcripts are for whoever may comment)
  const parts = [['comments', { slateId: 'slate-d' }], ['messages', { types: ['chat'], slateShareId: 'share-d' }], ['collaboration', ['share-d'], ['tab-b'], 0], ['slateOperationRuns', 'share-d', 0], ['transcripts,', { slateShareId: 'share-d' }]]
  const open = await Promise.all(parts.map(([name, ...args]) => sub(name, 'reader', ...args)))
  // a change in the project that leaves them in it: they stay
  await db.projects.updateOne({ _id: 'drive' }, { $inc: { sharingRevision: 1 } })
  await meteor.observed()
  assert.deepEqual(open.map((one) => one.stopped()), parts.map(() => false))
  // as projects.share changes a grant (projects/core.mjs)
  await db.projectAccess.deleteOne({ _id: 'grant' })
  await db.projects.updateOne({ _id: 'drive' }, { $inc: { sharingRevision: 1 } })
  await meteor.observed()
  // (one that had been turned away as it opened would have nothing to end)
  assert.deepEqual(parts.map(([name], i) => `${name} ${open[i].stopped()}`), parts.map(([name]) => `${name} true`))
  assert.equal(meteor.watches(), 0)
})

// The five parts of a slate a canvas opens beside its drawing.
const PARTS = [['comments', { slateId: 'slate-d' }], ['messages', { types: ['chat'], slateShareId: 'share-d' }], ['collaboration', ['share-d'], ['tab-b'], 0], ['slateOperationRuns', 'share-d', 0], ['transcripts,', { slateShareId: 'share-d' }]]
const partsOf = (who) => Promise.all(PARTS.map(([name, ...args]) => sub(name, who, ...args)))
const over = (open) => open.map((one) => one.stopped())
async function shared(role = 'commenter') {
  await managed()
  await db.slates.updateOne({ _id: 'slate-d' }, { $set: { options: { isPrivate: true } } })
  await db.projectAccess.updateOne({ _id: 'grant' }, { $set: { role } })
}
// as projects.share gives and takes a grant (projects/core.mjs)
const letIn = async (n) => { await db.projectAccess.insertOne({ _id: `new${n}`, projectId: 'drive', kind: 'user', userId: `new${n}`, role: 'viewer', orgId: null }); await db.projects.updateOne({ _id: 'drive' }, { $inc: { sharingRevision: 1 } }) }
const takeOut = async () => { await db.projectAccess.deleteOne({ _id: 'grant' }); await db.projects.updateOne({ _id: 'drive' }, { $inc: { sharingRevision: 1 } }) }

test('someone who may no longer comment, but still reads the slate: its chat and transcripts end, the rest stays', async () => {
  await shared()
  const open = await partsOf('reader')
  await db.projectAccess.updateOne({ _id: 'grant' }, { $set: { role: 'viewer' } })
  await meteor.observed()
  assert.deepEqual(PARTS.map(([name], i) => [name, open[i].stopped()]), [['comments', false], ['messages', true], ['collaboration', false], ['slateOperationRuns', false], ['transcripts,', true]])
  for (const one of open) one.stop()
  assert.equal(meteor.watches(), 0)
})

test('people let into a project cost those who have its slates open nothing, and whoever is taken out meanwhile is out at once', async () => {
  await shared()
  const open = await partsOf('reader')
  const mates = await partsOf('mate')
  const { watches } = recheckSize()
  assert.equal(recheckSize().seats, 2, 'one for each person, whatever they have open')
  let asked = 0
  const { find } = db.projectAccess
  db.projectAccess.find = (query, ...rest) => { if (query.projectId === 'drive' && rest[0]?.projection) asked += 1; return find.call(db.projectAccess, query, ...rest) }
  try {
    for (let i = 0; i < 20; i += 1) { await letIn(i); await meteor.observed(i === 19 ? 60 : 0) }
    assert.equal(asked, 0, 'nobody was asked again')
    await letIn('last')
    await takeOut()
    await meteor.observed(0)
    assert.deepEqual(over(open), PARTS.map(() => true))
  } finally { db.projectAccess.find = find }
  assert.deepEqual(over(mates), PARTS.map(() => false))
  assert.equal(recheckSize().watches, watches - 1, 'only the watch on the person who left is gone')
  for (const one of mates) one.stop()
  assert.deepEqual([meteor.watches(), recheckSize().seats], [0, 0])
})

test('a slate made private ends what others have open of it at once, also while its sharing changes again and again', async () => {
  await db.slates.updateOne({ _id: 'slate-o' }, { $set: { projectId: null } })
  const open = await sub('comments', 'stranger', { slateId: 'slate-o' })
  assert.deepEqual(ids(open), ['c2'])
  for (let i = 0; i < 2; i += 1) { await db.slates.updateOne({ _id: 'slate-o' }, { $inc: { sharingRevision: 1 } }); await meteor.observed(30) }
  assert.equal(open.stopped(), false)
  await db.slates.updateOne({ _id: 'slate-o' }, { $set: { options: { isPrivate: true } }, $inc: { sharingRevision: 1 } })
  await meteor.observed()
  assert.equal(open.stopped(), true)
})

for (const [what, options] of [['private', { isPrivate: true }], ['neither public nor unlisted', { isPublic: false }]]) {
  // On a busy machine the counter alone has the slate asked about in the end, so with it nothing is said about these fields.
  test(`a slate made ${what} ends what others have open of it by that alone, its sharing's counter as it was`, async () => {
    const open = await sub('comments', 'stranger', { slateId: 'slate-o' })
    assert.deepEqual(ids(open), ['c2'])
    await db.slates.updateOne({ _id: 'slate-o' }, { $set: { options } })
    for (let i = 0; i < 40 && !open.stopped(); i += 1) await meteor.observed() // eslint-disable-line no-await-in-loop
    assert.equal(open.stopped(), true)
  })
}

test('an invitation nobody has taken up yet asks nobody again; taken up, it is asked about for them', async () => {
  await shared()
  await db.projectAccess.insertOne({ _id: 'waiting', projectId: 'drive', kind: 'user', userId: null, email: 'new@example.com', role: 'viewer', orgId: null })
  const open = await partsOf('reader')
  await db.projectAccess.updateOne({ _id: 'waiting' }, { $set: { role: 'editor' } })
  // their right is gone in a way nothing says: only a question that is asked finds it
  await db.projectAccess.docs.delete('grant')
  const [grants] = [...meteor.observing('projectAccess')]
  grants.forget('grant')
  await meteor.observed()
  assert.deepEqual(over(open), PARTS.map(() => false))
  await db.projectAccess.updateOne({ _id: 'waiting' }, { $set: { userId: 'reader', role: 'none', email: null } })
  await meteor.observed()
  assert.deepEqual(over(open), PARTS.map(() => true))
})

test('a grant or a sharing that ends while something is being opened: it is not left open', async () => {
  const ways = {
    grant: takeOut,
    sharing: async () => { await db.slates.updateOne({ _id: 'slate-d' }, { $set: { projectId: null }, $inc: { sharingRevision: 1 } }) },
  }
  for (const [way, ends] of Object.entries(ways)) {
    for (const [name, ...args] of [PARTS[0], ['slateAccess', { slateId: 'slate-d' }]]) {
      let went = 0
      for (let turn = 0; turn < 60; turn += 4) {
        meteor.resetDb()
        await db.users.insertMany([{ _id: 'owner', orgId: 'team1' }, { _id: 'reader', orgId: 'team1' }])
        await shared('manager')
        await db.comments.insertOne({ _id: 'c-d', slateId: 'slate-d', nodeId: 'n1', text: 'words', timestamp: 3 })
        const opening = sub(name, 'reader', ...args)
        for (let i = 0; i < turn; i += 1) await Promise.resolve()
        await ends()
        const one = await opening
        await meteor.observed()
        const left = (await one.now()).some((row) => row.slateId === 'slate-d')
        assert.equal(left, false, `${name}, ${way}, ${turn} turns in`)
        if (one.stopped()) went += 1
        one.stop()
        assert.equal(meteor.watches(), 0)
      }
      assert.ok(went > 0, 'at least once it was let in first')
    }
  }
})

test('slateOperationRuns: an editor made a viewer is sent no more of the words given to the agent, and one made an editor is', async () => {
  await shared('editor')
  await db.slateOperationRuns.insertOne({ _id: 'd1', slateShareId: 'share-d', revision: 1, createdAt: 1, plan: { ops: [] }, userMessage: 'first words' })
  const open = await sub('slateOperationRuns', 'reader', 'share-d', 0)
  const comments = await sub('comments', 'reader', { slateId: 'slate-d' })
  assert.equal(open.docs[0].userMessage, 'first words')
  await db.projectAccess.updateOne({ _id: 'grant' }, { $set: { role: 'viewer' } })
  await meteor.observed()
  assert.deepEqual([open.stopped(), comments.stopped()], [true, false], 'they still read the slate')
  await db.slateOperationRuns.insertOne({ _id: 'd2', slateShareId: 'share-d', revision: 2, createdAt: 2, plan: { ops: [] }, userMessage: 'later words' })
  assert.deepEqual(await open.now(), [])
  // the canvas asks again (SlateOperationListener): the edits, without the words
  const again = await sub('slateOperationRuns', 'reader', 'share-d', 0)
  assert.deepEqual(again.docs.map((run) => [run._id, run.userMessage]), [['d1', undefined], ['d2', undefined]])
  await meteor.observed()
  assert.equal(again.stopped(), false, 'and it stays')
  await db.projectAccess.updateOne({ _id: 'grant' }, { $set: { role: 'editor' } })
  await meteor.observed()
  assert.equal(again.stopped(), true)
  assert.equal((await sub('slateOperationRuns', 'reader', 'share-d', 0)).docs[1].userMessage, 'later words')
})

test('a slate given to someone else: what its last owner had open of it ends', async () => {
  const open = await sub('comments', 'owner', { slateId: 'slate-p' })
  assert.deepEqual(ids(open), ['c1'])
  assert.equal(recheckSize().watches, 1, 'an owner\'s slate is watched for whose it is, and nothing else')
  await db.users.updateOne({ _id: 'owner' }, { $set: { orgId: 'team5' } })
  await db.slates.updateOne({ _id: 'slate-p' }, { $set: { userId: 'reader' } })
  await meteor.observed()
  assert.equal(open.stopped(), true)
  assert.equal(meteor.watches(), 0)
})

test('shareableSlate: only the subscriber\'s own slate', async () => {
  assert.deepEqual(ids(await sub('shareableSlate', 'stranger', 'slate-p')), [])
  assert.deepEqual(ids(await sub('shareableSlate', 'reader', 'slate-p')), [])
  assert.deepEqual(ids(await sub('shareableSlate', 'owner', 'slate-p')), ['slate-p'])
})

// edges A3 (2026-12-13, security): an agent request's rows (its prompts and answers) were sent to any signed-in
// person holding the aid. Now only to their owner, or to whoever may read the slate the rows belong to.
test('aiContent: person B subscribing with A\'s aid gets nothing; the owner and the slate\'s readers get the rows', async () => {
  await db.aiContent.insertMany([
    { _id: 'a1', aid: 'aid-private', userId: 'owner', slateShareId: 'share-p', aiDerived: true, prompt: { role: 'user', content: 'our layoffs plan' } },
    { _id: 'a2', aid: 'aid-private', userId: 'owner', slateShareId: 'share-p', humanDerived: true, prompt: { role: 'user', content: 'more' } },
    { _id: 'a3', aid: 'aid-unsaved', userId: 'owner', prompt: { role: 'user', content: 'no slate yet' } },
    { _id: 'a4', aid: 'aid-open', userId: 'owner', slateShareId: 'share-o', aiDerived: true, prompt: { role: 'user', content: 'open words' } },
  ])
  for (const aid of ['aid-private', 'aid-unsaved']) {
    const refused = await sub('aiContent', 'stranger', aid)
    assert.deepEqual([ids(refused), refused.sent], [[], []], `stranger read ${aid}`)
    assert.deepEqual(ids(await sub('aiContent', 'stranger', aid, true)), [], `stranger read ${aid} (conversation)`)
  }
  assert.deepEqual(ids(await sub('aiContent', null, 'aid-private')), [])
  assert.deepEqual(ids(await sub('aiContent', 'owner', 'aid-private')), ['a1', 'a2'])
  assert.deepEqual(ids(await sub('aiContent', 'owner', 'aid-private', true)), ['a1'])
  assert.deepEqual(ids(await sub('aiContent', 'owner', 'aid-unsaved')), ['a3'])
  // whom the private slate is shared with reads its rows; a row with no slate stays its owner's
  assert.deepEqual(ids(await sub('aiContent', 'reader', 'aid-private')), ['a1', 'a2'])
  assert.deepEqual(ids(await sub('aiContent', 'reader', 'aid-unsaved')), [])
  // a public slate's rows are anyone's who may read it
  assert.deepEqual(ids(await sub('aiContent', 'stranger', 'aid-open')), ['a4'])
  assert.deepEqual(ids(await sub('aiContent', 'stranger', { $ne: null })), [], 'an aid is a string')
})

// ---------- orgUsersForGuest: who is offered after "@" on a shared slate
const TEAM_SLATES = [
  { _id: 'slate-t', shareId: 'share-t', userId: 'olu', orgId: 'team9', options: { name: 'Team plan', isPublic: true } },
  { _id: 'slate-l', shareId: 'share-l', userId: 'olu', orgId: 'team9', options: { name: 'By link', isUnlisted: true } },
  { _id: 'slate-h', shareId: 'share-h', userId: 'olu', orgId: 'team9', options: { name: 'Hidden', isPrivate: true } },
]
const named = (firstName, lastName, more = {}) => ({ profile: { firstName, lastName, about: 'my own words' }, emails: [{ address: `${firstName.toLowerCase()}@school.example` }], ...more })
async function teamOfNine() {
  await db.slates.insertMany(TEAM_SLATES)
  await db.users.insertMany([
    { _id: 'olu', orgId: 'team9', ...named('Olu', 'Owner') },
    { _id: 'wes', orgId: 'team9', ...named('Wes', 'Wrote') },
    { _id: 'quiet', orgId: 'team9', ...named('Quinn', 'Quiet') },
    { _id: 'pia', orgId: 'team9', ...named('Pia', 'Pupilson', { classroom: { student: true, ageBand: 'under13' } }) },
    { _id: 'sam', orgId: 'team9', ...named('Sam', 'Silent', { classroom: { student: true } }) },
    { _id: 'off', orgId: 'team9', ...named('Otto', 'Off', { isDisabled: true }) },
    { _id: 'two', orgId: 'team2', teams: [{ orgId: 'team2' }, { orgId: 'team9' }], ...named('Tia', 'Twoteams') },
    { _id: 'left', orgId: 'team2', teams: [{ orgId: 'team2' }, { orgId: 'team9', disabled: true }], ...named('Lea', 'Left') },
    { _id: 'cot', orgId: 'team9', teams: [{ orgId: 'team9', role: 'coteacher' }], ...named('Cory', 'Coteacher') },
    { _id: 'cot2', orgId: 'team2', teams: [{ orgId: 'team2' }, { orgId: 'team9', role: 'coteacher' }], ...named('Cody', 'Coteacher') },
    { _id: 'out', orgId: 'team2', ...named('Uma', 'Outside') },
    { _id: 'anon', isAnonymous: true },
    { _id: 'nameless', orgId: 'team2', emails: [{ address: 'secret.name@school.example' }] },
  ])
  let at = 0
  for (const slateId of ['slate-t', 'slate-l', 'slate-h']) {
    for (const who of ['wes', 'wes', 'pia', 'off', 'anon', 'nameless', 'slatebox-agent']) await db.comments.insertOne({ _id: `${slateId}-${at += 1}`, slateId, nodeId: 'n', createdByUserId: who, createdByUserName: who, text: 'hi', timestamp: at })
  }
}
const peopleOf = async (userId, slateId) => Object.fromEntries((await sub('orgUsersForGuest', userId, { orgId: 'team9', slateId })).docs.map(({ _id, _collection, ...rest }) => [_id, rest]))

test('orgUsersForGuest: outside the team only the slate\'s owner and who commented on it, by name alone; never the rest of the team', async () => {
  await teamOfNine()
  const olu = { profile: { firstName: 'Olu', lastName: 'Owner' } }
  const wes = { profile: { firstName: 'Wes', lastName: 'Wrote' } }
  const pia = { profile: { firstName: 'Pia', lastName: 'P.' } } // a student: as classmates see them
  for (const slateId of ['slate-t', 'slate-l']) {
    for (const who of [null, 'anon', 'out', 'left']) assert.deepEqual(await peopleOf(who, slateId), { olu, wes, pia }, `${who} on ${slateId}`)
    // a co-teacher of one class, whichever team they have open, sees no list of the teacher's team
    for (const who of ['cot', 'cot2']) assert.deepEqual(await peopleOf(who, slateId), { olu, wes, pia }, `${who} on ${slateId}`)
    // a student in the teacher's team is told no more, and their own row is never narrowed
    assert.deepEqual(await peopleOf('pia', slateId), { olu, wes }, slateId)
    assert.deepEqual(await peopleOf('sam', slateId), { olu, wes, pia }, slateId)
  }
  // a private slate: nothing, as before
  for (const who of [null, 'out', 'two']) assert.deepEqual(await peopleOf(who, 'slate-h'), {}, `${who}`)
})

test('orgUsersForGuest: someone in the slate\'s team, with another team open, still gets the team', async () => {
  await teamOfNine()
  assert.deepEqual(Object.keys(await peopleOf('two', 'slate-t')).sort(), ['cot', 'cot2', 'off', 'olu', 'pia', 'quiet', 'sam', 'two', 'wes'])
})

test('a page left open follows its person: out of the team the list goes at once, back in it returns, and nothing comes after the end', async () => {
  const { publishPeopleByRight } = await import('../web/app/server/common/slate-people.mjs')
  const { publishPeople } = await import('../web/app/server/common/publish-people.mjs')
  const inTeam9 = { _id: 'two', orgId: 'team2', teams: [{ orgId: 'team2' }, { orgId: 'team9' }] }
  const gone = { ...inTeam9, teams: [{ orgId: 'team2' }] }
  const open = async (first) => {
    const page = new Map(), log = [], lists = []
    let tell, stop, readies = 0, watching = true
    const sub = { userId: 'two', added: (_c, id, fields) => { assert.ok(!page.has(id), `${id} sent twice`); page.set(id, fields); log.push(`+${id}`) }, changed: (_c, id, fields) => page.set(id, { ...page.get(id), ...fields }),
      removed: (_c, id) => { assert.ok(page.delete(id), `${id} was not there`); log.push(`-${id}`) }, ready: () => { readies += 1 }, onStop: (fn) => { stop = fn } }
    let hold = null
    await publishPeopleByRight(sub, {
      orgId: 'team9',
      watchViewer: async (changed) => { tell = changed; changed(first); return { stop() { watching = false } } },
      team: (part) => publishPeople(part, { observeChangesAsync: async (callbacks) => { lists.push(callbacks); if (hold) await hold; for (const id of ['olu', 'pia', 'quiet']) callbacks.added(id, named(id, 'Team')); return { stop() { log.push('team off') } } } }),
      others: async (part) => { part.added('users', 'olu', named('Olu', 'Owner')); part.onStop(() => log.push('others off')) },
    })
    return { page, log, lists, tell: (viewer) => tell(viewer), stop: () => stop(), readies: () => readies, watching: () => watching, wait: (promise) => { hold = promise } }
  }
  const tick = () => new Promise((resolve) => { setImmediate(resolve) })
  const seen = (p) => [...p.page.keys()].sort()

  const p = await open(inTeam9)
  assert.deepEqual(seen(p), ['olu', 'pia', 'quiet'])
  p.tell({ ...inTeam9, orgId: 'team9' }) // another team opened: the same right, nothing is sent again
  await tick()
  assert.equal(p.log.length, 3)
  p.log.splice(0)
  p.tell(gone)
  assert.deepEqual(p.log.splice(0).slice(0, 4), ['team off', '-olu', '-pia', '-quiet'], 'gone before anything else is read')
  await tick()
  assert.deepEqual(seen(p), ['olu'])
  // the old list says nothing more
  p.lists[0].added('new', named('New', 'Pupil'))
  p.lists[0].changed('olu', named('Olu', 'Changed'))
  p.lists[0].removed('olu')
  assert.deepEqual([seen(p), p.page.get('olu').profile.lastName], [['olu'], 'Owner'])
  // turned off, or a co-teacher of one class, is no list either; a member again is
  for (const viewer of [{ ...inTeam9, isDisabled: true }, { ...inTeam9, teams: [{ orgId: 'team9', role: 'coteacher' }] }, null]) { p.tell(viewer); await tick(); assert.deepEqual(seen(p), ['olu']) }
  p.tell(inTeam9)
  await tick()
  assert.deepEqual(seen(p), ['olu', 'pia', 'quiet'])
  // out while the team's list is still being read: none of it arrives
  p.tell(gone); await tick()
  let go
  p.wait(new Promise((resolve) => { go = resolve }))
  p.tell(inTeam9); p.tell(gone); go()
  await tick(); await tick()
  assert.deepEqual(seen(p), ['olu'])
  // out and in again meanwhile: the list is read anew, not left out
  p.wait(new Promise((resolve) => { go = resolve }))
  p.tell(inTeam9); p.tell(gone); p.tell(inTeam9); go()
  await tick(); await tick()
  assert.deepEqual(seen(p), ['olu', 'pia', 'quiet'])
  p.tell(gone); await tick()
  assert.equal(p.readies(), 1, 'ready once')
  p.stop()
  assert.equal(p.watching(), false)
  p.log.splice(0)
  p.tell(inTeam9); await tick()
  assert.deepEqual(p.log, [])

  assert.deepEqual(seen(await open(gone)), ['olu'])
  assert.deepEqual(seen(await open(null)), ['olu'])
})

test('orgUsersForGuest left open: out of the team its person keeps only the slate\'s own people, turned off too, and back in it the team returns', async () => {
  for (const slateId of ['slate-t', 'slate-l']) {
    meteor.resetDb()
    await teamOfNine()
    const team = ['cot', 'cot2', 'off', 'olu', 'pia', 'quiet', 'sam', 'two', 'wes']
    // two pages of the same person: each is told
    const pages = [await sub('orgUsersForGuest', 'two', { slateId }), await sub('orgUsersForGuest', 'two', { slateId })]
    const now = async () => (await Promise.all(pages.map((page) => page.now()))).map((rows) => rows.map((row) => row._id).sort())
    assert.deepEqual(await now(), [team, team], slateId)
    const is = async (set) => { await db.users.updateOne({ _id: 'two' }, { $set: set }); await meteor.observed() }
    await is({ teams: [{ orgId: 'team2' }] })
    // who joins the team afterwards is no name of theirs
    await db.users.insertOne({ _id: `dee-${slateId}`, orgId: 'team9', ...named('Dee', 'Later') })
    await meteor.observed()
    assert.deepEqual(await now(), [['olu', 'pia', 'wes'], ['olu', 'pia', 'wes']], slateId)
    await is({ teams: [{ orgId: 'team2' }, { orgId: 'team9' }] })
    assert.deepEqual(await now(), [[...team, `dee-${slateId}`].sort(), [...team, `dee-${slateId}`].sort()], slateId)
    await is({ isDisabled: true })
    assert.deepEqual(await now(), [['olu', 'pia', 'wes'], ['olu', 'pia', 'wes']], slateId)
    assert.deepEqual(pages.map((page) => page.stopped()), [false, false], 'the page keeps what it may have')
    for (const page of pages) page.stop()
    assert.equal(meteor.watches(), 0)
  }
})

test('the people of a slate follow its comments: a new author appears, and one with no comment left goes', async () => {
  const { publishSlatePeople } = await import('../web/app/server/common/slate-people.mjs')
  const people = { olu: named('Olu', 'Owner'), wes: named('Wes', 'Wrote'), uma: named('Uma', 'New') }
  const log = []
  let watch
  let stop
  const tick = () => new Promise((resolve) => { setImmediate(resolve) })
  await publishSlatePeople({ userId: 'me', added: (_c, id) => log.push(`+${id}`), removed: (_c, id) => log.push(`-${id}`), ready: () => log.push('ready'), onStop: (fn) => { stop = fn } }, {
    ownerId: 'olu',
    comments: { observeChangesAsync: async (callbacks) => { watch = callbacks; callbacks.added('c1', { createdByUserId: 'wes' }); callbacks.added('c2', { createdByUserId: 'me' }); return { stop() { log.push('stopped') } } } },
    findUser: async (id) => people[id] ?? null,
  })
  assert.deepEqual(log.splice(0), ['+olu', '+wes', 'ready'])
  watch.added('c3', { createdByUserId: 'uma' })
  watch.added('c4', { createdByUserId: 'wes' })
  watch.removed('c1')
  await tick()
  assert.deepEqual(log.splice(0), ['+uma'])
  watch.removed('c4')
  await tick()
  assert.deepEqual(log.splice(0), ['-wes'])
  stop()
  watch.added('c5', { createdByUserId: 'wes' })
  await tick()
  assert.deepEqual(log, ['stopped'])
})

// ---------- comments: who wrote them, as the reader may see it
const wrote = async () => {
  await teamOfNine()
  await db.comments.deleteMany({})
  await db.users.insertOne({ _id: 'hush', orgId: 'team9', emails: [{ address: 'hush.hush@school.example' }] })
  const row = (id, who, name, text) => ({ _id: id, slateId: 'slate-t', nodeId: 'n', createdByUserId: who, createdByUserName: name, text, timestamp: 1 })
  await db.comments.insertMany([
    row('c-hush', 'hush', 'hush.hush', 'mine'), row('c-wes', 'wes', 'Wes Wrote', 'See @[hush.hush](hush), @[Sam Silent](sam) and @[zed](zed)'),
    row('c-pia', 'pia', 'Pia Pupils...', 'done'), row('c-other', 'nameless', 'secret.nam...', 'hello'), row('c-gone', 'gone', 'old.addres...', 'bye'),
    { ...row('c-agent', 'slatebox-agent', 'Slatebox agent', 'ok'), fromAgent: true },
  ])
}
const readBy = async (userId) => Object.fromEntries((await sub('comments', userId, { slateId: 'slate-t' })).docs.map((doc) => [doc._id, doc]))

test('comments: outside the team a person without a name is "Teammate", in the list and where they are mentioned', async () => {
  await wrote()
  for (const who of [null, 'anon', 'out', 'left', 'sam']) {
    const rows = await readBy(who)
    assert.deepEqual(Object.fromEntries(Object.values(rows).map((r) => [r._id, r.createdByUserName])),
      { 'c-hush': 'Teammate', 'c-wes': 'Wes Wrote', 'c-pia': 'Pia P.', 'c-other': 'Someone', 'c-gone': 'Someone', 'c-agent': 'Slatebox agent' }, `${who}`)
    assert.equal(rows['c-wes'].text, 'See @[Teammate](hush), @[Sam S.](sam) and @[Someone](zed)', `${who}`)
    assert.doesNotMatch(JSON.stringify(rows), /hush\.hush|secret|old\.add|Pupils|Silent/)
  }
  // their own comment is as they wrote it
  assert.equal((await readBy('nameless'))['c-other'].createdByUserName, 'secret.nam...')
  // the team: every row as it is stored
  for (const who of ['olu', 'wes', 'two', 'hush']) {
    const rows = await readBy(who)
    assert.equal(rows['c-hush'].createdByUserName, 'hush.hush', who)
    assert.match(rows['c-wes'].text, /@\[hush\.hush\]\(hush\)/, who)
  }
})

test('comments: a mention names only whom its writer may name or the slate shows; any other id is "Someone", whoever it belongs to', async () => {
  await wrote()
  await db.users.insertMany([
    { _id: 'eve', orgId: 'eves', isOrgOwner: true, ...named('Eve', 'Elsewhere') }, { _id: 'far', orgId: 'elsewhere', ...named('Farah', 'Other') },
    { _id: 'nameless-in', orgId: 'team9', emails: [{ address: 'in.here@school.example' }] },
  ])
  const all = ['quiet', 'far', 'nameless-in', 'nameless', 'made-up', 'olu', 'wes', 'hush'].map((id) => `@[?](${id})`).join(' ')
  const by = (who) => ({ _id: `ask-${who}`, slateId: 'slate-t', nodeId: 'n2', createdByUserId: who, createdByUserName: 'x', text: all, timestamp: 2 })
  // outsiders, a student and a co-teacher of the team, someone who left it or is turned off in it; then two who may name the team
  const strangers = ['eve', 'out', 'anon', 'pia', 'cot', 'left', 'off']
  await db.comments.insertMany([...strangers, 'wes', 'two'].map(by))
  const words = (row) => row.text.match(/@\[[^\]]*\]/g).map((m) => m.slice(2, -1))
  for (const reader of [null, 'gone-by', 'sam']) {
    const rows = await readBy(reader)
    // nameless wrote on the slate, as olu, wes and hush did
    for (const who of strangers) assert.deepEqual(words(rows[`ask-${who}`]), ['Someone', 'Someone', 'Someone', 'Someone', 'Someone', 'Olu Owner', 'Wes Wrote', 'Teammate'], `${who}, read by ${reader}`)
    for (const who of ['wes', 'two']) assert.deepEqual(words(rows[`ask-${who}`]), ['Quinn Quie...', 'Someone', 'Teammate', 'Someone', 'Someone', 'Olu Owner', 'Wes Wrote', 'Teammate'], `${who}, read by ${reader}`)
  }
  // a slate and a team of one's own are no way round: only that team's people have a name there
  await db.slates.insertOne({ _id: 'slate-e', shareId: 'share-e', userId: 'eve', orgId: 'eves', options: { name: 'Bait', isPublic: true } })
  await db.comments.insertOne({ ...by('eve'), _id: 'bait', slateId: 'slate-e' })
  const [bait] = (await sub('comments', null, { slateId: 'slate-e' })).docs
  assert.deepEqual(new Set(words(bait)), new Set(['Someone']))
  // commenting elsewhere shows nobody here; commenting here does, from then on
  const { outsideComments } = await import('../web/app/server/common/outside-names-meteor.js')
  const shown = outsideComments(TEAM_SLATES[0])
  const ask = { ...by('eve'), text: '@[?](far)' }
  await db.comments.insertOne({ ...by('far'), _id: 'far-there', slateId: 'slate-e', text: 'hi' })
  assert.equal((await shown([ask]))[0].text, '@[Someone](far)')
  await db.comments.insertOne({ ...by('far'), _id: 'far-here', text: 'hello' })
  assert.equal((await shown([ask]))[0].text, '@[Farah Othe...](far)')
})

// ---------- agents' suggestions, invited agents and authors, as the reader may see them
test('suggestions: outside the team an agent goes by the name its person gave, and who decided is not told', async () => {
  const { suggestionsReader } = await import('../web/app/server/common/outside-names-meteor.js')
  await wrote()
  await db.users.insertOne({ _id: 'ren', orgId: 'team9', emails: [{ address: 'old.start@school.example' }], ...named('Ren', 'Amed') })
  const doc = (ownerId, label, more) => ({ _id: label, ownerId, label, initial: label[0], origin: 'visiting', invitedBy: null, items: [{ id: 'i', state: 'kept', decidedBy: 'Hush' }], ...more })
  const docs = [
    doc('hush', "Hush's agent \u00b7 Claude"), doc('wes', "Wes W.'s agent"), doc('ren', "Old's agent"), doc('gone', "Goner's agent"), doc('nameless', "Secret's agent"),
    doc('hush', 'Architect \u00b7 runs for Hush', { origin: 'recipe', invitedBy: 'Hush' }), doc('hush', 'Hush helper', { origin: 'invited', invitedBy: 'Hush' }),
    doc('wes', 'Notion', { origin: 'invited', invitedBy: 'Wes' }), doc('olu', 'Slatebox agent', { origin: 'slatebox' }),
  ]
  const before = structuredClone(docs)
  for (const who of [null, 'anon', 'out', 'left', 'sam']) {
    const reader = await suggestionsReader(TEAM_SLATES[0], who)
    const seen = await reader.actions(docs)
    assert.deepEqual(seen.map((d) => [d.label, d.initial, d.invitedBy]), [
      ["Teammate's agent \u00b7 Claude", 'T', null], ["Wes W.'s agent", 'W', null], ["Ren's agent", 'R', null], ["Someone's agent", 'S', null], ["Someone's agent", 'S', null],
      ['Architect \u00b7 runs for Teammate', 'A', 'Teammate'], ['Hush helper', 'H', 'Teammate'], ['Notion', 'N', 'Wes'], ['Slatebox agent', 'S', null],
    ], `${who}`)
    assert.ok(seen.every((d) => d.items.every((item) => item.state === 'kept' && !('decidedBy' in item))), `${who}`)
    assert.deepEqual(reader.controls({ paused: true, pausedBy: 'Hush', modes: { a: 'direct' }, modeBy: { a: 'Hush' } }), { paused: true, pausedBy: null, modes: { a: 'direct' }, modeBy: {} })
  }
  assert.deepEqual(docs, before, 'nothing stored changes')
  // one's own agent as it is; the team reads the rows as they are
  assert.equal((await (await suggestionsReader(TEAM_SLATES[0], 'nameless')).actions([docs[4]]))[0].label, "Secret's agent")
  for (const who of ['olu', 'wes', 'two', 'hush']) assert.equal(await suggestionsReader(TEAM_SLATES[0], who), null, who)
})

// The slate's one link and what it lets people do.
const linkOn = async (slateId, slateAccessPermissionId) => {
  await db.slateAccess.deleteMany({ _id: `link-${slateId}` })
  const { options } = TEAM_SLATES.find((slate) => slate._id === slateId)
  await db.slateAccess.insertOne({ _id: `link-${slateId}`, slateId, type: options.isPublic ? 'public' : 'unlisted', userId: null, owningUserId: 'olu', slateAccessPermissionId, accessKey: `key-${slateId}` })
}

test('a slate\'s talk is for whoever may comment or edit there; a view right never brings it, and losing the right ends it', async () => {
  const { acceptChatLine } = await import('../web/app/server/common/chat-line.js')
  const { keepSlateReadable } = await import('../web/app/server/link-protection/live-recheck-meteor.js')
  const { canReadTalk } = await import('../web/app/server/common/slate-access.js')
  await wrote()
  for (const [slateId, slateShareId] of [['slate-t', 'share-t'], ['slate-l', 'share-l']]) {
    await db.messages.insertOne({ _id: `talk-${slateId}`, type: 'chat', slateShareId, userId: 'wes', author: 'Wes Wrote', text: 'hi', timestamp: 1 })
    await db.transcripts.insertOne({ _id: `said-${slateId}`, slateShareId, text: 'said', timestamp: 1 })
    const all = async (who) => [
      (await sub('messages', who, { types: ['chat'], slateShareId })).docs.length,
      (await sub('transcripts,', who, { slateShareId })).docs.length,
      await acceptChatLine(who, { type: 'chat', slateShareId, userId: who, text: 'hi' }),
      await acceptChatLine(who, { type: 'chat', slateShareId, userId: 'ai', text: 'hi' }),
    ]
    await linkOn(slateId, 'READ')
    for (const who of ['out', 'anon', 'left', 'sam', 'wes']) assert.deepEqual(await all(who), [0, 0, false, false], `${who} on a view link of ${slateId}`)
    // answered with nothing, not ended: a page asks again for a feed that ends
    for (const [name, asked] of [['messages', { types: ['chat'], slateShareId }], ['transcripts,', { slateShareId }]]) {
      const { stopped, ready } = await sub(name, 'out', asked)
      assert.deepEqual({ stopped: stopped(), ready: Boolean(ready) }, { stopped: false, ready: true }, `${name} on a view link of ${slateId}`)
    }
    assert.deepEqual(await all('olu'), [1, 1, true, true], 'the owner')
    for (const right of ['COMMENT', 'EDIT']) {
      await linkOn(slateId, right)
      for (const who of ['out', 'wes', 'olu']) assert.deepEqual(await all(who), [1, 1, true, true], `${who} on a ${right} link of ${slateId}`)
      assert.deepEqual((await all(null)).slice(0, 2), [0, 0], 'no account')
    }
    // left open while the link goes from comment to view: it stops then, though the slate can still be read
    const ended = []
    const leaving = []
    const slate = TEAM_SLATES.find((row) => row._id === slateId)
    const hold = (name, options) => keepSlateReadable({ userId: 'out', stop: () => ended.push(name), onStop: (fn) => leaving.push(fn) }, slate, options)
    // one more that only reads opens once those before it have been asked to the end: what was to end has ended
    const asked = () => hold('read')
    await linkOn(slateId, 'COMMENT')
    await hold('talk', { may: canReadTalk })
    await hold('comments')
    await meteor.observed()
    await asked()
    assert.deepEqual(ended, [], 'while they may comment')
    await linkOn(slateId, 'READ')
    await meteor.observed()
    for (const limit = Date.now() + 5000; !ended.length && Date.now() < limit;) await new Promise((resolve) => setTimeout(resolve, 5))
    await asked()
    assert.deepEqual(ended, ['talk'], 'only the talk ends')
    // the right went after the publication had asked and before anything watched it: asked once more as it opens
    await hold('late', { may: canReadTalk })
    assert.deepEqual(ended, ['talk', 'late'])
    // a change whose notice is lost, on an ordinary slate: the regular pass ends what it may, half a minute later.
    // All of one person's feeds on a slate share one reading to compare with. This link changes without the mark the app
    // puts on the slate (sharingRevision), so that reading has to be of these feeds alone: those before them are left.
    const { regularPass } = await import('../web/app/server/link-protection/regular-pass-meteor.js')
    // over once all that opened before it is read: in the reading under way, or in the one right after it
    const read = async () => { for (let i = 0; i < 2; i += 1) (await regularPass.add({ slate, userId: 'out' }, async () => {}))() }
    for (const leave of leaving.splice(0)) leave()
    ended.length = 0
    await linkOn(slateId, 'COMMENT')
    await hold('talk', { may: canReadTalk })
    await hold('comments')
    await read()
    await linkOn(slateId, 'READ')
    assert.deepEqual(ended, [])
    const real = Date.now
    let again
    try { Date.now = () => real() + 31_000 * (slateId === 'slate-t' ? 1 : 2); again = await regularPass.look() } finally { Date.now = real }
    // the pass is over when everyone it asked has been answered: nothing more to wait for
    assert.ok(again >= 1, 'the pass asks them again')
    assert.deepEqual(ended, ['talk'], 'the one that needs the right to comment, and not those that only read')
    for (const leave of leaving.splice(0)) leave()
  }
})

test('the owner keeps their feed through the trash; a former owner, given the slate away or deleted for good, ends at the next pass', async () => {
  const { keepSlateReadable } = await import('../web/app/server/link-protection/live-recheck-meteor.js')
  const { regularPass } = await import('../web/app/server/link-protection/regular-pass-meteor.js')
  const { Slates } = await import('../web/app/imports/api/common/models.js')
  const kinds = ['give', 'del', 'keep']
  for (const kind of kinds) await db.slates.insertOne({ _id: `tr-${kind}`, shareId: `sh-${kind}`, userId: 'olu', options: { name: kind, isPrivate: true } })
  const find = Slates.find
  // the one-stream observer is faked away; the regular pass drives the recheck here
  Slates.find = function watched(query, options) {
    return options?.fields?.sharingRevision && 'options.isPublic' in options.fields ? { observeChangesAsync: async () => ({ stop() {} }) } : find.call(this, query, options)
  }
  const real = Date.now
  let ahead = 3_600_000 // start well past any clock a sibling test left, so look() is never gated by its own half-minute
  const pass = async () => { ahead += 120_000; Date.now = () => real() + ahead; await regularPass.look(); await new Promise((resolve) => setTimeout(resolve, 360)) }
  const ended = []
  try {
    for (const kind of kinds) await keepSlateReadable({ userId: 'olu', stop: () => ended.push(kind), onStop() {} }, await db.slates.findOne({ _id: `tr-${kind}` }))
    await pass()
    assert.deepEqual(ended.sort(), [], 'the owner keeps every feed while the slate is live')
    // trash all three: the Slates row goes, a slateTrash row keyed by _id holds the owner (trash.put does exactly this)
    for (const kind of kinds) { await db.slates.deleteOne({ _id: `tr-${kind}` }); await db.slateTrash.insertOne({ _id: `tr-${kind}`, userId: 'olu', shareId: `sh-${kind}` }) }
    await pass()
    assert.deepEqual(ended.sort(), [], 'the owner keeps their own page while the slate sits in the trash')
    // now, with no change to any slate print: one is given to someone else in the trash, one is deleted for good, one is restored
    await db.slateTrash.updateOne({ _id: 'tr-give' }, { $set: { userId: 'other' } })
    await db.slateTrash.deleteOne({ _id: 'tr-del' })
    await db.slates.insertOne({ _id: 'tr-keep', shareId: 'sh-keep', userId: 'olu', options: { name: 'keep', isPrivate: true } })
    await db.slateTrash.deleteOne({ _id: 'tr-keep' })
    await pass()
    assert.deepEqual(ended.sort(), ['del', 'give'], 'the former owner ends; delete + restore keeps the owner')
  } finally { Slates.find = find; Date.now = real; regularPass.stop() }
})

test('chat: outside the team a line goes by the name its person has now; their own lines, the agent\'s and the team\'s stay as they are', async () => {
  await wrote()
  await linkOn('slate-t', 'COMMENT')
  const { shareId } = TEAM_SLATES[0]
  const line = (who, author, timestamp) => ({ _id: `chat-${who}`, type: 'chat', slateShareId: shareId, userId: who, author, text: `by ${who}`, timestamp })
  const stored = { hush: 'hush.hush', sam: 'Sam Silent', wes: 'Not Wes', gone: 'old.start', nameless: 'secret.name', ai: 'Slatebox AI', slatebox: 'Slatebox' }
  await db.messages.insertMany(Object.entries(stored).map(([who, author], at) => line(who, author, at)))
  const read = async (who) => Object.fromEntries((await sub('messages', who, { types: ['chat'], slateShareId: shareId })).docs.map((row) => [row.userId, row.author]))
  const outside = { hush: 'Teammate', sam: 'Sam S.', wes: 'Wes Wrote', gone: 'Someone', nameless: 'Someone', ai: 'Slatebox AI', slatebox: 'Slatebox' }
  for (const who of ['anon', 'out', 'left']) assert.deepEqual(await read(who), outside, who)
  assert.deepEqual(await read('sam'), { ...outside, sam: 'Sam Silent' })
  assert.deepEqual(await read('nameless'), { ...outside, nameless: 'secret.name' })
  for (const who of ['olu', 'two']) assert.deepEqual(await read(who), stored, who)
  assert.equal((await db.messages.findOne({ _id: 'chat-hush' })).author, 'hush.hush', 'nothing stored changes')
  // no account to ask: "Someone"; an agent's line is the agent's, whatever name was sent with it
  for (const [_id, userId] of [['chat-none'], ['chat-null', null], ['chat-odd', 7], ['chat-empty', '']]) await db.messages.insertOne({ ...line('x', 'Hush Hush', 20), _id, userId })
  await db.messages.updateOne({ _id: 'chat-ai' }, { $set: { author: 'Hush Hush' } })
  const authors = async (who) => Object.fromEntries((await sub('messages', who, { types: ['chat'], slateShareId: shareId })).docs.map((row) => [row._id, row.author]))
  for (const who of ['anon', 'out', 'sam']) {
    const seen = await authors(who)
    assert.deepEqual(['chat-none', 'chat-null', 'chat-odd', 'chat-empty', 'chat-ai'].map((id) => seen[id]), ['Someone', 'Someone', 'Someone', 'Someone', 'Slatebox AI'], who)
  }
})

test('chat: a line a browser posts is stored under its account\'s name, whatever name it sends', async () => {
  const { acceptChatLine } = await import('../web/app/server/common/chat-line.js')
  await wrote()
  await linkOn('slate-t', 'COMMENT')
  const { shareId } = TEAM_SLATES[0]
  const post = async (who, more = {}) => { const doc = { type: 'chat', slateShareId: shareId, userId: who, author: 'Olu Owner', text: 'hi', ...more }; return [await acceptChatLine(who, doc), doc.author] }
  assert.deepEqual(await post('wes'), [true, 'Wes Wrote'])
  assert.deepEqual(await post('wes', { author: undefined }), [true, 'Wes Wrote'])
  assert.deepEqual(await post('nameless'), [true, 'secret.nam...'])
  assert.deepEqual(await post('anon'), [true, 'Guest'])
  assert.deepEqual(await post('wes', { userId: 'ai' }), [true, 'Slatebox AI'])
  assert.deepEqual((await post('wes', { userId: 'olu' }))[0], false, 'nobody else\'s line')
  assert.deepEqual((await post('wes', { slateShareId: 'no-such-slate' }))[0], false)
  const { readFileSync } = await import('node:fs')
  const read = (path) => readFileSync(new URL(`../web/app/server/${path}`, import.meta.url), 'utf8')
  assert.match(read('permissions.js'), /doc\.type === CONSTANTS\.messageTypes\.chat\) \{\s+return acceptChatLine\(userId, doc\)/)
  assert.match(read('methods/openai.js'), /author: shortName\(user\)/)
})

test('whom a project\'s recipes run for: a name for its team and of oneself, none for anyone else', async () => {
  const { recipeOwnerNames } = await import('../web/app/server/common/outside-names-meteor.js')
  await wrote()
  const project = { _id: 'p', orgId: 'team9', ownerId: 'olu' }
  const told = async (reader, where = project) => { const nameOf = await recipeOwnerNames(where, reader, async (id) => `${id}.address`); return Promise.all(['wes', 'hush', 'sam', 'nameless'].map(nameOf)) }
  for (const reader of ['out', 'anon', 'left']) assert.deepEqual(await told(reader), [null, null, null, null], reader)
  assert.deepEqual(await told('nameless'), [null, null, null, 'nameless.address'], 'their own')
  assert.deepEqual(await told(null), [null, null, null, null], 'no account')
  for (const reader of ['olu', 'two']) assert.deepEqual(await told(reader), ['wes.address', 'hush.address', 'sam.address', 'nameless.address'], reader)
  // a project of no team is its owner's; one that is gone is nobody's
  assert.deepEqual((await told('out', { ownerId: 'out' }))[1], 'hush.address')
  assert.deepEqual((await told('wes', { ownerId: 'out' }))[1], null)
  assert.deepEqual((await told('wes', null))[1], null)
  // the live list of the Recipes tab names them by it
  const recipes = (await import('node:fs')).readFileSync(new URL('../enterprise/server/recipes/meteor.js', import.meta.url), 'utf8')
  const list = recipes.slice(recipes.indexOf("Meteor.publish('recipes.forProject'"), recipes.indexOf('// The live dot beside each project'))
  assert.ok(list.includes('const told = await followRecipeOwners(this, ') && list.includes('const nameOf = (userId) => told(userId, ') && !/\bfirstName\(/.test(list))
  // and the slate's agent panel, by the slate's team
  assert.ok(recipes.includes('names: () => recipeOwnerNames({ orgId: opened.slateBase.orgId, ownerId: opened.slateBase.userId }, principal.userId, firstName)'))
})

test('slateOperationRuns: outside the team an edit is drawn without its line, which may name whose agent it came from', async () => {
  await wrote()
  const plan = { message: "Kept 1 new note from Hush's agent", operations: [{ kind: 'add_nodes', count: 1, text: 'One' }] }
  await db.slateOperationRuns.insertOne({ _id: 'r9', slateShareId: TEAM_SLATES[0].shareId, revision: 1, createdAt: 10, plan })
  for (const who of [null, 'anon', 'out', 'sam']) {
    const [run] = (await sub('slateOperationRuns', who, TEAM_SLATES[0].shareId, 0)).docs
    assert.deepEqual([run._id, run.revision, run.plan], ['r9', 1, { message: 'Saved on the slate.', operations: plan.operations }], `${who}`)
  }
  for (const who of ['olu', 'two']) assert.deepEqual((await sub('slateOperationRuns', who, TEAM_SLATES[0].shareId, 0)).docs[0].plan, plan, who)
  assert.deepEqual((await db.slateOperationRuns.findOne({ _id: 'r9' })).plan, plan)
})

test('who invited an agent and who made a presentation: outside the team only a name they gave themselves', async () => {
  const { firstNamesReader, withShownAuthor } = await import('../web/app/server/common/outside-names-meteor.js')
  await wrote()
  const by = (userId, author) => ({ _id: 'd', userId, author, name: 'Deck' })
  for (const who of [null, 'anon', 'out', 'sam']) {
    const nameOf = await firstNamesReader(TEAM_SLATES[0], who)
    assert.deepEqual(await Promise.all(['wes', 'pia', 'hush', 'gone', 'anon', undefined].map(nameOf)), ['Wes', 'Pia', null, null, null, null], `${who}`)
    const author = async (...row) => (await withShownAuthor(by(...row), TEAM_SLATES[0], who)).author
    assert.deepEqual([await author('wes', 'Wes Wrote'), await author('hush', 'hush.hush'), await author('pia', 'Pia Pupilson'), await author('gone', 'old.start')], ['Wes Wrote', null, 'Pia P.', null], `${who}`)
  }
  for (const who of ['olu', 'two']) {
    assert.equal(await firstNamesReader(TEAM_SLATES[0], who), null)
    assert.equal((await withShownAuthor(by('hush', 'hush.hush'), TEAM_SLATES[0], who)).author, 'hush.hush')
  }
  assert.equal((await withShownAuthor(by('out', 'uma'), TEAM_SLATES[0], 'out')).author, 'uma', 'their own')
  assert.equal(await withShownAuthor(null, TEAM_SLATES[0], null), null)
})

test('the bell: a row its reader may no longer have is not sent, goes at its next change, and comes back with their right', async () => {
  const { publishShownComments } = await import('../web/app/server/common/outside-names.mjs')
  const log = []
  let watch
  let may = false
  await publishShownComments({
    added: (_n, id, fields) => log.push(`+ ${id} ${fields.text}`), changed: (_n, id, fields) => log.push(`~ ${id} ${JSON.stringify(fields)}`),
    removed: (_n, id) => log.push(`- ${id}`), ready: () => log.push('ready'), onStop() {},
  }, {
    name: 'messages', mayShow: async (row) => may || !row.commentId,
    cursor: { fetchAsync: async () => [], observeChangesAsync: async (callbacks) => { watch = callbacks; callbacks.added('m1', { text: 'plain' }); callbacks.added('m2', { commentId: 'c1', text: 'words' }); return { stop() {} } } },
  })
  assert.deepEqual(log.splice(0), ['+ m1 plain', 'ready'])
  await watch.changed('m2', { read: true })
  assert.deepEqual(log.splice(0), [])
  may = true
  await watch.changed('m2', { read: false })
  assert.deepEqual(log.splice(0), ['+ m2 words'])
  may = false
  await watch.changed('m2', { read: true })
  assert.deepEqual(log.splice(0), ['- m2'], 'off the page as soon as the right is gone')
  await watch.removed('m2')
  assert.deepEqual(log, [], 'and not taken off twice')
})

test('comments: what is shown outside the team follows new, changed and removed comments, in order', async () => {
  const { createOutsideComments, publishShownComments } = await import('../web/app/server/common/outside-names.mjs')
  const log = []
  let watch
  let stop
  const shown = createOutsideComments({ slate: { orgId: 'team9' }, wroteHere: async () => [], findUsers: async (ids) => { log.push(`? ${ids}`); return ids.map((_id) => ({ _id, orgId: 'team9' })) } })
  await publishShownComments({
    added: (name, id, fields) => log.push(`+ ${name} ${id} ${fields.createdByUserName}: ${fields.text}`), changed: (_n, id, fields) => log.push(`~ ${id} ${JSON.stringify(fields)}`),
    removed: (_n, id) => log.push(`- ${id}`), ready: () => log.push('ready'), onStop: (fn) => { stop = fn },
  }, {
    name: 'comments', shown,
    cursor: { fetchAsync: async () => [{ _id: 'c1', createdByUserId: 'a', createdByUserName: 'a.b', text: 'one' }],
      observeChangesAsync: async (callbacks) => { watch = callbacks; callbacks.added('c1', { createdByUserId: 'a', createdByUserName: 'a.b', text: 'one' }); return { stop: () => log.push('stopped') } } },
  })
  assert.deepEqual(log.splice(0), ['? a', '+ comments c1 Teammate: one', 'ready'])
  watch.added('c2', { createdByUserId: 'b', createdByUserName: 'b.c', text: 'two' })
  watch.changed('c1', { text: 'now @[b.c](b)', resolved: true })
  await watch.removed('c2')
  assert.deepEqual(log.splice(0), ['? b', '+ comments c2 Teammate: two', '~ c1 {"text":"now @[Teammate](b)","resolved":true}', '- c2'])
  stop()
  await watch.added('c3', { createdByUserId: 'a', text: 'late' })
  assert.deepEqual(log, ['stopped'])
})

test('aiContent: other people\'s rows leave the page of someone who may no longer read their slate; their own rows stay', async () => {
  await db.aiContent.insertMany([
    { _id: 'a1', aid: 'aid', userId: 'owner', slateShareId: 'share-p', aiDerived: true },
    { _id: 'a2', aid: 'aid', userId: 'reader', slateShareId: 'share-p', aiDerived: true },
    { _id: 'a3', aid: 'aid', userId: 'owner', slateShareId: 'share-o', aiDerived: true },
  ])
  const open = await sub('aiContent', 'reader', 'aid')
  const now = async () => (await open.now()).map((row) => row._id).sort()
  assert.deepEqual(ids(open), ['a1', 'a2', 'a3'])
  // what comes while they may read it is sent
  await db.aiContent.insertOne({ _id: 'a4', aid: 'aid', userId: 'owner', slateShareId: 'share-p', aiDerived: true })
  await meteor.observed()
  assert.deepEqual(await now(), ['a1', 'a2', 'a3', 'a4'])
  await db.slateAccess.deleteOne({ _id: 'private_reader' })
  await meteor.observed()
  await db.aiContent.insertOne({ _id: 'a5', aid: 'aid', userId: 'owner', slateShareId: 'share-p', aiDerived: true })
  await meteor.observed()
  assert.deepEqual(await now(), ['a2', 'a3'])
  assert.equal(open.stopped(), false, 'the request goes on: the page is not asked to start it again')
  open.stop()
  assert.equal(meteor.watches(), 0)
})

// A page that starts a new session asks for all it was subscribed to again, and shows nothing new until each has answered.
// One that never does (it returned null, without ready) keeps the page as it was for good: on 2026-12-25 the team's own
// row, for whoever was out of the team when they were back. Meteor goes on with a dropped session for 15 seconds, so a
// page that is back sooner never shows it: the walk away-and-back.spec.mjs stays away for longer.
test('every publication answers whoever is in no team, and whoever is signed out', async () => {
  await db.users.insertOne({ _id: 'loner' })
  const asked = [[], [{}], ['share-p'], ['share-o', 0], ['slate-p'], ['slate-o'], [{ slateId: 'slate-p' }], [{ slateId: 'slate-o' }],
    [{ types: ['chat'], slateShareId: 'share-p' }], [{ types: ['system', 'ai'] }], [{ slateShareId: 'share-p' }], [{ types: ['template'] }], ['request', false], ['request', true], ['template', 'slate-p']]
  const names = [...meteor.publications.keys()]
  assert.ok(names.length >= 20, `${names.length} publications are loaded`)
  const silent = new Set(), thrown = new Set()
  for (const name of names) for (const who of ['loner', null, 'gone']) for (const args of asked) {
    // (one that throws ends the subscription: the page hears that too)
    const result = await sub(name, who, ...args).catch((error) => { thrown.add(`${name}: ${error.message}`.slice(0, 120)); return null })
    if (result && !result.answered) silent.add(`${name} for ${who ? 'someone in no team' : 'someone signed out'}`)
    result?.stop()
  }
  assert.deepEqual([...silent].sort(), [])
  assert.deepEqual([...thrown].sort(), [])
})
