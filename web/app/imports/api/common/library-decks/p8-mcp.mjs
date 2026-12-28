// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// P8. MCP in 10 minutes: how agents use tools (catalog wave 3, 2026-12-06). A blueprint at night: a navy drafting
// table with cyan wires. The camera opens on the whole board, pushes into the one-line idea (a port every tool plugs
// into), follows the cast (the host the person uses, its clients, the servers), steps through what a server offers,
// walks one tool call from discovery to answer as six numbered message tiles, stops on the consent rules, compares
// the two ways a server runs (a local process or a web address), and ends on a Slatebox tip and the citation.
//
// Sources (read 2026-12-06): the MCP documentation, "What is the Model Context Protocol (MCP)?"
// (https://modelcontextprotocol.io/docs/getting-started/intro), documentation licensed CC BY 4.0 per the project's
// LICENSE ("Documentation in this project (excluding specifications) is licensed under CC-BY-4.0"); and the MCP
// specification 2026-07-28 (https://modelcontextprotocol.io/specification/2026-07-28), Apache-2.0, used for facts
// only (roles, features, statelessness, consent rules), in our own words. No MCP logo or diagram is used; the board,
// tiles and message snippets are ours.
import { icon, line, note } from './kit.mjs'
import { board, told } from './told.mjs'

const NAVY = '#0a1630'
const PANEL = '#11224a'
const DEEP = '#0d1b3c'
const CYAN = '#4fd1e8'
const AMBER = '#ffb547'
const PAPER = '#eaf2ff'
const MUTED = '#a9bad6'
const GRID = '#1b2f5c'
const DISPLAY = 'Space Grotesk'
const BODY = 'Inter'
const MONO = 'IBM Plex Mono'
const CC_BY_URL = 'https://creativecommons.org/licenses/by/4.0/'

export const P8_SOURCES = Object.freeze([
  { title: 'What is the Model Context Protocol (MCP)?', author: 'Model Context Protocol contributors', date: '2026', url: 'https://modelcontextprotocol.io/docs/getting-started/intro', license: 'CC BY 4.0 (documentation, per the project LICENSE)', licenseUrl: CC_BY_URL },
  { title: 'Model Context Protocol specification, version 2026-07-28', author: 'Model Context Protocol contributors', date: '2026-07-28', url: 'https://modelcontextprotocol.io/specification/2026-07-28', license: 'Apache-2.0 (specification; facts only, no text adapted)', licenseUrl: 'https://www.apache.org/licenses/LICENSE-2.0' },
])

export const P8_ATTRIBUTION = 'Adapted from the Model Context Protocol documentation (modelcontextprotocol.io) by the Model Context Protocol contributors, licensed CC BY 4.0 (creativecommons.org/licenses/by/4.0). Facts checked against the MCP specification, version 2026-07-28. Changes: condensed, reorganized and re-illustrated by Slatebox.'

const label = (id, text, box, style = {}) => note(id, text, box, { backgroundColor: NAVY, opacity: 0, foregroundColor: PAPER, fontFamily: BODY, fontSize: 44, textXAlign: 'left', textYAlign: 'top', ...style })
const on = (fill) => (id, text, box, style = {}) => label(id, text, box, { backgroundColor: fill, ...style })
const onPanel = on(PANEL)
const onDeep = on(DEEP)
const kicker = (id, text, box, fill = NAVY) => label(id, text, box, { backgroundColor: fill, fontFamily: MONO, fontSize: 40, foregroundColor: CYAN, textTransform: 'uppercase', letterSpacing: 0.14 })
const card = (id, box, style = {}) => note(id, '', box, { backgroundColor: PANEL, borderColor: CYAN, borderWidth: 4, ...style }, 'roundedrectangle')

/** The three things a server offers (spec 2026-07-28, Server Features), in our words. */
export const PRIMITIVES = Object.freeze([
  { key: 'tools', name: 'Tools', icon: 'bolt', who: 'The model decides to call one', what: 'Functions the model runs: search tickets, create an event, draw a slate.' },
  { key: 'resources', name: 'Resources', icon: 'database', who: 'The app or the person picks them', what: 'Context and data to read: a file, a record, a page of a wiki.' },
  { key: 'prompts', name: 'Prompts', icon: 'brush', who: 'The person chooses one', what: 'Templated messages and workflows, such as a code review checklist.' },
])

