// G1 run 2 on TEST (2026-12-03) failed again before scoring. These tests hold the G2 fixes, with stubbed providers:
//   1. the plan request is provider-safe: no array counts on the wire (Gemini on DeepInfra refused them), and structured
//      output or the forced tool call, never both, chosen from the route's capabilities (json), never a model's name;
//   2. a plan cut off at its cap goes back once, shorter, and a plan still cut off says "The plan came back
//      incomplete", never a price or a top-up; the plan's cap is 6,000 and the run is priced from it;
//   3. an explicit ask for an infographic in Ask Slatebox is made with infographics.create, and a previewed infographic
//      counts as a change (it used to count as none, and the model drew the infographic as plain notes);
//   4. a comparison verdict about a product that no fact backs is never printed;
//   5. a provider that answered with an error status is not charged (see also pricing-fixes-ai M3);
//   6. a word wider than its column shrinks instead of being clipped ("$11.0k total");
//   7. the plan's icon words are settled to icons the page draws: the kit's and the architecture roles' Noun Project
//      icons, a stat item, bar item or step without one taking its label's.
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { readFileSync } from 'node:fs'
import { CONFIG_DEFAULTS } from '../web/app/imports/api/common/infographics/contract.mjs'
import { infographicsConfig } from '../web/app/server/infographics/config.mjs'
import { contentFrom, dropUnsourcedClaims, planRequest, planSchema, UNSOURCED_CELL, withIcons } from '../web/app/server/infographics/content.mjs'
import { EDIT_TOOL, PATCH_PROPERTIES } from '../web/app/server/infographics/edit.mjs'
import { cutOff } from '../web/app/server/infographics/answer.mjs'
import { CUT_OFF_PROBLEM, INCOMPLETE_MESSAGE, planInfographic, settlePlan } from '../web/app/server/infographics/pipeline.mjs'
import { runCalls, runEstimate } from '../web/app/server/infographics/cost.mjs'
import { actionCeilingMicros, aiPrice } from '../web/app/server/metering/prices.mjs'
import { answerShape, answersAsJson, withoutCounts } from '../web/app/server/methods/ai/answer-mode.mjs'
import { connectionRequest } from '../web/app/server/methods/ai/connection-request.mjs'
import { localWorkshopRequest } from '../web/app/server/methods/ai/workshop-provider.mjs'
import { execChat, infographicAsk, infographicCall, writesTo } from '../web/app/server/methods/ai/exec-chat.mjs'
import { fitText, FIT_FLOOR, textPart } from '../web/app/imports/api/common/infographics/components/parts.mjs'
import { lineWidth, TEXT_PAD } from '../web/app/imports/api/common/infographics/components/text.mjs'
import { DRAWN_ICONS, ICONS, iconForWords, iconKey } from '../web/app/imports/api/common/infographics/kit/index.mjs'
import { ROLE_ICONS } from '../web/app/imports/api/common/architecture/role-icons.mjs'
import { iconFor, sectionIcon } from '../web/app/imports/api/common/infographics/compile.mjs'
import { call, fakeCompiler, scriptedModel } from './infographic-fakes.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const COUNTS = /"(minItems|maxItems)"/
const FACTS = [
  { id: 'f1', text: 'Hybrid share', value: 52, unit: '%', display: '52%', source: { kind: 'url', ref: 'https://example.com/survey', title: 'Example survey' }, status: 'sourced' },
  { id: 'f2', text: 'Slatebox is free and open source', display: 'Free', source: { kind: 'person', ref: 'the person who asked', title: 'Your words' }, status: 'sourced' },
  { id: 'f3', text: 'Miro has paid plans', display: 'Paid plans', source: { kind: 'person', ref: 'the person who asked', title: 'Your words' }, status: 'sourced' },
  { id: 'f4', text: 'Miro has no agent-built boards', display: 'No', source: { kind: 'none' }, status: 'unsourced' },
]

