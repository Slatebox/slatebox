// The library's Decide slates (category "decide"): worked decisions a team copies and makes its
// own, beside the Decide smart components (pros and cons, must / should / could, decision path,
// impact × effort …), not instead of them.
//
//   decision-record  A decision record: context, drivers, three options, a weighted criteria table
//                    whose totals are worked out here (never typed), the decision and what it costs.
//   rfc-review       An RFC review: the path from draft to decision through four reviewers and a
//                    decision gate, with the review comments sorted on a must / should / could board
//                    (the smart component, drawn as the slate's own board).
//
// Each slate is canvas operation plans for the engine's applier (index.mjs: plans()), its places
// worked out from a few row and column measures, so the notes line up and nothing strays. Parts are
// drawn by role: a shape that says what each is and its Noun Project icon (architecture/roles.mjs,
// role-icons.mjs), never plain boxes. Example content is placeholder prose to replace.
import { catalogPreset } from 'slateboxjs/catalog'
import { ROLE_ICONS } from '../architecture/role-icons.mjs'
import { OUTLINES } from '../architecture/roles.mjs'

const INK = '#0f172a'
const MUTED = '#475569'
const HEAD = 'Space Grotesk'
const BODY = 'Inter'

const outline = (name) => ({ name, d: OUTLINES[name], fillRule: 'nonzero' })

/** A note: one add_nodes operation. box: { x, y, width, height }. */
function note(id, text, box, style = {}, shape = 'roundedrectangle') {
  return {
    kind: 'add_nodes', count: 1, ids: [id], shape, text,
    x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height),
    style: { fontFamily: BODY, fontSize: 15, foregroundColor: INK, borderWidth: 0, textXAlign: 'left', textYAlign: 'top', ...style },
  }
}

/**
 * A role icon on a note, in the note's group so the two move as one: the Noun Project outline in a
 * color, its longer side `size`, its middle at `at` (0..1 of the note).
 */
function icon(hostId, key, host, { color, size = 40, at = { x: 0.5, y: 0.5 }, group = hostId }) {
  const glyph = ROLE_ICONS[key]
  if (!glyph) throw new Error(`no icon ${key}`)
  const width = Math.round(glyph.aspect >= 1 ? size : size * glyph.aspect)
  const height = Math.round(glyph.aspect >= 1 ? size / glyph.aspect : size)
  return {
    kind: 'add_nodes', count: 1, ids: [`${hostId}-icon`], text: '',
    shape: { name: glyph.name.replace(/[^A-Za-z0-9 _-]/g, '').slice(0, 40) || key, d: glyph.d, fillRule: glyph.fillRule === 'evenodd' ? 'evenodd' : 'nonzero' },
    x: Math.round(host.x + host.width * at.x - width / 2), y: Math.round(host.y + host.height * at.y - height / 2), width: Math.max(20, width), height: Math.max(20, height),
    style: { backgroundColor: color, borderColor: color, borderWidth: 0, groupId: group },
  }
}

/** A line between two notes (and, when given, the sides its ends are pinned to: fromEnd, toEnd). → operations. */
function line(from, to, { fromEnd, toEnd, ...style } = {}) {
  const ops = [{
    kind: 'connect_nodes', from: { ids: [from] }, to: { ids: [to] },
    style: { lineColor: MUTED, lineWidth: 2.5, lineType: 'orthogonal', showChildArrow: true, ...style },
  }]
  if (fromEnd || toEnd) ops.push({ kind: 'update_connections', from: { ids: [from] }, to: { ids: [to] }, changes: { ...(fromEnd && { fromEnd }), ...(toEnd && { toEnd }) } })
  return ops
}

/** Plans of at most 50 operations each (the applier's cap), notes before lines. */
function plansOf(message, operations) {
  const isLine = (op) => op.kind === 'connect_nodes' || op.kind === 'update_connections'
  const ordered = [...operations.filter((op) => !isLine(op)), ...operations.filter(isLine)]
  const plans = []
  for (let k = 0; k < ordered.length; k += 50) plans.push({ message, operations: ordered.slice(k, k + 50) })
  return plans
}

