// Public course quality gate (course-quality.mjs): every check the builder runs before Publish, each failing item with
// a fix hint. A small 10-minute course that passes everything is the baseline; each test breaks one rule and expects
// exactly that item to fail.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ERA_PALETTES } from '../web/app/imports/api/common/learn/course-script.mjs'
import { DISCLAIMER_TEXT } from '../web/app/imports/api/common/learn/course-policy.mjs'
import {
  LENGTH_MINIMUMS, QUALITY_LIMITS, RUBRIC_KEYS, cleanUrl, courseQuality, courseText, estimateMinutes, failingItems, hasTracking,
  minhashSignature, registrableDomain, reputableShare, scriptArtifacts, signatureSimilarity,
} from '../web/app/imports/api/common/learn/course-quality.mjs'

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
      { id: 'p1', kind: 'poll', era: 'early', title: 'Your bread', interactionId: 'p1', prompt: 'Do you bake?', options: ['Yes', 'No'] },
      exhibit('e2', 'early', [A.nature, A.wiki]),
      { id: 'c1', kind: 'check', era: 'early', title: 'Quick check', interactionId: 'c1', cites: [A.nature.url], question: { type: 'truefalse', prompt: 'Yeast makes dough rise.', answer: true } },
      { id: 'pr1', kind: 'predict', era: 'early', title: 'Predict', interactionId: 'pr1', cites: [A.arxiv.url], prompt: 'What came next?', choices: ['Mills', 'Ovens'], answer: 'Mills', reveal: 'Mills came next.' },
      { id: 'k1', kind: 'eraCheck', era: 'early', title: 'Early check', pathStepId: 'check-early' },
      exhibit('e3', 'modern', [A.nasa]),
      { id: 'cf1', kind: 'confidence', era: 'modern', title: 'How sure', interactionId: 'cf1', prompt: 'How sure are you?', scale: 5, labels: ['Not sure', 'Very sure'] },
      { id: 'a1', kind: 'artifact', era: 'modern', title: 'Read this', artifact: A.bbc, reader: 'side' },
      { id: 'c2', kind: 'check', era: 'modern', title: 'Check two', interactionId: 'c2', cites: [A.nasa.url], question: { type: 'single', prompt: 'Which came first?', choices: ['Sliced bread', 'Toasters'], answer: 'Toasters' } },
      { id: 'k2', kind: 'eraCheck', era: 'modern', title: 'Modern check', pathStepId: 'check-modern' },
      { id: 'end', kind: 'finale', era: 'modern', title: 'Done', headline: 'You know your bread' },
    ],
  })
}
const RUBRIC = { accuracy: 4, clarity: 4, depth: 3, engagement: 4, sources: 4 }
const input = (over = {}) => ({ script: baseScript(), minutes: 10, eraCheckQuestions: { 'check-early': 3, 'check-modern': 3 }, rubric: RUBRIC, now: NOW, ...over })
const failing = (result) => result.items.filter((i) => !i.pass).map((i) => i.id)
const itemOf = (result, id) => result.items.find((i) => i.id === id)

test('a complete 10-minute course passes every check', () => {
  const result = courseQuality(input())
  assert.deepEqual(failing(result), [])
  assert.equal(result.ok, true)
  assert.ok(result.estimateMinutes >= 7 && result.estimateMinutes <= 13, String(result.estimateMinutes))
  assert.equal(result.signature.length, 128)
  for (const id of ['schema', 'contrast', 'length', 'steps', 'exhibits', 'sections', 'era_checks', 'engagement', 'finale', 'exhibit_sources', 'cites', 'verified', 'time', 'links', 'duplicate_own', 'duplicate_other', 'size', 'rubric']) assert.ok(itemOf(result, id), id)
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
  noEnd.steps = noEnd.steps.slice(0, -1).concat([{ id: 'x1', kind: 'poll', era: 'modern', title: 'Last', interactionId: 'x1', prompt: 'More?', options: ['Yes', 'No'] }])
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
