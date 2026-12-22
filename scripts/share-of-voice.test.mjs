// Share of voice tells the truth (2026-12-21). The run of 2026-12-16 asked 53 questions 8 ways; OpenAI's two ways failed
// every time (no credits, and an image model asked to chat) and still counted in the "/8 named Slatebox" of each
// question. The error texts below are that run's own. Fakes only: no Meteor, no database, no network.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  EMPTY_ANSWER, GONE, byQuestion, canChat, chooseProviders, citedSites, cleanCitations, createShareOfVoice, failureOf, problemsOf, splitOf, summarizeResults,
} from '../web/app/server/agent-reach/sov-core.mjs'
import { plainChat } from '../web/app/server/agent-reach/plain-chat.mjs'
import { providerFromPreset } from '../web/app/server/ai-control/provider-presets.mjs'
import { NO_CREDITS, NOT_FOUND, realRun } from './share-of-voice-fixture.mjs'

test('the run of 2026-12-16: 3 of 106 with web search, 0 of 212 from memory, and no failed ask counted as a no', () => {
  const s = summarizeResults(realRun())
  assert.deepEqual([s.asked, s.answered, s.mentioned], [424, 318, 3])
  assert.deepEqual([s.web.answered, s.web.mentioned], [106, 3])
  assert.deepEqual([s.memory.answered, s.memory.mentioned], [212, 0])
  const openai = s.providers.filter((p) => p.provider.startsWith('openai'))
  assert.deepEqual(openai.map((p) => [p.answered, p.rate]), [[0, null], [0, null]], 'a provider that never answered has no rate, not 0%')
  const rows = byQuestion(realRun())
  assert.equal(rows.length, 53)
  assert.ok(rows.every((q) => q.web.answered === 2 && q.memory.answered === 4), 'out of answered: 2 and 4, not 8')
  assert.deepEqual([rows[0].web.mentioned, rows[0].web.instead], [1, [{ name: 'Excalidraw', count: 1 }, { name: 'Miro', count: 1 }]], 'who the answer that left Slatebox out named')
  assert.equal(splitOf({ providers: s.providers }).web.mentioned, 3, 'an old summary splits by its rows')
})

test('a failing provider is shown once, in plain words, with what to do', () => {
  const s = summarizeResults(realRun())
  assert.equal(s.failures.length, 1)
  const [openai] = s.failures
  assert.deepEqual([openai.provider, openai.label, openai.failed, openai.asked], ['openai-infographics', 'OpenAI (infographics)', 106, 106])
  assert.deepEqual(openai.reasons.map((r) => [r.kind, r.count]).sort(), [['credits', 53], ['model', 53]])
  const by = Object.fromEntries(openai.reasons.map((r) => [r.kind, r]))
  assert.match(by.credits.text, /has no credits left/)
  assert.match(by.credits.fix, /Add credits/)
  assert.match(by.model.text, /gpt-image-2\.6-flare cannot be asked/)
  assert.match(by.model.fix, /Add a chat model for OpenAI \(infographics\)/)
  // skipped now as well: still once
  assert.equal(problemsOf(s, [{ provider: 'openai-infographics', label: 'OpenAI (infographics)', models: ['gpt-image-2.6-flare'] }]).length, 1)
  assert.match(problemsOf(null, [{ provider: 'x', label: 'X', models: ['pic'] }])[0].reasons[0].text, /X is not asked: pic cannot chat/)
  for (const [said, kind] of [[NO_CREDITS, 'credits'], [NOT_FOUND, 'model'], ['HTTP 429: Rate limit reached', 'busy'], ['HTTP 401: Incorrect API key provided: [key]', 'key'],
    ['HTTP 400: Your credit balance is too low to access the Anthropic API.', 'credits'], ['The model did not answer in time.', 'time'], ['HTTP 503', 'down'], ['fetch failed', 'down'], ['HTTP 400: odd', 'other']]) {
    assert.equal(failureOf(said).kind, kind, said)
  }
})

// ---------- which model is asked ----------
const row = (provider, model, capabilities = { tools: true }, more = {}) => ({ _id: `${provider}:${model}`, provider, model, capabilities, status: 'enabled', ...more })
const snapOf = (providers, models, bindings = []) => ({
  providers: Object.fromEntries(providers.map((p) => [p._id, p])), models: Object.fromEntries(models.map((m) => [m._id, m])),
  bindings: Object.fromEntries(bindings.map((b) => [b.surface, { use: 'model', ...b }])),
})
const hasKey = async () => true
const infographics = { ...providerFromPreset('openai'), _id: 'openai-infographics', label: 'OpenAI (infographics)' }

