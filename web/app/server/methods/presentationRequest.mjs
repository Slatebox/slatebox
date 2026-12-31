// What presentations.analyze does with a request before and around the AI, kept pure so it can be
// tested: the presenter's layout is cut down to what a plan needs and capped (the server's work
// and the prompt's size stay bounded, whatever a caller sends), the prompt is built from that,
// its cost is estimated before it is sent, and a plan the AI could not make is a failure the
// meter gives back, with the grouped automatic plan in its place.
import buildFallbackPresentation from '../../imports/ui/components/presentations/buildFallbackPresentation.mjs'
import {
  isTrivialLayout, normalizePresentationPlan, planFailureReason, planHints, PLAN_VERSION,
} from '../../imports/ui/components/presentations/presentationPlan.mjs'
import { changedByHand } from '../../imports/api/common/kept-steps.mjs'
import { WORDS_MAX } from '../../imports/api/common/words-limit.mjs'
import { isPictureCredits } from '../../imports/api/common/picture-credit.mjs'
import { refusalOf } from '../metering/refusal-pay.mjs'
import { STEP_LAYOUTS, normalizeDirection, CAPTION_WORDS } from '../../imports/ui/components/presentations/presentationCompose.mjs'
import { STYLES, STYLE_IDS } from '../../imports/ui/components/presentations/presentationStyles.mjs'
import { MASK_NAMES } from '../../imports/ui/components/presentations/presentationPaths.mjs'
import { solidsHere } from '../../imports/api/common/solids/flag.mjs'
import { LIFT_MOVES } from '../../imports/api/common/presentation-lift.mjs'
import { codePromptText, promptRef, promptText } from '../ai-control/prompts/index.mjs'
import { DETAIL_WORDS } from '../../imports/ui/components/presentations/presentationPushIns.mjs'
import { deckWornStyle } from '../../imports/ui/components/presentations/presentationBake.mjs'
import { outWords } from './ai/abort-words.mjs'

/** The most notes a slate may have for the AI to plan it. A larger slate gets the automatic plan. */
export const MAX_PLAN_NOTES = 300
/** The most of a note's text the AI is sent. */
export const MAX_NOTE_TEXT = 140
/** The largest layout payload the server reads (characters of JSON). */
export const MAX_LAYOUT_CHARS = 1_500_000
/** The longest refinement request the AI is sent. */
export const MAX_REFINEMENT_CHARS = 4000
// (what an action takes, which refuses more. What a person says in the chat is as long as a message may be: nothing of it is cut)
export const MAX_SAID_CHARS = WORDS_MAX
/** What the presenter says on a slate with no notes. */
export const EMPTY_SLATE = 'There are no notes on this slate to present yet.'
export const TOO_MANY_NOTES = `This slate has more than ${MAX_PLAN_NOTES} notes, too many for Slatebox to plan.`
/**
 * The most tokens a plan comes back as: the estimate's output, and the request's cap (a plan is
 * segments of note ids and short narratives; it never needs more).
 */
export const PLAN_OUTPUT_TOKENS = 4000
/**
 * How long the server waits for a plan, every attempt included. Past it the person keeps the
 * local plan, the meter gives the plan back, and nothing more is sent (the presenter waits a
 * little longer, PLAN_TIMEOUT_MS in PresentSlate, so the server's answer reaches it).
 */
export const PLAN_TIME_LIMIT_MS = 30_000
/**
 * When the presentation part's binding names a fallback model (AI control), the fallback is started beside a plan
 * that has not answered by then, and the first usable plan wins (req.js hedged). 12 s: the fallback the owner chose
 * (Gemini 4 Neon at low effort, 2026-12-03) takes 25-50 s to plan 20 notes, so it starts early; the part's own
 * model (Muse Ember) usually answers well before it, and then the fallback is cancelled.
 */
