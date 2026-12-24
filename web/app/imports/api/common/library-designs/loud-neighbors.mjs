// A neighborhood concert: every window on the street is a stage. One neighbor holds a pillow over his ears, and a cat
// has had enough. The rings in the night sky are the noise.
import { SHAPES, brushes, circle, describe, drawing, group, oval, page, path, plain, r1, rect, words } from './kit.mjs'

const C = Object.freeze({
  night: '#151a40', ring: '#222a5c', hum: '#3b478f', ink: '#0d1130', cream: '#fff1d2', lamp: '#ffd873', rose: '#e9506e', wine: '#b8324f', ochre: '#f39a2b', rust: '#c4710f',
  teal: '#1f9c95', pine: '#0f6f6d', brass: '#ffbe1a', bronze: '#c97f00', wood: '#a8441a', walnut: '#6f2608', sky: '#8fd3e8', blue: '#3a55c9',
  skin1: '#f2b48c', skin2: '#8b4c2c', skin3: '#c97f50', skin4: '#5b2f1c', gray: '#d8dbe8', blush: '#ff7f86',
})
const { fill, line } = brushes(C)
const HEAD = 'Anton'
const TEXT = 'PT Sans'

// ─── The neighbors, each in a window 240 wide and 250 high, its sill at y 0 ─────────────────────
const arm = (points, sleeve, skin, wide = 30) => path(`M${points.map((p) => p.join(' ')).join('L')}`, line(sleeve, wide)) + circle(points.at(-1)[0], points.at(-1)[1], wide * 0.56, fill(skin))

const HAIR = {
  afro: (c) => [circle(0, -186, 58, fill(c)), path('M-33 -176C-30 -204 30 -204 33 -176C16 -190 -16 -190 -33 -176Z', fill(c))],
  bun: (c) => [circle(0, -226, 22, fill(c)) + oval(0, -178, 41, 44, fill(c)), path('M-36 -164C-36 -214 36 -214 36 -164C26 -186 4 -194 -10 -192C-20 -188 -30 -180 -36 -164Z', fill(c))],
  long: (c) => [path('M-46 -170C-50 -228 50 -228 46 -170C48 -130 60 -112 62 -92C58 -72 32 -84 0 -84C-32 -84 -58 -72 -62 -92C-60 -112 -48 -130 -46 -170Z', fill(c)), path('M-36 -166C-36 -216 36 -216 36 -166C24 -180 12 -192 6 -200C-4 -184 -20 -174 -36 -166Z', fill(c))],
  short: (c) => ['', path('M-38 -166C-46 -222 44 -226 38 -166C32 -178 30 -186 24 -190C8 -184 -18 -184 -28 -190C-32 -182 -34 -176 -38 -166Z', fill(c))],
  beard: (c) => ['', path('M-36 -170C-38 -112 38 -112 36 -170C30 -150 20 -152 0 -152C-20 -152 -30 -150 -36 -170Z', fill(c)) + path('M-36 -176C-36 -200 -28 -208 -20 -210C-26 -198 -30 -188 -36 -176ZM36 -176C36 -200 28 -208 20 -210C26 -198 30 -188 36 -176Z', fill(c))],
  hat: (c, more) => ['', path('M-58 -190C-30 -198 30 -198 58 -190C52 -180 -52 -180 -58 -190Z', fill(c)) + path('M-34 -190L-29 -226C-16 -232 16 -232 29 -226L34 -190Z', fill(c)) + path('M-34 -194C-12 -200 12 -200 34 -194L32 -204C12 -209 -12 -209 -32 -204Z', fill(more))],
}
const MOUTHS = {
  smile: () => path('M-13 -147C-8 -137 8 -137 13 -147', line('ink', 4.5)),
  sing: () => oval(2, -143, 10, 13, fill('ink')) + oval(2, -136, 6, 5, fill('blush')),
  hum: () => circle(0, -145, 5, fill('ink')),
  cross: () => path('M-12 -138C-6 -148 6 -148 12 -138', line('ink', 5)),
  none: () => '',
}
/** Someone from the sill up. eyes: closed (happy), or open and tired. */
function neighbor({ skin, hair, shirt, style, more = 'brass', mouth = 'smile', tilt = 0, x = 0, eyes = 'closed', cheek = true }) {
  const [behind, front] = HAIR[style](hair, more)
  let head = behind + oval(-35, -164, 8, 11, fill(skin)) + oval(35, -164, 8, 11, fill(skin)) + oval(0, -166, 35, 41, fill(skin))
  if (cheek) head += circle(-20, -152, 7, fill('blush', 0.55)) + circle(20, -152, 7, fill('blush', 0.55))
  head += eyes === 'closed' ? path('M-22 -166C-18 -173 -11 -173 -7 -166M7 -166C11 -173 18 -173 22 -166', line('ink', 4.5)) : circle(-14, -166, 9, fill('cream')) + circle(14, -166, 9, fill('cream')) + circle(-12, -164, 4, fill('ink')) + circle(12, -164, 4, fill('ink')) + path('M-26 -182L-6 -176M26 -182L6 -176', line('ink', 5))
  head += front + MOUTHS[mouth]()
  return group(
    path('M-84 0C-84 -74 -64 -108 -26 -112L26 -112C64 -108 84 -74 84 0Z', fill(shirt)) + path('M-15 -142L15 -142L17 -110C8 -100 -8 -100 -17 -110Z', fill(skin)) + group(head, `rotate(${tilt} 0 -130)`),
    `translate(${x} 0)`)
}

