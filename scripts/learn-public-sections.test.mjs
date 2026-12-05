// Section-parallel drafting in the public course builder (server/learn/public-builder.mjs, draftMode 'sections'): the
// plan (outline_course), every section written at once from it (draft_course_section), each section checked before the
// quality review (sectionLint and check_course_section) and written once more when marked down, and a self-review that
// rewrites only the sections the review names. The real policy, source checker, ledger, script helpers and compiler;
// the model is a stand-in that answers the three new tools and hands the rest to the fixture's model.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  PUBLIC_BUILD_LIMITS, fitSection, toolFields, lengthPlan, lengthPlanOf, outlinePlan, sectionAllotments, sectionCatalog, sectionLint, outlineSourceIds,
} from '../web/app/server/learn/public-builder.mjs'
import { courseQuality } from '../web/app/imports/api/common/learn/course-quality.mjs'
import { DRAFT, NOW, varied, world, guest, promptTextOf } from './public-builder-fixture.mjs'

// the fixture's varied course, its checks testing other moments than its timelines (sectionLint would send it back)
const COURSE = (() => {
  const course = varied(DRAFT)
  const places = [[{ label: 'Vostok 1', at: 1961 }, { label: 'Saturn V first flight', at: 1967 }], [{ label: 'Apollo 8', at: 1968 }, { label: 'Skylab', at: 1973 }]]
  course.sections.forEach((section, i) => {
    section.check.questions = section.check.questions.map((q) => {
      if (q.type === 'place') return { ...q, chips: places[i] }
      if (q.type === 'rank') return { ...q, items: ['Mercury', 'Gemini', 'Apollo'], answer: ['Mercury', 'Gemini', 'Apollo'] }
      return q
    })
  })
  // a third real exhibit, so the course has what 10 minutes needs (the gate's own shape items all pass)
  const s1 = course.sections[0].steps
  s1.splice(s1.findIndex((step) => step.title === 'A made-up moment'), 0, { kind: 'exhibit', title: 'The Apollo program', when: '1961', artifactIds: ['a2'], whatChanged: 'The program carried twelve astronauts to the Moon.', whyItMattered: 'It set the goal the race ran toward.', scene: 'road-ahead', alt: 'A road toward the horizon' })
  return course
})()
const OUTLINE = {
  title: COURSE.title, summary: COURSE.summary, badgeName: COURSE.badgeName, overview: COURSE.overview, finale: COURSE.finale,
  sections: COURSE.sections.map((s, i) => ({
    title: s.title, span: s.span, palette: s.palette,
    ideas: [{ idea: i ? 'Apollo 11' : 'Sputnik 1', facts: i ? 'landed on the Moon on July 20, 1969' : 'launched in October 1957', sourceIds: i ? ['a1', 'a3'] : ['a4'] }],
    asks: [{ teaches: 'when', kind: 'timeline', uses: 'the dates' }], checkFacts: ['a date'],
  })),
}
const sectionOf = (i) => { const { title, span, palette, colors, steps, check } = COURSE.sections[i]; return structuredClone({ title, span, palette, colors, steps, check }) }
const GOOD = { scores: { accuracy: 4, clarity: 4, depth: 4, engagement: 4, sources: 4 }, findings: [] }
const which = (options) => Number(/Write section (\d+) of the plan/.exec(promptTextOf(options))?.[1]) - 1
const FIX_MARK = /What a review of it found/

// the stand-in for the three section-parallel tools; everything else goes to the fixture's model
function sectionWorld({ outline = () => OUTLINE, section = (options) => sectionOf(which(options)), check = () => GOOD, review, tiers = { ann: 'member' } } = {}) {
  let w = null
  const request = async (options, principal) => {
    const name = options.function_call?.name
    const answer = { outline_course: outline, draft_course_section: section, check_course_section: check }[name]
    if (!answer) return w.ai.request(options, principal)
    w.ai.calls.push(options)
    if (w.ai.state.action) w.ai.state.action.spentMicros += 20_000
    const input = answer(options)
    return { json: { content: [{ type: 'tool_use', name, input: structuredClone(input ?? {}) }] } }
  }
  w = world({ review, tiers, builderDeps: { draftMode: 'sections', request } })
  return w
}
const named = (w, name) => w.ai.calls.filter((c) => c.function_call?.name === name)
// the calls of one kind before the quality review (the self-review after it may rewrite a whole fallback draft)
const beforeReview = (w, name) => {
  const all = w.ai.calls.filter((c) => c.function_call)
  const at = all.findIndex((c) => c.function_call.name === 'review_course')
  return all.slice(0, at < 0 ? all.length : at).filter((c) => c.function_call.name === name)
}
const ann = { kind: 'person', userId: 'ann' }
async function build(w, minutes = 10) {
  const started = await w.builder.start(ann, { topic: 'The race to the Moon' })
  return w.builder.answer(ann, { draftId: started.draftId, audience: 'new', minutes })
}

