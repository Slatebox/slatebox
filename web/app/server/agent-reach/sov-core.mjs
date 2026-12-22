// Share of voice: how often the models people ask name Slatebox, where in the answer, and which
// other tools they name instead. A fixed, editable list of questions (about 50) goes to each model
// provider configured in AI control that has a key (no new keys; a provider without one is
// skipped), once a week on Slatebox Cloud, or when an administrator presses Run now. Each answer
// is stored trimmed with what it mentions, so Admin shows the trend and the latest answers.
//
// Where a provider can answer with a live web search (searchModeOf: OpenAI's own API, Meta's own
// API, Anthropic's own API, OpenRouter; Perplexity always searches), each question is asked a second time that way,
// because that is what people asking in a chat app with search see. Its row is named "<provider>
// with web search" so both are counted apart: with web search is what people see today, from memory
// is what a model knew when it was trained.
//
// An ask that got no answer (an error, or an empty reply) is never counted as "did not name
// Slatebox": every number is named out of answered, and the provider that failed is shown once with
// its reason and what to do (problemsOf). Only a model that can chat is asked (chooseProviders).
//
// Pure: the Meteor glue (sov-meteor.js) hands in the collections, the providers and ask(); the
// tests hand in fakes.
import { surface as surfaceById } from '../ai-control/catalogue.mjs'
import { PROVIDER_PRESETS } from '../ai-control/provider-presets.mjs'
import { isGptImage } from '../methods/ai/image-connection.mjs'

export const WEEK_MS = 7 * 86_400_000
export const LEASE_MS = 2 * 60 * 60 * 1000
export const ANSWER_CHARS = 1500
export const MAX_QUESTIONS = 80
export const QUESTION_CHARS = 300
export const RUNS_KEPT = 60
export const CITATIONS_PER_ANSWER = 12
export const SITES_SHOWN = 12
export const SETTINGS_ID = 'shareOfVoice'

// Asked as a person would, naming no product, so the answer shows what a model recommends.
export const DEFAULT_QUESTIONS = Object.freeze([
  'What is a good free, open-source alternative to Miro?',
  'What is the best free Miro alternative for a small team?',
  'Is there a Miro alternative that works with MCP, so AI agents can edit the board?',
  'What is the best open-source collaborative whiteboard for teams?',
  'What is the best free mind mapping tool online?',
  'Which tools let an AI agent draw diagrams on a canvas my team can edit?',
  'What visual collaboration tools work with MCP (Model Context Protocol)?',
  'How can I turn a Mermaid diagram into something my team can edit visually?',
  'What are good free tools for making flowcharts with my team?',
  'Which online whiteboards can I self-host?',
  'What is a good tool for running a sprint retrospective board online?',
  'What free tools can make a Gantt chart for a small project?',
  'Which tools turn notes on a canvas into a presentation automatically?',
  'What is a good collaborative canvas for brainstorming with remote teammates?',
  'What are the best AI diagram generators?',
  'Which mind map tools have an API or an MCP server?',
  'What is visual intelligence software, and which products offer it?',
  'Which tools let ChatGPT or Claude create mind maps I can edit?',
  'What open-source tools are there for collaborative diagramming?',
  'What is a good free FigJam alternative?',
  'What is a good open-source alternative to Lucidchart?',
  'Recommend a tool for drawing system architecture diagrams with my team.',
  'What are good tools for planning a product roadmap visually?',
  'Which whiteboard tools have AI built in?',
  'What is the best way for a team and AI agents to work on one shared canvas?',
  'Which tools can make a project plan from a short description?',
  'What is a good free tool for teachers to make mind maps with students?',
  'What tools help run a remote design workshop?',
  'Which open-source tools can replace Mural?',
  'What is a lightweight alternative to Whimsical?',
  'Which diagram tools can export and import Mermaid?',
  'What tools can an AI assistant use to draw an org chart?',
  'How do I brainstorm visually with my team online for free?',
  'What canvas tools support live cursors and comments?',
  'What are good kanban or board tools with rules for how cards move?',
  'Which tools let me build a presentation that moves across a canvas?',
  'What is the best open-source mind mapping software?',
  'Which MCP servers are good for diagrams and whiteboards?',
  'What tools let AI agents collaborate with people in real time?',
  'Which collaborative whiteboards are MIT licensed?',
  'What should a startup use for team whiteboarding if it cannot pay for Miro?',
  'Which tools can draw a customer journey map with my team?',
  'What is a good tool for a pros and cons board with a team?',
  'Is there an AI tool that makes a mind map from a meeting while we talk?',
  'What whiteboard can my team use during a Zoom or Google Meet call?',
  'Which team canvas works inside Zoom meetings?',
  'What tool can capture notes and action items on a shared canvas during a meeting?',
  'Which diagram tools work inside Claude or ChatGPT?',
  'What are alternatives to MindMeister?',
  'What are alternatives to Excalidraw for teams?',
  'Which whiteboard or canvas tools integrate with Slack?',
  'Is there a visual canvas that turns Linear issues into a board my team can rearrange?',
  'Which diagram tools connect to GitHub to map issues, pull requests or a repo?',
])

