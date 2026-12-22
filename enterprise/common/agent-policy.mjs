// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A team's agent policy: what its admins let agents do for the team's members. Pure, so the server, the
// page and scripts/agent-policy.test.mjs run the same code.
//
//   agent           the agent in the app: Ask Slatebox, drafts, edits, the interview and For you
//   presentations   the agent styling and planning presentations
//   voice           talking with the agent
//   outsideAgents   inviting outside agents (MCP servers) onto slates and asking them
//   servers         { only, allowed }: with only, outside agents from these hosts, https addresses or native
//                   integrations (google, slack, miro) only
//   outsideClients  'write' | 'read': what members' access tokens may do (the API, the CLI, MCP clients)
//   providers       the model providers (preset ids) requests may go to; empty: any
//   phrases         words no request to a model may carry (whole words, any case)
//
// A team with no policy has every default: nothing is refused. Recipes and Slatebox Live keep their own
// team switches beside it (Team settings › Agents & AI).

import { withoutTrailingSlashes } from './trailing-slashes.mjs'

export const POLICY_SWITCHES = Object.freeze(['agent', 'presentations', 'voice', 'outsideAgents'])
export const CLIENT_MODES = Object.freeze(['write', 'read'])
export const POLICY_LIMITS = Object.freeze({ servers: 50, serverChars: 300, phrases: 50, phraseMin: 2, phraseChars: 80, providers: 30 })
// The model providers a team may list: the ai-control provider presets every request to a model goes through
// (req.js). Voice and listening keep their own providers (Live's team settings choose those). 'other' is any
// OpenAI-compatible address not listed here.
export const POLICY_PROVIDERS = Object.freeze([
  'meta', 'openai', 'anthropic', 'gemini', 'deepinfra', 'together', 'groq', 'fireworks', 'openrouter', 'mistral', 'xai', 'other',
])

export const DEFAULT_POLICY = Object.freeze({
  agent: true,
  presentations: true,
  voice: true,
  outsideAgents: true,
  servers: Object.freeze({ only: false, allowed: Object.freeze([]) }),
  outsideClients: 'write',
  providers: Object.freeze([]),
  phrases: Object.freeze([]),
})

// What each refusal says, to the person in the app and to an agent through the API, CLI or MCP.
export const POLICY_WORDS = Object.freeze({
  agent: 'Your team turned off the agent for its members. A team admin can turn it on in Team settings › Agents & AI.',
  presentations: 'Your team turned off the agent for presentations. A team admin can turn it on in Team settings › Agents & AI.',
  voice: 'Your team turned off talking with the agent. A team admin can turn it on in Team settings › Agents & AI.',
  outsideAgents: 'Your team turned off outside agents. A team admin can turn them on in Team settings › Agents & AI.',
  server: (host) => `Your team does not allow the outside agent at ${host}. A team admin can allow it in Team settings › Agents & AI.`,
  outsideClients: 'Your team lets access tokens (the API, the CLI and MCP clients) read only. Make this change in Slatebox, or ask a team admin.',
  provider: 'Your team does not allow this model provider. Choose another model in your AI settings, or ask a team admin.',
  phrase: 'Your team does not allow requests with some of these words. Say it another way.',
  ownRule: 'Access tokens cannot change the agent policy while it keeps them to reading. Change it in Slatebox.',
})

const plainWords = (text) => ` ${String(text || '').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `

// Slatebox's native integrations, by the name an admin lists them under (their addresses are google://,
// slack://, miro://, not web addresses).
export const NATIVE_SERVERS = Object.freeze(['google', 'slack', 'miro'])

/** An entry in the allowed list as it is kept: a host (mcp.example.com), an https address or a native integration, lowercase. */
export function serverEntry(raw) {
  const text = String(raw || '').trim()
  if (!text) return null
  if (NATIVE_SERVERS.includes(text.toLowerCase())) return text.toLowerCase()
  if (/^https:\/\//i.test(text)) {
    try {
      const url = new URL(text)
      if (url.username || url.password) return null
      return `https://${url.host.toLowerCase()}${withoutTrailingSlashes(url.pathname)}`
    } catch {
      return null
    }
  }
  return /^[a-z0-9.-]+(:\d{1,5})?$/i.test(text) && text.includes('.') ? text.toLowerCase() : null
}

