// An infographic laid out again from its facts keeps the picture that was made for it: in its place on the new page, in front, never
// under it and never taken out, and nobody pays for it a second time (the lead, 2026-12-30). Through the real actions, the engine's own
// applier and the real suggestions: infographics.relayout (the person's button and "re-lay out from facts") and infographics.update
// (words in Ask Slatebox, and an agent of theirs), kept, discarded and undone.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { createSuggestionStore } from '../web/app/server/agents/suggestions.mjs'
import { compile, relayout } from '../web/app/imports/api/common/infographics/compile.mjs'
import { boxOfNote, checkRecord, recordView } from '../web/app/imports/api/common/infographics/model.mjs'
import { readWritableNote } from '../web/app/imports/api/common/note-write.mjs'
import { infographicsConfig } from '../web/app/server/infographics/config.mjs'
import { makeExecWorld, memoryCollection } from './exec-test-world.mjs'
import { memoryMongo } from './memory-mongo.mjs'
import { FIXTURES } from './infographic-compile-fixtures.mjs'
import { nativeSlate } from './infographic-native-fixtures.mjs'

const person = { kind: 'person', userId: 'owner', tokenId: null, tokenName: null, scopes: ['slates:read', 'slates:write', 'slates:delete'] }

/** A slate with an infographic and the picture made for it, and the real actions on it. */
async function world(t, content, look = {}, { picture = true } = {}) {
  const w = makeExecWorld()
  t.after(() => w.close())
  let n = 0
  const made = [], metered = []
  w.deps.suggestions = createSuggestionStore({
    collection: memoryCollection(), controls: memoryCollection(), identify: w.presence.identify, findName: async () => 'Ada', newId: () => `s${++n}`,
    applyPlan: async () => { throw new Error('keep and undo pass their own save') },
  })
  const runs = memoryMongo()
  w.deps.operationRuns = {
    findOneAsync: async (selector, { sort = {} } = {}) => (await runs.find(selector).toArray()).sort((a, b) => Object.entries(sort).reduce((order, [key, way]) => order || Math.sign((a[key] ?? -Infinity) - (b[key] ?? -Infinity)) * way || 0, 0))[0] ?? null,
    insertAsync: (row) => runs.insertOne({ _id: `run-${runs.docs().length}`, ...row }),
    updateAsync: (selector, update) => runs.updateOne(selector, update),
    all: () => runs.docs(),
  }
  w.deps.agentOptions = { editDirectly: () => false }
  w.deps.appOrigin = () => 'https://app.example'
  w.deps.resolveSlateForUser = async (shareId, userId) => { const slate = w.slate(shareId); return slate ? { slate, canRead: true, canEdit: slate.userId === userId } : null }
  w.deps.infographics = {
    config: () => infographicsConfig({}), compile, relayout, newId: () => `picture-${++n}`,
    makePicture: async (_who, asked) => { made.push(asked); return { url: '/files/u_pic.png', key: 'u_pic.png', width: 1024, height: 512, model: 'm' } },
    metered: async (_who, which, fn) => { metered.push(which); return { value: await fn(), cost: null } },
    themeById: () => null, checkContent: () => ({ ok: true, errors: [] }), plans: null,
  }
  const registry = createAppRegistry({ deps: w.deps, infographics: true })
  const slate = w.slate('demo')
  const { slate: page } = nativeSlate(content, look)
  Object.assign(slate, { nodes: page.nodes, options: { ...slate.options, infographic: page.options.infographic } })
  const run = (who, action, input = {}) => registry.run(who, action, { shareId: 'demo', ...input })
  if (picture) { await run(person, 'infographics.hero'); assert.equal(made.length, 1) }
  const all = () => w.slate('demo').nodes.map(({ options: o }, order) => ({ id: o.id, order, section: o.sbPart?.section, slot: o.sbPart?.slot, text: o.text, url: o.photo?.url ?? null, ...boxOfNote(o) }))
  return {
    w, run, made, metered, all, approve: content.facts.map(({ id }) => id), slate: () => w.slate('demo'), record: () => recordView(w.slate('demo')),
    picture: () => all().find(({ url }) => url === '/files/u_pic.png'), again: () => run(person, 'infographics.hero'), page: () => all().find(({ slot }) => slot === 'backdrop'),
    decide: (decision, actionId) => run(person, 'suggestions.decide', { decision, actionId }),
    edit: (operations) => { const now = w.slate('demo'); now.nodes = applyPlanToJSON(now, { message: 'By hand', operations }, { requireMatches: true }).slate.nodes; now.revision = (now.revision ?? 0) + 1 },
    keeps: { ...person, personKeeps: true }, agent: () => w.principalFor(['slates:read', 'slates:write']),
  }
}
const withNone = (content) => ({ ...content, sections: [...content.sections.filter(({ kind }) => kind !== 'hero'), { id: 'none', kind: 'hero', data: { concept: 'nothing', mode: 'none' } }] })
const heading = (one) => one.all().find(({ section, slot }) => section === 'title' && slot === 'title') ?? one.all().find(({ section }) => section === 'title')
// (a change of words each time)
let titles = 0
const titled = () => `Another title ${titles += 1}`
const ROADS = {
  'the person\'s button': async (one) => one.run(person, 'infographics.relayout'),
  'the person, in words': async (one) => one.run(person, 'infographics.update', { title: titled(), approve: one.approve }),
  'the person, kept in Ask Slatebox': async (one) => one.run(one.keeps, 'infographics.update', { title: titled(), approve: one.approve }),
  'an agent of theirs': async (one) => one.run(await one.agent(), 'infographics.update', { title: titled(), approve: one.approve }),
  'an agent of theirs, from the facts': async (one) => one.run(await one.agent(), 'infographics.relayout'),
}
/** A picture as releases before 2.93 put it: nothing said where, and its label always stood in its top right corner. */
function asBefore(one) {
  const { hero } = one.slate().options.infographic.provenance, picture = one.picture(), label = one.slate().nodes.find(({ options: o }) => o.sbPart?.slot === 'accent-label').options
  delete hero.box
  delete hero.grew
  Object.assign(label, { xPos: picture.x + picture.width - 162, yPos: picture.y + 12 })
}
const meet = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
/** Runs it and keeps what it suggests. → the suggestion's action, when it was one */
async function kept(one, road, then = () => {}) {
  const { body } = await ROADS[road](one)
  const actionId = body.suggestions?.[0]?.actionId ?? null
  if (actionId) { const { body: out } = await one.decide('keep', actionId); assert.deepEqual(out.refused, []) }
  then()
  return actionId
}
function shown(one, content, label) {
  const picture = one.picture(), page = one.page()
  assert.ok(picture, `${label}: the picture is there`)
  assert.ok(picture.order > page.order, `${label}: in front of the page`)
  assert.ok(picture.y >= page.y - 1 && picture.y + picture.height <= page.y + page.height + 1 && picture.x >= page.x - 1 && picture.x + picture.width <= page.x + page.width + 1, `${label}: on the page`)
  const callouts = new Set(content.sections.filter(({ kind }) => kind === 'callout').map(({ id }) => id))
  const over = one.all().filter((note) => note.section && !['page', picture.section].includes(note.section) && meet(note, picture))
  assert.deepEqual(over.filter(({ section }) => !callouts.has(section)).map(({ id }) => id), [], `${label}: it covers no words`)
  assert.ok(over.every(({ order }) => order > picture.order), `${label}: callouts stay before it`)
  assert.equal(one.all().filter(({ slot }) => slot === 'backdrop').length, 1)
}

