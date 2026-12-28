// "Make a copy" brings the presentation of a slate along, as its maker left it: published or not, with the steps they changed,
// deleted and set in 3D, and with what they changed since they published it. What only somebody else has is never copied.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/copy-brings-steps.test.mjs
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { stepKey } from '../web/app/imports/api/common/speaker-notes.mjs'
import { deckFor } from '../web/app/imports/ui/components/presentations/presentationCompose.mjs'
import { PLAN_VERSION } from '../web/app/imports/ui/components/presentations/presentationPlan.mjs'
import { styledDeck } from '../web/app/imports/ui/components/presentations/pageLook.mjs'
import { slateLayout } from '../web/app/server/methods/presentationLayout.mjs'

meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
await import('../web/app/server/methods/creative-slates.js')
await import('../web/app/server/methods/slates.js')
await import('../web/app/server/methods/presentations.js')
const { relaySeats } = await import('../web/app/server/common/relay-seats-meteor.js')
after(() => relaySeats.stop())
const { registry } = await import('../web/app/server/actions/mount.js')
const { ddpMethodsFor } = await import('../web/app/server/actions/ddp.mjs')
const { Meteor, db } = meteor
Meteor.methods(ddpMethodsFor(registry, registry.list().filter(({ id }) => id === 'slates.copy'), {
  makeError: (code, reason, details) => new Meteor.Error(code, reason, details),
  loadUser: (userId) => Meteor.users.findOneAsync(userId, { fields: { _id: 1, isAnonymous: 1 } }),
  scopes: ['slates:read', 'slates:write'],
}))
const as = (userId) => ({ userId, connection: { id: `conn-${userId}`, clientAddress: '127.0.0.1' } })
const note = (id, text, x) => ({ options: { id, text, xPos: x, yPos: 0, width: 200, height: 80 }, relationships: { associations: [] } })
const NOTES = [note('goal', 'Open the second shop', 0), note('lease', 'Sign the lease', 400), note('team', 'Hire four people', 800), note('day', 'Opening day', 1200)]
const layoutOf = async (shareId) => slateLayout(await db.slates.findOne({ shareId })).layout
const page = (userId, method, args) => meteor.call(`presentations.${method}`, as(userId), ['update', 'publish'].includes(method) ? { marks: true, ...args } : args)
const load = (userId, shareId) => page(userId, 'load', { slate: { shareId, name: 'Shop' } })
const opened = async (userId, shareId) => styledDeck(await load(userId, shareId), await layoutOf(shareId)).viewpoints
const said = (steps) => steps.map((step) => [stepKey(step), step.narrative || '', step.duration, step.lift?.turn ?? null])
const copy = async (userId) => (await meteor.call('slates.copy', as(userId), { shareId: 'shop01' })).shareId
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><rect width="100" height="40"/></svg>'
const publish = async () => { const now = await load('ana', 'shop01'); return page('ana', 'publish', { slateShareId: 'shop01', version: 1, svg: SVG, rawSVG: '', presentationData: JSON.stringify(await layoutOf('shop01')), viewpoints: now.viewpoints, direction: now.direction, style: now.style }) }

