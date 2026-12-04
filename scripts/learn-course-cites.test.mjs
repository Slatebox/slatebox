// Sources in public courses (public courses u02, kept on the course-slate design): the cites a course's checks and
// predictions carry (validateScript's requireCites gate) and cleanScript keeping only the addresses source-verify
// confirmed. The u02 component step itself is gone: on a course slate every board is a native smart component the
// compiler draws (compileCourse), so there is no separate component renderer.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { coursePackContent } from '../web/app/server/learn/course-pack.mjs'
import { artifactUrls, cleanScript, scriptFromCourse, splitScript, validateScript } from '../web/app/imports/api/common/learn/course-script.mjs'
import { compileCourse } from '../web/app/imports/api/common/learn/course-compile.mjs'

const AI = LIBRARY_COURSES.find((entry) => entry.slug === 'ai-2010-2026')
const pathOf = (entry) => coursePackContent(entry).content.course
const PAPER = 'https://arxiv.org/abs/1706.03762'

/** The AI course's default script with a cited check (and any extra steps) before its first era check. */
function scriptWith(extra = []) {
  const base = scriptFromCourse(AI)
  const cited = { id: 'q-cited', kind: 'check', era: 'era-2', title: 'Check', interactionId: 'check-cited', question: { type: 'single', prompt: 'What did the transformer paper rest on?', choices: ['Attention', 'Recurrence'], answer: 'Attention' }, cites: [PAPER] }
  const paper = { id: 'a-paper', kind: 'artifact', era: 'era-2', title: 'The transformer paper', reader: 'side', artifact: { type: 'paper', title: 'Attention Is All You Need', authors: 'Vaswani et al.', date: '2017-06', url: PAPER, check: 'based solely on attention mechanisms' } }
  const at = base.steps.findIndex((s) => s.kind === 'eraCheck')
  return { ...base, steps: [...base.steps.slice(0, at), paper, cited, ...extra, ...base.steps.slice(at)] }
}

test('cites name artifacts of the course; a public course must cite on every predict and check', () => {
  assert.ok(artifactUrls(scriptWith()).includes(PAPER))
  assert.ok(artifactUrls(scriptWith()).every((u) => u.startsWith('https://')))
  const script = scriptWith()
  script.steps.find((s) => s.id === 'q-cited').cites = ['https://example.org/not-in-the-course']
  assert.ok(validateScript(script, pathOf(AI)).problems.some((p) => p.code === 'cite_unknown'))
  script.steps.find((s) => s.id === 'q-cited').cites = []
  assert.ok(validateScript(script, pathOf(AI)).problems.some((p) => p.code === 'cites'))
  script.steps.find((s) => s.id === 'q-cited').cites = [PAPER.replace('https:', 'http:')]
  assert.ok(validateScript(script, pathOf(AI)).problems.some((p) => p.code === 'cites'), 'https only')
  // the gate: a predict without cites is refused only when asked
  const uncited = scriptWith([{ id: 'pr-x', kind: 'predict', era: 'era-1', title: 'Predict', interactionId: 'pr-x', prompt: 'Guess', choices: ['A', 'B'], answer: 'A', reveal: 'It was A.' }])
  assert.deepEqual(validateScript(uncited, pathOf(AI)).problems, [])
  const gated = validateScript(uncited, pathOf(AI), { requireCites: true }).problems
  assert.deepEqual(gated.map((p) => [p.code, p.stepId]), [['cites_required', 'pr-x']])
  assert.ok(!validateScript(scriptWith([]), pathOf(AI), { requireCites: true }).problems.some((p) => p.stepId === 'q-cited'), 'the cited check passes the gate')
})

test('splitScript publishes the cites (sources are public) and keeps the answer secret', () => {
  const { script, secrets } = splitScript(scriptWith())
  assert.deepEqual(script.steps.find((s) => s.id === 'q-cited').cites, [PAPER])
  assert.equal(script.steps.find((s) => s.id === 'q-cited').question.answer, undefined)
  assert.deepEqual(secrets['check-cited'], { kind: 'check', type: 'single', answer: 0 })
})

test('a cited script still compiles to slates: cites never block compileCourse and never reach the keys', () => {
  const compiled = compileCourse(scriptWith(), { path: AI.steps })
  assert.ok(Array.isArray(compiled.slates) && compiled.slates.length >= 1)
  assert.ok(!JSON.stringify(compiled.keys || {}).includes(PAPER))
})

