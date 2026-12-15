// Connect, disconnect, list and invite integrations by plain conversation in Ask Slatebox (owner,
// 2026-12-04: "connect to PostHog, with the connection link appearing"). Each row names the registry
// action its card runs, the same action MCP, exec and the API call, and the typed MCP tool an outside
// agent uses for it. Vendors resolve from data only (ctx.vendors: the gallery's cards, as
// integrations.connectables gives them), never per-vendor code.
//
// Consent stays the person's: a connect row only shows a card. Its Connect button opens the vendor's
// own sign-in in the person's window (personOnly), and an agent gets the link to hand the person
// (integrations.connectLink, get_connect_link), never a way to consent for them. Disconnecting
// confirms first (confirm: true).
import { cleanRequest, foldName, resolveVendor } from './words.mjs'

// "connect to PostHog", "set up Slack", "link my GitHub account", "hook up Canva", "connect Slatebox to Linear",
// "sign into GitHub", "hook PostHog up", "get PostHog connected"
const CONNECT = [
  /^(?:connect|reconnect|hook\s+up|set\s+up|setup|link|integrate|sign\s+in\s+to|sign\s+into|log\s+in\s+to|log\s+into|login\s+to)(?:\s+slatebox)?(?:\s+(?:to|with|up))?\s+(.+?)(?:\s+(?:to|with)\s+(?:slatebox|this\s+slate|here))?$/i,
  /^(?:hook|link|set)\s+(.+?)\s+up(?:\s+(?:to|with)\s+(?:slatebox|this\s+slate|here))?$/i,
  /^get\s+(.+?)\s+(?:connected|set\s+up|hooked\s+up)$/i,
]
// "disconnect GitHub", "unlink my Slack", "remove the GitHub integration", "remove GitHub from this slate"
const DISCONNECT = /^(?:disconnect|unlink|revoke|unhook)\s+(.+?)(?:\s+from\s+(this\s+slate|here|slatebox|my\s+account))?$/i
const REMOVE = /^(?:remove|kick\s+out|take\s+off)\s+(.+?)(?:\s+(?:integration|connection|agent))?(?:\s+from\s+(this\s+slate|here|slatebox|my\s+account))$|^(?:remove)\s+(?:the\s+|my\s+|our\s+)?(.+?)\s+(?:integration|connection)$/i
// "take Walk Ideas off this slate", "take GitHub off", "kick DeepWiki off this slate" (r2w4-1213 walk B: these never routed)
const TAKE_OFF = /^(?:take|kick|get)\s+(.+?)\s+(?:off|out)(?:\s+(?:of\s+)?(this\s+slate|here))?$/i
// A bare "remove Walk Ideas" or "drop DeepWiki": read only when the words are the whole name of an agent on this slate
// (ctx.onSlate), never a gallery name alone ("remove GitHub" could be a note).
const BARE_REMOVE = /^(?:remove|drop|kick\s+out|dismiss)\s+(.+)$/i
// "what's connected", "what integrations do I have", "which agents are connected", "show my integrations"
const LIST = [
  /^(?:what|which)(?:'s|s|\s+is|\s+are)?(?:\s+(?:all|the|my|our))?(?:\s+(?:integrations|connections|apps|tools|agents|services))?\s+(?:is\s+|are\s+)?connected(?:\s+(?:here|to\s+slatebox|to\s+this\s+slate|right\s+now|now))?$/i,
  /^(?:what|which)\s+(?:integrations|connections|connected\s+(?:apps|tools))\s+(?:do|have)\s+(?:i|we)(?:\s+(?:have|got|set\s+up|connected))?$/i,
  /^(?:show|list|see)(?:\s+me)?(?:\s+(?:all|my|our|the))*\s+(?:integrations|connections|connected\s+(?:apps|tools|integrations|agents))$/i,
  /^(?:my|our)\s+integrations$/i,
  // "what do I have connected", "what have we connected", "what am I connected to"
  /^what\s+(?:do|have)\s+(?:i|we)(?:\s+(?:got|have))?\s+connected(?:\s+(?:here|to\s+slatebox|so\s+far))?$/i,
  /^what\s+(?:am\s+i|are\s+we|is\s+slatebox)\s+connected\s+to$/i,
]
// "invite GitHub onto this slate", "bring Linear in here", "add the GitHub agent here"
const INVITE = [
  /^(?:invite|bring)(?:\s+in)?\s+(.+?)(?:\s+in)?\s+(?:onto|to|into|on|in)\s+(?:this|the)\s+(?:slate|board|canvas)$/i,
  /^(?:invite|bring)\s+(.+?)\s+(?:in\s+)?here$/i,
  /^add\s+(?:the\s+|my\s+|our\s+)?(.+?)\s+agent(?:\s+(?:here|to\s+this\s+slate|onto\s+this\s+slate|on\s+this\s+slate))?$/i,
  /^add\s+(.+?)\s+(?:to|onto)\s+this\s+slate$/i,
  // "invite GitHub", "bring in Linear", "add GitHub here", "add the PostHog integration": only a whole vendor name
  /^invite\s+(.+)$/i,
  /^bring\s+in\s+(.+)$/i,
  /^add\s+(.+?)\s+here$/i,
  /^add\s+((?:the\s+|my\s+|our\s+)?.+?\s+(?:integration|connection))$/i,
]
// A bare "add DeepWiki" (r2w4-1213 walk B: it drew a preview describing DeepWiki): only a vendor's whole name, typed as
// a name (a capital or a digit in it: "add DeepWiki", "add Context7"), so "add neon" or "add a box" stay drawing words.
const BARE_ADD = /^add\s+(.+)$/i
const TYPED_AS_NAME = /[A-Z0-9]/

// An agent's card for resolveVendor: its whole name, and for a roster name "Ada's agent · Claude" (agentLabel) the
// product name after the dot too, so "remove Claude" names it (r14-1214: it fell through to the drawing).
const agentCard = (id, name) => {
  const product = String(name).split(' · ').slice(1).join(' · ').trim()
  return { id, name, ...(product && { say: [product] }) }
}

/**
 * The agent on this slate a phrase names, or null: ctx.onSlate is Ask Slatebox's list of invited agents here
 * ({ name, connectionId, integrationId?, galleryId? }), gallery and custom MCP servers alike. The whole phrase must
 * be its name ("my", "the", "agent" and the like set aside, as resolveVendor does).
 */
export function resolveSlateAgent(phrase, onSlate = []) {
  const agents = (Array.isArray(onSlate) ? onSlate : []).filter((a) => a && typeof a.name === 'string' && typeof a.connectionId === 'string' && foldName(a.name).length >= 2)
  if (!agents.length) return null
  const cards = agents.map((agent, i) => agentCard(`onslate${i}`, agent.name))
  const card = resolveVendor(phrase, cards)
  return card ? agents[Number(card.id.slice(7))] : null
}

/**
 * Ask Slatebox's invited agents (askableAgentsAtom) as the intent rows read them (ctx.onSlate): only the ones this
 * person may take off this slate (its inviter, or the slate's owner), each with its connection.
 */
export function slateAgentsForIntents(agents = []) {
  return (Array.isArray(agents) ? agents : [])
    .filter((a) => a && a.removable && typeof a.connectionId === 'string' && typeof a.name === 'string')
    .map((a) => ({ name: a.name, connectionId: a.connectionId, ...(a.integrationId && { integrationId: a.integrationId }), ...(a.galleryId && { galleryId: a.galleryId }) }))
}

// An agent on this slate, taken off it: its own connection, no gallery read (a custom MCP server has no gallery card).
const slateAgentArgs = (agent) => ({
  vendor: agent.name,
  connectionId: agent.connectionId,
  ...(agent.integrationId && { integrationId: agent.integrationId }),
  ...(agent.galleryId && { cardId: agent.galleryId }),
  from: 'slate',
})

// Words a reply quotes back: the name as typed, trimmed, without "the", "my" or a trailing "agent".
const quoted = (phrase) => {
  let words = String(phrase ?? '').trim()
  for (let i = 0; i < 3; i += 1) {
    const next = words.replace(/^(?:the|my|our|a|an)\s+/i, '').replace(/\s+(?:agent|integration|connection|mcp(?:\s+server)?|server)$/i, '').trim()
    if (next === words) break
    words = next
  }
  return words.slice(0, 60)
}
const nameList = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`)
// A name typed as a name past its first letter ("DeepWiki", "Walk Ideas", "Context7"): "remove Blue box" is not one.
const NAMED = /[A-Z0-9]/
// Words that say the drawing, never an agent: "remove the API box", "remove step 3", "remove all TODOs", "remove the
// second Lambda" are the drawing's to remove (review 2026-12-13: these got "API box isn't on this slate").
const DRAWING_WORDS = new Set(('note notes box boxes node nodes shape shapes card cards arrow arrows line lines connector connectors link links edge edges '
  + 'step steps label labels text button buttons icon icons image images picture pictures sticky stickies item items group groups column columns row '
  + 'rows lane lanes bucket buckets table tables section sections title heading border color colors all every each first second third last other '
  + 'duplicate duplicates empty todo todos').split(' '))
const wordsOf = (value) => String(value ?? '').toLowerCase().normalize('NFKC').split(/[^a-z0-9]+/).filter((w) => w.length >= 2)
// a word of X on a note ("remove the S3 bucket" with an "S3" note, "remove the API box" with "API Gateway"): the note's
const SHARED_SKIP = new Set(['the', 'and', 'of', 'to', 'in', 'on', 'for', 'my', 'our', 'this', 'that', 'it'])
const onANote = (name, noteTexts) => {
  const words = wordsOf(name).filter((w) => !SHARED_SKIP.has(w) && !DRAWING_WORDS.has(w))
  if (!words.length) return false
  const said = new Set(noteTexts.flatMap((t) => wordsOf(t)))
  return words.some((w) => said.has(w))
}

/**
 * A request to take an agent off this slate that names none here, answered in plain words instead of a drawing
 * (growth-1213 walk: a bare "remove DeepWiki" after it had gone drew an empty preview). → { say } or null (the message
 * goes on). Read in Ask Slatebox after matchChatIntent found no card.
 *   agentsHere  every agent on this slate (agentsOnSlateForReply: the invited ones { name, removable } and visiting MCP
 *               agents { name, visiting }), listed in the reply
 *   vendors     the gallery's cards: a vendor's name is an agent's name
 *   noteTexts   the slate's note texts, or null when unknown: a bare "remove X" whose X is written on a note is the
 *               note's (the drawing removes it), so it is never answered here
 *   canEdit     this person may edit the slate: only then does a reply point to Pause all agents (the server refuses
 *               agents.control to anyone else); someone who may not is pointed to the slate's owner
 *   isOwner     this person owns the slate: never told to ask the slate's owner (the owner on a phone in view mode
 *               cannot edit there, but is the owner: they are told to tap Edit, then Pause all agents)
 * X must be a name: a vendor's, typed as one past its first letter, said as "the X agent", or capitalized with "from
 * this slate" / "off this slate" ("take the notes off this slate" stays the drawing's). A bare "remove X", "drop X" or
 * "take X off" is read only when the notes are known, and never when a note on the slate says X.
 */
export function notOnSlateReply(text, { vendors = [], agentsHere = [], noteTexts = null, canEdit = false, isOwner = false, mayEdit = false } = {}) {
  const clean = cleanRequest(text)
  if (!clean) return null
  const found = DISCONNECT.exec(clean) || REMOVE.exec(clean)
  const takeOff = TAKE_OFF.exec(clean)
  const bare = !found && !takeOff ? BARE_REMOVE.exec(clean) : null
  const fromSlate = /^(?:this\s+slate|here)$/i.test(found?.[2] || '')
  // "disconnect X", "remove X from my account", "remove the X integration": the account's, never this slate's
  if (found && !fromSlate) return null
  const phrase = found ? found[1] : takeOff ? takeOff[1] : bare ? bare[1] : null
  const name = quoted(phrase)
  if (foldName(name).length < 2 || name.split(/\s+/).length > 5) return null
  const here = (Array.isArray(agentsHere) ? agentsHere : []).filter((a) => a && typeof a.name === 'string' && a.name.trim())
  const named = resolveVendor(name, here.map((a, i) => agentCard(`here${i}`, a.name)))
  if (named) {
    const agent = here[Number(named.id.slice(4))]
    // a visiting agent (an MCP client working here on its own connection, on the corner's roster): nothing to take off
    // (Pause all agents is for someone who may edit; the owner, or an editor the sharing lets edit (mayEdit), who may not
    // edit here, on a phone in view mode, is told to tap Edit first; anyone else is pointed to the slate's owner,
    // small-edges review nit. Never "ask the slate's owner" to the owner or to an editor: r13-1214, r1215.)
    if (agent.visiting) {
      const stop = canEdit ? 'Pause all agents in the agents menu to stop its changes.'
        : isOwner || mayEdit ? 'To stop its changes, tap Edit, then Pause all agents in the agents menu.'
          : "To stop its changes, ask the slate's owner to pause agents."
      return { say: `${agent.name} is working on this slate through its own connection, so there is nothing to remove here. ${stop}` }
    }
    // here, and this person may remove it: the Remove card (the disconnect row) answers, not these words. The owner may
    // always remove it, so they never get the "only ... the slate's owner can remove it" words either.
    if (agent.removable || isOwner) return null
    return { say: `${agent.name} is on this slate, but only the person who invited it or the slate's owner can remove it.` }
  }
  const vendor = resolveVendor(name, vendors)
  const agentWord = /\s+agent$/i.test(String(phrase))
  const slateWords = fromSlate || Boolean(takeOff?.[2])
  // a name: a vendor's, typed as one ("DeepWiki", "Walk Ideas"), said as an agent, or capitalized with "this slate"
  const aName = Boolean(vendor) || NAMED.test(name.slice(1)) || agentWord || (slateWords && /^[A-Z]/.test(name))
  if (!aName) return null
  // words of the drawing ("box", "step", "all") say a note, not an agent (unless it is said as an agent, or a vendor's)
  if (!vendor && !agentWord && wordsOf(name).some((w) => DRAWING_WORDS.has(w))) return null
  // a bare "remove X" is read only where the notes are known (a note may say X)
  if (!slateWords && !agentWord && !Array.isArray(noteTexts)) return null
  // a note that says it, or a word of it, is what the words mean ("take Risks off this slate" with a Risks note,
  // "remove the S3 bucket" with an S3 note): the drawing removes it
  const folded = foldName(name)
  if (Array.isArray(noteTexts) && (noteTexts.some((t) => foldName(t).includes(folded)) || onANote(name, noteTexts))) return null
  const shown = vendor?.name || name
  const names = [...new Set(here.map((a) => a.name.trim()))]
  return { say: `${shown} isn't on this slate.${names.length ? ` Agents on it: ${nameList(names)}.` : ' No agents are on it.'}` }
}