const trumpet = () => {
  const horn = path('M4 0L150 0', line('bronze', 13)) + path('M4 -2L150 -2', line('brass', 9)) + path('M40 0C28 0 28 34 42 34L104 34C118 34 118 0 106 0', line('brass', 9))
    + path('M138 -7C168 -8 184 -22 192 -42C200 -20 200 18 192 40C184 20 168 7 138 6Z', fill('brass')) + oval(193, -1, 9, 41, fill('bronze')) + rect(-6, -7, 14, 13, fill('cream'), 4)
    + [58, 76, 94].map((x) => rect(x - 6, -22, 12, 44, fill('bronze'), 4) + rect(x - 4, -32, 8, 12, fill('cream'), 3)).join('')
  return neighbor({ x: -44, skin: 'skin2', hair: 'ink', shirt: 'cream', style: 'hat', more: 'rose', mouth: 'none', tilt: -8 }) + group(horn, 'translate(-20 -146) rotate(-13)')
    + arm([[-112, -66], [-60, -58], [32, -128]], 'cream', 'skin2', 28) + arm([[22, -78], [56, -92], [62, -142]], 'cream', 'skin2', 28)
}
const bass = () => neighbor({ x: 34, skin: 'skin1', hair: 'wood', shirt: 'blue', style: 'bun', tilt: 9 })
  + path('M-58 12C-104 12 -100 -44 -78 -52C-90 -64 -92 -104 -44 -108C4 -104 2 -64 -10 -52C12 -44 16 12 -30 12Z', fill('walnut')) + path('M-54 12C-96 12 -92 -42 -70 -52C-82 -62 -84 -98 -44 -102C-4 -98 -6 -62 -18 -52C4 -42 8 12 -34 12Z', fill('wood'))
  + path('M-74 -26C-66 -36 -72 -12 -64 -20M-24 -26C-16 -36 -22 -12 -14 -20', line('ink', 4)) + rect(-51, -256, 14, 220, fill('ink'), 5) + path('M-60 -258C-60 -276 -28 -276 -28 -258L-34 -236L-54 -236Z', fill('walnut'))
  + path('M-48 -250L-48 4M-40 -250L-40 4', line('cream', 2)) + arm([[-20, -84], [-14, -120], [-42, -152]], 'blue', 'skin1', 28) + path('M-104 -30L74 -48', line('cream', 5)) + arm([[100, -62], [104, -30], [54, -44]], 'blue', 'skin1', 28)
