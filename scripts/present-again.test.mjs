// Present pressed again keeps the presenter's speaker notes (2026-12-24): the automatic plan again for an unchanged slate
// opens the version there, published or not; a new version takes each step's words along, stored words before the
// agent's fresh drafts; words of a step that is gone stay kept, for the presenter alone. With a real plan (a stand-in
// model) and without one, unpublished and published, a second press with and without a change.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/present-again.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { slateLayout } from '../web/app/server/methods/presentationLayout.mjs'
import { PLAN_VERSION } from '../web/app/imports/ui/components/presentations/presentationPlan.mjs'
import { goneNotes, keepNotes, notesCarried, notesForSteps, withNotes } from '../web/app/imports/api/common/speaker-notes.mjs'

const answers = []
let sent = []
meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/common/s3Utils', { putS3Object: async () => {}, copyS3Object() {}, deleteS3Object() {}, listS3Keys() {}, readS3Object() {}, openS3Object() {}, s3ObjectExists() {}, createCloudFrontInvalidation() {} })
meteor.mock('server/ai-control', { snapshotHolder: { current: () => null } })
meteor.mock('server/common/photo-clean', { PHOTO_CLEAN_LIMITS: { maxBytes: 1e6 }, PhotoRefused: class extends Error {}, photoKind: () => 'png', cleanPhoto: async (bytes) => ({ bytes, type: 'image/png', ext: 'png', width: 10, height: 10 }) })
meteor.mock('server/methods/ai/req', { default: async (opts) => { sent.push(opts); return answers.shift() ?? { abort: true, abortMessage: 'no provider in this test' } } })
meteor.mock('server/methods/ai/ai-settings', { aiSettings: {}, auxCredential: async () => null, resolveRequestConnection: async () => null, surfaceOffFor: async () => null, guardedFetch: () => fetch })
meteor.Meteor.settings = { public: { env: 'dev' }, aws: { imageBucket: 'pictures', cloudUrl: 'https://files.example' } }
await import('../web/app/server/methods/presentations.js')
const { provenanceRecord } = await import('../web/app/imports/api/common/infographics/model.mjs')
const { REMOTE_WORK } = await import('./infographic-compile-fixtures.mjs')
const { BASE_SUPPORT, compile } = await import('../web/app/imports/api/common/infographics/compile.mjs')
const { applyPlanToJSON } = await import('slateboxjs/operations')
const { db } = meteor
const quiet = async (fn) => { const { log, error, warn } = console; console.log = console.error = console.warn = () => {}; try { return await fn() } finally { Object.assign(console, { log, error, warn }) } }

const note = (id, text, x, y) => ({ options: { id, text, xPos: x, yPos: y, width: 160, height: 80 }, relationships: { associations: [] } })
const FOUR = [note('a', 'Launch', 0, 0), note('b', 'Goals', 300, 0), note('c', 'Risks', 0, 400), note('d', 'Next steps', 300, 400)]
const FIVE = [...FOUR, note('e', 'Budget', 900, 900)]
// the model's plan, with a draft of speaker notes for each part
const plan = (draft) => ({ json: { content: [{ type: 'tool_use', id: 't1', input: {
  name: 'Launch', description: 'The launch', openingNotes: `${draft} opening`, closingNotes: `${draft} closing`,
  segments: [
    { nodeIds: ['a', 'b'], narrative: 'Why', duration: 3000, layout: 'group', speakerNotes: `${draft} why` },
    { nodeIds: ['c', 'd'], narrative: 'What next', duration: 3000, layout: 'group', speakerNotes: `${draft} next` },
  ],
} }] } })

const press = (nodes) => quiet(() => meteor.call('presentations.analyze', { userId: 'ana' },
  { slate: { shareId: 'four', name: 'Launch' }, presentationData: JSON.stringify(slateLayout({ options: {}, nodes }).layout) }))
const decks = () => db.slatePresentations.find({ slateShareId: 'four' }, { sort: { version: 1 } }).toArray()
const write = async (row, texts) => db.slatePresentations.updateOne({ _id: row._id }, { $set: { speakerNotes: keepNotes(row.viewpoints, texts) } })
const said = (row) => notesForSteps(row.viewpoints, row.speakerNotes)

beforeEach(async () => {
  meteor.resetDb()
  answers.length = 0; sent = []
  await db.users.insertMany([{ _id: 'ana', profile: { name: 'Ana' } }])
  await db.slates.insertOne({ _id: 's1', shareId: 'four', userId: 'ana', options: { id: 's1', name: 'Launch' }, nodes: FOUR })
})

