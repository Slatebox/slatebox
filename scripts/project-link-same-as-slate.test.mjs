// One rule for every door of a slate: a project's link gives a page what the same kind of link on the slate itself gives.
// Each door is asked twice, on a slate shared by its own link and on one opened by its project's link, and answers alike.
// Before the link is opened, after it is switched off, and for work without the page, the project's slate answers nothing.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/project-link-same-as-slate.test.mjs
import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
// sign-offs first and alone: their startup makes the key their download addresses are signed with
const { attestations } = await import('../web/app/server/attestations/meteor.js')
meteor.db.slateEvents.aggregate = () => ({ toArray: async () => [] }) // who changed the slate since: nobody
await meteor.startup()
process.env.SLATEBOX_ROOMS = '1'
const { rooms } = await import('../web/app/server/rooms/meteor.js')
await import('../web/app/server/methods/slates.js')
await import('../web/app/server/vendor-icon-credits.js')
const { acceptChatLine } = await import('../web/app/server/common/chat-line.js')
await import('../web/app/server/permissions.js')
await import('../web/app/server/publications.js')
await import('../web/app/server/methods/comments.js')
await import('../web/app/server/methods/presentationStepSlate.js')
await import('../web/app/server/methods/messages.js')
const { Comments } = await import('../web/app/imports/api/common/models.js')
const { requireEditableSlate } = await import('../web/app/server/common/slate-access.js')
const { relayAccess } = await import('../web/app/server/common/relay-access.mjs')
const { relaySeats, relayStores } = await import('../web/app/server/common/relay-seats-meteor.js')
after(() => relaySeats.stop()) // started with the server above: its timer would keep this process open
await import('../web/app/server/methods/presentations.js')
const { suggestions: suggestionStore } = await import('../web/app/server/agents/suggestions-meteor.js')
const { registry, deps } = await import('../web/app/server/actions/mount.js')
const { ddpMethodsFor } = await import('../web/app/server/actions/ddp.mjs')
const { principalFromUser } = await import('../web/app/server/actions/principal.mjs')
const { projectsCore } = await import('../web/app/server/projects/meteor.js')
const { Meteor, db } = meteor
const SCOPES = ['slates:read', 'slates:write', 'slates:delete', 'projects:read']
Meteor.methods(ddpMethodsFor(registry, registry.list().filter(({ id }) => /^(walkthroughs|learn|security|attestations)\.|^slates\.(copy|attest|importMermaid|importDiagram|updateSettings)$|^brand\.apply$|^audit\.recordDownload$|^projects\.get$|^rooms\.|^trail\.|^pendingCards\.list$|^comments\.|^suggestions\.|^agents\.control$|^presentations\.notes\.set$/.test(id)), {
  makeError: (code, reason, details) => new Meteor.Error(code, reason, details),
  loadUser: (userId) => Meteor.users.findOneAsync(userId, { fields: { _id: 1, isAnonymous: 1 } }),
  scopes: SCOPES,
}))

const owner = { kind: 'person', userId: 'owner', tokenId: null, scopes: [] }
const as = (userId) => ({ userId, connection: { id: `conn-${userId}`, clientAddress: '127.0.0.1' } })
const DECK = { name: 'Talk', viewpoints: [{ nodeIds: ['n1'], narrative: 'Hello', duration: 5 }] }
const DOORS = [
  ['slates.copy', {}],
  ['walkthroughs.list', {}],
  ['walkthroughs.get', { id: 'walk' }],
  ['walkthroughs.audio', { id: 'walk', index: 0 }],
  ['walkthroughs.start', { deck: DECK, type: 'audio/webm' }],
  ['walkthroughs.delete', { id: 'walk' }],
  ['learn.attempts', {}],
  ['learn.getKey', {}],
  ['security.get', {}],
  ['security.set', { notes: { n1: { element: 'process' } } }],
  ['security.draw', { what: 'stride' }],
  ['slates.attest', { note: 'I read all of it.' }],
  ['attestations.list', {}],
  ['slates.importMermaid', { mermaid: 'flowchart LR\n  a[Ask] --> b[Answer]' }],
  ['slates.importDiagram', { text: 'digraph { a -> b }', format: 'dot' }],
  ['brand.apply', {}],
  ['slates.updateSettings', { showGrid: true }],
  ['trail.setParent', { parent: null }],
  ['suggestions.list', {}],
  ['agents.control', { paused: true }],
  ['pendingCards.list', {}],
  ['comments.add', { noteId: 'n1', text: 'Good' }],
  ['iconCredits.get', {}],
  ['iconCredits.set', { record: { created: true, deleted: false, sets: ['aws'] } }],
]
const NOTES = { notes: [{ step: 0, text: 'Smile.' }] }
const PERMISSION = { viewer: 'READ', commenter: 'COMMENT', editor: 'EDIT' }