/** One tool call, start to finish (our walk-through of the spec's request and response pattern). */
export const FLOW = Object.freeze([
  { n: '1', name: 'Discover', says: 'The client asks the server what it supports.', code: 'server/discover' },
  { n: '2', name: 'List tools', says: 'Each tool comes with a name, a description and an input schema.', code: 'tools/list' },
  { n: '3', name: 'Model picks', says: 'Given the question and the list, the model picks a tool and its arguments.', code: "{ name: 'search_tickets' }" },
  { n: '4', name: 'Person approves', says: 'The host asks before any tool runs. The person can say no.', code: 'Allow once?' },
  { n: '5', name: 'Call', says: 'The client sends the call. Every request carries its version and capabilities.', code: 'tools/call' },
  { n: '6', name: 'Answer', says: 'The result goes back to the model, which answers in the chat.', code: "resultType: 'complete'" },
])

const SERVERS = Object.freeze([
  { key: 'files', name: 'Files server', icon: 'folder', note: 'reads your project folder' },
  { key: 'tickets', name: 'Tickets server', icon: 'inbox', note: 'searches and updates issues' },
  { key: 'slates', name: 'Slatebox server', icon: 'grid', note: 'draws and edits slates' },
])

const CAST = { x: 0, y: 0 }
const PRIM = { x: 4400, y: 0 }
const FLOWAT = { x: 0, y: 2100 }
const SAFE = { x: 4400, y: 2100 }
const WIRE = { x: 8000, y: 0 }
const CITE = { x: 8000, y: 2100, width: 1300 }

export const flowIds = (k) => [`flow-${k + 1}`, `flow-${k + 1}-n`, `flow-${k + 1}-name`, `flow-${k + 1}-says`, `flow-${k + 1}-code`]
const primIds = (p) => [`pr-${p.key}`, `pr-${p.key}-icon`, `pr-${p.key}-name`, `pr-${p.key}-who`, `pr-${p.key}-what`]

