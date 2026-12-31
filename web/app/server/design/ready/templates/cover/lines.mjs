// "Lines": fine lines from edge to edge, drawn anew for every title, quiet on the left where the words stand. Content: families.mjs, `cover`.
import { Fill, Frame, Row, Stack } from '../../lib/flow.mjs'
import { face, w } from '../../lib/theme.mjs'
import { linesOf, seedOf } from '../../art/contours.mjs'
import { after } from '../../art/blocks.mjs'

const small = (family, more = {}) => ({ line: face(family, 400, [17, 20, 26], 1.4, { lines: 4, balance: true, ...more }), small: face(family, 500, [13, 14.4, 17], 1.36, { lines: 2, ...more }) })
const PAIRS = {
  instrument: { head: face('Instrument Serif', 400, [48, 78, 124], 0.98, { lines: 5, balance: true, spacing: -0.02 }), ...small('Instrument Sans') },
  plex: { head: face('IBM Plex Sans', 600, [38, 60, 96], 1.02, { lines: 5, balance: true, spacing: -0.04 }), ...small('IBM Plex Mono') },
}
function page(d, c) {
  const seed = seedOf(d.title?.text ?? d.title), foot = [d.who && w('who', d.who, 'small', { color: 'onBand', quiet: 'onBandQuiet', part: 'Who it is from' }), d.day && w('day', d.day, 'small', { color: 'onBandQuiet', part: 'Date' })].filter(Boolean)
  return [[0.58, 48], [0.66, 56]].map(([calm, wide]) => ({ name: `calm ${calm}`, tree: Frame([
    { at: [0, 0, 100, 100], kid: Fill(linesOf(d.scene, seed, { calm })) },
    { at: [5.5, 8, wide, 6], v: 'top', kid: d.host ? w('host', d.host, 'small', { color: 'onBand', part: 'Company' }) : null },
    { at: [5.5, 17, wide, 64], v: 'middle', kid: Stack([after(w('title', d.title, 'head', { color: 'onBand', part: 'Title' }), [22, 30, 42]), w('line', d.line, 'line', { color: 'onBandQuiet', part: 'Line' })]) },
    { at: [5.5, 85, wide - 6, 7.5], v: 'bottom', kid: foot.length > 1 ? Row(foot, { cols: [1.5, 1], gap: 26 }) : foot[0] ?? null },
  ].filter((b) => b.kid)) }))
}
export default {
  id: 'cover/lines', family: 'cover', name: 'Lines',
  is: 'Fine lines from edge to edge on a deep color, drawn anew for every title, with a calm field for the words.', good: 'a strategy, research, a quarterly review, a technical subject, a thesis', not: 'a children’s party, a recipe, a warm personal story',
  kinds: ['presentation-cover', 'report-cover'], tags: ['calm', 'precise', 'technical', 'business', 'dark'],
  takes: { title: 90, line: 110, photo: false }, needs: ['title'], sizes: ['wide'], ways: ['ltr'], pairs: PAIRS, pxUnit: (p) => p.width / 960,
  themes: { deep: { main: '#10303f', accent: '#ef7a4b', sun: '#f0c46a', paper: '#f7f3ea' }, forest: { main: '#17382f', accent: '#e8875a', sun: '#d9d27a', paper: '#f6f4e9' }, plum: { main: '#33203f', accent: '#f07a72', sun: '#f3c07c', paper: '#f8f2ee' }, ink: { main: '#1b2140', accent: '#58b8c4', sun: '#f4c866', paper: '#f5f4ef' } },
  scenes: { contour: { theme: 'deep', on: ['strategy', 'land', 'climate', 'plan', 'map'], shows: 'contour lines of a land' }, ribbon: { theme: 'plum', on: ['sound', 'health', 'people', 'brand', 'design'], shows: 'a ribbon of threads' }, orbits: { theme: 'ink', on: ['science', 'space', 'system', 'network', 'software'], shows: 'paths round a sun' }, rise: { theme: 'forest', on: ['growth', 'finance', 'quarter', 'sales', 'forecast'], shows: 'lines that climb' } },
  one: page,
}
