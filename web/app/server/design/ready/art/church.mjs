// Our own drawings for the newsletter: a winter hill whose snow is the page itself, and small spots for the stories.
import { brushes, circle, group, oval, path, polar, r1, rect, seeded } from '../../../../imports/api/common/design/lines.mjs'

const pine = (p, x, y, s, tone = 'pine', snow = true) => {
  const layer = (top, w, h) => `M${r1(x)} ${r1(y - top * s)}C${r1(x + w * 0.18 * s)} ${r1(y - (top - h * 0.5) * s)} ${r1(x + w * 0.38 * s)} ${r1(y - (top - h * 0.86) * s)} ${r1(x + w * 0.5 * s)} ${r1(y - (top - h) * s)}Q${r1(x)} ${r1(y - (top - h * 1.14) * s)} ${r1(x - w * 0.5 * s)} ${r1(y - (top - h) * s)}C${r1(x - w * 0.38 * s)} ${r1(y - (top - h * 0.86) * s)} ${r1(x - w * 0.18 * s)} ${r1(y - (top - h * 0.5) * s)} ${r1(x)} ${r1(y - top * s)}Z`
  const cap = (top, w, h) => `M${r1(x)} ${r1(y - top * s)}C${r1(x + w * 0.16 * s)} ${r1(y - (top - h * 0.45) * s)} ${r1(x + w * 0.3 * s)} ${r1(y - (top - h * 0.72) * s)} ${r1(x + w * 0.37 * s)} ${r1(y - (top - h * 0.8) * s)}Q${r1(x + w * 0.2 * s)} ${r1(y - (top - h * 0.7) * s)} ${r1(x + w * 0.12 * s)} ${r1(y - (top - h * 0.9) * s)}Q${r1(x)} ${r1(y - (top - h * 0.6) * s)} ${r1(x - w * 0.12 * s)} ${r1(y - (top - h * 0.78) * s)}Q${r1(x - w * 0.16 * s)} ${r1(y - (top - h * 0.55) * s)} ${r1(x)} ${r1(y - top * s)}Z`
  return rect(x - 3 * s, y - 14 * s, 6 * s, 16 * s, p.fill('bark')) + path(layer(62, 58, 52), p.fill(tone)) + path(layer(84, 46, 40), p.fill(tone)) + path(layer(102, 32, 32), p.fill(tone)) + (snow ? path(cap(62, 58, 52), p.fill('paper')) + path(cap(84, 46, 40), p.fill('paper')) + path(cap(102, 32, 32), p.fill('paper')) : '')
}
/** Somebody on a sled, going down to the right. Drawn 100 wide about its runner's middle. */
function sled(p, x, y, s, turn, coat, hat, { two = null } = {}) {
  const rider = (dx, coat, hat, back) => group(
    // scarf, legs, coat, arm, face, hat
    path('M-4 -50C-16 -56 -22 -48 -34 -54C-30 -46 -20 -42 -5 -44Z', p.fill(back ? 'sun' : 'accent')) +
    path('M-10 -18C2 -24 18 -22 30 -16L33 -7C20 -10 4 -8 -10 -8Z', p.fill('deep')) + path('M27 -20L37 -22L41 -8Q36 -4 30 -7Z', p.fill('bark')) +
    path('M-13 -8C-18 -26 -14 -44 0 -47C10 -46 13 -34 13 -20C10 -12 4 -8 -13 -8Z', p.fill(coat)) +
    path('M-1 -38C8 -36 16 -31 27 -31L28 -24C16 -22 4 -24 -5 -29Z', p.fill(coat)) + path('M-1 -38C8 -36 16 -31 27 -31', p.line('ink', 1.2, 0.35)) + circle(29.5, -27.5, 4.2, p.fill('ink')) +
    circle(4, -56, 10.5, p.fill('skin')) + path('M-7.5 -58C-8 -72 14 -73 15 -60C8 -63 -1 -62 -7.5 -58Z', p.fill(hat)) + circle(1.5, -71.5, 4, p.fill('paper')) + path('M-8 -58.5Q3 -64 15.4 -60', p.line('paper', 3.4)), `translate(${dx} 0)`)
  return group(
    oval(4, 6, 50, 4.5, p.fill('shade')) +
    (two ? rider(-22, two[0], two[1], true) : '') + rider(two ? 6 : -4, coat, hat, false) +
    rect(-42, -9, 82, 5.5, p.fill('wood'), 2.4) + path('M-40 2H36C48 2 54 -8 49 -16', p.line('accent', 3.6)) + path('M-28 -4V2M-2 -4V2M24 -4V2', p.line('accent', 3)) + path('M48 -14C42 -22 38 -26 32 -27', p.line('ink', 1.3)) +
    path('M-46 3C-58 0 -62 -8 -74 -7C-66 -1 -66 4 -58 6Z', p.fill('paper')) + circle(-68, -13, 2.6, p.fill('paper')) + circle(-78, -4, 2, p.fill('paper')) + circle(-60, -16, 1.8, p.fill('paper')),
    `translate(${x} ${y}) rotate(${turn}) scale(${s})`)
}
const church = (p, x, y, s) => group(
  path('M-34 0V-34L0 -54L34 -34V0Z', p.fill('paper')) + path('M0 -54L34 -34V0H14V-46Z', p.fill('shade')) + path('M-40 -30L0 -57L40 -30L36 -26L0 -50L-36 -26Z', p.fill('deep')) +
  path('M-11 -48V-84L0 -118L11 -84V-48L0 -55Z', p.fill('paper')) + path('M0 -118L11 -84V-48L0 -55Z', p.fill('shade')) + path('M-13 -82L0 -124L13 -82Z', p.fill('deep')) + path('M0 -124V-138M-5 -132H5', p.line('paper', 2.4)) +
  path('M-8 0V-15A8 8 0 0 1 8 -15V0Z', p.fill('accent')) + path('M-25 -9V-20A4 4 0 0 1 -17 -20V-9ZM17 -9V-20A4 4 0 0 1 25 -20V-9ZM-3.5 -64V-72A3.5 3.5 0 0 1 3.5 -72V-64Z', p.fill('sun')), `translate(${x} ${y}) scale(${s})`)

