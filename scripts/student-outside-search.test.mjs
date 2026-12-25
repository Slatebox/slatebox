// The searches that ask another company (pictures, icons from The Noun Project, a course's web search) and the picture maker
// never carry a student account's words, nor those of a class's member or a guest on a class's slate: one test for each door, each run as the server runs it with
// the outside service counted, so a refusal that comes after the request would show. Built-in icons stay for everyone.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import CONSTANTS from '../web/app/imports/api/common/constants.js'
import { STUDENT_LOCKS, isStudentAnywhere } from '../web/app/imports/api/common/classroom.mjs'
import { CLASS_SLATE_MAKING_WORDS, CLASS_SLATE_WORDS, SCHOOL_ACCOUNT_ICONS_WORDS, STUDENT_PICTURE_WORDS, DECK_SLATE_GONE_WORDS, UNASKED_CLASS_WORDS, UNASKED_ICONS_NO_SLATE_WORDS, UNASKED_MAKING_UNSURE_WORDS, UNASKED_NO_SLATE_WORDS, UNASKED_UNSURE_WORDS } from '../web/app/server/classroom/outside-search.mjs'
import { createShapeService } from '../web/app/server/shapes/shape-service.mjs'
import { world as courseWorld } from './public-builder-fixture.mjs'
import { makeExecWorld } from './exec-test-world.mjs'

const asked = { pictures: [], icons: [], made: [] }
const PICTURE = { link: 'https://example.org/a.jpg', title: 'A', displayLink: 'example.org', image: { width: 200, height: 100, thumbnailLink: 'https://example.org/t.jpg', contextLink: 'https://example.org' } }
meteor.mock('node-fetch', { default: async (url) => { if (String(url).includes('stability')) { asked.made.push(String(url)); return { ok: true, json: async () => ({ artifacts: [{ base64: 'iVBORw0KGgo=' }] }) } } asked.pictures.push(String(url)); return { ok: true, json: async () => ({ items: [PICTURE], queries: {} }) } } })
meteor.mock('oauth', { default: { OAuth: class { get(url, a, b, done) { asked.icons.push(String(url)); done(null, JSON.stringify({ icons: [] })) } } } })
meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/common/s3Utils', { putS3Object: async () => {}, deleteS3Object() {}, listS3Keys() {}, readS3Object() {}, s3ObjectExists() {}, createCloudFrontInvalidation() {} })
const answers = []
let routes = 0 // how often a connection to a model was looked up
meteor.mock('server/ai-control', { snapshotHolder: { current: () => null } })
meteor.mock('server/common/photo-clean', { PHOTO_CLEAN_LIMITS: { maxBytes: 1e6 }, PhotoRefused: class extends Error {}, photoKind: () => 'png', cleanPhoto: async (bytes) => ({ bytes, type: 'image/png', ext: 'png', width: 10, height: 10 }) })
const requests = []
meteor.mock('server/methods/ai/req', { default: async (request) => { requests.push(request); return answers.shift() ?? { abort: true, abortMessage: 'no more answers' } } })
meteor.mock('server/methods/ai/ai-settings', {
  auxCredential: async (kind) => ({ 'google-cse': { apiKey: 'test', model: 'test' }, 'noun-project': { apiKey: 'test', apiSecret: 'test' }, stability: { apiKey: 'test' } })[kind] ?? null,
  resolveRequestConnection: async () => { routes += 1; return null }, surfaceOffFor: async () => null, guardedFetch: () => fetch,
})
meteor.Meteor.settings = { public: { env: 'dev' }, aws: { imageBucket: 'pictures', cloudUrl: 'https://files.example' }, nounProject: { key: 'test', secret: 'test' }, googleImageSearch: { apiKey: 'test', engineKey: 'test' } }
const images = await import('../web/app/server/methods/images.js')
await import('../web/app/server/methods/nounProject.js')
await import('../web/app/server/methods/presentations.js')
await import('../web/app/server/methods/stabilityai.js')
await import('../web/app/server/methods/slates.js')
const { agentIconsRefusal, agentPicturesRefusal, classCopyMark, outsideSearchRefusal } = await import('../web/app/server/classroom/outside-search-meteor.js')
const { createInfographicsService } = await import('../web/app/server/infographics/meteor.js')
const { makeHero } = await import('../web/app/server/infographics/pipeline.mjs')
const { installMeter } = await import('../web/app/server/metering/context.mjs')
const { default: processConversation } = await import('../web/app/server/methods/ai/processConversation.js')
meteor.Meteor.methods({ 'test.chat': (opts) => processConversation(opts) })
const { db } = meteor

const student = { userId: 'sam' }
const teacher = { userId: 'tess' }
const member = { userId: 'joy' }
const guest = { userId: 'gus' }
const quiet = async (fn) => { const { log, error, warn } = console; console.log = console.error = console.warn = () => {}; try { return await fn() } finally { Object.assign(console, { log, error, warn }) } }
const refused = (words) => (error) => error.error === 'classroom_blocked' && error.reason === words

