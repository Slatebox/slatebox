// 2026-12-21, seen live with a model that answers in structured output: an infographic plan came back twice with
// "meeting-hours (bar): sections[2].data.items is required. top-asks (process): sections[3].data.steps is required.",
// because the schema on the wire let every kind leave out everything. The person waited 100 seconds for three whole runs
// and then read "Slatebox couldn't make that change: not a function." Here: the schemas on the wire say what each kind
// needs, from the source the checks read, within the limits providers document; the repair shows a correct example; the
// prompt tester asks as the live path does; a refused plan ends the turn once; a program's own error never reaches a
// person. No live model: every answer is injected.
import test from 'node:test'
import assert from 'node:assert/strict'
import Ajv from 'ajv'
import { KIND_DATA_SCHEMAS } from '../web/app/imports/api/common/infographics/schema.mjs'
import { checkContent } from '../web/app/imports/api/common/infographics/model.mjs'
import { contentFrom, contentProblems, planRequest, retryTurns } from '../web/app/server/infographics/content.mjs'
import { editRequest } from '../web/app/server/infographics/edit.mjs'
import { factsRequest } from '../web/app/server/infographics/facts.mjs'
import { answerShape } from '../web/app/server/methods/ai/answer-mode.mjs'
import { ChatUnavailable, execChat } from '../web/app/server/methods/ai/exec-chat.mjs'
import { chatUnavailableWords } from '../web/app/imports/api/common/chat-words.mjs'
import { createTeammate } from '../web/app/server/agents/teammate.mjs'
import fixtures from '../web/app/server/ai-control/fixtures/infographic.mjs'
import { buildTestRequest, runEvals } from '../web/app/server/ai-control/prompt-tests.mjs'
import { writtenIn } from '../web/app/imports/api/common/plan-language.mjs'

const KINDS = Object.keys(KIND_DATA_SCHEMAS)
const wire = () => import('../web/app/server/infographics/wire.mjs')
const ajv = () => new Ajv({ strict: false, allErrors: true })
const takes = (schema, value) => ajv().compile(schema)(value)
const sheet = (id, display) => ({ id, text: `Fact ${id}`, value: parseFloat(display), display, status: 'sourced', source: { kind: 'person', title: 'Your words' } })
const FACTS = [sheet('f1', '52%'), sheet('f2', '48%')]
const SOURCES = [{ id: 's1', kind: 'person', title: 'Your words', text: '52% hybrid, 27% remote' }, { id: 's2', kind: 'url', title: 'Survey', text: '52% hybrid' }]
const schemaOf = (request) => answerShape(request, true).responseFormat.json_schema.schema
const REQUESTS = {
  plan: () => planRequest({ brief: 'Meetings', facts: FACTS }),
  edit: () => editRequest({ content: { title: 'T', sections: [] }, instructions: 'Add a bar chart' }),
  facts: () => factsRequest({ brief: 'Meetings', sources: SOURCES, maxFacts: 40 }),
}
const page = (section) => ({ title: 'T', keyMessage: 'K', sections: [section] })
// a page the content check passes: a kind that shows no facts stands beside one that does
const whole = (section, example) => ({ title: 'T', keyMessage: 'K', sections: [...(section.id === 'stat-1' ? [] : [example('stat')]), section] })
const say = (section) => contentProblems(contentFrom(page(section), FACTS), {}).filter((p) => p.startsWith(`${section.id} (`))

// every required key of a schema, with a way to take it out of a value: [path, drop]
function requiredPaths(schema, path = []) {
  if (schema.type === 'array') return requiredPaths(schema.items, [...path, 0])
  if (schema.type !== 'object') return []
  return [...(schema.required || []).map((key) => [...path, key]), ...Object.entries(schema.properties || {}).flatMap(([key, child]) => requiredPaths(child, [...path, key]))]
}
const at = (value, path) => path.reduce((v, key) => v?.[key], value)
function drop(value, path) {
  const copy = structuredClone(value)
  delete at(copy, path.slice(0, -1))[path.at(-1)]
  return copy
}

// ---------- (a) the schemas on the wire ----------

test('a: the plan seen live (a bar with no items, a process with no steps) is not one the schema on the wire allows', () => {
  const seen = { title: 'Meetings', keyMessage: 'Fewer.', sections: [
    { id: 'meeting-hours', kind: 'bar', heading: 'Hours', data: { ordered: true } },
    { id: 'top-asks', kind: 'process', heading: 'Asks', data: { numbered: true } },
  ] }
  assert.ok(contentProblems(contentFrom(seen, FACTS), {}).some((p) => /meeting-hours \(bar\).*items is required/.test(p)))
  assert.equal(takes(schemaOf(REQUESTS.plan()), seen), false)
  assert.equal(takes(REQUESTS.plan().functions[0].parameters, seen), false, 'the tool call says the same')
})

