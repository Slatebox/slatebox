// Library slates for the Meetings category (library-slates/index.mjs, seeded by
// server/library/slate-pack.mjs): a weekly team sync and a 1:1 check-in. They add what the Meetings
// smart components (Retro, Incident review) do not: the meetings a team holds every week.
//
// Each entry's plans() returns canvas operation plans (the engine's applier draws them, as the
// security pack's drawings are drawn), so the stored slate is what the canvas itself would make.
// Positions come from the small layout below (rows and columns of notes, measured from their
// words), never typed in by hand. Every part has its own shape, color and Noun Project icon
// (architecture/role-icons.mjs, public domain), grouped with its note so the two move as one.
// The weekly sync carries a Team board (the Track smart component) for its action items.
import { ROLE_ICONS } from '../architecture/role-icons.mjs'

const OPS = 50
const FONT = 'Manrope'
const TITLE_FONT = 'Space Grotesk'
const INK = '#0f172a'

/** About how tall a note's words are: wrapped at the note's width, whole words, plus padding. */
export function wordsHeight(text, width, fontSize) {
  const perLine = Math.max(6, Math.floor((width - 28) / (fontSize * 0.56)))
  const lines = String(text).split('\n').reduce((n, line) => {
    let count = 1
    let used = 0
    for (const word of line.split(/\s+/).filter(Boolean)) {
      const size = word.length + (used ? 1 : 0)
      if (used + size > perLine) {
        count += 1
        used = word.length
      } else used += size
    }
    return n + count
  }, 0)
  return Math.round(lines * fontSize * 1.35 + 28)
}

/** A drawing under way: its operations in order and the boxes its notes take. */
function drawing() {
  const ops = []
  const boxes = new Map()
  const note = (id, { x, y, width, height, text = '', shape = 'roundedrectangle', style = {} }) => {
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
    const width = Math.round(glyph.aspect >= 1 ? size : size * glyph.aspect)
    const height = Math.round(glyph.aspect >= 1 ? size / glyph.aspect : size)
    ops.push({
      kind: 'add_nodes', count: 1, ids: [`${holder}-icon`], text: '',
      shape: { name: glyph.name, d: glyph.d, fillRule: glyph.fillRule === 'evenodd' ? 'evenodd' : 'nonzero' },
      x: Math.round(box.x + box.width * cx - width / 2), y: Math.round(box.y + box.height * cy - height / 2), width: Math.max(20, width), height: Math.max(20, height),
      style: { backgroundColor: color, borderColor: color, borderWidth: 0, groupId: holder },
    })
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
  return { note, icon, connect, plans, bounds, boxes }
}

// A title band: the name in large type on a dark band, a line under it saying how the meeting runs.
function titleBand(d, { id, title, lede, width, color }) {
  const band = d.note(id, { x: 0, y: 0, width, height: 150, shape: 'roundedrectangle', text: '', style: { backgroundColor: color, borderColor: color, borderWidth: 0 } })
  d.note(`${id}-name`, { x: 120, y: 22, width: width - 160, height: 64, shape: 'rectangle', text: title, style: { fontFamily: TITLE_FONT, fontSize: 44, foregroundColor: '#ffffff', backgroundColor: color, borderWidth: 0, textXAlign: 'left', textYAlign: 'middle', groupId: id } })
  d.note(`${id}-lede`, { x: 120, y: 88, width: width - 160, height: 44, shape: 'rectangle', text: lede, style: { fontSize: 19, foregroundColor: '#e2e8f0', backgroundColor: color, borderWidth: 0, textXAlign: 'left', textYAlign: 'top', groupId: id } })
  d.icon(id, 'users', { cx: 54 / width, cy: 0.5, size: 64, color: '#ffffff' })
  return band
}

/**
 * Words broken into lines that fit a note of `width` at `fontSize` with room to spare, so the canvas
 * (which wraps a little wider than its padding) never runs a line past the note's edge.
 */
export function fitLines(text, width, fontSize) {
  const perLine = Math.max(8, Math.floor((width - 32) / (fontSize * 0.56)))
  const lines = []
  let line = ''
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    if (line && line.length + 1 + word.length > perLine) {
      lines.push(line)
      line = word
    } else line = line ? `${line} ${word}` : word
  }
  if (line) lines.push(line)
  return lines.join('\n')
}

