// Presentation quality bar (agent-made decks): the checklist a deck is held to, every check at once, each failing item
// with a plain fix hint, and coaching the person can keep or discard. Modeled on learn/course-quality.mjs. Pure: no
// Meteor, no database, no network.
//
// The owner's rule (presentations must be striking): never a plain diagram with a caption under it, step after step.
// A deck is a Prezi-style flight over a styled slate: varied layouts, a camera that pushes in, pulls back and pans,
// a title and an ending, and few words on any one step. The slate IS the presentation.
//
// The bar coaches, it never refuses: a deck that misses it is still made, saved and playable. The composer gets one
// automatic recompose with the failures as feedback (autoFixDirection, presentationCompose.mjs deckRecord); whatever
// still fails becomes coaching in Ask Slatebox ("Make step 4 a spotlight?", Keep or Discard), and the MCP/exec
// results carry the checklist (checklistOf) so outside agents can improve their own decks.
//
// presentationQuality({ deck | steps, style, notes, stageNotes }) →
//   { ok, items: [{ id, label, pass, severity: 'coach', detail?, fixHint?, steps? }], coaching: [suggestion], moves }
// A suggestion: { id, item, step (from 1: for agents, 0 is the whole deck), index, ask, change: { kind, ... }, auto }.
import { withoutTags } from './mermaid/text-scan.mjs'
import { STYLE_IDS, STYLES } from '../../ui/components/presentations/presentationStyles.mjs'
import { liftedStep } from './presentation-lift.mjs'

export const PRESENTATION_QUALITY_VERSION = 1
export const QUALITY_BAR = Object.freeze({
  /** The most steps of one layout in a row (the composer's own rule: never one layout three times running). */
  runMax: 2,
  /** The most words a step shows (kicker, caption, headline, quote, number label, detail line together). */
  wordBudget: 30,
  /** A step frames "the whole diagram" when it frames at least this share of the slate's notes. */
  wholeShare: 0.9,
})
/** The camera moves that are not a cut. */
export const CAMERA_MOVES = Object.freeze(['push-in', 'pull-back', 'pan'])
/** The layouts that open a deck and close it (presentationCompose.mjs LAYOUTS). */
export const TITLE_LAYOUTS = Object.freeze(['title', 'cover'])
export const END_LAYOUTS = Object.freeze(['finale'])
/** A journey deck (deck version 5, library-decks/kit.mjs) closes on one of these reasons. */
const END_REASONS = Object.freeze(['arrive', 'connect'])
/**
 * Stage notes that are only words over a step (a caption bar, a kicker, a headline: big words are still a caption),
 * never art of the step's own.
 */
const CAPTION_KINDS = new Set(['caption', 'kicker', 'bar', 'scrim', 'rule', 'attribution', 'label', 'deco', 'headline', 'heading', 'subtitle'])
/** A step's own art, carried on the step itself (a direction's or a composed deck's fields). */
const ART_FIELDS = ['quote', 'number', 'image', 'images', 'detail', 'detailLine']

/** The layouts a step may take instead, as a person reads them (Ask Slatebox's coaching words). */
export const LAYOUT_WORDS = Object.freeze({
  focus: 'a spotlight', hero: 'a hero shot', treeBuild: 'a build-up', split: 'a split screen', dive: 'a deep dive',
  sweep: 'a sweep', group: 'a group shot', trace: 'a trace', compare: 'a side-by-side', bigNumber: 'a big number', quote: 'a quote',
})
const RELAYOUTS = Object.freeze(['hero', 'treeBuild', 'split', 'dive', 'sweep', 'group'])
const COACHING_ORDER = Object.freeze(['no-caption-walkthrough', 'camera-move', 'style', 'title-step', 'end-step', 'layout-variety', 'word-budget'])

const plain = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const text = (value) => (typeof value === 'string' ? value : '')
const wordList = (value) => withoutTags(text(value)).replace(/&nbsp;/g, ' ').trim().split(/\s+/).filter(Boolean)
const idsOf = (list) => [list ?? []].flat().filter((id) => typeof id === 'string' || typeof id === 'number').map(String)
const styleIdOf = (style) => (typeof style === 'string' ? style : plain(style) && typeof style.id === 'string' ? style.id : '')