test('a: whatever a kind requires is required on the wire of the plan and of the change, and by contentProblems: none can drift', async () => {
  const { exampleSection } = await wire()
  const plan = ajv().compile(schemaOf(REQUESTS.plan()))
  const edit = ajv().compile(schemaOf(REQUESTS.edit()))
  let checked = 0
  for (const kind of KINDS) {
    const good = exampleSection(kind)
    assert.deepEqual(say(good), [], kind)
    assert.equal(plan(page(good)), true, `${kind}: ${JSON.stringify(plan.errors)}`)
    for (const list of ['replace', 'add']) assert.equal(edit({ summary: 'S', [list]: [good] }), true, `${kind}: ${JSON.stringify(edit.errors)}`)
    for (const path of requiredPaths(KIND_DATA_SCHEMAS[kind])) {
      if (at(good.data, path.slice(0, -1)) === undefined || at(good.data, path) === undefined) continue
      const bad = { ...good, data: drop(good.data, path) }
      const name = `${kind} without ${path.join('.')}`
      assert.ok(say(bad).length, `the check takes ${name}`)
      assert.equal(plan(page(bad)), false, `the plan's schema takes ${name}`)
      for (const list of ['replace', 'add']) assert.equal(edit({ summary: 'S', [list]: [bad] }), false, `the change's schema takes ${name}`)
      checked += 1
    }
    // the first key each kind requires is always in the example, so none is skipped above
    for (const key of KIND_DATA_SCHEMAS[kind].required) assert.notEqual(good.data[key], undefined, `${kind}.${key}`)
    // one kind's data under another's name is refused
    const other = KINDS.find((k) => KIND_DATA_SCHEMAS[k].required.length && !KIND_DATA_SCHEMAS[k].required.some((key) => key in good.data))
    assert.equal(plan(page({ ...good, kind: other })), false, `${kind} as ${other}`)
  }
  assert.ok(checked >= 20, `${checked} required keys tried`)
})

test('a: a fact on the wire has what its check needs: a quote for a source, a value, facts and a method for a computed one', () => {
  const { facts } = schemaOf(REQUESTS.facts()).properties
  const f = (extra) => ({ id: 'f1', text: 'Hybrid', display: '52%', ...extra })
  const ok = (item) => takes(facts, [item])
  assert.equal(ok(f({ source: 's2', quote: '52% hybrid', value: 52 })), true)
  assert.equal(ok(f({ source: 's2' })), false, 'no quote: the check would call it unsourced')
  assert.equal(ok(f({ source: 's9', quote: 'x' })), false, 'a source that was not given')
  assert.equal(ok(f({ source: 'computed', value: 79, from: ['f1', 'f2'], method: 'sum' })), true)
  for (const key of ['value', 'from', 'method']) assert.equal(ok(drop(f({ source: 'computed', value: 79, from: ['f1', 'f2'], method: 'sum' }), [key])), false, key)
  assert.equal(ok(f({ source: 'none' })), true)
  // no sources at all is still a schema with no empty enum
  assert.doesNotMatch(JSON.stringify(schemaOf(factsRequest({ brief: 'x', sources: [], maxFacts: 4 }))), /"enum":\[\]/)
})

