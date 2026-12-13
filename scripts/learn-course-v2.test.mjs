// Slatebox Learn course v2 (content): the AI 2010 to 2026 course's guided script and its drawn exhibits.
//   - the script keeps every rule of the shared schema (course-script.mjs validateScript): each step on the path,
//     palettes that pass WCAG AA, self-hosted faces, quotes of at most 25 words, every artifact and video dated,
//     linked and credited, unique interactions;
//   - the library publishes it without an answer, a reveal or a check phrase (the predict and check answers sit in the
//     course pack's secrets), marked read-only for learners, each chapter pointing at the deck viewpoint that plays it;
//   - every fact, artifact, quote and video was confirmed live (scripts/fixtures/learn-course-sources.json, written by
//     scripts/learn-course-sources.mjs --write-fixture), and each video is an official embed the engine plays;
//   - each moment's slate is an exhibit in its era's palette and faces (no plain default notes), its heading and
//     every dated note open their source, its official videos play in place, and the overview is a timeline in
//     three era bands whose cards open the moments.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { MEDIA_PROVIDERS, parseMediaUrl } from 'slateboxjs/operations'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import {
  ANSWER_KINDS, CLASSIC_ANSWER_KINDS, ROUND2_KINDS, BODY_CONTRAST, holdsTruth, DISPLAY_CONTRAST, SCRIPT_VIDEO_PROVIDERS, SELF_HOSTED_FONTS, contrastRatio, gradeAnswer,
  questionChoices, scriptCounts, splitScript, validateScript,
} from '../web/app/imports/api/common/learn/course-script.mjs'
import { coursePackContent, factNoteText } from '../web/app/server/learn/course-pack.mjs'
import { GAP_LINE, paragraphs, shortDate } from '../web/app/server/learn/course-exhibits.mjs'
import { FONT_FACES } from '../web/app/imports/api/common/infographics/theme-check.mjs'

const AI = LIBRARY_COURSES.find((entry) => entry.slug === 'ai-2010-2026')
const SCRIPT = AI.script
const PACK = coursePackContent(AI)
const COURSE = PACK.content.course
const PUBLISHED = PACK.content.script
const FIXTURE = JSON.parse(readFileSync(new URL('./fixtures/learn-course-sources.json', import.meta.url), 'utf8'))
const stepsOf = (kind) => SCRIPT.steps.filter((step) => step.kind === kind)
const facts = new Map(AI.steps.flatMap((step) => step.facts || []).map((fact) => [fact.id, fact]))
const artifactsOf = (script) => [...new Map(script.steps.flatMap((s) => (s.kind === 'exhibit' ? s.artifacts : s.kind === 'artifact' ? [s.artifact] : [])).map((a) => [a.url, a])).values()]
const momentEras = SCRIPT.eras.filter((era) => SCRIPT.steps.some((s) => s.kind === 'exhibit' && s.era === era.id))

// ---- the script --------------------------------------------------------------------------------------------------

test('the AI course script keeps every rule of the shared schema, and its video providers are ones the engine plays', () => {
  assert.deepEqual(validateScript(SCRIPT, COURSE).problems, [])
  for (const provider of SCRIPT_VIDEO_PROVIDERS) assert.ok(MEDIA_PROVIDERS.includes(provider), provider)
  for (const face of Object.values(SCRIPT.type)) assert.ok(SELF_HOSTED_FONTS.includes(face) && FONT_FACES[face], `${face} is self-hosted`)
  assert.equal(SCRIPT.courseId, 'ai-2010-2026')
})

test('validateScript catches a long quote, a weak palette, a step off the path, a reused interaction, an unknown host, a missing credit and an unplayed moment', () => {
  const check = (mutate, code) => {
    const script = structuredClone(SCRIPT)
    mutate(script)
    const { problems } = validateScript(script, COURSE)
    assert.ok(problems.some((p) => p.code === code), `${code}: ${problems.map((p) => p.code).join(' ')}`)
  }
  check((s) => { s.steps.find((x) => x.kind === 'exhibit').quote.text = Array(26).fill('word').join(' ') }, 'quote_long')
  check((s) => { s.eras[0].palette.muted = '#3a4560' }, 'contrast')
  check((s) => { s.steps.find((x) => x.kind === 'exhibit').pathStepId = 'nowhere' }, 'path_step')
  check((s) => { s.steps.find((x) => x.kind === 'spectrum').interactionId = s.steps.find((x) => x.kind === 'rank').interactionId }, 'interaction_twice')
  check((s) => { s.steps.find((x) => x.kind === 'video').media.url = 'https://www.tiktok.com/@a/video/1' }, 'video')
  check((s) => { s.steps.find((x) => x.kind === 'video').credits[0].license = '' }, 'credit')
  check((s) => { s.steps.find((x) => x.kind === 'exhibit').artifacts[0].check = '' }, 'artifact_check')
  check((s) => { s.steps.find((x) => x.kind === 'predict').answer = 'Not a choice' }, 'answer')
  check((s) => { s.steps = s.steps.filter((x) => x.pathStepId !== 'alexnet') }, 'path_unplayed')
})