export const PLAN_HEDGE_MS = 12_000
/**
 * How long the server waits for a plan while a fallback is racing (started at PLAN_HEDGE_MS, or at once when the
 * first model failed): the plan's time goes from PLAN_TIME_LIMIT_MS to this, and only then. The part's own model
 * alone still stops at PLAN_TIME_LIMIT_MS; the presenter waits a little longer than this (PLAN_RACING_TIMEOUT_MS in
 * PresentSlate) and says a second model is being tried once it is past PLAN_TIME_LIMIT_MS.
 */
export const PLAN_RACING_LIMIT_MS = 60_000
export const PLAN_TOO_SLOW = 'Slatebox took too long to plan this slate.'

const finite = (value) => (Number.isFinite(Number(value)) ? Number(value) : null)
const round = (value) => Math.round(value * 10) / 10

function cleanMetrics(metrics) {
  const bbox = metrics?.bbox
  const parts = bbox && [bbox.x, bbox.y, bbox.width, bbox.height].map(finite)
  return {
    rotation: finite(metrics?.rotation) ?? 0,
    bbox: parts && parts.every((part) => part !== null)
      ? { x: round(parts[0]), y: round(parts[1]), width: round(parts[2]), height: round(parts[3]) }
      : null,
  }
}

/**
 * The presenter's layout ({ nodes: [{ nodeId, description, metrics, childrenNodes }] }, as JSON or
 * an object), cut down to what a plan needs: each note once, its text shortened, its box, its
 * connections. Walked with a stack, so a deep chain cannot exhaust the server's stack, and
 * stopped past MAX_PLAN_NOTES. → { layout, count, tooMany } (layout null when there is nothing
 * to plan with: too many notes, a payload too large, bad JSON).
 */
export function sanitizeLayout(raw) {
  let data = raw
  if (typeof raw === 'string') {
    if (raw.length > MAX_LAYOUT_CHARS) return { layout: null, count: 0, tooMany: true }
    try {
      data = JSON.parse(raw)
    } catch {
      return { layout: null, count: 0, tooMany: false }
    }
  }
  if (!data || !Array.isArray(data.nodes)) return { layout: null, count: 0, tooMany: false }
  const seen = new Set()
  const root = { childrenNodes: [] }
  const stack = [...data.nodes].reverse().map((node) => ({ node, into: root.childrenNodes }))
  while (stack.length) {
    const { node, into } = stack.pop()
    if (!node || typeof node !== 'object' || node.nodeId == null || typeof node.nodeId === 'object') continue
    const id = String(node.nodeId).slice(0, 120)
    if (seen.has(id) || isPictureCredits(id)) continue
    seen.add(id)
    if (seen.size > MAX_PLAN_NOTES) return { layout: null, count: seen.size, tooMany: true }
    const kept = {
      nodeId: id,
      description: typeof node.description === 'string' ? node.description.slice(0, MAX_NOTE_TEXT) : '',
      metrics: cleanMetrics(node.metrics),
      childrenNodes: [],
    }
    into.push(kept)
    const kids = Array.isArray(node.childrenNodes) ? node.childrenNodes : []
    for (let i = kids.length - 1; i >= 0; i -= 1) stack.push({ node: kids[i], into: kept.childrenNodes })
  }
  return { layout: { nodes: root.childrenNodes }, count: seen.size, tooMany: false }
}

const NARRATIVE_WORDS = 15
// Speaker notes are drafted with the plan, short, so the plan stays inside PLAN_OUTPUT_TOKENS.
const NOTES_WORDS = 25
const REPLY_WORDS = 25

