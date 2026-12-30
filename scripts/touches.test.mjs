// What a slate remembers of its last saves (imports/api/common/touches.mjs): for how long, and what a page has of it.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/touches.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'

process.env.SLATEBOX_KEY_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64')
const appDir = fileURLToPath(new URL('../web/app', import.meta.url))
const { saveNativeSlate } = await import('../web/app/server/methods/native-slate-save.mjs')
const { createSlateSaveCore, TOUCH_WINDOW } = await import('../web/app/server/slate-save-core.mjs')
const { weighWords } = await import('../web/app/server/common/late-words.mjs')
const { createTouchTidy } = await import('../web/app/server/common/touches-tidy.mjs')
const { openAnswerFor } = await import('../web/app/imports/api/common/makers-words.mjs')
const { PATCH_VERSION } = await import('../web/app/imports/api/common/slate-save-patch.mjs')
const { TOUCH_KEPT_MS, tidyTouches, withPageTouches } = await import('../web/app/imports/api/common/touches.mjs')
const { db } = meteor
const HOUR = 3_600_000, DAY = 24 * HOUR, T0 = 1_800_000_000_000
const note = (id, text) => ({ options: { id, text, xPos: 40, yPos: 7 }, relationships: { associations: [] } })
const row = async (rows = 'slates') => (await db[rows].findOne({ _id: 's' }))
const touchesOf = async () => (await row()).recentTouches
const holds = (value) => /"(sealed|lost|since)"/.test(JSON.stringify(value))

let [clock, n] = [T0, 0]
beforeEach(async () => {
  for (const rows of ['slates', 'slateTrash']) await db[rows].deleteMany({})
  clock = T0
  await db.slates.insertOne({ _id: 's', userId: 'ana', shareId: 'sh', revision: 1, recentTouches: [], options: { id: 's', name: 'Plan', isUnlisted: true }, nodes: [note('a', 'first'), note('b', 'other')] })
})
const core = () => createSlateSaveCore({ slates: db.slates, events: { insertOne: async () => {} }, now: () => clock })
const access = { find: () => ({ toArray: async () => [{ slateId: 's', type: 'unlisted', userId: null, accessKey: 'k', slateAccessPermissionId: 'EDIT' }] }) }
const save = (user, { patch, ...rest }, at = clock) => {
  clock = at; n += 1
  return saveNativeSlate({ slates: db.slates, saveCore: core(), access, guestViews: { findOne: async () => ({ _id: 'r' }) }, denied: () => new Error('denied'), rememberInvitedEdit: async () => {}, recordGuestEdit: async () => false, now: at },
    { _id: user }, structuredClone({ slate: { options: { id: 's' }, shareId: 'sh', nodes: [] }, patch: { v: PATCH_VERSION, changed: [], added: [], removed: [], order: null, options: {}, ...patch }, saveId: `save-${n}`, routeKey: 'sh', ...rest }))
}
const says = (text) => ({ changed: [{ id: 'a', paths: ['options.text'], note: note('a', text) }] })
const hers = (more = {}) => ({ patch: says('hers'), wordsAt: { a: { at: [T0 + 30, 7], heard: [], over: null, ...more } } })
/** Ben writes, and Cy's page brings Ana's words before her own save comes. */
const written = async () => {
  await save('ben', { patch: says('his'), wordsAt: { a: { at: [T0 + 20, 8], heard: [], over: null } } })
  await save('cy', hers({ second: true }), T0 + 1000)
  assert.equal(holds(await touchesOf()), true)
}
const answered = async (at) => ((await save('ana', hers(), at)).apart ?? []).map(({ words }) => words)
const tidy = (rows = db) => createTouchTidy({ slates: rows.slates, trash: rows.slateTrash, now: () => clock })
/** As a server of the release before wrote it. */
const earlier = async () => db.slates.updateOne({ _id: 's' }, { $set: { recentTouches: (await touchesOf()).map((touch) => ({ ...touch, ...(touch.words && { words: touch.words.map(({ lost, ...one }) => (lost ? { ...one, lost: { at: lost.at, sealed: lost.sealed } } : one)) }) })) } })