// A column of sticky notes under a header note: each one measured, placed one under the next.
function stickies(d, prefix, items, { x, y, width, fill, border, gap = 14 }) {
  let at = y
  items.forEach((text, k) => {
    const box = d.note(`${prefix}-${k + 1}`, { x, y: at, width, text: fitLines(text, width, 15), shape: 'rectangle', style: { backgroundColor: fill, borderColor: border, borderWidth: 1, fontSize: 15, textXAlign: 'left', textYAlign: 'top', effect: 'dropShadow' } })
    at += box.height + gap
  })
  return at - gap
}

// ---------- Weekly team sync ----------

const SYNC_STEPS = [
  {
    key: 'checkin', title: 'Check-in', minutes: 3, icon: 'pulse', fill: '#fef3c7', border: '#d97706', pale: '#fffbeb',
    notes: ['one word for how your week is going, round the room', 'out next week? say so here so plans can cover it'],
  },
  {
    key: 'numbers', title: 'Numbers at a glance', minutes: 5, icon: 'speed', fill: '#dbeafe', border: '#2563eb', pale: '#eff6ff',
    notes: ['weekly active teams: 1,240, up 6% on last week', 'open support tickets: 18, goal is under 25', 'on-call pages this week: 2, both after hours'],
  },
  {
    key: 'wins', title: 'Updates and wins', minutes: 7, icon: 'broadcast', fill: '#dcfce7', border: '#16a34a', pale: '#f0fdf4',
    notes: ['the new billing page shipped Tuesday with no rollbacks', 'onboarding emails now go out in each customer’s own time zone', 'shout-out: the support team cleared the backlog a week early'],
  },
  {
    key: 'blockers', title: 'Blockers and asks', minutes: 10, icon: 'bolt', fill: '#fee2e2', border: '#dc2626', pale: '#fef2f2',
    notes: ['the new terms are still with legal; we need an answer by Friday to keep the launch date', 'the search change needs one more reviewer: who can take it today?'],
  },
  {
    key: 'decide', title: 'Decisions and actions', minutes: 5, icon: 'hierarchy', fill: '#ede9fe', border: '#7c3aed', pale: '#f5f3ff',
    notes: ['decided: release moves to Thursday so support is fully staffed', 'every action gets one owner and a date on the board below'],
  },
]

const SYNC_ACTIONS = [
  { label: 'Chase legal for the terms sign-off', lane: 'todo' },
  { label: 'Review the search change', lane: 'doing' },
  { label: 'Draft Thursday’s release notes', lane: 'todo' },
  { label: 'Share the onboarding email results', lane: 'done' },
]

/** The Team board the sync keeps its action items on (the Track smart component's own model, three lanes). */
export function syncActionsBoard() {
  return {
    version: 1,
    title: 'Action items',
    lanes: [{ id: 'todo', label: 'To do' }, { id: 'doing', label: 'Doing' }, { id: 'done', label: 'Done' }],
    cards: SYNC_ACTIONS.map((a, k) => ({ id: `action-${k + 1}`, label: a.label, laneId: a.lane, order: String.fromCharCode(86 + k) })),
  }
}

// The room a board of lanes keeps on a slate (the engine's workshopReserve: up to five lanes wide).
export const SYNC_BOARD_ROOM = 1220

