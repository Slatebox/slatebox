// The public course research is honest about the server it runs on (fix 2026-12-04, after TEST): a reply cut off by
// the token limit keeps the candidates it finished (parseCandidates, salvageJson); a model with no web search still
// tries, and when too few sources are confirmed it says this server's agent can't search the web (no_web_search)
// instead of blaming the topic (few_sources, which still applies with a web search). And the allowance tool
// (get_public_course_allowance) answers a token with the default scopes.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  BUILD_WORDS, RESEARCH_MAX_TOKENS, createPublicCourseBuilder, parseCandidates, salvageJson, searchPlanOf,
} from '../web/app/server/learn/public-builder.mjs'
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

test('the research may answer at length: its token budget fits a full candidate list', () => {
  assert.ok(RESEARCH_MAX_TOKENS >= 12000 && RESEARCH_MAX_TOKENS <= 16000)
  const glue = read('web/app/server/learn/public-builder-meteor.js')
  assert.match(glue, /maxTokens: RESEARCH_MAX_TOKENS/)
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
  assert.match(glue, /return \{ text: answer\.text, webSearch: plan\.webSearch \}/)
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
  assert.equal(error.message, NO_SEARCH)
  assert.deepEqual(error.details, { webSearch: false, confirmed: 0 })
  assert.equal(w.ai.calls.filter((c) => c.search).length, 1, 'the research was tried')
  const [row] = (await w.builder.status(guest, { draftId: started.draftId })).drafts
  assert.equal(row.stage, 'failed')
  assert.deepEqual([row.failure.code, row.failure.message], ['no_web_search', NO_SEARCH], 'get_course_build carries the same words')
  // the builder page shows the server's sentence as it is
  assert.equal(refusalWords({ error: 'no_web_search', reason: NO_SEARCH }).text, NO_SEARCH)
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
    assert.equal(error.message, BUILD_WORDS.fewSources)
  }
  assert.equal(typeof createPublicCourseBuilder, 'function')
})

test('the answer tool documents both codes, so an agent knows to pass the words on', () => {
  const answer = createAppRegistry().list().find((a) => a.id === 'courses.build.answer')
  assert.match(answer.description, /422 few_sources/)
  assert.match(answer.description, /422 no_web_search/)
})

// ---- the allowance with a new token's scopes ---------------------------------------------------------------------

test('get_public_course_allowance answers a token with the default scopes (slates:read and slates:write)', async () => {
  const developerForm = read('web/app/imports/ui/components/profile/DeveloperAccess.jsx')
  assert.match(developerForm, /React\.useState\(\['slates:read', 'slates:write'\]\)/, 'a new token in Profile → Developer starts with these')
  assert.deepEqual([...DEFAULT_SCOPES], ['slates:read', 'slates:write'])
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
