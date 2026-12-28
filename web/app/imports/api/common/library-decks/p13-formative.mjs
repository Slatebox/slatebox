// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// P13. Where are they now? Formative assessment in 10 minutes (catalog wave 4, 2026-12-08, for teachers: the corpus
// audit found no item aimed at classroom teachers). A warm paper map: three questions drawn as a route (a flag, a pin,
// the road between), the five strategies as a row of cards, one hinge question whose wrong answers each name a
// misconception, comments against grades, an honest look at how big the effect is, and three moves for Monday. The camera
// rides the route, pulls back over the five cards, pushes deep into the hinge question, compares grades with comments
// and ends on a Slatebox tip (ask the hinge question as a phone poll) and the citation.
//
// Sources (read 2026-12-08): Black and Wiliam (1998), "Inside the Black Box", Phi Delta Kappan 80(2); Leahy, Lyon,
// Thompson and Wiliam (2005), "Classroom Assessment, Minute by Minute, Day by Day", Educational Leadership 63(3) (the
// five strategies, one short quoted phrase); Wiliam and Thompson (2007) (the three questions crossed with teacher,
// peer and learner); Butler (1988), British Journal of Educational Psychology 58 (comments against grades); Kingston and
// Nash (2011), Educational Measurement: Issues and Practice 30(4) (a smaller average effect). All copyrighted: findings
// in our own words with links, one short quoted phrase. The hinge question, its misconceptions and the Monday moves
// are ours.
import { icon, line, note } from './kit.mjs'
import { board, told } from './told.mjs'

const PAPER = '#fbf6ee'
const INK = '#1e2340'
const MUTED = '#5c6178'
const INDIGO = '#3d4ed8'
const TOMATO = '#e5533d'
const LEAF = '#2e8b57'
const SAND = '#efe5d4'
const CARD = '#ffffff'
const DISPLAY = 'Space Grotesk'
const BODY = 'Inter'
const MONO = 'IBM Plex Mono'
const FACTS = 'All rights reserved by the publisher (facts only, no text adapted)'

export const P13_SOURCES = Object.freeze([
  { title: 'Inside the Black Box: Raising Standards Through Classroom Assessment', author: 'Paul Black and Dylan Wiliam', date: '1998 (reprinted in Phi Delta Kappan 92(1), 2010)', url: 'https://doi.org/10.1177/003172171009200119', license: FACTS, licenseUrl: 'https://doi.org/10.1177/003172171009200119' },
  { title: 'Classroom Assessment, Minute by Minute, Day by Day', author: 'Siobhan Leahy, Christine Lyon, Marnie Thompson and Dylan Wiliam', date: '2005', url: 'https://www.ascd.org/el/articles/classroom-assessment-minute-by-minute-day-by-day', license: 'All rights reserved by the publisher (facts only, no text adapted; one short quoted phrase)', licenseUrl: 'https://www.ascd.org/el/articles/classroom-assessment-minute-by-minute-day-by-day' },
  { title: 'Integrating assessment with learning: What will it take to make it work?', author: 'Dylan Wiliam and Marnie Thompson', date: '2007', url: 'https://www.dylanwiliam.org', license: FACTS, licenseUrl: 'https://www.dylanwiliam.org' },
  { title: 'Enhancing and undermining intrinsic motivation: The effects of task-involving and ego-involving evaluation on interest and performance', author: 'Ruth Butler', date: '1988', url: 'https://doi.org/10.1111/j.2044-8279.1988.tb00874.x', license: FACTS, licenseUrl: 'https://doi.org/10.1111/j.2044-8279.1988.tb00874.x' },
  { title: 'Formative assessment: A meta-analysis and a call for research', author: 'Neal Kingston and Brooke Nash', date: '2011', url: 'https://doi.org/10.1111/j.1745-3992.2011.00220.x', license: FACTS, licenseUrl: 'https://doi.org/10.1111/j.1745-3992.2011.00220.x' },
])

export const P13_ATTRIBUTION = 'Draws on Black and Wiliam (1998), “Inside the Black Box”; Leahy, Lyon, Thompson and Wiliam (2005), Educational Leadership 63(3); Wiliam and Thompson (2007); Butler (1988), British Journal of Educational Psychology 58; and Kingston and Nash (2011), Educational Measurement: Issues and Practice 30(4). Findings reported in our own words. The hinge question, its misconceptions and the Monday moves are Slatebox practice.'

/** The three questions (Wiliam and Thompson 2007), in our words. */
export const QUESTIONS = Object.freeze([
  { key: 'going', icon: 'flag', name: 'Where are they going?', says: 'What this lesson is for, and what good work looks like.' },
  { key: 'now', icon: 'pin', name: 'Where are they now?', says: 'Evidence from every student, not the three hands that go up.' },
  { key: 'next', icon: 'pointer', name: 'How do they get there?', says: 'Feedback and a next step they can act on today.' },
])