test('a: every schema on the wire is within what OpenAI, Meta and Gemini document, as structured output and as a tool\'s parameters', () => {
  for (const [name, request] of Object.entries(REQUESTS)) {
    for (const schema of [schemaOf(request()), request().functions[0].parameters]) {
      const text = JSON.stringify(schema)
      assert.equal(schema.type, 'object', `${name}: a plain object at the root`)
      assert.equal(schema.anyOf, undefined)
      assert.match(text, /"anyOf"/, `${name} has its forms`)
      assert.doesNotMatch(text, /"(oneOf|allOf|not|if|const|minItems|maxItems)":/, `${name}: only keywords all three list`)
      const seen = { depth: 0, properties: 0, enums: 0, chars: 0 }
      const walk = (node, depth, chain = []) => {
        if (node.$ref) {
          assert.ok(!chain.includes(node.$ref), `${name}: no cycle`)
          return walk(schema.$defs[node.$ref.split('/').at(-1)], depth, [...chain, node.$ref])
        }
        seen.depth = Math.max(seen.depth, depth)
        if (node.anyOf) {
          assert.equal(node.type, undefined, `${name}: Gemini ignores anyOf beside a type`)
          for (const form of node.anyOf) walk(form, depth + 1, chain)
        }
        for (const [key, child] of Object.entries(node.properties || {})) { seen.properties += 1; seen.chars += key.length; walk(child, depth + 1, chain) }
        if (node.items) walk(node.items, depth + 1, chain)
        for (const value of node.enum || []) { seen.enums += 1; seen.chars += String(value).length }
        if (node.type === 'object' && node.properties) for (const key of node.required || []) assert.ok(node.properties[key], `${name}: requires ${key}, which it does not name`)
        return undefined
      }
      walk(schema, 0)
      assert.ok(seen.depth <= 10, `${name}: ${seen.depth} levels`)
      assert.ok(seen.properties <= 5000 && seen.enums <= 1000 && seen.chars <= 120000, `${name}: ${JSON.stringify(seen)}`)
    }
  }
})

test('a: the counts the wire cannot say as keywords are said in words, in both forms', () => {
  const branch = (kind) => schemaOf(REQUESTS.plan()).properties.sections.items.anyOf.find((s) => s.properties.kind.enum[0] === kind).properties.data
  for (const [kind, key] of [['bar', 'items'], ['process', 'steps'], ['timeline', 'events'], ['funnel', 'stages']]) {
    const { minItems, maxItems } = KIND_DATA_SCHEMAS[kind].properties[key]
    assert.match(branch(kind).properties[key].description, new RegExp(`${minItems} to ${maxItems} items\\.`), kind)
    for (const name of ['plan', 'edit']) assert.match(JSON.stringify(REQUESTS[name]().flatSchema), new RegExp(`${kind}: ${key} \\(${minItems} to ${maxItems} items\\)`), `${name} ${kind}`)
  }
})

test('a: what the forms repeat is said once: the plan\'s schema costs little more than the flat one, and means the same written out', async () => {
  const { sharedParts } = await wire()
  const written = (schema) => {
    const out = (node) => {
      if (node.$ref) return out(schema.$defs[node.$ref.split('/').at(-1)])
      const { $defs: _d, ...rest } = node
      return { ...rest, ...(node.properties && { properties: Object.fromEntries(Object.entries(node.properties).map(([k, v]) => [k, out(v)])) }), ...(node.items && { items: out(node.items) }), ...(node.anyOf && { anyOf: node.anyOf.map(out) }) }
    }
    return out(schema)
  }
  for (const [name, request] of Object.entries(REQUESTS)) {
    const schema = schemaOf(request())
    const long = written(schema)
    assert.doesNotMatch(JSON.stringify(long), /"\$ref"/)
    assert.deepEqual(written(sharedParts(long)), long, name)
    assert.ok(JSON.stringify(schema).length <= JSON.stringify(long).length, name)
  }
  assert.ok(JSON.stringify(schemaOf(REQUESTS.plan())).length < 10000)
  const plain = { type: 'object', properties: { a: { type: 'string' }, b: { type: 'string' } } }
  assert.equal(sharedParts(plain), plain, 'nothing worth sharing: left as it is')
})

test('a: a route that cannot take a choice of forms (anyOf: false, never a model\'s name) is sent the flat schema in both places', async () => {
  const { flatForm, takesAnyOf } = await import('../web/app/server/methods/ai/answer-mode.mjs')
  assert.equal(takesAnyOf(null), true)
  assert.equal(takesAnyOf({ capabilities: {} }), true)
  assert.equal(takesAnyOf({ capabilities: { anyOf: false } }), false)
  for (const [name, request] of Object.entries(REQUESTS)) {
    const flat = flatForm(request())
    assert.equal(flat.flatSchema, undefined)
    assert.doesNotMatch(JSON.stringify([flat.functions, flat.responseFormat]), /"(anyOf|\$ref|minItems|maxItems)":/, name)
    assert.deepEqual(flat.functions[0].parameters, flat.responseFormat.json_schema.schema, name)
    assert.equal(flat.functions[0].description, request().functions[0].description)
  }
  const plain = { functions: [{ name: 'x', parameters: {} }] }
  assert.equal(flatForm(plain), plain, 'a request with one schema is left as it is')
})

// ---------- (b) the repair turn ----------

