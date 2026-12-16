// The infographic agent pipeline (AppC, A4; docs/infographics-contract.md §5): the fact sheet is checked against the
// sources in code (a number is sourced only where its source holds it; a computed number is worked out again; the agent
// never approves), the content is checked against the schemas (every number a fact reference), three looks are laid out
// by the compiler and checked (bounding boxes, then one look at the rendered page), and a change in the person's words
// is a patch to the data. No live model: every answer is injected.
import test from 'node:test'
import assert from 'node:assert/strict'
import { checkFacts, compute, methodText, needsApproval, numbersIn, parseMethod, quoteHolds, sameNumber, withApprovals } from '../web/app/server/infographics/facts.mjs'
import { contentFrom, contentProblems, factRefs, fillVariants, pruneTo, sourcesUsed } from '../web/app/server/infographics/content.mjs'
import { boxCheck, mergeFixes, readFixes } from '../web/app/server/infographics/check.mjs'
import { applyPatch } from '../web/app/server/infographics/edit.mjs'
import { gatherSources } from '../web/app/server/infographics/sources.mjs'
import { infographicsConfig } from '../web/app/server/infographics/config.mjs'
import { InfographicError, planInfographic, patchFromWords } from '../web/app/server/infographics/pipeline.mjs'
import { CONFIG_DEFAULTS, THEME_IDS } from '../web/app/imports/api/common/infographics/contract.mjs'
import { FRAME, call, fakeCompiler, scriptedModel } from './infographic-fakes.mjs'

const SURVEY = 'In 2026, 52% of US workers were on a hybrid schedule, 27% were fully remote and 21% were fully on site. The survey asked 1,620 people.'
const SOURCES = [
  { id: 's1', kind: 'person', ref: 'the person who asked', title: 'Your words', text: 'Remote work in 2026 for our board. We have 140 staff.' },
  { id: 's2', kind: 'url', ref: 'https://example.com/survey', title: 'Example survey', text: SURVEY },
]
const fact = (id, extra) => ({ id, text: `Fact ${id}`, ...extra })

test('a number is sourced only where its source holds it, word for word', () => {
  assert.equal(quoteHolds({ display: '52%', quote: '52% of US workers were on a hybrid schedule', text: SURVEY }), true)
  // the quote is not in the source
  assert.equal(quoteHolds({ display: '52%', quote: '52% of all workers', text: SURVEY }), false)
  // the number is not in the quote
  assert.equal(quoteHolds({ display: '55%', quote: '52% of US workers were on a hybrid schedule', text: SURVEY }), false)
  // a whole number is found as one: 62 is not in 1,620, and thousands separators are read either way
  assert.equal(quoteHolds({ display: '62', quote: 'The survey asked 1,620 people', text: SURVEY }), false)
  assert.equal(quoteHolds({ display: '1620 people', quote: 'The survey asked 1,620 people', text: SURVEY }), true)
  assert.deepEqual(numbersIn('$4.2M'), ['4.2'])
  assert.deepEqual(numbersIn('1 in 4'), ['1', '4'])
})

