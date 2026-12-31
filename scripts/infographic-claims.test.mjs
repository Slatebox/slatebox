// TEST v2.10.11 infographic assessment (2026-12-05), items 2 and 4: what an infographic says about named products, and
// whether the page is what was asked for.
//   - "Slatebox vs Excalidraw and tldraw" printed "Excalidraw and tldraw grant complete self-hosting freedom" and
//     "Choose Slatebox for database diagrams, Excalidraw for UI mockups": no source said either, and the number check
//     never reads sentences. A sentence that names a product is printed only when a backed fact says it.
//   - A brief that names Slatebox or a product slatebox.com compares it with is grounded in those compare pages.
//   - "X vs Y" is drawn as a comparison section; "the 5 stages" keeps five (the plan is asked once, and fit trims that
//     list last); steps never wear an empty badge; a timeline's pills never repeat its labels.
//   - (PROD 2026-12-06, edges B26) a comparison cell never only repeats its row's or a column's name: on thin input the
//     Key goal and Responsibility cells were filled with the phase names heading the columns.
//   - (12-08 review, edges B25) steps that are a set in no order (ordered: false) draw no arrows between them.
import test from 'node:test'
import assert from 'node:assert/strict'
import { claimBacked, dropUnbackedProductClaims, headerCells, productsIn, tidyComparisons, tidyTimelines, withIcons } from '../web/app/server/infographics/content.mjs'
import { COMPARE_BASE, comparisonAsk, compareUrlsFor, namedProducts, requestedCounts } from '../web/app/server/infographics/compare.mjs'
import { planAdvice, planInfographic, settlePlan } from '../web/app/server/infographics/pipeline.mjs'
import { fitOperations } from '../web/app/server/infographics/fit.mjs'
import { gatherSources } from '../web/app/server/infographics/sources.mjs'
import { sourceArgs } from '../web/app/server/actions/infographics/plan.mjs'
import { sourceCharsOf } from '../web/app/server/infographics/cost.mjs'
import { infographicsConfig } from '../web/app/server/infographics/config.mjs'
import { call, fakeCompiler, scriptedModel } from './infographic-fakes.mjs'

const BRIEF = 'Make an infographic: Slatebox vs Excalidraw and tldraw for open-source teams'
const COMPARE_TLDRAW = 'tldraw is source-available: production use needs a paid license. Slatebox is MIT licensed and can be self-hosted as one container.'
const FACTS = [
  { id: 'f1', text: 'tldraw needs a paid license for production use', display: 'Paid license', source: { kind: 'url', ref: 'https://slatebox.com/compare/tldraw/', title: 'Slatebox vs tldraw' }, status: 'sourced' },
  { id: 'f2', text: 'Slatebox can be self-hosted as one container', display: 'One container', source: { kind: 'url', ref: 'https://slatebox.com/compare/tldraw/', title: 'Slatebox vs tldraw' }, status: 'sourced' },
  { id: 'f3', text: 'Excalidraw is MIT licensed', display: 'MIT', source: { kind: 'none' }, status: 'unsourced' },
]
const G2B = {
  v: 1, title: 'Slatebox vs Excalidraw and tldraw', keyMessage: 'Choose Slatebox for database diagrams, Excalidraw for fast UI mockups.',
  subtitle: 'Excalidraw and tldraw grant complete self-hosting freedom',
  facts: FACTS,
  sections: [
    { id: 'hero', kind: 'hero', data: { concept: 'three canvases' } },
    { id: 'steps', kind: 'process', heading: 'Slatebox vs tldraw', data: { steps: [
      { label: 'Self-host freedom', note: 'Excalidraw and tldraw grant complete self-hosting freedom' },
      { label: 'Pick by job', note: 'Choose Slatebox for database diagrams, Excalidraw for fast UI mockups' },
      { label: 'One container', note: 'Slatebox can be self-hosted as one container' },
      { label: 'Licensing', note: 'tldraw needs a paid license for production use' },
    ] } },
    { id: 'note', kind: 'callout', data: { text: 'Excalidraw is the only MIT option', value: { fact: 'f3' } } },
    { id: 'foot', kind: 'footer', data: { sources: true } },
  ],
}

