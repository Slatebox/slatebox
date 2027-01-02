// A slate's presentation, for agents: create one with Present's planner (the Slatebox agent composes its
// steps and layouts, counted like Present), from a slate or from a topic or outline drawn on a new slate
// first, read the deck (its style and each step's layout and caption) and switch its style in one call.
// Switching composes the same art direction in the new style: the steps stay the same notes in the same
// order, and no model is asked or counted.
import { publishedByEditor } from '../methods/published-deck.mjs'
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { loadSlate, loadSlateForFile } from './slate-access.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { STYLE_IDS, STYLES, cleanStyleRef } from '../../imports/ui/components/presentations/presentationStyles.mjs'
import { MAX_REFINEMENT_CHARS } from '../methods/presentationRequest.mjs'
import { LAYOUTS } from '../../imports/ui/components/presentations/presentationCompose.mjs'
import { wearDeckOnSlate, wornSlateSet } from '../methods/presentationDeck.mjs'
import { sharedSaveConditions } from '../methods/native-slate-save.mjs'
import { runKept } from '../../imports/api/common/slate-operation-runs.mjs'
import { receiptWith, undoRecord } from './slate-undo-record.mjs'
import { showAgent } from './slate-operations.mjs'
import { picturedCaptions, playableDeck } from '../../imports/ui/components/presentations/presentationBake.mjs'
import { slateForFile } from './slate-view.mjs'
import { slateOfDeck } from '../common/slate-of-deck.mjs'
import { slatePicture } from '../common/slate-picture.mjs'
import { DECK_FORMATS, exportDeckFile, exportTurns } from '../common/slate-export.mjs'
import { addressOf, deliverExport, EXPORT_TOOLSET, exportFileOutput, exportProblem, runExport, slateLink } from './slate-export.mjs'
import { MAX_SPEAKER_NOTE_CHARS, MAX_SPEAKER_NOTE_STEPS, cleanNote, hiddenNotes, notesForSteps, withNotes } from '../../imports/api/common/speaker-notes.mjs'
import { applyCoaching, checklistOf, presentationQuality, stampQuality, storedQuality } from '../../imports/api/common/presentation-quality.mjs'
import { composeDeck, deckQuality } from '../../imports/ui/components/presentations/presentationCompose.mjs'
import { pushInDeckRecord } from '../../imports/ui/components/presentations/presentationPushIns.mjs'
import { planQuality, workshopDeck } from '../../imports/ui/components/presentations/presentationPlan.mjs'
import { deckWornStyle, isBakedDeck, playsWornStyle } from '../../imports/ui/components/presentations/presentationBake.mjs'
import { BEFORE_STYLE } from '../../imports/api/common/presentation-private.mjs'
import { lookBeforeStyle } from '../methods/hidden-decks.mjs'
import { applyAll as applyImportPlans, createImportedSlate } from './slate-import-core.mjs'
import { mermaidProblem } from './slate-mermaid-export.mjs'
import { diagramPlans, importOrigin } from '../../imports/api/common/mermaid/index.mjs'
import { placeOfId, stepId } from '../../imports/api/common/step-ids.mjs'
import { GLIDE_RANGE, LIFT_FEELS, LIFT_LOOKS, LIFT_MOVES, LIFT_SPACES, asKept, inTheirTime, keyed, liftedSteps, heldDeck, sceneApplies, undoOf } from '../../imports/api/common/presentation-lift.mjs'
import { changedByHand } from '../../imports/api/common/kept-steps.mjs'
import { SCENE_PROBLEMS } from '../methods/presentationScenes.mjs'
import { solidsHere } from '../../imports/api/common/solids/flag.mjs'
import { talkPlans } from '../../imports/api/common/talk-drawing.mjs'
import { applyLift } from '../../imports/ui/components/presentations/liftApply.mjs'
import { sayLeftOut } from '../../imports/ui/components/presentations/styleRoom.mjs'
import { boardAreas } from './beside-boards.mjs'
import { parseOutline } from '../../imports/api/common/mermaid/outline.mjs'
// The one sentence for a change refused because the same words were changed meanwhile (methods/presentations.js changedSince).
const CHANGED_MEANWHILE = 'This presentation was changed in the meantime. Open it again to go on.'

const hex = { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' }

// The quality bar's checklist (presentation-quality.mjs), as every presentation result carries it: an outside agent
// reads what its deck misses and keeps a suggestion by its id (presentations.coach.keep), or improves the deck its own way.
const checklistOutput = {
  type: ['object', 'null'],
  description: 'The presentation quality bar: varied layouts, a camera that moves (push-in, pull-back, pan), a style on the slate, no step that is only the whole diagram with a caption, a word budget per step, a title step and an end step. It coaches, never refuses: coaching lists what to change, and presentations.coach.keep keeps a suggestion by its id.',
  properties: {
    ok: { type: 'boolean', description: 'True when the deck meets every item.' },
    passed: { type: 'integer' },
    total: { type: 'integer' },
    recomposed: { type: 'boolean', description: 'True when Slatebox recomposed the deck once to meet more of the bar.' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: { id: { type: 'string' }, label: { type: 'string' }, pass: { type: 'boolean' }, detail: { type: 'string' }, fixHint: { type: 'string' } },
        required: ['id', 'label', 'pass'],
      },
    },
    coaching: {
      type: 'array',
      description: 'What would make the deck more striking, each a yes-or-no question (Ask Slatebox shows them with Keep and Discard).',
      items: {
        type: 'object',
        properties: { id: { type: 'string' }, step: { type: 'integer', description: 'The step it is about, counted from 1 (0: the whole deck). In ask, steps are counted as the presenter\'s bar does: one less, and the first is "the opening".' }, ask: { type: 'string' }, item: { type: 'string' } },
        required: ['id', 'ask'],
      },
    },
  },
}

const parsedLayout = (value) => {
  if (typeof value !== 'string') return value && typeof value === 'object' ? value : null
  try { return JSON.parse(value) } catch { return null }
}

// The bar over a saved deck: the checklist kept with it when it was made or restyled, else the bar over its steps as
// saved (an older deck), the slate's worn style counted.
export function qualityOf(row, slate = null) {
  const quality = row ? barOver(row, slate) : null
  if (!quality?.coaching?.length || !changedByHand(row)) return quality
  // A suggestion never makes steps again that somebody changed by hand without saying so: a title or an ending they took out of
  // a styled one is not offered, and what makes all of it anew (a style, a plain plan or a board's styled) says that it replaces their steps.
  const says = ({ kind } = {}) => kind === 'style' || kind === 'compose' || kind === 'lanes'
  const coaching = quality.coaching.filter(({ change }) => change?.kind !== 'compose' || !row.direction?.steps)
    .map((entry) => (says(entry.change) ? { ...entry, ask: entry.ask.replace(/\?$/, ', with new steps in place of yours?') } : entry))
  return { ...quality, coaching }
}
function barOver(row, slate) {
  const stored = storedQuality(row)
  if (stored) return stored
  // (a deck plays its worn style only on a slate that wears it: else its plan is checked as a plain deck's)
  const worn = playsWornStyle(row, slate)
  if (row.direction?.steps && !worn) {
    const layout = parsedLayout(row.presentationData)
    if (layout?.nodes) {
      // (of steps somebody changed by hand, theirs: nothing is suggested about one they took out)
      try { const style = row.style || row.direction.style, made = composeDeck(layout, row.direction, { style }); return deckQuality({ ...made, steps: asKept(row.viewpoints, made.steps, null, row.viewpointsManuallyChanged) }, style) } catch { /* the steps as saved, below */ }
    }
  }
  if (!row.direction?.steps && !worn) return planQuality(row.viewpoints || [], parsedLayout(row.presentationData), { style: row.style ?? null, workshop: slate?.creative?.model?.kind === 'workshop' })
  return presentationQuality({ steps: worn ? row.deck.steps : row.viewpoints || [], style: (worn ? row.deck.style : row.style) ?? null, slateStyle: slate?.options?.style ?? null })
}

