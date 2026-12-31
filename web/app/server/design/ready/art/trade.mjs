// What the business cards share: who leads on a card, the ways to reach them as lines of one size, and the picture of a trade in the
// two forms a card can carry, one large drawing or a pattern of small ones. A card is 336 units wide, so type is given here as it comes
// out on paper (10.7 units are 8 points, the smallest a card should have). Our own drawings.
import { Row, Stack } from '../lib/flow.mjs'
import { face, w } from '../lib/theme.mjs'
import { after } from './blocks.mjs'
import { brushes, circle, draw, known, rect, thingMarks, tile } from './bold.mjs'

const U = Math.sqrt((336 * 192) / (816 * 1056)), real = (list) => list.map((n) => n / U)
export const type = (family, weight, sizes, tall, more = {}) => face(family, weight, real(sizes), tall, more)
export const room = (...list) => real(list.length === 1 ? [list[0], list[0], list[0]] : list)

const PART = { who: 'Name', role: 'What you do', host: 'Business', line: 'Line', phone: 'Phone', email: 'Email', web: 'Website', address: 'Address', also: 'One more way to reach you' }
const theirs = (v) => Boolean(v) && !v.sample
/** Which names stand on the card, the largest first: the business, or the person, or what they do while nobody has said a name. */
export const leads = (d) => (theirs(d.host) ? ['host', 'who', 'role'] : theirs(d.who) ? ['who', 'role'] : theirs(d.role) ? ['role', 'who'] : ['who', 'role']).filter((key) => d[key])
export const say = (d, key, role, o = {}) => w(o.id ?? key, d[key], role, { part: PART[key], quiet: 'quiet', ...o })
/** The names under each other: the first in `big`, the others small. */
export const names = (d, { align = 'left', big = 'head', small = 'role', color = 'main', under = 'ink', gaps = [6, 9, 14] } = {}) => { const [first, ...rest] = leads(d); return Stack([after(say(d, first, big, { align, color, quiet: under }), rest.length ? room(...gaps) : 0), ...rest.map((key, i) => after(say(d, key, i || key === 'role' ? small : 'name', { align, color: under, ...(under === 'onBand' && { quiet: 'onBandQuiet' }) }), i < rest.length - 1 ? room(5, 6.5, 9) : 0))]) }
const REACH = ['phone', 'email', 'web', 'address', 'also']
export const reaches = (d) => REACH.filter((key) => d[key])
/** The longest word among them, in letters: what decides how narrow they may stand. */
export const longest = (d) => Math.max(0, ...reaches(d).flatMap((key) => (d[key].text ?? d[key]).split(/\s+/).map((word) => word.length)))
/** The names and every way to reach them as one block, for a card with much on it: all of it at one size. */
export const all = (d, o = {}) => Stack([after(names(d, o), room(10, 14, 22)), reach(d, o.align ? { align: o.align } : {})].filter(Boolean))
/** Every way to reach them, a line each, in one column or two. */
export const reach = (d, { cols = 1, align = 'left', color = 'ink', gap = [4, 5.5, 8] } = {}) => {
  const all = reaches(d).map((key) => say(d, key, 'reach', { align, color })), list = (some) => Stack(some.map((kid, i) => after(kid, i < some.length - 1 ? room(...gap) : 0)))
  if (!all.length) return null
  if (cols > 1 && longest(d) > 21) cols = 1 // (an email that is wider than half a card)
  return cols === 1 || all.length < 2 ? list(all) : Row([list(all.slice(0, Math.ceil(all.length / 2))), list(all.slice(Math.ceil(all.length / 2)))], { gap: 14 / U })
}
/** Their services or their line, for the back. */
export const offers = (d, { align = 'left', color = 'onBand' } = {}) => (d.offers?.length ? Stack(d.offers.map((one, i) => after(w(`offer${i + 1}`, one.text, 'offer', { align, color, part: `Service ${i + 1}` }), i < d.offers.length - 1 ? room(4, 6, 9) : 0))) : null)

