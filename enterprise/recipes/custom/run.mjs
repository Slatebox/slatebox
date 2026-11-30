// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// One run of a recipe built from words: its reads (reads.mjs, through the budgeted ctx.vendor), then
// what it keeps, then the one slate it answers. Without its agent the board is laid out from what it
// read, the same way every time (cards by key, lanes by the field the spec names). With its agent, one
// call of the fixed, versioned prompt recipes.custom.shape: what was read and what the person asked go
// in as data (quarantined), and the answer must be a payload webhook-render takes (INPUT_SCHEMA). An
// answer that does not check gets one repair turn; a second miss fails the run with nothing written.
// Posts are only proposed (the runtime's writeback.proposed): each asks the person first, once a day.
import { checkRenderInput, RenderInputError } from '../_shared/render-input.mjs'
import { renderPayload } from '../_shared/render.mjs'
import { count, plain } from '../_shared/text.mjs'
import { isoDayIn } from '../_slack-ledger/dates.mjs'
import { fillTemplate } from '/imports/api/common/recipe-spec.mjs'
import { CUSTOM_ROLE } from './compile.mjs'
import { readAll } from './reads.mjs'

export const MAKE_LIMITS = Object.freeze({ lanes: 12, cards: 192, maxIn: 8000, maxOut: 2000, laneChars: 60 })
const KEY = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,119}$/
const keyOf = (raw, n) => {
  const k = String(raw ?? '').replace(/[^A-Za-z0-9._:/-]+/g, '-').replace(/^[^A-Za-z0-9]+/, '').slice(0, 120)
  return KEY.test(k) ? k : `item-${n}`
}
const LANE_FIELD = { status: 'status', assignee: 'assignee', label: 'label_name', project: 'project', channel: 'channel', date: 'date' }

/** The answer the agent gives for each kind of slate (a subset of webhook-render's INPUT_SCHEMA, closed). */
export function shapeSchema(make) {
  const lane = { type: 'object', additionalProperties: false, required: ['key', 'label'], properties: { key: { type: 'string' }, label: { type: 'string' } } }
  const card = { type: 'object', additionalProperties: false, required: ['key', 'label', 'lane'], properties: { key: { type: 'string' }, label: { type: 'string' }, lane: { type: 'string' }, owner: { type: 'string' }, due: { type: 'string' } } }
  if (make.kind === 'board') return { type: 'object', additionalProperties: false, required: ['board'], properties: { board: { type: 'object', additionalProperties: false, required: ['lanes', 'cards'], properties: { title: { type: 'string' }, lanes: { type: 'array', minItems: 1, maxItems: MAKE_LIMITS.lanes, items: lane }, cards: { type: 'array', maxItems: MAKE_LIMITS.cards, items: card } } } } }
  if (make.kind === 'mermaid') return { type: 'object', additionalProperties: false, required: ['mermaid'], properties: { mermaid: { type: 'string' } } }
  if (make.kind === 'graph') return { type: 'object', additionalProperties: false, required: ['graph'], properties: { graph: { type: 'object', additionalProperties: false, required: ['nodes'], properties: { nodes: { type: 'array', maxItems: 60, items: { type: 'object', additionalProperties: false, required: ['key', 'label'], properties: { key: { type: 'string' }, label: { type: 'string' }, group: { type: 'string' } } } }, edges: { type: 'array', maxItems: 120, items: { type: 'object', additionalProperties: false, required: ['from', 'to'], properties: { from: { type: 'string' }, to: { type: 'string' }, label: { type: 'string' } } } } } } } }
  return { type: 'object', additionalProperties: false, required: ['summary', 'points'], properties: { summary: { type: 'string' }, points: { type: 'array', maxItems: 12, items: { type: 'string' } } } }
}

/** What the agent answered, as a payload (format and data) checkRenderInput takes. */
function payloadOf(make, answer, title) {
  if (make.kind === 'board') return { format: 'board', title, board: { component: make.component, title: plain(answer.board?.title || title, 100), lanes: (answer.board?.lanes || []).map((l, i) => ({ key: keyOf(l.key, i), label: plain(l.label, 60) })), cards: (answer.board?.cards || []).map((c, i) => ({ key: keyOf(c.key, i), label: plain(c.label, 120), lane: keyOf(c.lane, 0), ...(c.owner && { owner: plain(c.owner, 60) }), ...(/^\d{4}-\d{2}-\d{2}$/.test(c.due || '') && { due: c.due }) })) } }
  if (make.kind === 'mermaid') return { format: 'mermaid', title, mermaid: String(answer.mermaid || '') }
  if (make.kind === 'graph') return { format: 'graph', title, graph: { nodes: (answer.graph?.nodes || []).map((n, i) => ({ key: keyOf(n.key, i), label: plain(n.label, 300), ...(n.group && { group: plain(n.group, 120) }) })), edges: (answer.graph?.edges || []).map((e) => ({ from: keyOf(e.from, 0), to: keyOf(e.to, 0), ...(e.label && { label: plain(e.label, 80) }) })) } }
  const points = (answer.points || []).map((p, i) => ({ key: `point-${i + 1}`, label: plain(p, 300), group: 'Points' }))
  return { format: 'graph', title, graph: { nodes: [{ key: 'summary', label: plain(answer.summary, 300), group: 'Summary' }, ...points], edges: [] } }
}

