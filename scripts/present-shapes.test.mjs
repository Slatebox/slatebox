// Shapes, drawings and bodies in presentations: the body a person, chat or an agent gives a note; what a published talk
// carries; how a talk is planned from a topic, with stand-in answers (no agent is asked); and the eight 3D talks of the
// library. docs/3d.md. Run: node --import ./scripts/one-engine.mjs --test scripts/present-shapes.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { TALK_LOOKS, looksFor, talkPlans } from '../web/app/imports/api/common/talk-drawing.mjs'
import { FORM_LISTS, cardOf, formPlan } from '../web/app/imports/api/common/solids/page.mjs'
import { parseOutline } from '../web/app/imports/api/common/mermaid/outline.mjs'
import { HELD_TALKS, LIBRARY_TALKS, seededTalks } from '../web/app/imports/api/common/library-talks/index.mjs'
import { shadeAt, shadeShare } from '../web/app/imports/api/common/library-talks/harbor.mjs'
import { lineWidth } from '../web/app/imports/api/common/library-talks/type.mjs'
import { combs } from '../web/app/imports/api/common/library-talks/speaker.mjs'
import { liftedSteps, liftedStep } from '../web/app/imports/api/common/presentation-lift.mjs'
import { captionIds, roomBeside, slateParts } from '../web/app/imports/ui/components/presentations/liftMoves.mjs'
import { liftPlan } from '../web/app/imports/ui/components/presentations/liftPlan.mjs'
import { cameraDeck } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { placesOn, settledView, stepForScreen } from '../web/app/imports/ui/components/presentations/presentationCamera.mjs'
import { normalizeDirection } from '../web/app/imports/ui/components/presentations/presentationCompose.mjs'
import { playerSlateCopy, sanitizeBakedDeck } from '../web/app/server/methods/presentationDeck.mjs'
import { storedSlateLayout } from '../web/app/server/methods/presentationLayout.mjs'
import { pointsFunctions, pointsLooks, pointsOutline, pointsPrompts } from '../web/app/server/methods/presentationPoints.mjs'
import { LIBRARY_INFOGRAPHICS } from '../web/app/imports/api/common/library-infographics/index.mjs'
import { CATALOG_DECKS } from '../web/app/imports/api/common/library-decks/index.mjs'
import { infographicShowcaseContent } from '../web/app/server/library/infographic-showcase.mjs'
import { catalogDeckContent } from '../web/app/server/library/catalog-decks.mjs'
import { contentHash } from '../web/app/server/library/snapshot.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { buildOpenApi } from '../web/app/server/actions/openapi.mjs'
import { PLAN_FUNCTIONS, planFunctions } from '../web/app/server/methods/presentationRequest.mjs'

const { applyPlanToJSON, sanitizeArtwork, FORM_WORDS } = await import(createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('slateboxjs/operations'))
const draw = (plans, doc = { options: { name: 't' }, nodes: [] }) => plans.reduce((slate, plan) => applyPlanToJSON(slate, plan, { userMessage: plan.message, requireMatches: true }).slate, doc)
const add = (id, more = {}) => ({ kind: 'add_nodes', count: 1, ids: [id], text: id, shape: 'hexagon', x: 0, y: 0, width: 100, height: 100, ...more })

// ---------- the body of a note ----------

test('the 3D card offers the bodies and surfaces the engine makes, and no others', () => {
  if (FORM_WORDS) assert.deepEqual(Object.values(FORM_LISTS).map((list) => Object.keys(list).join(', ')), FORM_WORDS)
  for (const word of [...TALK_LOOKS.body, ...TALK_LOOKS.surface]) assert.ok(FORM_LISTS.body[word] || FORM_LISTS.surface[word], word)
})

test('a body chosen on the card is one step to undo, keeps what the other notes have, and goes back to automatic', () => {
  let slate = draw([{ message: 'draw', operations: [add('a', { style: { solid: { form: 'ball glass stands' } } }), add('b'), add('c', { style: { solid: { form: 'gem' } } })] }])
  const card = () => cardOf(slate.nodes.map(({ options }) => options), null)
  const formsNow = () => slate.nodes.map(({ options }) => options.solidForm ?? null)
  assert.deepEqual([card().form.body, card().form.surface], [undefined, undefined], 'they differ')
  const plan = formPlan(card().form, 'surface', 'metal')
  assert.equal(plan.operations.length, 3)
  slate = draw([plan], slate)
  assert.deepEqual(formsNow(), ['ball metal stands', 'metal', 'gem metal'])
  assert.equal(card().form.surface, 'metal')
  slate = draw([formPlan(card().form, 'body', 'drum')], slate)
  assert.deepEqual(formsNow(), ['drum metal stands', 'drum metal', 'drum metal'])
  slate = draw([formPlan(card().form, 'surface', null), formPlan(cardOf([slate.nodes[1].options], null).form, 'body', null)].slice(0, 1), slate)
  assert.deepEqual(formsNow(), ['drum stands', 'drum', 'drum'])
  assert.equal(formPlan(cardOf([slate.nodes[1].options], null).form, 'body', null).operations[0].changes.solid.form, null)
})