/** Every word a step shows. */
export function stepWords(step) {
  if (!plain(step)) return 0
  const said = [step.kicker, step.narrative ?? step.caption, step.headline, step.quote, step.numberLabel, step.focus || step.layout === 'focus' ? '' : step.detailLine]
  const headlines = Array.isArray(step.headlines) ? step.headlines : []
  return [...said, ...headlines].reduce((n, value) => n + wordList(value).length, 0)
}

/** The ids a step's camera frames: its camera frame where it names one, else its notes. */
const framedIds = (step) => {
  const frame = idsOf(step?.camera?.frame)
  return frame.length ? frame : idsOf(step?.nodeIds)
}
const boxOf = (step) => {
  const box = step?.box
  return box && [box.x, box.y, box.width, box.height].every(Number.isFinite) && box.width > 0 && box.height > 0 ? box : null
}
const sameSet = (a, b) => a.size === b.size && [...a].every((id) => b.has(id))
const within = (a, b) => [...a].every((id) => b.has(id))

/**
 * The camera move into a step from the one before: 'open' (the first step), 'cut', 'hold' (the same frame again),
 * 'push-in', 'pull-back', 'pan', or 'lift' (the step rises into 3D).
 */
export function cameraMoveOf(prev, step, index = 1) {
  if (!plain(step)) return 'hold'
  if (index === 0 || !plain(prev)) return 'open'
  if (step.camera?.cut === true || step.transition === 'cut' || step.move === 'cut') return 'cut'
  // the camera leans into the slate: a move, in the same frame too
  if (liftedStep(step)) return 'lift'
  if (step.move === 'push' || step.move === 'zoom') return 'push-in'
  if (step.move === 'pull' || step.move === 'overview') return 'pull-back'
  if (step.move === 'pan') return 'pan'
  if (step.move === 'hold') return 'hold'
  const a = boxOf(prev)
  const b = boxOf(step)
  if (a && b) {
    const ratio = (b.width * b.height) / (a.width * a.height)
    if (ratio < 0.8) return 'push-in'
    if (ratio > 1.25) return 'pull-back'
    const moved = Math.hypot(b.x + b.width / 2 - (a.x + a.width / 2), b.y + b.height / 2 - (a.y + a.height / 2))
    return moved > Math.max(a.width, a.height) * 0.1 ? 'pan' : 'hold'
  }
  const from = new Set(framedIds(prev))
  const to = new Set(framedIds(step))
  if (!to.size || !from.size) return 'hold'
  if (sameSet(from, to)) return 'hold'
  if (step.focus || step.deep || step.layout === 'focus') return 'push-in'
  if (within(to, from)) return 'push-in'
  if (within(from, to)) return 'pull-back'
  return 'pan'
}

/** What a step is "shaped" as, for layout variety: its layout, or a journey deck's camera move on a plain group step. */
export const layoutKeyOf = (step) => {
  const layout = text(step?.layout) || 'group'
  return layout === 'group' && typeof step?.move === 'string' && step.move ? `move:${step.move}` : layout
}

// A journey deck (version 5) opens on its establishing overview of the drawn board, whose title card is a real note.
const isTitle = (step, index = 0) => TITLE_LAYOUTS.includes(step?.layout) || step?.title === true || (index === 0 && step?.move === 'overview')
const isEnd = (step) => END_LAYOUTS.includes(step?.layout) || (typeof step?.move === 'string' && END_REASONS.includes(step?.reason))

/** The deck's steps: a deck ({ steps }), a saved row ({ deck | viewpoints }) or a list of steps. */
function stepsOf(input) {
  if (Array.isArray(input.steps)) return input.steps.filter(plain)
  if (Array.isArray(input.deck?.steps)) return input.deck.steps.filter(plain)
  if (Array.isArray(input.viewpoints)) return input.viewpoints.filter(plain)
  return []
}

/**
 * The checklist over a deck. input:
 *   deck | steps | viewpoints  the deck's steps (a composed deck, a baked version 5 deck, or a plan's viewpoints)
 *   style                      the style it plays in (a row's style, else the deck's)
 *   slateStyle                 the style the slate wears, if any (its options.style)
 *   notes                      how many notes the slate has (else the most any step names)
 *   stageNotes                 a composed deck's stage notes (with `steps`: where each shows), else the deck's own
 */