test('b: the repair turn shows a small correct section of each kind refused, and no other', async () => {
  const request = REQUESTS.plan()
  const problems = contentProblems(contentFrom({ title: 'T', keyMessage: 'K', sections: [{ id: 'meeting-hours', kind: 'bar', data: {} }, { id: 'top-asks', kind: 'process', data: {} }] }, FACTS), {})
  const said = retryTurns(request, {}, problems, 'plan_infographic').prompts.at(-1).content.map((part) => part.text).join('\n')
  assert.match(said, /items is required/, 'the complaint is still there')
  const { exampleSection } = await wire()
  for (const kind of ['bar', 'process']) assert.ok(said.includes(JSON.stringify(exampleSection(kind))), kind)
  assert.ok(!said.includes('"kind":"funnel"'))
  // a problem that is about no section's data brings no example
  assert.equal(retryTurns(request, {}, ['The title is missing.'], 'plan_infographic').prompts.at(-1).content.length, 1)
})

test('b: every example is one the checks pass', async () => {
  const { exampleSection } = await wire()
  for (const kind of KINDS) assert.deepEqual(contentProblems(contentFrom(whole(exampleSection(kind), exampleSection), FACTS), { checkContent }), [], kind)
})

test('b: a refusal by the content model names the section and its kind as the schema\'s own do', () => {
  const content = contentFrom(page({ id: 's', kind: 'stat', data: { items: [{ label: 'A', value: { fact: 'f1' } }] } }), FACTS)
  const problems = contentProblems(content, { checkContent: () => ({ errors: [{ path: 'sections[0].data.items', message: 'is wrong' }, { path: 'title', message: 'is long' }] }) })
  assert.deepEqual(problems, ['s (stat): sections[0].data.items: is wrong', 'title: is long'])
})

// ---------- (c) the prompt tester ----------

const PLANNING = Object.values(fixtures).flatMap((f) => (Array.isArray(f) ? f : [f])).find((f) => f?.samples?.some((s) => s.id === 'plan'))
const live = async () => 'x'

test('c: the tester\'s samples are asked as a person\'s request is: same answer shape, schemas, caps and retries', async () => {
  // (the texts are the prompts', so they are what differs: the tool's own, and the two about what only the person knows, on every road)
  const asked = ({ properties: { ownFacts, ownFactsSay, ...properties }, ...schema }) => ({ ...schema, properties: { ...properties, ...(ownFacts && { ownFacts: { ...ownFacts, description: 'x' }, ownFactsSay: { ...ownFactsSay, description: 'x' } }) } })
  const shape = ({ system: _s, prompts: _p, functions, responseFormat: { json_schema: { schema, ...answer }, ...format }, flatSchema, ...rest }) => ({ ...rest, functions: functions.map(({ description: _d, parameters, ...tool }) => ({ ...tool, parameters: asked(parameters) })), responseFormat: { ...format, json_schema: { ...answer, schema: asked(schema) } }, ...(flatSchema && { flatSchema: asked(flatSchema) }) })
  const liveOf = { plan: REQUESTS.plan(), edit: REQUESTS.edit(), survey: REQUESTS.facts(), hostile: REQUESTS.facts() }
  for (const sample of PLANNING.samples) {
    const { request } = await buildTestRequest({ prompt: { id: 'infographic.plan', surface: 'infographic' }, candidate: { body: 'x' }, fixture: PLANNING, sample, live })
    assert.equal(request.responseFormat?.type, 'json_schema', sample.id)
    assert.deepEqual(shape(request), shape(liveOf[sample.id]), sample.id)
    // a draft of them is tried out wherever a model may read them
    if (liveOf[sample.id].functions[0].parameters.properties.ownFacts) {
      for (const { properties } of [request.functions[0].parameters, request.responseFormat.json_schema.schema, request.flatSchema]) assert.deepEqual([properties.ownFacts.description, properties.ownFactsSay.description], ['x', 'x'], sample.id)
    }
  }
})

test('c: a test answered as structured output passes the eval gate as a tool call does; chat words do not', async () => {
  const evals = async (text) => runEvals({
    prompt: { id: 'infographic.edit', surface: 'infographic', body: 'x', variables: [] }, candidate: { body: 'x', variables: [] }, fixture: PLANNING,
    cases: [{ name: 'A change', sample: 'edit', assert: ['answered', 'toolCalled', 'parses'] }], live,
    request: async () => ({ message: { role: 'assistant', content: text }, model: 'm' }),
  })
  assert.equal((await evals('{"title":"Hybrid work","summary":"New title."}')).passed, 1)
  assert.equal((await evals('Sure, I will change the title.')).passed, 0)
})

