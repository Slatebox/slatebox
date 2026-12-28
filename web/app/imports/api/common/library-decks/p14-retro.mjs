// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// P14. Run a retrospective that changes something (catalog wave 4, 2026-12-08, for teams). A late-evening plum board
// with amber, mint and pink: the five phases of a retrospective drawn as a ring around one hub (one experiment, owned),
// because a retro is a loop, not a meeting. The camera pushes deep into the prime directive's promise, pulls back to the
// ring, walks the five phases one by one (each with an activity to run), pulls back to show the loop close, lays the
// hour out as a time bar, compares three traps with their fixes, and ends on a Slatebox tip and the citation.
//
// Sources (read 2026-12-08): Esther Derby and Diana Larsen, "Agile Retrospectives: Making Good Teams Great" (Pragmatic
// Bookshelf, 2006): the five phases and the named activities (check-in, ESVP, timeline, mad sad glad, five whys,
// fishbone, SMART goals, plus/delta, appreciations), described in our own words; Norman L. Kerth, "Project
// Retrospectives: A Handbook for Team Reviews" (Dorset House, 2001): one short quoted fragment of the prime directive.
// The hour's plan, the traps and their fixes are ours, labeled as Slatebox practice.
import { icon, line, note } from './kit.mjs'
import { board, told } from './told.mjs'

const PLUM = '#1f1b2e'
const PANEL = '#2b2542'
const DEEP = '#171425'
const AMBER = '#ffb84d'
const MINT = '#6fe3c1'
const PINK = '#ff7aa8'
const TEXT = '#f3eefc'
const MUTED = '#b9b1d0'
const DISPLAY = 'Manrope'
const BODY = 'Inter'
const MONO = 'IBM Plex Mono'
const FACTS = 'All rights reserved by the publisher (facts only, no text adapted)'

export const P14_SOURCES = Object.freeze([
  { title: 'Agile Retrospectives: Making Good Teams Great', author: 'Esther Derby and Diana Larsen', date: '2006', url: 'https://pragprog.com/titles/dlret/agile-retrospectives/', license: FACTS, licenseUrl: 'https://pragprog.com/titles/dlret/agile-retrospectives/' },
  { title: 'Project Retrospectives: A Handbook for Team Reviews', author: 'Norman L. Kerth', date: '2001', url: 'https://www.retrospectives.com/pages/retroPrimeDirective.html', license: 'All rights reserved by the author (facts only, no text adapted; one short quoted fragment)', licenseUrl: 'https://www.retrospectives.com/pages/retroPrimeDirective.html' },
])

export const P14_ATTRIBUTION = 'Draws on Esther Derby and Diana Larsen, Agile Retrospectives: Making Good Teams Great (Pragmatic Bookshelf, 2006), for the five phases and the activities named, described in our own words; and Norman L. Kerth, Project Retrospectives: A Handbook for Team Reviews (Dorset House, 2001), for one short quoted fragment of the prime directive. The hour’s plan, the traps and their fixes are Slatebox practice.'

/** The five phases (Derby and Larsen 2006), in our words, each with an activity the book names. */
export const PHASES = Object.freeze([
  { key: 'stage', n: '1', name: 'Set the stage', color: AMBER, icon: 'chat', says: 'Everyone speaks in the first five minutes. Say what this retro is about.', run: 'Check-in: one word for the sprint. Or ESVP: explorer, shopper, vacationer or prisoner today?' },
  { key: 'data', n: '2', name: 'Gather data', color: MINT, icon: 'clock', says: 'Build one shared picture of what happened: facts and feelings.', run: 'A timeline everyone adds to, then marks highs and lows. Or mad, sad, glad.' },
  { key: 'insight', n: '3', name: 'Generate insights', color: PINK, icon: 'bulb', says: 'Look for patterns and causes before anyone proposes a fix.', run: 'Five whys on the biggest pattern, or a fishbone of its causes.' },
  { key: 'decide', n: '4', name: 'Decide what to do', color: AMBER, icon: 'flag', says: 'One or two experiments the team can really run next sprint.', run: 'Dot-vote the insights, then write one SMART goal with an owner.' },
  { key: 'close', n: '5', name: 'Close', color: MINT, icon: 'check', says: 'Agree how to follow up, thank each other, and improve the retro itself.', run: 'Plus/delta on the retro, then appreciations, one person at a time.' },
])

