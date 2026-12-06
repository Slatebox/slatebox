// The deep AI track (catalog plan AI-1, 2026-12-05): "Backprop from scratch" and "Build a GPT from scratch", and the code
// card both draw on (course-script.mjs exhibit `code`, course-compile.mjs codeCard).
//
//   - a code card is refused unless it names its file, links it, numbers its lines, keeps each line short, lights only
//     its own lines and carries its copyright line and license;
//   - compiled, it is drawn across the moment in the course's mono face, every line numbered as in the file (its
//     indentation kept), the lit lines on the era's second background with an accent bar, and the copyright and
//     license under it; with camera journeys it is the moment's specimen, the place the camera pushes into;
//   - the rights rules hold: MIT code only (its copyright line exactly as the LICENSE states it, the full notice in the
//     credits), the lectures embedded through YouTube's player and starting at their chapter, no license-less source
//     (the lecture's own repo, the microgpt post) cited, no author or series name in a title or badge name, and the
//     nanoGPT deprecation said out loud;
//   - every number a check asks for is the one the code gives (worked out here from the shapes, not copied);
//   - the code on every card is the file's own lines (scripts/fixtures/learn-course-sources.json, written by
//     scripts/learn-course-sources.mjs, which fetches each file and compares line by line).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import 'slateboxjs/workshops/behaviour'
import { parseMediaUrl } from 'slateboxjs/operations'
import { LIBRARY_COURSES, HELD_LIBRARY_COURSES, SEEDED_LIBRARY_COURSES, LIBRARY_COURSE_CATALOG } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { CATALOG_COURSE_BADGES, CATALOG_COURSE_RIGHTS } from '../web/app/imports/api/common/learn/library-courses/catalog-badges.mjs'
import { EXCERPTS, LECTURES, MIT_NOTICE, MICROGRAD_COPYRIGHT, NANOGPT_COPYRIGHT } from '../web/app/imports/api/common/learn/library-courses/ai-code.mjs'
import { CODE_LIMITS, validateScript } from '../web/app/imports/api/common/learn/course-script.mjs'
import { compileCourse, CODE_TYPE } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { createSourceVerifier } from '../web/app/server/learn/source-verify.mjs'

const FIXTURE = JSON.parse(readFileSync(new URL('./fixtures/learn-course-sources.json', import.meta.url), 'utf8'))
const DEEP = ['backprop-from-scratch', 'gpt-from-scratch']
const entryOf = (slug) => LIBRARY_COURSES.find((e) => e.slug === slug)
const exhibitsOf = (entry) => entry.script.steps.filter((s) => s.kind === 'exhibit')
const compiled = Object.fromEntries(DEEP.map((slug) => [slug, compileCourse(entryOf(slug).script, { path: entryOf(slug).steps })]))

// ---- the code card ----------------------------------------------------------------------------------------------

test('a code card is refused unless it names its file, links it, numbers short lines, lights only its own lines and carries its license', () => {
  const entry = entryOf('backprop-from-scratch')
  const withCode = (code) => ({ ...entry.script, steps: entry.script.steps.map((s) => (s.id === 'x-derivatives' ? { ...s, code } : s)) })
  const problems = (code) => validateScript(withCode(code), { path: entry.steps }).problems.map((p) => p.code)
  const good = EXCERPTS.mgPow
  assert.deepEqual(problems({ ...good }), [])
  assert.ok(problems({ ...good, url: 'http://example.com/a.py' }).includes('code'))
  assert.ok(problems({ ...good, file: '' }).includes('code'))
  assert.ok(problems({ ...good, from: 0 }).includes('code'))
  assert.ok(problems({ ...good, lines: [] }).includes('code_lines'))
  assert.ok(problems({ ...good, lines: Array(CODE_LIMITS.lines + 1).fill('x = 1') }).includes('code_lines'))
  assert.ok(problems({ ...good, lines: ['x'.repeat(CODE_LIMITS.lineChars + 1)] }).includes('code_lines'))
  assert.ok(problems({ ...good, lines: ['a\nb'] }).includes('code_lines'))
  assert.ok(problems({ ...good, highlight: [good.from + good.lines.length] }).includes('code_lines'))
  assert.ok(problems({ ...good, license: '' }).includes('code_license'))
  assert.ok(problems({ ...good, copyright: undefined }).includes('code_license'))
})

