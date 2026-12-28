// The public course research is honest about the server it runs on (fix 2026-12-04, after TEST): a reply cut off by
// the token limit keeps the candidates it finished (parseCandidates, salvageJson); a model with no web search still
// tries, and when too few sources are confirmed it says this server's agent can't search the web (no_web_search)
// instead of blaming the topic (few_sources, which still applies with a web search). And the allowance tool
// (get_public_course_allowance) answers a token with the default scopes.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  BUILD_WORDS, RESEARCH_MAX_TOKENS, RESEARCH_RETRY_USES, SEARCH_USES, createPublicCourseBuilder, itemsByKind, parseCandidates, researchRequest, salvageJson, searchPlanOf,
} from '../web/app/server/learn/public-builder.mjs'
import { plainChat } from '../web/app/server/agent-reach/plain-chat.mjs'
import { promptText } from '../web/app/server/ai-control/prompts/index.mjs'
import { searchModeOf } from '../web/app/server/agent-reach/sov-core.mjs'
import { refusalWords } from '../web/app/imports/api/common/learn/course-builder-ui.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { DEFAULT_SCOPES } from '../web/app/server/oauth/core.mjs'
import { CANDIDATES, guest, world } from './public-builder-fixture.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const NO_SEARCH = "This server's agent can't search the web, so it can't research a course; an admin can connect a model with web search in AI control."

// ---- a reply cut off part way ----------------------------------------------------------------------------------------

test('a research reply cut off mid-item keeps every candidate it finished, and never half of one', () => {
  const whole = 'Here is what I found:\n```json\n' + JSON.stringify({ candidates: CANDIDATES.slice(0, 4) }, null, 2) + '\n```'
  const cutAt = whole.indexOf('history.nasa.gov') // inside the fourth candidate's url
  const out = parseCandidates(whole.slice(0, cutAt))
  assert.equal(out.length, 3, 'the three whole candidates')
  assert.deepEqual(out.map((c) => c.artifact.url), CANDIDATES.slice(0, 3).map((c) => c.artifact.url))
  assert.deepEqual(out[0].quote, { text: 'The Eagle has landed', by: 'Neil Armstrong' }, 'a whole item keeps its quote')
  // cut inside a string that holds brackets and an escaped quote: still only whole items
  const tricky = JSON.stringify({ candidates: [CANDIDATES[1], { kind: 'artifact', artifact: { title: 'A [bracket] {brace} \\"quote\\"', url: 'https://x.example.org/' } }] })
  assert.equal(parseCandidates(tricky.slice(0, tricky.indexOf('{brace}') + 3)).length, 1)
  // a bare list cut off works too
  const bare = JSON.stringify(CANDIDATES)
  assert.equal(parseCandidates(bare.slice(0, bare.indexOf('made-up.example.com'))).length, 4)
})

test('salvageJson closes what is still open after the last whole item; a whole value or nothing to keep is left alone', () => {
  assert.deepEqual(salvageJson('{"candidates":[{"a":1},{"b":2},{"c":'), { candidates: [{ a: 1 }, { b: 2 }] })
  assert.deepEqual(salvageJson('[1,2,[3,4],[5'), [1, 2, [3, 4]])
  assert.deepEqual(salvageJson('{"a":[1]} and some prose'), { a: [1] }, 'a value that closed is read as it is')
  assert.equal(salvageJson('{"candidates":[{"a":'), null, 'no whole item: nothing')
  assert.equal(salvageJson('{"a":]'), null, 'brackets that do not match: nothing')
  assert.equal(salvageJson(''), null)
  // the shallowest list wins: a whole item in a nested list does not stand in for the candidate list's items
  assert.deepEqual(salvageJson('{"candidates":[{"a":1},{"b":[{"x":1},{"y":'), { candidates: [{ a: 1 }] })
  assert.deepEqual(parseCandidates('no json here'), [])
})