/** The hill. A scene about 816 x 430 whose sides go on to -500 and 1320 and whose sky goes up to -700, so any shape of place shows a whole picture. */
export function hill(p, moon = 96, stands = church(p, 636, 262, 0.86)) {
  const rand = seeded(7)
  let flakes = ''
  for (let i = 0; i < 150; i++) { const [x, y, q] = [-480 + rand() * 1780, -680 + rand() * 1000, 0.9 + rand() * 2.1]; const k = rand(); if (!(y - q < (p.clearTo ?? -Infinity))) flakes += circle(x, y, q, p.fill('paper', r1(0.35 + k * 0.5))) }
  const back = path('M-500 236C-380 170 -260 214 -140 176C-20 138 60 206 190 176C330 142 420 196 560 158C700 122 800 190 920 160C1060 126 1180 176 1320 150V400H-500Z', p.fill('hill1'))
  const mid = path('M-500 268C-360 250 -230 214 -90 236C70 262 170 246 300 226C450 204 560 250 700 226C860 200 1010 244 1320 210V400H-500Z', p.fill('hill2'))
  const near = path('M-500 252C-330 226 -180 236 -60 268C80 306 210 286 350 272C520 256 640 292 800 278C980 262 1130 292 1320 270V400H-500Z', p.fill('hill3'))
  // the slope everybody comes down: the page's own color, so the picture has no lower edge
  const slope = path('M-500 226C-340 214 -200 216 -90 236C60 264 170 318 330 352C490 384 640 392 816 388C980 384 1140 372 1320 380V900H-500Z', p.fill('paper'))
  const tracks = path('M-90 246C60 276 170 332 330 366C470 392 610 402 780 400M-60 238C90 270 190 324 340 356', p.line('shade', 2.6)) + path('M120 312C200 344 280 368 380 384', p.line('shade', 2.2))
  const far = [[-330, 224, 0.5], [-290, 230, 0.62], [250, 232, 0.44], [276, 236, 0.56], [300, 232, 0.42], [505, 246, 0.5], [530, 250, 0.62], [716, 236, 0.5], [742, 240, 0.66], [772, 236, 0.5], [900, 236, 0.6], [940, 238, 0.5], [1100, 230, 0.6]].map(([x, y, s]) => pine(p, x, y, s, 'far', false)).join('')
  const trees = [[-420, 246, 1.3], [-360, 240, 1], [-250, 236, 1.2], [440, 300, 0.92], [482, 306, 1.16], [530, 304, 0.86], [880, 330, 1.3], [940, 332, 1], [1080, 330, 1.4]].map(([x, y, s]) => pine(p, x, y, s)).join('')
  // the finish: two posts and a line of flags
  const flags = Array.from({ length: 9 }, (_, i) => { const f = (i + 0.5) / 9, x = 664 + f * 128, y = 306 + Math.sin(f * Math.PI) * 13; return path(`M${r1(x - 6.4)} ${r1(y)}H${r1(x + 6.4)}L${r1(x)} ${r1(y + 15)}Z`, p.fill(['accent', 'sun', 'deep'][i % 3])) }).join('')
  const finish = path('M664 392V300M792 392V300', p.line('bark', 4)) + path('M664 305Q728 332 792 305', p.line('ink', 1.6)) + flags + circle(664, 298, 4.4, p.fill('accent')) + circle(792, 298, 4.4, p.fill('accent'))
  return circle(604, moon, 58, p.fill('sun')) + back + far + mid + stands + near + trees + slope + tracks + finish + sled(p, 92, 270, 0.98, 21, 'accent', 'sun') + sled(p, 262, 337, 1.06, 17, 'leaf', 'accent', { two: ['sun', 'deep'] }) + sled(p, 500, 387, 1.14, 5, 'hill1', 'accent') + flakes
}
/** A quiet scene for any month: the same church and hills, rows of trees, birds. It says church and nothing about the news. */
export function village(p, moon = 96) {
  const back = path('M-500 236C-380 170 -260 214 -140 176C-20 138 60 206 190 176C330 142 420 196 560 158C700 122 800 190 920 160C1060 126 1180 176 1320 150V400H-500Z', p.fill('hill1'))
  const mid = path('M-500 268C-360 250 -230 214 -90 236C70 262 170 246 300 226C450 204 560 250 700 226C860 200 1010 244 1320 210V400H-500Z', p.fill('hill2'))
  const near = path('M-500 300C-330 266 -180 262 -20 288C140 314 250 300 400 292C560 282 660 306 816 300C980 292 1130 312 1320 296V400H-500Z', p.fill('hill3'))
  const front = path('M-500 370C-300 330 -100 342 60 362C240 384 420 350 580 352C720 354 900 392 1320 360V900H-500Z', p.fill('paper'))
  const round = (x, y, s, tone) => rect(x - 2.6 * s, y - 26 * s, 5.2 * s, 28 * s, p.fill('bark')) + oval(x, y - 42 * s, 20 * s, 27 * s, p.fill(tone)) + path(`M${r1(x + 4 * s)} ${r1(y - 68 * s)}A${r1(20 * s)} ${r1(27 * s)} 0 0 1 ${r1(x + 4 * s)} ${r1(y - 16 * s)}A${r1(30 * s)} ${r1(30 * s)} 0 0 0 ${r1(x + 4 * s)} ${r1(y - 68 * s)}Z`, p.fill('deep', 0.25))
  const trees = [[-400, 330, 1.2], [-330, 322, 1], [60, 318, 0.9], [104, 326, 1.2], [156, 322, 1], [330, 326, 0.8], [540, 322, 1.05], [590, 328, 1.3], [700, 330, 1], [748, 334, 1.25], [900, 336, 1.2], [1000, 330, 1]].map(([x, y, s], i) => round(x, y, s, i % 3 === 1 ? 'sun' : 'leaf')).join('')
  const birds = [[250, 90, 1], [286, 72, 0.8], [310, 104, 0.7]].map(([x, y, s]) => path(`M${x - 12 * s} ${y}Q${x - 5 * s} ${y - 9 * s} ${x} ${y}Q${x + 5 * s} ${y - 9 * s} ${x + 12 * s} ${y}`, p.line('paper', 2.4))).join('')
  const road = path('M404 322C404 344 330 350 330 372C330 396 470 398 470 440H380C380 404 296 402 296 372C296 344 388 340 392 322Z', p.fill('shade'))
  return circle(604, moon, 58, p.fill('sun')) + back + mid + near + church(p, 398, 326, 1.35) + trees + front + road + birds
}
export const SCENES = { hill: { draw: hill, foot: 418, high: 386, says: 'Children on sleds racing down a snowy hill to a line of flags, with a small white church behind them' }, village: { draw: village, foot: 412, high: 378, says: 'A small white church among round trees and hills' } }

