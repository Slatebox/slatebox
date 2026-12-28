// "Put our logo on it", as a page asks for it: the method is run as Meteor runs it (scripts/meteor-stubs.mjs) and reads the accounts, the
// brand kit and the class rule of the server. Only the stored files are made up. What it does with them: design-team-logo.test.mjs.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test, { beforeEach } from 'node:test'
import sharp from 'sharp'
import { meteor } from './meteor-stubs.mjs'

process.chdir(join(fileURLToPath(new URL('..', import.meta.url)), 'web/app'))
const PNG = await sharp({ create: { width: 60, height: 24, channels: 4, background: '#2b62b8' } }).png().toBuffer()
const read = [], stored = []
meteor.mock('server/cloud-lock-meteor', { cloudOn: () => false, paymentsOn: () => false, requireCloudLicense() {} })
meteor.mock('server/common/fileStore', {
  storedFileBase: () => 'https://files.example', isStoredFileKey: () => true, storedFileKey: (url) => (String(url).startsWith('https://files.example/') ? String(url).slice(22) : null),
  readStoredObject: async (key, most) => { read.push([key, most]); return PNG }, readStoredFile: async () => null, readDatabaseFile: async () => null,
  newUploadKey: (userId, ext) => `u_${userId}_1.${ext}`, storeFile: async ({ key }) => { stored.push(key); return `https://files.example/${key}` },
  storeSharedFile: async () => null, storeExport: async () => null, storeImage: async () => null, deleteStoredFile: async () => {}, storedFileCdn: () => null, listUploadsOf: async () => [], listUploadFolder: async () => [],
})
await import('../web/app/server/methods/canvas-conversation.js')
const { db, Meteor } = meteor
globalThis.Meteor = Meteor
const on = (is) => { Meteor.settings.design = { on: is }; Meteor.settings.public.design = { on: is } }
const logo = (userId, shareId = 'share1') => meteor.call('canvasConversation.teamLogo', { userId }, shareId)
const slate = (id, more = {}) => db.slates.insertOne({ _id: id, shareId: `share${id.slice(1)}`, userId: 'ana', orgId: null, nodes: [], options: { name: 'Mine' }, revision: 0, ...more })

beforeEach(async () => {
  meteor.resetDb()
  read.length = stored.length = 0
  on(true)
  for (const [_id, more] of [['ana', { orgId: 'acme' }], ['ben', { orgId: 'other' }], ['guest', { orgId: 'acme', isAnonymous: true }], ['lone', {}]]) await db.users.insertOne({ _id, isAnonymous: false, emails: [], ...more })
  await db.organizationSettings.insertOne({ _id: 'l1', orgId: 'acme', type: 'logo', value: { logoType: 'squareLogo', name: 'acme.png', url: 'https://files.example/acme.png' } })
  await db.organizationSettings.insertOne({ _id: 'l2', orgId: 'other', type: 'logo', value: { logoType: 'squareLogo', name: 'theirs.png', url: 'https://files.example/theirs.png' } })
  await slate('d1')
})

test('whoever has the slate open gets their own team\'s logo, a copy that is theirs', async () => {
  const got = await logo('ana')
  assert.equal(got.name, 'acme.png')
  assert.match(got.url, /\/u_ana_1\./)
  assert.deepEqual([got.width, got.height, read.map(([key]) => key), stored.length], [60, 24, ['acme.png'], 1])
})
test('on a plate, where they ask for one: drawn, cleaned and theirs', async () => {
  const got = await meteor.call('canvasConversation.teamLogo', { userId: 'ana' }, 'share1', { plate: true })
  assert.deepEqual([got.plate, got.name, stored.length], [true, 'acme.png', 1])
  assert.ok(Math.abs(got.width / got.height - 74 / 38) < 0.05, `${got.width} x ${got.height}`)
})
test('a slate they may not open, a guest, nobody, no team, or a server without designs: no logo, and no file is read', async () => {
  await assert.rejects(logo('ben'))
  await slate('d2', { userId: 'guest' })
  await slate('d3', { userId: 'lone' })
  assert.equal(await logo('guest', 'share2'), null)
  assert.equal(await logo('lone', 'share3'), null)
  assert.equal(await logo(null), null)
  on(false)
  assert.equal(await logo('ana'), null)
  assert.deepEqual([read, stored], [[], []])
})
test('none goes on a slate that belongs to a class', async () => {
  await slate('d4', { options: { name: 'Class', classCopy: true, classId: 'c1' }, classId: 'c1', classCopy: true })
  assert.equal(await logo('ana', 'share4'), null)
  assert.deepEqual(read, [])
})