test('the research may answer at length: its token budget fits a full candidate list and a reasoning model\'s thinking', () => {
  // TEST v2.10.6: Muse Ember at its default effort thought 9,400 to 9,900 tokens on the research prompt and stopped at
  // 12,000 with the list half written; a full answer at default effort is about 16,000, so the budget is 24,000
  assert.ok(RESEARCH_MAX_TOKENS >= 24000 && RESEARCH_MAX_TOKENS <= 32000)
  const glue = read('web/app/server/learn/public-builder-meteor.js')
  assert.match(glue, /maxTokens: RESEARCH_MAX_TOKENS/)
})

// ---- the regression on TEST v2.10.6: every public build failed few_sources with no candidate read ---------------------

test('the research runs at the learn binding\'s reasoning effort, and each call logs whether it was cut off and its usage', async () => {
  const glue = read('web/app/server/learn/public-builder-meteor.js')
  assert.match(glue, /const reasoningEffort = connection\.reasoningEffort \|\| null/)
  assert.match(glue, /search: plan\.search, maxUses, reasoningEffort,/)
  assert.match(glue, /\[course-research\].*incomplete=\$\{Boolean\(answer\?\.incomplete\)\}.*reasoning=/)
  assert.match(glue, /return \{ text: answer\.text, webSearch: plan\.webSearch, incomplete: Boolean\(answer\?\.incomplete\), usage:/)
  // plainChat sends it: reasoning.effort on a Responses search, reasoning_effort on a chat; none when unset
  const sent = []
  const fetchImpl = async (url, init) => { sent.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({ status: 'completed', output: [], output_text: '{}' }) } }
  const meta = { type: 'meta', baseUrl: 'https://api.meta.ai/v1', apiKey: 'not-a-key', model: 'muse-ember-1.0' }
  await plainChat({ connection: meta, system: 's', user: 'u', fetchImpl, search: 'meta-responses', reasoningEffort: 'medium' })
  await plainChat({ connection: meta, system: 's', user: 'u', fetchImpl, search: 'meta-responses' })
  await plainChat({ connection: meta, system: 's', user: 'u', fetchImpl, reasoningEffort: 'low' })
  assert.deepEqual(sent[0].reasoning, { effort: 'medium' })
  assert.equal('reasoning' in sent[1], false, 'no effort bound: the model\'s default, as before')
  assert.equal(sent[2].reasoning_effort, 'low')
})

test('a list with one item left unclosed keeps every other item (Ember\'s answer on TEST parsed to zero)', () => {
  const [a, b, c, d] = CANDIDATES.slice(0, 4).map((x) => JSON.stringify(x))
  // the second item's artifact never closes: the whole list does not parse, and salvage stops at the mismatch
  const unclosed = b.slice(0, -1)
  const text = 'Gathering sources now.Found strong candidates.{"candidates": [' + [a, unclosed, c, d].join(', ') + ']}'
  assert.throws(() => JSON.parse(text.slice(text.indexOf('{"candidates"'))))
  const out = parseCandidates(text)
  assert.deepEqual(out.map((x) => x.artifact?.url ?? x.media?.url), CANDIDATES.slice(0, 4).map((x) => x.artifact?.url ?? x.media?.url))
  // cut off part way through the last item, the unclosed one is still read and the half item is not
  const cut = text.slice(0, text.indexOf(JSON.parse(d).artifact?.url ? JSON.parse(d).artifact.url : JSON.parse(d).media.url))
  assert.equal(parseCandidates(cut).length, 3)
  assert.equal(itemsByKind('no json').length, 0)
  assert.equal(itemsByKind('{"kind": "artifact", "artifact": {"title": "x"]}').length, 0, 'brackets that do not match: left out')
})

