// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. This file's code is MIT License (LICENSE at the
// repository root). The deck it draws (its words and its slate) is Adapted Material of The Scrum Guide (2020) and is
// licensed CC BY-SA 4.0 (see P7_ATTRIBUTION): a copy, a fork and every adaptation of it stay CC BY-SA 4.0.
//
// P7. The Scrum Guide in 10 minutes (presentations plan 2026-12-05, P7). A sports playbook on a chalkboard: the
// Sprint as a giant chalk loop with its four events on it, the three accountabilities as a roster of X and O tokens
// above it, the three pillars and five values below it, the Product Backlog feeding in from the left and the Increment
// leaving on the right. The camera goes from the whole play to the pillars, the values, each accountability, around the
// loop event by event, into each artifact and its commitment, then to our own tips (labeled "Slatebox tips", never
// presented as the Guide) and the citation.
//
// Source: The 2020 Scrum Guide, https://scrumguides.org/scrum-guide.html (read 2026-12-05): "© 2020 Ken Schwaber and
// Jeff Sutherland. This publication is offered for license under the Attribution Share-Alike license of Creative
// Commons" (CC BY-SA 4.0). The ScrumGuides.org site design is "All rights reserved": we adapt the text only. Never
// "Professional Scrum", "PSM" or any certification wording. The Guide calls the framework immutable; we present it as
// written and keep our tips apart.
import { line, note } from './kit.mjs'
import { board, told } from './told.mjs'

const BOARD = '#1e3a2d'
const CHALK = '#eeeadf'
const DUST = '#b9c7bd'
const YELLOW = '#f2d16b'
const PINK = '#f2a3a3'
const BLUE = '#a3d5e8'
const BLOCK = 'Anton'
const HAND = 'Caveat'
const BODY = 'Space Grotesk'
const MONO = 'IBM Plex Mono'

export const P7_LICENSE = 'CC-BY-SA-4.0'
export const P7_LICENSE_URL = 'https://creativecommons.org/licenses/by-sa/4.0/'

export const P7_SOURCES = Object.freeze([
  { title: 'The Scrum Guide (November 2020)', author: 'Ken Schwaber and Jeff Sutherland', date: '2020-11', url: 'https://scrumguides.org/scrum-guide.html', license: 'CC BY-SA 4.0 (“© 2020 Ken Schwaber and Jeff Sutherland … Attribution Share-Alike license of Creative Commons”)', licenseUrl: P7_LICENSE_URL },
])

// The plan's attribution, word for word (presentations plan 2026-12-05, P7).
export const P7_ATTRIBUTION = 'Adapted from The Scrum Guide (2020) by Ken Schwaber and Jeff Sutherland, https://scrumguides.org, licensed CC BY-SA 4.0. Changes: condensed and illustrated. This adaptation is licensed CC BY-SA 4.0. Not endorsed by the authors.'

/** A chalk ring (a custom outline: a circle with its middle cut out), `thick` units wide in a `size` box. */
function ring(id, at, size, thick, color = CHALK) {
  const r = size / 2
  const t = Math.max(1, (thick / size) * 1000)
  const d = `M500 0A500 500 0 1 1 500 1000A500 500 0 1 1 500 0ZM500 ${t}A${500 - t} ${500 - t} 0 1 0 500 ${1000 - t}A${500 - t} ${500 - t} 0 1 0 500 ${t}Z`
  return note(id, '', { x: at.x - r, y: at.y - r, width: size, height: size }, { backgroundColor: color, borderColor: color }, { name: 'chalk ring', d, fillRule: 'evenodd' })
}
/** A chalk triangle outline (the Scrum Master's token). */
function triangle(id, at, size, color = CHALK) {
  const d = 'M500 0L1000 900L0 900ZM500 150L120 836L880 836Z'
  return note(id, '', { x: at.x - size / 2, y: at.y - size * 0.45, width: size, height: size * 0.9 }, { backgroundColor: color, borderColor: color }, { name: 'chalk triangle', d, fillRule: 'evenodd' })
}

const label = (id, text, box, style = {}) => note(id, text, box, { backgroundColor: BOARD, opacity: 0, foregroundColor: CHALK, fontFamily: BODY, fontSize: 36, textXAlign: 'left', textYAlign: 'top', ...style })
const block = (id, text, box, style = {}) => label(id, text, box, { fontFamily: BLOCK, fontSize: 96, textTransform: 'uppercase', letterSpacing: 0.02, ...style })
const chalk = (id, text, box, style = {}) => label(id, text, box, { fontFamily: HAND, fontSize: 60, foregroundColor: YELLOW, ...style })
const cite = (id, text, box) => label(id, text, box, { fontFamily: MONO, fontSize: 40, foregroundColor: DUST })
const frame = (id, box, color = CHALK) => note(id, '', box, { backgroundColor: BOARD, borderColor: color, borderWidth: 6, borderStyle: 'dashed' }, 'roundedrectangle')