// The planning instructions are prompts an administrator can edit (server/ai-control/prompts/
// presentation.mjs): how to plan segments, how to art-direct the deck, and one system prompt per kind
// of slate. The style list, layouts, masks and word limits are the code's own, passed as values.
const STYLE_GUIDE = STYLE_IDS.map((id) => `${id} (${STYLES[id].blurb})`).join('; ')
// Art direction: the deck is played on the live canvas in a style, with Prezi-style camera moves.
// The AI chooses the style, the layout of each step, the words and the pictures; the composer
// places everything in free canvas space (the AI never does geometry).
/** The code's values for the two parts of the planning instructions (for test runs, AI control). */
export const PLAN_PART_VALUES = Object.freeze({
  segments: Object.freeze({ narrativeWords: NARRATIVE_WORDS, detailWords: DETAIL_WORDS }),
  art: Object.freeze({ styleGuide: STYLE_GUIDE, stepLayouts: STEP_LAYOUTS.join(', '), captionWords: CAPTION_WORDS, masks: MASK_NAMES.join(', ') }),
})
const systemParts = () => ({
  segments: promptText('presentation.segments', PLAN_PART_VALUES.segments),
  art: promptText('presentation.art', PLAN_PART_VALUES.art),
})
// The prompts a plan's system text is made of, as `id@v<n>`: kept with the conversation so a
// refinement can say which versions its plan was made with.
const systemRefOf = (id) => ({ system: promptRef(id), segments: promptRef('presentation.segments'), art: promptRef('presentation.art'), ...(solidsHere() && { depth: promptRef('presentation.depth') }) })

// The intentions a slate can be made for. Each plans segments; they differ in how the published
// deck plays and in the tone asked for.
const INTENTIONS = {
  dynamic: {
    // the id of its system prompt
    prompt: 'presentation.system.dynamic',
    showNarrative: false,
    hideMenuOnPublish: true,
    autoplayOnPublish: true,
  },
  slideDeck: {
    prompt: 'presentation.system.slides',
    showNarrative: false,
    hideMenuOnPublish: true,
    autoplayOnPublish: true,
  },
}
const TEMPLATE_PROMPT = 'presentation.system.template'
const ART_PROMPT = 'presentation.system'
/** The planning instructions; where 3D is on, with which steps may rise into it. */
const systemText = (id) => `${promptText(id, systemParts())}${solidsHere() ? ` ${promptText('presentation.depth')}` : ''}`

// The descriptions that steer picture search and generation, and the tool's own, are prompts
// (tool.create-presentation*): planFunctions(text) builds the tool with the published ones.
/** The moves a planner may ask for: notes do not stand on their edge yet. */
const PLANNED_MOVES = LIFT_MOVES.filter((move) => move !== 'stand')

const imageSchemaWith = (text) => ({
  type: 'object',
  description: 'A picture for this step: searched for, else generated, else drawn from the style',
  properties: {
    query: { type: 'string', description: text('tool.create-presentation.image-query') },
    prompt: { type: 'string', description: text('tool.create-presentation.image-prompt') },
    why: { type: 'string', description: text('tool.create-presentation.image-why') },
    mask: { type: 'string', enum: MASK_NAMES },
  },
  required: ['query', 'why'],
})

/**
 * The function the AI answers with: the plan's segments and the words for its opening and closing
 * overviews (the server adds their notes: the AI never lists every note twice). text(id) gives a
 * prompt's text: the published one for a request (planFunctions()), the built-in for PLAN_FUNCTIONS.
 * refining: somebody asked for a change, so it also says whether this plan makes it, in one sentence to them (presentationReply.mjs).
 * pointed: it is told which step is on the screen, so it says which steps their words mean (presentationHold.mjs).
 * renewed: the slate has changed, so there is always something to change, and only the sentence is asked for.
 */