// a walkthrough the owner recorded, with its sound
async function recorded(slateId) {
  const id = `walk${slateId}`
  await db.slateWalkthroughs.updateOne({ _id: id }, { $set: { slateId, shareId: `share-${slateId}`, userId: 'owner', by: 'Ada', title: 'Tour', status: 'ready', type: 'audio/webm', parts: 1, seconds: 3, bytes: 3, deck: DECK, steps: [{ index: 0, at: 0 }], transcript: { state: 'none', segments: [] }, chapters: [], summary: '', createdAt: 1 } }, { upsert: true })
  await db.slateWalkthroughAudio.updateOne({ _id: `${id}:0` }, { $set: { walkthroughId: id, index: 0, bytes: 3, data: Buffer.from('abc') } }, { upsert: true })
}

beforeEach(async () => {
  meteor.resetDb()
  await db.organizations.insertMany([{ _id: 'A', name: 'Team A' }, { _id: 'B', name: 'Team B' }])
  const member = (_id, orgId, more = {}) => ({ _id, orgId, isAnonymous: false, teams: [{ orgId, via: 'invite' }], emails: [{ address: `${_id}@x.example`, verified: true }], profile: { firstName: _id }, ...more })
  await db.users.insertMany([member('owner', 'A', { isOrgOwner: true }), member('eve', 'B'), { _id: 'gus', isAnonymous: true, profile: {} }])
  await db.permissions.insertOne({ _id: 'p1', userId: 'owner', orgId: 'A', claimId: 'admin' })
  await db.projects.insertOne({ _id: 'drive', rootId: 'drive', parentId: null, ownerId: 'owner', orgId: 'A', name: 'Launch' })
  const note = (id) => ({ options: { id, text: id, xPos: 0, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } })
  const slate = (id, more, options) => ({ _id: id, shareId: `share-${id}`, userId: 'owner', orgId: 'A', sharingRevision: 1, revision: 1, nodes: [note('n1')], ...more, options: { id, name: 'Plan', ...options } })
  await db.slates.insertMany([slate('inProject', { projectId: 'drive' }, { isPrivate: true }), slate('alone', {}, { isUnlisted: true })])
  for (const id of ['inProject', 'alone']) await recorded(id)
})
async function link(role) {
  await projectsCore.share(owner, 'drive', { link: role })
  return (await db.projectAccess.findOne({ projectId: 'drive', kind: 'link' }))?.accessKey ?? null
}
/** What a door answers, without what names the slate or the moment: the shape of a yes, or the refusal's code and words. */
async function answer(userId, id, input, slateId) {
  if (input.id) input = { ...input, id: `${input.id}${slateId}` }
  try { return { yes: Object.keys(await meteor.call(id, as(userId), { shareId: `share-${slateId}`, ...input })).sort() } }
  catch (error) {
    // a request a door cannot read, or one that breaks, says nothing about who may come in
    assert.ok(error.error !== 'invalid_request' && !/_failed$/.test(error.error), `${id}: ${error.error}, ${error.reason}`)
    return { no: error.error, said: error.reason }
  }
}
// closed: the very answer a slate that does not exist gives
const closed = async (userId) => {
  for (const [id, input] of DOORS) {
    const said = await answer(userId, id, input, 'inProject')
    assert.ok(said.no, `${userId} ${id}`)
    assert.deepEqual(said, await answer(userId, id, input, 'nowhere'), `${userId} ${id}`)
  }
}

