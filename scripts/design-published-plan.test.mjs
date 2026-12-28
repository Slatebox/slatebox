// A published design plays page by page for whoever opens its link, however the plan of its presentation turned out
// (imports/ui/components/presentations/designPlay.mjs). The agent that plans it may ask for steps in 3D by itself, or the plan comes
// without an art direction; both used to show a visitor every page at once, and a count of the presenter's steps. What a person put
// in 3D, changed, or linked to another slate plays as they made it. With a stand-in model and the real methods.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/design-published-plan.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const answers = []
meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/common/s3Utils', { putS3Object: async () => {}, copyS3Object() {}, deleteS3Object() {}, listS3Keys() {}, readS3Object() {}, openS3Object() {}, s3ObjectExists() {}, createCloudFrontInvalidation() {} })
meteor.mock('server/ai-control', { snapshotHolder: { current: () => null } })
meteor.mock('server/common/photo-clean', { PHOTO_CLEAN_LIMITS: { maxBytes: 1e6 }, PhotoRefused: class extends Error {}, photoKind: () => 'png', cleanPhoto: async (bytes) => ({ bytes, type: 'image/png', ext: 'png', width: 10, height: 10 }) })
meteor.mock('server/methods/ai/req', { default: async () => answers.shift() ?? { abort: true, abortMessage: 'no provider in this test' } })
meteor.mock('server/methods/ai/ai-settings', { aiSettings: {}, auxCredential: async () => null, resolveRequestConnection: async () => null, surfaceOffFor: async () => null, guardedFetch: () => fetch })
process.env.SLATEBOX_3D = '1'
meteor.Meteor.settings = { public: { env: 'dev', baseUrl: 'https://example.com', solids: { on: true }, design: { on: true } }, aws: { imageBucket: 'pictures', cloudUrl: 'https://files.example' } }
globalThis.Meteor = meteor.Meteor // (the switches of the studio and of 3D are read there)
await import('../web/app/server/methods/presentations.js')
const { designHere } = await import('../web/app/imports/api/common/design/flag.mjs')
const { solidsHere } = await import('../web/app/imports/api/common/solids/flag.mjs')
const { slateLayout } = await import('../web/app/server/methods/presentationLayout.mjs')
const { pageSteps, pageDeck } = await import('../web/app/imports/ui/components/presentations/designPlay.mjs')
const { publishedLook } = await import('../web/app/imports/ui/components/presentations/libraryPlay.mjs')
const { db } = meteor
const quiet = async (fn) => { const { log, error, warn } = console; console.log = console.error = console.warn = () => {}; try { return await fn() } finally { Object.assign(console, { log, error, warn }) } }

const at = (id, x, y, width, height, more) => ({ options: { id, text: '', xPos: x, yPos: y, x, y, width, height, backgroundColor: '#0f3d33', textOpacity: 1, ...more }, relationships: { associations: [] } })
/** A page of a design: its drawing (a filled shape or two) and its words. With this many lines of words the composer leaves the wordless
 * drawing's own step out, and the 3D the agent asked for on it stays behind in the direction alone: what the live site had. */
