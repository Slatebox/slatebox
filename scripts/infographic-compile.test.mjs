// Infographic compiler (A1, v2 native slates): content → engine plans the installed engine takes, deterministic, the
// words exactly as written, every note in the page, engine features detected (never assumed), inert provenance, and
// no listener: a person's edits stay, and a re-layout from facts is only ever a plan for a suggestion.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readdirSync, readFileSync } from 'node:fs'
import { brotliDecompressSync } from 'node:zlib'
import { applyPlanToJSON, validatePlan } from 'slateboxjs/operations'
import { BASE_SUPPORT, FULL_SUPPORT, compile, compileVariants, engineSupport, forEngine, installedSupport, relayout } from '../web/app/imports/api/common/infographics/compile.mjs'
import { BACKDROP_ROLE, FRAME_IDS, THEME_IDS, FRAME_PRESETS, RECORD_MAX_CHARS, RECORD_VERSION, SLATE_KEY } from '../web/app/imports/api/common/infographics/contract.mjs'
import { themeById } from '../web/app/imports/api/common/infographics/themes.mjs'
import { ENGINE_LINE_HEIGHT, TEXT_PAD, wrapLines } from '../web/app/imports/api/common/infographics/components/text.mjs'
import { BILL, COMPARE, FIXTURES, REMOTE_WORK } from './infographic-compile-fixtures.mjs'

const GATED = ['fillGradient', 'elevation', 'shadowColor', 'glow', 'fontWeight', 'fontStyle', 'letterSpacing', 'lineHeight', 'textTransform', 'numeric', 'artwork', 'role', 'part', 'cite']
const land = (compiled, slate = { options: { name: 'test' }, nodes: [] }) => compiled.plans.reduce((s, plan) => applyPlanToJSON(s, plan, { requireMatches: false }).slate, slate)
const opts = { styleId: 'editorial', layout: 'grid', frame: 'portrait' }

test('the installed engine\'s features are detected from its own operations module', () => {
  const support = installedSupport()
  assert.deepEqual(Object.keys(support).sort(), Object.keys(FULL_SUPPORT).sort())
  const fake = engineSupport({ NODE_KEYS: { fontWeight: {}, role: {} }, SLATE_KEYS: { infographic: {} }, validatePlan: () => ({ valid: false }) })
  assert.equal(fake.fontWeight, true)
  assert.equal(fake.role, true)
  assert.equal(fake.fillGradient, false)
  assert.equal(fake.slateRecord, true)
  assert.equal(fake.backgroundGrain, false)
  assert.deepEqual(forEngine({ fontWeight: 800, fillGradient: { type: 'linear' }, fontSize: 20 }, fake), { style: { fontWeight: 800, fontSize: 20 }, dropped: ['fillGradient'] })
})

test('the background fields are detected by asking the engine in words, as the engine requires', () => {
  // The engine takes a background change only when the person asked for one (validatePlan options.userMessage).
  const asks = (plan, options) => ({ valid: /background/i.test(options?.userMessage || '') && plan.operations[0].changes.background.color === '#ffffff' })
  const support = engineSupport({ NODE_KEYS: {}, SLATE_KEYS: {}, validatePlan: asks })
  assert.deepEqual([support.backgroundStops, support.backgroundGlows, support.backgroundGrain], [true, true, true])
  // The installed engine (feat/infographics-engine or later) has all three.
  const installed = installedSupport()
  if (installed.fillGradient) assert.deepEqual([installed.backgroundStops, installed.backgroundGlows, installed.backgroundGrain], [true, true, true])
})

test('every fixture, variant and frame compiles to plans the installed engine validates and applies', () => {
  for (const [name, content] of Object.entries(FIXTURES)) {
    for (const v of compileVariants(content, { frame: 'portrait' })) {
      for (const plan of v.plans) {
        assert.ok(plan.operations.length <= 50, `${name} ${v.variantId}: at most 50 operations a plan`)
        const check = validatePlan(plan)
        assert.equal(check.valid, true, `${name} ${v.variantId}: ${(check.errors || []).join(' ')}`)
      }
      const slate = land(v)
      assert.equal(slate.nodes.length, v.operations.filter((op) => op.kind === 'add_nodes').length)
    }
    for (const frame of FRAME_IDS) {
      const c = compile(content, { ...opts, frame })
      land(c)
      const page = FRAME_PRESETS[frame]
      for (const b of c.boxes) {
        assert.ok(b.box.x >= -0.5 && b.box.y >= -0.5 && b.box.x + b.box.w <= page.w + 0.5 && b.box.y + b.box.h <= page.h + 0.5, `${name} ${frame}: ${b.noteRef} inside the page`)
      }
    }
  }
})

