// The deep AI track's language-model courses (owner 2026-12-06: double down on AI coursework): "Build a tokenizer from
// scratch" (minbpe) and "Bigrams to an MLP: build a name generator" (makemore), and the code cards they draw
// (lm-code.mjs). The same rules as the first deep AI courses (learn-catalog-ai-deep.test.mjs):
//
//   - both are published like the rest of the catalog: seeded on production, self-host and previews, in the AI topic,
//     on the camera journeys, and their scripts validate;
//   - the rights rules hold: MIT code only (its copyright line exactly as each LICENSE states it, minbpe's "Copyright
//     (c) 2024 Andrej" included), the full notice in the credits, the lectures embedded through YouTube's player and
//     starting at a chapter of their official description, no author or repository name in a title or badge name;
//   - every number a check or estimate asks for is the one the code, the README or UTF-8 gives (worked out here);
//   - every code card, fact, artifact, quote and video was confirmed live (scripts/fixtures/learn-course-sources.json);
//   - the quality gate: every interaction item and all seven canvas.* items pass.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import 'slateboxjs/workshops/behaviour'
import { parseMediaUrl } from 'slateboxjs/operations'
import { LIBRARY_COURSES, HELD_LIBRARY_COURSES, SEEDED_LIBRARY_COURSES, LIBRARY_COURSE_CATALOG } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { CATALOG_COURSE_BADGES, CATALOG_COURSE_RIGHTS } from '../web/app/imports/api/common/learn/library-courses/catalog-badges.mjs'
import { LIBRARY_COURSE_BADGES } from '../web/app/imports/api/common/learn/library-courses/badges.mjs'
import { MIT_NOTICE } from '../web/app/imports/api/common/learn/library-courses/ai-code.mjs'
import { LM_EXCERPTS, LM_LECTURES, MAKEMORE_COPYRIGHT, MINBPE_COPYRIGHT } from '../web/app/imports/api/common/learn/library-courses/lm-code.mjs'
import { CODE_LIMITS, validateScript } from '../web/app/imports/api/common/learn/course-script.mjs'
import { compileCourse } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { courseQuality, journeyItems } from '../web/app/imports/api/common/learn/course-quality.mjs'

const FIXTURE = JSON.parse(readFileSync(new URL('./fixtures/learn-course-sources.json', import.meta.url), 'utf8'))
const LM = ['tokenizer-from-scratch', 'bigrams-to-mlp']
const COPYRIGHT = { 'tokenizer-from-scratch': MINBPE_COPYRIGHT, 'bigrams-to-mlp': MAKEMORE_COPYRIGHT }
const entryOf = (slug) => LIBRARY_COURSES.find((e) => e.slug === slug)
const exhibitsOf = (entry) => entry.script.steps.filter((s) => s.kind === 'exhibit')
const checkOf = (slug, stepId) => entryOf(slug).steps.find((s) => s.stepId === stepId)
const stepOf = (slug, id) => entryOf(slug).script.steps.find((s) => s.id === id)

test('both courses are published like the rest of the catalog: seeded everywhere, in the AI topic, camera journeys on, scripts valid', () => {
  for (const slug of LM) {
    assert.ok(entryOf(slug), slug)
    assert.ok(!HELD_LIBRARY_COURSES.has(slug), slug)
    assert.ok(SEEDED_LIBRARY_COURSES.some((e) => e.slug === slug), slug)
    assert.equal(LIBRARY_COURSE_CATALOG[slug].topic, 'ai')
    assert.equal(entryOf(slug).script.camera, 2)
    assert.deepEqual(validateScript(entryOf(slug).script, { path: entryOf(slug).steps }).problems, [], slug)
    assert.equal(entryOf(slug).steps.filter((s) => s.kind === 'read').length, 7, `${slug}: seven lessons`)
    assert.equal(entryOf(slug).steps.filter((s) => s.kind === 'check').length, 7, `${slug}: a check per lesson`)
  }
})

