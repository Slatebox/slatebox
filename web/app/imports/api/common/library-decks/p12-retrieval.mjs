// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// P12. Make it stick: retrieval practice in 10 minutes (catalog wave 4, 2026-12-08, the corpus audit's education
// presentation). A chalkboard in deep green with chalk-white words and yellow and coral chalk. The camera opens on the
// whole board, pushes into a question for the room (read it four times, or read it once and recall it three times?),
// walks the 2006 experiment as two rows of tiles, flies to the two charts (rereading wins after 5 minutes, recalling
// wins after a week, 61% against 40%), stops on the confidence trap, asks the room to recall, climbs the 2013 ratings of
// ten study techniques, lays out four classroom moves and a 10-minute lesson plan, and ends on a Slatebox tip (run it
// as a live room: each "Your turn" step becomes a poll people answer from their phones) and the citation.
//
// Sources (read 2026-12-08): Roediger and Karpicke (2006), Psychological Science 17(3), 249-255 (both experiments'
// methods and results, and the general discussion, read in full); Dunlosky, Rawson, Marsh, Nathan and Willingham (2013),
// Psychological Science in the Public Interest 14(1), 4-58 (the utility ratings of the ten techniques); and Agarwal and
// Bain (2019), Powerful Teaching (the classroom framing; the four moves are ours, in our own words). All three are
// copyrighted works: we report their findings as facts, in our own words, with one short quoted title, and link them.
// No figure, table or text from them is reproduced; the charts are drawn from the published numbers.
import { icon, line, note } from './kit.mjs'
import { weeks } from './p12-scene.mjs'
import { inDepth } from './scene.mjs'
import { board } from './told.mjs'

const BOARD = '#163a32'
const PANEL = '#1d4a40'
const DEEP = '#112e27'
const CHALK = '#f4f1e6'
const YELLOW = '#ffd166'
const CORAL = '#ff8c69'
const MUTED = '#b6c9bd'
const DISPLAY = 'Fraunces'
const BODY = 'Inter'
const MONO = 'IBM Plex Mono'
const RIGHTS = 'All rights reserved by the publisher (facts only, no text adapted; one short quoted title)'

export const P12_SOURCES = Object.freeze([
  { title: 'Test-enhanced learning: Taking memory tests improves long-term retention', author: 'Henry L. Roediger III and Jeffrey D. Karpicke', date: '2006', url: 'https://doi.org/10.1111/j.1467-9280.2006.01693.x', license: RIGHTS, licenseUrl: 'https://doi.org/10.1111/j.1467-9280.2006.01693.x' },
  { title: 'Improving students’ learning with effective learning techniques', author: 'John Dunlosky, Katherine A. Rawson, Elizabeth J. Marsh, Mitchell J. Nathan and Daniel T. Willingham', date: '2013', url: 'https://doi.org/10.1177/1529100612453266', license: 'All rights reserved by the publisher (facts only, no text adapted)', licenseUrl: 'https://doi.org/10.1177/1529100612453266' },
  { title: 'Powerful Teaching: Unleash the Science of Learning', author: 'Pooja K. Agarwal and Patrice M. Bain', date: '2019', url: 'https://www.retrievalpractice.org', license: 'All rights reserved by the publisher (facts only, no text adapted)', licenseUrl: 'https://www.retrievalpractice.org' },
])

export const P12_ATTRIBUTION = 'Draws on Roediger and Karpicke (2006), “Test-enhanced learning”, Psychological Science 17(3), 249-255; Dunlosky, Rawson, Marsh, Nathan and Willingham (2013), Psychological Science in the Public Interest 14(1), 4-58; and Agarwal and Bain (2019), Powerful Teaching. Findings reported in our own words; the charts are drawn from the published numbers. The classroom moves and lesson plan are Slatebox practice.'

/** The 2006 experiment 2 (180 students in three groups, one short passage, a final recall test 5 minutes or 1 week later). The deck shows
 * the two ends, SSSS and STTT; the middle group (SSST) recalled 78% and 56%. */
export const RESULTS = Object.freeze({
  soon: { label: '5 minutes later', reread: 83, recall: 71 },
  week: { label: 'One week later', reread: 40, recall: 61 },
  readings: { reread: 14.2, recall: 3.4 },
})

/** The 2013 review's ratings of ten techniques (utility for students), in its order within each rating. */
export const RATINGS = Object.freeze([
  { level: 'High', color: YELLOW, items: ['Practice testing', 'Distributed practice'] },
  { level: 'Moderate', color: MUTED, items: ['Elaborative interrogation', 'Self-explanation', 'Interleaved practice'] },
  { level: 'Low', color: CORAL, items: ['Summarization', 'Highlighting and underlining', 'Keyword mnemonic', 'Imagery for text', 'Rereading'] },
])

