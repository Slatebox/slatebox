// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// P10. Running a blameless postmortem (catalog wave 3, 2026-12-06). A newsroom wall in warm paper and coral: one
// incident's timeline as a ribbon across the top with timestamped stops, a split panel that turns blaming questions
// into learning ones, the meeting as five numbered steps, the write-up as seven index cards, and weak versus strong
// action items. The camera rides the ribbon stop by stop, pulls back to the split, pushes into the questions, walks the
// meeting and the cards, and ends on a Slatebox practice note and the citation.
//
// Source (read 2026-12-06): NIST SP 800-61 Rev. 3, "Incident Response Recommendations and Considerations for
// Cybersecurity Risk Management: A CSF 2.0 Community Profile" (April 2025), https://csrc.nist.gov/pubs/sp/800/61/r3/final:
// a NIST publication, not subject to copyright in the US. We use its framing (lessons learned from every activity feed
// Improvement, which informs all the functions) and one short quote from its abstract. The meeting steps, questions,
// template and example incident are ours, labeled as Slatebox practice; the example incident is made up. The Google SRE
// book's chapter on postmortem culture (CC BY-NC-ND 4.0) is linked as further reading only; none of it is adapted.
import { icon, line, note } from './kit.mjs'
import { board, told } from './told.mjs'

const PAPER = '#f7f2ea'
const INK = '#1f2430'
const MUTED = '#5d6470'
const CORAL = '#e8663d'
const TEAL = '#1f7a74'
const CARD = '#ffffff'
const SAND = '#ece3d3'
const DISPLAY = 'Fraunces'
const BODY = 'Inter'
const MONO = 'IBM Plex Mono'
const NIST_URL = 'https://csrc.nist.gov/pubs/sp/800/61/r3/final'

export const P10_SOURCES = Object.freeze([
  { title: 'NIST SP 800-61 Rev. 3: Incident Response Recommendations and Considerations for Cybersecurity Risk Management', author: 'Alexander Nelson, Sanjay Rekhi, Murugiah Souppaya, Karen Scarfone (NIST)', date: '2025-04', url: NIST_URL, license: 'NIST publication, not subject to copyright in the US (public domain)', licenseUrl: 'https://www.nist.gov/oism/copyrights' },
])

export const P10_ATTRIBUTION = 'Draws on NIST SP 800-61 Rev. 3 (NIST, 2025); NIST content is not subject to copyright in the US. The meeting steps, questions, template and example incident are Slatebox practice, not NIST guidance. Not endorsed by NIST.'

/** The example incident (made up for this presentation). */
export const TIMELINE = Object.freeze([
  { at: '14:02', what: 'A config change ships to every region at once.' },
  { at: '14:09', what: 'Checkout errors climb from 0.2% to 9%.' },
  { at: '14:15', what: 'An alert pages the on-call engineer.' },
  { at: '14:31', what: 'The team rolls the change back.' },
  { at: '14:40', what: 'Checkout is healthy again.' },
  { at: 'Next day', what: 'A 60-minute blameless postmortem.' },
])

/** Blaming questions and the learning questions that replace them (ours). */
export const REFRAMES = Object.freeze([
  { blame: 'Why didn’t you test it?', learn: 'What would have caught this before production?' },
  { blame: 'Who approved this?', learn: 'What did the reviewer see, and what was missing?' },
  { blame: 'Be more careful next time.', learn: 'How do we change the system so care is not the only guard?' },
])

/** The meeting, in five steps (ours). */
export const MEETING = Object.freeze([
  { name: 'Set the frame', says: 'Say it out loud: we are here to learn, and nobody is in trouble.' },
  { name: 'Walk the timeline', says: 'Facts in order: what people saw and knew at each moment.' },
  { name: 'Find the factors', says: 'Several contributing factors, not one root cause or one person.' },
  { name: 'Pick a few actions', says: 'Each with an owner and a date. Fewer, finished, beats many.' },
  { name: 'Share the write-up', says: 'Publish it widely, so other teams learn without the outage.' },
])

/** The write-up's seven cards (ours). */
export const TEMPLATE = Object.freeze([
  { name: 'Summary', says: 'Two sentences anyone can read.' },
  { name: 'Impact', says: 'Who was affected, how badly, for how long.' },
  { name: 'Timeline', says: 'Times, signals, decisions.' },
  { name: 'Contributing factors', says: 'What made it possible and what made it worse.' },
  { name: 'What went well', says: 'Keep doing these.' },
  { name: 'Action items', says: 'Owner, date, ticket link.' },
  { name: 'Lessons', says: 'What surprised us.' },
])