async function stubServer(t, handler) {
  const seen = []
  const server = http.createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    seen.push({ url: req.url, body: body ? JSON.parse(body) : null })
    const answer = (status, json) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(json)) }
    handler(req, answer)
  })
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  t.after(() => server.close())
  return { base: `http://127.0.0.1:${server.address().port}/v1`, seen }
}
const PLAN = { title: 'T', keyMessage: 'K', sections: [{ id: 'hero', kind: 'hero', data: { concept: 'x' } }] }
const usage = { prompt_tokens: 5, completion_tokens: 2, total_tokens: 7 }
const jsonAnswer = { choices: [{ message: { role: 'assistant', content: JSON.stringify(PLAN) } }], usage }
const toolAnswer = { choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'plan_infographic', arguments: JSON.stringify(PLAN) } }] } }], usage }

// As req.js sends a planned request through a chosen connection: the payload's answer shape for the route, the body
// from the workshop request, then the AI SDK on the wire.
async function sendPlan(t, connection, answer) {
  const stub = await stubServer(t, (req, reply) => reply(200, answer))
  const { sdkChatRequest } = await import('../web/app/server/methods/ai/sdk-chat.cjs')
  const request = planRequest({ brief: 'Miro vs Slatebox', facts: FACTS, config: infographicsConfig({}) })
  const conn = { ...connection, baseUrl: stub.base }
  const structured = answersAsJson(conn, request)
  const payload = { prompts: request.prompts, system: request.system, ...answerShape(request, structured), answerCap: request.maxTokens }
  const via = connectionRequest(conn)
  const body = JSON.parse(localWorkshopRequest(via, payload).body)
  await sdkChatRequest({ provider: 'connection', endpoint: via.endpoint, apiKey: via.apiKey, body, functions: payload.functions, local: true })
  return { structured, sent: stub.seen[0].body }
}

// ---------- 1. the plan request on the wire ----------

test('1: the plan\'s schema and the edit tool carry no array counts; the counts are held in code', () => {
  assert.doesNotMatch(JSON.stringify(planSchema()), COUNTS)
  assert.doesNotMatch(JSON.stringify(EDIT_TOOL.parameters), COUNTS)
  assert.match(JSON.stringify(PATCH_PROPERTIES), COUNTS, 'infographics.update still checks its input\'s counts')
  assert.deepEqual(withoutCounts({ type: 'array', minItems: 2, maxItems: 3, items: [{ maxItems: 1, maxLength: 4 }] }), { type: 'array', items: [{ maxLength: 4 }] })
})

test('1: structured output or the forced tool call, never both, from the route\'s capabilities (json), never its model name', () => {
  const request = planRequest({ brief: 'x', facts: FACTS, config: infographicsConfig({}) })
  const gemini = { type: 'deepinfra', model: 'google/gemini-3.5-flash', capabilities: {} }
  assert.equal(answersAsJson(gemini, request), false, 'a route that does not say json takes the tool call')
  assert.equal(answersAsJson({ ...gemini, capabilities: { json: true } }, request), true)
  assert.equal(answersAsJson({ type: 'anthropic', model: 'm', capabilities: { json: true } }, request), false, 'Anthropic\'s protocol takes the tool call')
  assert.equal(answersAsJson({ ...gemini, capabilities: { json: true } }, { ...request, responseFormat: undefined }), false)
  const tool = answerShape(request, false)
  assert.equal(tool.responseFormat, undefined)
  assert.equal(tool.functionCall.name, 'plan_infographic')
  const json = answerShape(request, true)
  assert.equal(json.functions, undefined)
  assert.equal(json.functionCall, undefined)
  assert.equal(json.responseFormat.type, 'json_schema')
  const req = read('web/app/server/methods/ai/req.js')
  assert.match(req, /\.\.\.answerShape\(aiOpts, structured\)/)
  assert.match(req, /functions: payload\.functions, local:/, 'the SDK is given the tools only when the payload has them')
})