/** Four classroom moves (Slatebox practice, in the spirit of Agarwal and Bain). */
export const MOVES = Object.freeze([
  { key: 'dump', name: 'Brain dump', icon: 'brush', says: 'Two minutes: write everything you remember about last lesson. No notes, no grade.' },
  { key: 'quiz', name: 'No-stakes quiz', icon: 'cards', says: 'Three questions to open class. Answers right after, scores kept by students, never in the gradebook.' },
  { key: 'space', name: 'Look back further', icon: 'clock', says: 'Ask about last week and last month, not just yesterday. Forgetting a little first makes recall work harder.' },
  { key: 'mix', name: 'Mix it up', icon: 'puzzle', says: 'Mix problem types in one set, so students choose the method, not just apply the one from today.' },
])

/** A 10-minute lesson opener (Slatebox practice). */
export const PLAN = Object.freeze([
  { at: '0-2', name: 'Recall', says: 'Brain dump on a blank page.' },
  { at: '2-4', name: 'Check', says: 'Compare with a partner, then with the notes.' },
  { at: '4-8', name: 'Teach', says: 'The new idea, linked to what they just recalled.' },
  { at: '8-10', name: 'Exit', says: 'One question on today, one on last month.' },
])

const label = (id, text, box, style = {}) => note(id, text, box, { backgroundColor: BOARD, opacity: 0, foregroundColor: CHALK, fontFamily: BODY, fontSize: 48, textXAlign: 'left', textYAlign: 'top', ...style })
const onPanel = (id, text, box, style = {}) => label(id, text, box, { backgroundColor: PANEL, ...style })
const onDeep = (id, text, box, style = {}) => label(id, text, box, { backgroundColor: DEEP, ...style })
const kicker = (id, text, box, fill = BOARD, color = YELLOW) => label(id, text, box, { backgroundColor: fill, fontFamily: MONO, fontSize: 40, foregroundColor: color, textTransform: 'uppercase', letterSpacing: 0.14 })
const card = (id, box, style = {}) => note(id, '', box, { backgroundColor: PANEL, borderColor: CHALK, borderWidth: 4, ...style }, 'roundedrectangle')

const EXP = { x: 0, y: 0 }
const CHART = { x: 4200, y: 0 }
const TRAP = { x: 4200, y: 2300 }
const TRY = { x: 0, y: 2500 }
const LADDER = { x: 8600, y: 0 }
const MOVEAT = { x: 8600, y: 2600 }
const PLANAT = { x: 0, y: 4500 }
const TIP = { x: 4200, y: 4500 }
const CITE = { x: 6900, y: 4500, width: 1400 }

const CHART_H = 1100
const barIds = (when, who) => [`bar-${when}-${who}`, `bar-${when}-${who}-n`, `bar-${when}-${who}-k`]
export const moveIds = (m) => [`mv-${m.key}`, `mv-${m.key}-icon`, `mv-${m.key}-name`, `mv-${m.key}-says`]
const planIds = (k) => [`pl-${k + 1}`, `pl-${k + 1}-at`, `pl-${k + 1}-name`, `pl-${k + 1}-says`]
const rateIds = (k) => [`rt-${k + 1}`, `rt-${k + 1}-level`, `rt-${k + 1}-items`]