// ---- the plan's arithmetic (pure) -----------------------------------------------------------------------------------

test('each section\'s share adds up to the length plan the whole draft is given, and the outline is told the counts', () => {
  for (const minutes of [10, 15, 30]) {
    const plan = lengthPlanOf(minutes)
    const shares = sectionAllotments(minutes)
    assert.equal(shares.length, plan.sections, `${minutes}: one share per section`)
    assert.equal(shares.reduce((n, s) => n + s.exhibits, 0), plan.exhibits, `${minutes}: exhibits`)
    assert.equal(shares.reduce((n, s) => n + s.asks, 0), plan.asks, `${minutes}: interactions`)
    assert.equal(shares.filter((s) => s.reflect).length, plan.reflects, `${minutes}: reflections`)
    assert.ok(shares.every((s) => s.exhibits >= 1 && s.asks >= 1), `${minutes}: every section has an exhibit and an interaction`)
    assert.match(lengthPlan(minutes), new RegExp(`${plan.sections} sections, each a chapter, its exhibits \\(${plan.exhibits} in all`), 'the whole draft keeps its plan')
    const said = outlinePlan(minutes)
    assert.match(said, /keep these counts exactly/)
    shares.forEach((s, i) => assert.match(said, new RegExp(`section ${i + 1}: a chapter, ${s.exhibits} exhibits?, ${s.asks} interactions?`)))
  }
  assert.deepEqual(sectionAllotments(7), [], 'a length the gate does not know has no plan')
  assert.equal(outlinePlan(7), 'none')
})

test('a section reads the full pages of its own sources and only what the others say', () => {
  const sources = { artifacts: [
    { id: 'a1', type: 'page', title: 'One', url: 'https://a.example/1', check: 'one fact', excerpt: 'x'.repeat(6000) },
    { id: 'a2', type: 'page', title: 'Two', url: 'https://b.example/2', check: 'two fact', excerpt: 'the page of two' },
  ], quotes: [], videos: [] }
  const mine = sectionCatalog(sources, ['a1'])
  assert.equal(mine.artifacts[0].page.length, 6000, 'its own page in full, past the whole draft\'s share per source')
  assert.ok(!('page' in mine.artifacts[1]), 'another section\'s source by what it says only')
  assert.equal(mine.artifacts[1].says, 'two fact')
  assert.ok(!JSON.stringify(mine).includes('https://'), 'no address reaches the model')
  assert.deepEqual(outlineSourceIds({ ideas: [{ sourceIds: ['a2', 'a1'] }, { sourceIds: ['a1'] }, {}] }), ['a2', 'a1'])
})

