// Meaningful badges (feat/meaningful-badges, 2026-12-08): a complete course gives each practice check a hint (the gate's
// practice-hints warning), so the complete course here has one on each of its two checks.
// Public course quality gate (course-quality.mjs): every check the builder runs before Publish, each failing item with
// a fix hint. A small 10-minute course that passes everything is the baseline; each test breaks one rule and expects
// exactly that item to fail.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ERA_PALETTES } from '../web/app/imports/api/common/learn/course-script.mjs'
import { DISCLAIMER_TEXT } from '../web/app/imports/api/common/learn/course-policy.mjs'
import { scriptFromCourse } from '../web/app/imports/api/common/learn/course-script.mjs'
import { AI_2010_2026 } from '../web/app/imports/api/common/learn/library-courses/ai-2010-2026.mjs'
import { SECURITY_AWARENESS } from '../web/app/imports/api/common/learn/library-courses/security-awareness.mjs'
import { AI_LITERACY_AT_WORK } from '../web/app/imports/api/common/learn/library-courses/ai-literacy-at-work.mjs'
import { GIT_FOR_TEAMS } from '../web/app/imports/api/common/learn/library-courses/git-for-teams.mjs'
import { SECURE_YOUR_STARTUP } from '../web/app/imports/api/common/learn/library-courses/secure-your-startup.mjs'
import { THREAT_MODELING_AS_A_TEAM } from '../web/app/imports/api/common/learn/library-courses/threat-modeling-as-a-team.mjs'
import { PERSONAL_DATA_AT_WORK } from '../web/app/imports/api/common/learn/library-courses/personal-data-at-work.mjs'
import { ACCESSIBILITY_FOR_PRODUCT_TEAMS } from '../web/app/imports/api/common/learn/library-courses/accessibility-for-product-teams.mjs'
import { BACKPROP_FROM_SCRATCH } from '../web/app/imports/api/common/learn/library-courses/backprop-from-scratch.mjs'
import { GPT_FROM_SCRATCH } from '../web/app/imports/api/common/learn/library-courses/gpt-from-scratch.mjs'
import { TRANSFORMER_VISUALLY } from '../web/app/imports/api/common/learn/library-courses/transformer-visually.mjs'
import { TOKENIZER_FROM_SCRATCH } from '../web/app/imports/api/common/learn/library-courses/tokenizer-from-scratch.mjs'
import { BIGRAMS_TO_MLP } from '../web/app/imports/api/common/learn/library-courses/bigrams-to-mlp.mjs'
import { EVALS_FOR_LLM_APPS } from '../web/app/imports/api/common/learn/library-courses/evals-for-llm-apps.mjs'
import { CHECK_BEFORE_YOU_SHARE } from '../web/app/imports/api/common/learn/library-courses/check-before-you-share.mjs'
import { AGENTS_ON_YOUR_CANVAS } from '../web/app/imports/api/common/learn/library-courses/agents-on-your-canvas.mjs'
import { YOUR_FIRST_WEEK_HERE } from '../web/app/imports/api/common/learn/library-courses/your-first-week-here.mjs'
import { AI_2010_2026_CLASSIC, SECURITY_AWARENESS_CLASSIC } from './fixtures/classic-courses/index.mjs'
import {
  BETTER_THAN_COLUMN, COLUMN_KINDS, COLUMN_SHARE_MAX, FIT, LENGTH_MINIMUMS, QUALITY_LIMITS, RUBRIC_KEYS, RUN_MAX, TEACHES, VARIETY_MIN, cleanUrl,
  courseQuality, courseText, estimateMinutes, failingItems, fitPromptText, hasTracking, interactionItems, minhashSignature, registrableDomain,
  reputableShare, scriptArtifacts, scriptInteractions, signatureSimilarity, treeDepth, interactionSeverity, WAVE_A_KINDS,
} from '../web/app/imports/api/common/learn/course-quality.mjs'
import { BUILDER_KINDS } from '../web/app/server/learn/public-builder.mjs'

const NOW = Date.parse('2026-12-03T12:00:00Z')
const FRESH = '2026-12-03T09:00:00Z'
const art = (url, title, extra = {}) => ({ type: 'article', title, org: 'Example', date: '2020', url, check: title, verifiedAt: FRESH, ...extra })
const A = {
  arxiv: art('https://arxiv.org/abs/1706.03762', 'Attention is all you need', { type: 'paper' }),
  nature: art('https://www.nature.com/articles/nature14539', 'Deep learning'),
  nasa: art('https://www.nasa.gov/history/apollo', 'Apollo program'),
  wiki: art('https://en.wikipedia.org/wiki/Bread', 'Bread'),
  bbc: art('https://www.bbc.co.uk/news/science', 'Science news'),
}
const exhibit = (id, era, artifacts) => ({ id, kind: 'exhibit', era, title: `Moment ${id}`, pathStepId: `read-${id}`, when: '2020', hero: { scene: 'timeline', alt: 'A timeline' }, artifacts, whatChanged: `Something changed at ${id} that mattered to how people worked.`, whyItMattered: `It opened the way for what came after ${id}.` })