test('1: on the wire, an openai-chat route that takes json: response_format json_schema and no tools, no counts', async (t) => {
  const { structured, sent } = await sendPlan(t, { name: 'json-route', type: 'openai-compatible', model: 'json-model', apiKey: 'k', capabilities: { json: true } }, jsonAnswer)
  assert.equal(structured, true)
  assert.equal(sent.response_format.type, 'json_schema')
  assert.equal(sent.response_format.json_schema.name, 'plan_infographic')
  assert.equal(sent.tools, undefined)
  assert.equal(sent.tool_choice, undefined)
  assert.equal(sent.max_tokens, 6000)
  assert.doesNotMatch(JSON.stringify(sent), COUNTS)
})

test('1: on the wire, a tool-only route (DeepInfra\'s Gemini): the forced tool call and no response_format, no counts', async (t) => {
  const { structured, sent } = await sendPlan(t, { name: 'deepinfra', type: 'deepinfra', model: 'google/gemini-3.5-flash', apiKey: 'k', capabilities: {} }, toolAnswer)
  assert.equal(structured, false)
  assert.equal(sent.response_format, undefined)
  assert.equal(sent.tools.length, 1)
  assert.equal(sent.tools[0].function.name, 'plan_infographic')
  assert.deepEqual(sent.tool_choice, { type: 'function', function: { name: 'plan_infographic' } })
  assert.doesNotMatch(JSON.stringify(sent), COUNTS)
})

// ---------- 2. a plan cut off ----------

const SHEET = call('record_facts', { facts: [{ id: 'f1', text: 'Hybrid share', value: 52, unit: '%', display: '52%', source: 's1', quote: '52% hybrid' }] })
const GOOD = { title: 'Remote work', keyMessage: 'K', sections: [{ id: 'hero', kind: 'hero', data: { concept: 'a desk' } }, { id: 's', kind: 'stat', data: { items: [{ label: 'Hybrid', value: { fact: 'f1' } }] } }, { id: 'footer', kind: 'footer', data: { sources: true } }] }
// what Muse Ember sent for the bill brief: JSON that stops at the cap, mid-object
const CUT = (cap) => ({ message: { content: '{"title":"How a bill becomes law","sections":[{"id":"hero","kind":"hero","data":{"concept":"the Capi' }, json: { content: 'x' }, usage: { outputTokens: cap } })
const REQ_ABORT = { abort: true, abortMessage: 'The agent’s answer could not be used. Try again, or say it another way.', shape: true }

test('2: a cut-off plan is seen as cut off: req gave up on its JSON, it used its whole cap, or its object never closes', () => {
  assert.equal(cutOff(REQ_ABORT, 6000), true)
  assert.equal(cutOff(CUT(6000), 6000), true)
  assert.equal(cutOff({ message: { content: '{"title":"T","sections":[' }, usage: { outputTokens: 900 } }, 6000), true)
  assert.equal(cutOff(call('plan_infographic', GOOD), 6000), false)
  assert.equal(cutOff({ message: { content: JSON.stringify(GOOD) }, usage: { outputTokens: 1200 } }, 6000), false)
  assert.equal(cutOff({ abort: true, abortMessage: 'no credits' }, 6000), false, 'a refusal is not a cut-off answer')
})

test('2: a cut-off plan goes back once, shorter; still cut off, it says "The plan came back incomplete", never a price', async () => {
  const config = infographicsConfig({})
  const deps = { ...fakeCompiler(), plans: null }
  const twice = scriptedModel([SHEET, CUT(config.planMaxTokens), REQ_ABORT])
  await assert.rejects(planInfographic({ principal: { userId: 'ana' }, deps: { ...deps, ask: twice.ask }, config }, { brief: 'How a bill becomes law. 52% hybrid.' }),
    (e) => e.status === 422 && e.code === 'plan_incomplete' && e.message === INCOMPLETE_MESSAGE && !/\$|top-up|set aside|Pro/.test(e.message))
  assert.equal(twice.asked.filter((a) => a.which === 'plan').length, 3, 'the fact sheet, the plan and one repair')
  assert.match(JSON.stringify(twice.asked[2].request.prompts.at(-1)), /cut off before the JSON closed/)
  assert.ok(CUT_OFF_PROBLEM.length < 200)
  // the repair answers whole: the infographic is made
  const once = scriptedModel([SHEET, CUT(config.planMaxTokens), call('plan_infographic', GOOD), ...Array(3).fill(call('critique_infographic', { fixes: [] }))])
  const out = await planInfographic({ principal: { userId: 'ana' }, deps: { ...deps, ask: once.ask }, config }, { brief: 'Remote work. 52% hybrid.' })
  assert.equal(out.content.title, 'Remote work')
  // a refusal that is not a cut-off answer is still the refusal, as before
  const refused = scriptedModel([SHEET, { abort: true, abortMessage: 'The agent could not answer just now.' }])
  await assert.rejects(planInfographic({ principal: { userId: 'ana' }, deps: { ...deps, ask: refused.ask }, config }, { brief: 'x 52% hybrid' }), (e) => e.status === 503)
})

