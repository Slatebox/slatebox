// The corpus additions of 2026-12-08 (owner: "add to the corpus please, and increase quality and engagement across the
// board"; audit recommendations 1, 4 and 6: education had 0% share of voice and no item aimed at teachers; agents 8.3%;
// no course a small team copies for its new hires):
//   check-before-you-share   lateral reading for students and their teachers (Stanford studies, DIG's COR, SIFT)
//   agents-on-your-canvas    putting an agent on a team canvas: patterns, MCP, a person in the loop, least agency
//   your-first-week-here     an onboarding course a team copies and makes its own (Gallup, onboarding research, CISA, NIST)
// Each one is held here to the bar the audit set: teach before you test, practice (with a hint) before each badge check,
// badge checks marked and hint-free, cited sources confirmed by their pages, a hero of its own, a next step after it,
// and a shorter path than the 47-to-64-step courses learners left (79% saw at most one step).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import 'slateboxjs/workshops/behaviour'
import { LIBRARY_COURSES, LIBRARY_COURSE_CATALOG, SEEDED_LIBRARY_COURSES, HELD_LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { LIBRARY_COURSE_BADGES } from '../web/app/imports/api/common/learn/library-courses/badges.mjs'
import { CATALOG_COURSE_BADGES, CATALOG_COURSE_RIGHTS } from '../web/app/imports/api/common/learn/library-courses/catalog-badges.mjs'
import { relatedFor, relatedCourseSlugs } from '../web/app/imports/api/common/learn/library-courses/related.mjs'
import { validateScript, PRACTICE_HINT_KINDS, HINT_CHARS } from '../web/app/imports/api/common/learn/course-script.mjs'
import { compileCourse } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { courseQuality } from '../web/app/imports/api/common/learn/course-quality.mjs'
import { teachBeforeTest, teachProblemLine } from '../web/app/imports/api/common/learn/course-teach.mjs'
import { COURSE_SCENES, SCENES } from '../web/app/imports/api/common/infographics/kit/index.mjs'
import { isCourseTopic } from '../web/app/imports/api/common/learn/course-topics.mjs'

const FIXTURE = JSON.parse(readFileSync(new URL('./fixtures/learn-course-sources.json', import.meta.url), 'utf8'))
const NEW = ['check-before-you-share', 'agents-on-your-canvas', 'your-first-week-here']
const entries = NEW.map((slug) => LIBRARY_COURSES.find((e) => e.slug === slug))
const compiled = new Map(entries.map((e) => [e.slug, compileCourse(e.script, { path: e.steps })]))
const checkKinds = (e) => Object.fromEntries(e.steps.filter((s) => s.kind === 'check').map((s) => [s.stepId, s.questions.map((q) => q.type)]))
const checkCounts = (e) => Object.fromEntries(e.steps.filter((s) => s.kind === 'check').map((s) => [s.stepId, s.questions.length]))
const quality = (e) => courseQuality({ script: e.script, minutes: e.course.minutes, library: true, eraCheckQuestions: checkCounts(e), eraCheckKinds: checkKinds(e), compiled: compiled.get(e.slug), path: e.steps, now: new Date('2026-12-08T12:00:00Z') })
const itemOf = (result, id) => result.items.find((it) => it.id === id)

test('the three are published everywhere, in the catalog under a real topic, held nowhere', () => {
  for (const e of entries) {
    assert.ok(e, 'registered in LIBRARY_COURSES')
    assert.ok(!HELD_LIBRARY_COURSES.has(e.slug) && SEEDED_LIBRARY_COURSES.some((s) => s.slug === e.slug), e.slug)
    assert.ok(isCourseTopic(LIBRARY_COURSE_CATALOG[e.slug]?.topic), e.slug)
    assert.deepEqual(validateScript(e.script, { path: e.steps }).problems, [], e.slug)
  }
  assert.equal(LIBRARY_COURSE_CATALOG['check-before-you-share'].topic, 'society')
  assert.ok(LIBRARY_COURSE_CATALOG['check-before-you-share'].tags.includes('education'), 'found by teachers')
  assert.equal(LIBRARY_COURSE_CATALOG['agents-on-your-canvas'].topic, 'ai')
  assert.equal(LIBRARY_COURSE_CATALOG['your-first-week-here'].topic, 'business')
})

test('short and complete: five lessons, five badge checks, about 30 minutes, 30 to 40 steps (the audit\'s courses ran 47 to 64)', () => {
  for (const e of entries) {
    assert.equal(e.steps.filter((s) => s.kind === 'read').length, 5, e.slug)
    assert.equal(e.steps.filter((s) => s.kind === 'check').length, 5, e.slug)
    assert.equal(e.course.minutes, 30, e.slug)
    assert.ok(e.script.steps.length >= 30 && e.script.steps.length <= 40, `${e.slug}: ${e.script.steps.length} steps`)
    const r = quality(e)
    for (const id of ['schema', 'contrast', 'length', 'steps', 'exhibits', 'sections', 'era_checks', 'engagement', 'finale', 'interaction-variety', 'interaction-runs', 'column-share', 'interaction-fit', 'interaction-useful', 'practice-hints', 'teach-before-test', 'exhibit_sources', 'cites', 'verified', 'time']) {
      assert.equal(itemOf(r, id)?.pass, true, `${e.slug} ${id}: ${itemOf(r, id)?.detail}`)
    }
  }
})

test('teach before you test: no graded question asks what an earlier stop has not shown', () => {
  for (const e of entries) {
    const { checked, problems } = teachBeforeTest(compiled.get(e.slug), { script: e.script, path: e.steps })
    assert.ok(checked >= 15, `${e.slug}: ${checked} graded questions read`)
    assert.deepEqual(problems.map(teachProblemLine), [], e.slug)
  }
})

test('practice and the badge are marked apart: every lesson teaches, then practices (with a hint) or guesses first, then a hint-free badge check', () => {
  for (const e of entries) {
    const steps = e.script.steps
    for (const lesson of e.steps.filter((s) => s.kind === 'read')) {
      // the lesson's own run: from its chapter to its badge check (the check step is check-<lesson>)
      const startAt = steps.findIndex((s) => s.kind === 'chapter' && s.pathStepId === lesson.stepId && s.id !== 'ch-open')
      const badgeAt = steps.findIndex((s) => s.kind === 'eraCheck' && s.pathStepId === `check-${lesson.stepId}`)
      const run = steps.slice(startAt, badgeAt)
      assert.ok(startAt >= 0 && badgeAt > startAt, `${e.slug} ${lesson.stepId}: a chapter, then its badge check`)
      assert.ok(run.some((s) => s.kind === 'exhibit' && s.pathStepId === lesson.stepId), `${e.slug} ${lesson.stepId}: an exhibit before its badge check`)
      // something the learner does before the badge check: a guess (predict, estimate), a practice board or a stance
      assert.ok(run.some((s) => ['predict', 'estimate', 'tree', 'pipeline', 'timeline', 'rank', 'spectrum'].includes(s.kind)), `${e.slug} ${lesson.stepId}: practice or a guess first`)
    }
    for (const s of steps.filter((x) => x.kind === 'eraCheck')) {
      assert.match(s.title, /^Badge check: /, `${e.slug} ${s.id}: marked as the badge's check`)
      assert.equal(s.hint, undefined, `${e.slug} ${s.id}: no hint on a badge check`)
    }
    for (const s of e.steps.filter((x) => x.kind === 'check')) assert.match(s.title, /^Badge check: /, `${e.slug} ${s.stepId}`)
    // every practice board that holds a truth has its own nudge, short, never the answer
    for (const s of steps.filter((x) => PRACTICE_HINT_KINDS.includes(x.kind) && x.kind !== 'rank')) {
      assert.ok(typeof s.hint === 'string' && s.hint.length > 20 && s.hint.length <= HINT_CHARS, `${e.slug} ${s.id}: a hint`)
      const answers = [s.answer, ...(s.cards || []).map((c) => c.label), ...(s.pieces || []).map((p) => p.label)].filter((a) => a !== undefined && a !== null).map(String)
      for (const a of answers) assert.ok(!s.hint.includes(a), `${e.slug} ${s.id}: the hint does not give "${a}"`)
    }
    // practice boards are titled as practice, guesses as guesses (never scored)
    for (const s of steps.filter((x) => ['tree', 'pipeline'].includes(x.kind))) assert.match(s.title, /^Practice: /, `${e.slug} ${s.id}`)
    for (const s of steps.filter((x) => x.kind === 'predict' || (x.kind === 'estimate'))) assert.match(s.title, /^Your guess/, `${e.slug} ${s.id}`)
  }
})

test('every fact, artifact, quote and video was confirmed on its page (scripts/learn-course-sources.mjs, 2026-12-08); quotes are short and named', () => {
  for (const e of entries) {
    for (const fact of e.steps.flatMap((s) => s.facts || [])) {
      assert.ok(/^https:\/\//.test(fact.source) && fact.check, `${e.slug} ${fact.id}`)
      assert.equal(FIXTURE.facts[fact.source]?.confirmed, true, `${e.slug} ${fact.id} ${fact.source}`)
    }
    for (const x of e.script.steps.filter((s) => s.kind === 'exhibit')) {
      assert.ok(x.artifacts.length >= 1, x.id)
      for (const a of x.artifacts) assert.equal(FIXTURE.artifacts[a.url]?.confirmed, true, `${e.slug} ${a.url}`)
      if (x.quote) {
        assert.ok(x.quote.text.split(/\s+/).length <= 15 && x.quote.check === x.quote.text && x.quote.by, x.id)
        assert.equal(FIXTURE.quotes[x.id]?.confirmed, true, `${e.slug} ${x.id}`)
        assert.equal(FIXTURE.quotes[x.id]?.source, x.quote.source, `${e.slug} ${x.id}: the fixture's quote is this course's`)
      }
    }
    for (const v of e.script.steps.filter((s) => s.kind === 'video')) assert.equal(FIXTURE.videos[v.media.url]?.confirmed, true, v.id)
  }
})

test('nothing is adapted: every source credit says cited, not copied; no code card; the description says so and disclaims endorsement', () => {
  for (const e of entries) {
    assert.deepEqual(e.script.steps.filter((s) => s.code).map((s) => s.id), [], e.slug)
    for (const c of e.script.credits.filter((c) => !/Typefaces|Hero art|^Video:/.test(c.what))) assert.match(c.license, /^Cited, not copied/, `${e.slug} ${c.what}`)
    assert.match(e.description, /Course text: CC BY 4\.0\./)
    assert.match(e.description, /Not affiliated with or endorsed by/)
    assert.equal(CATALOG_COURSE_BADGES[e.slug].basedOn, undefined, `${e.slug}: nothing adapted, so nothing "based on"`)
    assert.equal(LIBRARY_COURSE_BADGES[e.slug], CATALOG_COURSE_BADGES[e.slug])
    const rights = CATALOG_COURSE_RIGHTS[e.slug]
    assert.equal(rights.courseLicense, 'CC BY 4.0')
    for (const s of rights.sources) assert.ok(s.attribution && s.licenseReadAt === '2026-12-08' && /^https:\/\//.test(s.url), `${e.slug} ${s.what}`)
    // badge words: no claim of an official or third-party certification
    assert.doesNotMatch(`${e.course.badge.name} ${e.course.badge.criteria}`, /\b(official|accredited|certified by|endorsed by|licensed by|approved by|certification)\b/i)
    assert.match(e.course.badge.criteria, /no hints/)
  }
  // only real frameworks the courses teach, said as "relevant to", never an endorsement
  assert.deepEqual(CATALOG_COURSE_BADGES['agents-on-your-canvas'].alignment.map((a) => a.targetCode), ['LLM06:2025', 'LLM01:2025'])
  assert.deepEqual(CATALOG_COURSE_BADGES['your-first-week-here'].alignment.map((a) => a.targetCode), ['PR.AT'])
  assert.equal(CATALOG_COURSE_BADGES['check-before-you-share'].alignment, undefined)
  for (const slug of NEW) for (const a of CATALOG_COURSE_BADGES[slug].alignment || []) assert.match(a.targetDescription, /^Relevant to .* A training record, not a statement of conformance\.$/)
})

test('each has a hero of its own, drawn for it in the kit and kept out of the infographic picker', () => {
  const heroes = new Map()
  for (const e of LIBRARY_COURSES) {
    const scene = e.script.steps.find((s) => s.kind === 'chapter' && s.hero?.scene)?.hero.scene
    assert.ok(!heroes.has(scene), `${e.slug} shares ${scene} with ${heroes.get(scene)}`)
    heroes.set(scene, e.slug)
  }
  assert.equal(heroes.get('lateral-tabs'), 'check-before-you-share')
  assert.equal(heroes.get('agent-canvas'), 'agents-on-your-canvas')
  assert.equal(heroes.get('welcome-desk'), 'your-first-week-here')
  for (const id of ['lateral-tabs', 'agent-canvas', 'welcome-desk']) {
    assert.ok(Object.hasOwn(COURSE_SCENES, id) && !Object.hasOwn(SCENES, id), id)
    assert.doesNotMatch(COURSE_SCENES[id].svg, /<text|<image|href=|style=|class=/, id)
  }
})

test('a next step after each: related library items with a course for the finale, and older courses now point at them', () => {
  for (const slug of NEW) {
    assert.ok(relatedFor(slug).length >= 3 && relatedFor(slug).some((r) => r.kind !== 'course'), slug)
    assert.ok(relatedCourseSlugs(slug).length >= 1, slug)
  }
  assert.ok(relatedCourseSlugs('ai-literacy-at-work').includes('agents-on-your-canvas'))
  assert.ok(relatedCourseSlugs('ai-literacy-at-work').includes('check-before-you-share'))
  assert.ok(relatedCourseSlugs('evals-for-llm-apps').includes('agents-on-your-canvas'))
  assert.ok(relatedCourseSlugs('personal-data-at-work').includes('your-first-week-here'))
})

test('the numbers and dates the badge checks grade are the sources\' own', () => {
  const facts = Object.fromEntries(entries.flatMap((e) => e.steps.flatMap((s) => s.facts || [])).map((f) => [f.id, f]))
  assert.match(facts['lr-f3'].check, /more than 80 percent/)
  assert.match(facts['lr-f4'].check, /Only a quarter/)
  assert.match(facts['lr-f34'].check, /November 22, 2016/)
  assert.match(facts['lr-f36'].check, /June 19, 2019/)
  assert.match(facts['ag-f17'].check, /Nov 25, 2024/)
  // the least-agency check grades OWASP's crafted-email case now, not a publication date (2026-12-10 learner replay)
  assert.match(facts['ag-f40'].check, /maliciously-crafted incoming email/)
  assert.match(facts['ag-f24'].check, /well over 100,000 tokens/)
  assert.match(facts['ob-f1'].check, /only 12%/)
  assert.match(facts['ob-f2'].check, /50% in the first 18 months/)
  assert.match(facts['ob-f30'].check, /September 2024/)
  assert.match(facts['ob-f31'].check, /10\/01\/2003/)
})

// 12-08 review (edges B25): the first week's timeline read a source's publication date ("September 2024", the NIST
// record) as a step of the week. A lesson road marks its stops by when they happen in the week, never by a source's date,
// and its era rails (dateKey order) keep the script's order.
test('your first week: no stop is dated by a source, and each era\'s rail keeps the script\'s order', () => {
  const e = entries.find((x) => x.slug === 'your-first-week-here')
  const exhibits = e.script.steps.filter((s) => s.kind === 'exhibit')
  for (const x of exhibits) assert.doesNotMatch(String(x.when), /\b(?:1[0-9]|20)\d{2}\b/, `${x.id}: "${x.when}"`)
  const dateKey = (when) => String(when || '').padEnd(10, '0')
  const byEra = new Map()
  for (const x of exhibits) byEra.set(x.era, [...(byEra.get(x.era) || []), x])
  for (const [era, list] of byEra) {
    const rail = [...list].sort((a, b) => dateKey(a.when).localeCompare(dateKey(b.when)))
    assert.deepEqual(rail.map((x) => x.id), list.map((x) => x.id), `${era}: the rail reads in the script's order`)
  }
})