// ---------- (d) and (e) Ask Slatebox ----------

const ASK = 'Make an infographic about our meetings: hours by team, and the three things people ask for most.'
const REFUSED = { code: 'plan_unusable', status: 422, message: 'The agent could not plan an infographic from this. Try again, or say more about what it should show.' }
const CREATE = 'return await slatebox.infographics.create({ shareId: "board", brief: "again" })'
function flagOn(t) {
  const before = process.env.SLATEBOX_INFOGRAPHICS
  process.env.SLATEBOX_INFOGRAPHICS = '1'
  t.after(() => { if (before === undefined) delete process.env.SLATEBOX_INFOGRAPHICS; else process.env.SLATEBOX_INFOGRAPHICS = before })
}
function chat({ message = ASK, runs, code = CREATE }) {
  const count = { model: 0, runs: 0 }
  const ends = execChat({
    model: async () => { count.model += 1; return { toolCall: { name: 'exec', arguments: { intent: 'i', code } } } },
    manifest: { methods: [], types: {}, rules: '', errorDeclaration: '' }, tool: {}, shareId: 'board', board: { nodes: [] }, message, history: [],
    run: async () => { count.runs += 1; return typeof runs === 'function' ? runs(count.runs) : runs },
  }).then((out) => ({ out }), (error) => ({ error }))
  return ends.then((end) => ({ ...end, count }))
}

for (const [code, words] of [['plan_unusable', /could not plan an infographic/], ['plan_incomplete', /came back incomplete/]]) {
  test(`e: a refused plan (${code}) ends the turn: one run, no model call, its own message`, async (t) => {
    flagOn(t)
    const { error, count } = await chat({ runs: { status: 'failed', calls: [], error: { ...REFUSED, code } } })
    assert.deepEqual(count, { model: 0, runs: 1 })
    assert.ok(error instanceof ChatUnavailable)
    assert.equal(error.said, true)
    assert.equal(error.code, code)
    assert.match(error.message, words)
  })
}

test('e: the same when the agent\'s own program made the call, and when that program caught the refusal and tripped over it', async (t) => {
  flagOn(t)
  const message = 'Draw something about our meetings for the board, please'
  const refusedCall = { method: 'infographics.create', ok: false, code: 'plan_unusable' }
  for (const run of [
    { status: 'failed', calls: [refusedCall], error: REFUSED },
    { status: 'failed', calls: [refusedCall], error: { code: 'script_error', message: 'not a function', line: 3 } },
    { status: 'completed', calls: [refusedCall], context: { writes: [] } },
  ]) {
    const { error, count } = await chat({ message, runs: run })
    assert.deepEqual(count, { model: 1, runs: 1 }, JSON.stringify(run))
    assert.equal(error.said, true)
    assert.equal(error.code, 'plan_unusable')
    assert.equal(error.message, REFUSED.message)
  }
})

test('e: a program that made the infographic after a refusal is kept', async (t) => {
  flagOn(t)
  const made = { status: 'completed', calls: [{ method: 'infographics.create', ok: false, code: 'plan_unusable' }, { method: 'infographics.create', ok: true }],
    context: { writes: [{ method: 'infographics.create', input: { shareId: 'board', brief: 'b', mode: 'preview' }, mode: 'preview', body: { planId: 'p1' } }] } }
  const { out, error } = await chat({ message: 'Draw something about our meetings for the board, please', runs: made })
  assert.equal(error, undefined)
  assert.equal(out.writes.length, 1)
})

test('e: notes drawn after a caught refusal are kept when nobody asked for an infographic, and are no answer when someone did', async (t) => {
  flagOn(t)
  const drew = { status: 'completed', calls: [{ method: 'infographics.create', ok: false, status: 422, code: 'plan_unusable' }, { method: 'slates.applyOperations', ok: true, status: 200 }],
    context: { writes: [{ method: 'slates.applyOperations', input: { shareId: 'board', plan: { message: 'm', operations: [] }, mode: 'preview' }, mode: 'preview', body: {} }] } }
  const kept = await chat({ message: 'Show how our week goes', runs: drew })
  assert.equal(kept.error, undefined)
  assert.deepEqual(kept.out.writes.map((w) => w.method), ['slates.applyOperations'])
  assert.deepEqual(kept.count, { model: 1, runs: 1 })
  const asked = await chat({ runs: (n) => (n === 1 ? { status: 'failed', calls: [], error: { code: 'needs_approval', status: 409, message: 'Two numbers have no source.' } } : drew) })
  assert.equal(asked.error?.code, 'plan_unusable')
  // a model that did not answer is the same: the drawing stands
  const down = { ...drew, calls: [{ ...drew.calls[0], status: 503, code: 'agent_unavailable' }, drew.calls[1]] }
  assert.equal((await chat({ message: 'Show how our week goes', runs: down })).error, undefined)
})