function baseScript() {
  return structuredClone({
    v: 1,
    courseId: 'bread-basics',
    eras: [
      { id: 'early', title: 'Early bread', span: 'before 1900', palette: { ...ERA_PALETTES.opening } },
      { id: 'modern', title: 'Modern bread', span: 'after 1900', palette: { ...ERA_PALETTES.deep } },
    ],
    steps: [
      { id: 'intro', kind: 'chapter', era: 'early', title: 'Welcome', pathStepId: 'overview', kicker: 'Start', headline: 'Bread in ten minutes', body: 'How flour, water and time became the loaf.' },
      exhibit('e1', 'early', [A.arxiv]),
      { id: 'p1', kind: 'poll', era: 'early', title: 'Your bread', interactionId: 'p1', teaches: 'stance', prompt: 'Do you bake?', options: ['Yes', 'No'] },
      exhibit('e2', 'early', [A.nature, A.wiki]),
      { id: 'c1', kind: 'check', era: 'early', title: 'Quick check', interactionId: 'c1', teaches: 'recall', hint: 'Think about what the yeast eats.', cites: [A.nature.url], question: { type: 'truefalse', prompt: 'Yeast makes dough rise.', answer: true } },
      { id: 'pr1', kind: 'predict', era: 'early', title: 'Predict', interactionId: 'pr1', teaches: 'decide', cites: [A.arxiv.url], prompt: 'What came next?', choices: ['Mills', 'Ovens'], answer: 'Mills', reveal: 'Mills came next.' },
      { id: 'k1', kind: 'eraCheck', era: 'early', title: 'Early check', pathStepId: 'check-early' },
      exhibit('e3', 'modern', [A.nasa]),
      { id: 'v0', kind: 'video', era: 'modern', title: 'Kneading, up close', media: { url: 'https://www.youtube.com/watch?v=M7lc1UVf-VE', title: 'Kneading', publisher: 'Example Bakery', credit: 'Example Bakery', seconds: 15, verifiedAt: FRESH } },
      { id: 'a1', kind: 'artifact', era: 'modern', title: 'Read this', artifact: A.bbc, reader: 'side' },
      { id: 'c2', kind: 'check', era: 'modern', title: 'Check two', interactionId: 'c2', teaches: 'recall', hint: 'One needs the other to exist first.', cites: [A.nasa.url], question: { type: 'single', prompt: 'Which came first?', choices: ['Sliced bread', 'Toasters'], answer: 'Toasters' } },
      { id: 'k2', kind: 'eraCheck', era: 'modern', title: 'Modern check', pathStepId: 'check-modern' },
      { id: 'end', kind: 'finale', era: 'modern', title: 'Done', headline: 'You know your bread' },
    ],
  })
}
const RUBRIC = { accuracy: 4, clarity: 4, depth: 3, engagement: 4, sources: 4 }
// What the two section checks' questions play (round 2 interaction items): an order and a match question are not
// column boards, so with the four column steps (poll, two checks, a prediction) columns are 4 of 10 (40%, the cap).
const ERA_CHECK_KINDS = { 'check-early': ['order', 'match', 'order'], 'check-modern': ['match', 'order', 'match'] }
const input = (over = {}) => ({ script: baseScript(), minutes: 10, eraCheckQuestions: { 'check-early': 3, 'check-modern': 3 }, eraCheckKinds: ERA_CHECK_KINDS, rubric: RUBRIC, now: NOW, ...over })
const failing = (result) => result.items.filter((i) => !i.pass).map((i) => i.id)
const itemOf = (result, id) => result.items.find((i) => i.id === id)

test('a complete 10-minute course passes every check', () => {
  const result = courseQuality(input())
  assert.deepEqual(failing(result), [])
  assert.equal(result.ok, true)
  assert.ok(result.estimateMinutes >= 7 && result.estimateMinutes <= 13, String(result.estimateMinutes))
  assert.equal(result.signature.length, 128)
  for (const id of ['schema', 'contrast', 'length', 'steps', 'exhibits', 'sections', 'era_checks', 'engagement', 'finale', 'interaction-variety', 'interaction-runs', 'column-share', 'interaction-fit', 'interaction-useful', 'exhibit_sources', 'cites', 'verified', 'time', 'links', 'duplicate_own', 'duplicate_other', 'size', 'rubric']) assert.ok(itemOf(result, id), id)
})

test('every failing item carries a fix hint; passing items do not', () => {
  const script = baseScript()
  script.steps = script.steps.slice(0, 3)
  const result = courseQuality(input({ script, rubric: null, minutes: 30 }))
  assert.equal(result.ok, false)
  for (const entry of result.items) {
    if (entry.pass) assert.equal(entry.fixHint, undefined, entry.id)
    else assert.ok(entry.fixHint && entry.fixHint.length > 5, entry.id)
  }
  assert.equal(failingItems(result)[0].severity, 'error')
})

test('schema problems and contrast are separate items', () => {
  const script = baseScript()
  script.eras[0].palette = { ...script.eras[0].palette, ink: '#2b2119' }
  assert.deepEqual(failing(courseQuality(input({ script }))), ['contrast'])
  const broken = baseScript()
  broken.steps[2].options = ['Only one']
  assert.deepEqual(failing(courseQuality(input({ script: broken }))), ['schema'])
})

test('minimums by length: 10/15/30 minutes need 12/18/30 steps, 3/4/7 exhibits, 2/3/4 sections', () => {
  assert.deepEqual(LENGTH_MINIMUMS, { 10: { steps: 12, exhibits: 3, sections: 2 }, 15: { steps: 18, exhibits: 4, sections: 3 }, 30: { steps: 30, exhibits: 7, sections: 4 } })
  const at15 = failing(courseQuality(input({ minutes: 15 })))
  for (const id of ['steps', 'exhibits', 'sections']) assert.ok(at15.includes(id), id)
  assert.ok(failing(courseQuality(input({ minutes: 12 }))).includes('length'))
})

test('each section needs a knowledge check of at least 3 questions', () => {
  assert.deepEqual(failing(courseQuality(input({ eraCheckQuestions: { 'check-early': 2, 'check-modern': 4 } }))), ['era_checks'])
  const script = baseScript()
  script.steps = script.steps.filter((s) => s.id !== 'k2')
  script.steps.splice(script.steps.length - 1, 0, { id: 'r1', kind: 'reflect', era: 'modern', title: 'Think', interactionId: 'r1', prompt: 'What surprised you?' })
  assert.ok(failing(courseQuality(input({ script }))).includes('era_checks'))
  // the count may come from the step itself when the server has no map
  const own = baseScript()
  own.steps.find((s) => s.id === 'k1').questionCount = 3
  own.steps.find((s) => s.id === 'k2').questions = [{}, {}, {}]
  assert.deepEqual(failing(courseQuality(input({ script: own, eraCheckQuestions: {} }))), [])
})

