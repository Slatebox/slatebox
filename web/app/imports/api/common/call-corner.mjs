// The call in the canvas's bottom-left corner, as plain data: how large the circles are, who is shown, who is behind the
// "+12", and what one line says when others can't hear this person. The components draw it (ui/components/huddle), and
// scripts/call-corner.test.mjs runs the same code.
import { UNDO_RISE_VAR } from './corner-dock.mjs'

/**
 * The call's layer on the page. It is the canvas's furniture: over the slate and its notes (which have no layer of their
 * own), and under all that a person opens there: a board's status (5), a selection's bar with its menus (bar.css: 6), the
 * + menu (1050) and every sheet, menu and dialog.
 */
export const CALL_LAYER = 4

/** A round button of this person's own: every one the same, before and after the camera is on. */
export const CONTROL = Object.freeze({ wide: 40, phone: 44, least: 36 })
/** The bar the buttons stand in: 4px around them and its 1px border. */
export const barHeight = (phone) => (phone ? CONTROL.phone : CONTROL.wide) + 10

/**
 * Whether the canvas is small: a small phone, a phone on its side, or Ask Slatebox open under a narrow window's canvas. A
 * note has no room beside or over the whole call there, so the call has one slim form for as long as the canvas is small
 * (slimLayout). height: the canvas's own, in px. was: small until now; the way back needs a little more, so it never flips.
 */
export const smallCanvas = (height, was = false) => Number.isFinite(height) && height > 0 && height < (was ? 520 : 480)

// The circles' diameters, by how many people are in the call: [up to this many, px]. The last row is for everyone else.
const SIZES = Object.freeze({
  wide: Object.freeze({ video: [[3, 116], [5, 96], [9, 76], [Infinity, 60]], voice: [[3, 76], [9, 60], [Infinity, 52]] }),
  phone: Object.freeze({ video: [[2, 96], [3, 76], [Infinity, 48]], voice: [[2, 72], [3, 60], [Infinity, 48]] }),
})
/** More people than this: eight circles, then "+N". */
export const MOST = 9
const SHOWN_OF_MANY = 8
/** Between the line, the circles and the buttons, in px. */
export const BETWEEN = 12

/**
 * A circle's rings, in px outward from the face: a gap, the person's color, and while they speak another gap and the
 * speaking color. `gap` between two circles keeps room for one that speaks beside one that does not.
 */
export function ringsOf(size) {
  const large = size >= 90
  const space = large ? 3 : 2
  const line = large ? 3 : 2
  return { space, line, own: space + line, speaking: 2 * (space + line), gap: large ? 22 : 14 }
}

/** How many circles of this size, each with its rings and the gap to the next, stand in `room` px. */
const fitting = (size, room) => {
  const { own, gap } = ringsOf(size)
  return Math.max(0, Math.floor((room - 2 * own + gap) / (size + gap)))
}

/**
 * How the row is laid out for `count` people in `room` px (null: not measured yet, so nothing is cut).
 * → { size, shown, more, names: 'full' | 'first' }
 */
export function cornerLayout({ count = 0, video = false, phone = false, room = null } = {}) {
  const steps = SIZES[phone ? 'phone' : 'wide'][video ? 'video' : 'voice']
  const width = Number.isFinite(room) ? room : Infinity
  // the places wanted: one each, or for many people eight and the "+N"
  const places = count > MOST ? SHOWN_OF_MANY + 1 : count
  // the size for this many, or the first smaller one they all fit in
  const sizes = steps.slice(steps.findIndex(([most]) => count <= most)).map(([, px]) => px)
  const size = sizes.find((px) => fitting(px, width) >= places) ?? sizes.at(-1)
  const here = Math.min(places, fitting(size, width))
  // the "+N" takes a place of its own
  const shown = here >= count ? count : Math.max(1, here - 1)
  return { size, shown, more: count - shown, names: size >= 90 ? 'full' : 'first' }
}

/** The slim call's faces; around its buttons 3px and the bar's 1px border, 2px between them. */
export const SLIM = Object.freeze({ face: 28, around: 4, between: 2 })
// this person's buttons, More, Leave and Listen
const SLIM_BUTTONS = 5
const slimBar = (button) => SLIM_BUTTONS * button + (SLIM_BUTTONS - 1) * SLIM.between + 2 * SLIM.around
// Canvas this low keeps a note's width free beside the call; on a phone lower still, its height over the buttons.
const LOW = 300
const LOWEST = 200

/**
 * The call on a small canvas: its buttons, and the people small in one row; what the line says is the microphone's own mark
 * and tooltip. Nothing of it comes or goes while somebody writes, so nothing lands on a note that is put down.
 * column: Undo and zoom stand as columns at the canvas's sides (a phone): the call stands between them (room: px there), at
 * the foot, the people over the buttons. Else the people stand beside the buttons. height: the canvas's.
 * → { button (px), people: 'over' | 'beside' | 'none', size, shown, more, names: 'none' }
 */
export function slimLayout({ count = 0, column = false, room = null, height = null } = {}) {
  const width = Number.isFinite(room) ? room : Infinity
  const button = width >= slimBar(CONTROL.wide) ? CONTROL.wide : CONTROL.least
  const row = column ? width : width - slimBar(button) - BETWEEN
  const wanted = Math.min(count, !column && height < LOW ? 3 : MOST)
  const here = Math.min(wanted, fitting(SLIM.face, row))
  if (here < 1 || (column && height < LOWEST)) return { button, people: 'none', size: 0, shown: 0, more: 0, names: 'none' }
  const shown = here >= count ? count : Math.max(1, here - 1)
  return { button, people: column ? 'over' : 'beside', size: SLIM.face, shown, more: count - shown, names: 'none' }
}