export function planFunctions(text = promptText, { solids = solidsHere(), wish = null, refining = false, renewed = false, pointed = false } = {}) {
  // (wish: the one question about the person's words on pictures, deck-pictures-asked.mjs pictureWishField; null asks nothing)
  const imageSchema = imageSchemaWith(text)
  return [
  {
    name: 'createPresentation',
    description: text('tool.create-presentation'),
    parameters: {
      type: 'object',
      properties: {
        ...(refining && !renewed && { changes: { type: 'boolean', description: text('tool.create-presentation.changes') } }),
        ...(pointed && { about: { type: 'array', items: { type: 'integer' }, description: text('tool.create-presentation.about') }, takenOut: { type: 'array', items: { type: 'integer' }, description: text('tool.create-presentation.removed') }, added: { type: 'integer', description: text('tool.create-presentation.added') } }),
        name: { type: 'string', description: 'A creative 5 words or less name for this presentation' },
        description: { type: 'string', description: 'Describe this presentation in 15 words or less' },
        opening: { type: 'string', description: `The opening narrative over the whole slate, ${NARRATIVE_WORDS} words or less` },
        segments: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              nodeIds: { type: 'array', description: 'The ids of the notes this segment frames together', items: { type: 'string' } },
              narrative: { type: 'string', description: `The caption: what this segment means, ${CAPTION_WORDS} words or less` },
              duration: { type: 'number', description: 'How long the segment is shown, in milliseconds' },
              layout: { type: 'string', enum: STEP_LAYOUTS, description: 'How the camera and stage show this segment' },
              kicker: { type: 'string', description: 'A short label over the caption, like "01 · Free and open"' },
              speakerNotes: { type: 'string', description: `Speaker notes: what the presenter says here, never shown to the audience, ${NOTES_WORDS} words or less` },
              headline: { type: 'string', description: 'Big words placed beside the notes, 6 words or less' },
              headlines: { type: 'array', items: { type: 'string' }, description: 'compare: the two sides\' headings' },
              number: { type: 'string', description: 'bigNumber: the number, as written on the slate' },
              numberLabel: { type: 'string', description: 'bigNumber: what the number counts' },
              quote: { type: 'string', description: 'quote: a note\'s own words' },
              detailLine: { type: 'string', description: `focus: the detail the camera reveals beside its one note, ${DETAIL_WORDS} words or less` },
              detail: {
                type: 'object',
                description: 'dive: a tiny sticker the camera zooms deep into',
                properties: { label: { type: 'string' }, fine: { type: 'string' }, caption: { type: 'string' } },
              },
              image: imageSchema,
              images: { type: 'array', items: imageSchema, description: 'sweep: one picture per group' },
              roll: { type: 'number', description: 'Camera roll in degrees, -12 to 12; 0 for level' },
              ...(solids && { lift: {
                type: 'object',
                description: 'Only where depth explains something: this step rises into 3D. Left out, it plays flat.',
                properties: {
                  move: { type: 'string', enum: PLANNED_MOVES, description: 'follow: light runs along connected notes; layers: frames come apart; hold: one part is lifted out; rise: a group seen as a place' },
                  why: { type: 'string', description: 'What depth shows here that the flat slate cannot, 10 words or less' },
                },
                required: ['move', 'why'],
              } }),
            },
            required: ['nodeIds', 'narrative', 'duration', 'layout'],
          },
        },
        closing: { type: 'string', description: `The closing narrative over the whole slate, ${NARRATIVE_WORDS} words or less` },
        openingNotes: { type: 'string', description: `Speaker notes for the opening, ${NOTES_WORDS} words or less` },
        closingNotes: { type: 'string', description: `Speaker notes for the closing, ${NOTES_WORDS} words or less` },
        style: { type: 'string', enum: STYLE_IDS, description: 'The style that fits this slate' },
        title: { type: 'string', description: 'The title card, 8 words or less' },
        kicker: { type: 'string', description: 'A kicker over the title, 5 words or less' },
        subtitle: { type: 'string', description: 'One line under the title, 14 words or less' },
        cta: { type: 'string', description: 'The call to action on the finale, 4 words or less' },
        cover: imageSchema,
        ...(wish && { pictureWish: wish }),
        ...(refining && { reply: { type: 'string', description: `${text('tool.create-presentation.reply')}, ${REPLY_WORDS} words or less` } }),
        ...(refining && !renewed && {
          nothing: { type: 'string', description: 'The sentence "Nothing was changed." in the language they wrote in' },
          changedSteps: { type: 'string', description: 'The words "Changed steps" in the language they wrote in, without a number' },
          ...(pointed && {
            gone: { type: 'string', description: 'The words "Taken out: step" in the language they wrote in, without a number' },
            goneMany: { type: 'string', description: 'The words "Taken out: N steps, among them" in the language they wrote in, with the letter N in the place of the number' },
            kept: { type: 'string', description: 'The word "Kept" in the language they wrote in, as in "Kept: Costs"' },
          }),
        }),
      },
      required: ['name', 'description', 'opening', 'segments', 'closing', 'style', 'title', ...(refining && !renewed ? ['changes'] : []), ...(pointed ? ['about', 'takenOut', 'added'] : []), ...(refining ? ['reply'] : []), ...(refining && !renewed ? ['nothing', 'changedSteps', ...(pointed ? ['gone', 'goneMany', 'kept'] : [])] : [])],
    },
  },
  ]
}
/** The tool with its built-in descriptions (version 0). */
export const PLAN_FUNCTIONS = planFunctions(codePromptText, { solids: false })

