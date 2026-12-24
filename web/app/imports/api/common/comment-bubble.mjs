// The comment bubble: the note a comment is started on ("Comment" in "+", and comments.start on the server). One look for
// both, so a bubble a commenter starts is the bubble an editor adds. Pure: no engine, no Meteor.

// The bubble's outline from its own origin, eight times the dock's icon, and the box it fills.
export const BUBBLE_PATH = 'M 20.321 0 C 9.453 0 0.643 7.24 0.643 16.171 C 0.643 20.703 2.912 24.798 6.566 27.734 C 6.381 30.43 5.166 33.954 0 33.544 C 0 33.544 7.554 38.225 13.97 31.482 C 15.962 32.04 18.099 32.343 20.322 32.343 C 31.191 32.343 40.001 25.103 40.001 16.172 C 40.001 7.241 31.189 0 20.321 0 Z'
export const BUBBLE_SIZE = Object.freeze({ width: 40, height: 35.13 })
export const BUBBLE_COLOR = '#B76C0D'
// as far out as a note may be placed (the engine's own limits for a note's x and y)
const FARTHEST = 1_000_000

const place = (value) => {
  const n = Number(value)
  return Number.isFinite(n) ? Math.round(Math.min(FARTHEST, Math.max(-FARTHEST, n)) * 100) / 100 : 0
}

/** A bubble's options as a slate stores them. x, y: its top left corner on the canvas. */
export const bubbleOptions = ({ id, x = 0, y = 0 } = {}) => ({
  ...(id && { id }),
  xPos: place(x),
  yPos: place(y),
  ...BUBBLE_SIZE,
  vectorPath: BUBBLE_PATH,
  rotate: { rotationAngle: 0 },
  allowMenu: true,
  allowDrag: true,
  opacity: 1,
  borderOpacity: 1,
  textOpacity: 1,
  isComment: true,
  borderWidth: 1,
  borderColor: '#000',
  borderStyle: '-',
  backgroundColor: BUBBLE_COLOR,
  foregroundColor: '#fff',
  textXAlign: 'middle',
  text: '?',
  fontSize: 20,
  fontFamily: 'Bangers',
})

// What open pages are sent of a bubble the server stored (a run, as an agent's edit is: slate-operation-runs.mjs). The
// engine's add_nodes makes no comment bubble, so the plan names the bubble and the page draws it whole.
const ADD_BUBBLE = 'add_comment_bubble'
export const addBubblePlan = (note) => ({ message: 'Comment bubble added.', operations: [{ kind: ADD_BUBBLE, note: note.options }] })
// (the engine draws this one, and takes no plan without a message)
export const removeBubblePlan = (noteId) => ({ message: 'Comment bubble removed.', operations: [{ kind: 'delete_nodes', target: { ids: [noteId] } }] })
/** The bubble a run brings, as stored options, or null for any other run. */
export function bubbleOfPlan(plan) {
  const [operation] = plan?.operations ?? []
  return operation?.kind === ADD_BUBBLE && operation.note?.isComment === true && operation.note.id ? operation.note : null
}

/** The bubbles the server stored for someone (comments.start) in a whole slate, as the live room holds one (JSON): their ids. */
export function startedIn(snapshot) {
  if (typeof snapshot !== 'string' || !snapshot.includes('"startedBy"')) return []
  try { return (JSON.parse(snapshot).nodes ?? []).map((note) => note?.options).filter((one) => one?.isComment === true && one.startedBy && one.id).map((one) => one.id) } catch { return [] }
}

/** Whether an account may be offered "Comment" in "+": it needs an account, not a team. */
export const mayStartComments = (user) => Boolean(user) && user.isAnonymous !== true
