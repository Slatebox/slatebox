// "Put our logo on it", as a page asks for it: the method is run as Meteor runs it (scripts/meteor-stubs.mjs) and reads the accounts, the
// brand kit and the class rule of the server. Only the stored files are made up. What it does with them: design-team-logo.test.mjs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test, { beforeEach } from 'node:test'
import sharp from 'sharp'
import { offerDesignFonts } from '../web/app/imports/api/common/design/fonts/offer.mjs'
import { meteor } from './meteor-stubs.mjs'
import { mulberry32 } from './seeded.mjs'

process.chdir(join(fileURLToPath(new URL('..', import.meta.url)), 'web/app'))
const PNG = await sharp({ create: { width: 60, height: 24, channels: 4, background: '#2b62b8' } }).png().toBuffer()
const read = [], stored = []
let file = PNG
meteor.mock('server/cloud-lock-meteor', { cloudOn: () => false, paymentsOn: () => false, requireCloudLicense() {} })
meteor.mock('server/common/fileStore', {
  storedFileBase: () => 'https://files.example', isStoredFileKey: () => true, storedFileKey: (url) => (String(url).startsWith('https://files.example/') ? String(url).slice(22) : null),
  readStoredObject: async (key, most) => { read.push([key, most]); return file }, readStoredFile: async () => null, readDatabaseFile: async () => null,
  newUploadKey: (userId, ext) => `u_${userId}_1.${ext}`, storeFile: async ({ key }) => { stored.push(key); return `https://files.example/${key}` },
  storeSharedFile: async () => null, storeExport: async () => null, storeImage: async () => null, deleteStoredFile: async () => {}, storedFileCdn: () => null, listUploadsOf: async () => [], listUploadFolder: async () => [], listPreviews: async () => [],
})
// (nobody's agent is here: a page is made by rule, and what is tried is whose logo comes on it)
meteor.mock('server/methods/ai/ai-settings', {
  resolveRequestConnection: async () => null, hosted: true, isServerAdmin: async () => false, setAISettingsAudit() {}, surfaceOffFor: async () => null, auxCredential: async () => null, aiSettings: { setRouteSource() {}, setKeySource() {} }, guardedFetch: async () => null,
})
await import('../web/app/server/methods/canvas-conversation.js')
const { db, Meteor } = meteor
globalThis.Meteor = Meteor
const on = (is) => { Meteor.settings.design = { on: is }; Meteor.settings.public.design = { on: is } }
const TEAMS = { ana: 'acme', ben: 'other', guest: 'acme', lone: null }
const logo = (userId, shareId = 'share1', how = { teamId: TEAMS[userId] }) => meteor.call('canvasConversation.teamLogo', { userId }, shareId, how)
const slate = (id, more = {}) => db.slates.insertOne({ _id: id, shareId: `share${id.slice(1)}`, userId: 'ana', orgId: null, nodes: [], options: { name: 'Mine' }, revision: 0, ...more })

