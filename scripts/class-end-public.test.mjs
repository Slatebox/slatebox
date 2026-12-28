// What strangers can open of a slate that goes with a class its teacher ends, by the app's own methods: its link, its published
// presentation and that presentation's picture, its library item. All of it stops with the class, and nothing opens it again.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/class-end-public.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'

process.env.SLATEBOX_ROOMS = '1'
process.env.SLATEBOX_DESIGN = '1'
process.env.SLATEBOX_PHOTO_LINKS = '1'
// the script runner finds its worker in the built app; no script runs here
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
const { Accounts } = await import('meteor/accounts-base')
const { db } = meteor
let made = 0
Accounts.createUserAsync = async ({ email, profile, ...more }) => { const _id = `made${(made += 1)}`; await db.users.insertOne({ _id, profile, emails: email ? [{ address: email, verified: false }] : [], ...(more.classroom && { classroom: more.classroom }) }); return _id }
await import('../web/app/server/permissions.js')
await import('../web/app/server/methods/slateAccess.js')
const { createPresentationFor } = await import('../web/app/server/methods/presentations.js')
const { deps, registry } = await import('../web/app/server/actions/mount.js')
const { rosters } = await import('../web/app/server/roster/meteor.js')
const { projectAccess } = await import('../web/app/server/projects/access-meteor.js')
const { photoLinks } = await import('../web/app/server/photos/meteor.js')
const { recipeLinkSharing } = await import('../web/app/server/methods/general-slate-link.mjs')
const { rooms } = await import('../web/app/server/rooms/meteor.js')

const teacher = { kind: 'person', userId: 'teacher' }
const quiet = async (fn) => { const { log, error, warn } = console; console.log = console.error = console.warn = () => {}; try { return await fn() } finally { Object.assign(console, { log, error, warn }) } }
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><g data-node-id="two"><text>Second</text></g></svg>'
const nodes = () => [['intro', 0], ['two', 300]].map(([id, x]) => ({ options: { id, text: id, xPos: x, yPos: 0, width: 200, height: 80 }, relationships: { associations: [] } }))
const publish = async (_id, userId) => {
  const shareId = `s-${_id}`
  if (!await db.slatePresentations.findOne({ slateShareId: shareId, userId })) await createPresentationFor({ userId, shareId })
  const row = await db.slatePresentations.findOne({ slateShareId: shareId, userId })
  return meteor.call('presentations.publish', { userId }, { marks: true, slateShareId: shareId, version: row.version, svg: SVG, rawSVG: '', background: '#ffffff', name: row.name, presentationData: row.presentationData, viewpoints: row.viewpoints, orientData: null, intentionId: null, manualViewpointChanges: null })
}
const link = (_id, userId, type = 'unlisted') => meteor.call('slateAccess.configureLink', { userId }, { slateId: _id, type, permission: 'READ' })
/** What somebody without an account gets of a slate: { link, presentation }. */
const strangers = async (_id) => {
  const slate = await db.slates.findOne({ _id })
  const played = await meteor.call('presentations.forPlayer', { userId: null }, { slateShareId: `s-${_id}`, asPublished: true })
  return {
    open: Boolean(slate?.options.isPublic || slate?.options.isUnlisted),
    keys: await db.slateAccess.countDocuments({ slateId: _id, userId: null }),
    presentation: Boolean(played?.presentation),
    picture: await db.slatePresentations.countDocuments({ slateShareId: `s-${_id}`, imageUrl: { $exists: true } }),
  }
}
const OPEN = { open: true, keys: 1, presentation: true, picture: 1 }, SHUT = { open: false, keys: 0, presentation: false, picture: 0 }
let row, maya
const setUp = () => quiet(async () => {
  meteor.resetDb()
  await db.organizations.insertOne({ _id: 'A', name: 'A', createdByUserId: 'teacher' })
  for (const _id of ['teacher', 'sam']) await db.users.insertOne({ _id, orgId: 'A', isOrgOwner: _id === 'teacher', teams: [{ orgId: 'A', owner: _id === 'teacher', via: 'invite' }], profile: { firstName: _id }, emails: [{ address: `${_id}@example.com`, verified: true }] })
  await rosters.createClass(teacher, { name: 'Room 4', namesText: 'Maya Rivera\nNoah Khan', ages: '13+' })
  row = await db.rosterClasses.findOne({})
  // (making a class may have made the teacher a team for it: Sam is a colleague there)
  if (row.orgId !== 'A') await db.users.updateOne({ _id: 'sam' }, { $set: { orgId: row.orgId }, $push: { teams: { orgId: row.orgId, via: 'invite' } } })
  maya = await db.rosterIdentities.findOne({ role: 'student' })
  // the teacher's: worked (a student wrote on it), plan, copied (from worked, elsewhere). Sam's, a colleague: mixed (a student wrote on it), sams
  for (const [_id, userId, wrote, more] of [['worked', 'teacher', true], ['plan', 'teacher'], ['copied', 'teacher', false, { projectId: null }], ['mixed', 'sam', true], ['sams', 'sam'], ['binned', 'teacher', true]]) {
    await db.slates.insertOne({ _id, shareId: `s-${_id}`, userId, orgId: row.orgId, projectId: row.projectId, revision: 2, options: { id: _id, name: _id, isPrivate: true }, nodes: nodes(), ...more })
    await db.slateEvents.insertMany([{ _id: `${_id}0`, slateId: _id, actor: { userId } }, { _id: `${_id}1`, slateId: _id, actor: { userId: wrote ? maya.userId || 'a-student' : userId } }])
    await link(_id, userId); await publish(_id, userId)
    await db.slatePresentations.updateOne({ slateShareId: `s-${_id}` }, { $set: { imageUrl: `https://files.slatebox.test/files/present_${_id}.png` } })
  }
})
beforeEach(setUp)
const end = () => quiet(async () => { const { name, key } = await rosters.classEnding(teacher, row._id); return rosters.endClass(teacher, { classId: row._id, name, key }) })
const all = async (ids) => Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await strangers(id)])))