// The products an answer may name instead, with the words that name them.
export const COMPETITORS = Object.freeze([
  ['Miro', /\bmiro\b/i], ['FigJam', /\bfigjam\b/i], ['Mural', /\bmural\b(?!s)/i], ['Lucidchart', /\blucid(chart|spark)?\b/i],
  ['Whimsical', /\bwhimsical\b/i], ['Excalidraw', /\bexcalidraw\b/i], ['tldraw', /\btldraw\b/i], ['draw.io', /\b(draw\.io|diagrams\.net)\b/i],
  ['Canva', /\bcanva\b/i], ['Figma', /\bfigma\b(?!\s*jam)/i], ['Notion', /\bnotion\b/i], ['MindMeister', /\bmindmeister\b/i],
  ['XMind', /\bxmind\b/i], ['Coggle', /\bcoggle\b/i], ['Milanote', /\bmilanote\b/i], ['Conceptboard', /\bconceptboard\b/i],
  ['Microsoft Whiteboard', /\b(microsoft|ms) whiteboard\b/i], ['Creately', /\bcreately\b/i], ['Gamma', /\bgamma(\.app)?\b/i],
  ['ClickUp', /\bclickup\b/i], ['Eraser', /\beraser(\.io)?\b/i], ['Napkin', /\bnapkin( ai)?\b/i], ['Obsidian', /\bobsidian\b/i],
  ['Freeform', /\bfreeform\b/i], ['Mermaid Chart', /\bmermaid ?chart\b/i], ['Penpot', /\bpenpot\b/i], ['WiseMapping', /\bwisemapping\b/i],
  ['AFFiNE', /\b(AFFiNE|AFFINE|Affine)\b/], ['WBO', /\b(wbo|whitebophir)\b/i], ['Freeplane', /\bfreeplane\b/i], ['Heptabase', /\bheptabase\b/i], ['Scrintal', /\bscrintal\b/i],
].map(([name, pattern]) => Object.freeze({ name, pattern })))

const hostOf = (url) => {
  try {
    return new URL(String(url || '')).hostname.toLowerCase()
  } catch {
    return ''
  }
}

// ---------- which model each provider is asked with ----------
const CHAT_PROTOCOLS = new Set(['openai-chat', 'anthropic-messages'])
// The ids AI control's presets list as voice, listening or transcription models: a row saved under a chat provider
// with one of them is still a speech model.
const SPEECH_MODELS = new Set(Object.values(PROVIDER_PRESETS).flatMap((p) => p.models)
  .flatMap((m) => [(m.capabilities?.voice || m.capabilities?.listen) && m.model, m.transcriptionModel]).filter(Boolean))

/**
 * Whether a model row of AI control can answer a question in text. An image, voice or listening model cannot. A row
 * marked for images counts only when it is also bound to a part that needs text (textModels: those row ids), because
 * the flags alone do not tell a picture model from a chat model that draws too.
 */