const label = (id, text, box, style = {}) => note(id, text, box, { backgroundColor: PAPER, opacity: 0, foregroundColor: INK, fontFamily: BODY, fontSize: 44, textXAlign: 'left', textYAlign: 'top', ...style })
const onCard = (id, text, box, style = {}) => label(id, text, box, { backgroundColor: CARD, ...style })
const onSand = (id, text, box, style = {}) => label(id, text, box, { backgroundColor: SAND, ...style })
const kicker = (id, text, box, fill = PAPER, color = CORAL) => label(id, text, box, { backgroundColor: fill, fontFamily: MONO, fontSize: 40, foregroundColor: color, textTransform: 'uppercase', letterSpacing: 0.14 })

const RIBBON = { x: 0, y: 0, pitch: 1150 }
const WHY = { x: 7200, y: -1300 }
const SPLIT = { x: 0, y: 1500 }
const MEET = { x: 4400, y: 1500 }
const TPL = { x: 0, y: 3900 }
const ACT = { x: 4400, y: 3900 }
const CITE = { x: 8600, y: 1500, width: 1300 }

export const stopIds = (k) => [`stop-${k + 1}`, `stop-${k + 1}-dot`, `stop-${k + 1}-at`, `stop-${k + 1}-what`]
const reIds = (k) => [`re-${k + 1}-blame`, `re-${k + 1}-blame-text`, `re-${k + 1}-learn`, `re-${k + 1}-learn-text`]
const meetIds = (k) => [`meet-${k + 1}`, `meet-${k + 1}-n`, `meet-${k + 1}-name`, `meet-${k + 1}-says`]
const tplIds = (k) => [`tpl-${k + 1}`, `tpl-${k + 1}-name`, `tpl-${k + 1}-says`]

