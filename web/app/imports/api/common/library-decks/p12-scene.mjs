// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The drawing that stands up in "Make it stick": time is the depth. In front, what both groups remembered after five
// minutes; seven days further back, what was left of it. Every column is built of blocks of ten points (the last one
// cut to size), and a week on, a glass column shows how much there was. The numbers are the study's (p12-retrieval.mjs).
import { talk } from '../library-talks/kit.mjs'
import { circ, ngon, poly, rect } from '../library-talks/shapes.mjs'

const CHALK = '#F4F1E6', YELLOW = '#FFD166', DEEP = '#112E27', PANEL = '#1D4A40', MUTED = '#B6C9BD', CORAL = '#FF8C69', LINE = '#2F6B5A'
const HIGH = 4 // units for one percent
// a week on, the words stand this much further up: a wide screen without 3D has the columns whole beside them
const ASIDE = -250

export function weeks({ soon, week }) {
  const w = talk({ name: 'retrieval', title: 'Make it stick', summary: '', ground: '#163A32', ink: CHALK, font: 'Inter', titleFont: 'Fraunces', form: 'slab', kickerColor: YELLOW })
  const [FRONT, BACK] = [1330, 200], X = { reread: 520, recall: 1000 }, INKS = { reread: CHALK, recall: YELLOW }
  // the floor: today in front, a tile for every day, the week at the back
  w.path('floor-soon', poly(rect(300, FRONT - 190, 920, 470)), { fill: PANEL, t: 10, as: 'five minutes later' })
  for (let d = 0; d < 6; d += 1) w.path(`day-${d + 1}`, poly(rect(520, FRONT - 290 - d * 92, 480, 74)), { fill: d % 2 ? '#1B443A' : '#21524A', t: 7, text: `Day ${d + 1}`, size: 36, weight: 700, color: MUTED, as: `day ${d + 1}` })
  w.path('floor-week', poly(rect(300, BACK - 190, 920, 470)), { fill: PANEL, t: 10, as: 'one week later' })
  const column = (when, who, pct, y) => {
    const x = X[who], id = `${when}-${who}`, color = INKS[who]
    for (let i = 0; i * 10 < pct; i += 1) { const part = Math.min(10, pct - i * 10); w.path(`${id}-${i}`, poly(rect(x - 95, y - 80, 190, 160)), { fill: i % 2 ? (who === 'reread' ? '#DDD8C6' : '#F2BC45') : color, t: part * HIGH - 3, b: 10 + i * 10 * HIGH, as: `${who} ${pct}%`, ...(when === 'soon' && (i + 1) * 10 >= pct && { text: `${pct}%`, size: 78, weight: 700, face: 'Fraunces', color: DEEP }) }) }
    // under the glass of what was there a number could not be read: a week on it lies in front
    const name = who === 'reread' ? 'Reread' : 'Recall'
    w.text(`${id}-t`, x - 190, y + 92, 380, 66, when === 'soon' ? name : `${name} ${pct}%`, { size: 52, weight: 700, color, b: 11 })
  }
  for (const who of ['reread', 'recall']) { column('soon', who, soon[who], FRONT); column('week', who, week[who], BACK) }
  // what there was, a week ago, around what is left
  for (const who of ['reread', 'recall']) w.path(`was-${who}`, poly(rect(X[who] - 104, BACK - 89, 208, 178)), { fill: INKS[who], opacity: 0.3, t: (soon[who] - week[who]) * HIGH, b: 14 + week[who] * HIGH, as: `was ${soon[who]}%`, form: 'slab glass' })
  w.text('floor-soon-t', 320, FRONT + 182, 880, 76, '5 minutes later', { size: 56, weight: 700, color: MUTED, b: 11 })
  w.text('floor-week-t', 320, BACK + 182, 880, 76, 'One week later', { size: 56, weight: 700, color: YELLOW, b: 11 })
  // from what was to what is left
  for (const who of ['reread', 'recall']) { const x = X[who] + (who === 'reread' ? -170 : 170); w.path(`from-${who}`, circ(x, FRONT, 16), { fill: INKS[who], t: 14, b: 10, as: 'then' }); w.path(`to-${who}`, poly(ngon(x, BACK, 20, 3)), { fill: INKS[who], t: 14, b: 10, as: 'a week on' }) }
  w.link('from-reread', 'to-reread', { color: CORAL, width: 9 }); w.link('from-recall', 'to-recall', { color: YELLOW, width: 9 })

  const all = ['floor-*', 'soon-*', 'week-*', 'day-*'], was = ['was-*'], paths = ['from-*', 'to-*']
  w.step('front', { see: all, side: 'l', along: 'start', cover: 1.35, hide: [...paths, 'week-*', 'floor-week*', 'day-*'], lift: { exact: true, turn: -16, tilt: 40, lens: 0.75, look: 'day' }, lit: ['soon-*', 'floor-soon*'], hold: ['floor-soon', 'soon-*'], dim: 0.35, say: { words: 'Five minutes\nlater, rereading\nwins', size: 0.095 }, ms: 3600 })
  w.step('back', { see: all, side: 'r', along: 'start', cover: 1.35, hide: [...paths], only: was, lift: { exact: true, turn: 18, tilt: 42, lens: 0.95, look: 'dusk' }, lit: ['week-*', 'floor-week*', 'was-*'], hold: ['week-*', 'was-*'], dim: 0.2, say: { words: 'Seven days on,\nit has flipped', size: 0.1 }, ms: 4100 })
  w.step('lost', { see: all, side: 'l', along: 'end', cover: 1.7, aside: [0, ASIDE], hide: [...paths, 'was-recall', 'floor-week-t'], only: was, lift: { exact: true, turn: -22, tilt: 34, lens: 1, look: 'night' }, lit: ['week-reread*', 'was-reread', 'floor-week'], hold: ['week-reread-*', 'was-reread'], dim: 0.12, say: { words: `Rereaders fell\nto ${week.reread}%`, size: 0.1 }, ms: 3200 })
  w.step('kept', { see: all, side: 'r', along: 'end', cover: 1.7, aside: [0, ASIDE], hide: [...paths, 'was-reread', 'floor-week-t'], only: was, lift: { exact: true, turn: 20, tilt: 34, lens: 1, look: 'day' }, lit: ['week-recall*', 'was-recall', 'floor-week'], hold: ['week-recall-*', 'was-recall'], dim: 0.12, say: { words: `Recallers held\non to ${week.recall}%`, size: 0.1 }, ms: 3400 })
  return w
}