test('a class ends: what strangers could open of the slates that go with it stops, and the others keep it', async () => {
  assert.deepEqual(await all(['worked', 'plan', 'copied', 'mixed', 'sams']), { worked: OPEN, plan: OPEN, copied: OPEN, mixed: OPEN, sams: OPEN })
  await end()
  assert.deepEqual(await all(['worked', 'plan', 'copied', 'mixed', 'sams']), { worked: SHUT, plan: OPEN, copied: OPEN, mixed: SHUT, sams: OPEN })
})

const ENDED = "This class has ended, so its slates can't be shared anymore."
const refused = (error) => { assert.equal(error.code ?? error.error, 'class_ended', error.message); assert.ok(String(error.reason ?? error.message).includes(ENDED), error.message); return true }
const run = (userId, id, input) => quiet(() => registry.run({ kind: 'person', userId, scopes: ['slates:read', 'slates:write', 'slates:share', 'slates:delete', 'projects:read', 'projects:write', 'projects:share'] }, id, input, { surface: 'ddp' })).then((answer) => answer?.body ?? answer)
/** Every way to open a slate to people outside, as its page, an agent or the API asks for it. */
const DOORS = {
  'its own link': (id, who) => link(id, who),
  'public': (id, who) => link(id, who, 'public'),
  'a presentation of it, published': (id, who) => quiet(() => publish(id, who)),
  'a photo link': (id, who) => run(who, 'photoLinks.start', { shareId: `s-${id}` }),
  'a room for phones': (id, who) => run(who, 'rooms.open', { shareId: `s-${id}` }),
  'an invitation link': (id, who) => quiet(() => deps.manageInvite({ token: { _id: 't', userId: who, name: 't' }, shareId: `s-${id}`, key: `k-${id}`, body: { role: 'read' }, revoke: false })),
  'the library': (id, who) => quiet(() => deps.library.submit({ kind: 'person', userId: who }, { kind: 'slate', shareId: `s-${id}`, title: 'Plan of the garden', summary: 'What grows where, and when it is planted.', category: 'plan' })),
}
for (const [name, open] of Object.entries(DOORS)) test(`after the end, ${name}: refused in the same words for a slate that goes, as ever for the teacher's own`, async () => {
  await db.slates.updateMany({}, { $set: { 'options.isUnlisted': false, 'options.isPrivate': true } }) // (an invitation link is made for a private slate)
  await end()
  for (const [id, who] of [['worked', 'teacher'], ['mixed', 'sam']]) await assert.rejects(open(id, who), refused, id)
  assert.deepEqual(await all(['worked', 'mixed']), { worked: SHUT, mixed: SHUT })
  await open('plan', 'teacher')
})

