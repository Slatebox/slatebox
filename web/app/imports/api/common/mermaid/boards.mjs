// A Mermaid kanban or quadrant chart as a smart component's board, the same board the library adds:
//   kanban         a team board: each column a lane, each item a card (2 to 5 lanes, up to 24 cards)
//   quadrantChart  an impact x effort board: each point a card, its x and y as its two scores (0 to 10)
// The board is plain data (a workshop, as slateboxjs/workshops/model validates it); the server
// checks it with the engine and stores it as the library's Keep does (server/actions/component-add-op.mjs).
// A diagram past a board's limits is drawn as frames of notes instead, and says so.
import { MERMAID_LIMITS, tooManyNotes } from './errors.mjs'

export const BOARD_LIMITS = Object.freeze({ lanes: 5, cards: 24, matrixCards: 40, label: 80, title: 120 })
const PRESET = Object.freeze({ by: 'Slatebox', at: '2026-11-21T00:00:00.000Z', via: 'preset' })

/** Plain words a board takes: one line, no markup, at most `limit` characters. */
function plain(text, limit, cut) {
  const one = `${text ?? ''}`.replace(/[\u0000-\u001f]+/g, ' ').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim()
  if (one.length <= limit) return one
  cut.count += 1
  return `${one.slice(0, limit - 1).trimEnd()}…`
}

/** Ids a board takes: short slugs, each once. */
function slugs() {
  const used = new Set()
  return (...names) => {
    let base = ''
    for (const name of names) {
      base = `${name ?? ''}`.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^[-_]+|-+$/g, '').slice(0, 56)
      if (base) break
    }
    base ||= 'item'
    let id = base
    for (let k = 2; used.has(id); k += 1) id = `${base}-${k}`
    used.add(id)
    return id
  }
}

const cutWarning = (cut) => (cut.count ? [`${cut.count} label${cut.count === 1 ? ' was' : 's were'} longer than a board shows (${BOARD_LIMITS.label} characters) and ${cut.count === 1 ? 'is' : 'are'} cut short.`] : [])

// ─── Kanban → team board ────────────────────────────────────────────────

function kanbanWorkshop(chart, title) {
  const cut = { count: 0 }
  const laneId = slugs()
  const cardId = slugs()
  const lanes = chart.columns.map((column) => ({ id: laneId(column.id, column.text), label: plain(column.text, BOARD_LIMITS.label, cut) || 'Column' }))
  let detailsLeft = 0
  const cards = chart.columns.flatMap((column, k) =>
    column.cards.map((item) => {
      const label = plain(item.text, BOARD_LIMITS.label, cut) || 'Card'
      // Who has it, how urgent, its ticket: after its words when they fit on the card.
      const details = ['assigned', 'priority', 'ticket'].map((key) => item.meta?.[key]).filter(Boolean).map((v) => plain(v, 40, { count: 0 }))
      const withDetails = [label, ...details].join(' · ')
      if (details.length && withDetails.length > BOARD_LIMITS.label) detailsLeft += 1
      return { id: cardId(item.id, item.text), label: details.length && withDetails.length <= BOARD_LIMITS.label ? withDetails : label, laneId: lanes[k].id }
    })
  )
  const warnings = cutWarning(cut)
  if (detailsLeft) warnings.push(`${detailsLeft} card${detailsLeft === 1 ? '’s' : 's’'} details (assigned, priority, ticket) did not fit beside ${detailsLeft === 1 ? 'its' : 'their'} words and ${detailsLeft === 1 ? 'is' : 'are'} left out.`)
  // An imported board starts with no rules: its columns are the team's own. Rules are added by chat.
  return { workshop: { version: 1, title, lanes, cards, behaviour: { version: 1, rev: 0, rules: [] } }, warnings }
}

// ─── Quadrant chart → impact x effort ───────────────────────────────────

// Mermaid numbers its squares from the top right, counterclockwise; the board names its own.
const SQUARES = { 1: 'Plan it', 2: 'Do now', 3: 'Later', 4: 'Skip' }
/** A position from 0 to 1 as a score from 0 to 10 on the same side of the middle (5 and up is the high half). */
const score = (v) => (v < 0.5 ? Math.min(4, Math.round(v * 10)) : Math.max(5, Math.round(v * 10)))
/** An axis's name from its ends: "Low reach --> High reach" is Reach. */
function axisName(axis, fallback) {
  if (!axis) return fallback
  const strip = (s) => `${s ?? ''}`.replace(/^(very\s+)?(low|high|less|more|small|big|weak|strong)\s+/i, '').trim()
  const low = strip(axis.low)
  const high = strip(axis.high)
  const name = (low && high && low.toLowerCase() === high.toLowerCase() ? high : high || low || fallback).replace(/^\w/, (c) => c.toUpperCase())
  return name.slice(0, 20).trim() || fallback
}