const drums = () => neighbor({ skin: 'skin3', hair: 'ink', shirt: 'rose', style: 'afro', mouth: 'sing' })
  + arm([[-66, -84], [-98, -112], [-70, -150]], 'rose', 'skin3', 26) + path('M-74 -146L-110 -214', line('cream', 7)) + arm([[66, -84], [100, -72], [62, -66]], 'rose', 'skin3', 26) + path('M66 -66L10 -46', line('cream', 7))
  + path('M-96 0L-96 -84M98 0L98 -108', line('gray', 5)) + oval(-94, -86, 38, 7, fill('brass')) + oval(98, -110, 34, 6, fill('brass')) + rect(-62, -44, 58, 46, fill('teal')) + oval(-33, -44, 29, 8, fill('cream')) + rect(6, -40, 66, 42, fill('ochre')) + oval(39, -40, 33, 9, fill('cream'))
  + path('M-62 -8L-4 -8M6 -6L72 -6', line('ink', 5))
const accordion = () => {
  let bellows = ''
  for (let i = 0; i < 6; i++) bellows += path(`M${-46 + i * 15} ${-82 - (i % 2) * 6}L${-31 + i * 15} ${-82 - ((i + 1) % 2) * 6}L${-31 + i * 15} ${-6 + ((i + 1) % 2) * 6}L${-46 + i * 15} ${-6 + (i % 2) * 6}Z`, fill(i % 2 ? 'cream' : 'rose'))
  return neighbor({ skin: 'skin1', hair: 'gray', shirt: 'pine', style: 'beard', tilt: -6 }) + arm([[-76, -70], [-104, -40], [-88, -30]], 'pine', 'skin1', 28) + arm([[76, -70], [104, -40], [88, -30]], 'pine', 'skin1', 28)
    + bellows + rect(-90, -96, 44, 100, fill('ink'), 8) + rect(44, -96, 44, 100, fill('ink'), 8) + [0, 1, 2, 3, 4].map((i) => rect(-86, -88 + i * 18, 22, 13, fill('cream'), 2) + circle(60, -80 + i * 18, 4.5, fill('brass')) + circle(74, -80 + i * 18, 4.5, fill('brass'))).join('')
    + circle(-100, -48, 15, fill('skin1')) + circle(98, -48, 15, fill('skin1'))
}
const singer = () => neighbor({ skin: 'skin4', hair: 'ink', shirt: 'ochre', style: 'long', mouth: 'sing', tilt: 8, x: -8 }) + arm([[60, -84], [98, -120], [92, -186]], 'ochre', 'skin4', 26) + arm([[-72, -80], [-92, -48], [-50, -88]], 'ochre', 'skin4', 26)
  + path('M-52 -84L-34 -106', line('ink', 11)) + circle(-28, -114, 14, fill('gray')) + path('M-37 -106L-22 -98', line('cream', 5))
const keys = () => {
  let board = rect(-128, -46, 256, 52, fill('ink'), 6)
  for (let i = 0; i < 14; i++) board += rect(-121 + i * 17.4, -38, 15.6, 40, fill('cream'), 2)
  for (const i of [1, 2, 4, 5, 6, 8, 9, 11, 12, 13]) board += rect(-126 + i * 17.4, -38, 10, 24, fill('ink'))
  return neighbor({ skin: 'skin2', hair: 'walnut', shirt: 'lamp', style: 'afro', tilt: -10 }) + board + arm([[-72, -76], [-96, -62], [-62, -38]], 'lamp', 'skin2', 27) + arm([[72, -76], [96, -62], [48, -38]], 'lamp', 'skin2', 27)
}
const guitar = () => neighbor({ skin: 'skin3', hair: 'walnut', shirt: 'cream', style: 'short', tilt: 7 })
  + group(path('M-44 -40C-86 -46 -90 44 -42 40C-24 38 -20 26 0 28C24 32 40 22 40 0C40 -22 24 -34 2 -30C-18 -26 -24 -38 -44 -40Z', fill('rose')) + circle(0, -1, 13, fill('ink')) + rect(-48, -14, 9, 26, fill('ink'), 2) + rect(20, -8, 130, 15, fill('ink'), 3) + rect(146, -13, 34, 25, fill('walnut'), 5) + path('M-44 -3L150 -3M-44 3L150 3', line('cream', 1.8)), 'translate(-28 -34) rotate(-24)')
  + arm([[-76, -72], [-100, -34], [-34, -34]], 'cream', 'skin3', 27) + arm([[72, -78], [106, -66], [78, -88]], 'cream', 'skin3', 27)