// ---------- what a published talk carries ----------

test('a published talk carries bodies and the drawings Slatebox drew, cleaned, and never a file or a photo of a person\'s own', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0H10V10Z" fill="#ff0000"/></svg>'
  const slate = draw([{ message: 'draw', operations: [add('drawn', { style: { artwork: { svg }, solid: { form: 'relief' } } }), add('own'), add('photo')] }])
  slate.nodes[1].options.svgContent = svg
  slate.nodes[2].options.image = 'https://example.com/me.png'
  const [drawn, own, photo] = JSON.parse(playerSlateCopy(slate, { solids: true })).nodes.map(({ options }) => options)
  assert.equal(drawn.solidForm, 'relief')
  assert.match(drawn.svgContent, /M0 0H10V10Z/)
  assert.deepEqual(drawn.artwork.viewBox, [0, 0, 10, 10])
  assert.equal(own.svgContent, undefined)
  assert.equal(photo.image, undefined)
  slate.nodes[0].options.svgContent = '<svg viewBox="0 0 1 1"><script>alert(1)</script></svg>'
  assert.doesNotMatch(playerSlateCopy(slate, { solids: true }), /script/)
})

const PUBLISHED_BEFORE = { 'how-mcp-works': '0f0a34f954', 'c4-model-for-architecture': '84a00b0df8', 'a-sprint-one-page': 'd2ccae7f8a', 'deck:mcp-in-10-minutes': '30e32125ad', 'deck:zero-trust-explained': '249bc84876' }
test('with 3D off a published talk is what it was: no drawing, no body, and nothing of the library is published anew', (t) => {
  const was = process.env.SLATEBOX_3D
  t.after(() => { if (was === undefined) delete process.env.SLATEBOX_3D; else process.env.SLATEBOX_3D = was })
  process.env.SLATEBOX_3D = '0'
  // What a copy had before 3D's shapes (7c642fadb), field by field, for a note that has everything.
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0H10V10Z" fill="#ff0000"/></svg>'
  const slate = draw([{ message: 'draw', operations: [add('drawn', { style: { artwork: { svg }, solid: { form: 'relief', thickness: 12 }, lineHeight: 1.2, letterSpacing: 0.1 } })] }])
  slate.nodes[0].options.sbRole = 'title'
  const [{ options }] = JSON.parse(playerSlateCopy(slate, { solids: false })).nodes
  for (const key of ['svgContent', 'artwork', 'sbRole', 'solidForm', 'letterSpacing', 'lineHeight', 'textTransform']) assert.equal(key in options, false, key)
  assert.equal(options.solidThickness, 12)
  assert.equal(playerSlateCopy(slate), playerSlateCopy(slate, { solids: false }), 'the server\'s own switch decides, and it is off here')
  delete process.env.SLATEBOX_3D
  assert.equal(playerSlateCopy(slate), playerSlateCopy(slate, { solids: true }), 'and on where nobody turned it off')
  process.env.SLATEBOX_3D = '0'
  // Fingerprints of built-in items as they were published before: a server that starts with these publishes nothing.
  for (const [slug, hash] of Object.entries(PUBLISHED_BEFORE)) {
    const content = slug.startsWith('deck:') ? catalogDeckContent(CATALOG_DECKS.find((each) => each.slug === slug.slice(5)), applyPlanToJSON) : infographicShowcaseContent(LIBRARY_INFOGRAPHICS.find((each) => each.slug === slug), applyPlanToJSON)
    assert.equal(contentHash(content).slice(0, 10), hash, slug)
  }
})

test('with 3D off no contract names the two prompts of 3D, and with it on they are there', () => {
  const said = (solids) => JSON.stringify(buildOpenApi(createAppRegistry({ solids }))).match(/"presentation\.(depth|points\.looks)"/g)?.length ?? 0
  assert.equal(said(false), 0)
  assert.ok(said(true) >= 10)
})

