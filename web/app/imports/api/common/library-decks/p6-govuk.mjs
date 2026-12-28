// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// P6. Eleven design principles from GOV.UK (presentations plan 2026-12-05, P6). A bold civic poster wall: black and
// white with one yellow highlight, huge numerals, heavy grotesque type and plenty of empty paper. The camera opens on
// the wall of eleven, stops at each card (the principle, our one-line gist, a short quote from the page, then a before
// and after example we drew, which comes in once the camera lands), pulls back to a "write your team's five" frame of
// blank cards to copy, and ends on the citation.
//
// Source: "Government Design Principles", Government Digital Service and Central Digital and Data Office, gov.uk
// (https://www.gov.uk/guidance/government-design-principles, last updated 2 April 2025, read 2026-12-05). The page
// footer: "All content is available under the Open Government Licence v3.0, except where otherwise stated". Excluded:
// the crown, the GOV.UK logo and brand, the GDS Transport typeface (we set Anton and Manrope), the downloadable posters
// and the linked blog posts. The principle names are the page's own words (so "Minimise" keeps its UK spelling); the
// gists and the before and after examples are ours.
import { note } from './kit.mjs'
import { board, told } from './told.mjs'

const PAPER = '#f5f5f2'
const INK = '#0b0c0c'
const WHITE = '#ffffff'
const GREY = '#e6e6e1'
const MUTED = '#505a5f'
const YELLOW = '#ffdd00'
const DISPLAY = 'Anton'
const HEAVY = 'Manrope'
const BODY = 'Inter'
const MONO = 'IBM Plex Mono'
const OGL_URL = 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/'

export const P6_SOURCES = Object.freeze([
  { title: 'Government Design Principles', author: 'Government Digital Service and Central Digital and Data Office (UK)', date: '2025-04-02', url: 'https://www.gov.uk/guidance/government-design-principles', license: 'Open Government Licence v3.0', licenseUrl: OGL_URL },
])

// The plan's attribution (presentations plan 2026-12-05, P6), with the OGL's address where the plan says "(link)".
export const P6_ATTRIBUTION = "Contains public sector information licensed under the Open Government Licence v3.0 (nationalarchives.gov.uk/doc/open-government-licence/version/3). Adapted from 'Government Design Principles', Government Digital Service, gov.uk. Not endorsed by GDS or the UK Government."

/** The eleven, in the page's order: its own names, our gist, a quote of 15 words or fewer, and our before and after. */
export const PRINCIPLES = Object.freeze([
  { name: 'Start with user needs', gist: 'Find out what people need before you build. Research, read the data, talk to users; do not assume.', quote: 'what they ask for isn’t always what they need', before: 'Build what the loudest stakeholder asked for.', after: 'Watch five people try the task, then build for what they need.' },
  { name: 'Do less', gist: 'Do only what only you can do. Reuse what works, build platforms others can build on, and link to their work.', quote: 'Government should only do what only government can do.', before: 'Every team builds its own sign-in and payments.', after: 'Reuse one shared platform; spend effort only where you are unique.' },
  { name: 'Design with data', gist: 'Let real behavior, not hunches, drive decisions, before launch and long after it. Build analytics in.', quote: 'Let data drive decision-making, not hunches or guesswork.', before: 'Ship the redesign because it feels right.', after: 'Measure the current flow, ship, and keep measuring after launch.' },
  { name: 'Do the hard work to make it simple', gist: 'Simple to use is far harder than simple to look at, above all on complex systems. Do the work anyway.', quote: 'Making something look simple is easy.', before: 'A 40-field form that mirrors the database.', after: 'One question per page; fill in what the system already knows.' },
  { name: 'Iterate. Then iterate again', gist: 'Start small, release early, test with real users and keep improving. Scrap a prototype that is not working.', quote: 'Iteration reduces risk.', before: 'One big launch after 18 months of building.', after: 'Alpha, beta, live: small releases, each tested with real users.' },
  { name: 'This is for everyone', gist: 'Make it as inclusive, legible and readable as you can. Start with the people who find services hardest to use.', quote: 'Accessible design is good design.', before: 'Tested by the team, on new laptops.', after: 'Tested with screen readers, and by people who struggle most.' },
  { name: 'Understand context', gist: 'Think hard about where and how people use the service: on a phone, in a library, new to the web.', quote: 'We’re not designing for a screen, we’re designing for people.', before: 'Designed on a big screen in the office.', after: 'Designed for a phone, on a bus, with a weak signal.' },
  { name: 'Build digital services, not websites', gist: 'A service helps people do something from start to finish. The web pages are only one part of it.', quote: 'we’re not here to build websites', before: 'A page that says: download, print and post the form.', after: 'One service from start to finish, online and offline joined up.' },
  { name: 'Be consistent, not uniform', gist: 'Use the same language and patterns wherever you can, share what works, and improve it when needs change.', quote: 'This isn’t a straitjacket or a rule book.', before: 'Every page invents its own buttons and words.', after: 'Shared patterns and words, updated when needs change.' },
  { name: 'Make things open: it makes things better', gist: 'Share code, designs, ideas, intentions and failures with colleagues, with users and with the world.', quote: 'The more eyes there are on a service the better it gets', before: 'Code and designs kept private until launch.', after: 'Work in the open: share code, designs and what went wrong.' },
  { name: 'Minimise environmental impact', gist: 'Digital services use real energy, water and materials. Cut the impact across the service’s whole life.', quote: 'What we do today has a lasting impact on our planet.', before: 'Heavy pages, and servers running for nobody.', after: 'Lean pages and right-sized hosting, checked over the service’s life.' },
])

