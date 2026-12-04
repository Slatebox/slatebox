// huddle.link: the link where a person joins the call on a slate (server/huddle/link.mjs). For an agent (MCP
// get_huddle_link, exec, the API) and Ask Slatebox's huddle card. It makes no call and joins nobody: the call starts
// or is joined only when the person presses Join call on the slate.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { loadSlate } from './slate-access.mjs'
import { shareIdInput } from './slate-schemas.mjs'

export const huddleLink = defineAction({
  id: 'huddle.link',
  title: 'Huddle link',
  description:
    'The link where people join the voice or video call (huddle) on a slate you can open, and whether a call is on now (open, its mode and how many are in it). It starts nothing and joins nobody: the person opens the link and presses Join call; the first to join starts the call for everyone on the slate. available false, with a message, where this server runs no calls.',
  toolset: 'presenting',
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/slates/{shareId}/huddle', operationId: 'getHuddleLink' } },
  input: { type: 'object', properties: { shareId: shareIdInput }, required: ['shareId'], additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      available: { type: 'boolean', description: 'false: this server runs no calls (message says so).' },
      shareId: { type: 'string' },
      url: { type: ['string', 'null'], description: 'The slate with its Join call card open. Hand it to the person; they press Join call.' },
      open: { type: 'boolean', description: 'A call is on now.' },
      mode: { type: ['string', 'null'], enum: ['voice', 'video', null] },
      people: { type: 'integer', minimum: 0 },
      joinsOnClick: { type: 'boolean', description: 'Always true: only the person\'s own click joins.' },
      message: { type: 'string' },
    },
    required: ['available', 'shareId', 'url', 'open', 'joinsOnClick'],
  },
  load: loadSlate(false),
  tool: { name: 'get_huddle_link', title: 'Get the link to a slate\'s call', description: 'Get the link where the person joins the voice or video call on a slate, and whether one is on. It starts nothing: they open it and press Join call.' },
  async handler(principal, _input, { deps, resource: slate }) {
    if (!deps.huddleLinks) throw problem(503, 'unavailable', 'Calls are unavailable on this server.')
    try {
      return await deps.huddleLinks.link(principal, slate)
    } catch (error) {
      if (error?.code === 'rate_limited') throw problem(429, 'rate_limited', error.message, { retryAfter: error.retryAfter })
      throw error
    }
  },
})

export default [huddleLink]