test('2: the plan\'s cap is 6,000 (measured plans ran to 2,855 and past 3,000); req gives an answer that is not JSON back to the pipeline at once; the run is priced from the cap', () => {
  const config = infographicsConfig({})
  assert.equal(CONFIG_DEFAULTS.planMaxTokens, 6000)
  const request = planRequest({ brief: '', facts: [], config })
  assert.equal(request.maxTokens, 6000)
  assert.equal(request.shapeRetries, 1)
  assert.deepEqual(runCalls({ config }).filter((c) => c.which === 'plan' && /plan/.test(c.step)).map((c) => c.outputTokens), [6000, 6000])
  const gemini = aiPrice('google/gemini-3.5-flash')
  const fullest = runEstimate({ sourceChars: Number.MAX_SAFE_INTEGER, prices: { plan: gemini, critique: gemini } })
  assert.ok(fullest.mostMicros <= actionCeilingMicros('infographic'), `${fullest.mostMicros} > the ceiling ${actionCeilingMicros('infographic')}`)
  // only the meter's own refusal (it carries the pay sheet) says what an infographic costs
  assert.match(read('web/app/server/infographics/meteor.js'), /error\.details\?\.pay \? costWords\(estimate, error\.details\.pay\) : ''/)
})

// ---------- 3. Ask Slatebox makes the infographic ----------

test('3: an explicit ask for an infographic is one; a change to the infographic on the slate is not', () => {
  for (const ask of ['Make an infographic on remote work in 2026 from this survey I pasted:', 'Make a comparison infographic: Miro vs Slatebox for running team workshops',
    'compare Miro vs Slatebox as an infographic', 'turn these notes into an infographic', 'An infographic about how a bill becomes law'])
    assert.equal(infographicAsk(ask), true, ask)
  for (const not of ['make the infographic\'s title shorter', 'change the infographic about sales to blue', 'draw a flowchart of our release', 'compare Miro and Slatebox in a table'])
    assert.equal(infographicAsk(not), false, not)
  assert.deepEqual(infographicCall({ shareId: 'b1', message: 'Make an infographic from https://example.com/report. Keep it short.' }),
    { shareId: 'b1', brief: 'Make an infographic from https://example.com/report. Keep it short.', urls: ['https://example.com/report'] })
  // a link in a text they pasted is not opened, unless they ask for it
  const email = '"Hi Dana, the survey is done: 62% work from home, see https://plans.example/room for more"'
  assert.equal('urls' in infographicCall({ shareId: 'b1', message: `Make an infographic from this email: ${email}` }), false)
  assert.deepEqual(infographicCall({ shareId: 'b1', message: `Read the link in this email too and make an infographic: ${email}` }).urls, ['https://plans.example/room'])
  const pasted = infographicCall({ shareId: 'b1', message: 'Make an infographic on remote work:\n\n62% work remotely.', selection: { kind: 'notes', ids: ['n1', 'n2'] } })
  assert.deepEqual(pasted, { shareId: 'b1', brief: 'Make an infographic on remote work:', text: 'Make an infographic on remote work:\n\n62% work remotely.', noteIds: ['n1', 'n2'] })
})

