// The second catalog wave's founder and threat modeling courses (catalog plan 2026-12-05: B1 "Secure your startup",
// G1 "Threat modeling as a team"): published on production and self-hosted servers since the owner said so (2026-12-06), credited
// word for word as their licenses ask, honest badges (certificate of completion, "relevant to" alignments, 12 month
// renewal), and G1 a live team exercise that credits each person who takes part.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { HELD_LIBRARY_COURSES, LIBRARY_COURSES, seededLibraryCourses } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { CATALOG_COURSE_BADGES, CATALOG_COURSE_RIGHTS } from '../web/app/imports/api/common/learn/library-courses/catalog-badges.mjs'
import { MANIFESTO_AUTHORS, CAPABILITIES_AUTHORS } from '../web/app/imports/api/common/learn/library-courses/threat-modeling-as-a-team.script.mjs'
import { compiledCourse, coursePackContent } from '../web/app/server/learn/course-pack.mjs'

const STARTUP = 'secure-your-startup'
const THREAT = 'threat-modeling-as-a-team'
const entryOf = (slug) => LIBRARY_COURSES.find((entry) => entry.slug === slug)
const factsOf = (entry) => entry.steps.flatMap((step) => step.facts || [])
const FTC = 'https://www.ftc.gov/business-guidance/small-businesses/cybersecurity'
const CSWP = 'https://doi.org/10.6028/NIST.CSWP.29'
const TMM = 'https://www.threatmodelingmanifesto.org/'
const FTC_LINE = 'Source: United States Federal Trade Commission, www.ftc.gov. Portions adapted from U.S. Federal Trade Commission materials, which are not subject to copyright in the United States. Not endorsed by the FTC.'
const NIST_LINE = 'NIST Cybersecurity Framework content summarized from National Institute of Standards and Technology (2024), The NIST Cybersecurity Framework (CSF) 2.0, NIST Cybersecurity White Paper 29. Republished courtesy of the National Institute of Standards and Technology.'
const FOOTER = 'Slatebox is not affiliated with or endorsed by the agencies or organizations whose public materials this course adapts.'
const BANNED = /\b(official|accredited|certified|endorsed by|licensed by|approved by|certification|compliant|satisfies)\b/i

test('both courses are published (owner, 2026-12-06): previews, production and self-hosted servers all seed them', () => {
  for (const slug of [STARTUP, THREAT]) {
    assert.ok(entryOf(slug), slug)
    assert.ok(!HELD_LIBRARY_COURSES.has(slug), `${slug} not held`)
    for (const env of ['prod', 'selfhost', undefined]) assert.ok(seededLibraryCourses(env).some((e) => e.slug === slug), `${env} seeds ${slug}`)
    for (const env of ['dev', 'test', 'stage']) assert.ok(seededLibraryCourses(env).some((e) => e.slug === slug), `${env} seeds ${slug}`)
  }
})

test('honest badges: a certificate of completion that lapses after 12 months, no claim of certification or endorsement', () => {
  for (const slug of [STARTUP, THREAT]) {
    const { course, description, title } = entryOf(slug)
    assert.equal(course.recertMonths, 12, slug)
    assert.match(description, /certificate of completion/)
    assert.ok(course.badge.criteria.length <= 300, slug)
    for (const text of [course.badge.name, course.badge.criteria, title]) assert.doesNotMatch(text, BANNED, `${slug}: ${text}`)
    assert.ok(description.includes(FOOTER), `${slug} carries the not-affiliated footer`)
    assert.match(description, /Course text: CC BY 4\.0\.$/)
    assert.match(description, /A training record, not a compliance guarantee\./)
    assert.equal(CATALOG_COURSE_BADGES[slug].language, 'en-US')
    for (const a of CATALOG_COURSE_BADGES[slug].alignment || []) assert.match(a.targetDescription, /^Relevant to /)
    assert.equal(CATALOG_COURSE_RIGHTS[slug].courseLicense, 'CC BY 4.0')
  }
  // B1 aligns only to Cybersecurity Framework 2.0 categories it teaches, codes as CSWP 29 writes them; G1's sources name
  // no framework, so it borrows none
  assert.deepEqual(CATALOG_COURSE_BADGES[STARTUP].alignment.map((a) => a.targetCode), ['GV.OC', 'GV.SC', 'ID.AM', 'PR.AA', 'PR.DS', 'RS.MA', 'RC.RP'])
  assert.equal(CATALOG_COURSE_BADGES[THREAT].alignment, undefined)
  assert.deepEqual(CATALOG_COURSE_BADGES[STARTUP].basedOn.map((b) => b.url), [FTC, CSWP])
  assert.deepEqual(CATALOG_COURSE_BADGES[THREAT].basedOn.map((b) => [b.url, b.license]), [[TMM, 'CC BY 4.0'], [TMM + 'capabilities/', 'CC BY 4.0']])
})

