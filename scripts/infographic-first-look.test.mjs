// What a person sees first: a page of readable sections, with a picture of its topic or none, and no word about a drawing.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compileVariants } from '../web/app/imports/api/common/infographics/compile.mjs'
import { checkContent } from '../web/app/imports/api/common/infographics/model.mjs'
import { factsRequest, TOPIC_ONLY } from '../web/app/server/infographics/facts.mjs'
import { settlePlan } from '../web/app/server/infographics/pipeline.mjs'
import { NO_SCENE, sceneOf } from '../web/app/server/infographics/first-look.mjs'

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
