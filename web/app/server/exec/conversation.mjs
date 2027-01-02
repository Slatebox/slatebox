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
import { noSourceSaid, unsourcedShown } from '../infographics/no-source.mjs'
import { createHash } from 'node:crypto'
import { nativeCanvasDraft } from '../../imports/api/common/native-canvas-conversation.mjs'
import { draftToPlan } from '../../imports/api/common/canvas-draft-plan.mjs'
import { plainRequest } from '../../imports/api/common/plain-requests.mjs'
import { besideExisting, previewCanvasOf } from '../../imports/api/common/conversation-preview.mjs'
import { applyNewPlan } from '../common/apply-plan.mjs'
import { stickyApply } from '../../imports/api/common/sticky-plan.mjs'
import { drawingPlan, redrawPlan } from 'slateboxjs/draw'
import { allChanged, changedNotes, groundChanged, lineWords, sameLine } from '../../imports/api/common/what-changed.mjs'
import { partNames } from '../../imports/api/common/part-names.mjs'
import { namedParts } from '../../imports/api/common/native-graph-draft.mjs'
import { placeArt } from '../../imports/api/common/design-art/plan.mjs'
import { wordsLost } from './words-lost.mjs'
import { deriveKey, newExecId as defaultExecId } from './keys.mjs'
import { ChatUnavailable, execChat } from '../methods/ai/exec-chat.mjs'
import { roomsHere } from '../../imports/api/common/rooms/flag.mjs'
import { pollAsked, withDrawnPoll } from '../../imports/api/common/drawn-poll.mjs'
import { bracketDrawing, bracketWhy, placeholderDrawing, placeholderWhy, unbracketOperations } from '../../imports/api/common/draft-placeholders.mjs'
import { heldBack, ownFactsOn, unmarked, wayTo, wronglyMarked } from '../own-facts.mjs'
import { listOperations, listedIn } from './named-list.mjs'
import { readyAsk } from '../design/ready/kinds.mjs'
import { askedNow } from '../../imports/api/common/make/pair.mjs'
import { readGiven } from './design-words.mjs'
import { withinAddresses } from '../common/only-addresses.mjs'
import { addressesTheyGave } from './addresses.mjs'
import { answeredNow, heldFor, heldSaid, mayStand, offWrites, offerSaid, toldIn, tookSaid, unheldIn, unsureSaid } from '../design/held.mjs'
import { marksSaid } from '../design/ready/another.mjs'
import { askMay, readMay } from '../design/ready/ask.mjs'
import { heldIn, offPage, sortOf, standsIn } from '../../imports/api/common/design/held-back.mjs'
import { answersIn } from '../../imports/api/common/design/held-asked.mjs'
import { onePlan } from './waiting.mjs'
import { spokenTo } from '../../imports/api/common/design/lang.mjs'
import { designHere } from '../../imports/api/common/design/flag.mjs'
import { airOperations, lookOperations, withLook } from './drawing-air.mjs'
import { clearLines } from './drawing-lines.mjs'
import { formedIn, isMindMap, linesAsked, listSides, nearBy, partOf, withBranches, withPlaces } from './drawing-plan.mjs'
import { sizeMeant } from '../../imports/api/common/solids/note-options.mjs'
import { PLAN_OPERATIONS } from '../infographics/land.mjs'
import { createDesigns, designFrame, designPages, designProblem, designSafety, designSheets, designWarning, fitDesignPlan, withoutSheets } from './design-draft.mjs'
import { extraSheets, missingPages, pagesOn, sheetsProblem, sheetsTold, unusable } from './design-sheets.mjs'
import { maybeMoreSaid, pageAdded, uncountedSaid } from './page-talk.mjs'
import { opensSlides } from '../../imports/api/common/design/pages-asked.mjs'
import { isCreditNote as isIconCredits } from '../../imports/api/common/vendor-icons/legend.mjs'
import { isPictureCredits } from '../../imports/api/common/picture-credit.mjs'
import { drawingLanguage } from '../../imports/api/common/plan-language.mjs'
import { INFOGRAPHIC_PREFIX } from '../../imports/api/common/infographics/prefix.mjs'
import { pastedDiagram } from '../../imports/api/common/pasted-diagram.mjs'

const isCreditNote = (id) => isIconCredits(id) || isPictureCredits(id)

// teamId: the team the page shows, when it said (undefined otherwise). What acts on the person's team, such as sharing a
// drawing with it, goes by that (teams/named-team.mjs).
export const sessionPrincipal = (userId, connectionId, teamId) => ({
  kind: 'agent',
  userId,
  tokenId: 'session:' + connectionId,
  ...(teamId !== undefined && { teamId }),
  tokenName: 'Slatebox conversation',
  scopes: ['slates:read', 'slates:write'],
  // Its canvas plans are written by a model: slates.applyOperations repairs the slips that have one
  // meaning only (normalizePlan) before checking them, and refuses anything else as written.
  modelPlans: true,
})

// The AI gate, unchanged: a model drafts only for an account that may generate, and only for
// a request that reads as prose (typed steps and pasted arrows are drawn directly). page: a page of a design is in view, where
// a few letters are a change to it ("bolder", "thinner"), never a note of those words. Diagram text that got here is what its importer could not read.
export const aiQualifies = ({ canGenerate, message, page = false, board = null }) =>
  Boolean(canGenerate) && typeof message === 'string' && message.trim().length >= (page ? 2 : 10) && (plannedBrief(board, message) || !/[→]|->/.test(message) || Boolean(pastedDiagram(message)))
/** Whether this is the drawing the start talk's plan asked for, in the agent's words: "basket → payment" in it is prose, no typed steps. */
export const plannedBrief = (board, message) => Boolean(message.trim()) && board?.options?.startTalk?.drawBrief === message.trim()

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

const planIdsOf = (writes) => [...new Set((writes || []).map(({ body }) => body?.planId).filter((planId) => typeof planId === 'string' && planId))]
/** What the note ids of a new infographic start with in its preview: Keep makes it under the same ones, so the page finds its preview. */
const pageShown = ({ method, body }) => (method === 'infographics.create'
  ? INFOGRAPHIC_PREFIX.exec((body?.operations || []).find((op) => op?.kind === 'add_nodes')?.ids?.[0] ?? '')?.[0] ?? null : null)

export class TurnRefused extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

const plainText = (text) => String(text ?? '').replace(/\s+/g, ' ').trim()

/** The numbers with no source an infographic's program said yes to, as they are written on the page. */
function unsourcedYes(input, body) {
  const facts = (body?.operations || []).find((op) => op?.kind === 'update_slate' && op.changes?.infographic)?.changes.infographic.provenance?.content?.facts
  return (facts || []).filter((fact) => fact.status === 'unsourced' && fact.approved && input?.approve?.includes(fact.id)).map((fact) => plainText(fact.display || fact.text))
}

/**
 * What a page laid out again does to the notes on the slate: its operations take its notes off and put them back, most
 * with the ids they had. → { again: put back, deleted: gone, created: new }, naming only notes with words; {} for other operations
 */
