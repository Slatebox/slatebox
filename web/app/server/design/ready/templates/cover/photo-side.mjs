// "Photo side": a tall picture on one side, theirs or drawn (a city, leaves, sails), and a large quiet title on the other.
import { Fill, Frame, Line, Row, Stack, after } from '../../lib/flow.mjs'
import { face, w } from '../../lib/theme.mjs'
import { draw, mix, withColors } from '../../art/bold.mjs'
import { textOf } from '../../art/bits.mjs'
import { waiting } from '../../art/shelf.mjs'
import { garden } from '../../art/blooms.mjs'
import { PLACES, brushes } from '../../art/places.mjs'

const text = { line: face('DM Sans', 400, [17, 22, 28], 1.32, { balance: true, lines: 4 }), small: face('DM Sans', 500, [14, 17, 21], 1.32, { balance: true, lines: 3 }), label: face('DM Sans', 600, [14, 16.5, 19], 1.25) }
const PAIRS = { serif: { ...text, head: face('DM Serif Display', 400, [32, 66, 104], 0.98, { balance: true, lines: 5, spacing: -0.015 }) }, young: { ...text, head: face('Young Serif', 400, [29, 58, 90], 1.03, { balance: true, lines: 5, spacing: -0.02 }) } }
const more = (color) => ({ ...garden(color), dusk1: mix(color.accent, color.sun, 0.55), dusk2: mix(color.sun, color.paper, 0.52), dusk3: mix(color.accent, color.paper, 0.42), 'accent-deep': mix(color.accent, '#1a1014', 0.24), 'main-deep': mix(color.main, '#05070a', 0.34) })
function page(d, c0) {
  const c = withColors(c0, more), place = PLACES[d.scene] ?? PLACES.leaves, tall = c.page.height > c.page.width, p = brushes(c.color)
  const shot = Fill((x, y, W, H, k) => (d.photo ? (d.photo.stand ? d.photo.stand('picture', [x, y, W, H], k) : waiting(d, 'hill2')(x, y, W, H, k)) : d.asked ? waiting(d, 'hill2', d.asked)(x, y, W, H, k) : draw('picture', place.says, [x, y, W, H], place.draw(p, W, H), c)))
  const words = (at, foot) => [
    d.host && { at: [at[0], tall ? at[1] - 4 : 8.4, at[2], 3.4], kid: w('host', d.host, 'label', { lines: 1, color: 'accentWord', part: 'Company or group' }), most: 0.6 },
    { at, v: 'middle', kid: Stack([after(w('title', d.title, 'head', { part: 'Title' }), [20, 27, 38]), d.line && w('line', d.line, 'line', { color: 'soft', part: 'Line' })]) },
    { at: [at[0], foot - 1.8, 7, 0.7], kid: Line('mark', 'accent', 5) },
    { at: [at[0], foot + 1.6, at[2], 5.6], kid: Row([w('who', d.who, 'small', { quiet: 'quiet', part: 'Who' }), d.day && w('day', d.day, 'small', { align: 'right', color: 'soft', part: 'Date' })].filter(Boolean), { cols: d.day ? [1.7, 1] : [1], gap: 20 }), most: 0.6 },
  ].filter(Boolean)
  if (tall) return (textOf(d.title).length < 22 && !d.line ? [15] : [0, 11]).map((more) => ({ name: more ? 'picture above, few words' : 'picture above', tree: Frame([{ at: [0, 0, 100, 53 + more], kid: shot }, ...words([8, (d.host ? 61 : 57.5) + more, 84, (d.host ? 26 : 30) - more], 91.4)]) }))
  return [{ name: 'picture right', tree: Frame([{ at: [58, 0, 42, 100], kid: shot }, ...words([6, d.host ? 16 : 11, 46, d.host ? 64 : 69], 86)]) }]
}
export default {
  id: 'cover/photo-side', family: 'cover', name: 'Photo side',
  is: 'A tall picture on one side (their photo, or a drawn city, leaves or sails) and a large calm title on the other.', good: 'a proposal, a city or nature subject, a nonprofit, a personal subject, any photo', not: 'very technical data',
  kinds: ['presentation-cover', 'report-cover'], tags: ['calm', 'warm', 'photo'],
  takes: { title: 90, line: 110, photo: [0, 1] }, needs: ['title'], sizes: ['wide', 'letter', 'a4'], ways: ['ltr'], pxUnit: (page) => page.width / 1000,
  pairs: PAIRS, themes: { dusk: { main: '#1e2a4a', accent: '#d8553a', sun: '#f6b95a', paper: '#fcf5ea' }, garden: { main: '#1f4537', accent: '#d9603b', sun: '#f3bd55', paper: '#faf6e9' }, harbor: { main: '#17405a', accent: '#df5b3c', sun: '#f7c163', paper: '#fbf6ec' }, plum: { main: '#43204a', accent: '#d2495f', sun: '#f5b461', paper: '#fcf3ee' } },
  scenes: { leaves: { theme: 'garden', on: ['garden', 'nature', 'climate', 'health', 'farm', 'food'] }, city: { theme: 'dusk', on: ['city', 'housing', 'market', 'business', 'real estate', 'budget', 'sales', 'company'], shows: ['city'] }, sails: { theme: 'harbor', on: ['travel', 'journey', 'harbor', 'sea', 'start', 'launch', 'summer'], shows: ['sea'] } },
  one: page,
}