const cat = () => path('M-120 -250L-62 -250C-60 -160 -78 -80 -108 0L-120 0Z', fill('rose')) + path('M120 -250L62 -250C60 -160 78 -80 108 0L120 0Z', fill('rose')) + path('M-104 -250C-100 -160 -108 -80 -114 -10M-84 -250C-82 -170 -94 -90 -104 -40M104 -250C100 -160 108 -80 114 -10M84 -250C82 -170 94 -90 104 -40', line('wine', 5))
  + path('M44 -10C92 -4 92 -62 66 -70', line('ink', 17)) + path('M-46 2C-56 -70 -30 -104 0 -104C30 -104 56 -70 46 2Z', fill('ink')) + path('M-46 -128C-64 -152 -66 -164 -62 -176C-46 -172 -34 -164 -26 -156C-10 -162 10 -162 26 -156C34 -164 46 -172 62 -176C66 -164 64 -152 46 -128C50 -84 -50 -84 -46 -128Z', fill('ink'))
  + path('M-32 -130L-8 -122C-12 -112 -28 -112 -32 -130ZM32 -130L8 -122C12 -112 28 -112 32 -130Z', fill('lamp')) + path('M-18 -122L-17 -114M18 -122L17 -114', line('ink', 4)) + path('M-5 -108L5 -108L0 -102Z', fill('blush')) + path('M-10 -94C-6 -100 6 -100 10 -94', line('blush', 3.5)) + path('M-28 -104L-66 -110M-28 -99L-64 -94M28 -104L66 -110M28 -99L64 -94', line('cream', 2.4, 0.8)) + oval(-20, 0, 17, 9, fill('ink')) + oval(20, 0, 17, 9, fill('ink'))
const awake = () => neighbor({ skin: 'skin1', hair: 'wood', shirt: 'sky', style: 'short', mouth: 'cross', eyes: 'open', cheek: false })
  + path('M-50 -112C-94 -112 -102 -188 -78 -214C-52 -244 52 -244 78 -214C102 -188 94 -112 50 -112C38 -112 40 -140 42 -166C42 -198 24 -206 0 -206C-24 -206 -42 -198 -42 -166C-40 -140 -38 -112 -50 -112Z', fill('cream')) + path('M-72 -196C-66 -206 -58 -212 -48 -216M72 -196C66 -206 58 -212 48 -216M-78 -140L-66 -146M78 -140L66 -146', line('gray', 5))
  + arm([[-74, -66], [-106, -104], [-74, -150]], 'sky', 'skin1', 28) + arm([[74, -66], [106, -104], [74, -150]], 'sky', 'skin1', 28)

const STAGE = { trumpet: [trumpet, 'teal'], bass: [bass, 'lamp'], drums: [drums, 'sky'], accordion: [accordion, 'lamp'], singer: [singer, 'sky'], keys: [keys, 'rose'], guitar: [guitar, 'lamp'], cat: [cat, 'lamp'], awake: [awake, 'blue'] }

/** One window, its sill's middle at (x, y). */
function stage(who, x, y, s, trim) {
  const [act, wall] = STAGE[who]
  const room = path('M-120 0L-120 -196C-120 -262 120 -262 120 -196L120 0Z', fill(wall))
  return group(path('M-138 6L-138 -200C-138 -284 138 -284 138 -200L138 6Z', fill(trim)) + room + act() + rect(-150, -2, 300, 24, fill('cream'), 3) + rect(-140, 22, 280, 9, fill(trim)), `translate(${r1(x)} ${r1(y)}) scale(${r1(s * 100) / 100})`)
}