export function presentationQuality(input = {}) {
  const source = plain(input) ? input : {}
  const steps = stepsOf(source)
  const bar = { ...QUALITY_BAR, ...(plain(source.bar) ? source.bar : {}) }
  const stage = Array.isArray(source.stageNotes) ? source.stageNotes : Array.isArray(source.deck?.stageNotes) ? source.deck.stageNotes : []
  const total = Number.isFinite(source.notes) && source.notes > 0 ? source.notes : Math.max(0, ...steps.map((step) => idsOf(step.nodeIds).length))
  const items = []
  const coaching = []
  const item = (id, label, pass, extra = {}) => items.push({ id, label, pass: Boolean(pass), severity: 'coach', ...extra })
  const n = (index) => index + 1
  // in words a step is what the presenter's bar calls it: its index, and 0 is the opening
  const called = (index) => (index ? `step ${index}` : 'the opening')
  const calledAll = (list) => {
    const rest = list.filter(Boolean), numbers = rest.length && `step${rest.length === 1 ? '' : 's'} ${rest.join(', ')}`
    const words = [rest.length < list.length && 'the opening', numbers].filter(Boolean).join(' and ')
    return words[0].toUpperCase() + words.slice(1)
  }
  const suggest = (suggestion) => {
    if (coaching.some((entry) => entry.id === suggestion.id)) return
    const { change, index } = suggestion
    // which of the steps of this layout on these notes it is about (0 for the first), for directionStepFor
    const nth = change.nodeIds && steps[index] ? { nth: steps.slice(0, index).filter((step) => alike(step, steps[index])).length } : {}
    coaching.push({ ...suggestion, change: { ...change, ...nth } })
  }
  const leadOf = (step) => idsOf(step.nodeIds)[0] || null
  // What each step will be once the suggestions so far are kept (so two suggestions never make a run between them).
  const planned = new Map()
  const layoutAt = (i) => planned.get(i) ?? steps[i]?.layout
  const runOf = (i, layout) => (layoutAt(i - 1) === layout && (layoutAt(i - 2) === layout || layoutAt(i + 1) === layout)) || (layoutAt(i + 1) === layout && layoutAt(i + 2) === layout)
  // The push-ins beside a step come close to its key notes: a hero shot of those is the step without the wide frame.
  const keyNotesNear = (index) => {
    const keys = []
    for (let i = index + 1; steps[i]?.layout === 'focus'; i += 1) keys.push(...idsOf(steps[i].nodeIds))
    for (let i = index - 1; i >= 0 && steps[i]?.layout === 'focus'; i -= 1) keys.push(...idsOf(steps[i].nodeIds))
    return [...new Set(keys)]
  }
  const spotlight = (index, itemId, auto = true) => {
    const step = steps[index]
    const noteId = leadOf(step)
    if (!noteId) return
    const ids = idsOf(step.nodeIds)
    if (runOf(index, 'focus') && ids.length > 1) {
      // a spotlight here would make three in a row: a hero shot of the few notes this step is about instead
      const keep = (keyNotesNear(index).filter((id) => ids.includes(id)).slice(0, 4))
      const notes = keep.length ? keep : ids.slice(0, 3)
      const layout = runOf(index, 'hero') ? 'treeBuild' : 'hero'
      planned.set(index, layout)
      suggest({ id: `narrow:${index}`, item: itemId, step: n(index), index, ask: `Make ${called(index)} ${LAYOUT_WORDS[layout]} of ${notes.length === 1 ? 'one note' : `${notes.length} notes`}?`, change: { kind: 'narrow', nodeIds: ids, keep: notes, layout, from: step.layout || 'group' }, auto })
      return
    }
    planned.set(index, 'focus')
    suggest({ id: `spotlight:${index}`, item: itemId, step: n(index), index, ask: `Make ${called(index)} a spotlight?`, change: { kind: 'spotlight', nodeIds: ids, noteId, from: step.layout || 'group' }, auto })
  }

  // 1. Layout variety: at most runMax of one layout in a row.
  const runs = []
  let start = 0
  for (let i = 1; i <= steps.length; i += 1) {
    if (i < steps.length && layoutKeyOf(steps[i]) === layoutKeyOf(steps[start])) continue
    if (i - start > bar.runMax) runs.push({ start, end: i - 1, key: layoutKeyOf(steps[start]) })
    start = i
  }
  item('layout-variety', `At most ${bar.runMax} steps of one layout in a row`, runs.length === 0, {
    ...(runs.length && {
      detail: runs.map((run) => `${run.start ? 'Steps' : 'The opening to step'} ${run.start ? `${run.start} to ` : ''}${run.end} are all ${run.key.replace(/^move:/, '')}.`).join(' '),
      fixHint: 'Change the middle of each run to another layout: a spotlight, a hero shot, a split screen or a build-up.',
      steps: runs.flatMap((run) => Array.from({ length: run.end - run.start + 1 }, (_, k) => n(run.start + k))),
    }),
  })
  runs.forEach((run) => {
    for (let i = run.start + bar.runMax; i <= run.end; i += bar.runMax + 1) {
      const step = steps[i]
      const around = new Set([steps[i - 1]?.layout, steps[i + 1]?.layout, step.layout])
      const many = idsOf(step.nodeIds).length >= 3
      const layout = (many ? ['treeBuild', 'split', 'hero', 'sweep', 'dive'] : ['hero', 'split', 'dive', 'treeBuild']).find((candidate) => !around.has(candidate) && RELAYOUTS.includes(candidate)) || 'hero'
      planned.set(i, layout)
      suggest({ id: `relayout:${i}`, item: 'layout-variety', step: n(i), index: i, ask: `Make ${called(i)} ${LAYOUT_WORDS[layout]}?`, change: { kind: 'relayout', nodeIds: idsOf(step.nodeIds), layout, from: step.layout || 'group' }, auto: true })
    }
  })

  // 2. At least one camera move that is not a cut.
  const moves = steps.map((step, index) => cameraMoveOf(steps[index - 1], step, index))
  const moving = moves.filter((move) => CAMERA_MOVES.includes(move))
  item('camera-move', 'At least one camera move that is not a cut (a push-in, a pull-back or a pan)', moving.length > 0, {
    ...(!moving.length && { detail: steps.length > 1 ? 'Every step holds the same frame or cuts to it.' : 'A single step has no camera move.', fixHint: 'Push in on one note: make a middle step a spotlight.' }),
  })
  if (!moving.length) {
    const middle = steps.map((step, index) => ({ step, index })).filter(({ step, index }) => index > 0 && !isTitle(step, index) && !isEnd(step) && idsOf(step.nodeIds).length)
    const pick = middle[Math.floor(middle.length / 2)] || (steps.length && idsOf(steps[0].nodeIds).length ? { index: 0 } : null)
    if (pick) spotlight(pick.index, 'camera-move')
  }

  // 3. A style applied: the slate wears one (or the deck plays in one).
  const styleId = styleIdOf(source.slateStyle) || styleIdOf(source.style) || styleIdOf(source.deck?.style)
  const styled = Boolean(styleId) && STYLE_IDS.includes(styleId)
  item('style', 'The slate wears a style (its background, its notes\' look and its art)', styled, {
    ...(!styled && { detail: styleId ? `"${styleId}" is not a style here.` : 'It plays as plain notes on the slate.', fixHint: `Put a style on it: ${STYLE_IDS.join(', ')}.` }),
  })
  if (!styled) {
    const suggested = STYLE_IDS.includes(source.suggestedStyle) ? source.suggestedStyle : STYLE_IDS[0]
    suggest({ id: `style:${suggested}`, item: 'style', step: 0, index: -1, ask: `Give it the ${STYLES[suggested]?.name || suggested} style?`, change: { kind: 'style', style: suggested }, auto: false })
  }

  // 4. No step that frames the whole diagram with only a caption bar. The wide shot straight after the title is the
  // deck's establishing view (Prezi's "overview"); any other is a plain diagram and a caption.
  const artOn = (index) => stage.some((note) => !note?.deco && !CAPTION_KINDS.has(note?.kind) && (note?.steps === 'all' ? false : Array.isArray(note?.steps) && note.steps.includes(index)))
  const whole = (step) => total >= 3 && idsOf(step.nodeIds).length >= Math.ceil(total * bar.wholeShare)
  const captionOnly = (step, index) => Boolean(wordList(step.narrative ?? step.caption).length || wordList(step.kicker).length)
    && !ART_FIELDS.some((field) => step[field] != null && step[field] !== '' && !(Array.isArray(step[field]) && !step[field].length))
    && !(Array.isArray(step.own) && step.own.length) && !step.deep && !step.focus && step.layout !== 'focus' && !artOn(index)
  const plainWide = []
  steps.forEach((step, index) => {
    if (isTitle(step, index) || (isEnd(step) && index === steps.length - 1)) return
    if (!whole(step) || !captionOnly(step, index)) return
    const establishing = index === 1 && isTitle(steps[0], 0) && !plainWide.length
    if (!establishing) plainWide.push(index)
  })
  item('no-caption-walkthrough', 'No step frames the whole diagram with only a caption bar', plainWide.length === 0, {
    ...(plainWide.length && {
      detail: `${calledAll(plainWide)} show${plainWide.length === 1 ? 's' : ''} the whole diagram with a caption under it.`,
      fixHint: 'Come close instead: a spotlight on the note the caption is about, or the notes it names in a hero shot.',
      steps: plainWide.map(n),
    }),
  })
  plainWide.forEach((index) => spotlight(index, 'no-caption-walkthrough'))

  // 5. A word budget per step.
  const wordy = steps.map((step, index) => ({ index, words: stepWords(step) })).filter((entry) => entry.words > bar.wordBudget)
  item('word-budget', `At most ${bar.wordBudget} words on any step`, wordy.length === 0, {
    ...(wordy.length && {
      detail: wordy.map((entry) => `${entry.index ? `Step ${entry.index}` : 'The opening'} has ${entry.words} words.`).join(' '),
      fixHint: 'Say less on the screen: keep the caption to one line and put the rest in the speaker notes.',
      steps: wordy.map((entry) => n(entry.index)),
    }),
  })
  wordy.forEach(({ index, words }) => {
    const step = steps[index]
    suggest({ id: `trim:${index}`, item: 'word-budget', step: n(index), index, ask: `Cut ${called(index)} to ${bar.wordBudget} words (it has ${words})?`, change: { kind: 'trim', nodeIds: idsOf(step.nodeIds), words: bar.wordBudget, from: step.layout || 'group' }, auto: true })
  })

  // 6. A title step and an end step.
  const opens = steps.length > 0 && isTitle(steps[0], 0)
  const ends = steps.length > 0 && isEnd(steps.at(-1))
  item('title-step', 'Opens on a title step', opens, { ...(!opens && { detail: 'The first step goes straight into the slate.', fixHint: 'Start with a title card: the deck\'s name and what it is about.' }) })
  item('end-step', 'Ends on an end step', ends, { ...(!ends && { detail: 'The last step stops on a caption.', fixHint: 'End on a finale: pull back to the whole slate with what to do next.' }) })
  if (!opens || !ends) {
    suggest({ id: 'compose', item: !opens ? 'title-step' : 'end-step', step: 0, index: -1, ask: !opens && !ends ? 'Give it a title step and an ending?' : !opens ? 'Give it a title step?' : 'Give it an ending?', change: { kind: 'compose' }, auto: false })
  }

  // The ideas that change the most first (Ask Slatebox offers the first few): the plain wide shots, then the camera,
  // the style, the bookends, the layouts and the words; within each, in step order.
  const rank = (entry) => COACHING_ORDER.indexOf(entry.item)
  coaching.sort((a, b) => rank(a) - rank(b) || a.index - b.index)
  return { version: PRESENTATION_QUALITY_VERSION, ok: items.every((entry) => entry.pass), items, coaching, moves }
}

