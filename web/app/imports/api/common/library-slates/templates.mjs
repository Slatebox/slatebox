// Library slates for the templates teams search for by name (library-slates/index.mjs, seeded by
// server/library/slate-pack.mjs as builtin-slatepack-<slug>, kind slate): a start, stop, continue
// retro, sprint planning, a brainstorm with votes, a SWOT analysis, a lean canvas, a user story map,
// a mind map, a flowchart, a customer journey map, a meeting agenda with notes, a decision log and a
// RACI chart. Each sits in the library category it is used for and adds what the library lacked:
// the Retro, Incident review, Goals & owners, Now / Next / Later, Team board, Reorg sandbox, project
// kickoff and decision record items already cover the rest of the usual template list.
//
// Each entry's plans() returns canvas operation plans the engine's own applier draws, so a copy
// opens as a slate the canvas made. Positions come from the small layouts below (rows, columns and
// rings measured from their words), never typed note by note. Every template is filled with a
// worked example to replace, carries Noun Project icons (architecture/role-icons.mjs, public domain)
// grouped with their notes, and the retro and sprint plan carry a smart component board.
import { ROLE_ICONS } from '../architecture/role-icons.mjs'
import { fitLines, wordsHeight } from './meetings.mjs'

const OPS = 50
const FONT = 'Manrope'
const TITLE_FONT = 'Space Grotesk'
const INK = '#0f172a'

// The room a board of lanes keeps on a slate (the engine's workshopReserve: up to five lanes wide).
export const TEMPLATE_BOARD_ROOM = 1220

// Colors by meaning: a pale fill, a strong border, an even paler sticky.
const C = Object.freeze({
  green: { fill: '#dcfce7', border: '#16a34a', pale: '#f0fdf4', ink: '#14532d' },
  red: { fill: '#fee2e2', border: '#dc2626', pale: '#fef2f2', ink: '#7f1d1d' },
  blue: { fill: '#dbeafe', border: '#2563eb', pale: '#eff6ff', ink: '#1e3a8a' },
  amber: { fill: '#fef3c7', border: '#d97706', pale: '#fffbeb', ink: '#78350f' },
  violet: { fill: '#ede9fe', border: '#7c3aed', pale: '#f5f3ff', ink: '#4c1d95' },
  teal: { fill: '#ccfbf1', border: '#0d9488', pale: '#f0fdfa', ink: '#134e4a' },
  pink: { fill: '#fce7f3', border: '#db2777', pale: '#fdf2f8', ink: '#831843' },
  slate: { fill: '#f1f5f9', border: '#475569', pale: '#f8fafc', ink: '#0f172a' },
})

/** A drawing under way: its operations in order and the boxes its notes take. */
function drawing() {
  const ops = []
  const boxes = new Map()
  const note = (id, { x, y, width, height, text = '', shape = 'roundedrectangle', style = {} }) => {
    if (boxes.has(id)) throw new Error(`note ${id} twice`)
    const h = height ?? wordsHeight(text, width, style.fontSize ?? 16)
    ops.push({ kind: 'add_nodes', count: 1, ids: [id], shape, text, x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(h), style: { fontFamily: FONT, foregroundColor: INK, ...style } })
    boxes.set(id, { x, y, width, height: h })
    return { x, y, width, height: h }
  }
  // A Noun Project icon on a note: its outline in `color`, centered at (cx, cy) of the note, grouped with it.
  const icon = (holder, key, { cx = 0.5, cy = 0.3, size = 40, color }) => {
    const glyph = ROLE_ICONS[key]
    if (!glyph) throw new Error(`no icon ${key}`)
    const box = boxes.get(holder)
    const width = Math.max(20, Math.round(glyph.aspect >= 1 ? size : size * glyph.aspect))
    const height = Math.max(20, Math.round(glyph.aspect >= 1 ? size / glyph.aspect : size))
    ops.push({
      kind: 'add_nodes', count: 1, ids: [`${holder}-icon`], text: '',
      shape: { name: glyph.name, d: glyph.d, fillRule: glyph.fillRule === 'evenodd' ? 'evenodd' : 'nonzero' },
      x: Math.round(box.x + box.width * cx - width / 2), y: Math.round(box.y + box.height * cy - height / 2), width, height,
      style: { backgroundColor: color, borderColor: color, borderWidth: 0, groupId: holder },
    })
  }
  // An icon pinned near a note's top-right corner, clear of words that start at the left.
  const cornerIcon = (holder, key, color, size = 34) => {
    const box = boxes.get(holder)
    icon(holder, key, { cx: (box.width - 14 - size / 2) / box.width, cy: (14 + size / 2) / box.height, size, color })
  }
  // ends: { fromEnd, toEnd } pins a line's ends to sides, so a line between two notes in a row runs level.
  const connect = (from, to, style = {}, ends) => {
    ops.push({ kind: 'connect_nodes', from: { ids: [from] }, to: { ids: [to] }, style: { lineColor: '#475569', lineWidth: 3, lineType: 'straight', showChildArrow: true, ...style } })
    if (ends) ops.push({ kind: 'update_connections', from: { ids: [from] }, to: { ids: [to] }, changes: ends })
  }
  const plans = (message) => {
    const out = []
    for (let k = 0; k < ops.length; k += OPS) out.push({ message, operations: ops.slice(k, k + OPS) })
    return out
  }
  const bounds = () => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (const b of boxes.values()) {
      x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.width); y1 = Math.max(y1, b.y + b.height)
    }
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
  }
  return { note, icon, cornerIcon, connect, plans, bounds, boxes }
}

// A title band: the name in large type on a dark band, a line under it saying how to use it.
function titleBand(d, { id, title, lede, width, color, icon = 'users' }) {
  d.note(id, { x: 0, y: 0, width, height: 150, text: '', style: { backgroundColor: color, borderColor: color, borderWidth: 0 } })
  d.note(`${id}-name`, { x: 120, y: 22, width: width - 160, height: 64, shape: 'rectangle', text: title, style: { fontFamily: TITLE_FONT, fontSize: 44, foregroundColor: '#ffffff', backgroundColor: color, borderWidth: 0, textXAlign: 'left', textYAlign: 'middle', groupId: id } })
  d.note(`${id}-lede`, { x: 120, y: 88, width: width - 160, height: 44, shape: 'rectangle', text: lede, style: { fontSize: 19, foregroundColor: '#e2e8f0', backgroundColor: color, borderWidth: 0, textXAlign: 'left', textYAlign: 'top', groupId: id } })
  d.icon(id, icon, { cx: 54 / width, cy: 0.5, size: 64, color: '#ffffff' })
}

// A sticky note: pale, a thin border, a soft shadow, words from the top left.
const stickyStyle = (color, extra = {}) => ({ backgroundColor: color.pale, borderColor: color.border, borderWidth: 1, fontSize: 15, textXAlign: 'left', textYAlign: 'top', effect: 'dropShadow', ...extra })

// A step in a row: number and name at the bottom, its icon above, joined to the step before it.
function stepRow(d, prefix, steps, { x = 0, y, width, height = 140, gap = 40, color }) {
  const stepWidth = (width - gap * (steps.length - 1)) / steps.length
  steps.forEach((step, k) => {
    const id = `${prefix}-step-${k + 1}`
    const tone = step.color || color
    d.note(id, { x: x + k * (stepWidth + gap), y, width: stepWidth, height, text: `${k + 1}. ${step.title}\n${step.line}`, style: { backgroundColor: tone.fill, borderColor: tone.border, borderWidth: 3, fontSize: 17, textYAlign: 'bottom' } })
    d.icon(id, step.icon, { cy: 0.27, size: 40, color: tone.border })
    if (k > 0) d.connect(`${prefix}-step-${k}`, id, { lineColor: '#334155' }, { fromEnd: 'right', toEnd: 'left' })
  })
  return y + height
}

// A "how to use it" note: dashed, quiet, beside or under the drawing.
const howStyle = { backgroundColor: '#f8fafc', borderColor: '#94a3b8', borderWidth: 1, borderStyle: 'dashed', fontSize: 15, textXAlign: 'left', textYAlign: 'top' }