const page = (k) => [
  at(`page${k}`, k * 1000, 0, 816, 1056, { page: { v: 1, unit: 'in', w: 8.5, h: 11 } }),
  at(`knot${k}`, k * 1000 + 60, 300, 600, 300, { pageId: `page${k}`, backgroundColor: '#ff7755' }),
  at(`name${k}`, k * 1000 + 60, 80, 600, 120, { pageId: `page${k}`, text: 'Wren and Otis', backgroundColor: 'transparent', fontSize: 72 }),
  at(`day${k}`, k * 1000 + 60, 700, 600, 60, { pageId: `page${k}`, text: 'Saturday, September 18', backgroundColor: 'transparent', fontSize: 28 }),
  at(`place${k}`, k * 1000 + 60, 780, 600, 60, { pageId: `page${k}`, text: 'The orchard on Mill Road', backgroundColor: 'transparent', fontSize: 28 }),
  at(`rsvp${k}`, k * 1000 + 60, 860, 600, 60, { pageId: `page${k}`, text: 'Tell us by August 1', backgroundColor: 'transparent', fontSize: 24 }),
]
const design = (count, more = []) => ({ options: { id: 's1', name: 'Wren and Otis', containerStyle: { backgroundColor: '#ffffff' } }, nodes: [...Array.from({ length: count }, (_, k) => page(k)).flat(), ...more] })
// The agent's plan, as it answered on a design of three sizes: the drawing of each page and its words. lifts: with some of it in 3D.
const plan = (count, lifts) => ({ json: { content: [{ type: 'tool_use', id: 't1', input: {
  name: 'Orchard Invitation Preview', description: 'An invitation', opening: 'One invitation', closing: 'Which one goes first?', style: 'editorial', title: 'Wren and Otis',
  segments: Array.from({ length: count }, (_, k) => [
    { nodeIds: [`page${k}`, `knot${k}`], narrative: 'The knot', duration: 3000, layout: 'focus', ...(lifts && { lift: { move: k ? 'rise' : 'hold', why: 'the knot stands out' } }) },
    { nodeIds: ['name', 'day', 'place', 'rsvp'].map((id) => `${id}${k}`), narrative: 'Who and when', duration: 3000, layout: 'group' },
  ]).flat(),
} }] } })
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M0 0h10v10z"/></svg>'
const own = { userId: 'ana' }
const rowOf = () => db.slatePresentations.findOne({ slateShareId: 'wed' }, { sort: { version: -1 } })
const layoutOf = (slate) => JSON.stringify(slateLayout(slate).layout)
async function planned(slate, answer) {
  await db.slates.insertOne({ _id: 's1', shareId: 'wed', userId: 'ana', orgId: 'A', revision: 1, ...slate, options: { ...slate.options, isPublic: true, isPrivate: false } })
  if (answer) answers.push(answer)
  const made = await quiet(() => meteor.call('presentations.analyze', own, { slate: { shareId: 'wed', name: slate.options.name }, presentationData: layoutOf(slate) }))
  assert.equal(made.automatic, !answer, 'who planned it')
  return made
}
/** Publish as the page does; `plain`: from a page whose steps have no art direction. */
const publish = async (slate, { plain = false, viewpoints } = {}) => {
  const row = await rowOf()
  assert.ok(await quiet(() => meteor.call('presentations.publish', own, { marks: true, slateShareId: 'wed', version: row.version, svg: SVG, rawSVG: '', background: '#ffffff', name: row.name, presentationData: JSON.parse(layoutOf(slate)),
    viewpoints: viewpoints ?? row.viewpoints, slateJSON: JSON.stringify(slate), ...(!plain && { direction: row.direction, style: row.style }) })), 'published')
}
const visitor = async () => JSON.parse(JSON.stringify((await quiet(() => meteor.call('presentations.forPlayer', { userId: null }, { slateShareId: 'wed', asPublished: true }))).presentation))
/** The pages a visitor goes through; null when it plays the presenter's steps. */
const pagesFor = (row) => (publishedLook(row) && pageDeck(row)?.steps.map(({ nodeIds }) => nodeIds[0])) ?? null
const names = (count) => Array.from({ length: count }, (_, k) => `page${k}`)

beforeEach(async () => {
  // (with either switch off nothing here is tested: a design would play its drawing with steps, and be red or green for another reason)
  assert.equal(designHere(), true, 'THE SETUP IS WRONG: the design studio is off in this test')
  assert.equal(solidsHere(), true, 'THE SETUP IS WRONG: 3D is off in this test')
  meteor.resetDb(); answers.length = 0
  await db.users.insertOne({ _id: 'ana', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }], profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.organizations.insertOne({ _id: 'A', name: 'A' })
})

for (const count of [1, 3]) {
  const pages = count === 1 ? 'one page' : 'three pages'
  for (const [how, answer] of [['planned with steps in 3D by the agent', true], ['planned flat by the agent', false], ['with the steps Slatebox makes itself', null]]) {
    test(`a design of ${pages}, ${how}, goes page by page`, async () => {
      const slate = design(count)
      await planned(slate, answer === null ? null : plan(count, answer))
      await publish(slate)
      const row = await visitor()
      assert.deepEqual(pagesFor(row), names(count))
      assert.ok(row.viewpoints.length > count, 'its presenter still has the steps')
    })
  }
  test(`a design of ${pages} whose steps have no art direction goes page by page`, async () => {
    const slate = design(count)
    await planned(slate, plan(count, false))
    await db.slatePresentations.updateMany({}, { $set: { direction: null, style: null } })
    await publish(slate, { plain: true })
    assert.deepEqual(pagesFor(await visitor()), names(count))
  })
}