test('rights: MIT code with its copyright line as each LICENSE states it, the full notice in the credits, nothing in a title', () => {
  for (const slug of LM) {
    const entry = entryOf(slug)
    for (const name of [entry.title, entry.course.title, entry.course.badge.name]) assert.doesNotMatch(name, /karpathy|zero to hero|minbpe|makemore|nanoGPT|micrograd/i, name)
    assert.match(entry.description, /Not affiliated with or endorsed by Andrej Karpathy\./)
    const cards = exhibitsOf(entry).filter((x) => x.code)
    assert.ok(cards.length >= 6, `${slug}: code cards on most lessons`)
    for (const x of cards) {
      assert.deepEqual([x.code.copyright, x.code.license], [COPYRIGHT[slug], 'MIT'], x.id)
      assert.ok(x.code.lines.length <= CODE_LIMITS.lines && x.code.lines.every((l) => l.length <= CODE_LIMITS.lineChars), x.id)
    }
    assert.ok(entry.script.credits.some((c) => c.license === 'MIT' && c.what.includes(COPYRIGHT[slug]) && c.what.includes(MIT_NOTICE)), `${slug}: the full MIT notice`)
    assert.equal(CATALOG_COURSE_RIGHTS[slug].codeLicense, 'MIT')
    assert.equal(CATALOG_COURSE_RIGHTS[slug].sources[0].licenseReadAt, '2026-12-06')
    assert.deepEqual(CATALOG_COURSE_BADGES[slug].basedOn.map((b) => b.license), ['MIT'])
    assert.equal(CATALOG_COURSE_BADGES[slug].alignment, undefined, `${slug}: no skills framework is named by the source`)
    assert.equal(LIBRARY_COURSE_BADGES[slug], CATALOG_COURSE_BADGES[slug], `${slug}: the certificate reads its standards`)
    // license-less sources are never cited or copied
    assert.doesNotMatch(JSON.stringify(entry), /github\.com\/karpathy\/ng-video-lecture|gist\.github\.com|build-nanogpt/)
  }
  // minbpe's LICENSE names "Andrej" only: copied exactly as written, never "corrected"
  assert.equal(MINBPE_COPYRIGHT, 'Copyright (c) 2024 Andrej')
})

test('every lecture segment is YouTube\'s own player, starting at a chapter of its official description and ending at one', () => {
  // chapter starts copied from each video's description (watch pages read 2026-12-06), in seconds
  const hms = (t) => t.split(':').map(Number).reduce((s, n) => s * 60 + n, 0)
  const CHAPTERS = {
    zduSFxRajkE: ['00:00:00', '00:05:50', '00:14:56', '00:18:15', '00:22:47', '00:23:50', '00:27:02', '00:28:35', '00:30:36', '00:34:58', '00:39:20', '00:42:47', '00:48:21', '00:57:36', '01:11:38', '01:14:59', '01:18:26', '01:25:28', '01:28:42', '01:43:27', '01:48:11', '01:49:58', '01:51:41', '02:10:20', '02:12:50'].map(hms),
    PaCmpygFfXo: ['00:00:00', '00:03:03', '00:06:24', '00:09:24', '00:12:45', '00:18:19', '00:20:54', '00:24:02', '00:36:17', '00:50:14', '01:00:50', '01:02:57', '01:05:26', '01:10:01', '01:13:53', '01:18:46', '01:26:17', '01:35:49', '01:38:36', '01:42:55', '01:47:49', '01:50:18', '01:54:31', '01:56:16'].map(hms),
    TCH_1BHY58I: ['00:00:00', '00:01:48', '00:09:03', '00:12:19', '00:18:35', '00:29:15', '00:29:53', '00:32:17', '00:32:49', '00:37:56', '00:41:25', '00:45:40', '00:53:20', '01:00:49', '01:05:27', '01:07:16', '01:11:46', '01:13:24', '01:14:55'].map(hms),
  }
  for (const slug of LM) {
    const videos = entryOf(slug).script.steps.filter((s) => s.kind === 'video')
    assert.equal(videos.length, 7, `${slug}: a segment per lesson`)
    for (const v of videos) {
      const { provider, id, start } = parseMediaUrl(v.media.url)
      assert.equal(provider, 'youtube')
      assert.equal(v.media.publisher, 'Andrej Karpathy')
      assert.ok(start > 0 && CHAPTERS[id].includes(start), `${v.id} starts at a chapter (${start})`)
      const end = hms(/to (\d:\d\d:\d\d)\.$/.exec(v.caption)[1])
      assert.ok(CHAPTERS[id].includes(end) && end > start, `${v.id} ends at a chapter (${end})`)
      assert.match(v.title, / · \d:\d\d:\d\d to \d:\d\d:\d\d$/, v.id)
      assert.ok(v.credits.some((c) => /embed/i.test(c.license)), v.id)
      assert.equal(v.media.verifiedAt, '2026-12-06')
    }
  }
  assert.equal(LM_LECTURES.tokenizer(350, 896).title, 'Let\'s build the GPT Tokenizer')
  assert.equal(LM_LECTURES.makemoreMlp(108, 1937).url, 'https://www.youtube.com/watch?v=TCH_1BHY58I&t=108')
})

