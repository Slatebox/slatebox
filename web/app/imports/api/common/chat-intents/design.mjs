// The design family of what Ask Slatebox does by words: a row for each design action (design/table.mjs), read before pictures and
// export, so "download it" with a page selected is that page and "use our photo" is a place on it. The reading itself
// (design/say.mjs) knows the slate's pages, so it is handed in: ctx.design(text) → { id, input, target } or null. With none, as on
// a slate without a page or with designs off, no row here matches and every message goes on as it did. Pure.
import { DESIGN_ACTIONS } from '../design/table.mjs'

const CARDS = { findPicture: 'pictures', ownPhoto: 'photos', swap: 'photos', check: 'design-check', download: 'design-file', print: 'design-file', share: 'share', present: 'present', sendOut: 'save-to' }
// A call whose own tool is in no list yet (server/actions, heldTool): the row says why the person's press is the way here, and how
// an agent on the API does it.
const HELD = {
  'pictures.search': 'Choosing a picture is by eye, so the person presses the one they want. An agent on the API calls pictures.search and slates.addPicture.',
  'slates.addPhoto': 'The photos are on the person\'s own phone or computer, so the person picks them. An agent that has a photo calls slates.addPhoto with it.',
  'designs.check': 'What it finds is read by the person, who presses Fix. An agent on the API calls designs.check, whose MCP tool waits for the next directory submission.',
}
/** Not run by a token: an outward write to the person's own Canva. */
const OUTWARD = { 'slates.saveToCanva': 'Saving into a tool outside Slatebox runs only on the person\'s own click on its card.' }
export const DESIGN_ROWS = Object.freeze(DESIGN_ACTIONS.filter(({ needs }) => !needs).map(({ id, call, tool }) => Object.freeze({
  intent: `design.${id}`, actionId: call, card: CARDS[id] ?? 'design', mcpTool: HELD[call] ? null : tool,
  ...((HELD[call] ?? OUTWARD[call]) && { personOnly: true, personOnlyReason: HELD[call] ?? OUTWARD[call] }),
  match(text, ctx) {
    const found = typeof ctx?.design === 'function' ? ctx.design(text) : null
    return found?.id === id ? { args: found.input ?? {} } : null
  },
})))
