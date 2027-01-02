// What a person sees first: a page of readable sections, with a picture of its topic or none, and no word about a drawing.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compile, compileVariants } from '../web/app/imports/api/common/infographics/compile.mjs'
import { checkContent } from '../web/app/imports/api/common/infographics/model.mjs'
import { contentProblems } from '../web/app/server/infographics/content.mjs'
import { factsRequest, TOPIC_ONLY } from '../web/app/server/infographics/facts.mjs'
import { PAGE_PLAN, planInfographic, settlePlan } from '../web/app/server/infographics/pipeline.mjs'
import { asksDrawing, NO_SCENE, sceneOf } from '../web/app/server/infographics/first-look.mjs'

const facts = [
  { id: 'f1', text: 'Warming since 1850', display: '1.1 °C', value: 1.1, unit: '°C', source: { kind: 'none' }, status: 'unsourced' },
  { id: 'f2', text: 'Carbon dioxide in the air', display: '421 ppm', value: 421, unit: 'ppm', source: { kind: 'none' }, status: 'unsourced' },
  { id: 'f3', text: 'Sea level since 1900', display: '20 cm', value: 20, unit: 'cm', source: { kind: 'none' }, status: 'unsourced' },
  { id: 'f4', text: 'Warmest years on record', display: '10', value: 10, source: { kind: 'none' }, status: 'unsourced' },
]
const pieces = ['0 0 1080 1214|<rect width="1080" height="1214" fill="#FFF2D5"/>', '300 400 480 480|<circle cx="240" cy="240" r="230" fill="#2B6CB0"/>', '100 900 200 200|<rect width="200" height="200" fill="#F65B32"/>']
const labels = ['60 40 960 90 #132234 LB|The planet is warming', '60 200 400 50 #132234 L|Heat stays in', '60 300 300 60 #132234 LB|{f1}']
const plan = ({ hero = { concept: 'Read the picture from left to right', paper: '#FFF2D5', pieces, labels }, title = 'The planet is getting warmer', variants, ...over } = {}) => ({
  title, keyMessage: 'The heat stays in.', ...over,
  sections: [
    { id: 't', kind: 'title', data: { title } },
    ...(hero ? [{ id: 'h', kind: 'hero', data: hero }] : []),
    { id: 's', kind: 'stat', heading: 'Measured', data: { items: [{ value: { fact: 'f1' }, label: 'Warmer' }, { value: { fact: 'f2' }, label: 'In the air' }, { value: { fact: 'f3' }, label: 'Higher seas' }] } },
    { id: 'foot', kind: 'footer', data: { sources: true, ...(over.note && { note: over.note }) } },
  ],
  variants: variants ?? [{ styleId: 'editorial', layout: 'stack', why: 'A calm poster.' }, { styleId: 'bold-navy', layout: 'bands', why: 'Strong contrast.' }, { styleId: 'friendly', layout: 'grid', why: 'Suits the globe drawing.' }],
})
const settled = (raw, topic = 'global warming infographic') => settlePlan(raw, facts, { topic, checkContent, maxSections: 8 })
const hero = (content) => content.sections.find(({ kind }) => kind === 'hero')
const drawn = (content) => compileVariants(content, { frame: 'portrait', origin: { x: 0, y: 0 }, seed: 1 })
const isPoster = ({ operations }) => operations.some((op) => op.style?.part?.section === 'h' && op.style.part.slot === 'key')

test('twenty everyday topics have a picture of them, or none', () => {
  const scenes = {
    'global warming infographic': 'water-weather', 'Make an infographic about coffee': null, 'infographic about sleep': null, 'onboarding infographic': 'team-meeting', 'infographic on recycling': null,
    'the water cycle': 'water-weather', 'renewable energy': 'clean-energy', 'remote work': 'remote-desk', 'heart disease': 'health-care', 'saving money in your twenties': 'money-growth',
    'how elections work': 'civic-building', 'the periodic table': 'science-lab', 'dogs': null, 'the history of pizza': null, 'machine learning': null,
    'city traffic': 'city-skyline', 'cybersecurity': 'data-cloud', 'running a marathon': null, 'social media': null, 'the French Revolution': null,
  }
  assert.equal(Object.keys(scenes).length, 20)
  for (const [topic, scene] of Object.entries(scenes)) assert.equal(sceneOf(topic), scene, topic)
})