const deckOutput = {
  type: 'object',
  properties: {
    presentationId: { type: 'string' },
    version: { type: 'integer' },
    name: { type: 'string' },
    published: { type: 'boolean' },
    style: { type: ['string', 'null'], enum: [...STYLE_IDS, null], description: 'The style it plays in.' },
    styles: { type: 'array', items: { type: 'string' }, description: 'Every style it can play in.' },
    steps: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          step: { type: 'integer' },
          layout: { type: 'string', enum: LAYOUTS },
          kicker: { type: 'string' },
          caption: { type: 'string' },
          notes: { type: 'integer', description: 'How many of the slate\'s notes the step shows.' },
          nodeIds: { type: 'array', items: { type: 'string' }, description: 'The notes the step shows (their ids on the slate).' },
          box: {
            type: ['object', 'null'],
            description: 'What the camera frames, in canvas units (null when the step frames nothing on the slate as it is now).',
            properties: { x: { type: 'number' }, y: { type: 'number' }, width: { type: 'number' }, height: { type: 'number' } },
          },
          fill: { type: 'number', description: 'How much of the screen the box fills (0 to 1).' },
          hide: { type: 'array', items: { type: 'string' }, description: 'Notes of the style hidden on this step (a caption or card of another step).' },
          duration: { type: 'integer', description: 'How long the step usually shows, in milliseconds.' },
          speakerNotes: { type: 'string', description: 'What the presenter says on this step (your own deck only; never shown to the audience).' },
        },
        required: ['step', 'layout', 'caption'],
      },
    },
    checklist: checklistOutput,
  },
  required: ['presentationId', 'style', 'steps'],
}

// The camera over each step as the player plays it (presentationBake.playableDeck): a worn style's
// deck as saved, else the camera over the slate as it is now. One frame per step, or none.
function framesOf(row, slate) {
  const points = Array.isArray(row.viewpoints) ? row.viewpoints : []
  let deck = null
  try {
    deck = playableDeck({ deck: row.deck ?? null, viewpoints: points, slateJSON: slate?.nodes ? { options: slate.options || {}, nodes: slate.nodes } : null })
  } catch {
    deck = null
  }
  return deck?.steps?.length === points.length ? deck.steps : []
}

const boxOf = (box) =>
  box && [box.x, box.y, box.width, box.height].every(Number.isFinite) ? { x: box.x, y: box.y, width: box.width, height: box.height } : null

// `slate` (optional): the slate as stored, so a deck that wears no style frames its notes where they are now.
// withNotes: the caller's own deck, so each step carries its speaker notes (another's deck never does).
export const deckSummary = (row, slate = null, { withNotes: ownNotes = false } = {}) => {
  const frames = framesOf(row, slate)
  const seen = (ids) => (row.leftOutNotes?.length ? ids.filter((id) => !row.leftOutNotes.includes(id)) : ids)
  const said = ownNotes ? notesForSteps(row.viewpoints || [], row.speakerNotes) : null, hidden = ownNotes ? hiddenNotes(row.viewpoints || [], row.speakerNotes) : []
  return {
    presentationId: row._id,
    version: row.version ?? 1,
    name: row.name || '',
    published: Boolean(row.isPublished),
    style: row.style?.id ?? null,
    styles: STYLE_IDS,
    steps: (row.viewpoints || []).map((step, index) => {
      const frame = frames[index] || null
      const nodeIds = seen([step.nodeIds ?? []].flat().filter((id) => id != null).map(String))
      return {
        step: index,
        layout: LAYOUTS.includes(step.layout) ? step.layout : 'group',
        kicker: step.kicker || '',
        caption: step.narrative || '',
        notes: nodeIds.length,
        nodeIds,
        box: boxOf(frame?.box),
        fill: Number.isFinite(frame?.camera?.fill) ? frame.camera.fill : 0.86,
        hide: Array.isArray(frame?.hide) ? seen(frame.hide.map(String)) : [],
        duration: Math.round(Number(frame?.duration ?? step.duration) || 3200),
        ...(said && { speakerNotes: said[index] || '' }),
        // (hidden, not empty: it gives an answer a board still hides)
        ...(hidden[index] && { speakerNotesHidden: true }),
      }
    }),
    checklist: checklistOf(qualityOf(row, slate)),
  }
}

// The caller's latest deck of the slate (an agent's token acts as its owner).
async function deckOf(deps, shareId, principal) {
  const row = await deps.latestPresentation?.(shareId, principal.userId)
  if (!row) throw problem(404, 'not_found', 'This slate has no presentation yet. Create one (presentations.create), or open the slate and press Present.')
  return row
}

// That deck as it is stored, for whatever changes it: the one read leaves out the lines a board hides (mount.js), and saving
// those blanks would lose the words for good. → { row, hides(line), shown(part): the part as it may be answered }
// Without it nothing is saved: the row that was read may have those blanks.
async function storedOf(deps, row) {
  if (!deps.storedPresentation) return { row, marked: row, hides: () => false, shown: (part) => part, back: (value) => ({ value, lost: 0 }) }
  const stored = await deps.storedPresentation(row._id)
  if (!stored) throw problem(409, 'conflict', 'This presentation was removed in the meantime. Read the slate\'s presentation again.')
  return stored
}

// The deck a reader plays: their own latest, else the slate's published presentation, published by someone
// who could edit the slate (methods/published-deck.mjs) (the deck the web's Present link plays to everyone who opens it).
// withSteps (an export): only decks with at least one step count, the newest first, the way the
// browser's Download presentation PDF picks.
export async function playedDeckOf(deps, shareId, principal, slate, { withSteps = false } = {}) {
  const plays = (row) => Boolean(row) && (!withSteps || (Array.isArray(row.viewpoints) && row.viewpoints.length > 0))
  const own = await deps.latestPresentation?.(shareId, principal.userId, ...(withSteps ? [{ withSteps }] : []))
  if (plays(own)) return own
  // (as it is read now, without what the slate's boards hide by now; the published talk itself stays as it is)
  const asPublished = await deps.publishedPresentation?.(shareId, ...(withSteps ? [{ withSteps }] : [])), published = asPublished && deps.shownToReaders ? await deps.shownToReaders(asPublished, principal.userId) : asPublished
  if (published && Array.isArray(published.viewpoints) && plays(published)) {
    const author = published.userId
    if (publishedByEditor(published) || (author && slate?.userId === author)) return published
    // the player's own rule where the server gives it (common/slate-access.js deckAuthorMayKeep)
    if (author && deps.deckAuthorMayKeep) return await deps.deckAuthorMayKeep(author, slate) ? published : deckOf(deps, shareId, principal)
    const access = author && deps.resolveSlateForUser ? await deps.resolveSlateForUser(shareId, author) : null
    if (access?.canEdit) return published
  }
  return deckOf(deps, shareId, principal)
}

// Where the person presents a slate's latest deck: the slate, opened in the presenter.
export const presentLink = (origin, shareId) => new URL(`/canvas/${encodeURIComponent(shareId)}?present=1`, origin).href

const createOutput = {
  type: 'object',
  properties: {
    ...deckOutput.properties,
    presentationId: { type: ['string', 'null'], description: 'The new presentation (null in a preview, which saves nothing).' },
    version: { type: ['integer', 'null'] },
    link: { type: ['string', 'null'], description: 'Opens the slate and plays this presentation (null in a preview).' },
    shareId: { type: ['string', 'null'], description: 'The slate presented: the one named, or the new slate drawn from the topic or outline (null in a preview of one).' },
    url: { type: ['string', 'null'], description: 'The slate presented, in Slatebox (null in a preview of a new one).' },
    drawn: {
      type: 'object',
      description: 'With a topic or an outline: what was drawn on the new slate before it was presented.',
      properties: { notes: { type: 'integer' }, lines: { type: 'integer' }, planned: { type: 'boolean', description: 'True when the Slatebox agent planned the points from a topic alone.' } },
      required: ['notes', 'lines'],
    },
    automatic: { type: 'boolean', description: 'True when Slatebox grouped the notes itself because the Slatebox agent could not plan the slate; reason says why.' },
    reason: { type: 'string' },
  },
  required: ['presentationId', 'style', 'steps', 'link', 'automatic'],
}

// A topic or an outline is drawn first, as import_mermaid draws an outline (a mind map, each point's words kept), on a new
// private slate of the caller's, then presented like any slate. A deck needs a few notes to show: a title and two points.
export const MAX_DECK_SOURCE_CHARS = 4000
export const MIN_DECK_NOTES = 3
const POINTS_NEEDED =
  'A topic alone gives Slatebox nothing to show yet: give its points as outline (one per line, indented for detail), or draw them on a slate first and give its shareId.'
const POINTS_UNPLANNED =
  'The Slatebox agent could not plan points for this topic just now: give its points as outline (one per line, indented for detail), or try again.'

const countNotes = (item) => 1 + (item.children || []).reduce((sum, child) => sum + countNotes(child), 0)

const DECK_TITLE = 'Presentation'
const oneLine = (text) => text.replace(/\s+/g, ' ').trim().slice(0, 200)

