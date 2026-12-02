// Library slates for the Plan category (library-slates/index.mjs, seeded by
// server/library/slate-pack.mjs): a quarterly roadmap and a project kickoff one-pager. They add what
// the Plan smart components (Now, next, later; Launch plan; Goals and owners; Budget; ...) do not:
// a whole quarter on one page, with outcomes, a timeline, milestones, work by theme and what it
// waits on; and the one page a project team agrees on before work starts.
//
// Each entry's plans() returns canvas operation plans, applied in order to an empty slate by the
// engine's own applier, so the stored slate is what the canvas itself would make. Positions come
// from the small grid below (weeks, lanes, columns), never typed note by note. Every part has its
// own shape and color, and every heading its Noun Project icon (architecture/role-icons.mjs, public
// domain), grouped with its note so the two move as one.
import { ROLE_ICONS } from '../architecture/role-icons.mjs'

const OPS = 50
const FONT = 'Inter'
const TITLE_FONT = 'Space Grotesk'
const INK = '#0f172a'
const WHITE = '#ffffff'

/** A drawing under way: its operations in order and the boxes its notes take. */
function drawing() {
  const ops = []
  const boxes = new Map()
  const note = (id, { x, y, width, height, text = '', shape = 'roundedrectangle', style = {} }) => {
    const box = { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) }
    ops.push({ kind: 'add_nodes', count: 1, ids: [id], shape, text, ...box, style: { fontFamily: FONT, foregroundColor: INK, ...style } })
    boxes.set(id, box)
    return box
  }
  // A Noun Project icon on a note: its outline in `color`, its middle at (cx, cy) of the note, grouped with it.
  const icon = (holder, key, { cx = 0.5, cy = 0.3, size = 36, color = WHITE }) => {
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
  // A framed note with its words inset from the frame (a note's words otherwise run to its border):
  // the frame holds the fill and border, the words sit on a borderless note of the same fill, grouped.
  const boxed = (id, { x, y, width, height, text, inset = 14, shape = 'roundedrectangle', style = {}, words = {} }) => {
    const frame = note(id, { x, y, width, height, shape, text: '', style })
    note(`${id}-words`, {
      x: x + inset, y: y + inset * 0.7, width: width - inset * 2, height: height - inset * 1.4, shape: 'rectangle', text,
      style: { fontSize: style.fontSize, backgroundColor: style.backgroundColor, borderColor: style.backgroundColor, borderWidth: 0, textXAlign: 'left', textYAlign: 'top', groupId: id, ...words },
    })
    return frame
  }
  const connect = (from, to, style = {}) => ops.push({
    kind: 'connect_nodes', from: { ids: [from] }, to: { ids: [to] },
    style: { lineColor: '#475569', lineWidth: 3, lineType: 'straight', showChildArrow: true, ...style },
  })
  const plans = (message) => {
    const out = []
    for (let k = 0; k < ops.length; k += OPS) out.push({ message, operations: ops.slice(k, k + OPS) })
    return out
  }
  const bounds = () => {
    let x0 = Infinity
    let y0 = Infinity
    let x1 = -Infinity
    let y1 = -Infinity
    for (const b of boxes.values()) {
      x0 = Math.min(x0, b.x)
      y0 = Math.min(y0, b.y)
      x1 = Math.max(x1, b.x + b.width)
      y1 = Math.max(y1, b.y + b.height)
    }
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
  }
  return { note, boxed, icon, connect, plans, bounds, boxes }
}

// A title band: the name in large type on a dark band, a line under it saying what the page is for.
function titleBand(d, { id, title, lede, width, color, ledeColor }) {
  d.note(id, { x: 0, y: 0, width, height: 132, text: '', style: { backgroundColor: color, borderColor: color, borderWidth: 0 } })
  d.note(`${id}-name`, { x: 36, y: 16, width: width - 72, height: 62, shape: 'rectangle', text: title, style: { fontFamily: TITLE_FONT, fontSize: 44, foregroundColor: WHITE, backgroundColor: color, borderWidth: 0, textXAlign: 'left', textYAlign: 'middle', groupId: id } })
  d.note(`${id}-lede`, { x: 36, y: 80, width: width - 72, height: 38, shape: 'rectangle', text: lede, style: { fontSize: 19, foregroundColor: ledeColor, backgroundColor: color, borderWidth: 0, textXAlign: 'left', textYAlign: 'middle', groupId: id } })
}