/** The checklist's failing items. */
export const failingItems = (result) => (result?.items || []).filter((entry) => !entry.pass)

/** The failures as feedback for a recompose (and for an outside agent to read): one plain line each. */
export function qualityFeedback(result) {
  return failingItems(result).map((entry) => `${entry.label}: ${entry.detail || 'not met'}${entry.fixHint ? ` ${entry.fixHint}` : ''}`)
}

/** Which of two checklists is better: fewer failing items. */
export const betterQuality = (next, prev) => failingItems(next).length < failingItems(prev).length

const overlap = (a, b) => {
  const A = new Set(a)
  const B = new Set(b)
  if (!A.size || !B.size) return 0
  let shared = 0
  A.forEach((id) => { if (B.has(id)) shared += 1 })
  return shared / (A.size + B.size - shared)
}

/** Whether two steps show the same notes in the same layout. */
const alike = (a, b) => (a?.layout || 'group') === (b?.layout || 'group') && idsOf(a?.nodeIds).length === idsOf(b?.nodeIds).length && overlap(idsOf(a?.nodeIds), idsOf(b?.nodeIds)) === 1

/**
 * The direction step a suggestion is about. Where several have its notes and layout: the same one of them as in the deck
 * (change.nth), for the deck may leave out a push-in that found no room, so places alone do not tell.
 * Else the one naming the most of the same notes, of the same layout where
 * several do, and of those the nearest to where the deck shows it (a composed deck opens on its title, so deck step
 * i is about direction step i - 1). → index or -1.
 */
