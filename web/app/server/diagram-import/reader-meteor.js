// The Meteor side of picture or document to diagram (vision.mjs): the one model call, on the feature
// picture-diagram (surface vision.diagram, its model chosen in Admin → AI control, never named here),
// metered as one agent request: the person's free agent requests, then Pro credits, a balance or their
// own key (the meter decides; self-host has none). The person is named explicitly: agents, exec and
// HTTP calls run outside any method.
import { Meteor } from 'meteor/meteor'
import req from '../methods/ai/req'
import { runAIAction } from '../metering/context.mjs'
import { actionEstimateMicros } from '../metering/prices.mjs'
import { refusalDetails } from '../metering/refusal-pay.mjs'
import { problem } from '../actions/errors.mjs'
import { safeFetch } from '../common/safe-fetch.mjs'
import { cleanPhoto } from '../common/photo-clean.mjs'
import { PICTURE_KINDS } from './pictures.mjs'
import { PICTURE_FEATURE, VISION_LIMITS } from './vision.mjs'

// What a link may answer with: a picture, a PDF, a Word document or text.
const LINK_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain', 'text/markdown']

export const pictureReader = {
  /** request: vision.mjs readRequest(...). → { response, cost: { route, micros } } */
  async read(principal, request) {
    try {
      return await runAIAction({ feature: PICTURE_FEATURE, kind: 'ai', estimateMicros: actionEstimateMicros(PICTURE_FEATURE), userId: principal.userId }, async (action) => {
        const response = await req({ feature: PICTURE_FEATURE, ...request, userId: principal.userId })
        return { response, cost: { route: action?.route || 'unmetered', micros: Math.round(action?.spentMicros || 0) } }
      })
    } catch (error) {
      // The meter's refusal (no free agent requests left, no credits) keeps its code and words, as a 402.
      if (error instanceof Meteor.Error && typeof error.error === 'string' && !Number.isInteger(error.status))
        throw problem(402, error.error, error.reason || 'The agent could not read this just now.', refusalDetails(error) ? { details: refusalDetails(error) } : undefined)
      throw error
    }
  },
  /** A picture as the agent sees it: upright, at most 2560 pixels, written again from its pixels (no location, no metadata). */
  clean: (bytes, { who } = {}) => cleanPhoto(bytes, { kinds: PICTURE_KINDS, who }),
  /** A picture or document at a public https address (the SSRF-safe fetcher). → { bytes, contentType } */
  fetch: (url) => safeFetch(url, { contentTypes: LINK_TYPES, maxBytes: VISION_LIMITS.bytes, timeoutMs: 10000 }),
}
