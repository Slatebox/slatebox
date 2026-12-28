// A shared link end to end, over a real database and real HTTP, as a visitor with no account meets it: every form opens
// and is a real file, only what was agreed to is there, a later change to the slate is not, and turning it off ends all
// of it at the next request on every server. (server/shared-links)
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/shared-links.test.mjs
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import { readZip } from '../web/app/server/diagram-import/zip.mjs'
import { ExportError, exportSlateFile } from '../web/app/server/common/slate-export.mjs'
import { SvgRenderError } from '../web/app/server/common/svg-pictures.mjs'
import { servedFromStore } from '../web/app/server/common/stored-file-headers.mjs'
import { slatePicture } from '../web/app/server/common/slate-picture.mjs'
import { drawnSlate } from '../web/app/server/actions/slate-view.mjs'
import { SVG_NOW, createDrawNow } from '../web/app/server/shared-links/draw.mjs'
import { mongoUnavailable } from './rooms-mongo.mjs'
import { LATER, ORIGIN, PHOTO, SPOKEN, agent, makeDeck, makeLinksWorld, makeSlate, note, person, randomId } from './shared-links-world.mjs'

const skip = mongoUnavailable()
const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const sharp = appRequire('sharp')
const bytesOf = async (response) => Buffer.from(await response.arrayBuffer())
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const ALL = ['', '/present', '/diagram.png', '/diagram.png?dl=1', '/diagram.svg', '/diagram.pdf', '/slides.pptx', '/card.png']
const words = async (file) => [...readZip(file)].filter(([name]) => /\.(xml|rels)$/.test(name)).map(([name, open]) => `${name}\n${open().toString('utf8')}`).join('\n')
const ready = async (server, path) => {
  for (let i = 0; i < 40; i += 1) {
    const response = await server.get(path)
    if (response.status !== 202) return response
    await response.arrayBuffer()
    await new Promise((resolve) => { setTimeout(resolve, 250) })
  }
  throw new Error(`${path} was never ready`)
}

const PHOTO_LEFT_OUT = '1 note holds a picture: the export draws its note without the picture. Download from the slate in Slatebox to keep pictures.'

test('every form opens for a visitor and is a real file: PNG, SVG, PDF, PowerPoint', { skip }, async (t) => {
  const world = await makeLinksWorld(t)
  const server = await world.server()
  const link = await server.links.share(person('owner'), await world.slate())
  assert.match(link._id, /^[A-Za-z0-9]{22}$/)
  const at = `/s/${link._id}`

  const page = await server.get(at)
  const html = await page.text()
  assert.equal(page.status, 200)
  assert.match(html, /Checkout architecture/)
  assert.match(html, /<li>Payments<\/li>/, 'the words are on the page as text')
  assert.match(page.headers.get('x-robots-tag'), /noindex/)
  assert.equal(page.headers.get('referrer-policy'), 'no-referrer')
  assert.match(page.headers.get('cache-control'), /no-store/)
  assert.equal((await server.get(`${at}/present`)).status, 200)

  const png = await server.get(`${at}/diagram.png`)
  const picture = await bytesOf(png)
  assert.equal(png.headers.get('content-type'), 'image/png')
  assert.equal(png.headers.get('content-disposition'), 'inline; filename="checkout_architecture.png"')
  const meta = await sharp(picture).metadata()
  assert.equal(meta.format, 'png')
  assert.ok(meta.width > 1000, 'drawn at twice its size')
  const [version] = await world.versions()
  assert.equal(sha(picture), version.files.png.sha256, 'what is served is what was kept')
  assert.equal(meta.width, version.files.png.width)
  assert.equal((await server.get(`${at}/diagram.png?dl=1`)).headers.get('content-disposition'), 'attachment; filename="checkout_architecture.png"')

  const card = await sharp(await bytesOf(await server.get(`${at}/card.png`))).metadata()
  assert.ok(Math.max(card.width, card.height) <= 1200)

  const svg = await server.get(`${at}/diagram.svg`)
  assert.equal(svg.headers.get('content-type'), 'image/svg+xml')
  assert.match(svg.headers.get('content-security-policy'), /default-src 'none'.*sandbox/)
  assert.equal(svg.headers.get('x-content-type-options'), 'nosniff')
  assert.equal((await sharp(await bytesOf(svg)).metadata()).format, 'svg')

  const pdf = await ready(server, `${at}/diagram.pdf`)
  assert.equal(pdf.headers.get('content-type'), 'application/pdf')
  assert.equal((await bytesOf(pdf)).subarray(0, 5).toString(), '%PDF-')

  const pptx = await ready(server, `${at}/slides.pptx`)
  assert.match(pptx.headers.get('content-disposition'), /^attachment; filename="checkout_talk_presentation\.pptx"$|^attachment; filename="checkout_architecture_presentation\.pptx"$/)
  // every form: asked for again each time, kept by nothing between, found by no search engine
  for (const [name, response] of Object.entries({ png, svg, pdf, pptx, card: await server.get(`${at}/card.png`) })) {
    assert.equal(response.headers.get('cache-control'), 'private, no-cache, no-transform', name)
    assert.equal(response.headers.get('cdn-cache-control'), 'no-store', name)
    assert.equal(response.headers.get('x-robots-tag'), 'noindex', name)
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer', name)
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff', name)
  }
  const inside = await words(await bytesOf(pptx))
  assert.match(inside, /<p:sldId [^>]*id="257"|slide2\.xml/, 'two slides')
  assert.ok(!inside.includes(SPOKEN), 'what the presenter says is not in it')
})

