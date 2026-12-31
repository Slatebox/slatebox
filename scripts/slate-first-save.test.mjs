// A new slate's first save (methods/native-slate-save.mjs): the id, the address and the settings it may have.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { copyDocument } from '../web/app/server/actions/slate-copy.mjs'
import { createImportedSlate, saveIntoSlate } from '../web/app/server/actions/slate-import-core.mjs'
import { openSlateRole } from '../web/app/server/common/slate-open-role.mjs'
import { sawOf, undoneWhere } from '../web/app/imports/api/common/undone-notes.mjs'
import { saveBaseOf, savePatch } from '../web/app/imports/api/common/slate-save-patch.mjs'
import { courseSlateId } from '../web/app/server/learn/course-publish.mjs'
import { saveNativeSlate } from '../web/app/server/methods/native-slate-save.mjs'
import { createShareIdGenerator } from '../web/app/server/methods/share-id.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { libraryCollection } from './library-test-stores.mjs'

const NOW = Date.UTC(2026, 11, 22, 12)
const note = (id, text = id) => ({ options: { id, text, xPos: 1, yPos: 2, width: 100, height: 50 }, relationships: { associations: [] } })

function world() {
  const slates = libraryCollection()
  const access = libraryCollection()
  const saveCore = createSlateSaveCore({ slates, events: libraryCollection(), now: () => NOW })
  const deps = {
    slates, access, saveCore, guestViews: libraryCollection(), now: NOW,
    rememberInvitedEdit: async () => {}, recordGuestEdit: async () => false, denied: () => new Error('save-denied'),
    placeSlate: async (user, projectId) => ({ projectId, orgId: 'team' }),
  }
  const open = (key, user = null) => openSlateRole({
    findSlate: (query) => slates.findOne(query), findGrant: (query) => access.findOne(query), listGrants: (query) => access.find(query).toArray(),
  }, key, user)
  return { slates, access, saveCore, open, save: (userId, request) => saveNativeSlate(deps, { _id: userId }, request), get: (_id) => slates.findOne({ _id }) }
}
// what a page sends for a new slate
const page = (id, shareId, options = {}, more = {}) => ({
  slate: { shareId, nodes: [note('a', 'My words')], options: { id, name: 'Plan', isPrivate: true, isUnlisted: false, isPublic: false, ...options } }, ...more,
})
// a slate of ana's, shared by a link
async function shared(w) {
  await w.save('ana', page('plan', 'a1b2c3d4e5'))
  await w.slates.updateOne({ _id: 'plan' }, { $set: { 'options.isPrivate': false, 'options.isUnlisted': true } })
  await w.access.insertOne({ _id: 'plan', slateId: 'plan', userId: null, type: 'unlisted', accessKey: 'Lk7pQ2xz', slateAccessPermissionId: 'READ' })
}

test('a new slate gets an address of its own', async () => {
  const w = world()
  await shared(w)
  assert.equal((await w.open('Lk7pQ2xz')).slate._id, 'plan')
  for (const shareId of ['Lk7pQ2xz', 'a1b2c3d4e5']) await assert.rejects(w.save('bob', page('mine', shareId)), /save-denied/)
  assert.equal(await w.get('mine'), null)
  assert.equal((await w.open('Lk7pQ2xz')).slate._id, 'plan', 'the link opens what it opened')
  assert.equal((await w.open('a1b2c3d4e5', { _id: 'ana' })).slate._id, 'plan')
  // the page may send the same slate again with another address, its words with it
  await w.save('bob', page('mine', 'f0f0f0f0f0'))
  assert.equal((await w.get('mine')).nodes[0].options.text, 'My words')
  // and the address the server hands a new page is never a link's: it draws another
  const drawn = ['Lk7pQ2xz', '0123456789']
  const generate = createShareIdGenerator({ random: () => drawn.shift(), taken: async (key) => Boolean(await w.access.findOne({ accessKey: key })) })
  assert.equal(await generate(), '0123456789')
})

