// The searches that ask another company (pictures, icons from The Noun Project, a course's web search) and the picture maker
// never carry a student account's words, nor those of a class's member or a guest on a class's slate: one test for each door, each run as the server runs it with
// the outside service counted, so a refusal that comes after the request would show. Built-in icons stay for everyone.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import CONSTANTS from '../web/app/imports/api/common/constants.js'
import { STUDENT_LOCKS, isStudentAnywhere } from '../web/app/imports/api/common/classroom.mjs'
import { CLASS_SLATE_MAKING_WORDS, CLASS_SLATE_WORDS, SCHOOL_ACCOUNT_ICONS_WORDS, STUDENT_PICTURE_WORDS, DECK_SLATE_GONE_WORDS, TEAM_OFF_WORDS, TEAM_SLATE_OFF_WORDS, UNASKED_CLASS_WORDS, UNASKED_ICONS_NO_SLATE_WORDS, UNASKED_MAKING_UNSURE_WORDS, UNASKED_NO_SLATE_WORDS, UNASKED_UNSURE_WORDS } from '../web/app/server/classroom/outside-search.mjs'
import { createShapeService } from '../web/app/server/shapes/shape-service.mjs'
import { world as courseWorld } from './public-builder-fixture.mjs'
import { makeExecWorld } from './exec-test-world.mjs'
import { createPictureSearchSwitch } from '../web/app/server/teams/picture-search.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'