function ops() {
  const out = []
  out.push(
    kicker('t-kicker', 'Running a blameless postmortem', { x: 0, y: -1300, width: 3600, height: 56 }),
    label('t-title', 'Blame the system, not the person.', { x: 0, y: -1220, width: 5000, height: 260 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 200, letterSpacing: -0.02 }),
    label('t-sub', 'How a team turns an outage into fewer outages: the meeting, the questions and the write-up.', { x: 0, y: -930, width: 5000, height: 90 }, { fontSize: 60, foregroundColor: MUTED }),
    kicker('rb-kicker', 'Example incident (made up for this presentation)', { x: 0, y: -400, width: 3600, height: 56 }, PAPER, TEAL),
  )
  TIMELINE.forEach((t, k) => {
    const x = RIBBON.x + k * RIBBON.pitch
    const last = k === TIMELINE.length - 1
    out.push(
      note(`stop-${k + 1}-dot`, '', { x: x + 120, y: 40, width: 140, height: 140 }, { backgroundColor: last ? TEAL : PAPER, borderColor: last ? TEAL : CORAL, borderWidth: 18 }, 'ellipse'),
      note(`stop-${k + 1}`, '', { x, y: -300, width: 1060, height: 300 }, { backgroundColor: PAPER, opacity: 0, borderWidth: 0 }, 'rectangle'),
      label(`stop-${k + 1}-at`, t.at, { x, y: -300, width: 1060, height: 120 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 104, foregroundColor: last ? TEAL : CORAL }),
      label(`stop-${k + 1}-what`, t.what, { x, y: 230, width: 1060, height: 230 }, { fontSize: 52 }),
    )
  })
  // Why bother: the NIST framing.
  out.push(
    note('why', '', { x: WHY.x, y: WHY.y, width: 2500, height: 1900 }, { backgroundColor: INK, borderWidth: 0 }, 'roundedrectangle'),
    kicker('why-kicker', 'Why bother', { x: WHY.x + 90, y: WHY.y + 80, width: 2200, height: 56 }, INK),
    label('why-head', 'Lessons learned are how response gets better.', { x: WHY.x + 90, y: WHY.y + 170, width: 2300, height: 300 }, { backgroundColor: INK, foregroundColor: PAPER, fontFamily: DISPLAY, fontWeight: 800, fontSize: 100 }),
    label('why-says', 'In NIST’s 2025 incident response guide, what you learn from every activity feeds Improvement, which informs everything else you do.', { x: WHY.x + 90, y: WHY.y + 520, width: 2300, height: 420 }, { backgroundColor: INK, foregroundColor: '#d6d9df', fontSize: 64 }),
    label('why-quote', '“reduce the number and impact of incidents that occur”', { x: WHY.x + 90, y: WHY.y + 1060, width: 2300, height: 300 }, { backgroundColor: INK, foregroundColor: CORAL, fontFamily: DISPLAY, fontStyle: 'italic', fontWeight: 700, fontSize: 96 }),
    label('why-cite', 'NIST SP 800-61 Rev. 3 (2025), abstract', { x: WHY.x + 90, y: WHY.y + 1420, width: 2300, height: 60 }, { backgroundColor: INK, foregroundColor: '#aab0bb', fontFamily: MONO, fontSize: 44 }),
  )
  // The split: blaming questions turned into learning ones.
  out.push(
    kicker('split-kicker', 'Change the question', { x: SPLIT.x, y: SPLIT.y, width: 3000, height: 56 }),
    label('split-head', 'Ask what made it easy to happen.', { x: SPLIT.x, y: SPLIT.y + 80, width: 4000, height: 150 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 120 }),
    label('split-blame-k', 'Instead of', { x: SPLIT.x, y: SPLIT.y + 280, width: 1800, height: 60 }, { fontFamily: MONO, fontSize: 44, foregroundColor: MUTED, textTransform: 'uppercase', letterSpacing: 0.1 }),
    label('split-learn-k', 'Ask', { x: SPLIT.x + 2100, y: SPLIT.y + 280, width: 1800, height: 60 }, { fontFamily: MONO, fontSize: 44, foregroundColor: TEAL, textTransform: 'uppercase', letterSpacing: 0.1 }),
  )
  REFRAMES.forEach((r, k) => {
    const y = SPLIT.y + 380 + k * 560
    out.push(
      note(`re-${k + 1}-blame`, '', { x: SPLIT.x, y, width: 1900, height: 480 }, { backgroundColor: SAND, borderColor: CORAL, borderWidth: 4, borderStyle: 'dashed' }, 'roundedrectangle'),
      onSand(`re-${k + 1}-blame-text`, r.blame, { x: SPLIT.x + 60, y: y + 60, width: 1780, height: 360 }, { fontSize: 64, foregroundColor: MUTED, fontStyle: 'italic', textYAlign: 'middle' }),
      note(`re-${k + 1}-learn`, '', { x: SPLIT.x + 2100, y, width: 1900, height: 480 }, { backgroundColor: TEAL, borderWidth: 0 }, 'roundedrectangle'),
      label(`re-${k + 1}-learn-text`, r.learn, { x: SPLIT.x + 2160, y: y + 60, width: 1780, height: 360 }, { backgroundColor: TEAL, foregroundColor: '#ffffff', fontWeight: 700, fontSize: 64, textYAlign: 'middle' }),
    )
  })
  // The meeting.
  out.push(
    kicker('meet-kicker', 'The meeting, 60 minutes', { x: MEET.x, y: MEET.y, width: 3000, height: 56 }),
    label('meet-head', 'Five steps.', { x: MEET.x, y: MEET.y + 80, width: 3800, height: 150 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 120 }),
  )
  MEETING.forEach((m, k) => {
    const y = MEET.y + 300 + k * 400
    out.push(
      note(`meet-${k + 1}`, '', { x: MEET.x, y, width: 3800, height: 340 }, { backgroundColor: CARD, borderColor: k === 0 ? CORAL : '#d9cfbd', borderWidth: k === 0 ? 8 : 3, elevation: 'e2' }, 'roundedrectangle'),
      onCard(`meet-${k + 1}-n`, String(k + 1), { x: MEET.x + 60, y: y + 40, width: 220, height: 260 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 210, foregroundColor: CORAL }),
      onCard(`meet-${k + 1}-name`, m.name, { x: MEET.x + 320, y: y + 50, width: 3400, height: 100 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 80 }),
      onCard(`meet-${k + 1}-says`, m.says, { x: MEET.x + 320, y: y + 160, width: 3400, height: 140 }, { fontSize: 56, foregroundColor: MUTED }),
    )
  })
  // The write-up template.
  out.push(
    kicker('tpl-kicker', 'The write-up', { x: TPL.x, y: TPL.y, width: 3000, height: 56 }),
    label('tpl-head', 'Seven cards, one page.', { x: TPL.x, y: TPL.y + 80, width: 4000, height: 150 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 120 }),
  )
  TEMPLATE.forEach((t, k) => {
    const x = TPL.x + (k % 4) * 1000
    const y = TPL.y + 300 + Math.floor(k / 4) * 820
    out.push(
      note(`tpl-${k + 1}`, '', { x, y, width: 940, height: 760 }, { backgroundColor: CARD, borderColor: k === 3 ? CORAL : '#d9cfbd', borderWidth: k === 3 ? 8 : 3, elevation: 'e2', rotationAngle: [-2, 1, -1, 2, 1, -2, 1][k] }, 'rectangle'),
      onCard(`tpl-${k + 1}-name`, t.name, { x: x + 50, y: y + 60, width: 840, height: 200 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 72 }),
      onCard(`tpl-${k + 1}-says`, t.says, { x: x + 50, y: y + 300, width: 840, height: 380 }, { fontSize: 54, foregroundColor: MUTED }),
    )
  })
  // Action items: weak and strong.
  out.push(
    kicker('act-kicker', 'Action items', { x: ACT.x, y: ACT.y, width: 3000, height: 56 }),
    label('act-head', 'Change the system, not the advice.', { x: ACT.x, y: ACT.y + 80, width: 3800, height: 150 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 110 }),
    note('act-weak', '', { x: ACT.x, y: ACT.y + 300, width: 3800, height: 520 }, { backgroundColor: SAND, borderColor: CORAL, borderWidth: 4, borderStyle: 'dashed' }, 'roundedrectangle'),
    icon('act-weak-icon', 'cross', { x: ACT.x + 70, y: ACT.y + 380 }, { size: 120, color: CORAL }),
    onSand('act-weak-k', 'Weak', { x: ACT.x + 240, y: ACT.y + 370, width: 3400, height: 80 }, { fontFamily: MONO, fontSize: 48, foregroundColor: CORAL, textTransform: 'uppercase', letterSpacing: 0.1 }),
    onSand('act-weak-text', 'Be more careful with config changes. (No owner, no date, nothing changes.)', { x: ACT.x + 240, y: ACT.y + 470, width: 3460, height: 300 }, { fontSize: 64, foregroundColor: MUTED, fontStyle: 'italic' }),
    note('act-strong', '', { x: ACT.x, y: ACT.y + 900, width: 3800, height: 620 }, { backgroundColor: TEAL, borderWidth: 0 }, 'roundedrectangle'),
    icon('act-strong-icon', 'check', { x: ACT.x + 70, y: ACT.y + 990 }, { size: 120, color: '#ffffff' }),
    label('act-strong-k', 'Strong', { x: ACT.x + 240, y: ACT.y + 970, width: 3400, height: 80 }, { backgroundColor: TEAL, foregroundColor: '#ffffff', fontFamily: MONO, fontSize: 48, textTransform: 'uppercase', letterSpacing: 0.1 }),
    label('act-strong-text', 'Roll config out one region at a time, and stop on its own if errors pass 1%. Owner: platform team. Due: two weeks.', { x: ACT.x + 240, y: ACT.y + 1070, width: 3460, height: 400 }, { backgroundColor: TEAL, foregroundColor: '#ffffff', fontWeight: 700, fontSize: 64 }),
  )
  // Slatebox practice and the citation.
  out.push(
    note('tip', '', { x: CITE.x, y: CITE.y + 1700, width: 1300, height: 1000 }, { backgroundColor: SAND, borderColor: TEAL, borderWidth: 6 }, 'roundedrectangle'),
    kicker('tip-kicker', 'Slatebox practice', { x: CITE.x + 70, y: CITE.y + 1760, width: 1100, height: 56 }, SAND, TEAL),
    onSand('tip-text', 'Run the meeting on a slate: everyone adds what they saw to the timeline at once, and the write-up is already drawn when you finish.', { x: CITE.x + 70, y: CITE.y + 1850, width: 1160, height: 800 }, { fontSize: 58 }),
    note('cite-card', '', { x: CITE.x, y: CITE.y, width: CITE.width, height: 1500 }, { backgroundColor: INK, borderWidth: 0 }, 'roundedrectangle'),
    label('cite-kicker', 'Source', { x: CITE.x + 60, y: CITE.y + 60, width: 1100, height: 50 }, { backgroundColor: INK, foregroundColor: CORAL, fontFamily: MONO, fontSize: 38, textTransform: 'uppercase', letterSpacing: 0.12 }),
    label('cite-text', P10_ATTRIBUTION, { x: CITE.x + 60, y: CITE.y + 140, width: 1180, height: 420 }, { backgroundColor: INK, foregroundColor: PAPER, fontSize: 46 }),
    label('cite-standard', 'Not affiliated with or endorsed by NIST. The example incident is made up. Icons are Slatebox’s own glyphs.', { x: CITE.x + 60, y: CITE.y + 600, width: 1180, height: 260 }, { backgroundColor: INK, foregroundColor: '#c9cdd4', fontSize: 44 }),
    label('cite-more', 'Further reading (linked, not adapted): the Google SRE book, “Postmortem Culture”, sre.google/sre-book/postmortem-culture', { x: CITE.x + 60, y: CITE.y + 900, width: 1180, height: 380 }, { backgroundColor: INK, foregroundColor: '#c9cdd4', fontSize: 44 }),
    label('cite-url', 'csrc.nist.gov/pubs/sp/800/61/r3/final', { x: CITE.x + 60, y: CITE.y + 1340, width: 1180, height: 90 }, { backgroundColor: INK, foregroundColor: CORAL, fontFamily: MONO, fontSize: 44 }),
  )
  for (let k = 0; k < TIMELINE.length - 1; k += 1) out.push(line(`stop-${k + 1}-dot`, `stop-${k + 2}-dot`, { lineColor: CORAL, lineWidth: 24, showChildArrow: false }))
  for (let k = 0; k < MEETING.length - 1; k += 1) out.push(line(`meet-${k + 1}`, `meet-${k + 2}`, { lineColor: CORAL, lineWidth: 5 }))
  REFRAMES.forEach((_, k) => out.push(line(`re-${k + 1}-blame`, `re-${k + 1}-learn`, { lineColor: TEAL, lineWidth: 6 })))
  return out
}

