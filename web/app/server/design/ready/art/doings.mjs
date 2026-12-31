// Wide drawn places where people do something together: a soccer field, a dog park, a corner to read in, a camp in the woods. The
// same measures as town.mjs (about 816 x 430, sides from -500 to 1320, sky up to -700). Our own drawings.
import { DOG } from '../../things/animals.mjs'
import { THINGS } from '../../things/index.mjs'
import { BACK, FRONT, MID, birds, brushes, bush, poplar, round } from './town.mjs'
import { circle, group, oval, path, r1, rect, seeded } from '../../../../imports/api/common/design/lines.mjs'

const DARK = { main: 'deep', accent: 'bark', sun: 'wood', paper: 'shade', leaf: 'pine', wood: 'bark', hill3: 'hill2', bark: 'ink', skin: 'wood', shade: 'hill3', hill1: 'main' }
/** One of our small drawings in a place, its foot on x, y, in the colors of the place. */
const stands = (p, one, x, y, tall, inks, way = 1) => {
  const { w = 300, h = 218, marks = one } = one, k = tall / h, of = { A: 'accent', B: 'main', C: 'paper', L: 'sun', D: 'ink', K: 'ink', W: 'paper', F: 'sun', P: 'hill3', ...inks }, hexOf = (name) => p.fill(name).match(/#[0-9a-f]{6}/)[0]
  return `<g transform="translate(${r1(x - (way * w * k) / 2)} ${r1(y - h * k)}) scale(${r1(way * k * 1000) / 1000} ${r1(k * 1000) / 1000})">${marks.replace(/\b(fill|stroke)="([PABLCDKWF])([+-]?)"/g, (_, key, letter, tone) => { const name = tone === '-' ? DARK[of[letter]] ?? of[letter] : of[letter]; return `${key}="${hexOf(name)}" data-sb-token-${key}="${name}"` })}</g>`
}
/** Somebody running to the right, or reaching up (arms: 'up'), 100 tall, feet on x, y. No face: anybody. */
function runner(p, x, y, s, { shirt = 'accent', pants = 'paper', hair = 'bark', way = 1, arms = 'run', skin = 'skin', long = false, still = false } = {}) {
  const limb = (d, tone, wide) => path(d, p.line(tone, wide))
  const legs = still ? limb('M-5 -42L-8 -5', pants, 9) + limb('M5 -42L9 -5', pants, 9) + limb('M-8 -3H-1M9 -3H17', 'ink', 6.5)
    : limb('M-3 -40L-13 -25L-30 -23', skin, 7) + limb('M-21 -24L-30 -23', 'sun', 7.6) + limb('M-32 -26L-33 -17', 'ink', 6.5) + limb('M4 -40L19 -29L15 -8', skin, 7.6) + limb('M17 -18L15 -8', 'sun', 8) + limb('M14 -4H24', 'ink', 6.5)
  const back = arms === 'up' ? limb('M-2 -66L-14 -52L-10 -40', shirt, 7) : limb('M0 -66L-15 -58L-22 -46', shirt, 6.6) + limb('M-19 -51L-22 -46', skin, 7)
  const front = arms === 'up' ? limb('M5 -67L20 -80L30 -97', shirt, 7) + limb('M27 -92L30 -97', skin, 7.4) : limb('M5 -65L15 -53L28 -57', shirt, 6.8) + limb('M22 -55L28 -57', skin, 7.2)
  return group(oval(0, 0, 26, 4, p.fill('deep', 0.2)) + back + legs + path('M-9 -44C-11 -56 -9 -72 1 -73C11 -73 13 -60 10 -42Z', p.fill(shirt)) + (still ? '' : path('M-10 -47H11L15 -34L4 -31L0 -37L-6 -29L-14 -34Z', p.fill(pants))) + front +
    circle(4, -84, 10.5, p.fill(skin)) + path(long ? 'M15 -86C13 -98 -4 -100 -8 -88C-12 -78 -20 -80 -23 -74C-14 -72 -5 -72 -4 -82C2 -84 10 -86 15 -86Z' : 'M15 -86C13 -98 -4 -99 -7 -87C-8 -82 -6 -78 -4 -76C-2 -84 8 -86 15 -86Z', p.fill(hair)), `translate(${x} ${y}) scale(${r1(s * way * 100) / 100} ${s})`)
}
const TREES = [[-420, 1.35, 'leaf'], [-352, 1, 'leaf'], [-236, 1.2, 'leaf'], [-150, 0.95, 'sun'], [-60, 1.15, 'leaf'], [34, 1, 'leaf'], [78, 1.3, 'leaf'], [366, 1, 'leaf'], [416, 0.85, 'sun'], [786, 1.3, 'leaf'], [846, 1, 'leaf'], [950, 1.25, 'leaf'], [1060, 1, 'sun'], [1160, 1.3, 'leaf'], [1260, 1.05, 'leaf']]
const sky = (p, moon, x = 612) => circle(x, moon, 56, p.fill('sun')) + path(BACK, p.fill('hill1')) + path(MID, p.fill('hill2'))

/** A game on a Saturday: the field in stripes, a goal with its net, three players and the ball. */
export function pitch(p, moon = 96) {
  const FIELD = 'M-500 300C-300 292 -100 290 100 292C340 294 560 290 816 293C1000 295 1160 291 1320 295V394C1100 404 900 392 700 396C480 401 260 390 40 396C-160 401 -340 392 -500 396Z'
  const stripes = Array.from({ length: 13 }, (_, i) => { const a = -560 + i * 150, b = 408 + (a - 408) * 0.8; return path(`M${r1(b)} 286H${r1(b + 60)}L${r1(a + 75)} 410H${a}Z`, p.fill('pine', 0.34)) }).join('')
  const lines = path('M-500 306H1320', p.line('paper', 2, 0.75)) + path('M500 306L470 372H1320M640 306L628 332H880L896 306', p.line('paper', 2.6, 0.85)) + path('M92 306L20 410', p.line('paper', 2.6, 0.85)) + path('M-24 344C40 326 150 326 196 344C230 360 160 378 82 378C2 378 -62 360 -24 344Z', p.line('paper', 2.6, 0.85))
  // the goal: posts, the net behind them
  const net = path('M620 250H790L808 330H626Z', p.fill('deep', 0.16)) + path([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => `M${620 + i * 17} 250L${626 + i * 18.2} 330`).join('') + [0, 1, 2, 3, 4, 5].map((i) => `M${620 + i * 1} ${254 + i * 14}H${791 + i * 3}`).join(''), p.line('paper', 1.3, 0.75))
  const goal = net + path('M610 344V238H800V344', p.line('paper', 7)) + path('M800 238L822 330H806', p.line('paper', 3))
  const flag = (x, y) => path(`M${x} ${y}V${y - 54}`, p.line('paper', 3)) + path(`M${x} ${y - 55}L${x + 24} ${y - 46}L${x} ${y - 37}Z`, p.fill('sun'))
  const ball = oval(462, 383, 15, 3.4, p.fill('deep', 0.25)) + stands(p, THINGS.ball, 462, 384, 25, { C: 'paper', K: 'ink' })
  return sky(p, moon, 520) + TREES.map(([x, s, t]) => round(p, x, 300, s, t)).join('') + `<clipPath id="fp"><path d="${FIELD}"/></clipPath>` + path(FRONT, p.fill('paper')) + path(FIELD, p.fill('leaf')) + `<g clip-path="url(#fp)">${stripes}${lines}</g>` + flag(-210, 392) + goal +
    runner(p, 716, 350, 0.92, { shirt: 'sun', pants: 'deep', arms: 'up', still: true, way: -1 }) + runner(p, 398, 386, 1.16, { shirt: 'accent' }) + runner(p, 262, 372, 1.02, { shirt: 'main', pants: 'paper', hair: 'ink', long: true, skin: 'wood' }) + runner(p, 122, 384, 1.1, { shirt: 'accent', hair: 'ink' }) + runner(p, 1000, 384, 1.1, { shirt: 'main', way: -1 }) + ball + birds(p, [[230, 112, 1], [262, 94, 0.8], [288, 122, 0.7]])
}
/** Dogs off their leads: a fence with its gate, three dogs after a ball, somebody who threw it. */
export function dogrun(p, moon = 96) {
  const near = 'M-500 300C-330 276 -180 272 -20 290C140 308 250 300 400 294C560 288 660 304 816 299C980 294 1130 308 1320 298V404H-500Z'
  const GRASS = 'M-500 330C-300 322 -100 326 100 328C340 332 560 324 816 329C1000 332 1160 326 1320 330V392C1100 402 900 390 700 395C480 400 260 388 40 394C-160 399 -340 390 -500 394Z'
  const fence = path('M-500 306H1320M-500 322H1320', p.line('wood', 4)) + Array.from({ length: 92 }, (_, i) => { const x = -500 + i * 20; return x > 126 && x < 176 ? '' : path(`M${x} 336V298L${x + 5} 292L${x + 10} 298V336Z`, p.fill('paper')) }).join('') + rect(120, 284, 9, 54, p.fill('bark')) + rect(176, 284, 9, 54, p.fill('bark')) + path('M132 332V302H173V332M132 330L173 304', p.line('wood', 4.4))
  const sign = rect(272, 262, 5, 74, p.fill('bark')) + rect(244, 246, 62, 40, p.fill('paper'), 5) + circle(275, 270, 7.4, p.fill('accent')) + [[-10, -7], [-3.6, -12], [3.6, -12], [10, -7]].map(([a, b]) => circle(275 + a, 268 + b, 3.4, p.fill('accent'))).join('')
  const tuft = [[-300, 372], [-60, 380], [440, 384], [640, 372], [930, 378], [1120, 368]].map(([x, y]) => path(`M${x} ${y}l-6 -13M${x + 4} ${y}l1 -17M${x + 9} ${y}l7 -12`, p.line('pine', 2.6))).join('')
  const bench = group(path('M-34 -26H34M-34 -17H34M-38 -5H38', p.line('wood', 5.4)) + path('M-26 -28V8M26 -28V8', p.line('ink', 3.4)), 'translate(716 366)')
  const toss = path('M176 262C250 190 330 178 402 214', `${p.line('paper', 2.4, 0.9)} stroke-dasharray="3 9"`) + circle(416, 222, 10.5, p.fill('sun')) + path('M408 216C414 220 416 226 414 232M424 215C420 220 420 226 424 230', p.line('paper', 1.8))
  const shade = (x, y, w) => oval(x, y, w, 4.4, p.fill('deep', 0.2))
  return sky(p, moon) + path(near, p.fill('hill3')) + TREES.map(([x, s, t]) => round(p, x, 314, s * 1.08, t)).join('') + bush(p, 480, 326, 1, 'pine') + bush(p, 900, 326, 1.1, 'pine') + sign + fence + path(FRONT, p.fill('paper')) + path(GRASS, p.fill('leaf')) + tuft + bench +
    runner(p, 122, 382, 1.24, { shirt: 'accent', pants: 'deep', arms: 'up', still: true, long: true }) +
    shade(330, 384, 42) + `<g transform="rotate(-9 330 380)">${stands(p, DOG, 330, 382, 82, { A: 'wood', B: 'bark', L: 'accent' }, -1)}</g>` + shade(548, 389, 48) + stands(p, DOG, 548, 390, 98, { A: 'paper', B: 'ink', L: 'main' }) + shade(-330, 384, 46) + stands(p, DOG, -330, 385, 92, { A: 'wood', B: 'bark' }, -1) + shade(806, 385, 30) + stands(p, DOG, 806, 386, 60, { A: 'bark', B: 'ink', L: 'sun' }) + shade(1060, 386, 44) + stands(p, DOG, 1060, 387, 88, { A: 'paper', B: 'wood', L: 'accent' }) + toss
}
/** A corner to read in: walls of books, a soft chair under a lamp, a window with the evening in it. */
export function reading(p, moon = 96) {
  const next = seeded(31), TONES = ['accent', 'sun', 'paper', 'leaf', 'hill3', 'accent', 'sun', 'hill2']
  // (the books of a wall in one path a color: hundreds of them, and the picture stays light)
  const shelf = (x0, x1) => {
    const on = {}, put = (tone, x, y, w, h) => { on[tone] = `${on[tone] ?? ''}M${Math.round(x)} ${Math.round(y)}h${Math.round(w)}v${Math.round(h)}h${-Math.round(w)}Z` }, rows = [150, 206, 262, 318, 374]
    for (const y of rows) {
      const foot = y - 5, end = x1 - 3
      let x = x0 + 3, last = 0
      while (x < end - 9) {
        if (next() < 0.08 && x + 34 < end) { for (const i of [0, 1, 2]) put(TONES[i], x + 1, foot - 8 * (i + 1), 32 - i * 4, 7); x += 36; continue }
        const w = Math.min(10 + next() * 10, end - x), h = 47 * (0.62 + next() * 0.34)
        let at = Math.floor(next() * TONES.length); if (TONES[at] === TONES[last]) at = (at + 1) % TONES.length
        put(TONES[at], x, foot - h, w - 1, h); put('band', x, foot - h * 0.8, w - 1, 3); last = at; x += w
      }
    }
    const { band, ...tones } = on
    return rect(x0 - 8, 88, x1 - x0 + 16, 290, p.fill('bark'), 3) + rect(x0, 96, x1 - x0, 276, p.fill('deep')) + Object.entries(tones).map(([tone, d]) => path(d, p.fill(tone))).join('') + path(band, p.fill('deep', 0.3)) + rows.map((y) => rect(x0 - 3, y - 5, x1 - x0 + 6, 6, p.fill('wood'))).join('')
  }
  const window = rect(372, 104, 152, 150, p.fill('paper'), 5) + rect(382, 114, 132, 130, p.fill('hill1')) + `<clipPath id="rw"><rect x="382" y="114" width="132" height="130"/></clipPath><g clip-path="url(#rw)">${circle(478, 146, 17, p.fill('sun'))}${path('M370 214C400 196 440 210 470 200C494 192 520 204 530 200V260H370Z', p.fill('hill2'))}${poplar(p, 410, 246, 0.62)}${round(p, 446, 248, 0.6)}</g>` + rect(445, 114, 6, 130, p.fill('paper')) + rect(382, 174, 132, 5, p.fill('paper')) + rect(362, 250, 172, 9, p.fill('wood'), 2) + path('M362 96H398C396 150 390 200 372 244H362Z', p.fill('accent')) + path('M534 96H498C500 150 506 200 524 244H534Z', p.fill('accent')) + rect(354, 90, 188, 8, p.fill('bark'), 4)
  const lamp = path('M650 366V196', p.line('ink', 4.6)) + rect(628, 364, 44, 7, p.fill('ink'), 3) + path('M622 196L634 156H666L678 196Z', p.fill('sun')) + path('M678 198L716 372H584L622 198Z', p.fill('sun', 0.16))
  const chair = group(path('M-54 -40C-54 -104 -40 -120 0 -120C40 -120 54 -104 54 -40Z', p.fill('accent')) + path('M20 -118C44 -114 54 -96 54 -40H22C32 -70 32 -98 20 -118Z', p.fill('deep', 0.2)) + rect(-50, -48, 100, 28, p.fill('sun'), 10) + path('M-76 -46C-76 -68 -46 -68 -46 -46V-20H46V-46C46 -68 76 -68 76 -46V0H-76Z', p.fill('accent')) + path('M46 -46C46 -68 76 -68 76 -46V0H40C48 -14 46 -30 46 -46Z', p.fill('deep', 0.2)) + rect(-68, -2, 10, 13, p.fill('bark')) + rect(58, -2, 10, 13, p.fill('bark')) +
    path('M0 -46C-12 -56 -30 -56 -38 -50V-76C-28 -82 -12 -82 0 -72C12 -82 28 -82 38 -76V-50C30 -56 12 -56 0 -46Z', p.fill('paper')) + path('M0 -72V-46M-30 -72C-22 -75 -14 -74 -8 -69M-30 -63C-22 -66 -14 -65 -8 -60M30 -72C22 -75 14 -74 8 -69M30 -63C22 -66 14 -65 8 -60', p.line('deep', 2, 0.55)), 'translate(560 372) scale(1.06)')
  const cat = stands(p, THINGS.cat, 410, 388, 62, { A: 'ink', B: 'ink', C: 'paper', L: 'sun', D: 'paper' })
  const pile = [['main', 62], ['sun', 54], ['leaf', 58], ['accent', 46]].map(([tone, w], i) => rect(r1(716 - w / 2), 380 - 11 * (i + 1), w, 10.4, p.fill(tone), 2) + rect(r1(716 - w / 2 + 5), 380 - 11 * (i + 1) + 3, w - 5, 4.4, p.fill('paper'))).join('') + stands(p, THINGS.mug, 716, 337, 24, { A: 'paper', B: 'accent', D: 'bark', C: 'accent' })
  // (the wall goes up to the words; the floor is the page itself)
  return rect(-500, 60, 1820, 320, p.fill('main')) + rect(-500, 372, 1820, 600, p.fill('paper')) + rect(-500, 366, 1820, 8, p.fill('wood')) + shelf(-492, -196) + shelf(-176, 60) + shelf(80, 336) + shelf(776, 1036) + shelf(1056, 1316) + window + lamp + oval(556, 392, 210, 13, p.fill('hill3')) + oval(556, 392, 180, 9.5, p.fill('sun', 0.55)) + chair + cat + pile
}
/** A camp in the woods: tents, a fire, firs and the moon. */
export function camp(p, moon = 96) {
  const near = 'M-500 306C-330 280 -180 276 -20 294C140 312 250 306 400 300C560 294 660 310 816 304C980 298 1130 314 1320 302V404H-500Z'
  const fir = (x, y, s, tone = 'pine') => rect(x - 3 * s, y - 12 * s, 6 * s, 14 * s, p.fill('bark')) + [[62, 60, 0], [88, 48, 24], [110, 34, 48]].map(([top, w, low]) => path(`M${r1(x)} ${r1(y - top * s - 6 * s)}L${r1(x + (w / 2) * s)} ${r1(y - (low + 10) * s)}Q${r1(x)} ${r1(y - (low + 3) * s)} ${r1(x - (w / 2) * s)} ${r1(y - (low + 10) * s)}Z`, p.fill(tone)) + path(`M${r1(x)} ${r1(y - top * s - 6 * s)}L${r1(x + (w / 2) * s)} ${r1(y - (low + 10) * s)}Q${r1(x + 6 * s)} ${r1(y - (low + 4) * s)} ${r1(x)} ${r1(y - (low + 6) * s)}Z`, p.fill('deep', 0.24))).join('')
  const firs = [[-440, 1.3], [-380, 1], [-300, 1.4], [-210, 1.1], [-130, 1.35], [-50, 1], [18, 1.4], [72, 1.05], [330, 1], [374, 1.3], [420, 0.95], [744, 1.3], [796, 1], [850, 1.4], [930, 1.1], [1010, 1.35], [1100, 1], [1180, 1.4], [1270, 1.15]].map(([x, s], i) => fir(x, 326 + (i % 3) * 4, s, i % 4 === 1 ? 'leaf' : 'pine')).join('')
  const tent = (x, y, s, tone) => group(path('M-80 0L0 -92L80 0Z', p.fill(tone)) + path('M0 -92L80 0H26Z', p.fill('deep', 0.24)) + path('M-24 0L0 -62L24 0Z', p.fill('deep')) + path('M-24 0L0 -62L-8 0Z', p.fill('paper')) + path('M-6 -100L0 -90L6 -100', p.line('bark', 3)) + path('M-80 0L-98 8M80 0L98 8', p.line('paper', 2)) + rect(-84, -1, 168, 4, p.fill('deep', 0.4), 2), `translate(${x} ${y}) scale(${s})`)
  const fire = oval(470, 388, 70, 9, p.fill('sun', 0.35)) + stands(p, THINGS.campfire, 470, 392, 78, { L: 'sun', F: 'sun', B: 'bark', A: 'accent', C: 'paper' })
  const logs = [[372, 386, 1], [576, 388, -1]].map(([x, y, way]) => group(rect(-34, -13, 68, 15, p.fill('bark'), 7) + circle(27, -5.5, 7.5, p.fill('wood')) + circle(27, -5.5, 3.6, p.fill('bark')), `translate(${x} ${y}) scale(${way} 1)`)).join('')
  const stars = [[150, 70], [230, 120], [330, 58], [420, 104], [90, 140], [720, 64], [780, 130], [-120, 90], [-260, 60], [960, 80], [1120, 110]].map(([x, y], i) => circle(x, y, i % 3 ? 2 : 3, p.fill('paper', 0.9))).join('')
  return stars + circle(612, moon, 46, p.fill('sun')) + path(BACK, p.fill('hill1')) + path(MID, p.fill('hill2')) + path(near, p.fill('hill3')) + firs + path(FRONT, p.fill('paper')) + tent(206, 366, 1.12, 'accent') + tent(664, 366, 0.98, 'sun') + tent(-290, 370, 1.1, 'sun') + tent(1010, 368, 1.1, 'accent') + logs + fire
}
const at = { foot: 412, high: 378 }
export const DOINGS = {
  pitch: { ...at, draw: pitch, says: 'Children playing soccer: a striped field, a goal with its net and the ball' },
  dogrun: { ...at, draw: dogrun, says: 'A dog park: a white fence, a bench, and dogs running after a ball' },
  reading: { ...at, draw: reading, says: 'A corner to read in: shelves of books, a soft chair, a lamp and a cat by the window' },
  camp: { ...at, draw: camp, says: 'A camp in the woods: tents, firs and a fire with logs around it' },
}
export { brushes }