// ---------- planning ----------

const ANSWER = { sections: [
  { heading: 'Why it matters', points: ['Teams chase too many things', 'Few goals are easier to keep'], shape: 'star', body: 'gem', surface: 'glass', drawing: 'bulb' },
  { heading: 'Write good goals', points: ['Three objectives at most', 'Each with a number to reach'], shape: 'star', body: 'gem', drawing: 'bulb' },
  { heading: 'Review every week', points: ['Fifteen minutes on Monday', 'Say what is stuck'], shape: 'teapot', body: 'cloud' },
  { heading: 'Start in one team', points: ['Pick the team that wants to', 'Share what it learns'], shape: 'gear', body: 'drum', surface: 'metal', drawing: 'rocket' },
] }

test('the points planner is asked for shapes and drawings where 3D is on, and for exactly what it was before where it is off', () => {
  const asked = (on) => pointsFunctions(undefined, { looks: on })[0].parameters.properties.sections.items
  assert.deepEqual(Object.keys(asked(false).properties), ['heading', 'points'])
  assert.deepEqual(asked(true).properties.shape.enum, [...TALK_LOOKS.shape])
  assert.deepEqual(asked(true).required, ['heading', 'points', 'shape', 'drawing'])
  assert.ok(pointsPrompts({ topic: 'OKRs', looks: true }).system.startsWith(pointsPrompts({ topic: 'OKRs' }).system))
  assert.deepEqual(planFunctions(undefined, { solids: false }), PLAN_FUNCTIONS)
  const lift = planFunctions(undefined, { solids: true })[0].parameters.properties.segments.items.properties.lift
  assert.deepEqual(lift.properties.move.enum, ['rise', 'follow', 'layers', 'hold'])
  assert.deepEqual(lift.required, ['move', 'why'], 'a step rises for a reason')
})

test('a topic is drawn as places of different shapes, bodies and drawings, never rows of rounded boxes', () => {
  const model = parseOutline(pointsOutline(ANSWER), { title: 'Why our team should adopt OKRs' })
  const made = talkPlans(model, { looks: pointsLooks(ANSWER) }), slate = draw(made.plans), by = new Map(slate.nodes.map((node) => [node.options.id, node.options]))
  assert.equal(slate.nodes.length, made.notes)
  assert.equal(made.looks[0].shape, 'star')
  assert.equal(made.looks[3].form, 'drum metal')
  for (const key of ['shape', 'drawing']) assert.equal(new Set(made.looks.map((look) => look[key])).size, 4, `${key}: no two alike`)
  made.looks.slice(1).forEach((look, i) => assert.notEqual(look.body, made.looks[i].body, 'neighbors have different bodies'))
  assert.equal(slate.nodes.filter(({ options }) => /rounded/i.test(options.shape || '')).length, 0)
  assert.ok(new Set(slate.nodes.map(({ options }) => options.vectorPath)).size >= 16, 'many outlines')
  assert.equal(by.get('section-0').solidForm, 'gem glass')
  for (const { heading, points } of ANSWER.sections) for (const said of [heading, ...points]) assert.ok(slate.nodes.some(({ options }) => options.text === said), said)
  // with no planner at all, the words choose
  const alone = looksFor([{ text: 'What it costs' }, { text: 'Who is on the team' }, { text: 'When we launch' }])
  assert.deepEqual(alone.map(({ drawing }) => drawing), ['coin', 'people', 'clock'])
  // a deeper outline, or a very long one, stays a mind map
  assert.equal(talkPlans(parseOutline('A\n  B\n    C\nD', { title: 'T' })), null)
})