const MANIFEST = { methods: [], types: {}, rules: '', errorDeclaration: '' }
const previewed = (input, body) => ({ status: 'completed', calls: [], context: { writes: [{ method: 'infographics.create', input: { ...input, mode: 'preview' }, mode: 'preview', body }] } })

test('3: with infographics on, the ask is made with infographics.create before the model is asked; Keep lands the previewed look from its plan', async (t) => {
  const before = process.env.SLATEBOX_INFOGRAPHICS
  process.env.SLATEBOX_INFOGRAPHICS = '1'
  t.after(() => { if (before === undefined) delete process.env.SLATEBOX_INFOGRAPHICS; else process.env.SLATEBOX_INFOGRAPHICS = before })
  const ran = []
  const body = { planId: 'plan1', variant: { variantId: 'v2' }, operations: [{ kind: 'add_nodes', ids: ['n1'] }] }
  const out = await execChat({
    model: async () => { throw new Error('the model is not asked') }, manifest: MANIFEST, tool: {}, shareId: 'board', board: { nodes: [] },
    message: 'Make a comparison infographic: Miro vs Slatebox', history: [],
    run: async (intent, code) => { ran.push({ intent, code }); return previewed({ shareId: 'board', brief: 'Make a comparison infographic: Miro vs Slatebox' }, body) },
  })
  assert.equal(ran.length, 1)
  assert.match(ran[0].code, /^return await slatebox\.infographics\.create\(\{"shareId":"board","brief":"Make a comparison infographic: Miro vs Slatebox"\}\)$/)
  assert.deepEqual(out.writes, [{ n: 1, method: 'infographics.create', input: { shareId: 'board', planId: 'plan1', variant: 'v2' }, body }])
  // what it could not do (numbers with no source) goes to the model with the runner's words
  const turns = []
  const replied = await execChat({
    model: async ({ prompts }) => { turns.push(prompts); return { text: 'Two numbers have no source. Use them?' } }, manifest: MANIFEST, tool: {}, shareId: 'board', board: { nodes: [] },
    message: 'Make an infographic on remote work', history: [],
    run: async () => ({ status: 'failed', calls: [], error: { code: 'needs_approval', message: '2 numbers have no source.' } }),
  })
  assert.equal(replied.reply, 'Two numbers have no source. Use them?')
  assert.match(JSON.stringify(turns[0].at(-2)), /infographics\.create/)
  assert.match(JSON.stringify(turns[0].at(-1)), /2 numbers have no source/)
})

test('3: an infographic the model makes counts as a change; with infographics off the model is asked as before', async (t) => {
  const result = previewed({ shareId: 'board', brief: 'b' }, { planId: 'p9', operations: [] })
  assert.deepEqual(writesTo(result, 'board')[0].input, { shareId: 'board', planId: 'p9', variant: 'v1' })
  assert.deepEqual(writesTo(previewed({ shareId: 'other', brief: 'b' }, { planId: 'p9' }), 'board'), [], 'another slate\'s')
  const before = process.env.SLATEBOX_INFOGRAPHICS
  delete process.env.SLATEBOX_INFOGRAPHICS
  t.after(() => { if (before !== undefined) process.env.SLATEBOX_INFOGRAPHICS = before })
  let asked = 0
  const out = await execChat({ model: async () => { asked += 1; return { text: 'ok' } }, manifest: MANIFEST, tool: {}, shareId: 'board', board: { nodes: [] }, message: 'Make an infographic on remote work', history: [], run: async () => { throw new Error('not run') } })
  assert.equal(asked, 1)
  assert.equal(out.reply, 'ok')
})

// ---------- 4. claims about products ----------

const COMPARISON = {
  title: 'Miro vs Slatebox', keyMessage: 'K',
  sections: [
    { id: 'hero', kind: 'hero', data: { concept: 'two boards' } },
    { id: 'compare', kind: 'comparison', data: { columns: [{ label: 'Slatebox', highlight: true }, { label: 'Miro' }], rows: [
      { label: 'Price', cells: [{ mark: 'yes', text: 'Free', value: { fact: 'f2' } }, { mark: 'text', text: 'Paid plans', value: { fact: 'f3' } }] },
      { label: 'Agent-built boards', cells: [{ mark: 'yes' }, { mark: 'no', value: { fact: 'f4' } }] },
      { label: 'Self-hosting', cells: [{ mark: 'yes' }, { mark: 'no' }] },
    ] } },
    { id: 'footer', kind: 'footer', data: { sources: true } },
  ],
}