/** The five strategies (Leahy et al. 2005; Wiliam and Thompson 2007), in our words, each with one technique of ours. */
export const STRATEGIES = Object.freeze([
  { n: '1', name: 'Share the goal', says: 'Make the learning goal and what success looks like clear.', tryIt: 'Show a strong and a weak answer. Ask what makes the difference.' },
  { n: '2', name: 'Find the evidence', says: 'Ask questions and set tasks that show what every student thinks.', tryIt: 'A hinge question mid-lesson, everyone answers at once.' },
  { n: '3', name: 'Feed forward', says: 'Feedback that tells a student what to do next, not just how they did.', tryIt: 'A comment with one next step, and class time to act on it.' },
  { n: '4', name: 'Use the peers', says: 'Students as learning resources for one another.', tryIt: 'Pairs check each other’s work against the success criteria.' },
  { n: '5', name: 'Own it', says: 'Students as owners of their own learning.', tryIt: 'Exit ticket: rate your own confidence, then answer one question.' },
])

/** The hinge question (ours): each wrong answer names a different misconception, so the split of letters says what to
 * reteach. The right answer is neither the longest, the shortest nor the one with the biggest digit (the three wrong
 * rules each land on their own letter). */
export const HINGE = Object.freeze([
  { key: 'a', at: 'A', value: '0.457', right: false, why: 'Longer is larger: read as whole numbers, 457 wins.' },
  { key: 'b', at: 'B', value: '0.6', right: false, why: 'Shorter is larger: tenths sound bigger than hundredths.' },
  { key: 'c', at: 'C', value: '0.75', right: true, why: 'Right: 7 tenths beats 6 tenths and 4 tenths.' },
  { key: 'd', at: 'D', value: '0.09', right: false, why: 'The biggest digit wins.' },
])

/** Three moves for Monday (Slatebox practice). */
export const MONDAY = Object.freeze([
  { key: 'cards', icon: 'cards', name: 'Everyone answers', says: 'Mini whiteboards or A to D cards, held up together. No hands up.' },
  { key: 'hinge', icon: 'pin', name: 'One hinge question', says: 'Write it before the lesson, at the point where you decide to move on or reteach.' },
  { key: 'comment', icon: 'chat', name: 'Comment first', says: 'Return work with one next step and no grade, and give 10 minutes to act on it.' },
])

const label = (id, text, box, style = {}) => note(id, text, box, { backgroundColor: PAPER, opacity: 0, foregroundColor: INK, fontFamily: BODY, fontSize: 48, textXAlign: 'left', textYAlign: 'top', ...style })
const on = (fill) => (id, text, box, style = {}) => label(id, text, box, { backgroundColor: fill, ...style })
const onCard = on(CARD)
const onSand = on(SAND)
const onInk = on(INK)
const kicker = (id, text, box, fill = PAPER, color = TOMATO) => label(id, text, box, { backgroundColor: fill, fontFamily: MONO, fontSize: 40, foregroundColor: color, textTransform: 'uppercase', letterSpacing: 0.14 })
const card = (id, box, style = {}) => note(id, '', box, { backgroundColor: CARD, borderColor: INK, borderWidth: 4, ...style }, 'roundedrectangle')

const ROUTE = { x: 0, y: 0 }
const FIVE = { x: 0, y: 2500 }
const HINGEAT = { x: 6200, y: 0 }
const GRADES = { x: 6200, y: 2500 }
const EVID = { x: 0, y: 5400 }
const MON = { x: 3500, y: 5400 }
const TIP = { x: 6200, y: 5400 }
const CITE = { x: 10000, y: 0, width: 1400 }

export const qIds = (q) => [`q-${q.key}`, `q-${q.key}-face`, `q-${q.key}-icon`, `q-${q.key}-name`, `q-${q.key}-says`]
export const sIds = (k) => [`s-${k + 1}`, `s-${k + 1}-n`, `s-${k + 1}-name`, `s-${k + 1}-says`, `s-${k + 1}-try`, `s-${k + 1}-try-text`]
const hIds = (h) => [`h-${h.key}`, `h-${h.key}-at`, `h-${h.key}-value`, `h-${h.key}-why`]
const mIds = (m) => [`m-${m.key}`, `m-${m.key}-icon`, `m-${m.key}-name`, `m-${m.key}-says`]