function ops() {
  const out = []
  // The title and the question for the room.
  out.push(
    kicker('t-kicker', 'Retrieval practice, for teachers', { x: 0, y: -1700, width: 3000, height: 56 }),
    label('t-title', 'Make it stick.', { x: 0, y: -1630, width: 3600, height: 280 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 220, letterSpacing: -0.02 }),
    label('t-sub', 'Why pulling an idea out of memory beats putting it in again, and four ways to use it on Monday.', { x: 0, y: -1330, width: 3600, height: 140 }, { fontSize: 56, foregroundColor: MUTED }),
    note('hook', '', { x: 0, y: -1080, width: 3600, height: 800 }, { backgroundColor: DEEP, borderColor: YELLOW, borderWidth: 8 }, 'roundedrectangle'),
    icon('hook-icon', 'bulb', { x: 80, y: -1000 }, { size: 170, color: YELLOW }),
    onDeep('hook-k', 'Your turn: vote before we look', { x: 320, y: -1000, width: 3100, height: 60 }, { fontFamily: MONO, fontSize: 42, foregroundColor: YELLOW, textTransform: 'uppercase', letterSpacing: 0.12 }),
    onDeep('hook-q', 'Four sessions with one passage. Read it in all four, or read it once and spend the other three writing down all you remember?', { x: 320, y: -910, width: 3180, height: 380 }, { fontFamily: DISPLAY, fontWeight: 700, fontSize: 78 }),
    onDeep('hook-a', 'Hold your answer. A 2006 experiment tested both, a week apart.', { x: 320, y: -470, width: 3180, height: 120 }, { fontSize: 50, foregroundColor: MUTED }),
  )
  // The experiment: two rows of four periods.
  out.push(
    kicker('exp-kicker', 'The experiment, 2006', { x: EXP.x, y: EXP.y, width: 2400, height: 56 }),
    label('exp-head', 'Same passage, four sessions, two ways to spend them.', { x: EXP.x, y: EXP.y + 80, width: 3600, height: 260 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 104 }),
  )
  const ROWS = [
    { who: 'reread', name: 'Reread', says: 'Read it in all four 5-minute periods.', tiles: ['Read', 'Read', 'Read', 'Read'] },
    { who: 'recall', name: 'Recall', says: 'Read it once, then three 10-minute tests: write down all you remember. No feedback.', tiles: ['Read', 'Recall', 'Recall', 'Recall'] },
  ]
  ROWS.forEach((r, k) => {
    const y = EXP.y + 420 + k * 900
    out.push(
      note(`row-${r.who}-bg`, '', { x: EXP.x, y, width: 3600, height: 820 }, { backgroundColor: PANEL, borderColor: k ? YELLOW : PANEL, borderWidth: k ? 4 : 0 }, 'roundedrectangle'),
      label(`row-${r.who}-name`, r.name, { x: EXP.x + 60, y: y + 50, width: 1200, height: 130 }, { backgroundColor: PANEL, fontFamily: DISPLAY, fontWeight: 800, fontSize: 96, foregroundColor: k ? YELLOW : CHALK }),
      label(`row-${r.who}-says`, r.says, { x: EXP.x + 1300, y: y + 60, width: 2240, height: 160 }, { backgroundColor: PANEL, fontSize: 48, foregroundColor: MUTED }),
    )
    r.tiles.forEach((t, j) => {
      const x = EXP.x + 60 + j * 880
      const recall = t === 'Recall'
      out.push(
        note(`tile-${r.who}-${j + 1}`, '', { x, y: y + 280, width: 800, height: 470 }, { backgroundColor: recall ? YELLOW : DEEP, borderColor: recall ? YELLOW : CHALK, borderWidth: 4 }, 'roundedrectangle'),
        label(`tile-${r.who}-${j + 1}-n`, `Period ${j + 1}`, { x: x + 50, y: y + 320, width: 700, height: 60 }, { backgroundColor: recall ? YELLOW : DEEP, fontFamily: MONO, fontSize: 40, foregroundColor: recall ? DEEP : MUTED }),
        label(`tile-${r.who}-${j + 1}-t`, t, { x: x + 50, y: y + 480, width: 700, height: 160 }, { backgroundColor: recall ? YELLOW : DEEP, fontFamily: DISPLAY, fontWeight: 800, fontSize: 120, foregroundColor: recall ? DEEP : CHALK }),
      )
    })
  })
  out.push(label('exp-note', '180 college students, short science passages (the sun, sea otters). A third group read three times and recalled once, and landed in between. A final recall test 5 minutes or 1 week later.', { x: EXP.x, y: EXP.y + 2190, width: 3600, height: 210 }, { fontSize: 46, foregroundColor: MUTED }))
  // The two charts.
  out.push(
    kicker('ch-kicker', 'What they remembered', { x: CHART.x, y: CHART.y, width: 2400, height: 56 }),
    label('ch-head', 'The winner flips.', { x: CHART.x, y: CHART.y + 80, width: 3800, height: 190 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 140 }),
  )
  ;['soon', 'week'].forEach((when, k) => {
    const x0 = CHART.x + k * 2000
    const base = CHART.y + 400 + CHART_H
    const r = RESULTS[when]
    out.push(
      note(`ch-${when}`, '', { x: x0, y: CHART.y + 330, width: 1800, height: CHART_H + 420 }, { backgroundColor: PANEL, borderWidth: 0 }, 'roundedrectangle'),
      label(`ch-${when}-k`, r.label, { x: x0 + 60, y: CHART.y + 360, width: 1680, height: 70 }, { backgroundColor: PANEL, fontFamily: MONO, fontSize: 46, foregroundColor: k ? YELLOW : MUTED, textTransform: 'uppercase', letterSpacing: 0.08 }),
    )
    ;[['reread', r.reread, CHALK], ['recall', r.recall, YELLOW]].forEach(([who, pct, color], j) => {
      const h = Math.round((pct / 100) * (CHART_H - 80))
      const bx = x0 + 160 + j * 800
      out.push(
        note(`bar-${when}-${who}`, '', { x: bx, y: base - h, width: 600, height: h }, { backgroundColor: color, borderWidth: 0 }, 'rectangle'),
        label(`bar-${when}-${who}-n`, `${pct}%`, { x: bx, y: base - h - 190, width: 600, height: 170 }, { backgroundColor: PANEL, fontFamily: DISPLAY, fontWeight: 800, fontSize: 130, foregroundColor: color, textXAlign: 'middle' }),
        label(`bar-${when}-${who}-k`, who === 'reread' ? 'Reread' : 'Recall', { x: bx, y: base + 30, width: 600, height: 70 }, { backgroundColor: PANEL, fontSize: 50, fontWeight: 700, textXAlign: 'middle' }),
      )
    })
  })
  out.push(label('ch-note', 'Share of the passage’s ideas recalled, experiment 2. Rereading wins the next 5 minutes. Recalling wins the week.', { x: CHART.x, y: CHART.y + 1930, width: 3800, height: 140 }, { fontSize: 46, foregroundColor: MUTED }))
  // The confidence trap.
  out.push(
    card('trap', { x: TRAP.x, y: TRAP.y, width: 3800, height: 1800 }, { borderColor: CORAL, borderWidth: 8 }),
    kicker('trap-kicker', 'The confidence trap', { x: TRAP.x + 90, y: TRAP.y + 80, width: 3000, height: 56 }, PANEL, CORAL),
    onPanel('trap-head', 'The rereaders felt surer. They remembered less.', { x: TRAP.x + 90, y: TRAP.y + 170, width: 3600, height: 260 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 104 }),
    onPanel('trap-reread-n', '14.2', { x: TRAP.x + 90, y: TRAP.y + 520, width: 1700, height: 300 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 240, foregroundColor: CHALK }),
    onPanel('trap-reread', 'times the rereaders read the passage, on average. They predicted they would remember it better.', { x: TRAP.x + 90, y: TRAP.y + 800, width: 1700, height: 400 }, { fontSize: 52 }),
    onPanel('trap-recall-n', '3.4', { x: TRAP.x + 2000, y: TRAP.y + 520, width: 1700, height: 300 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 240, foregroundColor: YELLOW }),
    onPanel('trap-recall', 'times the recall group read it. A week later they remembered half as much again: 61% against 40%.', { x: TRAP.x + 2000, y: TRAP.y + 800, width: 1700, height: 400 }, { fontSize: 52 }),
    onPanel('trap-says', 'Easy rereading feels like learning. Effortful recall is learning. Tell students this out loud.', { x: TRAP.x + 90, y: TRAP.y + 1340, width: 3600, height: 300 }, { fontSize: 60, fontWeight: 700, foregroundColor: CORAL }),
  )
  // The quote and a recall check for the room.
  out.push(
    note('try', '', { x: TRY.x, y: TRY.y, width: 3600, height: 1700 }, { backgroundColor: YELLOW, borderWidth: 0 }, 'roundedrectangle'),
    icon('try-icon', 'cards', { x: TRY.x + 90, y: TRY.y + 90 }, { size: 200, color: DEEP }),
    label('try-k', 'Your turn: no looking back', { x: TRY.x + 340, y: TRY.y + 110, width: 3100, height: 60 }, { backgroundColor: YELLOW, fontFamily: MONO, fontSize: 44, foregroundColor: DEEP, textTransform: 'uppercase', letterSpacing: 0.12 }),
    label('try-q', 'Which group remembered more after a week? And which group felt more sure it would?', { x: TRY.x + 90, y: TRY.y + 360, width: 3400, height: 400 }, { backgroundColor: YELLOW, fontFamily: DISPLAY, fontWeight: 800, fontSize: 96, foregroundColor: DEEP }),
    label('rk-quote', '“Taking memory tests improves long-term retention.”', { x: TRY.x + 90, y: TRY.y + 900, width: 3400, height: 300 }, { backgroundColor: YELLOW, fontFamily: DISPLAY, fontStyle: 'italic', fontWeight: 700, fontSize: 92, foregroundColor: '#7a3b12' }),
    label('rk-cite', 'Roediger and Karpicke (2006), the paper’s title', { x: TRY.x + 90, y: TRY.y + 1260, width: 3400, height: 70 }, { backgroundColor: YELLOW, fontFamily: MONO, fontSize: 44, foregroundColor: DEEP }),
    label('try-a', 'Answer: the recall group, by 21 points. The rereaders felt surer.', { x: TRY.x + 90, y: TRY.y + 1400, width: 3400, height: 140 }, { backgroundColor: YELLOW, fontSize: 52, fontWeight: 700, foregroundColor: DEEP }),
  )
  // The 2013 ratings of ten techniques.
  out.push(
    kicker('lad-kicker', 'Ten study techniques, rated (2013)', { x: LADDER.x, y: LADDER.y, width: 3000, height: 56 }),
    label('lad-head', 'Two rated high. Rereading rated low.', { x: LADDER.x, y: LADDER.y + 80, width: 3700, height: 170 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 116 }),
  )
  RATINGS.forEach((r, k) => {
    const y = LADDER.y + 340 + k * 700
    out.push(
      note(`rt-${k + 1}`, '', { x: LADDER.x + k * 160, y, width: 3700 - k * 160, height: 620 }, { backgroundColor: k === 0 ? YELLOW : PANEL, borderColor: r.color, borderWidth: k === 0 ? 0 : 5 }, 'roundedrectangle'),
      label(`rt-${k + 1}-level`, `${r.level} utility`, { x: LADDER.x + k * 160 + 70, y: y + 60, width: 1300, height: 90 }, { backgroundColor: k === 0 ? YELLOW : PANEL, fontFamily: MONO, fontSize: 54, foregroundColor: k === 0 ? DEEP : r.color, textTransform: 'uppercase', letterSpacing: 0.08 }),
      label(`rt-${k + 1}-items`, r.items.join(' · '), { x: LADDER.x + k * 160 + 70, y: y + 190, width: 3500 - k * 160, height: 380 }, { backgroundColor: k === 0 ? YELLOW : PANEL, fontFamily: k === 0 ? DISPLAY : BODY, fontWeight: 700, fontSize: k === 0 ? 104 : 60, foregroundColor: k === 0 ? DEEP : CHALK }),
    )
  })
  out.push(label('lad-note', 'Dunlosky and colleagues (2013) reviewed the evidence for ten techniques students use. Practice testing and spacing it out over time were the two rated high.', { x: LADDER.x, y: LADDER.y + 2420, width: 3700, height: 200 }, { fontSize: 44, foregroundColor: MUTED }))
  // Four classroom moves.
  out.push(
    kicker('mv-kicker', 'Four moves for Monday', { x: MOVEAT.x, y: MOVEAT.y + 200, width: 3000, height: 56 }),
  )
  MOVES.forEach((m, k) => {
    const x = MOVEAT.x + (k % 2) * 1900
    const y = MOVEAT.y + 320 + Math.floor(k / 2) * 1000
    out.push(
      card(`mv-${m.key}`, { x, y, width: 1800, height: 920 }, { borderColor: k === 0 ? YELLOW : CHALK, borderWidth: k === 0 ? 8 : 4 }),
      icon(`mv-${m.key}-icon`, m.icon, { x: x + 70, y: y + 70 }, { size: 140, color: YELLOW }),
      onPanel(`mv-${m.key}-name`, m.name, { x: x + 260, y: y + 80, width: 1480, height: 120 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 92 }),
      onPanel(`mv-${m.key}-says`, m.says, { x: x + 70, y: y + 280, width: 1660, height: 580 }, { fontSize: 56 }),
    )
  })
  // A 10-minute opener.
  out.push(
    kicker('pl-kicker', 'A 10-minute opener', { x: PLANAT.x, y: PLANAT.y, width: 3000, height: 56 }),
    label('pl-head', 'Recall first, then teach.', { x: PLANAT.x, y: PLANAT.y + 80, width: 3600, height: 170 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 130 }),
  )
  PLAN.forEach((p, k) => {
    const x = PLANAT.x + k * 920
    out.push(
      note(`pl-${k + 1}`, '', { x, y: PLANAT.y + 360, width: 860, height: 1100 }, { backgroundColor: k === 0 ? YELLOW : PANEL, borderWidth: 0 }, k === 3 ? 'roundedrectangle' : 'rectangle'),
      label(`pl-${k + 1}-at`, `${p.at} min`, { x: x + 50, y: PLANAT.y + 410, width: 760, height: 80 }, { backgroundColor: k === 0 ? YELLOW : PANEL, fontFamily: MONO, fontSize: 52, foregroundColor: k === 0 ? DEEP : YELLOW }),
      label(`pl-${k + 1}-name`, p.name, { x: x + 50, y: PLANAT.y + 540, width: 760, height: 130 }, { backgroundColor: k === 0 ? YELLOW : PANEL, fontFamily: DISPLAY, fontWeight: 800, fontSize: 104, foregroundColor: k === 0 ? DEEP : CHALK }),
      label(`pl-${k + 1}-says`, p.says, { x: x + 50, y: PLANAT.y + 720, width: 760, height: 560 }, { backgroundColor: k === 0 ? YELLOW : PANEL, fontSize: 54, foregroundColor: k === 0 ? DEEP : CHALK }),
    )
  })
  out.push(label('pl-note', 'Slatebox practice, not a study’s protocol. Keep it low stakes: recall is for learning, not for the gradebook.', { x: PLANAT.x, y: PLANAT.y + 1540, width: 3600, height: 140 }, { fontSize: 46, foregroundColor: MUTED }))
  // The Slatebox tip and the citation.
  out.push(
    card('tip', { x: TIP.x, y: TIP.y, width: 2500, height: 1500 }, { borderColor: YELLOW, borderWidth: 6 }),
    icon('tip-icon', 'smartphone', { x: TIP.x + 90, y: TIP.y + 90 }, { size: 180, color: YELLOW }),
    kicker('tip-kicker', 'Run it as a live room', { x: TIP.x + 290, y: TIP.y + 110, width: 2100, height: 56 }, PANEL),
    onPanel('tip-text', 'Open a copy and present it with Join by phone. Make each Your turn step a poll: the class answers from their phones, and you reveal the results on the slate.', { x: TIP.x + 90, y: TIP.y + 360, width: 2320, height: 1000 }, { fontSize: 64 }),
    note('cite-card', '', { x: CITE.x, y: CITE.y, width: CITE.width, height: 1900 }, { backgroundColor: CHALK, borderWidth: 0 }, 'roundedrectangle'),
    label('cite-kicker', 'Sources', { x: CITE.x + 60, y: CITE.y + 50, width: 1200, height: 50 }, { backgroundColor: CHALK, fontFamily: MONO, fontSize: 36, foregroundColor: '#1d6b55', textTransform: 'uppercase', letterSpacing: 0.12 }),
    label('cite-text', P12_ATTRIBUTION, { x: CITE.x + 60, y: CITE.y + 120, width: 1280, height: 1060 }, { backgroundColor: CHALK, foregroundColor: DEEP, fontSize: 40 }),
    label('cite-standard', 'Not affiliated with or endorsed by the authors or publishers. No figure, table or text from the sources; the board, charts and icons are drawn by Slatebox. Some icons from Noun Project (public domain).', { x: CITE.x + 60, y: CITE.y + 1220, width: 1280, height: 400 }, { backgroundColor: CHALK, foregroundColor: '#3b4b44', fontSize: 36 }),
    label('cite-url', 'retrievalpractice.org', { x: CITE.x + 60, y: CITE.y + 1700, width: 1280, height: 80 }, { backgroundColor: CHALK, fontFamily: MONO, fontSize: 44, foregroundColor: '#1d6b55' }),
  )
  // Chalk lines: each row reads left to right; the opener runs in order.
  for (const who of ['reread', 'recall']) for (let j = 1; j < 4; j += 1) out.push(line(`tile-${who}-${j}`, `tile-${who}-${j + 1}`, { lineColor: who === 'recall' ? YELLOW : MUTED, lineWidth: 6 }))
  for (let k = 1; k < PLAN.length; k += 1) out.push(line(`pl-${k}`, `pl-${k + 1}`, { lineColor: YELLOW, lineWidth: 6 }))
  return out
}

