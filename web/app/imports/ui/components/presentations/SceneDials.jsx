import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { QUIET_MS } from './sceneHands.mjs'
import { LEAN_TOP, STOPS, lightAt, nearestStop, sayLean, sayTurn, saySun, slid, sunAt } from './sceneStops.mjs'

const R = Math.PI / 180
const within = (v, min, max) => Math.min(max, Math.max(min, v))
/** The numbers the hand is changing now (sceneHands.mjs): only what shows them draws again. */
export const useHands = (hands) => useSyncExternalStore(hands.listen, hands.get)

/** A round thing one takes hold of: `at(x, y)` in its own units from its middle. */
function useGrab(hands, size, at) {
  const box = useRef(null)
  const go = (event) => {
    const { left, top, width, height } = box.current.getBoundingClientRect()
    const free = event.altKey
    const x = ((event.clientX - left) / width) * size, y = ((event.clientY - top) / height) * size
    hands.move(() => at(x, y, free), { free })
  }
  return {
    ref: box,
    onPointerDown(event) { if (event.button) return; event.currentTarget.setPointerCapture?.(event.pointerId); hands.take(); go(event) },
    onPointerMove(event) { if (event.currentTarget.hasPointerCapture?.(event.pointerId)) go(event) },
    onPointerUp: () => { void hands.letGo() },
    onPointerCancel: () => { void hands.cancel() },
  }
}
/**
 * A pointer that is down on something with a drag of its own (a slider, the color field), until it is up, wherever that is.
 * → [whether it is down now, onPointerDown]. late: how long what it moved last may still be told after it is up.
 */
export function useDown({ down, up, late = 0 }) {
  const held = useRef(null)
  const latest = useRef(null)
  latest.current = { down, up }
  useEffect(() => () => held.current?.(), [])
  return [() => Boolean(held.current), (event) => {
    if (event.button || held.current) return
    let timer = null
    const over = () => {
      clearTimeout(timer)
      window.removeEventListener('pointerup', lift); window.removeEventListener('pointercancel', lift)
      held.current = null
      latest.current.up?.()
    }
    const lift = () => { if (late) { clearTimeout(timer); timer = setTimeout(over, late) } else over() }
    held.current = over
    window.addEventListener('pointerup', lift); window.addEventListener('pointercancel', lift)
    latest.current.down?.()
  }]
}
/** A choice that is made of many small steps: keep(value) once they have been quiet, and at the latest when what offers it goes. */
export function useLast(keep, quiet = QUIET_MS) {
  const last = useRef({})
  last.current.keep = keep
  const flush = () => { const { timer, value } = last.current; clearTimeout(timer); if (!('value' in last.current)) return; delete last.current.value; last.current.keep(value) }
  useEffect(() => flush, [])
  return { flush, put(value, { held = false } = {}) { clearTimeout(last.current.timer); last.current.value = value; if (!held) last.current.timer = setTimeout(flush, quiet) } }
}
const step = (event) => (event.shiftKey ? 1 : 5)
const TICKS = STOPS.slice(1)

export function Turntable({ hands }) {
  const { turn } = useHands(hands)
  const grab = useGrab(hands, 132, (x, y) => ({ turn: Math.atan2(x - 66, y - 66) / R }))
  const at = (a, r = 50) => [66 + r * Math.sin(a * R), 66 + r * Math.cos(a * R)]
  const [x, y] = at(turn)
  return (
    <div className="sb-scene-dial">
      <svg {...grab} width="132" height="132" viewBox="0 0 132 132" tabIndex={0} role="slider" aria-label="Turn" aria-valuemin={-180} aria-valuemax={180} aria-valuenow={Math.round(turn)} aria-valuetext={sayTurn(turn)} data-scene-turn
        onKeyDown={(event) => {
          const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key]
          if (by) { event.preventDefault(); hands.nudge((_from, now) => ({ turn: ((now.turn + by * step(event) + 540) % 360) - 180 })) }
          if (event.key === 'Home') { event.preventDefault(); hands.nudge((_from, now) => { const stop = nearestStop(now); return { turn: stop.turn, tilt: stop.tilt } }, { free: false }) }
        }}>
        <circle cx="66" cy="66" r="50" className="sb-scene-face" />
        <circle cx="66" cy="66" r="50" className="sb-scene-ring" />
        {TICKS.map((stop) => { const [a, b] = at(stop.turn, 58), [c, d] = at(stop.turn, 63); return <path key={stop.id} d={`M${a} ${b}L${c} ${d}`} className="sb-scene-tick" /> })}
        <rect x="46" y="51" width="40" height="28" rx="4" className="sb-scene-card" />
        <path d="M52 59h18" className="sb-scene-line-a" /><path d="M52 66h28M52 72h20" className="sb-scene-line-b" />
        <circle cx={x} cy={y} r="8.5" className="sb-scene-knob" />
      </svg>
      <b>Turn</b><small>{sayTurn(turn)}</small>
    </div>
  )
}

