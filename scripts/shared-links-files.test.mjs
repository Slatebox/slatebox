// The files of shared links under load: one drawing however many ask and on however many servers, one read of the store for
// everyone at once, a fixed amount of memory, and an SVG that runs nothing. (server/shared-links/files.mjs, routes.mjs)
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/shared-links-files.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { SvgSanitizeError } from '../web/app/imports/api/common/export-svg-sanitize.mjs'
import { cleanSvg, drawnSvg } from '../web/app/server/common/clean-svg.mjs'
import { hostedTurns } from '../web/app/server/common/hosted-turns.mjs'
import { OVER } from './drawing-samples.mjs'
import { FAILED_WAIT_MS, FilesBusyError, MAKING_MS, createLinkFiles } from '../web/app/server/shared-links/files.mjs'
import { mongoUnavailable } from './rooms-mongo.mjs'
import { makeLinksWorld, person, randomId } from './shared-links-world.mjs'

const skip = mongoUnavailable()
const tick = (ms = 5) => new Promise((resolve) => { setTimeout(resolve, ms) })
const makeStore = () => {
  const kept = new Map()
  const store = {
    kept, reads: 0, now: 0, most: 0, wait: 10,
    async put({ key, bytes, contentType }) { kept.set(key, { bytes, contentType }) },
    async read(key) {
      store.reads += 1
      store.now += 1
      store.most = Math.max(store.most, store.now)
      await tick(store.wait)
      store.now -= 1
      return kept.get(key)?.bytes ?? null
    },
    async remove(key) { kept.delete(key) },
  }
  return store
}