/** The weekly sync drawn: { plans, bounds, board: { workshop, origin } }. */
export function weeklySyncDrawing() {
  const d = drawing()
  const stepWidth = 264
  const gap = 46
  const width = SYNC_STEPS.length * stepWidth + (SYNC_STEPS.length - 1) * gap
  titleBand(d, { id: 'sync-title', title: 'Weekly team sync', lede: '30 minutes, same time every week. The host and the note-taker take turns.', width, color: '#1e293b' })
  const top = 200
  let bottom = 0
  SYNC_STEPS.forEach((step, k) => {
    const x = k * (stepWidth + gap)
    const id = `sync-${step.key}`
    d.note(id, { x, y: top, width: stepWidth, height: 150, shape: 'roundedrectangle', text: `${k + 1}. ${step.title}\n${step.minutes} min`, style: { backgroundColor: step.fill, borderColor: step.border, borderWidth: 3, fontSize: 19, textYAlign: 'bottom' } })
    d.icon(id, step.icon, { cy: 0.3, size: 44, color: step.border })
    if (k > 0) d.connect(`sync-${SYNC_STEPS[k - 1].key}`, id, { lineColor: '#334155' }, { fromEnd: 'right', toEnd: 'left' })
    bottom = Math.max(bottom, stickies(d, `${id}-note`, step.notes, { x: x + 6, y: top + 150 + 34, width: stepWidth - 12, fill: step.pale, border: step.border }))
  })
  // The action items board sits under the agenda; how to run it beside the board, clear of the room
  // a board keeps (SYNC_BOARD_ROOM), so the card's still fills its width.
  const boardY = bottom + 60
  const tipX = SYNC_BOARD_ROOM + 40
  d.note('sync-how', {
    x: tipX, y: boardY, width: width - tipX, shape: 'roundedrectangle',
    text: 'How to run it\nThe host keeps time and moves on when a step runs out. Anything that needs more than two minutes goes to a follow-up.\nBefore you close, read the board back: one owner and one date per card.\nAsk the agent to "summarize this sync for the team" when you are done.',
    style: { backgroundColor: '#f8fafc', borderColor: '#94a3b8', borderWidth: 1, borderStyle: 'dashed', fontSize: 15, textXAlign: 'left', textYAlign: 'top' },
  })
  return { plans: d.plans('Drew a weekly team sync'), bounds: d.bounds(), board: { workshop: syncActionsBoard(), origin: { x: 0, y: boardY } } }
}

// ---------- 1:1 check-in ----------

const ONE_ON_ONE_TOPICS = [
  { key: 'wellbeing', title: 'How are you, really?', icon: 'pulse', fill: '#fce7f3', border: '#db2777', prompts: ['energy this week, from one to five', 'anything outside work making it harder'] },
  { key: 'wins', title: 'Wins since last time', icon: 'speed', fill: '#dcfce7', border: '#16a34a', prompts: ['what went better than expected', 'work that deserves wider credit'] },
  { key: 'stuck', title: 'Stuck or blocked', icon: 'bolt', fill: '#fee2e2', border: '#dc2626', prompts: ['where a decision or an intro would help', 'what to stop doing to make room'] },
  { key: 'growth', title: 'Growth and career', icon: 'hierarchy', fill: '#e0e7ff', border: '#4f46e5', prompts: ['the skill you want to build this quarter', 'a stretch project that would test it'] },
  { key: 'feedback', title: 'Feedback both ways', icon: 'broadcast', fill: '#fef3c7', border: '#d97706', prompts: ['one thing to keep doing, one to change', 'what the manager could do differently'] },
  { key: 'agreed', title: 'What we agreed', icon: 'export', fill: '#ccfbf1', border: '#0d9488', prompts: ['each follow-up with an owner and a date', 'read these first at the next 1:1'] },
]