test('a new slate gets an id of its own', async () => {
  const w = world()
  const id = courseSlateId('a-course', 2, 'era')
  assert.match(id, /^crs/)
  await assert.rejects(w.save('bob', page(id, 'f0f0f0f0f0')), /save-denied/)
  assert.equal(await w.get(id), null)
  // ids the app makes, and ones that only start alike, are taken as before
  for (const [n, other] of ['3f9a0c1d2e', 'kq7ZpB2mXw4sT9cVa', `${id}0`, 'crsABCDEF', 'crs'].entries()) {
    await w.save('bob', page(other, `share-${n}`))
    assert.equal((await w.get(other)).userId, 'bob')
  }
  // a course's slate that is there is saved by its owner as before
  await w.slates.insertOne({ _id: id, shareId: 'course-share', userId: 'olga', nodes: [], options: { id, name: 'Era', isUnlisted: true, isPrivate: false, isPublic: false } })
  await w.save('olga', page(id, 'course-share', { name: 'Eras' }))
  assert.equal((await w.get(id)).options.name, 'Eras')
})

test('a new slate is private, with no custom address and no course, whatever the page sent; what is drawn is stored as sent', async () => {
  const w = world()
  await shared(w)
  const sent = { url_name: 'Lk7pQ2xz', learn: { compiled: true, itemId: 'a-course' }, theme: 'light', viewPort: { showGrid: true }, isPrivate: false, isPublic: true, allowCollaboration: true }
  await w.save('bob', page('mine', 'f0f0f0f0f0', sent))
  const { options } = await w.get('mine')
  assert.deepEqual(['url_name' in options, 'learn' in options], [false, false])
  for (const key of ['theme', 'viewPort']) assert.deepEqual(options[key], sent[key], key)
  // (its owner shares it with the actions that do)
  assert.deepEqual([options.isPrivate, options.isUnlisted, options.isPublic, 'allowCollaboration' in options], [true, false, false, false])
  assert.equal((await w.open('Lk7pQ2xz')).slate._id, 'plan')
  // nor from a save after it
  await w.save('bob', page('mine', 'f0f0f0f0f0', sent))
  const later = (await w.get('mine')).options
  assert.deepEqual(['url_name' in later, 'learn' in later], [false, false])
})

test('new slates save as they did: a page of the version before, one written offline, one in a project, a copy and an import', async () => {
  const w = world()
  const stored = async (id) => { const { options, nodes, userId, shareId, projectId } = await w.get(id); return { name: options.name, words: nodes[0]?.options.text, userId, shareId, projectId } }
  await w.save('bob', page('before', 'before-share')) // (names no save and sends no patch)
  assert.deepEqual(await stored('before'), { name: 'Plan', words: 'My words', userId: 'bob', shareId: 'before-share', projectId: undefined })
  // offline: made and changed on the page, sent once it is back, and sent again when the answer was lost
  const offline = page('offline', 'offline-share', {}, { saveId: 'save-1', covers: [], nativeConversationRevision: 0 })
  for (let i = 0; i < 2; i += 1) await w.save('bob', structuredClone(offline))
  assert.deepEqual(await stored('offline'), { name: 'Plan', words: 'My words', userId: 'bob', shareId: 'offline-share', projectId: undefined })
  await w.save('bob', page('placed', 'placed-share', {}, { projectId: 'folder' }))
  assert.equal((await stored('placed')).projectId, 'folder')
  // a copy of a slate that has both settings, and an import, through their own doors
  const source = { ...(await w.get('before')), options: { ...(await w.get('before')).options, url_name: 'old-name', learn: { compiled: true, itemId: 'a-course' } } }
  await w.saveCore.create({ row: copyDocument(source, { id: 'copy', shareId: 'copy-share', user: { _id: 'eve' }, now: NOW }), actor: { kind: 'person', userId: 'eve' }, source: 'copy' })
  assert.deepEqual(await stored('copy'), { name: 'Plan', words: 'My words', userId: 'eve', shareId: 'copy-share', projectId: undefined })
  assert.deepEqual(['url_name', 'learn'].filter((key) => key in source.options), ['url_name', 'learn'])
  const copied = (await w.get('copy')).options
  assert.deepEqual(['url_name', 'learn'].filter((key) => key in copied), [])
  const made = await createImportedSlate({ kind: 'person', userId: 'eve' }, { _id: 'eve' }, { options: { name: 'Imported' }, nodes: [note('a', 'My words')] }, {
    deps: { saveCore: w.saveCore, generateShareId: async () => 'import-share', newId: () => 'import', appOrigin: () => 'https://app.example' }, now: () => NOW, source: 'mermaid',
  })
  assert.equal(made.shareId, 'import-share')
  assert.deepEqual(await stored('import'), { name: 'Imported', words: 'My words', userId: 'eve', shareId: 'import-share', projectId: undefined })
})

