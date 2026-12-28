// How one infographic run stays inside the money the meter set aside for it (2026-12-21: a new guest's first infographic
// was refused, because its most, up to $1.19, had to fit a $0.60 free day, though a run usually costs about $0.22).
//
// A run now starts when a short one fits (cost.mjs startMicros) and is held to what the meter set aside: before each
// call it reads what is left (money.left) and sends the call with the answer cap that still fits, keeping enough back
// for the plan while it reads the facts. When a call would get less than it asks for, more is set aside first
// (money.raise: what the person's day and the shared caps really still have), so a run never stops while there is money
// for it. With a full day nothing changes but the ceiling. On the last cents a run reads less, plans a shorter page, and
// leaves out a retry, a repair or the last look, and the person is told what was left out. Pure: no Meteor.
import { callMicros, capWithin, mostInputTokens } from '../metering/call-budget.mjs'
import { flatForm } from '../methods/ai/answer-mode.mjs'
import { billIn, notCharged } from '../metering/not-charged.mjs'
import { CHARS_PER_TOKEN, FACT_CHARS, IMAGE_TOKENS, LEAST_FACTS, LEAST_OUTPUT, LEAST_READ, leastPlanTokensFor, OVERHEAD_CHARS } from './cost.mjs'

// A fact in a fact sheet's answer, with its quote, in tokens: how many a smaller answer cap has room for.
const FACT_TOKENS = 120
// How much of each source is read, tried in turn until the call fits.
const SHARES = [1, 0.9, 0.75, 0.6, 0.5, 0.35, 0.2, 0.1, LEAST_READ]
// A plan with a cap under this is asked for shorter and without artwork: a whole page's plan with its drawing runs to
// about 2,800 tokens, and thinking comes on top.
const WHOLE_PLAN_TOKENS = 4000
// What a repair says besides the request and the answer it is about, in tokens.
const REPAIR_TOKENS = Math.ceil(OVERHEAD_CHARS.retry / CHARS_PER_TOKEN)

const STOPPED = 'so this infographic stopped before anything was drawn.'
export const BUDGET_WORDS = Object.freeze({
  // nothing was made, by why there was no more (holds.mjs raiseHold): spent, held by another request of theirs, by plans of
  // theirs that wait to be used, or by other people's, or the run's own most
  over: `More agent use was needed than was left, ${STOPPED}`,
  busy: `Another agent request of yours is holding the rest of your agent use, ${STOPPED} Try again when that one is done.`,
  waiting: `Infographics you planned or previewed and have not used are holding the rest of your agent use, ${STOPPED} Use one of them, or ask again in about 30 minutes.`,
  crowded: `Many agent requests are running just now, ${STOPPED} Try again in a minute.`,
  run: `It took more agent use than one infographic may, ${STOPPED} Try again.`,
  // not about money: the agent's fact sheet could not be read, twice
  noFacts: `The agent's list of facts came back incomplete twice, ${STOPPED} Try again.`,
  // made, with less than a run with more money
  read: 'The sources were long for the agent use there was, so only the first part of each was read.',
  facts: 'There was not enough agent use to plan from every fact found, so only the first ones were used.',
  small: 'There was not enough agent use for a full page, so a shorter one was planned, without a drawing.',
  drawing: 'There was not enough agent use to keep the drawing when the plan was corrected, so this page has none.',
  repair: 'A second try to improve this page needed more agent use than there was, so it was skipped.',
  look: 'There was not enough agent use for the last look over the page, so it was skipped. Check it before you share it.',
})
/** The words for a run that stopped for want of money. short: why there was no more (holds.mjs raiseHold). */
export const overWords = (short = null) => BUDGET_WORDS[['busy', 'waiting', 'crowded', 'run'].includes(short) ? short : 'over']
// that a run that made nothing charged nobody, for every part of the agent alike
export { billIn, notCharged }
/**
 * That a finished preview is charged when it is shown, kept or not. free: previews nobody keeps are free here, and that day's
 * are used up (metering/unmade-limit.mjs freePreviews). Said with the preview, never of one that failed.
 */