/**
 * The slate as the AI reads it, compact: each note as [id, text, x, y, width, height] (and its
 * rotation when it has one), whole numbers from the slate's top left, and the connections as
 * [from, to] pairs. No key names, no nesting, no SVG. → { notes, links }
 */
export function compactSlate(layout) {
  const notes = []
  const links = []
  const stack = [...(layout?.nodes || [])].reverse().map((node) => ({ node, parent: null }))
  const seen = new Set()
  while (stack.length) {
    const { node, parent } = stack.pop()
    const id = node?.nodeId == null ? null : String(node.nodeId)
    if (id !== null && parent) links.push([parent, id])
    if (id !== null && !seen.has(id)) {
      seen.add(id)
      const box = node.metrics?.bbox || {}
      const rotation = Math.round(Number(node.metrics?.rotation) || 0) % 360
      notes.push([id, String(node.description || '').trim(), ...[box.x, box.y, box.width, box.height].map((value) => Math.round(Number(value) || 0)), ...(rotation ? [rotation] : [])])
      const kids = node.childrenNodes || []
      for (let i = kids.length - 1; i >= 0; i -= 1) stack.push({ node: kids[i], parent: id })
    }
  }
  const minX = Math.min(0, ...notes.map((note) => note[2]))
  const minY = Math.min(0, ...notes.map((note) => note[3]))
  return { notes: notes.map(([id, text, x, y, ...rest]) => [id, text, x - minX, y - minY, ...rest]), links }
}

/** The slate in words for the AI: the compact notes, connections and suggested groups. */
export function slateValues(layout) {
  const { notes, links } = compactSlate(layout)
  return { notes: JSON.stringify(notes), links: JSON.stringify(links), groups: JSON.stringify(layout ? planHints(layout) : []) }
}
export const slateForPrompt = (layout) => promptText('presentation.slate', slateValues(layout))

/**
 * The prompts for planning this slate. `layout` is the kept layout (sanitizeLayout); the AI is
 * sent that, never the caller's payload. → { system, systemFor({ intentionId, isTemplate }),
 * systemRefFor(same), settingsFor(intentionId), user, withBrief(brief), refinement(message, slateChanged, here) }
 */
export function presentationPrompts({ layout, scenes = [], isTemplate = false }) {
  const systemId = ({ intentionId, isTemplate: template = false } = {}) => (template ? TEMPLATE_PROMPT : INTENTIONS[intentionId]?.prompt ?? ART_PROMPT)
  const user = promptText('presentation.user', {
    slate: slateForPrompt(layout),
    isTemplate: Boolean(isTemplate),
    hasScenes: scenes.length > 0,
    scenes: scenes.map((scene) => scene.nodeIds.join(' + ')).join(', then '),
  })
  return {
    system: systemText(ART_PROMPT),
    systemFor: (args) => systemText(systemId(args)),
    systemRefFor: (args) => systemRefOf(systemId(args)),
    settingsFor: (intentionId) => INTENTIONS[intentionId] ?? {},
    user,
    // the presenter's own words, as a JSON string inside the request
    withBrief: (brief) => promptText('presentation.brief', { request: user, brief: JSON.stringify(brief) }),
    // here: the step on the screen as they said it (presentationReply.mjs stepOnScreen), or null
    refinement: (message, slateChanged = false, here = null) => promptText('presentation.refine', { message: String(message), slateChanged: Boolean(slateChanged), ...(slateChanged && { slate: slateForPrompt(layout) }), onStep: Boolean(here), ...(here && { here }) }),
  }
}

