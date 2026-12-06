// The catalog's incident response courses (2026-12-05, catalog plan C1 and C2): Incident response for teams (solo, from
// NIST SP 800-61r3) and Ransomware tabletop (a live team exercise on one slate, credit per participant). Both are
// TEST/preview entries only: production and self-hosted servers never seed them until the owner says so. Each passes
// the library's interaction items and the camera-journey gate, every truth rests on a sourced NIST fact, the injects
// stay on the server, and the badge standards (badge-standards.md) are set.
// Run: node --test scripts/learn-catalog-ir.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import 'slateboxjs/workshops/behaviour'
import { LIBRARY_COURSES, HELD_LIBRARY_COURSES, LIBRARY_COURSE_CATALOG, LIBRARY_COURSE_PRE_READS, seededLibraryCourses } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { NIST_IR_CITATION } from '../web/app/imports/api/common/learn/library-courses/incident-response.mjs'
import { CATALOG_COURSE_BADGES } from '../web/app/imports/api/common/learn/library-courses/catalog-badges.mjs'
import { courseQuality, journeyItems } from '../web/app/imports/api/common/learn/course-quality.mjs'
import { compileCourse } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { validateScript, wordCount } from '../web/app/imports/api/common/learn/course-script.mjs'
import { isCourseTopic } from '../web/app/imports/api/common/learn/course-topics.mjs'
import { coursePackContent } from '../web/app/server/learn/course-pack.mjs'

const IR = 'incident-response'
const RW = 'ransomware-tabletop'
const entryOf = (slug) => LIBRARY_COURSES.find((entry) => entry.slug === slug)
const BOTH = [entryOf(IR), entryOf(RW)]
const NOW = new Date('2026-12-05T18:00:00Z')
const checkCounts = (e) => Object.fromEntries(e.steps.filter((s) => s.kind === 'check').map((s) => [s.stepId, s.questions.length]))
const checkKinds = (e) => Object.fromEntries(e.steps.filter((s) => s.kind === 'check').map((s) => [s.stepId, s.questions.map((q) => ({ type: q.type, teaches: q.teaches }))]))
const factsOf = (e) => e.steps.flatMap((s) => s.facts || [])
const NIST_HOSTS = ['csrc.nist.gov', 'nvlpubs.nist.gov']

test('published (owner, 2026-12-06): previews, production and a self-hosted server all seed both', () => {
  assert.ok(!HELD_LIBRARY_COURSES.has(IR) && !HELD_LIBRARY_COURSES.has(RW))
  for (const env of ['dev', 'test', 'stage']) for (const slug of [IR, RW]) assert.ok(seededLibraryCourses(env).some((e) => e.slug === slug), `${env} ${slug}`)
  for (const env of ['prod', 'selfhost', undefined]) for (const slug of [IR, RW]) assert.ok(seededLibraryCourses(env).some((e) => e.slug === slug), `${env} ${slug}`)
  for (const slug of [IR, RW]) assert.ok(isCourseTopic(LIBRARY_COURSE_CATALOG[slug].topic), slug)
})

test('both scripts are valid, play on the canvas (camera 2), and pass the library\'s interaction and journey items', () => {
  for (const e of BOTH) {
    assert.deepEqual(validateScript(e.script).problems, [], e.slug)
    assert.equal(e.script.camera, 2, e.slug)
    const compiled = compileCourse(e.script, { path: e.steps })
    const result = courseQuality({ script: e.script, minutes: e.course.minutes, library: true, eraCheckQuestions: checkCounts(e), eraCheckKinds: checkKinds(e), now: NOW, compiled })
    const items = ['schema', 'contrast', 'engagement', 'finale', 'exhibit_sources', 'era_checks', 'cites', 'interaction-variety', 'interaction-runs', 'column-share', 'interaction-fit', 'interaction-useful']
    for (const id of items) assert.equal(result.items.find((it) => it.id === id)?.pass, true, `${e.slug} ${id}: ${result.items.find((it) => it.id === id)?.detail}`)
    assert.ok(Number(/^(\d+) kinds/.exec(result.items.find((it) => it.id === 'interaction-variety').detail)[1]) >= 7, e.slug)
    assert.deepEqual(journeyItems(compiled).filter((it) => !it.pass).map((it) => `${it.id}: ${it.detail}`), [], e.slug)
    assert.ok(compiled.stats.slates[0].notes < 1000, `${e.slug}: ${compiled.stats.slates[0].notes} notes`)
  }
})

test('every fact is NIST\'s (the publication or its pages), with a check phrase; nothing rests on a source we could not read', () => {
  for (const e of BOTH) {
    for (const fact of factsOf(e)) {
      assert.ok(NIST_HOSTS.includes(new URL(fact.source).hostname), `${fact.id} ${fact.source}`)
      assert.ok(fact.check.length >= 12, fact.id)
    }
    const urls = JSON.stringify(e)
    assert.doesNotMatch(urls, /ftc\.gov|cisa\.gov\/sites\/default\/files\/2023-08\/CSRB/, `${e.slug}: no FTC (unreadable on 2026-12-05) and no CSRB text in the course itself`)
  }
})

