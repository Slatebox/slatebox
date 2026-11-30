// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A checked payload (a graph, Mermaid, a board or prose, in webhook-render's INPUT_SCHEMA shape) as
// the one slate a recipe keeps for its key. Shared by render from a webhook (posted data) and by
// recipes built from words (enterprise/recipes/custom: what its reads or its agent made). Keys are
// the sender's, so the same payload twice asks for the same slate, and removing one node and adding
// another is one delete and one add, with no moves. Prose costs one model call (≤ 8k in, 1.5k out).
import { graphFromJson, graphFromMermaid } from './graph.mjs'
import { https, plain } from './text.mjs'

export const BOARD_PAGE = 24

export const TEXT_SCHEMA = Object.freeze({
  type: 'object',
  additionalProperties: false,
  required: ['nodes', 'edges'],
  properties: {
    nodes: { type: 'array', maxItems: 60, items: { type: 'object', additionalProperties: false, required: ['key', 'label'], properties: { key: { type: 'string' }, label: { type: 'string' }, group: { type: 'string' } } } },
    edges: { type: 'array', maxItems: 120, items: { type: 'object', additionalProperties: false, required: ['from', 'to'], properties: { from: { type: 'string' }, to: { type: 'string' }, label: { type: 'string' } } } },
  },
})

/** A payload's board as the boards of one slate, 24 cards a board. */
export function boardsOf(b, title) {
  const cards = b.cards.map((c) => ({ key: c.key, label: plain(c.label, 120), lane: c.lane, ...(c.owner && { owner: plain(c.owner, 60) }), ...(c.due && { due: c.due }), ...(https(c.link) && { link: https(c.link) }), ...(c.fields && { fields: Object.fromEntries(Object.entries(c.fields).map(([k, v]) => [plain(k, 40), plain(v, 200)])) }), ...(c.dependsOn?.length && { dependsOn: c.dependsOn }) }))
  const lanes = b.lanes.map((l) => ({ key: l.key, label: plain(l.label, 60) }))
  const boards = []
  for (let i = 0; i < cards.length; i += BOARD_PAGE) boards.push({ key: `board-${i / BOARD_PAGE + 1}`, component: b.component, title: plain(b.title || title || 'Board', 100) + (cards.length > BOARD_PAGE ? ` (${i / BOARD_PAGE + 1})` : ''), lanes, cards: cards.slice(i, i + BOARD_PAGE) })
  if (!boards.length) boards.push({ key: 'board-1', component: b.component, title: plain(b.title || title || 'Board', 100), lanes, cards: [] })
  return { boards, size: cards.length }
}

/**
 * One payload as a desired slate. slate: { role, key, name, notes } to fill in; format and data as
 * checkRenderInput answered. → { slate, size, modelCalls }. Throws { status, code } when Mermaid does
 * not parse (mermaidError maps it) or the agent could not draw the prose.
 */
export async function renderPayload(ctx, { format, data, title }, slate, { mermaidError = (e) => e } = {}) {
  let modelCalls = 0
  let size = 0
  if (format === 'graph') {
    const { graph } = graphFromJson(data.graph)
    slate.graph = graph
    size = graph.nodes.length
  } else if (format === 'mermaid') {
    try {
      slate.graph = graphFromMermaid(data.mermaid)
    } catch (error) {
      throw mermaidError(error)
    }
    size = slate.graph.nodes.length
  } else if (format === 'board') {
    const made = boardsOf(data.board, title)
    slate.boards = made.boards
    size = made.size
  } else {
    modelCalls++
    const answer = await ctx.ai.json({ prompt: data.text, schema: TEXT_SCHEMA, maxIn: 8000, maxOut: 1500, purpose: 'text' })
    if (!answer?.nodes) throw Object.assign(new Error('The agent could not draw that text just now. Post it again, or post a graph.'), { status: 503, code: 'ai_refused' })
    const { graph } = graphFromJson(answer)
    slate.graph = graph
    size = graph.nodes.length
  }
  return { slate, size, modelCalls }
}