/** A title band with its kicker, and status pills to its right. → operations. */
function header(prefix, { kicker, title, pills, width, bandWidth }) {
  const band = { x: 0, y: 0, width: bandWidth, height: 132 }
  const ops = [
    note(`${prefix}-band`, '', band, { backgroundColor: INK }, 'roundedrectangle'),
    note(`${prefix}-kicker`, kicker, { x: 32, y: 18, width: bandWidth - 64, height: 30 }, { fontFamily: HEAD, fontSize: 17, foregroundColor: '#fbbf24', backgroundColor: INK, opacity: 1 }),
    note(`${prefix}-title`, title, { x: 32, y: 50, width: bandWidth - 64, height: 66 }, { fontFamily: HEAD, fontSize: 36, foregroundColor: '#ffffff', backgroundColor: INK }),
  ]
  const pillX = bandWidth + 28
  const pillW = width - pillX
  const pillH = 38
  const gap = (band.height - pills.length * pillH) / Math.max(1, pills.length - 1)
  pills.forEach(([text, bg, fg], k) => {
    ops.push(note(`${prefix}-pill${k + 1}`, text, { x: pillX, y: k * (pillH + gap), width: pillW, height: pillH },
      { backgroundColor: bg, foregroundColor: fg, fontFamily: HEAD, fontSize: 16, textYAlign: 'middle', textXAlign: 'left', borderColor: fg, borderWidth: 1.5 }))
  })
  return ops
}

/** A card with a heading line, words and its icon in the top right corner. */
function iconCard(id, text, box, { bg, border, iconKey, iconColor = border, fontSize = 15 }) {
  return [
    note(id, text, box, { backgroundColor: bg, borderColor: border, borderWidth: 2, fontSize, groupId: id }),
    icon(id, iconKey, box, { color: iconColor, size: 36, at: { x: (box.width - 38) / box.width, y: 38 / box.height } }),
  ]
}

// ─── Decision record ──────────────────────────────────────────────────────────────────────────

const DR_WIDTH = 1840
// The options, each in its own color everywhere it shows (its card, its column of the table).
const DR_OPTIONS = [
  {
    key: 'a', letter: 'A', name: 'Keep it in the main database', role: 'cylinder', iconKey: 'database', color: '#2563eb', tint: '#dbeafe',
    body: 'Add a read replica and the indexes the reports need.\n+ Nothing new to run or secure\n+ Ready this sprint\n− Month-end load still reaches production',
  },
  {
    key: 'b', letter: 'B', name: 'A separate reporting database', role: 'rack', iconKey: 'server', color: '#15803d', tint: '#dcfce7',
    body: 'Copy the data every night into a database built for reports.\n+ Reports never touch the app\n+ The team already runs this kind of database\n− One more thing to back up and patch',
  },
  {
    key: 'c', letter: 'C', name: 'A managed analytics service', role: 'cloud', iconKey: 'cloud', color: '#7c3aed', tint: '#ede9fe',
    body: 'Stream changes to a hosted analytics service.\n+ Fastest numbers, no servers to run\n+ Scales on its own\n− Highest monthly bill; data leaves our cloud',
  },
]
// Criteria (from the drivers), their weights and each option's score out of 5.
export const DR_CRITERIA = Object.freeze([
  { text: 'Keeps month-end load off the app', weight: 3, scores: { a: 1, b: 5, c: 5 } },
  { text: 'Numbers ready by 9am every day', weight: 2, scores: { a: 3, b: 4, c: 5 } },
  { text: 'Monthly cost', weight: 2, scores: { a: 5, b: 4, c: 2 } },
  { text: 'Effort to run and secure', weight: 2, scores: { a: 5, b: 3, c: 3 } },
])
/** Each option's weighted total, and the most any option could score. */
export function decisionTotals(criteria = DR_CRITERIA) {
  const totals = {}
  for (const o of DR_OPTIONS) totals[o.key] = criteria.reduce((n, c) => n + c.weight * c.scores[o.key], 0)
  const max = criteria.reduce((n, c) => n + c.weight * 5, 0)
  const best = Object.entries(totals).sort((x, y) => y[1] - x[1])[0][0]
  return { totals, max, best }
}