test('quotes are short and attributed; the sources chapter and credits carry the NIST attribution and the course license', () => {
  for (const e of BOTH) {
    for (const s of e.script.steps.filter((x) => x.quote)) {
      assert.ok(wordCount(s.quote.text) <= 15, `${s.id}: ${wordCount(s.quote.text)} words`)
      assert.ok(s.quote.by && s.quote.source, s.id)
    }
    const sources = e.script.steps.find((s) => s.id === 'ch-sources')
    // NIST's attribution word for word (the plan's citation, then the line nist.gov/open/license asks for), on the slate itself
    assert.ok(sources.body.includes(NIST_IR_CITATION), `${e.slug}: the sources chapter carries NIST's citation word for word`)
    assert.ok(NIST_IR_CITATION.startsWith('Nelson A, Rekhi S, Souppaya M, Scarfone K (2025) Incident Response Recommendations'))
    assert.ok(NIST_IR_CITATION.endsWith('https://doi.org/10.6028/NIST.SP.800-61r3. Republished courtesy of the National Institute of Standards and Technology.'))
    assert.match(sources.body, /Changes: /)
    assert.match(sources.body, /Not affiliated with or endorsed by NIST/)
    assert.match(sources.body, /CC BY 4\.0/)
    assert.ok(e.script.credits.some((c) => /NIST SP 800-61 Rev\. 3/.test(c.what) && /public domain/i.test(c.license)))
    assert.ok(e.script.credits.some((c) => c.license === 'CC BY 4.0'))
    assert.match(e.description, /not affiliated with or endorsed by NIST/)
    // no logo or agency artwork: kit art only, no picture from anywhere else
    assert.doesNotMatch(JSON.stringify(e.script), /"(image|src|logo|picture)":|\.(png|svg|jpe?g|gif|webp)\b/i)
  }
})

test('Incident response for teams: five lessons, a check after each, a certificate that lapses after 12 months', () => {
  const e = entryOf(IR)
  assert.deepEqual(e.steps.map((s) => s.kind), ['read', 'check', 'read', 'check', 'read', 'check', 'read', 'check', 'read', 'check'])
  assert.equal(e.course.recertMonths, 12)
  assert.match(e.course.badge.criteria, /every 12 months/)
  // the life cycle tree is the CSF 2.0 model: preparation below, the response itself above
  const tree = e.steps.find((s) => s.stepId === 'check-life-cycle').questions.find((q) => q.type === 'tree')
  const under = Object.fromEntries(tree.cards.map((c) => [c.label, c.under]))
  assert.deepEqual(under, { Govern: 'prepare', Identify: 'prepare', Protect: 'prepare', Detect: 'respond-level', Respond: 'respond-level', Recover: 'respond-level' })
})

test('Ransomware tabletop: a required live team exercise (credit per participant), its injects on the server only, a retro, pre-reads linked by slug', () => {
  const e = entryOf(RW)
  const { content, secrets } = coursePackContent(e)
  // each briefing is followed by its own check (the course tab lists the path in this order), then the team's part
  assert.deepEqual(e.steps.map((s) => s.stepId), ['prepare', 'check-prepare', 'during', 'check-during', 'after', 'check-after', 'tabletop', 'retro'])
  const tabletop = e.steps.find((s) => s.stepId === 'tabletop')
  assert.equal(tabletop.required, true, 'taking part is what the certificate records')
  assert.deepEqual([tabletop.exercise.template, tabletop.exercise.mode, tabletop.exercise.injects.length], ['incident-tabletop', 'live', 4])
  assert.deepEqual(tabletop.exercise.roles, ['Incident lead', 'Communications', 'Legal', 'Engineering'])
  assert.equal(secrets.exercises.tabletop.template, 'incident-tabletop')
  assert.equal(secrets.exercises.retro.template, 'retro')
  const published = JSON.stringify(content)
  for (const inject of secrets.exercises.tabletop.injects) assert.ok(!published.includes(inject.text), 'an inject stays on the server')
  assert.ok(!published.includes('partly corrupted'))
  assert.equal(e.course.recertMonths, 12)
  assert.match(e.course.badge.criteria, /took part in a live ransomware tabletop/)
  // the pre-reads: the breach story and CSF decks and the solo course, by library slug (a self-hosted copy links its own)
  assert.deepEqual(LIBRARY_COURSE_PRE_READS[RW].map((r) => r.slug), ['lapsus-how-a-breach-happens', 'nist-csf-2-in-10-minutes', IR])
  assert.ok(e.script.steps.find((s) => s.id === 'ch-prepare').body.includes('How a breach happens'))
})

test('badge standards: certificate of completion wording, "relevant to" alignments copied from the source, attribution, en-US', () => {
  for (const e of BOTH) {
    const b = CATALOG_COURSE_BADGES[e.slug]
    assert.equal(b.language, 'en-US')
    assert.ok(b.alignment.length >= 1 && b.alignment.length <= 10)
    for (const a of b.alignment) {
      assert.equal(a.targetFramework, 'NIST Cybersecurity Framework 2.0')
      assert.match(a.targetCode, /^(GV|ID|PR|DE|RS|RC)\.[A-Z]{2}(-\d\d)?$/)
      assert.match(a.targetUrl, /^https:\/\//)
    }
    assert.deepEqual(b.basedOn.map((x) => [x.url, x.license]), [['https://doi.org/10.6028/NIST.SP.800-61r3', 'public domain (a work of the US government)']])
    // the one disclaimer aside, nothing claims a third party's approval
    const words = [e.title, e.course.badge.name, e.course.badge.criteria, e.description].join(' ').replace(/not affiliated with or endorsed by NIST/gi, '')
    assert.doesNotMatch(words, /\b(official|accredited|certified by|endorsed by|approved by|licensed by|certification)\b/i)
    assert.match(e.description, /certificate of completion/)
    assert.ok(e.course.badge.criteria.length <= 300)
  }
})
