// The delight kit (owner 2026-12-03): one module for every smart component that takes a contribution, the canvas's
// knowledge check strip and the guided course player alike. What an event plays is data (api/common/delight.mjs
// delightFor); this plays it:
//   ripple / pulse / glow / shake (engine, nodeId)  an effect on one note, drawn by the engine (slate.effect); the
//                                                     legacy Raphael shape has none and plays nothing
//   celebrate({ size, origin, reason })             a burst of confetti (its module loads only now); with reduced
//                                                     motion a calm, still "well done" for a moment instead
//   playDelight(plan, { engine, nodeId, laneNodeId, pathIds }) one event's plan, all of it; with reduced motion its
//                                                     still form (stillPlan: a still outline, never a shake)
//   playBeats(kind, beats, { engine, nodeOf })       a round 2 moment (api/common/delight.mjs dropDelight,
//                                                     gradedInteractionDelight, revealDelight), beat by beat
//   play(sound) / soundsOn() / setSoundsOn(on)      sounds, off until turned on, one setting for all
import { play, soundsOn, setSoundsOn, onSoundsChange } from './sounds'
import { STILL_COLOR, delightFor, stillPlan } from '../../api/common/delight.mjs'

export { play, soundsOn, setSoundsOn, onSoundsChange }

export function prefersReducedMotion() {
  try { return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) } catch { return false }
}

const effect = (kind) => (engine, nodeId, options = {}) => {
  try { return Boolean(nodeId && engine?.effect?.(nodeId, kind, options)) } catch { return false }
}
export const ripple = effect('ripple')
export const pulse = effect('pulse')
export const glow = effect('glow')
export const shake = effect('shake')
// a still outline in a neutral color (reduced motion's ripple or pulse): says nothing about right or wrong
const still = (engine, nodeId) => glow(engine, nodeId, { color: STILL_COLOR })
const EFFECTS = { ripple, pulse, glow, shake, still }

/** An effect across notes (round 2: flow, travel, sweep): from the first id along the rest. */
export function pathEffect(engine, ids, kind) {
  const list = (Array.isArray(ids) ? ids : []).filter(Boolean)
  if (!list.length) return false
  try { return Boolean(engine?.effect?.(list[0], kind, { path: list.slice(1) })) } catch { return false }
}

// What the calm, still success says for the feedback bursts outside a course.
const STILL_WORDS = Object.freeze({ added: '✓ Added',
  revealed: '✓ Results are in', tally: '✓ Thanks, the counts are in', landed: '✓ Your board is ready', kept: '✓ Saved to My slates', copied: '✓ Link copied' })

// A calm, still success: a small note over the page, gone after a moment. No motion.
function stillSuccess(reason) {
  if (typeof document === 'undefined') return false
  const note = document.createElement('div')
  note.setAttribute('role', 'status')
  note.setAttribute('data-celebration', 'still')
  note.textContent = reason === 'credential' ? '✓ Certificate earned' : reason === 'finish' ? '✓ Course complete' : reason === 'done' ? '✓ All done' : STILL_WORDS[reason] ?? '✓ Passed'
  Object.assign(note.style, { position: 'fixed', left: '50%', top: '18%', transform: 'translateX(-50%)', zIndex: '2147483000', pointerEvents: 'none',
    background: '#e8f5e9', color: '#1b5e20', border: '1px solid #a5d6a7', borderRadius: '10px', padding: '10px 18px', font: '600 16px system-ui, sans-serif' })
  document.body.appendChild(note)
  setTimeout(() => note.remove(), 2200)
  return true
}

/** A burst of confetti over the page: small, medium or big. Resolves once it has gone. */
export async function celebrate({ size = 'medium', origin = null, reason = 'pass' } = {}) {
  if (prefersReducedMotion()) return stillSuccess(reason)
  try {
    const { burst } = await import('./confetti')
    return await burst({ size, origin })
  } catch { return false }
}

/**
 * One event's plan (delightFor): the note's effect, its lane's, a path's, the sound and the burst. With reduced motion
 * the plan's still form plays (stillPlan): still outlines instead of motion, a path's end note glowing, never a shake.
 */
export function playDelight(plan, { engine = null, nodeId = null, laneNodeId = null, pathIds = null, origin = null, reason = 'pass' } = {}) {
  if (!plan) return false
  const use = prefersReducedMotion() ? stillPlan(plan) : plan
  if (!use) return false
  if (use.node) EFFECTS[use.node]?.(engine, nodeId)
  if (use.lane) EFFECTS[use.lane]?.(engine, laneNodeId)
  if (use.path) pathEffect(engine, pathIds, use.path)
  if (use.pathEnd) EFFECTS[use.pathEnd]?.(engine, (pathIds || []).filter(Boolean).slice(-1)[0] ?? null)
  if (use.sound) play(use.sound)
  if (use.burst) celebrate({ size: use.burst, origin, reason })
  return true
}

/**
 * A round 2 moment, beat by beat: each beat's event (the kind's, or the board's own celebrate map) on its cards' notes
 * (`nodeOf(cardId)` names a card's note) or along its path. Returns the timers, so a host that moves on can clear them.
 */
export function playBeats(kind, beats, { engine = null, nodeOf = (id) => id, declared = null, reason = 'pass' } = {}) {
  return (Array.isArray(beats) ? beats : []).map((beat) => setTimeout(() => {
    const plan = delightFor(kind, beat.event, declared)
    const nodes = (beat.cards || []).map(nodeOf)
    const pathIds = (beat.path || []).map(nodeOf)
    if (!nodes.length) playDelight(plan, { engine, pathIds, reason })
    // one sound and one burst for the beat, however many notes it lights
    else nodes.forEach((nodeId, i) => playDelight(i === 0 || !plan ? plan : { ...plan, sound: null, burst: null }, { engine, nodeId, pathIds, reason }))
  }, Math.max(0, beat.delay || 0)))
}

/**
 * One event of one kind (delightFor), played: what cheer.js calls once the kit has loaded. `quiet`: the effects alone
 * (a second copy of the same note: its sound and burst played already).
 */
export function playKind(kind, event, options = {}) {
  const { declared = null, quiet = false, ...rest } = options
  const plan = delightFor(kind, event, declared)
  return playDelight(plan && quiet ? { ...plan, sound: null, burst: null } : plan, rest)
}
