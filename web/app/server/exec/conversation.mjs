// The in-app conversation's drawing requests on exec: Preview / Keep / Discard.
//   preview: the direct path (typed steps and pasted lines, and anything with no AI to draft it)
//            turns the request into one canvas plan and previews it through the registry; the
//            AI path (anyone signed in on Cloud, metered; self-host with workshop AI) lets the model
//            write a program that runs in the sealed runner as a preview of this slate only.
//            Either way, what Keep will save is recorded: the writes, with their exact inputs.
//   keep:    sends those writes again in save mode, in order, with keys derived from the
//            preview's run, so a double click replays instead of saving twice. Keep is the
//            person's confirmation, so nothing is held; the reasons a script run would be held
//            for are shown as warnings in the preview instead.
// The principal is the person's session acting as an agent of their own account, with read
// and write but never sharing; it is rate-limited through the account's window.
import { createHash } from 'node:crypto'
import { nativeCanvasDraft } from '../../imports/api/common/native-canvas-conversation.mjs'
import { draftToPlan } from '../../imports/api/common/canvas-draft-plan.mjs'
import { lineRequest } from '../../imports/api/common/line-requests.mjs'
import { previewCanvasOf } from '../../imports/api/common/conversation-preview.mjs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { deriveKey, newExecId as defaultExecId } from './keys.mjs'
import { execChat } from '../methods/ai/exec-chat.mjs'
import { bracketDrawing, bracketWhy, placeholderDrawing, placeholderWhy, sayOperations, unbracketText } from '../../imports/api/common/draft-placeholders.mjs'
import { usSpelling } from '../../imports/api/common/us-spelling.mjs'
import { isCreditNote } from '../../imports/api/common/vendor-icons/legend.mjs'

export const sessionPrincipal = (userId, connectionId) => ({
  kind: 'agent',
  userId,
  tokenId: 'session:' + connectionId,
  tokenName: 'Slatebox conversation',
  scopes: ['slates:read', 'slates:write'],
  // Its canvas plans are written by a model: slates.applyOperations repairs the slips that have one
  // meaning only (normalizePlan) before checking them, and refuses anything else as written.
  modelPlans: true,
})

// The AI gate, unchanged: a model drafts only for an account that may generate, and only for
// a request that reads as prose (typed steps and pasted arrows are drawn directly).
export const aiQualifies = ({ canGenerate, message }) =>
  Boolean(canGenerate) && typeof message === 'string' && message.trim().length >= 10 && !/[→]|->/.test(message)

// What Keep compares with what Preview saw: a change to the drawing in between refuses Keep.
export const boardDigest = (board) =>
  createHash('sha256')
    .update(JSON.stringify([
      board.nodes || [], board.nativeConversationRevision || 0, board.creative?.model?.kind || null,
      board.options?.creationBrief || '', board.options?.name || '',
    ]))
    .digest('hex')

// The conversation's registry authorizes by the person's session (the rule the canvas uses):
// `opened` is what resolvePresentationSlate answered, {slateBase, accessLevel, canEdit}, or null.
// It answers what the token service answers, the slate read's access included (P07's read needs
// it), for a slate whose drawing the conversation may change.
export function sessionAuthorization(opened, userId, write = false) {
  const slate = opened?.slateBase
  if (!slate) return { slate: null, authorized: false }
  const drawable = !slate.creative || slate.nativeCanvasDrawing || slate.creative.model?.kind === 'workshop'
  const access = {
    role: opened.accessLevel || null,
    canEdit: Boolean(opened.canEdit),
    isOwner: Boolean(userId) && slate.userId === userId,
    linkRole: null,
    grantKey: null,
  }
  return { slate, authorized: drawable && (write ? access.canEdit : Boolean(access.role)), access }
}

export class TurnRefused extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

const plainText = (text) => String(text ?? '').replace(/\s+/g, ' ').trim()

