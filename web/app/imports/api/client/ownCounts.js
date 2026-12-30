// The page's reports of what a server counts for itself (own-counts.mjs): a video being made, a copy opened of a shared
// presentation, Keep, Discard and a refusal in Ask Slatebox. Nothing with Do Not Track or Global Privacy Control, from a crawler
// or a student. Fire and forget: never in the person's way.
import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../common/constants'
import { isStudentAnywhere } from '../common/classroom.mjs'
import { lengthClass, ownCounted, refusedReason, sizeClass, videoReason } from '../common/own-counts.mjs'
import { privacySignal, readRemembered, uncountedBrowser } from '../common/growth.mjs'

function send(input) {
  try {
    if (!Meteor.userId() || !ownCounted(Meteor.settings) || privacySignal() || isStudentAnywhere(Meteor.user())) return
    const remembered = readRemembered()
    if (uncountedBrowser({ location: window.location, remembered })) return
    Meteor.callAsync(CONSTANTS.methods.growth.own, {
      ...input, probe: remembered?.p === 1,
      // a new guest's own record can be a moment behind: the source their browser remembers says it then
      ...(input.step === 'copied' && { source: remembered?.s ?? null, campaign: remembered?.c ?? null }),
    }).catch(() => {})
  } catch { /* not counted */ }
}

/** step: 'started' | 'finished' | 'failed'; made: the video, { shape, seconds }; then { bytes } or { error }. */
export function countVideo(step, { shape, seconds }, { bytes, error } = {}) {
  send({ step, kind: step === 'failed' ? videoReason(error) : [shape, lengthClass(seconds), ...(step === 'finished' ? [sizeClass(bytes)] : [])].join('-') })
}

/** shareId: the copy just made; door: 'library' | 'link'. The server counts it only when a presentation came along. */
export const countCopy = (shareId, door) => { if (shareId) send({ step: 'copied', shareId, kind: door }) }

/** What the person did with what the agent showed: 'kept' | 'discarded'. */
export const countPreview = (step) => send({ step })
/** Ask Slatebox answered with a refusal or a failure: only which sort (refusedReason). */
export const countRefused = (error) => send({ step: 'refused', kind: refusedReason(error) })