// The play: the loop at the center, the roster above, the pillars and values below.
const LOOP = { cx: 0, cy: 0, size: 3000 }
const EVENT = { width: 1000, height: 560 }
const EVENTS = Object.freeze([
  { key: 'planning', name: 'Sprint Planning', at: { x: -1500, y: 0 }, color: YELLOW, time: 'Up to 8 hours',
    body: 'Why is this Sprint valuable? What can be Done? How will the chosen work get done? The answers: a Sprint Goal and a plan.',
    say: 'Three questions, answered by a Sprint Goal and a plan.' },
  { key: 'daily', name: 'Daily Scrum', at: { x: 0, y: -1500 }, color: BLUE, time: '15 minutes',
    body: 'The Developers, same time and place every working day: inspect progress toward the Sprint Goal, adapt the plan.' },
  { key: 'review', name: 'Sprint Review', at: { x: 1500, y: 0 }, color: PINK, time: 'Up to 4 hours',
    body: 'Inspect the outcome with key stakeholders and decide what to do next. A working session, not just a presentation.' },
  { key: 'retro', name: 'Sprint Retrospective', at: { x: 0, y: 1500 }, color: YELLOW, time: 'Up to 3 hours',
    body: 'Plan ways to raise quality and effectiveness. Address the most impactful improvements as soon as possible. It ends the Sprint.' },
])
export const eventIds = (key) => ['', '-name', '-time', '-body'].map((s) => `ev-${key}${s}`)

const ROLES = Object.freeze([
  { key: 'dev', name: 'Developers', token: 'X', x: -1800, color: BLUE,
    says: 'Committed to creating any part of a usable Increment, every Sprint. Accountable for:',
    list: '× a plan for the Sprint, the Sprint Backlog\n× quality, by keeping to the Definition of Done\n× adapting the plan each day toward the Sprint Goal\n× holding each other accountable as professionals' },
  { key: 'po', name: 'Product Owner', token: 'O', x: -560, color: YELLOW,
    says: 'Accountable for maximizing the value of the product, and for the Product Backlog:',
    list: '○ develops and communicates the Product Goal\n○ creates, explains and orders backlog items\n○ keeps the Product Backlog transparent',
    quote: '“The Product Owner is one person, not a committee.”' },
  { key: 'sm', name: 'Scrum Master', token: 'triangle', x: 680, color: PINK,
    says: 'Accountable for establishing Scrum as the Guide defines it, and for the team’s effectiveness. Serves the team, the Product Owner and the organization:',
    list: '△ coaches self-management and cross-functionality\n△ causes impediments to be removed\n△ makes sure events happen, are productive and stay in their timebox' },
])
export const roleIds = (key) => ['', '-token', '-mark', '-name', '-says', '-list', '-quote', '-cite'].map((s) => `role-${key}${s}`)
const ROLE = { y: -4300, width: 1120, height: 1640 }

const ARTIFACTS = Object.freeze([
  { key: 'pb', name: 'Product Backlog', box: { x: -4300, y: -480, width: 1300, height: 960 }, color: YELLOW, commitment: 'Product Goal',
    body: 'An emergent, ordered list of what the product needs: the single source of the team’s work.',
    goal: 'The long-term objective. Fulfill it, or abandon it, before taking on the next.' },
  { key: 'sb', name: 'Sprint Backlog', box: { x: -620, y: -480, width: 1240, height: 1000 }, color: BLUE, commitment: 'Sprint Goal',
    body: 'The Sprint Goal (why), the items selected (what) and a plan to deliver them (how). By and for the Developers.',
    goal: 'The single objective for the Sprint.' },
  { key: 'inc', name: 'Increment', box: { x: 3000, y: -480, width: 1300, height: 960 }, color: PINK, commitment: 'Definition of Done',
    body: 'A concrete stepping stone toward the Product Goal. It must be usable; a Sprint can make several.',
    goal: 'The quality bar. Work that does not meet it is not part of an Increment: it goes back to the Product Backlog.' },
])
export const artifactIds = (key) => ['', '-name', '-body', '-goal-k', '-goal'].map((s) => `art-${key}${s}`)

const PILLARS = Object.freeze([
  { key: 'transparency', name: 'Transparency', body: 'The work and the process are visible to those doing it and those receiving it.', quote: '“Inspection without transparency is misleading and wasteful.”' },
  { key: 'inspection', name: 'Inspection', body: 'Inspect the artifacts and the progress toward goals, often and diligently.', quote: '“Inspection without adaptation is considered pointless.”' },
  { key: 'adaptation', name: 'Adaptation', body: 'When something drifts outside acceptable limits, adjust it as soon as possible.', quote: null },
])
const VALUES = Object.freeze(['Commitment', 'Focus', 'Openness', 'Respect', 'Courage'])

