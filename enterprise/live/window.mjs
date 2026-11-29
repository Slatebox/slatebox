// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The window: finished sentences of the call, collected until there is enough to fold into the
// ledger (fold.mjs). A window opens with its first final segment and closes
//   - once it has lasted maxSeconds (15), whatever is being said, or
//   - at a pause longer than pauseMs (1.5 s) once it has lasted minSeconds (8).
// Interim segments (a provider's guess it may still change) are never collected: only what the
// provider settled on is read. Times are the server's clock when each segment arrived (at), so a
// pause is real silence on this server, not the provider's own timestamps; t0 and t1 (from the
// session's start) are kept for who said what when. Nothing here is stored: a closed window goes
// to the fold and is forgotten. Pure.
import { LIVE_DEFAULTS } from './config.mjs'

export const WINDOW_LIMITS = Object.freeze({
  // a window's lines and characters at most (a run-on window closes early, never grows past these)
  lines: 60,
  chars: 6000,
})

/** The window's timing in milliseconds, from liveConfig's window (seconds and pauseMs). */
export function windowTiming(window = LIVE_DEFAULTS.window) {
  const w = { ...LIVE_DEFAULTS.window, ...(window || {}) }
  return Object.freeze({ minMs: w.minSeconds * 1000, maxMs: w.maxSeconds * 1000, pauseMs: w.pauseMs })
}

/**
 * timing: windowTiming(config.window). → {
 *   add(segment, at) → boolean       collects a final segment (false: interim, or nothing to read)
 *   due(at) → boolean                whether the open window should close now
 *   close(at) → window | null        the window as the fold reads it, and a fresh one opens with the next segment
 *   drop(speaker, fromMs?)           takes a speaker's lines out of the open window (they opted out):
 *                                    those that start at or after fromMs (ms from the call's start),
 *                                    or all of them without it
 *   open() → boolean, seq() → number  whether a window is collecting, and how many have closed
 * }
 * A closed window: { seq, lines: [{ speaker, text, t0, t1 }], openedAt, lastAt, closedAt, startMs, endMs, speakers }
 */
export function createWindow(timing = windowTiming()) {
  let lines = []
  let chars = 0
  let openedAt = null
  let lastAt = null
  let seq = 0
  return {
    add(segment, at) {
      if (!segment || segment.final !== true) return false
      const text = String(segment.text || '').trim()
      if (!text) return false
      if (openedAt === null) openedAt = at
      lastAt = at
      lines.push({ speaker: segment.speakerLabel || null, text, t0: segment.t0, t1: segment.t1 })
      chars += text.length
      return true
    },
    due(at) {
      if (openedAt === null || !lines.length) return false
      const lasted = at - openedAt
      if (lasted >= timing.maxMs) return true
      if (lines.length >= WINDOW_LIMITS.lines || chars >= WINDOW_LIMITS.chars) return true
      return lasted >= timing.minMs && at - lastAt > timing.pauseMs
    },
    close(at) {
      if (!lines.length) {
        openedAt = null
        return null
      }
      seq += 1
      const out = Object.freeze({
        seq,
        lines: Object.freeze(lines.map((line) => Object.freeze(line))),
        openedAt, lastAt, closedAt: at,
        startMs: Math.min(...lines.map((l) => l.t0)),
        endMs: Math.max(...lines.map((l) => l.t1)),
        speakers: Object.freeze([...new Set(lines.map((l) => l.speaker).filter(Boolean))]),
      })
      lines = []
      chars = 0
      openedAt = null
      lastAt = null
      return out
    },
    drop(speaker, fromMs = null) {
      if (!speaker) return
      const from = Number.isFinite(fromMs) ? fromMs : -Infinity
      lines = lines.filter((line) => line.speaker !== speaker || !(Number(line.t0) >= from))
      chars = lines.reduce((sum, line) => sum + line.text.length, 0)
      if (!lines.length) {
        openedAt = null
        lastAt = null
      }
    },
    open: () => lines.length > 0,
    seq: () => seq,
  }
}