// A section: a colored heading strip with its icon at the left, and its body under it.
function section(d, { id, x, y, width, height, title, icon, color, tint, body, fontSize = 16 }) {
  d.note(`${id}-head`, { x, y, width, height: 54, text: title, style: { fontFamily: TITLE_FONT, fontSize: 21, foregroundColor: WHITE, backgroundColor: color, borderColor: color, borderWidth: 0, textXAlign: 'middle', textYAlign: 'middle' } })
  d.icon(`${id}-head`, icon, { cx: 34 / width, cy: 0.5, size: 30 })
  if (body === undefined) return { x, y: y + 62, width, height: height - 62 }
  d.boxed(`${id}-body`, { x, y: y + 62, width, height: height - 62, text: body, style: { fontSize, backgroundColor: tint, borderColor: color, borderWidth: 2 } })
  return null
}

// ─── Quarterly roadmap ───────────────────────────────────────────────────────────────────────────
// Thirteen weeks across, three themes down (two rows of work each), outcomes on top, milestones on
// the timeline, risks and what waits for later at the side.
const WEEK = 100
const GRID_X = 260
const QUARTER = 13
const ROADMAP_WIDTH = 1940
const SIDE_X = GRID_X + QUARTER * WEEK + 40
const LANE_TOP = 470
const ROW = 74
const LANE_PAD = 16
const LANE_HEIGHT = LANE_PAD * 2 + ROW * 2 + 14
const LANE_GAP = 22

export const ROADMAP_THEMES = Object.freeze([
  {
    key: 'platform', title: 'Platform and\nreliability', icon: 'pulse', color: '#15803d', tint: '#ecfdf3',
    work: [
      { key: 'runbooks', text: 'On-call runbooks for every service\nplatform team · 5 weeks', start: 1, weeks: 5, row: 0 },
      { key: 'speed', text: 'Pages load in under 2 seconds\nplatform team · 6 weeks', start: 7, weeks: 6, row: 0 },
      { key: 'signin', text: 'Move sign-in to the new service\nplatform team · 4 weeks', start: 0, weeks: 4, row: 1 },
      { key: 'backups', text: 'Restore from backup, tested monthly\nplatform team · 4 weeks', start: 8, weeks: 4, row: 1 },
    ],
  },
  {
    key: 'experience', title: 'Customer experience', icon: 'users', color: '#0369a1', tint: '#eff8ff',
    work: [
      { key: 'onboarding', text: 'Guided first project for new teams\nproduct and design · 5 weeks', start: 4, weeks: 5, row: 0 },
      { key: 'templates', text: 'Refreshed starter templates\ndesign · 4 weeks', start: 9, weeks: 4, row: 0 },
      { key: 'help', text: 'Help that answers in plain words\nproduct and support · 5 weeks', start: 1, weeks: 5, row: 1 },
    ],
  },
  {
    key: 'growth', title: 'Growth', icon: 'speed', color: '#b45309', tint: '#fffbeb',
    work: [
      { key: 'pricing', text: 'Clearer pricing page for teams\nmarketing · 4 weeks', start: 1, weeks: 4, row: 0 },
      { key: 'launch', text: 'Launch post and live demo\nmarketing · 3 weeks', start: 9, weeks: 3, row: 0 },
      { key: 'referrals', text: 'Invite a team, both get a month free\ngrowth · 5 weeks', start: 5, weeks: 5, row: 1 },
    ],
  },
])
// What one piece of work waits on: drawn as a dashed line from the first to the second.
export const ROADMAP_WAITS = Object.freeze([
  ['signin', 'onboarding'],
  ['onboarding', 'launch'],
])
const MONTHS = [
  { text: 'July', color: '#1e3a8a' },
  { text: 'August', color: '#1d4ed8' },
  { text: 'September', color: '#3b82f6' },
]
const MILESTONES = [
  { key: 'beta', week: 4.5, text: 'Beta opens · July 31', width: 200 },
  { key: 'launch', week: 8.6, text: 'Launch · August 29', width: 160 },
  { key: 'review', week: 12.4, text: 'Review · Sept. 29', width: 150, left: true },
]