// A board's lanes and cards: the Team board's own model (lanes, cards in order).
function laneBoard(title, lanes, cards) {
  return {
    version: 1,
    title,
    lanes: lanes.map(([id, label]) => ({ id, label })),
    cards: cards.map(([label, laneId], k) => ({ id: `card-${k + 1}`, label, laneId, order: String.fromCharCode(65 + k) })),
  }
}

// ---------- Start, stop, continue retro ----------

const RETRO_STEPS = [
  { title: 'Write alone', line: '5 min: one idea per card', icon: 'brush', color: C.amber },
  { title: 'Read and group', line: '10 min: cluster the same ideas', icon: 'grid', color: C.violet },
  { title: 'Pick two actions', line: '10 min: one owner each', icon: 'export', color: C.teal },
]

/** The board the retro runs on: Start, Stop and Continue, with example cards to replace. */
export function retroBoard() {
  return laneBoard('Start, stop, continue', [['start', 'Start'], ['stop', 'Stop'], ['continue', 'Continue']], [
    ['Demo work in progress every Friday', 'start'],
    ['Write the goal at the top of every ticket', 'start'],
    ['Starting new work before reviews are done', 'stop'],
    ['Meetings without an agenda', 'stop'],
    ['Pairing on tricky bugs', 'continue'],
    ['The 10-minute daily check-in', 'continue'],
  ])
}

/** The retro drawn: { plans, bounds, board }. */
export function retroDrawing() {
  const d = drawing()
  const width = 1640
  titleBand(d, { id: 'retro-title', title: 'Start, stop, continue', lede: 'A 30-minute retro: what to start doing, what to stop, what to keep.', width, color: '#14532d', icon: 'pulse' })
  const stepsBottom = stepRow(d, 'retro', RETRO_STEPS, { y: 200, width: TEMPLATE_BOARD_ROOM, color: C.green })
  const boardY = stepsBottom + 60
  const tipX = TEMPLATE_BOARD_ROOM + 40
  d.note('retro-how', {
    x: tipX, y: 200, width: width - tipX, height: stepsBottom - 200, text: 'The prompt\nLooking back at the last two weeks, what should we start, stop and continue?',
    style: { backgroundColor: C.green.pale, borderColor: C.green.border, borderWidth: 2, fontSize: 17, textXAlign: 'left', textYAlign: 'top' },
  })
  d.note('retro-rules', {
    x: tipX, y: boardY, width: width - tipX,
    text: 'How to run it\nEveryone writes alone first, so the loudest voice does not set the list.\nRead the cards out, then drag the same ideas together.\nAgree on two actions at most, each with one owner, and check them at the next retro.\nAsk the agent to "group these cards and suggest two actions" when the board fills up.',
    style: howStyle,
  })
  return { plans: d.plans('Drew a start, stop, continue retro'), bounds: d.bounds(), board: { workshop: retroBoard(), origin: { x: 0, y: boardY } } }
}

// ---------- Sprint planning ----------

const SPRINT_STEPS = [
  { title: 'Agree the goal', line: 'one sentence', icon: 'pulse' },
  { title: 'Check capacity', line: 'days in, minus days off', icon: 'users' },
  { title: 'Pull the work', line: 'top of the backlog first', icon: 'inbox' },
  { title: 'Commit', line: 'say what is in and out', icon: 'export' },
]

/** The sprint's board: the backlog pulled in, then To do, Doing, Done (the Team board's lanes). */
export function sprintBoard() {
  return laneBoard('Sprint board', [['backlog', 'Sprint backlog'], ['todo', 'To do'], ['doing', 'Doing'], ['done', 'Done']], [
    ['Saved searches: add a share link', 'backlog'],
    ['Export a search to a spreadsheet', 'backlog'],
    ['Search results load in under a second', 'todo'],
    ['Filter results by date and owner', 'todo'],
    ['Empty search shows recent items', 'doing'],
    ['Fix: search ignores accented letters', 'done'],
  ])
}

/** The sprint plan drawn: { plans, bounds, board }. */
export function sprintDrawing() {
  const d = drawing()
  const width = 1640
  titleBand(d, { id: 'sprint-title', title: 'Sprint planning', lede: 'Two weeks, one goal: plan the sprint in under an hour.', width, color: '#1e3a8a', icon: 'speed' })
  const top = 200
  const facts = [
    { key: 'goal', width: 700, color: C.blue, icon: 'search', text: 'Sprint goal\nPeople find what they need in search on the first try.' },
    { key: 'capacity', width: 430, color: C.violet, icon: 'users', text: 'Capacity\n5 people × 9 days = 45 days\nminus 6 days off and support = 39' },
    { key: 'dates', width: 430, color: C.amber, icon: 'clock', text: 'Dates\nStarts Monday the 3rd\nReview and retro Friday the 14th' },
  ]
  let x = 0
  for (const fact of facts) {
    const id = `sprint-${fact.key}`
    d.note(id, { x, y: top, width: fact.width, height: 150, text: fact.text, style: { backgroundColor: fact.color.fill, borderColor: fact.color.border, borderWidth: 3, fontSize: fact.key === 'goal' ? 22 : 17, textXAlign: 'left', textYAlign: 'top' } })
    d.cornerIcon(id, fact.icon, fact.color.border)
    x += fact.width + 40
  }
  const stepsBottom = stepRow(d, 'sprint', SPRINT_STEPS, { y: top + 190, width: TEMPLATE_BOARD_ROOM, height: 130, color: C.blue })
  const boardY = stepsBottom + 60
  const tipX = TEMPLATE_BOARD_ROOM + 40
  d.note('sprint-out', {
    x: tipX, y: top + 190, width: width - tipX, height: 130, text: 'Not this sprint\nsearch inside attached files\nthe new search page design',
    style: { backgroundColor: C.slate.pale, borderColor: C.slate.border, borderWidth: 2, fontSize: 16, textXAlign: 'left', textYAlign: 'top' },
  })
  d.note('sprint-how', {
    x: tipX, y: boardY, width: width - tipX,
    text: 'How to run it\nThe product owner brings the goal and an ordered backlog. The team decides how much fits.\nStop pulling work when the estimates reach capacity, not before.\nAnything left goes under "Not this sprint", so everyone knows.\nAsk the agent to "check this sprint fits our capacity" before you commit.',
    style: howStyle,
  })
  return { plans: d.plans('Drew a sprint plan'), bounds: d.bounds(), board: { workshop: sprintBoard(), origin: { x: 0, y: boardY } } }
}

// ---------- Brainstorm with votes ----------

const BRAINSTORM_IDEAS = [
  { text: 'a welcome checklist that ticks itself off', votes: 5, color: C.amber },
  { text: 'a 3-minute video on the first screen', votes: 1, color: C.pink },
  { text: 'import from the tool they use now', votes: 4, color: C.blue },
  { text: 'sample data so nothing starts empty', votes: 3, color: C.green },
  { text: 'a live chat in the first week', votes: 0, color: C.violet },
  { text: 'invite a teammate on day one', votes: 2, color: C.teal },
  { text: 'a weekly tips email', votes: 0, color: C.amber },
  { text: 'set it up together on a call', votes: 1, color: C.pink },
]

/** The ideas with the most votes, most first (ties keep the order they were written in). */
export function topIdeas(ideas = BRAINSTORM_IDEAS, count = 3) {
  return ideas.map((idea, k) => ({ ...idea, k })).sort((a, b) => b.votes - a.votes || a.k - b.k).slice(0, count)
}