const scoreLook = (score) => (score >= 4 ? { backgroundColor: '#dcfce7', foregroundColor: '#166534' } : score === 3 ? { backgroundColor: '#fef3c7', foregroundColor: '#92400e' } : { backgroundColor: '#fee2e2', foregroundColor: '#991b1b' })

function decisionRecordPlans() {
  const { totals, max, best } = decisionTotals()
  const chosen = DR_OPTIONS.find((o) => o.key === best)
  const ops = header('dr', {
    kicker: 'Decision record 014', title: 'Where should reporting data live?', width: DR_WIDTH, bandWidth: 1240,
    pills: [['Status: proposed', '#fef3c7', '#92400e'], ['Owner: platform team', '#e0f2fe', '#075985'], ['Decide by: end of sprint 12', '#f1f5f9', '#334155']],
  })

  // Context and drivers.
  const row2 = { y: 164, height: 180 }
  ops.push(...iconCard('dr-context', 'Context\nReports run on the main database. At month end they slow\nthe app for everyone, and finance waits until noon for\nnumbers it wants by 9am.\nThe data is about 400 GB and grows 8% a month.',
    { x: 0, y: row2.y, width: 900, height: row2.height }, { bg: '#ffffff', border: '#cbd5e1', iconKey: 'search', iconColor: '#475569', fontSize: 16 }))
  ops.push(...iconCard('dr-drivers', 'Decision drivers\n1. Month-end reports must not slow the app.\n2. Finance has numbers by 9am, every day.\n3. Stay inside this year’s budget.\n4. A team of three can run it.',
    { x: 940, y: row2.y, width: 900, height: row2.height }, { bg: '#ffffff', border: '#cbd5e1', iconKey: 'speed', iconColor: '#475569', fontSize: 16 }))

  // The options: a card each, its role shape and icon as a badge.
  const row3 = { y: 380, height: 212 }
  const optW = (DR_WIDTH - 2 * 40) / 3
  DR_OPTIONS.forEach((o, k) => {
    const card = { x: k * (optW + 40), y: row3.y, width: optW, height: row3.height }
    const id = `dr-opt-${o.key}`
    ops.push(note(id, o.body, card, { backgroundColor: '#ffffff', borderColor: o.color, borderWidth: 3, fontSize: 14, textYAlign: 'bottom', groupId: id }))
    const badge = { x: card.x + 18, y: card.y + 16, width: 92, height: 76 }
    ops.push(note(`${id}-badge`, '', badge, { backgroundColor: o.tint, borderColor: o.color, borderWidth: 2, groupId: id }, outline(o.role)))
    ops.push(icon(`${id}-badge`, o.iconKey, badge, { color: o.color, size: 34, at: { x: 0.5, y: o.role === 'cloud' ? 0.6 : 0.55 }, group: id }))
    ops.push(note(`${id}-name`, `Option ${o.letter}\n${o.name}`, { x: card.x + 124, y: card.y + 18, width: card.width - 140, height: 72 },
      { fontFamily: HEAD, fontSize: 19, foregroundColor: o.color, backgroundColor: '#ffffff', groupId: id }))
  })

  // The criteria table: criterion, weight, a column per option; the weighted totals last.
  const row4 = { y: 632 }
  const cellH = 50
  const gap = 8
  const cols = [{ key: 'criterion', width: 400 }, { key: 'weight', width: 110 }, ...DR_OPTIONS.map((o) => ({ key: o.key, width: 212 }))]
  let cx = 0
  for (const c of cols) { c.x = cx; cx += c.width + gap }
  const tableW = cx - gap
  const cell = (rowIndex, col) => ({ x: col.x, y: row4.y + rowIndex * (cellH + gap), width: col.width, height: cellH })
  const centered = { textXAlign: 'middle', textYAlign: 'middle' }
  ops.push(note('dr-t-head-criterion', 'Criterion', cell(0, cols[0]), { backgroundColor: INK, foregroundColor: '#ffffff', fontFamily: HEAD, fontSize: 16, textYAlign: 'middle' }, 'rectangle'))
  ops.push(note('dr-t-head-weight', 'Weight', cell(0, cols[1]), { backgroundColor: INK, foregroundColor: '#ffffff', fontFamily: HEAD, fontSize: 16, ...centered }, 'rectangle'))
  DR_OPTIONS.forEach((o, k) => ops.push(note(`dr-t-head-${o.key}`, `Option ${o.letter}`, cell(0, cols[2 + k]), { backgroundColor: o.color, foregroundColor: '#ffffff', fontFamily: HEAD, fontSize: 16, ...centered }, 'rectangle')))
  DR_CRITERIA.forEach((c, r) => {
    const row = r + 1
    ops.push(note(`dr-t-${row}-criterion`, c.text, cell(row, cols[0]), { backgroundColor: '#ffffff', borderColor: '#e2e8f0', borderWidth: 1, textYAlign: 'middle' }, 'rectangle'))
    ops.push(note(`dr-t-${row}-weight`, `×${c.weight}`, cell(row, cols[1]), { backgroundColor: '#f1f5f9', foregroundColor: MUTED, fontFamily: HEAD, fontSize: 17, ...centered }, 'rectangle'))
    DR_OPTIONS.forEach((o, k) => {
      const score = c.scores[o.key]
      ops.push(note(`dr-t-${row}-${o.key}`, `${score} of 5`, cell(row, cols[2 + k]), { ...scoreLook(score), fontFamily: HEAD, fontSize: 17, ...centered }, 'rectangle'))
    })
  })
  const totalRow = DR_CRITERIA.length + 1
  ops.push(note('dr-t-total-label', 'Weighted total', { ...cell(totalRow, cols[0]), width: cols[0].width + gap + cols[1].width }, { backgroundColor: '#e2e8f0', fontFamily: HEAD, fontSize: 17, textYAlign: 'middle' }, 'rectangle'))
  DR_OPTIONS.forEach((o, k) => {
    const win = o.key === best
    ops.push(note(`dr-t-total-${o.key}`, `${totals[o.key]} of ${max}`, cell(totalRow, cols[2 + k]),
      { backgroundColor: win ? o.color : o.tint, foregroundColor: win ? '#ffffff' : o.color, fontFamily: HEAD, fontSize: 20, ...centered, borderColor: o.color, borderWidth: 2 }, 'rectangle'))
  })
  const tableBottom = row4.y + (totalRow + 1) * (cellH + gap) - gap

  // The decision and what it costs, beside the table.
  const side = { x: tableW + 40, width: DR_WIDTH - tableW - 40 }
  const decision = { x: side.x, y: row4.y, width: side.width, height: 176 }
  ops.push(note('dr-decision', `Decision\nOption ${chosen.letter}: ${chosen.name.toLowerCase()},\ncopied every night. It scores highest\n(${totals[best]} of ${max}) and meets every driver.`, decision,
    { backgroundColor: '#14532d', foregroundColor: '#ffffff', fontFamily: HEAD, fontSize: 18, textYAlign: 'bottom', groupId: 'dr-decision' }))
  ops.push(icon('dr-decision', 'bolt', decision, { color: '#86efac', size: 40, at: { x: 0.08, y: 0.2 } }))
  const halfW = (side.width - 20) / 2
  const consY = decision.y + decision.height + 56
  const consH = tableBottom - consY
  ops.push(note('dr-good', 'Gets easier\nMonth-end close stops\nslowing the app. Finance\nreads yesterday’s\nnumbers at 9am.', { x: side.x, y: consY, width: halfW, height: consH },
    { backgroundColor: '#f0fdf4', borderColor: '#86efac', borderWidth: 2, fontSize: 14 }))
  ops.push(note('dr-bad', 'Gets harder\nOne more database\nto patch and back up.\nReports are a day old.', { x: side.x + halfW + 20, y: consY, width: halfW, height: consH },
    { backgroundColor: '#fef2f2', borderColor: '#fca5a5', borderWidth: 2, fontSize: 14 }))

  // Review date and how to use the slate.
  const foot = { y: tableBottom + 36, height: 92 }
  const review = { x: 0, y: foot.y, width: tableW, height: foot.height }
  ops.push(note('dr-review', 'Review this decision in six months, or sooner if reporting data passes 1 TB\nor the nightly copy misses 9am twice in a month.', review,
    { backgroundColor: '#fff7ed', borderColor: '#fdba74', borderWidth: 2, fontSize: 16, textYAlign: 'middle', textXAlign: 'left', groupId: 'dr-review' }))
  ops.push(icon('dr-review', 'clock', review, { color: '#c2410c', size: 40, at: { x: (review.width - 40) / review.width, y: 0.5 } }))
  ops.push(note('dr-help', 'Make it yours: change the options and scores,\nthen ask the agent to “add up the weighted\ntotals” or “write the consequences of option B”.',
    { x: side.x, y: foot.y, width: side.width, height: foot.height }, { backgroundColor: '#fff59d', fontSize: 14, textYAlign: 'middle' }, 'rectangle'))

  // The lines: the decision leads to what it costs.
  ops.push(...line('dr-decision', 'dr-good', { lineColor: '#15803d', fromEnd: 'bottom', toEnd: 'top' }))
  ops.push(...line('dr-decision', 'dr-bad', { lineColor: '#b91c1c', fromEnd: 'bottom', toEnd: 'top' }))
  return plansOf('Drew a decision record', ops)
}

