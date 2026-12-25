// The courses Slatebox puts in the library (Slatebox Learn U6): AI from 2010 to 2026 and Security awareness basics.
// Their seed content is checked as a course (checkCourse, sources on every fact, answers kept apart from every slate, no
// all-caps placeholder words), the library's startup seed publishes both with their answers in their own store, and
// Preview, Start course and passing a knowledge check work end to end through the real library core, projects core,
// learn stores, slate save core and engine over in-memory stores.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { COURSE_PACK_PREFIX, coursePackContent, createCourseStarter, factNoteText, isLibraryCourseDrive, seedCoursePack } from '../web/app/server/learn/course-pack.mjs'
import { checkCourse, cleanCourse, COURSE_LIMITS } from '../web/app/imports/api/common/learn/course-model.mjs'
import { MIT_NOTICE } from '../web/app/imports/api/common/learn/library-courses/ai-code.mjs'
import { cleanSource, STEP_MINUTES } from '../web/app/imports/api/common/learn/course-build.mjs'
import { LIBRARY_LIMITS } from '../web/app/imports/api/common/library-model.mjs'
import { capsPlaceholders } from '../web/app/server/ai-control/lint.mjs'
import { coursePreviewFacts } from '../web/app/imports/ui/components/library/gallery/galleryCopy.mjs'
import { libraryCollection, makeLibrary } from './library-test-stores.mjs'
import { createCertificates, createCertificateStore } from '../web/app/server/learn/certificates.mjs'
import { learnWorld } from './learn-build-world.mjs'
import { compileCourse } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { teachBeforeTest, teachProblemLine } from '../web/app/imports/api/common/learn/course-teach.mjs'

const AI = 'ai-2010-2026'
const SECURITY = 'security-awareness'
const IR = 'incident-response'
const RW = 'ransomware-tabletop'
const AI_LITERACY = 'ai-literacy-at-work'
const GIT = 'git-for-teams'
const STARTUP = 'secure-your-startup'
const THREAT = 'threat-modeling-as-a-team'
const PRIVACY = 'personal-data-at-work'
const A11Y = 'accessibility-for-product-teams'
const BACKPROP = 'backprop-from-scratch'
const GPT = 'gpt-from-scratch'
const VIZ = 'transformer-visually'
const TOK = 'tokenizer-from-scratch'
const BIG = 'bigrams-to-mlp'
const EVALS = 'evals-for-llm-apps'
// the corpus additions of 2026-12-08
const LATERAL = 'check-before-you-share'
const AGENTS = 'agents-on-your-canvas'
const FIRST_WEEK = 'your-first-week-here'
const entryOf = (slug) => LIBRARY_COURSES.find((entry) => entry.slug === slug)
const factsOf = (entry) => entry.steps.flatMap((step) => step.facts || [])
const boardOf = (slate) => slate.creative?.model?.workshop
// Acronyms the courses name on purpose (agencies, models, a contest, a museum, a talk series, a lab, a license, a company); anything else in capitals is a placeholder.
// real names, never placeholders: agencies, models and acronyms the courses cite, the EU AI Act's Annex III and Git's HEAD
// the second wave adds the agencies and standards B1 names (FTC, FBI, NIST's CSWP white paper series) and the protocols a web host is asked about (TLS, SPF, DKIM, DMARC)
// F1 and G2 add the GDPR, the UK regulator (ICO), subject access requests (SAR), the EUR-Lex reuse policy and euro, the Open Government Licence, and the accessibility standard (WCAG), its initiative (WAI) and the AA conformance level
// the deep AI track's terms (MLP, GPU, CPU, RLHF, SGD, GELU)
// course 3 of the deep AI track adds LLM
// the tokenizer and bigrams courses add the file names their sources link (README, LICENSE), BPE, ASCII, RNN, LSTM,
// makemore.py's own <BLANK> token on a code card, and a lecture's YouTube id
const NAMED = new Set(['CISA', 'NIST', 'NCSC', 'MFA', 'IBM', 'GAN', 'GPT', 'GPT-1', 'GPT-2', 'GPT-3', 'GPT-4', 'BERT', 'CASP14', 'CHM', 'TED', 'EMBL-EBI', 'SIL', 'LLC', 'CSF', 'SOC', 'ISO', 'HIPAA', 'PCI', 'FISMA', 'III', 'HEAD', 'FTC', 'FBI', 'TLS', 'SPF', 'DKIM', 'DMARC', 'CSWP', 'GDPR', 'ICO', 'SAR', 'SARS', 'EUR', 'OGL', 'WCAG', 'WCAG22', 'WAI', 'AA', 'EDPB', 'EDPS', 'MLP', 'GPU', 'CPU', 'RLHF', 'SGD', 'GELU', 'LLM', 'README', 'LICENSE', 'BPE', 'ASCII', 'RNN', 'LSTM', 'BLANK', 'TCH_1BHY58I',
  // the corpus additions of 2026-12-08: a method's name (SIFT), license codes, OWASP and its entry codes, a connector, agencies
  'SIFT', 'BY-NC-ND', 'BY-SA', 'OWASP', 'LLM01', 'LLM06', 'USB-C', 'SHRM', 'FIDO', 'CEO'])
const textsOf = (value, out = []) => {
  if (typeof value === 'string') out.push(value)
  else if (Array.isArray(value)) value.forEach((item) => textsOf(item, out))
  else if (value && typeof value === 'object') Object.values(value).forEach((item) => textsOf(item, out))
  return out
}

/** The placements that answer every question of a quiz board right, from its answers. */
function rightPlacements(workshop, keys) {
  const placements = []
  for (const [i, question] of workshop.quiz.questions.entries()) {
    const key = keys[`k-${question.qid}`]
    if (key.lane) placements.push({ cardId: question.cards[0], laneId: key.lane, index: 0 })
    else if (key.lanes) key.lanes.forEach((laneId, j) => placements.push({ cardId: question.cards[j], laneId, index: 0 }))
    else if (key.order) key.order.forEach((cardId, j) => placements.push({ cardId, laneId: question.lanes[j], index: 0 }))
    else Object.entries(key.pairs).forEach(([cardId, laneId]) => placements.push({ cardId, laneId, index: 0 }))
    assert.ok(i < 12)
  }
  return placements
}

// ---- the seed content ------------------------------------------------------------------------------------------

test('both courses pass checkCourse: every step\'s slate stands in, every check has a quiz board with every answer kept', () => {
  assert.deepEqual(LIBRARY_COURSES.map((entry) => entry.slug), [AI, SECURITY, IR, RW, AI_LITERACY, GIT, STARTUP, THREAT, PRIVACY, A11Y, BACKPROP, GPT, VIZ, TOK, BIG, EVALS, LATERAL, AGENTS, FIRST_WEEK])
  for (const entry of LIBRARY_COURSES) {
    const { content, secrets } = coursePackContent(entry)
    const course = cleanCourse({ ...content.course, path: content.course.path.map((step) => ({ ...step, slateId: step.stepId })) })
    const slateFacts = {}
    const keyFacts = {}
    for (const step of course.path) {
      const board = boardOf(content.steps[step.stepId].slate)
      const refs = board?.quiz ? board.behaviour.rules.find((rule) => rule.kind === 'answer').questions.map((q) => q.keyRef) : null
      slateFacts[step.stepId] = { inProject: true, checks: refs ? { main: refs } : {} }
      if (secrets.keys[step.stepId]) keyFacts[step.stepId] = { main: Object.keys(secrets.keys[step.stepId]) }
    }
    const checked = checkCourse(course, slateFacts, keyFacts)
    assert.deepEqual(checked.problems, [], entry.slug)
    assert.ok(course.path.length <= COURSE_LIMITS.steps)
    // the minutes the course says fit what its steps take (review_course's rule)
    const need = course.path.reduce((sum, step) => sum + STEP_MINUTES[step.kind], 0)
    assert.ok(need <= course.minutes * 1.5 && need >= course.minutes * 0.5, `${entry.slug}: ${need} of ${course.minutes} minutes`)
    // the library's own limits, and the version fits in one library version
    assert.ok(entry.title.length <= LIBRARY_LIMITS.title && entry.summary.length <= LIBRARY_LIMITS.summary && entry.description.length <= LIBRARY_LIMITS.description, entry.slug)
    assert.ok(JSON.stringify(content).length < LIBRARY_LIMITS.versionBytes / 4, entry.slug + ' stays small')
  }
})