test('the answer to a first save says which revision it is, so an Undo of what was brought in next is no undo of somebody else\'s', async () => {
  const w = world()
  const { applyPlanToJSON: applySlateOperationPlanToJSON } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/operations')
  const more = { asksRevision: true }
  assert.equal((await w.save('bob', page('mine', 'mine-share', {}, more))).revision, 1)
  assert.equal(await w.save('bob', page('older', 'older-share')), NOW, 'a page that does not ask is answered as before')
  const runs = []
  // (as Import from Mermaid saves it: more than one part, one revision)
  const plans = [1, 2, 3].map((n) => ({ message: 'Brought in.', operations: [{ kind: 'add_nodes', count: 1, shape: 'rectangle', ids: [`s${n}`], text: `Step ${n}`, x: n * 200, y: 300, width: 120, height: 60 }] }))
  const { revision } = await saveIntoSlate({ kind: 'person', userId: 'bob' }, await w.get('mine'), plans, {
    deps: { saveCore: w.saveCore, applySlateOperationPlanToJSON, operationRuns: { insertAsync: async (run) => { runs.push(run) } } }, now: () => NOW, source: 'mermaid', userMessage: 'Import' })
  assert.deepEqual([revision, runs.map((run) => [run.revision, run.parts])], [2, [[2, 3], [2, 3], [2, 3]]])
  const drawn = await w.get('mine')
  assert.equal(drawn.nodes.length, 4)
  // (a page says a little more of a note once it has drawn it, so what is stored is never quite what it shows)
  const asDrawn = drawn.nodes.map((one) => ({ ...one, options: { ...one.options, width: 131, textLines: [one.options.text] } }))
  const undid = (known) => {
    const base = saveBaseOf({ options: drawn.options, nodes: drawn.nodes })
    const now = { shareId: 'mine-share', options: drawn.options, nodes: drawn.nodes.slice(0, 1) }
    const patch = savePatch(base, now)
    const saw = new Map(Object.entries(sawOf(['s1', 's2', 's3'], { before: asDrawn, base: null })).map(([id, one]) => [id, { saw: one, ...known }]))
    return { ...page('mine', 'mine-share', {}, more), slate: now, patch: { ...patch, where: undoneWhere(patch, saw) } }
  }
  // what the page knew: nothing (until 2026-12-31), and that an agent saved revision 2 between its first save and the answer. Both stay
  for (const known of [{ since: undefined, had: [] }, { since: 1, had: [] }]) {
    assert.equal((await w.save('bob', undid(known))).stood?.length, 3, JSON.stringify(known))
    assert.equal((await w.get('mine')).nodes.length, 4)
  }
  // its first save, and the import, which it drew as its own
  assert.equal((await w.save('bob', undid({ since: 2, had: [] }))).stood, undefined)
  assert.deepEqual((await w.get('mine')).nodes.map(({ options }) => options.id), ['a'])
})