test('a recipe\'s own setting opens no slate that goes, before or while its class ends', async () => {
  await db.slates.updateMany({}, { $set: { 'options.isUnlisted': false, 'options.isPrivate': true } }); await db.slateAccess.deleteMany({})
  const open = async (id, goesWithEndedClass) => recipeLinkSharing({ board: await db.slates.findOne({ _id: id }), boards: db.slates, grants: db.slateAccess }, { open: true, generateKey: () => 'made-key', goesWithEndedClass })
  const answers = [false, true]
  await open('worked', async () => answers.shift())
  const { open: isOpen, keys } = await strangers('worked'); assert.deepEqual([isOpen, keys], [false, 0], 'its class ended meanwhile')
  await end()
  assert.equal(await open('worked', rosters.goesWithEndedClass), false)
  assert.equal(await open('plan', rosters.goesWithEndedClass), true)
})

test('photo links and rooms that are open as the class ends: closed on the slates that go, and only there', async () => {
  for (const [id, who] of [['worked', 'teacher'], ['plan', 'teacher']]) { await photoLinks.start({ slateId: id, userId: who }); await quiet(() => rooms.open({ slate: { _id: id, shareId: `s-${id}` }, hostUserId: who })) }
  const token = async (id) => (await db.photoLinks.findOne({ slateId: id }))._id
  await end()
  await assert.rejects(photoLinks.visit(await token('worked')), { code: 'link_closed' }); await photoLinks.visit(await token('plan'))
  assert.deepEqual([await db.rooms.countDocuments({ slateId: 'worked', live: true }), await db.rooms.countDocuments({ slateId: 'plan' })], [0, 1])
})

test('the library: what the teacher made from a slate that goes is out; a colleague\'s from their own slate, a course and copies stay', async () => {
  const item = (_id, sourceShareId, authorId, more) => ({ _id, slug: _id, kind: 'presentation', origin: 'user', title: _id, status: 'published', reviewStatus: 'auto_published', sourceShareId, authorId, publishedVersion: 1, ...more })
  await db.libraryItems.insertMany([item('hers', 's-worked', 'teacher'), item('by-sam', 's-worked', 'sam'), item('sams-own', 's-mixed', 'sam'), item('hers-of-his', 's-mixed', 'teacher'), item('plans', 's-plan', 'teacher'),
    item('a-copy', 's-elsewhere', 'sam', { provenance: { forkedFrom: { itemId: 'hers' } } }), item('course', 's-worked', 'teacher', { kind: 'course' }), item('waits', 's-worked', 'teacher', { status: 'submitted', reviewStatus: 'submitted' }), item('draft', 's-worked', 'teacher', { status: 'draft', reviewStatus: null })])
  await end()
  const now = Object.fromEntries((await db.libraryItems.find({}).toArray()).map((one) => [one._id, one.status]))
  assert.deepEqual(now, { hers: 'unpublished', 'by-sam': 'unpublished', 'hers-of-his': 'unpublished', waits: 'unpublished', 'sams-own': 'published', plans: 'published', 'a-copy': 'published', course: 'published', draft: 'draft' })
})

test('a slate in the trash as the class ends, brought back: nothing opens it, and it is still its teacher\'s', async () => {
  await run('teacher', 'slates.delete', { shareId: 's-binned' })
  assert.ok(await db.slateTrash.findOne({ _id: 'binned' }))
  await end()
  await run('teacher', 'trash.restore', { shareId: 's-binned' })
  assert.deepEqual(await strangers('binned'), SHUT)
  for (const [name, open] of Object.entries(DOORS)) await assert.rejects(open('binned', 'teacher'), refused, name)
  // out of the class's project too
  await run('teacher', 'projects.moveSlate', { shareId: 's-binned', projectId: null })
  await assert.rejects(link('binned', 'teacher'), refused)
  const back = await db.slates.findOne({ _id: 'binned' }); assert.deepEqual([back.userId, back.projectId], ['teacher', null])
})

test('an old address opens nothing, whatever is done with the slate later', async () => {
  const key = async (id) => (await db.slateAccess.findOne({ slateId: id, userId: null }))?.accessKey
  const [worked, plan] = [await key('worked'), await key('plan')]
  await end()
  assert.equal(await key('worked'), undefined); assert.equal(await key('plan'), plan)
  await db.slates.updateOne({ _id: 'worked' }, { $unset: { wentWithClass: '' }, $set: { projectId: null } })
  await link('worked', 'teacher')
  assert.ok(await key('worked')); assert.notEqual(await key('worked'), worked)
})