// The mind map model of a topic or an outline, refused when it holds too little to present. With an outline, the topic
// (else "Presentation") is the central idea when the outline has several points at the top. A topic alone is its own
// outline: its first line the central idea, the lines after it the points.
export function deckSourceModel(input) {
  let model
  try {
    if (input.outline !== undefined) model = parseOutline(input.outline, { title: input.topic !== undefined ? oneLine(input.topic) || DECK_TITLE : DECK_TITLE })
    else {
      const lines = input.topic.replace(/\r\n?/g, '\n').split('\n')
      const at = lines.findIndex((line) => line.trim())
      const title = oneLine(at < 0 ? '' : lines[at].trim().replace(/^(?:#{1,6}|[-*+•]|\d{1,4}[.)])\s+/, '')) || DECK_TITLE
      const rest = lines.slice(at + 1).join('\n')
      if (!rest.trim()) model = { type: 'mindmap', root: { id: 'idea0', text: title, shape: 'default', children: [] }, warnings: [], title }
      else {
        model = parseOutline(rest, { title })
        // one point after the title: it hangs under the title, which stays the central idea
        if (model.root.id !== 'idea0') model = { ...model, root: { id: 'idea0', text: title, shape: 'default', children: [model.root] }, title }
      }
    }
  } catch (error) {
    throw mermaidProblem(error)
  }
  const notes = countNotes(model.root)
  if (notes < MIN_DECK_NOTES) throw problem(422, 'needs_points', POINTS_NEEDED, { details: { notes, needed: MIN_DECK_NOTES } })
  return model
}

// A topic alone of one line (or a title and one point) holds too little to draw: the Slatebox agent plans its points
// (deps.planDeckPoints) where this server can, and they are drawn as an outline under the person's own words.
function needsPlannedPoints(input) {
  if (input.shareId !== undefined || input.outline !== undefined || input.topic === undefined) return false
  try {
    deckSourceModel(input)
    return false
  } catch (error) {
    return error?.code === 'needs_points'
  }
}

async function plannedSource(principal, input, deps) {
  let outline = null, looks = [], says = ''
  try {
    outline = await deps.planDeckPoints({ userId: principal.userId, topic: input.topic, brief: input.brief || '' })
  } catch (error) {
    if (error?.error === 'needs-facts') throw problem(422, 'needs_facts', error.reason)
    // a meter refusal (the person's own answer: 402 with its pay action) or a sign-in is said as it is
    if (error?.error !== 'points-unavailable') throw error
  }
  if (outline && typeof outline === 'object') ({ outline, looks = [], says = '' } = outline)
  if (typeof outline !== 'string' || !outline.trim()) throw problem(503, 'unavailable', POINTS_UNPLANNED, { details: { needed: MIN_DECK_NOTES } })
  // the person's topic (its first line, as they wrote it) is the central idea and names the slate
  const lines = input.topic.replace(/\r\n?/g, '\n').split('\n').filter((line) => line.trim())
  const head = oneLine((lines[0] || '').trim().replace(/^(?:#{1,6}|[-*+•]|\d{1,4}[.)])\s+/, '')) || DECK_TITLE
  const given = lines.slice(1).map((line) => line.trim()).filter(Boolean)
  // a point the person gave stays, first, beside the agent's
  return { topic: head, outline: [...given.map((point) => point.replace(/^(?:[-*+•]|\d{1,4}[.)])\s+/, '')), outline].join('\n'), looks, ...(says && { says }) }
}

async function drawDeckSource(principal, input, { deps, mode, now }) {
  const user = await deps.loadUser(principal.userId)
  if (!user || user.isAnonymous) throw problem(403, 'registration_required', 'Create an account to do this.')
  const planned = needsPlannedPoints(input) && typeof deps.planDeckPoints === 'function' ? await plannedSource(principal, input, deps) : null
  const source = planned ? { ...input, ...planned } : input
  const model = deckSourceModel(source)
  let preset
  try {
    preset = user.orgId ? (await deps.teamNoteLook?.(user.orgId)) ?? undefined : undefined
  } catch {
    preset = undefined
  }
  let drawn
  try {
    // where 3D is on, its points are places with shapes and drawings of their own (a deeper outline stays a mind map)
    drawn = (solidsHere() && !preset && talkPlans(model, { looks: source.looks })) || diagramPlans(model, { origin: importOrigin([]), preset })
  } catch (error) {
    throw mermaidProblem(error)
  }
  const name = oneLine(source.topic !== undefined && source.outline !== undefined ? source.topic : model.root.text || '') || DECK_TITLE
  const start = { options: { name, description: '', ...(drawn.mindMap && { mindMapMode: true }) }, nodes: [] }
  // (the words have to name the background: where 3D is on, the drawing sets one, and a plan may only do that when it is asked for)
  const { slate: content } = applyImportPlans(deps, start, drawn.plans, 'Create a presentation on a background of its own')
  const counts = { notes: drawn.notes, lines: drawn.lines, ...(planned && { planned: true }) }, says = planned?.says
  if (mode === 'preview') return { content, counts, says, shareId: null, url: null }
  const made = await createImportedSlate(principal, user, content, { deps, now, projectId: input.projectId, source: 'mermaid' })
  return { content, counts, says, shareId: made.shareId, url: made.url }
}

const createInput = {
  type: 'object',
  properties: {
    shareId: { ...shareIdInput, description: 'The slate to present (you need edit access). Or leave it out and give topic or outline.' },
    topic: {
      type: 'string',
      minLength: 1,
      maxLength: MAX_DECK_SOURCE_CHARS,
      description: 'Instead of shareId: what the presentation is about. With outline it names the new slate and its central idea; alone, its lines are read as the points (a title and at least two points), and a topic of one line has its points planned by the Slatebox agent (counted with the plan, as one request).',
    },
    outline: {
      type: 'string',
      minLength: 1,
      maxLength: MAX_DECK_SOURCE_CHARS,
      description: 'Instead of shareId: the points, one per line, indented (or # headings) for detail, each kept as written. Drawn as a mind map on a new private slate of yours, then presented.',
    },
    style: { type: 'string', enum: STYLE_IDS, description: 'The style to play it in. Left out, the Slatebox agent chooses.' },
    palette: { type: 'array', minItems: 3, maxItems: 6, items: hex, description: 'Your own colors, with a style: the first three lead, the background stays the style\'s.' },
    brief: { type: 'string', minLength: 1, maxLength: MAX_REFINEMENT_CHARS, description: 'What the presentation should focus on or bring out, in plain words.' },
    projectId: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'With topic or outline: make the new slate in this project or folder (you need to be an editor of it).' },
  },
  additionalProperties: false,
}

function checkCreateInput(input) {
  if (input.palette && !input.style) throw problem(400, 'invalid_request', 'A palette goes with a style: name the style too.', { details: { field: 'palette' } })
  const drawn = input.topic !== undefined || input.outline !== undefined
  if (input.shareId !== undefined && drawn) throw problem(400, 'invalid_request', 'Give shareId to present a slate, or topic or outline to draw a new one, not both.')
  if (input.shareId === undefined && !drawn) throw problem(400, 'invalid_request', 'Give shareId (a slate to present), or topic or outline (its points, drawn on a new slate).')
  if (input.projectId !== undefined && !drawn) throw problem(400, 'invalid_request', 'projectId is for a new slate drawn from topic or outline.')
}

async function createDeck(principal, input, ctx) {
  checkCreateInput(input)
  const { deps } = ctx
  if (!deps.createPresentation) throw problem(503, 'unavailable', 'Presentations cannot be made on this server.')
  // a topic whose points the agent plans: the points and Present's plan are one metered request (deps.deckRequest), its
  // allowance and its pay rules as Present's; a guest is refused before anything is asked or counted
  if (needsPlannedPoints(input) && typeof deps.planDeckPoints === 'function' && typeof deps.deckRequest === 'function') {
    const user = await deps.loadUser(principal.userId)
    if (!user || user.isAnonymous) throw problem(403, 'registration_required', 'Create an account to do this.')
    return deps.deckRequest(principal.userId, () => makeDeck(principal, input, ctx))
  }
  return makeDeck(principal, input, ctx)
}

// A style is chosen for a deck when it is made, and shows once the slate wears it: the answer says so, or an agent
// tells its person about a look they do not see. A deck without an art direction (a board's, dressed around its lanes by
// the player) has no style to put on the slate.
function unwornStyle({ row, wears }) {
  const id = row.style?.id
  if (!id || wears === id || !row.direction?.steps?.length) return ''
  const name = STYLES[id]?.name ?? id
  return `The ${name} style is chosen but does not show yet: the presentation plays in the slate's own look until the slate wears the style. style_presentation (presentations.setStyle) puts it on the slate, where direct edits are allowed; so does a person who picks ${name} under "Wear a style" while presenting.`
}

// A person's own press in Ask Slatebox (chat-actions/run.mjs), not a token, an outside client or a recipe.
const pressedInChat = (principal) => principal.firstParty === true && String(principal.tokenId).startsWith('chat:')

async function makeDeck(principal, input, { deps, mode, now }) {
  const preview = mode === 'preview'
  const source = input.shareId === undefined ? await drawDeckSource(principal, input, { deps, mode, now }) : null
  const shareId = source ? source.shareId : input.shareId
  let made
  try {
    made = await deps.createPresentation({
      userId: principal.userId, shareId, brief: input.brief || '', style: input.style || null, palette: input.palette || null, preview,
      ...(pressedInChat(principal) && { inApp: true }), // (its pictures: methods/presentations.js deckPictures)
      ...(input.topic && { topic: input.topic }), // ("foxes, with photos" asks for pictures too: methods/deck-pictures-asked.mjs)
      ...(source && preview && { content: source.content }),
    })
  } catch (error) {
    if (error?.error === 'slate-denied') throw problem(403, 'forbidden', 'You need edit access to this slate to present it.')
    if (error?.error === 'sign_in') throw problem(401, 'sign_in', 'Sign in to present this slate.')
    // (the slate it drew from an outline or topic is there already)
    const drawn = source?.shareId ? { details: { shareId: source.shareId, url: source.url } } : undefined
    // (it was planned and could not be saved: the sentence is written for the person, and says what it cost)
    if (error?.error === 'presentation-not-saved' && error.reason) throw problem(503, 'presentation_not_saved', error.reason, drawn)
    if (error?.error === 'invalid-presentation-plan') throw problem(409, 'conflict', 'There is nothing on this slate to present yet.', drawn)
    throw error
  }
  if (made.empty || made.tooMany) throw problem(409, 'conflict', made.reason, { details: { reason: made.empty ? 'empty' : 'too_many_notes' } })
  const summary = deckSummary(made.row, null, { withNotes: true })
  return {
    ...summary,
    presentationId: preview ? null : summary.presentationId,
    version: preview ? null : summary.version,
    link: preview || !shareId ? null : presentLink(deps.appOrigin(), shareId),
    shareId: shareId ?? null,
    url: shareId ? (source?.url ?? new URL('/canvas/' + encodeURIComponent(shareId), deps.appOrigin()).href) : null,
    ...(source && { drawn: source.counts }),
    automatic: Boolean(made.automatic),
    reason: [source?.says, made.reason, unwornStyle(made), made.picturesHint, made.flatHint].filter(Boolean).join(' '),
  }
}

// Not read-only and not idempotent: it spends the Slatebox agent's planning and saves a new version each time. A retried
// call with the same Idempotency-Key is answered with the first result and plans (and draws) nothing. It reaches the model
// provider (openWorld), as Present does; a preview plans too. It changes no existing slate and shows nothing to anyone new
// (the deck is the caller's own, unpublished; a slate drawn from a topic or outline is a new private one: changesNoSlate).
const CREATE_FLAGS = {
  kind: 'write',
  scope: 'slates:write',
  principals: ['agent'],
  openWorld: true,
  changesNoSlate: true,
  modes: ['save', 'preview'],
  idempotency: 'optional',
  output: createOutput,
}

const CREATE_SAYS = `with the planner the Present button uses: the Slatebox agent (counted like other agent use) groups the notes into steps and chooses each step's layout, kicker and caption, played on the live canvas with camera moves. Optional: a style (${STYLE_IDS.join(', ')}), a palette (3 to 6 colors) and a brief (what to focus on). Each call plans a new version; mode "preview" plans and returns the steps and saves nothing.`

export const presentationsCreate = defineAction({
  id: 'presentations.create',
  title: 'Present',
  description:
    `Make a presentation from a slate, a topic or an outline, ${CREATE_SAYS} Give shareId (a slate you may edit), or outline (one point per line, indented for detail) with an optional topic that names it, or a topic whose lines are its points (one line is enough: the Slatebox agent plans its points, in the same request as the plan): they are drawn as a mind map on a new private slate of yours (as importMermaid draws an outline), then presented. Returns the presentation id, its steps, the slate and a link that opens it and plays it.`,
  toolset: 'slates',
  ...CREATE_FLAGS,
  mounts: { http: { method: 'POST', path: '/presentations', operationId: 'createPresentation' } },
  input: createInput,
  load: (principal, input, ctx) => (input.shareId === undefined ? null : loadSlate(true)(principal, input, ctx)),
  tool: { name: 'create_presentation', core: true, title: 'Create a presentation', description: 'Make a presentation (slides) from a topic, an outline or a slate: the Slatebox agent composes a styled deck (its steps, layouts and captions) that flies across the canvas. A topic or an outline is drawn as a mind map on a new slate first, in the same call (a one-line topic has its points planned by the agent). Returns the steps and a link that plays it.' },
  precheck(_principal, input) {
    checkCreateInput(input)
  },
  handler: createDeck,
})

// The route POST /slates/{shareId}/presentation (the Zapier and Make apps call it): presentations.create of the slate it names.
export const presentationsCreateForSlate = defineAction({
  id: 'presentations.createForSlate',
  title: 'Present a slate',
  description: `Make a presentation of the slate the route names (presentations.create with a shareId), ${CREATE_SAYS} Needs edit access to the slate. Returns the presentation id, its steps and a link that opens the slate and plays it.`,
  // a route kept for the automation apps, never bound into the client (exec-binding.mjs NEVER_BOUND)
  toolset: 'slates',
  ...CREATE_FLAGS,
  mounts: { http: { method: 'POST', path: '/slates/{shareId}/presentation', operationId: 'createSlatePresentation' } },
  input: {
    type: 'object',
    properties: { shareId: shareIdInput, style: createInput.properties.style, palette: createInput.properties.palette, brief: createInput.properties.brief },
    required: ['shareId'],
    additionalProperties: false,
  },
  load: loadSlate(true),
  precheck(_principal, input) {
    checkCreateInput(input)
  },
  handler: createDeck,
})

export const presentationsGet = defineAction({
  id: 'presentations.get',
  title: 'Deck',
  description:
    'Read your latest presentation of a slate (or, when you have none, the slate\'s published one): its style, and each step\'s layout (title, overview, dive, hero, treeBuild, trace, sweep, group, bigNumber, quote, split, compare, focus: a push-in into one note with its detail beside it, cover, finale), kicker, caption, the notes it shows and what the camera frames (box, fill). On your own deck each step also has its speakerNotes (what the presenter says; never shown to the audience). The deck plays on the live canvas with Prezi-style camera moves.',
  toolset: 'slates',
  kind: 'read',
  scope: 'slates:read',
  principals: ['agent'],
  mounts: { http: { method: 'GET', path: '/slates/{shareId}/presentation', operationId: 'getPresentation' } },
  input: { type: 'object', properties: { shareId: shareIdInput }, required: ['shareId'], additionalProperties: false },
  output: deckOutput,
  load: loadSlate(false),
  tool: { name: 'get_presentation', title: 'Read a presentation', description: 'Read a slate\'s presentation (its slides): its style and each step\'s layout and caption.' },
  async handler(principal, input, { deps, resource }) {
    const row = await playedDeckOf(deps, input.shareId, principal, resource)
    return deckSummary(row, resource, { withNotes: ownDeck(row, principal) })
  },
})

export const presentationsSetStyle = defineAction({
  id: 'presentations.setStyle',
  title: 'Restyle',
  description:
    `Put another style (${STYLE_IDS.join(', ')}) on a slate and your latest presentation of it, optionally with your own palette (3 to 6 colors). The slate itself wears the style (its background, its notes' look, and the style's title cards, captions and art as real notes), and the presentation is the camera over it: the same steps in the same order. No model is asked and nothing is counted. Saved as your own edit of the slate (slates.undo takes it back). An agent wears a style by the rules slate settings meet: 423 agents_paused while people paused agents, 409 needs_direct_edit unless a person lets it edit directly.`,
  toolset: 'slates',
  kind: 'write',
  scope: 'slates:write',
  principals: ['agent'],
  idempotent: true,
  // Setting the same style twice is the same deck: a retried call is answered again.
  idempotency: 'optional',
  replay: 'rerun',
  mounts: { http: { method: 'POST', path: '/slates/{shareId}/presentation/style', operationId: 'setPresentationStyle' } },
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      style: { type: 'string', enum: STYLE_IDS },
      palette: { type: 'array', minItems: 3, maxItems: 6, items: hex, description: 'Your own colors: the first three lead, the background stays the style\'s.' },
    },
    required: ['shareId', 'style'],
    additionalProperties: false,
  },
  output: deckOutput,
  load: loadSlate(true),
  tool: { name: 'style_presentation', title: 'Restyle a presentation', description: 'Put another style (voyage, stage, editorial, neon, sketch, blueprint, journey, calm) on a slate and its presentation, keeping its steps. The slate itself wears it: its background, its notes\' look, and the style\'s title cards, captions and art as real notes on the canvas; Present only plays the slate. undo_my_edit takes it back.', annotations: { destructiveHint: true } },
  async handler(principal, input, ctx) {
    const row = await deckOf(ctx.deps, input.shareId, principal)
    if (!row?.direction?.steps) throw problem(409, 'conflict', 'This presentation has no art direction to restyle. Open the slate and press Present to plan it again.')
    const overrides = input.palette ? { palette: input.palette } : {}
    const styleRef = Object.keys(overrides).length ? { id: input.style, overrides } : { id: input.style }
    return wearOnSlate(principal, ctx, row, (marked) => marked.direction, styleRef, { message: `Wore the ${input.style} style on the slate: its canvas background, its notes' look and its art.` })
  },
})

// A kept deck, for the suggestion it is made again with: what somebody set or wrote on the talk's steps stays on them, but a line this
// very suggestion makes shorter is cut where it stands, and stays so in another style.
function toCoach(row, suggestion) {
  if (suggestion?.change?.kind !== 'trim') return row
  const cut = (steps) => { const { steps: now } = applyCoaching({ steps }, suggestion); return steps.map((step, k) => (now[k].narrative === step.narrative ? step : { ...step, narrative: now[k].narrative, hand: [...new Set(['words', ...(step.hand ?? [])])] })) }
  return { ...row, ...(row.viewpoints?.length && { viewpoints: cut(row.viewpoints) }), ...(row.deck?.steps?.length && { deck: { ...row.deck, steps: cut(row.deck.steps) } }) }
}

// A deck worn on the slate itself (the slate IS the presentation): inside the save core, so a person's save that
// lands first is built on, and the deck is the camera over it. One edit of the caller's own: slates.undo takes the
// whole style back. directionOf(the deck, its hidden lines marked): the direction to wear. `remix: false` wears the direction as given (a kept suggestion), not remixed for the style.
const WEAR_TRIES = 4
async function wearOnSlate(principal, ctx, row, directionOf, styleRef, { message, remix = true, suggestion = null } = {}) {
  const { deps } = ctx
  const slate = ctx.resource
  const extra = await asAgentWearing(principal, slate, ctx)
  // (its steps as they are stored now: a scene somebody set since the deck was read is kept too)
  const wearing = async () => {
    const kept = await storedOf(deps, row), { viewpoints, deck } = toCoach(kept.marked, suggestion)
    return { kept, deck: { ...row, viewpoints, deck, direction: directionOf(kept.marked) } }
  }
  let { kept, deck } = await wearing()
  let worn = null
  let before = null
  let undoable = null
  if (typeof deps.saveCore?.save !== 'function') throw problem(503, 'unavailable', 'Styles cannot be worn on this server.')
  let saved
  try {
    saved = await deps.saveCore.save({
      slateId: slate._id,
      actor: principal,
      source: 'operations',
      expectedRevision: slate.revision ?? 0,
      conditions: { userId: slate.userId, orgId: slate.orgId ?? null, ...sharedSaveConditions(slate, principal.userId) },
      build(current) {
        before = current
        worn = wearDeckOnSlate(current, deck, styleRef, { remix, keepHand: Boolean(suggestion) })
        if (!worn) throw problem(409, 'conflict', 'There is nothing on this slate to wear a style on.')
        if (worn.leftOut?.length) throw problem(409, 'conflict', `${sayLeftOut(worn.leftOut)} Nothing was changed. A person can wear it anyway in Present.`, { details: { reason: 'steps_left_out', steps: worn.leftOut.map(({ step }) => step) } })
        // Each line is kept on its own (defaultLineColor, put back, would recolor every line).
        undoable = undoRecord(current, worn.slate, ['background', 'style'])
        return { set: wornSlateSet(worn.slate) }
      },
    })
  } catch (error) {
    if (error?.status && error?.code) throw error
    if (error?.code === 'slate_changed' || error?.code === 'save_refused')
      throw problem(409, 'slate_changed', 'The slate changed while the style was being worn. Refresh and retry.')
    throw error
  }
  const now = ctx.now ? ctx.now() : Date.now()
  if (deps.operationRuns?.insertAsync && undoable) {
    await deps.operationRuns.insertAsync(receiptWith({
      userId: principal.userId, tokenId: principal.tokenId, slateId: slate._id, slateShareId: slate.shareId, idempotencyKey: null,
      revision: saved.revision, plan: { message, operations: [] }, userMessage: message, report: {},
      response: { ok: true, shareId: slate.shareId, revision: saved.revision, message, operations: [], report: {}, mode: 'save' },
      ...deps.replaced?.of(slate._id, before?.nodes, worn.slate.nodes), createdAt: now, ...runKept(now),
    }, undoable))
  }
  if (extra.onApplied) await extra.onApplied({ before, after: worn.slate, revision: saved.revision })
  await showAgent(principal, slate, { message, report: { targets: worn.deck.steps[0]?.nodeIds || [] } }, deps)
  // The slate wears what may be seen; the deck keeps, of the lines left out of that, the words it is stored with.
  // Changed by somebody since it was read: the style is put on the deck as it is now, so nothing they wrote is lost.
  for (let tries = 0, { change } = worn; tries < WEAR_TRIES; tries += 1) {
    if (tries) {
      ({ kept, deck } = await wearing())
      const again = wearDeckOnSlate(before, deck, styleRef, { remix, keepHand: Boolean(suggestion) })
      if (again?.leftOut?.length) break // (a step added since has no place in the style: the presentation stays as it is, and the answer says so)
      change = again?.change ?? change
    }
    const { row: stored, shown, back, since } = kept
    const { value, lost } = back(change)
    if (lost) continue
    const was = lookBeforeStyle(stored)
    const set = { ...value, ...(worn.original && !deckWornStyle(stored) && JSON.stringify(shown(was)) !== JSON.stringify(was) && { [BEFORE_STYLE]: lookBeforeStyle(stored, worn.original) }) }
    if (await deps.savePresentation(row._id, set, since) !== null) return deckSummary({ ...row, ...change }, worn.slate, { withNotes: true })
  }
  throw problem(409, 'conflict', 'The slate wears the style, but its presentation was changed at the same time and kept its own look. Read it again and set the style once more.')
}

// Keep one suggestion of the quality bar's coaching (Ask Slatebox's Keep, or an outside agent improving its deck): the
// deck's art direction with the change made, composed again. A deck the slate wears is worn again (one edit of the
// caller's own, slates.undo takes it back); any other deck is recomposed and saved. Discard needs no call.
export const presentationsCoach = defineAction({
  id: 'presentations.coach.keep',
  title: 'Keep a suggestion',
  description:
    'Keep one suggestion from your latest presentation\'s checklist (presentations.get answers it: checklist.coaching, each with an id such as "spotlight:3"): a step made a spotlight, a hero shot or another layout so the deck does not repeat itself, its words cut to the budget, a style worn, or a title and an ending added. The deck is composed again with the change; a deck the slate wears is worn again (slates.undo takes it back). The bar coaches, never refuses: leave a suggestion you do not want. Answers the deck with its new checklist.',
  toolset: 'presenting',
  kind: 'write',
  scope: 'slates:write',
  principals: ['agent'],
  idempotency: 'optional',
  mounts: { http: { method: 'POST', path: '/slates/{shareId}/presentation/coach', operationId: 'keepPresentationSuggestion' } },
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      coachId: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[a-z]+(:[a-z0-9-]+)?$', description: 'The suggestion to keep: its id in checklist.coaching.' },
    },
    required: ['shareId', 'coachId'],
    additionalProperties: false,
  },
  output: deckOutput,
  load: loadSlate(true),
  tool: { name: 'keep_presentation_suggestion', title: 'Keep a presentation suggestion', description: 'Keep one suggestion from your presentation\'s checklist (checklist.coaching in create_presentation and get_presentation): a step made a spotlight or another layout, its words cut, a style, a title and an ending. The deck is composed again with the change.' },
  async handler(principal, input, ctx) {
    const { deps } = ctx
    const row = await deckOf(deps, input.shareId, principal)
    if (!ownDeck(row, principal)) throw problem(404, 'not_found', 'You have no presentation of this slate to change. Create one (presentations.create).')
    const open = qualityOf(row, ctx.resource)?.coaching || []
    const suggestion = open.find((entry) => entry.id === input.coachId)
    if (!suggestion) throw problem(409, 'conflict', 'That suggestion is not open any more. Read the checklist again (presentations.get) and keep one it lists.', { details: { reason: 'stale_suggestion', open: open.map((entry) => entry.id) } })
    const change = suggestion.change || {}
    // (only a deck the slate wears is worn again; a style the row only names, perhaps Slatebox's suggestion, never is)
    const worn = playsWornStyle(row, ctx.resource)
    const { row: stored, shown, since } = await storedOf(deps, row)
    const layout = parsedLayout(stored.presentationData)
    // what is saved is made from the deck as it is stored; what is answered goes without what a board hides
    const saved = async (set) => {
      if (await deps.savePresentation(row._id, set, since) === null) throw problem(409, 'conflict', 'This presentation was changed in the meantime. Read its checklist again (presentations.get) and keep one it lists.', { details: { reason: 'stale_suggestion' } })
      return deckSummary({ ...row, ...shown(set) }, ctx.resource, { withNotes: true })
    }
    // A workshop's plan: the styled wrapper that keeps the host's lanes in their order (a title, a push-in per lane, a
    // pull-back, an ending, the style the slate wears). Composing it as Slatebox's own deck would drop the lanes.
    if (change.kind === 'lanes') {
      if (!layout?.nodes) throw problem(409, 'conflict', 'This presentation was made before decks were composed. Open the slate and press Present to plan it again.')
      const slateStyle = ctx.resource?.options?.style
      const wrapped = workshopDeck(stored.viewpoints || [], layout, { name: ctx.resource?.options?.name || row.name || '', style: slateStyle })
      const style = cleanStyleRef(slateStyle?.id === wrapped.style ? slateStyle : wrapped.style)
      return saved(stampQuality({ viewpoints: wrapped.viewpoints, direction: null, style, quality: planQuality(wrapped.viewpoints, layout, { workshop: true, style: wrapped.style }) }))
    }
    // A plain plan (no art direction): Slatebox's own direction for the slate, with its push-ins, a title and an ending.
    if (change.kind === 'compose' || (change.kind === 'style' && !row.direction?.steps)) {
      if (!layout?.nodes) throw problem(409, 'conflict', 'This presentation was made before decks were composed. Open the slate and press Present to plan it again.')
      const record = pushInDeckRecord({ layout, name: row.name || '', ...(change.style && { style: change.style }), recompose: true })
      return saved({ direction: record.direction, style: record.style, viewpoints: record.viewpoints, quality: record.quality, ...(!worn && isBakedDeck(stored.deck) && { deck: null }) })
    }
    if (!row.direction?.steps) throw problem(409, 'conflict', 'This presentation has no art direction to change. Open the slate and press Present to plan it again.')
    if (change.kind === 'style') {
      return wearOnSlate(principal, ctx, row, (deck) => deck.direction, { id: change.style }, { message: `Wore the ${change.style} style on the slate, as the checklist suggested.` })
    }
    const direction = applyCoaching(row.direction, suggestion)
    if (direction === row.direction) throw problem(409, 'conflict', 'That suggestion no longer fits this presentation. Read the checklist again (presentations.get).', { details: { reason: 'stale_suggestion' } })
    const ask = suggestion.ask.replace(/\?$/, '')
    if (worn) return wearOnSlate(principal, ctx, row, (deck) => applyCoaching(deck.direction, suggestion), { id: deckWornStyle(row).id }, { remix: false, suggestion, message: `Kept a suggestion for the presentation: ${ask.charAt(0).toLowerCase()}${ask.slice(1)}.` })
    if (!layout?.nodes) throw problem(409, 'conflict', 'This presentation was made before decks were composed. Open the slate and press Present to plan it again.')
    const style = row.style || row.direction.style
    const kept = applyCoaching(stored.direction, suggestion)
    const deck = composeDeck(layout, kept, { style })
    // On the presentation alone: a deck of a style the slate no longer wears (or the camera a revert left) stops playing,
    // the steps just composed play instead. The slate is not touched.
    const held = inTheirTime(stored, heldDeck(toCoach(stored, suggestion), deck, kept))
    return saved(stampQuality({ direction: held.direction, style, viewpoints: held.deck.steps, quality: deckQuality(held.deck, style), ...(isBakedDeck(stored.deck) && { deck: null }) }))
  },
})