const tileIds = (who) => [1, 2, 3, 4].flatMap((j) => [`tile-${who}-${j}`, `tile-${who}-${j}-n`, `tile-${who}-${j}-t`])
const rowIds = (who) => [`row-${who}-bg`, `row-${who}-name`, `row-${who}-says`, ...tileIds(who)]
const EXP_IDS = ['exp-kicker', 'exp-head', 'exp-note', ...rowIds('reread'), ...rowIds('recall')]
const chartIds = (when) => [`ch-${when}`, `ch-${when}-k`, ...barIds(when, 'reread'), ...barIds(when, 'recall')]
const CHART_IDS = ['ch-kicker', 'ch-head', 'ch-note', ...chartIds('soon'), ...chartIds('week')]
const TRAP_IDS = ['trap', 'trap-kicker', 'trap-head', 'trap-reread-n', 'trap-reread', 'trap-recall-n', 'trap-recall', 'trap-says']
const TRY_IDS = ['try', 'try-icon', 'try-k', 'try-q', 'rk-quote', 'rk-cite', 'try-a']
const LAD_IDS = ['lad-kicker', 'lad-head', 'lad-note', ...RATINGS.flatMap((_, k) => rateIds(k))]
const MOVE_IDS = ['mv-kicker', ...MOVES.flatMap(moveIds)]
const PLAN_IDS = ['pl-kicker', 'pl-head', 'pl-note', ...PLAN.flatMap((_, k) => planIds(k))]
const HOOK_IDS = ['t-kicker', 't-title', 't-sub', 'hook', 'hook-icon', 'hook-k', 'hook-q', 'hook-a']