for (const role of ['viewer', 'commenter', 'editor']) {
  test(`a ${role} link: every door answers as the slate's own ${role} link does`, async () => {
    await db.slateAccess.insertOne({ _id: 'own', slateId: 'alone', type: 'unlisted', userId: null, accessKey: 'share-alone', slateAccessPermissionId: PERMISSION[role] })
    const key = await link(role)
    for (const who of ['eve', 'gus']) {
      await closed(who)
      await meteor.call('slates.open', as(who), { shareId: 'share-inProject', projectKey: key })
      for (const [id, input] of DOORS) {
        assert.deepEqual(await answer(who, id, input, 'inProject'), await answer(who, id, input, 'alone'), `${who} ${id}`)
        for (const each of ['inProject', 'alone']) await recorded(each) // (an editor just deleted it)
      }
    }
    const eve = principalFromUser(await Meteor.users.findOneAsync('eve'), SCOPES)
    for (const [id, input] of DOORS.filter(([id]) => registry.get(id))) await assert.rejects(registry.run(eve, id, { shareId: 'share-inProject', ...input }), (error) => error.code === 'not_found', `without the page: ${id}`)
    await link('none')
    for (const who of ['eve', 'gus']) await closed(who)
  })
}

test('the project page alone: a slate in its list is copied by an edit link', async () => {
  const copy = () => meteor.call('slates.copy', as('eve'), { shareId: 'share-inProject' })
  const list = async (role) => {
    const linkKey = await link(role)
    await meteor.call('projects.get', as('eve'), { projectId: 'drive', linkKey })
    const { slates } = await meteor.call('slates.open', as('eve'), { type: 'project', projectId: 'drive', linkKey })
    assert.deepEqual(slates.map((one) => one.shareId), ['share-inProject'])
  }
  await assert.rejects(copy(), (error) => error.error === 'not_found')
  await list('viewer')
  await assert.rejects(copy(), (error) => error.error === 'not_found')
  await list('editor')
  const { shareId } = await copy()
  assert.equal((await db.slates.findOne({ shareId })).userId, 'eve')
})

test('a download by someone here by the link is in the activity log like any other', async () => {
  const note = async (who) => (await meteor.call('audit.recordDownload', as(who), { shareId: 'share-inProject', format: 'png' })).noted
  const key = await link('viewer')
  for (const who of ['eve', 'gus']) {
    assert.equal(await note(who), false)
    await meteor.call('slates.open', as(who), { shareId: 'share-inProject', projectKey: key })
    assert.equal(await note(who), true)
  }
  await link('none')
  assert.equal(await note('eve'), false)
})

test('leading a talk and a room for phones: by an editor link, for as long as it stands', async () => {
  const lead = (who, slateId) => meteor.call('creativeSlates.startPresentation', as(who), `share${slateId}`, DECK)
  await db.slates.updateOne({ _id: 'inProject' }, { $set: { shareId: 'sharein' } }) // (a talk's slate has letters and digits only)
  const key = await link('commenter')
  await meteor.call('slates.open', as('eve'), { shareId: 'sharein', projectKey: key })
  await assert.rejects(lead('eve', 'in'), (error) => error.error === 'unavailable')
  await assert.rejects(meteor.call('rooms.open', as('eve'), { shareId: 'sharein' }), (error) => error.error === 'edit_role_required')

  await link('editor')
  const eve = principalFromUser(await Meteor.users.findOneAsync('eve'), SCOPES)
  await assert.rejects(registry.run(eve, 'rooms.open', { shareId: 'sharein' }), (error) => error.code === 'not_found', 'without the page')
  const live = await lead('eve', 'in')
  const at = await meteor.call('creativeSlates.movePresentation', as('eve'), 'sharein', live.sessionId, live.controlKey, live.revision, 0)
  assert.equal(at.step, 0)
  const { room } = await meteor.call('rooms.open', as('eve'), { shareId: 'sharein' })
  assert.deepEqual(await rooms.sweep(), [], 'the room stays while the link stands')

  await link('none')
  await assert.rejects(meteor.call('creativeSlates.movePresentation', as('eve'), 'sharein', live.sessionId, live.controlKey, at.revision, -1), (error) => error.error === 'unavailable')
  assert.deepEqual(await rooms.sweep(), [room.roomId])
  // a room opened without the page asks for a right of their own
  await meteor.call('slates.open', as('eve'), { shareId: 'sharein', projectKey: await link('editor') })
  await rooms.open({ slate: await db.slates.findOne({ _id: 'inProject' }), hostUserId: 'eve' })
  assert.equal((await rooms.sweep()).length, 1)
})

