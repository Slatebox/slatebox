// A design's presentation behind a link for anyone, as a published one plays it (server/shared-links/versions.mjs,
// imports/ui/components/presentations/designPlay.mjs): each piece once, in the size for the screen, whatever sizes stand on the
// slate; and steps somebody changed by hand play as they made them.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/shared-links-design.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'

process.env.SLATEBOX_3D = '1'
globalThis.Meteor = { settings: { public: { design: { on: true }, solids: { on: true } } } }
const { designHere } = await import('../web/app/imports/api/common/design/flag.mjs')
const { readPages } = await import('../web/app/imports/api/common/design/pages.mjs')
const { loadStarter, pagedPlans } = await import('../web/app/imports/api/common/make/starters.mjs')
const { pageDeck } = await import('../web/app/imports/ui/components/presentations/designPlay.mjs')
const { playerRow, versionContent } = await import('../web/app/server/shared-links/versions.mjs')
const { actionDeps, makeLinksWorld, person } = await import('./shared-links-world.mjs')
const { default: linkActions } = await import('../web/app/server/actions/links.mjs')

const EMPTY = { _id: 'slate-1', shareId: 'plan', userId: 'owner', revision: 1, lastSaved: 1, options: { id: 'slate-1', name: 'Reef', isPrivate: true, containerStyle: { backgroundColor: '#ffffff' } }, nodes: [], associations: [] }
async function invitation() {
  const starter = await loadStarter('reef-knot')
  return pagedPlans(starter, { first: 'invitation' }).plans.reduce((slate, { operations }) => ({ ...slate, ...applyPlanToJSON(slate, { message: 'a design', operations }).slate }), EMPTY)
}
const deckOf = (slate, more = {}) => ({ _id: 'deck1', slateShareId: 'plan', userId: 'owner', version: 1, name: 'Reef', viewpoints: readPages(slate.nodes).map((page) => ({ nodeIds: [page.id], narrative: '', camera: { fitFrame: true }, duration: 3500 })), ...more })
const names = (row, slate, screen) => pageDeck(row, screen)?.steps.map(({ nodeIds }) => readPages(slate.nodes).find((page) => page.id === nodeIds[0]).name) ?? null

test('an invitation with a story of it, behind a link: one page, the story on a phone held upright', async () => {
  assert.equal(designHere(), true, 'THE SETUP IS WRONG: the design studio is off')
  const slate = await invitation()
  assert.ok(readPages(slate.nodes).length > 1, 'THE SETUP IS WRONG: one size only')
  const row = JSON.parse(JSON.stringify(playerRow(await versionContent({ slate, row: deckOf(slate) }))))
  assert.deepEqual([names(row, slate), names(row, slate, { upright: true })], [['Invitation'], ['Story']])
})

test('steps somebody changed by hand play as they made them', async () => {
  const slate = await invitation()
  const row = JSON.parse(JSON.stringify(playerRow(await versionContent({ slate, row: deckOf(slate, { viewpointsManuallyChanged: { updated: [0], deleted: [] } }) }))))
  assert.equal(pageDeck(row), null, 'the pages do not take their place')
  assert.equal(row.viewpoints.length, readPages(slate.nodes).length)
})

test('a copy made from the link keeps nothing that was said for the player alone', async (t) => {
  const slate = await invitation(), world = await makeLinksWorld(t, { slates: [slate], decks: [deckOf(slate)] }), server = await world.server(), deps = actionDeps(world, server)
  const link = await server.links.share(person('owner'), await world.slate(), { copy: true })
  const copy = linkActions.find((action) => action.id === 'links.copy')
  const resource = await copy.load(person('other'), { linkId: link._id }, { deps })
  assert.ok(JSON.parse(resource.version.slate).options.pieces?.length, 'the link says it')
  await copy.handler(person('other'), { linkId: link._id }, { deps, now: () => new Date(), resource })
  const [{ row }] = deps.created
  assert.equal(row.nodes.length, slate.nodes.length)
  assert.equal('pieces' in row.options, false)
})
