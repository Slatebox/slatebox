// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The one input format every audio source becomes, before anything reads what was said:
//   { sessionId, source, speakerLabel?, text, final, t0, t1 }
//     source        'device' (a browser's tab or microphone), 'daily' (a Slatebox huddle),
//                   'zoom.rtms' (Zoom's live meeting audio), 'zoom.after' (a past meeting's transcript)
//     speakerLabel  who spoke, as the source knows them: 'Speaker 2' from a provider's diarization,
//                   or a participant's name from Zoom or Daily; absent when nobody can tell
//     text          what was said, one line (never stored past the transcript's retention)
//     final         false for an interim guess the provider may still change
//     t0, t1        when it was said, in milliseconds from the session's start
// Each speech-to-text adapter (enterprise/server/live/stt) and the Zoom import produce segments
// through segment() below, so the window and fold (later parts) read one checked shape. Pure.
import { keptText } from '/imports/api/common/kept-text.mjs'

export const INPUT_SOURCES = Object.freeze(['device', 'daily', 'zoom.rtms', 'zoom.after'])
export const INPUT_LIMITS = Object.freeze({
  // one segment's text: a long sentence or two; a provider's run-on result is cut, never refused
  text: 2000,
  speakerLabel: 80,
  sessionId: 80,
  // a session lasts at most 8 hours (config.mjs sessionMinutes) and an import's meeting a day
  maxMs: 24 * 60 * 60 * 1000,
})

export class InputError extends Error {
  constructor(message) {
    super(message)
    this.name = 'InputError'
  }
}

const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g
const oneLine = (text, max) => text.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
const SESSION_ID = /^[A-Za-z0-9_:-]{1,80}$/
const time = (value) => Number.isFinite(value) && value >= 0 && value <= INPUT_LIMITS.maxMs

/**
 * One segment, checked and normalized: text and the label on one line and cut to their limits,
 * times whole milliseconds. Throws InputError for a shape that is not a segment (an unknown source,
 * no session, times out of order); an empty text is not a segment either.
 */
export function segment({ sessionId, source, speakerLabel = null, text, final, t0, t1 } = {}) {
  if (typeof sessionId !== 'string' || !SESSION_ID.test(sessionId)) throw new InputError('A segment names its session.')
  if (!INPUT_SOURCES.includes(source)) throw new InputError(`A segment's source is one of ${INPUT_SOURCES.join(', ')}.`)
  if (typeof final !== 'boolean') throw new InputError('A segment says whether it is final.')
  if (!time(t0) || !time(t1) || t1 < t0) throw new InputError('A segment has its times in order, in milliseconds from the start.')
  if (typeof text !== 'string') throw new InputError('A segment carries text.')
  // what was said stays as it was written (3² is not 32); a speaker's label is compared, so it is folded
  const said = oneLine(keptText(text), INPUT_LIMITS.text)
  if (!said) throw new InputError('A segment carries text.')
  const label = speakerLabel === null || speakerLabel === undefined ? null : oneLine(String(speakerLabel).normalize('NFKC'), INPUT_LIMITS.speakerLabel) || null
  return Object.freeze({ sessionId, source, ...(label && { speakerLabel: label }), text: said, final, t0: Math.round(t0), t1: Math.round(t1) })
}

/** Whether a value is a segment as segment() makes it (no throw). */
export function isSegment(value) {
  try {
    segment(value)
    return true
  } catch {
    return false
  }
}

/** A provider's own speaker number (0-based, as Deepgram's diarization gives it) as a label. */
export const diarizedLabel = (n) => (Number.isInteger(n) && n >= 0 && n < 1000 ? `Speaker ${n + 1}` : null)