export function directionStepFor(direction, suggestion) {
  const ids = idsOf(suggestion?.change?.nodeIds)
  const list = Array.isArray(direction?.steps) ? direction.steps : []
  const near = Number.isInteger(suggestion?.index) ? suggestion.index - 1 : 0
  const layout = suggestion?.change?.from
  const like = list.flatMap((step, index) => (alike(step, { layout, nodeIds: ids }) ? [index] : []))[suggestion?.change?.nth]
  if (like !== undefined && ids.length) return like
  const better = (a, b) => {
    for (let k = 0; k < a.length; k += 1) if (a[k] !== b[k]) return a[k] > b[k]
    return false
  }
  let best = -1
  let bestKey = null
  list.forEach((step, index) => {
    const score = overlap(idsOf(step?.nodeIds), ids)
    if (score <= 0) return
    const key = [Math.round(score * 100), layout && step?.layout === layout ? 1 : 0, -Math.abs(index - near)]
    if (!bestKey || better(key, bestKey)) {
      best = index
      bestKey = key
    }
  })
  return best
}

const trimTo = (value, words) => {
  const list = wordList(value)
  return list.length <= words ? text(value) : list.slice(0, Math.max(1, words)).join(' ').replace(/[,;:]$/, '')
}

/**
 * A direction with one suggestion kept (Keep in Ask Slatebox, presentations.coach.keep, or the automatic recompose).
 * A suggestion that names no step of the direction leaves it as it was (the same object). Kinds 'compose' and
 * 'style' are kept by the caller (a new local direction, a style worn): here they change nothing but the style.
 */