const PAINT = { rose: ['rose', 'wine'], ochre: ['ochre', 'rust'], teal: ['teal', 'pine'] }
/** A house from its roof to `bottom`: who plays on each floor, top floor first. */
function house({ x, w, top, bottom, color, floors, first, step, s, chimney = 0, chimneyTall = 74 }) {
  const [wall, dark] = PAINT[color]
  let marks = rect(x, top, w, bottom - top, fill(wall))
  for (let y = top + 70, k = 0; y < bottom; y += 46, k++) for (const at of [0.03, 0.915]) marks += rect(x + w * at + (k % 2) * 6 - 3, y, 24, 10, fill(dark, 0.55))
  marks += rect(x - 6, top - 18, w + 12, 24, fill('cream')) + rect(x, top + 6, w, 22, fill(dark))
  for (let i = 0; i < 9; i++) marks += rect(x + (w / 9) * (i + 0.5) - 7, top + 6, 14, 22, fill('cream'))
  if (chimney) marks += rect(x + w * chimney, top - chimneyTall, 46, chimneyTall - 16, fill(dark)) + rect(x + w * chimney - 7, top - chimneyTall - 10, 60, 14, fill('cream'))
  floors.forEach((who, i) => { marks += stage(who, x + w / 2, first + i * step, s, dark) })
  return marks
}
/** A house as its own drawing, with room at its sides for the horns that stick out, but not past the page. */
const home = (id, at) => {
  const [left, right] = [Math.max(0, at.x - 24), Math.min(at.page, at.x + at.w + 24)]
  return drawing(id, { x: left, y: at.top - 90, w: right - left, h: at.bottom - at.top + 90, marks: house(at), palette: C, says: 'A house with a neighbor playing in every window' })
}
/** Rings of noise round (x, y). */
const noise = (x, y, from, step, count) => Array.from({ length: count }, (_, i) => circle(x, y, from + i * step, line('ring', 20))).join('')
const quaver = (x, y, s, turn, color) => group(oval(0, 0, 17, 12, fill(color), -20) + path('M15 -4L15 -66C22 -48 44 -48 40 -22', line(color, 7)), `translate(${x} ${y}) rotate(${turn}) scale(${s})`)
const moon = (x, y, r) => circle(x, y, r, fill('lamp')) + circle(x - r * 0.3, y - r * 0.2, r * 0.17, fill('ochre', 0.45)) + circle(x + r * 0.32, y + r * 0.3, r * 0.24, fill('ochre', 0.45)) + circle(x + r * 0.2, y - r * 0.46, r * 0.1, fill('ochre', 0.45))

const loud = (at) => words('loud', { text: 'Loud', font: HEAD, color: C.cream, caps: true, tall: 1.1, role: 'title', ...at })
const neighbors = (at) => words('neighbors', { text: 'neighbors', font: HEAD, color: C.lamp, caps: true, tall: 1.1, role: 'title', ...at })
const details = (at) => words('details', { text: 'Saturday, June 12, from 7 to 10\nAlder Street, out the windows', font: TEXT, weight: 700, color: C.cream, tall: 1.3, ...at })