// A style is a slate setting (its background, its record): an agent wears one by the rules update_slate
// meets. Not while people paused the slate's agents, and only when a person lets it edit directly (there
// is no suggestion of a background); the Slatebox agent works on tasks a person approved, and saves.
async function asAgentWearing(principal, slate, ctx) {
  const store = ctx.deps.suggestions
  if (!store || principal.kind !== 'agent') return {}
  if ((await store.controlsOf(slate._id)).paused)
    throw problem(423, 'agents_paused', 'People on this slate paused its agents. Ask one of them to resume agents, then retry.')
  if (principal.builtin === 'slatebox' || !ctx.deps.presence?.identify) return {}
  const who = await ctx.deps.presence.identify(principal, slate)
  const direct = (await store.modeOf(slate._id, who.agentId, Boolean(ctx.deps.agentOptions?.editDirectly?.()))) === 'direct'
  if (!direct)
    throw problem(409, 'needs_direct_edit', 'A style changes the slate itself (its background and its notes\' look), which a person does, or an agent a person lets edit directly. Ask a person to let this agent edit directly, or to wear the style from Present.')
  return {
    onApplied: ({ before, after, revision }) => store.applied(principal, slate, { before, after, revision, message: 'Wore a style', identity: who }),
  }
}

// Each step named once in a set_speaker_notes call.
const onceEach = (input) => {
  const steps = (input.notes || []).map((note) => note.step)
  if (new Set(steps).size !== steps.length) throw problem(400, 'invalid_request', 'Name each step once.', { details: { field: 'notes' } })
}

