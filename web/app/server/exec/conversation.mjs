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
import { plainRequest } from '../../imports/api/common/plain-requests.mjs'
import { besideExisting, previewCanvasOf } from '../../imports/api/common/conversation-preview.mjs'
import { applyNewPlan } from '../common/apply-plan.mjs'
import { stickyApply } from '../../imports/api/common/sticky-plan.mjs'
import { drawingPlan, redrawPlan } from 'slateboxjs/draw'
import { changedNotes, whatChanged } from '../../imports/api/common/what-changed.mjs'
import { placeArt } from '../../imports/api/common/design-art/plan.mjs'
import { wordsLost } from './words-lost.mjs'
import { deriveKey, newExecId as defaultExecId } from './keys.mjs'
import { execChat } from '../methods/ai/exec-chat.mjs'
import { bracketDrawing, bracketWhy, placeholderDrawing, placeholderWhy, unbracketOperations } from '../../imports/api/common/draft-placeholders.mjs'
import { readGiven } from './design-words.mjs'
import { designHere } from '../../imports/api/common/design/flag.mjs'
import { createDesigns, designFrame, designPages, designProblem, designWarning, fitDesignPlan } from './design-draft.mjs'
import { isCreditNote as isIconCredits } from '../../imports/api/common/vendor-icons/legend.mjs'
import { isPictureCredits } from '../../imports/api/common/picture-credit.mjs'

const isCreditNote = (id) => isIconCredits(id) || isPictureCredits(id)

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
// a request that reads as prose (typed steps and pasted arrows are drawn directly). page: a page of a design is in view, where
// a few letters are a change to it ("bolder", "thinner"), never a note of those words.
export const aiQualifies = ({ canGenerate, message, page = false }) =>
  Boolean(canGenerate) && typeof message === 'string' && message.trim().length >= (page ? 2 : 10) && !/[→]|->/.test(message)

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
      // the icons' and the pictures' credits are credits, not one of the drawing's notes: never listed or counted (legend.mjs)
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
      if (before.has(id) && !created.has(id) && !isPictureCredits(id)) removed.set(id, { id, text: before.get(id) })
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

// The slate as it is once the writes are kept, or null when they cannot be replayed here.
function slateAfter(board, writes, shareId) {
  try {
    let slate = structuredClone({ ...board, nodes: board?.nodes || [] })
    for (const { method, input, body } of writes) {
      // an infographic made or changed on this slate (infographics.create, update) previews its operations the same way
      if (!PREVIEWED.includes(method) || input?.shareId !== shareId || !Array.isArray(body?.operations)) return null
      slate = stickyApply(applyNewPlan)(slate, { message: body.message || 'Preview', operations: body.operations }, { requireMatches: false }).slate
    }
    return slate
  } catch {
    return null
  }
}

/** What the writes do to what is there, in one or two plain lines (what-changed.mjs); [] when they only add. */
export const whatOfWrites = (board, writes, shareId) => {
  const slate = slateAfter(board, writes, shareId)
  return slate ? whatChanged(board?.nodes, slate.nodes) : []
}

/** More changed notes than this are told, not drawn: the slate as a whole is another one. */
const CHANGED_MOST = 60

// changed: what is there and gets another look, each drawn over the note it changes, so the slate can be seen as it would be and
// as it is (BeforeAfter.jsx); gone: the notes it takes out. art: a drawing's own preview, which shows only that.
export function canvasOfWrites(board, writes, shareId, { art = false } = {}) {
  const slate = slateAfter(board, writes, shareId)
  if (!slate) return null
  const before = new Map((board?.nodes || []).map((node) => [node.options?.id, node]))
  const nodes = slate.nodes.filter((node) => !before.has(node.options?.id))
  const links = []
  // the notes a line starts or ends at: one of those that moves would leave its lines behind, so its move is told, not drawn
  const lined = new Set()
  for (const node of slate.nodes) {
    const all = node.relationships?.associations || []
    for (const association of all) { lined.add(node.options?.id); lined.add(association.childId) }
    const was = before.get(node.options?.id)
    if (!was) continue
    const had = new Set((was.relationships?.associations || []).map((a) => a.id ?? a.childId))
    for (const association of all) if (!had.has(association.id ?? association.childId)) links.push({ parentId: node.options.id, association })
  }
  // a picture is its drawing and the colors it is painted with
  const picture = (options) => JSON.stringify([options.svgContent, options.artwork?.tokens])
  const place = (o) => JSON.stringify([o.xPos, o.yPos, o.width, o.height, o.rotate?.rotationAngle ?? 0])
  const all = changedNotes(board?.nodes, slate.nodes)
  const changed = art ? all.filter(({ was, now }) => now?.svgContent && picture(now) !== picture(was)).map(({ now }) => ({ options: now }))
    : all.length > CHANGED_MOST ? [] : all.filter(({ was, now }) => now && !(lined.has(was.id) && place(was) !== place(now))).map(({ now }) => ({ options: now, asIs: true }))
  const gone = art || all.length > CHANGED_MOST ? [] : all.filter(({ now }) => !now).map(({ was }) => was.id)
  return nodes.length || links.length || changed.length || gone.length ? { nodes, links, ...(changed.length && { changed }), ...(gone.length && { gone }) } : null
}

