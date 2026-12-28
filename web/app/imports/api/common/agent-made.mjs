// A slate an outside agent made for its person (agent-slates-opened 2026-12-13). PROD, 7 days: outside agents made 15
// slates and their owners worked on them (one Le Chat user made 11 slates and 145 hand edits), yet nobody brought anyone
// else in: 0 collaborators, 0 invites. The owner landed with Ask Slatebox opened by itself, showing the agent's brief as
// if they had typed it with "Draft from this brief" (an offer to redo what was already drawn), and nothing said an agent
// made the slate or suggested the team.
//
// Now the save core marks a slate an outside agent creates (options.madeByAgent: the agent's name as people know it),
// and only that create: any other create drops the mark, so a copy never claims it. On the owner's canvas the mark
// keeps Ask Slatebox closed on arrival, and "Bring a teammate" (teammate-nudge.mjs) asks right away, as
// "Made by <agent> for you", with its Copy edit link. Plain data, shared by the server, the page and the tests.

export const AGENT_MADE_FIELD = 'madeByAgent'
export const AGENT_MADE_FALLBACK = 'your agent'

// The names an agent's connection carries (its OAuth client name, or a token's name) as people say them.
const KNOWN = [
  [/mistral|le ?chat/i, 'Le Chat'],
  [/chatgpt|openai/i, 'ChatGPT'],
  [/codex/i, 'Codex'],
  [/claude|anthropic/i, 'Claude'],
  [/cursor/i, 'Cursor'],
  [/copilot|vs ?code/i, 'Copilot'],
  [/gemini/i, 'Gemini'],
]

/** The program behind an agent's connection when it is one people know ("Claude"), else null: never the words somebody gave their own token. */
export function agentBrand(tokenName) {
  const text = typeof tokenName === 'string' ? tokenName.normalize('NFKC').slice(0, 200) : ''
  return KNOWN.find(([pattern]) => pattern.test(text))?.[1] ?? null
}

/** The agent's name to show ("Le Chat" for mistral-mcp-client), a plain short name as given, or AGENT_MADE_FALLBACK. */
export function agentMadeName(tokenName) {
  if (typeof tokenName !== 'string') return AGENT_MADE_FALLBACK
  const text = tokenName.normalize('NFKC').replace(/\s+/g, ' ').trim()
  for (const [pattern, name] of KNOWN) if (pattern.test(text)) return name
  // never an address, a link or anything key-shaped; short and plain only
  if (!text || /[@:/\\]|\b(?:sk|rk|pk)[-_][A-Za-z0-9]{6,}/i.test(text) || !/^[\p{L}\p{N} ._()-]{1,32}$/u.test(text)) return AGENT_MADE_FALLBACK
  return text
}

/**
 * The slate row a create stores: marked with the agent's name when an outside agent makes it, the mark dropped
 * otherwise (a copy or a person's create never carries it). agentName: agentMadeName's answer, or null for no agent.
 */
export function withAgentMade(row, agentName) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return row
  const options = row.options && typeof row.options === 'object' ? row.options : null
  if (agentName) return { ...row, options: { ...(options || {}), [AGENT_MADE_FIELD]: agentName } }
  if (!options || !(AGENT_MADE_FIELD in options)) return row
  const { [AGENT_MADE_FIELD]: _dropped, ...rest } = options
  return { ...row, options: rest }
}

/** The agent's name on a slate its owner opened, or null (not marked, not theirs, or nobody signed in). */
export function agentMadeFor(slateBase, userId) {
  const name = slateBase?.options?.[AGENT_MADE_FIELD]
  if (typeof name !== 'string' || !name || !userId || slateBase.userId !== userId) return null
  return name.slice(0, 40)
}