// The caller's own deck (their speaker notes are theirs alone).
const ownDeck = (row, principal) => Boolean(row?.userId) && row.userId === principal.userId

/** A scene's fields, as a step keeps them (presentation-lift.mjs): every one may be left out. */
const degrees = (minimum, maximum, description) => ({ type: 'number', minimum, maximum, description })
const HEX = { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' }
const sceneInput = {
  type: 'object', additionalProperties: false, description: 'For want "scene": how the step is seen. What is left out stays as it is.',
  properties: {
    turn: degrees(-180, 180, 'Round the slate: 0 from the front, negative from the left, positive from the right, 180 from behind.'),
    tilt: degrees(0, 88, 'How far the camera leans: 0 from straight above, 88 nearly level.'),
    near: degrees(0.5, 2.5, '1 is the size that fits.'), x: degrees(-1, 1, 'Moved to the right, in halves of the picture.'), y: degrees(-1, 1, 'Moved up.'),
    lens: degrees(0, 1, 'How strong the perspective is.'), spread: degrees(0, 1, 'Layers apart.'),
    look: { type: 'string', enum: LIFT_LOOKS },
    light: {
      type: 'object', additionalProperties: false,
      properties: { from: degrees(0, 359, 'Where it comes from: 0 the slate\'s right, 90 its top, 180 its left, 270 its bottom.'), high: degrees(25, 86, 'How high it stands; low makes long shadows.'), strength: degrees(0, 2, '1 is the look\'s own.'), warmth: degrees(-1, 1, 'Cool to warm.') },
    },
    space: {
      type: 'object', additionalProperties: false, description: 'What is behind the notes: one of these.',
      properties: { name: { type: 'string', enum: LIFT_SPACES }, color: HEX, gradient: { type: 'object', additionalProperties: false, properties: { type: { type: 'string', enum: ['linear', 'radial'] }, colors: { type: 'array', minItems: 2, maxItems: 3, items: HEX }, angle: { type: 'number', minimum: 0, maximum: 360 } }, required: ['colors'] } },
    },
    glide: {
      type: 'object', additionalProperties: false, description: 'How the presentation gets to this step: cut, or a glide of ms milliseconds.',
      properties: { cut: { type: 'boolean' }, ms: { type: 'integer', minimum: GLIDE_RANGE[0], maximum: GLIDE_RANGE[1] }, feel: { type: 'string', enum: LIFT_FEELS } },
    },
  },
}
const SCENE_FIELDS = ['turn', 'tilt', 'near', 'x', 'y', 'lens', 'spread', 'look', 'light', 'space', 'glide']

// Which steps of the caller's own deck are shown in 3D (docs/3d.md): the 3D button's rule and words, for Ask Slatebox and
// for an outside agent (exec; it has no typed tool while the directories review the tool lists). Only a server with 3D
// turned on has it (index.mjs). The slate does not change, and no model is asked.
export const presentationsLift = defineAction({
  id: 'presentations.setLift',
  // on every surface but the served tool lists, which wait for the directories' review (scripts/held-tools.mjs)
  heldTool: true,
  tool: { name: 'lift_presentation_steps', title: 'Present in 3D', description: 'Show steps of your presentation of a slate in 3D, or flat again: the camera goes from the flat slate into 3D and back. Answers the steps in 3D, or why the slate stays flat.' },
  title: 'Present in 3D',
  description:
    'Show steps of your latest presentation of a slate in 3D (lift the boxes off the slide: three-dimensional, with a cinematic camera), or flat again. want "on" chooses the steps where depth says something (or, with step, puts that one in 3D); the camera goes from the flat slate into 3D and back, and the presentation opens and ends flat. "off" plays it flat (all of it, or one step), "calm" fades into 3D and does not travel, "look" changes its light. "scene" sets how a step is seen (set, unset, by): its angle, its light, what is behind it and how the presentation gets there; the presentation glides from one scene into the next. "copy" puts a step\'s scene on others, "add" shows a step once more after itself, to be seen another way, "auto" forgets what was set by hand. Mostly words, or a board? Then it stays flat, and words says why. Slides downloaded from the server stay flat pictures. Create a presentation first (presentations.create), or say "present it in 3D" in its brief.',
  toolset: 'presenting',
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'agent'],
  idempotent: true,
  idempotency: 'optional',
  replay: 'rerun',
  changesNoSlate: true,
  audit: { off: 'how the presenter\'s own deck is shown; the slate does not change' },
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/presentation/lift', operationId: 'presentIn3D' } },
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      want: { type: 'string', enum: ['on', 'off', 'calm', 'look', 'scene', 'copy', 'add', 'auto', 'undo'] },
      back: { type: 'array', maxItems: 80, items: { type: 'object' }, description: 'For want "undo": the back an earlier call answered. Only what nobody changed since goes back; a scene added and worked on since stays, and words says so.' },
      step: { type: 'integer', minimum: 0, maximum: 199, description: 'One step only (0 is the first, as presentations.get numbers them). Left out: the whole presentation.' },
      set: sceneInput,
      unset: { type: 'array', maxItems: 20, items: { type: 'string', enum: SCENE_FIELDS }, description: 'For want "scene": what goes back to Slatebox\'s own choice.' },
      to: { type: 'array', maxItems: 40, items: { type: 'integer', minimum: 0, maximum: 199 }, description: 'For want "copy": the steps that get the scene. Left out: every step in 3D.' },
      only: { type: 'string', enum: ['angle', 'light', 'space'], description: 'For want "copy": only this part of the scene.' },
      by: {
        type: 'object', additionalProperties: false, description: 'For want "scene": so much more than now. turn and tilt in degrees, near times, x and y added.',
        properties: { turn: { type: 'number', minimum: -180, maximum: 180 }, tilt: { type: 'number', minimum: -90, maximum: 90 }, near: { type: 'number', minimum: 0.2, maximum: 5 }, x: { type: 'number', minimum: -2, maximum: 2 }, y: { type: 'number', minimum: -2, maximum: 2 } },
      },
      move: { type: 'string', enum: LIFT_MOVES.filter((move) => move !== 'stand'), description: 'What the step does in 3D: rise (its notes gain height), follow (light runs along its links), layers (its frames come apart), hold (a part floats up). Left out: chosen from the step.' },
      look: { type: 'string', enum: LIFT_LOOKS, description: 'The light, for want "look".' },
    },
    required: ['shareId', 'want'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      presentationId: { type: 'string' },
      version: { type: 'integer' },
      in3d: { type: 'array', items: { type: 'integer' }, description: 'The steps in 3D now (0 is the first).' },
      changed: { type: 'boolean' },
      words: { type: 'string', description: 'What was done, or why it stays flat, in one sentence. Steps are counted there as in in3d; 0 is "the opening".' },
      link: { type: 'string' },
      back: { type: 'array', items: { type: 'object' }, description: 'What takes this change back: send it with want "undo".' },
    },
    required: ['presentationId', 'in3d', 'changed', 'words'],
  },
  load: loadSlate(true),
  precheck(_principal, input) {
    if (input.want === 'scene' && !['set', 'unset', 'by'].some((key) => input[key] && Object.keys(input[key]).length)) throw problem(400, 'invalid_input', 'Say how the step is seen: set, unset or by.')
    if (input.want === 'undo' && !input.back?.length) throw problem(400, 'invalid_input', 'Send the back of the change to undo.')
    if (input.want === 'look' && !input.look) throw problem(400, 'invalid_input', 'Say which look: ' + LIFT_LOOKS.join(', ') + '.')
  },
  async handler(principal, input, { deps, resource }) {
    const row = await deckOf(deps, input.shareId, principal)
    const deck = framesOf(row, resource)
    if (!deck.length) throw problem(409, 'conflict', 'This presentation has no steps to show in 3D. Make a new one (presentations.create).')
    const { shareId: _shareId, ...ask } = input
    const link = presentLink(deps.appOrigin(), input.shareId)
    if (input.want === 'undo') {
      const [first] = input.back
      const { problem: found } = await deps.saveScenes(row._id, first.gone === true ? { addScene: first } : { scenes: input.back })
      const kept = found ? row : await deckOf(deps, input.shareId, principal)
      return { presentationId: row._id, version: row.version ?? 1, in3d: liftedSteps(framesOf(kept, resource)), changed: !found, words: found ? SCENE_PROBLEMS[found] : 'It is as it was before.', link }
    }
    const { scenes, add, steps, say } = applyLift({ ask, deck: { steps: deck, style: row.deck?.style ?? row.style ?? null, decor: row.deck?.decor ?? [] }, slate: resource, boards: boardAreas(resource) })
    // field by field, so what the presenter's own window changes at the same moment stays (presentationScenes.mjs)
    let back = null
    if (scenes.length || add) {
      const lift = ({ step }) => (row.deck?.steps?.length ? row.deck.steps : row.viewpoints)[step].lift
      const changes = keyed(row, add ? [add] : scenes.filter((change) => sceneApplies(lift(change), change)))
      const undo = add ? null : changes.map((change) => undoOf(lift(change), change))
      const { problem: found, back: made } = changes.length ? await deps.saveScenes(row._id, add ? { addScene: changes[0] } : { scenes: changes }) : {}
      back = add ? made : undo
      if (found) throw problem(409, 'conflict', `${SCENE_PROBLEMS[found]} Read it again (presentations.get) and repeat.`)
    }
    return { presentationId: row._id, version: row.version ?? 1, in3d: steps, changed: Boolean(back?.length), words: say, link, ...(back?.length && { back }) }
  },
})