test('every era palette passes WCAG AA: body text 4.5:1 and display accents 3:1 on both backgrounds, and the light artifacts card reads', () => {
  assert.deepEqual(SCRIPT.eras.map((era) => era.id), ['era-1', 'era-2', 'era-3', 'opening'])
  for (const era of SCRIPT.eras) {
    const p = era.palette
    for (const bg of [p.bg, p.bg2]) {
      assert.ok(contrastRatio(p.ink, bg) >= BODY_CONTRAST && contrastRatio(p.muted, bg) >= BODY_CONTRAST, `${era.id} body`)
      assert.ok(contrastRatio(p.accent, bg) >= DISPLAY_CONTRAST && contrastRatio(p.accent2, bg) >= DISPLAY_CONTRAST, `${era.id} display`)
    }
    // the artifacts card is light: its words (the era's bg and bg2) on its ink
    assert.ok(contrastRatio(p.bg, p.ink) >= BODY_CONTRAST && contrastRatio(p.bg2, p.ink) >= BODY_CONTRAST, `${era.id} artifacts card`)
  }
  assert.equal(new Set(SCRIPT.eras.map((era) => era.palette.accent)).size, 4, 'each era its own accent')
})

test('an exhibit per moment in path order, with a hero, artifacts, a short quote, what changed and why it mattered', () => {
  const exhibits = stepsOf('exhibit')
  const moments = AI.steps.filter((step) => step.kind === 'read')
  assert.deepEqual(exhibits.map((x) => x.pathStepId), moments.map((m) => m.stepId))
  for (const x of exhibits) {
    assert.ok(x.hero.scene && x.hero.alt.length > 10, x.id)
    assert.ok(x.artifacts.length >= 1 && x.quote, x.id)
    assert.ok(x.quote.text.split(/\s+/).length <= 25, x.id)
    assert.doesNotMatch(`${x.whatChanged} ${x.whyItMattered}`, /\b(19|20)\d\d\b/, `${x.id}: a dated sentence is a fact with a source`)
  }
  const counts = scriptCounts(SCRIPT)
  assert.equal(counts.moments, 19)
  assert.ok(counts.papers >= 18, `${counts.papers} papers`)
  assert.ok(counts.artifacts >= 45, `${counts.artifacts} artifacts`)
  assert.equal(counts.videos, 12)
  assert.ok(counts.questions >= 20, `${counts.questions} questions`)
  assert.deepEqual([...new Set(artifactsOf(SCRIPT).map((a) => a.type))].sort(), ['announcement', 'code', 'dataset', 'law', 'model', 'paper', 'record'])
})

