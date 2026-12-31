// A shop's front at dusk, drawn to the measure of its page: the sign, the awning with its scallops, the lit window, the sill with
// what is for sale, a panel below and the pavement. The window is the calm place for the words.
import { thingMarks } from './bits.mjs'
import { brushes, oval, path, r1, rect } from '../../../../imports/api/common/design/lines.mjs'

/** o: sign, awning, glass, sill, panel, walk: heights where each part begins; stripes; goods: names of drawn things. All in page units. → [marks, tokens] */
export function shopFront(c, W, H, o) {
  const p = brushes(c.color), m = W * 0.045, wx = W * 0.105, ww = W - 2 * wx, tokens = {}, u = W / 816, line = 3 * u
  // the wall: boards with a thin groove, two pillars
  let out = rect(0, 0, W, H, p.fill('main')) + Array.from({ length: Math.ceil(o.walk / (30 * u)) }, (_, i) => rect(0, i * 30 * u, W, 1.6 * u, p.fill('deep', 0.35))).join('')
  out += [0, W - wx * 0.62].map((x) => rect(x, o.awning, wx * 0.62, o.walk - o.awning, p.fill('deep')) + rect(x + (x ? 5 * u : 0), o.awning, wx * 0.62 - 5 * u, o.walk - o.awning, p.fill('band'))).join('')
  // the sign
  if (o.named) out += rect(m, o.sign, W - 2 * m, o.awning - o.sign - 12 * u, p.fill('deep'), 5 * u) + rect(m + 6 * u, o.sign + 6 * u, W - 2 * m - 12 * u, o.awning - o.sign - 24 * u, p.line('sun', 1.8 * u), 2 * u)
  // the window: frame, glass, the light inside, two panes' bars at the top
  const gt = o.glass, gb = o.sill
  out += rect(wx - 14 * u, gt - 10 * u, ww + 28 * u, gb - gt + 34 * u, p.fill('deep')) + rect(wx - 7 * u, gt - 10 * u, ww + 14 * u, gb - gt + 26 * u, p.fill('frame')) + rect(wx, gt, ww, gb - gt, p.fill('glass'))
  out += path(`M${r1(wx + ww * 0.7)} ${r1(gt)}H${r1(wx + ww * 0.86)}L${r1(wx + ww * 0.52)} ${r1(gb)}H${r1(wx + ww * 0.36)}Z`, p.fill('paper', 0.4)) + path(`M${r1(wx + ww * 0.89)} ${r1(gt)}H${r1(wx + ww * 0.93)}L${r1(wx + ww * 0.59)} ${r1(gb)}H${r1(wx + ww * 0.55)}Z`, p.fill('paper', 0.4))
  // the goods on a cloth on the sill, a shade under each
  const shelf = gb - 26 * u, slots = o.goods.length, step = ww / slots
  out += rect(wx, shelf, ww, gb - shelf, p.fill('accent')) + rect(wx, shelf, ww, 5 * u, p.fill('deep', 0.25))
  o.goods.forEach((name, i) => {
    const big = i % 2 ? 0.82 : 1, h = o.high * big, w = step * 0.86, x = wx + step * (i + 0.5) - w / 2, [marks, own] = thingMarks(name, [x, shelf - h + 2 * u, w, h], c, { on: 'page', turned: i % 2 === 1 })
    out += oval(x + w / 2, shelf + 2 * u, Math.min(w, h) * 0.46, 5 * u, p.fill('deep', 0.3)) + marks; Object.assign(tokens, own)
  })
  // the sill and the panel below
  out += rect(wx - 22 * u, gb + 14 * u, ww + 44 * u, 14 * u, p.fill('frame')) + rect(wx - 22 * u, gb + 24 * u, ww + 44 * u, 5 * u, p.fill('deep', 0.3))
  if (o.panel) out += rect(wx - 6 * u, gb + 44 * u, ww + 12 * u, o.walk - gb - 62 * u, p.fill('deep', 0.42), 4 * u) + rect(wx - 6 * u, gb + 44 * u, ww + 12 * u, o.walk - gb - 62 * u, p.line('band', 2 * u), 4 * u)
  // the awning: stripes that widen toward the street, scallops, the shade it throws
  const at = o.awning, ab = o.scallop, n = 11, top = (W - 2 * m) / n, x0 = m * 0.2, foot = (W - 2 * x0) / n, drop = foot * 0.46
  out += rect(wx - 14 * u, ab, ww + 28 * u, drop + 16 * u, p.fill('deep', 0.22))
  for (let i = 0; i < n; i++) { const tone = i % 2 ? 'paper' : 'accent', a = m + i * top, b = x0 + i * foot; out += path(`M${r1(a)} ${r1(at)}H${r1(a + top + 0.4)}L${r1(b + foot + 0.4)} ${r1(ab)}V${r1(ab + drop * 0.35)}A${r1(foot / 2)} ${r1(drop * 0.75)} 0 0 1 ${r1(b)} ${r1(ab + drop * 0.35)}V${r1(ab)}Z`, p.fill(tone)) }
  out += path(`M${r1(x0)} ${r1(ab)}H${r1(W - x0)}V${r1(ab + drop * 0.35)}${Array.from({ length: n }, (_, i) => `A${r1(foot / 2)} ${r1(drop * 0.75)} 0 0 1 ${r1(W - x0 - (i + 1) * foot)} ${r1(ab + drop * 0.35)}`).join('')}Z`, p.fill('deep', 0.16)) + rect(m - 4 * u, at - 5 * u, W - 2 * m + 8 * u, 9 * u, p.fill('deep'), 3 * u)
  // two lamps over the sign
  if (o.named) for (const x of [W * 0.2, W * 0.8]) out += path(`M${r1(x)} ${r1(o.sign - 16 * u)}V${r1(o.sign - 6 * u)}`, p.line('ink', line)) + path(`M${r1(x - 17 * u)} ${r1(o.sign + 5 * u)}Q${r1(x)} ${r1(o.sign - 19 * u)} ${r1(x + 17 * u)} ${r1(o.sign + 5 * u)}Z`, p.fill('sun'))
  // the pavement
  out += rect(0, o.walk, W, H - o.walk, p.fill('paper')) + rect(0, o.walk, W, 7 * u, p.fill('shade'))
  return [out, tokens]
}
