// A public course made from a slate whose board keeps a note back: made and published by the app's own actions, with a
// stand-in for the model alone, which writes everything it was shown of the slate into the course. By somebody who may only
// look at the slate, the note's words are nowhere in what was kept, asked, published, drawn or found; by an editor they are.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/hidden-notes-course.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { BIG_DRAFT, webFetch } from './public-builder-fixture.mjs'

// (a course cites its source by its address, and that is https)
meteor.Meteor.settings.public = { ...meteor.Meteor.settings.public, baseUrl: 'https://app.example' }
const routes = []
const router = { use: (path, handler) => routes.push([path, handler]) }
meteor.mock('meteor/webapp', { WebApp: { connectHandlers: router, rawConnectHandlers: { use() {} }, handlers: router, rawHandlers: { use() {} } }, WebAppInternals: {} })
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })

const asked = []
// what the model was shown of the slate: every short line of it (the slate's long notes are only there to teach something)
const shown = () => [...new Set(asked.flatMap((text) => text.split(/\\n|\n/)).filter((line) => /\bword\b/i.test(line)).map((line) => line.replace(/\[?https?:\S+\]?/g, '').replace(/[\\"[\]{}]/g, ' ').trim().slice(-160)))]
function echo() {
  const said = shown().join(' ; ').slice(0, 600) || 'nothing'
  const draft = structuredClone(BIG_DRAFT)
  const own = (value) => { if (Array.isArray(value)) value.forEach(own); else if (value && typeof value === 'object') for (const key of Object.keys(value)) { if (key === 'artifactIds' || key === 'citeIds') value[key] = ['a1']; else if (key === 'artifactId') value[key] = 'a1'; else if (key === 'quoteId' || key === 'videoId') delete value[key]; else own(value[key]) } }
  own(draft)
  draft.title = `Harbor ${said}`.slice(0, 80); draft.summary = `Harbor ${said}`.slice(0, 200)
  for (const step of [draft.overview, ...draft.sections].flatMap((section) => section.steps)) { if (step.kind === 'chapter') step.body = said.slice(0, 300); if (step.kind === 'exhibit') step.whyItMattered = said.slice(0, 300) }
  draft.finale.body = said.slice(0, 300)
  return draft
}
meteor.mock('server/methods/ai/req', { default: async (options) => {
  asked.push(JSON.stringify(options))
  const name = options.function_call?.name
  const input = { classify_course_topic: () => ({ verdict: 'ok', sensitive: [] }), judge_course_material: () => ({ verdict: 'ok', sensitive: [] }), draft_course_script: echo,
    plan_resource_course: () => ({ topic: `Harbor ${shown().join(' ')}`.slice(0, 80), audience: 'new', minutes: 15, reply: 'I read it.' }),
    review_course: () => ({ scores: { accuracy: 4, clarity: 4, depth: 4, engagement: 4, sources: 4 }, findings: [] }), revise_course_section: () => ({}) }[name]?.()
  if (!input) throw new Error(`the stand-in knows no ${name}`)
  return { json: { content: [{ type: 'tool_use', name, input }] } }
} })
const checker = await import('../web/app/server/learn/source-verify.mjs')
meteor.mock('server/learn/source-verify', { ...checker, createSourceVerifier: () => checker.createSourceVerifier({ fetchUrl: async (url) => webFetch(url), sleep: async () => {} }) })
await import('../web/app/server/methods/creative-slates.js')
const { registry } = await import('../web/app/server/actions/mount.js')
const { publicCourseBuilder } = await import('../web/app/server/learn/public-builder-meteor.js')
const crawl = await import('../web/app/server/seo/library-crawl.mjs')
const { createCourseOg } = await import('../web/app/server/learn/course-og.mjs')
const { publicCatalog } = await import('../web/app/server/learn/public-catalog-meteor.js')
process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
const { db } = meteor

const HIDDEN = /quokka|zanzibar|tripled|giraffe/i
const note = (id, text, x, y, more = {}, lines = []) => ({ options: { id, text, xPos: x, yPos: y, width: 200, height: 80, ...more }, relationships: { associations: lines.map(([lid, childId, label]) => ({ id: lid, parentId: id, childId, label, text: label, lineColor: '#333', lineWidth: 2 })) } })
const ABOUT = ['A harbor keeps its boats safe by breaking the waves before they reach the piers, so the outer wall is built first and checked after every winter storm.',
  'The harbor master writes down the height of the water twice a day, because a boat that comes in at low tide can touch the ground near the old pier.',
  'Every lamp on the wall has a number and a color, and a crew that knows the colors finds the entrance at night without any other help.',
  'When fog comes in, the horn sounds every two minutes, and boats wait outside until the pilot answers them by radio and gives them a place in the line.',
  'New crews walk the whole harbor on their first day, learn where the ropes are kept, and practice tying up at an empty pier before the first boat comes.']
const board = { version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'chip', laneId: 'tray' }],
  quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
  behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'] }] } }
const NODES = [note('intro', 'A plain word to begin', 0, 0, {}, [['l1', 'answer', 'zanzibar word']]), note('answer', 'The word quokka sales tripled', 300, 700, {}, [['l2', 'intro', 'zanzibar word back']]),
  note('cap', 'So the word is that sales tripled', 0, 900, { styleRole: 'caption' }), ...ABOUT.map((text, i) => note(`about${i}`, text, i * 300, 1200))]
const person = (userId) => ({ kind: 'person', userId, tokenId: null, tokenName: null, scopes: ['slates:read', 'slates:write', 'slates:share', 'projects:read'] })
const run = async (who, id, input) => (await registry.run(who, id, input, { inPage: true, confirmed: true })).body
const wait = (ms) => new Promise((done) => { setTimeout(done, ms) })

async function seed() {
  meteor.resetDb(); asked.length = 0
  await db.organizations.insertMany([{ _id: 'A', name: 'Team A' }])
  await db.users.insertMany(['owner', 'viewer', 'editor'].map((_id) => ({ _id, orgId: 'A', isAnonymous: false, teams: [{ orgId: 'A', via: 'invite' }], emails: [{ address: `${_id}@x.example`, verified: true }], profile: { firstName: 'Ada', lastName: 'Baker' } })))
  await db.slates.insertOne({ _id: 'named', shareId: 'share-named', userId: 'owner', orgId: 'A', sharingRevision: 1, revision: 1, nodes: NODES, nativeCanvasDrawing: true, creative: { revision: 1, model: { kind: 'workshop', version: 1, workshop: board } },
    options: { id: 'named', name: 'Harbor plan', isPrivate: true, creationBrief: 'A quokka plan', staticImage: 'https://files.x.example/quokka_1.png' } })
  await db.comments.insertOne({ _id: 'c1', slateId: 'named', nodeId: 'answer', text: 'giraffe words', timestamp: 1, createdByUserId: 'owner', createdByUserName: 'Ada' })
  await db.slateAccess.insertMany([['viewer', 'READ'], ['editor', 'EDIT']].map(([userId, slateAccessPermissionId]) => ({ _id: `${userId}-named`, slateId: 'named', type: 'private', userId, accessKey: `key-${userId}`, slateAccessPermissionId })))
}

// → every place the course is kept, asked, shown or found, as text, by its name
async function course(userId) {
  await seed()
  const who = person(userId)
  const started = await run(who, 'courses.fromSlate', { shareId: 'share-named', attest: true, go: true, credit: 'Ada Baker' })
  await publicCourseBuilder.settled(started.draftId)
  const [draft] = (await run(who, 'courses.build.status', { draftId: started.draftId })).drafts
  assert.equal(draft.stage, 'ready', JSON.stringify(draft.failure ?? draft).slice(0, 900))
  const published = await run(who, 'courses.publish', { draftId: started.draftId, topic: 'business', authorName: 'Ada Baker' })
  assert.equal(published.status, 'published', JSON.stringify(published).slice(0, 900))
  await wait(50)
  const places = { 'asked of the model': asked.join('\n'), 'shown while it is built': JSON.stringify([started, draft]), 'answered at publishing': JSON.stringify(published) }
  // everything stored, but the slate it was made from, its comments and its sharing
  for (const name of Object.keys(db)) {
    const rows = (await db[name].find({}).toArray()).filter((row) => !(name === 'slates' && row._id === 'named') && !(name === 'comments' && row.slateId === 'named'))
    if (rows.length) places[`stored: ${name}`] = JSON.stringify(rows)
  }
  const item = await db.libraryItems.findOne({ _id: published.itemId }), version = await db.libraryVersions.findOne({ itemId: item._id, n: item.publishedVersion })
  const app = { appOrigin: 'https://app.example' }, outline = crawl.itemOutline(item, version.content)
  places['its page'] = crawl.itemMainHtml(item, { ...app, outline }) + JSON.stringify(crawl.itemJsonLd(item, { ...app, outline }))
  const listed = [crawl.crawlEntry(item, app)] // (as it is listed once a reviewer let it be indexed)
  places['its search text'] = JSON.stringify([crawl.libraryIndexJson(listed, app), crawl.llmsLibrarySection(listed, app), crawl.coursesMainHtml(listed)])
  let cover = ''
  await createCourseOg({ catalog: publicCatalog, faces: {}, render: async (svg) => { cover = svg; return Buffer.from('png') } }).picture(item.slug)
  places['its cover'] = cover.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')
  places['its catalog card'] = JSON.stringify(await run(who, 'courses.catalog', {}))
  places['the course as it is opened'] = JSON.stringify(await run(who, 'courses.view', { itemId: item._id }))
  const source = await db.courseResources.findOne({}), [, handler] = routes.find(([path]) => path === '/courses/sources')
  places['the page of its source'] = await new Promise((done) => { handler({ url: `/${source._id}`, method: 'GET', headers: {} }, { writeHead() {}, setHeader() {}, end: (text) => done(String(text)) }, () => done('')) })
  return { places, item }
}
const NAMES = ['asked of the model', 'shown while it is built', 'stored: courseResources', 'stored: courseDrafts', 'stored: libraryItems', 'stored: libraryVersions', 'stored: slates', 'stored: slatePresentations',
  'its page', 'its search text', 'its cover', 'the course as it is opened', 'the page of its source']
const holding = (places, words) => Object.keys(places).filter((name) => words.test(places[name]))

test('an editor\'s course holds the note everywhere this test looks (or it would prove nothing)', async () => {
  const { places } = await course('editor')
  const found = holding(places, HIDDEN)
  assert.deepEqual(NAMES.filter((name) => !found.includes(name)), [], `found in: ${found.join(', ')}`)
})

test('a course made by somebody who may only look at the slate holds no word of the note, the lines to it or its caption', async () => {
  const { places } = await course('viewer')
  // the slate was read, and what the model was shown reached the course
  const plain = holding(places, /plain word to begin/i)
  assert.deepEqual(NAMES.filter((name) => !plain.includes(name)), [], `the plain note is in: ${plain.join(', ')}`)
  assert.deepEqual(holding(places, HIDDEN), [])
})