for (const road of Object.keys(ROADS)) {
  test(`${road}: the picture stays, in its place and in front, for nothing`, async (t) => {
    for (const [name, given] of Object.entries(FIXTURES)) for (const picture of [true, false]) {
      // (with a place for a picture, and with none: then the page grows by a strip above its heading)
      const content = picture ? given : withNone(given), one = await world(t, content), metered = one.metered.length, label = `${name}${picture ? '' : ', no place of its own'}`
      const first = one.page(), words = heading(one)
      await kept(one, road)
      shown(one, content, label)
      assert.deepEqual([one.made.length, one.metered.slice(metered).filter((which) => which !== 'plan')], [1, []], `${label}: no second picture, and nothing charged for one`)
      // again and again: the page neither grows further nor creeps up the slate
      const again = one.page()
      await kept(one, road)
      shown(one, content, label)
      assert.deepEqual([one.page(), heading(one)?.y], [{ ...again, order: one.page().order }, words?.y], label)
      // (a page whose new words leave no place for it grows by its strip, once)
      if (!picture) assert.ok([first.height, first.height + 470].includes(again.height), `${label}: ${again.height}`)
      assert.deepEqual(one.record().frame.box, { x: again.x, y: again.y, w: again.width, h: again.height }, `${label}: the record knows the page`)
      assert.deepEqual(checkRecord(one.slate().options.infographic).errors, [], label)
    }
  })
}

