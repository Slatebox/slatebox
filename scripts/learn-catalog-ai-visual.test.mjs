// The deep AI track's third course (catalog plan, AI top 10, course 3, 2026-12-05): "Inside a transformer, visually",
// on LLM Visualization's (llm-viz) GPU code and 3Blue1Brown's Deep Learning chapters 5 to 7.
//
//   - published (owner, 2026-12-06): seeded on production, self-host and previews, in the AI topic, on the camera journeys;
//   - the rights rules hold: MIT code only (llm-viz's copyright line exactly as its LICENSE states it, the full notice in
//     the credits), nothing from the parts its README keeps under other rights (the homepage, the fonts), the videos
//     embedded through YouTube's player from their chapter, Transformer Explainer linked only, no author or channel
//     name in a title or the badge name;
//   - every lecture segment starts and ends on a chapter of its official description;
//   - every number a check or an estimate asks for is the one the shapes and formulas give (worked out here);
//   - every fact, artifact, quote, video and code card was confirmed live (scripts/fixtures/learn-course-sources.json,
//     written by scripts/learn-course-sources.mjs, which compares each code card line by line with the file).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import 'slateboxjs/workshops/behaviour'
import { parseMediaUrl } from 'slateboxjs/operations'
import { LIBRARY_COURSES, HELD_LIBRARY_COURSES, SEEDED_LIBRARY_COURSES, LIBRARY_COURSE_CATALOG, seededLibraryCourses } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { CATALOG_COURSE_BADGES, CATALOG_COURSE_RIGHTS } from '../web/app/imports/api/common/learn/library-courses/catalog-badges.mjs'
import { LLMVIZ_COPYRIGHT, MIT_NOTICE, VIZ_EXCERPTS, VIZ_LECTURES, VIZ_NOT_ENDORSED } from '../web/app/imports/api/common/learn/library-courses/viz-code.mjs'
import { validateScript } from '../web/app/imports/api/common/learn/course-script.mjs'
import { compileCourse } from '../web/app/imports/api/common/learn/course-compile.mjs'

const FIXTURE = JSON.parse(readFileSync(new URL('./fixtures/learn-course-sources.json', import.meta.url), 'utf8'))
const SLUG = 'transformer-visually'
const entry = LIBRARY_COURSES.find((e) => e.slug === SLUG)
const exhibits = entry.script.steps.filter((s) => s.kind === 'exhibit')
const videos = entry.script.steps.filter((s) => s.kind === 'video')
const question = (stepId, i) => entry.steps.find((s) => s.stepId === stepId).questions[i]
const scriptStep = (id) => entry.script.steps.find((s) => s.id === id)

test('published (owner, 2026-12-06): seeded on production, self-host and previews, in the AI topic, on the camera journeys, and it validates', () => {
  assert.ok(!HELD_LIBRARY_COURSES.has(SLUG))
  assert.ok(SEEDED_LIBRARY_COURSES.some((e) => e.slug === SLUG))
  for (const env of ['prod', 'selfhost']) assert.ok(seededLibraryCourses(env).some((e) => e.slug === SLUG), env)
  for (const env of ['dev', 'test', 'stage']) assert.ok(seededLibraryCourses(env).some((e) => e.slug === SLUG), env)
  assert.equal(LIBRARY_COURSE_CATALOG[SLUG].topic, 'ai')
  assert.equal(entry.script.camera, 2)
  assert.deepEqual(validateScript(entry.script, { path: entry.steps }).problems, [])
  // it compiles to slates, and every code card is a specimen the camera pushes into
  const c = compileCourse(entry.script, { path: entry.steps })
  const regions = new Set(c.slates.flatMap((s) => s.regions || []).map((r) => r.id))
  for (const x of exhibits.filter((s) => s.code)) assert.ok(regions.has(`specimen:${x.id}`), `${x.id} is a specimen`)
})

