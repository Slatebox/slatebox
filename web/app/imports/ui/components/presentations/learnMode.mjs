// Learn mode: the live presenter playing a course slate (a course IS a slate, played with the core presentation's pan
// and zoom). This file is the pure part, so the presenter (livePresenter.mjs, mode 'learn') and node tests share one
// answer to "where does Next go, why may it not, what does a key do, what is said". Present mode never reads it.
//
//   - Next and Back walk the tour one stop at a time: no wrap-around (Next on the last stop and Back on the first do
//     nothing but say so) and no autoplay (nothing moves unless the learner asks).
//   - A gated stop (tour step `gate: { component, need: 'answered' | 'passed', callout }`) holds Next until the learner
//     has answered (or passed) its smart component. Pressing Next then says why, and the slate points at the question.
//     Back is never gated.
//   - Explore: any pan or zoom of the learner's own (this visit; never a view put back on load) pauses the path and offers "Back to stop n". Next goes on from the
//     stop (through its gate); Back, Escape and the pill fly back to the stop.
//   - Only the current stop's boards take answers: every other board on the slate is view-only.
//   - Camera journeys (course-journey.mjs): a stop may hold beats, one of them its rest. Next plays one beat per press
//     and Back steps back one; a stop's gate holds Next at its rest (and at its follow-through) until it is answered.
//     Back from a stop's first beat lands on the previous stop's rest (never its approach played backward). Skip
//     (Shift+ArrowRight, the "Skip to the question" chip) goes straight to the rest, or on to the next stop's rest.

import { swipeMove } from './presentationSteps.mjs'
/** The words the learner sees and hears (US spelling; "agent", never "AI"). */
export const LEARN_WORDS = Object.freeze({
  next: 'Next',
  back: 'Back',
  controls: 'Course steps',
  gate: 'Answer the question on the slate to continue.',
  gatePassed: 'Get the question on the slate right to continue.',
  hint: 'Hint: go Back a step and look again, then try once more.',
  last: 'This is the last step.',
  done: 'Done',
  close: 'Done: close the course',
  first: 'This is the first step.',
  resume: (n) => `Back to stop ${n}`,
  paused: (n) => `Exploring. Press Escape, or choose Back to stop ${n}, to return.`,
  where: (n, of) => `Stop ${n} of ${of}`,
  skipQuestion: 'Skip to the question',
  skipMoment: 'Skip to the moment',
})

/** What a screen reader hears as an approach or follow-through beat lands: why the camera moved. */
export const BEAT_WORDS = Object.freeze({
  context: 'The wider view', compare: 'Side by side', follow: 'Along the timeline', detail: 'A closer look', connect: 'How it connects', arrive: 'Arriving',
})
/** Which page of a lesson beat `b` of a stop's beats is ({ page, pages }): its rest is the first. null on a lesson of one page and on any other move. */
export function pageAt(beats, b) {
  if (!beats?.some((beat) => beat.page)) return null
  const pages = beats.filter((beat) => beat.rest || beat.page), at = pages.indexOf(beats[b])
  return at < 0 ? null : { page: at + 1, pages: pages.length }
}
const pageWords = ({ page, pages }) => `page ${page} of ${pages}`

/** The words a beat says when it lands (a rest says its stop's words instead). page: pageAt. */
export function beatWords(beat, step, page = null) {
  const why = beat?.page ? `The lesson goes on${page ? `, ${pageWords(page)}` : ''}` : BEAT_WORDS[beat?.reason] || BEAT_WORDS.arrive
  const title = String(step?.title || '').trim()
  return `${why}${title ? `: ${title}` : ''}.`
}

/** The widest screen (CSS px) that frames a stop's `narrow` box. */
export const NARROW_MAX_WIDTH = 600

/**
 * The box a stop frames on a screen this wide. A check group's first stop frames its plate across the whole group and
 * its first question (course-compile.mjs groupCell): on a phone that drew the question's board at about an eighth of
 * its size (its markers 27 by 10 px, too small to drag), and an era's overview drew the whole era at a pixel or two a
 * word. On a narrow screen such a stop frames its `narrow` box (the group's first question alone, as its later questions
 * are framed; the era's title and its first two moments); a stop the phone layout already placed (`phone`) keeps its
 * own box.
 */
export function stopBox(step, width) {
  const narrow = step?.narrow
  if (narrow && !step.phone && Number.isFinite(width) && width > 0 && width < NARROW_MAX_WIDTH && narrow.width > 0 && narrow.height > 0) return narrow
  return step?.box
}

/**
 * The skip chip at a beat of a stop (`rest`: the index of its rest beat): shown only on the approach (before the rest),
 * saying where it goes: "Skip to the question" for a stop that takes answers, "Skip to the moment" for any other. Never on
 * the finale (wave-9 walk, 2026-12-12): its board is the "Was this worth your time?" rating, not a question, and the
 * finale is the end of the course, so the chip said "Skip to the question" over a card with none. Next goes on there.
 * → { hidden, words }
 */