function relaidReport(before, operations) {
  const off = (operations || []).flatMap((op) => (op?.kind === 'delete_nodes' ? op.target?.ids || [] : []))
  if (!off.length) return {}
  const on = operations.filter((op) => op?.kind === 'add_nodes').flatMap((op) => (op.ids || []).map((id) => [id, op.text]))
  const back = new Set(on.map(([id]) => id))
  return {
    again: on.filter(([id]) => before.has(id) && !isCreditNote(id)).map(([id]) => id),
    deleted: off.filter((id) => !back.has(id) && !isCreditNote(id) && plainText(before.get(id))),
    created: on.filter(([id, text]) => !before.has(id) && plainText(text)).map(([id]) => id),
  }
}

// What the person is shown before Keep, written by the server from what the writes did, never
// from the program's own words (a plan's message is the model's to write, and board text the
// model read may steer it): the notes added, the old and new text of every note it rewrites,
// the notes it removes, and how many other notes it moves or restyles.
export function describeWrites(board, writes) {
  const before = new Map((board?.nodes || []).map((node) => [node.options?.id, String(node.options?.text ?? '')]))
  const created = new Set()
  // the new notes by what they say, once the plan is through: one it words anew or takes out again is named as it ends
  const made = []
  const without = (id) => { for (const one of made) one.ids.delete(id) }
  // what is said of a whole infographic, before its notes
  const pages = []
  const changes = new Map()
  const removed = new Map()
  const restyled = new Set()
  const linesChanged = new Set()
  const rewrites = (id, text) => {
    const after = String(text ?? '')
    if (plainText(after) === plainText(before.get(id))) changes.delete(id)
    else changes.set(id, { id, before: before.get(id), after })
  }
  const drawn = new Set()
  let links = 0
  for (const { method, input, body } of writes) {
    // a slate may hold several infographics: which page this lays out again, by its title
    const title = method === 'infographics.update' && body?.title
    if (title) pages.push(`Lays out "${title}" again`)
    const approved = String(method).startsWith('infographics.') ? unsourcedYes(input, body) : []
    if (approved.length) pages.push(`Uses ${approved.length === 1 ? 'a number' : `${approved.length} numbers`} with no source: ${approved.join(', ')}`)
    for (const { numbers, name, url } of (/^infographics\.(?:update|create)$/.test(method) && input?.sources) || []) pages.push(`Gives ${numbers ? (numbers.length === 1 ? 'a number' : `${numbers.length} numbers`) : 'its numbers'} the source you named: ${plainText(name || url)}`)
    const report = body?.report || relaidReport(before, body?.operations)
    for (const id of report.created || []) created.add(id)
    for (const op of body?.operations || []) {
      // the icons' and the pictures' credits are credits, not one of the drawing's notes: never listed or counted (legend.mjs)
      if (op?.kind === 'add_nodes' && (op.ids || []).some((id) => created.has(id) && !isCreditNote(id)) && op.text) made.push({ ids: new Set(op.ids), text: String(op.text) })
      if (op?.kind === 'duplicate_nodes') for (const id of op.ids || []) if (created.has(id)) made.push({ ids: new Set([id]), text: '' })
      if (op?.kind === 'update_nodes' && op.changes?.text !== undefined)
        for (const id of op.target?.ids || []) {
          const at = made.findIndex(({ ids }) => ids.has(id))
          if (at >= 0) { without(id); made.splice(at + 1, 0, { ids: new Set([id]), text: String(op.changes.text) }) }
          if (before.has(id) && !created.has(id) && !isCreditNote(id)) rewrites(id, op.changes.text)
        }
      if (op?.kind === 'add_nodes') for (const id of report.again || []) if (op.ids?.includes(id)) rewrites(id, op.text)
      if (op?.kind === 'delete_nodes') for (const id of op.target?.ids || []) without(id)
    }
    for (const id of report.deleted || [])
      if (before.has(id) && !created.has(id) && !isPictureCredits(id)) removed.set(id, { id, text: before.get(id) })
    for (const id of report.updated || []) if (before.has(id) && !isCreditNote(id)) restyled.add(id)
    links += (report.connected || []).length
    // a line drawn here and given its sides in the same go is one of the new ones, not a change to theirs
    for (const id of report.connected || []) drawn.add(id)
    for (const id of report.connectionsUpdated || []) if (!drawn.has(id)) linesChanged.add(id)
  }
  for (const id of [...changes.keys(), ...removed.keys()]) restyled.delete(id)
  const labels = [...pages, ...made.filter(({ ids, text }) => ids.size && text).map(({ text }) => text)]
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
 * said for it. Anything else that widens access still says so. → [{ rule, count?, say? }]
 */
export function previewWarnings(write, reasons, shareId) {
  const out = []
  for (const reason of reasons || []) {
    if (reason.rule === 'widens_access' && DRAWS_FROM_OUTSIDE.has(write?.method) && shareId && write.input?.shareId === shareId) continue
    out.push({ rule: reason.rule, ...(reason.count && { count: reason.count }), ...(reason.say && { say: reason.say }) })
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
      // (what the person said goes with it, as with the save: a background is only taken from somebody who asked for one)
      slate = stickyApply(applyNewPlan)(slate, { message: body.message || 'Preview', operations: body.operations }, { requireMatches: false, userMessage: input.userMessage || '' }).slate
    }
    return slate
  } catch {
    return null
  }
}

/** What the writes do to what is there, in one or two plain lines (what-changed.mjs); [] when they only add. */
export const whatOfWrites = (board, writes, shareId) => {
  const slate = slateAfter(board, writes, shareId)
  return slate ? allChanged({ options: board?.options, nodes: board?.nodes ?? [] }, slate) : []
}

/** The words the writes change on lines that are there (what-changed.mjs lineWords), for the card's list. */
export const lineWordsOf = (board, writes, shareId) => lineWords(board?.nodes, slateAfter(board, writes, shareId)?.nodes ?? board?.nodes)

/** Whether the writes leave the slate as it is (a row put in the row it is in): nothing to look at, and nothing to keep. */
function changesNothing(board, writes, shareId) {
  const slate = slateAfter(board, writes, shareId), said = (nodes) => JSON.stringify((nodes ?? []).map(({ options, relationships }) => [options, (relationships?.associations ?? []).map((line) => ({ ...line, label: line.label || undefined }))]))
  return Boolean(slate) && said(slate.nodes) === said(board?.nodes) && JSON.stringify(slate.options ?? {}) === JSON.stringify(board?.options ?? {})
}

// A preview's write as it is remembered for Keep: without the save's long answer, but with the operations the save read in the plan
// (a model's slips put right), which is what was drawn: a change to that preview is compared with it.
const remembered = ({ body, ...write }) => (Array.isArray(body?.operations) ? { ...write, drawn: { message: body.message, operations: body.operations } } : write)
const replayed = (writes) => (writes ?? []).map((write) => (write.body ? write : { ...write, body: write.drawn ?? write.input?.plan }))
/**
 * What the newest words changed of a preview that waits: the slate with the one before against the slate with this one, so that
 * “the border is gold now” is said of a page that is not on the slate yet too. A preview drawn anew under other ids is compared
 * with the slate, as a first one is.
 */
export function whatSince(board, was, writes, shareId) {
  const before = slateAfter(board, replayed(was), shareId), after = slateAfter(board, writes, shareId)
  if (!before || !after) return whatOfWrites(board, writes, shareId)
  const old = new Set((board?.nodes ?? []).map((node) => node.options?.id)), ids = new Set(after.nodes.map((node) => node.options?.id))
  const made = before.nodes.filter((node) => !old.has(node.options?.id)), stay = made.filter((node) => ids.has(node.options?.id))
  return made.length && stay.length < made.length / 2 ? whatOfWrites(board, writes, shareId) : allChanged(before, after)
}