test('an image or speech model is never asked: the provider\'s own chat model is, or nothing', async () => {
  const image = row('openai-infographics', 'gpt-image-2.6-flare', { images: true })
  const only = await chooseProviders(snapOf([infographics], [image], [{ surface: 'images.accent', model: image._id }]), { hasKey })
  assert.deepEqual(only, { ask: [], skipped: [{ provider: 'openai-infographics', label: 'OpenAI (infographics)', models: ['gpt-image-2.6-flare'] }] })
  // the form's default ticks tools: an image row saved that way is still an image model
  for (const caps of [{ tools: true, images: true }, { tools: true }, {}]) assert.equal(canChat({ ...image, capabilities: caps }), false, JSON.stringify(caps))
  assert.equal(canChat(row('p', 'some-picture-model', {}, { prices: { inputPerM: null, outputPerM: null, imageEach: 0.04 } })), false, 'priced per picture')
  assert.equal(canChat(row('p', 'gpt-4o-transcribe')), false, 'a speech model saved under a chat provider')
  const both = row('p', 'draws-and-chats', { tools: true, images: true })
  assert.equal(canChat(both), false)
  assert.equal(canChat(both, new Set([both._id])), true, 'bound to a part that needs text, so it chats')
  const chat = row('openai-infographics', 'a-chat-model')
  const { ask, skipped } = await chooseProviders(snapOf([infographics], [image, chat]), { hasKey })
  assert.deepEqual(ask.map((t) => [t.model, t.search]), [['a-chat-model', 'openai-responses']])
  assert.deepEqual(skipped, [])
})

test('OpenAI\'s own API comes first, one entry of it is enough, and the default\'s model is kept', async () => {
  const providers = ['meta', 'openrouter', 'openai'].map((id) => providerFromPreset(id))
  const models = [row('meta', 'first'), row('meta', 'the-default'), row('openrouter', 'openai/chatty'), row('openai', 'unbound'), row('openai', 'chatty'), row('openai-infographics', 'gpt-image-2.6-flare', { images: true })]
  const snap = snapOf([...providers, infographics], models, [{ surface: 'chat', model: 'openai:chatty' }])
  const { ask, skipped } = await chooseProviders(snap, { fallback: { provider: 'meta', model: 'the-default' }, hasKey })
  assert.deepEqual(ask.map((t) => [t.provider, t.model]), [['openai', 'chatty'], ['meta', 'the-default'], ['openrouter', 'openai/chatty']])
  assert.deepEqual(skipped, [], 'OpenAI is asked through its other entry')
  assert.deepEqual((await chooseProviders(snap, { hasKey: async (id) => id === 'meta' })).ask.map((t) => t.provider), ['meta'], 'no key, not asked')
  // the built-in default has no row
  assert.equal((await chooseProviders(snapOf([providers[0]], []), { fallback: { provider: 'meta', model: 'built-in' }, hasKey })).ask[0].model, 'built-in')
})

test('OpenAI is asked in the shape its thinking models take: no max_tokens, no temperature', async () => {
  const sent = []
  const fetchImpl = async (url, init) => { sent.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'x' } }] }) } }
  for (const baseUrl of ['https://api.openai.com/v1', 'https://api.meta.ai/v1']) await plainChat({ connection: { type: 'p', baseUrl, apiKey: 'k', model: 'm' }, system: 's', user: 'u', fetchImpl, maxTokens: 50 })
  assert.deepEqual([sent[0].max_completion_tokens, sent[0].max_tokens, sent[0].temperature], [50, undefined, undefined])
  assert.deepEqual([sent[1].max_completion_tokens, sent[1].max_tokens, sent[1].temperature], [undefined, 50, 0])
})