export function skipChip(step, { beat = 0, rest = 0 } = {}) {
  const words = step?.gate || stopBoards(step).length ? LEARN_WORDS.skipQuestion : LEARN_WORDS.skipMoment
  return { hidden: !(beat < rest) || step?.kind === 'finale', words }
}

/** The smart components (board ids) that take answers at this stop: its gate's, and any it names in `boards`. */
export function stopBoards(step) {
  const out = []
  if (step?.gate?.component) out.push(String(step.gate.component))
  for (const id of Array.isArray(step?.boards) ? step.boards : []) if (id && !out.includes(String(id))) out.push(String(id))
  return out
}

/**
 * Whether the stop's gate lets the learner on. `state` is what the presenter knows of each component (answered,
 * passed, tries); `isMet(step, index, state)` (the host's, from the learner's saved answers) has the last word when
 * given. A stop without a gate is always open.
 */
export function gateOpen(step, index, { isMet = null, state = new Map() } = {}) {
  const gate = step?.gate
  if (!gate?.component) return true
  // a soft gate (an ungraded stance: course-compile.mjs SOFT_KINDS) asks, and never holds Next
  if (gate.soft === true) return true
  const own = state.get(String(gate.component)) || {}
  if (typeof isMet === 'function') return Boolean(isMet(step, index, own))
  return gate.need === 'passed' ? Boolean(own.passed) : Boolean(own.answered || own.passed)
}

/**
 * What Next does from stop `index` of `count`: { kind: 'go', to } | { kind: 'blocked', why: 'gate' | 'last' }.
 * Paused (exploring), Next goes on from the stop the learner paused at, through its gate as ever.
 */
export function nextMove({ index, count, open, beat = 0, beats = 1, rest = 0 }) {
  // a beat still to play in this stop: an approach beat always goes on; at or past the rest the gate holds
  if (beat < beats - 1) {
    if (beat >= rest && !open) return { kind: 'blocked', why: 'gate' }
    return { kind: 'beat', beat: beat + 1 }
  }
  if (!open) return { kind: 'blocked', why: 'gate' }
  if (index >= count - 1) return { kind: 'blocked', why: 'last' }
  // the presenter plays the next stop from its first beat (its approach), and Back lands on a stop's rest
  return { kind: 'go', to: index + 1 }
}

/**
 * What Back does: paused, it flies back to the beat itself; else one beat back within the stop; from a stop's first
 * beat, the previous stop's rest; never past the first (no wrap).
 */
export function backMove({ index, paused, beat = 0 }) {
  if (paused) return { kind: 'resume' }
  if (beat > 0) return { kind: 'beat', beat: beat - 1 }
  if (index <= 0) return { kind: 'blocked', why: 'first' }
  return { kind: 'go', to: index - 1 }
}

/**
 * Skip (Shift+ArrowRight, the skip chip): on an approach beat, straight to the stop's rest; at or past the rest, on to
 * the next stop's rest (through the gate, as Next).
 */
export function skipMove({ index, count, open, beat = 0, rest = 0 }) {
  if (beat < rest) return { kind: 'beat', beat: rest }
  if (!open) return { kind: 'blocked', why: 'gate' }
  if (index >= count - 1) return { kind: 'blocked', why: 'last' }
  return { kind: 'go', to: index + 1 }
}

/** Shift+ArrowLeft: the previous stop's rest (paused: back to the beat; on the first stop: its own rest). */
export function skipBackMove({ index, paused, beat = 0, rest = 0 }) {
  if (paused) return { kind: 'resume' }
  if (index <= 0) return beat !== rest ? { kind: 'beat', beat: rest } : { kind: 'blocked', why: 'first' }
  return { kind: 'go', to: index - 1 }
}

/** Whether Next is held at beat `beat` of a stop whose rest is `rest`: at or past the rest of an unmet gate. */
export const nextHeld = ({ beat = 0, rest = 0, open = true }) => !open && beat >= rest

/** What the learner hears when Next is held: the gate's sentence, and a hint once a graded question was missed twice. */
export function gateWords(step, state = new Map()) {
  const gate = step?.gate
  if (!gate) return ''
  const own = state.get(String(gate.component)) || {}
  const base = gate.need === 'passed' && own.answered ? LEARN_WORDS.gatePassed : LEARN_WORDS.gate
  return gate.need === 'passed' && (own.tries || 0) >= 2 ? `${base} ${gate.hint ? String(gate.hint) : LEARN_WORDS.hint}` : base
}