/** The brainstorm drawn: { plans, bounds }. */
export function brainstormDrawing() {
  const d = drawing()
  const width = 1640
  titleBand(d, { id: 'idea-title', title: 'Brainstorm with votes', lede: 'Many ideas fast, then three dots each to pick the best.', width, color: '#4c1d95', icon: 'bolt' })
  d.note('idea-question', {
    x: 0, y: 200, width, height: 110, text: 'How might we help new customers get value in their first week?',
    style: { backgroundColor: C.violet.fill, borderColor: C.violet.border, borderWidth: 3, fontFamily: TITLE_FONT, fontSize: 28, foregroundColor: C.violet.ink },
  })
  d.icon('idea-question', 'search', { cx: 40 / width, cy: 0.5, size: 44, color: C.violet.border })
  const stepsBottom = stepRow(d, 'idea', [
    { title: 'Write alone', line: '7 min: one idea per sticky', icon: 'brush', color: C.amber },
    { title: 'Share and group', line: 'read each one out, no debate yet', icon: 'grid', color: C.blue },
    { title: 'Vote', line: 'three dots each, any mix', icon: 'pointer', color: C.green },
  ], { y: 350, width, height: 120, color: C.violet })
  // The ideas: a grid of stickies, each with its votes as dots along its foot.
  const top = stepsBottom + 50
  const cols = 4
  const w = 290
  const h = 150
  const gap = 24
  BRAINSTORM_IDEAS.forEach((idea, k) => {
    const id = `idea-${k + 1}`
    const x = (k % cols) * (w + gap)
    const y = top + Math.floor(k / cols) * (h + gap)
    d.note(id, { x, y, width: w, height: h, shape: 'rectangle', text: fitLines(idea.text, w, 17), style: stickyStyle(idea.color, { fontSize: 17 }) })
    for (let v = 0; v < idea.votes; v += 1) {
      d.note(`${id}-vote-${v + 1}`, { x: x + 14 + v * 26, y: y + h - 34, width: 20, height: 20, shape: 'circle', text: '', style: { backgroundColor: '#7c3aed', borderColor: '#4c1d95', borderWidth: 1, groupId: id } })
    }
  })
  // The top three, ranked, in a frame to the right of the grid.
  const frameX = cols * (w + gap) + 30
  const frameW = width - frameX
  const frameH = 2 * h + gap
  d.note('idea-top', { x: frameX, y: top, width: frameW, height: frameH, text: 'Top picks', style: { backgroundColor: '#faf5ff', borderColor: C.violet.border, borderWidth: 2, fontFamily: TITLE_FONT, fontSize: 22, textXAlign: 'left', textYAlign: 'top', foregroundColor: C.violet.ink } })
  d.cornerIcon('idea-top', 'speed', C.violet.border)
  topIdeas().forEach((idea, k) => {
    d.note(`idea-top-${k + 1}`, {
      x: frameX + 16, y: top + 60 + k * 84, width: frameW - 32, height: 72, shape: 'rectangle', text: fitLines(`${k + 1}. ${idea.text} (${idea.votes})`, frameW - 32, 15),
      style: stickyStyle(C.violet, { textYAlign: 'middle' }),
    })
  })
  d.note('idea-how', {
    x: 0, y: top + frameH + 40, width,
    text: 'Quantity first: no idea is judged until the votes are in. Turn the top picks into next steps with one owner each. Ask the agent to "group these ideas into themes" or "add ten more ideas" when the wall runs dry.',
    style: howStyle,
  })
  return { plans: d.plans('Drew a brainstorm with votes'), bounds: d.bounds() }
}

// ---------- SWOT analysis ----------

const SWOT = [
  { key: 'strengths', title: 'Strengths', line: 'inside, helps', color: C.green, icon: 'bolt', notes: ['loyal customers who refer friends', 'fastest setup in the market', 'a small team that ships weekly'] },
  { key: 'weaknesses', title: 'Weaknesses', line: 'inside, hurts', color: C.amber, icon: 'bucket', notes: ['no mobile app yet', 'one person knows billing', 'support only in business hours'] },
  { key: 'opportunities', title: 'Opportunities', line: 'outside, helps', color: C.blue, icon: 'globe', notes: ['schools asking for team plans', 'a rival is shutting down', 'partners want an integration'] },
  { key: 'threats', title: 'Threats', line: 'outside, hurts', color: C.red, icon: 'padlock', notes: ['a large player copying the core feature', 'new privacy rules in two markets', 'rising hosting costs'] },
]

/** The SWOT drawn: { plans, bounds }. */
export function swotDrawing() {
  const d = drawing()
  const labelW = 120
  const qW = 660
  const qH = 300
  const gap = 40
  const width = labelW + 20 + 2 * qW + gap
  titleBand(d, { id: 'swot-title', title: 'SWOT analysis', lede: 'What helps and what hurts, inside the team and outside it.', width, color: '#0f172a', icon: 'grid' })
  const gridX = labelW + 20
  const headY = 200
  const gridY = headY + 70
  ;[['helpful', 'Helpful', C.green], ['harmful', 'Harmful', C.red]].forEach(([key, label, tone], k) => {
    d.note(`swot-${key}`, { x: gridX + k * (qW + gap), y: headY, width: qW, height: 50, shape: 'rectangle', text: label, style: { backgroundColor: '#ffffff', borderColor: tone.border, borderWidth: 0, fontFamily: TITLE_FONT, fontSize: 22, foregroundColor: tone.ink } })
  })
  ;[['inside', 'Inside\nthe team'], ['outside', 'Outside\nthe team']].forEach(([key, label], k) => {
    d.note(`swot-${key}`, { x: 0, y: gridY + k * (qH + gap), width: labelW, height: qH, text: label, style: { backgroundColor: C.slate.fill, borderColor: C.slate.border, borderWidth: 0, fontFamily: TITLE_FONT, fontSize: 18 } })
  })
  SWOT.forEach((part, k) => {
    const id = `swot-${part.key}`
    const x = gridX + (k % 2) * (qW + gap)
    const y = gridY + Math.floor(k / 2) * (qH + gap)
    d.note(id, { x, y, width: qW, height: qH, text: `${part.title}\n${part.line}`, style: { backgroundColor: part.color.fill, borderColor: part.color.border, borderWidth: 3, fontFamily: TITLE_FONT, fontSize: 22, textXAlign: 'left', textYAlign: 'top', foregroundColor: part.color.ink } })
    d.cornerIcon(id, part.icon, part.color.border, 40)
    const sW = (qW - 2 * 20 - 2 * 16) / 3
    part.notes.forEach((text, n) => {
      d.note(`${id}-${n + 1}`, { x: x + 20 + n * (sW + 16), y: y + 110, width: sW, height: qH - 130, shape: 'rectangle', text: fitLines(text, sW, 17), style: stickyStyle(part.color, { backgroundColor: '#ffffff', fontSize: 17 }) })
    })
  })
  d.note('swot-next', {
    x: gridX, y: gridY + 2 * qH + gap + 40, width: 2 * qW + gap,
    text: 'Next moves\nUse a strength to grab an opportunity: offer schools a fast-setup team plan.\nFix the weakness a threat would hit hardest: get a second person trained on billing.\nAsk the agent to "suggest three moves from this SWOT" when the grid is full.',
    style: { ...howStyle, borderStyle: 'solid', borderColor: C.slate.border, fontSize: 16 },
  })
  return { plans: d.plans('Drew a SWOT analysis'), bounds: d.bounds() }
}

// ---------- Lean canvas ----------

const LEAN = {
  problem: { n: 1, title: 'Problem', color: C.red, icon: 'bolt', lines: ['families decide dinner at 6 pm, tired', 'food bought for plans that never happen', 'the same five meals every week', 'today they use notes apps, recipe sites and guesswork'] },
  segments: { n: 2, title: 'Customer segments', color: C.blue, icon: 'users', lines: ['parents of two or more children', 'households where both parents work', 'first fans: parents active in school groups'] },
  value: { n: 3, title: 'Unique value proposition', color: C.violet, icon: 'pulse', big: true, lines: ['a week of dinners planned in five minutes, with the shopping list done', 'in short: a family cook’s plan, without the cook'] },
  solution: { n: 4, title: 'Solution', color: C.green, icon: 'puzzle', lines: ['plans from what the family likes', 'one shared shopping list', 'leftover-aware recipes'] },
  channels: { n: 5, title: 'Channels', color: C.teal, icon: 'broadcast', lines: ['school newsletters', 'parent groups online', 'invite a co-parent'] },
  revenue: { n: 6, title: 'Revenue streams', color: C.green, icon: 'database', lines: ['monthly plan at 6 dollars', 'yearly plan at 50 dollars', 'grocery partner fees later'] },
  costs: { n: 7, title: 'Cost structure', color: C.amber, icon: 'bucket', lines: ['two developers and a designer', 'recipe licensing', 'hosting and app store fees'] },
  metrics: { n: 8, title: 'Key metrics', color: C.amber, icon: 'speed', lines: ['plans made each week', 'lists used in the store', 'families still active at day 30'] },
  advantage: { n: 9, title: 'Unfair advantage', color: C.pink, icon: 'padlock', lines: ['taste data from every family', 'school partnerships'] },
}