// ─── RFC review ──────────────────────────────────────────────────────────────────────────────

const RFC_WIDTH = 1880
const REVIEWERS = [
  { key: 'security', text: 'Security review', role: 'shield', iconKey: 'padlock', color: '#be185d', tint: '#fce7f3' },
  { key: 'platform', text: 'Platform review', role: 'rack', iconKey: 'server', color: '#1d4ed8', tint: '#dbeafe' },
  { key: 'product', text: 'Product review', role: 'window', iconKey: 'browser', color: '#0369a1', tint: '#e0f2fe' },
  { key: 'support', text: 'Support review', role: 'folded', iconKey: 'inbox', color: '#b45309', tint: '#fef3c7' },
]

/** A step of the review: a role shape with its icon above its words. */
function step(id, text, box, { role, iconKey, color, tint, iconAt = { x: 0.5, y: 0.36 }, fontSize = 16 }) {
  return [
    note(id, text, box, { backgroundColor: tint, borderColor: color, borderWidth: 2.5, fontFamily: HEAD, fontSize, textXAlign: 'middle', textYAlign: 'bottom', groupId: id }, typeof role === 'string' && OUTLINES[role] ? outline(role) : role),
    icon(id, iconKey, box, { color, size: 36, at: iconAt }),
  ]
}