function post() {
  const { width: W, height: H } = SHAPES.post
  const [first, step, s] = [866, 268, 0.82]
  const row = { page: W, bottom: 1170, first, step, s }
  return [
    page(SHAPES.post, C.night),
    drawing('noise', { x: 0, y: 0, w: W, h: 700, marks: noise(180, 720, 120, 74, 14) + quaver(842, 236, 2.3, -8, 'hum') + quaver(940, 420, 1.5, 14, 'hum'), palette: C, says: 'Music notes and rings of sound in the night sky' }),
    home('house_1', { ...row, x: 0, w: 360, top: 618, color: 'rose', floors: ['trumpet', 'drums'] }),
    home('house_3', { ...row, x: 720, w: 360, top: 606, chimney: 0.68, chimneyTall: 54, color: 'ochre', floors: ['singer', 'awake'] }),
    home('house_2', { ...row, x: 360, w: 360, top: 594, color: 'teal', floors: ['bass', 'accordion'] }),
    plain('pavement', { x: 0, y: 1162, w: W, h: H - 1162, fill: C.ink }),
    loud({ x: 44, y: 2, w: 624, h: 482, valign: 'top', size: 310 }),
    neighbors({ x: 51, y: 373, w: 610, h: 223, valign: 'top', size: 139 }),
    details({ x: 55, y: 1184, w: 974, h: 116, valign: 'top', size: 40 }),
  ]
}

function story() {
  const { width: W, height: H } = SHAPES.story
  const [first, step, s] = [1290, 296, 0.84]
  const row = { page: W, bottom: H, first, step, s }
  return [
    page(SHAPES.story, C.night),
    drawing('noise', { x: 0, y: 0, w: W, h: 1100, marks: noise(180, 1080, 120, 78, 18) + moon(900, 130, 74) + quaver(200, 170, 1.3, -10, 'rose') + quaver(420, 110, 1, 12, 'teal') + quaver(620, 190, 1.2, -6, 'ochre'), palette: C, says: 'The moon, music notes and rings of sound in the night sky' }),
    home('house_1', { ...row, x: 0, w: 360, top: 1036, color: 'rose', floors: ['trumpet', 'drums', 'cat'] }),
    home('house_3', { ...row, x: 720, w: 360, top: 1020, chimney: 0.68, color: 'ochre', floors: ['singer', 'awake', 'guitar'] }),
    home('house_2', { ...row, x: 360, w: 360, top: 1008, color: 'teal', floors: ['bass', 'accordion', 'keys'] }),
    loud({ x: 42, y: 165.5, w: 676, h: 527, valign: 'middle', size: 336 }),
    neighbors({ x: 50, y: 572, w: 666, h: 239, valign: 'top', size: 150 }),
    details({ x: 55, y: 782, w: 631, h: 166, valign: 'middle', size: 46 }),
  ]
}

function wide() {
  const { width: W, height: H } = SHAPES.wide
  const [first, step, s] = [394, 306, 0.8]
  const row = { page: W, bottom: H, first, step, s }
  return [
    page(SHAPES.wide, C.night),
    drawing('noise', { x: 0, y: 0, w: W, h: H, marks: noise(1060, 380, 120, 82, 14) + quaver(744, 330, 2, -8, 'hum') + quaver(830, 170, 1.4, 14, 'hum') + quaver(810, 640, 1.7, 8, 'hum'), palette: C, says: 'Music notes and rings of sound in the night sky' }),
    home('house_1', { ...row, x: 942, w: 326, top: 146, color: 'rose', floors: ['trumpet', 'drums', 'cat'] }),
    home('house_3', { ...row, x: 1594, w: 326, top: 132, chimney: 0.68, color: 'ochre', floors: ['singer', 'awake', 'guitar'] }),
    home('house_2', { ...row, x: 1268, w: 326, top: 120, chimney: 0.68, color: 'teal', floors: ['bass', 'accordion', 'keys'] }),
    loud({ x: 62, y: 40, w: 628, h: 487, valign: 'top', size: 310 }),
    neighbors({ x: 69, y: 413, w: 610, h: 223, valign: 'top', size: 139 }),
    details({ x: 74, y: 814, w: 605, h: 160, valign: 'middle', size: 44 }),
  ]
}

export default Object.freeze({
  slug: 'design-loud-neighbors', title: 'Street concert',
  summary: 'A neighborhood concert as a post, a story and a wide picture: a musician in every window of the street.',
  description: describe('The words are text notes, the night sky is a plain colored note, and the houses and the rings of sound are drawings you can move.'),
  synonyms: ['concert', 'gig', 'live music', 'block party', 'neighborhood', 'street party', 'band'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