/** The lean canvas drawn: { plans, bounds }. */
export function leanDrawing() {
  const d = drawing()
  const colW = 300
  const gap = 16
  const width = 5 * colW + 4 * gap
  titleBand(d, { id: 'lean-title', title: 'Lean canvas', lede: 'A business on one page. Fill the boxes in number order. Example: a family meal planner.', width, color: '#4c1d95', icon: 'package' })
  const top = 200
  const full = 560
  const half = (full - gap) / 2
  const colX = (k) => k * (colW + gap)
  const box = (key, x, y, w, h) => {
    const part = LEAN[key]
    const id = `lean-${key}`
    const size = part.big ? 20 : 15
    const text = `${part.n}. ${part.title}\n\n${part.lines.map((line) => fitLines(`• ${line}`, w, size)).join('\n')}`
    d.note(id, { x, y, width: w, height: h, text, style: { backgroundColor: part.color.pale, borderColor: part.color.border, borderWidth: 2, fontSize: size, textXAlign: 'left', textYAlign: 'top' } })
    d.cornerIcon(id, part.icon, part.color.border, 30)
  }
  box('problem', colX(0), top, colW, full)
  box('solution', colX(1), top, colW, half)
  box('metrics', colX(1), top + half + gap, colW, half)
  box('value', colX(2), top, colW, full)
  box('advantage', colX(3), top, colW, half)
  box('channels', colX(3), top + half + gap, colW, half)
  box('segments', colX(4), top, colW, full)
  const bottomY = top + full + gap
  const bottomW = (width - gap) / 2
  box('costs', 0, bottomY, bottomW, 190)
  box('revenue', bottomW + gap, bottomY, bottomW, 190)
  d.note('lean-how', {
    x: 0, y: bottomY + 190 + 30, width,
    text: 'Write each box as a guess to test, not a fact. Start with the problem and the customer: the rest follows from them. Ask the agent to "find the riskiest guess on this canvas" before you build anything.',
    style: howStyle,
  })
  return { plans: d.plans('Drew a lean canvas'), bounds: d.bounds() }
}

// ---------- User story map ----------

const STORY_MAP = [
  { title: 'Find products', icon: 'search', step: 'search or browse aisles', r1: ['search by name'], r2: ['filter by diet', 'reorder past baskets'] },
  { title: 'Fill the basket', icon: 'inbox', step: 'add, change amounts', r1: ['add and remove items'], r2: ['swap for a cheaper brand'] },
  { title: 'Check out', icon: 'padlock', step: 'pay and pick a slot', r1: ['pay by card', 'pick a delivery slot'], r2: ['save a card for next time'] },
  { title: 'Get delivery', icon: 'export', step: 'track the driver', r1: ['text when it is on the way'], r2: ['live map of the driver'] },
  { title: 'Get help', icon: 'broadcast', step: 'fix a missing item', r1: ['report a missing item'], r2: ['instant refund for small items'] },
]

/** The user story map drawn: { plans, bounds }. */
export function storyMapDrawing() {
  const d = drawing()
  const colW = 280
  const gap = 40
  const width = 40 + STORY_MAP.length * colW + (STORY_MAP.length - 1) * gap
  titleBand(d, { id: 'story-title', title: 'User story map', lede: 'The journey along the top, the work under it, sliced into releases. Example: grocery delivery.', width, color: '#1e3a8a', icon: 'hierarchy' })
  const colX = (k) => 20 + k * (colW + gap)
  STORY_MAP.forEach((step, k) => {
    const id = `story-act-${k + 1}`
    d.note(id, { x: colX(k), y: 200, width: colW, height: 100, text: step.title, style: { backgroundColor: C.blue.fill, borderColor: C.blue.border, borderWidth: 3, fontFamily: TITLE_FONT, fontSize: 21, textYAlign: 'bottom', foregroundColor: C.blue.ink } })
    d.icon(id, step.icon, { cy: 0.32, size: 36, color: C.blue.border })
    if (k > 0) d.connect(`story-act-${k}`, id, { lineColor: C.blue.border }, { fromEnd: 'right', toEnd: 'left' })
    d.note(`story-step-${k + 1}`, { x: colX(k), y: 330, width: colW, height: 70, shape: 'rectangle', text: step.step, style: stickyStyle(C.amber, { backgroundColor: C.amber.fill, fontSize: 16, textXAlign: 'middle', textYAlign: 'middle' }) })
  })
  const release = (key, label, y, color, pick) => {
    const rows = Math.max(...STORY_MAP.map((s) => pick(s).length))
    const height = 60 + rows * 86
    d.note(`story-${key}`, { x: 0, y, width, height, text: label, style: { backgroundColor: color.pale, borderColor: color.border, borderWidth: 2, borderStyle: 'dashed', fontSize: 17, textXAlign: 'left', textYAlign: 'top', foregroundColor: color.ink } })
    STORY_MAP.forEach((step, k) => pick(step).forEach((text, n) => {
      d.note(`story-${key}-${k + 1}-${n + 1}`, { x: colX(k) + 10, y: y + 50 + n * 86, width: colW - 20, height: 74, shape: 'rectangle', text: fitLines(text, colW - 20, 15), style: stickyStyle(color, { backgroundColor: '#ffffff', textYAlign: 'middle' }) })
    }))
    return y + height
  }
  const r1Bottom = release('r1', 'Release 1: the smallest thing a customer can use end to end', 440, C.green, (s) => s.r1)
  const r2Bottom = release('r2', 'Release 2: faster and easier', r1Bottom + 30, C.violet, (s) => s.r2)
  d.note('story-how', {
    x: 0, y: r2Bottom + 30, width,
    text: 'Read the top row left to right as one customer’s day. Put stories under the step they help, most needed at the top, then draw the release lines. Ask the agent to "find the gaps in this journey" to see what is missing.',
    style: howStyle,
  })
  return { plans: d.plans('Drew a user story map'), bounds: d.bounds() }
}

// ---------- Mind map ----------

const MIND = {
  center: 'Launch the new app',
  branches: [
    { title: 'Audience', color: C.blue, icon: 'users', leaves: ['busy team leads', 'current customers'] },
    { title: 'Message', color: C.violet, icon: 'broadcast', leaves: ['plan in minutes', 'works with your tools'] },
    { title: 'Channels', color: C.teal, icon: 'globe', leaves: ['email to customers', 'launch-day video'] },
    { title: 'Timeline', color: C.amber, icon: 'clock', leaves: ['beta in May', 'public in June'] },
    { title: 'Budget', color: C.green, icon: 'database', leaves: ['ads: 10,000 dollars', 'events: 4,000 dollars'] },
    { title: 'Risks', color: C.red, icon: 'bolt', leaves: ['app store review delay', 'support load on day one'] },
  ],
}