test('4: a comparison verdict about a product that no fact backs is never printed (G1: "Miro: No agent-built boards")', () => {
  const { content, dropped } = dropUnsourcedClaims(contentFrom(COMPARISON, FACTS))
  const rows = content.sections.find((s) => s.kind === 'comparison').data.rows
  assert.deepEqual(rows.map((r) => r.label), ['Price'], 'rows with no backed verdict are left out')
  assert.deepEqual(rows[0].cells.map((c) => c.value?.fact), ['f2', 'f3'])
  assert.deepEqual(dropped, ['Slatebox: Agent-built boards', 'Miro: Agent-built boards', 'Slatebox: Self-hosting', 'Miro: Self-hosting'])
  assert.ok(!content.facts.some((f) => f.id === 'f4'), 'the unsourced claim is not on the page\'s facts')
  assert.doesNotMatch(JSON.stringify(content), /agent-built/i)
  // a cell left without its fact in a row that keeps another is a dash
  const partial = dropUnsourcedClaims(contentFrom({ ...COMPARISON, sections: [COMPARISON.sections[0], { ...COMPARISON.sections[1], data: { ...COMPARISON.sections[1].data, rows: [{ label: 'Price', cells: [{ mark: 'yes', value: { fact: 'f2' } }, { mark: 'no' }] }] } }] }, FACTS))
  assert.deepEqual(partial.content.sections[1].data.rows[0].cells[1], UNSOURCED_CELL)
  // a person's yes to an unsourced fact backs it
  const approved = dropUnsourcedClaims(contentFrom(COMPARISON, FACTS.map((f) => (f.id === 'f4' ? { ...f, approved: true } : f))))
  assert.ok(approved.content.sections[1].data.rows.some((r) => r.label === 'Agent-built boards'))
  // settled as the pipeline settles a plan: dropped before anything is laid out, and said in what was fixed
  const settled = settlePlan(COMPARISON, FACTS, { topic: 'Miro vs Slatebox', maxSections: 8 })
  assert.doesNotMatch(JSON.stringify(settled.content.sections), /Agent-built/)
  assert.ok(settled.fixed.some((f) => /left out 4 comparison claims no source backs/.test(f)))
  // a comparison with nothing backed is left out whole, and the plan goes back for the repair
  const none = settlePlan({ ...COMPARISON, sections: [COMPARISON.sections[0], { ...COMPARISON.sections[1], data: { ...COMPARISON.sections[1].data, rows: COMPARISON.sections[1].data.rows.slice(1) } }] }, FACTS, { maxSections: 8 })
  assert.ok(!none.content.sections.some((s) => s.kind === 'comparison'))
  assert.ok(none.problems.some((p) => /no section that shows the facts/.test(p)))
})

// ---------- 6. fit text ----------

const CTX = { support: { textTransform: true, letterSpacing: true, lineHeight: true }, measureLine: lineWidth }
const HEADING = { family: 'Inter', size: 34, weight: 800, lineHeight: 1.2 }