function ops() {
  const out = []
  // The title and the one-line idea.
  out.push(
    kicker('t-kicker', 'Model Context Protocol, explained', { x: 0, y: -1500, width: 3000, height: 56 }),
    label('t-title', 'One port. Every tool.', { x: 0, y: -1420, width: 3600, height: 250 }, { fontFamily: DISPLAY, fontWeight: 700, fontSize: 210, letterSpacing: -0.02 }),
    label('t-sub', 'How an agent finds, asks for and uses the tools you connect, in ten minutes.', { x: 0, y: -1140, width: 3600, height: 80 }, { fontSize: 56, foregroundColor: MUTED }),
    note('port', '', { x: 0, y: -960, width: 760, height: 300 }, { backgroundColor: DEEP, borderColor: CYAN, borderWidth: 10 }, 'roundedrectangle'),
    note('port-slot', '', { x: 120, y: -850, width: 520, height: 80 }, { backgroundColor: CYAN, borderWidth: 0 }, 'roundedrectangle'),
    label('q-text', '“Think of MCP like a USB-C port for AI applications.”', { x: 860, y: -960, width: 2700, height: 170 }, { fontFamily: DISPLAY, fontWeight: 700, fontStyle: 'italic', fontSize: 72, foregroundColor: AMBER }),
    label('q-cite', 'MCP docs, What is the Model Context Protocol?', { x: 860, y: -770, width: 2700, height: 56 }, { fontFamily: MONO, fontSize: 40, foregroundColor: MUTED }),
  )
  // The cast: the host (with the model and its clients) and the servers.
  out.push(
    kicker('cast-kicker', 'The cast', { x: CAST.x, y: CAST.y - 100, width: 1600, height: 56 }),
    card('host', { x: CAST.x, y: CAST.y, width: 1800, height: 1600 }, { borderWidth: 6 }),
    icon('host-icon', 'users', { x: CAST.x + 70, y: CAST.y + 60 }, { size: 130, color: AMBER }),
    onPanel('host-name', 'Host', { x: CAST.x + 240, y: CAST.y + 60, width: 1400, height: 110 }, { fontFamily: DISPLAY, fontWeight: 700, fontSize: 96 }),
    onPanel('host-says', 'The app the person uses: a chat, an editor, an agent. It runs the model and asks the person before tools act.', { x: CAST.x + 70, y: CAST.y + 210, width: 1660, height: 220 }, { fontSize: 46, foregroundColor: MUTED }),
    note('model', '', { x: CAST.x + 70, y: CAST.y + 470, width: 1660, height: 220 }, { backgroundColor: DEEP, borderColor: AMBER, borderWidth: 4 }, 'roundedrectangle'),
    onDeep('model-text', 'Model: reads the question and the tool list, picks a tool', { x: CAST.x + 110, y: CAST.y + 500, width: 1580, height: 160 }, { fontSize: 46, fontWeight: 700, textYAlign: 'middle' }),
  )
  SERVERS.forEach((s, k) => {
    const y = CAST.y + 760 + k * 270
    out.push(
      note(`client-${s.key}`, '', { x: CAST.x + 70, y, width: 1660, height: 220 }, { backgroundColor: DEEP, borderColor: CYAN, borderWidth: 3 }, 'roundedrectangle'),
      onDeep(`client-${s.key}-text`, `Client ${k + 1}: one connection to the ${s.name.toLowerCase()}`, { x: CAST.x + 110, y: y + 30, width: 1580, height: 160 }, { fontSize: 44, textYAlign: 'middle' }),
      card(`server-${s.key}`, { x: CAST.x + 2500, y: y - 300 + k * 120, width: 1400, height: 330 }),
      icon(`server-${s.key}-icon`, s.icon, { x: CAST.x + 2560, y: y - 260 + k * 120 }, { size: 110, color: CYAN }),
      onPanel(`server-${s.key}-name`, s.name, { x: CAST.x + 2700, y: y - 270 + k * 120, width: 1160, height: 80 }, { fontFamily: DISPLAY, fontWeight: 700, fontSize: 60 }),
      onPanel(`server-${s.key}-note`, s.note, { x: CAST.x + 2700, y: y - 170 + k * 120, width: 1160, height: 160 }, { fontSize: 44, foregroundColor: MUTED }),
    )
  })
  out.push(label('cast-says', 'A server is any program that speaks MCP. Write one, and every MCP host can use it.', { x: CAST.x + 2500, y: CAST.y + 1640, width: 1400, height: 200 }, { fontSize: 44, foregroundColor: AMBER }))
  // What a server offers.
  out.push(
    kicker('pr-kicker', 'What a server offers', { x: PRIM.x, y: PRIM.y - 100, width: 2000, height: 56 }),
    label('pr-head', 'Three kinds of thing, three kinds of choice.', { x: PRIM.x, y: PRIM.y, width: 3300, height: 150 }, { fontFamily: DISPLAY, fontWeight: 700, fontSize: 96 }),
  )
  PRIMITIVES.forEach((p, k) => {
    const x = PRIM.x + k * 1130
    const y = PRIM.y + 220
    out.push(
      card(`pr-${p.key}`, { x, y, width: 1060, height: 1380 }, { borderColor: k === 0 ? AMBER : CYAN, borderWidth: k === 0 ? 8 : 4 }),
      icon(`pr-${p.key}-icon`, p.icon, { x: x + 60, y: y + 60 }, { size: 150, color: k === 0 ? AMBER : CYAN }),
      onPanel(`pr-${p.key}-name`, p.name, { x: x + 60, y: y + 250, width: 940, height: 130 }, { fontFamily: DISPLAY, fontWeight: 700, fontSize: 110 }),
      onPanel(`pr-${p.key}-who`, p.who, { x: x + 60, y: y + 420, width: 940, height: 200 }, { fontFamily: MONO, fontSize: 46, foregroundColor: k === 0 ? AMBER : CYAN }),
      onPanel(`pr-${p.key}-what`, p.what, { x: x + 60, y: y + 660, width: 940, height: 500 }, { fontSize: 52 }),
    )
  })
  // One call, start to finish: six tiles, three by two.
  out.push(
    kicker('flow-kicker', 'One tool call, start to finish', { x: FLOWAT.x, y: FLOWAT.y - 100, width: 2600, height: 56 }),
  )
  FLOW.forEach((f, k) => {
    const x = FLOWAT.x + (k % 3) * 1320
    const y = FLOWAT.y + Math.floor(k / 3) * 1000
    const amber = f.n === '4'
    out.push(
      card(`flow-${k + 1}`, { x, y, width: 1220, height: 900 }, { borderColor: amber ? AMBER : CYAN, borderWidth: amber ? 8 : 4 }),
      onPanel(`flow-${k + 1}-n`, f.n, { x: x + 60, y: y + 40, width: 200, height: 200 }, { fontFamily: DISPLAY, fontWeight: 700, fontSize: 180, foregroundColor: amber ? AMBER : CYAN }),
      onPanel(`flow-${k + 1}-name`, f.name, { x: x + 280, y: y + 90, width: 880, height: 110 }, { fontFamily: DISPLAY, fontWeight: 700, fontSize: 80 }),
      onPanel(`flow-${k + 1}-says`, f.says, { x: x + 60, y: y + 290, width: 1100, height: 330 }, { fontSize: 50 }),
      note(`flow-${k + 1}-chip`, '', { x: x + 60, y: y + 680, width: 1100, height: 150 }, { backgroundColor: DEEP, borderWidth: 0 }, 'roundedrectangle'),
      onDeep(`flow-${k + 1}-code`, f.code, { x: x + 100, y: y + 700, width: 1020, height: 110 }, { fontFamily: MONO, fontSize: 50, foregroundColor: amber ? AMBER : CYAN, textYAlign: 'middle' }),
    )
  })
  // The person stays in charge.
  const RULES = [
    'Ask the person before any tool runs, and before their data goes to a server.',
    'Show what each tool does before it is allowed.',
    'Treat a tool’s description as a claim, not a promise, unless the server is trusted.',
  ]
  out.push(
    card('safe', { x: SAFE.x, y: SAFE.y, width: 3300, height: 1900 }, { borderColor: AMBER, borderWidth: 8 }),
    kicker('safe-kicker', 'The person stays in charge', { x: SAFE.x + 80, y: SAFE.y + 70, width: 3000, height: 56 }, PANEL),
    onPanel('safe-head', 'Tools can run code. So the host asks first.', { x: SAFE.x + 80, y: SAFE.y + 150, width: 3100, height: 150 }, { fontFamily: DISPLAY, fontWeight: 700, fontSize: 96 }),
  )
  RULES.forEach((r, k) => {
    const y = SAFE.y + 400 + k * 400
    out.push(
      icon(`safe-${k + 1}-icon`, k === 2 ? 'search' : 'padlock', { x: SAFE.x + 80, y }, { size: 130, color: AMBER }),
      onPanel(`safe-${k + 1}`, r, { x: SAFE.x + 300, y, width: 2900, height: 300 }, { fontSize: 60 }),
    )
  })
  out.push(onPanel('safe-cite', 'MCP specification 2026-07-28: Security and Trust & Safety, in our words', { x: SAFE.x + 80, y: SAFE.y + 1640, width: 3100, height: 60 }, { fontFamily: MONO, fontSize: 40, foregroundColor: MUTED }))
  // Two ways a server runs.
  const WAYS = [
    { key: 'local', name: 'On your machine', icon: 'code', says: 'The host starts the server as a process and talks over stdio. Credentials come from the environment.' },
    { key: 'remote', name: 'At a web address', icon: 'cloud', says: 'The server runs somewhere else and the host reaches it over HTTP, with the spec’s sign-in rules.' },
  ]
  out.push(
    kicker('wire-kicker', 'Two ways a server runs', { x: WIRE.x, y: WIRE.y - 100, width: 2400, height: 56 }),
    label('wire-head', 'Same messages, either way.', { x: WIRE.x, y: WIRE.y, width: 2600, height: 150 }, { fontFamily: DISPLAY, fontWeight: 700, fontSize: 96 }),
  )
  WAYS.forEach((w, k) => {
    const y = WIRE.y + 220 + k * 820
    out.push(
      card(`wire-${w.key}`, { x: WIRE.x, y, width: 2600, height: 740 }),
      icon(`wire-${w.key}-icon`, w.icon, { x: WIRE.x + 70, y: y + 70 }, { size: 140, color: CYAN }),
      onPanel(`wire-${w.key}-name`, w.name, { x: WIRE.x + 260, y: y + 80, width: 2260, height: 110 }, { fontFamily: DISPLAY, fontWeight: 700, fontSize: 80 }),
      onPanel(`wire-${w.key}-says`, w.says, { x: WIRE.x + 70, y: y + 260, width: 2460, height: 420 }, { fontSize: 56 }),
    )
  })
  out.push(label('wire-says', 'The protocol is stateless: each request says which version and which client features it uses.', { x: WIRE.x, y: WIRE.y + 1880, width: 2600, height: 160 }, { fontSize: 46, foregroundColor: AMBER }))
  // A Slatebox tip and the citation.
  out.push(
    card('tip', { x: CITE.x + 1400, y: CITE.y, width: 1300, height: 900 }, { borderColor: AMBER }),
    kicker('tip-kicker', 'Slatebox tip', { x: CITE.x + 1480, y: CITE.y + 60, width: 1100, height: 56 }, PANEL),
    onPanel('tip-text', 'Connect Slatebox’s own MCP server to your agent, and ask it to draw this flow for your team. It lands as a slate you can edit together.', { x: CITE.x + 1480, y: CITE.y + 150, width: 1150, height: 680 }, { fontSize: 54 }),
    note('cite-card', '', { x: CITE.x, y: CITE.y, width: CITE.width, height: 1500 }, { backgroundColor: PAPER, borderWidth: 0 }, 'roundedrectangle'),
    label('cite-kicker', 'Sources and license', { x: CITE.x + 60, y: CITE.y + 50, width: 1100, height: 50 }, { backgroundColor: PAPER, fontFamily: MONO, fontSize: 36, foregroundColor: '#24508f', textTransform: 'uppercase', letterSpacing: 0.12 }),
    label('cite-text', P8_ATTRIBUTION, { x: CITE.x + 60, y: CITE.y + 120, width: 1180, height: 620 }, { backgroundColor: PAPER, foregroundColor: NAVY, fontSize: 42 }),
    label('cite-standard', 'Not affiliated with or endorsed by the Model Context Protocol project or its maintainers. No logo or diagram from the sources: the board, tiles and icons are drawn by Slatebox. Some icons from Noun Project (public domain), credited as each step shows them.', { x: CITE.x + 60, y: CITE.y + 760, width: 1180, height: 460 }, { backgroundColor: PAPER, foregroundColor: '#3a4a66', fontSize: 38 }),
    label('cite-url', 'modelcontextprotocol.io', { x: CITE.x + 60, y: CITE.y + 1300, width: 1180, height: 80 }, { backgroundColor: PAPER, fontFamily: MONO, fontSize: 44, foregroundColor: '#24508f' }),
  )
  // The wires: each client to its server, the flow in order.
  SERVERS.forEach((s) => out.push(line(`client-${s.key}`, `server-${s.key}`, { lineColor: CYAN, lineWidth: 5 })))
  // each row's tiles in order (the row break needs no wire: the numbers carry it)
  for (let k = 0; k < FLOW.length - 1; k += 1) if (k !== 2) out.push(line(`flow-${k + 1}`, `flow-${k + 2}`, { lineColor: k === 3 ? AMBER : CYAN, lineWidth: 6 }))
  return out
}