test('a project\'s link: none for the ended class\'s project, none that opens a slate that goes, and no moving it to where one is', async () => {
  const keyOf = async (projectId) => (await db.projectAccess.findOne({ projectId, kind: 'link' }))?.accessKey
  const opens = async (id, linkKey) => projectAccess.slateProjectRole(await db.slates.findOne({ _id: id }), null, { linkKey })
  await run('teacher', 'projects.share', { projectId: row.projectId, link: 'viewer' })
  const old = await keyOf(row.projectId)
  assert.equal(await opens('worked', old), 'viewer')
  const { projectId: elsewhere } = await run('teacher', 'projects.create', { name: 'Garden' })
  await run('teacher', 'projects.share', { projectId: elsewhere, link: 'viewer' })
  await end()
  assert.equal(await keyOf(row.projectId), undefined)
  await assert.rejects(run('teacher', 'projects.share', { projectId: row.projectId, link: 'viewer' }), refused)
  await assert.rejects(run('teacher', 'projects.moveSlate', { shareId: 's-worked', projectId: elsewhere }), refused)
  await db.slates.updateMany({ _id: { $in: ['worked', 'plan'] } }, { $set: { projectId: elsewhere } }) // (as if one had been under way)
  assert.deepEqual([await opens('worked', await keyOf(elsewhere)), await opens('plan', await keyOf(elsewhere))], [null, 'viewer'])
})

test('who is named on such a slate still reads it, and its teacher too', async () => {
  await link('worked', 'teacher', 'private')
  await db.users.updateOne({ _id: 'teacher' }, { $set: { orgId: row.orgId } }) // (in the class's team, as on its page)
  await meteor.call('slateAccess.configureMember', { userId: 'teacher' }, { slateId: 'worked', memberId: 'sam', permission: 'READ' })
  const reads = async (who) => Boolean((await deps.resolveSlateForUser('s-worked', who))?.canRead)
  assert.deepEqual([await reads('sam'), await reads('teacher')], [true, true], 'before')
  await end()
  assert.deepEqual([await reads('sam'), await reads('teacher')], [true, true])
})

test('an end that stops while it closes them: asked again, it closes the rest', async () => {
  const real = db.slatePresentations.findOneAndUpdate; let left = 1
  db.slatePresentations.findOneAndUpdate = async (...given) => { if (left) { left -= 1; throw new Error('the server stopped') } return real.apply(db.slatePresentations, given) }
  try { await assert.rejects(end(), /the server stopped/) } finally { db.slatePresentations.findOneAndUpdate = real }
  assert.ok((await db.rosterClasses.findOne({})).ending)
  await assert.rejects(quiet(() => publish('worked', 'teacher')), refused)
  await quiet(() => rosters.endClass(teacher, { classId: row._id }))
  assert.deepEqual(await all(['worked', 'mixed', 'plan']), { worked: SHUT, mixed: SHUT, plan: OPEN })
})

test('published, linked or listed while the class ends: gone at last, whenever it began', async () => {
  for (const name of Object.keys(DOORS)) for (const ticks of [0, 1, 5, 20, 60]) {
    await setUp()
    if (name === 'an invitation link') await link('worked', 'teacher', 'private')
    const ending = end()
    for (let i = 0; i < ticks; i += 1) await new Promise((resolve) => { setImmediate(resolve) })
    const opening = DOORS[name]('worked', 'teacher').catch((error) => error)
    await Promise.all([ending, opening])
    assert.deepEqual(await strangers('worked'), SHUT, `${name}, ${ticks}`)
    assert.equal(await db.libraryItems.countDocuments({ status: { $in: ['published', 'submitted', 'in_review'] } }), 0, `${name}, ${ticks}: the library`)
    assert.equal(await db.photoLinks.countDocuments({ stoppedAt: { $exists: false } }), 0, `${name}, ${ticks}: photos`)
    assert.equal(await db.rooms.countDocuments({ slateId: 'worked', live: true }), 0, `${name}, ${ticks}: rooms`)
  }
})

