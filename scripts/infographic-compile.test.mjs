// Infographic compiler (A1): content → engine plans the installed engine takes, deterministic, the
// words exactly as written, every note in the page, engine features detected (never assumed), the
// record, and recompile/reflow after an edit that keeps hand-placed notes where they are.
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlanToJSON, validatePlan } from 'slateboxjs/operations'
import { BASE_SUPPORT, FULL_SUPPORT, compile, compileVariants, engineSupport, forEngine, installedSupport, recompileSection, reconcile } from '../web/app/imports/api/common/infographics/compile.mjs'
import { FRAME_IDS, FRAME_PRESETS, RECORD_MAX_CHARS, SLATE_KEY } from '../web/app/imports/api/common/infographics/contract.mjs'
import { writeBack } from '../web/app/imports/api/common/infographics/model.mjs'
import { themeById } from '../web/app/imports/api/common/infographics/themes.mjs'
import { BILL, COMPARE, FIXTURES, REMOTE_WORK } from './infographic-compile-fixtures.mjs'

const GATED = ['fillGradient', 'elevation', 'shadowColor', 'glow', 'fontWeight', 'fontStyle', 'letterSpacing', 'lineHeight', 'textTransform', 'numeric', 'artwork', 'role', 'part']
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

test('the source line names every source; a number with no source carries its flag', () => {
  const c = compile(COMPARE, opts)
  const footer = c.operations.find((op) => /--sources-0$/.test(op.ids?.[0] || ''))
  assert.equal(footer.text, 'Source: Workshop sign-ups slate.')
  const flags = c.operations.filter((op) => /--flag-\d+$/.test(op.ids?.[0] || ''))
  assert.equal(flags.length, 1)
  assert.equal(flags[0].text, 'No source yet')
  const bill = compile(BILL, opts).operations.find((op) => /--sources-0$/.test(op.ids?.[0] || ''))
  assert.equal(bill.text, 'Sources: congress.gov; U.S. Senate Rule XXII; U.S. Constitution, Article I, Section 7.')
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
  assert.ok(adds.some((op) => op.style.fillGradient?.type === 'radial'), 'the background glows')
  assert.ok(adds.some((op) => op.style.elevation === 'e2'), 'cards are raised')
  const slate = full.operations.find((op) => op.kind === 'update_slate')
  assert.deepEqual(slate.changes[SLATE_KEY], full.record)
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
  for (const [id, s] of Object.entries(c.record.sections)) {
    assert.ok(c.operations.some((op) => op.style?.groupId === s.groupId && op.style.part.section === id))
  }
  assert.ok(JSON.stringify(c.record).length < RECORD_MAX_CHARS)
  assert.equal(c.record.frame.noteId, 'ig-1-frame')
})

// Restated for the owner bar (TEST v2.10.11 assessment: the picture took about 35% and left one or two sections under
// it): a hero is at most 20% of a portrait page (30% with a growHero fix). A hero its callouts point into keeps the
// 30 to 45% it had (the leaders need it), as asserted here before.
test('the hero takes at most 20% of a portrait page (30% grown), 30 to 45% when callouts point into it; fixes grow it, drop minor sections, add space', () => {
  const plain = { ...REMOTE_WORK, sections: REMOTE_WORK.sections.filter((s) => s.kind !== 'callout') }
  const small = compile(plain, { ...opts, layout: 'stack', engine: FULL_SUPPORT })
  const smallShare = small.record.sections.hero.box.h / 1350
  assert.ok(smallShare >= 0.14 && smallShare <= 0.2 + 1 / 1350, String(smallShare))
  const smallGrown = compile(plain, { ...opts, layout: 'stack', engine: FULL_SUPPORT, fixes: [{ sectionId: 'hero', action: 'growHero', amount: 0.1 }] })
  assert.ok(smallGrown.record.sections.hero.box.h >= small.record.sections.hero.box.h)
  assert.ok(smallGrown.record.sections.hero.box.h / 1350 <= 0.3 + 1 / 1350)
  const c = compile(REMOTE_WORK, opts)
  const share = c.record.sections.hero.box.h / 1350
  assert.ok(share >= 0.3 && share <= 0.45, String(share))
  // the same layout with and without the fix (stack's hero runs edge to edge, so its height is not grid's)
  const stack = compile(REMOTE_WORK, { ...opts, layout: 'stack', engine: FULL_SUPPORT })
  const grown = compile(REMOTE_WORK, { ...opts, layout: 'stack', engine: FULL_SUPPORT, fixes: [{ sectionId: 'hero', action: 'growHero', amount: 0.1 }] })
  assert.ok(grown.record.sections.hero.box.h >= stack.record.sections.hero.box.h)
  for (const v of [stack, grown]) assert.ok(v.record.sections.hero.box.h / 1350 >= 0.3 && v.record.sections.hero.box.h / 1350 <= 0.45)
  const dropped = compile(COMPARE, { ...opts, fixes: [{ sectionId: 'joined', action: 'dropMinor' }] })
  assert.equal(dropped.record.sections.joined, undefined)
})