test('2: a sentence that names a product is printed only when a backed fact says it; names alone need no fact', () => {
  const products = productsIn()
  assert.equal(claimBacked(products, 'Slatebox vs tldraw', FACTS), true, 'names only')
  assert.equal(claimBacked(products, 'tldraw needs a paid license for production', FACTS), true)
  assert.equal(claimBacked(products, 'Excalidraw and tldraw grant complete self-hosting freedom', FACTS), false)
  assert.equal(claimBacked(products, 'Excalidraw is MIT licensed', FACTS), false, 'an unsourced fact backs nothing')
  assert.equal(claimBacked(products, 'Remote work saves two days a week', FACTS), true, 'no product named: not read here')
  const { content, dropped } = dropUnbackedProductClaims(G2B)
  const steps = content.sections.find((s) => s.id === 'steps').data.steps
  assert.deepEqual(steps.map((s) => s.label), ['One container', 'Licensing'])
  assert.equal(content.sections.find((s) => s.id === 'steps').heading, 'Slatebox vs tldraw')
  assert.equal(content.sections.some((s) => s.id === 'note'), false, 'the callout no backed fact says is left out')
  assert.equal(content.subtitle, undefined)
  assert.equal(content.keyMessage, content.title, 'an unbacked key message falls back to the title')
  assert.equal(dropped.length, 5, JSON.stringify(dropped))
  // a list left too short goes whole
  const short = dropUnbackedProductClaims({ ...G2B, sections: [{ id: 'p', kind: 'process', data: { steps: [G2B.sections[1].data.steps[0], G2B.sections[1].data.steps[2]] } }] })
  assert.equal(short.content.sections.length, 0)
})

test('2: the plan check leaves those sentences out and asks for a comparison section once', () => {
  const settled = settlePlan(G2B, FACTS, { topic: BRIEF, maxSections: 6 })
  assert.deepEqual(settled.problems, [])
  assert.ok(settled.fixed.some((f) => /sentences about a product no source backs/.test(f)), settled.fixed.join(' | '))
  assert.ok(!JSON.stringify(settled.content).includes('complete self-hosting freedom'))
  assert.ok(settled.advice.some((a) => /comparison section/.test(a)), settled.advice.join(' | '))
  assert.equal(comparisonAsk('Compare Miro and Mural'), true)
  assert.equal(comparisonAsk('Slatebox versus FigJam'), true)
  assert.equal(comparisonAsk('The history of the whiteboard'), false)
})

test('2: a brief that names Slatebox or a compared product is grounded in slatebox.com\'s compare pages', async () => {
  assert.deepEqual(namedProducts(BRIEF).map((p) => p.label), ['Slatebox', 'Excalidraw', 'tldraw'])
  assert.deepEqual(compareUrlsFor(BRIEF), ['https://slatebox.com/compare/excalidraw/', 'https://slatebox.com/compare/tldraw/'])
  assert.deepEqual(compareUrlsFor('Miro, Mural, FigJam and Lucidspark compared'), ['https://slatebox.com/compare/figjam/', 'https://slatebox.com/compare/lucidspark/', 'https://slatebox.com/compare/mural/'])
  assert.equal(compareUrlsFor('Miro, Mural, FigJam and Lucidspark compared').length, 3, 'three pages at most')
  assert.deepEqual(compareUrlsFor('The history of the whiteboard'), [])
  assert.deepEqual(compareUrlsFor('tldraw vs Slatebox', ['https://slatebox.com/compare/tldraw']), [], 'a page they gave is not read twice')
  const args = sourceArgs({ brief: BRIEF }, null)
  assert.deepEqual(args.groundUrls, ['https://slatebox.com/compare/excalidraw/', 'https://slatebox.com/compare/tldraw/'])
  assert.ok(sourceCharsOf(args) > sourceCharsOf({ brief: BRIEF }), 'the run is priced with the pages it reads')
  const read = []
  const { sources, warnings } = await gatherSources(args, { readUrl: async (url, options) => { read.push(url); assert.deepEqual(options, url.startsWith(COMPARE_BASE) ? { ours: true } : undefined); if (/excalidraw/.test(url)) throw new Error('down'); return { title: 'Slatebox vs tldraw', text: COMPARE_TLDRAW } } })
  assert.deepEqual(read, args.groundUrls)
  assert.deepEqual(sources.map((s) => [s.kind, s.ref ?? null]), [['person', 'the person who asked'], ['url', 'https://slatebox.com/compare/tldraw/']])
  assert.deepEqual(warnings, [], 'a compare page that cannot be read is not the person\'s problem')
})