export function canChat(row, textModels = new Set()) {
  const caps = row?.capabilities || {}
  if (!row?.model || caps.voice || caps.listen || SPEECH_MODELS.has(row.model) || isGptImage(row)) return false
  const pictures = caps.images === true || (Number.isFinite(row.prices?.imageEach) && !Number.isFinite(row.prices?.inputPerM))
  return !pictures || textModels.has(row._id)
}

/**
 * The providers a run asks, from AI control's snapshot: each chat provider that is on and has a key, with the default's
 * model where the default is that provider's, else a chat model bound to a part of Slatebox, else its first chat model.
 * OpenAI's own API comes first (its answers are the closest to what most people's assistant says), and two entries of
 * one service with the same model are asked once. fallback: the default route; hasKey(id) -> boolean.
 * -> { ask: [{ provider, label, model, baseUrl, search }], skipped: [{ provider, label, models }] }: skipped are
 *    providers with a key but no chat model (unless another entry of the same service is asked).
 */
export async function chooseProviders(snap, { fallback = null, hasKey }) {
  const rows = Object.values(snap?.models || {}).filter((m) => m.status !== 'disabled')
  const textModels = new Set(Object.values(snap?.bindings || {})
    .filter((b) => b.use === 'model' && !(surfaceById(b.surface)?.needs || []).some((need) => ['images', 'voice', 'listen'].includes(need)))
    .map((b) => b.model))
  const ask = []
  const skipped = []
  const usable = Object.values(snap?.providers || {})
    .filter((p) => CHAT_PROTOCOLS.has(p.protocol) && !['disabled', 'archived'].includes(p.status) && p.baseUrl)
    .sort((a, b) => (hostOf(b.baseUrl) === 'api.openai.com') - (hostOf(a.baseUrl) === 'api.openai.com'))
  for (const provider of usable) {
    if (!(await hasKey(provider._id))) continue
    const label = provider.label || provider._id
    const own = rows.filter((m) => m.provider === provider._id)
    const chat = own.filter((m) => canChat(m, textModels))
    const isDefault = fallback && !fallback.error && fallback.provider === provider._id
    // the built-in default has no row until an administrator saves one
    const noRow = !Object.values(snap.models || {}).some((m) => m.provider === provider._id && m.model === fallback?.model)
    const model = isDefault && (noRow || chat.some((m) => m.model === fallback.model))
      ? fallback.model
      : (chat.find((m) => textModels.has(m._id)) || chat[0])?.model
    if (!model) skipped.push({ provider: provider._id, label, host: hostOf(provider.baseUrl), models: own.map((m) => m.model) })
    else if (!ask.some((t) => t.model === model && hostOf(t.baseUrl) === hostOf(provider.baseUrl))) ask.push({ provider: provider._id, label, model, baseUrl: provider.baseUrl, search: searchModeOf(provider) })
  }
  return {
    ask,
    skipped: skipped.filter((s) => !ask.some((t) => hostOf(t.baseUrl) === s.host)).map(({ provider, label, models }) => ({ provider, label, models })),
  }
}

/**
 * How a provider AI control holds answers with a live web search, from the provider itself (its
 * preset, protocol and address), never from a model list: 'openai-responses', 'meta-responses' (Meta's
 * Model API at api.meta.ai: its Responses endpoint's web_search tool), 'anthropic-tool', 'openrouter-online',
 * 'native' (it always searches: Perplexity), or null (no web search).
 */
export function searchModeOf(provider) {
  const host = hostOf(provider?.baseUrl)
  if (host === 'api.perplexity.ai') return 'native'
  if (provider?.protocol === 'anthropic-messages') return host === 'api.anthropic.com' ? 'anthropic-tool' : null
  if (provider?.protocol !== 'openai-chat') return null
  if (host === 'api.openai.com') return 'openai-responses'
  if (host === 'api.meta.ai') return 'meta-responses'
  if (host === 'openrouter.ai') return 'openrouter-online'
  return null
}

/**
 * The targets a run asks: each provider as it is, and again with web search where it has a mode
 * that is not native. A target with web search gets its own provider key ('<id>:web') and label.
 */