test('at least 2 polls, confidence checks or predictions, and a finale at the end', () => {
  const script = baseScript()
  script.steps = script.steps.filter((s) => s.id !== 'p1' && s.id !== 'cf1')
  script.steps.splice(2, 0, { id: 'r1', kind: 'reflect', era: 'early', title: 'Think', interactionId: 'r1', prompt: 'Why?' }, { id: 'r2', kind: 'reflect', era: 'modern', title: 'Think again', interactionId: 'r2', prompt: 'How?' })
  assert.ok(failing(courseQuality(input({ script }))).includes('engagement'))
  const noEnd = baseScript()
  // (a chapter: one more poll would be a fifth column question of eleven, over the 40% cap)
  noEnd.steps = noEnd.steps.slice(0, -1).concat([{ id: 'x1', kind: 'chapter', era: 'modern', title: 'Last', pathStepId: 'overview', kicker: 'More', headline: 'More bread', body: 'There is always more bread.' }])
  assert.deepEqual(failing(courseQuality(input({ script: noEnd }))), ['finale'])
})

test('every check and predict cites an artifact the course holds', () => {
  const script = baseScript()
  delete script.steps.find((s) => s.id === 'c1').cites
  script.steps.find((s) => s.id === 'pr1').cites = ['https://somewhere.else/x']
  const result = courseQuality(input({ script }))
  assert.deepEqual(failing(result), ['cites'])
  assert.match(itemOf(result, 'cites').detail, /c1, pr1/)
})

test('every artifact and video was verified within 24 hours (and not in the future)', () => {
  const old = baseScript()
  old.steps[1].artifacts[0] = { ...A.arxiv, verifiedAt: '2026-12-01T00:00:00Z' }
  assert.deepEqual(failing(courseQuality(input({ script: old }))), ['verified'])
  const missing = baseScript()
  delete missing.steps[1].artifacts[0].verifiedAt
  assert.deepEqual(failing(courseQuality(input({ script: missing }))), ['verified'])
  const future = baseScript()
  future.steps[1].artifacts[0] = { ...A.arxiv, verifiedAt: '2026-12-04T00:00:00Z' }
  assert.deepEqual(failing(courseQuality(input({ script: future }))), ['verified'])
  const video = baseScript()
  video.steps.splice(8, 0, { id: 'v1', kind: 'video', era: 'modern', title: 'Watch', media: { url: 'https://www.youtube.com/watch?v=aircAruvnKk', title: 'Neural networks', publisher: '3Blue1Brown', credit: '3Blue1Brown', seconds: 20 } })
  assert.ok(failing(courseQuality(input({ script: video }))).includes('verified'))
  video.steps[8].media.verifiedAt = FRESH
  assert.deepEqual(failing(courseQuality(input({ script: video }))), [])
})

test('the time estimate must be within 30% of the length', () => {
  const script = baseScript()
  script.steps.splice(8, 0, { id: 'v1', kind: 'video', era: 'modern', title: 'Long video', media: { url: 'https://www.youtube.com/watch?v=aircAruvnKk', title: 'Long', publisher: 'P', credit: 'P', seconds: 1200, verifiedAt: FRESH } })
  const result = courseQuality(input({ script }))
  assert.deepEqual(failing(result), ['time'])
  assert.match(itemOf(result, 'time').fixHint, /Trim/)
  assert.ok(estimateMinutes(script) > 13)
  assert.equal(QUALITY_LIMITS.timeTolerance, 0.3)
})

test('link hygiene: no shorteners, no tracking tags, no spam hosts, at most 2 artifacts per site unless allowlisted', () => {
  const short = baseScript()
  short.steps[9].artifact = { ...A.bbc, url: 'https://bit.ly/abc' }
  assert.deepEqual(failing(courseQuality(input({ script: short }))), ['links'])
  const tracked = baseScript()
  tracked.steps[9].artifact = { ...A.bbc, url: 'https://www.bbc.co.uk/news/science?utm_source=x&id=2' }
  assert.deepEqual(failing(courseQuality(input({ script: tracked }))), ['links'])
  const spam = baseScript()
  spam.steps[9].artifact = { ...A.bbc, url: 'https://pastebin.com/raw/abc' }
  assert.deepEqual(failing(courseQuality(input({ script: spam }))), ['links'])
  const crowded = baseScript()
  crowded.steps[1].artifacts = [A.arxiv, art('https://www.bbc.co.uk/a', 'A'), art('https://news.bbc.co.uk/b', 'B')]
  const result = courseQuality(input({ script: crowded }))
  assert.deepEqual(failing(result), ['links'])
  assert.match(itemOf(result, 'links').detail, /bbc\.co\.uk \(3\)/)
  const allowed = baseScript()
  allowed.steps[1].artifacts = [A.arxiv, art('https://arxiv.org/abs/1', 'One'), art('https://arxiv.org/abs/2', 'Two'), art('https://arxiv.org/abs/3', 'Three')]
  assert.deepEqual(failing(courseQuality(input({ script: allowed }))), [])
})

test('url helpers: tracking tags removed, registrable domains found', () => {
  assert.equal(cleanUrl('https://a.com/x?utm_source=n&utm_medium=e&id=3&ref=hn&aff=9#top'), 'https://a.com/x?id=3#top')
  assert.equal(cleanUrl('https://a.com/x?fbclid=1'), 'https://a.com/x')
  assert.equal(hasTracking('https://a.com/x?gclid=1'), true)
  assert.equal(hasTracking('https://a.com/x?id=1'), false)
  assert.equal(registrableDomain('https://en.wikipedia.org/wiki/X'), 'wikipedia.org')
  assert.equal(registrableDomain('https://news.bbc.co.uk/x'), 'bbc.co.uk')
  assert.equal(registrableDomain('https://www.health.gov.au/x'), 'health.gov.au')
  assert.equal(registrableDomain('not a url'), '')
})

