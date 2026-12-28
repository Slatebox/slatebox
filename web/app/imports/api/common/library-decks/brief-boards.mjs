// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Daily briefs told on a board (told.mjs). The site sends four cards with a headline, a number and three lines of small print;
// here the number is drawn: bars as long as their totals, a stop for every stop, a tile for every cluster. Every number and
// every date is the brief's own. Each is for the one package it was read from (its digest); a corrected package plays as the site sent it.
import { board, retold } from './told.mjs'

const block = (b, w, h, fill, look = {}) => b.shape('rectangle', w, h, { fill, ...look })
const close = (b, thought, source) => b.close('from', thought, source, { id: 'source' })

// ---------- renewables: three totals, side by side and to scale ----------
const TOTALS = [['Plans', 8300, '8,300 GW', '#8fc7ff'], ['Forecast', 9700, '9,700 GW', '#6fe0a8'], ['Faster case', 10400, 'Over 10,400 GW', '#ffd24a']]
function renewables() {
  const paper = '#0b1f3a', muted = '#a9bdd8', b = board({ paper, ink: '#f3f7ff', muted, display: 'Manrope', body: 'Inter' }), wide = (gw) => Math.round((gw / 10400) * 1000)
  const bar = ([name, gw, says, color], beat, extra = []) => ({ ...b.over([b.t(name, 64, { weight: 700, face: 'Manrope' }), { ...block(b, wide(gw), 170, color), y: 90 }, { ...b.t(says, 84, { w: 780, color: paper, on: color }), x: 40, y: 118 }, ...extra], { w: 1000, h: 260 }), beat, gap: 50 })
  b.place('cover', { l: [b.small('Renewable power'), b.t('What fits in the gap?', 220)], r: [b.t('2030', 420, { color: '#ffd24a', w: 1100 })], gap: 160, steps: [{ id: 'cover', move: 'zoom', reason: 'context', kicker: 'Renewable power in 2030', say: 'What governments plan, and what the IEA forecasts.' }] })
  b.place('bars', { side: 'r', l: [b.t('Installed capacity in 2030', 130), b.small('Bars to scale')], r: TOTALS.map((one, k) => bar(one, k + 1)), steps: [
    { id: 'plans', move: 'pan', reason: 'detail', kicker: 'What governments plan', say: 'Add up national plans for 2030: near 8,300 gigawatts.' }, { id: 'forecast', move: 'pull', reason: 'compare', kicker: 'What the IEA forecasts', say: 'Deployment could reach almost 9,700 gigawatts.' }, { id: 'faster', move: 'pull', reason: 'compare', kicker: 'The faster case', say: 'In its faster case the IEA estimates capacity could exceed 10,400 gigawatts.' }] })
  b.place('gap', { l: [b.t('1,400 GW', 250, { color: '#6fe0a8', w: 1200, gap: 20 }), b.t('more than planned, about 17%', 84)], r: [b.over([block(b, wide(8300), 300, '#8fc7ff'), { ...block(b, wide(1400), 300, '#6fe0a8'), x: wide(8300) }], { w: 1000, h: 300 })], steps: [{ id: 'gap', move: 'push', reason: 'detail', roll: -2, kicker: 'The gap', say: '9,700 less 8,300 is about 1,400 gigawatts: roughly 17% more than the plans.' }] })
  b.place('one', { side: 'r', l: [b.t('Never add them up', 190)], r: [b.over(TOTALS.map(([, gw, , color], k) => ({ ...block(b, wide(gw) - 60, 200, color), x: k * 30, y: k * 130 })).reverse(), { w: 1000, h: 460 }), b.t('The same power plants, counted three ways', 74)], steps: [{ id: 'one-year', move: 'zoom', reason: 'connect', kicker: 'One year, three views', say: 'Put the three totals side by side and label their assumptions. Adding them counts the same capacity again.' }] })
  close(b, 'The forecast is already ahead of the plans', 'Source: International Energy Agency, December 18, 2026')
  return [b, ['cover', 'plans', 'forecast', 'faster', 'gap', 'one-year', 'source']]
}