export const shownCharged = ({ route, free = false } = {}) => {
  const what = { balance: 'was charged', free: 'counts toward your included agent use', allowance: "counts toward today's free agent use" }[route]
  return what ? `This preview ${what}, whether you keep it or not${free ? ": today's free previews that were not kept are used up." : '.'}` : ''
}
/** Said in Compare looks before one is placed: it is a suggestion there, and used up like a finished infographic all the same. */
const PLACED = 'like a finished infographic, whether you keep it or discard it.'
export const placingWords = ({ route } = {}) => ({
  balance: `Placing a look is charged ${PLACED}`,
  free: `Placing a look counts toward your included agent use ${PLACED}`,
  allowance: `Placing a look counts toward today's free agent use ${PLACED}`,
}[route] || '')
// What to do next, where the words do not say it: more money was needed than was left, which trying again does not change.
const NEXT = { balance: 'Ask for a shorter one, or top up.', free: 'Ask for a shorter one, or top up.', allowance: 'Ask for a shorter one, or try again tomorrow.' }
const AGAIN = 'Try again in a minute.'
/**
 * A stopped run's words, with what it did not cost and what to do next. again: whether the same request may work in a
 * minute (the provider failed or did not answer); a feature that is off or a request that cannot be used says its own way on.
 */
export const nothingMadeWords = (words, { route, inside = false, outOfMoney = false, again = true } = {}) => [
  words, notCharged({ route, inside }),
  /try again|say it another way|ask again/i.test(words) ? '' : outOfMoney ? NEXT[route] || 'Ask for a shorter one.' : again ? AGAIN : '',
].filter(Boolean).join(' ')

/**
 * The words of an error of ours after the agent was paid: said is what did not happen ("The infographic could not be
 * made."). landed: whether it got to the slate all the same: 'made', 'nothing', or null when only the slate can say.
 * fresh: it was being made as a new slate.
 */
export const failedWords = (said, { route, inside = false, landed = 'nothing', fresh = false }) => {
  if (landed === 'made') return fresh ? 'It was made, though the answer to saving it was lost. Open it from My slates.' : 'It is on your slate, though the answer to saving it was lost. Reload the slate to see it.'
  const free = notCharged({ route, inside })
  return landed === 'nothing' ? [said, free, AGAIN].join(' ')
    : `The answer to saving it was lost, so look ${fresh ? 'in My slates' : 'at your slate'} before you try again. If it is not there, ${free[0].toLowerCase()}${free.slice(1)}`
}
/** Facts the check could not use (a wrong sum, no words), when asking for them again did not fit. */
export const droppedWords = (n) => `${n} ${n === 1 ? 'fact' : 'facts'} that did not check out ${n === 1 ? 'was' : 'were'} left out. Asking for ${n === 1 ? 'it' : 'them'} again needed more agent use than there was.`

/**
 * What a run may still spend, from its metered action (metering/context.mjs) and its estimate (cost.mjs runEstimate).
 * null when nothing bounds it: no meter (self-host), the person's own key, or no price.
 * An action that is the run's own (fitsHold) may spend all it holds; one it joined (a larger request it runs inside)
 * only the run's own ceiling of it, then the rest of it.
 * raise: context.mjs raiseAction. → { left(), raise({ wantMicros, leastMicros }) → { micros, short? }, prices, reasoningEffort }
 */