test('a plan from a stand-in answer lifts the steps where depth explains something, and only those', async () => {
  const model = parseOutline(pointsOutline(ANSWER), { title: 'Why our team should adopt OKRs' }), slate = draw(talkPlans(model, { looks: pointsLooks(ANSWER) }).plans)
  const { layout } = await import('../web/app/server/methods/presentationRequest.mjs').then((m) => m.sanitizeLayout(storedSlateLayout(slate)))
  const place = (i) => slate.nodes.map(({ options }) => options.id).filter((id) => new RegExp(`^(section|drawing|heading|point|island)-${i}\\b`).test(id))
  const direction = normalizeDirection({ style: 'calm', title: 'OKRs', steps: [
    { layout: 'group', nodeIds: place(0), caption: 'Too many goals is no goal' },
    { layout: 'group', nodeIds: place(1), caption: 'Three, each with a number', lift: { move: 'follow', why: 'The points hang from the goal' } },
    { layout: 'group', nodeIds: place(2), caption: 'Fifteen minutes keeps it alive' },
    { layout: 'group', nodeIds: place(3), caption: 'One team goes ahead', lift: { move: 'hold', why: 'One team, held up' } },
  ] }, layout, { name: 'OKRs' })
  assert.deepEqual(direction.steps.filter(liftedStep).map((step) => step.lift), [{ move: 'follow' }, { move: 'hold' }], 'the reason is not kept, the move is')
  // and when a person asks for 3D with no plan of its own, this drawing has places worth rising
  const all = slate.nodes.map(({ options }) => options.id), deck = cameraDeck(slate, [all, place(0), place(1), place(2), place(3), all].map((nodeIds) => ({ nodeIds, narrative: 'x', duration: 3000 })))
  const { lifts, why } = liftPlan({ deck, slate })
  assert.equal(why, null)
  assert.ok(lifts.size >= 2 && lifts.size <= 3)
  assert.ok(!lifts.has(0) && !lifts.has(5))
})

// ---------- the eight talks ----------

const TALKS = new Map(LIBRARY_TALKS.map((talk) => [talk.slug, talk.build(applyPlanToJSON)]))

test('eight talks, seeded nowhere while 3D is off, and on every server where it is on; a held one on previews only', () => {
  assert.equal(LIBRARY_TALKS.length, 8)
  for (const env of ['test', 'prod', undefined]) assert.deepEqual(seededTalks(env, false), [], String(env))
  assert.equal(seededTalks('test', true).length, 8)
  assert.deepEqual([...HELD_TALKS], [])
  for (const env of ['prod', 'production', 'selfhost', '', undefined]) assert.deepEqual(seededTalks(env, true).map(({ slug }) => slug), LIBRARY_TALKS.map(({ slug }) => slug).filter((slug) => !HELD_TALKS.has(slug)), String(env))
})

test('each talk opens flat, rises, comes back and ends flat, and every step says something', () => {
  for (const [slug, { deck }] of TALKS) {
    const up = liftedSteps(deck.steps), last = deck.steps.length - 1
    assert.ok(deck.steps.length >= 6 && deck.steps.length <= 8, slug)
    assert.ok(!up.includes(0) && !up.includes(last), `${slug} starts and ends flat`)
    assert.ok(up.length >= 3 && deck.steps.length - up.length >= 3, `${slug}: ${up.length} of ${deck.steps.length} in 3D`)
    assert.equal(deck.steps.every((step) => step.narrative && step.own.length), true, slug)
    assert.equal(new Set(deck.steps.map((step) => step.narrative)).size, deck.steps.length, slug)
  }
})

test('nothing lives only in the player: a talk\'s words, shapes and drawings are notes, few of them rounded boxes', () => {
  for (const [slug, { slate, deck }] of TALKS) {
    const { nodes } = slateParts(slate), outlines = new Set([...nodes.values()].filter(({ text }) => !text).map((o) => o.vectorPath + (o.svgContent || '')))
    assert.ok(outlines.size >= 20, `${slug} has ${outlines.size} different outlines`)
    assert.ok([...nodes.values()].filter((o) => /rounded/i.test(o.shape || '')).length <= 2, slug)
    for (const o of nodes.values()) {
      assert.equal(o.image, undefined, `${slug}: every picture is drawn here`)
      if (o.svgContent) assert.ok(sanitizeArtwork(o.svgContent).ok, `${slug} ${o.id}`)
    }
    deck.steps.forEach((step) => {
      for (const id of [...step.own, ...step.hide, ...step.nodeIds, ...(step.lit === 'all' ? [] : step.lit)]) assert.ok(nodes.has(id), `${slug} ${step.id}: ${id}`)
      const words = captionIds(step, nodes)
      assert.deepEqual(words, [...nodes.keys()].filter((id) => step.own.includes(id)), `${slug} ${step.id}: its words stay readable over 3D`)
    })
  }
})