test('feedback is mixed into the flow: each era has a stance (spectrum or rank), a committed guess (predict or estimate), a timeline, a video and a reflection before its era check', () => {
  for (const era of momentEras) {
    const from = SCRIPT.steps.findIndex((step) => step.kind === 'chapter' && step.era === era.id)
    const to = SCRIPT.steps.findIndex((step) => step.kind === 'eraCheck' && step.era === era.id)
    const between = SCRIPT.steps.slice(from, to)
    assert.ok(between.some((step) => ['spectrum', 'rank'].includes(step.kind)), era.id)
    assert.ok(between.some((step) => ['predict', 'estimate'].includes(step.kind)), era.id)
    assert.ok(between.some((step) => step.kind === 'timeline'), era.id)
    assert.ok(between.some((step) => step.kind === 'reflect'), era.id)
    assert.ok(between.some((step) => step.kind === 'video'), era.id)
  }
  // a predict or an estimate comes after the exhibit that teaches its answer (owner 2026-12-13: never ask what was not
  // covered; it came right before its exhibit until then), within the same era
  const at = (id) => SCRIPT.steps.findIndex((s) => s.id === id)
  for (const step of stepsOf('predict')) assert.ok(at(step.revealStepId) >= 0 && at(step.revealStepId) < at(step.id), step.id)
  for (const step of stepsOf('estimate')) assert.ok(at(`x-${step.pathStepId}`) >= 0 && at(`x-${step.pathStepId}`) < at(step.id), step.id)
  for (const step of [...stepsOf('predict'), ...stepsOf('estimate')]) assert.equal(SCRIPT.steps[at(`x-${step.pathStepId}`)].era, step.era, step.id)
  // the closing spectrum pairs with the opening one, so the learner sees how far they moved
  assert.equal(SCRIPT.steps.find((step) => step.id === 'q-end-spectrum').pairsWith, SCRIPT.steps.find((step) => step.kind === 'spectrum').interactionId)
  // a one-question check asks its own question on a taught fact, never a copy of a badge question (2026-12-10 replay:
  // the badge then scored recall of a practice answer from 12 stops before, not of the lesson)
  const badge = AI.steps.filter((s) => s.kind === 'check').flatMap((s) => s.questions.map((q) => q.prompt))
  assert.ok(stepsOf('check').length >= 1)
  for (const step of stepsOf('check')) {
    assert.ok(['single', 'truefalse'].includes(step.question.type), step.id)
    assert.ok(!badge.includes(step.question.prompt), `${step.id} is not a badge question`)
    assert.ok(facts.get(step.factId)?.source, step.id)
  }
  assert.equal(SCRIPT.steps[0].kind, 'chapter')
  assert.deepEqual(SCRIPT.steps.slice(-3).map((step) => step.kind), ['chapter', 'exercise', 'finale'])
})

test('every graded step tests a fact with a source, and its answer is kept apart: never in what the library publishes', () => {
  const classic = SCRIPT.steps.filter((step) => step.kind === 'predict' || step.kind === 'check')
  const round2 = SCRIPT.steps.filter((step) => ROUND2_KINDS.includes(step.kind) && holdsTruth(step))
  const graded = [...classic, ...round2]
  assert.ok(graded.length >= 8)
  for (const step of classic) assert.ok(facts.get(step.factId)?.source, `${step.id} tests ${step.factId}`)
  // a round 2 truth names its facts too: an estimate's number, each chip's date, each piece's slot
  for (const step of round2) {
    const ids = [step.factId, ...(step.chips || []).map((c) => c.factId), ...(step.pieces || []).filter((p) => p.slot !== null).map((p) => p.factId)].filter(Boolean)
    assert.ok(ids.length && ids.every((id) => facts.get(id)?.source), `${step.id} tests ${ids.join(', ')}`)
  }
  assert.doesNotMatch(JSON.stringify(PUBLISHED), /"answer":|"reveal":|"explain":|"check":|"slot":/)
  // a chip's date and a slot's caption are secrets (an estimate's anchors and a video's caption are shown on purpose)
  for (const step of PUBLISHED.steps.filter((x) => x.kind === 'timeline')) for (const chip of step.chips) assert.equal(chip.at, undefined, `${step.id} ${chip.id}`)
  for (const step of PUBLISHED.steps.filter((x) => x.kind === 'pipeline')) for (const slot of step.slots) assert.equal(slot.caption, undefined, `${step.id} ${slot.id}`)
  const secrets = PACK.secrets.script
  for (const id of Object.keys(secrets).filter((key) => key.startsWith('check:'))) delete secrets[id]
  assert.deepEqual(Object.keys(secrets).sort(), graded.map((step) => step.interactionId).sort())
  for (const step of round2) {
    const secret = secrets[step.interactionId]
    if (step.kind === 'estimate') assert.deepEqual([secret.answer, secret.reveal], [step.answer, step.reveal], step.id)
    if (step.kind === 'timeline') assert.deepEqual(secret.at, Object.fromEntries(step.chips.map((c) => [c.id, c.at])), step.id)
    if (step.kind === 'pipeline') assert.deepEqual(secret.slot, Object.fromEntries(step.pieces.map((p) => [p.id, p.slot])), step.id)
  }
  for (const step of classic) {
    const secret = secrets[step.interactionId]
    const choices = step.kind === 'predict' ? step.choices : questionChoices(step.question)
    const right = step.kind === 'predict' ? choices.indexOf(step.answer) : step.question.type === 'truefalse' ? (step.question.answer ? 0 : 1) : choices.indexOf(step.question.answer)
    assert.equal(gradeAnswer(secret, right).correct, true, step.id)
    assert.equal(gradeAnswer(secret, (right + 1) % choices.length).correct, false, step.id)
    if (step.kind === 'predict') assert.ok(gradeAnswer(secret, right).reveal.length > 10)
  }
  // splitScript leaves the source script as it was
  splitScript(SCRIPT)
  assert.ok(stepsOf('predict')[0].answer && stepsOf('exhibit')[0].artifacts[0].check)
  // the course plays every wave A round 2 kind but the tree (Security awareness has it), and a prediction, a one-question
  // check and reflections; polls and confidence scales gave way to spectrums and rankings (course-interactions-r2 A6)
  assert.deepEqual(ANSWER_KINDS, [...CLASSIC_ANSWER_KINDS, ...ROUND2_KINDS])
  for (const kind of [...ROUND2_KINDS.filter((k) => k !== 'tree'), 'predict', 'check', 'reflect']) assert.ok(PUBLISHED.steps.some((s) => s.kind === kind), kind)
})