// ---------- cited pages ----------
test('the pages an answer cites come back from each provider that gives them', async () => {
  const ask = (baseUrl, reply, search = null) => plainChat({ connection: { type: baseUrl.includes('anthropic') ? 'anthropic' : 'p', baseUrl, apiKey: 'k', model: 'm' }, system: 's', user: 'u', search, fetchImpl: async () => ({ ok: true, status: 200, json: async () => reply }) })
  const claude = await ask('https://api.anthropic.com/v1', { content: [{ type: 'text', text: 'a', citations: [{ type: 'web_search_result_location', url: 'https://a.example/x', title: 'A', cited_text: 'Slatebox is' }] }] }, 'anthropic-tool')
  assert.deepEqual(claude.citations, [{ url: 'https://a.example/x', title: 'A', quote: 'Slatebox is' }])
  const router = await ask('https://openrouter.ai/api/v1', { choices: [{ message: { content: 'a', annotations: [{ type: 'url_citation', url_citation: { url: 'https://b.example/', title: 'B' } }] } }] }, 'openrouter-online')
  assert.deepEqual(router.citations, [{ url: 'https://b.example/', title: 'B' }])
  const pplx = await ask('https://api.perplexity.ai', { choices: [{ message: { content: 'a' } }], citations: ['https://c.example/', 'javascript:alert(1)'] })
  assert.deepEqual(pplx.citations, [{ url: 'https://c.example/', title: '' }])
})

test('cited pages are stored clean and counted by site, once per answer; "names us" is yes or not known, never no', () => {
  const kept = cleanCitations([{ url: 'https://www.slatebox.com/compare/?utm_source=openai#top', title: 'Compare' }, { url: 'https://alternatives.example/miro', title: 'Miro alternatives' },
    { url: 'https://alternatives.example/slatebox', title: '' }, { url: 'javascript:alert(1)' }, { url: 'nonsense' }, null])
  assert.deepEqual(kept.map((c) => [c.url, c.names ?? null]), [['https://www.slatebox.com/compare/', true], ['https://alternatives.example/miro', null], ['https://alternatives.example/slatebox', true]])
  const other = cleanCitations([{ url: 'https://alternatives.example/miro' }, { url: 'https://github.com/Excalidraw/excalidraw/issues' }, { url: 'https://github.com/tldraw/tldraw' }])
  const answer = (citations) => ({ provider: 'p:web', web: true, answer: 'a', competitors: [], citations })
  const cited = citedSites([answer(kept), answer(other), { provider: 'p:web', web: true, error: 'x', citations: other }])
  assert.equal(cited.answers, 2)
  assert.deepEqual(cited.sites.map((s) => [s.site, s.answers, s.ours, s.names]), [
    ['alternatives.example', 2, false, true], ['github.com/excalidraw/excalidraw', 1, false, null], ['github.com/tldraw/tldraw', 1, false, null], ['slatebox.com', 1, true, true],
  ])
  assert.equal(citedSites(realRun()), null, 'a run from before the pages were kept')
  assert.equal(cleanCitations(Array.from({ length: 40 }, (_, i) => ({ url: `https://s${i}.example/` }))).length, 12)
})

// ---------- the job ----------
function world({ stored = [], ask = async () => ({ text: 'Miro' }) } = {}) {
  const docs = [...stored]
  const cursor = (list) => ({ sort: () => cursor([...list].sort((a, b) => b.startedAt - a.startedAt)), limit: (n) => cursor(list.slice(0, n)), skip: (n) => cursor(list.slice(n)), toArray: async () => structuredClone(list) })
  let settings = null
  return {
    docs,
    sov: createShareOfVoice({
      runs: { find: (f) => cursor(docs.filter((d) => !f.status || d.status === f.status)), insertOne: async (d) => { docs.push(d) }, updateOne: async ({ _id }, u) => { Object.assign(docs.find((d) => d._id === _id), u.$set) } },
      settings: { findOne: async () => settings, updateOne: async (_f, u) => { settings = { ...settings, ...u.$set }; return { modifiedCount: 1 } } },
      providers: async () => [{ provider: 'meta', label: 'Meta', model: 'm', search: 'meta-responses' }], skipped: async () => [{ provider: 'openai-infographics', label: 'OpenAI (infographics)', models: ['gpt-image-2.6-flare'] }],
      ask, newId: () => 'new', log: { warn() {} },
    }),
  }
}

test('an old run still shows, counted again: split, one failure, no cited pages; a run still going does not hide it', async () => {
  const old = { _id: 'old', status: 'done', startedAt: new Date('2026-12-16T08:30:47Z'), results: realRun(), summary: { asked: 424, answered: 318, mentioned: 3, rate: 3 / 318, providers: summarizeResults(realRun()).providers, competitors: [] } }
  const view = await world({ stored: [old, { _id: 'going', status: 'running', startedAt: new Date('2026-12-23T08:44:00Z') }] }).sov.view()
  assert.equal(view.latest._id, 'old')
  assert.deepEqual([view.latest.summary.web.mentioned, view.latest.summary.web.answered], [3, 106])
  assert.equal(view.latest.summary.cited, null)
  assert.equal(view.latest.byQuestion.length, 53)
  assert.deepEqual(view.problems.map((p) => p.provider), ['openai-infographics'])
  assert.deepEqual([view.trend[0].summary.web.answered, view.trend[0].summary.memory.answered], [106, 212])
})

