// Web search on Meta's Model API (fix 2026-12-04): course research falls back to Muse Ember, and Meta's OpenAI-compatible
// Responses endpoint (https://api.meta.ai/v1/responses) has the web_search tool for Muse Ember, Spark and Wonder at $2.50
// per 1,000 searches. sov-core searchModeOf names it 'meta-responses'; plain-chat.mjs sends it with tools
// [{ type: 'web_search' }], reads the text, the url_citation annotations and the searches it ran; the meter prices each
// search (metering/prices.mjs WEB_SEARCH_PRICES), so a build's ledger counts them. The reply is a fixture shaped on the
// one the owner recorded (scripts/fixtures/meta-responses-web-search.json); scripts/meta-web-search-smoke.mjs is the
// live check, outside the suite. Fakes only: no network, no key.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SEARCH_MODES, anthropicSearches, plainChat, responsesCitations, responsesSearches, responsesText, searchLimitLine } from '../web/app/server/agent-reach/plain-chat.mjs'
import { expandTargets, searchModeOf } from '../web/app/server/agent-reach/sov-core.mjs'
import { PROVIDER_PRESETS } from '../web/app/server/ai-control/provider-presets.mjs'
import { RESEARCH_MAX_TOKENS, SEARCH_USES, parseCandidates, researchRequest, researchUsageOf, searchPlanOf } from '../web/app/server/learn/public-builder.mjs'
import { WEB_SEARCH_PRICES, aiCostMicros, webSearchCostMicros, webSearchPrice } from '../web/app/server/metering/prices.mjs'
import { CANDIDATES, guest, world } from './public-builder-fixture.mjs'

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'))
const REPLY = fixture('meta-responses-web-search.json')
const CUT = fixture('meta-responses-web-search-incomplete.json')
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const META = Object.freeze({ type: 'meta', baseUrl: 'https://api.meta.ai/v1', apiKey: 'meta-test-key-not-real', model: 'muse-ember-1.0' })

const recorder = (json, { status = 200 } = {}) => {
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({ url, headers: init.headers, body: JSON.parse(init.body) })
    return { ok: status < 400, status, json: async () => json }
  }
  return { calls, fetchImpl }
}

// ---- which providers search --------------------------------------------------------------------------------------

test('the Meta preset searches the web through its Responses endpoint; an unknown openai-compatible host still does not', () => {
  assert.ok(SEARCH_MODES.includes('meta-responses'))
  assert.equal(searchModeOf({ protocol: PROVIDER_PRESETS.meta.protocol, baseUrl: PROVIDER_PRESETS.meta.baseUrl }), 'meta-responses')
  assert.equal(searchModeOf({ protocol: 'openai-chat', baseUrl: 'https://api.meta.ai/v1' }), 'meta-responses')
  assert.equal(searchModeOf({ protocol: 'anthropic-messages', baseUrl: 'https://api.meta.ai/v1' }), null, 'only its OpenAI-compatible protocol')
  assert.equal(searchModeOf({ protocol: 'openai-chat', baseUrl: 'https://meta.ai.example.com/v1' }), null, 'by exact host, never a lookalike')
  assert.equal(searchModeOf({ protocol: 'openai-chat', baseUrl: 'https://llm.example.com/v1' }), null)
  assert.deepEqual(searchPlanOf(searchModeOf(PROVIDER_PRESETS.meta)), { search: 'meta-responses', webSearch: true })
  assert.deepEqual(searchPlanOf(searchModeOf({ protocol: 'openai-chat', baseUrl: 'https://llm.example.com/v1' })), { search: null, webSearch: false }, 'no_web_search stays for a provider without one')
})

// ---- the request ---------------------------------------------------------------------------------------------------