test('4: the counts they asked for: "the 5 stages" keeps five; a plan short of them is asked again once', () => {
  assert.deepEqual(requestedCounts('how a team ships a product launch in 2026: the 5 stages, a timeline, and what tools teams use').map((c) => [c.n, c.noun]), [[5, 'stages']])
  assert.deepEqual(requestedCounts('Top seven tips for remote meetings').map((c) => [c.n, c.noun]), [[7, 'tips']])
  assert.deepEqual(requestedCounts('Remote work in 2026 and 3 offices'), [])
  const three = { v: 1, title: 'Launch', keyMessage: 'k', facts: [], sections: [{ id: 'p', kind: 'process', data: { steps: [{ label: 'a' }, { label: 'b' }, { label: 'c' }] } }] }
  assert.ok(planAdvice(three, { topic: 'the 5 stages of a launch' }).some((a) => /They asked for 5 stages/.test(a)))
  const five = { ...three, sections: [{ id: 'p', kind: 'process', data: { steps: ['a', 'b', 'c', 'd', 'e'].map((label) => ({ label })) } }] }
  assert.deepEqual(planAdvice(five, { topic: 'the 5 stages of a launch' }), [])
})

// a compiler whose page takes six notes per item, so a page of two lists of five needs 60
const perItem = (content) => content.sections.reduce((n, s) => n + 1 + 6 * ((s.data?.steps || s.data?.items || []).length), 2)
const itemCompiled = (content) => ({ operations: Array.from({ length: perItem(content) }, (_, i) => ({ kind: 'add_nodes', ids: [`n${i}`] })), boxes: [], problems: [], record: {} })
const itemCompiler = { compile: itemCompiled, compileVariants: (content) => [{ variantId: 'v1', styleId: 'editorial', layout: 'stack', ...itemCompiled(content) }] }
const LAUNCH = {
  v: 1, title: 'Launch', keyMessage: 'k', facts: [],
  sections: [
    { id: 'stages', kind: 'process', heading: 'The 5 launch stages', data: { steps: ['Discover', 'Design', 'Build', 'Launch', 'Learn'].map((label) => ({ label })) } },
    { id: 'tools', kind: 'process', heading: 'The toolchain', data: { steps: ['Docs', 'Design', 'Code', 'Ship', 'Measure'].map((label) => ({ label })) } },
  ],
}

test('4: fit trims a list that holds the count they asked for last (TEST: 5 stages became 3)', () => {
  const before = fitOperations(LAUNCH, itemCompiler.compileVariants, {}, { maxSections: 6 })
  assert.ok(before.content.sections[0].data.steps.length < 5, 'without the count, both lists are trimmed alike')
  const kept = fitOperations(LAUNCH, itemCompiler.compileVariants, {}, { maxSections: 6, keep: new Map([['stages', 5]]) })
  assert.equal(kept.content.sections.find((s) => s.id === 'stages').data.steps.length, 5)
  assert.ok(kept.fits)
  assert.ok(kept.leftOut.length > 0, 'what made room is said')
})

