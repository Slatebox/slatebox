// A picture made for an infographic afterwards never covers a word, a number, an icon or a line (2026-12-30: on a page with no place for
// one, 2.92.0 laid it over the heading and the steps). Looked at box by box, over every layout, page size and number of steps: the picture
// with its label and its credit line on one side, everything else on the slate on the other.
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { compile, plansOf, relayout } from '../web/app/imports/api/common/infographics/compile.mjs'
import { FRAME_PRESETS, LAYOUTS } from '../web/app/imports/api/common/infographics/contract.mjs'
import { boxOfNote, recordView } from '../web/app/imports/api/common/infographics/model.mjs'
import { infographicsConfig } from '../web/app/server/infographics/config.mjs'
import { HERO_WORDS } from '../web/app/server/infographics/hero.mjs'
import { makeHero } from '../web/app/server/infographics/pipeline.mjs'
import { FIXTURES } from './infographic-compile-fixtures.mjs'

const STEPS = [['Mix', 'Flour, milk, yeast'], ['Rest', 'One hour, covered'], ['Fold', 'Butter in thin layers'], ['Chill', 'Overnight, in the cold'], ['Shape', 'Triangles, rolled tight'], ['Proof', 'Until they wobble'], ['Glaze', 'One egg, beaten'], ['Bake', '18 minutes at 400 F']]
/** A page whose idea of a picture has no drawing in the kit, so it is laid out with no place for one. */
const recipe = (steps) => ({
  v: 1, title: 'A croissant takes 3 days', keyMessage: 'Slow dough makes the layers.', facts: [{ id: 'f1', text: 'Three days', display: '3 days', source: { kind: 'person', title: 'You' }, status: 'sourced' }],
  sections: [
    { id: 'hero', kind: 'hero', data: { concept: 'a croissant on a tray' } },
    { id: 'steps', kind: 'process', heading: 'Three days', data: { steps: STEPS.slice(0, steps).map(([label, note]) => ({ label, note })) } },
    { id: 'foot', kind: 'footer', data: { sources: true } },
  ],
})
const drawn = (content, look) => {
  const compiled = compile(content, { styleId: 'editorial', seed: 1, background: true, ...look })
  return plansOf(compiled.operations, 'Drawn').reduce((slate, plan) => applyPlanToJSON(slate, plan, { requireMatches: true, userMessage: 'an infographic with its background' }).slate, { options: {}, nodes: [] })
}
const box = (o) => { const at = boxOfNote(o); return { id: o.id, text: o.text, x: at.x, y: at.y, w: at.width, h: at.height } }
const meet = (a, b) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5
const inside = (a, b) => a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.w <= b.x + b.w + 0.5 && a.y + a.h <= b.y + b.h + 0.5
const notesOf = (slate) => slate.nodes.map((node) => node.options)
const pageOf = (slate) => box(notesOf(slate).find((o) => o.sbPart?.slot === 'backdrop'))
/** The lines between notes, each as the box between the middles of its two notes. */
const linesOf = (slate) => slate.nodes.flatMap((node) => (node.relationships?.associations || []).map((line) => {
  const [a, b] = [line.parentId ?? node.options.id, line.childId].map((id) => box(notesOf(slate).find((o) => o.id === id))), mid = (one) => [one.x + one.w / 2, one.y + one.h / 2]
  const [[ax, ay], [bx, by]] = [mid(a), mid(b)]
  return { id: `line ${a.id} to ${b.id}`, x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(ax - bx) + 1, h: Math.abs(ay - by) + 1 }
}))

const asking = () => {
  let n = 0
  const seen = { made: [], counted: 0 }
  const deps = {
    newId: () => `new-${++n}`,
    makePicture: async (_who, request) => { seen.made.push(request); return { url: '/files/u_pic.png', key: 'u_pic.png', width: request.width, height: request.height, model: 'an-image-model', bill: { id: 'b' } } },
    heroUses: { take: async () => { seen.counted += 1; return seen.counted }, give: async () => { seen.counted -= 1 } },
  }
  return { seen, ask: (slate) => makeHero({ principal: { userId: 'ana' }, deps, config: infographicsConfig({}) }, { slate, record: recordView(slate) }) }
}
const landed = (slate, out) => plansOf(out.operations, 'A picture').reduce((now, plan) => applyPlanToJSON(now, plan, { requireMatches: true }).slate, slate)