export class PolicyInputError extends Error {
  constructor(message, field) {
    super(message)
    this.name = 'PolicyInputError'
    this.field = field
  }
}

const refuse = (message, field) => {
  throw new PolicyInputError(message, field)
}

/**
 * The policy as it is stored, from what an admin sent (missing fields keep the defaults). Throws
 * PolicyInputError with a plain sentence for anything it cannot keep.
 */
export function normalizePolicy(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) refuse('Send the policy as one object.', null)
  const out = {}
  for (const key of POLICY_SWITCHES) {
    if (input[key] === undefined) out[key] = DEFAULT_POLICY[key]
    else if (typeof input[key] !== 'boolean') refuse(`${key} is true or false.`, key)
    else out[key] = input[key]
  }
  const servers = input.servers ?? DEFAULT_POLICY.servers
  if (!servers || typeof servers !== 'object' || Array.isArray(servers)) refuse('servers is { only, allowed }.', 'servers')
  const allowed = servers.allowed ?? []
  if (!Array.isArray(allowed) || allowed.length > POLICY_LIMITS.servers) refuse(`List at most ${POLICY_LIMITS.servers} outside agent addresses.`, 'servers.allowed')
  const kept = []
  for (const raw of allowed) {
    if (typeof raw !== 'string' || raw.length > POLICY_LIMITS.serverChars) refuse('Each outside agent is a host or an https address.', 'servers.allowed')
    const entry = serverEntry(raw)
    if (!entry) refuse(`${raw.slice(0, 60)} is not a host, an https address or google, slack or miro.`, 'servers.allowed')
    if (!kept.includes(entry)) kept.push(entry)
  }
  out.servers = { only: servers.only === undefined ? false : servers.only, allowed: kept }
  if (typeof out.servers.only !== 'boolean') refuse('servers.only is true or false.', 'servers.only')
  out.outsideClients = input.outsideClients ?? DEFAULT_POLICY.outsideClients
  if (!CLIENT_MODES.includes(out.outsideClients)) refuse('outsideClients is "write" or "read".', 'outsideClients')
  const providers = input.providers ?? []
  if (!Array.isArray(providers) || providers.length > POLICY_LIMITS.providers) refuse('providers is a list of provider ids.', 'providers')
  for (const provider of providers) if (!POLICY_PROVIDERS.includes(provider)) refuse(`There is no provider ${String(provider).slice(0, 40)}. Choose from ${POLICY_PROVIDERS.join(', ')}.`, 'providers')
  out.providers = [...new Set(providers)]
  const phrases = input.phrases ?? []
  if (!Array.isArray(phrases) || phrases.length > POLICY_LIMITS.phrases) refuse(`List at most ${POLICY_LIMITS.phrases} blocked words or phrases.`, 'phrases')
  const words = []
  for (const raw of phrases) {
    if (typeof raw !== 'string') refuse('Each blocked phrase is text.', 'phrases')
    const phrase = plainWords(raw).trim()
    if (phrase.length < POLICY_LIMITS.phraseMin || phrase.length > POLICY_LIMITS.phraseChars) refuse(`Each blocked phrase has ${POLICY_LIMITS.phraseMin} to ${POLICY_LIMITS.phraseChars} letters or digits.`, 'phrases')
    if (!words.includes(phrase)) words.push(phrase)
  }
  out.phrases = words
  return out
}

/** A stored policy read back: anything missing or unreadable is the default (a team with none refuses nothing). */
export function readPolicy(stored) {
  if (!stored || typeof stored !== 'object') return normalizePolicy({})
  try {
    return normalizePolicy(stored)
  } catch {
    return normalizePolicy({})
  }
}