test('4: fit never cuts a stage from a cycle while anything else can give (PROD: the water cycle lost its 4th stage)', () => {
  const stages = ['Evaporation', 'Condensation', 'Precipitation', 'Collection']
  const WATER = {
    v: 1, title: 'The water cycle', keyMessage: 'Water moves in a loop.', facts: [],
    sections: [
      { id: 'hero', kind: 'hero', data: { concept: 'the water cycle' } },
      { id: 'numbers', kind: 'process', heading: 'By the numbers', data: { steps: ['a', 'b', 'c', 'd'].map((label) => ({ label })) } },
      { id: 'cycle', kind: 'process', heading: 'The four stages', data: { steps: stages.map((label) => ({ label })) } },
      { id: 'footer', kind: 'footer', data: { sources: true } },
    ],
  }
  // a stat list (items) beside the cycle: the stat gives, every stage stays
  const withStat = { ...WATER, sections: WATER.sections.map((s) => (s.id === 'numbers' ? { id: 'numbers', kind: 'stat', heading: 'By the numbers', data: { items: ['a', 'b', 'c', 'd'].map((label) => ({ label, value: { fact: 'f1' } })) } } : s)) }
  const fitted = fitOperations(withStat, itemCompiler.compileVariants, {}, { maxSections: 6 })
  assert.ok(fitted.fits)
  assert.deepEqual(fitted.content.sections.find((s) => s.id === 'cycle').data.steps.map((s) => s.label), stages)
  assert.ok(fitted.leftOut.length > 0, 'what made room is said')
})

test('4: planning keeps the five stages it was asked for through fit', async () => {
  const sheet = call('record_facts', { facts: [] })
  const planned = call('plan_infographic', { title: 'Launch', keyMessage: 'How a team ships', sections: LAUNCH.sections })
  const model = scriptedModel([sheet, planned])
  const deps = {
    ask: model.ask, ...itemCompiler, readUrl: null, render: null, checkContent: null,
    config: () => infographicsConfig({}),
  }
  const out = await planInfographic({ principal: { userId: 'u' }, deps, config: { ...infographicsConfig({}), critiqueRounds: 0 } }, { brief: 'How a team ships a launch: the 5 stages and the tools' })
  assert.equal(out.content.sections.find((s) => s.id === 'stages').data.steps.length, 5)
  assert.equal(model.asked.length, 2, 'a plan that already does what was asked is not asked again')
})

test('4: an advised plan is asked again once; a repair that breaks it keeps the first', async () => {
  const sheet = call('record_facts', { facts: [] })
  const short = { title: 'Launch', keyMessage: 'k', sections: [{ id: 'p', kind: 'process', data: { steps: [{ label: 'a' }, { label: 'b' }, { label: 'c' }] } }] }
  const model = scriptedModel([sheet, call('plan_infographic', short), call('plan_infographic', { title: 'Launch', keyMessage: 'k', sections: [] })])
  const deps = { ask: model.ask, ...fakeCompiler(), readUrl: null, render: null, checkContent: null, config: () => infographicsConfig({}) }
  const out = await planInfographic({ principal: { userId: 'u' }, deps, config: { ...infographicsConfig({}), critiqueRounds: 0 } }, { brief: 'the 5 stages of a launch' })
  assert.equal(model.asked.length, 3, 'the repair was asked for')
  assert.match(JSON.stringify(model.asked[2].request), /They asked for 5 stages/)
  assert.equal(out.content.sections.find((s) => s.id === 'p').data.steps.length, 3, 'the usable first plan is kept')
})