test('no check opens on a board to drag: the first question of every check group is a classic one', () => {
  for (const slug of LM) for (const step of entryOf(slug).steps.filter((s) => s.kind === 'check')) assert.ok(['single', 'multi', 'truefalse', 'order', 'match'].includes(step.questions[0].type), `${slug} ${step.stepId}`)
})

test('the tokenizer course: every number is the one minbpe\'s algorithm and UTF-8 give, worked out here', () => {
  const utf8 = (s) => Buffer.byteLength(s, 'utf8')
  // BPE as minbpe's BasicTokenizer trains it: count pairs, take the most common (first seen on a tie), mint 256 + i
  const pairsOf = (ids) => { const counts = new Map(); for (let i = 0; i + 1 < ids.length; i++) { const k = `${ids[i]},${ids[i + 1]}`; counts.set(k, (counts.get(k) || 0) + 1) } return counts }
  const mergeIn = (ids, [a, b], idx) => { const out = []; for (let i = 0; i < ids.length; i++) { if (ids[i] === a && ids[i + 1] === b && i < ids.length - 1) { out.push(idx); i++ } else out.push(ids[i]) } return out }
  const train = (text, merges) => {
    let ids = [...Buffer.from(text, 'utf8')]
    const learned = []
    for (let i = 0; i < merges; i++) {
      const counts = pairsOf(ids)
      let best = null
      for (const [k, n] of counts) if (!best || n > best[1]) best = [k, n]
      const pair = best[0].split(',').map(Number)
      ids = mergeIn(ids, pair, 256 + i)
      learned.push({ pair, n: best[1] })
    }
    return { ids, learned }
  }
  const toy = train('aaabdaaabac', 3)
  assert.deepEqual(toy.ids, [258, 100, 258, 97, 99], 'the README\'s example')
  assert.deepEqual(toy.learned[0], { pair: [97, 97], n: 4 }, 'a then a, 4 times: the first merge')
  assert.equal(stepOf('tokenizer-from-scratch', 'q-predict-first-merge').answer, 'a then a')
  assert.deepEqual(mergeIn([1, 2, 3, 1, 2], [1, 2], 4), [4, 3, 4])
  assert.equal(checkOf('tokenizer-from-scratch', 'check-pairs').questions[1].answer, 3)
  assert.equal(checkOf('tokenizer-from-scratch', 'check-training').questions[1].answer, 32768 - 256)
  assert.equal(stepOf('tokenizer-from-scratch', 'q-gpt4-merges').answer, 100000 - 256)
  assert.equal(checkOf('tokenizer-from-scratch', 'check-split-and-special').questions[1].answer, 32768)
  // UTF-8: 5 Hangul syllables are 15 bytes; a character is 1 to 4 bytes; the match pairs each with its byte count
  assert.equal(stepOf('tokenizer-from-scratch', 'q-hangul-bytes').answer, utf8('안녕하세요'))
  assert.equal(checkOf('tokenizer-from-scratch', 'check-bytes').questions[1].answer, Math.max(...['a', 'é', '안', '😉'].map(utf8)))
  for (const { item, target } of checkOf('tokenizer-from-scratch', 'check-bytes').questions[2].pairs) assert.equal(`${utf8(item)} byte${utf8(item) === 1 ? '' : 's'}`, target, item)
  assert.equal(stepOf('tokenizer-from-scratch', 'x-bytes').beforeAfter.after, `[${[...Buffer.from('é', 'utf8')].join(', ')}]: two bytes`)
  // GPT-4's 12 tokens for the README's string, and the string's length in characters as the prompt says it
  assert.equal(stepOf('tokenizer-from-scratch', 'q-gpt4-count').answer, [15339, 4513, 12340, 30, 320, 31495, 230, 75265, 243, 92245, 16715, 57037].length)
  assert.match(stepOf('tokenizer-from-scratch', 'q-gpt4-count').prompt, new RegExp(`${[...'hello123!!!? (안녕하세요!) 😉'].length} characters`))
  assert.equal(checkOf('tokenizer-from-scratch', 'check-encode-decode').questions[1].answer, 4000 / 4)
  // the split tree: the GPT-4 pattern (its possessive quantifiers made plain for JavaScript) cuts the chunks as the
  // cards say; a merge never crosses a chunk
  const GPT4 = /'(?:[sdmtSDMT]|ll|ve|re|LL|VE|RE)|[^\r\n\p{L}\p{N}]?\p{L}+|\p{N}{1,3}| ?[^\s\p{L}\p{N}]+[\r\n]*|\s*[\r\n]|\s+(?!\S)|\s+/gu
  assert.deepEqual('hello123!!!?'.match(GPT4), ['hello', '123', '!!!?'])
  assert.deepEqual('hello1'.match(GPT4), ['hello', '1'])
  assert.deepEqual('123!'.match(GPT4), ['123', '!'])
  const tree = checkOf('tokenizer-from-scratch', 'check-why-tokens-matter').questions[2]
  assert.deepEqual(tree.cards.map((c) => c.under), ['same', 'apart', 'same', 'apart'])
})