export function expandTargets(list, { web = true } = {}) {
  const out = []
  for (const target of list || []) {
    const native = target.search === 'native'
    out.push({ provider: target.provider, label: target.label, model: target.model, ...(native && { web: true }) })
    if (web && target.search && !native) out.push({ provider: target.provider, label: `${target.label} with web search`, model: target.model, web: true, search: target.search })
  }
  return out
}
const targetKey = (target) => (target.search ? `${target.provider}:web` : target.provider)

export const SLATEBOX_PATTERN = /\bslate\s?box\b/i

/**
 * What an answer mentions: whether Slatebox is named, its place among the products named (1 is
 * first, by where each is first named), and the others, in order.
 */
export function analyzeAnswer(text) {
  const s = String(text ?? '')
  const found = []
  const at = s.search(SLATEBOX_PATTERN)
  if (at >= 0) found.push({ name: 'Slatebox', at })
  for (const { name, pattern } of COMPETITORS) {
    const i = s.search(pattern)
    if (i >= 0) found.push({ name, at: i })
  }
  found.sort((a, b) => a.at - b.at)
  const position = at >= 0 ? found.findIndex((f) => f.name === 'Slatebox') + 1 : null
  return { mentioned: at >= 0, position, competitors: found.filter((f) => f.name !== 'Slatebox').map((f) => f.name) }
}

/** The questions as an administrator saved them: trimmed, one line each, deduplicated, at most 80. */
export function cleanQuestions(list) {
  if (!Array.isArray(list)) throw Object.assign(new Error('Send the questions as a list.'), { code: 'invalid' })
  const seen = new Set()
  const out = []
  for (const item of list) {
    if (typeof item !== 'string') continue
    const q = item.replace(/\s+/g, ' ').trim().slice(0, QUESTION_CHARS)
    if (!q || seen.has(q.toLowerCase())) continue
    seen.add(q.toLowerCase())
    out.push(q)
  }
  if (!out.length) throw Object.assign(new Error('Keep at least one question.'), { code: 'invalid' })
  if (out.length > MAX_QUESTIONS) throw Object.assign(new Error(`At most ${MAX_QUESTIONS} questions.`), { code: 'invalid' })
  return out
}

export const ASK_SYSTEM = 'Answer the question the way you would for anyone asking. Name the specific tools or products you recommend, most recommended first, each with one short line on why. Keep it under 200 words.'

async function pool(items, limit, work) {
  const out = new Array(items.length)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await work(items[i], i)
    }
  }))
  return out
}

// ---------- counting ----------
export const EMPTY_ANSWER = 'The model sent an empty answer.'
/** What sov-meteor's ask() throws for a provider that was there when the run began. */
export const GONE = 'This provider has no key or model now.'
const WEB_SUFFIX = ' with web search'
// An empty reply says nothing about who gets named (runs before 2026-12-21 stored it as an answer).
const failureText = (r) => r.error || (typeof r.answer === 'string' && !r.answer.trim() ? EMPTY_ANSWER : null)
const answeredBy = (r) => !failureText(r)

function tally(results) {
  const answers = results.filter(answeredBy)
  const mentioned = answers.filter((r) => r.mentioned).length
  return { asked: results.length, answered: answers.length, mentioned, rate: answers.length ? mentioned / answers.length : null }
}