const notesInput = (more = {}) => ({
  type: 'object',
  properties: {
    shareId: shareIdInput,
    presentationId: { type: 'string', minLength: 1, maxLength: 64, description: 'Which of your presentations of the slate (presentations.get answers it). Left out: your latest.' },
    notes: {
      type: 'array',
      minItems: 1,
      maxItems: MAX_SPEAKER_NOTE_STEPS,
      items: {
        type: 'object',
        properties: {
          step: { type: 'integer', minimum: 0, maximum: MAX_SPEAKER_NOTE_STEPS - 1 },
          text: { type: 'string', maxLength: MAX_SPEAKER_NOTE_CHARS * 2, description: `What the presenter says on that step (kept to ${MAX_SPEAKER_NOTE_CHARS} characters, trimmed). Empty clears it.` },
          ...more,
        },
        required: ['step', 'text'],
        additionalProperties: false,
      },
    },
  },
  required: ['shareId', 'notes'],
  additionalProperties: false,
})
// What our own notes box (SpeakerNotes.jsx) sends beside a step's text: the notes as it read them. When they were changed
// since (another tab, another person), nothing is saved and the box is told; without it the text is saved as it is.
// sid: the step's lasting name (step-ids.mjs): the text goes to that step, wherever it stands by now.
const NOTES_AS_READ = { was: { type: 'string', maxLength: MAX_SPEAKER_NOTE_CHARS * 2 }, sid: { type: 'string', maxLength: 64 } }

