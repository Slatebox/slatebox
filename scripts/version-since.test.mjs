// Whose later work goes as an earlier version is put back: what the server says of it (slate-versions/core.mjs changedSince,
// board-changes/core.mjs called), and the line under "Restore this version" (version-since.mjs).
import assert from 'node:assert/strict'
import test from 'node:test'
import { isSlip, sinceWords } from '../web/app/imports/api/common/version-since.mjs'
import { createBoardChanges } from '../web/app/server/board-changes/core.mjs'
import { createSlateVersions } from '../web/app/server/slate-versions/core.mjs'

const person = (_id, firstName, lastName = 'Probe', more = {}) => ({ _id, orgId: 'org', profile: { firstName, lastName }, ...more })
const PEOPLE = Object.fromEntries([person('mara', 'Mara'), person('ana', 'Ana'), person('ben', 'Ben', 'Oak'), { _id: 'visitor', isAnonymous: true }, person('far', 'Fay', 'Far', { orgId: 'else' })].map((one) => [one._id, one]))
const slate = { _id: 's1', shareId: 'share', userId: 'mara', orgId: 'org', nodes: [], revision: 9 }

function world(actors, { row = {}, viewer = 'mara', board = null } = {}) {
  const asked = []
  const boardChanges = createBoardChanges({ rows: {}, findUsers: async (ids) => ids.map((id) => PEOPLE[id]).filter(Boolean), guestName: () => 'Blue Fox' })
  const versions = createSlateVersions({
    snapshots: { findOne: async ({ _id }) => (_id === 'v1' ? { _id, created: new Date(5000), snapshot: '{"nodes":[]}', kept: 'auto', ...row } : null), count: async () => 1 },
    projectRoleOf: async () => null, saveCore: {}, emptiedFor: async () => true, boardChanges,
    changers: async (...given) => { asked.push(given); return actors },
  })
  return { asked, since: (id = 'v1', canEdit = true) => versions.changedSince({ kind: 'person', userId: viewer }, board ? { ...slate, ...board } : slate, id, canEdit) }
}

test('whoever looks after the slate reads who changed it since, each once, the latest first, and their agents as theirs', async () => {
  const w = world([{ kind: 'person', userId: 'ana' }, { kind: 'person', userId: 'mara' }, { kind: 'agent', userId: 'ben', tokenId: 't', tokenName: 'Claude' }, { kind: 'agent', userId: 'mara', tokenId: 'u' }, { kind: 'guest', userId: 'visitor' }], { row: { rev: 4 } })
  const since = await w.since()
  assert.equal(since.you, true)
  assert.equal(since.others, 4)
  assert.equal(since.names[0], 'Ana Probe')
  assert.match(since.names[1], /Ben Oak’s agent/)
  assert.match(since.names[2], /our agent/)
  assert.equal(since.names[3], 'Blue Fox')
  assert.match(sinceWords(since), /^You, Ana Probe, .*Ben Oak’s agent.*, .*your agent.* and 1 more have changed the slate since then\.$/)
  // after the save the version stands on, whatever its clock says; one from before that was kept: after its time
  assert.deepEqual(w.asked, [['s1', { rev: 4, at: 5000, notesOnly: false }]])
  const old = world([])
  await old.since()
  assert.deepEqual(old.asked, [['s1', { rev: null, at: 5000, notesOnly: false }]])
})

test('what somebody else changed is told, also when a page of this person passed it on', async () => {
  const since = await world([{ kind: 'person', userId: 'mara', passedOn: true }]).since()
  assert.deepEqual(since, { you: false, others: 1, names: ['Somebody else'] })
  assert.equal(sinceWords(since), 'Somebody else has changed the slate since then.')
  assert.deepEqual(await world([{ kind: 'person', userId: 'ana' }, { kind: 'person', userId: 'mara', passedOn: true }]).since(), { you: false, others: 1, names: ['Ana Probe'] })
})

test('whoever is told no names on this slate still reads that others changed it, and nobody else is told anything', async () => {
  const since = await world([{ kind: 'person', userId: 'ana' }, { kind: 'person', userId: 'far' }], { viewer: 'far' }).since()
  assert.deepEqual(since, { you: true, others: 1, names: null })
  assert.equal(sinceWords(since), 'You and other people have changed the slate since then.')
  await assert.rejects(world([], { viewer: 'far' }).since('v1', false), { status: 403 })
  await assert.rejects(world([]).since('nope'), { status: 404 })
})

test('the line for every case', () => {
  assert.equal(sinceWords({ you: false, others: 0, names: null }), 'Nobody has changed the slate since then.')
  assert.equal(sinceWords({ you: true, others: 0, names: null }), 'Only you have changed the slate since then.')
  assert.equal(sinceWords({ you: false, others: 1, names: ['Ana Probe'] }), 'Ana Probe has changed the slate since then.')
  assert.equal(sinceWords({ you: false, others: 2, names: ['Your agent', 'A guest'] }), 'Your agent and a guest have changed the slate since then.')
  assert.equal(sinceWords({ you: true, others: 6, names: ['Ana', 'Ben', 'Cem', 'Dee', 'Eli', 'Fay'] }), 'You, Ana, Ben, Cem and 3 more have changed the slate since then.')
  assert.equal(sinceWords(null), 'Who has changed the slate since then could not be read.')
})

test('the second press of a double press on a picture restores nothing; a press meant for the button and a key do', () => {
  // the button stands where the picture was: 90, 180 and 300 ms after the first press, and a slow second one
  for (const press of [{ detail: 2, ms: 90 }, { detail: 2, ms: 300 }, { detail: 1, ms: 300 }, { detail: 1, ms: 650 }, { detail: 2, ms: 900 }]) assert.equal(isSlip(press), true, JSON.stringify(press))
  for (const press of [{ detail: 1, ms: 700 }, { detail: 1, ms: 5000 }, { detail: 0, ms: 50 }]) assert.equal(isSlip(press), false, JSON.stringify(press))
})