test('following a live talk: by the project link the slate opens with, for as long as it stands, and a wrong key learns nothing', async () => {
  await db.slates.updateOne({ _id: 'inProject' }, { $set: { shareId: 'sharein' } }) // (a talk's slate has letters and digits only)
  await meteor.call('creativeSlates.startPresentation', as('owner'), 'sharein', DECK)
  const key = await link('viewer')
  const follow = (who, projectKey) => meteor.subscribe('slates.presentationState', as(who), 'sharein', ...(projectKey === undefined ? [] : [{ projectKey }]))
  const seen = (one) => [...one.page.values()].map(({ _id, livePresentation, liveDeck }) => [_id, Boolean(livePresentation), liveDeck?.name ?? null])
  for (const who of ['eve', 'gus']) {
    const by = await follow(who, key)
    assert.deepEqual(seen(by), [['sharein', true, 'Talk']], `${who}: the talk, by the link`)
    const wrong = await follow(who, `${key.slice(0, -2)}zz`), none = await follow(who)
    assert.deepEqual([seen(wrong), seen(none)], [[], []], `${who}: nothing without the right key`)
    assert.equal(wrong.ready, none.ready, `${who}: a wrong key is answered as no key`)
    wrong.stop(); none.stop()
    if (who === 'eve') { by.stop(); continue }
    // the owner turns the link off: what the page follows goes, with no new subscription
    await link('none')
    await meteor.notice()
    assert.deepEqual(seen(by), [], 'the talk goes once the link is off')
    by.stop()
  }
})
test('a board on a slate opened by its project\'s link: the link holder reads it, and a change of it arrives', async () => {
  const board = (title) => ({ revision: 1, model: { kind: 'workshop', version: 1, workshop: { version: 1, title, lanes: [{ id: 'a', label: 'A' }], cards: [] } } })
  await db.slates.updateOne({ _id: 'inProject' }, { $set: { shareId: 'sharein', creative: board('Plan board') } }) // (letters and digits only)
  const key = await link('viewer')
  const boards = (one) => [...one.page.values()].filter((row) => row.model).map((row) => row.model.workshop.title)
  let title = 'Plan board'
  for (const who of ['eve', 'gus']) {
    const by = await meteor.subscribe('creativeSlates.state', as(who), 'sharein', { projectKey: key })
    assert.deepEqual(boards(by), [title], `${who}: the board, by the link`)
    const wrong = await meteor.subscribe('creativeSlates.state', as(who), 'sharein', { projectKey: `${key.slice(0, -2)}zz` })
    assert.deepEqual(boards(wrong), [], `${who}: nothing by a wrong key`)
    wrong.stop()
    title = `Changed for ${who}`
    await db.slates.updateOne({ _id: 'inProject' }, { $set: { 'creative.model.workshop.title': title }, $inc: { 'creative.revision': 1 } })
    await meteor.notice()
    assert.deepEqual(boards(by), [title], `${who}: the change arrives`)
    by.stop()
  }
})
test('speaker notes ask for a right of their own, with either kind of link', async () => {
  await db.slateAccess.insertOne({ _id: 'own', slateId: 'alone', type: 'unlisted', userId: null, accessKey: 'share-alone', slateAccessPermissionId: 'EDIT' })
  await meteor.call('slates.open', as('eve'), { shareId: 'share-inProject', projectKey: await link('editor') })
  const alone = await answer('eve', 'presentations.notes.set', NOTES, 'alone')
  assert.ok(alone.no)
  assert.deepEqual(await answer('eve', 'presentations.notes.set', NOTES, 'inProject'), alone)
})

test('the picture of a slate in the project\'s list follows its room, read only, while the link stands', async () => {
  const seat = async () => {
    const access = await relayAccess(relayStores, { user: await Meteor.users.findOneAsync('eve'), shareId: 'share-inProject', readOnly: true, inPage: true })
    return access.code === 'ok' ? access.role : access.code
  }
  assert.equal(await seat(), 'no-access')
  await meteor.call('projects.get', as('eve'), { projectId: 'drive', linkKey: await link('editor') })
  const inside = await seat()
  assert.notEqual(inside, 'no-access')
  assert.notEqual(inside, 'edit')
  await link('none')
  assert.equal(await seat(), 'no-access')
})