const ASKS_CHANGE = /\b(?:make|change|turn|set|give|colou?r|paint|put|move|use|recolou?r|bring|get)\b/i
const LEAVES = /\b(?:leave|keep|don['’]?t|do not|without|except|but not|instead of)\b[^.,;!?]{0,40}\b(?:border|title|heading|background)\b/i
/**
 * “Make the border gold” with a border there that was left as it is (another one was drawn round the page, 2026-12-27): in words
 * for its one redraft, or null. Only for a part there is one of, asked for by its own name. before, after: the notes.
 */
export function partMissed(before, after, message) {
  const said = String(message ?? '')
  if (!ASKS_CHANGE.test(said) || LEAVES.test(said)) return null
  if (!before || !after) return null
  const names = partNames(before.map((node) => node.options)), touched = new Set(changedNotes(before, after).map(({ was }) => was.id))
  for (const [name, word] of [['border', /\b(?:the|its|this|that|my|our) (?:\w+ )?border\b/i], ['title', /\b(?:the|its|this|that|my|our) (?:\w+ )?(?:title|headline|heading)\b/i]]) {
    const ids = [...names].filter(([, one]) => one === name).map(([id]) => id)
    if (ids.length === 1 && word.test(said) && !touched.has(ids[0])) return `they asked for a change to the ${name}, and the ${name} they see is the note with the id ${JSON.stringify(ids[0])}, which you left as it is. Change that note itself, and add nothing in its place`
  }
  return null
}

/** More changed notes than this are told, not drawn (`unseen`: how many), and the card says so (previewShownLine). */
const CHANGED_MOST = 400

// changed: what is there and gets another look, each drawn over the note it changes, so the slate can be seen as it would be and
// as it is (BeforeAfter.jsx); gone: the notes it takes out; lines: the lines that were there and will not be as they are, because an
// end of theirs moves or goes or they look different, each as it will be (association) or null. art: a drawing's own preview, which
// shows only that.
export function canvasOfWrites(board, writes, shareId, { art = false } = {}) {
  const slate = slateAfter(board, writes, shareId)
  if (!slate) return null
  const before = new Map((board?.nodes || []).map((node) => [node.options?.id, node]))
  const nodes = slate.nodes.filter((node) => !before.has(node.options?.id))
  const links = []
  const lineOf = (association) => association.id ?? association.childId
  for (const node of slate.nodes) {
    const was = before.get(node.options?.id)
    if (!was) continue
    const had = new Set((was.relationships?.associations || []).map(lineOf))
    for (const association of node.relationships?.associations || []) if (!had.has(lineOf(association))) links.push({ parentId: node.options.id, association })
  }
  // a picture is its drawing and the colors it is painted with
  const picture = (options) => JSON.stringify([options.svgContent, options.artwork?.tokens])
  const all = changedNotes(board?.nodes, slate.nodes), many = !art && all.length > CHANGED_MOST
  const changed = art ? all.filter(({ was, now }) => now?.svgContent && picture(now) !== picture(was)).map(({ now }) => ({ options: now }))
    : many ? [] : all.filter(({ now }) => now).map(({ now }) => ({ options: now, asIs: true }))
  const gone = art || many ? [] : all.filter(({ now }) => !now).map(({ was }) => was.id)
  const lines = art || many ? [] : linesThatChange(board, slate, all)
  // the slate's own background, as it will be
  const ground = !art && groundChanged(board, slate) && slate.options?.containerStyle
  const drawn = { nodes, links, ...(changed.length && { changed }), ...(gone.length && { gone }), ...(lines.length && { lines }), ...(many && { unseen: all.length }), ...(ground && { background: slate.options.containerStyle }) }
  return nodes.length || links.length || changed.length || gone.length || lines.length || many || ground ? drawn : null
}

// all: changedNotes. A line leaves from the edge of its notes, so it is another line once either of them stands elsewhere.
function linesThatChange(board, slate, all) {
  const place = (o) => JSON.stringify([o.xPos, o.yPos, o.width, o.height, o.rotate?.rotationAngle ?? 0])
  const moves = new Set(all.filter(({ was, now }) => !now || place(was) !== place(now)).map(({ was }) => was.id))
  const after = new Map(slate.nodes.map((node) => [node.options?.id, node]))
  return (board?.nodes || []).flatMap((node) => {
    const parentId = node.options?.id, next = after.get(parentId)?.relationships?.associations || []
    return (node.relationships?.associations || []).flatMap((was) => {
      const now = next.find((one) => (was.id == null ? one.childId === was.childId : one.id === was.id)) ?? null
      if (now && !moves.has(parentId) && !moves.has(was.childId) && sameLine(now, was)) return []
      return [{ parentId, id: was.id ?? null, childId: was.childId, association: now && after.has(now.childId) ? now : null }]
    })
  })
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

const wordsOf = (options) => String(options?.text ?? '')
/** The words a drawing writes: those of its new notes, and of the notes on the slate it words anew. */
function wordsWritten(board, writes, shareId) {
  const slate = slateAfter(board, writes, shareId)
  if (!slate) return []
  const before = new Set((board?.nodes || []).map((node) => node.options?.id))
  return [...slate.nodes.filter((node) => !before.has(node.options?.id)).map((node) => wordsOf(node.options)),
    ...changedNotes(board?.nodes, slate.nodes).filter(({ was, now }) => now && wordsOf(now) !== wordsOf(was)).map(({ now }) => wordsOf(now))]
}
/** The writes to this slate with the first note of these words worded otherwise, in the plan Keep saves and the operations the preview draws. */
function reworded(writes, shareId, change) {
  const said = (operations) => {
    let done = false
    const walk = (value, key) => {
      if (key === 'text' && !done && value === change.from) { done = true; return change.to }
      if (Array.isArray(value)) return value.map((item) => walk(item, null))
      return value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([name, item]) => [name, walk(item, name)])) : value
    }
    return operations.map((op) => walk(op, null))
  }
  return writes.map((write) => (write?.method !== 'slates.applyOperations' || write.input?.shareId !== shareId ? write : {
    ...write,
    ...(Array.isArray(write.input?.plan?.operations) && { input: { ...write.input, plan: { ...write.input.plan, operations: said(write.input.plan.operations) } } }),
    ...(Array.isArray(write.body?.operations) && { body: { ...write.body, operations: said(write.body.operations) } }),
  }))
}
// A program never draws a picture: it would be paid for and shown to nobody. The call says only that a picture is wanted
// (exec-chat.mjs PICTURE_CHOICE), and the conversation draws the one.
const NOT_IN_A_PROGRAM = Object.freeze({ 'drawings.create': 'A picture cannot be made here. Make the change as notes with slates.applyOperations.' })

/** The person's connected tools (own-facts.mjs). Not being able to look them up never costs them their drawing. */
async function toolNames(at) {
  try {
    const tools = await at.tools?.()
    return Array.isArray(tools) ? tools : []
  } catch (error) {
    console.warn('[canvasConversation] connected tools:', error?.message) // eslint-disable-line no-console
    return []
  }
}

// giveBack(userId, planIds): those infographics will not be kept, so what they hold goes back (metering/when-made.mjs)
// secondTry(): → whether a design may be drawn once more, which the person does not pay for (metering/context.mjs); false: the first one stands
export function createCanvasConversation({ registry, gate, service, manifest, tool, newExecId = defaultExecId, presence = null, storedHere, toolsOf = null, giveBack = async () => {}, secondTry = () => {} }) {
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

  /** A plan Slatebox made itself, with no agent asked, previewed through the registry like every other plan. labels: what is said of it, or it is read from the plan. */
  async function previewPlan({ principal, shareId, board, message, id, plan, labels = null, art = false }) {
    const input = { shareId, plan, userMessage: message, expectedRevision: board.revision ?? 0 }
    const result = await registry.run(principal, 'slates.applyOperations', { ...input, mode: 'preview' })
    const writes = [{ n: 1, method: 'slates.applyOperations', input, body: result.body }]
    return {
      id, mode: 'draw', format: 'drawing', provider: 'direct', ...(labels ? { labels, links: 0, changes: [], removed: [] } : describeWrites(board, writes)), what: whatOfWrites(board, writes, shareId), lineWords: lineWordsOf(board, writes, shareId),
      canvas: canvasOfWrites(board, writes, shareId, { art }),
      warnings: await warningsFor(principal, writes, null, shareId, board),
      calls: [{ n: 1, method: 'slates.applyOperations', mode: 'preview', ok: true, status: result.status }],
      writes: writes.map(remembered),
      execId: newExecId(),
    }
  }

  /** One call of an infographic's action that the server makes itself, with no agent asked, previewed as a program's is (no-source-turn.mjs). */
  async function previewCall({ principal, shareId, board, id, method, input, tell = '', planIds = [] }) {
    const { body, status } = await registry.run(principal, method, { ...input, mode: 'preview' })
    const writes = [{ n: 1, method, input, body }], picker = infographicPicker(writes, shareId), relaid = method === 'infographics.update' && body?.title
    return {
      id, mode: 'draw', format: 'drawing', provider: 'direct', ...describeWrites(board, writes), what: relaid ? [] : whatOfWrites(board, writes, shareId), lineWords: lineWordsOf(board, writes, shareId),
      canvas: relaid ? null : canvasOfWrites(board, writes, shareId), ...(tell && { tell }),
      warnings: await warningsFor(principal, writes, null, shareId, board),
      calls: [{ n: 1, method, mode: 'preview', ok: true, status }],
      writes: writes.map((write) => { const page = pageShown(write); return { ...remembered(write), ...(page && { page }) } }),
      execId: newExecId(), ...(picker && { picker }), ...(relaid && { relaid }), ...(planIds.length && { planIds }),
    }
  }

  // The writes with the person's own list whole (named-list.mjs), previewed again as they will be saved; as the agent drew them when
  // nothing needs doing, or when the plan put right is refused.
  async function listed({ principal, board, message, shareId, writes }) {
    const at = writes.findIndex((write) => write.method === 'slates.applyOperations' && write.input?.shareId === shareId && Array.isArray(write.body?.operations))
    if (at < 0 || writes.length > 1 || !ownFactsOn() || board.library?.mode === 'build') return writes
    try {
      const more = listOperations(message, { before: board?.nodes ?? [], nodes: slateAfter(board, writes, shareId)?.nodes ?? [] })
      if (!more.length) return writes
      const { input, body } = writes[at], right = { ...input, plan: { ...input.plan, operations: [...body.operations, ...more] } }
      const result = await registry.run(principal, 'slates.applyOperations', { ...right, mode: 'preview' })
      console.warn('[canvasConversation] their list put right:', more.length) // eslint-disable-line no-console
      return writes.map((write, index) => (index === at ? { ...write, input: right, body: result.body } : write))
    } catch (error) {
      console.warn('[canvasConversation] list left as drawn:', error?.code || error?.message) // eslint-disable-line no-console
      return writes
    }
  }

  /** A design's one plan put right (design-draft.mjs fitDesignPlan), or null when it is as it should be. */
  function fittedPlan(board, design, { operations, message }) {
    const before = new Set((board?.nodes || []).map((node) => node.options?.id))
    const { slate, report } = applyNewPlan(structuredClone({ ...board, nodes: board?.nodes || [] }), { message: message || 'Preview', operations }, { requireMatches: false })
    return fitDesignPlan(operations, (report?.operations || []).map((op) => op?.changed ?? []), slate.nodes.filter((node) => !before.has(node.options?.id)), design)
  }
  // (the most operations one plan holds, slates.applyOperations)
  const PLAN_ROOM = 50
  const isPlan = (write) => write.method === 'slates.applyOperations' && Array.isArray(write.body?.operations)
  const planAt = (writes) => (writes.filter((write) => write.method === 'slates.applyOperations').length > 1 ? -1 : writes.findIndex(isPlan))
  /** A design drawn in several calls (a page in each) as the one plan it is, while a plan has room for it; else as it was. */
  function asOnePlan(writes) {
    const plans = writes.filter(isPlan), operations = plans.flatMap((write) => write.body.operations)
    if (plans.length < 2 || operations.length > PLAN_ROOM) return writes
    const [first] = plans
    return writes.flatMap((write) => (write === first ? [{ ...first, input: { ...first.input, plan: { ...first.input.plan, operations } }, body: { ...first.body, operations } }] : isPlan(write) ? [] : [write]))
  }
  /** What stands on each page of a design of several, once put right (design-sheets.mjs), or null. */
  function sheetsOf(board, design, writes) {
    // (more calls than one plan holds are read as they were drawn, all of them together)
    const body = writes[planAt(writes)]?.body, plans = writes.filter(isPlan).map((write) => write.body.operations)
    if (!plans.length) return null
    try { return designSheets(body ? [fittedPlan(board, design, body) ?? body.operations] : plans, board, design) } catch { return null }
  }

  /** The same of a design in more calls than one plan holds: each call without the pages nobody could use, previewed again. */
  async function withoutPages({ principal, board, writes, gone }) {
    const out = []
    for (const write of writes) {
      const operations = isPlan(write) ? withoutSheets(write.body.operations, board, gone) : null
      if (isPlan(write) && !operations) continue
      if (!operations) { out.push(write); continue }
      const input = { ...write.input, plan: { ...write.input.plan, operations } }
      out.push({ ...write, input, body: (await registry.run(principal, 'slates.applyOperations', { ...input, mode: 'preview' })).body })
    }
    if (!out.length) throw new ChatUnavailable('Its pages could not be used.', undefined, { unusable: true })
    return out
  }

  // A design's writes with its page put right, previewed again as they will be saved; as the model drew them when it made no
  // design, when nothing needs doing, or when the plan put right is refused. gone: pages nobody could use (sheetsOf), left out.
  async function designed({ principal, board, design, writes, gone = [] }) {
    const at = planAt(writes)
    if (design && at < 0 && gone.length) return await withoutPages({ principal, board, writes, gone })
    if (!design || at < 0) return writes
    const { input, body } = writes[at]
    try {
      const all = fittedPlan(board, design, body), fitted = gone.length ? withoutSheets(all ?? body.operations, board, gone) : all
      // as a page of a design, else as put right alone
      const plans = [designPages(fitted ?? body.operations, board, design), fitted].filter(Boolean)
      for (const [i, operations] of plans.entries()) {
        const right = { ...input, plan: { ...input.plan, operations } }
        const result = await registry.run(principal, 'slates.applyOperations', { ...right, mode: 'preview' }).catch((error) => { if (i === plans.length - 1) throw error; return null })
        if (result) return writes.map((write, index) => (index === at ? { ...write, input: right, body: result.body } : write))
      }
      return writes
    } catch (error) {
      if (gone.length) throw new ChatUnavailable('Its pages could not be used.', undefined, { unusable: true })
      console.warn('[canvasConversation] design left as drawn:', error?.code || error?.message) // eslint-disable-line no-console
      return writes
    }
  }

  // A new drawing's writes in the look of the notes beside it, its rows, lines and words given room (drawing-air.mjs), previewed again as they will be saved; as the
  // agent drew them where nothing needs it, or when that is refused. A drawing at a real size, or with a part in it, stays as drawn: there a place and a width are measurements.
  // told: what they asked, their earlier words first: in a mind map each idea hangs on its branch (drawing-plan.mjs).
  async function aired({ principal, board, writes, told = [] }) {
    const plans = writes.filter((write) => write.method === 'slates.applyOperations'), [write] = plans
    if (plans.length !== 1 || !Array.isArray(write.body?.operations) || !write.body.operations.some((op) => op?.kind === 'add_nodes')) return writes
    try {
      const before = new Set((board?.nodes || []).map((node) => node.options?.id))
      // (as the save applies it: a role's shape may be larger than what the agent drew)
      let small = board
      const drawn = (operations) => slateAfter(small, [{ ...write, body: { ...write.body, operations } }], write.input.shareId)?.nodes ?? []
      const after = slateAfter(board, writes, write.input.shareId)
      if (after?.nodes?.some((node) => !before.has(node.options?.id) && sizeMeant(after.options, node.options))) return writes
      const asked = write.body.operations, near = nearBy(after?.nodes ?? [], before, asked)
      // (a slate of many notes is laid out as the part of it that is near, where what is new stands there just as it does on the whole)
      if (near) {
        const placed = (nodes) => JSON.stringify(nodes.filter((node) => !before.has(node.options?.id)).map(({ options: o }) => [o.id, o.x ?? o.xPos, o.y ?? o.yPos, o.width, o.height]))
        small = { ...board, nodes: partOf(board.nodes, near) }
        if (placed(drawn(asked)) !== placed(after.nodes)) small = board
      }
      const mind = isMindMap(told), own = mind ? withBranches(asked, after?.nodes ?? [], before) : asked
      const look = lookOperations(drawn(own), before, own), looked = withLook(own, look), formed = formedIn(own, String(told.at(-1) ?? ''))
      const pairsWithSides = (operations) => new Set(drawn(operations).flatMap((node) => node?.relationships?.associations ?? []).filter((line) => line.sourceAnchor || line.targetAnchor).map((line) => `${line.parentId} ${line.childId}`))
      // (a line that has its sides from the agent keeps them, and so do the lines of a mind map's lists)
      const sided = pairsWithSides(looked), { room, words } = airOperations(drawn(looked), before, formed), roomy = withPlaces(looked, room)
      const lists = mind ? listSides(drawn(roomy), before, (from, to) => sided.has(`${from} ${to}`), formed) : [], placed = withPlaces(roomy, lists), aired = withPlaces(placed, words)
      for (const op of lists) if (op.kind === 'update_connections') for (const to of op.to.ids) sided.add(`${op.from.ids[0]} ${to}`)
      // (a line that was there keeps its form, also from one that is new the other way: a change to a line goes to both)
      const theirs = new Set((board?.nodes || []).flatMap((node) => node?.relationships?.associations ?? []).flatMap((line) => [`${line.parentId} ${line.childId}`, `${line.childId} ${line.parentId}`]))
      const mine = (from, to) => ![sided, theirs].some((lines) => lines.has(`${from} ${to}`))
      const clear = async (operations) => withPlaces(operations, await clearLines(drawn(operations), mine, { formed, asked: linesAsked(told.join('\n')) }))
      // (a plan holds so many operations: what matters least is left out first)
      const fits = (all) => all.length <= PLAN_OPERATIONS, base = [aired, placed, roomy, withPlaces(own, room), own].find(fits)
      const cleared = base && await clear(base), operations = cleared && fits(cleared) ? cleared : base
      if (!operations || JSON.stringify(operations) === JSON.stringify(asked)) return writes
      const input = { ...write.input, plan: { ...write.input.plan, operations } }
      const { body } = await registry.run(principal, 'slates.applyOperations', { ...input, mode: 'preview' })
      return writes.map((one) => (one === write ? { ...write, input, body } : one))
    } catch (error) {
      console.warn('[canvasConversation] drawing left as drawn:', error?.code || error?.message) // eslint-disable-line no-console
      return writes
    }
  }

  /** The slate as it would be with a waiting preview's one plan on it. said: what they said for it. */
  const withPlan = (board, plan, said = '') => stickyApply(applyNewPlan)(structuredClone({ ...board, nodes: board.nodes || [] }), { message: plan.message || 'Preview', operations: plan.operations }, { requireMatches: false, userMessage: said }).slate

  /** More notes asked for as they stand ("add a note saying Bring chairs") while a preview waits: they join its one plan (waiting.mjs onePlan), with no agent asked. */
  async function previewMore({ principal, shareId, board, message, id, first, before = '' }) {
    const { plan } = draftToPlan(nativeCanvasDraft(withPlan(board, first, before), message, id))
    return previewPlan({ principal, shareId, board, message: `${before}\n${message}`.trim(), id, plan: { ...plan, operations: [...first.operations, ...plan.operations] } })
  }

  async function preview(request) {
    const stands = []
    return withoutAsked(await previewOnce({ ...request, stands }), { ...request, stands })
  }

  /**
   * What the person was asked about ("Take it off or leave it on?") and answered with more words than an answer has: it is off the page, whatever else
   * the agent did, or only said. What they did not speak of is asked about again.
   */
  async function withoutAsked(answer, { principal, shareId, board, message, history = [], id, was = null, view = null, stands }) {
    if (!answer || answer.handed || answer.action || answer.picture) return answer
    const { off, open, maybe } = answeredNow(history, message, stands)
    if (!off.length && !open.length && !maybe.length) return answer
    const lang = answersIn(history, message).at(-1)?.lang ?? 'en', drawn = answer.reply ? was : answer.writes, first = onePlan(drawn ?? []), held = { values: off.map((value) => ({ value, sort: sortOf(value) })), wishes: [] }
    const say = (...lines) => { const was = answer.reply ?? answer.tell ?? '', said = [was, ...lines.filter((line) => line && !was.includes(line))].filter(Boolean).join(' '); return said ? answer.reply ? { reply: said } : { tell: said } : {} }
    if (drawn?.length && !first) return { ...answer, ...say(unsureSaid([...off, ...open], lang)) }
    const plan = first && off.length ? offWrites([{ method: 'slates.applyOperations', input: { shareId, plan: first } }], shareId, held, '').writes[0].input.plan : first, shown = plan ? withPlan(board, plan, message) : board
    const texts = (shown.nodes ?? []).map(({ options }) => String(options?.text ?? '')).join('\n'), again = [offerSaid(maybe.filter((value) => !standsIn({ value, sort: sortOf(value) }, texts)), lang), unsureSaid(open, lang, texts)].filter(Boolean).join(' '), has = off.length ? (shown.nodes ?? []).filter(({ options }) => heldIn(options?.text, held).length) : []
    const onPage = has.filter(({ options }) => view?.pageId && options.pageId === view.pageId), notes = onPage.length ? onPage : has
    if (!notes.length && plan === first) return { ...answer, ...say(again) }
    const operations = [...(plan?.operations ?? []), ...notes.map(({ options }) => ({ kind: 'update_nodes', target: { ids: [options.id] }, changes: { text: offPage(options.text, held) } }))]
    const { canvas, ...made } = await previewPlan({ principal, shareId, board, message, id, plan: { ...(plan ?? { message: 'Taken off' }), operations } }), frame = designFrame(canvas?.nodes), [tell = ''] = Object.values(say(off.length ? tookSaid(off, lang) : '', again))
    const { reply: _reply, ...rest } = answer
    return { ...rest, ...made, provider: answer.provider ?? 'ai', tell, canvas: frame ? { ...canvas, design: frame } : canvas }
  }

  async function previewOnce(ask) {
    // What a turn planned and does not show is nobody's to keep: a draft that is done over, before the next one starts (which
    // takes its place in the day's failures), and whatever is left when the turn ends with something else or with nothing.
    let planned = []
    const over = async (kept = []) => {
      const left = planned.filter((planId) => !kept.includes(planId))
      planned = []
      if (left.length) await giveBack(ask.principal.userId, left)
    }
    let shown = null
    try {
      shown = await drafted(ask, async (run) => {
        await over()
        // ended: what the program came back with, or the error of a runner that stopped under it (service.mjs), which has both too
        const planning = (ended) => {
          planned = planIdsOf(ended?.context?.writes)
          // one still being made when its program's time ran out is shown to nobody: given back when it is there
          const known = planned
          ended?.late?.then(() => giveBack(ask.principal.userId, planIdsOf(ended.context.writes).filter((planId) => !known.includes(planId))))
            .catch((error) => console.error('[canvasConversation] a late plan could not be given back yet', error.message)) // eslint-disable-line no-console
        }
        const ran = await run().catch((error) => { planning(error); throw error })
        planning(ran)
        return ran
      })
      return shown
    } finally {
      await over(shown?.planIds)
    }
  }

  // draft(run): one program of the turn (preview above)
  // told: what the person is told above Keep whatever is drawn (what was left off before the agent read their words), or null.
  // picture: the agent may choose a picture instead of notes; then the answer is { picture: true }, for the caller to draw.
  // typed: what the person wrote themselves, for the searches that go by it (classroom/outside-search.mjs askedForIcon).
  // files: what is attached to the message, read (chat-files/prompt.mjs): data for the agent, and given as much as their words.
  // fromFile: a preview changed further whose own message had a file.
  // waiting: the preview that this message changes (waiting.mjs waitingOf): what is drafted takes its place, whole. was: its writes.
  // handed(design): whether a design the agent names is made another way (server/design/ready): then the answer is { handed: its names }.
  // paper: the paper of the place they write from ('a4'), for a page they gave no size (imports/api/common/design/paper.mjs).
  async function drafted({ stands = [], principal, shareId, board, message, typed = null, history = [], useAI, id, model, selection = null, view = null, picture = false, design: settled = null, actions = null, files = null, fromFile = false, waiting = null, was = null, instead = false, guest = async () => false, handed = null, paper = null, told = null }, draft) {
    // What is made from a file opens only the addresses the person wrote, here and when it is kept, and its record keeps none of
    // its words: with a file in this message or in one that goes along (history), or from a plan the agent wrote after reading
    // one (start/interview-core.mjs).
    const mayOpen = files || fromFile || board.options?.startTalk?.fromFiles || history.some((turn) => turn?.files) ? addressesTheyGave([message, waiting?.words, ...history.map((turn) => turn?.message)], storedHere) : null
    const bounds = mayOpen ? { addresses: mayOpen, keepsWords: false } : {}
    const said = waiting ? `${waiting.words}\n${message}` : message
    const given = files?.words ? `${said}\n${files.words}` : said
    // where a source the agent gives a number has to be named (infographics.update): in their words, or in the file they sent now (of one sent before, the words are not here)
    const theirWords = history.some((turn) => turn?.files) ? null : [given, ...history.map((turn) => turn?.message)].filter(Boolean).join('\n')
    let writes
    let execId
    let provider = 'direct'
    let calls
    let readRank = null
    let canvas = null
    let tell = '', short = false, uncounted = '', left = ''
    // a contact or a price on a design that differs from theirs, or a price worked out, said above Keep (design-draft.mjs designWarning)
    let check = null
    // that a drawing holds examples, or places for what only the person knows, said there too (own-facts.mjs)
    let ownSay = null
    if (useAI) {
      // which tools are connected is said to the agent; whether what is asked for would have to come out of one, it says
      // itself in the call that draws (own-facts.mjs)
      const at = settled || !ownFactsOn() ? {} : toolsOf?.(principal, board) ?? {}
      const tools = await toolNames(at)
      const known = [given, ...history.flatMap((turn) => [turn.message, turn.reply]), ...(board?.nodes || []).map((node) => wordsOf(node.options))].join('\n')
      const replied = (answer) => ({ id, mode: 'draw', format: 'drawing', provider: 'ai', labels: [], links: 0, changes: [], removed: [], warnings: [], calls: [], writes: [], ...answer })
      const may = async () => { try { return at.may ? await at.may() : true } catch { return false } }
      const wayFor = async (own) => wayTo(own, { tools, may: Boolean(own.from) && await may() })
      const lacking = async (own) => replied({ reply: own.say, nothingMade: true, ...await wayFor(own) })
      // a flyer, a menu, a card: drawn on its own page with their words (design-draft.mjs), when the agent says that is what
      // it makes. Never where a smart component is built (there a description is the board), nor while designs are off.
      // (slides asked for here by number, and the page left out of a design of several ("add the page about ..."), are settled by code)
      const on = board.library?.mode !== 'build' && designHere(), more = on && !settled && !waiting ? pageAdded({ message, history, board }) : null
      const kind = settled ?? (more ? [more.label] : !waiting && !selection && opensSlides(message) ? ['slide'] : null)
      const designs = on ? createDesigns({ message: said, newest: message, board, history, settled: kind, more, files, paper }) : null
      let last = false, sentBack = false, doubted = false, printed = false
      // the tries at a design of several pages, each with how many of its pages are wrong
      const tries = [], mayAgain = async () => (await secondTry()) !== false
      // what they look at while a preview waits: the slate with that preview on it, whose parts have names too
      const looked = waiting && was ? slateAfter(board, replayed(was), shareId) : null, parts = looked && namedParts(looked)
      const inPreview = (looked?.nodes ?? []).map((node) => wordsOf(node.options)).join('\n')
      // (a design asked for that never came is no drawing to pay for)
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
        picture: picture && !more,
        actions: more ? null : actions,
        files,
        instead,
        waiting: parts ? { ...waiting, data: { ...waiting.data, parts } } : waiting,
        // the drawing a talk's plan asked for is in that plan's language (a design keeps the person's own words)
        language: settled ? '' : drawingLanguage(board, message),
        tools: tools.map((one) => one.name).filter(Boolean),
        // a drawing whose notes are placeholders ("placeholder" five times, "Goal 1/2/3") or leave bracketed blanks
        // ("Owners: Product [Name]", "[Metric 1]") is drafted again, once
        judge: async (drawnBy, design, own) => {
          const drawn = design ? asOnePlan(drawnBy) : drawnBy, sheets = design ? sheetsOf(board, design, drawn) : null, nodes = canvasOfWrites(board, drawn, shareId)?.nodes
          if (design) tries.push({ drawn, wrong: sheets ? sheets.filter(unusable).length + Math.abs(sheets.length - (design.pages?.length ?? sheets.length)) + missingPages(sheets, design).length : 0 })
          // their real items can come onto the slate themselves: better than empty places for them
          if (own?.kind === 'missing' && !design && (await wayFor(own)).toolBoard) return { instead: { reply: own.say, own }, check: 'ownFacts' }
          // ticket numbers nobody gave: with nothing given, no such drawing is shown; else the agent is asked once more
          const held = heldBack(own, wordsWritten(board, drawn, shareId), `${known}\n${inPreview}`)
          // (a design is asked for once more before it is held back: it is always a page)
          const again = held?.why && !last && !doubted
          if (held && (held.instead || again)) {
            console.warn('[canvasConversation] numbers nobody gave:', own.kind) // eslint-disable-line no-console
            if (held.instead && !(design && again && await mayAgain())) return { instead: { reply: held.instead, own }, check: 'ownFacts' }
            doubted = true
            if (!design || await mayAgain()) return { why: held.why, check: 'ownFacts' }
          }
          // a design that leaves out a contact or a price of their last message is drawn again, once; its words are the
          // agent's, a blank it marks included ("[phone number]"), and are never changed here
          if (design) {
            await readGiven(design)
            const pages = sheets && sheetsProblem(sheets, design)
            // (what they keep off is owed by no page, and one that prints it is drawn once more. If it comes again, it is taken off below)
            const held = heldFor(design, design), known = `${design.words}\n${design.known ?? ''}`, there = last || printed ? [] : wordsWritten(board, drawn, shareId).flatMap((text) => heldIn(text, held, known)).map(({ value }) => value)
            if (there.length && await mayAgain()) { printed = true; return { why: `it prints ${[...new Set(there)].join(' and ')}, which they asked to keep off the page. Draw the whole ${design.label} again without it, and without a gap where it stood`, check: 'keptOff', stands: true } }
            const why = last ? null : [designProblem(nodes, unheldIn(design, held)), pages].filter(Boolean).join('. And ') || null
            if (why) console.warn(`[canvasConversation] design draft: ${mayOpen ? 'left out or changed what a file gives' : why.slice(0, 300)}`) // eslint-disable-line no-console
            return why && await mayAgain() && { why, check: 'designDraft', stands: true }
          }
          // (drawn again once; what comes then stands)
          const missed = last || sentBack ? null : partMissed(looked?.nodes ?? board.nodes ?? [], slateAfter(board, drawn, shareId)?.nodes, message)
          if (missed) { sentBack = true; return { why: missed, check: 'partMissed', stands: true } }
          // (empty places are right for what only the person knows)
          const lacks = own?.kind === 'missing', verdict = placeholderDrawing(nodes, { message: given, blanks: lacks })
          if (verdict) {
            console.warn(`[canvasConversation] placeholder draft: ${verdict.junk} of ${verdict.notes} notes`) // eslint-disable-line no-console
            return placeholderWhy(verdict, { blanks: lacks })
          }
          const blanks = lacks ? null : bracketDrawing(nodes, { message: given })
          if (blanks) console.warn(`[canvasConversation] bracketed blanks: ${blanks.blanks} in ${blanks.notes} notes`) // eslint-disable-line no-console
          return blanks ? bracketWhy(blanks) : null
        },
        designs: designs && { ...designs, handed, other: () => askedNow(message, history.map((turn) => turn?.message)).drawing, likely: () => designs.read(readyAsk(message, { open: true })?.label) },
        // the second draft still leaves bracketed blanks: they are said in plain words ("[Name]" → "Name to be decided")
        // (of two tries at several pages, the one with more pages right)
        repair: (drawn, design) => { last = true; return design ? tries.toReversed().reduce((best, one) => (one.wrong < best.wrong ? one : best)).drawn : unbracketWrites(drawn, shareId, given) },
        // wallMs: a program that makes or changes an infographic only (exec-chat.mjs INFOGRAPHIC_WALL_MS)
        run: (intent, code, options) =>
          draft(() => service.run({ principal: { ...principal, ...(theirWords && { theirWords }), asked: { shareId, words: typed, ...(waiting && { before: waiting.words }) } }, surface: 'app', intent, code, mode: 'preview', writableShareIds: [shareId], refuses: NOT_IN_A_PROGRAM, ...bounds, ...(options?.wallMs && { wallMs: options.wallMs }) })),
      }).catch((error) => { if (kind && error instanceof ChatUnavailable) error.unusable = true; throw error })
      if (outcome.picture) return { picture: true }
      if (outcome.action) return { action: outcome.action }
      if (outcome.handed) return { handed: outcome.handed }
      if (outcome.reply) return outcome.own?.kind === 'missing' ? lacking(outcome.own) : replied({ reply: outcome.reply })
      const { design } = outcome
      tell = outcome.tell ?? ''
      let { own } = outcome
      let held = design ? heldFor(design, design) : null, unsure = []
      const off = design ? offWrites(outcome.writes, shareId, held, `${design.words}\n${design.known ?? ''}`) : null
      if (off) {
        outcome.writes = off.writes
        // (a number that stands there though a sentence of theirs may ask to keep it off: one question about that value)
        const stood = await mayStand({ texts: wordsWritten(board, off.writes, shareId), messages: toldIn(design), held, ask: async (about) => { const answer = await model?.question?.(askMay({ ...about, maxTokens: 2000 })); return answer ? readMay(answer, about.values) : null } })
        unsure = stood.unsure
        if (stood.off.length) {
          const next = offWrites(off.writes, shareId, { values: stood.off }, '')
          outcome.writes = next.writes; held = stood.held
          off.taken = [...new Set([...off.taken, ...next.taken])]; off.stays = [...off.stays, ...next.stays]
        }
      }
      const marks = design && marksSaid(design)
      if (marks) console.warn('[canvasConversation]', marks) // eslint-disable-line no-console
      // what they listed themselves is no example; with nothing else made up, nothing is said of examples either
      const mine = design ? [] : wronglyMarked(own, wordsWritten(board, outcome.writes, shareId), listedIn([message, waiting?.words, ...history.map((turn) => turn?.message)], files?.own))
      for (const one of mine) outcome.writes = reworded(outcome.writes, shareId, one)
      if (mine.length && !wordsWritten(board, outcome.writes, shareId).some((text) => text.toLowerCase().includes(own.word.toLowerCase()))) own = null
      if (!design) outcome.writes = await listed({ principal, board, message, shareId, writes: outcome.writes })
      const mark = design ? null : unmarked(own, wordsWritten(board, outcome.writes, shareId))
      if (mark) outcome.writes = reworded(outcome.writes, shareId, mark)
      // the pages nobody could use are left out, and what the person reads counts the ones that are there
      const drawnBy = design ? asOnePlan(outcome.writes) : outcome.writes, sheets = design ? sheetsOf(board, design, drawnBy) : null, gone = sheets?.filter(unusable) ?? []
      if (sheets && gone.length === sheets.length) throw new ChatUnavailable('Its pages could not be used.', undefined, { unusable: true })
      writes = design ? await designed({ principal, board, design, writes: drawnBy, gone }) : await aired({ principal, board, writes: drawnBy, told: [...history.map((turn) => turn?.message), said] })
      // what is said is held to what stands there at the end
      if (gone.length && sheetsOf(board, design, writes)?.some((sheet) => unusable(sheet) || gone.some(({ id }) => id === sheet.id))) throw new ChatUnavailable('Its pages could not be used.', undefined, { unusable: true })
      if (sheets) {
        const there = sheets.filter((sheet) => !gone.includes(sheet)), missing = missingPages(sheets, design)
        short = missing.length > 0
        const around = [tell, ...history.map((turn) => turn?.message)].filter(Boolean).join('\n')
        tell = sheetsTold({ sheets: there, missing, design, tell, around })
        if (short) { uncounted = uncountedSaid(design.theirRequest ?? design.turns, around); left = tell }
        // (more than one drawing holds: said as well)
        else if (design.wanted > design.pages.length) left = tell
      } else if (design?.maybeMore && pagesOn(canvasOfWrites(board, writes, shareId)?.nodes ?? [], board, design) < 2) {
        left = maybeMoreSaid(design.turns, tell)
        tell = [tell, left].filter(Boolean).join(' ')
      }
      stands.push(...(held?.settled ?? []).map(({ value }) => value))
      // (last: what counts the pages may say the reply again)
      if (off) tell = [tell, heldSaid(held, spokenTo(design.words), { on: `${design.words}\n${design.known ?? ''}`, taken: off.taken, page: off.stays.join('\n'), shown: (canvasOfWrites(board, writes, shareId)?.nodes ?? []).map(({ options }) => String(options?.text ?? '')).join('\n') }), unsureSaid(unsure, spokenTo(design.words))].filter(Boolean).join(' ')
      const drawnNodes = canvasOfWrites(board, writes, shareId)?.nodes ?? []
      check = [told, design && designWarning(drawnNodes, unheldIn(design, held)), design && designSafety(drawnNodes, design, spokenTo(design.words))].filter(Boolean).join(' ') || null
      // (an infographic's own sheet knows best which facts it lacks: infographics/pipeline.mjs ownSheet)
      ownSay = writes.find(({ method, body }) => method === 'infographics.create' && typeof body?.says === 'string')?.body.says ?? own?.say ?? null
      // (numbers with no source are drawn with their marks: how many, and what can be said of them)
      const page = writes.findLast(({ method }) => method === 'infographics.create' || method === 'infographics.update')
      const marked = (page?.body?.operations ?? []).find((op) => op?.kind === 'update_slate' && op.changes?.infographic)?.changes.infographic.provenance?.content, open = unsourcedShown(marked)
      if (open) tell = [tell, noSourceSaid('drawn', { said: typed ?? message, page: marked.lang }, open)].filter(Boolean).join(' ')
      execId = outcome.result.execId
      readRank = outcome.result.context?.minReadRank ?? null
      calls = outcome.result.calls
      provider = 'ai'
      canvas = canvasOfWrites(board, writes, shareId)
      // a poll they asked for in this request, and a drawing came. The first one a talk makes is asked for by the page, in the agent's words: theirs stand in the talk
      if (!design && writes.some((write) => write.method === 'slates.applyOperations')) {
        const start = board.options?.startTalk
        const talked = start?.state === 'built' && start.drawBrief === String(message).trim() && typeof start.brief === 'string' ? start.brief : null
        const ask = talked ?? typed ?? message
        if (pollAsked(ask)) tell = withDrawnPoll(tell, { ask, rooms: roomsHere(), guest: await guest().catch(() => false) })
      }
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
    // the page a change lays out again, by its title (the reply says so once it is kept)
    const relaid = writes.find(({ method, body }) => method === 'infographics.update' && body?.title)?.body.title
    // the infographics planned for it, which Discard gives up (metering/when-made.mjs)
    const planIds = planIdsOf(writes)
    return {
      id,
      mode: 'draw',
      format: 'drawing',
      provider,
      labels,
      links,
      changes,
      removed,
      // a page laid out again is told in words, with its title and what it rewrites and removes: its notes with lines on them
      // could not be drawn where they go (canvasOfWrites), and half a page is no preview
      what: relaid ? [] : was ? whatSince(board, was, writes, shareId) : whatOfWrites(board, writes, shareId),
      lineWords: lineWordsOf(board, writes, shareId),
      ...(tell && { tell }),
      canvas: relaid ? null : canvas,
      // (fewer pages than they asked for: nothing is counted for it, and whoever sees to that says so with these words)
      ...(short && { short, uncounted }),
      // (what is said of the pages, for whoever reports in words of their own: agents/teammate.mjs)
      ...(left && { pagesSaid: left }),
      ...(!canvas && !relaid && writes.length > 0 && changesNothing(board, writes, shareId) && { nothing: true }),
      warnings: [...await warningsFor(principal, writes, readRank, shareId, board), ...(check ? [{ rule: 'design_check', words: check }] : []), ...(ownSay ? [{ rule: 'own_facts', words: ownSay }] : [])],
      calls,
      writes: writes.map((write) => { const page = pageShown(write); return page ? { ...remembered(write), page } : remembered(write) }),
      execId,
      ...(mayOpen && { mayOpen }),
      ...(picker && { picker }),
      ...(relaid && { relaid }),
      ...(planIds.length && { planIds }),
    }
  }

  // Keep saves as the person's agent: everyone on the slate sees "{first name}'s agent" do it,
  // with the plan the preview's script set (presence.plan is one of the writes), and then end.
  // ownPage: the writes are a design's page this server laid out and showed: saved as it was shown.
  // asSeen: the slate is the one the preview was made on, so a step that did nothing there (it takes away a line that is not there) does
  // nothing here either, and is no reason to refuse the rest.
  // mayOpen: the preview's own. fence: what must hold of the slate as the first of them is saved (landing.mjs stillEmpty).
  async function keep({ principal, writes, execId, ownPage = false, asSeen = false, mayOpen = null, fence = null }) {
    const subject = principal.tokenId || principal.userId
    const saved = []
    let outcome = 'stopped', first = fence
    try {
      for (const write of writes) {
        const asks = write.method.startsWith('presence.') ? null : first
        if (asks) first = null
        const result = await withinAddresses(mayOpen, () => registry.run(
          // the person was shown this and pressed Keep: it is saved, never offered again as a suggestion (infographics/land.mjs)
          // page: under the note ids it was shown with
          { ...principal, runId: execId, personKeeps: true, ...(write.page && { page: write.page }) },
          write.method,
          // (one made on what the write before it left is on the slate as that left it)
          { ...write.input, ...(write.after && saved.at(-1)?.body?.revision !== undefined && { expectedRevision: saved.at(-1).body.revision }), mode: 'save' },
          { idempotencyKey: deriveKey(subject, execId, write.n), ownPage, asSeen, ...(asks && { fence: asks }) }
        ))
        saved.push({ n: write.n, method: write.method, status: result.status, replayed: Boolean(result.meta?.replayed), body: result.body })
      }
      outcome = 'done'
      return saved
    } finally {
      await presence?.end(execId, outcome).catch(() => {})
    }
  }

  return { preview, previewDrawing, previewMore, previewPlan, previewCall, withPlan, keep }
}
