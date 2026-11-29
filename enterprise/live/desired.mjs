// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What the slate should hold, from the ledger: a mind map with the meeting's topic in the center and
// its themes as branches (a topic is a branch once it came up twice, ledger.mjs isBranch). Every
// idea, decision, action, question, pro and con hangs off its theme's branch, or off the center
// while its theme is not a branch yet. As the recipes' desired set (graphFromJson,
// recipes/_shared/graph.mjs), so reconcile (server/recipes/reconcile.mjs) finds the same notes by
// the same keys every window, never moves a note it placed, and leaves alone what people changed.
//   note text  the paraphrase on its first line; the second line is its detail: what it is, who said
//              it and when in the call ("Decision · Ana · 4:12"). A note's only fields are its text
//              and its look, so the detail is written as that second line, a speaker chip.
//   legend     a branch with more than 7 notes gets an offer to group them (a legend note); the
//              grouping itself is a typed instruction (steering).
//   boards     the call's smart components (decision log, action items) are their own part.
// Only native notes and lines: nothing here is an overlay. Pure.
import { graphFromJson } from '../recipes/_shared/graph.mjs'
import { shortDate } from '../recipes/_shared/text.mjs'
import { isBranch, isOpen } from './ledger.mjs'

export const DESIRED_LIMITS = Object.freeze({ groupOfferOver: 7, notes: 300 })
export const CENTER_KEY = 'center'
export const KIND_LABELS = Object.freeze({
  topic: 'Topic', idea: 'Idea', decision: 'Decision', action: 'Action', question: 'Question', pro: 'Pro', con: 'Con',
})
// a fill for each kind, so a decision reads as a decision at a glance (text stays black on all)
export const KIND_COLORS = Object.freeze({
  center: '#23aad6', topic: '#cfe8ff', idea: '#fff3b0', decision: '#c8f0d0', action: '#ffd9b3', question: '#e6d9ff', pro: '#d6f5d6', con: '#ffd6d6',
})
const SHAPES = Object.freeze({ center: 'ellipse', topic: 'roundedrectangle' })

/** Milliseconds from the call's start as "4:12" (or "1:04:12" past the hour). */
export function callClock(ms) {
  const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

/** A row's detail: what it is, who said it and when ("Action · Ana · for Ben · due Dec 3 · 4:12"). */
export function detailOf(row) {
  const parts = [KIND_LABELS[row.kind] || 'Note']
  parts.push(row.speakers?.length ? row.speakers.slice(0, 3).join(', ') : 'Someone')
  if (row.kind === 'action') {
    if (row.data?.owner) parts.push(`for ${row.data.owner}`)
    if (row.data?.due) parts.push(`due ${shortDate(row.data.due + 'T00:00:00Z')}`)
  }
  parts.push(callClock(row.firstAt))
  return parts.join(' · ')
}

/**
 * rows: the ledger; meetingTopic: what is in the center (the slate's name, or "This call").
 * → { name, graph: { nodes, edges, frames, layout }, notes, boards }
 */
export function desiredFromLedger(rows = [], { meetingTopic = 'This call' } = {}) {
  const open = rows.filter(isOpen)
  const byKey = new Map(open.map((row) => [row.key, row]))
  const branches = open.filter(isBranch).sort((a, b) => (a.firstAt || 0) - (b.firstAt || 0))
  const points = open.filter((row) => row.kind !== 'topic').sort((a, b) => (a.firstAt || 0) - (b.firstAt || 0) || a.key.localeCompare(b.key)).slice(0, DESIRED_LIMITS.notes)
  const center = String(meetingTopic || 'This call').slice(0, 120)
  const nodes = [{ key: CENTER_KEY, label: center, shape: SHAPES.center }]
  const edges = []
  const children = new Map([[CENTER_KEY, 0]])
  const extra = new Map() // key → { kind, detail }
  for (const branch of branches) {
    nodes.push({ key: branch.key, label: branch.data.text, shape: SHAPES.topic })
    edges.push({ from: CENTER_KEY, to: branch.key })
    extra.set(branch.key, { kind: 'topic', detail: detailOf(branch) })
    children.set(branch.key, 0)
  }
  for (const point of points) {
    const parent = point.data?.topic && isBranch(byKey.get(point.data.topic)) ? point.data.topic : CENTER_KEY
    nodes.push({ key: point.key, label: point.data.text, shape: 'rectangle' })
    edges.push({ from: parent, to: point.key })
    extra.set(point.key, { kind: point.kind, detail: detailOf(point) })
    children.set(parent, (children.get(parent) || 0) + 1)
  }
  // a mind map: the center first, its branches out from it, their notes beyond (reconcile's mindmap layout)
  const { graph } = graphFromJson({ nodes, edges, layout: 'mindmap' })
  for (const node of graph.nodes) {
    const more = extra.get(node.key)
    const kind = node.key === CENTER_KEY ? 'center' : more?.kind
    node.colors = { backgroundColor: KIND_COLORS[kind] || KIND_COLORS.idea, foregroundColor: '#000000' }
    if (more) {
      node.paraphrase = node.text
      node.detail = more.detail
      node.text = `${node.text}\n${more.detail}`
    }
  }
  const notes = []
  for (const [key, count] of children) {
    if (count <= DESIRED_LIMITS.groupOfferOver) continue
    const name = key === CENTER_KEY ? center : byKey.get(key)?.data?.text
    notes.push({ key: `group:${key}`, text: `${name} has ${count} notes. Tell the agent "group ${name}" to put them under one heading.` })
  }
  return { name: center, graph, notes, boards: [] }
}
