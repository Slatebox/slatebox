// Where a scene stops when somebody turns or lights it, and how it is said in words: the same for the hand on the slate,
// the dials, the keys and the chat. Degrees as a step keeps them (presentation-lift.mjs). Pure, no page.
import { wrapTurn } from '../../../api/common/presentation-lift.mjs'

/** The angles with a name. A stop with no lens leaves it to Slatebox. */
export const STOPS = Object.freeze([
  { id: 'flat', name: '2D' },
  { id: 'front', name: 'Front', turn: 0, tilt: 38 },
  { id: 'left', name: 'Left', turn: -32, tilt: 42 },
  { id: 'right', name: 'Right', turn: 32, tilt: 42 },
  { id: 'low', name: 'Low', turn: -16, tilt: 68, lens: 0.8 },
  { id: 'behind', name: 'Behind', turn: 180, tilt: 46 },
])
/** As far as a hand leans a scene, less where the engine's part for scenes is not to be had; and what is flat when it lets go. */
export const LEAN_TOP = 88
export const LEAN_FLAT = 9
/** Degrees for a pixel of the hand, as the engine's own view has it. */
const PER_PIXEL = 0.35

const within = (v, min, max) => Math.min(max, Math.max(min, v))
const apart = (a, b) => Math.abs(wrapTurn(a - b))

/** The angle after the hand moved so many pixels, before any stop. */
export const dragged = ({ turn, tilt }, dx, dy, top = LEAN_TOP) => ({ turn: wrapTurn(turn - dx * PER_PIXEL), tilt: within(tilt - dy * PER_PIXEL, 0, top) })

/** The stop an angle is caught by: → { turn, tilt, stop } (stop: its id, 'side' for a quarter turn, or null). free: none (Alt). */
export function caught({ turn, tilt }, { free = false } = {}) {
  if (free) return { turn, tilt, stop: null }
  if (tilt <= LEAN_FLAT) return { turn, tilt, stop: 'flat' }
  for (const stop of STOPS) if (stop.id === 'left' || stop.id === 'right' || stop.id === 'low') {
    if (apart(turn, stop.turn) <= 5 && Math.abs(tilt - stop.tilt) <= 5) return { turn: stop.turn, tilt: stop.tilt, stop: stop.id }
  }
  for (const [at, stop] of [[0, 'front'], [180, 'behind'], [90, 'side'], [-90, 'side']]) if (apart(turn, at) <= 4) return { turn: at, tilt, stop }
  return { turn, tilt, stop: null }
}
/** The stop nearest to an angle, for Home on a dial: never flat. */
export const nearestStop = ({ turn, tilt }) => STOPS.slice(1).reduce((best, stop) => (apart(turn, stop.turn) + Math.abs(tilt - stop.tilt) < apart(turn, best.turn) + Math.abs(tilt - best.tilt) ? stop : best))
/** The stop a scene stands on exactly, for its button. */
export const stopAt = ({ turn, tilt }) => STOPS.slice(1).find((stop) => apart(turn, stop.turn) < 0.6 && Math.abs(tilt - stop.tilt) < 0.6)?.id ?? null
/** What a stop writes on a step: its lens too, or none of its own. */
export const stopFields = ({ turn, tilt, lens }) => ({ set: { turn, tilt, ...(lens && { lens }) }, unset: lens ? [] : ['lens'] })

// ── the sun over its pad ──
const HIGH = [25, 86]
/** Where the sun is on a round pad seen from above, -1 to 1, y down: the middle is overhead, the rim is low. The pad turns with the scene. */
export function sunAt({ from, high }, turn = 0) {
  const a = ((from - turn) * Math.PI) / 180, r = (HIGH[1] - within(high, ...HIGH)) / (HIGH[1] - HIGH[0])
  return { x: r * Math.cos(a), y: -r * Math.sin(a) }
}
/** The light for a place on the pad; it catches on eight directions of the screen. */
export function lightAt({ x, y }, turn = 0, { free = false } = {}) {
  const r = Math.min(1, Math.hypot(x, y))
  let a = (Math.atan2(-y, x) * 180) / Math.PI
  const near = Math.round(a / 45) * 45
  if (!free && r > 0.08 && Math.abs(a - near) <= 6) a = near
  return { from: ((Math.round(a + turn) % 360) + 360) % 360, high: Math.round(HIGH[1] - r * (HIGH[1] - HIGH[0])) }
}