test('rights: llm-viz MIT code with its copyright line, the full notice in the credits, none of the parts kept under other rights, videos embedded from their chapter, the explainer linked only', () => {
  const all = JSON.stringify(entry)
  // our own titles: the authors are credited, never in a title or the badge name
  for (const name of [entry.title, entry.course.title, entry.course.badge.name]) assert.doesNotMatch(name, /bycroft|3blue1brown|sanderson|llm-viz|karpathy|polo club/i, name)
  assert.ok(entry.description.includes(VIZ_NOT_ENDORSED))
  // MIT only: every code card carries llm-viz's copyright line and MIT, cut from GptModel.ts, short enough to read
  const cards = exhibits.filter((x) => x.code)
  assert.equal(cards.length, 7, 'a code card on every lesson')
  for (const x of cards) {
    assert.deepEqual([x.code.copyright, x.code.license, x.code.url], [LLMVIZ_COPYRIGHT, 'MIT', 'https://raw.githubusercontent.com/bbycroft/llm-viz/main/src/llm/GptModel.ts'], x.id)
    assert.ok(x.code.lines.length <= 15, `${x.id}: 15 lines or fewer, so the push-in reads`)
    assert.ok(x.code.highlight.every((n) => n >= x.code.from && n < x.code.from + x.code.lines.length), `${x.id}: lit lines on the card`)
  }
  assert.equal(LLMVIZ_COPYRIGHT, 'Copyright (c) 2023-2026 Brendan Bycroft')
  assert.ok(entry.script.credits.some((c) => c.license === 'MIT' && c.what.includes(LLMVIZ_COPYRIGHT) && c.what.includes(MIT_NOTICE)), 'the full MIT notice')
  assert.equal(CATALOG_COURSE_RIGHTS[SLUG].codeLicense, 'MIT')
  assert.deepEqual(CATALOG_COURSE_BADGES[SLUG].basedOn.map((b) => [b.license, b.url]), [['MIT', 'https://github.com/bbycroft/llm-viz']])
  assert.equal(CATALOG_COURSE_BADGES[SLUG].alignment, undefined, 'no skills framework is named by the source')
  // the llm-viz README keeps the homepage, the photo and third-party fonts under their own rights: none is used
  assert.doesNotMatch(all, /src\/homepage|me\.jpeg|\/fonts?\/|font atlas|bbycroft\.net/i)
  // the explainer is a link: never a code card, a video or a quote
  assert.ok(cards.every((x) => !x.code.url.includes('poloclub')))
  assert.ok(entry.script.credits.some((c) => /Transformer Explainer, linked only/.test(c.what)))
  // every video is 3Blue1Brown's own upload through YouTube's player, starting at its chapter, with its range said
  assert.equal(videos.length, 5)
  for (const v of videos) {
    const parsed = parseMediaUrl(v.media.url)
    assert.equal(parsed.provider, 'youtube')
    assert.ok(parsed.start > 0, `${v.id} starts at its chapter`)
    assert.equal(v.media.publisher, '3Blue1Brown')
    assert.match(v.caption, /Watch \d:\d\d:\d\d to \d:\d\d:\d\d\.$/, v.id)
    assert.match(v.title, / · \d:\d\d:\d\d to \d:\d\d:\d\d$/, v.id)
    assert.ok(v.credits.some((c) => /embed/i.test(c.license)), v.id)
  }
  // one quote, 15 words or fewer
  const quotes = exhibits.filter((x) => x.quote)
  assert.equal(quotes.length, 1)
  for (const x of quotes) assert.ok(x.quote.text.split(/\s+/).length <= 15, x.id)
})

test('every lecture segment starts at a chapter of its official description and ends where a chapter (or the video) ends', () => {
  // chapter starts copied from each video's description (courses-catalog/ai/yt/*.desc.txt, 2026-12-05), in seconds
  const ms = (t) => t.split(':').map(Number).reduce((s, n) => s * 60 + n, 0)
  const CHAPTERS = {
    wjZofJX0v4M: ['0:00', '3:03', '6:36', '7:20', '12:27', '18:25', '20:22', '22:22', '26:03'].map(ms),
    eMlx5fFNoYc: ['0:00', '1:39', '4:29', '11:08', '12:42', '13:10', '15:44', '18:21', '19:19', '22:16', '23:19', '24:54'].map(ms),
    '9-Jl0dxWQs8': ['0:00', '2:15', '4:39', '6:07', '15:38', '17:04', '21:37'].map(ms),
  }
  for (const v of videos) {
    const { id, start } = parseMediaUrl(v.media.url)
    assert.ok(CHAPTERS[id].includes(start), `${v.id} starts at a chapter (${start})`)
    const end = ms(/to (\d:\d\d:\d\d)\.$/.exec(v.caption)[1])
    assert.ok(CHAPTERS[id].includes(end), `${v.id} ends at a chapter (${end})`)
    assert.ok(end > start, v.id)
  }
  assert.equal(VIZ_LECTURES.attention(269, 762).url, 'https://www.youtube.com/watch?v=eMlx5fFNoYc&t=269')
})

test('no check opens on a board to drag: the first question of every check group is a classic one', () => {
  for (const step of entry.steps.filter((s) => s.kind === 'check')) assert.ok(['single', 'multi', 'truefalse', 'order', 'match'].includes(step.questions[0].type), step.stepId)
})

