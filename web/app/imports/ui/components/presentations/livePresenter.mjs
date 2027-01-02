// The live presenter: a deck played on a real SlateboxJS canvas, as a camera and a sequence over
// the slate as it is saved. The slate IS the presentation: its background, its notes and a worn
// style's art (title cards, captions, numbers, quotes, decoration) are real notes on it, and this
// player draws none of its own. It mounts a read-only engine, loads the slate unchanged (only made
// unclickable), and flies the engine's camera between the deck's steps (version 5: a box per step):
// Prezi arcs that pull back and come in, roll, deep zooms, a homecoming finale; it dims and reveals
// the slate's own notes. Nothing here reaches the slate, its room or its undo. Reduced motion cuts
// between framings with a short crossfade instead. Beside the canvas it shows only player chrome:
// the credit a searched picture's licence asks for, and words for a screen reader.
//
// Learn mode (mode: 'learn', a course slate: a course IS a slate) plays the same slate the same way, and adds what a
// learner needs (learnMode.mjs): Next and Back of its own (buttons, keys, a tap zone), no wrap-around and no autoplay;
// the smart component boards of the current stop take the learner's answers (every other board is view-only); a gate
// holds Next until its question is answered and says why; any pan or zoom of the learner's own pauses the path and
// offers "Back to stop n", kept inside the stop's explore box (camera.bounds). Present mode (the default) is unchanged.
// A course compiled with camera journeys (course-journey.mjs) gives its stops beats: Next plays one beat per press (a
// pan along an era's rail, a push into a paper, a pull back to the moment a question tests), each move with its own
// focus (everything else dimmed, never hidden); the matte frames what is read or answered (learnMode.mjs matteBox).
import { STYLES, cleanStyleRef } from './presentationStyles.mjs'
import { facesLoaded, loadSlateFaces } from './slateFaces.mjs'
import { cameraFor, viewboxFor } from 'slateboxjs'
import { bandsOver, besideStep, clearStep, litOnScreen, stepForScreen, stepTarget } from './presentationCamera.mjs'
import { aroundNotes, flatOnPhone, isPhoneScreen, isTall, placesOn } from './presentationCamera.mjs'
import { litWithGround, slateNoteBoxes } from './presentationDim.mjs'
import { stepCredit } from '../../../api/common/picture-credit.mjs'
import { liftedStep, linesAway } from '../../../api/common/presentation-lift.mjs'
import { LEARN_WORDS, backMove, beatWords, pageAt, courseSwipe, exploreLimits, matteBox, matteRect, gateOpen, stopBox, gateWords, isDrag, keyAction, nextHeld, nextMove, skipBackMove, skipChip, skipMove, stopBoards, stopWords, tapSide, visibleBox, whereWords } from './learnMode.mjs'
import { PHONE_FILL, explainedStep, explainedStop, frameGrowth, smallerLetters } from '../../../api/common/learn/reveal-frame.mjs'
import { MOVE_FILL, beatDuration, beatIndex, playedBeats, restIndex } from '../../../api/common/learn/course-journey.mjs'
import { CULLED, CULL_MIN_NOTES, cullView, pinView } from '../../common/viewCull.mjs'
import { composeCamera } from '../../common/gpuCamera.mjs'
import { followWebLink } from '../../../api/common/web-link.mjs'
import { browserPause } from '../../../api/client/boot-slices.mjs'
import { SWIPE_HELD } from './presentationSteps.mjs'
import { loadPieces } from '../../../api/client/slate-load-slices.mjs'
import { darkBackground, loadsNothing, plainBackground, plainColors } from '../../../api/common/svg-values.mjs'

const LOCKED = { allowDrag: false, allowMenu: false, allowContext: false, allowResize: false, showMenu: false }
// What counts as the learner using the course page (mountLearner: boards further on are drawn while it is idle after it).
const PRIME_EVENTS = Object.freeze(['pointerdown', 'keydown', 'wheel'])
// What a step's credit needs under and over it, in pixels: the gap to the host's bar, its own place over that, and a little air.
const CREDIT_CLEAR = 16 + 8 + 6
const CALM_MOTION = { arc: 'prezi', pace: 1, reveal: 'fade', rollMax: 0 }

// How long a step takes, from the press to settled (plan B22: Back to a far step and the finale took about 3 s). A step
// is its flight, then its dims and own notes fading in after it lands; all of it within STEP_SETTLE_MS at any width
// (a phone's screens are fewer pixels, so the same move is more screens: the cap holds there too). The flight eases
// at both ends (the camera's own curve), so a shorter one still starts and lands softly. Reduced motion cuts.
/** The most a step takes from the press until it is still, in ms. */
export const STEP_SETTLE_MS = 1500
/** A note's or line's opacity fade (the CSS transition), in ms. */
export const FADE_MS = 300
/** The latest a step's own note starts its fade after the camera lands (the stagger's whole spread), in ms. */
export const REVEAL_SPREAD_MS = 180
// A real browser adds a frame here and there (the walk of 2026-12-12 measured the slowest step at 1,522 ms against
// 1,500 with flights at the full 1,020 ms): the press's first flight frame, the frame between the homecoming's two legs,
// and the frame the landed notes' fade starts on. The budget keeps those frames.
/** One frame at 60 Hz, rounded up, in ms. */
export const FRAME_MS = 17
/** The frames a step's settle spends outside its flights and fade: the press, one between two legs, the reveal. */
export const SETTLE_FRAMES = 3
/** The longest a step's flight may take: the rest of the step's budget after its frames and the fade-in. */
export const FLIGHT_MAX_MS = STEP_SETTLE_MS - SETTLE_FRAMES * FRAME_MS - REVEAL_SPREAD_MS - FADE_MS
/** The shortest flight: a near move still glides rather than snaps. */
export const FLIGHT_MIN_MS = 480

// A step in 3D (deck step `lift`, docs/3d.md): the camera goes from the flat frame on screen to the lifted one in one
// move, no stop between (owner, 2026-12-22: a swoop, not a cut). The rest is only for a step already standing flat when its
// 3D picture is ready: the drawing is seen to be still before it rises. All of it within STEP_SETTLE_MS + the rest + the
// lift, 3.2 s after the press at the very latest.
/** How long a step that landed flat is still before it rises, in ms. */
export const LIFT_REST_MS = 250
/** From flat into 3D, in ms. */
export const LIFT_MS = 1450
/** From one step in 3D to the next, in ms. */
export const LIFT_MOVE_MS = 1400
/** Back to flat, in ms. */
export const LIFT_SETTLE_MS = 1250
/** A step whose 3D picture is not ready this long after it landed stays flat. */
export const LIFT_WAIT_MS = 4000
/** How much later than a flat step one is there, in ms, for a talk that plays by itself: its own glide (none for a cut), or the fade of a calm one. lift: liftedStep's. */
export const liftTime = (lift, { reduced = false } = {}) => (lift ? LIFT_REST_MS + (reduced || lift.calm ? FADE_MS : lift.glide?.cut ? 0 : lift.glide?.ms ?? LIFT_MS) : 0)

const clampFlight = (ms) => Math.round(Math.min(FLIGHT_MAX_MS, Math.max(FLIGHT_MIN_MS, ms)))

/**
 * A step's flight, in ms: longer for more screens travelled and a bigger zoom, a deep zoom a little longer, scaled by
 * the style's pace, and never past FLIGHT_MAX_MS. screens: the distance in screens (the shorter side); zoom: the scale
 * ratio.
 */
export function flightMs({ screens = 1, zoom = 1, pace = 1, deep = false } = {}) {
  const z = Math.abs(Math.log(Number(zoom) > 0 ? Number(zoom) : 1))
  const base = 560 + Math.max(0, Number(screens) || 0) * 160 + z * 140
  return clampFlight(base * (deep ? 1.15 : 1) * (Number(pace) > 0 ? Number(pace) : 1))
}

/** The homecoming's two legs (out through the whole map, then down onto the bookend), in ms: together a flight's most. */
export function homecomingMs(pace = 1) {
  const total = clampFlight(FLIGHT_MAX_MS * (Number(pace) > 0 ? Number(pace) : 1))
  const out = Math.round(total * 0.46)
  return [out, total - out]
}

/** When the k-th of a step's `count` own notes starts to fade in after the camera lands, in ms (calm: all at once). */
export function revealDelayMs(k, count, { reveal = 'fade', calm = false } = {}) {
  if (calm || count < 2) return 0
  const gap = Math.min(reveal === 'pop' ? 70 : 120, REVEAL_SPREAD_MS / (count - 1))
  return Math.round(Math.min(REVEAL_SPREAD_MS, k * gap))
}

/** The motion a deck flies with: the worn style's (its camera, never its look), else a calm one. */
export function motionOf(deck) {
  const id = deck?.style?.id
  const style = Object.hasOwn(STYLES, `${id}`) ? STYLES[id] : null
  return { motion: style?.motion || CALM_MOTION, dim: style?.dim ?? 0.28 }
}

/**
 * The slate to play: the saved slate as it is (its own background, notes, art and lines), with
 * every note made unclickable and the view fixed. No field that draws anything is changed.
 * A line that does not name the note it starts at starts at the note that holds it, as the canvas reads it: said here, since
 * the 3D view leaves such a line out.
 */
export function presentedSlate(slateJSON) {
  const source = typeof slateJSON === 'string' ? JSON.parse(slateJSON) : JSON.parse(JSON.stringify(slateJSON || {}))
  return {
    ...source,
    options: {
      ...(source.options || {}),
      viewPort: { ...(source.options?.viewPort || {}), allowDrag: false, showGrid: false, useInertiaScrolling: false },
      autoResizeNodesBasedOnText: false,
      showLocks: false,
    },
    nodes: (source.nodes || []).map((node) => {
      const lines = node.relationships?.associations, bare = Array.isArray(lines) && node.options?.id != null && lines.some((line) => line && line.parentId == null)
      return { ...node, options: { ...(node.options || {}), ...LOCKED }, ...(bare && { relationships: { ...node.relationships, associations: lines.map((line) => (line && line.parentId == null ? { ...line, parentId: node.options.id } : line)) } }) }
    }),
  }
}

/**
 * What each of the slate's notes shows on step `index`: 1 lit, the deck's dim, 0 for a worn
 * style's note of another step (revealed on its own step), decoration always (fainter on a deep
 * zoom). `ids` are the slate's note ids. A lit note's ground (the backdrop it is drawn on) and the
 * labels in its row stay lit (presentationDim.mjs: `notes` = { boxes, labels }), so a dimmed
 * backdrop never takes the contrast of the words on it. → Map id → opacity.
 */
export function emphasis(deck, index, ids, notes = null, override = null) {
  const step = deck.steps[index]
  const { dim: styleDim } = motionOf(deck)
  // a learn mode beat (`override`: { lit: [ids] | null, dim }) lights its own focus instead of the step's
  const dim = override?.dim ?? step?.dim ?? styleDim
  const litList = override ? override.lit : (!step || step.lit === 'all' ? null : step.lit)
  const off = !override && Array.isArray(step?.cut) ? new Set(step.cut) : null
  const lit = !litList ? null : litWithGround(litList, notes?.boxes, { labels: notes?.labels, off })
  const hidden = new Set(step?.hide || [])
  const decor = new Set(deck.decor || [])
  const out = new Map()
  ids.forEach((id) => {
    if (hidden.has(id)) out.set(id, 0)
    else if (decor.has(id)) out.set(id, step?.deep ? 0.35 : 1)
    // A dimmed note keeps its words readable (presentationDim.mjs readableFloor): never fainter than its floor, but
    // a deep zoom's far-back dim stands (only the detail is meant to be seen there).
    else out.set(id, !lit || lit.has(id) ? 1 : step?.deep ? dim : Math.max(dim, notes?.floors?.get(id) || 0))
  })
  return out
}

/**
 * What the screen shows around and behind the slate on the stage: the background the deck's style
 * was saved with (a kept "stage" deck's dark #12211b), else the slate's own background. One the browser can't read (an
 * older slate's "90-#031634-#2d579a") is white, as on the canvas: the page behind would show through it.
 */
export function stageSurface(deck, slateJSON) {
  const kept = deck?.style ? cleanStyleRef(deck.style)?.overrides?.bg : null
  // (globalThis: CSS alone is this file's own style sheet)
  const readable = (value) => { const plain = plainBackground(value); return plain && globalThis.CSS?.supports?.('background', plain) !== false ? plain : null }
  return readable(kept) || readable(slateJSON?.options?.containerStyle?.backgroundColor) || '#ffffff'
}

/**
 * A course slate loaded a few notes at a time (course cold load, 2026-12-13). One loadJSON drew all 489 notes of a course
 * slate in one task (1.4 s of a phone's main thread at 4x, most of the course's TBT); the engine's partial loads
 * (loadJSON `partial`, then settleLoad: canvas-cold's slate-load-slices.mjs) draw the same notes and lines in pieces,
 * giving the page the thread back once a slice has run SLICE_LOAD.ms. A small slate, an engine without settleLoad, or a
 * page with no way to pause loads in one go, as before.
 */
export const SLICE_LOAD = Object.freeze({ notes: 2, lines: 1, ms: 8, min: 60 })
export async function loadPresentedInSlices(slate, presented, { pause = null, now = () => Date.now(), budget = SLICE_LOAD.ms } = {}) {
  const count = Array.isArray(presented?.nodes) ? presented.nodes.length : 0
  if (typeof slate?.settleLoad !== 'function' || typeof pause !== 'function' || count < SLICE_LOAD.min) {
    return Promise.resolve(slate.loadJSON(presented, false, true)).then(() => 1)
  }
  const pieces = loadPieces(presented, SLICE_LOAD.notes, SLICE_LOAD.lines)
  const run = async () => {
    let since = now()
    for (const [i, piece] of pieces.entries()) {
      if (i > 0 && now() - since >= budget) {
        await pause()
        since = now()
      }
      // (json, preserve: merge after the first, skipZoom: the camera is the presenter's, useMainCanvas, the piece)
      await slate.loadJSON(piece.json, i > 0, true, undefined, { partial: true, linesOnly: piece.linesOnly })
    }
    // the settle (paint order, lines under the notes, the view cull) is a task of its own, never the last piece's
    await pause()
    slate.settleLoad()
  }
  // One document load while the pieces come in (holdUntilLoaded, as slate-load-slices.mjs holds the canvas's): a note
  // placed outside a load puts every line back under the notes at once (Slate nodeGeometryChanged), once per note.
  let start
  const whole = new Promise((resolve) => { start = resolve }).then(run)
  const held = typeof slate.holdUntilLoaded === 'function' ? slate.holdUntilLoaded(whole) : whole
  start()
  await held
  return pieces.length
}

/**
 * `fn` on each of `items`, a slice at a time: the page gets the thread back once a slice has run `budget` ms (course TBT
 * pass, 2026-12-14: the first stop's notes centred again). With no way to pause (present mode), all in one go, as before.
 */
export async function eachInSlices(items, fn, { pause = null, now = () => Date.now(), budget = SLICE_LOAD.ms } = {}) {
  let since = now()
  for (const item of items) {
    if (pause && now() - since >= budget) {
      await pause()
      since = now()
    }
    fn(item)
  }
  return items.length
}

