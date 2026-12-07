// The launch-day welcome slate (Show HN, Product Hunt: first-slate-route.mjs launchWelcome): "Where Slatebox fits",
// one drawn page of real notes, built here with no agent call and nothing metered (owner 2026-12-06: the launch plan
// told an HN visitor nothing about Slatebox; "something more infographic-ey about slatebox in the broader ecosystem").
//
//   (a) the landscape: where each tool's agent works (on the team's boards, reading them, in the chat) against who can
//       run it (closed and hosted, source available, open source you run yourself), each tool with one sourced fact;
//   (b) what's different, four callouts;
//   (c) "Try it right here": three asks as chips (a click sends the ask to Ask Slatebox, which draws it beside the page)
//       and a card to connect an agent over MCP;
//   (d) the sources: slatebox.com/compare, whose pages link each vendor's own pages.
//
// Every claim about another tool comes from slatebox.com/compare (each row read from the vendor's own pages, Dec 1-4,
// 2026). Pure: no Meteor, no engine import. The server draws the operations with the engine's own applier
// (server/first-slate-board.mjs welcomeSlateContent). Icons are the infographic kit's pinned Noun Project icons (CC0).
import { ICONS } from './infographics/kit/icons.mjs'
import { roundedRectPath, outlineFits } from './infographics/components/geometry.mjs'
import { lineWidth, wrapLines } from './infographics/components/text.mjs'
import { askLink } from './ask-links.mjs'

export { askLink, askOfLink } from './ask-links.mjs'

export const ECOSYSTEM_VERSION = 1
export const ECOSYSTEM_KEY = 'welcome.ecosystem'
export const ECOSYSTEM_TITLE = 'Where Slatebox fits'
/** The page note under everything (it holds the chips): drawings keep clear of it (server/actions/beside-boards.mjs). */
export const ECOSYSTEM_PAGE_ID = 'eco-page'

/** The three first moves: each chip on the page and each starter in Ask Slatebox sends one of these. All draw. */
export const ECOSYSTEM_ASKS = Object.freeze([
  'Draw the architecture of a URL shortener',
  'Draw a flowchart: sign up → verify email → pick a plan → invite the team',
  'Mind map: ways a dev team could use a shared canvas with agents',
])

/** Where each fact on the page comes from (the Sources note lists them; each page links the vendors' own pages). */
export const ECOSYSTEM_SOURCES = Object.freeze([
  'slatebox.com/compare/open-source-whiteboard-with-agents',
  'slatebox.com/compare/whiteboard-mcp-server',
  'slatebox.com/compare/self-hosted-whiteboard',
  'slatebox.com/compare/open-source-miro-alternative, figjam, mural, lucidspark, whimsical, tldraw, excalidraw, drawio, affine',
])
export const SOURCES_URL = 'https://slatebox.com/compare/'
export const CONNECT_URL = 'https://docs.slatebox.com/mcp/'
export const MCP_ADDRESS = 'https://app.slatebox.com/mcp'

// ─── the look ────────────────────────────────────────────────────────
const C = Object.freeze({
  pageTop: '#0D1430', pageBottom: '#1B2757', panel: '#152049', panelLine: '#2B3B73', cell: '#1A2754', cellEmpty: '#16214A',
  ink: '#FFFFFF', soft: '#C7D1EE', muted: '#9DABD3', faint: '#7A88B3', blue: '#7EA8FF', mint: '#5EE6B8', teal: '#38BDE6',
  navy: '#0D1430', amber: '#FFC957', amberDeep: '#F4A93B', card: '#F7F9FF', cardInk: '#16204A', canvas: '#E9EDF6',
})
const DISPLAY = 'Space Grotesk'
const TEXT = 'Inter'
const LH = 1.3

/** A rounded outline at exactly w x h (the engine's rounded rectangle when the proportions are too thin). */
const rounded = (w, h, r, name = 'eco-round') => (outlineFits(w, h) ? { name, d: roundedRectPath(w, h, r), fillRule: 'nonzero' } : 'roundedrectangle')

/**
 * Paragraphs in one note, wrapped here into lines (the estimate errs wide, so the engine never wraps them again), each
 * line in its paragraph's size, color and weight (the engine's textLines). → { text, textLines, height }
 * paras: [{ text, size, color, bold?, weight? }]; '' is a small gap. w: the width the words may take.
 */