/** What is told before the columns stand up and after them (told.mjs). */
function telling() {
  const b = board({ paper: BOARD, ink: CHALK, muted: MUTED, display: DISPLAY, body: BODY, mono: MONO }).at(0, 9200)
  const read = () => b.shape('roundedrectangle', 200, 260, { fill: CHALK }), recall = () => b.shape('roundedrectangle', 200, 260, { fill: BOARD, style: { borderColor: YELLOW, borderWidth: 14, borderStyle: 'dashed' } })
  const row = (words, list, color) => [b.row(list, { gap: 60, after: 26 }), b.t(words, 74, { color, gap: 90 })]
  b.place('cover', { l: [b.small('Retrieval practice, for teachers', { color: YELLOW }), b.t('Make it stick', 270)], r: [b.icon('bulb', 760, YELLOW)], steps: [{ id: 'board', move: 'zoom', reason: 'context', kicker: 'The board', say: 'Retrieval practice: why pulling an idea out of memory beats putting it in again.' }] })
  b.place('vote', { side: 'r', l: [b.small('Your turn', { color: YELLOW }), b.t('Which one lasts a week?', 190)], r: [...row('Read it four times', [read(), read(), read(), read()], CHALK), ...row('Read once, recall three times', [read(), recall(), recall(), recall()], YELLOW)], steps: [{ id: 'hook', move: 'push', reason: 'compare', ms: 8800, kicker: 'Your turn', say: 'Four sessions, one passage: read it in all four, or read it once and recall it three times? Vote before we look.' }] })
  const bar = (n, words, color) => [b.t(n, 260, { color, gap: 6 }), b.t(words, 70, { gap: 80 })]
  b.place('sure', { l: [b.t('The rereaders felt surer', 200, { color: CORAL })], r: [...bar('14.2', 'readings, and they forgot', CHALK), ...bar('3.4', 'readings, and it stuck', YELLOW)], steps: [{ id: 'trap', move: 'pan', reason: 'compare', kicker: 'The confidence trap', say: 'The rereaders read it 14 times and felt surer they would remember. They remembered less.' }] })
  b.place('rated', { side: 'r', l: [b.t('Two of ten study habits rate high', 150), b.small('Dunlosky and others, 2013')], r: [b.card([b.t('Practice testing', 100, { w: 870, color: DEEP, on: YELLOW }), b.t('Spacing it out', 100, { w: 870, color: DEEP, on: YELLOW, gap: 0 })], { fill: YELLOW }), b.t('Low: highlighting, rereading', 66, { color: CORAL })], steps: [{ id: 'ratings', move: 'zoom', reason: 'compare', roll: -2, kicker: 'Ten techniques', say: 'A 2013 review rated ten study techniques. Practice testing and spacing it out rated high; rereading and highlighting low.' }] })
  b.place('four', { l: [b.t('Four small moves', 210)], r: MOVES.map((m) => b.row([b.icon(m.icon, 150, YELLOW), b.t(m.name, 96, { w: 790 })], { gap: 60, after: 56 })), steps: [{ id: 'moves', move: 'pan', reason: 'connect', kicker: 'Four moves', say: 'Four low-stakes moves: a brain dump, a no-stakes quiz, looking back further, and mixing problem types.' }] })
  b.close('from', 'Look away. What do you remember?', 'Sources: Roediger and Karpicke 2006, Dunlosky and others 2013, Agarwal and Bain 2019, in our own words.', { id: 'citation', move: 'pull' })
  return b
}