function ops() {
  const out = []
  out.push(
    kicker('t-kicker', 'Formative assessment, for teachers', { x: 0, y: -1700, width: 3600, height: 56 }),
    label('t-title', 'Where are they now?', { x: 0, y: -1640, width: 4800, height: 280 }, { fontFamily: DISPLAY, fontWeight: 700, fontSize: 220, letterSpacing: -0.02 }),
    label('t-sub', 'Check what every student thinks during the lesson, then change what you teach next. In 10 minutes, with five strategies and one question you can write tonight.', { x: 0, y: -1330, width: 4800, height: 220 }, { fontSize: 60, foregroundColor: MUTED }),
    note('t-band', '', { x: 0, y: -1020, width: 4800, height: 600 }, { backgroundColor: INK, borderWidth: 0 }, 'roundedrectangle'),
    onInk('t-big', 'Assessment for learning: the check happens while there is still time to teach.', { x: 90, y: -950, width: 4620, height: 460 }, { fontFamily: DISPLAY, fontWeight: 700, fontSize: 104, foregroundColor: PAPER, textYAlign: 'middle' }),
  )
  // The route: three questions.
  out.push(
    kicker('route-kicker', 'Three questions', { x: ROUTE.x, y: ROUTE.y, width: 3000, height: 56 }),
    label('route-head', 'Every lesson answers three questions about every student.', { x: ROUTE.x, y: ROUTE.y + 80, width: 4800, height: 150 }, { fontFamily: DISPLAY, fontWeight: 700, fontSize: 110 }),
  )
  QUESTIONS.forEach((q, k) => {
    const x = ROUTE.x + k * 1950
    const y = ROUTE.y + 400 + (k === 1 ? 260 : 0)
    out.push(
      note(`q-${q.key}`, '', { x: x + 100, y: y + 100, width: 1400, height: 1400 }, { backgroundColor: INDIGO, borderWidth: 0 }, 'ellipse'),
      note(`q-${q.key}-face`, '', { x: x + 150, y: y + 150, width: 1300, height: 1300 }, { backgroundColor: k === 1 ? INDIGO : CARD, borderWidth: 0 }, 'ellipse'),
      icon(`q-${q.key}-icon`, q.icon, { x: x + 710, y: y + 170 }, { size: 180, color: k === 1 ? PAPER : TOMATO }),
      label(`q-${q.key}-name`, q.name, { x: x + 200, y: y + 430, width: 1200, height: 300 }, { backgroundColor: k === 1 ? INDIGO : CARD, fontFamily: DISPLAY, fontWeight: 700, fontSize: 96, textXAlign: 'middle', foregroundColor: k === 1 ? PAPER : INK }),
      label(`q-${q.key}-says`, q.says, { x: x + 240, y: y + 780, width: 1120, height: 460 }, { backgroundColor: k === 1 ? INDIGO : CARD, fontSize: 62, textXAlign: 'middle', foregroundColor: k === 1 ? PAPER : MUTED }),
    )
  })
  out.push(label('route-cite', 'The three questions, after Wiliam and Thompson (2007). Teacher, peers and the student each help answer them.', { x: ROUTE.x, y: ROUTE.y + 2310, width: 4800, height: 80 }, { fontFamily: MONO, fontSize: 40, foregroundColor: MUTED }))
  // The five strategies.
  out.push(
    kicker('five-kicker', 'Five strategies', { x: FIVE.x, y: FIVE.y, width: 3000, height: 56 }),
    label('five-head', 'Five strategies, one idea: use the evidence to change the teaching.', { x: FIVE.x, y: FIVE.y + 80, width: 4800, height: 150 }, { fontFamily: DISPLAY, fontWeight: 700, fontSize: 100 }),
  )
  STRATEGIES.forEach((s, k) => {
    const x = FIVE.x + k * 1130
    const y = FIVE.y + 330
    const hot = k === 2
    out.push(
      card(`s-${k + 1}`, { x, y, width: 1070, height: 1500 }, { borderColor: hot ? TOMATO : INK, borderWidth: hot ? 8 : 4 }),
      onCard(`s-${k + 1}-n`, s.n, { x: x + 60, y: y + 40, width: 300, height: 260 }, { fontFamily: DISPLAY, fontWeight: 700, fontSize: 200, foregroundColor: hot ? TOMATO : INDIGO }),
      onCard(`s-${k + 1}-name`, s.name, { x: x + 60, y: y + 300, width: 950, height: 220 }, { fontFamily: DISPLAY, fontWeight: 700, fontSize: 84 }),
      onCard(`s-${k + 1}-says`, s.says, { x: x + 60, y: y + 540, width: 950, height: 400 }, { fontSize: 56, foregroundColor: MUTED }),
      note(`s-${k + 1}-try`, '', { x: x + 40, y: y + 960, width: 990, height: 500 }, { backgroundColor: SAND, borderWidth: 0 }, 'roundedrectangle'),
      onSand(`s-${k + 1}-try-text`, `Try: ${s.tryIt}`, { x: x + 80, y: y + 1000, width: 910, height: 420 }, { fontSize: 58, fontWeight: 700 }),
    )
  })
  out.push(
    label('fb-quote', '“Providing feedback that moves learners forward”', { x: FIVE.x + 1200, y: FIVE.y + 2060, width: 4400, height: 130 }, { fontFamily: DISPLAY, fontStyle: 'italic', fontWeight: 700, fontSize: 80, foregroundColor: TOMATO }),
    label('fb-cite', 'Strategy 3 in Leahy, Lyon, Thompson and Wiliam (2005)', { x: FIVE.x + 1200, y: FIVE.y + 2200, width: 4400, height: 60 }, { fontFamily: MONO, fontSize: 40, foregroundColor: MUTED }),
  )
  // The hinge question.
  out.push(
    note('hinge', '', { x: HINGEAT.x, y: HINGEAT.y, width: 3400, height: 2200 }, { backgroundColor: INK, borderWidth: 0 }, 'roundedrectangle'),
    kicker('hinge-kicker', 'A hinge question', { x: HINGEAT.x + 90, y: HINGEAT.y + 80, width: 3000, height: 56 }, INK, '#ffb199'),
    onInk('hinge-q', 'Which number is the largest?', { x: HINGEAT.x + 90, y: HINGEAT.y + 170, width: 3200, height: 150 }, { fontFamily: DISPLAY, fontWeight: 700, fontSize: 116, foregroundColor: PAPER }),
    onInk('hinge-says', 'Every student answers at once. In under a minute you know who is ready, and each wrong answer tells you why.', { x: HINGEAT.x + 90, y: HINGEAT.y + 360, width: 3200, height: 220 }, { fontSize: 54, foregroundColor: '#c9cce0' }),
  )
  HINGE.forEach((h, k) => {
    const x = HINGEAT.x + 90 + (k % 2) * 1630
    const y = HINGEAT.y + 660 + Math.floor(k / 2) * 740
    const fill = h.right ? LEAF : '#2b3157'
    out.push(
      note(`h-${h.key}`, '', { x, y, width: 1570, height: 680 }, { backgroundColor: fill, borderColor: h.right ? LEAF : '#6f76a8', borderWidth: 4 }, 'roundedrectangle'),
      label(`h-${h.key}-at`, h.at, { x: x + 50, y: y + 40, width: 200, height: 190 }, { backgroundColor: fill, fontFamily: DISPLAY, fontWeight: 700, fontSize: 140, foregroundColor: h.right ? PAPER : '#ffb199' }),
      label(`h-${h.key}-value`, h.value, { x: x + 300, y: y + 40, width: 1220, height: 190 }, { backgroundColor: fill, fontFamily: MONO, fontWeight: 700, fontSize: 140, foregroundColor: PAPER }),
      label(`h-${h.key}-why`, h.why, { x: x + 50, y: y + 300, width: 1470, height: 320 }, { backgroundColor: fill, fontSize: 56, foregroundColor: PAPER, fontWeight: h.right ? 700 : 400 }),
    )
  })
  // Comments against grades.
  out.push(
    kicker('gr-kicker', 'Grades or comments?', { x: GRADES.x, y: GRADES.y, width: 3000, height: 56 }),
    label('gr-head', 'A grade ends the thinking. A comment starts it.', { x: GRADES.x, y: GRADES.y + 80, width: 3400, height: 260 }, { fontFamily: DISPLAY, fontWeight: 700, fontSize: 104 }),
  )
  const GR = [
    { key: 'grade', name: 'Grade only', mark: 'B+', says: 'Students compare scores. Later work no better.', color: TOMATO },
    { key: 'both', name: 'Grade and comment', mark: 'B+ …', says: 'The grade wins attention. No better than a grade alone.', color: TOMATO },
    { key: 'comment', name: 'Comment only', mark: 'Next:', says: 'Better later work, and interest held up.', color: LEAF },
  ]
  GR.forEach((g, k) => {
    const y = GRADES.y + 420 + k * 560
    out.push(
      card(`gr-${g.key}`, { x: GRADES.x, y, width: 3400, height: 500 }, { borderColor: g.color, borderWidth: k === 2 ? 8 : 4 }),
      icon(`gr-${g.key}-icon`, k === 2 ? 'check' : 'cross', { x: GRADES.x + 60, y: y + 150 }, { size: 180, color: g.color }),
      onCard(`gr-${g.key}-name`, g.name, { x: GRADES.x + 320, y: y + 60, width: 1900, height: 110 }, { fontFamily: DISPLAY, fontWeight: 700, fontSize: 80 }),
      onCard(`gr-${g.key}-says`, g.says, { x: GRADES.x + 320, y: y + 200, width: 2300, height: 240 }, { fontSize: 54, foregroundColor: MUTED }),
      onCard(`gr-${g.key}-mark`, g.mark, { x: GRADES.x + 2660, y: y + 130, width: 680, height: 220 }, { fontFamily: DISPLAY, fontWeight: 700, fontSize: 150, foregroundColor: g.color, textXAlign: 'right' }),
    )
  })
  out.push(label('gr-cite', 'Butler (1988): school students given comments, grades, or both on their work.', { x: GRADES.x, y: GRADES.y + 2100, width: 3400, height: 140 }, { fontFamily: MONO, fontSize: 40, foregroundColor: MUTED }))
  // How big is the effect? An honest compare.
  out.push(
    card('ev', { x: EVID.x, y: EVID.y, width: 3200, height: 1900 }, { backgroundColor: SAND, borderWidth: 0 }),
    kicker('ev-kicker', 'How big is the effect?', { x: EVID.x + 90, y: EVID.y + 80, width: 2800, height: 56 }, SAND),
    onSand('ev-head', 'Real, and smaller than the legend.', { x: EVID.x + 90, y: EVID.y + 170, width: 3000, height: 150 }, { fontFamily: DISPLAY, fontWeight: 700, fontSize: 96 }),
    onSand('ev-old-n', '0.4 to 0.7', { x: EVID.x + 90, y: EVID.y + 420, width: 1500, height: 200 }, { fontFamily: DISPLAY, fontWeight: 700, fontSize: 150, foregroundColor: MUTED }),
    onSand('ev-old', 'The range often quoted from Black and Wiliam’s 1998 review.', { x: EVID.x + 90, y: EVID.y + 640, width: 1400, height: 400 }, { fontSize: 52 }),
    onSand('ev-new-n', 'About 0.2', { x: EVID.x + 1650, y: EVID.y + 420, width: 1450, height: 200 }, { fontFamily: DISPLAY, fontWeight: 700, fontSize: 150, foregroundColor: INDIGO }),
    onSand('ev-new', 'Kingston and Nash’s 2011 meta-analysis of stricter studies.', { x: EVID.x + 1650, y: EVID.y + 640, width: 1400, height: 400 }, { fontSize: 52 }),
    onSand('ev-says', 'Effect sizes in standard deviations. Even the smaller estimate is worth having for a habit that costs no money. How well it is done matters most.', { x: EVID.x + 90, y: EVID.y + 1150, width: 3000, height: 600 }, { fontSize: 56, fontWeight: 700 }),
  )
  // Monday.
  out.push(
    kicker('mon-kicker', 'Three moves for Monday', { x: MON.x, y: MON.y, width: 2400, height: 56 }),
  )
  MONDAY.forEach((m, k) => {
    const y = MON.y + 100 + k * 620
    out.push(
      card(`m-${m.key}`, { x: MON.x, y, width: 2500, height: 570 }, { borderColor: INDIGO, borderWidth: k === 1 ? 8 : 4 }),
      icon(`m-${m.key}-icon`, m.icon, { x: MON.x + 60, y: y + 60 }, { size: 140, color: INDIGO }),
      onCard(`m-${m.key}-name`, m.name, { x: MON.x + 250, y: y + 60, width: 2180, height: 120 }, { fontFamily: DISPLAY, fontWeight: 700, fontSize: 84 }),
      onCard(`m-${m.key}-says`, m.says, { x: MON.x + 250, y: y + 210, width: 2180, height: 320 }, { fontSize: 54, foregroundColor: MUTED }),
    )
  })
  // The Slatebox tip and the citation.
  out.push(
    card('tip', { x: TIP.x, y: TIP.y, width: 2400, height: 1900 }, { borderColor: TOMATO, borderWidth: 8 }),
    icon('tip-icon', 'smartphone', { x: TIP.x + 90, y: TIP.y + 90 }, { size: 180, color: TOMATO }),
    kicker('tip-kicker', 'Slatebox tip', { x: TIP.x + 290, y: TIP.y + 110, width: 2000, height: 56 }, CARD),
    onCard('tip-text', 'Open a copy, present it with Join by phone, and make the hinge question a poll. The class answers from their phones, and the split of A, B, C and D lands on the slate for you to act on.', { x: TIP.x + 90, y: TIP.y + 360, width: 2220, height: 1400 }, { fontSize: 64 }),
    note('cite-card', '', { x: CITE.x, y: CITE.y, width: CITE.width, height: 2200 }, { backgroundColor: INK, borderWidth: 0 }, 'roundedrectangle'),
    label('cite-kicker', 'Sources', { x: CITE.x + 60, y: CITE.y + 50, width: 1200, height: 50 }, { backgroundColor: INK, fontFamily: MONO, fontSize: 36, foregroundColor: '#ffb199', textTransform: 'uppercase', letterSpacing: 0.12 }),
    label('cite-text', P13_ATTRIBUTION, { x: CITE.x + 60, y: CITE.y + 120, width: 1280, height: 1300 }, { backgroundColor: INK, foregroundColor: PAPER, fontSize: 40 }),
    label('cite-standard', 'Not affiliated with or endorsed by the authors or publishers. No figure, table or text from the sources; the map, cards and icons are drawn by Slatebox. Some icons from Noun Project (public domain).', { x: CITE.x + 60, y: CITE.y + 1480, width: 1280, height: 420 }, { backgroundColor: INK, foregroundColor: '#c9cce0', fontSize: 36 }),
    label('cite-url', 'dylanwiliam.org', { x: CITE.x + 60, y: CITE.y + 2000, width: 1280, height: 80 }, { backgroundColor: INK, fontFamily: MONO, fontSize: 44, foregroundColor: '#ffb199' }),
  )
  // The route's road and the strategies' order.
  out.push(line('q-going', 'q-now', { lineColor: TOMATO, lineWidth: 10, lineType: 'bezier' }), line('q-now', 'q-next', { lineColor: TOMATO, lineWidth: 10, lineType: 'bezier' }))
  return out
}