const RIBBON_IDS = ['rb-kicker', ...TIMELINE.flatMap((_, k) => stopIds(k))]
const SPLIT_IDS = ['split-kicker', 'split-head', 'split-blame-k', 'split-learn-k', ...REFRAMES.flatMap((_, k) => reIds(k))]
const MEET_IDS = ['meet-kicker', 'meet-head', ...MEETING.flatMap((_, k) => meetIds(k))]
const TPL_IDS = ['tpl-kicker', 'tpl-head', ...TEMPLATE.flatMap((_, k) => tplIds(k))]
const ACT_IDS = ['act-kicker', 'act-head', 'act-weak', 'act-weak-icon', 'act-weak-k', 'act-weak-text', 'act-strong', 'act-strong-icon', 'act-strong-k', 'act-strong-text']

// As a presentation (told.mjs): the made-up outage as its error rate over 50 minutes, each blaming question turned into the one that
// helps, the five steps of the meeting, and a weak action beside a strong one.
const ERRORS = [[0, 0.2], [2, 0.2], [9, 9], [31, 9], [40, 0.2], [50, 0.2]] // minutes after 14:00, % of checkouts that failed (made up, as TIMELINE)
const SHORT_FIX = 'One region at a time. Stop by itself at 1% errors. Platform team, two weeks.'
function telling() {
  const b = board({ paper: PAPER, ink: INK, muted: MUTED, display: DISPLAY, body: BODY, mono: MONO }).at(0, 9200)
  const px = ([m, e]) => [m * 20, 500 - e * 50]
  const chart = (points, from, to) => {
    const area = [...points.map(px), [px(points.at(-1))[0], 510], [px(points[0])[0], 510]].map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join('') + 'Z'
    return b.over([b.shape('rectangle', 1000, 10, { fill: INK }), ...[]].map((one) => ({ ...one, y: 510 })).concat([
      { ...b.shape({ name: 'errors', d: area }, px(points.at(-1))[0], 510 - Math.min(...points.map((p) => px(p)[1])), { fill: CORAL }), y: Math.min(...points.map((p) => px(p)[1])) },
      { ...b.t(from, 44, { w: 300, face: MONO, weight: 700 }), y: 540 }, ...(to ? [{ ...b.t(to, 44, { w: 200, face: MONO, weight: 700, ax: 'right' }), x: Math.min(800, px(points.at(-1))[0] - 200), y: 540 }] : []),
    ]), { w: 1000, h: 620 })
  }
  b.place('cover', { l: [b.small('For teams that run things'), b.t('Blame the system, not the person', 180)], r: [b.icon('siren', 720, CORAL)], steps: [{ id: 'title', move: 'zoom', reason: 'context', kicker: 'Blameless', say: 'How a team turns an outage into fewer outages: the meeting, the questions and the write-up.' }] })
  b.place('ships', { l: [b.small('A made-up outage'), b.t('14:02', 330, { color: CORAL, gap: 20 }), b.t('A config change ships to every region at once', 70, { face: DISPLAY, weight: 800 })], r: [chart(ERRORS.slice(0, 2), '14:00')], steps: [{ id: 'change', move: 'push', reason: 'detail', kicker: '14:02', say: TIMELINE[0].what }] })
  b.place('climbs', { side: 'r', l: [b.t('14:09', 330, { color: CORAL, gap: 20 }), b.t('9% of checkouts fail', 100)], r: [chart(ERRORS.slice(0, 4), '14:00', '14:31')], steps: [{ id: 'errors', move: 'pan', reason: 'follow', roll: 3, kicker: '14:09', say: TIMELINE[1].what }] })
  b.place('back', { l: [b.t('14:40', 330, { color: TEAL, gap: 20 }), b.t('Rolled back, and healthy again', 100)], r: [chart(ERRORS, '14:00', '14:50')], steps: [{ id: 'healthy', move: 'pull', reason: 'arrive', kicker: '14:40', say: 'The team rolls the change back at 14:31. Nine minutes later checkout is healthy.' }] })
  REFRAMES.forEach((r, k) => b.place(`ask-${k + 1}`, {
    side: k % 2 ? 'r' : 'l', l: [b.card([b.small('Instead of', { on: SAND, w: 860 }), b.t(r.blame, 92, { w: 870, italic: true, color: MUTED, on: SAND, gap: 0 })], { fill: SAND, line: CORAL, border: 8 })],
    r: [b.card([b.small('Ask', { on: TEAL, color: '#ffffff', w: 860 }), b.t(r.learn, 92, { w: 870, color: '#ffffff', on: TEAL, gap: 0 })], { fill: TEAL, beat: 2 })],
    steps: [{ id: `blame-${k + 1}`, move: k === 1 ? 'zoom' : 'pan', reason: 'compare', kicker: 'Instead of', say: r.blame }, { id: `learn-${k + 1}`, move: 'pull', reason: 'compare', kicker: 'Ask', say: r.learn }],
  }))
  MEETING.forEach((m, k) => b.place(`step-${k + 1}`, {
    side: k % 2 ? 'r' : 'l', l: [b.t(String(k + 1), 480, { w: 300, color: CORAL })], r: [b.t(m.name, 140), b.t(m.says, 62, { color: MUTED })], gap: 60,
    steps: [{ id: `meeting-${k + 1}`, move: ['push', 'pan', 'zoom', 'pan', 'zoom'][k], reason: 'follow', roll: k === 2 ? -3 : 0, kicker: `Step ${k + 1} of 5`, say: m.says }],
  }))
  const slip = (t, k) => b.over([b.shape('rectangle', 480, 190, { fill: CARD, style: { borderColor: '#d9cfbd', borderWidth: 3, elevation: 'e2', rotationAngle: [-2, 1, 1, -1, -1, 2, 0][k] } }), { ...b.t(t.name, 48, { w: 420, face: DISPLAY, weight: 800, on: CARD }), x: 34, y: t.name.length > 16 ? 34 : 62 }])
  b.place('writeup', { l: [b.small('The write-up'), b.t('Seven cards, one page', 170)], r: [0, 2, 4].map((k) => b.row([slip(TEMPLATE[k], k), slip(TEMPLATE[k + 1], k + 1)], { gap: 40 })).concat([slip(TEMPLATE[6], 6)]), steps: [{ id: 'template', move: 'pull', reason: 'context', kicker: 'The write-up', say: 'Seven cards, one page. Publish it widely, so other teams learn without the outage.' }] })
  b.place('action', { l: [b.icon('cross', 130, CORAL), b.t('“Be more careful with config changes.”', 100, { italic: true, color: MUTED }), b.small('No owner. No date.')], r: [b.card([b.icon('check', 130, '#ffffff'), b.t(SHORT_FIX, 72, { w: 870, face: DISPLAY, weight: 800, color: '#ffffff', on: TEAL, gap: 0 })], { fill: TEAL, beat: 2 })], steps: [{ id: 'weak', move: 'push', reason: 'compare', kicker: 'A weak action', say: 'Be more careful with config changes. No owner, no date, nothing changes.' }, { id: 'strong', move: 'pull', reason: 'compare', kicker: 'A strong one', say: SHORT_FIX }] })
  b.close('sources', 'Change the system, not the person.', 'Source: NIST SP 800-61 Rev. 3 (2025). Not endorsed by NIST. The outage is made up.', { id: 'citation', move: 'pan' })
  return [b, ['title', 'change', 'errors', 'healthy', ...REFRAMES.flatMap((_, k) => [`blame-${k + 1}`, `learn-${k + 1}`]), ...MEETING.map((_, k) => `meeting-${k + 1}`), 'template', 'weak', 'strong', 'citation']]
}