export function moneyOf(action, estimate, raise = null) {
  if (!action || action.route === 'byok' || !estimate?.prices || !Number.isFinite(action.ceilingMicros)) return null
  const own = action.fitsHold === true
  const from = action.spentMicros || 0
  let most = own ? Infinity : estimate.ceilingMicros
  const spent = () => action.spentMicros || 0
  return {
    left: () => (action.hold?.freed ? 0 : Math.max(0, Math.min(action.ceilingMicros, from + most) - spent())),
    async raise({ wantMicros, leastMicros }) {
      if (!own) {
        // the rest of the request it joined comes first
        const before = Math.min(action.ceilingMicros, from + most)
        most += wantMicros
        const got = Math.min(action.ceilingMicros, from + most) - before
        if (got >= leastMicros) return { micros: got }
        wantMicros -= got
        leastMicros -= got
      }
      return raise ? raise(action, { wantMicros, leastMicros }) : { micros: 0, short: 'left' }
    },
    prices: estimate.prices, reasoningEffort: estimate.reasoningEffort,
  }
}

/** A picture as a vision model reads it, in tokens at most: one part in 750 of its pixels, never under the usual. */
export const imageTokensOf = ({ width, height } = {}) => Math.max(IMAGE_TOKENS, Math.ceil(((width || 0) * (height || 0)) / 750))
/** A PNG's own size, from its header; {} when it is not one. */
export const pngSize = (png) => (Buffer.isBuffer(png) && png.length > 24 && png.readUInt32BE(12) === 0x49484452 ? { width: png.readUInt32BE(16), height: png.readUInt32BE(20) } : {})