test('a moment later, and a day later, a save is answered as ever', async () => {
  for (const after of [5000, DAY, TOUCH_KEPT_MS]) {
    await db.slates.updateOne({ _id: 's' }, { $set: { revision: 1, recentTouches: [], nodes: [note('a', 'first'), note('b', 'other')] } })
    clock = T0
    await written()
    assert.deepEqual(await answered(T0 + after), ['his'], String(after))
  }
})
test('past its time it does not count, and any save clears it', async () => {
  await written()
  assert.deepEqual(await answered(T0 + 1000 + TOUCH_KEPT_MS), [])
  assert.equal(holds(await touchesOf()), false)
  assert.ok(1000 + TOUCH_KEPT_MS + 2 * HOUR <= 3 * DAY, 'with the hourly look: within three days')
})
test('another change to the slate clears it too, and the list stays whole and as long as ever', async () => {
  await written()
  const before = await touchesOf()
  await save('dan', { patch: { options: { name: 'Plan 2' } } }, T0 + 4 * DAY)
  const after = await touchesOf()
  assert.equal(holds(after), false)
  assert.deepEqual(after.slice(0, -1), before.map((touch) => ({ ...touch, words: touch.words.map(({ lost, ...one }) => one) }))) // eslint-disable-line no-unused-vars
  assert.deepEqual(after.map(({ revision }) => revision), [2, 3, 4])
  const many = Array.from({ length: TOUCH_WINDOW }, (_, i) => ({ revision: i + 2, properties: [['a', 'options.text']], fields: [], ...(i === 5 && { words: [{ id: 'a', at: [1, 7], heard: [], second: true, lost: { at: [1, 8], since: T0, sealed: 'x' } }] }) }))
  await db.slates.updateOne({ _id: 's' }, { $set: { recentTouches: many, revision: TOUCH_WINDOW + 1 } })
  await save('dan', { patch: { options: { name: 'Plan 3' } } }, T0 + 5 * DAY)
  assert.deepEqual((await touchesOf()).map(({ revision }) => revision), many.slice(1).map(({ revision }) => revision).concat(TOUCH_WINDOW + 2))
})
test('one that does not say since when does not count', async () => {
  await written(); await earlier()
  assert.deepEqual(await answered(T0 + 5000), [])
  assert.equal(holds(await touchesOf()), false)
})
test('passed on once more, its time does not begin again', async () => {
  await written()
  const said = async (at) => { const { patch, wordsAt } = hers({ second: true }); return weighWords(await row(), patch, wordsAt, at).words[0].lost?.since }
  assert.equal(await said(T0 + 2 * DAY), T0 + 1000)
  assert.equal(await said(T0 + 1000 + TOUCH_KEPT_MS), undefined)
})
test('the hourly look: a slate nobody opens, one in the trash, one written by an earlier server; nothing else is touched', async () => {
  await written()
  const kept = await row()
  await db.slateTrash.insertOne({ _id: 's', shareId: 'sh', slate: structuredClone(kept) })
  const plain = { ...structuredClone(kept), _id: 'plain', shareId: 'other', recentTouches: [{ revision: 2, properties: [], fields: ['options.name'] }, { revision: 3, properties: [['a', 'options.text']], fields: [], words: [{ id: 'a', at: [T0, 7], heard: [] }] }] }
  await db.slates.insertOne(structuredClone(plain))
  clock = T0 + 2 * DAY
  assert.equal(await tidy().sweep(), 0, 'in time')
  assert.deepEqual(await row(), kept)
  clock = T0 + 1000 + TOUCH_KEPT_MS
  assert.equal(await tidy().sweep(), 2)
  assert.equal(await tidy().sweep(), 0)
  assert.equal(holds([await row(), await row('slateTrash')]), false)
  const { recentTouches, ...rest } = await row(), { recentTouches: had, ...was } = kept
  assert.deepEqual(rest, was, 'the slate is as it was, and as old')
  assert.equal(recentTouches.length, had.length)
  assert.deepEqual(await db.slates.findOne({ _id: 'plain' }), plain)
  await db.slates.updateOne({ _id: 's' }, { $set: { recentTouches: had } })
  await earlier()
  clock = T0 + 2000
  assert.equal(await tidy().sweep(), 1)
  assert.equal(holds(await row()), false)
})
test('more slates than one round, and one saved while it is looked at', async () => {
  await written()
  const kept = await row()
  for (let i = 0; i < 230; i += 1) await db.slates.insertOne({ ...structuredClone(kept), _id: `s${String(i).padStart(3, '0')}`, shareId: `x${i}` })
  clock = T0 + 4 * DAY
  const slates = { find: (...asked) => db.slates.find(...asked), updateOne: async (query, change) => { if (query._id === 's007') await db.slates.updateOne({ _id: 's007' }, { $inc: { revision: 1 } }); return db.slates.updateOne(query, change) } }
  assert.equal(await tidy({ slates, slateTrash: db.slateTrash }).sweep(), 230)
  assert.equal(await tidy().sweep(), 1, 'the next time')
})
test('a page has which saves touched what, and nothing beside', async () => {
  await written()
  const slate = await row()
  const plain = slate.recentTouches.map(({ words, ...touch }) => touch) // eslint-disable-line no-unused-vars
  for (const [level, who] of [['READ', null], ['COMMENT', 'dan'], ['EDIT', 'dan'], ['EDIT', 'ana']]) {
    assert.deepEqual(openAnswerFor({ slateBase: structuredClone(slate), accessLevel: level }, who).slateBase.recentTouches, plain, level)
  }
  assert.deepEqual(openAnswerFor({ slates: [structuredClone(slate)] }, 'dan').slates[0].recentTouches, plain)
  assert.ok(plain.every((touch) => touch.revision && touch.properties && touch.saves?.length), 'what an open page of 2.92.0 reads of them')
  assert.deepEqual(await touchesOf(), slate.recentTouches, 'the stored slate has them all')
  for (const same of [null, {}, { recentTouches: [] }, { recentTouches: plain }]) assert.equal(withPageTouches(same), same)
  const same = [{ revision: 2 }, { revision: 3, words: null }, null]
  assert.equal(tidyTouches(same, clock), same)
})
test('it runs on one server, every hour, by an index of its own', async () => {
  const text = (path) => readFileSync(join(appDir, path), 'utf8')
  assert.match(text('server/main.js'), /^import '\.\/touches-meteor'$/m)
  assert.match(text('server/touches-meteor.js'), /singleton\('slates\.touches', 60 \* 60 \* 1000, /)
  const { default: specs } = await import('../web/app/server/indexes/sweeps.mjs')
  assert.deepEqual(specs.filter(([, keys]) => JSON.stringify(keys).includes('recentTouches')), [['slates', { 'recentTouches.words.lost.at': 1 }, { sparse: true }], ['slateTrash', { 'slate.recentTouches.words.lost.at': 1 }, { sparse: true }]])
  assert.match(text('server/publications.js'), /Slates\.find\(\{ _id: slateId, userId: Meteor\.userId\(\) \}, \{ fields: \{ recentTouches: 0 \} \}\)/)
  assert.match(text('server/team-export/export-core.mjs'), /scrubSecrets\(withPageTouches\(slate\)\)/)
})