test('code marks an exhibit that packs several ideas and a check question that repeats an earlier interaction', () => {
  const clean = sectionOf(0)
  assert.deepEqual(sectionLint(clean, COURSE.overview.steps), [], 'the plain section passes')
  const dense = structuredClone(clean)
  dense.steps[1] = { ...dense.steps[1], whatChanged: 'One. Two. Three. Four.', whyItMattered: 'Five.' }
  const long = structuredClone(clean)
  long.steps[1] = { ...long.steps[1], whatChanged: 'a'.repeat(PUBLIC_BUILD_LIMITS.exhibitChars), whyItMattered: 'b' }
  assert.match(sectionLint(dense)[0], /holds more than one idea/)
  assert.match(sectionLint(long)[0], /holds more than one idea/)
  // the section's timeline placed Sputnik 1 and Apollo 11 already: a check question on the same chips is a repeat
  const repeat = structuredClone(clean)
  repeat.check.questions.push({ type: 'place', prompt: 'Place them again', chips: [{ label: 'Sputnik 1', at: 1957 }, { label: 'Apollo 11', at: 1969 }], citeIds: ['a4'] })
  const said = sectionLint(repeat)
  assert.equal(said.length, 1, said.join(' | '))
  assert.ok(said.every((s) => /uses the same items as the earlier timeline/.test(s)))
  // and an interaction in an earlier section counts too
  const later = structuredClone(sectionOf(1))
  later.check.questions = [{ type: 'rank', prompt: 'Order them', items: ['Sputnik 1', 'Apollo 11', 'Apollo 17'], answer: ['Sputnik 1', 'Apollo 11', 'Apollo 17'], citeIds: ['a4'] }]
  later.steps = later.steps.filter((s) => s.kind !== 'timeline')
  assert.equal(sectionLint(later, clean.steps).length, 1)
  assert.equal(sectionLint(later, []).length, 0)
})

test('a section that wrote more than its share is held to it, the column steps and questions going first', () => {
  const raw = {
    title: 'T', steps: [
      { kind: 'chapter', headline: 'One' }, { kind: 'chapter', headline: 'Two' },
      { kind: 'exhibit', title: 'E1' }, { kind: 'poll', prompt: 'P' }, { kind: 'exhibit', title: 'E2' }, { kind: 'video', videoId: 'v1' },
      { kind: 'predict', prompt: 'Guess' }, { kind: 'exhibit', title: 'E3' }, { kind: 'estimate', prompt: 'How many' }, { kind: 'artifact', artifactId: 'a1' }, { kind: 'reflect', prompt: 'R' },
    ],
    check: { questions: [{ type: 'single', prompt: 'q1' }, { type: 'place', prompt: 'q2' }, { type: 'truefalse', prompt: 'q3' }, { type: 'estimate', prompt: 'q4' }, { type: 'multi', prompt: 'q5' }] },
  }
  const fitted = fitSection(raw, { exhibits: 2, asks: 2, reflect: false, questions: 3 })
  assert.deepEqual(fitted.steps.map((s) => s.title || s.headline || s.prompt || s.kind), ['One', 'E1', 'E2', 'Guess', 'How many'], 'the poll, the third exhibit, the video, the paper and the reflection go')
  assert.deepEqual(fitted.check.questions.map((q) => q.prompt), ['q1', 'q2', 'q4'], 'the two later column questions go, the order stays')
  assert.equal(fitSection(raw, { exhibits: 3, asks: 3, reflect: true, questions: 3 }).steps.filter((s) => s.kind === 'reflect').length, 1)
  assert.deepEqual(raw.steps.length, 11, 'the agent\'s own section is not changed')
})

test('a field Muse Ember spells as text with the rest of the call and its closing brace is read', () => {
  const sections = [{ title: 'A', ideas: [{ idea: 'x', sourceIds: ['a1'] }] }]
  const text = `${JSON.stringify(sections)}, "summary": "S", "title": "T"}`
  const got = toolFields({ overview: { steps: [] }, sections: text }, ['overview', 'sections', 'finale'])
  assert.deepEqual(got.sections, sections)
  const finale = `${JSON.stringify(sections)}, "finale": {"headline": "H"}}`
  assert.deepEqual(toolFields({ sections: finale }, ['overview', 'sections', 'finale']).finale, { headline: 'H' })
  assert.equal(typeof toolFields({ sections: '[{"title": ' }, ['sections']).sections, 'string', 'text that spells nothing stays as it was')
})

// ---- the build ------------------------------------------------------------------------------------------------------