test('nothing a visitor gets names the owner, the slate\'s own address, a photo or the presenter\'s words', { skip }, async (t) => {
  const world = await makeLinksWorld(t)
  const server = await world.server()
  const link = await server.links.share(agent('owner', 'Secret Planner'), await world.slate())
  const all = []
  for (const path of ['', '/present', '/diagram.svg']) {
    const response = await server.get(`/s/${link._id}${path}`)
    all.push(JSON.stringify([...response.headers]), await response.text())
  }
  // what the player is sent, and the whole of what is kept
  all.push(JSON.stringify((await server.links.playing(link._id)).presentation))
  const [version] = await world.versions()
  assert.ok(!JSON.stringify(version).includes(SPOKEN))
  const said = all.join('\n')
  for (const secret of ['Ada', 'Lovelace', 'ada@example.test', 'Secret Planner', 'token-owner', '/canvas/', 'plan"', SPOKEN, PHOTO]) assert.ok(!said.includes(secret), `${secret} is not told`)
})

test('turning it off ends every form at the next request, on a second server too, also for a browser that kept the file', { skip }, async (t) => {
  const world = await makeLinksWorld(t)
  const [one, two] = [await world.server(), await world.server()]
  const link = await one.links.share(person('owner'), await world.slate())
  const at = `/s/${link._id}`
  const tags = {}
  for (const server of [one, two]) for (const path of ALL) {
    const response = await ready(server, at + path)
    assert.equal(response.status, 200, path)
    tags[path] = response.headers.get('etag')
    await response.arrayBuffer()
  }
  const again = await two.get(`${at}/diagram.png`, { headers: { 'if-none-match': tags['/diagram.png'] } })
  assert.equal(again.status, 304, 'while it is on, a kept file is good')
  assert.ok(world.kept.size >= 5)

  await one.links.turnOff(person('owner'), link._id)
  for (const server of [two, one]) for (const path of ALL) {
    const response = await server.get(at + path, { headers: tags[path] ? { 'if-none-match': tags[path] } : {} })
    assert.equal(response.status, 410, `${path} is off`)
    assert.match(response.headers.get('cache-control'), /no-store/)
    assert.match(await response.text(), /This link was turned off\./)
  }
  const plain = await two.get(`${at}/diagram.png`, { headers: { accept: 'image/*' } })
  assert.equal(await plain.text(), 'This link was turned off.\n')
  assert.equal(world.kept.size, 0, 'its files are gone from the store')
  assert.equal((await world.versions()).length, 0)
  const row = await world.link(link._id)
  assert.deepEqual(Object.keys(row).sort(), ['_id', 'offAt', 'offBy', 'on', 'ownerId', 'slateId'], 'ids only')

  const next = await one.links.share(person('owner'), await world.slate())
  assert.notEqual(next._id, link._id, 'sharing again is a new address')
  assert.equal((await two.get(at)).status, 410, 'the old one stays off')

  // after thirty days not even the ids
  world.clock = 31 * 24 * 60 * 60 * 1000
  await one.links.sweep()
  assert.deepEqual(await world.link(link._id), { _id: link._id, on: false })
  assert.equal((await two.get(at)).status, 410)
  assert.equal((await two.get(`/s/${next._id}`)).status, 200, 'the sweep touches no link that is on')
})

test('what is added after sharing is nowhere in it, until it is shared again', { skip }, async (t) => {
  const world = await makeLinksWorld(t)
  const server = await world.server()
  const link = await server.links.share(person('owner'), await world.slate())
  const before = sha(await bytesOf(await server.get(`/s/${link._id}/diagram.png`)))
  await world.db.collection('slates').updateOne({ shareId: 'plan' }, { $set: { 'nodes.1.options.text': LATER, 'options.name': LATER }, $inc: { revision: 1 } })
  await world.db.collection('slatePresentations').updateOne({ _id: 'deck1' }, { $set: { 'viewpoints.1.narrative': LATER, version: 4 } })
  for (const path of ['', '/present', '/diagram.svg']) assert.ok(!(await (await server.get(`/s/${link._id}${path}`)).text()).includes(LATER), path)
  const pptx = await ready(server, `/s/${link._id}/slides.pptx`)
  assert.ok(!(await words(await bytesOf(pptx))).includes(LATER), 'a file drawn later shows the slate as it was')
  assert.equal(sha(await bytesOf(await server.get(`/s/${link._id}/diagram.png`))), before)

  const updated = await server.links.share(person('owner'), await world.slate())
  assert.equal(updated._id, link._id, 'the address stays')
  assert.equal(updated.version, 2)
  const page = await (await server.get(`/s/${link._id}`)).text()
  assert.ok(page.includes(LATER))
  assert.notEqual(sha(await bytesOf(await server.get(`/s/${link._id}/diagram.png`))), before)
  assert.equal((await world.versions()).length, 1, 'the earlier version and its files are gone')
  assert.equal(world.kept.size, 3)
})