test('the default variants: three themes and layouts, A to C', () => {
  const variants = compileVariants(REMOTE_WORK)
  // the planner's defaults too (content.mjs fillVariants): stack, bands, grid; a page led by a process takes the road
  assert.deepEqual(variants.map((v) => [v.variantId, v.styleId, v.layout]), [['A', 'editorial', 'stack'], ['B', 'bold-navy', 'bands'], ['C', 'friendly', 'grid']])
  assert.deepEqual(compileVariants(BILL).map((v) => v.layout), ['stack', 'bands', 'road'])
  const asked = compileVariants({ ...REMOTE_WORK, variants: [{ styleId: 'civic-serif', layout: 'road', why: 'calm' }] })
  assert.deepEqual([asked[0].styleId, asked[0].layout, asked[0].why], ['civic-serif', 'road', 'calm'])
  assert.equal(asked[1].styleId, 'bold-navy')
})

test('compiling is deterministic', () => {
  assert.deepEqual(compile(BILL, { ...opts, seed: 9 }), compile(BILL, { ...opts, seed: 9 }))
})

test('the fixtures fit their page: no word outside its place, none overlapping, none too small', () => {
  for (const [name, content] of Object.entries(FIXTURES)) {
    for (const layout of ['grid', 'stack', 'bands', 'road']) {
      const { problems } = compile(content, { ...opts, layout })
      assert.deepEqual(problems, [], `${name} ${layout}`)
    }
  }
})

test('words land exactly as written, and every number is its fact\'s display', () => {
  for (const content of [REMOTE_WORK, BILL, COMPARE]) {
    const c = compile(content, opts)
    const texts = new Set(c.operations.filter((op) => op.text).map((op) => op.text))
    for (const fact of content.facts) {
      const drawn = content.sections.some((s) => JSON.stringify(s.data).includes(`"fact":"${fact.id}"`))
      if (drawn) assert.ok(texts.has(fact.display), `${fact.display} is drawn as written`)
    }
    for (const s of content.sections) {
      if (s.heading) assert.ok(texts.has(s.heading))
      for (const item of [...(s.data.items || []), ...(s.data.steps || []), ...(s.data.events || []), ...(s.data.stages || [])]) {
        assert.ok(texts.has(item.label), `"${item.label}" is drawn as written`)
        if (item.note) assert.ok(texts.has(item.note))
        if (item.when) assert.ok(texts.has(item.when))
      }
    }
    assert.ok(texts.has(content.title))
  }
})