test('4: every step and stat item wears an icon (never an empty badge); a timeline\'s pills never repeat its labels', () => {
  const { content } = withIcons({ sections: [{ id: 't', kind: 'process', heading: 'The launch toolchain', icon: 'rocket', data: { steps: [{ label: 'Discovery Tools', icon: 'search' }, { label: 'Design Tools' }, { label: 'Wrap up', note: 'Version control and code review' }, { label: 'Qqq' }] } }] })
  const icons = content.sections[0].data.steps.map((s) => s.icon)
  assert.deepEqual(icons, ['search', 'pen', 'code', 'rocket'], 'its own, its label\'s, its note\'s, else its section\'s')
  const tidy = tidyTimelines({ sections: [{ id: 'h', kind: 'timeline', data: { events: [{ when: '1950s', label: 'Porcelain boards' }, { when: 'Classroom Boards', label: 'Classroom boards' }] } }] })
  assert.equal(tidy.fixed, 1)
  assert.deepEqual(tidy.content.sections[0].data.events.map((e) => e.when), ['1950s', '2'])
})

test('4: an unnumbered step wears its icon where the number would be, never an empty circle beside it', async () => {
  const { compile } = await import('../web/app/imports/api/common/infographics/compile.mjs')
  const page = (numbered) => ({ v: 1, title: 'The launch toolchain', keyMessage: 'Tools for each stage', facts: [], sections: [
    { id: 'tools', kind: 'process', heading: 'Toolchain', data: { numbered, steps: [{ label: 'Discovery', icon: 'search' }, { label: 'Design', icon: 'pen' }, { label: 'Build', icon: 'code' }] } },
  ] })
  const ids = (c) => c.operations.filter((op) => op.kind === 'add_nodes').map((op) => op.ids[0])
  const plain = compile(page(false), { styleId: 'editorial', layout: 'stack', frame: 'portrait' })
  const badges = plain.operations.filter((op) => op.kind === 'add_nodes' && /tools--badge-\d$/.test(op.ids[0]))
  assert.deepEqual(badges, [], 'no number badge on an unnumbered step')
  assert.equal(ids(plain).filter((id) => /tools--icon-\d$/.test(id)).length, 3)
  const numbered = compile(page(true), { styleId: 'editorial', layout: 'stack', frame: 'portrait' })
  const marks = numbered.operations.filter((op) => op.kind === 'add_nodes' && /tools--badge-\d$/.test(op.ids[0]))
  assert.deepEqual(marks.map((op) => op.text), ['1', '2', '3'])
})

test('4: a numbered step with no icon keeps its words in line with the steps that have one', async () => {
  // TEST v2.12.x (site review 2026-12-06): "How a bill becomes law", six numbered steps down the page, step 6 drew no
  // icon and its words sat one icon-width left of steps 1 to 5
  const { compile } = await import('../web/app/imports/api/common/infographics/compile.mjs')
  const icons = ['search', 'pen', 'code', 'check', 'users', null]
  const page = (withNotes, last) => ({ v: 1, title: 'How a bill becomes law', keyMessage: 'Six steps from idea to law', facts: [], sections: [
    { id: 'bill', kind: 'process', heading: 'The steps', data: { numbered: true, steps: icons.map((icon, i) => ({
      label: `Step ${i + 1}`, ...(withNotes ? { note: 'what happens at this step' } : {}), ...(i === 5 ? (last ? { icon: last } : {}) : { icon }),
    })) } },
  ] })
  for (const frame of ['portrait', 'landscape']) {
    for (const withNotes of [true, false]) {
      // no icon at all, and an icon name the kit does not have
      for (const last of [null, 'no-such-icon-anywhere']) {
        const ops = compile(page(withNotes, last), { styleId: 'editorial', layout: 'stack', frame }).operations.filter((op) => op.kind === 'add_nodes')
        const at = (re) => ops.filter((op) => re.test(op.ids[0])).map((op) => op.x)
        const icon = at(/bill--icon-\d$/)
        assert.equal(icon.length, 5, `${frame}: five steps draw an icon`)
        const labels = at(/bill--label-\d$/)
        assert.equal(labels.length, 6)
        assert.equal(new Set(labels).size, 1, `${frame} notes=${withNotes} last=${last}: every step's words start at one x, got ${labels}`)
        if (withNotes) assert.equal(new Set(at(/bill--note-\d$/)).size, 1, `${frame}: every note starts at one x`)
        assert.ok(labels[0] > Math.max(...icon), 'the words sit after the icon column')
      }
    }
  }
  // with no icon on any step, the words still sit right after the number, as before
  const bare = { v: 1, title: 'Bare', keyMessage: 'Steps', facts: [], sections: [{ id: 'bill', kind: 'process', heading: 'Steps', data: { numbered: true, steps: [1, 2, 3, 4, 5, 6].map((n) => ({ label: `Step ${n}` })) } }] }
  const ops = compile(bare, { styleId: 'editorial', layout: 'stack', frame: 'portrait' }).operations.filter((op) => op.kind === 'add_nodes')
  const badge = ops.find((op) => /bill--badge-0$/.test(op.ids[0]))
  const label = ops.find((op) => /bill--label-0$/.test(op.ids[0]))
  assert.ok(label.x - (badge.x + badge.width) < badge.width, 'no empty icon column when no step has an icon')
})