// The review comments, sorted on the must / should / could smart component.
export const RFC_COMMENTS = Object.freeze([
  ['must', 'Rate limits on the new export endpoint'],
  ['must', 'A rollback plan for the schema change'],
  ['should', 'A dashboard for export failures'],
  ['should', 'Document the retry behavior'],
  ['could', 'Rename the config flag'],
  ['wont', 'Rewrite the exporter from scratch'],
])

/** The board the RFC slate holds: the catalog's must / should / could preset (its rulebook kept), lanes renamed for review comments. */
export function rfcBoard(base = catalogPreset('must-should-could')) {
  const labels = { must: 'Must fix first', should: 'Should fix', could: 'Could do later', wont: 'Won’t do' }
  return {
    ...base,
    title: 'Review comments',
    lanes: base.lanes.map((lane) => ({ ...lane, label: labels[lane.id] ?? lane.label })),
    cards: RFC_COMMENTS.map(([laneId, label], k) => ({ id: `comment-${k + 1}`, label, laneId })),
  }
}

/** Where the RFC slate's board sits (world units): under the review path. */
export const RFC_BOARD_ORIGIN = Object.freeze({ x: 0, y: 760 })

function rfcReviewPlans() {
  // Beside the board: how to run the review. First in the slate's order: the board's cards take after the
  // slate's first note with words (boards/still workshopCardLook), so they look like these sticky notes.
  const side = []
  const boardRight = RFC_BOARD_ORIGIN.x + 1220
  side.push(note('rfc-howto', 'How to run the review\n1. Share the draft and open the window.\n2. Each reviewer adds comments as cards on the board.\n3. Sort them: anything that blocks approval goes under must fix.\n4. At the gate, approve only when must fix is empty.\nAsk the agent to “summarize the open must-fix comments” before the meeting.',
    { x: boardRight + 60, y: RFC_BOARD_ORIGIN.y, width: RFC_WIDTH - boardRight - 60, height: 230 }, { backgroundColor: '#fff59d', fontSize: 15 }, 'rectangle'))
  side.push(note('rfc-questions', 'Open questions\nWho owns the export format once it is public? Do we version it from day one?',
    { x: boardRight + 60, y: RFC_BOARD_ORIGIN.y + 254, width: RFC_WIDTH - boardRight - 60, height: 126 }, { backgroundColor: '#e6fffa', fontSize: 15 }, 'rectangle'))

  const ops = [...side, ...header('rfc', {
    kicker: 'Request for comments 027', title: 'A public API for exports', width: RFC_WIDTH, bandWidth: 1280,
    pills: [['Status: in review', '#fef3c7', '#92400e'], ['Author: exports team', '#e0f2fe', '#075985'], ['Comments close: Friday', '#f1f5f9', '#334155']],
  })]
  // The path: author, draft, review window, four reviewers, the decision gate and its three outcomes.
  const mid = 420
  const author = { x: 0, y: mid - 65, width: 170, height: 130 }
  const draft = { x: 250, y: mid - 70, width: 190, height: 140 }
  const window = { x: 520, y: mid - 70, width: 210, height: 140 }
  ops.push(...step('rfc-author', 'Author', author, { role: 'oval', iconKey: 'users', color: '#475569', tint: '#f1f5f9', iconAt: { x: 0.5, y: 0.38 } }))
  ops.push(...step('rfc-draft', 'Draft the RFC', draft, { role: 'folded', iconKey: 'folder', color: '#a16207', tint: '#fefce8', iconAt: { x: 0.45, y: 0.4 } }))
  ops.push(...step('rfc-window', 'Five-day review window', window, { role: 'hexagon', iconKey: 'clock', color: '#4338ca', tint: '#e0e7ff', iconAt: { x: 0.5, y: 0.34 }, fontSize: 15 }))
  const revW = 230
  const revH = 104
  const revGap = 18
  const revX = 820
  const revTop = mid - (REVIEWERS.length * revH + (REVIEWERS.length - 1) * revGap) / 2
  REVIEWERS.forEach((r, k) => {
    const box = { x: revX, y: revTop + k * (revH + revGap), width: revW, height: revH }
    ops.push(...step(`rfc-rev-${r.key}`, r.text, box, { role: r.role, iconKey: r.iconKey, color: r.color, tint: r.tint, iconAt: { x: 0.5, y: r.role === 'folded' ? 0.42 : 0.38 }, fontSize: 15 }))
  })
  const gate = { x: 1140, y: mid - 90, width: 240, height: 180 }
  ops.push(note('rfc-gate', 'Approve,\nrevise or\ndecline?', gate, { backgroundColor: INK, foregroundColor: '#ffffff', fontFamily: HEAD, fontSize: 18, textXAlign: 'middle', textYAlign: 'middle' }, 'diamond'))
  const outX = 1470
  const outW = RFC_WIDTH - outX
  const outH = 110
  const outcomes = [
    ['approved', 'Approved\nBuild it; link the RFC from the first pull request.', '#dcfce7', '#15803d', 'bolt'],
    ['revise', 'Revise\nBack to the author with the must-fix list below.', '#fef3c7', '#b45309', 'gear'],
    ['declined', 'Declined\nWrite down why, so the next RFC starts from it.', '#f1f5f9', '#475569', 'folder'],
  ]
  const outTop = mid - (outcomes.length * outH + 2 * 24) / 2
  outcomes.forEach(([key, text, bg, color, iconKey], k) => {
    const box = { x: outX, y: outTop + k * (outH + 24), width: outW, height: outH }
    ops.push(note(`rfc-${key}`, text, box, { backgroundColor: bg, borderColor: color, borderWidth: 2.5, fontSize: 14, textYAlign: 'middle', textXAlign: 'left', groupId: `rfc-${key}` }))
    ops.push(icon(`rfc-${key}`, iconKey, box, { color, size: 34, at: { x: (box.width - 34) / box.width, y: 0.3 } }))
  })
  ops.push(...line('rfc-author', 'rfc-draft'))
  ops.push(...line('rfc-draft', 'rfc-window'))
  for (const r of REVIEWERS) ops.push(...line('rfc-window', `rfc-rev-${r.key}`, { lineColor: r.color, fromEnd: 'right', toEnd: 'left' }))
  for (const r of REVIEWERS) ops.push(...line(`rfc-rev-${r.key}`, 'rfc-gate', { lineColor: r.color, fromEnd: 'right', toEnd: 'left' }))
  ops.push(...line('rfc-gate', 'rfc-approved', { lineColor: '#15803d', fromEnd: 'top', toEnd: 'left', label: 'approve' }))
  ops.push(...line('rfc-gate', 'rfc-revise', { lineColor: '#b45309', fromEnd: 'right', toEnd: 'left', label: 'revise' }))
  ops.push(...line('rfc-gate', 'rfc-declined', { lineColor: '#475569', fromEnd: 'bottom', toEnd: 'left', label: 'decline' }))
  return plansOf('Drew an RFC review', ops)
}