test('sensitive topics need the disclaimer chapter and at least 60% reputable sources', () => {
  // the base course is 70% reputable (arxiv, nature, nasa.gov, half for Wikipedia; bbc not on the list)
  assert.deepEqual(failing(courseQuality(input({ sensitive: ['medical'] }))), ['disclaimer'])
  const weak = baseScript()
  weak.steps[0].body = `${DISCLAIMER_TEXT.medical} Talk to a doctor.`
  weak.steps[1].artifacts = [art('https://blog-one.example/a', 'A')]
  weak.steps[3].artifacts = [art('https://blog-two.example/b', 'B')]
  for (const step of weak.steps) if (step.cites) step.cites = [weak.steps[1].artifacts[0].url]
  assert.deepEqual(failing(courseQuality(input({ script: weak, sensitive: ['medical'] }))), ['reputable'])
  const script = baseScript()
  script.steps[0].body = `${DISCLAIMER_TEXT.medical} Talk to a doctor about your own health.`
  script.steps[9].artifact = art('https://www.cdc.gov/nutrition/', 'Nutrition')
  script.steps[1].artifacts = [A.arxiv, art('https://www.nih.gov/x', 'NIH page')]
  // arxiv (primary), nature (primary), wiki (half), nasa (.gov primary), cdc, nih → well over 60%
  assert.ok(reputableShare(script) >= 0.6)
  assert.deepEqual(failing(courseQuality(input({ script, sensitive: ['medical'] }))), [])
  assert.ok(failing(courseQuality(input({ script, sensitive: ['medical', 'legal'] }))).includes('disclaimer'))
  // a course with no sensitive kind has no disclaimer or reputable item
  assert.equal(itemOf(courseQuality(input()), 'disclaimer'), undefined)
})

test('MinHash: a copy of the author\'s own course is refused; of someone else\'s, only a warning', () => {
  const text = courseText(baseScript())
  assert.ok(text.includes('Bread in ten minutes'))
  assert.equal(signatureSimilarity(minhashSignature(text), minhashSignature(text)), 1)
  assert.ok(signatureSimilarity(minhashSignature(text), minhashSignature('A completely different course about volcanoes and plate tectonics and magma.')) < 0.2)
  assert.deepEqual(minhashSignature(''), [])
  assert.equal(signatureSimilarity([], []), 0)

  const own = courseQuality(input({ ownCourses: [{ id: 'mine', title: 'My bread', script: baseScript() }] }))
  assert.equal(own.ok, false)
  assert.deepEqual(failing(own), ['duplicate_own'])
  const other = courseQuality(input({ otherCourses: [{ id: 'theirs', title: 'Their bread', signature: minhashSignature(text) }] }))
  assert.equal(other.ok, true, 'a warning never blocks')
  assert.equal(itemOf(other, 'duplicate_other').severity, 'warn')
  assert.deepEqual(failing(other), ['duplicate_other'])
  // signatures are stable: the same text gives the same numbers on every run
  assert.deepEqual(minhashSignature('one two three four'), minhashSignature('one two three four'))
})

test('size cap: 240 KB of published script', () => {
  const script = baseScript()
  for (let i = 0; i < 400; i++) script.steps.splice(1, 0, { id: `big${i}`, kind: 'chapter', era: 'early', title: 'Filler', pathStepId: 'overview', headline: 'Filler', body: 'x'.repeat(690) })
  const result = courseQuality(input({ script }))
  assert.ok(failing(result).includes('size'))
  assert.equal(QUALITY_LIMITS.sizeBytes, 240 * 1024)
})

test('rubric: every score at least 3 and a mean of at least 3.5; unscored fails', () => {
  assert.deepEqual(RUBRIC_KEYS, ['accuracy', 'clarity', 'depth', 'engagement', 'sources'])
  assert.deepEqual(failing(courseQuality(input({ rubric: { ...RUBRIC, depth: 2 } }))), ['rubric'])
  assert.deepEqual(failing(courseQuality(input({ rubric: { accuracy: 3, clarity: 3, depth: 3, engagement: 4, sources: 4 } }))), ['rubric'])
  assert.deepEqual(failing(courseQuality(input({ rubric: { scores: { accuracy: 4, clarity: 3, depth: 4, engagement: 4, sources: 3 } } }))), [])
  const unscored = courseQuality(input({ rubric: null }))
  assert.equal(itemOf(unscored, 'rubric').detail, 'Not reviewed yet.')
  assert.ok(failing(courseQuality(input({ rubric: { accuracy: 9, clarity: 4, depth: 4, engagement: 4, sources: 4 } }))).includes('rubric'))
})

test('scriptArtifacts lists each url once; a non-script fails cleanly without throwing', () => {
  assert.equal(scriptArtifacts(baseScript()).length, 5)
  const result = courseQuality({ script: null, minutes: 10, now: NOW })
  assert.equal(result.ok, false)
  assert.ok(failing(result).includes('schema'))
})

test('links: https with a public host only, no addresses typed into the text, pictures from the course\'s own image set', () => {
  const insecure = baseScript()
  insecure.steps[9].artifact = art('http://plain.example.org/x', 'Plain')
  assert.ok(failing(courseQuality(input({ script: insecure }))).includes('links')) // the schema refuses http too
  const internal = baseScript()
  internal.steps[9].artifact = art('https://192.168.1.4/x', 'Router')
  assert.deepEqual(failing(courseQuality(input({ script: internal }))), ['links'])
  const typed = baseScript()
  typed.steps[0].body = 'Get 50% off flour at www.cheap-flour.example/deal today.'
  const result = courseQuality(input({ script: typed }))
  assert.deepEqual(failing(result), ['links'])
  assert.match(itemOf(result, 'links').detail, /cheap-flour/)
  const spamInChoice = baseScript()
  spamInChoice.steps[2].options = ['Yes', 'No, buy at bread.shop/now']
  assert.deepEqual(failing(courseQuality(input({ script: spamInChoice }))), ['links'])
  const hero = baseScript()
  hero.steps[1].hero = { ...hero.steps[1].hero, image: 'https://tracker.example.com/pixel.png' }
  assert.deepEqual(failing(courseQuality(input({ script: hero }))), ['links'])
  assert.deepEqual(failing(courseQuality(input({ script: hero, config: { imageHosts: ['tracker.example.com'] } }))), [])
})