// The kit's estimate is close for Inter and Space Grotesk once the web fonts have loaded: measured on PROD
// (launch walk 2026-12-07, Chrome, fonts loaded) the drawn words take 0.89 to 1.03 of it. The 0.85 read earlier was the
// fallback sans-serif, before Inter arrived; cutting to 0.91 made lines the engine wrapped again ("where the / agent /
// works", "keep / or / discard"). So the estimate is padded to 1.06: the engine never has to wrap a line itself.
const measure = (line, style) => lineWidth(line, style) * 1.06

export function setText(paras, w, family = TEXT, { upper = false, tracking = 0 } = {}) {
  const lines = []
  const textLines = []
  let height = 14
  for (const p of paras) {
    const weight = p.weight ?? (p.bold ? 700 : 400)
    const style = { family, size: p.size, weight, tracking, ...(upper && { case: 'uppercase' }) }
    const wrapped = p.text ? wrapLines(p.text, style, Math.max(40, w), measure) : ['\u200B']
    for (const line of wrapped) {
      lines.push(line)
      textLines.push({ fontSize: p.size, color: p.color, weight: weight >= 600 ? 'bold' : 'normal' })
      height += p.size * LH
    }
  }
  return { text: lines.join('\n'), textLines, height: Math.ceil(height) }
}

// ─── the page ────────────────────────────────────────────────────────
export const PAGE_WIDTH = 2000

// The landscape's columns (who can run it) and rows (where the agent works), left to right and top to bottom.
const COLUMNS = Object.freeze([
  { id: 'closed', label: 'Closed, hosted only', w: 400 },
  { id: 'available', label: 'Source available', w: 270 },
  { id: 'open', label: 'Open source, run it yourself', w: 390 },
])
const ROWS = Object.freeze([
  { id: 'boards', label: 'Edits the boards your team shares', icon: 'users' },
  { id: 'reads', label: 'Reads and searches your boards', icon: 'search' },
  { id: 'chat', label: 'Draws inside the chat', icon: 'chat' },
])

/**
 * The tools on the landscape: where each sits, and one fact from its row on slatebox.com/compare. No tool is placed
 * where its own pages do not put it; a fact names its source page in ECOSYSTEM_SOURCES.
 */
export const LANDSCAPE = Object.freeze([
  { name: 'Miro', row: 'boards', column: 'closed', fact: 'Its MCP server builds boards. Free plan: 100 calls a day' },
  { name: 'FigJam', row: 'boards', column: 'closed', fact: 'Figma’s MCP server edits FigJam. Starter: 20 calls a month' },
  { name: 'Excalidraw+', row: 'boards', column: 'closed', fact: 'Hosted. Its MCP server, in public beta, edits scenes in a team workspace' },
  { name: 'Mural, Lucid, Whimsical, Zoom Whiteboard', row: 'boards', column: 'closed', fact: 'Each has an MCP server too', small: true },
  { name: 'Slatebox', row: 'boards', column: 'open', fact: 'MIT (the integrations folder is source-available), one container. Any MCP agent edits the live slate as a named cursor; you keep or discard each change', us: true },
  { name: 'AFFiNE', row: 'reads', column: 'open', fact: 'MIT editor. Its MCP server reads docs and boards; writing is in development builds only' },
  { name: 'tldraw', row: 'chat', column: 'available', fact: 'Its MCP App puts a canvas in the chat. Its canvas library needs a license key for production use' },
  { name: 'Excalidraw', row: 'chat', column: 'open', fact: 'MIT. Its open-source MCP App draws in the chat' },
  { name: 'draw.io', row: 'chat', column: 'open', fact: 'Apache 2.0. Its MCP App shows diagrams in the chat' },
])

export const DIFFERENT = Object.freeze([
  { icon: 'code', title: 'MIT, in one container', body: 'App, live relay and database: npx slatebox install. Single sign-on and SCIM are free when you run it. The integrations folder is source-available, free in every install.' },
  { icon: 'users', title: 'Any MCP agent, as a named cursor', body: 'Claude, ChatGPT, Cursor or your own agent shows its plan on the slate. You keep or discard each change.' },
  { icon: 'shield', title: 'Boards keep their own rules', body: 'Lane limits, dependencies and deadlines hold for people and agents alike.' },
  { icon: 'refresh', title: 'Recipes keep slates current', body: 'From GitHub, Slack and Linear: a diagram that follows the repo, a decision log from a channel.' },
])

