// What becomes of a shared link when its slate is deleted for good, its account goes or the slate changes hands, and the
// pictures its maker's browser may put over the server's. (server/shared-links/core.mjs)
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/shared-links-life.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createHeldSlates } from '../web/app/server/roster/held-slates.mjs'
import { LINK_STAYS, sharedLinkSource, withLink } from '../web/app/server/shared-links/review.mjs'
import { exportSlateFile } from '../web/app/server/common/slate-export.mjs'
import { slatePicture } from '../web/app/server/common/slate-picture.mjs'
import { mongoUnavailable } from './rooms-mongo.mjs'
import { agent, makeLinksWorld, makeSlate, note, person } from './shared-links-world.mjs'

const skip = mongoUnavailable()
const gone = { status: 404 }

async function shared(t, by = person('owner')) {
  const world = await makeLinksWorld(t)
  const server = await world.server()
  const link = await server.links.share(by, await world.slate())
  const status = async (path = '') => (await server.get(`/s/${link._id}${path}`)).status
  assert.equal(await status(), 200)
  assert.ok(world.kept.size > 0)
  return { world, server, link, status }
}

test('a slate deleted for good: every form is off, the files and the kept copy are gone, and the row says only that', { skip }, async (t) => {
  const { world, server, link, status } = await shared(t)
  const slate = await world.slate()
  await world.db.collection('slates').deleteOne({ _id: slate._id })
  await server.links.slatesRemoved([slate._id])
  for (const path of ['', '/diagram.png', '/card.png', '/slides.pptx', '/present']) assert.equal(await status(path), 410, path)
  assert.equal(world.kept.size, 0)
  assert.deepEqual(await world.versions(), [])
  const row = await world.link(link._id)
  assert.equal(row.on, false)
  const text = JSON.stringify(row)
  for (const word of ['owner', 'Ada', slate._id, 'plan']) assert.equal(text.includes(`"${word}"`), false, `${word} is not kept: ${text}`)
})

