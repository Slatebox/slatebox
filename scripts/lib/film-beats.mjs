// A film that goes to each thing, with every landing on a stroke of its music. Pure: seconds in, seconds out.
//
//   onStrokes({ lead, legs, fps, rest }, { bpm, strokes }) → { legs, first, seconds, added, closes, beat, bar }
//     lead    seconds flat before the first way sets out
//     legs    [{ kind: 'lift' | 'move' | 'settle', travel, hold, share?, passes?, answer? }]
//       travel  seconds the camera is on its way      hold    seconds it stays there afterwards, at least
//       share   where in the way it is seen to land; the caller's camera knows. Without it, where the stage's move lands (grid.mjs)
//       passes  [0..1]: when on the way each thing is passed that is called there
//       answer  true: the step that says the answer
//   Each leg comes back with { at (it sets out), travel, hold, lands (heard), calls: [seconds] }. A hold is only ever made longer,
//   never shorter: reading time is a promise. The first landing begins a bar, and so does the last one, on which the last chord lies.
import { LANDS, nearest } from '../../web/app/imports/ui/components/presentations/sound/grid.mjs'

/** The last chord is heard for at least this long, in seconds. */
const CHORD = 1.6
/** So many strokes more than the next one a way may wait for, so that the last landing falls on a bar line. */
const WAITS = 3
const EPS = 1e-6

export function onStrokes({ lead, legs, fps = 30 }, { bpm, strokes = [0, 1, 2, 3] }) {
  const beat = 60 / bpm, bar = 4 * beat, share = (leg) => leg.share ?? LANDS[leg.kind]
  // A picture is there from its own frame on. A landing is heard 0 to one frame after it is seen, never before
  const first = Math.ceil((lead + share(legs[0]) * legs[0].travel) * fps - EPS) / fps, seen = (heard) => Math.floor((heard - first) * fps + EPS) / fps + first
  const early = seen(first) - (lead + share(legs[0]) * legs[0].travel)
  /** The strokes at or after a moment, counted in beats from the first landing. */
  const after = (t) => { const out = []; for (let n = Math.max(0, Math.ceil((t - first) / beat - EPS)); out.length <= WAITS; n += 1) if (strokes.includes(n % 4) && seen(first + n * beat) >= t - EPS) out.push(n); return out }
  /** The way through all legs that waits least and ends on a bar line: at each landing the cheapest way there is kept. */
  let ways = new Map([[0, { cost: 0, path: [0] }]])
  const stays = (k, n) => (k ? seen(first + n * beat) : first) + (1 - share(legs[k])) * legs[k].travel + legs[k].hold
  for (let k = 1; k < legs.length; k += 1) {
    const next = new Map(), last = k === legs.length - 1
    for (const [n, { cost, path }] of ways) {
      const could = stays(k - 1, n) + share(legs[k]) * legs[k].travel
      for (const to of last ? [Math.ceil((could - first) / bar - EPS) * 4, Math.ceil((could - first) / bar - EPS) * 4 + 4] : after(could)) {
        if (seen(first + to * beat) < could - EPS) continue
        const waits = seen(first + to * beat) - could, all = cost + waits ** 2 + 0.02 * waits
        if (!next.has(to) || all < next.get(to).cost - EPS) next.set(to, { cost: all, path: [...path, to] })
      }
    }
    ways = next
  }
  const { path } = [...ways.values()].reduce((best, one) => (one.cost < best.cost ? one : best))
  const heard = path.map((n) => first + n * beat), out = legs.map((leg, k) => {
    const at = (k ? seen(heard[k]) : first - early) - share(leg) * leg.travel
    return { ...leg, at, lands: heard[k], calls: callsOf(leg, at, heard[k], { first, beat }) }
  })
  for (const [k, leg] of out.entries()) if (out[k + 1]) leg.hold = out[k + 1].at - leg.at - leg.travel
  // the close: its last chord on the last landing, or, where the last picture stays long enough, some bars later
  const last = out.at(-1), rest = last.at + last.travel + last.hold - last.lands, closes = Math.max(1, Math.round(rest / bar)), seconds = Math.ceil(Math.max(last.lands + rest, last.lands + (closes - 1) * bar + CHORD) * fps - EPS) / fps
  last.hold = seconds - last.at - last.travel
  return { legs: out, first, seconds, closes, beat, bar, added: seconds - (lead + legs.reduce((sum, one) => sum + one.travel + one.hold, 0)) }
}

/** Things that are passed: called at one pace, each on a beat or half a beat, as near as can be to when the camera is there. */
function callsOf({ travel, passes = [] }, at, lands, grid) {
  if (!passes.length) return []
  const half = 0.5, times = passes.map((u) => at + u * travel), gap = times.length > 1 ? (times.at(-1) - times[0]) / (times.length - 1) : 0
  const each = Math.max(1, Math.round(gap / (grid.beat * half))) * grid.beat * half, middle = (times[0] + times.at(-1)) / 2 - (each * (times.length - 1)) / 2
  let from = nearest(grid, middle, half)
  while (from < at) from += grid.beat * half
  const out = times.map((_, k) => from + k * each)
  // where the music's pace is too far from the camera's, each by itself; and none at the landing, which is the stop's own
  return (Math.abs(out.at(-1) - times.at(-1)) <= grid.beat * 0.75 && out.at(-1) < lands - grid.beat * half + EPS ? out : [...new Set(times.map((t) => nearest(grid, t, half)))]).filter((t) => t >= at && t < lands - 0.2)
}