test('on a wide screen, a tablet and a phone, a step\'s words are whole on the screen and clear of the controls', () => {
  for (const [slug, { slate, deck }] of TALKS) {
    const { nodes } = slateParts(slate)
    for (const [aspect, phone, least] of [[1440 / 810, false, 20], [820 / 1180, true, 20], [390 / 844, true, 12]]) for (const step of deck.steps) {
      const shown = phone && step.phone ? { ...step, box: step.phone.box, camera: { ...step.camera, fill: step.phone.fill } } : step, view = settledView(shown, { aspect })
      const width = aspect > 1 ? 1440 : aspect < 0.5 ? 390 : 820
      for (const id of step.own) {
        const at = phone && step.phone?.place?.[id], o = at ? { ...nodes.get(id), xPos: at.x, yPos: at.y } : nodes.get(id), long = Math.max(...o.text.split('\n').map((line) => lineWidth(line, o.fontFamily, o.fontWeight, o.fontSize))), tag = `${slug} ${step.id} ${id} at ${width}`
        assert.ok(o.xPos >= view.x - 1 && o.xPos + long <= view.x + view.width + 1, `${tag}: cut at a side`)
        assert.ok(o.yPos >= view.y - 1 && o.yPos + o.height <= view.y + view.height * 0.97, `${tag}: cut above or below`)
        if (id.endsWith('-words')) assert.ok((o.fontSize * width) / view.width >= least, `${tag}: ${Math.round((o.fontSize * width) / view.width)} px`)
      }
    }
  }
})

test('on the slate, the words of the steps stand apart from each other and off the drawing', () => {
  const least = 12 // the room around a line's letters may touch
  for (const [slug, { slate, deck }] of TALKS) {
    const { nodes } = slateParts(slate), spoken = new Set(deck.steps.flatMap(({ own }) => own)), box = (o) => ({ left: o.xPos, top: o.yPos, right: o.xPos + o.width, bottom: o.yPos + o.height })
    const meet = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > least && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > least
    const words = [...spoken].map((id) => [id, box(nodes.get(id))]), drawn = [...nodes].filter(([id]) => !spoken.has(id)).map(([id, o]) => [id, box(o)])
    for (const [k, [id, a]] of words.entries()) for (const [other, b] of [...words.slice(0, k), ...drawn]) assert.ok(!meet(a, b), `${slug}: ${id} is on ${other}`)
  }
})

test('in 3D, on a wide screen, the notes a step holds have room beside its words', () => {
  for (const [slug, { slate, deck }] of TALKS) for (const step of deck.steps.filter(liftedStep)) {
    const { nodes } = slateParts(slate), view = settledView(step, { aspect: 16 / 9 }), k = 1440 / view.width, side = 72, at = step.own.map((id) => nodes.get(id)).map((o) => ({ left: (o.xPos - view.x) * k, top: (o.yPos - view.y) * k, right: (o.xPos + o.width - view.x) * k, bottom: (o.yPos + o.height - view.y) * k }))
    const room = roomBeside(at, { w: 1440, h: 810 }, { top: 64, bottom: 70, left: side, right: side }, step.nodeIds.map((id) => nodes.get(id)).map((o) => ({ x: o.xPos, y: o.yPos, width: o.width, height: o.height })))
    assert.ok(!at.some((b) => b.left < 1440 - room.right && b.right > room.left && b.top < 810 - room.bottom && b.bottom > room.top), `${slug} ${step.id}`)
  }
})

test('a talk is kept whole when it is saved and published', () => {
  for (const [slug, { slate, deck }] of TALKS) {
    const kept = sanitizeBakedDeck(JSON.parse(JSON.stringify(deck)))
    assert.deepEqual(kept.steps.map(({ lift, own, hide, box }) => [lift, own, hide, box]), deck.steps.map(({ lift, own, hide, box }) => [lift, own, hide, box]), slug)
    const published = JSON.parse(playerSlateCopy(slate, { solids: true }))
    assert.equal(published.nodes.filter(({ options }) => options.svgContent).length, slate.nodes.filter(({ options }) => options.svgContent).length, slug)
    slate.nodes.forEach(({ options }, i) => assert.equal(published.nodes[i].options.solidForm, options.solidForm, options.id))
  }
})