test('the AI course: an overview deck, a drill-in per moment in date order, a check per era, a badge and a retro', () => {
  const entry = entryOf(AI)
  const { content, secrets } = coursePackContent(entry)
  const path = content.course.path
  const moments = path.filter((step) => step.parentStepId === 'overview')
  assert.equal(path[0].kind, 'present')
  assert.equal(moments.length, 19)
  assert.ok(moments.every((step) => step.kind === 'read'))
  const whens = moments.map((step) => content.steps[step.stepId].when)
  assert.deepEqual(whens, [...whens].sort(), 'the moments are in date order')
  assert.equal(whens[0], '2010')
  assert.deepEqual(path.filter((step) => step.kind === 'check').map((step) => step.stepId), ['check-era-1', 'check-era-2', 'check-era-3'])
  // each era's check comes after that era's last moment and before the next era's first
  const order = path.map((step) => step.stepId)
  assert.ok(order.indexOf('check-era-1') > order.indexOf('alphago') && order.indexOf('check-era-1') < order.indexOf('transformer'))
  assert.ok(order.indexOf('check-era-2') > order.indexOf('anthropic') && order.indexOf('check-era-2') < order.indexOf('chatgpt'))
  assert.deepEqual(path.at(-1), { stepId: 'retro', kind: 'exercise', title: 'Retro: what this means for us', required: false, exercise: { format: 'retro', minPeople: 2, mode: 'async' } })
  assert.equal(content.course.badge.name, 'AI history: 2010 to 2026')
  // the overview links every moment with a "›" note, and its deck plays its notes
  const overview = content.steps.overview
  assert.deepEqual(Object.values(overview.drills).sort(), moments.map((step) => step.stepId).sort())
  for (const id of Object.keys(overview.drills)) assert.match(overview.slate.nodes.find((node) => node.options.id === id).options.text, /› *$/)
  assert.ok(overview.deck.viewpoints.length >= 2)
  assert.deepEqual(content.slate, overview.slate, 'the library card shows the overview')
  assert.equal(secrets.exercises.retro.template, 'retro')
})

test('the security course: five lessons each followed by a check, a tabletop with injects, a badge that lapses after 12 months', () => {
  const { content, secrets } = coursePackContent(entryOf(SECURITY))
  const path = content.course.path
  assert.deepEqual(path.map((step) => step.kind), ['read', 'check', 'read', 'check', 'read', 'check', 'read', 'check', 'read', 'check', 'exercise'])
  assert.deepEqual(path.filter((step) => step.kind === 'read').map((step) => step.stepId), ['phishing', 'passwords-mfa', 'social-engineering', 'data-handling', 'incident-reporting'])
  assert.equal(content.course.recertMonths, 12)
  assert.equal(content.course.badge.name, 'Security awareness')
  assert.equal(secrets.exercises.tabletop.template, 'incident-tabletop')
  assert.equal(secrets.exercises.tabletop.injects.length, 4)
  // sources from CISA, NIST and the NCSC
  const hosts = new Set(factsOf(entryOf(SECURITY)).map((fact) => new URL(fact.source).hostname))
  assert.deepEqual([...hosts].sort(), ['csrc.nist.gov', 'pages.nist.gov', 'www.cisa.gov', 'www.ncsc.gov.uk'])
})