// ---- spots: one thing on a tile of color, 200 x 110, its middle at 0, 0, the tile goes on to any width
const S = {
  notes: (p) => [-26, -13, 0, 13, 26].map((y) => path(`M-400 ${y}H400`, p.line('paper', 1.6, 0.45))).join('') + [[-58, 13], [-6, -13], [46, 0]].map(([x, y], i) => group(oval(0, 0, 11, 8, p.fill(i === 1 ? 'sun' : 'paper'), -18) + path('M9.6 -3V-46', p.line(i === 1 ? 'sun' : 'paper', 3.4)) + (i === 2 ? path('M9.6 -46C13 -32 28 -34 25 -15C22 -26 14 -26 9.6 -28Z', p.fill('paper')) : ''), `translate(${x} ${y})`)).join(''),
  pot: (p) => path('M-20 -30C-30 -40 -10 -44 -20 -56M2 -32C-8 -42 12 -46 2 -58M24 -30C14 -40 34 -44 24 -56', p.line('paper', 3.6, 0.75)) + path('M-46 -14H50V20C50 36 40 42 28 42H-24C-36 42 -46 36 -46 20Z', p.fill('accent')) + path('M20 -14H50V20C50 36 40 42 28 42H8C22 34 24 10 20 -14Z', p.fill('deep', 0.28)) + rect(-54, -20, 112, 9, p.fill('paper'), 4.5) + path('M-46 0H-60V12H-46M50 0H64V12H50', p.line('paper', 5)) + rect(-400, 42, 800, 200, p.fill('deep', 0.3)),
  candle: (p) => rect(-400, 42, 800, 200, p.fill('deep', 0.34)) + [[-44, 8, 'paper'], [0, -10, 'sun'], [44, 14, 'paper']].map(([x, y, c]) => circle(x, y - 24, 25, p.fill('sun', 0.18)) + rect(x - 11, y, 22, r1(50 - y), p.fill(c), 2) + rect(x + 3, y, 8, r1(50 - y), p.fill('deep', 0.16)) + path(`M${x} ${y}V${y - 8}`, p.line('ink', 2)) + path(`M${x} ${y - 38}C${x + 13} ${y - 22} ${x + 9} ${y - 8} ${x} ${y - 7}C${x - 9} ${y - 8} ${x - 13} ${y - 22} ${x} ${y - 38}Z`, p.fill('sun')) + path(`M${x} ${y - 24}C${x + 5} ${y - 16} ${x + 4} ${y - 9} ${x} ${y - 8}C${x - 4} ${y - 9} ${x - 5} ${y - 16} ${x} ${y - 24}Z`, p.fill('paper'))).join(''),
  books: (p) => rect(-400, 40, 800, 200, p.fill('deep', 0.3)) + rect(-58, 22, 108, 18, p.fill('accent'), 2) + rect(-48, 4, 98, 18, p.fill('paper'), 2) + rect(-62, -14, 104, 18, p.fill('sun'), 2) + rect(-46, 22, 7, 18, p.fill('paper')) + rect(28, 4, 7, 18, p.fill('accent')) + rect(-50, -14, 7, 18, p.fill('deep')) + group(rect(-9, -46, 19, 52, p.fill('leaf'), 2) + rect(-9, -38, 19, 5, p.fill('paper')), 'translate(62 32) rotate(-16)') + path('M-20 -14V-22C-32 -30 -30 -42 -20 -48C-10 -42 -8 -30 -20 -22', p.line('paper', 3.2)),
  // two mittens on a string
  mittens: (p) => path('M-52 -44C-30 -66 30 -66 52 -44', p.line('paper', 2.6, 0.8)) + [[-34, 'accent', 1, -8], [34, 'sun', -1, 8]].map(([x, tone, way, turn]) => group(path('M-21 14V-14C-21 -40 17 -40 17 -14V-8C24 -20 38 -14 33 -2C30 6 24 12 17 14Z', p.fill(tone)) + path('M5 -33C14 -30 17 -23 17 -14V14H5C11 0 12 -18 5 -33Z', p.fill('deep', 0.16)) + rect(-24, 14, 45, 17, p.fill('paper'), 5) + path('M-14 16V29M-5 16V29M4 16V29M13 16V29', p.line('shade', 2)) + path('M-12 -12H8M-2 -22V-2M-9 -19L5 -5M5 -19L-9 -5', p.line('paper', 2.2, 0.85)), `translate(${x} 4) rotate(${turn}) scale(${way} 1)`)).join('') + [[-104, -26], [104, 20], [-92, 34], [96, -36]].map(([x, y]) => circle(x, y, 3.4, p.fill('paper', 0.8))).join(''),
  // a flag at the finish, on the snow
  flag: (p) => path('M-400 34C-240 22 -90 40 0 34C120 26 240 42 400 32V240H-400Z', p.fill('paper')) + rect(-32, -52, 5, 92, p.fill('bark'), 2) + path('M-27 -50H40L26 -30L40 -10H-27Z', p.fill('accent')) + path('M-27 -50H6V-10H-27Z', p.fill('deep', 0.14)) + circle(-29.5, -54, 4.5, p.fill('sun')) + path('M-90 44C-40 36 40 48 110 42', p.line('shade', 2.4)) + [[-90, -28], [80, -40], [96, 2], [-74, 8]].map(([x, y]) => circle(x, y, 3.4, p.fill('paper', 0.8))).join(''),
  hands: (p) => path('M0 34C-34 12 -50 -8 -38 -28C-28 -44 -8 -40 0 -24C8 -40 28 -44 38 -28C50 -8 34 12 0 34Z', p.fill('accent')) + path('M14 -34C34 -42 48 -20 36 0C28 14 14 26 0 34C26 8 30 -14 14 -34Z', p.fill('deep', 0.24)) + path('M-26 -20C-24 -28 -18 -30 -13 -29', p.line('paper', 4)) + [[-86, -14], [86, 8], [-70, 30], [74, -34]].map(([x, y]) => circle(x, y, 4, p.fill('paper', 0.8))).join(''),
}
export const SPOTS = Object.freeze({ notes: 'Notes of music', pot: 'A steaming pot', candle: 'Three candles', books: 'A stack of books', hands: 'A heart', mittens: 'Two mittens on a string', flag: 'A flag in the snow' })
export const spotMarks = (name, p) => S[name](p)
export { brushes }