const SILENT = [
  'Sorry, the agent took too long to answer (over 90 seconds).',
  'No model answers this part of Slatebox. An administrator chooses one in Admin → AI control.',
]
const unavailable = (message) => {
  const refusal = { method: 'infographics.create', status: 503, code: 'agent_unavailable' }
  return { call: { n: 1, ok: false, ...refusal }, refusal: { ...refusal, message }, error: { code: refusal.code, status: 503, message } }
}
for (const message of SILENT) {
  test(`e: a model that gives no answer ends the turn after one run, with the real reason: ${message.slice(0, 40)}`, async (t) => {
    flagOn(t)
    const { call, refusal, error: failed } = unavailable(message)
    const direct = await chat({ runs: { status: 'failed', calls: [call], error: failed } })
    assert.deepEqual(direct.count, { model: 0, runs: 1 })
    assert.equal(direct.error.message, message)
    assert.equal(direct.error.said, true)
    assert.equal(direct.error.code, 'agent_unavailable')
    // the agent's own program: the refusal left to fail it, tripped over, or swallowed
    for (const run of [
      { status: 'failed', calls: [call], error: failed },
      { status: 'failed', calls: [call], context: { writes: [], refusals: [refusal] }, error: { code: 'script_error', message: 'not a function' } },
      { status: 'completed', calls: [call], context: { writes: [], refusals: [refusal] } },
    ]) {
      const own = await chat({ message: 'Show how our week goes', runs: run })
      assert.deepEqual(own.count, { model: 1, runs: 1 }, JSON.stringify(run))
      assert.equal(own.error.message, message)
      assert.equal(own.error.said, true)
    }
  })
}

test('e: our own failure while making one ends the turn too, in words for a person; the log has the rest', async (t) => {
  flagOn(t)
  const logged = []
  t.mock.method(console, 'error', (...args) => logged.push(args.join(' ')))
  for (const [status, code, message] of [[500, 'infographic_create_failed', 'The infographic could not be made. Retry with the same key.'], [503, 'agent_unavailable', 'Sorry, I ran into a problem. x.map is not a function.']]) {
    const { error, count } = await chat({ runs: { status: 'failed', execId: 'ex_9', calls: [{ n: 1, method: 'infographics.create', ok: false, status, code }], error: { status, code, message } } })
    assert.deepEqual(count, { model: 0, runs: 1 })
    assert.equal(error.said, true)
    assert.match(error.message, /went wrong on our side/)
    assert.doesNotMatch(error.message, /same key|function|mistake/)
    assert.ok(logged.join('\n').includes(message))
  }
})

test('d: a server that failed is never called the agent\'s mistake; its own plain reason is kept', async (t) => {
  t.mock.method(console, 'error', () => {})
  const failing = (status, code, message) => ({ status: 'failed', calls: [{ method: 'slates.applyOperations', ok: false, status, code }], error: { status, code, message } })
  const read = (error) => (error.said ? error.message : chatUnavailableWords(error))
  const ours = await chat({ message: 'Move the budget note', code: 'x()', runs: failing(500, 'operations_failed', 'The changes could not be saved. Retry with the same key.') })
  assert.equal(ours.count.runs, 3, 'a save that failed is still tried again')
  assert.doesNotMatch(read(ours.error), /mistake|same key/)
  assert.match(read(ours.error), /went wrong on our side/)
  const reason = await chat({ message: 'Move the budget note', code: 'x()', runs: failing(503, 'agent_unavailable', SILENT[1]) })
  assert.equal(read(reason.error), SILENT[1])
})