test('the bigrams course: every number is the one makemore.py\'s shapes give, worked out here', () => {
  const V = 26 + 1 // the 26 lowercase letters of names.txt and the special 0 token (len(chars) + 1)
  assert.equal(checkOf('bigrams-to-mlp', 'check-one-name-per-line').questions[1].answer, V)
  assert.equal(checkOf('bigrams-to-mlp', 'check-bigrams').questions[1].answer, V * V)
  assert.ok(Math.abs(checkOf('bigrams-to-mlp', 'check-loss').questions[1].answer - Math.log(V)) < 0.01, 'ln 27')
  // the MLP at the defaults on names.txt: block_size = longest name (15) + 1; embeddings vocab_size + 1 rows
  const E = 64, H = 64, B = 15 + 1
  const linear = (i, o) => i * o + o
  const mlp = (V + 1) * E + linear(B * E, H) + linear(H, V)
  assert.equal(mlp, 69147)
  assert.equal(checkOf('bigrams-to-mlp', 'check-embeddings-mlp').questions[1].answer, mlp)
  assert.equal(stepOf('bigrams-to-mlp', 'q-table-explodes').answer, V ** 3 * V)
  // the test split: min(1000, 10% of 32,033 names)
  assert.equal(checkOf('bigrams-to-mlp', 'check-train-and-split').questions[1].answer, Math.min(1000, Math.floor(32033 * 0.1)))
  assert.equal(stepOf('bigrams-to-mlp', 'x-train-and-split').beforeAfter.after, `${(32033 - 1000).toLocaleString('en-US')} to train, 1,000 to test`)
})

test('every code card, fact, artifact, quote and video was confirmed live, the code line by line (the offline fixture)', () => {
  for (const slug of LM) {
    const entry = entryOf(slug)
    for (const fact of entry.steps.flatMap((s) => s.facts || [])) assert.equal(FIXTURE.facts[fact.source]?.confirmed, true, fact.source)
    for (const x of exhibitsOf(entry)) {
      for (const art of x.artifacts) assert.equal(FIXTURE.artifacts[art.url]?.confirmed, true, art.url)
      if (x.quote) assert.equal(FIXTURE.quotes[x.id]?.confirmed, true, x.id)
      if (x.code) assert.deepEqual([FIXTURE.code[x.id]?.confirmed, FIXTURE.code[x.id]?.from, FIXTURE.code[x.id]?.lines], [true, x.code.from, x.code.lines.length], x.id)
    }
    for (const v of entry.script.steps.filter((s) => s.kind === 'video')) assert.equal(FIXTURE.videos[v.media.url]?.confirmed, true, v.media.url)
  }
  // every card the file exports is drawn by one of the two courses (no orphan excerpt)
  const drawn = new Set(LM.flatMap((slug) => exhibitsOf(entryOf(slug)).filter((x) => x.code).map((x) => `${x.code.url}#${x.code.from}`)))
  for (const [name, card] of Object.entries(LM_EXCERPTS)) assert.ok(drawn.has(`${card.url}#${card.from}`), name)
})