// ---------- traffic: a hundred stops, a block for every ten ----------
function traffic() {
  const paper = '#1c1b2b', muted = '#b9b6cd', green = '#8fe8c4', grey = '#4b495c', b = board({ paper, ink: '#ffffff', muted, display: 'Space Grotesk', displayWeight: 700, body: 'Inter' })
  const ten = (left, color) => b.over(Array.from({ length: 10 }, (_, i) => ({ ...b.shape('roundedrectangle', 180, 250, { fill: i < left ? color : grey }), x: (i % 5) * 205, y: Math.floor(i / 5) * 280 })), { w: 1000, h: 530, gap: 50 })
  const light = (h) => b.over([b.shape('roundedrectangle', h * 0.42, h, { fill: '#0c0b16' }), ...['#ff745a', '#ffce62', green].map((fill, i) => ({ ...b.shape('ellipse', h * 0.26, h * 0.26, { fill }), x: h * 0.08, y: h * (0.06 + i * 0.31) }))], { w: h * 0.42, h })
  b.place('cover', { l: [b.small('Google Green Light'), b.t('Fewer stops. How much cleaner?', 180)], r: [{ ...light(1000), centered: true }], gap: 260, steps: [{ id: 'cover', move: 'zoom', reason: 'context', kicker: 'Change the clock', say: 'Google’s Green Light project models traffic and suggests changes to signal timing.' }] })
  b.place('cities', { side: 'r', l: [b.t('100+', 420, { color: '#ffce62', w: 1100, gap: 0 }), b.t('cities got new signal timing advice', 96)], r: [b.row([light(520), light(520), light(520)], { gap: 110 })], steps: [{ id: 'cities', move: 'pan', reason: 'detail', kicker: 'Change the clock', say: 'Suggestions for signal timing in more than 100 cities.' }] })
  b.place('stops', { l: [b.t('Of every 100 stops', 170), b.t('up to 30 fewer', 150, { color: green })], r: [ten(7, green), b.small('Each block is ten')], steps: [{ id: 'stops', move: 'push', reason: 'compare', kicker: 'Count the stops', say: 'At the largest reported reduction, 100 stops fall to 70.' }] })
  b.place('air', { side: 'r', l: [b.t('Of every 100 parts of emissions', 140), b.t('up to 10 fewer', 150, { color: '#ffce62' })], r: [ten(9, '#ffce62')], steps: [{ id: 'emissions', move: 'pan', reason: 'compare', roll: 3, kicker: 'Now measure emissions', say: 'Google reports up to a 10% reduction in emissions at optimized intersections.' }] })
  b.place('promise', { l: [b.t('What should a city promise?', 180)], r: ['Measure both', 'Start from your own junction', 'Report the typical, not the best'].map((words, k) => b.row([b.shape('ellipse', 120, 120, { fill: ['#ff745a', '#ffce62', green][k] }), b.t(words, 84, { w: 820, face: 'Space Grotesk', weight: 700 })], { gap: 60, after: 60 })), steps: [{ id: 'promise', move: 'zoom', reason: 'connect', kicker: 'What should a city promise?', say: 'Check the baseline at the proposed junction, measure stops and emissions separately, and report typical outcomes as well as maxima.' }] })
  close(b, 'Fewer stops don’t yet mean cleaner air', 'Source: Google Research, December 17, 2026. Both figures are Google’s own reported maxima.')
  return [b, ['cover', 'cities', 'stops', 'emissions', 'promise', 'source']]
}