test('6: a word wider than its column shrinks (within the floor) instead of being clipped: G1\'s "$11.0k total"', () => {
  // the G1 heading: the total in a narrow column at the stat size
  const w = 120
  const before = lineWidth('$11.0k', HEADING)
  assert.ok(before > w, `the G1 case does not fit at its size (${before} > ${w})`)
  const { style, measured } = fitText(CTX, '$11.0k total', HEADING, w)
  assert.ok(style.size < HEADING.size && style.size >= HEADING.size * FIT_FLOOR, `size ${style.size}`)
  assert.ok(measured.fits && measured.longestWord <= w, 'every word fits its column')
  const part = textPart(CTX, { slot: 'total', role: 'stat', text: '$11.0k total', style: HEADING, color: '#000000', x: 0, y: 0, w })
  assert.equal(part.note.style.fontSize, style.size)
  assert.equal(part.fitted, style.size)
  assert.equal(part.note.width, w + 2 * TEXT_PAD)
  // words that fit keep their size and wrap between words
  const fits = textPart(CTX, { slot: 'heading', role: 'title', text: '$11.0k total — Home-office spend per remote worker 2026', style: HEADING, color: '#000000', x: 0, y: 0, w: 474 })
  assert.equal(fits.note.style.fontSize, HEADING.size)
  assert.equal(fits.fitted, undefined)
  assert.ok(fits.measured.lines >= 2 && fits.measured.width <= 474)
  // never under 11
  assert.ok(fitText(CTX, 'Supercalifragilistic', { ...HEADING, size: 14 }, 20).style.size >= 11)
})

// ---------- 7. icons ----------

test('7: icons come from the kit and from the architecture roles\' Noun Project icons; the plan\'s icon words are settled to icons the page draws', () => {
  for (const [key, icon] of Object.entries(ROLE_ICONS)) if (!Object.hasOwn(ICONS, key)) assert.equal(DRAWN_ICONS[key], icon, key)
  for (const [key, icon] of Object.entries(ICONS)) assert.equal(DRAWN_ICONS[key], icon, 'the kit\'s own icon wins: ' + key)
  for (const icon of Object.values(DRAWN_ICONS)) assert.match(icon.credit.url, /^https:\/\/thenounproject\.com\//)
  assert.equal(iconKey('folder'), 'folder', 'an architecture role\'s icon')
  assert.equal(iconKey('no-such-icon-word'), null)
  assert.equal(iconForWords('Team rituals'), 'users')
  assert.equal(iconForWords('Hours of meetings per week'), 'clock')
  assert.equal(iconForWords('laws'), 'gavel')
  assert.equal(iconForWords('No change'), null, 'a common word does not stand for a phrase')
  assert.equal(iconFor('Home-office spend'), 'house')
  assert.equal(sectionIcon({ kind: 'stat', icon: 'inbox' }), 'inbox')
  assert.equal(sectionIcon({ kind: 'process', heading: 'From bill to law' }), 'gavel')
  assert.equal(sectionIcon({ kind: 'process', heading: 'Zzz' }), 'flag', 'the kind\'s icon last')
  const plan = { title: 'T', keyMessage: 'K', sections: [
    { id: 'how', kind: 'process', heading: 'Steps', icon: 'legislation', data: { steps: [{ label: 'Introduced in Congress' }, { label: 'Committee vote', icon: 'ballot' }, { label: 'Signed into law', icon: 'pen' }, { label: 'Qqq' }] } },
    { id: 'n', kind: 'stat', data: { items: [{ label: 'Hours of focus', value: { fact: 'f1' } }] } },
  ] }
  const { content, iconed } = withIcons(plan)
  // a step whose words name no icon takes its section's, else check: never an empty badge (TEST v2.10.11 assessment,
  // owner bar: a toolchain's steps were drawn as empty circles). Was [null, 'check', 'pen', null].
  assert.deepEqual(content.sections[0].data.steps.map((s) => s.icon ?? null), ['check', 'check', 'pen', 'check'])
  assert.equal(content.sections[0].icon, undefined, 'an icon word nothing stands for is left out (the heading or the kind gives one)')
  assert.equal(content.sections[1].data.items[0].icon, 'clock')
  assert.equal(iconed, 4)
  assert.ok(Object.hasOwn(DRAWN_ICONS, 'check') && Object.hasOwn(DRAWN_ICONS, 'clock'))
  // the pipeline settles them
  const settled = settlePlan({ ...plan, sections: [{ id: 'hero', kind: 'hero', data: { concept: 'x' } }, ...plan.sections] }, FACTS, { maxSections: 8 })
  assert.equal(settled.content.sections.find((s) => s.id === 'n').data.items[0].icon, 'clock')
})