for (const published of [false, true]) {
  test(`no agent: pressed again on the same slate, the ${published ? 'published' : 'unpublished'} version opens with its notes`, async () => {
    const first = await press(FOUR)
    assert.equal(first.automatic, true)
    let [v1] = await decks()
    await write(v1, v1.viewpoints.map((_, i) => `mine ${i}`))
    if (published) await db.slatePresentations.updateOne({ _id: v1._id }, { $set: { isPublished: true } })
    const asked = sent.length
    const again = await press(FOUR)
    assert.equal(sent.length, asked + 1, 'the agent is asked again')
    assert.equal(again.presentationId, v1._id)
    assert.equal(again.version, 1)
    assert.equal(again.automatic, true)
    const rows = await decks()
    assert.equal(rows.length, 1, 'no new version')
    v1 = rows[0]
    assert.deepEqual(said(v1), v1.viewpoints.map((_, i) => `mine ${i}`))
  })

  test(`no agent: pressed again on a changed slate, the ${published ? 'published' : 'unpublished'} version's notes go with their steps`, async () => {
    await press(FOUR)
    const [v1] = await decks()
    await write(v1, v1.viewpoints.map((step) => `about ${step.nodeIds.map(String).sort().join('')}`))
    if (published) await db.slatePresentations.updateOne({ _id: v1._id }, { $set: { isPublished: true } })
    await db.slates.updateOne({ shareId: 'four' }, { $set: { nodes: FIVE } })
    await press(FIVE)
    const rows = await decks()
    // published: a new version beside it; unpublished: the automatic one is made again in place
    assert.equal(rows.length, published ? 2 : 1)
    const now = rows.at(-1)
    if (published) assert.deepEqual(said(rows[0]), v1.viewpoints.map((step) => `about ${step.nodeIds.map(String).sort().join('')}`), 'the published one is untouched')
    // every step of the new plan that shows the same notes as one before says what was written for it
    const before = new Map(v1.viewpoints.map((step) => [step.nodeIds.map(String).sort().join(''), `about ${step.nodeIds.map(String).sort().join('')}`]))
    now.viewpoints.forEach((step, i) => {
      const key = step.nodeIds.map(String).sort().join('')
      if (before.has(key)) assert.equal(said(now)[i], before.get(key), `step ${i} (${key})`)
    })
    // and nothing written is lost: what no step takes now stays kept, readable by the presenter
    const kept = [...said(now), ...goneNotes(now.viewpoints, now.speakerNotes)].filter(Boolean)
    for (const text of new Set(said(v1).filter(Boolean))) assert.ok(kept.includes(text), `${text} is kept`)
  })
}

test('a real plan: unchanged, it opens as it is; changed, the new version keeps what was written over the agent\'s drafts', async () => {
  answers.push(plan('draft one'))
  await press(FOUR)
  let [v1] = await decks()
  assert.equal(v1.automatic, false)
  assert.ok(said(v1).some((text) => text.startsWith('draft one')), 'the agent drafted the notes')
  // the presenter writes their own on the first part
  const why = v1.viewpoints.findIndex((step) => step.narrative === 'Why')
  assert.ok(why > 0)
  await db.slatePresentations.updateOne({ _id: v1._id }, { $set: { speakerNotes: withNotes(v1.viewpoints, v1.speakerNotes, [{ step: why, text: 'My own words on why' }]) } })
  ;[v1] = await decks()
  // pressed again on the same slate: the kept plan opens, no model asked
  const asked = sent.length
  const same = await press(FOUR)
  assert.equal(sent.length, asked)
  assert.equal(same.presentationId, v1._id)
  // the slate changed: a new plan, a new version
  await db.slates.updateOne({ shareId: 'four' }, { $set: { nodes: FIVE } })
  answers.push(plan('draft two'))
  const next = await press(FIVE)
  assert.equal(next.version, 2)
  const v2 = (await decks()).at(-1)
  const whyNow = v2.viewpoints.findIndex((step) => step.narrative === 'Why')
  assert.equal(said(v2)[whyNow], 'My own words on why', 'stored words before fresh drafts')
  const nextNow = v2.viewpoints.findIndex((step) => step.narrative === 'What next')
  assert.equal(said(v2)[nextNow], 'draft one next', 'the agent\'s words kept on the deck before stay too')
  // the answer the page gets is the stored notes, not the fresh drafts
  assert.deepEqual(notesForSteps(next.viewpoints, next.speakerNotes), said(v2))
  // version 1 is as it was
  assert.equal(said((await decks())[0])[why], 'My own words on why')
})