export function applyCoaching(direction, suggestion) {
  if (!plain(direction) || !Array.isArray(direction.steps) || !plain(suggestion?.change)) return direction
  const change = suggestion.change
  if (change.kind === 'style') return STYLE_IDS.includes(change.style) ? { ...direction, style: change.style } : direction
  if (!['spotlight', 'narrow', 'relayout', 'trim'].includes(change.kind)) return direction
  const at = directionStepFor(direction, suggestion)
  if (at < 0) return direction
  const steps = direction.steps.map((step) => ({ ...step }))
  const step = steps[at]
  if (change.kind === 'spotlight') {
    const noteId = String(change.noteId || idsOf(step.nodeIds)[0] || '')
    if (!noteId) return direction
    // at the deck's opening wide shot, the spotlight comes after it: the overview stays the deck's first stop
    const spot = { layout: 'focus', nodeIds: [noteId], kicker: text(step.kicker), caption: '' }
    if (at === 0 && step.layout === 'overview') steps.splice(1, 0, spot)
    else steps[at] = spot
  } else if (change.kind === 'narrow') {
    const keep = idsOf(change.keep).filter((id) => idsOf(step.nodeIds).includes(id))
    if (!keep.length || !LAYOUT_WORDS[change.layout]) return direction
    steps[at] = { ...step, layout: change.layout, nodeIds: keep }
  } else if (change.kind === 'relayout') {
    if (!LAYOUT_WORDS[change.layout]) return direction
    steps[at] = { ...step, layout: change.layout }
  } else if (change.kind === 'trim') {
    const budget = Number(change.words) || QUALITY_BAR.wordBudget
    const others = wordList(step.kicker).length + wordList(step.headline).length + wordList(step.quote).length + wordList(step.numberLabel).length
    steps[at] = { ...step, caption: trimTo(step.caption ?? step.narrative, Math.max(4, budget - others)), ...(step.narrative != null && { narrative: trimTo(step.narrative, Math.max(4, budget - others)) }) }
    if (wordList(steps[at].kicker).length > budget / 2) steps[at].kicker = trimTo(steps[at].kicker, Math.floor(budget / 3))
  }
  return { ...direction, steps }
}