test('a scene is never chosen by who the page is for, or by a word that means something else there', () => {
  for (const topic of ['coffee, for my students', 'volcanoes for a school class', 'a data lake', 'our carbon budget', 'code health', 'energy drinks', 'deep learning', 'dinosaurs for the classroom']) assert.equal(sceneOf(topic), null, topic)
  for (const [topic, scene] of [['Erderwärmung', 'water-weather'], ['el calentamiento global', 'water-weather'], ['o aquecimento global', 'water-weather'], ['le réchauffement', 'water-weather'], ['global warming for my students', 'water-weather']]) assert.equal(sceneOf(topic), scene, topic)
})

test('a page about the climate has no school books, whatever its picture was described as', () => {
  const { content } = settled(plan())
  assert.equal(hero(content).data.sceneId, 'water-weather')
  assert.match(JSON.stringify(drawn(content)[0].operations), /Water and weather/)
})

test('a page whose topic no scene is about has no picture at its head', () => {
  for (const given of [undefined, null]) {
    const { content, problems } = settled(plan({ title: 'Coffee, a plan for your training and reading', ...(given === null && { hero: null }) }), 'infographic about coffee')
    assert.deepEqual(problems, [])
    assert.equal(hero(content).data.sceneId, NO_SCENE)
    assert.ok(!drawn(content)[0].operations.some((op) => op.style?.part?.section === hero(content).id))
  }
})

test('the page of sections comes first, and the poster is the last look', () => {
  for (const variants of [undefined, [{ styleId: 'editorial', layout: 'stack' }, { styleId: 'bold-navy', layout: 'stack' }, { styleId: 'friendly', layout: 'bands' }], [{ styleId: 'editorial', layout: 'bands' }, { styleId: 'bold-navy', layout: 'grid' }, { styleId: 'friendly', layout: 'road' }]]) {
    const { content, problems } = settled(plan({ variants }))
    assert.deepEqual(problems, [])
    assert.equal(content.variants.length, 3)
    assert.deepEqual(drawn(content).map(isPoster), [false, false, true])
    assert.equal(new Set(content.variants.map(({ layout }) => layout)).size, 3)
    for (const { why } of content.variants.slice(0, 2)) assert.doesNotMatch(why ?? '', /drawing|poster/)
  }
})

test('nobody waits for a second plan because of the poster', () => {
  const unfit = { concept: 'x', paper: '#FFF2D5', pieces, labels: ['60 40 9999 90 #132234 LB|Too wide'] }
  for (const given of [undefined, unfit, { concept: 'the sea' }]) assert.deepEqual(settled(plan(given && { hero: given })).advice.filter((one) => /pieces|artwork|illustration/i.test(one)), [])
})

test('no sentence of the page speaks of the drawing', () => {
  const { content } = settled(plan({ kicker: 'PLAIN-LANGUAGE POSTER', subtitle: 'What is measured. Follow the diagram from air to sea.', note: 'Read the poster from air to heat to sea. Numbers are rounded.' }))
  assert.equal(content.kicker, undefined)
  assert.equal(content.subtitle, 'What is measured.')
  assert.doesNotMatch(content.sections.find(({ kind }) => kind === 'footer').data.note ?? '', /poster/i)
  for (const note of ['Lee el cartel de arriba abajo.', 'Por eso la capa de gases ocupa el centro del diagrama.', 'Lies das Plakat von oben nach unten.', 'Leia o pôster de cima para baixo.', 'An explanatory poster about the greenhouse effect.']) assert.doesNotMatch(JSON.stringify(settled(plan({ subtitle: note })).content.subtitle ?? ''), /\p{L}/u, note)
})

test('a page about posters and drawings keeps its words', () => {
  assert.equal(settled(plan({ subtitle: 'The poster sold the war.' }), 'infographic about the history of the war poster').content.subtitle, 'The poster sold the war.')
  for (const subtitle of ['He was the poster child of the trade.', 'OPEC, the cartel that sets the price.', 'Back to the drawing board.']) assert.equal(settled(plan({ subtitle })).content.subtitle, subtitle)
})

test('asked with a topic and nothing to read, the agent is told to give the numbers it knows; with a page to read it is not', () => {
  const words = (sources) => JSON.stringify(factsRequest({ brief: 'coffee', sources, maxFacts: 20 }).prompts).includes(TOPIC_ONLY)
  const mine = { id: 's1', kind: 'person', title: 'Your words', text: 'coffee' }
  assert.equal(words([mine]), true)
  assert.equal(words([mine, { id: 's2', kind: 'url', title: 'A page', text: 'Two billion cups a day.' }]), false)
  assert.equal(words([mine, { id: 's2', kind: 'slate', title: 'Their notes', text: 'Sales: 12' }]), false)
  assert.equal(words([]), false)
  assert.match(TOPIC_ONLY, /source none/)
  assert.match(TOPIC_ONLY, /Never a number about their own team/)
})