test('e: a section the model wrote itself and got wrong goes back with what is wrong in it', async (t) => {
  flagOn(t)
  const seen = []
  const bad = { status: 'failed', calls: [{ method: 'infographics.update', ok: false, status: 422, code: 'invalid_content' }],
    error: { status: 422, code: 'invalid_content', message: 'That change cannot be laid out.', details: { problems: ['hours (bar): sections[2].data.items is required.'] } } }
  await execChat({
    model: async ({ prompts }) => { seen.push(JSON.stringify(prompts.at(-1))); return seen.length < 2 ? { toolCall: { name: 'exec', arguments: { intent: 'i', code: 'x()' } } } : { text: 'ok' } },
    manifest: { methods: [], types: {}, rules: '', errorDeclaration: '' }, tool: {}, shareId: 'board', board: { nodes: [] }, message: 'Move the budget note', history: [], run: async () => bad,
  })
  assert.match(seen[1], /hours \(bar\): sections\[2\]\.data\.items is required/)
})

test('d: a mistake in the agent\'s program is never shown to a person; the real error is in the log', async (t) => {
  const logged = []
  t.mock.method(console, 'error', (...args) => logged.push(args.join(' ')))
  const { error, count } = await chat({ message: 'Move the budget note beside the plan note', code: 'x()', runs: { status: 'failed', execId: 'ex_1', calls: [], error: { code: 'script_error', message: 'not a function', line: 4 } } })
  assert.equal(count.runs, 3, 'a mistake in code is still repaired')
  const words = chatUnavailableWords(error)
  assert.doesNotMatch(words, /not a function|script|line 4/)
  assert.match(words, /your slate is as it was/)
  assert.match(words, /Try again, or ask for one thing at a time\.$/)
  assert.match(chatUnavailableWords(error, { builder: true }), /start from one of the shapes\.$/)
  assert.match(logged.join('\n'), /ex_1.*not a function/)
})

test('d: no engine wording gets through by any road, and the server\'s own plain refusals still do', () => {
  for (const message of ['not a function', 'x is not defined', "cannot read property 'id' of undefined", 'Cannot read properties of null (reading \'nodes\')', 'TypeError: undefined is not iterable', "unexpected token in expression: '}'", 'cannot set property of undefined'])
    assert.doesNotMatch(chatUnavailableWords({ reason: 'failed', message }), /function|defined|undefined|null|token|TypeError/, message)
  for (const message of ['The note Budget is not on this slate.', 'No note is called Function.', 'This slate is locked.'])
    assert.ok(chatUnavailableWords({ reason: 'failed', message }).includes(message.replace(/\.$/, '')), message)
})

test('d: the Slatebox agent\'s task says the same: never "failed", never our own error', async () => {
  const finish = async (error) => {
    const said = []
    const logged = []
    const task = { _id: 't1', slateId: 's1', shareId: 'board', text: 'Move it', askedBy: { userId: 'ada', label: 'Ada' }, status: 'open', assignee: { key: 'slatebox' }, plan: [] }
    const teammate = createTeammate({
      tasks: { claim: async () => task, load: async () => task, log: async () => {}, renew: async () => {}, finish: async (_s, _t, _c, _status, text) => { said.push(text); return { ...task, status: 'failed' } } },
      registry: { run: async () => ({ status: 200, body: {} }) }, conversation: { preview: async () => { throw error } }, presence: null,
      resolveBoard: async () => ({ nodes: [], options: {} }), draft: (_who, fn) => fn({ useAI: true, model: async () => null }),
      reply: async () => {}, notify: async () => {}, log: (line) => logged.push(line),
    })
    await teammate.run(task)
    return { text: said.join(' '), log: logged.join('\n') }
  }
  const own = await finish(new TypeError("Cannot read properties of undefined (reading 'nodes')"))
  assert.doesNotMatch(own.text, /undefined|reading/)
  assert.match(own.text, /went wrong on our side/)
  assert.match(own.log, /Cannot read properties of undefined/)
  const drafted = await finish(new ChatUnavailable('not a function', 'failed', { program: true }))
  assert.match(drafted.text, /your slate is as it was/)
  const refused = await finish(new ChatUnavailable(REFUSED.message, 'failed', { said: true, code: REFUSED.code }))
  assert.equal(refused.text, REFUSED.message)
})

// "Compare three apartments: rent, size, commute" on the start page (TEST, 2026-12-30, 2 of 2): the plan was an infographic, the words held no number for
// one, and the person's first request ended on an empty slate. The plan's own drawing goes on as another kind; an infographic somebody asks for does not.
const BRIEF = 'Make an infographic: Compare three apartments side by side: rent, size and commute.'
const DREW = { status: 'completed', calls: [{ method: 'slates.applyOperations', ok: true, status: 200 }],
  context: { writes: [{ method: 'slates.applyOperations', input: { shareId: 'board', plan: { message: 'm', operations: [] }, mode: 'preview' }, mode: 'preview', body: {} }] } }
