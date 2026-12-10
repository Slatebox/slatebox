// My courses (owner, 2026-12-05: "a separate 'My Courses' page and the ability to find courses, create a course, or
// continue one"): the five sections (imports/api/common/learn/my-courses.mjs), the courses.myCourses action every surface
// calls (exec, MCP get_my_courses, GET /api/v1/learning/my-courses, the CLI), Ask Slatebox's "show my courses" and
// "continue my course", the page, its route and its sidebar row, the home page's two Continue cards with See all, the
// builder reopening a build (Edit), and course slates kept out of My slates behind their own chip.
// Run: node --test scripts/my-courses.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  CREATE_HINT, CREATE_PATH, EMPTY, MY_COURSES_PATH, completedSection, continueSection, editDraftPath, findSection, madeSection, myCoursesReply,
  myCoursesView, renewalLine, retakePath,
} from '../web/app/imports/api/common/learn/my-courses.mjs'
import { coursesMyCourses } from '../web/app/server/actions/courses-my.mjs'
import { createRegistry } from '../web/app/server/actions/registry.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { INTENT_ROWS, ROUTED_ROWS, intentReply, matchChatIntent } from '../web/app/imports/api/common/chat-intents/index.mjs'
import { draftFromQuery } from '../web/app/imports/api/common/learn/course-builder-ui.mjs'
import { continueEntries } from '../web/app/imports/api/common/learn/course-continue.mjs'
import { courseSlatesClause, courseSlatesLabel, isCourseSlate } from '../web/app/imports/api/common/course-slates.mjs'
import { memoryMongo } from './memory-mongo.mjs'
import { COURSE_HELP, courseCall } from '../packages/slatebox-mcp/src/course.js'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const ui = (path) => read('web/app/imports/ui/' + path)

// ---- fixtures: one course in progress, one finished with a certificate, one made (published) and one draft -------

const place = (text) => ({ text, era: { title: 'Deep learning', span: '2012 to 2017' }, stop: 'AlexNet', palette: { bg: '#111', accent: '#e8b765' }, index: 4, of: 20 })
const ENROLLMENTS = [
  { itemId: 'i-old', slug: 'old-course', title: 'Old course', percent: 20, complete: false, at: 'ex-1', place: place('Deep learning · AlexNet'), updatedAt: '2026-12-01T10:00:00Z' },
  { itemId: 'i-ai', slug: 'ai-2010-2026', title: 'AI from 2010 to 2026', percent: 41.6, complete: false, at: 'ex-2', place: place('Deep learning · AlexNet'), updatedAt: '2026-12-04T10:00:00Z' },
  { itemId: 'i-sec', slug: 'security-basics', title: 'Security basics', percent: 100, complete: true, at: 'end', place: null, updatedAt: '2026-11-20T10:00:00Z' },
]
const CERTS = [
  { certificateId: 'c'.repeat(20), course: { projectId: 'lib:i-sec', title: 'Security basics' }, badge: { name: 'Security aware', color: '#1e88e5' }, issuedAt: '2026-11-20T10:00:00Z', expiresAt: '2027-11-20T10:00:00Z', expired: false, verifyUrl: 'https://app.slatebox.test/verify/' + 'c'.repeat(20) },
  // an older, revoked one: never shown
  { certificateId: 'r'.repeat(20), course: { projectId: 'lib:i-sec', title: 'Security basics' }, badge: { name: 'Security aware' }, issuedAt: '2026-10-01T10:00:00Z', revoked: true, verifyUrl: 'x' },
  // a project course's certificate (a copied course in a project): completed, retaken from its project
  { certificateId: 'p'.repeat(20), course: { projectId: 'proj1', title: 'Onboarding' }, badge: { name: 'Onboarded', color: '#333' }, issuedAt: '2026-11-25T10:00:00Z', expiresAt: '2026-11-30T00:00:00Z', expired: true, verifyUrl: 'https://app.slatebox.test/verify/' + 'p'.repeat(20) },
]
const PUBLISHED = [
  { itemId: 'm1', slug: 'vaccines', title: 'How vaccines were invented', status: 'published', publishedAt: '2026-12-02T10:00:00Z', draftId: 'd-pub', course: { visibility: 'unlisted', indexable: false, rating: { average: 4.5, count: 2 }, checking: false } },
  { itemId: 'm2', slug: 'gone', title: 'Taken down one', status: 'unpublished', publishedAt: '2026-11-02T10:00:00Z', draftId: null, course: { visibility: 'public' } },
]
const DRAFTS = [
  { draftId: 'd-pub', stage: 'ready', title: 'How vaccines were invented', createdAt: '2026-12-01T10:00:00Z', expiresAt: '2026-12-31T10:00:00Z', sections: [{}, {}] },
  { draftId: 'd-new', stage: 'ready', title: 'Rust in an afternoon', createdAt: '2026-12-03T10:00:00Z', expiresAt: '2027-01-02T10:00:00Z', sections: [{}, {}, {}] },
  { draftId: 'd-int', stage: 'interview', topic: 'tides', createdAt: '2026-12-04T10:00:00Z', expiresAt: '2027-01-03T10:00:00Z', sections: [] },
  { draftId: 'd-no', stage: 'declined', topic: 'something off topic', createdAt: '2026-12-04T11:00:00Z' },
]
const CARDS = [
  { id: 'i-ai', slug: 'ai-2010-2026', title: 'AI from 2010 to 2026', summary: 's', minutes: 25, steps: 30, questions: 8, author: 'Slatebox', url: '/library/ai-2010-2026', ogImage: 'x' },
  { id: 'i-new', slug: 'nanogpt', title: 'Build nanoGPT', summary: 's', minutes: 40, steps: 30, questions: 8, author: 'Slatebox', url: '/library/nanogpt', ogImage: 'x' },
  { id: 'm1', slug: 'vaccines', title: 'How vaccines were invented', summary: 's', minutes: 10, steps: 12, questions: 4, author: 'Ada', url: '/library/vaccines', ogImage: 'x' },
  { id: 'i-tides', slug: 'tides', title: 'Tides', summary: 's', minutes: 10, steps: 12, questions: 4, author: 'Bo', url: '/library/tides', ogImage: 'x' },
]