test('an account that is removed takes its links with it, and its name out of the links it made for others', { skip }, async (t) => {
  const { world, server, link, status } = await shared(t)
  await world.db.collection('slates').deleteOne({ _id: link.slateId })
  await server.links.accountRemoved('owner')
  assert.equal(await status(), 410)
  assert.equal(world.kept.size, 0)
  assert.doesNotMatch(JSON.stringify(await world.link(link._id)), /owner"|Ada/)
})

test('a slate somebody else owns now keeps its link: the new owner sees it, the one who left is not named', { skip }, async (t) => {
  const { world, server, link, status } = await shared(t)
  await world.db.collection('slates').updateOne({ _id: link.slateId }, { $set: { userId: 'other' } })
  await server.links.accountRemoved('owner')
  assert.equal(await status(), 200)
  const row = await world.link(link._id)
  assert.equal(row.ownerId, 'other')
  assert.doesNotMatch(JSON.stringify(row), /"owner"|Ada/)
  assert.deepEqual((await server.links.mine(person('other'))).map(({ row: mine }) => mine._id), [link._id])
  assert.deepEqual(await server.links.mine(person('owner')), [])
  await server.links.turnOff(person('other'), link._id)
  assert.equal(await status(), 410)
})

// a class (project p1) whose teacher left the school's roster, as a sync settles it (roster/service.mjs settleHeldSlates)
const CLASS = { _id: 'class1', projectId: 'p1', connectionId: 'conn1' }
const heldOf = (world, server, { now = () => new Date(world.now()), endSharedLinks = (held) => server.links.endHeld(held) } = {}) => createHeldSlates({
  slates: world.db.collection('slates'), slateTrash: world.db.collection('slateTrash'), slateAccess: world.db.collection('slateAccess'),
  presentations: world.db.collection('slatePresentations'), projects: world.db.collection('projects'), endSharedLinks, now,
})
// gone: who left the roster by now; to: who has the class
async function teacherLeft(world, server, { to = 'other', gone = ['owner'], ...options } = {}) {
  const held = heldOf(world, server, options)
  await held.settle(CLASS, { to, left: async (id) => gone.includes(id), hasClass: async (id) => id === to, seen: await held.survey([CLASS], new Set(gone)) })
}
async function classWorld(t) {
  const world = await makeLinksWorld(t, { slates: [
    makeSlate({ projectId: 'p1' }), makeSlate({ _id: 'slate-2', shareId: 'trashed', projectId: 'p1' }), makeSlate({ _id: 'slate-3', shareId: 'outside' }), makeSlate({ _id: 'slate-4', shareId: 'by-manager', projectId: 'p1' }),
  ] })
  await world.db.collection('projects').insertOne({ _id: 'p1', rootId: 'p1' })
  await world.db.collection('slateAccess').insertOne({ _id: 'slate-1', slateId: 'slate-1', userId: null, owningUserId: 'owner', type: 'unlisted', accessKey: 'k' })
  await world.db.collection('slatePresentations').updateOne({ _id: 'deck1' }, { $set: { isPublished: true } })
  world.roles = { manager: 'manager' }
  const server = await world.server()
  const links = {}
  for (const shareId of ['plan', 'trashed', 'outside']) links[shareId] = await server.links.share(person('owner'), await world.slate(shareId))
  links['by-manager'] = await server.links.share(person('manager'), await world.slate('by-manager'))
  // one of them waits in the trash (trash/core.mjs put)
  const slate = await world.slate('trashed')
  await world.db.collection('slates').deleteOne({ _id: slate._id })
  await world.db.collection('slateTrash').insertOne({ _id: slate._id, shareId: slate.shareId, userId: slate.userId, projectId: slate.projectId, slate })
  const status = async (shareId, path = '') => (await server.get(`/s/${links[shareId]._id}${path}`)).status
  return { world, server, links, status }
}
const FORMS_OF = ['', '/present', '/diagram.png', '/card.png', '/diagram.svg', '/diagram.pdf', '/slides.pptx']

test('a teacher who left the school\'s roster: the links to the class slates held for them end with the invitations, in the trash too', { skip }, async (t) => {
  const { world, server, links, status } = await classWorld(t)
  for (const path of FORMS_OF) assert.ok([200, 202].includes(await status('plan', path)), path)
  await teacherLeft(world, server)
  assert.equal(await world.db.collection('slateAccess').countDocuments({}), 0)
  assert.equal((await world.db.collection('slatePresentations').findOne({ _id: 'deck1' })).isPublished, false)
  for (const shareId of ['plan', 'by-manager']) for (const path of FORMS_OF) assert.equal(await status(shareId, path), 410, `${shareId}${path}`)
  // brought back from the trash by whoever has the class, its old link stays off
  const row = await world.db.collection('slateTrash').findOne({ _id: 'slate-2' })
  assert.deepEqual([row.userId, row.heldOwnerId], ['other', 'owner'])
  await world.db.collection('slates').insertOne(row.slate)
  assert.equal(await status('trashed'), 410)
  assert.equal(await status('outside'), 200, 'a slate of theirs outside the class is as it was')
  assert.deepEqual((await world.versions()).map((version) => version.linkId), [links.outside._id], 'what the others showed is gone')
  assert.equal(world.kept.size, 3)
  assert.equal((await world.slate()).held.options.sharedLink, true, 'whoever has the class is told that its link stopped')
  // theirs to share again; the next sync leaves that alone, and so does the teacher's coming back
  world.clock += 60_000
  const again = await server.links.share(person('other'), await world.slate())
  await teacherLeft(world, server)
  assert.equal((await server.get(`/s/${again._id}`)).status, 200)
})

test('from the moment the slate changes hands its link opens nothing, though the sync stopped before it was closed', { skip }, async (t) => {
  const { world, server, links, status } = await classWorld(t)
  const stopped = async () => { throw new Error('the server stopped') }
  await assert.rejects(teacherLeft(world, server, { endSharedLinks: stopped }), /stopped/)
  assert.equal((await world.link(links.plan._id)).on, true)
  for (const path of FORMS_OF) assert.equal(await status('plan', path), 404, path)
  assert.equal(await server.links.playing(links.plan._id), null)
  await teacherLeft(world, server)
  assert.equal(await status('plan'), 410, 'the next sync closes it')
  // an old link of a slate that had changed hands before: it says another owner, and ends all the same
  const second = await classWorld(t)
  await second.world.db.collection('sharedLinks').updateOne({ _id: second.links.plan._id }, { $set: { ownerId: 'somebody-before' } })
  await teacherLeft(second.world, second.server)
  assert.equal(await second.status('plan'), 410)
})

test('the teacher the class slates were held for deletes their account: their links end, and stay ended where nobody is named', { skip }, async (t) => {
  const { world, server, links, status } = await classWorld(t)
  // held, and the server stopped before a link was closed
  await assert.rejects(teacherLeft(world, server, { endSharedLinks: async () => { throw new Error('the server stopped') } }), /stopped/)
  // nobody is named any more, and the link not closed yet: it opens nothing
  await world.db.collection('slates').updateOne({ _id: 'slate-1' }, { $set: { heldOwnerId: null } })
  assert.equal((await world.link(links.plan._id)).on, true)
  for (const path of FORMS_OF) assert.equal(await status('plan', path), 404, path)
  await world.db.collection('slates').updateOne({ _id: 'slate-1' }, { $set: { heldOwnerId: 'owner' } })
  assert.ok(await heldOf(world, server).forgetOwner('owner') > 0)
  assert.equal((await world.slate()).heldOwnerId, null)
  for (const shareId of ['plan', 'trashed']) assert.equal(await status(shareId), 410, shareId)
  // whoever has the class shares it again
  world.clock += 60_000
  const again = await server.links.share(person('other'), await world.slate())
  assert.equal((await server.get(`/s/${again._id}`)).status, 200)
})

// what the second teacher shared of the held slate: a link for anyone, an invitation, the slate made public, a presentation
async function sharedBySecond(world, server) {
  const link = await server.links.share(person('other'), await world.slate())
  await world.db.collection('slates').updateOne({ _id: 'slate-1' }, { $set: { 'options.isPublic': true, 'options.isPrivate': false } })
  await world.db.collection('slateAccess').insertMany([
    { _id: 'slate-1', slateId: 'slate-1', userId: null, owningUserId: 'other', type: 'public', accessKey: 'k2' },
    { _id: 'named', slateId: 'slate-1', userId: 'editor', owningUserId: 'other', type: 'public', slateAccessPermissionId: 'EDIT' },
  ])
  await world.db.collection('slatePresentations').insertOne({ _id: 'deck2', slateShareId: 'plan', userId: 'other', isPublished: true, viewpoints: [] })
  return link
}
async function nothingOpens(world, server, link) {
  for (const path of FORMS_OF) assert.equal((await server.get(`/s/${link._id}${path}`)).status, 410, path)
  const grants = await world.db.collection('slateAccess').find({ slateId: 'slate-1' }).toArray()
  assert.deepEqual(grants.map((one) => [one._id, one.type]), [['named', 'private']], 'the invitation is gone, a name stays as a private one')
  assert.equal((await world.db.collection('slatePresentations').findOne({ _id: 'deck2' })).isPublished, false)
  const { options, held } = await world.slate()
  assert.deepEqual([options.isPublic, options.isPrivate], [false, true])
  return held
}

test('the teacher who had the class after them leaves the roster too: what they shared of the held slate ends before it goes on', { skip }, async (t) => {
  const { world, server } = await classWorld(t)
  await teacherLeft(world, server)
  world.clock += 60_000
  const link = await sharedBySecond(world, server)
  // a third teacher has the class; the second is still on the roster: what they shared stays
  await teacherLeft(world, server, { to: 'manager' })
  assert.equal((await world.slate()).userId, 'manager')
  assert.equal((await server.get(`/s/${link._id}`)).status, 200)
  assert.ok(await world.db.collection('slateAccess').findOne({ _id: 'slate-1' }))
  // now they leave as well, though the slate is no longer with them
  await teacherLeft(world, server, { to: 'manager', gone: ['owner', 'other'] })
  const held = await nothingOpens(world, server, link)
  assert.deepEqual([held.options.isPublic, held.options.sharedLink], [true, true], 'whoever has the class is told')
  // what the third teacher shares is theirs, and the next sync leaves it alone
  world.clock += 60_000
  const third = await server.links.share(person('manager'), await world.slate())
  await teacherLeft(world, server, { to: 'manager', gone: ['owner', 'other'] })
  assert.equal((await server.get(`/s/${third._id}`)).status, 200)
})

test('they leave while they have the class, and the first teacher is back: the slate returns without what the second opened', { skip }, async (t) => {
  for (const [to, gone] of [['manager', ['owner', 'other']], ['owner', ['other']]]) {
    const { world, server } = await classWorld(t)
    await teacherLeft(world, server)
    world.clock += 60_000
    const link = await sharedBySecond(world, server)
    await teacherLeft(world, server, { to, gone })
    await nothingOpens(world, server, link)
    const { userId, heldOwnerId } = await world.slate()
    assert.deepEqual([userId, heldOwnerId], to === 'owner' ? ['owner', undefined] : ['manager', 'owner'])
  }
})

test('the account that only held a class slate goes: what it shared of it ends, and the slate waits for the next sync', { skip }, async (t) => {
  const { world, server } = await classWorld(t)
  await teacherLeft(world, server)
  world.clock += 60_000
  const link = await sharedBySecond(world, server)
  assert.equal(await heldOf(world, server).release('other', () => 'rosterholder-conn1'), 2)
  await nothingOpens(world, server, link)
  await server.links.accountRemoved('other')
  await teacherLeft(world, server, { to: 'manager' })
  assert.equal((await world.slate()).userId, 'manager')
  assert.equal((await server.get(`/s/${link._id}`)).status, 410)
  // the app gives the account's removal the same end of a link as the roster's
  assert.match(readFileSync('web/app/server/shared-links/meteor.js', 'utf8'), /endHeldLinksWith\(sharedLinks\.endHeld\)/)
  assert.match(readFileSync('web/app/server/roster/held-slates-meteor.js', 'utf8'), /endSharedLinks: \(rows\) => endSharedLinks\?\.\(rows\)/)
})

test('the school roster ends them with the app\'s own shared links', () => {
  assert.match(readFileSync('web/app/server/roster/meteor.js', 'utf8'), /endSharedLinks: \(held\) => sharedLinks\.endHeld\(held\)/)
  assert.match(readFileSync('web/app/server/roster/service.mjs', 'utf8'), /createHeldSlates\(\{[^\n]*endSharedLinks: io\.endSharedLinks/)
})

test('pictures from the maker\'s own browser: only theirs, only for that version, and an SVG is made safe first', { skip }, async (t) => {
  const { world, server, link } = await shared(t)
  const at = `/s/${link._id}/diagram.svg`
  const hostile = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" onload="alert(1)"><script>alert(2)</script><rect width="10" height="10" fill="#123456"/></svg>'
  const pictures = [{ form: 'svg', bytes: Buffer.from(hostile) }]
  const drawn = { drawnFrom: (await world.slate()).options.id }
  const before = await (await server.get(at)).text()
  for (const [who, version] of [[person('other'), link.version], [agent('owner'), link.version], [person('owner'), link.version + 1], [null, link.version]])
    await assert.rejects(server.links.putPictures(who, link._id, version, pictures, drawn), gone)
  await assert.rejects(server.links.putPictures(person('owner'), { $ne: null }, link.version, pictures, drawn), gone)
  for (const other of [undefined, {}, { drawnFrom: 'another-slate' }])
    await assert.rejects(server.links.putPictures(person('owner'), link._id, link.version, pictures, other), (error) => error.code === 'another_slate')
  assert.equal(await (await server.get(at)).text(), before)
  await server.links.putPictures(person('owner'), link._id, link.version, pictures, drawn)
  const now = await (await server.get(at)).text()
  assert.match(now, /#123456/)
  assert.doesNotMatch(now, /script|onload|alert/)
  await server.links.turnOff(person('owner'), link._id)
  await assert.rejects(server.links.putPictures(person('owner'), link._id, link.version, pictures, drawn), gone)
  assert.equal(world.kept.size, 0)
  // an agent's link takes nobody's pictures: its maker's browser drew none
  const agents = await server.links.share(agent('owner'), await world.slate())
  await assert.rejects(server.links.putPictures(person('owner'), agents._id, agents.version, pictures, drawn), gone)
})

test("what the server's drawing leaves out is said in the exports' own words, until the maker's own pictures stand", { skip }, async (t) => {
  const notes = [note('a', 'Checkout', 100, 100, { elevation: 'e3' }), note('b', 'Payments', 420)]
  const world = await makeLinksWorld(t, { slates: [{ ...makeSlate(), nodes: notes }] })
  const server = await world.server()
  const slate = await world.slate()
  const saying = async (row) => (await server.links.notMade(row)).leftOut
  const words = (await exportSlateFile(await slatePicture(slate), { format: 'png' })).warnings.filter((said) => /shadows/.test(said))
  assert.equal(words.length, 1)
  const link = await server.links.share(person('owner'), slate, { forms: ['view', 'png', 'svg', 'pdf'] })
  assert.deepEqual(await saying(link), words)
  await server.links.putPictures(person('owner'), link._id, link.version, [{ form: 'png', bytes: Buffer.from('a picture'), width: 7, height: 3 }], { drawnFrom: slate.options.id })
  assert.deepEqual(await saying(link), [`SVG and PDF: ${words[0]}`])
  // an agent's link: only the server draws
  const agents = await server.links.share(agent('owner'), slate, { forms: ['view', 'png'] })
  assert.deepEqual(await saying(agents), words)
  // and once every file is the app's own, nothing is left out
  const mine = await server.links.share(person('owner'), slate, { forms: ['view', 'png'] })
  await server.links.putPictures(person('owner'), mine._id, mine.version, [{ form: 'png', bytes: Buffer.from('a picture'), width: 7, height: 3 }], { drawnFrom: slate.options.id })
  assert.deepEqual(await saying(mine), [])
})

test('a picture drawn from a slate somebody changed after the yes is not taken; a save that shows nothing new is no change', { skip }, async (t) => {
  const { world, server, link } = await shared(t)
  const slates = world.db.collection('slates')
  const drawn = { drawnFrom: (await world.slate()).options.id }
  const put = (row, name) => server.links.putPictures(person('owner'), row._id, row.version, [{ form: 'png', bytes: Buffer.from(name), width: 7, height: 3 }], drawn)
  const shown = async () => Buffer.from(await (await server.get(`/s/${link._id}/diagram.png`)).arrayBuffer()).toString('latin1')
  // the slate opened on another screen: its window is saved, and nothing a link shows changed
  const { revision = 0 } = await world.slate()
  await slates.updateOne({ shareId: 'plan' }, { $set: { revision: revision + 1, recentTouches: [{ revision: revision + 1, fields: ['options.viewPort'] }] } })
  await put(link, 'as agreed')
  assert.equal(await shown(), 'as agreed')
  // a teammate writes a note a moment later
  await slates.updateOne({ shareId: 'plan' }, { $set: { revision: revision + 2, recentTouches: [{ revision: revision + 2, nodeIds: ['a'], fields: ['nodes'] }] } })
  await assert.rejects(put(link, 'with what nobody agreed to'), { status: 409, code: 'slate_changed' })
  assert.equal(await shown(), 'as agreed')
  // asked once more, and agreed to: the slate as it is now
  await put(await server.links.share(person('owner'), await world.slate()), 'as it is now')
  assert.equal(await shown(), 'as it is now')
})

test('the page shows the maker\'s own pictures at the next open, though it was opened a moment before', { skip }, async (t) => {
  const { world, server, link } = await shared(t)
  const page = async () => (await server.get(`/s/${link._id}`)).text()
  const { files } = (await world.versions())[0]
  assert.match(await page(), new RegExp(`width="${files.png.width}" height="${files.png.height}"`))
  await server.links.putPictures(person('owner'), link._id, link.version, [{ form: 'png', bytes: Buffer.from('a picture'), width: 777, height: 333 }], { drawnFrom: (await world.slate()).options.id })
  assert.match(await page(), /width="777" height="333"/)
})

test('a drawing somebody sends is looked at only when it is theirs to put there', { skip }, async (t) => {
  const world = await makeLinksWorld(t)
  const server = await world.server()
  const link = await server.links.share(person('owner'), await world.slate())
  const drawn = { drawnFrom: (await world.slate()).options.id }
  for (const [who, id, version] of [[person('other'), link._id, link.version], [person('owner'), link._id, link.version + 1], [person('owner'), 'NoSuchLinkAtAll0000000', 1], [null, link._id, link.version]])
    await assert.rejects(server.links.mayPutPictures(who, id, version, drawn), gone)
  assert.equal((await server.links.mayPutPictures(person('owner'), link._id, link.version, drawn))._id, link._id)
  // the app's method asks that before it reads a byte of what was sent
  const glue = readFileSync('web/app/server/shared-links/meteor.js', 'utf8')
  const method = glue.slice(glue.indexOf('async [CONSTANTS.methods.sharedLinks.setPictures]'))
  const asks = method.indexOf('await sharedLinks.mayPutPictures(')
  assert.ok(asks > 0 && asks < method.search(/pngOf\(|drawnSvg\(|Buffer\.from/))
})

test('both ways an account goes call it, and so does deleting for good', () => {
  const glue = readFileSync('web/app/server/shared-links/meteor.js', 'utf8')
  assert.match(glue, /addRemovalHooks\(\{ slatesRemoved: sharedLinks\.slatesRemoved, accountRemoved: sharedLinks\.accountRemoved \}\)/)
  for (const file of ['web/app/server/methods/users.js', 'web/app/server/methods/account-rows.js']) assert.match(readFileSync(file, 'utf8'), /accountRemoved/, file)
})

test('the browser\'s own worker never keeps a shared link\'s page or file, so one turned off is not opened from a kept copy', () => {
  const worker = readFileSync('web/app/public/sw.js', 'utf8')
  const list = new Function(`${worker.slice(worker.indexOf('const NEVER = ['), worker.indexOf(']\n', worker.indexOf('const NEVER = [')) + 1)}\nreturn NEVER`)()
  for (const path of ['/s/AbC', '/s/AbC/present', '/s/AbC/diagram.png']) assert.ok(list.some((pattern) => pattern.test(path)), path)
  for (const path of ['/settings', '/slates', '/canvas/s']) assert.equal(list.some((pattern) => pattern.test(path)), false, path)
})

test('the account review names each link for anyone and turns it off; making the slate private says the link stays on', { skip }, async (t) => {
  const { world, server, link, status } = await shared(t)
  const off = []
  const source = sharedLinkSource(server.links, { turnedOff: async (shareId) => { off.push(shareId) } })
  assert.deepEqual(await source.list('other'), [])
  assert.deepEqual([...(await withLink(server.links, 'other'))], [])
  assert.deepEqual([...(await withLink(server.links, 'owner'))], [link.slateId])
  const [item, ...more] = await source.list('owner')
  assert.deepEqual(more, [])
  assert.deepEqual([item.id, item.title], [link._id, 'Checkout architecture'])
  assert.match(item.detail, /^Anyone with this link can open a page, a PNG, an SVG, a PDF, the presentation and a PowerPoint file, without an account\. Shared in Slatebox on \w+ \d+, \d{4} · Not opened yet\.$/)
  await assert.rejects(source.remove('other', link._id), gone)
  await source.remove('owner', link._id)
  assert.equal(await status(), 410)
  assert.deepEqual(off, ['plan'])
  assert.deepEqual(await source.list('owner'), [])
  assert.ok(await world.slate(), 'the slate stays')
  // the app's review has it, and says beside a shared slate what removing that does not end
  const glue = readFileSync('web/app/server/account-review/meteor.js', 'utf8')
  assert.match(glue, /addReviewSource\(sharedLinkSource\(sharedLinks, \{/)
  assert.equal(glue.match(/\$\{and\(board\._id\)\}/g).length, 2)
  assert.match(glue, /linked\.has\(id\) \? ` \$\{LINK_STAYS\}` : ''/)
  assert.match(LINK_STAYS, /makes the slate private\. Its link for anyone stays on/)
  assert.match(readFileSync('web/app/imports/ui/pages/AccountReview.jsx', 'utf8'), /\['sharedLink', LINK_CARD_WORDS\.title\]/)
})