export function LeanArc({ hands }) {
  const { tilt } = useHands(hands)
  const grab = useGrab(hands, 132, (x, y) => ({ tilt: within(Math.atan2(x - 22, 112 - y) / R, 0, LEAN_TOP) }))
  const at = (a, r = 88) => [22 + r * Math.sin(a * R), 112 - r * Math.cos(a * R)]
  const [x, y] = at(tilt)
  return (
    <div className="sb-scene-dial">
      <svg {...grab} width="132" height="132" viewBox="0 0 132 132" tabIndex={0} role="slider" aria-label="Lean" aria-valuemin={0} aria-valuemax={LEAN_TOP} aria-valuenow={Math.round(tilt)} aria-valuetext={sayLean(tilt)} data-scene-lean
        onKeyDown={(event) => {
          const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key]
          if (by) { event.preventDefault(); hands.nudge((_from, now) => ({ tilt: within(now.tilt + by * step(event), 0, LEAN_TOP) })) }
          if (event.key === 'Home') { event.preventDefault(); hands.nudge((_from, now) => ({ tilt: nearestStop(now).tilt })) }
        }}>
        <path d={`M${at(0).join(' ')}A88 88 0 0 1 ${at(LEAN_TOP).join(' ')}`} className="sb-scene-ring" />
        <path d={`M${at(0).join(' ')}A88 88 0 0 1 ${x} ${y}`} className="sb-scene-ring sb-scene-gone" />
        {[0, ...new Set(TICKS.map((stop) => stop.tilt))].map((tilt_) => { const [a, b] = at(tilt_, 96), [c, d] = at(tilt_, 101); return <path key={tilt_} d={`M${a} ${b}L${c} ${d}`} className="sb-scene-tick" /> })}
        <path d={`M22 110L${at(tilt, 78).join(' ')}`} className="sb-scene-sight" />
        <rect x="4" y="109" width="36" height="7" rx="2.5" className="sb-scene-card" />
        <circle cx={x} cy={y} r="8.5" className="sb-scene-knob" />
      </svg>
      <b>Lean</b><small>{sayLean(tilt)}</small>
    </div>
  )
}

export function LightPad({ hands }) {
  const { light, turn } = useHands(hands)
  const grab = useGrab(hands, 148, (x, y, free) => ({ light: lightAt({ x: (x - 74) / 60, y: (y - 74) / 60 }, hands.get().turn, { free }) }))
  const { from = 45, high = 55 } = light || {}
  const sun = sunAt({ from, high }, turn)
  const x = 74 + sun.x * 60, y = 74 + sun.y * 60
  const said = saySun({ from, high }, turn)
  return (
    <div className="sb-scene-light">
      <svg {...grab} width="148" height="148" viewBox="0 0 148 148" tabIndex={0} role="slider" aria-label="Where the light comes from" aria-valuemin={0} aria-valuemax={359} aria-valuenow={Math.round(from)} aria-valuetext={said} data-scene-sun
        onKeyDown={(event) => {
          const round = { ArrowLeft: 1, ArrowRight: -1 }[event.key], up = { ArrowUp: 1, ArrowDown: -1 }[event.key]
          if (!round && !up) return
          event.preventDefault()
          hands.nudge((_from, now) => ({ light: round ? { from: (now.light.from + round * (event.shiftKey ? 1 : 15) + 360) % 360 } : { high: within(now.light.high + up * (event.shiftKey ? 1 : 5), 25, 86) } }))
        }}>
        <defs><radialGradient id="sb-scene-sky" gradientUnits="userSpaceOnUse" cx={x} cy={y} r="120"><stop offset="0" stopColor="#fff6dd" /><stop offset=".45" stopColor="#eceadb" /><stop offset="1" stopColor="#a9b8ac" /></radialGradient></defs>
        <circle cx="74" cy="74" r="70" fill="url(#sb-scene-sky)" className="sb-scene-pad" />
        <circle cx="74" cy="74" r="35" className="sb-scene-half" />
        <ellipse cx={74 - sun.x * 16} cy={74 - sun.y * 16} rx="21" ry="15" fill="#193c2f" opacity=".22" />
        <rect x="55" y="61" width="38" height="26" rx="4" fill="#fff" stroke="#3f6b50" strokeWidth="1.5" />
        <circle cx={x} cy={y} r="9" fill="#ffd36b" stroke="#8a5a00" strokeWidth="2" />
        {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => <path key={a} d={`M${x + 12 * Math.cos(a * R)} ${y + 12 * Math.sin(a * R)}L${x + 15 * Math.cos(a * R)} ${y + 15 * Math.sin(a * R)}`} stroke="#8a5a00" strokeWidth="2" strokeLinecap="round" />)}
      </svg>
      <p><b>{said}</b>Drag the sun. The middle is overhead, the edge is low and makes long shadows.</p>
    </div>
  )
}