// ── in words ──
const whole = (n) => Math.round(Math.abs(n))
export function sayTurn(turn) {
  const n = whole(turn)
  if (n < 1) return 'Straight on'
  if (n > 179) return 'From behind'
  return `${n}° to the ${turn < 0 ? 'left' : 'right'}`
}
/** Where a key takes a slider with a middle, -1 to 1: always out of the middle, and through it exactly. null: not one of its keys. */
export function slid(at, key, fine = false) {
  if (key === 'Home') return 0
  const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[key]
  if (!by) return null
  const to = within(at + by * (fine ? 0.02 : 0.1), -1, 1)
  return Math.abs(to) < 0.004 ? 0 : to
}
export const sayLean = (tilt) => (tilt <= LEAN_FLAT ? '2D' : `${whole(tilt)}° back`)
export const sayAngle = ({ turn, tilt }) => (tilt <= LEAN_FLAT ? '2D' : `${sayTurn(turn)} · leaning ${whole(tilt)}°`)
const SIDES = ['the right', 'the upper right', 'the top', 'the upper left', 'the left', 'the lower left', 'the bottom', 'the lower right']
export const sideOf = (from) => SIDES[Math.round((((from % 360) + 360) % 360) / 45) % 8]
/** How the light stands to somebody who looks at the scene. */
export function saySun({ from, high }, turn = 0) {
  if (high >= 78) return 'From above'
  return `From ${sideOf(from - turn)}, ${high < 45 ? 'low' : 'high'}`
}
export const sayMs = (ms) => `${(ms / 1000).toFixed(1).replace(/\.0$/, '')} second${ms === 1000 ? '' : 's'}`
export const SPACE_NAMES = Object.freeze({ stars: 'Night with stars', paper: 'Paper', drafting: 'Drafting' })
const BEHIND = { stars: 'stars behind', paper: 'paper behind', drafting: 'drafting paper behind' }
const LOOK_WORDS = { day: 'daylight', dusk: 'dusk light', night: 'night light', paper: 'paper light', drafting: 'drafting light' }

/** What a change of a scene did: 'from the left, light from the right, stars behind'. set: the fields written; ask: what was asked for. */
export function sayScene(set, { by = null, unset = [] } = {}) {
  const out = []
  if (set.turn !== undefined || set.tilt !== undefined) {
    const stop = set.turn !== undefined && set.tilt !== undefined && stopAt(set)
    const turned = (turn) => (whole(turn) < 1 ? 'straight on' : whole(turn) > 179 ? 'from behind' : `turned ${sayTurn(turn)}`)
    out.push(stop ? { front: 'straight on', left: 'from the left', right: 'from the right', low: 'a low angle', behind: 'from behind' }[stop]
      : [set.turn !== undefined && !(by?.tilt && !by.turn) && turned(set.turn), set.tilt !== undefined && !(by?.turn && !by.tilt) && `leaning ${whole(set.tilt)}°`].filter(Boolean).join(', '))
  }
  if (set.near !== undefined) out.push(by?.near < 1 ? 'further away' : by?.near ? 'closer' : `${set.near} times as close`)
  if (set.x !== undefined && (by?.x || !by)) out.push(`moved to the ${(by?.x ?? set.x) < 0 ? 'left' : 'right'}`)
  if (set.y !== undefined && (by?.y || !by)) out.push(`moved ${(by?.y ?? set.y) < 0 ? 'down' : 'up'}`)
  if (set.look) out.push(LOOK_WORDS[set.look] || `${set.look} light`)
  if (set.light) {
    const { from, high, strength, warmth } = set.light
    if (from !== undefined) out.push(`light from ${sideOf(from)}`)
    else if (high >= 78) out.push('light from above')
    if (from !== undefined && high >= 78) out.push('high up')
    if (high !== undefined && high < 30) out.push('long shadows')
    else if (high >= 70 && high < 78) out.push('short shadows')
    if (strength !== undefined) out.push(strength === 0 ? 'no shadows' : strength < 1 ? 'softer light' : 'stronger light')
    if (warmth !== undefined) out.push(warmth < 0 ? 'cooler light' : warmth > 0.7 ? 'golden light' : warmth > 0 ? 'warmer light' : 'light with no tint')
  }
  if (unset.includes('light.strength')) out.push('shadows again')
  if (set.space) out.push(BEHIND[set.space.name] || (set.space.color ? `${set.space.color} behind` : 'a gradient behind'))
  else if (unset.includes('space')) out.push('the slate\'s own background')
  if (set.glide) out.push(set.glide.cut ? 'a cut, with no glide' : [set.glide.feel === 'swoop' ? 'swoops in' : 'glides in', set.glide.ms && `for ${sayMs(set.glide.ms)}`].filter(Boolean).join(' '))
  else if (unset.includes('glide')) out.push('the usual glide')
  return out.filter(Boolean).join(', ') || 'changed'
}