beforeEach(async () => {
  meteor.resetDb()
  asked.pictures.length = asked.icons.length = asked.made.length = answers.length = 0
  await db.users.insertMany([
    { _id: 'sam', classroom: { student: true, ageBand: '13-17' } },
    // a school may switch agent features on for its students: the outside searches stay off
    { _id: 'kim', classroom: { student: true, ageBand: '13-17', agents: ['generation', 'presentation', 'course-public-build'] } },
    { _id: 'joy', teams: [{ orgId: 'class-team', role: 'student' }] },
    { _id: 'tess', orgId: 'class-team' },
    { _id: 'gus', isAnonymous: true },
  ])
  await db.organizations.insertMany([{ _id: 'class-team', classroom: { teacherId: 'tess' } }, { _id: 'other-team' }])
  await db.projects.insertMany([{ _id: 'class-1', orgId: 'other-team', rootId: 'class-1', roster: { classId: 'c1' } }, { _id: 'unit-1', orgId: 'other-team', rootId: 'class-1' }, { _id: 'work', orgId: 'other-team', rootId: 'work' }])
  await db.slates.insertMany([
    { _id: 's1', shareId: 'in-class', userId: 'tess', projectId: 'class-1' },
    { _id: 's2', shareId: 'in-class-folder', userId: 'tess', projectId: 'unit-1' },
    { _id: 's3', shareId: 'in-class-team', userId: 'tess', orgId: 'class-team' },
    { _id: 's4', shareId: 'students-own', userId: 'sam' },
    { _id: 's5', shareId: 'assigned', userId: 'tess', orgId: 'other-team' },
    { _id: 's6', shareId: 'plain', userId: 'tess', orgId: 'other-team', projectId: 'work' },
    { _id: 's7', shareId: 'members-own', userId: 'joy' },
    { _id: 's8', shareId: 'named', userId: 'tess', projectId: 'class-1', options: { url_name: 'biology' } },
  ].map((slate) => ({ ...slate, options: { id: slate._id, name: 'S', isPublic: true, ...slate.options } })))
  await db.slateAccess.insertMany([{ _id: 'a1', slateId: 's1', accessKey: 'invited-to-class' }, { _id: 'a2', slateId: 's6', accessKey: 'invited-to-work' }, { _id: 'a3', slateId: 's7', accessKey: 'k3' }]
    .map((grant) => ({ ...grant, type: 'public', userId: null, slateAccessPermissionId: 'EDIT' })))
  await db.classroomPosts.insertOne({ _id: 'p1', kind: 'slate', target: 'assigned' })
})

test('the rule: a student account never, a class\'s member and a guest not on a class\'s slate, everyone else as before', async () => {
  for (const userId of ['sam', 'kim']) for (const shareId of ['plain', 'in-class', null, undefined]) assert.equal(await outsideSearchRefusal({ userId, shareId }), STUDENT_LOCKS.outsideSearch, `${userId} ${shareId}`)
  const inClass = ['in-class', 'in-class-folder', 'in-class-team', 'students-own', 'assigned', 'named', 'biology', 'invited-to-class']
  for (const shareId of [...inClass, undefined]) assert.equal(await outsideSearchRefusal({ userId: 'joy', shareId }), CLASS_SLATE_WORDS, `a member on ${shareId}`)
  for (const shareId of ['members-own', 'plain', 'invited-to-work', 'not-saved-yet', null]) assert.equal(await outsideSearchRefusal({ userId: 'joy', shareId }), null, `a member on ${shareId}`)
  for (const shareId of ['plain', 'in-class', null]) assert.equal(await outsideSearchRefusal({ userId: 'tess', shareId }), null, 'a teacher searches, in a class too')
  for (const shareId of [...inClass, null, undefined]) assert.equal(await outsideSearchRefusal({ userId: 'gus', shareId }), CLASS_SLATE_WORDS, `a guest on ${shareId}`)
  for (const shareId of ['plain', 'invited-to-work', 'not-saved-yet']) assert.equal(await outsideSearchRefusal({ userId: 'gus', shareId }), null, `a guest on ${shareId}`)
  assert.equal(await outsideSearchRefusal({ userId: null, shareId: null }), CLASS_SLATE_WORDS, 'nobody searches')
  assert.equal(isStudentAnywhere({ teams: [{ role: 'student', disabled: true }] }), false, 'one who left the class')
  assert.equal(isStudentAnywhere({ teams: [{ role: 'coteacher' }] }), false)
  await db.users.updateOne({ _id: 'joy' }, { $set: { 'teams.0.disabled': true } })
  assert.equal(await outsideSearchRefusal({ userId: 'joy', shareId: 'in-class' }), null, 'one who left the class')
})