const CSS = `
.sbp-host{position:absolute;inset:0;overflow:hidden;overflow:clip;touch-action:pan-y pinch-zoom}
.sbp-roll{position:absolute;left:50%;top:50%;transform-origin:50% 50%;will-change:transform}
.sbp-canvas{width:100%;height:100%}
.sbp-canvas svg{pointer-events:none}
.sbp-canvas .connector-handle,.sbp-canvas .connector-handle-glyph,.sbp-canvas [data-resize-proxy]{display:none!important}
.sbp-canvas [data-sb-page-label],.sbp-canvas [data-empty-slot]{display:none!important}
.sbp-canvas g[data-node-id],.sbp-canvas [data-source-node-id]{transition:opacity ${FADE_MS}ms ease}
.sbp-credit{position:absolute;right:clamp(12px,2vw,24px);bottom:calc(var(--sbp-inset,0px) + var(--sbp-bar-gap,0px) + var(--sbp-words,0px) + 8px);max-width:max(60%,min(100% - 24px,480px));font:400 11px/1.3 system-ui,sans-serif;color:var(--sbp-ink,#fff);opacity:.62;pointer-events:none;z-index:3;text-align:right;overflow-wrap:anywhere}
@media (max-width:600px){.sbp-credit-top{top:14px;left:72px;right:12px;bottom:auto;max-width:none;text-align:right}}
.sbp-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap}
.sbp-reduced .sbp-canvas g[data-node-id],.sbp-reduced .sbp-canvas [data-source-node-id]{transition:none}
.sbp-timed .sbp-canvas g[data-node-id],.sbp-timed .sbp-canvas [data-source-node-id]{transition:none}
.sbp-learn{touch-action:none}
.sbp-learn .sbp-canvas svg{pointer-events:auto}
.sbp-learn-controls{position:absolute;right:clamp(12px,2vw,28px);bottom:clamp(12px,2.4vh,24px);z-index:4;display:flex;align-items:center;justify-content:flex-end;max-width:calc(100% - 24px);gap:10px;font:600 15px/1.1 system-ui,sans-serif}
.sbp-learn-controls button,.sbp-learn-resume{appearance:none;border:0;border-radius:999px;min-height:44px;min-width:44px;padding:0 20px;font:inherit;cursor:pointer;color:var(--sbp-learn-ink,#fff);background:var(--sbp-learn-chip,rgba(0,0,0,.55));box-shadow:0 1px 2px rgba(0,0,0,.25);transition:background .2s,opacity .2s}
.sbp-learn-controls button{white-space:nowrap;flex-shrink:0}
.sbp-learn-controls[data-tight] button{white-space:normal;flex-shrink:1}
.sbp-learn-controls button:hover{background:var(--sbp-learn-chip-hover,rgba(0,0,0,.72))}
.sbp-learn-controls button[data-learn-next]{color:var(--sbp-learn-on-accent,#10231c);background:var(--sbp-learn-accent,#f2c14e)}
.sbp-learn-controls button[data-learn-end]{color:var(--sbp-learn-ink,#fff);background:var(--sbp-learn-chip,rgba(0,0,0,.55))}
.sbp-learn-controls button[aria-disabled="true"]{color:var(--sbp-learn-ink,#fff);background:var(--sbp-learn-chip,rgba(0,0,0,.55));cursor:not-allowed}
.sbp-learn-controls button[data-learn-back][aria-disabled="true"]{box-shadow:none;opacity:.6}
.sbp-learn-controls button[data-learn-way="held"]{background:none;box-shadow:none;font-weight:500;padding:0 8px;cursor:default}
.sbp-learn-controls button[data-learn-way="held"]::before{content:"";display:inline-block;width:7px;height:7px;margin-right:9px;border-radius:50%;vertical-align:.08em;background:var(--sbp-learn-accent,#f2c14e)}
.sbp-learn-controls button[data-learn-way="busy"]{color:var(--sbp-learn-on-accent,#10231c);background:var(--sbp-learn-accent,#f2c14e);cursor:progress}
.sbp-learn-controls button[hidden],.sbp-learn-where[hidden]{display:none}
.sbp-learn-controls button[data-learn-skip]{font-weight:500;font-size:14px;padding:0 16px}
.sbp-learn-controls button:focus-visible,.sbp-learn-resume:focus-visible{outline:3px solid var(--sbp-learn-accent,#f2c14e);outline-offset:3px}
.sbp-learn-where{font:500 12px/1 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.12em;color:var(--sbp-learn-ink,#fff);background:var(--sbp-learn-chip,rgba(0,0,0,.55));border-radius:999px;padding:9px 12px;white-space:nowrap;flex-shrink:0}
.sbp-learn-gate{position:absolute;right:clamp(12px,2vw,28px);bottom:calc(clamp(12px,2.4vh,24px) + 58px);z-index:4;max-width:min(360px,80vw);padding:10px 14px;border-radius:12px;font:500 14px/1.35 system-ui,sans-serif;color:var(--sbp-learn-ink,#fff);background:var(--sbp-learn-chip,rgba(0,0,0,.62))}
.sbp-learn-gate[hidden],.sbp-learn-resume[hidden],.sbp-learn-matte[hidden]{display:none}
.sbp-learn-matte{position:absolute;z-index:2;pointer-events:none;border-radius:18px;box-shadow:0 0 0 200vmax var(--sbp-learn-matte,#10231c)}
.sbp-learn-resume{position:absolute;left:50%;bottom:clamp(12px,2.4vh,24px);transform:translateX(-50%);z-index:4;color:var(--sbp-learn-on-accent,#10231c);background:var(--sbp-learn-accent,#f2c14e);font:600 15px/1 system-ui,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.35);animation:sbp-pill-in .28s ease-out}
.sbp-reduced .sbp-learn-resume{animation:none}
.sbp-reduced .sbp-learn-controls button{transition:none}
@keyframes sbp-pill-in{from{opacity:0;transform:translate(-50%,8px)}to{opacity:1;transform:translate(-50%,0)}}
`

function ensureStyles(doc) {
  if (doc.getElementById('sbp-css')) return
  const style = doc.createElement('style')
  style.id = 'sbp-css'
  style.textContent = CSS
  doc.head.appendChild(style)
}

const easeIn = (t) => t * t
const easeOut = (t) => 1 - Math.pow(1 - t, 3)
const linear = (t) => t
// Learn mode: how long after an answer the stop is framed anew around its explanation, and how long that takes.
const SETTLE_WAIT_MS = 140
const SETTLE_MS = 420
const easeBoth = (t) => (1 - Math.cos(Math.PI * t)) / 2
// Along a wide drawing on a phone (glide), in ms: a screen's width of it, at least and at most, the pause to read before and to look after; back: the way
// back's part of the time; margin: how far it goes, in screens, before the edge comes to the words.
const GLIDE = Object.freeze({ margin: 0.06, screen: 4200, least: 1800, most: 9000, read: 2000, look: 1300, back: 0.6, calm: 0.25, end: 1500, word: 200 })
/**
 * Along a drawing `screens` wide of the screen on a step that is over in `room` ms, for a presentation that plays by itself: one way, there GLIDE.end
 * before the step is over. ms: how long it takes; edge: when the edge comes to the words. null: that would be faster than a calm GLIDE.calm screens a
 * second, or its `words` would go before they could be read (GLIDE.word ms each): then the whole drawing stands there.
 */
export function wayInTime({ screens, words = 0, room }) {
  const least = (screens * Math.PI * 500) / GLIDE.calm, ms = room === Infinity ? least : room - GLIDE.end // (easeBoth is at its fastest in the middle: pi / 2 times its mean)
  const edge = screens > GLIDE.margin ? (ms * Math.acos(1 - (2 * GLIDE.margin) / screens)) / Math.PI : ms
  return ms < least || (screens > GLIDE.margin && edge < words * GLIDE.word) ? null : { ms, edge }
}
/** Sound may fail; a talk may not. What it throws is dropped, and a length no move can have is the usual one. */
const unfailing = (sound) => sound && {
  timeFor(kind, usual, more) { try { const ms = sound.timeFor(kind, usual, more); return ms > 0 && ms < 9999 ? ms : usual } catch { return usual } },
  onMove(move) { try { sound.onMove(move) } catch { /* it goes on without */ } },
}

/**
 * Mount the deck in `host` and play it. `Slatebox` is the engine's v1 facade (slateboxjs), so the
 * presenter uses the app's engine build. `deck` is a version 5 deck (presentationBake). →
 * controller { goTo(index, { instant }), index(), resize(), setInset(px), setWords([px]), setCovers({ all, steps }), setShape({ narrow }), view(), look(box), destroy(), slate }.
 * `onStep({ index, step, flying })` reports moves.
 *
 * `mode: 'learn'` plays a course slate for a learner (see the top of this file and learnMode.mjs). `learn` then holds:
 *   boards     the slate's smart components (the compiler's slate.boards: { id, scope, origin, model, style, kind, written? }),
 *              or (slateJSON) => that list (a course on several slates: each slate its own)
 *   attach     the engine's attachWorkshop (slateboxjs/workshops/model), and `kitFor(kind)` for a kit board (called
 *              with the board's model.kind: axis, nest ...)
 *   onAnswer(componentId, next, change)  a learner's move or words on the current stop's board → true to keep it
 *   isMet(step, index, state)            whether a gate is met (the learner's saved answers); default: answered here
 *   onExplore({ index, step, view })     the learner paused the path to explore; `view` is the box on screen
 *   paletteOf(step)                      the stop's era palette ({ bg, bg2, ink, accent }): the controls wear it
 *   topFor(step)                         more room the host's chrome takes over the canvas at this stop (px, under the
 *                                        course bar: a knowledge check's strip), so the stop is framed below it
 *   onEnd()                              what the way on does at the very end (the last stop's last view): Next becomes
 *                                        Done there and calls it, so it is never a button that does nothing. Without it
 *                                        Next stays, marked aria-disabled
 *   place(index)                         where stop `index` is as the host's course bar counts it ({ index, count, part,
 *                                        parts }, course-bar.mjs stopPlace): the counter, the spoken place and the pill
 *                                        say the bar's count (the quick run counts a badge check as one stop); default:
 *                                        every stop of the deck
 *
 * `lift` plays the steps that have one in 3D (present mode only; without it every step is flat and nothing of 3D is
 * fetched): { load: () => Promise<{ mountLift, mountView, engine }>, onLift?({ index, up, failed?, late?, why?, again? }) }
 * (failed: flat from now on; late: this step stays flat; why: and will not rise until again() opens 3D anew: liftStage.mjs).
 * The controller then
 * adds setLifts(list) (each step's lift, changed in place: the step on screen rises or settles where it is), lifted(),
 * canLift(), lower() (back to flat, for a move to another slate) and still(index) (its 3D picture at once, for a page).
 * and the controller adds next(), back(), resume(), paused(), canNext(), board(id), setGate(id, state), refresh(),
 * setTop(px) (the course bar's height), settle(needed?, { back }) (the stop framed anew, soon, if needed() says so once the camera rests and no finger is down: the strip over it has grown; `back`: only for a learner who has zoomed or panned away, who is brought back to it) and look(view) (resume a saved explore view).
 *
 * `sound` (nothing without it) hears of each move of the camera as it sets out, flat or in 3D, and may choose how long it
 * takes, never when: { timeFor(kind, usual, { alone }) → ms, onMove(move) }, as sound/player.mjs has them.
 * `timed` (present mode, a presentation with a timetable: timed/drive.mjs): a function given this presenter's own camera, notes and
 * 3D, which shows any second of it; then nothing here moves by itself, and the controller's `timed` is what it returns.
 */