/** Two readings of a slate's notes that must be the same picture: every stored field that a value was written back to. */
const asDrawn = (nodes) => nodes.map(({ options: { sbPart, ...o } }) => ({ ...readWritableNote({ options: o }), sbPart }))
test('Discard changes nothing, and Undo of what was kept brings back exactly the page before', async (t) => {
  for (const content of [FIXTURES.REMOTE_WORK, withNone(FIXTURES.BILL)]) for (const road of Object.keys(ROADS)) for (const hidden of [false, true]) {
    const one = await world(t, content), label = `${road}${hidden ? ', its picture under its page' : ''}`
    if (hidden) { const { nodes } = one.slate(); nodes.unshift(...nodes.splice(one.picture().order, 1)) }
    const before = structuredClone(one.slate().nodes), record = structuredClone(one.slate().options.infographic)
    // (saved at once for them by Slatebox's own agent, whose Undo reads the receipt of that save)
    one.keeps = { ...await one.agent(), builtin: 'slatebox', personKeeps: true }
    const { body } = await ROADS[road](one), waiting = body.suggestions?.[0]?.actionId
    if (waiting) {
      await one.decide('discard', waiting)
      assert.deepEqual([one.slate().nodes, one.slate().options.infographic], [before, record], label)
      await one.decide('undo', await kept(one, road, () => shown(one, content, label)))
    } else {
      shown(one, content, label)
      await one.run(one.keeps, 'slates.undo')
    }
    // (the receipt of a save says nothing of what lay under what: a picture that was hidden stays in front there)
    const byId = (nodes) => (waiting || !hidden ? nodes : [...nodes].sort((a, b) => (a.options.id < b.options.id ? -1 : 1)))
    assert.deepEqual(asDrawn(byId(one.slate().nodes)), asDrawn(byId(before)), label)
    assert.deepEqual(one.slate().options.infographic, record, label)
  }
})

test('a picture a person moved or made smaller stays where they put it, only in front; one they took out stays out', async (t) => {
  for (const content of [FIXTURES.REMOTE_WORK, withNone(FIXTURES.BILL)]) for (const road of Object.keys(ROADS)) {
    for (const changes of [{ x: 4000, y: 300 }, { width: 300, height: 200 }]) {
      const one = await world(t, content)
      one.edit([{ kind: 'update_nodes', target: { ids: [one.picture().id] }, changes }])
      const put = one.picture()
      for (let i = 0; i < 2; i += 1) {
        await kept(one, road)
        const now = one.picture()
        assert.deepEqual([now.x, now.y, now.width, now.height], [put.x, put.y, put.width, put.height], road)
        assert.ok(one.all().every((note) => note.order <= now.order || ['accent-label', 'credit'].includes(note.slot)), `${road}: before everything`)
      }
    }
    const one = await world(t, content), { height } = one.page(), words = heading(one)?.y
    one.edit([{ kind: 'delete_nodes', target: { ids: [one.picture().id] } }])
    await kept(one, road)
    assert.equal(one.picture(), undefined, road)
    assert.equal(one.all().filter(({ slot, section }) => slot === 'accent-label' || (slot === 'credit' && section !== 'footer')).length, 0, `${road}: its label goes too`)
    assert.ok(one.page().height <= height, `${road}: no room is kept for it`)
    assert.equal(heading(one)?.y, words, road)
    assert.equal(one.made.length, 1)
  }
})

test('another format, a shorter page, and a layout without the picture\'s place: it is where the new page has room for it', async (t) => {
  for (const [name, given] of Object.entries(FIXTURES)) for (const change of [{ frame: 'wide' }, { frame: 'story' }, { layout: 'bands' }, { none: true }]) {
    const one = await world(t, given), { none, ...look } = change, after = none ? withNone(given) : given
    const { body } = await one.run(person, 'infographics.update', { ...(none ? { content: after } : look), approve: one.approve })
    await one.decide('keep', body.suggestions[0].actionId)
    shown(one, after, `${name} ${JSON.stringify(change)}`)
    assert.equal(one.made.length, 1)
  }
})

