// What a server counts for itself (own-counts.mjs), at the app's own doors: a shared presentation copied by slates.copy and told by
// the page, who is counted (never a student, however they joined, nor Slatebox's own people), and what the stores hold afterwards,
// on Slatebox Cloud and on a self-hosted server.
import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

let cloud = true
const settings = meteor.Meteor.settings
settings.public = { ...settings.public, env: 'prod', payments: { ...settings.public?.payments, cloud: true } }
settings.metering = { ...settings.metering, enabled: true, staffDomains: ['slatebox.com'] }
meteor.mock('server/cloud-lock-meteor', { cloudOn: () => cloud, paymentsOn: () => false, requireCloudLicense() {} })
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
const sent = []
globalThis.fetch = async (url) => { sent.push(String(url)); throw new Error('no network') }
await import('../web/app/server/methods/slates.js')
const { registry } = await import('../web/app/server/actions/mount.js')
const growth = await import('../web/app/server/growth/meteor.js')
await import('../web/app/server/metrics/connection.js')
const { db } = meteor

const soon = (ms = 60) => new Promise((done) => { setTimeout(done, ms) })
const as = (userId) => ({ userId, connection: { id: `c-${userId}`, clientAddress: '10.9.8.7', httpHeaders: { 'user-agent': 'Mozilla/5.0 (Macintosh) Chrome/140' } } })
const own = (userId, input) => meteor.call('growth.own', as(userId), input)
const visit = (userId) => meteor.call('growth.visit', as(userId), { source: 'hn', first: true, since: new Date().toISOString().slice(0, 10), device: 'phone' })
const days = async () => (await db.growthDays.find({}).toArray()).map(({ step, kind, source, n }) => [step, kind, source, n])
const person = (_id, more = {}) => ({ _id, createdAt: new Date(), profile: { firstName: 'Zebedee' }, emails: [{ address: `${_id}@acme.io`, verified: true }], teams: [], ...more })
function server(selfHosted) {
  cloud = !selfHosted
  settings.public.env = selfHosted ? 'selfhost' : 'prod'
}
beforeEach(async () => {
  meteor.resetDb()
  await db.users.insertMany([
    person('ana', { firstTouch: { source: 'hn', campaign: 'show' } }), person('owner'),
    person('staff', { emails: [{ address: 'someone@slatebox.com', verified: true }] }), person('check', { emails: [{ address: 'check@probe.invalid' }] }),
    person('pupil', { classroom: { student: true } }), person('joined', { teams: [{ orgId: 'school', role: 'student' }] }), person('left', { teams: [{ orgId: 'school', role: 'student', disabled: true }] }),
  ])
})
after(() => setTimeout(() => process.exit(0), 200))

async function shared(presentation) {
  const note = { options: { id: 'n', text: 'SECRETWORD', xPos: 0, yPos: 0, width: 10, height: 10 }, relationships: { associations: [] } }
  await db.slates.insertOne({ _id: 's1', shareId: 'SHAREONE', userId: 'owner', revision: 1, sharingRevision: 1, created: new Date(), nodes: [note], options: { id: 's1', name: 'Deckname', isPublic: true } })
  if (presentation) await db.slatePresentations.insertOne({ _id: 'p1', slateShareId: 'SHAREONE', userId: 'owner', timestamp: Date.now(), version: 1, isPublic: true, isPublished: true, name: 'Deckname', viewpoints: [{ id: 'v', nodeIds: ['n'] }], direction: '', created: new Date() })
  const made = await registry.run({ kind: 'person', userId: 'ana', scopes: ['slates:read', 'slates:write'] }, 'slates.copy', { shareId: 'SHAREONE' }, { inPage: true })
  return made.body.shareId
}

for (const [name, selfHosted, source] of [['Slatebox Cloud', false, 'hn'], ['a self-hosted server', true, 'hn']]) {
  test(`${name}: a shared presentation copied is one copy, told twice or by somebody else too`, async () => {
    server(selfHosted)
    const shareId = await shared(true)
    assert.equal(await own('joined', { step: 'copied', shareId, kind: 'link' }), false, 'not theirs')
    assert.equal(await own('ana', { step: 'copied', shareId, kind: 'link' }), true)
    assert.equal(await own('ana', { step: 'copied', shareId, kind: 'link' }), false, 'once')
    assert.deepEqual(await days(), [['deck-copy', 'link', source, 1]])
  })
  test(`${name}: a slate copied without a presentation is none`, async () => {
    server(selfHosted)
    assert.equal(await own('ana', { step: 'copied', shareId: await shared(false), kind: 'link' }), false)
    assert.deepEqual(await days(), [])
  })
}

test('no student, however they joined, no one of ours and no check of ours is counted, nor noted at an account', async () => {
  server(false)
  for (const who of ['ana', 'staff', 'check', 'pupil', 'joined', 'left']) await visit(who).catch(() => {})
  await soon()
  for (const who of ['staff', 'check', 'pupil', 'joined']) {
    await own(who, { step: 'kept' })
    await meteor.call('connection.report', as(who), { broke: { how: 'page', error: 'TypeError', file: 'ui/Canvas.jsx', route: '/canvas/:id', build: '2.9' } })
    growth.growthStep(who, 'signup')
  }
  await soon()
  const mine = (rows) => rows.filter(([step]) => !['landing', 'visit', 'signup', 'human'].includes(step) && /^(new-|agent-kept|page-broke)/.test(step))
  assert.deepEqual(mine(await days()), [])
  assert.equal((await db.growthPeople.find({}).toArray()).filter((row) => row.ever).length, 0)
  growth.growthStep('ana', 'signup')
  for (const who of ['ana', 'left']) await own(who, { step: 'kept' })
  await soon()
  assert.deepEqual(mine(await days()).sort(), [['agent-kept', 'preview', 'direct', 2], ['new-account', 'phone', 'hn', 1]])
  assert.deepEqual((await db.growthPeople.findOne({ _id: 'ana' })).ever, { 'agent-kept': { preview: true } })
})

test('a self-hosted server keeps day totals and nothing else, and calls nobody; turned off, it keeps nothing', async () => {
  server(true)
  await own('ana', { step: 'finished', kind: 'wide-lt15s-lt10mb' })
  await own('ana', { step: 'refused', kind: 'limit' })
  await meteor.call('connection.report', as(null), { broke: { how: 'part', error: 'TypeError', file: 'ui/Canvas.jsx', route: '/canvas/:id', build: '2.9' } })
  await soon()
  assert.deepEqual((await days()).sort(), [['agent-refused', 'limit', 'direct', 1], ['page-broke', 'part', 'direct', 1], ['video-finished', 'wide-lt15s-lt10mb', 'direct', 1]])
  assert.deepEqual([await db.growthEvents.countDocuments({}), await db.growthPeople.countDocuments({}), sent.length], [0, 0, 0])
  assert.doesNotMatch(JSON.stringify(await db.growthDays.find({}).toArray()), /ana|acme|Zebedee|10\.9\.8/)
  const { month } = await growth.ownSummary(Date.now())
  assert.deepEqual([month.videos.finished, month.chat.refused, month.broke.n, 'people' in month], [1, 1, 1, false])
  settings.growth = { enabled: false }
  assert.equal(await own('ana', { step: 'kept' }), false)
  assert.deepEqual(await growth.ownSummary(Date.now()), { on: false })
  delete settings.growth
})