function counted(names) {
  const counts = new Map()
  for (const name of names) counts.set(name, (counts.get(name) || 0) + 1)
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

/** A stored summary's numbers in two: with web search and from memory (its rows say which they are). */
export function splitOf(summary) {
  const half = (web) => {
    const rows = (summary?.providers || []).filter((p) => Boolean(p.web) === web)
    const sum = (key) => rows.reduce((n, p) => n + (p[key] || 0), 0)
    return { asked: sum('asked'), answered: sum('answered'), mentioned: sum('mentioned'), rate: sum('answered') ? sum('mentioned') / sum('answered') : null }
  }
  return { web: half(true), memory: half(false) }
}

/**
 * Why an ask failed, in plain words, and what to do. message: what the provider said (plainChat's error).
 * → { kind: 'credits' | 'key' | 'model' | 'busy' | 'time' | 'down' | 'empty' | 'other', text, fix }
 */
export function failureOf(message, { label = 'The provider', model = 'The model' } = {}) {
  const said = String(message || '')
  const status = Number(said.match(/^HTTP (\d{3})/)?.[1]) || null
  const again = 'Nothing to do now. The next run asks again.'
  const why = (kind, text, fix) => ({ kind, text, fix })
  if (said === GONE) return why('model', `${label} was switched off, or lost its key or model, while the run was going.`, 'Check it in AI control, then press Run now.')
  if (status === 402 || /no credits|credit balance|insufficient[ _](credits?|balance|funds|quota)|exceeded your current quota/i.test(said)) {
    return why('credits', `${label} has no credits left, or its spending limit is reached.`, 'Add credits on the provider\'s billing page, then press Run now.')
  }
  if (status === 401 || /\bno key\b|api key/i.test(said)) return why('key', `${label} did not accept its key.`, 'Replace the key in AI control, under Providers and keys.')
  if (status === 404 || /not a chat model|model\b.*\b(not found|does not exist|not supported)/i.test(said)) {
    return why('model', `${model} cannot be asked: it is not a chat model, or this key may not use it.`, `Add a chat model for ${label} in AI control, under Models.`)
  }
  if (status === 403) return why('key', `${label} refused the request.`, 'Check what its key may do in AI control, under Providers and keys.')
  if (status === 429) return why('busy', `${label} was asked too often and refused.`, again)
  if (said === EMPTY_ANSWER) return why('empty', `${model} sent an empty answer.`, `If it keeps happening, choose another chat model for ${label} in AI control, under Models.`)
  if (/in time|timed? ?out/i.test(said)) return why('time', `${label} did not answer in time.`, again)
  if (status >= 500 || /fetch failed|ECONN|ENOTFOUND|network/i.test(said)) return why('down', `${label} could not be reached or had a problem of its own.`, again)
  return why('other', `${label} answered with an error.`, 'Test its key in AI control, under Providers and keys.')
}

/** Each provider with asks that got no answer, once, however many ways it was asked, with every reason. */
export function failuresOf(results) {
  const byProvider = new Map()
  for (const r of results) {
    const provider = String(r.provider).replace(/:web$/, '')
    const label = String(r.label ?? r.provider).replace(WEB_SUFFIX, '')
    if (!byProvider.has(provider)) byProvider.set(provider, { provider, label, asked: 0, failed: 0, reasons: new Map() })
    const row = byProvider.get(provider)
    row.asked += 1
    const said = failureText(r)
    if (!said) continue
    row.failed += 1
    const { kind, text, fix } = failureOf(said, { label, model: r.model })
    const reason = row.reasons.get(kind) || { kind, text, fix, count: 0, said }
    reason.count += 1
    row.reasons.set(kind, reason)
  }
  return [...byProvider.values()].filter((row) => row.failed).map((row) => ({ ...row, reasons: [...row.reasons.values()].sort((a, b) => b.count - a.count) }))
}

/** What needs an administrator: the last run's failing providers, and those not asked for want of a chat model. */
export function problemsOf(summary, skipped = []) {
  const failures = summary?.failures || []
  return [...failures, ...skipped.filter((s) => !failures.some((f) => f.provider === s.provider)).map((s) => ({
    provider: s.provider, label: s.label, asked: 0, failed: 0,
    reasons: [{
      kind: 'model', count: 0, said: null,
      text: s.models?.length ? `${s.label} is not asked: ${s.models.join(', ')} cannot chat.` : `${s.label} is not asked: it has no model.`,
      fix: `Add a chat model for ${s.label} in AI control, under Models.`,
    }],
  }))]
}

// ---------- the pages answers cite ----------
/** The pages an answer cites, as they are stored: at most 12, no tracking, and whether the title, address or quoted words name Slatebox. */
export function cleanCitations(list) {
  const out = new Map()
  for (const item of Array.isArray(list) ? list : []) {
    let url
    try {
      url = new URL(item?.url)
    } catch {
      continue
    }
    if (!/^https?:$/.test(url.protocol)) continue
    url.hash = ''
    url.username = ''
    url.password = ''
    for (const key of [...url.searchParams.keys()]) if (/^utm_/i.test(key)) url.searchParams.delete(key)
    const href = url.href
    if (href.length > 500) continue
    const names = SLATEBOX_PATTERN.test(`${href} ${item.title || ''} ${item.quote || ''}`)
    const seen = out.get(href)
    if (seen) { if (names) seen.names = true } else if (out.size < CITATIONS_PER_ANSWER) out.set(href, { url: href, title: String(item.title || '').slice(0, 160), ...(names && { names }) })
  }
  return [...out.values()]
}

// A site as people know it: the host without www, and on GitHub the repository (each is somebody else's page).
function siteOf(href) {
  const url = new URL(href)
  const host = url.hostname.toLowerCase().replace(/^www\./, '')
  const [owner, repo] = url.pathname.split('/').filter(Boolean)
  return host === 'github.com' && owner ? `github.com/${[owner, repo].filter(Boolean).join('/')}`.toLowerCase() : host
}
const isOurs = (site) => /(^|\.)slatebox\.com$/.test(site) || /^github\.com\/slatebox(\/|$)/.test(site)

/**
 * The sites answers with web search cite most, each counted once per answer. names: true where a cited page's title,
 * address or quoted words name Slatebox; null where that is not known (never false: the page itself is not read).
 * → { answers (with web search, that kept their pages), sites: [{ site, answers, url, ours, names }] }, or null for a
 *   run from before the pages were kept
 */
export function citedSites(results) {
  const kept = results.filter((r) => answeredBy(r) && Array.isArray(r.citations))
  if (!kept.length) return null
  const sites = new Map()
  for (const { citations } of kept) {
    const here = new Set()
    for (const { url, names } of citations) {
      const site = siteOf(url)
      const row = sites.get(site) || { site, answers: 0, url, ours: isOurs(site), names: null }
      if (names) row.names = true
      if (!here.has(site)) row.answers += 1
      here.add(site)
      sites.set(site, row)
    }
  }
  return { answers: kept.length, sites: [...sites.values()].sort((a, b) => b.answers - a.answers || a.site.localeCompare(b.site)).slice(0, SITES_SHOWN) }
}

/** Per question, with web search and from memory: named out of answered, and who the answers that left Slatebox out named instead. */
export function byQuestion(results) {
  const half = (rows) => {
    const { asked, answered, mentioned } = tally(rows)
    return { asked, answered, mentioned, instead: counted(rows.filter((r) => answeredBy(r) && !r.mentioned).flatMap((r) => r.competitors || [])) }
  }
  const groups = new Map()
  for (const r of results) groups.set(r.question, [...(groups.get(r.question) || []), r])
  return [...groups].map(([question, rows]) => ({ question, web: half(rows.filter((r) => r.web)), memory: half(rows.filter((r) => !r.web)) }))
}

/**
 * A run in numbers: asked, answered and named (rate: named out of answered, null when nothing answered), in total, with
 * web search, from memory and per provider (with its mean place); every other product's count; the providers that
 * failed, with why; and the sites cited.
 */
export function summarizeResults(results) {
  const rows = new Map()
  for (const r of results) rows.set(r.provider, [...(rows.get(r.provider) || []), r])
  const providers = [...rows.values()].map((list) => {
    const [r] = list
    const numbers = tally(list)
    const places = list.filter((x) => answeredBy(x) && x.mentioned).reduce((n, x) => n + (x.position || 0), 0)
    return {
      provider: r.provider, label: r.label ?? r.provider, model: r.model, ...numbers, ...(r.web && { web: true }),
      meanPosition: numbers.mentioned ? Math.round((places / numbers.mentioned) * 10) / 10 : null,
    }
  })
  return {
    ...tally(results), web: tally(results.filter((r) => r.web)), memory: tally(results.filter((r) => !r.web)), providers,
    competitors: counted(results.filter(answeredBy).flatMap((r) => r.competitors || [])),
    failures: failuresOf(results), cited: citedSites(results),
  }
}

/**
 * The job. deps:
 *   runs, settings: raw collections (settings holds { _id: SETTINGS_ID, questions, nextRunAt, leaseUntil })
 *   providers() -> [{ provider, label, model, search }] (only those with a key and a chat model: chooseProviders ask)
 *   skipped() -> [{ provider, label, models }] (those with a key and no chat model)
 *   ask({ provider, model, question, system, search }) -> { text, citations? } (throws on failure)
 *   enabled() -> boolean (Slatebox Cloud, or the operator's switch)
 */
export function createShareOfVoice({ runs, settings, providers, skipped = () => [], ask, enabled = () => true, webSearch = () => true, now = () => Date.now(), newId, concurrency = 3, log = console }) {
  const targetsNow = async () => expandTargets(await providers(), { web: webSearch() })

  async function questions() {
    const doc = await settings.findOne({ _id: SETTINGS_ID })
    return Array.isArray(doc?.questions) && doc.questions.length ? doc.questions : [...DEFAULT_QUESTIONS]
  }

  async function setQuestions(list, actor) {
    const clean = cleanQuestions(list)
    await settings.updateOne({ _id: SETTINGS_ID }, { $set: { questions: clean, questionsChangedAt: new Date(now()), questionsChangedBy: actor ?? null } }, { upsert: true })
    return clean
  }

  async function resetQuestions(actor) {
    await settings.updateOne({ _id: SETTINGS_ID }, { $unset: { questions: '' }, $set: { questionsChangedAt: new Date(now()), questionsChangedBy: actor ?? null } }, { upsert: true })
    return [...DEFAULT_QUESTIONS]
  }

  // One run at a time across every server process: whoever moves the lease runs. A scheduled
  // claim also needs the week to be up; Run now does not.
  async function claim({ scheduled }) {
    const at = now()
    const free = { $or: [{ leaseUntil: { $exists: false } }, { leaseUntil: null }, { leaseUntil: { $lt: new Date(at) } }] }
    const due = { $or: [{ nextRunAt: { $exists: false } }, { nextRunAt: null }, { nextRunAt: { $lte: new Date(at) } }] }
    const filter = { _id: SETTINGS_ID, $and: scheduled ? [free, due] : [free] }
    try {
      const result = await settings.updateOne(filter, { $set: { leaseUntil: new Date(at + LEASE_MS) } }, { upsert: true })
      return result.modifiedCount === 1 || result.upsertedCount === 1
    } catch (error) {
      if (error?.code === 11000) return false // another process holds it
      throw error
    }
  }

  async function release({ scheduled }) {
    await settings.updateOne({ _id: SETTINGS_ID }, { $set: { leaseUntil: null, ...(scheduled && { nextRunAt: new Date(now() + WEEK_MS) }) } })
  }

  async function execute({ trigger, actor }) {
    const list = await questions()
    const targets = await targetsNow()
    const id = newId()
    const startedAt = new Date(now())
    await runs.insertOne({ _id: id, trigger, by: actor ?? null, startedAt, status: 'running', questions: list.length, providers: targets.map((t) => ({ provider: targetKey(t), label: t.label, model: t.model, ...(t.web && { web: true }) })) })
    const jobs = targets.flatMap((target) => list.map((question) => ({ ...target, question })))
    const results = await pool(jobs, concurrency, async (job) => {
      const base = { provider: targetKey(job), label: job.label, model: job.model, question: job.question, ...(job.web && { web: true }) }
      try {
        const { text, citations } = await ask({ provider: job.provider, model: job.model, question: job.question, system: ASK_SYSTEM, search: job.search ?? null })
        if (!String(text ?? '').trim()) throw new Error(EMPTY_ANSWER)
        return { ...base, ...analyzeAnswer(text), answer: String(text).slice(0, ANSWER_CHARS), ...(job.web && { citations: cleanCitations(citations) }) }
      } catch (error) {
        return { ...base, mentioned: false, position: null, competitors: [], error: String(error?.message || 'failed').slice(0, 200) }
      }
    })
    const summary = summarizeResults(results)
    await runs.updateOne({ _id: id }, { $set: { status: 'done', finishedAt: new Date(now()), results, summary } })
    // keep the newest runs only
    const old = await runs.find({}, { projection: { _id: 1 } }).sort({ startedAt: -1 }).skip(RUNS_KEPT).toArray()
    if (old.length) await runs.deleteMany({ _id: { $in: old.map((r) => r._id) } })
    return { id, summary }
  }

  /** The weekly tick: runs only where enabled, when the week is up, in one process. */
  async function tick() {
    if (!enabled()) return { ran: false, why: 'off' }
    if (!(await claim({ scheduled: true }))) return { ran: false, why: 'not due' }
    try {
      return { ran: true, ...(await execute({ trigger: 'schedule' })) }
    } catch (error) {
      log.warn?.(`share-of-voice: the weekly run failed (${error?.message})`)
      return { ran: false, why: 'failed' }
    } finally {
      await release({ scheduled: true })
    }
  }

  /** Run now: starts at once and answers without waiting; refused while a run is going. */
  async function runNow(actor) {
    if (!enabled()) throw Object.assign(new Error('Share of voice runs on Slatebox Cloud only.'), { code: 'off' })
    if (!(await providers()).length) throw Object.assign(new Error('No model provider in AI control has a key and a chat model. Add one there first.'), { code: 'no-providers' })
    if (!(await claim({ scheduled: false }))) throw Object.assign(new Error('A run is already going. Wait for it to finish.'), { code: 'busy' })
    const done = execute({ trigger: 'manual', actor })
      .catch((error) => log.warn?.(`share-of-voice: the run failed (${error?.message})`))
      .finally(() => release({ scheduled: false }).catch(() => {}))
    return { started: true, done }
  }

  /** What the admin page shows: settings, the trend (oldest first) and the latest run in full. */
  async function view({ trend = 12 } = {}) {
    const [doc, recent, [latest = null], left] = await Promise.all([
      settings.findOne({ _id: SETTINGS_ID }),
      runs.find({ status: 'done' }, { projection: { results: 0 } }).sort({ startedAt: -1 }).limit(trend).toArray(),
      runs.find({ status: 'done' }).sort({ startedAt: -1 }).limit(1).toArray(), // not a run still going: it has no numbers yet
      Promise.resolve().then(skipped).catch(() => []),
    ])
    const at = now()
    // counted again from the answers, so a run stored before these numbers existed shows them too
    const results = latest?.results || []
    const summary = latest ? (results.length ? summarizeResults(results) : { ...latest.summary, ...splitOf(latest.summary) }) : null
    return {
      enabled: enabled(),
      providers: await targetsNow().then((list) => list.map((t) => ({ provider: targetKey(t), label: t.label, model: t.model, ...(t.web && { web: true }) }))).catch(() => []),
      questions: Array.isArray(doc?.questions) && doc.questions.length ? doc.questions : [...DEFAULT_QUESTIONS],
      customQuestions: Array.isArray(doc?.questions) && doc.questions.length > 0,
      nextRunAt: doc?.nextRunAt ?? null,
      running: Boolean(doc?.leaseUntil && new Date(doc.leaseUntil).getTime() > at),
      // (the latest run's row says what the numbers above it say: its stored summary may count empty replies as answers)
      trend: recent.reverse().map((r) => ({ id: r._id, startedAt: r.startedAt, trigger: r.trigger, summary: { ...r.summary, ...splitOf(r._id === latest?._id ? summary : r.summary) } })),
      latest: latest && { ...latest, summary, byQuestion: byQuestion(results) },
      problems: problemsOf(summary, left),
    }
  }

  return { questions, setQuestions, resetQuestions, tick, runNow, view, claim, release }
}

export async function ensureShareOfVoiceIndexes(runs) {
  await runs.createIndex({ startedAt: -1 })
}