test('one that an earlier change left under its page, or beside its place, comes forward with the next; its record said nothing of its place', async (t) => {
  for (const content of [FIXTURES.REMOTE_WORK, withNone(FIXTURES.BILL)]) for (const road of Object.keys(ROADS)) {
    const one = await world(t, content), { nodes } = one.slate()
    asBefore(one)
    nodes.unshift(...nodes.splice(one.picture().order, 1))
    assert.ok(one.picture().order < one.page().order)
    await kept(one, road)
    shown(one, content, road)
  }
})

test('some sections alone drawn again: the page, its picture and what the record says of them stay', async (t) => {
  for (const given of Object.values(FIXTURES)) for (const picture of [true, false]) {
    const content = picture ? given : withNone(given), one = await world(t, content), before = one.all(), { hero, frame } = one.record()
    for (const id of content.sections.filter(({ kind }) => !['callout', 'footer'].includes(kind)).map((section) => section.id)) {
      const { body } = await one.run(person, 'infographics.relayout', { sectionIds: [id] })
      if (body.suggestions?.[0]?.items?.length) await one.decide('keep', body.suggestions[0].actionId)
      const now = one.all(), place = (list) => list.map(({ id: note, x, y, width, height }) => [note, x, y, width, height].join(' ')).sort()
      assert.deepEqual(place(now), place(before), id)
      assert.deepEqual([one.record().hero, one.record().frame.box], [hero, frame.box], id)
    }
  }
})

test('a new picture takes the place the last one was given, wherever a person has put that since', async (t) => {
  const at = ({ x, y, width, height }) => ({ x, y, width, height })
  for (const [name, given] of Object.entries(FIXTURES)) for (const place of [true, false]) for (const older of [false, true]) {
    const content = place ? given : withNone(given)
    for (const change of [null, { x: 1300, y: 100 }, 'a little', { width: 300, height: 200 }, 'deleted']) {
      if (older && change === 'deleted') continue // (nothing says then where it was)
      const one = await world(t, content), was = one.picture(), page = one.page(), label = `${name}, ${place ? 'a place' : 'no place'}, ${JSON.stringify(change)}${older ? ', from before its place was kept' : ''}`
      if (older) asBefore(one)
      if (change === 'deleted') one.edit([{ kind: 'delete_nodes', target: { ids: [was.id] } }])
      else if (change) one.edit([{ kind: 'update_nodes', target: { ids: [was.id] }, changes: change === 'a little' ? { x: was.x + 60, y: was.y + 200 } : change }])
      for (let i = 0; i < 2; i += 1) {
        await one.again()
        const now = one.picture()
        shown(one, content, label)
        if (!older || !change) assert.deepEqual([at(now), at(one.page())], [at(was), at(page)], label)
        assert.ok(now.width <= page.width && now.height <= was.height * 1.5 && now.height >= was.height / 2, `${label}: of its size`)
        assert.deepEqual(one.all().filter(({ slot, section }) => ['image', 'accent-label', 'credit'].includes(slot) && section === now.section).map(({ slot }) => slot).sort(), ['accent-label', 'credit', 'image'], `${label}: one of each`)
      }
    }
  }
})

test('the page moved with all that is on it: a new picture goes where its place is now, and so once more', async (t) => {
  const one = await world(t, withNone(FIXTURES.BILL)), was = one.picture()
  for (const { id, x, y } of one.all()) one.edit([{ kind: 'update_nodes', target: { ids: [id] }, changes: { x: x + 500, y: y + 300 } }])
  for (let i = 0; i < 2; i += 1) {
    await one.again()
    assert.deepEqual([one.picture().x, one.picture().y, one.picture().width], [was.x + 500, was.y + 300, was.width])
  }
})