export async function mountLiveDeck({ host, Slatebox, slateJSON, deck, reduced = null, onStep = null, name = '', mode = 'present', learn: learnOptions = null, start = null, lift = null, sound: given = null, timed = null, shape: made = null }) {
  const sound = unfailing(given)
  const doc = host.ownerDocument
  ensureStyles(doc)
  const learning = mode === 'learn'
  const { motion } = learning ? { motion: CALM_MOTION } : motionOf(deck)
  const prefersReduced = reduced ?? Boolean(doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  const calm = prefersReduced || motion.arc === 'cut'
  // The host's size, read once and kept until it changes (a ResizeObserver, resize()). The camera asks for it
  // on every frame of a flight, after that frame's opacity and cull writes: read from the host each time, it forced a
  // style and layout pass per frame (course-perf 2026-12-07: 1,025 ms of a Next trace at 4x CPU, 17-22 fps). Without a
  // ResizeObserver it is read each time, as before.
  const win0 = doc.defaultView || null
  let hostSize = null
  const sizeWatch = typeof win0?.ResizeObserver === 'function' ? new win0.ResizeObserver(() => { hostSize = null }) : null
  const size = () => {
    if (hostSize) return hostSize
    const read = { w: Math.max(1, host.clientWidth), h: Math.max(1, host.clientHeight) }
    if (sizeWatch) hostSize = read
    return read
  }
  sizeWatch?.observe(host)
  const presented = presentedSlate(slateJSON)
  // Around the rolled canvas the screen shows the deck's saved background, else the slate's own.
  const surface = stageSurface(deck, presented)
  // The canvas itself is painted in it too (the engine fills its container with the slate's
  // background), so no white shows between the deck's dark ground and the screen's edge.
  presented.options = { ...(presented.options || {}), containerStyle: { ...(presented.options?.containerStyle || {}), backgroundColor: surface } }

  const root = doc.createElement('div')
  root.className = `sbp-host${calm ? ' sbp-reduced' : ''}${learning ? ' sbp-learn' : ''}${timed ? ' sbp-timed' : ''}`
  root.style.background = surface
  root.style.setProperty('--sbp-ink', darkBackground(surface) ? '#ffffff' : '#1b1b1b')
  const roll = doc.createElement('div')
  roll.className = 'sbp-roll'
  // The presented canvas is looked at, never used: nothing in it takes focus (a focused note
  // would scroll the page under the camera), and the keys stay with the presenter. A learner uses it: the current
  // stop's board takes their answers, and they may pan and zoom to explore (learn mode keeps the rest out of reach).
  if (!learning) {
    roll.inert = true
    roll.setAttribute('inert', '')
  }
  // Learn mode: the slate is kept out of sight until the camera first frames a stop. The engine draws it at its own
  // viewbox as it loads (a corner of the slate at full size), and the boards, the saved answers and the bar's height
  // all come before the player's first cut: a learner saw that close-up for about two seconds. Hidden, not removed:
  // the notes and boards are measured and laid out as before.
  let unseen = learning
  if (unseen) roll.style.visibility = 'hidden'
  const seen = () => {
    if (!unseen) return
    unseen = false
    roll.style.visibility = ''
  }
  const canvas = doc.createElement('div')
  canvas.className = 'sbp-canvas'
  canvas.id = `sbp-canvas-${Math.random().toString(36).slice(2, 10)}`
  roll.appendChild(canvas)
  root.appendChild(roll)
  // What a screen reader hears on each step: the step's place, its words and the notes it lights.
  const spoken = doc.createElement('div')
  spoken.className = 'sbp-sr'
  spoken.setAttribute('aria-live', 'polite')
  spoken.setAttribute('aria-atomic', 'true')
  spoken.setAttribute('data-presentation-spoken', '')
  // The sources of the searched pictures on this step (their license asks for attribution): all of the words, license
  // last, in as many rows as they need.
  const credit = doc.createElement('div')
  // (a deck that names its pictures once, on its last step, has room at the top of a phone, clear of the controls)
  credit.className = deck.scenes ? 'sbp-credit sbp-credit-top' : 'sbp-credit'
  credit.setAttribute('data-presentation-credit', '')
  root.append(spoken, credit)
  host.appendChild(root)

  let side = 0
  const layoutHost = () => {
    const { w, h } = size()
    side = Math.ceil(Math.hypot(w, h)) + 4
    Object.assign(roll.style, { width: `${side}px`, height: `${side}px`, marginLeft: `${-side / 2}px`, marginTop: `${-side / 2}px` })
  }
  layoutHost()

  const facade = await new Slatebox.slate({
    container: canvas.id,
    containerStyle: presented.options?.containerStyle || {},
    viewPort: { allowDrag: false, useInertiaScrolling: false, showGrid: false },
    name: name || 'Presentation',
    showbirdsEye: false, showMultiSelect: false, showUndoRedo: false, showZoom: false, showLocks: false, showAddNodes: false,
    allowCollaboration: false, autoResizeNodesBasedOnText: false,
  }, { onInitCollaboration: async () => null, onCanvasClicked: () => {}, onFollowLink: (link) => followWebLink(link) }).init()
  const slate = facade.v2 || facade
  // The engine behind the stage, for checks that read the notes as drawn (never enumerable).
  Object.defineProperty(root, 'sbpSlate', { value: slate, configurable: true })
  // Learn mode: the engine's own live region says editor words ("Node added: DeepMind again" as a stop's board draws,
  // "Node selected: …" on a card), which a learner should never hear (TEST keyboard walk K3, 2026-12-06). The player
  // says its own: the stop as it settles, the keyboard row's moves, the check strip's grade.
  if (learning && typeof slate.announce === 'function') slate.announce = () => {}
  // Where 3D is on, the arrows are the talk's: with nothing in focus, as on a published page just opened, the slate walked
  // its notes with them, and Next did nothing until something was pressed. (Off, a talk is as it was before 3D.)
  if (lift && !learning) slate.claimArrowKeys?.(() => true)
  // The camera moves as one composited layer (gpuCamera.mjs): a flight, a pan or a zoom moves the picture on the GPU and
  // the slate is drawn again once it settles. Attached before anything pins the view cull and before the slate loads.
  const gpu = await composeCamera(slate, { storage: () => doc.defaultView?.localStorage })
  // The view cull (viewCull.mjs) on a big slate from the start, not once the whole slate has loaded and been measured
  // (course-perf 2026-12-07: gpt-from-scratch's 1,072 notes were all laid out, measured and styled before it came on,
  // 22-29 s at 4x CPU). Asked for before the slate loads, so its code arrives meanwhile; the engine sets aside what is far from
  // the view as the load ends (loadJSON refreshes it), the first stop pinned (the host's `start`) so it is laid out for
  // the first cut. Notes set aside measure as nothing: the engine lays one out for its own text fit (unculled).
  const early = (presented.nodes?.length || 0) >= CULL_MIN_NOTES
  const startBox = Number.isInteger(start) ? deck.steps?.[start]?.box : null
  let startPinned = false
  let culling = null
  // Camera flights under way (goTo): the set-aside notes' centring below waits for none
  let flying = 0
  if (early) {
    if (startBox) { pinView(slate, startBox); startPinned = true }
    culling = cullView(slate, { count: false })
  }
  // (learn mode: what follows the load runs in tasks of its own too: `learnPause`, the course TBT pass of 2026-12-14)
  const learnPause = learning ? browserPause(win0) : null
  const clock = () => (win0?.performance?.now?.() ?? Date.now())
  // Every note drawn in its own face from the start, as the canvas draws it (slateFaces.mjs), so
  // the player wraps each note's words exactly as the canvas does.
  const facesBefore = await loadSlateFaces(presented, { doc })
  // learn mode loads the course slate in slices (loadPresentedInSlices); a deck loads as it always did
  if (learning) await loadPresentedInSlices(slate, presented, { pause: browserPause(win0), now: clock })
  else await slate.loadJSON(presented, false, true)
  try { if (learning) slate.enablePanZoom?.(); else slate.disablePanZoom?.() } catch { /* already off */ }
  // The faces the notes are drawn in, as the canvas loads them (the slate's own fonts).
  try { await slate.loadAllFonts?.() } catch { /* fonts are a nicety */ }
  try { await doc.fonts?.ready } catch { /* ignore */ }
  if (culling) await culling
  // Each note's words centred and fitted again now that every face is in: the notes laid out now (in the view, the first
  // stop), and the ones the cull set aside a few at a time while the page is idle (each laid out for its own measure),
  // only if a face came in after the notes were drawn (each note was centred in the faces of its time as it was drawn).
  const facesCame = facesBefore < 0 || facesLoaded(doc) !== facesBefore
  const later = []
  const inView = []
  slate.nodes?.allNodes?.forEach((node) => {
    if (node?.svgGroup?.node?.hasAttribute?.(CULLED)) { if (facesCame) later.push(node) }
    else inView.push(node)
  })
  // learn mode: in slices of their own (a course's first stop lays out a few dozen notes: 40 ms of a phone's main thread
  // at 4x, which ran in the same task as the settle, the first board and the first cut: one task of 0.5 s)
  await eachInSlices(inView, (node) => { try { node.centerText?.() } catch { /* a note without words */ } }, { pause: learnPause, now: clock })
  const stopCentring = later.length ? centreLater(win0, later, () => flying > 0) : null

  const camera = slate.camera
  camera.configure({ viewport: size, rollHost: roll, hostSide: side })
  const nodeEl = (id) => slate.nodes?.one?.(id)?.svgGroup?.node || canvas.querySelector(`g[data-node-id=${JSON.stringify(String(id))}]`)
  const ids = presented.nodes.map((node) => String(node.options?.id)).filter((id) => id && id !== 'undefined')
  // Where each note is and which are labels: what keeps a lit note's ground and row lit.
  const notes = slateNoteBoxes(presented.nodes, { background: stageSurface(deck, presented) })
  // The steps' lifts, what went wrong with 3D (from then on the talk is flat), and the steps that stay flat for now.
  const lifts = lift && !learning ? deck.steps.map(liftedStep) : []
  let failed = ''
  const stays = new Set()
  // The shape the picture is made for, when it is made for one (the option shape, or setShape): { narrow }, tall or square. How its steps in 3D are framed: sceneFrame.mjs.
  let shape = made
  /** The step as it plays here: one laid out for a phone in 3D has its words over its drawing while it is flat (flatOnPhone; one that plays by a clock finds its own room: timed/drive.mjs aside). */
  const flats = new Map()
  let gliding = null // (glide)
  const wentWords = new Set() // the words that are off the screen meanwhile
  let time = null // { index, ends }: a step that plays by itself, and when it is over (goTo)
  const whole = new Set() // (fitTime)
  const played = (index) => {
    if (learning || timed || !isTall(size()) || (lifts[index] && !failed && !stays.has(index))) return deck.steps[index]
    const still = Boolean(calm || shape || whole.has(index)), key = `${index} ${size().w} ${still}`
    if (!flats.has(key)) flats.set(key, flatOnPhone(deck.steps[index], notes.boxes, { width: size().w, still }))
    return flats.get(key)
  }
  // On a phone a step's words stand where the deck puts them for one; on any other screen, where the slate has them.
  const homes = new Map()
  const cleared = new Map() // (framedStep)
  function placeNotes() {
    const places = learning ? new Map() : placesOn({ steps: deck.steps.map((_step, k) => played(k)) }, size())
    let moved = false
    for (const id of new Set([...homes.keys(), ...places.keys()])) {
      const box = notes.boxes.get(id)
      if (!box) continue
      if (!homes.has(id)) homes.set(id, { x: box.x, y: box.y })
      const { x, y } = places.get(id) || homes.get(id)
      if (box.x === x && box.y === y) continue
      Object.assign(box, { x, y })
      slate.nodes?.one?.(id)?.position?.(x, y)
      moved = true
    }
    if (moved) { cleared.clear(); slate.viewCull?.refresh?.() }
    return moved
  }
  placeNotes()
  // The slate as this screen has it: a deck that shows one thing at a time flies out of 3D over its flat cards, which on a
  // phone stand where the deck puts them for one. (Another deck's words come in once the camera has landed.)
  const asPlaced = () => (!deck.scenes || !homes.size ? presented : { ...presented, nodes: presented.nodes.map((node) => {
    const id = String(node.options?.id), box = homes.has(id) && notes.boxes.get(id)
    return box ? { ...node, options: { ...node.options, xPos: box.x, yPos: box.y, ...('x' in node.options && { x: box.x, y: box.y }) } } : node
  }) })

  let current = -1
  let flight = null
  let steady = null // (timed)
  // What the host's own controls cover along the bottom: the camera keeps above it.
  let inset = 0
  // What the words the page itself writes over each step cover, by step (setWords): along the top (the camera keeps below them), or at
  // the foot, over the controls (it keeps above them).
  let over = [], under = []
  // What of the page's lies over the stage, as rectangles on it (setCovers): { all: [rect], steps: [a step's own words, by step] }.
  let covers = null
  let framedBefore = null // they changed during a flight: what the camera flies to (uncover, once it lands)
  // Learn mode: the course bar's height along the top (the camera keeps below it).
  let top = 0

  const creditOf = (index) => stepCredit(deck.steps[index]?.credits)
  // A long credit, or the credits of several pictures, may take more rows than the camera leaves free under a step (70 pixels, stepTarget): the step's own words
  // then stand that much higher, by step, for the screen it was measured on. The host's bar may come and go: its gap (16) is always counted.
  // Where the step's words stand at the foot, the credit is over them (--sbp-words), so one picture's needs its room there too.
  const rooms = new Map()
  const insetAt = (index) => {
    const foot = under[index] || 0
    if (learning || timed || shape || (deck.scenes && isPhoneScreen(size())) || !deck.steps[index]?.credits?.length) return inset
    const { w, h } = size()
    const key = `${index} ${w} ${h} ${foot}`
    if (!rooms.has(key)) {
      const probe = credit.cloneNode()
      probe.removeAttribute('data-presentation-credit')
      probe.style.visibility = 'hidden'
      probe.textContent = creditOf(index)
      root.append(probe)
      const high = probe.offsetHeight
      probe.remove()
      // (not laid out yet: asked again the next time)
      if (!high) return inset
      rooms.set(key, Math.max(0, foot + Math.ceil(high) + CREDIT_CLEAR - Math.max(70, foot)))
    }
    return inset + rooms.get(key)
  }

  // What the camera frames on a step: the same target the exports' slides are taken from
  // (presentationCamera.mjs), so a downloaded deck shows where the camera comes to rest here.
  // Learn mode: a stop with a closer framing for a phone frames that there (learnMode.mjs stopBox).
  const onScreen = (step) => {
    if (!learning || !step?.narrow) return step
    const box = stopBox(step, size().w)
    return box === step.box ? step : { ...step, box }
  }
  // A phone frames a step's phone box when the deck gives one (stepForScreen); every other screen, the step's box. In
  // present mode a phone frame never cuts one of the step's notes (it grows to hold them); learn mode frames its stops.
  // And no words of the notes around it lie half under the caption, the bar or the badge (clearStep): they come into the
  // frame too, or step aside on that step (asideOn).
  const optionsOf = new Map(presented.nodes.map((node) => [String(node.options?.id), node.options || {}]))
  const coversOf = (index) => (covers ? [...covers.all, ...(covers.steps[index] ? [covers.steps[index]] : [])] : bandsOver(size(), { over: over[index], inset: insetAt(index), foot: under[index] }))
  function framedStep(index) {
    const step = stepForScreen(onScreen(played(index)), size(), { boxes: learning ? null : notes.boxes })
    if (learning || timed || shape || deck.pages || !step) return { step, aside: [] } // (in a video's shape: as the video, which plays by a clock)
    const key = JSON.stringify([size(), insetAt(index), over[index] || 0, under[index] || 0, coversOf(index), step.box]), known = cleared.get(index)
    if (known?.key === key && known.from === played(index)) return known
    const shown = litOn(index), cut = new Set(shown.cut || []), about = [...new Set([...(shown.nodeIds || []), ...(shown.own || [])].map(String))].filter((id) => !cut.has(id))
    const others = besideStep({ about, levels: emphasis({ ...deck, steps: { [index]: shown } }, index, ids, notes), nodes: optionsOf, boxes: notes.boxes, skip: deck.decor || [] })
    const found = { key, from: played(index), ...clearStep(step, size(), { others, covers: coversOf(index), inset: insetAt(index), over: over[index], foot: under[index], calm }) }
    cleared.set(index, found)
    return found
  }
  const targetFor = (index) => stepTarget(framedStep(index).step, { inset: insetAt(index), over: over[index], foot: under[index], calm })
  // The deck as this screen lights step `index`: on a phone a lit note the camera does not show whole is dimmed like a
  // neighbor (litOnScreen), so a hand-written phone frame never shows a half-lit note at its edge. Learn mode lights its
  // own beats.
  const litOn = (index) => (learning ? played(index) : litOnScreen(played(index), size(), notes.boxes, { inset: insetAt(index), over: over[index], foot: under[index], spoken: timed ? played(index).own : null }))
  /** clear: false: also what steps aside while the step is flat (in 3D other notes do: liftStage.mjs). */
  const deckOnScreen = (index, { clear = true } = {}) => {
    const lit = litOn(index), { aside } = clear ? framedStep(index) : { aside: [] }
    const lighted = aside.length ? { ...lit, hide: [...(lit.hide || []), ...aside], aside } : lit
    return lighted === deck.steps[index] ? deck : { ...deck, steps: deck.steps.map((one, k) => (k === index ? lighted : one)) }
  }

  // Each note's and line's opacity as last written: a step writes only what changes, so a flight
  // repaints a few notes, not every one on the slate.
  const shown = new Map()
  let lines = null
  const setOpacity = (el, key, value) => {
    const text = String(value)
    if (shown.get(key) === text) return
    shown.set(key, text)
    // an instant write (hideOwn) fades nothing; the next change fades as before
    if (el.style.transitionDuration && text !== '0') el.style.transitionDuration = ''
    el.style.opacity = text
  }
  function paint(index, { hideOwn = false, override = null } = {}) {
    const levels = emphasis(override ? deck : deckOnScreen(index), index, ids, notes, override)
    const own = new Set(override ? (override.reveal || []) : (deck.steps[index]?.own || []))
    levels.forEach((level, id) => {
      const el = nodeEl(id)
      if (!el) return
      const value = (hideOwn && own.has(id)) || wentWords.has(id) ? 0 : level
      if (shown.get(id) !== String(value)) el.style.transitionDelay = '0ms'
      setOpacity(el, id, value)
    })
    const step = (override ? deck : deckOnScreen(index)).steps[index]
    lineLevels(step, override).forEach((level, k) => setOpacity(lines[k], `line:${k}`, level))
    return own
  }
  /** How strong each line is on a step. */
  function lineLevels(step, override = null) {
    const litList = override ? override.lit : (!step || step.lit === 'all' ? null : step.lit)
    const set = litList ? new Set(litList) : null
    const { dim } = motionOf(deck)
    const away = new Set(override ? [] : deck.pages ? step?.hide : [...(deck.scenes ? step?.hide || [] : linesAway(deck, step)), ...(step?.aside || [])])
    if (!lines) {
      lines = [...canvas.querySelectorAll('[data-source-node-id]')]
      // What a pointer hits beside a line is a faint broad band: where a step hides the line, it would stay as a ghost.
      // (Asked of the deck too: a deck with a step in 3D plays its flat steps the same where this browser or server has no 3D.)
      if (lift || deck.scenes || deck.steps.some((each) => each.lift)) for (const band of canvas.querySelectorAll('[connectortype="hitarea"]')) band.style.display = 'none'
    }
    return lines.map((line) => {
      const ends = [line.getAttribute('data-source-node-id'), line.getAttribute('data-target-node-id')]
      const on = !set || ends.every((id) => set.has(id))
      // a line goes with the notes it joins: none of it stays where the step hides one
      return ends.some((id) => away.has(id)) ? 0 : on ? 1 : override?.dim ?? step?.dim ?? dim
    })
  }

  // The step's own notes set aside at once, without a fade, for a flight on the composited camera (the rest of the step's
  // dims wait for it to land: goTo).
  function hideOwn(index, override = null) {
    const own = new Set(override ? (override.reveal || []) : (deck.steps[index]?.own || []))
    own.forEach((id) => {
      const el = nodeEl(id)
      if (!el || shown.get(id) === '0') return
      el.style.transitionDuration = '0s'
      setOpacity(el, id, 0)
    })
    return own
  }

  // The next page of a design, and the next picture of a deck that shows one thing at a time (deck.scenes), stands there as
  // the camera sets out: it never flies to an empty place. The one before it goes once the camera has landed.
  function showPage(index) {
    const own = new Set(deck.steps[index]?.own || [])
    emphasis(deckOnScreen(index), index, ids, notes).forEach((level, id) => { const el = level > 0 && !own.has(id) && nodeEl(id); if (el) setOpacity(el, id, level) })
  }

  // The step's own notes (a worn style's cards and captions) come in once the camera lands.
  function reveal(index, own, override = null) {
    const levels = emphasis(override ? deck : deckOnScreen(index), index, ids, notes, override)
    ;[...own].forEach((id, k) => {
      const el = nodeEl(id)
      if (!el) return
      el.style.transitionDelay = `${revealDelayMs(k, own.size, { reveal: motion.reveal, calm })}ms`
      setOpacity(el, id, levels.get(id))
    })
  }

  const textOf = new Map(presented.nodes.filter((node) => node.options?.text && !(deck.decor || []).includes(String(node.options.id))).map((node) => [String(node.options.id), String(node.options.text)]))
  function speak(index) {
    const step = deck.steps[index]
    if (!step) return
    const lit = step.lit === 'all' ? [] : step.lit
    const said = [...new Set(lit.map((id) => textOf.get(id)).filter(Boolean))].slice(0, 12)
    // each note's words end without their own full stop, so the sentence ends with one ("two doses.", never "doses..")
    const told = said.map((words) => words.replace(/\s+/g, ' ').trim().replace(/[.;:,]+$/, '')).filter(Boolean)
    // (a design's pages are its steps, and one page alone is no step: designPlay.mjs)
    const last = deck.steps.length, count = deck.pages ? (index < (deck.before ?? 0) ? 'Join by phone.' : deck.steps.length - (deck.before ?? 0) > 1 ? `Page ${index + 1 - (deck.before ?? 0)} of ${deck.steps.length - (deck.before ?? 0)}.` : '') : learning ? `Step ${index + 1} of ${last}.` : index ? `Step ${index} of ${last - 1}.` : 'The opening.'
    spoken.textContent = [count, told.length ? `On screen: ${told.join('; ')}.` : ''].filter(Boolean).join(' ')
  }
  function showCredit(index) {
    credit.textContent = creditOf(index)
    creditOver(index)
  }
  /** (over the step's own words, where they stand at the foot) */
  function creditOver(index) { root.style.setProperty('--sbp-words', `${under[index] || 0}px`) }

  // Where the camera rests on the current step once it lands (rest(), view()); null while flying.
  let rested = null
  // Learn mode's camera journeys: the beat of the current stop the camera is on (or flying to), and each stop's beats
  // as this screen plays them (a phone plays its rests and push-ins). Present mode has one implicit beat per step.
  let beatAt = 0
  // Whether this screen is a phone is decided once, as the notes are laid out (the course player says which layout it
  // took: deck.phone), never by the width now: beatAt is a place in this list, and a phone turned sideways would find its
  // question's place taken by an approach that frames the wide layout.
  const phoneBeats = learning && (deck.phone ?? size().w < 600)
  const beatsAt = (index) => (learning ? playedBeats(deck.steps[index], { phone: phoneBeats }) : [{ id: 'rest', rest: true }])
  /** time: the ms this step has until the next one comes by itself (played by hand: none). */
  async function goTo(index, { instant = false, beat = 'rest', time: has = 0 } = {}) {
    if (!deck.steps[index]) return
    clearTimeout(riseTimer)
    endWay()
    time = has > 0 ? { index, ends: clock() + has } : null
    if (stays.size) { stays.clear(); placeNotes() }
    if (solid && !failed && !instant && current >= 0 && (solid.up() || solid.ready(index))) { await through(index); return }
    solid?.clear()
    const list = beatsAt(index)
    const b = beatIndex(list, beat)
    const from = current
    const same = from === index
    // the move is the one in hand at once: a Next pressed while its boards are drawn goes on from it (index(), beat())
    current = index
    beatAt = b
    if (!learner && fitTime(index, instant || calm || from < 0 ? 0 : FLIGHT_MAX_MS)) placeNotes()
    // learn mode: the boards this move shows are drawn before the camera moves, each in a task of its own (mountLearner
    // prepare: drawn on demand, moves in the order asked); nothing to draw, it goes on in this task
    const ready = learner?.prepare(index, from)
    // the host hears of the move as it is asked, not once its boards are drawn: the bar lights the target and the address
    // names it at once (r8 train: with the boards awaited first, ?step= trailed the press by the drawing again)
    if (ready) {
      const early = list[b]
      onStep?.({ index, step: deck.steps[index], ...(learner ? { beat: b, beatId: early?.id || 'rest', beats: list.length, rest: restIndex(list) } : {}), flying: true })
      await ready
    }
    // Learn mode: the stop's notes stay laid out under the view cull wherever the learner looks (the player measures
    // its question and reveal on screen once an answer comes back: viewCull.mjs).
    if (learning && !same) pinView(slate, deck.steps[index]?.box)
    // present mode: the first stop was pinned for the load; from here the camera's view is what stays laid out
    else if (startPinned && !learning) pinView(slate, null)
    startPinned = false
    rested = null // in flight: no view to keep until the camera lands (view() answers null)
    const step = deck.steps[index]
    const B = list[b]
    if (learner) {
      if (same) learner.shifting(index, b)
      else learner.leaving(index, b)
    }
    const target = learner ? learner.targetFor(index, b) : targetFor(index)
    const pace = motion.pace || 1
    const landedHere = () => current === index && beatAt === b
    // learn mode tells the host the beat too (present mode's events are as they always were)
    const said = () => (learner ? { beat: b, beatId: B?.id || 'rest', beats: list.length, rest: restIndex(list) } : {})
    onStep?.({ index, step, ...said(), flying: true })
    showCredit(index)
    const override = learner ? learner.litFor(index, b) : null
    if (instant || calm || from < 0) {
      paint(index, { override })
      if (!instant && calm && from >= 0) root.animate?.([{ opacity: 0.15 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' })
      await camera.flyTo(target, { arc: 'cut', reduced: calm })
      // the first frame a learner sees is the stop as framed (the cut lands before the slate is shown)
      seen()
      if (learner && !landedHere()) return
      rest()
      if (learner) learner.landed(index, b)
      else speak(index)
      onStep?.({ index, step, ...said(), flying: false })
      if (lift) void readySolid(index)
      void glide(index)
      return
    }
    // With the composited camera the step's dims change once the camera lands: every note fading its opacity is a style
    // pass over the SVG on the main thread each frame (course-perf 2026-12-07: about 4 s of style in 4 flights at 4x CPU,
    // 13-19 fps), which a flight on the GPU no longer pays for anything else. The step's own notes leave at once.
    if (gpu && (deck.pages || deck.scenes)) showPage(index)
    const own = gpu ? hideOwn(index, override) : paint(index, { hideOwn: true, override })
    const controller = new AbortController()
    flight?.abort()
    flight = controller
    flying += 1
    try {
      if (learner && journeyed(index, B)) await flyBeat(index, B, target, controller.signal)
      else if (step.camera?.via === 'overview' && deck.steps[1]?.layout === 'overview') {
        // Homecoming: out through the whole map, then down onto the opening bookend.
        const over = targetFor(1)
        const [out, back] = homecomingMs(pace)
        sound?.onMove?.({ kind: 'flight', step: step.id, ms: out + back, at: clock(), size: 0.8, full: !lifts.some(Boolean) })
        await camera.flyTo({ ...over, roll: (over.roll + target.roll) / 2 }, { arc: 'direct', duration: out, ease: easeIn, signal: controller.signal })
        await camera.flyTo(target, { arc: 'direct', duration: back, ease: easeOut, signal: controller.signal })
      } else {
        const { screens, zoom, side: reachSide } = reach(target)
        const usual = flightMs({ screens, zoom, pace, deep: step.deep })
        const duration = sound?.timeFor?.('flight', usual) ?? usual
        sound?.onMove?.({ kind: 'flight', step: step.id, ms: duration, at: clock(), size: Math.min(1, Math.hypot(screens / 1.5, Math.log2(zoom || 1) / 2)), side: reachSide, full: !lifts.some(Boolean) })
        await camera.flyTo(target, { arc: motion.arc === 'direct' ? 'direct' : 'prezi', duration, signal: controller.signal })
      }
    } catch (error) {
      if (error?.name !== 'AbortError') throw error
      // A newer move or a closed player ends this one here. A refit (the bar's height came in, the screen changed size)
      // only cut the flight short: the camera already stands on this step, so it lands and is lit as after a flight.
      if (controller.signal.aborted || !landedHere()) return
    } finally {
      flying -= 1
    }
    if (!landedHere()) return
    if (gpu) paint(index, { hideOwn: true, override })
    rest()
    reveal(index, own, override)
    if (framedBefore !== null && !flying) uncover(framedBefore)
    if (learner) learner.landed(index, b)
    else speak(index)
    onStep?.({ index, step, ...said(), flying: false })
    if (lift) void readySolid(index, { rest: (own.size ? REVEAL_SPREAD_MS : 0) + FADE_MS + LIFT_REST_MS })
    void glide(index)
  }

  // A drawing too wide to be read whole on a phone held upright (flatOnPhone `across`): once its words have been read the camera
  // goes along it, slowly, to its other end, and comes back to the words. They go before the edge would cut them, and are there
  // again when it is back. Any move of the presentation ends it where it is.
  // While it plays by itself the step is over at `time.ends`: the camera sets out at once and goes one way, as slowly as that lets it, and the
  // words go when the edge comes to them. A step too short for that has its whole drawing standing (fitTime).
  async function glide(index) {
    endWay()
    const far = learner || steady || gone || flying || current !== index || solid?.up() ? 0 : played(index)?.phone?.across
    if (!far) return
    const { signal } = gliding = new AbortController()
    const start = targetFor(index), end = { ...start, bbox: { ...start.bbox, x: start.bbox.x + far } }, screens = far / start.bbox.width
    const fly = (target, duration) => camera.flyTo(target, { arc: 'direct', duration, ease: easeBoth, signal })
    const wordsGo = () => { if (signal.aborted || screens <= GLIDE.margin) return; for (const id of Object.keys(played(index).phone.place)) { const el = nodeEl(id); wentWords.add(id); if (el) { el.style.transitionDelay = '0ms'; setOpacity(el, id, 0) } } }
    try {
      if (time?.index === index) {
        const { ms, edge } = wayInTime({ screens, room: time.ends - clock() }) || wayInTime({ screens, room: Infinity })
        void pause(edge - FADE_MS, signal).then(wordsGo)
        await fly(end, ms)
        return
      }
      const ms = Math.max(GLIDE.least, Math.min(GLIDE.most, GLIDE.screen * screens))
      await pause(GLIDE.read, signal)
      if (signal.aborted) return
      wordsGo()
      await fly(end, ms)
      await pause(GLIDE.look, signal)
      if (signal.aborted) return
      await home(index, ms * GLIDE.back, signal)
    } catch (error) { if (error?.name !== 'AbortError') throw error }
  }
  const pause = (ms, signal) => new Promise((done) => { const timer = setTimeout(done, Math.max(0, ms)); signal.addEventListener('abort', () => { clearTimeout(timer); done() }, { once: true }) })
  /** Back at the words. */
  async function home(index, duration, signal) {
    await camera.flyTo(targetFor(index), { arc: 'direct', duration, ease: easeBoth, signal })
    if (signal.aborted) return
    wentWords.clear()
    paint(index)
  }
  function endWay() { gliding?.abort(); gliding = null; wentWords.clear() }
  /** Whether step `index`, as it plays now, has its whole drawing standing: it plays by itself, and is over before the camera could go along it. → whether that changed */
  function fitTime(index, flight = 0) {
    const was = whole.has(index)
    whole.delete(index)
    const { across = 0, box } = (time?.index === index && played(index)?.phone) || {}
    const words = (deck.steps[index]?.own || []).map((id) => textOf.get(String(id)) || '').join(' ').split(/\s+/).filter(Boolean).length
    if (across && !wayInTime({ screens: across / box.width, words, room: time.ends - clock() - flight })) whole.add(index)
    return whole.has(index) !== was
  }
  /** It plays by itself no longer (stopped, or over): the step stays, so a camera that left its words comes back to them. */
  function byHand() {
    if (!time) return
    time = null
    if (!gliding || flying) return
    endWay()
    const { signal } = gliding = new AbortController()
    home(current, GLIDE.least, signal).catch((error) => { if (error?.name !== 'AbortError') throw error })
  }

  /** Whether a beat flies its own way (a stop of a course with camera journeys): else the step's plain flight. */
  const journeyed = (index, B) => Array.isArray(deck.steps[index]?.beats) && deck.steps[index].beats.length > 0 && Boolean(B)

  /** How far a flight goes: screens travelled and the zoom ratio, from the camera now to `target`. */
  function reach(target) {
    const now = camera.current()
    const to = camera.resolve(target)
    if (!now || !to) return { screens: 1, zoom: 1, side: 0 }
    return { screens: Math.hypot(to.cx - now.cx, to.cy - now.cy) * Math.min(now.scale, to.scale) / Math.max(1, Math.min(size().w, size().h)), zoom: to.scale / now.scale, side: Math.max(-1, Math.min(1, ((to.cx - now.cx) * Math.min(now.scale, to.scale)) / Math.max(1, size().w))) }
  }

  /**
   * One beat's flight (learn mode, camera journeys): a hold does not move; a compound beat flies out through its wide
   * frame and in (the homecoming pair); a pan flies to the start of its path and slides along it at a near-constant
   * scale, eased only at its ends; any other move is one flight, a Prezi arc only for a zoom or an overview that
   * crosses more than a screen and a half (within a region the bump would be decoration).
   */
  async function flyBeat(index, B, target, signal) {
    if (B.move === 'hold') return
    if (B.through) {
      await camera.flyTo(learner.boxTarget(B.through, 'overview'), { arc: 'direct', duration: 1000, ease: easeIn, signal })
      await camera.flyTo(target, { arc: 'direct', duration: 1200, ease: easeOut, signal })
      return
    }
    if (Array.isArray(B.path) && B.path.length) {
      const legs = [...B.path.map((box) => learner.boxTarget(box, 'pan')), target]
      for (let k = 0; k < legs.length; k++) {
        const { screens, zoom } = reach(legs[k])
        const first = k === 0
        const last = k === legs.length - 1
        // a leg that goes nowhere (a walk from the era's head to its first moment frames the same stretch) is no pause
        if (!first && screens < 0.02 && Math.abs(Math.log(zoom || 1)) < 0.02) continue
        const duration = first ? beatDuration({ move: 'pull' }, { screens, zoom }) : beatDuration(B, { screens })
        await camera.flyTo(legs[k], { arc: 'direct', duration, ...(!first && { ease: last ? easeOut : linear }), signal })
      }
      return
    }
    const { screens, zoom } = reach(target)
    const arc = (B.move === 'zoom' || B.move === 'overview') && screens > 1.5 ? 'prezi' : 'direct'
    await camera.flyTo(target, { arc, duration: beatDuration(B, { screens, zoom }), ...(B.move === 'push' && { ease: easeOut }), signal })
  }

  // ── steps in 3D ──
  // Fetched once the first flat step has settled and the page is idle, and only for a deck with a step in 3D. Until its
  // picture of a step is ready, and whenever anything goes wrong, that step is flat.
  let said3d = deck.steps.map((step) => step.lift) // as they are kept, also while turned off
  let solid = null
  let opening = null
  let gone = false
  let riseTimer = null
  let landed = 0 // when the step on screen came to rest
  let arriving = false // whether the host was told of a move to a step in 3D, and not yet that it is there
  let said = '' // what was told last: a step is told once, as it sets out
  const told = (extra) => {
    const event = { index: current, up: Boolean(solid?.up()), ...extra }
    const now = `${event.index} ${event.up}`
    if (now === said && !event.failed && !event.late) return
    said = now
    lift?.onLift?.(event)
  }
  /** A flat canvas that is not turned lies on whole pixels: how far that is from the middle it is laid out about. */
  const nudge = (length) => { const k = win0?.devicePixelRatio || 1, at = (length - side) / 2; return Math.round(at * k) / k - at }
  function flatFrame(cam) {
    const { w, h } = size()
    const frame = viewboxFor(cam, { w, h })
    if (!cam.roll) { frame.x -= nudge(w) * frame.width / w; frame.y -= nudge(h) * frame.height / h }
    return { frame, wide: viewboxFor(cam, { w, h }, side), roll: cam.roll || 0 }
  }
  // (on: another screen it is asked for, which has nothing over it and is wide)
  // (on: the stage a scene is set on, where the step has the camera it was written with, not a video's)
  const restFrame = (index, on = null) => {
    const step = played(index), target = on ? stepTarget(step?.setOn ? { ...step, camera: step.setOn } : step, { calm }) : targetFor(index), cam = cameraFor(target.bbox, on ?? size(), target)
    return on ? { frame: viewboxFor(cam, on), roll: cam.roll || 0 } : flatFrame(cam)
  }
  const idle = () => new Promise((done) => { if (win0?.requestIdleCallback) win0.requestIdleCallback(done, { timeout: 400 }); else setTimeout(done, 50) })
  const toFlat = async (index) => { paint(index); await camera.flyTo(targetFor(index), { arc: 'cut', reduced: true }) }
  function openSolid() {
    opening ||= Promise.resolve().then(lift.load).then(async ({ mountLift, mountView, engine }) => {
      if (gone) { engine.destroy(); return null }
      solid = mountLift({
        root, roll, canvas, slate: asPlaced(), deck, notes, size, surface, dark: darkBackground(surface), reduced: prefersReduced, phone: isPhoneScreen(size()),
        times: { lift: LIFT_MS, move: LIFT_MOVE_MS, settle: LIFT_SETTLE_MS }, mountView, engine, nodeEl, sound,
        liftOf: (index) => lifts[index] || null, saidOf: (index) => said3d[index], levelsOf: (index) => emphasis(deckOnScreen(index, { clear: !lifts[index] }), index, ids, notes), coversOf, asideOf: (index) => framedStep(index).aside,
        restOf: restFrame, homeOf: (id) => homes.get(id) ?? null, shapeOf: () => shape, insetOf: (index) => (deck.steps[index]?.camera?.whole ? 0 : insetAt(index)), overOf: (index) => over[index] || 0, underOf: (index) => under[index] || 0, shown: () => ({ ...flatFrame(camera.current()), index: current, resting: !flying }),
        onFlat: (code) => { failed = code; placeNotes(); if (steady) steady.refit(); else if (current >= 0) void toFlat(current).then(() => glide(current), () => {}); told({ failed: code }) },
      })
      return solid
    }).catch((error) => { failed = error?.message === 'no_webgl' ? 'no_webgl' : 'load_failed'; console.warn('3D could not be opened for this presentation:', error?.message || error); reframe(); told({ failed }); return null })
    return opening
  }
  /** After a step has landed: what it needs to rise, then the next step in 3D, made ready while nothing moves. */
  async function readySolid(index, { at = clock(), rest: still = LIFT_REST_MS } = {}) {
    if (!lift || failed || gone) return
    landed = at
    const next = lifts.findIndex((one, k) => one && k >= index)
    if (next < 0) return
    await idle()
    if (gone || current !== index) return
    const layer = solid || await openSolid()
    if (!layer || gone || current !== index) return
    if (next === index && !layer.up()) {
      const ok = await layer.warm(index)
      if (gone || current !== index || layer !== solid) return
      const why = layer.why(index)
      if (why || !ok || clock() - at > LIFT_WAIT_MS) { stays.add(index); reframe(); told({ late: true, ...(why && { why, again }) }); return }
      clearTimeout(riseTimer)
      riseTimer = setTimeout(() => { if (current === index && !gone && !layer.up()) void through(index, { quiet: true }) }, still)
      return
    }
    if (next !== index) { void layer.warm(next); return }
    const after = lifts.findIndex((one, k) => one && k > index)
    if (after >= 0) void layer.warm(after)
  }
  /** A layer that would not show a step in 3D never will: taken down, and a new one tries for the step on screen. */
  function again() {
    if (gone || failed || current < 0 || solid?.up()) return
    clearTimeout(riseTimer)
    stays.clear(); reframe()
    solid?.destroy(); solid = null; opening = null
    void readySolid(current, { at: Infinity, rest: 0 })
  }
  /** Into, across or out of 3D, in one move. quiet: the step is on screen already, so nobody is told it changed. jump: there at once. */
  async function through(index, { quiet = false, jump = false } = {}) {
    clearTimeout(riseTimer)
    endWay()
    const step = deck.steps[index]
    const from = current
    if (!quiet) { arriving = true; onStep?.({ index, step, flying: true }) }
    const moved = solid.go(index, async () => { if (current === index) await toFlat(index) }, { jump, alone: quiet })
    // (the 3D layer has read the flat step on screen by now: from here the presenter is on the new one)
    current = index
    // on its way: nothing is waited for any more
    if (lifts[index] && solid.ready(index)) told({ up: true })
    flight?.abort()
    showCredit(index)
    const there = await moved
    if (gone || current !== index || (!there && !failed)) return
    // (a scene changed on the way there: this move is the one that arrives)
    if (from !== index || arriving) speak(index)
    if (arriving) { arriving = false; onStep?.({ index, step, flying: false }) }
    told()
    void readySolid(index)
    void glide(index)
  }
  /** Each step's lift, changed while the talk plays: the step on screen rises or settles where it is. */
  function setLifts(list) {
    if (!lift || learning) return
    const next = deck.steps.map((_step, k) => liftedStep({ lift: list?.[k] }))
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), exact = (all) => all.map((one) => one?.exact ?? null)
    // told of what the hand on the scene already did (scene.rest): it is on its way
    const known = solid && same(next, lifts) && same(exact(deck.steps.map((_step, k) => list?.[k])), exact(said3d))
    said3d = deck.steps.map((_step, k) => list?.[k])
    if (known) return
    next.forEach((one, k) => { lifts[k] = one })
    stays.clear()
    if (solid?.up()) placeNotes(); else reframe()
    solid?.changed()
    if (current < 0) return
    if (failed) { if (lifts[current]) told({ failed }); return } // asked for again: said again
    if (solid?.up()) { if (lifts[current]) void readyThen(current); else void through(current, { quiet: true }) }
    else void readySolid(current, { at: Infinity, rest: 0 }) // asked for just now: however long it takes
  }
  function remeasure() {
    if (!solid || steady) return
    clearTimeout(riseTimer)
    solid.resize(current)
    // measured for another screen: made ready again. A step about to rise still does; one that stayed flat stays so.
    void readySolid(current, { at: landed })
  }
  /** What the editor of scenes does to the step on screen: held, turned and lit by hand; `rest` lets it go back to its place. */
  const scene = {
    /** → whether it can be turned all the way round and lit; null: no 3D here */
    async open() { const layer = solid || await openSolid(); return layer && !failed ? { free: await layer.free() } : null },
    hold: async (lift) => (solid?.up() ? solid.hold(lift) : null),
    hand: (to) => solid?.hand(to),
    seen: () => solid?.seen() ?? null,
    /** The light it is in, one of LIFT_LOOKS, also where nobody chose it; `auto`: the one it has while nobody does. */
    look: (auto) => (current >= 0 ? solid?.look(current, auto) ?? null : null),
    /** `lift`: what the step keeps (null: it plays flat). */
    rest(lift) {
      lifts[current] = liftedStep({ lift })
      if (solid?.up()) placeNotes(); else reframe()
      if (!solid) return
      solid.changed()
      if (lifts[current]) void readyThen(current); else if (solid.up()) void through(current, { quiet: true })
    },
    /** On step `index` as it stands, at once, to play the move that comes after it: from one step in 3D to another nothing flat shows. */
    async jump(index) {
      if (!solid?.up() || failed || !lifts[index]) { await controller.goTo(index, { instant: true }); await controller.raise(); return }
      clearTimeout(riseTimer)
      if (stays.size) { stays.clear(); placeNotes() }
      await through(index, { jump: true })
    },
    /** A flat step begins to rise under the hand. → whether it is in 3D now */
    async standUp(lift) {
      const index = current
      const layer = solid || await openSolid()
      if (!layer || failed || gone || current !== index) return false
      lifts[index] = liftedStep({ lift }); stays.delete(index); reframe(); layer.changed()
      if (!(await layer.warm(index)) || gone || current !== index) return false
      clearTimeout(riseTimer)
      void through(index, { quiet: true })
      return true
    },
    /** The step on screen as a small picture, or null while it is flat or on its way. */
    picture: async (w, h) => (solid?.up() && !gone ? solid.snapshot(w, h).catch(() => null) : null),
  }
  /** Seen another way: at once while it is still on its way there, else as soon as it is drawn. */
  async function readyThen(index) { if ((solid.midway(index) || await solid.warm(index)) && current === index && !gone) void through(index, { quiet: true }) }

  // The current step framed anew for the screen as it is now, and lit for it: a phone lights only what it shows whole
  // (deckOnScreen), so a phone turned sideways lights the notes that came into sight. Cut short in a flight, the step's
  // own notes stay away until it lands (goTo). Learn mode lights its own beats.
  function refit() {
    if (steady) { steady.refit(); return }
    if (current < 0 || learner?.paused()) return
    endWay()
    if (!learner) paint(current, { hideOwn: flying > 0 })
    const index = current
    Promise.resolve(camera.flyTo(learner ? learner.targetFor(current, beatAt) : targetFor(current), { arc: 'cut' })).then(() => { rest(); void glide(index) }, () => {})
  }

  /** The notes and the camera where this screen has the step now, when how it plays has changed under it (only a phone's own places do). */
  function reframe() { if (current >= 0) fitTime(current); if (placeNotes() && !flying) refit() }

  function resize() {
    hostSize = null
    layoutHost()
    if (current >= 0) fitTime(current)
    placeNotes()
    camera.configure({ hostSide: side })
    refit()
    // The engine watches its canvas too and keeps the zoom it finds: done a moment later, it zoomed the step framed here
    // once more. It takes the new size now (turned as the step leaves it, for it measures the canvas as turned), then the
    // step is framed.
    if (slate.resizePanZoom) { slate.resizePanZoom(); refit() }
    remeasure()
  }

  // Where the camera rests on the current step (its viewbox once it lands), so view() can tell a learner who looked
  // around (learn mode's explore) from one who stayed. Learn mode only: present mode reads nothing more from the
  // canvas than it always did (it is unchanged, and view() answers null there).
  function rest() {
    if (!learner) return
    try { rested = slate.canvas?.viewbox?.() || null } catch { rested = null }
    learner.frame(current)
  }
  /**
   * The box of the slate on screen, in slate units, when the camera is away from where the step framed it (the learner
   * panned or zoomed to explore), else null. What a course saves to resume there (course-resume.mjs cam.viewbox).
   */
  function view() {
    if (current < 0) return null
    let vb = null
    try { vb = slate.canvas?.viewbox?.() } catch { return null }
    // still flying to the step (Close mid-flight): the step's own framing is the place, not a frame of the flight
    if (!vb?.width || !side || !rested?.width) return null
    const tol = Math.abs(rested.width) * 0.01
    if (Math.abs(vb.x - rested.x) <= tol && Math.abs(vb.y - rested.y) <= tol && Math.abs(vb.width - rested.width) <= tol) return null
    const { w, h } = size()
    const k = vb.width / side
    const cx = vb.x + vb.width / 2
    const cy = vb.y + vb.height / 2
    return { x: cx - (w * k) / 2, y: cy - (h * k) / 2, width: w * k, height: h * k }
  }
  /** Show `box` (a saved view) at once: a resume puts the camera back where the learner left it, on any screen. */
  async function look(box) {
    if (!box || !(box.width > 0) || !(box.height > 0)) return
    // away from the step: a flight still on its way there ends here, it does not land (goTo)
    flight?.abort()
    endWay()
    await camera.flyTo({ bbox: { x: box.x, y: box.y, width: box.width, height: box.height }, fill: 1, roll: 0 }, { arc: 'cut' })
  }

  function destroy() {
    gone = true
    clearTimeout(riseTimer)
    solid?.destroy()
    flight?.abort()
    endWay()
    try { gpu?.destroy() } catch { /* gone */ }
    stopCentring?.()
    sizeWatch?.disconnect()
    learner?.destroy()
    try { camera.stop() } catch { /* gone */ }
    try { facade.destroy?.() ?? slate.destroy?.() } catch { /* gone */ }
    root.remove()
  }

  function setInset(px) {
    const next = Math.max(0, Math.round(Number(px) || 0))
    if (next === inset) return
    inset = next
    root.style.setProperty('--sbp-inset', `${inset}px`)
    refit()
    remeasure()
  }

  /** foot: the words stand over the controls, and `list` is how high they come above them; else, how far down from the top. */
  function setWords(list = [], { foot = false } = {}) {
    const next = list.map((px) => Math.max(0, Math.round(Number(px) || 0)))
    if (String(next) === String(foot ? under : over) && !(foot ? over : under).length) return
    over = foot ? [] : next
    under = foot ? next : []
    creditOver(current)
    refit()
    remeasure()
  }

  function setShape(next = null) {
    if (JSON.stringify(next) === JSON.stringify(shape)) return
    shape = next
    resize()
  }
  function setCovers(next = null) {
    if (JSON.stringify(next) === JSON.stringify(covers)) return
    const was = current >= 0 && !learner ? JSON.stringify(targetFor(current)) : ''
    covers = next
    if (learner) return
    if (flying) framedBefore ??= was; else uncover(was)
  }
  /** The badge came or went: the step stays where it is, unless its frame is another one now (`was`: the one it had). */
  function uncover(was) {
    framedBefore = null
    if (current < 0) return
    if (!steady && JSON.stringify(targetFor(current)) === was) paint(current); else refit()
    remeasure()
  }

  // Learn mode: the learner's controls, the boards that take answers, gates and exploring (none of it in present mode).
  // Drawn in a task of its own (its first stop's boards each in one more: mountLearner).
  if (learnPause) await learnPause()
  const learner = learning ? await mountLearner({
    doc, root, canvas, slate, camera, deck, calm, size, options: learnerOptions(learnOptions, slateJSON), goTo: (i, o) => goTo(i, o), current: () => current, noteBoxes: notes.boxes, start,
    beat: () => beatAt, beatsAt, frameOf: (pseudo) => stepTarget(pseudo, { inset, calm }),
    side: () => side, insets: () => ({ top, inset }), base: (index) => targetFor(index), endFlight: () => flight?.abort(), onTop: (px) => {
      const next = Math.max(0, Math.round(Number(px) || 0))
      if (next === top) return
      top = next
      if (current >= 0 && !learner.paused()) Promise.resolve(camera.flyTo(learner.targetFor(current, beatAt), { arc: 'cut' })).then(rest, () => {})
    },
    // the stop on screen framed anew where it is, a short way and not a cut: what it shows has grown (an explanation)
    ease: () => {
      if (current < 0 || flying || learner.paused()) return
      pinView(slate, deck.steps[current]?.box)
      Promise.resolve(camera.flyTo(learner.targetFor(current, beatAt), calm ? { arc: 'cut', reduced: true } : { arc: 'direct', duration: SETTLE_MS, ease: easeBoth })).then(rest, () => {})
    },
  }) : null

  // The view cull (viewCull.mjs): on a big slate the notes far outside the view leave layout and paint, so flights, pans
  // and zooms cost what the view shows. A big slate's came on before it loaded (above); this one is for a slate that has
  // grown past CULL_MIN_NOTES since (its boards drawn). Not awaited: the cull is fetched on first use.
  if (!early) cullView(slate)

  const controller = {
    goTo, index: () => current, resize, setInset, setWords, setCovers, setShape, byHand, view, look, destroy, slate, reduced: calm,
    ...(lift && !learning && {
      setLifts,
      scene,
      lifted: () => Boolean(solid?.up()),
      canLift: () => !failed,
      // another slate is next: down first, and its graphics given back (one 3D view on a page)
      async lower() {
        clearTimeout(riseTimer)
        endWay()
        if (!solid) return
        if (solid.up()) {
          const kept = lifts.splice(0)
          await solid.go(current, () => toFlat(current))
          lifts.push(...kept)
        }
        solid?.destroy(); solid = null; opening = null
      },
      /** The step on screen in 3D at once, with no move: its slate was changed while it stood there. → whether it does */
      async raise() {
        const index = current
        const layer = solid || await openSolid()
        if (!layer || !lifts[index] || !await layer.warm(index) || gone || current !== index || layer.up()) return false
        clearTimeout(riseTimer)
        const there = await layer.pose(index)
        told()
        void readySolid(index)
        return there
      },
      /** Step `index` in 3D at once, for a still (its picture, and the words over it), or null when it stays flat. */
      async still(index, options) {
        const layer = solid || await openSolid()
        if (!layer || !lifts[index]) return null
        await goTo(index, { instant: true })
        clearTimeout(riseTimer)
        return await layer.pose(index, options) ? layer : null
      },
    }),
  }
  if (timed && !learning) {
    steady = timed({
      root, roll, camera, gpu, size, deck, surface, reduced: calm, arc: motion.arc === 'direct' ? 'direct' : 'prezi', nodeEl, lineEl: (k) => lines[k], setOpacity,
      // (all: none is dimmed for the frame a phone has for the step: its notes stand elsewhere)
      levelsOf: (index, all) => emphasis(all ? deck : deckOnScreen(index), index, ids, notes), linesOf: (index, all) => lineLevels((all ? deck : deckOnScreen(index)).steps[index]),
      cameraOf: (index) => camera.resolve(targetFor(index), calm),
      targetOf: targetFor, pin: (ids) => pinView(slate, aroundNotes(ids, notes.boxes)), calm, boxes: notes.boxes, options: new Map(presented.nodes.map((node) => [String(node.options?.id), node.options])),
      liftOf: (index) => (failed ? null : lifts[index] || null), openSolid: async () => (failed || !lift ? null : solid || openSolid()),
      onStep(index) { if (current === index) return; current = index; showCredit(index); onStep?.({ index, step: deck.steps[index], flying: false }) },
    })
    controller.timed = steady
  }
  return learner ? { ...controller, beat: () => beatAt, ...learner.api, mode: 'learn' } : controller
}

/**
 * Centre and fit `nodes`' words (node.centerText) a few at a time while the page is idle (requestIdleCallback, else a
 * timer), at least one note a turn, none while `busy()` (a camera flight: each set-aside note is laid out for its measure,
 * a forced layout in the middle of a frame). → a function that stops it.
 */
export function centreLater(win, nodes, busy = () => false) {
  let k = 0
  let handle = null
  const idle = typeof win?.requestIdleCallback === 'function'
  const run = (deadline) => {
    handle = null
    if (busy()) { schedule(); return }
    const until = Date.now() + 8
    // at most 8 ms a turn (an idle period may offer 50: a press in the middle of it would wait), and only while idle
    const more = typeof deadline?.timeRemaining === 'function' ? () => Date.now() < until && deadline.timeRemaining() > 1 : () => Date.now() < until
    do {
      try { nodes[k]?.centerText?.() } catch { /* a note without words, or gone */ }
      k += 1
    } while (k < nodes.length && more())
    if (k < nodes.length) schedule()
  }
  const schedule = () => { handle = idle ? win.requestIdleCallback(run) : setTimeout(run, 50) }
  schedule()
  return () => {
    k = nodes.length
    if (handle == null) return
    if (idle) win.cancelIdleCallback?.(handle)
    else clearTimeout(handle)
    handle = null
  }
}

/**
 * The note a learner writes in that Enter was pressed on (a reflection's card: the slate's editsWhileViewOnly), not yet
 * open for typing, or null.
 */
export function writeCardOf(event, slate) {
  if (!event || event.key !== 'Enter' || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat) return null
  const id = event.target?.closest?.('g[data-node-id]')?.getAttribute?.('data-node-id')
  const node = id ? slate?.nodes?.one?.(id) : null
  if (!node || typeof node.editor?.startInline !== 'function' || node.editor.isInlineEditing?.()) return null
  return slate.editsWhileViewOnly?.(node) ? node : null
}

/** The board kinds that draw with a kit (slateboxjs/boards kitFor): the business boards, a nested board, an axis. */
export const KIT_KINDS = Object.freeze(new Set(['launch-plan', 'hiring-plan', 'pipeline', 'budget', 'nest', 'grid', 'axis']))

/**
 * The learn options as the learner reads them: `boards` may be a list, or `(slateJSON) => list` (a course on several
 * slates: each slate attaches its own boards; the function is given the slateJSON this presenter was mounted with).
 */
export function learnerOptions(options, slateJSON) {
  const own = options || {}
  if (typeof own.boards !== 'function') return own
  let boards = []
  try { boards = own.boards(slateJSON) || [] } catch { boards = [] }
  return { ...own, boards: Array.isArray(boards) ? boards : [] }
}

/**
 * Learn mode's part of the presenter: the learner's controls (Back, Next, where they are, the gate's words, the "Back to
 * step n" pill), the smart component boards (only the current stop's take answers), gates, exploring and its keys.
 * Everything it adds to the page is player chrome beside the canvas; nothing it does reaches the slate or its room.
 */
async function mountLearner({ doc, root, canvas, slate, camera, deck, calm, size, options, goTo, current, side, insets, base, endFlight, onTop, ease = () => {}, noteBoxes = new Map(), beat = () => 0, beatsAt = null, frameOf = null, start = null }) {
  const steps = deck.steps
  const count = steps.length
  const win = doc.defaultView || null
  const { boards: specs = [], attach = null, kitFor = null, onAnswer = null, isMet = null, onExplore = null, paletteOf = null, go = null, topFor = null, keyAnswered = null, place = null, heldFor = null } = options
  // Where Next, Back and the pill move: this presenter, or the host's own move (a stack of slates, liveDeckStack.mjs,
  // moves between slates, so a Next at a door drills into the next slate)
  const move = typeof go === 'function' ? go : goTo
  // What the presenter knows of each component: answered, passed, tries (the host's setGate and the learner's moves).
  const state = new Map()
  // Each station's sizes from before (api.fit)
  const laidOut = new Map()
  let paused = false
  let flying = false
  let gesture = null
  let exploreTimer = null

  // The learner's controls: player chrome over the canvas's corner, never on the slate.
  const make = (tag, attrs = {}, text = '') => {
    const el = doc.createElement(tag)
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    if (text) el.textContent = text
    return el
  }
  const gateId = `${canvas.id}-gate`
  const controls = make('div', { class: 'sbp-learn-controls', role: 'group', 'aria-label': LEARN_WORDS.controls, 'data-learn-controls': '' })
  const backButton = make('button', { type: 'button', 'data-learn-back': '' }, LEARN_WORDS.back)
  const where = make('span', { class: 'sbp-learn-where', 'data-learn-where': '', 'aria-hidden': 'true' })
  const nextButton = make('button', { type: 'button', 'data-learn-next': '', 'aria-describedby': gateId }, LEARN_WORDS.next)
  // camera journeys: on an approach beat, a way straight to the stop's rest (player chrome, as the Back pill is)
  const skipButton = make('button', { type: 'button', 'data-learn-skip': '' }, LEARN_WORDS.skipQuestion)
  skipButton.hidden = true
  controls.append(backButton, where, skipButton, nextButton)
  const gateNote = make('div', { class: 'sbp-learn-gate', id: gateId, 'data-learn-gate': '' })
  gateNote.hidden = true
  const pill = make('button', { type: 'button', class: 'sbp-learn-resume', 'data-learn-resume': '' })
  pill.hidden = true
  // The matte: the stop on screen is kept to itself (its neighbors on the slate sit under the era's ground) while the
  // camera rests on it; exploring lifts it, so the learner sees the whole slate as they pan.
  const matte = make('div', { class: 'sbp-learn-matte', 'data-learn-matte': '', 'aria-hidden': 'true' })
  matte.hidden = true
  // What the learner hears: the stop as it settles, and why Next is held (said again on each press).
  const said = make('div', { class: 'sbp-sr', 'aria-live': 'polite', 'aria-atomic': 'true', 'data-learn-spoken': '' })
  root.append(matte, controls, gateNote, pill, said)
  // What the controls take of a phone's foot, as drawn (larger text makes them taller): a stop is framed above them.
  let foot = 0
  const footWatch = typeof win?.ResizeObserver === 'function' ? new win.ResizeObserver(() => {
    const was = foot
    foot = Math.max(0, root.clientHeight - controls.offsetTop + 4)
    if (foot > 70 && foot !== was && size().w < 600) settle()
  }) : null
  footWatch?.observe(controls)
  // The controls wear the stop's era (paletteOf(step): { bg, bg2, ink, accent }): Next and the pill in its accent with
  // the era's ground for their words, Back and the gate's words on its second ground, so they read on any era's slate.
  let worn = ''
  const wear = (index) => {
    const p = typeof paletteOf === 'function' ? plainColors(paletteOf(steps[index])) : null
    if (!p?.accent || !p?.bg) return
    const key = `${p.accent}|${p.bg}|${p.bg2}|${p.ink}`
    if (key === worn) return
    worn = key
    root.style.setProperty('--sbp-learn-accent', p.accent)
    root.style.setProperty('--sbp-learn-matte', p.bg)
    root.style.setProperty('--sbp-learn-on-accent', p.bg)
    root.style.setProperty('--sbp-learn-ink', p.ink || '#ffffff')
    root.style.setProperty('--sbp-learn-chip', `color-mix(in srgb, ${p.bg2 || p.bg} 88%, transparent)`)
    root.style.setProperty('--sbp-learn-chip-hover', p.bg2 || p.bg)
    if (p.ink) root.style.setProperty('--sbp-ink', p.ink)
  }
  let sayTimer = null
  const say = (words) => {
    said.textContent = ''
    if (sayTimer) clearTimeout(sayTimer)
    // cleared first, then set: the same words said twice in a row are announced twice
    sayTimer = setTimeout(() => { sayTimer = null; said.textContent = words }, 30)
  }

  // A board's kit, by the board's own kind (model.kind): only the kinds that draw with one; null for any other (a board
  // of columns, a ranking, a flow) and for a kit that has not loaded (kitFor throws), so the board still draws.
  const kitOf = (spec) => {
    const kind = spec?.model?.kind
    if (typeof kitFor !== 'function' || !KIT_KINDS.has(kind)) return null
    try { return kitFor(kind) || null } catch { return null }
  }
  // The smart components: real boards on the slate in answering mode, view-only until their stop is the current one.
  // Their one instruction line (the engine's lesson title) is set in the course's display face, as its prompts are.
  const display = specs.map((spec) => spec?.style?.headerFontFamily).find((family) => family && loadsNothing(family))
  if (display) root.style.setProperty('--slatebox-board-display-font', display)
  const boards = new Map()
  const scopes = new Map()
  // Boards not drawn yet, by id (course cold load, 2026-12-13): a course slate's 24 boards were all drawn before its first
  // stop (757 nodes, 1.6 s of a phone's main thread at 4x). Now the first stop's boards are drawn before its cut, every
  // other board just before the camera moves to a stop that shows it (ensure, from goTo), when asked for (board(id): a
  // learner's saved answers drawn into it), and, once the learner has used the page, the next stops' while it is idle.
  const waiting = new Map()
  for (const spec of specs) if (spec?.id && spec.model && !waiting.has(String(spec.id))) waiting.set(String(spec.id), spec)
  // A board is drawn as one document load (holdUntilLoaded) until its notes are all made, then the lines go under the
  // notes once (keepLinesUnderNotes): drawn outside a load, each of its notes put every line of the slate back under
  // every note as it was placed (Slate nodeGeometryChanged), 0.8 s of a phone's main thread for one board at 4x.
  function asOneLoad(draw) {
    if (typeof slate?.holdUntilLoaded !== 'function') return draw()
    let settle
    slate.holdUntilLoaded(new Promise((resolve) => { settle = resolve }))
    let board = null
    try { board = draw() } finally {
      Promise.resolve(board?.whenDrawn?.()).catch(() => {}).then(() => {
        settle()
        try { slate.keepLinesUnderNotes?.() } catch { /* an older engine */ }
      })
    }
    return board
  }
  // A board not drawn yet, as the host sees it (board(id)): what it is asked (a learner's saved answers drawn into it,
  // a released truth, an earlier answer) is kept and done once it is drawn, before its stop is shown. Asked for, a board
  // was drawn there and then: a returning learner's saved answers drew every board they had answered in the player's
  // first task.
  const heldCalls = new Map()
  const HELD_CALLS = Object.freeze(['update', 'setLayout', 'setRelease', 'setEarlier'])
  function heldBoard(id) {
    const handle = { id, pending: true }
    for (const method of HELD_CALLS) {
      handle[method] = (...args) => {
        const live = boards.get(id)
        if (live) return live[method]?.(...args)
        if (!heldCalls.has(id)) heldCalls.set(id, [])
        heldCalls.get(id).push([method, args])
        return undefined
      }
    }
    return handle
  }
  function attachOne(id) {
    const spec = waiting.get(id)
    if (!spec || typeof attach !== 'function') return boards.get(id) || null
    waiting.delete(id)
    asOneLoad(() => attachSpec(id, spec))
    const board = boards.get(id) || null
    // what the host asked of it while it waited (board(id): a learner's saved answers), in the order asked
    const asked = heldCalls.get(id)
    heldCalls.delete(id)
    if (board && asked) {
      for (const [method, args] of asked) {
        try { board[method]?.(...args) } catch (error) { console.warn(`The course's board ${id} could not take ${method}.`, error) }
      }
    }
    return board
  }
  function attachSpec(id, spec) {
    try {
      // a board may be shown as its host first draws it (`shown`: a check's first question), its model kept for answers
      const board = attach(slate, spec.shown || spec.model, {
        readOnly: true, answering: true, controls: 'off', chrome: true,
        // learn mode's look (the engine's lesson): one plain instruction line, no editor rule chips; an emptied tray
        // folds (still a place to drop back); headers in the course's display face and the era's colors; a size up
        lesson: true,
        // the board sits just under the slate's own callout and question notes: its title grows a little to read at a
        // stop framed from further out, never the overview's 6x that ran under those notes in every flight
        // (a phone station says how much: course-phone-play.mjs, none at all)
        chromeMaxScale: Number.isFinite(spec.chromeMaxScale) ? spec.chromeMaxScale : 1.6,
        ...(spec.scope && { scope: spec.scope }), ...(spec.origin && { origin: spec.origin }), ...(spec.style && { style: spec.style }), ...(spec.layout && { layout: spec.layout }),
        // a reflection's card shows the learner's own words when they come back (kept for them, never on the board)
        ...(spec.written && { written: spec.written }),
        // a kit board (a timeline, an estimate or a spectrum: kind axis; a tree: kind nest) draws with its kit, found by the
        // board's own kind (never the catalog's: a "timeline" is an axis board)
        ...(kitOf(spec) && { kit: kitOf(spec) }),
        // a paired spectrum: this learner's own earlier answer, so the board draws how far they moved
        ...(spec.earlier && { earlier: spec.earlier }),
        // an axis board answered and graded before: the truth released to this learner (true spots, drift lines)
        ...(spec.model?.kind === 'axis' && spec.release?.truth && { release: { truth: spec.release.truth } }),
        onChange: (model, change) => answer(id, model, change),
      })
      boards.set(id, board)
      if (spec.scope) scopes.set(id, `${spec.scope}:`)
      return board
    } catch (error) {
      console.warn(`The course's board ${id} could not be drawn.`, error)
      return null
    }
  }
  // The part of the slate stop `index` shows: its box and its beats' boxes, and as much again around them (a stop's
  // neighbors show at its edges and along the way in).
  function regionOf(index) {
    const step = steps[index]
    const boxes = [step?.box, step?.narrow, ...(Array.isArray(step?.beats) ? step.beats.map((b) => b?.box) : [])]
      .filter((b) => b && [b.x, b.y, b.width, b.height].every(Number.isFinite) && b.width > 0 && b.height > 0)
    if (!boxes.length) return null
    const x0 = Math.min(...boxes.map((b) => b.x))
    const y0 = Math.min(...boxes.map((b) => b.y))
    const x1 = Math.max(...boxes.map((b) => b.x + b.width))
    const y1 = Math.max(...boxes.map((b) => b.y + b.height))
    const mx = (x1 - x0) / 2
    const my = (y1 - y0) / 2
    return { x0: x0 - mx, y0: y0 - my, x1: x1 + mx, y1: y1 + my }
  }
  /** The boards stop `index` shows, not drawn yet: its own (its gate's, its boards) and any whose corner is in its region. */
  function boardsFor(index) {
    const ids = new Set(stopBoards(steps[index]).filter((id) => waiting.has(id)))
    const region = regionOf(index)
    if (region) {
      for (const [id, spec] of waiting) {
        const o = spec.origin
        if (o && Number.isFinite(o.x) && Number.isFinite(o.y) && o.x >= region.x0 && o.x <= region.x1 && o.y >= region.y0 && o.y <= region.y1) ids.add(id)
      }
    }
    return [...ids]
  }
  /** Draws the boards stop `index` shows, at once. → the boards drawn now. */
  function ensure(index) {
    if (!waiting.size || !steps[index]) return []
    return boardsFor(index).map(attachOne).filter(Boolean)
  }
  const boardPause = browserPause(win)
  // The boards a move needs before the camera goes (goTo awaits it): the target stop's own boards, and once the first stop
  // is on screen, all a move shows (the target's region and the one it leaves). Each board is drawn in a task of its own
  // (a board is 0.1 to 0.2 s of a phone's main thread at 4x: two drawn in the move's task made one task of 0.5 s at the
  // first cut, course TBT pass 2026-12-14). The first cut draws its stop's own boards only: the rest of its region is
  // under the matte at its rest, drawn once the learner uses the page (drawSoon) or before the first move. Moves are
  // prepared in order: one asked for while another is being prepared waits for it. → a promise, or null when there is
  // nothing to draw and nothing in hand (goTo then goes on in the same task, as before).
  let preparing = null
  function prepare(index, from = -1) {
    if (!steps[index]) return null
    const ids = new Set(stopBoards(steps[index]).filter((id) => waiting.has(id)))
    if (from >= 0) for (const k of [from, index]) if (steps[k]) for (const id of boardsFor(k)) ids.add(id)
    if (!ids.size && !preparing) return null
    const before = preparing
    const mine = (async () => {
      if (before) await before.catch(() => {})
      for (const id of ids) {
        if (waiting.has(id)) {
          if (boardPause) await boardPause()
          attachOne(id)
        }
      }
    })()
    preparing = mine
    mine.then(() => { if (preparing === mine) preparing = null }, () => { if (preparing === mine) preparing = null })
    return mine
  }
  if (typeof attach === 'function') {
    // the first stop's own boards (its gate's, its boards: the rest of its region is under the matte at its rest), each in
    // a task of its own; a host that names no first stop (or one past the deck) gets every board drawn at once, as before
    const first = []
    if (Number.isInteger(start) && steps[start]) {
      for (const id of stopBoards(steps[start]).filter((one) => waiting.has(one))) {
        if (boardPause) await boardPause()
        const board = attachOne(id)
        if (board) first.push(board)
      }
    } else first.push(...[...waiting.keys()].map(attachOne).filter(Boolean))
    await Promise.all(first.map((board) => board.whenDrawn?.()).filter(Boolean))
  }
  // Once the learner has used the page (a key, a press, the wheel), the boards of the stops on either side of the one on
  // screen are drawn while the page is idle and no flight is under way, one a turn, so Next rarely waits for one. Never
  // before: a learner who only looks costs nothing more than the first stop.
  let primed = false
  let idleJob = null
  const idleQueue = []
  const later = (fn) => (typeof win?.requestIdleCallback === 'function' ? win.requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 60))
  const cancelLater = (job) => (typeof win?.cancelIdleCallback === 'function' ? win.cancelIdleCallback(job) : clearTimeout(job))
  function drawSoon(index) {
    if (!primed || !waiting.size) return
    // the stop on screen first (its region: what exploring it shows), then the stops on either side
    for (const k of [index, index + 1, index - 1, index + 2]) if (steps[k]) for (const id of boardsFor(k)) if (!idleQueue.includes(id)) idleQueue.push(id)
    if (idleJob !== null || !idleQueue.length) return
    const run = () => {
      idleJob = null
      if (flying) { idleJob = later(run); return }
      while (idleQueue.length && !waiting.has(idleQueue[0])) idleQueue.shift()
      const id = idleQueue.shift()
      if (id) attachOne(id)
      if (idleQueue.length) idleJob = later(run)
    }
    idleJob = later(run)
  }
  const prime = () => {
    if (primed) return
    primed = true
    for (const type of PRIME_EVENTS) root.removeEventListener(type, prime, true)
    drawSoon(Math.max(0, current()))
  }
  for (const type of PRIME_EVENTS) root.addEventListener(type, prime, { capture: true, passive: true })
  let active = new Set()
  // Boards the player answers from its keyboard row (keyAnswered(spec), key-focus.mjs keyAnswerable): their own notes
  // leave the tab order (a link a note holds stays). Enter on such a note only selected it ("Node selected: …") and
  // never answered (TEST keyboard walk K3, 2026-12-06); the row above the stop is the keyboard's way to answer.
  const keyedBy = (spec) => {
    try { return Boolean(spec?.id) && Boolean(keyAnswered(spec)) } catch { return false /* the board keeps its notes in reach */ }
  }
  // (asked of the board when it is drawn, not at mount: a board drawn on demand, after the first stop, is keyed too)
  const keyedIds = new Set(typeof keyAnswered === 'function' ? specs.filter(keyedBy).map((spec) => String(spec.id)) : [])
  const keyed = { has: (id) => keyedIds.has(String(id)) && boards.has(String(id)) }

  // A learner's move or words on a board: only the current stop's board takes them (the rest are view-only anyway).
  async function answer(id, model, change) {
    if (!active.has(id)) return false
    let kept = true
    if (typeof onAnswer === 'function') {
      try { kept = (await onAnswer(id, model, change)) === true } catch { kept = false }
    }
    if (kept) {
      const had = state.get(id) || {}
      const tray = model?.quiz?.tray ?? 'tray'
      const placed = Array.isArray(model?.cards) && model.cards.some((card) => card.laneId && card.laneId !== tray)
      if (placed || change?.write !== undefined) state.set(id, { ...had, answered: true })
    }
    setTimeout(refresh, 0)
    return kept
  }

  const open = (index) => gateOpen(steps[index], index, { isMet, state })
  // Camera journeys: a stop's beats as this screen plays them, its rest, and whether it has beats at all (a deck
  // compiled before camera journeys plays one implicit rest per stop, matted as it always was).
  const beatsOf = (index) => (typeof beatsAt === 'function' ? beatsAt(index) : [{ id: 'rest', rest: true }])
  const restOf = (index) => restIndex(beatsOf(index))
  const journeyed = (index) => Array.isArray(steps[index]?.beats) && steps[index].beats.length > 0
  const atRest = (index, b = beat()) => !journeyed(index) || Boolean(beatsOf(index)[b]?.rest)
  // The counter: the stop, and on a stop this screen plays as more than one camera move, which move ("Stop 1 of 80 · view 2 of 2").
  // A press that plays a stop's next move moves the counter too (c18/c19 walks: at 1440 the first Next on ~overview
  // plays its pull back over the whole course, and the counter that named only the stop read as a press ignored).
  // A phone keeps the plain counter: its controls row (Back, the counter, Skip, Next) has no room for more at 390. In a
  // lesson of more pages it says the page: every page had the same count, and nothing told that more follows.
  // The count is the course bar's (`place`, course-bar.mjs stopPlace), in its words (learnMode.mjs whereWords): a quick run
  // read "1 / 15 · 2 of 2" here under the bar's "Stop 1 of 10" (growth-1213 walks).
  const placeOf = (index) => {
    let own = null
    if (typeof place === 'function') { try { own = place(index) } catch { own = null } }
    return own && Number(own.count) > 0 ? own : { index, count, part: 0, parts: 1 }
  }
  const whereText = (index, b = beat()) => {
    const width = size().w
    const moves = journeyed(index) && width >= 600 ? beatsOf(index).length : 1
    return whereWords(placeOf(index), { move: b, moves, page: pageAt(beatsOf(index), b), width })
  }
  const boardOf = (nodeId) => {
    for (const [id, prefix] of scopes) if (nodeId.startsWith(prefix)) return id
    return null
  }
  // Only the current stop is in the keyboard's reach: its board's chips, columns and links, and the controls its own
  // notes hold (a map card on the map, Claim your badge on the finale, a source card's link on its moment). Everything
  // else on the slate leaves the tab order (tabindex -1, the value it had kept in data-learn-tabindex): a source link,
  // a video's play button, another board's chips, the slate's own canvas. The player's chrome (the course bar, the check
  // strip, Back and Next) is not the slate and is never touched. The engine sets tabindex again as it redraws a note
  // (a link, a governed note, a video): a watch on the canvas puts the order back each time. Learn mode only: a slate
  // being edited keeps every note in reach.
  const REACH = 'g[data-node-id], [tabindex], a[href]'
  let reachIndex = -1
  const inStop = (nodeId) => {
    const step = steps[reachIndex]
    // on a further page of a lesson, or its paper, what is framed now; else the stop's own frame
    const at = reachIndex === current() && journeyed(reachIndex) ? beatsOf(reachIndex)[beat()] : null
    const box = (at && !at.rest && matteBox(step, at, size().w)) || step?.box
    const note = noteBoxes.get(nodeId)
    // the overview shows the whole slate: nothing on it is that stop's own control
    if (!box || !note || step.kind === 'overview' || !Number.isFinite(note.x)) return false
    const cx = note.x + (note.width || 0) / 2
    const cy = note.y + (note.height || 0) / 2
    return cx >= box.x && cx <= box.x + box.width && cy >= box.y && cy <= box.y + box.height
  }
  const ownBoardLink = (link, passOver = null) => {
    // a board's link between two of its slots ('slot-a>slot-b') is the board's whose slot it joins
    const from = String(link).split('>')[0]
    for (const id of active) {
      const prefix = passOver?.has(id) ? null : scopes.get(id)
      if (prefix && canvas.querySelector(`g[data-node-id="${prefix}lane-${from.replace(/["\\]/g, '')}"]`)) return true
    }
    return false
  }
  // a control a note holds (a link, a play button) or a note that is itself a control (a map card, Claim your badge:
  // role link), never a note of the stop's art (a locked note, focusable as a button only for editing)
  const isControl = (el, g) => el !== g || el.getAttribute('role') === 'link'
  function inReach(el) {
    const g = el.closest?.('g[data-node-id]')
    if (g) {
      const nodeId = String(g.getAttribute('data-node-id') || '')
      const owner = boardOf(nodeId)
      if (owner) return active.has(owner) && (!keyed.has(owner) || el !== g)
      return inStop(nodeId) && isControl(el, g)
    }
    const link = el.getAttribute?.('data-board-link')
    return link ? ownBoardLink(link, keyed) : false
  }
  // The engine's own redraws (a note drawn again, its link or play button put back): the order is put back after them,
  // for what they touched only. A walk of the whole canvas per redraw (12,000 elements on a big course, any child added
  // anywhere during a flight) cost 434 ms of a Next trace at 4x CPU (course-perf 2026-12-07).
  const touched = new Set()
  let reachQueued = false
  const settleTouched = () => {
    reachQueued = false
    if (reachIndex < 0) reachIndex = current()
    const els = [...touched]
    touched.clear()
    for (const el of els) if (el.isConnected !== false) placeInOrder(el)
  }
  const reachWatch = typeof win?.MutationObserver === 'function' ? new win.MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'attributes') {
        if (record.target?.matches?.(REACH)) touched.add(record.target)
        continue
      }
      for (const added of record.addedNodes || []) {
        if (added?.nodeType !== 1) continue
        if (added.matches?.(REACH)) touched.add(added)
        for (const el of added.querySelectorAll?.(REACH) || []) touched.add(el)
      }
    }
    if (reachQueued || !touched.size) return
    reachQueued = true
    Promise.resolve().then(settleTouched)
  }) : null
  reachWatch?.observe(canvas, { subtree: true, childList: true, attributes: true, attributeFilter: ['tabindex'] })
  function placeInOrder(el) {
    const had = el.getAttribute('data-learn-tabindex')
    if (inReach(el)) {
      // back in reach: the tabindex it had before it left
      if (had === null) return
      el.removeAttribute('data-learn-tabindex')
      if (had) el.setAttribute('tabindex', had)
      else el.removeAttribute('tabindex')
      return
    }
    const now = el.getAttribute('tabindex')
    if (now === '-1') return
    // a note with no tabindex of its own was never in reach; it is still set aside so a press cannot ring it
    if (now === null && el.tagName.toLowerCase() !== 'a' && !el.matches('g[data-node-id]')) return
    if (had === null) el.setAttribute('data-learn-tabindex', now ?? '')
    el.setAttribute('tabindex', '-1')
  }
  function tabOrder(index = current()) {
    reachIndex = index
    for (const el of canvas.querySelectorAll(REACH)) placeInOrder(el)
    // this pass's own writes need no second look
    reachWatch?.takeRecords?.()
    touched.clear()
  }
  function activate(index) {
    active = new Set(stopBoards(steps[index]))
    for (const [id, board] of boards) {
      try { board.setReadOnly(!active.has(id)) } catch { /* a board gone */ }
    }
    tabOrder()
  }

  // the very end, where Next is Done (onEnd). Only a press on the button closes, never an arrow key or a swipe, nor the
  // second click of a double click that Next brought here
  const onEnd = typeof options.onEnd === 'function' ? options.onEnd : null
  let ends = false
  // What the button is at a question whose answer the host knows (api.setWay, answer-way.mjs): quiet words while the
  // answer is not whole, then Submit, then Next, all in the one spot. Only a press on the button submits, never an arrow
  // key, a swipe or a tap at the side; and a second press right after one does nothing, so it never skips the result.
  let way = null
  let pressedAt = -Infinity
  const wayAt = (index, b = beat()) => (way && b >= restOf(index) && stopBoards(steps[index]).includes(way.id) ? way : null)
  const onward = (event) => {
    const at = wayAt(current())
    if (at) {
      const now = Date.now()
      if (event.detail > 1 || now - pressedAt < 400 || at.state === 'busy') return
      if (!flying && at.press) { pressedAt = now; at.press(); return }
      if (!flying && at.state === 'held') { blocked(current()); return }
    }
    if (!ends) { next(); return }
    if (!flying && !(event.detail > 1)) onEnd()
  }
  // a key held down on it is one press
  nextButton.addEventListener('keydown', (event) => { if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault() })

  // Next as stop `index` has it: held (Answer to continue) until its gate is met, from the moment the move to it
  // starts, so it never shows open while the camera flies to a stop whose answer is not graded yet.
  function nextFor(index, b = beat()) {
    const step = steps[index]
    const met = open(index)
    const list = beatsOf(index)
    const rest = restIndex(list)
    // held at the rest of an unmet gate (and at its follow-through), never on the approach to it
    const held = Boolean(step?.gate) && nextHeld({ beat: b, rest, open: met })
    const last = index >= count - 1 && b >= list.length - 1
    ends = last && !held && Boolean(onEnd)
    const onwardWord = ends ? LEARN_WORDS.done : LEARN_WORDS.next
    const at = wayAt(index, b)
    // (a stop only flown to yet: what it will ask, in the host's words)
    const asked = held && !at && typeof heldFor === 'function' ? heldFor(step) : null
    // nothing to say of it here: the presenter's own words
    const own = at && at.state !== 'next' ? at : asked
    if (own) ends = false
    nextButton.toggleAttribute('data-learn-end', ends)
    nextButton.setAttribute('aria-disabled', String(own ? own.state === 'held' || own.state === 'busy' : held || (last && !ends)))
    nextButton.toggleAttribute('aria-busy', false)
    if (own?.state === 'busy') nextButton.setAttribute('aria-busy', 'true')
    nextButton.setAttribute('data-learn-way', own ? own.state : held ? 'held' : 'next')
    const words = own ? own.words : held ? 'Answer to continue' : onwardWord
    if (nextButton.textContent !== words) nextButton.textContent = words
    if (own) nextButton.setAttribute('aria-label', own.name)
    else if (held) nextButton.setAttribute('aria-label', `${LEARN_WORDS.next}: ${gateWords(step, state)}`)
    else nextButton.setAttribute('aria-label', ends ? LEARN_WORDS.close : LEARN_WORDS.next)
    const chip = skipChip(step, { beat: b, rest })
    skipButton.hidden = chip.hidden
    skipButton.textContent = chip.words
    return !held
  }
  function refresh() {
    const index = current()
    if (index < 0) return
    const met = nextFor(index)
    // nothing before the first stop's first beat: Back says so (aria-disabled) and leaves the tab order (K6), so Tab
    // from the stop goes straight to Next
    const first = index <= 0 && beat() === 0 && !paused
    backButton.setAttribute('aria-disabled', String(first))
    if (first) backButton.setAttribute('tabindex', '-1')
    else backButton.removeAttribute('tabindex')
    where.textContent = whereText(index)
    // no room for the row: the counter goes first (the bar above says it too), never the button's words
    where.hidden = false
    controls.removeAttribute('data-tight')
    const over = () => [...controls.children].reduce((sum, el) => sum + (el.hidden ? 0 : el.offsetWidth + 10), -10) > controls.clientWidth + 1
    if (over()) where.hidden = true
    if (over()) controls.setAttribute('data-tight', '')
    if (met || !gateNote.dataset.shown) gateNote.hidden = true
    pill.hidden = !paused
    pill.textContent = LEARN_WORDS.resume(placeOf(index).index + 1)
    tabOrder()
  }

  // Next held by a gate: say why, show the words by the button, and point at the question (a pulse on its callout;
  // nothing moves under reduced motion).
  function blocked(index) {
    const step = steps[index]
    const words = wayAt(index)?.why || gateWords(step, state)
    gateNote.textContent = words
    gateNote.dataset.shown = '1'
    gateNote.hidden = false
    say(words)
    if (calm) return
    const callout = step?.gate?.callout
    const drew = callout ? slate.effect?.(callout, 'pulse') : false
    if (!drew) boards.get(String(step?.gate?.component))?.pulse?.()
  }

  /** Where Next goes from here (nextMove), and where Back goes (backMove; `held` the path paused or not). */
  function nextPlan(index = current()) {
    const list = beatsOf(index)
    return nextMove({ index, count, open: open(index), beat: beat(), beats: list.length, rest: restIndex(list) })
  }
  const backPlan = (index = current(), held = paused) => backMove({ index, paused: held, beat: beat() })
  function next() {
    const index = current()
    const step = nextPlan(index)
    if (step.kind === 'beat') return move(index, { beat: step.beat })
    // the next stop plays from its first beat: its approach, then its rest
    if (step.kind === 'go') return move(step.to, { beat: 'first' })
    if (step.why === 'gate') blocked(index)
    else say(LEARN_WORDS.last)
    return undefined
  }
  function back() {
    const index = current()
    const step = backPlan(index)
    if (step.kind === 'resume') return resume()
    if (step.kind === 'beat') return move(index, { beat: step.beat })
    // a stop before lands on its rest, never its approach played backward
    if (step.kind === 'go') return move(step.to, { beat: 'rest' })
    say(LEARN_WORDS.first)
    return undefined
  }
  /** Skip: on an approach beat, straight to the stop's rest; at or past it, on to the next stop's rest. */
  function skip() {
    const index = current()
    const step = skipMove({ index, count, open: open(index), beat: beat(), rest: restOf(index) })
    if (step.kind === 'beat') return move(index, { beat: step.beat })
    if (step.kind === 'go') return move(step.to, { beat: 'rest' })
    if (step.why === 'gate') blocked(index)
    else say(LEARN_WORDS.last)
    return undefined
  }
  function skipBack() {
    const index = current()
    const step = skipBackMove({ index, paused, beat: beat(), rest: restOf(index) })
    if (step.kind === 'resume') return resume()
    if (step.kind === 'beat') return move(index, { beat: step.beat })
    if (step.kind === 'go') return move(step.to, { beat: 'rest' })
    say(LEARN_WORDS.first)
    return undefined
  }
  function resume() {
    const index = current()
    if (index < 0) return undefined
    return move(index, { beat: beat() })
  }

  // Explore: a pan or zoom of the learner's own (the wheel, a drag on the canvas, a pinch) pauses the path.
  function pause() {
    if (flying || paused || current() < 0) return
    paused = true
    matte.hidden = true
    refresh()
    say(LEARN_WORDS.paused(placeOf(current()).index + 1))
  }
  const shownNow = () => visibleBox(slate.canvas?.viewbox?.(), size(), side())
  function explored() {
    if (exploreTimer) clearTimeout(exploreTimer)
    exploreTimer = setTimeout(() => {
      exploreTimer = null
      if (!paused) return
      const index = current()
      try { onExplore?.({ index, step: steps[index], view: shownNow() }) } catch { /* the host's */ }
    }, 450)
  }
  // The player's own chrome (Back, Next, the pill, the gate's words) is not the slate: a wheel or press there never explores.
  const CHROME = '[data-learn-controls],[data-learn-resume],[data-learn-gate]'
  const onChrome = (event) => Boolean(event.target?.closest?.(CHROME))
  const onWheel = (event) => { if (flying || onChrome(event)) return; pause(); explored() }
  const pointers = new Map()
  // Where a press started: on a board's own note (its scope), a board's chrome or link, or a field, a swipe from there
  // is the board's (courseSwipe)
  const heldAt = (target) => {
    if (target?.closest?.(SWIPE_HELD)) return true
    const note = target?.closest?.('g[data-node-id]')
    return Boolean(note && boardOf(String(note.getAttribute('data-node-id') || '')))
  }
  const onDown = (event) => {
    if (onChrome(event)) return
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    gesture = { x: event.clientX, y: event.clientY, chip: Boolean(event.target?.closest?.('[data-governed="movable"]')), held: heldAt(event.target), multi: pointers.size > 1, panned: false, pausedHere: false }
  }
  const onMove = (event) => {
    if (!pointers.has(event.pointerId)) return
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (gesture && pointers.size > 1) gesture.multi = true
    if (!gesture || gesture.chip || flying) return
    if (pointers.size > 1 || isDrag(gesture, { x: event.clientX, y: event.clientY })) {
      gesture.panned = true
      // the pan paused the path just now (a swipe that turns out to be one takes it back: onUp)
      if (!paused && !gesture.pausedHere) gesture.pausedHere = true
      pause()
      explored()
    }
  }
  /**
   * A swipe across a stop with no board, by touch (courseSwipe): Next or Back, as the tap zones and the buttons do. Its
   * own pan paused the path on the way; the move takes that back (a Back from a pause would only resume). A swipe with
   * nowhere to go (the first stop, a gate) brings the stop back and says why, as the button does.
   */
  function swiped(dir, was) {
    const own = was.pausedHere && paused
    if (own) {
      paused = false
      if (exploreTimer) { clearTimeout(exploreTimer); exploreTimer = null }
    }
    const plan = dir === 'next' ? nextPlan() : backPlan()
    if (own && plan.kind !== 'go' && plan.kind !== 'beat') resume()
    if (dir === 'next') next()
    else back()
  }
  const onUp = (event) => {
    pointers.delete(event.pointerId)
    const was = gesture
    gesture = pointers.size ? gesture : null
    // A swipe across a stop with no board, by touch, the last finger lifted: Next or Back
    if (was && !pointers.size && event.pointerType === 'touch') {
      const dir = courseSwipe(was, { x: event.clientX, y: event.clientY }, steps[current()])
      if (dir) { swiped(dir, was); return }
    }
    // A tap (not a pan) on the canvas itself, by touch: the right third goes on, the left third goes back.
    if (!was || was.panned || was.chip || event.pointerType !== 'touch') return
    if (isDrag(was, { x: event.clientX, y: event.clientY })) return
    // A course slate is art baked in as notes, so a tap nearly always lands on a (locked) note: that is still the canvas.
    // Only what answers a tap keeps it: a smart component's board, a link, a button or the player's own chrome.
    const target = event.target
    if (target?.closest?.(`${CHROME},a,button,[role="link"],[data-board-link],[data-governed="movable"],foreignObject`)) return
    const note = target?.closest?.('g[data-node-id]')
    if (note && boardOf(String(note.getAttribute('data-node-id') || ''))) return
    const box = root.getBoundingClientRect?.()
    const zone = tapSide(event.clientX - (box?.left || 0), box?.width || size().w)
    if (zone === 'next') next()
    else if (zone === 'back') back()
  }
  const onKey = (event) => {
    // A chip being dragged owns Escape (the engine cancels the drag): the presenter never takes a key mid-drag.
    // eslint-disable-next-line no-underscore-dangle -- the engine marks the note under a governed drag here
    if (slate._governedDragNode?._governed?.started) return
    // Enter on a card the learner writes in (a reflection: the engine's editsWhileViewOnly) opens it as a tap does, its
    // words all selected, so typing replaces the prompt. The view-only course slate has no keyboard of its own, so
    // without this Enter did nothing and typing was added after "Write your answer here".
    const writes = writeCardOf(event, slate)
    if (writes) {
      event.preventDefault()
      event.stopImmediatePropagation?.()
      writes.editor.startInline()
      return
    }
    const action = keyAction(event, { canvas, paused })
    if (!action) return
    // Taken before the engine's own arrow-key note navigation sees it.
    event.preventDefault()
    event.stopImmediatePropagation?.()
    if (action === 'next') next()
    else if (action === 'back') back()
    else if (action === 'skip') skip()
    else if (action === 'skipBack') skipBack()
    else if (action === 'resume') resume()
  }
  const press = (fn) => (event) => { event.preventDefault?.(); fn(event) }
  backButton.addEventListener('click', press(back))
  nextButton.addEventListener('click', press(onward))
  skipButton.addEventListener('click', press(skip))
  pill.addEventListener('click', press(resume))
  root.addEventListener('wheel', onWheel, { passive: true, capture: true })
  root.addEventListener('pointerdown', onDown, true)
  root.addEventListener('pointermove', onMove, true)
  root.addEventListener('pointerup', onUp, true)
  root.addEventListener('pointercancel', onUp, true)
  win?.addEventListener?.('keydown', onKey, true)

  /**
   * The camera's target for a box a beat frames (camera journeys): framed as a step would be at the move's fill (a push
   * comes closest and may zoom deep), with the same insets as a stop.
   */
  function boxTarget(box, move = 'zoom', fill = null, step = null) {
    const pseudo = { box, camera: { fill: fill ?? MOVE_FILL[move] ?? 0.88 }, ...(move === 'push' && { deep: true }) }
    return adjust(typeof frameOf === 'function' ? frameOf(pseudo) : base(current()), step)
  }
  /** The camera's target at a stop (at beat `b`): the presenter's own, level (a learner pans a level slate), below the course bar. */
  function targetFor(index, b = beat()) {
    seat(index)
    const B = journeyed(index) ? beatsOf(index)[b] : null
    // a follow-through beat keeps clear of the stop's check strip, as its rest does
    if (B && !B.rest && B.box) return boxTarget(B.box, B.move, B.fill, B.after ? steps[index] : null)
    return adjust(base(index), steps[index])
  }
  /** The plate a note stands on: the smallest note it lies in (a learner's copy of the board doesn't name it). */
  function plateUnder(id) {
    const own = noteBoxes.get(id)
    if (!own) return null
    let plate = null
    for (const [other, box] of noteBoxes) {
      if (other === id || box.x > own.x || box.y > own.y || box.x + box.width < own.x + own.width || box.y + box.height < own.y + own.height) continue
      if (!plate || box.width * box.height < plate.area) plate = { id: other, area: box.width * box.height }
    }
    return plate?.id ?? null
  }
  /** The sizes a station was laid out with, kept before the first change to them. `less`: what fit gives up now. */
  function laid(spec) {
    const id = String(spec.id)
    if (laidOut.has(id)) return laidOut.get(id)
    const plateId = spec.plate ?? (spec.reveal?.note ? plateUnder(String(spec.reveal.note)) : null)
    const plate = plateId ? slate.nodes?.one?.(String(plateId)) : null
    const index = steps.findIndex((one) => stopBoards(one).includes(id))
    // (an explanation already in: its stop and its frame as they were before it)
    const told = explained.get(index)
    const step = told?.step ?? steps[index]
    if (!plate || !step?.box) return null
    const note = spec.reveal?.note ? slate.nodes?.one?.(String(spec.reveal.note)) ?? null : null
    const height = told?.frame ?? plate.options.height
    // (what stands under the station, the last card's next course, goes with its foot; its stop ends there)
    const under = spec.under ? slate.nodes?.one?.(String(spec.under)) ?? null : null
    const had = { index, step, plate, note, height, y: note?.options.y, ends: under ? under.options.y + under.options.height : plate.options.y + height, under, underY: under?.options.y, was: spec.fit || 0, less: spec.fit || 0 }
    laidOut.set(id, had)
    return had
  }
  /**
   * A station shorter by the room its board does not use (api.fit): its plate and the boxes its stop frames follow, always
   * from the sizes they were laid out with. An explanation on it keeps its words, and its frame grows from there (seat).
   */
  function lay(had) {
    const { plate, note, index } = had
    const less = had.less - had.was
    const height = had.height - less
    if (note && Number.isFinite(had.y)) {
      if (note.options.y !== had.y - less) note.position?.(note.options.x, had.y - less)
      const at = noteBoxes.get(String(note.options.id))
      if (at) noteBoxes.set(String(note.options.id), { ...at, y: had.y - less })
    }
    const own = noteBoxes.get(String(plate.options.id))
    if (own) noteBoxes.set(String(plate.options.id), { ...own, height })
    if (had.under && had.under.options.y !== had.underY - less) had.under.position?.(had.under.options.x, had.underY - less)
    // (a box that ends elsewhere, a wider view, stays)
    const sized = (box) => (Math.abs(box.y + box.height - had.ends) <= 2 ? { ...box, height: box.height - less } : box)
    const { box, narrow, beats } = had.step
    const step = { ...had.step, box: sized(box), ...(narrow && { narrow: sized(narrow) }), ...(Array.isArray(beats) && { beats: beats.map((one) => (one?.rest && one.box ? { ...one, box: sized(one.box) } : one)) }) }
    const told = explained.get(index)
    const slot = told && { ...told.slot, y: had.y - less }
    const tall = height + (told ? frameGrowth({ slot, drawn: told.drawn }) : 0)
    if (plate.options.height !== tall) plate.setSize(plate.options.width, tall)
    steps[index] = step
    if (told) { explained.set(index, { ...told, step, frame: height, slot }); seat(index) }
    if (current() === index) pinView(slate, steps[index].box)
  }
  // The stops whose explanation is on the slate (fill): the frame grew with its words (reveal-frame.mjs), and the camera
  // frames all of it, or on a small phone the question and then the explanation. Asked anew for every framing: the room
  // left between the check strip and the buttons, and the screen, change.
  const explained = new Map()
  function seat(index) {
    const one = explained.get(index)
    if (!one) return
    const { bottom = 0, top = 0 } = adjust({ top: 0, ...(typeof frameOf === 'function' ? frameOf({ box: one.step.box }) : base(index)) }, one.step)
    const { w, h } = size()
    const at = explainedStop({ box: one.step.box, slot: one.slot, drawn: one.drawn, letters: one.letters, stage: w < 600 && one.step.phone ? { width: w, height: h - top - bottom } : null })
    steps[index] = explainedStep(one.step, at)
  }
  /** Note `id` holds an explanation now: its frame as much taller as the note is. */
  function explain(id, node) {
    const board = specs.find((spec) => spec?.reveal?.note === id)
    const at = board && noteBoxes.get(id), under = board && noteBoxes.get(String(board.plate))
    const index = board ? steps.findIndex((step) => stopBoards(step).includes(board.id)) : -1
    const plate = index >= 0 ? slate.nodes?.one?.(String(board.plate)) : null
    if (!plate || !at || !under || !(node.options?.height > 0)) return
    const slot = { y: at.y, height: at.height, foot: under.y + under.height - at.y - at.height }
    const had = explained.get(index) || { step: steps[index], frame: plate.options.height }
    let smaller = null
    while (!had.step.phone && (smaller = smallerLetters({ slot, drawn: node.options.height, letters: Number(node.options.fontSize) || 0 }))) {
      node.options.fontSize = smaller
      node.textElement?.font?.({ size: smaller })
      node.setSize?.(node.options.width, slot.height)
      node.setText(node.options.text)
    }
    const drawn = Number(node.options.height)
    explained.set(index, { ...had, slot, drawn, letters: Number(node.options.fontSize) || 0 })
    const height = had.frame + frameGrowth({ slot, drawn })
    if (plate.options.height !== height) plate.setSize?.(plate.options.width, height)
    seat(index)
    if (index === current()) settle()
  }
  // An answer brings its explanation, its chip's own way home and a strip of another height, one after the other: the stop
  // is framed once they are in, never while a finger is down or the camera moves. `needed()` is asked then, with the view
  // at rest: whether the stop has to move at all (a taller strip may be clear of the question). A learner who has zoomed or
  // panned away stays there, but for a reason that brings them `back` (an answer cut off on their screen).
  let settling = null
  let reasons = []
  function settle(needed = () => true, { back = false } = {}) {
    reasons.push({ needed, back })
    clearTimeout(settling)
    settling = setTimeout(rested, SETTLE_WAIT_MS)
  }
  function rested() {
    if (gesture || flying) { settling = setTimeout(rested, SETTLE_WAIT_MS); return }
    const asked = reasons
    reasons = []
    if (!asked.some(({ needed, back }) => back === paused && needed())) return
    if (paused) resume()
    else ease()
  }
  function adjust(target, step) {
    const { top } = insets()
    let extra = 0
    try { extra = step && typeof topFor === 'function' ? Math.max(0, Number(topFor(step)) || 0) : 0 } catch { extra = 0 }
    // a phone frames a station from far out: the stop fills the screen's width, edge to edge, so its boards read larger
    const phone = size().w < 600
    return { ...target, roll: 0, ...(phone && { fill: PHONE_FILL, bottom: Math.max(target.bottom ?? 0, foot) }), top: Math.max(target.top ?? 0, top ? top + extra + 12 : 0) }
  }

  /**
   * What a beat lights (camera journeys): the notes whose middle lies in its focus, the rest at its dim (seen, never
   * hidden: the neighbors are the context). A stop's rest with no boards keeps its own box lit and its neighbors dim; a
   * rest whose boards take answers is matted instead. Null: every note lit (a deck without beats, an overview).
   */
  const litCache = new Map()
  function litFor(index, b) {
    if (!journeyed(index)) return null
    const step = steps[index]
    const B = beatsOf(index)[b]
    if (!B) return null
    let focus = B.focus || null
    let dim = B.dim ?? 0.3
    if (B.rest && !focus) {
      if (stopBoards(step).length || step.kind === 'overview') return null
      focus = [step.box]
      dim = 0.38
    }
    if (!focus) return null
    const key = `${index}:${B.id}:${dim}`
    if (!litCache.has(key)) {
      const lit = []
      for (const [id, box] of noteBoxes) {
        if (!box || !Number.isFinite(box.x)) continue
        const cx = box.x + (box.width || 0) / 2
        const cy = box.y + (box.height || 0) / 2
        if (focus.some((f) => cx >= f.x && cx <= f.x + f.width && cy >= f.y && cy <= f.y + f.height)) lit.push(id)
      }
      litCache.set(key, { lit, dim })
    }
    return litCache.get(key)
  }

  return {
    paused: () => paused,
    targetFor,
    boxTarget,
    litFor,
    /** A move starts: the path is no longer paused and exploring's box is let go (the flight is the presenter's). */
    leaving(index) {
      flying = true
      paused = false
      if (exploreTimer) { clearTimeout(exploreTimer); exploreTimer = null }
      try { camera.bounds?.(null) } catch { /* an older engine */ }
      matte.hidden = true
      gateNote.hidden = true
      delete gateNote.dataset.shown
      pill.hidden = true
      active = new Set()
      for (const board of boards.values()) { try { board.setReadOnly(true) } catch { /* gone */ } }
      where.textContent = whereText(index)
      // Next says what the stop it flies to says, before it lands (a gated stop starts held)
      nextFor(index)
      wear(index)
    },
    /** A move to another beat of the same stop: its boards rest until the camera lands on the rest again. */
    shifting(index, b) {
      flying = true
      paused = false
      if (exploreTimer) { clearTimeout(exploreTimer); exploreTimer = null }
      try { camera.bounds?.(null) } catch { /* an older engine */ }
      matte.hidden = true
      gateNote.hidden = true
      delete gateNote.dataset.shown
      pill.hidden = true
      if (!atRest(index, b)) {
        active = new Set()
        for (const board of boards.values()) { try { board.setReadOnly(true) } catch { /* gone */ } }
      }
      where.textContent = whereText(index, b)
      nextFor(index, b)
    },
    /** The camera rests on stop `index` (landed, or refitted after a resize or the bar's height): the matte frames it. */
    frame(index) {
      // what is read is read alone (learnMode.mjs matteBox): a stop at its rest, a lesson's further pages, a push into
      // its paper; every other beat shows its neighbors (dimmed) as the context the move was made for
      const box = journeyed(index) ? matteBox(steps[index], beatsOf(index)[beat()], size().w) : stopBox(steps[index], size().w)
      const rect = paused || !box ? null : matteRect(box, shownNow(), size(), 16, steps.map((step) => step?.box))
      matte.hidden = !rect
      if (!rect) return
      matte.style.left = `${rect.left}px`
      matte.style.top = `${rect.top}px`
      matte.style.width = `${rect.width}px`
      matte.style.height = `${rect.height}px`
    },
    ensure,
    prepare,
    /** The camera came to rest on a stop: its boards take answers, its explore box holds the view, and it is said. */
    landed(index, b = beat()) {
      flying = false
      drawSoon(index)
      const resting = atRest(index, b)
      if (resting) activate(index)
      else {
        // an approach or follow-through beat: the stop's boards are drawn view-only and out of the tab order
        active = new Set()
        for (const board of boards.values()) { try { board.setReadOnly(true) } catch { /* gone */ } }
        tabOrder()
      }
      const box = steps[index]?.explore?.box
      try { camera.bounds?.(exploreLimits(box, shownNow())) } catch { /* an older engine */ }
      refresh()
      say(resting ? stopWords(steps[index], placeOf(index).index, placeOf(index).count, { open: open(index), page: pageAt(beatsOf(index), b) }) : beatWords(beatsOf(index)[b], steps[index], pageAt(beatsOf(index), b)))
    },
    destroy() {
      clearTimeout(settling)
      // the list of stops is the player's: a slate opened again starts from each stop as it was made
      for (const [index, had] of explained) steps[index] = had.step
      if (exploreTimer) clearTimeout(exploreTimer)
      if (sayTimer) clearTimeout(sayTimer)
      if (idleJob !== null) cancelLater(idleJob)
      idleJob = null
      waiting.clear()
      heldCalls.clear()
      for (const type of PRIME_EVENTS) root.removeEventListener(type, prime, true)
      reachWatch?.disconnect()
      footWatch?.disconnect()
      win?.removeEventListener?.('keydown', onKey, true)
      root.removeEventListener('wheel', onWheel, { capture: true })
      root.removeEventListener('pointerdown', onDown, true)
      root.removeEventListener('pointermove', onMove, true)
      root.removeEventListener('pointerup', onUp, true)
      root.removeEventListener('pointercancel', onUp, true)
      try { camera.bounds?.(null) } catch { /* gone */ }
      for (const board of boards.values()) { try { board.destroy() } catch { /* gone */ } }
      boards.clear()
    },
    api: {
      next,
      back,
      skip,
      skipBack,
      resume,
      paused: () => paused,
      canNext: () => {
        const i = current()
        if (i < 0) return false
        const list = beatsOf(i)
        const held = Boolean(steps[i]?.gate) && nextHeld({ beat: beat(), rest: restIndex(list), open: open(i) })
        return !held && !(i >= count - 1 && beat() >= list.length - 1)
      },
      /**
       * A board on the slate (the host draws the learner's own view of it: board(id).update(view)), drawn now if it was
       * not yet (null for a board this slate does not have).
       */
      board: (id) => boards.get(String(id)) || (waiting.has(String(id)) && typeof attach === 'function' ? heldBoard(String(id)) : null),
      /** What the host knows of a component (from the server: answered, passed, tries): Next follows it at once. */
      setGate(id, known = {}) {
        state.set(String(id), { ...(state.get(String(id)) || {}), ...known })
        refresh()
      },
      /**
       * What the button at the lower right is at the question on screen (answer-way.mjs wayOf, with `id` its component
       * and `press` a function): Next as the presenter knows it when null, or at any other stop.
       */
      setWay(next) {
        way = next ? { ...next, id: String(next.id) } : null
        if (gateNote.dataset.shown) { delete gateNote.dataset.shown; gateNote.hidden = true }
        refresh()
      },
      /** Whether the learner may answer this board now: its stop is on screen and the camera has landed on its question. */
      takes: (id) => active.has(String(id)) && !flying,
      /** A component's station drawn `less` shorter than it was compiled: the room its board does not use now. */
      fit(id, less) {
        const spec = specs.find((b) => String(b?.id) === String(id))
        const had = spec && Number.isFinite(less) ? laid(spec) : null
        if (!had || had.less === less) return false
        had.less = less
        lay(had)
        if (had.index === current()) settle()
        return true
      },
      refresh,
      /**
       * Words a component released to this learner alone (a prediction's reveal: component-taking.mjs revealChanges),
       * drawn into its notes on this screen only: the slate is never saved from here. [{ id, text }] -> how many drawn.
       */
      fill(changes = []) {
        let drew = 0
        const said = []
        for (const change of Array.isArray(changes) ? changes : []) {
          const node = change?.id ? slate.nodes?.one?.(String(change.id)) : null
          if (!node || typeof change.text !== 'string') continue
          try {
            node.setText?.(change.text)
            explain(String(change.id), node)
            drew += 1
            said.push(change.text)
          } catch { /* a note gone */ }
        }
        if (drew) say(said.join(' '))
        return drew
      },
      setTop: onTop,
      settle,
      /**
       * Put back a saved explore view (A7): show `view` (world box on screen) at the current stop. It is not a pause of
       * this visit: the "Back to stop n" pill (and Back's fly-home) wait for the learner's own pan or zoom here, so a
       * reload never brings back a pill from storage or the server.
       */
      async look(view) {
        if (!view || !(view.width > 0) || !(view.height > 0) || current() < 0) return
        // (a flight still on its way to the stop ends here: it does not land)
        endFlight()
        await camera.flyTo({ bbox: view, fill: 1 }, { arc: 'cut', reduced: true })
        matte.hidden = true
        refresh()
      },
    },
  }
}