/**
 * A drawing's writes with every bracketed blank in its notes said in plain words (draft-placeholders.mjs unbracketText):
 * the plan Keep saves (input) and the operations the preview draws (body) alike. Writes to other slates or of other kinds
 * are left as they were.
 */
export function unbracketWrites(writes, shareId, message = '') {
  return (writes || []).map((write) => {
    if (write?.method !== 'slates.applyOperations' || write.input?.shareId !== shareId) return write
    const input = write.input?.plan ? { ...write.input, plan: { ...write.input.plan, operations: unbracketOperations(write.input.plan.operations, message) } } : write.input
    const body = Array.isArray(write.body?.operations) ? { ...write.body, operations: unbracketOperations(write.body.operations, message) } : write.body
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

// A program never draws a picture: it would be paid for and shown to nobody. The call says only that a picture is wanted
// (exec-chat.mjs PICTURE_CHOICE), and the conversation draws the one.
const NOT_IN_A_PROGRAM = Object.freeze({ 'drawings.create': 'A picture cannot be made here. Make the change as notes with slates.applyOperations.' })

export function createCanvasConversation({ registry, gate, service, manifest, tool, newExecId = defaultExecId, presence = null }) {
  // The reasons a script run would be held for, as warnings. The program's reads carry over:
  // what it read decides whether saving here puts content where more people can see it.
  async function warningsFor(principal, writes, readRank = null, shareId = null, board = null) {
    const ctx = gate.newContext({ execId: newExecId(), principal, surface: 'app', codeSha256: '', intent: '' })
    ctx.minReadRank = readRank
    const warnings = []
    for (const write of writes) {
      const { reasons, rewrites } = await gate.assess(ctx, registry.get(write.method), write.input)
      if (rewrites) ctx.counters.rewrittenText += rewrites
      warnings.push(...previewWarnings(write, reasons, shareId))
    }
    const lost = board && wordsLost(board, writes, shareId)
    return lost ? [...warnings, lost] : warnings
  }

  /**
   * One drawn picture as this conversation's preview: the plan that puts it beside what the slate holds, or in place of
   * the drawing it changes, previewed through the registry like every other plan. Another candidate is previewed the
   * same way when the person picks it (a new execId: Keep's keys follow what is kept).
   *   drawn: { candidates, change: { noteId } | null }
   */
  async function previewDrawing({ principal, shareId, board, message, id, drawn, candidateId = drawn.candidates[0].candidateId }) {
    const picked = drawn.candidates.find((candidate) => candidate.candidateId === candidateId)
    if (!picked) throw new TurnRefused('invalid-turn', 'That drawing is no longer here. Ask for it again.')
    const taken = (board.nodes || []).filter((node) => node?.options).map(({ options: o }) => ({ x: o.xPos, y: o.yPos, width: o.width, height: o.height }))
    const answer = await previewPlan({ principal, shareId, board, message, id, labels: [picked.title], art: Boolean(drawn.design), plan: drawn.design ? placeArt(board.nodes, picked, drawn.design).plan : drawn.change ? redrawPlan(picked, drawn.change.noteId) : drawingPlan(picked, besideExisting(taken)) })
    return {
      ...answer, provider: 'ai',
      drawing: { change: Boolean(drawn.change), ...(drawn.own && { own: true }), picked: picked.candidateId, candidates: drawn.candidates.map(({ candidateId: key, title, svg, width, height }) => ({ candidateId: key, title, svg, width, height })),
        // for a page of a design: where each of them goes on it, so the page is shown with it (design/talk.mjs)
        ...(drawn.design?.pageId && { on: { pageId: drawn.design.pageId, placed: drawn.candidates.map((candidate) => ({ candidateId: candidate.candidateId, operations: placeArt(board.nodes, candidate, drawn.design).plan.operations })) } }) },
    }
  }

  /** A plan Slatebox made itself, with no agent asked, previewed through the registry like every other plan. */
  async function previewPlan({ principal, shareId, board, message, id, plan, labels, art = false }) {
    const input = { shareId, plan, userMessage: message, expectedRevision: board.revision ?? 0 }
    const result = await registry.run(principal, 'slates.applyOperations', { ...input, mode: 'preview' })
    const writes = [{ n: 1, method: 'slates.applyOperations', input, body: result.body }]
    return {
      id, mode: 'draw', format: 'drawing', provider: 'direct', labels, links: 0, changes: [], removed: [], what: whatOfWrites(board, writes, shareId),
      canvas: canvasOfWrites(board, writes, shareId, { art }),
      warnings: await warningsFor(principal, writes, null, shareId, board),
      calls: [{ n: 1, method: 'slates.applyOperations', mode: 'preview', ok: true, status: result.status }],
      writes: writes.map(({ body: _body, ...write }) => write),
      execId: newExecId(),
    }
  }

  // A design's writes with its page put right (design-draft.mjs fitDesignPlan), previewed again as they will be
  // saved; as the model drew them when it made no design, when nothing needs doing, or when the plan put right is refused.
  async function designed({ principal, board, design, writes }) {
    const at = writes.findIndex((write) => write.method === 'slates.applyOperations' && Array.isArray(write.body?.operations))
    if (!design || at < 0 || writes.filter((write) => write.method === 'slates.applyOperations').length > 1) return writes
    const { input, body } = writes[at]
    try {
      const before = new Set((board?.nodes || []).map((node) => node.options?.id))
      const { slate, report } = applyNewPlan(structuredClone({ ...board, nodes: board?.nodes || [] }), { message: body.message || 'Preview', operations: body.operations }, { requireMatches: false })
      const fitted = fitDesignPlan(body.operations, (report?.operations || []).map((op) => op?.changed ?? []), slate.nodes.filter((node) => !before.has(node.options?.id)), design)
      // as a page of a design, else as put right alone
      const plans = [designPages(fitted ?? body.operations, board, design), fitted].filter(Boolean)
      for (const [i, operations] of plans.entries()) {
        const right = { ...input, plan: { ...input.plan, operations } }
        const result = await registry.run(principal, 'slates.applyOperations', { ...right, mode: 'preview' }).catch((error) => { if (i === plans.length - 1) throw error; return null })
        if (result) return writes.map((write, index) => (index === at ? { ...write, input: right, body: result.body } : write))
      }
      return writes
    } catch (error) {
      console.warn('[canvasConversation] design left as drawn:', error?.code || error?.message) // eslint-disable-line no-console
      return writes
    }
  }

  // picture: the agent may choose a picture instead of notes; then the answer is { picture: true }, for the caller to draw.
  // typed: what the person wrote themselves, for the searches that go by it (classroom/outside-search.mjs askedForIcon).
  async function preview({ principal, shareId, board, message, typed = null, history = [], useAI, id, model, selection = null, view = null, picture = false, design: settled = null, actions = null }) {
    let writes
    let execId
    let provider = 'direct'
    let calls
    let readRank = null
    let canvas = null
    // a contact or a price on a design that differs from theirs, or a price worked out, said above Keep (design-draft.mjs designWarning)
    let check = null
    if (useAI) {
      // a flyer, a menu, a card: drawn on its own page with their words (design-draft.mjs), when the agent says that is what
      // it makes. Never where a smart component is built (there a description is the board), nor while designs are off.
      const designs = board.library?.mode === 'build' || !designHere() ? null : createDesigns({ message, board, history, settled })
      let last = false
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
        picture,
        actions,
        // a drawing whose notes are placeholders ("placeholder" five times, "Goal 1/2/3") or leave bracketed blanks
        // ("Owners: Product [Name]", "[Metric 1]") is drafted again, once
        judge: async (drawn, design) => {
          const nodes = canvasOfWrites(board, drawn, shareId)?.nodes
          // a design that leaves out a contact or a price of their last message is drawn again, once; its words are the
          // agent's, a blank it marks included ("[phone number]"), and are never changed here
          if (design) {
            await readGiven(design)
            const why = last ? null : designProblem(nodes, design)
            if (why) console.warn(`[canvasConversation] design draft: ${why.slice(0, 300)}`) // eslint-disable-line no-console
            return why && { why, check: 'designDraft', stands: true }
          }
          const verdict = placeholderDrawing(nodes, { message })
          if (verdict) {
            console.warn(`[canvasConversation] placeholder draft: ${verdict.junk} of ${verdict.notes} notes`) // eslint-disable-line no-console
            return placeholderWhy(verdict)
          }
          const blanks = bracketDrawing(nodes, { message })
          if (blanks) console.warn(`[canvasConversation] bracketed blanks: ${blanks.blanks} in ${blanks.notes} notes`) // eslint-disable-line no-console
          return blanks ? bracketWhy(blanks) : null
        },
        designs,
        // the second draft still leaves bracketed blanks: they are said in plain words ("[Name]" → "Name to be decided")
        repair: (drawn, design) => { last = true; return design ? drawn : unbracketWrites(drawn, shareId, message) },
        // wallMs: the conversation's own infographics.create program only (exec-chat.mjs INFOGRAPHIC_WALL_MS)
        run: (intent, code, options) =>
          service.run({ principal: { ...principal, asked: { shareId, words: typed } }, surface: 'app', intent, code, mode: 'preview', writableShareIds: [shareId], refuses: NOT_IN_A_PROGRAM, ...(options?.wallMs && { wallMs: options.wallMs }) }),
      })
      if (outcome.picture) return { picture: true }
      if (outcome.action) return { action: outcome.action }
      if (outcome.reply) return { id, mode: 'draw', format: 'drawing', provider: 'ai', reply: outcome.reply, labels: [], links: 0, changes: [], removed: [], warnings: [], calls: [], writes: [] }
      const { design } = outcome
      writes = await designed({ principal, board, design, writes: outcome.writes })
      check = design ? designWarning(canvasOfWrites(board, writes, shareId)?.nodes ?? [], design) : null
      execId = outcome.result.execId
      readRank = outcome.result.context?.minReadRank ?? null
      calls = outcome.result.calls
      provider = 'ai'
      canvas = canvasOfWrites(board, writes, shareId)
      // a design is shown as it will be, one line round its page
      const frame = design && designFrame(canvas?.nodes)
      if (frame) canvas = { ...canvas, design: frame }
    } else {
      // A plain request about lines is its own plan; anything else is drawn from the words.
      const lines = plainRequest(board, message, selection)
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
      what: whatOfWrites(board, writes, shareId),
      canvas,
      warnings: [...await warningsFor(principal, writes, readRank, shareId, board), ...(check ? [{ rule: 'design_check', words: check }] : [])],
      calls,
      writes: writes.map(({ body: _body, ...write }) => write),
      execId,
      ...(picker && { picker }),
    }
  }

  // Keep saves as the person's agent: everyone on the slate sees "{first name}'s agent" do it,
  // with the plan the preview's script set (presence.plan is one of the writes), and then end.
  // ownPage: the writes are a design's page this server laid out and showed: saved as it was shown.
  async function keep({ principal, writes, execId, ownPage = false }) {
    const subject = principal.tokenId || principal.userId
    const saved = []
    let outcome = 'stopped'
    try {
      for (const write of writes) {
        const result = await registry.run(
          { ...principal, runId: execId },
          write.method,
          { ...write.input, mode: 'save' },
          { idempotencyKey: deriveKey(subject, execId, write.n), ownPage }
        )
        saved.push({ n: write.n, method: write.method, status: result.status, replayed: Boolean(result.meta?.replayed), body: result.body })
      }
      outcome = 'done'
      return saved
    } finally {
      await presence?.end(execId, outcome).catch(() => {})
    }
  }

  return { preview, previewDrawing, previewPlan, keep }
}