const label = (id, text, box, style = {}) => note(id, text, box, { backgroundColor: PAPER, opacity: 0, foregroundColor: INK, fontFamily: BODY, fontSize: 36, textXAlign: 'left', textYAlign: 'top', ...style })
const onWhite = (id, text, box, style = {}) => label(id, text, box, { backgroundColor: WHITE, ...style })

const CARD = { width: 1000, height: 1560 }
const WALL = { x: 0, y: 0, gapX: 110, gapY: 130 }
const cardAt = (k) => ({ x: WALL.x + (k % 4) * (CARD.width + WALL.gapX), y: WALL.y + Math.floor(k / 4) * (CARD.height + WALL.gapY) })

const pid = (k) => `p${k + 1}`
export const cardIds = (k) => ['', '-n', '-band', '-name', '-gist', '-quote', '-cite', '-before', '-before-k', '-before-text', '-after', '-after-k', '-after-text', '-ours'].map((s) => `${pid(k)}${s}`)
const exampleIds = (k) => cardIds(k).filter((id) => /-(before|before-k|before-text|after|after-k|after-text|ours)$/.test(id))

function principleCard(p, k) {
  const { x, y } = cardAt(k)
  const id = pid(k)
  const nameSize = p.name.length > 28 ? 54 : 62
  return [
    note(id, '', { x, y, ...CARD }, { backgroundColor: WHITE, borderColor: INK, borderWidth: 10 }, 'roundedrectangle'),
    onWhite(`${id}-n`, String(k + 1), { x: x + 56, y: y + 30, width: 600, height: 300 }, { fontFamily: DISPLAY, fontSize: 280, letterSpacing: -0.02, textYAlign: 'top' }),
    note(`${id}-band`, '', { x: x + 40, y: y + 346, width: 920, height: 176 }, { backgroundColor: YELLOW }, 'rectangle'),
    label(`${id}-name`, p.name, { x: x + 64, y: y + 358, width: 872, height: 152 }, { fontFamily: HEAVY, fontWeight: 800, fontSize: nameSize, backgroundColor: YELLOW, textYAlign: 'middle', letterSpacing: -0.01 }),
    onWhite(`${id}-gist`, p.gist, { x: x + 64, y: y + 548, width: 872, height: 180 }, { fontSize: 36 }),
    onWhite(`${id}-quote`, `“${p.quote}”`, { x: x + 64, y: y + 742, width: 872, height: 110 }, { fontFamily: HEAVY, fontWeight: 700, fontStyle: 'italic', fontSize: 36 }),
    onWhite(`${id}-cite`, `GOV.UK, Government Design Principles, ${k + 1}`, { x: x + 64, y: y + 858, width: 872, height: 40 }, { fontFamily: MONO, fontSize: 30, foregroundColor: MUTED }),
    note(`${id}-before`, '', { x: x + 40, y: y + 922, width: 920, height: 250 }, { backgroundColor: GREY }, 'rectangle'),
    label(`${id}-before-k`, 'Before', { x: x + 70, y: y + 944, width: 400, height: 40 }, { fontFamily: MONO, fontSize: 30, foregroundColor: MUTED, textTransform: 'uppercase', letterSpacing: 0.14, backgroundColor: GREY }),
    label(`${id}-before-text`, p.before, { x: x + 70, y: y + 994, width: 860, height: 160 }, { fontSize: 38, foregroundColor: MUTED, backgroundColor: GREY }),
    note(`${id}-after`, '', { x: x + 40, y: y + 1190, width: 920, height: 280 }, { backgroundColor: INK }, 'rectangle'),
    label(`${id}-after-k`, 'After', { x: x + 70, y: y + 1212, width: 400, height: 40 }, { fontFamily: MONO, fontSize: 30, foregroundColor: YELLOW, textTransform: 'uppercase', letterSpacing: 0.14, backgroundColor: INK }),
    label(`${id}-after-text`, p.after, { x: x + 70, y: y + 1262, width: 860, height: 190 }, { fontFamily: HEAVY, fontWeight: 800, fontSize: 40, foregroundColor: WHITE, backgroundColor: INK }),
    onWhite(`${id}-ours`, 'Our example', { x: x + 64, y: y + 1488, width: 600, height: 40 }, { fontFamily: MONO, fontSize: 30, foregroundColor: MUTED }),
  ]
}