test('a plan stored without the board\'s lanes counts as changed: planned once again, and the notes stay', async () => {
  // the board's lanes came after Present measured the slate (?present=1 before the fix): stored without them
  const lanes = [note('lane-next', 'Next', 0, 900), note('lane-doing', 'Doing', 400, 900)]
  await press(FOUR)
  const [v1] = await decks()
  await write(v1, v1.viewpoints.map((_, i) => `mine ${i}`))
  await db.slates.updateOne({ shareId: 'four' }, { $set: { nodes: [...FOUR, ...lanes] } })
  const asked = sent.length
  await press([...FOUR, ...lanes])
  assert.equal(sent.length, asked + 1, 'planned again')
  const [now] = await decks()
  assert.ok(now.viewpoints.length > v1.viewpoints.length, 'with the lanes')
  const kept = [...said(now), ...goneNotes(now.viewpoints, now.speakerNotes)].filter(Boolean).sort()
  assert.deepEqual(kept, v1.viewpoints.map((_, i) => `mine ${i}`).sort())
  // once more on the same slate: nothing more is planned into a new version
  await press([...FOUR, ...lanes])
  assert.equal((await decks()).length, 1)
})

test('notes whose step is gone: kept by every save, the presenter\'s alone, never a step\'s notes', () => {
  const steps = [{ nodeIds: ['a', 'b', 'c'], narrative: 'All' }, { nodeIds: ['a'], narrative: 'A' }, { nodeIds: ['b'], narrative: 'B' }]
  const stored = keepNotes(steps, ['Hello', 'On a', 'On b'])
  const fewer = [steps[0], steps[1]]
  // a new plan without step B: its words stay kept, not on any step
  const carried = notesCarried(steps, stored, fewer, [])
  assert.deepEqual(notesForSteps(fewer, carried), ['Hello', 'On a'])
  assert.deepEqual(goneNotes(fewer, carried), ['On b'])
  // a later edit of another step keeps them too
  const edited = withNotes(fewer, carried, [{ step: 1, text: 'On a, again' }])
  assert.deepEqual(notesForSteps(fewer, edited), ['Hello', 'On a, again'])
  assert.deepEqual(goneNotes(fewer, edited), ['On b'])
  // the step back: its words come back with it
  assert.deepEqual(notesForSteps(steps, edited), ['Hello', 'On a, again', 'On b'])
  // drafts only where nothing was written
  assert.deepEqual(notesForSteps(fewer, notesCarried(steps, stored, fewer, keepNotes(fewer, ['draft all', 'draft a']))), ['Hello', 'On a'])
  assert.deepEqual(notesForSteps(steps, notesCarried(steps, keepNotes(steps, ['', 'On a', '']), steps, keepNotes(steps, ['draft all', 'draft a', 'draft b']))), ['draft all', 'On a', 'draft b'])
  // nothing kept before: the drafts as they are
  const drafts = keepNotes(fewer, ['x', 'y'])
  assert.deepEqual(notesCarried(steps, [], fewer, drafts), drafts)
})

// An infographic's steps come with notes of its own (graphic.speakerNotes): pressed again on the automatic deck, the
// presenter's words stay over them, published or not, the slate changed or not (reader-three's case, 2026-12-24).
function infographic() {
  const c = compile(REMOTE_WORK, { styleId: 'editorial', layout: 'grid', frame: 'portrait', engine: BASE_SUPPORT })
  const slate = c.plans.reduce((s, plan) => applyPlanToJSON(s, plan, { requireMatches: false }).slate, { options: { name: 'x' }, nodes: [] })
  const r = c.record
  slate.options.infographic = r?.provenance ? r : provenanceRecord({ content: r.content, look: { styleId: r.styleId, layout: r.layout, frame: r.frame?.preset } })
  return slate
}
const pressInfo = (slate) => quiet(() => meteor.call('presentations.analyze', { userId: 'ana' },
  { slate: { shareId: 'four', name: 'Launch' }, useInfographicSteps: true, presentationData: JSON.stringify(slateLayout({ options: slate.options, nodes: slate.nodes }).layout) }))
for (const published of [false, true]) for (const change of ['none', 'one word']) test(`infographic, ${published ? 'published' : 'unpublished'}, slate changed: ${change}: my own speaker notes stay`, async () => {
  const slate = infographic()
  await db.slates.updateOne({ shareId: 'four' }, { $set: { nodes: slate.nodes, options: { ...slate.options, id: 's1' } } })
  await pressInfo(slate)
  const [v1] = await decks()
  assert.ok(v1.viewpoints.length > 3, 'steps'); assert.ok(said(v1).some(Boolean), 'it came with notes')
  await db.slatePresentations.updateOne({ _id: v1._id }, { $set: { speakerNotes: withNotes(v1.viewpoints, v1.speakerNotes, [{ step: 1, text: 'MY OWN WORDS' }]), ...(published && { isPublished: true }) } })
  if (change !== 'none') {
    const at = slate.nodes.findIndex((n) => String(n.options.text || '').length > 3); slate.nodes[at].options.text += ' now'
    await db.slates.updateOne({ shareId: 'four' }, { $set: { nodes: slate.nodes } })
  }
  await pressInfo(slate)
  const rows = await decks(), now = rows.at(-1)
  assert.equal(said(now)[1], 'MY OWN WORDS')
})