/**
 * Every agent on this slate for notOnSlateReply: the invited ones (askableAgentsAtom) and the ones on the corner's
 * roster that were not invited, such as an MCP client visiting with its own connection (useRosterAgents: { agentId,
 * label }), marked visiting. r4 walk: "X isn't on this slate. No agents are on it." while the corner said "Agents, 1 on
 * this slate".
 */
export function agentsOnSlateForReply(askable = [], roster = []) {
  const invited = (Array.isArray(askable) ? askable : []).filter((a) => a && typeof a.name === 'string' && a.name.trim())
  const ids = new Set(invited.map((a) => a.agentId).filter(Boolean))
  const names = new Set(invited.map((a) => foldName(a.name)))
  const visiting = []
  for (const agent of Array.isArray(roster) ? roster : []) {
    const name = String(agent?.label ?? agent?.name ?? '').trim()
    if (!name || agent.invited || (agent.agentId && ids.has(agent.agentId)) || names.has(foldName(name))) continue
    names.add(foldName(name))
    visiting.push({ name, removable: false, visiting: true })
  }
  return [...invited, ...visiting]
}

/** The note texts of a slate (its JSON, or the live engine's v2 slate) for notOnSlateReply. */
export function slateNoteTexts(slate) {
  const nodes = Array.isArray(slate?.nodes) ? slate.nodes : Array.isArray(slate?.nodes?.allNodes) ? slate.nodes.allNodes : null
  if (!nodes) return null
  return nodes.map((node) => String(node?.options?.text ?? node?.text ?? '')).filter(Boolean)
}