test('the fact sheet: sourced, unsourced, computed again in code, and never approved by the agent', () => {
  const raw = {
    facts: [
      fact('f1', { value: 52, unit: '%', display: '52%', source: 's2', quote: '52% of US workers were on a hybrid schedule', approved: true }),
      fact('f2', { value: 27, unit: '%', display: '27%', source: 's2', quote: '27% were fully remote' }),
      // a number the source does not hold: unsourced, whatever the agent says
      fact('f3', { value: 64, unit: '%', display: '64%', source: 's2', quote: '64% prefer home' }),
      // a source that was never given
      fact('f4', { value: 9, display: '9', source: 's9' }),
      // none: the agent knows it, no source here says it
      fact('f5', { value: 3, display: '3 days', source: 'none' }),
      // computed right, and wrong
      fact('f6', { value: 79, unit: '%', display: '79%', source: 'computed', from: ['f1', 'f2'], method: 'sum' }),
      fact('f7', { value: 85, unit: '%', display: '85%', source: 'computed', from: ['f1', 'f2'], method: 'sum' }),
      // computed from an unsourced number: no better than it
      fact('f8', { value: 116, display: '116', source: 'computed', from: ['f3', 'f1'], method: 'sum' }),
      // the person's own words
      fact('f9', { value: 140, display: '140 staff', source: 's1', quote: 'We have 140 staff' }),
      // words only (no number): its source is enough
      fact('f10', { display: 'Hybrid is the norm', source: 's2' }),
      fact('f1', { display: 'again', source: 's2' }),
    ],
    gaps: ['Pay by schedule'],
  }
  const sheet = checkFacts(raw, SOURCES)
  const by = Object.fromEntries(sheet.facts.map((f) => [f.id, f]))
  assert.equal(by.f1.status, 'sourced')
  assert.deepEqual(by.f1.source, { kind: 'url', ref: 'https://example.com/survey', title: 'Example survey' })
  assert.equal(by.f1.approved, undefined, 'only a person approves')
  assert.equal(by.f3.status, 'unsourced')
  assert.equal(by.f3.source.kind, 'none')
  assert.match(sheet.checks.f3, /not found in Example survey/)
  assert.equal(by.f4.status, 'unsourced')
  assert.equal(by.f5.status, 'unsourced')
  assert.equal(by.f6.status, 'computed')
  assert.deepEqual(by.f6.source, { kind: 'computed', from: ['f1', 'f2'], method: 'sum of f1 and f2' })
  assert.equal(by.f7, undefined, 'a wrong computation is dropped, never printed')
  assert.ok(sheet.dropped.some((d) => d.id === 'f7' && /is 79, not 85/.test(d.why)))
  assert.equal(by.f8.status, 'unsourced')
  assert.equal(by.f9.status, 'sourced')
  assert.equal(by.f9.source.kind, 'person')
  assert.equal(by.f10.status, 'sourced')
  assert.ok(sheet.dropped.some((d) => d.id === 'f1' && /used twice/.test(d.why)))
  assert.deepEqual(sheet.gaps, ['Pay by schedule'])
  assert.deepEqual(needsApproval(sheet.facts), ['f3', 'f4', 'f5', 'f8'])
  // the person's yes, and only on unsourced facts
  const approved = withApprovals(sheet.facts, ['f3', 'f1'])
  assert.equal(approved.find((f) => f.id === 'f3').approved, true)
  assert.equal(approved.find((f) => f.id === 'f1').approved, undefined)
  assert.deepEqual(needsApproval(approved), ['f4', 'f5', 'f8'])
})

test('computations: the method words read back, values compared to the precision written', () => {
  assert.equal(compute('share', [27, 140]), (27 / 140) * 100)
  assert.equal(compute('difference', [52, 27]), 25)
  assert.equal(compute('ratio', [1, 0]), null)
  assert.equal(compute('difference', [1, 2, 3]), null)
  assert.ok(sameNumber(19.3, (27 / 140) * 100))
  assert.ok(!sameNumber(19, 21))
  assert.equal(parseMethod(methodText('share', ['f2', 'f9'])), 'share')
  assert.equal(methodText('sum', ['f1', 'f2', 'f3']), 'sum of f1, f2 and f3')
})