test('no agent: a style worn since is no other slate: the version there opens in that style, and nothing new is made', async () => {
  // what the page sends for a slate that wears a style: the person's own notes, all moved by the corner the art made, and the layout as drawn
  const moved = FOUR.map((one) => ({ ...one, options: { ...one.options, xPos: one.options.xPos + 1968, yPos: one.options.yPos + 300 } }))
  const text = (nodes) => JSON.stringify(slateLayout({ options: {}, nodes }).layout), art = note('sb-stage-1-title', 'Launch', -400, 0)
  const dressed = (nodes) => quiet(() => meteor.call('presentations.analyze', { userId: 'ana' }, { slate: { shareId: 'four', name: 'Launch' }, presentationData: text(nodes), drawnData: text([...nodes, art]) }))
  for (const keyless of [false, true]) {
    await db.slatePresentations.deleteMany({})
    await press(FOUR)
    const [v1] = await decks()
    await db.slatePresentations.updateOne({ _id: v1._id }, { $set: { deck: { version: 5, style: { id: 'calm' }, decor: [], steps: v1.viewpoints.map((step) => ({ ...step, box: { x: 0, y: 0, width: 400, height: 300 } })) }, ...(keyless && { layoutKey: null }) } })
    const again = await dressed(moved)
    assert.equal(again.presentationId, v1._id, keyless ? 'a version kept without a key too' : 'the version there')
    assert.equal(again.deck?.style?.id, 'calm')
    assert.equal((await decks()).length, 1)
  }
  // one note's words changed: that is another slate
  await dressed(moved.map((one) => (one.options.id === 'a' ? { ...one, options: { ...one.options, text: 'Launch in May' } } : one)))
  assert.equal((await decks()).length, 2)
})

test('a slate too large to plan opens the presentation there is: a library copy, one published, one changed by hand, one an agent made while it was smaller', async () => {
  const many = Array.from({ length: 301 }, (_, i) => note(`n${i}`, `Note ${i}`, (i % 20) * 200, Math.floor(i / 20) * 120))
  await db.slates.updateOne({ _id: 's1' }, { $set: { nodes: many } })
  const told = [{ nodeIds: ['n0'], narrative: 'The one that is told', duration: 4000 }, { nodeIds: ['n7'], narrative: 'And then this', duration: 4000 }]
  const kept = async (more) => { await db.slatePresentations.deleteMany({}); await db.slatePresentations.insertOne({ _id: 'p1', slateShareId: 'four', userId: 'ana', version: 1, name: 'Told', viewpoints: told, ...more }); return press(many) }
  for (const more of [{ libraryCopy: true }, { isPublished: true, automatic: false }, { viewpointsManuallyChanged: true, automatic: false }, { automatic: false, planVersion: PLAN_VERSION, layoutKey: 'as it was with 290 notes' }, { automatic: false, planVersion: 1 }]) {
    const opened = await kept(more), says = JSON.stringify(more)
    assert.equal(opened.presentationId, 'p1', says)
    assert.equal(opened.automatic, false, says)
    assert.deepEqual(opened.viewpoints.map(({ narrative }) => narrative), ['The one that is told', 'And then this'], says)
    assert.equal(opened.reason, undefined, says)
  }
  // nothing of the person's own to keep: said as before, and no agent is asked
  assert.match((await kept({ automatic: true })).reason, /more than 300 notes/)
  await db.slatePresentations.deleteMany({})
  assert.match((await press(many)).reason, /more than 300 notes/)
  assert.equal(sent.length, 0)
})

test('a slate that grew too large to plan: refining says why and leaves the presentation as it is', async () => {
  const many = Array.from({ length: 301 }, (_, i) => note(`n${i}`, `Note ${i}`, (i % 20) * 200, Math.floor(i / 20) * 120))
  await db.slates.updateOne({ _id: 's1' }, { $set: { nodes: many } })
  await db.slatePresentations.deleteMany({})
  await db.slatePresentations.insertOne({ _id: 'p1', slateShareId: 'four', userId: 'ana', version: 1, name: 'Told', automatic: false, planVersion: PLAN_VERSION, viewpoints: [{ nodeIds: ['n0'], narrative: 'The one that is told', duration: 4000 }] })
  const before = JSON.stringify(await decks())
  // (an answer without steps would take the place of the ones on the screen)
  await assert.rejects(quiet(() => meteor.call('presentations.analyze', { userId: 'ana' }, { slate: { shareId: 'four', name: 'Launch' }, refinementMessage: 'make it shorter', presentationData: JSON.stringify(slateLayout({ options: {}, nodes: many }).layout) })), /more than 300 notes/)
  assert.equal(JSON.stringify(await decks()), before)
  assert.equal(sent.length, 0)
})
