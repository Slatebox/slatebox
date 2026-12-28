// utils.getCloudLink (web/app/server/methods/cloudLinks.js), run as Meteor runs it: what a slate's hosted SVG holds, what
// is said when a drawing is left out of it, and that the picture made before stays when no link is made.
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { OVER } from './drawing-samples.mjs'

const files = []
let stored = () => {}
meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/common/s3Utils', { putS3Object: async (file) => { files.push(file); await stored() }, copyS3Object() {}, deleteS3Object() {}, listS3Keys() {}, readS3Object() {}, openS3Object() {}, s3ObjectExists() {}, createCloudFrontInvalidation() {} })
meteor.Meteor.settings.aws = { imageBucket: 'pictures', cloudUrl: 'https://files.example' }
await import('../web/app/server/methods/cloudLinks.js')
const { storeExport } = await import('../web/app/server/common/fileStore.js')
const { MOST_HELD, MOST_WAIT, hostedTurns, inHostedTurn } = await import('../web/app/server/common/hosted-turns.mjs')
const { newReading, plainSetInTurns } = await import('../web/app/server/common/plain-stored.mjs')
const { sanitizeExportSvg } = await import('../web/app/imports/api/common/export-svg-sanitize.mjs')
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
  stored = () => {}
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

test('a slate with no address of its own changes the picture of no link', async () => {
  await db.apiLinks.insertOne({ _id: 'l1', slateShareId: 'share1', imageUrl: 'https://files.example/before.svg' })
  await db.slates.updateOne({ _id: 's1' }, { $unset: { shareId: '' } })
  await link(slate(note('a', '<rect width="9" height="9"/>')), 'owner', true)
  assert.equal((await db.apiLinks.findOne({ _id: 'l1' })).imageUrl, 'https://files.example/before.svg')
  await db.slates.updateOne({ _id: 's1' }, { $set: { shareId: 'share1' } })
  const { slateImageUrl } = await link(slate(note('a', '<rect width="9" height="9"/>')), 'owner', true)
  assert.equal((await db.apiLinks.findOne({ _id: 'l1' })).imageUrl, slateImageUrl)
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

const large = (id) => slate(note(id, '<rect/>') + '<rect width="9" height="9"/>'.repeat(40_000))
const first = () => files.map((file) => names(file.body)[0])
const theirs = (svg, connection) => meteor.call(CONSTANTS.methods.utils.getCloudLink, { userId: 'stranger', ...(connection && { connection }) }, 's2', svg, true)
const another = () => db.slates.insertOne({ _id: 's2', shareId: 'share2', userId: 'stranger', options: { id: 's2', name: 'Other' }, nodes: [] })
const waiting = (n) => until(() => hostedTurns.large.state().waiting === n)
const until = async (is) => { for (let i = 0; i < 500 && !is(); i += 1) await new Promise((done) => { setTimeout(done, 2) }) }

const BUSY = 'No link was made: other links are still being made. Nothing was changed. Try again in a minute.'

test('one person\'s links are made one at a time, in order; another person\'s does not wait for them', async () => {
  await another()
  const ends = []
  stored = () => new Promise((done) => { ends.push(done) })
  const mine = ['a', 'b'].map((id) => link(slate(note(id, '<rect/>'))))
  await until(() => files.length)
  // (one waits; the next is told at once)
  await assert.rejects(link(slate(note('c', '<rect/>'))), { error: 'busy', reason: BUSY })
  const other = theirs(slate(note('z', '<rect/>')))
  await until(() => files.length > 1)
  await new Promise((done) => { setTimeout(done, 30) })
  assert.deepEqual(first(), ['a', 'z'])
  for (let i = 0; i < 3; i += 1) { await until(() => ends.length > i); ends[i]() }
  const made = await Promise.all([...mine, other])
  assert.deepEqual(first(), ['a', 'z', 'b'])
  assert.equal(await pictureOf(), made[1].slateImageUrl)
})

test('one that fails does not keep the next from being made', async () => {
  const [first, next] = await Promise.allSettled([link(slate(OVER)), link(slate(note('a', '<rect/>')))])
  assert.equal(first.reason.error, 'too-much')
  assert.equal(await pictureOf(), next.value.slateImageUrl)
})

test('a large picture is stored as the reader writes it, and other requests are answered while it is read', async () => {
  const large = slate(Array.from({ length: 40_000 }, (_, i) => note(`n${i}`, '<rect x="1" y="1" width="9" height="9" fill="red"/>')).join(''))
  let answered = 0, open = true
  const others = (async () => { while (open) { await new Promise((done) => { setImmediate(done) }); answered += 1 } })()
  const url = await storeExport({ body: large, key: 's1_1.svg', contentType: 'image/svg+xml' })
  open = false
  await others
  assert.equal(url, 'https://files.example/s1_1.svg')
  assert.ok(files[0].body.equals(Buffer.from(sanitizeExportSvg(large).svg)))
  assert.ok(answered >= 3, `${answered}`)
})

test('large pictures are read one at a time on this server, whoever sent them, each while the one before is written; a small one goes ahead', async (t) => {
  await another()
  const go = await hostedTurns.large.take('someone')
  t.after(go)
  const waits = link(large('a'))
  await waiting(1)
  await theirs(slate(note('b', '<rect/>').repeat(5000)))
  assert.deepEqual(first(), ['b'])
  assert.equal(hostedTurns.large.state().waiting, 1)
  // the writing of the one before does not end here, and the next is still made
  let written
  stored = () => { stored = () => {}; return new Promise((done) => { written = done }) }
  go()
  await until(() => written)
  const next = await theirs(large('c'))
  assert.deepEqual(first(), ['b', 'a', 'c'])
  assert.equal((await db.slates.findOne({ _id: 's2' })).options.staticImage, next.slateImageUrl)
  written()
  const mine = await waits
  assert.equal(await pictureOf(), mine.slateImageUrl)
})

test('a link that waits too long for its turn ends in words, and leaves the slate as it was', async (t) => {
  const go = await hostedTurns.large.take('someone')
  t.after(go)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const said = link(large('a')).catch((error) => error)
  for (let i = 0; i < 1000 && !hostedTurns.large.state().waiting; i += 1) await new Promise((done) => { setImmediate(done) })
  t.mock.timers.tick(MOST_WAIT)
  const { error, reason } = await said
  assert.deepEqual([error, reason], ['busy', BUSY])
  assert.deepEqual([hostedTurns.large.state().waiting, hostedTurns.people.state().taken, files.length], [0, 0, 0])
  assert.equal(await pictureOf(), 'https://files.example/before.svg')
  go()
})

test('the large pictures here come to so many characters together, waiting or being made; one alone is taken whatever its size', async (t) => {
  const M = 1e6
  const go = await hostedTurns.large.take('someone')
  t.after(go)
  const made = []
  const ask = (who, size, make = async (read) => { read?.(); made.push(who) }) => inHostedTurn({ who, size }, make)
  const taken = [ask('a', 40 * M), ask('b', 20 * M)]
  await waiting(2)
  await assert.rejects(ask('c', 10 * M), { code: 'busy', message: BUSY })
  // (a small one is not counted)
  await ask('d', 1000)
  taken.push(ask('e', 4 * M))
  await waiting(3)
  go()
  await Promise.all(taken)
  assert.deepEqual(made, ['d', 'a', 'b', 'e'])
  await ask('f', MOST_HELD * 2)
  // what is refused or fails gives its room back
  await assert.rejects(ask('g', MOST_HELD, async () => { throw new Error('no') }), /no/)
  await ask('h', MOST_HELD)
  assert.deepEqual(made.slice(4), ['f', 'h'])
})

test('a writing that never ends keeps its room and its person\'s turn for two minutes, not for good', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const soon = () => new Promise((done) => { setImmediate(done) })
  const ask = (who, size, make = async (read) => { read(); return who }) => inHostedTurn({ who, size }, make)
  const never = (read) => { read(); return new Promise(() => {}) }
  ask('stuck', MOST_HELD, never)
  ask('small', 10, never)
  await soon()
  await assert.rejects(ask('a', MOST_HELD), { code: 'busy' })
  const waits = [ask('stuck', 10), ask('small', 10)]
  let made = 0
  for (const one of waits) one.then(() => { made += 1 }, () => {})
  await soon()
  assert.equal(made, 0)
  t.mock.timers.tick(MOST_WAIT)
  await soon()
  assert.equal(await ask('a', MOST_HELD), 'a')
  assert.deepEqual([await ask('stuck', 10), await ask('small', 10)], ['stuck', 'small'])
})

test('whoever closes the page leaves the line', async (t) => {
  await another()
  const go = await hostedTurns.large.take('someone')
  t.after(go)
  const closing = []
  const left = theirs(large('a'), { id: 'c1', onClose: (fn) => closing.push(fn) }).catch((error) => error)
  await waiting(1)
  const stays = link(large('b'))
  await waiting(2)
  closing.forEach((fn) => fn())
  assert.equal((await left).error, 'busy')
  assert.equal(hostedTurns.large.state().waiting, 1)
  go()
  await stays
  assert.deepEqual(first(), ['b'])
})

test('a save of a large drawing does not wait for the links in the line, nor does its own page wait for its link', async (t) => {
  const go = await hostedTurns.large.take('someone')
  t.after(go)
  let free = false
  const handler = meteor.methods.get(CONSTANTS.methods.utils.getCloudLink)
  const call = { userId: 'owner', connection: { id: 'c1' }, unblock() { free = true } }
  meteor.methods.set('test.link', (...args) => handler.apply(call, args))
  const waits = meteor.call('test.link', { userId: 'owner' }, 's1', large('a'), true)
  await waiting(1)
  assert.equal(free, true)
  const drawing = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9">${'<rect width="9" height="9"/>'.repeat(8000)}</svg>`
  const read = newReading()
  await plainSetInTurns({ nodes: [{ options: { id: 'n', svgContent: drawing } }] }, { read, who: 'owner' })
  assert.ok(read.known.get(drawing))
  assert.equal(hostedTurns.large.state().waiting, 1)
  go()
  await waits
})

test('a large picture that cannot be read does not keep the next from being made', async () => {
  const filler = '<rect width="9" height="9"/>'.repeat(40_000)
  const [first, next] = await Promise.allSettled([link(`<svg>${filler}<`), link(slate(note('a', '<rect/>') + filler))])
  assert.equal(first.reason.error, 'invalid-image')
  assert.equal(await pictureOf(), next.value.slateImageUrl)
})

test('someone who may not edit the slate makes no link', async () => {
  await assert.rejects(link(slate(note('a', '<rect/>')), 'stranger'))
  assert.equal(files.length, 0)
})

test('what a picture left out is kept beside it; a page that says nothing of it takes the last one\'s away', async () => {
  const send = (...more) => meteor.call(CONSTANTS.methods.utils.getCloudLink, { userId: 'owner' }, 's1', slate(note('a', '<rect width="9" height="9"/>')), true, undefined, false, ...more)
  const hid = async () => (await db.slates.findOne({ shareId: 'share1' })).previewHid
  await send(false, ['answer']); assert.deepEqual(await hid(), ['answer']); await send(); assert.deepEqual(await hid(), [])
  for (const wrong of [['a', 1], 'answer', { $ne: 1 }]) await assert.rejects(send(false, wrong))
})