export function roadmapDrawing() {
  const d = drawing()
  titleBand(d, {
    id: 'rm-title', title: 'Quarterly roadmap: July to September', width: ROADMAP_WIDTH, color: '#172554', ledeColor: '#c7d2fe',
    lede: 'one quarter on one page: what we want to change, the work that gets us there, and when',
  })
  // Labels down the left side, one per row of the page.
  const label = (id, y, height, text, icon) => {
    d.note(id, { x: 0, y, width: GRID_X - 30, height, text, style: { fontFamily: TITLE_FONT, fontSize: 19, foregroundColor: '#1e293b', backgroundColor: '#e2e8f0', borderColor: '#cbd5e1', borderWidth: 1, textXAlign: 'left', textYAlign: 'middle' } })
    d.icon(id, icon, { cx: 1 - 26 / (GRID_X - 30), cy: 0.5, size: 26, color: '#334155' })
  }
  // Outcomes: what the quarter is for, measured.
  label('rm-outcomes', 160, 128, 'Outcomes', 'search')
  const outcomes = [
    'New teams reach their first finished slate in under 10 minutes\n(today: 25 minutes)',
    'Fewer than 2 hours of downtime in the whole quarter, and no incident longer than 1 hour',
    '500 new paying teams by the end of September\n(last quarter: 310)',
  ]
  const outcomeWidth = (QUARTER * WEEK - 2 * 20) / 3
  outcomes.forEach((text, k) => {
    d.boxed(`rm-outcome${k + 1}`, {
      x: GRID_X + k * (outcomeWidth + 20), y: 160, width: outcomeWidth, height: 128, text, inset: 18,
      style: { fontSize: 19, backgroundColor: '#eef2ff', borderColor: '#4338ca', borderWidth: 2, effect: 'dropShadow' }, words: { textYAlign: 'middle' },
    })
  })
  // When: the months as arrows, then the milestones on them.
  label('rm-when', 316, 60, 'Months', 'clock')
  const monthWidth = (QUARTER * WEEK) / 3
  MONTHS.forEach((m, k) => {
    d.note(`rm-month${k + 1}`, { x: GRID_X + k * monthWidth, y: 316, width: monthWidth + (k < 2 ? 16 : 0), height: 60, shape: 'rarrow', text: m.text, style: { fontFamily: TITLE_FONT, fontSize: 22, foregroundColor: WHITE, backgroundColor: m.color, borderColor: m.color, borderWidth: 0 } })
  })
  label('rm-milestones', 396, 52, 'Milestones', 'broadcast')
  for (const m of MILESTONES) {
    const x = GRID_X + m.week * WEEK
    d.note(`rm-ms-${m.key}`, { x: x - 22, y: 400, width: 44, height: 44, shape: 'diamond', text: '', style: { backgroundColor: '#7c3aed', borderColor: '#5b21b6', borderWidth: 2 } })
    d.note(`rm-ms-${m.key}-label`, { x: m.left ? x - 28 - m.width : x + 28, y: 402, width: m.width, height: 40, shape: 'rectangle', text: m.text, style: { fontSize: 15, foregroundColor: '#4c1d95', backgroundColor: '#f5f3ff', borderColor: '#ddd6fe', borderWidth: 1, textXAlign: m.left ? 'right' : 'left', textYAlign: 'middle', groupId: `rm-ms-${m.key}` } })
  }
  // The themes: a lane each, its work as cards across the weeks it takes.
  ROADMAP_THEMES.forEach((theme, k) => {
    const y = LANE_TOP + k * (LANE_HEIGHT + LANE_GAP)
    d.boxed(`rm-lane-${theme.key}`, {
      x: 0, y, width: GRID_X - 30, height: LANE_HEIGHT, text: theme.title, inset: 12,
      style: { fontSize: 21, backgroundColor: theme.color, borderColor: theme.color, borderWidth: 0 },
      words: { fontFamily: TITLE_FONT, foregroundColor: WHITE, textXAlign: 'middle', textYAlign: 'bottom' },
    })
    d.icon(`rm-lane-${theme.key}`, theme.icon, { cx: 0.5, cy: 0.33, size: 54 })
    d.note(`rm-band-${theme.key}`, { x: GRID_X - 12, y, width: QUARTER * WEEK + 24, height: LANE_HEIGHT, shape: 'roundedrectangle', text: '', style: { backgroundColor: 'transparent', borderColor: theme.color, borderWidth: 1, borderStyle: 'dashed' } })
    for (const w of theme.work) {
      d.boxed(`rm-work-${w.key}`, {
        x: GRID_X + w.start * WEEK + 4, y: y + LANE_PAD + w.row * (ROW + 14), width: w.weeks * WEEK - 8, height: ROW, text: w.text, inset: 12,
        style: { fontSize: 17, backgroundColor: WHITE, borderColor: theme.color, borderWidth: 3, effect: 'dropShadow' }, words: { textYAlign: 'middle' },
      })
    }
  })
  for (const [from, to] of ROADMAP_WAITS) d.connect(`rm-work-${from}`, `rm-work-${to}`, { lineColor: '#7c3aed', lineDash: 'dashed', label: 'waits on this' })
  // At the side: risks, what waits for later, and how to use the page.
  const side = { x: SIDE_X, width: ROADMAP_WIDTH - SIDE_X }
  section(d, {
    id: 'rm-risks', ...side, y: 160, height: 300, title: 'Risks to watch', icon: 'bolt', color: '#be123c', tint: '#fff1f2', fontSize: 17,
    body: '• the sign-in move slips, and the guided first project waits on it\n• one person knows the billing code: pair someone with them in July\n• summer holidays thin the team in August: plan launch week around them',
  })
  section(d, {
    id: 'rm-later', ...side, y: 484, height: 200, title: 'Not this quarter', icon: 'folder', color: '#475569', tint: '#f8fafc', fontSize: 17,
    body: '• a phone app\n• custom reports\n• a dark theme\nwritten down so nobody asks twice',
  })
  section(d, {
    id: 'rm-how', ...side, y: 708, height: 344, title: 'How to use it', icon: 'pointer', color: '#0f766e', tint: '#f0fdfa', fontSize: 16,
    body: '1. Write your own outcomes first: each one a number you can check.\n2. Drag each card to the weeks it really takes; stretch it to change its length.\n3. Draw a dashed line when one piece of work waits on another.\n4. Ask the agent to "check this roadmap against our outcomes" for work that serves none of them.',
  })
  return { plans: d.plans('Drew a quarterly roadmap'), bounds: d.bounds() }
}