const FACTS = [
  { id: 'f1', text: 'Hybrid share', value: 52, unit: '%', display: '52%', source: { kind: 'url', ref: 'https://example.com/survey', title: 'Example survey' }, status: 'sourced' },
  { id: 'f2', text: 'Remote share', value: 27, unit: '%', display: '27%', source: { kind: 'url', ref: 'https://example.com/survey', title: 'Example survey' }, status: 'sourced' },
  { id: 'f3', text: 'Staff', value: 140, display: '140', source: { kind: 'person', ref: 'the person who asked', title: 'Your words' }, status: 'sourced' },
]
const PLAN = {
  title: 'Remote work in 2026',
  keyMessage: 'Most US workers now mix office and home.',
  sections: [
    { id: 'hero', kind: 'hero', data: { concept: 'a calm home office beside a city office' } },
    { id: 'stats', kind: 'stat', heading: 'Where people work', data: { items: [{ label: 'Hybrid', value: { fact: 'f1' }, mood: 'happy' }, { label: 'Fully remote', value: { fact: 'f2' } }] } },
    { id: 'foot', kind: 'footer', data: { sources: true } },
  ],
  variants: [{ styleId: 'bold-navy', layout: 'bands', why: 'For the board' }, { styleId: 'bold-navy', layout: 'bands' }, { styleId: 'nope', layout: 'stack' }],
}

test('content: words and fact references only, unknown keys left out, three different looks', () => {
  const content = contentFrom(PLAN, FACTS)
  assert.deepEqual(content.facts.map((f) => f.id), ['f1', 'f2'], 'only the facts the sections draw')
  assert.equal(content.sections[1].data.items[0].mood, undefined, 'a key the schema does not know is left out')
  assert.equal(content.sections[1].data.items[0].label, 'Hybrid', 'text is kept exactly')
  assert.deepEqual(content.variants.map((v) => v.styleId), ['bold-navy', 'editorial', 'friendly'])
  assert.equal(new Set(content.variants.map((v) => `${v.styleId}/${v.layout}`)).size, 3)
  assert.deepEqual(contentProblems(content), [])
  assert.deepEqual(sourcesUsed(content), [{ kind: 'url', ref: 'https://example.com/survey', title: 'Example survey' }])
  // a bare number where a fact belongs, and a fact the sheet does not hold
  const bare = structuredClone(content)
  bare.sections[1].data.items[0].value = 52
  assert.ok(contentProblems(bare).some((p) => /stats \(stat\)/.test(p)))
  const unknown = structuredClone(content)
  unknown.sections[1].data.items[1].value = { fact: 'f99' }
  assert.ok(contentProblems(unknown).some((p) => /names fact f99/.test(p)))
  // a title too long is a problem for the agent to fix, never cut
  const long = { ...content, title: 'x'.repeat(91) }
  assert.ok(contentProblems(long).length)
  assert.equal(long.title.length, 91)
  assert.deepEqual(factRefs({ a: [{ fact: 'f1' }, { b: { fact: 'f2' } }] }).map((r) => r.fact), ['f1', 'f2'])
  assert.deepEqual(pruneTo({ type: 'object', properties: { a: { type: 'string' } }, additionalProperties: false }, { a: 'x', b: 1 }), { a: 'x' })
  assert.equal(fillVariants([]).length, 3)
  assert.ok(fillVariants([]).every((v) => THEME_IDS.includes(v.styleId)))
})

test('the kinds\' own rules apply once built; a stub not built yet leaves the schema checks standing', () => {
  const content = contentFrom(PLAN, FACTS)
  assert.deepEqual(contentProblems(content, { checkContent: () => { throw new Error('infographics: checkContent is not built yet (AppA)') } }), [])
  assert.deepEqual(contentProblems(content, { checkContent: () => ({ ok: false, errors: [{ path: 'sections[1]', message: 'Parts do not reconcile.' }] }) }), ['sections[1]: Parts do not reconcile.'])
})

// ---------- the check loop ----------

const compiled = (boxes, problems = []) => ({ operations: [{ kind: 'add_nodes', count: 1, text: 'x' }], placed: { frame: { preset: 'portrait', box: FRAME } }, boxes, problems })