const vendorArgs = (card) => ({ cardId: card.id, vendor: card.name || card.id })

export const CONNECT_ROWS = Object.freeze([
  Object.freeze({
    intent: 'integrations.connect',
    // Read first: the card shows the vendor's state from this action (connected, connect, unset).
    actionId: 'integrations.connectLink',
    card: 'connect',
    personOnly: true,
    personOnlyReason: 'Signing in is yours: Slatebox opens the vendor\'s own page in your window and you approve there.',
    mcpTool: 'get_connect_link',
    reply: ({ vendor }) => `Here is ${vendor}. Signing in and approving are always your own click.`,
    cue: /^(?:connect|reconnect|hook|set|setup|link|integrate|sign|log|login|get)\b/i,
    match(text, ctx) {
      for (const pattern of CONNECT) {
        const found = pattern.exec(text)
        const card = found && resolveVendor(found[1], ctx?.vendors)
        if (card) return { args: vendorArgs(card) }
      }
      return null
    },
  }),
  Object.freeze({
    intent: 'integrations.disconnect',
    actionId: 'integrations.disconnect',
    card: 'disconnect',
    confirm: true,
    personOnly: true,
    personOnlyReason: 'Disconnecting ends your sign-in: only you can do it, after you confirm.',
    // An agent may take an agent off a slate it invited (remove_agent), never end a person's sign-in.
    mcpTool: 'remove_agent',
    reply: ({ vendor, from }) => (from === 'slate' ? `Remove ${vendor} from this slate? Nothing changes until you confirm.` : `Disconnect ${vendor}? Nothing changes until you confirm.`),
    cue: /^(?:disconnect|unlink|revoke|unhook|remove|kick|take|get|drop|dismiss)\b/i,
    match(text, ctx) {
      const found = DISCONNECT.exec(text) || REMOVE.exec(text)
      const where = found?.[2] || ''
      const fromSlate = /^(?:this\s+slate|here)$/i.test(where)
      // An agent on this slate, named: taken off this slate unless the words say the account ("disconnect X",
      // "remove X from my account" end the sign-in, as before).
      const takeOff = TAKE_OFF.exec(text)
      const bare = !found && !takeOff ? BARE_REMOVE.exec(text) : null
      const slateWords = found ? (fromSlate ? found[1] : null) : takeOff ? takeOff[1] : bare ? bare[1] : null
      const agent = slateWords && resolveSlateAgent(slateWords, ctx?.onSlate)
      if (agent) return { args: slateAgentArgs(agent), actionId: 'connectors.disconnect' }
      // Ask Slatebox hands every agent here (ctx.agentsHere): a take-off naming none this person may remove is answered in
      // words (notOnSlateReply), never a Remove card for an agent that is not here
      if ((takeOff || (found && fromSlate)) && Array.isArray(ctx?.agentsHere)) return null
      if (takeOff) {
        const card = resolveVendor(takeOff[1], ctx?.vendors)
        return card ? { args: { ...vendorArgs(card), from: 'slate' }, actionId: 'connectors.disconnect' } : null
      }
      if (!found) return null
      const card = resolveVendor(found[1] || found[3], ctx?.vendors)
      if (!card) return null
      return { args: { ...vendorArgs(card), from: fromSlate ? 'slate' : 'account' }, ...(fromSlate && { actionId: 'connectors.disconnect' }) }
    },
  }),
  Object.freeze({
    intent: 'integrations.list',
    actionId: 'integrations.list',
    card: 'connected',
    mcpTool: 'list_integrations',
    reply: () => 'Here is what you have connected.',
    match(text, ctx) {
      // where integrations do not run (ctx.integrations false) there is nothing to list
      if (ctx?.integrations === false) return null
      return LIST.some((pattern) => pattern.test(text)) ? { args: {} } : null
    },
  }),
  Object.freeze({
    intent: 'integrations.invite',
    actionId: 'integrations.invite',
    card: 'invite',
    mcpTool: 'invite_integration_to_slate',
    reply: ({ vendor }) => `Invite ${vendor} onto this slate?`,
    cue: /^(?:invite|bring|add)\b/i,
    match(text, ctx) {
      for (const pattern of INVITE) {
        const found = pattern.exec(text)
        const card = found && resolveVendor(found[1], ctx?.vendors)
        if (card) return { args: vendorArgs(card) }
      }
      const bare = BARE_ADD.exec(text)
      const card = bare && TYPED_AS_NAME.test(bare[1]) ? resolveVendor(bare[1], ctx?.vendors) : null
      return card ? { args: vendorArgs(card) } : null
    },
  }),
])