// ---------- blue access: two promises, and why one does not prove the other ----------
function water() {
  const paper = '#06303f', muted = '#a5cbd6', gold = '#ffce62', aqua = '#7fe3dc', b = board({ paper, ink: '#f2fbfd', muted, display: 'Fraunces', displayWeight: 800, body: 'Inter' })
  const five = (fill) => b.row([1, 2, 3, 4, 5].map((n) => b.shape('ellipse', 170, 170, { fill, words: String(n), style: { foregroundColor: paper, fontFamily: 'Fraunces', fontWeight: 800, fontSize: 84, textXAlign: 'middle', textYAlign: 'middle' } })), { gap: 37 })
  const tank = (part, fill, words, color = paper) => b.over([b.shape('roundedrectangle', 460, 760, { fill: paper, style: { borderColor: fill, borderWidth: 12 } }), ...(part ? [{ ...b.shape('rectangle', 436, 736 * part, { fill }), x: 12, y: 12 + 736 * (1 - part) }] : []), { ...b.t(words, 110, { w: 400, color, on: part ? fill : paper, ax: 'middle' }), x: 30, y: part ? 500 : 300 }], { w: 460, h: 760 })
  b.place('cover', { l: [b.small('Blue Access', { color: aqua }), b.t('One plan, two promises', 220)], r: [b.t('5 years', 260, { color: gold })], gap: 160, steps: [{ id: 'cover', move: 'zoom', reason: 'context', kicker: 'One coalition, two promises', say: 'The Blue Access initiative aims to finance water and sanitation services within five years.' }] })
  b.place('goals', { l: [b.t('$10 billion', 210, { color: gold, w: 1150, gap: 10 }), b.t('to raise', 90)], r: [b.t('100 million', 200, { color: aqua, w: 1150, gap: 10 }), b.t('people to reach', 90)], steps: [{ id: 'goals', move: 'pan', reason: 'compare', kicker: 'The two promises', say: 'Ten billion dollars mobilized, and one hundred million people reached.' }] })
  b.place('pace', { l: [b.t('An even pace, each year', 170), b.small('A benchmark, not a plan')], r: [five(gold), b.t('$2 billion', 110, { color: gold, gap: 80 }), five(aqua), b.t('20 million people', 110, { color: aqua })], steps: [{ id: 'pace', move: 'pull', reason: 'follow', kicker: 'Split the pipeline', say: 'An even pace would be $2 billion and 20 million people each year. These are planning benchmarks.' }] })
  b.place('half', { side: 'r', l: [b.small('Your turn', { color: gold }), b.t('Half the money is in. Do half the people have water?', 130)], r: [b.row([tank(0.5, gold, '$5 bn'), tank(0, aqua, '?', aqua)], { gap: 80 })], steps: [{ id: 'trap', move: 'push', reason: 'compare', ms: 8800, kicker: 'The halfway trap', say: 'Imagine half the financing has been secured. Can we conclude 50 million people already have access? Pause for a vote.' }] })
  b.place('answer', { l: [b.t('We can’t know', 250, { color: aqua })], r: [b.t('The money can come first. The taps can lag.', 120)], steps: [{ id: 'answer', move: 'zoom', reason: 'arrive', roll: -3, kicker: 'The answer', say: 'No. One may lag the other, so each needs a dated measure of its own.' }] })
  b.place('track', { side: 'r', l: [b.t('Ask for two dated numbers', 180)], r: [b.card([b.t('Money: signed records', 88, { w: 870, color: paper, on: gold, gap: 0 })], { fill: gold }), b.card([b.t('Water: household counts', 88, { w: 870, color: paper, on: aqua, gap: 0 })], { fill: aqua })], steps: [{ id: 'track', move: 'pan', reason: 'connect', kicker: 'Track both outcomes', say: 'Verify financing against signed records, and service access against household counts.' }] })
  close(b, 'Count the taps, not only the money', 'Source: World Bank, December 9, 2026')
  return [b, ['cover', 'goals', 'pace', 'trap', 'answer', 'track', 'source']]
}

