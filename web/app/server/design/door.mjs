// designs.ask (lab.js): one model call of a design step, for the workbench that runs a checkout's own steps on many
// requests. This is who may ask, what may be asked and how much. Pure, but for the count of what is under way.
//
// A made-up person is no secret: anybody can sign up on the test site with an address on probe.invalid, ten an hour from
// one place, and no mail has to be answered. So the address alone would make this a free model for whoever read this
// file. The asker shows a key as well; the site's settings hold only its SHA-256 (design.labKey), and without one there
// it is closed to everybody.
import { createHash, timingSafeEqual } from 'node:crypto'
import { labOpen } from './config.mjs'
import { triesThings } from './spent.mjs'

/** The most one person's calls may cost, in micro-dollars, how many they may be, and how many may run at once. */
export const MOST = Object.freeze({ micros: 1_500_000, calls: 800, atOnce: 12, requestChars: 6_000_000, tokens: 32_000 })
/** What a call is taken to cost while it runs, and one that ended with no count of its tokens. */
const RUNNING = 10_000
const UNREAD = 5000

/** Whether the key shown is the one whose SHA-256 the settings hold. No key in the settings: no. */
export function keyFits(settings, key) {
  const held = settings?.design?.labKey
  if (typeof held !== 'string' || !/^[0-9a-f]{64}$/i.test(held) || typeof key !== 'string' || !key || key.length > 200) return false
  return timingSafeEqual(createHash('sha256').update(key).digest(), Buffer.from(held, 'hex'))
}

export const mayAsk = ({ settings, user, key }) => Boolean(user) && labOpen(settings) && triesThings(user) && keyFits(settings, key)

// what asks.mjs puts in a request. Nothing else goes through: req.js reads other keys too (the feature, a route, retries)
const KEYS = ['system', 'prompts', 'functions', 'function_call', 'responseFormat', 'allowPlainText', 'sdkChat', 'capAnswer', 'thinkLess', 'maxTokens']
const plain = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const content = (part) => plain(part) && (part.type === 'text' ? typeof part.text === 'string'
  // a picture is its own bytes, never an address somebody would have to fetch
  : part.type === 'image' && part.source?.type === 'base64' && /^image\/(?:png|jpeg|webp)$/.test(part.source.media_type) && typeof part.source.data === 'string')
const turn = (each) => plain(each) && ['user', 'assistant'].includes(each.role) && Array.isArray(each.content) && each.content.every(content)

/** Why this is no request of a design step, or null. */
export function oddRequest(step, request) {
  if (!['idea', 'draw', 'look'].includes(step)) return 'step'
  if (!plain(request)) return 'request'
  const other = Object.keys(request).find((key) => !KEYS.includes(key))
  if (other !== undefined) return 'keys'
  if (typeof request.system !== 'string' || !Array.isArray(request.prompts) || !request.prompts.length || !request.prompts.every(turn)) return 'prompts'
  if (request.functions !== undefined && !(Array.isArray(request.functions) && request.functions.length <= 1 && request.functions.every(plain))) return 'functions'
  if (!Number.isInteger(request.maxTokens) || request.maxTokens < 1 || request.maxTokens > MOST.tokens) return 'maxTokens'
  return JSON.stringify(request).length > MOST.requestChars ? 'size' : null
}

/** deps: { spent(userId) → spentOf's, overspent() → whether the site's own costs of today are at their ceiling, ask(step, request, userId), refuse(code, message) → an error } */
export function createDoor({ spent, overspent, ask, refuse }) {
  // per-pod: calls under way, by person. Another server's are seen when they end, so a sum can be passed by those few
  const running = new Map()
  return async function through({ userId, step, request }) {
    const others = running.get(userId) ?? 0
    if (others >= MOST.atOnce) throw refuse('busy', `At most ${MOST.atOnce} calls at once.`)
    running.set(userId, others + 1)
    try {
      const { micros, calls, unread } = await spent(userId)
      const under = running.get(userId)
      if (calls + under > MOST.calls || micros + unread * UNREAD + under * RUNNING > MOST.micros) throw refuse('used-up', 'This person has asked for all one person may.')
      if (await overspent()) throw refuse('used-up', 'This site has paid all it may today.')
      return await ask(step, request, userId)
    } finally {
      const left = running.get(userId) - 1
      if (left > 0) running.set(userId, left)
      else running.delete(userId)
    }
  }
}