async function begin() {
  meteor.resetDb()
  const member = (_id, orgId, more = {}) => ({ _id, orgId, isAnonymous: false, teams: [{ orgId, via: 'invite' }], emails: [{ address: `${_id}@example.com`, verified: true }], profile: { firstName: _id }, ...more })
  await db.organizations.insertMany([{ _id: 'A', name: 'A' }, { _id: 'B', name: 'B' }])
  await db.users.insertMany([member('ana', 'A', { isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }] }), member('ben', 'A'), member('eve', 'B')])
  await db.permissions.insertOne({ _id: 'p1', userId: 'ben', orgId: 'A', claimId: 'admin' })
  await db.slates.insertOne({ _id: 'shop', shareId: 'shop01', userId: 'ana', orgId: 'A', revision: 1, sharingRevision: 1, lastSaved: 1, options: { id: 'shop', name: 'Shop', isPrivate: true }, nodes: structuredClone(NOTES) })
  const layout = await layoutOf('shop01'), given = { version: 4, title: 'Shop', steps: [{ layout: 'title', nodeIds: ['goal'], caption: 'Shop' }, ...['goal', 'lease', 'team', 'day'].map((id) => ({ layout: 'focus', nodeIds: [id], kicker: '', caption: `About ${id}` }))] }
  const { direction, deck } = deckFor(layout, { direction: given, style: { id: 'editorial' }, name: 'Shop' })
  assert.ok(deck?.steps?.length > 3, 'THE SETUP IS WRONG: no steps')
  await db.slatePresentations.insertOne({ _id: 'talk', slateShareId: 'shop01', userId: 'ana', orgId: 'A', version: 1, name: 'Shop', automatic: false, planVersion: PLAN_VERSION, updated: 10, timestamp: 10, presentationData: JSON.stringify(layout), style: { id: 'editorial' }, direction,
    viewpoints: deck.steps, speakerNotes: [] })
}
/** A step deleted, one rewritten and one turned in 3D, as in the presenter → what plays then. */
async function changed(words = 'The landlord signs on Monday') {
  let { viewpoints, presentationId } = await load('ana', 'shop01'), at = viewpoints.findIndex((step) => String(step.nodeIds) === 'team')
  if (at >= 0) await page('ana', 'update', { presentationId, viewpoints: viewpoints.filter((_step, k) => k !== at), deletedViewpoint: { ...viewpoints[at], at } })
  ;({ viewpoints } = await load('ana', 'shop01')); at = viewpoints.findIndex((step) => String(step.nodeIds) === 'lease')
  const edited = { ...viewpoints[at], narrative: words, duration: 9000 }
  await page('ana', 'update', { presentationId, viewpoints: viewpoints.with(at, edited), updatedViewpoint: { ...edited, at } })
  await page('ana', 'update', { presentationId, scenes: [{ step: at, notes: stepKey(edited), set: { turn: 20 } }] })
  const now = said(await opened('ana', 'shop01'))
  assert.ok(now.some((step) => step[1] === words && step[2] === 9000 && step[3] === 20), 'THE SETUP IS WRONG: the changes are not kept'); return now
}

test('a copy of my own slate opens with the steps as I left them, never published', async () => {
  await begin(); const mine = await changed(), shareId = await copy('ana')
  assert.deepEqual(said(await opened('ana', shareId)), mine)
  const row = await db.slatePresentations.findOne({ slateShareId: shareId })
  assert.deepEqual([row.userId, Boolean(row.isPublished), row.isPublic, row.version], ['ana', false, false, 1])
  // the two are separate from then on
  const { viewpoints, presentationId } = await load('ana', shareId)
  await page('ana', 'update', { presentationId, viewpoints: viewpoints.slice(0, 2), deletedViewpoint: { ...viewpoints[2], at: 2 } })
  assert.deepEqual(said(await opened('ana', 'shop01')), mine)
})

test('changed since it was published: my copy has the changes, somebody else\'s what is published', async () => {
  await begin(); const before = await changed(); await publish()
  await db.slates.updateOne({ _id: 'shop' }, { $set: { 'options.isPublic': true, 'options.isPrivate': false } })
  const same = await copy('ana'); assert.deepEqual(said(await opened('ana', same)), before)
  const now = await changed('Signed!')
  assert.deepEqual(said(await opened('ana', await copy('ana'))), now)
  const theirs = await copy('eve'), row = await db.slatePresentations.findOne({ slateShareId: theirs })
  assert.equal(JSON.stringify(row).includes('Signed!'), false); assert.ok(JSON.stringify(row.viewpoints).includes('The landlord signs on Monday'))
})

test('a teammate who may edit the slate gets the published one, never one its maker has not published', async () => {
  await begin(); await changed()
  const shareId = await copy('ben')
  assert.equal(await db.slatePresentations.findOne({ slateShareId: shareId }), null)
  await publish(); await changed('Not said yet')
  const row = await db.slatePresentations.findOne({ slateShareId: await copy('ben') })
  assert.ok(row); assert.equal(JSON.stringify(row).includes('Not said yet'), false)
})