/** The mind map drawn: { plans, bounds }. Branches on an oval ring around the center, two leaves each further out. */
export function mindMapDrawing() {
  const d = drawing()
  const branchW = 230
  const branchH = 80
  const leafW = 210
  const leafH = 58
  const ring = { rx: 430, ry: 250 }
  const outer = { rx: 790, ry: 420 }
  const spread = 17
  const rad = (deg) => (deg * Math.PI) / 180
  const n = MIND.branches.length
  // Centers relative to the middle; the drawing is shifted so it starts at the left edge, under the title.
  const placed = MIND.branches.map((branch, k) => {
    const angle = (360 / n) * k
    const at = (r, deg) => ({ x: r.rx * Math.cos(rad(deg)), y: r.ry * Math.sin(rad(deg)) })
    return { branch, angle, center: at(ring, angle), leaves: branch.leaves.map((text, j) => ({ text, center: at(outer, angle + (j === 0 ? -spread : spread)) })) }
  })
  const left = Math.min(...placed.flatMap((p) => p.leaves.map((l) => l.center.x - leafW / 2)))
  const right = Math.max(...placed.flatMap((p) => p.leaves.map((l) => l.center.x + leafW / 2)))
  const topMost = Math.min(...placed.flatMap((p) => p.leaves.map((l) => l.center.y - leafH / 2)))
  const width = Math.round(right - left)
  titleBand(d, { id: 'mind-title', title: 'Mind map', lede: 'One idea in the middle, the big themes around it, details at the edges.', width, color: '#134e4a', icon: 'hierarchy' })
  const ox = -left
  const oy = 200 - topMost
  const centerW = 300
  const centerH = 130
  d.note('mind-center', { x: ox - centerW / 2, y: oy - centerH / 2, width: centerW, height: centerH, shape: 'ellipse', text: MIND.center, style: { backgroundColor: '#134e4a', borderColor: '#134e4a', borderWidth: 0, fontFamily: TITLE_FONT, fontSize: 24, foregroundColor: '#ffffff' } })
  placed.forEach((p, k) => {
    const id = `mind-branch-${k + 1}`
    const tone = p.branch.color
    d.note(id, { x: ox + p.center.x - branchW / 2, y: oy + p.center.y - branchH / 2, width: branchW, height: branchH, text: p.branch.title, style: { backgroundColor: tone.fill, borderColor: tone.border, borderWidth: 3, fontFamily: TITLE_FONT, fontSize: 20, foregroundColor: tone.ink } })
    d.icon(id, p.branch.icon, { cx: 30 / branchW, cy: 0.5, size: 30, color: tone.border })
    d.connect('mind-center', id, { lineColor: tone.border, lineWidth: 4, lineType: 'bezier', showChildArrow: false })
    p.leaves.forEach((leaf, j) => {
      const leafId = `${id}-leaf-${j + 1}`
      d.note(leafId, { x: ox + leaf.center.x - leafW / 2, y: oy + leaf.center.y - leafH / 2, width: leafW, height: leafH, shape: 'rectangle', text: fitLines(leaf.text, leafW, 15), style: stickyStyle(tone, { textXAlign: 'middle', textYAlign: 'middle' }) })
      d.connect(id, leafId, { lineColor: tone.border, lineWidth: 2, lineType: 'straight', showChildArrow: false })
    })
  })
  const bottom = Math.max(...placed.flatMap((p) => p.leaves.map((l) => oy + l.center.y + leafH / 2)))
  d.note('mind-how', {
    x: 0, y: bottom + 30, width,
    text: 'Say it in a few words per note, and keep one color per theme. Ask the agent to "add three ideas to Risks" or "turn this map into a plan".',
    style: howStyle,
  })
  return { plans: d.plans('Drew a mind map'), bounds: d.bounds() }
}

// ---------- Flowchart ----------

/** The flowchart drawn: { plans, bounds }. A refund request from first ask to the confirmation, with a legend. */
export function flowchartDrawing() {
  const d = drawing()
  const width = 1500
  titleBand(d, { id: 'flow-title', title: 'Flowchart', lede: 'Each step in order, each question with its answers. Example: a refund request.', width, color: '#0f172a', icon: 'hierarchy' })
  // The legend: what each shape means, in a frame on the left.
  const legend = [
    { key: 'ends', shape: 'ellipse', text: 'Start or end', color: C.slate, h: 60 },
    { key: 'step', shape: 'roundedrectangle', text: 'A step', color: C.blue, h: 60 },
    { key: 'question', shape: 'diamond', text: 'A question', color: C.amber, h: 90 },
    { key: 'io', shape: 'parallelogram', text: 'Something in or out', color: C.violet, h: 60 },
  ]
  const legendH = 70 + legend.reduce((sum, item) => sum + item.h + 22, 0)
  d.note('flow-legend', { x: 0, y: 200, width: 320, height: legendH, text: 'How to read it', style: { backgroundColor: '#ffffff', borderColor: '#94a3b8', borderWidth: 2, fontFamily: TITLE_FONT, fontSize: 20, textXAlign: 'left', textYAlign: 'top' } })
  let ly = 260
  for (const item of legend) {
    d.note(`flow-legend-${item.key}`, { x: 30, y: ly, width: 260, height: item.h, shape: item.shape, text: item.text, style: { backgroundColor: item.color.fill, borderColor: item.color.border, borderWidth: 2, fontSize: 15 } })
    ly += item.h + 22
  }
  const mainX = 700
  const sideX = 1140
  const shape = (id, { cx, y, w = 300, h = 100, shape: kind = 'roundedrectangle', text, color, icon }) => {
    d.note(id, { x: cx - w / 2, y, width: w, height: h, shape: kind, text, style: { backgroundColor: color.fill, borderColor: color.border, borderWidth: 3, fontSize: 16, ...(icon && { textYAlign: 'bottom' }) } })
    if (icon) d.icon(id, icon, { cy: 0.3, size: 32, color: color.border })
  }
  shape('flow-start', { cx: mainX, y: 200, h: 70, shape: 'ellipse', text: 'Start', color: C.slate })
  shape('flow-ask', { cx: mainX, y: 310, shape: 'parallelogram', text: 'Customer asks for a refund', color: C.violet, icon: 'inbox' })
  shape('flow-check', { cx: mainX, y: 450, w: 320, h: 160, shape: 'diamond', text: 'Bought in the\nlast 30 days?', color: C.amber })
  shape('flow-refund', { cx: mainX, y: 660, text: 'Refund to the original card', color: C.green, icon: 'export' })
  shape('flow-credit', { cx: sideX, y: 660, text: 'Offer store credit instead', color: C.blue, icon: 'database' })
  shape('flow-email', { cx: mainX, y: 820, shape: 'parallelogram', text: 'Send a confirmation email', color: C.violet, icon: 'broadcast' })
  shape('flow-end', { cx: mainX, y: 970, h: 70, shape: 'ellipse', text: 'End', color: C.slate })
  d.connect('flow-start', 'flow-ask')
  d.connect('flow-ask', 'flow-check')
  d.connect('flow-check', 'flow-refund', { label: 'yes', lineColor: C.green.border })
  d.connect('flow-check', 'flow-credit', { label: 'no', lineColor: C.red.border })
  d.connect('flow-refund', 'flow-email')
  d.connect('flow-credit', 'flow-email')
  d.connect('flow-email', 'flow-end')
  d.note('flow-how', {
    x: 960, y: 200, width: width - 960,
    text: 'Keep one shape per step and one question per diamond, and label every answer. Ask the agent to "turn these steps into a flowchart" or to "add what happens when the card is expired".',
    style: howStyle,
  })
  return { plans: d.plans('Drew a flowchart'), bounds: d.bounds() }
}

// ---------- Customer journey map ----------

const JOURNEY_STAGES = [
  { title: 'Discover', icon: 'search', doing: 'hears about it from a friend', thinking: 'will this save me time?', feeling: [3, 'curious'], pain: 'the website is vague on price', idea: 'put the price on the home page' },
  { title: 'Sign up', icon: 'pointer', doing: 'creates an account on a phone', thinking: 'why so many questions?', feeling: [2, 'impatient'], pain: 'eight fields before anything useful', idea: 'ask for an email only' },
  { title: 'First use', icon: 'brush', doing: 'tries to make a first project', thinking: 'where do I start?', feeling: [2, 'lost'], pain: 'an empty screen', idea: 'start from a filled example' },
  { title: 'Get value', icon: 'speed', doing: 'shares a plan with the team', thinking: 'this is what I needed', feeling: [5, 'proud'], pain: 'teammates must sign up to view', idea: 'let guests view a shared link' },
  { title: 'Come back', icon: 'clock', doing: 'opens it every Monday', thinking: 'part of how we work now', feeling: [4, 'confident'], pain: 'no reminder before the meeting', idea: 'a Monday morning summary' },
]

const FEELING_COLOR = (score) => (score >= 4 ? C.green : score === 3 ? C.amber : C.red)