const TIPS = Object.freeze([
  { bad: 'The Daily Scrum is a status report to a manager.', good: 'It is the Developers’ plan for the next day of work.' },
  { bad: 'A committee owns the backlog.', good: 'One Product Owner orders it; others convince them.' },
  { bad: 'The Sprint Review is a slide show.', good: 'Make it a working session with stakeholders.' },
  { bad: 'Work called done, except for testing.', good: 'Then it is not done: it goes back to the Product Backlog.' },
  { bad: 'A retro that changes nothing.', good: 'Put the most helpful improvement into the next Sprint Backlog.' },
])

function ops() {
  const out = []
  // The title.
  out.push(
    label('t-kicker', 'The 2020 Scrum Guide, adapted', { x: -6200, y: -4300, width: 2600, height: 50 }, { fontFamily: MONO, fontSize: 40, foregroundColor: DUST, textTransform: 'uppercase', letterSpacing: 0.14 }),
    block('t-title', 'The Scrum Guide\nin 10 minutes', { x: -6200, y: -4220, width: 2000, height: 500 }, { fontSize: 230 }),
    chalk('t-play', 'the whole play on one board', { x: -6200, y: -3680, width: 1900, height: 110 }, { fontSize: 96 }),
    label('t-def', 'Scrum: a lightweight framework for generating value through adaptive solutions to complex problems.', { x: -6200, y: -3500, width: 3300, height: 220 }, { fontSize: 52 }),
    label('t-quote', '“While implementing only parts of Scrum is possible, the result is not Scrum.”', { x: -6200, y: -3240, width: 3300, height: 160 }, { fontSize: 46, fontStyle: 'italic', foregroundColor: YELLOW }),
    cite('t-cite', 'Scrum Guide 2020: Scrum Definition; End Note', { x: -6200, y: -3060, width: 3000, height: 44 }),
  )
  // The roster: three accountabilities.
  out.push(block('roster-head', 'One Scrum Team', { x: -1800, y: ROLE.y - 330, width: 2600, height: 130 }, { fontSize: 120 }),
    label('roster-says', 'One Scrum Master, one Product Owner and Developers. No sub-teams or hierarchies; typically 10 or fewer.', { x: -1800, y: ROLE.y - 190, width: 3600, height: 130 }, { fontSize: 46, foregroundColor: DUST }))
  ROLES.forEach((r) => {
    const { x } = r
    const { y } = ROLE
    out.push(frame(`role-${r.key}`, { x, y, width: ROLE.width, height: ROLE.height }, r.color))
    if (r.token === 'triangle') out.push(triangle(`role-${r.key}-token`, { x: x + 170, y: y + 170 }, 210, r.color), label(`role-${r.key}-mark`, '', { x: x + 100, y: y + 120, width: 40, height: 40 }))
    else out.push(ring(`role-${r.key}-token`, { x: x + 170, y: y + 170 }, 220, 18, r.color), label(`role-${r.key}-mark`, r.token, { x: x + 100, y: y + 80, width: 140, height: 180 }, { fontFamily: HAND, fontSize: 170, fontWeight: 700, foregroundColor: r.color, textXAlign: 'middle', textYAlign: 'middle' }))
    out.push(
      block(`role-${r.key}-name`, r.name, { x: x + 320, y: y + 110, width: 780, height: 130 }, { fontSize: 84, foregroundColor: r.color }),
      label(`role-${r.key}-says`, r.says, { x: x + 60, y: y + 320, width: 1000, height: 280 }, { fontSize: 44, fontWeight: 700 }),
      label(`role-${r.key}-list`, r.list, { x: x + 60, y: y + 640, width: 1000, height: 560 }, { fontSize: 44 }),
      label(`role-${r.key}-quote`, r.quote || '', { x: x + 60, y: y + 1250, width: 1000, height: 200 }, { fontFamily: HAND, fontSize: 60, foregroundColor: r.color }),
      cite(`role-${r.key}-cite`, `Scrum Guide 2020: Scrum Team, ${r.name}`, { x: x + 60, y: y + 1530, width: 1000, height: 44 }),
    )
  })
  // The loop: the Sprint, its four events on it, the Sprint Backlog inside it.
  out.push(
    ring('loop', { x: LOOP.cx, y: LOOP.cy }, LOOP.size, 96),
    block('sprint-name', 'The Sprint', { x: -3000, y: -2420, width: 1900, height: 170 }, { fontSize: 160, foregroundColor: YELLOW }),
    label('sprint-body', 'Fixed length, one month or less. The next starts as soon as one ends. Every other event happens inside it. Only the Product Owner can cancel it.', { x: -3000, y: -2230, width: 1900, height: 400 }, { fontSize: 60 }),
    chalk('sprint-loop', '“the heartbeat of Scrum” ↻', { x: -3000, y: -1810, width: 1900, height: 110 }, { fontSize: 84 }),
    label('sprint-cite', 'Scrum Guide 2020: The Sprint', { x: -3000, y: -1680, width: 1900, height: 60 }, { fontFamily: MONO, fontSize: 48, foregroundColor: DUST }),
  )
  EVENTS.forEach((e) => {
    const x = e.at.x - EVENT.width / 2
    const y = e.at.y - EVENT.height / 2
    out.push(
      note(`ev-${e.key}`, '', { x, y, ...EVENT }, { backgroundColor: '#24473a', borderColor: e.color, borderWidth: 8 }, 'roundedrectangle'),
      block(`ev-${e.key}-name`, e.name, { x: x + 50, y: y + 36, width: 900, height: 100 }, { fontSize: 72, foregroundColor: e.color, backgroundColor: '#24473a' }),
      chalk(`ev-${e.key}-time`, e.time, { x: x + 50, y: y + 140, width: 900, height: 80 }, { fontSize: 64, foregroundColor: CHALK, backgroundColor: '#24473a' }),
      label(`ev-${e.key}-body`, e.body, { x: x + 50, y: y + 240, width: 900, height: 290 }, { fontSize: 40, backgroundColor: '#24473a' }),
    )
  })
  out.push(cite('ev-cite', 'Scrum Guide 2020: Scrum Events. Planning, Review and Retrospective timeboxes are for a one-month Sprint, usually shorter for shorter Sprints. The Daily Scrum is always 15 minutes.', { x: -1500, y: 1900, width: 3000, height: 110 }))
  // The artifacts and their commitments.
  ARTIFACTS.forEach((a) => {
    const { x, y, width } = a.box
    const fill = a.key === 'sb' ? '#24473a' : BOARD
    out.push(
      note(`art-${a.key}`, '', a.box, { backgroundColor: fill, borderColor: a.color, borderWidth: 6, borderStyle: a.key === 'sb' ? 'solid' : 'dashed' }, 'roundedrectangle'),
      block(`art-${a.key}-name`, a.name, { x: x + 50, y: y + 40, width: width - 100, height: 110 }, { fontSize: 84, foregroundColor: a.color, backgroundColor: fill }),
      label(`art-${a.key}-body`, a.body, { x: x + 50, y: y + 170, width: width - 100, height: 300 }, { fontSize: 42, backgroundColor: fill }),
      chalk(`art-${a.key}-goal-k`, `commitment: ${a.commitment}`, { x: x + 50, y: y + 490, width: width - 100, height: 100 }, { fontSize: 66, foregroundColor: a.color, backgroundColor: fill }),
      label(`art-${a.key}-goal`, a.goal, { x: x + 50, y: y + 610, width: width - 100, height: 320 }, { fontSize: 44, fontWeight: 700, backgroundColor: fill }),
    )
  })
  out.push(cite('art-cite', 'Scrum Guide 2020: Scrum Artifacts', { x: 3000, y: 520, width: 1300, height: 50 }))
  // The pillars and the values.
  out.push(
    block('pil-head', 'Three pillars of empiricism', { x: -1800, y: 2200, width: 3600, height: 130 }, { fontSize: 110 }),
    label('pil-says', 'Knowledge comes from experience and decisions based on what is observed; lean thinking cuts waste.', { x: -1800, y: 2350, width: 3600, height: 130 }, { fontSize: 46, foregroundColor: DUST }),
  )
  PILLARS.forEach((p, k) => {
    const x = -1800 + k * 1240
    const y = 2560
    out.push(
      frame(`pil-${p.key}`, { x, y, width: 1120, height: 800 }, [BLUE, YELLOW, PINK][k]),
      block(`pil-${p.key}-name`, p.name, { x: x + 60, y: y + 50, width: 1000, height: 110 }, { fontSize: 88, foregroundColor: [BLUE, YELLOW, PINK][k] }),
      label(`pil-${p.key}-body`, p.body, { x: x + 60, y: y + 180, width: 1000, height: 240 }, { fontSize: 46 }),
      label(`pil-${p.key}-quote`, p.quote || '', { x: x + 60, y: y + 450, width: 1000, height: 260 }, { fontFamily: HAND, fontSize: 64, foregroundColor: [BLUE, YELLOW, PINK][k] }),
    )
  })
  out.push(cite('pil-cite', 'Scrum Guide 2020: Scrum Theory', { x: -1800, y: 3400, width: 2000, height: 50 }))
  out.push(block('val-head', 'Five values', { x: -1800, y: 3900, width: 3600, height: 130 }, { fontSize: 110 }))
  VALUES.forEach((v, k) => {
    out.push(note(`val-${k + 1}`, v, { x: -1800 + k * 740, y: 4080, width: 680, height: 200 }, { backgroundColor: BOARD, borderColor: CHALK, borderWidth: 5, foregroundColor: CHALK, fontFamily: HAND, fontWeight: 700, fontSize: 84, textXAlign: 'middle', textYAlign: 'middle' }, 'ellipse'))
  })
  out.push(
    label('val-says', 'When the team lives them, the three pillars come to life and build trust.', { x: -1800, y: 4340, width: 3600, height: 80 }, { fontSize: 46, foregroundColor: DUST }),
    cite('val-cite', 'Scrum Guide 2020: Scrum Values', { x: -1800, y: 4440, width: 2000, height: 44 }),
  )
  // Slatebox tips (ours, not the Guide's).
  const TIP = { x: 5000, y: -4300 }
  out.push(
    block('tips-head', 'Slatebox tips', { x: TIP.x, y: TIP.y, width: 2200, height: 140 }, { fontSize: 130, foregroundColor: PINK }),
    label('tips-says', 'Common slips we see, and the fix the Guide points to. Our advice, not part of the Scrum Guide.', { x: TIP.x, y: TIP.y + 170, width: 4300, height: 80 }, { fontSize: 52, foregroundColor: DUST }),
  )
  TIPS.forEach((t, k) => {
    const x = TIP.x + (k % 3) * 1480
    const y = TIP.y + 360 + Math.floor(k / 3) * 620
    out.push(
      frame(`tip-${k + 1}`, { x, y, width: 1400, height: 570 }, PINK),
      label(`tip-${k + 1}-bad`, `✕  ${t.bad}`, { x: x + 60, y: y + 50, width: 1280, height: 200 }, { fontSize: 50, foregroundColor: PINK }),
      label(`tip-${k + 1}-good`, `✓  ${t.good}`, { x: x + 60, y: y + 280, width: 1280, height: 240 }, { fontSize: 50, fontWeight: 700 }),
    )
  })
  // The citation.
  const C = { x: 5000, y: 1100, width: 1400, height: 1180 }
  out.push(
    note('cite-card', '', C, { backgroundColor: CHALK }, 'rectangle'),
    label('cite-kicker', 'Source and license', { x: C.x + 60, y: C.y + 46, width: 1200, height: 50 }, { fontFamily: MONO, fontSize: 38, foregroundColor: '#2d5a45', textTransform: 'uppercase', letterSpacing: 0.12, backgroundColor: CHALK }),
    label('cite-text', P7_ATTRIBUTION, { x: C.x + 60, y: C.y + 116, width: 1280, height: 360 }, { fontSize: 44, foregroundColor: BOARD, backgroundColor: CHALK }),
    label('cite-license', `CC BY-SA 4.0: ${P7_LICENSE_URL.replace('https://', '')}. Copy, share and adapt this slate; adaptations stay CC BY-SA 4.0.`, { x: C.x + 60, y: C.y + 500, width: 1280, height: 130 }, { fontSize: 44, fontWeight: 700, foregroundColor: BOARD, backgroundColor: CHALK }),
    label('cite-standard', 'Not affiliated with or endorsed by Ken Schwaber, Jeff Sutherland or ScrumGuides.org. The board, tokens and tips are drawn by Slatebox; the ScrumGuides.org site design is not used. The tips are ours, not the Guide’s.', { x: C.x + 60, y: C.y + 660, width: 1280, height: 330 }, { fontSize: 40, foregroundColor: '#2d5a45', backgroundColor: CHALK }),
    label('cite-url', 'scrumguides.org/scrum-guide.html', { x: C.x + 60, y: C.y + 1030, width: 1280, height: 60 }, { fontFamily: MONO, fontSize: 40, foregroundColor: BOARD, backgroundColor: CHALK }),
  )
  // Chalk lines: the backlog feeds Planning, Planning fills the Sprint Backlog, the Review inspects the Increment.
  out.push(
    line('art-pb', 'ev-planning', { lineColor: CHALK, lineWidth: 6 }),
    line('ev-planning', 'art-sb', { lineColor: CHALK, lineWidth: 6 }),
    line('ev-review', 'art-inc', { lineColor: CHALK, lineWidth: 6 }),
    line('art-sb', 'ev-daily', { lineColor: BLUE, lineWidth: 4, lineDash: 'dashed', showChildArrow: false }),
  )
  return out
}