const asked = { pictures: [], icons: [], made: [] }
const PICTURE = { link: 'https://example.org/a.jpg', title: 'A', displayLink: 'example.org', image: { width: 200, height: 100, thumbnailLink: 'https://example.org/t.jpg', contextLink: 'https://example.org' } }
meteor.mock('node-fetch', { default: async (url) => { if (String(url).includes('stability')) { asked.made.push(String(url)); return { ok: true, json: async () => ({ artifacts: [{ base64: 'iVBORw0KGgo=' }] }) } } asked.pictures.push(String(url)); return { ok: true, json: async () => ({ items: [PICTURE], queries: {} }) } } })
meteor.mock('oauth', { default: { OAuth: class { get(url, a, b, done) { asked.icons.push(String(url)); done(null, JSON.stringify({ icons: [] })) } } } })
meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/common/s3Utils', { putS3Object: async () => {}, deleteS3Object() {}, listS3Keys() {}, readS3Object() {}, s3ObjectExists() {}, createCloudFrontInvalidation() {} })
// the open collections, which take a registered person's own words in the app and nobody else's here
const museums = []
let copies = 60
const MUSEUM = { id: 'aic:1', title: 'Volcano', source: 'Art Institute of Chicago', page: 'https://www.artic.edu/artworks/1', image: 'https://www.artic.edu/1.jpg', width: 900, height: 600, license: { name: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' } }
meteor.mock('server/pictures/meteor', {
  openPictures: { search: async (words) => { museums.push(words); return { records: [MUSEUM], more: false } }, articles: async (queries) => new Map(queries.map((query) => [query, null])) },
  keepPicture: async ({ id }) => ({ url: 'https://files.example/kept.jpg', stored: 'https://files.example/kept.jpg', width: 900, height: 600, credit: { id } }), dropPicture: async () => {}, copiesLeft: async () => copies,
})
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
const { deckPictures } = await import('../web/app/server/methods/presentations.js')
await import('../web/app/server/methods/stabilityai.js')
await import('../web/app/server/methods/slates.js')
const { agentIconsRefusal, agentPicturesRefusal, classCopyMark, outsideSearchRefusal } = await import('../web/app/server/classroom/outside-search-meteor.js')
const { createInfographicsService } = await import('../web/app/server/infographics/meteor.js')
const { makeHero } = await import('../web/app/server/infographics/pipeline.mjs')
const { installMeter } = await import('../web/app/server/metering/context.mjs')
const { default: processConversation } = await import('../web/app/server/methods/ai/processConversation.js')
meteor.Meteor.methods({ 'test.chat': (opts) => processConversation(opts) })
const { db } = meteor

const withOpenverse = async (fn) => { meteor.Meteor.settings.pictureSearch = { museums: true, openverse: { clientId: 'test', clientSecret: 'test' } }; try { return await fn() } finally { delete meteor.Meteor.settings.pictureSearch } }
const student = { userId: 'sam' }
const teacher = { userId: 'tess' }
const member = { userId: 'joy' }
const guest = { userId: 'gus' }
const quiet = async (fn) => { const { log, error, warn } = console; console.log = console.error = console.warn = () => {}; try { return await fn() } finally { Object.assign(console, { log, error, warn }) } }
const refused = (words) => (error) => error.error === 'classroom_blocked' && error.reason === words

beforeEach(async () => {
  meteor.resetDb()
  asked.pictures.length = asked.icons.length = asked.made.length = answers.length = museums.length = 0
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
  for (const [who, shareId, may] of [[student, 'plain', false], [member, 'in-class', false], [member, 'members-own', true], [teacher, 'in-class', true]]) {
    assert.equal((await meteor.call('slates.open', who, { shareId })).makePictures, may)
    assert.equal(await meteor.call('classroom.outsideSearch', who, { shareId, making: true }), may)
  }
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
  assert.match(page('components/stylebar/PicturePanel.jsx'), /images\.search, \{ query: q, page, shareId: slateHere\(\)[ ,]/)
  assert.match(page('components/slate/StyleBackground.jsx'), /\{searchReady && \(/)
  assert.match(page('components/slate/StyleBackground.jsx'), /images\.searchReady, \{ shareId: slateHere\(\) \}[\s\S]*images\.search, \{ query: q, page, shareId: slateHere\(\)[ ,]/)
  assert.match(page('components/stylebar/AskAboutNote.jsx'), /useOutsideSearch\('make'\)[\s\S]*length === 1 && picturesOffered && \(/)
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

test('the chat answers "find a picture" with a card of free pictures only where this server has them on, and never for a student', async () => {
  const free = async (who, shareId = 'plain') => (await meteor.call('slates.open', who, { shareId })).freePictures
  assert.deepEqual([await free(teacher), await free(student)], [false, false], 'nothing turned on: the agent answers, as before')
  await withOpenverse(async () => assert.deepEqual([await free(teacher), await free(student), await free(member, 'in-class'), await free(member, 'members-own'), await free(guest), await free(guest, 'in-class')], [true, false, false, false, true, false], 'the card stands where its search answers; a guest is asked to register by it'))
})

test('door 5, a presentation: "another picture" is refused before Google is asked', async () => {
  const deck = (userId, slateShareId = 'plain') => ({ _id: `deck-${userId}`, userId, slateShareId, version: 1, viewpoints: [], direction: { style: 'editorial', title: 'V', cover: { query: 'volcano', why: 'the topic', role: 'backdrop' }, steps: [] } })
  await db.slatePresentations.insertMany([deck('sam'), deck('tess'), deck('joy', 'in-class')])
  const next = (userId) => meteor.call('presentations.update', { userId }, { presentationId: `deck-${userId}`, picture: { slot: 0, action: 'next' } })
  await assert.rejects(next('sam'), refused(STUDENT_LOCKS.outsideSearch))
  await assert.rejects(next('joy'), refused(CLASS_SLATE_WORDS))
  assert.deepEqual(asked.pictures, [])
  assert.equal(museums.length, 0)
  // with an Openverse application this server asks the free collections alone, whoever it is
  await withOpenverse(() => next('tess'))
  assert.deepEqual([museums.map((words) => [words.query, words.careful, words.strict]), asked.pictures.length], [[['volcano', true, true]], 0], 'a teacher\'s is answered from the open collections, not by Google')
  // free, and still so many a day: past them nobody is asked
  copies = 0; await assert.rejects(withOpenverse(() => next('tess')), { error: 'picture-limit' }); copies = 60; assert.equal(museums.length, 1)
  // the pictures found while a deck is planned: asked for only past the same rule
  const source = readFileSync(new URL('../web/app/server/methods/presentations.js', import.meta.url), 'utf8')
  const found = source.slice(source.indexOf('async function deckPictures('), source.indexOf('// A picture that arrived after its deck was saved'))
  assert.ok(found.indexOf('agentPicturesRefusal({ userId: user._id') > 0 && found.indexOf('agentPicturesRefusal(') < found.indexOf('searchPictures('))
})

test('a presentation\'s pictures: free from the open collections where a registered person makes it in the app; for an agent, a guest or a student as before', async () => {
  const direction = { style: 'editorial', title: 'V', cover: { query: 'volcano', why: 'the topic', role: 'backdrop' }, steps: [] }
  const plan = (userId, inApp, slateShareId = 'plain') => quiet(async () => deckPictures(direction, { user: await db.users.findOne({ _id: userId }), slateShareId, timeLimitMs: 4000, inApp, asked: true }))
  const made = await withOpenverse(() => plan('tess', true))
  assert.deepEqual([made.found, made.direction.cover.url, museums.length, asked.pictures.length, asked.made.length], [1, 'https://files.example/kept.jpg', 1, 0, 0])
  assert.match(made.direction.cover.credit, /Art Institute of Chicago/)
  await plan('tess', false)
  assert.deepEqual([museums.length, asked.pictures.length > 0], [1, true], 'an agent\'s: as it was')
  asked.pictures.length = 0; await withOpenverse(() => plan('tess', false))
  assert.equal(museums.length, 1, 'an agent\'s is never a person\'s own, also where those have the open collections')
  asked.pictures.length = 0
  for (const [who, slate] of [['sam', 'plain'], ['joy', 'in-class']]) assert.equal((await plan(who, true, slate)).found, 0)
  assert.deepEqual([museums.length, asked.pictures.length], [1, 0])
  // without one, Google's first for who has them today
  await plan('tess', true)
  assert.deepEqual([museums.length, asked.pictures.length > 0], [1, true])
  // a server whose files have no https address could keep none in a presentation: nobody is asked, and nothing is made or counted
  asked.pictures.length = 0; const { aws } = meteor.Meteor.settings; meteor.Meteor.settings.aws = { ...aws, cloudUrl: 'http://files.example' }
  try {
    for (const plain of [await withOpenverse(() => plan('tess', true)), await plan('tess', true), await plan('tess', false)]) assert.deepEqual([plain.found, plain.direction.cover.url], [0, undefined])
    assert.deepEqual([museums.length, asked.pictures.length, asked.made.length], [1, 0, 0])
  } finally { meteor.Meteor.settings.aws = aws }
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
    await assert.rejects(quiet(() => classCopyMark({ slateId: 's6' })), { status: 503, code: 'try_again' }, 'and nothing is copied: no mark that stays for good')
    assert.equal((await db.slates.findOne({ _id: 's6' })).classCopy, undefined)
  } finally { db.slateEvents.distinct = distinct }
  assert.equal(await outsideSearchRefusal({ userId: 'tess', shareId: 'in-class' }), null, 'a search a teacher types stays')
})

test('a slate made from something else before the log said whether that was a class\'s: no picture nobody typed, its icons stay', async () => {
  const actor = { kind: 'person', userId: 'tess' }
  const core = createSlateSaveCore({ slates: db.slates, events: db.slateEvents })
  const why = (shareId) => agentPicturesRefusal({ userId: 'tess', shareId })
  let n = 0
  // rows: [revision, source, what the row says more]
  const made = async (rows, more = {}) => {
    const id = `old${(n += 1)}`
    await db.slates.insertOne({ _id: id, shareId: id, userId: 'tess', orgId: 'other-team', revision: 9, options: { id, name: 'S' }, ...more })
    for (const [revision, source, says] of rows) await db.slateEvents.insertOne({ _id: `${id}:${revision}`, slateId: id, revision, source, actor, ...says })
    return id
  }
  for (const source of ['copy', 'library', 'infographic', 'learn-build', 'learn-publish', 'import']) {
    const old = await made([[1, source]])
    assert.equal(await why(old), UNASKED_CLASS_WORDS, source)
    assert.equal(await agentIconsRefusal({ userId: 'tess', shareId: old }), null, 'icons stay'); assert.equal(await outsideSearchRefusal({ userId: 'tess', shareId: old }), null, 'a search somebody types stays')
    // and a copy of it is no more known than it is, never taken for a class slate's
    assert.deepEqual(await classCopyMark({ slateId: old }), { classCopy: 'unsure' })
    // the same maker today: its row says it was asked
    await core.create({ row: { _id: `new-${source}`, shareId: `new-${source}`, userId: 'tess', nodes: [], options: { name: 'S' } }, actor, source })
    assert.equal(await why(`new-${source}`), null, `${source}, now`); assert.deepEqual(await classCopyMark({ slateId: `new-${source}` }), {})
  }
  const later = await made([[1, 'create'], [2, 'library']])
  assert.equal(await why(later), UNASKED_CLASS_WORDS, 'a component added later')
  for (const rows of [[], [[1, 'create'], [2, 'autosave']], [[1, 'mermaid'], [2, 'operations']]]) assert.equal(await why(await made(rows)), null, `their own: ${JSON.stringify(rows)}`)
  // a copy whose first row is gone, and one of something of Slatebox's own
  await db.libraryItems.insertMany([{ _id: 'own', origin: 'builtin' }, { _id: 'theirs', origin: 'user' }])
  for (const [rows, itemId, want] of [[[], 'theirs', UNASKED_CLASS_WORDS], [[], 'own', null], [[[1, 'library']], 'own', null], [[[1, 'library'], [2, 'library']], 'own', UNASKED_CLASS_WORDS], [[[1, 'copy']], 'own', UNASKED_CLASS_WORDS], [[[1, 'library']], 'theirs', UNASKED_CLASS_WORDS]]) {
    assert.equal(await why(await made(rows, { libraryOrigin: { itemId } })), want, JSON.stringify([rows, itemId]))
  }
  assert.equal(await why(await made([], { teamImportId: 'i1' })), UNASKED_CLASS_WORDS)
  assert.equal(await why(await made([[1, 'create']], { classCopy: 'unsure' })), UNASKED_CLASS_WORDS)
  // asked once for a slate, by the log's index, and by nobody who typed their search
  const { find } = db.slateEvents, asked = []
  db.slateEvents.find = (selector, ...rest) => { asked.push(selector); return find(selector, ...rest) }
  try {
    const old = await made([[1, 'copy']])
    await outsideSearchRefusal({ userId: 'tess', shareId: old }); await agentIconsRefusal({ userId: 'tess', shareId: old }); assert.equal(asked.length, 0)
    for (let i = 0; i < 4; i += 1) await why(old)
    assert.deepEqual(asked.map((one) => one.slateId), [old])
    db.slateEvents.find = () => { throw new Error('not now') }
    const other = await made([[1, 'create']])
    assert.equal(await quiet(() => why(other)), UNASKED_UNSURE_WORDS); await assert.rejects(quiet(() => classCopyMark({ slateId: other })), { code: 'try_again' })
    db.slateEvents.find = find
    assert.equal(await why(other), null, 'a moment later it is asked again')
  } finally { db.slateEvents.find = find }
  for (const words of [UNASKED_CLASS_WORDS, UNASKED_UNSURE_WORDS]) assert.doesNotMatch(words, /class|student|school/i)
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
  t.after(() => { meteor.Meteor.settings = settings })
  meteor.Meteor.settings = { ...settings, pictureSearch: { museums: true, studentsAndAgents: true } }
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
  assert.deepEqual(count(/(?<!function )\b(?:searchPictures|searchGoogleImages|pictureForNote)\(/g), { 'methods/ai/processConversation.js': 1, 'methods/images.js': 7, 'methods/presentations.js': 2 }, ADVICE)
  // a person's own free ones: only where ownPicturesOpen said yes, which asks the stricter rule
  assert.deepEqual(count(/(?<!function )\b(?:searchOwnPictures|searchGoogleThenOwn|ownPictureForNote|googleOrOwnPictureForNote)\(/g), { 'methods/ai/processConversation.js': 2, 'methods/images.js': 3, 'methods/presentations.js': 3 }, ADVICE)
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
  // a maker under a new name still needs an address to send to, or a job that asks for a picture model
  const ADDRESS = /images\/(?:generations|edits|variations)|api\.stability\.ai|text-to-image|v1\/generation\//
  assert.deepEqual(files.filter((file) => ADDRESS.test(source(file))).sort(), ['web/app/server/ai-control/providers.mjs', 'web/app/server/methods/ai/image-connection.mjs'], ADVICE)
  const jobs = [...source('web/app/server/ai-control/catalogue.mjs').matchAll(/\{ id: '([^']+)'[^\n]*needs: \[[^\]]*'images'/g)].map((found) => found[1])
  assert.deepEqual(jobs, ['images', 'images.accent'], ADVICE)
  const from = (text, start) => { assert.ok(text.includes(start), start); return text.slice(text.indexOf(start)) }
  const before = (text, rule, ...later) => { for (const word of later) assert.ok(text.indexOf(rule) > 0 && text.indexOf(rule) < text.indexOf(word), `${rule} comes before ${word}`) }
  before(from(source('web/app/server/methods/stabilityai.js'), 'async function imagesFromChoice('), 'await refuseOutsideSearch({', 'resolveRequestConnection(', 'imagePolicyRefusal(', 'imagesFromConnection(')
  before(from(source('web/app/server/methods/stabilityai.js'), 'export async function generateImagesFor('), 'imagesFromChoice(', "auxCredential('stability')", 'stabilityai.endpoint')
  before(from(source('web/app/server/infographics/meteor.js'), 'async function makePictureWith('), 'await agentMakingRefusal({', 'resolveRequestConnection(', "auxCredential('stability')", 'imagePolicyRefusal(', 'runAIAction(', 'generateImages(', 'stabilityPicture(')
})

// ---- a team's own switch, "Picture and icon search" (server/teams/picture-search.mjs) ----------------

const firm = async (pictureSearch = 'off') => {
  await db.organizations.insertMany([{ _id: 'firm', ...(pictureSearch && { pictureSearch }) }, { _id: 'studio' }])
  await db.users.insertMany([{ _id: 'ann', orgId: 'firm' }, { _id: 'bob', orgId: 'studio', teams: [{ orgId: 'firm', role: 'member' }] }, { _id: 'cat', orgId: 'studio' }, { _id: 'dan', orgId: 'studio', teams: [{ orgId: 'firm', role: 'member', disabled: true }] }])
  await db.projects.insertMany([{ _id: 'firm-drive', orgId: 'firm', rootId: 'firm-drive' }, { _id: 'firm-folder', rootId: 'firm-drive' }])
  await db.slates.insertMany([
    { _id: 'f1', shareId: 'firm-slate', userId: 'cat', orgId: 'firm' }, { _id: 'f2', shareId: 'firm-loose', userId: 'ann' }, { _id: 'f3', shareId: 'firm-in-folder', userId: 'cat', projectId: 'firm-folder' },
    { _id: 'f4', shareId: 'studio-slate', userId: 'ann', orgId: 'studio' }, { _id: 'f5', shareId: 'cats-own', userId: 'cat' },
  ].map((slate) => ({ ...slate, options: { id: slate._id, name: 'S', isPublic: true } })))
}
const offWords = (words) => (error) => error.error === 'team_blocked' && error.reason === words

test('a team that turned the searches off: refused for everyone in it on any slate, and for everyone on its slates', async () => {
  await firm()
  const said = (userId, shareId) => outsideSearchRefusal({ userId, shareId })
  for (const userId of ['ann', 'bob']) for (const shareId of ['firm-slate', 'studio-slate', 'plain', null, undefined]) assert.equal(await said(userId, shareId), TEAM_OFF_WORDS, `${userId} ${shareId}`)
  for (const userId of ['cat', 'dan', 'gus']) for (const shareId of ['firm-slate', 'firm-loose', 'firm-in-folder']) assert.equal(await said(userId, shareId), TEAM_SLATE_OFF_WORDS, `${userId} ${shareId}`)
  for (const userId of ['cat', 'dan']) for (const shareId of ['studio-slate', 'cats-own', null]) assert.equal(await said(userId, shareId), null, `${userId} ${shareId}`)
  await db.organizations.updateOne({ _id: 'firm' }, { $unset: { pictureSearch: '' } })
  for (const [userId, shareId] of [['ann', 'firm-slate'], ['bob', null], ['cat', 'firm-loose']]) assert.equal(await said(userId, shareId), null, 'on, as it is by default')
})

test('a drawing\'s own free pictures follow the same rule: none for a team that turned the searches off, nor on its slates', async () => {
  await firm()
  const open = (userId, shareId) => withOpenverse(() => images.ownPicturesOpen({ userId, shareId }))
  assert.deepEqual([await open('ann', 'plain'), await open('cat', 'firm-slate'), await open('cat', 'cats-own')], [false, false, true])
  await db.organizations.updateOne({ _id: 'firm' }, { $unset: { pictureSearch: '' } })
  assert.deepEqual([await open('ann', 'plain'), await open('cat', 'firm-slate')], [true, true])
})

test('off, every search is shut before anything is sent: the page, pictures, icons, the chat, a presentation, agents; making a picture stays', async (t) => {
  await firm()
  const doors = [['ann', 'plain', TEAM_OFF_WORDS], ['cat', 'firm-slate', TEAM_SLATE_OFF_WORDS]]
  await db.slatePresentations.insertMany(doors.map(([userId, slateShareId]) => ({ _id: `deck-${userId}`, userId, slateShareId, version: 1, viewpoints: [], direction: { style: 'editorial', title: 'V', cover: { query: 'volcano', why: 'the topic', role: 'backdrop' }, steps: [] } })))
  const icons = []
  const service = createShapeService({ shapes: {}, newId: () => 'x', request: async () => ({}), run: (fn) => fn(), icons: { configured: true, search: async (who) => { icons.push(who.userId); return { icons: [], hasMore: false } } }, outsideRefusal: outsideSearchRefusal })
  for (const [userId, shareId, words] of doors) {
    const who = { userId }
    const opened = await meteor.call('slates.open', who, { shareId })
    assert.deepEqual([opened.outsideSearch, opened.makePictures], [false, true])
    assert.equal(await meteor.call('images.searchReady', who, { shareId }), false)
    for (const run of [() => meteor.call('images.search', who, { query: 'volcano', shareId }), () => meteor.call('images.use', who, { id: 'aic:1', shareId }),
      () => images.searchPicturesFor({ _id: userId }, { query: 'volcano', shareId }), () => meteor.call('nounProject.get', who, { query: 'volcano', limit: 5, page: 1, disableIconPackSearch: true, shareId }),
      () => meteor.call('presentations.update', who, { presentationId: `deck-${userId}`, picture: { slot: 0, action: 'next' } })]) await quiet(() => assert.rejects(run(), offWords(words), String(run)))
    assert.equal((await service.icons.search({ userId, teamId: null }, { q: 'songbird', shareId })).builtInOnly, words)
    answers.push({ provider: 'openai', toolCall: { arguments: { notes: [{ id: 'n1', parentId: 'main', description: 'Volcano', noun: 'volcano', imageSearch: 'volcano' }], suggestion: 'Done.' } } })
    await quiet(() => meteor.call('test.chat', who, { id: 'a', aid: 'a', userId, orgId: null, shareId, provider: 'openai', prompts: [{ role: 'user', content: 'volcanoes' }], errorChecks: [], isNew: false }))
  }
  assert.deepEqual([asked, icons], [{ pictures: [], icons: [], made: [] }, []])
  // the switch is for searches: a picture described in words follows the team's agent settings
  for (const [userId, slateShareId] of doors) await quiet(() => meteor.call(CONSTANTS.methods.stabilityai.generate, { userId }, { prompts: ['a volcano'], slateShareId }))
  assert.equal(asked.made.length, 2)
  // an agent on the API reads whose word it is
  const world = makeExecWorld()
  t.after(() => world.close())
  world.deps.shapes = service
  world.deps.loadUser = async () => ({ _id: 'ann', orgId: 'firm' })
  await assert.rejects(world.registry.run(await world.principalFor(['slates:read']), 'shapes.searchIcons', { q: 'songbird' }), (error) => error.status === 403 && error.code === 'team_blocked' && error.message === TEAM_OFF_WORDS)
})

test('the switch is the owner\'s and admins\': on by default, off and on again, each change in the team\'s log once', async () => {
  await firm(null)
  const log = []
  const runs = { ann: true }
  let offered = true
  const it = createPictureSearchSwitch({ offered: () => offered, organizations: db.organizations, managesTeam: async (userId, orgId) => orgId === 'firm' && runs[userId] === true, audit: async (entry) => { log.push([entry.action, entry.orgId, entry.actor.userId, entry.details.mode]) } })
  assert.deepEqual(await it.get('ann', 'firm'), { on: true, shown: true })
  offered = false; assert.deepEqual(await it.get('ann', 'firm'), { on: true, shown: false }, 'no card on a server without the open collections')
  for (const [userId, orgId] of [['bob', 'firm'], ['ann', 'studio'], [null, 'firm'], ['ann', '']]) {
    await assert.rejects(it.get(userId, orgId), { code: 'forbidden' })
    await assert.rejects(it.set(userId, orgId, false), { code: 'forbidden' })
  }
  assert.equal(await outsideSearchRefusal({ userId: 'ann', shareId: null }), null)
  await it.set('ann', 'firm', false)
  await it.set('ann', 'firm', false)
  assert.deepEqual([await it.get('ann', 'firm'), await outsideSearchRefusal({ userId: 'ann', shareId: null })], [{ on: false, shown: true }, TEAM_OFF_WORDS], 'and whoever turned it off can turn it on again there too')
  await it.set('ann', 'firm', true)
  assert.equal(await outsideSearchRefusal({ userId: 'ann', shareId: null }), null)
  assert.deepEqual(log, [['team.pictureSearchChanged', 'firm', 'ann', 'off'], ['team.pictureSearchChanged', 'firm', 'ann', 'on']])
})
