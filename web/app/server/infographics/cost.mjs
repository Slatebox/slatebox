// What one infographic run costs, before its first call (G1, 2026-12-03). A plan is one metered agent request with
// several model calls inside it: the fact sheet, the content, and one look at each rendered variant, with at most one
// retry of the fact sheet and one repair of the content. The meter used to hold the surface's flat estimate (8,000 µ$),
// so on the free agent allowance a request's share (agent-allowance.mjs holdShare, about $0.04) ran out after one or
// two calls, and the run stopped half-done with "This request grew too large" after money was spent.
//
// Now the run is priced whole before anything is sent: every call it may make, its prompt (about three characters a
// token, as presentations count) and its answer at most its cap (config: factsMaxTokens, planMaxTokens,
// critiqueMaxTokens), at the price of the model each part is bound to in AI control (never named here). The most it
// may cost is what the meter holds and the ceiling it may reach, so a run the person's allowance or credits cannot
// cover is refused up front, in words that say what it costs, and a run that starts can finish.
// Pure: no Meteor. server/infographics/meteor.js resolves the models and their prices; the tests read this directly.
import { CONFIG_DEFAULTS, VARIANT_COUNT } from '../../imports/api/common/infographics/contract.mjs'
import { FACT_LIMITS } from './facts.mjs'

export const CHARS_PER_TOKEN = 3
// What each request carries besides the sources or the fact sheet (its instructions, the tool or schema, the
// envelope), in characters. Measured from the request builders; scripts/infographic-cost.test.mjs fails when a
// builder outgrows them, so the price never falls behind the prompt.
export const OVERHEAD_CHARS = Object.freeze({ facts: 4500, plan: 14500, critique: 2800, retry: 1500 })
// A rendered variant as a vision model reads it (a 1080 x 1350 PNG), in tokens: the most the bound providers count.
export const IMAGE_TOKENS = 1800
// The fact sheet as the plan reads it, characters a fact (id, text, display, unit, status, source).
export const FACT_CHARS = 260
// What a call usually answers with, in tokens: the original planner trials (a fact
// sheet 1.1k to 2.5k with its quotes) and a short list of fixes. The person reads this as "about".
export const TYPICAL_OUTPUT = Object.freeze({ facts: 900, plan: 1000, critique: 150 })
export const TYPICAL_FACTS = 12
// Headroom on the most: token counts differ a little between providers (this share of it). An attempt that gets no
// answer is absorbed (methods/ai/req.js absorbFailedAttempt: Slatebox's cost, outside the person's hold and the
// request's ceiling), so the most no longer carries one call's worth on top for it.
export const MARGIN_PERCENT = 10
// A connection with no cap of its own answers with up to this many tokens (methods/ai/connection-request.mjs).
const CONNECTION_CAP = 16384

const tokens = (chars) => Math.ceil(Math.max(0, chars) / CHARS_PER_TOKEN)

/**
 * The answer caps a run's calls are sent with: the feature's (config) within the connection's own, with a reasoning
 * effort too (workshop-provider.mjs: the cap bounds thinking and answer together), so the hold prices what is sent.
 * connection: the resolved route's.
 * → { facts, plan, critique }
 */
export function capsFor(config = CONFIG_DEFAULTS, connections = {}) {
  const c = { ...CONFIG_DEFAULTS, ...config }
  const cap = (connection, wanted) => {
    const own = Number.isFinite(connection?.maxTokens) && connection.maxTokens > 0 ? connection.maxTokens : CONNECTION_CAP
    return Math.min(own, wanted)
  }
  return { facts: cap(connections.plan, c.factsMaxTokens), plan: cap(connections.plan, c.planMaxTokens), critique: cap(connections.critique, c.critiqueMaxTokens) }
}

/**
 * Every call one run may make, worst case: the fact sheet and its retry, the content and its repair (each retry carries
 * the first answer and what was wrong back), and one look at each variant when the check looks (critiqueRounds > 0).
 * sourceChars: the brief, text, pages and notes it reads (capped as facts.mjs caps them).
 * → [{ step, which: 'plan' | 'critique', retry, inputTokens, outputTokens, typicalInput, typicalOutput }]
 */
