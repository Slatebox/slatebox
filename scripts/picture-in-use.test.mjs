// A picture that was added to a slate and may be in use stays in the file store, whatever the person was told; one that no slate
// shows goes at once. Every road that puts pictures on a slate, over the store and the look the server has.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/picture-in-use.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { OWNER, begin, db, deleteStoredFile, kept, landed, lies, photoAllowed, photoStore } from './fixtures/picture-in-use.mjs'
import { makeExecWorld } from './exec-test-world.mjs'
import { SHARE, applyPlanToJSON, roomsWorld } from './rooms-test-world.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'

process.env.SLATEBOX_PICTURE_SEARCH = 'on' // slates.addPicture
const picture = readFileSync(new URL('./fixtures/diagram-import/pictures/team.png', import.meta.url))
const person = (userId) => ({ kind: 'person', userId, tokenId: null, tokenName: null, scopes: ['slates:read', 'slates:write'] })
const failed = async () => { throw new Error('The database is away.') }

// mount.js, pictures.remove: what the server gives slates.addPicture
const [, said] = /pictures: \{[\s\S]*?\n\s+remove: (.+),\n/.exec(readFileSync(new URL('../web/app/server/actions/mount.js', import.meta.url), 'utf8'))
const removePicture = new Function('photoStore', 'deleteStoredFile', `return ${said}`)(photoStore, deleteStoredFile) // eslint-disable-line no-new-func

function onSlate(action, input) {
  return async (fails) => {
    const w = await makeExecWorld()
    w.deps.photos = photoStore
    w.deps.photoAllowed = photoAllowed
    w.deps.pictures = {
      search: async () => ({ items: [], more: false }),
      take: async () => ({ ...(await photoStore.store({ bytes: picture, type: 'image/png', ext: 'png' })), width: 90, height: 60, credit: { id: 'cma:1', title: 'Lighthouse', source: 'The Cleveland Museum of Art', license: 'CC0 1.0', link: 'https://clevelandart.org/art/1' } }),
      remove: removePicture,
    }
    w.deps.resolveSlateForUser = async (shareId) => ({ slate: w.slate(shareId), canRead: true, canEdit: true })
    const { save } = w.deps.saveCore
    w.deps.saveCore.save = fails ? failed : async (asked) => { await save(asked); return landed('slates', w.slate('demo')) }
    try { await w.registry.run(person('owner'), action, { shareId: 'demo', ...input }) } finally { await w.close?.() }
  }
}
const ROADS = {
  'a photo': onSlate('slates.addPhoto', { photo: picture.toString('base64') }),
  'a picture that was found': onSlate('slates.addPicture', { pictureId: 'cma:1' }),
  'a diagram that was brought in': async (fails) => {
    const registry = createAppRegistry({ deps: {
      loadUser: async (_id) => ({ _id, orgId: 'org' }), applySlateOperationPlanToJSON: applyPlanToJSON, generateShareId: async () => 'newshare', newId: () => 'slateid', appOrigin: () => 'https://app.example',
      photos: photoStore, saveCore: { create: fails ? failed : ({ row }) => landed('slates', row) }, operationRuns: { insertAsync: async () => {} },
    } })
    await registry.run(person(OWNER), 'slates.importDiagram', { fileName: 'team.drawio', data: readFileSync(new URL('./fixtures/diagram-import/pictures/team.drawio', import.meta.url)).toString('base64') })
  },
  'a join card': async (fails) => {
    const w = roomsWorld()
    Object.assign(w.deps, { photos: photoStore, photoAllowed })
    const opened = await w.run('rooms.open', { shareId: SHARE })
    const { save } = w.deps.saveCore
    w.deps.saveCore.save = fails ? failed : async (asked) => { await save(asked); return landed('slates', w.current()) }
    await w.run('rooms.showJoinCard', { roomId: opened.room.roomId, code: opened.code, link: opened.link })
  },
}

for (const [road, add] of Object.entries(ROADS)) {
  test(`a picture in use is never cleared away: ${road}`, async () => {
    await begin()
    await assert.rejects(add(false), { status: 500 })
    assert.equal(await db.slates.countDocuments({}), 1, 'it is on the slate')
    assert.deepEqual(await kept(), { files: 1, waits: 1 }, 'it stays, and is looked at again later')
    // nobody can say who names it: it stays
    await begin({ answers: false })
    await assert.rejects(add(true), { status: 500 })
    assert.deepEqual(await kept(), { files: 1, waits: 1 })
    // nothing was saved, and nothing names it: it goes at once
    await begin()
    await assert.rejects(add(true), { status: 500 })
    assert.deepEqual([await kept(), await db.uploadRemovals.countDocuments({})], [{ files: 0, waits: 0 }, 0])
  })
}

test('a picture in use is never cleared away: one that waits for a yes, sent through a link', async () => {
  await begin()
  const { key, url } = await photoStore.store({ bytes: picture, type: 'image/png', ext: 'png' })
  await assert.rejects(landed('linkPhotos', { _id: 'p1', key, url }))
  await photoStore.remove(key)
  assert.deepEqual(await kept(), { files: 1, waits: 1 })
})

test('a new code: the picture of the old one is gone at once, also where an older version shows it', async () => {
  await begin()
  const w = roomsWorld()
  Object.assign(w.deps, { photos: photoStore, photoAllowed })
  const opened = await w.run('rooms.open', { shareId: SHARE })
  await w.run('rooms.showJoinCard', { roomId: opened.room.roomId, code: opened.code, link: opened.link })
  const [old] = lies.keys()
  await db.slateSnapshots.insertOne({ _id: 'v1', slateId: 'slate-1', snapshot: JSON.stringify(w.current()) })
  await w.run('rooms.rotateCode', { roomId: opened.room.roomId })
  assert.deepEqual([lies.has(old), lies.size], [false, 1])
})