test('B1 credits the FTC and NIST in the words their policies ask for, and every fact rests on one of the two', () => {
  const entry = entryOf(STARTUP)
  assert.ok(entry.description.includes(FTC_LINE), 'the FTC line (17 U.S.C. 403 notice) in the description')
  assert.ok(entry.description.includes(NIST_LINE), 'the NIST courtesy line in the description')
  assert.ok(entry.script.credits.some((c) => c.what.startsWith('Source: United States Federal Trade Commission, www.ftc.gov.')), 'the FTC line in the credits')
  assert.ok(entry.script.credits.some((c) => c.what.includes(NIST_LINE)), 'the NIST line in the credits')
  for (const fact of factsOf(entry)) assert.ok([FTC, CSWP].includes(fact.source), fact.id)
  // the sources chapter on the slate says the same without a typed address (the quality gate's link rule)
  const sources = entry.script.steps.find((s) => s.id === 'ch-sources')
  assert.match(sources.body, /^Source: United States Federal Trade Commission\. .*Republished courtesy of the National Institute of Standards and Technology\./)
  assert.doesNotMatch(sources.body, /www\.|https?:/)
  // the solo badge: B1's team vote is optional, so a learner alone can finish
  assert.deepEqual(entry.steps.filter((s) => s.kind === 'exercise').map((s) => [s.stepId, s.required, s.exercise.template]), [['gap-vote', false, 'dot-vote']])
})

test('G1 credits the Manifesto and the Capabilities with their full author lists, and nothing comes from OWASP', () => {
  const entry = entryOf(THREAT)
  const credits = entry.script.credits.map((c) => c.what).join('\n')
  assert.equal(MANIFESTO_AUTHORS.length, 15)
  assert.equal(CAPABILITIES_AUTHORS.length, 15)
  assert.ok(credits.includes(`Adapted from the Threat Modeling Manifesto by the Threat Modeling Manifesto Working Group (${MANIFESTO_AUTHORS.join(', ')}), ${TMM}, CC BY 4.0. Changes:`))
  assert.ok(credits.includes(`Adapted from Threat Modeling Capabilities by the Threat Modeling Capabilities working group (${CAPABILITIES_AUTHORS.join(', ')}), ${TMM}capabilities/, CC BY 4.0. Changes:`))
  for (const fact of factsOf(entry)) assert.ok(fact.source.startsWith(TMM), fact.id)
  assert.doesNotMatch(JSON.stringify(entry), /owasp\.org/i, 'OWASP pages are CC BY-SA 4.0: never in a CC BY course')
  assert.doesNotMatch(`${entry.title} ${entry.course.badge.name}`, /owasp|manifesto/i, 'no project name in the title or the badge')
})

test('G1 is a live team exercise: the session is required, credits each person who takes part, and keeps the team\'s own feature', () => {
  const entry = entryOf(THREAT)
  const exercises = entry.steps.filter((s) => s.kind === 'exercise')
  assert.deepEqual(exercises.map((s) => [s.stepId, s.required, s.exercise.template, s.exercise.mode]), [['threat-round', true, 'private-round', 'live'], ['good-enough', false, 'retro', 'live']])
  assert.match(entry.course.badge.criteria, /took part in a live threat modeling session/)
  // the four questions run through the session prompt in order
  const prompt = exercises[0].exercise.prompt
  const at = ['What are we working on', 'What can go wrong', 'What are we going to do about it'].map((q) => prompt.indexOf(q))
  assert.ok(at.every((i) => i >= 0) && at[0] < at[1] && at[1] < at[2], prompt)
  assert.ok(entry.script.steps.find((s) => s.pathStepId === 'good-enough' && s.kind === 'exercise'))
})