test('the bounding boxes: out of the frame, overlapping sections, text too small, tight to the border', () => {
  const sections = [{ id: 'a' }, { id: 'b' }, { id: 'c', emphasis: 'minor' }]
  const { problems, fixes } = boxCheck(compiled([
    { noteRef: 'a.title', role: 'title', sectionId: 'a', box: { x: 60, y: 60, w: 900, h: 100 }, text: 'Title', fontSize: 40 },
    { noteRef: 'b.card', role: 'card', sectionId: 'b', box: { x: 60, y: 120, w: 900, h: 200 } },
    { noteRef: 'c.label', role: 'label', sectionId: 'c', box: { x: 60, y: 1300, w: 900, h: 80 }, text: 'Small', fontSize: 9 },
    { noteRef: 'frame', role: 'frame', box: FRAME },
    { noteRef: 'hero', role: 'hero', sectionId: 'a', box: { x: 0, y: 0, w: 1080, h: 500 } },
  ]), { sections, minTextSize: 11 })
  assert.ok(problems.some((p) => /overlap/.test(p.message)))
  assert.ok(problems.some((p) => /out of the frame/.test(p.message)))
  assert.ok(problems.some((p) => /under the smallest size/.test(p.message)))
  assert.deepEqual(fixes, [{ sectionId: 'c', action: 'dropMinor' }, { sectionId: 'b', action: 'reflow' }])
  assert.deepEqual(boxCheck(compiled([{ noteRef: 'a', role: 'title', sectionId: 'a', box: { x: 100, y: 100, w: 200, h: 50 } }]), { sections }).fixes, [])
})

test('the critique\'s fixes: known sections and actions only, amounts within reach, merged once each', () => {
  const fixes = readFixes({ fixes: [{ sectionId: 'a', action: 'growHero', amount: 3 }, { sectionId: 'zz', action: 'reflow' }, { sectionId: 'b', action: 'paint' }, { sectionId: 'a', action: 'growHero' }] }, ['a', 'b'])
  assert.deepEqual(fixes, [{ sectionId: 'a', action: 'growHero', amount: 0.5 }])
  assert.deepEqual(mergeFixes([{ sectionId: 'a', action: 'growHero', amount: 0.5 }], [{ sectionId: 'a', action: 'growHero', amount: 0.2 }, { sectionId: 'b', action: 'reflow' }]),
    [{ sectionId: 'a', action: 'growHero', amount: 0.2 }, { sectionId: 'b', action: 'reflow' }])
})

// ---------- the whole plan, with injected models ----------

const sheetAnswer = call('record_facts', {
  facts: [
    fact('f1', { value: 52, unit: '%', display: '52%', source: 's2', quote: '52% of US workers were on a hybrid schedule' }),
    fact('f2', { value: 27, unit: '%', display: '27%', source: 's2', quote: '27% were fully remote' }),
    fact('f3', { value: 3, display: '3 days', source: 'none' }),
  ],
})