const PLAY = ['loop', ...EVENTS.map((e) => `ev-${e.key}`), 'art-pb', 'art-sb', 'art-inc']
const roleStep = (r, { move, reason, roll = 0 }) => ({
  id: `role-${r.key}`, move, reason, focus: [`role-${r.key}`], lit: roleIds(r.key), own: [`role-${r.key}-list`, `role-${r.key}-quote`], roll, fill: 0.9,
  kicker: r.name, narrative: `${r.name}. ${r.says.replace(/:$/, '.')}`, phoneFocus: [`role-${r.key}-name`, `role-${r.key}-says`, `role-${r.key}-list`],
})
// The kicker names the event; the caption says its timebox and what it is for (the card shows the rest), at most 30
// words a step. focus: what the camera frames instead of the whole card (a push into its timebox and words).
const eventStep = (e, { move = 'pan', reason = 'follow', roll = 0, deep = false, focus = null } = {}) => ({
  id: `event-${e.key}`, move, reason, focus: focus || [`ev-${e.key}`], lit: [...eventIds(e.key), 'loop', ...(e.key === 'planning' ? ['art-pb', 'art-sb'] : []), ...(e.key === 'review' ? ['art-inc'] : [])], own: [`ev-${e.key}-body`], roll, fill: 0.8, ...(deep && { deep: true }),
  kicker: e.name, narrative: e.key === 'daily' ? `15 minutes, every working day of the Sprint. ${e.body}` : `${e.time} for a one-month Sprint. ${e.say || e.body}`, phoneFocus: [`ev-${e.key}`], phoneFill: 0.98,
})
// The kicker names the artifact and its commitment; the caption is what the commitment means (at most 30 words a step).
const artifactStep = (a, { move, reason, deep = false, roll = 0 }) => ({
  id: `artifact-${a.key}`, move, reason, focus: [`art-${a.key}`], lit: artifactIds(a.key), own: [`art-${a.key}-goal-k`, `art-${a.key}-goal`], roll, fill: 0.88, ...(deep && { deep: true }),
  kicker: `${a.name} · ${a.commitment}`, narrative: a.goal, phoneFocus: [`art-${a.key}`],
})