beforeEach(async () => {
  meteor.resetDb()
  read.length = stored.length = 0
  file = PNG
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
test('it is the logo of the team the page shows: in another team since, or with none named, it is refused and nothing is read', async () => {
  await db.users.updateOne({ _id: 'ana' }, { $set: { orgId: 'other' } })
  await assert.rejects(logo('ana'), { error: 'team_switched' })
  await assert.rejects(logo('ana', 'share1', { plate: true, teamId: 'acme' }), { error: 'team_switched' })
  for (const how of [null, undefined, {}, { plate: true }]) await assert.rejects(meteor.call('canvasConversation.teamLogo', { userId: 'ana' }, 'share1', how), { error: 'team_not_named' })
  assert.deepEqual([read, stored], [[], []])
  assert.equal((await logo('ana', 'share1', { teamId: 'other' })).name, 'theirs.png')
})
test('in another team by the time the kit is read, they get no logo, and never that team\'s', async (t) => {
  // the first look at who they are is the one that asks whether this is still their team
  const { findOneAsync } = Meteor.users
  t.after(() => { delete Meteor.users.findOneAsync })
  Meteor.users.findOneAsync = async function (...args) {
    delete Meteor.users.findOneAsync
    const user = await findOneAsync.apply(this, args)
    await db.users.updateOne({ _id: 'ana' }, { $set: { orgId: 'other' } })
    return user
  }
  assert.equal(await logo('ana'), null)
  assert.equal((await db.users.findOne({ _id: 'ana' })).orgId, 'other', 'they changed teams in between')
  assert.deepEqual([read, stored], [[], []])
})
test('the slate\'s own team decides: of the other team of whoever asks, or shared by somebody of one, it gets none, and no file is read', async () => {
  await slate('d7', { orgId: 'other' })
  await slate('d8', { orgId: 'acme' })
  assert.deepEqual(await logo('ana', 'share7'), { notOurs: true })
  assert.deepEqual(await logo('ana', 'share7', { teamId: 'acme', plate: true }), { notOurs: true })
  assert.deepEqual([read, stored], [[], []])
  assert.equal((await logo('ana', 'share8')).name, 'acme.png')
  // a full member of both: she goes to the other team, the page she had open loads again there, and its slate still has the logo of its own team
  const both = [{ orgId: 'acme', via: 'invite', joinedAt: new Date(0) }, { orgId: 'other', via: 'invite', joinedAt: new Date(0) }]
  await db.users.updateOne({ _id: 'ana' }, { $set: { orgId: 'other', teams: both } })
  assert.equal((await logo('ana', 'share8', { teamId: 'other' })).name, 'acme.png')
  assert.equal((await logo('ana', 'share7', { teamId: 'other' })).name, 'theirs.png')
})
test('"use our brand" asks for the kit of the slate\'s own team in the same way', async () => {
  const kit = (userId, shareId, teamId = TEAMS[userId]) => meteor.call('canvasConversation.teamKit', { userId }, shareId, { teamId })
  for (const [orgId, value] of [['acme', '#112233'], ['other', '#445566']]) await db.organizationSettings.insertOne({ _id: `c${orgId}`, orgId, type: 'color', value: { name: 'Ink', value, role: 'primary' } })
  await slate('d7', { orgId: 'other' })
  await slate('d8', { orgId: 'acme' })
  const said = async (...args) => { const { teamId, hasKit, colors, notOurs = false } = await kit(...args); return [teamId, hasKit, colors[0]?.value ?? null, notOurs] }
  assert.deepEqual(await said('ana', 'share8'), ['acme', true, '#112233', false])
  assert.deepEqual(await said('ana', 'share1'), ['acme', true, '#112233', false])
  assert.deepEqual(await said('ana', 'share7'), [null, false, null, true])
  await db.users.updateOne({ _id: 'ana' }, { $set: { orgId: 'other', teams: ['acme', 'other'].map((orgId) => ({ orgId, via: 'invite', joinedAt: new Date(0) })) } })
  assert.deepEqual(await said('ana', 'share8', 'other'), ['acme', true, '#112233', false])
  assert.deepEqual(await said('ana', 'share7', 'other'), ['other', true, '#445566', false])
  await assert.rejects(kit('ana', 'share8', 'acme'), { error: 'team_switched' })
  await assert.rejects(kit('ben', 'share8'))
  assert.match(readFileSync('imports/ui/components/design/useDesignTalk.jsx', 'utf8'), /callAsync\('canvasConversation\.teamKit', shareId, \{ teamId: pageTeam\(\) \}\)/)
})
test('the page names the team it shows, beside how it wants the logo', () => {
  assert.match(readFileSync('imports/ui/components/design/useDesignTalk.jsx', 'utf8'), /callAsync\('canvasConversation\.teamLogo', shareId, \{ \.\.\.how, teamId: pageTeam\(\) \}\)/)
})
test('a kit with only a wide logo gives that one, and the square one goes first', async () => {
  await db.organizationSettings.insertOne({ _id: 'l3', orgId: 'acme', type: 'logo', value: { logoType: 'primaryLogo', name: 'wide.png', url: 'https://files.example/wide.png' } })
  assert.equal((await logo('ana')).name, 'acme.png')
  await db.organizationSettings.updateOne({ _id: 'l1' }, { $set: { deleted: true } })
  assert.equal((await logo('ana')).name, 'wide.png')
})
test('a file with nothing to see in it gives none, and one of many MB is made smaller', async () => {
  file = await sharp({ create: { width: 60, height: 24, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer()
  assert.equal(await logo('ana'), null)
  assert.equal(stored.length, 0)
  const side = 1800, noise = Buffer.allocUnsafe(side * side * 3), next = mulberry32(7)
  for (let i = 0; i < noise.length; i += 1) noise[i] = next() * 256
  file = await sharp(noise, { raw: { width: side, height: side, channels: 3 } }).png({ compressionLevel: 0 }).toBuffer()
  assert.ok(file.length > 8 * 1024 * 1024)
  const got = await logo('ana')
  assert.deepEqual([got.width, got.height, stored.length], [1200, 1200, 1])
})
test('on a plate, where they ask for one: drawn, cleaned and theirs', async () => {
  const got = await logo('ana', 'share1', { plate: true, teamId: 'acme' })
  assert.deepEqual([got.plate, got.name, stored.length], [true, 'acme.png', 1])
  assert.ok(Math.abs(got.width / got.height - 74 / 38) < 0.05, `${got.width} x ${got.height}`)
})
test('who is in the team by a class alone, with an account of their own, gets none of its logo; a full member does', async () => {
  const entry = (more) => ({ orgId: 'acme', via: 'roster', joinedAt: new Date(0), ...more })
  for (const [_id, teams, more] of [['pupil', [entry({ role: 'student' })]], ['helper', [entry({ role: 'coteacher' })]], ['off', [entry({ disabled: true })]], ['away', [entry()], { isDisabled: true }], ['full', [entry({ via: 'invite' })]]]) {
    await db.users.insertOne({ _id, orgId: 'acme', isAnonymous: false, emails: [], teams, ...more })
    await slate(`d${_id}`, { userId: _id })
    const got = await logo(_id, `share${_id}`, { teamId: 'acme' })
    assert.equal(got?.name ?? null, _id === 'full' ? 'acme.png' : null, _id)
  }
  assert.equal(read.length, 1)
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

// ---- in the design itself, by itself, every way one starts
const FAIR = 'Flyer for the bake sale, Friday March 5, 2 pm, Hill School gym, with our logo'
async function follow(userId, share, id) {
  for (let i = 0; i < 1200; i += 1) {
    const last = await meteor.call('canvasConversation.designProgress', { userId }, share, id, 0)
    if (last.state !== 'running') return JSON.stringify(last)
    await new Promise((go) => { setTimeout(go, 25) })
  }
  throw new Error('it never ended')
}
const again = (userId) => db.users.updateOne({ _id: userId }, { $unset: { workshopDraftAvailableAt: '', workshopDraftBurst: '' } })
async function ask(userId, share, team) {
  offerDesignFonts(); meteor.methods.set('workshops.account', async () => ({ canGenerate: true }))
  const { id, run } = await meteor.call('canvasConversation.preview', { userId }, share, FAIR, [], null, { choose: true }, { teamId: team })
  assert.ok(run)
  return { id, got: await follow(userId, share, id) }
}
async function more(userId, share, id, page) {
  await again(userId)
  const { id: next } = await meteor.call('canvasConversation.designMore', { userId }, share, id, null, page)
  return follow(userId, share, next)
}
const OURS = /u_ana_1/, SAYS = /Your team’s logo is on it \(“acme\.png”/, NOT_YET = /Your logo is not on it yet/
test('the first design and "more" have the logo of the team the page shows; in another team between the two, there is none of either', async () => {
  const { id, got } = await ask('ana', 'share1', 'acme')
  assert.match(got, OURS); assert.match(got, SAYS)
  assert.match(await more('ana', 'share1', id, { teamId: 'acme' }), OURS)
  await db.users.updateOne({ _id: 'ana' }, { $set: { orgId: 'other' } })
  read.length = 0
  for (const page of [{ teamId: 'acme' }, null, {}]) {
    const next = await more('ana', 'share1', id, page)
    assert.doesNotMatch(next, OURS); assert.doesNotMatch(next, /theirs\.png|logo is on it/); assert.match(next, NOT_YET)
  }
  assert.deepEqual(read, [])
})
test('in a design too: none on a slate of another team, and none for who is in the team by a class alone', async () => {
  await slate('d5', { orgId: 'other' })
  await db.users.insertOne({ _id: 'pupil', orgId: 'acme', isAnonymous: false, emails: [], teams: [{ orgId: 'acme', via: 'roster', role: 'student' }] })
  await slate('d6', { userId: 'pupil', orgId: 'acme' })
  for (const [who, share] of [['ana', 'share5'], ['pupil', 'share6']]) { const { got } = await ask(who, share, 'acme'); assert.doesNotMatch(got, /\.example\/u_/, who); assert.match(got, NOT_YET, who) }
  assert.deepEqual([read, stored], [[], []])
})
test('each way a design starts names the team, or is one that never asks for a logo', () => {
  const server = readFileSync('server/methods/canvas-conversation.js', 'utf8'), calls = [...server.matchAll(/startDesign\(\{[^\n]*/g)].map(([line]) => line), without = calls.filter((line) => !/teamId: shownTeam\(page\)/.test(line))
  assert.equal(calls.length, 6)
  // (a page being changed, by a message or by an answer about what is on it, and the same one in another size: what stands on it stays as it is)
  assert.equal(without.length, 3); assert.ok(without.some((line) => /againOf\(board, message, history, made\), answered: true/.test(line))); assert.ok(without.some((line) => /sizedAs\(again\.record/.test(line)) && without.some((line) => /message, design, choose/.test(line)))
  assert.match(readFileSync('server/actions/designs.mjs', 'utf8'), /deps\.teamLogo\(\{[^}]*teamId: \(principal\.tokenId \? principal\.teamId : ctx\.teamId\) \?\? null/)
  assert.match(readFileSync('imports/ui/components/make/putReady.mjs', 'utf8'), /callForTeam\('designs\.start'/)
  assert.match(readFileSync('imports/ui/components/design/talk.mjs', 'utf8'), /'canvasConversation\.designMore', [^\n]*\{ teamId: host\.team\?\.\(\) \}\)/)
  assert.match(readFileSync('imports/ui/components/design/useDesignTalk.jsx', 'utf8'), /\n +team: pageTeam,/)
})
