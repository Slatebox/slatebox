import './pay-sheet-render-hooks.mjs'
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { citedSites, createShareOfVoice, summarizeResults } from '../web/app/server/agent-reach/sov-core.mjs'
import { realRun } from './share-of-voice-fixture.mjs'

// Admin › Overview › Share of voice, rendered (the app's own card, React and MUI, in jsdom) on what the server's view()
// answers for the run of 2026-12-16: 3 of 106 with web search leads, 0 of 212 from memory beside it, OpenAI's failure
// once with what to do, no "/8", who was named instead per question, and the sites cited once a run keeps them.

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/admin', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'CustomEvent']) {
  Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true })
}
dom.window.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = dom.window.matchMedia
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { default: ShareOfVoiceCard } = await import('../web/app/imports/ui/pages/admin/ShareOfVoiceCard.jsx')

async function viewOf(results) {
  const doc = { _id: 'r', status: 'done', startedAt: new Date('2026-12-16T18:30:00Z'), results, summary: summarizeResults(results) }
  const cursor = { sort: () => cursor, limit: () => cursor, toArray: async () => [structuredClone(doc)] }
  return createShareOfVoice({ runs: { find: () => cursor }, settings: { findOne: async () => null }, providers: async () => [{ provider: 'meta', label: 'Meta (Muse)', model: 'm' }], ask: async () => ({}), newId: () => 'x' }).view()
}
let root = null
async function show(results) {
  const view = await viewOf(results)
  globalThis.__paySheetTest = { settings: {}, call: async () => view }
  if (root) await act(async () => root.unmount())
  root = createRoot(document.getElementById('root'))
  await act(async () => root.render(React.createElement(ShareOfVoiceCard)))
  await act(() => new Promise((r) => setTimeout(r, 10)))
}
after(async () => { await act(async () => root.unmount()); dom.window.close() })
const all = (sel) => [...document.querySelectorAll(sel)]
const text = (sel) => document.querySelector(sel)?.textContent ?? null

test('the run of 2026-12-16: web search leads, named out of answered, the failing provider once with what to do', async () => {
  await show(realRun())
  const halves = all('[data-sov-half]')
  assert.deepEqual(halves.map((n) => n.dataset.sovHalf), ['With web search', 'From memory'])
  assert.match(halves[0].textContent, /2\.8%3 of 106 answers named Slatebox/)
  assert.match(halves[1].textContent, /0%0 of 212 answers named Slatebox/)
  const card = text('[data-admin-card]')
  assert.match(card, /106 of 424 asks got no answer and are not counted/)
  assert.doesNotMatch(card, /\/8/)
  assert.equal(all('[data-sov-problem]').length, 1)
  const problem = text('[data-sov-problem]')
  for (const words of [/OpenAI \(infographics\): 106 of 106 asks got no answer/, /has no credits left/, /Add credits/, /gpt-image-2\.6-flare cannot be asked/, /Add a chat model/]) assert.match(problem, words)
  const first = all('[data-sov-question]')[0].querySelector('summary').textContent
  assert.match(first, /With web search: 1 of 2 named Slatebox\. Named instead: Excalidraw 1, Miro 1/)
  assert.match(first, /From memory: 0 of 4 named Slatebox\. Named instead: Excalidraw 4, Miro 4/)
  assert.match(card, /did not keep the pages its answers cite/)
  assert.match(text('[data-sov-trend]'), /3 of 1060 of 212/)
})

test('a run that kept its cited pages lists the sites, and whether each names Slatebox', async () => {
  const results = realRun().map((r) => (r.web && !r.error ? { ...r, citations: [{ url: 'https://alternatives.example/miro', title: 'Miro alternatives' }, ...(r.mentioned ? [{ url: 'https://slatebox.com/', title: 'Slatebox', names: true }] : [])] } : r))
  assert.equal(citedSites(results).answers, 106)
  await show(results)
  assert.deepEqual(all('[data-sov-site]').map((n) => n.textContent), ['alternatives.example106 · not known', 'slatebox.com3 · our page'])
  assert.equal(document.querySelector('[data-sov-site] a').rel, 'noopener noreferrer nofollow')
})

test('a provider that failed halfway shows its answers and its failure; a run from before web search still draws', async () => {
  const half = realRun().map((r, i) => (r.provider === 'anthropic:web' && i % 2 ? { ...r, answer: undefined, mentioned: false, competitors: [], error: 'HTTP 503' } : r))
  const left = half.filter((r) => r.provider === 'anthropic:web' && !r.error).length
  await show(half)
  assert.match(text('[data-sov-half="With web search"]'), new RegExp(`of ${53 + left} answers named Slatebox`))
  assert.match(text('[data-sov-problem="anthropic"]'), new RegExp(`Anthropic: ${53 - left} of 106 asks got no answer`))
  assert.match(text('[data-admin-card]'), new RegExp(`of ${left}`))
  await show(realRun().filter((r) => !r.web && !r.error))
  assert.match(text('[data-sov-half="With web search"]'), /Not asked in this run/)
  assert.match(text('[data-sov-half="From memory"]'), /0 of 212/)
  assert.equal(all('[data-sov-problem]').length, 0)
})