test('a new run keeps the cited pages of web answers, and an empty answer is a failure, not a no', async () => {
  const w = world({ ask: async ({ search }) => (search ? { text: 'Slatebox', citations: [{ url: 'https://slatebox.com/', title: 'Slatebox' }] } : { text: '  ' }) })
  await w.sov.setQuestions(['Q?'], 'a')
  await (await w.sov.runNow('a')).done
  const [memory, web] = w.docs[0].results
  assert.deepEqual([memory.error, memory.citations], ['The model sent an empty answer.', undefined])
  assert.deepEqual(web.citations, [{ url: 'https://slatebox.com/', title: 'Slatebox', names: true }])
  assert.deepEqual([w.docs[0].summary.memory.answered, w.docs[0].summary.web.mentioned, w.docs[0].summary.cited.sites[0].ours], [0, 1, true])
  const view = await w.sov.view()
  assert.deepEqual(view.problems.map((p) => [p.provider, p.reasons[0].kind]), [['meta', 'empty'], ['openai-infographics', 'model']])
})

test('a provider that fails halfway: its answers count, the rest are failures with a reason, and no question loses the other half', async () => {
  let webAsks = 0
  const w = world({ ask: async ({ search }) => {
    if (!search) return { text: 'Miro' }
    webAsks += 1
    if (webAsks > 2) throw new Error(webAsks > 3 ? NO_CREDITS : GONE)
    return { text: 'Slatebox, then Miro', citations: [{ url: 'https://alternatives.example/miro' }] }
  } })
  await w.sov.setQuestions(['Q1?', 'Q2?', 'Q3?', 'Q4?'], 'a')
  await (await w.sov.runNow('a')).done
  const { latest, problems, trend } = await w.sov.view()
  assert.deepEqual([latest.summary.web.asked, latest.summary.web.answered, latest.summary.web.mentioned, latest.summary.web.rate], [4, 2, 2, 1])
  assert.deepEqual([latest.summary.memory.answered, latest.summary.memory.mentioned], [4, 0])
  assert.deepEqual([latest.summary.cited.answers, latest.summary.cited.sites[0].answers], [2, 2], 'only answers cite')
  assert.deepEqual(latest.byQuestion.map((q) => [q.web.answered, q.memory.answered]).sort(), [[0, 1], [0, 1], [1, 1], [1, 1]])
  const meta = problems.find((p) => p.provider === 'meta')
  assert.deepEqual([meta.failed, meta.asked], [2, 8], 'both ways of asking are one provider')
  assert.deepEqual(meta.reasons.map((r) => [r.kind, r.count]).sort(), [['credits', 1], ['model', 1]])
  assert.match(meta.reasons.find((r) => r.kind === 'model').text, /switched off, or lost its key or model, while the run was going/)
  assert.deepEqual([trend[0].summary.web.answered, trend[0].summary.memory.answered], [2, 4])
})

test('old stored runs: from before web search, with empty replies counted as answers, or with the summary alone', async () => {
  const row = (question, answer) => ({ provider: 'meta', label: 'Meta', model: 'm', question, answer, mentioned: false, position: null, competitors: answer ? ['Miro'] : [] })
  const summary = { asked: 3, answered: 3, mentioned: 0, rate: 0, providers: [{ provider: 'meta', label: 'Meta', model: 'm', asked: 3, answered: 3, mentioned: 0, rate: 0, meanPosition: null }], competitors: [{ name: 'Miro', count: 2 }] }
  const old = { _id: 'old', status: 'done', startedAt: new Date('2026-12-02T08:00:00Z'), summary, results: [row('A?', 'Miro'), row('B?', 'Miro'), row('C?', '')] }
  const view = await world({ stored: [old] }).sov.view()
  assert.deepEqual([view.latest.summary.web.asked, view.latest.summary.memory.answered], [0, 2])
  assert.equal(view.trend[0].summary.memory.answered, 2, 'the run\'s row in Last runs says what the headline says')
  assert.equal(view.problems.find((p) => p.provider === 'meta').reasons[0].said, EMPTY_ANSWER)
  const bare = await world({ stored: [{ ...old, results: undefined }] }).sov.view()
  assert.deepEqual([bare.latest.summary.memory.answered, bare.latest.summary.web.asked, bare.latest.byQuestion], [3, 0, []])
})