/** An hour for a two-week sprint (Slatebox practice). */
export const HOUR = Object.freeze([
  { key: 'stage', minutes: 5 },
  { key: 'data', minutes: 20 },
  { key: 'insight', minutes: 15 },
  { key: 'decide', minutes: 15 },
  { key: 'close', minutes: 5 },
])

/** Three traps and their fixes (Slatebox practice). */
export const TRAPS = Object.freeze([
  { key: 'same', trap: 'The same complaints, every time.', fix: 'Open with last retro’s experiment: did it work? Keep, change or drop it.' },
  { key: 'list', trap: 'Ten action items. None done.', fix: 'One or two experiments, each with an owner, a date and a way to tell if it worked.' },
  { key: 'boss', trap: 'The manager runs it and judges.', fix: 'Rotate who facilitates. Leaders speak last and ask, not tell.' },
])

const label = (id, text, box, style = {}) => note(id, text, box, { backgroundColor: PLUM, opacity: 0, foregroundColor: TEXT, fontFamily: BODY, fontSize: 48, textXAlign: 'left', textYAlign: 'top', ...style })
const onPanel = (id, text, box, style = {}) => label(id, text, box, { backgroundColor: PANEL, ...style })
const onDeep = (id, text, box, style = {}) => label(id, text, box, { backgroundColor: DEEP, ...style })
const kicker = (id, text, box, fill = PLUM, color = AMBER) => label(id, text, box, { backgroundColor: fill, fontFamily: MONO, fontSize: 40, foregroundColor: color, textTransform: 'uppercase', letterSpacing: 0.14 })
const card = (id, box, style = {}) => note(id, '', box, { backgroundColor: PANEL, borderColor: MUTED, borderWidth: 4, ...style }, 'roundedrectangle')

const RING = { cx: 2700, cy: 2700, r: 2050 }
const PCARD = { width: 1700, height: 1160 }
const HOURAT = { x: 6600, y: 0 }
const TRAPAT = { x: 6600, y: 1700 }
const TIP = { x: 6600, y: 4600 }
const CITE = { x: 9300, y: 4600, width: 1400 }

export const phaseIds = (p) => [`ph-${p.key}`, `ph-${p.key}-n`, `ph-${p.key}-icon`, `ph-${p.key}-name`, `ph-${p.key}-says`, `ph-${p.key}-run`, `ph-${p.key}-run-text`]
const hourIds = (h) => [`hr-${h.key}`, `hr-${h.key}-m`]
const trapIds = (t) => [`tr-${t.key}`, `tr-${t.key}-text`, `tr-${t.key}-fix`, `tr-${t.key}-fix-text`]

/** Where phase k's card sits: around the ring, starting at the top, clockwise. */
function phaseAt(k) {
  const a = (-90 + k * 72) * (Math.PI / 180)
  return { x: Math.round(RING.cx + RING.r * Math.cos(a) - PCARD.width / 2), y: Math.round(RING.cy + RING.r * Math.sin(a) - PCARD.height / 2) }
}