/** The journey map drawn: { plans, bounds }. */
export function journeyDrawing() {
  const d = drawing()
  const labelW = 170
  const colW = 250
  const gap = 16
  const startX = labelW + 20
  const width = startX + JOURNEY_STAGES.length * colW + (JOURNEY_STAGES.length - 1) * gap
  titleBand(d, { id: 'journey-title', title: 'Customer journey map', lede: 'One customer, start to finish: what they do, think and feel at each stage.', width, color: '#831843', icon: 'pointer' })
  const colX = (k) => startX + k * (colW + gap)
  JOURNEY_STAGES.forEach((stage, k) => {
    const id = `journey-stage-${k + 1}`
    d.note(id, { x: colX(k), y: 200, width: colW, height: 100, text: `${k + 1}. ${stage.title}`, style: { backgroundColor: C.pink.fill, borderColor: C.pink.border, borderWidth: 3, fontFamily: TITLE_FONT, fontSize: 20, textYAlign: 'bottom', foregroundColor: C.pink.ink } })
    d.icon(id, stage.icon, { cy: 0.32, size: 34, color: C.pink.border })
    if (k > 0) d.connect(`journey-stage-${k}`, id, { lineColor: C.pink.border }, { fromEnd: 'right', toEnd: 'left' })
  })
  const rows = [
    { key: 'doing', label: 'Doing', cell: (s) => ({ text: s.doing, tone: C.slate }) },
    { key: 'thinking', label: 'Thinking', cell: (s) => ({ text: `“${s.thinking}”`, tone: C.blue }) },
    { key: 'feeling', label: 'Feeling', cell: (s) => ({ text: `${s.feeling[1]}\n${s.feeling[0]} of 5`, tone: FEELING_COLOR(s.feeling[0]), strong: true }) },
    { key: 'pain', label: 'Pain points', cell: (s) => ({ text: s.pain, tone: C.red }) },
    { key: 'ideas', label: 'Ideas', cell: (s) => ({ text: s.idea, tone: C.green }) },
  ]
  const rowH = 100
  const rowGap = 14
  rows.forEach((row, r) => {
    const y = 330 + r * (rowH + rowGap)
    d.note(`journey-${row.key}`, { x: 0, y, width: labelW, height: rowH, text: row.label, style: { backgroundColor: '#1e293b', borderColor: '#1e293b', borderWidth: 0, fontFamily: TITLE_FONT, fontSize: 19, foregroundColor: '#ffffff' } })
    JOURNEY_STAGES.forEach((stage, k) => {
      const { text, tone, strong } = row.cell(stage)
      d.note(`journey-${row.key}-${k + 1}`, { x: colX(k), y, width: colW, height: rowH, shape: 'rectangle', text: text.split('\n').map((line) => fitLines(line, colW, 15)).join('\n'), style: stickyStyle(tone, { backgroundColor: strong ? tone.fill : tone.pale, textXAlign: 'middle', textYAlign: 'middle', ...(strong && { fontSize: 16, foregroundColor: tone.ink }) }) })
    })
  })
  d.note('journey-how', {
    x: 0, y: 330 + rows.length * (rowH + rowGap) + 20, width,
    text: 'Fill it from real interviews or support tickets, not guesses. The lowest feelings point to the first fixes. Ask the agent to "rank these pain points by how many customers they hit".',
    style: howStyle,
  })
  return { plans: d.plans('Drew a customer journey map'), bounds: d.bounds() }
}

// ---------- Meeting agenda and notes ----------

const AGENDA = [
  { title: 'Welcome and goal', minutes: 5, who: 'host' },
  { title: 'Review last week’s actions', minutes: 10, who: 'each owner' },
  { title: 'Pick the launch date', minutes: 20, who: 'product lead' },
  { title: 'Open questions', minutes: 15, who: 'everyone' },
  { title: 'Actions and wrap-up', minutes: 10, who: 'note-taker' },
]

/** The agenda and notes drawn: { plans, bounds }. */
export function agendaDrawing() {
  const d = drawing()
  const width = 1600
  titleBand(d, { id: 'agenda-title', title: 'Meeting agenda and notes', lede: 'Share it before the meeting, write on it during, send it after.', width, color: '#78350f', icon: 'clock' })
  const facts = [
    { key: 'goal', icon: 'pulse', color: C.amber, text: 'Goal\nAgree the launch date and who does what.' },
    { key: 'when', icon: 'clock', color: C.blue, text: 'When and where\nTuesday, 10:00 to 11:00, video call' },
    { key: 'people', icon: 'users', color: C.violet, text: 'People\nhost, note-taker, product, design, support' },
  ]
  const factW = (width - 2 * 20) / 3
  facts.forEach((fact, k) => {
    const id = `agenda-${fact.key}`
    d.note(id, { x: k * (factW + 20), y: 200, width: factW, height: 110, text: fact.text, style: { backgroundColor: fact.color.fill, borderColor: fact.color.border, borderWidth: 2, fontSize: 16, textXAlign: 'left', textYAlign: 'top' } })
    d.cornerIcon(id, fact.icon, fact.color.border, 30)
  })
  const listW = 560
  const itemH = 90
  const itemGap = 32
  AGENDA.forEach((item, k) => {
    const id = `agenda-item-${k + 1}`
    d.note(id, { x: 0, y: 350 + k * (itemH + itemGap), width: listW, height: itemH, text: `${k + 1}. ${item.title}\n${item.minutes} min · ${item.who}`, style: { backgroundColor: '#ffffff', borderColor: C.amber.border, borderWidth: 2, fontSize: 17, textXAlign: 'left', textYAlign: 'middle' } })
    if (k > 0) d.connect(`agenda-item-${k}`, id, { lineColor: C.amber.border, lineWidth: 2 }, { fromEnd: 'bottom', toEnd: 'top' })
  })
  const rightX = listW + 60
  const rightW = width - rightX
  const blocks = [
    { key: 'notes', title: 'Notes', icon: 'brush', color: C.slate, lines: ['design is ready; two screens still need copy', 'support wants one week of training first', 'the app store review takes up to five days'] },
    { key: 'decisions', title: 'Decisions', icon: 'hierarchy', color: C.green, lines: ['launch on June 12, a Wednesday', 'no paid ads until week two'] },
    { key: 'actions', title: 'Actions: owner, date', icon: 'export', color: C.blue, lines: ['finish the screen copy: design, June 2', 'run support training: support lead, June 5', 'submit to the app store: product lead, June 4'] },
  ]
  let y = 350
  for (const block of blocks) {
    const id = `agenda-${block.key}`
    const text = `${block.title}\n${block.lines.map((line) => fitLines(`• ${line}`, rightW - 60, 16)).join('\n')}`
    const box = d.note(id, { x: rightX, y, width: rightW, text, style: { backgroundColor: block.color.pale, borderColor: block.color.border, borderWidth: 2, fontSize: 16, textXAlign: 'left', textYAlign: 'top' } })
    d.cornerIcon(id, block.icon, block.color.border, 30)
    y += box.height + 26
  }
  const listBottom = 350 + AGENDA.length * (itemH + itemGap) - itemGap
  d.note('agenda-how', {
    x: 0, y: Math.max(listBottom, y - 26) + 40, width,
    text: 'Every agenda item gets a time and a person. Every action gets one owner and a date. Ask the agent to "write the follow-up email from these notes" when the meeting ends.',
    style: howStyle,
  })
  return { plans: d.plans('Drew a meeting agenda with notes'), bounds: d.bounds() }
}

// ---------- Decision log ----------

const LOG_COLUMNS = [
  { key: 'date', label: 'Date', width: 130, icon: 'clock' },
  { key: 'decision', label: 'Decision', width: 380, icon: 'hierarchy' },
  { key: 'why', label: 'Why', width: 420, icon: 'search' },
  { key: 'owner', label: 'Owner', width: 170, icon: 'users' },
  { key: 'revisit', label: 'Revisit by', width: 150 },
  { key: 'status', label: 'Status', width: 150 },
]

const LOG_STATUS = Object.freeze({ decided: C.green, review: C.amber, replaced: C.slate })
const LOG_STATUS_WORDS = Object.freeze({ decided: 'decided', review: 'under review', replaced: 'replaced' })

const LOG_ROWS = [
  { date: 'Mar 3', decision: 'Move the weekly release to Thursday', why: 'support is fully staffed on Thursdays and Fridays', owner: 'eng lead', revisit: 'Jun 1', status: 'decided' },
  { date: 'Mar 10', decision: 'Drop the free trial for a free plan', why: 'trials ended before teams saw the value', owner: 'product lead', revisit: 'Apr 30', status: 'review' },
  { date: 'Mar 17', decision: 'Use one database for search and storage', why: 'one less system to run; fast enough at our size', owner: 'platform', revisit: 'when over 1M rows', status: 'decided' },
  { date: 'Mar 24', decision: 'Hire a second support person', why: 'replies take over a day at peak times', owner: 'ops lead', revisit: 'Sep 1', status: 'decided' },
  { date: 'Feb 2', decision: 'Weekly release on Tuesday', why: 'it was when the team was free', owner: 'eng lead', revisit: 'Mar 3', status: 'replaced' },
]

