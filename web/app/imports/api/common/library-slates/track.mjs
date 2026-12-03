// Library slates for the Track category (library-slates/index.mjs, seeded by
// server/library/slate-pack.mjs): an OKR health check and a release readiness tracker. They add what
// the Track smart components (Triage, Team board, Sales pipeline) do not: the whole picture of a
// quarter's goals or of one release at a glance, with a board inside for the work that moves it.
//
// Each entry's plans() returns canvas operation plans the engine's applier draws, so the stored
// slate is what the canvas itself would make. Positions come from the small grid below (columns,
// rows and progress bars worked out from the data), never typed in note by note. Every part has its
// own shape, status color and Noun Project icon (architecture/role-icons.mjs, public domain), grouped
// with its note so the two move as one. board() is the smart component the slate carries: its model
// and where it sits (under the notes, so the card's still stays compact).
import { OUTLINES } from '../architecture/roles.mjs'
import { ROLE_ICONS } from '../architecture/role-icons.mjs'

const OPS = 50
const FONT = 'Inter'
const TITLE_FONT = 'Space Grotesk'
const INK = '#0f172a'
const NAVY = '#1e293b'

// What each status looks like: a pale fill, a strong border and bar, and its word.
export const TRACK_STATUS = Object.freeze({
  on: { word: 'On track', fill: '#dcfce7', ink: '#15803d', pale: '#f0fdf4' },
  risk: { word: 'At risk', fill: '#fef3c7', ink: '#b45309', pale: '#fffbeb' },
  off: { word: 'Off track', fill: '#fee2e2', ink: '#b91c1c', pale: '#fef2f2' },
  done: { word: 'Done', fill: '#dcfce7', ink: '#15803d', pale: '#f0fdf4' },
  doing: { word: 'In progress', fill: '#fef3c7', ink: '#b45309', pale: '#fffbeb' },
  todo: { word: 'Not started', fill: '#f1f5f9', ink: '#475569', pale: '#f8fafc' },
})

const outline = (name) => ({ name, d: OUTLINES[name], fillRule: 'nonzero' })