test('the version is read-only for learners, and each chapter points at the deck viewpoint that plays it', () => {
  assert.equal(PACK.content.readOnly, true)
  const viewpoints = PACK.content.steps.overview.deck.viewpoints
  const chapters = PUBLISHED.steps.filter((step) => step.kind === 'chapter')
  assert.equal(chapters.length, 5)
  const at = chapters.map((step) => step.deck.viewpoints[0])
  assert.ok(at.every((i) => Number.isInteger(i) && i >= 0 && i < viewpoints.length), at.join(','))
  assert.deepEqual([...at].sort((a, b) => a - b), at, 'the chapters play in deck order')
  assert.equal(new Set(at).size, at.length)
  for (const step of chapters) assert.ok(step.hero?.scene && step.slateRef === 'overview', step.id)
  for (const step of chapters.filter((s) => s.era !== 'opening')) assert.ok(viewpoints[step.deck.viewpoints[0]].nodeIds.includes(`overview-${step.era}-band`), step.id)
})

// ---- live sources, as last confirmed ------------------------------------------------------------------------------

test('every fact, artifact, quote and video was confirmed live (the fixture), and each video is an official embed', () => {
  for (const fact of facts.values()) assert.equal(FIXTURE.facts[fact.source]?.confirmed, true, fact.source)
  for (const artifact of artifactsOf(SCRIPT)) {
    const seen = FIXTURE.artifacts[artifact.url]
    assert.deepEqual([seen?.status, seen?.confirmed, seen?.check], [200, true, artifact.check], artifact.url)
  }
  for (const step of stepsOf('exhibit')) assert.equal(FIXTURE.quotes[step.id]?.confirmed, true, step.id)
  for (const step of stepsOf('video')) {
    const seen = FIXTURE.videos[step.media.url]
    assert.deepEqual([seen?.status, seen?.title, seen?.publisher, seen?.confirmed], [200, step.media.title, step.media.publisher, true], step.media.url)
    const parsed = parseMediaUrl(step.media.url)
    assert.equal(parsed?.provider, step.media.provider)
    assert.equal(parsed.url, step.media.url, 'stored as the canonical address')
    assert.ok(step.credits?.length && step.credits[0].who === step.media.publisher, step.id)
  }
  assert.deepEqual([...new Set(stepsOf('video').map((step) => step.media.publisher))].sort(), ['Anthropic', 'European Parliament', 'Google DeepMind', 'IBM Research', 'Nobel Prize', 'OpenAI', 'TED'])
})