test('the footer cites every source as a numbered citation note, linked where it has an address; a number with no source carries its flag', () => {
  const c = compile(COMPARE, opts)
  const texts = (compiled) => compiled.operations.filter((op) => /--(sources|cite)-\d+$/.test(op.ids?.[0] || '')).map((op) => op.text)
  assert.deepEqual(texts(c), ['Source:', '[1] Workshop sign-ups slate'])
  const flags = c.operations.filter((op) => /--flag-\d+$/.test(op.ids?.[0] || ''))
  assert.equal(flags.length, 1)
  assert.equal(flags[0].text, 'No source yet')
  const bill = compile(BILL, opts)
  assert.deepEqual(texts(bill), ['Sources:', '[1] congress.gov', '[2] U.S. Senate Rule XXII', '[3] U.S. Constitution, Article I, Section 7'])
  const cites = bill.operations.filter((op) => /--cite-\d+$/.test(op.ids?.[0] || ''))
  const withUrl = BILL.facts.filter((f) => f.source?.kind === 'url')
  if (withUrl.length) assert.ok(cites.some((op) => /^https?:\/\//.test(op.style.link || '')), 'a citation with an address links to it')
  for (const op of cites) if (op.style.link) assert.match(op.style.link, /^https?:\/\/\S+$/)
})

test('the credit links to the slate: the library page on a built-in, the copy\'s canvas on a copy', () => {
  const credit = (c) => c.operations.find((op) => /--credit-0$/.test(op.ids?.[0] || ''))
  const built = compile(BILL, { ...opts, creditLink: 'https://app.slatebox.com/library/how-a-bill-becomes-law' })
  assert.equal(credit(built).text, 'Made as a slate in Slatebox')
  assert.equal(credit(built).style.link, 'https://app.slatebox.com/library/how-a-bill-becomes-law')
  // not an http(s) address: no link
  assert.equal(credit(compile(BILL, { ...opts, creditLink: 'javascript:alert(1)' })).style.link, undefined)
})

test('with every engine feature, notes carry their role, part, paint and type; without, none of those keys', () => {
  const full = compile(REMOTE_WORK, { ...opts, engine: FULL_SUPPORT })
  const adds = full.operations.filter((op) => op.kind === 'add_nodes')
  assert.ok(adds.every((op) => op.style.role && op.style.part))
  const title = adds.find((op) => /--title-0$/.test(op.ids[0]))
  // The title is drawn at the style's own display weight (AppB's themes.mjs; 800 for Editorial).
  assert.equal(title.style.fontWeight, themeById('editorial').type.display.weight)
  assert.equal(title.style.role, 'title')
  assert.deepEqual(title.style.part, { section: 'title', slot: 'title', index: 0 })
  // the glows are the slate's background now, never notes; nothing is locked
  assert.equal(adds.some((op) => op.style.fillGradient?.type === 'radial' && op.width === 1080 && op.height === 1350 && op.style.role !== BACKDROP_ROLE), false, 'no glow notes')
  assert.ok(adds.every((op) => op.style.locked === undefined), 'no infographic note is locked')
  const withBackground = compile(REMOTE_WORK, { ...opts, engine: FULL_SUPPORT, background: true })
  const bg = withBackground.operations.find((op) => op.kind === 'update_slate').changes.background
  if ((themeById('editorial').background.glows || []).length) assert.ok(bg.glows.length >= 1, 'the theme\'s glows are on the slate background')
  assert.ok(adds.some((op) => op.style.elevation === 'e2'), 'cards are raised')
  const slate = full.operations.find((op) => op.kind === 'update_slate')
  assert.deepEqual(slate.changes[SLATE_KEY], full.record)
  assert.equal(full.record.v, RECORD_VERSION)
  assert.deepEqual(Object.keys(full.record), ['v', 'provenance'])
  assert.deepEqual(full.record.provenance.look, { styleId: 'editorial', layout: 'grid', frame: 'portrait', seed: 1, box: { x: 0, y: 0, w: 1080, h: 1350 }, prefix: 'ig-1' })
  assert.deepEqual(full.degraded, [])
  const base = compile(REMOTE_WORK, { ...opts, engine: BASE_SUPPORT })
  for (const op of base.operations.filter((o) => o.kind === 'add_nodes')) for (const key of GATED) assert.equal(op.style[key], undefined, `${op.ids[0]} has no ${key}`)
  assert.ok(base.degraded.includes('slateRecord'))
  assert.equal(base.operations.some((op) => op.kind === 'update_slate'), false)
})

test('a vector hero with no sceneId draws the kit scene that matches its concept; icon words go through the kit aliases', () => {
  const full = compile(REMOTE_WORK, { ...opts, engine: FULL_SUPPORT })
  const art = full.operations.filter((op) => op.kind === 'add_nodes' && op.style.artwork && op.style.part.section === 'hero')
  assert.equal(art.length, 1, 'one scene note')
  // each callout's leader to the part of the scene it speaks of is artwork too (a dashed line)
  const leaders = full.operations.filter((op) => op.kind === 'add_nodes' && /--leader-0$/.test(op.ids[0]))
  assert.equal(leaders.length, 3)
  for (const l of leaders) assert.match(l.style.artwork.svg, /stroke-dasharray/)
  assert.equal(art[0].style.part.section, 'hero')
  assert.match(art[0].style.artwork.svg, /^<svg/)
  // An engine without artwork keeps the abstract landscape of notes.
  const base = compile(REMOTE_WORK, { ...opts, engine: BASE_SUPPORT })
  assert.ok(base.operations.some((op) => op.kind === 'add_nodes' && /--hill-0$/.test(op.ids[0])))
  // An alias (people -> users) and a key draw a badge; a word the kit does not know draws none.
  const withIcons = structuredClone(REMOTE_WORK)
  withIcons.sections.find((s) => s.id === 'office').data.items[0].icon = 'people'
  const badges = (c) => c.operations.filter((op) => op.kind === 'add_nodes' && op.style.role === 'icon').length
  assert.ok(badges(compile(withIcons, { ...opts, engine: FULL_SUPPORT })) > badges(full))
  withIcons.sections.find((s) => s.id === 'office').data.items[0].icon = 'no-such-icon-word'
  assert.equal(badges(compile(withIcons, { ...opts, engine: FULL_SUPPORT })), badges(full))
})

test('ids are stable, unique, within the engine\'s 64 characters, and grouped by section', () => {
  const long = structuredClone(BILL)
  long.sections[0].id = 'a-very-long-section-id-that-would-not-fit-the-engines-note-id-limit-x'
  const c = compile(long, { ...opts, engine: FULL_SUPPORT })
  const ids = c.operations.filter((op) => op.kind === 'add_nodes').map((op) => op.ids[0])
  assert.equal(new Set(ids).size, ids.length)
  assert.ok(ids.every((id) => /^[A-Za-z0-9_-]{1,64}$/.test(id)))
  for (const [id, s] of Object.entries(c.placed.sections)) {
    assert.ok(c.operations.some((op) => op.style?.groupId === s.groupId && op.style.part.section === id))
  }
  assert.ok(JSON.stringify(c.record).length < RECORD_MAX_CHARS)
  assert.equal(c.placed.frame.noteId, 'ig-1-frame')
  // the connectors' ids fit the engine too
  for (const op of c.operations.filter((o) => o.kind === 'connect_nodes')) assert.ok(op.ids.every((id) => /^[A-Za-z0-9_-]{1,64}$/.test(id)))
})

// Restated for the owner bar (TEST v2.10.11 assessment: the picture took about 35% and left one or two sections under
// it): a hero is at most 20% of a portrait page (30% with a growHero fix). A hero its callouts point into keeps the
// 30 to 45% it had (the leaders need it), as asserted here before.
test('the hero takes at most 20% of a portrait page (30% grown), 30 to 45% when callouts point into it; fixes grow it, drop minor sections, add space', () => {
  const plain = { ...REMOTE_WORK, sections: REMOTE_WORK.sections.filter((s) => s.kind !== 'callout') }
  const small = compile(plain, { ...opts, layout: 'stack', engine: FULL_SUPPORT })
  const smallShare = small.placed.sections.hero.box.h / 1350
  assert.ok(smallShare >= 0.14 && smallShare <= 0.2 + 1 / 1350, String(smallShare))
  const smallGrown = compile(plain, { ...opts, layout: 'stack', engine: FULL_SUPPORT, fixes: [{ sectionId: 'hero', action: 'growHero', amount: 0.1 }] })
  assert.ok(smallGrown.placed.sections.hero.box.h >= small.placed.sections.hero.box.h)
  assert.ok(smallGrown.placed.sections.hero.box.h / 1350 <= 0.3 + 1 / 1350)
  const c = compile(REMOTE_WORK, opts)
  const share = c.placed.sections.hero.box.h / 1350
  assert.ok(share >= 0.3 && share <= 0.45, String(share))
  // the same layout with and without the fix (stack's hero runs edge to edge, so its height is not grid's)
  const stack = compile(REMOTE_WORK, { ...opts, layout: 'stack', engine: FULL_SUPPORT })
  const grown = compile(REMOTE_WORK, { ...opts, layout: 'stack', engine: FULL_SUPPORT, fixes: [{ sectionId: 'hero', action: 'growHero', amount: 0.1 }] })
  assert.ok(grown.placed.sections.hero.box.h >= stack.placed.sections.hero.box.h)
  for (const v of [stack, grown]) assert.ok(v.placed.sections.hero.box.h / 1350 >= 0.3 && v.placed.sections.hero.box.h / 1350 <= 0.45)
  const dropped = compile(COMPARE, { ...opts, fixes: [{ sectionId: 'joined', action: 'dropMinor' }] })
  assert.equal(dropped.placed.sections.joined, undefined)
})

test('the backdrop is an ordinary unlocked note at the lowest order: moved, resized, restyled or deleted as any note', () => {
  const c = compile(REMOTE_WORK, { ...opts, engine: FULL_SUPPORT })
  const adds = c.operations.filter((op) => op.kind === 'add_nodes')
  const backdrop = adds[0]
  assert.equal(backdrop.style.role, BACKDROP_ROLE)
  assert.deepEqual(backdrop.style.part, { section: 'page', slot: 'backdrop', index: 0 })
  assert.equal(backdrop.style.locked, undefined)
  // on today's engine (no backdrop role yet) it is role background, part slot backdrop, still unlocked
  const today = compile(REMOTE_WORK, opts)
  const first = today.operations.find((op) => op.kind === 'add_nodes')
  assert.equal(first.style.locked, undefined)
  const slate = land(today)
  const stored = slate.nodes.find((n) => n.options.id === first.ids[0]).options
  assert.notEqual(stored.isLocked, true)
  const moved = applyPlanToJSON(slate, { message: 'Move the backdrop', operations: [{ kind: 'update_nodes', target: { ids: [first.ids[0]] }, changes: { x: 40, width: 900, backgroundColor: '#112233' } }, { kind: 'delete_nodes', target: { ids: [first.ids[0]] } }] }, { requireMatches: true }).slate
  assert.equal(moved.nodes.some((n) => n.options.id === first.ids[0]), false, 'a person may delete it')
})

test('process steps and timeline events are joined by real connectors; no drawn arrows, spines or rails', () => {
  for (const layout of ['stack', 'road', 'grid']) {
    const c = compile(BILL, { ...opts, layout })
    const steps = BILL.sections.find((s) => s.kind === 'process')
    const timeline = BILL.sections.find((s) => s.kind === 'timeline')
    const connects = c.operations.filter((op) => op.kind === 'connect_nodes')
    const inGroup = (id) => connects.filter((op) => op.from.ids[0].startsWith(`${c.placed.sections[id].groupId}--`))
    if (steps) assert.equal(inGroup(steps.id).length, steps.data.steps.length - 1, `${layout}: a connector between each two steps`)
    if (timeline) assert.equal(inGroup(timeline.id).length, timeline.data.events.length - 1, `${layout}: a connector between each two events`)
    assert.equal(c.operations.some((op) => /--(arrow|rail)-\d+$/.test(op.ids?.[0] || '')), false, `${layout}: no drawn arrows or rails`)
    for (const op of connects) assert.ok(op.style.lineColor && op.style.lineWidth > 0)
    // they land as associations the engine keeps
    const slate = land(c)
    const lines = slate.nodes.reduce((n, node) => n + (node.relationships?.associations?.length || 0), 0)
    assert.equal(lines, connects.length)
  }
  assert.ok(BILL.sections.some((s) => s.kind === 'process'), 'the fixture has a process')
})

test('every note that shows a fact cites it, with its source', () => {
  for (const content of [REMOTE_WORK, BILL, COMPARE]) {
    const c = compile(content, { ...opts, engine: FULL_SUPPORT })
    const facts = new Map(content.facts.map((f) => [f.id, f]))
    const adds = c.operations.filter((op) => op.kind === 'add_nodes' && op.text)
    let cited = 0
    for (const op of adds) {
      const shows = content.facts.filter((f) => f.display && op.text.includes(f.display) && content.sections.some((s) => JSON.stringify(s.data).includes(`"fact":"${f.id}"`) && op.style.part?.section === s.id))
      if (!shows.length) continue
      assert.ok(op.style.cite, `${op.ids[0]} ("${op.text}") cites its fact`)
      for (const f of shows) {
        const it = op.style.cite.facts.find((x) => x.id === f.id)
        assert.ok(it, `${op.ids[0]} cites ${f.id}`)
        assert.equal(it.display, f.display)
        const fact = facts.get(f.id)
        if (fact.status === 'sourced') assert.equal(it.status, 'sourced')
        if (fact.status === 'unsourced') assert.equal(it.status, 'unsourced')
      }
      cited += 1
    }
    assert.ok(cited > 0, 'some note shows a fact')
  }
  // without the engine's cite key the notes carry none, and degraded names it
  const today = compile(REMOTE_WORK, { ...opts, engine: { ...FULL_SUPPORT, cite: false } })
  assert.ok(today.operations.every((op) => op.style?.cite === undefined))
  assert.ok(today.degraded.includes('cite'))
})

test('no listener: a person\'s restyle and delete survive a later text edit; a re-layout is only a plan for a suggestion', () => {
  const first = compile(REMOTE_WORK, { ...opts, engine: BASE_SUPPORT })
  let slate = land(first)
  const g = first.placed.sections.meetings.groupId
  const value = `${g}--value-1`
  const label = `${g}--label-0`
  slate = applyPlanToJSON(slate, { message: 'Restyle', operations: [
    { kind: 'update_nodes', target: { ids: [value] }, changes: { backgroundColor: '#ff0066', fontSize: 40 } },
    { kind: 'delete_nodes', target: { ids: [label] } },
  ] }, { requireMatches: true }).slate
  slate = applyPlanToJSON(slate, { message: 'Edit the number', operations: [{ kind: 'update_nodes', target: { ids: [value] }, changes: { text: '11.2 h' } }] }, { requireMatches: true }).slate
  const v = slate.nodes.find((n) => n.options.id === value).options
  assert.equal(v.text, '11.2 h')
  assert.equal(v.backgroundColor, '#ff0066', 'the restyle stays')
  assert.equal(slate.nodes.some((n) => n.options.id === label), false, 'the deleted note stays deleted')
  // the provenance is inert: it is the same record, and nothing in compile reconciles a slate
  assert.deepEqual(slate.options.infographic, first.operations.find((op) => op.kind === 'update_slate')?.changes?.infographic ?? slate.options.infographic)
  // a re-layout from facts: the page's notes out, laid out again; never applied here
  const support = { ...BASE_SUPPORT, slateRecord: true }
  const withRecord = land(compile(REMOTE_WORK, { ...opts, engine: support }))
  const plan = relayout(withRecord, { engine: support, facts: new Map([['f-meet26', { display: '11.2 h', value: 11.2 }]]) })
  assert.equal(plan.operations[0].kind, 'delete_nodes')
  assert.ok(plan.operations.some((op) => op.kind === 'add_nodes'))
  const only = relayout(withRecord, { engine: support, sectionIds: ['meetings'] })
  assert.ok(only.operations[0].target.ids.every((id) => id.startsWith(`${g}--`)))
  assert.ok(only.operations.filter((op) => op.kind === 'add_nodes').every((op) => op.style.groupId === g))
  assert.throws(() => relayout({ options: {}, nodes: [] }), /no provenance/)
})

// ─── Visual review 2026-12-02: a picture on every page, icons, three structures, readable marks ───

const boxesOf = (c) => Object.entries(c.placed.sections).filter(([id]) => !['title', 'footer'].includes(id)).map(([id, s]) => [id, Math.round(s.box.x), Math.round(s.box.w), Math.round(s.box.h)])

test('the three default looks differ in structure, not only in paint', () => {
  for (const content of [REMOTE_WORK, BILL, COMPARE]) {
    const [a, b, c] = compileVariants(content, { frame: 'portrait', engine: FULL_SUPPORT })
    assert.notDeepEqual(boxesOf(a), boxesOf(b), `${content.title}: A and B`)
    assert.notDeepEqual(boxesOf(b), boxesOf(c), `${content.title}: B and C`)
    assert.notDeepEqual(boxesOf(a), boxesOf(c), `${content.title}: A and C`)
    for (const v of [a, b, c]) assert.deepEqual(v.problems, [], `${content.title} ${v.layout}`)
  }
  // bands run from edge to edge of the page; stack's hero too
  const bands = compile(REMOTE_WORK, { ...opts, layout: 'bands', engine: FULL_SUPPORT })
  const card = bands.operations.find((op) => op.kind === 'add_nodes' && /-model--card-0$/.test(op.ids[0]))
  assert.equal(card.x, 0)
  const stack = compile(REMOTE_WORK, { ...opts, layout: 'stack', engine: FULL_SUPPORT })
  assert.equal(stack.placed.sections.hero.box.x, 0)
  assert.equal(stack.placed.sections.hero.box.w, 1080)
})

test('a page without a hero gets the kit scene that matches it; one that says none gets none', () => {
  const bill = compile(BILL, { ...opts, engine: FULL_SUPPORT })
  const scene = bill.operations.find((op) => op.kind === 'add_nodes' && op.style.artwork && op.style.part.section === 'hero')
  assert.ok(scene, 'a hero is drawn')
  assert.match(scene.style.artwork.svg, /Civic building/)
  const none = structuredClone(BILL)
  none.sections.unshift({ id: 'hero', kind: 'hero', data: { concept: 'nothing', mode: 'none' } })
  assert.ok(!compile(none, { ...opts, engine: FULL_SUPPORT }).operations.some((op) => op.style?.part?.section === 'hero'))
})

test('every section heading wears an icon badge; a heading the kit has no word for takes its kind\'s', () => {
  for (const content of [REMOTE_WORK, BILL, COMPARE]) {
    const c = compile(content, { ...opts, engine: FULL_SUPPORT })
    for (const sec of content.sections.filter((s) => s.heading)) {
      const group = c.placed.sections[sec.id]?.groupId
      if (!group) continue
      assert.ok(c.operations.some((op) => op.kind === 'add_nodes' && op.ids[0] === `${group}--headicon-0` && op.style.role === 'icon'), `${sec.id} has its icon`)
    }
  }
  const bare = structuredClone(BILL)
  for (const sec of bare.sections) delete sec.icon
  const c = compile(bare, { ...opts, engine: FULL_SUPPORT })
  assert.ok(c.operations.some((op) => op.ids?.[0] === `${c.placed.sections.when.groupId}--headicon-0`), 'a timeline takes the calendar')
})

test('a wrapped title keeps no word alone on its last line', () => {
  for (const layout of ['stack', 'bands']) {
    const c = compile(REMOTE_WORK, { ...opts, layout, engine: FULL_SUPPORT })
    const title = c.operations.find((op) => op.kind === 'add_nodes' && /-title--title-0$/.test(op.ids[0]))
    // "State of Remote Work" wraps as "State of" / "Remote Work": the column is narrower than "State of Remote"
    assert.ok(title.width < 900, `${layout}: ${title.width}`)
  }
})

test('comparison marks: a check, a cross and a half disc, with a key', () => {
  const c = compile(COMPARE, { ...opts, engine: FULL_SUPPORT })
  const g = c.placed.sections.table.groupId
  const notes = c.operations.filter((op) => op.kind === 'add_nodes' && op.ids[0].startsWith(`${g}--`))
  const glyphs = notes.filter((op) => /--mark-\d+$/.test(op.ids[0]) && op.shape && typeof op.shape === 'object')
  assert.ok(glyphs.some((op) => op.shape.name === 'ig-half'), 'partly is a half disc')
  assert.ok(glyphs.filter((op) => op.shape.name !== 'ig-half').length >= 5, 'yes and no are kit glyphs')
  assert.deepEqual(notes.filter((op) => /--key-\d+$/.test(op.ids[0])).map((op) => op.text), ['Yes', 'Partly', 'No'])
})

// The share of its size a line of words takes on the canvas (the face's ascent and descent: its hhea table, which the
// browser reads), from the font files the app serves.
const FONT_DIR = new URL('../web/app/public/fonts/', import.meta.url)
const FONT_FOLDERS = { Inter: 'inter', Manrope: 'manrope', 'Space Grotesk': 'space-grotesk', Fraunces: 'fraunces', Lora: 'lora', Anton: 'anton', 'IBM Plex Mono': 'ibm-plex-mono', 'Abril Fatface': 'abril-fatface', 'PT Sans': 'pt-sans', Caveat: 'caveat', 'Courier Prime': 'courier-prime' }
function faceHeightOf(family) {
  const folder = FONT_FOLDERS[family]
  const file = folder && readdirSync(new URL(folder + '/', FONT_DIR)).find((f) => /-latin-(\d+|wght)-normal\.woff2$/.test(f))
  if (!file) return null
  // woff2: the table directory, then one brotli stream; head and hhea are stored as they are
  const b = readFileSync(new URL(`${folder}/${file}`, FONT_DIR)); let p = 48
  const base128 = () => { let v = 0; for (let i = 0; i < 5; i++) { const c = b[p++]; v = v * 128 + (c & 127); if (!(c & 128)) return v } return v }
  const KNOWN = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep']
  const tables = []
  for (let i = b.readUInt16BE(12); i > 0; i--) {
    const flags = b[p++]; const tag = (flags & 63) === 63 ? b.toString('latin1', p, (p += 4)) : KNOWN[flags & 63] ?? String(flags & 63)
    const length = base128(); const changed = tag === 'glyf' || tag === 'loca' ? flags >> 6 !== 3 : flags >> 6 !== 0
    tables.push({ tag, length: changed ? base128() : length })
  }
  const data = brotliDecompressSync(b.subarray(p, p + b.readUInt32BE(20))); let at = 0; const t = {}
  for (const { tag, length } of tables) { t[tag] = data.subarray(at, at + length); at += length }
  return (t.hhea.readInt16BE(4) - t.hhea.readInt16BE(6)) / t.head.readUInt16BE(18)
}

test('the canvas never grows a text note of an infographic: each is made as tall as the canvas draws its words', () => {
  // (the canvas grows a note whose words need more than its height, Node.fitHeightToText, and a first open would save that.
  // Its words: their lines, from the first one's top to the last one's foot, and 7 px on each side. A note with a line
  // height of its own takes each line at that line height, the last one too (engine 4.3.0, slateboxjs core/ownLines.ts,
  // which no entry exports: the rule is written out here); any other note takes the face's own height for its last line.
  // Where the ink of the letters reaches past that is the engine's to measure in the browser: not checked here.)
  const faces = new Map()
  const short = []
  const titles = ['Bread', 'A croissant takes 3 days and 27 layers', 'Why teams that meet less often ship more software, and what the ones that never meet get wrong']
  for (const content of Object.values(FIXTURES)) for (const styleId of THEME_IDS) for (const layout of ['grid', 'stack']) for (const title of titles) {
    const slate = land(compile({ ...content, title }, { ...opts, styleId, layout }))
    for (const { options: o } of slate.nodes) {
      // a custom outline is not grown (its words shrink instead: Node.isCustomShape), nor a drawing
      const outline = o.shape === 'custom' && /^[Mm]/.test(String(o.vectorPath || '').trim()) && (o.fillRule === 'evenodd' || o.fillRule === 'nonzero' || o.textBox !== undefined || Boolean(o.shapeRef))
      if (!String(o.text ?? '').trim() || outline || o.svgContent) continue
      if (!faces.has(o.fontFamily)) faces.set(o.fontFamily, faceHeightOf(o.fontFamily))
      const face = faces.get(o.fontFamily)
      assert.ok(face, `the face of ${o.fontFamily} is served`)
      const style = { family: o.fontFamily, size: o.fontSize, weight: o.fontWeight, tracking: o.letterSpacing || 0, case: o.textTransform }
      const lineHeight = o.lineHeight ?? ENGINE_LINE_HEIGHT
      const lines = wrapLines(o.text, style, Math.max(8, o.width - 2 * TEXT_PAD)).length
      const last = o.lineHeight != null ? Math.min(face, o.lineHeight) : face
      const needed = Math.ceil(((lines - 1) * lineHeight + last) * o.fontSize) + 2 * TEXT_PAD
      if (needed > o.height + 1) short.push(`${content.title} ${styleId} ${layout} ${o.id}: ${o.height} of ${needed} (${lines} lines at ${o.fontSize}/${lineHeight} ${o.fontFamily})`)
    }
  }
  assert.deepEqual(short, [])
})