const FIVE = { x: 4600, y: 0 }
const CITE = { x: 4600, y: 1900, width: 1300 }

function ops() {
  const out = []
  out.push(
    label('t-kicker', 'Government Design Principles, from GOV.UK', { x: 0, y: -1010, width: 3000, height: 50 }, { fontFamily: MONO, fontSize: 40, foregroundColor: MUTED, textTransform: 'uppercase', letterSpacing: 0.12 }),
    label('t-title', 'Eleven principles.', { x: 0, y: -940, width: 2700, height: 330 }, { fontFamily: DISPLAY, fontSize: 300, letterSpacing: -0.01 }),
    note('t-band', '', { x: 0, y: -560, width: 3360, height: 110 }, { backgroundColor: YELLOW }, 'rectangle'),
    label('t-sub', 'For any product, design or engineering team.', { x: 30, y: -548, width: 3300, height: 86 }, { fontFamily: HEAVY, fontWeight: 800, fontSize: 64, backgroundColor: YELLOW, textYAlign: 'middle' }),
    label('t-says', 'Use them at a kickoff, or to write your own.', { x: 0, y: -420, width: 3000, height: 70 }, { fontSize: 52, foregroundColor: MUTED }),
  )
  PRINCIPLES.forEach((p, k) => out.push(...principleCard(p, k)))
  // The twelfth slot on the wall points at the team's own five.
  const slot = cardAt(11)
  out.push(
    note('slot', '', { x: slot.x, y: slot.y, ...CARD }, { backgroundColor: INK }, 'rectangle'),
    label('slot-n', '12', { x: slot.x + 56, y: slot.y + 30, width: 600, height: 300 }, { fontFamily: DISPLAY, fontSize: 280, foregroundColor: YELLOW, backgroundColor: INK }),
    label('slot-text', 'Yours.', { x: slot.x + 64, y: slot.y + 360, width: 872, height: 200 }, { fontFamily: HEAVY, fontWeight: 800, fontSize: 120, foregroundColor: WHITE, backgroundColor: INK }),
  )
  // Write your team's five.
  out.push(
    label('five-kicker', 'Your turn', { x: FIVE.x, y: FIVE.y, width: 1400, height: 50 }, { fontFamily: MONO, fontSize: 40, foregroundColor: MUTED, textTransform: 'uppercase', letterSpacing: 0.14 }),
    label('five-head', 'Write your team’s five.', { x: FIVE.x, y: FIVE.y + 60, width: 2400, height: 200 }, { fontFamily: DISPLAY, fontSize: 180 }),
    label('five-says', 'A Slatebox tip: start from these eleven. Keep the five your team will actually use to decide, and put each in your own words.', { x: FIVE.x, y: FIVE.y + 290, width: 2400, height: 200 }, { fontSize: 50 }),
  )
  for (let k = 0; k < 5; k += 1) {
    const x = FIVE.x + (k % 3) * 820
    const y = FIVE.y + 560 + Math.floor(k / 3) * 520
    out.push(
      note(`five-${k + 1}`, '', { x, y, width: 760, height: 460 }, { backgroundColor: WHITE, borderColor: INK, borderWidth: 6, borderStyle: 'dashed' }, 'roundedrectangle'),
      label(`five-${k + 1}-n`, String(k + 1), { x: x + 40, y: y + 20, width: 200, height: 200 }, { fontFamily: DISPLAY, fontSize: 170, foregroundColor: '#b1b4b6', backgroundColor: WHITE }),
    )
  }
  // The citation card.
  out.push(
    note('cite-card', '', { x: CITE.x, y: CITE.y, width: CITE.width, height: 1260 }, { backgroundColor: INK }, 'rectangle'),
    label('cite-kicker', 'Source', { x: CITE.x + 60, y: CITE.y + 50, width: 900, height: 44 }, { fontFamily: MONO, fontSize: 32, foregroundColor: YELLOW, textTransform: 'uppercase', letterSpacing: 0.14, backgroundColor: INK }),
    label('cite-text', P6_ATTRIBUTION, { x: CITE.x + 60, y: CITE.y + 120, width: 1180, height: 560 }, { fontSize: 42, foregroundColor: WHITE, backgroundColor: INK }),
    label('cite-standard', 'Not affiliated with or endorsed by the Government Digital Service or the UK Government. No crown, logo, posters or GOV.UK typeface: the cards are drawn by Slatebox, and the examples are ours.', { x: CITE.x + 60, y: CITE.y + 700, width: 1180, height: 340 }, { fontSize: 36, foregroundColor: '#c8cbcc', backgroundColor: INK }),
    label('cite-url', 'gov.uk/guidance/government-design-principles', { x: CITE.x + 60, y: CITE.y + 1080, width: 1180, height: 100 }, { fontFamily: MONO, fontSize: 32, foregroundColor: YELLOW, backgroundColor: INK }),
  )
  return out
}