// ---------- the EU: six clusters, and the day each one opened ----------
const ROUNDS = [['June 15', [1], 'The fundamentals first'], ['July 14', [6], 'Then external relations'], ['October 13', [2, 3], 'Internal market and competitiveness'], ['December 18', [4, 5], 'Green agenda and resources']]
function europe() {
  const paper = '#10286b', muted = '#b4c2ee', gold = '#ffd24a', b = board({ paper, ink: '#ffffff', muted, display: 'Lora', displayWeight: 700, body: 'Inter' })
  const tiles = (open, fresh, size = 300) => b.over([1, 2, 3, 4, 5, 6].map((n, i) => { const lit = open.includes(n), now = fresh.includes(n); return { ...b.shape('roundedrectangle', size, size, { fill: now ? gold : lit ? '#ffffff' : paper, words: String(n), style: { borderColor: lit ? (now ? gold : '#ffffff') : '#5a71c4', borderWidth: 10, foregroundColor: lit ? paper : '#8b9ce0', fontFamily: 'Lora', fontWeight: 700, fontSize: size * 0.5, textXAlign: 'middle', textYAlign: 'middle' } }), x: (i % 3) * 350, y: Math.floor(i / 3) * 350 } }), { w: 1000, h: 650 })
  b.place('cover', { l: [b.small('Ukraine and Moldova'), b.t('Six doors to the EU', 230)], r: [tiles([], [])], steps: [{ id: 'cover', move: 'zoom', reason: 'context', kicker: 'What opened?', say: 'Talks with the EU are split in six clusters. The numbers name topics, not their order.' }] })
  let open = []
  ROUNDS.forEach(([date, fresh, says], k) => { open = [...open, ...fresh]; b.place(`round-${k + 1}`, { side: k % 2 ? 'l' : 'r', l: [b.t(date, 200, { color: gold }), b.t(says, 100)], r: [tiles(open, fresh)], steps: [{ id: `round-${k + 1}`, move: ['push', 'pan', 'zoom', 'pull'][k], reason: 'follow', roll: k === 2 ? 2 : 0, kicker: `${date}: ${open.length} of 6 open`, say: ['Both countries opened talks on fundamentals.', 'External relations followed.', 'The internal market, and competitiveness. Four clusters were now open.', 'The green agenda, and resources, including agriculture: the final two.'][k] }] }) })
  b.place('means', { l: [b.t('Open is not joined', 230)], r: [b.t('33', 430, { color: gold, gap: 0 }), b.t('chapters now on the table, for each country', 90)], steps: [{ id: 'meaning', move: 'zoom', reason: 'connect', kicker: 'What did the milestone mean?', say: 'All 33 negotiating chapters were now in scope for each country. Opening negotiations and joining the EU are different milestones.' }] })
  close(b, 'Every door is open. Nobody is inside yet.', 'Source: Council of the EU, December 18, 2026')
  return [b, ['cover', ...ROUNDS.map((_, k) => `round-${k + 1}`), 'meaning', 'source']]
}

const entry = (slug, digest, title, color, telling) => { const one = { slug: `brief-${slug}`, digest: `sha256:${digest}`, title, summary: title, background: { color }, ops: () => [] }; return Object.freeze({ ...one, build: retold(one, telling) }) }
export const BRIEF_BOARDS = Object.freeze([
  entry('renewables-2030-gap', '34cde5ba6ddf3a6e8861a5be4ae04094457c8408dbfb6e96aade06688764d783', 'What fits in the 1,400 GW gap?', '#0b1f3a', renewables),
  entry('traffic-signals-green-light', '5e0b431a8b75132aca1d9522c0f04f0d3a1be04a5ebe44ed7c851f6adbd1db9d', 'Fewer stops, but how much cleaner?', '#1c1b2b', traffic),
  entry('blue-access-water-targets', '917bdef1b1561568549f101c77c8161494f216724535dfe58918946e37fec964', 'Two promises in one water plan', '#06303f', water),
  entry('eu-accession-ukraine-moldova', '74990e2f50382c343060d703d7667f0647e193b643d064f8ddd54e46fc291d69', 'What opened for Ukraine and Moldova?', '#10286b', europe),
])