test('a hostile SVG is written again without anything that runs or loads', async () => {
  const store = makeStore()
  const files = createLinkFiles({ store, newName: () => randomId(32) })
  const hostile = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10" width="10" height="10" onload="alert(1)">
    <script>alert(1)</script><foreignObject><body xmlns="http://www.w3.org/1999/xhtml"><iframe src="https://evil.test"/></body></foreignObject>
    <a xlink:href="javascript:alert(1)"><rect width="10" height="10" fill="#abcdef" onclick="alert(1)"/></a>
    <image href="https://evil.test/track.png" width="5" height="5"/><style>@import url(https://evil.test/x.css)</style></svg>`
  const row = await files.keep({ form: 'svg', bytes: Buffer.from(hostile) })
  const written = store.kept.get(row.key).bytes.toString('utf8')
  assert.match(written, /abcdef/, 'the drawing is still there')
  for (const bad of [/script/i, /onload|onclick/i, /javascript:/i, /evil\.test/, /foreignObject|iframe/i, /@import/]) assert.ok(!bad.test(written), String(bad))
  assert.match(row.key, /^shared\/[A-Za-z0-9]{32}\.svg$/)
  assert.equal(store.kept.get(row.key).contentType, 'image/svg+xml')
})

test('two hundred people asking at once are one read of the store', async () => {
  const store = makeStore()
  const files = createLinkFiles({ store, newName: () => randomId(32) })
  const row = await files.keep({ form: 'png', bytes: Buffer.alloc(1024 * 1024, 7) })
  const all = await Promise.all(Array.from({ length: 200 }, () => files.read(row)))
  assert.equal(store.reads, 1)
  assert.ok(all.every((one) => one.bytes === all[0].bytes), 'one copy in memory')
  assert.equal(files.out, 1024 * 1024, 'counted once')
  all.forEach((one) => { one.release(); one.release() })
  assert.equal(files.out, 0)
  await files.read(row)
  assert.equal(store.reads, 1, 'and kept for the next')
})

test('memory has an end: what is kept, what is being sent and how many reads run', async () => {
  const store = makeStore()
  const MB = 1024 * 1024
  const files = createLinkFiles({ store, newName: () => randomId(32), keptBytes: 4 * MB, outBytes: 8 * MB, readsAtOnce: 2, readsWaiting: 3 })
  const rows = []
  for (let i = 0; i < 12; i += 1) rows.push(await files.keep({ form: 'png', bytes: Buffer.alloc(MB, i) }))
  const first = await Promise.allSettled(rows.map((row) => files.read(row)))
  const got = first.filter((one) => one.status === 'fulfilled')
  assert.equal(got.length, 5, 'two reads run, three wait, the rest are asked to come back')
  assert.ok(first.filter((one) => one.status === 'rejected').every((one) => one.reason instanceof FilesBusyError))
  assert.equal(store.most, 2)
  assert.ok(files.kept <= 4 * MB)
  assert.equal(files.out, 5 * MB)
  for (const row of rows.slice(5, 8)) got.push({ value: await files.read(row) })
  await assert.rejects(files.read(rows[8]), FilesBusyError, 'a slow crowd of different files stops at the limit')
  got.forEach((one) => one.value.release())
  assert.equal(files.out, 0)
  assert.ok(await files.read(rows[8]))
})

test('bytes that are not what was kept are never served', async () => {
  const store = makeStore()
  const files = createLinkFiles({ store, newName: () => randomId(32) })
  const row = await files.keep({ form: 'png', bytes: Buffer.from('a picture') })
  store.kept.get(row.key).bytes = Buffer.from('b picture')
  assert.equal(await files.read(row), null)
  assert.equal(files.out, 0)
})

test('forty visitors on two servers ask for the PowerPoint file at once: it is drawn once', { skip }, async (t) => {
  const world = await makeLinksWorld(t)
  const servers = [await world.server(), await world.server()]
  const link = await servers[0].links.share(person('owner'), await world.slate())
  const answers = await Promise.all(Array.from({ length: 40 }, (_, i) => servers[i % 2].get(`/s/${link._id}/slides.pptx`)))
  await Promise.all(answers.map((one) => one.arrayBuffer()))
  assert.ok(answers.every((one) => one.status === 200 || one.status === 202), 'here it is, or it is being made')
  for (let i = 0; i < 40; i += 1) {
    const one = await servers[1].get(`/s/${link._id}/slides.pptx`)
    await one.arrayBuffer()
    if (one.status === 200) break
    await tick(200)
  }
  assert.equal(world.drawings, 1)
  assert.equal(world.kept.size, 4, 'one file kept')
  const head = await servers[1].get(`/s/${link._id}/diagram.pdf`, { method: 'HEAD' })
  assert.equal(head.status, 202)
  assert.equal(world.drawings, 1, 'asking about a file draws nothing')
})

test('a drawing that failed waits ten minutes; one whose server stopped is started again', { skip }, async (t) => {
  const world = await makeLinksWorld(t)
  const server = await world.server()
  const link = await server.links.share(person('owner'), await world.slate())
  let fails = true
  let drawn = 0
  const store = makeStore()
  const versions = world.db.collection('sharedLinkVersions')
  const files = createLinkFiles({ store, versions, newName: () => randomId(32), now: world.now, draw: async () => { drawn += 1; if (fails) throw new Error('no'); return { bytes: Buffer.from('%PDF-') } } })
  const [version] = await world.versions()
  const state = async () => files.stateOf((await versions.findOne({ _id: version._id })).files.pdf)
  await (await files.start(version, 'pdf'))
  assert.equal(await state(), 'failed')
  assert.equal(await files.start(version, 'pdf'), null, 'not again at once')
  assert.equal(drawn, 1)
  world.clock = FAILED_WAIT_MS + 1
  fails = false
  await (await files.start(version, 'pdf'))
  assert.equal(await state(), 'ready')
  assert.equal(await files.start(version, 'pdf'), null)
  assert.equal(drawn, 2)
  await versions.updateOne({ _id: version._id }, { $set: { 'files.pdf': { state: 'making', claim: 'gone', at: new Date(world.now()) } } })
  assert.equal(await files.start(version, 'pdf'), null, 'somebody is on it')
  world.clock += MAKING_MS + 1
  await (await files.start(version, 'pdf'))
  assert.equal(drawn, 3)
  assert.equal(link.on, true)
})

test('a file still being drawn when the link is turned off is not kept', { skip }, async (t) => {
  const world = await makeLinksWorld(t)
  const server = await world.server()
  const link = await server.links.share(person('owner'), await world.slate())
  const [version] = await world.versions()
  world.whileKeeping = async () => {
    world.whileKeeping = null
    await server.links.turnOff(person('owner'), link._id)
  }
  await (await server.files.start(version, 'pdf'))
  assert.equal(world.kept.size, 0)
  assert.equal((await world.versions()).length, 0)
  assert.equal((await server.get(`/s/${link._id}/diagram.pdf`)).status, 410)
})

test('a file that is finished while its link is being ended goes too, however the link ends', { skip }, async (t) => {
  const me = person('owner')
  const ways = {
    'turned off': (server, link) => server.links.turnOff(me, link._id),
    'brought up to date': (server, _link, slate) => server.links.share(me, slate, { forms: ['png', 'svg', 'pdf'] }),
    'held for a teacher who left': (server, link) => server.links.endHeld([{ slateId: link.slateId, ownerId: 'owner', at: null }]),
    'slate deleted for good': (server, link) => server.links.slatesRemoved([link.slateId]),
  }
  for (const [way, end] of Object.entries(ways)) {
    const world = await makeLinksWorld(t)
    const server = await world.server({ draw: { svgNow: 10 } })
    const link = await server.links.share(me, await world.slate(), { forms: ['png', 'svg', 'pdf'] })
    const [version] = await world.versions()
    // the PDF is drawn and on its way into the store when the link ends; it is finished while the PNG is being removed.
    // The SVG is only asked for then: it is not even drawn
    let atStore, removing
    const drawn = new Promise((resolve) => { atStore = resolve })
    const begun = new Promise((resolve) => { removing = resolve })
    world.whileKeeping = async () => { world.whileKeeping = null; atStore(); await begun }
    const pdf = { made: server.files.start(version, 'pdf').then((made) => made) }
    await drawn
    world.whileRemoving = async () => {
      world.whileRemoving = null
      removing()
      await pdf.made
      assert.equal(await server.files.start(version, 'svg'), null, `${way}: nobody starts one for it now`)
    }
    await end(server, link, await world.slate())
    const rows = await world.versions()
    assert.deepEqual([...world.kept.keys()].sort(), rows.flatMap((row) => Object.values(row.files).map((file) => file.key)).sort(), `${way}: nothing is in the store that no row names`)
    assert.equal(rows.length, way === 'brought up to date' ? 1 : 0, way)
  }
})

test('pictures a browser sends while the link is being turned off are not kept', { skip }, async (t) => {
  const world = await makeLinksWorld(t)
  const server = await world.server()
  const me = person('owner')
  const link = await server.links.share(me, await world.slate())
  const slate = await world.slate()
  let turned = null
  // the row still says on when the sender is asked for; the link is turned off while their picture goes into the store
  world.whileKeeping = async () => { world.whileKeeping = null; await new Promise((resolve) => { world.whileRemoving = async () => { world.whileRemoving = null; resolve(); await tick(60) }; turned = server.links.turnOff(me, link._id) }) }
  await assert.rejects(server.links.putPictures(me, link._id, 1, [{ form: 'svg', bytes: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect width="1" height="1"/></svg>') }], { drawnFrom: slate.options.id }), { status: 409 })
  await turned
  assert.equal(world.kept.size, 0)
  assert.deepEqual(await world.versions(), [])
})

test('an SVG is cleaned once on its way into the store, in turns, and one that was not cleaned there always is', async () => {
  const given = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>alert(1)</script><rect width="10" height="10" fill="#abcdef"/></svg>')
  const clean = await cleanSvg(given)
  assert.doesNotMatch(clean.toString(), /script/)
  assert.equal(await cleanSvg(clean), clean, 'the same bytes: not written again')
  assert.notEqual(await cleanSvg(Buffer.from(clean)), clean, 'an equal copy is cleaned like any other')
  assert.doesNotMatch((await cleanSvg(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(2)</script></svg>'))).toString(), /script/)
  // the store takes no SVG another way
  const store = readFileSync('web/app/server/common/fileStore.js', 'utf8')
  assert.match(store, /export async function storeSharedFile[\s\S]{0,300}=== 'image\/svg\+xml' \? await cleanSvg\(body\) : body/)

  // a large one is read in turns: others are answered meanwhile
  const large = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg">${'<rect x="1" y="2" width="30" height="40" fill="#336699" stroke="#112233"/>'.repeat(60_000)}</svg>`)
  let others = 0
  let done = false
  const other = () => { if (!done) { others += 1; setImmediate(other) } }
  setImmediate(other)
  await cleanSvg(large)
  done = true
  assert.ok(others > 1, `others were answered ${others} times while it was read`)
})

test('an SVG a browser drew goes the way of every hosted one: a drawing no slate can draw is left out, and one person has one turn', async () => {
  const slate = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 90">${inner}</svg>`
  const note = (id, inner) => `<g data-node-id="${id}">${inner}</g>`
  const me = { who: 'me' }
  const bytes = await drawnSvg(slate(`<script>alert(1)</script>${note('a', '<rect width="9" height="9"/>')}${note('b', OVER)}`), me)
  assert.match(bytes.toString(), /data-node-id="a"/)
  assert.doesNotMatch(bytes.toString(), /script|data-node-id="b"/)
  assert.equal(await cleanSvg(bytes), bytes, 'cleaned already: not once more on its way into the store')
  // nothing is put over the server's own drawing when it is too much as a whole, or when others of theirs are in the line
  assert.equal(await drawnSvg(slate(OVER), me), null)
  const done = await hostedTurns.people.take('me')
  const waits = drawnSvg(slate(note('a', '<rect width="9" height="9"/>')), me)
  assert.equal(await drawnSvg(slate(note('c', '<rect width="9" height="9"/>')), me), null)
  done()
  assert.match((await waits).toString(), /data-node-id="a"/)
  await assert.rejects(drawnSvg('<svg><g>', me), SvgSanitizeError)
  // the method a page calls takes no other way, and the pictures stand without it
  const glue = readFileSync('web/app/server/shared-links/meteor.js', 'utf8')
  assert.match(glue, /const svg = input\.svg && \(await drawnSvg\(input\.svg, \{ who: user\._id, connection: this\.connection \}\)\)\n\s+if \(svg\) pictures\.push\(\{ form: 'svg', bytes: svg \}\)/)
})
