// "Night": one neon sign on a dark wall, a few large words under it. Square, upright and story each laid out on its own.
// Content: families.mjs, `post`.
import { Fill, Frame, Row, Stack } from '../../lib/flow.mjs'
import { face, w } from '../../lib/theme.mjs'
import { neonColors, neonSign, signFor } from '../../art/neon.mjs'
import { after } from '../../art/blocks.mjs'

const sans = (weight, size, more) => face('Outfit', weight, size, 1.26, { balance: true, ...more })
const plain = { line: sans(400, [17, 22, 30], { lines: 3 }), label: sans(600, [14.4, 15.6, 19], { caps: true, spacing: 0.14, lines: 2 }), fact: sans(600, [21, 30, 46], { lines: 4 }) }
const PAIRS = {
  unbounded: { head: face('Unbounded', 700, [32, 56, 96], 1.08, { balance: true, lines: 4, spacing: -0.03 }), ...plain },
  bricolage: { head: face('Bricolage Grotesque', 700, [38, 70, 122], 0.98, { balance: true, lines: 4, spacing: -0.035 }), ...plain },
}
function page(d, c) {
  const N = neonColors(c.color), r = c.page.height / c.page.width, tall = r > 1.6, square = r < 1.1, soft = '#cfc8c4', sign = signFor(d.thing) ?? d.scene, facts = (d.facts ?? []).filter((f) => f?.value).slice(0, 3)
  const fact = (f, i) => Stack([f.label ? after(w(`fact${i + 1}_label`, f.label, 'label', { align: 'center', color: N.two, part: `${f.label} (label)` }), [8, 10, 14]) : null, w(`fact${i + 1}`, f.value, 'fact', { align: 'center', color: N.ink, quiet: soft, part: f.label ?? `Fact ${i + 1}` })])
  const words = Stack([
    after(w('title', d.title, 'head', { align: 'center', color: N.ink, part: 'Title' }), [22, 30, 46]), after(w('line', d.line, 'line', { align: 'center', color: soft, part: 'Line' }), [22, 32, 50]),
    after(facts.length > 2 && facts.some((f) => String(f.value?.text ?? f.value).length > 18) ? Stack(facts.map((f, i) => after(fact(f, i), [12, 16, 24]))) : facts.length ? Row(facts.map(fact), { gap: 18, cols: facts.map((f) => Math.min(20, Math.max(8, String(f.value?.text ?? f.value).length))) }) : null, [20, 29, 46]), after(w('act', d.act, 'fact', { align: 'center', color: N.two, part: 'What to do' }), [18, 25, 40]), w('host', d.host, 'label', { align: 'center', color: soft, quiet: soft, part: 'Who it is from' }),
  ])
  const looks = tall ? [[0.33, 0.62, 53], [0.3, 0.52, 47]] : square ? [[0.27, 0.42, 51], [0.23, 0.34, 43]] : [[0.285, 0.5, 55], [0.25, 0.42, 47]]
  return looks.map(([y, size, start], i) => ({ name: `sign ${i ? 'small' : 'large'}`, tree: Frame([{ at: [0, 0, 100, 100], kid: Fill(neonSign(sign, { y, size })) }, { at: [8, start, 84, (tall ? 85 : 94) - start], v: 'middle', kid: words }]) }))
}
export default {
  id: 'post/night', family: 'post', name: 'Neon night',
  is: 'One glowing neon sign on a dark brick wall over a few large words.', good: 'a concert, a party, a late opening, a holiday, a quiz or game night', not: 'a sad message, a clinic, a morning class, long text',
  kinds: ['social-post', 'social-story', 'event-post', 'holiday-post', 'sale-post', 'quote-post'], tags: ['dark', 'evening', 'loud', 'music', 'bar'],
  takes: { title: 56, line: 90, facts: [0, 3], photo: false }, needs: ['title'], sizes: ['post', 'square', 'story'], ways: ['ltr'], pairs: PAIRS, pxUnit: (p) => p.width / 620,
  themes: { magenta: { main: '#7fd4e8', accent: '#ff4f8b', sun: '#ffd166', paper: '#171226' }, amber: { main: '#f6a5c0', accent: '#ff7a3c', sun: '#ffe08a', paper: '#1c1210' }, green: { main: '#ffb3c7', accent: '#35d49a', sun: '#ffe38f', paper: '#0c1c1b' }, blue: { main: '#ff9ac1', accent: '#4aa8ff', sun: '#fff0a8', paper: '#0e1428' } },
  // (a sign on a wall says what is inside: one their words name)
  scenes: { moon: { theme: 'blue', shows: ['the moon'], on: ['night', 'sleep', 'ramadan', 'eid'] }, glass: { theme: 'magenta', shows: ['a bar'], on: ['bar', 'cocktail', 'drinks', 'happy hour'] }, note: { theme: 'amber', shows: ['music'], on: ['music', 'concert', 'jazz', 'dance', 'album', 'single', 'band', 'gig', 'dj'] }, mic: { theme: 'magenta', shows: ['a stage'], on: ['karaoke', 'open mic', 'comedy', 'poetry'] }, bolt: { theme: 'amber', shows: ['a game'], on: ['quiz', 'game', 'sale'] }, star: { theme: 'green', shows: ['a star'], on: ['new year', 'show'] }, heart: { theme: 'magenta', shows: ['a heart'], on: ['valentine', 'love', 'thank'] }, snowflake: { theme: 'blue', shows: ['snow'], on: ['winter', 'snow'] }, sun: { theme: 'amber', shows: ['a sun'], on: ['summer'] } },
  one: page,
}
