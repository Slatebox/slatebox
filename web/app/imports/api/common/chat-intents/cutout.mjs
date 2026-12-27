// "Cut out the dog", "remove the background from this photo" in Ask Slatebox: a photo note's More > Cut out, by words.
// The cut-out is made in the open page, by the person's own browser (design/cutout.mjs), so the card opens it there. An
// agent with no page calls pictures.cutOut, which answers with the link to that same card and says why. ctx.pictures
// ({ count, selected }) is the photos on this slate; null where cutting out is off or the person may not edit. Pure.
import { cutOutReply, matchCutOut } from '../design/cutout.mjs'

export const CUTOUT_REASON = 'The cut-out is made in the person\'s own browser, so their photo is not sent anywhere to be cut out.'

export const CUTOUT_ROWS = Object.freeze([
  Object.freeze({
    intent: 'picture.cutOut',
    match: (text, ctx) => {
      const found = matchCutOut(text, ctx?.pictures ?? null)
      return found ? { args: found } : null
    },
    actionId: 'pictures.cutOut',
    card: 'cut-out',
    personOnly: true,
    personOnlyReason: CUTOUT_REASON,
    mcpTool: null, // (pictures.cutOut only hands over the link: the click is the person's)
    reply: ({ what, left } = {}) => cutOutReply(what, left),
  }),
])