test('an answer with no candidate in it is asked once more, simpler, before the build fails; what each call did is kept', async () => {
  const w = world()
  const real = w.ai.search
  const asked = []
  w.ai.search = async (options) => {
    asked.push(options)
    if (asked.length === 1) { w.ai.calls.push({ search: options }); return { text: 'Searching the web for sources.I have opened the pages.', webSearch: true, incomplete: true, usage: { inputTokens: 900, outputTokens: 12000, reasoningTokens: 9500 } } }
    return real(options)
  }
  const started = await w.builder.start(guest, { topic: 'The race to the Moon' })
  const out = await w.builder.answer(guest, { draftId: started.draftId, skip: true })
  assert.equal(out.stage, 'ready')
  assert.equal(asked.length, 2)
  assert.ok(!asked[0].system.includes(promptText('learn.public.research.retry')))
  assert.ok(asked[1].system.endsWith(promptText('learn.public.research.retry')))
  assert.equal(asked[1].maxUses, Math.min(SEARCH_USES[15], RESEARCH_RETRY_USES))
  // the simpler ask keeps the quality rules: four organizations, check phrases that state a fact
  assert.match(asked[1].system, /at least four different organizations/)
  assert.match(asked[1].system, /states a key fact/)
  const row = await w.drafts.findOne({ _id: started.draftId })
  assert.deepEqual(row.research.map((r) => [r.retry, r.candidates > 0, r.incomplete]), [[false, false, true], [true, true, false]])
  assert.equal(row.research[0].usage.reasoningTokens, 9500)
  assert.equal(researchRequest({ topic: 't', audience: 'new', minutes: 10, retry: true }).maxUses, Math.min(SEARCH_USES[10], RESEARCH_RETRY_USES))
})

test('two answers with no candidate: the build fails few_sources after exactly two research calls', async () => {
  const w = world()
  let calls = 0
  w.ai.search = async () => { calls += 1; return { text: 'Still thinking.', webSearch: true, incomplete: true } }
  const started = await w.builder.start(guest, { topic: 'The race to the Moon' })
  await assert.rejects(w.builder.answer(guest, { draftId: started.draftId, skip: true }), (e) => e.code === 'few_sources')
  assert.equal(calls, 2)
  const row = await w.drafts.findOne({ _id: started.draftId })
  assert.equal(row.research.length, 2)
})

// ---- which mode searched -------------------------------------------------------------------------------------------