/**
 * The counter beside Back and Next, in the course bar's words and count. `place` is where the stop is as the bar counts
 * it ({ index, count, part, parts }: course-bar.mjs stopPlace; the quick run counts a badge check's questions as one
 * stop), `move` / `moves` the camera move within the stop (camera journeys). A phone (`width` < 600) gets the bare
 * numbers ("6 of 10": its row holds Back, the counter, Skip and Next at 390), and in a lesson of more pages the page instead
 * (`page`, pageAt: "page 2 of 3"; the bar over it says the stop); up to 1024 px the stop and one more part
 * (the question, else the move); wider, all of it: "Stop 6 of 10 · question 2 of 3 · view 1 of 2".
 */
export function whereWords(place, { move = 0, moves = 1, page = null, width = Infinity } = {}) {
  const count = Math.max(0, Math.floor(Number(place?.count) || 0))
  if (!count) return ''
  const n = Math.max(0, Math.min(count - 1, Math.floor(Number(place?.index) || 0))) + 1
  if (width < NARROW_MAX_WIDTH) return page ? pageWords(page) : `${n} of ${count}`
  const parts = Math.max(1, Math.floor(Number(place?.parts) || 1))
  const more = [
    parts > 1 ? `question ${Math.max(0, Math.min(parts - 1, Number(place?.part) || 0)) + 1} of ${parts}` : '',
    moves > 1 ? `view ${Math.max(0, Math.min(moves - 1, Number(move) || 0)) + 1} of ${moves}` : '',
  ].filter(Boolean)
  return [LEARN_WORDS.where(n, count), ...(width < 1024 ? more.slice(0, 1) : more)].join(' · ')
}

/** What a screen reader hears as a stop settles: its place and title, that it has more pages, and its question when the gate still holds. */
export function stopWords(step, index, count, { open = true, paused = false, page = null } = {}) {
  const title = String(step?.title || '').trim()
  const parts = [`${LEARN_WORDS.where(index + 1, count)}${title ? `: ${title}` : ''}.`]
  if (page) parts.push(`P${pageWords(page).slice(1)}.`)
  if (step?.gate && !open) parts.push(LEARN_WORDS.gate)
  if (paused) parts.push(LEARN_WORDS.paused(index + 1))
  return parts.join(' ')
}

const EDITABLE = /^(INPUT|TEXTAREA|SELECT)$/
/** Surfaces that own their keys (a dialog, a menu, a list): the presenter never takes a key pressed inside one. */
/** A chip the learner moves (the engine marks a governed note it may move), or a board's own link button. */
const MOVABLE = '[data-governed="movable"],[data-board-link]'
// a toolbar or a slider owns its arrow keys (ARIA): the check strip's keyboard rows (CheckKeys, Round2Keys) answer with them
// (a course's card stands over the stage: arrows and Space there are the card's own)
const OWN_KEYS = '[data-course-card],[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"],[role="combobox"],[role="toolbar"],[role="slider"],[contenteditable="true"]'

/**
 * What a key does in learn mode: 'next', 'back', 'skip' (Shift+ArrowRight), 'skipBack' (Shift+ArrowLeft), 'resume' or
 * null (not the presenter's). The presenter listens in the
 * capture phase, so the engine's own arrow-key note navigation never sees a key it takes. It never takes a key typed
 * into a field or a reflection, one pressed inside a dialog or menu, one with a modifier, or one pressed on a chip the
 * learner can move (answering a board by keyboard: the board owns its arrows there). Space and Enter on a button press
 * the button.
 */