// ─── Project kickoff one-pager ───────────────────────────────────────────────────────────────────
// Three columns of sections, the milestones across the bottom: the page a team agrees on in the
// kickoff meeting, so everyone starts from the same why, scope, people and dates.
const KICKOFF_WIDTH = 1830
const COL = 590
const GAP = 30
const colX = (k) => k * (COL + GAP)
const TOP_ROW = 270
const MID_ROW = 300

export const KICKOFF_TEAM = Object.freeze([
  { key: 'sponsor', text: 'Sponsor\nhead of customer success\napproves scope', color: '#7c3aed', tint: '#f5f3ff' },
  { key: 'lead', text: 'Lead\nproduct manager\nowns the plan', color: '#0369a1', tint: '#eff8ff' },
  { key: 'design', text: 'Design\nproduct designer\nflows and tests', color: '#db2777', tint: '#fdf2f8' },
  { key: 'build', text: 'Build\ntwo engineers\nships it', color: '#15803d', tint: '#ecfdf3' },
  { key: 'support', text: 'Support\nsupport lead\nconsulted weekly', color: '#b45309', tint: '#fffbeb' },
])
export const KICKOFF_MILESTONES = Object.freeze([
  { key: 'kickoff', text: 'Kickoff\nMarch 2' },
  { key: 'designs', text: 'Designs agreed\nMarch 20' },
  { key: 'pilot', text: 'First customers try it\nApril 17' },
  { key: 'everyone', text: 'Open to everyone\nMay 15' },
  { key: 'review', text: 'Review the results\nJune 12' },
])