async function firstDrawing({ instead = true, first, then = [DREW], language = '' }) {
  const asked = []
  const runs = [first, ...then]
  let ran = 0
  return execChat({
    model: async (request) => { asked.push(request.prompts); return { toolCall: { name: 'exec', arguments: { intent: 'i', code: 'return 1', tell: 'I drew a table to fill in.' } } } },
    manifest: { methods: [], types: {}, rules: '', errorDeclaration: '' }, tool: {}, shareId: 'board', board: { nodes: [] }, message: BRIEF, history: [], instead, language,
    run: async () => runs[Math.min(ran++, runs.length - 1)],
  }).then((out) => ({ out, asked, ran }), (error) => ({ error, asked, ran }))
}
for (const error of [REFUSED, { ...REFUSED, code: 'plan_incomplete' }, { code: 'needs_approval', status: 409, message: '3 numbers have no source.' }]) {
  test(`f: the first drawing of an empty slate is drawn another way when no infographic can be made (${error.code})`, async (t) => {
    flagOn(t)
    const { out, asked, ran, error: ended } = await firstDrawing({ first: { status: 'failed', calls: [], error } })
    assert.equal(ended, undefined)
    assert.deepEqual(out.writes.map((write) => write.method), ['slates.applyOperations'])
    assert.equal(ran, 2)
    const said = JSON.stringify(asked[0])
    assert.match(said, /A comparison is a table/)
    assert.match(said, /Draw Compare three apartments side by side/)
    assert.doesNotMatch(said, /never draw it as notes|Make an infographic: Compare/)
  })
}
test('f: the drawing made in its place is in the plan\u2019s language too', async (t) => {
  flagOn(t)
  const German = writtenIn('German'), first = { status: 'failed', calls: [], error: REFUSED }
  const { out, asked } = await firstDrawing({ first, language: German })
  assert.equal(out.writes.length, 1)
  assert.ok(JSON.stringify(asked[0]).includes(German))
  assert.doesNotMatch(JSON.stringify((await firstDrawing({ first })).asked[0]), /Write every title, heading/)
})
test('f: an agent that asks for the infographic again is sent back, not ended', async (t) => {
  flagOn(t)
  const again = { status: 'failed', calls: [{ method: 'infographics.create', ok: false, code: 'plan_unusable' }], error: REFUSED }
  const { out, ran } = await firstDrawing({ first: { status: 'failed', calls: [], error: REFUSED }, then: [again, DREW] })
  assert.equal(out?.writes.length, 1)
  assert.equal(ran, 3)
})
// What only the person knows (own-facts.mjs): on an empty slate, planned by the start talk, it is a drawing to fill in; asked for by somebody, their question.
test('f: a first drawing that lacks what only they know is drawn to fill in; an infographic they asked for asks them for it', async (t) => {
  flagOn(t)
  const error = { code: 'needs_facts', status: 422, message: 'Which three apartments, and what do you know of each?' }, first = { status: 'failed', calls: [{ method: 'infographics.create', ok: false, code: 'needs_facts' }], error }
  const drawn = await firstDrawing({ first })
  assert.deepEqual(drawn.out?.writes?.map((write) => write.method), ['slates.applyOperations'])
  assert.match(JSON.stringify(drawn.asked[0]), /A comparison is a table.*Never write a number they did not give/)
  // (the agent that wants the infographic once more is sent back to draw)
  const again = await firstDrawing({ first, then: [first, DREW] })
  assert.equal(again.out?.writes?.length, 1)
  assert.equal(again.ran, 3)
  const theirs = await firstDrawing({ instead: false, first })
  assert.equal(theirs.out?.reply, error.message)
  assert.equal(theirs.out.own.kind, 'missing')
  assert.equal(theirs.asked.length, 0)
})
test('f: a refusal of the day\'s allowance still ends the turn, and an infographic asked for by a person is never drawn as notes', async (t) => {
  flagOn(t)
  const used = await firstDrawing({ first: { status: 'failed', calls: [], error: { code: 'ai-today', status: 429, message: 'Used up.' } } })
  assert.ok(used.error)
  assert.equal(used.asked.length, 0)
  const theirs = await firstDrawing({ instead: false, first: { status: 'failed', calls: [], error: REFUSED } })
  assert.equal(theirs.error?.code, 'plan_unusable')
  assert.equal(theirs.asked.length, 0)
})