test('the numbers a talk says are the numbers it draws', () => {
  const words = (slug, step) => TALKS.get(slug).slate.nodes.find(({ options }) => options.id === `${step}-words`).options.text.replace(/\n/g, ' ')
  // noon in June at 45 degrees south: the sun stands 21.6 degrees high, and shade falls south
  const [x, y] = shadeAt(0)
  assert.ok(Math.abs(x) < 1e-9 && Math.abs(y - 1 / Math.tan((21.6 * Math.PI) / 180)) < 0.01)
  assert.equal(words('eight-blocks-by-the-water', 'noon'), `The tower shades ${Math.round(shadeShare(17) * 100)}% of the park`)
  assert.equal(words('eight-blocks-by-the-water', 'six'), `Six floors: ${Math.round(shadeShare(6) * 100)}%`)
  assert.match(words('murmur-one', 'holes'), new RegExp(`^${combs(0, 0).split('M').length - 1} holes`))
  const heights = (slug, match) => TALKS.get(slug).slate.nodes.filter(({ options }) => match.test(options.id)).map(({ options }) => options.solidThickness)
  assert.equal(Math.round(Math.max(...heights('what-we-grow-in-2027', /^stem-/)) / 1.05), 312)
  assert.equal(Math.round((Math.max(...heights('lantern-field-saturday', /^out-/)) / 42) * 10) / 10, 5.9)
  assert.ok(Math.max(...heights('lantern-field-saturday', /^early-/)) / 42 < 4, 'under the limit')
  const coins = TALKS.get('three-plans-one-station').slate.nodes.filter(({ options }) => /^lost-stairs-/.test(options.id)).length
  assert.match(words('three-plans-one-station', 'apart'), new RegExp(`^${coins * 3} `))
})

test('on a phone a flat step cuts no name in its drawing: each is whole on the screen, or not on it', () => {
  for (const [slug, { slate, deck }] of TALKS) for (const step of deck.steps) {
    if (step.lift) continue
    const { x, width } = step.phone.box, right = x + width
    for (const o of slateParts(slate).nodes.values()) {
      if (!o.text || step.hide.includes(o.id) || step.own.includes(o.id)) continue
      const long = Math.max(...o.text.split('\n').map((line) => lineWidth(line, o.fontFamily, o.fontWeight, o.fontSize))), from = o.textXAlign === 'left' ? o.xPos : o.xPos + (o.width - long) / 2
      assert.ok(from + long <= x || from >= right || (from >= x && from + long <= right), `${slug} ${step.id}: "${o.text}" is cut`)
    }
  }
})

test('in a copy that was opened in the editor every name still lies on the floor it names', async () => {
  // the canvas makes a note as tall as its words need: measured, a line is 1.6 times its size and 7 more
  const { solidEngine } = await import(createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('slateboxjs/solid')), engine = solidEngine()
  const floorsOf = async (slate) => Object.fromEntries((await engine.build({ slate })).layers.flatMap(({ id: floor, noteIds }) => noteIds.map((id) => [id, floor])))
  for (const [slug, { slate, deck }] of TALKS) {
    if (!deck.steps.some((step) => step.lift?.move === 'layers')) continue
    const opened = structuredClone(slate)
    for (const { options: o } of opened.nodes) if (o.text) o.height = Math.max(o.height, Math.ceil(o.text.split('\n').length * o.fontSize * 1.6 + 7))
    assert.deepEqual(await floorsOf(opened), await floorsOf(slate), slug)
  }
})

test('on a phone the words of a flat step stand over the drawing, whole on the screen, and nowhere else are they moved', () => {
  const phone = { w: 390, h: 844 }
  for (const [slug, { slate, deck }] of TALKS) {
    assert.equal(placesOn(deck, { w: 1440, h: 810 }).size, 0)
    const places = placesOn(deck, phone), { nodes } = slateParts(slate), safe = sanitizeBakedDeck(deck)
    for (const [i, step] of deck.steps.entries()) {
      const tag = `${slug} ${step.id}`
      assert.deepEqual(safe.steps[i].phone, step.phone, `${tag}: kept when saved`)
      for (const id of step.own) assert.deepEqual(places.get(id), step.phone.place[id], tag)
      const { box } = stepForScreen(step, phone)
      assert.deepEqual(box, step.phone.box, `${tag}: framed as it was laid out`)
      // in 3D they stay where they are, and the camera finds the drawing under them
      if (step.lift) { for (const id of step.own) assert.ok(Math.abs(places.get(id).x - nodes.get(id).xPos) < 0.2 && Math.abs(places.get(id).y - nodes.get(id).yPos) < 0.2, tag); continue }
      const seen = step.nodeIds.filter((id) => { const o = nodes.get(id); return !step.own.includes(id) && o.xPos + o.width > box.x && o.xPos < box.x + box.width && o.yPos + o.height > box.y && o.yPos < box.y + box.height })
      assert.ok(seen.length, `${tag}: something of the drawing is on the screen`)
    }
  }
})