test('a code card is drawn across its moment: numbered as in the file, indentation kept, lit lines barred, license under it, and it is the specimen', () => {
  const c = compiled['backprop-from-scratch']
  const nodes = c.slates.flatMap((s) => s.nodes)
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const card = EXCERPTS.mgBackward
  const base = 'x-backward-automatic__code__'
  const sheet = byId.get(base + 'sheet')
  assert.ok(sheet, 'the sheet is drawn')
  assert.equal(sheet.style.link, card.url, 'the sheet opens the file as published')
  card.lines.forEach((line, i) => {
    const n = card.from + i
    assert.equal(byId.get(base + 'n' + n)?.text, String(n), `line number ${n}`)
    const drawn = byId.get(base + 'l' + n)
    if (!line.trim()) { assert.equal(drawn, undefined, `blank line ${n} draws no words`); return }
    // the words exactly, set in by the line's leading spaces (one mono character each)
    assert.equal(drawn.text, line.trim(), `line ${n} as written`)
    const lead = /^ */.exec(line)[0].length
    assert.equal(drawn.x - byId.get(base + 'l' + (card.from + card.lines.findIndex((l) => l.trim() && /^ */.exec(l)[0].length === 8))).x, Math.round(lead * CODE_TYPE.size * CODE_TYPE.advance) - Math.round(8 * CODE_TYPE.size * CODE_TYPE.advance), `line ${n} indented by ${lead}`)
    assert.equal(drawn.style.fontFamily, entryOf('backprop-from-scratch').script.type.mono)
    assert.equal(drawn.style.fontSize, CODE_TYPE.size)
    assert.equal(Boolean(byId.get(base + 'bar' + n)), card.highlight.includes(n), `line ${n} lit or not`)
  })
  assert.equal(byId.get(base + 'license').text, `${MICROGRAD_COPYRIGHT} · MIT License`)
  // every note of every code card is one the engine's applier takes (20 to 5000 wide and high): the publish draws them
  for (const slug of DEEP) {
    for (const n of compiled[slug].slates.flatMap((sl) => sl.nodes).filter((node) => node.id.includes('__code__'))) {
      assert.ok(n.width >= 20 && n.width <= 5000 && n.height >= 20 && n.height <= 5000, `${n.id} ${n.width} x ${n.height}`)
    }
  }
  // with camera journeys the card is the moment's specimen: the region the push-in beats aim at
  const region = c.slates.flatMap((s) => s.regions || []).find((r) => r.id === 'specimen:x-backward-automatic')
  assert.ok(region, 'the code card is the specimen')
  assert.ok(Math.abs(region.box.width - sheet.width) < 1 && Math.abs(region.box.height - sheet.height) < 1, 'the specimen is the card')
  // the file the moment cites stays on its tray as a source card (the code card replaces the paper specimen, never a source)
  assert.ok(nodes.some((n) => n.id.startsWith('x-backward-automatic__src1__')), 'the source card is on the tray')
})

// ---- the courses -------------------------------------------------------------------------------------------------

test('the deep AI track is published (owner, 2026-12-06): seeded on production, self-host and previews, in the AI topic, on the camera journeys', () => {
  for (const slug of DEEP) {
    assert.ok(!HELD_LIBRARY_COURSES.has(slug), slug)
    assert.ok(SEEDED_LIBRARY_COURSES.some((e) => e.slug === slug), slug)
    assert.equal(LIBRARY_COURSE_CATALOG[slug].topic, 'ai')
    assert.equal(entryOf(slug).script.camera, 2)
    assert.deepEqual(validateScript(entryOf(slug).script, { path: entryOf(slug).steps }).problems, [], slug)
  }
})