test('2 (review): a product fact is only as good as the source words it copies, and each product a sentence names needs its own fact', async () => {
  const { checkFacts, productClaimHolds } = await import('../web/app/server/infographics/facts.mjs')
  const brief = { id: 's1', kind: 'person', ref: 'the person who asked', title: 'Your words', text: BRIEF }
  const page = { id: 's2', kind: 'url', ref: 'https://slatebox.com/compare/tldraw/', title: 'Slatebox vs tldraw', text: COMPARE_TLDRAW }
  // TEST v2.10.11: the false claim recorded against the person's own brief, with no quote
  const raw = { facts: [
    { id: 'f1', text: 'Excalidraw and tldraw grant complete self-hosting freedom', display: 'Self-host freely', source: 's1' },
    { id: 'f2', text: 'tldraw needs a paid license for production use', display: 'Paid license', source: 's2', quote: 'production use needs a paid license' },
    { id: 'f3', text: 'tldraw is free for every use', display: 'Free', source: 's2', quote: 'production use needs a paid license' },
    { id: 'f4', text: 'Remote teams like whiteboards', display: 'Liked', source: 's1' },
  ] }
  const { facts, dropped } = checkFacts(raw, [brief, page], { brief: BRIEF })
  assert.deepEqual(facts.map((f) => f.id), ['f2', 'f4'], JSON.stringify(dropped))
  assert.deepEqual(dropped.map((d) => d.id), ['f1', 'f3'])
  assert.match(dropped[0].why, /Excalidraw and tldraw/)
  // the compare page names its product in its address: a quote that says "it" about tldraw still counts there
  assert.equal(productClaimHolds({ text: 'tldraw production use needs a paid license' }, 'production use needs a paid license', page), true)
  assert.equal(productClaimHolds({ text: 'Excalidraw production use needs a paid license' }, 'production use needs a paid license', page), false)
  // a fact about Slatebox never vouches for what the same sentence says about tldraw
  const sheet = [{ id: 'g1', text: 'Slatebox is MIT licensed', display: 'MIT', source: { kind: 'url' }, status: 'sourced' }]
  assert.equal(claimBacked(productsIn(), 'Slatebox is MIT licensed', sheet), true)
  assert.equal(claimBacked(productsIn(), 'Slatebox and tldraw are both MIT licensed', sheet), false)
})