const ROUTE_IDS = ['route-kicker', 'route-head', 'route-cite', ...QUESTIONS.flatMap(qIds)]
const FIVE_IDS = ['five-kicker', 'five-head', 'fb-quote', 'fb-cite', ...STRATEGIES.flatMap((_, k) => sIds(k))]
const HINGE_IDS = ['hinge', 'hinge-kicker', 'hinge-q', 'hinge-says', ...HINGE.flatMap(hIds)]
const grIds = (key) => [`gr-${key}`, `gr-${key}-icon`, `gr-${key}-name`, `gr-${key}-says`, `gr-${key}-mark`]
const GR_IDS = ['gr-kicker', 'gr-head', 'gr-cite', ...['grade', 'both', 'comment'].flatMap(grIds)]
const EV_IDS = ['ev', 'ev-kicker', 'ev-head', 'ev-old-n', 'ev-old', 'ev-new-n', 'ev-new', 'ev-says']
const MON_IDS = ['mon-kicker', ...MONDAY.flatMap(mIds)]

// As a presentation (told.mjs): it opens with the hinge question and lets the room answer before it says which letter is right; then what
// each wrong letter tells you, the five strategies, and a grade beside a comment.
const SLIPS = { a: 'Longer looks larger', b: 'Shorter looks larger', d: 'The biggest digit wins' }
function telling() {
  const b = board({ paper: PAPER, ink: INK, muted: MUTED, display: DISPLAY, displayWeight: 700, body: BODY, mono: MONO }).at(0, 13200)
  const answer = (h, { fill = CARD, color = INK, edge = INDIGO, size = 480 } = {}) => b.over([b.shape('roundedrectangle', size, 300, { fill, style: { borderColor: edge, borderWidth: 8 } }), { ...b.t(h.at, 54, { w: 80, face: DISPLAY, weight: 700, color: fill === CARD ? INDIGO : color, on: fill }), x: 32, y: 14 }, { ...b.t(h.value, 130, { w: size - 60, color, on: fill, ax: 'middle' }), x: 20, y: 96 }])
  b.place('cover', { l: [b.small('Formative assessment, for teachers'), b.t('Where are they now?', 210)], r: [b.icon('pin', 700, TOMATO)], steps: [{ id: 'title', move: 'zoom', reason: 'context', kicker: 'Where are they now?', say: 'Find out where every student is, while there is still time to teach.' }] })
  b.place('hinge-ask', { l: [b.small('Everyone answers at once', { color: INDIGO }), b.t('Which number is the largest?', 160)], r: [b.row([answer(HINGE[0]), answer(HINGE[1])]), b.row([answer(HINGE[2]), answer(HINGE[3])])], steps: [{ id: 'hinge', move: 'push', reason: 'detail', ms: 8600, kicker: 'Your turn', say: 'Which number is the largest? Hold up a letter before it goes on.' }] })
  b.place('hinge-right', { side: 'r', l: [b.t('C', 480, { w: 420, color: LEAF, gap: 0 })], r: [answer(HINGE[2], { fill: LEAF, color: '#ffffff', edge: LEAF, size: 1000 }), b.t('7 tenths beats 6 tenths and 4 tenths', 72, { face: DISPLAY, weight: 700 })], gap: 40, steps: [{ id: 'right', move: 'zoom', reason: 'arrive', kicker: 'It is C', say: HINGE[2].why }] })
  b.place('hinge-wrong', { l: [b.t('Each wrong letter says what to reteach', 130)], r: ['a', 'b', 'd'].map((key) => { const h = HINGE.find((one) => one.key === key); return b.row([b.shape('ellipse', 220, 220, { fill: TOMATO, words: h.at, style: { foregroundColor: '#ffffff', fontFamily: DISPLAY, fontWeight: 700, fontSize: 110, textXAlign: 'middle', textYAlign: 'middle' } }), b.t(SLIPS[key], 76, { w: 740, face: DISPLAY, weight: 700 })]) }), steps: [{ id: 'why', move: 'pan', reason: 'compare', roll: -2, kicker: 'What each answer says', say: 'A reads decimals as whole numbers; B thinks the shortest is biggest; D trusts the biggest digit.' }] })
  b.place('route', { side: 'r', l: [b.t('Three questions about every student', 130), b.small('After Wiliam and Thompson, 2007')], r: QUESTIONS.map((q, k) => b.row([b.icon(q.icon, 170, [INDIGO, TOMATO, LEAF][k]), b.t(q.name, 80, { w: 780 })], { gap: 50, after: 60 })), steps: [{ id: 'route', move: 'pull', reason: 'context', kicker: 'Three questions', say: 'Where is each student going, where are they now, and how do they get there?' }] })
  STRATEGIES.forEach((s, k) => { const color = [INDIGO, TOMATO, LEAF, INDIGO, TOMATO][k]; b.place(`strategy-${s.n}`, {
    side: k % 2 ? 'r' : 'l', l: [b.t(s.n, 400, { w: 340, color, gap: 0 }), b.t(s.name, 150)], r: [b.card([b.small('Try', { on: color, color: '#ffffff', w: 860 }), b.t(s.tryIt, 76, { w: 870, face: DISPLAY, weight: 700, on: color, color: '#ffffff', gap: 0 })], { fill: color })],
    steps: [{ id: `strategy-${s.n}`, move: k % 2 ? 'zoom' : 'pan', reason: 'follow', roll: k === 3 ? 3 : 0, kicker: `Strategy ${s.n}: ${s.name}`, say: s.says }],
  }) })
  const mark = (words, says, color, beat) => ({ ...b.row([b.over([b.shape('roundedrectangle', 330, 240, { fill: color }), { ...b.t(words, words.length > 5 ? 62 : 110, { w: 300, face: DISPLAY, weight: 700, color: '#ffffff', on: color, ax: 'middle' }), x: 12, y: words.length > 5 ? 38 : 48 }]), b.t(says, 70, { w: 620, face: DISPLAY, weight: 700 })], { gap: 50, after: 50 }), beat })
  b.place('grades', { l: [b.t('A grade ends the thinking. A comment starts it.', 124), b.small('Butler, 1988')], r: [mark('B+', 'Later work no better', TOMATO, 1), mark('B+ and a comment', 'No better either', TOMATO, 1), mark('Next: ...', 'Better later work', LEAF, 2)], steps: [{ id: 'grades', move: 'pan', reason: 'compare', kicker: 'Grades', say: 'In Butler’s 1988 study a grade, alone or with a comment, did nothing for later work.' }, { id: 'comments', move: 'pull', reason: 'compare', kicker: 'Comments', say: 'Comments alone led to better later work.' }] })
  const effect = (words, says, from, to, color, beat) => ({ ...b.over([{ ...b.t(words, 150, { w: 1000, color }), y: 0 }, { ...b.shape('rectangle', (to - from) * 1400, 60, { fill: color }), x: from * 1400, y: 200 }, { ...b.t(says, 52, { w: 1000, color: MUTED }), y: 285 }], { h: 420 }), beat })
  b.place('effect', { side: 'r', l: [b.t('Real, and smaller than the legend', 140)], r: [effect('0.4 to 0.7', 'often quoted, from a 1998 review', 0, 0.7, INDIGO, 1), effect('0.2', 'stricter studies, 2011', 0, 0.2, TOMATO, 2)], steps: [{ id: 'legend', move: 'pan', reason: 'compare', kicker: 'How big is the effect?', say: 'The range often quoted from Black and Wiliam’s 1998 review, in standard deviations.' }, { id: 'evidence', move: 'pull', reason: 'compare', kicker: 'Stricter studies', say: 'Kingston and Nash’s 2011 meta-analysis found about 0.2. Still worth having for a habit that costs no money.' }] })
  b.place('monday', { l: [b.t('Monday', 250)], r: MONDAY.map((m, k) => b.row([b.icon(m.icon, 170, [INDIGO, TOMATO, LEAF][k]), b.t(m.name, 90, { w: 780 })], { gap: 50, after: 60 })), steps: [{ id: 'monday', move: 'zoom', reason: 'connect', kicker: 'Monday', say: 'Everyone answers at once, one hinge question written tonight, and comments before grades.' }] })
  b.close('sources', 'What will you ask them tomorrow?', 'Sources: Black and Wiliam 1998, Leahy and others 2005, Butler 1988, Kingston and Nash 2011, in our own words.', { id: 'citation', move: 'pan' })
  return [b, ['title', 'hinge', 'right', 'why', 'route', ...STRATEGIES.map((s) => `strategy-${s.n}`), 'grades', 'comments', 'legend', 'evidence', 'monday', 'citation']]
}

