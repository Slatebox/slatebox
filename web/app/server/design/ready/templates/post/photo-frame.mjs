// "Photo frame": their photo to three edges, the words on a calm strip under it, one round seal on the seam with the one fact
// that matters. Only offered with a photo of theirs.
import { Fill, Frame, Row, Stack, after } from '../../lib/flow.mjs'
import { face, said, w } from '../../lib/theme.mjs'
import { textOf } from '../../art/bits.mjs'
import { waiting } from '../../art/shelf.mjs'
import { brushes, circle, draw, polar, r1, path, wordsOn } from '../../art/bold.mjs'

const text = { fact: face('DM Sans', 700, [14.4, 19, 27], 1.2, { balance: true, lines: 2 }), label: face('DM Sans', 600, [12.4, 13.2, 15], 1.2), small: face('DM Sans', 500, [13, 15.5, 19], 1.28, { balance: true }), line: face('DM Sans', 400, [14, 17, 21.5], 1.3, { balance: true, lines: 3 }) }
const PAIRS = {
  serif: { ...text, head: face('DM Serif Display', 400, [24, 46, 76], 0.98, { balance: true, lines: 3, spacing: -0.012 }), seal: face('DM Serif Display', 400, [13.5, 19, 28], 1.04, { balance: true, lines: 4 }) },
  sans: { ...text, head: face('DM Sans', 800, [22, 42, 68], 0.98, { balance: true, lines: 3, spacing: -0.04 }), seal: face('DM Sans', 800, [13, 17, 25], 1.06, { balance: true, lines: 4, spacing: -0.02 }) },
}
const wordy = (d) => (d.facts ?? []).some((f) => textOf(f.value).length > 18)
const page = (d, c) => (((d.facts?.length ?? 0) > (d.act ? 1 : 2) || wordy(d) ? (wordy(d) && d.facts.length > 1 ? [true] : [false, true]) : [false]).flatMap((much) => strip(d, c, much)))
/** much: the facts under each other, the photo shorter for it. */
function strip(d, c, much) {
  const W = c.page.width, H = c.page.height, tall = H / W > 1.6, square = H / W < 1.1, facts = d.facts ?? [], seam = (tall ? 63 : square ? 56 : 62) - (much ? (square ? 13 : 11) : 0), r = W * (square ? 0.125 : 0.142)
  // (what is too long for a seal stands with the others on the strip)
  const fits = (v) => v && textOf(v).length <= 30 && !/\S{12}/.test(textOf(v)), sealText = [d.act, facts[0]?.value].find((v) => v != null && fits(v)), sealed = sealText != null && sealText !== d.act, rest = [...(sealed ? facts.slice(1) : facts), ...(d.act && sealText !== d.act ? [{ value: d.act, label: 'What to do' }] : [])], cx = W * 0.845 - r * 0.2, cy = (seam / 100) * H, wave = (R) => `M${Array.from({ length: 48 }, (_, i) => polar(r, r, i * 7.5, R * (i % 2 ? 0.945 : 1)).map(r1).join(' ')).join('L')}Z`
  const shot = Fill((x, y, w0, h0, k) => (d.photo?.stand ? d.photo.stand('picture', [x, y, w0, h0], k) : waiting(d, 'hill2')(x, y, w0, h0, k)))
  const foot = tall ? 87 : 95.5, p = brushes(c.color), many = rest.length > 2, low = much ? (square ? 23 : 20) : rest.length || d.host ? (many && d.host ? 13 : 8.5) : 1
  const facts1 = rest.slice(0, 3).map((f, i) => w(`fact${i + 1}`, f.value, 'fact', { color: 'onBand', part: f.label ?? `Fact ${i + 1}` })), whose = (align) => d.host && w('host', d.host, 'label', { align, color: 'sunWord', quiet: 'onBandQuiet', part: 'Who it is from' })
  return [{ name: much ? 'strip, much to say' : 'strip', tree: Frame([
    { at: [0, 0, 100, seam], kid: shot },
    { at: [0, seam, 100, 100 - seam], kid: Fill((x, y, w0, h0) => ({ id: 'strip', part: 'Field', x, y, w: w0, h: h0, style: { backgroundColor: c.color.main } })) },
    sealText && { at: [((cx - r) / W) * 100, ((cy - r) / H) * 100, ((2 * r) / W) * 100, ((2 * r) / H) * 100], kid: Fill((x, y, w0, h0) => draw('seal', 'A round seal', [x, y, w0, h0], path(wave(r), p.fill('sun')) + circle(r, r, r * 0.84, p.line(wordsOn(c, 'sun'), r * 0.016)), c, 'Seal')) },
    sealText && { at: [((cx - r * 0.66) / W) * 100, ((cy - r * 0.5) / H) * 100, ((1.32 * r) / W) * 100, ((1 * r) / H) * 100], v: 'middle', kid: w('act', sealText, 'seal', { align: 'center', color: wordsOn(c, 'sun'), part: 'Seal' }) },
    { at: [6.6, seam + (square ? 5 : 4.6), sealText ? 62 : 86, (foot - seam) - (square ? 5 : 4.6) - low], v: 'middle', kid: Stack([after(w('title', d.title, 'head', { color: 'onBand', part: 'Title' }), [13, 17, 24]), d.line && w('line', d.line, 'line', { color: 'onBandQuiet', part: 'Line' })]) },
    // (three facts take the row for themselves, and whose it is stands under them)
    (rest.length || d.host) && { at: [6.6, much ? foot - low + 2.4 : foot - (many && d.host ? 10.5 : 6), 86.8, much ? low - 2.4 : many && d.host ? 9.9 : 5.4], v: 'bottom', kid: much ? Stack([...facts1.map((f) => after(f, [7, 10, 15])), whose('left')].filter(Boolean)) : many ? Stack([after(Row(facts1, { gap: 16 }), [7, 9, 12]), whose('left')].filter(Boolean)) : Row([...facts1, whose(rest.length ? 'right' : 'left')].filter(Boolean), { gap: 16 }), most: 0.8 },
  ].filter(Boolean)) }]
}
export default {
  id: 'post/photo-frame', family: 'post', name: 'Photo frame',
  is: 'Their own photo large, the words on a dark strip under it, a round seal with the one fact that matters.', good: 'a dish, a product, a house, a team, a place they have a picture of', not: 'anything without a photo of theirs',
  kinds: ['social-post', 'social-story', 'event-post', 'sale-post', 'holiday-post'], tags: ['real', 'photo', 'warm'],
  takes: { title: 56, line: 90, facts: [0, 3], photo: [1, 1] }, needs: ['title', 'photo'], sizes: ['post', 'square', 'story'], ways: ['ltr'],
  pairs: PAIRS, themes: { ink: { main: '#1f2430', accent: '#c4492d', sun: '#f3c14b', paper: '#fbf6ec' }, pine: { main: '#1d3d33', accent: '#c4492d', sun: '#f2bd4a', paper: '#fbf7ea' }, clay: { main: '#5c2418', accent: '#2d6a5d', sun: '#ffcf70', paper: '#fff5e8' } },
  one: page,
}