/** The decision log drawn: { plans, bounds }. */
export function decisionLogDrawing() {
  const d = drawing()
  const gap = 8
  const width = LOG_COLUMNS.reduce((sum, c) => sum + c.width, 0) + gap * (LOG_COLUMNS.length - 1)
  titleBand(d, { id: 'log-title', title: 'Decision log', lede: 'Every decision in one place: what, why, who, and when to look again.', width, color: '#1e293b', icon: 'folder' })
  const colX = LOG_COLUMNS.map((_, k) => LOG_COLUMNS.slice(0, k).reduce((sum, c) => sum + c.width + gap, 0))
  LOG_COLUMNS.forEach((col, k) => {
    const id = `log-head-${col.key}`
    d.note(id, { x: colX[k], y: 200, width: col.width, height: 90, shape: 'rectangle', text: col.label, style: { backgroundColor: '#334155', borderColor: '#334155', borderWidth: 0, fontFamily: TITLE_FONT, fontSize: 18, foregroundColor: '#ffffff', textYAlign: col.icon ? 'bottom' : 'middle' } })
    if (col.icon) d.icon(id, col.icon, { cy: 0.32, size: 30, color: '#ffffff' })
  })
  let y = 300
  LOG_ROWS.forEach((row, r) => {
    const cells = LOG_COLUMNS.map((col) => fitLines(col.key === 'status' ? LOG_STATUS_WORDS[row.status] : row[col.key], col.width, 15))
    const height = Math.max(64, ...cells.map((text, k) => wordsHeight(text, LOG_COLUMNS[k].width, 15)))
    LOG_COLUMNS.forEach((col, k) => {
      const status = col.key === 'status'
      const tone = status ? LOG_STATUS[row.status] : r % 2 ? C.slate : { pale: '#ffffff', border: '#cbd5e1' }
      d.note(`log-${r + 1}-${col.key}`, { x: colX[k], y, width: col.width, height, shape: 'rectangle', text: cells[k], style: { backgroundColor: status ? tone.fill : tone.pale, borderColor: status ? tone.border : '#cbd5e1', borderWidth: 1, fontSize: 15, textXAlign: status ? 'middle' : 'left', textYAlign: 'middle', ...(status && { foregroundColor: tone.ink }) } })
    })
    y += height + gap
  })
  d.note('log-how', {
    x: 0, y: y + 30, width,
    text: 'Add a row the day a decision is made, newest at the top. Never delete one: mark it replaced and link the row that replaced it. Ask the agent "what did we decide about releases, and why?" to search the log.',
    style: howStyle,
  })
  return { plans: d.plans('Drew a decision log'), bounds: d.bounds() }
}

// ---------- RACI chart ----------

const RACI_LEGEND = [
  { letter: 'R', name: 'Responsible', line: 'does the work', color: C.blue, icon: 'gear' },
  { letter: 'A', name: 'Accountable', line: 'signs it off: one per task', color: C.violet, icon: 'padlock' },
  { letter: 'C', name: 'Consulted', line: 'asked before', color: C.amber, icon: 'broadcast' },
  { letter: 'I', name: 'Informed', line: 'told after', color: C.slate, icon: 'inbox' },
]

export const RACI_ROLES = ['Product lead', 'Designer', 'Engineering lead', 'Support lead', 'Marketing']

// One row per task: a letter per role, in RACI_ROLES order ('' where a role has no part).
export const RACI_TASKS = [
  { task: 'Write the launch brief', cells: ['A', 'C', 'C', 'I', 'R'] },
  { task: 'Design the new screens', cells: ['A', 'R', 'C', 'I', 'I'] },
  { task: 'Build and test', cells: ['A', 'C', 'R', 'I', ''] },
  { task: 'Train the support team', cells: ['R', '', 'C', 'A', 'I'] },
  { task: 'Write the announcement', cells: ['A', 'I', '', 'C', 'R'] },
  { task: 'Go / no-go call', cells: ['A', 'C', 'R', 'C', 'I'] },
]

/** The RACI chart drawn: { plans, bounds }. */
export function raciDrawing() {
  const d = drawing()
  const taskW = 420
  const roleW = 220
  const gap = 8
  const width = taskW + RACI_ROLES.length * (roleW + gap)
  titleBand(d, { id: 'raci-title', title: 'RACI chart', lede: 'Who does each task, who signs it off, who is asked and who is told.', width, color: '#312e81', icon: 'users' })
  const legendW = (width - 3 * 20) / 4
  RACI_LEGEND.forEach((item, k) => {
    const id = `raci-key-${item.letter.toLowerCase()}`
    d.note(id, { x: k * (legendW + 20), y: 200, width: legendW, height: 100, text: `${item.letter} · ${item.name}\n${item.line}`, style: { backgroundColor: item.color.fill, borderColor: item.color.border, borderWidth: 2, fontSize: 17, textXAlign: 'left', textYAlign: 'middle', foregroundColor: item.color.ink } })
    d.cornerIcon(id, item.icon, item.color.border, 30)
  })
  const top = 340
  const rowH = 70
  const colX = (k) => taskW + gap + k * (roleW + gap)
  d.note('raci-head-task', { x: 0, y: top, width: taskW, height: rowH, shape: 'rectangle', text: 'Task', style: { backgroundColor: '#312e81', borderColor: '#312e81', borderWidth: 0, fontFamily: TITLE_FONT, fontSize: 18, foregroundColor: '#ffffff', textXAlign: 'left' } })
  RACI_ROLES.forEach((role, k) => {
    d.note(`raci-head-${k + 1}`, { x: colX(k), y: top, width: roleW, height: rowH, shape: 'rectangle', text: role, style: { backgroundColor: '#312e81', borderColor: '#312e81', borderWidth: 0, fontFamily: TITLE_FONT, fontSize: 17, foregroundColor: '#ffffff' } })
  })
  const tone = Object.fromEntries(RACI_LEGEND.map((item) => [item.letter, item.color]))
  RACI_TASKS.forEach((row, r) => {
    const y = top + (r + 1) * (rowH + gap)
    d.note(`raci-${r + 1}-task`, { x: 0, y, width: taskW, height: rowH, shape: 'rectangle', text: row.task, style: { backgroundColor: r % 2 ? '#f8fafc' : '#ffffff', borderColor: '#cbd5e1', borderWidth: 1, fontSize: 16, textXAlign: 'left' } })
    row.cells.forEach((letter, k) => {
      const color = tone[letter]
      d.note(`raci-${r + 1}-${k + 1}`, { x: colX(k), y, width: roleW, height: rowH, shape: 'rectangle', text: letter, style: { backgroundColor: color ? color.fill : '#ffffff', borderColor: color ? color.border : '#e2e8f0', borderWidth: 1, fontFamily: TITLE_FONT, fontSize: 24, foregroundColor: color ? color.ink : INK } })
    })
  })
  d.note('raci-how', {
    x: 0, y: top + (RACI_TASKS.length + 1) * (rowH + gap) + 30, width,
    text: 'Exactly one A per task, and at least one R. A row with many Cs is slow; a person with many Rs is overloaded. Ask the agent to "check this chart for gaps and overload".',
    style: howStyle,
  })
  return { plans: d.plans('Drew a RACI chart'), bounds: d.bounds() }
}

// ---------- The entries ----------