test('every fact has an http(s) source, sits on its step\'s slate as a note that names and opens it, and any other lesson note that states a year opens its source', () => {
  for (const entry of LIBRARY_COURSES) {
    const { content } = coursePackContent(entry)
    const ids = new Set()
    for (const step of entry.steps) {
      for (const fact of step.facts || []) {
        assert.ok(!ids.has(fact.id), fact.id + ' is unique')
        ids.add(fact.id)
        assert.equal(cleanSource(fact.source), fact.source, fact.id)
        assert.match(fact.source, /^https:\/\//, fact.id)
        assert.ok(typeof fact.check === 'string' && fact.check.length >= 12, fact.id + ': a phrase copied from its page')
        const shown = content.steps[step.stepId].slate.nodes.find((node) => node.options.text === factNoteText(fact))
        assert.ok(shown, fact.id + ' is on the slate')
        assert.equal(shown.options.link?.data, fact.source, fact.id + ' opens its source')
      }
      if (step.kind !== 'read') continue
      // the pages a dated note may open: the step's facts, and (a course with a guided script) its exhibit's artifacts and quote
      const exhibit = entry.script?.steps.find((item) => item.kind === 'exhibit' && item.pathStepId === step.stepId)
      const sources = new Set([...(step.facts || []).map((item) => item.source), ...(exhibit?.artifacts || []).map((item) => item.url), ...(exhibit?.quote ? [exhibit.quote.source] : [])])
      for (const node of content.steps[step.stepId].slate.nodes) {
        if (typeof node.options.text !== 'string') continue
        const fact = (step.facts || []).some((item) => node.options.text === factNoteText(item))
        if (fact || !/\b(19|20)\d\d\b/.test(node.options.text)) continue
        assert.ok(sources.has(node.options.link?.data), `${entry.slug} ${step.stepId}: a dated note opens the page it comes from (${node.options.id})`)
      }
    }
    // every moment the overview links has at least one fact with a source
    for (const step of entry.steps.filter((item) => item.parentStepId)) assert.ok(step.facts?.length, step.stepId + ' has sourced facts')
  }
})

test('every check question tests a lesson fact with a source, and every answer is in the answers store, never in the library content', () => {
  for (const entry of LIBRARY_COURSES) {
    const facts = new Map(factsOf(entry).map((fact) => [fact.id, fact]))
    const { content, secrets } = coursePackContent(entry)
    for (const step of entry.steps.filter((item) => item.kind === 'check')) {
      for (const question of step.questions) assert.ok(facts.get(question.factId)?.source, `${step.stepId}: "${question.prompt}" cites a fact with a source`)
      const board = boardOf(content.steps[step.stepId].slate)
      assert.equal(board.quiz.mode, 'graded')
      const rule = board.behaviour.rules.find((item) => item.kind === 'answer')
      assert.deepEqual(rule.questions.map((q) => q.keyRef).sort(), Object.keys(secrets.keys[step.stepId]).sort())
      for (const question of rule.questions) assert.deepEqual(Object.keys(question).filter((key) => !['qid', 'type', 'keyRef', 'explain'].includes(key)), [], 'a rule names where the answer is kept, never the answer')
      assert.ok(board.cards.every((card) => card.laneId === 'answers'), 'every answer chip starts in the tray')
    }
    // nothing of the answers or the injects is in what the library publishes
    const published = JSON.stringify(content)
    assert.doesNotMatch(published, /"(keys|pairs|injects)":|"order":\[/)
    for (const exercise of Object.values(secrets.exercises)) for (const inject of exercise.injects) assert.ok(!published.includes(inject.text), 'an inject stays on the server')
  }
})

test('no all-caps placeholder words in anything a course says (AGENTS.md prompt-content hygiene)', () => {
  for (const entry of LIBRARY_COURSES) {
    const { content, secrets } = coursePackContent(entry)
    for (const raw of textsOf([entry.title, entry.summary, entry.description, content, secrets.exercises])) {
      // the MIT notice is quoted word for word where code is adapted (its warranty disclaimer is in capitals by law):
      // only that exact notice is set aside, every other word is still checked
      const text = raw.split(MIT_NOTICE).join(' ')
      const found = capsPlaceholders(text).filter((token) => !NAMED.has(token))
      assert.deepEqual(found, [], text.slice(0, 80))
      assert.doesNotMatch(text, /\b[A-Z]{3,}(?:[ _][A-Z]{3,})+\b/, text.slice(0, 80))
    }
  }
})

// ---- the library's seed --------------------------------------------------------------------------------------

test('the startup seed publishes every library course with its answers in its own store; seeding again changes nothing; a changed answer is a new version', async () => {
  const stores = { items: libraryCollection(), versions: libraryCollection(), events: libraryCollection(), secrets: libraryCollection() }
  let n = 0
  const newId = () => 'e' + ++n
  const first = await seedCoursePack({ ...stores, newId })
  assert.deepEqual(first.created, [AI, SECURITY, IR, RW, AI_LITERACY, GIT, STARTUP, THREAT, PRIVACY, A11Y, BACKPROP, GPT, VIZ, TOK, BIG, EVALS, LATERAL, AGENTS, FIRST_WEEK].map((slug) => COURSE_PACK_PREFIX + slug))
  for (const item of stores.items.docs) {
    assert.deepEqual([item.kind, item.origin, item.status, item.authorName, item.publishedVersion], ['course', 'builtin', 'published', 'Slatebox', 1])
    assert.equal(item.preview.kind, 'course')
    const version = stores.versions.docs.find((row) => row.itemId === item._id)
    const kept = stores.secrets.docs.find((row) => row._id === `${item._id}:1`)
    assert.ok(Object.keys(kept.keys).length >= 3, 'every check\'s answers')
    assert.doesNotMatch(JSON.stringify(version), /"keys":|"injects":/)
  }
  const again = await seedCoursePack({ ...stores, newId })
  assert.deepEqual([again.created, again.updated, again.unchanged.length], [[], [], LIBRARY_COURSES.length])
  // an answer changed (the course's words the same): a new version, and its answers kept beside it
  const entry = structuredClone(entryOf(SECURITY))
  entry.steps.find((step) => step.stepId === 'check-phishing').questions[1].answer = true
  const changed = await seedCoursePack({ ...stores, newId, courses: [entryOf(AI), entry] })
  assert.deepEqual(changed.updated, [COURSE_PACK_PREFIX + SECURITY])
  assert.equal(stores.items.docs.find((item) => item.slug === SECURITY).publishedVersion, 2)
  assert.ok(stores.secrets.docs.find((row) => row._id === `${COURSE_PACK_PREFIX}${SECURITY}:2`))
  // a course gone from the list is unpublished, never deleted
  const gone = await seedCoursePack({ ...stores, newId, courses: [entryOf(AI)] })
  assert.deepEqual(gone.unpublished, [COURSE_PACK_PREFIX + SECURITY])
})

test('the app seeds the courses at every start, and the library\'s Start course is wired to the learn code', () => {
  const startup = readFileSync(new URL('../web/app/server/startup.js', import.meta.url), 'utf8')
  assert.match(startup, /seedLibraryCourses\(\)/)
  const learnMeteor = readFileSync(new URL('../web/app/server/learn/meteor.js', import.meta.url), 'utf8')
  assert.match(learnMeteor, /export const seedLibraryCourses = \(\) => seedCoursePack\(/)
  assert.match(learnMeteor, /setLibraryCourses\(\{ \.\.\.createCourseStarter\(/)
  // a person's public course taken down in the library has its published slates made private (course-publish.mjs)
  assert.match(learnMeteor, /setReadable: \(itemId, readable\) => coursePublisher\.setReadable\(itemId, readable\)/)
  assert.match(readFileSync(new URL('../web/app/server/actions/mount.js', import.meta.url), 'utf8'), /learn\.connectLibrary\(/)
  assert.match(readFileSync(new URL('../web/app/server/library/meteor.js', import.meta.url), 'utf8'), /courses: libraryCourses/)
})

test('the library item page: a course has a page of its own; Start course opens the player (an enrollment), Copy makes the project', () => {
  // Restated (course v2, owner 2026-12-03): taking a course is enrolling in the published course, never a copy; the
  // step-by-step preview (CoursePreview) gave way to the course page's Overview, Path and About tabs
  // (scripts/learn-course-page.test.mjs). Copying stays library.fork and still opens the new project.
  const page = readFileSync(new URL('../web/app/imports/ui/pages/LibraryItem.jsx', import.meta.url), 'utf8')
  assert.match(page, /if \(item\?\.kind === 'course'\) \{\s*return \(\s*<AppPage>\s*<Box data-library-page=[^\n]*>\s*<CoursePage /)
  assert.match(page, /onCopy=\{\(\) => use\(null\)\}/)
  assert.match(page, /made\.projectId \? `\/projects\/\$\{made\.projectId\}`/)
  const hero = readFileSync(new URL('../web/app/imports/ui/components/learn/coursePage/CourseHero.jsx', import.meta.url), 'utf8')
  assert.match(hero, /to=\{playerTo\}/)
  assert.doesNotMatch(hero, /libraryApi\.fork/, 'starting makes nothing')
  assert.equal(coursePreviewFacts({ minutes: 50, recertMonths: 12, badge: { name: 'Security awareness' }, path: [{ kind: 'read' }, { kind: 'check' }] }).line, 'About 50 minutes · 2 steps · 1 knowledge check · taken again every 12 months')
})

// ---- Preview, Start course and a passed check ----------------------------------------------------------------

async function courseWorld() {
  const t = await learnWorld()
  const secrets = libraryCollection()
  const decks = []
  const starter = createCourseStarter({
    projectsCore: t.w.core, courses: t.learn.courses, keys: t.learn.keys, buildStore: t.buildStore, secrets, slateIO: t.slateIO,
    copyPresentation: async (deck, where) => { decks.push({ deck, ...where }) },
    loadUser: async (userId) => ({ _id: userId, orgId: null }),
    appOrigin: () => 'https://app.example',
  })
  // the canvas's own rule, as far as these tests need it: a slate's owner reads and edits it
  t.deps.resolveSlateForUser = async (shareId, userId) => {
    const slate = await t.w.slates.findOne({ shareId })
    if (!slate) return null
    return { slate, canRead: slate.userId === userId, canEdit: slate.userId === userId }
  }
  const lib = makeLibrary({ slates: t.w.slates, saveCore: t.saveCore, seed: false, courses: () => starter })
  await seedCoursePack({ items: lib.items, versions: lib.versions, events: lib.events, secrets, newId: () => 'ev' + Math.random().toString(36).slice(2) })
  return { t, lib, decks, secrets }
}

test('Preview shows the path and makes nothing; a guest is asked to sign up; Start course makes the person\'s own published course', async () => {
  const { t, lib, decks } = await courseWorld()
  const before = { projects: t.w.projects.docs().length, slates: t.w.slates.docs().length }
  const preview = await lib.library.fork(t.person('ana'), { itemId: COURSE_PACK_PREFIX + AI }, { mode: 'preview' })
  assert.equal(preview.shareId, null)
  assert.equal(preview.course.path.length, 24)
  assert.equal(preview.course.title, 'AI from 2010 to 2026')
  assert.equal(coursePreviewFacts(preview.course).line, 'About 2 hours · 24 steps · 3 knowledge checks')
  assert.deepEqual({ projects: t.w.projects.docs().length, slates: t.w.slates.docs().length }, before, 'a preview makes nothing')
  await assert.rejects(lib.library.fork(t.guest('gina'), { itemId: COURSE_PACK_PREFIX + AI }), { status: 403, code: 'sign_in_to_use' })
  assert.equal(t.w.projects.docs().length, before.projects)

  const made = await lib.library.fork(t.person('ana'), { itemId: COURSE_PACK_PREFIX + AI })
  assert.ok(made.projectId && made.shareId)
  const drive = await t.w.projects.findOne({ _id: made.projectId })
  assert.equal(drive.ownerId, 'ana')
  assert.equal(drive.course.version, 1, 'published')
  assert.equal(drive.course.path.length, 24)
  const slates = await t.w.slates.find({ projectId: made.projectId }).toArray()
  assert.equal(slates.length, 24, 'a slate per step, all in the project')
  const byId = new Map(slates.map((slate) => [slate._id, slate]))
  const stepSlate = (stepId) => byId.get(drive.course.path.find((step) => step.stepId === stepId).slateId)
  // the overview's "›" notes open each moment's slate, and each moment's trail goes back up to the overview
  const overview = stepSlate('overview')
  assert.equal(overview.shareId, made.shareId, 'Start opens on the first step')
  const linked = overview.nodes.filter((node) => node.options.link?.data?.startsWith('https://app.example/canvas/')).map((node) => node.options.link.data.split('/').pop())
  assert.equal(linked.length, 19)
  assert.deepEqual(new Set(linked), new Set(drive.course.path.filter((step) => step.parentStepId === 'overview').map((step) => byId.get(step.slateId).shareId)))
  assert.equal(t.parents.get(stepSlate('alexnet').shareId), overview.shareId)
  assert.equal(decks.length, 1)
  assert.equal(decks[0].shareId, overview.shareId)
  assert.equal(decks[0].deck.libraryCopy, true)
  // the answers are in the key store and on no slate; the review (with the facts kept for it) finds nothing to fix
  // each check's classic questions keep their keys on its quiz board's key entry (round 2 questions are kept by their
  // place in the check, course-pack secrets.groups, and graded by the check group)
  const entry = LIBRARY_COURSES.find((item) => item.slug === AI)
  for (const step of drive.course.path.filter((item) => item.kind === 'check')) {
    const classic = entry.steps.find((item) => item.stepId === step.stepId).questions.filter((q) => ['single', 'truefalse', 'multi', 'order', 'match'].includes(q.type)).length
    assert.ok(classic >= 3, step.stepId)
    assert.equal(Object.keys((await t.learn.keys.boardKeys(step.slateId, 'main')).keys).length, classic, step.stepId)
  }
  assert.doesNotMatch(JSON.stringify(slates), /"pairs":|"order":\[|"keys":/)
  for (const slate of slates) {
    const rule = boardOf(slate)?.behaviour?.rules?.find((item) => item.kind === 'answer')
    for (const question of rule?.questions || []) assert.equal('key' in question || 'lane' in question, false, 'no answer on a started slate')
  }
  const review = await t.run(t.person('ana'), 'learn.build.review', { projectId: made.projectId })
  assert.deepEqual(review.items, [])
  assert.equal(review.ok, true)
  // an agent may start one for its person, with a token that may make projects
  await assert.rejects(lib.library.fork(t.token('ana', ['slates:write']), { itemId: COURSE_PACK_PREFIX + SECURITY }), { status: 403, code: 'insufficient_scope' })
  const byAgent = await lib.library.fork(t.token('ana'), { itemId: COURSE_PACK_PREFIX + SECURITY })
  assert.equal((await t.w.projects.findOne({ _id: byAgent.projectId })).course.version, 1)
  // the copy remembers where it came from, and counts as a use of the library item
  assert.equal(overview.libraryOrigin.itemId, COURSE_PACK_PREFIX + AI)
  assert.equal((await lib.items.findOne({ _id: COURSE_PACK_PREFIX + AI })).counts.copies, 1)
})

test('a learner passes a knowledge check of a started course, and the course counts it', async () => {
  const { t, lib, secrets } = await courseWorld()
  const made = await lib.library.fork(t.person('ana'), { itemId: COURSE_PACK_PREFIX + SECURITY })
  const drive = await t.w.projects.findOne({ _id: made.projectId })
  const step = drive.course.path.find((item) => item.stepId === 'check-phishing')
  const slate = await t.w.slates.findOne({ _id: step.slateId })
  const keys = (await secrets.findOne({ _id: `${COURSE_PACK_PREFIX}${SECURITY}:1` })).keys['check-phishing']
  // a wrong answer first: graded on the server, never told the right one
  const tryOne = await t.run(t.person('ana'), 'learn.startAttempt', { shareId: slate.shareId })
  const wrong = rightPlacements(boardOf(slate), keys).map((p) => (p.cardId === 'q2-answer' ? { ...p, laneId: p.laneId === 'c1' ? 'c2' : 'c1' } : p))
  await t.run(t.person('ana'), 'learn.answer', { shareId: slate.shareId, attemptId: tryOne.attemptId, rev: tryOne.rev, placements: wrong })
  const missed = await t.run(t.person('ana'), 'learn.submit', { shareId: slate.shareId, attemptId: tryOne.attemptId })
  assert.ok(missed.score < missed.max)
  // then every answer right
  const tryTwo = await t.run(t.person('ana'), 'learn.startAttempt', { shareId: slate.shareId })
  assert.equal(tryTwo.n, 2)
  await t.run(t.person('ana'), 'learn.answer', { shareId: slate.shareId, attemptId: tryTwo.attemptId, rev: tryTwo.rev, placements: rightPlacements(boardOf(slate), keys) })
  const passed = await t.run(t.person('ana'), 'learn.submit', { shareId: slate.shareId, attemptId: tryTwo.attemptId })
  assert.equal(passed.score, passed.max)
  assert.ok(passed.perQuestion.every((q) => q.correct))
  const progress = await t.run(t.person('ana'), 'learn.progress', { projectId: made.projectId })
  const done = progress.progress.steps.find((item) => item.stepId === 'check-phishing')
  assert.ok(done.done, 'the check step is done')
  assert.equal(drive.course.recertMonths, 12)
  // the tabletop's injects reached the course's build record (for its sessions), not the slate
  const build = await t.buildStore.findOne({ _id: made.projectId })
  assert.equal(build.steps.tabletop.exercise.injects.length, 4)
  assert.ok(!JSON.stringify(await t.w.slates.find({ projectId: made.projectId }).toArray()).includes('a reporter asks'))
})

test("every library course ships with the course player; a course held later would be unpublished, never deleted (owner, 2026-12-04 and 2026-12-06)", async () => {
  const { SEEDED_LIBRARY_COURSES, HELD_LIBRARY_COURSES } = await import("../web/app/imports/api/common/learn/library-courses/index.mjs")
  assert.ok(!HELD_LIBRARY_COURSES.has(AI) && !HELD_LIBRARY_COURSES.has(SECURITY))
  // the catalog courses (2026-12-05) played on TEST first; the owner published everything on TEST (2026-12-06): nothing held
  assert.deepEqual([...HELD_LIBRARY_COURSES], [])
  // and since the walks of catalog wave 2 and the deep AI track on TEST (owner, 2026-12-06), those seven too
  assert.deepEqual(SEEDED_LIBRARY_COURSES.map((entry) => entry.slug), [AI, SECURITY, IR, RW, AI_LITERACY, GIT, STARTUP, THREAT, PRIVACY, A11Y, BACKPROP, GPT, VIZ, TOK, BIG, EVALS, LATERAL, AGENTS, FIRST_WEEK])
  const learnMeteor = readFileSync(new URL("../web/app/server/learn/meteor.js", import.meta.url), "utf8")
  assert.match(learnMeteor, /courses: SEEDED_LIBRARY_COURSES/)
  // a held course already published is unpublished by the next start, never deleted
  const stores = { items: libraryCollection(), versions: libraryCollection(), events: libraryCollection(), secrets: libraryCollection() }
  let n = 0
  const newId = () => "h" + ++n
  await seedCoursePack({ ...stores, newId })
  // the unpublish path stays: a seed that leaves a published course out unpublishes it (here, Security awareness)
  const held = await seedCoursePack({ ...stores, newId, courses: SEEDED_LIBRARY_COURSES.filter((entry) => entry.slug !== SECURITY) })
  assert.deepEqual(held.unpublished, [SECURITY].map((slug) => COURSE_PACK_PREFIX + slug))
  // every other course stays published
  for (const slug of [STARTUP, THREAT, PRIVACY, A11Y, BACKPROP, GPT, VIZ, TOK, BIG, EVALS, LATERAL, AGENTS, FIRST_WEEK]) assert.equal(stores.items.docs.find((item) => item.slug === slug).status, 'published', slug)
  for (const slug of [IR, RW, AI_LITERACY, GIT]) assert.equal(stores.items.docs.find((item) => item.slug === slug).status, 'published', slug)
  assert.equal(stores.items.docs.find((item) => item.slug === SECURITY).status, "unpublished")
  assert.equal(stores.items.docs.find((item) => item.slug === AI).status, "published")
})

test('Start course makes a copy that is not a Slatebox library course: only the drive\'s server-side flag, naming a built-in item, is', async () => {
  const { t, lib } = await courseWorld()
  const made = await lib.library.fork(t.person('ana'), { itemId: COURSE_PACK_PREFIX + AI })
  const drive = await t.w.projects.findOne({ _id: made.projectId })
  // the copy is ana's own course: no flag, so its certificates name ana (certificates.mjs issuerOf)
  assert.equal(drive.ownerId, 'ana')
  assert.equal('libraryCourse' in drive, false)
  assert.equal(await isLibraryCourseDrive(drive, { items: lib.items }), false)
  // the flag as only the server writes it, naming the seeded built-in course: a library course
  assert.equal(await isLibraryCourseDrive({ ...drive, libraryCourse: { itemId: COURSE_PACK_PREFIX + AI } }, { items: lib.items }), true)
  // never from the course record an editor writes, an item the pack does not hold, or a library item that is not built in
  assert.equal(await isLibraryCourseDrive({ ...drive, course: { ...drive.course, libraryCourse: { itemId: COURSE_PACK_PREFIX + AI } } }, { items: lib.items }), false)
  assert.equal(await isLibraryCourseDrive({ ...drive, libraryCourse: { itemId: COURSE_PACK_PREFIX + 'mine' } }, { items: lib.items }), false)
  await lib.items.updateOne({ _id: COURSE_PACK_PREFIX + AI }, { $set: { origin: 'user' } })
  assert.equal(await isLibraryCourseDrive({ ...drive, libraryCourse: { itemId: COURSE_PACK_PREFIX + AI } }, { items: lib.items }), false)
  // no action writes the flag: it appears in no action's code
  const actions = ['learn-courses.mjs', 'learn.mjs', 'learn-credentials.mjs', 'learn-build.mjs', 'learn-exercise.mjs'].map((file) => readFileSync(new URL(`../web/app/server/actions/${file}`, import.meta.url), 'utf8')).join('\n')
  assert.doesNotMatch(actions, /libraryCourse/)
  assert.doesNotMatch(readFileSync(new URL('../web/app/server/learn/courses.mjs', import.meta.url), 'utf8'), /libraryCourse/)
})

test("the first catalog courses carry their badge standards and rights records: completion wording, relevant-to alignments, attribution (badge-standards.md)", async () => {
  const { CATALOG_COURSE_BADGES, CATALOG_COURSE_RIGHTS } = await import("../web/app/imports/api/common/learn/library-courses/catalog-badges.mjs")
  const https = (url) => new URL(url).protocol === "https:"
  const BANNED = /\b(official|accredited|certified by|endorsed by|licensed by|approved by|certification)\b/i
  for (const slug of [AI_LITERACY, GIT, STARTUP, THREAT, PRIVACY, A11Y, BACKPROP, GPT, VIZ, TOK, BIG]) {
    const entry = LIBRARY_COURSES.find((e) => e.slug === slug)
    const badge = CATALOG_COURSE_BADGES[slug]
    const rights = CATALOG_COURSE_RIGHTS[slug]
    assert.equal(badge.language, "en-US", slug)
    assert.ok(entry.course.badge.criteria.length <= 300 && !BANNED.test(entry.course.badge.criteria) && !BANNED.test(entry.course.badge.name), slug)
    assert.ok(badge.basedOn.length >= 1 && badge.basedOn.length <= 5, slug)
    for (const b of badge.basedOn) assert.ok(b.title && b.license && https(b.url) && https(b.licenseUrl), `${slug} ${b.title}`)
    for (const a of badge.alignment || []) assert.ok(a.targetFramework && a.targetCode && a.targetName && https(a.targetUrl) && /^Relevant to /.test(a.targetDescription), slug)
    // every source the course adapts is credited in the course itself, with the license read on its own page
    for (const s of rights.sources) {
      assert.ok(s.attribution && s.licenseReadAt && https(s.url) && https(s.licenseUrl), `${slug} ${s.what}`)
      assert.ok(entry.script.credits.some((c) => c.license === s.license || c.what === s.attribution) || entry.description.includes(s.license), `${slug}: ${s.license} credited`)
    }
    assert.match(entry.description, /Course text: CC BY 4\.0\./)
    assert.match(entry.description, /not affiliated with or endorsed by|Not endorsed by/i)
  }
  // E1 is a yearly topic (EU AI Act Article 4): the badge lapses after 12 months and aligns to Article 4
  assert.equal(LIBRARY_COURSES.find((e) => e.slug === AI_LITERACY).course.recertMonths, 12)
  assert.deepEqual(CATALOG_COURSE_BADGES[AI_LITERACY].alignment.map((a) => a.targetCode), ["Article 4"])
  // E1 cites the Act as it stands: the consolidated text after Regulation (EU) 2026/1744 replaced Article 4 and moved the
  // high-risk dates, never the 2024 Official Journal text alone (its Article 4 and Article 113 dates are out of date)
  const e1 = LIBRARY_COURSES.find((e) => e.slug === AI_LITERACY)
  for (const fact of e1.steps.flatMap((step) => step.facts || [])) assert.match(fact.source, /^https:\/\/eur-lex\.europa\.eu\/eli\/reg\/2024\/1689\/2026-07-27\/eng/, fact.id)
  assert.doesNotMatch(JSON.stringify(e1), /a sufficient level of AI literacy|2 August 2027/)
  // the Carpentries attribution is the exact line their license asks for
  assert.ok(LIBRARY_COURSES.find((e) => e.slug === GIT).script.credits.some((c) => c.what.startsWith("Derived from \x27Version Control with Git\x27, Copyright (c) The Carpentries (https://carpentries.org), CC BY 4.0.")))
})

test("catalog wave 2 (F1 personal data, G2 accessibility): held from production, yearly privacy badge, the ICO's own attribution, WCAG quoted and never adapted", async () => {
  const { CATALOG_COURSE_BADGES, CATALOG_COURSE_RIGHTS } = await import("../web/app/imports/api/common/learn/library-courses/catalog-badges.mjs")
  const { HELD_LIBRARY_COURSES, SEEDED_LIBRARY_COURSES } = await import("../web/app/imports/api/common/learn/library-courses/index.mjs")
  for (const slug of [PRIVACY, A11Y]) {
    // published (owner, 2026-12-06): production and self-host seed it
    assert.ok(!HELD_LIBRARY_COURSES.has(slug) && SEEDED_LIBRARY_COURSES.some((e) => e.slug === slug), `${slug} seeded on production and self-host`)
    const entry = LIBRARY_COURSES.find((e) => e.slug === slug)
    // no implied endorsement or formal scheme (catalog plan 6.6)
    assert.doesNotMatch(JSON.stringify([entry.title, entry.summary, entry.course.badge]), /certified|compliant|official|accredited|W3C|WCAG|WAI|ICO/i, slug)
    assert.match(entry.description, /certificate of completion/)
    // quotes 15 words or fewer, each naming where it comes from
    for (const step of entry.script.steps.filter((s) => s.kind === "exhibit" && s.quote)) assert.ok(step.quote.text.split(/\s+/).length <= 15 && step.quote.by && step.quote.source.startsWith("https://"), `${slug} ${step.id}`)
    // no logo, emblem or third-party picture: every hero is a kit scene or spot
    for (const step of entry.script.steps.filter((s) => s.hero)) assert.ok(step.hero.scene && !step.hero.image, `${slug} ${step.id}`)
  }
  // F1: privacy is a yearly topic; the ICO attribution is the ICO's own form, page by page, and no EDPB material is used
  const f1 = LIBRARY_COURSES.find((e) => e.slug === PRIVACY)
  assert.equal(f1.course.recertMonths, 12)
  const icoSources = CATALOG_COURSE_RIGHTS[PRIVACY].sources.filter((s) => s.url.startsWith("https://ico.org.uk/"))
  assert.equal(icoSources.length, 6)
  for (const s of icoSources) assert.match(s.attribution, /^Information Commission\u2019s Office, .+, licensed under the Open Government Licence/)
  for (const c of f1.script.credits.filter((c) => c.url.startsWith("https://ico.org.uk/"))) assert.match(c.who, /^Information Commission\u2019s Office, .+, licensed under the Open Government Licence$/)
  assert.doesNotMatch(JSON.stringify(f1), /edpb\.europa\.eu|edps\.europa\.eu/)
  assert.ok(f1.steps.flatMap((s) => s.facts || []).every((f) => /^https:\/\/(ico\.org\.uk|eur-lex\.europa\.eu)\//.test(f.source)))
  assert.deepEqual(CATALOG_COURSE_BADGES[PRIVACY].alignment.map((a) => a.targetCode), ["Article 39(1)(b)", "Article 5(1)(c)", "Article 6", "Article 15", "Article 33"])
  // G2: built on the WAI Curricula (CC BY 4.0); WCAG 2.2 is an alignment and a quoted source, never a basedOn
  const g2 = LIBRARY_COURSES.find((e) => e.slug === A11Y)
  assert.deepEqual(CATALOG_COURSE_BADGES[A11Y].basedOn.map((b) => [b.url, b.license]), [["https://www.w3.org/WAI/curricula/", "CC BY 4.0"]])
  assert.ok(CATALOG_COURSE_BADGES[A11Y].alignment.every((a) => a.targetUrl.startsWith("https://www.w3.org/TR/WCAG22/#")))
  const wcagQuotes = g2.script.steps.filter((s) => s.kind === "exhibit" && s.quote?.source.startsWith("https://www.w3.org/TR/WCAG22/"))
  assert.ok(wcagQuotes.length >= 3)
  for (const step of wcagQuotes) assert.match(step.quote.by, /W3C Recommendation 12 December 2024, https:\/\/www\.w3\.org\/TR\/WCAG22\/, Copyright \u00a9 2020-2024 World Wide Web Consortium/, step.id)
  assert.ok(g2.script.credits.some((c) => c.license === "W3C Document License (quoted, not modified)"))
  assert.match(g2.description, /This course is based on the W3C Web Accessibility Initiative \(WAI\) Curricula on Web Accessibility/)
})

// teach before you test (owner 2026-12-08, standing): no graded question asks what its course has not shown before it
// (course-teach.mjs; scripts/learn-teach-before-test.test.mjs has the gate's own cases)
test('every library course teaches each fact, date and number a graded question asks before it asks it', () => {
  for (const e of LIBRARY_COURSES) {
    const { checked, problems } = teachBeforeTest(compileCourse(e.script, { path: e.steps }), { script: e.script, path: e.steps })
    assert.ok(checked > 0, e.slug)
    assert.deepEqual(problems.map(teachProblemLine), [], e.slug)
  }
})

async function rehearsalRoom() {
  const { TABLETOP_BASE: itemId } = await import('../web/app/imports/api/common/learn/team-tabletops.mjs')
  const { t, lib } = await courseWorld()
  const host = t.person('ana'), peer = t.person('ben')
  const { projectId } = await lib.library.fork(host, { itemId, tabletop: 'supplier' }, { mode: 'save' })
  const drive = await t.w.projects.findOne({ _id: projectId })
  const stepId = drive.course.path.find(step => step.kind === 'exercise').stepId
  await t.run(host, 'projects.share', { projectId, userId: 'ben', role: 'viewer' })
  const run = async (what, extra = {}, person = host) =>
    (await t.run(person, 'learn.exercise.' + what, { projectId, stepId, ...extra })).session
  const { sessionId, shareId } = await run('start')
  await run('join')
  await run('join', {}, peer)
  const openVote = async () => {
    await run('next')
    await run('idea', { text: 'Check the supplier access log' })
    const { choices: [{ noteId }] } = await run('reveal')
    await run('vote', { noteId })
    return noteId
  }
  return { t, run, openVote, sessionId, peer, slate: () => t.w.slates.findOne({ shareId }) }
}

test('a stale decision or a withdrawn last dot leaves the current rehearsal vote open', async () => {
  const { t, run, sessionId, openVote } = await rehearsalRoom()
  const noteId = await openVote()
  const resolution = { sessionId, injectId: 'i2', text: 'A decision for another update' }
  for (const action of ['next', 'close']) {
    await assert.rejects(run(action, { resolution }), { code: 'wrong_update' })
    await assert.rejects(run(action, { resolution: { ...resolution, injectId: 'i1', text: '   ' } }), { code: 'invalid_request' })
    assert.equal((await run('get')).rehearsal.ballot.open, true)
  }
  const voting = t.deps.voting
  const reveal = voting.reveal
  voting.reveal = async (slate, options) => {
    voting.reveal = reveal
    await voting.cast(slate, { userId: 'ana' }, noteId, { remove: true })
    return reveal(slate, options)
  }
  await assert.rejects(run('next'), { code: 'missing_vote' })
  const current = await run('get')
  assert.equal(current.injectsLeft, 3)
  assert.equal(current.rehearsal.ballot.open, true)
  assert.equal(current.rehearsal.ballot.voters, 0)
  assert.equal(current.rehearsal.voted, 0)
  await run('vote', { noteId })
  assert.equal((await run('next')).injectsLeft, 2)
})

test('a last ballot accepted as a rehearsal advances or ends counts for both credit and the report', async () => {
  const { t, run, sessionId, openVote } = await rehearsalRoom()
  const voting = t.deps.voting
  const reveal = voting.reveal
  let noteId
  voting.reveal = async (slate, options) => {
    await voting.cast(slate, { userId: 'ben' }, noteId, { roundId: options.roundId })
    return reveal(slate, options)
  }
  for (let i = 0; i < 4; i++) noteId = await openVote()
  const ended = await run('close')
  const kept = await t.learn.sessions.get(sessionId)
  assert.deepEqual(kept.participants.ben.contributions, { ideas: 0, votes: 4, moves: 0 })
  assert.deepEqual(Object.values(kept.decisions).map(list => list[0].dots), [2, 2, 2, 2])
  assert.equal(ended.creditedCount, 2)
})

test('two concurrent closes leave one correct rehearsal debrief and credit each learner once', async () => {
  const { t, run, peer, openVote, slate } = await rehearsalRoom()
  for (let i = 0; i < 4; i++) await run('vote', { noteId: await openVote() }, peer)
  const credit = t.learn.courses.creditExercise
  const credited = []
  t.learn.courses.creditExercise = async (...args) => {
    credited.push(args[2].userId)
    return credit(...args)
  }
  const close = () => run('close', { debrief: true })
  const ended = await Promise.all([close(), close()])
  assert.deepEqual(ended.map(x => x.creditedCount), [2, 2])
  assert.deepEqual(credited.sort(), ['ana', 'ben'])
  const notes = (await slate()).nodes.map(n => n.options.text).filter(text => /^Debrief:/.test(text))
  assert.equal(notes.length, 1)
  assert.match(notes[0], /Rehearsal complete/)
})

test('a response submitted at reveal counts without exposing its author, even if a separate brainstorm starts', async () => {
  const { t, run, slate, sessionId } = await rehearsalRoom()
  await run('next')
  await run('idea', { text: 'Collect the logs' })
  const ideas = t.deps.ideas
  const claim = ideas.claimReveal
  ideas.claimReveal = async (board, options) => {
    await ideas.add(board, { userId: 'ben' }, { text: 'Check the invoice', roundId: options.roundId })
    return claim(board, options)
  }
  const revealed = await run('reveal')
  assert.equal(revealed.choices.length, 2)
  assert.equal(revealed.rehearsal.contributors, 2)
  assert.ok(revealed.choices.every(c => !('by' in c) && !('userId' in c)))
  const board = await slate()
  assert.equal((await ideas.read(board._id)).round.ideas, undefined)
  const separate = await ideas.start(board, { userId: 'ana' }, { prompt: 'Another topic', replace: true })
  const { noteId } = revealed.choices[0]
  await run('vote', { noteId })
  assert.equal((await run('get')).choices.length, 2)
  await run('close')
  assert.equal((await ideas.read(board._id)).round.id, separate.round.id)
  const doc = await t.learn.sessions.get(sessionId)
  assert.equal(doc.participants.ben.contributions.ideas, 1)
  assert.equal(doc.decisions.i1[0].dots, 1)
})

test('withdrawing the only private response at reveal keeps the rehearsal open for a replacement', async () => {
  const { t, run, slate } = await rehearsalRoom()
  await run('next')
  await run('idea', { text: 'Check the logs' })
  const ideas = t.deps.ideas
  const claim = ideas.claimReveal
  ideas.claimReveal = async (board, options) => {
    ideas.claimReveal = claim
    const { round } = await ideas.read(board._id)
    await ideas.add(board, { userId: 'ana' }, { remove: round.ideas[0].id, roundId: options.roundId })
    return claim(board, options)
  }
  await assert.rejects(run('reveal'), { code: 'missing_idea' })
  assert.equal((await run('get')).phase, 'round')
  assert.equal((await ideas.read((await slate())._id)).round.status, 'open')
  await run('idea', { text: 'Rotate the exposed keys' })
  assert.equal((await run('reveal')).choices.length, 1)
})

test('an old ballot snapshot cannot undo a newer rehearsal vote or replace an unrelated vote', async () => {
  const { t, run, openVote, peer, slate, sessionId } = await rehearsalRoom()
  const noteId = await openVote()
  const board = await slate()
  const voting = t.deps.voting
  const first = await voting.read(board._id)
  await run('vote', { noteId }, peer)
  await t.learn.sessions.tally(sessionId, 'votes', first.round.id, { ana: 1 }, {
    rev: first.rev, key: 'i1', choices: [{ text: 'Old result', dots: 1 }],
  })
  const kept = await t.learn.sessions.get(sessionId)
  assert.equal(kept.decisions.i1[0].dots, 2)
  assert.deepEqual(kept.voteRounds[first.round.id], { ana: 1, ben: 1 })
  const unrelated = await voting.start(board, { userId: 'ana' }, { replace: true })
  await assert.rejects(run('next'), { code: 'wrong_update' })
  await run('close')
  assert.deepEqual((await voting.read(board._id)).round, unrelated.round)
})

test('a temporary progress outage after closing a rehearsal recovers the missing credit once', async () => {
  const { t, run, peer, openVote, slate } = await rehearsalRoom()
  for (let i = 0; i < 4; i++) await run('vote', { noteId: await openVote() }, peer)
  const credit = t.learn.courses.creditExercise
  let unavailable = true
  const writes = []
  t.learn.courses.creditExercise = async (...args) => {
    if (unavailable && args[2].userId === 'ben') return null
    const saved = await credit(...args)
    writes.push(args[2].userId)
    return saved
  }
  const closed = await run('close', { debrief: true })
  const recorded = () => t.progressStore.docs().filter(d => d.projectId === closed.projectId && d.steps[closed.stepId]?.credited)
  assert.equal(closed.creditedCount, 2)
  assert.equal(recorded().length, 1)
  const pending = await run('get', {}, peer)
  assert.equal(pending.credited, false)
  assert.equal('creditSync' in pending, false)
  assert.deepEqual(writes, ['ana'])
  unavailable = false
  t.clock.add(59_999)
  await run('get', {}, peer)
  t.clock.add(1)
  await run('get', {}, t.token('ben'))
  assert.deepEqual(writes, ['ana'], 'neither an early poll nor an agent reading the run retries credit')
  await Promise.all([run('get', {}, peer), run('get'), run('close', { debrief: true })])
  assert.equal(recorded().length, 2)
  assert.equal((await run('get', {}, peer)).credited, true)
  t.clock.add(60_000)
  await run('get')
  assert.equal((await t.learn.sessions.get(closed.sessionId)).creditSync, null)
  assert.deepEqual(writes.sort(), ['ana', 'ben'])
  assert.equal((await slate()).nodes.filter(n => /^Debrief:/.test(n.options.text)).length, 1)
})

test('ten SOC 2 rehearsal projects keep updates private and require joint decisions for credit', async () => {
  const { TABLETOPS, TABLETOP_BASE: itemId } = await import('../web/app/imports/api/common/learn/team-tabletops.mjs')
  const { t, lib } = await courseWorld()
  const host = t.person('ana')
  const peer = t.person('ben')
  const copy = (tabletop, mode = 'save') => lib.library.fork(host, { itemId, tabletop }, { mode })
  await assert.rejects(copy('unknown'), { status: 400 })
  assert.equal(new Set(TABLETOPS.map(s => s.id)).size, 10)
  const issued = []
  const certificates = createCertificates({
    store: createCertificateStore({ collection: libraryCollection() }), attempts: { mine: async () => [] },
    users: { findOne: async () => ({ _id: 'ben', profile: { name: 'Ben' }, emails: [{ address: 'ben@example.invalid', verified: true }] }) },
    origin: () => 'https://app.test', teamName: async () => 'Example team',
    credentials: {
      ready: () => true, findByRef: async () => [],
      issueCredential: async input => { issued.push(input); return { id: 'fixture', url: 'https://app.test/credentials/fixture' } },
    },
  })
  const updates = new Set()
  for (const s of TABLETOPS) {
    const preview = await copy(s.id, 'preview')
    assert.equal(preview.name, s.title)
    const { projectId } = await copy(s.id)
    const drive = await t.w.projects.findOne({ _id: projectId })
    assert.equal(drive.course.badge.name, s.title)
    const teamDrive = { ...drive, orgId: 'example' }
    assert.deepEqual((await certificates.policyOf(teamDrive, drive.course)).problems, [])
    assert.deepEqual(drive.course.path.map(p => p.kind), ['read', 'exercise'])
    const stepId = drive.course.path[1].stepId
    const at = { projectId, stepId }
    const exercise = await t.learn.builder.exerciseOf(projectId, stepId)
    assert.equal(exercise.injects.length, 4)
    const visible = JSON.stringify([preview, drive, await t.w.slates.find({ projectId }).toArray()])
    for (const i of exercise.injects) {
      assert.ok(!visible.includes(i.text))
      updates.add(i.text)
    }
    if (!['agent', 'identity', 'release', 'supplier', 'billing'].includes(s.id)) continue
    await t.run(host, 'projects.share', { projectId, userId: 'ben', role: 'viewer' })
    const run = async (what, person = host, extra = {}) => (await t.run(person, 'learn.exercise.'+what, { ...at, ...extra })).session
    await assert.rejects(run('start', host, {schedule:'async'}), {code:'invalid_request'})
    await run('start')
    await run('join')
    const joined = await run('join', peer)
    assert.ok(joined.injects.every(i => i.text === null))
    if (s.id === 'billing') {
      // Two agents may help with a discussion, including from the canvas. They cannot earn credit
      // for their owners. The same owners can still participate directly and undo their own votes.
      const { shareId } = joined
      const bot = t.token('ana')
      t.deps.authorizeTokenForSlate = async (token, requested) => {
        const slate = await t.w.slates.findOne({ shareId: requested })
        return { authorized: requested === shareId && token.userId === host.userId, slate, access: { role: 'EDIT', canEdit: true } }
      }
      await run('next')
      await t.run(bot, 'ideas.add', { shareId, text: 'From the canvas agent' })
      const assisted = await run('idea', t.token('ben'), { text: 'From the course agent' })
      assert.equal(assisted.rehearsal.contributors, 0)
      const opened = await run('reveal')
      assert.equal(opened.choices.length, 2)
      const [a, b] = opened.choices.map(c => c.noteId)
      await t.run(bot, 'votes.cast', { shareId, noteId: a })
      const delegated = await run('vote', t.token('ben'), { noteId: b })
      assert.equal(delegated.rehearsal.ballot.voters, 2)
      assert.equal(delegated.rehearsal.contributors, 0)
      assert.ok(!JSON.stringify(delegated).includes('agentDots'))
      assert.equal((await run('vote', host, { noteId: b })).rehearsal.contributors, 1)
      assert.equal((await run('vote', host, { noteId: b, remove: true })).rehearsal.contributors, 0)
      await run('vote', host, { noteId: b })
      assert.equal((await run('vote', bot, { noteId: a, remove: true })).rehearsal.contributors, 1)
      const closed = await run('close', bot, { resolution: { sessionId: joined.sessionId, injectId:'i1', text:'Discuss with the team' } })
      const saved = await t.learn.sessions.get(closed.sessionId)
      assert.equal(saved.resolutions.i1.agent, true)
      assert.equal(saved.participants.ben.contributions.votes, 0)
      assert.equal(saved.participants.ana.contributions.votes, 1)
      assert.equal(saved.decisions.i1[0].dots, 2)
      assert.equal(closed.creditedCount, 0)
      continue
    }
    if (s.id === 'supplier') {
      const slate = await t.w.slates.findOne({ shareId: joined.shareId })
      const elsewhere = async () => t.deps.ideas.start(slate, { userId: 'ana' }, { prompt: 'Separate round', anonymous: true, replace: true })
      await elsewhere()
      await assert.rejects(run('next'), { code: 'round_in_progress' })
      assert.equal((await run('get')).injectsLeft, 4)
      await t.deps.ideas.clear(slate)
      const current = await run('next')
      const ideaRoundId = current.rehearsal.ideaRoundId
      assert.ok(ideaRoundId)
      await assert.rejects(run('idea', peer, { ideaRoundId: 'stale', text: 'Previous update' }), { code: 'wrong_update' })
      await elsewhere()
      await t.deps.ideas.add(slate, { userId: 'ben' }, { text: 'Keep this separate' })
      await assert.rejects(run('idea', peer, { ideaRoundId, text: 'Rehearsal idea' }), { code: 'wrong_update' })
      await assert.rejects(run('reveal', host, { ideaRoundId }), { code: 'wrong_update' })
      await run('close')
      const other = (await t.deps.ideas.read(slate._id)).round
      assert.equal(other.status, 'open')
      assert.deepEqual(other.ideas.map(x => x.text), ['Keep this separate'])
      continue
    }
    if (s.id === 'release') {
      await run('next')
      await run('idea', host, { text:'Initial assessment' })
      await run('idea', peer, { text:'Second assessment' })
      const partial = await run('close')
      assert.equal(partial.creditedCount, 0)
      assert.equal(partial.rehearsal.ready, false)
      continue
    }
    const resolution = i => ({ resolution:{ sessionId:joined.sessionId, injectId:'i'+i, text:'Action and rationale '+i } })
    let previous = null
    for (let i = 0; i < 4; i++) {
      await run('next', host, i ? resolution(i) : {})
      await assert.rejects(run('reveal'), { code:'missing_idea' })
      await run('idea', host, { text: 'Team response '+i })
      if (s.id === 'identity') await run('idea', t.token('ben'), { text: 'Delegated suggestion '+i })
      if (!i) await assert.rejects(run('next'), { code: 'missing_vote' })
      const vote = await run('reveal')
      await assert.rejects(run('reveal'), { code:'wrong_phase' })
      if (previous) await assert.rejects(run('vote', peer, { noteId:previous }), { code:'wrong_update' })
      previous = vote.choices[0].noteId
      const voter = s.id === 'agent' ? peer : host
      const voted = await run('vote', voter, { noteId: previous })
      assert.equal(voted.choices[0].mine, true)
      assert.equal('dots' in voted.choices[0], false)
      assert.equal(voted.rehearsal.ballot.voters, 1)
      const other = await run('get', voter === host ? peer : host)
      assert.equal(other.choices[0].mine, false)
      assert.equal('dots' in other.choices[0], false)
      if (i === 0) {
        const undo = await run('vote', voter, { noteId: previous, remove: true })
        assert.equal(undo.rehearsal.voted, 0)
        assert.equal(undo.rehearsal.ballot.voters, 0)
        assert.equal(undo.choices[0].mine, false)
        await assert.rejects(run('next'), { code:'missing_vote' })
        await run('vote', voter, { noteId: previous })
      }
      const { roundId } = voted.rehearsal.ballot
      const shareId = voted.shareId
      await assert.rejects(t.run(host, 'votes.reveal', { shareId, roundId: 'stale' }), { code:'wrong_update' })
      assert.equal((await run('get')).rehearsal.ballot.open, true)
      await t.run(host, 'votes.reveal', { shareId, roundId })
      const shown = await run('get', peer)
      assert.equal(shown.rehearsal.ballot.open, false)
      assert.equal(shown.choices[0].dots, 1)
      await assert.rejects(run('vote', peer, { noteId: previous }), { code:'vote_closed' })
      assert.equal(voted.rehearsal.voted, i + 1)
      assert.equal(voted.rehearsal.contributors, s.id === 'agent' ? 2 : 1)
      if (i === 1) await assert.rejects(run('next', host, resolution(1)), { code:'wrong_update' })
    }
    const ended = await run('close', host, resolution(4))
    assert.equal(ended.creditedCount, s.id === 'agent' ? 2 : 0)
    assert.equal(ended.rehearsal.ready, s.id === 'agent')
    // Use the saved participation facts. Reading the brief alone must never earn a team badge.
    const progress = t.progressStore.docs().find(row => row.projectId === projectId && row.userId === 'ben')
    const steps = { brief: { dwellAt: new Date() }, ...progress?.steps }
    const award = await certificates.certify({ drive: teamDrive, course: drive.course, learner: { userId: 'ben' }, steps })
    if (s.id === 'agent') {
      assert.ok(award.issued, JSON.stringify(award))
      const [badge] = issued
      assert.equal(badge.achievement.name, s.title)
      assert.match(badge.achievement.criteria.narrative, /participation only/i)
      assert.doesNotMatch(badge.achievement.description, /knowledge checks|passed|100%/i)
      assert.match(badge.display.description, /participation only/i)
      assert.doesNotMatch(badge.evidence[0].narrative, /Score |100%/)
      assert.deepEqual(badge.results, [])
    } else assert.equal(award.refused, 'not_complete')
    const kept = await t.learn.sessions.get(ended.sessionId)
    assert.deepEqual(Object.values(kept.resolutions).map(r => r.text), [1,2,3,4].map(i => 'Action and rationale '+i))
    assert.ok(!JSON.stringify(await run('get', peer)).includes('rationale'))
  }
  assert.equal(updates.size, 40)
})

test('a course item that came from a class slate marks each slate of the copy; any other course does not', async () => {
  const { t, lib } = await courseWorld()
  const itemId = COURSE_PACK_PREFIX + AI
  const marked = async () => { const before = new Set(t.w.slates.docs().map(({ _id }) => _id)); await lib.library.fork(t.person('ana'), { itemId }); return t.w.slates.docs().filter(({ _id }) => !before.has(_id)).map(({ classCopy }) => classCopy) }
  const plain = await marked()
  assert.ok(plain.length > 1 && plain.every((one) => one === undefined))
  await lib.items.updateOne({ _id: itemId }, { $set: { fromClassSlate: true } })
  assert.ok((await marked()).every((one) => one === true))
})