test('recompile: an edited number redraws its mark; longer words reflow the sections below', () => {
  const first = compile(REMOTE_WORK, { ...opts, engine: BASE_SUPPORT })
  const slate = land(first)
  const record = first.record
  const bar = `${record.sections.meetings.groupId}--bar-1`
  // 8.6 → 11.2: the 2026 bar grows to the full track.
  const edit = writeBack(record, { id: `${record.sections.meetings.groupId}--value-1` }, '11.2 h', { keepSource: true })
  const ops = recompileSection({ ...record, content: edit.content }, 'meetings', slate, { engine: BASE_SUPPORT })
  const grow = ops.find((op) => op.kind === 'update_nodes' && op.target.ids[0] === bar)
  const track = slate.nodes.find((n) => n.options.id === `${record.sections.meetings.groupId}--track-1`).options
  assert.ok(Math.abs(grow.changes.width - track.width) < 0.01)
  assert.equal(ops.find((op) => op.target?.ids?.[0] === `${record.sections.meetings.groupId}--value-1`).changes.text, '11.2 h')
  const after = applyPlanToJSON(slate, { message: 'Edit', operations: ops }, { requireMatches: false }).slate
  assert.ok(Math.abs(after.nodes.find((n) => n.options.id === bar).options.width - track.width) < 0.01)
  // Nothing else moved: a number edit is not a reflow. Only a number worked out from it follows (the callout's
  // change in meeting hours, from 2023 to 2026, is now 0%), its words and nothing else.
  const follows = `${record.sections.c2.groupId}--value-0`
  assert.ok(ops.every((op) => op.kind !== 'update_nodes' || op.target.ids[0].startsWith(record.sections.meetings.groupId) || (op.target.ids[0] === follows && Object.keys(op.changes).join() === 'text')))
  assert.equal(ops.find((op) => op.target?.ids?.[0] === follows).changes.text, '0%')
  // A long note wraps to more lines: the page is laid out again around it, and still fits.
  const bill = compile(BILL, { ...opts, engine: BASE_SUPPORT })
  const billSlate = land(bill)
  const steps = bill.record.sections.steps.groupId
  const long = writeBack(bill.record, { id: `${steps}--note-1` }, 'Experts hold hearings, then mark up the text and vote to send it on to the full chamber.')
  const reflow = recompileSection({ ...bill.record, content: long.content }, 'steps', billSlate, { engine: BASE_SUPPORT })
  assert.equal(reflow.find((op) => op.target?.ids?.[0] === `${steps}--note-1`).changes.text, 'Experts hold hearings, then mark up the text and vote to send it on to the full chamber.')
  assert.ok(reflow.find((op) => op.target?.ids?.[0] === `${steps}--card-0`).changes.height > bill.record.sections.steps.box.h)
  const below = bill.record.sections.when.groupId
  assert.ok(reflow.some((op) => op.kind === 'update_nodes' && op.target.ids[0].startsWith(below) && op.changes.y > 0), 'the section below moves down')
  assert.deepEqual(compile(long.content, { ...opts, engine: BASE_SUPPORT }).problems, [])
})