test('only the forms agreed to open, and a wrong address tells nothing', { skip }, async (t) => {
  const world = await makeLinksWorld(t)
  const server = await world.server()
  const link = await server.links.share(person('owner'), await world.slate(), { forms: ['png'] })
  assert.deepEqual(link.forms, ['view', 'png'])
  assert.equal((await server.get(`/s/${link._id}/diagram.png`)).status, 200)
  for (const path of ['/diagram.svg', '/diagram.pdf', '/slides.pptx', '/present', '/copy']) {
    const response = await server.get(`/s/${link._id}${path}`)
    assert.equal(response.status, 404, path)
    assert.match(await response.text(), /This link isn&#39;t available\./)
  }
  const page = await (await server.get(`/s/${link._id}`)).text()
  assert.ok(!/slides\.pptx|diagram\.pdf|\/present|\/copy/.test(page), 'and the page offers none of them')
  // guesses: nothing there, the slate's own ids, half an address
  const answers = new Set()
  for (const guess of [randomId(), 'plan', 'slate-1', link._id.slice(0, 21), `${link._id}A`, '%7B%22$ne%22:1%7D', '__proto__']) {
    const response = await server.get(`/s/${guess}`)
    assert.equal(response.status, 404, guess)
    answers.add(await response.text())
  }
  assert.equal(answers.size, 1, 'every wrong address reads the same')
  assert.match([...answers][0], /This link doesn&#39;t work\. Check that you copied all of it\./)
  assert.equal((await server.get(`/s/${link._id}/diagram.png/more`)).status, 404)
  assert.equal((await server.get('/elsewhere')).status, 200, 'other addresses are the app\'s')
})

test('a slate in the trash, a removed owner, or a class rule stops the link; bringing the slate back brings it back', { skip }, async (t) => {
  const world = await makeLinksWorld(t, { slates: [makeSlate({ projectId: 'p1' })] })
  const server = await world.server()
  const link = await server.links.share(person('owner'), await world.slate())
  const at = `/s/${link._id}`
  const status = async () => {
    const seen = new Set()
    for (const path of ['', '/diagram.png', '/card.png', '/present']) seen.add((await server.get(at + path)).status)
    assert.equal(seen.size, 1, 'every form says the same')
    return [...seen][0]
  }
  assert.equal(await status(), 200)
  const slate = await world.slate()
  await world.db.collection('slates').deleteOne({ _id: slate._id })
  assert.equal(await status(), 404, 'in the trash')
  await world.db.collection('slates').insertOne(slate)
  assert.equal(await status(), 200, 'restored')
  const users = world.db.collection('users')
  await users.updateOne({ _id: 'owner' }, { $set: { isDisabled: true } })
  assert.equal(await status(), 404, 'the account is turned off')
  await users.updateOne({ _id: 'owner' }, { $unset: { isDisabled: '' }, $set: { classroom: { student: true } } })
  assert.equal(await status(), 404, 'the owner is a student now')
  await users.updateOne({ _id: 'owner' }, { $unset: { classroom: '' } })
  world.archived.add('p1')
  assert.equal(await status(), 404, 'last term\'s class')
  world.archived.clear()
  world.on = false
  assert.equal(await status(), 404, 'shared links are turned off on this server')
  world.on = true
  assert.equal(await status(), 200)
})

test('a link stops when whoever made it is a student now, though the slate is somebody else\'s; the maker\'s account may be gone', { skip }, async (t) => {
  const world = await makeLinksWorld(t, { slates: [makeSlate({ projectId: 'p1' })] })
  const server = await world.server()
  world.roles = { manager: 'manager' }
  const link = await server.links.share(person('manager'), await world.slate())
  const status = async (path) => (await server.get(`/s/${link._id}${path}`)).status
  const users = world.db.collection('users')
  assert.equal(await status(''), 200)
  await users.updateOne({ _id: 'manager' }, { $set: { classroom: { student: true } } })
  for (const path of ['', '/present', '/diagram.png', '/card.png']) assert.equal(await status(path), 404, path)
  await users.updateOne({ _id: 'manager' }, { $unset: { classroom: '' } })
  assert.equal(await status(''), 200)
  await users.deleteOne({ _id: 'manager' })
  assert.equal(await status(''), 200, 'the owner\'s slate, the owner\'s link')
})

test('a link with an end date ends by itself', { skip }, async (t) => {
  const world = await makeLinksWorld(t)
  const server = await world.server()
  const day = 24 * 60 * 60 * 1000
  const link = await server.links.share(person('owner'), await world.slate(), { endsAt: new Date(world.now() + day).toISOString() })
  assert.equal((await server.get(`/s/${link._id}`)).status, 200)
  world.clock = 2 * day
  for (const path of ALL) {
    const response = await server.get(`/s/${link._id}${path}`)
    assert.equal(response.status, 410)
    assert.match(await response.text(), /This link has ended\./)
  }
  const next = await server.links.share(person('owner'), await world.slate())
  assert.notEqual(next._id, link._id)
  assert.equal((await server.get(`/s/${next._id}`)).status, 200)
  assert.match(await (await server.get(`/s/${link._id}`)).text(), /This link has ended\./)
  await assert.rejects(server.links.share(person('owner'), await world.slate(), { endsAt: '2020-01-01T00:00:00.000Z' }), { status: 400 })
})

test('who may share: the owner and a project\'s managers; never a viewer, an editor, a guest, a student, a past class or a course slate', { skip }, async (t) => {
  const world = await makeLinksWorld(t, {
    slates: [makeSlate({ projectId: 'p1' }), makeSlate({ _id: 'slate-2', shareId: 'theirs', userId: 'student' }), makeSlate({ _id: 'slate-3', shareId: 'draft', userId: 'guest' }),
      makeSlate({ _id: 'slate-4', shareId: 'course', options: { learn: { compiled: true } } })],
  })
  const server = await world.server()
  world.roles = { manager: 'manager', editor: 'editor' }
  const share = async (principal, shareId = 'plan') => server.links.share(principal, await world.slate(shareId))
  await assert.rejects(share(person('other')), { status: 403, code: 'forbidden' })
  await assert.rejects(share(agent('other')), { status: 403, code: 'forbidden' })
  await assert.rejects(share(person('editor')), { status: 403, code: 'forbidden' })
  await assert.rejects(share(person('student'), 'theirs'), { status: 403, code: 'classroom_blocked' })
  await assert.rejects(share(agent('student'), 'theirs'), { status: 403, code: 'classroom_blocked' })
  await assert.rejects(share(person('guest'), 'draft'), { status: 403, code: 'registration_required' })
  await assert.rejects(share(person('owner'), 'course'), { status: 409, code: 'course_slate' })
  world.archived.add('p1')
  await assert.rejects(share(person('owner')), { status: 409, code: 'read_only' })
  assert.equal(await world.db.collection('sharedLinks').countDocuments(), 0)
  assert.equal(world.kept.size, 0)
  world.archived.clear()
  const link = await share(person('manager'))
  await assert.rejects(server.links.turnOff(person('editor'), link._id), { status: 404 })
  await assert.rejects(server.links.turnOff(person('other'), link._id), { status: 404 })
  assert.equal((await server.get(`/s/${link._id}`)).status, 200)
  // taking it away is always open, in a past class too
  world.archived.add('p1')
  await server.links.turnOff(person('owner'), link._id)
  assert.equal((await server.get(`/s/${link._id}`)).status, 410)
})

test('a link turned off while it is being brought up to date stays off, and nothing is left behind', { skip }, async (t) => {
  const world = await makeLinksWorld(t)
  const server = await world.server()
  const link = await server.links.share(person('owner'), await world.slate())
  // the new version is drawn and kept, and the link goes off before it stands behind the address
  const versions = world.db.collection('sharedLinkVersions')
  world.whileKeeping = async () => {
    world.whileKeeping = null
    await server.links.turnOff(person('owner'), link._id)
  }
  await assert.rejects(server.links.share(person('owner'), await world.slate()), { status: 409, code: 'link_changed' })
  assert.equal((await server.get(`/s/${link._id}`)).status, 410)
  assert.equal(await versions.countDocuments(), 0)
  assert.equal(world.kept.size, 0)
  // two people at once: one link per slate, whoever comes second is told to look again
  const both = await Promise.allSettled([server.links.share(person('owner'), await world.slate()), (await world.server()).links.share(agent('owner'), await world.slate())])
  assert.equal(await world.db.collection('sharedLinks').countDocuments({ on: true }), 1)
  assert.ok(both.some((one) => one.status === 'fulfilled'))
  assert.equal(await versions.countDocuments(), 1)
  assert.equal(world.kept.size, 3)
})

/** One server's collection with one of its functions replaced: instead(own, ...what it was called with). */
const but = (collection, name, instead) => new Proxy(collection, {
  get: (target, key) => (key === name ? (...args) => instead((...given) => target[name](...given), ...args) : typeof target[key] === 'function' ? target[key].bind(target) : target[key]),
})

test('a server that stops half way through an update: the link shows its last whole version, and ten minutes later the next try goes through', { skip }, async (t) => {
  const world = await makeLinksWorld(t)
  const server = await world.server()
  const link = await server.links.share(person('owner'), await world.slate())
  const page = async () => (await server.get(`/s/${link._id}`)).text()
  const before = await page()
  const stops = await world.server({ collection: (name, own) => (name === 'sharedLinks' ? but(own, 'findOneAndUpdate', () => { throw new Error('THE SERVER STOPPED') }) : own) })
  await world.db.collection('slates').updateOne({ shareId: 'plan' }, { $set: { 'options.name': 'The new plan' }, $inc: { revision: 1 } })
  await assert.rejects(stops.links.share(person('owner'), await world.slate()), /THE SERVER STOPPED/)
  assert.equal((await world.versions()).length, 2, 'THE SETUP IS WRONG: nothing was left')
  assert.equal(await page(), before)
  assert.equal((await server.get(`/s/${link._id}/diagram.png`)).status, 200)
  // it may still be at work: not yet
  await assert.rejects(server.links.share(person('owner'), await world.slate()), { status: 409, code: 'link_changed' })
  assert.equal(await page(), before)
  world.clock += 10 * 60_000 + 1
  assert.equal((await server.links.share(person('owner'), await world.slate())).version, 2)
  assert.match(await page(), /The new plan/)
  const [only, ...more] = await world.versions()
  assert.deepEqual([only.version, more, world.kept.size], [2, [], 3], 'and nothing of the stopped one is left')
})

test('a server that only stood still finds its place taken: what the link shows by then stays whole', { skip }, async (t) => {
  const world = await makeLinksWorld(t)
  const server = await world.server()
  const link = await server.links.share(person('owner'), await world.slate())
  const slow = await world.server({ collection: (name, own) => (name === 'sharedLinkVersions' ? but(own, 'insertOne', async (insert, row) => {
    const done = await insert(row)
    if (row.version !== 2) return done
    world.clock += 10 * 60_000 + 1
    await server.links.share(person('owner'), await world.slate())
    return done
  }) : own) })
  await assert.rejects(slow.links.share(person('owner'), await world.slate()), { status: 409, code: 'link_changed' })
  assert.equal((await world.link(link._id)).version, 2)
  for (const path of ['', '/diagram.png']) assert.equal((await server.get(`/s/${link._id}${path}`)).status, 200, path)
  assert.deepEqual([(await world.versions()).length, world.kept.size], [1, 3])
})

test('a store that does not answer never keeps an address open; the daily sweep removes what was left', { skip }, async (t) => {
  const world = await makeLinksWorld(t)
  const server = await world.server()
  const link = await server.links.share(person('owner'), await world.slate())
  world.failStore = true
  await server.links.turnOff(person('owner'), link._id)
  assert.equal((await server.get(`/s/${link._id}/diagram.png`)).status, 410)
  assert.equal(world.kept.size, 3)
  world.failStore = false
  world.clock = 2 * 24 * 60 * 60 * 1000
  await server.links.sweep()
  assert.equal(world.kept.size, 0)
  assert.equal((await world.versions()).length, 0)
})

test('an older presentation that cannot be played is refused in words, and a slate without one is shared without it', { skip }, async (t) => {
  const world = await makeLinksWorld(t, { decks: [makeDeck({ viewpoints: [] })] })
  const server = await world.server()
  await assert.rejects(server.links.share(person('owner'), await world.slate()), { status: 409, message: /Press Present once/ })
  await world.db.collection('slatePresentations').deleteMany({})
  await assert.rejects(server.links.share(person('owner'), await world.slate(), { forms: ['present'] }), { status: 409, code: 'no_presentation' })
  const link = await server.links.share(person('owner'), await world.slate())
  assert.deepEqual(link.forms, ['view', 'png', 'svg', 'pdf'])
  assert.equal((await server.get(`/s/${link._id}/slides.pptx`)).status, 404)
  assert.ok(ORIGIN)
})

test('a link without its presentation sends none to the player, though its PowerPoint file is made from it', { skip }, async (t) => {
  const world = await makeLinksWorld(t)
  const server = await world.server()
  const { _id } = await server.links.share(person('owner'), await world.slate(), { forms: ['pptx'] })
  assert.ok((await world.versions())[0].deck, 'the version holds it, for the file')
  assert.equal(await server.links.playing(_id), null)
  assert.equal((await server.get(`/s/${_id}/present`)).status, 404)
  await server.links.share(person('owner'), await world.slate(), { forms: ['present'] })
  assert.equal((await server.links.playing(_id)).presentation.viewpoints.length, 2)
  await server.links.turnOff(person('owner'), _id)
  assert.equal(await server.links.playing(_id), null)
  assert.equal(await server.links.playing('plan'), null)
  // the app's own method asks the same (server/shared-links/meteor.js)
  assert.match(readFileSync('web/app/server/shared-links/meteor.js', 'utf8'), /export async function forPlayer\(linkId\) \{\n  const opened = await sharedLinks\.playing\(linkId\)\n  return opened && \{ presentation: opened\.presentation,/)
})

test("the store's own address serves no file of a shared link", async () => {
  const asked = []
  const read = async (key) => { asked.push(key); return { bytes: Buffer.from('x') } }
  for (const ext of ['png', 'svg', 'pdf', 'pptx']) assert.equal(await servedFromStore(`shared/${randomId(32)}.${ext}`, read), null, ext)
  assert.deepEqual(asked, [], 'nothing is even read')
  assert.ok(await servedFromStore('2026/12/22/u_owner000000000001_abc.png', read))
  assert.match(readFileSync('web/app/server/sbImages.js', 'utf8'), /app\.get\(STORED_FILE_ROUTE, async \(req, res\) => \{\n  try \{\n    const file = await servedFromStore\(req\.params\[0\], readDatabaseFile\)\n    if \(!file\) return res\.status\(404\)/)
})

const many = (count, text = (i) => `Service ${i} handles its part of the checkout`) => makeSlate({ nodes: Array.from({ length: count }, (_, i) => note(`n${i}`, text(i), (i % 25) * 220, Math.floor(i / 25) * 140)) })

test('large slates: 300 and 2,000 notes, with every form and every note in the copy; the question and the link say what is not drawn', { skip }, async (t) => {
  const world = await makeLinksWorld(t, { decks: [] })
  const server = await world.server()
  for (const count of [300, 2000]) {
    await world.db.collection('slates').deleteMany({})
    await world.db.collection('slates').insertOne({ ...many(count), _id: `slate-${count}` })
    const link = await server.links.share(person('owner'), await world.slate())
    assert.deepEqual(link.forms, ['view', 'png', 'svg', 'pdf'], String(count))
    const { files, slate, leftOut = [] } = (await world.versions()).find((row) => row.linkId === link._id)
    assert.equal(JSON.parse(slate).nodes.length, count)
    const { say } = await server.links.ask(agent('owner'), await world.slate(), {})
    assert.deepEqual([/show only 1,500 of 2,000 notes/.test(say), leftOut], count > 1500 ? [true, ['Only the first 1500 notes are drawn.']] : [false, []])
    assert.ok(files.png.width * files.png.height <= 36e6 * 1.01)
    assert.ok(Math.max(files.card.width, files.card.height) <= 1200)
    const pdf = await ready(server, `/s/${link._id}/diagram.pdf`)
    assert.equal(pdf.status, 200)
  }
})

test('a note a board shows only once it is answered is in no form of the link, and the question says so, answered or not', { skip }, async (t) => {
  const board = (laneId) => ({ version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'Chip', laneId }],
    quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
    behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'p', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['b'] }] } })
  const boards = (laneId) => ({ b2: { model: { kind: 'workshop', workshop: board(laneId) }, origin: { x: 0, y: 3000 } } })
  const slate = makeSlate({ boards: boards('tray') })
  slate.nodes[1].options.text = 'Fortytwo'
  const world = await makeLinksWorld(t, { slates: [slate], decks: [] })
  const server = await world.server()
  const seen = async (link) => {
    const [version] = await world.versions()
    const svg = await (await server.get(`/s/${link._id}/diagram.svg`)).text()
    // (the SVG's letters are outlines: which notes are drawn in it is what can be read)
    return [...[await (await server.get(`/s/${link._id}`)).text(), version.slate, version.picture].map((text) => text.includes('Fortytwo')), svg.includes('data-note="b"')]
  }
  assert.match((await server.links.plan(person('owner'), await world.slate())).say, /1 note that a board shows only once it is answered is left out\./)
  assert.deepEqual(await seen(await server.links.share(person('owner'), await world.slate())), [false, false, false, false])
  await world.db.collection('slates').updateOne({ _id: slate._id }, { $set: { boards: boards('yes') }, $inc: { revision: 1 } })
  // (the board may be cleared again, and the link lasts)
  assert.match((await server.links.plan(person('owner'), await world.slate())).say, /1 note that a board shows only once it is answered is left out\./)
  assert.deepEqual(await seen(await server.links.share(person('owner'), await world.slate())), [false, false, false, false])
})

test('a slate too large for one of the files: the small picture is made from the PNG, the SVG is left out unless it was asked for', { skip }, async (t) => {
  const world = await makeLinksWorld(t, { decks: [] })
  const plain = await world.server()
  const { content } = await plain.links.plan(person('owner'), await world.slate())
  const png = await sharp({ create: { width: 2400, height: 1000, channels: 4, background: '#336699' } }).png().toBuffer()
  let asked = 0
  const onlyFirst = async () => { asked += 1; if (asked > 1) throw new SvgRenderError('too-large', 'too large'); return { png, width: 2400, height: 1000 } }
  const drawn = []
  await createDrawNow({ render: onlyFirst })(person('owner'), content, ['view', 'png'], async (made) => { drawn.push(made) })
  assert.deepEqual(drawn.map(({ form, width, height }) => [form, width, height]), [['png', 2400, 1000], ['card', 1200, 500]])
  const never = async () => { throw new SvgRenderError('too-large', 'too large') }
  await assert.rejects(createDrawNow({ render: never })(person('owner'), content, ['view'], async () => {}), { status: 413, code: 'too_large', message: /Put the part you want to share on a slate of its own/ })

  const file = async (picture, how) => { if (how.format === 'svg') throw new ExportError(413, 'too_large', 'too large'); return exportSlateFile(picture, how) }
  const server = await world.server({ draw: { file } })
  await assert.rejects(server.links.share(person('owner'), await world.slate(), { forms: ['png', 'svg'] }), { status: 413, code: 'too_large', message: 'This slate is too large for an SVG. Share it without the SVG.' })
  assert.equal(world.kept.size, 0)
  const link = await server.links.share(person('owner'), await world.slate())
  assert.deepEqual(link.forms, ['view', 'png', 'pdf'])
  assert.equal((await server.get(`/s/${link._id}/diagram.svg`)).status, 404)
})

test('each file of a new link is in the store before the next is drawn, and none is held after that', { skip }, async (t) => {
  const world = await makeLinksWorld(t, { decks: [] })
  const order = []
  const file = async (picture, how) => { order.push(`${how.format} drawn, ${world.kept.size} kept`); return exportSlateFile(picture, how) }
  const server = await world.server({ draw: { file } })
  const link = await server.links.share(person('owner'), await world.slate())
  assert.deepEqual(order, ['png drawn, 0 kept', 'svg drawn, 2 kept'])
  assert.deepEqual((await world.versions()).map(({ _id, files }) => [_id, Object.keys(files)]), [[`${link._id}:1`, ['png', 'card', 'svg']]])
  // a server that stops while it draws the last: the address stays as it was, and the sweep takes what was kept
  let letGo
  const stopped = await world.server({ draw: { file: async (picture, how) => (how.format === 'svg' ? new Promise((resolve, reject) => { letGo = reject }) : file(picture, how)) } })
  const never = stopped.links.share(person('owner'), await world.slate())
  while (!letGo) await new Promise((resolve) => { setTimeout(resolve, 20) })
  assert.equal(world.kept.size, 5)
  world.clock = 2 * 24 * 60 * 60 * 1000
  await server.links.sweep()
  assert.equal(world.kept.size, 3)
  for (const path of ['', '/diagram.png', '/diagram.svg', '/card.png']) assert.equal((await server.get(`/s/${link._id}${path}`)).status, 200, path)
  letGo(new Error('stopped'))
  await assert.rejects(never)
  assert.equal(world.kept.size, 3)
  assert.equal((await world.versions()).length, 1)
})

test('a large slate\'s SVG is made when somebody first asks for it, once, and is offered no more where it can never be made', { skip }, async (t) => {
  const world = await makeLinksWorld(t, { decks: [] })
  const drawn = []
  const file = async (picture, how) => { drawn.push(how.format); return exportSlateFile(picture, how) }
  const server = await world.server({ draw: { file, svgNow: 10 } })
  const link = await server.links.share(person('owner'), await world.slate(), { forms: ['png', 'svg'] })
  assert.deepEqual([link.forms, drawn, world.kept.size, world.drawings], [['view', 'png', 'svg'], ['png'], 2, 0])
  const offered = async () => [...(await (await server.get(`/s/${link._id}`)).text()).matchAll(/data-file="(\w+)"/g)].map(([, form]) => form)
  assert.deepEqual(await offered(), ['png', 'svg'])
  const asked = await Promise.all([1, 2, 3].map(() => server.get(`/s/${link._id}/diagram.svg`)))
  const last = await server.get(`/s/${link._id}/diagram.svg`)
  for (const response of asked) assert.ok([200, 202].includes(response.status))
  assert.equal(last.status, 200)
  assert.equal(last.headers.get('content-type'), 'image/svg+xml')
  assert.match(await last.text(), /data-note="b"/)
  assert.deepEqual([world.drawings, world.kept.size], [1, 3])
  // turned off, the file goes with the rest
  await server.links.turnOff(person('owner'), link._id)
  assert.equal((await server.get(`/s/${link._id}/diagram.svg`)).status, 410)
  assert.equal(world.kept.size, 0)

  const other = await world.server({ draw: { file, svgNow: 10 }, files: { draw: async () => { throw new ExportError(413, 'too_large', 'too large') } } })
  const large = await other.links.share(person('owner'), await world.slate())
  assert.deepEqual(await other.links.notMade(large), { never: [], unsure: ['svg'], leftOut: [PHOTO_LEFT_OUT] })
  assert.equal((await other.get(`/s/${large._id}/diagram.svg`)).status, 413)
  assert.deepEqual(await other.links.notMade(large), { never: ['svg'], unsure: [], leftOut: [PHOTO_LEFT_OUT] })
  assert.ok(!(await (await other.get(`/s/${large._id}`)).text()).includes('data-file="svg"'))
})

test('a small slate\'s SVG is made with its link, a slate of a thousand notes waits for somebody to ask', async () => {
  const slate = async (count) => { const own = makeSlate(); own.nodes = Array.from({ length: count }, (_, i) => note(`n${i}`, `Service ${i} handles its part of the checkout and tells the ledger`, 100 + (i % 40) * 200, 100 + Math.floor(i / 40) * 140)); return JSON.stringify(await slatePicture(drawnSlate(own))).length }
  const [few, many] = [await slate(200), await slate(1000)]
  assert.ok(few <= SVG_NOW, String(few))
  assert.ok(many > SVG_NOW, String(many))
})

test('the question is worked out once for a slate that did not change, and again for one that did', { skip }, async (t) => {
  const world = await makeLinksWorld(t)
  let read = 0
  const server = await world.server({ plain: async (slate) => { read += 1; return slate } })
  const me = person('owner')
  const first = await server.links.ask(me, await world.slate(), {})
  const { edit, say } = await server.links.plan(me, await world.slate(), {})
  assert.deepEqual(first, { edit, say })
  read = 0
  assert.deepEqual(await server.links.ask(me, await world.slate(), {}), first)
  assert.equal(read, 0)
  // another choice is another question about the same slate
  assert.notEqual((await server.links.ask(me, await world.slate(), { forms: ['png'] })).edit, first.edit)
  // saved since: one photo more, another name
  await world.db.collection('slates').updateOne({ shareId: 'plan' }, { $set: { 'nodes.1.options.image': PHOTO, 'options.name': 'Payments plan', revision: 8 } })
  read = 0
  const later = await server.links.ask(me, await world.slate(), {})
  assert.equal(read, 1)
  assert.match(later.say, /Payments plan/)
  assert.notEqual(later.edit, first.edit)
  assert.equal(later.say, (await server.links.plan(me, await world.slate(), {})).say)
  // the link is made of the slate as it is, never of what was kept for the question
  read = 0
  await server.links.share(me, await world.slate())
  assert.equal(read, 1)
  // a slate with no count of its saves is read every time, and nobody else's question is answered from it
  await world.db.collection('slates').updateOne({ shareId: 'plan' }, { $unset: { revision: '' } })
  read = 0
  for (let i = 0; i < 2; i += 1) await server.links.ask(me, await world.slate(), {})
  assert.equal(read, 2)
  await assert.rejects(server.links.ask(person('other'), await world.slate(), {}), { status: 403 })
})

test('asked again within the ten minutes, the question is about the slate and the presentation as they are now', { skip }, async (t) => {
  const world = await makeLinksWorld(t)
  const server = await world.server()
  const me = person('owner')
  const say = async () => (await server.links.ask(me, await world.slate(), {})).say
  const slates = world.db.collection('slates')
  assert.match(await say(), /One note's photo is left out/)
  // the slate: only its count of saves tells that a second photo came (its name, its time and its presentation are the same)
  await slates.updateOne({ shareId: 'plan' }, { $set: { 'nodes.1.options.image': PHOTO }, $inc: { revision: 1 } })
  assert.match(await say(), /The photos on 2 notes are left out/)
  // the presentation: a newer one goes over a slate that did not change, and its own notes are asked about
  await world.db.collection('slatePresentations').insertOne(makeDeck({ _id: 'deck2', version: 4, viewpoints: [{ nodeIds: ['a'], layout: 'overview', kicker: 'Only', narrative: 'One step' }] }))
  let read = 0
  const other = await world.server({ plain: async (slate) => { read += 1; return slate } })
  await other.links.ask(me, await world.slate(), {})
  await other.links.ask(me, await world.slate(), {})
  assert.equal(read, 1)
  await world.db.collection('slatePresentations').insertOne(makeDeck({ _id: 'deck3', version: 5 }))
  await other.links.ask(me, await world.slate(), {})
  assert.equal(read, 2, 'another presentation is worked out anew')
  // nothing else changed, and it is known again
  await other.links.ask(me, await world.slate(), {})
  assert.equal(read, 2)
})

test('a file that can never be made is not tried again, and says so', { skip }, async (t) => {
  const world = await makeLinksWorld(t)
  let drawn = 0
  const server = await world.server({ files: { draw: async () => { drawn += 1; throw new ExportError(413, 'too_large', 'too large') } } })
  const { _id } = await server.links.share(person('owner'), await world.slate())
  for (let i = 0; i < 3; i += 1) {
    const response = await server.get(`/s/${_id}/diagram.pdf`)
    assert.equal(response.status, 413)
    assert.match(await response.text(), /This slate is too large for this file/)
  }
  world.clock = 24 * 60 * 60 * 1000
  assert.equal((await server.get(`/s/${_id}/diagram.pdf`)).status, 413)
  assert.equal(drawn, 1)
  // nor is it offered any more: the PowerPoint nobody asked for yet still is
  const offered = async () => [...(await (await server.get(`/s/${_id}`)).text()).matchAll(/data-file="(\w+)"/g)].map(([, form]) => form)
  assert.deepEqual(await offered(), ['png', 'svg', 'pptx'])
  assert.equal((await server.get(`/s/${_id}/slides.pptx`)).status, 413)
  world.clock += 60_000
  assert.deepEqual(await offered(), ['png', 'svg'])
  // shared again, the slate may be smaller: every file is asked for anew
  await server.links.share(person('owner'), await world.slate())
  assert.deepEqual(await offered(), ['png', 'svg', 'pdf', 'pptx'])
})

test('plain words on a slate (a note whose box is see-through) are in every picture of the link', { skip }, async (t) => {
  const world = await makeLinksWorld(t, { decks: [], slates: [makeSlate({ nodes: [note('t', 'Read me', 0, 0, { opacity: 0, fontSize: 60, width: 400, height: 160, foregroundColor: '#000000' })] })] })
  const server = await world.server()
  const { _id } = await server.links.share(person('owner'), await world.slate())
  for (const form of ['diagram.png', 'card.png', 'diagram.svg']) {
    const { data } = await sharp(await bytesOf(await server.get(`/s/${_id}/${form}`))).flatten({ background: '#fff' }).greyscale().raw().toBuffer({ resolveWithObject: true })
    assert.ok(data.filter((value) => value < 60).length > 200, `${form} shows the words`)
  }
})