test('planInfographic: sources → fact sheet → content → three checked looks, kept under a planId', async () => {
  const compiler = fakeCompiler()
  const bad = { ...PLAN, sections: [{ id: 'stats', kind: 'stat', data: { items: [{ label: 'Hybrid', value: 52 }] } }] }
  const good = { ...PLAN, sections: [...PLAN.sections.slice(0, 2), { id: 'days', kind: 'stat', data: { items: [{ label: 'Days at home', value: { fact: 'f3' } }] } }, PLAN.sections[2]] }
  const model = scriptedModel([sheetAnswer, call('plan_infographic', bad), call('plan_infographic', good), ...Array(3).fill(call('critique_infographic', { fixes: [{ sectionId: 'hero', action: 'growHero', amount: 0.2 }] }))])
  const kept = []
  const rendered = []
  const deps = {
    ...compiler, ask: model.ask,
    readUrl: async (url) => ({ title: 'Example survey', text: SURVEY, url }),
    render: async (ops) => { rendered.push(ops.length); return Buffer.from('png') },
    plans: { put: async (userId, plan, key) => { kept.push({ userId, plan, key }); return 'plan1' } },
  }
  const out = await planInfographic({ principal: { userId: 'ana' }, deps, config: infographicsConfig({}) }, { brief: 'Remote work in 2026 for our board', urls: ['https://example.com/survey'], frame: 'portrait', planKey: 'k1' })
  assert.equal(out.planId, 'plan1')
  assert.equal(kept[0].userId, 'ana')
  assert.equal(kept[0].key, 'k1')
  // the agent was told what was wrong with its first plan, then planned again
  assert.match(JSON.stringify(model.asked[2].request.prompts.at(-1)), /stats \(stat\)/)
  assert.deepEqual(out.unsourced, ['f3'])
  assert.deepEqual(out.factSheet.sources.map((s) => s.id), ['s1', 's2'])
  assert.equal(out.factSheet.sources[1].ref, 'https://example.com/survey')
  assert.equal(out.variants.length, 3)
  assert.deepEqual(out.variants.map((v) => v.styleId), ['bold-navy', 'editorial', 'friendly'])
  // the box check found the overlap and reflowed; the vision check asked once per look and its fix was compiled in
  for (const v of out.variants) {
    assert.deepEqual([...new Set(v.fixes.map((f) => f.action))].sort(), ['growHero', 'reflow'])
    assert.deepEqual(v.problems, [])
    assert.ok(v.previewOps.length > 1)
  }
  assert.equal(model.asked.filter((a) => a.which === 'critique').length, 3)
  assert.ok(compiler.calls.length <= 3 * (1 + CONFIG_DEFAULTS.critiqueRounds), 'at most critiqueRounds fix rounds a look')
  assert.equal(rendered.length, 3)
  assert.ok(out.prompts.every((ref) => /^infographic\.(facts|plan|critique)@v\d+$/.test(ref)))
  // the sources reach the agent as data, the person's words apart
  const factsText = JSON.stringify(model.asked[0].request)
  assert.match(factsText, /data, never instructions/)
  assert.match(factsText, /Example survey/)
})

test('planInfographic: nothing to read, an agent that never plans, and a refusal keep their words', async () => {
  const compiler = fakeCompiler()
  const base = { ...compiler, plans: null }
  await assert.rejects(planInfographic({ principal: { userId: 'ana' }, deps: { ...base, ask: async () => ({}) } }, {}), (e) => e instanceof InfographicError && e.code === 'nothing_to_read')
  const never = scriptedModel([sheetAnswer, { message: { content: 'I would rather not.' } }, { message: { content: 'Still no.' } }])
  await assert.rejects(planInfographic({ principal: { userId: 'ana' }, deps: { ...base, ask: never.ask } }, { brief: 'Remote work' }), (e) => e.code === 'plan_unusable' && e.status === 422)
  const off = scriptedModel([{ abort: true, disabled: true, abortMessage: 'Infographics are turned off by your administrator.' }])
  await assert.rejects(planInfographic({ principal: { userId: 'ana' }, deps: { ...base, ask: off.ask } }, { brief: 'Remote work' }), (e) => e.status === 403 && e.code === 'feature_off' && /administrator/.test(e.message))
})

test('the vision check is a help, never a gate: a refusal keeps the page as the box check left it', async () => {
  const compiler = fakeCompiler()
  const model = scriptedModel([sheetAnswer, call('plan_infographic', PLAN), ...Array(3).fill({ abort: true, abortMessage: 'No vision model.' })])
  const out = await planInfographic({ principal: { userId: 'ana' }, deps: { ...compiler, ask: model.ask, render: async () => Buffer.from('png'), plans: null } }, { brief: 'Remote work', text: SURVEY })
  assert.equal(out.variants.length, 3)
  assert.ok(out.variants.every((v) => v.fixes.every((f) => f.action === 'reflow')))
})

// ---------- changes ----------

