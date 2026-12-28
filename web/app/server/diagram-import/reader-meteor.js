// The Meteor side of picture or document to diagram (vision.mjs): the one model call, on the feature
// picture-diagram (surface vision.diagram, its model chosen in Admin → AI control, never named here),
// metered as one agent request: the person's free agent requests, then Pro credits, a balance or their
// own key (the meter decides; self-host has none). The person is named explicitly: agents, exec and
// HTTP calls run outside any method.
import { Meteor } from 'meteor/meteor'
import req from '../methods/ai/req'
import { withHeldFiles } from '../methods/ai/held-file.mjs'
import { markNothingMade, runAIAction } from '../metering/context.mjs'
import { actionEstimateMicros } from '../metering/prices.mjs'
import { refusalDetails } from '../metering/refusal-pay.mjs'
import { problem } from '../actions/errors.mjs'
import { safeFetch } from '../common/safe-fetch.mjs'
import { PHOTO_CLEAN_LIMITS, cleanPhoto } from '../common/photo-clean.mjs'
import { IMPORT_LIMITS } from './common.mjs'
import { PICTURE_KINDS } from './pictures.mjs'
import { PICTURE_FEATURE } from './vision.mjs'
import { IMPORT_MAX_BYTES } from '../../imports/api/common/diagram-formats.mjs'

// What a link may answer with: a picture, a PDF, a Word document or text.
const LINK_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain', 'text/markdown']

export const pictureReader = {
  /** request: vision.mjs readRequest(...). usable(response) throws for an answer nothing can be drawn from. → { response, cost: { route, micros } } */
  async read(principal, request, { usable = null } = {}) {
    try {
      return await runAIAction({ feature: PICTURE_FEATURE, kind: 'ai', estimateMicros: actionEstimateMicros(PICTURE_FEATURE), userId: principal.userId, allOrNothing: true }, async (action) => {
        const response = await withHeldFiles(request, (light) => req({ feature: PICTURE_FEATURE, ...light, userId: principal.userId }))
        // nothing that can be drawn: it throws here, inside the request, so the reading costs nothing
        if (!response?.abort) usable?.(response)
        else markNothingMade()
        return { response, cost: { route: action?.route || 'unmetered', micros: Math.round(action?.spentMicros || 0) } }
      })
    } catch (error) {
      // The meter's refusal (no free agent requests left, no credits) keeps its code and words, as a 402.
      if (error instanceof Meteor.Error && typeof error.error === 'string' && !Number.isInteger(error.status))
        throw problem(402, error.error, error.reason || 'The agent could not read this just now.', refusalDetails(error) ? { details: refusalDetails(error) } : undefined)
      throw error
    }
  },
  /** A picture as the agent sees it: upright, at most 2560 pixels, written again from its pixels (no location, no metadata). As large as
   *  any file here may be: what it takes to open is bounded by its pixels. */
  clean: (bytes, { who } = {}) => cleanPhoto(bytes, { kinds: PICTURE_KINDS, who, limits: { ...PHOTO_CLEAN_LIMITS, maxBytes: IMPORT_MAX_BYTES } }),
  /** A picture or document at a public https address (the SSRF-safe fetcher). → { bytes, contentType } */
  fetch: (url, { maxBytes = IMPORT_LIMITS.bytes } = {}) => safeFetch(url, { contentTypes: LINK_TYPES, maxBytes: Math.min(maxBytes, IMPORT_MAX_BYTES), timeoutMs: 20000 }),
}