export function kickoffDrawing() {
  const d = drawing()
  titleBand(d, {
    id: 'ko-title', title: 'Project kickoff: customer self-service portal', width: KICKOFF_WIDTH, color: '#134e4a', ledeColor: '#99f6e4',
    lede: 'the one page we agree on before work starts · kickoff on Monday, March 2',
  })
  const top = 164
  section(d, {
    id: 'ko-why', x: colX(0), y: top, width: COL, height: TOP_ROW, title: 'Why we are doing this', icon: 'search', color: '#0f766e', tint: '#f0fdfa', fontSize: 20,
    body: 'Customers email support to change billing details, download invoices and add teammates: 4 in 10 support tickets.\n\nA portal lets them do it themselves, at any hour, and gives the support team time back for harder questions.',
  })
  section(d, {
    id: 'ko-goals', x: colX(1), y: top, width: COL, height: TOP_ROW, title: 'What success looks like', icon: 'speed', color: '#4338ca', tint: '#eef2ff', fontSize: 20,
    body: '• account tickets cut in half by the end of June\n• 8 in 10 active customers use the portal in its first month\n• no rise in billing mistakes\n• support rates the change 4 out of 5 or better',
  })
  // Scope: what is in, what is out, side by side.
  const scope = section(d, { id: 'ko-scope', x: colX(2), y: top, width: COL, height: TOP_ROW, title: 'Scope', icon: 'grid', color: '#334155' })
  const half = (scope.width - 14) / 2
  d.boxed('ko-scope-in', { x: scope.x, y: scope.y, width: half, height: scope.height, text: 'In\n• billing details\n• invoices to download\n• add and remove teammates\n• change plan', style: { fontSize: 19, backgroundColor: '#ecfdf3', borderColor: '#15803d', borderWidth: 2 } })
  d.boxed('ko-scope-out', { x: scope.x + half + 14, y: scope.y, width: half, height: scope.height, text: 'Out for now\n• refunds\n• contract changes\n• a phone app\n• single sign-on settings', style: { fontSize: 19, backgroundColor: '#f1f5f9', borderColor: '#94a3b8', borderWidth: 2, borderStyle: 'dashed' } })

  const mid = top + TOP_ROW + GAP
  // The team: who does what, one card each.
  const team = section(d, { id: 'ko-team', x: colX(0), y: mid, width: COL, height: MID_ROW, title: 'Team and roles', icon: 'users', color: '#7c3aed' })
  const cardWidth = (team.width - 2 * 12) / 3
  const cardHeight = (team.height - 12) / 2
  KICKOFF_TEAM.forEach((p, k) => {
    const row = k < 3 ? 0 : 1
    const col = k < 3 ? k : k - 3
    const offset = row === 1 ? (cardWidth + 12) / 2 : 0
    d.note(`ko-team-${p.key}`, {
      x: team.x + offset + col * (cardWidth + 12), y: team.y + row * (cardHeight + 12), width: cardWidth, height: cardHeight, shape: 'ellipse', text: p.text,
      style: { fontSize: 16, backgroundColor: p.tint, borderColor: p.color, borderWidth: 3 },
    })
  })
  section(d, {
    id: 'ko-risks', x: colX(1), y: mid, width: COL, height: MID_ROW, title: 'Risks and what we will do', icon: 'bolt', color: '#be123c', tint: '#fff1f2', fontSize: 20,
    body: '• the billing system has no way to change a plan: ask its team in week one\n• customers may not find the portal: link it from every invoice email\n• two engineers is tight: cut "change plan" first if dates slip',
  })
  section(d, {
    id: 'ko-ways', x: colX(2), y: mid, width: COL, height: MID_ROW, title: 'How we work', icon: 'gear', color: '#0369a1', tint: '#eff8ff', fontSize: 20,
    body: '• check-in every Tuesday at 10, 20 minutes\n• decisions written on this slate the same day\n• demo to support every other Friday\n• questions in the project channel, answered within a day',
  })

  const low = mid + MID_ROW + GAP
  // Milestones across the bottom, as arrows that lead into each other.
  const dates = section(d, { id: 'ko-dates', x: 0, y: low, width: 2 * COL + GAP, height: 220, title: 'Milestones', icon: 'clock', color: '#1d4ed8' })
  const step = dates.width / KICKOFF_MILESTONES.length
  const shades = ['#1e3a8a', '#1d4ed8', '#2563eb', '#3b82f6', '#60a5fa']
  KICKOFF_MILESTONES.forEach((m, k) => {
    d.note(`ko-ms-${m.key}`, {
      x: dates.x + k * step, y: dates.y + 10, width: step + (k < KICKOFF_MILESTONES.length - 1 ? 18 : 0), height: dates.height - 20, shape: 'rarrow', text: m.text,
      style: { fontFamily: TITLE_FONT, fontSize: 18, foregroundColor: WHITE, backgroundColor: shades[k], borderColor: shades[k], borderWidth: 0 },
    })
  })
  // Open questions: sticky notes to answer in the kickoff.
  const questions = section(d, { id: 'ko-questions', x: colX(2), y: low, width: COL, height: 220, title: 'Open questions', icon: 'inbox', color: '#a16207' })
  const asks = [
    'Do customers need a second person to approve a plan change?',
    'Who answers portal questions after launch?',
  ]
  const askWidth = (questions.width - 14) / 2
  asks.forEach((text, k) => {
    d.note(`ko-ask${k + 1}`, { x: questions.x + k * (askWidth + 14), y: questions.y, width: askWidth, height: questions.height, shape: 'stickynote', text, style: { fontSize: 19, backgroundColor: '#fef08a', borderColor: '#ca8a04', borderWidth: 1, textXAlign: 'middle', textYAlign: 'middle' } })
  })
  return { plans: d.plans('Drew a project kickoff one-pager'), bounds: d.bounds() }
}