// ---- the picture --------------------------------------------------------------------------------------------------------
const GEOMETRY = [['quarter', ['main', 'sun', 'paper']], ['leaf', ['accent', 'paper', 'sun']], ['rings', ['sun', 'main', 'accent']], ['half', ['main', 'accent', 'sun']], ['quarter', ['accent', 'sun', 'paper']], ['dot', ['main', 'paper', 'accent']], ['leaf', ['sun', 'main', 'paper']], ['halves', ['main', 'sun', 'accent']]]
/** Tiles of quarter circles and leaves: for a trade that has no thing to show. */
export const mosaic = (p, x, y, W, H, size, turn = 0) => { const cols = Math.max(1, Math.round(W / size)), rows = Math.max(1, Math.round(H / size)), tw = W / cols, th = H / rows; let out = ''; for (let j = 0; j < rows; j += 1) for (let i = 0; i < cols; i += 1) { const k = i * 3 + j * 5 + turn, [kind, paints] = GEOMETRY[k % GEOMETRY.length]; out += tile(p, kind, x + i * tw, y + j * th, tw, th, paints, (i + 2 * j + turn) % 4) } return out }
/** The thing of the trade, whole, on a disc of light, on a ground of the first color. */
export const large = (d, { ground = 'main', disc = 'sun', at = [0.5, 0.5], size = 0.8, thing = 0.66, from = 0, clear = null } = {}) => (x, y, W, H, c) => {
  // (clear: words stand up to this share of the width. The disc has the same room to the card's edge on three sides, or stands in the middle of what is left)
  const p = brushes(c.color), own = (Math.min(W, H) * size) / 2, left = clear === null ? 0 : W * (1 - clear), snug = left - H / 2 >= own * 0.8, r = clear === null ? own : snug ? Math.min(own, left - H / 2) : Math.min(own, left * 0.4), [cx, cy] = [clear === null ? W * at[0] : snug ? W - H / 2 : W - left / 2, H * at[1]], q = clear === null ? Math.min(W, H) * thing : r * 2 * (thing / size)
  const inside = known(d.thing) ? circle(cx, cy, r, p.fill(disc)) + thingMarks(d.thing, [cx - q / 2, cy - q / 2, q, q], c, { on: disc, pad: 0 }) : `<g>${mosaic(p, W * from, 0, W * (1 - from), H, from ? (W * (1 - from)) / 2 : Math.min(W, H) / 2)}</g>`
  return draw('picture', known(d.thing) ? `A ${d.thing}` : 'Quarter circles and leaves', [x, y, W, H], rect(-1, -1, W + 2, H + 2, p.fill(ground)) + inside, c)
}
/** Small ones in rows, every other row moved by half, a small sun of dots for every third. step: from one to the next. */
export const pattern = (d, { ground = 'main', step = 42 } = {}) => (x, y, W, H, c) => {
  const p = brushes(c.color)
  if (!known(d.thing)) return draw('pattern', 'Quarter circles and leaves', [x, y, W, H], mosaic(p, 0, 0, W, H, step, 1), c, 'Pattern')
  const rows = (gap) => {
    const cols = Math.ceil(W / gap) + 1, many = Math.ceil(H / (gap * 0.82)) + 1; let marks = rect(-1, -1, W + 2, H + 2, p.fill(ground))
    for (let j = 0; j < many; j += 1) for (let i = 0; i < cols; i += 1) {
      const cx = (i + (j % 2 ? 0 : 0.5)) * gap, cy = (j + 0.42) * gap * 0.82
      marks += (i + 2 * j) % 3 === 2 ? circle(cx, cy, gap * 0.085, p.fill('sun')) + [0, 60, 120, 180, 240, 300].map((a) => circle(cx + Math.cos((a * Math.PI) / 180) * gap * 0.2, cy + Math.sin((a * Math.PI) / 180) * gap * 0.2, gap * 0.036, p.fill('sun'))).join('') : thingMarks(d.thing, [cx - gap * 0.36, cy - gap * 0.36, gap * 0.72, gap * 0.72], c, { on: ground, pad: 0, turn: ((i * 5 + j * 3) % 5) * 7 - 14, turned: (i + j) % 2 === 1 })
    }
    return marks
  }
  // (a drawing of many parts stands less often: a note holds 1,500 marks and no more)
  let gap = step, marks = rows(gap)
  while (marks.match(/<[a-z]/g).length > 1400) { gap *= 1.08; marks = rows(gap) }
  return draw('pattern', `Many small drawings: ${d.thing}`, [x, y, W, H], marks, c, 'Pattern')
}
/** Words made of the first letters of the name that leads, or null while it is a sample. */
export const letters = (d) => { const [key] = leads(d), text = theirs(d[key]) && key !== 'role' ? d[key] : null; if (!text) return null; const all = text.replace(/^(?:the|dr|prof|mrs?|ms|rev|la|el|los|las|die|der|das|le|les)\.? /i, '').split(/[\s-]+/).filter((word) => /^\p{L}/u.test(word)); if (!all.length) return null; const pick = key === 'who' && all.length > 2 ? [all[0], all.at(-1)] : all.filter((word) => /^\p{Lu}/u.test(word)).slice(0, 2); return (pick.length ? pick : [all[0]]).map((word) => [...word][0].toUpperCase()).join('') }