test('Present by an editor link: the plan is theirs to make, and nothing is published', async () => {
  const analyze = (who) => meteor.call('presentations.analyze', as(who), { slate: { shareId: 'share-inProject' }, presentationData: JSON.stringify({ nodes: [] }) })
  const publish = (who) => meteor.call('presentations.publish', as(who), { slateShareId: 'share-inProject', version: 1 })
  const offered = async (who) => (await meteor.call('presentations.forPlayer', as(who), { slateShareId: 'share-inProject', asPublished: false })).mayPublish
  await assert.rejects(analyze('eve'), (error) => error.error === 'slate-denied')
  await meteor.call('slates.open', as('eve'), { shareId: 'share-inProject', projectKey: await link('commenter') })
  await assert.rejects(analyze('eve'), (error) => error.error === 'slate-denied')
  await link('editor')
  assert.equal((await analyze('eve')).empty, true) // (past the door: it found no notes to plan)
  await assert.rejects(publish('eve'), (error) => error.error === 'own_right_required' && error.reason === 'Only people this project is shared with by name can publish from it.')
  assert.equal(await offered('eve'), false)
  assert.equal(await offered('owner'), true)
  await projectsCore.share(owner, 'drive', { userId: 'eve', role: 'editor' })
  await assert.rejects(publish('eve'), (error) => error.error !== 'own_right_required' && error.error !== 'slate-denied')
  assert.equal(await offered('eve'), true)
})

test('what an agent suggests is seen by a comment link, and kept or discarded by an editor link', async () => {
  const agent = { kind: 'agent', userId: 'owner', tokenId: 'tok', tokenName: 'Claude', scopes: SCOPES }
  const suggest = async () => {
    const board = await db.slates.findOne({ _id: 'inProject' })
    const more = { options: { id: `n${Math.random()}`.replace('.', ''), text: 'More', xPos: 300, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } }
    await suggestionStore.suggest(agent, board, { base: board, after: { ...board, nodes: [...board.nodes, more] }, message: 'Add a note', identity: { agentId: 'ag', label: 'Claude' } })
    return (await db.agentSuggestions.find({ slateId: 'inProject' }).toArray()).at(-1)._id
  }
  const seen = async () => (await meteor.call('suggestions.list', as('eve'), { shareId: 'share-inProject' })).actions.length
  const decide = (decision, actionId) => meteor.call('suggestions.decide', as('eve'), { shareId: 'share-inProject', decision, actionId })
  const first = await suggest()
  await assert.rejects(seen(), (error) => error.error === 'not_found')
  await meteor.call('slates.open', as('eve'), { shareId: 'share-inProject', projectKey: await link('commenter') })
  assert.equal(await seen(), 1)
  await assert.rejects(decide('keep', first), (error) => error.error === 'edit_role_required')
  await link('editor')
  assert.equal((await decide('keep', first)).kept.length, 1)
  assert.equal((await db.slates.findOne({ _id: 'inProject' })).nodes.length, 2)
  assert.equal((await decide('discard', await suggest())).discarded.length, 1)
  await link('none')
  await assert.rejects(decide('undo', first), (error) => error.error === 'not_found')
})

test('a card on a board is moved and the board saved by an editor link', async () => {
  const workshop = { version: 1, title: 'Kickoff', lanes: [{ id: 'todo', label: 'To do' }, { id: 'done', label: 'Done' }], cards: [{ id: 'c1', label: 'One', laneId: 'todo' }] }
  await db.slates.updateOne({ _id: 'inProject' }, { $set: { shareId: 'board1', nodes: [], creative: { revision: 0, model: { kind: 'workshop', version: 1, workshop } } } })
  const board = async () => (await db.slates.findOne({ _id: 'inProject' })).creative
  const rename = (title) => meteor.call('creativeSlates.play', as('eve'), 'board1', [{ rename: { title } }], null)
  const save = async (title) => { const { model, revision } = await board(); return meteor.call('creativeSlates.save', as('eve'), 'board1', revision, { ...model, workshop: { ...model.workshop, title } }, null) }
  const refused = async () => { for (const door of [rename, save]) await assert.rejects(door('No'), (error) => error.error === 'unavailable') }
  await refused()
  await meteor.call('slates.open', as('eve'), { shareId: 'board1', projectKey: await link('commenter') })
  await refused()
  await link('editor')
  await rename('Renamed')
  assert.equal((await board()).model.workshop.title, 'Renamed')
  await save('Saved')
  assert.equal((await board()).model.workshop.title, 'Saved')
  await link('none')
  await refused()
})

