// A project page's slate list stays live (server/projects/slate-changes.mjs): when someone else adds,
// takes out, moves or renames a slate in the project, the open page lists it again. Only a counter
// is published, to exactly who may list the project (a link's holder too), and ordinary saves do not
// re-list.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  SLATE_CHANGES_COLLECTION, SLATE_CHANGES_PUBLICATION, WATCHED_SLATE_FIELDS, createSlateChangesPublisher,
} from '../web/app/server/projects/slate-changes.mjs'
import { projectWorld } from './project-test-stores.mjs'

const source = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

// A publication's this, recording what it sends.
function context(userId) {
  const sent = []
  const stops = []
  return {
    userId,
    sent,
    stopped: false,
    stop() { this.stopped = true; stops.forEach((fn) => fn()) },
    added: (collection, id, fields) => sent.push(['added', collection, id, { ...fields }]),
    changed: (collection, id, fields) => sent.push(['changed', collection, id, { ...fields }]),
    ready: () => sent.push(['ready']),
    onStop: (fn) => stops.push(fn),
  }
}

// Timers the test runs by hand.
function clock() {
  const pending = new Map()
  let next = 1
  return {
    setTimer: (fn) => { const id = next++; pending.set(id, fn); return id },
    clearTimer: (id) => pending.delete(id),
    flush: async () => { const fns = [...pending.values()]; pending.clear(); await Promise.all(fns.map((fn) => fn())) },
    pending,
  }
}

async function world() {
  const w = projectWorld()
  const drive = await w.core.create(w.person('ana'), { name: 'Platform' })
  const folder = await w.core.create(w.person('ana'), { name: 'Services', parentId: drive.projectId })
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'ben', role: 'viewer' })
  const shared = await w.core.share(w.person('ana'), drive.projectId, { link: 'viewer' })
  const key = shared.link.url.split('/p/')[1]
  const watched = []
  const t = clock()
  const publish = createSlateChangesPublisher({
    userOf: (userId) => w.users.findOne({ _id: userId }),
    listableProjectIds: (user, projectId, options) => w.access.listableProjectIds(user, projectId, options),
    // the slates already there come first, as observeChangesAsync gives them
    observe: async (ids, callbacks) => {
      const entry = { ids, callbacks, stopped: false }
      watched.push(entry)
      callbacks.added('already-there', { projectId: ids[0] })
      return { stop: () => { entry.stopped = true } }
    },
    setTimer: t.setTimer,
    clearTimer: t.clearTimer,
  })
  return { w, drive, folder, key, publish, watched, t }
}

test('a member watching the project gets a counter, not slates, and it goes up once per burst of changes', async () => {
  const { drive, publish, watched, t } = await world()
  const ctx = context('ben')
  await publish(ctx, drive.projectId, {})
  assert.deepEqual(ctx.sent, [['added', SLATE_CHANGES_COLLECTION, drive.projectId, { n: 0 }], ['ready']], 'the slates already there do not count')
  assert.deepEqual(watched[0].ids, [drive.projectId], 'the page lists this project, not its folders (DisplaySlates sends no nested)')
  // a manager moves three slates in at once: one re-list
  watched[0].callbacks.added('a', {})
  watched[0].callbacks.added('b', {})
  watched[0].callbacks.changed('c', { projectId: drive.projectId })
  assert.equal(t.pending.size, 1)
  await t.flush()
  watched[0].callbacks.removed('a')
  await t.flush()
  assert.deepEqual(ctx.sent.slice(2), [['changed', SLATE_CHANGES_COLLECTION, drive.projectId, { n: 1 }], ['changed', SLATE_CHANGES_COLLECTION, drive.projectId, { n: 2 }]])
  ctx.stop()
  assert.equal(watched[0].stopped, true, 'leaving the page stops the watch')
  watched[0].callbacks.added('late', {})
  await t.flush()
  assert.equal(ctx.sent.length, 4, 'nothing after it stops')
})

test('only who may list the project may watch it: a link\'s holder yes, anyone else nothing', async () => {
  const { drive, key, publish, watched } = await world()
  const stranger = context('fay')
  await publish(stranger, drive.projectId, {})
  assert.deepEqual(stranger.sent, [['ready']], 'no role: no counter, no watch')
  assert.equal(watched.length, 0)
  const holder = context('fay')
  await publish(holder, drive.projectId, { linkKey: key })
  assert.deepEqual(holder.sent[0], ['added', SLATE_CHANGES_COLLECTION, drive.projectId, { n: 0 }], 'the link\'s key opens the watch, as it opens the list')
  const guest = context(null)
  await publish(guest, drive.projectId, { linkKey: key })
  assert.deepEqual(guest.sent, [['ready']], 'no account: nothing (the list needs an account too)')
  for (const bad of [{ linkKey: { $ne: null } }, { linkKey: 5 }]) {
    const odd = context('fay')
    await publish(odd, drive.projectId, bad)
    assert.deepEqual(odd.sent, [['ready']], 'a key that is not a string opens nothing')
  }
  const missing = context('ben')
  await publish(missing, { $gt: '' }, {})
  assert.deepEqual(missing.sent, [['ready']])
})