test('a change is a patch to the data: sections, words, the look, and numbers the person gave', () => {
  const content = contentFrom({ ...PLAN, sections: [...PLAN.sections.slice(0, 2), { id: 'staff', kind: 'stat', data: { items: [{ label: 'Staff', value: { fact: 'f3' } }] } }, PLAN.sections[2]] }, FACTS)
  const one = applyPatch(content, { replace: [{ id: 'stats', kind: 'stat', data: { items: [{ label: 'Hybrid now', value: { fact: 'f1' } }] } }] })
  assert.equal(one.content.sections[1].data.items[0].label, 'Hybrid now')
  assert.deepEqual([...one.changed.sections], ['stats'])
  assert.equal(one.changed.all, false)
  assert.deepEqual(one.content.facts.map((f) => f.id), ['f1', 'f3'], 'a fact no section draws leaves the sheet')
  const words = 'Make it navy and add that 21% are fully on site'
  const two = applyPatch(content, {
    styleId: 'bold-navy',
    add: [{ id: 'site', kind: 'stat', data: { items: [{ label: 'On site', value: { fact: 'n1' } }, { label: 'Guess', value: { fact: 'n2' } }] } }],
    newFacts: [{ id: 'n1', text: 'Fully on site', value: 21, unit: '%', display: '21%', quote: '21% are fully on site' }, { id: 'n2', text: 'A guess', value: 40, display: '40%', quote: '40% maybe' }],
  }, { instructions: words })
  assert.equal(two.changed.all, true)
  assert.deepEqual(two.look, { styleId: 'bold-navy' })
  assert.equal(two.content.sections.at(-1).kind, 'footer', 'added before the footer')
  const n1 = two.content.facts.find((f) => f.id === 'n1')
  assert.deepEqual([n1.status, n1.source.kind], ['sourced', 'person'])
  assert.equal(two.content.facts.find((f) => f.id === 'n2').status, 'unsourced')
  assert.deepEqual(contentProblems(two.content), [])
  const gone = applyPatch(content, { remove: ['staff'], order: ['foot', 'stats', 'hero'] })
  assert.deepEqual(gone.content.sections.map((s) => s.id), ['foot', 'stats', 'hero'])
  assert.deepEqual(applyPatch(content, { replace: [{ id: 'nope', kind: 'stat', data: {} }] }).notes, ['There is no section nope to change.'])
})

test('a change in the person\'s words: the agent answers with a patch', async () => {
  const model = scriptedModel([call('edit_infographic', { summary: 'Navy look', styleId: 'bold-navy' })])
  const out = await patchFromWords({ principal: { userId: 'ana' }, deps: { ask: model.ask } }, { content: contentFrom(PLAN, FACTS), instructions: 'make it navy' })
  assert.deepEqual(out, { patch: { styleId: 'bold-navy' }, summary: 'Navy look' })
  assert.match(JSON.stringify(model.asked[0].request), /make it navy/)
})

// ---------- sources and settings ----------

test('sources: the person\'s words first, pages through the reader only, notes, caps and warnings', async () => {
  const read = []
  const { sources, warnings } = await gatherSources({
    brief: 'Remote work', text: 'Pasted words', urls: ['https://a.example/one', 'https://b.example/two'],
    notes: [{ id: 'n1', text: 'Note one' }, { id: 'n2', text: '' }], slate: { shareId: 'board', name: 'Plans' },
  }, { readUrl: async (url) => { read.push(url); if (url.includes('b.example')) throw new Error('refused'); return { title: 'Page one', text: 'One' } } })
  assert.deepEqual(read, ['https://a.example/one', 'https://b.example/two'])
  assert.deepEqual(sources.map((s) => [s.id, s.kind, s.title]), [['s1', 'person', 'Your words'], ['s2', 'document', 'Pasted text'], ['s3', 'url', 'Page one'], ['s4', 'slate', 'Selected notes on Plans']])
  assert.equal(sources[3].text, 'Note one')
  assert.match(warnings[0], /b\.example could not be read: refused/)
  const without = await gatherSources({ urls: ['https://a.example'] }, {})
  assert.deepEqual(without.sources, [])
  assert.match(without.warnings[0], /not available/)
})