// Review of fix/infographic-keep, real-model plans on a TEST pod (Muse Ember, branch code): "Slatebox vs Miro" read the
// compare page, its fact sheet stopped at the 4,000-token cap with no facts, and the page said "With no verified facts
// provided ..."; "the 6 stages of a startup fundraising journey" kept six by printing "Stage 2" to "Stage 5" with nothing.
test('4 (review): a fact sheet cut off at its cap is asked for once more, shorter, instead of planning from nothing', async () => {
  const cut = { toolCall: { name: 'record_facts', arguments: '{"facts":[{"id":"f1","text":"Miro is' }, usage: { outputTokens: 4000 } }
  const sheet = call('record_facts', { facts: [{ id: 'f1', text: 'Share of teams that plan remotely', display: '62%', value: 62, source: 's1', quote: '62% of teams plan remotely' }] })
  const plan = { title: 'Remote planning', keyMessage: 'k', sections: [{ id: 's', kind: 'stat', data: { items: [{ label: 'plan remotely', value: { fact: 'f1' } }] } }] }
  const model = scriptedModel([cut, sheet, call('plan_infographic', plan), call('plan_infographic', plan)])
  const deps = { ask: model.ask, ...fakeCompiler(), readUrl: null, render: null, checkContent: null, config: () => infographicsConfig({}) }
  const out = await planInfographic({ principal: { userId: 'u' }, deps, config: { ...infographicsConfig({}), critiqueRounds: 0 } }, { brief: 'Remote planning: 62% of teams plan remotely' })
  assert.equal(model.asked[1].which, 'plan')
  assert.match(JSON.stringify(model.asked[1].request), /at most 15 facts/)
  assert.equal(out.factSheet.facts.length, 1, 'the shorter sheet is used')
  // what the shorter one says of their own facts holds as well: asked for, never planned from nothing
  const none = scriptedModel([cut, call('record_facts', { facts: [], ownFacts: 'missing', ownFactsSay: 'Which numbers did your quarter have?' }), call('plan_infographic', plan), call('plan_infographic', plan)])
  await assert.rejects(planInfographic({ principal: { userId: 'u' }, deps: { ...deps, ask: none.ask }, config: { ...infographicsConfig({}), critiqueRounds: 0 } }, { brief: 'Our quarter in numbers' }), { code: 'needs_facts', message: 'Which numbers did your quarter have?' })
  assert.equal(none.asked.length, 2)
})

test('4 (review): numbered placeholders ("Stage 2" with nothing said) are sent back once to be named', () => {
  const content = { title: 'Fundraising', sections: [{ id: 'p', kind: 'process', data: { steps: [{ label: 'Stage 1: Pre-seed', note: 'Starting point' }, { label: 'Stage 2' }, { label: 'Stage 3' }, { label: 'Step 4', note: 'Series C' }] } }] }
  const advice = planAdvice(content, { topic: 'the 4 stages of fundraising', facts: [] })
  assert.ok(advice.some((a) => /2 items say nothing \("Stage 2", "Stage 3"\)/.test(a)), JSON.stringify(advice))
  assert.ok(advice.some((a) => /never a numbered placeholder/.test(a)))
  assert.deepEqual(planAdvice({ sections: [{ id: 'p', kind: 'process', data: { steps: [{ label: 'Seed' }, { label: 'Series A' }] } }] }, { topic: 'fundraising' }), [])
})

// A launch plan on thin input, as PROD drew it 2026-12-06: the phases head the columns and fill the cells.
const PHASES = {
  id: 'phases', kind: 'comparison', heading: 'Who does what', data: {
    columns: [{ label: 'Plan' }, { label: 'Build' }, { label: 'Launch' }],
    rows: [
      { label: 'Key goal', cells: [{ mark: 'text', text: 'Plan', value: { fact: 'f1' } }, { mark: 'text', text: 'build', value: { fact: 'f1' } }, { mark: 'text', text: 'Launch!', value: { fact: 'f1' } }] },
      { label: 'Responsibility', cells: [{ mark: 'text', text: 'Product lead', value: { fact: 'f2' } }, { mark: 'text', text: 'Responsibility', value: { fact: 'f2' } }, { mark: 'yes', value: { fact: 'f2' } }] },
    ],
  },
}