test('one who loses access while the page is open stops hearing about it: the watch ends, no counter', async () => {
  const { w, drive, publish, watched, t } = await world()
  const ctx = context('ben')
  await publish(ctx, drive.projectId, {})
  watched[0].callbacks.added('a', {})
  await t.flush()
  assert.deepEqual(ctx.sent.at(-1), ['changed', SLATE_CHANGES_COLLECTION, drive.projectId, { n: 1 }])
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'ben', role: 'none' })
  assert.deepEqual(await w.access.listableProjectIds(await w.users.findOne({ _id: 'ben' }), drive.projectId, {}), [], 'ben is unshared')
  watched[0].callbacks.added('b', {})
  await t.flush()
  assert.equal(ctx.sent.length, 3, 'no counter after access is gone')
  assert.equal(ctx.stopped, true, 'the subscription is stopped')
  assert.equal(watched[0].stopped, true, 'and its watch with it')
})

test('a folder page watches its folder', async () => {
  const { folder, publish, watched } = await world()
  await publish(context('ana'), folder.projectId, {})
  assert.deepEqual(watched[0].ids, [folder.projectId])
})

test('only where a slate is and its name are watched: ordinary saves do not re-list', () => {
  assert.deepEqual(Object.keys(WATCHED_SLATE_FIELDS).sort(), ['_id', 'options.name', 'projectId'])
  assert.equal(SLATE_CHANGES_PUBLICATION, 'projects.slateChanges')
})

test('wiring: the publication on the real Slates, and the project list re-lists when the counter moves', () => {
  const meteor = source('server/projects/meteor.js')
  assert.match(meteor, /Meteor\.publish\(SLATE_CHANGES_PUBLICATION, function publishProjectSlateChanges\(projectId, input\)/)
  assert.match(meteor, /Slates\.find\(\{ projectId: \{ \$in: projectIds \} \}, \{ fields: WATCHED_SLATE_FIELDS \}\)\.observeChangesAsync\(callbacks\)/)
  assert.match(meteor, /projectAccess\.listableProjectIds\(user, projectId, options\)/)
  const hook = source('imports/api/client/projectSlateChanges.js')
  assert.match(hook, /Meteor\.subscribe\(SLATE_CHANGES_PUBLICATION, projectId, linkKey \? \{ linkKey \} : \{\}\)/)
  const list = source('imports/ui/components/DisplaySlates.jsx')
  assert.match(list, /useProjectSlateChanges\(type === 'project' \? projectId : null, linkKey\)/)
  assert.match(list, /seenChanges\.current !== projectChanges\) setRerender\(Random\.id\(\)\)/)
})

test('a slate the watcher\'s list leaves out counts for nothing: made, renamed or taken away; one that leaves the list does', async () => {
  const w = projectWorld(), drive = await w.core.create(w.person('ana'), { name: 'Platform' }), t = clock(), ctx = context('ana'); let on = null
  const shut = new Set(['hers'])
  await createSlateChangesPublisher({
    userOf: (userId) => w.users.findOne({ _id: userId }), listableProjectIds: (...asked) => w.access.listableProjectIds(...asked),
    shutSlates: async () => [...shut], observe: async (_ids, callbacks) => { on = callbacks; return { stop() {} } }, setTimer: t.setTimer, clearTimer: t.clearTimer,
  })(ctx, drive.projectId, {})
  const count = () => ctx.sent.filter(([kind]) => kind === 'changed').length
  on.changed('hers', {}); await t.flush(); assert.equal(count(), 0)
  shut.add('hers too'); on.added('hers too', {}); await t.flush(); assert.equal(count(), 0)
  shut.delete('hers'); on.removed('hers'); await t.flush(); assert.equal(count(), 0)
  on.changed('hers too', {}); on.changed('open', {}); await t.flush(); assert.equal(count(), 1, 'one of theirs among them')
  shut.add('open'); on.changed('open', {}); await t.flush(); assert.equal(count(), 2, 'it goes from their list')
})