test('quotes are 15 words or fewer and named; heroes are the app\'s own kit, never an agency or project image', () => {
  for (const slug of [STARTUP, THREAT]) {
    const { script } = entryOf(slug)
    for (const step of script.steps) {
      if (step.quote) assert.ok(step.quote.text.split(/\s+/).length <= 15 && step.quote.by && step.quote.source, step.id)
      if (step.hero) assert.ok(step.hero.scene && !step.hero.image, `${step.id} uses a kit scene`)
    }
    const { content } = coursePackContent(entryOf(slug))
    assert.doesNotMatch(JSON.stringify(content), /https?:\/\/[^"\s]*\.(png|jpe?g|gif|svg|webp)\b/i, `${slug}: no picture from another site`)
  }
})

test('every G1 fact, artifact and quote was confirmed live on its own page (offline fixture); B1 records why its FTC page could not be', () => {
  const fixture = JSON.parse(readFileSync(new URL('./fixtures/learn-course-sources.json', import.meta.url), 'utf8'))
  const entry = entryOf(THREAT)
  for (const fact of factsOf(entry)) assert.equal(fixture.facts[fact.source]?.confirmed, true, fact.source)
  for (const step of entry.script.steps.filter((s) => s.kind === 'exhibit')) {
    for (const a of step.artifacts) assert.equal(fixture.artifacts[a.url]?.confirmed, true, a.url)
    assert.equal(fixture.quotes[step.id]?.confirmed, true, step.id)
  }
  assert.match(CATALOG_COURSE_RIGHTS[STARTUP].mismatches[0], /ftc\.gov answers 404 to automated clients/)
})

test('every note of every library course\'s slate is one the engine takes: 20 to 5000 wide (B1 once left an 8 wide backdrop sliver after a tile cut)', async () => {
  await import('slateboxjs/workshops/behaviour')
  for (const entry of LIBRARY_COURSES) {
    for (const slate of compiledCourse(entry).slates) {
      const bad = slate.nodes.filter((n) => typeof n.width === 'number' && (n.width < 20 || n.width > 5000)).map((n) => `${n.id} ${n.width}`)
      assert.deepEqual(bad, [], entry.slug)
    }
  }
})

test('G1 run as a team through the real server: copied into a project, the session started, three people take part and each who contributed is credited; the badge still waits for the checks', async () => {
  const { learnWorld } = await import('./learn-build-world.mjs')
  const { libraryCollection, makeLibrary } = await import('./library-test-stores.mjs')
  const { COURSE_PACK_PREFIX, createCourseStarter, seedCoursePack } = await import('../web/app/server/learn/course-pack.mjs')
  const t = await learnWorld()
  const secrets = libraryCollection()
  const starter = createCourseStarter({
    projectsCore: t.w.core, courses: t.learn.courses, keys: t.learn.keys, buildStore: t.buildStore, secrets, slateIO: t.slateIO,
    copyPresentation: async () => {}, loadUser: async (userId) => ({ _id: userId, orgId: null }), appOrigin: () => 'https://app.example',
  })
  t.deps.resolveSlateForUser = async (shareId, userId) => {
    const slate = await t.w.slates.findOne({ shareId })
    return slate ? { slate, canRead: slate.userId === userId, canEdit: slate.userId === userId } : null
  }
  const lib = makeLibrary({ slates: t.w.slates, saveCore: t.saveCore, seed: false, courses: () => starter })
  await seedCoursePack({ items: lib.items, versions: lib.versions, events: lib.events, secrets, newId: () => 'ev' + Math.random().toString(36).slice(2) })
  // the facilitator copies the course into a project and shares it with the team
  const made = await lib.library.fork(t.person('ana'), { itemId: COURSE_PACK_PREFIX + THREAT })
  const projectId = made.projectId
  const drive = await t.w.projects.findOne({ _id: projectId })
  assert.deepEqual(drive.course.path.filter((s) => s.kind === 'exercise').map((s) => [s.stepId, s.required !== false]), [['threat-round', true], ['good-enough', false]])
  for (const userId of ['ben', 'cy', 'dee']) await t.run(t.person('ana'), 'projects.share', { projectId, userId, role: 'viewer' })
  const at = { projectId, stepId: 'threat-round' }
  // a private round: it opens on Start; everyone joins; ben and cy each write a threat, dee only watches
  const started = (await t.run(t.person('ana'), 'learn.exercise.start', at)).session
  assert.equal(started.phase, 'round')
  for (const who of ['ben', 'cy', 'dee']) await t.run(t.person(who), 'learn.exercise.join', at)
  await t.run(t.person('ben'), 'learn.exercise.idea', { ...at, text: 'Someone replays the reset link from an old email.' })
  await t.run(t.person('cy'), 'learn.exercise.idea', { ...at, text: 'The export holds more customer data than the report needs.' })
  await t.run(t.person('ana'), 'learn.exercise.reveal', at)
  const closed = (await t.run(t.person('ana'), 'learn.exercise.close', { ...at, debrief: true })).session
  assert.deepEqual([closed.state, closed.creditedCount], ['closed', 2])
  for (const [who, credited] of [['ben', true], ['cy', true], ['dee', false]]) {
    const progress = (await t.run(t.person(who), 'learn.progress', { projectId })).progress
    assert.equal(progress.steps.find((s) => s.stepId === 'threat-round').done, credited, who)
    // the certificate needs the briefing checks too: nobody is complete on the session alone
    assert.equal(progress.complete, false, `${who}: the checks are still to do`)
  }
})