// The kicker names the principle; the caption is its gist (never the name twice: at most 30 words a step).
// focus: what the camera frames instead of the whole card (a push into its before and after).
const principleStep = (k, { move = 'pan', reason = 'follow', roll = 0, deep = false, fill = 0.9, focus = null } = {}) => ({
  id: `principle-${k + 1}`, move, reason, focus: focus || [pid(k)], lit: cardIds(k), own: exampleIds(k), roll, fill, ...(deep && { deep: true }),
  kicker: `${k + 1}. ${PRINCIPLES[k].name}`, narrative: PRINCIPLES[k].gist, phoneFocus: [pid(k)],
})
const ALL_CARDS = PRINCIPLES.map((_, k) => pid(k))
const FIVE_IDS = ['five-kicker', 'five-head', 'five-says', ...[1, 2, 3, 4, 5].flatMap((n) => [`five-${n}`, `five-${n}-n`])]

// As a presentation (told.mjs): the numbers of the wall, then a principle at a time. Four are told with their before and
// after, the others with what to do; each stands on the other side of the one before it.
const COMPARED = [0, 3, 6, 10], CARDS = [[YELLOW, INK], [INK, WHITE], [WHITE, INK]]
function telling() {
  const b = board({ paper: PAPER, ink: INK, muted: MUTED, display: HEAVY, body: BODY, mono: MONO }).at(0, 7400)
  const band = (words, size, look = {}) => b.card([b.t(words, size, { w: 900, face: HEAVY, weight: 800, on: YELLOW, gap: 0 })], { fill: YELLOW, pad: 50, shape: 'rectangle', ...look })
  b.place('cover', { l: [b.small('From GOV.UK'), b.t('Eleven\nprinciples', 215, { face: DISPLAY, weight: 400, gap: 0 })], r: [band('For any product, design or engineering team', 76)], steps: [{ id: 'cover', move: 'zoom', reason: 'context', kicker: 'Eleven principles', say: 'Eleven design principles from GOV.UK. Use them at a kickoff, or to write your own.' }] })
  PRINCIPLES.forEach((p, k) => {
    const both = COMPARED.includes(k), [fill, words] = CARDS[k % 3], n = b.t(String(k + 1), both ? 340 : 500, { face: DISPLAY, weight: 400, w: 560, tall: 1.06, gap: 10 })
    const after = both ? b.card([b.small('After', { color: YELLOW, on: INK, w: 860 }), b.t(p.after, 66, { w: 880, face: HEAVY, weight: 800, color: WHITE, on: INK, gap: 0 })], { fill: INK, shape: 'rectangle', beat: 2 }) : b.card([b.t(p.after, 74, { w: 880, face: HEAVY, weight: 800, color: words, on: fill, gap: 0 })], { fill, shape: 'rectangle', ...(fill === WHITE && { line: INK, border: 10 }) })
    b.place(`one-${k + 1}`, {
      side: k % 2 ? 'r' : 'l', l: [n, band(p.name, 84)],
      r: both ? [b.card([b.small('Before', { on: GREY, w: 860 }), b.t(p.before, 58, { w: 880, color: MUTED, on: GREY, gap: 0 })], { fill: GREY, shape: 'rectangle' }), after] : [after],
      steps: [{ id: `principle-${k + 1}`, move: k % 3 === 1 ? 'zoom' : 'pan', reason: both ? 'compare' : 'follow', roll: k === 1 ? 3 : k === 8 ? -3 : 0, kicker: `${k + 1}. ${p.name}`, say: p.gist }, ...(both ? [{ id: `principle-${k + 1}-after`, move: 'push', reason: 'compare', kicker: 'After', say: p.after }] : [])],
    })
  })
  const blank = (n) => b.over([b.shape('roundedrectangle', 310, 300, { fill: WHITE, style: { borderColor: INK, borderWidth: 8, borderStyle: 'dashed' } }), b.t(String(n), 170, { face: DISPLAY, weight: 400, w: 120, color: '#b1b4b6', on: WHITE, x: 34, y: 20 })])
  b.place('five', { l: [b.small('Your turn'), b.t('Write your team’s five.', 190, { face: DISPLAY, weight: 400 }), b.t('Keep the ones you will use to decide.', 56)], r: [b.row([1, 2, 3].map(blank), { gap: 35 }), b.row([4, 5].map(blank), { gap: 35 })], steps: [{ id: 'your-five', move: 'pull', reason: 'connect', kicker: 'Your team’s five', say: 'The twelfth card on the wall is yours. Copy the presentation and write your team’s five on the blank cards.' }] })
  b.close('source', 'Which one will you use this week?', 'Adapted from “Government Design Principles”, gov.uk, Open Government Licence v3.0. Not endorsed by GDS or the UK Government.', { id: 'citation', move: 'pan', face: HEAVY, weight: 800 })
  const wall = [...PRINCIPLES.flatMap((_, k) => [pid(k), `${pid(k)}-n`, `${pid(k)}-band`]), 'slot', 'slot-n']
  return [b, ['cover', { id: 'wall', move: 'overview', reason: 'context', show: wall, focus: [...PRINCIPLES.map((_, k) => pid(k)), 'slot'], fill: 0.98, kicker: 'The wall', narrative: 'Eleven principles, one card each. The twelfth is yours.' }, ...PRINCIPLES.flatMap((_, k) => [`principle-${k + 1}`, ...(COMPARED.includes(k) ? [`principle-${k + 1}-after`] : [])]), 'your-five', 'citation']]
}

