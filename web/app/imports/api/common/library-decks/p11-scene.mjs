// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The drawing that stands up in "Zero trust, explained": a walled town seen from above. Flat it is a plan; raised, the
// wall is really a wall, with one gate and nobody behind it, until it goes and every building has a gate of its own. Then
// CISA's maturity model as a building (five pillars standing on three slabs) and its four stages as a staircase.
// Every word here is the deck's own (p11-zero-trust.mjs names the sources).
import { ROLE_ICONS } from '../architecture/role-icons.mjs'
import { talk } from '../library-talks/kit.mjs'
import { circ, holePoly, ngon, poly, r1, rect, smooth, blobPts } from '../library-talks/shapes.mjs'

const MINT = '#5BE3B0', BONE = '#F1EFE6', STONE = '#C9C3B2', SHADE = '#A59E8B', RED = '#FF6B5B', LAND = '#1F4A3D', WATER = '#2F6F8F', DARK = '#0D1F1A', AMBER = '#FFC857'
const glyph = (key) => ({ name: key, d: ROLE_ICONS[key].d, fillRule: ROLE_ICONS[key].fillRule === 'evenodd' ? 'evenodd' : 'nonzero' })
const [CX, CY] = [800, 520]
const HOUSES = [['files', 'folder', 600, 440], ['data', 'database', 800, 370], ['mail', 'inbox', 1000, 440], ['code', 'code', 640, 620], ['apps', 'server', 960, 620]]