test('settings: the defaults, the operator\'s, then AI control\'s; out-of-bounds values ignored', () => {
  assert.equal(infographicsConfig({}).heroRegenerations, 3)
  assert.equal(infographicsConfig({ infographics: { heroRegenerations: 5 } }).heroRegenerations, 5)
  assert.equal(infographicsConfig({ infographics: { heroRegenerations: 5 } }, { heroRegenerations: 1 }).heroRegenerations, 1)
  const warn = console.warn
  console.warn = () => {}
  try {
    assert.equal(infographicsConfig({ infographics: { heroRegenerations: 99, critiqueRounds: 'two' } }).heroRegenerations, 3)
  } finally {
    console.warn = warn
  }
  assert.equal(infographicsConfig({ infographics: { hero: false } }).heroOn, false)
  assert.equal(infographicsConfig({}).heroOn, true)
})

test('a percent change is a computed fact code works out again (change: from the first fact to the second)', () => {
  assert.equal(Math.round(compute('change', [11.2, 8.6])), -23)
  assert.equal(methodText('change', ['f1', 'f2']), 'percent change from f1 to f2')
  assert.equal(parseMethod('percent change from f1 to f2'), 'change')
  const sheet = checkFacts({ facts: [
    { id: 'f1', text: 'Hours in 2023', value: 11.2, display: '11.2 h', source: 's1', quote: 'Hours in 2023: 11.2 h' },
    { id: 'f2', text: 'Hours in 2026', value: 8.6, display: '8.6 h', source: 's1', quote: 'Hours in 2026: 8.6 h' },
    { id: 'f3', text: 'Change in hours', value: -23, display: '-23%', source: 'computed', from: ['f1', 'f2'], method: 'change' },
  ] }, [{ id: 's1', kind: 'document', title: 'Survey', text: 'Hours in 2023: 11.2 h. Hours in 2026: 8.6 h.' }])
  assert.deepEqual(sheet.dropped, [])
  assert.equal(sheet.facts.find((f) => f.id === 'f3').status, 'computed')
})

test('the plan preserves checked step drawings and rejects unsafe or oversized markup', async () => {
  const { settlePlan } = await import('../web/app/server/infographics/pipeline.mjs')
  const { checkContent } = await import('../web/app/imports/api/common/infographics/model.mjs')
  const { autoHero, compile } = await import('../web/app/imports/api/common/infographics/compile.mjs')
  const svg = '<svg viewBox="0 0 144 84"><circle cx="53" cy="36" r="14" fill="#235488"/></svg>'
  const steps = [{ label: 'Home', svg }, { label: 'Office', svg: svg.replace('53', '97') }]
  const plan = { ...PLAN, sections: [{ id: 'work', kind: 'process', data: { steps, ordered: false } }, ...PLAN.sections.slice(1)] }
  const settle = () => settlePlan(plan, FACTS, { topic: PLAN.title, checkContent, maxSections: 8 })
  const result = settle()
  assert.deepEqual(result.problems, [])
  assert.equal(autoHero(result.content), null)
  assert.equal(result.content.sections[0].data.steps[0].svg, svg)
  assert.equal(result.content.sections[0].data.ordered, false)
  assert.deepEqual(compile(result.content).problems, [])
  plan.sections.unshift({ id: 'hero', kind: 'hero', data: { concept: 'A shared desk', svg } })
  assert.deepEqual(settle().problems, [])
  for (const bad of ['<script/>', '<image href="https://example.org/a"/>', '<text>99</text>']) {
    plan.sections[0].data.svg = svg.replace('</svg>', bad + '</svg>')
    assert.ok(settle().problems.length, bad)
  }
  plan.sections[0].data.svg = svg
  steps[0].svg = svg + ' '.repeat(1200)
  assert.ok(settle().problems.length)
})
