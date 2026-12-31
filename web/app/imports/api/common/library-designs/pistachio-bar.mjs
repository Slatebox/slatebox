// Something back on the menu: one ice cream bar, bigger than the page, leaning across a page cut corner to corner.
import { SHAPES, brushes, describe, drawing, group, oval, page, path, r1, rect, seeded, saysParts, words } from './kit.mjs'

const C = Object.freeze({
  pink: '#ff6f9f', hot: '#f4437f', green: '#bfdc7a', leaf: '#93b84a', mint: '#e2f2b0', choc: '#3d1420', cocoa: '#6b2a34', shine: '#a3535c', nut: '#e9c67c', shell: '#c98f3c', stick: '#f4d6a0', grain: '#d6a765',
})
const { fill, line } = brushes(C)
const HEAD = 'Anton'
const TEXT = 'PT Sans'

/** The bar, upright, its middle at 0,0 and 460 x 800: pistachio below, chocolate and nuts above, one bite gone. */
function bar(id) {
  const [w, h, top] = [230, 400, 214]
  const outline = `M${-w} ${h - 46}V${-h + top}A${w} ${top} 0 0 1 60 ${-h + 8}C54 ${-h + 44} 70 ${-h + 74} 104 ${-h + 70}C100 ${-h + 112} 128 ${-h + 136} 162 ${-h + 122}C166 ${-h + 156} 194 ${-h + 172} ${w - 7} ${-h + 156}Q${w} ${-h + 190} ${w} ${-h + top + 26}V${h - 46}Q${w} ${h} ${w - 46} ${h}H${-w + 46}Q${-w} ${h} ${-w} ${h - 46}Z`
  const next = seeded(9)
  // the chocolate's lower edge runs down in drips
  const drip = `M-260 -430H260V-20C246 40 214 44 200 4C190 -26 160 -26 150 10C136 96 92 96 80 22C72 -20 36 -22 26 14C14 52 -20 52 -32 14C-44 -24 -78 -18 -86 30C-98 128 -146 128 -158 36C-166 -4 -192 -6 -202 26C-212 60 -246 56 -260 10Z`
  let nuts = ''
  for (let i = 0; i < 64; i++) {
    const [x, y] = [-206 + next() * 412, -366 + next() * 350]
    if ((x > 10 && y < -200) || (x < -130 && y < -90) || (x < -40 && y < -300)) continue
    const [r, t] = [9 + next() * 11, next() * 360]
    nuts += group(path(`M${r1(-r)} ${r1(r * 0.5)}L${r1(-r * 0.4)} ${r1(-r * 0.7)}L${r1(r * 0.7)} ${r1(-r * 0.5)}L${r1(r)} ${r1(r * 0.4)}L${r1(r * 0.1)} ${r1(r * 0.8)}Z`, fill(next() > 0.42 ? 'nut' : next() > 0.5 ? 'green' : 'shell')), `translate(${r1(x)} ${r1(y)}) rotate(${r1(t)})`)
  }
  let seeds = ''
  for (let i = 0; i < 30; i++) seeds += oval(-200 + next() * 400, 70 + next() * 300, 4 + next() * 6, 3 + next() * 4, fill(next() > 0.4 ? 'leaf' : 'shell'), next() * 180)
  const stick = rect(-52, h - 20, 104, 330, fill('stick'), 50) + path(`M-22 ${h + 40}Q-30 ${h + 150} -20 ${h + 270}M16 ${h + 30}Q28 ${h + 130} 14 ${h + 250}`, line('grain', 6)) + rect(-52, h - 20, 104, 44, fill('grain'))
  const bite = `M60 ${-h - 30}V${-h + 8}C54 ${-h + 44} 70 ${-h + 74} 104 ${-h + 70}C100 ${-h + 112} 128 ${-h + 136} 162 ${-h + 122}C166 ${-h + 156} 194 ${-h + 172} ${w - 7} ${-h + 156}H${w + 30}`
  return path(outline, fill('choc', 0.2), ' transform="translate(-10 52)"') + rect(-62, h, 104, 340, fill('choc', 0.2), 50)
    + `<clipPath id="${id}"><path d="${outline}"/></clipPath>` + stick
    + group(path(outline, fill('green'))
      + [-138, 0, 138].map((x) => rect(x - 23, -h + 90, 46, h * 2 - 160, fill('leaf'), 23) + rect(x + 9, -h + 106, 10, h * 2 - 192, fill('mint'), 5)).join('') + seeds
      + path(drip, fill('cocoa'), ' transform="translate(0 16)"') + path(drip, fill('choc')) + nuts
      + path('M-190 -170C-186 -262 -144 -326 -76 -350', line('shine', 20)) + path('M-191 -112V-124', line('shine', 20))
      + path(`M${w - 40} ${-h}H${w + 40}V${h + 40}H${w - 40}Z`, fill('choc', 0.13)) + path(`M-300 ${h - 34}H300V${h + 40}H-300Z`, fill('choc', 0.1))
      // the bite: the pistachio shows inside the chocolate
      + path(bite, line('cocoa', 124)) + path(bite, line('green', 100)) + path(bite, line('mint', 44)), '', ` clip-path="url(#${id})"`)
}
/** Chopped nuts in the air: [x, y, size, turn, paint]. */
const crumbs = (list) => list.map(([x, y, r, t, paint]) => group(path(`M${-r} ${r1(r * 0.5)}L${r1(-r * 0.4)} ${r1(-r * 0.7)}L${r1(r * 0.7)} ${r1(-r * 0.5)}L${r} ${r1(r * 0.4)}L${r1(r * 0.1)} ${r1(r * 0.8)}Z`, fill(paint)), `translate(${x} ${y}) rotate(${t})`)).join('')
const lean = (x, y, turn, s) => group(bar('bar'), `translate(${x} ${y}) rotate(${turn}) scale(${s})`)