test('sections mode: the plan, then every section in its own call, each checked, then the review; never the whole-course draft', async () => {
  const w = sectionWorld()
  const out = await build(w)
  assert.equal(out.stage, 'ready', JSON.stringify(out.failure))
  assert.equal(named(w, 'draft_course_script').length, 0, 'no whole-course draft')
  const order = w.ai.calls.filter((c) => c.function_call).map((c) => c.function_call.name)
  assert.equal(order[0], 'classify_course_topic')
  assert.equal(order[1], 'outline_course')
  assert.deepEqual(order.slice(2, 4), ['draft_course_section', 'draft_course_section'], 'both sections, each in its own call')
  assert.deepEqual(order.slice(4, 6), ['check_course_section', 'check_course_section'], 'each checked before the review')
  assert.equal(order[6], 'review_course')
  // each section call names its section and carries its share of the length, and the plan as data
  const [first, second] = named(w, 'draft_course_section')
  assert.equal(which(first), 0)
  assert.equal(which(second), 1)
  assert.match(promptTextOf(first), /Its length: a chapter, 2 exhibits, 1 interaction between them, and a check of 3 questions/)
  assert.match(promptTextOf(second), /Its length: a chapter, 1 exhibit, 1 interaction between them, and a check of 3 questions/)
  assert.match(promptTextOf(first), /<data name=\\"outline\\">/)
  assert.equal(named(w, 'outline_course')[0].maxTokens, 24000)
  // the course is the sections as written, assembled the way a whole draft is
  assert.deepEqual(out.sections.map((s) => s.sectionId), ['overview', 's1', 's2', 'finale'])
  assert.equal(out.title, COURSE.title)
  assert.equal(out.sections.find((s) => s.sectionId === 's1').steps.filter((s) => s.kind === 'exhibit').length, 2, 'the made-up exhibit dropped as in a whole draft')
  const final = await w.builder.finalScript(ann, { draftId: out.draftId })
  assert.deepEqual(final.problems, [], JSON.stringify(final.problems))
  const gate = courseQuality({ script: final.script, course: { path: final.path }, minutes: 10, eraCheckQuestions: final.eraCheckQuestions, rubric: final.rubric, now: NOW })
  for (const id of ['schema', 'contrast', 'cites', 'exhibit_sources', 'finale', 'engagement', 'exhibits', 'time', 'column-share', 'interaction-runs']) assert.equal(gate.items.find((i) => i.id === id).pass, true, id)
})

test('a section the check marks down is written once more with the findings; a rewrite that breaks the shape is not kept', async () => {
  // s2 scores 3 on depth: rewritten with its findings; s1 holds 4s: left alone
  const check = (options) => (/One giant leap/.test(promptTextOf(options)) ? { scores: { ...GOOD.scores, depth: 3 }, findings: ['Add the date of the landing.'] } : GOOD)
  const fixedText = 'People walked on the Moon on July 20, 1969, retold.'
  const w = sectionWorld({
    check,
    section: (options) => {
      const raw = sectionOf(which(options))
      if (FIX_MARK.test(promptTextOf(options))) raw.steps = raw.steps.map((s) => (s.kind === 'exhibit' && s.artifactIds?.includes('a1') ? { ...s, whatChanged: fixedText } : s))
      return raw
    },
  })
  const out = await build(w)
  const sections = named(w, 'draft_course_section')
  assert.equal(sections.length, 3, 'two sections, then the one marked down again')
  assert.equal(which(sections[2]), 1)
  assert.match(promptTextOf(sections[2]), FIX_MARK)
  assert.match(promptTextOf(sections[2]), /Add the date of the landing/)
  assert.match(promptTextOf(sections[2]), /<data name=\\"findings\\">/)
  assert.ok(JSON.stringify(out.sections).includes('retold'), 'the rewrite stands')

  // a rewrite that loses the section's check (the gate's era_checks then fails) is not kept
  const broken = sectionWorld({
    check: () => ({ scores: { ...GOOD.scores, clarity: 3 }, findings: ['Clearer.'] }),
    section: (options) => (FIX_MARK.test(promptTextOf(options)) ? { ...sectionOf(which(options)), check: { questions: [] }, steps: sectionOf(which(options)).steps.map((s) => (s.kind === 'chapter' ? { ...s, body: 'BROKEN REWRITE' } : s)) } : sectionOf(which(options))),
  })
  const kept = await build(broken)
  assert.equal(named(broken, 'draft_course_section').length, 4)
  assert.ok(!JSON.stringify(kept.sections).includes('BROKEN REWRITE'), 'the first sections stand')
  assert.equal(kept.sections.find((s) => s.sectionId === 's1').questions, 3)
})