/**
 * What a plan request may cost, in micro-dollars, before it is sent: its prompt (`chars`
 * characters, about three to a token) and a full plan back, at the dearest of `prices` (the
 * feature's model and its fallback: { inPerMillion, outPerMillion }, which are micro-dollars per
 * token).
 */
export function planEstimateMicros(chars, prices) {
  const tokensIn = Math.ceil(Math.max(0, chars) / 3)
  return Math.max(...prices.map((price) => Math.ceil(tokensIn * price.inPerMillion + PLAN_OUTPUT_TOKENS * price.outPerMillion)))
}

/**
 * The models a plan request is priced at: the one that will serve it. `chosen` is the route this
 * person gets for presentations (ai-settings-core.mjs resolveFor: the part's model in Admin → AI
 * control, or their own connection). A route that names no model (it cannot be used; req.js says
 * why) is priced at the dearest known rate.
 */
export function planModels({ chosen = null } = {}) {
  const model = chosen?.connection?.model
  return [typeof model === 'string' && model.trim() ? model : null]
}

/**
 * promise({ extend }) within `ms`, else PLAN_TOO_SLOW. extend(total) moves the limit to `total` ms from the start
 * (never earlier than `ms`). → { result, extend }
 */
function withinTime(promise, ms) {
  let timer
  let reject
  const started = Date.now()
  const late = new Promise((_, no) => { reject = no; timer = setTimeout(() => no(new Error(PLAN_TOO_SLOW)), ms) })
  const extend = (total) => {
    clearTimeout(timer)
    timer = setTimeout(() => reject(new Error(PLAN_TOO_SLOW)), Math.max(0, started + Math.max(ms, total) - Date.now()))
  }
  return { result: Promise.race([Promise.resolve().then(() => promise({ extend })), late]).finally(() => clearTimeout(timer)), extend }
}

/**
 * The AI's answer as viewpoints: its segments between an overview with its opening words and one
 * with its closing words (the notes of both are the whole slate, added here). An answer in the
 * earlier shape (viewpoints, overviews included) is taken as it is.
 */
export function answerViewpoints(raw, layout) {
  if (!Array.isArray(raw?.segments)) return Array.isArray(raw?.viewpoints) ? raw.viewpoints : []
  const all = []
  const visit = (nodes) => (nodes || []).forEach((node) => { all.push(String(node.nodeId)); visit(node.childrenNodes) })
  visit(layout?.nodes)
  return [
    { nodeIds: all, narrative: String(raw.opening ?? ''), duration: 4000 },
    ...raw.segments,
    { nodeIds: all, narrative: String(raw.closing ?? ''), duration: 3500 },
  ]
}

// A plan the meter refused: its code and the pay sheet's action, so the banner can offer it.
function refusalFields(error) {
  const refusal = refusalOf(error)
  return refusal ? { code: refusal.code, pay: refusal.pay } : {}
}

/**
 * Plan with the AI. `run(fn)` runs the counted request (runAIAction); `request({ deadline, racingDeadline, onRacing })`
 * sends it, and stops trying at `deadline`; a fallback model it starts (req.js) may run to `racingDeadline`, and
 * calls `onRacing()` when it starts, which moves the plan's limit from `timeLimitMs` to `racingLimitMs`. The provider failing, aborting, taking longer than
 * `timeLimitMs`, or answering with no segment on the slate is a failure inside `run`, so the
 * meter gives the plan back; the person then gets the grouped automatic plan and the reason (a
 * refusal by the meter is said the same way). A refinement that fails is an error. A slate of
 * one or two notes is planned locally without a model request (`trivial`), and
 * nothing is sent or counted. Of a refinement, `same(plan)` says whether the plan is the one there is already: then, and where
 * the agent says itself that it changes nothing, there is no plan, only why: { unchanged: true, raw, cannot }.
 * renewed: the slate has changed since, so its plan is always taken, the same or not: the presentation shows the slate as it is now.
 * → { plan: { name?, description?, viewpoints }, automatic, trivial?, reason?, response?, toolUse? }
 */
