// The delight kit (owner 2026-12-03): one module for every smart component that takes a contribution, the canvas's
// knowledge check strip and the guided course player alike. What an event plays is data (api/common/delight.mjs
// delightFor); this plays it:
//   ripple / pulse / glow / shake (engine, nodeId)  an effect on one note, drawn by the engine (slate.effect); the
//                                                     legacy Raphael shape has none and plays nothing
//   celebrate({ size, origin, reason })             a burst of confetti (its module loads only now); with reduced
//                                                     motion a calm, still "well done" for a moment instead
//   playDelight(plan, { engine, nodeId, laneNodeId }) one event's plan, all of it
//   play(sound) / soundsOn() / setSoundsOn(on)      sounds, off until turned on, one setting for all
import { play, soundsOn, setSoundsOn, onSoundsChange } from './sounds'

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
const EFFECTS = { ripple, pulse, glow, shake }

// A calm, still success: a small note over the page, gone after a moment. No motion.
function stillSuccess(reason) {
  if (typeof document === 'undefined') return false
  const note = document.createElement('div')
  note.setAttribute('role', 'status')
  note.setAttribute('data-celebration', 'still')
  note.textContent = reason === 'credential' ? '✓ Certificate earned' : reason === 'finish' ? '✓ Course complete' : '✓ Passed'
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

/** One event's plan (delightFor): the note's effect, its lane's, the sound and the burst. */
export function playDelight(plan, { engine = null, nodeId = null, laneNodeId = null, origin = null, reason = 'pass' } = {}) {
  if (!plan) return false
  if (plan.node) EFFECTS[plan.node]?.(engine, nodeId)
  if (plan.lane) EFFECTS[plan.lane]?.(engine, laneNodeId)
  if (plan.sound) play(plan.sound)
  if (plan.burst) celebrate({ size: plan.burst, origin, reason })
  return true
}