// As a presentation (told.mjs): a play on a chalkboard. X, O and a triangle take the field, the ball goes once around the Sprint, and each
// quarter of the ring is as heavy as its longest time.
function telling() {
  const b = board({ paper: BOARD, ink: CHALK, muted: DUST, display: BLOCK, displayWeight: 400, body: BODY, mono: MONO }).at(0, 6400)
  const mark = (r, size) => (r.token === 'triangle' ? b.shape({ name: 'chalk triangle', d: 'M500 0L1000 900L0 900ZM500 220L180 800L820 800Z', fillRule: 'evenodd' }, size, size * 0.9, { fill: r.color }) : r.token === 'O' ? b.shape({ name: 'chalk ring', d: 'M500 0A500 500 0 1 1 500 1000A500 500 0 1 1 500 0ZM500 130A370 370 0 1 0 500 870A370 370 0 1 0 500 130Z', fillRule: 'evenodd' }, size, size, { fill: r.color }) : b.icon('cross', size, r.color))
  const at = [[-1, 0], [0, -1], [1, 0], [0, 1]]
  // the ring, with a ball on the events already played; the one now is large
  const loop = (now) => b.over([
    { ...b.shape({ name: 'chalk ring', d: 'M500 0A500 500 0 1 1 500 1000A500 500 0 1 1 500 0ZM500 40A460 460 0 1 0 500 960A460 460 0 1 0 500 40Z', fillRule: 'evenodd' }, 760, 760, { fill: DUST }), x: 120, y: 120 },
    ...at.map(([x, y], i) => { const size = i === now ? 240 : now === undefined || i < now ? 150 : 90; return { ...b.shape('ellipse', size, size, { fill: EVENTS[i].color }), x: 500 + x * 372 - size / 2, y: 500 + y * 372 - size / 2 } }),
    // one not played yet is a ring: the board shows through
    ...(now === undefined ? [] : at.flatMap(([x, y], i) => (i > now ? [{ ...b.shape('ellipse', 66, 66, { fill: BOARD }), x: 500 + x * 372 - 33, y: 500 + y * 372 - 33 }] : []))),
  ], { w: 1000, h: 1000 })
  b.place('cover', { l: [b.t('Scrum on one board', 270), b.t('Three roles, one loop', 100, { face: HAND, weight: 400, color: YELLOW })], r: [loop()], steps: [{ id: 'play', move: 'zoom', reason: 'context', kicker: 'The whole play', say: 'Scrum on one board: three roles, one loop, and what it rests on.' }] })
  const job = { dev: 'Build something usable, every Sprint', po: 'One person decides what is most valuable', sm: 'Clears the way and keeps the team effective' }
  ROLES.forEach((r, k) => b.place(`role-now-${r.key}`, { side: k % 2 ? 'r' : 'l', l: [mark(r, 700)], r: [b.t(r.name, 200, { color: r.color }), b.t(job[r.key], 88, { face: BODY, weight: 700 })], gap: 180, steps: [{ id: `role-${r.key}`, move: k ? 'pan' : 'push', reason: 'follow', roll: k === 1 ? 3 : 0, kicker: r.name, say: r.says.replace(/:$/, '.') }] }))
  b.place('sprint-now', { l: [b.t('The Sprint', 270), b.t('One month or less. Then the next one starts.', 80, { face: BODY, weight: 700 })], r: [loop(0)], steps: [{ id: 'sprint', move: 'pull', reason: 'connect', kicker: 'The Sprint', say: 'The Sprint holds everything else: fixed length, one month or less, and the next starts as soon as one ends.' }] })
  const does = { planning: 'Leave with a goal and a plan', daily: 'The Developers replan their day', review: 'Work with stakeholders, no slide show', retro: 'Pick what to improve next' }
  EVENTS.forEach((e, k) => b.place(`event-${e.key}`, { side: k % 2 ? 'l' : 'r', l: [loop(k)], r: [b.t(e.name, 180, { color: e.color }), b.t(e.time, 120, { face: HAND, weight: 400 }), b.t(does[e.key], 80, { face: BODY, weight: 700 })], steps: [{ id: e.key, move: k % 2 ? 'zoom' : 'pan', reason: 'follow', roll: k === 2 ? -3 : 0, kicker: `${e.name}, ${e.time.toLowerCase()}`, say: e.say || e.body }] }))
  const what = { pb: 'Everything the product may need, in order', sb: 'What we do now, and why', inc: 'Something people can use' }
  ARTIFACTS.forEach((a, k) => b.place(`list-${a.key}`, { side: k % 2 ? 'r' : 'l', l: [b.over(k === 2 ? [{ ...b.shape('roundedrectangle', 720, 720, { fill: a.color }), x: 60 }, { ...b.icon('check', 420, BOARD), x: 210, y: 196 }] : Array.from({ length: k ? 3 : 7 }, (_, i) => ({ ...b.shape('roundedrectangle', k ? 760 : 820 - i * 60, k ? 190 : 80, { fill: a.color }), y: i * (k ? 240 : 112) })), { w: 840, h: k ? 720 : 760 })], r: [b.t(a.name, 180, { color: a.color }), b.t(what[a.key], 80, { face: BODY, weight: 700 }), b.t(a.commitment, 110, { face: HAND, weight: 400, color: YELLOW })], steps: [{ id: a.key, move: k ? 'pan' : 'pull', reason: 'detail', roll: k === 1 ? 2 : 0, kicker: `${a.name}: ${a.commitment}`, say: a.goal }] }))
  b.place('rests', { l: PILLARS.map((p, k) => b.t(p.name, 170, { color: [YELLOW, BLUE, PINK][k], w: 1100, gap: 30 })), r: VALUES.map((v) => b.t(v, 100, { face: HAND, weight: 400, w: 700, gap: 20 })), gap: 200, steps: [{ id: 'pillars', move: 'zoom', reason: 'context', kicker: 'What it rests on', say: 'Transparency, inspection and adaptation; and five values that make them work.' }] })
  const SLIPS = [['Daily Scrum as a status report', 'It is the Developers’ own plan'], ['Done, except for testing', 'Then it is not done']]
  SLIPS.forEach(([bad, good], k) => b.place(`slip-${k + 1}`, { side: k ? 'r' : 'l', l: [b.icon('cross', 150, PINK), b.t(bad, 150, { color: PINK })], r: [b.icon('check', 150, BLUE), b.t(good, 150, { color: BLUE })], steps: [{ id: `slip-${k + 1}`, move: k ? 'pan' : 'push', reason: 'compare', kicker: 'A common slip', say: `${bad}. ${good}. This tip is ours, not the Guide’s.` }] }))
  b.close('license', 'What will be Done after your next Sprint?', 'From The Scrum Guide (2020). CC BY-SA 4.0, like this presentation. Not endorsed by its authors.', { id: 'citation', move: 'pan', face: BODY, weight: 700 })
  return [b, ['play', ...ROLES.map((r) => `role-${r.key}`), 'sprint', ...EVENTS.map((e) => e.key), ...ARTIFACTS.map((a) => a.key), 'pillars', 'slip-1', 'slip-2', 'citation']]
}