function ops() {
  const out = []
  // The title and the prime directive.
  out.push(
    kicker('t-kicker', 'Retrospectives, for teams', { x: 0, y: -2300, width: 3000, height: 56 }),
    label('t-title', 'Look back. Change one thing.', { x: 0, y: -2220, width: 4800, height: 250 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 200, letterSpacing: -0.02 }),
    label('t-sub', 'How to run a retrospective in an hour that ends with an experiment someone owns, not a list nobody reads.', { x: 0, y: -1940, width: 4800, height: 160 }, { fontSize: 60, foregroundColor: MUTED }),
    note('pd', '', { x: 0, y: -1680, width: 4800, height: 1120 }, { backgroundColor: DEEP, borderColor: AMBER, borderWidth: 6 }, 'roundedrectangle'),
    icon('pd-icon', 'quote', { x: 90, y: -1590 }, { size: 180, color: AMBER }),
    onDeep('pd-k', 'Start with the prime directive', { x: 340, y: -1590, width: 4300, height: 60 }, { fontFamily: MONO, fontSize: 42, foregroundColor: AMBER, textTransform: 'uppercase', letterSpacing: 0.12 }),
    onDeep('pd-quote', '“everyone did the best job they could, given what they knew at the time”', { x: 340, y: -1500, width: 3300, height: 480 }, { fontFamily: DISPLAY, fontWeight: 800, fontStyle: 'italic', fontSize: 120 }),
    onDeep('pd-cite', 'Norman Kerth, Project Retrospectives (2001), the retrospective prime directive (a fragment)', { x: 340, y: -960, width: 4300, height: 70 }, { fontFamily: MONO, fontSize: 38, foregroundColor: MUTED }),
    onDeep('pd-says', 'Read it aloud at the start. Then people talk about the work, not defend themselves.', { x: 340, y: -850, width: 4300, height: 150 }, { fontSize: 60, foregroundColor: MINT }),
  )
  // The ring: five phases around one hub.
  out.push(
    note('hub', '', { x: RING.cx - 650, y: RING.cy - 650, width: 1300, height: 1300 }, { backgroundColor: AMBER, borderWidth: 0 }, 'ellipse'),
    label('hub-k', 'The point', { x: RING.cx - 450, y: RING.cy - 400, width: 900, height: 70 }, { backgroundColor: AMBER, fontFamily: MONO, fontSize: 44, foregroundColor: DEEP, textXAlign: 'middle', textTransform: 'uppercase', letterSpacing: 0.12 }),
    label('hub-text', 'One experiment, owned, checked next time.', { x: RING.cx - 470, y: RING.cy - 280, width: 940, height: 560 }, { backgroundColor: AMBER, fontFamily: DISPLAY, fontWeight: 800, fontSize: 96, foregroundColor: DEEP, textXAlign: 'middle', textYAlign: 'middle' }),
    kicker('ring-kicker', 'Five phases (Derby and Larsen, 2006)', { x: 0, y: -400, width: 3000, height: 56 }),
  )
  PHASES.forEach((p, k) => {
    const { x, y } = phaseAt(k)
    out.push(
      card(`ph-${p.key}`, { x, y, ...PCARD }, { borderColor: p.color, borderWidth: 6 }),
      note(`ph-${p.key}-n`, p.n, { x: x + 50, y: y + 50, width: 170, height: 170 }, { backgroundColor: p.color, borderWidth: 0, foregroundColor: DEEP, fontFamily: DISPLAY, fontWeight: 800, fontSize: 110, textXAlign: 'middle', textYAlign: 'middle' }, 'ellipse'),
      icon(`ph-${p.key}-icon`, p.icon, { x: x + PCARD.width - 180, y: y + 60 }, { size: 120, color: p.color }),
      onPanel(`ph-${p.key}-name`, p.name, { x: x + 260, y: y + 80, width: PCARD.width - 460, height: 120 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 80 }),
      onPanel(`ph-${p.key}-says`, p.says, { x: x + 60, y: y + 260, width: PCARD.width - 120, height: 330 }, { fontSize: 62, foregroundColor: MUTED }),
      note(`ph-${p.key}-run`, '', { x: x + 40, y: y + 620, width: PCARD.width - 80, height: 500 }, { backgroundColor: DEEP, borderWidth: 0 }, 'roundedrectangle'),
      onDeep(`ph-${p.key}-run-text`, `Run: ${p.run}`, { x: x + 90, y: y + 650, width: PCARD.width - 180, height: 440 }, { fontSize: 70, fontWeight: 700 }),
    )
  })
  // The hour.
  out.push(
    kicker('hr-kicker', 'An hour, for a two-week sprint', { x: HOURAT.x, y: HOURAT.y, width: 3000, height: 56 }),
    label('hr-head', 'Most of the hour goes to data and insight.', { x: HOURAT.x, y: HOURAT.y + 80, width: 4200, height: 150 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 100 }),
  )
  let hx = HOURAT.x
  HOUR.forEach((h) => {
    const p = PHASES.find((ph) => ph.key === h.key)
    const w = h.minutes * 70
    out.push(
      note(`hr-${h.key}`, '', { x: hx, y: HOURAT.y + 320, width: w - 20, height: 520 }, { backgroundColor: p.color, borderWidth: 0 }, 'rectangle'),
      label(`hr-${h.key}-m`, `${h.minutes}′`, { x: hx + 20, y: HOURAT.y + 360, width: w - 60, height: 170 }, { backgroundColor: p.color, fontFamily: DISPLAY, fontWeight: 800, fontSize: h.minutes >= 15 ? 130 : 80, foregroundColor: DEEP }),
    )
    hx += w
  })
  out.push(label('hr-note', 'Set the stage 5, gather data 20, insights 15, decide 15, close 5 minutes. Slatebox practice: scale it to your sprint.', { x: HOURAT.x, y: HOURAT.y + 900, width: 4200, height: 150 }, { fontSize: 46, foregroundColor: MUTED }))
  // Three traps and their fixes.
  out.push(
    kicker('tr-kicker', 'Three traps', { x: TRAPAT.x, y: TRAPAT.y, width: 3000, height: 56 }, PLUM, PINK),
  )
  TRAPS.forEach((t, k) => {
    const y = TRAPAT.y + 100 + k * 920
    out.push(
      note(`tr-${t.key}`, '', { x: TRAPAT.x, y, width: 1900, height: 840 }, { backgroundColor: DEEP, borderColor: PINK, borderWidth: 4, borderStyle: 'dashed' }, 'roundedrectangle'),
      onDeep(`tr-${t.key}-text`, t.trap, { x: TRAPAT.x + 70, y: y + 70, width: 1760, height: 700 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 104, foregroundColor: PINK, textYAlign: 'middle' }),
      note(`tr-${t.key}-fix`, '', { x: TRAPAT.x + 2100, y, width: 2100, height: 840 }, { backgroundColor: MINT, borderWidth: 0 }, 'roundedrectangle'),
      label(`tr-${t.key}-fix-text`, t.fix, { x: TRAPAT.x + 2170, y: y + 70, width: 1960, height: 700 }, { backgroundColor: MINT, fontSize: 76, fontWeight: 700, foregroundColor: DEEP, textYAlign: 'middle' }),
    )
  })
  // The Slatebox tip and the citation.
  out.push(
    card('tip', { x: TIP.x, y: TIP.y, width: 2500, height: 1700 }, { borderColor: AMBER, borderWidth: 6 }),
    icon('tip-icon', 'grid', { x: TIP.x + 90, y: TIP.y + 90 }, { size: 160, color: AMBER }),
    kicker('tip-kicker', 'Slatebox tip', { x: TIP.x + 290, y: TIP.y + 110, width: 2100, height: 56 }, PANEL),
    onPanel('tip-text', 'Run it on a slate with the Retro board: everyone adds cards at once, each column holds three so the team picks what matters, and the experiment you choose stays on the slate for the next retro to open with.', { x: TIP.x + 90, y: TIP.y + 330, width: 2320, height: 1250 }, { fontSize: 76 }),
    note('cite-card', '', { x: CITE.x, y: CITE.y, width: CITE.width, height: 2000 }, { backgroundColor: TEXT, borderWidth: 0 }, 'roundedrectangle'),
    label('cite-kicker', 'Sources', { x: CITE.x + 60, y: CITE.y + 50, width: 1200, height: 50 }, { backgroundColor: TEXT, fontFamily: MONO, fontSize: 36, foregroundColor: '#6b3fa0', textTransform: 'uppercase', letterSpacing: 0.12 }),
    label('cite-text', P14_ATTRIBUTION, { x: CITE.x + 60, y: CITE.y + 120, width: 1280, height: 1150 }, { backgroundColor: TEXT, foregroundColor: DEEP, fontSize: 40 }),
    label('cite-standard', 'Not affiliated with or endorsed by the authors or publishers. No text or figure from the books beyond one short quoted fragment; the ring, cards and icons are drawn by Slatebox. Some icons from Noun Project (public domain).', { x: CITE.x + 60, y: CITE.y + 1310, width: 1280, height: 440 }, { backgroundColor: TEXT, foregroundColor: '#4a4560', fontSize: 36 }),
    label('cite-url', 'retrospectives.com', { x: CITE.x + 60, y: CITE.y + 1820, width: 1280, height: 80 }, { backgroundColor: TEXT, fontFamily: MONO, fontSize: 44, foregroundColor: '#6b3fa0' }),
  )
  // The loop: each phase to the next, and the close back to the next retro's start.
  PHASES.forEach((p, k) => out.push(line(`ph-${p.key}`, `ph-${PHASES[(k + 1) % PHASES.length].key}`, { lineColor: k === PHASES.length - 1 ? AMBER : MUTED, lineWidth: k === PHASES.length - 1 ? 10 : 6, lineType: 'bezier' })))
  return out
}