test('rights: MIT code with its copyright line as the LICENSE states it, the full notice in the credits, lectures embedded from their chapter, nothing license-less', () => {
  const copyrightOf = { 'backprop-from-scratch': MICROGRAD_COPYRIGHT, 'gpt-from-scratch': NANOGPT_COPYRIGHT }
  for (const slug of DEEP) {
    const entry = entryOf(slug)
    const all = JSON.stringify(entry)
    // our own titles: the author is credited, never in a title or the badge name; no series or repository name either
    for (const name of [entry.title, entry.course.title, entry.course.badge.name]) assert.doesNotMatch(name, /karpathy|zero to hero|nanoGPT|micrograd/i, name)
    assert.match(entry.description, /Not affiliated with or endorsed by Andrej Karpathy\./)
    // MIT only: every code card carries the course's one copyright line and MIT, and the full notice is in the credits
    const cards = exhibitsOf(entry).filter((x) => x.code)
    assert.ok(cards.length >= 5, `${slug}: code cards on most lessons`)
    for (const x of cards) assert.deepEqual([x.code.copyright, x.code.license], [copyrightOf[slug], 'MIT'], x.id)
    assert.ok(entry.script.credits.some((c) => c.license === 'MIT' && c.what.includes(copyrightOf[slug]) && c.what.includes(MIT_NOTICE)), `${slug}: the full MIT notice`)
    assert.equal(CATALOG_COURSE_RIGHTS[slug].codeLicense, 'MIT')
    assert.deepEqual(CATALOG_COURSE_BADGES[slug].basedOn.map((b) => b.license), ['MIT'])
    assert.equal(CATALOG_COURSE_BADGES[slug].alignment, undefined, `${slug}: no skills framework is named by the source`)
    // license-less sources are never cited or copied: the lecture's own repo, the microgpt post and gist, build-nanogpt
    assert.doesNotMatch(all, /github\.com\/karpathy\/ng-video-lecture|gist\.github\.com|karpathy\.github\.io\/2026\/02\/12\/microgpt|build-nanogpt/)
    // every video is the official YouTube player starting at its chapter, and says where the segment ends
    for (const v of entry.script.steps.filter((s) => s.kind === 'video')) {
      const parsed = parseMediaUrl(v.media.url)
      assert.equal(parsed.provider, 'youtube')
      assert.ok(parsed.start > 0, `${v.id} starts at its chapter`)
      assert.equal(v.media.publisher, 'Andrej Karpathy')
      assert.match(v.caption, /Watch \d:\d\d:\d\d to \d:\d\d:\d\d\.$/, v.id)
      assert.match(v.title, / · \d:\d\d:\d\d to \d:\d\d:\d\d$/, `${v.id}: the heading under the player says the range`)
      assert.ok(v.credits.some((c) => /embed/i.test(c.license)), v.id)
    }
  }
  // nanoGPT is deprecated in favor of nanochat: the GPT course says so where it starts
  const gpt = entryOf('gpt-from-scratch')
  assert.match(gpt.script.steps.find((s) => s.id === 'ch-open').body, /deprecated and points to nanochat/)
  assert.match(gpt.description, /deprecated in favor of nanochat/)
})

test('every lecture segment starts at a chapter of its official description and ends where a chapter (or the video) ends', () => {
  // chapter starts copied from each video's description (courses-catalog/ai/yt/*.desc.txt, 2026-12-05), in seconds
  const hms = (t) => t.split(':').map(Number).reduce((s, n) => s * 60 + n, 0)
  const CHAPTERS = {
    'VMj-3S1tku0': ['0:00:00', '0:00:25', '0:08:08', '0:14:12', '0:19:09', '0:32:10', '0:51:10', '0:52:52', '1:09:02', '1:17:32', '1:22:28', '1:27:05', '1:39:31', '1:43:55', '1:51:04', '1:57:56', '2:01:12', '2:14:03', '2:16:46', '2:21:10', '2:24:39', '2:25:20'].map(hms),
    'kCc8FmEb1nY': ['0:00:00', '0:07:52', '0:09:28', '0:14:27', '0:22:11', '0:34:53', '0:38:00', '0:42:13', '0:47:11', '0:51:54', '0:54:42', '0:58:26', '1:00:18', '1:02:00', '1:11:38', '1:12:46', '1:13:40', '1:14:14', '1:15:39', '1:16:56', '1:19:11', '1:21:59', '1:24:25', '1:26:48', '1:32:51', '1:37:49', '1:42:39', '1:46:22', '1:48:53', '1:54:32'].map(hms),
    'q8SA3rM6ckI': ['0:13:01', '1:05:17', '1:26:31', '1:36:37', '1:50:02'].map(hms),
  }
  // the video's own length (watch page lengthSeconds), for a segment that runs to the end
  const LENGTH = { 'q8SA3rM6ckI': hms('1:55:24') }
  for (const slug of DEEP) {
    for (const v of entryOf(slug).script.steps.filter((s) => s.kind === 'video')) {
      const { id, start } = parseMediaUrl(v.media.url)
      assert.ok(CHAPTERS[id].includes(start), `${v.id} starts at a chapter (${start})`)
      const end = hms(/to (\d:\d\d:\d\d)\.$/.exec(v.caption)[1])
      assert.ok(CHAPTERS[id].includes(end) || end === LENGTH[id], `${v.id} ends at a chapter or the end (${end})`)
      assert.ok(end > start, v.id)
    }
  }
  assert.equal(LECTURES.buildGpt(472, 1331).url, 'https://www.youtube.com/watch?v=kCc8FmEb1nY&t=472')
})

test('no check opens on a board to drag (an estimate, a timeline, a tree or a flow): the first question of every check group is a classic one', () => {
  // a group's first board shares its frame with the check's plate and draws too small to drag at phone width
  for (const slug of DEEP) for (const step of entryOf(slug).steps.filter((s) => s.kind === 'check')) assert.ok(['single', 'multi', 'truefalse', 'order', 'match'].includes(step.questions[0].type), `${slug} ${step.stepId}`)
})