export const DECIDE_SLATES = Object.freeze([
  {
    slug: 'decision-record',
    title: 'Decision record: options and criteria',
    summary: 'Write down a decision once: context, drivers, three options scored against weighted criteria, the choice and what it costs.',
    description: 'A decision record (an ADR) for any choice a team will want to remember: why it came up, what mattered, the options, a weighted table that adds itself up, the decision, what gets easier and harder, and when to look at it again. Replace the example (where reporting data should live) with your own decision.',
    category: 'decide',
    synonyms: ['adr', 'architecture decision record', 'decision log', 'options', 'criteria', 'weighted scoring', 'trade-offs', 'choose'],
    plans: decisionRecordPlans,
    // Every framed note's words keep off its edge (slate-pack.mjs padWords).
    textPadding: 10,
  },
  {
    slug: 'rfc-review',
    title: 'RFC review: from draft to decision',
    summary: 'Run a request for comments: a review window, four reviewers, a decision gate, and every comment sorted into must, should or could.',
    description: 'The path a proposal takes from draft to decision: the author, the review window, security, platform, product and support reviews, and a gate that approves, sends back or declines. Review comments are cards on a must / should / could board, so the gate can see what still blocks approval. Replace the example (a public API for exports) with your own proposal.',
    category: 'decide',
    synonyms: ['rfc', 'request for comments', 'design review', 'proposal', 'review', 'approval', 'sign-off', 'design doc'],
    plans: rfcReviewPlans,
    textPadding: 10,
    board: () => ({ workshop: rfcBoard(), origin: RFC_BOARD_ORIGIN }),
  },
])