const HUB_IDS = ['hub', 'hub-k', 'hub-text']
const RING_IDS = ['ring-kicker', ...HUB_IDS, ...PHASES.flatMap(phaseIds)]
const PD_IDS = ['pd', 'pd-icon', 'pd-k', 'pd-quote', 'pd-cite', 'pd-says']
const HOUR_IDS = ['hr-kicker', 'hr-head', 'hr-note', ...HOUR.flatMap(hourIds)]
const TRAP_IDS = ['tr-kicker', ...TRAPS.flatMap(trapIds)]
const ph = (k) => phaseIds(PHASES[k])

// As a presentation (told.mjs): the ring is drawn once with its five numbers, then a phase at a time with what to run, the hour as a
// bar as long as its minutes, and each trap with its fix.
function telling() {
  const b = board({ paper: PLUM, ink: TEXT, muted: MUTED, display: DISPLAY, body: BODY, mono: MONO }).at(0, 7600)
  const disc = (n, color, size) => b.shape('ellipse', size, size, { fill: color, words: n, style: { foregroundColor: DEEP, fontFamily: DISPLAY, fontWeight: 800, fontSize: size * 0.5, textXAlign: 'middle', textYAlign: 'middle' } })
  b.place('cover', { l: [b.small('Retrospectives, for teams', { color: AMBER }), b.t('Look back. Change one thing.', 190)], r: [b.icon('rewind', 760, AMBER)], steps: [{ id: 'title', move: 'zoom', reason: 'context', kicker: 'Look back', say: 'A retrospective in an hour that ends with one experiment someone owns.' }] })
  b.place('promise', { side: 'r', l: [b.icon('quote', 300, AMBER)], r: [b.t('“everyone did the best job they could, given what they knew at the time”', 104, { italic: true }), b.small('Norman Kerth, 2001 (a fragment)')], steps: [{ id: 'directive', move: 'push', reason: 'detail', kicker: 'The prime directive', say: 'Read it aloud at the start. Then people talk about the work, not defend themselves.', roll: -2 }] })
  // the ring: five numbers around one point
  const mid = 490, far = 380
  b.place('loop', { l: [b.t('Five phases. One hour.', 150), b.small('After Derby and Larsen, 2006')], r: [b.over([
    { ...b.shape({ name: 'ring', d: 'M500 0A500 500 0 1 1 500 1000A500 500 0 1 1 500 0ZM500 40A460 460 0 1 0 500 960A460 460 0 1 0 500 40Z', fillRule: 'evenodd' }, far * 2, far * 2, { fill: MUTED }), x: mid - far, y: mid - far },
    { ...b.shape('ellipse', 430, 430, { fill: AMBER }), x: mid - 215, y: mid - 215 },
    { ...b.t('One\nexperiment', 56, { w: 360, face: DISPLAY, weight: 800, color: DEEP, on: AMBER, ax: 'middle' }), x: mid - 192, y: mid - 74 },
    ...PHASES.map((p, k) => { const a = (-90 + k * 72) * (Math.PI / 180); return { ...disc(p.n, p.color, 210), x: Math.round(mid + far * Math.cos(a) - 105), y: Math.round(mid + far * Math.sin(a) - 105) } }),
  ], { w: 1000, h: 940 })], steps: [{ id: 'ring', move: 'pull', reason: 'context', kicker: 'Five phases', say: 'Five phases in a ring, one point in the middle: one experiment, owned, checked next time.' }] })
  PHASES.forEach((p, k) => b.place(`phase-${p.key}`, {
    side: k % 2 ? 'r' : 'l', l: [b.row([disc(p.n, p.color, 260), b.icon(p.icon, 190, p.color)], { gap: 60 }), b.t(p.name, 130)],
    r: [b.card([b.small('Run it', { on: DEEP, color: p.color, w: 860 }), b.t(p.run, 66, { w: 870, face: BODY, weight: 700, on: DEEP, gap: 0 })], { fill: DEEP, line: p.color, border: 8 })],
    steps: [{ id: p.key, move: k % 2 ? 'zoom' : 'pan', reason: 'follow', roll: k === 1 ? 3 : 0, kicker: p.name, say: p.says }],
  }))
  b.place('hour', { l: [b.t('Most goes to data and insight', 118)], r: HOUR.map((h) => { const p = PHASES.find((one) => one.key === h.key), high = h.minutes * 15; return { ...b.over([b.shape('rectangle', 1000, high, { fill: p.color }), { ...b.t(`${h.minutes}′ ${p.name}`, 48, { w: 900, face: DISPLAY, weight: 800, color: DEEP, on: p.color }), x: 40, y: Math.max(4, high / 2 - 36) }], { h: high }), gap: 14 } }), steps: [{ id: 'hour', move: 'pull', reason: 'compare', kicker: 'The hour', say: 'Set the stage 5, gather data 20, insights 15, decide 15, close 5 minutes. Scale it to your sprint.' }] })
  TRAPS.forEach((t, k) => b.place(`trap-${t.key}`, {
    side: k % 2 ? 'l' : 'r', l: [b.icon('cross', 170, PINK), b.t(t.trap, 116, { color: PINK })],
    r: [b.card([b.t(t.fix, 74, { w: 870, face: DISPLAY, weight: 800, color: DEEP, on: MINT, gap: 0 })], { fill: MINT, beat: 2 })],
    steps: [{ id: `trap-${t.key}`, move: k === 1 ? 'zoom' : 'pan', reason: 'compare', roll: k === 2 ? -3 : 0, kicker: `Trap ${k + 1}`, say: t.trap }, { id: `fix-${t.key}`, move: 'pull', reason: 'connect', kicker: 'The fix', say: t.fix }],
  }))
  const sticky = (color, y) => ({ ...b.shape('rectangle', 250, 150, { fill: color, style: { elevation: 'e2' } }), y })
  b.place('board', { l: [b.small('Slatebox tip', { color: AMBER }), b.t('Run it on a slate, with the Retro board', 120)], r: [b.row([[AMBER, AMBER, AMBER], [MINT, MINT], [PINK]].map((column) => b.over([b.shape('roundedrectangle', 310, 660, { fill: PANEL }), ...column.map((color, k) => ({ ...sticky(color, 40 + k * 190), x: 30 }))])), { gap: 35 })], steps: [{ id: 'tip', move: 'zoom', reason: 'connect', kicker: 'Slatebox tip', say: 'Everyone adds cards at once, and the experiment you choose stays on the slate for the next retro to open with.' }] })
  b.close('sources', 'What will your team try next?', 'Sources: Derby and Larsen, Agile Retrospectives (2006); Kerth, Project Retrospectives (2001), in our own words.', { id: 'citation', move: 'pan', face: DISPLAY, weight: 800 })
  return [b, ['title', 'directive', 'ring', ...PHASES.map((p) => p.key), 'hour', ...TRAPS.flatMap((t) => [`trap-${t.key}`, `fix-${t.key}`]), 'tip', 'citation']]
}