// set_speaker_notes: what the presenter says on each step, kept on the caller's own deck (their
// latest, or the version named). Never on the slate and never shown to the audience: followers of a
// live presentation, readers of the published deck and copies by others go without them. Exported on
// each slide's notes page (export_presentation, format pptx) and shown in presenter view.
export const presentationsSetNotes = defineAction({
  id: 'presentations.notes.set',
  title: 'Speaker notes',
  description:
    `Write the speaker notes of your presentation of a slate: what the presenter says on each step (0 is the first step, as presentations.get numbers them), at most ${MAX_SPEAKER_NOTE_CHARS} characters a step; an empty text clears a step's notes. Other steps keep theirs. Your latest presentation, or presentationId. The notes are yours: never on the slate, never shown to the audience (people following a live presentation, readers of the published deck, copies others make). They show in presenter view and on each slide's notes page of a PowerPoint export. Answers each step's notes.`,
  toolset: 'presenting',
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'agent'],
  // Setting the same words twice leaves the same notes: a retried call is answered again.
  idempotent: true,
  idempotency: 'optional',
  replay: 'rerun',
  // The notes are the caller's own, on their own deck: the slate does not change.
  changesNoSlate: true,
  audit: { off: 'speaker notes are the presenter\'s own words on their own deck; the slate does not change' },
  // An update of the deck's notes, never a new resource.
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/presentation/notes', operationId: 'setSpeakerNotes' } },
  input: notesInput(),
  pageInput: notesInput(NOTES_AS_READ),
  output: {
    type: 'object',
    properties: {
      presentationId: { type: 'string' },
      version: { type: 'integer' },
      steps: {
        type: 'array',
        items: {
          type: 'object',
          properties: { step: { type: 'integer' }, caption: { type: 'string' }, speakerNotes: { type: 'string' } },
          required: ['step', 'speakerNotes'],
        },
      },
    },
    required: ['presentationId', 'steps'],
  },
  load: loadSlate(true),
  tool: {
    name: 'set_speaker_notes',
    title: 'Write speaker notes',
    description: 'Write what the presenter says on steps of your presentation of a slate (speaker notes): shown in presenter view and on the notes pages of a PowerPoint export, never to the audience.',
  },
  precheck: (_principal, input) => onceEach(input),
  async handler(principal, input, { deps }) {
    onceEach(input)
    const row = input.presentationId
      ? await deps.ownPresentation?.(input.presentationId, input.shareId, principal.userId)
      : await deckOf(deps, input.shareId, principal)
    if (!row || !ownDeck(row, principal)) throw problem(404, 'not_found', 'You have no such presentation of this slate. Read yours with presentations.get.')
    const { row: stored, shown } = await storedOf(deps, row)
    const steps = Array.isArray(stored.viewpoints) ? stored.viewpoints : []
    const notes = input.notes.map(({ sid, ...note }) => ({ ...note, step: stepId({ sid }) ? placeOfId(steps, sid) : note.step }))
    if (notes.some(({ step }) => step < 0)) throw problem(409, 'presentation_changed', 'This step was taken off somewhere else. Copy your words, then open the presentation again.')
    // A note a board hides was read as empty: sent back so, it was not cleared, and keeps its words.
    const asRead = hiddenNotes(steps, shown({ speakerNotes: stored.speakerNotes }).speakerNotes)
    // Words read before another tab or person changed them: the same step's notes typed over in both are refused, never the
    // last save winning without a word (the caller keeps what they typed). Two different steps both stand.
    const readNow = notesForSteps(steps, shown({ speakerNotes: stored.speakerNotes }).speakerNotes)
    if (notes.some(({ step, text, was }) => typeof was === 'string' && step < steps.length && cleanNote(was) !== readNow[step] && cleanNote(text) !== readNow[step]))
      throw problem(409, 'presentation_changed', CHANGED_MEANWHILE)
    let speakerNotes
    try {
      speakerNotes = withNotes(steps, stored.speakerNotes, notes.filter(({ step, text }) => !asRead[step] || String(text).trim()))
    } catch (error) {
      if (error instanceof RangeError) throw problem(400, 'invalid_step', `${error.message} It has ${steps.length} step${steps.length === 1 ? '' : 's'} (0 to ${Math.max(0, steps.length - 1)}).`)
      throw error
    }
    await deps.savePresentation(row._id, { speakerNotes })
    const now = shown({ speakerNotes }).speakerNotes, said = notesForSteps(steps, now), hidden = hiddenNotes(steps, now)
    return {
      presentationId: row._id,
      version: row.version ?? 1,
      steps: shown({ viewpoints: steps }).viewpoints.map((step, index) => ({ step: index, caption: step.narrative || '', speakerNotes: said[index], ...(hidden[index] && { speakerNotesHidden: true }) })),
    }
  },
})

