// A published presentation's drawing (server/methods/presentations.js publish, presentations/slateDrawing.mjs): one larger
// than a slate draws at once is not published, the person is told, and the version published before stays; a deck that
// holds one plays without it and says so.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/published-drawing.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { OVER, UNDER } from './drawing-samples.mjs'

process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
const app = '../web/app/server'
await import(`${app}/permissions.js`)
await import(`${app}/methods/slates.js`)
await import(`${app}/methods/presentations.js`)
const { DRAWING_LEFT_OUT, slateDrawingOf } = await import('../web/app/imports/ui/components/presentations/slateDrawing.mjs')

const { db } = meteor
const call = (userId, name, ...args) => meteor.call(name, { userId }, ...args)
const LAYOUT = { nodes: [{ nodeId: 'a', description: 'First', metrics: { bbox: { x: 0, y: 0, width: 100, height: 40 } }, childrenNodes: [] }] }
const SMALL = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><rect width="100" height="40" fill="#0ea5e9"/></svg>'
const pattern = `<defs><pattern id="p" width="10" height="10" patternUnits="userSpaceOnUse">${'<rect width="1" height="1"/>'.repeat(200)}</pattern></defs>`
const LARGE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40">${pattern}${'<rect fill="url(#p)" width="9" height="9"/>'.repeat(300)}</svg>`

beforeEach(async () => {
  meteor.resetDb()
  await db.users.insertOne({ _id: 'own', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }], profile: { firstName: 'own' }, emails: [{ address: 'own@example.com', verified: true }] })
  await db.organizations.insertOne({ _id: 'A', name: 'A' })
  await db.slates.insertOne({ _id: 'plan', shareId: 'planShare', userId: 'own', orgId: 'A', nodes: [{ options: { id: 'a', text: 'First', xPos: 0, yPos: 0, width: 100, height: 40 } }], options: { name: 'Plan' } })
  for (const version of [1, 2]) await db.slatePresentations.insertOne({ _id: `d${version}`, slateShareId: 'planShare', userId: 'own', orgId: 'A', author: 'own', version, updated: 10, timestamp: 10, presentationData: LAYOUT, viewpoints: [{ nodeIds: ['a'], narrative: '' }] })
})

const publish = (version, svg) => call('own', 'presentations.publish', { slateShareId: 'planShare', version, svg, rawSVG: svg, presentationData: LAYOUT, viewpoints: [{ nodeIds: ['a'], narrative: '' }] })

test('a presentation whose drawing is larger than a slate draws at once is not published, it says so, and the one published before stays', async () => {
  await publish(1, SMALL)
  assert.equal((await db.slatePresentations.findOne({ _id: 'd1' })).isPublished, true)
  await assert.rejects(publish(2, LARGE), (error) => /not published: its drawing is too large to show\. The version published before stays published\./.test(error.reason ?? error.message))
  const [one, two] = [await db.slatePresentations.findOne({ _id: 'd1' }), await db.slatePresentations.findOne({ _id: 'd2' })]
  assert.equal(one.isPublished, true, 'the version published before is still published')
  assert.ok(one.svg.includes('#0ea5e9'))
  assert.notEqual(two.isPublished, true)
})

test('a drawing that uses its words again more than a slate draws at once is not published, and a deck that holds one plays without it', async () => {
  await assert.rejects(publish(2, OVER), (error) => /its drawing is too large to show/.test(error.reason ?? error.message))
  assert.notEqual((await db.slatePresentations.findOne({ _id: 'd2' })).isPublished, true)
  assert.deepEqual(slateDrawingOf(OVER), { svg: '', left: true })
  assert.equal(slateDrawingOf(UNDER).left, false)
})

test('a deck that holds such a drawing plays without it and says so; an ordinary one is drawn, and each is read once', () => {
  assert.deepEqual(slateDrawingOf(LARGE), { svg: '', left: true })
  assert.match(DRAWING_LEFT_OUT, /too large to show.*The rest of the presentation plays/)
  const small = slateDrawingOf(SMALL)
  assert.equal(small.left, false)
  assert.match(small.svg, /^<svg[^>]*><rect/)
  assert.equal(slateDrawingOf(SMALL), small, 'the answer is kept')
  assert.deepEqual(slateDrawingOf(undefined), { svg: '', left: false })
})