export const P6_GOVUK = Object.freeze({
  build: told(() => P6_GOVUK, telling),
  slug: 'eleven-design-principles-govuk',
  title: 'Eleven design principles from GOV.UK',
  summary: 'The UK government’s eleven design principles on a poster wall, each with our own before and after, then a frame to write your team’s five.',
  description: 'A 9-minute poster wall for product, design and engineering teams: the eleven Government Design Principles from GOV.UK, from "Start with user needs" to "Minimise environmental impact" (added in 2025), each with a gist, a short quote and a before and after example we drew. It ends with blank cards for your own team\'s five. Contains public sector information licensed under the Open Government Licence v3.0; not endorsed by GDS or the UK Government.',
  topic: 'product',
  tags: Object.freeze(['design', 'product', 'principles', 'kickoff']),
  minutes: 9,
  background: { color: PAPER, grain: { opacity: 0.035 } },
  motionStyle: 'editorial',
  ops,
  steps: Object.freeze([
    { id: 'wall', move: 'overview', reason: 'context', focus: ['t-kicker', 't-title', ...ALL_CARDS, 'slot'], lit: ['t-kicker', 't-title', 't-band', 't-sub', 't-says', ...PRINCIPLES.flatMap((_, k) => cardIds(k)), 'slot', 'slot-n', 'slot-text'], fill: 0.92, kicker: 'The wall', narrative: 'Eleven design principles from GOV.UK, one card each. Use them at a kickoff, or to write your own.', phoneFocus: ['t-title'] },
    principleStep(0, { move: 'push', reason: 'detail', deep: true }),
    principleStep(1),
    principleStep(2, { roll: 2 }),
    principleStep(3, { move: 'zoom', reason: 'detail' }),
    principleStep(4),
    principleStep(5, { roll: -2 }),
    principleStep(6, { move: 'push', reason: 'compare', deep: true, focus: exampleIds(6) }),
    principleStep(7),
    principleStep(8, { move: 'zoom', reason: 'connect', roll: 2 }),
    principleStep(9),
    principleStep(10, { move: 'push', reason: 'detail' }),
    { id: 'your-five', move: 'pull', reason: 'connect', focus: FIVE_IDS, lit: FIVE_IDS, own: ['five-says', ...[1, 2, 3, 4, 5].flatMap((n) => [`five-${n}`, `five-${n}-n`])], fill: 0.9, kicker: 'Your team’s five', narrative: 'The twelfth card on the wall is yours. Copy the presentation and write your team’s five on the blank cards.', phoneFocus: ['five-1', 'five-2', 'five-4'] },
    { id: 'citation', move: 'pan', reason: 'arrive', focus: ['cite-card'], lit: ['cite-card', 'cite-kicker', 'cite-text', 'cite-standard', 'cite-url'], fill: 0.9, kicker: 'Source', narrative: 'Contains public sector information licensed under the Open Government Licence v3.0. Not endorsed by GDS or the UK Government.', phoneFocus: ['cite-text'] },
  ]),
  attribution: Object.freeze({
    text: P6_ATTRIBUTION,
    license: 'Open Government Licence v3.0 (this presentation: CC BY 4.0, which the OGL names as compatible)',
    licenseUrl: OGL_URL,
    sources: P6_SOURCES,
    licenseRead: '2026-12-05',
    readBy: 'Slatebox (catalog wave 2 build: the page and its footer, and the OGL v3.0 text at nationalarchives.gov.uk, read 2026-12-05)',
    mismatches: Object.freeze([]),
    excluded: Object.freeze(['the crown, the GOV.UK logo and brand (OGL exemption)', 'the GDS Transport typeface (we set Anton, Manrope and Inter)', 'the downloadable principle posters', 'the linked blog posts (their own authors)']),
  }),
})