test('a step somebody put in 3D plays as they made it, on an agent\'s plan and on Slatebox\'s own; flat again, it goes page by page', async () => {
  for (const answer of [plan(3, true), null]) {
    await db.slates.deleteMany({}); await db.slatePresentations.deleteMany({})
    const slate = design(3)
    await planned(slate, answer)
    const row = await rowOf()
    const press = (lift) => quiet(() => meteor.call('presentations.update', own, { presentationId: row._id, marks: true, lifts: [{ step: 1, lift }] }))
    await press({})
    await publish(slate)
    assert.equal(pagesFor(await visitor()), null, 'in 3D by hand')
    assert.deepEqual((await visitor()).viewpoints[1].lift, {})
    await press({ off: true })
    await publish(slate)
    assert.deepEqual(pagesFor(await visitor()), names(3), 'flat again')
  }
})

test('steps changed by hand and a step on another slate play as they were made', async () => {
  const slate = design(3)
  await planned(slate, plan(3, true))
  await publish(slate)
  const row = await visitor()
  assert.ok(pageSteps(row))
  assert.equal(pageSteps({ ...row, viewpointsManuallyChanged: { updated: [1], deleted: [] } }), null)
  assert.equal(pageSteps({ ...row, viewpoints: row.viewpoints.map((step, k) => (k === 1 ? { ...step, slate: 'other' } : step)) }), null)
})

test('one planned before: 3D its agent asked for and did not get does not count, 3D on a step that plays does', async () => {
  const slate = design(3), steps = names(3).map((id) => ({ nodeIds: [id], narrative: 'Words', duration: 3000 }))
  const before = (lift, more) => pageSteps({ automatic: false, viewpoints: steps.map((step, k) => (k === 1 ? { ...step, lift } : step)), slateJSON: JSON.stringify(slate), ...more })?.length ?? null
  // as on the live site on 2026-12-26: no step is in 3D, but its direction still holds what the agent had asked for
  const left = { direction: { steps: steps.map((step) => ({ ...step, lift: { move: 'rise' } })) } }
  assert.equal(before(undefined, left), 3)
  assert.equal(before({ off: true }, left), 3, 'flat again')
  // whose it is can't be told from the step, and somebody's work is not taken for the agent's
  for (const lift of [{}, { move: 'hold' }, { tilt: 40 }, { move: 'hold', set: true }]) assert.equal(before(lift, left), null, JSON.stringify(lift))
  // the same row in the store: 3D is pressed on it now, then it is published
  await planned(slate, plan(3, false))
  const row = await rowOf()
  await db.slatePresentations.updateOne({ _id: row._id }, { $set: { 'direction.steps': row.direction.steps.map((step) => ({ ...step, lift: { move: 'rise' } })) } })
  await publish(slate)
  assert.deepEqual(pagesFor(await visitor()), names(3))
  await quiet(() => meteor.call('presentations.update', own, { presentationId: row._id, marks: true, lifts: [{ step: 1, lift: {} }] }))
  await publish(slate)
  assert.equal(pagesFor(await visitor()), null, 'in 3D by hand')
})

test('a slate with a plan beside its pages keeps the 3D its agent asked for', async () => {
  const slate = design(1, ['A plan', 'And more', 'And still more'].map((text, i) => at(`loose${i}`, 1000 + i * 400, 0, 300, 200, { text, fontSize: 28, foregroundColor: '#ffffff' })))
  const answer = plan(1, false)
  answer.json.content[0].input.segments.push({ nodeIds: ['loose0', 'loose1', 'loose2'], narrative: 'The plan', duration: 3000, layout: 'group', lift: { move: 'rise', why: 'a group' } }, { nodeIds: ['day0'], narrative: 'The day', duration: 3000, layout: 'focus' })
  await planned(slate, answer)
  const row = await rowOf()
  assert.ok(row.viewpoints.some(({ lift }) => lift), 'in 3D')
  await publish(slate)
  assert.equal(pagesFor(await visitor()), null)
})
