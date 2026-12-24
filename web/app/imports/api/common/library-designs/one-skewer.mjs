// A menu on a skewer: it runs down the page, and each thing on it is next to the dish it belongs to.
import { SHAPES, brushes, circle, describe, drawing, group, oval, page, part, path, polar, r1, rect, seeded, words } from './kit.mjs'

const C = Object.freeze({ paper: '#fbf1dc', ink: '#2a1710', red: '#c22a20', dark: '#9c1f1b', flesh: '#f2705a', cream: '#fff8e8', char: '#5a3218', brown: '#b9713a', gold: '#e8a53a', steel: '#b9bdc4', iron: '#7d828c', plum: '#7b2a5a', pink: '#e9b3cf', yellow: '#ffd05a' })
const { fill, line } = brushes(C)
const HEAD = 'Abril Fatface'
const TEXT = 'Lora'

/** Each piece is drawn about (0, 0), 150 wide, with the skewer running down through it. */
const pieces = {
  // bread, toasted, with the grill's marks
  bread: () => path('M-66 -34C-60 -50 58 -52 66 -34C76 -10 72 24 62 38C40 50 -44 50 -64 38C-76 18 -74 -14 -66 -34Z', fill('char')) + path('M-59 -30C-52 -42 50 -44 58 -30C66 -10 64 18 55 30C36 40 -40 40 -57 30C-66 14 -66 -10 -59 -30Z', fill('gold')) + path('M-44 -36L-54 32M-14 -40L-24 38M16 -40L8 38M44 -36L38 34', line('char', 8)) + [[-34, 0], [0, -14], [28, 6], [-4, 22], [50, -10]].map(([x, y]) => oval(x, y, 4, 3, fill('brown'))).join(''),
  // a tomato, cut across
  tomato: () => { let out = circle(0, 0, 64, fill('red')) + circle(0, 0, 55, fill('flesh')); for (let i = 0; i < 5; i++) { const a = i * 72 - 90; const [x, y] = polar(0, 0, a, 32); out += oval(x, y, 18, 13, fill('dark'), a + 90) + [-7, 0, 7].map((k) => { const [p, q] = polar(x, y, a + 90, k); return oval(p, q, 2.6, 4.4, fill('yellow'), a + 90) }).join('') } return out + circle(0, 0, 9, fill('flesh')) + path('M-44 -32Q-34 -48 -16 -53', line('cream', 5)) },
  // lamb, or whatever is off the coals
  meat: () => path('M-70 -30C-62 -48 -20 -42 6 -46C40 -52 68 -40 72 -16C76 8 70 34 48 42C20 50 -30 46 -54 40C-76 32 -78 -8 -70 -30Z', fill('char')) + path('M-62 -26C-54 -38 -16 -34 8 -37C38 -42 60 -32 63 -14C66 6 60 26 42 32C16 40 -26 36 -48 31C-66 24 -69 -8 -62 -26Z', fill('brown')) + path('M-50 -14Q-10 -26 48 -18M-54 8Q0 -6 54 4M-40 26Q4 14 44 22', line('char', 7)) + path('M-44 -28Q-20 -32 0 -30', line('gold', 4)),
  // a mushroom, seen from the side
  mushroom: () => path('M-22 8C-20 26 -26 40 -28 50C-10 58 10 58 28 50C26 40 20 26 22 8Z', fill('cream')) + path('M-22 8C-20 26 -26 40 -28 50C-22 54 -14 55 -8 56C-10 40 -8 22 -8 8Z', fill('gold', 0.35)) + path('M-68 10C-72 -30 -36 -54 0 -54C36 -54 72 -30 68 10C66 22 40 16 0 16C-40 16 -66 22 -68 10Z', fill('brown')) + path('M-62 8C-40 2 40 2 62 8C60 18 38 14 0 14C-38 14 -60 18 -62 8Z', fill('char')) + path('M-48 -18Q-38 -36 -18 -42', line('gold', 5)),
  // an onion's quarter, its layers fanned
  onion: () => [[64, 'plum'], [54, 'cream'], [47, 'pink'], [38, 'cream'], [31, 'pink'], [22, 'cream'], [14, 'plum']].map(([r, color]) => path(`M${-r} ${r1(r * 0.42)}C${r1(-r * 1.06)} ${r1(-r * 0.6)} ${r1(-r * 0.5)} ${r1(-r * 0.86)} 0 ${r1(-r * 0.86)}C${r1(r * 0.5)} ${r1(-r * 0.86)} ${r1(r * 1.06)} ${r1(-r * 0.6)} ${r} ${r1(r * 0.42)}C${r1(r * 0.6)} ${r1(r * 0.76)} ${r1(-r * 0.6)} ${r1(r * 0.76)} ${-r} ${r1(r * 0.42)}Z`, fill(color))).join(''),
  // half a peach, cut side to the fire, with the hollow where its stone was
  peach: () => circle(0, 0, 60, fill('dark')) + circle(0, 0, 54, fill('gold')) + path('M-46 -26L30 -46M-52 8L52 -20M-42 34L50 10M-14 51L34 38', line('char', 7)) + circle(0, 2, 26, fill('flesh')) + circle(0, 2, 20, fill('red')) + oval(2, 5, 13, 15, fill('dark'), 20) + path('M-6 -8Q4 2 2 18M6 -8Q12 4 8 16', line('red', 2.6)) + path('M-46 -10Q-42 -30 -26 -40', line('yellow', 5)),
}
/** The skewer: a twisted ring to hold it by, the steel, and its point. */
const skewer = (x, top, tip) => path(`M${x} ${top - 6}C${x - 34} ${top - 12} ${x - 34} ${top - 62} ${x} ${top - 62}C${x + 34} ${top - 62} ${x + 34} ${top - 12} ${x} ${top - 6}Z`, line('iron', 9)) + path(`M${x} ${top - 6}V${tip - 26}`, line('iron', 9)) + path(`M${x - 1.8} ${top - 6}V${tip - 30}`, line('steel', 3.6)) + path(`M${x - 4.5} ${tip - 28}H${x + 4.5}L${x} ${tip}Z`, fill('iron'))
/** Smoke and the odd spark, going up by the skewer's side. */
const sparks = (x, H) => { const rand = seeded(17); let out = ''; for (let i = 0; i < 26; i++) { const side = i % 2 ? 1 : -1; out += circle(x + side * (84 + rand() * 30), 60 + rand() * (H - 120), 1.6 + rand() * 2.4, fill(i % 3 ? 'red' : 'gold')) } return out }