test('a quote is checked like a source: stale or unchecked fails "verified"', () => {
  const quote = { text: 'The best bread takes time', by: 'A baker', source: 'https://www.nasa.gov/history/apollo', check: 'bread takes time' }
  const script = baseScript()
  script.steps[1].quote = { ...quote }
  assert.deepEqual(failing(courseQuality(input({ script }))), ['verified'])
  script.steps[1].quote.verifiedAt = FRESH
  assert.deepEqual(failing(courseQuality(input({ script }))), [])
})

test('the disclaimer must open a sensitive course (a chapter in the first three steps)', () => {
  const script = baseScript()
  script.steps[0].body = `${DISCLAIMER_TEXT.medical} Talk to a doctor about your own health.`
  script.steps[9].artifact = art('https://www.cdc.gov/nutrition/', 'Nutrition')
  script.steps[1].artifacts = [A.arxiv, art('https://www.nih.gov/x', 'NIH page')]
  assert.deepEqual(failing(courseQuality(input({ script, sensitive: ['medical'] }))), [])
  const late = structuredClone(script)
  late.steps[0].body = 'How flour, water and time became the loaf.'
  late.steps.splice(late.steps.length - 1, 0, { id: 'disc', kind: 'chapter', era: 'modern', title: 'Note', pathStepId: 'overview', kicker: 'Note', headline: 'Note', body: DISCLAIMER_TEXT.medical })
  assert.ok(failing(courseQuality(input({ script: late, sensitive: ['medical'] }))).includes('disclaimer'))
})

// ---- interactions (round 2 standing rule, owner 2026-12-04: "vary how this data is collected in a meaningful and fun
// way"): enough kinds, no runs of 3, columns capped at 40%, each kind fitting its concept and its data, something to keep

test('the FIT table is the design\'s exact mapping, every concept has a "better than a column" line for its kinds', () => {
  const kinds = Object.fromEntries(Object.entries(FIT).map(([concept, row]) => [concept, [...row.kinds]]))
  assert.deepEqual(kinds, {
    when: ['timeline'], 'how-much': ['estimate'], stance: ['spectrum', 'rank', 'quick-poll'], priority: ['rank'], 'is-a': ['tree'], flow: ['pipeline'],
    'leads-to': ['chain', 'scenario'], 'two-factors': ['riskmap'], spot: ['spot'], depends: ['dial'], decide: ['scenario', 'predict'],
    recall: ['check', 'timeline', 'chain'], reflect: ['reflect'],
  })
  assert.deepEqual(TEACHES, Object.keys(FIT))
  for (const row of Object.values(FIT)) for (const kind of row.kinds) assert.ok(BETTER_THAN_COLUMN[kind], kind)
  assert.deepEqual(VARIETY_MIN, { 10: 3, 15: 4, 30: 6 })
  assert.equal(RUN_MAX, 2)
  assert.equal(COLUMN_SHARE_MAX, 0.4)
  assert.deepEqual(COLUMN_KINDS, ['quick-poll', 'confidence-scale', 'predict', 'check', 'graded-sort'])
  const prompt = fitPromptText()
  for (const concept of TEACHES) assert.ok(prompt.includes(`${concept}: `), concept)
  assert.match(prompt, /3 kinds for 10 minutes, 4 kinds for 15 minutes, 6 kinds for 30 minutes/)
  assert.match(prompt, /never more than 2 steps of one kind in a row/)
  assert.match(prompt, /at most 40%/)
  assert.doesNotMatch(prompt, /[A-Z]{4,}/, 'lowercase prose, no placeholder tokens')
})

test('interactions are counted in order: answer steps, then each question of a section check', () => {
  const list = scriptInteractions(baseScript(), { eraCheckKinds: ERA_CHECK_KINDS })
  assert.deepEqual(list.map((e) => e.kind), ['quick-poll', 'check', 'predict', 'order', 'match', 'order', 'check', 'match', 'order', 'match'])
  assert.deepEqual(list.filter((e) => e.column).map((e) => e.where), ['p1', 'c1', 'pr1', 'c2'])
  assert.equal(list[3].where, 'k1 question 1')
  // a check's own questions are read when the server passes no kinds; a question of unknown type is left out
  const own = baseScript()
  own.steps.find((s) => s.id === 'k1').questions = [{ type: 'place' }, { type: 'mystery' }, { type: 'slot' }]
  assert.deepEqual(scriptInteractions(own).filter((e) => e.inCheck).map((e) => e.kind), ['timeline', 'pipeline'])
})

test('a run of 3 of the same kind fails, even with an exhibit between them; 2 in a row is fine', () => {
  const three = courseQuality(input({ eraCheckKinds: { ...ERA_CHECK_KINDS, 'check-early': ['order', 'order', 'order'] } }))
  assert.deepEqual(failing(three), ['interaction-runs'])
  assert.match(itemOf(three, 'interaction-runs').detail, /3 order in a row: k1 question 1, k1 question 2, k1 question 3/)
  assert.ok(itemOf(three, 'interaction-runs').fixHint)
  const two = courseQuality(input({ eraCheckKinds: { ...ERA_CHECK_KINDS, 'check-early': ['order', 'order', 'match'] } }))
  assert.equal(itemOf(two, 'interaction-runs').pass, true)
  // poll, exhibit, poll, poll: the exhibit takes no answer, so it does not break the run
  const polls = baseScript()
  for (const id of ['c1', 'pr1']) {
    const at = polls.steps.findIndex((s) => s.id === id)
    polls.steps[at] = { id, kind: 'poll', era: 'early', title: 'Poll', interactionId: id, teaches: 'stance', prompt: 'Which?', options: ['One', 'Two'] }
  }
  const result = courseQuality(input({ script: polls }))
  assert.ok(failing(result).includes('interaction-runs'))
  assert.match(itemOf(result, 'interaction-runs').detail, /3 quick-poll in a row: p1, c1, pr1/)
})