test('a page whose title names no scene has the one of the topic', () => {
  const { content } = settled(plan({ title: 'Running hotter', hero: null }))
  assert.equal(hero(content).data.sceneId, 'water-weather')
  assert.match(JSON.stringify(drawn(content)[0].operations), /Water and weather/)
})

test('a drawing is asked for where the person asks for one in words, and nowhere else', async () => {
  for (const words of ['global warming infographic', 'Make an infographic', 'draw me an infographic about coffee', 'Mach eine Infografik über Kaffee', 'Haz una infografía sobre el café', 'postal codes infographic']) assert.equal(asksDrawing(words), false, words)
  for (const words of ['a poster about coffee', 'an illustrated infographic about coffee', 'infographic with a drawing of the heart', 'una infografía con un dibujo', 'eine Infografik mit Zeichnung', 'ein Plakat über Kaffee', 'a diagram of the water cycle']) assert.equal(asksDrawing(words), true, words)
})

test('the one plan for a topic says no drawing, and the one for a poster does not', async () => {
  const asked = async (brief, given) => {
    const plans = [], sheet = { facts: facts.map(({ id, text, display, value, unit }) => ({ id, text, display, value, ...(unit && { unit }), source: 'none' })) }
    const ask = async (_who, request) => {
      if (request.function_call.name === 'record_facts') return { json: sheet }
      plans.push(JSON.stringify(request.prompts))
      return { json: given }
    }
    const made = await planInfographic({ principal: { userId: 'u1' }, deps: { ask, checkContent, compile, compileVariants } }, { brief })
    return { plans, made }
  }
  const page = plan({ hero: null })
  const short = await asked('infographic about global warming', page)
  assert.equal(short.plans.length, 1)
  assert.ok(short.plans[0].includes(PAGE_PLAN))
  assert.equal(short.made.variants.length, 3)
  assert.equal(new Set(short.made.variants.map(({ styleId, layout }) => `${styleId} ${layout}`)).size, 3)
  const poster = await asked('a poster about global warming', plan())
  assert.equal(poster.plans.length, 1)
  assert.ok(!poster.plans[0].includes(PAGE_PLAN))
  assert.deepEqual(poster.made.variants.map(({ previewOps }) => isPoster({ operations: previewOps })), [false, false, true])
})

test('a plan with as many sections as it may have is not refused for the picture the server puts at its head', () => {
  const more = Array.from({ length: 7 }, (_, i) => ({ id: `p${i}`, kind: 'process', heading: `Step ${i}`, data: { steps: [{ label: 'One' }, { label: 'Two' }] } }))
  for (const topic of ['global warming infographic', 'infographic about coffee']) {
    const given = plan({ hero: null }), full = { ...given, sections: [...given.sections.slice(0, -1), ...more, given.sections.at(-1)] }, { content, problems } = settled(full, topic)
    assert.deepEqual(problems, [], topic)
    assert.ok(hero(content) && drawn(content).every((look) => look.problems.length === 0))
    // and not when it is looked at again, as for "use them as they are"
    assert.deepEqual(contentProblems(content, { checkContent, maxSections: 8 }), [])
    assert.match(contentProblems({ ...content, sections: [...content.sections, ...more.slice(0, 1).map((one) => ({ ...one, id: 'one-more' }))] }, { checkContent, maxSections: 8 }).join(), /at most 8 sections/)
  }
})

test('words the person asked to have on the page stay, and so does a sentence with a number in it', () => {
  const note = 'Hang this poster by Friday.'
  assert.equal(settled(plan({ note }), 'global warming infographic, at the foot: Hang this poster by Friday').content.sections.find(({ kind }) => kind === 'footer').data.note, note)
  assert.equal(settled(plan({ subtitle: 'The Venn diagram was named in 1918.' }), 'John Venn infographic').content.subtitle, 'The Venn diagram was named in 1918.')
})

test('a climate that is not the weather has no picture of it', () => {
  for (const topic of ['team climate', 'clima laboral', 'the political climate']) assert.equal(sceneOf(topic), null, topic)
})
