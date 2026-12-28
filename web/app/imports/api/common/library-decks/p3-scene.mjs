// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The drawing that stands up in "NIST CSF 2.0 in 10 minutes": the four Tiers as a staircase, and a Profile as the wheel
// with every Function as high as the example meets it. Seen from above it is the wheel; raised, the gap between where
// you are and where you want to be is a height, and that height is the plan. The example is the deck's own (p3-csf.mjs).
import { talk } from '../library-talks/kit.mjs'
import { circ, poly, r1, rect } from '../library-talks/shapes.mjs'

const INK = '#1D1D1F', GOV = '#1F3B63', PAPER = '#F7F5F0'
const [CX, CY, IN, OUT] = [800, 560, 156, 480]
const MET = 180, LOW = 44, FLOOR = 12

export function wheelUp({ functions, tiers }) {
  const w = talk({ name: 'csf', title: 'NIST CSF 2.0 in 10 minutes', summary: '', ground: PAPER, ink: INK, font: 'Inter', form: 'slab', kickerColor: '#7A4B00' })
  const [gv, ...five] = functions, low = new Set(['DE', 'RS', 'RC'])
  const at = (r, deg) => [CX + r * Math.sin((deg * Math.PI) / 180), CY - r * Math.cos((deg * Math.PI) / 180)]
  const wedge = (a, b) => { const p = (r, d) => at(r, d).map(r1).join(' '); return `M${p(OUT, a)}A${OUT} ${OUT} 0 0 1 ${p(OUT, b)}L${p(IN, b)}A${IN} ${IN} 0 0 0 ${p(IN, a)}Z` }
  w.path('wheel-floor', circ(CX, CY, OUT + 40), { fill: '#E4E0D5', t: FLOOR, as: 'the wheel' })
  w.path('wheel-gv', circ(CX, CY, IN - 14), { fill: gv.color, t: MET + 8, b: FLOOR, text: 'GOVERN', size: 42, weight: 700, color: gv.ink, as: 'GOVERN', form: 'cylinder' })
  // (a name is its piece's own words: three pieces lie on one place, and a word laid over them would belong to only one)
  five.forEach((f, k) => {
    const [a, b] = [k * 72 + 1.6, (k + 1) * 72 - 1.6], id = f.code.toLowerCase(), met = !low.has(f.code)
    const named = (color) => ({ text: f.name, size: 48, weight: 700, color })
    w.path(`now-${id}`, wedge(a, b), { fill: met ? f.color : '#C9C6BD', t: met ? MET : LOW, b: FLOOR, as: `${f.name}, today`, ...named(met ? f.ink : INK) })
    if (!met) { w.path(`gap-${id}`, wedge(a, b), { fill: f.color, opacity: 0.32, t: MET - LOW - 4, b: FLOOR + LOW + 3, as: `${f.name}, the gap`, form: 'slab glass', ...named(INK) }); w.path(`goal-${id}`, wedge(a, b), { fill: f.color, t: MET, b: FLOOR, as: `${f.name}, the target`, ...named(f.ink) }) }
  })
  tiers.forEach((name, k) => {
    const x = -3000 + k * 400, high = 90 * (k + 1), top = k === 3
    w.path(`step-${k + 1}`, poly(rect(x, 320, 396, 520)), { fill: ['#DAD6CA', '#C3D0DE', '#93ACC8', GOV][k], t: high, as: `Tier ${k + 1}` })
    w.text(`step-${k + 1}-n`, x + 24, 356, 348, 170, String(k + 1), { size: 150, weight: 700, color: top ? '#FFFFFF' : INK, ax: 'left', b: high + 1 })
    w.text(`step-${k + 1}-t`, x + 24, 560, 348, 130, name.replace(' ', '\n'), { size: 62, weight: 700, color: top ? '#FFFFFF' : INK, ax: 'left', ay: 'top', b: high + 1 })
    w.path(`step-${k + 1}-pin`, circ(x + 198, 770, 24), { fill: '#E07A1F', t: 24, b: high, as: 'a step up', form: 'cylinder' })
  })
  for (let k = 1; k < 4; k += 1) w.link(`step-${k}-pin`, `step-${k + 1}-pin`, { color: '#E07A1F', width: 10 })

  const wheel = ['wheel-*', 'now-*'], stairs = ['step-*'], goal = ['goal-*'], gap = ['gap-*'], lows = ['now-de*', 'now-rs*', 'now-rc*']
  w.step('tiers', { see: stairs, side: 't', cover: 1.15, hide: wheel, lift: { move: 'follow', turn: -22, tilt: 42, lens: 0.7, look: 'day' }, hold: ['step-1', 'step-2', 'step-3', 'step-4'], say: { kicker: 'Four Tiers', words: 'How rigorous are\nyour practices?', size: 0.095 }, ms: 4400 })
  w.step('now', { see: wheel, side: 'l', along: 'start', cover: 1.25, hide: stairs, lift: { turn: 24, tilt: 26, lens: 0.7, look: 'paper' }, hold: ['wheel-floor'], say: { kicker: 'Current Profile · example', words: 'Where\nyou are', size: 0.16 }, ms: 3600 })
  w.step('between', { see: wheel, side: 'l', along: 'end', cover: 1.5, only: gap, hide: stairs, tall: 'b', lift: { turn: -22, tilt: 38, lens: 0.6, look: 'paper' }, lit: ['gap-*', ...lows, 'now-id*', 'now-pr*', 'wheel-floor', 'wheel-gv'], hold: ['now-de', 'now-rs', 'now-rc', 'gap-*'], dim: 0.35, say: { words: 'The gap is\nyour plan', size: 0.13 }, ms: 3400 })
  w.step('goal', { see: wheel, side: 'r', along: 'start', cover: 1.25, only: goal, hide: [...stairs, ...lows], lift: { turn: 18, tilt: 42, lens: 0.7, look: 'day' }, hold: ['wheel-floor'], say: { kicker: 'Target Profile · example', words: 'Where you\nare going', size: 0.14 }, ms: 3700 })
  return w
}
