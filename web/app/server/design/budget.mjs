// What one design may cost. Every call is set aside whole before it is sent (what it carries, and its
// answer at its cap), so three sent together can't each think there is room for it; what it really used is counted when
// it comes back. A call that does not fit is sent with a smaller cap, or not at all. The same limits hold where there is
// no meter (a self-hosted server) and on a person's own key: a number of calls, and of tokens. A picture is
// set aside at IMAGE_TOKENS until the bound model has answered about one, and at what that model counted from then on: a
// model that counts pictures much dearer can pass the ceiling only by the looks sent before its first answer. Pure.

export const CHARS_PER_TOKEN = 3
/** The most designs made for one request, the best three of which are offered. */
export const CANDIDATES = 6
/** What a picture is taken to count as before the model has said. */
export const IMAGE_TOKENS = 1800

/** The most a request may carry, in tokens. */
export function tokensIn(request, perImage = IMAGE_TOKENS) {
  let chars = String(request.system ?? '').length + JSON.stringify(request.functions ?? []).length
  let images = 0
  for (const message of request.prompts ?? []) for (const part of Array.isArray(message.content) ? message.content : [{ type: 'text', text: String(message.content) }]) {
    if (part.type === 'image') images += 1
    else chars += String(part.text ?? '').length
  }
  return Math.ceil(chars / CHARS_PER_TOKEN) + images * perImage
}
const imagesIn = (request) => (request.prompts ?? []).flatMap(({ content }) => (Array.isArray(content) ? content : [])).filter((part) => part.type === 'image').length

const micros = (price, input, output) => (price ? Math.ceil(input * price.inPerMillion + output * price.outPerMillion) : 0)

/**
 * Why designs can't be made in steps at these prices, in words for the log and the lab, or null. A dearer model than the
 * ceiling was set for would leave every person with nothing, or with the words alone.
 */
export function tooDear(config, prices) {
  const { worthMicros } = runMost(config, prices)
  const dollars = (micros) => `$${(micros / 1e6).toFixed(3)}`
  return worthMicros > config.ceilingMicros ? `one design needs about ${dollars(worthMicros)} at the prices of the models on design.idea and design.draw, and the ceiling is ${dollars(config.ceilingMicros)}: enter each model's price in AI control, choose a cheaper one, or raise design.steps.ceilingMicros` : null
}

/** prices: { idea, draw, look } ({ inPerMillion, outPerMillion }, or null for an own key or a server without a meter). */
export function createBudget({ prices = {}, ceilingMicros, calls, tokens }) {
  const held = new Map()
  let id = 0
  const spent = { micros: 0, calls: 0, tokens: 0 }
  const seen = {} // what a picture really counted as, by step
  const holding = (key) => [...held.values()].reduce((sum, hold) => sum + hold[key], 0)
  return {
    spent,
    /** → { id, maxTokens } or null when the call can't be sent. `least`: the smallest cap that is still worth sending. */
    take(step, request, { least = Math.ceil(request.maxTokens * 0.6) } = {}) {
      if (spent.calls + held.size >= calls) return null
      const input = tokensIn(request, seen[step])
      const price = prices[step] ?? null
      let cap = Math.min(request.maxTokens, tokens - spent.tokens - holding('tokens') - input)
      if (price) {
        const left = ceilingMicros - spent.micros - holding('micros') - Math.ceil(input * price.inPerMillion)
        if (price.outPerMillion > 0) cap = Math.min(cap, Math.floor(left / price.outPerMillion))
        else if (left < 0) return null
      }
      if (cap < least) return null
      id += 1
      held.set(id, { micros: micros(price, input, cap), tokens: input + cap, input, cap, price, step, images: imagesIn(request), words: tokensIn(request, 0) })
      return { id, maxTokens: cap }
    },
    /** What a call really used (nothing said: what it could have, which is what the provider may bill). */
    settle(taken, usage = null) {
      const hold = held.get(taken.id)
      if (!hold) return 0
      held.delete(taken.id)
      const input = Number.isFinite(usage?.inputTokens) && usage.inputTokens > 0 ? usage.inputTokens : hold.input
      const output = Number.isFinite(usage?.outputTokens) && usage.outputTokens >= 0 && usage?.inputTokens > 0 ? usage.outputTokens : hold.cap
      // text is counted generously, so what is left over the text is the least a picture can have been
      if (hold.images && input > hold.input) seen[hold.step] = Math.max(seen[hold.step] ?? IMAGE_TOKENS, Math.ceil((input - hold.words / 2) / hold.images))
      const cost = micros(hold.price, input, output)
      spent.micros += cost
      spent.calls += 1
      spent.tokens += input + output
      return cost
    },
  }
}

/**
 * The most a whole run costs at the bound models' prices, and what a usual one does: every call at its cap, a retry of
 * the idea and one fresh start among them. What the meter holds is the smaller of this and the ceiling.
 */
export function runMost(config, prices) {
  const idea = { step: 'idea', input: 4200, output: config.ideaTokens, usual: 2600 }
  const rough = { step: 'draw', input: 3600, output: config.roughTokens, usual: 3000 }
  const main = { step: 'draw', input: 5600, output: config.mainTokens, usual: 7000 }
  const rest = { step: 'draw', input: 5600, output: config.restTokens, usual: 2200 }
  const look = { step: 'look', input: 4600, output: config.lookTokens, usual: 180 }
  // whether what a stranger saw is what was meant: two short lines, no picture
  const same = { step: 'look', input: 500, output: config.lookTokens, usual: 60 }
  // whether it can be used as it is, asked of each one that may be offered
  const judge = { step: 'look', input: 4600, output: config.lookTokens, usual: 220 }
  const repair = { step: 'look', input: 5200, output: config.repairTokens, usual: 400 }
  const roughs = Math.max(0, config.ideas - 1)
  const pairs = (config.ideas * (config.ideas - 1)) / 2
  const looks = config.looks ? [...Array(config.ideas + pairs * 2).fill(look), ...Array(roughs).fill(same), ...Array(config.ideas > 1 ? CANDIDATES : 0).fill(judge)] : []
  const finish = roughs ? [main, rest, ...(config.looks ? [look, look, look, same] : [])] : []
  const round = config.looks ? [repair, look, look] : []
  const cost = (call, output) => micros(prices[call.step], call.input, output)
  const sum = (list, key) => list.reduce((total, call) => total + cost(call, call[key]), 0)
  const once = [idea, ...Array(roughs).fill(rough), ...looks]
  const typical = [...once, ...finish, ...round]
  const most = [...once, idea, ...(config.freshStart ? once : []), ...finish, ...Array(config.rounds).fill([...round, main]).flat()]
  // the least that is worth starting: the idea, one drawing round it and that drawing finished. Under this every design
  // would be the words alone
  const worthMicros = cost(idea, idea.output) + (roughs ? cost(rough, rough.usual) + cost(main, main.usual) : 0)
  return { worthMicros, mostMicros: sum(most, 'output'), typicalMicros: sum(typical, 'usual'), perCallMicros: Math.max(cost(idea, idea.usual), cost(main, main.usual)), leastMicros: cost(idea, idea.output) }
}