/** What the picture, its label or its credit line covers, and whether they stand on the page. callouts: the sections that point into the picture, and stand before it. → problems, in words */
function wrong(slate, out, callouts = []) {
  const notes = notesOf(slate), page = pageOf(slate), its = notes.find((o) => o.id === out.record.hero.noteId), picture = box(its)
  const mine = notes.filter((o) => ['image', 'accent-label', 'credit'].includes(o.sbPart?.slot) && o.sbPart.section === its.sbPart.section)
  const chips = mine.filter((o) => o.id !== picture.id).map(box)
  // (a wide page's color band runs behind the picture beside its words: it holds nothing itself)
  const order = notes.map((o) => o.id), pointing = (id) => callouts.includes(notes.find((o) => o.id === id)?.sbPart?.section)
  const others = notes.filter((o) => !mine.includes(o) && !['backdrop', 'glow', 'card'].includes(o.sbPart?.slot)).map(box)
  const said = []
  for (const one of [picture, ...chips]) {
    if (!inside(one, page)) said.push(`${one.text || 'the picture'} leaves the page`)
    for (const other of [...others, ...linesOf(slate)]) if (meet(one, other) && !(one === picture && pointing(other.id) && order.indexOf(other.id) > order.indexOf(picture.id))) said.push(`${one.text || 'the picture'} lies on ${other.text || other.id}`)
  }
  for (const chip of chips) if (!inside(chip, picture)) said.push(`${chip.text} is not on the picture`)
  if (chips.length !== 2) said.push(`${chips.length} of label and credit`)
  else if (meet(...chips)) said.push('the label lies on the credit line')
  if (picture.w < page.w * 0.28 || picture.h < 100) said.push(`too small to see: ${picture.w} by ${picture.h}`)
  return said
}

test('every layout, page size and number of steps: the picture, its label and its credit line cover nothing', async () => {
  const said = [], where = { grown: 0, standing: 0 }
  for (const layout of LAYOUTS) for (const frame of Object.keys(FRAME_PRESETS)) for (let steps = 3; steps <= 8; steps += 1) {
    const before = drawn(recipe(steps), { layout, frame }), { ask, seen } = asking(), out = await ask(before), name = `${layout}, ${frame}, ${steps} steps`
    if (!out.operations) { said.push(`${name}: ${out.message}`); continue }
    const after = landed(before, out)
    said.push(...wrong(after, out).map((words) => `${name}: ${words}`))
    where[pageOf(after).h > pageOf(before).h ? 'grown' : 'standing'] += 1
    // (every word that was there is there)
    const words = (slate) => notesOf(slate).filter((o) => o.sbPart?.section !== 'hero').map((o) => o.text).filter(Boolean).sort()
    if (JSON.stringify(words(after)) !== JSON.stringify(words(before))) said.push(`${name}: words went missing`)
    const at = box(notesOf(after).find((o) => o.id === out.record.hero.noteId))
    if (Math.abs(seen.made[0].width - at.w) > 1 || Math.abs(seen.made[0].height - at.h) > 1) said.push(`${name}: asked for in another size than it has`)
  }
  assert.deepEqual(said, [])
  assert.equal(where.grown, 0, `a page nobody changed keeps its size: ${JSON.stringify(where)}`)
})

test('every kind of section, with somebody\'s sticky note and line on the page: they are covered as little', async () => {
  const said = []
  for (const [name, given] of Object.entries(FIXTURES)) for (const layout of LAYOUTS) for (const frame of Object.keys(FRAME_PRESETS)) {
    const content = { ...given, sections: [...given.sections.filter((s) => s.kind !== 'hero'), { id: 'none', kind: 'hero', data: { mode: 'none' } }] }
    const before = drawn(content, { layout, frame }), page = pageOf(before)
    const slate = applyPlanToJSON(before, { message: 'A sticky', operations: [
      { kind: 'add_nodes', count: 1, ids: ['sticky'], shape: 'rectangle', text: 'Ask Ana', x: page.x + page.w * 0.55, y: page.y + page.h * 0.72, width: 160, height: 120 },
      { kind: 'add_nodes', count: 1, ids: ['beside'], shape: 'rectangle', text: 'Beside it', x: page.x + page.w + 60, y: page.y + page.h * 0.5, width: 160, height: 90 },
      { kind: 'connect_nodes', from: { ids: ['sticky'] }, to: { ids: ['beside'] } },
    ] }, { requireMatches: true }).slate
    for (const [how, start] of [['alone', before], ['with a sticky', slate]]) {
      const out = await asking().ask(start)
      if (!out.operations) { said.push(`${name}, ${layout}, ${frame}, ${how}: ${out.message}`); continue }
      said.push(...wrong(landed(start, out), out, given.sections.filter((s) => s.kind === 'callout').map((s) => s.id)).map((words) => `${name}, ${layout}, ${frame}, ${how}: ${words}`))
    }
  }
  assert.deepEqual(said, [])
})