// What the person is shown before Keep, written by the server from what the writes did, never
// from the program's own words (a plan's message is the model's to write, and board text the
// model read may steer it): the notes added, the old and new text of every note it rewrites,
// the notes it removes, and how many other notes it moves or restyles.
export function describeWrites(board, writes) {
  const before = new Map((board?.nodes || []).map((node) => [node.options?.id, String(node.options?.text ?? '')]))
  const created = new Set()
  const labels = []
  const changes = new Map()
  const removed = new Map()
  const restyled = new Set()
  const linesChanged = new Set()
  let links = 0
  for (const { body } of writes) {
    const report = body?.report || {}
    for (const id of report.created || []) created.add(id)
    for (const op of body?.operations || []) {
      // the icon credit legend is a credit, not one of the drawing's notes: never listed or counted (legend.mjs)
      if (op?.kind === 'add_nodes' && (op.ids || []).some((id) => created.has(id) && !isCreditNote(id)) && op.text) labels.push(String(op.text))
      if (op?.kind === 'update_nodes' && op.changes?.text !== undefined)
        for (const id of op.target?.ids || [])
          if (before.has(id) && !created.has(id) && !isCreditNote(id)) {
            const after = String(op.changes.text)
            if (plainText(after) === plainText(before.get(id))) changes.delete(id)
            else changes.set(id, { id, before: before.get(id), after })
          }
    }
    for (const id of report.deleted || [])
      if (before.has(id) && !created.has(id)) removed.set(id, { id, text: before.get(id) })
    for (const id of report.updated || []) if (before.has(id) && !isCreditNote(id)) restyled.add(id)
    links += (report.connected || []).length
    for (const id of report.connectionsUpdated || []) linesChanged.add(id)
  }
  for (const id of [...changes.keys(), ...removed.keys()]) restyled.delete(id)
  if (restyled.size) labels.push(`Moves or restyles ${restyled.size} ${restyled.size === 1 ? 'note' : 'notes'}`)
  if (linesChanged.size) labels.push(`Changes ${linesChanged.size} ${linesChanged.size === 1 ? 'line' : 'lines'}`)
  return { labels, links, changes: [...changes.values()], removed: [...removed.values()] }
}

// What the canvas draws as the preview (previewArtwork): the notes the writes add, in the places
// Keep saves them, and the lines they draw from notes already on the board. Worked out by
// applying the previewed operations to a copy of the board, as the save will; null when the
// writes cannot be replayed here (the text summary is still shown).
const PREVIEWED = Object.freeze(['slates.applyOperations', 'infographics.create', 'infographics.update'])
// The writes that reach outside only to read (an infographic's public sources and pictures) and draw on this slate.
const DRAWS_FROM_OUTSIDE = new Set(['infographics.create', 'infographics.update', 'infographics.hero'])
/**
 * The warnings a preview shows above Keep for one write, from the reasons the gate would hold it for. An infographic
 * drawn on this slate reads public sources for its facts and pictures (openWorld) but shares nothing, so "This gives
 * more people access." would be wrong under it (PROD walk 2026-12-07, a private new slate): that one reason is not
 * said for it. Anything else that widens access still says so. → [{ rule, count? }]
 */
export function previewWarnings(write, reasons, shareId) {
  const out = []
  for (const reason of reasons || []) {
    if (reason.rule === 'widens_access' && DRAWS_FROM_OUTSIDE.has(write?.method) && shareId && write.input?.shareId === shareId) continue
    out.push({ rule: reason.rule, ...(reason.count && { count: reason.count }) })
  }
  return out
}

export function canvasOfWrites(board, writes, shareId) {
  try {
    const before = new Map((board?.nodes || []).map((node) => [node.options?.id, node]))
    let slate = structuredClone({ ...board, nodes: board?.nodes || [] })
    for (const { method, input, body } of writes) {
      // an infographic made or changed on this slate (infographics.create, update) previews its operations the same way
      if (!PREVIEWED.includes(method) || input?.shareId !== shareId || !Array.isArray(body?.operations)) return null
      slate = applyPlanToJSON(slate, { message: body.message || 'Preview', operations: body.operations }, { requireMatches: false }).slate
    }
    const nodes = slate.nodes.filter((node) => !before.has(node.options?.id))
    const links = []
    for (const node of slate.nodes) {
      const was = before.get(node.options?.id)
      if (!was) continue
      const had = new Set((was.relationships?.associations || []).map((a) => a.id ?? a.childId))
      for (const association of node.relationships?.associations || [])
        if (!had.has(association.id ?? association.childId)) links.push({ parentId: node.options.id, association })
    }
    return nodes.length || links.length ? { nodes, links } : null
  } catch {
    return null
  }
}