/** The board laid out from what was read, with no model: same items, same cards, every time. */
export function boardFromItems(spec, results, title) {
  const make = spec.make
  const from = make.cards?.from || spec.read[0].as
  const items = results[from] || []
  const field = LANE_FIELD[make.lanesBy] || null
  const lanes = []
  const laneKey = new Map()
  const laneFor = (label) => {
    const text = plain(label || 'Other', MAKE_LIMITS.laneChars) || 'Other'
    if (!laneKey.has(text)) {
      if (lanes.length >= MAKE_LIMITS.lanes - 1 && text !== 'Other') return laneFor('Other')
      const key = keyOf(text.toLowerCase(), lanes.length)
      laneKey.set(text, key)
      lanes.push({ key, label: text })
    }
    return laneKey.get(text)
  }
  const seen = new Set()
  const cards = []
  for (const [i, it] of items.entries()) {
    if (cards.length >= MAKE_LIMITS.cards) break
    const fill = (template, fallback) => (template ? fillTemplate(template, { item: it, [from]: it, title, date: it.date }) : fallback)
    let key = keyOf(fill(make.cards?.key, it.key), i)
    while (seen.has(key)) key = keyOf(`${key}-${i}`, i)
    seen.add(key)
    const lane = laneFor(fill(make.cards?.lane, field ? it[field] : 'Items'))
    const owner = fill(make.cards?.owner, it.owner)
    const due = fill(make.cards?.due, it.due)
    const link = fill(make.cards?.link, it.link)
    cards.push({ key, label: plain(fill(make.cards?.label, it.label), 120) || key, lane, ...(owner && { owner: plain(owner, 60) }), ...(/^\d{4}-\d{2}-\d{2}$/.test(due || '') && { due }), ...(typeof link === 'string' && link.startsWith('https://') && { link }) })
  }
  if (!lanes.length) laneFor(field ? 'Nothing yet' : 'Items')
  return { format: 'board', title, board: { component: make.component, title: plain(title, 100), lanes, cards } }
}

async function shape(ctx, spec, results, title) {
  const schema = shapeSchema(spec.make)
  const material = { asked: spec.make.instruction, kind: spec.make.kind, ...(spec.make.component && { component: spec.make.component }), read: ctx.quarantine(results) }
  let problem = null
  for (let turn = 0; turn < 2; turn += 1) {
    const prompt = problem ? { ...material, fix: `Your last answer did not check: ${problem}. Answer again with the same tool.` } : material
    const answer = await ctx.ai.json({ prompt, values: { kind: spec.make.kind, name: spec.name }, schema, maxIn: MAKE_LIMITS.maxIn, maxOut: MAKE_LIMITS.maxOut, purpose: 'shape' })
    if (!answer) throw Object.assign(new Error('The agent could not make this just now. Nothing was changed; the next run tries again.'), { status: 503, code: 'ai_refused' })
    try {
      return checkRenderInput(payloadOf(spec.make, answer, title), { text: false })
    } catch (error) {
      if (!(error instanceof RenderInputError)) throw error
      problem = error.message
      ctx.log('warn', 'shape_repair', `The agent's answer did not check (${error.pointer}); it was asked once more.`)
    }
  }
  throw Object.assign(new Error('The agent\'s answer did not check twice, so nothing was changed.'), { status: 422, code: 'shape_failed' })
}

export default async function run(ctx) {
  const spec = ctx.instance.spec
  if (!spec || spec.engine !== 'custom') throw Object.assign(new Error('This recipe has no spec to run.'), { status: 409, code: 'no_spec' })
  const config = ctx.instance.config || {}
  const tz = config.tz || spec.when?.tz || 'UTC'
  const today = isoDayIn(ctx.now(), tz)
  const { results, payload, complete } = await readAll(ctx, spec)
  const title = spec.name
  const key = spec.into.per === 'key' ? today : ''
  const slate = { role: CUSTOM_ROLE, ...(key && { key }), name: plain(fillTemplate(spec.into.name, { date: today, title }), 120) || title, notes: [{ key: 'legend', anchor: 'legend', text: plain(`Kept up to date by ${spec.agentName || 'its agent'}: ${spec.summary}`, 280) }] }
  if (spec.into.slate === 'slot') {
    const [shareId] = config[spec.into.slot] || []
    if (shareId) slate.target = { shareId }
  }
  if (spec.into.merge === 'append') slate.incremental = true

  let checked
  if (spec.make.via === 'agent') checked = await shape(ctx, spec, results, title)
  else if (payload?.format === 'board' && !spec.make.lanesBy && !spec.make.cards) checked = { ...payload, data: { ...payload.data, board: { ...payload.data.board, component: spec.make.component } } }
  else checked = checkRenderInput(boardFromItems(spec, results, title), { text: false })
  const { size, modelCalls } = await renderPayload(ctx, { format: checked.format, data: checked.data, title }, slate)

  // Posts: proposed for the person's yes (their card), once a day per channel; never a channel they did not pick.
  const writes = []
  for (const w of spec.write || []) {
    const slot = String(w.to).replace(/[{}]/g, '')
    const [channel] = config[slot] || []
    if (!channel) continue
    const lead = `${plain(slate.name, 120)}: ${checked.format === 'board' ? count(size, 'card', 'cards') : count(size, 'note', 'notes')}`
    const text = w.text === 'summary' ? `${lead}. ${plain(spec.summary, 400)}` : lead
    writes.push({ kind: w.kind, target: { channel }, body: { text, slateRef: { role: CUSTOM_ROLE, ...(key && { key }) } }, key: `post:${slot}:${key || 'main'}:${today}`, once: true })
  }
  ctx.setCursor({ lastRunAt: ctx.now() })
  const readCount = Object.values(results).reduce((n, items) => n + items.length, 0)
  return {
    desired: { slates: [slate], ...(!complete && { partial: true }) },
    writes,
    summary: `${checked.format === 'board' ? count(size, 'card', 'cards') : count(size, 'note', 'notes')} from ${count(readCount, 'thing read', 'things read')}`,
    stats: { modelCalls, read: readCount },
  }
}