/** The step a key goes to from another: the next one that way that can be chosen, or the one it is on. */
export function stepTo(at, by, can, count) {
  for (let k = at + by; k >= 0 && k < count; k += by) if (can(k)) return k
  return at
}
/** The one step the Tab key comes to: this one, or the nearest that can be chosen, the next one first. */
export function stepHome(at, can, count) {
  if (can(at)) return at
  const [after, before] = [stepTo(at, 1, can, count), stepTo(at, -1, can, count)]
  return after === at ? before : before === at || after - at <= at - before ? after : before
}

/**
 * The panel, the strip, the controls and the stage on a screen of this size: boxes in px, none on another. The stage keeps
 * the screen's own shape. On a narrow screen the controls and the strip run along the foot, under the panel too. tight: a
 * low panel, with smaller things in it; tiny: one that scrolls as a whole. shape: { w, h }, that of a video the stage is seen in, or
 * null. low: a phone on its side and the like, where the steps' strip and what stands beside it would leave no room to see the slate:
 * there is none there, and no shapes to choose from (strip, total, tools, shapes: null).
 */
export function sceneLayout({ width, height }, shape = null) {
  const GAP = 12, PANEL = 328, STRIP = 137, TOTAL = 64, TOOLS = 140, BAR = 68, BAR_WIDE = 684 // (the bar with every button of its own, 2D | 3D and the sound among them)
  const beside = width - PANEL - 3 * GAP
  const under = beside < BAR_WIDE
  const low = under && height < 520, page = low ? null : shape, SHAPES = low ? 0 : 40
  const foot = low ? BAR + 2 * GAP : STRIP + BAR + 3 * GAP
  const long = under ? width - 2 * GAP : beside
  const tall = height - GAP - (under ? foot : GAP)
  const room = { left: GAP, top: GAP + SHAPES, width: beside, height: Math.max(120, height - foot - GAP - SHAPES) }
  const [across, down] = page ? [page.w, page.h] : [width, height], k = Math.min(room.width / across, room.height / down)
  const stage = { width: Math.round(across * k), height: Math.round(down * k) }
  // On a window that is no phone its picture is none either: a talk under 600 wide and upright cuts its wide steps (liftStage.mjs).
  if (!page && width >= 600 && stage.width < 600) stage.height = Math.min(stage.height, stage.width)
  stage.left = Math.round(room.left + (room.width - stage.width) / 2)
  stage.top = Math.round(room.top + (room.height - stage.height) / 2)
  return {
    stage,
    low,
    // (over the stage, always in the same place: which shape it is seen in)
    shapes: low ? null : { left: GAP, top: GAP, width: beside, height: SHAPES - 8 },
    bar: { left: GAP, width: long, bottom: low ? GAP : STRIP + 2 * GAP, height: BAR },
    // beside the steps: how long all of them are
    total: low ? null : { left: GAP, bottom: GAP, width: TOTAL, height: STRIP },
    strip: low ? null : { left: 2 * GAP + TOTAL, bottom: GAP, width: long - TOTAL - TOOLS - 2 * GAP, height: STRIP },
    // and behind them: one more, other notes, fewer
    tools: low ? null : { left: GAP + long - TOOLS, bottom: GAP, width: TOOLS, height: STRIP },
    panel: { right: GAP, top: GAP, width: PANEL, height: tall },
    tight: tall < 740,
    tiny: tall < 560,
    // a scene set by hand has a row more: a little less air, and all of it is in sight
    snug: tall >= 740 && tall < 800,
    // its buttons stay in sight while a very low panel scrolls, as long as there is room beside them
    held: tall >= 420 && tall < 560,
  }
}