/** money: moneyOf's. → the run's budget, or null (no bound: every call goes out as it always has). */
export function runBudget(money) {
  if (!money) return null
  const priceOf = (which) => money.prices[which] || money.prices.plan
  const planTokens = leastPlanTokensFor(money.reasoningEffort)
  const said = new Set()
  // why the last call that did not fit could not have more
  let short = null

  /** Whether so much is left after keep, once more is set aside for it (never what a plan keeps free for the next request). */
  async function has(needMicros, keep) {
    const missing = () => needMicros + keep - money.left()
    if (missing() > 0 && money.raise) await money.raise({ wantMicros: missing(), leastMicros: 1 })
    return missing() <= 0
  }

  /**
   * Whether a request goes out with one form per section kind, the longer of its two schemas (flatForm): while there is
   * money for it at its full cap, and never where it would take away the repair the flat one leaves money for (repair:
   * this answer may need one, the most when it is cut off at its cap). The flat one is counted low there: our own words and
   * its schema, without what the person and the facts add.
   */
  async function roomy(asked, price, { least, keep, imageTokens, repair }) {
    if (!asked.flatSchema) return true
    const flat = flatForm(asked)
    const whole = callMicros(price, mostInputTokens(asked, { imageTokens, strict: true }), asked.maxTokens) + 2
    if (!repair) return has(whole, keep)
    const again = callMicros(price, mostInputTokens(flat, { imageTokens }), least)
    if (await has(whole + again + callMicros(price, REPAIR_TOKENS, 0) + 2, keep)) return true
    return !await has(callMicros(price, mostInputTokens({ ...flat, prompts: [] }), flat.maxTokens) + again, keep) && has(whole, keep)
  }

  /**
   * The request with the cap that fits what is left after keep, once more is set aside when its own cap does not fit, or
   * null when it would still get less than least. What it carries for req.js: inputMost (its input's tokens at most), inputStrict (the same
   * at a token a byte, for a provider that turns out to read more) and leastTokens, to check once more before it is sent; shapeRetries 1, so an answer that is not JSON comes back here
   * instead of being asked for again at full cost.
   * The input is counted at a token a byte while that leaves the answer its least, and closer (call-budget.mjs textTokens)
   * when it does not. While the facts are read (keep) it is always counted closer: what is kept back for the plan stands
   * behind it.
   */
  async function fit(asked, which, { least = 1, keep = 0, imageTokens = 0, repair = false } = {}) {
    const price = priceOf(which)
    const request = await roomy(asked, price, { least, keep, imageTokens, repair }) ? asked : flatForm(asked)
    const closer = mostInputTokens(request, { imageTokens })
    const inputStrict = mostInputTokens(request, { imageTokens, strict: true })
    const counts = keep ? [closer] : [inputStrict, closer]
    const missing = (inputTokens, tokens) => callMicros(price, inputTokens, tokens) + 2 + keep - money.left()
    if (missing(counts[0], request.maxTokens) > 0 && money.raise) {
      const raised = await money.raise({ wantMicros: missing(counts[0], request.maxTokens), leastMicros: Math.max(1, missing(closer, Math.min(least, request.maxTokens))) })
      short = raised.short ?? null
    }
    const capAt = (inputTokens) => capWithin({ leftMicros: money.left() - keep, price, inputTokens, maxTokens: request.maxTokens, leastTokens: least })
    const inputMost = counts.find((n) => capAt(n) !== null)
    if (inputMost === undefined) return null
    const cap = capAt(inputMost)
    return { ...request, maxTokens: cap, inputMost, inputStrict, leastTokens: Math.min(least, cap), shapeRetries: 1 }
  }

  return {
    planTokens,
    fit,
    /** Why there was no more, for the words (overWords). */
    short: () => short,
    /** What the plan needs kept back while the facts are read. empty: the shorter plan's request with no facts in it yet. */
    planReserve: (empty) => callMicros(priceOf('plan'), mostInputTokens(flatForm(empty)) + LEAST_FACTS * FACT_CHARS, Math.min(planTokens, empty.maxTokens)) + 2,
    /**
     * The fact sheet's request within what is left, or null. build(sources, maxFacts, { once }) makes it. The person's own
     * words come first in full: when the whole request does not fit at its own cap they are sent once instead of twice
     * (once), then the other sources are read in part. A small answer is asked for fewer facts.
     */
    async facts(build, sources, { maxFacts, keep }) {
      const others = sources.some((s) => s.kind !== 'person')
      for (const share of SHARES) for (const once of share === 1 ? [false, true] : [true]) {
        if (share !== 1 && !others) return null
        const read = share === 1 ? sources : sources.map((s) => (s.kind === 'person' ? s : { ...s, text: s.text.slice(0, Math.ceil(s.text.length * share)) }))
        const request = build(read, maxFacts, { once })
        const fitted = await fit(request, 'plan', { least: once ? LEAST_OUTPUT.facts : request.maxTokens, keep })
        if (!fitted) continue
        if (share !== 1) said.add(BUDGET_WORDS.read)
        // most of the answer is facts; the rest is left for thinking
        const n = Math.max(LEAST_FACTS, Math.min(maxFacts, Math.floor(fitted.maxTokens * 0.8 / FACT_TOKENS)))
        return fitted.maxTokens < build(read, maxFacts).maxTokens && n < maxFacts ? { ...fitted, system: build(read, n).system } : fitted
      }
      return null
    },
    /**
     * The plan's request with as many of the facts, in order, as fit. build(facts, { small }) makes it; small asks for a
     * shorter page without a drawing, when the answer it can have is small. → { request, facts, small } | null
     */
    async plan(build, facts) {
      for (let n = facts.length; n >= Math.min(facts.length, 1); n -= 1) {
        const some = facts.slice(0, n)
        const whole = build(some, { small: false })
        let request = await fit(whole, 'plan', { least: planTokens, repair: true })
        const small = !request || request.maxTokens < Math.min(WHOLE_PLAN_TOKENS, whole.maxTokens)
        if (small) request = await fit(build(some, { small: true }), 'plan', { least: planTokens, repair: true })
        if (!request) continue
        if (n < facts.length) said.add(BUDGET_WORDS.facts)
        return { request, facts: some, small }
      }
      return null
    },
    /** Something the run left out, in words for the person. */
    say: (words) => said.add(words),
    /** What a tight run did less of, in words for the person. */
    notes: () => [...said],
  }
}