test('credits: every video, the faces and the art, each with its license', () => {
  const credits = [...SCRIPT.credits, ...SCRIPT.steps.flatMap((step) => step.credits || [])]
  assert.ok(credits.some((c) => /Fraunces/.test(c.what) && /Open Font License/.test(c.license)))
  assert.ok(credits.some((c) => /kit/.test(c.what) && c.license === 'MIT'))
  assert.equal(credits.filter((c) => c.what.startsWith('Video: ')).length, 12)
  for (const c of credits) assert.match(c.url, /^https:\/\//)
})

// ---- the drawn exhibits ------------------------------------------------------------------------------------------

test('each moment is an exhibit slate in its era palette and faces: the heading opens its source, the artifacts card the primary artifact, the videos play in place', () => {
  for (const x of stepsOf('exhibit')) {
    const step = AI.steps.find((s) => s.stepId === x.pathStepId)
    const slate = PACK.content.steps[step.stepId].slate
    const era = SCRIPT.eras.find((e) => e.id === x.era)
    const byId = new Map(slate.nodes.map((node) => [node.options.id, node.options]))
    assert.equal(byId.get(`${step.stepId}-f`).fillGradient.stops[0].color, era.palette.bg, `${step.stepId} frame`)
    assert.equal(slate.options.containerStyle.backgroundColor, era.palette.bg)
    const head = byId.get(`${step.stepId}-h`)
    assert.equal(head.fontFamily, 'Fraunces')
    assert.ok(head.text.includes(step.when) && head.text.includes(step.title))
    assert.equal(head.link.data, step.facts[0].source)
    assert.equal(byId.get(`${step.stepId}-a`).link.data, x.artifacts[0].url)
    const story = byId.get(`${step.stepId}-s`)
    assert.ok(story.text.includes(x.quote.text) && story.link.data === x.quote.source)
    for (const fact of step.facts) assert.ok(slate.nodes.some((node) => node.options.text === factNoteText(fact) && node.options.link?.data === fact.source))
    const videos = SCRIPT.steps.filter((s) => s.kind === 'video' && s.slateRef === step.stepId).map((s) => s.media.url)
    assert.deepEqual(slate.nodes.filter((node) => node.options.media).map((node) => node.options.media.url), videos, `${step.stepId} videos`)
    // no plain default note: every note with words is set in a self-hosted face, every one is placed (locked)
    for (const node of slate.nodes.filter((n) => n.options.text)) assert.ok(SELF_HOSTED_FONTS.includes(node.options.fontFamily), `${node.options.id} ${node.options.fontFamily}`)
    assert.ok(slate.nodes.filter((n) => !n.options.media).every((n) => n.options.isLocked === true), `${step.stepId} is locked`)
  }
})

test('the overview is a timeline in three era bands, each card opens its moment, and the deck plays its chapters', () => {
  const overview = PACK.content.steps.overview
  const byId = new Map(overview.slate.nodes.map((node) => [node.options.id, node.options]))
  assert.equal(momentEras.length, 3)
  for (const era of momentEras) {
    const band = byId.get(`overview-${era.id}-band`)
    assert.equal(band.fillGradient.stops[0].color, era.palette.bg)
    assert.ok(band.text.includes(era.title) && band.text.includes(era.span))
  }
  assert.ok(!byId.has('overview-opening-band'), 'the opening era frames the course, not the timeline')
  const moments = AI.steps.filter((step) => step.parentStepId === 'overview')
  assert.deepEqual(Object.values(overview.drills).sort(), moments.map((m) => m.stepId).sort())
  for (const [noteId, stepId] of Object.entries(overview.drills)) {
    const card = byId.get(noteId)
    const era = SCRIPT.eras.find((e) => e.id === moments.find((m) => m.stepId === stepId).era)
    assert.equal(card.borderColor, era.palette.accent)
    assert.notEqual(card.isLocked, true, 'Start course links each card, and the applier skips a locked note')
  }
  assert.ok(overview.deck.viewpoints.length >= 5)
  assert.equal(overview.deck.style.id, 'editorial')
})

test('paragraphs: a gap is a zero-width line, a paragraph set as the note itself keeps its style, the height fits the drawn lines', () => {
  const one = paragraphs([{ text: 'Title', size: 40, bold: true, color: '#111111' }, { text: '', size: 10 }, { text: 'Body words', size: 20, color: '#222222' }], 'Lora', 400, 20, 1.3, { size: 20, color: '#222222' })
  assert.equal(one.text, `Title\n${GAP_LINE}\nBody words`)
  assert.deepEqual(one.textLines, [{ fontSize: 40, color: '#111111', weight: 'bold' }, { fontSize: 10 }, null])
  // the first line, then 1.2 x the line above and 0.1 x its own per line (the engine's top-aligned step), padding
  assert.equal(one.height, Math.ceil(40 * 1.05 + (1.2 * 40 + 1) + (1.2 * 10 + 2) + 0.3 * 20 + 14 + 40))
  assert.deepEqual(Object.keys(one.inset), ['left', 'right', 'top'])
  assert.equal(shortDate('2017-06'), 'Jun 2017')
  assert.equal(shortDate('2010'), '2010')
})