const back = (at) => words('back', { text: 'Pistachio\nis back.', font: HEAD, color: C.choc, caps: true, tall: 1.08, role: 'title', ...at })
const shop = (at) => words('shop', { text: 'Marlow’s Frozen', font: TEXT, weight: 700, color: C.choc, role: 'kicker', ...at })
const until = (at) => words('until', { text: 'From June 26, until we run out.\nWe always run out.', font: TEXT, weight: 700, color: C.choc, tall: 1.3, ...at })
/** The page's other half, cut from (0, a) to (W, b). */
const cut = (W, H, a, b) => drawing('cut', { x: 0, y: 0, w: W, h: H, palette: C, says: 'A page cut from corner to corner', marks: path(`M0 ${a}L${W} ${b}V${H}H0Z`, fill('hot')) })
const ice = (at, marks) => drawing('bar', { ...at, marks, palette: C, says: 'A pistachio ice cream bar dipped in chocolate and nuts, one bite gone' })

function post() {
  const { width: W, height: H } = SHAPES.post
  return [
    page(SHAPES.post, C.pink),
    cut(W, H, H, 380),
    ice({ x: 0, y: 590, w: W, h: H - 590 }, lean(596, 990, 40, 1.02) + crumbs([[986, 640, 17, 20, 'nut'], [1034, 742, 12, 70, 'shell'], [1016, 842, 15, 130, 'mint'], [928, 664, 9, 10, 'mint']])),
    back({ x: 50, y: 116, w: 958, h: 413, valign: 'middle', size: 154 }),
    shop({ x: 56, y: 60, w: 470, h: 63, valign: 'bottom', size: 40 }),
    until({ x: 56, y: 520, w: 514, h: 130, valign: 'top', size: 37 }),
  ]
}
function story() {
  const { width: W, height: H } = SHAPES.story
  return [
    page(SHAPES.story, C.pink),
    cut(W, H, H, 660),
    ice({ x: 0, y: 860, w: W, h: H - 860 }, lean(560, 1400, 34, 1.22) + crumbs([[950, 884, 18, 20, 'nut'], [1026, 1000, 13, 70, 'shell'], [1000, 1130, 16, 130, 'mint'], [890, 906, 10, 10, 'mint']])),
    shop({ x: 56, y: 262, w: 960, h: 70, size: 42 }),
    back({ x: 50, y: 306, w: 980, h: 420, size: 154 }),
    until({ x: 56, y: 706, w: 554, h: 177, valign: 'top', size: 40 }),
  ]
}
function wide() {
  const { width: W, height: H } = SHAPES.wide
  return [
    page(SHAPES.wide, C.pink),
    cut(W, H, 1500, 40),
    ice({ x: 760, y: 0, w: W - 760, h: H }, lean(1424, 540, 45, 1.16) + crumbs([[1794, 86, 18, 20, 'nut'], [1858, 196, 13, 70, 'shell'], [1846, 330, 16, 130, 'mint'], [1716, 64, 10, 10, 'mint']])),
    shop({ x: 76, y: 66, w: 900, h: 80, size: 46 }),
    back({ x: 68, y: 170, w: 811, h: 442, valign: 'top', size: 165 }),
    until({ x: 76, y: 830, w: 608, h: 178, valign: 'top', size: 44 }),
  ]
}

const PARTS = saysParts('back', ['until'], ['shop'])
export default Object.freeze({
  slug: 'design-pistachio-bar', title: 'Back on the menu', parts: PARTS,
  summary: 'A menu change as a post, a story and a wide picture: one ice cream bar with a bite gone, leaning right across the page.',
  description: describe('The words are text notes, the pink page is a plain colored note, and the ice cream bar and the darker corner behind it are drawings you can move.'),
  synonyms: ['menu change', 'new on the menu', 'ice cream', 'dessert', 'product', 'special'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