test('column share: 41% fails, 40% passes', () => {
  // 4 column steps + 3 column questions of 17 interactions = 41%
  const over = courseQuality(input({ eraCheckKinds: { 'check-early': ['order', 'single', 'match', 'order', 'truefalse', 'match'], 'check-modern': ['match', 'order', 'multi', 'order', 'match', 'order', 'match'] } }))
  assert.deepEqual(failing(over), ['column-share'])
  assert.equal(itemOf(over, 'column-share').detail, '7 of 17 (41%).')
  assert.match(itemOf(over, 'column-share').fixHint, /timeline, estimate, spectrum, ranking, tree or pipeline/)
  // 6 of 15 = 40%
  const at = courseQuality(input({ eraCheckKinds: { 'check-early': ['order', 'single', 'match', 'order', 'match'], 'check-modern': ['match', 'order', 'multi', 'order', 'match', 'order'] } }))
  assert.equal(itemOf(at, 'column-share').pass, true, itemOf(at, 'column-share').detail)
  assert.deepEqual(failing(at), [])
})

test('fit: a kind that does not teach the step\'s concept fails, and so does a step that names no concept', () => {
  const wrong = baseScript()
  wrong.steps.find((s) => s.id === 'p1').teaches = 'when'
  const result = courseQuality(input({ script: wrong }))
  assert.deepEqual(failing(result), ['interaction-fit'])
  assert.match(itemOf(result, 'interaction-fit').detail, /p1 teaches when, which a quick-poll does not; use timeline\./)
  const none = baseScript()
  delete none.steps.find((s) => s.id === 'c2').teaches
  assert.match(itemOf(courseQuality(input({ script: none })), 'interaction-fit').detail, /c2 \(check\) names no concept/)
  const unknown = baseScript()
  unknown.steps.find((s) => s.id === 'pr1').teaches = 'vibes'
  assert.match(itemOf(courseQuality(input({ script: unknown })), 'interaction-fit').detail, /pr1 teaches "vibes", which is not a concept/)
  // a confidence scale fits no concept any more: a spectrum (paired before and after) replaces it
  const scale = baseScript()
  scale.steps[8] = { id: 'cf1', kind: 'confidence', era: 'modern', title: 'How sure', interactionId: 'cf1', teaches: 'stance', prompt: 'How sure are you?', scale: 5, labels: ['Not sure', 'Very sure'] }
  assert.match(itemOf(courseQuality(input({ script: scale })), 'interaction-fit').detail, /cf1 teaches stance, which a confidence-scale does not; use spectrum or rank or quick-poll/)
  // a section check's question may name its concept; when it does, it is held to it
  const fit = interactionItems(baseScript(), { minutes: 10, eraCheckKinds: { ...ERA_CHECK_KINDS, 'check-early': [{ type: 'place', teaches: 'when' }, { type: 'match', teaches: 'is-a' }, 'order'] } })
  assert.match(fit.find((i) => i.id === 'interaction-fit').detail, /k1 question 2 teaches is-a, which a match does not; use tree\./)
})

// Round 2 step shapes (design section 3), good and bad. Checked through the interaction items alone: the script's own
// schema learns these kinds in the compiler unit.
const era = 'early'
const good = {
  timeline: { id: 'tl', kind: 'timeline', era, title: 'When', interactionId: 'tl', teaches: 'when', prompt: 'Place them', unit: 'year', range: [2010, 2016], chips: [{ id: 'a', label: 'AlexNet', at: 2012, factId: 'alexnet-f1' }, { id: 'b', label: 'AlphaGo', at: 2016, factId: 'alphago-f1' }] },
  estimate: { id: 'es', kind: 'estimate', era, title: 'How big', interactionId: 'es', teaches: 'how-much', prompt: 'How many?', scale: 'log', range: [1e8, 1e13], unit: 'parameters', mode: 'point', answer: 175e9, factId: 'gpt3-f1' },
  spectrum: { id: 'sp', kind: 'spectrum', era, title: 'Where', interactionId: 'sp', teaches: 'stance', prompt: 'Hold back or share?', labels: ['Hold back', 'Share right away'] },
  rank: { id: 'rk', kind: 'rank', era, title: 'Rank', interactionId: 'rk', teaches: 'priority', prompt: 'What first?', items: ['Report', 'Reset password', 'Tell your team'] },
  tree: { id: 'tr', kind: 'tree', era, title: 'Kinds', interactionId: 'tr', teaches: 'is-a', prompt: 'Sort', root: 'social', parents: [{ id: 'phishing', label: 'Phishing' }, { id: 'vishing', label: 'Vishing' }], cards: [{ id: 'email', label: 'Email', under: 'phishing' }, { id: 'call', label: 'Phone call', under: 'vishing' }] },
  pipeline: { id: 'pl', kind: 'pipeline', era, title: 'Flow', interactionId: 'pl', teaches: 'flow', prompt: 'Assemble', slots: [{ id: 's1', caption: 'one' }, { id: 's2', caption: 'two' }, { id: 's3', caption: 'three' }], pieces: [{ id: 'p1', label: 'Text', slot: 's1' }, { id: 'p2', label: 'Pre-train', slot: 's2' }, { id: 'p3', label: 'Use', slot: 's3' }, { id: 'p4', label: 'Decoy', slot: null }] },
}
// wave B kinds, bare: each fails its data check (good data for them comes with their boards)
const bare = {}
for (const kind of ['chain', 'riskmap', 'spot', 'dial', 'scenario']) bare[kind] = { id: kind.slice(0, 2), kind, era, title: kind, interactionId: kind, teaches: Object.keys(FIT).find((c) => FIT[c].kinds.includes(kind)), prompt: 'Try it' }
const fitOf = (step) => interactionItems({ steps: [step] }, { minutes: 10 }).find((i) => i.id === 'interaction-fit')