test('code\'s own findings send a section back even when the check scores it well', async () => {
  const dense = (i) => { const raw = sectionOf(i); raw.steps = raw.steps.map((s) => (s.kind === 'exhibit' && s.artifactIds?.includes('a4') ? { ...s, whatChanged: 'One. Two. Three. Four.' } : s)); return raw }
  const w = sectionWorld({ section: (options) => (FIX_MARK.test(promptTextOf(options)) ? sectionOf(which(options)) : dense(which(options))) })
  await build(w)
  const fixes = named(w, 'draft_course_section').filter((c) => FIX_MARK.test(promptTextOf(c)))
  assert.equal(fixes.length, 1)
  assert.equal(which(fixes[0]), 0)
  assert.match(promptTextOf(fixes[0]), /holds more than one idea/)
})

test('the self-review in sections mode rewrites only the sections the review names, and the finale through the revise call', async () => {
  let reviews = 0
  const review = () => (++reviews === 1
    ? { scores: { accuracy: 4, clarity: 3, depth: 3, engagement: 4, sources: 3 }, findings: [{ sectionId: 's2', text: 'Teach the Saturn V before asking about it.' }, { sectionId: 'finale', text: 'The finale promises orbital mechanics.' }] }
    : { scores: { accuracy: 4, clarity: 4, depth: 4, engagement: 4, sources: 4 }, findings: [] })
  const w = sectionWorld({ review })
  const out = await build(w)
  assert.equal(named(w, 'draft_course_script').length, 0, 'never a whole-course rewrite')
  const fixes = named(w, 'draft_course_section').filter((c) => FIX_MARK.test(promptTextOf(c)))
  assert.equal(fixes.length, 1, 'only s2')
  assert.equal(which(fixes[0]), 1)
  assert.match(promptTextOf(fixes[0]), /Teach the Saturn V/)
  const revise = named(w, 'revise_course_section')
  assert.equal(revise.length, 1, 'the finale, through the revise call')
  assert.match(promptTextOf(revise[0]), /orbital mechanics/)
  assert.match(promptTextOf(revise[0]), /Name only what the sections teach: The start of the race; Apollo/)
  assert.equal(out.rubric.mean, 4)
  assert.deepEqual(out.rubric.history.map((h) => h.mean), [3.4])
})

test('a plan or a section that does not come back falls back to the whole-course draft', async () => {
  const noPlan = sectionWorld({ outline: () => ({ title: 'Nothing planned' }) })
  const a = await build(noPlan)
  assert.equal(a.stage, 'ready')
  assert.equal(named(noPlan, 'outline_course').length, 2, 'the plan is asked for once more')
  assert.equal(beforeReview(noPlan, 'draft_course_script').length, 1, 'then the whole course in one call')
  assert.equal(named(noPlan, 'draft_course_section').length, 0)

  let n = 0
  const noSection = sectionWorld({ section: (options) => (which(options) === 1 ? { title: 'empty' } : (n += 1, sectionOf(0))) })
  const b = await build(noSection)
  assert.equal(b.stage, 'ready')
  assert.equal(beforeReview(noSection, 'draft_course_script').length, 1)
  assert.deepEqual(b.sections.map((s) => s.sectionId), ['overview', 's1', 's2', 'finale'])

  // a section whose call threw (its siblings held the build's limit) is asked for again on its own, after them
  let threw = false
  const flaky = sectionWorld({ section: (options) => { if (which(options) === 0 && !threw) { threw = true; throw Object.assign(new Error('held'), { status: 402 }) } return sectionOf(which(options)) } })
  const c = await build(flaky)
  assert.equal(c.stage, 'ready')
  assert.equal(named(flaky, 'draft_course_script').length, 0)
  assert.equal(beforeReview(flaky, 'draft_course_section').length, 3)
})

test('the whole-course draft stays the default', async () => {
  const w = world({ draft: varied(DRAFT) })
  const started = await w.builder.start(guest, { topic: 'The race to the Moon' })
  await w.builder.answer(guest, { draftId: started.draftId, skip: true })
  const names = w.ai.calls.filter((c) => c.function_call).map((c) => c.function_call.name)
  assert.ok(names.includes('draft_course_script'))
  assert.ok(!names.some((n) => ['outline_course', 'draft_course_section', 'check_course_section'].includes(n)))
})