const DISHES = [
  ['bread', 'Burnt bread', 'Green olive butter, a lot of it', '7'],
  ['tomato', 'Tomatoes, still warm', 'Off the coals, with basil and salt', '9'],
  ['onion', 'Sweet red onion', 'Four hours in the ashes, then sour cream', '8'],
  ['mushroom', 'Big mushrooms', 'Garlic, thyme, a fried egg on top', '14'],
  ['meat', 'Lamb shoulder', 'Cumin, lemon, flatbread to hold it', '19'],
  ['peach', 'A black-edged peach', 'Cold cream, brown sugar', '8'],
]
const PARTS = Object.freeze([
  part('name', 'the name of the place', { needed: true }),
  part('dishes', 'up to six dishes, each with a few words and a price', { needed: true, notes: DISHES.flatMap((_, i) => [`dish_${i + 1}`, `about_${i + 1}`, `price_${i + 1}`]), put: (list) => Object.fromEntries([list].flat().slice(0, DISHES.length).flatMap((dish, i) => [[`dish_${i + 1}`, dish.name ?? dish], [`about_${i + 1}`, dish.about], [`price_${i + 1}`, dish.price]])) }),
  part('hours', 'when it is open'), part('place', 'where it is'),
])
const SAYS = Object.freeze({ bread: 'A piece of toasted bread', tomato: 'Half a tomato', onion: 'Half a red onion', mushroom: 'A big mushroom', meat: 'A piece of lamb', peach: 'Half a peach' })

/** The same layout at Letter and A4: sizes are for a page 816 wide. */
function sheet(shape) {
  const { width: W, height: H } = shape
  const u = W / 816
  const n = (v) => r1(v * u)
  const tall = H / u
  const first = 292
  const step = (tall - first - 176) / 5
  const text = { font: TEXT, color: C.ink }
  const row = (i) => first + i * step
  return [
    page(shape, C.paper),
    drawing('skewer', { x: 0, y: 0, w: n(270), h: H, marks: group(sparks(142, tall) + skewer(142, 92, tall - 22) , `scale(${u})`), palette: C, says: 'A long steel skewer running down the page' }),
    ...DISHES.map(([what], i) => drawing(`piece_${i + 1}`, { x: n(62), y: n(row(i) - 62), w: n(160), h: n(132), marks: group(group(pieces[what](), `translate(142 ${r1(row(i) + 4)}) rotate(${[-4, 5, -3, 3, -5, 4][i]}) scale(0.98)`), `scale(${u})`), palette: C, says: SAYS[what], beside: `dish_${i + 1}` })),
    words('name', { x: n(282), y: n(40), w: n(496), h: n(150), size: n(84), font: HEAD, color: C.red, tall: 0.98, valign: 'bottom', role: 'title', one: true, text: 'Ember Row' }),
    ...DISHES.flatMap(([, dish, about, price], i) => [
      words(`dish_${i + 1}`, { x: n(282), y: n(row(i) - 50), w: n(372), h: n(54), size: n(31), font: HEAD, color: C.ink, tall: 1.05, valign: 'bottom', one: true, text: dish }),
      words(`price_${i + 1}`, { x: n(662), y: n(row(i) - 50), w: n(116), h: n(54), size: n(31), font: HEAD, color: C.red, tall: 1.05, valign: 'bottom', align: 'right', one: true, text: price }),
      words(`about_${i + 1}`, { x: n(282), y: n(row(i) + 4), w: n(400), h: n(48), size: n(19), ...text, text: about }),
    ]),
    words('hours', { x: n(282), y: H - n(98), w: n(290), h: n(58), size: n(17), ...text, weight: 700, valign: 'bottom', text: 'Tuesday to Sunday, from five' }),
    words('place', { x: n(578), y: H - n(98), w: n(200), h: n(58), size: n(17), ...text, valign: 'bottom', align: 'right', text: '77 Foundry Lane' }),
  ]
}

export default Object.freeze({
  slug: 'design-one-skewer', title: 'Menu on a skewer', kind: 'menu', parts: PARTS,
  summary: 'A menu for a grill: one long skewer runs down the page with a piece beside each dish.',
  description: describe('The name, every dish, its words, its price, the hours and the place are each a text note of their own, and so is each picture.', 'menu'),
  synonyms: ['menu', 'restaurant', 'food', 'cafe', 'grill', 'price list'],
  pages: [SHAPES.letter, SHAPES.a4].map((shape) => ({ shape, notes: sheet(shape) })),
})