export const P14_RETRO = Object.freeze({
  build: told(() => P14_RETRO, telling),
  slug: 'running-a-team-retrospective',
  title: 'Run a retrospective that changes something',
  summary: 'The five phases of a retrospective as a loop, an activity for each, an hour’s plan, and three traps that stop retros changing anything.',
  description: 'A 10-minute guide for any team that meets to look back: start with the prime directive, then the five phases from Derby and Larsen’s Agile Retrospectives (set the stage, gather data, generate insights, decide what to do, close), each with an activity to run, a one-hour plan for a two-week sprint, and three traps (the same complaints, ten actions none done, a manager who judges) with their fixes. It ends where the next retro starts: checking the experiment. Phases and activities in our own words; one short fragment of Kerth’s prime directive.',
  topic: 'team',
  tags: Object.freeze(['retrospective', 'retro', 'agile', 'scrum', 'team meetings', 'facilitation', 'continuous improvement', 'teams']),
  minutes: 10,
  background: { color: PLUM, glows: [{ x: 2700, y: 2700, radius: 2600, color: AMBER, opacity: 0.07 }, { x: 2400, y: -1500, radius: 1800, color: PINK, opacity: 0.06 }, { x: 8800, y: 2400, radius: 2400, color: MINT, opacity: 0.05 }], grain: { opacity: 0.05 } },
  motionStyle: 'neon',
  ops,
  steps: Object.freeze([
    { id: 'board', move: 'overview', reason: 'context', focus: ['t-kicker', 'pd', 'ph-stage', 'ph-data', 'ph-insight', 'ph-decide', 'ph-close', 'hr-close', 'tr-boss-fix', 'tip', 'cite-card'], lit: 'all', fill: 0.94, kicker: 'The board', narrative: 'A retrospective in ten minutes: look back together, and change one thing that matters.', phoneFocus: ['t-title', 't-sub'] },
    { id: 'directive', move: 'push', reason: 'detail', deep: true, focus: ['pd-quote', 'pd-cite', 'pd-says'], lit: ['t-kicker', 't-title', 't-sub', ...PD_IDS], own: ['pd-says'], fill: 0.9, kicker: 'The prime directive', narrative: 'Start by saying it aloud: everyone did the best job they could, given what they knew at the time.', phoneFocus: ['pd-quote'] },
    { id: 'ring', move: 'pull', reason: 'context', focus: PHASES.map((p) => `ph-${p.key}`), lit: RING_IDS, own: HUB_IDS, fill: 0.92, kicker: 'Five phases, one loop', narrative: 'Five phases around one point: an experiment someone owns, checked at the next retro.', phoneFocus: ['hub', 'ph-stage'] },
    { id: 'stage', move: 'zoom', reason: 'detail', focus: ['ph-stage'], lit: ph(0), own: ['ph-stage-run', 'ph-stage-run-text'], fill: 0.88, kicker: '1. Set the stage', narrative: 'Get every voice in the room in the first five minutes: one word each, or explorer, shopper, vacationer, prisoner.', phoneFocus: ['ph-stage-name', 'ph-stage-run-text'] },
    { id: 'data', move: 'pan', reason: 'follow', roll: 3, focus: ['ph-data'], lit: ph(1), own: ['ph-data-run', 'ph-data-run-text'], fill: 0.88, kicker: '2. Gather data', narrative: 'One shared picture of the sprint: a timeline everyone adds to, with the highs and lows marked.', phoneFocus: ['ph-data-name', 'ph-data-run-text'] },
    { id: 'insight', move: 'push', reason: 'detail', deep: true, focus: ['ph-insight-run', 'ph-insight-run-text'], lit: ph(2), own: ['ph-insight-run', 'ph-insight-run-text'], fill: 0.88, kicker: '3. Generate insights', narrative: 'Ask why before anyone proposes a fix: five whys on the biggest pattern.', phoneFocus: ['ph-insight-name', 'ph-insight-run-text'] },
    { id: 'decide', move: 'pan', reason: 'follow', roll: -3, focus: ['ph-decide'], lit: ph(3), own: ['ph-decide-run', 'ph-decide-run-text'], fill: 0.88, kicker: '4. Decide what to do', narrative: 'Dot-vote, then one or two experiments with an owner, a date and a way to tell if they worked.', phoneFocus: ['ph-decide-name', 'ph-decide-run-text'] },
    { id: 'close', move: 'pan', reason: 'follow', focus: ['ph-close'], lit: ph(4), own: ['ph-close-run', 'ph-close-run-text'], fill: 0.88, kicker: '5. Close', narrative: 'Plus/delta on the retro itself, then appreciations. The retro improves too.', phoneFocus: ['ph-close-name', 'ph-close-run-text'] },
    { id: 'loop', move: 'pull', reason: 'connect', focus: ['hub', 'ph-close', 'ph-stage', 'ph-decide'], lit: RING_IDS, fill: 0.9, kicker: 'The loop', narrative: 'The close leads into the next retro’s start: did last time’s experiment work? Keep it, change it or drop it.', phoneFocus: ['hub'] },
    { id: 'hour', move: 'pan', reason: 'context', focus: ['hr-head', ...HOUR.map((h) => `hr-${h.key}`)], lit: HOUR_IDS, fill: 0.9, kicker: 'An hour', narrative: 'For a two-week sprint: five minutes to open, twenty on data, fifteen on insight, fifteen to decide, five to close.', phoneFocus: ['hr-head', 'hr-data'] },
    { id: 'traps', move: 'pan', reason: 'compare', focus: TRAPS.flatMap((t) => [`tr-${t.key}`, `tr-${t.key}-fix`]), lit: TRAP_IDS, own: TRAPS.flatMap((t) => [`tr-${t.key}-fix`, `tr-${t.key}-fix-text`]), fill: 0.9, kicker: 'Three traps', narrative: 'The same complaints, ten actions none done, a manager who judges. Each has a fix.', phoneFocus: ['tr-same', 'tr-same-fix'] },
    { id: 'one-thing', move: 'zoom', reason: 'detail', focus: ['tr-list', 'tr-list-fix'], lit: trapIds(TRAPS[1]), fill: 0.88, kicker: 'Fewer, finished', narrative: 'Ten action items and none done teaches a team that retros do not matter. One finished experiment teaches the opposite.', phoneFocus: ['tr-list-fix'] },
    { id: 'tip', move: 'hold', reason: 'connect', focus: ['tip'], lit: ['tip', 'tip-icon', 'tip-kicker', 'tip-text'], fill: 0.88, kicker: 'Slatebox tip', narrative: 'Run it on a slate with the Retro board: everyone adds cards at once, and the experiment waits on the slate for next time.', phoneFocus: ['tip-text'] },
    { id: 'citation', move: 'pan', reason: 'arrive', focus: ['cite-card'], lit: ['cite-card', 'cite-kicker', 'cite-text', 'cite-standard', 'cite-url'], fill: 0.9, kicker: 'Sources', narrative: 'Derby and Larsen’s Agile Retrospectives (2006) and Kerth’s prime directive (2001), in our own words.', phoneFocus: ['cite-text'] },
  ]),
  attribution: Object.freeze({
    text: P14_ATTRIBUTION,
    license: 'Facts from copyrighted books, in our own words; this presentation: CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    sources: P14_SOURCES,
    licenseRead: '2026-12-08',
    readBy: 'Slatebox (catalog wave 4 build: the five phases and the activities named in Agile Retrospectives, and the prime directive as published at retrospectives.com, read 2026-12-08)',
    mismatches: Object.freeze([]),
    excluded: Object.freeze(['the books’ text and activity write-ups (named and described in our own words)', 'all but one short fragment of the prime directive', 'the books’ figures (the ring and time bar are ours)']),
  }),
})