/** The 1:1 drawn: { plans, bounds }. */
export function oneOnOneDrawing() {
  const d = drawing()
  const cardWidth = 320
  const gap = 36
  const sideWidth = 250
  const gridWidth = 3 * cardWidth + 2 * gap
  const frameWidth = gridWidth + 2 * 40
  const width = sideWidth + 90 + frameWidth + 90 + sideWidth
  titleBand(d, { id: 'oneonone-title', title: '1:1 check-in', lede: 'Every week or two, 30 minutes. Their agenda first: the manager’s topics go last.', width, color: '#134e4a' })
  const top = 200
  const frameX = sideWidth + 90
  // The cards, measured first, so the frame behind them is drawn first and holds them all.
  const cardHeight = 200
  const rowGap = 36
  const frameHeight = 80 + 2 * cardHeight + rowGap + 40
  d.note('oneonone-during', { x: frameX, y: top, width: frameWidth, height: frameHeight, shape: 'roundedrectangle', text: 'During: about 30 minutes', style: { backgroundColor: '#f8fafc', borderColor: '#0f766e', borderWidth: 2, fontFamily: TITLE_FONT, fontSize: 24, textYAlign: 'top', foregroundColor: '#134e4a' } })
  ONE_ON_ONE_TOPICS.forEach((topic, k) => {
    const col = k % 3
    const row = Math.floor(k / 3)
    const id = `oneonone-${topic.key}`
    d.note(id, {
      x: frameX + 40 + col * (cardWidth + gap), y: top + 80 + row * (cardHeight + rowGap), width: cardWidth, height: cardHeight, shape: 'roundedrectangle',
      text: `${topic.title}\n\n${topic.prompts.map((p) => `• ${p}`).join('\n')}`,
      style: { backgroundColor: topic.fill, borderColor: topic.border, borderWidth: 3, fontSize: 15, textXAlign: 'left', textYAlign: 'bottom' },
    })
    d.icon(id, topic.icon, { cx: 0.14, cy: 0.17, size: 40, color: topic.border })
  })
  // Before and after, either side of the frame, each with the people it is for.
  const sideY = top + frameHeight / 2 - 120
  d.note('oneonone-before', {
    x: 0, y: sideY, width: sideWidth, height: 240, shape: 'roundedrectangle',
    text: 'Before\nboth add topics to\nthe list the day before',
    style: { backgroundColor: '#fff7ed', borderColor: '#ea580c', borderWidth: 3, fontSize: 16, textYAlign: 'bottom' },
  })
  d.icon('oneonone-before', 'inbox', { cy: 0.27, size: 48, color: '#ea580c' })
  d.note('oneonone-after', {
    x: frameX + frameWidth + 90, y: sideY, width: sideWidth, height: 240, shape: 'roundedrectangle',
    text: 'After\nthe note-taker shares\nwhat you agreed that day',
    style: { backgroundColor: '#ecfeff', borderColor: '#0891b2', borderWidth: 3, fontSize: 16, textYAlign: 'bottom' },
  })
  d.icon('oneonone-after', 'clock', { cy: 0.27, size: 48, color: '#0891b2' })
  d.connect('oneonone-before', 'oneonone-during', { lineColor: '#ea580c' })
  d.connect('oneonone-during', 'oneonone-after', { lineColor: '#0891b2' })
  d.note('oneonone-how', {
    x: 0, y: top + frameHeight + 40, width, shape: 'roundedrectangle',
    text: 'Keep one copy of this slate per person you meet with, and write on it in the meeting. Move what you agreed to the next 1:1 before you start.\nAsk the agent to "list what we agreed and who owns each" when you finish.',
    style: { backgroundColor: '#f8fafc', borderColor: '#94a3b8', borderWidth: 1, borderStyle: 'dashed', fontSize: 16, textXAlign: 'left', textYAlign: 'middle' },
  })
  return { plans: d.plans('Drew a 1:1 check-in'), bounds: d.bounds() }
}

export const MEETINGS_SLATES = Object.freeze([
  {
    slug: 'weekly-team-sync',
    title: 'Weekly team sync',
    summary: 'A 30-minute weekly sync: a timed agenda, example notes for each step, and a board for action items.',
    description: 'A weekly team meeting that stays on time. Five timed steps (check-in, numbers at a glance, updates and wins, blockers and asks, decisions and actions) each with example notes to replace with your own, a short guide for the host, and a Team board for the action items, one owner and one date per card. Copy it once and reuse it every week, or ask the agent to summarize the sync for the team.',
    category: 'meetings',
    synonyms: ['standup', 'stand-up', 'team meeting', 'weekly meeting', 'agenda', 'sync', 'status meeting', 'action items', 'team sync'],
    plans: () => weeklySyncDrawing().plans,
    board: () => weeklySyncDrawing().board,
    // The board's cards look like the agenda's sticky notes; every framed note's words keep off its edge.
    cardsLike: 'sync-checkin-note-1',
    textPadding: 10,
  },
  {
    slug: 'one-on-one-check-in',
    title: '1:1 check-in',
    summary: 'A 1:1 for a manager and a teammate: topics before, six conversations during, and what you agreed after.',
    description: 'A one-to-one meeting that is about the person, not a status report. Both add topics before you meet; during, six areas to talk through (how they are, wins, where they are stuck, growth and career, feedback both ways, what you agreed); after, the follow-ups are shared the same day. Keep one copy per person and start each meeting with what you agreed last time.',
    category: 'meetings',
    synonyms: ['1:1', 'one on one', 'one-on-one', 'manager', 'check-in', 'career', 'feedback', 'coaching', 'direct report'],
    plans: () => oneOnOneDrawing().plans,
    textPadding: 10,
  },
])