/** A deck's steps as its file draws them: each one's words and the frame the player's camera comes to rest on. */
export function deckFileSteps(row, slate, { withNotes: ownNotes = false } = {}) {
  const { steps } = deckSummary(row, slate, { withNotes: ownNotes })
  const frames = framesOf(row, slate)
  const shown = picturedCaptions(row, slate)
  return steps.map((step, i) => ({ ...step, captionAsText: !shown(i), over: row.stepWords === true && row.showNarrative !== false && !shown(i) ? step.caption : '', ...(Array.isArray(frames[i]?.lit) && { lit: frames[i].lit.map(String) }), ...(Array.isArray(frames[i]?.own) && { own: frames[i].own.map(String) }), camera: frames[i]?.camera || { fill: step.fill }, deep: Boolean(frames[i]?.deep) }))
}

/**
 * One deck's PDF or PowerPoint file (export_presentation, and Save to > Canva for a slate with a
 * presentation): each page where the player's camera comes to rest on its step, the step's whole
 * camera (fill, cover, roll) and its zoom, as the player frames it (presentationCamera.mjs).
 * speakerNotes false: no speaker notes in the file (one sent outside Slatebox, such as to Canva).
 * The caller runs it inside runExport. → exportDeckFile's { bytes, mimeType, fileName, pages, ... }
 */
export async function makeDeckFile(principal, deps, stored, row, format, deadline, { speakerNotes = true } = {}) {
  const slate = slateOfDeck(stored, row)
  const steps = deckFileSteps(row, slate, { withNotes: speakerNotes && format === 'pptx' && ownDeck(row, principal) })
  return exportDeckFile(await slatePicture(slateForFile(slate), undefined, { pause: exportTurns({ deadline }) }), steps, {
    format,
    name: row.name || slate.options?.name,
    shareId: slate.shareId,
    link: slateLink(deps, slate),
    linkOf: addressOf(slate),
    date: Number.isFinite(slate.lastSaved) ? new Date(slate.lastSaved) : null,
    deadline,
    ...(deps.renderSvgToPng && { render: deps.renderSvgToPng }),
  })
}

// export_presentation: the deck as a PDF or a PowerPoint file, a 16:9 page (a slide) per step framing
// what the step's camera frames (a style's title cards and captions are notes on the slate, so they
// are on their pages), the same pages a person downloads from Export. In a PowerPoint file each
// slide's notes page holds the step's speaker notes (your own deck's only), and a deck that wears no
// style has its captions as real text. Kept for 15 minutes under a download address, like export_slate.
export const presentationsExport = defineAction({
  id: 'exports.presentation',
  title: 'Export deck',
  description:
    'Export your latest presentation of a slate as a PDF or a PowerPoint file (pptx), one 16:9 page or slide per step. With none of your own, the slate\'s published one is exported. Each page frames what its step shows, title cards included. pptx: each slide\'s notes page holds your speaker notes for the step (presentations.notes.set; another person\'s deck goes without them), and a deck that wears no style has each step\'s caption on its slide as text. Returns a download address good for 15 minutes (url: GET it, no token) while you may still read the slate, the file\'s name, size and pages. Nothing is added to the pages.',
  toolset: EXPORT_TOOLSET,
  kind: 'read',
  scope: 'slates:read',
  // The person too, from Ask Slatebox's Download card ("download as PowerPoint").
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/slates/{shareId}/presentation/export', operationId: 'exportPresentation' } },
  input: {
    type: 'object',
    properties: { shareId: shareIdInput, format: { type: 'string', enum: DECK_FORMATS, default: 'pdf', description: 'pdf, or pptx (PowerPoint, with speaker notes).' } },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: exportFileOutput,
  load: loadSlateForFile,
  tool: {
    name: 'export_presentation',
    title: 'Export a presentation as PDF or PowerPoint',
    description: 'Export a slate\'s presentation (its slides) as a PDF or a PowerPoint file with speaker notes, one page or slide per step, to send to people without Slatebox. Returns a download link good for 15 minutes.',
  },
  async handler(principal, input, { deps, resource: slate, access }) {
    const format = input.format ?? 'pdf'
    // The deck the browser's Download presentation takes: the newest one with steps.
    const row = await playedDeckOf(deps, slate.shareId, principal, slate, { withSteps: true })
    const made = await runExport(principal, deps, (deadline) => makeDeckFile(principal, deps, slate, row, format, deadline), { slate, pages: row?.viewpoints?.length })
    try {
      return await deliverExport(principal, deps, slate, made, format, access?.cameBy)
    } catch (error) {
      throw exportProblem(error)
    }
  },
})

export default [presentationsCreate, presentationsCreateForSlate, presentationsGet, presentationsSetStyle, presentationsCoach, presentationsSetNotes, presentationsExport]
