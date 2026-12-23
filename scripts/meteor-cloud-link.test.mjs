// utils.getCloudLink (web/app/server/methods/cloudLinks.js), run as Meteor runs it: what a slate's hosted SVG holds, what
// is said when a drawing is left out of it, and that the picture made before stays when no link is made.
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { OVER } from './drawing-samples.mjs'

const files = []
meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/common/s3Utils', { putS3Object: async (file) => { files.push(file) }, deleteS3Object() {}, listS3Keys() {}, readS3Object() {}, s3ObjectExists() {}, createCloudFrontInvalidation() {} })
meteor.Meteor.settings.aws = { imageBucket: 'pictures', cloudUrl: 'https://files.example' }
await import('../web/app/server/methods/cloudLinks.js')
const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
const { db } = meteor

const slate = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 90">${inner}</svg>`
const note = (id, inner) => `<g data-node-id="${id}">${inner}</g>`
const often = slate(`<g id="a">${'<rect width="9" height="9"/>'.repeat(300)}</g>${'<use href="#a"/>'.repeat(300)}`)
const picture = `<image width="9" height="9" href="data:image/svg+xml;base64,${Buffer.from(often).toString('base64')}"/>`
const link = (svg, userId = 'owner', updateAPILink = false) => meteor.call(CONSTANTS.methods.utils.getCloudLink, { userId }, 's1', svg, true, undefined, updateAPILink)
const names = (svg) => [...svg.toString().matchAll(/data-node-id="([^"]+)"/g)].map(([, id]) => id)
const pictureOf = async () => (await db.slates.findOne({ shareId: 'share1' })).options.staticImage

beforeEach(async () => {
  meteor.resetDb()
  files.length = 0
  await db.users.insertMany(['owner', 'stranger'].map((_id) => ({ _id, emails: [{ address: `${_id}@example.com`, verified: true }], profile: {} })))
  await db.slates.insertOne({ _id: 's1', shareId: 'share1', userId: 'owner', options: { id: 's1', name: 'Plan', staticImage: 'https://files.example/before.svg' }, nodes: [] })
})

test('an ordinary slate is stored whole, and becomes the slate\'s picture', async () => {
  const said = await link(slate(note('a', '<rect width="9" height="9"/>') + note('b', '<text>Plan</text>')))
  assert.equal(said.left, undefined)
  assert.equal(files.length, 1)
  assert.deepEqual(names(files[0].body), ['a', 'b'])
  assert.equal(await pictureOf(), said.slateImageUrl)
})

test('a drawing, or a picture in a note, that is more than a slate can draw at once is left out, in words', async () => {
  const said = await link(slate(note('a', '<rect/>') + note('b', picture) + note('c', OVER) + note('d', '<rect/>')))
  assert.match(said.left, /^2 drawings can't be read, so they are left out; everything else is kept\./)
  assert.deepEqual(names(files[0].body), ['a', 'd'])
  assert.ok(!files[0].body.toString().includes('data:image/svg'))
  assert.equal(await pictureOf(), said.slateImageUrl)
})

test('a picture that is too much as a whole is not stored: the one from before stays, for its other links too', async () => {
  await db.apiLinks.insertOne({ _id: 'l1', slateShareId: 'share1', imageUrl: 'https://files.example/before.svg' })
  for (const whole of [slate(OVER), slate(picture + note('a', '<rect/>'))]) {
    await assert.rejects(link(whole, 'owner', true), (error) => error.error === 'too-much' && error.reason === 'No link was made: this slate is more than a browser can draw in one picture. Nothing was changed.')
  }
  assert.equal(files.length, 0)
  assert.equal(await pictureOf(), 'https://files.example/before.svg')
  assert.equal((await db.apiLinks.findOne({ _id: 'l1' })).imageUrl, 'https://files.example/before.svg')
})

test('someone who may not edit the slate makes no link', async () => {
  await assert.rejects(link(slate(note('a', '<rect/>')), 'stranger'))
  assert.equal(files.length, 0)
})