function serverAllowed(policy, address) {
  if (!policy.servers.only) return true
  let url
  try {
    url = new URL(address)
  } catch {
    return false
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return policy.servers.allowed.includes(url.protocol.slice(0, -1))
  const host = url.host.toLowerCase()
  const full = `${url.protocol}//${host}${withoutTrailingSlashes(url.pathname)}`
  return policy.servers.allowed.some((entry) => (entry.startsWith('https://') ? full === entry || full.startsWith(`${entry}/`) : host === entry))
}

/**
 * What the policy says to one ask. → null (allowed) or { rule, reason }.
 *   ask: { feature?, provider?, text?, server? (the outside agent's address) }
 * Every part of the ask is checked; the first refusal is answered.
 */
export function decide(stored, ask = {}) {
  const policy = readPolicy(stored)
  if (ask.feature === 'outsideClients') {
    return policy.outsideClients === 'read' ? { rule: 'outsideClients', reason: POLICY_WORDS.outsideClients } : null
  }
  if (POLICY_SWITCHES.includes(ask.feature) && policy[ask.feature] === false) return { rule: ask.feature, reason: POLICY_WORDS[ask.feature] }
  if (typeof ask.server === 'string' && ask.server) {
    if (!policy.outsideAgents) return { rule: 'outsideAgents', reason: POLICY_WORDS.outsideAgents }
    if (!serverAllowed(policy, ask.server)) {
      let host = ask.server
      try {
        host = new URL(ask.server).host
      } catch { /* the address as given */ }
      return { rule: 'server', reason: POLICY_WORDS.server(host) }
    }
  }
  if (ask.provider && policy.providers.length && !policy.providers.includes(ask.provider)) return { rule: 'provider', reason: POLICY_WORDS.provider }
  if (typeof ask.text === 'string' && ask.text && policy.phrases.length) {
    const said = plainWords(ask.text)
    if (policy.phrases.some((phrase) => said.includes(` ${phrase} `))) return { rule: 'phrase', reason: POLICY_WORDS.phrase }
  }
  return null
}

// The page's words (Team settings › Agents & AI › Agent policy). Self-hosted servers never name a plan.
export const POLICY_PROVIDER_LABELS = Object.freeze({
  meta: 'Meta (Muse)', openai: 'OpenAI', anthropic: 'Anthropic', gemini: 'Google Gemini', deepinfra: 'DeepInfra', together: 'Together AI',
  groq: 'Groq', fireworks: 'Fireworks AI', openrouter: 'OpenRouter', mistral: 'Mistral', xai: 'xAI (Grok)',
  other: 'Any other OpenAI-compatible address',
})
export const POLICY_UI_WORDS = Object.freeze({
  title: 'Agent policy',
  intro: 'What agents may do for this team\'s members. Each thing it stops is in the activity log, with who asked.',
  switches: {
    agent: ['The agent in the app', 'Ask Slatebox, drafts and edits, the interview and For you.'],
    presentations: ['The agent for presentations', 'Planning and styling presentations.'],
    voice: ['Talking with the agent', 'Voice in Ask Slatebox and the interview.'],
    outsideAgents: ['Outside agents', 'Inviting MCP servers and integrations onto slates, and asking them.'],
  },
  serversOnly: 'Allow only the outside agents listed here',
  serversLabel: 'Allowed outside agents',
  serversHint: 'One per line: a host (mcp.linear.app), an https address, or google, slack or miro.',
  clients: 'Access tokens (the API, the CLI and MCP clients)',
  clientsWrite: 'May read and make changes',
  clientsRead: 'May only read',
  providers: 'Model providers',
  providersHint: 'Requests to a model go only to the providers ticked. Tick none for any. Voice keeps its own.',
  phrasesLabel: 'Blocked words and phrases',
  phrasesHint: 'One per line. A request to a model with any of them is refused. Whole words, any case.',
  recipesLive: 'Recipes and listening to calls, where this server has them, keep their own team switches below.',
  save: 'Save policy',
  saved: 'Saved. It applies within a minute on every server.',
  failed: 'The agent policy could not be saved. Try again.',
  onlyAdmins: 'Only the team\'s owner and admins can change this.',
})

/** The lines of a text box as a list: trimmed, blanks dropped. */
export const linesOf = (text) => String(text || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