/**
 * A drawing's writes with every bracketed blank in its notes said in plain words (draft-placeholders.mjs unbracketText):
 * the plan Keep saves (input) and the operations the preview draws (body) alike. Writes to other slates or of other kinds
 * are left as they were.
 */
export const unbracketWrites = (writes, shareId, message = '') => sayWrites(writes, shareId, (text) => unbracketText(text, message))

/**
 * A drawing's writes as Slatebox says them, in the preview and in what Keep saves: US spelling ("help centre" → "help
 * center"). The words of the person, the talk so far and the slate's own notes (`given`) keep their spelling, wherever the
 * plan says them, so an edit that finds a note by its words still finds it.
 */
export function sayDrafted(writes, shareId, given = []) {
  const keep = given.join('\n')
  return sayWrites(writes, shareId, (text) => usSpelling(text, { keep }))
}

function sayWrites(writes, shareId, say) {
  return (writes || []).map((write) => {
    if (write?.method !== 'slates.applyOperations' || write.input?.shareId !== shareId) return write
    const input = write.input?.plan ? { ...write.input, plan: { ...write.input.plan, operations: sayOperations(write.input.plan.operations, say) } } : write.input
    const body = Array.isArray(write.body?.operations) ? { ...write.body, operations: sayOperations(write.body.operations, say) } : write.body
    return { ...write, input, body }
  })
}

/**
 * The picker an infographic made in the conversation offers (Compare looks): its plan, the content and the looks
 * infographics.create answered with, so the page draws each look and lands the one the person picks
 * (infographics.create with planId and variant, as a suggestion they keep or discard). null when no write made one.
 * → { planId, shareId, frame, content, looks, picked, leftOut? } | null
 */
export function infographicPicker(writes, shareId) {
  for (const { method, input, body } of writes || []) {
    if (method !== 'infographics.create' || input?.shareId !== shareId || !body?.planId || !Array.isArray(body.looks) || body.looks.length < 2) continue
    // the provenance the preview would store (v2: options.infographic.provenance; its content and look)
    const record = (body.operations || []).find((op) => op?.kind === 'update_slate' && (op.changes?.infographic?.provenance?.content || op.changes?.infographic?.content))?.changes.infographic
    if (!record) continue
    const content = record.provenance?.content || record.content
    // leftOut: what fitting the page into one plan left out, in plain words (the reply and the picker say it)
    return { planId: body.planId, shareId, frame: record.provenance?.look?.frame || record.frame?.preset || body.variant?.frame || null, content, looks: body.looks, picked: body.variant?.variantId || null,
      ...(typeof body.leftOut === 'string' && body.leftOut && { leftOut: body.leftOut.slice(0, 600) }) }
  }
  return null
}

// The words on the slate's notes, as they stand.
const noteTexts = (board) => (Array.isArray(board?.nodes) ? board.nodes : []).map((node) => String(node?.options?.text ?? ''))