export const TEMPLATE_SLATES = Object.freeze([
  {
    slug: 'start-stop-continue-retro',
    title: 'Start, stop, continue retro',
    summary: 'A 30-minute retro: what to start, stop and keep doing, on a board the whole team drags cards on.',
    description: 'A simple retrospective any team can run. Three timed steps (write alone, read and group, pick two actions), the prompt to answer, and a board with Start, Stop and Continue lanes and example cards to replace. Everyone writes before anyone talks, so quiet voices count. Copy it for each retro, or ask the agent to group the cards and suggest two actions.',
    category: 'meetings',
    synonyms: ['retrospective', 'retro', 'start stop continue', 'sprint retro', 'team retro', 'lessons learned', 'agile', 'scrum', 'look back', 'team meeting'],
    plans: () => retroDrawing().plans,
    board: () => retroDrawing().board,
    cardsLike: 'retro-step-1',
    textPadding: 10,
  },
  {
    slug: 'sprint-planning',
    title: 'Sprint planning',
    summary: 'Plan a two-week sprint: the goal, the team’s capacity, four planning steps and a sprint board.',
    description: 'A sprint planning meeting in under an hour. The sprint goal in one sentence, capacity worked out from days in minus time off, the dates of the review and retro, four steps from goal to commitment, a list of what is not in this sprint, and a board (Sprint backlog, To do, Doing, Done) with example cards. Replace the example with your own backlog, or ask the agent to check the sprint fits your capacity.',
    category: 'plan',
    synonyms: ['sprint', 'sprint planning', 'scrum', 'agile', 'iteration', 'backlog', 'capacity', 'sprint goal', 'kanban', 'velocity'],
    plans: () => sprintDrawing().plans,
    board: () => sprintDrawing().board,
    cardsLike: 'sprint-step-1',
    textPadding: 10,
  },
  {
    slug: 'brainstorm-with-votes',
    title: 'Brainstorm with votes',
    summary: 'A question, ideas on sticky notes, three votes each, and the top picks ranked.',
    description: 'A brainstorm that ends with a choice. A "how might we" question at the top, three steps (write alone, share and group, vote), eight example ideas with their votes shown as dots, and the top three ranked in their own frame. Quantity first, judging last. Replace the question and the ideas with yours, or ask the agent to group the ideas into themes or add more.',
    category: 'decide',
    synonyms: ['brainstorm', 'ideas', 'ideation', 'dot voting', 'vote', 'how might we', 'workshop', 'sticky notes', 'whiteboard', 'prioritize'],
    plans: () => brainstormDrawing().plans,
    textPadding: 10,
  },
  {
    slug: 'swot-analysis',
    title: 'SWOT analysis',
    summary: 'Strengths, weaknesses, opportunities and threats in a two-by-two grid, with next moves.',
    description: 'A SWOT analysis on one slate: strengths and weaknesses inside the team, opportunities and threats outside it, helpful on the left and harmful on the right, each with example notes to replace. Under the grid, the next moves: use a strength to grab an opportunity, and fix the weakness a threat would hit hardest. Ask the agent to suggest three moves once the grid is full.',
    category: 'decide',
    synonyms: ['swot', 'strengths', 'weaknesses', 'opportunities', 'threats', 'strategy', 'analysis', '2x2', 'competitive analysis', 'business plan'],
    plans: () => swotDrawing().plans,
    textPadding: 10,
  },
  {
    slug: 'lean-canvas',
    title: 'Lean canvas',
    summary: 'A business on one page: nine boxes from problem to unfair advantage, filled with a worked example.',
    description: 'The lean canvas for a new product or business: problem, customer segments, unique value proposition, solution, channels, revenue streams, cost structure, key metrics and unfair advantage, numbered in the order to fill them. Filled with a worked example (a family meal planner) to replace with yours. Write each box as a guess to test, then ask the agent to find the riskiest guess before you build.',
    category: 'plan',
    synonyms: ['lean canvas', 'business model canvas', 'business model', 'startup', 'business plan', 'value proposition', 'product strategy', 'one page plan', 'customer segments'],
    plans: () => leanDrawing().plans,
    textPadding: 10,
  },
  {
    slug: 'user-story-map',
    title: 'User story map',
    summary: 'The customer’s journey across the top, user stories under each step, sliced into two releases.',
    description: 'A user story map for planning a product release. The journey runs across the top (find products, fill the basket, check out, get delivery, get help), the steps under it, and the user stories sliced into release 1 (the smallest thing a customer can use end to end) and release 2. The example is grocery delivery; replace it with your product. Ask the agent to find the gaps in the journey.',
    category: 'map',
    synonyms: ['story map', 'user story map', 'user stories', 'backlog', 'release planning', 'mvp', 'product planning', 'journey', 'agile', 'epics'],
    plans: () => storyMapDrawing().plans,
    textPadding: 10,
  },
  {
    slug: 'mind-map',
    title: 'Mind map',
    summary: 'One idea in the middle, six themes around it, and details at the edges, each theme in its own color.',
    description: 'A mind map for thinking an idea through. The topic sits in the middle, six themes (audience, message, channels, timeline, budget, risks) branch around it in their own colors, and each theme has its details at the edge. The example plans an app launch; replace the words with your topic, add branches as you go, or ask the agent to add more ideas to any branch.',
    category: 'map',
    synonyms: ['mind map', 'mindmap', 'brainstorm', 'concept map', 'idea map', 'spider diagram', 'radial', 'topics', 'notes', 'planning'],
    plans: () => mindMapDrawing().plans,
    textPadding: 10,
  },
  {
    slug: 'flowchart',
    title: 'Flowchart',
    summary: 'A process from start to end: steps, a yes / no question, two paths and a legend for the shapes.',
    description: 'A flowchart for any process. Start and end, the steps in order, a question with labeled yes and no answers, two paths that meet again, and a legend that says what each shape means. The example handles a refund request; replace the steps with your process, or ask the agent to turn a list of steps into a flowchart or add a new branch.',
    category: 'map',
    synonyms: ['flowchart', 'flow chart', 'process map', 'process', 'workflow', 'diagram', 'decision', 'steps', 'swimlane', 'procedure'],
    plans: () => flowchartDrawing().plans,
    textPadding: 10,
  },
  {
    slug: 'customer-journey-map',
    title: 'Customer journey map',
    summary: 'Five stages of a customer’s journey: what they do, think and feel, their pain points and ideas to fix them.',
    description: 'A customer journey map from first hearing about you to coming back every week. For each of five stages: what the customer does, what they think, how they feel (scored and colored), their pain points and ideas to fix them. The lowest feelings point to the first fixes. Replace the example with what you learn from interviews or support tickets, or ask the agent to rank the pain points.',
    category: 'map',
    synonyms: ['customer journey', 'journey map', 'user journey', 'experience map', 'customer experience', 'cx', 'ux', 'pain points', 'onboarding', 'touchpoints'],
    plans: () => journeyDrawing().plans,
    textPadding: 10,
  },
  {
    slug: 'meeting-agenda-and-notes',
    title: 'Meeting agenda and notes',
    summary: 'An agenda with times and owners, then notes, decisions and actions on the same slate.',
    description: 'One slate for the whole meeting. Before: the goal, when and where, who is coming, and an agenda where every item has a time and a person. During: notes, decisions and actions, each action with one owner and a date. After: share the slate, or ask the agent to write the follow-up email from the notes.',
    category: 'meetings',
    synonyms: ['agenda', 'meeting notes', 'meeting minutes', 'minutes', 'action items', 'meeting', 'notes', 'decisions', 'follow-up', 'team meeting'],
    plans: () => agendaDrawing().plans,
    textPadding: 10,
  },
  {
    slug: 'decision-log',
    title: 'Decision log',
    summary: 'Every team decision in one table: what, why, the owner, when to revisit it and its status.',
    description: 'A running log of the team’s decisions. Each row holds the date, the decision, why it was made, its owner, when to look at it again and its status (decided, under review or replaced). Nothing is deleted: a replaced decision stays, so anyone can see how the team got here. Add a row the day you decide, or ask the agent what you decided about something and why.',
    category: 'decide',
    synonyms: ['decision log', 'decision register', 'decisions', 'adr', 'architecture decision record', 'log', 'governance', 'record', 'rationale', 'history'],
    plans: () => decisionLogDrawing().plans,
    textPadding: 10,
  },
  {
    slug: 'raci-chart',
    title: 'RACI chart',
    summary: 'Who is responsible, accountable, consulted and informed for each task, one sign-off per task.',
    description: 'A RACI chart (responsibility assignment matrix) for a project. A key for the four letters, then tasks down the side and roles across the top, each cell colored by its letter. Every task has exactly one person accountable and at least one responsible. The example is a product launch; replace the tasks and roles with yours, or ask the agent to check the chart for gaps and overload.',
    category: 'plan',
    synonyms: ['raci', 'raci matrix', 'responsibility matrix', 'roles and responsibilities', 'rasci', 'accountable', 'responsible', 'stakeholders', 'project roles', 'ownership'],
    plans: () => raciDrawing().plans,
    textPadding: 10,
  },
])
