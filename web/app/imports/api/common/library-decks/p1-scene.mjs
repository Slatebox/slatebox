// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The drawing that stands up in "How a breach happens": six terraces, each one lower than the last, and the red thread
// that goes down them from a bought login to the extortion. On each stands the ordinary thing that was used: a sign-in
// page and its key, a phone card, a phone and its prompts, a headset, a chat with keys left in it, a megaphone's waves.
// Words and page numbers are the deck's own (p1-lapsus.mjs: the Cyber Safety Review Board's review). No victim is named.
import { ROLE_ICONS } from '../architecture/role-icons.mjs'
import { talk } from '../library-talks/kit.mjs'
import { cap, circ, poly, rect } from '../library-talks/shapes.mjs'
import { DECK_GLYPHS } from './kit.mjs'

const INK = '#F1F1EE', RED = '#FF3B4E', CYAN = '#48CAE4', DARK = '#0B0B10', STEEL = '#3A3A48', FACE = ['#4A4A5C', '#424253', '#3A3A4A', '#323241', '#2A2A38', '#22222E']
const glyph = (key) => ({ name: key, d: DECK_GLYPHS[key]?.d ?? ROLE_ICONS[key].d, fillRule: ROLE_ICONS[key]?.fillRule === 'evenodd' ? 'evenodd' : 'nonzero' })
// where each terrace lies, and how high: along the back, then forward, then back along the front
const AT = [[60, 60], [580, 60], [1100, 60], [1100, 560], [580, 560], [60, 560]], [WIDE, HIGH] = [470, 450], TOP = 640, DROP = 116