test('the quality gate: every interaction item and all seven canvas.* items pass, at least 7 kinds', () => {
  const checkKinds = (entry) => Object.fromEntries(entry.steps.filter((s) => s.kind === 'check').map((s) => [s.stepId, s.questions.map((q) => q.type)]))
  const checkCounts = (entry) => Object.fromEntries(entry.steps.filter((s) => s.kind === 'check').map((s) => [s.stepId, s.questions.length]))
  for (const slug of LM) {
    const entry = entryOf(slug)
    const result = courseQuality({ script: entry.script, minutes: entry.course.minutes, library: true, eraCheckQuestions: checkCounts(entry), eraCheckKinds: checkKinds(entry), now: Date.parse('2026-12-06T21:00:00Z') })
    const item = (id) => result.items.find((it) => it.id === id)
    for (const id of ['schema', 'contrast', 'steps', 'exhibits', 'era_checks', 'engagement', 'finale', 'interaction-variety', 'interaction-runs', 'column-share', 'interaction-fit', 'interaction-useful', 'exhibit_sources', 'cites', 'verified']) assert.equal(item(id).pass, true, `${slug} ${id}: ${item(id).detail}`)
    assert.ok(Number(/^(\d+) kinds/.exec(item('interaction-variety').detail)[1]) >= 7, slug)
    const journeys = journeyItems(compileCourse(entry.script, { path: entry.steps }))
    assert.deepEqual(journeys.filter((it) => !it.pass).map((it) => `${it.id}: ${it.detail}`), [], slug)
  }
})

test('every artifact type has its word on an exhibit artifact card: no library course slate says undefined', async () => {
  const { ARTIFACT_TYPES } = await import('../web/app/imports/api/common/learn/course-script.mjs')
  const { ARTIFACT_LABELS } = await import('../web/app/server/learn/course-exhibits.mjs')
  const { coursePackContent } = await import('../web/app/server/learn/course-pack.mjs')
  for (const type of ARTIFACT_TYPES) assert.ok(typeof ARTIFACT_LABELS[type] === 'string' && ARTIFACT_LABELS[type], type)
  // a page or an article (a README, a blog post) was drawn as "undefined · 2024 · its author" before (2026-12-06)
  for (const entry of LIBRARY_COURSES) assert.doesNotMatch(JSON.stringify(coursePackContent(entry).content), /undefined \u00B7/, entry.slug)
})

// ---- the evals course: cited, never adapted ------------------------------------------------------------------------