/** A drawing under way: its operations in order and the boxes its notes take. */
function drawing() {
  const ops = []
  const boxes = new Map()
  const note = (id, { x, y, width, height, text = '', shape = 'roundedrectangle', style = {} }) => {
    ops.push({
      kind: 'add_nodes', count: 1, ids: [id], shape, text,
      x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height),
      style: { fontFamily: FONT, foregroundColor: INK, ...style },
    })
    const box = { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) }
    boxes.set(id, box)
    return box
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
  // ends: { fromEnd, toEnd } pins a line's ends to sides, so a line between two notes in a row runs level.
  const connect = (from, to, style = {}, ends) => {
    ops.push({
      kind: 'connect_nodes', from: { ids: [from] }, to: { ids: [to] },
      style: { lineColor: '#475569', lineWidth: 3, lineType: 'straight', showChildArrow: true, ...style },
    })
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

// A title band: the name in large type on a dark band, a line under it saying how it is kept, an icon at its left.
function titleBand(d, { id, title, lede, width, iconKey }) {
  d.note(id, { x: 0, y: 0, width, height: 150, text: '', style: { backgroundColor: NAVY, borderColor: NAVY, borderWidth: 0 } })
  d.note(`${id}-name`, { x: 130, y: 22, width: width - 170, height: 64, shape: 'rectangle', text: title, style: { fontFamily: TITLE_FONT, fontSize: 46, foregroundColor: '#ffffff', backgroundColor: NAVY, borderWidth: 0, textXAlign: 'left', textYAlign: 'middle', groupId: id } })
  d.note(`${id}-lede`, { x: 130, y: 88, width: width - 170, height: 44, shape: 'rectangle', text: lede, style: { fontSize: 19, foregroundColor: '#cbd5e1', backgroundColor: NAVY, borderWidth: 0, textXAlign: 'left', textYAlign: 'top', groupId: id } })
  d.icon(id, iconKey, { cx: 62 / width, cy: 0.5, size: 70, color: '#93c5fd' })
}

// A row of status chips (the legend) and a how-to note beside it, under the title band.
function legendRow(d, { id, y, statuses, howTo, width }) {
  let x = 0
  for (const key of statuses) {
    const s = TRACK_STATUS[key]
    d.note(`${id}-${key}`, { x, y, width: 150, height: 44, text: s.word, style: { backgroundColor: s.fill, borderColor: s.ink, borderWidth: 2, fontSize: 18, foregroundColor: s.ink } })
    x += 166
  }
  // A sticky note: the board's cards take after it (the entry's cardsLike), so they read as sticky notes too.
  d.note(`${id}-how`, { x: x + 14, y: y - 8, width: width - x - 14, height: 60, shape: 'rectangle', text: howTo, style: { backgroundColor: '#fef9c3', borderColor: '#ca8a04', borderWidth: 1, fontSize: 16, foregroundColor: INK, textXAlign: 'left', textYAlign: 'middle' } })
}

// A progress bar on a note: a gray track and a fill as long as the share done, both grouped with the note.
function progressBar(d, holder, { share, color, inset = 22, bottom = 24, height = 20, reserve = 0 }) {
  const box = d.boxes.get(holder)
  const width = box.width - inset * 2 - reserve
  const y = box.y + box.height - bottom - height
  d.note(`${holder}-track`, { x: box.x + inset, y, width, height, text: '', style: { backgroundColor: '#e2e8f0', borderColor: '#e2e8f0', borderWidth: 0, groupId: holder } })
  d.note(`${holder}-bar`, { x: box.x + inset, y, width: Math.max(height, Math.round(width * Math.min(1, Math.max(0, share)))), height, text: '', style: { backgroundColor: color, borderColor: color, borderWidth: 0, groupId: holder } })
}

// The room a board of lanes keeps on a slate (the engine's workshopReserve for one of up to five lanes).
const BOARD_ROOM = 1220

// Big-number tiles beside the board: a count in large type and what it counts, each in its status colors.
function scoreTiles(d, { id, x, y, width, tiles }) {
  const height = 104
  tiles.forEach((t, k) => {
    const s = TRACK_STATUS[t.status]
    const tile = `${id}-${k + 1}`
    d.note(tile, { x, y: y + k * (height + 18), width, height, text: '', style: { backgroundColor: s.fill, borderColor: s.ink, borderWidth: 0 } })
    d.note(`${tile}-big`, { x: x + 16, y: y + k * (height + 18) + 12, width: 150, height: height - 24, shape: 'rectangle', text: t.big, style: { backgroundColor: s.fill, borderWidth: 0, fontFamily: TITLE_FONT, fontSize: 56, foregroundColor: s.ink, groupId: tile } })
    d.note(`${tile}-what`, { x: x + 180, y: y + k * (height + 18) + 12, width: width - 196, height: height - 24, shape: 'rectangle', text: t.what, style: { backgroundColor: s.fill, borderWidth: 0, fontSize: 20, foregroundColor: INK, textXAlign: 'left', textYAlign: 'middle', groupId: tile } })
  })
}

const card = (id, label, laneId, k) => ({ id, label, laneId, order: String.fromCharCode(86 + k) })

// ---------- OKR health check ----------

export const OKR_OBJECTIVES = Object.freeze([
  {
    key: 'o1', title: 'Grow weekly active teams', iconKey: 'users', color: '#2563eb',
    krs: [
      { text: 'Weekly active teams from 4,200 to 6,000', now: 'now 5,100', share: 0.5, status: 'on', owner: 'growth lead' },
      { text: 'Week-four retention from 38% to 45%', now: 'now 40%', share: 0.29, status: 'risk', owner: 'product lead' },
      { text: 'Teams that invite a second member: 60%', now: 'now 61%', share: 1, status: 'on', owner: 'design lead' },
    ],
  },
  {
    key: 'o2', title: 'Make onboarding effortless', iconKey: 'pointer', color: '#7c3aed',
    krs: [
      { text: 'Time to first shared slate under 10 minutes', now: 'now 14 minutes', share: 0.45, status: 'risk', owner: 'onboarding squad' },
      { text: 'Signup to one screen, drop-off under 20%', now: 'now 31%', share: 0.15, status: 'off', owner: 'web lead' },
      { text: 'Help requests in week one down by half', now: 'down 42%', share: 0.84, status: 'on', owner: 'support lead' },
    ],
  },
  {
    key: 'o3', title: 'Run a platform people trust', iconKey: 'server', color: '#0d9488',
    krs: [
      { text: 'Uptime of 99.95% every month', now: 'now 99.97%', share: 1, status: 'on', owner: 'platform lead' },
      { text: 'Pages after hours from 12 to 4 a month', now: 'now 9', share: 0.38, status: 'off', owner: 'on-call rotation' },
      { text: 'Every restore drill passes on the first try', now: '2 of 3 passed', share: 0.67, status: 'risk', owner: 'data lead' },
    ],
  },
])

const OKR_MOVES = [
  ['Cut signup to one screen behind a switch', 'doing'],
  ['Pair each new team with a guide in week one', 'todo'],
  ['Win-back email for teams that went quiet', 'todo'],
  ['Fix the three noisiest after-hours alerts', 'doing'],
  ['Rerun the failed restore drill', 'review'],
  ['Publish the monthly uptime report', 'done'],
]

/** The Team board the OKR check keeps its moves on: what the team does this week for the key results in amber and red. */
export function okrMovesBoard() {
  return {
    version: 1,
    title: 'Moves for the key results at risk',
    lanes: [{ id: 'todo', label: 'To do' }, { id: 'doing', label: 'Doing' }, { id: 'review', label: 'Review' }, { id: 'done', label: 'Done' }],
    cards: OKR_MOVES.map(([label, lane], k) => card(`move-${k + 1}`, label, lane, k)),
  }
}

export function okrDrawing() {
  const d = drawing()
  const colWidth = 560
  const gap = 50
  const width = colWidth * 3 + gap * 2
  titleBand(d, { id: 'okr-title', title: 'Q3 OKR health check', lede: 'Three objectives, nine key results. Each owner updates their number and color every Friday.', width, iconKey: 'pulse' })
  legendRow(d, {
    id: 'okr-key', y: 186, width, statuses: ['on', 'risk', 'off'],
    howTo: 'Every Friday: write the new number, stretch the bar, set the color. Anything amber or red gets a move on the board below. Ask the agent "which key results slipped this week?"',
  })
  OKR_OBJECTIVES.forEach((o, col) => {
    const x = col * (colWidth + gap)
    const head = `okr-${o.key}`
    d.note(head, { x, y: 280, width: colWidth, height: 132, text: `Objective ${col + 1}\n${o.title}`, style: { backgroundColor: o.color, borderColor: o.color, borderWidth: 0, fontFamily: TITLE_FONT, fontSize: 26, foregroundColor: '#ffffff', textXAlign: 'left', textYAlign: 'middle' } })
    d.icon(head, o.iconKey, { cx: 1 - 56 / colWidth, cy: 0.5, size: 60, color: '#ffffff' })
    let y = 446
    o.krs.forEach((kr, k) => {
      const s = TRACK_STATUS[kr.status]
      const id = `okr-${o.key}-kr${k + 1}`
      d.note(id, {
        x, y, width: colWidth, height: 160, shape: 'rectangle',
        text: `KR ${col + 1}.${k + 1}  ${kr.text}\n${kr.now} · ${Math.round(kr.share * 100)}% of the way\nOwner: ${kr.owner}`,
        style: { backgroundColor: s.pale, borderColor: s.ink, borderWidth: 3, fontSize: 18, textXAlign: 'left', textYAlign: 'top' },
      })
      progressBar(d, id, { share: kr.share, color: s.ink, reserve: 140 })
      d.note(`${id}-chip`, { x: x + colWidth - 22 - 124, y: y + 160 - 24 - 34 + 7, width: 124, height: 34, text: s.word, style: { backgroundColor: s.fill, borderColor: s.ink, borderWidth: 2, fontSize: 15, foregroundColor: s.ink, groupId: id } })
      d.connect(k === 0 ? head : `okr-${o.key}-kr${k}`, id, { lineColor: o.color, lineWidth: 3, showChildArrow: false })
      y += 160 + 22
    })
  })
  const top = d.bounds()
  const boardY = top.y + top.height + 60
  const krs = OKR_OBJECTIVES.flatMap((o) => o.krs)
  const count = (status) => krs.filter((kr) => kr.status === status).length
  const plural = (n, one, many) => (n === 1 ? one : many)
  scoreTiles(d, {
    id: 'okr-score', x: BOARD_ROOM + 40, y: boardY, width: width - BOARD_ROOM - 40,
    tiles: [
      { status: 'on', big: String(count('on')), what: `key ${plural(count('on'), 'result', 'results')} on track` },
      { status: 'risk', big: String(count('risk')), what: `at risk: each has a move on the board` },
      { status: 'off', big: String(count('off')), what: `off track: talk about ${plural(count('off'), 'it', 'these')} first on Monday` },
    ],
  })
  return { plans: d.plans('Drew an OKR health check'), bounds: d.bounds(), board: { workshop: okrMovesBoard(), origin: { x: 0, y: boardY } } }
}

// ---------- Release readiness tracker ----------

// The stages a release goes through, each with its shape, icon, status and checks (✓ done, ○ open).
export const RELEASE_STAGES = Object.freeze([
  { key: 'freeze', title: 'Code freeze', shape: 'folded', iconKey: 'code', color: '#475569', status: 'done', checks: ['✓ release branch cut', '✓ changelog drafted', '✓ feature switches listed'], owner: 'release lead' },
  { key: 'tests', title: 'Tests pass', shape: 'hexagon', iconKey: 'gear', color: '#4d7c0f', status: 'done', checks: ['✓ unit and browser suites green', '✓ migration from 4.1 tested', '✓ load test at 2x peak'], owner: 'quality lead' },
  { key: 'security', title: 'Security review', shape: 'shield', iconKey: 'padlock', color: '#be185d', status: 'doing', checks: ['✓ dependency scan clean', '○ new token scopes signed off', '○ secrets rotated on staging'], owner: 'security lead' },
  { key: 'staging', title: 'Staging', shape: 'rack', iconKey: 'server', color: '#1d4ed8', status: 'doing', checks: ['✓ migration dry run on a copy', '○ rollback rehearsed end to end', '○ dashboards and alerts in place'], owner: 'platform lead' },
  { key: 'gate', title: 'Go / no-go\nThursday 2 pm', gate: true, color: '#b45309', status: 'todo', checks: ['○ every stage before it is green', '○ no blocker left in Today', '○ support briefed, docs ready'], owner: 'release lead' },
  { key: 'canary', title: 'Canary 5%', shape: 'relay', iconKey: 'broadcast', color: '#ea580c', status: 'todo', checks: ['○ 5% of teams for 24 hours', '○ error rate under 0.5%', '○ no slower than 4.1'], owner: 'on-call lead' },
  { key: 'rollout', title: 'Full rollout', shape: 'cloud', iconKey: 'globe', color: '#7c3aed', status: 'todo', checks: ['○ 25%, 50%, then everyone', '○ release notes published', '○ watch for a week, then close'], owner: 'release lead' },
])

const RELEASE_BLOCKERS = [
  ['Sign-in times out on slow networks', 'today'],
  ['Rollback script untested on the new schema', 'today'],
  ['Export drops pictures over 20 MB', 'new'],
  ['Search index lags on staging', 'new'],
  ['Sign-off on the new token scopes', 'waiting'],
  ['Migration dry run on a copy', 'done'],
]

/** The Triage board the release keeps its blockers on: at most three in Today, so the team finishes before it starts more. */
export function releaseBlockersBoard() {
  return {
    version: 1,
    title: 'Release blockers',
    lanes: [{ id: 'new', label: 'New' }, { id: 'today', label: 'Today' }, { id: 'waiting', label: 'Waiting' }, { id: 'done', label: 'Done' }],
    cards: RELEASE_BLOCKERS.map(([label, lane], k) => card(`blocker-${k + 1}`, label, lane, k)),
    behaviour: { version: 1, rev: 0, rules: [{ id: 'rule-1', on: true, severity: 'refuse', set: { by: 'Slatebox', at: '2026-12-02T00:00:00.000Z', via: 'preset' }, kind: 'capacity', where: 'today', max: 3 }] },
  }
}

export function releaseDrawing() {
  const d = drawing()
  const stageWidth = 230
  const gap = 56
  const width = RELEASE_STAGES.length * stageWidth + (RELEASE_STAGES.length - 1) * gap
  titleBand(d, { id: 'rel-title', title: 'Release 4.2 readiness', lede: 'Seven steps from code freeze to everyone. Go / no-go on Thursday; each step turns green when its checks are done.', width, iconKey: 'clock' })
  legendRow(d, {
    id: 'rel-key', y: 186, width, statuses: ['done', 'doing', 'todo'],
    howTo: 'Tick a check by changing ○ to ✓. When every check in a step is done, make its chip green. Blockers go on the board below. Ask the agent "what still blocks the release?"',
  })
  RELEASE_STAGES.forEach((stage, k) => {
    const x = k * (stageWidth + gap)
    const s = TRACK_STATUS[stage.status]
    const id = `rel-${stage.key}`
    const top = 300
    if (stage.gate) {
      d.note(id, { x: x - 10, y: top - 18, width: stageWidth + 20, height: 186, shape: 'diamond', text: stage.title, style: { backgroundColor: '#fff7ed', borderColor: stage.color, borderWidth: 4, fontFamily: TITLE_FONT, fontSize: 20, foregroundColor: stage.color } })
    } else {
      d.note(id, { x, y: top, width: stageWidth, height: 150, shape: outline(stage.shape), text: stage.title, style: { backgroundColor: s.pale, borderColor: stage.color, borderWidth: 3, fontFamily: TITLE_FONT, fontSize: 21, foregroundColor: INK, textYAlign: 'bottom' } })
      d.icon(id, stage.iconKey, { cx: 0.5, cy: stage.shape === 'cloud' ? 0.42 : 0.38, size: 46, color: stage.color })
    }
    d.note(`${id}-chip`, { x: x + 35, y: 500, width: stageWidth - 70, height: 36, text: s.word, style: { backgroundColor: s.fill, borderColor: s.ink, borderWidth: 2, fontSize: 16, foregroundColor: s.ink } })
    d.note(`${id}-checks`, {
      x, y: 556, width: stageWidth, height: 172, shape: 'rectangle',
      text: `${stage.checks.join('\n')}\nOwner: ${stage.owner}`,
      style: { backgroundColor: '#ffffff', borderColor: stage.color, borderWidth: 1, fontSize: 15, textXAlign: 'left', textYAlign: 'top', effect: 'dropShadow' },
    })
    if (k > 0) d.connect(`rel-${RELEASE_STAGES[k - 1].key}`, id, { lineColor: '#334155', lineWidth: 4 }, { fromEnd: 'right', toEnd: 'left' })
  })
  const top = d.bounds()
  const boardY = top.y + top.height + 60
  const steps = RELEASE_STAGES.slice(0, RELEASE_STAGES.findIndex((stage) => stage.gate))
  const done = steps.filter((stage) => stage.status === 'done').length
  const today = RELEASE_BLOCKERS.filter(([, lane]) => lane === 'today').length
  const open = RELEASE_STAGES.flatMap((stage) => stage.checks).filter((check) => check.startsWith('○')).length
  scoreTiles(d, {
    id: 'rel-score', x: BOARD_ROOM + 40, y: boardY, width: width - BOARD_ROOM - 40,
    tiles: [
      { status: 'done', big: `${done}/${steps.length}`, what: 'steps done before go / no-go' },
      { status: 'doing', big: String(open), what: 'checks still open across every step' },
      { status: 'off', big: String(today), what: `${today === 1 ? 'blocker' : 'blockers'} in Today: clear them before go / no-go` },
    ],
  })
  return { plans: d.plans('Drew a release readiness tracker'), bounds: d.bounds(), board: { workshop: releaseBlockersBoard(), origin: { x: 0, y: boardY } } }
}

export const TRACK_SLATES = Object.freeze([
  {
    slug: 'okr-health-check',
    title: 'OKR health check',
    summary: 'A quarter’s objectives and key results at a glance: progress bars, owners, status colors and a board for the moves.',
    description: 'Track a quarter’s goals in one place. Three objectives, each with three key results showing the start, the target, where you are now, a progress bar and an owner, colored on track, at risk or off track. Every Friday each owner updates their number and color; anything amber or red gets a move on the Team board underneath, one owner per card. Replace the example goals with yours, or ask the agent which key results slipped this week.',
    category: 'track',
    synonyms: ['okr', 'okrs', 'objectives', 'key results', 'goals', 'quarterly goals', 'status', 'health check', 'dashboard', 'progress', 'scorecard', 'kpi'],
    plans: () => okrDrawing().plans,
    board: () => okrDrawing().board,
    cardsLike: 'okr-key-how',
    textPadding: 10,
  },
  {
    slug: 'release-readiness-tracker',
    title: 'Release readiness tracker',
    summary: 'One release from code freeze to everyone: seven steps with checks and owners, a go / no-go gate and a blockers board.',
    description: 'Know at a glance whether a release can ship. Seven steps (code freeze, tests, security review, staging, the go / no-go meeting, a 5% canary and the full rollout), each with its checks, an owner and a status chip that turns green when the checks are done. Blockers live on the Triage board underneath, at most three in Today so the team finishes before it starts more. Copy it for each release, or ask the agent what still blocks the release.',
    category: 'track',
    synonyms: ['release', 'release checklist', 'launch readiness', 'go no-go', 'rollout', 'canary', 'deploy', 'ship', 'blockers', 'release plan', 'readiness'],
    plans: () => releaseDrawing().plans,
    board: () => releaseDrawing().board,
    cardsLike: 'rel-key-how',
    textPadding: 10,
  },
])