test('what a page writes itself: a line in the chat, their own comment, the slate\'s preview picture, a talk\'s next slate', async () => {
  const placed = { slateId: 'inProject', createdByUserId: 'eve' }
  const said = async () => ({
    chat: await acceptChatLine('eve', { userId: 'eve', slateShareId: 'share-inProject' }),
    edit: await Comments.allowed.update('eve', placed, ['text']),
    remove: await Comments.allowed.remove('eve', placed),
    step: await meteor.call('presentations.stepSlate', as('eve'), { shareId: 'share-inProject' }).then(Boolean, () => false),
    picture: await requireEditableSlate('eve', { slateId: 'inProject' }, { inPage: true }).then(Boolean, () => false),
  })
  const nothing = { chat: false, edit: false, remove: false, step: false, picture: false }
  assert.deepEqual(await said(), nothing)
  await meteor.call('slates.open', as('eve'), { shareId: 'share-inProject', projectKey: await link('viewer') })
  assert.deepEqual(await said(), { ...nothing, remove: true, step: true })
  await link('commenter')
  assert.deepEqual(await said(), { chat: true, edit: true, remove: true, step: true, picture: false })
  await link('editor')
  assert.deepEqual(await said(), { chat: true, edit: true, remove: true, step: true, picture: true })
  await link('none')
  assert.deepEqual(await said(), nothing)
})

test('someone else\'s request to the agent is read by a comment link, never by a view link', async () => {
  await db.aiContent.insertOne({ _id: 'r1', aid: 'ask1', userId: 'owner', slateShareId: 'share-inProject', content: 'Draw the launch' })
  const read = async () => (await meteor.subscribe('aiContent', as('eve'), 'ask1')).docs.length
  assert.equal(await read(), 0)
  await meteor.call('slates.open', as('eve'), { shareId: 'share-inProject', projectKey: await link('viewer') })
  assert.equal(await read(), 0)
  assert.deepEqual((await meteor.subscribe('aiContent', as('eve'), 'ask1')).sent, [], 'not for a moment')
  await link('commenter')
  assert.equal(await read(), 1)
})