export function town({ pillars, beams, stages }) {
  const w = talk({ name: 'zero-trust', title: 'Zero trust, explained', summary: '', ground: DARK, ink: BONE, font: 'Inter', titleFont: 'Manrope', form: 'slab', kickerColor: MINT })
  // the land, the moat around it and the bridge
  const ring = (r, a = 22.5) => ngon(CX, CY, r, 8, a - 90)
  w.path('town-moat', smooth(blobPts(CX, CY, 520, 500, 3, 0.05)), { fill: WATER, t: 4, as: 'moat' })
  w.path('town-land', smooth(blobPts(CX, CY, 432, 414, 5, 0.03)), { fill: LAND, t: 10, b: 4, as: 'land' })
  w.path('town-bridge', poly(rect(748, 858, 104, 220)), { fill: '#B08A5B', t: 8, b: 8, as: 'bridge' })
  // the wall: eight sides, a tower at every corner, open only at the gate
  const out = ring(350), inn = ring(312), [gx, gap] = [CX, 62]
  const low = (pts) => pts.filter(([, y]) => y > CY).reduce((top, [, y]) => Math.max(top, y), 0), [yo, yi] = [low(out), low(inn)]
  const start = out.findIndex(([x, y]) => y > yo - 1 && x < CX), order = (pts, from) => Array.from({ length: 8 }, (_, i) => pts[(from + i) % 8])
  w.path('town-wall', poly([[gx - gap, yo], ...order(out, start), [gx + gap, yo], [gx + gap, yi], ...order(inn, start).reverse(), [gx - gap, yi]]), { fill: STONE, t: 120, b: 14, as: 'wall' })
  { const teeth = []; for (let k = 0; k < 8; k += 1) { const [a, b] = [ring(331)[k], ring(331)[(k + 1) % 8]], foot = a[1] > CY + 200 && b[1] > CY + 200; for (let i = 1; i < 8; i += 1) { const t = i / 8, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t; if (foot && Math.abs(x - CX) < gap + 24) continue; teeth.push(poly(ngon(x, y, 13, 4, (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI + 45))) } } for (let i = 0; i * 18 < teeth.length; i += 1) w.strip(`town-teeth-${i}`, teeth.slice(i * 18, i * 18 + 18).join(''), { fill: BONE, t: 18, b: 134, as: 'battlements' }) }
  ring(331).forEach(([x, y], i) => { w.path(`town-tower-${i}`, circ(x, y, 42), { fill: SHADE, t: 168, b: 14, as: 'tower', form: 'cylinder' }); w.path(`town-cap-${i}`, circ(x, y, 34), { fill: BONE, t: 14, b: 182, as: 'tower top', form: 'cylinder' }) })
  for (const [i, x] of [[0, gx - gap - 22], [1, gx + gap + 22]]) w.path(`town-post-${i}`, poly(rect(x - 24, yi - 14, 48, yo - yi + 28)), { fill: SHADE, t: 168, b: 14, as: 'gatehouse' })
  w.path('town-arch', poly(rect(gx - gap - 46, yo - 12, 2 * gap + 92, 24)), { fill: BONE, t: 34, b: 126, as: 'arch over the gate' })
  // what the town keeps
  for (const [id, key, x, y] of HOUSES) {
    w.path(`house-${id}`, poly(rect(x - 58, y - 50, 116, 100)), { fill: BONE, t: 62, b: 14, as: `${id}` })
    const { aspect } = ROLE_ICONS[key], [iw, ih] = aspect >= 1 ? [58, 58 / aspect] : [58 * aspect, 58]
    w.shape(`house-${id}-icon`, glyph(key), x - iw / 2, y - ih / 2, iw, ih, { fill: DARK, t: 6, b: 76 })
  }
  // somebody: outside, and inside the wall
  const person = (id, x, y, b, fill, k = 1) => { w.path(`${id}-body`, circ(x, y, 19 * k), { fill, t: 48 * k, b, as: 'a person', form: 'cylinder' }); w.path(`${id}-head`, circ(x, y, 13 * k), { fill: BONE, t: 26 * k, b: b + 46 * k, as: 'head', form: 'ball' }) }
  person('out', 800, 1010, 16, AMBER)
  w.path('in-spot', circ(800, 545, 40), { fill: RED, t: 3, b: 14, as: 'inside', form: 'glow' })
  person('in', 800, 545, 17, RED, 1.15)
  for (const [id] of HOUSES) w.link('in-body', `house-${id}`, { color: RED, width: 9 })
  // a wall and a guard of its own for every building
  for (const [id, , x, y] of HOUSES) {
    const [rx, ry] = [84, 76], o = rect(x - rx, y - ry, 2 * rx, 2 * ry), i = rect(x - rx + 12, y - ry + 12, 2 * rx - 24, 2 * ry - 24)
    w.path(`own-${id}`, poly([[x - 22, y + ry], o[3], o[0], o[1], o[2], [x + 22, y + ry], [x + 22, y + ry - 12], i[2], i[1], i[0], i[3], [x - 22, y + ry - 12]]), { fill: MINT, t: 44, b: 14, as: 'its own wall' })
    w.path(`own-${id}-guard`, circ(x, y + ry - 4, 15), { fill: MINT, t: 44, b: 14, as: 'a guard', form: 'cylinder glow' })
  }
  // one door: three questions on the way to it
  const [dx, dy] = [800, 370], ASK = [['who', 'users', 'Who'], ['device', 'smartphone', 'Which device'], ['what', 'folder', 'For what']]
  ASK.forEach(([id, key, words], k) => {
    const x = dx - 132 + k * 132, y = dy + 158, { aspect } = ROLE_ICONS[key], [iw, ih] = aspect >= 1 ? [44, 44 / aspect] : [44 * aspect, 44]
    w.path(`ask-${id}`, poly(ngon(x, y, 44, 8, 22.5)), { fill: '#14493A', border: 4, line: MINT, t: 16, b: 14, as: `asks: ${words}` })
    w.shape(`ask-${id}-icon`, glyph(key), x - iw / 2, y - ih / 2, iw, ih, { fill: MINT, t: 8, b: 30 })
    w.text(`ask-${id}-t`, x - 66, y + 50, 132, 26, words, { size: 19, weight: 700, color: BONE, b: 15 })
  })
  person('asker', dx, dy + 340, 14, AMBER)

  // CISA's model: three slabs, five pillars on them, one roof beam around the top
  const tx = 4600, ty = 1440, slab = [[beams[2], 0, MINT, DARK], [beams[1], 1, '#2E7A63', BONE], [beams[0], 2, '#2B5A4E', BONE]]
  for (const [words, k, fill, color] of slab) {
    const [x, y, wide, high] = [tx + k * 40, ty + k * 30, 1500 - k * 80, 800 - k * 130]
    w.path(`slab-${k}`, poly(rect(x, y, wide, high)), { fill, t: 40, b: k * 40, as: words })
    w.text(`slab-${k}-t`, x + 40, y + high - 88, wide - 80, 76, words, { size: 54, weight: 700, color, b: (k + 1) * 40 + 1 })
  }
  pillars.forEach((words, k) => {
    const x = tx + 240 + k * 255
    w.path(`pillar-${k}`, circ(x, ty + 190, 62), { fill: BONE, t: 210, b: 120, as: words, form: 'cylinder' })
    w.text(`pillar-${k}-t`, x - 127, ty + 266, 254, 150, words.replace(' and ', '\nand '), { size: 44, weight: 700, color: BONE, ay: 'top', b: 121 })
  })
  w.path('roof', poly(rect(tx + 130, ty + 90, 1240, 200)) + holePoly(rect(tx + 180, ty + 140, 1140, 100)), { fill: STONE, t: 44, b: 330, as: 'roof beam' })
  // four stages, each a step higher
  stages.forEach(({ name, says }, k) => {
    const [x, y, high] = [tx + k * 375, 3000, 80 * (k + 1)], top = k === 3
    w.path(`stage-${k}`, poly(rect(x, y, 371, 400)), { fill: top ? MINT : ['#1D4237', '#245447', '#2E6A59'][k], t: high, as: name })
    w.text(`stage-${k}-t`, x + 18, y + 40, 340, 80, name, { size: 60, weight: 700, color: top ? DARK : BONE, ax: 'left', b: high + 1 })
    w.text(`stage-${k}-says`, x + 18, y + 130, 340, 190, says.replace(' ', '\n'), { size: 54, color: top ? DARK : '#CFE0D8', ax: 'left', ay: 'top', b: high + 1 })
    w.path(`stage-${k}-pin`, circ(x + 185, y + 350, 24), { fill: top ? AMBER : MINT, t: 26, b: high, as: 'a step up', form: 'cylinder' })
  })
  for (let k = 0; k < 3; k += 1) w.link(`stage-${k}-pin`, `stage-${k + 1}-pin`, { color: AMBER, width: 10 })

  const all = ['town-*', 'house-*'], people = ['out-*'], inside = ['in-*'], own = ['own-*'], ask = ['ask-*', 'asker-*'], model = ['slab-*', 'pillar-*', 'roof'], stairs = ['stage-*']
  const not = (...lists) => lists.flat()
  const wall = ['town-wall', 'town-teeth-*', 'town-tower-*', 'town-cap-*', 'town-post-*', 'town-arch']
  w.step('wall', { see: all, side: 'l', along: 'start', hide: not(inside, own, ask, model, stairs), layout: 'title', say: { kicker: 'Zero trust, explained', words: 'One wall.\nInside it,\ntrust.', size: 0.13 }, ms: 3600 })
  w.step('rise', { see: all, side: 'r', along: 'start', cover: 1.35, hide: not(inside, own, ask, model, stairs), lift: { turn: -18, tilt: 45, lens: 0.7, look: 'day' }, hold: ['town-land', 'town-tower-*'], say: { words: 'One gate,\none check', size: 0.13 }, ms: 3400 })
  w.step('inside', { see: all, side: 'r', along: 'end', cover: 1.4, tall: 'b', only: inside, hide: [...not(own, ask, model, stairs, 'out-*'), 'town-bridge'], lift: { move: 'follow', turn: 20, tilt: 45, lens: 0.9, look: 'dusk' }, lit: ['in-*', 'house-*', 'town-land', 'town-tower-*'], hold: ['town-land', 'town-tower-*', 'in-body'], dim: 0.35, say: { words: 'Past it, nearly\nall is open', size: 0.105 }, ms: 3900 })
  w.step('doors', { see: all, side: 'l', along: 'end', cover: 1.25, only: own, hide: not(wall, inside, ask, model, stairs, 'out-*'), lift: { turn: -22, tilt: 40, lens: 0.8, look: 'night' }, lit: ['own-*', 'house-*'], hold: ['own-*'], dim: 0.4, say: { words: 'Now a guard\nat every door', size: 0.12 }, ms: 3500 })
  w.step('asking', { see: all, side: 'b', cover: 1.6, only: [...ask, 'own-data*'], hide: not(wall, inside, model, stairs, 'out-*', 'own-files*', 'own-mail*', 'own-code*', 'own-apps*', 'house-code*', 'house-apps*'), lift: { turn: 18, tilt: 42, lens: 0.7, look: 'night' }, lit: ['own-data*', 'house-data*', 'ask-*', 'asker-*'], hold: ['own-data', 'ask-*', 'asker-body'], dim: 0.2, say: { words: 'It asks\nevery time', size: 0.15 }, ms: 4200 })
  w.step('verdict', { see: all, side: 't', along: 'start', cover: 1.3, only: own, hide: not(wall, inside, ask, model, stairs), say: { kicker: 'Never trust the network', words: 'Check every\nrequest', size: 0.105 }, ms: 4100 })
  w.step('temple', { see: model, side: 't', cover: 1.15, hide: not(all, people, inside, own, ask, stairs), lift: { turn: -20, tilt: 42, lens: 0.6, look: 'day' }, hold: ['slab-1', 'roof'], say: { kicker: 'CISA, drawn as a building', words: 'Five pillars, three beams', size: 0.085 }, ms: 3900 })
  w.step('beams', { see: model, side: 'b', cover: 1.2, hide: not(all, people, inside, own, ask, stairs, 'roof'), lift: { turn: 16, tilt: 30, lens: 0.9, look: 'dusk' }, lit: ['slab-*'], hold: ['slab-*'], dim: 0.25, say: { words: 'The beams run\nunder every pillar', size: 0.1 }, ms: 3400 })
  w.step('stairs', { see: stairs, side: 't', cover: 1.1, hide: not(all, people, inside, own, ask, model), lift: { move: 'follow', turn: -4, tilt: 42, lens: 0.7, look: 'day' }, hold: ['stage-0', 'stage-1', 'stage-2', 'stage-3'], say: { kicker: 'Four stages', words: 'Teams grow into it', size: 0.095 }, ms: 4300 })
  return w
}