/**
 * The page's operations: add_nodes for every note (ids eco-…), then the slate's background. origin: the app's own
 * address, for the chips' links. → { operations, chips: [{ id, ask }], box: {x,y,w,h} }
 */
export function ecosystemOperations({ origin = 'https://app.slatebox.com' } = {}) {
  const ops = []
  const chips = []
  const add = (id, { x, y, w, h, shape = 'rectangle', text = '', style = {} }) => {
    ops.push({ kind: 'add_nodes', count: 1, ids: [`eco-${id}`], shape, ...(text && { text }), x: Math.round(x), y: Math.round(y), width: Math.round(Math.max(20, w)), height: Math.round(Math.max(20, h)), style })
    return `eco-${id}`
  }
  const clear = { opacity: 0, borderWidth: 0, borderOpacity: 0 }
  // words on the page: a clear note holding them, wrapped here (setText). → the note's height
  const words = (id, paras, { x, y, w, family = TEXT, align = 'left', upper = false, tracking = 0, link = null }) => {
    const set = setText(paras, w - 14, family, { upper, tracking })
    add(id, { x, y, w, h: set.height, text: set.text, style: {
      backgroundColor: C.navy, ...clear, fontFamily: family, fontSize: paras[0].size, foregroundColor: paras[0].color,
      textXAlign: align === 'center' ? 'middle' : align, textYAlign: 'top', textLines: set.textLines,
      ...(tracking && { letterSpacing: tracking }), ...(upper && { textTransform: 'uppercase' }), ...(link && { link }),
    } })
    return set.height
  }
  // a card holding its own words (rounded, filled), the words wrapped to leave room for a link's badge. → height
  const card = (id, paras, { x, y, w, h = null, pad = 18, family = TEXT, style = {}, radius = 18, link = null, valign = 'middle' }) => {
    const room = link ? 34 : 0
    const set = setText(paras, w - 2 * pad - room - w * 0.08, family)
    const height = Math.max(h ?? 0, set.height + 2 * pad)
    add(id, { x, y, w, h: height, shape: rounded(w, height, radius, `eco-${id.replace(/-\d+$/, '')}`), text: set.text, style: {
      borderWidth: 0, fontFamily: family, fontSize: paras[0].size, foregroundColor: paras[0].color, textXAlign: 'left', textYAlign: valign,
      textLines: set.textLines, ...(link && { link }), ...style,
    } })
    return height
  }
  const icon = (id, key, { x, y, size, color, badge = null, scale = 0.54 }) => {
    const kit = ICONS[key]
    if (!kit) throw new Error(`No icon ${key}`)
    if (badge) add(`${id}-bg`, { x, y, w: size, h: size, shape: 'circle', style: { backgroundColor: badge, borderWidth: 0 } })
    const inner = badge ? size * scale : size
    const aspect = kit.aspect || 1
    const iw = Math.max(20, aspect >= 1 ? inner : inner * aspect)
    const ih = Math.max(20, aspect >= 1 ? inner / aspect : inner)
    add(id, { x: x + (size - iw) / 2, y: y + (size - ih) / 2, w: iw, h: ih, shape: { name: kit.name || key, d: kit.d, fillRule: kit.fillRule === 'evenodd' ? 'evenodd' : 'nonzero' }, style: { backgroundColor: color, borderColor: color, borderWidth: 0 } })
  }

  const M = 64
  const W = PAGE_WIDTH
  // the page: a deep navy card, locked so a drag moves what is on it, never the page (its height is set at the end)
  add('page', { x: 0, y: 0, w: W, h: 1000, style: {
    backgroundColor: C.pageTop, borderWidth: 0, locked: true, elevation: 'e3',
    fillGradient: { type: 'linear', angle: 70, stops: [{ offset: 0, color: C.pageTop }, { offset: 0.55, color: '#142057' }, { offset: 1, color: C.pageBottom }] },
  } })

  // header
  words('kicker', [{ text: 'An open-source team canvas for people and agents', size: 22, color: C.blue, weight: 700 }], { x: M, y: 58, w: 1100, upper: true, tracking: 0.12 })
  words('title', [{ text: ECOSYSTEM_TITLE, size: 96, color: C.ink, weight: 700 }], { x: M - 4, y: 90, w: 1150, family: DISPLAY })
  words('subtitle', [{ text: 'Nearly every whiteboard has an MCP server now. What differs is where the agent works, and whether you can run it all yourself.', size: 29, color: C.soft }], { x: M, y: 232, w: 1120 })

  // top right: three facts as pills
  const pills = [['check', 'Open source, MIT'], ['server', 'One container to self-host'], ['person', 'No sign-up to try this slate']]
  pills.forEach(([key, label], i) => {
    const y = 70 + i * 78
    add(`pill-${i}`, { x: W - M - 470, y, w: 470, h: 62, shape: rounded(470, 62, 31, 'eco-pill'), style: { backgroundColor: '#1D2A5E', borderColor: '#3A4C8C', borderWidth: 1.5 } })
    icon(`pill-${i}-icon`, key, { x: W - M - 456, y: y + 10, size: 42, color: C.navy, badge: C.mint, scale: 0.6 })
    words(`pill-${i}-text`, [{ text: label, size: 24, color: C.ink, weight: 600 }], { x: W - M - 400, y: y + 14, w: 390 })
  })

  // (a) the landscape
  const rowLabelW = 150
  const gap = 14
  const pad = 24
  const P = { x: M, y: 340, w: pad * 2 + rowLabelW + COLUMNS.reduce((sum, col) => sum + col.w + gap, 0) }
  const colX = []
  let cx = P.x + pad + rowLabelW + gap
  for (const col of COLUMNS) { colX.push(cx); cx += col.w + gap }
  const cardPad = 12
  const toolParas = (tool) => tool.us
    ? [{ text: tool.name, size: 42, color: C.navy, bold: true }, { text: '', size: 6 }, { text: tool.fact, size: 24, color: C.cardInk, weight: 500 }]
    : tool.small
      ? [{ text: `Also: ${tool.name}`, size: 21, color: C.soft, bold: true }, { text: tool.fact, size: 21, color: C.muted }]
      : [{ text: tool.name, size: 29, color: C.ink, bold: true }, { text: tool.fact, size: 21, color: C.soft }]
  const toolHeight = (tool, w) => setText(toolParas(tool), w - 2 * 14 - w * 0.08, tool.us ? DISPLAY : TEXT).height + 2 * 14
  const HERE = 'You are here. Click a chip to watch the agent work on this slate.'
  const hereH = setText([{ text: HERE, size: 21, color: C.mint }], COLUMNS[2].w - 2 * cardPad - 14).height
  // each row as tall as its fullest cell
  const rowH = ROWS.map((row) => Math.max(130, ...COLUMNS.map((col) => {
    const tools = LANDSCAPE.filter((t) => t.row === row.id && t.column === col.id)
    return tools.reduce((sum, t) => sum + toolHeight(t, col.w - 2 * cardPad) + 10 + (t.us ? hereH + 10 : 0), cardPad + 2)
  })))
  const head = 136
  const colHeadY = P.y + head
  const gridY = colHeadY + 64
  const panelH = head + 64 + rowH.reduce((a, b) => a + b, 0) + gap * (ROWS.length - 1) + pad
  add('map', { x: P.x, y: P.y, w: P.w, h: panelH, shape: rounded(P.w, panelH, 28, 'eco-panel'), style: { backgroundColor: C.panel, borderColor: C.panelLine, borderWidth: 1.5 } })
  words('map-title', [{ text: 'The landscape', size: 44, color: C.ink, weight: 700 }], { x: P.x + 28, y: P.y + 20, w: 700, family: DISPLAY })
  words('map-caption', [{ text: 'Where each tool’s agent works, and who can run it. Facts from each tool’s own pages, read December 1 to 4, 2026.', size: 21, color: C.muted }], { x: P.x + 28, y: P.y + 80, w: P.w - 56 })
  COLUMNS.forEach((col, i) => {
    const open = col.id === 'open'
    add(`col-${col.id}`, { x: colX[i], y: colHeadY, w: col.w, h: 50, shape: rounded(col.w, 50, 25, 'eco-colhead'), style: { backgroundColor: open ? '#1C4C58' : '#23315F', borderWidth: 0 } })
    words(`col-${col.id}-text`, [{ text: col.label, size: 21, color: open ? C.mint : C.soft, weight: 700 }], { x: colX[i] + 6, y: colHeadY + 10, w: col.w - 12, align: 'center' })
  })
  let ry = gridY
  ROWS.forEach((row, r) => {
    const h = rowH[r]
    icon(`row-${row.id}-icon`, row.icon, { x: P.x + pad, y: ry + 6, size: 54, color: C.navy, badge: C.blue, scale: 0.56 })
    words(`row-${row.id}`, [{ text: row.label, size: 22, color: C.ink, weight: 700 }], { x: P.x + pad - 7, y: ry + 70, w: rowLabelW + 10 })
    COLUMNS.forEach((col, c) => {
      const tools = LANDSCAPE.filter((t) => t.row === row.id && t.column === col.id)
      const ours = tools.some((t) => t.us)
      add(`cell-${row.id}-${col.id}`, { x: colX[c], y: ry, w: col.w, h, shape: rounded(col.w, h, 18, 'eco-cell'), style: {
        backgroundColor: tools.length ? C.cell : '#18234C', borderWidth: ours ? 2.5 : 1, borderColor: ours ? C.mint : '#24326A', borderStyle: ours ? 'dashed' : 'solid',
      } })
      let ty = ry + cardPad
      for (const tool of tools) {
        const w = col.w - 2 * cardPad
        const id = `tool-${tool.name.split(',')[0].toLowerCase().replace(/\+/g, '-plus').replace(/[^a-z0-9]+/g, '-').replace(/-+$/, '')}`
        const ch = card(id, toolParas(tool), { x: colX[c] + cardPad, y: ty, w, pad: 14, family: tool.us ? DISPLAY : TEXT, radius: tool.us ? 18 : 14, style: tool.us
          ? { backgroundColor: C.mint, elevation: 'e3', glow: { color: C.mint, radius: 30, opacity: 0.5 },
            fillGradient: { type: 'linear', angle: 135, stops: [{ offset: 0, color: C.mint }, { offset: 1, color: C.teal }] } }
          : { backgroundColor: tool.small ? '#1C2858' : '#25356D', ...(!tool.small && { elevation: 'e1' }) } })
        ty += ch + 10
        if (tool.us) {
          words('you-are-here', [{ text: HERE, size: 21, color: C.mint }], { x: colX[c] + cardPad, y: ty, w: w })
          ty += hereH + 10
        }
      }
    })
    ry += h + gap
  })

  // (c) try it right here, beside the landscape
  const T = { x: P.x + P.w + 32, y: P.y, w: W - (P.x + P.w + 32) - M, h: panelH }
  add('try', { x: T.x, y: T.y, w: T.w, h: T.h, shape: rounded(T.w, T.h, 28, 'eco-try'), style: {
    backgroundColor: '#1C2859', borderColor: C.amber, borderWidth: 2.5, borderStyle: 'dashed',
  } })
  icon('try-icon', 'sparkle', { x: T.x + 26, y: T.y + 22, size: 60, color: C.navy, badge: C.amber })
  words('try-title', [{ text: 'Try it right here', size: 44, color: C.ink, weight: 700 }], { x: T.x + 100, y: T.y + 22, w: T.w - 120, family: DISPLAY })
  const lineH = words('try-line', [{ text: 'Click a chip. Slatebox’s agent draws it beside this page, and you keep or discard it.', size: 22, color: C.soft }], { x: T.x + 26, y: T.y + 98, w: T.w - 52 })
  const chipW = T.w - 52
  let chipY = T.y + 98 + lineH + 14
  ECOSYSTEM_ASKS.forEach((ask, i) => {
    const link = askLink(ask, origin)
    const h = card(`chip-${i}`, [{ text: 'Click to ask', size: 18, color: '#6B4100', bold: true }, { text: '', size: 4 }, { text: ask, size: 25, color: C.navy, bold: true }], {
      x: T.x + 26, y: chipY, w: chipW, pad: 18, radius: 20, link,
      style: { backgroundColor: C.amber, elevation: 'e2', fillGradient: { type: 'linear', angle: 135, stops: [{ offset: 0, color: C.amber }, { offset: 1, color: C.amberDeep }] } },
    })
    chips.push({ id: `eco-chip-${i}`, ask })
    chipY += h + 16
  })
  words('try-own', [{ text: 'Or type your own ask in Ask Slatebox: a diagram, a plan, a board with rules.', size: 22, color: C.muted }], { x: T.x + 26, y: chipY + 6, w: T.w - 100 })
  // the MCP card: connect your own agent (opens the docs), at the foot of the column
  const mcpParas = [
    { text: 'Or connect your own agent', size: 26, color: C.ink, bold: true },
    { text: 'app.slatebox.com/mcp', size: 23, color: C.mint, bold: true },
    { text: 'Claude, ChatGPT, Codex, Cursor or any MCP client. Free with an account.', size: 21, color: C.soft },
  ]
  const mcpH = setText(mcpParas, chipW - 2 * 18 - 34 - chipW * 0.08).height + 36
  card('mcp', mcpParas, { x: T.x + 26, y: Math.max(chipY + 8, T.y + T.h - 26 - mcpH), w: chipW, pad: 18, radius: 20, link: CONNECT_URL, style: { backgroundColor: C.panel, borderColor: C.mint, borderWidth: 2 } })

  // (b) what's different, a row of four under both
  const D = { y: P.y + panelH + 40 }
  words('diff-title', [{ text: 'What’s different', size: 44, color: C.ink, weight: 700 }], { x: M, y: D.y, w: 800, family: DISPLAY })
  const diffGap = 18
  const diffW = (W - 2 * M - diffGap * (DIFFERENT.length - 1)) / DIFFERENT.length
  const diffTextW = diffW - 104 - 34
  const diffSets = DIFFERENT.map((item) => setText([{ text: item.title, size: 27, color: C.ink, bold: true }, { text: '', size: 6 }, { text: item.body, size: 22, color: C.soft }], diffTextW - 14))
  const diffH = Math.max(...diffSets.map((set) => set.height)) + 40
  DIFFERENT.forEach((item, i) => {
    const x = M + i * (diffW + diffGap)
    const y = D.y + 68
    add(`diff-${i}`, { x, y, w: diffW, h: diffH, shape: rounded(diffW, diffH, 22, 'eco-diff'), style: { backgroundColor: C.panel, borderColor: i === 1 ? C.mint : C.panelLine, borderWidth: 1.5 } })
    icon(`diff-${i}-icon`, item.icon, { x: x + 22, y: y + 22, size: 64, color: C.navy, badge: i === 1 ? C.mint : C.blue })
    const set = diffSets[i]
    add(`diff-${i}-text`, { x: x + 100, y: y + 20, w: diffTextW, h: set.height, text: set.text, style: {
      backgroundColor: C.panel, ...clear, fontFamily: TEXT, fontSize: 22, foregroundColor: C.soft, textXAlign: 'left', textYAlign: 'top', textLines: set.textLines,
    } })
  })

  // (d) sources, small and plain, at the foot of the page
  const sy = D.y + 68 + diffH + 26
  const sourcesH = card('sources', [
    { text: 'Sources', size: 19, color: C.ink, bold: true },
    { text: 'Every fact about another tool is from slatebox.com/compare, whose pages link each vendor’s own pages (read December 1 to 4, 2026; check them for the latest). This note links there.', size: 18, color: C.muted },
  ], { x: M, y: sy, w: 1300, pad: 12, radius: 12, link: SOURCES_URL, style: { backgroundColor: '#18234F', borderColor: C.faint, borderWidth: 1, borderStyle: 'dashed' } })

  const height = Math.round(sy + sourcesH + 40)
  // the page grows to hold what is on it
  ops[0].height = height
  ops[0].shape = rounded(W, height, 40, 'eco-page')
  ops.push({ kind: 'update_slate', changes: { background: { color: C.canvas } } })
  return { operations: ops, chips, box: { x: 0, y: 0, w: W, h: height } }
}
