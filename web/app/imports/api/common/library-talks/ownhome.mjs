// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// "Your own Slatebox": a server with one container on it. Closed it is one box; its lid off, the app, live editing and the
// database stand in it; and the tunnel to the team starts inside and goes out through the wall, which has no way in. The
// facts are the showcase entry's own (server/library/showcase/presentations.mjs); the two people and the quote are made up.
import { ROLE_ICONS } from '../architecture/role-icons.mjs'
import { talk } from './kit.mjs'
import { cap, circ, hole, holePoly, poly, r1, rect } from './shapes.mjs'

const NIGHT = '#080B1C', INK = '#F2F5FF', CYAN = '#3DE8F5', PINK = '#FF5CA8', LIME = '#B9F45A', SLAB = '#1A2247', DEEP = '#111735'
const glyph = (key) => ({ name: key, d: ROLE_ICONS[key].d, fillRule: ROLE_ICONS[key].fillRule === 'evenodd' ? 'evenodd' : 'nonzero' })
/** The nights it keeps a backup of. */
export const NIGHTS = 14

export function ownHome() {
  const w = talk({ name: 'ownhome', title: 'Your own Slatebox', summary: 'Your own Slatebox: one command, one container, on your own server. An example built by Slatebox.', ground: NIGHT, ink: INK, font: 'Space Grotesk', form: 'slab', kickerColor: CYAN })
  // the command
  w.path('term', poly(rect(80, -1700, 1440, 520)), { fill: DEEP, border: 6, line: CYAN, t: 14, as: 'a terminal' })
  w.text('term-says', 150, -1630, 1300, 130, '$ npx slatebox install', { size: 92, weight: 700, face: 'Roboto Mono', color: CYAN, ax: 'left' })
  for (const [i, says] of ['Docker', 'Processor', 'Node 22'].entries()) {
    w.path(`check-${i}`, circ(190 + i * 450, -1310, 34) , { fill: LIME, t: 14, as: 'checked' })
    w.path(`tick-${i}`, poly([[172, -512], [180, -520], [187, -512], [203, -530], [211, -522], [187, -496]].map(([x, y]) => [x + i * 450, y - 800])), { fill: NIGHT, t: 4, b: 14, as: 'a tick' })
    w.text(`check-${i}-t`, 245 + i * 450, -1350, 330, 80, says, { size: 56, weight: 700, color: INK, ax: 'left' })
  }
  // the server, and the one container on it
  w.path('server', poly(rect(0, 60, 900, 880)), { fill: SLAB, t: 34, as: 'your server' })
  w.text('server-t', 40, 846, 560, 80, 'Your server', { size: 54, weight: 700, color: '#A9B5E6', ax: 'left', b: 35 })
  w.path('case', poly(rect(70, 130, 760, 680)) + holePoly(rect(106, 166, 688, 608)), { fill: CYAN, opacity: 0.55, t: 250, b: 34, as: 'one container', form: 'slab glass' })
  const parts = [['app', 'browser', 'The app', 230, 210, CYAN], ['live', 'pointer', 'Live editing', 450, 150, PINK], ['db', 'database', 'The database', 670, 100, LIME]]
  for (const [id, key, says, x, high, color] of parts) {
    const { aspect } = ROLE_ICONS[key], [iw, ih] = aspect >= 1 ? [104, 104 / aspect] : [104 * aspect, 104]
    w.path(`in-${id}`, poly(rect(x - 98, 220, 196, 330)), { fill: color, t: high, b: 34, as: says })
    w.shape(`in-${id}-icon`, glyph(key), x - iw / 2, r1(385 - ih / 2), iw, ih, { fill: NIGHT, t: 14, b: 34 + high })
    w.text(`in-${id}-t`, x - 104, 570, 208, 130, says.replace(' ', '\n'), { size: 40, weight: 700, color: INK, b: 36 })
  }
  // out of it, through the wall
  w.path('wall-1', poly(rect(1010, 60, 60, 390)), { fill: '#3B4680', t: 150, as: 'your router' }); w.path('wall-2', poly(rect(1010, 550, 60, 390)), { fill: '#3B4680', t: 150, as: 'your router' })
  w.text('wall-t', 1190, 856, 460, 80, 'Your router', { size: 54, weight: 700, color: '#A9B5E6', ax: 'left', b: 2 })
  w.path('tunnel', cap(832, 462, 500, 76), { fill: PINK, t: 70, as: 'the tunnel', form: 'cylinder glow' })
  w.path('url', circ(1440, 500, 104), { fill: DEEP, border: 6, line: PINK, t: 60, as: 'your address' })
  w.shape('url-icon', glyph('globe'), 1378, 438, 124, 124 / ROLE_ICONS.globe.aspect, { fill: INK, t: 16, b: 60 })
  w.text('url-t', 1290, 620, 300, 70, 'Your address', { size: 44, weight: 700, color: INK, b: 2 })
  // who comes in by it
  for (const [i, y, color] of [[0, 210, LIME], [1, 500, CYAN], [2, 790, '#FFC857']]) {
    w.path(`mate-${i}`, poly(rect(1800, y - 105, 330, 210)), { fill: DEEP, border: 6, line: color, t: 20, as: 'a teammate’s screen' })
    w.shape(`mate-${i}-icon`, glyph('users'), 1905, r1(y - 60 / ROLE_ICONS.users.aspect), 120, r1(120 / ROLE_ICONS.users.aspect), { fill: color, t: 14, b: 20 })
    w.link('url', `mate-${i}`, { color, width: 8 })
  }
  // fourteen nights
  for (let i = 0; i < NIGHTS; i += 1) { const x = 90 + (i % 5) * 196, y = 2100 + Math.floor(i / 5) * 196; w.path(`night-${i + 1}`, circ(x, y, 82) + hole(x, y, 26), { fill: i === NIGHTS - 1 ? LIME : ['#2B3872', '#33427F'][i % 2], t: 20, as: `backup ${i + 1}`, form: 'cylinder' }); w.text(`night-${i + 1}-n`, x - 60, y + 27, 120, 50, String(i + 1), { size: 36, weight: 700, color: i === NIGHTS - 1 ? NIGHT : '#C8D1F5', b: 21 }) }

  // written with the discs, so a phone shows it as large as they are
  w.text('night-t', 8, 2606, 948, 190, 'A new version\nbacks up first', { size: 56, color: '#C8D1F5', ax: 'left', ay: 'top' })
  const term = ['term*', 'check-*', 'tick-*'], home = ['server*', 'case', 'in-*'], way = ['wall-*', 'tunnel', 'url*'], team = ['mate-*'], nights = ['night-*']
  const seat = (turn, tilt, lens, look = 'night') => ({ turn, tilt, lens, look })
  w.step('title', { see: [...home, ...way], side: 't', along: 'start', layout: 'title', broad: 0.95, cover: 1.3, hide: [...term, ...team, ...nights, 'server-t', 'wall-t', 'url-t', 'in-app-t', 'in-live-t', 'in-db-t'], say: { kicker: 'Self-host · 100% free', words: 'Your own\nSlatebox', size: 0.13 }, ms: 3000 })
  w.step('install', { see: term, side: 'b', along: 'start', hide: [...home, ...way, ...team, ...nights], say: { words: 'One command.\nIt checks first.', size: 0.12 }, ms: 3700 })
  w.step('box', { see: home, side: 'l', along: 'start', cover: 1.3, hide: [...term, ...way, ...team, ...nights, 'in-app-t', 'in-live-t', 'in-db-t'], lift: seat(-20, 42, 0.6), hold: ['server'], say: { words: 'One\ncontainer', size: 0.13 }, ms: 3300 })
  w.step('inside', { see: home, side: 'l', along: 'end', cover: 1.4, hide: [...term, ...way, ...team, ...nights, 'case'], lift: seat(20, 38, 0.8), lit: ['in-*'], hold: ['in-*'], dim: 0.4, say: { words: 'Everything\nis in it', size: 0.12 }, ms: 3900 })
  w.step('tunnel', { see: [...home, ...way], side: 'b', along: 'start', out: 0.12, cover: 1.3, hide: [...term, ...team, ...nights, 'in-app-t', 'in-live-t', 'in-db-t'], lift: { move: 'follow', ...seat(-14, 40, 0.95, 'dusk') }, lit: ['server*', 'case', 'in-*', ...way], hold: ['case', 'wall-1', 'wall-2', 'url', 'url-t'], dim: 0.4, say: { words: 'Nothing opens\non your router', note: 'The tunnel starts inside and goes out', size: 0.084 }, ms: 4200 })
  w.step('team', { see: ['url*', ...team], side: 'r', along: 'middle', hide: [...term, ...home, 'wall-*', 'tunnel', ...nights], say: { words: '“I saw Ines\nmove it the\nsame second.”', note: 'Tomas, from anywhere. Both are made up.', size: 0.11 }, ms: 4500 })
  w.step('nights', { see: nights, side: 'l', along: 'middle', broad: 0.94, hide: [...term, ...home, ...way, ...team], say: { words: '14 nightly\nbackups', size: 0.12 }, ms: 4100 })
  w.step('close', { see: [...home, ...way, ...team], side: 't', along: 'end', layout: 'finale', broad: 0.95, cover: 1.1, hide: [...term, ...nights, 'server-t', 'wall-t', 'url-t', 'in-app-t', 'in-live-t', 'in-db-t'], say: { words: 'Yours to run.\n100% free.', size: 0.13 }, ms: 4400 })
  return w
}