export const P13_FORMATIVE = Object.freeze({
  build: told(() => P13_FORMATIVE, telling),
  slug: 'formative-assessment-in-10-minutes',
  title: 'Where are they now? Formative assessment in 10 minutes',
  summary: 'Check what every student thinks mid-lesson, then adapt: three questions, five strategies, a hinge question and why comments beat grades.',
  description: 'A 10-minute presentation for teachers: the three questions behind assessment for learning, the five strategies with one thing to try for each, a hinge question whose wrong answers each name a misconception, what happened when students got comments instead of grades, an honest look at how big the effect is, and three moves for Monday. Ask the hinge question as a phone poll in a live room. Findings from Black and Wiliam (1998), Leahy et al. (2005), Wiliam and Thompson (2007), Butler (1988) and Kingston and Nash (2011), in our own words.',
  topic: 'education',
  tags: Object.freeze(['formative assessment', 'assessment for learning', 'teaching', 'teachers', 'education', 'feedback', 'hinge questions', 'classroom']),
  minutes: 10,
  background: { color: PAPER, glows: [{ x: 2800, y: 900, radius: 2600, color: INDIGO, opacity: 0.05 }, { x: 8000, y: 1200, radius: 2200, color: TOMATO, opacity: 0.05 }, { x: 4000, y: 6000, radius: 2400, color: LEAF, opacity: 0.04 }], grain: { opacity: 0.035 } },
  motionStyle: 'editorial',
  ops,
  steps: Object.freeze([
    { id: 'map', move: 'overview', reason: 'context', focus: ['t-kicker', 't-band', 'q-next', 's-5', 'hinge', 'gr-comment', 'ev', 'm-comment', 'tip', 'cite-card'], lit: 'all', fill: 0.94, kicker: 'The map', narrative: 'Formative assessment in ten minutes: find out where every student is, while there is still time to teach.', phoneFocus: ['t-title', 't-sub'] },
    { id: 'idea', move: 'push', reason: 'detail', focus: ['t-title', 't-band'], lit: ['t-kicker', 't-title', 't-sub', 't-band', 't-big'], own: ['t-big'], fill: 0.9, kicker: 'The idea', narrative: 'Assessment for learning: the check happens during the lesson, and what you see changes what you teach next.', phoneFocus: ['t-big'] },
    { id: 'route', move: 'pan', reason: 'context', focus: ['route-head', ...QUESTIONS.map((q) => `q-${q.key}`)], lit: ROUTE_IDS, own: [...qIds(QUESTIONS[2])], fill: 0.9, kicker: 'Three questions', narrative: 'Where is each student going, where are they now, and how do they get there?', phoneFocus: ['q-going', 'q-now'] },
    { id: 'now', move: 'zoom', reason: 'detail', roll: 2, focus: ['q-now'], lit: qIds(QUESTIONS[1]), fill: 0.86, kicker: 'Where are they now?', narrative: 'The hard one: evidence from every student, not just the three hands that go up.', phoneFocus: ['q-now'] },
    { id: 'five', move: 'pull', reason: 'connect', focus: ['five-head', ...STRATEGIES.map((_, k) => `s-${k + 1}`)], lit: FIVE_IDS, fill: 0.92, kicker: 'Five strategies', narrative: 'Five strategies, one idea: use the evidence to change the teaching.', phoneFocus: ['s-1', 's-2'] },
    { id: 'goal', move: 'pan', reason: 'follow', focus: ['s-1', 's-2'], lit: [...sIds(0), ...sIds(1)], own: ['s-2-try', 's-2-try-text'], fill: 0.9, kicker: 'Share the goal, find the evidence', narrative: 'Show what good looks like, then ask a question that shows what every student thinks.', phoneFocus: ['s-1-name', 's-1-try-text'] },
    { id: 'hinge', move: 'push', reason: 'detail', deep: true, focus: ['hinge-q', 'hinge-says', 'h-a', 'h-b', 'h-c', 'h-d'], lit: ['hinge', 'hinge-kicker', 'hinge-q', 'hinge-says', ...HINGE.flatMap((h) => [`h-${h.key}`, `h-${h.key}-at`, `h-${h.key}-value`])], fill: 0.9, kicker: 'A hinge question', narrative: 'Which number is the largest? Everyone holds up a letter at once. Most of the room will tell you something.', phoneFocus: ['hinge-q', 'h-a', 'h-b', 'h-c', 'h-d'] },
    { id: 'why', move: 'pan', reason: 'follow', roll: -2, focus: ['hinge'], lit: HINGE_IDS, own: HINGE.map((h) => `h-${h.key}-why`), fill: 0.9, kicker: 'What each answer says', narrative: 'A reads decimals as whole numbers; B thinks the shortest is biggest; D trusts the biggest digit. C is right. Now you know what to reteach.', phoneFocus: ['h-a', 'h-b', 'h-d'] },
    { id: 'feedback', move: 'push', reason: 'detail', deep: true, focus: ['fb-quote', 'fb-cite'], lit: [...sIds(2), 'fb-quote', 'fb-cite'], own: ['fb-quote', 'fb-cite'], fill: 0.9, kicker: 'Feed forward', narrative: 'Strategy 3: feedback that moves learners forward, a next step they can act on.', phoneFocus: ['s-3-name', 'fb-quote'] },
    { id: 'grades', move: 'pan', reason: 'compare', focus: ['gr-head', 'gr-grade', 'gr-comment'], lit: GR_IDS, own: grIds('comment'), fill: 0.9, kicker: 'Grades or comments?', narrative: 'In Butler’s 1988 study, comments alone led to better later work than grades, and grades plus comments did no better than grades.', phoneFocus: ['gr-grade', 'gr-comment'] },
    { id: 'peers', move: 'pan', reason: 'follow', focus: ['s-4', 's-5'], lit: [...sIds(3), ...sIds(4)], fill: 0.9, kicker: 'Peers and owners', narrative: 'Students check each other against the success criteria, and rate their own confidence before they leave.', phoneFocus: ['s-4-name', 's-5-name', 's-5-try-text'] },
    { id: 'evidence', move: 'pull', reason: 'compare', focus: ['ev'], lit: EV_IDS, own: ['ev-new-n', 'ev-new', 'ev-says'], fill: 0.9, kicker: 'How big is the effect?', narrative: 'The legend says 0.4 to 0.7; a stricter 2011 meta-analysis found about 0.2. Real, cheap and worth doing well.', phoneFocus: ['ev-head', 'ev-new-n'] },
    { id: 'monday', move: 'pan', reason: 'connect', focus: MONDAY.map((m) => `m-${m.key}`), lit: MON_IDS, fill: 0.9, kicker: 'Monday', narrative: 'Everyone answers at once, one hinge question written tonight, and comments before grades.', phoneFocus: ['m-cards', 'm-hinge'] },
    { id: 'tip', move: 'hold', reason: 'connect', focus: ['tip'], lit: ['tip', 'tip-icon', 'tip-kicker', 'tip-text'], fill: 0.88, kicker: 'Slatebox tip', narrative: 'Present this with Join by phone and make the hinge question a poll: the split of answers lands on the slate.', phoneFocus: ['tip-text'] },
    { id: 'citation', move: 'pan', reason: 'arrive', focus: ['cite-card'], lit: ['cite-card', 'cite-kicker', 'cite-text', 'cite-standard', 'cite-url'], fill: 0.9, kicker: 'Sources', narrative: 'Black and Wiliam, Leahy and colleagues, Wiliam and Thompson, Butler, and Kingston and Nash, in our own words.', phoneFocus: ['cite-text'] },
  ]),
  attribution: Object.freeze({
    text: P13_ATTRIBUTION,
    license: 'Facts from copyrighted research, in our own words; this presentation: CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    sources: P13_SOURCES,
    licenseRead: '2026-12-08',
    readBy: 'Slatebox (catalog wave 4 build: the five strategies and three questions, Butler 1988’s design and findings, and the Kingston and Nash 2011 estimate and its critiques, read 2026-12-08)',
    mismatches: Object.freeze([]),
    excluded: Object.freeze(['any text from the articles beyond one short quoted phrase', 'the sources’ tables and figures (the map and cards are ours)', 'the debate over the meta-analyses’ methods (the presentation gives both numbers and names both)']),
  }),
})