export function createCanvasConversation({ registry, gate, service, manifest, tool, newExecId = defaultExecId, presence = null }) {
  // The reasons a script run would be held for, as warnings. The program's reads carry over:
  // what it read decides whether saving here puts content where more people can see it.
  async function warningsFor(principal, writes, readRank = null, shareId = null) {
    const ctx = gate.newContext({ execId: newExecId(), principal, surface: 'app', codeSha256: '', intent: '' })
    ctx.minReadRank = readRank
    const warnings = []
    for (const write of writes) {
      const { reasons, rewrites } = await gate.assess(ctx, registry.get(write.method), write.input)
      if (rewrites) ctx.counters.rewrittenText += rewrites
      warnings.push(...previewWarnings(write, reasons, shareId))
    }
    return warnings
  }

  async function preview({ principal, shareId, board, message, history = [], useAI, id, model, selection = null, view = null }) {
    let writes
    let execId
    let provider = 'direct'
    let calls
    let readRank = null
    let canvas = null
    if (useAI) {
      const outcome = await execChat({
        model,
        manifest,
        tool,
        shareId,
        board,
        message,
        history,
        selection,
        view,
        // a drawing whose notes are placeholders ("placeholder" five times, "Goal 1/2/3") or leave bracketed blanks
        // ("Owners: Product [Name]", "[Metric 1]") is drafted again, once
        judge: (drawn) => {
          const nodes = canvasOfWrites(board, drawn, shareId)?.nodes
          const verdict = placeholderDrawing(nodes, { message })
          if (verdict) {
            console.warn(`[canvasConversation] placeholder draft: ${verdict.junk} of ${verdict.notes} notes`) // eslint-disable-line no-console
            return placeholderWhy(verdict)
          }
          const blanks = bracketDrawing(nodes, { message })
          if (blanks) console.warn(`[canvasConversation] bracketed blanks: ${blanks.blanks} in ${blanks.notes} notes`) // eslint-disable-line no-console
          return blanks ? bracketWhy(blanks) : null
        },
        // the second draft still leaves bracketed blanks: they are said in plain words ("[Name]" → "Name to be decided")
        repair: (drawn) => unbracketWrites(drawn, shareId, message),
        // wallMs: the conversation's own infographics.create program only (exec-chat.mjs INFOGRAPHIC_WALL_MS)
        run: (intent, code, options) =>
          service.run({ principal, surface: 'app', intent, code, mode: 'preview', writableShareIds: [shareId], ...(options?.wallMs && { wallMs: options.wallMs }) }),
      })
      if (outcome.reply) return { id, mode: 'draw', format: 'drawing', provider: 'ai', reply: outcome.reply, labels: [], links: 0, changes: [], removed: [], warnings: [], calls: [], writes: [] }
      writes = sayDrafted(outcome.writes, shareId, [message, ...history.map((turn) => turn.message), ...noteTexts(board)])
      execId = outcome.result.execId
      readRank = outcome.result.context?.minReadRank ?? null
      calls = outcome.result.calls
      provider = 'ai'
      canvas = canvasOfWrites(board, writes, shareId)
    } else {
      // A plain request about lines is its own plan; anything else is drawn from the words.
      const lines = lineRequest(board, message, selection)
      if (lines?.problem) throw new TurnRefused('invalid-turn', lines.problem)
      let draft = null
      if (!lines) {
        try {
          draft = nativeCanvasDraft(board, message, id)
        } catch (error) {
          throw new TurnRefused('invalid-turn', error.message)
        }
        if (draft.mode !== 'draw') throw new TurnRefused('invalid-turn', 'Ask for a drawing change here.')
      }
      const { plan } = lines ?? draftToPlan(draft)
      // The edit names the revision the preview was made on, as every edit does.
      const input = { shareId, plan, userMessage: message, expectedRevision: board.revision ?? 0 }
      const result = await registry.run(principal, 'slates.applyOperations', { ...input, mode: 'preview' })
      writes = [{ n: 1, method: 'slates.applyOperations', input, body: result.body }]
      execId = newExecId()
      calls = [{ n: 1, method: 'slates.applyOperations', mode: 'preview', ok: true, status: result.status }]
      // Drawn from what the save will hold (an architecture's notes take their role shapes and icons
      // there: architecture-look.mjs), else from the draft.
      canvas = canvasOfWrites(board, writes, shareId) ?? (draft ? previewCanvasOf(draft) : null)
    }
    const { labels, links, changes, removed } = describeWrites(board, writes)
    // an infographic's other looks, for the page's picker (Compare looks): its content, never every look's operations
    const picker = infographicPicker(writes, shareId)
    return {
      id,
      mode: 'draw',
      format: 'drawing',
      provider,
      labels,
      links,
      changes,
      removed,
      canvas,
      warnings: await warningsFor(principal, writes, readRank, shareId),
      calls,
      writes: writes.map(({ body: _body, ...write }) => write),
      execId,
      ...(picker && { picker }),
    }
  }

  // Keep saves as the person's agent: everyone on the slate sees "{first name}'s agent" do it,
  // with the plan the preview's script set (presence.plan is one of the writes), and then end.
  async function keep({ principal, writes, execId }) {
    const subject = principal.tokenId || principal.userId
    const saved = []
    let outcome = 'stopped'
    try {
      for (const write of writes) {
        const result = await registry.run(
          { ...principal, runId: execId },
          write.method,
          { ...write.input, mode: 'save' },
          { idempotencyKey: deriveKey(subject, execId, write.n) }
        )
        saved.push({ n: write.n, method: write.method, status: result.status, replayed: Boolean(result.meta?.replayed), body: result.body })
      }
      outcome = 'done'
      return saved
    } finally {
      await presence?.end(execId, outcome).catch(() => {})
    }
  }

  return { preview, keep }
}