test('every number a check asks for is the one the code gives, worked out here from its shapes', () => {
  const answerOf = (slug, stepId, i) => entryOf(slug).steps.find((s) => s.stepId === stepId).questions[i].answer
  // micrograd: MLP(3, [4, 4, 1]): a neuron holds one weight per input and a bias
  const sizes = [3, 4, 4, 1]
  const mlp = sizes.slice(1).reduce((sum, nout, i) => sum + nout * (sizes[i] + 1), 0)
  assert.equal(answerOf('backprop-from-scratch', 'check-neural-net', 1), mlp)
  // the chain rule on L = (a * b + c) * f with a = 2, b = -3, c = 10, f = -2
  const [a, b, c, f] = [2, -3, 10, -2]
  const d = a * b + c
  assert.equal(answerOf('backprop-from-scratch', 'check-backprop-by-hand', 1), f * b) // d.grad = f, through the sum to e, times b
  assert.equal(answerOf('backprop-from-scratch', 'check-backprop-by-hand', 2), f) // c.grad = d.grad through the sum
  assert.equal(entryOf('backprop-from-scratch').script.steps.find((s) => s.id === 'q-forward-L').answer, d * f)
  assert.equal(answerOf('backprop-from-scratch', 'check-derivatives', 1), 2 * 3) // d(a**2)/da at a = 3
  assert.equal(answerOf('backprop-from-scratch', 'check-derivatives', 2), a) // y = a * b: b.grad = a
  // nanoGPT, GPTConfig defaults with biases
  const E = 768, V = 50257, T = 1024, L = 12
  const linear = (i, o) => i * o + o
  const block = 2 * (2 * E) + linear(E, 3 * E) + linear(E, E) + linear(E, 4 * E) + linear(4 * E, E)
  assert.equal(block, 7087872)
  assert.equal(answerOf('gpt-from-scratch', 'check-transformer-block', 1), block)
  const gpt2 = V * E + T * E + L * block + 2 * E // tied: wte is lm_head; the final LayerNorm
  assert.equal(gpt2, 124439808)
  assert.equal(answerOf('gpt-from-scratch', 'check-scale-up', 1), gpt2)
  assert.equal(answerOf('gpt-from-scratch', 'check-self-attention', 1), E / 12)
  // an untrained model guessing evenly over 65 characters: ln 65
  assert.ok(Math.abs(answerOf('gpt-from-scratch', 'check-next-character', 1) - Math.log(65)) < 0.01)
})

test('every code card, fact, artifact, quote and video was confirmed live, the code line by line (the offline fixture)', () => {
  for (const slug of DEEP) {
    const entry = entryOf(slug)
    for (const fact of entry.steps.flatMap((s) => s.facts || [])) assert.equal(FIXTURE.facts[fact.source]?.confirmed, true, fact.source)
    for (const x of exhibitsOf(entry)) {
      for (const art of x.artifacts) assert.equal(FIXTURE.artifacts[art.url]?.confirmed, true, art.url)
      if (x.quote) assert.equal(FIXTURE.quotes[x.id]?.confirmed, true, x.id)
      if (x.code) assert.deepEqual([FIXTURE.code[x.id]?.confirmed, FIXTURE.code[x.id]?.from, FIXTURE.code[x.id]?.lines], [true, x.code.from, x.code.lines.length], x.id)
    }
    for (const v of entry.script.steps.filter((s) => s.kind === 'video')) assert.equal(FIXTURE.videos[v.media.url]?.confirmed, true, v.media.url)
  }
})

test('the source checker confirms a code card only when the file as published holds every line, character for character, from its first line', async () => {
  const file = ['import os', '', 'def f(x):', '    return x + 1', '']
  const verifier = createSourceVerifier({ fetchUrl: async (url) => (url.endsWith('/gone.py') ? { status: 404, text: '' } : { status: 200, text: file.join('\r\n') }), sleep: async () => {} })
  const card = { url: 'https://raw.githubusercontent.com/o/r/main/f.py', from: 3, lines: ['def f(x):', '    return x + 1'] }
  assert.deepEqual(await verifier.checkCode(card), { status: 200, confirmed: true })
  // one space of indentation off, a retyped line, the wrong first line number: each refused, the line named
  assert.deepEqual(await verifier.checkCode({ ...card, lines: ['def f(x):', '   return x + 1'] }), { status: 200, confirmed: false, reason: 'code_differs', line: 4 })
  assert.deepEqual(await verifier.checkCode({ ...card, from: 2 }), { status: 200, confirmed: false, reason: 'code_differs', line: 2 })
  assert.equal((await verifier.checkCode({ ...card, url: 'https://raw.githubusercontent.com/o/r/main/gone.py' })).confirmed, false)
})