test('the request: POST /v1/responses with web_search, the key only in its bearer header, the search limit in the instructions', async () => {
  const { calls, fetchImpl } = recorder(REPLY)
  await plainChat({ connection: META, system: 'Find sources.', user: 'The race to the Moon', fetchImpl, search: 'meta-responses', maxUses: 8, maxTokens: RESEARCH_MAX_TOKENS })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://api.meta.ai/v1/responses')
  assert.equal(calls[0].headers.Authorization, `Bearer ${META.apiKey}`)
  assert.deepEqual(calls[0].body, {
    model: 'muse-ember-1.0',
    instructions: `Find sources.\n\n${searchLimitLine(8)}`,
    input: 'The race to the Moon',
    tools: [{ type: 'web_search' }],
    max_output_tokens: RESEARCH_MAX_TOKENS,
  })
  assert.equal(searchLimitLine(8), 'Run at most 8 web searches for this answer.')
  assert.equal(searchLimitLine(1), 'Run at most 1 web search for this answer.')
  assert.ok(!JSON.stringify(calls[0].body).includes(META.apiKey), 'the key is never in the body')
  // no limit asked: the instructions as given; a limit that is not a whole positive number is not sent
  for (const maxUses of [null, 0, -2, 2.5]) {
    const again = recorder(REPLY)
    await plainChat({ connection: META, system: 'sys', user: 'q', fetchImpl: again.fetchImpl, search: 'meta-responses', maxUses })
    assert.equal(again.calls[0].body.instructions, 'sys', String(maxUses))
    assert.deepEqual(Object.keys(again.calls[0].body).sort(), ['input', 'instructions', 'max_output_tokens', 'model', 'tools'])
  }
})

test('without a search mode Meta is asked as an OpenAI-compatible chat, as before', async () => {
  const { calls, fetchImpl } = recorder({ choices: [{ message: { content: 'plain' } }] })
  const out = await plainChat({ connection: META, system: 's', user: 'u', fetchImpl })
  assert.equal(calls[0].url, 'https://api.meta.ai/v1/chat/completions')
  assert.equal(out.text, 'plain')
  assert.deepEqual(out, { text: 'plain', usage: null }, 'a chat reply has no searches to report')
})

// ---- the reply -------------------------------------------------------------------------------------------------------

test('the reply (fixture): the message text, each cited page once, the searches it ran, its usage', async () => {
  const { fetchImpl } = recorder(REPLY)
  const out = await plainChat({ connection: META, system: 's', user: 'u', fetchImpl, search: 'meta-responses' })
  assert.equal(out.text, REPLY.output.find((i) => i.type === 'message').content[0].text)
  assert.equal(out.searches, 3)
  assert.equal(out.incomplete, false)
  assert.deepEqual(out.citations.map((c) => c.url), [
    'https://www.nasa.gov/apollo-11', 'https://en.wikipedia.org/wiki/Apollo_program', 'https://airandspace.si.edu/saturn-v', 'https://history.nasa.gov/sputnik',
  ], 'the page cited twice is listed once')
  assert.equal(out.citations[0].title, 'Apollo 11 Mission Overview - NASA')
  assert.deepEqual(out.usage, REPLY.usage)
  // the research reads real candidates from it
  const candidates = parseCandidates(out.text)
  assert.equal(candidates.length, 4)
  assert.deepEqual(candidates.map((c) => c.artifact.url), CANDIDATES.slice(0, 4).map((c) => c.artifact.url))
})

test('the parsers, on their own: OpenAI\'s and Meta\'s shapes alike, odd items ignored', () => {
  assert.equal(responsesSearches(REPLY), 3)
  assert.equal(responsesCitations(REPLY).length, 4)
  assert.equal(responsesText(REPLY), REPLY.output[3].content[0].text)
  const odd = { output: [
    { type: 'web_search_call' }, null, { type: 'reasoning' },
    { type: 'message', content: [{ type: 'output_text', text: 'a', annotations: [{ type: 'url_citation', url: 'javascript:alert(1)' }, { type: 'file_citation', url: 'https://x.example.org/' }, { type: 'url_citation', url: 'https://ok.example.org/p' }, null] }, { type: 'refusal' }] },
  ] }
  assert.equal(responsesSearches(odd), 1)
  assert.deepEqual(responsesCitations(odd), [{ url: 'https://ok.example.org/p', title: '' }], 'only http(s) url citations')
  assert.deepEqual([responsesCitations(null), responsesSearches(null), responsesCitations({ output: 'x' })], [[], 0, []])
})

test('a reply cut off at the token limit (fixture, max_output_tokens 400): incomplete, no text, the search still counted', async () => {
  const { fetchImpl } = recorder(CUT)
  const out = await plainChat({ connection: META, system: 's', user: 'u', fetchImpl, search: 'meta-responses' })
  assert.deepEqual([out.text, out.searches, out.incomplete, out.citations], ['', 1, true, []])
  assert.ok(RESEARCH_MAX_TOKENS >= 12000, 'the research asks for room to write after it searches')
})

