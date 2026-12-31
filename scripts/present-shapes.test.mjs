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
import { LIFT_MS, LIFT_REST_MS } from '../web/app/imports/ui/components/presentations/livePresenter.mjs'
import { captionIds, roomBeside, slateParts } from '../web/app/imports/ui/components/presentations/liftMoves.mjs'
import { liftPlan } from '../web/app/imports/ui/components/presentations/liftPlan.mjs'
import { cameraDeck } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { flatOnPhone, placesOn, settledView, stepForScreen } from '../web/app/imports/ui/components/presentations/presentationCamera.mjs'
import { noteWords, slateNoteBoxes } from '../web/app/imports/ui/components/presentations/presentationDim.mjs'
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

const PUBLISHED_BEFORE = { 'how-mcp-works': 'dd054a00df', 'c4-model-for-architecture': 'e88603578e', 'a-sprint-one-page': 'd1463464c0', 'deck:mcp-in-10-minutes': '30e32125ad', 'deck:zero-trust-explained': '249bc84876' }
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
  // (the infographics' again on 2026-12-28: their headings moved off the edge, on purpose; a server keeps showing the pinned version)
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
// two kinds, each with its own rule for how it is told; every other test here holds for both
const FILMS = LIBRARY_TALKS.filter(({ told }) => told === 'film').map(({ slug }) => slug), EIGHT = LIBRARY_TALKS.map(({ slug }) => slug).filter((slug) => !FILMS.includes(slug))

test('eight talks and the films, seeded nowhere while 3D is off, and on every server where it is on; a held one on previews only', () => {
  assert.deepEqual([...EIGHT].sort(), Object.keys(STEPS).sort(), 'one of the eight, or a film: there is no third kind')
  assert.deepEqual([...FILMS].sort(), Object.keys(FILM_STEPS).sort())
  for (const env of ['test', 'prod', undefined]) assert.deepEqual(seededTalks(env, false), [], String(env))
  assert.equal(seededTalks('test', true).length, LIBRARY_TALKS.length)
  assert.deepEqual([...HELD_TALKS].sort(), [...FILMS].sort(), 'the films wait for their videos')
  for (const env of ['prod', 'production', 'selfhost', '', undefined]) assert.deepEqual(seededTalks(env, true).map(({ slug }) => slug), LIBRARY_TALKS.map(({ slug }) => slug).filter((slug) => !HELD_TALKS.has(slug)), String(env))
})

// how many steps each one is told in (their direction of 2026-12-27)
const STEPS = {
  'how-deep-is-the-ocean': 11,
  'eight-blocks-by-the-water': 11,
  'lantern-field-saturday': 10,
  'the-short-road-is-the-slow-one': 10,
  'murmur-one': 10,
  'forty-seven-minutes': 10,
  'three-plans-one-station': 10,
  'what-we-grow-in-2027': 9,
}
const FILM_STEPS = {
  'can-i-merge-this': 9,
  'one-door-sticks': 9,
  'same-invoice-twice': 8,
  'three-agents-one-slate': 10,
  'where-does-our-data-go': 8,
}

test('a step in 3D is written shorter by the time the player gives its rise, and what is compared is seen from one place', () => {
  const step = (slug, id) => TALKS.get(slug).deck.steps.find((one) => one.id === id)
  // (how long a step has to be, to be read: library-readable.test.mjs. Here: of the time it has on the screen, the rise is the player's)
  assert.equal(step('eight-blocks-by-the-water', 'h10').duration + LIFT_REST_MS + LIFT_MS, 4600)
  assert.equal(step('eight-blocks-by-the-water', 'title').duration, 5200)
  // the same notes held, the same angle, the words in the same room: the camera stands, and only the thing compared changes
  const from = (slug, id) => { const { nodeIds, lift, box } = step(slug, id), at = TALKS.get(slug).slate.nodes.find(({ options }) => options.id === `${id}-words`).options; return { nodeIds, lift, size: [box.width, box.height], words: [Math.round(at.xPos - box.x), Math.round(at.yPos - box.y), at.fontSize] } }
  assert.deepEqual(from('eight-blocks-by-the-water', 'h12'), from('eight-blocks-by-the-water', 'h10'))
  assert.deepEqual(from('eight-blocks-by-the-water', 'h2'), from('eight-blocks-by-the-water', 'h10'))
  assert.deepEqual(from('lantern-field-saturday', 'calm'), from('lantern-field-saturday', 'red'))
  // the truck on its way is in one place at a time
  const { slate, deck } = TALKS.get('the-short-road-is-the-slow-one'), trucks = slate.nodes.map(({ options }) => options.id).filter((id) => /^truck(-|$)/.test(id))
  for (const { id, hide } of deck.steps.filter((one) => one.lift)) assert.equal(trucks.filter((truck) => !hide.includes(truck)).length, 1, id)
})