const HOST_IDS = ['host', 'host-icon', 'host-name', 'host-says', 'model', 'model-text', ...SERVERS.flatMap((s) => [`client-${s.key}`, `client-${s.key}-text`])]
const SERVER_IDS = SERVERS.flatMap((s) => [`server-${s.key}`, `server-${s.key}-icon`, `server-${s.key}-name`, `server-${s.key}-note`])
const PRIM_ALL = ['pr-kicker', 'pr-head', ...PRIMITIVES.flatMap(primIds)]
const SAFE_IDS = ['safe', 'safe-kicker', 'safe-head', 'safe-1-icon', 'safe-1', 'safe-2-icon', 'safe-2', 'safe-3-icon', 'safe-3', 'safe-cite']
const WIRE_IDS = ['wire-kicker', 'wire-head', 'wire-says', ...['local', 'remote'].flatMap((k) => [`wire-${k}`, `wire-${k}-icon`, `wire-${k}-name`, `wire-${k}-says`])]
const chips = (ks) => ks.flatMap((k) => [...flowIds(k), `flow-${k + 1}-chip`])

// As a presentation (told.mjs): two ends and one wire. Every step of the call has the app on one side, the server on the other, and the
// message between them on its way; the wire stops where the person is asked.
function telling() {
  const b = board({ paper: NAVY, ink: PAPER, muted: MUTED, display: DISPLAY, displayWeight: 700, body: BODY, mono: MONO }).at(0, 5200)
  const box = (words, key, color, lit, size = 270) => b.over([b.shape('roundedrectangle', size, size, { fill: lit ? color : DEEP, style: { borderColor: color, borderWidth: 8 } }), { ...b.icon(key, size * 0.42, lit ? NAVY : color), x: size * 0.29, y: size * 0.16 }, { ...b.t(words, 50, { w: size, face: DISPLAY, weight: 700, color: lit ? NAVY : PAPER, on: lit ? color : DEEP, ax: 'middle' }), x: -12, y: size * 0.68 }], { w: size, h: size })
  // the app and the server with the wire; to: 1 the message goes to the server, -1 back, 0 it stays with the app
  const wire = (to, color = CYAN) => b.over([
    { ...b.shape('rectangle', 460, 16, { fill: to ? color : GRID }), x: 270, y: 127 }, box('App', 'browser', AMBER, to >= 0), { ...box('Server', 'server', CYAN, to !== 0), x: 730 },
    ...(to ? [{ ...b.shape({ name: 'head', d: to > 0 ? 'M0 0L110 60L0 120Z' : 'M110 0L0 60L110 120Z' }, 110, 120, { fill: color }), x: 445, y: 75 }] : []),
  ], { w: 1000, h: 270 })
  b.place('cover', { l: [b.small('Model Context Protocol, explained', { color: CYAN }), b.t('One port. Every tool.', 210)], r: [b.over([b.shape('roundedrectangle', 1000, 440, { fill: DEEP, style: { borderColor: CYAN, borderWidth: 16 } }), { ...b.shape('roundedrectangle', 700, 110, { fill: CYAN }), x: 150, y: 165 }], { w: 1000, h: 440 })], steps: [{ id: 'port', move: 'zoom', reason: 'context', kicker: 'One port', say: 'The MCP docs compare it to a USB-C port: build a tool once, and every MCP host can plug it in.' }] })
  b.place('cast-now', { side: 'r', l: [b.t('Your app talks to any server the same way', 140)], r: [b.row([box('App', 'browser', AMBER, true, 340), b.over(SERVERS.map((s, k) => ({ ...b.row([b.shape('rectangle', 160, 12, { fill: CYAN }), b.icon(s.icon, 120, CYAN), b.t(['Files', 'Tickets', 'Slates'][k], 72, { w: 300, face: DISPLAY, weight: 700 })], { gap: 36 }), y: k * 210 })), { w: 640, h: 560 })], { gap: 20 })], steps: [{ id: 'cast', move: 'pan', reason: 'context', kicker: 'The cast', say: 'The app the person uses is the host. It holds one client for each server: your files, your tickets, Slatebox itself.' }] })
  const chooser = { tools: 'The model picks', resources: 'The app picks', prompts: 'You pick' }, gives = { tools: 'Things to do', resources: 'Things to read', prompts: 'Ready-made asks' }
  PRIMITIVES.forEach((p, k) => b.place(`offer-${p.key}`, { side: k % 2 ? 'r' : 'l', l: [b.icon(p.icon, 480, k ? CYAN : AMBER)], r: [b.t(p.name, 210, { color: k ? CYAN : AMBER }), b.t(gives[p.key], 90), b.t(chooser[p.key], 90, { color: MUTED })], gap: 220, steps: [{ id: p.key, move: k ? 'pan' : 'push', reason: 'compare', roll: k === 1 ? -3 : 0, kicker: p.name, say: p.what }] }))
  const TO = [1, -1, 0, 0, 1, -1], SHORT = ['What can you do?', 'Here are my tools', 'The model picks one', 'You say yes, or no', 'Do it', 'Done, here it is']
  FLOW.forEach((f, k) => b.place(`call-${f.n}`, {
    side: k % 2 ? 'r' : 'l', l: [b.t(f.n, 340, { w: 300, color: k === 3 ? AMBER : CYAN, gap: 0 }), b.t(SHORT[k], 150)], r: [k === 3 ? b.card([b.t('Run search_tickets?', 72, { w: 870, face: DISPLAY, weight: 700, on: PANEL }), b.row([b.shape('roundedrectangle', 420, 150, { fill: AMBER, words: 'Allow', style: { foregroundColor: NAVY, fontFamily: DISPLAY, fontWeight: 700, fontSize: 64 } }), b.shape('roundedrectangle', 420, 150, { fill: DEEP, words: 'No', style: { foregroundColor: PAPER, borderColor: MUTED, borderWidth: 4, fontFamily: DISPLAY, fontWeight: 700, fontSize: 64 } })], { gap: 40 })], { fill: PANEL, line: AMBER, border: 8 }) : wire(TO[k], TO[k] < 0 ? AMBER : CYAN), ...(k === 3 ? [] : [b.t(f.code, 56, { face: MONO, color: MUTED })])],
    steps: [{ id: `call-${f.n}`, move: k === 0 ? 'pull' : k === 3 ? 'push' : 'pan', reason: 'follow', roll: k === 3 ? 2 : 0, kicker: `${f.n}. ${f.name}`, say: f.says }],
  }))
  b.place('claim', { l: [b.icon('shield', 460, AMBER)], r: [b.t('The person stays in charge', 170), b.t('A tool’s description is a claim, not a promise.', 72, { color: MUTED })], gap: 200, steps: [{ id: 'consent', move: 'zoom', reason: 'detail', kicker: 'Consent', say: 'Tools can run code, so the host asks first, shows what a tool does, and does not take a description on trust.' }] })
  b.place('places', { side: 'r', l: [b.t('Same messages, near or far', 170)], r: [b.card([b.t('On your machine', 84, { w: 870, face: DISPLAY, weight: 700, on: PANEL }), b.t('stdio', 60, { w: 870, face: MONO, color: AMBER, on: PANEL, gap: 0 })], { fill: PANEL, line: AMBER, border: 8 }), b.card([b.t('At a web address', 84, { w: 870, face: DISPLAY, weight: 700, on: PANEL }), b.t('HTTP', 60, { w: 870, face: MONO, color: CYAN, on: PANEL, gap: 0 })], { fill: PANEL, line: CYAN, border: 8 })], steps: [{ id: 'wires', move: 'pan', reason: 'compare', kicker: 'Local or remote', say: 'A server runs on your machine over stdio, or at a web address over HTTP. The messages are the same.' }] })
  b.place('try', { l: [b.small('Slatebox tip', { color: CYAN }), b.t('Plug in Slatebox, and your agent draws', 160)], r: [b.icon('grid', 560, AMBER)], gap: 200, steps: [{ id: 'tip', move: 'pan', reason: 'connect', kicker: 'Slatebox tip', say: 'Connect Slatebox’s MCP server, and your agent can draw this flow on a slate your team edits together.' }] })
  b.close('license', 'What would you plug in first?', 'Adapted from the Model Context Protocol documentation, CC BY 4.0. Checked against the specification of 2026-07-28.', { id: 'citation', move: 'pull' })
  return [b, ['port', 'cast', ...PRIMITIVES.map((p) => p.key), ...FLOW.map((f) => `call-${f.n}`), 'consent', 'wires', 'tip', 'citation']]
}