test('B26: a comparison cell that only repeats a row or column name is a dash; a row of nothing else goes; the repair is told', () => {
  const echoes = headerCells({ sections: [PHASES] })
  assert.deepEqual(echoes.map((c) => `${c.row}/${c.column}=${c.text}`), ['Key goal/Plan=Plan', 'Key goal/Build=build', 'Key goal/Launch=Launch!', 'Responsibility/Build=Responsibility'])
  const facts = [
    { id: 'f1', text: 'The launch has three phases', display: '3', source: { kind: 'url', ref: 'https://example.org/launch', title: 'Launch guide' }, status: 'sourced' },
    { id: 'f2', text: 'A product lead owns the plan', display: 'Product lead', source: { kind: 'url', ref: 'https://example.org/launch', title: 'Launch guide' }, status: 'sourced' },
  ]
  const { content, fixed } = tidyComparisons({ facts, sections: [PHASES] })
  assert.equal(fixed, 4)
  const rows = content.sections[0].data.rows
  assert.deepEqual(rows.map((r) => r.label), ['Responsibility'], 'the Key goal row said nothing but the phase names')
  assert.deepEqual(rows[0].cells.map((c) => c.text ?? c.mark), ['Product lead', '\u2014', 'yes'])
  assert.deepEqual(content.facts.map((f) => f.id), ['f2'], 'a fact only the dropped row cited is not printed')
  // a comparison of nothing but echoes goes
  const only = { ...PHASES, data: { ...PHASES.data, rows: [PHASES.data.rows[0]] } }
  assert.equal(tidyComparisons({ facts, sections: [only] }).content.sections.length, 0)
  // cells that say something are kept as they are (the same object back)
  const fine = { facts, sections: [{ ...PHASES, data: { ...PHASES.data, rows: [PHASES.data.rows[1]].map((r) => ({ ...r, cells: [r.cells[0], r.cells[2], r.cells[2]] })) } }] }
  assert.equal(tidyComparisons(fine).content, fine)
  // the one repair call is told which cells, and the settled page never prints them
  const advice = planAdvice({ sections: [PHASES] }, { topic: 'a launch plan' })
  assert.ok(advice.some((a) => /^4 comparison cells only repeat a row or column name \(Key goal \/ Plan: "Plan", /.test(a)), advice.join('\n'))
  const settled = settlePlan({ title: 'A launch plan', keyMessage: 'Three phases, one owner.', sections: [PHASES, { id: 'f', kind: 'footer', data: { sources: true } }] }, facts, { topic: 'a launch plan', checkContent: null })
  assert.ok(settled.fixed.some((f) => /^printed 4 comparison cells that only repeated a row or column name as a dash$/.test(f)), settled.fixed.join('\n'))
  assert.deepEqual(headerCells(settled.content), [])
})

test('B25: steps in no order (ordered: false) draw no arrows; steps in order (the default) are joined in order', async () => {
  const { compile } = await import('../web/app/imports/api/common/infographics/compile.mjs')
  const page = (data) => ({ v: 1, title: 'Keep people in charge', keyMessage: 'Four guardrails', facts: [], sections: [
    { id: 'guard', kind: 'process', heading: 'Guardrails', data: { numbered: false, steps: [{ label: 'Clear tools', icon: 'document' }, { label: 'Show the plan', icon: 'search' }, { label: 'Cap retries', icon: 'refresh' }, { label: 'Ask first', icon: 'check' }], ...data } },
  ] })
  const joins = (c) => c.operations.filter((op) => op.kind === 'connect_nodes').length
  for (const layout of ['stack', 'grid']) {
    assert.equal(joins(compile(page({ ordered: false }), { styleId: 'editorial', layout, frame: 'portrait' })), 0, `${layout}: a set has no arrows`)
    assert.equal(joins(compile(page({}), { styleId: 'editorial', layout, frame: 'portrait' })), 3, `${layout}: a sequence is joined`)
  }
})