/** The page as it was: every field exactly, an outline to within a unit (the engine fits one to its note each time it is written). */
function sameDrawing(nodes, before, label) {
  const parts = (list) => { const outlines = []; return { rest: asDrawn(list).map((note) => { if (!note.shape?.d) return note; outlines.push([note.id, note.shape.d]); return { ...note, shape: { ...note.shape, d: note.shape.d.replace(/-?[\d.]+/g, '#') } } }), outlines } }
  const is = parts(nodes), was = parts(before), numbers = (d) => d.match(/-?[\d.]+/g).map(Number)
  assert.deepEqual(is.rest, was.rest, label)
  is.outlines.forEach(([id, d], i) => { const then = numbers(was.outlines[i][1]); numbers(d).forEach((n, k) => assert.ok(Math.abs(n - then[k]) <= 1, `${label}: the outline of ${id}, ${n} for ${then[k]}`)) })
}
test('a picture made while a change waits goes along when that is kept, and stays with every later one', async (t) => {
  for (const [name, given] of Object.entries(FIXTURES)) for (const place of [true, false]) for (const first of [false, true]) for (const road of Object.keys(ROADS).filter((one) => !one.includes('kept in Ask'))) {
    const content = place ? given : withNone(given), one = await world(t, content, {}, { picture: first }), label = `${name}, ${place ? 'a place' : 'no place'}, ${first ? 'instead of another' : 'the first'}, ${road}`
    const { body } = await ROADS[road](one), waiting = body.suggestions?.[0]?.actionId
    if (!waiting) continue // (nothing to lay out anew)
    await one.again()
    const paid = one.made.length, picture = one.picture().id, before = structuredClone(one.slate().nodes), record = structuredClone(one.slate().options.infographic)
    await one.decide('keep', waiting)
    shown(one, content, label)
    assert.deepEqual([one.picture().id, one.record().hero.noteId, one.record().hero.mode], [picture, picture, 'raster'], label)
    assert.deepEqual(checkRecord(one.slate().options.infographic).errors, [], label)
    await one.decide('undo', waiting)
    sameDrawing(one.slate().nodes, before, `${label}: Undo`)
    assert.deepEqual(one.slate().options.infographic, record, `${label}: Undo`)
    for (let i = 0; i < 2; i += 1) { await kept(one, road); shown(one, content, `${label}, then again`); assert.equal(one.picture().id, picture) }
    assert.equal(one.made.length, paid, label)
  }
})

test('a picture whose record was lost by an earlier Keep is known by its part, and stays', async (t) => {
  for (const content of [FIXTURES.REMOTE_WORK, withNone(FIXTURES.BILL)]) for (const road of Object.keys(ROADS)) {
    const one = await world(t, content), picture = one.picture().id
    asBefore(one)
    one.slate().options.infographic.provenance.hero = { noteId: 'ig-1-hero--panel-0', mode: 'vector' }
    await kept(one, road)
    shown(one, content, road)
    assert.deepEqual([one.picture().id, one.record().hero.noteId, one.record().hero.mode], [picture, picture, 'raster'], road)
    assert.deepEqual(checkRecord(one.slate().options.infographic).errors, [], road)
  }
})

test('a page changed by hand grows by a strip for its picture; some sections drawn again leave it so, and the whole page gives the picture a place of its own', async (t) => {
  for (const given of Object.values(FIXTURES)) for (const road of ['the person\'s button', 'an agent of theirs, from the facts']) {
    const content = withNone(given), one = await world(t, content, {}, { picture: false }), own = one.page()
    one.edit([{ kind: 'update_nodes', target: { ids: [heading(one).id] }, changes: { x: heading(one).x + 6 } }])
    await one.again()
    const grown = one.page(), before = one.all(), { hero } = one.record(), place = (list) => list.map(({ id, x, y, width, height }) => [id, x, y, width, height].join(' ')).sort()
    assert.deepEqual([grown.height > own.height, hero.grew], [true, grown.height - own.height], content.title)
    shown(one, content, content.title)
    const { id } = content.sections.find(({ kind }) => !['callout', 'footer', 'title', 'hero'].includes(kind)), { body } = await one.run(person, 'infographics.relayout', { sectionIds: [id] })
    if (body.suggestions?.[0]?.items?.length) await one.decide('keep', body.suggestions[0].actionId)
    assert.deepEqual(place(one.all()), place(before), id)
    // the same picture, in the page's own size
    for (let i = 0; i < 2; i += 1) {
      await kept(one, road)
      shown(one, content, content.title)
      assert.deepEqual([one.page().y, one.page().height, one.record().hero.grew], [own.y, own.height, undefined], `${content.title}, ${road}`)
      assert.equal(one.all().filter(({ slot }) => slot === 'panel').length, 0, 'no empty panel is left')
    }
    assert.equal(one.made.length, 1)
  }
})

test('laid out again, the credit keeps the address it is linked to', async (t) => {
  for (const road of Object.keys(ROADS)) {
    const one = await world(t, FIXTURES.BILL), link = () => one.slate().nodes.map((node) => node.options).find((o) => o.sbPart?.section === 'footer' && o.sbPart.slot === 'credit')?.link?.data
    assert.match(link(), /^https/)
    await kept(one, road)
    assert.match(link() ?? '', /^https/, road)
  }
})
