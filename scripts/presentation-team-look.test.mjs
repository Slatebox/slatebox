// Whose colors and logo a presentation wears: the team's the slate belongs to, whichever team its owner or whoever presents has open. The server's own
// methods over a database in memory (meteor-stubs.mjs).
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { deckRecord } from '../web/app/server/methods/presentationDeck.mjs'
import { slateLayout } from '../web/app/server/methods/presentationLayout.mjs'
import { lookTeam } from '../web/app/server/teams/kit-team.mjs'

process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
await import('../web/app/server/permissions.js')
const { createPresentationFor, playerChrome } = await import('../web/app/server/methods/presentations.js')
const { db } = meteor
const COLOR = { A: '#112233', B: '#445566' }, both = ['A', 'B'].map((orgId) => ({ orgId, via: 'invite', joinedAt: new Date(0) }))
const inTeam = (orgId) => db.users.updateOne({ _id: 'ana' }, orgId ? { $set: { orgId } } : { $unset: { orgId: '' } })
const nodes = ['one', 'two', 'three'].map((id, i) => ({ options: { id, name: id, text: `The ${id}`, xPos: 100 + i * 300, yPos: 100, width: 160, height: 80 }, relationships: { associations: [] } }))
const slate = (id, more = {}) => db.slates.insertOne({ _id: id, shareId: `s${id}`, userId: 'ana', orgId: null, revision: 1, options: { name: 'Plan', isPublic: true }, nodes, ...more })
const deck = (id, more = {}) => db.slatePresentations.insertOne({ _id: `p${id}`, slateShareId: `s${id}`, userId: 'ana', orgId: 'A', version: 1, isPublished: true, publishedFor: `s${id}`, publishedAt: new Date(1), viewpoints: [{ nodeIds: ['one'], narrative: 'One', duration: 3000 }], ...more })
const plays = async (id) => { const { presentation, presentationMenuBgColorKey: bar, logoUrl } = await meteor.call('presentations.forPlayer', { userId: null }, { slateShareId: `s${id}`, asPublished: true }); assert.ok(presentation, 'it plays'); return [bar, logoUrl] }
const presents = async (id, userId = 'ana') => (await meteor.call('presentations.forPlayer', { userId }, { slateShareId: `s${id}` })).presentationMenuBgColorKey

beforeEach(async () => {
  meteor.resetDb()
  await db.users.insertOne({ _id: 'ana', orgId: 'A', teams: both, profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.users.insertOne({ _id: 'cy', orgId: 'B', teams: [both[1]], profile: { firstName: 'Cy' }, emails: [] })
  for (const orgId of ['A', 'B']) {
    await db.organizations.insertOne({ _id: orgId, name: orgId })
    await db.organizationSettings.insertOne({ _id: `s${orgId}`, orgId, type: 'preset', intentionId: 'default', value: { presentationMenuBgColorKey: COLOR[orgId], background: { colorValue: COLOR[orgId] } } })
    await db.organizationSettings.insertOne({ _id: `l${orgId}`, orgId, type: 'logo', value: { logoType: 'squareLogo', name: 'logo', url: `https://pictures.example/${orgId}.png` } })
  }
})

test('the slate\'s team, else the team it was made in, else the one its owner is in', () => {
  assert.equal(lookTeam({ orgId: 'A' }, { madeIn: 'B', ownerTeam: 'C' }), 'A')
  assert.equal(lookTeam({ orgId: null }, { madeIn: 'B', ownerTeam: 'C' }), 'B')
  assert.equal(lookTeam({}, { ownerTeam: 'C' }), 'C')
  assert.equal(lookTeam({}), null)
})
test('a published one keeps its bar and its logo while its owner opens another team, or none', async () => {
  await slate('team', { orgId: 'A' }); await deck('team')
  await slate('own'); await deck('own')
  const was = await plays('team')
  assert.equal(was[0], COLOR.A)
  for (const open of ['A', 'B', null]) { await inTeam(open); assert.deepEqual([await plays('team'), await plays('own')], [was, was], `with ${open} open`) }
})
test('the slate\'s team goes before the one it was made in, and a slate that moves takes its look along', async () => {
  await slate('moved', { orgId: 'B' }); await deck('moved')
  assert.equal((await plays('moved'))[0], COLOR.B)
})
test('an old one that names no team, on a slate in none, goes with its owner\'s team as before', async () => {
  await slate('old'); await deck('old', { orgId: undefined })
  assert.equal((await plays('old'))[0], COLOR.A)
  await inTeam('B')
  assert.equal((await plays('old'))[0], COLOR.B)
})
test('another version made since in another team, or somebody else\'s, does not change what plays; a shared link wears the same', async () => {
  await slate('two'); await deck('two')
  await db.slatePresentations.insertOne({ _id: 'next', slateShareId: 'stwo', userId: 'ana', orgId: 'B', version: 2, viewpoints: [] })
  await db.slatePresentations.insertOne({ _id: 'cys', slateShareId: 'stwo', userId: 'cy', orgId: 'B', version: 3, viewpoints: [] })
  await inTeam('B')
  assert.equal((await plays('two'))[0], COLOR.A)
  assert.equal((await playerChrome({ shareId: 'stwo', userId: 'ana', orgId: null })).presentationMenuBgColorKey, COLOR.A)
})
test('with none published the newest decides, not an older copy that says it is not', async () => {
  await slate('copy'); await deck('copy', { isPublished: false, orgId: 'A' })
  await db.slatePresentations.insertOne({ _id: 'newer', slateShareId: 'scopy', userId: 'ana', orgId: 'B', version: 2, viewpoints: [] })
  assert.equal((await playerChrome({ shareId: 'scopy', userId: 'ana', orgId: null })).presentationMenuBgColorKey, COLOR.B)
})
test('presenting in the app shows the bar the published one has; who may not read the slate gets their own team\'s', async () => {
  await slate('team', { orgId: 'A' }); await deck('team')
  await inTeam('B')
  assert.equal(await presents('team'), COLOR.A)
  await slate('shut', { orgId: 'A', options: { name: 'Shut', isPrivate: true } })
  assert.equal(await presents('shut', 'cy'), COLOR.B)
  // not saved yet
  assert.equal(await presents('unsaved'), COLOR.B)
})
test('published while another team is open, a slate with no background of its own stands on that of its own team', async () => {
  const board = { options: { name: 'Plan', isPublic: true }, nodes }
  await slate('bare', { orgId: 'A' })
  await inTeam('B')
  await createPresentationFor({ userId: 'ana', shareId: 'sbare' })
  const { layout } = slateLayout(board), viewpoints = [{ nodeIds: nodes.map(({ options }) => options.id), narrative: 'All of it', duration: 3000 }], style = { id: 'editorial' }
  const direction = { ...deckRecord({ layout, name: 'Plan', style }).direction, title: 'Plan', steps: viewpoints.map(({ nodeIds, narrative }) => ({ layout: 'group', nodeIds, caption: narrative })) }
  await db.slatePresentations.updateMany({}, { $set: { automatic: false, name: 'Plan', description: '', presentationData: layout, viewpoints, style, direction } })
  await meteor.call('presentations.publish', { userId: 'ana' }, { marks: true, slateShareId: 'sbare', version: 1, svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><g data-node-id="one"><text>The one</text></g></svg>', rawSVG: '', presentationData: layout, viewpoints, direction, style })
  const { slateJSON } = await db.slatePresentations.findOne({ slateShareId: 'sbare', isPublished: true })
  assert.match(slateJSON, new RegExp(COLOR.A))
  assert.doesNotMatch(slateJSON, new RegExp(COLOR.B))
})