export function descent() {
  const w = talk({ name: 'lapsus', title: 'How a breach happens', summary: '', ground: DARK, ink: INK, font: 'Space Grotesk', titleFont: 'Anton', titleWeight: 400, form: 'slab', kickerColor: RED })
  const top = (k) => TOP - k * DROP
  AT.forEach(([x, y], k) => {
    w.path(`t${k + 1}-block`, poly([[x, y], [x + WIDE, y], [x + WIDE, y + HIGH], [x, y + HIGH]]), { fill: FACE[k], t: top(k), border: 3, line: RED, as: `move ${k + 1}` })
    w.text(`t${k + 1}-n`, x + 22, y + 14, 120, 96, `0${k + 1}`, { size: 76, face: 'Anton', color: RED, ax: 'left', b: top(k) + 1 })
    w.path(`t${k + 1}-pin`, circ(x + WIDE - 58, y + 58, 22), { fill: RED, t: 26, b: top(k), as: 'the thread', form: 'cylinder glow' })
  })
  for (let k = 1; k < 6; k += 1) w.link(`t${k}-pin`, `t${k + 1}-pin`, { color: RED, width: 11 })
  const on = (k) => { const [x, y] = AT[k - 1]; return { x: x + WIDE / 2, y: y + 272, b: top(k - 1) } }
  // 1: a sign-in page, and the key to it
  { const { x, y, b } = on(1); w.path('t1-page', poly(rect(x - 170, y - 110, 210, 240)), { fill: INK, t: 22, b, as: 'sign-in page' }); for (const [i, dy] of [[0, -20], [1, 32]]) w.path(`t1-field-${i}`, cap(x - 146, y + dy, 162, 36), { fill: '#C9C9D2', t: 8, b: b + 22, as: 'field' }); w.path('t1-go', cap(x - 146, y + 84, 162, 32), { fill: RED, t: 10, b: b + 22, as: 'sign in' }); w.path('t1-face', circ(x - 65, y - 66, 26), { fill: STEEL, t: 10, b: b + 22, as: 'account' }); w.shape('t1-key', glyph('key'), x + 66, y - 10, 130, 57, { fill: '#FFC857', t: 26, b }) }
  // 2: a phone card
  { const { x, y, b } = on(2); w.shape('t2-sim', glyph('sim'), x - 84, y - 120, 168, 232, { fill: INK, t: 30, b }); w.path('t2-chip', poly(rect(x - 47, y - 27, 94, 103)), { fill: '#FFC857', t: 22, b, as: 'chip' }); w.path('t2-cut', poly(rect(x - 4, y - 27, 8, 103)) + poly(rect(x - 47, y + 20, 40, 8)) + poly(rect(x + 7, y + 20, 40, 8)), { fill: DARK, t: 4, b: b + 22, as: 'contacts' }) }
  // 3: a phone, and prompt after prompt
  { const at = on(3), [x, y, b] = [at.x + 34, at.y + 26, at.b]; w.path('t3-phone', poly(rect(x - 82, y - 150, 164, 296)), { fill: '#14141C', border: 4, line: INK, t: 26, b, as: 'phone' }); for (let i = 0; i < 6; i += 1) { w.path(`t3-ask-${i}`, cap(x - 118 + (i % 2) * 10, y - 72 + (i % 3) * 6, 226, 108), { fill: i === 5 ? RED : INK, t: 15, b: b + 30 + i * 20, as: 'prompt' }) } w.text('t3-ask-t', x - 104, y - 46, 208, 70, 'Approve?', { size: 44, weight: 700, color: '#FFFFFF', b: b + 147 }) }
  // 4: the help desk
  { const { x, y, b } = on(4); w.path('t4-desk', cap(x - 175, y + 30, 350, 92), { fill: '#7B5B3E', t: 34, b, as: 'desk' }); w.shape('t4-headset', glyph('headset'), x - 92, y - 132, 184, 184, { fill: INK, t: 34, b }); w.shape('t4-chat', glyph('chat'), x + 86, y - 128, 92, 83, { fill: CYAN, t: 24, b }) }
  // 5: chats and tickets, with keys left in them
  { const { x, y, b } = on(5); for (const [i, dx, dy] of [[0, -170, -112], [1, -34, -52], [2, -150, 26]]) w.shape(`t5-chat-${i}`, glyph('chat'), x + dx, y + dy, 150, 108, { fill: i === 1 ? CYAN : INK, t: 26, b }); for (const [i, dx, dy] of [[0, 116, -96], [1, 118, 24]]) w.shape(`t5-key-${i}`, glyph('key'), x + dx - 40, y + dy, 112, 49, { fill: '#FFC857', t: 24, b }) }
  // 6: loudly
  { const { x, y, b } = on(6); w.shape('t6-loud', glyph('broadcast'), x - 128, y - 134, 256, 262, { fill: RED, t: 60, b }) }

  const all = ['t*'], part = (k) => [`t${k}-*`], look = 'night'
  // a floor is there once the story reaches it: the words of a step stand where the next one will be
  const one = (id, k, words, note, { side, along, turn, tilt, lens, cover = 1.5, out = 0, ms, size = 0.13, look: l = look, kicker, dim = 0.16, tall }) => w.step(id, { see: all, side, along, out, cover, ...(tall && { tall }), hide: [1, 2, 3, 4, 5, 6].filter((other) => other > k).flatMap(part), lift: { turn, tilt, lens, look: l }, lit: [...part(k), ...(k > 1 ? [`t${k - 1}-pin`] : [])], hold: part(k), dim, say: { ...(kicker && { kicker }), words, note, size }, ms })
  w.step('down', { see: all, side: 'l', along: 'start', cover: 1.3, lift: { move: 'follow', turn: -20, tilt: 40, lens: 0.75, look }, hold: ['t*-block', 't1-block', 't2-block', 't3-block', 't4-block', 't5-block', 't6-block'], say: { words: 'Six moves,\neach one\ndeeper in', size: 0.115 }, ms: 4300 })
  one('m1', 1, 'Buy the login,\nor phish it', 'CSRB review, pp. iv, 6, 8-9', { side: 'r', along: 'start', turn: 20, tilt: 38, lens: 0.95, ms: 3300 })
  one('m2', 2, 'Swap\nthe SIM', 'Their ads offered up to $20,000 a week\nfor access at carriers. CSRB review, p. 8', { side: 'r', along: 'end', cover: 1.5, out: 0.45, turn: -20, tilt: 40, lens: 0.95, ms: 3700, size: 0.11 })
  one('m3', 3, '“…until they\nsaid yes.”', 'CSRB review, p. 7, on MFA fatigue', { side: 'r', along: 'end', turn: 24, tilt: 34, lens: 1, ms: 4100, size: 0.12, look: 'dusk' })
  one('m4', 4, 'Call the\nhelp desk', 'Answers to security questions, gathered first,\ntalked staff into a reset. CSRB review, p. 6', { side: 'b', along: 'end', tall: 'b', turn: -14, tilt: 40, lens: 0.9, ms: 3800 })
  one('m5', 5, 'Read the chats.\nFind the keys.', 'CSRB review, p. 9', { side: 'l', along: 'end', tall: 'b', turn: 18, tilt: 42, lens: 0.9, ms: 3100 })
  one('m6', 6, 'Extort,\nloudly', 'CSRB review, pp. 1, 14', { side: 't', along: 'start', tall: 'b', turn: -20, tilt: 34, lens: 1, ms: 3900, size: 0.17, dim: 0.08 })
  return w
}