test('an error from Meta never carries the key', async () => {
  const { fetchImpl } = recorder({ error: { message: `Invalid API key provided: ${META.apiKey}` } }, { status: 401 })
  const error = await plainChat({ connection: META, system: 's', user: 'u', fetchImpl, search: 'meta-responses' }).catch((e) => e)
  assert.match(error.message, /^HTTP 401/)
  assert.ok(!error.message.includes(META.apiKey))
})

// ---- the meter -------------------------------------------------------------------------------------------------------

test('each search is priced at $2.50 per 1,000 (2,500 micro-dollars) and added to the call\'s tokens', () => {
  assert.deepEqual(WEB_SEARCH_PRICES.map((r) => [r.model, r.perThousand]), [['muse-ember-1.0', 2.5], ['muse-spark-1.3', 2.5]])
  for (const row of WEB_SEARCH_PRICES) {
    assert.match(row.source, /^https:\/\/dev\.meta\.ai\//)
    assert.match(row.read, /^\d{4}-\d{2}-\d{2}$/)
  }
  assert.equal(webSearchCostMicros(1, 'muse-ember-1.0'), 2500)
  assert.equal(webSearchCostMicros(10, 'muse-ember-1.0'), 25000)
  assert.deepEqual([webSearchCostMicros(0, 'muse-ember-1.0'), webSearchCostMicros(undefined, 'x'), webSearchCostMicros(-3, 'x')], [0, 0, 0])
  assert.equal(webSearchPrice('someone/new-model').perThousand, Math.max(...WEB_SEARCH_PRICES.map((r) => r.perThousand)), 'an unknown model searching is priced at the dearest row')
  const tokens = aiCostMicros({ model: 'muse-ember-1.0', usage: { inputTokens: 1840, outputTokens: 2210 } }).costMicros
  const withSearches = aiCostMicros({ model: 'muse-ember-1.0', usage: { inputTokens: 1840, outputTokens: 2210, webSearches: 3 } })
  assert.equal(withSearches.costMicros, tokens + 7500)
  assert.equal(withSearches.source, 'table')
})

test('the research charges its searches: researchUsageOf carries webSearches to the meter, and the glue charges with it', () => {
  const usage = researchUsageOf({ usage: REPLY.usage, searches: 3 })
  assert.deepEqual(usage, { inputTokens: 1840, outputTokens: 2210, totalTokens: 4050, webSearches: 3 })
  assert.equal(aiCostMicros({ model: 'muse-ember-1.0', usage }).costMicros, aiCostMicros({ model: 'muse-ember-1.0', usage: { inputTokens: 1840, outputTokens: 2210 } }).costMicros + 7500)
  assert.deepEqual(researchUsageOf({ usage: null, searches: 2 }), { inputTokens: 0, outputTokens: 0, totalTokens: 0, webSearches: 2 }, 'searches with no token counts are still charged')
  assert.deepEqual(researchUsageOf({ usage: { prompt_tokens: 10, completion_tokens: 5 } }), { inputTokens: 10, outputTokens: 5, totalTokens: 15 }, 'no searches: the tokens as before')
  assert.equal(researchUsageOf({ usage: null }), null)
  const glue = read('web/app/server/learn/public-builder-meteor.js')
  assert.match(glue, /const usage = researchUsageOf\(answer\)/)
  assert.match(glue, /chargeProviderCall\(\{ ref: `course_research_\$\{Random\.id\(\)\}`, provider: chosen\.provider \|\| connection\.type, model: connection\.model, usage,/)
  assert.match(glue, /maxTokens: RESEARCH_MAX_TOKENS/)
})

// ---- course research on Muse Ember -----------------------------------------------------------------------------------

test('course research on muse-ember-1.0 searches the web and builds from the confirmed sources', async () => {
  const w = world()
  const asked = []
  w.ai.search = async (options) => {
    w.ai.calls.push({ search: options })
    const plan = searchPlanOf(searchModeOf({ baseUrl: META.baseUrl, protocol: 'openai-chat' }))
    const { calls, fetchImpl } = recorder(REPLY)
    const answer = await plainChat({ connection: META, system: options.system, user: options.user, fetchImpl, maxTokens: RESEARCH_MAX_TOKENS, search: plan.search, maxUses: options.maxUses })
    asked.push(calls[0])
    return { text: answer.text, webSearch: plan.webSearch }
  }
  const started = await w.builder.start(guest, { topic: 'The race to the Moon' })
  const out = await w.builder.answer(guest, { draftId: started.draftId, skip: true })
  assert.equal(out.stage, 'ready')
  assert.equal(asked.length, 1)
  assert.equal(asked[0].url, 'https://api.meta.ai/v1/responses')
  assert.deepEqual(asked[0].body.tools, [{ type: 'web_search' }])
  assert.equal(asked[0].body.max_output_tokens, RESEARCH_MAX_TOKENS)
  assert.ok(asked[0].body.instructions.endsWith(searchLimitLine(SEARCH_USES[15])), 'the 15-minute course asks for at most 8 searches')
  assert.equal(researchRequest({ topic: 't', audience: 'new', minutes: 15 }).maxUses, SEARCH_USES[15])
})

// ---- share of voice ----------------------------------------------------------------------------------------------------

test('share of voice asks Meta a second time with web search, under its own switches, with room to answer', () => {
  const targets = expandTargets([{ provider: 'meta', label: 'Meta (Muse)', model: 'muse-ember-1.0', search: searchModeOf(PROVIDER_PRESETS.meta) }])
  assert.deepEqual(targets.map((t) => [t.label, t.search ?? null]), [['Meta (Muse)', null], ['Meta (Muse) with web search', 'meta-responses']])
  const off = expandTargets([{ provider: 'meta', label: 'Meta (Muse)', model: 'muse-ember-1.0', search: 'meta-responses' }], { web: false })
  assert.equal(off.length, 1, 'SLATEBOX_SHARE_OF_VOICE_WEB=off leaves the plain ask only')
  const glue = read('web/app/server/agent-reach/sov-meteor.js')
  assert.match(glue, /const webSearchOn = \(\) => !\/\^off\$\/i\.test\(String\(process\.env\.SLATEBOX_SHARE_OF_VOICE_WEB/)
  assert.match(glue, /maxTokens: search \? SEARCH_MAX_TOKENS : 1200/)
  assert.match(glue, /const SEARCH_MAX_TOKENS = 4000/)
})

// posture 2026-12-11, edges B17: Anthropic-provider research ran web searches the meter never counted (searches was
// set only for a Responses reply), so those builds under-metered their search fees.
test('an Anthropic web search reply carries its searches to the meter', async () => {
  const reply = { content: [{ type: 'server_tool_use' }, { type: 'web_search_tool_result', content: [] }, { type: 'text', text: 'Sources: ...' }],
    usage: { input_tokens: 1200, output_tokens: 300, server_tool_use: { web_search_requests: 4 } } }
  assert.equal(anthropicSearches(reply), 4)
  assert.equal(anthropicSearches({ usage: { input_tokens: 1 } }), 0)
  assert.equal(anthropicSearches(null), 0)
  const { fetchImpl } = recorder(reply)
  const out = await plainChat({ connection: { type: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', apiKey: 'anthropic-test-key-not-real', model: 'c' }, system: 's', user: 'u', fetchImpl, search: 'anthropic-tool', maxUses: 6 })
  assert.equal(out.searches, 4)
  assert.deepEqual(researchUsageOf(out), { inputTokens: 1200, outputTokens: 300, totalTokens: 1500, webSearches: 4 })
  // the usage alone (a caller that kept only it) is read the same way
  assert.deepEqual(researchUsageOf({ usage: reply.usage }), { inputTokens: 1200, outputTokens: 300, totalTokens: 1500, webSearches: 4 })
  // a reply with no search: no searches key, the tokens as before
  const plain = await plainChat({ connection: { type: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', apiKey: 'anthropic-test-key-not-real', model: 'c' }, system: 's', user: 'u', fetchImpl: recorder({ content: [{ type: 'text', text: 'hi' }], usage: { input_tokens: 3, output_tokens: 1 } }).fetchImpl })
  assert.equal('searches' in plain, false)
})