test('recompile keeps hand-placed notes, follows a moved section, and removes notes no longer drawn', () => {
  const first = compile(REMOTE_WORK, { ...opts, engine: BASE_SUPPORT })
  let slate = land(first)
  const record = first.record
  const g = record.sections.meetings.groupId
  // The person dragged one label away and moved the savings section 30 down.
  const label = `${g}--label-0`
  slate = applyPlanToJSON(slate, { message: 'Move', operations: [{ kind: 'update_nodes', target: { ids: [label] }, changes: { x: 5, y: 5 } }] }, { requireMatches: false }).slate
  const moved = { ...record, sections: { ...record.sections, savings: { ...record.sections.savings, manual: true, offset: { x: 0, y: 30 } } } }
  const longer = writeBack(moved, { id: `${g}--label-1` }, '2026, after the switch to async')
  const ops = recompileSection({ ...moved, content: longer.content }, 'meetings', slate, { engine: BASE_SUPPORT, manual: new Set([label]) })
  assert.equal(ops.some((op) => op.target?.ids?.[0] === label), false, 'the hand-placed label stays')
  const card = ops.find((op) => op.target?.ids?.[0] === `${record.sections.savings.groupId}--card-0`)
  assert.equal(card.changes.y, record.sections.savings.box.y + 30)
  // A section taken out of the content: its notes go.
  const fewer = structuredClone(record.content)
  fewer.sections = fewer.sections.filter((s) => s.id !== 'meetings')
  const out = reconcile(compile(fewer, { ...opts, engine: BASE_SUPPORT }), slate, { record, support: BASE_SUPPORT })
  assert.ok(out.operations.find((op) => op.kind === 'delete_nodes')?.target.ids.includes(`${g}--bar-1`))
  assert.throws(() => recompileSection(record, 'nope', slate), /not a section/)
})

// ─── Visual review 2026-12-02: a picture on every page, icons, three structures, readable marks ───

const boxesOf = (c) => Object.entries(c.record.sections).filter(([id]) => !['title', 'footer'].includes(id)).map(([id, s]) => [id, Math.round(s.box.x), Math.round(s.box.w), Math.round(s.box.h)])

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
  assert.equal(stack.record.sections.hero.box.x, 0)
  assert.equal(stack.record.sections.hero.box.w, 1080)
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
      const group = c.record.sections[sec.id]?.groupId
      if (!group) continue
      assert.ok(c.operations.some((op) => op.kind === 'add_nodes' && op.ids[0] === `${group}--headicon-0` && op.style.role === 'icon'), `${sec.id} has its icon`)
    }
  }
  const bare = structuredClone(BILL)
  for (const sec of bare.sections) delete sec.icon
  const c = compile(bare, { ...opts, engine: FULL_SUPPORT })
  assert.ok(c.operations.some((op) => op.ids?.[0] === `${c.record.sections.when.groupId}--headicon-0`), 'a timeline takes the calendar')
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
  const g = c.record.sections.table.groupId
  const notes = c.operations.filter((op) => op.kind === 'add_nodes' && op.ids[0].startsWith(`${g}--`))
  const glyphs = notes.filter((op) => /--mark-\d+$/.test(op.ids[0]) && op.shape && typeof op.shape === 'object')
  assert.ok(glyphs.some((op) => op.shape.name === 'ig-half'), 'partly is a half disc')
  assert.ok(glyphs.filter((op) => op.shape.name !== 'ig-half').length >= 5, 'yes and no are kit glyphs')
  assert.deepEqual(notes.filter((op) => /--key-\d+$/.test(op.ids[0])).map((op) => op.text), ['Yes', 'Partly', 'No'])
})