function quadrantWorkshop(chart, title) {
  const cut = { count: 0 }
  const cardId = slugs()
  const x = axisName(chart.xAxis, 'Effort')
  const y = axisName(chart.yAxis, 'Impact')
  const cards = chart.points.map((p) => ({ id: cardId(p.name), label: plain(p.name, BOARD_LIMITS.label, cut) || 'Idea', laneId: 'matrix', fields: { effort: score(p.x), impact: score(p.y) } }))
  const doNow = chart.points.filter((p) => p.x < 0.5 && p.y >= 0.5).length
  const warnings = cutWarning(cut)
  const named = Object.entries(chart.quadrants || {}).filter(([k, name]) => name && name !== SQUARES[k])
  if (named.length) warnings.push(`The board names its squares Do now, Plan it, Later and Skip; ${named.map(([k, name]) => `“${name}” is ${SQUARES[k]}`).join(', ')}.`)
  if (doNow > 3) warnings.push(`Do now holds ${doNow} here; its limit of 3 warns instead of refusing until you move some out.`)
  const workshop = {
    version: 1, kind: 'nest', title,
    nest: { layout: 'matrix', fields: [{ id: 'effort', label: x }, { id: 'impact', label: y }], axes: ['effort', 'impact'] },
    lanes: [{ id: 'matrix', label: plain(`${y} × ${x}`, BOARD_LIMITS.label, { count: 0 }) }, { id: 'unscored', label: 'Not scored yet' }],
    cards,
    behaviour: { version: 1, rev: 0, rules: [{ id: 'rule-1', on: true, severity: doNow > 3 ? 'warn' : 'refuse', set: PRESET, kind: 'quadrant', quadrant: 'do-now', max: 3 }] },
  }
  return { workshop, warnings }
}

// ─── Too big for a board: frames of notes ───────────────────────────────

/** A board model drawn as notes in frames (a column or a square each), for when it is past a board's limits. */
export function boardAsFrames(chart, reason) {
  const nodes = []
  const subgraphs = []
  const name = slugs()
  const warnings = [...(chart.warnings || [])]
  if (reason) warnings.push(reason)
  if (chart.type === 'kanban') {
    for (const column of chart.columns) {
      const frame = { id: `column:${name(column.id, column.text)}`, title: column.text, nodes: [], direction: 'TB', line: column.line }
      for (const card of column.cards) {
        const id = `card:${name(card.id, card.text)}`
        const details = ['assigned', 'priority', 'ticket'].map((key) => card.meta?.[key]).filter(Boolean)
        nodes.push({ id, text: [card.text, ...details].join('\n'), shape: 'square', slateShape: 'rectangle', line: card.line })
        frame.nodes.push(id)
      }
      subgraphs.push(frame)
    }
  } else {
    const squares = [[2, 'Do now'], [1, 'Plan it'], [3, 'Later'], [4, 'Skip']]
    const squareOf = (p) => (p.y >= 0.5 ? (p.x < 0.5 ? 2 : 1) : p.x < 0.5 ? 3 : 4)
    for (const [k, fallback] of squares) {
      const frame = { id: `square:${k}`, title: chart.quadrants?.[k] || fallback, nodes: [], direction: 'TB', line: 0 }
      for (const p of chart.points.filter((point) => squareOf(point) === k)) {
        const id = `point:${name(p.name)}`
        nodes.push({ id, text: `${p.name}\n${Math.round(p.x * 100) / 100}, ${Math.round(p.y * 100) / 100}`, shape: 'square', slateShape: 'rectangle', line: p.line })
        frame.nodes.push(id)
      }
      if (frame.nodes.length) subgraphs.push(frame)
    }
  }
  if (nodes.length + subgraphs.length > MERMAID_LIMITS.notes) throw tooManyNotes()
  return { type: chart.type, asFrames: true, direction: 'LR', ...(chart.title && { title: chart.title }), nodes, edges: [], subgraphs, warnings }
}

/**
 * A kanban or quadrant chart model (kinds.mjs) as a board: { component, workshop, warnings }, or
 * { frames } (a flowchart-shaped model) when it is past what a board holds.
 */
export function boardOfChart(chart) {
  const cut = { count: 0 }
  const title = plain(chart.title || (chart.type === 'kanban' ? 'Team board' : 'Impact × effort'), BOARD_LIMITS.title, cut) || 'Board'
  if (chart.type === 'kanban') {
    const cards = chart.columns.reduce((sum, c) => sum + c.cards.length, 0)
    if (chart.columns.length < 2 || chart.columns.length > BOARD_LIMITS.lanes || cards > BOARD_LIMITS.cards)
      return {
        frames: boardAsFrames(chart, `A team board holds 2 to ${BOARD_LIMITS.lanes} columns and up to ${BOARD_LIMITS.cards} cards; this one has ${chart.columns.length} column${chart.columns.length === 1 ? '' : 's'} and ${cards} card${cards === 1 ? '' : 's'}, so each column is drawn as a frame of notes.`),
      }
    const { workshop, warnings } = kanbanWorkshop(chart, title)
    return { component: 'team-board', workshop, warnings: [...chart.warnings, ...warnings] }
  }
  if (chart.points.length > BOARD_LIMITS.matrixCards)
    return { frames: boardAsFrames(chart, `An impact × effort board holds up to ${BOARD_LIMITS.matrixCards} cards; this chart has ${chart.points.length} points, so each square is drawn as a frame of notes.`) }
  const { workshop, warnings } = quadrantWorkshop(chart, title)
  return { component: 'impact-effort', workshop, warnings: [...chart.warnings, ...warnings] }
}