/** Where 3D is on: the two charts stand a week apart (p12-scene.mjs), between the vote and the confidence trap. */
const RISEN = {
  draw: () => weeks({ soon: RESULTS.soon, week: RESULTS.week }),
  at: { scale: 2.2, x: 5600, y: -4300 },
  telling,
  steps: [
    { told: 'board' },
    { told: 'hook' },
    { scene: 'front', move: 'pan', reason: 'compare' },
    { scene: 'back', move: 'pan', reason: 'follow' },
    { scene: 'lost', move: 'push', reason: 'detail' },
    { scene: 'kept', move: 'push', reason: 'compare' },
    { told: 'trap' },
    { told: 'ratings' },
    { told: 'moves' },
    { told: 'citation' },
  ],
}

export const P12_RETRIEVAL = Object.freeze({
  build: inDepth(() => P12_RETRIEVAL, RISEN),
  slug: 'retrieval-practice-in-10-minutes',
  title: 'Make it stick: retrieval practice in 10 minutes',
  summary: 'Why recalling beats rereading: the 2006 experiment (61% against 40% a week later), the 2013 technique ratings, and four classroom moves.',
  description: 'A 10-minute chalkboard presentation for teachers and anyone who trains people: the 2006 experiment where students who recalled a passage remembered 61% a week later against 40% for those who reread it (and felt less sure), the 2013 review that rated practice testing and spacing highest of ten techniques, four low-stakes classroom moves and a 10-minute lesson opener. Each Your turn step works as a phone poll in a live room. Findings from Roediger and Karpicke (2006), Dunlosky et al. (2013) and Agarwal and Bain (2019), in our own words.',
  topic: 'education',
  tags: Object.freeze(['retrieval practice', 'teaching', 'education', 'teachers', 'learning science', 'study skills', 'spaced practice', 'classroom']),
  minutes: 10,
  background: { color: BOARD, glows: [{ x: 1800, y: -900, radius: 1900, color: '#2f6b5a', opacity: 0.35 }, { x: 6100, y: 1200, radius: 2200, color: YELLOW, opacity: 0.06 }, { x: 10400, y: 2000, radius: 2000, color: '#2f6b5a', opacity: 0.3 }, { x: 4000, y: 5300, radius: 2000, color: CORAL, opacity: 0.05 }], grain: { opacity: 0.07 } },
  motionStyle: 'voyage',
  ops,
  steps: Object.freeze([
    { id: 'board', move: 'overview', reason: 'context', focus: ['t-kicker', 'hook', 'row-recall-bg', 'ch-week', 'trap', 'try', 'rt-3', 'mv-mix', 'pl-4', 'tip', 'cite-card'], lit: 'all', fill: 0.94, kicker: 'The board', narrative: 'Retrieval practice in ten minutes: why pulling an idea out of memory beats putting it in again.', phoneFocus: ['t-title', 't-sub'] },
    { id: 'hook', move: 'push', reason: 'detail', focus: ['t-title', 'hook'], lit: HOOK_IDS, own: ['hook-a'], fill: 0.9, kicker: 'Your turn', narrative: 'Four sessions, one passage: read it in all four, or read it once and recall it three times? Vote before we look.', phoneFocus: ['hook-q'] },
    { id: 'experiment', move: 'pan', reason: 'context', focus: ['exp-head', 'row-reread-bg', 'row-recall-bg'], lit: EXP_IDS, own: rowIds('recall'), fill: 0.9, kicker: 'The experiment', narrative: 'In 2006, 180 students learned a short passage in one of three ways. Here are the two ends, then a recall test later.', phoneFocus: ['exp-head', 'row-reread-name', 'row-recall-name'] },
    { id: 'recall-row', move: 'zoom', reason: 'detail', roll: -2, focus: ['row-recall-bg'], lit: rowIds('recall'), fill: 0.9, kicker: 'Recall, three times', narrative: 'One reading, then three blank pages: write down all you remember. No feedback, no answers shown.', phoneFocus: ['row-recall-name', 'row-recall-says'] },
    { id: 'soon', move: 'pan', reason: 'compare', focus: ['ch-head', 'ch-soon'], lit: ['ch-kicker', 'ch-head', ...chartIds('soon')], fill: 0.9, kicker: '5 minutes later', narrative: 'Tested 5 minutes later, rereading wins: 83% of the ideas against 71%. This is what cramming feels like.', phoneFocus: ['ch-soon'] },
    { id: 'week', move: 'pan', reason: 'follow', focus: ['ch-week'], lit: ['ch-kicker', 'ch-head', ...chartIds('week'), 'ch-note'], own: [...barIds('week', 'recall'), 'ch-note'], fill: 0.88, kicker: 'One week later', narrative: 'A week later the winner flips: the recall group remembered 61%, the rereaders 40%.', phoneFocus: ['ch-week'] },
    { id: 'gap', move: 'push', reason: 'detail', deep: true, focus: ['bar-week-recall-n', 'bar-week-recall'], lit: [...chartIds('week')], fill: 0.86, kicker: '61% against 40%', narrative: 'Recalling held on to half as much again as rereading, from the same four sessions.', phoneFocus: ['bar-week-reread-n', 'bar-week-recall-n', 'bar-week-reread-k', 'bar-week-recall-k'] },
    { id: 'trap', move: 'pull', reason: 'compare', focus: ['trap'], lit: TRAP_IDS, own: ['trap-says'], fill: 0.9, kicker: 'The confidence trap', narrative: 'The rereaders read it 14 times and felt surer they would remember. They remembered less.', phoneFocus: ['trap-head', 'trap-says'] },
    { id: 'your-turn', move: 'pan', reason: 'connect', roll: 2, focus: ['try'], lit: TRY_IDS.filter((id) => id !== 'try-a'), hide: ['try-a'], fill: 0.9, kicker: 'Your turn', narrative: 'Without looking back: which group remembered more after a week, and which felt more sure? Answer before the next step.', phoneFocus: ['try-k', 'try-q'] },
    { id: 'answer', move: 'hold', reason: 'follow', focus: ['try'], lit: TRY_IDS, own: ['try-a'], fill: 0.9, kicker: 'The answer', narrative: 'The recall group, by 21 points, while the rereaders felt surer. You just did retrieval practice.', phoneFocus: ['rk-quote', 'try-a'] },
    { id: 'ratings', move: 'pan', reason: 'context', focus: ['lad-head', 'rt-1', 'rt-2', 'rt-3'], lit: LAD_IDS, fill: 0.9, kicker: 'Ten techniques', narrative: 'A 2013 review rated ten study techniques. Practice testing and spacing it out rated high; rereading and highlighting low.', phoneFocus: ['rt-1', 'rt-3'] },
    { id: 'moves', move: 'pull', reason: 'connect', focus: MOVES.map((m) => `mv-${m.key}`), lit: MOVE_IDS, fill: 0.9, kicker: 'Four moves', narrative: 'Four low-stakes moves: a brain dump, a no-stakes quiz, looking back further, and mixing problem types.', phoneFocus: ['mv-dump', 'mv-quiz'] },
    { id: 'space', move: 'zoom', reason: 'detail', roll: -2, focus: ['mv-space'], lit: moveIds(MOVES[2]), fill: 0.88, kicker: 'Look back further', narrative: 'Ask about last week and last month, not just yesterday. A little forgetting makes recall do more.', phoneFocus: ['mv-space-name', 'mv-space-says'] },
    { id: 'opener', move: 'pan', reason: 'follow', focus: ['pl-head', 'pl-1', 'pl-4'], lit: PLAN_IDS, own: [...planIds(3), 'pl-note'], fill: 0.9, kicker: 'A 10-minute opener', narrative: 'Recall, check, teach, exit: two minutes of brain dump before anything new, and an exit question on last month.', phoneFocus: ['pl-1', 'pl-2'] },
    { id: 'tip', move: 'hold', reason: 'connect', focus: ['tip'], lit: ['tip', 'tip-icon', 'tip-kicker', 'tip-text'], fill: 0.88, kicker: 'Run it live', narrative: 'Present this with Join by phone, and each Your turn step becomes a poll the class answers from their phones.', phoneFocus: ['tip-text'] },
    { id: 'citation', move: 'pan', reason: 'arrive', focus: ['cite-card'], lit: ['cite-card', 'cite-kicker', 'cite-text', 'cite-standard', 'cite-url'], fill: 0.9, kicker: 'Sources', narrative: 'Roediger and Karpicke (2006), Dunlosky et al. (2013) and Agarwal and Bain (2019), in our own words.', phoneFocus: ['cite-text'] },
  ]),
  attribution: Object.freeze({
    text: P12_ATTRIBUTION,
    license: 'Facts from copyrighted research, in our own words; this presentation: CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    sources: P12_SOURCES,
    licenseRead: '2026-12-08',
    readBy: 'Slatebox (catalog wave 4 build: Roediger and Karpicke 2006 read in full, methods, results and discussion; the 2013 ratings; retrievalpractice.org, read 2026-12-08)',
    mismatches: Object.freeze([]),
    excluded: Object.freeze(['the papers’ figures and tables (the charts are drawn from the published numbers)', 'any text from the book (the moves and the opener are ours)', 'experiment 1’s numbers (the presentation shows experiment 2)']),
  }),
})