test('search() tells the research which way it searched: an openai-compatible model with no web search is webSearch false', () => {
  const plan = (baseUrl, protocol) => searchPlanOf(searchModeOf({ baseUrl, protocol }))
  assert.deepEqual(plan('https://api.openai.com/v1', 'openai-chat'), { search: 'openai-responses', webSearch: true })
  assert.deepEqual(plan('https://api.anthropic.com/v1', 'anthropic-messages'), { search: 'anthropic-tool', webSearch: true })
  assert.deepEqual(plan('https://openrouter.ai/api/v1', 'openai-chat'), { search: 'openrouter-online', webSearch: true })
  assert.deepEqual(plan('https://api.perplexity.ai', 'openai-chat'), { search: null, webSearch: true }, 'Perplexity searches on every answer')
  assert.deepEqual(plan('https://llm.example.com/v1', 'openai-chat'), { search: null, webSearch: false }, 'an openai-compatible host has none')
  assert.deepEqual(searchPlanOf(undefined), { search: null, webSearch: false })
  const glue = read('web/app/server/learn/public-builder-meteor.js')
  assert.match(glue, /searchPlanOf\(searchModeOf\(/)
  // the answer still says which way it searched (with whether it was cut off and its usage beside it)
  assert.match(glue, /return \{ text: answer\.text, webSearch: plan\.webSearch,/)
})

// ---- too few confirmed sources -------------------------------------------------------------------------------------

const thinWorld = (answer) => {
  const w = world()
  w.ai.search = async (options) => { w.ai.calls.push({ search: options }); return answer }
  return w
}

test('no web search: the model still tries, and when too few sources hold up the build says so plainly (no_web_search)', async () => {
  assert.equal(BUILD_WORDS.noWebSearch, NO_SEARCH)
  const w = thinWorld({ text: JSON.stringify({ candidates: CANDIDATES.slice(4) }), webSearch: false })
  const started = await w.builder.start(guest, { topic: 'The race to the Moon' })
  const error = await w.builder.answer(guest, { draftId: started.draftId, skip: true }).catch((e) => e)
  assert.equal(error.code, 'no_web_search')
  assert.equal(error.status, 422)
  // (and that the build is back: nothing was made)
  const said = `${NO_SEARCH} ${BUILD_WORDS.givenBack}`
  assert.equal(error.message, said)
  assert.deepEqual(error.details, { webSearch: false, confirmed: 0 })
  assert.equal(w.ai.calls.filter((c) => c.search).length, 1, 'the research was tried')
  const [row] = (await w.builder.status(guest, { draftId: started.draftId })).drafts
  assert.equal(row.stage, 'failed')
  assert.deepEqual([row.failure.code, row.failure.message], ['no_web_search', said], 'get_course_build carries the same words')
  // the builder page shows the server's sentence as it is
  assert.equal(refusalWords({ error: 'no_web_search', reason: said }).text, said)
})

test('no web search, but the model cites real sources the checker confirms: the course is built as usual', async () => {
  const w = thinWorld({ text: JSON.stringify({ candidates: CANDIDATES }), webSearch: false })
  const started = await w.builder.start(guest, { topic: 'The race to the Moon' })
  const out = await w.builder.answer(guest, { draftId: started.draftId, skip: true })
  assert.equal(out.stage, 'ready')
})

test('with a web search, too few confirmed sources is still few_sources; a search() that does not say is read the same way', async () => {
  for (const answer of [{ text: JSON.stringify({ candidates: CANDIDATES.slice(4) }), webSearch: true }, { text: JSON.stringify({ candidates: CANDIDATES.slice(4) }) }]) {
    const w = thinWorld(answer)
    const started = await w.builder.start(guest, { topic: 'The race to the Moon' })
    const error = await w.builder.answer(guest, { draftId: started.draftId, skip: true }).catch((e) => e)
    assert.equal(error.code, 'few_sources')
    assert.equal(error.message, `${BUILD_WORDS.fewSources} ${BUILD_WORDS.givenBack}`)
  }
  assert.equal(typeof createPublicCourseBuilder, 'function')
})

test('the answer tool documents both codes, so an agent knows to pass the words on', () => {
  const answer = createAppRegistry().list().find((a) => a.id === 'courses.build.answer')
  assert.match(answer.description, /422 few_sources/)
  assert.match(answer.description, /422 no_web_search/)
})

// ---- the allowance with a new token's scopes ---------------------------------------------------------------------

test('get_public_course_allowance answers a token with the default scopes (slates:read, slates:write, slates:share)', async () => {
  const developerForm = read('web/app/imports/ui/components/profile/DeveloperAccess.jsx')
  assert.match(developerForm, /React\.useState\(\['slates:read', 'slates:write'\]\)/, 'a new token in Profile → Developer starts with these')
  assert.deepEqual([...DEFAULT_SCOPES], ['slates:read', 'slates:write', 'slates:share'])
  const today = { tier: 'member', caps: {}, buildsLeft: 2, publishesLeft: 1, busy: false, words: 'You can build 2 more courses today.' }
  const registry = createAppRegistry({ deps: { publicCourseCaps: { today: async (userId) => ({ ...today, words: `${today.words} (${userId})` }) } } })
  const action = registry.list().find((a) => a.id === 'learn.publicCourses.today')
  assert.equal(action.tool.name, 'get_public_course_allowance')
  assert.equal(action.scope, 'slates:read', 'the same scope as the course build reads (get_course_build)')
  const out = await registry.run({ kind: 'agent', userId: 'u1', tokenId: 't1', scopes: [...DEFAULT_SCOPES] }, 'learn.publicCourses.today', {})
  assert.equal(out.status, 200)
  assert.equal(out.body.words, 'You can build 2 more courses today. (u1)')
  const viaApp = await registry.run({ kind: 'agent', userId: 'u1', tokenId: 't2', oauth: true, scopes: ['slates:read'] }, 'learn.publicCourses.today', {})
  assert.equal(viaApp.body.buildsLeft, 2, 'a directory connection (slate scopes only) can read it too')
  const none = await registry.run({ kind: 'agent', userId: 'u1', tokenId: 't3', scopes: ['profile:read'] }, 'learn.publicCourses.today', {}).catch((e) => e)
  assert.equal(none.code, 'insufficient_scope', 'still a scoped read')
})