/**
 * Who stands in the row: this person first, then the others in the order they came, so nobody moves when someone speaks.
 * A speaker who would be behind the "+N" takes the last place, and keeps it until another one like them speaks.
 * → { shown: [person], hidden: [person], kept: key | null } (kept: give it back at the next call)
 */
export function shownPeople({ people = [], shown = people.length, speaking = null, kept = null } = {}) {
  const row = [...people].sort((a, b) => Number(Boolean(b.you)) - Number(Boolean(a.you)))
  if (row.length <= shown) return { shown: row, hidden: [], kept: null }
  const inRow = row.slice(0, shown)
  const behind = row.slice(shown)
  const late = behind.find((person) => person.key === speaking) ?? behind.find((person) => person.key === kept)
  // this person's own circle never gives its place away
  if (!late || shown < 2) return { shown: inRow, hidden: behind, kept: null }
  const last = inRow[shown - 1]
  // whoever left the last place speaks again: they take it back
  if (speaking === last.key) return { shown: inRow, hidden: behind, kept: null }
  return { shown: [...inRow.slice(0, -1), late], hidden: [last, ...behind.filter((person) => person !== late)], kept: late.key }
}

/**
 * The people of the call in a steady order. While the call moves to another room (someone turned a camera on) everybody
 * leaves one room and joins the next within a second or two: whoever is not back yet keeps their place, as they were.
 * order: keys in the order first seen (kept by the caller, added to here). now: who is in the room. still: who was, at the move.
 */
export function seatedPeople({ order = [], now = [], still = [] } = {}) {
  const byKey = new Map(still.map((person) => [person.key, { ...person, away: true }]))
  for (const person of now) byKey.set(person.key, person)
  for (const key of byKey.keys()) if (!order.includes(key)) order.push(key)
  return order.filter((key) => byKey.has(key)).map((key) => byKey.get(key))
}

/** May this person send their voice or picture? Daily's own record of what the call lets them do: all, nothing, or a list. */
export function maySend(permissions, kind = 'audio') {
  const allowed = permissions?.canSend
  if (allowed === undefined || allowed === null) return true
  if (typeof allowed === 'boolean') return allowed
  return typeof allowed.has === 'function' ? allowed.has(kind) : [...allowed].includes(kind)
}

export const CORNER_WORDS = Object.freeze({
  joining: 'Joining the call…',
  unheard: 'Others can’t hear you yet.',
  turnOn: 'Turn on microphone',
  listener: 'You are listening. People who can comment or edit can also talk.',
  blocked: 'Your browser is blocking the microphone. Allow it for this page, then press the microphone.',
  camera: 'Your browser is blocking the camera. Allow it for this page, then press the camera.',
  both: 'Your browser is blocking the camera and the microphone. Allow them for this page, then press their buttons.',
  cameraAgain: 'Your camera is still off. Press it once more to turn it on.',
  over: 'This call has ended.',
  people: (count) => `Everyone in the call (${count})`,
  settings: 'Huddle settings',
  leave: 'Leave the call',
  more: 'More for this call',
})

/**
 * The one line beside the buttons, or null. A person who joined muted is told that others can't hear them, with one press
 * to change it; once their microphone has been on in this call (or they closed the line), it does not come back: whoever
 * mutes on purpose knows it. The microphone is never turned on for them. A camera they asked for and the browser blocks
 * (camBlocked) comes first: they are waiting for it.
 */
export function cornerHint({ joined = false, canTalk = true, micOff = false, micBlocked = false, micWasOn = false, camBlocked = false, closed = [] } = {}) {
  if (!joined) return { kind: 'joining', text: CORNER_WORDS.joining }
  const kind = !canTalk ? 'listener' : micBlocked ? 'blocked' : micOff && !micWasOn ? 'unheard' : null
  if (canTalk && camBlocked && !closed.includes('camera')) return { kind: 'camera', text: micBlocked ? CORNER_WORDS.both : CORNER_WORDS.camera }
  if (!kind || closed.includes(kind)) return null
  return { kind, text: CORNER_WORDS[kind], ...(kind === 'unheard' && { action: CORNER_WORDS.turnOn }) }
}

/**
 * What went wrong with a call, in the server's own words where it chose some. A server that broke says "Internal server
 * error", which tells nobody anything: `otherwise` is said then.
 */
export const callSaid = (error, otherwise) => (error?.reason && error.error !== 500 ? error.reason : otherwise)

/** What a screen reader hears for one circle: "Ana Ruiz, microphone off", never announced by itself. */
export function personLabel({ name, you = false, micOff = false, speaking = false, video = false }) {
  return [you ? 'You' : name, micOff ? 'microphone off' : speaking ? 'speaking' : 'microphone on', video && 'camera on'].filter(Boolean).join(', ')
}

/** Where the corner's foot is, as CSS: 8px above Undo and Redo and who's here, and a phone's taller Undo and Redo. */
export const CORNER_FOOT = `max(calc(var(--sb-canvas-bottom, 0px) + var(--sb-board-footer, 0px) + 67px), calc(var(--sb-canvas-bottom, 0px) + var(--sb-board-footer, 0px) + var(${UNDO_RISE_VAR}, 0px) + 8px))`

/** The slim call's place on a phone: between Undo and Redo and the zoom control, at the canvas's foot, or over who's here (pill). */
export const SLIM_LEFT = 'calc(max(var(--sb-undo-redo-end, 4px), var(--sb-made-with-end, 0px)) + 8px)'
export const slimFoot = (pill) => `calc(var(--sb-canvas-bottom, 0px) + var(--sb-board-footer, 0px) + var(--slatebox-zoom-offset, 0px) + ${pill ? 58 : 12}px)`