test('every number a check or an estimate asks for is the one the shapes and formulas give, worked out here', () => {
  // nano-gpt as llm-viz draws it (Program.ts): T 11, C 48, 3 heads, 3 blocks, vocabulary 3
  const T = 11, C = 48, H = 3, L = 3, V = 3
  const linear = (i, o, bias = true) => i * o + (bias ? o : 0)
  const block = 2 * (2 * C) + linear(C, 3 * C) + linear(C, C) + linear(C, 4 * C) + linear(4 * C, C)
  const nano = V * C + T * C + L * block + 2 * C + linear(C, V, false)
  assert.ok(Math.abs(nano - 85000) / 85000 < 0.02, `about 85,000 parameters (${nano})`)
  assert.equal(question('check-layer-norm', 2).answer, 2 * C)
  assert.equal(question('check-attend', 2).answer, C / H)
  assert.equal(scriptStep('q-mlp-width').answer, 4 * C)
  // GPT-3's numbers, from the lesson pages: vocabulary 50,257, 12,288 dimensions, MLP four times as wide
  const V3 = 50257, E3 = 12288
  assert.equal(question('check-embedding', 2).answer, V3 * E3)
  assert.equal(V3 * E3, 617558016)
  assert.equal(question('check-mlp', 2).answer, 2 * E3 * 4 * E3)
  assert.equal(question('check-stacking', 1).answer, 175e9)
  // layer norm of [3, 3, 5, 5] as the card computes it: population variance (M2 / C) plus epsilon
  const xs = [3, 3, 5, 5]
  const mean = xs.reduce((a, b) => a + b) / xs.length
  const variance = xs.reduce((a, x) => a + (x - mean) ** 2, 0) / xs.length
  assert.ok(Math.abs(scriptStep('q-norm-value').answer - (xs[0] - mean) / Math.sqrt(variance + 1e-5)) < 0.01)
  // softmax, and softmax at temperature 2
  const softmax = (zs, t = 1) => { const m = Math.max(...zs); const e = zs.map((z) => Math.exp((z - m) / t)); const sum = e.reduce((a, b) => a + b); return e.map((x) => x / sum) }
  // the shares are asked in percent, so a marker on a whole-number line can land on them
  const share = scriptStep('q-softmax-share')
  assert.ok(Math.abs(share.answer - 100 * softmax([2, 1, 0])[0]) <= share.tolerance.full)
  const hot = question('check-output', 2)
  assert.ok(Math.abs(hot.answer - 100 * softmax([2, 1, 0], 2)[0]) <= hot.tolerance.full)
  assert.ok(softmax([102, 101, 100]).every((p, i) => Math.abs(p - softmax([2, 1, 0])[i]) < 1e-12), 'adding a constant changes nothing')
  // the causal mask at t = 3 of six tokens: keys t <= 3 are seen; the softmax row has 4 scores
  for (const card of question('check-attend', 1).cards) assert.equal(card.under, Number(/t = (\d)/.exec(card.label)[1]) <= 3 ? 'sees' : 'masked', card.label)
  assert.equal(question('check-softmax', 2).answer, 3 + 1)
  // the block counts llm-viz draws, fewest first
  assert.deepEqual(question('check-stacking', 0).items, ['nano-gpt', 'GPT-2 (small)', 'GPT-2 (XL)', 'GPT-3'])
  assert.equal(VIZ_EXCERPTS.vzStack.lines.filter((l) => l.includes('nBlocks')).length, 1)
})

test('every code card, fact, artifact, quote and video was confirmed live, the code line by line (the offline fixture)', () => {
  for (const fact of entry.steps.flatMap((s) => s.facts || [])) assert.equal(FIXTURE.facts[fact.source]?.confirmed, true, fact.source)
  for (const x of exhibits) {
    for (const art of x.artifacts) assert.equal(FIXTURE.artifacts[art.url]?.confirmed, true, art.url)
    if (x.quote) assert.equal(FIXTURE.quotes[x.id]?.confirmed, true, x.id)
    if (x.code) assert.deepEqual([FIXTURE.code[x.id]?.confirmed, FIXTURE.code[x.id]?.url, FIXTURE.code[x.id]?.from, FIXTURE.code[x.id]?.lines], [true, x.code.url, x.code.from, x.code.lines.length], x.id)
  }
  for (const v of videos) assert.equal(FIXTURE.videos[v.media.url]?.confirmed, true, v.media.url)
})