export const P8_MCP = Object.freeze({
  build: told(() => P8_MCP, telling),
  slug: 'mcp-in-10-minutes',
  title: 'MCP in 10 minutes: how agents use tools',
  summary: 'The Model Context Protocol on a blueprint: the host, clients and servers, what a server offers, one tool call start to finish, and the consent rules.',
  description: 'A 10-minute blueprint for engineers and product teams: what the Model Context Protocol (MCP) is, the host, clients and servers, the tools, resources and prompts a server offers, one tool call from discovery to answer, and why the person approves before a tool runs. Adapted from the MCP documentation (CC BY 4.0), checked against the 2026-07-28 specification; not affiliated with the MCP project.',
  topic: 'engineering',
  tags: Object.freeze(['mcp', 'model context protocol', 'agents', 'tools', 'engineering', 'integrations']),
  minutes: 10,
  background: { color: NAVY, glows: [{ x: 1800, y: -1100, radius: 1600, color: CYAN, opacity: 0.12 }, { x: 6000, y: 900, radius: 2000, color: CYAN, opacity: 0.08 }, { x: 6000, y: 3200, radius: 1600, color: AMBER, opacity: 0.08 }, { x: 9500, y: 2000, radius: 1500, color: GRID, opacity: 0.5 }], grain: { opacity: 0.05 } },
  motionStyle: 'editorial',
  ops,
  steps: Object.freeze([
    { id: 'board', move: 'overview', reason: 'context', focus: ['t-kicker', 'host', 'server-slates', 'pr-prompts', 'flow-6', 'safe', 'wire-remote', 'cite-card', 'tip'], lit: 'all', fill: 0.94, kicker: 'The board', narrative: 'MCP in ten minutes: one open way for agents to find and use the tools you connect.', phoneFocus: ['t-title', 't-sub'] },
    { id: 'port', move: 'push', reason: 'detail', deep: true, focus: ['port', 'q-text', 'q-cite'], lit: ['t-kicker', 't-title', 't-sub', 'port', 'port-slot', 'q-text', 'q-cite'], own: ['q-cite'], fill: 0.9, kicker: 'One port', narrative: 'The MCP docs compare it to a USB-C port: build a tool once, and every MCP host can plug it in.', phoneFocus: ['port', 'q-text'] },
    { id: 'cast', move: 'pan', reason: 'context', focus: ['host', ...SERVER_IDS], lit: [...HOST_IDS, ...SERVER_IDS, 'cast-kicker', 'cast-says'], own: SERVER_IDS, fill: 0.9, kicker: 'The cast', narrative: 'Three parts: the host the person uses, one client per connection, and the servers that offer tools and data.', phoneFocus: ['host-name', 'host-says', 'model'] },
    { id: 'host', move: 'zoom', reason: 'detail', roll: 2, focus: ['host'], lit: HOST_IDS, fill: 0.9, kicker: 'Host and clients', narrative: 'The host runs the model and holds one client for each server it is connected to.', phoneFocus: ['model', 'client-files', 'client-tickets'] },
    { id: 'servers', move: 'pan', reason: 'follow', focus: ['server-files', 'server-tickets', 'server-slates', 'cast-says'], lit: [...SERVER_IDS, 'cast-says'], own: ['cast-says'], fill: 0.9, kicker: 'Servers', narrative: 'A server is any program that speaks MCP: your files, your tickets, Slatebox itself.', phoneFocus: ['server-files', 'server-tickets'] },
    { id: 'offers', move: 'pull', reason: 'compare', focus: ['pr-head', ...PRIMITIVES.map((p) => `pr-${p.key}`)], lit: PRIM_ALL, fill: 0.9, kicker: 'What a server offers', narrative: 'Tools, resources and prompts. The difference is who chooses: the model, the app or the person.', phoneFocus: ['pr-head', 'pr-tools'] },
    { id: 'tools', move: 'push', reason: 'detail', focus: ['pr-tools'], lit: primIds(PRIMITIVES[0]), own: ['pr-tools-what'], fill: 0.88, kicker: 'Tools', narrative: 'Tools are functions the model decides to call. That is how an agent acts, not just talks.', phoneFocus: ['pr-tools'] },
    { id: 'context', move: 'pan', reason: 'compare', roll: -2, focus: ['pr-resources', 'pr-prompts'], lit: [...primIds(PRIMITIVES[1]), ...primIds(PRIMITIVES[2])], fill: 0.9, kicker: 'Resources and prompts', narrative: 'Resources are context to read; prompts are templates the person picks.', phoneFocus: ['pr-resources'] },
    { id: 'flow', move: 'pull', reason: 'connect', focus: FLOW.map((_, k) => `flow-${k + 1}`), lit: ['flow-kicker', ...chips([0, 1, 2, 3, 4, 5])], fill: 0.92, kicker: 'One call', narrative: 'One tool call, start to finish, in six messages and one question to the person.', phoneFocus: ['flow-1', 'flow-2'] },
    { id: 'ask', move: 'zoom', reason: 'follow', focus: ['flow-1', 'flow-2', 'flow-3'], lit: chips([0, 1, 2]), own: [...flowIds(2), 'flow-3-chip'], fill: 0.9, kicker: 'Discover, list, pick', narrative: 'The client learns what the server offers, lists its tools, and the model picks one with its arguments.', phoneFocus: ['flow-3'] },
    { id: 'act', move: 'pan', reason: 'follow', focus: ['flow-4', 'flow-5', 'flow-6'], lit: chips([3, 4, 5]), own: [...flowIds(5), 'flow-6-chip'], fill: 0.9, kicker: 'Approve, call, answer', narrative: 'The person approves, the client sends the call, and the result goes back to the model for its answer.', phoneFocus: ['flow-4'] },
    { id: 'consent', move: 'push', reason: 'detail', focus: ['safe'], lit: SAFE_IDS, own: ['safe-2-icon', 'safe-2', 'safe-3-icon', 'safe-3'], fill: 0.9, kicker: 'Consent', narrative: 'Tools can run code, so the host asks first, shows what a tool does, and does not take a description on trust.', phoneFocus: ['safe-head', 'safe-1'] },
    { id: 'wires', move: 'pan', reason: 'compare', roll: 2, focus: ['wire-head', 'wire-local', 'wire-remote', 'wire-says'], lit: WIRE_IDS, fill: 0.9, kicker: 'Local or remote', narrative: 'A server runs on your machine over stdio, or at a web address over HTTP. The messages are the same.', phoneFocus: ['wire-local', 'wire-remote'] },
    { id: 'tip', move: 'hold', reason: 'connect', focus: ['tip'], lit: ['tip', 'tip-kicker', 'tip-text'], fill: 0.86, kicker: 'Slatebox tip', narrative: 'Connect Slatebox’s MCP server, and your agent can draw this flow on a slate your team edits together.', phoneFocus: ['tip-text'] },
    { id: 'citation', move: 'pan', reason: 'arrive', focus: ['cite-card'], lit: ['cite-card', 'cite-kicker', 'cite-text', 'cite-standard', 'cite-url'], fill: 0.9, kicker: 'Sources', narrative: 'Adapted from the MCP documentation, licensed CC BY 4.0, and checked against the 2026-07-28 specification.', phoneFocus: ['cite-text'] },
  ]),
  attribution: Object.freeze({
    text: P8_ATTRIBUTION,
    license: 'CC BY 4.0 (documentation); facts from the Apache-2.0 specification',
    licenseUrl: CC_BY_URL,
    sources: P8_SOURCES,
    licenseRead: '2026-12-06',
    readBy: 'Slatebox (catalog wave 3 build: the intro page, the specification overview and base protocol pages for 2026-07-28, and the repository LICENSE, read 2026-12-06)',
    mismatches: Object.freeze([]),
    excluded: Object.freeze(['the MCP logo and the docs’ diagrams (the board and tiles are ours)', 'the specification’s text (facts only, in our words)', 'the optional extensions (tasks, skills, apps)']),
  }),
})