export function keyAction(event, { canvas = null, paused = false } = {}) {
  if (!event || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return null
  const target = event.target
  const tag = String(target?.tagName || '').toUpperCase()
  if (EDITABLE.test(tag) || target?.isContentEditable) return null
  if (typeof target?.closest === 'function' && target.closest(OWN_KEYS)) return null
  if (canvas && target && target !== canvas && typeof canvas.contains === 'function' && canvas.contains(target) && target.closest?.(MOVABLE)) return null
  const onButton = tag === 'BUTTON' || tag === 'A' || target?.getAttribute?.('role') === 'button'
  switch (event.key) {
    case 'ArrowRight': return event.shiftKey ? 'skip' : 'next'
    case 'PageDown': return 'next'
    case ' ': case 'Spacebar': return onButton || event.shiftKey ? null : 'next'
    case 'ArrowLeft': return event.shiftKey ? 'skipBack' : 'back'
    case 'PageUp': return 'back'
    case 'Escape': case 'Esc': return paused ? 'resume' : null
    default: return null
  }
}

/** The part of the slate on screen (world units): the middle `view` pixels of a canvas `side` pixels across. */
export function visibleBox(viewbox, view, side = null) {
  if (!viewbox?.width || !viewbox?.height) return null
  const across = side ?? view.w
  const scale = across / viewbox.width
  const width = view.w / scale
  const height = view.h / scale
  const cx = viewbox.x + viewbox.width / 2
  const cy = viewbox.y + viewbox.height / 2
  return { x: cx - width / 2, y: cy - height / 2, width, height }
}

/** Where exploring may go at a stop: its explore box, grown to hold what the stop shows, so setting it never jumps. */
export function exploreLimits(box, shown = null) {
  if (!box || !(box.width > 0) || !(box.height > 0)) return null
  if (!shown) return { ...box }
  const x = Math.min(box.x, shown.x)
  const y = Math.min(box.y, shown.y)
  return { x, y, width: Math.max(box.x + box.width, shown.x + shown.width) - x, height: Math.max(box.y + box.height, shown.y + shown.height) - y }
}

/**
 * The stop's own frame on screen (px), for the matte that keeps a stop to itself: stops on a course slate sit close
 * (a room's videos 40 apart, its stations 90), and a stop framed at its fill shows the edges of the stops around it.
 * `box` is the stop's box and `shown` the slate on screen (world units, visibleBox), `view` the stage's size; the frame
 * is the box grown by `pad` px, never past the stage. `others` are the other stops' boxes: the pad shrinks to half the
 * gap to the nearest one apart from this box (a box that overlaps or holds it, like a room around its stations, is not
 * a neighbor), so the frame never reaches into a neighbor however far out the camera sits. The matte laid around the
 * frame is opaque (the era's ground, not a dim): a neighbor outside it is hidden, not shaded. Null when either is
 * missing or the box is off screen.
 */
export function matteRect(box, shown, view, pad = 16, others = []) {
  if (!box || !(box.width > 0) || !(box.height > 0) || !shown?.width || !shown?.height || !(view?.w > 0) || !(view?.h > 0)) return null
  const k = view.w / shown.width
  let room = pad
  for (const other of Array.isArray(others) ? others : []) {
    if (!other || other === box || !(other.width > 0) || !(other.height > 0)) continue
    const dx = Math.max(0, other.x - (box.x + box.width), box.x - (other.x + other.width))
    const dy = Math.max(0, other.y - (box.y + box.height), box.y - (other.y + other.height))
    const gap = Math.max(dx, dy)
    if (gap > 0) room = Math.min(room, (gap * k) / 2)
  }
  const left = Math.max(0, (box.x - shown.x) * k - room)
  const top = Math.max(0, (box.y - shown.y) * k - room)
  const right = Math.min(view.w, (box.x + box.width - shown.x) * k + room)
  const bottom = Math.min(view.h, (box.y + box.height - shown.y) * k + room)
  if (right <= left || bottom <= top) return null
  return { left: Math.round(left), top: Math.round(top), width: Math.round(right - left), height: Math.round(bottom - top) }
}

/** Stops that show the whole course from far out: nothing stands around them to cover. */
const WIDE_KINDS = new Set(['overview', 'map'])
/**
 * The box the matte keeps to itself at a beat of a stop (none: null, the neighbors show, dimmed, as the context the move
 * was made for): a stop at its rest (an era's opening, a lesson, a paper, a video, a question), a lesson's further pages, and a push into a
 * paper or a code card. Everything that is read is read alone (a phone's own layout of the map too: a list of its eras).
 */
export function matteBox(step, beat, width) {
  if (!step || (WIDE_KINDS.has(step.kind) && !step.phone)) return null
  if (!beat || beat.rest) return stopBox(step, width)
  return beat.page || (beat.move === 'push' && beat.after) ? beat.box : null
}

/** Whether a pointer that went down at `from` and is now at `to` is a pan (not a tap): past 8 screen pixels. */
export const isDrag = (from, to) => Boolean(from && to && Math.hypot(to.x - from.x, to.y - from.y) > 8)

/**
 * A swipe across a course stop by touch (fun P2-3, the course half): 'next' for a swipe to the left, 'back' for one to
 * the right (presentationSteps.mjs swipeMove: more than 60 px across, less than 40 up or down), else null. Only on a
 * stop with no board: a board's chips are dragged and its columns answered there. Never on a stop the learner explores
 * by panning (a deep room's `explore`), never from a board, a chip, a link or a field (`gesture.held`), never with a
 * second finger down (a pinch: `gesture.multi`). Next still holds at a gate, so a swipe never skips a question.
 */
export function courseSwipe(gesture, to, step) {
  if (!gesture || gesture.held || gesture.chip || gesture.multi || !step || step.explore || stopBoards(step).length) return null
  const move = swipeMove(gesture, to)
  return move === 'prev' ? 'back' : move
}

/** A touch tap's side of the stage: the right third goes on, the left third goes back, the middle does nothing. */
export function tapSide(x, width) {
  if (!(width > 0)) return null
  if (x >= width * (2 / 3)) return 'next'
  if (x <= width / 3) return 'back'
  return null
}