export const P10_POSTMORTEM = Object.freeze({
  build: told(() => P10_POSTMORTEM, telling),
  slug: 'running-a-blameless-postmortem',
  title: 'Running a blameless postmortem',
  summary: 'Turn an outage into fewer outages: an example timeline, blaming questions turned into learning ones, a five-step meeting and a one-page write-up.',
  description: 'A 9-minute newsroom wall for engineering, support and operations teams: a made-up checkout outage as a timeline ribbon, why lessons learned matter (NIST SP 800-61 Rev. 3 feeds them into Improvement), three blaming questions turned into learning ones, a five-step, 60-minute meeting, a seven-card write-up template, and weak versus strong action items. The practice is Slatebox’s; it draws on NIST SP 800-61 Rev. 3 and is not endorsed by NIST.',
  topic: 'engineering',
  tags: Object.freeze(['postmortem', 'incident review', 'retrospective', 'on-call', 'sre', 'blameless']),
  minutes: 9,
  background: { color: PAPER, glows: [{ x: 3000, y: -200, radius: 2400, color: CORAL, opacity: 0.06 }, { x: 8400, y: -400, radius: 1600, color: TEAL, opacity: 0.05 }], grain: { opacity: 0.04 } },
  motionStyle: 'editorial',
  ops,
  steps: Object.freeze([
    { id: 'wall', move: 'overview', reason: 'context', focus: ['t-kicker', 't-title', 'why', 'stop-6-what', 're-3-learn', 'meet-5', 'tpl-7', 'act-strong', 'cite-card', 'tip'], lit: 'all', fill: 0.94, kicker: 'The wall', narrative: 'A blameless postmortem: blame the system, not the person, and the next outage gets less likely.', phoneFocus: ['t-title', 't-sub'] },
    { id: 'incident', move: 'pan', reason: 'context', focus: ['stop-1', 'stop-1-what', 'stop-3', 'stop-3-what'], lit: [...RIBBON_IDS], fill: 0.9, kicker: 'An outage', narrative: 'An example, made up for this presentation: a config change ships to every region at once, and checkout errors climb.', phoneFocus: ['stop-1-at', 'stop-1-what', 'stop-2-what'] },
    { id: 'recover', move: 'pan', reason: 'follow', roll: 2, focus: ['stop-4', 'stop-4-what', 'stop-6', 'stop-6-what'], lit: [...RIBBON_IDS], own: [...stopIds(5)], fill: 0.9, kicker: 'Recovery', narrative: 'The team rolls back and checkout recovers in 38 minutes. The next day, the postmortem.', phoneFocus: ['stop-5-at', 'stop-5-what', 'stop-6-what'] },
    { id: 'why', move: 'push', reason: 'detail', deep: true, focus: ['why'], lit: ['why', 'why-kicker', 'why-head', 'why-says', 'why-quote', 'why-cite'], own: ['why-quote', 'why-cite'], fill: 0.9, kicker: 'Why bother', narrative: 'NIST’s 2025 guide feeds lessons learned into Improvement, to reduce the number and impact of incidents.', phoneFocus: ['why-head', 'why-quote'] },
    { id: 'split', move: 'pull', reason: 'compare', focus: ['split-head', 're-1-blame', 're-3-learn'], lit: SPLIT_IDS, fill: 0.9, kicker: 'Change the question', narrative: 'Blaming questions make people hide what they saw. Learning questions find what made the mistake easy.', phoneFocus: ['re-1-blame', 're-1-learn'] },
    { id: 'reframe', move: 'zoom', reason: 'detail', focus: ['re-3-blame', 're-3-learn'], lit: reIds(2), own: ['re-3-learn', 're-3-learn-text'], fill: 0.9, kicker: 'Care is not a control', narrative: 'Not “be more careful”, but: how do we change the system so care is not the only guard?', phoneFocus: ['re-3-learn'] },
    { id: 'meeting', move: 'pan', reason: 'connect', roll: -2, focus: ['meet-head', ...MEETING.map((_, k) => `meet-${k + 1}`)], lit: MEET_IDS, fill: 0.9, kicker: 'The meeting', narrative: 'Five steps in an hour: set the frame, walk the timeline, find the factors, pick a few actions, share it.', phoneFocus: ['meet-1', 'meet-2'] },
    { id: 'frame', move: 'push', reason: 'detail', focus: ['meet-1'], lit: meetIds(0), fill: 0.88, kicker: 'Set the frame', narrative: 'Say it out loud at the start: we are here to learn, and nobody is in trouble.', phoneFocus: ['meet-1-name', 'meet-1-says'] },
    { id: 'factors', move: 'pan', reason: 'follow', focus: ['meet-2', 'meet-3', 'meet-4'], lit: [...meetIds(1), ...meetIds(2), ...meetIds(3)], own: [...meetIds(3)], fill: 0.9, kicker: 'Timeline, factors, actions', narrative: 'Facts in order, then several contributing factors, never one person, then a few actions with owners.', phoneFocus: ['meet-3'] },
    { id: 'template', move: 'pull', reason: 'context', focus: ['tpl-head', ...TEMPLATE.map((_, k) => `tpl-${k + 1}`)], lit: TPL_IDS, fill: 0.9, kicker: 'The write-up', narrative: 'Seven cards, one page: summary, impact, timeline, contributing factors, what went well, actions, lessons.', phoneFocus: ['tpl-1', 'tpl-4'] },
    { id: 'factor-card', move: 'zoom', reason: 'detail', roll: 2, focus: ['tpl-4'], lit: tplIds(3), fill: 0.86, kicker: 'Contributing factors', narrative: 'The heart of it: what made the outage possible, and what made it worse.', phoneFocus: ['tpl-4'] },
    { id: 'actions', move: 'pan', reason: 'compare', focus: ['act-head', 'act-weak', 'act-strong'], lit: ACT_IDS, own: ['act-strong', 'act-strong-icon', 'act-strong-k', 'act-strong-text'], fill: 0.9, kicker: 'Action items', narrative: 'A weak action asks people to try harder. A strong one changes the system, with an owner and a date.', phoneFocus: ['act-weak', 'act-strong'] },
    { id: 'tip', move: 'push', reason: 'connect', deep: true, focus: ['tip-kicker', 'tip-text'], lit: ['tip', 'tip-kicker', 'tip-text'], fill: 0.86, kicker: 'Slatebox practice', narrative: 'Run the meeting on a slate: everyone adds to the timeline at once, and the write-up is drawn when you finish.', phoneFocus: ['tip-text'] },
    { id: 'citation', move: 'pan', reason: 'arrive', focus: ['cite-card'], lit: ['cite-card', 'cite-kicker', 'cite-text', 'cite-standard', 'cite-more', 'cite-url'], fill: 0.9, kicker: 'Source', narrative: 'Draws on NIST SP 800-61 Rev. 3. The practice is Slatebox’s; not endorsed by NIST.', phoneFocus: ['cite-text', 'cite-standard'] },
  ]),
  attribution: Object.freeze({
    text: P10_ATTRIBUTION,
    license: 'Public domain in the US (NIST publication); this presentation: CC BY 4.0',
    licenseUrl: 'https://www.nist.gov/oism/copyrights',
    sources: P10_SOURCES,
    licenseRead: '2026-12-06',
    readBy: 'Slatebox (catalog wave 3 build: the SP 800-61 Rev. 3 publication page and abstract, read 2026-12-06)',
    mismatches: Object.freeze([]),
    excluded: Object.freeze(['any figure or table from SP 800-61 Rev. 3', 'the Google SRE book’s text (CC BY-NC-ND 4.0: linked only, nothing adapted)', 'real incidents or company names (the example is made up)']),
    linkOnly: Object.freeze(['https://sre.google/sre-book/postmortem-culture/']),
  }),
})