test('comments without the key in the address: read and written as the link says now', async () => {
  const add = () => meteor.call('comments.add', as('eve'), { shareId: 'share-inProject', noteId: 'n1', text: '@Slatebox draw more' })
  const list = () => meteor.call('comments.list', as('eve'), { shareId: 'share-inProject' })
  await meteor.call('slates.open', as('eve'), { shareId: 'share-inProject', projectKey: await link('viewer') })
  for (const door of [add, list]) await assert.rejects(door(), (error) => error.error === 'comment_role_required')
  await link('editor')
  deps.agentTasks = { store: { create: () => assert.fail('the agent was asked') }, labelOf: async () => 'Eve' }
  const { commentId, agentNote } = await add()
  delete deps.agentTasks
  assert.match(agentNote ?? '', /does not work through a project's link yet/)
  assert.equal((await list()).comments.length, 1)
  assert.equal(await meteor.call('comments.saveOwn', as('eve'), { commentId, text: 'Better' }), 1)
  assert.deepEqual(await meteor.call('comments.removeForDeletedNote', as('eve'), { slateId: 'inProject', nodeId: 'n1' }), { removeComments: 1, removeMessages: 0 })
})

test('a signed-off version, its files and Restore, by an editor link', async () => {
  const key = await link('editor')
  await meteor.call('slates.open', as('eve'), { shareId: 'share-inProject', projectKey: key })
  const { attestation } = await meteor.call('slates.attest', as('eve'), { shareId: 'share-inProject', note: 'I read all of it.' })
  const attestationId = attestation.attestationId
  const record = await meteor.call('attestations.get', as('eve'), { attestationId })
  assert.equal(record.access, 'full')
  assert.match((await meteor.call('attestations.content', as('eve'), { attestationId })).json, /^{/)
  assert.equal((await meteor.call('attestations.restoreSecurity', as('eve'), { attestationId })).ok, true)
  // a download address is opened by the browser on its own: one the page was given works for as long as the link does
  const asked = Object.fromEntries(new URL(record.downloads['slate.json']).searchParams)
  const get = (query = asked) => attestations.download(attestationId, 'slate.json', query)
  assert.match(String((await get()).bytes), /^{/)
  const { page: _page, ...plain } = asked
  await assert.rejects(get(plain), { status: 403 })
  // work without the page is not let in, and an address given to it does not say it is a page's
  const eve = principalFromUser(await Meteor.users.findOneAsync('eve'), SCOPES)
  const outside = await registry.run(eve, 'attestations.get', { attestationId })
  assert.equal((outside.body ?? outside).access, 'public')
  const own = principalFromUser(await Meteor.users.findOneAsync('owner'), SCOPES)
  const given = await registry.run(own, 'attestations.get', { attestationId })
  assert.equal(new URL((given.body ?? given).downloads['slate.json']).searchParams.has('page'), false)

  await link('none')
  await assert.rejects(get(), { status: 404 })
  assert.equal((await meteor.call('attestations.get', as('eve'), { attestationId })).access, 'public')
  for (const door of ['attestations.content', 'attestations.restoreSecurity']) await assert.rejects(meteor.call(door, as('eve'), { attestationId }), (error) => error.error === 'not_found', door)
})

test('by an editor link a diagram file comes in; what the agent reads asks for a right of their own', async () => {
  const key = await link('editor')
  await meteor.call('slates.open', as('eve'), { shareId: 'share-inProject', projectKey: key })
  const png = Buffer.from('89504e470d0a1a0a', 'hex').toString('base64')
  const read = [{ url: 'https://example.com/board.png' }, { data: png, fileName: 'board.png' }, { text: 'A plan in words.', format: 'document' }]
  for (const what of read) await assert.rejects(meteor.call('slates.importDiagram', as('eve'), { shareId: 'share-inProject', ...what }), (error) => error.error === 'own_right_required' && /shared with by name/.test(error.reason), JSON.stringify(what))
  await projectsCore.share(owner, 'drive', { userId: 'eve', role: 'editor' })
  await assert.rejects(meteor.call('slates.importDiagram', as('eve'), { shareId: 'share-inProject', data: png, fileName: 'board.png' }), (error) => error.error !== 'own_right_required')
})

test('a mention of someone on a viewing link: they open the slate, are marked, and are not told', async () => {
  await db.users.insertOne({ _id: 'ben', orgId: 'A', isAnonymous: false, teams: [{ orgId: 'A', via: 'invite' }], emails: [{ address: 'ben@x.example', verified: true }], profile: { firstName: 'Ben' } })
  const open = (who, projectKey) => meteor.call('slates.open', as(who), { shareId: 'share-inProject', ...(projectKey && { projectKey }) })
  const marked = async () => (await meteor.call('messages.mentionAccess', as('owner'), { slateId: 'inProject', ids: ['ben', 'eve'] })).cannot.sort()
  const mention = async (text) => {
    const { commentId } = await meteor.call('comments.add', as('owner'), { shareId: 'share-inProject', noteId: 'n1', text })
    // whom it names, as the drawer writes it on the person's own comment
    await db.comments.updateOne({ _id: commentId }, { $set: { mentionedTeamMembers: ['ben', 'eve'] } })
    const { missed } = await meteor.call('messages.recreateMessagesForComment', as('owner'), { commentId, text })
    return { missed: missed.sort(), told: (await db.messages.find({ commentId }).toArray()).map((row) => row.userId).sort() }
  }
  const both = '@[Ben](ben) @[Eve](eve) look'
  // ben is on the team; eve is not, and wrote here once
  const key = await link('commenter')
  await open('ben', key)
  await open('eve', key)
  await meteor.call('comments.add', as('eve'), { shareId: 'share-inProject', noteId: 'n1', text: 'Hi' })
  assert.deepEqual(await marked(), [])
  assert.deepEqual(await mention(both), { missed: [], told: ['ben', 'eve'] })
  await link('viewer')
  for (const who of ['ben', 'eve']) {
    const got = await open(who)
    assert.deepEqual([got.accessLevel, got.commentsHidden], ['READ', true], who)
  }
  assert.deepEqual(await marked(), ['ben', 'eve'])
  assert.deepEqual(await mention(both), { missed: ['ben', 'eve'], told: [] })
})