// ---- the sections ---------------------------------------------------------------------------------------------------

test('Continue: the courses in progress, newest activity first, each resuming in the player where it was left', () => {
  const rows = continueSection(ENROLLMENTS)
  assert.deepEqual(rows.map((r) => r.slug), ['ai-2010-2026', 'old-course'])
  assert.equal(rows[0].percent, 42)
  assert.equal(rows[0].resume, '/library/ai-2010-2026/play')
  assert.equal(rows[0].place.text, 'Deep learning · AlexNet')
  // the page draws them with the home page's own "Continue where you left off" cards
  const cards = continueEntries(rows, { limit: 50 })
  assert.deepEqual(cards.map((c) => c.slug), ['ai-2010-2026', 'old-course'])
  assert.equal(cards[0].step, 'Step 5 of 20')
})

test('Completed: the certificate (the newest not revoked), its /verify address, when it lapses, and Retake', () => {
  const rows = completedSection(ENROLLMENTS, CERTS)
  assert.deepEqual(rows.map((r) => r.title), ['Onboarding', 'Security basics'], 'newest first')
  const sec = rows.find((r) => r.slug === 'security-basics')
  assert.equal(sec.certificate.certificateId, 'c'.repeat(20))
  assert.match(sec.certificate.verifyUrl, /\/verify\//)
  assert.equal(sec.certificate.badge.name, 'Security aware')
  assert.equal(sec.retake, '/library/security-basics/play?step=~overview')
  assert.equal(retakePath('x y'), '/library/x%20y/play?step=~overview')
  const proj = rows.find((r) => r.title === 'Onboarding')
  assert.equal(proj.retake, null, 'a project course is retaken from its project')
  assert.equal(proj.url, '/projects/proj1')
  assert.equal(renewalLine(sec.certificate, Date.parse('2026-12-05')), 'Renew by Nov 20, 2027')
  assert.equal(renewalLine(proj.certificate, Date.parse('2026-12-05')), 'Expired Nov 30, 2026. Retake it to renew.')
  assert.equal(renewalLine({ expiresAt: null }), '', 'a certificate that never lapses has no renewal line')
  // a finished course with no certificate (a guest's, or one with no badge) still shows, with Retake
  assert.equal(completedSection(ENROLLMENTS, [])[0].certificate, null)
})

test('Made by me: published courses with their share state and Edit, then builds still open; a declined topic is not a course', () => {
  const rows = madeSection(PUBLISHED, DRAFTS)
  assert.deepEqual(rows.map((r) => r.itemId || r.draftId), ['m1', 'm2', 'd-int', 'd-new'])
  const [unlisted, gone, interview, ready] = rows
  assert.equal(unlisted.status, 'Published · link only')
  assert.equal(unlisted.edit, editDraftPath('d-pub'), 'its build is still kept: Edit reopens it in the builder')
  assert.equal(unlisted.url, '/library/vaccines')
  assert.equal(gone.status, 'Taken down')
  assert.equal(gone.url, null)
  assert.equal(gone.edit, null)
  assert.equal(interview.title, 'tides')
  assert.equal(interview.status, 'Draft · waiting on your answers')
  assert.equal(ready.status, 'Draft · ready to publish')
  assert.equal(ready.edit, '/courses/new?draft=d-new')
  assert.ok(!rows.some((r) => r.draftId === 'd-pub' && r.kind === 'draft'), 'a published build is listed once, as the course')
  assert.equal(madeSection([{ ...PUBLISHED[0], course: { visibility: 'public', checking: true } }], [])[0].status, 'Being checked after reports')
})

test('Find courses: public courses not started and not made by me, all free; q searches', () => {
  const found = findSection(CARDS, { started: ['i-ai'], made: ['m1'] })
  assert.deepEqual(found.courses.map((c) => c.slug), ['nanogpt', 'tides'])
  assert.ok(found.courses.every((c) => c.free === true) && found.free)
  assert.equal(found.url, '/courses')
  assert.equal(findSection(CARDS, { q: 'tides' }).url, '/courses?q=tides')
})

test('the whole view, a guest\'s save-your-account prompt, empty states and the words Ask Slatebox says', () => {
  const view = myCoursesView({ enrollments: ENROLLMENTS, certificates: CERTS, published: PUBLISHED, drafts: DRAFTS, catalog: { courses: CARDS, total: 4 } })
  assert.deepEqual(view.counts, { continue: 2, completed: 2, made: 4 })
  assert.deepEqual(view.create, { url: CREATE_PATH, label: 'Create a course', hint: CREATE_HINT })
  assert.equal(CREATE_HINT, 'Start from a topic, or share your own posts and docs.')
  assert.equal(view.guest, null)
  assert.match(myCoursesReply(view), /2 in progress, 2 finished, 4 you made/)
  assert.match(myCoursesReply(view, { mode: 'continue' }), /at step 5 of 20 in AI from 2010 to 2026/)
  assert.match(myCoursesReply({ continue: [{ title: 'X', percent: 30, place: null }] }, { mode: 'continue' }), /30% through X/)
  const empty = myCoursesView({ guest: true })
  assert.deepEqual([empty.continue, empty.completed, empty.made, empty.find.courses], [[], [], [], []])
  assert.match(empty.guest.message, /your progress is saved in this browser only\. Create a free account to keep it/)
  assert.match(myCoursesReply(empty), /no courses yet/)
  assert.match(myCoursesReply(empty, { mode: 'continue' }), /no course in progress/)
  for (const words of [EMPTY.continue, EMPTY.completed, EMPTY.made, EMPTY.find, EMPTY.search('x')]) {
    assert.ok(words.length > 20 && !/\bAI\b|colour|behaviour/.test(words), words)
  }
})

// ---- the action, on every surface ---------------------------------------------------------------------------------

function storesFor(seen) {
  return {
    learn: {
      enrollments: { mine: async (p) => { seen.push(['enrollments', p.kind]); return { courses: ENROLLMENTS } } },
      certificates: { mine: async (p) => { seen.push(['certificates', p.kind]); return { certificates: p.kind === 'guest' ? [] : CERTS } } },
    },
    publicCourses: { mine: async () => ({ courses: PUBLISHED }) },
    publicCourseBuilder: { status: async () => ({ drafts: DRAFTS }) },
    publicCatalog: { catalog: async (_p, input) => { seen.push(['catalog', input.q || '']); return { courses: CARDS.filter((c) => !input.q || c.title.toLowerCase().includes(input.q)), total: 4 } } },
  }
}

test('courses.myCourses: one read for a person, a guest and an agent; a part the server cannot answer comes back empty', async () => {
  const seen = []
  const registry = createRegistry({ actions: [coursesMyCourses], scopes: ['projects:read', 'slates:read'], deps: storesFor(seen) })
  const ada = { kind: 'person', userId: 'ada', tokenId: null, scopes: ['projects:read', 'slates:read'] }
  const out = await registry.run(ada, 'courses.myCourses', {})
  const body = out.body || out
  assert.deepEqual(body.continue.map((c) => c.slug), ['ai-2010-2026', 'old-course'])
  assert.equal(body.completed.length, 2)
  assert.equal(body.made.length, 4)
  assert.deepEqual(body.find.courses.map((c) => c.slug), ['nanogpt', 'tides'])
  assert.equal(body.create.url, '/courses/new')
  // a guest: their courses are on the server too, with the prompt to save their account
  const guest = await registry.run({ kind: 'guest', userId: 'g1', tokenId: null, scopes: ['projects:read', 'slates:read'] }, 'courses.myCourses', {})
  assert.equal((guest.body || guest).guest.saveAccount, true)
  // an agent with a token that may read projects
  const agent = await registry.run({ kind: 'agent', userId: 'ada', tokenId: 't1', scopes: ['projects:read'] }, 'courses.myCourses', { q: 'tides', findLimit: 3 })
  assert.deepEqual((agent.body || agent).find.courses.map((c) => c.slug), ['tides'])
  // made is what courses.mine and courses.build.status read: a token without slates:read gets it empty, the rest answers
  assert.deepEqual((agent.body || agent).made, [])
  assert.equal((agent.body || agent).continue.length, 2)
  assert.deepEqual(seen.filter(([what]) => what === 'catalog').map(([, q]) => q), ['', '', 'tides'])
  // a token that may read slates too gets made
  const reader = await registry.run({ kind: 'agent', userId: 'ada', tokenId: 't2', scopes: ['projects:read', 'slates:read'] }, 'courses.myCourses', {})
  assert.equal((reader.body || reader).made.length, 4)
  // a server with no public courses or builder: the rest still answer
  const bare = createRegistry({ actions: [coursesMyCourses], scopes: ['projects:read'], deps: { learn: storesFor([]).learn } })
  const partial = await bare.run(ada, 'courses.myCourses', {})
  assert.equal((partial.body || partial).continue.length, 2)
  assert.deepEqual((partial.body || partial).made, [])
  assert.deepEqual((partial.body || partial).find.courses, [])
  // a store that throws is the same: empty, not a failed page
  const broken = createRegistry({ actions: [coursesMyCourses], scopes: ['projects:read'], deps: { ...storesFor([]), publicCourses: { mine: async () => { throw new Error('down') } } } })
  const b = await broken.run(ada, 'courses.myCourses', {})
  assert.deepEqual((b.body || b).made.map((r) => r.kind), ['draft', 'draft', 'draft'], 'the builds still show (the published list could not be read)')
  assert.equal((b.body || b).continue.length, 2)
})

test('courses.myCourses is on every surface: DDP for the page, GET /api/v1/learning/my-courses, exec and MCP get_my_courses, the CLI', () => {
  const registry = createAppRegistry()
  const action = registry.get('courses.myCourses')
  assert.ok(action, 'registered')
  assert.equal(action.kind, 'read')
  assert.deepEqual(action.principals, ['person', 'guest', 'agent'])
  assert.equal(action.mounts.ddp, true)
  assert.deepEqual([action.mounts.http.method, action.mounts.http.path], ['GET', '/learning/my-courses'])
  assert.equal(action.tool.name, 'get_my_courses')
  const contract = JSON.parse(read('web/app/server/actions/generated/contract.json'))
  assert.ok(JSON.stringify(contract).includes('"courses.myCourses"'), 'the generated contract (API, CLI) lists it')
  for (const file of ['web/app/server/actions/generated/client.json', 'packages/slatebox-mcp/generated/client.json', 'packages/slatebox-mcp/generated/slatebox.d.ts']) {
    assert.ok(read(file).includes('myCourses'), `${file} (exec's client) has it`)
  }
  assert.ok(read('web/app/server/actions/generated/openapi.json').includes('/learning/my-courses'))
  // the CLI: slatebox course mine [--q TEXT]
  assert.deepEqual(courseCall(['mine'], {}), { method: 'courses.myCourses', input: {} })
  assert.deepEqual(courseCall(['mine'], { q: 'tides' }), { method: 'courses.myCourses', input: { q: 'tides' } })
  assert.match(COURSE_HELP, /slatebox course mine/)
})

// ---- Ask Slatebox ------------------------------------------------------------------------------------------------

test('Ask Slatebox: "show my courses" and "continue my course" answer with the My courses card (courses.myCourses)', () => {
  const list = ['show my courses', 'My courses', 'Hey Slatebox, show me my courses please', 'what courses am I taking?', 'open my learning']
  for (const said of list) {
    const found = matchChatIntent(said)
    assert.equal(found?.intent, 'courses.mine', said)
    assert.equal(found.card, 'my-courses')
    assert.equal(found.actionId, 'courses.myCourses')
    assert.equal(found.mcpTool, 'get_my_courses')
  }
  for (const said of ['continue my course', 'Can you resume my last course?', 'pick up my course where I left off', 'where was I in my course', 'continue learning']) {
    const found = matchChatIntent(said)
    assert.equal(found?.intent, 'courses.continue', said)
    assert.deepEqual(found.args, { mode: 'continue' })
  }
  // drawing and building stay with the drawing model and the course builder
  // My classes is the Classes page, never My courses
  for (const said of ['show my classes', 'my classes', 'what classes am I taking']) {
    assert.equal(matchChatIntent(said)?.intent?.startsWith('courses.') ? said : null, null, said)
  }
  for (const said of ['draw a mind map of my courses at school', 'continue the flowchart', 'add a note about courses']) {
    assert.equal(matchChatIntent(said)?.intent?.startsWith('courses.') ? said : null, null, said)
  }
  // Restated (start-pane goals, feat/ask-start-goals, 2026-12-06): "make a course about ..." now has its own intent,
  // courses.fromTopic, whose card opens the course builder; building still goes to the builder, never to My courses.
  for (const said of ['make a course about tides', 'Make a course about tides', 'build a course about the moon']) {
    const found = matchChatIntent(said)
    assert.equal(found?.intent, 'courses.fromTopic', said)
    assert.equal(found.actionId, 'courses.build.start', said)
    assert.notEqual(found.card, 'my-courses', said)
  }
  assert.ok(ROUTED_ROWS.some((r) => r.intent === 'courses.mine') && INTENT_ROWS.some((r) => r.intent === 'courses.continue'))
  assert.equal(intentReply(matchChatIntent('show my courses')), 'Here are your courses.')
  const cards = ui('components/chat-cards/index.jsx')
  assert.match(cards, /'my-courses': MyCoursesCard/)
  assert.match(ui('components/chat-cards/MyCoursesCard.jsx'), /callAction\('courses\.myCourses'/)
})

// ---- the page, its route, the sidebar and the home page ------------------------------------------------------------

test('the sidebar: My courses under My slates, with an icon like the others, for members and guests (the same menu on a phone)', () => {
  const main = ui('Main.jsx')
  const mySlates = main.indexOf("title: 'My slates'")
  const myCourses = main.indexOf('title: myCourses.text')
  const projects = main.indexOf("title: 'Projects'")
  assert.ok(mySlates > 0 && myCourses > mySlates && projects > myCourses, 'between My slates and Projects')
  const row = main.slice(myCourses, projects)
  assert.match(row, /path: '\/courses\/mine'/)
  assert.match(row, /icon: <SchoolIcon \/>/)
  assert.match(row, /show: Boolean\(loadedUser\)/, 'a guest too')
  assert.match(main, /import SchoolIcon from '@mui\/icons-material\/School'/)
  // one list for the drawer, the phone's menu and the canvas menu
  assert.match(main, /drawerItems\.filter\(\(item\) => !item\.group\)\.map\(row\)/)
})

test('the route: /courses/mine is My courses (signed in or a guest); /courses/new still the builder', () => {
  const routes = ui('SBRoutes.jsx')
  assert.match(routes, /const MyCourses = lazy\(\(\) => import\('\.\/pages\/MyCourses'\)\)/)
  assert.match(routes, /<Route path="\/courses\/mine" element={<PrivateRoute><MyCourses \/><\/PrivateRoute>} \/>/)
  assert.match(routes, /<Route path="\/courses\/new" element={<CourseBuilder \/>} \/>/)
  assert.equal(MY_COURSES_PATH, '/courses/mine')
})

test('the page: Continue (the home page\'s cards), Completed, Made by me, Find courses (free) and Create a course, each with a friendly empty state', () => {
  const page = ui('pages/MyCourses.jsx')
  for (const id of ['continue', 'completed', 'made', 'find']) {
    assert.match(page, new RegExp(`<Section id="${id}"`), id)
    assert.match(page, new RegExp(`<Empty id="${id}"`), `${id} empty state`)
  }
  assert.match(page, /<ContinueCards entries={entries} surface="my-courses"/, 'Continue reuses the Continue where you left off cards')
  assert.match(page, /Meteor\.callAsync\('courses\.myCourses'/)
  assert.match(page, /coursesApi\.catalog\(\{ q, limit: 12 \}\)/, 'search is the catalog\'s own query')
  assert.match(page, /<CourseCard key={course\.id} course={course} free \/>/)
  assert.match(page, /to={CREATE_PATH}/)
  assert.match(page, /CREATE_HINT/)
  assert.match(page, /data-my-courses-certificate/)
  assert.match(page, /data-my-courses-retake/)
  assert.match(page, /data-my-courses-edit/)
  assert.match(page, /saveYourWork\(\{ returnAfterSave: true \}\)/, 'a guest is asked to save their account')
  assert.match(ui('components/learn/catalog/CourseCard.jsx'), /Free to take/)
})

test('the page: a search skips courses already started or made, its results are announced, and Continue has one heading', () => {
  const page = ui('pages/MyCourses.jsx')
  assert.match(page, /found\.courses \|\| \[\]\)\.filter\(\(c\) => !mine\.has\(c\.id\) && !mine\.has\(c\.slug\)\)/)
  assert.match(page, /role="status" data-my-courses-search-status/)
  assert.match(page, /surface="my-courses" compact heading=\{null\}/)
  assert.match(ui('components/learn/ContinueCourses.jsx'), /compact && heading !== null && <Typography id=\{headingId\}/)
})

test('My slates shows no course strip; the menu counts the courses in flight, live, as "My courses (2)"', () => {
  // owner, 2026-12-07: "remove the courses from the top of the my slates page but put the number of courses in flight
  // as a (2) next to the My courses link"
  const home = ui('pages/MySlates.jsx')
  assert.doesNotMatch(home, /ContinueCourses|ContinueCards|See all my courses/)
  assert.doesNotMatch(ui('components/learn/ContinueCourses.jsx'), /seeAll|data-continue-see-all/, 'no leftover See all link')
  const main = ui('Main.jsx')
  assert.match(main, /const myCourses = inFlightNav\('My courses', useCoursesInFlight\(Boolean\(loadedUser\?\._id\)\)\)/)
  assert.match(main, /title: myCourses\.text,\s*label: myCourses\.label,\s*path: '\/courses\/mine'/)
  assert.match(main, /aria-label=\{item\.label \|\| undefined\}/, 'heard as "My courses, 2 in progress"')
  // the menu is on every page: it carries the tiny rule and a one-row subscription, never the course code
  assert.doesNotMatch(main, /course-continue|ContinueCourses|my-courses\.mjs/)
  const hook = ui('../api/client/coursesInFlight.js')
  assert.match(hook, /if \(!on\) return 0\s*\n\s*Meteor\.subscribe\(IN_FLIGHT_PUBLICATION\)/)
  assert.match(hook, /CoursesInFlight\.findOne\(IN_FLIGHT_ID\)\?\.count \|\| 0/)
  // the server: the learner's own enrollments and progress, watched only on what changes the answer
  const pub = read('web/app/server/learn/in-flight.js')
  assert.match(pub, /Meteor\.publish\(IN_FLIGHT_PUBLICATION/)
  assert.match(pub, /LearnEnrollments\.find\(own, \{ fields: \{ itemId: 1, version: 1, at: 1 \} \}\)/)
  assert.match(pub, /fields: \{ projectId: 1, completedAt: 1 \}/)
  assert.match(pub, /learn\.enrollments\.mine\(reader, \{ ids \}\)/)
  // a guest saving their account in place keeps the id but not the publication's queries: both watches match the id
  // either way, and the reader reads as a member, so the count survives learn.claimGuest(id, id)
  assert.match(pub, /const reader = \{ \.\.\.principal, kind: 'person' \}/)
  assert.match(pub, /const own = \{ \$or: \[\{ userId: personId \}, \{ guestId: personId \}\] \}/)
  assert.match(pub, /LearnProgress\.find\(own, /)
  assert.doesNotMatch(pub, /\{ guestId: learner\.guestId \}/)
  assert.match(pub, /courses\.filter\(inFlight\)/)
  assert.match(read('web/app/server/publications.js'), /import '\.\/learn\/in-flight'/)
})

test('Edit and Keep building reopen the build in the course builder conversation (?draft=)', () => {
  assert.equal(draftFromQuery('?draft=abc_123'), 'abc_123')
  assert.equal(draftFromQuery('?draft=../../x'), null)
  assert.equal(draftFromQuery(''), null)
  assert.match(ui('pages/CourseBuilder.jsx'), /initialDraftId = useMemo\(\(\) => draftFromQuery\(location\.search\), \[\]\)/)
  assert.match(ui('components/learn/builder/useCourseBuild.jsx'), /callRef\.current\('courses\.build\.status', \{ draftId: initialDraftId \}\)/)
})

// ---- course slates on My slates -------------------------------------------------------------------------------------

test('course slates are kept out of My slates and listed behind their own "Course slates" chip, never hidden unsaid', async () => {
  const slates = memoryMongo()
  for (const doc of [
    { _id: 'mine', userId: 'ada', options: { name: 'Roadmap' } },
    { _id: 'copied', userId: 'ada', options: { name: 'AI from 2010 to 2026' }, libraryOrigin: { kind: 'course', itemId: 'i-ai' } },
    { _id: 'retro', userId: 'ada', options: { name: 'Retro: what this means for us' }, libraryOrigin: { kind: 'course', itemId: 'i-ai' } },
    { _id: 'published', userId: 'ada', options: { name: 'Vaccines', learn: { compiled: true, itemId: 'm1' } } },
    { _id: 'fromRetro', userId: 'ada', options: { name: 'A retro board' }, libraryOrigin: { kind: 'workshop', itemId: 'w' } },
  ]) await slates.insertOne(doc)
  // the clause as the slate filter adds it beside { userId } (memoryMongo reads the two merged, as $and would)
  const ids = async (mode) => (await slates.find({ userId: 'ada', ...(courseSlatesClause(mode) || {}) }).toArray()).map((s) => s._id).sort()
  assert.deepEqual(await ids('hide'), ['fromRetro', 'mine'])
  assert.deepEqual(await ids('only'), ['copied', 'published', 'retro'])
  assert.deepEqual(await ids(null), ['copied', 'fromRetro', 'mine', 'published', 'retro'])
  assert.equal(isCourseSlate({ libraryOrigin: { kind: 'course' } }), true)
  assert.equal(isCourseSlate({ libraryOrigin: { kind: 'workshop' } }), false)
  assert.equal(courseSlatesLabel(3), 'Course slates · 3')
  // wired: the filter, the count the chip shows, the chip on My slates only
  assert.match(read('web/app/imports/api/common/slateFilter.js'), /courseSlatesClause\(opts\.courseSlates\)/)
  const server = read('web/app/server/methods/slates.js')
  assert.match(server, /opts\.type === 'mine' && \['hide', 'only'\]\.includes\(opts\.courseSlates\)/, 'only My slates, and only when the page asks')
  assert.match(server, /counts: \{ total: cnt, \.\.\.\(courseSlates !== undefined && \{ courseSlates \}\) \}/)
  const list = ui('components/DisplaySlates.jsx')
  assert.match(list, /\.\.\.\(type === 'mine' && \{ courseSlates \}\)/)
  assert.match(list, /data-course-slates-chip=/)
})

test("My slates with only course slates says where they are, never \"No slates yet\"", async () => {
  const { emptySlatesCopy } = await import("../web/app/imports/ui/common/emptySlates.mjs")
  const only = emptySlatesCopy({ type: "mine", signedIn: true, courseSlates: 24 })
  assert.equal(only.title, "No slates of your own yet")
  assert.match(only.body, /Your 24 course slates are under Course slates/)
  assert.equal(emptySlatesCopy({ type: "mine", signedIn: true }).title, "No slates yet")
  assert.equal(emptySlatesCopy({ type: "team", signedIn: true, courseSlates: 3 }).title, "No team slates yet")
})

test("the My courses card stays in the conversation (a read never settles the turn into words)", () => {
  assert.doesNotMatch(ui("components/chat-cards/MyCoursesCard.jsx"), /onSettled\?\.\(/)
})