export const P7_SCRUM = Object.freeze({
  build: told(() => P7_SCRUM, telling),
  slug: 'scrum-guide-in-10-minutes',
  title: 'The Scrum Guide in 10 minutes',
  license: P7_LICENSE,
  summary: 'The 2020 Scrum Guide on one chalkboard: 3 accountabilities, 5 events, 3 artifacts and their commitments, plus our tips. CC BY-SA 4.0.',
  description: 'A 10-minute playbook for teams adopting or resetting Scrum: the pillars and values, the three accountabilities, the Sprint and its four events with their timeboxes, and the three artifacts with their commitments. It ends on common slips, labeled as Slatebox tips. Adapted from The Scrum Guide (2020) by Ken Schwaber and Jeff Sutherland; not endorsed by the authors. This presentation is licensed CC BY-SA 4.0: copy and adapt it, and your adaptation stays CC BY-SA 4.0.',
  topic: 'team',
  tags: Object.freeze(['scrum', 'agile', 'teams', 'onboarding']),
  minutes: 10,
  background: { color: BOARD, glows: [{ x: 0, y: 0, radius: 2600, color: '#3d6b55', opacity: 0.3 }, { x: -5000, y: -3800, radius: 1600, color: '#3d6b55', opacity: 0.2 }, { x: 6000, y: -1500, radius: 2000, color: '#3d6b55', opacity: 0.18 }], grain: { opacity: 0.09 } },
  motionStyle: 'editorial',
  ops,
  steps: Object.freeze([
    { id: 'play', move: 'overview', reason: 'context', focus: ['t-kicker', 't-title', 'roster-head', ...ROLES.map((r) => `role-${r.key}`), ...PLAY, 'sprint-name'], lit: 'all', fill: 0.94, kicker: 'The whole play', narrative: 'Scrum on one board: the team above, the Sprint loop in the middle, what it rests on below.', phoneFocus: ['t-title', 't-play'] },
    { id: 'pillars', move: 'pan', reason: 'context', focus: ['pil-head', ...PILLARS.map((p) => `pil-${p.key}`), 'pil-cite'], lit: ['pil-head', 'pil-says', 'pil-cite', ...PILLARS.flatMap((p) => [`pil-${p.key}`, `pil-${p.key}-name`, `pil-${p.key}-body`, `pil-${p.key}-quote`])], own: PILLARS.map((p) => `pil-${p.key}-quote`), fill: 0.9, kicker: 'Empiricism', narrative: 'Scrum rests on empiricism: transparency, inspection and adaptation.', phoneFocus: ['pil-transparency'] },
    { id: 'values', move: 'pan', reason: 'follow', focus: ['val-head', 'val-1', 'val-5', 'val-says', 'val-cite'], lit: ['val-head', 'val-1', 'val-2', 'val-3', 'val-4', 'val-5', 'val-says', 'val-cite'], roll: -3, fill: 0.9, kicker: 'Values', narrative: 'Commitment, focus, openness, respect and courage.', phoneFocus: ['val-1', 'val-2'] },
    roleStep(ROLES[0], { move: 'zoom', reason: 'detail' }),
    roleStep(ROLES[1], { move: 'pan', reason: 'compare' }),
    roleStep(ROLES[2], { move: 'pan', reason: 'compare', roll: 2 }),
    { id: 'sprint', move: 'pull', reason: 'connect', focus: ['sprint-name', 'sprint-body', 'sprint-cite', 'ev-daily'], lit: ['sprint-name', 'sprint-body', 'sprint-loop', 'sprint-cite', ...PLAY, ...EVENTS.flatMap((e) => eventIds(e.key).slice(1, 3)), ...ARTIFACTS.map((a) => `art-${a.key}-name`)], own: ['sprint-loop'], fill: 0.92, kicker: 'The Sprint', narrative: 'The Sprint holds everything else: one month or less, and the next starts as soon as one ends.', phoneFocus: ['sprint-name', 'sprint-body', 'sprint-loop'] },
    eventStep(EVENTS[0], { move: 'push', reason: 'detail', deep: true }),
    eventStep(EVENTS[1], { roll: 3 }),
    eventStep(EVENTS[2], { move: 'push', reason: 'detail', deep: true, focus: ['ev-review-time', 'ev-review-body'] }),
    eventStep(EVENTS[3], { roll: -3 }),
    artifactStep(ARTIFACTS[0], { move: 'pan', reason: 'detail' }),
    artifactStep(ARTIFACTS[1], { move: 'push', reason: 'detail' }),
    artifactStep(ARTIFACTS[2], { move: 'pan', reason: 'arrive', roll: 2 }),
    { id: 'tips', move: 'zoom', reason: 'connect', focus: ['tips-head', 'tips-says', 'tip-1', 'tip-3', 'tip-5'], lit: ['tips-head', 'tips-says', ...TIPS.flatMap((_, k) => [`tip-${k + 1}`, `tip-${k + 1}-bad`, `tip-${k + 1}-good`])], fill: 0.9, kicker: 'Slatebox tips', narrative: 'Common slips, and the fix the Guide points to. These tips are ours, not the Guide’s.', phoneFocus: ['tip-1'] },
    { id: 'citation', move: 'pan', reason: 'arrive', focus: ['cite-card'], lit: ['cite-card', 'cite-kicker', 'cite-text', 'cite-license', 'cite-standard', 'cite-url'], fill: 0.9, kicker: 'CC BY-SA 4.0', narrative: 'Adapted from The Scrum Guide (2020) by Ken Schwaber and Jeff Sutherland, CC BY-SA 4.0; this presentation is too. Not endorsed by the authors.', phoneFocus: ['cite-text'] },
  ]),
  attribution: Object.freeze({
    text: P7_ATTRIBUTION,
    license: 'CC BY-SA 4.0',
    licenseUrl: P7_LICENSE_URL,
    sources: P7_SOURCES,
    licenseRead: '2026-12-05',
    readBy: 'Slatebox (catalog wave 2 build: the full 2020 Guide on scrumguides.org and its license line, read 2026-12-05)',
    mismatches: Object.freeze(['The Guide text is CC BY-SA 4.0; the ScrumGuides.org site itself says “All rights reserved”. We adapt the Guide text only, never the site design.']),
    excluded: Object.freeze(['the ScrumGuides.org site design and imagery', 'any certification or “Professional Scrum” wording (other parties’ marks)', 'the Guide’s acknowledgements and history sections']),
  }),
})
