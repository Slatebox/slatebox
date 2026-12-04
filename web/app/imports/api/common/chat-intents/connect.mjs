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
import { resolveVendor } from './words.mjs'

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
    cue: /^(?:disconnect|unlink|revoke|unhook|remove|kick|take)\b/i,
    match(text, ctx) {
      const found = DISCONNECT.exec(text) || REMOVE.exec(text)
      if (!found) return null
      const card = resolveVendor(found[1] || found[3], ctx?.vendors)
      if (!card) return null
      const fromSlate = /^(?:this\s+slate|here)$/i.test(found[2] || '')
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
      return null
    },
  }),
])