test('door 1, the page: a slate\'s first answer says whether it has the searches, and nothing of them shows before that', async () => {
  const opened = async (who, shareId) => (await meteor.call('slates.open', who, { shareId })).outsideSearch
  assert.equal(await opened(student, 'plain'), false)
  assert.equal(await opened(member, 'in-class'), false)
  assert.equal(await opened(member, 'members-own'), true)
  assert.equal(await opened(guest, 'in-class'), false)
  assert.equal(await opened(guest, 'invited-to-class'), false)
  assert.equal(await opened(guest, 'plain'), true)
  assert.equal(await opened(teacher, 'in-class'), true)
  assert.equal((await meteor.call('slates.open', teacher, { type: 'mine' })).outsideSearch, undefined)
  assert.equal(await meteor.call('classroom.outsideSearch', student, { shareId: 'plain' }), false)
  assert.equal(await meteor.call('classroom.outsideSearch', guest, { shareId: 'in-class' }), false)
  assert.equal(await meteor.call('classroom.outsideSearch', guest, { shareId: 'plain' }), true)
  assert.equal(await meteor.call('classroom.outsideSearch', teacher, { shareId: 'in-class' }), true)
  assert.equal(await meteor.call('images.searchReady', student), false)
  assert.equal(await meteor.call('images.searchReady', teacher), true)
  assert.equal(await meteor.call('images.searchReady', member, { shareId: 'in-class' }), false)
  assert.equal(await meteor.call('images.searchReady', member, { shareId: 'plain' }), true)
  const page = (file) => readFileSync(new URL(`../web/app/imports/ui/${file}`, import.meta.url), 'utf8')
  assert.match(page('components/stylebar/NoteBar.jsx'), /\{searchOffered && <form[^>]*onSubmit=\{search\}>\s*<input type="search" aria-label="Search icons"/)
  assert.match(page('components/stylebar/PicturePanel.jsx'), /\{searchOffered && <form[\s\S]{0,160}<input type="search" aria-label="Search for a picture"/)
  assert.match(page('components/stylebar/PicturePanel.jsx'), /images\.search, \{ query: q, page, shareId: slateHere\(\) \}/)
  assert.match(page('components/slate/StyleBackground.jsx'), /\{searchReady && \(/)
  assert.match(page('components/slate/StyleBackground.jsx'), /images\.searchReady, \{ shareId: slateHere\(\) \}[\s\S]*images\.search, \{ query: q, page, shareId: slateHere\(\) \}/)
  assert.match(page('components/stylebar/AskAboutNote.jsx'), /length === 1 && picturesOffered && \(/)
  assert.match(page('pages/Canvas.jsx'), /settleName\(id, getSlate\)\n\s+outsideSearchTold\(id, getSlate\)/)
  assert.match(page('components/stylebar/useOutsideSearch.js'), /return answers\.get\(key\) \?\? null/)
  assert.match(page('components/shapes/ShapeMaker.jsx'), /'shapes\.searchIcons', \{ q, limit: ICONS_PER_SEARCH, shareId: slateHere\(\) \}/)
  for (const file of ['components/CanvasToolbar.jsx', 'components/SlateMenu.jsx']) assert.match(page(file), /!studentHere\(\) && /)
  assert.match(page('pages/CourseBuilder.jsx'), /const composer = isStudentAccount\(user\)\s*\? <Typography/)
})

test('door 2, picture search (images.search): a student is refused before Google is asked', async () => {
  for (const userId of ['sam', 'kim']) await assert.rejects(meteor.call('images.search', { userId }, { query: 'volcano', shareId: 'plain' }), refused(STUDENT_LOCKS.outsideSearch))
  for (const shareId of ['in-class', undefined]) await assert.rejects(meteor.call('images.search', member, { query: 'volcano', shareId }), refused(CLASS_SLATE_WORDS))
  await assert.rejects(meteor.call('images.search', guest, { query: 'volcano' }), (error) => error.error === 'register')
  assert.deepEqual(asked.pictures, [])
  assert.equal((await quiet(() => meteor.call('images.search', teacher, { query: 'volcano' }))).items.length, 1)
  assert.equal((await quiet(() => meteor.call('images.search', member, { query: 'volcano', shareId: 'members-own' }))).items.length, 1)
  assert.equal(asked.pictures.length, 2)
})

test('door 3, icon search in the style bar (nounProject.get): refused before The Noun Project is asked', async () => {
  const input = { query: 'volcano', limit: 5, page: 1, disableIconPackSearch: true }
  await assert.rejects(meteor.call('nounProject.get', student, input), refused(STUDENT_LOCKS.outsideSearch))
  for (const who of [guest, member]) for (const shareId of ['in-class', 'invited-to-class', undefined]) await assert.rejects(meteor.call('nounProject.get', who, { ...input, shareId }), refused(CLASS_SLATE_WORDS))
  assert.deepEqual(asked.icons, [])
  await quiet(() => meteor.call('nounProject.get', guest, { ...input, shareId: 'plain' }))
  await quiet(() => meteor.call('nounProject.get', teacher, { ...input, shareId: 'in-class' }))
  await quiet(() => meteor.call('nounProject.get', member, { ...input, shareId: 'members-own' }))
  assert.equal(asked.icons.length, 3)
})

test('door 4, the chat: notes for a student, or a guest on a class\'s slate, come without a searched picture or icon', async () => {
  const chat = (userId, shareId) => quiet(async () => {
    answers.push({ provider: 'openai', toolCall: { arguments: { notes: [{ id: 'n1', parentId: 'main', description: 'Volcano', noun: 'volcano', imageSearch: 'volcano' }], suggestion: 'Done.' } } })
    await meteor.call('test.chat', { userId }, { id: 'a', aid: 'a', userId, orgId: null, shareId, provider: 'openai', prompts: [{ role: 'user', content: 'volcanoes' }], errorChecks: [], isNew: false })
    const rows = await db.aiContent.find({ role: 'node', slateShareId: shareId, userId }).toArray()
    assert.ok(rows.length >= 1, 'the note is made')
    return rows
  })
  for (const [userId, shareId] of [['kim', 'plain'], ['joy', 'in-class'], ['gus', 'in-class']]) await chat(userId, shareId)
  assert.deepEqual(asked, { pictures: [], icons: [], made: [] })
  await chat('gus', 'plain')
  await chat('joy', 'members-own')
  assert.equal(asked.pictures.length, 2)
  assert.equal(asked.icons.length, 2)
})

test('door 5, a presentation: "another picture" is refused before Google is asked', async () => {
  const deck = (userId, slateShareId = 'plain') => ({ _id: `deck-${userId}`, userId, slateShareId, version: 1, viewpoints: [], direction: { style: 'editorial', title: 'V', cover: { query: 'volcano', why: 'the topic', role: 'backdrop' }, steps: [] } })
  await db.slatePresentations.insertMany([deck('sam'), deck('tess'), deck('joy', 'in-class')])
  const next = (userId) => meteor.call('presentations.update', { userId }, { presentationId: `deck-${userId}`, picture: { slot: 0, action: 'next' } })
  await assert.rejects(next('sam'), refused(STUDENT_LOCKS.outsideSearch))
  await assert.rejects(next('joy'), refused(CLASS_SLATE_WORDS))
  assert.deepEqual(asked.pictures, [])
  await quiet(() => next('tess').catch(() => null))
  assert.ok(asked.pictures.some((url) => url.includes('customsearch')), 'the same request asks Google for a teacher')
  // the pictures found while a deck is planned: asked for only past the same rule
  const source = readFileSync(new URL('../web/app/server/methods/presentations.js', import.meta.url), 'utf8')
  const found = source.slice(source.indexOf('async function deckPictures('), source.indexOf('// A picture that arrived after its deck was saved'))
  assert.ok(found.indexOf('agentPicturesRefusal({ userId: user._id') > 0 && found.indexOf('agentPicturesRefusal(') < found.indexOf('searchPictures('))
})

test('door 6, the shape pane and an agent\'s icon search: the built-in icons only, and The Noun Project is not asked', async (t) => {
  const outside = []
  const icons = { configured: true, search: async (who, input) => { outside.push([who.userId, input.q]); return { icons: [{ iconId: '1', name: 'songbird' }], hasMore: false, cached: false } } }
  const service = createShapeService({ shapes: {}, newId: () => 'x', request: async () => ({}), run: (fn) => fn(), icons, outsideRefusal: outsideSearchRefusal, unaskedRefusal: agentIconsRefusal })
  const search = (userId, q, shareId) => service.icons.search({ userId, teamId: null }, { q, shareId })
  const builtIn = await search('sam', 'server')
  assert.ok(builtIn.icons.length > 0 && builtIn.icons.every((icon) => icon.pack), 'the packs still answer')
  assert.deepEqual(await search('sam', 'songbird'), { icons: [], hasMore: false, cached: false, builtInOnly: STUDENT_LOCKS.outsideSearch })
  assert.equal((await search('gus', 'songbird', 'in-class')).builtInOnly, CLASS_SLATE_WORDS)
  assert.deepEqual(outside, [])
  await search('gus', 'songbird', 'plain')
  await search('tess', 'songbird', 'in-class')
  assert.deepEqual(outside, [['gus', 'songbird'], ['tess', 'songbird']])

  const world = makeExecWorld()
  t.after(() => world.close())
  world.deps.shapes = service
  world.deps.loadUser = async () => ({ _id: 'sam', orgId: null })
  const reader = await world.principalFor(['slates:read'])
  await assert.rejects(world.registry.run(reader, 'shapes.searchIcons', { q: 'songbird' }), (error) => error.status === 403 && error.code === 'classroom_blocked')
  assert.equal(outside.length, 2)
  // a person who joined a class with an account of their own may hold a token, and its search is on no slate
  world.deps.loadUser = async () => ({ _id: 'joy', orgId: null })
  await world.registry.run(reader, 'shapes.searchIcons', { q: 'songbird' })
  assert.deepEqual(outside[2], ['joy', 'songbird'])
  assert.equal((await search('joy', 'songbird', 'in-class')).builtInOnly, CLASS_SLATE_WORDS)
  const meteorSide = readFileSync(new URL('../web/app/server/shapes/meteor.js', import.meta.url), 'utf8')
  assert.match(meteorSide, /createShapeService\(\{\s*outsideRefusal: outsideSearchRefusal,\s*unaskedRefusal: agentIconsRefusal,/)

  // an agent may say which slate its icons are for, and then that slate's rule holds, for a teacher too
  const asks = (who, input = {}) => { world.deps.loadUser = async () => ({ _id: who, orgId: null }); return world.registry.run(reader, 'shapes.searchIcons', { q: 'songbird', ...input }) }
  const no = (words) => (error) => error.status === 403 && error.code === 'classroom_blocked' && error.message === words
  await db.slates.insertOne({ _id: 'copied', shareId: 'copied', userId: 'tess', classCopy: true, options: {} })
  outside.length = 0
  for (const shareId of ['in-class', 'students-own', 'copied']) await assert.rejects(asks('tess', { shareId }), no(CLASS_SLATE_WORDS), shareId)
  await assert.rejects(asks('tess', { shareId: 'nowhere' }), no(UNASKED_ICONS_NO_SLATE_WORDS))
  // an account a school made, naming no slate; one that signed in from a school's course too
  await db.users.insertMany([{ _id: 'made', createdByRoster: true }, { _id: 'lms', services: { lti: { ids: ['x'] } } }])
  for (const who of ['made', 'lms']) await assert.rejects(asks(who), no(SCHOOL_ACCOUNT_ICONS_WORDS), who)
  assert.deepEqual(outside, [])
  await asks('tess', { shareId: 'plain' }); await asks('made', { shareId: 'plain' }); await asks('tess')
  assert.deepEqual(outside.map(([who]) => who), ['tess', 'made', 'tess'])
  // the listed tool is what it was; exec and the API have the field
  const action = world.registry.get('shapes.searchIcons')
  assert.deepEqual([action.heldInputs, 'shareId' in action.input.properties], [['shareId'], true])
})

test('door 7, a course\'s web search: a student cannot start a course, nor go on with one', async () => {
  let isStudent = true
  const w = courseWorld({ builderDeps: { caller: async (p) => ({ userId: p.userId, guest: false, student: isStudent }) } })
  const me = { kind: 'person', userId: 'sam' }
  const no = (error) => error.status === 403 && error.code === 'classroom_blocked' && error.message === STUDENT_LOCKS.buildCourses
  let searches = 0
  const search = w.ai.search
  w.ai.search = (...args) => { searches += 1; return search(...args) }
  await assert.rejects(w.builder.start(me, { topic: 'The race to the Moon' }), no)
  await assert.rejects(w.builder.start(me, { topic: 'The race to the Moon', resources: ['r1'], attest: true }), no)
  isStudent = false
  const { draftId } = await w.builder.start(me, { topic: 'The race to the Moon' })
  isStudent = true
  await assert.rejects(w.builder.answer(me, { draftId, skip: true }), no)
  await assert.rejects(w.builder.talk(me, { draftId, message: 'go now' }), no)
  assert.equal(searches, 0)
  isStudent = false
  await w.builder.answer(me, { draftId, skip: true })
  assert.ok(searches > 0, 'the same course searches for anyone else')
  const meteorSide = readFileSync(new URL('../web/app/server/learn/public-builder-meteor.js', import.meta.url), 'utf8')
  assert.match(meteorSide, /student: isStudentAccount\(user\)/)
})

test('door 8, the picture maker (a note\'s Make a picture, a presentation\'s): refused before the words are sent, whoever\'s key would pay', async () => {
  const make = (who, slateShareId) => quiet(() => meteor.call(CONSTANTS.methods.stabilityai.generate, who, { prompts: ['a volcano'], ...(slateShareId !== undefined && { slateShareId }) }))
  await assert.rejects(make(student, 'plain'), refused(STUDENT_LOCKS.makePictures))
  for (const shareId of ['in-class', 'invited-to-class', undefined]) await assert.rejects(make(member, shareId), refused(CLASS_SLATE_MAKING_WORDS))
  await assert.rejects(make(guest, 'plain'), (error) => error.error === 'guest')
  assert.deepEqual(asked.made, [])
  await make(teacher, 'in-class')
  await make(member, 'members-own')
  assert.equal(asked.made.length, 2)
  const deck = readFileSync(new URL('../web/app/server/methods/presentations.js', import.meta.url), 'utf8')
  assert.match(deck, /generateImagesFor\(user, \{[^}]*, slateShareId \}\)/)
})

test('door 9, an infographic\'s hero picture: refused before a connection is looked up or anything is metered, and the use goes back', async (t) => {
  // the school lets kim make infographics: the infographic stays, its made picture does not
  await db.users.updateOne({ _id: 'kim' }, { $set: { 'classroom.agents': ['infographic', 'generation'] } })
  await db.slates.insertOne({ _id: 'edited', shareId: 'edited', userId: 'tess', options: {} }); await save('edited', 1, 'sam')
  let begun = 0
  installMeter({ enabled: () => true, begin: async () => { begun += 1; return { hold: {} } }, record: async () => ({ costMicros: 0 }), finish: async () => {} })
  t.after(() => installMeter(null))
  const uses = { taken: 0, given: 0 }
  const service = {
    ...createInfographicsService({ storePicture: async () => ({ url: '/p.png', key: 'k' }) }), newId: () => 'n',
    heroUses: { take: async () => { uses.taken += 1; return 1 }, give: async () => { uses.given += 1 } },
  }
  const record = { content: { title: 'Bees', sections: [], facts: [] }, styleId: 'x', layout: 'x', frame: { preset: 'portrait', noteId: 'f', x: 0, y: 0, width: 800, height: 1200 } }
  const hero = (userId, shareId) => quiet(() => makeHero({ principal: { userId }, deps: service, config: { ...service.config(), heroOn: true } }, { slate: { shareId, nodes: [] }, record }))
  routes = 0
  for (const [userId, shareId, words] of [
    ['kim', 'plain', STUDENT_LOCKS.makePictures], ['sam', 'in-class', STUDENT_LOCKS.makePictures],
    ['joy', 'in-class', CLASS_SLATE_MAKING_WORDS], ['gus', 'in-class', CLASS_SLATE_MAKING_WORDS],
    // a teacher too: the picture is made from what stands on the slate, and that may be a student's
    ['tess', 'in-class', CLASS_SLATE_MAKING_WORDS], ['tess', 'edited', CLASS_SLATE_MAKING_WORDS], ['tess', undefined, UNASKED_MAKING_UNSURE_WORDS],
  ]) assert.deepEqual(await hero(userId, shareId), { refused: 'policy', status: 403, message: words }, `${userId} on ${shareId}`)
  assert.deepEqual([asked.made.length, routes, begun, uses], [0, 0, 0, { taken: 7, given: 7 }])
  // it is made only when somebody asks for it: no other code does, so an infographic is whole without one
  const server = new URL('../web/app/server/', import.meta.url)
  const callers = readdirSync(server, { recursive: true }).filter((name) => /\.m?js$/.test(name) && !/(^|\/)(node_modules|generated)\//.test(name) && /(?<!function )\bmakeHero\(/.test(readFileSync(new URL(name, server), 'utf8')))
  assert.deepEqual(callers, ['actions/infographics/hero.mjs'], 'a hero picture made by itself: never on a class slate, and never without being asked')
  for (const [userId, shareId] of [['tess', 'plain'], ['joy', 'members-own'], ['gus', 'plain']]) {
    const made = await hero(userId, shareId)
    assert.equal(made.refused, undefined, `${userId} on ${shareId}: ${made.message}`)
  }
  assert.deepEqual([asked.made.length, begun, uses], [3, 3, { taken: 10, given: 7 }])
})

test('with the design studio on, no student has a searched picture on any slate; their icons, and everyone else, are as before', async (t) => {
  process.env.SLATEBOX_DESIGN = '1'
  t.after(() => { delete process.env.SLATEBOX_DESIGN })
  const { settings } = meteor.Meteor
  t.after(() => { meteor.Meteor.settings = settings })
  for (const studentsAndAgents of [false, true]) {
    meteor.Meteor.settings = { ...settings, pictureSearch: { studentsAndAgents } }
    for (const [userId, words] of [['sam', STUDENT_LOCKS.outsideSearch], ['kim', STUDENT_LOCKS.outsideSearch], ['joy', STUDENT_PICTURE_WORDS]]) for (const shareId of ['plain', 'members-own', 'in-class', null]) {
      assert.equal(await meteor.call('images.searchReady', { userId }, { shareId }), false)
      await assert.rejects(meteor.call('images.search', { userId }, { query: 'volcano', shareId }), refused(words))
      await assert.rejects(meteor.call('images.use', { userId }, { id: 'met:1', shareId }), refused(words))
    }
  }
  // a note the agent makes for one, and "another picture" in their presentation
  const notes = (userId) => quiet(async () => {
    answers.push({ provider: 'openai', toolCall: { arguments: { notes: [{ id: 'n1', parentId: 'main', description: 'Volcano', noun: 'volcano', imageSearch: 'volcano' }], suggestion: 'Done.' } } })
    await meteor.call('test.chat', { userId }, { id: 'a', aid: 'a', userId, orgId: null, shareId: 'members-own', provider: 'openai', prompts: [{ role: 'user', content: 'volcanoes' }], errorChecks: [], isNew: false })
  })
  await notes('joy')
  await db.slatePresentations.insertOne({ _id: 'deck-joy', userId: 'joy', slateShareId: 'members-own', version: 1, viewpoints: [], direction: { style: 'editorial', title: 'V', cover: { query: 'volcano', why: 'the topic', role: 'backdrop' }, steps: [] } })
  await assert.rejects(meteor.call('presentations.update', member, { presentationId: 'deck-joy', picture: { slot: 0, action: 'next' } }), refused(STUDENT_PICTURE_WORDS))
  assert.deepEqual([asked.pictures.length, asked.icons.length], [0, 1], 'the icon is not a picture search')
  assert.equal(await meteor.call('images.searchReady', teacher, { shareId: 'in-class' }), true)
  assert.equal(await meteor.call('classroom.outsideSearch', member, { shareId: 'members-own' }), true)
  await db.users.updateOne({ _id: 'joy' }, { $set: { 'teams.0.disabled': true } })
  assert.equal(await meteor.call('images.searchReady', member, { shareId: 'members-own' }), true, 'one who left the class')
})

// ---- pictures and icons nobody typed a search for: none on a class slate, whoever asks (outside-search.mjs unasked) ----------

const save = (slateId, revision, userId, kind = 'person') => db.slateEvents.insertOne({ _id: `${slateId}:${revision}`, slateId, revision, actor: { kind, userId } })
const IN_CLASS = ['in-class', 'in-class-folder', 'in-class-team', 'students-own', 'assigned', 'named', 'biology', 'invited-to-class']

test('a search nobody typed: none on a class\'s slate, none where a student ever edited, none where it cannot be told', async (t) => {
  const why = (shareId, userId = 'tess') => agentPicturesRefusal({ userId, shareId })
  for (const shareId of IN_CLASS) { assert.equal(await why(shareId), UNASKED_CLASS_WORDS, shareId); assert.equal(await agentIconsRefusal({ userId: 'tess', shareId }), CLASS_SLATE_WORDS, shareId) }
  assert.equal(await why('not-saved-yet'), null, 'in the app: nobody but whoever asks has written on it')
  assert.equal(await agentPicturesRefusal({ userId: 'tess', shareId: 'not-saved-yet', outside: true }), UNASKED_NO_SLATE_WORDS, 'an agent outside may name anything')
  for (const shareId of [null, undefined, '', { $ne: null }]) assert.equal(await why(shareId), UNASKED_NO_SLATE_WORDS, String(shareId))
  await save('s6', 1, 'tess'); await save('s6', 2, null, 'guest')
  assert.equal(await why('plain'), null, 'a slate only its teacher and a visitor edited, in no class')
  assert.equal(await why('plain', 'sam'), STUDENT_LOCKS.outsideSearch, 'the rule for every search comes first')
  // one save by a student is enough: an account of a class, a member with their own, one who has left, and one whose account is gone
  for (const [who, change] of [['sam', {}], ['joy', {}], ['joy', { 'teams.0.disabled': true }]]) {
    await db.users.updateOne({ _id: who }, { $set: { _id: who, ...change } })
    await save('s6', 3, who); assert.equal(await why('plain'), UNASKED_CLASS_WORDS, `edited by ${who}`); assert.equal(await why('invited-to-work'), UNASKED_CLASS_WORDS)
    await db.slateEvents.deleteOne({ _id: 's6:3' }); assert.equal(await why('plain'), null)
  }
  for (const mark of ['studentTouched', 'classCopy']) {
    await db.slates.updateOne({ _id: 's6' }, { $set: { [mark]: true } }); assert.equal(await why('plain'), UNASKED_CLASS_WORDS, mark)
    await db.slates.updateOne({ _id: 's6' }, { $unset: { [mark]: '' } })
  }
  // the log is read once for a slate's revision, and again after the next save
  const { distinct } = db.slateEvents
  let reads = 0
  db.slateEvents.distinct = (...args) => { reads += 1; return distinct(...args) }
  try {
    await db.slates.updateOne({ _id: 's6' }, { $set: { revision: 2 } })
    for (let i = 0; i < 5; i += 1) assert.equal(await why('plain'), null)
    assert.equal(reads, 1)
    // a save's row in the log comes just after the slate: until then nothing is remembered
    await db.slates.updateOne({ _id: 's6' }, { $set: { revision: 3 } })
    for (let i = 0; i < 2; i += 1) assert.equal(await why('plain'), null)
    assert.equal(reads, 3)
    await save('s6', 3, 'sam')
    assert.equal(await why('plain'), UNASKED_CLASS_WORDS); assert.equal(reads, 4)
    // a row of an earlier save that came after a later one's is seen a minute later at the latest
    await db.slateEvents.deleteMany({ 'actor.userId': 'sam' }); await save('s6', 5, 'tess'); await db.slates.updateOne({ _id: 's6' }, { $set: { revision: 5 } })
    assert.equal(await why('plain'), null)
    await save('s6', 4, 'sam'); assert.equal(await why('plain'), null)
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 60_001 })
    assert.equal(await why('plain'), UNASKED_CLASS_WORDS)
    t.mock.timers.reset()
    // the log does not answer: none
    db.slateEvents.distinct = async () => { throw new Error('not now') }
    await db.slates.updateOne({ _id: 's6' }, { $set: { revision: 6 } })
    assert.equal(await quiet(() => why('plain')), UNASKED_UNSURE_WORDS)
    assert.deepEqual(await quiet(() => classCopyMark({ slateId: 's6' })), { classCopy: true }, 'and a copy is marked')
  } finally { db.slateEvents.distinct = distinct }
  assert.equal(await outsideSearchRefusal({ userId: 'tess', shareId: 'in-class' }), null, 'a search a teacher types stays')
})

// Both switches for the open collections do not matter here: the rule holds always, Google's search included. A class slate's notes
// may hold a student's words, and what the agent searches for is made from them, whichever service it would ask.
test('the agent draws a teacher\'s class slate with built-in shapes, and asks no one for a picture or an icon; what the teacher types stays', async () => {
  const chat = (shareId, userId = 'tess') => quiet(async () => {
    answers.push({ provider: 'openai', toolCall: { arguments: { notes: [{ id: 'n1', parentId: 'main', description: 'Volcano', noun: 'volcano', backgroundNoun: 'lava', imageSearch: 'volcano' }], suggestion: 'Done.' } } })
    await meteor.call('test.chat', { userId }, { id: 'a', aid: 'a', userId, orgId: null, shareId, provider: 'openai', prompts: [{ role: 'user', content: 'volcanoes' }], errorChecks: [], isNew: false })
    return db.aiContent.find({ role: 'node', slateShareId: shareId, userId }).toArray()
  })
  const direction = { style: 'editorial', title: 'V', cover: { query: 'volcano', why: 'the topic', role: 'backdrop' }, steps: [] }
  await save('s6', 1, 'sam') // (a plain slate a student edited once)
  await db.slates.insertOne({ _id: 'copied', shareId: 'copied', userId: 'tess', classCopy: true, options: {} })
  const none = (label) => assert.deepEqual(asked, { pictures: [], icons: [], made: [] }, label)
  for (const shareId of ['in-class', 'assigned', 'plain', 'copied']) {
    const rows = await chat(shareId)
    assert.ok(rows.length >= 1, `${shareId}: the note is made`)
    assert.ok(rows.every((row) => row.defaultShaped === true && !row.nouns?.length && !row.backgroundNoun), `${shareId}: in its ordinary shape`)
    assert.equal(await images.picturesOpen({ userId: 'tess', shareId }), false, shareId)
    await db.slatePresentations.insertOne({ _id: `d-${shareId}`, userId: 'tess', slateShareId: shareId, version: 1, viewpoints: [], direction })
    await assert.rejects(meteor.call('presentations.update', teacher, { presentationId: `d-${shareId}`, picture: { slot: 0, action: 'next' } }), refused(UNASKED_CLASS_WORDS))
    none(shareId)
  }
  // a presentation whose slate is gone, or in the trash: nobody can tell any more whose words are on it
  await db.slatePresentations.insertOne({ _id: 'd-gone', userId: 'tess', slateShareId: 'gone', version: 1, viewpoints: [], direction })
  await assert.rejects(meteor.call('presentations.update', teacher, { presentationId: 'd-gone', picture: { slot: 0, action: 'next' } }), refused(DECK_SLATE_GONE_WORDS))
  none('its slate is gone')
  // the boxes a teacher types in
  assert.equal((await quiet(() => meteor.call('images.search', teacher, { query: 'volcano', shareId: 'in-class' }))).items.length, 1)
  await quiet(() => meteor.call('nounProject.get', teacher, { query: 'volcano', limit: 5, page: 1, disableIconPackSearch: true, shareId: 'in-class' }))
  assert.deepEqual([asked.pictures.length, asked.icons.length], [1, 1])
  // no student on it: as before
  await db.slateEvents.deleteMany({}); asked.pictures.length = asked.icons.length = 0
  await chat('plain')
  assert.deepEqual([asked.pictures.length, asked.icons.length], [1, 2])
})

test('asked for pictures there, the agent is told what to say; elsewhere it is offered them', async () => {
  const functions = [{ name: 'respond', parameters: { type: 'object', properties: { notes: { type: 'array', items: { type: 'object', properties: { id: {}, imageSearch: { type: 'string' } }, required: ['id', 'imageSearch'] } } } } }]
  const sent = (userId, shareId) => quiet(async () => {
    requests.length = 0
    answers.push({ provider: 'openai', toolCall: { arguments: { notes: [{ id: 'n1', parentId: 'main', description: 'Volcano' }], suggestion: 'Done.' } } })
    await meteor.call('test.chat', { userId }, { id: 'a', aid: 'a', userId, orgId: null, shareId, provider: 'openai', prompts: [{ role: 'user', content: 'volcanoes with photos' }], functions, errorChecks: [], isNew: false })
    return JSON.stringify([requests[0].functions, requests[0].prompts])
  })
  const inClass = await sent('tess', 'in-class')
  assert.ok(inClass.includes(UNASKED_CLASS_WORDS)); assert.equal(inClass.includes('"imageSearch":'), false)
  assert.ok((await sent('tess', 'plain')).includes('"imageSearch":'))
  const student = await sent('sam', 'plain')
  assert.equal(student.includes('"imageSearch":') || student.includes('search for one yourself'), false, 'a student cannot search either')
})

test('an agent outside, where agents have pictures: none for a class slate or for one that is not there', async (t) => {
  const { settings } = meteor.Meteor
  t.after(() => { meteor.Meteor.settings = settings; delete process.env.SLATEBOX_DESIGN })
  process.env.SLATEBOX_DESIGN = '1'
  meteor.Meteor.settings = { ...settings, pictureSearch: { studentsAndAgents: true } }
  const find = (shareId) => images.searchPicturesFor({ _id: 'tess' }, { query: 'volcano', shareId }, { careful: true })
  const take = (shareId) => images.usePicture({ user: { _id: 'tess' }, id: 'aic:1', shareId, careful: true })
  for (const ask of [find, take]) {
    await assert.rejects(ask('in-class'), refused(UNASKED_CLASS_WORDS))
    for (const shareId of [null, 'nowhere']) await assert.rejects(ask(shareId), refused(UNASKED_NO_SLATE_WORDS))
  }
  assert.deepEqual(asked, { pictures: [], icons: [], made: [] })
})

test('every search of ours asks a rule, and one nobody typed asks the stricter one: a new one fails here until it does', () => {
  const root = new URL('../web/app/server/', import.meta.url), read = (file) => readFileSync(new URL(file, root), 'utf8').replace(/^\s*(?:\/\/|\*).*$/gm, '')
  const files = readdirSync(root, { recursive: true }).filter((name) => /\.m?js$/.test(name) && !/(^|\/)(node_modules|generated)\//.test(name))
  const count = (words) => Object.fromEntries(files.map((file) => [file, [...read(file).matchAll(words)].length]).filter(([, n]) => n))
  const ADVICE = 'a new way to a found picture or icon: ask classroom/outside-search-meteor.js first (agentPicturesRefusal or agentIconsRefusal when nobody typed the search), add its door above, then count it here'
  assert.deepEqual(count(/nounProject\.get\b|getNounPaths\(\n?/g), { 'methods/ai/getNounPaths.js': 2, 'methods/ai/processConversation.js': 3, 'methods/ai/processScratch.js': 1, 'methods/nounProject.js': 2 }, ADVICE)
  assert.deepEqual(count(/(?<!function )\b(?:searchPictures|searchGoogleImages|pictureForNote)\(/g), { 'methods/ai/processConversation.js': 1, 'methods/images.js': 6, 'methods/presentations.js': 2 }, ADVICE)
})

test('every place that has a picture made asks the rule first: a new one fails here until it does', () => {
  const root = new URL('../', import.meta.url)
  const files = ['web/app/server/', 'enterprise/'].flatMap((dir) => readdirSync(new URL(dir, root), { recursive: true })
    .filter((name) => /\.(m?js|cjs)$/.test(name) && !/(^|\/)(node_modules|generated)\//.test(name)).map((name) => dir + name))
  // what makes a picture, or is asked on the way to one: a call to it, or the built-in service's address
  const MAKERS = /(?<!function )\b(?:generateImages|stabilityPicture|imagePolicyRefusal)\(|stabilityai\.endpoint|auxCredential\('stability'\)/g
  const found = {}
  for (const file of files) {
    const count = [...readFileSync(new URL(file, root), 'utf8').matchAll(MAKERS)].length
    if (count) found[file] = count
  }
  const ADVICE = 'a new way to a made picture: ask classroom/outside-search-meteor.js first (making: true, with the slate), add its door above, then list it here'
  assert.deepEqual(found, { 'web/app/server/infographics/meteor.js': 5, 'web/app/server/methods/stabilityai.js': 4 }, ADVICE)
  const source = (file) => readFileSync(new URL(file, root), 'utf8')
  const from = (text, start) => { assert.ok(text.includes(start), start); return text.slice(text.indexOf(start)) }
  const before = (text, rule, ...later) => { for (const word of later) assert.ok(text.indexOf(rule) > 0 && text.indexOf(rule) < text.indexOf(word), `${rule} comes before ${word}`) }
  before(from(source('web/app/server/methods/stabilityai.js'), 'async function imagesFromChoice('), 'await refuseOutsideSearch({', 'resolveRequestConnection(', 'imagePolicyRefusal(', 'imagesFromConnection(')
  before(from(source('web/app/server/methods/stabilityai.js'), 'export async function generateImagesFor('), 'imagesFromChoice(', "auxCredential('stability')", 'stabilityai.endpoint')
  before(from(source('web/app/server/infographics/meteor.js'), 'async function makePictureWith('), 'await agentMakingRefusal({', 'resolveRequestConnection(', "auxCredential('stability')", 'imagePolicyRefusal(', 'runAIAction(', 'generateImages(', 'stabilityPicture(')
})