test('each of the eight opens flat, rises, comes back and ends flat, and every step says something', () => {
  for (const slug of EIGHT) {
    const { deck } = TALKS.get(slug), up = liftedSteps(deck.steps), last = deck.steps.length - 1
    assert.equal(deck.steps.length, STEPS[slug], slug)
    assert.ok(!up.includes(0) && !up.includes(last), `${slug} starts and ends flat`)
    assert.ok(up.length >= 3 && deck.steps.length - up.length >= 3, `${slug}: ${up.length} of ${deck.steps.length} in 3D`)
    assert.equal(deck.steps.every((step) => step.narrative && step.own.length), true, slug)
    assert.equal(new Set(deck.steps.map((step) => step.narrative)).size, deck.steps.length, slug)
  }
})

// (its slate flat, for whoever opens a copy: words apart, letters that fit, nothing covered. Those tests are below, for every talk.)
test('a film is in 3D from its first second to its last, every step says something new, and it ends with the address and the sentence to try', () => {
  for (const slug of FILMS) {
    const { slate, deck } = TALKS.get(slug), { nodes } = slateParts(slate), last = deck.steps.at(-1), said = (ids) => ids.map((id) => nodes.get(id).text || '')
    assert.equal(deck.steps.length, FILM_STEPS[slug], slug)
    assert.deepEqual(liftedSteps(deck.steps), deck.steps.map((_, i) => i), `${slug}: in 3D in every step`)
    assert.equal(deck.steps.every((step) => step.narrative?.trim() && step.own.length), true, slug)
    assert.equal(new Set(deck.steps.map((step) => step.narrative)).size, deck.steps.length, slug)
    assert.match(said(last.own).join(' ').replace(/\n/g, ''), /slatebox\.com\/films\/[a-z0-9-]+/, `${slug}: the address`)
    assert.ok(said(last.nodeIds.filter((id) => !last.own.includes(id) && !last.hide.includes(id))).some((text) => /^“[^”]{20,}[.?!]”$/.test(text)), `${slug}: the sentence to try`)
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
  const note = (slug, id) => TALKS.get(slug).slate.nodes.find(({ options }) => options.id === id).options, percent = (...of) => `${Math.round(shadeShare(...of) * 100)}%`
  // the shares lie on the grass they are measured from, each on the step that shows its shade; the tower has as many floors as its roof says
  for (const [id, step, ...of] of [['10', 'h10', 17, -2], ['noon', 'h12', 17, 0], ['2', 'h2', 17, 2], ['11', 'fewer', 11, 0], ['six', 'six', 6, 0]]) {
    assert.equal(note('eight-blocks-by-the-water', `share-${id}`).text, percent(...of))
    const at = TALKS.get('eight-blocks-by-the-water').deck.steps.find((one) => one.id === step)
    assert.deepEqual(['10', 'noon', '2', '11', 'six'].filter((one) => !at.hide.includes(`share-${one}`)), [id], `${step} shows one number`)
  }
  assert.equal(note('eight-blocks-by-the-water', 'name-tower').text, `${TALKS.get('eight-blocks-by-the-water').slate.nodes.filter(({ options }) => /^tower-[123]-/.test(options.id)).length} floors`)
  assert.equal(words('eight-blocks-by-the-water', 'fewer'), 'Eleven floors')
  assert.equal(words('eight-blocks-by-the-water', 'six'), 'Six floors')
  assert.match(words('murmur-one', 'holes'), new RegExp(`^${combs(0, 0).split('M').length - 1} holes`))
  const heights = (slug, match) => TALKS.get(slug).slate.nodes.filter(({ options }) => match.test(options.id)).map(({ options }) => options.solidThickness)
  assert.equal(Math.round(Math.max(...heights('what-we-grow-in-2027', /^stem-/)) / 1.05), 312)
  assert.equal(Math.round((Math.max(...heights('lantern-field-saturday', /^out-/)) / 42) * 10) / 10, 5.9)
  assert.ok(Math.max(...heights('lantern-field-saturday', /^early-/)) / 42 < 4, 'under the limit')
  // the number beside the crowd is the tallest column of its step, the sheet at 4 people; and as many columns are over it as is said
  const tallest = (match) => Math.max(...heights('lantern-field-saturday', match)) / 42
  assert.equal(note('lantern-field-saturday', 'through-note').text, `The worst: ${tallest(/^out-/).toFixed(1)} people on a square meter`)
  assert.equal(note('lantern-field-saturday', 'calm-note').text, `At most ${tallest(/^even-[0-6]$/).toFixed(1)}`)
  assert.equal(note('lantern-field-saturday', 'limit').solidBase, 11 + 4 * 42)
  assert.match(words('lantern-field-saturday', 'through'), new RegExp(`^${['Six', 'Seven', 'Eight'][heights('lantern-field-saturday', /^out-/).filter((high) => high > 4 * 42).length - 6]} `))
  // each number of the fall stands in the water at its own depth: 50 units for 1,000 meters, the deepest on the wall beside the submersible
  for (const meters of [600, 1000, 4000, 6000, 8336]) {
    const { text, solidBase } = note('how-deep-is-the-ocean', `depth-${meters}`)
    assert.equal(text, `${meters.toLocaleString('en-US')} m`)
    assert.ok(Math.abs(solidBase - 16 - ((11000 - meters) / 1000) * 50) < 0.1, text)
  }
  const coins = TALKS.get('three-plans-one-station').slate.nodes.filter(({ options }) => /^lost-stairs-/.test(options.id)).length
  assert.match(words('three-plans-one-station', 'stair'), new RegExp(`^${coins * 3} `))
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

test('every name and number has a note tall enough for its size: the canvas would draw it smaller than 3D does', () => {
  for (const [slug, { slate }] of TALKS) for (const { options: o } of slate.nodes) if (o.text && !o.lineHeight) assert.ok(o.height >= o.text.split('\n').length * o.fontSize * 1.6, `${slug} ${o.id}: "${o.text}" of ${o.fontSize} in ${o.height}`)
})

test('nothing is drawn over a name or number that holds another note whole: the canvas puts it behind that one, shown or hidden', () => {
  const holds = (o, p) => p !== o && p.xPos >= o.xPos && p.yPos >= o.yPos && p.xPos + p.width <= o.xPos + o.width && p.yPos + p.height <= o.yPos + o.height
  const meet = (o, p) => p !== o && p.xPos < o.xPos + o.width && o.xPos < p.xPos + p.width && p.yPos < o.yPos + o.height && o.yPos < p.yPos + p.height
  for (const [slug, { slate, deck }] of TALKS) {
    const all = slate.nodes.map(({ options }) => options)
    for (const o of all.filter(({ text }) => text)) {
      const behind = all.findIndex((p) => holds(o, p))
      if (behind < 0) continue
      const over = all.slice(behind).filter((p) => meet(o, p) && !holds(p, o) && !holds(p, all[behind]))
      for (const step of deck.steps) if (!step.hide.includes(o.id)) assert.deepEqual(over.filter(({ id }) => !step.hide.includes(id)).map(({ id }) => id), [], `${slug} ${step.id}: over "${o.text}"`)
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

test('on a phone the words of a step stand over the drawing, whole on the screen, and nowhere else are they moved', () => {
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
      // a step in 3D too: its camera finds the drawing by itself, and where 3D cannot play the drawing is under the words all the same
      const seen = (step.lift ? [...nodes.keys()].filter((id) => !step.hide.includes(id)) : step.nodeIds).filter((id) => { const o = nodes.get(id); return !step.own.includes(id) && o.xPos + o.width > box.x && o.xPos < box.x + box.width && o.yPos + o.height > box.y && o.yPos < box.y + box.height })
      assert.ok(seen.length, `${tag}: something of the drawing is on the screen`)
    }
  }
})

test('a step laid out for 3D and played flat on a phone has its drawing on the screen, under its words: all of it at once, or as the camera goes along it, in letters one can read', () => {
  let moved = 0
  const letters = [], phone = { w: 390, h: 844 }, sizes = [{ w: 360, h: 740 }, phone, { w: 820, h: 1180 }], BAR = 118
  for (const [slug, { slate, deck }] of TALKS) {
    const { boxes } = slateNoteBoxes(slate.nodes)
    for (const step of deck.steps) {
      const tag = `${slug} ${step.id}`, flat = flatOnPhone(step, boxes), { box } = stepForScreen(flat, phone)
      if (!step.lift) { assert.equal(flat, step, `${tag}: laid out flat, left as it is`); continue }
      const drawn = step.nodeIds.filter((id) => !step.own.includes(id)).map((id) => boxes.get(id))
      const middle = drawn.filter((b) => b.x + b.width / 2 >= box.x && b.x + b.width / 2 <= box.x + box.width && b.y + b.height / 2 >= box.y && b.y + b.height / 2 <= box.y + box.height)
      assert.ok(middle.length * 2 > drawn.length, `${tag}: ${middle.length} of ${drawn.length} on the screen`)
      // what the step is about is whole between the sides of the screen (a drawing too wide for its letters: by the time the camera has gone along it), and between its top and the player's bar
      for (const size of sizes) for (const still of [false, true]) {
        const flat = flatOnPhone(step, boxes, { width: size.w, still }), far = flat.phone.across || 0
        assert.ok(!still || !far, `${tag}: with reduced motion nothing moves`)
        const { bounds: v } = settledView(stepForScreen(flat, size), { aspect: size.w / size.h, height: size.h, inset: BAR }), foot = v.y + v.height * (1 - BAR / size.h)
        const cut = step.nodeIds.filter((id) => !step.own.includes(id) && !step.hide.includes(id)).filter((id) => { const b = boxes.get(id), slack = Math.max(b.width, b.height, v.width / 3) * 0.03 + 0.1; return b.x < v.x - slack || b.x + b.width > v.x + v.width + far + slack || b.y < v.y - slack || b.y + b.height > foot + slack })
        assert.deepEqual(cut, [], `${tag}: cut off at ${size.w} x ${size.h}`)
        // the drawing's own words: 9 px, a little under it where the step's words are as wide as the screen already or the drawing is a tall one
        if (far && size.w >= 390) letters.push(Math.min(...[...noteWords(boxes)].filter(([id]) => !step.own.includes(id) && !step.hide.includes(id) && (step.lit === 'all' || step.lit.includes(id)) && drawn.some((d) => { const b = boxes.get(id); return b.x + b.width / 2 >= d.x && b.x + b.width / 2 <= d.x + d.width && b.y + b.height / 2 >= d.y && b.y + b.height / 2 <= d.y + d.height })).map(([, { font }]) => (font * size.w) / v.width)))
      }
      if (flat === step) continue
      moved += 1
      const places = placesOn({ steps: [flat] }, phone)
      for (const id of step.own) {
        const at = places.get(id), b = boxes.get(id)
        assert.ok(at.x >= box.x && at.x + b.width <= box.x + box.width && at.y >= box.y && at.y + b.height <= box.y + box.height, `${tag}: its words are whole on the screen`)
        assert.ok(drawn.every((d) => at.y + b.height <= d.y || at.x >= d.x + d.width || at.x + b.width <= d.x), `${tag}: and not on the drawing`)
      }
      assert.deepEqual(stepForScreen(flat, { w: 1440, h: 810 }).box, step.box, `${tag}: a wide screen has it as it was`)
    }
  }
  // (the others have all of their drawing under their words as they are)
  assert.ok(moved > 5, `${moved} steps`)
  assert.ok(letters.length > 10 && Math.min(...letters) >= 8, `the smallest letters of a wide drawing: ${Math.min(...letters).toFixed(1)} px`)
})