test('a slate thrown away, brought back or moved out while the class ends: shut at last if it goes', async () => {
  const moves = {
    'thrown away': [null, () => run('teacher', 'slates.delete', { shareId: 's-worked' })],
    'thrown away and brought back': [null, async () => { await run('teacher', 'slates.delete', { shareId: 's-worked' }); await run('teacher', 'trash.restore', { shareId: 's-worked' }) }],
    'brought back': [() => run('teacher', 'slates.delete', { shareId: 's-worked' }), () => run('teacher', 'trash.restore', { shareId: 's-worked' })],
    'moved out': [null, () => run('teacher', 'projects.moveSlate', { shareId: 's-worked', projectId: null })],
  }
  const went = []
  for (const [name, [before, move]] of Object.entries(moves)) for (const ticks of [0, 1, 3, 8, 20, 60]) {
    await setUp(); await before?.()
    const ending = end().then(() => null, (error) => error)
    for (let i = 0; i < ticks; i += 1) await new Promise((resolve) => { setImmediate(resolve) })
    const moved = move().then(() => 'done', (error) => `${error.code ?? error.error ?? error.message}`)
    const first = await ending, how = await moved
    if (first) { assert.match(first.message, /changed since/); await end() } // (the teacher reads what ends now, and ends it)
    if (await db.slateTrash.findOne({ _id: 'worked' })) await run('teacher', 'trash.restore', { shareId: 's-worked' })
    const row = await db.slates.findOne({ _id: 'worked' })
    // (moved out before the end looked: it is the teacher's own again, and doesn't go)
    if (!row || (name === 'moved out' && !row.wentWithClass && !(await rosters.goesWithEndedClass('worked')))) { went.push(`${name}, ${ticks}`); continue }
    assert.deepEqual(await strangers('worked'), SHUT, `${name}, ${ticks}, ${how}`)
    await assert.rejects(link('worked', 'teacher'), refused, `${name}, ${ticks}, ${how}`)
  }
  assert.ok(went.every((one) => one.startsWith('moved out')), went.join('; '))
})

test('a slate read from the trash before its class ends, and put back after: shut, with its mark', async () => {
  await link('binned', 'teacher', 'public')
  await run('teacher', 'slates.delete', { shareId: 's-binned' })
  let ended = false
  const find = db.slateTrash.findOne
  // (the restore has read its row and is about to begin its transaction)
  db.slateTrash.findOne = async (...given) => { if (!ended && given[1]?.projection?.['slate.formerOwnerId']) { ended = true; await end() } return find.apply(db.slateTrash, given) }
  try { await run('teacher', 'trash.restore', { shareId: 's-binned' }) } finally { db.slateTrash.findOne = find }
  assert.equal(ended, true)
  assert.deepEqual(await strangers('binned'), SHUT)
  const back = await db.slates.findOne({ _id: 'binned' })
  assert.deepEqual([back.wentWithClass !== undefined, Boolean(back.options.isPublic), Boolean(back.options.isUnlisted), back.options.isPrivate], [true, false, false, true])
})

test('a slate moved into the project of a class that ends or has ended: it stays where it was, as open as it was', async () => {
  const start = async () => { await setUp(); await db.slates.updateOne({ _id: 'sams' }, { $set: { projectId: null, studentTouched: true } }) }
  await start(); await db.users.updateOne({ _id: 'teacher' }, { $set: { orgId: row.orgId } })
  await db.slates.updateOne({ _id: 'sams' }, { $set: { userId: 'teacher' } })
  await end()
  await assert.rejects(run('teacher', 'projects.moveSlate', { shareId: 's-sams', projectId: row.projectId }), { code: 'class_ended', message: 'This class has ended, so no slate can be moved into it.' })
  assert.deepEqual([(await db.slates.findOne({ _id: 'sams' })).projectId, await strangers('sams')], [null, OPEN])
  for (const ticks of [0, 1, 3, 8, 20, 60, 120]) {
    await start(); await db.slates.updateOne({ _id: 'sams' }, { $set: { userId: 'teacher' } })
    const ending = end().then(() => null, (error) => error)
    for (let i = 0; i < ticks; i += 1) await new Promise((resolve) => { setImmediate(resolve) })
    const how = await run('teacher', 'projects.moveSlate', { shareId: 's-sams', projectId: row.projectId }).then(() => 'moved', (error) => error.code)
    if (await ending) await end()
    const { projectId } = await db.slates.findOne({ _id: 'sams' })
    // it lies there and is shut, or it was left alone
    assert.deepEqual(await strangers('sams'), projectId ? SHUT : OPEN, `${ticks}, ${how}`)
  }
})