export const PLAN_SLATES = Object.freeze([
  {
    slug: 'quarterly-roadmap',
    title: 'Quarterly roadmap',
    category: 'plan',
    summary: 'One quarter on one page: outcomes, months and milestones, work by theme, what waits on what, and the risks.',
    description: 'A roadmap the whole team can read at a glance. Three outcomes you can measure at the top; the quarter\'s thirteen weeks as months and milestones; a lane for each theme with its work drawn across the weeks it takes; dashed lines where one piece of work waits on another; and at the side, the risks to watch and what is not happening this quarter. Replace the example work with yours, drag and stretch the cards to the real dates, or ask the agent to check the roadmap against your outcomes.',
    synonyms: ['roadmap', 'quarter', 'quarterly plan', 'timeline', 'okr', 'milestones', 'product roadmap', 'themes', 'swimlanes', 'dependencies', 'release plan'],
    plans: () => roadmapDrawing().plans,
  },
  {
    slug: 'project-kickoff',
    title: 'Project kickoff one-pager',
    category: 'plan',
    summary: 'The page a team agrees on before work starts: why, what success looks like, scope, roles, risks, milestones.',
    description: 'Run a kickoff meeting from one slate. Why the project exists and what success looks like, as numbers; what is in and out of scope; who does what (sponsor, lead, design, build, support); the risks and what you will do about them; how the team works week to week; five milestones as arrows; and the open questions to answer before you leave the room. The example is a customer self-service portal: replace each section with your own project, or ask the agent to fill it in from a brief.',
    synonyms: ['kickoff', 'project charter', 'project brief', 'one-pager', 'scope', 'raci', 'roles', 'stakeholders', 'milestones', 'project plan', 'risks'],
    plans: () => kickoffDrawing().plans,
  },
])