/** The direction with every automatic suggestion kept: the one recompose the composer makes. */
export function autoFixDirection(direction, result) {
  // the last steps first, so a step put in early never moves the ones still to change
  return (result?.coaching || []).filter((entry) => entry.auto).sort((a, b) => b.index - a.index).reduce((dir, entry) => applyCoaching(dir, entry), direction)
}

/**
 * The checklist as MCP, exec and the API answer it: every item (passed or not) and the coaching still open, so an
 * outside agent can improve its own deck (presentations.coach.keep keeps a suggestion by its id).
 */
export function checklistOf(result) {
  if (!result) return null
  return {
    ok: Boolean(result.ok),
    passed: (result.items || []).filter((entry) => entry.pass).length,
    total: (result.items || []).length,
    items: (result.items || []).map(({ id, label, pass, detail, fixHint }) => ({ id, label, pass, ...(detail && { detail }), ...(fixHint && { fixHint }) })),
    coaching: (result.coaching || []).map(({ id, step, ask, item: itemId }) => ({ id, step, ask, item: itemId })),
    ...(result.recomposed && { recomposed: true }),
  }
}

/**
 * What a saved checklist was made over: the steps as saved (their notes, layout and words, a picture or not) and the
 * style. A deck changed by any other path (a person's edit, a style worn in the browser, a revert, a late picture,
 * notes added to a step in a room) no longer matches, so its stored checklist is not trusted (qualityOf recomputes).
 */
export function qualityKey(viewpoints, style) {
  const steps = (Array.isArray(viewpoints) ? viewpoints : []).map((step) => [
    idsOf(step?.nodeIds).join(','), text(step?.layout), text(step?.narrative ?? step?.caption), text(step?.kicker),
    ART_FIELDS.some((field) => step?.[field] != null && step[field] !== '') ? 1 : 0,
  ].join('|'))
  // (2: its words count the steps as the presenter's bar does; a checklist kept before is made again)
  const raw = `2${styleIdOf(style)}#${steps.join('\n')}`
  // FNV-1a, 32 bits, with the length: a short stamp, not a security check
  let hash = 0x811c9dc5
  for (let i = 0; i < raw.length; i += 1) hash = Math.imul(hash ^ raw.charCodeAt(i), 0x01000193) >>> 0
  return `${raw.length.toString(36)}.${hash.toString(36)}`
}

/** A record to save ({ viewpoints, style, quality }) with its checklist stamped by qualityKey. */
export function stampQuality(record) {
  if (!record?.quality) return record
  return { ...record, quality: { ...record.quality, key: qualityKey(record.viewpoints, record.style) } }
}

/** The stored checklist when it was made over the deck as it is now, else null (recompute it). */
export function storedQuality(row) {
  const quality = row?.quality
  if (!Array.isArray(quality?.items) || typeof quality.key !== 'string') return null
  return quality.key === qualityKey(row.viewpoints, row.style) ? quality : null
}

/** The words Ask Slatebox says above the coaching (never a refusal: the deck is made either way). */
export function coachingWords(result) {
  const open = result?.coaching?.length || 0
  if (!open) return ''
  return open === 1 ? 'One idea to make it more striking. Keep it or discard it.' : `${open} ideas to make it more striking. Keep or discard each one.`
}
