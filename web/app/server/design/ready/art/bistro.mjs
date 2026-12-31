// A set table seen from the front: drawn food and glasses standing close together on one line, each at its own height.
import { circle, known, thingMarks, thingShape, rect } from './bold.mjs'
// how tall each stands beside a bottle
const HIGH = { bottle: 1, glass: 0.72, champagne: 0.62, candle: 0.7, candles: 0.8, bread: 0.42, croissant: 0.27, pear: 0.42, apple: 0.38, orange: 0.32, juice: 0.72, strawberry: 0.34, cup: 0.4, mug: 0.42, teapot: 0.52, cake: 0.6, cupcake: 0.46, bowl: 0.3, basket: 0.6, taco: 0.4, tamal: 0.28, corn: 0.62, pizza: 0.5, icecream: 0.72, fish: 0.34, plant: 0.72, flowers: 0.76, flower: 0.8, pumpkin: 0.42, whisk: 0.7, record: 0.6, pan: 0.3, plate: 0.5, popcorn: 0.7 }
export const TABLES = {
  bistro: { says: 'A table with wine, bread and fruit', names: ['pear', 'bottle', 'glass', 'bread', 'candle', 'fish', 'orange'] },
  cafe: { says: 'A table with coffee and cake', names: ['croissant', 'teapot', 'cup', 'cupcake', 'plant', 'mug', 'bread'] },
  taqueria: { says: 'Tacos, corn and a cold bottle', names: ['orange', 'corn', 'taco', 'bottle', 'bowl', 'glass', 'plant'] },
  juice: { says: 'Cold juice and fresh fruit', names: ['orange', 'juice', 'strawberry', 'pear', 'juice', 'apple', 'plant'] },
  bar: { says: 'Bottles, glasses and an orange', names: ['orange', 'champagne', 'bottle', 'glass', 'candle', 'bottle', 'pear'] },
  sweets: { says: 'Cakes, ice cream and a cup', names: ['cupcake', 'icecream', 'cake', 'cup', 'croissant', 'flowers', 'orange'] },
}
/** The things on a table line: bottom at h, spread over w, none cut. */
export function table(names, w, h, c, { on = 'main', close = 0.94 } = {}) {
  const some = names.filter(known).map((name) => { const s = thingShape(name), high = (HIGH[name] ?? 0.55) * h; return { name, high, wide: (high * s.w) / s.h } }), all = some.reduce((a, b) => a + b.wide, 0), k = Math.min(1, w / (all * 1.02)), gap = Math.min(h * 0.16, some.length > 1 ? (w - all * k) / (some.length - 1) : 0) * close
  let x = (w - all * k - gap * (some.length - 1)) / 2
  return some.map((one, i) => { const [W, H] = [one.wide * k, one.high * k], mark = thingMarks(one.name, [x, h - H, W, H], c, { on, pad: 0, turned: i % 3 === 2 }); x += W + gap; return mark }).join('')
}