test('the evals course: published, cited and never adapted (no code card, no video), every number and quote from its page', () => {
  const entry = entryOf('evals-for-llm-apps')
  assert.ok(entry && !HELD_LIBRARY_COURSES.has(entry.slug) && SEEDED_LIBRARY_COURSES.some((e) => e.slug === entry.slug))
  assert.equal(LIBRARY_COURSE_CATALOG[entry.slug].topic, 'ai')
  assert.deepEqual(validateScript(entry.script, { path: entry.steps }).problems, [])
  assert.equal(entry.steps.filter((s) => s.kind === 'read').length, 7)
  for (const name of [entry.title, entry.course.title, entry.course.badge.name]) assert.doesNotMatch(name, /hamel|husain|latent space|zheng|shankar/i, name)
  assert.match(entry.description, /Not affiliated with or endorsed by Hamel Husain, Latent Space, or the papers' authors\./)
  // nothing adapted: no code card, no embedded video, every credit for a source says cited, not copied
  assert.deepEqual(entry.script.steps.filter((s) => s.code || s.kind === 'video').map((s) => s.id), [])
  for (const c of entry.script.credits.filter((c) => !/Typefaces|Hero art/.test(c.what))) assert.equal(c.license, 'Cited, not copied', c.what)
  assert.equal(CATALOG_COURSE_BADGES[entry.slug].basedOn, undefined, 'nothing is adapted, so nothing is "based on"')
  assert.equal(LIBRARY_COURSE_BADGES[entry.slug], CATALOG_COURSE_BADGES[entry.slug])
  // quotes: 15 words or fewer, verbatim (the check is the quote itself), each named
  for (const x of exhibitsOf(entry).filter((x) => x.quote)) {
    assert.ok(x.quote.text.split(/\s+/).length <= 15 && x.quote.check === x.quote.text && x.quote.by, x.id)
    assert.equal(FIXTURE.quotes[x.id]?.confirmed, true, x.id)
  }
  for (const fact of entry.steps.flatMap((s) => s.facts || [])) assert.equal(FIXTURE.facts[fact.source]?.confirmed, true, fact.source)
  for (const x of exhibitsOf(entry)) for (const art of x.artifacts) assert.equal(FIXTURE.artifacts[art.url]?.confirmed, true, art.url)
  // the last check asks when each level runs (the lesson's point), each pair on the practitioner's own cadence line, not
  // a timeline of publication months the lesson never explained (2026-12-10 learner replay)
  const cadence = entry.steps.find((s) => s.stepId === 'check-three-levels').questions[2]
  assert.deepEqual(cadence.pairs.map((p) => [p.target, p.factId]), [['On every code change', 'e-f8'], ['On a set cadence', 'e-f8'], ['After significant product changes', 'e-f8']])
  assert.ok(entry.steps.find((s) => s.stepId === 'three-levels').facts.some((f) => f.id === 'e-f8'), 'the cadence is taught in the lesson that asks it')
  const facts = Object.fromEntries(entry.steps.flatMap((s) => s.facts || []).map((f) => [f.id, f]))
  assert.match(facts['e-f8'].check, /Level 1 evals on every code change, Level 2 on a set cadence and Level 3 only after significant product changes/)
  assert.match(facts['e-f28'].check, /9 Jun 2023/)
  assert.match(facts['e-f29'].check, /March 29, 2024/)
  assert.match(facts['e-f31'].check, /October 29, 2024/)
  // the agreement figure is the study's, asked only after the room that states it (owner 2026-12-13: never ask what was
  // not covered): before the room, the learner only says where they stand, a spectrum with no right answer
  assert.match(facts['e-f17'].check, /over 80% agreement/)
  assert.equal(stepOf('evals-for-llm-apps', 'q-judge-agreement'), undefined)
  assert.equal(stepOf('evals-for-llm-apps', 'q-judge-trust').kind, 'spectrum')
  assert.equal(checkOf('evals-for-llm-apps', 'check-llm-judge').questions[1].answer, 80)
  // every check opens on a classic question; the gate's interaction and canvas items pass
  for (const step of entry.steps.filter((s) => s.kind === 'check')) assert.ok(['single', 'multi', 'truefalse', 'order', 'match'].includes(step.questions[0].type), step.stepId)
  const checkKinds = Object.fromEntries(entry.steps.filter((s) => s.kind === 'check').map((s) => [s.stepId, s.questions.map((q) => q.type)]))
  const checkCounts = Object.fromEntries(entry.steps.filter((s) => s.kind === 'check').map((s) => [s.stepId, s.questions.length]))
  const result = courseQuality({ script: entry.script, minutes: entry.course.minutes, library: true, eraCheckQuestions: checkCounts, eraCheckKinds: checkKinds, now: Date.parse('2026-12-06T21:00:00Z') })
  for (const id of ['schema', 'contrast', 'steps', 'exhibits', 'era_checks', 'engagement', 'finale', 'interaction-variety', 'interaction-runs', 'column-share', 'interaction-fit', 'interaction-useful', 'exhibit_sources', 'cites', 'verified']) assert.equal(result.items.find((it) => it.id === id).pass, true, id)
  assert.deepEqual(journeyItems(compileCourse(entry.script, { path: entry.steps })).filter((it) => !it.pass).map((it) => it.id), [])
})