const FULL = { layout: 'stack', frame: 'wide' }
const changed = (slate, changes, id = notesOf(slate).find((o) => o.text === 'Mix').id) => applyPlanToJSON(slate, { message: 'By hand', operations: [{ kind: 'update_nodes', target: { ids: [id] }, changes }] }, { requireMatches: true }).slate
/** A page with no free area for a picture, whatever is on it. */
const crowded = (slate, more = []) => {
  const page = pageOf(slate), operations = []
  for (let i = 0; i < 4; i += 1) for (let j = 0; j < 4; j += 1) operations.push({ kind: 'add_nodes', count: 1, ids: [`own-${i}-${j}`], shape: 'rectangle', text: `Note ${i}${j}`, x: page.x + page.w * (0.05 + i * 0.25), y: page.y + page.h * (0.05 + j * 0.25), width: 90, height: 60 })
  return applyPlanToJSON(slate, { message: 'By hand', operations: [...operations, ...more] }, { requireMatches: true }).slate
}

test('a page somebody changed by hand is never laid out again: it grows by a strip, and what they did stays', async () => {
  const before = crowded(changed(drawn(recipe(4), FULL), { text: 'Mix by hand', x: 300 })), out = await asking().ask(before), after = landed(before, out)
  assert.deepEqual(wrong(after, out), [])
  assert.ok(pageOf(after).h > pageOf(before).h)
  const still = (slate) => notesOf(slate).filter((o) => o.id !== pageOf(slate).id && !out.operations.some((op) => op.kind === 'add_nodes' && op.ids.includes(o.id))).map((o) => [o.id, o.text, o.xPos, o.yPos, o.width, o.height])
  assert.deepEqual(still(after), still(before))
})

test('no room anywhere: no picture is made, nothing is counted or charged, and the reply says why', async () => {
  const slate = drawn(recipe(4), FULL), page = pageOf(slate), wall = (id, y) => ({ kind: 'add_nodes', count: 1, ids: [id], shape: 'rectangle', text: 'Somebody else\'s', x: page.x + 80, y, width: page.w - 160, height: 120 })
  const before = crowded(slate, [wall('above', page.y - 200), wall('below', page.y + page.h + 80)]), { ask, seen } = asking(), out = await ask(before)
  assert.deepEqual(out, { refused: 'full', status: 409, message: HERO_WORDS.full })
  assert.deepEqual(seen, { made: [], counted: 0 })
  assert.equal(HERO_WORDS.full, 'There is no room for a picture on this infographic without covering something, so none was made. Move the notes around the page away, or take something off it, and ask again.')
})

test('something of somebody\'s in the picture\'s own place stays before it, and the label and the credit line keep clear of it', async () => {
  for (const layout of LAYOUTS) for (const frame of Object.keys(FRAME_PRESETS)) {
    const content = { ...FIXTURES.BILL, sections: [{ id: 'hero', kind: 'hero', data: { mode: 'raster', concept: 'a bill' } }, ...FIXTURES.BILL.sections.filter((s) => s.kind !== 'hero')] }
    const before = drawn(content, { layout, frame }), place = recordView(before).sections.hero.box, name = `${layout}, ${frame}`
    const slate = applyPlanToJSON(before, { message: 'Stickies', operations: [[place.x + place.w - 150, place.y + 10, 'top'], [place.x + 10, place.y + place.h - 50, 'low']].map(([x, y, id]) => ({ kind: 'add_nodes', count: 1, ids: [id], shape: 'rectangle', text: `Ask Ana ${id}`, x, y, width: 140, height: 42 })) }, { requireMatches: true }).slate
    const out = await asking().ask(slate), after = landed(slate, out), notes = notesOf(after), order = notes.map((o) => o.id), at = (id) => box(notes.find((o) => o.id === id))
    const picture = notes.find((o) => o.id === out.record.hero.noteId), chips = notes.filter((o) => ['accent-label', 'credit'].includes(o.sbPart?.slot) && o.sbPart.section === picture.sbPart.section)
    assert.deepEqual([at(picture.id).x, at(picture.id).y].map(Math.round), [place.x, place.y].map(Math.round), name)
    for (const id of ['top', 'low']) {
      assert.ok(order.indexOf(id) > order.indexOf(picture.id), `${name}: ${id} is seen`)
      for (const chip of chips) assert.ok(!meet(box(chip), at(id)), `${name}: ${chip.text} lies on ${id}`)
    }
    for (const chip of chips) assert.ok(inside(box(chip), at(picture.id)), `${name}: ${chip.text} is on the picture`)
  }
})