test('data fit: each round 2 kind passes with good data', () => {
  for (const [kind, step] of Object.entries(good)) assert.equal(fitOf(step).pass, true, `${kind}: ${fitOf(step).detail}`)
  assert.equal(treeDepth(good.tree), 2)
})

test('data fit: each kind fails on a bad example, with a sentence that says why', () => {
  const bad = (kind, change, pattern) => {
    const step = structuredClone(good[kind] ?? bare[kind])
    change(step)
    const item = fitOf(step)
    assert.equal(item.pass, false, kind)
    assert.match(item.detail, pattern, kind)
  }
  bad('timeline', (s) => { s.chips.forEach((c) => { c.at = 2012 }) }, /all share one date/)
  bad('timeline', (s) => { delete s.chips[1].factId }, /needs a source/)
  bad('timeline', (s) => { s.chips[0].at = 2030 }, /inside the range/)
  bad('estimate', (s) => { s.answer = 1e13 }, /at an end of the range/)
  bad('estimate', (s) => { s.range = [0, 1e13] }, /log scale starts above zero/)
  bad('estimate', (s) => { delete s.unit }, /names its unit/)
  bad('estimate', (s) => { delete s.factId }, /needs a source/)
  bad('spectrum', (s) => { s.labels = ['Hold back'] }, /names its two ends/)
  bad('rank', (s) => { s.items = ['A', 'B'] }, /three or more items/)
  bad('rank', (s) => { s.items = ['A', 'A', 'B'] }, /all different/)
  bad('tree', (s) => { s.cards.forEach((c) => { delete c.under }); s.parents = [] }, /at least two levels/)
  bad('pipeline', (s) => { s.slots = s.slots.slice(0, 2) }, /three or more slots/)
  bad('pipeline', (s) => { s.pieces[3].slot = 's1' }, /exactly one piece/)
  bad('chain', () => {}, /three or more links/)
  bad('riskmap', () => {}, /names both of its axes/)
  bad('spot', () => {}, /three or more regions/)
  bad('dial', () => {}, /exp, linear, step or table/)
  bad('scenario', () => {}, /three or more stations/)
})

test('variety: a 10-minute course needs 3 kinds, 15 needs 4, a library course 6', () => {
  const plainChecks = { 'check-early': ['single', 'truefalse', 'single'], 'check-modern': ['single', 'multi', 'single'] }
  const items = interactionItems(baseScript(), { minutes: 10, eraCheckKinds: plainChecks })
  assert.equal(items.find((i) => i.id === 'interaction-variety').pass, true, 'quick-poll, check, predict')
  const few = baseScript()
  few.steps = few.steps.filter((s) => !['p1', 'pr1'].includes(s.id))
  const narrow = courseQuality(input({ script: few, eraCheckKinds: plainChecks }))
  assert.ok(failing(narrow).includes('interaction-variety'))
  assert.equal(itemOf(narrow, 'interaction-variety').detail, '1 kind: check.')
  // the base course has 5 kinds: enough for 15 minutes, not for a library course; a reflection makes the sixth
  const variety = (script, over) => interactionItems(script, { eraCheckKinds: ERA_CHECK_KINDS, ...over }).find((i) => i.id === 'interaction-variety')
  assert.equal(variety(baseScript(), { minutes: 15 }).pass, true)
  assert.equal(variety(baseScript(), { library: true }).pass, false)
  assert.equal(variety(baseScript(), { library: true }).label, 'At least 6 kinds of interaction')
  const six = baseScript()
  six.steps.splice(8, 0, { id: 'rf1', kind: 'reflect', era: 'modern', title: 'Think back', interactionId: 'rf1', teaches: 'reflect', prompt: 'Which change surprised you?' })
  assert.equal(variety(six, { library: true }).pass, true)
})

test('useful: a course of 15 minutes or more leaves something to keep (a warning, never a block)', () => {
  const useful = (script, minutes) => interactionItems(script, { minutes, eraCheckKinds: ERA_CHECK_KINDS }).find((i) => i.id === 'interaction-useful')
  assert.equal(useful(baseScript(), 10).pass, true)
  const at15 = useful(baseScript(), 15)
  assert.equal(at15.pass, false)
  assert.equal(at15.severity, 'warn')
  assert.match(at15.fixHint, /toRetro/)
  const retro = baseScript()
  retro.steps.splice(8, 0, { id: 'rf1', kind: 'reflect', era: 'modern', title: 'Think back', interactionId: 'rf1', teaches: 'reflect', prompt: 'Which change surprised you?' })
  assert.equal(useful(retro, 15).pass, false, 'a private reflection stays private')
  retro.steps[8].toRetro = true
  assert.equal(useful(retro, 15).pass, true, 'one carried into the retro is kept')
  assert.equal(useful({ steps: [good.spectrum] }, 30).pass, true)
  assert.equal(useful({ steps: [good.rank] }, 30).pass, true, 'an ungraded ranking the class agrees on')
  assert.equal(useful({ steps: [{ ...good.rank, answer: ['Report'] }] }, 30).pass, false, 'a graded ranking is a test, not a keepsake')
})

test('a varied round 2 course passes every interaction item', () => {
  const steps = [good.spectrum, good.timeline, good.estimate, good.rank, good.tree, good.pipeline,
    { id: 'c9', kind: 'check', era, title: 'Check', interactionId: 'c9', teaches: 'recall', question: { type: 'single', prompt: 'Which?', choices: ['A', 'B'], answer: 'A' } },
    { id: 'r9', kind: 'reflect', era, title: 'Reflect', interactionId: 'r9', teaches: 'reflect', prompt: 'What now?', toRetro: true }]
  const items = interactionItems({ steps }, { library: true })
  assert.deepEqual(items.filter((i) => !i.pass).map((i) => i.id), [])
})