export function runCalls({ sourceChars = 0, config = CONFIG_DEFAULTS, caps = null, reasoningEffort } = {}) {
  // Measured Astra poster responses were 2,036 to 2,775 tokens. The upper
  // bound for both calls stays the same regardless of the configured model.
  const typicalPlan = reasoningEffort && reasoningEffort !== 'none' ? 2600 : TYPICAL_OUTPUT.plan
  const c = { ...CONFIG_DEFAULTS, ...config }
  const cap = caps || capsFor(c)
  const sources = Math.min(Math.max(0, sourceChars), FACT_LIMITS.totalChars + FACT_LIMITS.briefChars)
  const brief = Math.min(sources, FACT_LIMITS.briefChars)
  const factsIn = tokens(OVERHEAD_CHARS.facts + sources)
  const planIn = (facts) => tokens(OVERHEAD_CHARS.plan + brief + facts * FACT_CHARS)
  const retry = (input, output) => input + output + tokens(OVERHEAD_CHARS.retry)
  const look = tokens(OVERHEAD_CHARS.critique) + IMAGE_TOKENS
  const calls = [
    { step: 'facts', which: 'plan', retry: false, inputTokens: factsIn, outputTokens: cap.facts, typicalInput: factsIn, typicalOutput: Math.min(cap.facts, TYPICAL_OUTPUT.facts) },
    { step: 'facts retry', which: 'plan', retry: true, inputTokens: retry(factsIn, cap.facts), outputTokens: cap.facts },
    { step: 'plan', which: 'plan', retry: false, inputTokens: planIn(c.maxFacts), outputTokens: cap.plan, typicalInput: planIn(Math.min(c.maxFacts, TYPICAL_FACTS)), typicalOutput: Math.min(cap.plan, typicalPlan) },
    { step: 'plan repair', which: 'plan', retry: true, inputTokens: retry(planIn(c.maxFacts), cap.plan), outputTokens: cap.plan },
  ]
  if (c.critiqueRounds > 0) {
    for (let i = 0; i < VARIANT_COUNT; i += 1) calls.push({ step: `look ${i + 1}`, which: 'critique', retry: false, inputTokens: look, outputTokens: cap.critique, typicalInput: look, typicalOutput: Math.min(cap.critique, TYPICAL_OUTPUT.critique) })
  }
  return calls
}

const callMicros = (price, input, output) => Math.ceil(input * price.inPerMillion + output * price.outPerMillion)

/**
 * The run's price. prices: { plan, critique } ({ inPerMillion, outPerMillion }: micro-dollars a token; critique
 * falls back to plan). → { mostMicros (every call at its cap, with MARGIN_PERCENT: what the meter holds and its
 * ceiling), typicalMicros (no retries, usual answers: what the person reads as "about"), perCallMicros (the dearest
 * one call: the estimate an unanswered attempt is absorbed at), calls }
 */
export function runEstimate({ sourceChars = 0, config = CONFIG_DEFAULTS, prices, caps = null, reasoningEffort } = {}) {
  const calls = runCalls({ sourceChars, config, caps, reasoningEffort })
  const priceOf = (call) => (call.which === 'critique' && prices?.critique) || prices?.plan
  if (!priceOf(calls[0])) throw new Error('infographics: a run is priced at its models: give prices.plan')
  let most = 0
  let typical = 0
  let perCall = 0
  for (const call of calls) {
    const price = priceOf(call)
    const worst = callMicros(price, call.inputTokens, call.outputTokens)
    most += worst
    perCall = Math.max(perCall, worst)
    if (!call.retry) typical += callMicros(price, call.typicalInput, call.typicalOutput)
  }
  return { mostMicros: Math.ceil(most * (100 + MARGIN_PERCENT) / 100), typicalMicros: typical, perCallMicros: perCall, calls: calls.length }
}

/** A price in dollars as a person reads it: "$0.04", or "under $0.01". */
export function dollars(micros) {
  if (!Number.isFinite(micros) || micros < 10_000) return 'under $0.01'
  return `$${(Math.ceil(micros / 10_000) / 100).toFixed(2)}`
}

/**
 * The next step a refused run names, from the pay sheet's action the meter worked out for this person
 * (refusal-pay.mjs: pay.action, and pay.also beside it). Pro only where Pro is what is offered (never to a person who
 * already has it: their credits ran out, and a top-up is the way on); nothing for a refusal that is not about money
 * (sign in, confirm the email, a card, help), where the meter's own words already say what to do. With no pay action
 * (an older refusal) the free person's way: Pro or their own key.
 */
function nextStepWords(pay) {
  const action = typeof pay?.action === 'string' ? pay.action : null
  if (!action || action === 'pro' || pay.also === 'pro') return 'Slatebox Pro covers it, or add your own AI key in AI settings.'
  if (action === 'topup') return 'A top-up covers it, or add your own AI key in AI settings.'
  if (action === 'own-key') return 'Add your own AI key in AI settings to make one.'
  return ''
}

/** The words a refused run adds: what it costs and how to get it. pay: the refusal's pay action (refusal-pay.mjs). */
export function costWords(estimate, pay = null) {
  if (!estimate) return ''
  return [`Making an infographic costs about ${dollars(estimate.typicalMicros)} of agent use, and up to ${dollars(estimate.mostMicros)} is set aside while it runs.`, nextStepWords(pay)].filter(Boolean).join(' ')
}

/**
 * How many characters a run reads, before anything is fetched: the brief, the text, each page at most what facts.mjs
 * keeps of one, and the notes, within facts.mjs's total. notesChars: the notes' text, counted by the caller.
 */
export function sourceCharsOf({ brief, text, urls, groundUrls } = {}, notesChars = 0) {
  const pages = ((Array.isArray(urls) ? urls.length : 0) + (Array.isArray(groundUrls) ? groundUrls.length : 0)) * FACT_LIMITS.sourceChars
  const read = Math.min(String(text ?? '').length, FACT_LIMITS.sourceChars) + pages + Math.min(Math.max(0, notesChars), FACT_LIMITS.sourceChars)
  return Math.min(String(brief ?? '').length, FACT_LIMITS.briefChars) + Math.min(read, FACT_LIMITS.totalChars)
}