/** A slider with something in the middle: value -1 to 1; `say(value)` its words; `part(value)`: what of the scene it moves. */
export function MiddleSlider({ hands, label, ends, value, say, part, ...rest }) {
  const [isDown, onPointerDown] = useDown({ down: () => hands.take(), up: () => { void hands.letGo() } })
  const onMove = (v) => { if (isDown()) hands.move(() => part(v)); else hands.nudge(() => part(v)) }
  const at = Math.abs(value) < 0.004 ? 0 : value
  return (
    <label className="sb-scene-slide">
      <span className="sb-scene-named"><b>{label}</b><span>{say(at)}</span></span>
      <input type="range" min={-1} max={1} step={0.01} value={at} aria-label={label} aria-valuetext={say(at)} {...rest}
        style={{ '--from': `${50 + Math.min(0, at) * 50}%`, '--to': `${50 + Math.max(0, at) * 50}%` }}
        onChange={(event) => { const v = Number(event.target.value); onMove(Math.abs(v) < 0.04 ? 0 : v) }}
        onPointerDown={onPointerDown} onKeyDown={(event) => {
          // (the middle holds a hand, never a key: a key's step out of it would be taken back)
          const to = slid(at, event.key, event.shiftKey)
          if (to !== null) { event.preventDefault(); onMove(to) }
        }} />
      <span className="sb-scene-ends"><span>{ends[0]}</span><span>{ends[1]}</span></span>
    </label>
  )
}
// how close: as the step is framed by itself in the middle (not the same as nothing cut), half of it and two and a half times it at the ends
const toNear = (v) => (v < 0 ? 1 + v * 0.5 : 1 + v * 1.5)
const fromNear = (near) => (near < 1 ? (near - 1) / 0.5 : (near - 1) / 1.5)
export function Closer({ hands }) {
  const { near } = useHands(hands)
  return <MiddleSlider hands={hands} label="Closer" ends={['Further', 'Closer']} value={fromNear(near)} data-scene-near say={(v) => (v === 0 ? 'Automatic' : `${toNear(v).toFixed(1)} times`)} part={(v) => ({ near: toNear(v) })} />
}
export function LightSliders({ hands }) {
  const { light } = useHands(hands)
  return <>
    <MiddleSlider hands={hands} label="Strength" ends={['Soft', 'Strong']} value={(light?.strength ?? 1) - 1} data-scene-strength say={(v) => (v === 0 ? 'As the light has it' : v < 0 ? 'Softer' : 'Stronger')} part={(v) => ({ light: { strength: 1 + v } })} />
    <MiddleSlider hands={hands} label="Warmth" ends={['Cool', 'Warm']} value={light?.warmth ?? 0} data-scene-warmth say={(v) => (v === 0 ? 'No tint' : v < 0 ? 'Cooler' : 'Warmer')} part={(v) => ({ light: { warmth: v } })} />
  </>
}

/** How long the talk takes to a step: kept once the slider is let go. */
export function LengthSlider({ ms, usual, onKeep }) {
  const [value, setValue] = useState(ms ?? usual)
  useEffect(() => { setValue(ms ?? usual) }, [ms, usual])
  const last = useLast((to) => { if (to !== (ms ?? usual)) onKeep(to) })
  const [isDown, onPointerDown] = useDown({ up: last.flush })
  const said = `${(value / 1000).toFixed(1)} seconds`
  return (
    <label className="sb-scene-slide">
      <span className="sb-scene-named"><b>Length</b><span>{ms === undefined && value === usual ? `Automatic, ${said}` : said}</span></span>
      <input type="range" min={400} max={6000} step={100} value={value} aria-label="Length" aria-valuetext={said} data-scene-length style={{ '--from': '0%', '--to': `${((value - 400) / 5600) * 100}%` }}
        onChange={(event) => { const to = Number(event.target.value); setValue(to); last.put(to, { held: isDown() }) }}
        onPointerDown={onPointerDown} />
      <span className="sb-scene-ends"><span>Quick</span><span>Slow</span></span>
    </label>
  )
}