// The library courses as they were (frozen classic fixtures) are column courses and fail the new items; their round 2
// reworks (A6, A7, the live library courses) pass every one of them.
const checkKinds = (entry) => Object.fromEntries(entry.steps.filter((s) => s.kind === 'check').map((s) => [s.stepId, s.questions.map((q) => q.type)]))
const checkCounts = (entry) => Object.fromEntries(entry.steps.filter((s) => s.kind === 'check').map((s) => [s.stepId, s.questions.length]))

test('the classic AI 2010-2026 script (before its rework) fails the interaction items (column share, fit)', () => {
  const AI = AI_2010_2026_CLASSIC
  const result = courseQuality({ script: AI.script, minutes: AI.course.minutes, library: true, eraCheckQuestions: checkCounts(AI), eraCheckKinds: checkKinds(AI), now: NOW })
  const failed = failing(result)
  assert.equal(result.ok, false)
  for (const id of ['column-share', 'interaction-fit']) assert.ok(failed.includes(id), `${id}: ${failed}`)
  assert.match(itemOf(result, 'column-share').detail, /^\d+ of \d+ \(\d+%\)\.$/)
  assert.match(itemOf(result, 'interaction-fit').detail, /q-start-confidence \(confidence-scale\) names no concept/)
})

test('the security awareness course as it walked (the default script) fails variety and column share', () => {
  const SEC = SECURITY_AWARENESS_CLASSIC
  const script = scriptFromCourse(SEC)
  const result = courseQuality({ script, minutes: SEC.course.minutes, library: true, eraCheckQuestions: checkCounts(SEC), eraCheckKinds: checkKinds(SEC), now: NOW })
  const failed = failing(result)
  for (const id of ['interaction-variety', 'column-share']) assert.ok(failed.includes(id), `${id}: ${failed}`)
})

test('the reworked library courses (A6, A7) and the catalog courses (E1, C-A1, B1, G1, F1, G2, the deep AI track, the 2026-12-08 additions) pass every interaction item: 6 kinds or more, no run of 3, columns at most 40%, each fitting its concept, something to keep', () => {
  const INTERACTION_ITEMS = ['interaction-variety', 'interaction-runs', 'column-share', 'interaction-fit', 'interaction-useful']
  for (const entry of [AI_2010_2026, SECURITY_AWARENESS, AI_LITERACY_AT_WORK, GIT_FOR_TEAMS, SECURE_YOUR_STARTUP, THREAT_MODELING_AS_A_TEAM, PERSONAL_DATA_AT_WORK, ACCESSIBILITY_FOR_PRODUCT_TEAMS, BACKPROP_FROM_SCRATCH, GPT_FROM_SCRATCH, TRANSFORMER_VISUALLY, TOKENIZER_FROM_SCRATCH, BIGRAMS_TO_MLP, EVALS_FOR_LLM_APPS, CHECK_BEFORE_YOU_SHARE, AGENTS_ON_YOUR_CANVAS, YOUR_FIRST_WEEK_HERE]) {
    const result = courseQuality({ script: entry.script, minutes: entry.course.minutes, library: true, eraCheckQuestions: checkCounts(entry), eraCheckKinds: checkKinds(entry), now: NOW })
    for (const id of INTERACTION_ITEMS) assert.equal(itemOf(result, id).pass, true, `${entry.slug} ${id}: ${itemOf(result, id).detail}`)
    assert.ok(Number(/^(\d+) kinds/.exec(itemOf(result, 'interaction-variety').detail)[1]) >= 7, entry.slug)
    const [columns, of] = /^(\d+) of (\d+)/.exec(itemOf(result, 'column-share').detail).slice(1).map(Number)
    assert.ok(columns / of <= 0.4 && columns / of >= 0.3, `${entry.slug}: ${columns} of ${of}`)
    // the schema and the engagement items pass too (the other items are about public courses: length, freshness, rubric)
    for (const id of ['schema', 'contrast', 'engagement', 'finale', 'exhibit_sources', 'era_checks']) assert.equal(itemOf(result, id)?.pass, true, `${entry.slug} ${id}: ${itemOf(result, id)?.detail}`)
  }
})

test('a course maker that cannot make the wave A kinds yet: the interaction items are warnings that say so, never a block', () => {
  assert.deepEqual(WAVE_A_KINDS, ['timeline', 'estimate', 'spectrum', 'rank', 'tree', 'pipeline'])
  assert.equal(interactionSeverity(undefined), 'error', 'a library or hand-written script')
  assert.equal(interactionSeverity([...WAVE_A_KINDS, 'check']), 'error')
  // a maker of the classic kinds only (the public builder before its draft tool learned round 2)
  const CLASSIC = ['check', 'confidence-scale', 'predict', 'quick-poll', 'reflect']
  assert.equal(interactionSeverity(CLASSIC), 'warn')
  // the public builder's draft tool now makes every wave A kind (and their section questions): held to the items
  for (const kind of [...WAVE_A_KINDS, ...CLASSIC]) assert.ok(BUILDER_KINDS.includes(kind), kind)
  assert.equal(interactionSeverity(BUILDER_KINDS), 'error')
  const plainChecks = { 'check-early': ['single', 'single', 'single'], 'check-modern': ['single', 'single', 'single'] }
  const strict = courseQuality(input({ eraCheckKinds: plainChecks }))
  assert.equal(strict.ok, false)
  assert.ok(failing(strict).includes('column-share'))
  assert.equal(courseQuality(input({ eraCheckKinds: plainChecks, producerKinds: BUILDER_KINDS })).ok, false, 'the builder\'s courses are held to them now')
  const builder = courseQuality(input({ eraCheckKinds: plainChecks, producerKinds: CLASSIC }))
  assert.equal(builder.ok, true)
  for (const id of ['column-share', 'interaction-runs']) {
    assert.equal(itemOf(builder, id).severity, 'warn', id)
    assert.match(itemOf(builder, id).detail, /A warning until this course builder can make timelines/, id)
  }
})