export async function planWithAI({ run, request, layout, name = '', scenes = [], refining = false, typed = refining, renewed = false, same = null, timeLimitMs = PLAN_TIME_LIMIT_MS, racingLimitMs = PLAN_RACING_LIMIT_MS }) {
  if (!refining && layout && isTrivialLayout(layout)) {
    return { plan: buildFallbackPresentation(layout, name, { scenes }), automatic: true, trivial: true, reason: '' }
  }
  try {
    return await run(async () => {
      const started = Date.now()
      const racing = Math.max(timeLimitMs, racingLimitMs)
      let extendTo = null
      const timed = withinTime(async ({ extend }) => {
        extendTo = extend
        return request({ deadline: started + timeLimitMs, racingDeadline: started + racing, onRacing: () => extendTo?.(racing) })
      }, timeLimitMs)
      const response = await timed.result
      if (!response || response.abort) throw new Error(outWords(response, { words: typed }) || planFailureReason(response))
      const toolUse = response?.json?.content?.find?.((part) => part.type === 'tool_use')
      const raw = toolUse?.input || response?.json
      if (refining && !renewed && raw?.changes === false) return { unchanged: true, raw, cannot: true }
      const known = new Set()
      if (layout) {
        const visit = (nodes) => (nodes || []).forEach((node) => { known.add(String(node.nodeId)); visit(node.childrenNodes) })
        visit(layout.nodes)
      }
      const answered = [raw?.segments, raw?.viewpoints].find(Array.isArray) || []
      const onSlate = answered.some((viewpoint) => [viewpoint?.nodeIds ?? []].flat().some((id) => known.has(String(id))))
      if (!onSlate) throw new Error('The provider returned no viewpoints.')
      const plan = { ...raw, ...normalizePresentationPlan({ ...raw, viewpoints: answerViewpoints(raw, layout) }, layout, { name, scenes }) }
      if (!plan.viewpoints?.length) throw new Error('The provider returned no viewpoints.')
      // The AI's art direction, made safe (a plan in the older shape is directed from its segments).
      plan.direction = normalizeDirection(raw, layout, { name })
      if (refining && !renewed && await same?.(plan)) return { unchanged: true, raw, cannot: false }
      return { plan, automatic: false, response, toolUse }
    })
  } catch (error) {
    if (refining) throw error
    return { plan: buildFallbackPresentation(layout, name, { scenes }), automatic: true, reason: planFailureReason(error), ...refusalFields(error) }
  }
}

const inFlight = new Map()
/** One plan at a time per key (a person on a slate): a second press while it runs gets the same result. */
export function singleFlight(key, fn) {
  if (inFlight.has(key)) return inFlight.get(key)
  const running = Promise.resolve().then(fn).finally(() => inFlight.delete(key))
  inFlight.set(key, running)
  return running
}

/**
 * Present's plan for a person on a slate (presentations.analyze, unblocked: calls on the same connection run beside
 * it). A second press while a plan runs gets the same result; a refinement never shares a plain plan (it would answer
 * without the change asked for): each kind waits for the other one running to settle, then makes its own, so two
 * plans never pick the same next version.
 */
export function planFlight(key, fn, { refining = false } = {}) {
  const own = refining ? `${key}:refine` : key
  const other = inFlight.get(refining ? key : `${key}:refine`)
  return singleFlight(own, async () => {
    if (other) await other.catch(() => {})
    return fn()
  })
}

/**
 * The deck a new automatic plan replaces in place (the person's latest, when it is an automatic
 * one nobody published, edited or dressed), so presses while the AI is unavailable do not add versions.
 * A deck worn in a style somebody chose (its own baked style) is theirs: a new plan is a new version
 * beside it, so the style they wore is never swapped for one Slatebox only suggests.
 */
export function reusableDeck(deck) {
  if (!deck?.automatic || deck.isPublished || changedByHand(deck) || deckWornStyle(deck)) return null
  return deck
}

export { PLAN_VERSION }
