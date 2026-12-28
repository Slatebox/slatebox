import { test } from 'node:test'
import assert from 'node:assert/strict'
import { settlePlan } from '../web/app/server/infographics/pipeline.mjs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { compile } from '../web/app/imports/api/common/infographics/compile.mjs'
import { contentProblems, planRequest } from '../web/app/server/infographics/content.mjs'
import { checkContent } from '../web/app/imports/api/common/infographics/model.mjs'
import { boxCheck } from '../web/app/server/infographics/check.mjs'
import { REMOTE_WORK } from './infographic-compile-fixtures.mjs'

const hero = { id: 'hero', kind: 'hero', data: {
  concept: 'A shared calendar splits into work at home or in the office.',
  paper: '#fff9eb',
  pieces: [
    "100 230 880 310|<path d='M440 5V150L140 300M440 150L740 300' fill='none' stroke='#124131' stroke-width='14'/>",
    "200 500 80 80|<circle cx='40' cy='40' r='40' fill='#ff5533'/>",
    "800 500 80 80|<circle cx='40' cy='40' r='40' fill='#11aa77'/>",
  ],
  labels: ['40 60 1000 72 #123456 CB|Where do we work?', '40 620 400 43 #123456 CB|{f-hybrid}', '640 620 400 43 #123456 CB|{f-days}'],
} }
const content = { ...REMOTE_WORK, facts: REMOTE_WORK.facts.slice(0, 2), sections: [hero,
  {id: 'work', kind: 'stat', data: { items: [{ label: 'Hybrid workers', value: {fact: 'f-hybrid'} }, { label: 'Office days', value: {fact: 'f-days'} }] }},
] }
const options = { checkContent, maxSections: 6, topic: 'How people work' }

test('a normal plan compiles distinct movable illustrations, captions and linked values', () => {
  const req = planRequest({ brief: options.topic, facts: content.facts })
  const data = req.functions[0].parameters.properties.sections.items.anyOf.find((form) => form.properties.kind.enum[0] === 'hero').properties.data.properties
  assert.ok(data.pieces && data.labels && data.paper)
  const result = settlePlan({ ...content, variants: [{ styleId: 'editorial', layout: 'bands' }] }, content.facts, options)
  assert.deepEqual(result.problems, [])
  assert.deepEqual(result.advice, [])
  assert.equal(result.content.variants[0].layout, 'stack')
  const compiled = compile(result.content)
  assert.deepEqual(compiled.problems, [])
  assert.deepEqual(boxCheck(compiled, content).problems, [])
  const slate = applyPlanToJSON({options: {}, nodes: []}, compiled.plans[0], {requireMatches: false}).slate
  const nodes = slate.nodes.map(n => n.options)
  assert.deepEqual(nodes.filter(o => o.artwork).map(o => o.xPos), [100, 200, 800])
  for (const fact of content.facts) assert.ok(nodes.find(o => o.text === fact.display)?.cite)
})

test('bad coordinates, collisions, missing facts and unsafe SVG do not reach the slate', () => {
  const { pieces, labels } = hero.data
  for (const patch of [
    { labels: [labels[0], labels[0], labels[2]] },
    { pieces: [...pieces, "1080 0 90 90|<circle r='3'/>"] },
    { pieces: [...pieces, '30 30 80 80|<script>alert(1)</script>'] },
  ]) {
    const bad = structuredClone(content)
    Object.assign(bad.sections[0].data, patch)
    assert.ok(settlePlan(bad, content.facts, options).advice.some(a => a.includes('pieces')))
    const compiled = compile(bad)
    assert.ok(!compiled.boxes.some(b => b.slot === 'art' && b.box.h === 310))
    for (const fact of content.facts) assert.ok(compiled.boxes.some(b => b.text === fact.display))
  }
  const missing = structuredClone(content)
  missing.sections[0].data.labels[1] += ' {unknown}'
  assert.ok(contentProblems(missing, options).some(s => s.includes('unknown')))
})

test('the vector planner estimate reflects its output without increasing the hold', async () => {
  const { runEstimate } = await import('../web/app/server/infographics/cost.mjs')
  const prices = { plan: { inPerMillion: 8, outPerMillion: 40 } }
  const poster = runEstimate({ prices, reasoningEffort: 'medium' })
  const standard = runEstimate({ prices })
  assert.equal(poster.mostMicros, standard.mostMicros)
  assert.equal(poster.typicalMicros - standard.typicalMicros, 1600 * 40)
})

test('all three stages use structured output on a JSON route and keep tool-only routes working', async () => {
  const { factsRequest } = await import('../web/app/server/infographics/facts.mjs')
  const { editRequest } = await import('../web/app/server/infographics/edit.mjs')
  const { answersAsJson, answerShape } = await import('../web/app/server/methods/ai/answer-mode.mjs')
  const { localWorkshopRequest } = await import('../web/app/server/methods/ai/workshop-provider.mjs')
  const connection = { model: 'planner', capabilities: { json: true }, reasoningEffort: 'medium' }
  for (const req of [factsRequest({ brief: 'Topic', sources: [], maxFacts: 10 }), planRequest({ brief: 'Topic', facts: [] }), editRequest({ content, instructions: 'Change the title' })]) {
    const shape = answerShape(req, answersAsJson(connection, req))
    const body = JSON.parse(localWorkshopRequest(connection, { ...req, ...shape }).body)
    assert.equal(body.response_format.json_schema.name, req.function_call.name)
    assert.deepEqual(body.response_format.json_schema.schema, req.functions[0].parameters)
    assert.equal(body.tools, undefined)
    const tools = answerShape(req, answersAsJson({ capabilities: { json: false } }, req))
    assert.equal(tools.responseFormat, undefined)
    assert.equal(tools.functionCall.name, req.function_call.name)
  }
})