test('a page with little on it is filled: its words are larger and its steps go down the page, over every layout and size', () => {
  const said = []
  for (const layout of LAYOUTS) for (const frame of Object.keys(FRAME_PRESETS)) for (let steps = 3; steps <= 8; steps += 1) for (const heroPlace of [false, true]) {
    const compiled = compile(recipe(steps), { styleId: 'editorial', seed: 1, layout, frame, heroPlace }), { sections, frame: { box: page } } = compiled.placed, name = `${layout}, ${frame}, ${steps} steps${heroPlace ? ', a place for a picture' : ''}`
    said.push(...compiled.problems.map(({ message }) => `${name}: ${message}`))
    const over = sections.steps.box.y - Math.max(sections.title.box.y + sections.title.box.h, heroPlace && frame !== 'wide' ? sections.hero.box.y + sections.hero.box.h : 0), under = sections.foot.box.y - sections.steps.box.y - sections.steps.box.h
    // (what is left stands above and below alike, not all of it in the lower half)
    if (under > page.h * 0.2) said.push(`${name}: ${Math.round((under / page.h) * 100)}% of the page is empty under its steps`)
    if (over > page.h * 0.2) said.push(`${name}: ${Math.round((over / page.h) * 100)}% of the page is empty over its steps`)
  }
  assert.deepEqual(said, [])
})

test('a page that is full stays as it was laid out', () => {
  for (const [name, content] of Object.entries(FIXTURES)) for (const layout of LAYOUTS) {
    const look = { styleId: 'editorial', seed: 1, layout, frame: 'portrait' }
    assert.deepEqual(compile(content, look).placed, compile(content, { ...look, spread: false }).placed, `${name}, ${layout}`)
  }
})

// Pages are spread over their height since 2.93; one saved before is not (spread: false draws the page the older code drew).
test('a page from before pages were spread: a section laid out again keeps its place, and a picture is laid into the page', async () => {
  const said = [], tried = { sections: 0, pictures: 0 }
  const step = (id, from) => ({ id, kind: 'process', heading: id, data: { steps: STEPS.slice(from, from + 3).map(([label, note]) => ({ label, note })) } })
  const two = { ...recipe(3), sections: [recipe(3).sections[0], step('first', 0), step('second', 3), recipe(3).sections[2]] }
  const bounds = (slate, id) => { const all = notesOf(slate).filter((o) => o.sbPart?.section === id && o.sbPart.slot !== 'glow').map(box), x = Math.min(...all.map((b) => b.x)), y = Math.min(...all.map((b) => b.y)); return { x, y, w: Math.max(...all.map((b) => b.x + b.w)) - x, h: Math.max(...all.map((b) => b.y + b.h)) - y } }
  const places = (slate) => notesOf(slate).filter((o) => o.sbPart?.section).map((o) => { const b = box(o); return [o.id, ...[b.x, b.y, b.w, b.h].map(Math.round)].join(' ') }).sort()
  for (const layout of LAYOUTS) for (const frame of Object.keys(FRAME_PRESETS)) {
    for (const spread of [false, true]) {
      const slate = drawn(two, { layout, frame, spread }), id = `${layout} ${frame} ${spread ? 'spread' : 'from before'}`
      for (const section of ['first', 'second']) {
        const again = plansOf(relayout(slate, { sectionIds: [section] }).operations, 'Again').reduce((now, plan) => applyPlanToJSON(now, plan, { requireMatches: true }).slate, slate)
        if (meet(bounds(again, 'first'), bounds(again, 'second')) && !meet(bounds(slate, 'first'), bounds(slate, 'second'))) said.push(`${id}: ${section} lies on the other list`)
        if (places(again).join() !== places(slate).join()) said.push(`${id}: ${section} is not where it was`)
        tried.sections += 1
      }
    }
    for (const steps of [3, 6]) {
      const slate = drawn(recipe(steps), { layout, frame, spread: false }), { ask } = asking(), out = await ask(slate), then = landed(slate, out)
      if (pageOf(then).h !== pageOf(slate).h) said.push(`${layout} ${frame}, ${steps} steps, from before: the page grew though nobody had changed it`)
      said.push(...wrong(then, out).map((one) => `${layout} ${frame}, ${steps} steps, from before: ${one}`))
      tried.pictures += 1
    }
  }
  assert.deepEqual(said, [])
  assert.deepEqual(tried, { sections: 64, pictures: 32 })
})