test('cleanScript takes out every address that is not a verified artifact, and says what went', () => {
  const ok = 'https://www.nobelprize.org/prizes/chemistry/2024/summary/'
  const bad = 'https://made-up.example/paper'
  const script = {
    v: 1, courseId: 'c', type: {}, eras: [{ id: 'e', title: 'E', palette: {} }],
    steps: [
      { id: 'x1', kind: 'exhibit', era: 'e', title: 'Mixed', artifacts: [{ type: 'record', title: 'Prize', org: 'Nobel', date: '2024', url: ok, check: 'x' }, { type: 'paper', title: 'Fake', authors: 'A', date: '2024', url: bad, check: 'y' }], quote: { text: 'Said', by: 'A', source: bad, check: 's' }, whatChanged: `Read more at ${bad}. And at ${ok}.`, whyItMattered: 'It mattered.', hero: { scene: 'science-lab', image: 'https://cdn.example/x.png', alt: 'Lab' } },
      { id: 'x2', kind: 'exhibit', era: 'e', title: 'All fake', artifacts: [{ type: 'paper', title: 'Fake', authors: 'A', date: '2024', url: bad, check: 'y' }] },
      { id: 'a1', kind: 'artifact', era: 'e', title: 'Fake source', artifact: { type: 'page', title: 'Fake', org: 'A', date: '2024', url: bad, check: 'z' } },
      { id: 'v1', kind: 'video', era: 'e', title: 'Video', media: { url: 'https://www.youtube.com/watch?v=WXuK6gekU1Y', title: 'T', publisher: 'P', credit: 'P' } },
      { id: 'q1', kind: 'check', era: 'e', title: 'Check', interactionId: 'q1', question: { type: 'truefalse', prompt: `True? See ${bad}`, answer: true }, cites: [ok, bad] },
      { id: 'q2', kind: 'predict', era: 'e', title: 'Predict', interactionId: 'q2', prompt: 'Guess', choices: ['A', 'B'], answer: 'A', reveal: 'A', cites: [bad] },
      { id: 'c1', kind: 'chapter', era: 'e', title: 'Chapter', headline: 'Hi', credits: [{ what: 'Art', who: 'Me', license: 'CC0', url: bad }], hero: { image: '/images/ours.png', alt: 'Ours' } },
    ],
  }
  const before = structuredClone(script)
  const { script: out, dropped } = cleanScript(script, [ok, { url: 'https://www.youtube.com/watch?v=WXuK6gekU1Y' }])
  assert.deepEqual(script, before, 'nothing changed in place')
  assert.deepEqual(out.steps.map((s) => s.id), ['x1', 'v1', 'q1', 'q2', 'c1'], 'an exhibit with no verified artifact and an unverified source step go')
  const x1 = out.steps[0]
  assert.deepEqual(x1.artifacts.map((a) => a.url), [ok])
  assert.equal(x1.quote, undefined)
  assert.equal(x1.whatChanged, `Read more at. And at ${ok}.`)
  assert.deepEqual(x1.hero, { scene: 'science-lab', alt: 'Lab' })
  assert.deepEqual(out.steps[2].cites, [ok])
  assert.equal(out.steps[2].question.prompt, 'True? See')
  assert.equal(out.steps[3].cites, undefined, 'no verified cite left: the field goes (the public gate then asks for one)')
  assert.equal(out.steps[4].credits, undefined)
  assert.equal(out.steps[4].hero.image, '/images/ours.png', 'our own image stays')
  const what = dropped.map((d) => `${d.stepId}:${d.what}`)
  for (const item of ['x1:artifact', 'x1:quote', 'x1:hero image', 'x1:address in text', 'x2:step', 'a1:step', 'q1:cite', 'q1:address in text', 'q2:cite', 'c1:credit']) assert.ok(what.includes(item), item)
  // a video that is not verified goes too
  assert.ok(!cleanScript(script, [ok]).script.steps.some((s) => s.id === 'v1'))
  // addresses in fields the kinds don't name, protocol-relative images, bare www. links and the script's own fields
  const sneaky = cleanScript({
    v: 1, courseId: 'c', url: bad, eras: [{ id: 'e', title: `Era www.spam.example/buy now`, palette: {} }],
    steps: [
      { id: 's1', kind: 'chapter', era: 'e', title: 'Chapter', headline: 'Hi', body: 'Visit www.spam.example/deal today.', hero: { scene: 'lab', image: '//spam.example/pixel.png', alt: 'x' }, link: { url: bad } },
      { id: 's2', kind: 'chapter', era: 'e', title: 'Chapter', headline: 'Hi', hero: { scene: 'lab', image: '/\\spam.example/pixel.png', alt: 'x' } },
      { id: 's3', kind: 'poll', era: 'e', title: 'Poll', interactionId: 'b', prompt: 'Pick', options: ['A', 'B'], extra: { cards: [{ id: 'c1', label: 'A peer-reviewed paper', url: bad, image: 'https://cdn.example/x.png' }] } },
      { id: 's4', kind: 'artifact', era: 'e', title: 'Fine', artifact: { type: 'record', title: 'Prize', org: 'Nobel', date: '2024', url: ok, check: 'x', source: bad } },
    ],
  }, [ok])
  assert.equal(sneaky.script.url, undefined, 'the script\'s own fields are cleaned too')
  assert.equal(sneaky.script.eras[0].title, 'Era now')
  const [s1, s2, s3, s4] = sneaky.script.steps
  assert.equal(s1.body, 'Visit today.')
  assert.deepEqual(s1.hero, { scene: 'lab', alt: 'x' }, '//host is another site, not our own path')
  assert.deepEqual(s1.link, {})
  assert.deepEqual(s2.hero, { scene: 'lab', alt: 'x' })
  assert.deepEqual(s3.extra.cards[0], { id: 'c1', label: 'A peer-reviewed paper' }, 'an address field nested anywhere goes')
  assert.equal(s4.artifact.url, ok)
  assert.equal(s4.artifact.source, undefined)
  // nothing verified: nothing with an address is left, and text without addresses stays as written
  const bare = cleanScript({ steps: [{ id: 'f', kind: 'finale', headline: 'Well  done', body: 'No links here.' }] }, [])
  assert.deepEqual(bare.script.steps[0], { id: 'f', kind: 'finale', headline: 'Well  done', body: 'No links here.' })
})

